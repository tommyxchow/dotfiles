// The one main button of a group as a real key: a steel rim round a face that goes down when it's pressed. Every solid button is
// drawn by this (buttons.js, and Send in the Inbox), and nothing else has depth, so depth always means "this is the one to press".
//
// Its rim stays where it is and only the face and its words go down in it, so its outline never changes and nothing around it
// moves. A light on it stands where the pointer is, as a reflection would. At rest it's still.
//
// It's as wide as its words, which only Herdr knows, so it's drawn from pieces that stretch. The light needs that width, and has it
// from the pointer's own event. While the pointer is on one, its metal is a small view of its own, so the light follows without
// drawing the page around it again. The numbers for feel are in FEEL and the material is in STEEL, so they're tuned together.

import { View, div } from "gpui-kit";
import { settings } from "herdr";
import { isDark, mix } from "./look.js";
import { LIT, Motion, NEXT, UNLIT, isStill } from "./motion.js";
import { at, box, down, lit, stretched } from "./shapes.js";

// How far the face goes down in px, how fast, and how far the light reaches to each side: down at once, and back a little slower,
// as a spring would lift it.
const FEEL = {
  sinks: 1,
  press: { duration: 50, easing: "ease-out" },
  back: { duration: 170, easing: "ease-out" },
  reach: 34,
};
const RIM = 1.5;
// The rim, then the face from top to bottom at rest and pressed, each the button's own `color` a step lighter or darker. `lift` is
// how much light it takes, at the end that it falls on and under the pointer: a pale face takes more than a red one, which would turn pink.
// `tint` is how much of that color its rim has, for a red one: plain steel round it looks like a white outline.
const STEEL = (color, dark, lift, tint) =>
  dark
    ? {
        rim: [mix("#fffef8", color, tint), mix("#75736d", color, tint)],
        face: [mix(color, "#ffffff", lift), mix(color, "#000000", 0.1)],
        sunk: [mix(color, "#000000", 0.3), mix(color, "#000000", 0.08)],
        shine: lift * 0.9,
        edge: 1,
        near: 0.6,
        far: 0.28,
      }
    : {
        rim: [mix("#a5a299", color, tint), mix("#1f1e1c", color, tint)],
        face: [mix(color, "#ffffff", lift), mix(color, "#ffffff", 0.04)],
        sunk: [mix(color, "#000000", 0.75), mix(color, "#ffffff", 0.02)],
        shine: lift * 0.75,
        edge: 0.5,
        near: 0.22,
        far: 0.07,
      };

const layer = (id, on, policy, children) =>
  div()
    .id(id)
    .absolute()
    .inset_0()
    .opacity(on ? 1 : 0)
    .transition("opacity", policy)
    .children(children);
// The metal itself, filling its button. `it` is what one keeps between draws.
function drawn(id, it, { look, tall, radius, low }) {
  const inside = tall - 2 * RIM,
    corner = Math.max(0, radius - RIM),
    face = (fill) =>
      div()
        .absolute()
        .top(RIM)
        .left(RIM)
        .right(RIM)
        .h(inside)
        .children(stretched(inside, corner, down(...fill)));
  const { w, x } = it,
    light = w
      ? [
          ...lit(box(RIM, RIM, w - 2 * RIM, inside, corner), x, FEEL.reach, "#ffffff", look.shine),
          ...lit(box(0, 0, w, tall, radius), x, FEEL.reach, "#ffffff", look.edge, RIM),
        ]
      : [];
  return (
    div()
      .absolute()
      .inset_0()
      // Its shadow: a soft one under it, and a tight one where it touches.
      .child(
        div()
          .absolute()
          .top(0)
          .bottom(-2)
          .left(-1)
          .right(-1)
          .rounded(radius + 1)
          .bg(at("#000000", look.far)),
      )
      .child(div().absolute().top(1).bottom(-1).left(0).right(0).rounded(radius).bg(at("#000000", look.near)))
      .children(stretched(tall, radius, down(...look.rim)))
      .child(face(look.face))
      .child(layer(`${id}-sunk`, low, low ? FEEL.press : FEEL.back, [face(look.sunk)]))
      .child(layer(`${id}-light`, it.lit, it.lit ? LIT : UNLIT, light))
  );
}
class Metal extends View {
  init({ it }) {
    this.it = it;
  }
  render() {
    return this.it.paint();
  }
}

// Puts `el`, a button with its id, size and padding, in metal of its own `color`, with `label` on it in `words`. `held` keeps it down and takes
// no press, for one whose work is on its way.
export function metal(t, id, el, label, { color, words, tall, radius, lift = 0.42, tint = 0, held = false }) {
  const { motion } = t,
    moves = motion instanceof Motion,
    it = moves ? motion.key(id) : { x: 0, w: 0 },
    dark = isDark(t),
    low = held || it.down === true;
  if (held) Object.assign(it, { over: false, lit: false, down: false }); // Nothing follows the pointer then, so it starts over after.
  const looks = { look: STEEL(color, dark, dark ? lift : lift * 0.6, tint), tall, radius, low };
  it.paint = () => drawn(id, it, looks);
  // Drawn again with the page only where the page changed it.
  const now = JSON.stringify(looks);
  if (it.view && it.now !== now)
    motion.cx?.timer.after(0, (cx) => {
      if (it.view) cx.notify(it.view);
    });
  it.now = now;
  const sink = div()
    .id(`${id}-words`)
    .relative()
    .min_w(0)
    .top(low && !isStill() ? FEEL.sinks : 0)
    .when(!isStill(), (e) => e.transition("top", low ? FEEL.press : FEEL.back))
    .truncate()
    .child(label);
  return el
    .relative()
    .rounded(radius)
    .text_color(words)
    .when(!held, (e) => e.cursor_pointer())
    .child(it.view ? div().absolute().inset_0().child(it.view) : it.paint())
    .child(sink)
    .children(moves && !held ? [follows(id, it)] : []);
}

// What follows the pointer, over all of it. It takes no press from the button under it.
function follows(id, it) {
  const again = (cx) => {
      if (it.view) cx.notify(it.view);
    },
    presses = (cx, on) => {
      if (Boolean(it.down) === on) return;
      it.down = on;
      cx.notify();
    };
  return (
    div()
      .id(`${id}-key`)
      .absolute()
      .inset_0()
      .on_hover((over, cx) => {
        it.over = over;
        it.lit = over && it.w > 0;
        if (!over) presses(cx, false);
        again(cx);
      })
      .on_mouse_move((e, cx) => {
        if (it.gone || !e.local_position || !e.bounds) return;
        const zoom = settings()?.zoom ?? 1,
          x = Math.round(e.local_position.x / zoom),
          w = e.bounds.width / zoom;
        if (it.lit && it.x === x && it.w === w) return;
        Object.assign(it, { x, w, over: true });
        // Its own view from now on, dark for its first draw so the light fades in.
        if (!it.view) {
          it.view = cx.new(Metal, { it });
          cx.notify();
          cx.timer.after(NEXT, (cx) => {
            it.lit = it.over;
            again(cx);
          });
          return;
        } // It can have left by then.
        it.lit = true;
        again(cx);
      })
      .on_mouse_down("left", (_e, cx) => presses(cx, true))
      // The release comes here before it reaches the button, so it waits a moment to come up, or no click would arrive.
      .on_window_mouse_up("left", (_e, cx) => {
        if (it.down) cx.timer.after(NEXT, (cx) => presses(cx, false));
      })
  );
}
