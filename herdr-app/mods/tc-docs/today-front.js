// The front page Docs draws of Today and of the days before it, from what bin/today.mjs keeps in the file (shared/today-front.js has what that is,
// and which part comes first at each hour). How large a thing is says how much it matters: one story large, three small, and the rest as lines.
//
// It's drawn in place of the doc's own parts, in the same page: its foot, its bar and its keys are the doc's. Finding in the doc, a question, a comment on a
// part of it, and "Read as plain text" bring the parts back (`frontOn` in main.js).

import { h_flex, v_flex } from "gpui-base";
import { div, image } from "gpui-kit";
import { count, longDay } from "./shared/format.js";
import { Pointed, dayColumns, hue } from "./shared/charts.js";
import { isVideo, splitBlocks } from "./shared/markdown.js";
import { hung, solidButton, textButton } from "./shared/buttons.js";
import { TEXT, isDark, lookOf, mix, typeSize, textStyle } from "./shared/look.js";
import { evenLines, textEm, wordLines } from "./shared/lines.js";
import { lights, lightsWords, loadedIn } from "./shared/motion.js";
import { boxEdge, cornersOver, pictureBlock } from "./shared/page.js";
import { pretty } from "./shared/pretty.js";
import { curly } from "./shared/quotes.js";
import { programMark } from "./shared/program-mark.js";
import { AWAY, ORDER, STARTS, TOLD, busiest, hoursOf, linesUnder, partOfDay } from "./shared/today-front.js";

export const WIDE = 1040; // As wide as it gets, so a line of the headline is still one glance.
const STACKS = 560, // Narrower than this, what stands side by side goes one under another.
  PART = 48, // Between two parts, and between the two in one row.
  CLOSE = 32, // Between the first story and those under it, which are one thing,
  APART = 64, // and between what went live and what to do with it.
  THIRDS = 800, // As wide as this it's set in three columns, which every row keeps.
  SHAPE = 9 / 16,
  SERIF = "Literata"; // The headline's, and nothing's but a headline.
const REST_MS = 180_000; // Nobody pressed or scrolled for this long, so nobody is reading and it can change.
const AHEAD = 0.5; // How far past the view a picture is read, as a share of it.
const QUIET = "today.text"; // Whether you read it as plain text.
const COLUMN_GAP = 24;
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
  el
    .font_family(SERIF)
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
  div().text_size(px).line_height(1.5).text_color(t.muted).child(set(words));
// As much of some words as fits `most` lines of a column `room` wide, so one long title doesn't push the rest of the page away.
const within = (words, px, room, most) => wordLines(words, px, room, most).join(" ");
const named = (t, words) => div().text_size(TEXT).line_height("20px").text_color(t.muted).child(words);
const hourOf = (hour) => `${hour % 12 || 12}${hour < 12 ? "am" : "pm"}`;
const list = (items) => (items.length ? items : null);

// What a page says over everything, as { title, under, of }: HQ's own line, or else its first story, and `of` is that story's id. In the
// morning it's what the night brought, so the headline and the large picture under it are always of one thing.
export function headOf(front, phase) {
  const live = front.went.length,
    { night } = front,
    slept =
      phase === "morning" && night?.shipped
        ? `While you slept, ${night.shipped === 1 ? "one thing" : `${night.shipped} things`} went live.`
        : null,
    [lead] = storiesOn(front, phase);
  if (slept && lead && night.stories?.[0]?.id === lead.id) return { title: lead.title, under: slept, of: lead.id };
  if (front.says) return { title: front.says.title, under: slept ?? front.says.rest };
  const things = `${live === 1 ? "One thing" : `${live} things`} went live${phase === "past" ? "" : " today"}`;
  if (live && lead) return { title: lead.title, under: slept ?? `${things}.`, of: lead.id };
  if (phase === "past") return { title: live ? things : "A quiet day", under: "" };
  if (live) return { title: things, under: slept ?? "" };
  if (slept) return { title: slept.replace(/\.$/, ""), under: "" };
  if (front.under_way)
    return {
      title: "Nothing is live yet today",
      under: `${count(front.under_way, "thing is", "things are")} on the way.`,
    };
  return { title: phase === "night" ? "A quiet day" : "Nothing yet today", under: "" };
}
// In the morning it's what went live in the night that leads, and what did since comes after it.
export function storiesOn(front, phase) {
  const first = phase === "morning" ? (front.night?.stories ?? []) : [],
    known = new Set(first.map(({ id }) => id));
  return [...first, ...front.stories.filter(({ id }) => !known.has(id))].slice(0, TOLD);
}

