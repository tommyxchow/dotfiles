// The front page Docs draws of Today and of the days before it, from what bin/today.mjs keeps in the file (shared/today-front.js): the day in a sentence,
// what needs you, its hours as a chart (day-chart.js), and under that the things worth trying, each a card with the number it has on the chart. Then what
// was decided. Who's at work is in the chart's rows. Each kind of thing has one shape, whatever the day had.
//
// It's drawn in place of the doc's own parts, in the same page: its foot, its bar and its keys are the doc's. Finding in the doc, a question, a comment on a
// part of it, and "Read as plain text" in the ⋯ menu bring the parts back (`frontOn` in main.js).

import { h_flex, v_flex } from "gpui-base";
import { div, image, svg } from "gpui-kit";
import { CHART, chartSays, chartTall, dayChart, pin, pinId } from "./day-chart.js";
import { startButton } from "./home-parts.js";
import { drawAnimal } from "./shared/animals.js";
import { hung, solidButton, textButton } from "./shared/buttons.js";
import { Pointed } from "./shared/charts.js";
import { lengthOn } from "./shared/clip-mark.js";
import { hoursIn, liveIn, minutesFrom, placed } from "./shared/day-hours.js";
import { newIn } from "./shared/day-told.js";
import { capital } from "./shared/decision.js";
import { clock, count, duration } from "./shared/format.js";
import { evenLines, textEm, wordLines } from "./shared/lines.js";
import {
  ICON,
  LINE_TALL,
  TEXT,
  isDark,
  lookOf,
  subheadingLine,
  tallAt,
  textStyle,
  titleLine,
  typeSize,
} from "./shared/look.js";
import { stopAround } from "./shared/row-end.js";
import { SEEN, lights, lightsWords, loadedIn } from "./shared/motion.js";
import { boxEdge, cornersOver, pictureBlock, reading, sectioned, titled as titleFace } from "./shared/page.js";
import { pretty } from "./shared/pretty.js";
import { curly } from "./shared/quotes.js";
import { tipOn } from "./shared/tip.js";
import { biggestOf, clearOf } from "./shared/recap.js";
import { isBegun, planned, sizeSays } from "./shared/plan-order.js";
import { whenSays } from "./shared/schedule.js";
import { terminals } from "./shared/one-read.js";
import { called, isHq } from "./shared/session-name.js";
import { nameOf } from "./shared/steps.js";
import { stepLine } from "./shared/steps-view.js";
import { headlineOf } from "./shared/stories.js";
import { nameOf as sessionName } from "./shared/titles.js";
import {
  AWAY,
  STARTS,
  awaySays,
  headlineIn,
  leftOff,
  linesUnder,
  partOfDay,
  seenOf,
  stillAway,
  tomorrowIn,
} from "./shared/today-front.js";

const WIDE = 1040; // As wide as the page gets.
// Where its words are in a page `width` wide, which has `keep` at its right for what floats there.
export function columnOf(width, keep = 0) {
  const pad = width < 700 ? 24 : 40,
    right = Math.max(pad, keep),
    room = Math.min(WIDE, width - pad - right);
  return { left: Math.min(Math.round((width - room) / 2), width - room - right), room };
}
const STACKS = 720, // Narrower than this, what stands side by side goes one under another.
  PART = 48, // Between two parts, and between the two in one row.
  GAP = 24, // Between two cards in a row of three.
  SHAPE = 9 / 16, // Every card's picture.
  NEAR = [1.6, 1.95]; // A picture about that shape fills its card. Any other is shown whole on a ground of its own, since one with its end cut off says less.
const REST_MS = 180_000; // Nobody pressed or scrolled for this long, so nobody is reading and it can change.
const AHEAD = 0.5; // How far past the view a picture is read, as a share of it.
const QUIET = "today.text"; // Whether you read it as plain text.
const CARDS = 5,
  SMALL = 4, // Small things, which take the place a row of cards would leave empty.
  NEEDS = 3,
  ROWS = 6, // Of what was decided,
  NEXT = 3; // and of what comes next where there's no schedule.
const CARD = "front-card"; // What the pointer is on, where that's a card.
const READS = 760; // As wide as a line is read at.
const WHOLE = 8; // Lines the longest title takes in the narrowest card. A recap has all of it, since nobody knows the rest weeks later.

const set = (words) => pretty(curly(words));
export const text = (t, words, px, color = t.foreground) =>
  div().text_size(px).line_height(tallAt(px)).text_color(color).child(set(words));
// The day's own sentence, in lines about as long as each other, so its last is never a word or two. It and the line under it are the only words here in
// the font picked for docs (guide/look.md).
const SERIF_TO = 0.98,
  SERIF_IN = 1; // How far its first letter stands in at a headline's size. A recap takes that back, so it starts where the cards do.
const big = (t, words, px, room) =>
  (px >= typeSize.title ? titleFace(typeSize.title) : sectioned)(div())
    .text_size(px)
    .line_height(titleLine)
    .text_color(t.foreground)
    .children(
      evenLines(curly(words), px, room, (part) => textEm(part) * px * SERIF_TO).map((line) =>
        div().whitespace_nowrap().child(line),
      ),
    );
// As much of one photo of a sheet as can be read on a card `wide` across: from its top left, where a page says what it is. All of a whole page at a fifth of its
// size is a gray pattern.
const READ_AT = 2.5;
export const readable = (part, wide) => {
  if (!part || part[2] <= wide * READ_AT) return part;
  const across = Math.round(wide * READ_AT);
  return [part[0], part[1], across, Math.min(part[3], Math.round(across * SHAPE))];
};
// As much of some words as fits `most` lines of a column `room` wide, so one long title doesn't push the rest of the page away.
const within = (words, px, room, most) => wordLines(words, px, room, most).join(" ");
// One heading for each part, always the same, with the way to the rest of it at its end.
export const heading = (words, t, more = null) =>
  h_flex()
    .items_baseline()
    .justify_between()
    .gap(16)
    .child(
      div()
        .min_w(0)
        .text_size(typeSize.feature)
        .line_height(subheadingLine)
        .map(textStyle.title)
        .text_color(t.foreground)
        .child(set(words)),
    )
    // A link is taller than the heading, and would start the rows under it lower than those of the part beside it.
    .children(more ? [more.my(-6)] : []);
export const beyond = (id, words, t, press) => hung(textButton(id, words, t, press, null, true)).flex_none();
const ROW_PAD = 9, // Above and below each.
  row = (t, first) =>
    h_flex()
      .items_start()
      .gap(GAP)
      .py(ROW_PAD)
      .when(!first, (el) => el.border_t_1().border_color(lookOf(t).over)),
  ARROW_PAST = 4.5; // What the arrow's drawing leaves empty at its right.

// ---- what's true right now

