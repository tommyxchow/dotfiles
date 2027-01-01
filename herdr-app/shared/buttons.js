// The three kinds of button every mod draws: the main one, which a group has at most one of (solidButton), a plain one with words (textButton) and an icon
// by itself (iconButton). Each other one is one of those with something its place asks for:
// - toggleButton: an icon that stays lit while its option is on
// - sendArrow: the main one in the field it sends, where there's no room for words
// - lowButton: a plain one in a row of two lines, which 28 would make taller
// - shortButton: a word or an icon in a line of text, quiet until it's pointed at, which Copy (page.js) and By project are
// - actionButton (actions.js): the main one of a card, as wide for each thing it can say
// - navButton: the pages' row, whose fill slides from one to the next
// What's called after its job, like Undo or Send both now, is one of these with its words. The Inbox's Send is the main one as low as its line.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  TEXT,
  ROW,
  ICON,
  WORDS_TALL,
  edge,
  lookOf,
  nested,
  shortCorner,
  standsOff,
  textStyle,
  FADE,
  isDark,
} from "./look.js";
import { textPx } from "./lines.js";
import { COVERED, HELD, NO_FILL, PICK, isStill, lights, lit, more, slid } from "./motion.js";
import { NAME_GAP } from "./session-line.js";
import { appIcon } from "./app-icon.js";
import { isEarly, pressOf, pressedWell, saysEarly, stands, turnedDown } from "./meant.js";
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
    .when(faded && !on, (e) => e.opacity(FADE.off))
    .when(on, (e) => e.bg(t.selected))
    .hover((s) => s.text_color(t.foreground))
    .on_click((_e, cx) => onClick(cx))
    .child(glyph(icon));
}

// A button in a line shorter than a row, like a heading or a tab: one word or an icon, quiet until it's pointed at. An icon's is a square, and
// one with words has `pad` at its sides. What it does, says and holds goes on it like on any element.
export const shortButton = (t, id, tall, { pad = null, color = t.muted, over = t.foreground, ...fills } = {}) =>
  lit(t, id, h_flex(), { radius: shortCorner(t, tall), ...fills })
    .h(tall)
    .map((e) => (pad === null ? e.w(tall) : e.px(pad)))
    .flex_none()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .text_color(color)
    .hover((s) => s.text_color(over));

// The box of something that's on or off, like GitHub's own Viewed. What it's in is pressed, and the filled one fades in over the empty one.
const TICK = 14,
  TICK_CORNER = 4; // Any rounder and it reads as a dot to pick one of.
export const tickBox = (t, id, on) =>
  div()
    .relative()
    .size(TICK)
    .flex_none()
    .child(div().absolute().inset_0().rounded(TICK_CORNER).border_1().border_color(lookOf(t).faint).bg(t.background))
    .child(
      div()
        .id(id)
        .absolute()
        .inset_0()
        .rounded(TICK_CORNER)
        .bg(t.solid)
        .flex()
        .items_center()
        .justify_center()
        .opacity(on ? 1 : 0)
        .transition("opacity", PICK)
        .child(svg("mods/tc-docs/check.svg").size(10).text_color(t.solid_foreground)),
    );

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
const PRESS_AGAIN = "Press again"; // On one whose press came too soon to count.

// The one that sends what's in a field, inside it at the end of its last line: an arrow, there once there's something to send. Its room is kept from the
// start by whoever draws the field, so no word moves or wraps anew as it comes. What a press does is in its tooltip, since there's no word on it.
const ARROW_UP = "mods/tc-docs/arrow-up.svg";
export const sendIcon = (color) => svg(ARROW_UP).size(ICON).flex_none().text_color(color);
export function sendArrow(t, id, onClick, { off = false, tip = null, radius = lookOf(t).corner, of = "" } = {}) {
  const early = !off && isEarly(id, of);
  if (!off) stands(id, of);
  const el = h_flex().id(id).size(ROW).flex_none().items_center().justify_center();
  return (
    off
      ? el.rounded(radius).bg(lookOf(t).over).child(sendIcon(t.dim))
      : metal(t, id, el, sendIcon(t.solid_foreground), {
          color: t.solid,
          words: t.solid_foreground,
          tall: ROW,
          radius,
        })
  )
    .map(tipOn(t, id, tip))
    .when(Boolean(tip), (e) => e.accessibility_label(saysOf(tip)))
    .when(early, (e) =>
      e.child(
        div()
          .absolute()
          .right(ROW + 6)
          .whitespace_nowrap()
          .text_size(TEXT)
          .text_color(t.muted)
          .bg(lookOf(t).field)
          .child(PRESS_AGAIN),
      ),
    )
    .on_click((e, cx) => {
      cx.stop_propagation();
      if (!off) pressed(e, cx, id, onClick);
    });
}

