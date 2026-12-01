// Remotion's browser (Chrome Headless Shell, ~100 MB) for videos that run on this extension's Remotion: fetched once
// per computer, never into a project. Stellar fetches it while installing the extension (setup.mjs, manifest
// "setup"); the extension makes sure at its start (an older Stellar runs no setup), and a render waits for it.
// Where: remotion/ in the extension's storage folder (kept across updates, removed with the extension); the CLI runs
// there with a package.json of its own, so Remotion puts it in remotion/node_modules/.remotion.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BUNDLED_CLI, EXTENSION_DIR, nodeEnv } from './runtime.mjs';
import { parseProgress, stripAnsi } from './progress.mjs';
import { VideoError } from './errors.mjs';

// "Has browser at /…/chrome-headless-shell", the CLI's last line once it is there.
const HAS_BROWSER = /Has browser at (.+?)\s*$/m;
const LOG_LINES = 20;

let found = null;
let pending = null;
// Where it goes: set from the extension's storage folder (setBrowserHome); the extension's own folder without one.
let home = EXTENSION_DIR;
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

/** The browser's folder: remotion/ in `storagePath` (the extension's storage folder). */
export const browserHomeIn = (storagePath) => path.join(storagePath, 'remotion');

/** Fetch it into `storagePath` from now on (context.storagePath). */
export function setBrowserHome(storagePath) {
  if (!storagePath) return;
  home = browserHomeIn(storagePath);
  found = null;
}

/** The path of the browser out of `browser ensure`'s output, or null. */
export const browserPathIn = (output) => HAS_BROWSER.exec(stripAnsi(output))?.[1] || null;

/**
 * Makes sure the browser is in `dir` (fetched when it isn't); `onPercent(percent)` while it downloads. Resolves with
 * its path.
 */
export function fetchBrowser(dir, onPercent = () => {}) {
  if (dir !== EXTENSION_DIR) {
    fs.mkdirSync(dir, { recursive: true });
    const pkg = path.join(dir, 'package.json');
    if (!fs.existsSync(pkg)) fs.writeFileSync(pkg, '{ "private": true }\n');
  }
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BUNDLED_CLI, 'browser', 'ensure'], { cwd: dir, env: nodeEnv() });
    const log = [];
    const onData = (chunk) => {
      for (const line of String(chunk).split(/[\r\n]+/).filter(Boolean)) {
        log.push(stripAnsi(line));
        const progress = parseProgress(line);
        if (progress?.stage === 'downloading') onPercent(progress.percent);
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
    pending = fetchBrowser(home, tell).then(
      (at) => { found = at; pending = null; tell(null); return at; },
      (error) => { pending = null; tell(null); throw error; },
    );
  }
  return pending;
}
