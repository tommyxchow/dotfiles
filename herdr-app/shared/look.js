// What our mods look like, in one place: the sizes every panel shares, taken from Docs, then the look,
// which is every color and corner that isn't simply the theme's own. Code is drawn at Herdr's own font
// size, and Docs keeps its larger sizes for headings.

// How wide what floats is, by what it's for, so a line in any of them has 45 to 58 letters: a tooltip's words at the most, a card, which says how one
// thing stands, and a wide one, whose sentences or picture are what you came for. The Cards part of herdr-app/guide/cards.md has the rule.
export const cardWidth = { tip: 300, card: 340, wide: 400 };

// Names, labels, buttons, counts and details. They differ by color and weight, never by size:
// the panels used to mix 10.5, 11, 12, 12.5 and 13, which read as noise rather than as order.
export const TEXT = 13;
// The five everyday sizes, from a chart label up to reading a doc. Keep these numbers available to the
// parts that measure a line before they draw it (wrapping, highlights, skeletons and tabular figures).
export const typeSize = {
  small: 12,
  ui: TEXT,
  lead: 14,
  summary: 15,
  body: 16,
  // The reader has two levels below a title. A short or narrow page gives the title less room.
  subheading: 18,
  heading: 22,
  shortTitle: 24,
  // In a serif a section's heading is regular and larger, and the title on a small page has to be larger still.
  serifHeading: 25,
  serifShortTitle: 28,
  title: 30,
  // On a page of its own a question or story sits between the reader's two headings.
  feature: 20,
  // Today and a review lead with one sentence, a step above the paragraphs under it.
  intro: 17,
  // Today's front page sets one headline like a newspaper, scaling it down again for long titles.
  front: 52,
  frontNarrow: 38,
  // And one number of the day with room around it, larger than any words.
  number: 88,
  // A story without a picture fills its space with a headline below the front page's own.
  story: 34,
  storyNarrow: 26,
  // A terminal strip has less room than a tab. A choice's capital has to center on whole pixels in its box.
  pane: 12.5,
  choice: 13.75,
  smallChoice: 11,
  // The folded sidebar needs room for 100% under each meter.
  meter: 11,
  // The initial is a space's icon.
  initial: 10.5,
  // Herdr's Markdown code block has a fixed size, independent of the UI setting.
  markdownCode: 13,
  // A diff follows the terminal. Its notes and marks sit below it even at a custom font size.
  codeNote: (size) => size - 1.5,
  codeMark: (size) => size - 2,
};

// Weight by job, independent of the color of a selected, quiet or waiting row. The sidebar's section
// words stand above the names, even when both are red. Their counts and details stay regular.
// Most labels inherit size and line height from the row, so applying a weight never resets either.
const medium = (el) => el.font_medium();
const strong = (el) => el.font_semibold();
export const textStyle = {
  detail: (el) => el.font_normal(),
  name: medium,
  row: (el) => el.font_normal(), // The title of a one-line row (names.js).
  label: medium,
  button: medium,
  group: medium,
  section: strong,
  serifSection: (el) => el.font_normal(), // It leads by its size (serifs.js).
  title: strong,
  primary: strong,
  emphasis: strong,
  // A single letter or a marked line number has to stand out without a word around it.
  mark: (el) => el.font_bold(),
};
export const readingLine = 1.6;
export const titleLine = 1.15;
export const headingLine = 1.25;
export const subheadingLine = 1.3;
// A page's own headline, and a section's in the serif: a line or two of large type.
export const headlineLine = 1.2;
// How tall a line of words is. Left out, Herdr takes 1.618 of their size, which ends in part of a pixel, so the words land up to a pixel high
// and the icon beside them looks low. A panel or a page says it once at its top. In an even row their capitals are half a pixel under its
// middle, as nine rows of pixels can't be on it. `LEAD_TALL` is for words at 14 beside an icon: odd, which puts their eleven rows there too.
export const LINE_HIGH = 20,
  LINE_TALL = `${LINE_HIGH}px`,
  LEAD_TALL = "21px";
// The same for the other sizes, half again the size and always whole pixels: one each, whoever draws it. Titles go by a ratio (`titleLine` and on).
export const SMALL_TALL = "16px",
  SUMMARY_TALL = "23px",
  BODY_TALL = "24px",
  INTRO_TALL = "25px";
/** @type {Record<number, `${number}px`>} */
const TALLS = {
  [typeSize.small]: SMALL_TALL,
  [typeSize.ui]: LINE_TALL,
  [typeSize.lead]: LEAD_TALL,
  [typeSize.summary]: SUMMARY_TALL,
  [typeSize.body]: BODY_TALL,
  [typeSize.intro]: INTRO_TALL,
};
// For words whose size is known only as they're drawn.
/** @returns {`${number}px`} */
export const tallAt = (size) => TALLS[size] ?? `${Math.round(size * 1.5)}px`;
// The same for a button, and a bar that has buttons beside words, which have no second line.
export const WORDS_TALL = "18px";
// The bundled fallback for Settings and exports. "Allo TT" reads fonts/allo-tt/AlloTT-Regular.ttf, etc.
export const UI_FONT = "Allo TT";
export const MEASURE_EM = 100; // Offscreen type, so each pixel measures one hundredth of an em.
const folderOf = (font) => font.toLowerCase().replaceAll(" ", "-");
export const UI_FOLDER = folderOf(UI_FONT);
export const PIXEL_FONT = "Departure Mono"; // For what the animals on the hills say (pixel-face.js).
export const PIXEL_FOLDER = folderOf(PIXEL_FONT);
export const THEME = { light: "tidy-light", dark: "tidy-dark" };
// An annotation sits over either theme, deliberately distinct from anything in the panel.
export const annotation = "#a259ff";
export const chartSize = { tall: 160, axis: 22, corner: 2 };
// A list row, a button, a chip and a text box, so they line up wherever they share a line.
// Well over the 24px a target needs, and dense enough for a long file list.
export const ROW = 28;
// A row of controls: 4px above and below them, and the 1px line under it.
export const BAR = ROW + 8 + 1;
// A doc's picture or letter on its tab, which leaves the same room on each side, and what's between the last of them and the first tab
// with a name, so every gap there is 12px from edge to edge.
export const PIN_TILE = 20,
  PINS_APART = 4;