export const SOLID_MIN = 72;
export const BUSY = /** @type {const} */ ("busy");
// The filled button, for the one thing a group is there to do. It always looks the same and answers every press (Tommy, 12/31: one that's dim till all is
// filled in never says what's missing). `off` is what keeps it from doing it now:
// - a function while something's missing, which a press runs in place of `onClick`: it says what, next to the spot, and goes there
// - BUSY while it's at it, and then it takes no second press
// - true where there's nothing left to do, like one that says "Sent". Only that one is dim, in a fill laid over what it's on, so it's still a button
//   inside a text box, which is a card's color in light.
// `ends` is for one that ends work for good, and is red.
// `radius` is as for iconButton.
// It does what can't be taken back, like sending, so only a press meant for it counts (meant.js), and one that came too soon is said on the
// button, as is one that `onClick` turned down by giving false. `again` is for one that can be taken back, and that comes where another was
// pressed: any quick press there is meant. `of` is what it's about, for one that stays in its place and goes on to the next thing,
// and `here` its name among all that are up, where more than one can have its id.
export function solidButton(
  id,
  label,
  t,
  onClick,
  /** @type {boolean | "busy" | ((cx: any, e: any) => unknown)} */ off = false,
  ends = false,
  radius = lookOf(t).corner,
  again = false,
  of = "",
  here = id,
) {
  const busy = off === BUSY,
    missing = typeof off === "function" ? off : null;
  if (!off || missing) stands(here, of);
  if (!off && isEarly(here, of)) label = PRESS_AGAIN;
  const el = h_flex()
    .id(id)
    .h(ROW)
    .px(13)
    .min_w(SOLID_MIN)
    .flex_none()
    .items_center()
    .justify_center()
    .text_size(TEXT)
    .line_height(WORDS_TALL)
    .map(textStyle.primary);
  return (
    off && !busy && !missing
      ? el.rounded(radius).bg(lookOf(t).over).text_color(t.dim).child(div().min_w(0).truncate().child(label))
      : metal(t, id, el, label, {
          color: ends ? t.ends : t.solid,
          // Held down it's darker, and in dark its words would be too near that.
          words: ends ? (busy && isDark(t) ? t.foreground : t.background) : t.solid_foreground,
          tall: ROW,
          radius,
          held: busy,
          lift: ends ? 0.2 : undefined,
          tint: ends ? 0.45 : 0,
        })
  ).on_click((e, cx) => {
    cx.stop_propagation();
    // The second press of a double click isn't for what came up under it, so it doesn't ask for anything either.
    if (missing && pressOf(e, here) === "meant") missing(cx, e);
    if (off) return;
    pressed(e, cx, here, onClick, again);
  });
}
// One that landed on it by a double click, or that sent nothing, has it ask for another.
function pressed(e, cx, here, onClick, again = false) {
  const says = again ? "meant" : pressOf(e, here);
  if (says === "again") return;
  pressedWell(here);
  if (says !== "early" && onClick(cx, e) !== false) return;
  if (says !== "early") turnedDown(here);
  saysEarly(here, cx);
}

// What the solid one says when it sends: who it goes to is the quieter half, since what a press does is Send.
// `on` is false where it's dim, and null in a button that isn't the solid one, whose words are its own color.
// `app` is its harness, where that's known. That icon goes 1px down, so it stands on the words' own line: centered, it looked too high.
export function sendWords(t, who, on = true, app = null) {
  const quiet = (words) =>
      div()
        .map(textStyle.button)
        .whitespace_nowrap()
        .when(on !== false, (e) => e.text_color(on ? `${t.solid_foreground}a6` : t.muted))
        .child(words),
    icon = appIcon(app, ICON, { ...t, foreground: on ? t.solid_foreground : on === null ? t.foreground : t.dim });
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
              .when(on === false, (e) => e.opacity(FADE.rests))
              .child(icon),
            quiet(who),
          ]
        : [quiet(` to ${who}`)],
    );
}

