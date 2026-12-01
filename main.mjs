// Video: Remotion videos in Stellar. The panel plays the project's compositions (a preview made with Remotion's own
// @remotion/player, lib/preview/) with Stellar's controls around it, a chat beside it that writes the compositions,
// and renders with Remotion's CLI. Remotion Studio stays available from the menu. A video uses the Remotion in its
// own node_modules, or else the one that comes with this extension (lib/runtime.mjs): then a project needs nothing
// installed, and Remotion's browser is fetched once for the whole computer (lib/browser.mjs).
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { browser, chats, commands, i18n, notify, panels, project, settings, storage, terminal } from 'stellar/extension';
import { VideoError, cleanFolder, projectStatus as statusIn } from './lib/remotion.mjs';
import { setStudioLogger, stopAll as stopAllStudios, studioUrl } from './lib/studio.mjs';
import { onPreviewState, previewOf, setPreviewLogger, stopAllPreviews, stopPreview } from './lib/preview/service.mjs';
import { cancelAll, cancelRender, render, renderOf } from './lib/render.mjs';
import { ensureChat } from './lib/chat.mjs';
import { browserProgress, ensureBrowser, onBrowserProgress, setBrowserHome } from './lib/browser.mjs';
import { hasBundledRemotion } from './lib/runtime.mjs';
import { writeTemplate } from './lib/template.mjs';

const PANEL = 'video';
const INSTALL = 'npm install';

/** The folder for a video in a project (Settings → Extensies → Video), checked. */
const videoFolder = async () => cleanFolder(await settings.get('video.folder'));
/** Where the project stands, with the folder of the setting. */
const projectStatus = async (root) => statusIn(root, await videoFolder());
// The commands the panel may send to its preview page.
const PREVIEW_COMMANDS = new Set(['select', 'seek', 'play', 'pause', 'toggle']);

function rootOrThrow() {
  const root = project.root;
  if (!root) throw new VideoError('noProject', i18n.t('error.noProject'));
  return root;
}

/** The folder of the project's video (the project itself or e.g. video/), installed; else a VideoError. */
async function videoDir() {
  const status = await projectStatus(rootOrThrow());
  if (!status.remotion) throw new VideoError('noRemotion', i18n.t('error.noRemotion'));
  if (!status.installed) throw new VideoError('notInstalled', i18n.t('error.notInstalled'));
  return status.dir;
}

// What to do about a problem, as the button on its toast (commands of this extension, in manifest.json).
const FIXES = {
  notInstalled: { label: 'notice.install', command: 'video.install' },
};

/** A problem as a toast, with the button that fixes it when there is one. */
function report(error) {
  const fix = FIXES[error?.code];
  const key = `notice.${error?.code}`;
  const title = error?.code && i18n.t(key) !== key ? i18n.t(key) : i18n.t('failed');
  notify.error({
    title,
    body: String(error?.message || error),
    ...(fix ? { action: { label: i18n.t(fix.label), command: fix.command } } : {}),
  }).catch(() => {});
}

/** A panel action: a failure goes to a toast, the panel gets null. */
const act = (fn) => async (args) => {
  try {
    return await fn(args || {});
  } catch (error) {
    report(error);
    return null;
  }
};

const providerOf = async () => ((await settings.get('video.agent')) === 'codex' ? 'codex' : 'claude');

// What video.openFile opens: a render in a project's out/ folder, nothing else (it starts the system's app for it).
const RENDERED = /[\\/]out[\\/][^\\/]+\.(mp4|webm|mov|gif|png)$/i;

/** Opens a rendered file with the system's app. */
function openFile(file) {
  if (!path.isAbsolute(file) || !RENDERED.test(file)) return;
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  spawn(command, [file], { detached: true, stdio: 'ignore' }).unref();
}

/** Renders a composition in the background; the panel shows its progress, a toast says when it is done. */
async function startRender({ id, still = false }) {
  const root = await videoDir();
  const emit = (progress) => panels.emit(PANEL, 'render', { root, render: progress });
  const done = render(root, { id, still: Boolean(still) }, emit);
  emit(renderOf(root));
  done.then((file) => {
    emit(null);
    notify.success({
      title: i18n.t('notice.rendered', { id }), body: path.relative(root, file),
      action: { label: i18n.t('notice.open'), command: 'video.openFile', args: { file } },
    }).catch(() => {});
  }, (error) => {
    emit(null);
    if (error.code !== 'cancelled') report({ code: 'renderFailed', message: error.message });
  });
  return true;
}

