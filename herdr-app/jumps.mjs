#!/usr/bin/env node
// Finds what jumps in a film of the window, so Tommy isn't the one who notices: win.mjs films a press with its `film` step and prints this.
//
//   node herdr-app/jumps.mjs <file.mp4>
//
// It says three things. What was in one place and is somewhere else in the very next picture, with nothing in between: a jump. What went one way
// and then back within a third of a second: there and back. And what changed for a moment and was as before right after: a flash. What moves over
// several pictures is motion, and says nothing. A scroll jumps by itself, so film no wheel unless that's what you ask about.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";

// The spot that's followed is this large, about four letters of a line, and has to have something drawn in it.
const WIDE = 32,
  TALL = 12,
  DRAWN = 24,
  EDGE = 40;
// One that moves by less looks still, and this many spots have to move together, or it's one letter that looks like another.
const LEAST = 2,
  TOGETHER = 4;
// How far apart two boxes are at most for what's in them to be the same, a step later.
const BESIDE = 8;
// How long before and after another step of the same trip can be. A busy PC holds a picture for up to about 100ms.
const TRIP_MS = 130,
  BACK_MS = 330,
  FLASH_MS = 150;
// How much of the picture has to flash, in spots.
const FLASHES = 12;
// How much larger a move has to be for a small one within it to be a mistake.
const MISTAKEN = 4;
// A step this many times any other of its trip, and at least this far, is a jump with a slide after it.
const OUTDOES = 3,
  FAR = 12;

// Starts a film of a window and gives back when it began and how to end it.
// With `gray` it's only for a computer to look at, which takes a third of the work. With `clock` its times are the clock's, so a press can be found in it.
export async function record({ handle, part = null, file, gray = false, clock = gray }) {
  const crop = part ? `,crop=${part[2]}:${part[3]}:${part[0]}:${part[1]}` : "",
    from = Date.now(),
    timed = clock ? `,setpts='(RTCTIME/1000000-${from / 1000})/TB'` : "",
    film = spawn(
      "ffmpeg",
      [
        ..."-hide_banner -loglevel error -y -f lavfi -i".split(" "),
        `gfxcapture=hwnd=${handle}:max_framerate=60:capture_cursor=0${timed},hwdownload,format=bgra${crop}${gray ? ",format=gray" : ""}${clock ? ",fps=60:start_time=0" : ""}`,
        ...`-fps_mode cfr -r 60 -c:v ${gray ? "libx264" : "libx264rgb"} -preset ultrafast -qp 0 -progress pipe:1 -stats_period 0.05`.split(
          " ",
        ),
        file,
      ],
      { stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
    );
  let said = "";
  film.stderr.on("data", (words) => (said += words));
  const ended = new Promise((done) => film.once("close", done));
  const began = await new Promise((done, fail) => {
    film.once("error", () => fail(new Error("a film takes ffmpeg, which isn't here")));
    film.once("close", () => fail(new Error(`the film ended by itself: ${said.trim().split("\n")[0]}`)));
    let words = "";
    film.stdout.on("data", (more) => {
      words += more;
      const frames = Number(/frame=\s*([1-9]\d*)/.exec(words)?.[1]);
      if (frames) done(Date.now() - (frames / 60) * 1000);
    });
  });
  return {
    began: clock ? from : began,
    async stop() {
      film.stdin.end("q");
      await ended;
    },
  };
}

// The pictures of a film in gray, each given to `look` with its time in ms.
export async function pictures(file, look) {
  const film = spawn(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      file,
      "-f",
      "image2pipe",
      "-c:v",
      "pgm",
      "-fps_mode",
      "passthrough",
      "-",
    ],
    { stdio: ["ignore", "pipe", "inherit"], windowsHide: true },
  );
  let held = Buffer.alloc(0),
    parts = [],
    has = 0,
    wants = 0,
    nth = 0;
  for await (const part of film.stdout) {
    parts.push(part);
    has += part.length;
    if (has < wants) continue;
    held = Buffer.concat(parts);
    for (;;) {
      const head = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(held.subarray(0, 40).toString("latin1"));
      if (!head) break;
      const [width, height] = [Number(head[1]), Number(head[2])],
        size = head[0].length + width * height;
      wants = size;
      if (held.length < size) break;
      look({ width, height, data: held.subarray(head[0].length, size), at: (nth++ * 1000) / 60 });
      held = held.subarray(size);
    }
    parts = [held];
    has = held.length;
  }
}

