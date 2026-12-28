// A list you'd scrolled stays where it was through an update. Each new copy of a panel starts with a scroll of its own, at the top, so
// Home, the Inbox and every other list jumped up as an update went in (2026-12-25).
//
// Herdr moves a list only in the frame after it's asked, so asking alone shows its top for a frame. The first draw is therefore shifted
// up by as much, at rest at the top. Herdr says how large a box is right after the frame it first came in, and that has the list drawn once
// more before the next one, which is where the scroll lands: the shift goes as the scroll comes, and nothing on screen moves. A draw that
// Herdr cut off never says it, so the next one is the first again.

import { div } from "gpui-kit";
import { checking } from "herdr";

const LANDS_MS = 1000; // Past this it's where it is, however it got there.
const waiting = new WeakMap(); // A scroll on its way -> { top, tall, shift, sent, shownAt, lands, free }.

// In `init`, where the last copy's `was` can still be asked: Herdr lets go of it before the first draw. Until `scroll` is there it says that
// it is, so what a list draws near its place, and the headings that stand at its edges, are right from the first draw on.
export function staysDown(scroll, was) {
  const place = scroll && was && standsAt(was);
  if (place) staysAt(scroll, ...place);
}
// Where one is, as `staysAt` takes it, or null for one that Herdr let go of already.
export function standsAt(scroll) {
  try {
    return [scroll.offset(), scroll.viewport_size(), scroll.content_size()];
  } catch {
    return null;
  }
}
// The same for a place that was noted: `place` as `offset()` says it, in a `room` as `viewport_size()` does.
export function staysAt(scroll, place, room, all) {
  if (checking() || !(room.height >= 1) || Math.abs(place.y - scroll.offset().y) < 1) return;
  // A previous draw can still move this scroll, even if the latest change cancels that move.
  const pending = waiting.get(scroll),
    sent = pending?.sent ?? new Set();
  goesFree(scroll);
  let from = scroll.offset().y;
  if (!sent.size && Math.abs(place.y - from) < 1) return;
  const its = { offset: scroll.offset, content_size: scroll.content_size, viewport_size: scroll.viewport_size },
    now = {
      top: place.y,
      tall: room.height,
      shift: from - place.y,
      // After the size report Herdr scrolls to item zero in this very draw. Move that item without
      // asking again: by the time a second request ran, item zero would be the page itself.
      shownAt: Math.abs(from - place.y) < 1 ? Date.now() : (pending?.shownAt ?? Infinity),
      sent,
    },
    asks = (name) => its[name].call(scroll);
  now.lands = () => {
    const y = asks("offset").y;
    if (Date.now() - now.shownAt < LANDS_MS) {
      if (Math.abs(y - from) < 1) return false;
      // Only a stop we asked for can be an intermediate one. Any other move is the reader's.
      const earlier = [...sent].find((top) => Math.abs(y - top) < 1);
      if (Math.abs(y - now.top) >= 1 && earlier !== undefined) {
        sent.delete(earlier);
        from = y;
        now.shift = y - now.top;
        now.shownAt = Infinity;
        return false;
      }
    }
    now.free();
    return true;
  };
  now.free = () => {
    Object.assign(scroll, its);
    waiting.delete(scroll);
  };
  waiting.set(scroll, now);
  scroll.offset = () => (now.lands() ? asks("offset") : place);
  // Herdr counts the shift in too, and the bar was as short as in a list that much longer.
  scroll.content_size = () => (now.lands() ? asks("content_size") : all);
  scroll.viewport_size = () => (now.lands() || asks("viewport_size").height ? asks("viewport_size") : room);
}

// For one whose list turns out to be another by now, or that's asked to go somewhere else.
export const goesFree = (scroll) => waiting.get(scroll)?.free();
export const isOnItsWay = (scroll) => waiting.has(scroll);

// The first children of the list `scroll` is for, in a column with no gap. None once it's there. `anchor` is what the list has when it's
// asked to go somewhere, which counts instead.
export function down(scroll, anchor = null) {
  if (anchor) {
    goesFree(scroll);
    return [anchor];
  }
  const now = waiting.get(scroll);
  if (!now || now.lands()) return [];
  const first = now.shownAt === Infinity;
  now.sent.add(now.top);
  if (first) scroll.scroll_to_item(0);
  return [
    div()
      // By another name in the second draw, so Herdr says its size once more, for the draw after that, which has none of this. It would hold
      // a list that's shorter by now open.
      .id(first ? "stays-down" : "stays-down-lands")
      .absolute()
      .left(0)
      .w(1)
      .top(now.top)
      .h(now.tall)
      .on_size_change((_size, cx) => {
        if (first) now.shownAt = Date.now();
        cx.notify();
      }),
    div()
      .w_full()
      .h(0)
      .flex_none()
      .mt(first ? now.shift : 0),
  ];
}