// How high something stands off the page, by its shadow: the higher, the wider and softer. What's flat has none. Put one on
// with `.map(raised.menu)`. They're Herdr's own shadows, so they stay as quiet in light as in dark.
export const raised = {
  card: (el) => el.shadow_sm(), // On the page, lifted by the pointer.
  tip: (el) => el.shadow_md(), // Just over it: a tooltip, a button on a picture, a tab being dragged.
  menu: (el) => el.shadow_2xl(), // Over everything: a menu, a card, a dialog, search and a floating bar.
};
// What's picked, on the box it's in: white in light, which stands off that by the shade under it. In dark its fill is enough, and a shade can't be seen.
export const standsOff = (t) => (el) => (isDark(t) ? el : el.shadow_xs());
// Corners before the look: a control or a row, then a card or anything that floats.
const RADIUS = 7,
  CARD_RADIUS = 10;
// The corner of something `gap` inside a box whose own is `outer`, so the two curves run level. The gap is from edge to edge, the
// box's line counted, and it's the same over it, under it and at its end, or no corner fits. Further in than the box's own corner, a thing keeps its own.
export const nested = (outer, gap) => Math.max(0, outer - gap);
// Where something small sits in the corner of a picture whose own corner is `outer`, like a button or how long a video is, as { gap, corner }. Half of
// that corner is the gap and the rest its own, so the space runs even round the curve and nothing small turns into a ball. Everything
// on one picture asks here, so what's in its other corners sits alike. Where it's placed inside the picture's line, that comes off the gap.
const CORNER_LEAST = 3; // Less touches the edge, or looks square beside every other button.
export const inCorner = (outer) => {
  const gap = Math.max(CORNER_LEAST, Math.floor(outer / 2));
  return { gap, corner: Math.max(CORNER_LEAST, nested(outer, gap)) };
};
// The corner of what's shorter than a row, like a chip or a small button: as if it stood in the middle of one, so its curve runs level with
// the row's whatever its height.
export const shortCorner = (t, tall) => Math.round(nested(lookOf(t).corner, Math.max(0, ROW - tall) / 2));
// How far things stand apart, by the job the room does, so nobody picks a number: `.gap(distance.icon)`, `.px(distance.side)`. The values are what most
// screens had already (Tommy, 12/31: what most of them do wins). Inside one thing is 8 at the most and around it at least twice that, which is how a
// group is seen with no line around it. A shared part's own name comes first where it has one, like `CARD_SIDE` or `underRows`.
export const distance = {
  set: 2, // Between buttons that are one set, and from a name to the line under it.
  near: 4, // Between what's read as one: a word and its number, a heading and its rows, a label and its bar.
  icon: 6, // From an icon or a mark to its words.
  ends: 6, // Over and under the words of a row with more than one line, and from those to a button, a box or a picture under them.
  next: 8, // From one thing to the next: facts on a line, parts of a card.
  side: 8, // From a row's side to what's in it, and how far a row reaches past words that line up with something.
  blocks: 12, // Between blocks of a card or a page that have lines of their own, and between buttons with no fill.
  box: 14, // From the line of a box in a page to its words.
  groups: 16, // Between groups.
  sections: 28, // Over a section of a page.
  page: 40, // From the edge of a page to what's on it, and under its last line.
};
// From the edge of a side panel to a row's fill, so the words in it stand as far in as a box's.
export const EDGE = distance.box - distance.side;
// What a button has between its side and its words: one as tall as a row, and a short one inside a line. With no fill it's moved out by as much where its
// words have to line up with something.
export const buttonSide = { words: 10, short: 6 };
// What those are steps of, for what has no name yet: a distance typed in a panel that isn't moved over is one of these, and a test fails on a new
// one that isn't. Up to 16 they're 2 apart, since a dense list needs a small step, and from there each is a step you can see.
export const SPACES = [0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 64];
// What floats pads its rows and buttons by FLOAT_PAD inside a 1px line.
export const FLOAT_PAD = 4;
// A list that scrolls in one runs on to this far from its top and bottom, where the square end of a cut row is still
// clear of the round corners. The rest of FLOAT_PAD is inside it, over its first row and under its last.
export const FLOAT_CLEAR = 2,
  FLOAT_ENDS = FLOAT_PAD - FLOAT_CLEAR;
