// All panels run in one script engine of 256MB, and every load of a panel's code stays in it until the engine is replaced, so installs
// fill it until every panel fails (docs/mods.md, "Every load of a panel's code stays in memory"). Herdr starts a new one by itself only
// when a panel on screen reloads while the engine is three quarters full, so this gets there on purpose: asked by the installer
// (fresh-engine.mjs), or once there's little room left, it fills the engine and saves a file of its own.
// Take it out once Herdr fixes #1681, #1578 and #1643: this file and its test, fresh-engine.mjs and its test, and the lines that name
// them in shared/motion.js, mods/tc-side/main.js and install.sh.

import { appHome, readTextFile, window, writeTextFile } from "herdr";
import { isTyping } from "./keep-typing.js";

const MB = 1 << 20,
  ONE = 4, // MB
  FREE = 9, // Of those, what's given back so the panels still draw until the new engine is there: 36MB, so it's six sevenths full.
  GOOD_MS = 45_000; // An older ask is from an install that gave up.
// The engine clears what isn't used once it holds half as much again as was left the last time. With under 40MB free after that, 144MB
// or more is in use for good, and from 171 on it never clears again and every panel fails within minutes. Counting loads can't
// tell: with your own docs and log in them they hold twice what a tidy private window does.
const LOW = 40, // MB. Then it starts afresh once nobody has moved the pointer for a while or has words in a box, since the panels blink,
  LAST = 16, // and with this little left, at once.
  STILL_MS = 60_000,
  AGAIN_MS = 600_000; // Where a new engine didn't come of it, or it was full as soon as it had loaded.

// Every panel's own copy of this file adds one as it loads. A new engine starts without it.
const all = (globalThis.tcEngine ??= {
  id: Math.random().toString(36).slice(2, 10),
  loads: 0,
  told: 0,
  held: [],
  busy: 0,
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
const isTight = (now) => {
  const at = JSON.stringify(globalThis.window?.mouse_position?.() ?? null);
  if (at !== all.pointer) Object.assign(all, { pointer: at, movedAt: now });
  if (now - (all.ownAt ?? -Infinity) < AGAIN_MS || fits(LOW)) return false;
  return !fits(LAST) || (!isTyping() && (window()?.active === false || now - all.movedAt >= STILL_MS));
};

const save = async (path, what) => writeTextFile(path, `${JSON.stringify(what)}\n`, await readTextFile(path));

// The sidebar's foot looks every other second. It says how much has piled up, and does what the installer asks for.
export async function tendEngine(now = Date.now()) {
  if (now - all.busy < GOOD_MS) return; // A reload strands a look under way, so one that old is over.
  all.busy = now;
  try {
    const app = appHome();
    if (all.told !== all.loads) {
      const { id, loads } = all;
      await save(`${app}/panel-engine.json`, { id, loads });
      all.told = loads;
    }
    const asked = JSON.parse((await readTextFile(`${app}/panel-engine-ask.json`)) ?? "{}");
    // Each engine starts with none of what the one before knew, so when the last one began is read from what began it.
    const began = `${app}/mods/tc-side/engine.json`;
    if (isTight(now) && !(now - JSON.parse((await readTextFile(began)) ?? "{}").at < AGAIN_MS)) all.ownAt = now;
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
