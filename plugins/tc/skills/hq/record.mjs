#!/usr/bin/env node
// HQ's one command for what the person decided, and for one line of the board. Either prints a line, and never the rest of a file.
//
//   record.mjs answer <446a>... [--note "<their own words>" | --note -]
//       Takes the question's line off the board, puts the answer in notes/settled.md beside it and under its heading in the doc that line names, and
//       marks it in the activity log, which has a request on Home that names it go on. A doc only gets that line, and a verdict that asked for
//       nothing else turns to good: the section stays for whoever wrote it to trim. A number with no letter takes a note: the answer where the question has
//       no choices, and where it has some the question is sent back and stays open. A second answer takes the first one's place. `--note -` reads
//       the words from stdin, which spares them the shell's quoting.
//   record.mjs replace | add | drop <worker> ["<its line>" | -]
//       One worker's line under "## Workers". A line that opens with "- " can name the worker that took over.
//   record.mjs finish
//       Finishes what a cut left, as hq-wait.sh does each time it starts, and says nothing when there's nothing.
//
// It records what HQ gives it and never decides. An answer is written down whole first (events.mjs), and each step after that finds its own work
// done, so running it again never loses or doubles one.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { followToday, isTrial, logOnce, questionsNow, requestsOn, toLog, typed } from "../../../../bin/activity.mjs";
import { bareOn, linesAsking } from "../../../../herdr-app/mods/tc-side/asks.js";
import { sameQuestion } from "../../../../herdr-app/shared/answer-text.js";
import { capital, flat, named } from "../../../../herdr-app/shared/decision.js";
import { dayOf } from "../../../../herdr-app/shared/activity.js";
import { clock } from "../../../../herdr-app/shared/format.js";
import { plain } from "../../../../herdr-app/shared/markdown.js";
import { EVENTS, HQ, alsoWrite, eventsNow, follow, inTurn, swap, writeDown } from "./events.mjs";
import { askedIn, asksOther, isUnclear, needsHim, offBoard, onBoard, onList, settle, under } from "./settle.mjs";

const BOARD = path.join(HQ, "board.md"),
  LIST = path.join(HQ, "notes", "settled.md"),
  LONG = 250; // A board line past this many characters is hard to read, as board.md has it.
const at = (file) => file.replace(/^~/, os.homedir()),
  textOf = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null);

// ---- what happens, and what follows from it

// What came of an event is these steps, in this order. Each can run again and finds its work done. It gives what HQ has left there as `left`.
// Another kind of event is one more line here, and a function below that writes it down.
const STEPS = { answer: [log, list, doc, board], back: [log] };

// The ones it takes the place of go first, since the log's last one stands.
function log(event, all) {
  for (const { entry, day } of [event, ...before(event, all)].reverse()) if (entry) logOnce(entry, day);
}
// A newer answer to the same question has the other places, so an older one that was cut off leaves them alone.
const isOver = (event, all) => all.some((one) => one.replaces === event.id);
// Every answer this one takes the place of.
const before = (event, all) => {
  const last = all.find((one) => one.id === event.replaces);
  return last ? [last, ...before(last, all)] : [];
};
const tag = ({ number, pick }) => `${number}${pick ?? ""}`;
const ended = (words) => (/[.!?…]$/.test(words) ? words : `${words}.`);
const inDoc = (words) => words.replace(/\s+/g, " ").replaceAll("<!--", "<!\\--");
// An answer's line in the list and in its doc, each told from every other by all it says. A note is on one line there and whole in the events and
// the log. `when` is as it was written down, since the computer can be in another time zone by the next run.
const linesOf = (event) => {
  const { who, title, says, note, when } = event,
    whose = who && who !== "hq" ? `${who}: ` : "",
    its = [says && inDoc(ended(capital(says))), note && `Own words: "${inDoc(note)}"`].filter(Boolean).join(" ");
  return {
    list: `- **${tag(event)}** (${when}) ${inDoc(whose + ended(title))} ${its}`,
    doc: `**Settled:** ${tag(event)} (${when}). ${its}`,
  };
};
const lineOf = (event, all, where) => ({
  line: linesOf(event)[where],
  was: before(event, all).map((one) => linesOf(one)[where]),
});
function list(event, all) {
  if (!isOver(event, all)) swap(LIST, (text) => onList(text, lineOf(event, all, "list")));
}
function doc(event, all) {
  if (!event.doc || isOver(event, all)) return { left: event.noDoc };
  let now;
  try {
    swap(at(event.doc), (text) => {
      now = text === null ? { text, left: "it's gone" } : settle(text, { ...event, ...lineOf(event, all, "doc") });
      return now.text === text ? null : now.text;
    });
  } catch (err) {
    if (!err.unreadable) throw err;
    now = { text: null, left: `it isn't written in UTF-8, so settle ${event.number} there by hand` };
  }
  const left = [now.left && `${event.doc}: ${now.left}`, event.noDoc].filter(Boolean).join("; ");
  return { isThere: now.text !== null, ...(left && { left }) };
}
function board(event, all) {
  if (isOver(event, all)) return {};
  if (event.line)
    swap(BOARD, (text) => {
      const { text: now, went } = (text && offBoard(text, event)) ?? { text: null, went: [] };
      // Ones set in under it since are written down before they go.
      if (went.some((one) => !event.with.includes(one)))
        alsoWrite(event, { with: [...new Set([...event.with, ...went])] });
      return now;
    });
  const { number, with: its = [] } = event,
    left = [
      its.length && `these words were under its line: "${its.map((one) => one.trim()).join(" ")}"`,
      linesAsking(textOf(BOARD) ?? "").some((one) => one.number === number) &&
        `the board has another question numbered ${number}, which stays`,
    ].filter(Boolean);
  return left.length ? { left: left.join("; ") } : {};
}

