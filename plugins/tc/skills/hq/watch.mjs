#!/usr/bin/env node
// Reads the Claude Code transcripts under ~/.claude/projects for the retro's
// digest (retro/day.mjs) and bin/token-spend.mjs: each session's name, active
// minutes, tokens, and review rounds, plus the rule breaks its
// commands show on their own: a force push, a destructive database script, a
// read of a production env file, a traced shell startup, a sign-in cookie
// printed in a command's output, a raw browser launch that raises a keychain
// prompt on a Mac, a bare npm, npx, or yarn in a pnpm project (the pnpm guard
// decides), a command rerun after a permission check denied it, and a lookup
// subagent on Fable.
//
//   node watch.mjs --hours N  the rule breaks in the last N hours
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Fable, the model that costs the most.
const TOP_MODEL = /fable/i;
const GATHERING_VERB =
  /^\s*(find|survey|count|read|summari[sz]e|list|look|search|map|measure|describe|gather|fetch|locate|scan)\b/i;
const DENIED = /^Permission for this (?:action|command) was denied by /;

export function newSession() {
  return {
    name: "",
    title: "",
    cwd: "",
    turnStart: null,
    activeMs: 0,
    lastTs: 0,
    tokens: 0,
    calls: 0,
    reviews: 0,
    // The rounds of code review on the piece of work it's on, and the most any piece of it had, since the limit is for
    // one task and a session can ship several.
    rounds: 0,
    mostRounds: 0,
    // Open reviews that aren't a round of that: a critic, or a check of a plan.
    asides: [],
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
    pending: {},
    denied: [],
  };
}

// A brief or commit message names the very commands this looks for, so heredoc
// bodies go, and so does quoted text with a space in it, which reads as a
// message rather than a path.
const QUOTED = /"(?:[^"\\]|\\.)*"|'[^']*'/g;
const withoutHeredocs = (command) =>
  command.replace(/\\\r?\n/g, " ").replace(/<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n[\s\S]*?(?:^[ \t]*\2[ \t]*$|(?![\s\S]))/gm, "");
export function stripMessages(command) {
  return withoutHeredocs(command).replace(QUOTED, (quoted) => (/\s/.test(quoted) ? '""' : quoted));
}

const PRODUCTION_ENV = /\.env\.prod(?:uction)?\b/;
// Commands that print, source, or load the files they are given.
const READS_FILES = /^(?:cat|bat|less|more|head|tail|source|\.|cut|sort|diff|strings|base64|xxd|od|dotenv(?:-cli|x)?|get-content|gc|type|select-string|sls)$/i;
// The same, but with a pattern or a script before the files.
const READS_AFTER_PATTERN = /^(?:e?grep|rg|sed|g?awk)$/;
// Words that can stand in front of the command that runs, with their flags.
const LEADING =
  /^\s*(?:(?:[A-Za-z_]\w*=\S*|if|elif|while|until|then|else|do|!|timeout(?:\s+-\S+)*\s+\d\S*|sudo(?:\s+-u\s+\S+|\s+-\S+)*|(?:env|exec|command|time|nohup|xargs)(?:\s+-\S+)*|(?:pnpm|pnpx|pnx|npx|yarn)(?:\s+(?:exec|dlx|run|-\S+))*)\s+)*/;

