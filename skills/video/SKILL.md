---
name: video
description: How Stellar's Video extension works - a Remotion project played in its panel's preview with a timeline, this chat beside it writing the compositions, the composition and frame the user is on as context, and tools to list compositions and look at a frame. Use when a message starts with /video or $video, or in the "Video" chat of its panel.
---

# How Video works

Video is a Stellar extension for Remotion projects. Its panel plays the project's compositions in a preview
(Remotion's own player) with a composition picker, play/pause and a timeline, and this chat beside it. The preview
rebuilds and reloads by itself when a file is saved, so there is nothing to start or refresh.

Each message from the panel carries the composition and frame the user is looking at, as context
(`composition: Intro (1920×1080, 30 fps, 150 frames); frame shown: 42 of 150 (1.40 s)`). "Here" or "now" in the
message means that frame: find what is on screen there (the `<Sequence from=…>` / `interpolate` ranges around it)
and change that.

## The project

The video is a Remotion project: the Stellar project itself, or a folder in it when the video belongs to an app (a
folder made by the panel's "Video toevoegen", `video/` unless the user chose another in the settings, or a package
such as `apps/video`).

There are two kinds:

- **Without packages of its own** (what "Video toevoegen" makes): a `package.json` without dependencies, a
  `tsconfig.json` and `src/`. Remotion, React and these packages come with the extension, in one fixed version:
  `remotion`, `@remotion/media`, `@remotion/transitions`, `@remotion/shapes`, `@remotion/media-utils`,
  `@remotion/google-fonts`, `@remotion/layout-utils`, `@remotion/paths`, `@remotion/noise`, `@remotion/zod-types`,
  `zod`, `react`. Import them as usual. Do not `npm install` Remotion or React there (that makes it the other kind).
  Another package is fine with `npm install <name>` in the video's folder (it needs Node on the computer). There is
  no `npx remotion` in such a folder (and no `node_modules` with types: the editor may underline imports; that is
  not an error).
- **With Remotion in its own `package.json`** (`npx create-video`): it uses its own version after `npm install`.
The context says which folder (`video project: video/`); run Remotion commands there, not in the project's root.
In a project with an app next to the video, its own code (components, colours, texts, logos) is there to read, so a
promo or demo can look like the real thing; copy what is needed into the video's folder (`public/` for images),
the video doesn't import from the app.

Compositions are React components registered in `src/Root.tsx` of that folder with
`<Composition id=… component=… durationInFrames=… fps=… width=… height=… />`. A new video is a new component plus a
`<Composition>` for it; an existing one is changed in its component.

For Remotion itself (animation with `useCurrentFrame`, `interpolate`, `spring`, `<Sequence>`, `<Series>`, media,
fonts, captions, rendering options): a video made with `npx create-video --skills` has Remotion's own skills
(`remotion-best-practices`, …) in its `.agents/skills`; read the one that fits before writing something new.
Otherwise https://www.remotion.dev/docs has the same.

## Tools

- `video_compositions`: the composition ids. Remotion bundles the project for it, so it also tells you whether the
  code compiles.
- `video_still`: one frame of a composition as an image (also saved in `out/stills/`). Look at a frame after a
  change where it shows, before you say it is done.
- `video_studio`: the URL of Remotion Studio for this project (started when needed), for when the user wants
  Studio itself. Do not start `npx remotion studio` yourself.

## Rendering

The user renders with the panel's Render button (progress in the panel, a notice when done); a render goes to
`out/<id>.mp4`, a still to `out/<id>.png`.
Render only when asked. In a video with its own Remotion: `npx remotion render <id> out/<id>.mp4` in its folder; in
one without, ask the user to press Render in the panel (or use `video_still` for a single frame).

## Working with the user

- Say in a sentence what you changed and in which composition, so they know where to look in Studio.
- Keep timing in frames from the composition's `fps` (30 fps: 1 s is 30 frames).
- Put images, video and audio in `public/` and use them with `staticFile('…')`.
- Remotion is free for individuals and companies up to 3 employees; larger companies need a Remotion company
  license (the `remotion-license` skill). Mention it when the user asks about commercial use.
