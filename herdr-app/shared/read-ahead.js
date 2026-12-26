// Reads an update's code before it goes in, a piece at a time, so the update finds it read (herdr-app/pieces.mjs says why).
//
// The installer puts the new pieces in and asks (herdr-app/read-ahead.mjs). The sidebar is always there, so it reads for every panel on
// screen, through the way in that each panel's main.js leaves. It says how far it is, and the installer waits for that a few seconds.

import { appHome, readTextFile, writeTextFile } from "herdr";

const REST_MS = 60, // Between two pieces, for a few frames in between.
  LATE_MS = 3000, // A panel that's closed never answers.
  GOOD_MS = 30_000, // An older ask is from an install that gave up.
  KEPT_MS = 120_000; // What was read for an update that hasn't gone in yet.
const pieces = () => globalThis.tcPieces;

// Those of no panel that's here are of no use anymore, and they'd fill the memory all panels share.
function dropOld({ made, of }) {
  const used = new Set(Object.values(of).flatMap(({ names }) => names));
  for (const name of made.keys()) if (!used.has(name)) made.delete(name);
}

// The sidebar's foot looks every other second.
export async function tendPieces(cx, now = Date.now()) {
  const all = pieces();
  if (!all || now - (all.busy ?? -Infinity) < GOOD_MS) return; // A reload strands a look under way, so one that old is over.
  all.busy = now;
  try {
    const app = appHome(),
      { at, of } = JSON.parse((await readTextFile(`${app}/panel-pieces-ask.json`)) ?? "{}");
    if (!of || at === all.did || now - at >= GOOD_MS) {
      if (now - (all.readAt ?? 0) >= KEPT_MS) dropOld(all);
      return;
    }
    const on = [], // The panels that could be read for, so those that are here.
      say = async (done) => {
        const file = `${app}/panel-pieces.json`;
        await writeTextFile(file, `${JSON.stringify({ at, done, on })}\n`, await readTextFile(file));
      };
    all.did = at;
    all.readAt = now;
    await say(false);
    // The sidebar first, since it's always on screen.
    for (const [mod, names] of Object.entries(of).sort(
      ([a], [b]) => Number(b === "tc-side") - Number(a === "tc-side"),
    )) {
      if (!all.of[mod]) continue;
      let missing = names.filter((name) => !all.made.has(name));
      for (const name of missing) {
        const piece = await Promise.race([all.of[mod].read(name), cx.sleep(LATE_MS)]).catch(() => null);
        if (!piece) break; // The rest of that panel is read as it opens again.
        all.made.set(name, piece);
        missing = missing.slice(1);
        await cx.sleep(REST_MS);
      }
      if (missing.length) {
        delete all.of[mod]; // Its main.js puts it back as it opens.
        continue;
      }
      on.push(mod);
      await say(false); // The installer may not wait for the last of them.
    }
    await say(true);
  } catch (e) {
    console.log(`An update's code couldn't be read ahead: ${e?.message ?? e}`);
  } finally {
    all.busy = undefined;
  }
}
