// Home's parts that come out of the activity log, which takes a second to read after a start. Each keeps the room it had last
// time from the first draw, so nothing under it jumps, and shows bars for its words if the wait is long enough to see.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, settings } from "herdr";
import { ROW, TEXT, lookOf, typeSize, distance } from "./shared/look.js";
import { NEXT, isStill } from "./shared/motion.js";
import { OVER, ROWS, Wait, bar, block, fainter } from "./shared/skeleton.js";
import { boardBars } from "./home-board.js";
import { clock } from "./home-today.js";
import { LINE_PAD, WORDS, heading, rows, section } from "./home-parts.js";
import { ASK, DAY, HEAD_LINE, LEAD, SECTION } from "./home-style.js";

const MARK = 14,
  KEPT = "home.shapes",
  PANES = 4, // How many sizes of a pane it's kept for, the latest first: how the words wrap and how many rows show go by that.
  CARD = 44, // One that's shut, as home-needs.js has it, and the gap under each and over the first.
  CARD_GAP = distance.next,
  CARDS_GAP = distance.blocks,
  HEAD = ROW + 8, // A heading, and the space under it.
  LATE_BY = 100, // Herdr can start a fade late on a busy computer.
  TURNS_MOST = 2000, // How long bars wait for every part to have its turn once what they stand for was read.
  GIVES_UP = 8000; // What needs you then says it can't tell. The log is read again, so its bars stay, and only stop pulsing.

// A row as it was: { inset, mark, gap, lines, end, up, low, size, under }, `inset` for how far in it starts, `mark` for an icon before its
// words, `gap` what's between those, how wide each of its `lines` is, the first `titles` of them `size` large, and `end` what ends the first. `under` is a line
// below the row, { wide, button }, with the size of the button at its end or null.
const rowOf = (
  t,
  { inset = 0, mark, gap = distance.next, lines, titles = 1, end = 0, up, low = up, size = TEXT, under = null },
  i,
) =>
  fainter(h_flex(), i)
    .pt(up)
    .pb(low)
    .pl(Math.max(0, inset)) // One kept from before the marks came in starts left of the column.
    .gap(gap)
    .items_start()
    .when(Boolean(mark), (e) =>
      e.child(
        h_flex()
          .h(WORDS)
          .flex_none()
          .items_center()
          .child(block(t, MARK, MARK, 7)),
      ),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .children(
          lines.map((wide, n) =>
            h_flex()
              .h(WORDS)
              .gap(distance.next)
              .justify_between()
              .child(bar(t, wide, n < titles ? size : TEXT, WORDS))
              .when(!n && end > 0, (e) => e.child(bar(t, end, TEXT, WORDS).flex_none())),
          ),
        )
        .when(Boolean(under), (e) =>
          e.child(
            h_flex()
              .mt(low)
              .mb(-low)
              .gap(distance.next)
              .items_center()
              .child(
                h_flex()
                  .flex_1()
                  .min_w(0)
                  .child(bar(t, under.wide, TEXT, WORDS)),
              )
              .when(Boolean(under.button), (e) => e.child(block(t, ...under.button, 6))),
          ),
        ),
    );
const listOf =
  (pad) =>
  (t, { rows: its = [] }) =>
    rows(pad, ...its.slice(0, ROWS).map((row, i) => rowOf(t, row, i)));
