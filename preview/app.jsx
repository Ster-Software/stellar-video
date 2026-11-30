// The preview page in the Video panel's webview: one composition of the project in @remotion/player, without
// controls of its own. The panel drives it through the extension's server (/events) and hears back through it
// (/state): which compositions there are, which one shows, the frame, whether it plays, and errors.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Player } from '@remotion/player';
import { registry } from './registry.js';

// While playing, the frame goes to the panel at most this often (its timeline needs no more).
const STATE_EVERY_MS = 80;

/** Posts the page's state to the extension's server; the panel hears it from there. */
const post = (state) => fetch('/state', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state),
}).catch(() => {});

const errorText = (error) => String(error?.stack || error?.message || error);

/** The compositions as registered: <Root /> rendered once, where <Composition> only takes note (remotion-shim.js). */
function collect() {
  const Root = registry.root;
  if (!Root) throw new Error('No registerRoot() in the entry file.');
  registry.compositions.clear();
  const holder = createRoot(document.createElement('div'));
  flushSync(() => holder.render(<Root />));
  holder.unmount();
  return [...registry.compositions.values()];
}

/** A composition with its calculateMetadata applied (duration, size or props worked out in code). */
async function resolve(composition) {
  const defaults = composition.defaultProps || {};
  if (typeof composition.calculateMetadata !== 'function') return { ...composition, props: defaults };
  const meta = await composition.calculateMetadata({
    defaultProps: defaults, props: defaults, abortSignal: new AbortController().signal, compositionId: composition.id, isRendering: false,
  }) || {};
  return {
    ...composition,
    durationInFrames: meta.durationInFrames ?? composition.durationInFrames,
    fps: meta.fps ?? composition.fps,
    width: meta.width ?? composition.width,
    height: meta.height ?? composition.height,
    props: meta.props ?? defaults,
  };
}

const summary = (c) => ({ id: c.id, width: c.width, height: c.height, fps: c.fps, durationInFrames: c.durationInFrames, still: c.still });

function Preview({ compositions, initial }) {
  const player = useRef(null);
  const [selected, setSelected] = useState(() => (compositions.some((c) => c.id === initial.selected) ? initial.selected : compositions[0]?.id));
  const [error, setError] = useState(null);
  const composition = compositions.find((c) => c.id === selected) || null;
  const lastPost = useRef(0);

  const report = (extra = {}) => {
    const p = player.current;
    post({
      compositions: compositions.map(summary), selected, error: error ? errorText(error) : null,
      frame: p ? p.getCurrentFrame() : 0, playing: p ? p.isPlaying() : false, ...extra,
    });
  };

  // The frame to start on: where the panel was before a reload.
  useEffect(() => {
    if (composition && initial.selected === selected && initial.frame) player.current?.seekTo(Math.min(initial.frame, composition.durationInFrames - 1));
    report();
  }, [selected]);

  useEffect(() => {
    const p = player.current;
    if (!p) return undefined;
    const onFrame = ({ detail }) => {
      const now = Date.now();
      if (p.isPlaying() && now - lastPost.current < STATE_EVERY_MS) return;
      lastPost.current = now;
      report({ frame: detail.frame });
    };
    const onChange = () => report();
    const onError = ({ detail }) => { setError(detail.error); report({ error: errorText(detail.error) }); };
    p.addEventListener('frameupdate', onFrame);
    for (const name of ['play', 'pause', 'ended', 'seeked']) p.addEventListener(name, onChange);
    p.addEventListener('error', onError);
    return () => {
      p.removeEventListener('frameupdate', onFrame);
      for (const name of ['play', 'pause', 'ended', 'seeked']) p.removeEventListener(name, onChange);
      p.removeEventListener('error', onError);
    };
  }, [selected]);

  // What the panel asks: another composition, a frame, play or pause; a new build reloads the page.
  useEffect(() => {
    const events = new EventSource('/events');
    events.onmessage = ({ data }) => {
      const command = JSON.parse(data);
      const p = player.current;
      if (command.type === 'reload') window.location.reload();
      if (command.type === 'select' && compositions.some((c) => c.id === command.id)) { setError(null); setSelected(command.id); }
      if (!p) return;
      if (command.type === 'seek') p.seekTo(Math.max(0, Math.round(command.frame)));
      if (command.type === 'play') p.play();
      if (command.type === 'pause') p.pause();
      if (command.type === 'toggle') p.toggle();
    };
    return () => events.close();
  }, [compositions]);

  if (!composition) return <Message text="This project has no compositions yet." />;
  return (
    <Player
      key={composition.id}
      ref={player}
      component={composition.component}
      lazyComponent={composition.lazyComponent}
      inputProps={composition.props}
      durationInFrames={composition.durationInFrames}
      fps={composition.fps}
      compositionWidth={composition.width}
      compositionHeight={composition.height}
      style={{ width: '100%', height: '100%' }}
      clickToPlay={false}
      spaceKeyToPlayOrPause
      loop
      errorFallback={({ error: e }) => <Message text={errorText(e)} />}
    />
  );
}

function Message({ text }) {
  return <pre className="message">{text}</pre>;
}

async function start() {
  const root = createRoot(document.getElementById('root'));
  const initial = await fetch('/initial').then((r) => r.json()).catch(() => ({}));
  try {
    if (window.__buildError) throw new Error(window.__buildError);
    const compositions = await Promise.all(collect().map(resolve));
    root.render(<Preview compositions={compositions} initial={initial} />);
  } catch (error) {
    post({ compositions: [], selected: null, frame: 0, playing: false, error: errorText(error) });
    root.render(<Message text={errorText(error)} />);
    // A broken file now still reloads when it is fixed.
    const events = new EventSource('/events');
    events.onmessage = ({ data }) => { if (JSON.parse(data).type === 'reload') window.location.reload(); };
  }
}

start();
