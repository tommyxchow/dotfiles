#!/usr/bin/env node
// For hq: reads the Claude Code transcripts under ~/.claude/projects that
// changed since its last run and prints at most 10 new lines about what HQ
// should look at. It flags two kinds of thing:
//
//   stuck   a worker past the budget its brief set ("Budget: 45 minutes and
//           60M tokens"), the same command with the same result three times,
//           context past 400K tokens, or four review rounds on one budget
//   rules   a force push, a destructive database script, a read of a
//           production env file, a bare npm, npx, or yarn in a pnpm project
//           (the pnpm guard decides), a command rerun after a permission check
//           denied it, and a lookup subagent on the top model
//
//   node watch.mjs            what's new since the last run; the first run
//                             looks back 24 hours
//   node watch.mjs --stuck    only new stuck flags for workers with a budget,
//                             for hq-wait.sh; everything else waits for the
//                             next plain run
//   node watch.mjs --hours N  everything in the last N hours, without moving
//                             the saved position
//
// Its position and running totals live in ~/.local/state/hq/watch.json, so
// each run reads only the bytes appended since the last one. A session counts
// once per crossing: a budget flag comes again at twice the budget, a context
// flag only after the session dropped back under the mark.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LIMITS = {
  context: 400_000,
  // Review rounds per task, counted from its budget line. Healthy workers on
  // 12/6 ran at most two; the 205-minute session that cycled ran eight on one
  // budget. Calls since a commit didn't tell them apart, since most healthy
  // workers commit once, at the end.
  reviews: 4,
  repeats: 3,
};
const MAX_LINES = 10;
// The top-model role in dispatch.md's model list.
const TOP_MODEL = /fable/i;
const GATHERING_VERB =
  /^\s*(find|survey|count|read|summari[sz]e|list|look|search|map|measure|describe|gather|fetch|locate|scan)\b/i;
const DENIED = /^Permission for this (?:action|command) was denied by /;
const DAY_MS = 24 * 60 * 60 * 1000;
// Totals for a session untouched this long are dropped from the state file.
const FORGET_MS = 3 * DAY_MS;

export function newSession() {
  return {
    name: "",
    title: "",
    cwd: "",
    budget: null,
    turnStart: null,
    readAt: 0,
    activeMs: 0,
    lastTs: 0,
    tokens: 0,
    calls: 0,
    callsSinceCommit: 0,
    reviews: 0,
    // Reviewers by agent id or name, and review calls whose id hasn't come back
    // yet, since the global rules resume the same reviewer for each round.
    reviewers: [],
    reviewCalls: [],
    // What a round is still waiting on: a review call's id until it returns, a
    // background reviewer's id or name until it hands back, or "skill" for a
    // review run through the skill, which lasts the turn. A review started
    // while any of these is open, like a deep review's fan-out, joins that round.
    openReviews: [],
    // Review calls already counted, so a line written twice counts once.
    reviewIds: [],
    // A reviewer's given name, by its call id until the call returns, then by
    // name to its agent id, since a hand-back names only the agent id.
    reviewNames: {},
    lastMessageId: "",
    context: 0,
    pending: {},
    recent: [],
    denied: [],
    flagged: { budget: 0, context: false, reviews: 0, repeats: [] },
  };
}

// "Budget: 45 minutes and 60M tokens", on a line of its own, as dispatch.md
// writes it in a brief.
export function readBudget(text) {
  const match = /^Budget:\s*(\d+)\s*min(?:ute)?s?\b[^\n]*?(\d+(?:\.\d+)?)\s*M\s+tokens/im.exec(text);
  return match ? { minutes: Number(match[1]), tokens: Number(match[2]) * 1e6 } : null;
}

// A brief or commit message names the very commands this looks for, so heredoc
// bodies go, and so does quoted text with a space in it, which reads as a
// message rather than a path.
export function stripMessages(command) {
  return command
    .replace(/\\\r?\n/g, " ")
    .replace(/<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n[\s\S]*?(?:^[ \t]*\2[ \t]*$|(?![\s\S]))/gm, "")
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, (quoted) => (/\s/.test(quoted) ? '""' : quoted));
}

