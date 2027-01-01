// HQ's own starts, the observations made by its usual wait and the end of the last turn.
// One row per launch, including unfinished work. Only completed, uninterrupted jobs teach Today.
import fs from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as rest } from "node:timers/promises";
import { hold, replaceFile } from "../../../../bin/replace-file.mjs";
import { connect } from "./side.mjs";

// Only the goal at launch, never a report of what the work turned out to be.
export function workKind(goal) {
  if (/\b(review|audit|verify|check)\b/i.test(goal)) return "review";
  if (/\b(fix|bug|fails?|broken|repair)\b/i.test(goal)) return "fix";
  if (/\b(research|compare|investigate|measure|find out)\b/i.test(goal)) return "research";
  return "build";
}

const minute = 60_000,
  gap = 5 * minute,
  limit = 256;
export function timesIn(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .flatMap((line) => {
      try {
        const row = JSON.parse(line);
        return row?.name && (row.roomAt || row.start) ? [row] : [];
      } catch {
        return [];
      }
    });
}

function phaseOf({ status, labels }) {
  if (status?.state === "blocked") return "you";
  if (status?.state !== "working") return "unknown";
  const step = labels?.["tc.step"]?.split(",").at(-1)?.trim();
  if (step === "uat" || step === "check") return "check";
  return ["build", "review", "ci"].includes(step) ? step : "unknown";
}

function advance(job, at) {
  if (at <= job.at) return;
  const elapsed = at - job.at;
  // HQ normally checks every two minutes. A longer gap may include sleep.
  if (at - (job.looked ?? job.at) > gap || at > (job.missingAfter ?? Infinity)) job.gap = true;
  job.split[elapsed > gap ? "unknown" : job.phase] += elapsed;
  job.at = at;
}

function change(rows, [action, name, address, ...args], now, input, terminals) {
  const waiting = rows.find((row) => row.name === name && row.roomAt);
  if (action === "room") {
    if (!waiting) rows.push({ name, roomAt: now, retry: now });
    else {
      if (now - waiting.retry > gap) waiting.interrupted = true;
      waiting.retry = now;
    }
    return;
  }
  if (action === "start") {
    const [project, built, effort, screen, size, guess, parts] = args;
    const room = !waiting ? 0 : waiting.interrupted || now - waiting.retry > gap ? null : now - waiting.roomAt;
    if (waiting) rows.splice(rows.indexOf(waiting), 1);
    rows.push({
      name,
      address,
      start: now,
      at: now,
      phase: "unknown",
      work: workKind(input),
      project: project.slice(0, 100),
      built: built.slice(0, 100),
      effort,
      screen: screen === "1",
      size: size || null,
      parts: Number(parts) || 1,
      guess: guess ? guess.split("-").map(Number) : null,
      split: { room, build: 0, check: 0, review: 0, ci: 0, you: 0, unknown: 0 },
    });
    return;
  }
  const open = rows.filter((job) => job.start && !job.end);
  // The terminal is created before its successful launch is recorded. A later
  // birth with the same name and address belongs to another launch.
  const running = (name, address, born) => {
    const job = open.findLast((j) => j.address === address && j.name === name);
    if (!job || born > job.start || (job.born && born && job.born !== born)) return;
    if (born) job.born = born;
    return job;
  };
  if (action === "sample") {
    for (const k of terminals) {
      const job = running(k.name, k.address, k.created_ms);
      if (!job) continue;
      // A finished turn can get another round. Keep seeing the worker without
      // moving `at` past the last turn's end while HQ decides whether to close it.
      if (k.state === "finished" || ["done", "idle"].includes(k.status?.state)) {
        const last = job.looked ?? job.at;
        if (now - last > gap) job.missingAfter ??= last + gap;
      } else {
        advance(job, now);
        job.phase = phaseOf(k);
      }
      job.looked = now;
    }
    return;
  }
  const job = running(name, address, Number(args[2]));
  if (!job || !["pause", "end"].includes(action)) return;
  const end = Number(args[0]);
  const known = end >= job.at && end <= now;
  advance(job, known ? end : now);
  job.end = job.at;
  if (args[1] && args[1] !== "-") job.session = args[1].slice(0, 80);
  if (known && action === "end" && !job.gap) job.min = Math.round((end - job.start) / minute);
  delete job.at;
  delete job.looked;
  delete job.missingAfter;
  delete job.phase;
}

export async function record(file, args, now, input = "", terminals = []) {
  let release;
  for (let i = 0; i < 20 && !release; i++) {
    release = hold(`${file}.lock`);
    if (!release) await rest(25);
  }
  if (!release) throw new Error("busy");
  const next = `${file}.next`;
  try {
    const rows = timesIn(file);
    change(rows, args, now, input, terminals);
    const text = rows
      .slice(-limit)
      .map((row) => JSON.stringify(row) + "\n")
      .join("");
    fs.writeFileSync(next, text, { mode: 0o600 });
    replaceFile(next, file);
  } finally {
    release();
  }
}

async function main([dir, ...args]) {
  const file = join(dir, "job-times.jsonl");
  let terminals = [];
  if (args[0] === "sample") {
    if (!timesIn(file).some((row) => row.start && !row.end)) return;
    // terminal.list leaves every child's news for HQ. `hc get` would take it.
    const { call, stop } = connect();
    const timeout = setTimeout(stop, 5000);
    try {
      terminals = (await call("terminal.list", {})).terminals.filter((k) => k.parent === process.env.HC_TERMINAL_ID);
    } finally {
      clearTimeout(timeout);
      stop();
    }
  }
  await record(file, args, Date.now(), args[0] === "start" ? fs.readFileSync(0, "utf8") : "", terminals);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(() => {
    console.error("HQ couldn't record this timing.");
    process.exitCode = 1;
  });
}
