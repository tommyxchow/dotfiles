// What moves on the card behind "48 shipped today" (shipped-card.js) for as long as it's open and its window is in front.
//
// All of it turns (town-wheels.js), so it's drawn without laying anything out.

import { BLOCK, SAYS, WIDE, fallColors } from "./town.js";
import { columnsOf } from "./town-wheels.js";

const CORNER = 7; // The card is round for this many blocks.

// What falls, never over the words or past the card's round corner. The long photo of the best day has none.
export function fallsOn(picture, { ground, high, most }, nth) {
  const top = (left, right) =>
    left * BLOCK < SAYS.left + SAYS.wide ? high - (SAYS.top + SAYS.high) / BLOCK : high - (right < WIDE ? 0 : CORNER);
  return most || !fallColors(picture.now) ? [] : columnsOf(picture.now, { nth, ground, top });
}
