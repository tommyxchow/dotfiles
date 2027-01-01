// What the sidebar's Activity section and the Docs page's Activity share: reading the log as it
// grows, and drawing an entry. activity.js holds what the log says, and bin/activity.mjs writes it.

import { createHash } from "crypto";
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { home, readTextFile, run } from "herdr";
import { ACTIVITY_DIR, Heard, REPORTS, dayFile, dayIn, dayOf, kindOf, linesIn, wholeDoc } from "./activity.js";
import { inSlices } from "./stories.js";
import { forChat } from "./for-chat.js";
import { clock, day, dayAt, daysAgo } from "./format.js";
import { harnessIcon } from "./app-icon.js";
import { forget, ready } from "./gist.js";
import { gistLines } from "./gist-view.js";
import { answersStory } from "./decided-view.js";
import { hung, textButton } from "./buttons.js";
import { goToSession, sessionFinder } from "./doc-session.js";
import { called, toldAs } from "./session-name.js";
import { linkTip } from "./link-says.js";
import { codeWords } from "./code-font.js";
import { inDocs } from "./open-page.js";
import { appsIn } from "./harness.js";
import { ICON, TEXT, lookOf, textStyle, FADE } from "./look.js";
import { offersCopy } from "./open-menu.js";
import { isOtherAddress, isWhole, openOrSay, partsOf, pathIn } from "./open-file.js";
import { LANES_FILE, lanesFrom } from "./lanes.js";
import { OUT_GAP, isOut, isWeb, openOut, outArrow, outAtEnd } from "./outward.js";
import { copyButton, withButton } from "./page.js";
import { pretty } from "./pretty.js";
import { NAME_GAP } from "./session-line.js";
import { inRepo, projectIn, withProject } from "./projects.js";
import { tipOn } from "./tip.js";
import { workedOut } from "./worked-out.js";
import { nowOf } from "./asked-now.js";
import { withPastAnimal } from "./who.js";
import { earlier, lendTo, reads, together, trying } from "./carry-on.js";
import { typeInto } from "./type-into.js";
import { job } from "./stalls.js";
import { unlessCut } from "./unless-cut.js";
import { checkFolder, readdir, watchFolder } from "./where.js";

const dir = () => `${home().replace(/\\/g, "/")}/${ACTIVITY_DIR}`;
export const reportPath = (entry) => `${dir()}/${REPORTS}/${entry.report}`;

// With no log yet there's no folder to watch, and its first entry should show within a few seconds.
const RETRY_MS = 5000,
  AGAINS = 3,
  LOAD_MS = 60_000; // Longer than a read of a week's log takes on a busy computer.

// A turn's end or a push writes several lines one after the other, and working out what the log says takes our panels' engine over
// a tenth of a second, so it's read once no more has come for a moment, or after a few seconds of them.
const SETTLED_MS = 600,
  SETTLED_MOST = 3000;

// The days read so far and what they came to, for every page and list that has this copy of the file. Each of those holds it, and
// the file itself doesn't: Herdr keeps a file's code after a reload, and the whole log stayed in memory with it.
const WORKED_MOST = 3;
// One that hasn't got on for this long went with its panel, so another does it.
const GONE_MS = 3000;
// How long working it out goes on before the window gets to draw. A pause lasts a frame or more, so not after every step.
const BUSY_MS = 8,
  LINES_A_PIECE = 10; // Of the log's text, before it looks at the time again.
// With a look at it on screen already nobody waits for the next. It comes at each line an agent adds, and going at that speed it took the
// engine for half a second at a time, which whatever drew meanwhile had to wait for on top.
const CALM = { busy: 3, rest: 12 },
  FAST = { busy: BUSY_MS, rest: 1 },
  CALM_MOST = 2000; // A rest takes long on a full PC, so past this it hurries too.
// Every panel with the same code to read it has the same one, and so has the next copy of each.
let weak = null;
const logHeld = () => {
  const now =
    weak?.deref() ??
    together("log", globalThis.TC_LOG_CODE, () => ({
      read: new Map(), // By path: the lines and either the unfinished text or the finished file's length and digest.
      worked: new Map(), // By how many days: { days, said, kept }, the few asked for last. `kept` is for the next look (worked-out.js).
      under: new Map(), // By how many days: { days, at }, what's being worked out, and when it last got on.
      readers: new Set(), // Whoever reads it, each by a WeakRef: a day none of them asks for is let go.
      tries: 0, // How many looks in a row were started again because they never ended, and when the last one was.
      triedAt: 0,
    }));
  weak = new WeakRef(now);
  return now;
};

