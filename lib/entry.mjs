// The entry file of a video (where registerRoot() is called): what Remotion's CLI and the preview start from.
import fs from 'node:fs';
import path from 'node:path';

// Where Remotion looks for the entry file when remotion.config doesn't say (its default order).
const ENTRY_CANDIDATES = ['src/index.ts', 'src/index.tsx', 'src/index.js', 'src/index.jsx', 'remotion/index.ts', 'remotion/index.tsx', 'remotion/index.js'];

/** The entry file of the video in `dir` (absolute), or null. */
export function entryOf(dir) {
  const config = ['remotion.config.ts', 'remotion.config.js', 'remotion.config.mjs']
    .map((name) => path.join(dir, name)).find((file) => fs.existsSync(file));
  const set = config && /setEntryPoint\(\s*['"]([^'"]+)['"]/.exec(fs.readFileSync(config, 'utf8'))?.[1];
  const candidates = set ? [set, ...ENTRY_CANDIDATES] : ENTRY_CANDIDATES;
  return candidates.map((file) => path.resolve(dir, file)).find((file) => fs.existsSync(file)) || null;
}

/** Whether `dir` holds a video of its own code: an entry file that registers a root. */
export function hasVideoEntry(dir) {
  const entry = entryOf(dir);
  if (!entry) return false;
  try {
    return fs.readFileSync(entry, 'utf8').includes('registerRoot');
  } catch {
    return false;
  }
}
