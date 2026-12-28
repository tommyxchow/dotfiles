// What was answered, as one Decided entry of the activity log: what was picked, and what it was picked
// over. decided.js writes the ones sent from Docs or the sidebar, and bin/activity.mjs the ones typed
// in chat, so this imports nothing of Herdr's.

import { plain } from "./markdown.js";

// As bin/activity.mjs allows.
const TITLE_MAX = 140;
export const flat = (text) =>
  plain(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
const ended = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);
const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 1).replace(/\s+\S*$/, "")}…` : text);
export const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
// How a choice's letter shows: a capital, "20A" or "A: One list". That's only for the eye. It's kept, sent and matched as a
// small one, "20a", which is how docs, the board and this log have it.
export const shownLetter = (letter) => (letter ?? "").toUpperCase();
// The title of what was decided starts with what was picked, "41a and 42b: ...", in small letters.
// They end there, so words that start with a number, like "2x zoom", aren't them.
const TAGS = /^[A-Z]{0,2}\d+[a-z]?(?:(?:, | and )[A-Z]{0,2}\d+[a-z]?)*(?=: |, sent back|$)/i;
export const shownTitle = ({ kind, title }) =>
  kind === "decided" ? title.replace(TAGS, (tags) => tags.replace(/\d[a-z]\b/g, shownLetter)) : title;
// How many lines a choice's reason has where you pick it, with what it gives up. The rest is in its tooltip.
export const REASON_LINES = 3;
// A choice's name on its own, without the comma, colon or full stop that joined it to its reason.
export const asName = (says) => says.replace(/(?<!\.)[.,;:]$/, "");
// Where a sentence ends: at a mark before a capital or a digit, so "e.g. this" and "v2.1" don't end one, and neither does "iOS vs. Android".
export const SENTENCE_END =
  /(?<!\b(?:vs|approx|ca|e\.g|i\.e|Dr|Mr|Mrs|Ms|Prof|St)\.)(?<=[.!?]["”’')\]]*)\s+(?=["“'(]?[\p{Lu}\d])/u;
// One with only its letter in bold, "**a.** Use it from now on. *Recommended: it's quicker.*", is named by its first sentence, or its reason
// would stand in its name.
// Before a digit it goes on, as in "Keep No. 5 on top", and a letter with a dot isn't a name.
const firstOf = (says) => {
  const end = [...says.matchAll(new RegExp(SENTENCE_END, "gu"))].find(
    ({ index, 0: gap }) => index > 2 && !/\d/.test(says[index + gap.length]),
  );
  return end ? says.slice(0, end.index) : says;
};
// A doc's choice has its words as { text } and a sidebar's as a string. One that is only a picture has what the picture shows.
export const named = (option) =>
  asName(
    flat(option?.label?.text ?? option?.label) ||
      firstOf(flat(option?.body?.text ?? option?.why)) ||
      flat(option?.shows),
  );

// What was picked, as "A: One list", or its letter alone where nothing names it.
export const pickSays = (letter, option, id = "") =>
  [`${id}${shownLetter(letter)}`, option && named(option)].filter(Boolean).join(": ");

// An answer with a note and no pick, to a question that had choices, asks for another round of it. The
// question waits on its agent then, and nothing was decided.
export const isSentBack = (ask, answer) =>
  Boolean(ask.options?.length && !answer?.pick && !answer?.words && answer?.note?.trim());
export const listOf = (tags) => (tags.length > 1 ? `${tags.slice(0, -1).join(", ")} and ${tags.at(-1)}` : tags[0]);

// One answer as its line of the story, which `wordsOf` reads back.
const lineOf = ({ id, title, pick = "", says = "", over = [], note = "" }) =>
  [
    `${id ? `${id}. ` : ""}${ended(flat(title))}`,
    pick && ended(`Picked ${[pick, says].filter(Boolean).join(", ")}`),
    over.length > 0 && ended(`Over ${over.join("; ")}`),
    note && ended(`Your note: ${note}`),
  ]
    .filter(Boolean)
    .join(" ");

// `asks` are the questions answered, each { id, key, title, options }, and `answers` what was said to
// each by its key, as { pick, note }.
export function decision(asks, answers) {
  const all = asks.map((ask) => {
    const { pick, note } = answers[ask.key],
      option = ask.options.find((o) => o.letter === pick),
      over = ask.options.filter((o) => option && o !== option);
    return {
      ask,
      back: isSentBack(ask, answers[ask.key]),
      pick: option ? pick : "",
      says: named(option),
      note: flat(note),
      over: over.map((o) => [o.letter, named(o)].filter(Boolean).join(", ")),
    };
  });
  const back = all.filter((one) => one.back),
    rest = all.filter((one) => !one.back);
  const tags = rest.map(({ ask, pick }) => `${ask.id ?? ""}${ask.id ? pick : ""}`).filter(Boolean),
    picked = rest.map(({ ask, says, note }) => says || note || flat(ask.title)).filter(Boolean);
  // One answer has room for its question too, and one whose choice has no words has only that.
  const words =
    rest.length === 1 && all.length === 1 && (rest[0].says || rest[0].note)
      ? `${ended(capital(picked[0]))} ${flat(asks[0].title)}`
      : capital(picked.join("; "));
  const went = back.length
    ? `${rest.length ? "sent" : "Sent"} back ${listOf(back.map(({ ask }) => ask.id).filter(Boolean)) ?? (back.length > 1 ? `${back.length} questions` : "a question")}`
    : "";
  const decided = [listOf(tags), words].filter(Boolean).join(": ");
  const title = !back.length
    ? cut(decided, TITLE_MAX)
    : rest.length
      ? `${cut(decided, TITLE_MAX - went.length - 2)}, ${went}`
      : cut(
          `${went}: ${back.length === 1 ? back[0].note : back.map(({ ask }) => flat(ask.title)).join("; ")}`,
          TITLE_MAX,
        );
  return {
    title,
    more: all.map(({ ask, ...one }) => lineOf({ id: ask.id, title: ask.title, ...one })).join("\n"),
  };
}

// Why a choice was offered, as its question put it, without the mark that recommends it, and no longer than a few sentences. It's the
// only record of the reason once the question is gone.
const WHY_MAX = 280,
  MARK = /^recommended(?:,? and (?:live|built))?[:.,]\s*/i;
export const reasonOf = (option) => cut(capital(flat(option.body?.text ?? option.why).replace(MARK, "")), WHY_MAX);

// The same answers for a program, word for word: see `answers` in activity.js. `to` is the terminal of
// the session that asked, and `doc` the file a question is in. `says` is the choice in words, since the
// letter can be another choice by the time it's read.
export const recorded = (asks, answers, { to = null, path = null }) =>
  asks.map((ask) => {
    const { pick, note } = answers[ask.key],
      doc = ask.path ?? path,
      option = pick && ask.options.find((o) => o.letter === pick),
      rec = ask.options?.find((o) => o.recommended)?.letter,
      says = option && named(option),
      why = option && reasonOf(option);
    return {
      ...(ask.id && { id: String(ask.id) }),
      key: ask.key,
      title: flat(ask.title),
      ...(pick && { pick }),
      ...(rec && { rec }),
      ...(says && { says }),
      ...(why && ended(why) !== ended(capital(says)) && { why }),
      ...(note?.trim() && { note: note.trim() }),
      ...(pick && pick === ask.kept && { live: true }),
      ...(isSentBack(ask, answers[ask.key]) && { back: true }),
      ...(doc && { doc }),
      ...(ask.board && ask.who && { who: ask.who }), // One on HQ's board, which has HQ's own number.
      ...(to && { to }),
    };
  });

// Picks written down only by their entry's title, "186b: Two bars" or "186b and 187a: Two bars; Blue", each { id, pick, says }. None for any other
// title, and for one whose words can't be told apart.
const TITLED = /^(\d+[a-z](?:(?:,? and |, )\d+[a-z])*): (.*)$/is;
export function pickedByTitle({ title = "" }) {
  const [, tags, words] = TITLED.exec(title) ?? [];
  if (!tags) return [];
  const all = tags.match(/\d+[a-z]/gi),
    says = all.length > 1 ? words.split("; ") : [words];
  return says.length === all.length
    ? all.map((tag, i) => ({ id: tag.slice(0, -1), pick: tag.slice(-1).toLowerCase(), says: says[i] }))
    : [];
}
// Whether one written so, by the session `by`, is about the question `id` that any of `askers` had, last heard of at `last`. HQ numbers its own on
// from each other, and is far past what a doc has, while a doc counts from 1 and starts over for its next questions.
export const isHq = (name) => !name || name.toLowerCase() === "hq",
  isShared = (id) => /^\d{2,}$/.test(id);
const ONLY_HQ = 100,
  SAME_ASK = 86_400_000;
export const isTheirs = (id, { by = "", at }, askers, last) =>
  isShared(id)
    ? askers.includes(by) || isHq(by) || (Number(id) >= ONLY_HQ && isHq(askers[0]))
    : askers.includes(by) && at - last < SAME_ASK;
// Whose question an answer was to, as far as it says: the session it names, or the one its doc is kept for.
export const askersOf = ({ who, key, doc }) => [
  who,
  key?.split("|")[1],
  /\/docs\/([^/]+)\/[^/]+$/.exec(doc ?? "")?.[1],
];

// The same read back: each question answered in the log's lines (activity.js), the newest first and once each, with ones
// answered together in the order they were asked. One changed in chat and written down only by its title is that pick from then. As
// { row, key, id, title, pick, says, over, note, at, entry, by, doc }. `row` tells it from every other doc's, `key` is the
// question's own, `over` is what lost, as { letter, says }, and `entry` the log's entry. One sent back since isn't in it, for nothing is decided until it's asked again.
export function answered(lines) {
  const found = new Map();
  for (const line of lines) answerSaid(found, line);
  return answeredNow(found);
}
export const answeredNow = (found) => [...found.values()].filter((one) => !one.back).sort((a, b) => b.at - a.at);
// One line's put into those `found` so far, by their row.
export function answerSaid(found, { answers = [], more = "", at, id: entry, by = "", kind, title }) {
  for (const { id, pick, says } of kind === "decided" && !answers.length ? pickedByTitle({ title }) : []) {
    const was = [...found.values()].findLast((one) => one.id === id && isTheirs(id, { by, at }, one.askers, one.at));
    if (!was || was.pick === pick) continue;
    found.delete(was.row); // So it's the newest again.
    found.set(was.row, {
      ...was,
      ...{ pick, says, over: [], at, entry, back: false },
      note: was.pick || was.back ? "" : was.note, // What you said in your own words, which this puts a letter to.
      by: isHq(was.by) ? by : was.by,
    });
  }
  answers.forEach((one, i) => {
    const row = `${one.doc}#${one.id || one.key}`,
      told = wordsOf(one, more.split("\n")[i] ?? "");
    found.set(row, {
      row,
      key: one.key,
      id: one.id || null,
      title: one.title,
      pick: one.pick || null,
      says: one.says || told.says,
      over: told.over,
      note: one.note,
      at,
      entry,
      by,
      ...(one.who && { who: one.who }), // Whose question it was, where that isn't who the answers went to.
      doc: one.doc || null,
      back: one.back,
      askers: [by, ...askersOf(one)],
    });
  });
}
// What `decision` wrote of one answer: "10. Menu look. Picked a, one list. Over b, two; c, none. Your note: ..."
function wordsOf({ id, title, pick }, line) {
  const lead = `${id ? `${id}. ` : ""}${ended(title)} Picked ${pick}`,
    [, says = "", over = "", end = "."] =
      (pick &&
        line.startsWith(lead) &&
        /^(?:, (.*?))?[.!?…](?: Over ([a-z](?:, .*?|; .*?)?)([.!?…]))?(?= Your note: |$)/.exec(
          line.slice(lead.length),
        )) ||
      [];
  const lost = [];
  // A choice's own words can hold "; b, " too, but the letters only go up, never name the pick, and the last of one is it.
  for (const part of over ? `${over}${end === "." ? "" : end}`.split(/; (?=[a-z](?:, |;|$))/) : []) {
    const last = lost.at(-1),
      again = part[0] === last?.letter && lost.length > 1;
    if (last && !again && (part[0] === pick || part[0] <= last.letter)) {
      last.says += `; ${part}`;
      continue;
    }
    if (again) {
      lost.pop();
      lost.at(-1).says += `; ${last.letter}, ${last.says}`;
    }
    lost.push({ letter: part[0], says: part.slice(3) });
  }
  return { says, over: lost };
}

// One entry's answers read back the same way, in the order they were asked, or null where its story isn't one that
// `decision` wrote: written out again, what was read has to be the very same line, so nothing in one is ever lost.
export function toldIn({ answers = [], more = "" }) {
  const lines = more.split("\n");
  if (!answers.length || lines.length !== answers.length) return null;
  const told = answers.map((one, i) => ({ ...one, ...wordsOf(one, lines[i]), ...(one.says && { says: one.says }) }));
  return told.every(
    (one, i) =>
      lineOf({
        ...one,
        note: flat(one.note),
        over: one.over.map((o) => [o.letter, o.says].filter(Boolean).join(", ")),
      }) === lines[i],
  )
    ? told
    : null;
}
