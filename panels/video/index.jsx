// Video's panel: the project's compositions played in a preview (Remotion's player, in a webview), Stellar's controls
// around it (composition, play, timeline, render) and the video chat beside it. The frame you are on goes along to
// the chat as context, so "here" means something.
import { useEffect, useState } from 'react';
import { useExtension, usePanelEvent, usePanelState, useT } from 'stellar';
import * as ui from 'stellar/ui';
import { Button, Empty, Menu, ProgressRing, Select } from 'stellar/ui';
import { Timeline, formatTime } from './Timeline.jsx';

// Stellar's own chat in a panel and its resize bar; an older Stellar has neither.
const EmbeddedChat = ui.Chat || null;
const Resizer = ui.Resizer || null;

// The preview is shown as Stellar's browser cards are: a <webview> in their session (an iframe stays empty in a panel).
const BROWSER_PARTITION = 'persist:stellar-browser';

// From this width the conversation sits beside the preview; narrower, it takes the preview's place while it is on.
const SIDE_BY_SIDE_PX = 760;
// The conversation's width to start with, the least either side keeps while you drag, and the most it gets.
const CHAT_WIDTH_PX = 400;
const MIN_SIDE_PX = 320;
const MAX_CHAT_PX = 720;

export default function Panel() {
  const extension = useExtension();
  const status = useStatus(extension);
  if (!status) return null;
  if (!status.remotion) return <NoVideo extension={extension} />;
  if (!status.installed) return <NotInstalled extension={extension} />;
  return <Video extension={extension} root={status.dir} folder={relativeFolder(status.root, status.dir)} />;
}

/** Where the project stands ({ root, dir, remotion, installed }), again after a change and when the panel shows. */
function useStatus(extension) {
  const [status, setStatus] = useState(null);
  const load = () => extension.call('status').then((next) => setStatus((prev) => (same(prev, next) ? prev : next)), () => {});
  useEffect(() => {
    load();
    return extension.on('changed', load);
  }, [extension]);
  usePanelEvent('show', load);
  return status;
}

const same = (a, b) => Boolean(a && b) && a.dir === b.dir && a.remotion === b.remotion && a.installed === b.installed;

/** The video's folder relative to the project ('' for the project itself), for the chat's context. */
function relativeFolder(root, dir) {
  if (!root || !dir || dir === root) return '';
  return dir.startsWith(`${root}/`) ? dir.slice(root.length + 1) : dir;
}

/** A project without a video: one is added in its folder video/ (the button stays until it is there). */
function NoVideo({ extension }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  return (
    <Empty className="h-full">
      <div className="flex max-w-xs flex-col items-center gap-3 text-center">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-foreground">{t('empty.noVideo')}</span>
          <span className="text-sm text-muted-foreground">{t('empty.noVideoText')}</span>
        </div>
        <Button variant="default" icon="Plus" disabled={adding}
          onClick={() => { setAdding(true); extension.call('addVideo').then((ok) => { if (!ok) setAdding(false); }, () => setAdding(false)); }}>
          {t('addVideo')}
        </Button>
      </div>
    </Empty>
  );
}

function NotInstalled({ extension }) {
  const t = useT();
  return (
    <Empty className="h-full">
      <div className="flex max-w-xs flex-col items-center gap-3 text-center">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-foreground">{t('empty.notInstalled')}</span>
          <span className="text-sm text-muted-foreground">{t('empty.notInstalledText')}</span>
        </div>
        <Button variant="default" icon="Download" onClick={() => extension.call('install')}>{t('install')}</Button>
      </div>
    </Empty>
  );
}

