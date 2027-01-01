#!/usr/bin/env node
// token-spend [days|today] [--json]: what Claude Code sessions on this machine spent,
// read from the per-call usage in ~/.claude/projects/**/*.jsonl (main threads
// and their subagents), broken down by day, model, and session.
//
//   token-spend          today, since local midnight
//   token-spend today    the same
//   token-spend 7        the last 7 days, today included
//   token-spend 7 --json only the total, as {"days":7,"dollars":12.34}, for the Home page's budget
//   token-spend live …   what the sessions open in Herdr used, for their cards (live-spend.mjs)
//   token-spend analytics  works out what the Analytics page shows, for that page (analytics.mjs)
//   token-spend runs [days] [YYYY-MM-DD]  repeated steps and reviews, ending that local day (default: 7 through now)
//   token-spend jobs …   writes down what HQ's finished workers were, cost and came to (model-jobs.mjs)
//   token-spend trial [days] [--jobs] [--text]   read the job comparison and setup share (agent-counts.mjs)
//   token-spend pauses [days]  what HQ's workers read again after a pause and what their check-ins cost (default: 7)
//
// Each API response is counted once by its message id, even when a resumed
// session's transcript repeats it. Dollars are API list prices; on a
// subscription they are a proxy for weight, not a bill.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { fileLines, listTranscripts } from "../plugins/tc/skills/hq/transcripts.mjs";

// Dollars per million tokens: base input, 5-minute cache write, 1-hour cache
// write, cache read, output. Read from
// https://platform.claude.com/docs/en/about-claude/pricing on 2026-12-21.
// A model missing here is reported as unpriced, never guessed.
export const PRICES = {
  "fable-5-2": [8, 10, 16, 0.2, 40],
  "mythos-5-2": [8, 10, 16, 0.2, 40],
  "fable-5-1": [10, 12.5, 20, 0.25, 50],
  "mythos-5-1": [10, 12.5, 20, 0.25, 50],
  "fable-5": [10, 12.5, 20, 1, 50],
  "mythos-5": [10, 12.5, 20, 1, 50],
  "opus-5-6": [4, 5, 8, 0.2, 20],
  "opus-5-5": [4, 5, 8, 0.2, 20],
  "opus-5": [5, 6.25, 10, 0.5, 25],
  "opus-4-8": [5, 6.25, 10, 0.5, 25],
  "opus-4-7": [5, 6.25, 10, 0.5, 25],
  "opus-4-6": [5, 6.25, 10, 0.5, 25],
  "opus-4-5": [5, 6.25, 10, 0.5, 25],
  "opus-4-1": [15, 18.75, 30, 1.5, 75],
  "opus-4": [15, 18.75, 30, 1.5, 75],
  "sonnet-5-6": [2, 2.5, 4, 0.1, 10],
  "sonnet-5-5": [2, 2.5, 4, 0.1, 10],
  "sonnet-5": [2, 2.5, 4, 0.2, 10],
  "sonnet-4-6": [3, 3.75, 6, 0.3, 15],
  "sonnet-4-5": [3, 3.75, 6, 0.3, 15],
  "sonnet-4": [3, 3.75, 6, 0.3, 15],
  "haiku-5-5": [0.1, 0.125, 0.2, 0.01, 0.5],
  "haiku-4-5": [1, 1.25, 2, 0.1, 5],
};
// Haiku 5.5 bills a whole request at these prices once its prompt, cache reads
// and writes included, is over 100,000 tokens.
const LONG_PROMPT = { "haiku-5-5": { over: 100_000, prices: [0.5, 0.625, 1, 0.05, 2.5] } };
// Fast mode doubles every price on the models that offer it.
const FAST = new Set(["fable-5-2", "mythos-5-2", "opus-5-6", "opus-5-5", "opus-5"]);
// US-only inference costs 1.1x on Claude 4.6 and later, so on all but these.
const BEFORE_GEO = new Set(["opus-4", "opus-4-1", "opus-4-5", "sonnet-4", "sonnet-4-5", "haiku-4-5"]);