// A log nobody has written to is empty. One that's there and can't be read isn't, and whoever asked is told.
const noneYet = async (error) => {
  const at = dir().lastIndexOf("/"),
    beside = await readdir(dir().slice(0, at)).catch(() => []);
  if (beside.some((file) => (typeof file === "string" ? file : file.name) === dir().slice(at + 1))) throw error;
  return [];
};

const textOf = (name) => readTextFile(`${dir()}/${name}`).catch(() => null);
const digest = (text) => createHash("sha256").update(text).digest("hex");
// A request appears again each time it changes state. Pushes repeat their
// commits too. Share strings within a day, never the lines or commits themselves.
function shareWords(line, words) {
  for (const key of Object.keys(line)) {
    const value = line[key];
    if (typeof value !== "string") continue;
    if (words.has(value)) line[key] = words.get(value);
    else words.set(value, value);
  }
  for (const commit of line.commits ?? []) shareWords(commit, words);
}
// A file that's being written can be shut to others for a moment, so its first read has a few more goes, this long after each other.
const GOES_MS = [100, 300, 900];

// The log's lines, read again as it grows.
export class LogReader {
  // `days` is how many of the newest days that have anything are read, and one more, since a push in
  // the night can be about the day before's work.
  constructor(days) {
    this.days = days;
    this.lost = new Set(); // The days whose file couldn't be read when it was last asked for.
    this.held = logHeld();
    this.held.readers.add(new WeakRef(this));
  }

  // With `cx` it rests between pieces, so the window can draw meanwhile.
  async lines(cx) {
    return (await this.byDay(cx)).days.flat();
  }

  // A press knows the date. Leave the shared range, its watcher and its last complete results alone.
  async linesOn(at, cx) {
    const name = dayFile(dayOf(at)),
      before = this.held.read.get(`${dir()}/${name}`),
      text = await textOf(name);
    cx.checkDay?.();
    if (text == null) {
      const files = await readdir(dir()).catch(noneYet);
      if (!files.some((file) => (typeof file === "string" ? file : file.name) === name)) return [];
    }
    return this.linesOf(name, cx, text, before ?? null);
  }

  // The lines of each day, which are the very same list as long as nothing was added to that day, and the oldest day's file, which
  // `days` leaves out, or null. A page can ask for more days while it reads, so how many is settled first.
  async byDay(cx, asked = this.days, checking = false) {
    this.isShort = false;
    const { read, readers } = this.held;
    for (const one of readers) if (!one.deref()) readers.delete(one);
    const most = Math.max(...[...readers].map((one) => one.deref()?.days ?? 0), asked);
    const files = (await readdir(dir()).catch(noneYet))
      .map((file) => (typeof file === "string" ? file : file.name))
      .filter((name) => name.endsWith(".jsonl") && dayIn(name))
      .sort();
    const names = files.slice(-asked - 1),
      before = files.length > asked ? names[0] : null,
      days = [];
    // Side by side, since on a full PC each read waits its turn. After one that never came, a disk that gives nothing holds up only one more.
    cx?.checkDay?.();
    const known = names.map((name) => read.get(`${dir()}/${name}`) ?? null);
    const texts = this.held.tries ? [] : names.map(textOf);
    await Promise.all(texts);
    cx?.checkDay?.();
    let since = Date.now();
    for (const [i, name] of names.entries()) {
      days.push(await this.linesOf(name, cx, texts[i], known[i]));
      if (!cx || i === names.length - 1 || Date.now() - since < BUSY_MS) continue;
      await cx.sleep(1);
      since = Date.now();
    }
    const kept = new Set(files.slice(-most - 1).map((name) => `${dir()}/${name}`));
    for (const path of read.keys()) if (!kept.has(path)) read.delete(path);
    const result = { asked, days, before };
    if (!checking) {
      this.before = before;
      this.lastDays = result;
    }
    return result;
  }

  // When the days asked for start, since `lines` has the one before too. Null when that's all there is.
  from(before = this.before) {
    return before && new Date(`${dayIn(before)}T00:00`).setHours(24);
  }

