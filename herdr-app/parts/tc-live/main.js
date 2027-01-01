// The made-up Herdr's page of parts (../../mock.mjs): every shared part in each of its states, live, so its buttons press, its menus and tooltips
// open and its fields take typing. All of one kind are together (kinds.js), since the point is to see where two differ.
//
// What's on it is the Kitchen sink's own list (../tc-parts/sections.js), which that photographs and checks, so a part added there is here too.
// The list and everything it draws with is a copy that gets live-kit.js, live-base.js and live-world.js for Herdr (putLive in mock.mjs).

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, theme } from "herdr";
import { partsByKind } from "./kinds.js";
import { drawn } from "./live-kit.js";
import { SECTIONS } from "./sections.js";
import { uiFont } from "./shared/interface-font.js";
import { ROW, TEXT, dress, lookOf } from "./shared/look.js";
import { Motion, lit } from "./shared/motion.js";
import { withBar } from "./shared/scroll-bar.js";
import { marksLayer } from "./shared/soft-marks.js";
import { Tips } from "./shared/tip.js";

const KINDS_WIDE = 208,
  PAD = 24,
  STATE_WIDE = 84, // So small ones stand in the same columns from one part to the next.
  LAST = "parts.kind";

// One part: its name, and its states in a line that wraps, each under what it is. A view of its own, so one that's slow or broken is only itself.
export class Part extends View {
  init({ own }, cx) {
    this.own = own;
    this.motion = new Motion();
    this.motion.tips = new Tips();
    this.made = own.make?.(cx); // For what no draw may make.
    this.isLive = true;
    this.kept = new Map(); // What a press has changed, by the name of what was pressed.
  }
  // The same thing at rest, pointed at and pressed, side by side. The first is for your own pointer, and the other two stay as they are.
  held(draw, { says = ["Resting", "Pointed at", "Pressed"], key = null, w = 72 } = {}) {
    return ["", "@over", "@down"].map((end, i) => {
      if (key && end) Object.assign(this.motion.key(`${key}${end}`), { x: 20, w, lit: true, down: end === "@down" });
      const el = draw(end);
      if (end) this.motion.over.add(`${key ?? ""}${end}`);
      return [says[i], el];
    });
  }
  // What goes in a switch for its choice, and a button's draw with whether it's on and what turns it.
  picks = (name, start, t) => [
    this.kept.get(name) ?? start,
    t,
    (id, cx) => {
      this.kept.set(name, id);
      cx.notify();
    },
  ];
  turns = (name, start, draw) => {
    const on = this.kept.get(name) ?? start;
    return draw(on, (cx) => {
      this.kept.set(name, !on);
      cx.notify();
    });
  };
  render(cx) {
    return this.motion.drawing(cx, () => {
      const t = dress(this.motion.on(theme(), cx));
      let states;
      try {
        drawn.clear();
        states = this.own.draw(t, this, cx).map(([says, el]) => [says, typeof el === "function" ? el() : el]);
        for (const id of drawn) this.motion.over.add(id);
        // What fades in by itself does so from the next draw on.
        if (drawn.size > (this.lit ?? 0)) cx.timer.after(0, (cx) => cx.notify());
        this.lit = drawn.size;
      } catch (error) {
        console.log(`tc-live ${this.own.id}: ${error?.stack ?? error}`);
        states = [
          [
            "",
            div()
              .text_color(t.error_words)
              .child(`Couldn't draw this one. ${error?.message ?? error}`),
          ],
        ];
      }
      return v_flex()
        .relative()
        .children(marksLayer(t, cx))
        .w_full()
        .gap(12)
        .py(16)
        .border_b_1()
        .border_color(lookOf(t).line)
        .font_family(uiFont())
        .text_size(TEXT)
        .text_color(t.foreground)
        .child(div().font_medium().child(this.own.name))
        .child(
          h_flex()
            .w_full()
            .flex_wrap()
            .items_start()
            .gap_x(26)
            .gap_y(14)
            .children(
              states.map(([says, el]) =>
                v_flex()
                  .gap(4)
                  .min_w(STATE_WIDE)
                  .max_w_full()
                  .children(says ? [div().text_size(11).text_color(t.dim).child(says)] : [])
                  .child(el),
              ),
            ),
        );
    });
  }
}

export default class Parts extends View {
  init(_props, cx) {
    this.motion = new Motion();
    this.motion.tips = new Tips();
    this.kinds = partsByKind(SECTIONS);
    this.views = new Map(); // By kind, made as it's first opened.
    if (checking()) return;
    this.open(this.kinds.find(({ id }) => id === localStorage.getItem(LAST)) ?? this.kinds[0], cx);
  }
  open(kind, cx) {
    this.kind = kind;
    localStorage.setItem(LAST, kind.id);
    if (!this.views.has(kind.id))
      this.views.set(
        kind.id,
        kind.parts.map((own) => cx.new(Part, { own })),
      );
    cx.notify();
  }
  render(cx) {
    if (checking()) return div();
    return this.motion.drawing(cx, () => {
      const t = dress(this.motion.on(theme(), cx)),
        { kind } = this;
      const list = v_flex()
        .id("parts-kinds")
        .size_full()
        .overflow_y_scroll()
        .p(8)
        .gap(1)
        .children(
          this.kinds.map((one) =>
            lit(t, `kind-${one.id}`, h_flex(), { radius: lookOf(t).corner })
              .relative()
              .flex_none()
              .h(ROW)
              .px(10)
              .items_center()
              .rounded(lookOf(t).corner)
              .cursor_pointer()
              .when(one === kind, (e) => e.bg(t.selected))
              .text_color(one === kind ? t.foreground : t.muted)
              .on_click((_e, cx) => this.open(one, cx))
              .child(one.name),
          ),
        );
      const page = v_flex()
        .id(`parts-of-${kind.id}`)
        .size_full()
        .overflow_y_scroll()
        .px(PAD)
        .pb(PAD)
        .children(this.views.get(kind.id) ?? []);
      return h_flex()
        .size_full()
        .items_start()
        .bg(t.background)
        .font_family(uiFont())
        .text_size(TEXT)
        .text_color(t.foreground)
        .child(
          withBar(
            t,
            "parts-kinds",
            list,
            div().relative().w(KINDS_WIDE).h_full().flex_none().border_r_1().border_color(lookOf(t).line),
          ),
        )
        .child(withBar(t, `parts-of-${kind.id}`, page, div().relative().flex_1().min_w(0).h_full()));
    });
  }
}
