// What was answered to your comments on a doc. A comment you add to a thread is one like any other (doc-comments.js), with the id of the thread's
// first as `on.re`, so it's kept, waits and goes as they all do. Only what comes back is here, on its own, so nothing that arrives writes over
// what you're typing.

import { called, isHq } from "./session-name.js";
import { read, shared, terminals, write } from "./one-read.js";
import { sessionName } from "./sessions.js";
import { withAnimal, withPastAnimal } from "./who.js";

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

// Who a session is, for as long as its words are kept: its terminal goes on as a shell, or is another session's, once it has ended. HQ's own
// terminal has no name, only a mark that it's HQ.
const HQ = "HQ",
  whoSaid = (k) => (isHq(k) ? HQ : (k && sessionName(k, k.cwd ?? "")) || null);
// Replies from before that was written down have only the address, and those HQ gave get its name, as the panel starts. Nobody else's do: it's kept
// for good, and another session can go on in the same terminal, with nothing in Herdr's list that says when it began.
export function nameReplies() {
  const all = now(),
    fromHq = ({ address, name }) => !name && terminals().some((k) => k.address === address && isHq(k)),
    named = (one) => (fromHq(one.by) ? { ...one, by: { ...one.by, name: HQ } } : one);
  const next = Object.fromEntries(
    Object.entries(all).map(([id, it]) => [id, { ...it, replies: it.replies.map(named) }]),
  );
  if (JSON.stringify(next) !== JSON.stringify(all)) write(THREADS, next);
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
  const k = terminals().find((k) => k.address === address),
    name = whoSaid(k),
    program = k?.program,
    app = program?.icon ? { icon: program.icon, name: program.name, ...(program.tint && { tint: true }) } : null;
  return { id, by: { address, name, app }, text: words.trim() };
}
// Never its address, which says nothing to a person.
export const signedBy = ({ address, name }) => (name ? called(name, address) : "A session");
export const drawnBy = ({ address, name, app }) => (name === HQ ? withPastAnimal(app, name) : withAnimal(app, address));