// Which spots of `a` are elsewhere in `b`, by how far: only what's there once in both, or one line of a list would pass for the next.
export function movesOf(a, b, least = LEAST) {
  const { width, height } = a,
    P = 16777619,
    found = [];
  const changed = (x, y) => {
    for (let r = y; r < y + TALL; r++) {
      const at = r * width + x;
      if (a.data.compare(b.data, at, at + WIDE, at, at + WIDE)) return true;
    }
    return false;
  };
  // Something from left to right, since a line across the page is like any other one and says nothing of where it went. What's around it does.
  const drawn = (x, y) => {
    for (let r = y; r < y + TALL; r++) {
      let low = 255,
        high = 0;
      for (let c = x; c < x + WIDE; c++) {
        const v = a.data[r * width + c];
        if (v < low) low = v;
        if (v > high) high = v;
      }
      if (high - low >= DRAWN) return true;
    }
    return false;
  };
  const spots = [];
  for (let y = 0; y + TALL <= height; y += TALL / 2)
    for (let x = 0; x + WIDE <= width; x += WIDE) if (changed(x, y) && drawn(x, y)) spots.push([x, y]);
  if (!spots.length) return [];

  // Up and down: every spot of one column of the picture, by what's in it.
  const byLine = ({ data }, x, y0, y1) => {
    const lines = new Int32Array(y1 - y0);
    for (let y = y0; y < y1; y++) {
      let h = 7;
      for (let at = y * width + x, end = at + WIDE; at < end; at++) h = Math.imul(h, P) ^ data[at];
      lines[y - y0] = h;
    }
    return lines;
  };
  const windows = (lines, n) => {
    const out = new Int32Array(Math.max(0, lines.length - n + 1));
    let top = 1,
      h = 0;
    for (let i = 0; i < n - 1; i++) top = Math.imul(top, 31);
    for (let i = 0; i < lines.length; i++) {
      if (i >= n) h = (h - Math.imul(lines[i - n], top)) | 0;
      h = (Math.imul(h, 31) + lines[i]) | 0;
      if (i >= n - 1) out[i - n + 1] = h;
    }
    return out;
  };
  const once = (windows) => {
    const at = new Map();
    windows.forEach((h, i) => at.set(h, at.has(h) ? -1 : i));
    return at;
  };
  // What's found stays found, so the second look, at the edges alone, is only for what a glow behind it kept from being the same.
  const has = new Set();
  const seek = (was0, now0, group, linesOf, put) => {
    const left = spots.filter((spot) => !has.has(spot));
    for (const [line, those] of Map.groupBy(left, group)) {
      const n = put === "y" ? TALL : WIDE,
        was = windows(linesOf(was0, line), n),
        now = windows(linesOf(now0, line), n),
        onceWas = once(was),
        onceNow = once(now);
      for (const spot of those) {
        const [x, y] = spot,
          at = put === "y" ? y : x,
          h = was[at],
          to = onceNow.get(h);
        if (to === undefined || to < 0 || to === at || onceWas.get(h) !== at) continue;
        has.add(spot);
        found.push({ x, y, dx: put === "x" ? to - at : 0, dy: put === "y" ? to - at : 0 });
      }
    }
  };
  const across = ({ data }, y) => {
    const columns = new Int32Array(width).fill(7);
    for (let r = y; r < y + TALL; r++)
      for (let x = 0; x < width; x++) columns[x] = Math.imul(columns[x], P) ^ data[r * width + x];
    return columns;
  };
  for (const [was, now] of [
    [a, b],
    [edgesOf(a), edgesOf(b)],
  ]) {
    seek(
      was,
      now,
      ([x]) => x,
      (one, x) => byLine(one, x, 0, height),
      "y",
    );
    seek(was, now, ([, y]) => y, across, "x");
  }
  return [...Map.groupBy(found, ({ dx, dy }) => `${dx},${dy}`).values()]
    .filter((group) => group.length >= TOGETHER && Math.abs(group[0].dx + group[0].dy) >= least)
    .map((group) => ({ dx: group[0].dx, dy: group[0].dy, spots: group.length, box: around(group) }));
}
// Only where it gets a lot lighter or darker from one pixel to the next, so a ground that slowly changes color is no change.
function edgesOf({ width, height, data }) {
  const edges = Buffer.alloc(data.length);
  for (let at = 1; at < data.length; at++) {
    const far = data[at] - data[at - 1];
    edges[at] = far > EDGE ? 1 : far < -EDGE ? 2 : 0;
  }
  return { width, height, data: edges };
}
const around = (spots) => {
  const x = Math.min(...spots.map((one) => one.x)),
    y = Math.min(...spots.map((one) => one.y));
  return [x, y, Math.max(...spots.map((one) => one.x)) + WIDE - x, Math.max(...spots.map((one) => one.y)) + TALL - y];
};
const meets = ([ax, ay, aw, ah], [bx, by, bw, bh], slack = 60) =>
  ax < bx + bw + slack && bx < ax + aw + slack && ay < by + bh + slack && by < ay + ah + slack;

