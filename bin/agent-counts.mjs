// token-spend trial [days] [--jobs] [--text]. Read-only. Only audited job labels and
// numbers leave this process. Prices measure usage at list price, not bills.
import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { listTranscripts } from "../plugins/tc/skills/hq/transcripts.mjs";
import { costUnits, localDay, tokensOf, UNITS_PER_DOLLAR, windowStart } from "./token-spend.mjs";
import { isReviewer, jobRows } from "./model-jobs.mjs";

const unknown = "unknown";
const setupPath = /[\\/]\.claude2?[\\/](references|skills)[\\/]/;
const length = (text) => (typeof text === "string" ? text.length : 0);
const estimate = (chars) => Math.ceil(chars / 4);

// Compaction replaces the context. Count only the skill bodies carried across it.
export function setupContext(context, entry) {
  if (entry.type === "system" && entry.subtype === "compact_boundary") {
    context.prefix = context.later = 0;
    context.pending.clear();
    return;
  }
  const a = entry.attachment;
  const blocks = entry.message?.content;
  let chars = 0;
  if (a?.type === "instructions") {
    for (const file of a.files ?? []) chars += length(file.content);
  } else if (a?.type === "skill_listing") {
    chars = length(a.content);
  } else {
    if (a?.type === "invoked_skills") {
      for (const skill of a.skills ?? []) chars += length(skill.content);
    } else if (a?.type === "hook_success" || a?.type === "hook_additional_context") {
      for (const text of [a.content].flat()) chars += length(text);
    } else if (entry.type === "assistant" && Array.isArray(blocks)) {
      for (const block of blocks) {
        const command = block.input?.command;
        if (block.name === "Bash" && block.id && setupPath.test(command) && /\b(cat|sed|head|tail)\s/.test(command))
          context.pending.add(block.id);
      }
    } else if (entry.type === "user") {
      const file = entry.toolUseResult?.file;
      if (setupPath.test(file?.filePath)) chars = length(file.content);
      for (const block of [blocks].flat()) {
        if (block?.type === "tool_result" && context.pending.delete(block.tool_use_id) && !block.is_error)
          for (const part of [block.content].flat()) chars += length(part?.text ?? part);
        const text = block?.text ?? block;
        if (
          entry.isMeta &&
          typeof text === "string" &&
          (entry.invokedSkill || text.includes("Base directory for this skill:"))
        )
          chars += text.length;
      }
    }
    context.later += estimate(chars);
    return;
  }
  context.prefix += estimate(chars);
}

// Cache hits cover opening instructions first. Later reads share the rest
// of the input's average rate. Always pick the price tier on the full prompt.
export function splitUsage({ model, usage }, { prefix, later }, setupOnly) {
  const tokens = tokensOf(usage);
  const { input, write5m, write1h, read, output } = tokens;
  const fresh = input + write5m + write1h;
  const total = fresh + read + output;
  const units = costUnits(model, tokens, usage);
  if (setupOnly) return { total, setup: total, units, setupUnits: units };
  const start = Math.min(prefix, read + fresh);
  const rest = read + fresh - start;
  const setup = start + Math.min(later, rest);
  if (units === null) return { total, setup, units, setupUnits: null };
  const cached = Math.min(start, read);
  const cacheUnits = costUnits(model, tokens, usage, { input: 0, write5m: 0, write1h: 0, read, output: 0 });
  const freshUnits = costUnits(model, tokens, usage, { input, write5m, write1h, read: 0, output: 0 });
  const initial = cacheUnits * (cached / (read || 1)) + freshUnits * ((start - cached) / (fresh || 1));
  const setupUnits = Math.round(initial + (cacheUnits + freshUnits - initial) * ((setup - start) / (rest || 1)));
  return { total, setup, units, setupUnits };
}

const roles = () => ({ hq: 0, reviewers: 0, helpers: 0, instructions: 0 });
function usage() {
  return { responses: 0, tokens: 0, setupTokens: 0, total: 0, byRole: roles(), roleTokens: roles() };
}