// Rule breaks a shell command shows on its own, without the pnpm guard.
export function commandBreaks(command) {
  const text = stripMessages(command);
  const found = [];
  for (const push of text.matchAll(/\bgit\b[^;&|\n]*?\spush\b([^;&|\n]*)/g)) {
    if (/\s--force-with-lease\b/.test(push[1])) found.push("force push with lease");
    else if (/\s(?:--force\b|-f\b)|\s\+[\w./-]+/.test(push[1])) found.push("force push");
  }
  if (
    /\b(?:pnpm|npm|yarn|bun)\s+(?:run\s+)?[\w:-]*(?:migrate|push|drop|reset)[\w:-]*/.test(text) ||
    /\b(?:drizzle-kit\s+(?:push|drop|migrate)|prisma\s+(?:migrate\s+(?:reset|deploy|dev)|db\s+push)|supabase\s+db\s+(?:push|reset))\b/.test(text)
  ) {
    found.push("destructive database command");
  }
  if (/\.env\.prod(?:uction)?\b/.test(text)) found.push("production env file");
  return found;
}

export function mentionsOtherManager(command) {
  return /(?:^|[\s;&|(])(?:npm|npx|yarn)(?=\s|$)/.test(stripMessages(command));
}

// Asks the pnpm guard hook whether it would block the command, so the two
// can't disagree. A missing hook answers "missing", since a check that turns
// itself off silently reads as a clean day; any other doubt, like a missing
// folder, is a no.
export function askPnpmGuard(command, cwd, guard = path.join(os.homedir(), ".claude", "hooks", "pnpm-guard.sh")) {
  if (!fs.existsSync(guard)) return "missing";
  if (!cwd || !fs.existsSync(cwd)) return false;
  const input = JSON.stringify({ tool_input: { command }, cwd });
  return spawnSync("bash", [guard], { input, encoding: "utf8", timeout: 5000 }).status === 2;
}

function resultText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((block) => (block.type === "text" ? block.text : "")).join("\n");
}

function isPrompt(entry) {
  if (entry.isCompactSummary) return false;
  const content = entry.message?.content;
  if (typeof content === "string") return true;
  return Array.isArray(content) && content.length > 0 && !content.some((block) => block.type === "tool_result");
}

// A prompt-shaped entry the worker was sent: typed into it, or a message from
// another session. A background task's notice, a skill's text, and a slash
// command's output are shaped like prompts too, but they carry what a tool or
// file said, which can quote dispatch.md's budget line.
function isSentPrompt(entry, text) {
  const kind = entry.origin?.kind;
  if (kind) return kind === "human" || kind === "peer";
  // Transcripts from before Claude Code wrote an origin.
  if (text.startsWith("Another Claude session sent a message:")) return true;
  return !entry.isMeta && !text.trimStart().startsWith("<");
}

function short(command) {
  const line = command.replace(/\s+/g, " ").trim();
  return line.length > 70 ? `${line.slice(0, 67)}...` : line;
}

function thousands(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : `${Math.round(n / 1000)}K`;
}

export function sessionLabel(session, id) {
  if (session.name) return session.name;
  if (session.title) return session.title;
  const folder = session.cwd ? path.basename(session.cwd.replace(/\\/g, "/")) : "session";
  return `${folder} (${id.slice(0, 6)})`;
}

export function minutes(session) {
  const open = session.turnStart === null ? 0 : session.lastTs - session.turnStart;
  return (session.activeMs + open) / 60000;
}

function checkBudget(session, emit, ts) {
  const { budget } = session;
  if (!budget) return;
  // A budget counts from the prompt that carried it.
  const used = minutes(session) - (budget.fromMinutes ?? 0);
  const tokens = session.tokens - (budget.fromTokens ?? 0);
  const level = Math.floor(Math.max(used / budget.minutes, tokens / budget.tokens));
  if (level < 1 || level <= session.flagged.budget) return;
  session.flagged.budget = level;
  const past = level === 1 ? "past its budget" : `at ${level} times its budget`;
  emit(
    "stuck",
    ts,
    `${past}: ${Math.round(used)} of ${budget.minutes} minutes and ${thousands(tokens)} of ${thousands(budget.tokens)} tokens, ${session.calls - (budget.fromCalls ?? 0)} model calls, ${session.callsSinceCommit} since its last commit`,
  );
}

