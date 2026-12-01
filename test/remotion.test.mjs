import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { checkId, parseCompositions, usesRemotion } from '../lib/remotion.mjs';
import { BUNDLED_CLI, cliCommand } from '../lib/runtime.mjs';
import { browserPathIn } from '../lib/browser.mjs';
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

test('cliCommand uses a video\'s own Remotion when it has one, on this process\'s Node', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-own-'));
  const cli = path.join(dir, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
  fs.mkdirSync(path.dirname(cli), { recursive: true });
  fs.writeFileSync(cli, '');
  const command = cliCommand(dir, ['render', 'Logo', 'out/Logo.mp4'], { env: { BROWSER: 'none' } });
  assert.equal(command.command, process.execPath);
  assert.deepEqual(command.args, [cli, 'render', 'Logo', 'out/Logo.mp4']);
  assert.equal(command.env.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(command.env.BROWSER, 'none');
  fs.rmSync(dir, { recursive: true });
});

test('cliCommand runs a video without Remotion on the extension\'s, with its entry, config and browser', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-bundled-'));
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'index.ts'), 'registerRoot(Root);');
  const command = cliCommand(dir, ['still', 'Logo', 'out/Logo.png'], { browser: '/b/chrome-headless-shell' });
  assert.equal(command.args[0], BUNDLED_CLI);
  assert.deepEqual(command.args.slice(1, 5), ['still', path.join(dir, 'src', 'index.ts'), 'Logo', 'out/Logo.png']);
  assert.match(command.args[5], /^--config=.*runtime[\\/]remotion\.config\.ts$/);
  assert.equal(command.env.STELLAR_VIDEO_DIR, dir);
  assert.equal(command.env.STELLAR_VIDEO_BROWSER, '/b/chrome-headless-shell');
  fs.rmSync(path.join(dir, 'src'), { recursive: true });
  assert.throws(() => cliCommand(dir, ['render', 'Logo']), /entry file/);
  fs.rmSync(dir, { recursive: true });
});

test('browserPathIn reads where Remotion\'s browser is', () => {
  assert.equal(browserPathIn('Downloading…\nHas browser at /x/chrome-headless-shell\n'), '/x/chrome-headless-shell');
  assert.equal(browserPathIn('Getting Headless Shell - 1 Mb/2 Mb'), null);
});

test('videoDirOf also finds a video without packages: an entry file that registers a root', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const { videoDirOf, projectStatus } = await import('../lib/remotion.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'video-light-'));
  fs.writeFileSync(path.join(root, 'package.json'), '{"dependencies":{"react":"19"}}');
  fs.mkdirSync(path.join(root, 'video', 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'video', 'src', 'index.ts'), 'export {};');
  assert.equal(await videoDirOf(root), null);
  fs.writeFileSync(path.join(root, 'video', 'src', 'index.ts'), "import { registerRoot } from 'remotion';\nregisterRoot(R);");
  assert.equal(await videoDirOf(root), path.join(root, 'video'));
  const status = await projectStatus(root);
  assert.equal(status.remotion, true);
  assert.equal(status.installed, fs.existsSync(BUNDLED_CLI));
  fs.rmSync(root, { recursive: true });
});

test('writeTemplate makes a video that videoDirOf finds', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const { videoDirOf } = await import('../lib/remotion.mjs');
  const { writeTemplate } = await import('../lib/template.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'video-template-'));
  await writeTemplate(path.join(root, 'video'));
  assert.ok(fs.existsSync(path.join(root, 'video', '.gitignore')));
  assert.ok(!fs.existsSync(path.join(root, 'video', 'gitignore')));
  assert.equal(await videoDirOf(root), path.join(root, 'video'));
  await assert.rejects(writeTemplate(path.join(root, 'video')));
  fs.rmSync(root, { recursive: true });
});
