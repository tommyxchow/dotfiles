// The buttons every mod draws: a square one with an icon, the same one that stays lit while its
// option is on, one with a label, and the solid one a group has at most one of.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { TEXT, ROW, FLOAT_RADIUS, ICON, WORDS_TALL, edge, lookOf, nested } from "./look.js";
import { textPx } from "./lines.js";
import { NO_FILL, lights, lit, more } from "./motion.js";
import { NAME_GAP } from "./session-line.js";
import { appIcon } from "./app-icon.js";
import { metal } from "./metal.js";
import { tipOn } from "./tip.js";
import { saysOf } from "./tip-face.js";

// Every button is flat but one: a fill at rest, a step more under the pointer and another while it's pressed, and its words stay
// where they are. The solid one is a key in a steel rim (metal.js), so depth says which one to press.

// Its words are in its tooltip, so they're also what it's called.
const square = (t, id, tip, base) =>
  base
    .size(ROW)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .text_size(TEXT)
    .map(tipOn(t, id, tip))
    .when(Boolean(tip), (e) => e.accessibility_label(saysOf(tip)));
const glyph = (icon) => (typeof icon === "string" && icon.endsWith(".svg") ? svg(icon).size(ICON) : icon);

// `icon` is an svg's path, or anything else to draw there. Disabled, it dims and ignores clicks. `radius` is for one inside a rounder or tighter box.
export function iconButton(id, icon, enabled, t, onClick, tip, radius = lookOf(t).corner) {
  return square(t, id, tip, enabled ? lit(t, id, div(), { radius }) : div().id(id).rounded(radius))
    .text_color(enabled ? t.muted : t.dim + "80")
    .when(enabled, (e) =>
      e
        .relative()
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground)),
    )
    .on_click((e, cx) => {
      if (enabled) onClick(cx, e);
    })
    .child(glyph(icon));
}

// An icon that stays highlighted while its option is on. Faded, it still works: it only
// says there's nothing for it to act on right now. `radius` is as for iconButton.
export function toggleButton(id, icon, on, tip, t, onClick, faded = false, radius = lookOf(t).corner) {
  return square(t, id, tip, lit(t, id, div(), { ...(on && more(t)), radius }))
    .relative()
    .cursor_pointer()
    .text_color(on ? t.foreground : t.muted)
    .when(faded && !on, (e) => e.opacity(0.4))
    .when(on, (e) => e.bg(t.selected))
    .hover((s) => s.text_color(t.foreground))
    .on_click((_e, cx) => onClick(cx))
    .child(glyph(icon));
}

// Gives `el`, a button with its id, its three fills. The last two are laid over the first. Call it before the words.
export const faced = (t, id, el, { face, over, press }, radius = lookOf(t).corner) =>
  el
    .rounded(radius)
    .bg(face)
    .cursor_pointer()
    .map(lights(t, id, { radius, color: over, press }));

// The second press of a double click. Where the first one took a button away or moved it, this one lands on what came in its place:
// a pick puts Send under the pointer, and Send puts the way on to the next doc there.
export const isTwice = (e) => e?.click_count > 1;

// The filled button, for the one thing a group is there to do. Off, it's dim, in a fill laid over what it's on,
// so it's still a button inside a text box, which is a card's color in light. `ends` is for one that ends work for good, and is red.
// `radius` is as for iconButton.
// It does what can't be taken back, like sending, so only a press meant for it counts.
export function solidButton(id, label, t, onClick, off = false, ends = false, radius = lookOf(t).corner) {
  const el = h_flex()
    .id(id)
    .h(ROW)
    .px(13)
    .min_w(72)
    .flex_none()
    .items_center()
    .justify_center()
    .text_size(TEXT)
    .line_height(WORDS_TALL)
    .font_semibold();
  return (
    off
      ? el.rounded(radius).bg(lookOf(t).over).text_color(t.dim).child(div().min_w(0).truncate().child(label))
      : metal(t, id, el, label, {
          color: ends ? t.ends : t.solid,
          words: ends ? t.background : t.solid_foreground,
          tall: ROW,
          radius,
          lift: ends ? 0.2 : undefined,
          tint: ends ? 0.45 : 0,
        })
  ).on_click((e, cx) => {
    cx.stop_propagation();
    if (!off && !isTwice(e)) onClick(cx);
  });
}

