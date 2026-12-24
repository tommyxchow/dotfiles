// Notices that the window keeps standing still, and what it stood for, so HQ hears of it before you say it feels slow (2026-12-24: 405
// stalls over 50ms in 280 seconds, and nobody was told). A quick timer in the sidebar's foot comes as late as the window stood still, and
// every draw of ours says how long it took. It goes in the log of failed draws (error-log.js), which HQ is told of once a day.
// What it can't tell: a timer or a press of ours, Herdr laying out what we drew, and a stall of Herdr's own. They're all "not in our draws".

import { window } from "herdr";
import { noted } from "./error-log.js";

export const BEAT_MS = 25; // A stall starts somewhere in a beat, so it's measured short by this at most.
const STOOD_MS = 100 - BEAT_MS, // A shorter one is hardly felt.
  ASLEEP_MS = 20_000, // The computer slept, or somebody held the window by its edge.
  WITHIN_MS = 10 * 60_000,
  MANY = 20, // In that time. On 12/24, before its causes were fixed, it was that many in two and a half minutes.
  STARTS_MS = 10_000, // Panels that load again after an install stand still for longer, which is no news.
  CUT_MS = 50; // What a draw had when Herdr cut it off, after which nothing of it runs.

const all = (globalThis.tcStood ??= { at: 0, draws: null, drew: new Map(), stalls: [], startedAt: 0 });
all.startedAt = Date.now(); // Each panel loads this file again as it starts.

const add = (to, panel, ms) => to.set(panel, (to.get(panel) ?? 0) + ms);
// A draw begins, and it's over. One that never says it's over was cut off.
export function draws(panel) {
  if (all.draws) add(all.drew, all.draws, CUT_MS);
  all.draws = panel;
}
export function drew(panel, ms) {
  all.draws = null;
  add(all.drew, panel, ms);
}

export function beat(now = Date.now()) {
  draws(null);
  const late = now - all.at - BEAT_MS,
    first = !all.at,
    drawn = all.drew;
  all.at = now;
  all.drew = new Map();
  if (first || late < STOOD_MS || late > ASLEEP_MS || now - all.startedAt < STARTS_MS || !window()?.visible) return;
  all.stalls = all.stalls.filter(({ at }) => now - at < WITHIN_MS);
  all.stalls.push({ at: now, ms: late, drawn });
  if (all.stalls.length < MANY) return;
  noted(told(all.stalls));
  all.stalls = [];
}
function told(stalls) {
  const by = new Map();
  for (const { drawn } of stalls) for (const [panel, ms] of drawn) add(by, panel, ms);
  const stood = stalls.reduce((sum, { ms }) => sum + ms, 0),
    ours = [...by.values()].reduce((sum, ms) => sum + ms, 0),
    most = [...by].sort(([, a], [, b]) => b - a).slice(0, 3),
    alone = most[0]?.[1] * 2 >= stood ? most[0][0] : null,
    parts = [
      ...most.map(([panel, ms]) => `${panel} drew for ${ms}ms`),
      `${Math.max(0, stood - ours)}ms wasn't in our draws`,
    ];
  return {
    panel: alone ?? "window",
    says: `the window keeps standing still for over 100ms, ${alone ? "mostly while this draws" : ours * 2 >= stood ? "while several of our panels draw" : "mostly not in our draws"}`,
    trace: [
      `a rate of ${stalls.length} in ${Math.round((stalls.at(-1).at - stalls[0].at) / 1000)} seconds, the longest ${Math.max(...stalls.map(({ ms }) => ms))}ms and ${stood}ms in all: ${parts.join(", ")}`,
    ],
  };
}
