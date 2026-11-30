// "remotion" as the project's own code sees it in the preview: everything of the real package, except the parts
// that register the video. Those only note what is registered, so the preview can play each composition with
// @remotion/player (Remotion's public API for that). Only the project's own files get this module; Remotion's
// packages keep the real one.
import { registry } from './registry.js';

export * from 'remotion';

export function registerRoot(Root) {
  registry.root = Root;
}

export function Composition(props) {
  registry.compositions.set(props.id, { ...props, still: false });
  return null;
}

export function Still(props) {
  registry.compositions.set(props.id, { ...props, durationInFrames: 1, fps: 1, still: true });
  return null;
}

export function Folder({ children }) {
  return children ?? null;
}
