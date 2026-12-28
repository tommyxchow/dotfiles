// Where an enlarged image sits: `view` is { scale, x, y }, its top left corner in a pane of
// `room` size. A pane with no view of its own shows the image fitted.

export const MARGIN = 24; // Around a fitted image, and past the edge of one dragged to its end.
// Single pixels can be told apart at 32 on a 4K screen at 100%. At 16 they still run together,
// and at 64 one letter fills the view with blur.
export const MOST = 32;

export function fitted(size, room) {
  const scale = Math.max(
    0.01,
    Math.min(room.fitLimit ?? 1, (room.width - 2 * MARGIN) / size.width, (room.height - 2 * MARGIN) / size.height),
  );
  return placed({ scale, x: 0, y: 0 }, size, room);
}

// An image smaller than the pane stays in its middle, on whole pixels, and a larger one can't be dragged away. Its end
// goes `room.spare` further up than the pane's, for one with something over it there.
export function placed({ scale, x, y }, size, room) {
  const along = (at, long, has, spare = 0) =>
    long + 2 * MARGIN <= has + 0.01
      ? Math.round((has - long) / 2)
      : Math.min(MARGIN, Math.max(has - long - MARGIN - spare, at));
  return {
    scale,
    x: along(x, size.width * scale, room.width),
    y: along(y, size.height * scale, room.height, room.spare),
  };
}

// What's under `point` stays under it. A comparison that fits above 100% can still show at actual size.
export function scaledTo(view, scale, point, size, room) {
  const to = Math.min(MOST, Math.max(Math.min(1, fitted(size, room).scale), scale)),
    by = to / view.scale;
  return placed({ scale: to, x: point.x - (point.x - view.x) * by, y: point.y - (point.y - view.y) * by }, size, room);
}

export const panned = (view, dx, dy, size, room) => placed({ ...view, x: view.x + dx, y: view.y + dy }, size, room);

// Its real size, or double for one that already shows at it.
export const closer = (fit) => (fit.scale < 0.95 ? 1 : 2);

export const over = (view, size, { x, y }) =>
  x >= view.x && y >= view.y && x <= view.x + size.width * view.scale && y <= view.y + size.height * view.scale;

// Part of the way from one view to another. The same part of each number keeps the point
// under the pointer still all along the way.
const CALM = 45;
export function toward(view, goal, ms) {
  const part = 1 - Math.exp(-ms / CALM),
    step = (from, to) => from + (to - from) * part;
  const next = { scale: step(view.scale, goal.scale), x: step(view.x, goal.x), y: step(view.y, goal.y) };
  const near =
    Math.abs(next.x - goal.x) < 0.5 && Math.abs(next.y - goal.y) < 0.5 && Math.abs(next.scale / goal.scale - 1) < 0.001;
  return near ? goal : next;
}
