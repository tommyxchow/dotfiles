import { svg } from "gpui-kit";

// `name` is the name of an icon in tc-docs, or a path.
export function icon(name, size) {
  return svg(name.endsWith(".svg") ? name : `mods/tc-docs/${name}.svg`)
    .size(size)
    .flex_none();
}

// The sort button shows the current order's glyph, and its menu lists both with the same glyphs.
export const SORT_GLYPHS = { priority: "mods/tc-side/arrow-down-wide-narrow.svg", grouped: "layers" };