// What else the page says of now, from what the sidebar shares: `needs` are the first things that wait for you, `way` who is at work this minute and on what.
// A request nobody works on isn't under way, and a page of another day has neither. Only the words and steps that are on screen are in it, since the
// sidebar's clocks and drafts change every second. `now` is when it is.
export function liveOn({ front, phase, at }, work, items, waiting, now = Date.now()) {
  if (phase === "past") return {};
  const agents = work?.agents?.filter(({ state }) => state === "working") ?? [],
    plan = front.plan?.items ?? [],
    requests = front.working ?? [],
    all = items ?? [];
  // What HQ's schedule calls it, where it's from there, so it has one name on the page.
  const lines = new Map((front.planned?.lines ?? []).map((line) => [line.id, line]));
  const way = agents.map(({ name, task, says, steps, state, born }) => {
    const ask = requests.find(({ by }) => by === name),
      next = ask?.number && plan.find(({ number }) => number === ask.number);
    return {
      id: name,
      title: (isBegun(lines.get(name), born, at) && lines.get(name).says) || ask?.title || task || says || called(name),
      ...(born && { born }),
      number: ask?.number ?? null,
      ...(ask?.link && { link: ask.link }),
      ...(next && next.says !== ask.title && { next: next.says }),
      steps: steps ?? null,
      state,
    };
  });
  return {
    waiting,
    needs: all
      .slice(0, NEEDS)
      .map(({ id, kind, title, pick, why, from }) => ({ id, kind, title, pick, why, from: from && called(from) })),
    way,
    half: Math.floor(now / 1_800_000), // The Now line moves on by itself.
  };
}
// An agent leads with its name and then what it asks, as in the Inbox, since two can ask the same.
const titleOf = ({ kind, title, from }) => (kind === "agent" && from ? from : title);
const moreOf = ({ kind, title, pick, why, from }) =>
  pick
    ? `Recommended: ${pick}${why ? `. ${headlineOf(why).title}` : ""}`
    : kind === "agent" && from
      ? title
      : from
        ? `From ${from}.`
        : "";

// What a page says over everything, as { title, under, of, link }: HQ's own line, or else its first story, and `of` is that story's id. Each only where it's a
// headline (`headlineIn`), and else it's the day's count. In the morning it's what the night brought.
const sleptSays = ({ night }, phase) =>
  phase === "morning" && night?.shipped
    ? `While you slept, ${night.shipped === 1 ? "one thing" : `${night.shipped} things`} went live`
    : null;
export function headOf(front, phase) {
  const live = front.went.length,
    { night } = front,
    slept = sleptSays(front, phase),
    lead = leadOn(front, phase),
    told = lead && headlineIn(lead.title),
    own = front.says && headlineIn(front.says.title),
    under = (...some) => [...some, slept && `${slept}.`].filter(Boolean),
    story = lead && { title: told.title, under: under(told.rest, lead.says), of: lead.id, link: lead.link };
  if (story && slept && night.stories?.some(({ id }) => id === lead.id)) return story;
  if (own) return { title: own.title, under: under(own.rest, front.says.rest), isOwn: true };
  if (story) return story;
  if (live)
    return {
      title: `${live === 1 ? "One thing" : `${live} things`} went live${phase === "past" ? "" : " today"}`,
      under: under(),
    };
  if (phase === "past") return { title: "A quiet day", under: [] };
  if (slept) return { title: slept, under: [] };
  // What's on its way is listed right under it.
  if (front.under_way) return { title: "Nothing is live yet today", under: [] };
  return { title: phase === "night" ? "A quiet day" : "Nothing yet today", under: [] };
}
// The story that leads: the biggest that can be a headline and has a picture, or else the biggest that can be one. What you asked for, in your words, isn't
// news, so that never does. In the morning it's one of what went live in the night, and what did since comes after it.
function leadOn(front, phase) {
  const first = phase === "morning" ? (front.night?.stories ?? []) : [],
    can = [...first, ...front.stories].filter(({ title, asked }) => !asked && headlineIn(title));
  return can.find(({ picture }) => seenOf(picture)) ?? can[0] ?? null;
}
// The headline of a page whose cards say what happened.
const countOf = (front, phase, live) => ({
  title:
    sleptSays(front, phase) ??
    `${live === 1 ? "One thing" : `${live} things`} went live${phase === "past" ? "" : " today"}`,
  under: [],
  counts: live,
});
// What happened while you were away as its own headline, { title, under }: its first line, or its name where that's too long for one.
function headOfAway({ says, link }) {
  const { title, rest } = headlineOf(says),
    its = headlineIn(title);
  return its
    ? { title: its.title, under: [its.rest, rest].filter(Boolean), link }
    : { title: AWAY, under: [says], link };
}

// The day in one line for another page, { title, name }. When what happened while you were away still leads,
// `first` is the line the edition already read, whole where it has no headline.
const BIGGEST = "The biggest so far"; // Of what went live, so it isn't taken for all the day came to.
export function lineOf({ front }, phase, first) {
  if (!front) return null;
  const head = first ? headOfAway(first) : headOf(front, phase);
  if (first) return { title: head.title === AWAY ? first.says : head.title, name: AWAY };
  return head.isOwn ? { title: head.title, name: null } : head.of ? { title: head.title, name: BIGGEST } : null;
}

// ---- what the page tells

// The things worth trying, and the small ones that take a place a row would leave empty: what HQ wrote, or else the day's own biggest. All cards of a
// page have a picture or none has, so a row is of one kind, and one without goes among the small ones.
function cardsOf(front) {
  const its = front.better?.map((one) => ({ ...one, picture: clearOf(one.picture) })),
    told = biggestOf(
      (front.day?.groups ?? []).map((group) => ({
        ...group,
        lines: group.lines.filter(({ kind }) => kind === "live"),
      })),
      CARDS + SMALL,
    ),
    // Where nobody wrote lines for the page, the sessions' own words are what there is.
    big = (told.length ? told : front.stories.filter(({ title, asked }) => !asked && headlineIn(title))).map((one) => ({
      ...one,
      picture: clearOf(one.picture),
    })),
    all = its ?? big,
    seen = all.filter(({ picture }) => picture),
    cards = (seen.length ? seen : all).slice(0, CARDS),
    known = new Set(cards.flatMap(({ id, title }) => [id, title])),
    small = [...all, ...big].filter(
      (one, i, some) =>
        !known.has(one.title) &&
        !(one.id && known.has(one.id)) &&
        some.findIndex(({ title }) => title === one.title) === i,
    );
  // What HQ wrote is on the page however much it is. The day's own only fill a place.
  const own = small.filter((one) => all === its && all.includes(one));
  return { cards, small: small.slice(0, Math.max(SMALL, own.length)), own };
}
// What you decided, as { asks, says, entry }, without what was decided for you (`made`), which has a part of its own.
function decidedOf({ day }, made = []) {
  const known = new Set(made.flatMap(({ title, says }) => [title, says]));
  return (day?.groups ?? [])
    .flatMap(({ lines }) => lines)
    .filter(({ kind, asked, title }) => kind === "decided" && asked && !known.has(asked) && !known.has(title))
    .toSorted((a, b) => b.at - a.at)
    .map(({ asked, title, id }) => ({ asks: asked, says: title, entry: id }));
}
// What you'd get instead of a pick that was made for you, as "Or B: one year, or C: for ever".
const insteadOf = (over = []) => capital(over.map((says) => `or ${says}`).join(", "));
// What comes after: tomorrow's steps once HQ has written them and it's late, and till then what of today's plan nobody has begun.
export function nextOf({ plan, planned }, phase, body, way) {
  if (phase === "past") return null;
  const tomorrow = phase === "night" ? tomorrowIn(body) : null;
  if (tomorrow?.steps.length || tomorrow?.goal)
    return { name: "Tomorrow", items: tomorrow.steps.length ? tomorrow.steps : [{ says: tomorrow.goal, link: null }] };
  if (planned?.lines.length) return null; // The chart has HQ's schedule.
  const items = (plan?.items ?? []).filter(
    ({ stands, number, says }) =>
      ["next", "planned", "working", "unknown"].includes(stands) &&
      !way.some((one) => (number && one.number === number) || one.title === says),
  );
  return items.length ? { name: "Up next", items: items.slice(0, NEXT) } : null;
}
const AT_WORK = 8, // Rows for what runs now,
  AHEAD_ROWS = 7, // for what comes after it, which is what anybody reads of it,
  LATER_ROWS = 3, // and for what comes after the day. The rest is a press away.
  DAY_ENDS = (24 + STARTS) * 60; // In minutes from its midnight.
