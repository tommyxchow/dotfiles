// A program's own icon, the one way we draw it. Herdr draws a picture in colors (`image`) with its half-covered edges mixed toward
// black, which is a gray line around it, while a drawing in one color (`svg`) keeps clean ones. So an icon that has only one is
// drawn that way, in its own. Claude's and OpenCode's are also our own drawings, one for each size, since the shipped ones have
// their edges between two pixels there on a screen at 100%. A new size needs a new drawing, on a grid as big as it.
// The sidebar's usage ring has the one at 12, in gray.

import { image, svg } from "gpui-kit";
import { smallAnimal } from "./animals.js";
import { isDrawn } from "./agent-animals.js";
import { inkFirst } from "./ink.js";
import { ICON } from "./look.js";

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

// The size of an icon beside words, where a session's is its animal and HQ's its dragon (animals.js), whatever program it runs.
const SMALL = 14,
  // At twice that and the like each of its pixels is a whole number of the screen's, so there it's the same drawing.
  drawnAt = (size) => (size % SMALL ? size : SMALL);

// Whether there's anything to draw for it: a program Herdr has no icon for has an animal all the same.
export const hasMark = (program) => Boolean(program?.icon || isDrawn(program?.animal));
// `ink` is for one that takes the color of the words beside it (`tint`), and `animal` what the session is (withAnimal in who.js).
const fileOf = (icon, size) => {
  const { art } = OWN[icon] ?? {};
  return art && SIZES.includes(drawnAt(size)) ? `mods/tc-docs/${art}-${drawnAt(size)}.svg` : (PLAIN[icon] ?? icon);
};
// Puts that picture's ink on the line its box starts at (ink.js), for one that's first in a row.
export const markFirst = ({ icon = null, animal = null }) =>
  inkFirst(isDrawn(animal) ? `animal-${animal}-14.svg` : (fileOf(icon, ICON) ?? ""));
export function programMark({ icon = null, tint = false, animal = null }, size, ink) {
  if (isDrawn(animal) && drawnAt(size) === SMALL) return smallAnimal(animal, size);
  const { color = tint ? ink : null } = OWN[icon] ?? {},
    file = fileOf(icon, size);
  return (color ? svg(file).text_color(color) : image(file)).size(size).flex_none();
}
