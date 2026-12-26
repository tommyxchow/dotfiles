// What was answered to your comments on a doc. A comment you add to a thread is one like any other (doc-comments.js), with the id of the thread's
// first as `on.re`, so it's kept, waits and goes as they all do. Only what comes back is here, on its own, so nothing that arrives writes over
// what you're typing.

import { called } from "./hq.js";
import { read, shared, terminals, write } from "./one-read.js";

// In Herdr's shared state, by the id of the comment it answers, wherever its doc is by now: { [id]: { replies: [{ at, by, text }], seen } }.
// `by` is who said it, { address, name, app }, with `app` as { icon, name, tint } so it's drawn once the session is gone too, and `seen` how many
// of them you've had in view.
export const THREADS = "tc.docs.threads";
const LONGEST = 6000, // Every mod reads the shared state, and the session's chat has all of it.
  AGAIN = 10_000, // The same words this soon are one reply that was sent twice, in ms.
  DAY = 86_400_000;
/** @typedef {{ at: number, by: { address: string | null, name: string | null, app: object | null }, text: string }} Reply */
/** @typedef {Record<string, { replies: Reply[], seen: number }>} Threads */
const NONE = { replies: [], seen: 0 };
const now = () => /** @type {Threads} */ (shared(THREADS) ?? {}); // Straight from Herdr, for a change to them.
export const answersOn = (id) => read(THREADS)?.[id] ?? NONE;

// Every kind of answer gets onto a thread through here.
export function addReply(id, { by, text }, at = Date.now()) {
  const all = now(),
    { replies, seen } = all[id] ?? NONE,
    words =
      text.length > LONGEST ? `${text.slice(0, LONGEST).toWellFormed().trimEnd()}… The rest is in its chat.` : text;
  if (replies.some((one) => one.text === words && one.by.address === by.address && at - one.at < AGAIN)) return;
  write(THREADS, { ...all, [id]: { replies: [...replies, { at, by, text: words }], seen } });
}
// `had` is how many of each were in view, by id, since another can have come in meanwhile.
export function markSeen(had) {
  const all = now(),
    ids = Object.keys(had).filter((id) => all[id]?.seen < had[id]);
  if (ids.length)
    write(THREADS, { ...all, ...Object.fromEntries(ids.map((id) => [id, { ...all[id], seen: had[id] }])) });
}
// Lets go of what was answered to comments that were removed a while ago. Only as the panel starts, when no Undo is left to bring one back.
export function forgetGone(isThere, at = Date.now()) {
  const all = now(),
    kept = Object.entries(all).filter(([id, { replies }]) => isThere(id) || at - replies.at(-1).at < DAY);
  if (kept.length < Object.keys(all).length) write(THREADS, Object.fromEntries(kept));
}

// The first comment of the thread one is in. One whose first is gone stands for itself.
export function rootOf(list, comment) {
  let at = comment;
  for (let left = list.length; left > 0 && at.on.re; left--) {
    const over = list.find((c) => c.id === at.on.re);
    if (!over) break;
    at = over;
  }
  return at.id;
}

// `reply=<id>@<terminal> <words>`, which the message a comment goes in says how to run (howToReply in doc-comments.js). The words can have lines.
const REPLY = /^reply=([^\s@]+)(?:@(\S+))?\s+(\S[\s\S]*)$/;
export function replyIn(command) {
  const [, id, address = null, words] = REPLY.exec(command) ?? [];
  if (!id) return null;
  const { name = null, program } = terminals().find((k) => k.address === address) ?? {},
    app = program?.icon ? { icon: program.icon, name: program.name, ...(program.tint && { tint: true }) } : null;
  return { id, by: { address, name, app }, text: words.trim() };
}
export const signedBy = ({ address, name }) => (name ? called(name, address) : (address ?? "A session"));
