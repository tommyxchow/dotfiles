// The rocket in HQ's row: one change to see, up to three more of yours and the rest by place.
// A change can answer several requests, and a request can go live without a change in today's log.
// So the request count goes to Home and only a row of shippedOn gets to stand for a shipment.
//
// Which change came of which request is shared/landed.js, and where in the app a change was is what Activity says (`place`, shared/stories.js), so
// this counts nothing its own way. It's all worked out by the sidebar's timer (`tick`), and the picture is copied then too, so a card opens whole.

import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { GAP } from "./parts.js";
import { fileOf, follow } from "./shared/activity-view.js";
import { AskCopies } from "./shared/ask-copies.js";
import { showFile } from "./shared/ask-picture.js";
import { NEW, unreadDot } from "./shared/changed.js";
import { lengthOn } from "./shared/clip-mark.js";
import { imageCopier } from "./shared/doc-images.js";
import { inDocs, openRequest } from "./shared/open-page.js";
import { count, thousands } from "./shared/format.js";
import { flat } from "./shared/decision.js";
import { shippedWords } from "./shared/gist.js";
import { CARD_SIDE, CardParts, ROWS_OVER, ROWS_UNDER } from "./shared/hover-card.js";
import { landedOn } from "./shared/landed.js";
import { textPx, wordLines } from "./shared/lines.js";
import { distance, ICON, TEXT, cardWidth, isDark, lookOf, mix, textStyle, typeSize } from "./shared/look.js";
import { panelKeys, isStill, lights } from "./shared/motion.js";
import { isWhole } from "./shared/open-file.js";
import { inRepo, leftOut, projectIn, usualIn } from "./shared/projects.js";
import { PlainPairs, fitsOver } from "./shared/pairs.js";
import { beforeAfter, resultIn } from "./shared/request-pictures.js";
import { isPutAway } from "./shared/request-do.js";
import { openOn } from "./shared/request-notes.js";
import { enlarges } from "./shared/saved-picture.js";
import { shippedOn } from "./shared/shipped.js";
import { inTheme } from "./shared/spot.js";
import { ASKED, ELSE, resultOf, shippedAs } from "./shared/stories.js";
import { tipOn } from "./shared/tip.js";
import { bare } from "./shared/titles.js";
import { ROCKET, drawnRows } from "./hills-crew.js";
import { CELL } from "./hills-scene.js";
import { saysOf } from "./hills-day.js";

export const SHIPPED_WIDTH = cardWidth.wide;
const ROOM = SHIPPED_WIDTH - 2 * CARD_SIDE;
// The lead and the three smaller lines under it.
const MOST = 4;
// How far a row's highlight reaches past its words, and the room over and under them.
const REACH = 6,
  PAD = 5,
  LINE = 19;
const PICTURE_HIGH = 150, // About four rows, so a tall one still leaves the words in sight.
  PAIR_HIGH = 180; // Leave room for all four sentences and what to try in half a 1080px window.
const THUMB = 48,
  THUMB_HIGH = 30;

// ---- what it says, with nothing drawn