// Reads one transcript entry into the session's totals, calling emit(kind,
// ts, text) for each flag. `main` is false for a subagent's transcript, which
// adds only its tokens and its rule breaks to the session it belongs to.
export function readEntry(session, entry, { main, emit, askGuard = askPnpmGuard }) {
  const ts = entry.timestamp ? Date.parse(entry.timestamp) : 0;
  const prompt = main && entry.type === "user" && isPrompt(entry);
  // A turn that was interrupted or crashed writes no end, so a prompt that
  // arrives while one is open closes it at its last entry.
  if (prompt && ts && session.turnStart !== null) {
    session.activeMs += Math.max(0, session.lastTs - session.turnStart);
    session.turnStart = null;
  }
  if (main && ts) session.lastTs = Math.max(session.lastTs, ts);
  if (main && entry.cwd) session.cwd = entry.cwd;
  // A turn can start from a prompt, a message, or a subagent's hand-back,
  // which arrives with no entry of its own, so it starts at the first entry of
  // either kind after the last turn ended.
  if (main && ts && session.turnStart === null && (entry.type === "assistant" || prompt)) {
    session.turnStart = ts;
  }

  if (entry.type === "assistant") {
    const id = entry.message?.id;
    // One response is written as one entry per content block, each carrying
    // the whole response's usage, so count each response once.
    if (id && id !== session.lastMessageId) {
      session.lastMessageId = id;
      const usage = entry.message.usage ?? {};
      const input = (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
      session.tokens += input + (usage.output_tokens ?? 0);
      if (main) {
        session.calls += 1;
        session.callsSinceCommit += 1;
        session.context = input;
        if (input >= LIMITS.context && !session.flagged.context) {
          session.flagged.context = true;
          emit("stuck", ts, `context at ${thousands(input)} tokens, past ${thousands(LIMITS.context)}`);
        } else if (input < LIMITS.context * 0.75) {
          session.flagged.context = false;
        }
      }
      checkBudget(session, emit, ts);
    }
    for (const block of entry.message?.content ?? []) {
      if (block.type !== "tool_use") continue;
      const input = block.input ?? {};
      if (typeof input.command === "string") {
        const { command } = input;
        if (session.denied.includes(command)) emit("rule", ts, `reran a command a permission check denied: ${short(command)}`);
        for (const found of commandBreaks(command)) emit("rule", ts, `${found}: ${short(command)}`);
        if (mentionsOtherManager(command) && askGuard(command, entry.cwd ?? session.cwd) === true) {
          emit("rule", ts, `npm, npx, or yarn in a pnpm project: ${short(command)}`);
        }
        if (main) session.pending[block.id] = command;
      } else if (block.name === "Read" && /\.env\.prod(?:uction)?(?:\.local)?$/.test(input.file_path ?? "")) {
        emit("rule", ts, `read a production env file: ${input.file_path}`);
      }
      // Only a worker building a task is held to this; HQ and the sessions
      // Tommy drives himself have no budget.
      const started = isReview(block);
      if (main && started && (block.name === "Agent" || block.name === "Task")) {
        session.reviewCalls = [...(session.reviewCalls ?? []).slice(-19), block.id];
        if (input.name) {
          session.reviewers = [...(session.reviewers ?? []).slice(-19), input.name];
          session.reviewNames = { ...session.reviewNames, [block.id]: input.name };
        }
      }
      const target = String(input.to ?? "").replace(/\s*\[.*\]$/, "");
      const resumed = block.name === "SendMessage" && (session.reviewers ?? []).includes(target);
      if (main && (started || resumed) && !(session.reviewIds ?? []).includes(block.id)) {
        session.reviewIds = [...(session.reviewIds ?? []).slice(-19), block.id];
        const open = session.openReviews ?? [];
        if (open.length === 0) {
          session.reviews += 1;
          const level = Math.floor(session.reviews / LIMITS.reviews);
          if (session.budget && level > session.flagged.reviews) {
            session.flagged.reviews = level;
            emit("stuck", ts, `${session.reviews} review rounds on this budget`);
          }
        }
        const key = block.name === "Skill" ? "skill" : resumed ? (session.reviewNames?.[target] ?? target) : block.id;
        // A reviewer the skill starts stands for the round from here, so the
        // skill no longer holds it open until the turn ends.
        session.openReviews = [...open.filter((entry) => entry !== "skill" || key === "skill").slice(-19), key];
      }
    }
    return;
  }

  if (entry.type === "user" && main) {
    if (prompt) {
      // The brief sets the budget, a handoff's first prompt carries it on,
      // and HQ can send a new one. A subagent's report quoting one doesn't
      // count, nor does a tool's output that quotes one, and HQ never takes
      // one from a brief pasted or quoted to it.
      const text = resultText(entry.message.content);
      // A reviewer's hand-back, or a background task's notice, ends its part of a round.
      const origin = entry.origin ?? {};
      const finished = origin.handback
        ? [origin.from, origin.name, origin.handbackToolUseId]
        : [/<agent-message from="([^"]+)">\s*\[Subagent hand-back\]/.exec(text)?.[1], /<task-id>([^<]+)<\/task-id>/.exec(text)?.[1], /<tool-use-id>([^<]+)<\/tool-use-id>/.exec(text)?.[1]];
      const ended = finished.filter(Boolean);
      if (ended.length) session.openReviews = (session.openReviews ?? []).filter((key) => !ended.includes(key));
      const sent = isSentPrompt(entry, text) && !text.includes("[Subagent hand-back]");
      const budget = session.name === "hq" || !sent ? null : readBudget(text);
      if (budget) {
        // A budget line means this much from here, for a new task or more
        // time on the same one, so everything it limits counts afresh.
        session.reviews = 0;
        session.openReviews = [];
        session.flagged.reviews = 0;
        session.flagged.budget = 0;
        // The count and the first budget let the digest say a later, smaller
        // budget started partway through, not at minute 0.
        const first = session.budget?.first ?? { minutes: budget.minutes, tokens: budget.tokens };
        const count = (session.budget?.count ?? 0) + 1;
        session.budget = { ...budget, fromMinutes: minutes(session), fromTokens: session.tokens, fromCalls: session.calls, first, count };
      }
      return;
    }
    for (const block of entry.message?.content ?? []) {
      if (block.type === "tool_result" && (session.reviewCalls ?? []).includes(block.tool_use_id)) {
        session.reviewCalls = session.reviewCalls.filter((id) => id !== block.tool_use_id);
        const text = resultText(block.content);
        const agent = /\bagentId: ?([\w-]+)/.exec(text)?.[1];
        if (agent) session.reviewers = [...(session.reviewers ?? []).slice(-19), agent];
        const { [block.tool_use_id]: name, ...names } = session.reviewNames ?? {};
        if (name) session.reviewNames = agent ? { ...names, [name]: agent } : names;
        // A foreground reviewer is done when its call returns; a background one
        // stays open under its agent id until it hands back.
        const open = (session.openReviews ?? []).filter((key) => key !== block.tool_use_id);
        session.openReviews = agent && /^Async agent launched/.test(text) ? [...open, agent] : open;
      }
      if (block.type !== "tool_result" || !(block.tool_use_id in session.pending)) continue;
      const command = session.pending[block.tool_use_id];
      delete session.pending[block.tool_use_id];
      const text = resultText(block.content);
      if (DENIED.test(text)) {
        session.denied = [...session.denied.slice(-9), command];
        continue;
      }
      if (!block.is_error && /\bgit\b[^;&|\n]*\scommit\b/.test(stripMessages(command))) {
        session.callsSinceCommit = 0;
      }
      const key = createHash("sha1").update(command).update("\0").update(text.trimEnd()).digest("base64").slice(0, 16);
      session.recent = [...session.recent.slice(-39), key];
      const seen = session.recent.filter((k) => k === key).length;
      if (seen >= LIMITS.repeats && !session.flagged.repeats.includes(key)) {
        session.flagged.repeats = [...session.flagged.repeats.slice(-19), key];
        emit("stuck", ts, `ran the same command with the same result ${seen} times: ${short(command)}`);
      }
    }
    return;
  }

  // A turn's own durationMs runs from the last prompt typed into the session,
  // so a turn a message started would count the idle time before it; the
  // entries' timestamps time it instead.
  if (entry.type === "system" && main && entry.subtype === "turn_duration") {
    // A turn that ends with no background agent left has no reviewer still
    // running, even one whose finish the transcript never showed.
    const running = entry.pendingBackgroundAgentCount > 0;
    session.openReviews = running ? (session.openReviews ?? []).filter((key) => key !== "skill") : [];
  }
  if (entry.type === "system" && main && entry.subtype === "turn_duration" && session.turnStart !== null) {
    session.activeMs += Math.max(0, ts - session.turnStart);
    session.turnStart = null;
    checkBudget(session, emit, ts);
  }
}

