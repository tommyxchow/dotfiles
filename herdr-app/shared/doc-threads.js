// The thread of each comment on a doc: what its session answered, whether that's new, and whether it's settled. What you wrote stays among
// the comments (doc-comments.js), so it's sent and kept as every comment is. A comment you add to a thread is one too, with the id of the
// thread's first comment as `on.re`. So a comment from before threads is a thread with nothing in it yet.

import { called } from "./hq.js";
import { COMMENTS, NO_THREAD as NONE, THREADS, commentsNow, commentsOn, listOn, rootOf } from "./doc-comments.js";
import { fresh, read, terminals, write } from "./one-read.js";

// By doc, in Herdr's shared state beside its comments (THREADS in doc-comments.js):
// { [doc's key]: { [id of the first comment]: { replies: [{ at, by, text }], seen, settled, gone, to } } }.
// `by` is { address, name, app }, and `seen` how many replies you've had open. `settled` is when you put it away, and `gone` when the comment
// was removed, which is kept a day for its Undo, with what's said on it meanwhile and who had it (`to`).
const LONGEST = 6000; // Every mod reads the shared state, and the session's chat has all of it.
const AGAIN = 10_000; // The same words this soon are one reply that two windows heard, in ms.
const GONE_MS = 86_400_000;

export const threadsOn = (doc) => read(THREADS)?.[doc.key] ?? {};
export const threadOn = (doc, id) => ({ ...NONE, ...threadsOn(doc)[id] });
export function keepThread(doc, id, change) {
  const all = fresh(THREADS) ?? {};
  write(THREADS, { ...all, [doc.key]: { ...all[doc.key], [id]: { ...threadOn(doc, id), ...change } } });
}
export const isNew = ({ replies, seen }) => replies.length > seen;
export function markSeen(doc, id) {
  const thread = threadOn(doc, id);
  if (isNew(thread)) keepThread(doc, id, { seen: thread.replies.length });
}
// Put away, until something new is said on it or a word of yours on it still has to go.
export const isSettled = (thread, mine) => Boolean(thread.settled) && !isNew(thread) && mine.every((c) => c.sent);

// A doc's threads in the order they were begun, each { id, first, more, thread }: its first comment, your later ones and what's kept of it.
export function threadsIn(doc, list = listOn(doc)) {
  const kept = threadsOn(doc),
    by = new Map();
  for (const c of list)
    if (rootOf(list, c) === c.id) by.set(c.id, { id: c.id, first: c, more: [], thread: { ...NONE, ...kept[c.id] } });
  for (const c of list) if (!by.has(c.id)) by.get(rootOf(list, c)).more.push(c);
  return [...by.values()];
}
// What was said after the first comment, by both, as it went. Yours that hasn't gone is last.
export function saidIn({ more, thread }) {
  return [
    ...thread.replies.map((reply, i) => ({ reply, isNew: i >= thread.seen, at: reply.at })),
    ...more.map((c) => ({ c, at: c.sent ?? Infinity })),
  ].sort((a, b) => a.at - b.at || Number(Boolean(a.c)) - Number(Boolean(b.c)));
}

// ---- a session's reply

// `reply=<id> from <terminal> <words>`, where `from` is for one that isn't who the comment went to. The words can have lines.
const REPLY = /^reply=(\S+)(?:\s+from\s+(t\d+))?\s+(\S[\s\S]*)$/;
export const replyIn = (command) => {
  const [, id, from = null, words] = REPLY.exec(command) ?? [];
  return id ? { id, from, words: words.trim() } : null;
};
// Who had the last of these that went, or null.
export const lastTo = (list) => {
  const went = (c) => c.sent ?? c.was;
  return (
    list
      .filter(went)
      .sort((a, b) => went(a) - went(b))
      .at(-1)?.to ?? null
  );
};
// Puts a reply on its thread. Says whether there is one. A doc that moved leaves what was on it under its old key too, so `isListed`
// says which of them is a doc now, and `keyNow` where one went that none is.
export function hearReply(
  { id, from, words },
  { keyNow = (key) => key, isListed = /** @type {(key: string) => boolean} */ (() => false), now = Date.now() } = {},
) {
  for (const key of [COMMENTS, THREADS]) fresh(key);
  const all = (doc) => {
      const { list, drafts } = commentsOn(doc);
      return [...list, ...drafts];
    },
    has = (key) => id in threadsOn({ key }) || all({ key }).some((c) => c.id === id),
    found = Object.keys({ ...read(COMMENTS), ...read(THREADS) }).filter(has);
  if (!found.length) return false;
  const doc = { key: found.findLast(isListed) ?? found.map(keyNow).find(has) ?? found[0] },
    { list, gone } = commentsOn(doc),
    own = all(doc).find((c) => c.id === id),
    root = own ? rootOf(all(doc), own) : id,
    thread = threadOn(doc, root);
  const mine = [...list, ...gone].filter((c) => c.id === root || (c.on && rootOf(list, c) === root)),
    address = from ?? lastTo(mine) ?? thread.to,
    text = words.length > LONGEST ? `${words.slice(0, LONGEST).trimEnd()}… The rest is in its chat.` : words;
  // A busy window can hear it after another did, with more said since.
  const isSame = (one) => one.text === text && one.by.address === address && now - one.at < AGAIN;
  if (thread.replies.some(isSame)) return true;
  const { name = null, program } = terminals().find((k) => k.address === address) ?? {},
    app = program?.icon ? { icon: program.icon, name: program.name, ...(program.tint && { tint: true }) } : null; // It's drawn once the session is gone too.
  // One you'd settled is open again until you settle it again, since reading a question isn't an answer to it.
  keepThread(doc, root, { replies: [...thread.replies, { at: now, by: { address, name, app }, text }], settled: null });
  return true;
}
// What a reply is signed with.
export const nameOf = ({ address, name }) => (name ? called(name, address) : (address ?? "A session"));

// Lets go of the threads whose comment was removed long enough ago that nothing brings it back, and never of one that's there.
export function forgetGone(doc, now = Date.now()) {
  if (!Object.values(threadsOn(doc)).some(({ gone }) => gone && now - gone >= GONE_MS)) return;
  const { list, drafts } = commentsNow(doc),
    { [doc.key]: kept, ...others } = fresh(THREADS),
    isThere = (id) => [...list, ...drafts].some((c) => c.id === id);
  const left = Object.entries(kept ?? {}).filter(([id, { gone }]) => !gone || now - gone < GONE_MS || isThere(id));
  write(THREADS, left.length ? { ...others, [doc.key]: Object.fromEntries(left) } : others);
}