// What the plan goes by of the sessions that are up: whether HQ is one, which of those at work it didn't start and so stand `apart` from its places, and
// which that the plan names are `there`, at work or not.
function sessionsOf({ planned: work }, way) {
  const up = terminals().filter(({ address, state = "live" }) => state === "live" && !address.includes("/")),
    hq = up.find(isHq),
    hqs = new Set(up.filter(({ parent }) => hq && parent === hq.address).map(sessionName)),
    isUp = new Set(up.map(sessionName)),
    named = (work?.lines ?? []).flatMap(({ id, waits }) => [id, ...(waits?.job ? [waits.job] : [])]);
  return {
    hasHq: Boolean(hq),
    apart: way.map(({ id }) => id).filter((id) => !hqs.has(id)),
    there: [...new Set(named)].filter((name) => isUp.has(name)),
  };
}
// What comes after the page's day, as rows: what waits on you, then what has a date, by that, then `past`, today's work that won't begin
// before tomorrow, then the rest in HQ's order.
function laterRows({ afterwards = [] }, past, midnight, now) {
  const some = afterwards
      .filter(({ at }) => at === undefined || (at > now && minutesFrom(midnight, at) >= DAY_ENDS))
      .map(({ id, says, at, yours, under, why }) => {
        const row = { id, says, turn: "later", yours, under, why, ...(at && { when: whenSays({ at }, now) }) };
        return { ...row, at, more: moreOn(row) };
      }),
    yours = some.filter((one) => one.yours),
    dated = some.filter(({ at }) => at !== undefined).toSorted((a, b) => a.at - b.at);
  return [...yours, ...dated, ...past, ...some.filter((one) => !yours.includes(one) && !dated.includes(one))];
}
// What's next, under the chart, as { rows, all, more, note }, or null on a page with none. A row is one of plan-order.js, with `more` as the line over the chart
// while the pointer is on it. `all` has every row and `more` of it all says how many `rows` leaves out, which are always the last ones. `size` is how long
// each of what's next takes where that's the same for all, so it's said once and not at the end of every row.
export function planOn(
  { planned: kept, hours },
  phase,
  way,
  { midnight, now, at, hasHq = true, apart = [], there = [] },
) {
  if (phase === "past" || (!kept && !way.length)) return null;
  // Who's at work is always here, also with no schedule. The morning after, the page is still the day before's until today's is written, and nothing in
  // that is ahead any more.
  const isOver = (hours?.began ?? midnight) !== midnight,
    work = kept && !isOver ? kept : { lines: [], took: null },
    isOff = !hasHq && work.lines.some(({ started }) => !started);
  const each = planned(
      { ...work, at, held: work.held || !hasHq },
      way.map(({ id, title, born }) => ({ id, says: title, since: born, isApart: apart.includes(id) })),
      now,
      new Set(there),
    ).map((row) => ({ ...row, more: moreOn(row) })),
    // It would only start once this page's day is over.
    isPast = ({ turn, from }) => turn !== "now" && turn !== "you" && minutesFrom(midnight, from ?? 0) >= DAY_ENDS,
    running = each.filter(({ turn }) => turn === "now"),
    yours = each.filter(({ turn }) => turn === "you"), // Always there.
    ahead = each.filter((row) => row.turn !== "now" && row.turn !== "you" && !isPast(row)),
    later = laterRows(
      kept ?? {},
      each.filter(isPast).map((row) => ({ ...row, turn: "later", size: undefined })),
      midnight,
      now,
    ),
    size = ahead.length > 1 && ahead.every((one) => one.size === ahead[0].size) ? ahead[0].size : undefined,
    first = [
      ...yours,
      ...(running.length > AT_WORK
        ? [...running.slice(0, AT_WORK - 1), alsoRunning(running.slice(AT_WORK - 1))]
        : running),
    ],
    rest = [...ahead.map((one) => (size ? { ...one, size: undefined } : one)), ...later],
    fits = Math.max(1, AHEAD_ROWS - yours.length),
    // What's left out is always the end of the list, so a press only adds under what you've read.
    most = ahead.length > fits ? fits : ahead.length + LATER_ROWS,
    shown = rest.length - most > 1 ? most : rest.length, // A press for one row would take the place of that row.
    all = [...first, ...rest],
    rows = all.slice(0, first.length + shown);
  return rows.length
    ? {
        rows,
        all,
        ...(size && { size }),
        more: rest.length - shown,
        later: shown < ahead.length ? later.length : 0, // None of those is in sight, so the way to them says so.
        note: isOff
          ? "HQ is off, so nothing new starts."
          : work.held
            ? "New work is held back for the usage limit."
            : null,
      }
    : null;
}
const moreSays = ({ more, later }) => `Show ${more - later} more${later ? ` and ${later} for later` : ""}`;
// Those that have no row of their own as one.
const alsoRunning = (left) => ({
  id: "also-running",
  who: null,
  turn: "now",
  says: `And ${left.length} more`,
  isMany: true,
  more: `${left
    .slice(0, 3)
    .map(({ says }) => `“${says}”`)
    .join(", ")}${left.length > 3 ? ` and ${left.length - 3} more` : ""}`,
});
// What a row has no room for.
/** @param {{ turn: string, since?: number, size?: number, when?: string, under?: string, why?: string }} row */
const moreOn = ({ turn, since, size, when, under, why }) =>
  (turn === "now" ? [since && `Began at ${clock(since)}`, size && capital(sizeSays(size))] : [when, under, why])
    .filter(Boolean)
    .map((one) => `${one.replace(/\.$/, "")}.`)
    .join(" ");
const midnightOf = (at) => {
  const day = new Date(at);
  if (day.getHours() < STARTS) day.setDate(day.getDate() - 1);
  return day.setHours(0, 0, 0, 0);
};