// ---- an answer

class Refused extends Error {}
const TAKES_OVER = 14 * 86_400_000; // A number is another question's after a while.

// A question as the log takes one, wherever it was read.
const asAsk = (ask, more) => ({
  id: ask.id ?? ask.number,
  key: ask.key ?? `board-${ask.number}`,
  title: ask.title ?? ask.text,
  who: ask.who ?? "",
  ...(ask.to && { to: ask.to }),
  ...(ask.board && { board: true }),
  path: ask.path ?? null,
  options: ask.options.map((one) => {
    const label = flat(one.label?.text ?? one.label);
    return {
      letter: one.letter,
      label: label || named(one),
      why: label ? flat(one.body?.text ?? one.why) : "",
      recommended: Boolean(one.recommended),
    };
  }),
  ...more,
});

// The question `number` that's open on the board: its line, its doc, and how the board and the doc each ask it, the one HQ is answered by first.
function openOne(number) {
  const lines = linesAsking(textOf(BOARD) ?? "").filter((one) => one.number === number);
  if (lines.length > 1) throw new Refused(`the board has two lines numbered ${number}`);
  const [its] = lines;
  if (!its) return null;
  const found = [],
    asks = [],
    why = [];
  // Choices nobody can read are choices all the same, so words alone don't answer it.
  let hasUnread = bareOn(textOf(BOARD)).includes(number);
  for (const file of its.docs) {
    try {
      const text = textOf(at(file)),
        ask = text === null ? null : askedIn(text, number);
      if (text !== null && !ask && isUnclear(text)) hasUnread = true;
      if (ask) found.push({ file, ask });
      else if (text === null) why.push(`${file} isn't there`);
      // One whose own session has settled it asks nothing any more.
      else if (needsHim(text)) why.push(`${file} has no choices under ${number} that Docs can read`);
    } catch (err) {
      why.push(`${file} can't be read (${err.message})`);
    }
  }
  const own = found[0] && at(found[0].file).replaceAll("\\", "/");
  let shared = [];
  try {
    shared = questionsNow().filter((ask) => ask.id === number && (ask.board || ask.path === own));
  } catch {} // Herdr's own list only says more about it.
  if (its.ask) asks.push(shared.find((ask) => ask.board) ?? { ...its.ask, board: true });
  asks.push(...shared.filter((ask) => !ask.board));
  if (found[0]) asks.push({ ...found[0].ask, path: own });
  return {
    line: its.line,
    with: under(textOf(BOARD), "Needs you", its.line),
    asked: found[0] ? plain(found[0].ask.title) : null,
    hasUnread,
    // What Herdr has of it can be from before a choice was taken away.
    letters: [
      ...new Set([its.ask, found[0]?.ask].flatMap((ask) => ask?.options.map(({ letter }) => letter) ?? [])),
    ].sort(),
    title: flat(its.ask?.text ?? found[0]?.ask.title ?? its.line.replace(/^\W*\d+\W*/, "")),
    who: its.ask?.who ?? "",
    doc: found[0]?.file ?? null,
    noDoc: found[0]
      ? found.length > 1
        ? `${found[1].file} asks ${number} too, so settle it there by hand`
        : undefined
      : why.length
        ? `${why.join(", and ")}, so settle ${number} there by hand`
        : undefined,
    asks: asks.map((ask) => asAsk(ask, { path: ask.path ?? own ?? null })),
  };
}

