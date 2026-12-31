// The sizes that shape Home and Agents, and the colors of the charts, in one place. Every other color and corner comes
// from the look every panel wears (shared/look.js). Only the small gaps between words and icons are written where they
// are. Sizes are pixels at zoom 1.

import { bodyOf } from "./shared/figure.js";
import { STEPS } from "./shared/steps.js";
import { textPx } from "./shared/lines.js";
import { TEXT, mix, typeSize } from "./shared/look.js";

// The page's text sizes over the shared 13: the headline, and what a card asks. `SMALL` is under a chart.
// The room a list keeps for when, which is that of the widest a time gets within a week, whatever each row has there. So a dot or a name before it
// stands in one column down the whole list, and stays there as "12:02am" turns into "Yesterday".
export const whenPx = () => Math.max(...["12:00pm", "Yesterday"].map((says) => textPx(says, TEXT)));
export const HEADLINE = typeSize.title,
  HEADLINE_SMALL = typeSize.shortTitle,
  ASK = typeSize.body,
  LEAD = typeSize.lead,
  SMALL = typeSize.small;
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
//   asked: your requests, in each group that starts open. The others are closed to a name and a count (home-asked.js).
//   reviews: a team can be asked for dozens, and your own work comes under them.
const ROWS = {
  asks: [0, 5, 10],
  asked: [
    { "needs-you": 2, new: 3, working: 1, waiting: 1 },
    { "needs-you": 3, new: 5, working: 2, waiting: 2 },
    { "needs-you": 5, new: 8, working: 4, waiting: 4 },
  ],
  reviews: [2, 5, 8],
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
  const full = width - 2 * edge,
    all = Math.min(full, two ? MAIN_MOST + 52 + SIDE_MOST : MAIN_MOST),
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
    edge,
    full,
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

// The same for a page with nothing beside the wide column, which then has the room of both.
export const alone = (at) => (at.two ? { ...at, main: at.main + at.gap + at.side, two: false } : at);

// The table's columns in `room`: each step's, how it stands now (0 where the row says that under its name), and the name's.
export function columnsOf(room) {
  // Let the name and steps grow together, then leave the rest to Now so an update is still near its row on an ultrawide.
  const extra = Math.min(260, Math.max(0, Math.floor((room - 1000) * 0.3)));
  const wide = room >= NAME_LEAST + STEPS.length * STEP + WHO,
    step = wide
      ? STEP + Math.floor(extra / STEPS.length)
      : Math.max(STEP_LEAST, Math.min(STEP, Math.floor((room - NAME_LEAST) / STEPS.length))),
    all = STEPS.length * step;
  const name = wide ? Math.min(NAME_MOST + Math.floor(extra * 0.7), room - all - WHO) : room - all;
  return { step, name, who: wide ? room - all - name : 0 };
}

// A row of the table, the same with or without a second line, so the marks keep one rhythm, and how far a pressed
// row's highlight reaches past the words it lines up.
export const TABLE_ROW = 50,
  REACH = 8;
// Marks start on the heading's own edge, and every line of words beside them on one edge of its own. In the margin they looked out of place (12/29).
export const ASK_MARK = 14,
  ASK_WORDS = ASK_MARK + 8;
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
  GOAL = typeSize.summary;
// A card is as tall as what it says, and as the tallest beside it. The picture its agent saved is whole in a frame at its
// right end, under how it stands and over the steps, on a card at least `PICTURE_AT` wide: under that the words have no room. The frames are
// half of what picture.mjs in the uat skill fits it in (CARD), the same on every card whatever its shape. `PICTURE_GAP` is the room around
// one, as wide as the card's own edge there: under the words over it, beside its words, and over the hat of the agent on its last steps.
export const PICTURE_AT = 400,
  PICTURE_GAP = AGENT_X,
  PICTURE = { wide: 172, high: 76 },
  PICTURE_OPENED = { wide: 398, high: 224 };
// The CI run an agent waits on, on the card that opens on its own: how tall its jobs are at most, with its name under them in a strip,
// and the room beside its words.
export const LOOK = 126,
  LOOK_NAME = 26,
  LOOK_X = 9;
// The agent on its steps: the room it walks in, its icon's square, and how far the drawing in it ends above the
// square's bottom, so it stands on the line. Those with a character (shared/figure.js) have feet that end there; the rest fill theirs.
export const WALK_ROOM = 40,
  WALK_BARE = 27, // With no steps to stand on.
  WALKER = { size: 30, under: 5 },
  PLAIN_WALKER = { size: 18, under: 0 },
  walkerOf = (agent) => (bodyOf(agent) ? WALKER : PLAIN_WALKER);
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
// The day drawn over Home's side column (home-numbers.js), as tall on every day: `half` for what's over its line and as much for what's under it, then the
// names of the hours, and the numbers of the day, each a large one over two lines of words.
const HALF = 54;
export const DAY = {
  half: HALF,
  line: HALF,
  tall: 2 * HALF + 2,
  axis: 22,
  closer: 6, // Up to its heading, since most hours leave room over them.
  over: 10,
  figure: HEADLINE_SMALL,
  number: 30,
  numbers: 10 + 30 + 20 + 18,
};
// A line of the headline over it, and the most of them: a headline is 84 letters at most, and the first line of what happened can be longer.
export const HEAD_LINE = 22,
  HEAD_MOST = 3;
// The least room a month's name takes under the grid.
export const MONTH = 30;

// A day's square by how strong it is, from none to the most, and the edge of one still to come. Solid steps of the page
// toward green, each about as far from the last, in light and in dark. The edge is one that shows on an OLED at night too.
const SHADES = [0.4, 0.62, 0.82, 1];
export const dayFill = (t, strength) => (strength ? mix(t.background, t.finished, SHADES[strength - 1]) : t.selected);
export const ahead = (t) => mix(t.background, t.dim, 0.4);
