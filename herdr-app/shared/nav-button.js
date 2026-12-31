// The button of the window's top row that goes to a part of it and stays filled while that's up: Home, Agents, Docs and Activity at its
// left (page-buttons.js), and Files and Changes at its right (tc-tabs). One size, one look and one way to light up for all six.

import { div, svg } from "gpui-kit";
import { cornerDot } from "./news-dot.js";
import { h_flex } from "gpui-base";
import { figures } from "./figures.js";
import { CAP } from "./folded.js";
import { apart } from "./gaps.js";
import { ICON, ROW, TEXT, WORDS_TALL, lookOf, raised, seenOver, standsOff, textStyle, typeSize } from "./look.js";
import { panelKeys, LIT, NO_FILL, isStill, lit, more } from "./motion.js";

// How tall one is, a step over every other button in the row, since these are pressed all day, and the row has the room. With gaps each set
// lies in a box that floats, where one is as tall as a tab is in the tabs', so all that's filled along the window's top is one line of one height.
export const TALL = 32;
export const buttonTall = () => (apart() ? ROW : TALL);
// Its corner. In that box it's a pill like a tab, since the box's ends are round (5 in from an end of 19 leaves 14), and by itself on a flat row it's any button's.
export const navCorner = (t) => (apart() ? ROW / 2 : lookOf(t).corner);
// What fills the one that's up, or is held down, unless it's given its own. In a box it's what fills the open tab right beside it.
const onFill = (t) => lookOf(t)[apart() ? "capOn" : "page"];
// What floats in the window's frame along its top: a box with round ends, and what's in it lies as far in on every side. Its fill ends inside its
// line, which is see-through, so the line is as red as the window's light is right there (window-light.js).
export { CAP };
export const CAP_IN = (CAP - ROW) / 2;
export const capsule = (t, left, wide) =>
  div()
    .absolute()
    .left(left)
    .map((el) => (wide === null ? el.right(0) : el.w(wide)))
    .h(CAP)
    .rounded(CAP / 2)
    .border_1()
    .border_color(lookOf(t).capLine)
    .map(raised.card)
    .child(
      div()
        .absolute()
        .inset_0()
        .rounded(CAP / 2 - 1)
        .bg(lookOf(t).cap),
    );
// What the row looks like behind what lies on it, so a mark's clear edge doesn't show as a disc: its color is see-through, over the shadow
// it casts itself, which is two of a tenth.
const OWN_SHADOW = "#00000030";
export const capSeen = (t) => seenOver(seenOver(t.chrome, OWN_SHADOW), lookOf(t).cap);
// What's between two of them, and between the last and the button of another kind beside it. They're closer to each other, so they read as one set.
export const GAP = 2,
  BREAK = 4;
// What's between an icon, a name and a number.
export const BESIDE = 5;

// A name comes in this way, and so does the number after it where the row makes room for it.
export const NAME_IN = { duration: 100, delay: 120, easing: "ease-out" };
// It has faded before its icon slides far, and comes once the icon is there, so none is read over the next button.
const NAME_OUT = { duration: 80, easing: "ease-out" };
// How such buttons get from icons with their names to icons alone, wherever a row does that as its room changes: `fades` and `moves` for each of them,
// and `slides`, how they move right now. `id` is the row's, and a change of `now` slides them too. `tight` is where the row has no room for them on
// the way, so they're there at once.
export function foldNames(motion, id, named, now, tight = false) {
  const put =
      motion?.aside?.(id, named, "top", (el, up) =>
        el.opacity(up ? 1 : 0).transition("opacity", named ? NAME_IN : NAME_OUT),
      ) ?? (named ? (el) => el : null),
    slides = motion?.asideMoves?.(id, now),
    atOnce = isStill() || tight;
  return {
    // The icons are in the middle at once then, so a name on its way out would lie over the next button.
    fades: atOnce ? (named ? (el) => el : null) : put,
    slides: atOnce ? null : slides,
    // Herdr moves only what had a policy the draw before.
    moves: atOnce ? undefined : (el, side) => el.transition(side, slides ?? { duration: 1 }),
  };
}
const comes = (t, el, room) => {
  const here = t.motion?.here?.("page-count") ?? true;
  return el.opacity(here || !room ? 1 : 0).transition("opacity", NAME_IN);
};

