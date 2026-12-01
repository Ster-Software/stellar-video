import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { checkId, cliCommand, parseCompositions, usesRemotion } from '../lib/remotion.mjs';
import { readyUrl } from '../lib/studio.mjs';

test('parseCompositions reads the ids on the last line', () => {
  assert.deepEqual(parseCompositions('Got Headless Shell\nLogo Title HelloWorld\n'), ['Logo', 'Title', 'HelloWorld']);
  assert.deepEqual(parseCompositions(''), []);
});

test('usesRemotion looks at dependencies and devDependencies', () => {
  assert.equal(usesRemotion({ dependencies: { remotion: '4' } }), true);
  assert.equal(usesRemotion({ devDependencies: { '@remotion/cli': '4' } }), true);
  assert.equal(usesRemotion({ dependencies: { react: '19' } }), false);
  assert.equal(usesRemotion(null), false);
});

test('checkId refuses anything that is not a composition id', () => {
  assert.equal(checkId('Hello-World_2'), 'Hello-World_2');
  assert.throws(() => checkId('a; rm -rf ~'));
  assert.throws(() => checkId('../x'));
  assert.throws(() => checkId(''));
});

test('readyUrl finds the local URL in Studio\'s output', () => {
  assert.equal(readyUrl('Server ready - Local: http://localhost:3001, Network: http://192.168.2.1:3001'), 'http://localhost:3001');
  assert.equal(readyUrl('Server ready - Local: \u001b[4mhttp://localhost:3998\u001b[24m, Network: x'), 'http://localhost:3998');
  assert.equal(readyUrl('Building...'), null);
});

test('videoDirOf finds the video in the project, video/ or a workspace', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { videoDirOf } = await import('../lib/remotion.mjs');
  const make = (dir, deps) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ dependencies: deps })); };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'video-dir-'));
  make(root, { react: '19' });
  assert.equal(await videoDirOf(root), null);
  make(path.join(root, 'apps', 'promo'), { remotion: '4' });
  assert.equal(await videoDirOf(root), path.join(root, 'apps', 'promo'));
  make(path.join(root, 'video'), { remotion: '4' });
  assert.equal(await videoDirOf(root), path.join(root, 'video'));
  make(root, { remotion: '4' });
  assert.equal(await videoDirOf(root), root);
  assert.equal(await videoDirOf(null), null);
  fs.rmSync(root, { recursive: true });
});

test('cleanFolder keeps a safe relative folder, else the default', async () => {
  const { cleanFolder } = await import('../lib/remotion.mjs');
  assert.equal(cleanFolder('apps/video'), 'apps/video');
  assert.equal(cleanFolder(' /promo/ '), 'promo');
  assert.equal(cleanFolder('../elsewhere'), 'video');
  assert.equal(cleanFolder('a/../../b'), 'video');
  assert.equal(cleanFolder('x; rm -rf ~'), 'video');
  assert.equal(cleanFolder(''), 'video');
  assert.equal(cleanFolder(undefined), 'video');
});

test('cliCommand runs the CLI with this process own Node, not the .bin shim that needs node on the PATH', () => {
  const cli = cliCommand('/p', ['render', 'Logo'], { BROWSER: 'none' });
  assert.equal(cli.command, process.execPath);
  assert.deepEqual(cli.args, [path.join('/p', 'node_modules', '@remotion', 'cli', 'remotion-cli.js'), 'render', 'Logo']);
  assert.equal(cli.env.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(cli.env.BROWSER, 'none');
});
