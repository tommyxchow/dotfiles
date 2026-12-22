// Only ever in a private window, where try.sh puts it: keeps the window's links out of the
// person's browser. Herdr runs every mod in one JavaScript world, and each mod's
// cx.open_url goes through the function swapped here, so no mod has code of its own for it.
// Herdr doesn't document it, so `ready` is written only once it was there to swap, and
// try.sh wait closes a window without it.
//
// In <dir>/home/try-safe: opened.log has an address on each line.

import { appHome, writeTextFile } from "herdr";

const SWAPPED = ["__open_url"];

export function guard(world = globalThis) {
  if (world.__trySafe) return world.__trySafe;
  const missing = SWAPPED.filter((name) => typeof world[name] !== "function");
  if (missing.length) throw new Error(`try-safe: Herdr no longer has ${missing.join(", ")}, so links here would be real`);
  const opened = [];
  let last = Promise.resolve();
  // One at a time, so an older write never lands on a newer one.
  const write = (name, text) => (last = last.then(() => writeTextFile(`${appHome()}/try-safe/${name}`, text)).catch((error) => console.log(`try-safe: can't write ${name}: ${error?.message ?? error}`)));
  const open = (what) => { opened.push(String(what)); write("opened.log", `${opened.join("\n")}\n`); };

  world.__open_url = (url) => {
    // The real one refuses these too, and mods say so when it does.
    if (!/^https?:\/\/[^\s/?#]/i.test(url)) throw new TypeError("cx.open_url(url) expects an absolute HTTP(S) URL with a host");
    open(url);
  };
  world.__trySafe = { open };
  write("ready", "");
  return world.__trySafe;
}
