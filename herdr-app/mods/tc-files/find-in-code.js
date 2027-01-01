// Finding in the code you're reading: Ctrl+F, or Cmd+F on a Mac, as in Changes, in the same bar over the code. The code stays where it is as
// that opens and goes, and what you had picked in a line is what it looks for first.

import { InputState, h_flex } from "gpui-base";
import { iconButton } from "./shared/buttons.js";
import { field } from "./shared/field.js";
import { findSteps } from "./shared/float-bar.js";
import { BAR, WORDS_TALL, distance, EDGE } from "./shared/look.js";
import { LINE_MOST, inOrder } from "./code-lines.js";
import { matchRanges } from "./files.js";

const MOST = 2000,
  // The view puts the middle of what you saw in its middle, which the bar moves down by half its own height.
  HALF = BAR / 2;

export class FindInCode {
  constructor(panel, keeps) {
    this.panel = panel;
    this.open = this.focused = false;
    this.words = "";
    this.at = -1;
    this.input = InputState.new({ placeholder: "Find in this file" });
    this.input.on("change", (_e, cx) => {
      this.look(this.input.value(), cx);
      cx.notify();
    });
    this.input.on("submit", (e, cx) => {
      this.step(e?.shift ? -1 : 1, cx);
      cx.notify();
    });
    for (const on of [true, false])
      this.input.on(on ? "focus" : "blur", (_e, cx) => {
        if (on) keeps.on(this.input, () => false);
        else keeps.off(this.input);
        this.focused = on;
        cx.notify();
      });
  }

  // The code as you read it. The box you type in is Herdr's, and can't show what was found.
  get view() {
    const { code, place, edit } = this.panel;
    return code && !place && !edit.now ? code : null;
  }
  start(cx, words) {
    const { view } = this;
    if (!view) return;
    const [from, to] = inOrder(view.anchor, view.caret),
      picked = from.line === to.line ? view.words() : "";
    const opens = !this.open,
      isStill = opens && view.layout && !view.goal,
      covers = isStill && view.y >= 1; // Over the first rows, or else the code moves down as it opens.
    this.open = true;
    this.input.set_value((words ??= picked || (opens ? "" : this.words)));
    this.look(words, cx, picked === words ? from : null, covers ? BAR : 0);
    this.closeCards(cx);
    if (isStill && !view.goal) {
      const hit = this.hits()[this.at],
        { top, foot } = hit ? view.boxOf(hit.line, hit.from) : { top: BAR, foot: 0 };
      if (covers ? top < BAR : foot > view.height - BAR) view.goal = { line: hit.line };
      else view.goal = { y: covers ? view.y + HALF - 0.5 : -HALF }; // A whole half rounds a pixel too far.
    }
    this.input.focus();
    this.input.set_selected_range({ start: 0, end: words.length }); // The first key takes its place.
    cx.notify();
  }
  // Where the caret goes as you start typing from here: the one you're at, while it's in view.
  caret() {
    const { view } = this,
      hit = this.hits()[this.at];
    if (!hit || !view.sees(hit.line, BAR)) return null;
    const at = view.code.offsetOf({ line: hit.line, at: hit.from });
    return { start: at, end: at };
  }
  // A card is about a line that may be about to move, and would cover what's found.
  closeCards(cx) {
    for (const one of [this.panel.who, this.panel.names, this.panel.problems]) if (one.card.isUp) one.close(cx);
  }
  // Leaves the one you were at picked, so it's where you go on from, unless you just picked something else. As you start typing, the bar for that
  // comes under the code as this one goes, so its height stays and its middle moves by a whole bar.
  close(cx, { isElse = false, toType = false } = {}) {
    const { view } = this,
      hit = isElse ? null : this.hits()[this.at];
    if (view && hit) {
      view.anchor = { line: hit.line, at: hit.from };
      view.caret = { line: hit.line, at: hit.to };
    }
    if (view) view.goTo(view.y - (toType ? BAR : HALF));
    this.gone();
    this.input.blur();
    this.panel.handle.focus();
    cx.notify();
  }
  gone() {
    this.open = false;
    if (this.view) this.view.marks = null;
  }

  // Each as { line, from, to }. The file may have changed, or be another one, since they were counted.
  hits() {
    const { view, words, found } = this;
    if (!this.open || !view || !words) return [];
    if (found?.view === view && found.words === words) return found.hits;
    const hits = [];
    for (let line = 0; line < view.code.count && hits.length <= MOST; line++)
      // What's past there isn't drawn, and one line of minified code can have thousands.
      for (const [from, to] of matchRanges(view.code.raw(line).slice(0, LINE_MOST), words)) {
        hits.push({ line, from, to });
        if (hits.length > MOST) break;
      }
    this.found = { view, words, hits };
    this.at = Math.min(Math.max(0, this.at), hits.length - 1);
    return hits;
  }
  // The first from `from` or the top of the view on, less what's `covered` there, and only one out of sight moves it.
  look(words, cx, from = null, covered = 0) {
    this.words = words;
    const hits = this.hits(),
      { view } = this,
      top = from?.line ?? (view?.layout && !view.goal ? view.firstSeen(covered) : (view?.anchor.line ?? 0));
    if (!hits.length) return;
    this.at = Math.max(
      0,
      hits.findIndex((hit) => hit.line > top || (hit.line === top && hit.from >= (from?.at ?? 0))),
    );
    this.show(cx);
  }
  step(by, cx) {
    const { length } = this.hits();
    if (!length) return;
    this.at = (this.at + by + length) % length;
    this.show(cx);
  }
  show(cx) {
    this.closeCards(cx);
    const { line, from, to } = this.hits()[this.at];
    this.view.reveal(line, from, to);
  }

  // What the view tints, before it's drawn.
  lay(view) {
    const hits = this.hits();
    view.marks = hits.length ? { hits, at: this.at } : null;
  }
  bar(t) {
    if (!this.open || !this.view) return [];
    const { length } = this.hits(),
      some = length > 0;
    const button = (id, icon, on, does, tip) =>
      iconButton(
        id,
        icon,
        on,
        t,
        (cx) => {
          does(cx);
          cx.notify();
        },
        tip,
      );
    return [
      h_flex()
        .h(BAR)
        .flex_none()
        .px(EDGE)
        .gap(distance.set)
        .items_center()
        .line_height(WORDS_TALL)
        .border_b(1)
        .border_color(t.border)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(field(t, "find-text", this.input, this.focused).flex_1().min_w(0))
        .child(
          findSteps(
            t,
            {
              typed: Boolean(this.words),
              state: this,
              at: this.at,
              count: Math.min(length, MOST),
              more: length > MOST ? "+" : "",
            },
            button("find-prev", "mods/tc-docs/chevron-up.svg", some, (cx) => this.step(-1, cx), {
              title: "Previous match",
              keys: ["⇧", "Enter"],
            }),
            button("find-next", "mods/tc-docs/chevron-down.svg", some, (cx) => this.step(1, cx), {
              title: "Next match",
              keys: ["Enter"],
            }),
            button("find-close", "mods/tc-docs/x.svg", true, (cx) => this.close(cx), { title: "Close", keys: ["Esc"] }),
          ),
        ),
    ];
  }
}
