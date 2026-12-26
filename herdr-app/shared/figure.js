// An agent's little figure, the same wherever it stands: on Home's cards and its five steps (tc-docs/characters.js, which moves it) and on the
// hills at the sidebar's bottom (tc-side/town-crew.js, which gives it something to do). Who it is, what it wears (worn.js), the day's
// hat (holidays.js), the tool for its step and when it's asleep are all decided here and nowhere else, so those can't drift apart.
//
// To change it: DOZES is how long until it falls asleep and TOOLS what it holds at each step. A pose is a drawing in tc-docs, as in CHARACTERS.

import { div, image, svg } from "gpui-kit";
import { ANIMALS, animal, over, signBeside } from "./animals.js";
import { HEAD, holiday } from "./holidays.js";
import { CLAUDE_INK } from "./program-mark.js";
import { HQ_WEARS, isAnimal } from "./worn.js";

const DOZES = 5 * 60_000,
  RESTS = new Set(["idle", "shipped"]);
// The harnesses with a character, by their icon. Any other's icon has the hop and the zs. `art` starts the name of its drawings in tc-docs, one
// for each pose, for the parade and for the Halloween sheet, and it stands as its own icon (program-mark.js). A pose is
// shown at one size, which is also how big its grid is, so its edges are on whole pixels: 30, or 36 for the parade's. `tinted`
// ones are drawn in the color of the words, as their icon is, and what's behind them shows in their `face`, which is where that is as it stands and
// as it lies, in 30ths. `head` is how far down its 24px square its head starts, `low` how much lower
// it lies asleep, `capLifts` how much higher than on Claude's its head has HQ's cap, in 24ths, and `fits` moves the day's hat, by its drawing, from where it
// sits on Claude's (holidays.js).
export const CHARACTERS = {
  "icons/claude.svg": { art: "claude", head: 5, low: 3 },
  "icons/opencode.svg": {
    art: "opencode",
    tinted: true,
    face: { stands: [8, 5, 14, 13], lies: [8, 11, 14, 11] },
    slim: 2,
    head: 2,
    low: 5,
    capLifts: 10 / 3, // 5 of the 36 it's drawn on.
    // It has no arm to hold the lantern with until it cheers, and its beak goes inside its face.
    fits: {
      lantern: { left: 2, cheering: { left: 0.5 } },
      "santa-hat": { left: 9 },
      beak: { top: 13, asleep: { top: 12 } },
    },
  },
};
// What an agent is drawn as: its animal, whatever program it runs, or its program's own figure for HQ, which is none, and for one past the last animal. Null
// for one with neither, which is its program's icon.
export const bodyOf = ({ app = null, wears = null }) =>
  isAnimal(wears) ? { animal: wears, slim: -3 } : (CHARACTERS[app?.icon] ?? null);
// Where the sign of one that needs you is, at its shoulder in px: clear of an arm that `waves`, and of a tail.
export const signAt = (who, waves = false) => (who?.animal ? signBeside(who.animal) : waves ? -15 : -11);
export const drawing = (t, { art, tinted }, name, size) =>
  svg(`mods/tc-docs/${art}-${name}.svg`)
    .text_color(tinted ? t.foreground : CLAUDE_INK)
    .size(size);

// What it has in hand at each step (steps.js), and HQ, drawn over it in a square half as wide again and reaching 4 of its 24px above it. It's as
// close to one as to the other: OpenCode is slimmer by `slim`.
export const TOOLS = {
  plan: "pencil",
  build: "hammer",
  review: "glass",
  uat: "pointer",
  shipped: "box",
  hq: "clipboard",
};
const TOOL_UP = 4,
  POINTER_TOP = 1.5; // Of the 24 too: it's the highest one of those it holds from Review on.
// The step it has its tool for: the one its work is at. One past its steps, and one nothing is known of, has nothing in hand.
export const toolOf = ({ steps = null, hq = false }) =>
  hq ? "hq" : (steps?.find(({ at }) => at === "now")?.id ?? null);
// That tool, where its hand is.
// An animal has its box before its paws, or the two are one brown lump.
export const inHand = (tool, { slim = 0, animal: is }, size) => ({
  left: ((is && TOOLS[tool] === "box" ? 17 : -slim) * size) / 24,
  top: (-TOOL_UP * size) / 24,
  el: image(`mods/tc-docs/tool-${TOOLS[tool]}.svg`)
    .w(1.5 * size)
    .h((28 * size) / 24),
});

export const asleep = ({ state, since, finished }, now = Date.now()) =>
  RESTS.has(state) &&
  now - Math.max(since ?? 0, state === "shipped" ? (finished?.at ?? 0) : 0) > DOZES &&
  Boolean(since ?? finished);
// What says so over it, clear of what it wears `today`.
export const zs = (size, today, color) => {
  const z = (px, left, top) =>
    div().absolute().left(left).top(top).text_size(px).line_height(1).font_semibold().text_color(color).child("z");
  return today ? [z(11, size + 5, -11)] : [z(9, size - 5, -1), z(11, size + 1, -9)];
};

// Where one with this `thing` on has what it wears for the day, `one` of holidays.js: HQ has that clear of its cap.
const placedOn = (who, one, thing) => ({
  ...one,
  ...who.fits?.[one.art],
  ...(thing === HQ_WEARS ? one.capped : null),
});

// How far it comes up over its own square, in px, or less than none when it's lower: its head, what it wears `on` a day, or what it holds on the
// steps that can be under a card's picture. It's one number for all of those, so a card stays as tall when its agent walks on.
export function reaches({ app, wears = null }, size, on = holiday()) {
  const who = bodyOf({ app, wears });
  if (!who) return 0;
  if (who.animal) return Math.max((-POINTER_TOP * size) / 24, (over(who.animal, on) * size) / 30);
  const tops = (on?.wears ?? []).map((one) => placedOn(who, one, wears).top + who.head - HEAD);
  if (wears === HQ_WEARS) tops.push(-(who.capLifts ?? 0));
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
      ...Object.keys(ANIMALS).map((wears) => reaches({ app: null, wears }, size, on)),
    ),
  );

// HQ's cap is one drawing for both, on the whole of its square. It lies a hair lower than what's placed on it does, so this is still on whole pixels there.
const capOf = ({ head, capLifts = 0 }) => {
  const top = HEAD - head - capLifts; // Drawn where it goes, so it isn't moved by where a head starts.
  return { art: `claude-wears-${HQ_WEARS}`, w: 24, h: 24, left: 0, top, ends: 20, asleep: { top: top + 0.2 } };
};
// One of its poses, or how it `stands`, which `body` draws, with what it wears `today` over and behind it, and HQ's cap under that, where that's its `thing`. The cap
// goes on over a ghost's sheet too, and a ghost puts both arms up where another waves.
export function dressed(t, who, name, body, size, today, thing) {
  if (who.animal) return animal(who.animal, name, size, today);
  const { is } = today ?? {},
    wears = [...(thing === HQ_WEARS ? [capOf(who)] : []), ...(today?.wears ?? [])],
    lies = name === "nap" || name === "peek",
    armsUp = name === "cheer" || name === "waves",
    pose = name === "stands" ? "" : `-${is && armsUp ? "cheer" : name}`,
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
        const { art, w, h, left, top, ends, cheering, asleep } = placedOn(who, one, thing),
          at = { left, top, ...(armsUp ? cheering : lies ? asleep : null) },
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
