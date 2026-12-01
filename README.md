# Video for Stellar Studio

Make videos with [Remotion](https://www.remotion.dev) inside Stellar Studio.

- The Video panel plays the project's compositions with Remotion's own player, with Stellar's controls around it:
  the composition, play/pause and a timeline. It reloads by itself when a file changes.
- A chat beside it (Claude or Codex) writes the React compositions. The composition and frame you are on go along
  as context, so "make the title appear here" means this frame.
- Render to `out/<id>.mp4` from the panel, with its progress shown there.
- Remotion Studio is one click away (⋮ → Open in Remotion Studio) for props, assets and its other tools.
- "Add video" in any project: the video goes in a folder of it (`video/`, or another in Settings → Extensions →
  Video), next to your code. It runs on the Remotion that comes with this extension, so nothing is installed in the
  project, and the computer needs no Node: the CLI runs on Stellar's own. Remotion's browser (Chrome Headless Shell)
  is fetched once per computer while Stellar installs the extension (its setup), into the extension's storage
  folder: kept across updates, removed with the extension.
- A project with Remotion in its own `package.json` (the template "Remotion-video" in Nieuw project, or
  `npx create-video`) uses its own version after `npm install`.
- Agents get tools to list compositions and look at a frame (`video_compositions`, `video_still`, `video_studio`).

The preview bundles the project with esbuild. A project that relies on its own webpack setup (`webpackOverride` in
remotion.config, e.g. for Tailwind) renders correctly but may look different in the preview; use Remotion Studio
for those.

## Remotion's license

This extension installs Remotion from npm (with the extension) for videos that have none of their own. Remotion is
free for individuals, non-profits and companies with up to 3 employees; larger companies need a
[Remotion company license](https://www.remotion.dev/license).

## Develop

Link the folder in Stellar (Extensions → link a folder). Run the tests with `node --test test/*.test.mjs`.
