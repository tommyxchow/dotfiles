// How some words come out where they're drawn: their weight, size and color, each set on them or on what they're in.
import { kids, style, text } from "./fake-host.mjs";

const WEIGHTS = ["font_normal", "font_medium", "font_semibold", "font_bold"];
// Of the first place in `node` that has just these words, or null.
export function lookOfWords(node, words, from = { weight: "font_normal", size: null, color: null }) {
  if (node == null || typeof node !== "object") return null;
  const own = node.calls?.findLast(([name]) => WEIGHTS.includes(name))?.[0],
    look = {
      weight: own ?? from.weight,
      size: style(node, "text_size") ?? from.size,
      color: style(node, "text_color") ?? from.color,
    };
  for (const child of kids(node)) {
    const found = lookOfWords(child, words, look);
    if (found) return found;
  }
  return text(node) === words ? look : null;
}