// Writes the answer down, or finds that it is. Gives the event to follow.
function heard(word, given) {
  const [, number, letter] = /^(\d+)([a-z])?$/i.exec(word) ?? [],
    pick = letter?.toLowerCase() ?? null;
  if (!number) throw new Refused(`"${word}" isn't a question's number and a letter, like 446a`);
  const all = eventsNow(),
    now = Date.now(),
    open = openOne(number),
    // The answer before it: to this very question, or the number's last where the board has no line to say which.
    last = all.findLast(
      (one) =>
        one.event === "answer" &&
        one.number === number &&
        now - Date.parse(one.at) < TAKES_OVER &&
        (!open || sameQuestion(one.title, open.title)),
    );
  if (!open && !last)
    throw new Refused(`no line under Needs you is numbered ${number}, and nothing was answered under it lately`);
  const its = open ?? last,
    // By the question as the board has it, or as the doc does where only that has the letter.
    asks = its.asks.toSorted((a, b) => Number(has(b, pick)) - Number(has(a, pick))),
    { letters } = its;
  if (pick && !letters.includes(pick))
    throw new Refused(
      letters.length
        ? `${number} has no choice ${pick}, only ${letters.join(", ")}`
        : its.hasUnread
          ? `the choices of ${number} can't be read, so write them on its line as "a (pick) this, why / b that" first`
          : `${number} has no choices to read, so give it with --note`,
    );
  if (!pick && !given) throw new Refused(`${number} needs a letter, or the words of the answer in --note`);
  const isBack = !pick && (letters.length > 0 || its.hasUnread);
  if (isBack && !open) throw new Refused(`${tag(last)} is settled already, so give ${number} the letter it changes to`);
  // The same answer once more, as after a cut, or while a file it goes in can't be written. A line that's back on the board asks anew.
  const isIt = (one) => one.pick === pick && (!given || one.note === given),
    isAsked = (one) => sameQuestion(one.title, its.title) && !(open && one.said.board),
    left = all.findLast(
      (one) => one.number === number && !one.isDone && !isOver(one, all) && isIt(one) && isAsked(one),
    );
  if (left) return left;
  if (!open && isIt(last)) return last;
  const text = !open && last.doc ? textOf(at(last.doc)) : null;
  if (text && asksOther(text, number, last.asked))
    throw new Refused(`${last.doc} asks another question numbered ${number} now, and the board has no line for it`);
  const asked = asks[0] ?? {
      id: number,
      key: `board-${number}`,
      title: its.title,
      who: its.who,
      board: true,
      path: null,
      options: [],
    },
    isBehind = all.some((one) => one.number === number && one.entry && !one.said.log),
    { entry, note } = toLog([asked, ...asks.slice(1)], { pick, note: given, isBehind }, now),
    day = new Date(now),
    // One that's settled in its doc and back on the board changes there too.
    { doc: file, noDoc, asked: title } = its.doc || !last ? its : last,
    isElsewhere = its.doc && last?.doc && last.doc !== its.doc,
    option = asked.options.find((one) => one.letter === pick);
  return writeDown(
    {
      event: isBack ? "back" : "answer",
      number,
      pick,
      note,
      title: its.title,
      who: its.who,
      says: option ? saysOf(option, its.line) : "",
      when: `${day.getMonth() + 1}/${day.getDate()}, ${clock(day)}`,
      // Never an earlier day than the answer before it, as after a flight west, since the log is read day by day.
      day: [dayOf(now), last?.day ?? ""].sort()[1],
      line: open?.line ?? null,
      with: open?.with ?? [],
      letters,
      asked: title,
      doc: file,
      noDoc: isElsewhere ? `${last.doc} still has ${tag(last)}` : noDoc,
      asks: its.asks,
      entry,
      ...(!isBack && last && { replaces: last.id }),
    },
    now,
  );
}
const has = (ask, pick) => ask.options.some((one) => one.letter === pick);
// The choice in its own words. The Inbox's reader starts the reason with a capital, which the line may not.
function saysOf({ label, why }, line) {
  const small = why.charAt(0).toLowerCase() + why.slice(1);
  if (!why) return label;
  return line && flat(line).includes(small) ? `${label}, ${small}` : `${ended(label)} ${why}`;
}

