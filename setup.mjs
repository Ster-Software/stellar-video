// Video's setup (manifest "setup"): Stellar runs it once per version while installing, after the npm packages, with
// its progress on the install button. It fetches Remotion's browser into the extension's storage folder, so the first
// render doesn't have to wait for it.
import { browserHomeIn, fetchBrowser } from './lib/browser.mjs';

export default async function setup({ storagePath, progress, log }) {
  progress(0, 'Browser');
  const at = await fetchBrowser(browserHomeIn(storagePath), (percent) => progress(percent, 'Browser'));
  log(`Browser: ${at}`);
  progress(100, 'Browser');
}