// The headline with what's beside or under it, and a box for each card that needed you: { size, wide, beside, under, cards, more }. The first
// is open, so it's as tall as what the others leave. With nothing kept yet there's only the headline.
const headed = (t, { px, rows: [top] }) => {
  const { size, wide = size * 7, beside = 0, under = 0, cards = 0, more = false } = top,
    high = Math.round(size * 1.2),
    { box, card } = lookOf(t),
    shut = Math.max(0, cards - 1),
    foot = more ? ROW + 4 : 0,
    open = px - high - (under ? 4 + WORDS : 0) - CARDS_GAP - shut * (CARD + CARD_GAP) - CARD_GAP - foot;
  const asks = (width, tall, i) =>
    fainter(div(), i)
      .w_full()
      .h(tall)
      .flex_none()
      .rounded(box)
      .bg(card)
      .pl(33) // Where a card's words start.
      .pt((CARD - WORDS) / 2)
      .child(bar(t, width, ASK, WORDS));
  return v_flex()
    .child(
      h_flex()
        .gap(distance.groups)
        .items_center()
        .child(bar(t, wide, size, high))
        .when(beside > 0, (e) =>
          e.child(
            bar(t, beside, LEAD, high)
              .relative()
              .top(Math.round(size * 0.23)),
          ),
        ), // On the headline's baseline.
    )
    .when(under > 0, (e) => e.child(div().h(4)).child(bar(t, under, LEAD, WORDS)))
    .when(cards > 0 && open >= CARD, (e) =>
      e.child(
        v_flex()
          .pt(CARDS_GAP + CARD_GAP)
          .gap(CARD_GAP)
          .child(asks(300, open, 0))
          .children(Array.from({ length: shut }, (_, i) => asks(240, CARD, i + 1))),
      ),
    );
};

// How far up the day's headline starts, and the space under it.
const DAY_HEADED = { up: 3, low: 19 };
// The day (home-today.js): two for its headline, the line its squares stand on, and a bar for each part of its numbers, or one for what it says with none of them.
const theDay = (t, { rows: its = [] }) => {
  const [first] = its;
  if (!first?.day && !first?.head) return listOf(LINE_PAD)(t, { rows: its });
  const headline = () =>
      v_flex()
        .mt(-DAY_HEADED.up)
        .mb(DAY_HEADED.low)
        .children([200, 130].map((wide) => bar(t, wide, typeSize.intro, HEAD_LINE))),
    chart = () =>
      div()
        .h(DAY.tall + DAY.axis)
        .mt(-DAY.closer), // Its hours are there already (`bars`).
    numbers = () =>
      h_flex()
        .pt(DAY.over)
        .items_start()
        .children(
          its.map(({ lines: [first, second] }, i) =>
            fainter(v_flex(), i)
              .flex_1()
              .child(second ? bar(t, first, DAY.figure, DAY.number) : bar(t, first, TEXT, WORDS))
              .children(second ? [bar(t, second, TEXT, WORDS)] : []),
          ),
        );
  return v_flex().children([...(first.head ? [headline()] : []), ...(first.day ? [chart(), numbers()] : [])]);
};

// By the name of the part's function: what it's headed and what stands for its rows. All but what needs you come out of the log.
const LATE = {
  needs: [null, headed], // Its headline is what it waits for.
  asked: ["Your requests", listOf(8)],
  board: ["Your requests", boardBars],
  wrong: ["Went wrong", listOf(LINE_PAD)],
  today: ["Today", theDay],
  activity: ["Activity", listOf(LINE_PAD)],
};
// Like the first Docs list, only sections that are always there. Never predict a failure or a question.
const FIRST = {
  today: {
    px: HEAD + DAY.tall + DAY.axis - DAY.closer + DAY.numbers,
    rows: [52, 38, 46].map((wide) => ({ day: true, lines: [wide, 72] })),
  },
  asked: {
    px: HEAD + 4 + ROWS * (WORDS + 16) - 16,
    rows: [245, 310, 174, 266, 216, 286, 196].map((wide) => ({ mark: true, gap: 8, lines: [wide], end: 48, up: 8 })),
  },
  board: {
    px: HEAD + 240,
    rows: [[84, 68], [68], [84, 84]].map((cards) => ({ each: 248, cards })),
  },
};
// `was` with the lengths of what came, in the same bars: one goes to another length, never to another place. What only one of them has stays.
const goesTo = (was, came = []) =>
  was.map((row, i) => {
    const now = came[i],
      of = (had, has) => (had > 0 && has > 0 ? has : had);
    if (!row || !now) return row;
    return {
      ...row,
      ...Object.fromEntries(["end", "wide", "beside"].map((name) => [name, of(row[name], now[name])])),
      ...(row.lines && { lines: row.lines.map((wide, n) => of(wide, now.lines?.[n])) }),
      under: row.under?.wide ? { ...row.under, wide: of(row.under.wide, now.under?.wide) } : of(row.under, now.under),
    };
  });
