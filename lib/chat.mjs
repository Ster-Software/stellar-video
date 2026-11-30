// The video chat of a project: one Stellar chat embedded in the panel, next to the preview. The same chat is used again, so it
// remembers what it made; when the user closed it, a new, empty one starts.
export const CHAT_TITLE = 'Video';
// The role Stellar gives a chat with instructions from an extension is named after the extension (chats.list: `role`).
const ROLE_NAME = 'Video';
const STORE_KEY = 'chat';

export const CHAT_INSTRUCTIONS = 'This is the video chat of the Video extension in Stellar. Its panel plays this '
  + 'project\'s compositions next to this chat; every message is about the videos (Remotion compositions) of this '
  + 'project. Use the video skill for how it works (/video in Claude, $video in Codex), and the remotion-* skills in '
  + 'the project for Remotion itself.';

// A chat being looked up or made, per project: who asks at the same time gets the same one.
const making = new Map();

/** The project's video chat (its id), made empty when there is none; null on a Stellar that can't embed chats. */
export function ensureChat({ chats, storage, root, provider }) {
  const key = `${root}|${provider}`;
  if (!making.has(key)) {
    making.set(key, findOrMake({ chats, storage, provider }).finally(() => making.delete(key)));
  }
  return making.get(key);
}

async function findOrMake({ chats, storage, provider }) {
  const kept = await storage.project.get(STORE_KEY);
  const list = await chats.list();
  const found = list.find((c) => c.id === kept?.id && c.embedded && c.provider === provider)
    || list.filter((c) => c.title === CHAT_TITLE && c.embedded && c.provider === provider && c.role === ROLE_NAME).at(-1);
  if (found) {
    if (found.id !== kept?.id) await storage.project.set(STORE_KEY, { id: found.id });
    return found.id;
  }
  const made = await chats.new({ title: CHAT_TITLE, provider, embed: true, instructions: CHAT_INSTRUCTIONS });
  if (!made?.id) return null;
  await storage.project.set(STORE_KEY, { id: made.id });
  return made.id;
}