// Where `b` differs from both of its neighbors, which are the same there.
export function flashIn(a, b, c) {
  const { width, height } = a,
    spots = [];
  for (let y = 0; y + TALL <= height; y += TALL)
    for (let x = 0; x + WIDE <= width; x += WIDE) {
      let far = 0,
        same = true;
      for (let r = y; r < y + TALL && same; r += 2)
        for (let at = r * width + x, end = at + WIDE; at < end; at += 2) {
          if (Math.abs(a.data[at] - c.data[at]) > 3) {
            same = false;
            break;
          }
          far = Math.max(far, Math.abs(a.data[at] - b.data[at]));
        }
      if (same && far >= DRAWN) spots.push({ x, y });
    }
  return spots.length >= FLASHES ? { spots: spots.length, box: around(spots) } : null;
}

// What of all the steps, each { at, dx, dy, spots, box }, is no motion: one with no other of its trip near it or that
// outdoes them all, or one that goes back.
export function judge(steps) {
  const out = [];
  const sign = ({ dx, dy }) => [Math.sign(dx), Math.sign(dy)].join(),
    far = ({ dx, dy }) => Math.abs(dx + dy);
  // A few spots that go another way than all around them are an icon that was taken for the next row's.
  const moves = steps.filter(
    (one) =>
      !steps.some(
        (other) =>
          Math.abs(other.at - one.at) <= TRIP_MS &&
          other.spots >= MISTAKEN * one.spots &&
          sign(other) !== sign(one) &&
          meets(one.box, other.box),
      ),
  );
  for (const one of moves) {
    const near = moves.filter((other) => other !== one && other.at !== one.at && meets(one.box, other.box)),
      trip = near.filter((other) => sign(other) === sign(one) && Math.abs(other.at - one.at) <= TRIP_MS),
      along = trip.length > 0 && (far(one) < FAR || trip.some((other) => far(one) < OUTDOES * far(other))),
      back = near.find(
        (other) =>
          other.at > one.at &&
          other.at - one.at <= BACK_MS &&
          sign({ dx: -other.dx, dy: -other.dy }) === sign(one) &&
          Math.min(far(other), far(one)) >= 4,
      );
    if (back) out.push({ ...one, kind: "back" });
    else if (!along) out.push({ ...one, kind: "jump" });
  }
  // One that turns around in small steps has none large enough to be seen above, so those of each way are added up.
  // What's right beside them can be on its way elsewhere, so only what's in the same spot counts.
  for (const one of steps) {
    const sum = (steps) => steps.reduce((sum, step) => sum + far(step), 0),
      near = steps.filter((other) => meets(one.box, other.box, BESIDE)),
      last = near.filter(
        (other) => sign(other) === sign(one) && one.at - other.at >= 0 && one.at - other.at <= BACK_MS,
      ),
      after = near.filter((other) => other.at > one.at && other.at - one.at <= BACK_MS),
      turns = after.length > 0 && after[0].at - one.at <= TRIP_MS && sign(after[0]) !== sign(one),
      back = after.slice(
        0,
        after.findIndex((other) => sign(other) === sign(one)) >>> 0, // All of them when none goes on.
      );
    const goesBack = back.every(({ dx, dy }) => sign({ dx: -dx, dy: -dy }) === sign(one));
    const most = (steps) => Math.max(...steps.map(far));
    if (!turns || !goesBack || Math.min(sum(last), sum(back)) < 4 || Math.min(most(last), most(back)) >= 4) continue;
    if (
      out.some((other) => other.kind === "back" && Math.abs(other.at - one.at) <= BACK_MS && meets(one.box, other.box))
    )
      continue;
    const way = Math.sign(one.dx + one.dy) * sum(last);
    out.push({ ...one, dx: one.dx && way, dy: one.dy && way, kind: "back" });
  }
  return out;
}

