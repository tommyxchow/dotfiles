// The installer's step before the Herdr app's panels change: run-js herdr-app/read-ahead.mjs <app folder> <panel>=<folder of its new pieces>...
// Has the panels on screen read the new code first, a piece at a time (shared/read-ahead.js), and waits until they have: a few seconds. The
// pieces have to be in the panels' folders already. It prints which panels those are, one per line, and always ends well, since without it an
// update only stops the window for longer.

import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isOpen } from "./fresh-engine.mjs";

const BEGIN_MS = 5000, // The sidebar looks every other second. One from before it could do this never answers.
  WAIT_MS = 20_000; // Every piece of the panels on screen takes about four.

export async function readAhead(app, of, { open = isOpen, rest = sleep, clock = Date.now } = {}) {
  if (!Object.keys(of).length || !(await open(app))) return [];
  const ask = join(app, "panel-pieces-ask.json"),
    at = clock();
  const says = () => {
    try {
      const said = JSON.parse(readFileSync(join(app, "panel-pieces.json"), "utf8"));
      return said.at === at ? said : null;
    } catch {
      return null;
    }
  };
  try {
    writeFileSync(ask, JSON.stringify({ at, of }));
    for (;;) {
      await rest(200);
      const said = says(),
        gone = clock() - at;
      if (said?.done) return said.on;
      if (gone >= (said ? WAIT_MS : BEGIN_MS)) return said?.on ?? [];
    }
  } finally {
    rmSync(ask, { force: true });
  }
}

if (process.argv[1] && basename(process.argv[1]) === "read-ahead.mjs") {
  const [app, ...panels] = process.argv.slice(2);
  try {
    const of = Object.fromEntries(
      panels.map((one) => {
        const [, mod, folder] = /^([^=]+)=(.+)$/.exec(one);
        return [mod, readdirSync(folder).sort()];
      }),
    );
    for (const mod of await readAhead(app, of)) console.log(mod);
  } catch (e) {
    console.error(
      `  NOTE  the panels' new code couldn't be read ahead, so Herdr's window stops for a moment longer: ${e.message}`,
    );
  }
}