// What every price here is, for a counter that keeps sums and has to start over once one changes (live-spend.mjs).
export const PRICED = JSON.stringify([PRICES, LONG_PROMPT, [...FAST], [...BEFORE_GEO]]);

export const TYPES = ["input", "write5m", "write1h", "read", "output"];

// "claude-opus-4-5-20251101", "us.anthropic.claude-opus-5-5", or
// "claude-opus-5@2026..." to "opus-4-5" and so on; null when it isn't one.
export function priceKey(model) {
  const match = /claude-(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d)(?!\d))?/.exec(model ?? "");
  return match ? [match[1], match[2], match[3]].filter(Boolean).join("-") : null;
}

export function tokensOf(usage) {
  const write = usage.cache_creation_input_tokens ?? 0;
  const write1h = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  // Older transcripts carry only the total, which was the 5-minute cache.
  const write5m = usage.cache_creation ? (usage.cache_creation.ephemeral_5m_input_tokens ?? 0) : write;
  return {
    input: usage.input_tokens ?? 0,
    write5m,
    write1h,
    read: usage.cache_read_input_tokens ?? 0,
    output: usage.output_tokens ?? 0,
  };
}

// Cost in exact integer units of 1e-10 dollars, so every breakdown adds up to
// the total exactly: tokens x price in thousandths x 10 (11 with US-only
// inference) x 2 for fast mode. Null when the model has no price.
export function costUnits(model, tokens, usage = {}, part = tokens) {
  const key = priceKey(model);
  if (!key || !PRICES[key]) return null;
  let prices = PRICES[key];
  const long = LONG_PROMPT[key];
  if (long && tokens.input + tokens.write5m + tokens.write1h + tokens.read > long.over) prices = long.prices;
  const geo = usage.inference_geo === "us" && !BEFORE_GEO.has(key) ? 11 : 10;
  const fast = usage.speed === "fast" && FAST.has(key) ? 2 : 1;
  let units = 0;
  TYPES.forEach((type, i) => {
    units += part[type] * Math.round(prices[i] * 1000);
  });
  return units * geo * fast;
}

export const UNITS_PER_DOLLAR = 1e10;

// start-worker.sh ends every brief with this, which tells a worker's chat from the others.
export const BRIEF = "Ask HQ any questions in your closing message";

function newTotal() {
  return { units: 0, calls: 0, unpricedTokens: 0, input: 0, write5m: 0, write1h: 0, read: 0, output: 0 };
}

function add(total, call) {
  total.calls += 1;
  for (const type of TYPES) total[type] += call.tokens[type];
  if (call.units === null) total.unpricedTokens += TYPES.reduce((sum, type) => sum + call.tokens[type], 0);
  else total.units += call.units;
}

export function localDay(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function windowStart(days, now = Date.now()) {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  midnight.setDate(midnight.getDate() - (days - 1));
  return midnight.getTime();
}

// Name and folder from a main transcript, for its label. The start time is
// the session's first call counted here, since a resumed transcript opens with
// the history of the session it resumed.
function readMeta(meta, line) {
  if (line.startsWith('{"type":"agent-name"')) {
    meta.name = JSON.parse(line).agentName ?? meta.name;
    return;
  }
  if (line.startsWith('{"type":"custom-title"')) {
    meta.title = JSON.parse(line).customTitle ?? meta.title;
    return;
  }
  if (!meta.cwd) {
    const cwd = /"cwd":("(?:[^"\\]|\\.)*")/.exec(line);
    if (cwd) meta.cwd = JSON.parse(cwd[1]);
  }
}

