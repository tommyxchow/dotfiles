// What an agent's little character does on its card, where it stands on its steps (home-cards.js). It's asleep once the agent
// has been idle for a while, and it holds still as it sleeps, since here only work moves. Under your pointer it opens one eye. When a job
// that took hours goes live it hops with its arms up, once, and only if you're there to see it. With less motion asked for
// it puts its arms up and stays on the ground. Each wears one thing of its own (worn.js), and on a holiday it's dressed for that too (holidays.js).
//
// To change it: DOZES is how long until it falls asleep, LONG how long a job has to take to be worth a hop, and CHEERS who hops:
// "own" is the one whose work it was, and "all" every one that's awake, one after the other like a wave in a stadium.

import { div, image, svg } from "gpui-kit";
import { HEAD, holiday } from "./holidays.js";
import { HELD, isStill } from "./shared/motion.js";
import { CHECKED_MS } from "./shared/steps-view.js";
import { lookOf } from "./shared/look.js";
import { CLAUDE_INK } from "./shared/program-mark.js";
import { lengthOf } from "./shared/ship-times.js";

const DOZES = 5 * 60_000,
  LONG = 3 * 3_600_000,
  /** @type {string} */
  CHEERS = "own";
// The harnesses with a character, by their icon. Any other's icon has the hop and the zs. `art` starts the name of its drawings here, one
// for each pose, for the parade and for the Halloween sheet, and it stands as its own icon (program-mark.js). A pose is
// shown at one size, which is also how big its grid is, so its edges are on whole pixels: 30, or 36 for the parade's. `tinted`
// ones are drawn in the color of the words, as their icon is. `head` is how far down its 24px square its head starts, `low` how much lower
// it lies asleep, `wears` whether there are drawings of worn.js's things for it, and `fits` moves what it wears, by its drawing, from where it sits on Claude's (holidays.js).
export const CHARACTERS = {
  "icons/claude.svg": { art: "claude", head: 5, low: 3, wears: true },
  "icons/opencode.svg": {
    art: "opencode",
    tinted: true,
    slim: 2,
    head: 2,
    low: 5,
    // It has no arm to hold the lantern with until it cheers, and its beak goes inside its face.
    fits: {
      lantern: { left: 2, cheering: { left: 0.5 } },
      "santa-hat": { left: 9 },
      beak: { top: 13, asleep: { top: 12 } },
    },
  },
};
export const drawing = (t, { art, tinted }, name, size) =>
  svg(`mods/tc-docs/${art}-${name}.svg`)
    .text_color(tinted ? t.foreground : CLAUDE_INK)
    .size(size);
// What it has in hand at each step (steps.js), and HQ, drawn over it in a square half as wide again and reaching 4 of its 24px above it. It's as
// close to one as to the other: OpenCode is slimmer by `slim`.
const TOOL_UP = 4,
  POINTER_TOP = 1.5; // Of the 24 too: it's the highest one of those it holds from Review on.
const TOOLS = { plan: "pencil", build: "hammer", review: "glass", uat: "pointer", shipped: "box", hq: "clipboard" };
// As it comes to a step it uses that twice, down and up again, and then holds it still.
const USES = { low: 4, ms: 130, from: 480, apart: 300 };
const RESTS = new Set(["idle", "shipped"]);
// A walk to the next step. Slower than a control's motion, since nobody is waiting on it and it should be seen. The step it
// leaves gets its check first.
export const WALK = { duration: 600, delay: CHECKED_MS, easing: "ease-in-out" };
// After the walk to its last step, in ms from there: up and down, then a smaller one. Then its arms come down.
const AFTER_WALK = CHECKED_MS + 620,
  APART = 90,
  HOPS = [
    { high: 13, from: 0, ms: 170 },
    { high: 5, from: 350, ms: 110 },
  ],
  ARMS_DOWN = 1100;
// Its job is logged as live a moment before or after its step moves on. From when that's seen it waits at least this long to be on its last one, and then, as Home next draws, it hops where it stands.
const WAITS = 10_000;
const LASTS = AFTER_WALK + ARMS_DOWN + 12 * APART;

export const asleep = ({ state, since, finished }, now = Date.now()) =>
  RESTS.has(state) &&
  now - Math.max(since ?? 0, state === "shipped" ? (finished?.at ?? 0) : 0) > DOZES &&
  Boolean(since ?? finished);
