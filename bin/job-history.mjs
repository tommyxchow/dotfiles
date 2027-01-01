// Run from dotfiles: node bin/job-history.mjs [check-runs.json]
// Optional input: gh run list -w check.yml -L 400 --json headSha,createdAt,updatedAt,conclusion
// Only anonymous rows go to stdout. No chat text, goals, paths or session ids.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fileLines, listTranscripts } from "../plugins/tc/skills/hq/transcripts.mjs";
import { timesIn, workKind } from "../plugins/tc/skills/hq/job-times.mjs";
import { kindOf } from "../herdr-app/shared/schedule.js";
import { jobRows } from "./model-jobs.mjs";

const minute = 60_000;
function* records(lines) {
  for (const line of lines) {
    try {
      const row = JSON.parse(line);
      if (row && typeof row === "object") yield row;
    } catch {
      // A log can end halfway through a line.
    }
  }
}

export function sessionTimes(lines) {
  let start, end, built, effort;
  for (const entry of records(lines)) {
    const at = Date.parse(entry.timestamp);
    if (!Number.isFinite(at)) continue;
    if (entry.type === "user" || entry.attachment?.type === "queued_command") {
      if (["human", "peer"].includes((entry.origin ?? entry.attachment?.origin)?.kind)) start ??= at;
    } else if (entry.type === "assistant" && /^claude-/.test(entry.message?.model) && start) {
      if (!built) {
        built = entry.message.model;
        effort = entry.effort ?? null;
      }
      end = at;
    }
  }
  return end > start ? { start, end, built, effort } : null;
}

// A single pushed commit is attributable only when just one session claimed it.
function changes(pushes) {
  const shas = [...new Set(pushes.map((p) => p.sha).filter((sha) => /^[a-f0-9]{40}$/.test(sha)))];
  const out = new Map();
  if (!shas.length) return out;
  const git = (args, input) => execFileSync("git", args, { input, encoding: "utf8", windowsHide: true });
  const known = git(["cat-file", "--batch-check=%(objectname)"], shas.join("\n"))
    .split(/\r?\n/)
    .filter((s) => shas.includes(s));
  if (!known.length) return out;
  const log = git(["log", "--no-walk", "--shortstat", "--format=%H", "--stdin"], known.join("\n"));
  let sha;
  for (const line of log.split(/\r?\n/)) {
    if (known.includes(line)) sha = line;
    if (sha && /files? changed/.test(line)) {
      const [files, add = 0, remove = 0] = line.match(/\d+/g).map(Number);
      out.set(sha, { files, lines: add + remove });
    }
  }
  return out;
}

export function history(home, ci = []) {
  const state = join(home, ".local/state"),
    hq = join(state, "hq");
  const sessions = new Map();
  for (const { session, kind, project, min, reviews } of jobRows(fileLines(join(hq, "model-jobs.jsonl")))) {
    if (session) sessions.set(session, { work: workKind(kind), project, min, reviews: reviews?.length ?? null });
  }
  const activity = join(state, "activity");
  const events = (fs.existsSync(activity) ? fs.readdirSync(activity) : [])
    .filter((f) => f.endsWith(".jsonl"))
    .flatMap((file) =>
      [...records(fileLines(join(activity, file)))].map(({ session, at, push, sha, repo }) => ({
        session,
        at: Date.parse(at),
        push,
        sha,
        repo,
      })),
    );
  const pushes = events.filter((e) => e.push && e.repo === "dotfiles" && e.session);
  const rows = [],
    measured = timesIn(join(hq, "job-times.jsonl"));
  const captured = new Set(measured.map((job) => job.session).filter(Boolean));
  const stats = changes(pushes.filter((p) => sessions.has(p.session) || captured.has(p.session)));
  function outcomes(id, times) {
    const own = pushes.filter(
      (p) =>
        p.session === id &&
        p.at >= times.start &&
        p.at <= times.end &&
        !pushes.some((other) => other.sha === p.sha && other.session !== id),
    );
    const shas = [...new Set(own.map((p) => p.sha))];
    const runs = ci.filter((r) => shas.includes(r.headSha) && r.conclusion && r.conclusion !== "cancelled");
    const total = (key) =>
      shas.length && shas.every((sha) => stats.has(sha))
        ? shas.reduce((sum, sha) => sum + stats.get(sha)[key], 0)
        : null;
    return {
      files: total("files"),
      lines: total("lines"),
      reviews: sessions.get(id)?.reviews ?? null,
      ciRuns: runs.length,
      ciMinutes: runs.length
        ? Math.round(runs.reduce((sum, r) => sum + Date.parse(r.updatedAt) - Date.parse(r.createdAt), 0) / minute)
        : null,
    };
  }
  for (const { main, id, file } of listTranscripts(join(home, ".claude/projects"), 0)) {
    if (!main || !sessions.has(id) || captured.has(id)) continue;
    const job = sessions.get(id),
      times = sessionTimes(fileLines(file));
    if (!times || Math.round((times.end - times.start) / minute) !== job.min) continue;
    rows.push({ ...times, ...job, size: null, parts: null, screen: null, split: null, ...outcomes(id, times) });
  }
  for (const job of measured) {
    if (!Number.isFinite(job.min) || job.gap) continue;
    const { start, end, built, effort, min, work, project, size, parts, screen, split, guess } = job;
    rows.push({
      start,
      end,
      built,
      effort,
      min,
      work,
      project,
      size,
      parts,
      screen,
      split,
      guess,
      ...outcomes(job.session, job),
    });
  }
  for (const row of rows) row.beside = rows.filter((a) => a.start < row.start && a.end >= row.start).length;
  return rows.sort((a, b) => a.start - b.start);
}

