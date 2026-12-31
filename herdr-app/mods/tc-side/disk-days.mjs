// What our own setup took on this disk at each daily count, which bin/disk-care.mjs writes. It's here because a private window has a copy of
// tc-side without bin.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const DAY = 864e5;
export const daysFile = (home = homedir()) => join(home, ".local", "state", "disk-care", "days.jsonl");
export function daysIn(home) {
  let text = "";
  try {
    text = readFileSync(daysFile(home), "utf8");
  } catch (error) {
    // Any other fault isn't an empty file, or the next count would begin the year again.
    if (error.code !== "ENOENT") throw error;
  }
  return text.split("\n").flatMap((line) => {
    try {
      const day = JSON.parse(line);
      return day?.kinds ? [day] : [];
    } catch {
      return []; // Cut off by a full disk.
    }
  });
}

// The last count, with how much each kind and all of it changed since the one nearest a week before, or null.
export function lastCount(home) {
  const days = daysIn(home),
    last = days.at(-1);
  if (!last) return null;
  const all = (day) => Object.values(day.kinds).reduce((sum, bytes) => sum + bytes, 0),
    // A cut one says less than there was.
    before = days.filter((day) => last.at - day.at >= 6 * DAY && !day.cut?.length).at(-1),
    change = (now, was) => (before && !last.cut?.length ? now - was : null);
  return {
    ...last,
    all: all(last),
    week: change(all(last), before && all(before)),
    weeks: Object.fromEntries(
      Object.entries(last.kinds).map(([id, bytes]) => [id, change(bytes, before?.kinds[id] ?? 0)]),
    ),
  };
}
