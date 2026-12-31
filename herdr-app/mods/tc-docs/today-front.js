// The front page Docs draws of Today and of the days before it, from what bin/today.mjs keeps in the file (shared/today-front.js has what that is,
// and which part comes first at each hour). How large a thing is says how much it matters: one story large, three small, and the rest as lines.
//
// It's drawn in place of the doc's own parts, in the same page: its foot, its bar and its keys are the doc's. Finding in the doc, a question, a comment on a
// part of it, and "Read as plain text" bring the parts back (`frontOn` in main.js).

import { h_flex, v_flex } from "gpui-base";
import { div, image } from "gpui-kit";
import { clock, count } from "./shared/format.js";
import { drawAnimal } from "./shared/animals.js";
import { isAbout } from "./shared/activity.js";
import { isDrawn } from "./shared/agent-animals.js";
import { changeOf } from "./shared/work-rows.js";
import { openChange } from "./shared/open-changes.js";
import { called } from "./shared/session-name.js";
import { startButton } from "./home-parts.js";
import { Pointed, dayColumns, hue } from "./shared/charts.js";
import { lengthOn } from "./shared/clip-mark.js";
import { isVideo, splitBlocks } from "./shared/markdown.js";
import { hung, solidButton, textButton } from "./shared/buttons.js";
import {
  TEXT,
  isDark,
  lookOf,
  mix,
  typeSize,
  textStyle,
  tallAt,
  LINE_TALL,
  SUMMARY_TALL,
  subheadingLine,
  SMALL_TALL,
  INTRO_TALL,
} from "./shared/look.js";
import { evenLines, textEm, wordLines } from "./shared/lines.js";
import { lights, lightsWords, loadedIn } from "./shared/motion.js";
import { boxEdge, cornersOver, sectioned, pictureBlock, titled as titleFace } from "./shared/page.js";
import { pretty } from "./shared/pretty.js";
import { curly } from "./shared/quotes.js";
import { programMark } from "./shared/program-mark.js";
import { headlineOf } from "./shared/stories.js";
import {
  AWAY,
  ORDER,
  SMALL,
  TIP,
  tomorrowIn,
  awaySays,
  busiest,
  earlyOn,
  ended,
  headlineIn,
  hoursOf,
  leftOff,
  linesUnder,
  partOfDay,
  seenOf,
} from "./shared/today-front.js";
import { datesPx } from "./activity-dates.js";
import { signed } from "./shared/saved-picture.js";
import { linesIn, newIn } from "./shared/day-told.js";
import { clearOf, goesOn } from "./shared/recap.js";
import { bigRows, dayParts, endRow, homeArrow, madeBlock, restRow, nextRow, wrongLines } from "./today-day.js";

export const WIDE = 1040; // As wide as the page gets.
const STACKS = 560, // Narrower than this, what stands side by side goes one under another.
  PART = 48, // Between two parts, and between the two in one row.
  CLOSE = 32, // Between the first story and those under it, which are one thing, and between two rows of those,
  APART = 64, // and between what went live and what to do with it.
  THIRDS = 800, // As wide as this it's set in three columns, which every row keeps.
  SHAPE = 9 / 16;
const LEAST_HOURS = 8; // Of a day's chart.
const REST_MS = 180_000; // Nobody pressed or scrolled for this long, so nobody is reading and it can change.
const AHEAD = 0.5; // How far past the view a picture is read, as a share of it.
const QUIET = "today.text"; // Whether you read it as plain text.
const COLUMN_GAP = 24,
  SIGNED = 300; // As wide as this a picture has the sign that it opens.
const MADE_MOST = 5; // Lines of what was decided for you.
export const decidedSays = (made, yours) => (made ? `${made} decided for you today` : `You decided ${yours} today`);
// What else there is of them, which Activity has.
const restSays = (more, yours, made) =>
  made
    ? `See ${[more && `${more} more`, yours && `the ${yours} you decided`].filter(Boolean).join(" and ")}`
    : "See them";
const third = (room) => Math.floor((room - 2 * COLUMN_GAP) / 3);
const set = (words) => pretty(curly(words));
const ABOVE = 440; // What the headline over the large picture, its words under it and the bar take, so all of the first story is in the first view.

const titled = (el, px) =>
  // In the serif picked for docs, whose light title is drawn for a big line and whose section headings are for a small one.
  (px >= typeSize.title ? titleFace(typeSize.title) : sectioned)(el)
    .text_size(px)
    .line_height(px > typeSize.title ? 1.1 : 1.25);
// A headline over lines about as long as each other, so its last is never a word or two. Its letters are a little
// narrower than those a line's length is told by.
const SERIF_TO = 0.97;
const evenly = (el, words, px, room) =>
  titled(el, px).children(
    evenLines(curly(words), px, room, (part) => textEm(part) * px * SERIF_TO).map((line) =>
      div().whitespace_nowrap().child(line),
    ),
  );
const said = (t, words, px = typeSize.summary) =>
  div().text_size(px).line_height(tallAt(px)).text_color(t.muted).child(set(words));
// As much of some words as fits `most` lines of a column `room` wide, so one long title doesn't push the rest of the page away.
const within = (words, px, room, most) => wordLines(words, px, room, most).join(" ");
// As many of these as are read at a glance, each whole.
const UNDER = 230;
const underOf = ([first, ...more]) =>
  more.reduce((all, one) => (all.length + one.length < UNDER ? `${all} ${one}` : all), first);
const named = (t, words) => div().text_size(TEXT).line_height(LINE_TALL).text_color(t.muted).child(words);
const hourOf = (hour) => `${hour % 12 || 12}${hour < 12 ? "am" : "pm"}`;
const list = (items) => (items.length ? items : null);

// The branch's own name, "me/nav-flicker", as words.
const leafOf = (branch) => branch.split("/").at(-1);
const toPush = (branch) => `${called(leafOf(branch))} is ready to push`;
// A branch can be on an agent's card or on its own in the sidebar. Several agents can share it.
function unpushed(work) {
  const branches = new Map();
  for (const row of work?.loose ?? [])
    if (row.code === "push")
      branches.set(row.folder, { name: called(leafOf(row.name)), title: toPush(row.name), change: changeOf(row) });
  for (const { name, work: lines } of work?.agents ?? []) {
    const change = lines?.find((line) => line.change?.compare === "unpushed")?.change;
    if (change) {
      const branch = lines.find((line) => line.id === "branch")?.says;
      branches.set(change.folder, { name: called(leafOf(branch || name)), title: toPush(branch || name), change });
    }
  }
  return [...branches.values()];
}

