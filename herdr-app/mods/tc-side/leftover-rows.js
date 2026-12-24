// The programs that sessions left running when they ended, last in the card at the sidebar's foot (usage-foot.js), each with a ×
// that ends it on a second press. What counts as one is leftovers.mjs's to say. It looks as the card opens and at no other time,
// and looks again right before it ends one.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { terminals } from "herdr";
import { ENDS, SIZE_PX, sized } from "./heavy-sessions.js";
import { LINE_PX, line } from "./parts.js";
import { iconButton } from "./shared/buttons.js";
import { Twice } from "./shared/close-twice.js";
import { figures } from "./shared/figures.js";
import { duration } from "./shared/format.js";
import { ROW, TEXT } from "./shared/look.js";
import { lights } from "./shared/motion.js";

const LOOK_MS = 30_000;
// What it found stands this long, so opening the card twice in a row looks once.
const OLD_MS = 60_000;
const COUNT = "leftovers",
  ALL = "all";

const keyOf = ({ pid, at }) => `${pid}-${at}`;

export class LeftoverRows {
  // `cards` has the card `id` this is in, and `run` starts leftovers.mjs.
  constructor(cards, id, run) {
    Object.assign(this, { cards, id, run });
    this.found = null; // Null before the first look, or { at, all }, where `all` is null when it couldn't look.
    this.looking = false;
    this.twice = new Twice();
    this.went = new Map(); // How each one you ended stands: "ending", "ended" or "stays".
  }

  // The terminals that are up on this computer, with the folder each works in.
  live() {
    return JSON.stringify(
      terminals()
        .filter((k) => k.state === "live" && !k.address.includes("/"))
        .map((k) => [k.address, k.cwd ?? ""]),
    );
  }

  opened(cx, now) {
    this.twice.armed = null;
    if (this.looking) return;
    // What you ended the last time the card was up is gone from it.
    if (this.found?.all) this.found.all = this.found.all.filter((one) => this.went.get(keyOf(one)) !== "ended");
    if (!cx || now - (this.found?.at ?? 0) < OLD_MS) return;
    this.found = null;
    this.went.clear();
    this.looking = true;
    cx.spawn(async (cx) => {
      const all = await this.run("list", [this.live()], LOOK_MS);
      this.looking = false;
      this.found = { at: Date.now(), all };
      if (all) localStorage.setItem(COUNT, String(all.length));
      cx.notify();
    });
  }

  // The first press asks, and the second ends them. `key` is one's own, or ALL.
  press(key, which, cx, now = Date.now()) {
    if (this.twice.press(key, cx, now) === "second") this.end(which, cx);
    cx.notify();
  }
  end(which, cx) {
    for (const one of which) this.went.set(keyOf(one), "ending");
    cx.spawn(async (cx) => {
      const gone = await this.run(
          "end",
          [this.live(), JSON.stringify(which.map(({ pid, at }) => ({ pid, at })))],
          LOOK_MS,
        ),
        ended = new Set((gone ?? []).map(keyOf));
      for (const one of which) this.went.set(keyOf(one), ended.has(keyOf(one)) ? "ended" : "stays");
      cx.notify();
    });
  }

  // ---- what it draws

  // A row's room is there from the start, and as many as there were last time, so the card holds still when they come.
  draw(t, now) {
    const all = this.found?.all ?? [],
      left = all.filter((one) => !this.went.has(keyOf(one))),
      room = this.found ? 1 : Math.max(1, Number(localStorage.getItem(COUNT)) || 0);
    return v_flex()
      .child(
        h_flex()
          .h(20)
          .mb(3)
          .justify_between()
          .child(div().font_medium().text_color(t.muted).child("Leftover programs"))
          .children(left.length > 1 ? [this.endAll(t, left)] : []),
      )
      .child(
        v_flex()
          .mx(-8)
          .min_h(room * ROW)
          .children(
            all.length
              ? all.map((one) => this.row(t, one, now))
              : [
                  h_flex()
                    .h(ROW)
                    .px(8)
                    .items_center()
                    .text_color(t.dim)
                    .child(!this.found ? "Looking…" : this.found.all ? "None" : "Couldn't look for any"),
                ],
          ),
      );
  }

  endAll(t, left) {
    const id = "leftover-all",
      armed = this.twice.on(ALL);
    return h_flex()
      .id(id)
      .h(20)
      .px(6)
      .mr(-6)
      .flex_none()
      .items_center()
      .rounded(6)
      .text_color(armed ? t.error_words : t.link)
      .cursor_pointer()
      .map(lights(t, id, { radius: 6 }))
      .on_click((_e, cx) => this.press(ALL, left, cx))
      .child(armed ? `Press again to end ${left.length}` : `End all ${left.length}`);
  }

  row(t, one, now) {
    const key = keyOf(one),
      id = `leftover-${key}`,
      went = this.went.get(key),
      armed = !went && this.twice.on(key),
      says = { ending: "Ending…", ended: "Ended", stays: "Still running" }[went];
    return h_flex()
      .id(id)
      .h(ROW)
      .pl(8)
      .pr(2)
      .gap(8)
      .items_center()
      .when(Boolean(went), (el) => el.text_color(t.dim))
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(6)
          .child(line(one.what).min_w(0))
          // Only what the name leaves.
          .child(line(one.folder).flex_1().min_w(0).text_color(t.dim)),
      )
      .child(
        h_flex()
          .flex_none()
          .h(LINE_PX)
          .line_height(`${LINE_PX}px`)
          .text_color(armed ? t.error_words : t.dim)
          .child(says ?? (armed ? "Press again to end" : duration(now - one.at))),
      )
      .children([
        h_flex()
          .flex_none()
          .min_w(SIZE_PX)
          .justify_end()
          .h(LINE_PX)
          .line_height(`${LINE_PX}px`)
          .when(went === "ended", (el) => el.opacity(0))
          .child(figures(sized(one.bytes), TEXT)),
      ])
      .child(
        went
          ? div().size(ROW).flex_none()
          : iconButton(`${id}-end`, ENDS, true, t, (cx) => this.press(key, [one], cx), "End this program")
              .text_color(armed ? t.error_words : t.dim)
              .when(armed, (el) => el.bg(t.selected).hover((s) => s.text_color(t.error_words))),
      );
  }
}