// The panels format local times in herdr-app/shared/format.js.
export function clock(at) {
  const d = new Date(at),
    hour = d.getHours();
  return `${hour % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

export function sessionLabel(meta, id) {
  if (meta.name) return meta.name;
  if (meta.title) return meta.title;
  const folder = meta.cwd ? path.basename(meta.cwd.replace(/\\/g, "/")) : id.slice(0, 8);
  if (!meta.start) return folder;
  return `${folder} ${localDay(meta.start).slice(5)} ${clock(meta.start)}`;
}

// The kind of helper a subagent's transcript belongs to, from the note beside it.
function helperKind(file) {
  try {
    return JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, ".meta.json"), "utf8")).agentType ?? "unknown";
  } catch {
    return "unknown";
  }
}

// `ids` keeps it to those sessions and their subagents, which is far quicker than reading every one.
export function report({ projectsDir, days, now = Date.now(), ids = null }) {
  const since = windowStart(days, now);
  // Oldest first, so a response a resumed transcript repeats is credited to the
  // session that made it.
  const files = listTranscripts(projectsDir, since)
    .filter(({ id }) => !ids || ids.has(id))
    .sort((a, b) => a.mtimeMs - b.mtimeMs);
  const seen = new Set();
  const total = newTotal();
  const byDay = new Map();
  const byModel = new Map();
  const bySession = new Map();
  const byHelper = new Map();
  const metas = new Map();
  const bump = (map, key, call) => {
    if (!map.has(key)) map.set(key, newTotal());
    add(map.get(key), call);
  };

  for (const { file, id, main } of files) {
    if (!metas.has(id)) metas.set(id, {});
    const meta = metas.get(id);
    let kind = null;
    for (const line of fileLines(file)) {
      if (main && (!meta.cwd || line.startsWith('{"type":"agent-name"') || line.startsWith('{"type":"custom-title"'))) {
        try {
          readMeta(meta, line);
        } catch {}
      }
      if (!line.includes('"usage":{')) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const message = entry.message;
      if (entry.type !== "assistant" || !message?.usage) continue;
      const ts = Date.parse(entry.timestamp ?? "");
      if (!(ts >= since && ts <= now)) continue;
      const key = message.id ?? entry.requestId;
      if (key) {
        if (seen.has(key)) continue;
        seen.add(key);
      }
      const tokens = tokensOf(message.usage);
      if (TYPES.every((type) => tokens[type] === 0)) continue;
      const call = { tokens, units: costUnits(message.model, tokens, message.usage) };
      add(total, call);
      bump(byDay, localDay(ts), call);
      bump(byModel, message.model ?? "unknown", call);
      if (!bySession.has(id)) bySession.set(id, { ...newTotal(), sub: newTotal() });
      const session = bySession.get(id);
      add(session, call);
      if (!main) {
        add(session.sub, call);
        if (!kind) {
          const label = helperKind(file);
          if (!byHelper.has(label)) byHelper.set(label, { ...newTotal(), runs: 0 });
          kind = byHelper.get(label);
          kind.runs += 1;
        }
        add(kind, call);
      }
      if (!meta.start || ts < meta.start) meta.start = ts;
    }
  }

  const sessions = [...bySession].map(([id, t]) => ({ id, label: sessionLabel(metas.get(id) ?? {}, id), ...t }));
  const byCost = (a, b) => b.units - a.units || b.unpricedTokens - a.unpricedTokens;
  return {
    days,
    since,
    total,
    byDay: [...byDay].map(([label, t]) => ({ label, ...t })).sort((a, b) => a.label.localeCompare(b.label)),
    byModel: [...byModel].map(([label, t]) => ({ label, ...t })).sort(byCost),
    byHelper: [...byHelper].map(([label, t]) => ({ label, ...t })).sort(byCost),
    bySession: sessions.sort(byCost),
  };
}

function dollars(units) {
  return `$${(units / UNITS_PER_DOLLAR).toFixed(2)}`;
}

// One call each of a worker's own chat, without its helpers', in the order made. A response comes as one line for each
// thing in it, all with the same id and usage. Null for a chat that isn't a worker's.
function workerCalls(file) {
  const calls = new Map();
  let asked = false;
  for (const line of fileLines(file)) {
    if (!line.includes('"timestamp"')) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue; // The last one can be half written.
    }
    const { type, message } = entry;
    if (type === "user" && !asked) {
      asked = true;
      if (!JSON.stringify(message?.content ?? "").includes(BRIEF)) return null;
    }
    if (type !== "assistant" || !message?.usage) continue;
    const id = message.id ?? entry.requestId;
    const call = calls.get(id) ?? { id, model: message.model, usage: message.usage, checkIn: false };
    call.at = Date.parse(entry.timestamp);
    call.checkIn ||= (message.content ?? []).some(
      ({ type, input }) => type === "tool_use" && /^\s*wait-for --job\b/.test(input?.command ?? ""),
    );
    calls.set(id, call);
  }
  return asked ? [...calls.values()] : null;
}

const MINUTE = 60_000;
// A pause is 5 to 60 minutes between two calls, and one that wrote at least half of its prompt read the chat again.
export function workerPauses({ projectsDir, days, now = Date.now() }) {
  const since = windowStart(days, now),
    seen = new Set(),
    sum = {
      days,
      since,
      chats: 0,
      steps: 0,
      units: 0,
      pauses: 0,
      rereads: 0,
      rereadUnits: 0,
      checkIns: 0,
      checkInUnits: 0,
    };
  const files = listTranscripts(projectsDir, since)
    .filter(({ main }) => main)
    .sort((a, b) => a.mtimeMs - b.mtimeMs);
  for (const { file } of files) {
    let last = null,
      counted = false;
    for (const { id, at, model, usage, checkIn } of workerCalls(file) ?? []) {
      const before = last;
      last = at;
      if (seen.has(id)) continue;
      seen.add(id);
      if (!(at >= since && at <= now)) continue;
      const tokens = tokensOf(usage),
        units = costUnits(model, tokens, usage) ?? 0,
        wrote = tokens.write5m + tokens.write1h;
      counted = true;
      sum.steps += 1;
      sum.units += units;
      if (checkIn) {
        sum.checkIns += 1;
        sum.checkInUnits += units;
      }
      if (before === null || at - before < 5 * MINUTE || at - before >= 60 * MINUTE) continue;
      sum.pauses += 1;
      if (wrote < (tokens.input + wrote + tokens.read) / 2) continue;
      sum.rereads += 1;
      sum.rereadUnits += costUnits(model, { ...tokens, input: 0, read: 0, output: 0 }, usage) ?? 0;
    }
    if (counted) sum.chats += 1;
  }
  return sum;
}

export function renderPauses(data) {
  return [
    `HQ's workers, the last ${data.days} days (from ${localDay(data.since)}), at API list prices`,
    `  chats          ${data.chats}`,
    `  steps          ${data.steps}, ${dollars(data.units)} without their helpers`,
    `  pauses         ${data.pauses} of 5 to 60 minutes`,
    `  read it again  ${data.rereads} of those, ${dollars(data.rereadUnits)}`,
    `  check-ins      ${data.checkIns}, ${dollars(data.checkInUnits)}`,
  ].join("\n");
}

