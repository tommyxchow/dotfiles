// A list that takes the tree's place for a while, like a file's commits: a heading with a × over its rows. Beside an open file it's in the
// tree's column. In a narrow panel it takes the file's place too, and a row that opens a file, or the ×, brings that back.

import { div } from "gpui-kit";
import { VirtualListScrollHandle, h_flex, v_flex } from "gpui-base";
import { iconButton, textButton } from "./shared/buttons.js";
import { codeBeside } from "./shared/code-font.js";
import { BAR, TEXT, textStyle, distance, EDGE } from "./shared/look.js";
import { NEXT } from "./shared/motion.js";
import { notice, trouble } from "./shared/notice.js";
import { Waits, rowBars } from "./shared/waits.js";

export class SideList {
  constructor(panel) {
    this.panel = panel;
    this.waits = new Waits();
    this.now = null;
  }

  // `load(cx)` gives { rows, note }: `rows` as { key, ... }, each `tall` px, or it throws with what to say. `row(t, one, on)` draws one, `isOn` says which is
  // lit, and `go(one, cx)` is what a press does. `empty` is what it says with none.
  // `isCode` has its title in the code's font.
  open({ kind, title, load, row, go, tall, isCode = false, isOn = (_one) => false, empty = "", front = false }, cx) {
    this.now?.scroll.release();
    this.now = {
      ...{ kind, title, load, row, go, tall, isCode, isOn, empty, front },
      rows: null,
      note: "",
      error: null,
      scroll: VirtualListScrollHandle.new(),
      file: this.panel.file,
    };
    this.read(cx);
    cx.notify();
  }
  read(cx) {
    const { now } = this;
    now.error = null;
    cx.spawn(async (cx) => {
      try {
        Object.assign(now, await now.load(cx));
      } catch (e) {
        now.error = e.message;
      }
      if (this.now !== now) return;
      const at = now.rows?.findIndex((one) => now.isOn(one)) ?? -1;
      if (at > 0) cx.timer.after(NEXT, () => this.now === now && now.scroll.scroll_to_item(at));
      cx.notify();
    });
  }
  close() {
    this.now?.scroll.release();
    this.now = null;
  }
  // Whether it's what a panel without room for two shows.
  get isFront() {
    return Boolean(this.now && (this.now.front || !this.panel.fileShown()));
  }

  view(t) {
    const { panel, now } = this,
      { kind, title, note, rows, error } = now;
    return v_flex()
      .flex_1()
      .min_h(0)
      .child(
        h_flex()
          .id("side-list-head")
          .h(BAR)
          .flex_none()
          .pl(distance.box)
          .pr(EDGE)
          .gap(distance.next)
          .items_center()
          .text_size(TEXT)
          .border_b(1)
          .border_color(t.border)
          .child(
            div()
              .min_w(0)
              .truncate()
              .when(now.isCode, (el) => el.map(codeBeside()))
              .map(textStyle.label)
              .child(title),
          )
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(note))
          .child(
            iconButton(
              "side-list-close",
              "mods/tc-docs/x.svg",
              true,
              t,
              (cx) => {
                this.close();
                cx.notify();
              },
              "Close",
            ),
          ),
      )
      .child(
        this.waits.look(!rows && !error, t.motion.cx).over(
          "side-list-wait",
          error
            ? trouble(
                t,
                error,
                textButton("side-list-again", "Try again", t, (cx) => this.read(cx)),
              )
            : rows?.length
              ? panel.scrollList(
                  t,
                  `side-${kind}`,
                  rows.length,
                  (i) => rows[i].key,
                  (range) => rows.slice(range.start, range.end).map((one) => now.row(t, one, now.isOn(one))),
                  (key, cx) => {
                    const one = rows.find((each) => each.key === key);
                    if (one) now.go(one, cx);
                    cx.notify();
                  },
                  now.scroll,
                  now.tall,
                )
              : rows
                ? notice(now.empty, t.muted)
                : v_flex().flex_1(),
          () => rowBars(t, { tall: now.tall, icon: 0 }),
        ),
      );
  }
}