// What the solid one says when it sends: who it goes to is the quieter half, since what a press does is Send.
// `app` is its harness, where that's known. That icon goes 1px down, so it stands on the words' own line: centered, it looked too high.
export function sendWords(t, who, on = true, app = null) {
  const quiet = (words) =>
      div()
        .font_medium()
        .whitespace_nowrap()
        .when(on, (e) => e.text_color(`${t.solid_foreground}a6`))
        .child(words),
    icon = appIcon(app, ICON, on ? { ...t, foreground: t.solid_foreground } : { ...t, foreground: t.dim });
  return h_flex()
    .items_center()
    .child("Send")
    .children(
      icon
        ? [
            quiet(" to\u00a0"),
            div()
              .relative()
              .top(1)
              .mr(NAME_GAP)
              .flex_none()
              .when(!on, (e) => e.opacity(0.65))
              .child(icon),
            quiet(who),
          ]
        : [quiet(` to ${who}`)],
    );
}

// A button with words, and an icon before them when it has one. Its click goes no further, so
// it can sit on a row that has a click of its own. `quiet` leaves its fill off until it's pointed at, for one beside
// something that should be read first, or that repeats down a list. `filled` is for the one action of a box,
// with corners to run level inside a card's, and `radius` is as for iconButton.
export function textButton(
  id,
  label,
  t,
  onClick,
  icon = null,
  quiet = false,
  filled = false,
  radius = filled ? FLOAT_RADIUS : lookOf(t).corner,
) {
  const glyph = typeof icon === "string" ? svg(icon).size(ICON).flex_none() : icon;
  const { key, keyOver, keyPress } = lookOf(t);
  if (!quiet && key !== NO_FILL)
    return faced(
      t,
      id,
      h_flex().id(id).h(ROW).px(11).gap(6).flex_none().items_center(),
      { face: key, over: keyOver, press: keyPress },
      radius,
    )
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .font_medium()
      .text_color(t.foreground)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
        cx.notify();
      })
      .when(Boolean(glyph), (e) => e.child(glyph))
      .child(label);
  return lit(t, id, h_flex(), { radius: quiet ? radius : radius - 1 })
    .relative()
    .h(ROW)
    .px(10)
    .gap(6)
    .flex_none()
    .items_center()
    .rounded(radius)
    .when(!quiet, (e) => e.border_1().border_color(filled ? t.border : edge(t)))
    .when(filled, (e) => e.bg(t.selected))
    .cursor_pointer()
    .text_size(TEXT)
    .line_height(WORDS_TALL)
    .font_medium()
    .text_color(filled ? t.foreground : t.muted)
    .hover((s) => s.text_color(t.foreground))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
      cx.notify();
    })
    .when(Boolean(glyph), (e) => e.child(glyph))
    .child(label);
}

// A quiet link under a list or a text: its words start where the rows' do, and its highlight reaches as far out as theirs.
const REACH = 8;
export const hung = (link) => link.px(REACH).ml(-REACH);

// A few choices of which one holds, side by side in one track, like Branch, Uncommitted and Last
// commit. Only the picked one is filled and a pointed-at one just brightens its words, since two
// filled ones read as two picks. Pressing the picked one does nothing, so it doesn't light up either. Each choice is { id, label } and maybe a `tip`, or an `icon` to draw
// in place of its words where there's no room for them.
const CHOICE_PAD = 9,
  CHOICE_ICON = 28;
export const iconSwitchPx = (count) => 4 + count * CHOICE_ICON;
export const switchPx = (labels) => 4 + labels.reduce((sum, label) => sum + 2 * CHOICE_PAD + textPx(label, TEXT), 0);
export function switcher(name, choices, picked, t, onPick) {
  const { corner, picked: fill } = lookOf(t);
  // 24px choices inside 2px of track, so the whole thing is a row tall like its neighbors.
  return h_flex()
    .h(ROW)
    .p(2)
    .flex_none()
    .items_center()
    .rounded(corner)
    .bg(t.hover)
    .children(
      choices.map(({ id, label, tip, icon }) =>
        h_flex()
          .id(`${name}-${id}`)
          .h(ROW - 4)
          .when(Boolean(icon), (e) => e.w(CHOICE_ICON).justify_center())
          .when(!icon, (e) => e.px(CHOICE_PAD))
          .flex_none()
          .items_center()
          .rounded(nested(corner, 2))
          .cursor_pointer()
          .text_size(TEXT)
          .line_height(WORDS_TALL)
          .font_medium()
          .text_color(id === picked ? t.foreground : t.muted)
          .when(id === picked, (e) => e.bg(fill))
          .hover((s) => s.text_color(t.foreground))
          .active((s) => s.bg(id === picked ? fill : t.selected))
          .map(tipOn(t, `${name}-${id}`, tip))
          .on_click((_e, cx) => onPick(id, cx))
          .child(icon ? svg(icon).size(ICON) : label),
      ),
    );
}