function compact(n) {
  if (n === 0) return "0";
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K`;
  return String(n);
}

const LABEL_WIDTH = 28;

function row(label, t, extra = "") {
  const name = label.length > LABEL_WIDTH ? `${label.slice(0, LABEL_WIDTH - 1)}…` : label;
  const cost = t.units === 0 && t.unpricedTokens > 0 ? "unpriced" : dollars(t.units);
  const cells = [cost.padStart(9), String(t.calls).padStart(6), ...TYPES.map((type) => compact(t[type]).padStart(7))];
  return `  ${name.padEnd(LABEL_WIDTH)}${cells.join(" ")}${extra}`;
}

function header(title, extra = "") {
  const names = ["cost", "calls", "input", "write5m", "write1h", "read", "output"];
  const widths = [9, 6, 7, 7, 7, 7, 7];
  const line = `  ${"".padEnd(LABEL_WIDTH)}${names.map((n, i) => n.padStart(widths[i])).join(" ")}${extra}`;
  return title ? `${title}\n${line}` : line;
}

export function render(data, top = 10) {
  const span =
    data.days === 1 ? `today (${localDay(data.since)})` : `the last ${data.days} days (from ${localDay(data.since)})`;
  const lines = [`Token spend, ${span}`];
  lines.push("Dollars are API list prices, not what a subscription pays.");
  if (data.total.calls === 0) {
    lines.push("", "No Claude Code calls in this window.");
    return lines.join("\n");
  }
  lines.push("", header(""), row("Total", data.total));
  if (data.total.unpricedTokens) {
    lines.push(
      `  plus ${compact(data.total.unpricedTokens)} tokens on models with no list price, left out of the dollars`,
    );
  }
  if (data.days > 1) {
    lines.push("", "By day");
    for (const d of data.byDay) lines.push(row(d.label, d));
  }
  lines.push("", "By model");
  for (const m of data.byModel) lines.push(row(m.label, m));
  if (data.byHelper.length) {
    lines.push("", "By helper");
    for (const h of data.byHelper) lines.push(row(h.label, h, `  ${h.runs} runs`));
  }
  const shown = data.bySession.slice(0, top);
  const rest = data.bySession.slice(top);
  lines.push("", header(`By session (top ${shown.length} of ${data.bySession.length})`, "    sub"));
  const share = (s) => {
    const whole = s.units || s.unpricedTokens;
    const part = s.units ? s.sub.units : s.sub.unpricedTokens;
    return whole ? `${String(Math.round((100 * part) / whole)).padStart(6)}%` : "";
  };
  for (const s of shown) lines.push(row(s.label, s, share(s)));
  if (rest.length) {
    const other = newTotal();
    for (const s of rest) {
      for (const key of Object.keys(other)) other[key] += s[key];
    }
    lines.push(row(`${rest.length} more`, other));
  }
  lines.push("", "sub is the share of a session's cost its subagents spent.");
  return lines.join("\n");
}

export function parseDays(arg) {
  if (arg === undefined || arg === "today") return 1;
  return /^\d+$/.test(arg) && Number(arg) > 0 ? Number(arg) : null;
}

function pauses(args) {
  const days = args.length > 1 ? null : parseDays(args[0] ?? "7");
  if (days === null) {
    console.error("usage: token-spend pauses [days]");
    return 2;
  }
  console.log(renderPauses(workerPauses({ projectsDir: path.join(os.homedir(), ".claude", "projects"), days })));
  return 0;
}

function main(argv) {
  const json = argv.at(-1) === "--json",
    args = json ? argv.slice(0, -1) : argv,
    days = args.length > 1 ? null : parseDays(args[0]);
  if (days === null) {
    console.error("usage: token-spend [days|today] [--json]");
    return 2;
  }
  const data = report({ projectsDir: path.join(os.homedir(), ".claude", "projects"), days });
  console.log(
    json ? JSON.stringify({ days, dollars: Number((data.total.units / UNITS_PER_DOLLAR).toFixed(2)) }) : render(data),
  );
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [what, ...rest] = process.argv.slice(2);
  // Not awaited here: that file imports this one, which would then wait for itself.
  if (what === "live") import("./live-spend.mjs").then((it) => it.main(rest));
  else if (what === "analytics") import("./analytics.mjs").then((it) => it.main(rest));
  else if (what === "jobs") import("./model-jobs.mjs").then(async (it) => (process.exitCode = await it.main(rest)));
  else if (what === "trial") import("./agent-counts.mjs").then((it) => (process.exitCode = it.main(rest)));
  else if (what === "pauses") process.exitCode = pauses(rest);
  else if (what === "runs") import("./tool-runs.mjs").then((it) => (process.exitCode = it.main(rest)));
  else process.exitCode = main(process.argv.slice(2));
}
