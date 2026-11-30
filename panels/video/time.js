// Times in the panel: a frame as minutes, seconds and frames.

/** A frame as m:ss.ff (minutes, seconds, frames). */
export function formatTime(frame, fps) {
  const f = Math.max(0, Math.round(frame || 0));
  const rate = Math.max(1, Math.round(fps || 30));
  const seconds = Math.floor(f / rate);
  const pad = (n) => String(n).padStart(2, '0');
  return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}.${pad(f % rate)}`;
}
