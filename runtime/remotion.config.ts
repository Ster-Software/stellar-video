// Remotion's config for a video without packages of its own: Remotion, React and the usual @remotion/* packages come
// from this extension. The extension starts the CLI with --config pointing here and says where things are in env.
import path from 'node:path';
import { Config } from '@remotion/cli/config';

const dir = process.env.STELLAR_VIDEO_DIR;
const modules = process.env.STELLAR_VIDEO_MODULES;
const browser = process.env.STELLAR_VIDEO_BROWSER;

// No webpack cache: it would put ~250 MB in the video's node_modules/.cache (a still takes ~2 s longer without).
Config.setCachingEnabled(false);
if (dir) Config.setPublicDir(path.join(dir, 'public'));
if (browser) Config.setBrowserExecutable(browser);
Config.overrideWebpackConfig((config) => ({
  ...config,
  resolve: {
    ...config.resolve,
    // The video's own packages first (when it has any), then the extension's.
    modules: [...(config.resolve?.modules || ['node_modules']), ...(modules ? [modules] : [])],
  },
}));
