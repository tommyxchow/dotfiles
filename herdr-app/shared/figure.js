// An agent's little figure, the same wherever it stands: on Home's five steps (tc-docs/figure-moves.js, which moves it). On the hills at
// the sidebar's bottom it's a miniature that goes by the same (tc-side/hills-crew.js). Who it is (agent-animals.js), what it does, the day's hat (holidays.js)
// and when it's asleep are all decided here and nowhere else, so those can't drift apart. It holds nothing: the words beside it say which step its work is at.
//
// To change it: `poseOf` is what it does for each state, and DOZES how long until it falls asleep. A pose is a drawing in tc-docs, as in CHARACTERS.

import { div, image, svg } from "gpui-kit";
import { ANIMALS, drawAnimal, over, signBeside } from "./animals.js";
import { HEAD, holiday } from "./holidays.js";
import { CLAUDE_INK } from "./program-mark.js";
import { isDrawn } from "./agent-animals.js";

// How long one rests, or only waits (tc-side/nods.js), until it falls asleep.
export const DOZES = 5 * 60_000;
const RESTS = new Set(["idle", "shipped"]);
// The harnesses with a character, by their icon. Any other's icon has the hop and the zs. `art` starts the name of its drawings in tc-docs, one
// for each pose, for the parade and for the Halloween sheet, and it stands as its own icon (program-mark.js). A pose is
// shown at one size, which is also how big its grid is, so its edges are on whole pixels: 30, or 36 for the parade's. `tinted`
// ones are drawn in the color of the words, as their icon is, and what's behind them shows in their `face`, which is where that is as it stands and
// as it lies, in 30ths. `head` is how far down its 24px square its head starts, `low` how much lower
// it lies asleep, and `fits` moves the day's hat, by its drawing, from where it sits on Claude's (holidays.js).
export const CHARACTERS = {
  "icons/claude.svg": { art: "claude", head: 5, low: 3 },
  "icons/opencode.svg": {
    art: "opencode",
    tinted: true,
    face: { stands: [8, 5, 14, 13], lies: [8, 11, 14, 11] },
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
// What an agent is drawn as: its animal, whatever program it runs, as HQ is its dragon, or its program's own figure for one past the last animal. Null
// for one with neither, which is its program's icon.
export const bodyOf = ({ app = null, animal = null }) =>
  isDrawn(animal) ? { animal } : (CHARACTERS[app?.icon] ?? null);
// Where the sign of one that needs you is, at its shoulder in px: clear of an arm that `waves`, and of a tail.
export const signAt = (who, waves = false) => (who?.animal ? signBeside(who.animal) : waves ? -15 : -11);
export const drawing = (t, { art, tinted }, name, size) =>
  svg(`mods/tc-docs/${art}-${name}.svg`)
    .text_color(tinted ? t.foreground : CLAUDE_INK)
    .size(size);

// Whether one that waits `sleeps` is the sidebar's to say, which knows since when. One nobody says that of, like a session in the cloud, has waited long.
export function asleep({ state, since, finished, sleeps, hq = false }, now = Date.now()) {
  if (hq) return false;
  if (state === "waiting") return sleeps ?? true;
  if (!RESTS.has(state)) return false;
  const from = Math.max(since ?? 0, state === "shipped" ? (finished?.at ?? 0) : 0);
  return sleeps === true || (Boolean(since ?? finished) && now - from >= DOZES);
}
// What it does, so a still picture tells how it is, the same for every animal: at work what only that one does (animal-moves.js). One that needs
// you looks out at you with a paw up. One whose work went wrong lies on its back. One that waits for something it started sits until it sleeps, and the rest
// lie there with their head up, and sleep after a while. HQ is always awake, and looks
// where it's told to (`looks`).
const DOES = { working: "works", waiting: "sits", blocked: "faces", wrong: "stuck" };
export const poseOf = (agent, now = Date.now()) =>
  agent.hq ? (agent.looks ?? "stands") : asleep(agent, now) ? "nap" : (DOES[agent.state] ?? "rests");
// Whoever of `all` reported last, which HQ looks toward: it finished something, it needs you, or its work went wrong.
const REPORTS = new Set(["done", "shipped", "blocked", "wrong"]);
export const reporterOf = (all) =>
  all
    .filter(({ state, since, hq = false }) => !hq && since && REPORTS.has(state))
    .reduce((last, one) => (last && last.since >= one.since ? last : one), null);
// The zs of one asleep and the dots of one that waits, in blocks as its drawing is, each `px` wide.
export const Z = ["###", ".#.", "###"],
  Z_LARGE = ["####", "..#.", ".#..", "####"],
  DOTS = ["#.#.#"];
export const inBlocks = (rows, color, px) =>
  div()
    .absolute()
    .w(rows[0].length * px)
    .h(rows.length * px)
    .children(
      rows.flatMap((row, y) =>
        [...row.matchAll(/#+/g)].map(({ 0: run, index }) =>
          div()
            .absolute()
            .left(index * px)
            .top(y * px)
            .w(run.length * px)
            .h(px)
            .bg(color),
        ),
      ),
    );
// What says so over it, clear of what it wears `today`.
export const zs = (size, today, color) =>
  today
    ? [
        inBlocks(Z_LARGE, color, 2)
          .left(size + 4)
          .top(-9),
      ]
    : [
        inBlocks(Z, color, 2)
          .left(size - 6)
          .top(0),
        inBlocks(Z_LARGE, color, 2)
          .left(size + 2)
          .top(-8),
      ];
export const waits = (size, today, color) =>
  inBlocks(DOTS, color, 3)
    .left(today ? size + 2 : size - 9)
    .top(today ? -6 : -7);

const placedOn = (who, one) => ({ ...one, ...who.fits?.[one.art] });

// How far it comes up over its own square, in px, or less than none when it's lower: its head, or what it wears `on` a day. An animal counts as it
// stands, at work and as it calls you, so a card stays as tall when its agent goes on.
export function reaches({ app, animal = null }, size, on = holiday()) {
  const who = bodyOf({ app, animal });
  if (!who) return 0;
  if (who.animal) return over(who.animal, size, on);
  return (-Math.min(who.head, ...(on?.wears ?? []).map((one) => placedOn(who, one).top + who.head - HEAD)) * size) / 24;
}

// The most any of them comes up over its square on such a day, in whole px, so a line of them stays as tall whoever stands in it: a head, a hat, or the zs of
// one asleep, which start higher over a hat.
const OVERHEADS = new Map(); // The last day's for each size, { on, px }: it goes through every drawing there is, and each agent asks in each draw.
export function overhead(size, on = holiday()) {
  const had = OVERHEADS.get(size);
  if (had?.on === on) return had.px;
  const px = Math.ceil(
    Math.max(
      on ? 8 : 6,
      ...Object.keys(CHARACTERS).map((icon) => reaches({ app: { icon } }, size, on)),
      ...Object.keys(ANIMALS).map((animal) => reaches({ app: null, animal }, size, on)),
    ),
  );
  OVERHEADS.set(size, { on, px });
  return px;
}

// A program's own figure has fewer.
const OF_PROGRAMS = { works: "stands", sits: "stands", faces: "waves", stuck: "waves", rests: "peek" };
// One of its poses, or how it `stands`, which `body` draws, with what it wears `today` over and behind it. A ghost puts both arms up where another waves, and a
// program's own figure stands there as it works.
export function dressed(t, who, pose, body, size, today) {
  if (who.animal) return drawAnimal(who.animal, pose, size, today);
  const name = OF_PROGRAMS[pose] ?? pose;
  const { is } = today ?? {},
    wears = today?.wears ?? [],
    lies = name === "nap" || name === "peek",
    armsUp = name === "cheer" || name === "waves",
    its = name === "stands" ? "" : `-${is && armsUp ? "cheer" : name}`,
    px = size / 24; // What it wears is placed on a square of 24.
  const own = is
    ? image(`mods/tc-docs/${who.art}-${is}${its}.svg`).size(size)
    : name === "stands"
      ? body()
      : drawing(t, who, name, size);
  if (!wears.length) return own;
  const put = (behind) =>
    wears
      .filter((one) => Boolean(one.behind) === behind)
      .map((one) => {
        const { art, w, h, left, top, ends, cheering, asleep } = placedOn(who, one),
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
