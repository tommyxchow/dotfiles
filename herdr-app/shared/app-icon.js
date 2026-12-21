// A program's icon as the sidebar's agents list draws it, so one harness has one icon everywhere.
// `program` is what Herdr says of a terminal: a one-color icon takes the text color, and any other
// keeps its own. Null for one with no icon.

import { image, svg } from "gpui-kit";

export function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return (program.tint ? svg(program.icon).text_color(t.foreground) : image(program.icon)).size(size).flex_none();
}
