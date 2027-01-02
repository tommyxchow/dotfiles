// Activity by the month (activity-calendar.js): how much shipped each day and its one big thing, on the green of Home's commit squares. A press goes to the day.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, readTextFile } from "herdr";
import {
  ACTIVITY_DIR,
  asksOf,
  dayIn as dayOfFile,
  dayOf,
  entriesInSteps,
  linesIn,
  summariesOf,
} from "./shared/activity.js";
import { ENDED_MS } from "./shared/activity-view.js";
import { CardParts } from "./shared/hover-card.js";
import { figures } from "./shared/figures.js";
import { count, longDay } from "./shared/format.js";
import { textPx, wordLines } from "./shared/lines.js";
import {
  TEXT,
  lookOf,
  mix,
  typeSize,
  textStyle,
  SMALL_TALL,
  WORDS_TALL,
  stepsBack,
  buttonSide,
  distance,
} from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { pretty } from "./shared/pretty.js";
import { EVERYDAY } from "./shared/lanes.js";
import { askIn, isHere, namesKey, only, projectIn } from "./shared/projects.js";
import { storiesSoon, wordsOn } from "./shared/stories.js";
import { readdir } from "./shared/where.js";
import { stateWords } from "./shared/work-states.js";
import { firstMonday, strengths } from "./home-grid.js";
import { countsOf } from "./activity-week.js";
import { byDay, digestOf, isYoung, monthStart, togetherOf, weeksIn, weeksNow } from "./month-days.js";

const SMALL = typeSize.small;
export const MONTH_MOST = 1720; // Past this a day's few words are one long line.
const IN = distance.next; // From a day's line to its words, at its side as at its top.
const CELL_LEAST = 92,
  CELL_MOST = 176,
  WORDS_AT = 96; // From how wide a day has words, and not only a number.
export const TINTS = [0, 0.08, 0.13, 0.18, 0.24]; // A day's fill, weaker than a commit square's, since words stand on it.
const KEPT = "activity.days"; // What each older day came to, which doesn't change any more.
const KEPT_AS = 4; // Another number has them all worked out again.
const AGAIN_MS = 60_000; // From a file that couldn't be read to the next try.

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? null;
  } catch {
    return null;
  }
};

export class Month {
  constructor(calendar) {
    this.calendar = calendar;
    this.start = null; // Midnight the month starts at, or null for this one.
    this.older = null;
  }
  // Whether it shows the last weeks and no month of the calendar (weeksNow).
  isRecent(now = Date.now()) {
    return this.start === null && isYoung(now);
  }
  // By whole months, as far as this one.
  turn(by) {
    const start = monthStart(this.start ?? Date.now(), by);
    this.start = start >= monthStart(Date.now()) ? null : start;
  }

