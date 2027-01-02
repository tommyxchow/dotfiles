#!/usr/bin/env node
// For hq: files one answer of Tommy's everywhere at once: the activity log, its doc, settled.md, the board and, by those, the Inbox. HQ wrote a
// script for each of 81a to 86a by hand.
//
//   settle.sh 86a "<what was decided, in one whole sentence>" --words "<their message, or a part of it>"
//             [--means "<the choice's words on the board>"] [--doc-choice "<its words in the doc>"]
//             [--read "<a later message>"]... [--verdict "<the doc's new one>"]
//
// A wrong answer saved is worse than none, so it refuses, and changes nothing, unless all of these hold:
// - the number is a question open on the board, and the letter one of its choices, in its doc too;
// - the words are in a message Tommy typed in an HQ chat after the question was asked, or in an answer they sent from Docs or the sidebar. What a
//   worker wrote or Tommy pasted isn't typed, whatever the transcript says;
// - that message is nothing but the pick, like "86a" or "86a 87b". With more in it, --words has to be all of it, and one that doesn't pick by its
//   letter takes --means too. None does where it doubts the question by its number, or has another choice's words;
// - nothing they said later names the question, in chat or from Docs, but for the same pick alone. What does, or sounds like a second thought right
//   after, has to be quoted whole with --read, which can be there more than once, and a doubt or another pick can't be;
// - the doc's choice says what the board's does, or --doc-choice quotes it;
// - what can't be undone, by the board or the doc, was answered by its number and letter.
//
// Then it writes all of it, and puts back what it wrote when a step fails. Words of - are read from stdin, for some with quotes in them.
// Run it through settle.sh, since Git Bash hands Node "/review" as a path in its own folder.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { hold, plainWhy, replaceFile } from "../../../../bin/replace-file.mjs";
import { transcriptTail } from "../../../../bin/transcript.mjs";
import { questionsOn } from "../../../../herdr-app/mods/tc-side/asks.js";
import { answersIn } from "../../../../herdr-app/shared/activity.js";
import { alike, sameQuestion, says as choiceWords } from "../../../../herdr-app/shared/answer-text.js";
import { SECOND, answersTyped, typedIn as typedPart } from "../../../../herdr-app/shared/chat-answers.js";
import { clock } from "../../../../herdr-app/shared/format.js";
import { pageOf, pieceLines, plain } from "../../../../herdr-app/shared/markdown.js";
import { PLAIN_HEADING, questionsIn } from "../../../../herdr-app/shared/questions.js";
import { changed } from "./board-line.mjs";
import { chatsOf, typedIn } from "./last-chat.mjs";

