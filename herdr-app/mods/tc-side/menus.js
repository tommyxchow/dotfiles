import { svg } from "gpui-kit";

// `name` is a workspace-chrome icon's name, or the path of one of this mod's own svgs.
export function icon(name, size) {
  return svg(name.endsWith(".svg") ? name : `mods/workspace-chrome/${name}.svg`)
    .size(size)
    .flex_none();
}

// The sort button shows the current order's glyph, and its menu lists both with the same glyphs.
export const SORT_GLYPHS = { priority: "mods/tc-side/arrow-down-wide-narrow.svg", grouped: "layers" };