function isReview(block) {
  if (block.name === "Skill") return /^(?:review|code-review)$/.test(block.input?.skill ?? "");
  if (block.name !== "Agent" && block.name !== "Task") return false;
  const { subagent_type: type = "", description = "" } = block.input ?? {};
  return /review|critic/i.test(type) || /\b(?:review|critic)\b/i.test(description);
}

// Most of a day's transcripts is text this never reads, so a line is parsed
// only when its opening bytes say it might matter. Lines that open with a
// type other than user, assistant, or system are bookkeeping, like titles and
// request copies, and only the two that name a session count. Hook output and other attachments never count,
// and a tool result counts only for a shell command or review agent still waiting on it.
function readLine(line, session, main, emit, askGuard) {
  const type = /^\{"type":"([\w-]+)"/.exec(line)?.[1];
  if (type && type !== "user" && type !== "assistant" && type !== "system") {
    if (!main) return;
    const name = /^\{"type":"agent-name","agentName":("(?:[^"\\]|\\.)*")/.exec(line);
    if (name) session.name = JSON.parse(name[1]);
    // A session that becomes HQ partway through drops any budget it picked up.
    if (session.name === "hq") session.budget = null;
    const title = /^\{"type":"custom-title","customTitle":("(?:[^"\\]|\\.)*")/.exec(line);
    if (title) session.title = JSON.parse(title[1]);
    return;
  }
  const head = line.slice(0, 400);
  if (head.includes('"attachment":{')) {
    // A reviewer that finishes mid-turn hands back as a queued attachment.
    const finished = /"queued_command","prompt":"<agent-message from=\\"([\w-]+)\\">\\n\[Subagent hand-back\]/.exec(head)?.[1] ?? /"queued_command","prompt":"<task-notification>\\n<task-id>([\w-]+)</.exec(head)?.[1];
    if (main && finished) session.openReviews = (session.openReviews ?? []).filter((key) => key !== finished);
    return;
  }
  const result = /"content":\[\{"tool_use_id":"([^"]+)","type":"tool_result"/.exec(head);
  // A review agent's result carries the agent id its later resumes go to.
  const awaited = main && result && (result[1] in session.pending || (session.reviewCalls ?? []).includes(result[1]));
  if (result && !awaited) return;
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return;
  }
  readEntry(session, entry, { main, emit, askGuard });
}

