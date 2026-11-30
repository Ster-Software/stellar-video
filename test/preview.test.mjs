import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { overallPercent, outputOf, parseProgress } from '../lib/render.mjs';
import { entryOf } from '../lib/preview/build.mjs';
import { formatTime } from '../panels/video/time.js';

test('parseProgress reads the CLI\'s stages', () => {
  assert.deepEqual(parseProgress('Bundling 69%'), { stage: 'bundling', percent: 69 });
  assert.deepEqual(parseProgress('Rendered 30/115, time remaining: 4s'), { stage: 'rendering', done: 30, total: 115 });
  assert.deepEqual(parseProgress('\u001b[2mEncoded 10/115\u001b[22m'), { stage: 'encoding', done: 10, total: 115 });
  assert.deepEqual(parseProgress('Getting Headless Shell - 70.1 Mb/140.2 Mb'), { stage: 'downloading', percent: 50 });
  assert.equal(parseProgress('+ out/Title.mp4 11.5 kB'), null);
});

test('overallPercent spreads the stages over 0–100', () => {
  assert.equal(overallPercent({ stage: 'bundling', percent: 100 }), 10);
  assert.equal(overallPercent({ stage: 'rendering', done: 50, total: 100 }), 50);
  assert.equal(overallPercent({ stage: 'encoding', done: 100, total: 100 }), 100);
  assert.equal(overallPercent(null), 0);
});

test('a render goes to out/<id>.mp4, a still to .png', () => {
  assert.equal(outputOf('Intro'), path.join('out', 'Intro.mp4'));
  assert.equal(outputOf('Cover', true), path.join('out', 'Cover.png'));
  assert.throws(() => outputOf('../x'));
});

test('entryOf follows setEntryPoint, else src/index.ts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-entry-'));
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'index.ts'), '');
  assert.equal(entryOf(dir), path.join(dir, 'src', 'index.ts'));
  fs.writeFileSync(path.join(dir, 'video.tsx'), '');
  fs.writeFileSync(path.join(dir, 'remotion.config.ts'), "Config.setEntryPoint('./video.tsx');");
  assert.equal(entryOf(dir), path.join(dir, 'video.tsx'));
  fs.rmSync(dir, { recursive: true });
});

test('formatTime shows m:ss.ff', () => {
  assert.equal(formatTime(0, 30), '0:00.00');
  assert.equal(formatTime(95, 30), '0:03.05');
  assert.equal(formatTime(1830, 30), '1:01.00');
});

test('rangeOf reads a Range header', async () => {
  const { rangeOf } = await import('../lib/preview/server.mjs');
  assert.equal(rangeOf(undefined, 100), null);
  assert.deepEqual(rangeOf('bytes=0-9', 100), { start: 0, end: 9 });
  assert.deepEqual(rangeOf('bytes=90-', 100), { start: 90, end: 99 });
  assert.deepEqual(rangeOf('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(rangeOf('bytes=50-500', 100), { start: 50, end: 99 });
  assert.equal(rangeOf('bytes=200-', 100), false);
});