  // A day's file only ever grows, so each look reads what was added.
  // A whole day of it takes the engine up to half a second as a panel starts, so that's done a piece at a time. Each piece is kept as it's
  // read, and whoever reads the same day meanwhile goes on from there. Nobody gets a list before it has all of the text they saw.
  async linesOf(name, cx, reading = textOf(name), before = this.held.read.get(`${dir()}/${name}`) ?? null) {
    const path = `${dir()}/${name}`,
      { read } = this.held,
      isNew = () => !read.get(path)?.whole;
    let text = await reading;
    cx?.checkDay?.();
    for (const ms of GOES_MS) {
      if (text != null || !cx || !isNew()) break;
      await cx.sleep(ms);
      text = await textOf(name);
      cx.checkDay?.();
    }
    if (text == null) {
      if (cx?.requestedDay === dayIn(name)) throw new Error("Couldn't read the day");
      this.isShort = true;
      this.lost.add(dayIn(name));
      // The other days show without it, and it isn't waited for again.
      if (isNew()) read.set(path, { text: "", lines: [], ...read.get(path), whole: [] });
      return read.get(path).whole;
    }
    this.lost.delete(dayIn(name));
    const now = text.slice(0, text.lastIndexOf("\n") + 1);
    for (let begun = false; ; begun = true) {
      const was = read.get(path);
      if (was?.text?.startsWith(now)) return was.lines; // Another look may already have more.
      // Keeping the original alongside the parsed lines cost 10 MB for eight days.
      // Compare the entire old prefix, so an edit in the middle starts the day over.
      const goesOn =
        was &&
        (was.text != null
          ? now.startsWith(was.text)
          : now.length >= was.length && digest(now.slice(0, was.length)) === was.digest);
      if (goesOn && now.length === was.length) return was.lines;
      // Another found the file replaced meanwhile. Each starting over from its own text would go on for good.
      if (!goesOn && (begun || (was ?? null) !== before)) return this.linesOf(name, cx);
      const grew = goesOn ? was : { text: "", lines: [] };
      job("reading the log", () => {
        const from = Date.now(),
          lines = [...grew.lines],
          words = grew.words ?? new Map();
        let end = grew.length ?? grew.text.length;
        do {
          const start = end;
          for (let i = 0; i < LINES_A_PIECE && end < now.length; i++) end = now.indexOf("\n", end) + 1;
          for (const line of linesIn([now.slice(start, end)])) {
            shareWords(line, words);
            lines.push(line);
          }
        } while (end < now.length && (!cx || Date.now() - from < BUSY_MS));
        // `whole` is the last list that was all of a text, for when the file can't be read.
        read.set(
          path,
          end === now.length
            ? { length: end, digest: digest(now), lines, whole: lines }
            : { text: now.slice(0, end), words, lines, whole: was?.whole },
        );
      });
      if (read.get(path).length === now.length) return read.get(path).lines;
      if (cx) await cx.sleep(1);
    }
  }

  // What the log says, worked out once for all who read as many days of it. In a `hurry` is one with nothing on screen yet.
  async said(cx, hurry = false, range = this.days) {
    const { asked, days, before } = await this.byDay(cx, range),
      { worked, under } = this.held,
      isThese = (one) => one?.days.length === days.length && one.days.every((lines, i) => lines === days[i]),
      known = () => (isThese(worked.get(asked)) ? worked.get(asked).said : null);
    if (known()) return known();
    const run = under.get(asked);
    if (isThese(run)) {
      run.hurry ||= hurry;
      // Never on a promise of the panel that works it out, which can close midway. A clock that was set back counts as gone too.
      const goesOn = () => under.get(asked) === run && Date.now() >= run.at && Date.now() - run.at < GONE_MS;
      while (goesOn()) await cx.sleep(20);
      if (known()) return known();
      if (under.get(asked) !== run) return this.said(cx, hurry, range); // The log has more by now, and another works that out.
    }
    const mine = { days, at: Date.now(), hurry },
      began = Date.now(),
      steps = workedOut(days, { since: this.from(before), more: Boolean(before) }, worked.get(asked)?.kept);
    under.set(asked, mine);
    let kept;
    try {
      for (let isDone = false; !isDone;) {
        const { busy, rest } = mine.hurry || Date.now() - began > CALM_MOST ? FAST : CALM;
        job("what the log says", () => {
          const from = Date.now();
          do ({ done: isDone, value: kept } = steps.next());
          while (!isDone && Date.now() - from < busy);
        });
        if (!isDone) await cx.sleep(rest);
        mine.at = Date.now();
      }
    } catch (error) {
      if (under.get(asked) === mine) under.delete(asked);
      throw error;
    }
    const { said } = kept;
    if (under.get(asked) !== mine) return said; // A newer look is what's kept.
    under.delete(asked);
    worked.delete(asked);
    worked.set(asked, { days, said, kept });
    if (worked.size > WORKED_MOST) worked.delete(worked.keys().next().value);
    return said;
  }
  // Whether what it gave has a day missing that it'll soon try again.
  get goesAgain() {
    return Boolean(this.isShort) && this.agains < AGAINS;
  }

