// What a small edit in Files works out from words alone, kept apart from main.js so Node can test it (edit.test.mjs): how they're
// saved, how a stray key is put back, and what to do when the file changed underneath.

// Words as the file has its line endings. The editor starts a line with \n whatever the file has, and a paste on Windows brings \r\n,
// so either would leave one file with both. A file that already mixes them keeps each line as it is.
export function asSaved(text, base) {
  const crlf = base.includes("\r\n");
  if (!crlf) return text.replaceAll("\r\n", "\n");
  return /(^|[^\r])\n/.test(base) ? text : text.replace(/\r?\n/g, "\r\n");
}

// The longest stretch that `same` holds for, by halves, since a file can be a million letters and this runs as you type.
function most(least, same) {
  let from = 0,
    to = least;
  while (from < to) {
    const mid = (from + to + 1) >> 1;
    if (same(mid)) from = mid;
    else to = mid - 1;
  }
  return from;
}
const isHalf = (text, at, low) => {
  const code = text.charCodeAt(at);
  return low ? code >= 0xdc00 && code <= 0xdfff : code >= 0xd800 && code <= 0xdbff;
};
// The one stretch of `now` to replace, and with what, for it to be `next`. Only that is replaced, so the code stays where it's scrolled, and
// Ctrl+Z takes it back in one step.
export function stretch(now, next) {
  const least = Math.min(now.length, next.length);
  let top = most(least, (n) => now.startsWith(next.slice(0, n)));
  if (top && isHalf(now, top - 1, false)) top--; // Never between the two halves of an emoji.
  let foot = most(least - top, (n) => now.endsWith(next.slice(next.length - n)));
  if (foot && isHalf(now, now.length - foot, true)) foot--;
  return { start: top, end: now.length - foot, words: next.slice(top, next.length - foot) };
}

// Where the change from one to the other ends in the other, whichever line endings each has.
export function lastChanged(base, text) {
  const { start, words } = stretch(plain(base), plain(text));
  let at = start + words.length;
  for (let i = text.indexOf("\r\n"); i >= 0 && i < at; i = text.indexOf("\r\n", i + 2)) at++;
  return at;
}
const plain = (text) => text.replaceAll("\r\n", "\n");

// What Tab puts in, as the file already does it: a tab, or this many spaces.
export function indentOf(text) {
  const steps = new Map();
  let tabs = 0,
    spaces = 0,
    was = 0;
  for (const line of text.slice(0, 60_000).split("\n")) {
    if (!line.trim()) continue;
    if (line.startsWith("\t")) {
      tabs++;
      continue;
    }
    const deep = /^ */.exec(line)[0].length;
    if (deep) spaces++;
    // One space more is a comment's star, and more than eight lines up with something.
    if (deep - was > 1 && deep - was <= 8) steps.set(deep - was, (steps.get(deep - was) ?? 0) + 1);
    was = deep;
  }
  const [size = 2] = [...steps].sort((a, b) => b[1] - a[1])[0] ?? [];
  return tabs > spaces ? { size: 4, hard: true } : { size, hard: false };
}

// Whether `clip` was put into `was` somewhere to make `words`, over a selection or not. The one stretch that changed doesn't say so by itself: a
// paste that starts or ends with the letters beside it makes that shorter, or moves it. One letter more is a key.
export function isPasted(was, words, clip) {
  if (!clip) return false;
  const [from, to, put] = [was, words, clip].map(plain),
    { start, words: typed } = stretch(from, to);
  if (typed.length < 2 || to.length - put.length > from.length) return false;
  const foot = most(Math.min(from.length, to.length), (n) => from.endsWith(to.slice(to.length - n)));
  for (let at = Math.max(0, to.length - put.length - foot); at <= start; at++) if (to.startsWith(put, at)) return true;
  return false;
}

// ---- when the file changed underneath