// The line around a text box or a button with words, which have no fill of their own: clear
// enough to find on either theme, where the theme's separator color all but vanishes.
export const edge = (t) => `${t.dim}cc`;
// Every icon, in a button or a row. Even, like every size here: an odd one centers half a pixel
// off, which blurs it at my 4K screen's scale of 1, and 16 outweighs the text beside it.
export const ICON = 14;
// Smaller on purpose: a comment card's buttons are 24px squares, since their row sets the card's
// height, and the marks inside a chip's 14px status slot.

// From this width a panel keeps its list beside what the list opens, instead of over it or in its
// place: the least that leaves a diff nearly 50 characters a line. A side panel at its usual 830 has it.
export const BESIDE_AT = 780;
// How wide that list is: 280 at 830, the least where a name like "panel.test.mjs" shows whole with the
// start of its folder, growing with the panel to 360, past which a name sits too far from its counts. Even, so nothing in it centers on half a pixel.
export const listColumn = (width) => Math.min(360, 2 * Math.round((280 + (width - 830) / 5) / 2));
// Past this much diff (written px) it shows before and after side by side, so each side keeps about
// 45 characters a line.
export const SIDES_AT = 900;
// Which layout a width picks: the stack, the column, or the column with side by side.
export const layoutAt = (width) => Number(width >= BESIDE_AT) + Number(width - listColumn(width) >= SIDES_AT);
// The width a side panel had when its layout last changed, in Herdr's shared state, so a panel made
// later draws the right layout from its first frame.
export const SIDE_WIDTH = "tc.sideWidth";

// ---- The look
//
// A look is a set of values worked out from the theme, each named for its job, so a new theme is new
// values and no code. A panel puts it on with `const t = dress(theme)` and draws with that `t`: the shared
// pieces read the look off it, and a panel types in no color or corner of its own. All of them
// do, and one that isn't dressed is drawn as `today`.
//
// Two parts have no values here, since each was picked to stay close to today and still has its own code:
// a section's heading (260a: today's, with its totals at the right over the numbers they add up, no line and
// no big number) and a doc's kind (261a: today's chips). The session that restyles one names what it changes
// in every look.

// One thing on the folded sidebar, wherever it's drawn: 4px in from each side on Windows, and centered where macOS makes it wider.
export const RAIL_W = 40;

