// Notices when Herdr has our panels draw at each step of a selection in a terminal again, as it did until 2026-12-31 (focus.js). An update of
// Herdr can bring that back without anything failing, so it goes as one line in the log of errors, which HQ is told of.

import { noted } from "./error-log.js";

const STEPS = 20,
  OFTEN = 15, // Of those. A panel that draws for a session's news meanwhile does so once or twice.
  PANELS = 3, // One that moves draws at each frame by itself, and so can what's in it.
  APART_MS = 1000; // With this long between two steps they're of two selections.

const all = (globalThis.tcSelecting ??= { steps: 0, at: 0, drew: new Map() });
const isOn = (now) => all.steps > 0 && now >= all.at && now - all.at < APART_MS;
const over = () => Object.assign(all, { steps: 0, drew: new Map() });

export function stepped(now = Date.now()) {
  if (!isOn(now)) over();
  Object.assign(all, { steps: all.steps + 1, at: now });
  if (all.steps < STEPS) return;
  const often = [...all.drew].filter(([, times]) => times >= OFTEN).map(([panel, times]) => `${panel} ${times} times`);
  over();
  if (often.length >= PANELS)
    noted({
      panel: "every panel",
      says: "Herdr draws our panels again at each step of a selection in a terminal (shared/focus.js)",
      trace: [`in ${STEPS} steps: ${often.sort().join(", ")}`],
    });
}
export function drewMeanwhile(panel, now = Date.now()) {
  if (panel && isOn(now)) all.drew.set(panel, (all.drew.get(panel) ?? 0) + 1);
}
