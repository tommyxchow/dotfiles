// What moves on the card behind "48 shipped today" (shipped-card.js) for as long as it's open and its window is in front. The rocket leads: it flies
// round and round over the town, up from behind the roofs, behind the moon and down again. The rest is quiet, each at its own pace: smoke from the
// chimneys, a few windows, cars on the bridge, what falls in this season, and now and then something rare in the sky.
//
// All of it turns (town-wheels.js), so it's drawn without laying anything out, and the rocket is on the rim of a wheel too, which is why it always
// flies nose first. What flies lies between the picture and its `front`, the same picture with no sky, so it goes behind the roofs, the bridge and the moon,
// and smoke behind whoever sits on a roof. To take one out, take its line out of `behind` or `over`.

import { fallColors, rareOn, SAYS, BLOCK, WIDE, skyAt } from "./town.js";
import { carsOn, darkIn, smokeOver } from "./town-marks.js";
import { columnsOf } from "./town-wheels.js";

const CHIMNEYS = 8,
  PANES = 7,
  CORNER = 7; // The card is round for this many blocks.
// Each color of the rocket is a drawing of its own, since a mark that turns has one color.
// The wheel is so large that the rocket leaves over the picture's right edge, still high, and has another across from it, which comes up soon after.
const ROUND = 50, // How far its middle is from its wheel's, in blocks,
  CLEAR = 6, // and how far it reaches past that.
  AHEAD = 29, // It still rises as it passes the moon.
  FLIES_MS = 30_000;
const ROCKET = [
  ["trail", { night: "#b9c4d4", dawn: "#e9d9d6", day: "#ffffff", dusk: "#e8c9b4" }],
  ["warm", "#ff9a4a"],
  ["light", "#fff0b8"],
  ["hull", { night: "#b9c5cf", dawn: "#dcd0cf", day: "#e9ecec", dusk: "#dcc3b0" }],
  ["green", { night: "#8fa540", dawn: "#a3b046", day: "#a9bf45", dusk: "#a5a63f" }],
  ["dark", "#38424c"],
].map(([part, color]) => ({ wheel: { file: `town-rocket-${part}`, size: 116 }, color }));
const wordsEnd = (SAYS.left + SAYS.wide - 28) / BLOCK; // None of them reaches the last bit of their room.

// Its round goes through the middle of the moon, clear of the words and under the picture's top.
export function flightOf([moonX, moonY], high, sky) {
  const isSeen = moonX > 0 && moonY > high / 2 + 10,
    x = Math.max(wordsEnd + CLEAR + ROUND, Math.min(WIDE - AHEAD, isSeen ? moonX + AHEAD : 0)),
    top = high - ROUND - CLEAR,
    y = isSeen ? Math.min(top, moonY - Math.sqrt(Math.max(0, ROUND ** 2 - (moonX - x) ** 2))) : top;
  return ROCKET.map(({ wheel, color }) => ({
    wheel,
    x,
    y,
    ms: FLIES_MS,
    color: color[sky] ?? color,
    ...all(high),
  }));
}
const all = (high) => ({ left: 0, bottom: 0, wide: WIDE, high });

const FAR = 132, // How far from the middle of its wheel what's rare is.
  PAST = 24, // The sleigh still rises as it passes the moon, so it comes by under the words and not through them.
  // Two of the rocket's rounds, and its drawings begin a little further round, so it's at the moon while no rocket is in sight.
  SLEIGH_MS = 2 * FLIES_MS;
export const STAR_MS = 7500;
const SLEIGH = [
  ["deer", "#a9774a"],
  ["red", "#d2453a"],
  ["gold", "#e0b04e"],
  ["white", "#f3efe4"],
  ["nose", "#ff5a48"],
].map(([part, color]) => ({ wheel: { file: `town-sleigh-${part}`, size: 276 }, color }));
// Santa's sleigh goes over the moon, and behind the roofs before and after that.
function sleighOf([mx, my, r], high) {
  const y = my - Math.sqrt(FAR ** 2 - PAST ** 2),
    on = (opening) => SLEIGH.map((one) => ({ ...one, x: mx + PAST, y, ms: SLEIGH_MS, ...opening }));
  return {
    behind: on(all(high)),
    before: on({ left: mx - r - 1, bottom: my - r - 1, wide: 2 * r + 2, high: 2 * r + 2 }),
  };
}
// It's only seen from the top of its wheel on, so it comes out of the open sky, clear of the words, and falls.
function starOf(nth, high) {
  const x = wordsEnd + 4 + 30 * ((nth * 0.618) % 1),
    y = high - 8 - 14 * ((nth * 0.382) % 1) - FAR;
  return [
    {
      wheel: { file: "town-star", size: 276 },
      x,
      y,
      ms: STAR_MS,
      color: "#ffffff",
      ...all(high),
      left: x,
      wide: WIDE - x,
    },
  ];
}

// The wheels in the card's `nth` opening: `behind` what stands before the sky, `before` it but only at the moon, and `over` all of it. `flies` is
// whether the picture has no rocket of its own, `town` what `townOf` made of the day, and `star` which shooting star there is just now, or null.
export function wheelsOn(picture, town, nth, { flies, star = null }) {
  const { smoke = [], panes = [], road = [], orb = [0, 0, 0] } = picture.moves ?? {},
    { high } = town,
    sky = skyAt(picture.now),
    how = { nth, sky, high },
    rare = rareOn(picture.now) === "sleigh" && orb[0] > 0 ? sleighOf(orb, high) : null,
    over = [...carsOn(road, how), ...darkIn(panes, { ...how, most: PANES })];
  if (!picture.front) return { behind: [], before: [], over };
  return {
    behind: [
      ...(star === null ? [] : starOf(star, high)),
      ...(flies ? flightOf(orb, high, sky) : []),
      ...(rare?.behind ?? []),
      ...smokeOver(smoke, { ...how, most: CHIMNEYS }),
    ],
    before: rare?.before ?? [],
    over,
  };
}

// What falls, never over the words or past the card's round corner. The long photo of the best day has none.
export function fallsOn(picture, { ground, high, most }, nth) {
  const top = (left, right) =>
    left * BLOCK < SAYS.left + SAYS.wide ? high - (SAYS.top + SAYS.high) / BLOCK : high - (right < WIDE ? 0 : CORNER);
  return most || !fallColors(picture.now) ? [] : columnsOf(picture.now, { nth, ground, top });
}