export async function jumpsIn(file) {
  const moves = [],
    flashes = [],
    kept = [];
  await pictures(file, (now) => {
    const was = kept.at(-1);
    if (was && was.data.equals(now.data)) return;
    if (was) {
      moves.push(...movesOf(was, now).map((move) => ({ ...move, at: now.at })));
      const [before] = kept;
      if (kept.length === 2 && now.at - was.at <= FLASH_MS) {
        const flash = flashIn(before, was, now);
        if (flash) flashes.push({ ...flash, at: was.at, kind: "flash", lasts: now.at - was.at });
      }
    }
    kept.push({ ...now, data: Buffer.from(now.data) });
    if (kept.length > 2) kept.shift();
  });
  return [...judge(moves), ...still(flashes, moves)].sort((a, b) => a.at - b.at);
}
// What passes over an empty spot is there for one picture too, so a flash counts only where nothing moves.
export const still = (flashes, moves) =>
  flashes.filter(
    (flash) => !moves.some((move) => Math.abs(move.at - flash.at) <= TRIP_MS && meets(flash.box, move.box)),
  );

export function saysOf(jumps, { part = null, marks = [] } = {}) {
  if (!jumps.length) return ["nothing jumps"];
  const [left, top] = part ?? [0, 0];
  return jumps.map(({ kind, at, dx, dy, spots, box: [x, y, w, h], lasts }) => {
    const step = marks.findLast((mark) => mark.at <= at),
      where = `at ${x + left},${y + top},${w},${h}`,
      far = [
        dy && `${Math.abs(dy)}px ${dy > 0 ? "down" : "up"}`,
        dx && `${Math.abs(dx)}px ${dx > 0 ? "right" : "left"}`,
      ]
        .filter(Boolean)
        .join(" and "),
      what =
        kind === "flash"
          ? `flashes for ${Math.round(lasts)}ms`
          : kind === "back"
            ? `goes ${far} and comes back`
            : `jumps ${far}`;
    return `${(at / 1000).toFixed(2)}s: ${what} ${where} (${spots} spots)${step ? `, ${Math.round(at - step.at)}ms after "${step.step}"` : ""}`;
  });
}

// ---- a film of one thing that opens and closes (film.mjs), where the moment of each press is known