// The button, `width` wide. `on` is the part you're in, and `up` one that shows but isn't that. `round` is its corner. `moves` is how it gets from one width to the next, and
// `down` hears each press with its button.
export const navButton = (
  t,
  id,
  { width, tall = buttonTall(), round = navCorner(t), on, up = on, fill = null, moves = (el, _side) => el, down },
) =>
  // Held down it's filled as it will be once its part is there, so the press shows at once, and where it is. A fill that went over from
  // the one before came late, on top of the one under the pointer.
  lit(t, id, h_flex(), { radius: round, ...(on ? more(t) : { press: fill ?? onFill(t) }) })
    .relative()
    .h(tall)
    .w(width)
    .flex_none()
    .items_center()
    .cursor_pointer()
    // A press on one isn't the start of a drag of the window, and none gets to the stop under it, which would take the keyboard.
    .map((el) =>
      ["left", "right", "middle"].reduce(
        (el, button) =>
          el.on_mouse_down(button, (e, cx) => {
            cx.stop_propagation();
            down?.(button, e, cx);
          }),
        el,
      ),
    )
    .map((el) => moves(el, "width"))
    .text_size(TEXT)
    .line_height(WORDS_TALL)
    .map(textStyle.button)
    .text_color(up ? t.foreground : t.muted)
    .hover((s) => s.text_color(t.foreground))
    .when(on, (e) => (fill ? e.bg(fill) : e.bg(onFill(t)).when(apart(), standsOff(t))))
    .when(up && !on, (e) =>
      e.child(
        // Its own, since a border on the button would push the icon in by its width.
        div().absolute().top(0).left(0).size_full().rounded(round).border(1).border_color(lookOf(t).line),
      ),
    );

// What's in it: an icon that starts at `left`, and with `fades`, which says how it's drawn while it comes and goes, its name. `count` is a number in
// `color` after the name, or in place of the icon when `leading`. `dot` is the color on the icon where there's no name or number.
export const navFace = (
  t,
  id,
  {
    icon,
    name,
    left,
    glyph = ICON,
    tall = buttonTall(),
    named = true,
    fades = (el) => el,
    count = 0,
    leading = false,
    color = null,
    dot = null,
    on = false,
    fill = null,
    makesRoom = false,
    moves = (el, _side) => el,
  },
) =>
  moves(div().id(`${id}-face`).absolute().top(0).left(left).h(tall), "left")
    .flex()
    .items_center()
    .child(
      leading
        ? h_flex()
            .id(`${id}-count`)
            .w(glyph)
            .flex_none()
            .justify_center()
            .text_color(color)
            .child(figures(count, count > 9 ? typeSize.small : TEXT))
        : svg(icon).size(glyph).flex_none(),
    )
    .when(Boolean(fades), (e) =>
      e.child(
        fades(h_flex().id(`${id}-name`))
          .absolute()
          .top(0)
          .bottom(0)
          .left(ICON + BESIDE)
          .gap(BESIDE)
          .items_center()
          .whitespace_nowrap()
          .child(name)
          .when(count > 0 && !leading, (e) =>
            e.child(
              comes(t, div().id(`${id}-count`), makesRoom)
                .flex_none()
                .text_color(color)
                .child(figures(count, TEXT)),
            ),
          ),
      ),
    )
    .when(Boolean(dot), (e) =>
      e.child(
        cornerDot(t, glyph / 2, tall / 2, { ground: on ? (fill ?? onFill(t)) : t.chrome, color: dot })
          .id(`${id}-dot`)
          .opacity(named && count > 0 ? 0 : 1)
          .transition("opacity", LIT),
      ),
    );

// Where Tab stops for one, `el` in its button's place and size: a ring while it has the keyboard, and Enter or Space does what a press does.
// It's drawn before the button, so a press gets to the button first and leaves the keyboard where it was.
export const navStop = (t, id, el, { label, press, round = navCorner(t) }) =>
  el
    .id(`${id}-stop`)
    .rounded(round)
    .border(2)
    .border_color(NO_FILL)
    .role("button")
    .accessibility_label(label)
    .tab_index(0)
    .focus((s) => s.border_color(t.focus))
    .map(
      panelKeys(t, (e, cx) => {
        if (e.is_held || (e.key !== "enter" && e.key !== "space")) return;
        cx.stop_propagation();
        press(cx);
        cx.notify();
      }),
    );
