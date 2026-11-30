// The preview's bundle of a project: its entry file together with the preview page (preview/app.jsx), made with
// esbuild and rebuilt when a file changes. The project's own files get remotion-shim.js for "remotion"; everything
// else (React, Remotion, @remotion/player) comes from the project's node_modules, so it is one copy of each, the
// version the project chose.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { tailwindPlugin } from './tailwind.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PREVIEW_DIR = path.resolve(HERE, '../../preview');
const SHIM = path.join(PREVIEW_DIR, 'remotion-shim.js');
const APP = path.join(PREVIEW_DIR, 'app.jsx');

// Where Remotion looks for the entry file when remotion.config doesn't say (its default order).
const ENTRY_CANDIDATES = ['src/index.ts', 'src/index.tsx', 'src/index.js', 'src/index.jsx', 'remotion/index.ts', 'remotion/index.tsx', 'remotion/index.js'];
const ASSETS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.mp4', '.webm', '.mov', '.mp3', '.wav', '.aac', '.ogg', '.m4a', '.woff', '.woff2', '.ttf', '.otf'];

/** The project's entry file (absolute), or null. */
export function entryOf(root) {
  const config = ['remotion.config.ts', 'remotion.config.js', 'remotion.config.mjs']
    .map((name) => path.join(root, name)).find((file) => fs.existsSync(file));
  const set = config && /setEntryPoint\(\s*['"]([^'"]+)['"]/.exec(fs.readFileSync(config, 'utf8'))?.[1];
  const candidates = set ? [set, ...ENTRY_CANDIDATES] : ENTRY_CANDIDATES;
  return candidates.map((file) => path.resolve(root, file)).find((file) => fs.existsSync(file)) || null;
}

/** Whether `file` is the project's own source (not a package, not the preview's). */
const isProjectSource = (root, file) => file.startsWith(root + path.sep) && !file.includes(`${path.sep}node_modules${path.sep}`);
const isPreview = (file) => file.startsWith(PREVIEW_DIR + path.sep);

/** esbuild plugin: "remotion" → the shim for the project's own files; bare imports of the preview → the project's. */
function resolvePlugin(root, entry) {
  return {
    name: 'stellar-video',
    setup(build) {
      // The entry only calls registerRoot(): a project with "sideEffects" in package.json would have it dropped.
      build.onResolve({ filter: /.*/ }, (args) => (args.path === entry ? { path: entry, sideEffects: true } : undefined));
      build.onResolve({ filter: /^[^./]/ }, async (args) => {
        if (args.pluginData === 'project') return undefined;
        if (args.path === 'remotion' && isProjectSource(root, args.importer)) return { path: SHIM };
        if (!isPreview(args.importer)) return undefined;
        // The preview's own imports (react, @remotion/player, remotion from the shim) come from the project.
        const found = await build.resolve(args.path, { kind: args.kind, resolveDir: root, pluginData: 'project' });
        return found.errors.length ? { errors: found.errors } : { path: found.path, sideEffects: found.sideEffects };
      });
    },
  };
}

/**
 * Starts building and watching the project. `onBuild({ files, errors })` after every build: `files` maps an output's
 * name (app.js, app.css, assets) to its bytes; `errors` the messages of a failed build. Resolves with `{ dispose }`.
 */
export async function watchBuild(project, onBuild) {
  // esbuild works with real paths (/tmp is /private/tmp on macOS): the project's own files are recognised by them.
  const root = fs.realpathSync(project);
  const entry = entryOf(root);
  if (!entry) throw new Error('No entry file (src/index.ts) in this project.');
  const outdir = path.join(root, 'node_modules', '.cache', 'stellar-video');
  const context = await esbuild.context({
    // The project's entry registers the root (registerRoot through the shim), then the page renders.
    stdin: { contents: `import ${JSON.stringify(entry)};\nimport ${JSON.stringify(APP)};\n`, resolveDir: root, loader: 'js', sourcefile: 'preview-entry.js' },
    bundle: true,
    write: false,
    outdir,
    entryNames: 'app',
    assetNames: 'assets/[name]-[hash]',
    publicPath: '/',
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    sourcemap: 'inline',
    logLevel: 'silent',
    loader: Object.fromEntries(ASSETS.map((ext) => [ext, 'file'])),
    define: { 'process.env.NODE_ENV': '"development"' },
    plugins: [resolvePlugin(root, entry), tailwindPlugin(root), {
      name: 'stellar-video-done',
      setup(build) {
        build.onEnd((result) => {
          const files = new Map((result.outputFiles || []).map((f) => [`/${path.relative(outdir, f.path).split(path.sep).join('/')}`, f.contents]));
          const errors = result.errors.map((e) => (e.location ? `${path.relative(root, e.location.file)}:${e.location.line}: ${e.text}` : e.text));
          onBuild({ files, errors });
        });
      },
    }],
  });
  await context.watch();
  return { dispose: () => context.dispose() };
}
