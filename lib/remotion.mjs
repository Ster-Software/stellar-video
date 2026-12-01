// Where a project's video is, and Remotion's CLI on it (compositions, a still). A video brings Remotion in its own
// node_modules, or uses the one of this extension (runtime.mjs). Remotion's license: https://remotion.dev/license.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureBrowser } from './browser.mjs';
import { hasVideoEntry } from './entry.mjs';
import { VideoError } from './errors.mjs';
import { cliCommand, hasBundledRemotion, hasOwnRemotion } from './runtime.mjs';

export { VideoError };

const COMPOSITIONS_TIMEOUT_MS = 120_000;
const STILL_TIMEOUT_MS = 180_000;
// A composition id: letters, digits, "-" and "_" (as Remotion allows).
const ID = /^[A-Za-z0-9_-]+$/;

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

/** Whether `dir` holds a video: a package.json with Remotion, or an entry file that registers a root. */
const isVideo = async (dir) => usesRemotion(await packageOf(dir)) || hasVideoEntry(dir);

/** The folder of the project's Remotion video (absolute), or null when it has none. */
export async function videoDirOf(root, preferred = DEFAULT_FOLDER) {
  if (!root) return null;
  for (const folder of new Set(['', cleanFolder(preferred), ...USUAL_FOLDERS])) {
    const dir = path.join(root, folder);
    if (await isVideo(dir)) return dir;
  }
  for (const workspace of WORKSPACES) {
    const entries = await fs.readdir(path.join(root, workspace), { withFileTypes: true }).catch(() => []);
    for (const entry of entries.filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      const dir = path.join(root, workspace, entry.name);
      if (await isVideo(dir)) return dir;
    }
  }
  return null;
}

/**
 * Where the project stands: `{ dir, remotion, installed }`. `dir`: the folder of its video (see videoDirOf);
 * `remotion`: there is one; `installed`: it can run. A video whose package.json lists Remotion runs on its own, after
 * npm install; any other video on this extension's Remotion.
 */
export async function projectStatus(root, folder = DEFAULT_FOLDER) {
  const dir = await videoDirOf(root, folder);
  if (!dir) return { dir: null, remotion: false, installed: false };
  const own = usesRemotion(await packageOf(dir));
  return { dir, remotion: true, installed: own ? hasOwnRemotion(dir) : hasBundledRemotion() };
}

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

/** Runs Remotion's CLI on the video in `root`; resolves with its output. */
async function run(root, args, timeout) {
  const browser = hasOwnRemotion(root) ? null : await ensureBrowser();
  const cli = cliCommand(root, args, { browser });
  return new Promise((resolve, reject) => {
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
