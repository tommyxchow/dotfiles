// A question sent back: answered with a note and no pick, so its session is on another round of it. It
// is off your list from then on. It comes back when what it asks changes, when its session says it's
// ready, or when that session stops with the same choices, since then nobody is on it.

import { shared, terminals } from "herdr";
import { alike } from "./answer-text.js";
import { isSentBack } from "./decision.js";
import { ANSWERS } from "./doc-answers.js";
import { sessionName } from "./sessions.js";
import { shownStatus } from "./waiting.js";

// A message can sit in hc for a while before its session starts on it, longer when HQ passes it on, and
// one turn can end a moment before the next begins.
const START_MS = 60_000, PASSED_ON_MS = 10 * 60_000, REST_MS = 20_000;
// Resting beside its own background command: it may be a test run it goes on after, or a server that never ends.
const WAITING_MS = 5 * 60_000;
// One whose doc is gone would be named on its session's row for good.
const OLD_MS = 86400_000;

const live = (k) => k.state === "live" && Boolean(k.program?.agent || k.agent || k.report);
const named = (name) => terminals().find((k) => live(k) && !k.address.includes("/") && sessionName(k, "").toLowerCase() === name.toLowerCase());
// Whose turn it is: the session HQ passes an answer on to, while it runs, else the one that was told.
const workerOf = ({ to, who, via } = {}) => (via && who && named(who)) || terminals().find((k) => k.address === to && live(k));
// Stopped on a prompt counts, since that already says it needs you.
export const isOnIt = (asked) => ["working", "blocked"].includes(shownStatus(workerOf(asked)));
// An answer passed on starts to count as heard once its session has been seen at work, which is kept with it.
export const hasBegun = (answer) => Boolean(answer.asked?.begun || (answer.asked?.via && isOnIt(answer.asked)));

// When each session was first seen in the rest it's in, by its address.
const resting = new Map();
export function hasStopped({ asked = {}, sent }, now = Date.now()) {
  // Herdr has no terminals to tell for a moment as it starts.
  if (!terminals().length) return false;
  const k = workerOf(asked), at = k?.address ?? asked.to, status = shownStatus(k), seen = resting.get(at);
  if (isOnIt(asked)) { resting.delete(at); return false; }
  if (!seen || seen.status !== status) resting.set(at, { status, since: now });
  return now - resting.get(at).since >= (status === "waiting" ? WAITING_MS : REST_MS) && now - sent >= (asked.via && !asked.begun ? PASSED_ON_MS : START_MS);
}

// A question's number and its choices, as the sidebar has them. Null for one with no number, since two of
// those can share a yes and a no.
export const sameAs = ({ id, options }) => (id ? [id, ...options.map((o) => `${o.letter} ${alike(o.label || o.why || "")}`)].join("|") : null);
const SMALL = new Set(["a", "an", "and", "at", "do", "does", "for", "go", "how", "i", "in", "is", "it", "of", "on", "or", "should", "that", "the", "this", "to", "we", "what", "which", "you"]);
const wordsIn = (title) => new Set((title ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((word) => !SMALL.has(word)).map((word) => word.replace(/s$/, "")));
// Whether an answer's question is this one worded another way: its number, its choices, and most of its
// words, with few new ones, since "Delete the menu?" has all of "The menu?". An answer kept on another
// question would hide it.
export function isReworded({ of, title } = {}, question) {
  if (!of || of !== sameAs(question)) return false;
  const [one, other] = [wordsIn(title), wordsIn(question.title)], both = [...one].filter((word) => other.has(word)).length;
  return both > 0 && both >= 0.75 * Math.max(one.size, other.size);
}

// An answer as it's kept once it went, `at` when. `asked` is what to know its question by later: `to` is
// the session told, and `who` the name of the one it's for where HQ passes it on, which `via` says it does.
export const went = (question, { pick = null, note, words }, { at, to = null, who = null, via = false, copied = null }) =>
  ({ pick, note, ...(words && { words }), sent: at, copied, was: null, told: null, returned: false, back: isSentBack(question, { pick, note, words }), asked: { id: question.id ?? null, of: sameAs(question), title: question.title ?? "", to, who, via } });

export const isOut = (answer) => Boolean(answer?.sent && answer.back);

// Asked again, a question has no answer yet. What you said to its last round went, so it's kept apart as
// `told`, { text, at }, where nothing takes it for an answer still to send.
export const askedAgain = ({ note, sent, asked }) => ({ pick: null, note: "", words: null, sent: null, back: false, told: { text: note.trim(), at: sent }, asked });
// And the same once its session stopped with the same choices.
export const cameBack = (answer) => ({ ...askedAgain(answer), returned: true });
// The note a question's last round was sent back with, also where its choices changed since, which makes
// it another question with that number. Null once a later round was answered.
export function lastSaidOf(said, key, id) {
  if (said[key]?.told || said[key]?.sent) return said[key].told ?? null;
  const at = (answer) => answer.sent || answer.told?.at || 0;
  const last = Object.entries(said).filter(([other, answer]) => other !== key && id && String(answer.asked?.id) === String(id)).map(([, answer]) => answer).sort((a, b) => at(b) - at(a))[0];
  return last ? (isOut(last) ? askedAgain(last).told : last.told ?? null) : null;
}

// Every question on its way back now, by its session's address or name: Map of that to their numbers. One
// that is `off` isn't asked at the moment, so nobody is on it.
export function reworking(own = {}, now = Date.now()) {
  const found = new Map(), all = [...Object.values(shared(ANSWERS) ?? {}).flatMap((kept) => Object.values(kept.said ?? {})), ...Object.values(own)];
  for (const { sent, asked: known } of all.filter((answer) => isOut(answer) && !answer.off)) {
    const at = known?.who || known?.to;
    if (at && now - sent < OLD_MS) found.set(at, [...new Set([...found.get(at) ?? [], known.id].filter(Boolean))]);
  }
  return found;
}
