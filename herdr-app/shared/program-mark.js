// A program's own icon, the one way we draw it. Herdr draws a picture in colors (`image`) with its half-covered edges mixed toward
// black, which is a gray line around it, while a drawing in one color (`svg`) keeps clean ones. So an icon that has only one is
// drawn that way, in its own. Claude's and OpenCode's are also our own drawings, one for each size, since the shipped ones have
// their edges between two pixels there on a screen at 100%. A new size needs a new drawing, on a grid as big as it.
// The sidebar's usage ring has the one at 12, in gray.

import { image, svg } from "gpui-kit";

export const CLAUDE_INK = "#D97757";
const SIZES = [14, 30, 36],
  OWN = {
    "icons/claude.svg": { art: "claude", color: CLAUDE_INK },
    "icons/opencode.svg": { art: "opencode" },
    "icons/amp.svg": { color: "#F34E3F" },
  };

// `ink` is for one that takes the color of the words beside it (`tint`).
export function programMark({ icon, tint }, size, ink) {
  const { art, color = tint ? ink : null } = OWN[icon] ?? {},
    file = art && SIZES.includes(size) ? `mods/tc-docs/${art}-${size}.svg` : icon;
  return (color ? svg(file).text_color(color) : image(file)).size(size).flex_none();
}