// When the newest long job of `name` went live, or of anyone's, or null. `entries` are the log's, newest first, and an entry's own time
// moves when its session says more about the same job, which isn't worth a second hop.
export const cheeredAt = (entries, name) =>
  entries.find(
    (entry) =>
      entry.kind === "shipped" &&
      entry.took &&
      lengthOf(entry.took) >= LONG &&
      (CHEERS === "all" || entry.by?.toLowerCase() === name.toLowerCase()),
  )?.took.live.at ?? null;

// `el`, shown from `from` to `to` while `on`, as two switches one inside the other. Without a `from` it's there at rest too, and
// without a `to` it stays to the end.
const between = (id, on, from, to, el) => {
  const shown = (name, is, delay) =>
    div()
      .id(`${id}-${name}`)
      .absolute()
      .inset_0()
      .opacity(is ? 1 : 0)
      .transition("opacity", on && delay !== null ? { duration: 1, delay } : HELD);
  return shown("from", from === null || on, from).child(shown("to", to === null || !on, to).child(el));
};

// How far it comes up over its own square, in px, or less than none when it's lower: its head, what it wears `on` a day, or what it holds on the
// steps that can be under a card's picture. It's one number for all of those, so a card stays as tall when its agent walks on.
export function reaches({ app }, size, on = holiday()) {
  const who = CHARACTERS[app?.icon];
  if (!who) return 0;
  const tops = (on?.wears ?? []).map((one) => ({ ...one, ...who.fits?.[one.art] }).top + who.head - HEAD);
  return (-Math.min(who.head, POINTER_TOP, ...tops) * size) / 24;
}

// The most any of them comes up over its square on such a day, in whole px, so a line of them stays as tall whoever stands in it: a hat, a
// tool, or the zs of one asleep, which start higher over a hat.
export const overhead = (size, on = holiday()) =>
  Math.ceil(
    Math.max(
      (TOOL_UP * size) / 24,
      on ? 8 : 6,
      ...Object.keys(CHARACTERS).map((icon) => reaches({ app: { icon } }, size, on)),
    ),
  );

// Its own thing is drawn on the whole of its square. It lies a hair lower than what's placed on it does, so this is still on whole pixels there.
// It ends where its feet do, or a scarf would hang through the floor under one that's asleep.
const ownThing = ({ art, wears }, thing) =>
  wears && thing
    ? [{ art: `${art}-wears-${thing}`, w: 24, h: 24, left: 0, top: 0, ends: 20, asleep: { top: 0.2 } }]
    : [];
// One of its poses, or how it `stands`, with what it wears today over and behind it, and its own `thing` under that. A ghost's sheet hides that one.
function dressed(t, who, name, body, size, today, thing) {
  const { is } = today ?? {},
    wears = [...(is ? [] : ownThing(who, thing)), ...(today?.wears ?? [])],
    pose = name === "stands" ? "" : `-${name}`,
    lies = name === "nap" || name === "peek",
    px = size / 24; // What it wears is placed on a square of 24.
  const own = is
    ? image(`mods/tc-docs/${who.art}-${is}${pose}.svg`).size(size)
    : name === "stands"
      ? body()
      : drawing(t, who, name, size);
  if (!wears.length) return own;
  const put = (behind) =>
    wears
      .filter((one) => Boolean(one.behind) === behind)
      .map((one) => {
        const { art, w, h, left, top, ends, cheering, asleep } = { ...one, ...who.fits?.[one.art] },
          at = { left, top, ...(name === "cheer" ? cheering : lies ? asleep : null) },
          y = at.top + who.head - HEAD + (lies ? who.low : 0);
        return div()
          .absolute()
          .left(at.left * px)
          .top(y * px)
          .when(lies && ends, (e) =>
            e
              .w(w * px)
              .h((ends - y) * px)
              .overflow_hidden(),
          )
          .child(
            image(`mods/tc-docs/${art}.svg`)
              .w(w * px)
              .h(h * px),
          );
      });
  return div()
    .relative()
    .size_full()
    .children([...put(true), div().absolute().inset_0().child(own), ...put(false)]);
}

