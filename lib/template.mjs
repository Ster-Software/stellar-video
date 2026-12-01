// "Video toevoegen": a new video in a folder of the project, from template/ in this extension. It runs on the
// extension's Remotion, so there is nothing to install. The package.json in it lists no packages; it marks the folder
// as the video's root for Remotion (its public/ and tsconfig.json).
import fs from 'node:fs/promises';
import path from 'node:path';
import { EXTENSION_DIR } from './runtime.mjs';

const TEMPLATE_DIR = path.join(EXTENSION_DIR, 'template');
// Stored without its dot: as .gitignore it would act on this extension's own repo.
const RENAMES = { gitignore: '.gitignore' };

/** Copies the template into `target` (which must not exist yet). */
export async function writeTemplate(target) {
  await fs.cp(TEMPLATE_DIR, target, { recursive: true, errorOnExist: true, force: false });
  for (const [from, to] of Object.entries(RENAMES)) {
    await fs.rename(path.join(target, from), path.join(target, to));
  }
}
