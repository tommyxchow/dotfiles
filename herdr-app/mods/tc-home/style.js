// The Home page's look that isn't one of the shared parts (shared/look.js), in one place, so a new look changes this
// file and not the sections: every color, and every size that shapes a section. Only the small gaps between words and
// icons are written where they are. Sizes are pixels at zoom 1.

import { amberText } from "./shared/status.js";
import { mix } from "./shared/wash.js";

// The strip of tabs, as tall as the Docs page's.
export const STRIP = 44;
// The page's text sizes over the shared 13: the headline, and what a card asks. `SMALL` is under a chart.
export const HEADLINE = 30, HEADLINE_SMALL = 24, ASK = 16, LEAD = 14, SMALL = 12;
// How far down the page the tint behind the headline runs, as in Docs.
export const WASH = 170;
// The widest the page's words run: the two columns and the gap between them.
const MAIN_MOST = 884, SIDE_MOST = 360, SIDE_LEAST = 280;
// From this much page on there are two columns. Under it the charts come after the rest, two abreast while
// each still has room for the commit grid.
const TWO_AT = 900, ABREAST_AT = 600;
// A page shorter than this closes up its top, so what needs you stays in sight on a bottom half.
const SHORT = 560;
// From this height on, like a window as tall as my screen, a third row of agents still leaves the pipeline and the
// charts in sight.
const TALL = 1400;
// Between two sections.
export const SECTION = 32;
// The table of steps: a step's column, the one that says how it stands now, and from how much room each fits.
const STEP = 64, STEP_LEAST = 48, WHO = 210, NAME_LEAST = 240, NAME_MOST = 320;
export const TABLE_AT = NAME_LEAST + 6 * STEP_LEAST;

// Where everything goes at one size: { left, main, side, two, abreast, top, short, tall, headline, gap }. `side` is one chart's width.
export function layoutOf(width, height) {
  const two = width >= TWO_AT, short = height > 0 && height < SHORT, edge = width >= 1200 ? 76 : width >= 700 ? 36 : 20;
  const all = Math.min(width - 2 * edge, two ? MAIN_MOST + 52 + SIDE_MOST : MAIN_MOST), left = Math.max(edge, Math.floor((width - all) / 2));
  const gap = width >= 1200 ? 52 : 40, abreast = !two && all >= ABREAST_AT;
  const side = two ? Math.min(SIDE_MOST, Math.max(SIDE_LEAST, Math.round(all * 0.29))) : abreast ? Math.floor((all - gap) / 2) : all;
  const main = two ? all - side - gap : all;
  return { left, main, side, two, abreast, gap, short, tall: height >= TALL, top: short ? 20 : 38, headline: short || main < 480 ? HEADLINE_SMALL : HEADLINE };
}

// The table's columns in `room`: each step's, how it stands now (0 where the row says that under its name), and the name's.
export function columnsOf(room) {
  const wide = room >= NAME_LEAST + 6 * STEP + WHO, step = wide ? STEP : Math.max(STEP_LEAST, Math.min(STEP, Math.floor((room - NAME_LEAST) / 6)));
  const name = wide ? Math.min(NAME_MOST, room - 6 * step - WHO) : room - 6 * step;
  return { step, name, who: wide ? room - 6 * step - name : 0 };
}

