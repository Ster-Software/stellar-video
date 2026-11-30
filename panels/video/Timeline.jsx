// The timeline under the preview: a track with the part played filled and a handle; click or drag to go to a frame.
import { useRef, useState } from 'react';

export { formatTime } from './time.js';

export function Timeline({ frame, last, onSeek }) {
  const track = useRef(null);
  // While dragging: the frame under the pointer (the page's own report comes a moment later).
  const [dragging, setDragging] = useState(null);
  const shown = dragging ?? frame;
  const percent = last > 0 ? (Math.min(shown, last) / last) * 100 : 0;

  const frameAt = (clientX) => {
    const box = track.current.getBoundingClientRect();
    const part = Math.min(Math.max((clientX - box.left) / box.width, 0), 1);
    return Math.round(part * last);
  };
  const move = (event) => {
    const next = frameAt(event.clientX);
    setDragging(next);
    onSeek(next);
  };

  return (
    <div ref={track} role="slider" aria-valuemin={0} aria-valuemax={last} aria-valuenow={shown} tabIndex={0}
      className="relative flex h-7 min-w-0 flex-1 cursor-pointer touch-none items-center"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); move(event); }}
      onPointerMove={(event) => { if (dragging != null) move(event); }}
      onPointerUp={() => setDragging(null)}
      onPointerCancel={() => setDragging(null)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 10 : 1;
        if (event.key === 'ArrowLeft') onSeek(Math.max(0, shown - step));
        if (event.key === 'ArrowRight') onSeek(Math.min(last, shown + step));
      }}>
      <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <div className="absolute size-3 -translate-x-1/2 rounded-full bg-primary ring-2 ring-background" style={{ left: `${percent}%` }} />
    </div>
  );
}