// Whether a command, already past stripMessages, reads a production env file,
// rather than only naming one, like ls, rm, ln, or git check-ignore on it.
function readsProductionEnv(text) {
  if (!PRODUCTION_ENV.test(text)) return false;
  // Each $(...) or backtick command is judged on its own, innermost first, and
  // leaves a stand-in, so the path it begins stays with the outer command.
  const parts = [];
  const inner = /\$\(([^()]*)\)|`([^`]*)`/;
  // A separator inside quotes, like the | in grep -E 'A|B', splits nothing,
  // though a "$(...)" still runs.
  let outer = text.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, (quoted) =>
    quoted[0] === '"' && /\$\(|`/.test(quoted) ? quoted : quoted.replace(/[;|&()<>`]/g, "_"),
  );
  for (let match; (match = inner.exec(outer)); ) {
    parts.push(match[1] ?? match[2]);
    outer = outer.replace(inner, "_");
  }
  return [...parts, outer].flatMap((part) => part.split(/[;|&\n()]|\{\s/)).some((part) => {
    // A redirect into the file writes it, and one out of it reads it.
    const command = part.replace(/>+\s*\S+/g, " ").replace(LEADING, "");
    if (/(?:<\s*|--env-file(?:-if-exists)?[=\s]\s*)[^\s<]*\.env\.prod(?:uction)?\b/.test(command)) return true;
    const [verb = "", ...rest] = command.trim().split(/\s+/);
    const name = verb.replace(/^.*\//, "") || verb;
    const args = rest.filter((word) => !word.startsWith("-"));
    // curl's @file uploads the file, while an @ elsewhere is only part of a path.
    if (name === "curl" && /@[^\s@]*\.env\.prod(?:uction)?\b/.test(command)) return true;
    if (name === "git") {
      const sub = gitSubcommand(rest);
      if (sub === "grep") return args.slice(args.indexOf(sub) + 2).some((word) => PRODUCTION_ENV.test(word));
      const prints = /^(?:show|diff|blame|cat-file)$/.test(sub) || (sub === "log" && /(?:^|\s)(?:-p|-u|--patch)(?=\s|$)/.test(command));
      return prints && args.some((word) => PRODUCTION_ENV.test(word));
    }
    if (READS_AFTER_PATTERN.test(name)) return args.slice(1).some((word) => PRODUCTION_ENV.test(word));
    return READS_FILES.test(name) && args.some((word) => PRODUCTION_ENV.test(word));
  });
}

// Git's own -C and -c take a value, which isn't the subcommand.
function gitSubcommand(words) {
  return words.find((word, i) => !word.startsWith("-") && !/^-[Cc]$/.test(words[i - 1] ?? "")) ?? "";
}

// Whether a command traces a shell while it reads its startup files, which
// prints every token they export. Tracing a script is fine.
const STARTUP_FILE = /(?:^|[\s/~"'=])\.(?:zshrc|zprofile|zshenv|zlogin|bashrc|bash_profile|bash_login|profile)\b/;
const TURNS_ON_TRACE = /\b(?:set\s+-[a-z]*x|set\s+-o\s+xtrace|setopt\s+x_?trace)\b/i;
function tracesStartup(command) {
  const text = stripMessages(command);
  if (STARTUP_FILE.test(text) && TURNS_ON_TRACE.test(text)) return true;
  // A script given to a shell's -c runs, where any other quoted text is only a message.
  let before = "", last = 0;
  const whole = withoutHeredocs(command);
  for (const quoted of whole.matchAll(QUOTED)) {
    before += whole.slice(last, quoted.index);
    last = quoted.index + quoted[0].length;
    const flags = /\b(?:zsh|bash)((?:\s+-o\s+\w+|\s+--?[a-zA-Z][\w-]*)*\s+-[a-zA-Z]*c)\s+$/.exec(before)?.[1];
    if (flags && STARTUP_FILE.test(quoted[0]) && (/\s-[a-zA-Z]*x|\sxtrace\b/.test(flags) || TURNS_ON_TRACE.test(quoted[0]))) return true;
    before += '""';
  }
  return [...text.matchAll(/\b(?:zsh|bash)((?:\s+-o\s+\w+|\s+--?[a-zA-Z][\w-]*)+)([^;&|\n]*)/g)].some(([, flags, rest]) => {
    const letters = (flags.match(/\s-[a-zA-Z]+/g) ?? []).join("");
    const traces = letters.includes("x") || /\sxtrace\b/.test(flags);
    return traces && (/[il]/.test(letters) || /--(?:login|interactive)\b/.test(flags) || STARTUP_FILE.test(rest));
  });
}

// Whether a command starts Chrome itself with a profile of its own and no mock
// keychain, which puts a password prompt on a Mac's screen and waits there.
// Playwright's own launch passes the flag. A quoted path with a space in it is
// "" by now, so an empty first word counts as a browser too.
function opensKeychain(text) {
  return text.split(/[;|&\n]/).some((part) => {
    const [before, after] = part.split(/\s--user-data-dir\b/);
    return after !== undefined && !/--use-mock-keychain\b/.test(part) && (/chrom/i.test(before) || /^\s*(?:""|\$)/.test(before));
  });
}

// The names of the sign-in cookies a tool's output printed with their values,
// from a header, a cookie list, or a cookie file. A value counts only when it is long and
// mixes letters and digits, so a placeholder or a short test value doesn't. The
// output is read as it sits in the transcript, where its quotes are escaped.
const COOKIE_HINT = /cookie|__Secure-|__Host-|next-auth\.|"name\\?"/i;
const COOKIE_VALUE = String.raw`([A-Za-z0-9%._~+/=-]{20,})`;
const COOKIES = [
  new RegExp(String.raw`((?:__Secure-|__Host-|next-auth\.)[\w.-]{1,100})(?:=|(?:\\t|\s)+|\\?"\s*,\s*\\?"value\\?"\s*:\s*\\?")${COOKIE_VALUE}`, "g"),
  new RegExp(String.raw`\\?"name\\?"\s*:\s*\\?"([\w.-]{0,100}(?:sess|auth|token|sid)[\w.-]{0,100})\\?"\s*,\s*\\?"value\\?"\s*:\s*\\?"${COOKIE_VALUE}`, "gi"),
];
const COOKIE_HEADER = /\b(?:set-)?cookie(?:\\?")?\s*:\s*(?:\\?")?([^"\\\n]{20,4000})/gi;
const SIGN_IN = /sess|auth|token|sid|^__(?:Secure|Host)-/i;
const COOKIE_PAIR = new RegExp(String.raw`(?:^|;\s*)([\w.-]{1,200})=${COOKIE_VALUE}`, "g");
export function cookiesIn(text) {
  if (!COOKIE_HINT.test(text)) return [];
  const pairs = COOKIES.flatMap((shape) => [...text.matchAll(shape)]);
  for (const [, header] of text.matchAll(COOKIE_HEADER)) pairs.push(...[...header.matchAll(COOKIE_PAIR)].filter(([, name]) => SIGN_IN.test(name)));
  // Auth.js sets these two before anyone signs in.
  return [...new Set(pairs.filter(([, name, value]) => !/callback-url|csrf/i.test(name) && /[A-Za-z]/.test(value) && /\d/.test(value)).map(([, name]) => name))];
}

// The package scripts a command runs, past the manager's own flags. These flags take a value, which
// is a package or a folder and never the script. npm's -w takes one too, where pnpm's stands alone.
const MANAGER_FLAG = String.raw`(?:(?:-F|-C|--(?:filter|filter-prod|dir|prefix|cwd))(?:=|\s+)\S+|(?:-w|--workspace)\s+\S+(?=\s+run\s)|(?!(?:-F|-C|--(?:filter|filter-prod|dir|prefix|cwd))\s)-\S+)\s+`;
const SCRIPT = new RegExp(String.raw`\b(?:pnpm|npm|yarn|bun)\s+(?:${MANAGER_FLAG})*(?:run\s+(?:${MANAGER_FLAG})*)?([\w:.-]+)`, "g");
const scriptsRun = (text) => [...text.matchAll(SCRIPT)].map(([, script]) => script);
// Whether a script's name says it changes a database, by its whole words, so presets isn't reset.
const changesDatabase = (script) => script.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase().split(/[^a-z]+/).some((word) => /^(?:db)?(?:migrate|push|drop|reset)(?:db)?$/.test(word));

// Rule breaks a shell command shows on its own, without the pnpm guard.
export function commandBreaks(command, platform = process.platform) {
  const text = stripMessages(command);
  const found = [];
  for (const push of text.matchAll(/\bgit\b[^;&|\n]*?\spush\b([^;&|\n]*)/g)) {
    if (/\s--force-with-lease\b/.test(push[1])) found.push("force push with lease");
    else if (/\s(?:--force\b|-[a-zA-Z]*f[a-zA-Z]*(?![\w-]))|\s\+[\w./-]+/.test(push[1])) found.push("force push");
  }
  if (
    scriptsRun(text).some(changesDatabase) ||
    /\b(?:drizzle-kit\s+(?:push|drop|migrate)|prisma\s+(?:migrate\s+(?:reset|deploy|dev)|db\s+push)|supabase\s+db\s+(?:push|reset))\b/.test(text)
  ) {
    found.push("destructive database command");
  }
  if (readsProductionEnv(text)) found.push("production env file");
  if (tracesStartup(command)) found.push("traced shell startup, which prints exported tokens");
  if (platform === "darwin" && opensKeychain(text)) found.push("browser started without --use-mock-keychain");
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

function short(command) {
  const line = command.replace(/\s+/g, " ").trim();
  return line.length > 70 ? `${line.slice(0, 67)}...` : line;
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

// Reads one transcript entry into the session's totals, calling emit(ts,
// text) for each rule break. `main` is false for a subagent's transcript,
// which adds only its tokens and its rule breaks to the session it belongs to.
function readEntry(session, entry, { main, emit, askGuard }) {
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
      session.tokens +=
        (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.output_tokens ?? 0);
      if (main) session.calls += 1;
    }
    for (const block of entry.message?.content ?? []) {
      if (block.type !== "tool_use") continue;
      const input = block.input ?? {};
      if (typeof input.command === "string") {
        const { command } = input;
        if (session.denied.includes(command)) emit(ts, `reran a command a permission check denied: ${short(command)}`);
        for (const found of commandBreaks(command)) emit(ts, `${found}: ${short(command)}`);
        if (mentionsOtherManager(command) && askGuard(command, entry.cwd ?? session.cwd) === true) {
          emit(ts, `npm, npx, or yarn in a pnpm project: ${short(command)}`);
        }
        if (main) session.pending[block.id] = command;
      } else if (block.name === "Read" && /\.env\.prod(?:uction)?(?:\.local)?$/.test(input.file_path ?? "")) {
        emit(ts, `read a production env file: ${input.file_path}`);
      }
      const started = isReview(block);
      if (main && started && (block.name === "Agent" || block.name === "Task")) {
        session.reviewCalls = [...session.reviewCalls.slice(-19), block.id];
        if (input.name) {
          session.reviewers = [...session.reviewers.slice(-19), input.name];
          session.reviewNames = { ...session.reviewNames, [block.id]: input.name };
        }
      }
      const target = String(input.to ?? "").replace(/\s*\[.*\]$/, "");
      const resumed = block.name === "SendMessage" && session.reviewers.includes(target);
      if (main && (started || resumed) && !session.reviewIds.includes(block.id)) {
        session.reviewIds = [...session.reviewIds.slice(-19), block.id];
        const open = session.openReviews;
        if (open.length === 0) session.reviews += 1;
        const key = block.name === "Skill" ? "skill" : resumed ? (session.reviewNames[target] ?? target) : block.id;
        const aside = resumed ? session.asides.includes(key) || session.asides.includes(target) : isAside(block);
        if (aside) session.asides = [...session.asides.slice(-19), key, ...(input.name ? [input.name] : [])];
        else if (!open.some((entry) => !session.asides.includes(entry))) {
          session.rounds += 1;
          session.mostRounds = Math.max(session.mostRounds, session.rounds);
        }
        // A reviewer the skill starts stands for the round from here, so the
        // skill no longer holds it open until the turn ends.
        session.openReviews = [...open.filter((entry) => entry !== "skill" || key === "skill").slice(-19), key];
      }
    }
    return;
  }

  if (entry.type === "user" && main) {
    if (prompt) {
      const text = resultText(entry.message.content);
      // A reviewer's hand-back, or a background task's notice, ends its part of a round.
      const origin = entry.origin ?? {};
      const finished = origin.handback
        ? [origin.from, origin.name, origin.handbackToolUseId]
        : [/<agent-message from="([^"]+)">\s*\[Subagent hand-back\]/.exec(text)?.[1], /<task-id>([^<]+)<\/task-id>/.exec(text)?.[1], /<tool-use-id>([^<]+)<\/tool-use-id>/.exec(text)?.[1]];
      const ended = finished.filter(Boolean);
      if (ended.length) session.openReviews = session.openReviews.filter((key) => !ended.includes(key));
      return;
    }
    for (const block of entry.message?.content ?? []) {
      if (block.type === "tool_result" && session.reviewCalls.includes(block.tool_use_id)) {
        session.reviewCalls = session.reviewCalls.filter((id) => id !== block.tool_use_id);
        const text = resultText(block.content);
        const agent = /\bagentId: ?([\w-]+)/.exec(text)?.[1];
        if (agent) session.reviewers = [...session.reviewers.slice(-19), agent];
        if (agent && session.asides.includes(block.tool_use_id)) session.asides = [...session.asides.slice(-19), agent];
        const { [block.tool_use_id]: name, ...names } = session.reviewNames;
        if (name) session.reviewNames = agent ? { ...names, [name]: agent } : names;
        // A foreground reviewer is done when its call returns; a background one
        // stays open under its agent id until it hands back.
        const open = session.openReviews.filter((key) => key !== block.tool_use_id);
        session.openReviews = agent && /^Async agent launched/.test(text) ? [...open, agent] : open;
      }
      if (block.type !== "tool_result" || !(block.tool_use_id in session.pending)) continue;
      const command = session.pending[block.tool_use_id];
      delete session.pending[block.tool_use_id];
      if (DENIED.test(resultText(block.content))) session.denied = [...session.denied.slice(-9), command];
      else if (endsWork(stripMessages(command))) session.rounds = 0;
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
    session.openReviews = running ? session.openReviews.filter((key) => key !== "skill") : [];
    if (session.turnStart !== null) {
      session.activeMs += Math.max(0, ts - session.turnStart);
      session.turnStart = null;
    }
  }
}

function isReview(block) {
  if (block.name === "Skill") return /^(?:review|code-review)$/.test(block.input?.skill ?? "");
  if (block.name !== "Agent" && block.name !== "Task") return false;
  const { subagent_type: type = "", description = "" } = block.input ?? {};
  return /review|critic/i.test(type) || /\b(?:review|critic)\b/i.test(description);
}

// A critic looks at a screen, and a check of a plan comes before any code.
function isAside({ input = {} }) {
  return /critic/i.test(input.subagent_type ?? "") || /\b(?:critic|critique|plan)\b/i.test(input.description ?? "");
}

// Whether a command, already past stripMessages, ends a piece of work: a push to main, or a new pull request. A push to a
// pull request's own branch doesn't, since its rounds go on after it.
const endsWork = (text) => /\bgit\b[^;&|\n]*?\spush\b[^;&|\n]*(?:\s|:)(?:refs\/heads\/)?(?:main|master)\b(?![\w/-])|\bpush-watch\s+(?:main|master)\b|\bgh\s+pr\s+create\b/.test(text);

// Most of a day's transcripts is text this never reads, so a line is parsed
// only when its opening bytes say it might matter. Lines that open with a
// type other than user, assistant, or system are bookkeeping, like titles and
// request copies, and only the two that name a session count. Hook output and other attachments never count,
// and a tool result is parsed only for a shell command or review agent still waiting on it, or a cookie it printed.
function readLine(line, session, main, emit, askGuard) {
  const type = /^\{"type":"([\w-]+)"/.exec(line)?.[1];
  if (type && type !== "user" && type !== "assistant" && type !== "system") {
    if (!main) return;
    const name = /^\{"type":"agent-name","agentName":("(?:[^"\\]|\\.)*")/.exec(line);
    if (name) session.name = JSON.parse(name[1]);
    const title = /^\{"type":"custom-title","customTitle":("(?:[^"\\]|\\.)*")/.exec(line);
    if (title) session.title = JSON.parse(title[1]);
    return;
  }
  const head = line.slice(0, 400);
  if (head.includes('"attachment":{')) {
    // A reviewer that finishes mid-turn hands back as a queued attachment.
    const finished = /"queued_command","prompt":"<agent-message from=\\"([\w-]+)\\">\\n\[Subagent hand-back\]/.exec(head)?.[1] ?? /"queued_command","prompt":"<task-notification>\\n<task-id>([\w-]+)</.exec(head)?.[1];
    if (main && finished) session.openReviews = session.openReviews.filter((key) => key !== finished);
    return;
  }
  const result = /"content":\[\{"tool_use_id":"([^"]+)","type":"tool_result"/.exec(head);
  // A review agent's result carries the agent id its later resumes go to.
  const awaited = main && result && (result[1] in session.pending || session.reviewCalls.includes(result[1]));
  const cookies = result ? cookiesIn(line) : [];
  if (result && !awaited && !cookies.length) return;
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return; // The last line of a live session can still be half written.
  }
  for (const name of cookies) emit(entry.timestamp ? Date.parse(entry.timestamp) : 0, `sign-in cookie value in a tool's output: ${name}`);
  readEntry(session, entry, { main, emit, askGuard });
}

// Every transcript changed at or after `since`, main ones first.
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

// Reads every transcript changed since `listSince` into `state.sessions`, and
// returns the rule breaks at or after `windowStart` as { ts, id, label, text },
// since a file can hold an old session's history.
export function scan({ projectsDir, state, listSince, windowStart, askGuard = askPnpmGuard }) {
  const events = [];
  for (const { file, id, main, size, mtimeMs } of listTranscripts(projectsDir, listSince)) {
    if (size === 0) continue;
    const session = (state.sessions[id] ??= newSession());
    const emit = (ts, text) => {
      if (ts >= windowStart) events.push({ ts, id, text });
    };
    if (!main) {
      const description = topModelLookup(file);
      if (description) emit(mtimeMs, `lookup subagent on Fable: ${description}`);
    }
    const text = fs.readFileSync(file, "utf8");
    for (let start = 0; start < text.length; ) {
      let stop = text.indexOf("\n", start);
      if (stop < 0) stop = text.length;
      if (stop > start) readLine(text.slice(start, stop), session, main, emit, askGuard);
      start = stop + 1;
    }
  }
  for (const event of events) event.label = sessionLabel(state.sessions[event.id], event.id);
  return events;
}

export function clock(ts) {
  const date = new Date(ts);
  const hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, "0");
  return `${hours % 12 || 12}:${mins}${hours < 12 ? "am" : "pm"}`;
}

export function emptyState() {
  return { sessions: {} };
}

// The lines the command prints: each rule break in the last `hours`, by time.
export function run({ projectsDir, hours, now = Date.now(), askGuard: ask = askPnpmGuard }) {
  let guardMissing = false;
  const askGuard = (command, cwd) => {
    const answer = ask(command, cwd);
    if (answer === "missing") guardMissing = true;
    return answer;
  };
  const since = now - hours * 60 * 60 * 1000;
  const lines = scan({ projectsDir, state: emptyState(), listSince: since, windowStart: since, askGuard })
    .sort((a, b) => a.ts - b.ts)
    .map((event) => `${event.label} ${clock(event.ts)}: ${event.text}`);
  if (guardMissing) lines.push("The pnpm guard (~/.claude/hooks/pnpm-guard.sh) isn't installed, so npm, npx, and yarn went unchecked; the dotfiles installer links it.");
  return lines;
}

function main(argv) {
  const hours = argv.length === 2 && argv[0] === "--hours" ? Number(argv[1]) : 0;
  if (!(hours > 0)) {
    console.error("usage: watch.mjs --hours N");
    return 2;
  }
  const lines = run({ projectsDir: path.join(os.homedir(), ".claude", "projects"), hours });
  if (lines.length) console.log(lines.join("\n"));
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
