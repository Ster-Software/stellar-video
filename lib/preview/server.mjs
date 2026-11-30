// The preview of one project: a small HTTP server on localhost that serves the preview page (its bundle from
// build.mjs and the project's public/ folder), sends the panel's commands to the page (/events) and hears the page's
// state (/state). Only 127.0.0.1, on a free port.
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { watchBuild } from './build.mjs';

const MAX_BODY = 1024 * 1024;
const TYPES = {
  '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
  '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
};
const typeOf = (file) => TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The page: the bundle, or the build's errors (and it reloads once they are fixed). */
function page({ files, errors }, theme) {
  const css = files.has('/app.css') ? '<link rel="stylesheet" href="/app.css">' : '';
  const body = errors.length
    ? `<pre class="message">${escapeHtml(errors.join('\n\n'))}</pre>
       <script>new EventSource('/events').onmessage = (e) => { if (JSON.parse(e.data).type === 'reload') location.reload(); };</script>`
    : '<div id="root"></div><script type="module" src="/app.js"></script>';
  // Neutral grey around the video, light or dark as Stellar is; a problem in small monospace.
  const bg = theme === 'light' ? '#f4f4f5' : '#18181b';
  const fg = theme === 'light' ? '#3f3f46' : '#d4d4d8';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Preview</title>
<script>window.remotion_staticBase = '/public';</script>${css}
<style>html,body,#root{margin:0;height:100%;background:${bg};overflow:hidden}
.message{margin:0;padding:16px;color:${fg};font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow:auto;height:100%;box-sizing:border-box}</style>
</head><body>${body}</body></html>`;
}

/**
 * The part of `size` bytes a Range request asks for: `{ start, end }` (inclusive), null for all of it, or false when
 * it can't be served. Video and audio elements ask for parts, and seeking in them needs it.
 */
export function rangeOf(header, size) {
  const range = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!range || (range[1] === '' && range[2] === '')) return null;
  // "bytes=-500" is the last 500 bytes; "bytes=100-" from 100 to the end.
  const start = range[1] === '' ? Math.max(0, size - Number(range[2])) : Number(range[1]);
  const end = range[1] === '' || range[2] === '' ? size - 1 : Math.min(Number(range[2]), size - 1);
  return start > end || start >= size ? false : { start, end };
}

/** Answers with `size` bytes of `type`, all or the part asked for; `body(start, end)` sends them. */
function sendRange(req, res, { size, type }, body) {
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
  const range = rangeOf(req.headers.range, size);
  if (range === false) {
    res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` }).end();
    return;
  }
  const { start, end } = range || { start: 0, end: size - 1 };
  res.writeHead(range ? 206 : 200, {
    ...headers, 'Content-Length': Math.max(0, end - start + 1), ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
  });
  if (size === 0) res.end();
  else body(start, end);
}

/** A file under `dir`, never outside it (no ../). */
function inside(dir, rel) {
  const file = path.resolve(dir, `.${path.posix.normalize(`/${rel}`)}`);
  return file.startsWith(dir + path.sep) ? file : null;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * Starts the preview of project `root`. `onState(state)` with what the page reports. Resolves with
 * `{ url, send(command), state(), dispose() }` once the server listens and the first build is done.
 */
export async function startPreview(root, { onState = () => {}, onBuild = () => {} } = {}) {
  let build = { files: new Map(), errors: [] };
  let state = { compositions: [], selected: null, frame: 0, playing: false, error: null };
  const clients = new Set();
  let firstBuild;
  const built = new Promise((resolve) => { firstBuild = resolve; });

  const send = (command) => {
    const line = `data: ${JSON.stringify(command)}\n\n`;
    for (const res of clients) res.write(line);
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'POST' && url.pathname === '/state') {
        const next = JSON.parse(await readBody(req));
        state = { ...state, ...next };
        onState(state);
        res.writeHead(204).end();
        return;
      }
      if (url.pathname === '/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write(': open\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      if (url.pathname === '/initial') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ selected: state.selected, frame: state.frame }));
        return;
      }
      if (url.pathname === '/' || url.pathname === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(page(build, url.searchParams.get('theme')));
        return;
      }
      if (build.files.has(url.pathname)) {
        const data = build.files.get(url.pathname);
        sendRange(req, res, { size: data.length, type: typeOf(url.pathname) }, (start, end) => res.end(data.subarray(start, end + 1)));
        return;
      }
      const file = url.pathname.startsWith('/public/') && inside(path.join(root, 'public'), decodeURIComponent(url.pathname.slice('/public/'.length)));
      if (file) {
        // Streamed: a video in public/ can be large.
        const { size } = await fs.stat(file);
        sendRange(req, res, { size, type: typeOf(file) }, (start, end) => {
          createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
        });
        return;
      }
      res.writeHead(404).end();
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });

  const watcher = await watchBuild(root, (next) => {
    build = next;
    onBuild(next);
    firstBuild();
    send({ type: 'reload' });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  await built;
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}/`,
    send,
    state: () => state,
    dispose: async () => {
      for (const res of clients) res.end();
      clients.clear();
      server.close();
      await watcher.dispose();
    },
  };
}