// Compare just the words, pictures and destinations on screen. Sidebar clocks, drafts and reports can change every second.
export function liveOn({ front, phase, at }, work, items, waiting) {
  const agents = work?.agents?.filter(({ state }) => state === "working") ?? [],
    early = earlyOn(front, phase, agents.length, at),
    plan = front.plan?.items ?? [],
    active = early ? agents : [],
    // What went live has its line, also while its agent still runs.
    told = new Set(front.day?.groups.flatMap(({ lines }) => lines.map(({ title }) => title))),
    working = [
      ...active
        .filter(({ name }) => !plan.some((item) => item.by === name && item.stands === "working"))
        .map(({ name, app, animal, task, says }) => ({
          by: name,
          app: { icon: app?.icon, animal },
          title: task || says || called(name),
        })),
      ...(front.working ?? []).filter(
        ({ by, number }) =>
          !(by && active.some((agent) => agent.name === by)) &&
          !(number && plan.some((item) => item.number === number)),
      ),
      // An agent at work has its line already, with what it's on.
      ...(early ? unpushed(work).filter(({ name }) => !active.some((agent) => called(agent.name) === name)) : []),
    ].filter(({ title }) => !told.has(title)),
    questions = (items ?? []).filter((one) => one.kind === "question"),
    shown = ({ id, title }) => ({ id, title }),
    linked = {};
  for (const step of plan) {
    if (step.stands !== "needs-you" || !step.number || !step.links) continue;
    const i = questions.findIndex(({ number, path, from, onBoard }) =>
      isAbout(step, { id: number, doc: path, by: from, onBoard }),
    );
    if (i >= 0) linked[step.number] = shown(questions.splice(i, 1)[0]);
  }
  return {
    early,
    waiting,
    linked,
    questions: questions.slice(0, front.day ? questions.length : SMALL).map(shown),
    working: working.slice(0, front.day ? working.length : 4),
    extra: front.day ? 0 : Math.max(0, working.length - 4),
  };
}

// What a page says over everything, as { title, under, of }: HQ's own line, or else its first story, and `of` is that story's id. Each only where it's a
// headline (`headlineIn`), and else it's the day's count, which is `counts`, since the page says that once. In the
// morning it's what the night brought, so the headline and the large picture under it are always of one thing.
const sleptSays = ({ night }, phase) =>
  phase === "morning" && night?.shipped
    ? `While you slept, ${night.shipped === 1 ? "one thing" : `${night.shipped} things`} went live`
    : null;
export function headOf(front, phase) {
  const live = front.went.length,
    { night } = front,
    slept = sleptSays(front, phase),
    { lead } = storiesOn(front, phase),
    told = lead && headlineIn(lead.title),
    own = front.says && headlineIn(front.says.title),
    under = (...some) => [...some, slept && `${slept}.`].filter(Boolean),
    story = lead && { title: told.title, under: under(told.rest, lead.says), of: lead.id };
  if (story && slept && night.stories?.some(({ id }) => id === lead.id)) return story;
  if (own) return { title: own.title, under: under(own.rest, front.says.rest), isOwn: true };
  if (story) return story;
  if (live)
    return {
      title: `${live === 1 ? "One thing" : `${live} things`} went live${phase === "past" ? "" : " today"}`,
      under: under(),
      counts: true,
    };
  if (phase === "past") return { title: "A quiet day", under: [] };
  if (slept) return { title: slept, under: [] };
  // What's on its way is listed right under it.
  if (front.under_way) return { title: "Nothing is live yet today", under: [] };
  return { title: phase === "night" ? "A quiet day" : "Nothing yet today", under: [] };
}
// The one that leads, { lead, small }: the biggest that can be a headline and has a picture, or else the biggest that can be one. What you asked for, in
// your words, isn't news, so that never leads. In the morning it's what went live in the night, and what did since comes after it. `told` are the links of what's said already.
const pageOf = (link) => {
  const [page] = link.split("#");
  try {
    return decodeURI(page);
  } catch {
    return page; // A name with a % in it that isn't a code.
  }
};
export function storiesOn(front, phase, told = []) {
  const first = phase === "morning" ? (front.night?.stories ?? []) : [],
    known = new Set(first.map(({ id }) => id)),
    all = [...first, ...front.stories.filter(({ id }) => !known.has(id))].filter(
      // Two sessions can have said the same of one thing.
      ({ link, title }, i, some) =>
        !told.some((one) => one && link && pageOf(one) === pageOf(link)) &&
        some.findIndex((one) => one.title === title) === i,
    ),
    can = all.filter(({ title, asked }) => !asked && headlineIn(title)),
    lead = can.find(({ picture }) => seenOf(picture)) ?? can[0] ?? null;
  return { lead, small: all.filter((one) => one !== lead).slice(0, SMALL) };
}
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