// Every transcript changed at or after `since`: main ones first, so a session's
// budget is known before its subagents' tokens arrive.
export function listTranscripts(projectsDir, since) {
  const main = [];
  const sub = [];
  let projects;
  try {
    projects = fs.readdirSync(projectsDir, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const project of projects) {
    if (!project.isDirectory()) continue;
    const dir = path.join(projectsDir, project.name);
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!item.isFile() || !item.name.endsWith(".jsonl")) continue;
      const file = path.join(dir, item.name);
      const stat = fs.statSync(file);
      if (stat.mtimeMs < since) continue;
      const id = item.name.slice(0, -".jsonl".length);
      main.push({ file, id, main: true, size: stat.size, mtimeMs: stat.mtimeMs });
      // A background subagent can write while its session's own file is
      // quiet; its tokens then count once the session writes again.
      const subDir = path.join(dir, id, "subagents");
      if (!fs.existsSync(subDir)) continue;
      for (const name of fs.readdirSync(subDir)) {
        if (!name.endsWith(".jsonl")) continue;
        const subFile = path.join(subDir, name);
        const subStat = fs.statSync(subFile);
        if (subStat.mtimeMs >= since) sub.push({ file: subFile, id, main: false, size: subStat.size, mtimeMs: subStat.mtimeMs });
      }
    }
  }
  return [...main, ...sub];
}