  // What each day came to: from the log for those it has read, and as it was kept for the older ones.
  daysFrom() {
    const { page } = this.calendar,
      { log } = page;
    return [log.entries, log.summaries, page.told(log), this.older, only()];
  }
  isMade(from = this.daysFrom()) {
    return Boolean(this.came?.from.every((one, i) => one === from[i]));
  }
  days() {
    const { page } = this.calendar,
      { log } = page,
      project = only(),
      from = this.daysFrom();
    if (this.isMade(from)) return this.came.days;
    const days = new Map();
    for (const [day, { all, by }] of Object.entries(this.older?.days ?? {})) {
      const said = project
        ? togetherOf(Object.keys(by).flatMap((one) => (isHere(one, project) ? [by[one]] : [])))
        : all;
      if (said) days.set(day, said);
    }
    const stories = Map.groupBy(page.ours(page.told(log).stories), ({ day }) => day);
    for (const [day, entries] of byDay(page.ours(log.entries)))
      days.set(day, digestOf(entries, stories.get(day), project ? null : page.saysOf(day)));
    // A quiet day can have a recap and nothing the log counts.
    if (!project)
      for (const [day, { recap }] of log.summaries)
        if (recap && !days.has(day) && (!log.since || day >= dayOf(log.since)))
          days.set(day, digestOf([], [], { recap }));
    this.came = { from, days };
    return days;
  }
  // When the newest recap of a day was written, of those the log has read. One of an older day is in today's too (activity.mjs).
  recapAt = (day) => this.calendar.page.log.summaries.get(day)?.recap?.at ?? 0;
  // How far the days before the log's own are to be worked out, which is again once one has a newer recap.
  upTo() {
    const { since, summaries } = this.calendar.page.log;
    if (!since) return null;
    const first = dayOf(since),
      told = [...summaries.keys()].filter((day) => day < first).map(this.recapAt);
    return `${first} ${Math.max(0, ...told)}`;
  }
  // What was kept of the older days, by its day.
  recall() {
    if (!this.older) {
      const kept = read(KEPT);
      this.older = kept?.as === KEPT_AS && kept.days ? kept : { as: KEPT_AS, days: {} };
    }
    return this.older.days;
  }
  // Works out the days before those the log has read, one at a time, since a month of them at once is longer than Herdr lets anything take.
  // It does so again once the log has moved on, since a page left open for days would miss the day that fell out of it.
  fill(cx) {
    const { log } = this.calendar.page,
      first = log.since ? dayOf(log.since) : null,
      upTo = this.upTo();
    this.recall();
    if (this.filled === upTo || Date.now() < this.tryAt || (this.filling && Date.now() - this.filling.at < ENDED_MS))
      return;
    const began = (this.filling = { at: Date.now() });
    cx.spawn(async (cx) => {
      try {
        if (await this.fillTo(first, began, cx)) this.filled = upTo;
      } finally {
        if (this.filled !== upTo) this.tryAt = Date.now() + AGAIN_MS;
        if (this.filling === began) this.filling = null;
      }
    });
  }
  // `alive.at` is when it last got somewhere, so a long one isn't taken for one Herdr ended. True once every file could be read.
  async fillTo(first, alive, cx) {
    if (!first) return true; // The log has read all there is.
    const dir = `${home().replace(/\\/g, "/")}/${ACTIVITY_DIR}`,
      files = (await readdir(dir).catch(() => []))
        .map((file) => (typeof file === "string" ? file : file.name))
        .filter((name) => name.endsWith(".jsonl") && dayOfFile(name))
        .sort(),
      held = new Map(),
      // A file's lines, or null where it couldn't be read. Each is asked for by the days on both its sides.
      linesOf = async (at) => {
        if (!held.has(at)) {
          const text = files[at] ? await readTextFile(`${dir}/${files[at]}`).catch(() => null) : "";
          await cx.sleep(1);
          held.set(at, typeof text === "string" ? linesIn([text]) : null);
        }
        return held.get(at);
      };
    let shown = Date.now(),
      isAll = true;
    for (const [at, file] of files.entries()) {
      const day = dayOfFile(file);
      if (day >= first) break;
      const kept = this.older.days[day];
      if (kept && !(this.recapAt(day) > (kept.read ?? 0))) continue;
      const read = Date.now();
      // A push in the night can be about the day before's work.
      const before = await linesOf(at - 1),
        own = await linesOf(at),
        after = await linesOf(at + 1); // HQ can sum a day up after midnight.
      held.delete(at - 1);
      // Kept as it is, it would be wrong for good, so a later look tries again.
      if (!before || !own || !after) {
        isAll = false;
        continue;
      }
      const lines = [...before, ...own, ...after], // What was asked for one day can be done the next, and is the next one's then.
        steps = entriesInSteps(lines);
      let step;
      // A busy day is a quarter of a second of work, so it's in short steps, as the log's own is.
      do {
        await cx.sleep(1);
        step = steps.next();
      } while (!step.done);
      const { stories: told } = await storiesSoon(
          { entries: step.value, asks: asksOf(lines), projectOf: projectIn, askIn },
          cx,
        ),
        entries = step.value.filter((entry) => dayOf(entry.at) === day),
        stories = told.filter((story) => story.day === day),
        summary = summariesOf([...own, ...after]).get(day),
        all = digestOf(entries, stories, wordsOn(summary, stories, false)),
        named = (project) => (project === EVERYDAY ? "" : (project ?? "")),
        ofEach = Map.groupBy(entries, (entry) => named(projectIn(entry))),
        toldOf = Map.groupBy(stories, ({ project }) => named(project)),
        by = Object.fromEntries(
          [...new Set([...ofEach.keys(), ...toldOf.keys()])].map((name) => [
            name,
            digestOf(ofEach.get(name) ?? [], toldOf.get(name)),
          ]),
        );
      this.older = { as: KEPT_AS, days: { ...this.older.days, [day]: { all, by, read } } };
      localStorage.setItem(KEPT, JSON.stringify(this.older)); // Each as it's done, so a window closed midway keeps the rest.
      alive.at = Date.now();
      if (alive.at - shown > 1000) {
        shown = alive.at;
        cx.notify();
      }
      await cx.sleep(1);
    }
    cx.notify();
    return isAll;
  }
  // How many commits each day has, as Home last counted them, for the days before there was a log too.
  commits() {
    const text = localStorage.getItem("commits"),
      key = `${only()} ${namesKey()}`; // A project can go to another lane too.
    if (!this.counted || this.counted.text !== text || this.counted.key !== key) {
      const project = only(),
        days = new Map();
      for (const [day, repos] of Object.entries(read("commits")?.days ?? {}))
        days.set(
          day,
          Object.entries(repos).reduce((sum, [repo, n]) => (isHere(repo, project) ? sum + n : sum), 0),
        );
      this.counted = { text, key, days };
    }
    return this.counted.days;
  }

