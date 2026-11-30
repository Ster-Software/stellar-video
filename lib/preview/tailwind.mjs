// Tailwind CSS v4 in the preview, for projects that use it (create-video --tailwind): a CSS file with Tailwind's
// at-rules is compiled with the project's own @tailwindcss/node, its classes found by @tailwindcss/oxide in the
// project's files, as Tailwind's own bundler plugins do. Without those packages the CSS stays as it is.
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Tailwind's own quick check: a file without these at-rules needs no compiling.
const TAILWIND_AT_RULES = /@(import|reference|theme|variant|config|plugin|apply|tailwind)\b/;

/** The project's Tailwind modules `{ compile, Scanner }`, or null when it has no Tailwind v4. */
async function tailwindOf(root) {
  try {
    const require = createRequire(path.join(root, 'package.json'));
    const node = await import(pathToFileURL(require.resolve('@tailwindcss/node')).href);
    const oxide = await import(pathToFileURL(require.resolve('@tailwindcss/oxide')).href);
    return { compile: node.compile, Scanner: oxide.Scanner };
  } catch {
    return null;
  }
}

/** The CSS of `file` with Tailwind applied (or as it is), and the files whose change should rebuild it. */
export async function compileCss(root, tailwind, file) {
  const css = await fs.readFile(file, 'utf8');
  if (!tailwind || !TAILWIND_AT_RULES.test(css)) return { css, watch: [] };
  const dependencies = [];
  const compiler = await tailwind.compile(css, {
    from: file, base: path.dirname(file), shouldRewriteUrls: true, onDependency: (dep) => dependencies.push(dep),
  });
  const root$ = compiler.root;
  const sources = (root$ === 'none' ? [] : root$ === null ? [{ base: root, pattern: '**/*', negated: false }] : [{ ...root$, negated: false }])
    .concat(compiler.sources || []);
  const scanner = new tailwind.Scanner({ sources });
  const candidates = scanner.scan();
  return { css: compiler.build(candidates), watch: [...dependencies, ...scanner.files] };
}

/** esbuild plugin: the project's CSS files through Tailwind when the project has it. */
export function tailwindPlugin(root) {
  let tailwind;
  return {
    name: 'stellar-video-tailwind',
    setup(build) {
      build.onStart(async () => { tailwind ??= await tailwindOf(root); });
      build.onLoad({ filter: /\.css$/ }, async (args) => {
        if (!tailwind || !args.path.startsWith(root + path.sep) || args.path.includes(`${path.sep}node_modules${path.sep}`)) return undefined;
        const { css, watch } = await compileCss(root, tailwind, args.path);
        return { contents: css, loader: 'css', resolveDir: path.dirname(args.path), watchFiles: watch.filter((f) => f !== args.path) };
      });
    },
  };
}
