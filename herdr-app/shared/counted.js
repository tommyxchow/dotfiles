// What a panel tells the counting of what you use (use-count.js, which the row of tabs loads for all of them). Herdr runs every
// panel in one script engine, so they share what's below, and with nobody counting each of these does nothing.
// Buttons say nothing here: a press is heard where Herdr's elements take their handlers. This has only what can't be heard there.

import { panelIn } from "./error-log.js";

const PANEL = panelIn(new Error().stack);
export const counting = () => (globalThis.tcCount ??= { panel: null, press: null, rest: null });

// Runs a panel's draw, so what it draws is known to be that panel's.
export function drawnBy(draw) {
  const all = counting(),
    was = all.panel;
  all.panel = PANEL;
  try {
    return draw();
  } finally {
    all.panel = was;
  }
}
// The tooltip or the card of the part with this id came up.
export const rested = (id) => counting().rest?.(PANEL, id);
// For a Button of Herdr's kit, which is made with its id and takes no other: .map(named("restore-sidebar"))
export const named = (id) => (el) => Object.assign(el, { tcId: id });
// The part with this id was pressed. Only for a press Herdr tells a list of and not its row, and for a key heard in our own box,
// never for a command, since that can come from an agent.
export const pressed = (id, cx) => counting().press?.(PANEL, id, null, 1, cx);
