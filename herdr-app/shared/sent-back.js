// A question sent back: answered with a note and no pick, so its session is on another round of it. It
// is off your list from then on. It comes back when what it asks changes, when its session says it's
// ready, or once that session has closed, since then nobody has it. One that only rests still does.

import { shared } from "herdr";
import { terminals } from "./one-read.js";
import { alike, sameOnceTold, sameQuestion } from "./answer-text.js";
import { isSentBack } from "./decision.js";
import { ANSWERS, correctsAt } from "./doc-answers.js";
import { isAgent, sessionName } from "./sessions.js";
import { shownStatus } from "./waiting.js";

// A message can sit in hc for a while before its session starts on it, longer when HQ passes it on, and
// one turn can end a moment before the next begins.
const START_MS = 60_000,
  PASSED_ON_MS = 10 * 60_000,
  REST_MS = 20_000;
// Resting beside its own background command: it may be a test run it goes on after, or a server that never ends.
const WAITING_MS = 5 * 60_000;
// One whose doc is gone would be named on its session's row for good.
const OLD_MS = 86400_000;

const named = (name) =>
  terminals().find(
    (k) => isAgent(k) && !k.address.includes("/") && sessionName(k, "").toLowerCase() === name.toLowerCase(),
  );
// Whose turn it is: the session HQ passes an answer on to, while it runs, else the one that was told.
const workerOf = ({ to = "", who = "", via = "" } = {}) =>
  (via && who && named(who)) || terminals().find((k) => k.address === to && isAgent(k));
// Stopped on a prompt counts, since that already says it needs you.
export const isOnIt = (asked) => ["working", "blocked"].includes(shownStatus(workerOf(asked)));
// An answer passed on starts to count as heard once its session has been seen at work, which is kept with it.
const hasBegun = ({ asked }) => Boolean(asked?.begun || (asked?.via && isOnIt(asked)));
// And `had` once that was the session it's for, and not HQ at work before it had passed the answer on.
const hasHad = ({ asked }) => Boolean(asked?.had || (asked?.via && asked.who && named(asked.who) && isOnIt(asked)));
// The answer with both as they are now, or the same one with nothing new.
export function withBegun(answer) {
  const begun = hasBegun(answer),
    had = hasHad(answer);
  if (begun === Boolean(answer.asked?.begun) && had === Boolean(answer.asked?.had)) return answer;
  return { ...answer, asked: { ...answer.asked, begun, ...(had && { had }) } };
}

// When each session was first seen in the rest it's in, by its address.
const resting = new Map();
/** @param {{ asked?: { to?: string, who?: string, via?: string, begun?: boolean }, sent: number }} answer */
export function hasStopped({ asked = {}, sent }, now = Date.now()) {
  // Herdr has no terminals to tell for a moment as it starts.
  if (!terminals().length) return false;
  const k = workerOf(asked),
    at = k?.address ?? asked.to,
    status = shownStatus(k),
    seen = resting.get(at);
  if (isOnIt(asked)) {
    resting.delete(at);
    return false;
  }
  if (!seen || seen.status !== status) resting.set(at, { status, since: now });
  return (
    now - resting.get(at).since >= (status === "waiting" ? WAITING_MS : REST_MS) &&
    now - sent >= (asked.via && !asked.begun ? PASSED_ON_MS : START_MS)
  );
}

// Whether nobody has a question sent back any more: its session has closed, and so has HQ where that passed it on.
export const hasLeft = (answer, now = Date.now()) => hasStopped(answer, now) && !workerOf(answer.asked);

// A question's number and its choices, as the sidebar has them. Null for one with no number, since two of
// those can share a yes and a no.
export const sameAs = ({ id, options }) =>
  id ? [id, ...options.map((o) => `${o.letter} ${alike(o.label || o.why || "")}`)].join("|") : null;
// Whether an answer's question is this one written another way: its number, its choices and what it asks. An
// answer kept on another question would hide it, or say yes to the opposite.
export const isReworded = ({ of = "", title = "" } = {}, question) =>
  Boolean(of) && of === sameAs(question) && sameQuestion(title, question.title);

