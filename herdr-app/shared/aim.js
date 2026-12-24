// Whether a pointer that has left a row is on its way to the card the row opened, so the rows it crosses don't take the
// card away: the "safe triangle" of a menu that opens to the side. A hand moves in a slant, not along the row.
// Every number here was picked by replaying made-up hands, 2,000 to a case, and hover-card.test.mjs replays moves
// Herdr reported, which a script made in a private window.

// Which way it's going is read over this much of its path, in px: long enough that a hand's shake and whole pixels don't
// turn it, and short enough that turning back shows within a row.
const STRETCH = 16;
// It's heading for the card while it goes at most this many px aside for each px closer, about 63 degrees off the
// straight line there. Down a list a hand drifts less than that, and to the foot of a tall card it slants up to that.
// How fast it goes tells the two apart no better, so speed counts only as a stop (hover-card.js).
const ASIDE = 2;
// A hand starts off in an arc, so it may be aimed past the card's corner: by a row, and more the farther away it is.
const PAST = 28,
  ARC = 0.3;
// A stop this long, in ms, ends a stroke: what comes after is read on its own. Less than LEAST px of it says nothing yet.
const STOP = 100,
  LEAST = 4;

export class Aim {
  constructor() {
    this.clear();
  }
  clear() {
    this.path = [];
    this.was = false;
  }

  // Each place the pointer is, in window px, and when. Says whether that's a move.
  to({ x, y }, now) {
    const { path } = this,
      last = path.at(-1);
    if (last && last.x === x && last.y === y) return false;
    if (last && now - last.now > STOP) path.splice(0, path.length - 1);
    path.push({ x, y, now });
    // Only what the last stretch needs is kept.
    while (path.length > 2 && far(path[1], path.at(-1)) >= STRETCH) path.shift();
    return true;
  }

  // Whether it's heading for `box`, whichever side of the pointer that is on. One that isn't moving, like one over a list
  // that scrolls, isn't.
  heads(box, now) {
    const at = this.path.at(-1),
      from = this.path[0];
    if (!box || !at || now - at.now > STOP) return false;
    if (far(at, from) >= LEAST) this.was = toward(from, at, box);
    return this.was;
  }
}

function toward(from, at, box) {
  const near = { x: clamp(at.x, box.x, box.x + box.width) - at.x, y: clamp(at.y, box.y, box.y + box.height) - at.y },
    away = Math.hypot(near.x, near.y);
  if (away === 0) return true;
  const went = { x: at.x - from.x, y: at.y - from.y },
    closer = (went.x * near.x + went.y * near.y) / away,
    aside = Math.abs(went.x * near.y - went.y * near.x) / away;
  return closer > 0 && aside <= closer * ASIDE && meets(at, went, box, PAST + ARC * away);
}
const clamp = (n, least, most) => Math.max(least, Math.min(most, n));
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Whether a line from `at` the way it `went` comes to `box`, grown by `past` on each side.
function meets(at, went, box, past) {
  let first = 0,
    last = Infinity;
  for (const [side, size] of [
    ["x", "width"],
    ["y", "height"],
  ]) {
    const low = box[side] - past - at[side],
      high = box[side] + box[size] + past - at[side];
    if (went[side] === 0) {
      if (low > 0 || high < 0) return false;
      continue;
    }
    const a = low / went[side],
      b = high / went[side];
    first = Math.max(first, Math.min(a, b));
    last = Math.min(last, Math.max(a, b));
  }
  return first <= last;
}
