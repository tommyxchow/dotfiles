// What resting on the number and rocket in HQ's row opens: what's new for you. One sentence says how many of the things you asked for went live, then
// those, the newest first, in the words Home has for them, and one that came with a picture leads, with that under it. How many more were yours is a
// line that goes to Home, and all the rest of the day's changes one that goes to Activity. A day with nothing of yours says so and has the newest changes instead, and a small one has all of them.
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
import { imageCopier } from "./shared/doc-images.js";
import { inDocs } from "./shared/docs-open.js";
import { clock } from "./shared/format.js";
import { CARD_SIDE, CardParts, ROWS_OVER, ROWS_UNDER } from "./shared/hover-card.js";
import { landedOn } from "./shared/landed.js";
import { textPx, wordLines } from "./shared/lines.js";
import { ICON, TEXT, isDark, lookOf, mix, textStyle } from "./shared/look.js";
import { isStill, lights } from "./shared/motion.js";
import { inRepo, leftOut, projectIn, usualIn } from "./shared/projects.js";
import { PlainPairs, fitsOver } from "./shared/pairs.js";
import { beforeAfter, resultIn } from "./shared/request-pictures.js";
import { enlarges } from "./shared/saved-picture.js";
import { shippedOn } from "./shared/shipped.js";
import { ASKED, ELSE } from "./shared/stories.js";
import { tipOn } from "./shared/tip.js";
import { ROCKET, drawnRows } from "./town-crew.js";
import { CELL } from "./town-scene.js";
import { saysOf } from "./town.js";

// Wide enough that a title of about 45 letters takes one line, and most of the rest two.
export const SHIPPED_WIDTH = 390;
const ROOM = SHIPPED_WIDTH - 2 * CARD_SIDE;
// Short enough to read at a glance. It never leaves out just one, since the line for the rest takes its room.
const MOST = 4;
// How far a row's highlight reaches past its words, and the room over and under them.
const REACH = 6,
  PAD = 5,
  LINE = 19;
const PICTURE_HIGH = 150, // About four rows, so a tall one still leaves the words in sight.
  PAIR_HIGH = Math.round((ROOM * 9) / 16) + 2; // Two of a window reach from edge to edge, since they're there to be compared.

// ---- what it says, with nothing drawn

// The day's changes as the card needs them: `mine`, your requests that went live, and `rows`, every change, both the newest first.
export function dayOfYours({ entries, asks }, now = Date.now()) {
  const mine = landedOn(entries, asks, now)
    .asked.filter(({ ask }) => ask.stands === "live")
    .sort((a, b) => b.ask.went - a.ask.went)
    .map(({ ask, ship, its }) => ({
      id: `ask-${ask.number}`,
      words: ask.title,
      at: ask.went,
      from: ship ?? { by: ask.by },
      entry: ship,
      links: ask.links ?? [],
      its,
    }));
  return { mine, rows: shippedOn(entries, now) };
}
const lineOf = ({ entry, words }) => ({
  id: String(entry.id),
  words,
  at: entry.at,
  from: entry,
  entry,
  links: entry.links ?? [],
});
export function daySays(mine, all) {
  if (mine) return `${mine === 1 ? "1 thing" : `${mine} things`} you asked for shipped today`;
  return all === 1
    ? "1 change shipped today, not one you asked for"
    : `${all} changes shipped today, none you asked for`;
}
// `lead` is the one with the picture, which goes first, over it. `unshown` is how many of yours there was no room for.
export function cardOf({ mine, rows }, lead = null) {
  const first = lead ? [lead, ...mine.filter((one) => one !== lead)] : mine,
    yours = first.length > MOST + 1 ? first.slice(0, MOST) : first,
    shown = new Set(yours.flatMap(({ its }) => its)),
    left = rows.filter((row) => !shown.has(row)),
    whole = left.length === 1 || yours.length + left.length <= MOST + 1,
    also = whole ? left : yours.length ? [] : left.slice(0, MOST);
  return {
    says: daySays(mine.length, rows.length),
    count: rows.length,
    yours,
    unshown: mine.length - yours.length,
    also: also.map(lineOf),
    rest: left.slice(also.length),
  };
}
// "50 more changes: 18 Sidebar, 12 Docs, 20 other": as many places as `fits`, the busiest first, and always all of them added up. Where most of
// them are other ones that says nothing, so then it only says how many. `isAll` is when no line over it has a change, so they aren't "more".
const PLACES_MOST = 3;
export function moreSays(rest, isAll, placeOf, fits) {
  const many = new Map(),
    more = `${rest.length} ${isAll ? "" : "more "}changes`;
  for (const { entry } of rest) {
    const place = placeOf(entry);
    if (place && place !== ELSE && place !== ASKED) many.set(place, (many.get(place) ?? 0) + 1);
  }
  const places = [...many].sort((a, b) => b[1] - a[1]);
  const all = `${more}, all in ${places[0]?.[0]}`;
  if (places[0]?.[1] === rest.length && fits(all)) return all;
  for (let n = Math.min(PLACES_MOST, places.length); n > 0; n--) {
    const some = places.slice(0, n),
      left = rest.length - some.reduce((sum, [, count]) => sum + count, 0),
      words = [...some.map(([place, count]) => `${count} ${place}`), ...(left ? [`${left} other`] : [])].join(", ");
    if (left * 2 <= rest.length && fits(`${more}: ${words}`)) return `${more}: ${words}`;
  }
  return `${more} in Activity`;
}