  loads(cx, load) {
    return unlessCut(cx, load(cx), LOAD_MS);
  }
  // Watching starts again before each load, so an entry written during one isn't missed.
  async watch(cx, load) {
    const mine = {};
    const watching = (this.watching = (this.watching ?? 0) + 1), // Started again, the one before stops at its next step.
      old = () => this.watching !== watching;
    this.check?.cancel?.();
    // The board goes at 0, the pipeline at 1. The Inbox reads both the last day and the week.
    const place = this instanceof ActivityLog ? (this.name === "the page" ? 5 : 4) : this.days === 1 ? 2 : 3;
    this.check = checkFolder(
      cx,
      async (cx) => {
        const last = this.lastDays;
        if (old() || !last) return;
        // Activity checks the lane file too, and already compares everything it would publish.
        if (this instanceof ActivityLog) {
          if (!this.began) await this.loads(cx, load);
          return;
        }
        const { days, before } = await this.byDay(cx, this.days, true);
        if (old() || this.lastDays !== last) return;
        const same =
          before === last.before && days.length === last.days.length && days.every((day, i) => day === last.days[i]);
        if (!same) await this.loads(cx, load);
      },
      place,
    );
    this.agains = 0; // Never on and on: an old day's file can be broken for good.
    while (!old()) {
      try {
        let next = watchFolder(dir(), mine);
        next.catch(() => {});
        await this.loads(cx, load);
        for (;;) {
          if (!this.isShort) this.agains = 0;
          // A day that couldn't be read shows as nothing, and its file opening again is no change to the folder.
          const isAgain = this.goesAgain;
          if (isAgain) this.agains++;
          const came = next.then(() => true),
            hasCome = await (isAgain ? Promise.race([came, cx.sleep(RETRY_MS).then(() => false)]) : came);
          if (old()) return;
          const until = Date.now() + SETTLED_MOST;
          for (let more = hasCome; more && Date.now() < until;) {
            next = watchFolder(dir(), mine);
            next.catch(() => {});
            more = await Promise.race([next.then(() => true), cx.sleep(SETTLED_MS).then(() => false)]);
          }
          await this.loads(cx, load);
        }
      } catch {
        await cx.sleep(RETRY_MS);
      }
    }
  }
}

export const ENDED_MS = 8000;
const TRIES_MOST = 5; // Four minutes apart, from then on.
export const SCREENFUL = 120; // Rows, on the tallest screen, with those drawn past its end.
export class ActivityLog extends LogReader {
  // `shows` picks what of the log its view lists first. `makes`, where its view makes something of the log, does that as the log is
  // read, since a draw has no time for it, and `made` is what came of it. `name` says whose that is, for its next copy.
  constructor(days, shows = (entries) => entries, makes = null, name = "") {
    super(days);
    this.told = null;
    this.wanted = null; // What was asked, as the log has it, and what you answered.
    this.answers = null;
    this.shows = shows;
    this.makes = makes;
    this.name = name;
    this.made = null;
    this.entries = [];
    this.pushes = new Map();
    this.asks = [];
    this.decisions = []; // Each once (stories.js), with those sent back, which today.js leaves out.
    this.heard = new Heard();
    this.summaries = new Map();
    this.closes = []; // Each session's closing messages, which say when it was at work.
    this.links = undefined; // What it says of links to GitHub, by their key (links.js), once it's read.
    this.apps = appsIn([]);
    this.own = {}; // This computer's own lists of which project is in which lane.
    this.more = false; // Whether there are days it hasn't read, and midnight the first one it has starts at.
    this.since = undefined;
    this.ready = false;
    // The reader's cache belongs to its code. Even with a different reader, or between reading a new line and
    // making its stories, the last complete list can stay on screen. Never put that list in the new reader's cache.
    const before = earlier("activity lists", this, 60),
      had = globalThis.TC_CARRIES_ON && this.held.worked.get(days),
      last = before.findLast((log) => log.ready && log.name === name && log.picture?.days === days);
    const picture =
      had && (!makes || had.made?.[name]) ? { days, said: had.said, made: had.made?.[name] ?? null } : last?.picture;
    if (picture && (!makes || picture.made))
      trying(() => {
        lendTo(this, { ...picture.said, picture, ready: true, made: picture.made, wanted: picture.said.asks });
        this.hear();
      });
    this.failed = false; // Whether the last look couldn't read it. The next one comes by itself.
  }

