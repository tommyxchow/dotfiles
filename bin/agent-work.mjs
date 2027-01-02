// What kind of work your agents used the most on, for Analytics (analytics.mjs, which saves it in week.json and month.json): workers, reviews, other
// helpers, HQ and your own chats, each as its share, with the one it had as many days before.
//
// usage-days.mjs already has what each session and its helpers used. All it can't tell is which helpers were reviewers, so this reads only their files,
// each again once it grew, and keeps the sums in reviews.json beside usage.json. It can be made again from those files, so a broken one is no loss.
import fs from "node:fs";
import path from "node:path";
import { dayOf } from "../herdr-app/shared/activity.js";
import { PERIODS } from "../herdr-app/shared/periods.js";
import { SAME_MS } from "../herdr-app/shared/usage.js";
import { fileLines } from "../plugins/tc/skills/hq/transcripts.mjs";
import { isReviewer } from "./model-jobs.mjs";
import { costUnits, tokensOf, windowStart } from "./token-spend.mjs";
import { nameOf, saveWhole } from "./usage-days.mjs";

const VERSION = 1,
  HOUR = 3_600_000,
  WEEK = 7 * 24 * HOUR,
  KEEP_DAYS = 2 * PERIODS.month + 1; // A month, the one before it, and the day that one's last is held against.
// Whole enough to read, and the same from one minute to the next, or the page would be drawn again for nothing.
const short = (n) => Math.round(n * 1e4) / 1e4;
const sum = (list) => list.reduce((all, n) => all + n, 0);

// The sessions that only review, by the name HQ gives them, as `token-spend trial` counts them.
export const isReviewSession = (label) => /^(retro|landed-review)$/.test(label);

function load(file) {
  try {
    const kept = JSON.parse(fs.readFileSync(file, "utf8"));
    if (kept.v === VERSION && kept.files && typeof kept.files === "object") return kept;
  } catch {
    /* Not yet, or broken. */
  }
  return { v: VERSION, files: {} };
}

// What one reviewer used on each day. A reply is several lines with one id.
function usedIn(file) {
  const days = {},
    seen = new Set();
  for (const line of fileLines(file)) {
    if (!line.includes('"usage":{')) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue; // The last one can be half written.
    }
    const { type, message } = entry,
      at = Date.parse(entry.timestamp ?? ""),
      id = message?.id ?? entry.requestId;
    if (type !== "assistant" || !message?.usage || !at || (id && seen.has(id))) continue;
    seen.add(id);
    const units = costUnits(message.model, tokensOf(message.usage), message.usage);
    if (units) days[dayOf(at)] = (days[dayOf(at)] ?? 0) + units;
  }
  return days;
}

// `files` are the transcripts there are (listTranscripts). Reads for `ms`, and at least one that's due, the newest first. Gives { days, left, unread }:
// `days` as { "2026-12-25": { session: units } }, how many bytes there still are to read, and each file with some, by when it was last written, and whether none of it
// was counted so far.
export function readReviews(dir, files, { now = Date.now(), ms = Infinity, clock = Date.now } = {}) {
  const saved = path.join(dir, "reviews.json"),
    state = load(saved),
    from = windowStart(KEEP_DAYS, now),
    first = dayOf(from),
    began = clock();
  let changed = false;
  // One whose kind isn't a reviewer's is 0, and never opened again.
  const due = files
      .filter((one) => !one.main && one.mtimeMs >= from && state.files[nameOf(one)] !== 0)
      .filter((one) => state.files[nameOf(one)]?.size !== one.size)
      .sort((a, b) => b.mtimeMs - a.mtimeMs),
    unread = [];
  let isOver = false;
  for (const one of due) {
    const { file, id, size, mtimeMs } = one;
    if (isOver) {
      const was = state.files[nameOf(one)]?.size ?? 0;
      unread.push({ at: mtimeMs, left: Math.max(1, size - was), isNew: !was });
      continue;
    }
    try {
      if (isReviewer(file)) state.files[nameOf(one)] = { id, size, days: usedIn(file) };
      // Its kind is in a file beside it, which can come a moment after.
      else if (fs.existsSync(file.replace(/\.jsonl$/, ".meta.json")) || now - mtimeMs > HOUR)
        state.files[nameOf(one)] = 0;
      else continue;
      changed = true;
    } catch {
      continue; // It can't be read just now, and the next call tries again.
    }
    isOver = clock() - began >= ms;
  }
  const known = new Set(files.map(nameOf)),
    days = {};
  for (const [name, one] of Object.entries(state.files)) {
    for (const day of Object.keys(one ? one.days : {})) if (day < first) delete one.days[day];
    // What a reviewer used counts on after its file went, until its days are too old.
    if (!known.has(name) && !(one && Object.keys(one.days).length)) {
      delete state.files[name];
      changed = true;
      continue;
    }
    for (const [day, units] of Object.entries(one ? one.days : {})) {
      days[day] ??= {};
      days[day][one.id] = (days[day][one.id] ?? 0) + units;
    }
  }
  if (changed) saveWhole(saved, JSON.stringify(state));
  return { days, left: sum(unread.map(({ left }) => left)), unread };
}

// Each day as { by, reviews, part }: what its sessions used, as { id: [own, helpers] }, how much of the helpers' was reviews, and how much of the day
// counts. `kindOf` says whose a session's own is.
function kindsIn(days, kindOf) {
  const all = new Map(),
    add = (kind, units) => units > 0 && all.set(kind, (all.get(kind) ?? 0) + units);
  for (const { by = {}, reviews = {}, part = 1 } of days)
    for (const [id, [own, helpers]] of Object.entries(by)) {
      const reviewed = Math.min(helpers, reviews[id] ?? 0);
      add(kindOf(id), own * part);
      add("reviews", reviewed * part);
      add("helpers", (helpers - reviewed) * part);
    }
  return all;
}
// { rows, days }: each kind with its `share` and what that was before, `was`, the largest first, and on how many days anything was used. `was` is null
// where there's nothing before to hold it against. Null when nothing was used.
export function workOf(days, before, kindOf) {
  const some = days.filter(Boolean),
    now = kindsIn(some, kindOf),
    then = kindsIn(before ?? [], kindOf),
    all = sum([...now.values()]),
    last = sum([...then.values()]);
  if (!all) return null;
  return {
    rows: [...now]
      .map(([id, units]) => ({ id, share: short(units / all), was: last ? short((then.get(id) ?? 0) / last) : null }))
      .sort((a, b) => b.share - a.share),
    days: some.filter(({ by = {} }) => sum(Object.values(by).flat()) > 0).length,
  };
}

// How much of the plan's own week is used and since when it runs, as { used, from }, out of the notes the sidebar keeps of its ring (day-notes.js), so the
// two say the same. Null once that week is over, or on a plan without one.
export function planOf(limits, now) {
  const accountOf = ({ id }) => String(id).startsWith("claude2-"),
    open = limits
      .filter(({ window, at, resets }) => window === "7d" && at <= now && resets > now)
      .sort((a, b) => b.at - a.at),
    [last] = open;
  if (!last) return null;
  const same = open.filter(
    (one) => accountOf(one) === accountOf(last) && Math.abs(one.resets - last.resets) <= SAME_MS,
  );
  return { used: Math.max(...same.map(({ used }) => used)), from: last.resets - WEEK };
}
