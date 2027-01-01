// What's being typed in Docs as it's reloaded, from any of its boxes. Each says which page it's on as `page`, which box it
// is as `box`, and what else that one needs.

import { commentsOn, keepTyped, keepWords } from "./comment-store.js";
import { freeSecondOf } from "./shared/two-versions.js";
import { isIn, isWhole, startOf, under } from "./shared/word-net.js";
import { COMMENTS, saveComments, saysOf } from "./shared/doc-comments.js";
import { forgetCopy, read } from "./shared/one-read.js";
import { NEEDS, homeData } from "./shared/home-data.js";
import { nextAt, stillDown, writeDown } from "./shared/written-down.js";
import { KeepTyping } from "./shared/keep-typing.js";
import { nameOfAsked, namesOfAsked } from "./shared/one-box.js";
import { Standing } from "./shared/own-words.js";
import { netOfRequests, standsForRequest } from "./shared/request-words.js";
import { handsOver, stillOver, waitingFor } from "./handed-over.js";
import { docOf, keepNote, noteKeyOf, noteOf, pathsBefore } from "./note-store.js";
import { answersTo, keyNow, typedOver } from "./shared/doc-answers.js";

// A doc can move while its words are still with the stand-in, and another can be written at its old path after that. So they go by where it is from the
// moment that's seen: before each letter is kept, and as the page sees it (`goAlong`), when no letter came in between.
const goesAlong = (was) => {
  const { page, comment } = was,
    key = comment?.key;
  if (page) was.page = keyNow(page);
  if (comment) comment.key = keyNow(key);
  return was.page !== page || comment?.key !== key;
};
// The Inbox can still have a note's doc where it was before, so its box goes by all of those. `names` is its question as it was worded when this was made, and it can have been put another way since.
class NoteStanding extends Standing {
  isFor(names) {
    const { was } = this.left,
      doc = docOf(was.page),
      { key, path } = doc;
    return [path, ...pathsBefore(key)].some((path) =>
      [...this.names, noteKeyOf(doc, was)].some((question) => names.includes(nameOfAsked({ path, key: question }))),
    );
  }
}

// A question on Home or on its own page. What's kept of it by the sidebar alone isn't known here, and that one joins both.
function ofAsked(left) {
  const { was } = left,
    { id, name, ask } = was,
    note = () => stillOver(name) ?? waitingFor(id, name);
  if (!ask) return null; // One from before 12/26.
  return new Standing(left, {
    names: [name, ...namesOfAsked(ask)],
    note: note(),
    take: (words, had, how) => handsOver({ id, name, ask, read: was.read }, note(), words, had, how),
  });
}
// A question in a doc, whose note is kept without any of the doc. Both can have moved since the last letter.
function ofNote(left) {
  const { was } = left,
    at = () => {
      goesAlong(was);
      const doc = docOf(was.page);
      return { doc, key: noteKeyOf(doc, was) };
    },
    { doc, key } = at();
  return new NoteStanding(left, {
    names: [key],
    note: noteOf(doc, key),
    take: (words, had, { over }) => {
      const { doc, key } = at();
      was.key = key; // Herdr can stop the save right after it, and with the note changed by then its question isn't found again.
      keepNote(doc, key, { over: (now) => over(now, had, words), read: was.read, asked: was.asked });
    },
  });
}
const SAVERS = { request: standsForRequest, own: ofAsked, note: ofNote };

// Where the net under these boxes finds their words, and how what's kept nowhere gets there again (word-net.js).
const noteAt = (place, words) => {
  const doc = docOf(place.page);
  return { doc, key: noteKeyOf(doc, { ...place, words }) };
};
const saidIn = ({ drafts = [], list = [], gone = [] } = {}, { id: its }) =>
  [...drafts, ...list, ...gone].filter(({ id }) => id?.startsWith(its)).map(({ text }) => text ?? "");
const NET = {
  request: netOfRequests,
  // Once it's written down it's the sidebar's to keep, which says what it has.
  own: {
    kept: ({ id, name }) =>
      [
        ...stillDown().filter((one) => one.id === name || one.key === id),
        ...(homeData(NEEDS)?.items ?? []).filter((one) => one.id === name).map(({ answer }) => answer ?? {}),
      ].map(({ words, draft, note }) => words ?? draft ?? note ?? ""),
    puts: ({ id, name, ask, read }, words) => {
      const had = startOf(
        NET.own.kept({ id, name }).find((one) => startOf(one, words)),
        words,
      );
      writeDown({ box: `net ${Math.random()}`, id: name, key: id, words, had, read, ask, at: nextAt() });
    },
  },
  note: {
    // A question with no number that was reworded is found by its words.
    kept: (place, words) => {
      const { said } = answersTo(docOf(place.page));
      return [place.key, noteAt(place, words).key].map((key) => said[key]?.note ?? "");
    },
    puts: (place, words) => {
      const { doc, key } = noteAt(place, words);
      keepNote(doc, key, {
        over: (now) => under(now, words) ?? typedOver(now, startOf(now, words), words),
        read: place.read,
        asked: place.asked,
      });
    },
  },
  // Where another page said something else, it's a comment of its own beside it, whose id begins with this one's.
  comment: {
    // Only what Herdr has by now. A comment is in our own memory for up to two seconds before that, and a new engine has none of it.
    kept: ({ comment }) => {
      forgetCopy(COMMENTS);
      return saidIn(read(COMMENTS)?.[comment.key], comment);
    },
    puts: ({ comment }, words) => {
      if (isWhole(saidIn(commentsOn(comment), comment), words)) return saveComments(true); // That save was stopped.
      const { key, on, quote } = comment,
        { drafts, list } = commentsOn(comment),
        all = [...drafts, ...list],
        had = drafts.find(({ id, text }) => id === comment.id && isIn([words], text)), // Yours went on from there.
        id = had?.id ?? freeSecondOf(comment.id, (id) => !all.some((one) => one.id === id));
      keepWords({ key, on, quote, id }, had?.text ?? "", words);
      saveComments(true);
    },
  },
};

export const keeps = new KeepTyping("tc-docs", {
  keeps: (was, words, had) => {
    goesAlong(was);
    if (was.comment) keepTyped(was.comment, words, had);
  },
  saver: (left) => SAVERS[left.was.box]?.(left) ?? null,
  net: {
    has: ({ box }) => box in NET,
    follows: goesAlong,
    isNothing: ({ comment }, words) => Boolean(comment) && !saysOf({ text: words, quote: comment.quote }),
    kept: (place, words) => NET[place.box]?.kept(place, words) ?? [],
    puts: (place, words) => NET[place.box]?.puts(place, words),
  },
});
// What the page asks as it sees that docs moved.
export function goAlong() {
  const { left } = keeps.now;
  if (left?.was) goesAlong(left.was);
}