  // The next morning can finish the day's work. Group it as the rest of the log was grouped.
  async day(at, cx) {
    const days = await Promise.all([this.linesOn(at, cx), this.linesOn(new Date(at).setHours(24), cx)]);
    cx.checkDay?.();
    const { said } = await inSlices(workedOut(days, { since: at, more: true }), cx),
      made = await this.makes?.({ ...said, main: this.made?.main }, cx);
    await ready(this.shows(said.entries).slice(0, 12), cx);
    return { ...said, made };
  }

  async load(cx, range) {
    const turn = (this.turn = (this.turn ?? 0) + 1), // A later look can be done first.
      asked = range ?? this.days,
      said = await this.said(cx, !this.ready || asked !== this.shownDays, asked), // Not all that's asked for is on screen.
      { entries } = said;
    // One that can't be read, as while a hand edits it, leaves the last ones.
    const own = lanesFrom((await textOf(LANES_FILE)) ?? "{}") ?? this.own;
    cx.checkDay?.();
    if (JSON.stringify(own) !== JSON.stringify(this.own)) {
      this.own = own;
      cx.notify();
    }
    const same = this.shown && this.more === said.more && this.told === said.told && (await this.alike(entries, cx));
    let made;
    if (!same) {
      // The headlines a screen can show are there before its rows are, and the rest follow (gist.js).
      made = await this.makes?.(said, cx);
      await ready(this.shows(entries).slice(0, SCREENFUL), cx);
    }
    cx.checkDay?.();
    if (turn < this.shown) return; // A later load was done first.
    // A watcher can still be reading the old week. Only shrink when the page has given days back.
    if (asked < this.shownDays && asked < this.days) return;
    // A day press can go away mid-read. Only a completed range belongs to the watcher.
    if (range != null) this.days = Math.max(this.days, asked);
    this.shownDays = asked;
    if (same) return;
    const its = this.held.worked.get(asked);
    if (made && this.name && its?.said === said) its.made = { ...its.made, [this.name]: made };
    this.shown = turn;
    this.picture = { days: asked, said, made };
    Object.assign(this, said, { ready: true, made, wanted: said.asks });
    reads(this);
    this.hear();
    cx.notify();
    cx.spawn(async (cx) => {
      const any = await ready(entries, cx);
      if (this.entries === entries) forget(entries);
      if (any) cx.notify();
    });
  }
  // Whether these entries are the ones there are. A week of them takes 28ms to compare, so it's a piece at a time.
  async alike(entries, cx) {
    const mine = this.entries;
    if (entries === mine) return true;
    if (entries.length !== mine.length) return false;
    const isSame = (one, i) => one === mine[i] || JSON.stringify(one) === JSON.stringify(mine[i]);
    for (let i = 0; i < entries.length;) {
      const goesOn = job("comparing the log", () => {
        const from = Date.now();
        while (i < entries.length && Date.now() - from < BUSY_MS) if (!isSame(entries[i], i++)) return false;
        return true;
      });
      if (!goesOn) return false;
      if (i < entries.length) await cx.sleep(1);
    }
    return true;
  }
  // One that was cut off is seen to by `awake`.
  loads(cx, load) {
    return load(cx);
  }
  watch(cx) {
    return super.watch(cx, async (cx) => {
      const began = (this.began = Date.now());
      try {
        await this.load(cx);
        Object.assign(this.held, { tries: 0, triedAt: 0 });
        this.fails(false, cx);
      } catch (error) {
        this.fails(true, cx);
        throw error;
      } finally {
        if (this.began === began) this.began = null;
      }
    });
  }
  fails(failed, cx) {
    if (this.failed === failed) return;
    this.failed = failed;
    cx.notify();
  }
  // `asks`, with what you've answered and what a session is on. A doc can run out of questions, and a session start, with nothing new in the
  // log, so a draw calls this too.
  hear() {
    if (!this.wanted) return;
    this.asks = nowOf(this.heard, this.wanted, this.answers);
  }
  // The few words on a day, or none. What was next and what needed you go with the day itself, however long ago the log was read.
  summaryOf(day, today = dayOf(Date.now()), summaries = this.summaries) {
    const summary = summaries.get(day);
    if (!summary || day === today) return summary;
    const { next, you, ...stays } = summary;
    return stays;
  }
  // Herdr ends a task that takes its engine half a second, as reading the log can on a busy PC. Nothing says so, and that look
  // would be the last one. So a draw calls this, and one that has been under way for too long is started again. All pages take turns at that,
  // and each turn waits twice as long as the one before: those before it can be waiting on a disk that gives nothing, and Herdr lets our panels
  // wait for only so much.
  awake(cx) {
    if (!this.began) return;
    const { held } = this,
      from = Math.max(this.began, held.triedAt),
      ended = Date.now() - from >= ENDED_MS * 2 ** Math.min(held.tries, TRIES_MOST);
    if (ended) Object.assign(held, { tries: held.tries + 1, triedAt: Date.now() });
    // An empty page has nothing else to draw it again.
    if (!this.ready)
      this.checking ??= cx.timer.after(ENDED_MS, (cx) => ((this.checking = null), this.ready || cx.notify()));
    if (!ended) return;
    this.began = null;
    cx.spawn((cx) => this.watch(cx));
  }
}