const linesOf = (text) => text.split("\n");
// Past this many lines apart the two are shown as one long difference, since telling them apart takes this squared.
const APART = 400;
// Where two texts differ, by lines, as [{ from, to, lines }]: `lines` stand in `after` where `from` up to `to` do in `before`.
export function places(before, after) {
  const a = linesOf(before),
    b = linesOf(after);
  let top = 0,
    foot = 0;
  const least = Math.min(a.length, b.length);
  while (top < least && a[top] === b[top]) top++;
  while (foot < least - top && a.at(-1 - foot) === b.at(-1 - foot)) foot++;
  const n = a.length - top - foot,
    m = b.length - top - foot,
    whole = [{ from: top, to: top + n, lines: b.slice(top, top + m) }];
  if (!n && !m) return [];
  if (!n || !m) return whole;
  // Myers' shortest edit: how far each diagonal reaches after `d` lines taken out or put in.
  const reach = new Map([[1, 0]]),
    trail = [];
  let steps = -1;
  for (let d = 0; steps < 0; d++) {
    if (d > APART) return whole;
    trail.push(new Map(reach));
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && reach.get(k - 1) < reach.get(k + 1));
      let x = down ? reach.get(k + 1) : reach.get(k - 1) + 1,
        y = x - k;
      while (x < n && y < m && a[top + x] === b[top + y]) {
        x++;
        y++;
      }
      reach.set(k, x);
      if (x >= n && y >= m) {
        steps = d;
        break;
      }
    }
  }
  // Back from the end, each line taken out or put in, and those that touch are one place.
  const out = [];
  let x = n,
    y = m;
  for (let d = steps; d > 0; d--) {
    const was = trail[d],
      k = x - y,
      down = k === -d || (k !== d && was.get(k - 1) < was.get(k + 1)),
      fromX = was.get(down ? k + 1 : k - 1),
      fromY = fromX - (down ? k + 1 : k - 1),
      [atX, atY] = down ? [fromX, fromY + 1] : [fromX + 1, fromY];
    const last = out[0];
    if (last && last.x === atX && last.y === atY) Object.assign(last, { x: fromX, y: fromY });
    else out.unshift({ x: fromX, y: fromY, toX: atX, toY: atY });
    x = fromX;
    y = fromY;
  }
  return out.map((one) => ({ from: top + one.x, to: top + one.toX, lines: b.slice(top + one.y, top + one.toY) }));
}

const isMixed = (text) => text.includes("\r\n") && /(^|[^\r])\n/.test(text);
// Both changes in one text, or null where they're in the same lines or touch, since only a person can say which holds there.
export function bothIn(base, mine, theirs) {
  // Somebody changed its line endings too, which would make every line another one.
  if (base.includes("\r\n") !== theirs.includes("\r\n")) {
    if ([base, mine, theirs].some(isMixed)) return null;
    const both = bothIn(plain(base), plain(mine), plain(theirs));
    return both === null ? null : asSaved(both, theirs);
  }
  const own = places(base, mine),
    other = places(base, theirs),
    isSame = (a, b) => a.from === b.from && a.to === b.to && a.lines.join("\n") === b.lines.join("\n");
  const added = own.filter((a) => !other.some((b) => isSame(a, b)));
  if (added.some((a) => other.some((b) => a.from <= b.to && b.from <= a.to))) return null;
  const lines = linesOf(base);
  for (const { from, to, lines: put } of [...added, ...other].sort((a, b) => b.from - a.from))
    lines.splice(from, to - from, ...put);
  return lines.join("\n");
}

// What to show of the two: each place they differ, with both versions of it and the line each starts on.
export function versus(theirs, mine) {
  if (theirs.includes("\r\n") !== mine.includes("\r\n") && plain(theirs) !== plain(mine))
    return versus(plain(theirs), plain(mine));
  const was = linesOf(theirs),
    bare = (lines) => lines.map((line) => line.replace(/\r$/, ""));
  let more = 0; // How many lines yours has had over the one on disk so far.
  return places(theirs, mine).map(({ from, to, lines }) => {
    const place = {
      disk: { line: from + 1, lines: bare(was.slice(from, to)) },
      yours: { line: from + 1 + more, lines: bare(lines) },
    };
    more += lines.length - (to - from);
    return place;
  });
}

// The words of one line that differ from the other version of it, as [from, to], or null where the whole line does.
export function differs(line, other) {
  if (other === undefined) return null;
  const { start, end } = stretch(line, other);
  return start || end < line.length ? [start, end] : null;
}

// The colored pieces of a long line by word, each with the spaces after it, so it breaks between words and never inside one.
export function byWord(pieces) {
  const words = [];
  let open = false;
  for (const piece of pieces)
    for (const text of piece.text.match(/[^ ]* +|[^ ]+/g) ?? []) {
      if (open) words.at(-1).push({ ...piece, text });
      else words.push([{ ...piece, text }]);
      open = !text.endsWith(" ");
    }
  return words;
}
