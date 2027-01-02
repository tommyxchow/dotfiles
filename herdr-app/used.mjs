#!/usr/bin/env node
// Prints what you use in Herdr, from the numbers shared/use-count.js keeps on this computer:
//
//   node herdr-app/used.mjs [days]     the list for the last 7 days, or that many
//   node herdr-app/used.mjs off | on   stops the counting, or starts it again
//
// It suggests and you decide: a glance isn't counted, nor a keyboard shortcut, and a thing you rarely see can still matter.
// HERDR_APP_HOME reads or switches a private window's, as with every other Herdr command.

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOWN, PANELS, PARTS, PLACES, wordsOf } from "./shared/part-names.js";
import { dayFrom } from "./shared/format.js";

const MOST = 10,
  OFTEN = 3, // Fewer than this says nothing about a habit.
  SHARE = 1 / 3,
  ENOUGH = 5; // Days with numbers, before a part nobody touched says anything.

// The days up to now, a day being from 5am, as in the files' names.
export function daysTo(now, many) {
  const at = new Date(dayFrom(now));
  return Array.from({ length: many }, (_, i) => {
    const day = new Date(at.getFullYear(), at.getMonth(), at.getDate() - i),
      two = (n) => String(n).padStart(2, "0");
    return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
  });
}
// A day keeps the names its presses were counted under, so a part that got a new one has both here. Each can go two months after its date.
const RENAMED = [
  [/tc-side town-again$/, "tc-side shipped-again"], // 2026-12-25, before town- below
  [/ pick-\*-change$/, " pick-*"],
  [/tc-docs zoomed-whole$/, "tc-docs zoomed-comment"],
  ["tc-side town-", "tc-side hills-"], // 2026-12-31
  [" aa-button", " page-menu-button"], // 2026-12-31
  [/tc-docs clip$/, "tc-docs clip-*"],
  [/tc-docs view-(day|kind)$/, "tc-pane view-$1"],
  [/tc-docs front-day$/, "tc-docs front-hours"],
  [/tc-docs (agents|activity|commits)-more$/, "tc-docs $1-name"], // 2027-01-01
];
const nameNow = (name) => RENAMED.reduce((so, [was, is]) => so.replace(was, is), name);
export function sumOf(days) {
  const sum = {};
  for (const day of days)
    for (const [group, names] of Object.entries(day))
      for (const [was, by] of Object.entries(names)) {
        const name = nameNow(was);
        (sum[group] ??= {})[name] = (sum[group][name] ?? 0) + by;
      }
  return sum;
}

const time = (seconds) =>
  seconds < 60 ? `${seconds}s` : seconds < 3600 ? `${Math.round(seconds / 60)}m` : `${(seconds / 3600).toFixed(1)}h`;
const plural = (many, one, more = `${one}s`) => `${many} ${many === 1 ? one : more}`;
const byMost = (names = {}) => Object.entries(names).sort(([, a], [, b]) => b - a);
const called = (part) => {
  const words = wordsOf(part);
  return words && `${words} (${PANELS[part.split(" ")[0]]})`;
};

// `counted` is how many of the days have numbers, and `first` the first day there ever was one.
export function listOf(sum, { days, counted, first }) {
  const { pressed = {}, right = {}, middle = {}, rested = {}, opened = {}, seconds = {}, left = {}, way = {} } = sum,
    out = [
      `What you used in Herdr over the last ${plural(days, "day")}, counted on ${counted} of them${first ? `, since ${first}` : ""}.`,
    ];
  const section = (title, lines) => lines.length && out.push("", title, ...lines.map((line) => `  ${line}`));

  section(
    "USED A LOT: make these faster first",
    byMost(sumOf([{ pressed }, { pressed: right }, { pressed: middle }]).pressed)
      .filter(([part, by]) => by >= OFTEN && called(part))
      .slice(0, MOST)
      .map(([part, by]) => `${String(by).padStart(5)}  ${called(part)}`),
  );
  section(
    "WHERE YOU WERE",
    byMost(seconds)
      .filter(([place]) => PLACES[place])
      .map(([place, by]) => {
        const from = byMost(way).find(
          ([one, times]) =>
            one.startsWith(`${place} < `) &&
            times >= OFTEN &&
            times * 2 >= (opened[place] ?? 0) &&
            called(one.split(" < ")[1]),
        );
        return `${time(by).padStart(5)}  ${PLACES[place]}, ${plural(opened[place] ?? 0, "visit")}${from ? `, mostly from: ${called(from[0].split(" < ")[1])}` : ""}`;
      }),
  );
  // A press on a panel's button that's taken back can be both, and it was one mistake.
  const back = {};
  for (const group of [sum.undone ?? {}, sum.back ?? {}])
    for (const [part, by] of Object.entries(group)) back[part] = Math.max(back[part] ?? 0, by);
  const often = ([, by, of]) => by >= OFTEN && by / of >= SHARE;
  section("LEFT RIGHT AWAY: may not give what you came for", [
    ...byMost(left)
      .map(([place, by]) => [PLACES[place], by, opened[place] ?? by])
      .filter(often)
      .map(([place, by, of]) => `${place}: left within 7 seconds on ${by} of ${plural(of, "visit")}`),
    ...byMost(back)
      .map(([part, by]) => [called(part), by, pressed[part] ?? by])
      .filter((one) => one[0] && often(one))
      .map(([part, by, of]) => `${part}: taken back within 7 seconds on ${by} of ${plural(of, "press", "presses")}`),
  ]);

  if (counted < ENOUGH)
    out.push(
      "",
      `NEVER TOUCHED: too early to say. It takes ${ENOUGH} days with counts, and there ${counted === 1 ? "is" : "are"} ${counted}.`,
    );
  else
    section(
      "NEVER TOUCHED: drop it, or make it easier to find",
      Object.entries(untouched(pressed, right, middle, rested)).map(
        ([panel, words]) => `${panel}: ${words.join("; ")}`,
      ),
    );
  section(
    "PRESSED, BUT WITH NO NAME YET (herdr-app/shared/part-names.js)",
    byMost(sum.unnamed).map(([panel, by]) => `${String(by).padStart(5)}  ${PANELS[panel] ?? "Another panel"}`),
  );
  out.push(
    "",
    "Not counted: a glance, a keyboard shortcut, and anything Herdr draws itself, like a terminal. Something rare can still matter, like an error.",
    "Time stops 3 minutes after your last press, scroll or pointer move, and typing or scrolling in a session isn't seen, so that time comes out short.",
  );
  return out.join("\n");
}

