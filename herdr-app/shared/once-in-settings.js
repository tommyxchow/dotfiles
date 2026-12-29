// Choices that were under Settings > Look until December 2026 and are made on the page itself now, in Herdr's shared state,
// so every mod has one at once and it's there after a restart. Herdr keeps what was picked in settings.json even once the
// layout has no such choice, so it's taken over from there once, and one made on the page meanwhile stands.

import { appHome, readTextFile } from "herdr";
import { setShared, shared } from "./one-read.js";
import { toldKept } from "./tell.js";

// `from` makes what's kept under `key` of the choices settings.json has for the shown layout.
export async function takeOver(key, from) {
  if (toldKept(key, shared)) return;
  try {
    const all = JSON.parse((await readTextFile(`${appHome()}/settings.json`)) ?? "{}");
    if (!toldKept(key, shared)) setShared(key, from(all.layouts?.[shared("layout")] ?? {}));
  } catch (e) {
    console.log(
      `tc-docs: what was picked in Settings for ${key} couldn't be read, so it's tried again next time: ${e?.message ?? e}`,
    );
  }
}
