// A program's own icon, the one way we draw it. Herdr draws a picture in colors (`image`) with its half-covered edges mixed toward
// black, which is a gray line around it, while a drawing in one color (`svg`) keeps clean ones. So an icon that has only one is
// drawn that way, in its own. Claude's and OpenCode's are also our own drawings, one for each size, since the shipped ones have
// their edges between two pixels there on a screen at 100%. A new size needs a new drawing, on a grid as big as it.
// The sidebar's usage ring has the one at 12, in gray.

import { div, image, svg } from "gpui-kit";
import { smallAnimal } from "./animals.js";
import { HQ_WEARS, isAnimal } from "./worn.js";

export const CLAUDE_INK = "#D97757";
const SIZES = [14, 30, 36],
  OWN = {
    "icons/claude.svg": { art: "claude", color: CLAUDE_INK },
    "icons/opencode.svg": { art: "opencode" },
    "icons/amp.svg": { color: "#F34E3F" },
  };
// What Herdr has only a plain drawing for, since it's no product with a logo of its own. Those are in the icon set of the rest.
const PLAIN = {
  "icons/agent.svg": "mods/tc-docs/bot.svg",
  "icons/htop.svg": "mods/tc-docs/activity.svg",
  "icons/lazygit.svg": "mods/tc-docs/git-branch.svg",
  "icons/less.svg": "mods/tc-docs/file-text.svg",
  "icons/make.svg": "mods/tc-docs/hammer.svg",
  "icons/nano.svg": "mods/tc-docs/file-text.svg",
  "icons/program.svg": "mods/tc-docs/square-terminal.svg",
  "icons/rg.svg": "mods/tc-docs/search.svg",
  "icons/shell.svg": "mods/tc-docs/terminal.svg",
  "icons/ssh.svg": "mods/tc-docs/globe.svg",
};

// The size of an icon beside words, where a session's is its animal (animals.js), whatever program it runs, and HQ's has its cap on. The cap is drawn anew
// for it, since the big one made smaller is a smudge, and for each of the two, as OpenCode's is a frame here and has no head.
const SMALL = 14,
  // At twice that and the like each of its pixels is a whole number of the screen's, so there it's the same drawing.
  drawnAt = (size) => (size % SMALL ? size : SMALL);

// Whether there's anything to draw for it: a program Herdr has no icon for has an animal all the same.
export const hasMark = (program) => Boolean(program?.icon || isAnimal(program?.wears));
// `ink` is for one that takes the color of the words beside it (`tint`), and `wears` what the session is (dressedAs in who.js).
export function programMark({ icon = null, tint = false, wears = null }, size, ink) {
  if (isAnimal(wears) && drawnAt(size) === SMALL) return smallAnimal(wears, size);
  const { art, color = tint ? ink : null } = OWN[icon] ?? {},
    file = art && SIZES.includes(drawnAt(size)) ? `mods/tc-docs/${art}-${drawnAt(size)}.svg` : (PLAIN[icon] ?? icon),
    mark = (color ? svg(file).text_color(color) : image(file)).size(size).flex_none();
  return art && wears === HQ_WEARS && drawnAt(size) === SMALL
    ? div()
        .relative()
        .size(size)
        .flex_none()
        .child(mark)
        .child(image(`mods/tc-docs/${art}-wears-${HQ_WEARS}-${SMALL}.svg`).absolute().top(0).left(0).size(size))
    : mark;
}
