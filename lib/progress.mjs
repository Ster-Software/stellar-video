// What a line of Remotion's CLI output says about its progress.
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

/** `{ stage, done, total }` or `{ stage, percent }` for a line of the CLI's output, or null. */
export function parseProgress(line) {
  const text = String(line).replace(ANSI, '');
  // Fetching Remotion's browser: "Getting Headless Shell - 114.6 Mb/140.3 Mb".
  const download = /Getting Headless Shell\D*([\d.]+)\s*Mb\/([\d.]+)\s*Mb/i.exec(text);
  if (download) return { stage: 'downloading', percent: Math.round((Number(download[1]) / Number(download[2])) * 100) };
  const bundling = /Bundling\s+(\d+)%/.exec(text);
  if (bundling) return { stage: 'bundling', percent: Number(bundling[1]) };
  const counted = /(Rendered|Encoded|Stitched)\s+(\d+)\/(\d+)/.exec(text);
  if (counted) return { stage: counted[1] === 'Rendered' ? 'rendering' : 'encoding', done: Number(counted[2]), total: Number(counted[3]) };
  return null;
}

export const stripAnsi = (text) => String(text).replace(ANSI, '');