// A button with words, and an icon before them when it has one. Its click goes no further, so
// it can sit on a row that has a click of its own. `quiet` leaves its fill off until it's pointed at, for one beside
// something that should be read first, or that repeats down a list. `filled` is for the one action of a box,
// and `radius` is as for iconButton.
export function textButton(
  id,
  label,
  t,
  onClick,
  icon = null,
  quiet = false,
  filled = false,
  radius = lookOf(t).corner,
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
      .map(textStyle.button)
      .text_color(t.foreground)
      .on_click((e, cx) => {
        cx.stop_propagation();
        onClick(cx, e);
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
    .map(textStyle.button)
    .text_color(filled ? t.foreground : t.muted)
    .hover((s) => s.text_color(t.foreground))
    .on_click((e, cx) => {
      cx.stop_propagation();
      onClick(cx, e);
      cx.notify();
    })
    .when(Boolean(glyph), (e) => e.child(glyph))
    .child(label);
}

// The same one 24 tall, for a row whose words are smaller or that has a line to spare above and under it, like Fix it.
export const LOW = 24;
export const lowButton = (id, label, t, onClick, quiet = false, tall = LOW) =>
  textButton(id, label, t, onClick, null, quiet, false, shortCorner(t, tall)).h(tall);

// A quiet link under a list or a text: its words start where the rows' do, and its highlight reaches as far out as theirs.
const REACH = 8;
export const hung = (link) => link.px(REACH).ml(-REACH);

// A few choices of which one holds, side by side in one track, like Branch, Uncommitted and Last
// commit. Only the picked one is filled and a pointed-at one just brightens its words, since two
// filled ones read as two picks. The picked one doesn't light up. Each choice is { id, label } and maybe a `tip`, or an `icon` to draw
// in place of its words where there's no room for them. One that's `off` is dimmed and takes no press, and its `tip` says why. With `wide` they share that
// room evenly, and `aimed` is the one the arrow keys are on.
const CHOICE_PAD = 9,
  CHOICE_ICON = 28;
const TRACK = 2; // Around the choices, so the whole thing is a row tall like its neighbors.
export const iconSwitchPx = (count) => 2 * TRACK + count * CHOICE_ICON;
const choicePx = ({ label, icon = null }) => (icon ? CHOICE_ICON : 2 * CHOICE_PAD + textPx(label, TEXT));
export const switchPx = (labels) => 2 * TRACK + labels.reduce((sum, label) => sum + choicePx({ label }), 0);
// The picked one has a chip, and a press sends it to the next one like a real switch: it slides there as wide as that one is,
// turns around when another is pressed on the way, and the words it passes over light up only where it is. So the words are there
// twice, and the lit ones show through a window that moves with the chip while they stand still. A key or a command changes it at once.
export function switcher(name, choices, picked, t, onPick, { wide = 0, aimed = null } = {}) {
  const { corner, track, picked: fill } = lookOf(t),
    tall = ROW - 2 * TRACK,
    widths = choices.map((choice) => (wide ? Math.floor((wide - 2 * TRACK) / choices.length) : choicePx(choice))),
    lefts = widths.map((_, i) => widths.slice(0, i).reduce((sum, px) => sum + px, 0)),
    at = choices.findIndex(({ id }) => id === picked),
    slides = !isStill() && Boolean(t.motion?.isPressed?.(name));
  const words = ({ label, icon }, i) =>
    h_flex()
      .h(tall)
      .w(widths[i])
      .flex_none()
      .items_center()
      .justify_center()
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .map(textStyle.button)
      .whitespace_nowrap()
      .child(icon ? svg(icon).size(ICON) : label);
  const chip = (part) =>
    slid(
      div()
        .id(`${name}-${part}`)
        .absolute()
        .top(0)
        .left(lefts[at])
        .w(widths[at])
        .h(tall)
        .rounded(nested(corner, TRACK)),
      slides,
      "left",
      "width",
    );
  return div()
    .h(ROW)
    .p(TRACK)
    .flex_none()
    .rounded(corner)
    .bg(track)
    .child(
      h_flex()
        .relative()
        .h(tall)
        .when(at >= 0, (e) => e.child(chip("chip").bg(fill).map(standsOff(t))))
        .children(
          choices.map((choice, i) =>
            div()
              .id(`${name}-${choice.id}`)
              .relative()
              .flex_none()
              .rounded(nested(corner, TRACK))
              .text_color(choice.id === aimed ? t.foreground : t.muted)
              .when(choice.id === aimed && i !== at, (e) => e.bg(t.hover))
              .map(tipOn(t, `${name}-${choice.id}`, choice.tip))
              .when(Boolean(choice.off), (e) => e.opacity(FADE.off))
              .when(!choice.off, (e) =>
                e
                  .cursor_pointer()
                  .hover((s) => s.text_color(t.foreground))
                  // No fill of its own under a press: it would blink out just as the chip sets off.
                  .when(i !== at, (el) => el.active((s) => s.opacity(FADE.pressed)))
                  .on_click((_e, cx) => {
                    t.motion?.presses?.(name);
                    onPick(choice.id, cx);
                  }),
              )
              // It goes as the chip comes over it, or the two on top of each other look bold.
              .child(
                words(choice, i)
                  .id(`${name}-${choice.id}-words`)
                  .opacity(i === at ? 0 : 1)
                  .transition("opacity", i === at && slides ? COVERED : HELD),
              ),
          ),
        )
        .when(at >= 0, (e) =>
          e.child(
            chip("lit")
              .overflow_hidden()
              .child(
                slid(
                  h_flex().id(`${name}-lit-words`).absolute().top(0).left(-lefts[at]).text_color(t.foreground),
                  slides,
                  "left",
                ).children(choices.map(words)),
              ),
          ),
        ),
    );
}