  // How green each day of these weeks is, from 0 to 4: by its commits, or by what shipped where nobody counted those.
  shades(weeks, days = this.came?.days ?? new Map()) {
    const by = ({ day, is }) => (is === "ahead" ? 0 : this.cameTo(day, days)),
      strength = strengths(weeks.map((week) => ({ days: week.map((one) => ({ count: by(one) })) })));
    return (one) => strength(by(one));
  }
  cameTo(day, days = this.came?.days ?? new Map()) {
    const commits = this.commits();
    return (commits.size ? commits.get(day) : days.get(day)?.shipped) ?? 0;
  }
  // What its green stands for, in words, for the small month, which has no room for a key.
  greenOf(day) {
    const n = this.cameTo(day),
      isCommits = this.commits().size > 0;
    if (!this.isCounted() || (isCommits && day < dayOf(firstMonday(Date.now())))) return null;
    return isCommits ? count(n, "commit") : `${n} shipped`;
  }
  // Whether each day before today has been counted, so one with no green had little in it.
  isCounted() {
    return this.commits().size > 0 || this.filled === this.upTo();
  }
  // What one day came to, by itself, for a page that shows only that one.
  digest(day) {
    if (this.isMade()) return this.came.days.get(day);
    const { page } = this.calendar,
      on = (one) => dayOf(one.at) === day;
    return digestOf(
      page.ours(page.log.entries).filter(on),
      page.ours(page.told(page.log).stories).filter((story) => story.day === day),
      only() ? null : page.saysOf(day),
    );
  }

