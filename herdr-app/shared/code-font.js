// The font code is drawn in: the terminal's, so a line of code looks the same on a page as in a session.

import { checking, settings, theme } from "herdr";
import { set_theme } from "gpui-base";

// Puts the terminal's family and weight on an element. Read once and passed to `.map()`, since Herdr
// copies its settings each time they're asked for, and a diff has many rows. Herdr has no way for a mod to
// turn a font's ligatures off, so they draw even where `font_ligatures` is false.
export function codeFont() {
  const { font_family: family = "JetBrains Mono", font_weight: weight } = settings();
  return (el) => el.font_family(family).when(Boolean(weight), (e) => e.font_weight(weight));
}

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
    set_theme({ appearance: now.appearance, tokens: { colors: windowColors(now.colors), spacing: now.spacing, radius: now.radius, typography: { mono: family } } });
    if (cx.theme().typography.mono === family) refused = null;
    cx.notify();
  });
}

// set_theme wants every color, and Herdr hands them out without how see-through they are, which would turn a
// code block white. Its own theme() has the same ones whole.
const WHOLE = { accent: "hover", secondary: "raised", muted: "raised", muted_foreground: "muted", primary: "accent" };
export function windowColors(colors) {
  const t = theme();
  return Object.fromEntries(Object.entries(colors).map(([role, color]) => {
    const whole = t[WHOLE[role] ?? role];
    return [role, whole?.startsWith(color) ? whole : color];
  }));
}