// `over` laid on `under` at `part` of its strength, as a solid color.
const parts = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
// The fill of a tab off its row: a step over the ones it passes, which white is in light and the fill of what floats isn't in dark.
export const liftedTab = (t) => (isDark(t) ? mix(t.popover, t.foreground, 0.08) : t.popover);
/** @returns {Color} */
export const mix = (under, over, part) => {
  const top = parts(over);
  return `#${parts(under)
    .map((a, i) =>
      Math.round(a + (top[i] - a) * part)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};
// A color that can be see-through as it looks over a solid one.
export const seenOver = (under, color) =>
  mix(under, color, color.length === 9 ? parseInt(color.slice(7), 16) / 255 : 1);
export const isDark = (t) => {
  const [page, words] = [t.background, t.foreground].map((c) => parts(c).reduce((sum, part) => sum + part));
  return page < words;
};

export const pickedLight = (t) => `${t.foreground}0a`;
export const inboxCountFill = (t) => `${t.needs}2e`;
// A soft red needs a little more of it at the top to stand out from gray cards.
/** @returns {{ top: Color, bottom: Color }} */
export const inboxGlow = (/** @type {Drawn} */ t) => ({ top: `${t.needs}26`, bottom: `${t.needs}0a` });
export const lightOn = (t) => (isDark(t) ? "#9fd0a01c" : "#4f7a2a20");

// The two ends of the gradient behind a primary button's words (metal.js).
// The red button takes less light, or it turns pink.
export const BUTTON_LIFT = 0.42;
export function buttonFace(dark, color, lift = BUTTON_LIFT) {
  if (dark)
    return {
      face: [mix(color, "#ffffff", lift), mix(color, "#000000", 0.1)],
      sunk: [mix(color, "#000000", 0.3), mix(color, "#000000", 0.08)],
      shine: lift * 0.9,
    };
  return {
    face: [mix(color, "#ffffff", lift * 0.6), mix(color, "#ffffff", 0.04)],
    sunk: [mix(color, "#000000", 0.75), mix(color, "#ffffff", 0.02)],
    shine: lift * 0.6 * 0.75,
  };
}

// What's new since you last read it: one blue behind the words, the same on the page and on any card.
// Dark takes the deep blue light has for its accent, since its own over near-black turns gray.
const freshOf = (t) =>
  isDark(t)
    ? mix(t.background, t.unread_wash ?? "#205ea6", 0.42)
    : mix(t.background, t.unread_wash ?? t.unread ?? t.accent, 0.16);

// The marks behind words, one family: soft, rounded, and each told from the others by its color and by one thing that isn't color. What's new
// is blue, in a `strong` one until you've had it on screen a moment and a quiet one after that, so what's still bright is what's still to
// read. A change that means the same, like a comma, is only ever quiet, and a piece that's new as a whole has a pane so pale that ten in a
// row are no blue wall. `line` is where words were taken out. What a search found is the theme's own yellow, and the one you're on has an
// edge too. They're solid, since see-through yellow over blue turns gray.
const marksOf = (t) => {
  const dark = isDark(t),
    blue = t.unread_wash ?? t.unread ?? t.accent ?? "#205ea6",
    step = (part) => mix(t.background, blue, part);
  // `glass` is for code, which Herdr draws on a fill of its own, so a mark goes over that and what's selected has to show through.
  const glass = (color, part) =>
    `${color}${Math.round(part * 255)
      .toString(16)
      .padStart(2, "0")}`;
  return {
    fresh: {
      fill: freshOf(t),
      strong: step(dark ? 0.7 : 0.3),
      glass: glass(blue, dark ? 0.42 : 0.2),
      line: t.unread,
    },
    small: { fill: step(dark ? 0.25 : 0.1), glass: glass(blue, dark ? 0.27 : 0.13), line: t.unread },
    pane: step(dark ? 0.13 : 0.055),
    // A line of code that was added, taken out or picked, under the pointer (`over`), and the words that changed in it.
    // A picked line's blue takes the place of the green or red, since over them code fell to 3:1, and it's the same under the pointer, or one
    // sweep would look like two.
    lines: {
      "+": { fill: glass(t.added, dark ? 0.13 : 0.15), over: glass(t.added, 0.22), word: glass(t.added, 0.38) },
      "-": { fill: glass(t.removed, dark ? 0.13 : 0.12), over: glass(t.removed, 0.21), word: glass(t.removed, 0.32) },
      picked: { fill: glass(t.picked, 0.25), over: glass(t.picked, 0.25) },
    },
    found: { fill: mix(t.background, t.match, dark ? 0.32 : 0.34), glass: glass(t.match, 0.34) },
    now: { fill: mix(t.background, t.match, dark ? 0.5 : 0.62), glass: glass(t.match, 0.5), edge: t.match },
  };
};

// A column of a board, which is a shape of its own a step off the page, and the cards on it, each a step nearer to you than that: in dark
// that's lighter all the way up, and in light the shape is the darker one and the cards are paper. `loud` is a card that needs you. They're
// solid, since cards pass under a column's name. `step` is the page with that much of the look's own shade in it.
const laneOf = (t, step) =>
  isDark(t)
    ? { fill: step(0.06), card: step(0.12), over: step(0.15), press: step(0.18), loud: step(0.18) }
    : { fill: step(0.08), card: step(0.015), over: step(0.035), press: step(0.055), loud: "#ffffff" };

// Picked as 185a, with flat buttons since 43b. Fills and lines lean toward the theme's own yellow, or what it names as `tint`, and the page
// stays neutral. What you press is a quiet fill, and what you type in is sunk into the page.
const approved = (t) => {
  const dark = isDark(t),
    tint = t.tint ?? mix(t.foreground, t.working, dark ? 0.26 : 0.18), // More of it on light paper is a brown.
    step = (part) => mix(t.background, tint, part);
  const on = `${tint}${dark ? "1b" : "1d"}`,
    field = dark ? mix(t.background, "#000000", 0.45) : step(0.095),
    quietGreen = (green) => mix(t.background, green, dark ? 0.74 : 0.88); // The same step down in every theme.
  return {
    // Under the pointer, then selected or open: far enough apart to tell at a glance. Then a selected one with the pointer on
    // it, and any while it's pressed, which is the strongest. `picked` is a switch's chosen side.
    over: `${tint}10`,
    on,
    onOver: `${tint}${dark ? "24" : "26"}`,
    press: `${tint}${dark ? "33" : "39"}`,
    // In light that's white on a track a little darker, as it's the nearer of the two in both themes.
    picked: dark ? on : "#ffffff",
    track: `${tint}${dark ? "10" : "18"}`,
    // The page you're on, at the sidebar's top: a step over what's open in a list, since it's the only fill in its row.
    page: `${tint}${dark ? "26" : "2a"}`,
    // The page and the tab you're on in the sheets' top rows, a step stronger than any button filled at rest, since those are on the sheets too.
    here: `${tint}${dark ? "3a" : "3c"}`,
    // A gray detail on any of these, where the theme's dim is too faint to read.
    faint: mix(t.dim, t.muted, 0.5),
    // A fine line on the page, which is also a step still ahead. Then the edge of what floats, clearer in dark, where it does more than the
    // shadow. What lies flat never has it.
    line: `${tint}2e`,
    rim: `${tint}${dark ? "3a" : "2e"}`,
    // Around the sidebar's panel, which is told from the frame by its shade first.
    panelLine: `${tint}${dark ? "17" : "14"}`,
    rule: step(dark ? 0.2 : 0.22),
    // The line a timeline's icons sit on: a detail this thin needs more than a rule across the page does.
    thread: step(dark ? 0.34 : 0.36),
    card: step(0.07),
    cardOver: step(0.11),
    cardPress: step(0.15),
    lane: laneOf(t, step),
    fresh: freshOf(t),
    marks: marksOf(t),
    // The second button at rest, and what the pointer and a press lay over it. See-through, so it's as clear on a card as on the page.
    key: `${tint}${dark ? "20" : "1f"}`,
    keyOver: `${tint}12`,
    keyPress: `${tint}1c`,
    // A text box, resting and pointed at. In light it's a step past the card, or only its edge would tell the two apart.
    field,
    fieldOver: field,
    fieldLine: `${tint}${dark ? "2e" : "5c"}`,
    fieldLineOver: edge(t),
    // Corners: a control or a row, then what holds them. One set inside another is that much less, so the two curves run level.
    corner: 9,
    box: 14,
    // The page left between two rows, so a lit one beside the open one doesn't run into it, and how far under its button a menu opens.
    apart: 1,
    drop: 4,
    // What's finished but not shipped, as a heading's words (work-states.js). Its mark has the green of a step that's done.
    done_words: untilRead(t, quietGreen(t.finished_words), (one) =>
      [t.background, t.chrome ?? t.background].every((under) => contrast(one, under) >= READS),
    ),
    // The five steps (steps-view.js): what's done, dots and line alike, in a quieter green than work that shipped,
    // the gray for what nothing proves, the line ahead, the dot on it for a step to come, and the
    // edge of one that was skipped. The one it's at has its state's color.
    steps: {
      done: quietGreen(t.finished),
      plain: mix(t.background, t.muted, dark ? 0.62 : 0.66),
      ahead: step(0.26),
      next: mix(t.background, t.muted, 0.46),
      skipped: `${mix(t.dim, t.muted, 0.5)}b3`,
    },
    // The dot that says something needs you.
    dot: 10,
    // A closed tab: how tall its fill is, how strong its icon, the fill it has at rest, so a row of names reads as tabs, and what the
    // pointer adds to that, which stays well under the open one's.
    tab: { tall: ROW, icon: 1, rest: `${tint}${dark ? "12" : "15"}`, over: `${t.foreground}08` },
    // The check beside "Nothing needs you" (262a), heavy enough to hold up next to words that size.
    clear: { icon: "mods/tc-side/check-bold.svg", of: 0.9 }, // As tall as the capitals.
  };
};

// What was there before the sheet, and what one that isn't dressed draws: the theme's own fills,
// and a text box that is only an outline. Every shared piece asks for it, so nothing here is worked out.
const NONE = "#00000000";
const today = (t) => ({
  get fresh() {
    return freshOf(t);
  }, // Only when asked for.
  get marks() {
    return marksOf(t);
  },
  over: t.hover,
  on: t.selected,
  onOver: t.selected,
  press: t.selected,
  picked: t.raised,
  track: t.hover,
  page: t.selected,
  faint: t.dim,
  line: t.border,
  rim: t.border,
  panelLine: t.border,
  here: t.selected,
  rule: t.border,
  thread: `${t.dim}80`,
  card: t.hover,
  cardOver: t.selected,
  cardPress: t.selected,
  get lane() {
    return laneOf(t, (part) => mix(t.background, t.foreground, part));
  },
  key: NONE,
  keyOver: t.hover,
  keyPress: t.selected,
  field: NONE,
  fieldOver: NONE,
  fieldLine: edge(t),
  fieldLineOver: edge(t),
  corner: RADIUS,
  box: CARD_RADIUS,
  apart: 0,
  drop: 8,
  steps: {
    done: t.dim,
    plain: t.dim,
    ahead: `${t.dim}59`,
    next: `${t.dim}a6`,
    skipped: `${t.dim}66`,
  },
  dot: 8,
  tab: { tall: 36, icon: 0.6, rest: NONE, over: t.hover },
  clear: { icon: "mods/tc-docs/check.svg", of: 2 / 3 },
});

// The style sheet as it was before 185a, kept so it can come back: plain grays, and buttons and boxes that are flat fills.
const original = (t) => {
  const over = `${t.foreground}0f`,
    on = `${t.foreground}1c`;
  return {
    ...today(t),
    over,
    on,
    onOver: `${t.foreground}24`,
    press: `${t.foreground}33`,
    page: on,
    faint: mix(t.dim, t.muted, 0.5),
    rule: on,
    card: mix(t.background, t.foreground, 0.05),
    cardOver: mix(t.background, t.foreground, 0.08),
    cardPress: mix(t.background, t.foreground, 0.11),
    key: over,
    keyOver: over,
    keyPress: on,
    field: over,
    fieldOver: on,
    fieldLine: t.border,
    fieldLineOver: t.border,
    tab: { tall: ROW, icon: 1, rest: NONE, over },
  };
};

// The one word to change to go back: `original`, or `today`.
const LOOK = approved;

// ---- The roles
//
// What each color is for. A mod asks for one of these by name, like `t.needs`, and never for a color, like `t.ansi1`
// or `t.accent`, so a color can change in one of its jobs and stay in the rest. Our theme files set each one beside
// Herdr's own (which already name the backgrounds, the words, and `working`). This is what each comes to in a theme
// that doesn't, like Herdr's own ones: a color it does have, made readable in `filled` below. Code keeps the
// terminal's colors, and so do the kinds of things told apart by hue alone: a space, a doc's kind and a file's icon.
const lightness = (color) =>
  parts(color).reduce((sum, part, i) => {
    const v = part / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
// Words need more than a mark does to be read, so some roles have a second color for them. For green it's the deeper of
// the theme's two: in light the plain one is 3.9:1 on the sidebar, and in dark the bright one reads as glare.
const deeper = (a, b) => (lightness(b) < lightness(a) ? b : a);
export const ROLES = {
  // Something waits for you: its mark and its fills, then its words.
  needs: (t) => t.blocked,
  needs_words: (t) => deeper(t.blocked, t.ansi9), // The brighter red is a pink in Herdr's dark themes.
  // How many, as a number alone on the folded sidebar: a deeper red, since it's on a wash of the same one.
  needs_count: (t) => deeper(t.blocked, t.ansi9),
  // An agent stopped with something wrong: halfway from the theme's red to its amber.
  wrong: (t) => mix(t.ansi1, t.ansi3, 0.5),
  working_words: (t) => t.ansi11,
  // It only waits, for its tests, CI or a command of its own. A violet between the theme's blue and its magenta, which alone is close to red, so its
  // group is told from Working's at a glance.
  waiting: (t) => mix(t.ansi4, t.ansi5, 0.5),
  waiting_words: (t) => mix(mix(t.ansi4, t.ansi5, 0.5), t.foreground, 0.2),
  // Done, sent, copied, connected, all clear.
  finished: (t) => t.ansi2,
  finished_words: (t) => deeper(t.ansi2, t.ansi10),
  verdict_words: (t) => t.ansi10,
  // An answer you gave, in Activity.
  decided: (t) => t.ansi6,
  // New to you, or changed since you read it. Then what you picked or turned on, a link, and the box you type in.
  unread: (t) => t.accent,
  unread_words: (t) => t.ansi12,
  picked: (t) => t.accent,
  link: (t) => t.accent,
  focus: (t) => t.accent,
  // Lines and files in Git.
  added: (t) => t.ansi2,
  added_words: (t) => deeper(t.ansi2, t.ansi10),
  removed: (t) => t.ansi1,
  changed: (t) => t.ansi3,
  changed_words: (t) => t.ansi11,
  renamed: (t) => t.ansi4,
  folder: (t) => t.accent,
  // What a search found: behind the words, and the letters themselves in Files' quick list, on a plain row and on the picked one.
  match: (t) => t.ansi3,
  match_words: (t) => t.accent,
  match_words_on: (t) => t.ansi12,
  // Usage or context close to its limit.
  nearly_full: (t) => t.ansi3,
  nearly_full_words: (t) => t.ansi11,
  // Something didn't work.
  error: (t) => t.ansi1,
  error_words: (t) => t.ansi9,
  // A button that ends work for good.
  ends: (t) => t.ansi1,
  // The edge of a pane in the window's frame, which the layout takes (make-layout.mjs): a line only where the frame can't be darker.
  pane_edge: (t) => t.background,
};
// What a theme can also name, and Tidy doesn't: what fills and lines lean toward, what's behind something new, and its own colors for code.
export const OPTIONAL = [
  "tint",
  "unread_wash",
  "code_keyword",
  "code_string",
  "code_function",
  "code_type",
  "code_number",
  "code_constant",
];
// The colors of code, one set for Files, Changes and a doc: the theme's own, or else the terminal's. On a tinted line a comment takes the next
// gray up and a string the deeper green, since theirs drop under 4.5:1 there.
export const codeColors = (t, tinted = false) => ({
  keyword: t.code_keyword ?? t.ansi5,
  string: t.code_string ?? (tinted ? t.added_words : t.ansi2),
  comment: tinted ? t.muted : t.dim,
  function: t.code_function ?? t.ansi4,
  type: t.code_type ?? t.ansi3,
  number: t.code_number ?? t.ansi1,
  constant: t.code_constant ?? t.ansi6,
  plain: t.foreground,
});
// What a tooltip is filled with. It opens over cards and menus as much as over the page, and in dark a shadow hardly shows, so there it's
// the step lighter than them that a lifted tab is. In light the shadow and the edge do it, and it's as white as they are.
export const tipFill = liftedTab;
// A color of words on another fill than the ones it was picked for: itself where it can be read there, or else just as much brighter as that
// takes in dark, which keeps its hue, and past its brightest moved toward the plain ink. `fill` can be see-through, over `under`.
export const contrast = (a, b) => {
  const [low, high] = [lightness(a), lightness(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
// How strong a color beside plain words is at most, of their own contrast, or it's what's read first. Tidy's are all well under it, and a theme made
// for code has yellows and greens that outshine its words. bearded.mjs has it in the themes it makes, which are made again only as that file changes.
export const QUIET = 0.68;
export function noLouder(t, color) {
  const most = QUIET * contrast(t.foreground, t.background);
  let one = color;
  for (let part = 0.04; part < 1 && contrast(one, t.background) > most; part += 0.04)
    one = mix(color, t.background, part);
  return one;
}
const READS = 4.5;
// The theme for what stands right on `ground`, which can be any color at any hour: its plain ink is white or black, whichever reads better there, and each
// other color goes only as far toward that as reading takes, or for a ring as seeing it does, lit by the pointer too. A ring keeps its hue on the way,
// since black mixed into a blue one by day left it black, and CPU and RAM looked the same. What opens over it, like a
// tooltip, has the theme's own colors (`plainOf`).
const LIT = 0.14,
  PRESSED = LIT + 0.08,
  VIVID = 0.95, // How strong a ring's color gets the further it goes from how light it was, since a dull one looks gray there.
  WORDS_THERE = ["muted", "dim", "nearly_full_words"],
  RINGS_THERE = ["nearly_full", "unread"];
const plains = new WeakMap(),
  inked = { key: "", colors: {} }; // The foot asks for them at each draw.
export const plainOf = (t) => plains.get(t) ?? t;
export function onGround(t, ground) {
  const key = [ground, ...WORDS_THERE, ...RINGS_THERE].map((name) => t[name] ?? name).join();
  if (key !== inked.key) {
    const [white, black] = ["#ffffff", "#000000"],
      ink = contrast(white, ground) >= contrast(black, ground) ? white : black,
      towards = litBy(ground, ink),
      lit = mix(ground, towards, LIT),
      part = (much) =>
        Math.round(much * 255)
          .toString(16)
          .padStart(2, "0"),
      colors = { background: ground, chrome: ground, foreground: ink },
      clear = (role, least) =>
        untilRead(colors, t[role], (one) => contrast(one, lit) >= least && contrast(one, ground) >= least);
    for (const role of WORDS_THERE) colors[role] = clear(role, READS);
    for (const role of RINGS_THERE) colors[role] = ringOn(colors, t[role]);
    Object.assign(inked, {
      key,
      colors: { ...colors, hover: towards + part(LIT), pressed: towards + part(PRESSED) },
    });
  }
  const on = Object.assign(Object.create(t), inked.colors);
  plains.set(on, t);
  return on;
}
// What lights a button up there: the other of white and black, so what's on it reads better yet. Only a ground nearly as dark takes the ink itself.
const litBy = (ground, ink) => {
  const other = ink === "#ffffff" ? "#000000" : "#ffffff";
  return contrast(mix(ground, other, LIT), ground) >= 1.15 ? other : ink;
};
// A ring's `color` for what `onGround` gave: the nearest to it in its own hue that shows there, lit by the pointer too.
function ringOn({ background, foreground }, color) {
  const lit = mix(background, litBy(background, foreground), LIT);
  return inItsHue(color, foreground === "#ffffff", (one) => contrast(one, background) >= 3 && contrast(one, lit) >= 3);
}
// What a ring of any other `color` is on what `onGround` gave.
export function ringColor(t, color) {
  if (plainOf(t) === t) return color;
  if (ringed.on !== t.background) Object.assign(ringed, { on: t.background, all: new Map() });
  if (!ringed.all.has(color)) ringed.all.set(color, ringOn(t, color));
  return ringed.all.get(color);
}
const ringed = { on: "", all: new Map() }; // The rings are drawn at each reading.
// The nearest to `color` in its own hue that `reads`, going lighter or darker. A light one is strong enough with less, or it's neon at night.
function inItsHue(color, isLighter, reads) {
  const [r, g, b] = parts(color).map((part) => part / 255),
    [most, least] = [Math.max(r, g, b), Math.min(r, g, b)],
    by = most - least,
    grays = by < 0.08,
    hue = grays ? 0 : (60 * (most === r ? (g - b) / by : most === g ? 2 + (b - r) / by : 4 + (r - g) / by) + 360) % 360,
    from = (most + least) / 2,
    own = grays ? 0 : by / (1 - Math.abs(2 * from - 1)),
    at = (light) => {
      const much = grays
          ? 0
          : Math.max(own, own + (VIVID - own) * Math.min(1, Math.abs(light - from) / (isLighter ? 0.4 : 0.15))),
        strong = much * Math.min(light, 1 - light),
        part = (n) => {
          const k = (n + hue / 30) % 12;
          return Math.round(255 * (light - strong * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
            .toString(16)
            .padStart(2, "0");
        };
      return `#${part(0)}${part(8)}${part(4)}`;
    };
  if (reads(color)) return color;
  for (let light = from; light > 0 && light < 1; light += isLighter ? 0.02 : -0.02)
    if (reads(at(light))) return at(light);
  return isLighter ? "#ffffff" : "#000000";
}
export function inkOn(t, color, fill, under = fill) {
  const ground = fill.length > 7 ? mix(under, fill, parseInt(fill.slice(7, 9), 16) / 255) : fill;
  return untilRead(t, color, (one) => contrast(one, ground) >= READS);
}
function untilRead(t, color, reads) {
  if (reads(color)) return color;
  const most = Math.max(1, ...parts(color)),
    brightest = isDark(t)
      ? `#${parts(color)
          .map((part) =>
            Math.round((part * 255) / most)
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")}`
      : color;
  for (const [from, to] of [
    [color, brightest],
    [brightest, t.foreground],
  ])
    for (let tenths = 1; tenths <= 10; tenths++) {
      const one = mix(from, to, tenths / 10);
      if (reads(one)) return one;
    }
  return t.foreground;
}
// Every role, for a theme that names none, like Herdr's own. They aren't supported, so this only sees to it that what's written can be read:
// each color words have, and the gray of details, on the sidebar, a page and what floats.
const MARKS = new Set("needs waiting finished decided added changed folder match nearly_full pane_edge".split(" ")),
  MADE_FROM = [
    ..."background foreground chrome popover dim accent blocked".split(" "),
    ...[0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 12].map((i) => `ansi${i}`),
    ...Object.keys(ROLES),
  ];