// `last` is the report opening when a commit supplied the title. The commit itself isn't a sentence from the report.
function fromLog(entry) {
  const title = entry.title ?? "";
  if (entry.last) return shippedWords(entry.last);
  const subject = entry.change && bare(entry.change.replace(/ \(#\d+\)$/, ""));
  if (shippedAs({ title }).toLowerCase() === subject?.toLowerCase() || entry.live === "merged") return "";
  return shippedWords(`${title}\n\n${entry.more ?? ""}`);
}
const local = (links) => (links ?? []).filter(isWhole);

export function dayOfYours({ entries, asks }, now = Date.now()) {
  const rows = shippedOn(entries, now),
    live = landedOn(entries, asks, now)
      .asked.filter(({ ask }) => ask.stands === "live")
      .sort((a, b) => b.ask.went - a.ask.went),
    // A nearby close can be from yesterday. Only today's counted row supplies the report and destination.
    mine = live.filter(({ its }) => its.length).map(({ ask, its }) => lineOf(its[0], ask));
  const waiting = asks
    .filter((ask) => ask.stands === "needs-you" && ask.steps?.[0]?.trim() && Number.isInteger(ask.number))
    .sort((a, b) => a.went - b.went || a.number - b.number);
  const matched = new Set(mine.map((one) => one.row)),
    others = rows.filter((row) => !matched.has(row)).map((row) => lineOf(row)),
    candidates = [...mine, ...others],
    leads = mine.length ? mine : others,
    pictures = leads.filter(pictureIn),
    pair = pictures.find(sidesOf),
    illustrated = (pair ? [pair, ...pictures.filter((one) => one !== pair)] : pictures).slice(0, MOST),
    reports = [...new Set([...candidates.slice(0, MOST), ...illustrated].map((one) => one.entry))].filter(
      (entry) => entry.report,
    );
  return { candidates, leads, illustrated, reports, rows, requests: live.length, waiting };
}
function lineOf(row, ask = null) {
  const { entry } = row;
  return {
    id: ask ? `ask-${ask.number}` : String(entry.id),
    asked: Boolean(ask),
    at: ask?.went ?? entry.at,
    on: ask?.on,
    words: shippedWords(ask?.said, { request: true }),
    title: shippedWords(ask?.title),
    outcome: shippedWords(ask?.more),
    logged: fromLog(entry),
    entry,
    links: local([...(ask?.links ?? []), ...(entry.links ?? [])]),
    row,
  };
}
// A place comes from Activity. Its shipped view can show the whole list, but has no filter by place.
const PLACES_MOST = 3;
export function moreSays(rest, isAll, placeOf, fits) {
  const many = new Map();
  for (const { entry } of rest) {
    const place = placeOf(entry);
    if (place && place !== ELSE && place !== ASKED) many.set(place, (many.get(place) ?? 0) + 1);
  }
  const places = [...many].sort((a, b) => b[1] - a[1]);
  const more = isAll ? "" : "more ";
  for (let n = Math.min(PLACES_MOST, places.length); n > 0; n--) {
    const some = places.slice(0, n),
      left = rest.length - some.reduce((sum, [, count]) => sum + count, 0),
      words = [
        ...some.map(([place, n], i) => `${thousands(n)} ${i ? "" : more}${place === "Home" ? "on" : "in"} ${place}`),
        ...(left ? [`${thousands(left)} elsewhere`] : []),
      ].join(", ");
    if (fits(words)) return words;
  }
  return count(rest.length, `${more}change`);
}

// ---- what it keeps

const COPIES = "shipped-images",
  copy = imageCopier(COPIES);
const LOOKED = "shipped.looked", // localStorage: when the card was last opened.
  LAUNCHES_MS = 350, // The card has come in by then.
  AGAIN_MS = 60_000; // How often a picture that wasn't there is looked for again.
export class WhatShipped {
  constructor() {
    this.gists = null;
    this.pictures = new AskCopies(COPIES, copy, { high: 2 * PAIR_HIGH, wide: 2 * ROOM });
    this.look = { nth: null, since: null, at: Number(localStorage.getItem(LOOKED)) || null };
    this.rocket = { nth: null, isUp: false };
    this.of = null; // What `day` was worked out from.
    this.pictured = "";
  }
  // Again only once the log says something else, or it's another day.
  day({ entries, asks, made }) {
    const today = new Date().toDateString(),
      was = this.of;
    if (was?.entries !== entries || was.asks !== asks || was.made !== made || was.today !== today) {
      const places = new Map((made ?? []).flatMap(({ place, entries }) => entries.map((entry) => [entry.id, place])));
      this.of = { entries, asks, made, today, is: { ...dayOfYours({ entries, asks }), places } };
    }
    return this.of.is;
  }
  // A picture's copy for the theme on now, or null while there's none, and for a file Herdr can't draw.
  copyOf(picture, t) {
    if (picture?.saved) {
      const { image, width, height } = inTheme(picture.saved, picture.small ? "small" : "big", isDark(t));
      return { path: image, size: { width, height } };
    }
    const copy = picture && this.pictures.of(picture, t);
    return copy?.path && copy.size && !copy.gone ? copy : null;
  }
  // The copies of a before and an after that can lie over each other, or null.
  pairOf(sides, t) {
    const both = sides?.map((one) => this.copyOf(one, t)) ?? [];
    return both.length && both.every(Boolean) && fitsOver({ sides: true, all: [0, 1] }, (i) => both[i])
      ? both.map((copy, i) => ({ ...copy, file: sides[i].file }))
      : null;
  }
  // By the timer, and never in a draw. `nth` is which opening of the card is up, or null.
  tick(log, nth, cx) {
    const { illustrated, reports } = this.day(log),
      wants = illustrated.flatMap((one) => {
        const first = pictureOf(one),
          sides = sidesOf(one) ?? [];
        return [first, ...sides.filter(({ file }) => file !== first.file)];
      }),
      key = [Math.floor(Date.now() / AGAIN_MS), ...wants.map(({ file, at }) => `${file} ${at}`)].join();
    this.gists?.want(reports);
    if (key !== this.pictured) {
      this.pictured = key;
      this.pictures.ready(
        wants.map((picture) => ({ picture })),
        cx,
      );
    }
    if (nth === null || this.look.nth === nth) return;
    this.look = { nth, since: this.look.at, at: Date.now() };
    localStorage.setItem(LOOKED, String(this.look.at));
  }
  // What the card has as it opens, which it keeps for as long as it's up.
  opened(t, log, nth, width = SHIPPED_WIDTH) {
    const day = this.day(log),
      room = width - 2 * CARD_SIDE,
      pairIn = (one) => (this.pairOf(sidesOf(one), t) ? sidesOf(one) : null),
      // The result linked from the request, or the picture saved with the entry's report.
      resultPicture = (one, small = false) => {
        const link = pictureIn(one);
        if (link && this.copyOf(pictureOf(one, link), t)) return pictureOf(one, link);
        const saved = this.gists?.forShipped(one.entry)?.picture;
        return saved ? { saved, small, file: saved.full ?? null } : null;
      },
      { candidates, leads } = day,
      lead = leads.find(pairIn) ?? leads.find((one) => resultPicture(one)),
      yours = [],
      shown = new Set();
    for (const one of lead ? [lead, ...candidates] : candidates) {
      if (!one.asked && yours.length) break;
      if (shown.has(one.row)) continue;
      const small = Boolean(yours.length),
        thumb = small && resultPicture(one, true),
        available = room - (thumb ? THUMB + GAP : 0),
        fits = (words) =>
          words &&
          !wordLines(words, small ? TEXT : typeSize.summary, available, small ? 2 : 3)
            .at(-1)
            ?.endsWith("…"),
        result = [one.outcome, this.gists?.forShipped(one.entry)?.news, one.logged].find(
          (words) => fits(words) && resultOf(words),
        ),
        words = result || [one.words, one.title].find(fits);
      if (!words) continue;
      yours.push({ ...one, words, thumb });
      shown.add(one.row);
      if (yours.length === MOST) break;
    }
    // With no usable request or report, name today's changes in the same order as Activity.
    if (!yours.length) {
      for (const row of day.rows.slice(0, MOST)) {
        const words = wordLines(row.words, yours.length ? TEXT : typeSize.summary, room, yours.length ? 2 : 3);
        yours.push({ ...lineOf(row), words: words.join(" ") });
        shown.add(row);
      }
    }
    const sides = yours.length ? pairIn(yours[0]) : null;
    return {
      count: day.rows.length,
      requests: day.requests,
      next: day.waiting.find((ask) => !isPutAway(ask) && !openOn(ask.number)),
      yours,
      rest: day.rows.filter((row) => !shown.has(row)),
      places: day.places,
      picture: sides ? sides[0] : yours.length ? resultPicture(yours[0]) : null,
      sides,
      since: this.look.nth === nth ? this.look.since : this.look.at,
    };
  }

  // Whether the rocket is up on the card that's open for the `nth` time. It goes up as that comes.
  launched(nth, cx, redraw) {
    if (this.rocket.nth !== nth) this.launch(nth, cx, redraw);
    return this.rocket.isUp || isStill();
  }
  launch(nth, cx, redraw) {
    const mine = (this.rocket = { nth, isUp: false });
    cx.timer.after(LAUNCHES_MS, (cx) => {
      mine.isUp = true;
      if (this.rocket === mine) redraw(cx);
    });
  }
}
const pictureIn = ({ links }) => resultIn(links),
  pictureOf = (one, link = pictureIn(one)) => ({ file: fileOf(link), at: one.at }),
  // Its before and its after, where it came with both.
  sidesOf = (one) => beforeAfter(one.links)?.map((link) => pictureOf(one, link)) ?? null;

// `all` is for one that has every project's things, as the card has, whichever project the pages are on.
const ON_HOME = { command: "tc-docs.page=home", all: true };
// Only a named destination (changed-parts.js), never a guess from Activity's grouping.
const pages = new Map([
  ["agents-page", "agents"],
  ["home", "home"],
  ["docs", "docs"],
  ["activity", "activity"],
]);
export function goesTo({ links, entry, on }) {
  const doc = links.find((link) => /\.md(?:#.*)?$/i.test(link) && inDocs(fileOf(link)));
  if (doc && (!pages.has(on) || on === "docs")) return { open: (cx) => follow(doc, cx) };
  if (pages.has(on)) return { command: `tc-docs.page=${pages.get(on)}` };
  return entry?.id
    ? { command: `tc-docs.activity=shipped/${entry.id}` }
    : { command: "tc-docs.activity=shipped", all: true };
}

// ---- how it looks

const CARD = {};
const placePx = (place) => (place ? textPx(place, TEXT) + GAP : 0);
const words = (line) => div().line_height(`${LINE}px`).child(line);
/** @type {Transition} */
const GOES_UP = { duration: 1300, easing: "ease-out" };
const TALL = ROCKET.length * CELL,
  ACROSS = ROCKET[0].length * CELL;

// The rocket for a day with more than the one before, a little darker on a light card, or its white would go into it. `isUp` is whether that has gone up, and `again(cx)`
// sends it up once more.
function reward(t, { isUp, again }) {
  return div()
    .id("shipped-again")
    .relative()
    .w(ACROSS)
    .h(TALL)
    .flex_none()
    .overflow_hidden()
    .cursor_pointer()
    .map(tipOn(t, "shipped-again", "Launch it again"))
    .on_click((_e, cx) => again(cx))
    .child(
      div()
        .id("shipped-rocket")
        .absolute()
        .left(0)
        .top(isUp ? 0 : TALL)
        .transition("top", isUp ? GOES_UP : { duration: 1 }) // Out of sight again at once, or it would sink there first.
        .child(drawnRows(ROCKET, (color) => (isDark(t) ? color : mix(color, t.foreground, 0.25)))),
    );
}
const pairs = new PlainPairs();
function pictured(t, { file }, { path, light, size, clip = null }, close, room) {
  const { corner, line } = lookOf(t),
    scale = Math.min(1, (room - 2) / size.width, PICTURE_HIGH / size.height),
    wide = Math.round(size.width * scale),
    high = Math.round(size.height * scale);
  return h_flex().child(
    enlarges(
      t,
      "shipped-picture",
      div()
        .w(wide + 2)
        .h(high + 2)
        .rounded(corner)
        .border_1()
        .border_color(line)
        .overflow_hidden()
        .relative()
        .child(
          image(path)
            .w(wide)
            .h(high)
            .rounded(corner - 1),
        )
        .children(lengthOn({ clip }, wide, corner)),
      (cx) => {
        close(cx);
        showFile({ file, drawn: { path, light, size, clip }, alt: "" });
      },
      { clip },
    ),
  );
}

// The first is what `opened` gave. `drawn` is its picture's copy for the theme on now, `pair` those of its before and after, `rocket` what `reward` takes, and `go(cx, how)` closes the
// card and goes there: { command } or { open }.
export function shippedCard(
  t,
  { count: total, requests, yours, rest, places, picture, since, next },
  { day = null, rocket = null, drawn = null, pair = null, width = SHIPPED_WIDTH, thumb = null, go },
) {
  const room = width - 2 * CARD_SIDE,
    usual = usualIn(
      CARD,
      "shipped",
      yours.map(({ entry }) => projectIn(entry)),
    ),
    { corner } = lookOf(t),
    isNew = ({ at }) => since !== null && at > since;
  const pressed = (id, does, label) => {
    const press = (cx) => {
      cx.stop_propagation();
      go(cx, does());
    };
    return h_flex()
      .id(id)
      .mx(-REACH)
      .px(REACH)
      .py(PAD)
      .gap(GAP)
      .rounded(corner)
      .cursor_pointer()
      .map(lights(t, id))
      .role("button")
      .accessibility_label(label)
      .tab_index(0)
      .focus((s) => s.bg(t.selected))
      .map(
        panelKeys(t, (e, cx) => {
          if (e.is_held) return;
          if (e.key === "escape") go(cx, null);
          else if (e.key === "enter" || e.key === "space") press(cx);
        }),
      )
      .on_click((_e, cx) => press(cx));
  };
  const row = (one, i) => {
    const id = `shipped-card-${one.id}`,
      size = i ? TEXT : typeSize.summary,
      small = one.thumb && thumb?.(one.thumb),
      available = room - (small ? THUMB + GAP : 0),
      repo = inRepo(one.entry, true, usual),
      place =
        repo &&
        placePx(repo) < available / 3 &&
        !wordLines(one.words, size, available - placePx(repo), i ? 2 : 3)
          .at(-1)
          ?.endsWith("…")
          ? repo
          : "",
      hidden = (place ? "" : repo) || leftOut(projectIn(one.entry), true, usual),
      lines = wordLines(one.words, size, Math.max(1, available - placePx(place)), Infinity);
    return (
      pressed(id, () => goesTo(one), one.words)
        .items_start()
        .map(tipOn(t, id, hidden))
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .when(!i, (el) => el.text_size(size).map(textStyle.emphasis))
            // wordLines already chose the breaks to fit the card beside the thumbnail.
            .children(lines.map((line) => words(line).whitespace_nowrap())),
        )
        .when(Boolean(place), (el) =>
          el.child(div().flex_none().line_height(`${LINE}px`).text_color(t.dim).child(place)),
        )
        .when(Boolean(small), (el) => {
          const scale = Math.min(THUMB / small.size.width, THUMB_HIGH / small.size.height);
          return el.child(
            h_flex()
              .w(THUMB)
              .flex_none()
              .justify_end()
              .child(
                div()
                  .relative()
                  .child(
                    image(small.path)
                      .w(Math.max(1, Math.round(small.size.width * scale)))
                      .h(Math.max(1, Math.round(small.size.height * scale)))
                      .rounded(corner),
                  )
                  .children(lengthOn(small, Math.round(small.size.width * scale), corner, 0)),
              ),
          );
        })
        // Center the mark in the card's existing margin, clear of both words and pictures.
        .relative()
        .when(isNew(one), (el) =>
          el.child(
            unreadDot(t)
              .id(`new-${id}`)
              .absolute()
              .right(REACH - Math.floor((CARD_SIDE + NEW) / 2))
              .top(PAD + (LINE - NEW) / 2),
          ),
        )
    );
  };
  const more = (id, does, text, label = "") =>
    pressed(id, () => does, label || text)
      .items_center()
      .text_color(t.muted)
      .hover((s) => s.text_color(t.foreground))
      .child(words(text).when(Boolean(label), (el) => el.flex_1().min_w(0)))
      .when(Boolean(label), (el) => el.child(words(label).map(textStyle.button).text_color(t.foreground)))
      .child(
        svg("mods/tc-docs/arrow-right.svg")
          .size(ICON - 2)
          .flex_none(),
      );
  const beats = day?.beats ? saysOf(day) : "",
    shipped = `${thousands(total)} shipped today`,
    live = `${count(requests, "request")} went live`,
    stack = requests && textPx(shipped + live, TEXT) + 3 * GAP + ICON + (beats ? ACROSS + GAP : 0) > room,
    step =
      next &&
      ([flat(next.steps[0]), flat(next.title)].find(
        (line) => line && !line.endsWith("…") && textPx(line, TEXT) + GAP + textPx("For you to try", TEXT) + 8 <= room,
      ) ||
        `Open request #${next.number}`),
    footer = [
      rest.length > 0 &&
        more(
          "shipped-card-more",
          { command: "tc-docs.activity=shipped", all: true },
          moreSays(
            rest,
            rest.length === total,
            ({ id }) => places.get(id),
            (text) => textPx(text, TEXT) + 2 * GAP + ICON + textPx("All shipped", TEXT) <= room,
          ),
          "All shipped",
        ),
      next &&
        pressed(
          "shipped-try",
          () => ({ open: () => openRequest(next.number, next.asked) }),
          `For you to try: ${next.steps[0]}`,
        )
          .items_start()
          .child(words("For you to try").map(textStyle.group).text_color(t.muted).flex_none())
          .child(words(step).flex_1().min_w(0)),
    ].filter(Boolean);
  return new CardParts({
    top: h_flex()
      .items_center()
      .gap(GAP)
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            (stack ? v_flex().items_start() : h_flex().items_center().justify_between().gap(GAP))
              .child(words(shipped).map(textStyle.group))
              .when(requests > 0, (el) => el.child(more("shipped-requests", ON_HOME, live))),
          )
          .when(Boolean(beats), (el) => el.child(words(beats).text_color(t.dim))),
      )
      .when(Boolean(beats && rocket), (el) => el.child(reward(t, rocket))),
    body: [
      v_flex()
        .mt(1 - ROWS_OVER)
        .mb(-ROWS_UNDER)
        .children(
          yours
            .flatMap((one, i) => [
              row(one, i),
              i === 0 &&
                drawn &&
                (pair
                  ? h_flex().child(
                      pairs.one(t, "shipped-pair", pair, {
                        wide: room,
                        high: PAIR_HIGH,
                        ahead: (cx) => go(cx, null),
                      }),
                    )
                  : pictured(t, picture, drawn, (cx) => go(cx, null), room)
                )
                  .pt(distance.set)
                  .pb(PAD + 2),
            ])
            .filter(Boolean),
        ),
    ],
    foot: footer.length ? v_flex().mb(-PAD).children(footer) : null,
  });
}
