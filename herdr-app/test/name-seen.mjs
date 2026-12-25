// What a tab's name shows of itself (shared/tab-name.js). One that fades is drawn as its whole line several times over, each showing a part,
// and the first of the unseen copies that place those parts is all that shows.
import { findAll, style, text } from "./fake-host.mjs";

const unseen = (el) => findAll(el, (node) => style(node, "invisible") !== undefined);
export const nameSeen = (el) => {
  const [shown] = unseen(el);
  return (shown ? text(shown) : text(el)).replaceAll("\u00a0", " ");
};
// The lines a name is drawn as, and how strong each shows. One line where nothing fades.
export const linesOf = (el) => {
  const parts = findAll(el, (node) => style(node, "opacity") !== undefined);
  if (!parts.length) return [{ line: text(el), opacity: 1 }];
  return parts.map((node) => ({
    line: text(findAll(node, (n) => style(n, "left_0") !== undefined).at(-1)),
    opacity: style(node, "opacity"),
  }));
};