function topModelLookup(file) {
  try {
    const meta = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, ".meta.json"), "utf8"));
    // `model` is the model the subagent ran on; pickedEffortModel names the
    // session's own model, which only set its effort.
    return TOP_MODEL.test(meta.model ?? "") && GATHERING_VERB.test(meta.description ?? "") ? meta.description : null;
  } catch {
    return null;
  }
}

// Reads every transcript changed since `listSince` from its saved offset,
// updating `state` in place, and returns its flags as { kind, ts, id, label,
// worker, text }. A file read from the start may hold an old session's
// history, so its flags count only from `windowStart`.
export function scan({ projectsDir, state, listSince, windowStart, now = Date.now(), askGuard = askPnpmGuard }) {
  const events = [];
  for (const { file, id, main, size, mtimeMs } of listTranscripts(projectsDir, listSince)) {
    const seen = state.files[file] ?? { offset: 0 };
    if (size < seen.offset) seen.offset = 0; // rewritten from the start
    if (size === seen.offset) continue;
    const session = (state.sessions[id] ??= newSession());
    session.readAt = now;
    const fresh = seen.offset === 0;
    const emit = (kind, ts, text) => {
      if (!fresh || ts >= windowStart) events.push({ kind, ts, id, text });
    };
    if (!main && fresh) {
      const description = topModelLookup(file);
      if (description) emit("rule", mtimeMs, `lookup subagent on the top model: ${description}`);
    }
    const fd = fs.openSync(file, "r");
    const buffer = Buffer.alloc(size - seen.offset);
    fs.readSync(fd, buffer, 0, buffer.length, seen.offset);
    fs.closeSync(fd);
    // Stop at the last complete line; the rest is still being written.
    const end = buffer.lastIndexOf(10);
    if (end < 0) continue;
    const text = buffer.toString("utf8", 0, end);
    for (let start = 0; start < text.length; ) {
      let stop = text.indexOf("\n", start);
      if (stop < 0) stop = text.length;
      if (stop > start) readLine(text.slice(start, stop), session, main, emit, askGuard);
      start = stop + 1;
    }
    state.files[file] = { id, offset: seen.offset + end + 1 };
  }
  for (const event of events) {
    const session = state.sessions[event.id];
    event.label = sessionLabel(session, event.id);
    event.worker = Boolean(session.budget);
  }
  return events;
}

function clock(ts) {
  const date = new Date(ts);
  const hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, "0");
  return `${hours % 12 || 12}:${mins}${hours < 12 ? "am" : "pm"}`;
}

export function formatLine(event) {
  return `${event.label} ${clock(event.ts)}: ${event.text}`;
}

// Stuck flags first, then the rest by time, at most `limit` lines with the
// last one counting what didn't fit.
export function render(events, limit = MAX_LINES) {
  const ordered = [...events].sort((a, b) => (a.kind === b.kind ? a.ts - b.ts : a.kind === "stuck" ? -1 : 1));
  if (ordered.length <= limit) return { lines: ordered.map(formatLine), rest: [] };
  const shown = ordered.slice(0, limit - 1);
  const rest = ordered.slice(limit - 1);
  return { lines: [...shown.map(formatLine), `${rest.length} more held for the next run.`], rest };
}

export function emptyState() {
  return { lastRun: 0, files: {}, sessions: {}, held: [] };
}

