// What moves on the card behind "48 shipped today" (shipped-card.js) for as long as it's open and its window is in front. The rocket leads: it flies
// round and round over the town, up from behind the roofs, behind the moon and down again. The rest is quiet, each at its own pace: smoke from the
// chimneys, a few windows, cars on the bridge and what falls in this season.
//
// All of it turns (town-wheels.js), so it's drawn without laying anything out, and the rocket is on the rim of a wheel too, which is why it always
// flies nose first. What flies lies between the picture and its `front`, the same picture with no sky, so it goes behind the roofs, the bridge and the moon,
// and smoke behind whoever sits on a roof. To take one out, take its line out of `behind` or `over`.

import { fallColors, SAYS, BLOCK, WIDE, skyAt } from "./town.js";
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

// The wheels in the card's `nth` opening: `behind` what stands before the sky, and `over` all of it. `flies` is
// whether the picture has no rocket of its own, and `town` what `townOf` made of the day.
export function wheelsOn(picture, town, nth, { flies }) {
  const { smoke = [], panes = [], road = [], orb = [0, 0, 0] } = picture.moves ?? {},
    { high } = town,
    sky = skyAt(picture.now),
    how = { nth, sky, high },
    over = [...carsOn(road, how), ...darkIn(panes, { ...how, most: PANES })];
  if (!picture.front) return { behind: [], over };
  return {
    behind: [...(flies ? flightOf(orb, high, sky) : []), ...smokeOver(smoke, { ...how, most: CHIMNEYS })],
    over,
  };
}

// What falls, never over the words or past the card's round corner. The long photo of the best day has none.
export function fallsOn(picture, { ground, high, most }, nth) {
  const top = (left, right) =>
    left * BLOCK < SAYS.left + SAYS.wide ? high - (SAYS.top + SAYS.high) / BLOCK : high - (right < WIDE ? 0 : CORNER);
  return most || !fallColors(picture.now) ? [] : columnsOf(picture.now, { nth, ground, top });
}