// Until what a press moves is at rest, and how late it may start: a window in the back shows a new picture only every 33ms.
const REST_MS = 550,
  LATE_MS = 50 + 17,
  // A spring goes past its place by a pixel or two, once, and settles. More than that is a wobble.
  PAST = 2,
  SWINGS = 2,
  SETTLES_MS = 250,
  STANDS_MS = 130, // A fold waits 80 for what's in it to fade first.
  LIT_WIDE = 90,
  LIT_TALL = 30,
  DIFFERS = 6,
  FEW = 12,
  MANY = 8,
  OFF = 12,
  // A window that shows fewer than one picture in this long, or stops for longer than SLOW_MS, is on a computer too busy to judge it by.
  PACE_MS = 45,
  SLOW_MS = 110;
export const cellsOf = (a, b) => {
  const { width, height } = a,
    cells = new Set();
  for (let y = 0, n = 0; y + TALL <= height; y += TALL)
    for (let x = 0; x + WIDE <= width; x += WIDE, n++)
      for (let r = y; r < y + TALL; r++) {
        const at = r * width + x;
        if (a.data.compare(b.data, at, at + WIDE, at, at + WIDE)) {
          cells.add(n);
          break;
        }
      }
  return cells;
};
const boxOf = (cells, width) => {
  const wide = Math.floor(width / WIDE);
  return around([...cells].map((n) => ({ x: (n % wide) * WIDE, y: Math.floor(n / wide) * TALL })));
};

// Where each thing that moves is over time, put together from its steps: { box, dx or dy, points: [{ at, to }] } from where it started.
export function pathsOf(steps) {
  const paths = [];
  for (const step of [...steps].sort((a, b) => a.at - b.at)) {
    const axis = step.dx ? "x" : "y",
      by = step.dx + step.dy,
      [x, y, w, h] = step.box,
      box = axis === "x" ? [x + by, y, w, h] : [x, y + by, w, h],
      path = paths
        .filter((one) => one.axis === axis && one.points.at(-1).at < step.at && meets(one.box, step.box, BESIDE))
        .sort((a, b) => b.spots - a.spots)[0];
    if (path) {
      path.points.push({ at: step.at, to: path.points.at(-1).to + by });
      Object.assign(path, { box, spots: step.spots });
    } else if (Math.abs(by) >= LEAST)
      paths.push({
        axis,
        box,
        spots: step.spots,
        points: [
          { at: step.at - 17, to: 0 },
          { at: step.at, to: by },
        ],
      });
  }
  return paths;
}
// What of such a path isn't smooth, beside what `judge` sees. `changed` is when anything in the picture did.
export function wobbles({ box, axis, points }, changed) {
  const end = points.at(-1),
    way = Math.sign(end.to),
    far = Math.abs(end.to),
    out = [],
    at = (one) => ({ at: one.at, box, dx: axis === "x" ? end.to : 0, dy: axis === "y" ? end.to : 0 });
  if (far < 4) return out;
  const there = points.find(({ to }) => way * to >= far - 1),
    after = points.slice(points.indexOf(there)),
    over = Math.max(...points.map(({ to }) => way * to)) - far,
    turns = after.filter(
      (one, i) => i > 1 && Math.sign(one.to - after[i - 1].to) !== Math.sign(after[i - 1].to - after[i - 2].to),
    );
  if (over > PAST) out.push({ ...at(there), kind: "past", by: over });
  else if (turns.length > SWINGS) out.push({ ...at(there), kind: "swings", by: turns.length });
  if (end.at - there.at > SETTLES_MS) out.push({ ...at(there), kind: "settles", by: end.at - there.at });
  points.forEach((one, i) => {
    const was = points[i - 1];
    if (i < 2 || one.at - was.at < STANDS_MS || Math.abs(end.to - was.to) < 2) return;
    if (changed.filter((when) => when > was.at && when < one.at).length > 1)
      out.push({ ...at(was), kind: "stands", by: one.at - was.at });
  });
  return out;
}