  // What the green stands for, since the number on it is what shipped.
  key(t) {
    if (!this.commits().size) return [];
    return [
      h_flex()
        .gap(distance.near)
        .items_center()
        .text_size(SMALL)
        .text_color(t.dim)
        .child(div().mr(distance.near).child("Fewer commits"))
        .children(
          TINTS.map((tint) =>
            div()
              .size(11)
              .rounded(2)
              .bg(mix(t.background, t.finished, tint || 0.03)),
          ),
        )
        .child(div().ml(distance.near).child("More")),
    ];
  }
  draw(t, { narrow, room, height, top }, cx) {
    const now = Date.now(),
      weeks = this.start === null ? weeksNow(now) : weeksIn(this.start, now),
      days = this.calendar.worked(cx, this.came?.days ?? new Map(), this.isMade()),
      commits = this.commits(),
      shade = this.shades(weeks, days),
      // Where each day starts, so the last one ends at the page's edge whatever is left over.
      starts = Array.from({ length: 8 }, (_, i) => Math.round((i * (room - 1)) / 7)),
      from = [...days.keys()].reduce((first, day) => (day < first ? day : first), "9"), // Nobody wrote down what was done before.
      tall =
        narrow || room / 7 < WORDS_AT
          ? Math.max(56, Math.min(CELL_LEAST, (room / 7) * 0.9))
          : Math.max(CELL_LEAST, Math.min(CELL_MOST, Math.floor((height - top - 180) / weeks.length)));
    const over = weeks[0].map(({ at }, i) =>
      div()
        .absolute()
        .left(starts[i] + IN)
        .top(4)
        .text_size(SMALL)
        .line_height(SMALL_TALL)
        .text_color(t.dim)
        .child(longDay(at).slice(0, 3)),
    );
    const rows = weeks.map((week, w) => {
      const cells = week.map((one) => ({
        ...one,
        ...(one.is === "ahead" ? {} : days.get(one.day)),
        commits: one.is === "ahead" ? 0 : (commits.get(one.day) ?? 0),
        strong: shade(one),
        known: one.is !== "ahead" && (one.day >= from || shade(one) > 0),
      }));
      return this.calendar.page.views.row(
        t,
        `month-${week[0].day}`,
        (t) =>
          h_flex()
            .w(room)
            .children(
              cells.map((one, i) =>
                this.cell(t, one, {
                  wide: starts[i + 1] - starts[i],
                  tall,
                  first: i === 0,
                  last: i === 6,
                  head: w === 0,
                  foot: w === weeks.length - 1,
                }),
              ),
            ),
        { look: JSON.stringify([cells, room, tall]), tall },
      );
    });
    return { over, rows };
  }
  cell(theme, one, { wide, tall, first, last, head, foot }) {
    const t = one.out ? stepsBack(theme) : theme, // A day of the month before or after.
      { at, day, number, is, out, shipped = 0, wrong = 0, says = "", commits, strong, known } = one,
      id = `activity-in-${day}`,
      { rule, box } = lookOf(t),
      // The box all the days are in is round where it ends, as any other is.
      round = (el) =>
        el
          .when(head && first, (e) => e.rounded_tl(box))
          .when(head && last, (e) => e.rounded_tr(box))
          .when(foot && first, (e) => e.rounded_bl(box))
          .when(foot && last, (e) => e.rounded_br(box)),
      words = wide >= WORDS_AT,
      room = wide - 2 * IN,
      went = [`${wrong} went wrong`, `${wrong} wrong`].find((one) => textPx(one, SMALL) <= room),
      // A color on the green needs more of the text's own to be read.
      on = (color) => (strong > 0 ? mix(color, t.foreground, 0.3) : color),
      any = shipped + wrong > 0 || Boolean(says),
      many = shipped || commits,
      unit = shipped ? "shipped" : commits === 1 ? "commit" : "commits",
      most = Math.max(1, Math.floor((tall - 40 - (wrong ? 18 : 0)) / 18)),
      lines = words && says ? wordLines(says, TEXT, room, most) : [];
    const face = div()
      .id(id)
      .relative()
      .w(wide + (last ? 1 : 0))
      .h(tall + (foot ? 1 : 0))
      .flex_none()
      .overflow_hidden()
      .border_l(1)
      .border_t(1)
      .when(last, (el) => el.border_r(1))
      .when(foot, (el) => el.border_b(1))
      .border_color(rule)
      .map(round)
      .when(strong > 0, (el) => el.bg(mix(t.background, t.finished, TINTS[strong] * (out ? 0.5 : 1))));
    const el = any
      ? face
          .cursor_pointer()
          .map(lights(t, id, { radius: round, color: `${t.foreground}0d`, press: `${t.foreground}1a` }))
          .on_click(() => this.calendar.page.onPage((cx) => this.calendar.open(at, cx)))
      : face;
    const cell = el.child(
      v_flex()
        .size_full()
        .px(IN)
        .py(distance.next)
        .gap(distance.near)
        .child(
          h_flex()
            .h(20)
            .flex_none()
            .justify_between()
            .items_center()
            .child(
              h_flex()
                .h(20)
                .text_size(TEXT)
                .map((el) =>
                  is === "today"
                    ? el
                        .px(buttonSide.short)
                        .ml(-buttonSide.short)
                        .items_center()
                        .rounded_full()
                        .bg(t.foreground)
                        .text_color(t.background)
                        .map(textStyle.emphasis)
                    : el
                        .items_center()
                        .text_color(known && !out ? t.foreground : t.dim)
                        .when(known, textStyle.emphasis),
                )
                .child(number),
            )
            .when(many > 0 && wide >= 60, (el) =>
              el.child(
                h_flex()
                  .gap(distance.near)
                  .text_size(SMALL)
                  .text_color(on(shipped ? t.finished_words : t.dim))
                  .child(figures(many, SMALL))
                  .when(wide >= 128, (el) => el.child(unit)),
              ),
            ),
        )
        .when(lines.length > 0, (el) =>
          el.child(
            v_flex()
              .text_size(TEXT)
              .line_height(WORDS_TALL)
              .text_color(t.foreground)
              .children(lines.map((line) => div().whitespace_nowrap().child(line))),
          ),
        )
        .when(wrong > 0 && Boolean(went), (el) =>
          el.child(div().flex_1()).child(
            div()
              .text_size(SMALL)
              .line_height(SMALL_TALL)
              .text_color(on(stateWords(t, "wrong")))
              .child(went),
          ),
        ),
    );
    return any ? this.calendar.cards.card(id, t, cell, () => dayCard(t, one)) : cell;
  }
}
// A day's fuller story: the sentence in its square, whole, the next things after it, and its counts.
function dayCard(t, { at, says, things = [], shipped, wrong }) {
  const counts = countsOf({ shipped, wrong });
  return new CardParts({
    top: div().map(textStyle.emphasis).text_color(t.foreground).child(longDay(at)),
    body: [says, ...things].filter(Boolean).map((words, i) =>
      div()
        .text_color(i ? t.muted : t.foreground)
        .child(pretty(words)),
    ),
    foot: counts ? div().text_color(t.dim).child(counts) : null,
  });
}
