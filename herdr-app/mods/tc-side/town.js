// The town on the card behind "48 shipped today" (shipped-card.js), as facts: a building for each hour something shipped in, and a lit
// floor for each thing. draw-town.mjs draws a picture from this, and the card lays what you can point at over that picture from the
// same numbers, so the two can't disagree. It's counted in blocks of 2px, from the left and from the water up. It imports nothing, so
// Node runs it as it is.
//
// The day decides what happens in it: more than yesterday launches a rocket out of its widest gap, the most in a week is one long photo
// of that launch with the crew out on the quay, and late at night whoever finished a while ago is asleep. A slow day is a small town,
// and nothing says so.

export const BLOCK = 2; // In px.
export const WIDE = 194; // The card's 390px less its two edges.
// How the town is looked at: from a little above and to the side, so each block back is this much further right and up.
export const SLOPE = [0.24, 0.34];
const HOUR = 3_600_000;

// Looks random, and comes out the same every time.
export const chance = (a, b = 0) => {
  let h = (Math.imul(a + 101, 374761393) + Math.imul(b + 7, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// Where the sun is, by the clock and the date alone. It's `sunTimes` of shared/sun.js over again, since this file imports nothing, so the lamp and
// the town turn with the same sun, and a test holds them together.
const LATITUDE = (38 * Math.PI) / 180;
function sunTimes(at) {
  const d = new Date(at),
    year = d.getFullYear(),
    day = Math.round((new Date(year, d.getMonth(), d.getDate(), 12) - new Date(year, 0, 1, 12)) / (24 * HOUR)),
    tilt = -0.409 * Math.cos(((2 * Math.PI) / 365) * (day + 10)),
    half = (12 / Math.PI) * Math.acos(-Math.tan(LATITUDE) * Math.tan(tilt)),
    usual = Math.max(new Date(year, 0, 1).getTimezoneOffset(), new Date(year, 6, 1).getTimezoneOffset()),
    noon = 12 + (usual - d.getTimezoneOffset()) / 60;
  return { rise: noon - half, set: noon + half };
}
export function skyAt(at) {
  const d = new Date(at),
    hour = d.getHours() + d.getMinutes() / 60,
    { rise, set } = sunTimes(at);
  if (hour < rise - 0.6 || hour >= set + 0.7) return "night";
  if (hour < rise + 1.2) return "dawn";
  return hour < set - 1.2 ? "day" : "dusk";
}

// Where the count stands in the sky, in px. The picture is drawn dark enough there for white words, whatever the hour.
export const SAYS = { left: 14, top: 11, wide: 220, high: 36 };

// Another one each day, for what grows around the town.
const dayNumber = (at) => Math.round(new Date(at).setHours(12, 0, 0, 0) / (24 * HOUR));

const isLate = (at) => new Date(at).getHours() >= 23 || new Date(at).getHours() < 5;
const NAPS = 2.5 * HOUR;
// By the month alone, as the weather services count them.
export const seasonOf = (at) =>
  ["winter", "spring", "summer", "fall"][Math.floor(((new Date(at).getMonth() + 1) % 12) / 3)];

// What stands beside the houses for a part of the year (STANDS in town-stands.mjs), the most wanted first: its room, how tall it is and how far
// behind the houses' fronts its middle is, in blocks. Each season has one, and the tree is there too from the first of December until the twelfth
// day of Christmas is over. To change what a season has, change its line here.
const TREE = { name: "christmas", wide: 26, tall: 40, back: 13 };
const OF_SEASON = {
  winter: { name: "snowman", wide: 27, tall: 41, back: 11 },
  spring: { name: "windmill", wide: 28, tall: 43, back: 9 },
  summer: { name: "wheel", wide: 37, tall: 44, back: 6 },
  fall: { name: "pumpkin", wide: 32, tall: 30, back: 12 },
};
export function standsOn(at) {
  const d = new Date(at),
    isTree = d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
  return [...(isTree ? [TREE] : []), OF_SEASON[seasonOf(at)]];
}
// The months with a fire in the houses.
export const isCold = (at) => [10, 11, 0, 1].includes(new Date(at).getMonth());

// What happens in it, from today's count and the days' before it, the newest first. `known` is how many of those the log has whole.
const WEEK = 6;
export function happens(count, before) {
  const [yesterday = null] = before,
    beats = yesterday > 0 && count > yesterday,
    most = beats && before.length >= WEEK && before.slice(0, WEEK).every((one) => count > one);
  return { beats, most, more: beats ? count - yesterday : 0 };
}
export const saysOf = ({ most, more }) => (most ? "the most in a week" : more ? `${more} more than yesterday` : "");

// How a building is at each size of town: its width, its floors' height, what's under its first floor, and the room at the town's sides.
const SIZES = {
  L: { wide: 25, floor: 11, base: 0, side: 16 },
  M: { wide: 15, floor: 6, base: 5, side: 6 },
  S: { wide: 8, floor: 5, base: 5, side: 6 },
};
const LEAST_WIDE = 6,
  MOST_TALL = 80, // Of a building's lit floors.
  MOST_FLOORS = 27, // More than that in one hour are in Activity.
  WORDS = { wide: 116, high: 29 }, // The part of the sky the count is in.
  CLEARS = 8, // Half a rocket and a little air.
  LAUNCHED = 104, // How high the rocket is, over the water.
  TREES = 50;
export const ROCKET_BASE = 62; // Over the ground.
// How many it takes for a roof in steps, and how tall that is with its mast, on a building this wide.
const CROWNED = 6;
export const STEP = { first: 5, tall: 3, least: 3, mast: 7 };
const crownTall = (wide) => STEP.first + STEP.tall * (Math.floor((wide - STEP.least) / 2) - 1) + STEP.mast + 3;
const APART_FROM = 3; // Between the houses and what stands beside them.
const PARK = 15; // The most room each hour with nothing in it gets, three at most in a row.

// The street before the houses, in blocks from the front to the back: the quay's edge, a road and the pavement (`walk`), all of it in the depth
// between the water and the houses. One side street goes back between two of them, with its curbs.
const ROAD = 12,
  WALK = 7;
export const LANE = 9;

// The same place wide and low, for the sidebar's bottom (town-strip.js): less water and lower houses, and a deep quay for the sessions that run now.
// Its sky is as `high` as the bridge and the moon need, and more only over a busier hour.
const STRIP = { side: 30, tall: 33, water: 17, quay: 27, walk: 12, high: 72 };
export const STRIP_HIGH = STRIP.high;
export const SHORE = SLOPE[1] * STRIP.water; // How far up the picture its water goes.
export const MELTS = 15; // Blocks at the top of its sky in which that turns into the sidebar.
// Those, in one picture beside each other, each in a `cell` this wide and `high`, with its feet `z` back: every pose of the one, then of the other.
export const PETS = {
  cell: 22,
  high: 26,
  wide: 220,
  z: 8,
  poses: ["works", "works too", "naps", "waves", "stands"],
  apps: ["claude", "opencode"],
};
// `rows` are what shipped today, each as { id, at, app }, and `now` when the town is drawn. Everything comes out in blocks.
export function townOf({ rows, now, beats = false, most = false, isStrip = false }) {
  const byHour = Map.groupBy(
      [...rows].sort((a, b) => a.at - b.at),
      ({ at }) => new Date(at).setMinutes(0, 0, 0),
    ),
    hours = [...byHour.keys()],
    count = hours.length,
    tallest = Math.min(MOST_FLOORS, Math.max(0, ...[...byHour.values()].map((items) => items.length))),
    size = isStrip ? (count <= 6 ? "M" : "S") : count <= 4 && tallest <= 3 ? "L" : count <= 13 ? "M" : "S",
    { base } = SIZES[size],
    // With something in nearly every hour the houses need some of the room beside them.
    spare = WIDE - LANE - count * (LEAST_WIDE + 1),
    side = isStrip ? Math.min(STRIP.side, Math.floor(spare / 2)) : SIZES[size].side,
    // The first goes to the right of the houses, clear of the words over the town, and in the small one the next to the left. A day that needs
    // the room for houses goes without.
    beside = [];
  for (const one of standsOn(now).slice(0, isStrip ? 2 : 1)) {
    const taken = beside.reduce((sum, { wide }) => sum + wide + APART_FROM, one.wide + APART_FROM);
    if (spare - (beats ? 26 : 0) - (isStrip ? 0 : side) < taken) break;
    beside.push(one);
  }
  const [right, kept] = [0, 1].map((i) => Math.max(side, beside[i] ? beside[i].wide + APART_FROM : 0)),
    // What stands to the right can need more than its side, which is then taken from an empty one.
    left = beside[1] || !isStrip ? kept : Math.max(0, Math.min(kept, spare - right));
  // All of them get lower floors before one would make the card too tall.
  const floor = Math.max(
    3,
    Math.min(
      size === "M" && count > 9 ? 5 : SIZES[size].floor,
      Math.floor((isStrip ? STRIP.tall : MOST_TALL) / tallest),
    ),
  );
  const empty = hours.map((hour, i) => (i ? Math.round((hour - hours[i - 1]) / HOUR) - 1 : 0));

  // The rocket goes up out of the widest stretch with nothing in it that's clear of the words, or past the last building.
  const stretches = empty.map((gap, i) => i).filter((i) => empty[i] > 0),
    ways = beats ? [...stretches.sort((a, b) => empty[b] - empty[a]), count] : [null];
  let street = null;
  for (const pad of ways) {
    street = placed(pad);
    if (pad === null || street.pad - CLEARS >= WORDS.wide) break;
  }
  const { buildings, parks, stands, pad, lane } = street;
  // The quay is deeper with the crew on it, so nobody stands before a window, and there's still water before it.
  const water = isStrip ? STRIP.water : most ? 38 : 32,
    front = water + (isStrip ? STRIP.quay : most ? 30 : 21),
    walk = front - (isStrip ? STRIP.walk : WALK),
    ground = GROUND + SLOPE[1] * front;
  // The day's tallest has a roof in steps with a mast, which is never one under the words.
  const crowned =
    size === "L"
      ? null
      : buildings
          .filter((one) => one.x >= WORDS.wide && one.items.length >= CROWNED)
          .reduce((a, b) => (a && a.items.length >= b.items.length ? a : b), null);
  // Tall enough for the words to stand over the roofs near them, and no taller, since the list is under it.
  const over = (one) => (one === crowned ? crownTall(one.wide) : size === "L" ? 27 : 15),
    roof = (one) => ground + one.base + one.items.length * floor + over(one),
    high = Math.ceil(
      Math.max(
        isStrip ? STRIP.high : ground + TREES + WORDS.high - 8,
        beats ? LAUNCHED + 14 : 0,
        ...beside.map(({ back, tall }) => ground + SLOPE[1] * back + tall + 3),
        ...buildings.map((one) => roof(one) + (isStrip ? 2 : one.x < WORDS.wide ? WORDS.high : 9)),
      ),
    );
  // How much of the picture's middle has all of the houses and what stands beside them, which a narrow sidebar has to show.
  const ends = [...buildings, ...stands].flatMap(({ x, wide }) => [x, x + wide]),
    spans = Math.min(WIDE, 2 * Math.ceil(Math.max(0, ...ends.map((x) => Math.abs(x - WIDE / 2))) + 1));
  return {
    size,
    floor,
    spans,
    buildings,
    crowned,
    parks,
    stands,
    road: { from: walk - ROAD, to: walk, lane },
    isCold: isCold(now),
    pad,
    water,
    front,
    ground,
    high,
    count: rows.length,
    beats,
    most,
    isStrip,
    seed: dayNumber(now),
  };

  // Where everything on the street goes, with the rocket's pad before building `pad`.
  function placed(pad) {
    const padLeast = size === "S" ? 20 : 26,
      alley = size === "L" ? 0 : 1,
      apart = alley * empty.filter((gap, i) => i && !gap && i !== pad).length,
      whole = WIDE - left - right - apart - (pad === null ? 0 : padLeast),
      // There's a side street unless the houses need its room.
      hasLane = whole - LANE >= count * LEAST_WIDE,
      room = whole - (hasLane ? LANE : 0);
    const usual = Math.max(
      LEAST_WIDE,
      Math.min(size === "M" && count > 9 ? 10 : SIZES[size].wide, Math.floor(room / count)),
    );
    const wide = hours.map((hour) => {
      const luck = chance(new Date(hour).getHours()),
        more = size === "S" ? (luck > 0.7 ? 1 : 0) : size === "M" ? (luck > 0.72 ? 2 : luck > 0.4 ? 1 : 0) : 0;
      return usual + more;
    });
    // Where the luckier ones don't fit, the widest give it back.
    while (wide.reduce((a, b) => a + b, 0) > room && Math.max(...wide) > LEAST_WIDE)
      wide[wide.indexOf(Math.max(...wide))]--;

    let over = room - wide.reduce((a, b) => a + b, 0);
    const open = empty.map((gap, i) => (i === pad ? 0 : Math.min(gap, 3))),
      opens = open.filter(Boolean).length,
      padWide = pad === null ? 0 : padLeast + Math.max(0, Math.min(8, over - 7 * opens));
    if (pad !== null) over -= padWide - padLeast;
    over = Math.max(0, over);
    // On a slow day it's a small town with trees to both sides of it, not two houses at the ends of the picture.
    const idle = open.reduce((a, b) => a + b, 0),
      share = Math.min(PARK, over / Math.max(1, idle)),
      start = left + Math.floor(Math.max(0, over - idle * share) / 2),
      parks = [];
    const gaps = hours.map((_hour, i) =>
      !i ? 0 : i === pad ? padWide : open[i] ? Math.floor(open[i] * share) : alley,
    );
    // It's between the two houses nearest the picture's middle, where the small town has a gap between two sessions, and before the only house.
    let laneAt = null;
    if (hasLane) {
      const off = (i) => {
        const before = gaps.slice(0, i + 1).reduce((a, b) => a + b, 0) + wide.slice(0, i).reduce((a, b) => a + b, 0);
        return Math.abs(start + before + LANE / 2 - WIDE / 2);
      };
      for (let i = count > 1 ? 1 : 0; i < count; i++)
        if (i !== pad && (laneAt === null || off(i) < off(laneAt))) laneAt = i;
    }
    let x = start,
      padAt = null,
      laneX = null;
    const newest = rows.reduce((a, b) => (b.at > a.at ? b : a), rows[0])?.id;
    const buildings = hours.map((hour, i) => {
      const gap = gaps[i];
      if (i === pad) padAt = x + gap / 2;
      else if (gap > 2) parks.push({ x, wide: gap });
      x += gap;
      if (i === laneAt) {
        laneX = x;
        x += LANE;
      }
      const items = byHour.get(hour).slice(-MOST_FLOORS),
        clock = new Date(hour).getHours(),
        last = items.at(-1);
      const one = {
        x,
        wide: wide[i],
        hour: clock,
        items,
        base,
        isLow: items.length <= 2,
        isLast: last.id === newest,
        naps: !most && isLate(now) && last.id !== newest && now - last.at > NAPS,
        // Too narrow for a character each, so every other roof has one, and the newest always. In the strip they'd look like the sessions.
        hasWho: !isStrip && (wide[i] >= SIZES.S.wide || (count - 1 - i) % 2 === 0),
      };
      x += wide[i];
      return one;
    });
    if (!count && hasLane) {
      laneX = x;
      x += LANE;
    }
    // The rocket goes up between the houses and what stands beside them, which is else right next to the last one.
    const stands = beside.map((one, i) => ({
      ...one,
      x: i ? start - APART_FROM - one.wide : pad === count ? WIDE - one.wide : x + APART_FROM,
    }));
    const [first, second] = stands,
      ends = first ? first.x + first.wide : x,
      begins = second?.x ?? start;
    if (pad === count) padAt = x + ((first?.x ?? WIDE) - x) / 2;
    else if (WIDE - ends > 4) parks.push({ x: ends, wide: WIDE - ends });
    if (begins > 6) parks.push({ x: 0, wide: begins });

    return { buildings, parks, stands, pad: padAt, lane: laneX };
  }
}
// How far the ground stands over the water, in the picture.
export const GROUND = 3;

// The floors of a building as what you can point at, in px from the picture's top left: { id, x, y, wide, high }.
export const floorsOf = ({ buildings, floor, ground, high }) =>
  buildings.flatMap((one) =>
    one.items.map(({ id }, i) => ({
      id,
      x: one.x * BLOCK,
      y: Math.round((high - ground - one.base - (i + 1) * floor) * BLOCK),
      wide: one.wide * BLOCK,
      high: floor * BLOCK,
    })),
  );

// The picture cut between its buildings, each piece as { x, isNew }, with where it starts in px and whether any of `fresh` is in its building.
export const stripsOf = ({ buildings }, fresh) =>
  buildings.map((one, i) => ({
    x: i ? Math.round((buildings[i - 1].x + buildings[i - 1].wide + one.x) / 2) * BLOCK : 0,
    isNew: one.items.some(({ id }) => fresh.has(id)),
  }));

// Where the best day's line of light ends, in blocks: from the pad up, and over to the side with the most room.
export const streakTo = ({ pad, high }) => {
  const right = Math.min(WIDE - 8, pad + 74);
  return [right > pad + 40 ? right : pad - 40, high - 9];
};
// How the launch goes up for a card that shows it, in px: the part of the picture it goes through as `x` and `wide`, how far down the end of
// its trail is as it starts, `from`, and in the picture, `to`, and where the `ground` hides what's under it. Null on a day without one.
export function launchOf(town) {
  const { pad, front, high, most } = town;
  if (pad === null) return null;
  const back = front + 6,
    middle = pad + SLOPE[0] * (back - front),
    ends = most ? streakTo(town)[0] : middle,
    left = Math.max(0, Math.round(Math.min(middle, ends) - 12)),
    right = Math.min(WIDE, Math.round(Math.max(middle, ends) + 12)),
    down = (y) => Math.round((high - GROUND - SLOPE[1] * back - y) * BLOCK);
  return {
    x: left * BLOCK,
    wide: (right - left) * BLOCK,
    from: down(2),
    to: most ? 0 : down(ROCKET_BASE),
    ground: down(0),
  };
}

// What falls, for a few seconds over the card's town and over the sidebar's (town-moves.js), in the colors of what lies about in the town
// (town-seasons.mjs). Nothing does in summer.
const FALLS = {
  winter: ["#ffffff"],
  spring: ["#f3b4c8", "#f8d3de", "#eb9bb6"],
  fall: ["#d8702f", "#e2a03a", "#b5432c"],
};
export const fallColors = (now) => FALLS[seasonOf(now)] ?? null;
// What's rare in the card's sky (card-moves.js), and only at night: a shooting star, and on Christmas Eve and Christmas Day Santa's sleigh.
export function rareOn(now) {
  const d = new Date(now);
  if (skyAt(now) !== "night") return null;
  return d.getMonth() === 11 && [24, 25].includes(d.getDate()) ? "sleigh" : "star";
}

// The hours under it, each as { at, wide, words } with its middle and its width in px. The newest, the first, and the first after noon say
// which half of the day they're in. The rest are only a number, left out where there's no room.
const DIGIT = 7.5,
  HALF = 20,
  APART = 5;
export function hoursOf({ buildings }) {
  const whole = new Set([buildings.at(-1), buildings[0], buildings.find(({ hour }) => hour >= 12)].filter(Boolean)),
    put = [];
  const fits = (one, isWhole) => {
    const number = String(one.hour % 12 || 12),
      wide = number.length * DIGIT + (isWhole ? HALF : 0),
      at = Math.max(wide / 2 + 6, Math.min(WIDE * BLOCK - wide / 2 - 6, (one.x + one.wide / 2) * BLOCK));
    if (put.some((other) => Math.abs(other.at - at) < (other.wide + wide) / 2 + APART)) return false;
    put.push({ at, wide, words: number + (isWhole ? (one.hour < 12 ? "am" : "pm") : "") });
    return true;
  };
  for (const one of whole) fits(one, true) || fits(one, false);
  for (const one of buildings.toReversed()) if (!whole.has(one)) fits(one, false);
  return put.sort((a, b) => a.at - b.at);
}

// What makes a picture another one, the day's holiday with its date. Raise DRAWING when the drawing itself changes, or the old one stays.
export const DRAWING = 16;
// The oldest one laid out as this code has it, so its picture stands there until the new one is drawn.
export const FITS = 16;
export const keyOf = ({ rows, now, theme, beats, most }) => {
  const words = [
    DRAWING,
    theme,
    new Date(now).toDateString(),
    skyAt(now),
    rows.length > 0 && isLate(now) && Math.floor(now / HOUR),
    beats,
    most,
    rows.map(({ id, app }) => `${id}${app}`),
  ].join("|");
  let a = 5381,
    b = 52711;
  for (let i = 0; i < words.length; i++) {
    a = (Math.imul(a, 33) ^ words.charCodeAt(i)) >>> 0;
    b = (Math.imul(b, 31) + words.charCodeAt(i)) >>> 0;
  }
  return `${a.toString(36)}${b.toString(36)}`;
};