// ---- what it keeps

const COPIES = "shipped-images",
  copy = imageCopier(COPIES);
const LOOKED = "shipped.looked", // localStorage: when the card was last opened.
  LAUNCHES_MS = 350, // The card has come in by then.
  AGAIN_MS = 60_000; // How often a picture that wasn't there is looked for again.
export class WhatShipped {
  constructor() {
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
    const { mine } = this.day(log),
      wants = mine
        .filter(pictureIn)
        .slice(0, MOST)
        .flatMap((one) => {
          const first = pictureOf(one),
            sides = sidesOf(one) ?? [];
          return [first, ...sides.filter(({ file }) => file !== first.file)];
        }),
      key = [Math.floor(Date.now() / AGAIN_MS), ...wants.map(({ file, at }) => `${file} ${at}`)].join();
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
  opened(t, log, nth) {
    const day = this.day(log),
      pairIn = (one) => (this.pairOf(sidesOf(one), t) ? sidesOf(one) : null),
      // The one it goes by: the before where both can be drawn, and else what came of it, as on Home.
      leadsWith = (one) => pairIn(one)?.[0] ?? pictureOf(one),
      lead = day.mine.find((one) => pictureIn(one) && this.copyOf(leadsWith(one), t)) ?? null;
    return {
      ...cardOf(day, lead),
      places: day.places,
      picture: lead && leadsWith(lead),
      sides: lead && pairIn(lead),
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
// Where a press on a line goes: the doc it came with, where Herdr can open it, and else its own line in Activity. A request whose change the log
// doesn't have is on Home.
export function goesTo({ links, entry }) {
  const doc = links.find((link) => /\.md(?:#.*)?$/i.test(link) && inDocs(fileOf(link)));
  return doc
    ? { open: (cx) => follow(doc, cx) }
    : entry
      ? { command: `tc-docs.activity=shipped/${entry.id}` }
      : ON_HOME;
}

// ---- how it looks

const CARD = {};
const placePx = (place) => (place ? textPx(place, TEXT) + GAP : 0);
const words = (line) => div().h(LINE).line_height(`${LINE}px`).truncate().child(line);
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
function pictured(t, { file }, { path, light, size }, close) {
  const { corner, line } = lookOf(t),
    scale = Math.min(1, (ROOM - 2) / size.width, PICTURE_HIGH / size.height),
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
        .child(
          image(path)
            .w(wide)
            .h(high)
            .rounded(corner - 1),
        ),
      (cx) => {
        close(cx);
        showFile({ file, drawn: { path, light, size }, alt: "" });
      },
    ),
  );
}

// The first is what `opened` gave. `drawn` is its picture's copy for the theme on now, `pair` those of its before and after, `rocket` what `reward` takes, and `go(cx, how)` closes the
// card and goes there: { command } or { open }.
export function shippedCard(
  t,
  { says, count, yours, unshown, also, rest, places, picture, since },
  { day = null, rocket = null, drawn = null, pair = null, go },
) {
  const all = [...yours, ...also],
    usual = usualIn(
      CARD,
      "shipped",
      all.map(({ from }) => projectIn(from)),
    ),
    { corner } = lookOf(t),
    isNew = ({ at }) => since !== null && at > since,
    // Every time gets the widest one's room, and every line the dot's once one has it, so the names before them line up.
    // The dot itself is right before its time.
    ownPx = ({ at }) => textPx(clock(at), TEXT),
    timePx = Math.max(...all.map(ownPx)),
    dotPx = all.some(isNew) ? NEW + GAP : 0;
  const pressed = (id, does) =>
    h_flex()
      .id(id)
      .mx(-REACH)
      .px(REACH)
      .py(PAD)
      .gap(GAP)
      .rounded(corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        go(cx, does());
      });
  const row = (quiet) => (one) => {
    const id = `shipped-card-${one.id}`,
      place = inRepo(one.from, true, usual),
      hidden = leftOut(projectIn(one.from), true, usual),
      lines = wordLines(one.words, TEXT, ROOM - GAP - timePx - dotPx - placePx(place), 2),
      isCut = lines.at(-1).endsWith("…") && !one.words.endsWith("…");
    return pressed(id, () => goesTo(one))
      .items_start()
      .map(tipOn(t, id, isCut && hidden ? { title: one.words, under: hidden } : isCut ? one.words : hidden))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .when(quiet, (el) => el.text_color(t.muted))
          .children(lines.map(words)),
      )
      .when(Boolean(place), (el) => el.child(div().flex_none().line_height(`${LINE}px`).text_color(t.dim).child(place)))
      .when(isNew(one), (el) =>
        el.child(
          h_flex()
            .h(LINE)
            .flex_none()
            .items_center()
            .child(
              unreadDot(t)
                .id(`new-${id}`)
                .ml(timePx - ownPx(one)),
            ),
        ),
      )
      .child(
        h_flex()
          .w(isNew(one) ? ownPx(one) : timePx)
          .flex_none()
          .justify_end()
          .line_height(`${LINE}px`)
          .text_color(t.dim)
          .child(clock(one.at)),
      );
  };
  const more = (id, does, text) =>
    pressed(id, () => does)
      .items_center()
      .text_color(t.muted)
      .hover((s) => s.text_color(t.foreground))
      .child(div().min_w(0).truncate().line_height(`${LINE}px`).child(text))
      .child(
        svg("mods/tc-docs/arrow-right.svg")
          .size(ICON - 2)
          .flex_none(),
      );
  // The count goes with it, since what's over it can be only yours.
  const beats = day?.beats ? [yours.length && `${count} changes in all`, saysOf(day)].filter(Boolean).join(", ") : "";
  return new CardParts({
    top: h_flex()
      .items_center()
      .gap(GAP)
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .children(
            wordLines(says, TEXT, ROOM - (beats ? ACROSS + GAP : 0), 2).map((line) =>
              words(line).map(textStyle.emphasis),
            ),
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
              row(false)(one),
              i === 0 &&
                drawn &&
                (pair
                  ? h_flex().child(
                      pairs.one(t, "shipped-pair", pair, {
                        wide: ROOM,
                        high: PAIR_HIGH,
                        ahead: (cx) => go(cx, null),
                      }),
                    )
                  : pictured(t, picture, drawn, (cx) => go(cx, null))
                )
                  .pt(2)
                  .pb(PAD + 2),
            ])
            .filter(Boolean),
        )
        .when(unshown > 0, (el) => el.child(more("shipped-card-yours", ON_HOME, `${unshown} more you asked for`)))
        .when(yours.length > 0 && also.length > 0, (el) =>
          el.child(
            div()
              .pt(3 * PAD)
              .line_height(`${LINE}px`)
              .text_color(t.dim)
              .child("Also went live"),
          ),
        )
        .children(also.map(row(yours.length > 0))),
    ],
    foot:
      rest.length > 0 &&
      more(
        "shipped-card-more",
        { command: "tc-docs.activity=shipped", all: true },
        moreSays(
          rest,
          rest.length === count,
          ({ id }) => places.get(id),
          (text) => textPx(text, TEXT) + GAP + ICON <= ROOM,
        ),
      ).mb(-PAD),
  });
}