export const isLate = (name) => Object.hasOwn(LATE, name);

function keptPanes() {
  try {
    return JSON.parse(localStorage.getItem(KEPT)).filter(([, kept]) => kept);
  } catch {
    return []; // None yet, or not as this version has them.
  }
}

// The agents' land as Home first opens. The hills stand from the first draw and show as soon as Herdr has read their pictures. Nothing says when
// that is, so the names of the steps wait a moment, or they'd be words over a blank, and so does everyone who stands there. Both then fade in.
const READS = 120;
export class FirstLand {
  // How much shows of the steps' names, and of everyone on the land, as { shows, delay }.
  steps = { shows: 0 };
  crew = { shows: 0 };
  done = false;
  // Since when there's a land, and since when everyone on it is known, as { at, due }.
  began = null;
  came = null;
  look(here, cx) {
    if (this.done || checking()) return;
    // Herdr fades only what was there the draw before. Its timers run late while it starts, so any draw from then on does as well.
    const fades = (since) => {
        const gone = Date.now() - since.at;
        return since.due || gone >= NEXT ? { shows: 1, delay: Math.max(0, READS - gone) } : { shows: 0 };
      },
      from = () => {
        const since = { at: Date.now(), due: false };
        cx.timer.after(NEXT, (cx) => {
          since.due = true;
          if (!this.done) cx.notify();
        });
        return since;
      };
    this.began ??= from();
    if (!this.steps.shows) this.steps = fades(this.began);
    if (!here) return;
    if (!this.came) this.was = this.tall; // How tall it was with nobody known.
    this.came ??= from();
    if (this.crew.shows) return;
    this.crew = fades(this.came);
    if (this.crew.shows)
      cx.timer.after(this.crew.delay + OVER.duration + LATE_BY, (cx) => {
        this.done = true;
        cx.notify();
      });
  }
  // `all` is the land with everyone on it, or null until they're known, and `bare` draws it without them, as { tall, el }. Where it has another
  // height with them it goes to that as they show.
  draw(bare, all) {
    const its = all ? null : bare();
    if (its) this.tall = its.tall;
    const tall = its ? its.tall : this.was && (this.crew.shows ? this.high : this.was);
    return div()
      .id("land-first")
      .w_full()
      .flex_none()
      .when(Boolean(tall), (e) => e.h(tall))
      .when(!isStill(), (e) => e.transition("height", OVER))
      .child(
        div()
          .id("land-words")
          .on_size_change((size) => {
            if (all) this.high = size.height / (settings()?.zoom ?? 1);
          })
          .child(all ?? its.el),
      );
  }
}

