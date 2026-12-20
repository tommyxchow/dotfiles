// A little color behind the top of a page or a section, fading out downward. Draw it as the
// first child of a relative box, so the words sit on it and it scrolls away with them.

import { div, Background, PathBuilder } from "gpui-kit";

const RECT = PathBuilder.fill().move_to(0, 0).line_to("100%", 0).line_to("100%", "100%").line_to(0, "100%").close().build();
// `strength` is its alpha at the top, in hex: 8%, unless it is too short to show at that.
export const wash = (color, height, strength = "14") => div().absolute().top(0).left(0).right(0).h(height)
  .child(globalThis.window.paint_path(RECT, Background.linear_gradient(180, Background.stop(`${color}${strength}`, 0), Background.stop(`${color}00`, 1))).size_full());

// Red while something needs the person, green once nothing does. These are for the tint and for
// marks; words in red take t.ansi9, which reads better as text.
export const needsHue = (t, needs) => (needs ? t.blocked : t.ansi2);

// A solid step off the page for a filled card: the page with a little of the text color and of
// `hue` in it, so it's lighter in dark and darker in light. Solid, since a see-through one changes
// down the page's own wash.
export const mix = (under, over, part) => `#${[1, 3, 5].map((i) => { const [a, b] = [under, over].map((c) => parseInt(c.slice(i, i + 2), 16)); return Math.round(a + (b - a) * part).toString(16).padStart(2, "0"); }).join("")}`;
export const tinted = (t, hue, step = 0) => mix(mix(t.background, t.foreground, 0.03 + step / 2), hue, 0.1 + step);