function count(sum, role, { total, setup, units, setupUnits }) {
  if (!total) return;
  sum.responses++;
  sum.tokens += total;
  sum.setupTokens += setup;
  sum.roleTokens[role] += setup;
  if (units === null) sum.unpriced = true;
  sum.total += units ?? 0;
  sum.byRole[role] += setupUnits ?? 0;
}

function summary(sum, priced) {
  if (!sum.responses) return unknown;
  const { responses, tokens, setupTokens, total, byRole } = sum;
  const roles = Object.keys(byRole).sort((a, b) => byRole[b] - byRole[a]);
  const setup = Object.values(byRole).reduce((a, b) => a + b);
  const scale = priced ? UNITS_PER_DOLLAR : 1;
  const amount = (n) => (sum.unpriced ? unknown : n / scale);
  return {
    responses,
    tokens,
    setupTokens,
    ...(priced && { roleTokens: sum.roleTokens }),
    unit: priced ? "USD" : "tokens",
    total: amount(total),
    setup: amount(setup),
    setupPercent: sum.unpriced || !total ? unknown : Math.round((1000 * setup) / total) / 10,
    largest: sum.unpriced || !setup ? unknown : roles[0],
    byRole: Object.fromEntries(roles.map((role) => [role, amount(byRole[role])])),
  };
}

