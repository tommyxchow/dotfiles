// Going through the docs that ask with their answers still to send, and sending them all after the last. The Inbox keeps and sends every
// answer, and says which questions it has (TO_SEND in shared/home-data.js). With no sidebar up it has none, and each doc is sent by its own Send.

import { answersTo, goingSince } from "./shared/doc-answers.js";
import { isAnswered } from "./shared/answer-text.js";
import { shownLetter } from "./shared/decision.js";
import { HOME_ANSWERS, STALE_MS, TO_SEND } from "./shared/home-data.js";
import { countOf, unsentOn, wayOf } from "./shared/doc-comments.js";
import { count } from "./shared/format.js";
import { slash } from "./shared/docs-open.js";
import { tell, told } from "./shared/tell.js";

export function inboxAsks(now = Date.now()) {
  const has = told(TO_SEND);
  return has && now - has.at < STALE_MS ? has.asks : [];
}

// What's kept is newer than what the sidebar last said. One asked in no doc is kept there alone.
const answerTo = (ask) => (ask.doc ? answersTo({ key: ask.doc }).said[ask.key] : ask);
export const isGone = (ask) => Boolean(answerTo(ask)?.sent);
export const isGoing = (ask) => Boolean(ask.doc ? goingSince({ key: ask.doc }, ask.key) : ask.busy);

// Those with an answer that hasn't gone, each with that. One its session still asks after your answer waits for another.
export const toSend = (asks) =>
  asks
    .map((ask) => {
      const { pick, note } = answerTo(ask) ?? {};
      return { ...ask, pick: pick ?? null, note: note?.trim() ?? "" };
    })
    .filter((ask) => isAnswered(ask) && !answerTo(ask).returned && !isGone(ask) && !isGoing(ask));

// Those with no answer yet that no doc in `pile` would take you to.
export const outsideDocs = (asks, pile) =>
  asks.filter(
    (ask) =>
      !isAnswered(answerTo(ask)) &&
      !isGone(ask) &&
      !isGoing(ask) &&
      !pile.some(({ doc }) => slash(doc.path) === slash(ask.path ?? "")),
  );

export const openInInbox = ({ id }) => press({ id, show: true });
// `talks` is what `talksWith` gives, whose comments go too.
export const sendAll = (asks, talks) =>
  press({
    all: asks.map(({ id, pick }) => ({ id, pick })),
    talks: talks.map(({ path, list }) => ({ path, ways: list.map(wayOf) })),
  });
const press = (what) => tell(HOME_ANSWERS, [...(told(HOME_ANSWERS) ?? []), { ...what, at: Date.now() }]);

// The docs' comments that go when all of `asks` do, as { path, key, to, list }: with an answer to their doc, whoever gets that, or on
// their own where their session is known, which `sendsTo` tells.
export function talksWith(asks, docs, sendsTo) {
  const to = new Map(asks.filter(({ path }) => path).map((ask) => [slash(ask.path), ask.to]));
  return docs
    .map((doc) => {
      const list = unsentOn(doc),
        its = list.length ? (to.get(slash(doc.path)) ?? sendsTo(doc)) : null;
      return { path: doc.path, key: doc.key, list, to: its?.address && !its.guessed ? its : null };
    })
    .filter(({ list, to }) => list.length && to);
}

// Who gets what, one row for each session, as { to, tags }, like 12A.
export function byWho(asks, talks) {
  const all = new Map(),
    add = (to, tag) => {
      if (!all.has(to.address)) all.set(to.address, { to, tags: [] });
      all.get(to.address).tags.push(tag);
    };
  for (const ask of asks) add(ask.to, `${ask.number ?? ""}${shownLetter(ask.pick)}` || "your note");
  for (const { to, list } of talks) add(to, count(list.length, "comment"));
  return [...all.values()];
}
// What the one that sends them all says, in the Inbox's words.
export const allSays = (asks, talks) => {
  const said = countOf(talks);
  return `Send ${asks.length}${said ? ` and ${count(said, "comment")}` : ""}`;
};