function Video({ extension, root, folder }) {
  const t = useT();
  const { url, state, render } = usePreview(extension, root);
  const browserPercent = useBrowserDownload(extension);
  const chat = useChat(extension);
  const [frame, wide, frameWidth] = useWide(SIDE_BY_SIDE_PX);
  const [showChat, setShowChat] = usePanelState('chat', true);
  const [chatWidth, setChatWidth] = usePanelState('chatWidth', CHAT_WIDTH_PX);
  const clampChat = (w) => Math.round(Math.min(Math.max(w, MIN_SIDE_PX), MAX_CHAT_PX, Math.max(MIN_SIDE_PX, frameWidth - MIN_SIDE_PX)));
  const hasChat = Boolean(EmbeddedChat && chat);
  // Wide: the conversation beside the video. Narrow: one or the other, switched with the conversation's button.
  const chatBeside = hasChat && showChat && wide;
  const chatInstead = hasChat && showChat && !wide;

  const composition = state?.compositions?.find((c) => c.id === state.selected) || null;
  const send = (command) => extension.call('command', command);
  const context = composition ? [contextOf(composition, state.frame, folder)] : [];

  return (
    // data-panel-edge: no padding from Stellar; the preview and the conversation run against the sides.
    <div ref={frame} data-panel-edge="" className="flex h-full min-h-0">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Toolbar extension={extension} state={state} composition={composition} render={render} send={send} browserPercent={browserPercent}
          chatToggle={hasChat} chatOn={showChat && hasChat} onToggleChat={() => setShowChat(!showChat)} />
        {/* Hidden, not removed, while the conversation takes its place: the preview keeps playing where it was. */}
        <div className={`min-h-0 flex-1 border-y border-border ${chatInstead ? 'hidden' : ''}`}>
          {/* The preview is a page of its own (localhost); nothing shows until it is there. */}
          {url && <webview src={url} partition={BROWSER_PARTITION} aria-label={t('preview')} className="flex size-full" />}
        </div>
        {composition && !composition.still && !chatInstead && (
          <Transport composition={composition} frame={state.frame} playing={state.playing} send={send} />
        )}
        {chatInstead && (
          <div className="min-h-0 flex-1 overflow-hidden border-t border-border bg-card">
            <EmbeddedChat skill="video" chat={chat} placeholder={t('placeholder')} context={context}
              emptyTitle={t('greeting.title')} emptyText={t('greeting.text')} />
          </div>
        )}
      </div>
      {chatBeside && (
        <div className="relative flex min-h-0 shrink-0 flex-col border-l border-border bg-card" style={{ width: clampChat(chatWidth) }}>
          {Resizer && (
            <Resizer axis="x" size={clampChat(chatWidth)} className="-left-1 right-auto"
              onResize={(start, delta) => setChatWidth(clampChat(start - delta))} onReset={() => setChatWidth(CHAT_WIDTH_PX)} />
          )}
          <div className="min-h-0 flex-1 overflow-hidden">
            <EmbeddedChat skill="video" chat={chat} placeholder={t('placeholder')} context={context}
              emptyTitle={t('greeting.title')} emptyText={t('greeting.text')} />
          </div>
        </div>
      )}
    </div>
  );
}

/** The composition and the frame shown, as context for the chat's next message (a chip above its prompt). */
function contextOf(composition, frame, folder) {
  const at = composition.still ? '' : ` · ${formatTime(frame, composition.fps)}`;
  const seconds = composition.still ? '' : `; frame shown: ${frame} of ${composition.durationInFrames} (${(frame / composition.fps).toFixed(2)} s)`;
  return {
    id: 'composition', removable: false, icon: 'Video', label: `${composition.id}${at}`,
    text: `${folder ? `video project: ${folder}/; ` : ''}composition: ${composition.id} (${composition.width}×${composition.height}, `
      + `${composition.fps} fps, ${composition.durationInFrames} frames)${seconds}`,
  };
}

/**
 * The bar over the preview: which composition, render (or its progress, or Remotion's browser being fetched), the ⋮
 * menu and the conversation's toggle.
 */
