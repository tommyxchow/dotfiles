// The font docs are read in, as Aa on the page sets it. It's in Herdr's shared state, so every mod that draws a page has it
// at once and it's there after a restart. `font` is "allo" for Sans or "libron" for Serif, the first serif there was, and
// `serif` is which one that means (serifs.js).

import { takeOver } from "./once-in-settings.js";
import { wakeReaders } from "./lists.js";
import { keepLater, toldKept } from "./tell.js";
import { uiFont } from "./interface-font.js";
import { layoutOptions, settings } from "herdr";
import { SERIFS } from "./serifs.js";
import { headingLine, typeSize, readingLine } from "./look.js";
import { onceADraw } from "./one-read.js";

const KEY = "tc.docs.font";
// Herdr exposes layout choices read-only. A Docs pick remembers the default it
// was made over, so a later Settings change wins, including after a restart.
const preference = () => onceADraw(layoutOptions, layoutOptions).reading_font;
export function readingFont() {
  const saved = toldKept(KEY) ?? {};
  const from = preference(),
    shipped = SERIFS[0]?.value;
  if (typeof from !== "string" || (saved.font && from === (saved.from ?? shipped))) return saved;
  // Herdr also returns the new default after an update removes the old one
  // or reorders the list. Keep a Docs override through either change.
  const update =
    saved.font &&
    from === shipped &&
    (saved.from === saved.shipped || (saved.from !== "allo" && !SERIFS.some(({ value }) => value === saved.from)));
  const pick = update ? saved : from === "allo" ? { font: "allo" } : { font: "libron", serif: from };
  const next = { ...pick, from, shipped };
  if (saved.font) keepLater(KEY, next);
  return next;
}
export function readingSerif({ font, serif } = readingFont()) {
  return font === "libron" ? (SERIFS.find((s) => s.value === serif) ?? SERIFS[0]) : undefined;
}
export function readingBody() {
  const face = readingSerif();
  return { size: face?.size ?? typeSize.body, line: face?.line ?? readingLine };
}
// How large a page's title is, in a column of `width` or on a short page.
export const titleSize = (width, isShort = false) =>
  !isShort && width >= 560 ? typeSize.title : readingSerif() ? typeSize.serifShortTitle : typeSize.shortTitle;
// A section's heading: how large it is, how tall its line, and the space over and under it.
const SANS_SECTION = { size: typeSize.heading, line: headingLine, over: 36, under: 5 };
export const readingSection = () => readingSerif()?.section ?? SANS_SECTION;
// As much room as words in the picked font have of `room`, for what measures them in the app's (lines.js). Of 300 titles in the
// three serifs, the widest ran 7% past that measure, which a line already has 3% less of.
const SERIF_WIDE = 1.1;
export const readingRoom = (room) => (readingSerif() ? room / SERIF_WIDE : room);
// Even a paragraph in Serif can contain inline code and interface labels.
export function textLayout() {
  const { font_family, font_weight } = onceADraw(settings, settings);
  // An update can change how the same pick wraps. Docs carries measured heights across that update.
  const pick = readingFont(),
    face = readingSerif(pick);
  return JSON.stringify([pick, uiFont(), font_family, font_weight, face?.size, face?.line, face?.title, face?.section]);
}
export function setReadingFont(change) {
  const current = readingFont();
  if (readingSerif(current) === readingSerif(change)) return false;
  // Saving draws every panel. Only wake those that laid out text in the old font;
  // Docs saves the latest pick on its regular timer or as the window closes.
  const from = preference();
  keepLater(KEY, { ...current, ...change, ...(typeof from === "string" && { from, shipped: SERIFS[0]?.value }) });
  wakeReaders(KEY);
  return true;
}

export const takeOverFont = () =>
  takeOver(KEY, ({ docs_font: font, docs_serif: serif }) => ({ ...(font && { font }), ...(serif && { serif }) }));