export class TodayFront {
  constructor() {
    this.held = null; // What it's drawn from while someone looks: { key, hash, front, phase, body }.
    this.tall = new Map(); // How tall each part was, by its name.
    this.asked = new Set(); // The pictures that were near enough to be read.
    this.order = []; // The parts as they're drawn, each with its pictures.
    this.pointed = new Pointed((cx) => cx.notify());
    this.touched = 0;
    this.live = null;
    this.at = null; // A part of the day it's shown at whatever the hour.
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
    if (held?.key === doc.key && held.title === doc.title && doc.front && !this.at && now - this.touched < REST_MS) {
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
    return !was || (was.key === doc.key && this.of(doc, isPast, away) !== was);
  }
  // You asked for what was held back.
  showNew(cx) {
    this.touched = 0;
    cx.notify();
  }
  // It went out of sight, so it's drawn from what's true when it's back.
  leave() {
    this.held = null;
  }

  // The doc with only this picture in it, and the Before it's held against. It's the same one for as long as they are, since a pair knows by
  // that where its line was dragged to.
  besides(doc, { src, was }) {
    const key = `${doc.key}|${doc.hash}|${was}|${src}`;
    if (this.beside?.key !== key) {
      const line = was ? `![Before](${was}) ![After](${src})` : `![](${src})`;
      this.beside = { key, doc: { ...doc, tldr: null, top: null, blocks: splitBlocks(line) } };
    }
    return this.beside.doc;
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
  // How much of the view there is under the first `px` of a part.
  under(id, px) {
    const i = this.order.findIndex((one) => one.id === id);
    return Math.max(240, this.y + this.high - (this.tops()[i] ?? 0) - px);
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

  // `on` is the page's own: { width, height, y, scroll, dates, picture, enlarge, follow, story, home, activity, openDay, face, pair, arrived, cx }.
  draw(t, doc, held, on) {
    const pad = on.width < 700 ? 24 : 40,
      { front, phase } = held,
      room = Math.min(WIDE, on.width - 2 * pad),
      isPast = phase === "past",
      lines = (name) => (isPast ? [] : linesUnder(held.body, name)),
      away =
        held.away === "gone"
          ? []
          : lines(AWAY).map((one, i) => {
              const picture = front.away?.pictures?.[i];
              return { ...one, picture: front.day ? clearOf(picture) : picture };
            }),
      isBack = away.length > 0 && held.away === "leads", // You're just back, so that's what the page is about, and the day comes after it.
      { lead, small } = storiesOn(front, phase, isBack ? away.map(({ link }) => link).filter(Boolean) : []),
      head = isBack ? headOfAway(away[0]) : headOf(front, phase),
      plan = isPast ? null : front.plan,
      { early, working = [] } = on,
      hasNews = isBack || head.of || head.isOwn || front.went.length || (front.night?.shipped && phase === "morning"),
      welcome =
        early &&
        !hasNews &&
        !plan &&
        !front.before &&
        !(front.day && linesIn(front.day)) &&
        !front.under_way &&
        !working.length &&
        !front.waits &&
        !on.waiting &&
        !on.questions.length &&
        !front.here &&
        !away.length,
      its = {
        ...on,
        t,
        doc,
        front,
        phase,
        room,
        stacks: room < STACKS,
        head,
        lead,
        isBack,
        early,
        welcome,
        plan,
        working,
        hasNews,
      },
      // The night has its own stories in the morning, and the day after it has the rest.
      isNight = phase === "morning" && front.night?.stories?.length > 0 && !isBack,
      // Worked out once for as long as the page is drawn from the same, since a pointer that moves over it draws it again.
      day = front.day
        ? (held.parts ??= this.dayOn(its, { isNight, away, stories: [lead, ...small].filter(Boolean) }))
        : null,
      stories = isBack ? [lead, ...small].filter(Boolean).slice(0, SMALL) : small,
      isMore = !day && !isPast && front.went.length > stories.length + (lead && !isBack ? 1 : 0);
    const tries = lines("Worth trying now"),
      reads = lines("When you have a few minutes"),
      tomorrow = phase === "night" ? tomorrowIn(held.body) : null,
      tips = lines(TIP);
    const parts = {
      lead: !isBack &&
        !day &&
        lead &&
        !(head.of === lead.id && !seenOf(lead.picture)) && {
          // With no picture the headline has said all of it.
          guess: 640,
          pictures: this.srcs(t, seenOf(lead.picture)),
          el: () => this.lead(its, lead),
        },
      stories: !day &&
        (stories.length > 0 || isMore) && {
          guess: 280,
          pictures: this.smallSrcs(t, stories),
          el: () => this.stories(its, stories, isMore),
        },
      away: away.length > 0 && !isBack && { guess: 150, el: () => this.lines(its, this.awayName(front), "away", away) },
      decided: !isPast &&
        !day &&
        on.decided?.made.length + on.decided?.yours > 0 && {
          guess: 150,
          el: () => this.decided(its, on.decided),
        },
      hours: isPast && !day && front.went.length > 0 && { guess: 130, el: () => this.hours(its) },
      try: list(tries) && { guess: 160, el: () => this.tries(its, tries) },
      read: list(reads) && { guess: 90, el: () => this.lines(its, "When you have a few minutes", "read", reads) },
      tomorrow: !day &&
        (tomorrow?.goal || tomorrow?.steps.length) && {
          guess: 130,
          el: () =>
            this.lines(its, tomorrow.goal ? `Tomorrow: ${tomorrow.goal}` : "Tomorrow", "tomorrow", tomorrow.steps),
        },
      first: front.here === undefined &&
        !front.plan &&
        front.before?.next && {
          guess: 90,
          // On a day with nothing to try it's the one thing to do, so it has the button.
          el: () =>
            tries.some(({ link }) => link)
              ? this.lines(its, "First today", "first", [front.before.next])
              : this.tries(its, [front.before.next], "First today", "front-first"),
        },
      // Once there's news it's with the rest of the day.
      way: !isPast && !(day && hasNews) && working.length && { guess: 160, el: (isAlone) => this.way(its, isAlone) },
    };
    const rows = ORDER[phase]
      .map((names) => [names].flat().filter((name) => parts[name]))
      .filter((names) => names.length)
      .map((names) => ({
        id: names.join("+"),
        guess: Math.max(...names.map((name) => parts[name].guess)),
        pictures: names.flatMap((name) => parts[name].pictures ?? []),
        el: () =>
          names.length === 1
            ? parts[names[0]].el(true)
            : (its.stacks
                ? v_flex().gap(PART)
                : h_flex()
                    .items_start()
                    .gap(room < THIRDS ? PART : COLUMN_GAP)
              ).children(
                names.map((name, i) =>
                  div()
                    .when(!its.stacks, (el) =>
                      room < THIRDS || !i ? el.flex_1().min_w(0) : el.flex_none().w(third(room)),
                    )
                    .child(parts[name].el()),
                ),
              ),
      }));
    // The date leads to the day before too, so its own part is for the morning, when that's news, and for a day with nothing in it yet.
    const before = front.before?.title &&
      !isPast &&
      (phase === "morning" || front.went.length <= 1) && {
        id: "before",
        guess: 150,
        pictures: this.smallSrcs(t, [front.before]),
        el: () => this.before(its, front.before),
      };
    const tip = tips.length > 0 && { id: "tip", guess: 120, pictures: [], el: () => this.tip(its, tips) };
    this.order = [
      {
        id: "head",
        guess: plan ? 480 : 220,
        pictures: this.smallSrcs(t, plan?.items ?? []),
        el: () => this.head({ ...its, wrong: day?.wrong }, isBack ? this.awayName(front) : null),
      },
      ...(welcome ? [{ id: "example", guess: 150, pictures: [], el: () => this.example(its) }] : []),
      ...(isBack ? this.back(its, away) : []),
      ...(day ? this.dayRows(its, day, rows, { title: held.title, tomorrow, tip }) : rows),
      ...(before ? [before] : []),
      ...(tip && (!day || isPast) ? [tip] : []),
      ...[day && endRow(its, front.went, held.title)].filter(Boolean),
    ];
    for (const [i, one] of this.order.entries()) {
      const had = this.order[i - 1]?.id;
      one.gap = !i
        ? 0
        : one.gap
          ? one.gap
          : (had === "lead" && one.id === "stories") || (had === "back" && one.id === "back-more")
            ? CLOSE
            : had === "stories"
              ? APART
              : PART;
    }
    this.near(on.y, on.height);
    return div()
      .w_full()
      .flex_none()
      .pt(on.top)
      .pl(Math.round((on.width - room) / 2))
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
                .child(el()),
            ),
          ),
      );
  }