export class TodayFront {
  constructor() {
    this.held = null; // What it's drawn from while someone looks: { key, hash, front, phase, body }.
    this.tall = new Map(); // How tall each part was, by its name.
    this.asked = new Set(); // The pictures that were near enough to be read.
    this.order = []; // The parts as they're drawn, each with its pictures.
    this.stopsIn = new Map(); // By a part, what the keyboard can stop at in it.
    this.pointed = new Pointed((cx) => cx.notify());
    this.cols = 1;
    this.found = null; // The number whose card you just went to, which stays lit for a moment.
    this.touched = 0;
    this.live = null;
    this.at = null; // A part of the day it's shown at whatever the hour.
    this.isOpen = false; // Whether the list under the chart shows all that's planned.
    this.linked = null; // The page a link went to a part of, by its key and its title, which has the day.
  }
  // Someone pressed something or scrolled, so they're at it.
  touch() {
    this.touched = Date.now();
  }
  // As you picked, or since a link went to a part of it, for as long as you're on it.
  isText({ key, title }) {
    return localStorage.getItem(QUIET) === "yes" || (this.linked?.key === key && this.linked.title === title);
  }
  linkTo({ key, title }) {
    this.linked = { key, title };
  }
  // Whether that was so of a page you're back at, which it is no longer.
  unlink({ key }) {
    const was = this.linked?.key === key;
    if (was) this.linked = null;
    return was;
  }
  asText(on, cx) {
    this.linked = null;
    if (on) localStorage.setItem(QUIET, "yes");
    else localStorage.removeItem(QUIET);
    cx.notify();
  }
  // What a doc's page is drawn from, or null for one with nothing kept. It stays as it is while someone looks.
  of(doc, isPast, away = "gone") {
    const { held } = this,
      now = Date.now(),
      phase = isPast ? "past" : (this.at ?? partOfDay(now));
    if (held?.key === doc.key && held.hash === doc.hash && held.phase === phase && held.away === away) return held;
    // Another day's page is never held back, since the one that's held is over.
    this.waits = 0;
    // Nor is a recap of any days, which is only another one because you asked for it again.
    const waits = doc.front && !doc.front.range && !this.at && now - this.touched < REST_MS;
    if (held?.key === doc.key && held.title === doc.title && waits) {
      this.waits = newIn(doc.front.day, held.front.day);
      return held;
    }
    if (held?.key !== doc.key) {
      this.tall.clear();
      this.asked.clear();
      this.touched = now;
    }
    this.held = doc.front && {
      key: doc.key,
      hash: doc.hash,
      at: doc.at,
      phase,
      away, // Where what happened while you were away goes (`away` in today-page.js).
      front: doc.front,
      body: doc.body,
      title: doc.title,
    };
    return this.held;
  }
  // Whether it would be drawn otherwise than it is, or hasn't been since it was last out of sight.
  isOld(doc, isPast, away) {
    const was = this.held;
    return (
      !was ||
      (was.key === doc.key && this.of(doc, isPast, away) !== was) ||
      Boolean(was.plan?.waits && Date.now() - this.touched >= REST_MS)
    );
  }
  // You asked for what was held back.
  showNew(cx) {
    this.touched = 0;
    cx.notify();
  }
  // What's ahead on the chart. It's worked out again each half hour, and when something starts or ends, but not under your eyes: only once nobody has
  // pressed or scrolled for a while, or the page was away. `sessions` is `sessionsOf`.
  planOf(held, way, midnight, sessions) {
    const now = this.at ? (held.at ?? Date.now()) : Date.now(),
      half = Math.floor(now / 1_800_000),
      names = JSON.stringify([sessions, way.map(({ id }) => id).toSorted()]),
      was = held.plan;
    if (was?.midnight === midnight) {
      const isSame = was.half === half && was.names === names;
      // One that paused and went on is no news any more, and left waiting it would have the page drawn each second.
      was.waits = !isSame && Boolean(was.its) && Date.now() - this.touched < REST_MS;
      if (isSame || was.waits) return was.its;
    }
    const its = planOn(held.front, held.phase, way, { midnight, now, at: held.at, ...sessions });
    held.plan = { half, names, midnight, its, waits: false };
    return its;
  }
  // It went out of sight, so it's drawn from what's true when it's back.
  leave() {
    this.held = null;
  }

  // The number that's lit, over the chart and on its card: the one the pointer is on in either place, or the one you went to.
  lit(cards) {
    const { at } = this.pointed;
    return cards.find(({ number }) => number && (number === this.found || pinId(number) === at))?.number ?? null;
  }
  // The keyboard's stop on something you can press, with a line around it. Only a recap of any days has them so far.
  stop({ t, front, goes }, id, tip, does, look = {}) {
    if (!front.range) return [];
    const its = this.stopsIn.get(this.drawing) ?? this.stopsIn.set(this.drawing, []).get(this.drawing);
    if (!its.includes(id)) its.push(id);
    return [stopAround(t, { id, tip, does, came: (cx) => this.bring(id, goes, cx), ...look })];
  }
  // Has the page come along to what Tab went to, where that's out of sight: the part it's in, or where that's taller than the view, about as far down in
  // it as it is among its stops.
  bring(id, goes, cx) {
    const i = this.order.findIndex((one) => this.stopsIn.get(one.id)?.includes(id));
    if (i < 0) return;
    const { id: part, guess } = this.order[i],
      its = this.stopsIn.get(part),
      tall = this.tall.get(part) ?? guess,
      top = this.tops()[i],
      isWhole = tall + 2 * PART < this.high,
      cols = part === "cards" ? this.cols : 1,
      // The small things stand in one place of the cards' rows, the last.
      places = its.filter((one) => part !== "cards" || one.startsWith(CARD)).length,
      row = isWhole ? 0 : Math.floor(Math.min(its.indexOf(id), places) / cols),
      rows = isWhole ? 1 : Math.ceil(Math.min(its.length, places + 1) / cols),
      from = top + (tall * row) / rows,
      to = top + (tall * (row + 1)) / rows,
      above = this.y - this.over;
    if (from - GAP < above || to - from + 2 * PART > this.high) goes(from - GAP, cx);
    else if (to + PART > above + this.high) goes(to + PART - this.high, cx);
  }
  // To one of its parts, with some of what's over it still in view.
  toPart(id, goes, cx) {
    goes(this.tops()[this.order.findIndex((one) => one.id === id)] - GAP, cx);
  }
  // From a number over the chart to its card, the same way.
  toCard(number, cards, goes, cx) {
    const i = this.order.findIndex(({ id }) => id === "cards"),
      rows = Math.ceil(cards.length / this.cols),
      tall = this.tall.get("cards") ?? this.order[i].guess,
      row = Math.floor(cards.findIndex((one) => one.number === number) / this.cols);
    goes(this.tops()[i] + (tall / rows) * row - GAP, cx);
    this.found = number;
    cx.notify();
    cx.timer.after(SEEN, (cx) => {
      if (this.found !== number) return;
      this.found = null;
      cx.notify();
    });
  }

  // Where each part starts, by how tall those before it are. One not measured yet counts as about as tall as its kind is.
  tops() {
    let top = 0;
    return this.order.map(({ id, guess, gap }) => {
      top += gap;
      const at = top;
      top += this.tall.get(id) ?? guess;
      return at;
    });
  }
  // Reads the pictures that are near the view, and says whether one is new to it. `y` is how far down the page is.
  near(y, tall) {
    const tops = this.tops();
    if (y !== this.y) this.touch(); // Whatever scrolled it: a wheel, a key or the bar.
    this.y = y;
    this.high = tall;
    let news = false;
    for (const [i, { pictures }] of this.order.entries())
      if (tops[i] < y + tall * (1 + AHEAD))
        for (const src of pictures)
          if (!this.asked.has(src)) {
            this.asked.add(src);
            news = true;
          }
    return news;
  }

