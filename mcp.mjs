// Video's tools for agents: the compositions of the project, one frame as an image (so an agent sees what it made),
// and Remotion Studio's URL. Agents know them as video_<name>.
import fs from 'node:fs/promises';
import { settings, tools, z } from 'stellar/extension';
import { compositions, projectStatus, still } from './lib/remotion.mjs';
import { studioUrl } from './lib/studio.mjs';

/** The folder of the project's video (the project itself or e.g. video/), ready to use. */
async function rootOf(project) {
  const root = project?.root;
  if (!root) throw new Error('Open a project in Stellar first.');
  const status = await projectStatus(root, await settings.get('video.folder'));
  if (!status.remotion) throw new Error('This project has no Remotion video yet (the Video panel can add one in video/).');
  if (!status.installed) throw new Error(`The video in ${status.dir} lists Remotion in its package.json: run npm install there first.`);
  return status.dir;
}

tools.register('compositions', {
  title: 'Video: compositions',
  description: 'The ids of the Remotion compositions in this project (as registered in its Root). Takes some seconds: '
    + 'Remotion bundles the project for it, so a compile error shows here too.',
  input: z.object({}),
  readOnly: true,
  run: async (args, { project }) => ({ compositions: await compositions(await rootOf(project)) }),
});

tools.register('still', {
  title: 'Video: look at a frame',
  description: 'Renders one frame of a composition as a PNG (out/stills/<id>-<frame>.png) and returns it as an image, '
    + 'to check what a change looks like. Use a frame where the thing you changed is visible.',
  input: {
    composition: z.string().describe('The composition id (see video_compositions)'),
    frame: z.number().int().min(0).optional().describe('The frame, from 0 (default 0)'),
  },
  readOnly: false,
  run: async ({ composition, frame = 0 }, { project }) => {
    const file = await still(await rootOf(project), { id: composition, frame });
    return {
      content: [
        { type: 'text', text: `${composition}, frame ${frame}: ${file}` },
        { type: 'image', mimeType: 'image/png', data: (await fs.readFile(file)).toString('base64') },
      ],
    };
  },
});

tools.register('studio', {
  title: 'Video: Studio URL',
  description: 'The URL of this project\'s Remotion Studio (started when it is not running), for when the user wants '
    + 'Studio itself. The Video panel has its own preview; there is no need to start Studio for it.',
  input: z.object({}),
  readOnly: true,
  run: async (args, { project }) => ({ url: await studioUrl(await rootOf(project)) }),
});
