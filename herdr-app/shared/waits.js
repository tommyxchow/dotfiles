// For a place that waits again and again, like a folder's list or the file that's open: nothing for a moment, then bars where its rows will
// be, then the rows in one crossfade (skeleton.js). A place that waits once, as its page starts, takes a `Wait` of its own.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { ICON, ROW, TEXT, titleLine } from "./look.js";
import { titleSize } from "./reading-font.js";
import { readingBody } from "./reading-font.js";
import { ROWS, Wait, bar, block, fainter, space } from "./skeleton.js";

const UNSEEN = 1000; // A busy computer draws them well within this.
export class Waits {
  wait = null;
  waiting = false;
  seen = false; // Whether the bars that are up were ever drawn.
  // Each draw says whether it still waits, before it asks for `fade`, `bars` or `over`. One that's asked for its look alone has no `cx`, and starts nothing.
  look(waiting, cx) {
    this.waiting = waiting;
    if (!cx) return this;
    // Bars that came up while this place was off screen are none that anyone saw, so what's here now doesn't start with them.
    if (this.wait?.from && !this.seen) {
      if (Date.now() - this.wait.from > UNSEEN) this.wait = null;
      else this.seen = true;
    }
    if (waiting && (!this.wait || this.wait.ends)) {
      const wait = (this.wait = new Wait());
      this.seen = false;
      wait.start(cx, () => this.waiting && this.wait === wait);
    } else if (!waiting && this.wait) {
      this.wait.look(true, cx);
      if (this.wait.bars === null) this.wait = null;
    }
    return this;
  }
  // The same in a box with a size of its own: what waits goes through `fade`, and the bars are the box's last child.
  fade(el) {
    return this.wait && this.wait.bars !== null ? this.wait.real(el) : el;
  }
  // A box that has `px` with what's in it now, and goes there with the words (skeleton.js).
  box(id, el, px) {
    return this.wait ? this.wait.box(id, el, px) : el;
  }
  // What's in a box, where the page can't say how tall that is, and how tall it was.
  measured(id, el) {
    return this.wait ? this.wait.measured(id, el) : el;
  }
  tall(id) {
    return this.wait?.rooms.get(id)?.now;
  }
  bars(id, skeleton) {
    return this.wait ? this.wait.layer(`${id}-bars`, skeleton) : [];
  }
  // `el` fills what's left of a column, with `skeleton()` over it for as long as that shows.
  over(id, el, skeleton) {
    const { wait } = this;
    if (!wait || wait.bars === null) return el;
    const fills = (one) => one.flex_1().min_h(0);
    return v_flex()
      .map(fills)
      .id(id)
      .relative()
      .child(wait.real(v_flex().id(`${id}-words`).map(fills)).child(el))
      .children(wait.layer(`${id}-bars`, skeleton));
  }
}

// Rows of a list `pad` from its edge, each with its `icon` `left` of that, its name, and `end` px of something at its right. `real` is what came:
// { name, end, inset } in px for each row, so its bars go to those lengths.
const NAMES = [148, 104, 176, 92, 132, 118, 160];
export const rowBars = (
  t,
  { pad = 6, left = 8, gap = 6, icon = ICON, end = 0, rows = ROWS, tall = ROW, real = [] } = {},
) =>
  v_flex()
    .p(pad)
    .children(
      Array.from({ length: rows }, (_, i) =>
        fainter(h_flex(), i)
          .h(tall)
          .flex_none()
          .px(left)
          .gap(gap)
          .items_center()
          .child(space(real[i]?.inset ?? 0).mr(-gap))
          .children(icon ? [block(t, icon, icon, 4)] : [])
          .child(
            div()
              .flex_1()
              .min_w(0)
              .child(bar(t, real[i]?.name ?? NAMES[i % NAMES.length], TEXT, tall)),
          )
          .children(end ? [bar(t, real[i]?.end ?? end, TEXT, tall).flex_none()] : []),
      ),
    );

// Lines of code, each `line` tall and `left` in, stepping in and out as code does. Their numbers end `numbers` in. `real` is the lines that
// came, as text, and `wraps` how many characters fit in one.
const LINES = [
  [0, 220],
  [0, 300],
  [2, 260],
  [2, 180],
  [4, 240],
  [2, 90],
  [0, 40],
];
export function codeLines(real, wraps = Infinity) {
  const out = [],
    most = Math.max(8, wraps); // A panel can be narrower than its numbers for a moment.
  for (const text of real) {
    let rest = text.replaceAll("\t", "  ").trimEnd();
    do {
      const cut = rest.length > most ? rest.lastIndexOf(" ", most) + 1 || most : rest.length,
        said = rest.slice(0, cut).trimEnd(),
        steps = said.length - said.trimStart().length;
      out.push([steps, said.length - steps]);
      rest = rest.slice(cut);
    } while (rest && out.length < LINES.length);
    if (out.length >= LINES.length) break;
  }
  return out;
}
export const codeBars = (t, { left, numbers = 0, line, size, top = 0, real = null, wraps }) => {
  const came = real && codeLines(real, wraps);
  return v_flex()
    .pt(top)
    .children(
      LINES.map(([steps, wide], i) =>
        came ? [came[i]?.[0] ?? 0, (came[i]?.[1] ?? 0) * size * 0.6] : [steps, wide],
      ).map(([steps, wide], i) =>
        fainter(h_flex(), i)
          .h(line)
          .flex_none()
          .children(
            numbers
              ? [
                  h_flex()
                    .w(numbers)
                    .flex_none()
                    .justify_end()
                    .child(bar(t, 10, size, line)),
                ]
              : [],
          )
          .child(space(left - numbers + steps * size * 0.6))
          .child(bar(t, wide, size, line)),
      ),
    );
};

// A page of words in its `column`, `left` in: its title, `title` px wide, and a paragraph or two.
const PARTS = [0.96, 1, 0.62, 0, 0.98, 0.93, 1, 0.4];
export function pageBars(t, { column, left, title = column * 0.6 }) {
  const { size, line } = readingBody();
  return v_flex()
    .pl(left)
    .pt(32)
    .child(bar(t, title, titleSize(column), Math.round(titleSize(column) * titleLine)))
    .child(div().h(14))
    .children(
      PARTS.map((part, i) =>
        part ? fainter(div(), i * 0.8).child(bar(t, column * part, size, Math.round(size * line))) : div().h(16),
      ),
    );
}
