// The previews of the open projects: one server per project (server.mjs), started when its panel asks for it and
// stopped with the extension.
import { startPreview } from './server.mjs';

/** root → Promise of the preview (a promise at once, so two asks share one) */
const previews = new Map();
let listener = () => {};
let logger = () => {};

/** `fn(root, state)` whenever a page reports its state (composition, frame, playing, error). */
export const onPreviewState = (fn) => { listener = fn; };
export const setPreviewLogger = (fn) => { logger = fn; };

/** The project's preview, started when it isn't running: `{ url, send, state, dispose }`. */
export function previewOf(root) {
  if (!previews.has(root)) {
    const starting = startPreview(root, {
      onState: (state) => listener(root, state),
      onBuild: ({ errors }) => logger(errors.length ? `Build ${root}: ${errors.length} error(s)` : `Build ${root}: ok`),
    });
    previews.set(root, starting);
    starting.then((preview) => logger(`Preview ${root}: ${preview.url}`), (error) => logger(`Preview ${root} failed: ${error.message}`));
    starting.catch(() => { if (previews.get(root) === starting) previews.delete(root); });
  }
  return previews.get(root);
}

/** The project's preview when it runs, else null (without starting one). */
export async function runningPreview(root) {
  return previews.has(root) ? previews.get(root).catch(() => null) : null;
}

export async function stopPreview(root) {
  const starting = previews.get(root);
  previews.delete(root);
  const preview = await starting?.catch(() => null);
  await preview?.dispose();
}

export async function stopAllPreviews() {
  await Promise.all([...previews.keys()].map(stopPreview));
}