// `presses` are { at, does } in the film's own ms, where `does` is "opens", "closes" or "turns", for one pressed again halfway. `line` is the
// thing's own in parts/moves.js, and `panel` what of the window it's in, as [from, to] across.
export async function faultsIn(file, { presses, line = {}, panel = null }) {
  const steps = [],
    flashes = [],
    changes = [],
    rests = [], // The picture before each press, and the last.
    kept = [];
  let next = 0,
    width = 0;
  await pictures(file, (now) => {
    ({ width } = now);
    const was = kept.at(-1);
    while (next < presses.length && now.at >= presses[next].at) rests[next++] = was;
    if (was && was.data.equals(now.data)) return;
    if (was) {
      changes.push({ at: now.at, cells: cellsOf(was, now) });
      steps.push(...movesOf(was, now, 1).map((move) => ({ ...move, at: now.at })));
      if (kept.length === 2 && now.at - was.at <= FLASH_MS) {
        const flash = flashIn(kept[0], was, now);
        if (flash) flashes.push({ ...flash, at: was.at, kind: "flash", lasts: now.at - was.at });
      }
    }
    kept.push({ ...now, data: Buffer.from(now.data) });
    if (kept.length > 2) kept.shift();
  });
  rests[presses.length] = kept.at(-1);
  // What also changes while nothing is on its way, like a mark that turns.
  const busy = new Set(),
    windowOf = (i) => [presses[i].at, presses[i + 1]?.at ?? Infinity];
  for (const { at, cells } of changes)
    if (at < presses[0].at || presses.some((_, i) => at > windowOf(i)[0] + REST_MS && at < windowOf(i)[1]))
      for (const cell of cells) busy.add(cell);
  const real = changes.flatMap(({ at, cells }) => {
    const left = [...cells].filter((cell) => !busy.has(cell));
    return left.length ? [{ at, cells: left }] : [];
  });
  const out = [];
  // How evenly the window drew while something was on its way.
  const gaps = presses.flatMap((_, i) => {
      const [from, to] = windowOf(i),
        when = real.map(({ at }) => at).filter((at) => at > from && at < Math.min(to, from + 400));
      return when.slice(1).map((at, i) => at - when[i]);
    }),
    pace = gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.7)] ?? 0,
    slow = pace > PACE_MS || (gaps.at(-1) ?? 0) > SLOW_MS;
  const most = Math.max(0, ...steps.map(({ spots }) => spots));
  presses.forEach(({ at: pressed, does }, i) => {
    const [from, to] = windowOf(i),
      within = ({ at }) => at > from && at < Math.min(to, from + 1000),
      first = real.find(within),
      say = (fault) => out.push({ ...fault, does, press: i, after: Math.round(fault.at - pressed) });
    if (!first) {
      say({ kind: "nothing", at: pressed, box: [0, 0, 0, 0] });
      return;
    }
    if (first.at - pressed > LATE_MS + Math.max(pace, 17) && !line.waits)
      say({ kind: "late", at: first.at, by: first.at - pressed, box: boxOf(first.cells, width) });
    let own = steps.filter(within);
    // A few spots of a large move that seem to go elsewhere are a word taken for the same one in another row.
    own = own.filter(({ spots }) => spots >= MANY && spots * FEW >= most);
    // What was on its way when it was pressed again goes on until the next draw.
    if (does === "turns") own = own.filter(({ at }) => at > pressed + LATE_MS);
    const large = own.filter(({ dx, dy }) => Math.abs(dx + dy) >= LEAST);
    // Two things that go apart in one picture, like the rows over and under what opens, aren't one that comes back.
    const parts = (one) =>
      large.some(
        (other) =>
          other.at === one.at &&
          Math.sign(other.dx + other.dy) !== Math.sign(one.dx + one.dy) &&
          meets(other.box, one.box),
      );
    for (const one of judge(large))
      if (one.kind === "jump" ? !line.atOnce && Math.abs(one.dx + one.dy) >= 4 : one.kind !== "back" || !parts(one))
        say(one);
    for (const one of still(flashes.filter(within), large)) say(one);
    const when = real.filter(within).map(({ at }) => at);
    for (const path of pathsOf(own)) for (const one of wobbles(path, when)) say(one);
    if (panel)
      for (const one of large) {
        const middle = one.box[0] + one.box[2] / 2;
        if (middle < panel[0] || middle > panel[1]) say({ ...one, kind: "neighbor" });
      }
  });
  // Shut again it's as it was before, but for what lights up where the pointer has been.
  const across = Math.floor(width / WIDE),
    isPointedAt = (cell) =>
      (line.points ?? []).some(
        ([x, y]) =>
          Math.abs((cell % across) * WIDE - x) < LIT_WIDE && Math.abs(Math.floor(cell / across) * TALL - y) < LIT_TALL,
      );
  presses.forEach(({ does }, i) => {
    if (i % 2 === 0 || line.stays) return;
    const [a, b] = [rests[0], rests[i + 1]];
    if (!a || !b) return;
    // Home's pets never stand quite still.
    const off = movesOf(a, b, line.pets ? PAST + 1 : 1).find(({ spots }) => spots >= OFF),
      cells = [...cellsOf(a, b)].filter((cell) => !busy.has(cell) && !isPointedAt(cell)),
      more = { does, press: i, at: presses[i].at, after: null };
    if (off) out.push({ ...off, ...more, kind: "off" });
    else if (cells.length > DIFFERS && !line.pets)
      out.push({ ...more, kind: "left", box: boxOf(cells, width), by: cells.length });
  });
  // One line for each kind at each press, the largest.
  const size = (one) => Math.abs((one.dx ?? 0) + (one.dy ?? 0)) || one.by || one.lasts || 0;
  const faults = [...Map.groupBy(out, ({ press, kind }) => `${press} ${kind}`).values()].map((all) =>
    all.reduce((a, b) => (size(b) > size(a) ? b : a)),
  );
  return { faults, slow, pace };
}
const DOES = { opens: "as it opens", closes: "as it closes", turns: "pressed again halfway" };
export function faultSays({ kind, does, dx = 0, dy = 0, by = 0, lasts, box: [x, y, w, h], after }) {
  const far = [
      dy && `${Math.abs(dy)} px ${dy > 0 ? "down" : "up"}`,
      dx && `${Math.abs(dx)} px ${dx > 0 ? "right" : "left"}`,
    ]
      .filter(Boolean)
      .join(" and "),
    what = {
      nothing: "nothing moves, so its line in parts/moves.js is out of date",
      late: `starts ${Math.round(by)} ms after the press`,
      back: `goes ${far} and comes back`,
      jump: `jumps ${far}`,
      flash: `flashes for ${Math.round(lasts)} ms`,
      past: `goes ${by} px past its place`,
      swings: `swings ${by} times`,
      settles: `takes ${Math.round(by)} ms to settle once it's there`,
      stands: `stands still for ${Math.round(by)} ms on its way`,
      neighbor: `moves ${far} in another panel`,
      off: `ends ${far} from where it was`,
      left: "isn't as it was before",
    }[kind];
  return `${what}, ${DOES[does]}${kind === "nothing" ? "" : ` (at ${x},${y},${w},${h}${after === null ? "" : `, ${after} ms after`})`}`;
}

if (process.argv[1] && basename(process.argv[1]) === "jumps.mjs") {
  const [file] = process.argv.slice(2);
  if (!file || !existsSync(file)) {
    console.error("usage: node herdr-app/jumps.mjs <file.mp4>");
    process.exitCode = 2;
  } else {
    const beside = file.replace(/\.mp4$/i, ".json"),
      more = existsSync(beside) ? JSON.parse(readFileSync(beside, "utf8")) : {};
    for (const line of saysOf(await jumpsIn(file), more)) console.log(line);
  }
}