// A panel can give a shared key a different meaning. Count it where it was used, including aliases with the same words.
export function untouched(...groups) {
  const touched = new Set(groups.flatMap(Object.keys)),
    shared = new Set(),
    never = {};
  for (const part of touched) {
    const key = part.slice(part.indexOf(" ") + 1);
    if (wordsOf(part) === (PARTS.any[key] ?? DOWN.any[key])) shared.add(key);
  }
  for (const panel of new Set([PARTS, DOWN].flatMap(Object.keys))) {
    const lines = [PARTS, DOWN].flatMap((table) => Object.entries(table[panel] ?? {})),
      was = ([key]) => (panel === "any" ? shared.has(key) : touched.has(`${panel} ${key}`)),
      used = new Set(lines.filter(was).map(([, words]) => words)),
      rest = new Set(lines.map(([, words]) => words).filter((words) => !used.has(words)));
    if (rest.size) never[PANELS[panel] ?? "In more than one panel"] = [...rest];
  }
  return never;
}

export function folder(env = process.env) {
  return env.HERDR_APP_HOME ? join(env.HERDR_APP_HOME, "herdr-used") : join(homedir(), ".local/state/herdr-used");
}
// Whether Herdr took it, which is what it keeps itself says.
async function switched(to) {
  try {
    execFileSync("herdr-app", ["do", `tc-tabs.count=${to}`], { stdio: "ignore" });
    const kept = join(process.env.HERDR_APP_HOME ?? join(homedir(), ".config/herdr-app"), "shared.json");
    for (let tries = 0; tries < 20; tries++) {
      if (JSON.parse(readFileSync(kept, "utf8"))["tc.count"] === to) return true;
      await new Promise((done) => setTimeout(done, 100));
    }
  } catch {}
  return false;
}
export function read(from, wanted) {
  let names;
  try {
    names = readdirSync(from);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { days: [], first: null };
  }
  const all = names.flatMap((name) => /^(\d{4}-\d\d-\d\d)\.json$/.exec(name)?.[1] ?? []).sort(),
    days = all
      .filter((day) => wanted.includes(day))
      .flatMap((day) => {
        try {
          return [JSON.parse(readFileSync(join(from, `${day}.json`), "utf8"))];
        } catch {
          return []; // Being written, or cut off.
        }
      });
  return { days, first: all[0] ?? null };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [said = "7", ...more] = process.argv.slice(2);
  if (more.length || !/^(on|off|[1-9]\d{0,3})$/.test(said)) {
    console.error("usage: node herdr-app/used.mjs [days | on | off]");
    process.exit(2);
  }
  if (said === "on" || said === "off") {
    if (!(await switched(said))) {
      console.error("Herdr didn't take it. It has to be open, with the row of tabs in its layout.");
      process.exit(1);
    }
    console.log(said === "on" ? "Counting what you use." : "Stopped counting. What was counted stays in its files.");
  } else {
    const { days, first } = read(folder(), daysTo(Date.now(), Number(said)));
    console.log(
      days.length
        ? listOf(sumOf(days), { days: Number(said), counted: days.length, first })
        : `Nothing has been counted in the last ${plural(Number(said), "day")}.`,
    );
  }
}