function parse(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

// Most bytes are command output and copies of requests. Skip those before
// decoding UTF-8. Keep complete lines even when a tool result spans buffers.
function* entries(file, buffer, context, main) {
  const fd = fs.openSync(file, "r");
  let tail;
  try {
    for (;;) {
      const size = fs.readSync(fd, buffer, 0, buffer.length, null);
      let start = 0;
      while (start < size || (!size && tail)) {
        const end = size ? buffer.subarray(0, size).indexOf(10, start) : 0;
        let line = buffer.subarray(start, end < 0 ? size : end);
        if (tail) line = Buffer.concat([tail, line]);
        if (end < 0) {
          tail = Buffer.from(line);
          break;
        }
        tail = null;
        start = end + 1;
        const head = line.toString("latin1", 0, 350);
        if (/^{"type":"(?:api-request|queue-operation|file-history|last-prompt)/.test(head)) continue;
        if (main && head.includes('"type":"user"')) {
          // A Read can be many MB of image data. Only load a matching file,
          // a skill body or the result of a pending shell read.
          if (
            !context.pending.size &&
            !line.includes('"isMeta"') &&
            !(line.includes('"filePath"') && line.includes(".claude"))
          )
            continue;
        } else if (
          !line.includes('"usage"') &&
          !(
            main &&
            (head.includes("agent-name") ||
              line.includes('"compact_boundary"') ||
              line.includes('"attachment"') ||
              line.includes('"user"') ||
              line.includes('"assistant"'))
          )
        )
          continue;
        const entry = parse(line.toString());
        if (entry) yield entry;
      }
      if (!size) break;
    }
  } finally {
    fs.closeSync(fd);
  }
}

function claudeUsage(home, since, now) {
  const files = listTranscripts(join(home, ".claude/projects"), since).sort((a, b) => a.mtimeMs - b.mtimeMs);
  const sum = usage(),
    seen = new Set(),
    buffer = Buffer.allocUnsafe(4 << 20);
  for (const { main, file } of files) {
    const context = { prefix: 0, later: 0, pending: new Set() };
    let role = main ? "instructions" : isReviewer(file) ? "reviewers" : "helpers";
    const responses = [];
    for (const entry of entries(file, buffer, context, main)) {
      if (main && entry.type === "agent-name" && /^(ended-)?(hq|retro|landed-review)$/.test(entry.agentName))
        role = entry.agentName.endsWith("hq") ? "hq" : "reviewers";
      if (role === "instructions") setupContext(context, entry);
      const message = entry.message;
      if (entry.type !== "assistant" || !message?.usage) continue;
      const at = Date.parse(entry.timestamp);
      const id = message.id ?? entry.requestId;
      if (!(at >= since && at <= now) || (id && seen.has(id))) continue;
      const split = splitUsage(message, context, role !== "instructions");
      if (!split.total) continue;
      if (id) seen.add(id);
      responses.push(split);
    }
    // A name can arrive after the first response.
    for (const split of responses) {
      if (role !== "instructions") {
        split.setup = split.total;
        split.setupUnits = split.units;
      }
      count(sum, role, split);
    }
  }
  return summary(sum, true);
}

function sizeOf(file) {
  try {
    return fs.readFileSync(file, "utf8").length;
  } catch {
    return 0;
  }
}

// OpenCode stores tokens, but no usable list prices or historical prompt
// prefix. Estimate the latter from the current rules on this computer.
function openCodeUsage(home, since, now, sessions, only) {
  const file = join(process.env.XDG_DATA_HOME || join(home, ".local/share"), "opencode/opencode.db");
  if (!fs.existsSync(file)) return unknown;
  const global = sizeOf(join(home, ".claude/CLAUDE.md"));
  const local = sizeOf(join(home, "Developer/dotfiles/CLAUDE.md"));
  const seen = new Set(),
    sum = usage();
  let db;
  try {
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
    db = new DatabaseSync(file, { readOnly: true });
    db.exec("BEGIN");
    const tools = db.prepare(`SELECT message_id, data FROM session_part
      WHERE session_id = ? AND type = 'tool'
        AND (instr(data, '"skill"') OR instr(data, '.claude'))`);
    const messages = db.prepare(`SELECT id, type, time_created, data FROM session_message
      WHERE session_id = ? AND type IN ('user','assistant','compaction') AND time_created <= ? ORDER BY seq`);
    for (const s of db
      .prepare(`SELECT id, parent_id, title = 'hq' AS hq, directory FROM session_v2
      WHERE id IN (SELECT session_id FROM session_message WHERE time_created BETWEEN ? AND ?)
      ORDER BY time_created`)
      .iterate(since, now)) {
      if (only && !only.has(s.id) && !sessions.has(s.parent_id)) continue;
      const role = s.hq ? "hq" : s.parent_id ? "helpers" : "instructions";
      const prefix = estimate(global + (/[\\/]dotfiles(?:[\\/]|$)/.test(s.directory) ? local : 0));
      let later = 0,
        reviewer = false;
      const reads = new Map();
      if (!only && role === "instructions") {
        for (const row of tools.iterate(s.id)) {
          const tool = parse(row.data);
          const state = tool?.state;
          if (state?.status !== "completed") continue;
          if (tool.name !== "skill" && !(tool.name === "read" && setupPath.test(state.input?.path))) continue;
          const chars = state.content?.reduce((n, block) => n + length(block.text), 0) ?? 0;
          reads.set(row.message_id, (reads.get(row.message_id) ?? 0) + estimate(chars));
        }
      }
      const job = { start: null, end: null, tokens: 0, parent: s.parent_id };
      for (const row of messages.iterate(s.id, now)) {
        const message = parse(row.data);
        if (row.type === "user") {
          if (job.start === null) reviewer = s.parent_id && /\breview(?:er)?\b/i.test(message?.text?.slice(0, 180));
          job.start ??= row.time_created;
          continue;
        }
        if (message?.time?.completed > now) continue;
        if (row.type === "compaction" && !message?.tokens) later = 0;
        const key = message?.native?.responseId || row.id;
        if (!message?.tokens || seen.has(key)) continue;
        const { input, output, reasoning, cache } = message.tokens;
        const prompt = (input ?? 0) + (cache?.read ?? 0) + (cache?.write ?? 0);
        const total = prompt + (output ?? 0) + (reasoning ?? 0);
        if (!Number.isSafeInteger(total) || total <= 0) continue;
        seen.add(key);
        job.tokens += total;
        if (row.type === "assistant") {
          if (job.model && message.model?.id && job.model !== message.model.id) job.mixed = true;
          if (job.effort && message.model?.variant && job.effort !== message.model.variant) job.mixed = true;
          job.model ??= message.model?.id;
          job.effort ??= message.model?.variant;
          job.end = message.time?.completed;
        }
        if (row.time_created >= since) {
          const setup = role === "instructions" ? Math.min(prompt, prefix + later) : total;
          count(sum, reviewer ? "reviewers" : role, { total, setup, units: total, setupUnits: setup });
        }
        if (row.type === "compaction") later = 0;
        later += reads.get(row.id) ?? 0;
      }
      sessions.set(s.id, job);
    }
    // Children start after their parents. Roll them up from the bottom for
    // per-job usage only. Their responses already counted once above.
    for (const job of [...sessions.values()].reverse()) {
      const parent = sessions.get(job.parent);
      if (parent) parent.tokens += job.tokens;
    }
    return only ? unknown : summary(sum, false);
  } catch {
    sessions.clear();
    return unknown;
  } finally {
    db?.close();
  }
}

function records(file) {
  try {
    return jobRows(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

const number = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : unknown);

function redChecks(checks) {
  if (!Array.isArray(checks)) return unknown;
  const runs = new Map();
  for (const check of checks) {
    if (Number.isSafeInteger(check?.id) && ["success", "failure", "timed_out"].includes(check.conclusion))
      runs.set(check.id, check.conclusion);
  }
  return runs.size ? [...runs.values()].filter((c) => c !== "success").length : unknown;
}

// Only a person reading the brief, close, commits and checks can tell whether
// two jobs match or a reported issue was real. The local evidence file holds
// that judgment by session, including an approved short label. Never print
// a goal, session ID, branch, model string or an automatic chat title.
function comparison(home, since, now, sessions, evidence) {
  const dir = join(home, ".local/state/hq");
  const recordsInLog = records(join(dir, "model-jobs.jsonl"));
  const first = localDay(since),
    last = localDay(now);
  const log = new Map();
  for (const row of recordsInLog ?? []) {
    if (row.session && /^claude-/.test(row.built) && row.date >= first && row.date <= last) log.set(row.session, row);
  }
  const jobs = [];
  for (const note of evidence ?? []) {
    const { session, group, job } = note;
    if (!session || !["tests", "tools", "screens"].includes(group) || !/^[a-z][a-z0-9-]{1,40}$/.test(job ?? ""))
      continue;
    const row = log.get(session),
      oc = sessions.get(session);
    const start = oc?.start ?? note.start;
    if (!(start >= since && start <= now)) continue;
    const effort = row?.effort ?? oc?.effort;
    const built = row?.built ?? oc?.model;
    if (!["medium", "high"].includes(effort) || row?.models?.length > 1 || oc?.mixed) continue;
    const model = /^gpt-[\d.]+-astra(?:-fast)?$/.test(built)
      ? "Astra"
      : effort === "medium" && /^claude-sonnet-/.test(built)
        ? "Sonnet"
        : effort === "medium" && /^claude-opus-/.test(built)
          ? "Opus"
          : null;
    if (!model) continue;
    const minutes = oc ? number(Math.round((oc.end - start) / 60000)) : number(row.min);
    const stale = note.minutes !== undefined && note.minutes !== minutes;
    const reviews = oc ? number(note.externalReviews) : number(row.reviews?.length);
    jobs.push({
      job,
      group,
      model,
      effort,
      minutes,
      dollars: Number.isFinite(row?.dollars) && row.dollars >= 0 ? row.dollars : unknown,
      tokens: number(oc?.tokens),
      reviews: stale ? unknown : reviews,
      confirmed: stale ? unknown : number(note.confirmed),
      fixes:
        !stale && Array.isArray(note.repairs) && note.repairs.every((sha) => /^[a-f0-9]{7,40}$/.test(sha))
          ? new Set(note.repairs).size
          : unknown,
      redChecks: stale ? unknown : redChecks(note.checks),
    });
  }
  const coverage = {
    claudeMatched: recordsInLog && evidence ? jobs.filter((job) => job.model !== "Astra").length : unknown,
    claudeLogged: recordsInLog ? log.size : unknown,
  };
  return { jobs, coverage };
}

function combinedTokens(claude, openCode) {
  if (claude === unknown || openCode === unknown) return unknown;
  const sum = usage();
  sum.responses = claude.responses + openCode.responses;
  sum.total = sum.tokens = claude.tokens + openCode.tokens;
  sum.setupTokens = claude.setupTokens + openCode.setupTokens;
  for (const role of Object.keys(sum.byRole)) sum.byRole[role] = claude.roleTokens[role] + openCode.byRole[role];
  return summary(sum, false);
}

export function agentCounts({ home = homedir(), now = Date.now(), days = 7, jobsOnly = false } = {}) {
  const since = windowStart(days, now),
    sessions = new Map();
  const evidence = records(join(home, ".local/state/hq/model-job-evidence.jsonl"));
  let claude = unknown;
  if (!jobsOnly) {
    try {
      claude = claudeUsage(home, since, now);
    } catch (error) {
      if (!error.code) throw error; // Don't expose unreadable transcript paths.
    }
  }
  const openCode = openCodeUsage(
    home,
    since,
    now,
    sessions,
    jobsOnly ? new Set(evidence?.map((e) => e.session)) : null,
  );
  const combined = combinedTokens(claude, openCode);
  const { jobs, coverage } = comparison(home, since, now, sessions, evidence);
  const groups = [...Map.groupBy(jobs, (j) => j.group)].map(([group, cases]) => {
    const counts = Object.fromEntries(
      [...Map.groupBy(cases, (j) => `${j.model} ${j.effort}`)].map(([key, items]) => [key, items.length]),
    );
    return { group, counts, tooFew: Object.keys(counts).length < 2 || Object.values(counts).some((n) => n < 8) };
  });
  const share = (row, unit) =>
    typeof row.setupPercent === "number" ? `about ${row.setupPercent}% of ${unit} (largest: ${row.largest})` : unknown;
  const text = [
    ...(!jobsOnly ? [`Claude setup: ${share(claude, "list price")}.`] : []),
    ...(combined === unknown ? [] : [`Combined setup: ${share(combined, "tokens")}, cached reads included.`]),
    ...(!jobsOnly ? [`OpenCode setup: ${share(openCode, "tokens")}, cached reads included.`] : []),
    coverage.claudeMatched === unknown
      ? "Claude jobs matched by hand: unknown."
      : `${coverage.claudeMatched} of ${coverage.claudeLogged} logged Claude jobs matched by hand.`,
    ...groups.map(
      ({ group, counts, tooFew }) =>
        `${group}: ${Object.entries(counts)
          .map(([name, n]) => `${name} ${n}`)
          .join(", ")}${tooFew ? "; too few to compare" : ""}.`,
    ),
    ...(!jobs.length ? ["Matched jobs: unknown."] : []),
  ].join("\n");
  return { days, since, now, claude, openCode, combined, coverage, groups, jobs, text };
}

export function main(args) {
  const days = Number(args.find((a) => !a.startsWith("--")) ?? 7);
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 30 ||
    args.some((a) => ![String(days), "--text", "--json", "--jobs"].includes(a))
  ) {
    console.error("usage: token-spend trial [1-30] [--jobs] [--text | --json]");
    return 2;
  }
  const result = agentCounts({ days, jobsOnly: args.includes("--jobs") });
  console.log(args.includes("--text") ? result.text : JSON.stringify(result));
  return 0;
}