const last = { key: "", colors: {} }; // Every panel asks for them at each draw.
function filled(t) {
  const key = MADE_FROM.map((name) => t[name]).join();
  if (key === last.key) return last.colors;
  // A page its own words can't be read on, as under Herdr 98's black terminals, has none of ours.
  const grounds = [t.chrome, t.background, t.popover].filter((ground) => contrast(t.foreground, ground) >= READS),
    word = (color, on = grounds) => untilRead(t, color, (one) => on.every((ground) => contrast(one, ground) >= READS)),
    colors = { dim: word(t.dim) };
  for (const [role, from] of Object.entries(ROLES)) {
    const color = t[role] ?? from(t);
    colors[role] = MARKS.has(role) ? color : word(color);
  }
  colors.needs_count = word(colors.needs_count, [...grounds, mix(t.chrome, colors.needs, 0.2)]);
  // The match you're on is written on in the theme's darkest, and in Changes the page shows through it a little.
  const found = colors.match,
    clear = () =>
      [colors.match, mix(t.background, colors.match, 0.87)].every((fill) => contrast(t.ansi0, fill) >= READS);
  for (let tenths = 1; !t.match && !clear() && tenths <= 10; tenths++)
    colors.match = mix(found, "#ffffff", tenths / 10);
  Object.assign(last, { key, colors });
  return colors;
}
const rolesOf = (t) =>
  t.needs ? Object.fromEntries(Object.entries(ROLES).map(([role, from]) => [role, t[role] ?? from(t)])) : filled(t);