export class HomeSkeleton {
  constructor() {
    this.wait = new Wait(); // For the log.
    this.needsWait = new Wait(); // The sidebar says what needs you.
    this.hasNeeds = false;
    this.hasLog = false;
    this.due = new Set(); // The parts on Home that haven't been drawn since what they're made of was read.
    this.failed = false; // Whether the last read of the log ended in an error. Another one follows.
    this.sizes = new Map();
    this.high = new Map(); // How tall each part's words are, once they've been drawn.
    this.lifted = new Map(); // How far up each part last drawn goes, over the space before it.
    this.held = new Map(); // The room each part had as the bars came up, and what they stood for.
    this.kept = {};
  }
  // Each draw says first how the page lies, from `layoutOf`. `kept` is what it was in a pane like that, or else in the one nearest to it: { [name]: ... }.
  lies({ main, side, short, tall, headline, board = null }) {
    this.headline = headline;
    this.side = side;
    const pane = [main, side, short, tall, ...(board ? ["board"] : [])].join();
    if (pane === this.pane) return;
    this.tick();
    this.pane = pane;
    this.gap = SECTION;
    this.held.clear();
    const all = keptPanes(),
      far = ([at]) => {
        const [wide, beside] = at.split(",");
        return Math.abs(wide - main) + Math.abs(beside - side);
      };
    this.kept = (all.find(([at]) => at === pane) ?? all.toSorted((a, b) => far(a) - far(b))[0])?.[1] ?? {};
  }
  // The saved questions give us their sizes, but only the sidebar can say which still need an answer.
  // `ready` says whether the log has been read. `shown` says whether Home is up:
  // a doc that was open instead was drawn whole three times for bars nobody saw (2026-12-28).
  start(cx, ready, shown = () => true) {
    this.wait.shown = this.needsWait.shown = shown;
    this.wait.start(cx, () => !ready());
    this.needsWait.start(cx, () => !this.hasNeeds);
    cx.timer.after(GIVES_UP, (cx) => {
      this.over = this.wait.calm = true;
      if (shown() && (!ready() || !this.hasNeeds)) cx.notify();
    });
  }
  // Each draw, before any of its parts.
  look(ready, cx, needs = this.hasNeeds, failed = false) {
    this.hasLog = ready;
    this.failed = failed;
    this.hasNeeds ||= needs; // It can be gone for a moment later on, when what it last said is still up.
    this.due.clear();
  }
  // And after them. On a busy PC some have their turn a few draws later (Round), and bars that went before it would leave them empty.
  drawn(cx) {
    if (this.needsWait.bars === null && this.wait.bars === null) return;
    const { due, failed } = this,
      haveHad = (wait) => {
        if (wait.isLate || ![...due].some((name) => this.waitOf(name) === wait)) return true;
        // One that breaks never has its turn, and the others don't stay unseen for it.
        if (wait.isLate === undefined && wait.bars !== null) {
          wait.isLate = false;
          cx.timer.after(TURNS_MOST, (cx) => {
            wait.isLate = true;
            if (wait.shown()) cx.notify();
          });
        }
        return false;
      };
    this.needsWait.look((this.hasNeeds || this.over) && haveHad(this.needsWait), cx);
    this.wait.look((this.hasLog && haveHad(this.wait)) || failed, cx);
  }
  // Whether what the part `name` is made of has been read. `log` says it for the log.
  knows(name, log) {
    return name === "needs" ? this.hasNeeds : log;
  }
  // How tall a part was, once it's all there.
  note(name, tall) {
    const px = Math.round(tall / (settings().zoom ?? 1));
    if (this.kept[name]?.px === px) return;
    this.kept = { ...this.kept, [name]: { ...this.kept[name], px } };
    this.changed = true;
  }
  // How the agents' land lies (home-agents.js), and how it did.
  keepLand(land) {
    if (JSON.stringify(this.kept.land) === JSON.stringify(land)) return;
    this.kept = { ...this.kept, land };
    this.changed = true;
  }
  // What a part's rows measure (`rowOf`), asked after the draw, and only while someone can see it.
  lists(name, rows) {
    this.sizes.set(name, () => ({ rows: rows().slice(0, ROWS) }));
  }
  // Once a second.
  tick() {
    for (const [name, sizes] of this.sizes) {
      const { px, ...was } = this.kept[name] ?? {},
        now = sizes();
      if (px === undefined || JSON.stringify(was) === JSON.stringify(now)) continue;
      this.kept = { ...this.kept, [name]: { px, ...now } };
      this.changed = true;
    }
    this.sizes.clear();
    if (this.changed) {
      const others = keptPanes().filter(([at]) => at !== this.pane);
      localStorage.setItem(KEPT, JSON.stringify([[this.pane, this.kept], ...others].slice(0, PANES)));
    }
    this.changed = false;
  }
  tall(name) {
    const px = this.kept[name]?.px ?? FIRST[name]?.px;
    if (name === "needs" && !(px > 0)) return Math.round((this.headline ?? 0) * 1.2);
    return px > 0 ? px : 0;
  }
  // `el` is the part, or null while there's none, and `whole` says no for one opened to show more than it does at first. It's asked as a size
  // comes, since a press can draw only the part itself. One that `holds` hasn't had its turn to be drawn since it was read, and still waits.
  part(t, name, el, { ready: log, whole = () => true, holds = false }) {
    const read = !holds && this.knows(name, log),
      wait = this.waitOf(name),
      ready = read || Boolean(el) || (!holds && name === "needs" && Boolean(this.over)),
      fails = !ready && !this.knows(name, log) && name !== "needs" && this.failed,
      hasBars = wait.bars !== null;
    // On a loaded page there are no bars to size. Don't build copies of the saved rows on each draw.
    if (!hasBars) this.held.delete(name);
    const px = hasBars ? this.room(name, wait).px : ready ? 0 : this.tall(name);
    if (!ready) this.due.add(name);
    if (read && !el && this.tall(name)) this.note(name, 0);
    if (hasBars ? !px && !el : ready ? !el : !px) return null;
    // The space over it goes with it, so one that turns out empty, or that nobody expected, moves nothing as it's taken out or put in.
    const gap = hasBars ? this.gap : 0,
      all = (px) => (px > 0 ? px + gap : px),
      goes = !wait.ends || !ready ? px : el ? this.high.get(name) : 0;
    this.lifted.set(name, gap);
    return wait
      .box(`late-${name}`, div().id(`late-${name}`).relative().w_full().flex_none().mt(-gap), all(goes))
      .when(hasBars ? !wait.ends : !ready, (e) => e.h(all(px)))
      .child(
        div()
          .relative()
          .mt(gap)
          .when(hasBars || !ready, (e) => e.min_h(px))
          .children(
            el || fails
              ? [
                  wait
                    .real(div().id(`late-${name}-words`))
                    .flex_none()
                    .when(ready, (e) =>
                      e.on_size_change((size) => {
                        this.high.set(name, size.height / (settings().zoom ?? 1));
                        if (whole()) this.note(name, size.height);
                      }),
                    )
                    .child(
                      ready ? el : div().pt(HEAD).text_color(t.dim).child("Couldn't read these. Trying again soon."),
                    ),
                ]
              : [],
          )
          .children(px ? this.bars(t, name, ready) : []),
      );
  }
  // For what a part is drawn in, which has to go up in its place: a margin inside it takes nothing off the space around it.
  lifts(name) {
    return this.lifted.get(name) ?? 0;
  }
  // What it had as the bars came up, for as long as they're there. A size that comes meanwhile is for the next start.
  room(name, { bars }) {
    const now = () => ({ px: this.tall(name), kept: name === "needs" ? this.top() : (this.kept[name] ?? FIRST[name]) });
    if (bars === null) this.held.delete(name);
    else if (!this.held.has(name)) this.held.set(name, now());
    return this.held.get(name) ?? now();
  }
  top() {
    const { px = this.tall("needs"), rows: [top] = [] } = this.kept.needs ?? {};
    return { px, rows: [{ ...top, size: this.headline }] };
  }
  waitOf(name) {
    return name === "needs" ? this.needsWait : this.wait;
  }
  // Its heading is known, so that's there from the first draw and never fades.
  bars(t, name, ready) {
    const [head, draw] = LATE[name],
      wait = this.waitOf(name),
      { kept } = this.room(name, wait),
      id = `${name}-loading`;
    return [
      ...wait.layer(id, (come) => {
        const its = come && kept.rows ? { ...kept, rows: goesTo(kept.rows, this.sizes.get(name)?.().rows) } : kept;
        return head ? section(`${id}-rows`, div().h(ROW), draw(t, its)) : draw(t, its);
      }),
      ...(!head || (ready && wait.bars === null)
        ? []
        : [
            div()
              .absolute()
              .top(0)
              .left(0)
              .right(0)
              .child(heading(t, id, head)),
            // So are the hours of a day, whatever was in it. They go as the day comes, which can have a headline over its own.
            ...(name === "today" && kept.rows?.[0]?.day
              ? [
                  div()
                    .id(`${id}-clock`)
                    .opacity(wait.over ? 0 : 1)
                    .transition("opacity", OVER)
                    .absolute()
                    .left(0)
                    .top(HEAD - DAY.closer + (kept.rows[0].head ? 2 * HEAD_LINE - DAY_HEADED.up + DAY_HEADED.low : 0))
                    .child(clock(t, this.side)),
                ]
              : []),
          ]),
    ];
  }
}
