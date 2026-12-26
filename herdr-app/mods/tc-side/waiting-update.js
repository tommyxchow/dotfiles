// Starts an update to the panels that waited for others to go in with (herdr-app/panels-wait.mjs, which says why and decides). It's here
// since Herdr is open whenever it matters, and a program that waited by itself would be gone with the session or a restart.

import { appHome, readTextFile } from "herdr";
import { onPc } from "./shared/where.js";

const ASKS_MS = 60_000, // The script asks Windows when a key was last pressed, which takes a second of its own.
  STILL_MS = 3 * 60_000; // Before that it can't be time, unless it's due.
let pointer = null,
  movedAt = Date.now(),
  askedAt = -Infinity;

export async function tendUpdate(now = Date.now()) {
  const at = JSON.stringify(globalThis.window?.mouse_position?.() ?? null);
  // The clock can have been put back since.
  if (at !== pointer || now < movedAt) [pointer, movedAt] = [at, now];
  if (now >= askedAt && now - askedAt < ASKS_MS) return;
  try {
    const app = appHome(),
      it = JSON.parse((await readTextFile(`${app}/panels-wait.json`)) ?? "null");
    // A private window's home can be a copy of yours, and this is about yours.
    if (!it || it.gaveUp || it.app.replaceAll("\\", "/") !== app.replaceAll("\\", "/")) return;
    if (now >= it.since && now < it.due && now - movedAt < STILL_MS) return;
    askedAt = now;
    const { code, stderr } = await onPc("node", [`${it.repo}/herdr-app/panels-wait.mjs`, "go", it.app]);
    if (code !== 0) throw new Error(stderr.trim());
  } catch (e) {
    console.log(`An update that waits couldn't be looked at: ${e?.message ?? e}`);
  }
}
