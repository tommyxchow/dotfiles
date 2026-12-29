// What goes wrong while one of our panels draws, kept in one file for HQ (hq-wait.sh tells it of a new one), since Herdr shows its
// bar for a moment and keeps nothing. Every panel draws through motion.js, which says so here. Herdr runs all of them in one script
// engine, so they share one list, and the sidebar's foot writes it (tc-side/main.js).
// It never has what a doc or a chat says: of a message only words of code are kept, and of what was being drawn only its kind.
// What isn't here: an error in a press, a timer, a task or a row of a virtual list (the files in Files and Changes, and a diff's
// lines), which Herdr only prints, and a panel that couldn't start at all, which `herdr-app status` lists while it lasts.

import { appHome, home, readTextFile, writeTextFile } from "herdr";

const MOST = 50,
  SHOWN = 8,
  DAYS = 14,
  DAY_MS = 24 * 60 * 60_000;
const STARTS = 5; // The hour a day starts at, as the retro's do.
export function dayOf(at) {
  const day = new Date(at);
  day.setHours(day.getHours() - STARTS);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}
export const CUT = "stopped at Herdr's 50ms limit for one draw";
// `by` is what the file doesn't have yet, and `saving` what a write that began at `since` is adding to it.
const all = (globalThis.tcErrors ??= { by: new Map(), saving: null, since: 0 });
const DEAD_MS = 10_000; // A reload of a panel strands what it was waiting for, so a write this old never ends.

const slashed = (path) => path.replace(/\\/g, "/");
// A window of its own, like a test's, keeps its own file beside its settings.
export const errorFile = () => {
  const app = slashed(appHome()),
    own = slashed(home());
  return app === `${own}/.config/herdr-app` ? `${own}/.local/state/herdr-errors.jsonl` : `${app}/herdr-errors.jsonl`;
};

// The lines of a trace that are ours, as "draw (mods/tc-side/inbox.js:1971)".
export const traceOf = (stack) =>
  String(stack ?? "")
    .split("\n")
    .flatMap((line) => {
      const at = /(?:at\s+)?([\w$.<>]*)[\s(@]*[^\s(@]*?((?:mods|shared)[\\/][\w\\/.-]+\.js)(?:\?v=\d+)?(:\d+)/.exec(
        line.trim(),
      ); // Herdr adds ?v= at each reload.
      return at ? [`${at[1] || "?"} (${slashed(at[2])}${at[3]})`] : [];
    })
    .slice(0, 12);
// In quotes can be anything, like a doc's words in a line that wouldn't parse, but for a name in a message about one.
const plain = (words) =>
  String(words)
    .replace(/(["'`])((?:(?!\1)[^])*)\1/g, (whole, _mark, inside) =>
      /^[\w$.]{1,40}$/.test(inside) && /property|function|defined|undefined|null/i.test(words) ? whole : "“…”",
    )
    .replace(/\s+/g, " ")
    .slice(0, 160);
// Only the first word of an id, since a folder's or a file's name can follow it.
export const kindOf = (id) => /^[a-z]+/.exec(String(id ?? ""))?.[0].slice(0, 40) ?? "";

// `shows` is what the panel had open, for a draw that was cut off and so has no trace: a line of counts and kinds, never a name. The newest
// few stay, each with its time.
export function failed({ panel, drawing, says, stack = "", shows = null }, now = Date.now()) {
  const one = { panel, drawing: kindOf(drawing), says: plain(says), trace: traceOf(stack) },
    // Where a draw was cut off is chance, so those of a panel, or of one part of it (motion.js), are one line, with what the last of them was at.
    key = [one.panel, one.says, one.trace[0]].filter(Boolean).join(" | "),
    at = new Date(now).toISOString();
  if (shows) one.trace = [`${shows} (${at})`];
  add(all.by, { key, ...once(now), ...one });
}
// Something else that's wrong with a panel, which goes in the same file (stalls.js). `says` is the same each time.
export function noted({ panel, says, trace }, now = Date.now()) {
  add(all.by, { key: `${panel} | ${says}`, ...once(now), panel, drawing: "", says, trace });
}
// `days` has how many came on each day since `counted`, for the retro.
const once = (now) => {
  const at = new Date(now).toISOString();
  return { first: at, last: at, count: 1, counted: at, days: { [dayOf(now)]: 1 } };
};
export function sumsOf(one, more) {
  const sums = { ...one };
  for (const [name, n] of Object.entries(more ?? {})) sums[name] = (sums[name] ?? 0) + n;
  return sums;
}
const oldest = (now) => dayOf(now - DAYS * DAY_MS);
export const isKept = (day, now) => day > oldest(now);
const add = (to, one) => {
  const was = to.get(one.key);
  if (!was) return to.set(one.key, one);
  const [old, late] = was.last > one.last ? [one, was] : [was, one];
  // Only what's open says something else each time.
  const trace = late.says === CUT ? [...late.trace, ...old.trace].slice(0, SHOWN) : late.trace;
  to.set(one.key, {
    ...late,
    trace,
    first: old.first,
    count: was.count + one.count,
    counted: was.counted ?? one.counted,
    days: sumsOf(was.days, one.days),
  });
};

const linesOf = (text) =>
  (text ?? "").split("\n").flatMap((line) => {
    try {
      const it = JSON.parse(line);
      return it?.key && it.last ? [it] : [];
    } catch {
      return [];
    }
  });
// Adds what's new to what the file has, which another window may have written to meanwhile.
export async function saveErrors(now = Date.now()) {
  const back = () => {
    for (const one of all.saving?.values() ?? []) add(all.by, one);
    all.saving = null;
  };
  if (all.saving && now - all.since > DEAD_MS) back();
  if (!all.by.size || all.saving) return;
  const mine = (all.saving = all.by);
  all.by = new Map();
  all.since = now;
  try {
    const path = errorFile(),
      was = await readTextFile(path), // Null when there's none. One that can't be read is tried again at the next look.
      kept = new Map(linesOf(was).map((one) => [one.key, one]));
    for (const one of mine.values()) add(kept, one);
    const lines = [...kept.values()]
      .filter(({ last }) => now - Date.parse(last) < DAYS * DAY_MS)
      .sort((a, b) => b.last.localeCompare(a.last))
      .slice(0, MOST)
      .map((one) => ({
        ...one,
        days: Object.fromEntries(Object.entries(one.days ?? {}).filter(([day]) => isKept(day, now))),
      }));
    await writeTextFile(path, `${lines.map((one) => JSON.stringify(one)).join("\n")}\n`, was);
    if (all.saving === mine) all.saving = null;
  } catch (e) {
    if (all.saving === mine) back();
    console.log(`The panels' errors couldn't be saved: ${e?.message ?? e}`);
  }
}