  // `on` is the page's own: { width, height, y, zoom, goes, top, dates, picture, copy, arrived, follow, story, inbox, home, activity, decisions, change, openDay,
  // checked, again, decided, cx }, with what's true right now (`liveOn`). A recap of any days has `parts(this, on)`, more of them for after its cards
  // (range-front.js), `corner`, what stands at the end of its first line, `ends(this, on)`, what ends the words under its headline, and `keep`, the margin
  // at its right for the way back to the top.
  draw(t, doc, held, on) {
    const { front, phase } = held,
      { left: from, room } = columnOf(on.width, on.keep),
      isPast = phase === "past",
      { way = [], needs = [] } = on,
      // Worked out once for as long as the page is drawn from the same, since a pointer that moves over it draws it again.
      midnight = this.midnight(held, doc),
      day = held.day?.midnight === midnight ? held.day : (held.day = this.dayOn(held, midnight)),
      { away, cards, small } = day,
      minute = minutesFrom(midnight, this.at ? doc.at : Date.now()),
      // Where the small things take a place a row leaves empty. What HQ wrote of them is else right under the cards.
      tail =
        room >= STACKS &&
        small.length > 0 &&
        [1, 2, 5].includes(cards.length) &&
        cards.some(({ picture }) => picture) &&
        small,
      hours = { ...day.hours, ahead: day.hours.ahead.filter(({ at }) => at > minute) }, // What had its time by now isn't ahead.
      isBack = away.length > 0 && held.away === "leads", // You're just back, so that's what the page opens with.
      told = isBack ? headOfAway(away[0]) : headOf(front, phase),
      // A story that has its card isn't the headline too: then that's how much the day came to.
      head =
        told.of && cards.some((one) => one.id === told.of || one.title === told.title)
          ? countOf(front, phase, liveIn(hours))
          : told,
      // After a stretch away it's all that was decided meanwhile, also before midnight.
      made = isPast ? [] : (on.decided(held.away === "gone" ? undefined : front.away?.from)?.made ?? []),
      decided = decidedOf(front, made),
      next = nextOf(front, phase, held.body, way),
      plan = this.planOf(held, way, midnight, sessionsOf(front, way)),
      reads = isPast ? [] : linesUnder(held.body, "When you have a few minutes"),
      // Somebody at work makes it no day with news yet, so it still says where you left off.
      hasNews =
        liveIn(hours) + hours.wrong.length + hours.ahead.length > 0 ||
        Boolean(plan?.rows.some(({ turn }) => turn !== "now" && turn !== "later")),
      hasChart = hasNews || Boolean(plan),
      isEmpty =
        !hasNews &&
        !day.wrong.length &&
        !cards.length &&
        !made.length &&
        !decided.length &&
        !head.isOwn &&
        !head.of &&
        !isBack,
      welcome =
        isEmpty &&
        !isPast &&
        !front.plan &&
        !front.before &&
        !front.under_way &&
        !front.waits &&
        !on.waiting &&
        !needs.length &&
        !way.length &&
        !next &&
        !plan &&
        !front.here,
      its = { ...on, t, doc, front, phase, room, head, isBack, welcome, way, needs, isEmpty, stacks: room < STACKS },
      // The headline has the first line of what the time away brought, and the line under it the next.
      left = isBack ? away.slice(head.under.length ? 1 : 2) : away;
    const lists = [
      left.length && { id: "away", name: isBack ? "Also while you were away" : this.awayName(front), items: left },
      next && { id: "next", ...next },
      reads.length && { id: "read", name: "When you have a few minutes", items: reads },
    ].filter(Boolean);
    const decidedForYou = made.length > 0 && {
      id: "made",
      guess: 60 + 52 * made.length,
      el: () => this.made(its, made),
    };
    this.order = [
      { id: "head", guess: 160, el: () => this.head(its, isBack ? away[1] : null, day.wrong) },
      welcome && { id: "example", guess: 150, el: () => this.example(its) },
      (needs.length > 0 || on.waiting > 0 || (on.waiting === null && !isPast && front.waits > 0)) && {
        id: "needs",
        guess: 80 * Math.max(1, needs.length),
        el: () => this.needs(its),
      },
      away.length > 0 && decidedForYou, // You weren't there for it, so it comes before how the day went.
      hasChart && { id: "hours", guess: chartTall(hours, plan), el: () => this.hours(its, { ...day, hours }, plan) },
      cards.length > 0 && {
        id: "cards",
        guess: 280 * Math.ceil(cards.length / 3),
        gap: hasChart ? 36 : PART,
        pictures: cards.flatMap(({ picture }) => (picture ? [this.src(t, seenOf(picture, true))] : [])),
        el: () => this.cards(its, cards, tail),
      },
      cards.length > 0 &&
        !tail &&
        day.own.length > 0 && {
          id: "small",
          guess: 30 + 30 * day.own.length,
          gap: 36,
          el: () => this.small(its, day.own, Math.min(room, READS)),
        },
      !away.length && decidedForYou,
      decided.length > 0 && { id: "decided", guess: 60 + 44 * decided.length, el: () => this.decided(its, decided) },
      ...(on.parts?.(this, its) ?? []),
      lists.length > 0 && { id: "lists", guess: 130, el: () => this.lists(its, lists) },
    ]
      .filter(Boolean)
      .map((one, i) => ({ pictures: [], ...one, gap: i ? (one.gap ?? PART) : 0 }));
    this.near(on.y, on.height);
    this.over = on.top;
    this.stopsIn.clear();
    return div()
      .w_full()
      .flex_none()
      .pt(on.top)
      .pl(from)
      .child(
        v_flex()
          .w(room)
          .children(
            this.order.map(({ id, el, gap }) =>
              div()
                .id(`front-row-${id}`)
                .w_full()
                .mt(gap)
                .on_size_change((size) => {
                  this.tall.set(id, size.height / on.zoom);
                })
                .child(this.drawn(id, el)),
            ),
          ),
      );
  }
  // A part, which its stops go by (`stop`).
  drawn(id, el) {
    this.drawing = id;
    return el();
  }
  // The midnight the page's day begins at.
  midnight({ phase }, doc) {
    const [, date] = /(\d{4}-\d\d-\d\d)\.md$/.exec(doc.key) ?? [];
    return phase === "past" && date ? new Date(`${date}T00:00`).getTime() : midnightOf(this.at ? doc.at : Date.now());
  }
  // What of the page holds for as long as its file and its day do.
  dayOn({ front, phase, away, body }, midnight) {
    const isPast = phase === "past",
      hours = hoursIn(front, midnight),
      { cards, small, own } = cardsOf(front);
    return {
      midnight,
      hours,
      cards: placed(
        cards,
        hours.lanes,
        (front.day?.groups ?? []).flatMap(({ lines }) =>
          lines.flatMap(({ id, of, at, kind }) => (kind === "live" ? [{ id, of, at: minutesFrom(midnight, at) }] : [])),
        ),
      ),
      small,
      own,
      away: isPast || away === "gone" ? [] : stillAway(linesUnder(body, AWAY), front),
      wrong: (front.day?.groups ?? []).flatMap(({ lines }) => lines).filter(({ kind }) => kind === "wrong"),
    };
  }

  // ---- its parts

