// What a Remotion project is and how its CLI is called. Remotion itself comes with the project (npm), never with this
// extension: every project brings its own version, and its own license (https://remotion.dev/license).
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const COMPOSITIONS_TIMEOUT_MS = 120_000;
const STILL_TIMEOUT_MS = 180_000;
// A composition id: letters, digits, "-" and "_" (as Remotion allows).
const ID = /^[A-Za-z0-9_-]+$/;

export class VideoError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** The project's package.json, or null. */
async function packageOf(root) {
  try {
    return JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  } catch {
    return null;
  }
}

/** Whether `pkg` (a package.json) uses Remotion. */
export function usesRemotion(pkg) {
  const deps = { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) };
  return Boolean(deps.remotion || deps['@remotion/cli']);
}

// Where a video lives in a project: the project itself (made with the template), the folder "Video toevoegen" makes
// (the setting video.folder), a few usual names, or a package of a monorepo (apps/*, packages/*).
export const DEFAULT_FOLDER = 'video';
const USUAL_FOLDERS = ['video', 'videos', 'remotion'];
// A folder in the project: names of letters, digits, ".", "_" and "-", separated by "/"; never ".." or absolute.
const SAFE_FOLDER = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;

/** The setting's folder as a safe relative path ("apps/video"), else the default. */
export function cleanFolder(value) {
  const folder = String(value ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (!SAFE_FOLDER.test(folder) || folder.split('/').some((part) => part === '..' || part === '.')) return DEFAULT_FOLDER;
  return folder;
}
const WORKSPACES = ['apps', 'packages'];

/** The folder of the project's Remotion video (absolute), or null when it has none. */
export async function videoDirOf(root, preferred = DEFAULT_FOLDER) {
  if (!root) return null;
  for (const folder of new Set(['', cleanFolder(preferred), ...USUAL_FOLDERS])) {
    const dir = path.join(root, folder);
    if (usesRemotion(await packageOf(dir))) return dir;
  }
  for (const workspace of WORKSPACES) {
    const entries = await fs.readdir(path.join(root, workspace), { withFileTypes: true }).catch(() => []);
    for (const entry of entries.filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      const dir = path.join(root, workspace, entry.name);
      if (usesRemotion(await packageOf(dir))) return dir;
    }
  }
  return null;
}

/**
 * Where the project stands: `{ dir, remotion, installed }`. `dir`: the folder of its video (see videoDirOf);
 * `remotion`: there is one; `installed`: its CLI is in node_modules (after npm install).
 */
export async function projectStatus(root, folder = DEFAULT_FOLDER) {
  const dir = await videoDirOf(root, folder);
  if (!dir) return { dir: null, remotion: false, installed: false };
  const installed = await fs.access(cliOf(dir)).then(() => true, () => false);
  return { dir, remotion: true, installed };
}

/** The project's own Remotion CLI: its JS entry, not node_modules/.bin/remotion (that shim needs `node` on the PATH). */
export const cliOf = (root) => path.join(root, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');

/**
 * How to start the project's Remotion CLI with `args`: with this process's own Node (Stellar's, in Node mode), so it
 * also works on a computer without Node installed. `{ command, args, env }` for spawn/execFile.
 */
export const cliCommand = (root, args, env = {}) => ({
  command: process.execPath,
  args: [cliOf(root), ...args],
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', FORCE_COLOR: '0', ...env },
});

/** A composition id the CLI may get, or a VideoError. */
export function checkId(id) {
  if (typeof id !== 'string' || !ID.test(id)) throw new VideoError('badId', `Not a composition id: ${id}`);
  return id;
}

/** The composition ids in the output of `remotion compositions --quiet` (space separated, on the last line). */
export function parseCompositions(output) {
  const line = String(output).trim().split('\n').filter(Boolean).at(-1) || '';
  return line.split(/\s+/).filter((id) => ID.test(id));
}

/** Runs the project's Remotion CLI; resolves with its output. */
function run(root, args, timeout) {
  return new Promise((resolve, reject) => {
    const cli = cliCommand(root, args);
    execFile(cli.command, cli.args, { cwd: root, timeout, maxBuffer: 16 * 1024 * 1024, env: cli.env },
      (error, stdout, stderr) => {
        if (error) reject(new VideoError('cli', (stderr || stdout || error.message).trim().split('\n').slice(-8).join('\n')));
        else resolve(stdout);
      });
  });
}

/** The composition ids of the project (Remotion bundles it for this: some seconds). */
export async function compositions(root) {
  return parseCompositions(await run(root, ['compositions', '--quiet'], COMPOSITIONS_TIMEOUT_MS));
}

/** One frame of a composition as a PNG in out/stills/; resolves with its absolute path. */
export async function still(root, { id, frame = 0 }) {
  const n = Number.isInteger(frame) && frame >= 0 ? frame : 0;
  const file = path.join(root, 'out', 'stills', `${checkId(id)}-${n}.png`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await run(root, ['still', id, file, `--frame=${n}`, '--image-format=png'], STILL_TIMEOUT_MS);
  return file;
}
