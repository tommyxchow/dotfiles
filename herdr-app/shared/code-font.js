// The font code is drawn in: the terminal's, so a line of code looks the same on a page as in a session. A few words of it in a
// line of the app's own font are `codeWords`.

import { checking, settings, theme } from "herdr";
import { set_theme } from "gpui-base";
import { textPx } from "./lines.js";
import { TEXT } from "./look.js";

// Puts the terminal's family and weight on an element. Read once and passed to `.map()`, since Herdr
// copies its settings each time they're asked for, and a diff has many rows. Herdr has no way for a mod to
// turn a font's ligatures off, so they draw even where `font_ligatures` is false.
export function codeFont() {
  const { font_family: family = "JetBrains Mono", font_weight: weight } = settings();
  return (el) => el.font_family(family).when(Boolean(weight), (e) => e.font_weight(weight));
}

// What gets typed or copied letter for letter, where it stands in a line of the app's own font: a branch, a commit's id, a
// command, the path over a file's own code, and the folder over a terminal. That's what GitHub, GitLab and Vercel set this way. A list of files keeps the app's
// font, as on GitHub, since its names are read and picked, and so do titles, sentences, buttons and labels. `false` puts all of them back.
const CODE_WORDS = true;
// A pixel under the words beside it, since every letter of this font is as wide as the widest, and it reads larger at one size.
export const CODE_TEXT = CODE_WORDS ? TEXT - 1 : TEXT;
// Read once a draw and passed to `.map()`, as codeFont is. A weight goes on after it, or the terminal's own takes its place.
// `down` is a pixel in a bar whose line is set taller than this font's own, where it would stand that much higher than the words beside it.
export function codeWords(down = 0) {
  if (!CODE_WORDS) return (el) => el;
  const font = codeFont();
  return (el) =>
    el
      .map(font)
      .text_size(CODE_TEXT)
      .when(down !== 0, (e) => e.relative().top(down));
}
// The same for words that stand by themselves among icons and buttons, and not in a line of other words, whose foot they'd share. A path or a branch
// has hardly a capital, so its letters' own middle is under that of everything there, by about a pixel of the screen at any zoom.
export const codeBeside = () => codeWords(-1 / (settings()?.zoom ?? 1));
// How wide they draw, a little over. A letter is 0.6em in nearly every such font, and Menlo's the widest at 0.602, and one it hasn't got is another font's.
const LETTER_EM = 0.602;
export const codeWordsPx = (text) => {
  if (!CODE_WORDS) return textPx(text, TEXT);
  const others = text.replace(/[ -~…·]/g, "");
  return (
    Math.ceil((text.length - others.length) * LETTER_EM * CODE_TEXT) +
    (others ? textPx(others, CODE_TEXT) + others.length : 0)
  );
};

// Code in Markdown text takes no font from around it, only the window's code font, which Herdr leaves at the
// system's, like Consolas. So the first draw that finds another one there than the terminal's sets it, for the whole
// window. It lasts through a change of theme, until Herdr closes or the setting changes.
let refused = null; // A font that didn't take, so a draw doesn't ask for it forever.
export function followCodeFont(cx) {
  const { font_family: family } = settings();
  if (!family || family === refused || checking() || cx.theme().typography.mono === family) return;
  cx.spawn(async (cx) => {
    await cx.sleep(0); // Herdr starts this inside the draw, where a theme can't be set.
    const now = cx.theme();
    if (now.typography.mono === family) return cx.notify(); // Another mod got there first, and only redrew itself.
    refused = family; // Until it has taken, in case this throws.
    set_theme({
      appearance: now.appearance,
      tokens: {
        colors: windowColors(now.colors),
        spacing: now.spacing,
        radius: now.radius,
        typography: { mono: family },
      },
    });
    if (cx.theme().typography.mono === family) refused = null;
    cx.notify();
  });
}

// set_theme wants every color, and Herdr hands them out without how see-through they are, which would turn a
// code block white. Its own theme() has the same ones whole.
const WHOLE = { accent: "hover", secondary: "raised", muted: "raised", muted_foreground: "muted", primary: "accent" };
/** @param {import("gpui-base").ColorTokens} colors */
export function windowColors(colors) {
  const t = theme(),
    all = { ...colors };
  for (const role in all) {
    const whole = t[WHOLE[role] ?? role];
    if (whole?.startsWith(all[role])) all[role] = whole;
  }
  return all;
}
