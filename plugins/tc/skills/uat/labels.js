// Where a few words go that are pinned to points of a picture: beside their point where there's room, else a little further off with a thin line
// back to it, and never over each other, a point or a mark. picture.mjs runs it in its page, where the words are measured, so it uses nothing
// from outside itself.

// `labels` are [{ x, y, wide, high }], the point and how big its words are. `blocks` are boxes, as [left, top, wide, high], that stay clear, and
// `busy(box)` says how much goes on in the picture there. Gives { box, line } for each, `line` as [x1, y1, x2, y2] or null, and null for one with no room.
export function placeLabels(labels, { wide, high }, { blocks = [], busy = () => 0 } = {}) {
  const INSET = 6, // From the picture's edge.
    AIR = 4, // Between two labels.
    DOT = 7, // Around a point, which its dot takes.
    NEAR = 10, // So close to its point that it needs no line.
    FAR = [NEAR, 22, 34, 48, 64, 84, 108, 136, 170, 210, 260, 320, 400],
    WAYS = 16;
  const hits = ([l, t, w, h], [l2, t2, w2, h2], air = 0) =>
      l < l2 + w2 + air && l2 < l + w + air && t < t2 + h2 + air && t2 < t + h + air,
    side = (ax, ay, bx, by, cx, cy) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)),
    crosses = ([a, b, c, d], [e, f, g, h]) =>
      side(a, b, c, d, e, f) !== side(a, b, c, d, g, h) && side(e, f, g, h, a, b) !== side(e, f, g, h, c, d),
    runsInto = (line, [l, t, w, h]) => crosses(line, [l, t, l + w, t + h]) || crosses(line, [l + w, t, l, t + h]);
  const points = labels.map(({ x, y }) => [x - DOT, y - DOT, 2 * DOT, 2 * DOT]);
  // Every spot one could take, the best first: near, then on the right, then where little goes on.
  const spots = labels.map(({ x, y, wide: w, high: h }, i) =>
    FAR.flatMap((far) =>
      Array.from({ length: WAYS }, (_, k) => {
        const turn = (k / WAYS) * 2 * Math.PI,
          [dx, dy] = [Math.cos(turn), Math.sin(turn)].map((n) => (Math.abs(n) < 1e-9 ? 0 : n));
        // Its nearest edge or corner is that far off, and straight above or below it's centered.
        const box = [x + dx * far + (w * (dx - 1)) / 2, y + dy * far + (h * (dy - 1)) / 2, w, h].map((n, at) =>
            at < 2 ? Math.round(n) : n,
          ),
          [l, t] = box;
        if (l < INSET || t < INSET || l + w > wide - INSET || t + h > high - INSET) return null;
        if (points.some((point) => hits(box, point)) || blocks.some((block) => hits(box, block, 2))) return null;
        const line = far === NEAR ? null : [x, y, Math.max(l, Math.min(l + w, x)), Math.max(t, Math.min(t + h, y))];
        const over = line ? points.filter((point, other) => other !== i && runsInto(line, point)).length : 0;
        return { box, line, cost: far + 8 * (1 - dx) + 60 * over + Math.min(60, busy(box) / 2) };
      }).filter(Boolean),
    ).sort((a, b) => a.cost - b.cost),
  );
  const clear = (one, other) =>
    !hits(one.box, other.box, AIR) &&
    !(one.line && runsInto(one.line, other.box)) &&
    !(other.line && runsInto(other.line, one.box)) &&
    !(one.line && other.line && crosses(one.line, other.line));
  // Each takes its cheapest spot. One in the way of a better fit gives its place up and looks again, which costs more each time it happens, so they settle.
  const placed = labels.map(() => null),
    moved = labels.map(() => 0),
    waiting = labels.map((_, i) => i).sort((a, b) => spots[a].length - spots[b].length || a - b);
  let best = { left: Infinity, placed };
  const keep = () => {
    const left = placed.filter((one) => !one).length;
    if (left < best.left) best = { left, placed: [...placed] };
  };
  for (let turns = 30 * labels.length; waiting.length && turns; turns--) {
    const i = waiting.shift();
    let take = null;
    for (const spot of spots[i]) {
      if (take && spot.cost >= take.cost) break; // They're sorted, and giving way only adds.
      const inWay = placed.flatMap((other, k) => (other && !clear(spot, other) ? [k] : []));
      const cost = spot.cost + inWay.reduce((sum, k) => sum + 60 * (1 + moved[k]), 0);
      if (!take || cost < take.cost) take = { spot, cost, inWay };
    }
    if (!take) continue; // Nowhere at all, whoever gives way.
    for (const k of take.inWay) {
      placed[k] = null;
      moved[k]++;
      waiting.push(k);
    }
    placed[i] = take.spot;
    keep();
  }
  keep();
  return best.placed.map((one) => one && { box: one.box, line: one.line });
}