// The middle half as the December chart drew it. Today now uses a single upper bound.
function middle(jobs) {
  const sorted = jobs.map((job) => job.min).sort((a, b) => a - b);
  const at = (part) => {
    const i = (sorted.length - 1) * part,
      low = Math.floor(i);
    return sorted[low] + (sorted[Math.ceil(i)] - sorted[low]) * (i - low);
  };
  return { low: at(0.25), mid: at(0.5), high: at(0.75) };
}
const model = (job) => kindOf(job.built, job.effort);
const distance = (a, b) =>
  ["work", "built", "effort", "project", "size", "screen", "parts"].filter((key) => a[key] != null && a[key] !== b[key])
    .length + Math.min(1, Math.abs((a.beside ?? 0) - (b.beside ?? 0)) / 4);

export function compare(rows) {
  const jobs = rows.filter((row) => row.min > 5).sort((a, b) => a.end - b.end);
  return rows.map((row) => {
    const past = jobs.filter((other) => other.end < row.start);
    if (past.length < 8 || row.min <= 5) return null;
    const same = past.filter((other) => other.work === row.work && other.size === row.size);
    const like = past.filter((other) => model(other) === model(row));
    const neighbors = past.toReversed().sort((a, b) => distance(row, a) - distance(row, b));
    return {
      all: middle(past),
      similar: middle(same.length >= 5 ? same : past),
      nearest: middle(neighbors.slice(0, 8)),
      today: middle((like.length >= 5 ? like : past).slice(-20)),
    };
  });
}

function report(rows) {
  const guesses = compare(rows);
  const scored = rows.flatMap(({ min }, i) => (guesses[i] ? [{ min, guesses: guesses[i] }] : []));
  const median = (values) => {
    const sorted = values.sort((a, b) => a - b);
    return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
  };
  for (const name of Object.keys(scored[0]?.guesses ?? {})) {
    const trials = scored.map(({ min, guesses }) => ({ min, ...guesses[name] }));
    const hits = trials.filter(({ min, low, high }) => low <= min && min <= high).length;
    console.log(
      name,
      hits,
      "of",
      trials.length,
      "width",
      median(trials.map((t) => t.high - t.low)),
      "miss",
      median(trials.map((t) => Math.abs(t.min - t.mid))),
    );
  }
  const estimates = rows.filter((r) => r.guess);
  if (estimates.length) {
    const hits = estimates.filter(({ min, guess: [low, high] }) => low <= min && min <= high);
    console.log(
      "HQ",
      hits.length,
      "of",
      estimates.length,
      "width",
      median(estimates.map(({ guess: [a, b] }) => b - a)),
      "miss",
      median(estimates.map(({ guess: [a, b], min }) => Math.abs((a + b) / 2 - min))),
    );
  }
  console.log(
    "Jobs",
    rows.length,
    "with changes",
    rows.filter((r) => r.files != null).length,
    "with CI",
    rows.filter((r) => r.ciRuns).length,
  );
  const extra = rows.some((row) => row.split);
  const line = (cells) => console.log(`| ${cells.map((v) => v ?? "?").join(" | ")} |`);
  const columns = [
    "Job",
    "Work",
    "Model / effort",
    "Repo",
    "Alongside",
    "Minutes",
    "Files / lines",
    "Reviews",
    "CI min",
  ];
  if (extra) columns.push("Size", "Parts", "Screen", "HQ", "Build / check / review / CI / room / you / unknown (min)");
  line(columns);
  line(columns.map(() => "---"));
  rows.forEach((r, i) => {
    const cells = [
      i + 1,
      r.work,
      model(r),
      r.project === "dotfiles" ? "dotfiles" : "other",
      r.beside,
      r.min,
      r.files == null ? null : `${r.files} / ${r.lines}`,
      r.reviews,
      r.ciMinutes,
    ];
    if (extra)
      cells.push(
        r.size,
        r.parts,
        r.screen,
        r.guess?.join("-"),
        r.split &&
          ["build", "check", "review", "ci", "room", "you", "unknown"]
            .map((key) => (r.split[key] == null ? "?" : Math.round(r.split[key] / minute)))
            .join(" / "),
      );
    line(cells);
  });
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  report(history(homedir(), process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], "utf8")) : []));
}
