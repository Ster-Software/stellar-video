// Remotion's browser (Chrome Headless Shell, ~100 MB) for videos that run on this extension's Remotion: fetched once
// per computer, by the extension's CLI started in the extension's folder, so it lands in its node_modules/.remotion
// and never in a project. Started when the extension starts; a render that needs it waits for it.
import { spawn } from 'node:child_process';
import { BUNDLED_CLI, EXTENSION_DIR, nodeEnv } from './runtime.mjs';
import { parseProgress, stripAnsi } from './progress.mjs';
import { VideoError } from './errors.mjs';

// "Has browser at /…/chrome-headless-shell", the CLI's last line once it is there.
const HAS_BROWSER = /Has browser at (.+?)\s*$/m;
const LOG_LINES = 20;

let found = null;
let pending = null;
let percent = null;
const listeners = new Set();

const tell = (value) => {
  percent = value;
  for (const listener of listeners) listener(value);
};

/** While the browser is being fetched: how far (0–100); else null. */
export const browserProgress = () => percent;

/** `fn(percent | null)` while the browser is fetched (null when done); returns the unsubscribe. */
export function onBrowserProgress(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The path of the browser out of `browser ensure`'s output, or null. */
export const browserPathIn = (output) => HAS_BROWSER.exec(stripAnsi(output))?.[1] || null;

function fetchBrowser() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BUNDLED_CLI, 'browser', 'ensure'], { cwd: EXTENSION_DIR, env: nodeEnv() });
    const log = [];
    const onData = (chunk) => {
      for (const line of String(chunk).split(/[\r\n]+/).filter(Boolean)) {
        log.push(stripAnsi(line));
        const progress = parseProgress(line);
        if (progress?.stage === 'downloading') tell(progress.percent);
      }
      if (log.length > LOG_LINES) log.splice(0, log.length - LOG_LINES);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (error) => reject(new VideoError('browserFailed', error.message)));
    child.on('exit', (code) => {
      const at = browserPathIn(log.join('\n'));
      if (code === 0 && at) resolve(at);
      else reject(new VideoError('browserFailed', log.slice(-8).join('\n') || `exit ${code}`));
    });
  });
}

/** The browser's path, fetched first when it isn't there (once: callers at the same time share it). */
export function ensureBrowser() {
  if (found) return Promise.resolve(found);
  if (!pending) {
    pending = fetchBrowser().then(
      (at) => { found = at; pending = null; tell(null); return at; },
      (error) => { pending = null; tell(null); throw error; },
    );
  }
  return pending;
}
