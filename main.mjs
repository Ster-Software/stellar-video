// Video: Remotion videos in Stellar. The panel plays the project's compositions (a preview made with Remotion's own
// @remotion/player, lib/preview/) with Stellar's controls around it, a chat beside it that writes the compositions,
// and renders with Remotion's CLI. Remotion Studio stays available from the menu. Remotion itself comes with each
// project, never with this extension.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { browser, chats, commands, i18n, notify, panels, project, settings, storage, terminal } from 'stellar/extension';
import { VideoError, projectStatus } from './lib/remotion.mjs';
import { setStudioLogger, stopAll as stopAllStudios, studioUrl } from './lib/studio.mjs';
import { onPreviewState, previewOf, setPreviewLogger, stopAllPreviews, stopPreview } from './lib/preview/service.mjs';
import { cancelAll, cancelRender, render, renderOf } from './lib/render.mjs';
import { ensureChat } from './lib/chat.mjs';

const PANEL = 'video';
const INSTALL = 'npm install';
// The commands the panel may send to its preview page.
const PREVIEW_COMMANDS = new Set(['select', 'seek', 'play', 'pause', 'toggle']);

function rootOrThrow() {
  const root = project.root;
  if (!root) throw new VideoError('noProject', i18n.t('error.noProject'));
  return root;
}

/** The project's CLI installed, else a VideoError that says what to do. */
async function installedRoot() {
  const root = rootOrThrow();
  const status = await projectStatus(root);
  if (!status.remotion) throw new VideoError('noRemotion', i18n.t('error.noRemotion'));
  if (!status.installed) throw new VideoError('notInstalled', i18n.t('error.notInstalled'));
  return root;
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
  const root = await installedRoot();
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
  /** Where the project stands: `{ root, remotion, installed }`. */
  status: async () => ({ root: project.root || null, ...(await projectStatus(project.root)) }),
  /** The project's preview: its URL and what the page last reported; started when needed. */
  preview: act(async () => {
    const preview = await previewOf(await installedRoot());
    return { url: preview.url, state: preview.state(), render: renderOf(project.root) };
  }),
  /** A command for the preview page: select { id }, seek { frame }, play, pause, toggle. */
  command: act(async (command) => {
    if (!PREVIEW_COMMANDS.has(command?.type)) throw new VideoError('badCommand', String(command?.type));
    (await previewOf(await installedRoot())).send(command);
    return true;
  }),
  render: act(startRender),
  cancelRender: act(async () => cancelRender(rootOrThrow())),
  /** The project's video chat (its id, for <Chat>). */
  chat: act(async () => ensureChat({ chats, storage, root: rootOrThrow(), provider: await providerOf() })),
  install: act(() => install()),
  /** Remotion Studio of the project in Stellar's browser, for what the panel doesn't do (props, assets). */
  openStudio: act(async () => browser.navigate(await studioUrl(await installedRoot()), { newTab: true })),
  /** A fresh preview: its server and bundle made again. */
  reload: act(async () => {
    const root = rootOrThrow();
    await stopPreview(root);
    panels.emit(PANEL, 'changed', { root });
    return true;
  }),
};

/** npm install in the project; the panel starts its preview once it is there. */
async function install() {
  const root = rootOrThrow();
  const { terminal: tab } = await terminal.run(INSTALL, { title: INSTALL, cwd: root });
  const ended = terminal.onExit(tab, ({ exitCode }) => {
    ended.dispose();
    if (exitCode === 0) panels.emit(PANEL, 'changed', { root });
  });
  return true;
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
  context.subscriptions.push(
    commands.register('video.open', () => panels.open(PANEL)),
    commands.register('video.install', guarded(install)),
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