// ---- what HQ reads

const sum = (parts) => parts.filter(Boolean).join(" ");
function report(event, all, said) {
  const { number, who, doc: file, says, title } = event,
    whose = who && who !== "hq" ? who : null,
    later = Object.entries(said).filter(([, one]) => one.later),
    left = Object.values(said).flatMap((one) => one.left ?? []),
    late = later.map(
      ([step, one]) => `the ${step} isn't written yet (${one.later}), and the next run or wait tries again`,
    );
  if (event.event === "back")
    return sum([
      `${number} stays open: sent back with a note, no pick.`,
      `The note is in the log.`,
      `Left: ${[`give ${whose ?? "its doc"} the note and keep the line until it asks again`, ...late].join("; ")}.`,
    ]);
  const [last] = before(event, all),
    places = [
      !said.board.later && "off the board",
      !said.list.later && "in settled.md",
      said.doc.isThere && `in ${file}`,
    ].filter(Boolean),
    requests = requestsOn(number).map(
      (one) => `Request ${one.number} on Home ${one.waits ? "still waits on more" : "goes on"}.`,
    );
  return sum([
    `Recorded ${tag(event)}${last ? ` in place of ${tag(last)}` : ""}, "${title}": ${says || event.note}.`.replace(
      /([.!?…])\.$/,
      "$1",
    ),
    places.length && `It's ${places.join(", ").replace(/, ([^,]*)$/, " and $1")}.`,
    ...requests,
    `Left: ${[...left, ...late, whose && `tell ${whose} unless it has the answer`].filter(Boolean).join("; ") || "nothing"}.`,
  ]);
}
const run = (event) => {
  const all = eventsNow(),
    said = follow(event, all, STEPS);
  return isOver(event, all) ? [] : [report(event, all, said)];
};
const finish = () =>
  eventsNow()
    .filter((one) => !one.isDone)
    .flatMap(run);

// ---- the command

const wordsFrom = (words, what) =>
  (words === "-" ? fs.readFileSync(0, "utf8") : typed(words, what)).replaceAll("\r\n", "\n").trim();
function main(argv) {
  const [part, ...rest] = argv;
  if (isTrial()) return; // A private window has the real home folder.
  if (part === "finish") {
    if (fs.existsSync(EVENTS)) inTurn(() => finish().forEach((line) => console.log(line)));
  } else if (part === "answer") {
    const n = rest.indexOf("--note"),
      words = n < 0 ? rest : rest.toSpliced(n, 2),
      note = n < 0 ? "" : wordsFrom(rest[n + 1] ?? "", "--note");
    if (!words.length) throw new Refused("which answer? like 446a");
    if (n >= 0 && !note) throw new Refused("the note has no words");
    if (note && words.length > 1) throw new Refused("a note goes with one answer, so give each its own run");
    inTurn(() => {
      const cut = finish();
      for (const word of words)
        try {
          const event = heard(word, note);
          cut.push(...run(event));
        } catch (err) {
          if (!(err instanceof Refused)) throw err;
          process.exitCode = 1;
          cut.push(`Nothing changed for ${word}: ${err.message}.`);
        }
      new Set(cut).forEach((line) => console.log(line)); // One that a cut left is finished first, and may be this one.
    });
  } else if (["replace", "add", "drop"].includes(part) && rest.length === (part === "drop" ? 1 : 2)) {
    const [name, given] = rest,
      words = given && wordsFrom(given, "the line");
    let done;
    inTurn(() =>
      swap(BOARD, (text) => {
        if (text === null) throw new Refused("there is no board");
        done = onBoard(text, part, name, words);
        return done.text;
      }),
    );
    const long =
      done.line?.length > LONG
        ? ` It's ${done.line.length} characters, and a line is easier to read under ${LONG}.`
        : "";
    const went = done.with?.length
      ? ` These words were under it: "${done.with.map((one) => one.trim()).join(" ")}".`
      : "";
    console.log(`${{ replace: "Replaced", add: "Added", drop: "Dropped" }[part]} the line of ${name}.${long}${went}`);
  } else
    throw new Refused("use it as: answer <446a>... [--note <words>], replace|add|drop <worker> [<line>], or finish");
  followToday();
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`record: ${err.message}`);
    process.exitCode = 1;
  }