// ---- an entry

// A request that ended with nothing of its own to go live has no kind of the log's (stories.js).
const saysKind = (kind) => kindOf(kind)?.says ?? "Done";
export const kindColor = (t, kind) => t[kindOf(kind).color];
export const kindIcon = (t, kind) => svg(kindOf(kind).icon).size(ICON).flex_none().text_color(kindColor(t, kind));

// "New since 10:02am", under what came since you last looked and over what you've seen (new-since.js). Its arrow is in the icons'
// column and points at the new ones, in the blue of what's unread.
export const sinceLine = (t, line, { now = Date.now(), size = TEXT, gap = 8 } = {}) =>
  h_flex()
    .id("since-line")
    .flex_none()
    .items_center()
    .gap(gap)
    .child(svg("mods/tc-docs/arrow-up.svg").size(ICON).flex_none().text_color(t.unread))
    .child(
      div()
        .flex_none()
        .text_size(size)
        .text_color(t.muted)
        .child(`New since ${daysAgo(line, now) <= 0 ? clock(line) : dayAt(line, { now })}`),
    )
    .child(div().flex_1().h(1).bg(t.border));

// The harness an entry's session ran in: as the entry's own session says, else a session of that name that runs now,
// else the last one of it in the log, and HQ's dragon where it was HQ. Null for an entry of no known session.
export const appOf = ({ entries, names }, { id, by }, live) => {
  if (!by) return null;
  const its = live.get(by);
  return withPastAnimal(entries.get(id) ?? its?.program ?? names.get(by.toLowerCase()), by, its) || null;
};

// The line that joins the kinds down a day, so it reads as one: a piece from under each icon to the next one, a little off
// both, and none after the `last`. It reaches into the row below, which follows with no gap. The icon stands `top` down from
// the top of what this goes in, `left` from its side.
const JOINT_GAP = 2;
export const joint = (t, { last, top, left = 0 }) =>
  last
    ? []
    : [
        div()
          .absolute()
          .left(left + ICON / 2)
          .w(1)
          .bg(lookOf(t).thread)
          .top(top + ICON + JOINT_GAP)
          .bottom(JOINT_GAP - top),
      ];