  // The day in the parts it's drawn in (today-day.js). In the morning the night's stories come before it.
  dayOn({ front, head, lead, isBack }, { isNight, away, stories }) {
    return dayParts(front.day, {
      head,
      lead: head.of ? lead : null,
      first: isNight ? stories.filter(({ id }) => id !== head.of) : [],
      said: [
        ...(isNight ? stories : []),
        ...(isBack ? away.map(({ says, link }) => ({ title: headlineOf(says).title, link })) : []),
      ],
    });
  }
  // The day's rows, with the page's other parts where they come in it: what's next under what happened, then the rest behind its line.
  dayRows(on, day, rows, { title, tomorrow, tip }) {
    const { front, phase, plan, working, hasNews, decided } = on,
      isPast = phase === "past",
      isLate = Boolean(tomorrow?.goal || tomorrow?.steps.length),
      made = isPast ? [] : (decided?.made ?? []),
      told = new Set(made.flatMap(({ title, says }) => [title, says])),
      planned =
        plan && hasNews && phase !== "morning"
          ? [{ name: "Today’s plan", el: (wide) => this.planOn({ ...on, room: wide }, true) }]
          : [],
      // As many as its block lists, and those it says are on Home.
      under = isPast || !hasNews || !working.length ? 0 : working.length + this.moreOn(on);
    const count = (groups) => groups.reduce((sum, { lines }) => sum + lines.length, 0),
      bigs = bigRows(this, on, day, front.day.counts);
    const rest = day.rest
      .map((group) => ({
        ...group,
        lines: group.lines.filter((one) => one.kind !== "decided" || !(told.has(one.title) || told.has(one.asked))),
      }))
      .filter(({ lines }) => lines.length);
    return [
      ...(day.own ? bigs.slice(0, 1) : []),
      // What only you can do is near the top while it's still that day, over all that can grow.
      ...(tip && !isPast ? [tip] : []),
      ...(day.own ? bigs.slice(1) : bigs),
      ...(planned.length && !isLate
        ? [{ id: "plan", guess: 160, pictures: this.smallSrcs(on.t, plan.items), el: () => this.planOn(on, true) }]
        : []),
      ...(isLate ? [nextRow(this, on, tomorrow)] : []),
      ...rows,
      restRow(
        this,
        on,
        { ...day, rest },
        {
          of: title,
          many: under,
          moved: count(day.rest) - count(rest),
          blocks: [...madeBlock(this, on, made), ...(isLate ? planned : []), ...(under ? [this.wayOn(on)] : [])],
        },
      ),
    ].filter(Boolean);
  }
  // How many more are under way than are listed.
  moreOn({ front, extra }) {
    return Math.max(0, front.under_way - (front.working?.length ?? 0)) + extra;
  }
  wayOn(on) {
    return {
      name: on.phase === "night" ? "Still open tonight" : "On its way",
      el: (wide) => this.way({ ...on, room: wide, stacks: true, isBlock: true }),
    };
  }

  // ---- its parts

  titled(el, px) {
    return titled(el, px);
  }

  // `name` is what it's about where that isn't the day.
  head(on, name) {
    const { t, front, phase, room, home, head, lead, waiting, dates, plan, welcome, early, hasNews, wrong } = on,
      { title: words } = head,
      // Another of HQ's lines is about something else as often as not, which the day tells by itself.
      under = front.day && head.isOwn ? head.under.filter((one) => goesOn(words, one)) : head.under,
      wrongs = wrong?.length ? [wrongLines(this, on, wrong)] : [],
      goes = head.of ? lead : head.link ? { link: head.link } : null,
      most = room >= 900 ? typeSize.front : room >= 640 ? typeSize.frontNarrow : typeSize.title,
      big = textEm(words) > 40 ? Math.round(most * 0.75) : most, // A long one is set smaller, so it stays a headline and not the page.
      small = most >= typeSize.frontNarrow ? typeSize.intro : typeSize.summary,
      // Home counts a stuck agent too, which the file knows nothing of, so the number is Home's own.
      waits =
        phase === "past"
          ? ""
          : waiting
            ? `${count(waiting, "waits", "wait")} for you on Home`
            : waiting === null && front.waits
              ? "Something waits for you on Home"
              : "";
    const questions = on.questions ?? [],
      listed = questions.length + Object.keys(on.linked ?? {}).length;
    const column = v_flex()
      .child(
        (room < datesPx(room) + 190 ? v_flex().gap(12) : h_flex().items_center().justify_between().gap(16))
          .child(h_flex().flex_none().child(dates))
          .children(
            waits && ((front.day && hasNews) || !listed || listed < waiting)
              ? [
                  h_flex()
                    .id("front-waits")
                    .flex_none()
                    .items_center()
                    .text_size(TEXT)
                    .line_height(LINE_TALL)
                    .gap(6)
                    .map(textStyle.label)
                    .text_color(t.foreground)
                    .map(lightsWords(t, "front-waits"))
                    .on_click((_e, cx) => home(cx))
                    .child(waits)
                    .child(homeArrow(t)),
                ]
              : [],
          ),
      )
      .children(front.day && phase !== "past" ? [this.fresh(on)] : early ? [said(t, early, TEXT).pt(12)] : []);
    if (welcome)
      return column
        .child(evenly(div().pt(24), "Your day starts here", most, room).text_color(t.foreground))
        .child(
          said(
            t,
            "Start an agent to see what’s under way. When a change goes live, you’ll see what changed and where to try it.",
            small,
          )
            .pt(12)
            .max_w(640),
        )
        .child(
          h_flex()
            .pt(20)
            .gap(16)
            .items_center()
            .child(hung(startButton(t)))
            .child(hung(textButton("front-activity", "Open Activity", t, on.activity, null, true))),
        );
    // In the morning the plan is the news, so it comes first. Later it's under what happened.
    if (plan && (!front.day || !hasNews || phase === "morning")) column.child(this.planOn(on));
    const inbox =
      questions.length > 0 &&
      !(front.day && hasNews) && // Then Home has them, a press away.
      v_flex()
        .pt(20)
        .gap(6)
        .child(named(t, "In your Inbox"))
        .children(
          questions.map((one, i) => {
            const key = `front-question-${i}`;
            return div()
              .id(key)
              .py(4)
              .text_size(typeSize.summary)
              .text_color(t.foreground)
              .map(lightsWords(t, key))
              .on_click(() => on.inbox(one))
              .child(set(one.title));
          }),
        );
    if (inbox) column.child(inbox);
    if (!hasNews && (plan || questions.length)) return column.children(wrongs);
    if (early && !hasNews && on.working.length)
      return column
        .child(
          evenly(
            div().pt(24),
            on.working.every(({ change }) => change) ? "Ready to push" : "Under way",
            most,
            room,
          ).text_color(t.foreground),
        )
        .children(wrongs);
    return column
      .children(name && name !== words ? [named(t, name).pt(28)] : [])
      .child(
        div()
          .pt((name ? 8 : most >= 52 ? 24 : 18) - 6)
          .child(
            evenly(
              goes ? this.words(on, "front-headline", goes, div().self_start()) : div().py(6),
              within(words, big, Math.min(room, big * 18), 4),
              big,
              Math.min(room, big * 18),
            ).text_color(t.foreground),
          ),
      )
      .when(under.length > 0, (el) => el.child(said(t, underOf(under), small).pt(8).max_w(640)))
      .children(wrongs);
  }

