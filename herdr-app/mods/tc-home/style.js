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
// each still has room for a week of bars.
const TWO_AT = 900, ABREAST_AT = 600;
// A page shorter than this closes up its top, so what needs you stays in sight on a bottom half.
const SHORT = 560;
// Between two sections.
export const SECTION = 32;
// The table of steps: a step's column, the one that says how it stands now, and from how much room each fits.
const STEP = 64, STEP_LEAST = 48, WHO = 210, NAME_LEAST = 240, NAME_MOST = 320;
export const TABLE_AT = NAME_LEAST + 6 * STEP_LEAST;

// Where everything goes at one size: { left, main, side, two, abreast, top, short, headline, gap }. `side` is one chart's width.
export function layoutOf(width, height) {
  const two = width >= TWO_AT, short = height > 0 && height < SHORT, edge = width >= 1200 ? 76 : width >= 700 ? 36 : 20;
  const all = Math.min(width - 2 * edge, two ? MAIN_MOST + 52 + SIDE_MOST : MAIN_MOST), left = Math.max(edge, Math.floor((width - all) / 2));
  const gap = width >= 1200 ? 52 : 40, abreast = !two && all >= ABREAST_AT;
  const side = two ? Math.min(SIDE_MOST, Math.max(SIDE_LEAST, Math.round(all * 0.29))) : abreast ? Math.floor((all - gap) / 2) : all;
  const main = two ? all - side - gap : all;
  return { left, main, side, two, abreast, gap, short, top: short ? 20 : 38, headline: short || main < 480 ? HEADLINE_SMALL : HEADLINE };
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
// Today's strip: a dot, how far apart they stack, and how tall the stacks run before they close up.
export const DOT = 6, STACK = 8, STACKS = 34, STACKS_MOST = 58;
// The week's tallest bar and the gap between two, and how thick a limit's bar is.
export const BARS = 36, BAR_GAP = 10, LIMIT = 4;

// A card that needs you: a step of red off the page in a fine edge of the same, close to the ones in Docs. Then
// under the pointer, and pressed.
export const askFill = (t) => mix(t.background, t.blocked, 0.13);
export const askEdge = (t) => mix(t.background, t.blocked, 0.3);
export const askOver = (t) => mix(t.background, t.blocked, 0.17);
export const askPress = (t) => mix(t.background, t.blocked, 0.21);
// The solid button under the pointer, and pressed.
export const solidOver = (t) => `${t.background}24`;
export const solidPress = (t) => `${t.background}3d`;
// The faint marks: a skipped step's dash, and a place Home can't go now.
export const skipped = (t) => `${t.dim}99`;
export const barred = (t) => `${t.dim}80`;
// The empty part of a bar, a day's bar before today's, and one still to come.
export const track = (t) => t.input;
export const ahead = (t) => t.selected; // About half of it. Both are see-through already, so neither can take an alpha.
export const today = (t) => t.ansi2;
// A limit's bar, amber from where hq asks before it starts more. Red is only for what needs you.
export const NEARLY = 75;
export const limitFill = (t, used) => (used >= NEARLY ? t.ansi3 : t.dim);
export const limitText = (t, used) => (used >= NEARLY ? amberText(t) : t.foreground);