// The theme with every role in it, for a view that isn't dressed.
/** @type {<T extends object>(t: T) => T} */
export const named = (t) => Object.assign(Object.create(t), rolesOf(t));

// The theme wearing the look, with its roles. Its hover and selected fills are the look's, so all that lights up follows.
/**
 * @template {object} T
 * @param {T} t
 * @returns {T}
 */
export const dress = (t, look = null) => Object.assign(Object.create(t), look ? wornBy(t, look) : keptFor(t));
const wornBy = (t, look) => ({ ...rolesOf(t), hover: look.over, selected: look.on, pressed: look.press, look });
// Every view of every panel is dressed at each draw, which took half a millisecond each in Herdr's engine (2026-12-31). It's the same until a
// color changes, so it's kept by every color there is, whichever of them the look reads, and also what's put on over the theme. A few, since
// a page's own theme can be dressed again.
const worn = new Map(),
  WORN = 8;
function keptFor(t) {
  let key = "";
  for (const name in t) {
    const value = t[name];
    if (typeof value === "string") key += `${name} ${value}\n`;
  }
  // One that doesn't list its colors can't be told from another, so it's worked out each time. Nothing is put on over this one.
  if (!key.includes("ansi0 ")) return wornBy(t, LOOK(named(t)));
  let kept = worn.get(key);
  if (!kept) {
    kept = wornBy(t, LOOK(named(t)));
    if (worn.size >= WORN) worn.delete(worn.keys().next().value);
    worn.set(key, kept);
  }
  return kept;
}
export const lookOf = (t) => t.look ?? today(t);
export const LOOKS = { approved, original, today };
// Folded, the sidebar can be the frame itself (main.js sets chrome to canvas there). The usual press
// hides even the dark theme's check. Use the next fill past hover, and pick ink that reads on both.
export function onRail(t) {
  const rail = Object.assign(Object.create(t), { pressed: t.selected });
  if (isDark(t)) return rail;
  const ground = seenOver(t.chrome, rail.pressed),
    mark = (color) => untilRead(t, color, (one) => contrast(one, ground) >= 3),
    look = lookOf(t),
    done = mark(look.steps.done);
  return Object.assign(rail, {
    working: mark(t.working),
    waiting: mark(t.waiting),
    // Shipped still stands out more than Finished.
    finished: untilRead(t, t.finished, (one) => contrast(one, ground) > contrast(done, ground)),
    look: { ...look, steps: { ...look.steps, done } },
    needs: mark(t.needs),
    needs_words: inkOn(t, t.needs_words, ground),
    wrong: inkOn(t, t.wrong, ground),
    dim: inkOn(t, t.dim, ground),
  });
}