  // When it was last brought up to date. What came in while you read waits behind a press, so nothing moves under you.
  fresh({ t, room, front, early, hasNews, checked, doc, again }) {
    const at = Math.max(doc.at ?? 0, checked?.at ?? 0),
      late = front.day.late,
      says = early && !hasNews ? early.replace(/ Updated .*$/, "") : null,
      state = checked?.failed
        ? `Couldn’t bring this up to date. It’s from ${clock(at)}.`
        : late
          ? `Couldn’t read ${late.join(" and ")}, so pull requests there may be behind.`
          : `Up to date at ${clock(at)}`;
    const quiet = (words) =>
      div().max_w(room).text_size(TEXT).line_height(LINE_TALL).text_color(t.muted).child(set(words));
    return h_flex()
      .flex_wrap()
      .items_center()
      .pt(12)
      .gap_x(20)
      .children(says ? [quiet(says)] : [])
      .child(quiet(state))
      .children(
        this.waits
          ? [hung(textButton("front-new", `Show ${this.waits} new`, t, (cx) => this.showNew(cx), null, true))]
          : checked?.failed || late
            ? [hung(textButton("front-again", "Try again", t, again, null, true))]
            : [],
      );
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
          .gap(6)
          .child(named(t, "Example"))
          .child(titled(div(), typeSize.heading).text_color(t.foreground).child("Orders now show when a parcel left"))
          .child(said(t, "Open an order to see the date under its tracking number.")),
      );
  }

  planOn(on, isBeside = false) {
    const { t, plan, phase, stacks, room } = on,
      labels = {
        live: "Live",
        done: "Done",
        answered: "Answered",
        working: "In progress",
        next: "Up next",
        "needs-you": "Needs you",
        unknown: "Last planned",
        planned: "Planned",
      },
      rows = plan.items.map((item, i) => {
        const question = on.linked[item.number],
          picture = seenOf(item.picture, true),
          shot = picture && this.picture(on, `plan-${i}`, picture, item.says, 112, 63),
          done = ["live", "done", "answered"].includes(item.stands),
          state = phase === "night" && ["working", "next"].includes(item.stands) ? "Still open" : labels[item.stands];
        return h_flex()
          .gap(14)
          .items_start()
          .child(
            div()
              .w(22)
              .text_size(typeSize.summary)
              .text_color(done ? t.finished : t.muted)
              .child(done ? "✓" : `${i + 1}.`),
          )
          .child(
            v_flex()
              .min_w(0)
              .flex_1()
              .gap(4)
              .child(named(t, state))
              .child(
                this.line(
                  on,
                  `front-line-plan-${i}`,
                  question ? { says: question.title, question } : item,
                  div().text_size(typeSize.summary).text_color(t.foreground).line_height(SUMMARY_TALL),
                ),
              ),
          )
          .children(shot ? [shot] : []);
      });
    return v_flex()
      .pt(24)
      .gap(16)
      .child(
        evenly(
          div(),
          plan.goal || "Today’s plan",
          isBeside ? typeSize.heading : stacks ? typeSize.title : typeSize.frontNarrow,
          room,
        ).text_color(t.foreground),
      )
      .children(rows);
  }

  src(t, picture) {
    return !isDark(t) && picture.light ? picture.light : picture.src;
  }
  srcs(t, picture) {
    return picture ? [picture.was, this.src(t, picture)].filter(Boolean) : [];
  }
  smallSrcs(t, stories) {
    return stories.flatMap(({ picture }) => (seenOf(picture, true) ? [this.src(t, seenOf(picture, true))] : []));
  }
  // A picture `wide` by `high`: as much of its top as fits, and never less than its whole width, or all of it on a ground of its own where it's too small to
  // fill that.
  picture({ t, doc, picture, copy, enlarge, arrived, cx }, id, its, title, wide, high, isSmall = true) {
    const src = this.src(t, its),
      sheet = (!isDark(t) && its.viewLight) || its.view, // Of a sheet of several photos only one is shown, and all of it once it's pressed.
      found = this.asked.has(src) ? picture(src, doc, cx, sheet && { of: sheet[2], wide }) : null,
      whole = found?.size ?? (its.size && { width: its.size[0], height: its.size[1] }),
      view = whole && sheet,
      size = view ? { width: view[2], height: view[3] } : whole;
    // Only the first read has `loading`. Keep the text in place while a missing picture is checked again.
    if (found && !found.path && !found.loading) return null;
    const fills = !size || (size.width >= wide * 0.85 && (size.height * wide) / size.width >= high - 1),
      scale = !size ? 1 : fills ? wide / size.width : Math.min(1, (wide - 48) / size.width, (high - 48) / size.height),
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
      ground = its.ground?.[isDark(t) ? "dark" : "light"] ?? t.selected,
      key = `front-picture-${id}`;
    const box = div()
      .id(key)
      .relative()
      .flex_none()
      .w(wide)
      .h(high)
      .overflow_hidden()
      .rounded(lookOf(t).box)
      .bg(ground);
    // A small one is drawn from a copy near its size: a whole screenshot costs the graphics card as much at 200px as at full size.
    const drawn =
      found?.path && (isSmall ? copy(found.path, whole, all?.width ?? w, all?.height ?? h, cx) : found.path);
    if (!drawn) return box.child(pictureBlock(t, key, wide, high, Boolean(found?.slow)));
    const { clip = null } = found,
      open = (_e, cx) => enlarge.open({ path: found.path, size: whole, clip, alt: title, id: key, src }, doc, cx);
    return box
      .cursor_pointer()
      .when(enlarge.away === key, (el) => el.opacity(0)) // It's on its way out of here or back, and would be there twice.
      .on_mouse_down("left", (e) =>
        enlarge.from(e.bounds, {
          left: left + (all?.left ?? 0),
          top: down + (all?.top ?? 0),
          width: all?.width ?? w,
          height: all?.height ?? h,
        }),
      )
      .on_click(open)
      .child(
        loadedIn(
          div()
            .absolute()
            .left(left)
            .top(down)
            .when(Boolean(all), (el) =>
              el
                .w(w)
                .h(h)
                .overflow_hidden()
                .when(!fills, (el) => el.rounded(lookOf(t).corner)),
            ),
          `${key}-in`,
          arrived(src),
        ).child(
          all
            ? image(drawn).absolute().left(all.left).top(all.top).w(all.width).h(all.height)
            : image(drawn)
                .w(w)
                .h(h)
                .when(!fills, (el) => el.rounded(lookOf(t).corner)),
        ),
      )
      .children(cornersOver(t))
      .child(boxEdge(t))
      .children(lengthOn(found, wide, lookOf(t).box, 0))
      .when(wide >= SIGNED, signed(t, key, open, clip, lookOf(t).box));
  }
  // A story's words, which lead to its doc, or to its place in Activity where it has none.
  words({ t, doc, follow, story }, id, one, el) {
    const goes = one.link ? follow(one.link, doc) : (cx) => story(one.id, cx),
      set = el.id(id).py(6);
    if (!one.link && !one.id) return set; // A line of HQ's that leads nowhere.
    return set
      .mx(-8)
      .px(8)
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => goes(cx));
  }
  // The first story: its picture as wide as the page, with its words under it unless the headline has them.
  lead(on, one, id = "lead") {
    const { t, room, height, pair, head } = on,
      picture = seenOf(one.picture),
      [across, down] = picture?.size ?? [16, 9],
      most = Math.max(260, Math.min(600, height - ABOVE)),
      isSmall = across < room * 0.85, // It's shown at its own size, with as much room over it as beside the next.
      high = Math.min(most, isSmall ? Math.max(down + 64, 200) : Math.round((room * down) / across)),
      // One you drag or play is of use only when all of it shows, so it's as wide as its height leaves it, or drawn like any other where that's too narrow.
      whole = Math.min(room, Math.max(480, Math.round((most * across) / down))),
      own =
        picture &&
        (isVideo(picture.src) || (picture.was && whole >= room * 0.75)) &&
        this.srcs(t, picture).every((src) => this.asked.has(src)),
      shown = own ? pair(picture, whole, id) : null,
      drawn = shown
        ? div().flex_none().my(-12).child(shown) // A doc's own part brings the room it has between two others.
        : picture && this.picture(on, id, picture, one.title, room, high, false),
      storySize = room >= 640 ? typeSize.story : typeSize.storyNarrow,
      column = Math.min(room, 720);
    if (drawn && !shown) on.filled({ wide: room, high }, id);
    if (head.of === one.id) return drawn ?? div();
    // With nothing to show, its words are what's large.
    return v_flex()
      .gap(12)
      .children(drawn ? [drawn] : [])
      .child(
        this.words(
          on,
          `front-story-${id}`,
          one,
          v_flex()
            .gap(drawn ? 4 : 10)
            .max_w(column)
            .self_start()
            .child(
              drawn
                ? div()
                    .text_size(typeSize.feature)
                    .line_height(subheadingLine)
                    .map(textStyle.title)
                    .text_color(t.foreground)
                    .child(set(within(one.title, typeSize.feature, column, 2)))
                : titled(div(), storySize)
                    .text_color(t.foreground)
                    .child(set(within(one.title, storySize, column, 3))),
            )
            .children(one.says ? [said(t, one.says)] : []),
        ),
      );
  }
  // The stories after it, and where the rest of the day is. The number is said here unless the headline or the night's has one.
  stories(on, stories, isMore) {
    const { t, front, head, phase, activity } = on,
      slept = sleptSays(front, phase),
      isSaid =
        head.counts || (slept && (head.title === slept || (head.under.length && underOf(head.under).includes(slept))));
    return v_flex()
      .gap(20)
      .children(stories.length ? [this.small(on, stories)] : [])
      .children(
        isMore
          ? [
              hung(
                textButton(
                  "front-all",
                  isSaid ? "See all of today in Activity" : `All ${front.went.length} that went live today`,
                  t,
                  activity,
                  null,
                  true,
                ),
              ).self_start(),
            ]
          : [],
      );
  }
  // Some stories, those with a picture in rows of their own and never beside an empty place: two share the page's width, three have a third each, and
  // beside a lone one stand those told in words.
  small(on, stories, id = "") {
    const { room, stacks } = on,
      gap = room < 800 ? 16 : COLUMN_GAP,
      shares = (n) => Math.floor((room - (n - 1) * gap) / n);
    const all = stories.map((one, i) => ({ one, key: `${id}${i}`, its: this.shownSmall(on, one) })),
      seen = all.filter(({ its }) => its),
      told = all.filter(({ its }) => !its),
      isSet = !seen.length && !on.isBack; // Set large only where no picture is what's seen first, so all in a row are of one kind.
    const drawn = ({ one, key, its }, wide) =>
        this.picture(on, key, its, one.title, wide, Math.round(wide * SHAPE)) ?? div(),
      words = ({ one, key }, wide, isSet) => this.smallWords(on, key, one, wide, isSet);
    if (stacks)
      return v_flex()
        .gap(16)
        .children(
          seen.map((one) =>
            h_flex()
              .items_start()
              .gap(16)
              .child(drawn(one, 132))
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .child(words(one, room - 148, false)),
              ),
          ),
        )
        .children(told.map((one) => words(one, room, isSet)));
    const columns = (some, wide, draws) =>
      h_flex()
        .items_start()
        .gap(gap)
        .children(some.map((one) => v_flex().w(wide).flex_none().gap(8).children(draws(one))));
    const wide = shares(seen.length || 1),
      set = told.length === 1 ? Math.min(room, 720) : shares(told.length || 1);
    return v_flex()
      .gap(CLOSE)
      .children(
        seen.length === 1
          ? [
              h_flex()
                .items_center()
                .gap(gap)
                .child(drawn(seen[0], shares(2)))
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .child(words(seen[0], shares(2), true)),
                ),
            ]
          : seen.length
            ? [columns(seen, wide, (one) => [drawn(one, wide), words(one, wide, false)])]
            : [],
      )
      .children(told.length ? [columns(told, set, (one) => [words(one, set, isSet)])] : []);
  }
  // The picture a story has when it's small, or null for none, also once it turns out to be gone.
  shownSmall({ t, doc, picture, cx }, one) {
    const its = seenOf(one.picture, true),
      src = its && this.src(t, its),
      found = its && this.asked.has(src) ? picture(src, doc, cx) : null;
    return !its || (found && !found.path && !found.loading) ? null : its;
  }
  // `isSet` is for one with no picture, whose words are what's seen. Of what you asked the answer is the news.
  smallWords(on, key, one, wide, isSet) {
    const { t } = on,
      isAsked = Boolean(one.says) && (one.asked || /\?$/.test(one.title)),
      [head, more] = isAsked ? [one.says, one.title] : [one.title, one.says],
      quiet = (words, lines) => said(t, within(words, typeSize.lead, wide, lines), typeSize.lead);
    return this.words(
      on,
      `front-story-${key}`,
      one,
      v_flex()
        .gap(isSet ? 6 : 2)
        .child(
          isSet
            ? titled(div(), typeSize.feature)
                .text_color(t.foreground)
                .child(set(within(head, typeSize.feature, wide, 4)))
            : div()
                .text_size(typeSize.summary)
                .line_height(SUMMARY_TALL)
                .map(textStyle.name)
                .text_color(t.foreground)
                .child(set(within(head, typeSize.summary, wide, 3))),
        )
        .children(more ? [quiet(more, isAsked ? 3 : 2)] : []),
    );
  }

  // ---- while you were away

  awayName({ away }) {
    return away?.from ? `${AWAY}, ${awaySays(away)}` : AWAY;
  }
  // What it says once you're back: the headline has its first line, so here's that one's picture, then the others, those with a picture as stories.
  back(on, away) {
    const { t } = on,
      [first, ...more] = away,
      asStory = (one) => {
        const { title, rest } = headlineOf(one.says);
        return { title, says: rest, link: one.link, picture: one.picture };
      },
      seen = more.filter(({ picture }) => seenOf(picture, true)).slice(0, SMALL),
      told = more.filter((one) => !seen.includes(one)),
      picture = seenOf(first.picture),
      its = { ...asStory(first), id: AWAY };
    return [
      ...(picture
        ? [
            {
              id: "back",
              guess: 600,
              pictures: this.srcs(t, picture),
              el: () => this.lead({ ...on, head: { of: AWAY } }, its, "back"),
            },
          ]
        : []),
      ...(more.length
        ? [
            {
              id: "back-more",
              guess: 200,
              pictures: this.smallSrcs(t, seen),
              el: () =>
                v_flex()
                  .gap(28)
                  .children(seen.length ? [this.small(on, seen.map(asStory), "back-")] : [])
                  .children(told.length ? [this.rows(on, "away", told)] : []),
            },
          ]
        : []),
    ];
  }

  // A day that's over, hour by hour: a column for each, as tall as what went live in it.
  // Only the hours anything happened in, with one on each side, so a day of six hours isn't three quarters empty.
  hours({ t, front, room, head, activity }) {
    const day = hoursOf(front.went),
      isIn = ({ titles }) => titles.length > 0,
      begins = Math.max(0, Math.min(day.findIndex(isIn) - 1, 24 - LEAST_HOURS)),
      hours = day.slice(begins, Math.max(day.findLastIndex(isIn) + 2, begins + LEAST_HOURS)),
      live = front.went.length,
      step = room / hours.length,
      thick = room < 640 ? 6 : 8, // Thin, so the strip is a quiet mark of the day under its stories, and not a block of green.
      slots = hours.map((_, i) => ({ x: Math.round(i * step), w: thick })),
      values = hours.map(({ titles }) => titles.length),
      most = Math.max(4, ...values),
      top = busiest(hours),
      at = this.pointed.over === "front-hours" ? this.pointed.at : null,
      on = at === null ? null : hours[at],
      every = Math.max(1, Math.ceil(56 / step));
    const total = head.counts ? "Hour by hour" : `${live} went live`,
      says = on
        ? on.titles.length
          ? `${hourOf(on.hour)}: ${on.titles[0][1]}${on.titles.length > 1 ? `, and ${on.titles.length - 1} more` : ""}`
          : `${hourOf(on.hour)}: nothing`
        : top
          ? `Busiest at ${hourOf(top.hour)}`
          : "";
    return v_flex()
      .id("front-day")
      .cursor_pointer()
      .on_click((_e, cx) => activity(cx))
      .child(
        h_flex()
          .justify_between()
          .gap(24)
          .pb(14)
          .child(named(t, total).flex_none())
          .child(
            div()
              .min_w(0)
              .truncate()
              .text_size(TEXT)
              .line_height(LINE_TALL)
              .text_color(on?.titles.length ? t.foreground : t.muted)
              .child(says),
          ),
      )
      .child(
        dayColumns(t, "front-hours", {
          room,
          tall: 56,
          slots,
          parts: this.kept(values, hue(t, "shipped"), t),
          most,
          pointed: this.pointed,
        }),
      )
      .child(
        div()
          .relative()
          .h(24)
          .children(
            hours.flatMap(({ hour }, i) =>
              i % every
                ? []
                : [
                    div()
                      .absolute()
                      .top(7)
                      .left(slots[i].x)
                      .whitespace_nowrap()
                      .text_size(typeSize.small)
                      .line_height(SMALL_TALL)
                      .text_color(t.muted)
                      .child(hourOf(hour)),
                  ],
            ),
          ),
      );
  }
  // One list for the same day, since the chart keeps what it worked out by the list it was given (charts.js).
  // The busiest hour is in full color, and the rest in half of it.
  kept(values, color, t) {
    const key = `${color} ${t.background} ${values}`,
      top = Math.max(...values),
      isTop = (n) => n === top && top > 1;
    if (this.columnsOf?.key !== key)
      this.columnsOf = {
        key,
        parts: [
          { name: "Went live", values: values.map((n) => (isTop(n) ? 0 : n)), color: mix(t.background, color, 0.55) },
          { name: "Busiest", values: values.map((n) => (isTop(n) ? n : 0)), color },
        ],
      };
    return this.columnsOf.parts;
  }

  tries(on, items, name = "Try this", id = "front-try") {
    const { t, doc, follow } = on,
      [first, ...more] = items;
    return v_flex()
      .items_start()
      .child(named(t, name))
      .child(
        div().pt(8).text_size(typeSize.intro).line_height(INTRO_TALL).text_color(t.foreground).child(set(first.says)),
      )
      .children(
        first.link
          ? [
              div()
                .pt(14)
                .child(
                  solidButton(id, "Open it", t, (cx) => follow(first.link, doc)(cx), false, false, undefined, true),
                ),
            ]
          : [],
      )
      .children(
        more.length
          ? [
              div()
                .w_full()
                .pt(24)
                .child(this.rows(on, "try", more)),
            ]
          : [],
      );
  }
  // What was decided today: how many, and each that was decided for you with the way to change it. The rest is in Activity, so it isn't told twice.
  decided({ t, room, stacks, change, decisions }, { made, yours }) {
    const shown = made.slice(0, made.length > MADE_MOST ? MADE_MOST - 1 : MADE_MOST),
      more = made.length - shown.length,
      wide = stacks ? room : 2 * third(room) + COLUMN_GAP;
    return v_flex()
      .id("front-decided")
      .w_full()
      .max_w(wide)
      .gap(8)
      .child(named(t, decidedSays(made.length, yours)))
      .children(
        shown.map((one, i) =>
          h_flex()
            .id(`front-made-${i}`)
            .items_center()
            .gap(12)
            .child(
              h_flex()
                .flex_1()
                .min_w(0)
                .gap(10)
                .text_size(typeSize.summary)
                .line_height(SUMMARY_TALL)
                .child(div().min_w(0).truncate().text_color(t.foreground).child(set(one.title)))
                .children(
                  one.says ? [div().flex_none().max_w("45%").truncate().text_color(t.muted).child(set(one.says))] : [],
                ),
            )
            // Off HQ's list since, so only its doc has it.
            .children(
              one.gone && !one.path
                ? []
                : [
                    textButton(
                      `front-change-${i}`,
                      one.gone ? "Open" : "Change",
                      t,
                      (cx) => change(one, cx),
                      null,
                      true,
                    ).flex_none(),
                  ],
            ),
        ),
      )
      .children(
        more || yours
          ? [
              hung(textButton("front-decisions", restSays(more, yours, made.length), t, decisions, null, true))
                .self_start()
                .text_color(t.muted),
            ]
          : [],
      );
  }
  // A few lines under a name. One with a link goes there.
  lines(on, name, id, items) {
    return v_flex()
      .gap(8)
      .child(named(on.t, name))
      .child(this.rows(on, id, items));
  }
  rows(on, id, items) {
    return v_flex()
      .gap(6)
      .max_w(720) // As wide as a line is read at.
      .children(
        items.map((one, i) =>
          this.line(
            on,
            `front-line-${id}-${i}`,
            one,
            div().text_size(typeSize.summary).line_height(SUMMARY_TALL).text_color(on.t.foreground),
          ),
        ),
      );
  }
  line({ t, doc, follow, inbox }, key, { says, link, question }, el) {
    return (
      link || question
        ? el
            .id(key)
            .map(lightsWords(t, key, { x: 8, y: 3 }))
            .on_click((_e, cx) => (question ? inbox(question) : follow(link, doc)(cx)))
        : el
    ).child(set(says));
  }
  // The one thing its retro has for you, which ends the page: what to do, and under it why.
  tip(on, tips) {
    const { t } = on,
      { title, rest } = headlineOf(tips[0].says),
      // Written as one line its first sentence still is what's read first.
      isOne = tips.length === 1 && rest,
      first = isOne ? { ...tips[0], says: ended(title) } : tips[0],
      more = isOne ? [{ says: rest, link: null }] : tips.slice(1);
    return v_flex()
      .gap(8)
      .max_w(640)
      .child(named(t, TIP))
      .child(
        this.line(
          on,
          "front-tip",
          first,
          div().text_size(typeSize.intro).line_height(INTRO_TALL).text_color(t.foreground),
        ),
      )
      .children(
        more.map((one, i) =>
          this.line(
            on,
            `front-tip-${i}`,
            one,
            div().text_size(typeSize.summary).line_height(SUMMARY_TALL).text_color(t.muted),
          ),
        ),
      );
  }
  // What's under way. Alone in its row it has two columns, so the titles have the page's width and not a third of it.
  way(on, isAlone = false) {
    const { t, front, doc, follow, face, home, room, stacks } = on,
      wide = isAlone && !stacks ? Math.floor((room - COLUMN_GAP) / 2) : null,
      column = (wide ?? (stacks ? room : room < THIRDS ? (room - PART) / 2 : third(room))) - 26,
      work = on.working,
      more = this.moreOn(on);
    const all = work.map(({ title, by, link, change, app: live }, i) => {
        const id = `front-way-${i}`,
          app = live ?? (by ? face(by) : null),
          size = app && on.early ? 30 : 14,
          slot = on.early && work.some(({ app: its, by: whose }) => its || whose) ? 30 : 14; // So all their words line up.
        return h_flex()
          .id(id)
          .items_start()
          .gap(12)
          .mx(-8) // Its highlight has room at both sides, as on Home, and its words stay in line with the rest.
          .px(8)
          .when(wide !== null, (el) => el.w(wide + 16))
          .py(5)
          .rounded(lookOf(t).corner)
          .cursor_pointer()
          .map(lights(t, id))
          .on_click((_e, cx) => (change ? openChange(change) : link ? follow(link, doc)(cx) : home(cx)))
          .child(
            div()
              .w(slot)
              .h(size)
              .mt(3)
              .flex_none()
              .flex()
              .items_center()
              .justify_center()
              .child(
                size === 30 && isDrawn(app.animal)
                  ? drawAnimal(app.animal, "works", size)
                  : app?.icon || isDrawn(app?.animal)
                    ? programMark(app, size, t.muted)
                    : div().size(5).rounded_full().bg(t.dim),
              ),
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .children(by && on.early && title !== called(by) ? [named(t, called(by))] : [])
              .child(
                div()
                  .text_size(typeSize.summary)
                  .line_height(SUMMARY_TALL)
                  .text_color(t.foreground)
                  .child(set(within(title, typeSize.summary, column, 2))),
              ),
          );
      }),
      rows =
        wide === null
          ? all
          : all.flatMap((one, i) =>
              i % 2
                ? []
                : [
                    h_flex()
                      .items_start()
                      .gap(COLUMN_GAP)
                      .children(all.slice(i, i + 2)),
                  ],
            );
    return v_flex()
      .gap(8)
      .when(Boolean(!on.isBlock && (on.plan || on.hasNews || on.questions.length)), (el) =>
        el.child(named(t, "On its way")),
      )
      .child(v_flex().children(rows))
      .children(
        more > 0 ? [hung(textButton("front-way-more", `${more} more on Home`, t, home, null, true)).self_start()] : [],
      );
  }
  // The day before, as the start of its own page.
  before(on, { day, title, picture: whole }) {
    const { t, openDay, stacks } = on,
      picture = seenOf(on.front.day ? clearOf(whole) : whole, true),
      wide = stacks ? 132 : 208,
      its = picture ? this.picture(on, "before", picture, title, wide, Math.round(wide * SHAPE)) : null;
    return v_flex().child(
      h_flex()
        .items_center()
        .gap(20)
        .children(its ? [its] : [])
        .child(
          v_flex()
            .id("front-before")
            .flex_1()
            .min_w(0)
            .gap(4)
            .mx(-8)
            .px(8)
            .py(8)
            .rounded(lookOf(t).corner)
            .cursor_pointer()
            .map(lights(t, "front-before"))
            .on_click((_e, cx) => openDay(day, cx))
            .child(named(t, leftOff(day, this.at ? on.doc.at : undefined)))
            .child(titled(div(), typeSize.heading).text_color(t.foreground).child(set(title))),
        ),
    );
  }
  // At the page's end, the way to the same as plain text, and back from it. Each is read from its top (`toTop`), as they're of other lengths.
  // Where something else brought the text, like a find, that has its own way back.
  turn(t, doc, isFront, toTop) {
    const isText = !isFront;
    if (isText && !this.isText(doc)) return null;
    return hung(
      textButton(
        "front-text",
        isText ? "Back to the front page" : "Read as plain text",
        t,
        (cx) => {
          this.asText(!isText, cx);
          toTop(cx);
        },
        null,
        true,
      ),
    )
      .self_start()
      .text_color(t.muted);
  }
}
