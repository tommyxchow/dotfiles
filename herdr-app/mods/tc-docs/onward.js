// The questions the Inbox has (TO_SEND in shared/home-data.js), for where Next in the row goes: past the docs that need you there can be ones
// that no doc asks. With no sidebar up there are none.

import { answersTo, goingSince } from "./shared/doc-answers.js";
import { isAnswered } from "./shared/answer-text.js";
import { HOME_ANSWERS, STALE_MS, TO_SEND } from "./shared/home-data.js";
import { slash } from "./shared/docs-open.js";
import { tell, told } from "./shared/tell.js";

export function inboxAsks(now = Date.now()) {
  const has = told(TO_SEND);
  return has && now - has.at < STALE_MS ? has.asks : [];
}

// Whether the sidebar has said what it has. It only does while Docs is on screen, so just after that opened it may not have yet.
export const knowsAsks = (now = Date.now()) => now - (told(TO_SEND)?.at ?? 0) < STALE_MS;

// What's kept is newer than what the sidebar last said. One asked in no doc is kept there alone.
const answerTo = (ask) => (ask.doc ? answersTo({ key: ask.doc }).said[ask.key] : ask);
const isGoing = (ask) => Boolean(ask.doc ? goingSince({ key: ask.doc }, ask.key) : ask.busy);

// Those with no answer yet that no doc in `pile` would take you to.
export const outsideDocs = (asks, pile) =>
  asks.filter(
    (ask) =>
      !isAnswered(answerTo(ask)) &&
      !answerTo(ask)?.sent &&
      !isGoing(ask) &&
      !ask.live &&
      !ask.aside &&
      !pile.some(({ doc }) => slash(doc.path) === slash(ask.path ?? "")),
  );

export const openInInbox = ({ id }) =>
  tell(HOME_ANSWERS, [...(told(HOME_ANSWERS) ?? []), { id, show: true, at: Date.now() }]);
