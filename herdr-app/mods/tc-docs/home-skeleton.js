// Home's parts that come out of the activity log or the docs, which take a second to read after a start. Each keeps the room it had last
// time from the first draw, so nothing under it jumps, and shows bars for its words if the wait is long enough to see.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { dayOf } from "./shared/activity.js";
import { ROW, TEXT, lookOf } from "./shared/look.js";
import { ROWS, Wait, bar, block, fainter } from "./shared/skeleton.js";
import { LINE_PAD, WORDS, heading, rows, section } from "./home-parts.js";

const MARK = 14,
  KEPT = "home.shapes",
  PANES = 4, // How many sizes of a pane it's kept for, the latest first: how the words wrap and how many rows show go by that.
  HEAD = ROW + 8, // A heading, and the space under it.
  GIVES_UP = 8000; // Herdr can drop a read that had just begun, and then these parts aren't coming.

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

// By the name of the part's function: what it's headed, and what stands for its rows. All but the docs come out of the log.
const LATE = {
  asked: ["Your requests", listOf(8)],
  today: ["Today", dayOfDots],
  shipped: ["Shipped today", listOf(LINE_PAD)],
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
    this.hasDocs = false;
    this.sizes = new Map();
    this.kept = {};
  }
  // Each draw says first how the page lies, from `layoutOf`. `kept` is what it was in a pane like that: { side, [name]: ... }, `side` for
  // how tall the side column is with every line cut to one.
  lies({ main, side, short, tall }) {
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
  // `ready` says whether the log has been read, and `docs` whether they have.
  start(cx, ready, docs) {
    this.wait.start(cx, () => !ready());
    this.docsWait.start(cx, () => !docs());
    cx.timer.after(GIVES_UP, (cx) => {
      this.over = true;
      if (!ready() || !docs()) cx.notify();
    });
  }
  // Each draw, before any of its parts.
  look(ready, docs, cx) {
    this.hasDocs = docs;
    this.wait.look(ready || this.over, cx);
    this.docsWait.look(docs || this.over, cx);
  }
  // Whether the docs' room is only held so far.
  get awaitsDocs() {
    return !this.hasDocs && !this.over && this.tall("docs") > 0;
  }
  // How tall a part was, once it's all there. What only today has is nothing to wait for tomorrow.
  note(name, tall) {
    const px = Math.round(tall / (settings().zoom ?? 1));
    if (this.kept[name]?.px === px && this.kept[name].day === dayOf(Date.now())) return;
    this.kept = { ...this.kept, [name]: { ...this.kept[name], px, day: dayOf(Date.now()) } };
    this.changed = true;
  }
  // What a part's rows measure (`rowOf`), asked after the draw, and only while someone can see it. `says` is its heading, where
  // that isn't always the same, and `under` how tall a line under it is.
  lists(name, rows, says = null, under = 0) {
    this.sizes.set(name, () => ({ rows: rows().slice(0, ROWS), says, under }));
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
    return !(px > 0) || (["today", "shipped"].includes(name) && day !== dayOf(now)) ? 0 : px;
  }
  // `el` is the part, or null while there's none, and `whole` says no for one opened to show more than it does at first. It's asked as a size
  // comes, since a press can draw only the part itself.
  part(t, name, el, { ready: log, whole = () => true }) {
    const read = name === "docs" ? this.hasDocs : log,
      wait = this.waitOf(name),
      ready = read || Boolean(el) || Boolean(this.over),
      px = this.tall(name);
    if (read && !el && px) this.note(name, 0);
    if (ready ? !el : !px) return null;
    return div()
      .id(`late-${name}`)
      .relative()
      .w_full()
      .flex_none()
      .when(!ready, (e) => e.h(px))
      .when(ready, (e) => e.on_size_change((size) => whole() && this.note(name, size.height)))
      .children(ready ? [wait.real(div().id(`late-${name}-words`)).child(el)] : [])
      .children(px ? this.bars(t, name, ready) : []);
  }
  waitOf(name) {
    return name === "docs" ? this.docsWait : this.wait;
  }
  // Its heading is known, so that's there from the first draw and never fades.
  bars(t, name, ready) {
    const [head, draw] = LATE[name],
      kept = this.kept[name],
      wait = this.waitOf(name),
      id = `${name}-loading`;
    return [
      ...wait.layer(id, () => section(`${id}-rows`, div().h(ROW + (kept.under ?? 0)), draw(t, kept))),
      ...(ready && wait.bars === null
        ? []
        : [
            div()
              .absolute()
              .top(0)
              .left(0)
              .right(0)
              .child(heading(t, id, kept.says ?? head)),
          ]),
    ];
  }
}