  head(on, then, wrong) {
    const { t, doc, front, phase, room, head, dates, welcome, isEmpty, openDay } = on,
      { before } = front,
      px = room >= 640 ? typeSize.frontNarrow : typeSize.title,
      under = [...head.under, ...(then && !head.under.length ? [then.says] : [])],
      goes = { id: head.of, link: head.link, title: head.title },
      said = under.slice(0, 2),
      end = on.ends?.(this, on);
    const column = v_flex().child(
      h_flex()
        .justify_between()
        .items_center()
        .gap(16)
        .child(dates)
        .children(on.corner ? [on.corner(this, on)] : phase === "past" ? [] : [this.fresh(on)]),
    );
    if (welcome)
      return column
        .child(
          div()
            .pt(GAP)
            .child(big(t, "Your day starts here", px, room)),
        )
        .child(
          text(
            t,
            "Start an agent to see what’s under way. When a change goes live, you’ll see what changed and where to try it.",
            typeSize.subheading,
            t.muted,
          )
            .pt(10)
            .max_w(READS),
        )
        .child(
          h_flex()
            .pt(20)
            .gap(16)
            .items_center()
            .child(hung(startButton(t)))
            .child(beyond("front-activity", "Open Activity", t, on.activity)),
        );
    const title = within(head.title, px, room, 4);
    return (
      column
        .child(
          div()
            .pt(GAP - 6)
            .children(on.isBack ? [text(t, this.awayName(front), typeSize.lead, t.muted).pb(4)] : [])
            .child(
              this.words(on, "front-headline", goes, div().self_start()).child(
                big(t, title, px, room).ml(front.range ? -SERIF_IN : 0),
              ),
            ),
        )
        .children(
          (end ? said.slice(0, -1) : said).map((one) => text(t, one, typeSize.subheading, t.muted).map(reading).pt(4)),
        )
        // Nothing can stand inside words that wrap, so each word is a piece (as in session-line.js).
        .children(
          end
            ? [
                h_flex()
                  .pt(4)
                  .flex_wrap()
                  .text_size(typeSize.subheading)
                  .line_height(tallAt(typeSize.subheading))
                  .text_color(t.muted)
                  .map(reading)
                  .children([
                    ...said.slice(-1).flatMap((one) =>
                      curly(one)
                        .split(" ")
                        .map((word) => div().child(`${word}\u00a0`)),
                    ),
                    end,
                  ]),
              ]
            : [],
        )
        // A page with nothing in it yet says where you left off.
        .children(
          isEmpty && phase !== "past" && before?.title
            ? [
                beyond(
                  "front-before",
                  `${leftOff(before.day, this.at ? doc.at : undefined)}: ${before.title}`,
                  t,
                  (cx) => openDay(before.day, cx),
                )
                  .self_start()
                  .mt(6),
              ]
            : [],
        )
        .children(
          wrong.length
            ? [
                v_flex()
                  .pt(12)
                  .children(
                    wrong.map((one, i) =>
                      this.wrong(on, `front-wrong-${i}`, { ...one, title: `Still wrong: ${one.title}` }),
                    ),
                  ),
              ]
            : [],
        )
    );
  }
  // Something that's still wrong, and what of it somebody would notice.
  wrong(on, id, { title, says, ...one }) {
    const { t } = on;
    return this.words(
      on,
      id,
      { id: one.id, link: one.web ?? one.link, title },
      v_flex()
        .max_w(READS)
        .child(text(t, title, typeSize.summary, t.wrong))
        .children(says ? [text(t, says, typeSize.lead, t.muted)] : []),
    );
  }
  // Only when there's something to say of how fresh it is. What came in while you read waits behind a press, so nothing moves under you.
  fresh({ t, front, checked, doc, again }) {
    const from = Math.max(doc.at ?? 0, checked?.at ?? 0),
      late = front.day?.late;
    if (this.waits) return beyond("front-new", `Show ${this.waits} new`, t, (cx) => this.showNew(cx));
    if (!checked?.failed && !late) return div();
    return h_flex()
      .min_w(0)
      .items_center()
      .gap(16)
      .child(
        div()
          .min_w(0)
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .text_color(t.muted)
          .child(
            set(
              checked?.failed
                ? `Couldn’t bring this up to date. It’s from ${clock(from)}.`
                : `Couldn’t read ${late.join(" and ")}, so pull requests there may be behind.`,
            ),
          ),
      )
      .child(beyond("front-again", "Try again", t, again));
  }
  example({ t, stacks }) {
    return (stacks ? v_flex() : h_flex().items_center())
      .gap(20)
      .child(
        // The fox is wider than its square. Keep the tail inside the column and clip the image's last pixel under its feet.
        div()
          .relative()
          .w(108)
          .h(90)
          .flex_none()
          .overflow_hidden()
          .child(
            div()
              .absolute()
              .left(12)
              .top(16)
              .size(90)
              .child(drawAnimal("fox", "stands", 90)),
          ),
      )
      .child(
        v_flex()
          .gap(4)
          .child(text(t, "Example", TEXT, t.muted))
          .child(heading("Orders now show when a parcel left", t))
          .child(text(t, "Open an order to see the date under its tracking number.", typeSize.summary, t.muted)),
      );
  }
  // What only you can do: the one filled surface of the page.
  needs({ t, room, needs, waiting, inbox, home }) {
    const more = waiting === null ? null : waiting - needs.length,
      narrow = room < 480;
    const row = (one, i) => {
      const says = moreOf(one);
      return (narrow ? v_flex().gap(10).items_start() : h_flex().items_center().gap(20))
        .id(`front-need-${i}`)
        .py(10)
        .child(
          v_flex()
            .when(!narrow, (el) => el.flex_1().min_w(0))
            .gap(2)
            .child(text(t, titleOf(one), typeSize.intro).map(textStyle.name))
            .children(says ? [text(t, says, typeSize.lead, t.muted)] : []),
        )
        .child(solidButton(`front-answer-${i}`, one.kind === "question" ? "Answer" : "Open", t, () => inbox(one)));
    };
    return v_flex()
      .gap(8)
      .children(
        needs.length
          ? [v_flex().w(room).px(20).py(8).rounded(lookOf(t).box).bg(t.selected).children(needs.map(row))]
          : [],
      )
      .children(
        more === null || more > 0
          ? [
              beyond(
                "front-waits",
                more === null
                  ? "Something waits for you on Home"
                  : needs.length
                    ? `${more} more on Home`
                    : `${count(more, "waits", "wait")} for you on Home`,
                t,
                home,
              ).self_start(),
            ]
          : [],
      );
  }
  hours(on, { hours, cards, midnight }, kept) {
    const plan = kept && { ...kept, rows: this.isOpen ? kept.all : kept.rows },
      { t, room, phase, doc, activity, story, head, follow, way, home, goes } = on,
      over = this.pointed.over === CHART ? this.pointed.at : null,
      isOver = phase === "past" || (hours.began ?? midnight) !== midnight, // Or it's from the day before, and today's isn't written yet.
      its = {
        hours: isOver ? { ...hours, ahead: [] } : hours, // Nothing of a day that's over is ahead.
        cards,
        room,
        over,
        lit: this.lit(cards),
        toCard: (number, cx) => this.toCard(number, cards, goes, cx),
        isCounted: Boolean(head.counts),
        now: isOver ? null : minutesFrom(midnight, this.at ? doc.at : Date.now()),
        plan,
        // Live, while the rows themselves hold still under your eyes.
        way: new Map(way.map((one) => [one.id, one])),
        goTo: ({ who, turn }, cx) => {
          if (turn !== "now") return; // It has begun nowhere yet.
          const link = way.find((one) => one.id === who)?.link;
          if (link) follow(link, doc)(cx);
          else home(cx);
        },
        point: (column, cx) =>
          column === null ? this.pointed.leave(this.pointed.at, cx, CHART) : this.pointed.to(column, cx, CHART),
        open: (id, cx) => (id ? story(id, cx) : activity(cx)),
      };
    return v_flex()
      .gap(10)
      .child(
        v_flex()
          .gap(4)
          .child(heading("The day", t, beyond("front-all", "See all in Activity", t, activity).mr(-10)))
          .child(chartSays(t, its)),
      )
      .child(dayChart(t, its))
      .children(
        kept?.more
          ? [
              beyond("front-later", this.isOpen ? "Show fewer" : moreSays(kept), t, (cx) => {
                this.isOpen = !this.isOpen;
                this.pointed.leave(this.pointed.at, cx, CHART);
                cx.notify();
              }).self_start(),
            ]
          : [],
      );
  }