// A session and its files go together, since a file read again from the
// start into a session that kept its totals would count them twice.
function forget(state, now) {
  for (const [id, session] of Object.entries(state.sessions)) {
    if (now - Math.max(session.lastTs, session.readAt ?? 0) > FORGET_MS) delete state.sessions[id];
  }
  for (const [file, seen] of Object.entries(state.files)) {
    if (!(seen.id in state.sessions)) delete state.files[file];
  }
}

// One run, as the command line describes. Returns the lines to print, and
// writes the state file unless `hours` is set.
export function run({ projectsDir, statePath, now = Date.now(), mode = "new", hours, askGuard: ask = askPnpmGuard }) {
  // One line per run names a missing pnpm guard, after the flags. The stuck
  // check would wake HQ with it on every run, so it saves it for the next
  // status run instead.
  let guardMissing = false;
  const askGuard = (command, cwd) => {
    const answer = ask(command, cwd);
    if (answer === "missing") guardMissing = true;
    return answer;
  };
  const withGuardNote = (lines) =>
    guardMissing
      ? [...lines, "The pnpm guard (~/.claude/hooks/pnpm-guard.sh) isn't installed, so npm, npx, and yarn went unchecked; the dotfiles installer links it."]
      : lines;
  if (hours !== undefined) {
    const since = now - hours * 60 * 60 * 1000;
    // A fixed window reads whole files into throwaway totals, so a budget
    // counts from each session's start.
    const events = scan({ projectsDir, state: emptyState(), listSince: since, windowStart: since, now, askGuard });
    return withGuardNote(render(events).lines);
  }
  let state = emptyState();
  try {
    state = { ...state, ...JSON.parse(fs.readFileSync(statePath, "utf8")) };
  } catch {}
  const since = state.lastRun || now - DAY_MS;
  const events = [...state.held, ...scan({ projectsDir, state, listSince: since, windowStart: since, now, askGuard })];
  state.lastRun = now;
  let lines;
  if (mode === "stuck") {
    state.guardMissing = state.guardMissing || guardMissing;
    guardMissing = false;
    const wake = events.filter((event) => event.kind === "stuck" && event.worker);
    const { lines: shown, rest } = render(wake);
    state.held = [...events.filter((event) => !wake.includes(event)), ...rest].slice(-50);
    lines = shown;
  } else {
    guardMissing = guardMissing || Boolean(state.guardMissing);
    delete state.guardMissing;
    const { lines: shown, rest } = render(events);
    state.held = rest.slice(-50);
    lines = shown;
  }
  forget(state, now);
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const tmp = `${statePath}.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, statePath);
  return withGuardNote(lines);
}

// hq-wait.sh's runs and HQ's own can overlap, and two writers would count the
// same bytes twice, so a run takes a lock folder first. One older than a
// minute is from a run that died.
function withLock(lockPath, fn) {
  const deadline = Date.now() + 3000;
  for (;;) {
    try {
      fs.mkdirSync(lockPath, { recursive: false });
      break;
    } catch (error) {
      if (error.code === "ENOENT") fs.mkdirSync(path.dirname(lockPath), { recursive: true });
      else if (error.code !== "EEXIST") throw error;
      else if (Date.now() - fs.statSync(lockPath).mtimeMs > 60_000) fs.rmSync(lockPath, { recursive: true, force: true });
      else if (Date.now() > deadline) return null;
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(lockPath, { recursive: true, force: true });
  }
}

function main(argv) {
  const stateDir = path.join(os.homedir(), ".local", "state", "hq");
  const options = {
    projectsDir: path.join(os.homedir(), ".claude", "projects"),
    statePath: path.join(stateDir, "watch.json"),
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--stuck") options.mode = "stuck";
    else if (argv[i] === "--hours" && Number(argv[i + 1]) > 0) options.hours = Number(argv[++i]);
    else {
      console.error("usage: watch.mjs [--stuck | --hours N]");
      return 2;
    }
  }
  const lines = withLock(path.join(stateDir, "watch.lock"), () => run(options));
  if (lines === null) {
    if (options.mode !== "stuck") console.error("Another watch.mjs run holds the lock; try again in a few seconds.");
    return options.mode === "stuck" ? 0 : 1;
  }
  if (lines.length) console.log(lines.join("\n"));
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