function Toolbar({ extension, state, composition, render, send, browserPercent, chatToggle, chatOn, onToggleChat }) {
  const t = useT();
  const compositions = state?.compositions || [];
  return (
    <div data-stellar-drag="" className="flex h-10 shrink-0 items-center gap-1 px-2">
      {compositions.length > 0 && (
        <div className="min-w-0 max-w-56">
          <Select size="sm" value={state.selected} label={t('composition')} onChange={(id) => send({ type: 'select', id })}
            options={compositions.map((c) => ({ value: c.id, label: c.id }))} />
        </div>
      )}
      <div className="ml-auto flex items-center gap-1">
        {render ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ProgressRing percent={render.percent} />
            <span className="tabular-nums">{t(`stage.${render.stage}`, { percent: render.percent })}</span>
            <Button size="sm" onClick={() => extension.call('cancelRender')}>{t('stop')}</Button>
          </div>
        ) : browserPercent !== null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ProgressRing percent={browserPercent} />
            <span className="tabular-nums">{t('stage.downloading', { percent: browserPercent })}</span>
          </div>
        ) : (
          composition && (
            <Button size="sm" icon="Download" onClick={() => extension.call('render', { id: composition.id, still: composition.still })}>
              {t(composition.still ? 'renderStill' : 'render')}
            </Button>
          )
        )}
        <Menu items={[
          { label: t('openStudio'), icon: 'ExternalLink', onClick: () => extension.call('openStudio') },
          { label: t('reload'), icon: 'RotateCw', onClick: () => extension.call('reload') },
        ]} trigger={({ toggle, open }) => (
          <Button size="icon-sm" aria-label={t('more')} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
            <ui.Icon name="EllipsisHorizontal" size={14} />
          </Button>
        )} />
        {chatToggle && (
          <Button size="icon-sm" aria-pressed={chatOn} aria-label={t('conversation')} title={t('conversation')} onClick={onToggleChat}>
            <ui.Icon name={chatOn ? 'PanelLeftActive' : 'PanelLeft'} size={14} className="-scale-x-100" />
          </Button>
        )}
      </div>
    </div>
  );
}

/** Under the preview: play or pause, where you are, and the timeline to scrub. */
function Transport({ composition, frame, playing, send }) {
  const t = useT();
  const last = composition.durationInFrames - 1;
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 px-2">
      <Button size="icon-sm" aria-label={playing ? t('pause') : t('play')} onClick={() => send({ type: 'toggle' })}>
        <ui.Icon name={playing ? 'Pause' : 'Play'} size={14} />
      </Button>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
        {formatTime(frame, composition.fps)} / {formatTime(last, composition.fps)}
      </span>
      <Timeline frame={frame} last={last} onSeek={(f) => send({ type: 'seek', frame: f })} />
    </div>
  );
}

/** The preview's URL and what its page says (compositions, frame, playing), and a render's progress; per project. */
function usePreview(extension, root) {
  const [preview, setPreview] = useState({ url: null, state: null, render: null });
  useEffect(() => {
    let current = true;
    const load = () => {
      setPreview({ url: null, state: null, render: null });
      extension.call('preview').then((next) => { if (current && next) setPreview(next); }, () => {});
    };
    load();
    const offs = [
      extension.on('changed', load),
      extension.on('state', (e) => { if (e.root === root) setPreview((p) => ({ ...p, state: e.state })); }),
      extension.on('render', (e) => { if (e.root === root) setPreview((p) => ({ ...p, render: e.render })); }),
    ];
    return () => { current = false; offs.forEach((off) => off()); };
  }, [extension, root]);
  // The preview in Stellar's light or dark, as the app is.
  const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  return { ...preview, url: preview.url ? `${preview.url}?theme=${theme}` : null };
}

/** How far Remotion's browser is fetched (0–100), or null when it isn't being fetched (once per computer). */
function useBrowserDownload(extension) {
  const [percent, setPercent] = useState(null);
  useEffect(() => {
    let current = true;
    extension.call('browser').then((value) => { if (current) setPercent(value ?? null); }, () => {});
    const off = extension.on('browser', (e) => setPercent(e?.percent ?? null));
    return () => { current = false; off(); };
  }, [extension]);
  return percent;
}

/** The id of the project's video chat (Stellar's own, embedded here), or null. */
function useChat(extension) {
  const [chat, setChat] = useState(null);
  useEffect(() => {
    if (!EmbeddedChat) return undefined;
    let current = true;
    extension.call('chat').then((id) => { if (current) setChat(id || null); }, () => {});
    return () => { current = false; };
  }, [extension]);
  return chat;
}

/** A callback ref for an element, whether it is at least `px` wide, and its width; follows its size. */
function useWide(px) {
  const [node, setNode] = useState(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!node) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, width >= px, width];
}
