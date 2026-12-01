// Rendering a composition with the project's own Remotion CLI (so remotion.config applies), in the background, with
// its progress read from the CLI's output. One render per project at a time.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ensureBrowser, onBrowserProgress as onBrowserDownload } from './browser.mjs';
import { parseProgress } from './progress.mjs';
import { VideoError, checkId } from './remotion.mjs';
import { cliCommand, hasOwnRemotion } from './runtime.mjs';

export { parseProgress };

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const LOG_LINES = 40;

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
 * Renders composition `id` (a still to PNG, else MP4). `onProgress(render)` while it runs (also while Remotion's
 * browser is fetched first). Resolves with the absolute path of the file; rejects with the CLI's last lines when it
 * fails, or code 'cancelled' when stopped.
 */
export function render(root, { id, still = false }, onProgress = () => {}) {
  if (running.has(root)) throw new VideoError('busy', 'A render is already running.');
  const file = outputOf(id, still);
  const job = { id, file, child: null, progress: null, log: [], cancelled: false };
  running.set(root, job);
  return start(root, job, still, onProgress).finally(() => running.delete(root));
}

/** The browser for the extension's Remotion, its download shown as the render's progress. */
async function browserFor(root, job, onProgress) {
  if (hasOwnRemotion(root)) return null;
  const off = onBrowserDownload((percent) => {
    if (percent === null) return;
    job.progress = { stage: 'downloading', percent };
    onProgress(renderOf(root));
  });
  try {
    return await ensureBrowser();
  } finally {
    off();
  }
}

async function start(root, job, still, onProgress) {
  const browser = await browserFor(root, job, onProgress).catch((error) => {
    throw new VideoError('renderFailed', error.message);
  });
  if (job.cancelled) throw new VideoError('cancelled', 'Stopped.');
  const cli = cliCommand(root, [still ? 'still' : 'render', job.id, job.file], { browser });
  const child = spawn(cli.command, cli.args, { cwd: root, detached: true, env: cli.env });
  job.child = child;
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
    child.on('error', (error) => reject(new VideoError('renderFailed', error.message)));
    child.on('exit', (code) => {
      if (job.cancelled) reject(new VideoError('cancelled', 'Stopped.'));
      else if (code === 0) resolve(path.join(root, job.file));
      else reject(new VideoError('renderFailed', job.log.slice(-8).join('\n')));
    });
  });
}

/** Stops the project's render, if one runs. */
export function cancelRender(root) {
  const job = running.get(root);
  if (!job) return false;
  job.cancelled = true;
  // Still fetching the browser: the render stops once that is done.
  if (!job.child) return true;
  try { process.kill(-job.child.pid, 'SIGTERM'); } catch { job.child.kill('SIGTERM'); }
  return true;
}

export function cancelAll() {
  for (const root of [...running.keys()]) cancelRender(root);
}
