// Only ever in a private window, where try.sh puts it: keeps the window's links and copies out of the
// person's browser and clipboard. Herdr runs the window's panels in one JavaScript world, and each panel's
// cx.open_url and copy go through the functions swapped here, so no mod has code of its own for it.
// Herdr doesn't document those, so `ready` is written only once all of them were there to swap, and
// try.sh wait closes a window without it.
//
// In <dir>/home/try-safe: opened.log has an address on each line, copied.txt is the last copy, and told.txt has each notification
// the system would have shown.

import { appHome, nextCommand, readTextFile, run, writeTextFile } from "herdr";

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
  ASKS = /^(?:get|read|ls|machine)$/; // Of `hc`.
const directory = () => `${appHome()}/try-safe/`;
const readers = {
  machine: /herdr-machine\.json|(?:machine|vitals|parts)\.mjs/,
  log: /\/state\/activity\b/,
  docs: /\/docs(?:\/|$)|\/\.claude\/plans(?:\/|$)|\/state\/today\//i,
  git: /(?:^|\/)git(?:\.exe)?$|commits\.mjs/,
  reviews: /reviews\.mjs|(?:^|\/)gh(?:\.exe)?$/,
};
function heldRead(name, args) {
  if (reader) {
    if (reader === "sessions") return name === "hc" && ASKS.test(args[0]?.[0]);
    if (!["exec", "readTextFile", "readFile", "readdir"].includes(name)) return false;
    return args.flat().some((arg) => readers[reader]?.test(String(arg).replace(/\\/g, "/")));
  }
  // Reading the previous text is part of a guard write, independent of the panel's timer.
  if (name === "readTextFile") return !String(args[0]).startsWith(directory());
  return name === "exec" || (name === "hc" && ASKS.test(args[0]?.[0]));
}

let held = 0,
  reader,
  later = null; // Only a view can wait in Herdr, so main.js hands this over.
export function holds(wait) {
  later = wait;
  hold(localStorage.getItem(HELD));
}
export function hold(value) {
  const [seconds, which] = String(value ?? "").split(":");
  reader = which;
  held = 1000 * (Number(seconds) || 0);
  localStorage.setItem(HELD, String(value ?? 0));
}

// Herdr creates a missing file with null, and replaces one only given the text that's there.
// A terminal and a panel can both read the same last line. Only a refused append
// can be safely tried again: a stale copy must never replace a newer one.
const STALE = /The file changed (?:outside Herdr|while saving)/;
async function save(name, text) {
  try {
    const path = directory() + name;
    for (let attempt = 1; ; attempt++) {
      const was = name === "ready" ? null : await readTextFile(path);
      try {
        await writeTextFile(path, name === "copied.txt" ? text : (was ?? "") + text, was);
        return;
      } catch (error) {
        if (name !== "opened.log" || attempt >= 3 || !STALE.test(error?.message)) throw error;
      }
    }
  } catch (error) {
    console.log(`try-safe: can't write ${name}: ${error?.message ?? error}`);
  }
}

// Each terminal click runs in its own runtime, without the window's guard or its queue.
export const recordLink = (what) => save("opened.log", `${what}\n`);

export function guard(world = globalThis) {
  if (world.__trySafe) return world.__trySafe;
  const missing = SWAPPED.filter((name) => typeof world[name] !== "function");
  if (missing.length)
    throw new Error(`try-safe: Herdr no longer has ${missing.join(", ")}, so links and copies here would be real`);
  let copied;
  // A menu can close as soon as it copies. Herdr cancels its host calls, so only
  // the guard's nextCommand listener starts reads and writes. No content goes in a command.
  const queued = [["ready", ""]],
    pending = new Map();
  function wake() {
    try {
      run("try-safe.flush");
    } catch (error) {
      // Leave the queue intact for the next wake-up or guard reload.
      console.log(`try-safe: can't wake recorder: ${error?.message ?? error}`);
    }
  }
  function write(name, text) {
    queued.push([name, text]);
    wake();
  }
  async function listen() {
    if (queued.length) wake();
    for (;;) {
      const command = String(await nextCommand());
      if (command !== "flush") {
        hold(command.split("=")[1]);
        continue;
      }
      // Losing the guard view itself can strand a completion forever. Only that
      // file stalls until a fresh window: no timeout can tell a slow write from a lost reply.
      for (const [name, text] of queued.splice(0)) {
        const last = pending.get(name) ?? Promise.resolve();
        pending.set(
          name,
          last.then(() => save(name, text)),
        );
      }
    }
  }
  const open = (what) => write("opened.log", `${what}\n`);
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
    delayed = new Set(),
    call = (from, name, ...args) => {
      if (!held || !later || !heldRead(name, args)) return real(from, name, ...args);
      if (!delayed.has(reader)) {
        delayed.add(reader);
        write("delayed", `${reader || "all"}\n`);
      }
      return later(held).then(() => real(from, name, ...args));
    };
  // What a program that would reach the person's screen or clipboard gives here, or null for any other.
  const keeps = (program, args = []) => {
    const has = (what) => TOOL.test(program) && args.some((arg) => what.test(arg));
    if (/(?:^|[\\/])(?:pbcopy|clip)(?:\.exe)?$/i.test(program) || has(COPIES))
      copy(`[a picture, or words, copied by ${program}]`);
    else if (/^(?:open|explorer(?:\.exe)?)$/.test(program) || has(OPENS)) open(args.at(-1));
    else if (has(TELLS)) write("told.txt", `${JSON.stringify(args)}\n`);
    else return null;
    return Promise.resolve({ code: 0, stdout: "", stderr: "" });
  };
  world.__host_async_call = (from, name, ...args) =>
    (from === "herdr" && name === "exec" && keeps(args[0], args[1])) || call(from, name, ...args);
  world.__trySafe = { open, keeps, listen, holds };
  return world.__trySafe;
}
