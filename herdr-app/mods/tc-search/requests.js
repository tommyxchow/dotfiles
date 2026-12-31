// Everything you asked for, as the search finds it. Home reads a week of the log and works out all it says, which is too much to
// do again for each search. So this reads only the lines about what you asked and what you answered: the newest week first, then all
// the log still has, a file at a time so typing goes on meanwhile. The next search starts with what the last one read.

import { home, readTextFile } from "herdr";
import { ACTIVITY_DIR, Heard, answersOf, asksInSteps, dayIn, linesIn } from "./shared/activity.js";
import { nowOf, standsMark } from "./shared/asked-now.js";
import { together } from "./shared/carry-on.js";
import { openRequest } from "./shared/open-page.js";
import { job } from "./shared/stalls.js";
import { readdir } from "./shared/where.js";
import { Words } from "./shared/words.js";

const NEWEST = 7, // Days, as many as Home starts with. A request that's still open is in there whole, however old it is.
  PIECE_MS = 6; // How long it works before the window gets to draw.
const ABOUT = /"(?:asked|answers)":/;

const made = () => ({
  days: new Map(), // By a day file's name: { long, lines }, for the newest.
  older: { before: null, asks: [] }, // What only the days before `before` have.
  said: null, // The last of { asks, answers }.
});
// All that shows of one or that finds it. New wording leaves its `at` as it was.
const sameIn = ({ number, at, stands, title, said, more, by, project }) =>
  JSON.stringify([number, at, stands, title, said, more, by, project]);
const items = new Map(); // By number, so nothing is made ready for typing twice.
const askedWords = together("asked.words", globalThis.TC_WORDS_CODE, () => new Words());

export class Requests {
  constructor() {
    this.held = together("asked", globalThis.TC_LOG_CODE, made);
    this.words = askedWords; // Every word of them, by `id`.
    this.byId = new Map();
    this.reading = true;
    this.short = false;
    this.heard = new Heard();
  }
  // The newest you asked first.
  items() {
    const { said } = this.held;
    if (!said) return [];
    const now = nowOf(this.heard, said.asks, said.answers);
    if (this.now === now) return this.list;
    this.now = now;
    this.list = now
      .filter(({ stands }) => stands !== "dropped")
      .sort((a, b) => b.asked - a.asked)
      .map((ask) => {
        const had = items.get(ask.number);
        if (had && sameIn(had.ask) === sameIn(ask)) return had;
        const item = itemOf(ask);
        items.set(ask.number, item);
        return item;
      });
    this.byId = new Map(this.list.map((item) => [item.id, item]));
    return this.list;
  }
  // Reads what's new, and says so with `came` each time there's more to find.
  async read(cx, came) {
    const dir = `${home().replace(/\\/g, "/")}/${ACTIVITY_DIR}`,
      { held } = this;
    const files = (
      await readdir(dir).catch((err) => {
        this.short = err?.code !== "ENOENT" && !String(err).includes("ENOENT");
        return [];
      })
    )
      .map((file) => (typeof file === "string" ? file : file.name))
      .filter((name) => name.endsWith(".jsonl") && dayIn(name))
      .sort();
    const newest = files.slice(-NEWEST),
      texts = newest.map((name) => textIn(dir, name)),
      lines = [];
    for (const [i, name] of newest.entries()) {
      const text = await texts[i],
        was = held.days.get(name);
      if (text === null) this.short = true;
      // A day's file only ever grows. One that can't be read just now is as it was.
      if (text != null && was?.long !== text.length) {
        held.days.set(name, { long: text.length, lines: aboutIn(text) });
        await cx.sleep(1);
      }
      lines.push(...(held.days.get(name)?.lines ?? []));
    }
    for (const name of held.days.keys()) if (!newest.includes(name)) held.days.delete(name);
    const asks = await inPieces(asksInSteps(lines), cx),
      answers = answersOf(lines),
      whole = () => {
        const has = new Set(asks.map(({ number }) => number)),
          all = [...asks, ...held.older.asks.filter(({ number }) => !has.has(number))];
        // The very same list while nothing is new, so nothing is worked out again.
        const key = JSON.stringify([all.map(sameIn), answers.length]);
        if (key === held.said?.key) return;
        held.said = { key, asks: all, answers };
        came();
      };
    whole();
    await this.ready(cx, came);
    const before = newest[0] ?? null;
    if (held.older.before === before) {
      this.reading = false;
      came();
      return;
    }
    const old = [];
    let isShort = false;
    for (const name of files.slice(0, -NEWEST)) {
      const text = await textIn(dir, name);
      if (text === null) isShort = true;
      else old.push(...aboutIn(text));
      await cx.sleep(1);
    }
    // With a day it couldn't read just now, the next search reads them again.
    held.older = { before: isShort ? null : before, asks: await inPieces(asksInSteps(old), cx) };
    whole();
    await this.ready(cx, came);
    this.short ||= isShort;
    this.reading = false;
    came();
  }
  // What typing looks in is there before the first letter, but for what's new since the last time.
  async ready(cx, came) {
    const { version } = this.words;
    await inPieces(
      this.words.follow(this.items().map(({ id, title, more, at }) => ({ key: id, title, text: more, at }))),
      cx,
    );
    if (this.words.version !== version) came();
  }
}

const textIn = (dir, name) => readTextFile(`${dir}/${name}`).catch(() => null);
const aboutIn = (text) =>
  job("reading what you asked for", () =>
    linesIn([
      text
        .split("\n")
        .filter((line) => ABOUT.test(line))
        .join("\n"),
    ]),
  );
async function inPieces(steps, cx) {
  for (;;) {
    const said = job("what you asked for", () => {
      const from = Date.now();
      let step;
      do step = steps.next();
      while (!step.done && Date.now() - from < PIECE_MS);
      return step;
    });
    if (said.done) return said.value;
    await cx.sleep(1);
  }
}

const itemOf = (ask) => ({
  id: `ask:${ask.number}`,
  kind: "request",
  title: ask.title,
  // Your own words, then what came back, both to find it by and to show the words that did.
  more: [ask.said, ask.more].filter(Boolean).join(" ").replace(/\s+/g, " "),
  ask,
  mark: (t) => standsMark(t, ask.stands),
  at: ask.asked,
  go: () => openRequest(ask.number, ask.asked),
});