// What a link is called, as short as it can be told from the others, and its whole address as the tip.
export function linkName(link) {
  const [, number] = /\/pull\/(\d+)/.exec(link) ?? [],
    [, sha] = /\/commit\/([0-9a-f]{7})/.exec(link) ?? [];
  if (number) return `#${number}`;
  if (sha) return sha;
  if (/\/actions\/runs\//.test(link)) return "CI run";
  if (/^https?:/i.test(link)) return link.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/.*$/, "");
  // "plan" could be anyone's, so a doc of one word has its folder's name too.
  const whole = wholeDoc(link),
    [folder, file] = whole.split("/").slice(-2),
    name = (file ?? folder).replace(/\.md$/i, "");
  return /\.md$/i.test(whole) && folder && file && !/[\s_-]/.test(name) ? `${folder}/${name}` : name;
}
// The file a link is to, without the heading it's to in a doc.
export const fileOf = (link) => pathIn(link).replace(/(\.md)#.*$/i, "$1");
// `other` is for a page that has a way of its own to open a file.
export function follow(link, cx, other = null) {
  const { path, line, section } = partsOf(pathIn(link));
  if (isWeb(link)) openOut(link, cx);
  else if (inDocs(path) && !line) run(`tc-docs.read=${path}${section ? `#${section}` : ""}`);
  else if (other) other();
  else if (isWhole(link)) openOrSay(path, { line, section });
  else cx.write_to_clipboard(link);
}
// `quiet` is for one that's only there for whoever looks for it, beside the one most people want.
export const LINK_PAD = 4;
// `out` is for one that leaves the app.
export function linkTo(t, id, label, tip, onClick, { quiet = false, out = false } = {}) {
  const el = out ? h_flex().gap(OUT_GAP).items_center() : div().truncate();
  return el
    .id(id)
    .min_w(0)
    .py(LINK_PAD)
    .cursor_pointer()
    .when(!quiet, textStyle.label)
    .text_color(quiet ? lookOf(t).faint : t.link)
    .map(tipOn(t, id, tip))
    .hover((s) => s.text_color(t.foreground))
    .active((s) => s.opacity(FADE.pressed))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
      cx.notify();
    })
    .child(out ? div().min_w(0).truncate().text_ellipsis_middle().child(label) : label)
    .children(out ? [outArrow(t)] : []);
}
const LINKS = 4; // A row of them, with the report's. A longer story links the rest from its report.
// Commits and their runs on GitHub are the proof, not the news, so there's one, the commit it all ended on, and the report has the rest.
// What went wrong has no report, and its runs are where to read on, so those are all there.
const isCommit = (link) => /\/commit\//.test(link),
  isRun = (link) => /\/actions\/runs\//.test(link);
const proofOf = ({ kind, links }) => {
  const runs = links.filter(isRun),
    commits = links.filter(isCommit);
  return kind === "wrong" ? (runs.length ? runs : commits).slice(-LINKS) : (commits.length ? commits : runs).slice(-1);
};
// `address` is the session it came from, for as long as that one runs, and `leaving` is done before going there. As { stays, leaves }:
// what opens in Herdr, and what goes out to another program (outward.js).
export function linksOf(t, id, entry, address = null, leaving = (_cx) => {}) {
  const proof = proofOf(entry),
    links = [...entry.links.filter((link) => !isCommit(link) && !isRun(link)).slice(0, LINKS - proof.length), ...proof];
  const inCode = codeWords(),
    drawn = links.map((link, i) =>
      linkTo(
        t,
        `${id}-link-${i}`,
        linkName(link),
        isWeb(link) || isWhole(link) || isOtherAddress(link) ? linkTip(t, link) : `Copy ${link}`,
        (cx) => follow(link, cx),
        { quiet: entry.kind !== "wrong" && proof.includes(link), out: isOut(link) },
      )
        .when(isCommit(link), (el) => el.map(inCode))
        .max_w(160)
        .when(!isOut(link), (el) => el.text_ellipsis_middle()),
    );
  const ways = address
    ? [
        linkTo(t, `${id}-session`, "Session", "Go to session", (cx) => {
          leaving(cx);
          goToSession(address);
        }).flex_none(),
      ]
    : [];
  const reply = replyTo(t, id, entry, leaving);
  if (reply) ways.unshift(reply);
  const those = (out) => drawn.filter((_link, i) => isOut(links[i]) === out);
  return { stays: [...ways, ...those(false)], leaves: those(true) };
}

export function replyTo(t, id, entry, leaving = (_cx) => {}) {
  const to = answers(entry);
  if (!to) return null;
  const reply = `${id}-reply`;
  return hung(
    textButton(
      reply,
      "Reply",
      t,
      (cx) => {
        leaving(cx);
        cx.spawn((cx) => typeInto(to, `${entryForChat(entry)}\n\n`, null, cx)); // What you add starts on a line of its own.
      },
      "mods/tc-docs/message-square.svg",
      true,
    ),
  ).map(tipOn(t, reply, `Quote this in ${called(to.name, to.address)}’s input for you to finish and send`));
}