export class Refused extends Error {}
const refuse = (why) => {
  throw new Refused(why);
};
const flat = (text) => text.replace(/\s+/g, " ").trim(),
  // "g" and the ways it's said take every recommended choice.
  ALL = /^(?:g|go|go ahead|all recommended)[\s.!]*$/i,
  LETTERS = [..."abcdefghijklmnopqrstuvwxyz"].map((letter) => ({ letter })),
  ALONE = /\b(?:can['’]t|cannot) be undone\b/i,
  FEW = 12; // Letters. A shorter part of a message, like "yes", could be in any.

// Said of a question by its number, these leave it open, and no flag gets past them. They needn't be all there are, since whatever isn't the pick
// alone has to be quoted whole.
const DOUBT =
    /\b(?:not yet|not now|not sure|unsure|hold off|on hold|skip|never ?mind|nvm|changed? my mind|scratch that|after all|(?:is|sounds like) (?:a )?(?:bad|wrong)|the other (?:one|way)|no|nope|nah)\b(?![^.!]*\b(?:need|rush|hurry|matter|problem|worries)\b)/i,
  // After one letter of it was picked, only when it's all that's left: "86a, no border though" says more of a yes.
  ONLY_DOUBT =
    /^(?:(?:no|nope|nah|not (?:yet|now|sure)(?: yet)?|hold off|nvm|never ?mind|skip|wait|later|changed my mind|scratch that|(?:is|sounds like) (?:a )?(?:bad|wrong)(?: idea)?|the other (?:one|way))(?: |$))+$/i,
  SMALL =
    /\b(?:actually|but|tho|though|so|oh|well|i|think|guess|after all|for now|please|sorry|that|it)\b|[\s,.;:!–—-]+/gi,
  // Just before its number, in the same breath.
  AGAINST =
    /\b(?:not|don['’]?t|do not|no|nope|nah|never|against|skip|drop|leave|without|hold off|wait on|instead of|rather than)\b[^,;:]*$/i,
  ASKS = /\b(?:what|why|how|does|do|did|is|are|would|should|could|can|which|when)\b[^,;:]*$/i,
  // "86b actually", "no, 86b", which picks that one. With no comma after it, "no 86b" can as well be a no to it.
  PUT_RIGHT =
    /^(?:(?:no|nah|nope|wait|hm+)\s*[,.!–—-]+\s*|(?:actually|sorry|oops|ok|okay|i meant?)[\s,.–—-]+)*\d{1,4}[a-z](?:[\s,]+(?:actually|instead|rather))?[\s.!]*$/i,
  OPENS_NO = /^\s*(?:no|nah|nope|wait|hm+)\b/i,
  // How a message takes back the answer before it without its number.
  TAKES_BACK =
    /^\s*(?:[a-z]\s+(?:actually|instead|rather)\b|(?:no|nope|nah|not|never ?mind|nvm|don['’]?t|hold|stop|cancel|wait|hm+|leave|skip|undo)\b)/i,
  // Around the picks of a message that's nothing else.
  FILLER = /\b(?:g|go|yes|yeah|yep|ok|okay|sure|and|then|please|pls|thanks|ty)\b|[\s,;:.&+/!()–—-]+/gi,
  PICKS = /(?<![\w.])\d{1,4}[a-z](?![\w'’])/gi,
  DATE = /(?<![\w/])(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])(?:\/\d{2,4})?(?![\w/])/g,
  SOON_MS = 60 * 60_000;
// Where a message names a question, as { number, letter, from, to }. A date or an address isn't one.
const namedIn = (message) =>
  [
    ...message
      .replace(DATE, (date) => " ".repeat(date.length))
      .matchAll(/(?<![\w.:-]|[a-z]\/)(\d{1,4})([a-z]?)(?![\w'’]|[.:]\d)/gi),
  ].map((found) => ({
    number: found[1],
    letter: found[2].toLowerCase(),
    from: found.index,
    to: found.index + found[0].length,
  }));
const names = (message, number) => namedIn(message).some((one) => one.number === number);
// What's said of it at each place that names it, as { before, after }: its sentence, up to another question on either side, with the next one where that
// takes it back.
function around(message, number, open) {
  const all = namedIn(message).filter(
    (one) => one.letter || one.number === number || open.some((ask) => ask.number === one.number),
  );
  return all.flatMap((one, i) => {
    if (one.number !== number) return [];
    const before = message.slice(all[i - 1]?.to ?? 0, one.from),
      [own, next = ""] = message.slice(one.from, all[i + 1]?.from).split(/(?<=[.!?;])\s+|\n+/);
    return [{ before: before.split(/[.!?;\n]/).at(-1), after: TAKES_BACK.test(next) ? `${own}\n${next}` : own }];
  });
}
const without = (text, words) =>
  words
    ? text.replace(
        new RegExp(`(?<![\\p{L}\\d])${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "giu"),
        " ",
      )
    : text;
// Whether it has the words of a choice other than `letter`: of one of a few words, or with `isAny` also of a single one. What's said all the time
// has to open the message.
const COMMON = new Set(["yes", "no", "ok", "now", "later", "keep", "both", "all"]);
const hasOther = (message, ask, letter, isAny = false) => {
  const said = without(alike(message), alike(choiceWords(ask.options, letter)));
  return ask.options.some((one) => {
    const words = alike(choiceWords(ask.options, one.letter));
    if (one.letter === letter || !words || !(isAny || words.includes(" "))) return false;
    return COMMON.has(words) ? new RegExp(`^${words}\\b`).test(said) : without(said, words) !== said;
  });
};

// What `message` says of the question, asked whether it's `letter`: { pick, isAlone } where it picks one, and whether it does nothing else, { loose: true }
// where other words may, or { no: <why> }, with `isAsk` for a question about it.
export function answerIn(message, ask, open, letter) {
  const near = around(message, ask.number, open),
    letters = new Set(namedIn(message).flatMap((one) => (one.number === ask.number && one.letter ? [one.letter] : [])));
  if (letters.size > 1) return { no: "names more than one of its choices" };
  if (letters.size && PUT_RIGHT.test(message.trim()))
    return { pick: [...letters][0], isAlone: !OPENS_NO.test(message) };
  const own = choiceWords(ask.options, [...letters][0] ?? letter),
    says = near.map(({ before, after }) => ({ before, after, all: without(before + after, own) }));
  const isDoubt = ({ before, after, all }) => {
    if (AGAINST.test(before)) return true;
    if (!letters.size) return DOUBT.test(all);
    const left = without(after, own)
      .replace(/^\s*\d{1,4}[a-z]?/i, "")
      .replace(SMALL, " ")
      .replace(/\s+/g, " ")
      .trim();
    return ONLY_DOUBT.test(left);
  };
  if (says.some(isDoubt)) return { no: "names it, and doesn't clearly say yes to it" };
  if (
    says.some(
      ({ before, all }) => all.includes("?") && (!letters.size || ASKS.test(before) || /\d[a-z]\s*\?/i.test(all)),
    )
  )
    return { no: "asks something about it", isAsk: true };
  if (ALL.test(message.trim())) {
    if (ask.alone) return { no: "can't settle it, since what can't be undone needs an answer of its own" };
    const best = ask.options.find((one) => one.recommended)?.letter;
    return best ? { pick: best, isAlone: true } : { no: "has no recommended choice to take" };
  }
  const numbers = new Set(open.map((one) => one.number)),
    // In "86a 87b", 86 can be settled already, and 87 is read only past it.
    settled = [...new Set((message.match(PICKS) ?? []).map((one) => one.slice(0, -1)))].filter(
      (one) => !numbers.has(one),
    ),
    found = answersTyped(message, [
      ...open.map((one) => ({ ...one, id: one.number })),
      ...settled.map((number) => ({ id: number, number, options: LETTERS })),
    ]),
    pick = found.find((one) => one.ask.number === ask.number)?.pick,
    isOther = hasOther(near.length ? says.map(({ all }) => all).join("\n") : message, ask, pick ?? letter, !pick),
    rest = message.replace(PICKS, " ").replace(FILLER, "");
  if (isOther) return { no: "has another choice's words" };
  if (pick) return { pick, isAlone: !rest };
  if (letters.size && !letters.has(letter)) return { no: `names ${ask.number}${[...letters][0]}` };
  if (ask.alone) return { no: "doesn't pick it by its number and letter, and this can't be undone" };
  if (found.length && !rest) return { no: `answers ${found.map((one) => one.ask.number).join(" and ")}, not this one` };
  return { loose: true };
}

// Throws unless Tommy gave this answer. `typed` is what they typed since it was asked, [{ at, said }], and `sent` what the log has of this question,
// [{ at, pick, note, isOurs, isBack }], where `isOurs` didn't come from Docs or the sidebar, so it only speaks against an answer. Gives
// { at, where, said, loose, after }, `after` being all they typed since.
export function proved({ ask, letter, words, means, read = [] }, { open, typed, sent }) {
  const label = choiceWords(ask.options, letter),
    want = flat(words ?? "").toLowerCase(),
    quoted = read.map((one) => flat(one).toLowerCase());
  if (means !== undefined && alike(means) !== alike(label))
    refuse(`choice ${letter} on the board is "${label}", not "${means}"`);
  if (!want) refuse("their words are missing");
  const says = (message, where, more) => ({
      ...more,
      where,
      said: flat(message),
      ...answerIn(message, ask, open, letter),
    }),
    all = [
      ...typed.map(({ at, said }) => says(typedPart(said).trim(), "chat", { at })),
      ...sent.map(({ at, pick, note, isOurs, isBack }) =>
        says(`${ask.number}${pick ?? ""}${note ? `: ${note}` : ""}`, "Docs or the sidebar", { at, isOurs, isBack }),
      ),
    ].sort((a, b) => a.at - b.at),
    isTag = new RegExp(`^${ask.number}[a-z]$`, "i").test(want),
    fits = all.filter(({ said, isOurs }) => {
      const own = said.toLowerCase();
      if (isOurs) return false;
      return own === want || ((isTag ? names(own, ask.number) : want.length >= FEW) && own.includes(want));
    }),
    its = fits.findLast(({ pick }) => pick === letter) ?? fits.at(-1);
  if (!its)
    refuse(
      `Tommy hasn't typed "${words}" since ${ask.number} was asked${want.length < FEW ? ", as a whole message" : ""}`,
    );
  const whole = `"${its.said}"`;
  if (its.no) refuse(`their message ${its.no}: ${whole}`);
  if (its.pick && its.pick !== letter) refuse(`their message picks ${ask.number}${its.pick}: ${whole}`);
  if (its.loose && means === undefined)
    refuse(`their message is in other words: ${whole}. Only if it says yes to that choice, add --means "${label}"`);
  if (!its.isAlone && its.said.toLowerCase() !== want)
    refuse(`their message says more: ${whole}. Only if all of it still fits that choice, give all of it as --words`);
  const after = all.filter((one) => one.at > its.at),
    next = after.find(({ where }) => where === "chat"),
    notes = [];
  for (const one of after) {
    const isNamed = one.where !== "chat" || names(one.said, ask.number);
    if (isNamed && one.pick === letter && one.isAlone) continue;
    if (one.isBack || (isNamed && ((one.no && !one.isAsk) || (one.pick && one.pick !== letter))))
      refuse(`they said something else of it later: "${one.said}"`);
    const isSecond =
      one === next &&
      one.at - its.at < SOON_MS &&
      !ALL.test(one.said) &&
      (SECOND.test(one.said) || TAKES_BACK.test(one.said));
    if (!isNamed && !isSecond && !hasOther(one.said, ask, letter, true)) continue;
    if (!quoted.includes(one.said.toLowerCase()))
      refuse(
        `they said this later: "${one.said}". Only if it leaves that answer as it is, quote all of it with --read`,
      );
    if (isNamed) notes.push(one.said);
  }
  return {
    at: its.at,
    where: its.where,
    said: [its.said, ...notes].join(" / "),
    loose: Boolean(its.loose),
    after: after.filter(({ where }) => where === "chat").map(({ said }) => said),
  };
}

const isHeading = (block) => /^h[1-6]$/.test(block?.kind ?? ""),
  levelOf = (block) => Number(block.kind[1]);
// The question `number` in a doc, as { page, questions, one, choices }, `one` null where the doc doesn't ask it.
export function askedIn(text, number) {
  const page = pageOf(text.replaceAll("\r\n", "\n")),
    questions = questionsIn(page),
    its = questions.filter((one) => one.id === number);
  if (its.length > 1) refuse(`its doc asks ${number} ${its.length} times`);
  const one = its[0] ?? null;
  return {
    page,
    questions,
    one,
    choices: one?.options.map((o) => ({ letter: o.letter, label: plain(o.label.text), why: plain(o.body.text) })),
  };
}
// Whether the doc's words for a choice are the board's, or go on from them: "Yes, once, and only while you're away" from "yes".
const goesOn = (long, short) =>
  Boolean(short) && (long === short || (long.startsWith(short) && /^\s*[,.;:(–—]/.test(long.slice(short.length))));
// The doc without the question, with `told` where its first question stood, and its verdict: { text, was, left, cut }, `cut` being what stood under its choices.
export function docWithout(text, { ask, letter, docChoice, told, verdict }) {
  const nl = text.includes("\r\n") ? "\r\n" : "\n",
    source = text.replaceAll("\r\n", "\n"),
    { page, questions, one, choices } = askedIn(text, ask.number),
    there = choices.find((o) => o.letter === letter);
  if (!there) refuse(`its doc has no choice ${letter}`);
  const board = alike(choiceWords(ask.options, letter)),
    its = (o) => alike(o.label || o.why),
    same = choices.filter((o) => goesOn(its(o), board) || goesOn(board, its(o)));
  if (docChoice !== undefined) {
    if (alike(docChoice) !== its(there))
      refuse(`choice ${letter} in its doc is "${there.label || there.why}", not "${docChoice}"`);
  } else if (same.length === 1 && same[0] !== there)
    refuse(`the board's choice ${letter} is ${same[0].letter} in its doc`);
  else if (same.length !== 1)
    refuse(
      `choice ${letter} is "${choiceWords(ask.options, letter)}" on the board and "${there.label || there.why}" in its doc. Only if those are the same choice, quote the doc's with --doc-choice`,
    );
  if (!isHeading(page.blocks[one.at])) refuse("its doc has no heading for the question, so take it out by hand");
  const starts = pieceLines(page),
    level = levelOf(page.blocks[one.at]),
    last = one.options.at(-1).at,
    found = page.blocks.findIndex((block, i) => i > last && isHeading(block) && levelOf(block) <= level),
    next = found < 0 ? page.blocks.length : found,
    // All that goes with it, but for its choices.
    under = page.blocks.filter((_, i) => i > one.at && i < next && !one.options.some((o) => o.at === i)),
    lines = source.split("\n"),
    from = starts[one.at] - 1,
    to = found < 0 ? lines.length : starts[next] - 1,
    first = starts[Math.min(...questions.map(({ at }) => at))] - 1;
  if (!lines[from].replace(/^#+\s*/, "").startsWith(ask.number))
    refuse("the question's place in its doc couldn't be told");
  const more = under.find(
    (block) =>
      (isHeading(block) && !PLAIN_HEADING.test(plain(block.text))) ||
      /^\*\*[^*]+\?\*\*|^\*\*\d+[.)]/.test(block.text ?? ""),
  );
  if (more)
    refuse(
      `its doc has a part of its own under that question, "${plain(more.text).slice(0, 80)}", which would go with it. Give it a place of its own first`,
    );
  lines.splice(from, to - from);
  lines.splice(first, 0, told, "");
  const left = questions.filter((q) => q !== one),
    at = lines.findIndex((line) => /^Verdict:/.test(line)),
    was = at < 0 ? null : lines[at],
    waits = left.filter((q) => !q.live).map((q) => q.id ?? q.title),
    needs = /needs you:\s*(.*)$/i.exec(was ?? "")?.[1] ?? "";
  // Only numbers, or how many.
  if (
    verdict === undefined &&
    /[^\s,.]/.test(needs.replace(/\b(?:questions?|and|one|two|three|four|five|six|\d+)\b/gi, ""))
  )
    refuse(`its verdict may need something else too, "${needs}", so give the new one with --verdict`);
  if (at >= 0)
    lines[at] = verdict
      ? `Verdict: ${verdict.replace(/^Verdict:\s*/, "")}`
      : waits.length
        ? `Verdict: needs you: question${waits.length > 1 ? "s" : ""} ${waits.join(", ")}`
        : "Verdict: good, nothing for you: with HQ";
  const now = `${lines.join("\n").trimEnd()}\n`,
    asks = questionsIn(pageOf(now)).map(({ key }) => key);
  // Whatever the doc looks like, the others have to stand as they did.
  if (asks.join() !== left.map(({ key }) => key).join())
    refuse("taking it out would change another question of its doc");
  return {
    text: now.replaceAll("\n", nl),
    was,
    left: waits,
    words: there.label || there.why,
    cut: under.map((block) => plain(block.text || block.alt || block.kind)),
  };
}

const SAVE = {
  replace(file, text) {
    fs.writeFileSync(`${file}.new`, text);
    replaceFile(`${file}.new`, file);
  },
};
// Writes each { file, was, now } in turn. When one fails, those before it go back, and it throws. A file that was changed meanwhile isn't
// written over, either way.
export function writeAll(steps, { replace } = SAVE) {
  const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""),
    done = [];
  try {
    for (const step of steps) {
      if (read(step.file) !== step.was)
        refuse(`${path.basename(step.file)} was changed just now, so look at it and try again`);
      done.push(step);
      replace(step.file, step.now);
    }
  } catch (error) {
    const stuck = [];
    for (const { file, was, now } of done.reverse()) {
      try {
        const is = read(file);
        if (is === was) continue;
        if (is !== now) throw new Error("changed");
        replace(file, was);
      } catch {
        stuck.push(file);
      }
    }
    if (stuck.length) error.stuck = stuck;
    throw error;
  }
}

// How much of the chat is read. HQ's own writes about 50 MB an hour at its busiest.
const CHAT = 128 * 1024 * 1024;
// What Tommy typed after HQ first wrote the question. `chats` are the lines of each HQ's, this one's first. Numbers start over, so an earlier HQ's only
// counts where it asked this same question, in the board's words.
export function typedSince(chats, { number, text }) {
  const asks = new RegExp(`\\*\\*${number}\\.|## ${number}\\. |board-line\\.sh\\\\?"? ${number} `),
    letters = (words) =>
      words
        .toLowerCase()
        .replace(/\\[nt]/g, "")
        .replace(/[^\p{L}\p{N}]/gu, ""),
    its = letters(text),
    found = chats.flatMap((lines, i) => {
      // Only what HQ wrote, since reading the board or the doc again prints it too.
      const all = lines.filter(
          (line) => line.includes('"type":"assistant"') && asks.test(line) && /"timestamp":"/.test(line),
        ),
        first = all.find((line) => letters(line).includes(its)) ?? (i ? null : all[0]);
      return first ? [{ lines, asked: Date.parse(/"timestamp":"([^"]+)"/.exec(first)[1]) }] : [];
    });
  // Nobody knows when it was asked, as in a chat that's read only from its end, so only what names it can be of it.
  if (!found.length) return typedIn(chats[0] ?? []).filter(({ said }) => names(said, number));
  const from = Math.min(...found.map(({ asked }) => asked));
  return [...new Set([...found.map(({ lines }) => lines), ...chats.slice(0, 1)])]
    .flatMap((lines) => typedIn(lines))
    .filter(({ at }) => at > from)
    .sort((a, b) => a.at - b.at);
}

const isCopy = (logged, { at, said }, number) =>
  Math.abs((logged.typedAt ?? logged.at) - at) < 2 * 60_000 &&
  (!logged.pick || namedIn(said).some((one) => one.number === number && one.letter === logged.pick)) &&
  flat(said).includes(flat(logged.note ?? "")) &&
  Boolean(logged.pick || logged.note);
export function settle(
  { tag, says, words, means, "doc-choice": docChoice, read, verdict },
  { home, session, now = Date.now(), log, markDone, save = SAVE },
) {
  const [, number, upper] =
      /^(\d{1,4})([a-z])$/i.exec(tag ?? "") ?? refuse("give the number with its letter, like 86a"),
    letter = upper.toLowerCase(),
    told = flat(says ?? ""),
    hq = path.join(home, ".local/state/hq"),
    boardFile = path.join(hq, "board.md"),
    settledFile = path.join(hq, "notes/settled.md"),
    board = fs.readFileSync(boardFile, "utf8"),
    open = questionsOn(board, home.replaceAll("\\", "/")),
    asks = open.filter((one) => one.number === number),
    [onBoard] = asks;
  if (told.split(" ").length < 4) refuse("say what was decided in a whole sentence");
  if (asks.length !== 1)
    refuse(
      asks.length
        ? `${number} is on the board twice`
        : `${number} isn't open on the board. Those are ${open.map((one) => one.number).join(", ") || "none"}`,
    );
  if (!onBoard.options.some((one) => one.letter === letter))
    refuse(`${number} has no choice ${letter} the Inbox can read`);
  const docFile = onBoard.doc && path.resolve(onBoard.doc) !== path.resolve(boardFile) ? onBoard.doc : null,
    docWas =
      docFile &&
      (fs.existsSync(docFile) ? fs.readFileSync(docFile, "utf8") : refuse(`its doc isn't there: ${docFile}`)),
    inDoc = docFile && askedIn(docWas, number).one,
    ask = { ...onBoard, alone: Boolean(onBoard.alone || (inDoc ? inDoc.alone : ALONE.test(docWas || ""))) };
  const idsFile = path.join(hq, "session-ids"),
    earlier = (fs.existsSync(idsFile) ? fs.readFileSync(idsFile, "utf8") : "")
      .split(/\s+/)
      .filter((id) => /^[\w-]+$/.test(id) && id !== session),
    typed = typedSince(
      [
        ...chatsOf(home, session).map((file) => transcriptTail(file, CHAT)),
        // The one before this is read as far back, since it may have asked long before it ended.
        ...earlier.flatMap((id, i) =>
          chatsOf(home, id).map((file) => transcriptTail(file, i === earlier.length - 1 ? CHAT : undefined)),
        ),
      ],
      ask,
    ),
    logDir = path.join(home, ".local/state/activity"),
    days = fs.existsSync(logDir)
      ? fs
          .readdirSync(logDir)
          .filter((name) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(name))
          .sort()
          .slice(-3)
      : [],
    sent = answersIn(days.map((name) => fs.readFileSync(path.join(logDir, name), "utf8")))
      .filter((one) => one.id === number && (ask.doc ? one.doc === ask.doc : sameQuestion(one.title, ask.text)))
      // One that HQ marked with this pick is this command's own, from a time it failed halfway.
      .filter((one) => !(one.marked && one.pick === letter))
      // What they typed here is in the log as well, a moment later.
      .filter((one) => !(one.typed && typed.some((its) => isCopy(one, its, number))))
      .map((one) => ({
        at: one.typedAt ?? one.at, // It can be written down a while after.
        pick: one.pick,
        note: one.note,
        isOurs: Boolean(one.marked || one.typed || one.back),
        isBack: Boolean(one.back && !one.typed), // Sent back, so it's open again.
      })),
    proof = proved({ ask, letter, words, means, read }, { open, typed, sent }),
    day = new Date(now).toLocaleDateString("en-US", { month: "long", day: "numeric" }),
    short = new Date(now).toLocaleDateString("en-US", { month: "numeric", day: "numeric" }),
    gone = changed(board, number, { gone: true }, now),
    doc =
      inDoc &&
      docWithout(docWas, { ask, letter, docChoice, told: `**Settled ${day} (${number}${letter}):** ${told}`, verdict }),
    settledWas = fs.existsSync(settledFile) ? fs.readFileSync(settledFile, "utf8") : "",
    line = `- ${number}${letter} (${short} ${clock(proof.at)}, ${proof.where}, "${proof.said.length > 300 ? `${proof.said.slice(0, 300)}…` : proof.said}"): ${told}\n`;
  // Nothing takes a line of the log back, and it stays true whatever fails after it: they gave that answer.
  log({ tag: `${number}${letter}`, doc: inDoc ? docFile : null, note: proof.loose ? proof.said : "" });
  fs.mkdirSync(path.dirname(settledFile), { recursive: true });
  writeAll(
    [
      ...(doc ? [{ file: docFile, was: docWas, now: doc.text }] : []),
      {
        file: settledFile,
        was: settledWas,
        now: `${settledWas}${settledWas && !settledWas.endsWith("\n") ? "\n" : ""}${line}`,
      },
      { file: boardFile, was: board, now: gone.board },
    ],
    save,
  );
  let notMarked = "";
  if (doc && !doc.left.length)
    try {
      markDone(docFile);
    } catch (error) {
      notMarked = `Docs wasn't told it's done (${plainWhy(error)}). Its new verdict takes it out of the Inbox anyway.`;
    }
  const naming = gone.board
    .split("\n")
    .filter((one) => new RegExp(`(?<![\\w.:/-])${number}(?![\\w:/]|\\.\\d)`).test(one) && one.startsWith("- "));
  return [
    `Settled ${number}${letter}: ${ask.text}`,
    `  ${letter}: ${choiceWords(ask.options, letter)}`,
    ...(doc && alike(doc.words) !== alike(choiceWords(ask.options, letter)) ? [`  in its doc: ${doc.words}`] : []),
    `  they said, ${clock(proof.at)} in ${proof.where}: "${proof.said}"`,
    doc
      ? `  ${docFile}: the question is out${doc.was ? `, and the verdict was "${doc.was}"` : ""}`
      : docFile
        ? `  ${docFile} doesn't ask ${number} in a way the Inbox reads, so it was left as it is.`
        : "  The board names no doc for it, so none was changed.",
    ...(doc?.cut.length
      ? [`  Went with it from the doc: ${doc.cut.map((one) => `"${one.slice(0, 160)}"`).join(", ")}`]
      : []),
    ...(proof.after.length
      ? [
          `  They typed since: ${proof.after
            .slice(0, 5)
            .map((one) => `"${one.slice(0, 160)}"`)
            .join(", ")}${proof.after.length > 5 ? `, and ${proof.after.length - 5} more` : ""}`,
        ]
      : []),
    ...(doc?.left.length ? [`  Still asked there: ${doc.left.join(", ")}`] : []),
    ...(notMarked ? [`  ${notMarked}`] : []),
    ...naming.map((one) => `  The board still names ${number}: ${one.slice(0, 160)}`),
  ].join("\n");
}

async function main(args) {
  let asked;
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: Object.fromEntries(
        ["words", "means", "doc-choice", "read", "verdict"].map((name) => [
          name,
          { type: "string", ...(name === "read" ? { multiple: true } : {}) },
        ]),
      ),
    });
    if (positionals.length !== 2 || values.words === undefined) throw new Error("incomplete");
    asked = { tag: positionals[0], says: positionals[1], ...values };
  } catch {
    console.error(
      'usage: settle.sh 86a "<what was decided>" --words "<their words, or - for stdin>" [--means "<the choice on the board>"] [--doc-choice "<the same in the doc>"] [--read "<a later message>"]... [--verdict "<the doc\'s>"]',
    );
    return 64;
  }
  const home = process.env.HOME && process.platform !== "win32" ? process.env.HOME : os.homedir(),
    board = path.join(home, ".local/state/hq/board.md"),
    activity = fileURLToPath(new URL("../../../../bin/activity.mjs", import.meta.url));
  let letGo = null;
  try {
    if (asked.words === "-") asked.words = fs.readFileSync(0, "utf8");
    for (let tries = 0; !(letGo = hold(`${board}.lock`)); tries++) {
      if (tries === 100) refuse("another command has held the board for five seconds");
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const session = fs.readFileSync(path.join(home, ".local/state/hq/session-id"), "utf8").trim();
    console.log(
      settle(asked, {
        home,
        session,
        log: ({ tag, doc, note }) => {
          try {
            execFileSync(
              process.execPath,
              [activity, "answer", tag, ...(doc ? ["--doc", doc] : []), ...(note ? [`--note=${note}`] : [])],
              {
                encoding: "utf8",
                stdio: ["ignore", "pipe", "pipe"],
              },
            );
          } catch (error) {
            refuse(`the activity log didn't take it: ${(error.stderr || error.message).trim().split("\n")[0]}`);
          }
        },
        markDone: (doc) =>
          execFileSync("herdr-app", ["do", `tc-docs.mark-done=${doc}`], { stdio: "ignore", timeout: 10_000 }),
      }),
    );
    return 0;
  } catch (error) {
    console.error(`Nothing was settled: ${error instanceof Refused ? error.message : plainWhy(error)}`);
    if (error.stuck) console.error(`These couldn't be put back, so look at each: ${error.stuck.join(", ")}`);
    return 1;
  } finally {
    letGo?.();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  process.exitCode = await main(process.argv.slice(2));