  // ---- the cards

  // Five cards leave a sixth place in rows of three, one leaves a second, and two a third, and there the small things stand (`tail`).
  cards(on, cards, tail) {
    const { front, room, stacks } = on,
      n = cards.length,
      all = n + Number(Boolean(tail)),
      cols = stacks ? 1 : all === 2 || all === 4 ? 2 : Math.min(3, Math.max(all, 2)),
      gap = cols === 2 ? PART : GAP,
      each = Math.floor((room - (cols - 1) * gap) / cols),
      // The last of a row in a recap has the pixel or two that are left, so it ends where the lists under it do.
      left = front.range ? room - cols * each - (cols - 1) * gap : 0,
      wide = (i) => each + (i % cols === cols - 1 ? left : 0),
      high = Math.round(each * SHAPE); // One height for all, so their words start on one line.
    this.cols = cols; // For the way to one of them (`toCard`).
    if (n === 1 && !tail && !stacks && cards[0].picture) return this.card(on, cards[0], 0, wide(0), true);
    const its = [
      ...cards.map((one, i) => this.card(on, one, i, wide(i), false, high)),
      ...(tail ? [this.small(on, tail, wide(n))] : []),
    ];
    // Row by row, since a row that's exactly as wide as the page can wrap once it's drawn at a size that isn't whole.
    return v_flex()
      .gap(36)
      .children(
        Array.from({ length: Math.ceil(all / cols) }, (_, i) =>
          h_flex()
            .items_start()
            .gap(gap)
            .children(its.slice(i * cols, (i + 1) * cols)),
        ),
      );
  }
  // What's better now: its picture, what it is, and what you can do. A press anywhere on it opens it.
  // `beside` has its words at the picture's side, for a lone one.
  card(on, one, i, wide, beside = false, high = Math.round(wide * SHAPE)) {
    const { t, front, doc, follow, story } = on,
      id = `${CARD}-${i}`,
      isLit = Boolean(one.number) && this.lit([one]) !== null,
      to = one.web ?? one.link,
      words = wide - (one.number ? 30 : 0),
      drawn = one.picture && this.picture(on, i, seenOf(one.picture, true), wide, high),
      goes = to ? follow(to, doc) : one.id ? (cx) => story(one.id, cx) : null,
      point = (isOn, cx) =>
        isOn ? this.pointed.to(pinId(one.number), cx, CARD) : this.pointed.leave(pinId(one.number), cx, CARD);
    return (beside ? h_flex().items_center().gap(PART) : v_flex().w(wide).flex_none().gap(12))
      .id(id)
      .when(Boolean(goes), (el) =>
        el
          .relative()
          .cursor_pointer()
          .on_click((_e, cx) => goes(cx))
          .children(this.stop(on, id, one.title, goes, { past: 8, radius: lookOf(t).box + 8 })),
      )
      .when(Boolean(one.number), (el) => el.on_hover(point))
      .children(drawn ? [drawn] : [])
      .child(
        h_flex()
          .items_start()
          .gap(10)
          .when(beside, (el) => el.w(wide))
          .children(
            one.number
              ? [
                  div()
                    .pt(2)
                    .child(pin(t, one.number, isLit)),
                ]
              : [],
          )
          .child(
            v_flex()
              .id(`${id}-words`)
              .flex_1()
              .min_w(0)
              .gap(4)
              .when(Boolean(goes), lightsWords(t, `${id}-words`, { x: 8, y: 4 }))
              .when(isLit, (el) => el.bg(t.selected))
              .child(
                text(t, within(one.title, typeSize.intro, words, front.range ? WHOLE : 3), typeSize.intro).map(
                  textStyle.title,
                ),
              )
              .children(one.says ? [text(t, within(one.says, typeSize.lead, words, 3), typeSize.lead, t.muted)] : []),
          ),
      );
  }
  small(on, small, wide) {
    const { t, front } = on;
    return v_flex()
      .w(wide)
      .flex_none()
      .gap(6)
      .child(text(t, "Small things", typeSize.intro).map(textStyle.title))
      .children(
        small.map((one, i) =>
          this.line(
            on,
            `front-small-${i}`,
            one,
            text(t, within(one.title, typeSize.lead, wide, front.range ? WHOLE : 2), typeSize.lead, t.muted),
          ),
        ),
      );
  }
  src(t, picture) {
    return !isDark(t) && picture.light ? picture.light : picture.src;
  }
  // A card's picture: as wide as the card where it's about its shape, and else all of it on a ground of its own. Null once it turns out to be gone.
  picture({ t, doc, picture, copy, arrived, cx }, id, its, wide, high) {
    const src = this.src(t, its),
      part = readable((!isDark(t) && its.viewLight) || its.view, wide), // Of a sheet of several photos only one is shown.
      found = this.asked.has(src) ? picture(src, doc, cx, part && { of: part[2], wide }) : null,
      whole = found?.size ?? (its.size && { width: its.size[0], height: its.size[1] }),
      view = whole && part,
      size = view ? { width: view[2], height: view[3] } : whole;
    // Only the first read has `loading`. Keep the text in place while a missing picture is checked again.
    if (found && !found.path && !found.loading) return null;
    const shape = size ? size.width / size.height : 1 / SHAPE,
      fills = shape >= NEAR[0] && shape <= NEAR[1] && (!size || size.width >= wide * 0.85),
      scale = !size
        ? 1
        : fills
          ? Math.max(wide / size.width, high / size.height)
          : Math.min(1, (wide - 32) / size.width, (high - 32) / size.height),
      [w, h] = size ? [Math.round(size.width * scale), Math.round(size.height * scale)] : [wide, high],
      down = fills ? 0 : Math.round((high - h) / 2),
      left = Math.round((wide - w) / 2),
      // Where all of it would be from that spot's corner, and how big.
      all = view && {
        left: -Math.round(view[0] * scale),
        top: -Math.round(view[1] * scale),
        width: Math.round(whole.width * scale),
        height: Math.round(whole.height * scale),
      },
      key = `front-picture-${id}`,
      box = div()
        .id(key)
        .relative()
        .flex_none()
        .w(wide)
        .h(high)
        .overflow_hidden()
        .rounded(lookOf(t).box)
        .bg(its.ground?.[isDark(t) ? "dark" : "light"] ?? t.selected),
      // From a copy near its size: a whole screenshot costs the graphics card as much at 200px as at full size.
      drawn = found?.path && copy(found.path, whole, all?.width ?? w, all?.height ?? h, cx);
    if (!drawn) return box.child(pictureBlock(t, key, wide, high, Boolean(found?.slow)));
    const soft = (el) => (fills ? el : el.rounded(lookOf(t).corner));
    return box
      .child(
        loadedIn(
          div()
            .absolute()
            .left(left)
            .top(down)
            .when(Boolean(all), (el) => soft(el.w(w).h(h).overflow_hidden())),
          `${key}-in`,
          arrived(src),
        ).child(
          all
            ? image(drawn).absolute().left(all.left).top(all.top).w(all.width).h(all.height)
            : soft(image(drawn).w(w).h(h)),
        ),
      )
      .children(cornersOver(t))
      .child(boxEdge(t))
      .children(lengthOn(found, wide, lookOf(t).box, 0));
  }
  // A story's words, which lead to its doc, or to its place in Activity where it has none.
  words(on, id, one, el) {
    const { t, doc, follow, story } = on,
      goes = one.link ? follow(one.link, doc) : (cx) => story(one.id, cx),
      set = el.id(id).py(6);
    if (!one.link && !one.id) return set; // A line of HQ's that leads nowhere.
    return set
      .mx(-8)
      .px(8)
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => goes(cx))
      .children(this.stop(on, id, one.title, goes));
  }

  // ---- what was decided

  // One line of it: what was asked at the left, and at the right what it came to, as wide as the second of two cards, which stand over it.
  // A press opens where it's told whole, which the icon at its end names.
  settled(on, id, first, asks, says, to) {
    const { t, front, room, stacks } = on,
      wide = Math.floor(stacks ? room * 0.4 : (room - PART) / 2),
      // In a recap the line over it is as wide as the words and the cards, and its arrow ends there. A day has the line as wide as what lights up.
      isEven = Boolean(front.range && to),
      line = row(t, first || isEven)
        .id(id)
        .child(text(t, asks, typeSize.lead, t.muted).flex_1().min_w(0))
        .child(h_flex().w(wide).flex_none().items_start().justify_between().gap(8).children(says));
    if (!to) return line;
    return line
      .map(lightsWords(t, id, { x: 8, y: 0 }))
      .py(ROW_PAD) // Which that took away.
      .map(tipOn(t, id, to.tip ?? (to.isDoc ? "Open where it was decided" : "Open it in Activity")))
      .on_click((_e, cx) => to.go(cx))
      .when(isEven && !first, (el) => el.mt(1).child(div().absolute().top(-1).left(8).right(8).h(1).bg(lookOf(t).over)))
      .children(this.stop(on, id, asks, to.go))
      .child(
        h_flex()
          .h(tallAt(typeSize.lead))
          .flex_none()
          .items_center()
          .when(isEven && !to.isDoc, (el) => el.mr(-ARROW_PAST))
          .child(
            svg(`mods/tc-docs/${to.isDoc ? "file-text" : "chevron-right"}.svg`)
              .size(ICON)
              .flex_none()
              .text_color(t.dim),
          ),
      );
  }
  decided(on, all) {
    const { t, front, decisions, activity, room } = on,
      shown = all.slice(0, ROWS),
      counted = front.day?.counts?.decided ?? 0,
      more = Math.max(all.length, counted) - shown.length;
    return v_flex()
      .id("front-decided")
      .w(room)
      .flex_none()
      .gap(4)
      .child(
        heading(
          "You decided",
          t,
          more > 0 ? beyond("front-decisions", `${more} more in Activity`, t, decisions ?? activity).mr(-10) : null,
        ),
      )
      .child(
        v_flex().children(
          shown.map((one, i) =>
            this.settled(
              on,
              `front-decided-${i}`,
              !i,
              one.asks,
              [
                text(t, one.says || "Done", typeSize.lead)
                  .flex_1()
                  .min_w(0),
              ],
              on.whole(one),
            ),
          ),
        ),
      );
  }
  // What was decided for you: the pick, what you'd get instead, and the way to another.
  made(on, all) {
    const { t, change, room } = on;
    return v_flex()
      .id("front-made")
      .w(room)
      .flex_none()
      .gap(4)
      .child(heading("Decided for you", t))
      .child(
        v_flex().children(
          all.map((one, i) => {
            const instead = insteadOf(one.over);
            const to = on.whole(one);
            return this.settled(
              on,
              `front-made-${i}`,
              !i,
              one.title,
              [
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .child(text(t, one.says || "Done", typeSize.lead))
                  .children(instead ? [text(t, instead, typeSize.small, t.muted)] : []),
                // Off HQ's list since, only its doc has it.
                ...(one.gone
                  ? []
                  : [
                      textButton(`front-change-${i}`, "Change", t, (cx) => change(one, cx), null, true)
                        .flex_none()
                        .my(-5)
                        .mr(to ? 0 : -10),
                    ]),
              ],
              to,
            );
          }),
        ),
      );
  }

  // ---- and what else there is

  awayName({ away }) {
    return away?.from ? `${AWAY}, ${awaySays(away)}` : AWAY;
  }
  // Short lists side by side, all of one shape.
  lists(on, lists) {
    const { t, room, stacks } = on,
      cols = stacks ? 1 : Math.max(2, lists.length),
      gap = cols === 3 ? GAP : PART,
      wide = Math.floor((room - (cols - 1) * gap) / cols);
    return (stacks ? v_flex() : h_flex().items_start()).gap(stacks ? PART : gap).children(
      lists.map(({ id, name, items }) =>
        v_flex()
          .w(wide)
          .flex_none()
          .gap(8)
          .child(heading(name, t))
          .children(
            items.map((one, i) =>
              this.line(on, `front-line-${id}-${i}`, one, text(t, one.says, typeSize.lead, t.foreground)),
            ),
          ),
      ),
    );
  }
  // One line that opens what it's about, where it's about something.
  line(on, key, one, words) {
    const { t, doc, follow, story } = on,
      { link, web, id } = one;
    const to = web ?? link,
      goes = to ? follow(to, doc) : id ? (cx) => story(id, cx) : null,
      el = words.id(key);
    return goes
      ? el
          .map(lightsWords(t, key, { x: 8, y: 3 }))
          .on_click((_e, cx) => goes(cx))
          .children(this.stop(on, key, one.title ?? one.says, goes))
      : el;
  }
  // Under the page as plain text, the way back. Each is read from its top (`toTop`), as they're of other lengths.
  // Where something else brought the text, like a find, that has its own way back.
  back(t, doc, toTop) {
    if (!this.isText(doc)) return null;
    return beyond("front-text", "Back to the front page", t, (cx) => {
      this.asText(false, cx);
      toTop(cx);
    })
      .self_start()
      .text_color(t.muted);
  }
}
