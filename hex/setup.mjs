#!/usr/bin/env run-js
// Gives a new computer my Hex dictation settings and words, from setup.json beside it.
// Run it once Hex is open: run-js hex/setup.mjs
//
// A setting is changed only while it still has one of Hex's own defaults, so one picked in Hex's
// window stays. The exception is a switch turned off by hand, which looks the same as one never
// turned on. That is why docs/resync.md runs this once per computer and the installer never does.
// Words are only ever added. This repo is public, so setup.json holds general tool words only.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const { settings, launchAtLogin, words } = JSON.parse(readFileSync(new URL("setup.json", import.meta.url), "utf8"));

// On a Mac, `hex` is on PATH only when Homebrew installed it.
const PLACES =
  process.platform === "win32"
    ? [join(process.env.APPDATA ?? "", "hex/bin/hex.com")]
    : ["hex", "/Applications/Hex.app/Contents/MacOS/hex"];

let failed = false,
  changed = false;
const say = (line) => console.log(`  ${line}`);
const stop = (line, code) => {
  say(line);
  process.exit(code);
};

// Hex's JSON reply, which names what went wrong when it refuses.
function hex(...args) {
  for (const place of PLACES) {
    const run = spawnSync(place, [...args, "--json"], { encoding: "utf8", windowsHide: true });
    if (run.error?.code === "ENOENT") continue;
    if (run.status === 3)
      stop(
        `Hex isn't running, so ${changed ? "the rest wasn't set up" : "nothing was changed"}. Open it and run this again.`,
        1,
      );
    try {
      return JSON.parse(run.stdout);
    } catch {}
    return { status: "error", message: run.error?.message ?? (run.stderr.trim() || "Hex gave no answer") };
  }
  stop("Hex isn't installed here, so there is nothing to set up.", 0);
}

function change(what, ...args) {
  const reply = hex(...args);
  if (reply.status === "error") {
    failed = true;
    say(`FAILED  ${what || args[0]}: ${reply.message}`);
  } else if (reply.changed) {
    changed = true;
    if (what) say(`changed  ${what}`);
  }
  return reply;
}

const list = hex("settings", "list");
if (list.status === "error") stop(`FAILED  couldn't read Hex's settings: ${list.message}`, 1);
const live = new Map(list.settings.map((setting) => [setting.key, setting]));

for (const [key, { value, default: fresh }] of Object.entries(settings)) {
  const untouched = fresh?.[process.platform] ?? fresh;
  const now = live.get(key);
  if (!now?.writable) say(`skipped  ${key}: this Hex doesn't have it`);
  else if (now.value === untouched) change(`${key}: ${now.value} -> ${value}`, "settings", "set", key, String(value));
  else if (now.value !== value) say(`kept  ${key}: ${now.value}, picked on this computer (setup.json has ${value})`);
}
// Hex's own words, since the system can still hold this back, like a Mac that waits for approval.
if (launchAtLogin) {
  const reply = change("", "launch-at-login", "on");
  if (reply.status !== "error" && (reply.changed || !/ is on$/.test(reply.message))) say(reply.message);
}
for (const [word, soundsLike] of Object.entries(words)) {
  change(
    `word: ${word}`,
    "vocabulary",
    "add",
    word,
    ...(soundsLike.length ? ["--sounds-like", soundsLike.join(",")] : []),
  );
}

if (!changed && !failed) say("Hex: nothing to change");
process.exitCode = failed ? 1 : 0;
