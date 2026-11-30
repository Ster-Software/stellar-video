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

/**
 * Where the project stands: `{ remotion, installed }`. `remotion`: its package.json uses Remotion; `installed`: its
 * CLI is in node_modules (after npm install).
 */
export async function projectStatus(root) {
  if (!root) return { remotion: false, installed: false };
  const remotion = usesRemotion(await packageOf(root));
  const installed = remotion && await fs.access(cliOf(root)).then(() => true, () => false);
  return { remotion, installed };
}

/** The project's own Remotion CLI. */
export const cliOf = (root) => path.join(root, 'node_modules', '.bin', 'remotion');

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
    execFile(cliOf(root), args, { cwd: root, timeout, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, FORCE_COLOR: '0' } },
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
