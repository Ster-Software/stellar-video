// Rendering a composition with the project's own Remotion CLI (so remotion.config applies), in the background, with
// its progress read from the CLI's output. One render per project at a time.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { VideoError, checkId, cliCommand } from './remotion.mjs';

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const LOG_LINES = 40;

/** What a line of the CLI's output says about its progress: `{ stage, done, total }` or `{ stage, percent }`, or null. */
export function parseProgress(line) {
  const text = String(line).replace(ANSI, '');
  // The first render of a project fetches Remotion's browser: "Getting Headless Shell - 114.6 Mb/140.3 Mb".
  const download = /Getting Headless Shell\D*([\d.]+)\s*Mb\/([\d.]+)\s*Mb/i.exec(text);
  if (download) return { stage: 'downloading', percent: Math.round((Number(download[1]) / Number(download[2])) * 100) };
  const bundling = /Bundling\s+(\d+)%/.exec(text);
  if (bundling) return { stage: 'bundling', percent: Number(bundling[1]) };
  const counted = /(Rendered|Encoded|Stitched)\s+(\d+)\/(\d+)/.exec(text);
  if (counted) return { stage: counted[1] === 'Rendered' ? 'rendering' : 'encoding', done: Number(counted[2]), total: Number(counted[3]) };
  return null;
}

/** 0–100 over the whole render: bundling the first 10, rendering up to 90, encoding the rest. A download its own. */
export function overallPercent(progress) {
  if (!progress) return 0;
  if (progress.stage === 'downloading') return progress.percent;
  if (progress.stage === 'bundling') return Math.round(progress.percent * 0.1);
  const part = progress.total ? progress.done / progress.total : 0;
  return Math.round(progress.stage === 'rendering' ? 10 + part * 80 : 90 + part * 10);
}

/** The file a render of `id` goes to, relative to the project. */
export const outputOf = (id, still = false) => path.join('out', `${checkId(id)}.${still ? 'png' : 'mp4'}`);

/** root → { id, child, progress } */
const running = new Map();

export const renderOf = (root) => {
  const job = running.get(root);
  return job ? { id: job.id, file: job.file, percent: overallPercent(job.progress), stage: job.progress?.stage || 'bundling' } : null;
};

/**
 * Renders composition `id` (a still to PNG, else MP4). `onProgress(render)` while it runs. Resolves with the absolute
 * path of the file; rejects with the CLI's last lines when it fails, or code 'cancelled' when stopped.
 */
export function render(root, { id, still = false }, onProgress = () => {}) {
  if (running.has(root)) throw new VideoError('busy', 'A render is already running.');
  const file = outputOf(id, still);
  const cli = cliCommand(root, [still ? 'still' : 'render', id, file]);
  const child = spawn(cli.command, cli.args, { cwd: root, detached: true, env: cli.env });
  const job = { id, file, child, progress: null, log: [], cancelled: false };
  running.set(root, job);
  const onData = (chunk) => {
    for (const line of String(chunk).split(/[\r\n]+/).filter(Boolean)) {
      job.log.push(line.replace(ANSI, ''));
      const progress = parseProgress(line);
      if (progress) {
        job.progress = progress;
        onProgress(renderOf(root));
      }
    }
    if (job.log.length > LOG_LINES) job.log.splice(0, job.log.length - LOG_LINES);
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  return new Promise((resolve, reject) => {
    child.on('error', (error) => { running.delete(root); reject(new VideoError('renderFailed', error.message)); });
    child.on('exit', (code) => {
      running.delete(root);
      if (job.cancelled) reject(new VideoError('cancelled', 'Stopped.'));
      else if (code === 0) resolve(path.join(root, file));
      else reject(new VideoError('renderFailed', job.log.slice(-8).join('\n')));
    });
  });
}

/** Stops the project's render, if one runs. */
export function cancelRender(root) {
  const job = running.get(root);
  if (!job) return false;
  job.cancelled = true;
  try { process.kill(-job.child.pid, 'SIGTERM'); } catch { job.child.kill('SIGTERM'); }
  return true;
}

export function cancelAll() {
  for (const root of [...running.keys()]) cancelRender(root);
}
