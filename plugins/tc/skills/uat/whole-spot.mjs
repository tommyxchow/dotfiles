// Moves the edges of a spot in a photo so none of them runs through a word, a row or an icon, for the picture on an agent's card
// (picture.mjs): it's drawn as it's saved, and half a word reads as broken. It runs in the page, where the photo's pixels are, so it uses
// nothing from outside itself.
//
// An edge cuts something when there's a short piece of ink on both sides of it, like a letter's stroke. A long one is a line, a frame or a
// band of color, which can run on past an edge and still look right. `photo` is { data, width, height } as a canvas has it. Gives
// { spot, cut }: each edge goes to the nearest clean place within `REACH`, and `cut` names the sides that have none.
export function wholeSpot({ data, width, height }, spot) {
  const REACH = 32,
    LONG = 48, // From here on it's a line.
    WORDS = 12, // Two words of one sentence are nearer than this, at double density too, so an edge between them cuts the sentence.
    INK = 26, // How far off its ground a pixel is, of 255.
    CLEAR = 3, // An edge right at a letter's side looks cut too.
    FEW = 2; // A stray pixel or two is no letter.
  let [x, y, wide, high] = spot.map(Math.round);
  const light = (x, y) => {
    const i = 4 * (y * width + x);
    return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
  };
  // Whether an edge at `line` cuts something between `from` and `to`. `at(along, across)` reads the photo as if the edge lay flat, `most` is how
  // far the photo goes across it, and `apart` how near ink on its two sides has to be to belong together.
  const cuts = (at, line, from, to, most, apart) => {
    if (line <= 0 || line >= most) return false;
    // The ground under a stretch is its middle shade, since words cover less than half of it.
    const grounds = new Map();
    const ground = (along, across) => {
      const slot = Math.floor(along / 16),
        key = across * 4096 + slot;
      if (!grounds.has(key)) {
        const some = [];
        for (let i = Math.max(from, slot * 16 - 32); i < Math.min(to, slot * 16 + 48); i += 2) some.push(at(i, across));
        grounds.set(key, some.sort((a, b) => a - b)[some.length >> 1]);
      }
      return grounds.get(key);
    };
    const inked = (along, across) =>
      across >= 0 && across < most && Math.abs(at(along, across) - ground(along, across)) > INK;
    const run = (along, across, way) => {
      let n = 0;
      while (n < LONG && inked(along, across + way * n)) n++;
      return n;
    };
    let many = 0;
    for (let along = from; along < to; along++) {
      let before = 1,
        after = 0;
      while (before <= apart && !inked(along, line - before)) before++;
      while (after < apart && !inked(along, line + after)) after++;
      if (before + after > apart) continue;
      const one = run(along, line - before, -1),
        other = run(along, line + after, 1);
      if ((before === 1 && after === 0 ? one + other : Math.max(one, other)) < LONG && ++many > FEW) return true;
    }
    return false;
  };
  const isCut = (side, line) =>
    side === "left" || side === "right"
      ? cuts((along, across) => light(across, along), line, y, y + high, width, WORDS)
      : cuts(light, line, x, x + wide, height, 1);
  // Outward first, since what's cut is then whole. With no place that has room beside it, right at a letter's side will do.
  const cleanFrom = (side, line, most) => {
    if (!isCut(side, line)) return line;
    const out = side === "left" || side === "top" ? -1 : 1;
    for (const room of [CLEAR, 0])
      for (let by = 1; by <= REACH; by++)
        for (const at of [line + out * by, line - out * by])
          if (at >= 0 && at <= most && [at, at - room, at + room].every((near) => !isCut(side, near))) return at;
    return null;
  };
  let cut = [];
  // Twice, since a side that moved can bring another thing to the top or the bottom, and the other way round.
  for (let pass = 0; pass < 2; pass++) {
    cut = [];
    const move = (side, line, most) => {
      const to = cleanFrom(side, line, most);
      if (to === null) cut.push(side);
      return to ?? line;
    };
    const left = move("left", x, width),
      right = move("right", x + wide, width);
    [x, wide] = [left, right - left];
    const top = move("top", y, height),
      bottom = move("bottom", y + high, height);
    [y, high] = [top, bottom - top];
  }
  return { spot: [x, y, wide, high], cut };
}
