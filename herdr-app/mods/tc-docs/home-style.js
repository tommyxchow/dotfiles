// The sizes that shape Home and Agents, and the colors of the charts, in one place. Every other color and corner comes
// from the look every panel wears (shared/look.js). Only the small gaps between words and icons are written where they
// are. Sizes are pixels at zoom 1.

import { STEPS } from "./shared/steps.js";
import { mix } from "./shared/look.js";
import { NEARLY } from "./shared/usage.js";

// The page's text sizes over the shared 13: the headline, and what a card asks. `SMALL` is under a chart.
export const HEADLINE = 30,
  HEADLINE_SMALL = 24,
  ASK = 16,
  LEAD = 14,
  SMALL = 12;
// The widest the page's words run: the two columns and the gap between them.
export const MAIN_MOST = 884;
const SIDE_MOST = 360,
  SIDE_LEAST = 280;
// From this much page on there are two columns. Under it the charts come after the rest, two abreast while
// each still has room for the commit grid.
const TWO_AT = 900,
  ABREAST_AT = 600;
// A page shorter than this closes up its top, so what needs you stays in sight on a bottom half.
const SHORT = 560;
// From this height on, like a window as tall as my screen, a third row of agents still leaves the
// charts in sight.
export const TALL = 1400;
// Between two sections.
export const SECTION = 32,
  SECTION_SHORT = 24;
// How many rows Home's lists have before the rest are a press away, on a short page, a usual one and a tall one. A tall
// window has the room to read down, and on a usual one the last list still starts in sight.
//   asks: the questions listed inside the docs that need you, all of them together.
//   asked: your requests, by where they stand. The rest of a group is behind its heading, and what isn't started is all there, since it's the
//     longest and nothing in it has happened yet.
//   reviews: a team can be asked for dozens, and your own work comes under them.
const ROWS = {
  asks: [0, 5, 10],
  asked: [
    { "needs-you": 2, working: 1, today: 1, answers: 1 },
    { "needs-you": 3, working: 2, today: 2, answers: 2 },
    { "needs-you": 5, working: 4, next: 2, today: 4, answers: 3 },
  ],
  reviews: [2, 5, 8],
  shipped: [3, 12, 18],
  docs: [2, 3, 8],
  decided: [2, 3, 8],
  repos: [2, 3, 5],
};
// The table of steps on Agents: a step's column, the one that says how it stands now, and from how much room each fits.
const STEP = 64,
  STEP_LEAST = 48,
  WHO = 210,
  NAME_LEAST = 240,
  NAME_MOST = 400;
export const TABLE_AT = NAME_LEAST + 6 * STEP_LEAST;

// Where everything goes at one size: { left, main, side, two, abreast, short, tall, rows, headline, gap }. `side` is one chart's width.
export function layoutOf(width, height) {
  const two = width >= TWO_AT,
    short = height > 0 && height < SHORT,
    edge = width >= 1200 ? 76 : width >= 700 ? 40 : width >= 560 ? 36 : width >= 360 ? 24 : 20; // From 360 to 1200, Docs' own.
  const all = Math.min(width - 2 * edge, two ? MAIN_MOST + 52 + SIDE_MOST : MAIN_MOST),
    left = Math.max(edge, Math.floor((width - all) / 2));
  const gap = width >= 1200 ? 52 : 40,
    abreast = !two && all >= ABREAST_AT;
  const side = two
    ? Math.min(SIDE_MOST, Math.max(SIDE_LEAST, Math.round(all * 0.29)))
    : abreast
      ? Math.floor((all - gap) / 2)
      : all;
  const main = two ? all - side - gap : all;
  const tall = height >= TALL,
    rows = Object.fromEntries(Object.entries(ROWS).map(([name, counts]) => [name, counts[short ? 0 : tall ? 2 : 1]]));
  return {
    left,
    main,
    side,
    two,
    abreast,
    gap,
    short,
    tall,
    rows,
    headline: short || main < 480 ? HEADLINE_SMALL : HEADLINE,
  };
}

// The table's columns in `room`: each step's, how it stands now (0 where the row says that under its name), and the name's.
export function columnsOf(room) {
  const wide = room >= NAME_LEAST + STEPS.length * STEP + WHO,
    step = wide ? STEP : Math.max(STEP_LEAST, Math.min(STEP, Math.floor((room - NAME_LEAST) / STEPS.length))),
    all = STEPS.length * step;
  const name = wide ? Math.min(NAME_MOST, room - all - WHO) : room - all;
  return { step, name, who: wide ? room - all - name : 0 };
}