// A settled question loses its number in its doc, so another one there would ask it again. The answer that went to it, of all in
// `said`, or null: the question and each choice's words have to be the same, and a pick has to be the last thing said to it.
export function pickedBefore(said, question) {
  if (question.id || question.options.some((o) => !o.label)) return null;
  const choices = (of) => of.slice(of.indexOf("|")),
    same = choices(sameAs({ ...question, id: "0" })),
    fits = ({ asked }) => Boolean(asked?.id && asked.of) && choices(asked.of) === same,
    saidAt = (answer) => (isUnsent(answer) || correctsAt(answer) ? Infinity : (answer.sent ?? answer.told?.at ?? 0));
  const all = Object.values(said);
  if (!all.some(fits)) return null; // Most have none, and this runs each second.
  const last = all
    .filter(({ asked }) => asked?.title && sameOnceTold(asked.title, question.title))
    .reduce((one, other) => (one && saidAt(one) >= saidAt(other) ? one : other), null);
  return last && fits(last) && last.sent && last.pick && !last.back && !last.returned ? last : null;
}
// Whether that's where an answer is from: `before` is when it was sent, so one sent since is an answer of its own.
export const isFromBefore = (answer) => Boolean(answer?.sent && answer.before === answer.sent);

// What to know an answer's question by once it's written another way. One on HQ's board is also a worker's, in a doc or in none.
export const knownBy = (question) => ({
  id: question.id ?? null,
  of: sameAs(question),
  title: question.title ?? "",
  ...(question.boardKey && { who: question.who ?? null, path: question.path ?? null }),
});
export const isUnsent = (answer) => Boolean(answer && !answer.sent && (answer.pick || answer.note?.trim()));

// An answer as it's kept once it went, `at` when. `asked` is what to know its question by later: `to` is
// the session told, and `who` the name of the one it's for where HQ passes it on, which `via` says it does.
export const went = (
  question,
  { pick = null, note, words = undefined },
  { at, to = null, who = null, via = false, copied = null },
) => ({
  pick,
  note,
  ...(words && { words }),
  sent: at,
  copied,
  was: null,
  told: null,
  returned: false,
  back: isSentBack(question, { pick, note, words }),
  asked: { ...knownBy(question), to, who, via },
});

export const isOut = (answer) => Boolean(answer?.sent && answer.back);

// Asked again, a question has no answer yet. What you said to its last round went, so it's kept apart as
// `told`, { text, at }, where nothing takes it for an answer still to send.
export const askedAgain = ({ note, sent, asked }) => ({
  pick: null,
  note: "",
  words: null,
  sent: null,
  back: false,
  told: { text: note.trim(), at: sent },
  asked,
});
// And the same once its session has closed.
export const cameBack = (answer) => ({ ...askedAgain(answer), returned: true });
// That one as it went, once its session is here again and you've said nothing more, or null.
export const goneBack = (answer) =>
  answer?.returned && answer.told && !answer.sent && !isUnsent(answer) && workerOf(answer.asked)
    ? { ...answer, note: answer.told.text, sent: answer.told.at, back: true, told: null, returned: false }
    : null;
// Something more said to a question that's with its session, as { pick } or { note }, which still has to go. With all of it
// taken back, the question is as it was. Null for any other answer.
export function addTo(answer, change) {
  const was = isOut(answer) ? answer : !answer?.sent && isOut(answer?.was) ? answer.was : null;
  if (!was) return null;
  const next = { ...(was === answer ? { ...askedAgain(answer), copied: null, was } : answer), ...change };
  return isUnsent(next) ? next : was;
}
// The note a question's last round was sent back with, also where its choices changed since, which makes
// it another question with that number. Null once a later round was answered.
export function lastSaidOf(said, key, id) {
  if (said[key]?.told || said[key]?.sent) return said[key].told ?? null;
  const at = (answer) => answer.sent || answer.told?.at || 0;
  const last = Object.entries(said)
    .filter(([other, answer]) => other !== key && id && String(answer.asked?.id) === String(id))
    .map(([, answer]) => answer)
    .sort((a, b) => at(b) - at(a))[0];
  return last ? (isOut(last) ? askedAgain(last).told : (last.told ?? null)) : null;
}

// Every question on its way back now, by its session's address or name: Map of that to their numbers. One
// that is `off` isn't asked at the moment, so nobody is on it.
export function reworking(own = {}, now = Date.now()) {
  const found = new Map(),
    all = [
      ...Object.values(shared(ANSWERS) ?? {}).flatMap((kept) => Object.values(kept.said ?? {})),
      ...Object.values(own),
    ];
  for (const { sent, asked } of all.filter((answer) => isOut(answer) && !answer.off && !hasStopped(answer, now))) {
    // HQ's own while the one it's for isn't here, so its row says what it's on. Once that one has had it and closed, nothing says HQ is on it.
    if (asked?.had && !named(asked.who)) continue;
    const at = workerOf(asked)?.address ?? (asked?.who || asked?.to);
    if (at && now - sent < OLD_MS) found.set(at, [...new Set([...(found.get(at) ?? []), asked.id].filter(Boolean))]);
  }
  return found;
}
