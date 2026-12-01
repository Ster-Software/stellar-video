# Video for Stellar Studio

Make videos with [Remotion](https://www.remotion.dev) inside Stellar Studio.

- The Video panel plays the project's compositions with Remotion's own player, with Stellar's controls around it:
  the composition, play/pause and a timeline. It reloads by itself when a file changes.
- A chat beside it (Claude or Codex) writes the React compositions. The composition and frame you are on go along
  as context, so "make the title appear here" means this frame.
- Render to `out/<id>.mp4` from the panel, with its progress shown there.
- Remotion Studio is one click away (⋮ → Open in Remotion Studio) for props, assets and its other tools.
- A project template "Remotion-video" in Nieuw project, or "Add video" in any project: the video goes in a folder
  of it (`video/`, or another in Settings → Extensions → Video), next to your code.
- Agents get tools to list compositions and look at a frame (`video_compositions`, `video_still`, `video_studio`).

The preview bundles the project with esbuild. A project that relies on its own webpack setup (`webpackOverride` in
remotion.config, e.g. for Tailwind) renders correctly but may look different in the preview; use Remotion Studio
for those.

## Remotion's license

This extension does not include Remotion: each project installs it from npm. Remotion is free for individuals,
non-profits and companies with up to 3 employees; larger companies need a
[Remotion company license](https://www.remotion.dev/license).

## Develop

Link the folder in Stellar (Extensions → link a folder). Run the tests with `node --test test/*.test.mjs`.
