// Home's parts that come out of the activity log or the docs, which take a second to read after a start. Each keeps the room it had last
// time from the first draw, so nothing under it jumps, and shows bars for its words if the wait is long enough to see.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { dayOf } from "./shared/activity.js";
import { ROW, TEXT, lookOf } from "./shared/look.js";
import { ROWS, Wait, bar, block, fainter } from "./shared/skeleton.js";
import { LINE_PAD, WORDS, heading, rows, section } from "./home-parts.js";
import { ASK, LEAD } from "./home-style.js";

const MARK = 14,
  KEPT = "home.shapes",
  PANES = 4, // How many sizes of a pane it's kept for, the latest first: how the words wrap and how many rows show go by that.
  CARD = 44, // One that's shut, as home-needs.js has it, and the gap under each and over the first.
  CARD_GAP = 8,
  CARDS_GAP = 10,
  HEAD = ROW + 8, // A heading, and the space under it.
  TURNS_MOST = 2000, // How long bars wait for every part to have its turn once what they stand for was read.
  GIVES_UP = 8000; // What needs you then says it can't tell. The log and the docs are read again, so their bars stay, and only stop pulsing.

// A row as it was: { inset, mark, tag, lines, end, up, low, size, under }, `inset` for how far in it starts, `mark` for an icon before its
// words or `tag` for how wide what's there instead is, how wide each of its `lines` is, the first `titles` of them `size` large, and `end` what ends the first. `under` is a line
// below the row, { wide, button }, with the size of the button at its end or null.
const rowOf = (
  t,
  { inset = 0, mark, tag = 0, lines, titles = 1, end = 0, up, low = up, size = TEXT, under = null },
  i,
) =>
  fainter(h_flex(), i)
    .pt(up)
    .pb(low)
    .pl(inset)
    .gap(10)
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
    .when(tag > 0, (e) => e.child(bar(t, tag, TEXT, WORDS).flex_none()))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .children(
          lines.map((wide, n) =>
            h_flex()
              .h(WORDS)
              .gap(10)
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
              .gap(8)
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
// The counts, and the line the day's dots stand on, 24 over the bottom.
const dayOfDots = (t, { px }) =>
  div()
    .relative()
    .h(px - HEAD)
    .child(
      h_flex()
        .mt(3)
        .h(22)
        .gap(10)
        .items_center()
        .child(block(t, 14, 14, 4))
        .child(bar(t, 70, TEXT, 22)),
    )
    .child(div().absolute().left(0).right(0).bottom(23).h(1).bg(lookOf(t).rule));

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
      .pl(33)
      .pt((CARD - WORDS) / 2)
      .child(bar(t, width, ASK, WORDS));
  return v_flex()
    .child(
      h_flex()
        .gap(18)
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

// By the name of the part's function: what it's headed, and what stands for its rows. All but the docs and what needs you come out of the log.
const LATE = {
  needs: [null, headed], // Its headline is what it waits for.
  asked: ["Your requests", listOf(8)],
  today: ["Today", dayOfDots],
  shipped: ["Shipped", listOf(LINE_PAD)],
  decided: ["You decided", listOf(6)],
  wrong: ["Went wrong", listOf(LINE_PAD)],
  docs: ["Docs", listOf(6)],
};
export const isLate = (name) => Object.hasOwn(LATE, name);

function keptPanes() {
  try {
    return JSON.parse(localStorage.getItem(KEPT)).filter(([, kept]) => kept);
  } catch {
    return []; // None yet, or not as this version has them.
  }
}

export class HomeSkeleton {
  constructor() {
    this.wait = new Wait(); // For the log, and one for the docs, since either can be there first.
    this.docsWait = new Wait();
    this.needsWait = new Wait(); // The sidebar says what needs you.
    this.hasDocs = this.hasNeeds = false;
    this.hasLog = false;
    this.due = new Set(); // The parts on Home that haven't been drawn since what they're made of was read.
    this.failed = {}; // Whether the last read of the `log` or the `docs` ended in an error. Another one follows.
    this.sizes = new Map();
    this.kept = {};
  }
  // Each draw says first how the page lies, from `layoutOf`. `kept` is what it was in a pane like that: { side, [name]: ... }, `side` for
  // how tall the side column is with every line cut to one.
  lies({ main, side, short, tall, headline }) {
    this.headline = headline;
    const pane = [main, side, short, tall].join();
    if (pane === this.pane) return;
    this.tick();
    this.pane = pane;
    this.kept = keptPanes().find(([at]) => at === pane)?.[1] ?? {};
  }
  isSide(px) {
    if (this.kept.side === px) return;
    this.kept = { ...this.kept, side: px };
    this.changed = true;
  }
  // `ready` says whether the log has been read, and `docs` whether they have. `unsure` says that something is kept of what needs you, which
  // the sidebar only has to look at again: its room waits empty for that moment, with no bars to come and go.
  start(cx, ready, docs, unsure = () => false) {
    this.wait.start(cx, () => !ready());
    this.docsWait.start(cx, () => !docs());
    this.needsWait.start(cx, () => !this.hasNeeds && !unsure());
    cx.timer.after(GIVES_UP, (cx) => {
      this.over = this.wait.calm = this.docsWait.calm = true;
      if (!ready() || !docs() || !this.hasNeeds) cx.notify();
    });
  }
  // Each draw, before any of its parts.
  look(ready, docs, cx, needs = this.hasNeeds, failed = {}) {
    this.hasLog = ready;
    this.hasDocs = docs;
    this.failed = failed;
    this.hasNeeds ||= needs; // It can be gone for a moment later on, when what it last said is still up.
    this.due.clear();
  }
  // And after them. On a busy PC some have their turn a few draws later (Round), and bars that went before it would leave them empty.
  drawn(cx) {
    const { due, failed } = this,
      haveHad = (wait) => {
        if (wait.isLate || ![...due].some((name) => this.waitOf(name) === wait)) return true;
        // One that breaks never has its turn, and the others don't stay unseen for it.
        if (wait.isLate === undefined && wait.bars !== null) {
          wait.isLate = false;
          cx.timer.after(TURNS_MOST, (cx) => {
            wait.isLate = true;
            cx.notify();
          });
        }
        return false;
      };
    this.needsWait.look((this.hasNeeds || this.over) && haveHad(this.needsWait), cx);
    this.wait.look((this.hasLog && haveHad(this.wait)) || failed.log, cx);
    this.docsWait.look((this.hasDocs && haveHad(this.docsWait)) || failed.docs, cx);
  }
  // Whether what the part `name` is made of has been read. `log` says it for the log.
  knows(name, log) {
    return name === "docs" ? this.hasDocs : name === "needs" ? this.hasNeeds : log;
  }
  // Whether the docs' room is only held so far.
  get awaitsDocs() {
    return !this.hasDocs && this.tall("docs") > 0;
  }
  // How tall a part was, once it's all there. What only today has is nothing to wait for tomorrow.
  note(name, tall) {
    const px = Math.round(tall / (settings().zoom ?? 1));
    if (this.kept[name]?.px === px && this.kept[name].day === dayOf(Date.now())) return;
    this.kept = { ...this.kept, [name]: { ...this.kept[name], px, day: dayOf(Date.now()) } };
    this.changed = true;
  }
  // What a part's rows measure (`rowOf`), asked after the draw, and only while someone can see it.
  lists(name, rows) {
    this.sizes.set(name, () => ({ rows: rows().slice(0, ROWS) }));
  }
  // Once a second.
  tick() {
    for (const [name, sizes] of this.sizes) {
      const { px, day, ...was } = this.kept[name] ?? {},
        now = sizes();
      if (px === undefined || JSON.stringify(was) === JSON.stringify(now)) continue;
      this.kept = { ...this.kept, [name]: { px, day, ...now } };
      this.changed = true;
    }
    this.sizes.clear();
    if (this.changed) {
      const others = keptPanes().filter(([at]) => at !== this.pane);
      localStorage.setItem(KEPT, JSON.stringify([[this.pane, this.kept], ...others].slice(0, PANES)));
    }
    this.changed = false;
  }
  tall(name, now = Date.now()) {
    const { px, day } = this.kept[name] ?? {};
    if (name === "needs" && !(px > 0)) return Math.round((this.headline ?? 0) * 1.2);
    return !(px > 0) || (["today", "shipped"].includes(name) && day !== dayOf(now)) ? 0 : px;
  }
  // `el` is the part, or null while there's none, and `whole` says no for one opened to show more than it does at first. It's asked as a size
  // comes, since a press can draw only the part itself. One that `holds` hasn't had its turn to be drawn since it was read, and still waits.
  part(t, name, el, { ready: log, whole = () => true, holds = false }) {
    const read = !holds && this.knows(name, log),
      wait = this.waitOf(name),
      ready = read || Boolean(el) || (!holds && name === "needs" && Boolean(this.over)),
      fails = !ready && !this.knows(name, log) && name !== "needs" && this.failed[name === "docs" ? "docs" : "log"],
      px = this.tall(name);
    if (!ready) this.due.add(name);
    if (read && !el && px) this.note(name, 0);
    if (ready ? !el : !px) return null;
    return div()
      .id(`late-${name}`)
      .relative()
      .w_full()
      .flex_none()
      .when(!ready, (e) => e.h(px))
      .when(ready, (e) => e.on_size_change((size) => whole() && this.note(name, size.height)))
      .children(
        ready || fails
          ? [
              wait
                .real(div().id(`late-${name}-words`))
                .child(ready ? el : div().pt(HEAD).text_color(t.dim).child("Couldn't read these. Trying again soon.")),
            ]
          : [],
      )
      .children(px ? this.bars(t, name, ready) : []);
  }
  top() {
    const { px = this.tall("needs"), rows: [top] = [] } = this.kept.needs ?? {};
    return { px, rows: [{ ...top, size: this.headline }] };
  }
  waitOf(name) {
    return { docs: this.docsWait, needs: this.needsWait }[name] ?? this.wait;
  }
  // Its heading is known, so that's there from the first draw and never fades.
  bars(t, name, ready) {
    const [head, draw] = LATE[name],
      kept = name === "needs" ? this.top() : this.kept[name],
      wait = this.waitOf(name),
      id = `${name}-loading`;
    return [
      ...wait.layer(id, () => (head ? section(`${id}-rows`, div().h(ROW), draw(t, kept)) : draw(t, kept))),
      ...(!head || (ready && wait.bars === null)
        ? []
        : [
            div()
              .absolute()
              .top(0)
              .left(0)
              .right(0)
              .child(heading(t, id, head)),
          ]),
    ];
  }
}