// The story's lines, each a paragraph of its own.
const paragraphs = (entry) =>
  entry.more
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
// The story as it's drawn: a decision's as its questions and choices, and any other as its gist (gist-view.js).
// `sizes` has the `room` for its words and `past`, what stands over them.
export function story(t, id, entry, gist, sizes) {
  const answers = answersStory(t, entry, sizes);
  if (answers) return [answers];
  // A decision with no question is one you made in your own words, so those stand as they are.
  if (entry.kind === "decided") return paragraphs(entry).map((words) => div().text_color(t.muted).child(pretty(words)));
  return gistLines(t, id, gist, sizes);
}

// What to paste to a session so it knows what you mean and where to read the rest.
export function entryForChat(entry) {
  const d = new Date(entry.at),
    rest = entry.report ? [] : [...paragraphs(entry), ...entry.links];
  return forChat(
    [entry.title, ...rest].join("\n"),
    `${entry.by ? `${toldAs(entry.by)}, ` : ""}${saysKind(entry.kind).toLowerCase()} ${d.getMonth() + 1}/${d.getDate()} at ${clock(entry.at)}${entry.report ? `. Full report: ${reportPath(entry)}` : ""}`,
  );
}
// Who a reply about it goes to: the session it's from, or HQ once that has closed. Null with neither.
const answers = (entry) => {
  const { named } = sessionFinder();
  return (entry.by && named(entry.by)) || named("hq");
};
// A right click on an entry copies it.
export const entryMenu = (entry, leaving = null) => offersCopy("Copy for chat", () => entryForChat(entry), { leaving });

const COPIED_MS = 1500;
export class ChatCopy {
  // An open entry's title with the button that copies it right after its last word, as a doc's title has, so no row
  // is there for the button alone. It takes no height of its own, or the line would grow as the entry opens.
  titled(t, id, entry, text, { width, size }) {
    const click = (cx) => {
      cx.write_to_clipboard(entryForChat(entry));
      this.copied = entry.id;
      cx.spawn(async (cx) => {
        await cx.sleep(COPIED_MS);
        if (this.copied === entry.id) this.copied = null;
        cx.notify();
      });
    };
    return withButton(
      id,
      text,
      [],
      { width, size, fixed: true },
      div()
        .my(-4)
        .child(copyButton(t, id, { done: this.copied === entry.id, click }, "Copy for chat")),
    );
  }
}

// "Shipped 8:36pm by nav-menu", or "Decided 8:36pm for nav-menu", since you decide what a session asked, with the day for one that isn't today's.
const since = (at, now) => (daysAgo(at, now) <= 0 ? clock(at) : `${day(at, { now, spelled: true })} at ${clock(at)}`);
// `app` is its session's harness, whose icon goes before the name, and `runs` whether that's running. One with its line of times
// (took-view.js) has when it shipped at the end of that, and only an earlier day is said here. What kind it is always comes first.
export const credit = (t, entry, now, app = null, runs = false) =>
  h_flex()
    .items_center()
    .child(
      div()
        .flex_none()
        .child(
          `${saysKind(entry.kind)}${!entry.took ? ` ${since(entry.at, now)}` : daysAgo(entry.at, now) > 0 ? ` ${day(entry.at, { now, spelled: true })}` : ""}${entry.by ? ` ${entry.kind === "decided" ? "for" : "by"}\u00a0` : entry.repo ? ` in ${entry.repo}` : ""}`,
        ),
    )
    .children(
      entry.by
        ? [
            ...harnessIcon(t, `credit-${entry.id}`, app, runs).map((el) => el.mr(NAME_GAP)),
            div()
              .min_w(0)
              .truncate()
              .child(withProject(called(entry.by), projectIn(entry), true))
              .map(
                tipOn(t, `credit-name-${entry.id}`, withProject(called(entry.by), projectIn(entry), true), {
                  cut: TEXT,
                }),
              ),
          ]
        : [],
    );
// Whose a row is: the session, or the repo for one no session is known for. `usual` is the project its list leaves out.
export const whose = (entry, usual = null) =>
  entry.by
    ? [called(entry.by), inRepo(entry, false, usual)].filter(Boolean).join(" ")
    : entry.repo && !(usual && projectIn(entry) === usual)
      ? `in ${entry.repo}`
      : "";
// The disclosure stays by the report's words, with Reply first among the actions and the commit at the far end.
const LINKS_GAP = 14;
export function linkRow(report, { stays, leaves }) {
  const links = outAtEnd([report, ...stays].filter(Boolean), leaves, LINKS_GAP);
  return links.length ? [h_flex().w_full().gap_x(LINKS_GAP).flex_wrap().items_center().children(links)] : [];
}
