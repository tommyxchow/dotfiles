// Only ever in a private window, where try.sh puts it: keeps the window's links and copies out of the
// person's browser and clipboard. Herdr runs every mod in one JavaScript world, and each mod's
// cx.open_url and copy go through the functions swapped here, so no mod has code of its own for it.
// Herdr doesn't document those, so `ready` is written only once all of them were there to swap, and
// try.sh wait closes a window without it.
//
// In <dir>/home/try-safe: opened.log has an address on each line, copied.txt is the last copy, and told.txt has each notification
// the system would have shown.

import { appHome, writeTextFile } from "herdr";

const SWAPPED = ["__open_url", "__clipboard_write_text", "__clipboard_read_text", "__host_async_call"];
// Herdr puts only words on the clipboard, so a mod copies a picture with one of the system's own tools.
const TOOL = /(?:^|[\\/])(?:powershell|pwsh|osascript|pbcopy|clip)(?:\.exe)?$/i,
  COPIES = /Clipboard\]::Set|Set-Clipboard|NSPasteboard|set the clipboard/i,
  OPENS = /Invoke-Item/, // A file handed to its usual program (shared/open-file.js), which would come up on the person's screen too.
  TELLS = /ToastNotification|display notification/i; // The system's own notifications, which would come up on the person's screen.

// How much longer everything a panel reads takes, so what shows while it loads can be seen (win.mjs's `hold`). It's kept, so it also
// goes for what's read right after a start. A program that writes is held with the rest, since nothing here tells it from one that reads,
// but no key, label or file a panel writes itself.
const HELD = "hold",
  READS = /^(?:exec|readTextFile)$/,
  ASKS = /^(?:get|read|ls|machine)$/; // Of `hc`.
let held = 0,
  later = null; // Only a view can wait in Herdr, so main.js hands this over.
export function holds(wait) {
  later = wait;
  hold(localStorage.getItem(HELD));
}
export function hold(seconds) {
  held = 1000 * (Number(seconds) || 0);
  localStorage.setItem(HELD, String(held / 1000));
}

export function guard(world = globalThis) {
  if (world.__trySafe) return world.__trySafe;
  const missing = SWAPPED.filter((name) => typeof world[name] !== "function");
  if (missing.length)
    throw new Error(`try-safe: Herdr no longer has ${missing.join(", ")}, so links and copies here would be real`);
  const opened = [],
    told = [];
  let copied,
    last = Promise.resolve();
  // One at a time, so an older write never lands on a newer one.
  const write = (name, text) =>
    (last = last
      .then(() => writeTextFile(`${appHome()}/try-safe/${name}`, text))
      .catch((error) => console.log(`try-safe: can't write ${name}: ${error?.message ?? error}`)));
  const open = (what) => {
    opened.push(String(what));
    write("opened.log", `${opened.join("\n")}\n`);
  };
  const copy = (words) => {
    copied = String(words);
    write("copied.txt", copied);
  };

  world.__open_url = (url) => {
    // The real one refuses these too, and mods say so when it does.
    if (!/^https?:\/\/[^\s/?#]/i.test(url))
      throw new TypeError("cx.open_url(url) expects an absolute HTTP(S) URL with a host");
    open(url);
  };
  world.__clipboard_write_text = copy;
  world.__clipboard_read_text = () => copied;
  const real = world.__host_async_call,
    // What Herdr gives back goes on as it is, since a folder's watch has a `cancel` of its own.
    call = (from, name, ...args) =>
      held && later && (READS.test(name) || (name === "hc" && ASKS.test(args[0]?.[0])))
        ? later(held).then(() => real(from, name, ...args))
        : real(from, name, ...args);
  // What a program that would reach the person's screen or clipboard gives here, or null for any other.
  const keeps = (program, args = []) => {
    const has = (what) => TOOL.test(program) && args.some((arg) => what.test(arg));
    if (/(?:^|[\\/])(?:pbcopy|clip)(?:\.exe)?$/i.test(program) || has(COPIES))
      copy(`[a picture, or words, copied by ${program}]`);
    else if (/^(?:open|explorer(?:\.exe)?)$/.test(program) || has(OPENS)) open(args.at(-1));
    else if (has(TELLS)) {
      told.push(JSON.stringify(args));
      write("told.txt", `${told.join("\n")}\n`);
    } else return null;
    return Promise.resolve({ code: 0, stdout: "", stderr: "" });
  };
  world.__host_async_call = (from, name, ...args) =>
    (from === "herdr" && name === "exec" && keeps(args[0], args[1])) || call(from, name, ...args);
  world.__trySafe = { open, keeps };
  write("ready", "");
  return world.__trySafe;
}