// A row of the table, the same with or without a second line, so the marks keep one rhythm, and how far a pressed
// row's highlight reaches past the words it lines up.
export const TABLE_ROW = 50,
  REACH = 8;
// From how much room a doc's row has its kind beside its title.
export const KIND_AT = 480;
// A card's padding, tighter on a short page, and from how much room its buttons sit beside the words.
export const CARD_X = 13,
  CARD_Y = 10,
  CARD_Y_SHORT = 7,
  BESIDE_AT = 480;
// The agents' cards: how wide one is at least, which gives three across on all of my screen, and the least one of two
// abreast, since half a screen has room for two beside the charts. Then the gap between them, the room inside one, and the
// size of what it's for.
export const AGENT_LEAST = 320,
  AGENT_LEAST_TWO = 255,
  AGENT_GAP = 12,
  AGENT_X = 16,
  AGENT_Y = 12,
  GOAL = 15;
// A card is as tall as what it says, and as the tallest beside it. The picture its agent saved is whole in a frame at its
// right end, under how it stands and over the steps, on a card at least `PICTURE_AT` wide: under that the words have no room. The frames are
// half of what picture.mjs in the uat skill fits it in (CARD), the same on every card whatever its shape. `PICTURE_GAP` is the room around
// one, as wide as the card's own edge there: under the words over it, beside its words, and over the hat of the agent on its last steps.
export const PICTURE_AT = 400,
  PICTURE_GAP = AGENT_X,
  PICTURE_ROUND = 6, // On the card that opens too.
  PICTURE = { wide: 172, high: 76 },
  PICTURE_OPENED = { wide: 398, high: 224 };
// The CI run an agent waits on, on the card that opens on its own: how tall its jobs are at most, with its name under them in a strip,
// and the room beside its words.
export const LOOK = 126,
  LOOK_NAME = 26,
  LOOK_X = 9;
// The agent on its steps: the room it walks in, its icon's square, and how far the drawing in it ends above the
// square's bottom, so it stands on the line. Those with a character (characters.js) have feet that end there; the rest fill theirs.
export const WALK_ROOM = 40,
  WALK_BARE = 27, // With no steps to stand on.
  WALKERS = { "icons/claude.svg": { size: 30, under: 5 }, "icons/opencode.svg": { size: 30, under: 5 } },
  WALKER = { size: 18, under: 0 };
// Today's strip: a dot, how far apart they stack, and how tall the stacks run before they close up.
export const DOT = 6,
  STACK = 8,
  STACKS = 34,
  STACKS_MOST = 58;
// How thick a limit's bar is.
export const LIMIT = 6;

// The commit grid in `room`: { wide, pitch, size, round, tall, left(week), months }. Its squares are as large as fit, in
// whole pixels so their edges stay sharp, up to 17, past which it outweighs the lists beside it. It ends level with
// the column's right edge, and what's left over goes beside the names of the days. A little more room before the last
// week sets it apart, and `months` is how much of the line under the grid is the months', before "Now".
const GRID_MOST = 360,
  SQUARE_GAP = 3,
  NOW_GAP = 4,
  DAY_NAMES = 33,
  NOW = 30;
export function gridOf(room, weeks) {
  const wide = Math.min(room, GRID_MOST),
    pitch = Math.floor((wide - DAY_NAMES - NOW_GAP + SQUARE_GAP) / weeks),
    size = pitch - SQUARE_GAP;
  const from = wide - weeks * pitch + SQUARE_GAP,
    left = (week) => from + week * pitch - (week < weeks - 1 ? NOW_GAP : 0);
  return { wide, pitch, size, round: size > 14 ? 4 : 3, tall: 7 * pitch - SQUARE_GAP, left, months: wide - NOW };
}
// The least room a month's name takes under the grid.
export const MONTH = 30;

// A day's square by how strong it is, from none to the most, and the edge of one still to come. Solid steps of the page
// toward green, each about as far from the last, in light and in dark. The edge is one that shows on an OLED at night too.
const SHADES = [0.4, 0.62, 0.82, 1];
export const dayFill = (t, strength) => (strength ? mix(t.background, t.finished, SHADES[strength - 1]) : t.selected);
export const ahead = (t) => mix(t.background, t.dim, 0.4);
// A limit's bar, amber once it's nearly used up. Red is only for what needs you.
export const limitFill = (t, used) => (used >= NEARLY ? t.nearly_full : t.dim);
export const limitText = (t, used) => (used >= NEARLY ? t.nearly_full_words : t.foreground);