const handlers = {
  /** Where the project stands: `{ root, dir, remotion, installed }` (dir: the folder of its video). */
  status: async () => ({ root: project.root || null, ...(await projectStatus(project.root)) }),
  /** How far Remotion's browser is fetched (0–100), or null when it isn't being fetched. */
  browser: async () => browserProgress(),
  /** The video's preview: its URL and what the page last reported; started when needed. */
  preview: act(async () => {
    const dir = await videoDir();
    const preview = await previewOf(dir);
    return { url: preview.url, state: preview.state(), render: renderOf(dir) };
  }),
  /** A command for the preview page: select { id }, seek { frame }, play, pause, toggle. */
  command: act(async (command) => {
    if (!PREVIEW_COMMANDS.has(command?.type)) throw new VideoError('badCommand', String(command?.type));
    (await previewOf(await videoDir())).send(command);
    return true;
  }),
  render: act(startRender),
  cancelRender: act(async () => cancelRender(await videoDir())),
  /** The project's video chat (its id, for <Chat>). */
  chat: act(async () => ensureChat({ chats, storage, root: rootOrThrow(), provider: await providerOf() })),
  install: act(() => install()),
  addVideo: act(() => addVideo()),
  /** Remotion Studio of the project in Stellar's browser, for what the panel doesn't do (props, assets). */
  openStudio: act(async () => browser.navigate(await studioUrl(await videoDir()), { newTab: true })),
  /** A fresh preview: its server and bundle made again. */
  reload: act(async () => {
    const dir = await videoDir();
    await stopPreview(dir);
    panels.emit(PANEL, 'changed', { root: dir });
    return true;
  }),
};

// How long and how often to look whether a terminal's work (npm install) is there. The terminal stays
// open as a shell afterwards, so its exit says nothing; the result on disk does.
const SETTLE_TIMEOUT_MS = 15 * 60 * 1000;
const SETTLE_EVERY_MS = 2000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolves true once `check()` is true (looked at every 2 s), false after 15 minutes. */
async function settled(check) {
  for (let waited = 0; waited < SETTLE_TIMEOUT_MS; waited += SETTLE_EVERY_MS) {
    if (await check()) return true;
    await sleep(SETTLE_EVERY_MS);
  }
  return false;
}

/** The project's video ready to use (installed), for settled(). */
const installedIn = (root) => async () => (await projectStatus(root)).installed;

/** npm install in the video's folder; the panel starts its preview once it is there. */
async function install() {
  const root = rootOrThrow();
  const { dir } = await projectStatus(root);
  if (!dir) throw new VideoError('noRemotion', i18n.t('error.noRemotion'));
  await terminal.run(INSTALL, { title: INSTALL, cwd: dir });
  settled(installedIn(root)).then((ok) => { if (ok) panels.emit(PANEL, 'changed', { root: dir }); });
  return true;
}

/** A video in a project that has none: the extension's template in the folder of the setting, ready at once. */
async function addVideo() {
  const root = rootOrThrow();
  if ((await projectStatus(root)).remotion) return true;
  const folder = await videoFolder();
  const target = path.join(root, folder);
  if (await fs.access(target).then(() => true, () => false)) throw new VideoError('folderTaken', i18n.t('error.folderTaken', { folder }));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await writeTemplate(target);
  panels.emit(PANEL, 'changed', { root: target });
  return true;
}

/** Remotion's browser fetched in the background (once per computer), its progress shown in the panel. */
function fetchBrowser(context) {
  if (!hasBundledRemotion()) return;
  ensureBrowser().then(
    (at) => context.log(`Browser: ${at}`),
    (error) => context.log(`Browser not fetched: ${error.message}`),
  );
}

/** A command: its failure as a toast. */
const guarded = (fn) => async (...args) => {
  try {
    return await fn(...args);
  } catch (error) {
    report(error);
    return null;
  }
};

export async function activate(context) {
  setStudioLogger((text) => context.log(text));
  setPreviewLogger((text) => context.log(text));
  // Every panel hears every project's state; it keeps its own (root).
  onPreviewState((root, state) => panels.emit(PANEL, 'state', { root, state }));
  setBrowserHome(context.storagePath);
  const offBrowser = onBrowserProgress((percent) => panels.emit(PANEL, 'browser', { percent }));
  fetchBrowser(context);
  context.subscriptions.push(
    { dispose: offBrowser },
    commands.register('video.open', () => panels.open(PANEL)),
    commands.register('video.install', guarded(install)),
    commands.register('video.add', guarded(async () => { await panels.open(PANEL); return addVideo(); })),
    commands.register('video.openFile', (args) => { if (typeof args?.file === 'string') openFile(args.file); }),
    panels.handle(PANEL, handlers),
    { dispose: () => { cancelAll(); stopAllStudios(); stopAllPreviews(); } },
  );
}

export async function deactivate() {
  cancelAll();
  stopAllStudios();
  await stopAllPreviews();
}
