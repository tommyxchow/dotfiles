// The dot on a part that changed because you asked. Resting on it says what, and a press opens the change to read: its before and after,
// or else its entry in Activity. The sidebar reads the asks and shares which parts have one (changed-parts.js), so every panel shows
// the same. A press takes the dot off everywhere, and so does time.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { shared } from "herdr";
import { setShared } from "./one-read.js";
import { changesIn } from "./changed-parts.js";
import { openActivity, openPicture } from "./docs-open.js";
import { tipOn } from "./tip.js";

export const CHANGED = "tc.changed",
  SEEN = "tc.changed.seen";
const KEPT = 40,
  HIT = 24;
// The dot on what's new, wherever one is.
export const NEW = 8;
export const unreadDot = (t) => div().size(NEW).flex_none().rounded_full().bg(t.unread);

const seen = () => shared(SEEN) ?? [];
export const changesNow = ({ asks, entries }) => changesIn(asks, seen(), entries);
const changeOn = (part) => {
  const one = shared(CHANGED)?.[part];
  return one && !seen().includes(one.key) ? one : null;
};
// Which it is, for a part that's drawn again only when something it says changes.
export const changeKey = (part) => changeOn(part)?.key ?? "";

// The dot after a heading's words, or null. It's small, so what the pointer has to reach is a row's height around it, in room the
// heading has anyway. `still` is its look alone, for a heading's copy.
export function changedDot(t, part, still = false) {
  const one = changeOn(part);
  if (!one) return null;
  const look = unreadDot(t);
  if (still) return look;
  const id = `changed-${part}`;
  return h_flex()
    .id(id)
    .size(HIT)
    .mx((NEW - HIT) / 2)
    .flex_none()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .accessibility_label(`Changed: ${one.title}`)
    .map(tipOn(t, id, one.title))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      const now = changeOn(part) ?? one; // Its entry can come after a row that isn't drawn again for it.
      setShared(SEEN, [...seen(), now.key].slice(-KEPT));
      if (now.picture) openPicture(now.picture);
      else openActivity(now.entry);
    })
    .child(look);
}

// The switch for showing what changed in a doc, under its title: a square in the color of what's tinted, filled while it is.
export const switchTip = (shows) => (shows ? "Hide what changed" : "Show what changed");
export const switchMark = (t, shows) =>
  div()
    .size(10)
    .rounded(3)
    .flex_none()
    .border_1()
    .border_color(t.unread)
    .when(shows, (e) => e.bg(t.unread));
