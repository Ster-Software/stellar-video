// Which Remotion runs a video, and how its CLI is started. A video with Remotion in its own node_modules uses that
// one (its version, its remotion.config). Any other video uses the Remotion that comes with this extension: then
// the project needs no package.json with dependencies and no npm install. Either way the CLI runs on Stellar's own
// Node (this process's, in Node mode), so the computer needs no Node either.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { entryOf } from './entry.mjs';
import { VideoError } from './errors.mjs';

export const EXTENSION_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXTENSION_MODULES = path.join(EXTENSION_DIR, 'node_modules');
/** The config the extension's Remotion runs a video with (its packages, public/, the shared browser). */
const BUNDLED_CONFIG = path.join(EXTENSION_DIR, 'runtime', 'remotion.config.ts');

/** The Remotion CLI in `dir`'s node_modules: its JS entry (node_modules/.bin/remotion needs `node` on the PATH). */
export const cliOf = (dir) => path.join(dir, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
export const BUNDLED_CLI = cliOf(EXTENSION_DIR);

/** Whether the video in `dir` has Remotion installed in its own node_modules. */
export const hasOwnRemotion = (dir) => fs.existsSync(cliOf(dir));
/** Whether this extension's Remotion is there (Stellar installs it with the extension). */
export const hasBundledRemotion = () => fs.existsSync(BUNDLED_CLI);

/** The environment for the CLI: Stellar's binary as Node, no colours. */
export const nodeEnv = (env = {}) => ({ ...process.env, ELECTRON_RUN_AS_NODE: '1', FORCE_COLOR: '0', ...env });

/**
 * How to start Remotion's CLI for the video in `dir` with `[command, ...rest]` (render, still, compositions, studio):
 * `{ command, args, env }` for spawn/execFile, with `dir` as cwd. With the extension's Remotion the entry file and
 * the config go along, and `browser` (the path of Remotion's browser, see browser.mjs) is used.
 */
export function cliCommand(dir, [command, ...rest], { env = {}, browser = null } = {}) {
  if (hasOwnRemotion(dir)) return { command: process.execPath, args: [cliOf(dir), command, ...rest], env: nodeEnv(env) };
  const entry = entryOf(dir);
  if (!entry) throw new VideoError('noEntry', `No entry file (src/index.ts) in ${dir}.`);
  return {
    command: process.execPath,
    args: [BUNDLED_CLI, command, entry, ...rest, `--config=${BUNDLED_CONFIG}`],
    env: nodeEnv({
      ...env,
      STELLAR_VIDEO_DIR: dir,
      STELLAR_VIDEO_MODULES: EXTENSION_MODULES,
      ...(browser ? { STELLAR_VIDEO_BROWSER: browser } : {}),
    }),
  };
}