// A row of the table, the same with or without a second line, so the marks keep one rhythm, and how far a pressed
// row's highlight reaches past the words it lines up.
export const TABLE_ROW = 50, REACH = 8;
// A card's padding, tighter on a short page, and from how much room its buttons sit beside the words.
export const CARD_X = 13, CARD_Y = 10, CARD_Y_SHORT = 7, BESIDE_AT = 480;
// The agents' cards: how wide one is at least, which gives three across on all of my screen, and the least one of two
// abreast, since half a screen has room for two beside the charts. Then the gap between them, and what the agent has in
// front of it, lower on a short page, with its name under it in a strip.
export const AGENT_LEAST = 320, AGENT_LEAST_TWO = 255, AGENT_GAP = 12, LOOK = 126, LOOK_SHORT = 72, LOOK_NAME = 26;
// The room beside a picture too low to fill that, on a mat of its own.
export const MAT = 12;
// Around that, then between its edge and the words in it, and between the card's edge and the words under it, which
// puts both on one line, past the box's border.
export const AGENT_PAD = 6, LOOK_X = 9, AGENT_X = 16;
// A line of code in it, small so about 50 letters fit.
export const CODE = 12, CODE_LINE = 18;
// The agent on its steps: the room it walks in, its icon's square, and how far the drawing in it ends above the
// square's bottom, so it stands on the line. Claude's is a low, wide one in the middle of its square; the rest fill theirs.
export const WALK_ROOM = 25, WALKERS = { "icons/claude.svg": { size: 24, under: 4 }, "icons/opencode.svg": { size: 20, under: 2 } }, WALKER = { size: 18, under: 0 };
// Today's strip: a dot, how far apart they stack, and how tall the stacks run before they close up.
export const DOT = 6, STACK = 8, STACKS = 34, STACKS_MOST = 58;
// How thick a limit's bar is.
export const LIMIT = 4;

// The commit grid in `room`: { wide, pitch, size, round, tall, left(week), months }. Its squares are as large as fit, in
// whole pixels so their edges stay sharp, up to 17, past which it outweighs the lists beside it. It ends level with
// the column's right edge, and what's left over goes beside the names of the days. A little more room before the last
// week sets it apart, and `months` is how much of the line under the grid is the months', before "Now".
const GRID_MOST = 360, SQUARE_GAP = 3, NOW_GAP = 4, DAY_NAMES = 33, NOW = 30;
export function gridOf(room, weeks) {
  const wide = Math.min(room, GRID_MOST), pitch = Math.floor((wide - DAY_NAMES - NOW_GAP + SQUARE_GAP) / weeks), size = pitch - SQUARE_GAP;
  const from = wide - weeks * pitch + SQUARE_GAP, left = (week) => from + week * pitch - (week < weeks - 1 ? NOW_GAP : 0);
  return { wide, pitch, size, round: size > 14 ? 4 : 3, tall: 7 * pitch - SQUARE_GAP, left, months: wide - NOW };
}
// The least room a month's name takes under the grid.
export const MONTH = 30;

// A card that needs you: a step of red off the page in a fine edge of the same, close to the ones in Docs. Then
// under the pointer, and pressed.
export const askFill = (t) => mix(t.background, t.blocked, 0.13);
export const askEdge = (t) => mix(t.background, t.blocked, 0.3);
export const askOver = (t) => mix(t.background, t.blocked, 0.17);
export const askPress = (t) => mix(t.background, t.blocked, 0.21);
// An agent's card: a step off the page, and what it has in front of it back on the page's own color.
export const agentFill = (t) => mix(t.background, t.foreground, 0.05);
export const agentOver = (t) => mix(t.background, t.foreground, 0.08);
export const agentPress = (t) => mix(t.background, t.foreground, 0.11);
export const matFill = (t) => mix(t.background, t.foreground, 0.1);
export const addedLine = (t) => `${t.ansi2}1f`;
export const removedLine = (t) => `${t.ansi1}1f`;
// The solid button under the pointer, and pressed.
export const solidOver = (t) => `${t.background}24`;
export const solidPress = (t) => `${t.background}3d`;
// The faint marks: a skipped step's dash, and a place Home can't go now.
export const skipped = (t) => `${t.dim}99`;
export const barred = (t) => `${t.dim}80`;
// The empty part of a bar.
export const track = (t) => t.input;
// A day's square by how strong it is, from none to the most, and the edge of one still to come. Solid steps of the page
// toward green, each about as far from the last, in light and in dark. The edge is one that shows on an OLED at night too.
const STEPS = [0.4, 0.62, 0.82, 1];
export const dayFill = (t, strength) => (strength ? mix(t.background, t.ansi2, STEPS[strength - 1]) : t.selected);
export const ahead = (t) => mix(t.background, t.dim, 0.4);
// A limit's bar, amber from where hq asks before it starts more. Red is only for what needs you.
export const NEARLY = 75;
export const limitFill = (t, used) => (used >= NEARLY ? t.ansi3 : t.dim);
export const limitText = (t, used) => (used >= NEARLY ? amberText(t) : t.foreground);
