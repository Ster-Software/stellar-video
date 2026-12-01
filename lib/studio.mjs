// Remotion Studio, one per project: started by the extension with the project's own CLI, on a free port, without a
// browser of its own (the panel shows it). It stops with the extension.
import { spawn } from 'node:child_process';
import net from 'node:net';
import { ensureBrowser } from './browser.mjs';
import { VideoError } from './errors.mjs';
import { cliCommand, hasOwnRemotion } from './runtime.mjs';

const READY_TIMEOUT_MS = 90_000;
// "Server ready - Local: http://localhost:3001, Network: …"
const READY = /Local:\s*(http:\/\/\S+?)[,\s]/;
const LOG_LINES = 200;

/** A free TCP port on this machine. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// Colour codes: Studio underlines its URLs even with FORCE_COLOR=0.
const ANSI = /\u001b\[[0-9;]*m/g;

/** The URL in Studio's output once it is ready, else null. */
export function readyUrl(text) {
  return READY.exec(`${String(text).replace(ANSI, '')} `)?.[1] || null;
}

/** root → Promise of { child, url, ready (Promise of url), log: [lines] } (a promise at once, so two asks share one). */
const studios = new Map();
// root → the entry whose process runs now.
const current = new Map();
let logger = () => {};
export const setStudioLogger = (fn) => { logger = fn; };

function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  // Its own process group: Studio's bundler workers stop with it.
  try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
}

async function launch(root, port) {
  // Studio renders too (its own Render button): with the extension's Remotion, on the shared browser.
  const browser = hasOwnRemotion(root) ? null : await ensureBrowser();
  const cli = cliCommand(root, ['studio', '--no-open', `--port=${port}`], { env: { BROWSER: 'none' }, browser });
  const child = spawn(cli.command, cli.args, { cwd: root, detached: true, env: cli.env });
  const entry = { child, url: null, log: [] };
  entry.ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new VideoError('studioTimeout', lastLines(entry))), READY_TIMEOUT_MS);
    const onData = (chunk) => {
      const text = String(chunk).replace(ANSI, '');
      entry.log.push(...text.split('\n').filter(Boolean));
      if (entry.log.length > LOG_LINES) entry.log.splice(0, entry.log.length - LOG_LINES);
      const url = !entry.url && readyUrl(text);
      if (url) {
        entry.url = url;
        clearTimeout(timer);
        logger(`Studio ${root}: ${url}`);
        resolve(url);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (error) => { clearTimeout(timer); reject(new VideoError('studioFailed', error.message)); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (current.get(root) === entry) { current.delete(root); studios.delete(root); }
      logger(`Studio ${root} stopped (${code})`);
      reject(new VideoError('studioFailed', lastLines(entry)));
    });
  });
  current.set(root, entry);
  // Nobody waits for it once it is ready; an exit after that must not be an unhandled rejection.
  entry.ready.catch(() => {});
  return entry;
}

const lastLines = (entry) => entry.log.slice(-8).join('\n');

/** The URL of the project's Studio, started when it isn't running. */
export async function studioUrl(root) {
  if (!studios.has(root)) {
    const starting = freePort().then((port) => launch(root, port));
    studios.set(root, starting);
    starting.catch(() => { if (studios.get(root) === starting) studios.delete(root); });
  }
  return (await studios.get(root)).ready;
}

/** Stops the project's Studio (a restart: the next studioUrl starts a new one). */
export function stopStudio(root) {
  const entry = current.get(root);
  studios.delete(root);
  current.delete(root);
  stopChild(entry?.child);
}

export function stopAll() {
  for (const root of new Set([...studios.keys(), ...current.keys()])) stopStudio(root);
}