function holds(t, tool, { slim = 0 }, { size, id }) {
  const px = size / 24,
    pace = t.motion?.walks?.(`tool-${id}`, tool, { duration: USES.from + 2 * USES.apart }) ?? HELD,
    // What it moves in is only there while it's used, and one draw before, since Herdr moves nothing it hasn't drawn yet. At rest these and
    // the other poses were 600 of the 1,700 parts Herdr laid out for Home at each press (2026-12-25).
    used = pace !== HELD && !isStill(),
    uses = used && (t.motion.here?.(`used-${id}`) ?? true);
  // Each use is two moves on two boxes, one down and one up again, as a hop is.
  const moved = (name, to, delay, easing, el) =>
    div()
      .id(`${id}-tool-${name}`)
      .absolute()
      .left(0)
      .top(uses ? to : 0)
      .transition("top", uses ? { duration: USES.ms, delay, easing } : HELD)
      .child(el);
  const own = image(`mods/tc-docs/tool-${TOOLS[tool]}.svg`)
    .w(36 * px)
    .h(28 * px);
  return div()
    .absolute()
    .left(-slim * px)
    .top(-TOOL_UP * px)
    .child(
      !used
        ? own
        : [0, 1].reduce((el, i) => {
            const from = USES.from + i * USES.apart;
            return moved(
              `up-${i}`,
              -USES.low,
              from + USES.ms,
              "ease-out",
              moved(`down-${i}`, USES.low, from, "ease-in", el),
            );
          }, own),
    );
}

// `body()` draws its icon as it is, `size` its square, `id` its own on this page, `card` its card's, and `turn` its place among them. `tool` is the step it works on, by its id, or null.
export function character(t, agent, body, { size, id, card, turn, entries, arrived = true, tool = null }) {
  const who = CHARACTERS[agent.app?.icon],
    faced = Boolean(who),
    box = div().relative().size(size).flex_none(),
    today = faced ? holiday() : null,
    drawn = (name) => dressed(t, who, name, body, size, today, agent.wears),
    stands = () => {
      const own = drawn("stands");
      return tool && faced
        ? div()
            .relative()
            .size_full()
            .child(own)
            .child(holds(t, tool, who, { size, id }))
        : own;
    };
  const hop = `hop-${id}`,
    live = cheeredAt(entries, agent.name),
    fresh = (t.motion?.walks?.(`live-${id}`, live, { duration: WAITS }) ?? HELD) !== HELD;
  // Asked every time, or one that woke would hop for something it slept through.
  const pace =
      t.motion?.walks?.(hop, fresh && !arrived ? (t.motion.places.get(hop)?.place ?? null) : live, {
        duration: LASTS,
      }) ?? HELD,
    sleeps = asleep(agent),
    cheers = !sleeps && pace !== HELD;
  if (sleeps) {
    const peeks = Boolean(t.motion?.has(card) || t.motion?.has(`${card}-lift`)),
      z = (px, left, top) =>
        div()
          .absolute()
          .left(left)
          .top(top)
          .text_size(px)
          .line_height(1)
          .font_semibold()
          .text_color(lookOf(t).faint)
          .child("z");
    return box
      .child(faced ? drawn(peeks ? "peek" : "nap") : body())
      .children(peeks ? [] : today ? [z(11, size + 5, -11)] : [z(9, size - 5, -1), z(11, size + 1, -9)]); // Clear of what it wears.
  }
  if (!cheers) return box.child(faced ? stands() : body());
  // Its other poses and what it hops in are there from one draw before the hop, as its tool's are (`holds`).
  const hops = t.motion.here?.(`hops-${id}`) ?? true;
  const late = AFTER_WALK + (CHEERS === "all" ? turn * APART : 0),
    down = late + ARMS_DOWN;
  const posed = faced
    ? [
        between(`${id}-stands`, hops, null, late, stands()),
        between(`${id}-cheers`, hops, late, down, drawn("cheer")),
        between(`${id}-stood`, hops, down, null, stands()),
      ]
    : [body()];
  if (isStill()) return box.children(posed);
  // Each hop is two moves on two boxes, one slowing down on its way up and one speeding up on its way down.
  const moved = (name, to, ms, delay, easing, el) =>
    div()
      .id(`${id}-${name}`)
      .absolute()
      .left(0)
      .size(size)
      .top(hops ? to : 0)
      .transition("top", hops ? { duration: ms, delay, easing } : HELD)
      .children(el);
  return box.children(
    HOPS.reduce(
      (el, { high, from, ms }, i) => [
        moved(`up-${i}`, -high, ms, late + from, "ease-out", [
          moved(`down-${i}`, high, ms, late + from + ms, "ease-in", el),
        ]),
      ],
      posed,
    ),
  );
}
