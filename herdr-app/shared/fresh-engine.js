// All panels run in one script engine of 256MB, and every load of a panel's code stays in it until the engine is replaced, so installs
// fill it until every panel fails (docs/mods.md, "Every load of a panel's code stays in memory"). Herdr starts a new one by itself only
// when a panel on screen reloads while the engine is three quarters full, so this gets there on purpose: asked by the installer
// (fresh-engine.mjs), or once there's little room left for memory or tasks, it fills the engine and saves a file of its own.
// Take it out once Herdr fixes #1681, #1578 and #1643: this file and its test, fresh-engine.mjs and its test, and the lines that name
// them in shared/motion.js, mods/tc-side/main.js, install.sh and install-mods.sh. `filter` and `find` below stay until its engine frees what
// they turn down.

import { appHome, readTextFile, window, writeTextFile } from "herdr";
import { anySending } from "./doc-answers.js";
import { anyFixing } from "./failures.js";
import { isTyping } from "./keep-typing.js";
import { changesSending } from "./panel-tab.js";

const MB = 1 << 20,
  ONE = 4, // MB
  FREE = 9, // Of those, what's given back so the panels still draw until the new engine is there: 36MB, so it's six sevenths full.
  GOOD_MS = 45_000; // An older ask is from an install that gave up.
// The engine clears what isn't used once it holds half as much again as was left the last time, so from 171MB in use for good on it never
// does again and every panel fails within minutes. An install adds up to 18. Since it's cleared long before that point (clearing.js), what's
// free says little of how much is in use for good, so what its last clearing left counts as well. Counting loads can't tell: with your own docs
// and log in them they hold twice what a tidy private window does.
const KEPT = 150, // MB, or a clearing that didn't work,
  LOW = 40, // or no more than this free. Then it starts afresh once nobody has moved the pointer for a while or has words in a box or on their way, since the panels blink,
  LAST = 16, // and with this little left, at once.
  STILL_MS = 60_000,
  AGAIN_MS = 600_000; // Where a new engine didn't come of it, or it was full as soon as it had loaded.
// Herdr also refuses the 1025th thing our panels wait for, and then none of them can load or read. At rest they wait for about 160.
// With no room for this many more at two looks in a row it's a leak, not a moment's work, and there's still room to save the file.
const ROOM = 300,
  LAST_ROOM = 60, // With no room for even these it's at once, as with memory, since soon it couldn't save the file either.
  COUNT_MS = 60_000;

// Up to 0.1.21 the engine never frees what a filter or find on `map.values()`, a set or any other iterator turns down. As such an engine is
// dropped it finds that still there and ends Herdr's whole window, as on 2026-12-26 (guide/code.md, "What ends the whole window"). So both are
// made of steps that free what they pass. For every panel, and before any draws, since this file loads with the first one.
const steps = globalThis.Iterator?.prototype;
if (steps) {
  steps.filter = function (keep) {
    return this.flatMap((one, at) => (keep(one, at) ? [one] : []));
  };
  steps.find = function (is) {
    let at = 0;
    for (const one of { [Symbol.iterator]: () => this }) if (is(one, at++)) return one;
  };
}

// Every panel's own copy of this file adds one as it loads. A new engine starts without it. One from before the lines above has no `sound`: it may
// hold such things already, so nothing here may have it dropped.
const all = (globalThis.tcEngine ??= {
  id: Math.random().toString(36).slice(2, 10),
  loads: 0,
  told: 0,
  held: [],
  busy: 0,
  sound: true,
});
all.loads += 1;

const fill = () => {
  try {
    for (;;) all.held.push(new ArrayBuffer(ONE * MB));
  } catch {
    all.held.length = Math.max(0, all.held.length - FREE);
  }
};

// A buffer that's thrown away at once, before anything else is made: with it still there, a clearing would count it as in use.
const fits = (mb) => {
  try {
    new ArrayBuffer(mb * MB);
    return true;
  } catch {
    return false;
  }
};
const hasRoom = (cx, room) => {
  const made = [];
  try {
    while (made.length < room) made.push(cx.timer.after(1, () => {}));
  } catch {} // Refused: that's what is asked here.
  for (const one of made) one.cancel();
  return made.length === room;
};
const isCrowded = (cx, now) => {
  if (now - (all.countedAt ?? -Infinity) >= COUNT_MS) {
    const short = !hasRoom(cx, ROOM);
    Object.assign(all, { countedAt: now, short, crowded: short && all.short });
  }
  return all.crowded && !hasRoom(cx, ROOM); // It may be over since.
};
const isNearlyFull = ({ left, over } = globalThis.tcClearing ?? {}) => Boolean(over) || left >= KEPT || !fits(LOW);
const isTight = (cx, now) => {
  const at = JSON.stringify(globalThis.window?.mouse_position?.() ?? null);
  if (at !== all.pointer) Object.assign(all, { pointer: at, movedAt: now });
  if (now - (all.ownAt ?? -Infinity) < AGAIN_MS) return false;
  if (!hasRoom(cx, LAST_ROOM)) return true;
  if (!isCrowded(cx, now) && !isNearlyFull()) return false;
  if (!fits(LAST)) return true;
  const isBusy = isTyping() || anySending() || changesSending() || anyFixing();
  return !isBusy && (window()?.active === false || now - all.movedAt >= STILL_MS);
};

const save = async (path, what) => writeTextFile(path, `${JSON.stringify(what)}\n`, await readTextFile(path));

// The sidebar's foot looks every other second. It says how much has piled up, and does what the installer asks for.
export async function tendEngine(cx, now = Date.now()) {
  if (now - all.busy < GOOD_MS) return; // A reload strands a look under way, so one that old is over.
  all.busy = now;
  try {
    const app = appHome();
    if (all.told !== all.loads) {
      const { id, loads, sound } = all;
      await save(`${app}/panel-engine.json`, { id, loads, sound });
      all.told = loads;
    }
    if (!all.sound) return;
    const asked = JSON.parse((await readTextFile(`${app}/panel-engine-ask.json`)) ?? "{}");
    // Each engine starts with none of what the one before knew, so when the last one began is read from what began it.
    const began = `${app}/mods/tc-side/engine.json`;
    if (isTight(cx, now) && !(now - JSON.parse((await readTextFile(began)) ?? "{}").at < AGAIN_MS)) all.ownAt = now;
    if (!(asked.id === all.id && now - asked.at < GOOD_MS) && !(now - all.ownAt < GOOD_MS)) {
      all.held.length = 0; // Nobody waits for it anymore, and an engine left full would fail.
      return;
    }
    if (!all.held.length) fill();
    // Saved in the sidebar's own folder, which reloads it. Written again at each look until that has worked.
    await save(began, { after: all.id, at: now });
  } catch (e) {
    console.log(`The panels' script engine couldn't be looked after: ${e?.message ?? e}`);
  } finally {
    all.busy = 0;
  }
}
