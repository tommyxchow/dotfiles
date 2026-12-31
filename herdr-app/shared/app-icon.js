// An agent's animal, or a program's icon, as the sidebar's agents list draws it, so each has one picture everywhere.
// `program` is what Herdr says of a terminal: a one-color icon takes the text color, `ink` for one beside a dimmer
// name, and any other keeps its own. Null for one with neither.

import { div } from "gpui-kit";
import { ICON, FADE } from "./look.js";
import { hasMark, programMark } from "./program-mark.js";
import { tipOn } from "./tip.js";

export function appIcon(program, size, t, ink = t.foreground) {
  return hasMark(program) ? programMark(program, size, ink) : null;
}

// The same beside a session's name, whose `id` it is named after, with the harness's name on hover. It's faded once the
// session has closed, so it doesn't read as still running. A list, empty for a session whose harness isn't known. `within`
// is the row it's in, as in tip.js.
export function harnessIcon(t, id, app, runs, within) {
  const icon = appIcon(app, ICON, t);
  return icon
    ? [
        div()
          .id(`app-${id}`)
          .flex_none()
          .map(tipOn(t, `app-${id}`, runs ? app.name : `${app.name}, closed`, { within }))
          .opacity(runs ? 1 : FADE.rests)
          .child(icon),
      ]
    : [];
}