// How far an icon, a picture or a control goes back, by what it is: one that rests, like a picture of what you've seen or of what isn't running, one
// that's switched off, and one that's pressed. Never words you may want to read, since a gray one goes under 4.5:1 at once. Those step down a gray
// instead (`stepsBack`).
export const FADE = { rests: 0.6, off: 0.5, pressed: 0.7 };
// The theme for a row that's quieter than those beside it, like a choice you didn't take or a file you've viewed: every word a gray lower and no color,
// and all of it still readable, on a picked row too.
export const stepsBack = (t) => {
  const { faint } = lookOf(t);
  return Object.assign(Object.create(t), {
    foreground: t.muted,
    muted: faint,
    dim: faint,
    added_words: faint,
    removed: faint,
    changed: faint,
    renamed: faint,
  });
};
// The theme for a row that's picked, pointed at too, where a state's color was made for the page and is too close to the row's own fill.
const ON_PICKED =
    "dim needs_words working_words waiting_words finished_words changed_words nearly_full_words added_words error_words unread_words wrong removed changed renamed".split(
      " ",
    ),
  onPicked = new WeakMap(); // By its look, which stays the same until a color changes.
export function onSelected(t) {
  const look = lookOf(t);
  let kept = onPicked.get(look);
  if (!kept) {
    kept = Object.fromEntries(
      ON_PICKED.map((role) => [
        role,
        [t.chrome, t.background].reduce((color, under) => inkOn(t, color, look.onOver, under), t[role]),
      ]),
    );
    onPicked.set(look, kept);
  }
  return Object.assign(Object.create(t), kept);
}

// The theme for what's drawn on a board's column and its cards, where the theme's own dim is too faint for a time or a count, and in light so
// are the words in a state's color.
export const onLane = (t) =>
  Object.assign(
    Object.create(t),
    { dim: lookOf(t).faint },
    isDark(t)
      ? {}
      : {
          needs_words: mix(t.needs_words, t.foreground, 0.1),
          working_words: mix(t.working_words, t.foreground, 0.1),
          waiting_words: mix(t.waiting_words, t.foreground, 0.1),
        },
  );