export class TodayFront {
  constructor() {
    this.held = null; // What it's drawn from while someone looks: { key, hash, front, phase, body }.
    this.tall = new Map(); // How tall each part was, by its name.
    this.asked = new Set(); // The pictures that were near enough to be read.
    this.order = []; // The parts as they're drawn, each with its pictures.
    this.pointed = new Pointed((cx) => cx.notify());
    this.touched = 0;
    this.waiting = null; // How many Home has waiting, as it was drawn.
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
  of(doc, isPast) {
    const { held } = this,
      now = Date.now(),
      phase = isPast ? "past" : (this.at ?? partOfDay(now));
    if (held?.key === doc.key && held.hash === doc.hash && held.phase === phase) return held;
    // Another day's page is never held back, since the one that's held is over.
    if (held?.key === doc.key && held.title === doc.title && doc.front && !this.at && now - this.touched < REST_MS)
      return held;
    if (held?.key !== doc.key) {
      this.tall.clear();
      this.asked.clear();
      this.touched = now;
    }
    this.held = doc.front && {
      key: doc.key,
      hash: doc.hash,
      phase,
      front: doc.front,
      body: doc.body,
      title: doc.title,
    };
    return this.held;
  }
  // Whether it would be drawn otherwise than it is, or hasn't been since it was last out of sight.
  isOld(doc, isPast) {
    const was = this.held;
    return !was || (was.key === doc.key && this.of(doc, isPast) !== was);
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
      this.beside = { key, doc: { ...doc, tldr: null, blocks: splitBlocks(line) } };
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
  // Reads the pictures that are near the view, and says whether one is new to it. `y` is how far down the page is.
  near(y, tall) {
    const tops = this.tops();
    if (y !== this.y) this.touch(); // Whatever scrolled it: a wheel, a key or the bar.
    this.y = y;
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

  // `on` is the page's own: { width, height, y, scroll, picture, enlarge, follow, story, home, activity, openDay, face, pair, arrived, cx }.
  draw(t, doc, held, on) {
    const pad = on.width < 700 ? 24 : 40,
      room = Math.min(WIDE, on.width - 2 * pad),
      { front, phase } = held,
      head = headOf(front, phase),
      its = { ...on, t, doc, front, phase, room, stacks: room < STACKS, head },
      lines = (name) => linesUnder(held.body, name),
      [lead, ...small] = storiesOn(front, phase),
      isPast = phase === "past";
    const away = lines(AWAY),
      tries = isPast ? [] : lines("Worth trying now"),
      reads = isPast ? [] : lines("When you have a few minutes"),
      plans = isPast ? [] : lines("What I'd do tomorrow");
    const parts = {
      lead: lead &&
        !(head.of === lead.id && !lead.picture) && {
          // With no picture the headline has said all of it.
          guess: 640,
          pictures: lead.picture ? this.srcs(t, lead.picture) : [],
          el: () => this.lead(its, lead),
        },
      stories: list(small) && {
        guess: 280,
        pictures: small.flatMap(({ picture }) => (picture ? [this.src(t, picture.small ?? picture)] : [])),
        el: () => this.small(its, small),
      },
      decided: !isPast &&
        on.decided?.made.length + on.decided?.yours > 0 && { guess: 150, el: () => this.decided(its, on.decided) },
      hours: front.went.length > 0 && { guess: 130, el: () => this.hours(its) },
      try: list(tries) && { guess: 160, el: () => this.tries(its, tries) },
      read: list(reads) && { guess: 90, el: () => this.lines(its, "When you have a few minutes", "read", reads) },
      tomorrow: list(plans) && { guess: 90, el: () => this.lines(its, "Tomorrow", "tomorrow", plans) },
      first: front.before?.next && {
        guess: 90,
        // On a day with nothing to try it's the one thing to do, so it has the button.
        el: () =>
          tries.some(({ link }) => link)
            ? this.lines(its, "First today", "first", [front.before.next])
            : this.tries(its, [front.before.next], "First today", "front-first"),
      },
      way: !isPast && list(front.working) && { guess: 160, el: () => this.way(its) },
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
            ? parts[names[0]].el()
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
    const before = front.before?.title && {
      id: "before",
      guess: 150,
      pictures: front.before.picture ? [this.src(t, front.before.picture)] : [],
      el: () => this.before(its, front.before),
    };
    this.order = [
      { id: "head", guess: 220, pictures: [], el: () => this.head(its, held.title) },
      ...(away.length ? [{ id: "away", guess: 150, pictures: [], el: () => this.lines(its, AWAY, "away", away) }] : []),
      ...rows,
      ...(before ? [before] : []),
    ];
    for (const [i, one] of this.order.entries()) {
      const had = this.order[i - 1]?.id;
      one.gap = !i ? 0 : had === "lead" && one.id === "stories" ? CLOSE : had === "stories" ? APART : PART;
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

  // ---- its parts

  head(on, title) {
    const { t, front, phase, room, home, head, waiting } = on,
      { title: words, under } = head,
      [lead] = storiesOn(front, phase),
      isStory = Boolean(head.of),
      most = room >= 900 ? typeSize.front : room >= 640 ? typeSize.frontNarrow : typeSize.title,
      big = textEm(words) > 40 ? Math.round(most * 0.75) : most, // A long one is set smaller, so it stays a headline and not the page.
      small = most >= typeSize.frontNarrow ? typeSize.intro : typeSize.summary,
      says = isStory && !lead.picture ? [lead.says, under].filter(Boolean).join(" ") : under,
      // Home counts a stuck agent too, which the file knows nothing of, so the number is Home's own.
      waits =
        phase === "past"
          ? ""
          : waiting
            ? `${count(waiting, "waits", "wait")} for you on Home`
            : waiting === null && front.waits
              ? "Something waits for you on Home"
              : "";
    return v_flex()
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(16)
          .child(named(t, title.replace(/^Today, /, "")))
          .children(
            waits
              ? [
                  h_flex()
                    .id("front-waits")
                    .flex_none()
                    .items_center()
                    .text_size(TEXT)
                    .line_height("20px")
                    .map(textStyle.label)
                    .text_color(t.foreground)
                    .map(lightsWords(t, "front-waits"))
                    .on_click((_e, cx) => home(cx))
                    .child(waits),
                ]
              : [],
          ),
      )
      .child(
        div()
          .pt((most >= 52 ? 20 : 14) - 6)
          .child(
            evenly(
              isStory ? this.words(on, "front-headline", lead, div().self_start()) : div().py(6),
              within(words, big, Math.min(room, big * 18), 3),
              big,
              Math.min(room, big * 18),
            ).text_color(t.foreground),
          ),
      )
      .when(Boolean(says), (el) =>
        el.child(
          said(t, within(says, small, Math.min(640, room), 3), small)
            .pt(8)
            .max_w(640),
        ),
      );
  }

  src(t, picture) {
    return !isDark(t) && picture.light ? picture.light : picture.src;
  }
  srcs(t, picture) {
    return [picture.was, this.src(t, picture)].filter(Boolean);
  }
  // A picture `wide` by `high`: as much of its top as fits, or all of it on a ground of its own where it's too small to fill that.
  picture({ t, doc, picture, copy, enlarge, arrived, cx }, id, its, title, wide, high, isSmall = true) {
    const src = this.src(t, its),
      found = this.asked.has(src) ? picture(src, doc, cx) : null,
      size = found?.size ?? (its.size && { width: its.size[0], height: its.size[1] });
    // Only the first read has `loading`. Keep the text in place while a missing picture is checked again.
    if (found && !found.path && !found.loading) return null;
    const fills = !size || size.width >= wide * 0.85,
      scale = !size
        ? 1
        : fills
          ? Math.max(wide / size.width, high / size.height)
          : Math.min(1, (wide - 48) / size.width, (high - 48) / size.height),
      [w, h] = size ? [Math.round(size.width * scale), Math.round(size.height * scale)] : [wide, high],
      down = fills ? 0 : Math.round((high - h) / 2),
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
    const drawn = found?.path && (isSmall ? copy(found.path, size, w, h, cx) : found.path);
    if (!drawn) return box.child(pictureBlock(t, key, wide, high, Boolean(found?.slow)));
    return box
      .cursor_pointer()
      .when(enlarge.away === key, (el) => el.opacity(0)) // It's on its way out of here or back, and would be there twice.
      .on_mouse_down("left", (e) =>
        enlarge.from(e.bounds, { left: Math.round((wide - w) / 2), top: down, width: w, height: h }),
      )
      .on_click((_e, cx) => enlarge.open({ path: found.path, size, alt: title, id: key, src }, doc, cx))
      .child(
        loadedIn(
          div()
            .absolute()
            .left(Math.round((wide - w) / 2))
            .top(down),
          `${key}-in`,
          arrived(src),
        ).child(
          image(drawn)
            .w(w)
            .h(h)
            .when(!fills, (el) => el.rounded(lookOf(t).corner)),
        ),
      )
      .children(cornersOver(t))
      .child(boxEdge(t));
  }
  // A story's words, which lead to its doc, or to its place in Activity where it has none.
  words({ t, doc, follow, story }, id, one, el) {
    const goes = one.link ? follow(one.link, doc) : (cx) => story(one.id, cx);
    return el
      .id(id)
      .mx(-8)
      .px(8)
      .py(6)
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => goes(cx));
  }
  lead(on, one) {
    const { t, room, height, pair, head } = on,
      { picture } = one,
      size = picture?.size ?? [16, 9],
      highAt = (wide) => Math.round((wide * size[1]) / size[0]),
      most = Math.max(260, Math.min(600, height - ABOVE)),
      // Where the window is too short for all of it, it takes two of the three columns, with its words in the third.
      isBeside = Boolean(picture) && room >= THIRDS && highAt(room) > most,
      wide = isBeside ? 2 * third(room) + COLUMN_GAP : room,
      high = Math.min(isBeside ? Math.max(most, 400) : most, highAt(wide)),
      own =
        picture && (picture.was || isVideo(picture.src)) && this.srcs(t, picture).every((src) => this.asked.has(src)),
      // One you drag or play is of use only when all of it shows, so it's as wide as its height leaves it.
      shown = own
        ? pair(picture, isBeside ? wide : Math.min(room, Math.max(480, Math.round((most * size[0]) / size[1]))))
        : null,
      drawn = shown ?? (picture && this.picture(on, "lead", picture, one.title, wide, high, false)),
      isTold = head.of === one.id, // The headline has its title.
      column = drawn && isBeside ? third(room) : Math.min(room, 720),
      storySize = room >= 640 ? typeSize.story : typeSize.storyNarrow;
    if (drawn && !shown) on.filled({ wide, high });
    if (isTold && !one.says) return shown ? div().my(-12).child(shown) : (drawn ?? div());
    // With nothing to show, its words are what's large.
    const seen = shown ? div().flex_none().my(-12).child(shown) : drawn; // A doc's own part brings the room it has between two others.
    return (drawn && isBeside ? h_flex().items_start().gap(COLUMN_GAP) : v_flex().gap(12))
      .children(seen ? [seen] : [div().w_full().h(1).bg(lookOf(t).rule)])
      .child(
        this.words(
          on,
          "front-story-lead",
          one,
          v_flex()
            .gap(drawn ? 4 : 10)
            .max_w(column)
            .when(!(drawn && isBeside), (el) => el.self_start())
            .when(Boolean(drawn && isBeside), (el) => el.flex_1().min_w(0).mt(-6))
            .children(
              isTold
                ? []
                : [
                    drawn
                      ? div()
                          .text_size(typeSize.feature)
                          .line_height(1.3)
                          .map(textStyle.title)
                          .text_color(t.foreground)
                          .child(set(within(one.title, typeSize.feature, column, isBeside ? 4 : 2)))
                      : titled(div(), storySize)
                          .text_color(t.foreground)
                          .child(set(within(one.title, storySize, column, 3))),
                  ],
            )
            .children(one.says ? [said(t, one.says)] : []),
        ),
      );
  }
  small(on, stories) {
    const { t, room, stacks } = on,
      gap = room < 800 ? 16 : COLUMN_GAP,
      wide = stacks ? 132 : room < THIRDS ? Math.floor((room - gap * 2) / 3) : third(room),
      high = Math.round(wide * SHAPE);
    const drawn = stories.map((one, i) => {
      const its = one.picture?.small ?? one.picture;
      return its && !isVideo(its.src) ? this.picture(on, `${i}`, its, one.title, wide, high) : null;
    });
    const some = drawn.some(Boolean);
    const words = (one, i, isSet, some) =>
      this.words(
        on,
        `front-story-${i}`,
        one,
        v_flex()
          .gap(isSet ? 8 : 2)
          .children(
            isSet && some
              ? []
              : [
                  isSet
                    ? titled(div(), typeSize.feature)
                        .text_color(t.foreground)
                        .child(set(within(one.title, typeSize.feature, wide, 4)))
                    : div()
                        .text_size(typeSize.summary)
                        .line_height(1.4)
                        .map(textStyle.name)
                        .text_color(t.foreground)
                        .child(set(within(one.title, typeSize.summary, stacks ? room - 148 : wide, 3))),
                ],
          )
          .children(
            one.says ? [said(t, within(one.says, typeSize.lead, stacks ? room - 148 : wide, 2), typeSize.lead)] : [],
          ),
      );
    if (stacks)
      return v_flex()
        .gap(16)
        .children(
          stories.map((one, i) =>
            h_flex()
              .items_start()
              .gap(16)
              .children(drawn[i] ? [drawn[i]] : [])
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .child(words(one, i, false)),
              ),
          ),
        );
    return h_flex()
      .items_start()
      .gap(gap)
      .children(
        stories.map((one, i) =>
          v_flex()
            .w(wide)
            .flex_none()
            .gap(8)
            // Where the ones beside it have a picture, one with none has its title on a quiet ground of that size, so the row keeps its shape.
            .children(drawn[i] ? [drawn[i]] : some ? [this.plate(on, one, i, wide, high)] : [])
            .children(some && !drawn[i] && !one.says ? [] : [words(one, i, !drawn[i], some)]),
        ),
      );
  }

  plate(on, one, i, wide, high) {
    const { t, doc, follow, story } = on;
    return v_flex()
      .id(`front-plate-${i}`)
      .w(wide)
      .h(high)
      .flex_none()
      .justify_end()
      .p(16)
      .rounded(lookOf(t).box)
      .bg(mix(t.background, t.foreground, 0.04))
      .cursor_pointer()
      .hover((s) => s.bg(mix(t.background, t.foreground, 0.07)))
      .on_click((_e, cx) => (one.link ? follow(one.link, doc) : (cx) => story(one.id, cx))(cx))
      .child(
        titled(div(), typeSize.subheading)
          .text_color(t.foreground)
          .child(set(within(one.title, typeSize.subheading, wide - 32, 3))),
      );
  }

  // The day, hour by hour: a column for each, as tall as what went live in it.
  hours({ t, front, phase, room, activity }) {
    const hours = hoursOf(front.went),
      live = front.went.length,
      step = room / 24,
      thick = room < 640 ? 6 : 8, // Thin, so the strip is a quiet mark of the day under its stories, and not a block of green.
      slots = hours.map((_, i) => ({ x: Math.round(i * step), w: thick })),
      values = hours.map(({ titles }) => titles.length),
      most = Math.max(4, ...values),
      top = busiest(hours),
      at = this.pointed.over === "front-hours" ? this.pointed.at : null,
      on = at === null ? null : hours[at],
      every = room < 640 ? 6 : 3,
      last = values.findLastIndex(Boolean),
      clock = this.at ? last + 1 : (new Date().getHours() - STARTS + 24) % 24,
      now = phase === "past" ? 24 : Math.min(23, Math.max(clock, last)); // The rest of the day is empty since it hasn't been.
    const total = `${live} went live${phase === "past" ? "" : " today"}`,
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
              .line_height("20px")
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
              i !== now && (i % every || i > now - 2)
                ? []
                : [
                    div()
                      .absolute()
                      .top(7)
                      .left(i === now ? Math.min(slots[i].x, room - 28) : slots[i].x)
                      .whitespace_nowrap()
                      .text_size(typeSize.small)
                      .line_height("16px")
                      .text_color(i === now ? t.foreground : t.muted)
                      .child(i === now ? "Now" : hourOf(hour)),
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
      .child(div().pt(8).text_size(typeSize.intro).line_height(1.45).text_color(t.foreground).child(set(first.says)))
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
                .child(this.rows(on, "try", more.slice(0, 2))),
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
                .line_height("24px")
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
      .child(this.rows(on, id, items.slice(0, 3)));
  }
  rows({ t, doc, follow }, id, items) {
    return v_flex()
      .gap(6)
      .children(
        items.map(({ says, link }, i) => {
          const el = div().text_size(typeSize.summary).line_height(1.5).text_color(t.foreground),
            key = `front-line-${id}-${i}`;
          return (
            link
              ? el
                  .id(key)
                  .map(lightsWords(t, key, { x: 8, y: 3 }))
                  .on_click((_e, cx) => follow(link, doc)(cx))
              : el
          ).child(set(says));
        }),
      );
  }
  way(on) {
    const { t, front, doc, follow, face, home, room, stacks } = on,
      column = (stacks ? room : room < THIRDS ? (room - PART) / 2 : third(room)) - 26,
      more = front.under_way - front.working.length;
    return v_flex()
      .gap(8)
      .child(named(t, "On its way"))
      .child(
        v_flex().children(
          front.working.map(({ title, by, link }, i) => {
            const id = `front-way-${i}`,
              app = by ? face(by) : null;
            return h_flex()
              .id(id)
              .items_start()
              .gap(12)
              .mx(-8)
              .px(8)
              .py(5)
              .rounded(lookOf(t).corner)
              .cursor_pointer()
              .map(lights(t, id))
              .on_click((_e, cx) => (link ? follow(link, doc)(cx) : home(cx)))
              .child(
                div()
                  .size(14)
                  .mt(3)
                  .flex_none()
                  .flex()
                  .items_center()
                  .justify_center()
                  .child(app ? programMark(app, 14, t.muted) : div().size(5).rounded_full().bg(t.dim)),
              )
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .text_size(typeSize.summary)
                  .line_height(1.5)
                  .text_color(t.foreground)
                  .child(set(within(title, typeSize.summary, column, 2))),
              );
          }),
        ),
      )
      .children(
        more > 0
          ? [
              hung(textButton("front-way-more", `${more} more on Home`, t, home, null, true))
                .self_start()
                .text_color(t.muted),
            ]
          : [],
      );
  }
  // The day before, as the start of its own page.
  before(on, { day, title, picture }) {
    const { t, openDay, stacks, phase } = on,
      wide = stacks ? 132 : 208,
      its =
        picture && !isVideo(picture.src)
          ? this.picture(on, "before", picture, title, wide, Math.round(wide * SHAPE))
          : null,
      [year, month, date] = day.split("-").map(Number),
      then = new Date(year, month - 1, date, 12),
      is = new Date(Date.now() - STARTS * 3_600_000),
      isLast = phase !== "past" && Math.round((is.setHours(12, 0, 0, 0) - then.getTime()) / 86_400_000) === 1;
    return v_flex()
      .gap(28)
      .child(div().w_full().h(1).bg(lookOf(t).rule))
      .child(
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
              .child(named(t, isLast ? "Yesterday" : longDay(then.getTime())))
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
