#!/usr/bin/env node
// For retro: one day's evidence from Claude Code, OpenCode and HQ's state,
// printed as a short digest so the retro session reads this instead of the
// transcripts themselves.
//
//   node day.mjs              today so far
//   node day.mjs 2026-12-06   that day
//   node day.mjs due          the last day that still needs something, or nothing: "2026-12-06" is a busy one with no finished retro,
//                             "2026-12-06 recap" one whose recap lacks what shipped after it, and "2026-12-06 quiet" a quieter one with none
//   node day.mjs due tonight  the same, with the day that's still going in it
//
// A day runs from 5am to 5am, so work after midnight belongs to the day it began and is never in two.
//
// It prints the sessions, leaving out throwaway test sessions, with their time, tokens, and reviews;
// subagents by model, with any gathering job on Fable; tool errors
// and hook blocks seen in more than one session or three times; every hook
// block on its own, since one is often a miss caught in time; the user's
// interrupts and corrections, with both counts for the trend line; pushes and posts; rule breaks the commands show; the
// day's closes and their Checks: lines; what the day's stories in Activity show
// that its lines don't: what went another round, waited longest, or is still open
// or broken; what looks wrong in the log itself; the day's fixes of a change from the
// 48 hours before; and the day's commits. Each item
// carries a session:line pointer for a narrow grep when it needs a closer look.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACTIVITY_DIR,
  ASK_OPEN,
  answersOf,
  askNumber,
  asksOf,
  dayIn,
  entriesOf,
  heardIn,
  linesIn,
  summariesOf,
} from "../../../../herdr-app/shared/activity.js";
import { needingDocs } from "../../../../bin/activity.mjs";
import { decisionsOf, storiesOf, troubleIn } from "../../../../herdr-app/shared/stories.js";
import { add, countRules, readKept } from "./kept.mjs";
import { clock, longStretches, raisedIn, sourceRows, spell, usualReply } from "./sources.mjs";
import {
  commandBreaks,
  emptyState,
  fileLines,
  listTranscripts,
  minutes,
  scan,
  sessionLabel,
  stripMessages,
} from "../hq/transcripts.mjs";

// The top-model role in hq's dispatch.md model list.
const TOP_MODEL = /fable/i;
// A description that opens with one of these is a gathering job.
const GATHERING =
  /^\s*(find|survey|count|read|summari[sz]e|list|look ?up|lookup|search|map|measure|describe|gather|fetch|locate|scan)\b/i;
// A push of one commit, like `git push origin 3da4a4f:main`, carries only
// that commit even from a shared checkout. So does one whose source is read
// from `git rev-parse`, directly or through a variable; `--abbrev-ref` and
// `--symbolic` print a name instead, so those don't count.
const SHA = /^[0-9a-f]{7,40}$/;
const REV_PARSE = /\$\(\s*git(?:\s+-C\s+\S+)?\s+rev-parse\s+(?![^)]*--(?:abbrev-ref|symbolic))[^)]*\)/g;
// A shell assignment, like `H="$(mktemp -d)"` or `export SHA=3da4a4f`.
const ASSIGNS = /(?:^|[\s;&|(])(?:export\s+)?([A-Za-z_]\w*)=("[^"]*"|'[^']*'|[^\s;&|)]+)/g;
// Deleting a remote branch, like `git push origin --delete old-branch`,
// publishes nothing.
const DELETES = /^git(?:\s+-[Cc]\s+\S+)*\s+push\b[^;&|\n]*\s(?:--delete|-d)\b/;
// A command run in a fake home or with a made-up PATH, as a test of the
// installer's own warnings does, warns about that fake machine, not this one.
const SETS_MACHINE = /(?:^|[\s;&|(])(?:HOME|PATH|USERPROFILE|APPDATA)=("[^"]*"|'[^']*'|[^\s;&|)]+)/g;
// PowerShell sets one as `$env:HOME = "..."`, reading the name in any case.
const SETS_MACHINE_PS = /\$env:(?:HOME|PATH|USERPROFILE|APPDATA)\s*=\s*("[^"]*"|'[^']*'|[^\s;&|)]+)/gi;
const FAKE_FOLDER = /scratchpad|[\\/](?:Temp|tmp)[\\/]|fake|nonexistent|mktemp/i;
// Where a throwaway test repo lives. Narrower than FAKE_FOLDER, which is for
// HOME values, so a real worktree named like `fake-home-guard` still counts.
const TEST_FOLDER = /scratchpad|[\\/](?:Temp|tmp)[\\/]/i;
// Where a throwaway test session starts: a scratchpad or temp folder, a cache
// folder like ~/.cache/screen-try, or a folder inside a worktree, like a
// worktree's plugins/tc/skills/hq, which no real task starts in.
const TEST_START =
  /scratchpad|[\\/](?:Temp|tmp)[\\/]|[\\/]\.cache[\\/]|[\\/]\.herdr[\\/]worktrees[\\/][^\\/]+[\\/][^\\/]+[\\/]|[\\/]\.claude[\\/]worktrees[\\/][^\\/]+[\\/]/i;
// HQ's one-command probes, like push-probe or bgprobe, owe no Checks: line.
const PROBE = /probe$/;
const POST =
  /(?:^|[;&|(\n]\s*)gh\s+(?:pr\s+(?:create|comment|edit|review)|issue\s+(?:create|comment|edit)|api\b[^\n]*(?:-X|--method)\s*(?:POST|PATCH|PUT))\b/;
// A prompt Tommy typed that pushes back on what a session did.
const CORRECTION =
  /^(?:no\b|nope|wait\b|stop\b|why\b|don'?t\b|didn'?t\b|that'?s not|not what|wrong|again\b|still\b|you (?:missed|forgot|didn'?t)|i said|i asked)/i;
const DENIED = /^Permission for this (?:action|command) was denied\b/;
// It opens the same way when Claude Code only stops a call to read a file first, which didn't run either.
const PAUSED = /\bThis is not a denial\b|\bReason: Auto mode (?:paused|did not run) this call\b/;
// A PreToolUse hook that blocked the call, like the push guard, so the
// command never ran.
const HOOK_BLOCKED = /^PreToolUse:\w+ hook error:(?: \[[^\]]*\]:)?\s*/;
// A worker's turn end that HQ made no call after for this long is a wake-up
// HQ's wait missed.
const LATE_WAKE_MINUTES = 15;
// The end of a close saved while its worker still waits, like "still waiting
// on the review" or "once the reviewer finishes".
const WAITING =
  /\b(?:still (?:running|waiting)|waiting (?:on|for)|until (?:it|they|the \w+) (?:finish|finishes|is done|are done)|once (?:it|they|the \w+|its \w+) (?:finish|finishes|is done|are done)|stays unpushed until)\b/i;
const WORKER_BRIEF = /^You are \S+, a worker HQ started\b/;
const MAX_ROWS = 15;
const STORY_ROWS = 7;
// When a day starts. By then the night's work has stopped and the next day's hasn't begun.
const DAY_STARTS = 5;
export const dayName = (at) => {
  const day = new Date(at - DAY_STARTS * 3600_000);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
};

// `arg` is the day, like 2026-12-06, or the one `now` is in.
export function localDay(arg = dayName(Date.now()), now = Date.now()) {
  const start = new Date(`${arg}T00:00:00`);
  // A day past the month's end, like 2026-02-31, rolls over; refuse it.
  if (Number.isNaN(start.getTime()) || start.getDate() !== Number(arg.slice(8, 10))) return null;
  start.setHours(DAY_STARTS);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { since: start.getTime(), until: Math.min(end.getTime(), now) };
}

// How many things shipping makes a day busy, and how many days back a missed retro is still worth writing.
const BUSY = 8,
  DAYS_BACK = 3,
  NIGHT_LEFT = 7 * 3600_000; // Till noon.
// The last thing a retro doc gets, so one without it was cut off and is written again.
const LAST_PART = /^### This retro\s*\n+\s*\S/m;
const retroDoc = (day) => path.join(os.homedir(), "docs", "retro", `Retro ${day}.md`);

// The latest day that still needs something, as { day, needs }, or null. It needs a "retro" when it was busy and has no finished one, a
// "recap" when what shipped isn't all in the one it has, and "quiet" is a recap for a day too quiet for a retro. `shipped` is when each thing
// did, and `recapped(day)` when its recap was written, if it was. The day still going counts only with `tonight`,
// and in its first hours the one that ended tonight is still the day before, since the last work can go on past 5am.
export function dueDay({ shipped, recapped, isDone, tonight = false, now = Date.now() }) {
  const isOver = tonight && now - localDay(dayName(now), now).since > NIGHT_LEFT;
  for (let back = isOver ? 0 : 1; back <= DAYS_BACK; back++) {
    const then = new Date(localDay(dayName(now), now).since);
    then.setDate(then.getDate() - back);
    const day = dayName(then.getTime()),
      { since, until } = localDay(day, now);
    const its = shipped.filter((at) => at >= since && at < until),
      isBusy = its.length >= BUSY;
    if (isBusy && !isDone(day)) return { day, needs: "retro" };
    if (its.some((at) => at > (recapped(day) ?? -Infinity))) return { day, needs: isBusy ? "recap" : "quiet" };
  }
  return null;
}
export const isFinished = (text) => LAST_PART.test(text.replace(/\r/g, ""));

// The review comments and other feedback a day's retro reads: from where the last finished one stopped, so what came in on an evening or a
// day off is read once. Read again after its own retro, as for a recap, a day keeps where that stopped. Null when a later day's retro came
// first, since that one read this day's too. `finished` is the days that have a finished retro.
export function feedbackStretch(day, until, kept, finished) {
  if (finished.some((one) => one > day)) return null;
  const stopped = (one) => kept.findLast((line) => line.day === one && line.until)?.until,
    last = finished
      .filter((one) => one < day)
      .sort()
      .at(-1);
  return {
    from: last ? (stopped(last) ?? localDay(last).until) : localDay(day).since,
    until: (finished.includes(day) && stopped(day)) || until,
  };
}
// Whether a CronCreate time came between the two, in local time, as Claude Code reads it.
function cameDue(cron, from, until) {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return false; // A refused call stays in the transcript, with whatever it was given.
  const [minute, hour, date, month, weekday] = fields;
  const fits = (field, value) =>
    field.split(",").some((part) => {
      const [range, step = 1] = part.split("/"),
        [low, high = part.includes("/") ? Infinity : low] =
          range === "*" ? [0, Infinity] : range.split("-").map(Number);
      return value >= low && value <= high && (value - low) % step === 0;
    });
  for (let at = Math.ceil(from / 60_000) * 60_000; at <= until; at += 60_000) {
    const then = new Date(at),
      day = then.getDay(),
      onDate = fits(date, then.getDate()),
      onWeekday = fits(weekday, day) || (day === 0 && fits(weekday, 7));
    // With both a date and a weekday named, either one does.
    const onDay = date === "*" || weekday === "*" ? onDate && onWeekday : onDate || onWeekday;
    if (onDay && fits(month, then.getMonth() + 1) && fits(minute, then.getMinutes()) && fits(hour, then.getHours()))
      return true;
  }
  return false;
}
// How long HQ's first words took after each message the user typed to it, the slowest first. `words` is each time HQ
// wrote any. What it wrote before a message reached it, further up in its transcript, answers something else.
export function repliesOf(told, words) {
  return told
    .map((one) => {
      const back = words.find(({ ts, file, line }) => ts > one.ts && (file !== one.file || line > one.line));
      return { ...one, took: back ? back.ts - one.ts : null };
    })
    .sort((a, b) => (b.took ?? Infinity) - (a.took ?? Infinity));
}
// Each stretch HQ ran on autopilot, up to the user's next message or an answer elsewhere, after which HQ ends it (`ended`), and only
// the part inside the day, with the workers started in it and the longest time without a start.
export function stretchesOf({ away, ended, started, since, until }) {
  const found = [];
  for (const { ts, where } of away) {
    if (found.at(-1)?.to > ts) continue; // Written again while it was on.
    const back = ended.find((one) => one > ts),
      from = Math.max(ts, since),
      to = back ?? until;
    if (to <= since) continue;
    const starts = started.filter((one) => one > from && one < to),
      marks = [from, ...starts, to];
    const gap = Math.max(...marks.slice(1).map((one, i) => one - marks[i]));
    found.push({ from, to, where, started: starts.length, gap, on: back === undefined });
  }
  return found;
}

function finishedDays() {
  const dir = path.dirname(retroDoc(""));
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {} // No retro yet.
  return names
    .map((name) => /^Retro (\d{4}-\d{2}-\d{2})\.md$/.exec(name)?.[1])
    .filter((day) => day && isFinished(fs.readFileSync(retroDoc(day), "utf8")));
}

// Groups errors that differ only in numbers, paths, or ids. A traceback is
// keyed by its last line, which names the error, not its opening line.
export function errorKey(text) {
  const lines = String(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const traceback =
    lines[0] === "Traceback (most recent call last):" ||
    (lines[0] === "Exit code 1" && lines[1] === "Traceback (most recent call last):");
  const first = traceback ? lines.at(-1) : (lines.find((line) => !/^Exit code \d+$/.test(line)) ?? "");
  return first
    .replace(/<\/?tool_use_error>/g, "")
    .replace(/[A-Za-z]:[\\/][^\s'"`,)]*|(?:~|\.{0,2})\/[^\s'"`,)]+/g, "<path>")
    .replace(/\b[0-9a-f]{7,}\b/gi, "<id>")
    .replace(/\d+/g, "N")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);
}

// A delete's "is it gone?" check, like `rm -rf <path>; ls -d <path>`: ls
// exits 2 because the rm worked. True only when the command exited 2, no
// line but an ls miss reads as a failure, and each missed path is one an
// earlier rm in the command named exactly, with only echo-like commands or
// tail and head between them, so a build that should have recreated it still counts.
const LS_MISSING = /^ls: cannot access '?(.+?)'?: No such file or directory$/;
const FAILURE = /error|fatal|failed|cannot|denied|not found|no such|invalid|refus|abort/i;
const HARMLESS = new Set(["echo", "printf", "true", "ls", "tail", "head"]);
function words(segment) {
  return [...segment.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)]
    .map((m) => m[1] ?? m[2] ?? m[3])
    .filter((word) => !word.startsWith("-") && !/^\d?>/.test(word))
    .map((word) => (word.length > 1 ? word.replace(/[\\/]+$/, "") : word));
}
function isGoneCheck(command, result) {
  const lines = String(result)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const exit = lines.find((line) => /^Exit code \d+$/.test(line));
  if (exit && exit !== "Exit code 2") return false;
  const output = lines.filter((line) => line !== exit);
  const missing = output.map((line) => line.match(LS_MISSING)?.[1]).filter(Boolean);
  if (!missing.length || output.some((line) => !LS_MISSING.test(line) && FAILURE.test(line))) return false;
  let removed = new Set();
  const cleared = new Set();
  for (const segment of String(command).split(/;|&&|\|\||\||\n/)) {
    const [name, ...args] = words(segment);
    if (name === "rm") args.forEach((arg) => removed.add(arg));
    else if (name === "ls") args.filter((arg) => removed.has(arg)).forEach((arg) => cleared.add(arg));
    // A command substitution runs a command even inside an echo.
    else if (name && (!HARMLESS.has(name) || /\$\(|`/.test(segment))) removed = new Set();
  }
  return missing.every((path) => cleared.has(path.length > 1 ? path.replace(/[\\/]+$/, "") : path));
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((block) => (typeof block === "string" ? block : (block?.text ?? ""))).join("\n");
}

function short(text, max = 100) {
  const line = String(text).replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 3)}...` : line;
}

function isWorktree(cwd) {
  return /[\\/]worktrees[\\/]/.test(cwd ?? "");
}

// `push-watch main` pushes the checkout's HEAD by its sha, after asking the push guard.
const PUSH_WATCH =
  /(?:^|[;&|(\n]\s*)(?:bash\s+)?(?:[^\s;&|()]*\/)?push-watch(?=[\s;&|)]|$)(?!\s+(?:-h|--help)\b)(?:[ \t]+--expect[ \t]+\S+)?(?:[ \t]+([^\s;&|)]+))?/;
const RUNS_PUSH = new RegExp(`${/(?:^|[;&|(\n]\s*)git(?:\s+-[Cc]\s+\S+)*\s+push\b/.source}|${PUSH_WATCH.source}`);

// True when `git push` or `push-watch` runs as a command, not inside a heredoc body or a
// quoted message such as a brief that mentions a push.
export function runsPush(command) {
  return RUNS_PUSH.test(stripMessages(command));
}

// True when the first push in a command, the one pushTarget reads, only
// deletes a remote branch.
function deletesBranch(command) {
  const bare = stripMessages(command);
  const start = bare.search(RUNS_PUSH);
  const push = bare.slice(start).replace(/^[;&|(\n\s]+/, "");
  return DELETES.test(push);
}

const unquote = (value) => value.replace(/^(["'])([\s\S]*)\1$/, "$2");

// Each variable's value as last assigned before `at`, so `HOME="$H"` reads
// the folder `H` held when the command reached it.
function valuesBefore(command, at) {
  const values = new Map();
  for (const set of command.matchAll(ASSIGNS)) if (set.index < at) values.set(set[1], unquote(set[2]));
  return values;
}

// A value can name another, like `S=<scratchpad>; T=$S/home`, so this expands
// a few rounds; the cap stops a variable that names itself.
function expand(text, values) {
  let result = text;
  for (let round = 0; round < 5; round += 1) {
    const next = result.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (whole, name) => values.get(name) ?? whole);
    if (next === result) break;
    result = next;
  }
  return result;
}

// True when every push publishes by sha, as push-watch does.
export function pushesBySha(command) {
  // A quoted $(git rev-parse HEAD) holds a space that stripMessages would
  // blank, so stand a sha in for it first.
  const read = command.replace(REV_PARSE, "0000000");
  const bare = stripMessages(read);
  let bySha = PUSH_WATCH.test(bare);
  for (const push of bare.matchAll(/(?:^|[;&|(\n]\s*)git(?:\s+-[Cc]\s+\S+)*\s+push\b([^;&|\n]*)/g)) {
    if (/\s(?:--delete|-d)\b/.test(push[1])) continue;
    const values = valuesBefore(bare, push.index);
    // Every word after the remote, past flags and redirections, is a refspec,
    // and a bare name like \`feat\` pushes that branch by name. One with an
    // empty source, like \`:old\`, deletes and publishes nothing.
    const refspecs = push[1]
      .trim()
      .split(/\s+/)
      .map((arg) => arg.replace(/["']/g, ""))
      .filter((arg) => arg && !arg.startsWith("-") && !/^\d*[<>]/.test(arg))
      .slice(1);
    const sources = refspecs
      .filter((refspec) => !refspec.startsWith(":"))
      .map((refspec) => expand(refspec.split(":")[0], values));
    if (refspecs.length && !sources.length) continue;
    if (!sources.length || !sources.every((source) => SHA.test(source))) return false;
    bySha = true;
  }
  return bySha;
}

// Only exempt a single, explicit push to origin. A bare push, a switch
// that takes a value, or another push in the command leaves the warning alone.
function plainTargets(command, forced) {
  const bare = stripMessages(command);
  const [push, another] = bare.matchAll(/\bgit\b[^;&|\n]*?\spush\b([^;&|\n]*)/g);
  if (!push || another) return [];
  const args = push[1]
    .replace(/\s+2>$/, "")
    .trim()
    .split(/\s+/)
    .map(unquote);
  const all = args.some((arg) => /^(?:-f|--force|--force-with-lease)$/.test(arg));
  const [remote, ...refs] = args.filter((arg) => !/^(?:-q|-f|--quiet|--force|--force-with-lease)$/.test(arg));
  if (remote !== "origin") return [];
  const names = [];
  for (const ref of refs) {
    if (!/^\+?(?:[\w./-]+:)?[\w./-]+$/.test(ref)) return [];
    const name = ref
      .replace(/^\+/, "")
      .split(":")
      .at(-1)
      .replace(/^refs\/heads\//, "");
    if (!/^\w/.test(name) || /^(?:HEAD$|refs\/|heads\/|tags\/)/.test(name)) return [];
    if (!forced || all || ref.startsWith("+")) names.push(name);
  }
  return names;
}

// Keep branch names local to the count. A scratch branch can be pushed many
// times by one session, and a second session can use it later in the day.
function branchUse() {
  const users = new Map(),
    byPush = new Map(),
    candidates = new Map(),
    defaults = new Map();
  function sessions(cwd, branch) {
    const folder = samePath(cwd);
    const repo = folder.match(/\/\.herdr\/worktrees\/([^/]+)/)?.[1] ?? path.posix.basename(folder);
    const key = `${repo}:${branch}`;
    if (!users.has(key)) users.set(key, new Set());
    return users.get(key);
  }
  function use(cwd, branch, id) {
    sessions(cwd, branch).add(id);
  }
  function push(item, command, { cwd, id }) {
    const names = plainTargets(command, false);
    item.bySha = pushesBySha(command);
    const watched = PUSH_WATCH.exec(stripMessages(command))?.[1];
    if (watched) names.push(unquote(watched));
    byPush.set(item, { names, cwd, id });
    return item;
  }
  function onForcePush(event, command, cwd) {
    const names = plainTargets(command, true);
    if (!cwd || !names.length || names.some((name) => /^(main|master|trunk)$/i.test(name))) return;
    const target = pushTarget(command, cwd);
    // A checkout may already be gone by the time the retro runs.
    if (!target || /^[\\/]{2}/.test(target) || target.includes("$")) return;
    if (!defaults.has(target)) {
      const head = fs.existsSync(path.join(target, ".git"))
        ? spawnSync("git", ["-C", target, "symbolic-ref", "-q", "refs/remotes/origin/HEAD"], { encoding: "utf8" })
            .stdout
        : "";
      defaults.set(target, head?.trim().replace(/^refs\/remotes\/origin\//, ""));
    }
    if (names.includes(defaults.get(target))) return;
    candidates.set(event, { target, names });
  }
  function flags(events, pushes) {
    // Only pushes that survived the permission and hook checks count as use.
    for (const item of pushes) {
      const { names, cwd, id } = byPush.get(item);
      for (const name of names) use(cwd, name, id);
    }
    return events.filter((event) => {
      const candidate = candidates.get(event);
      return (
        !candidate ||
        candidate.names.some((name) => {
          const ids = sessions(candidate.target, name);
          return ids.size > 1 || (ids.size === 1 && !ids.has(event.id));
        })
      );
    });
  }
  return { use, push, flags, onForcePush };
}

// True when the command runs in a made-up home or PATH, even one set through
// a variable, like `H="<scratchpad>/home"; HOME="$H"`.
export function setsFakeMachine(command) {
  return [...command.matchAll(SETS_MACHINE), ...command.matchAll(SETS_MACHINE_PS)].some((set) =>
    FAKE_FOLDER.test(expand(set[1], valuesBefore(command, set.index))),
  );
}

// One spelling for a path, so `/c/Users/x`, `C:\Users\x`, and `C:/Users/y/../x`
// compare equal.
function samePath(text) {
  return path.posix.normalize(text.replace(/\\/g, "/").replace(/(^|[\s"'=])\/([A-Za-z])\//g, "$1$2:/")).toLowerCase();
}

// The files a fake-home or fake-PATH run wrote its output to, like
// `HOME="$T" ./install.sh > "$T/../install-out.txt"`.
export function fakeRunOutputs(command) {
  if (!setsFakeMachine(command)) return [];
  return [...command.matchAll(/(?:>{1,2}|\btee\s+(?:-a\s+)?)\s*("[^"]+"|'[^']+'|[^\s;&|)]+)/g)]
    .map((out) => samePath(expand(unquote(out[1]), valuesBefore(command, out.index))))
    .filter((out) => !/^&?\d$|^\/dev\//.test(out));
}

// True when a command that doesn't run the installer reads back a file a
// fake run in the same session wrote, so the WARN lines it prints came from
// that run, not this machine. A real run's saved log still counts.
export function readsBackFakeRun(command, fakeOutputs) {
  if (/install\.sh/.test(command) || !fakeOutputs.size) return false;
  const text = samePath(expand(command, valuesBefore(command, command.length)));
  return [...fakeOutputs].some((out) => text.includes(out));
}

// True when the first push runs inside a made-up folder, like a throwaway
// repo a test set up with `S=<scratchpad>; cd "$S"`. A later relative cd, like
// `cd ../wt`, stays inside it; an absolute one decides again. With no cd, the
// session's own folder decides, as for a test session started in that repo.
export function pushesInFakeFolder(command, cwd = "") {
  const bare = stripMessages(command);
  const at = Math.max(0, bare.search(RUNS_PUSH));
  const values = valuesBefore(bare, at);
  const fake = (target) => TEST_FOLDER.test(expand(target.replace(/^["']|["']$/g, ""), values));
  const absolute = (target) => /^["']?(?:[A-Za-z]:|[\\/~]|\$)/.test(target);
  const flag = /\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)(?:\s+-[Cc]\s+\S+)*\s+push\b/.exec(bare.slice(at))?.[1];
  if (flag && absolute(flag)) return fake(flag);
  let inFake = TEST_FOLDER.test(cwd);
  for (const cd of bare.slice(0, at).matchAll(/(?:^|[;&|\n]\s*)cd\s+("[^"]+"|'[^']+'|[^\s;&|]+)/g)) {
    if (absolute(cd[1])) inFake = fake(cd[1]);
  }
  return inFake;
}

// Where a push runs: its own -C folder, else the last cd before it, else the
// session's folder. A worker in a worktree that cds into the main checkout to
// push is pushing from the shared checkout.
export function pushTarget(command, cwd = "") {
  const bare = stripMessages(command);
  const before = bare.slice(0, Math.max(0, bare.search(RUNS_PUSH)));
  const flag = /\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)(?:\s+-[Cc]\s+\S+)*\s+push\b/.exec(bare)?.[1];
  const cds = [...before.matchAll(/(?:^|[;&|]\s*)cd\s+("[^"]+"|'[^']+'|[^\s;&|]+)/g)];
  const target = (flag ?? cds.at(-1)?.[1] ?? cwd).replace(/^["']|["']$/g, "");
  const absolute = /^(?:[A-Za-z]:)?[\\/]|^~/.test(target);
  if (absolute || !cwd) return target;
  // Only a plain relative path resolves inside the session's folder; one
  // that starts with a variable, like "$HOME/...", stays as written, so it
  // never reads as a worktree.
  return /^[.\w-]/.test(target) ? path.resolve(cwd, target) : target;
}

// A session owning up to a miss in its own words. "I should have it live by noon" is a plan.
const OWN_MISS =
  /\bmy (?:own )?(?:miss|mistake)\b|\bI should(?: have|['’]ve) (?!(?:it|this|that|these|those|the|an?|one|them|more|some|news|my|your|both|all)\b)/i;

// One pass over a main transcript for what transcripts.mjs's scan doesn't keep.
function readMain(file, label, window, out, { id, isHq = false, isYours = isHq } = {}) {
  const models = new Map();
  const commands = {};
  const fakeOutputs = new Set();
  const pushes = {};
  const posts = {};
  // A turn end waits for the next prompt: when that prompt is a background
  // task's notice, the worker was still waiting on its own run, so the end
  // wasn't a finish. A notice that came mid-turn is an attachment, not a
  // prompt, so it leaves the next real finish alone.
  let lastEnd = null,
    hasBegun = false;
  const crons = [],
    noticed = new Set();
  // Another session's message says who it's from, also inside a paste.
  const isTyped = (prompt) =>
    prompt &&
    !WORKER_BRIEF.test(prompt) &&
    !/^(?:<pasted_content[^>]*>\s*)?<(?:hc|task-notification|command-)/.test(prompt);
  // When HQ was left on autopilot and when that ended.
  const noteAway = (entry, ts, where) => {
    const queued = entry.type === "attachment" && entry.attachment?.type === "queued_command" ? entry.attachment : null,
      content = queued ? queued.prompt : entry.message?.content;
    if ((queued ?? entry).origin?.kind === "human" && isTyped(textOf(content).trim())) out.ended.push(ts);
    for (const block of Array.isArray(content) ? content : []) {
      const command = block.type === "tool_use" ? String(block.input?.command ?? "") : "";
      if (/>\s*"?\S*\/hq\/autopilot\b/.test(command)) out.away.push({ ts, where });
      if (/\brm\b[^;&|\n]*\/hq\/autopilot\b/.test(command)) out.ended.push(ts);
      if (block.type === "tool_result" && /^reason: away\r?$/m.test(textOf(block.content)))
        out.away.push({ ts, where });
    }
  };
  const noteTyped = (prompt, where, ts, line) => {
    if (!isTyped(prompt)) return;
    // A paste is someone else's words, apart from the user's comments in Docs, whose quoted lines aren't theirs.
    const comments = /My comments on "/.test(prompt),
      own = comments
        ? prompt.replace(/<\/?pasted_content[^>]*>|^(?:Comment \d+ \(.*|>.*)$/gm, "").trim()
        : prompt.replace(/<pasted_content[^>]*>[\s\S]*?<\/pasted_content[^>]*>/g, " ").trim();
    if (comments) out.comments += prompt.match(/^Comment \d+ \(/gm)?.length ?? 1;
    // A longer one is a brief HQ started a session with.
    const raised =
      ((comments || own.length < 2500) && raisedIn(own)) || (own.length < 600 && CORRECTION.test(own) && own);
    if (raised) out.raised.push({ ts, where, text: short(raised, 150) });
    if (isHq)
      out.told.push({ ts, file, line, where, text: short(prompt.replace(/<\/?pasted_content[^>]*>/g, "").trim(), 90) });
  };
  // How a background job ended. One notice can be kept twice, as what came in mid-turn and as a prompt.
  const noteJob = (said) => {
    const status = /<status>(\w+)<\/status>/.exec(said)?.[1],
      id = /<task-id>([^<]+)/.exec(said)?.[1];
    if (!said.startsWith("<task-notification>") || !status || noticed.has(id)) return;
    noticed.add(id);
    out.jobs.push(/low on memory/.test(said) ? "low memory" : status);
  };
  const noteRan = (said) => {
    for (const one of crons) if (said.startsWith(one.prompt)) one.ran = true;
  };
  const noteCorrection = (prompt, where) => {
    if (
      !prompt.startsWith("<") &&
      !prompt.startsWith("Stop hook feedback:") &&
      prompt.length < 600 &&
      CORRECTION.test(prompt)
    )
      out.corrections.push({ where, text: short(prompt, 140) });
  };
  const readLine = (line, index) => {
    if (
      !line.includes('"type":"user"') &&
      !line.includes('"type":"assistant"') &&
      !line.includes('"subtype":"turn_duration"') &&
      !line.includes('"queued_command"')
    )
      return;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      return;
    }
    const ts = Date.parse(entry.timestamp ?? "");
    const where = `${label}:${index + 1}`;
    // A session in a worktree began with its own first message, whoever wrote it: HQ's briefs open with no fixed words.
    if (!hasBegun && entry.type === "user" && entry.origin?.kind === "human") {
      hasBegun = true;
      if (isWorktree(entry.cwd ?? "") && ts >= window.since && ts < window.until) out.started.push(ts);
    }
    // Autopilot can have been on since the evening before.
    if (isHq && ts >= window.since - 24 * HOUR && ts < window.until) noteAway(entry, ts, where);
    if (!(ts >= window.since && ts < window.until)) return;
    if (entry.type === "system") {
      // A turn that ends while its reviewer or another background agent still
      // runs isn't a finish, so HQ owes it no call.
      // A background command counts the same way; its notice wakes the worker.
      if (entry.subtype === "turn_duration" && !(entry.pendingBackgroundAgentCount > 0)) {
        if (lastEnd) out.turnEnds.push(lastEnd);
        lastEnd = { label, ts, where };
      }
      return;
    }
    if (entry.type === "assistant") {
      if (entry.gitBranch && entry.cwd) out.branches.use(entry.cwd, entry.gitBranch, id);
      if (isHq) out.hqCalls.push(ts);
      const model = entry.message?.model;
      if (model && model !== "<synthetic>") models.set(model, (models.get(model) ?? 0) + 1);
      for (const block of entry.message?.content ?? []) {
        if (isHq && block.type === "text" && block.text.trim()) out.words.push({ ts, file, line: index });
        if (isYours && block.type === "text" && OWN_MISS.test(block.text)) {
          const said = block.text.split(/(?<=[.!?])\s+|\n+/),
            i = said.findIndex((one) => OWN_MISS.test(one));
          // "That's my miss." says nothing without the sentence before it.
          out.ownMisses.push({
            where,
            text: short(said.slice(said[i]?.length < 60 ? Math.max(0, i - 1) : i, i + 1).join(" "), 200),
          });
        }
        if (block.type === "tool_use" && block.name === "CronCreate" && block.input?.prompt) {
          crons.push({
            prompt: block.input.prompt.trim().slice(0, 60),
            ran: false,
            due: cameDue(String(block.input.cron ?? ""), ts, Math.min(window.until, Date.now())),
          });
          out.crons.push(crons.at(-1));
        }
        if (block.type !== "tool_use" || typeof block.input?.command !== "string") continue;
        const { command } = block.input;
        commands[block.id] = command;
        for (const out of fakeRunOutputs(command)) fakeOutputs.add(out);
        const cwd = entry.cwd ?? "";
        if (runsPush(command)) {
          const target = pushTarget(command, cwd);
          if (!deletesBranch(command) && !pushesInFakeFolder(command, cwd)) {
            pushes[block.id] = out.branches.push(
              { where, target, shared: !isWorktree(target), command: short(command, 90) },
              command,
              { cwd: target, id },
            );
            out.pushes.push(pushes[block.id]);
          }
        }
        if (POST.test(stripMessages(command))) {
          posts[block.id] = { where, command: short(command, 90) };
          out.posts.push(posts[block.id]);
        }
      }
      return;
    }
    // What I type while a session works is kept as an attachment, not a prompt.
    if (entry.type === "attachment") {
      const queued = entry.attachment;
      if (queued?.type === "queued_command") {
        noteJob(textOf(queued.prompt).trim());
        noteRan(textOf(queued.prompt).trim());
      }
      if (queued?.type === "queued_command" && queued.origin?.kind === "human") {
        noteCorrection(textOf(queued.prompt).trim(), where);
        noteTyped(textOf(queued.prompt).trim(), where, ts, index);
      }
      return;
    }
    if (entry.type !== "user") return;
    const content = entry.message?.content;
    if (
      typeof content === "string" ||
      (Array.isArray(content) && content.every(({ type }) => type === "text" || type === "image"))
    ) {
      const prompt = textOf(content).trim();
      noteJob(prompt);
      noteRan(prompt);
      if (prompt.startsWith("<task-notification>")) lastEnd = null;
      if (lastEnd) out.turnEnds.push(lastEnd);
      lastEnd = null;
      if (/^\[Request interrupted by user/.test(prompt)) {
        out.interrupts.push({
          where,
          text: short(prompt.replace(/^\[Request interrupted by user[^\]]*\]/, "").trim() || "(no words)", 120),
        });
      } else {
        noteCorrection(prompt, where);
        if (entry.origin?.kind === "human") noteTyped(prompt, where, ts, index);
      }
      return;
    }
    for (const block of content ?? []) {
      if (block.type !== "tool_result") continue;
      const result = textOf(block.content);
      if (/^start-worker: the computer is full/m.test(result)) out.refused++;
      const full = commands[block.tool_use_id] ?? "";
      if (full.includes("start-cloud.sh") && /^https:\/\/claude\.ai\/code\/\w+\r?$/m.test(result)) out.clouds++;
      const command = full ? short(full, 70) : "";
      const fakeMachine = setsFakeMachine(full) || readsBackFakeRun(full, fakeOutputs);
      if (DENIED.test(result) && !PAUSED.test(result)) out.denials.push({ where, command, text: short(result, 140) });
      if (block.is_error && HOOK_BLOCKED.test(result))
        out.hookBlocks.push({ where, command, text: short(result.replace(HOOK_BLOCKED, ""), 140) });
      // A push or post a hook blocked or a permission check denied never ran.
      if (block.is_error && (HOOK_BLOCKED.test(result) || DENIED.test(result))) {
        for (const [ran, list] of [
          [pushes, out.pushes],
          [posts, out.posts],
        ]) {
          const call = ran[block.tool_use_id];
          if (!call) continue;
          list.splice(list.indexOf(call), 1);
          delete ran[block.tool_use_id];
        }
      }
      // The dotfiles installer's own format, so log lines and this digest's
      // heading read back from an earlier run don't count.
      for (const warn of fakeMachine ? [] : (result.match(/^ {2}WARN {2}.*$/gm) ?? [])) {
        const key = errorKey(warn);
        const group = out.warns.get(key) ?? { key, count: 0, sessions: new Set(), where };
        group.count += 1;
        group.sessions.add(label);
        out.warns.set(key, group);
      }
      if (!block.is_error || DENIED.test(result) || isGoneCheck(full, result)) continue;
      const key = errorKey(result);
      if (!key) continue;
      const group = out.errors.get(key) ?? { key, count: 0, sessions: new Set(), where, command: "" };
      group.count += 1;
      group.sessions.add(label);
      if (!group.command) group.command = command;
      out.errors.set(key, group);
    }
  };
  let index = 0;
  for (const line of fileLines(file)) readLine(line, index++);
  if (lastEnd) out.turnEnds.push(lastEnd);
  return [...models].sort((a, b) => b[1] - a[1]).map(([model]) => model.replace(/^claude-/, ""));
}

// True for a throwaway session a test started: one whose first folder is a
// TEST_START folder, or one that isn't a worker and that a worker messaged over
// hc, like `<hc from="t141 clean-exit">reply with the single word ok</hc>`.
// HQ isn't a worker either and hears from every worker over hc, so the
// second rule never applies to the session labelled hq.
function isTestSession(lines, workers, label) {
  const isWork = workers.has(label) || label === "hq";
  let start;
  for (const line of lines) {
    if (start === undefined) {
      start = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(line)?.[1];
      if (start !== undefined && TEST_START.test(JSON.parse(`"${start}"`))) return true;
    }
    if (isWork ? start !== undefined : workers.has(/"content":"<hc from=\\"\S+ ([^"\\]+)\\">/.exec(line)?.[1]))
      return !isWork;
  }
  return false;
}

// A subagent counts only when it made a call inside the window, since a
// transcript changed since the day began may have run only later.
function ranInWindow(file, window) {
  for (const line of fileLines(file))
    for (const match of line.matchAll(/"timestamp":"([^"]+)"/g)) {
      const ts = Date.parse(match[1]);
      if (ts >= window.since && ts < window.until) return true;
    }
  return false;
}

function readSubagent(file, label, window, out) {
  try {
    if (!ranInWindow(file, window)) return;
    const meta = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, ".meta.json"), "utf8"));
    const model = (meta.model ?? "unknown").replace(/^claude-/, "");
    const type = meta.agentType ?? "general";
    const key = `${model} ${type}`;
    out.subagents.set(key, (out.subagents.get(key) ?? 0) + 1);
    if (
      TOP_MODEL.test(model) &&
      !/review|critic/i.test(type) &&
      (type === "lookup" || type === "Explore" || GATHERING.test(meta.description ?? ""))
    ) {
      out.topLookups.push({ label, type, description: short(meta.description ?? "", 80) });
    }
  } catch {}
}

// Strip HQ's archive date or time, then OpenCode's pending suffix if a busy save needed a separate file.
const closeWorker = (name) =>
  name
    .slice(0, -".md".length)
    .replace(/-(?:\d{4}-\d{2}-\d{2}(?:-[\w]+)?|(?:[01]\d|2[0-3])[0-5]\d(?:[0-5]\d)?)$/, "")
    .replace(/-pending-\d{13}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/, "");

// Where HQ keeps the closes: new ones, those it has read, and its archive.
export const closeDirsIn = (home) =>
  ["closes", "closes/seen", "closes-archive"].map((name) => path.join(home, ".local", "state", "hq", name));

// Every agent with a saved close, whenever it was written: HQ's workers, since
// save-close.sh saves one at each of their turn ends.
export function workersWithCloses(dirs) {
  return new Set(
    dirs
      .filter((dir) => fs.existsSync(dir))
      .flatMap((dir) => fs.readdirSync(dir))
      .filter((name) => name.endsWith(".md"))
      .flatMap((name) => [closeWorker(name), name.slice(0, -".md".length)]),
  ); // Its own name too, which can end like a time.
}

export function readCloses(dirs, window) {
  const closes = [];
  for (const dir of dirs) {
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith(".md")) continue;
      const file = path.join(dir, name);
      const stat = fs.statSync(file);
      if (!(stat.mtimeMs >= window.since && stat.mtimeMs < window.until)) continue;
      const text = fs.readFileSync(file, "utf8");
      // The same forms save-close.sh counts: case-sensitive, after any marks, with
      // bold, underscores, or backticks around the word, its text on the same
      // line or the next, like a list under a bold label. The text itself may
      // open with a code span, as in "Checks: `./install.sh` ran".
      const checks = /^[^\p{L}\p{N}\n]*Checks[*_`]*:[*_`]*[ \t]*\r?\n?[ \t]*([^\s*_].*)$/mu.exec(text)?.[1];
      closes.push({
        name: name.slice(0, -3),
        dir: path.basename(dir),
        worker: closeWorker(name),
        mtimeMs: stat.mtimeMs,
        waiting: WAITING.test(text.trim().slice(-400)),
        checks: checks ? short(checks, 260) : null,
      });
    }
  }
  // Only a worker's last close owes a Checks: line; an earlier one was a slice.
  const last = new Map();
  for (const close of closes) if (!(last.get(close.worker)?.mtimeMs >= close.mtimeMs)) last.set(close.worker, close);
  for (const close of closes) close.last = last.get(close.worker) === close;
  return closes;
}

// A missing Checks: line counts only on a real close: the last one of its
// worker, and not a note saved while the worker waits on its own reviewer or run.
function closeMissesChecks(close) {
  return !close.checks && close.last && !close.waiting && !PROBE.test(close.worker);
}

function closeCell(close) {
  if (close.checks) return `Checks: ${close.checks}`;
  if (!close.last) return "earlier close, no Checks: line";
  if (close.waiting) return "mid-task note, no Checks: line";
  if (PROBE.test(close.worker)) return "probe, no Checks: line owed";
  return "NO Checks: LINE";
}

function repoRoots(cwds) {
  const roots = new Set();
  for (const cwd of cwds) {
    if (!cwd || !fs.existsSync(cwd)) continue;
    const found = spawnSync("git", ["-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"], {
      encoding: "utf8",
    });
    if (found.status === 0) roots.add(path.dirname(found.stdout.trim()));
  }
  return [...roots];
}

function gitCommits(roots, window) {
  const repos = [];
  for (const root of roots) {
    const log = spawnSync(
      "git",
      [
        "-C",
        root,
        "log",
        "--all",
        "--no-merges",
        `--since=@${Math.floor(window.since / 1000)}`,
        `--until=@${Math.floor(window.until / 1000)}`,
        "--format=%h %s",
      ],
      { encoding: "utf8" },
    );
    const lines = log.status === 0 ? log.stdout.trim().split("\n").filter(Boolean) : [];
    if (lines.length) repos.push({ repo: path.basename(root), lines: [...new Set(lines)] });
  }
  return repos;
}

const FIX_SUBJECT = /^(?:(?:fix|revert)(?:\([^)]*\))?!?:|Revert ")/i;
const FIX_WINDOW_HOURS = 48;

// The line ranges a commit removed or rewrote, by the path they had before it.
// Every commit of those days with what it changed against each of its parents: file by file, each hunk's old and new lines. One log has it
// all, where asking git blame about each file starts hundreds of programs.
function changesOf(root, ref, since, until) {
  const log = spawnSync(
    "git",
    // Explicit prefixes, since a machine's diff.noprefix would drop the a/.
    ["-C", root, "-c", "core.quotePath=false", "log", ref, "--topo-order", "-p", "-U0", "-M", "--no-color"].concat(
      ["--no-ext-diff", "--diff-merges=separate", "--src-prefix=a/", "--dst-prefix=b/"],
      [`--since=@${since}`, `--until=@${until}`, "--format=%x01%H%x09%h%x09%ct%x09%P%x09%s"],
    ),
    { encoding: "utf8", maxBuffer: 1 << 29, windowsHide: true },
  );
  const commits = new Map();
  if (log.status !== 0) return commits;
  let files, file, inHeader;
  // Git ends a path holding a space with a tab.
  const named = (line) => line.slice(6).replace(/\t$/, "");
  for (const line of log.stdout.split("\n")) {
    if (line[0] === "\x01") {
      const [sha, short, time, parents, ...subject] = line.slice(1).split("\t");
      if (!commits.has(sha))
        commits.set(sha, {
          ...{ sha: short, time: Number(time), subject: subject.join("\t") },
          parents: parents.split(" ").filter(Boolean),
          changes: [],
        });
      files = new Map();
      commits.get(sha).changes.push(files); // A merge comes once for each parent, in their order.
    } else if (line.startsWith("diff --git ")) {
      inHeader = true;
      file = { hunks: [] };
    } else if (line.startsWith("@@")) {
      inHeader = false;
      const [, from, less = 1, to, more = 1] = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? /
        .exec(line)
        .map((one) => one && Number(one));
      // With no lines on one side, git gives the line before.
      file.hunks.push({ from: less ? from : from + 1, less, to: more ? to : to + 1, more });
    }
    // Below its header, a removed line reading "-- x" shows as "--- x".
    else if (!inHeader) continue;
    else if (line.startsWith("rename from ")) file.old = line.slice(12);
    else if (line.startsWith("rename to ")) files.set(line.slice(10), file);
    else if (line.startsWith("--- a/")) file.old = named(line);
    else if (line.startsWith("+++ b/")) files.set(named(line), file);
    else if (line === "+++ /dev/null") files.set(`${file.old} (deleted)`, file);
  }
  return commits;
}
// Which of `commits` wrote these lines of a file, as it stood at the commit `sha`. An older line has none.
function writersOf(commits, sha, file, lines) {
  const wrote = new Set(),
    left = [{ sha, file, lines }];
  while (left.length) {
    let { sha, file, lines } = left.pop();
    const commit = commits.get(sha);
    if (!commit) continue;
    for (const [i, files] of commit.changes.entries()) {
      const change = files.get(file),
        its = [],
        older = [];
      for (const line of lines) {
        let moved = 0,
          isNew = false;
        for (const { less, to, more } of change?.hunks ?? []) {
          if (line < to) break;
          if (line < to + more) isNew = true;
          else moved += less - more;
        }
        if (isNew) its.push(line);
        else older.push(line + moved);
      }
      if (older.length && commit.parents[i])
        left.push({ sha: commit.parents[i], file: change?.old ?? file, lines: older });
      lines = its; // What this parent doesn't have can still come from a merge's other one.
    }
    if (lines.length) wrote.add(sha);
  }
  return wrote;
}

// Fix and revert commits on the default branch inside the window that removed
// or rewrote lines another commit wrote in the 48 hours before them. A fix that
// only adds lines has nothing to trace, so it counts toward the total and never
// as a row.
export function recentFixes(root, window) {
  const head = spawnSync("git", ["-C", root, "rev-parse", "--verify", "--quiet", "origin/HEAD"], { encoding: "utf8" });
  const since = Math.floor(window.since / 1000),
    commits = changesOf(
      root,
      head.status === 0 ? "origin/HEAD" : "HEAD",
      since - FIX_WINDOW_HOURS * 3600,
      Math.floor(window.until / 1000),
    ),
    isMerge = ({ parents }) => parents.length > 1;
  const fixes = [...commits.values()].filter((c) => !isMerge(c) && c.time >= since && FIX_SUBJECT.test(c.subject));
  const rows = [];
  for (const fix of fixes.sort((a, b) => a.time - b.time)) {
    const wrote = new Set();
    for (const { old, hunks } of fix.changes[0].values()) {
      const lines = hunks.flatMap(({ from, less }) => Array.from({ length: less }, (_, i) => from + i));
      if (lines.length) for (const sha of writersOf(commits, fix.parents[0], old, lines)) wrote.add(sha);
    }
    const earlier = [...wrote]
      .map((sha) => commits.get(sha))
      .filter((c) => !isMerge(c) && c.time < fix.time && c.time >= fix.time - FIX_WINDOW_HOURS * 3600)
      .sort((a, b) => b.time - a.time)
      .map((c) => ({ sha: c.sha, subject: c.subject, minutes: Math.round((fix.time - c.time) / 60) }));
    if (earlier.length) rows.push({ sha: fix.sha, subject: fix.subject, earlier });
  }
  return { fixes: fixes.length, rows };
}

function gitHistory(cwds, window) {
  const roots = repoRoots(cwds);
  return {
    commits: gitCommits(roots, window),
    recentFixes: roots.map((root) => ({ repo: path.basename(root), ...recentFixes(root, window) })),
  };
}

// One SQLite read transaction sees a consistent snapshot, including the write-ahead log.
// Keep only pointers and classifications: even titles, errors and command arguments can contain secrets.
function readOpenCode(file, { since, until }, out) {
  if (!fs.existsSync(file)) return { missed: "database not found" };
  let db;
  try {
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
    db = new DatabaseSync(file, { readOnly: true });
    db.exec("BEGIN");
    const rows = (sql) => db.prepare(sql).iterate(since, until);
    const sessions = new Map(),
      messages = [],
      errors = new Map(),
      pushes = [],
      corrections = [],
      interrupts = [];
    const error = (key, id, where) => {
      const group = errors.get(key) ?? { key, where, count: 0, sessions: new Set() };
      group.sessions.add(id);
      group.count++;
      errors.set(key, group);
    };
    for (const row of rows(`
      SELECT s.id, s.parent_id IS NOT NULL AS helper, s.title = 'hq' AS hq, s.directory,
        m.time_created AS at, m.seq,
        CASE WHEN m.type = 'user' AND s.parent_id IS NULL AND json_type(m.data, '$.metadata.sessionOrigin') IS NULL
          THEN json_extract(m.data, '$.text') END AS prompt,
        CASE WHEN m.type IN ('assistant', 'compaction') THEN json_extract(m.data, '$.tokens') END AS usage,
        CASE WHEN m.type = 'idle' THEN json_extract(m.data, '$.outcome') END AS outcome
      FROM session_message m JOIN session_v2 s ON s.id = m.session_id
      WHERE m.time_created >= ? AND m.time_created < ? ORDER BY m.time_created, m.seq`)) {
      const { id, helper, hq, directory, at, seq } = row;
      if (!/^ses_[a-z0-9]+$/i.test(id) || !Number.isSafeInteger(seq)) continue;
      const session = sessions.get(id) ?? { id, helper, hq, directory, calls: 0, tokens: 0 };
      sessions.set(id, session);
      const where = `${hq ? "hq " : ""}${id}:${seq}`;
      if (row.usage) {
        const { input, output, reasoning, cache } = JSON.parse(row.usage);
        session.tokens += [input, output, reasoning, cache?.read, cache?.write]
          .filter(Number.isFinite)
          .reduce((n, v) => n + v, 0);
        session.calls++;
      }
      const prompt = row.prompt?.trim();
      if (prompt && !prompt.startsWith("<")) {
        const correction = prompt.length < 600 && CORRECTION.test(prompt);
        messages.push({ id, at, where, correction });
        if (correction) corrections.push({ where, text: "OpenCode user correction" });
      }
      if (row.outcome === "failed") error("OpenCode turn failed", id, where);
      if (row.outcome === "interrupted") interrupts.push({ where, text: "OpenCode turn interrupted" });
    }
    for (const part of rows(`
      SELECT p.session_id AS id, p.ordinal, p.time_created AS at,
        coalesce(json_extract(p.data, '$.state.input.workdir'), s.directory) AS directory,
        json_extract(p.data, '$.state.status') AS status,
        json_extract(p.data, '$.state.metadata.exit') AS code,
        CASE WHEN json_extract(p.data, '$.name') = 'shell'
          THEN json_extract(p.data, '$.state.input.command') END AS command
      FROM session_part p JOIN session_v2 s ON s.id = p.session_id
      WHERE p.type = 'tool' AND p.time_created >= ? AND p.time_created < ? ORDER BY p.time_created`)) {
      const { id, command, status, code, ordinal, at } = part;
      if (!/^ses_[a-z0-9]+$/i.test(id) || !Number.isSafeInteger(ordinal) || !Number.isSafeInteger(at)) continue;
      const where = `${id}:${at}/${ordinal}`;
      if (status === "error") error("OpenCode tool failed", id, where);
      else if (Number.isInteger(code) && code !== 0) error(`OpenCode exit ${code}`, id, where);
      if (status !== "completed" || !command) continue;
      const cwd = part.directory ?? "";
      if (command.includes("push")) {
        for (const kind of commandBreaks(command)) {
          if (!kind.startsWith("force push")) continue;
          const event = { ts: at, id, label: id, text: `${kind}: git push` };
          out.branches.onForcePush(event, command, cwd);
          out.events.push(event);
        }
      }
      if (!runsPush(command) || deletesBranch(command)) continue;
      if (!pushesInFakeFolder(command, cwd)) {
        const target = pushTarget(command, cwd);
        pushes.push(
          out.branches.push(
            {
              where,
              shared: !isWorktree(target),
              command: PUSH_WATCH.test(stripMessages(command)) ? "push-watch" : "git push",
            },
            command,
            { cwd: target, id },
          ),
        );
      }
    }
    // A worker HQ started here works in a worktree, and began with its first message.
    const began = db.prepare("SELECT min(time_created) AS at FROM session_message WHERE session_id = ?"),
      started = [...sessions.values()]
        .filter(({ helper, directory }) => !helper && isWorktree(directory ?? ""))
        .map(({ id }) => began.get(id).at)
        .filter((at) => at >= since);
    out.pushes.push(...pushes);
    out.corrections.push(...corrections);
    out.interrupts.push(...interrupts);
    for (const [key, group] of errors) out.errors.set(key, group);
    return {
      sessions: [...sessions.values()].sort((a, b) => b.tokens - a.tokens),
      messages,
      started,
    };
  } catch {
    return { missed: "database couldn't be read" };
  } finally {
    db?.close();
  }
}

export function collect({ projectsDir, closeDirs, window, openCodeDb }) {
  const state = emptyState();
  const usage = branchUse();
  const events = scan({
    projectsDir,
    state,
    listSince: window.since,
    windowStart: window.since,
    askGuard: () => false,
    onForcePush: usage.onForcePush,
  }).filter((event) => event.ts >= window.since && event.ts < window.until);
  const out = {
    branches: usage,
    events,
    pushes: [],
    posts: [],
    interrupts: [],
    corrections: [],
    ownMisses: [],
    denials: [],
    hookBlocks: [],
    errors: new Map(),
    warns: new Map(),
    subagents: new Map(),
    topLookups: [],
    turnEnds: [],
    hqCalls: [],
    told: [],
    words: [],
    away: [],
    ended: [],
    started: [],
    raised: [],
    jobs: [],
    crons: [],
    comments: 0,
    clouds: 0,
    refused: 0,
  };
  const sessions = [];
  const workers = workersWithCloses(closeDirs);
  const transcripts = listTranscripts(projectsDir, window.since).filter(({ id }) => state.sessions[id]);
  // A test session, and its subagents, aren't the day's work.
  const testIds = new Set();
  for (const { file, id, main } of transcripts) {
    if (!main) continue;
    if (isTestSession(fileLines(file), workers, sessionLabel(state.sessions[id], id))) testIds.add(id);
  }
  const leftOut = [];
  for (const { file, id, main } of transcripts) {
    const session = state.sessions[id];
    const label = sessionLabel(session, id);
    if (testIds.has(id)) {
      if (main && ranInWindow(file, window)) leftOut.push(label);
      continue;
    }
    if (!main) {
      readSubagent(file, label, window, out);
      continue;
    }
    const models = readMain(file, label, window, out, { id, isHq: label === "hq", isYours: !workers.has(label) }) ?? [];
    // No model call inside the window means the session didn't run that day.
    if (!models.length) continue;
    sessions.push({
      label,
      id,
      cwd: session.cwd,
      models,
      minutes: Math.round(minutes(session)),
      tokens: session.tokens,
      calls: session.calls,
      reviews: session.reviews,
    });
  }
  sessions.sort((a, b) => b.tokens - a.tokens);
  const openCode = openCodeDb && readOpenCode(openCodeDb, window, out);
  const { branches, events: observed, turnEnds, hqCalls, told, words, away, ended, started, ...rest } = out;
  const flags = branches.flags(observed, out.pushes);
  started.push(...(openCode?.started ?? []));
  for (const list of [ended, started]) list.sort((a, b) => a - b);
  for (const list of [told, words, away]) list.sort((a, b) => a.ts - b.ts);
  const until = Math.min(window.until, Date.now()),
    replies = repliesOf(told, words),
    stretches = stretchesOf({ away, ended, started, since: window.since, until });
  out.raised.sort((a, b) => a.ts - b.ts);
  hqCalls.sort((a, b) => a - b);
  // The worst late wake-up per session, with how many it had.
  // Only HQ's workers count; a session a worker started for itself owes HQ nothing.
  const late = new Map();
  for (const end of turnEnds) {
    if (!workers.has(end.label)) continue;
    const next = hqCalls.find((ts) => ts > end.ts);
    if (next === undefined) continue;
    const minutes = Math.round((next - end.ts) / 60000);
    if (minutes < LATE_WAKE_MINUTES) continue;
    const worst = late.get(end.label);
    const count = (worst?.count ?? 0) + 1;
    late.set(end.label, !worst || minutes > worst.minutes ? { ...end, minutes, count } : { ...worst, count });
  }
  const lateWakes = [...late.values()].sort((a, b) => b.minutes - a.minutes);
  return {
    window,
    sessions,
    openCode,
    leftOut,
    flags,
    ...rest,
    lateWakes,
    replies,
    stretches,
    warns: [...out.warns.values()],
    allErrors: [...out.errors.values()],
    errors: [...out.errors.values()]
      .filter((g) => g.sessions.size >= 2 || g.count >= 3)
      .sort((a, b) => b.sessions.size - a.sessions.size || b.count - a.count),
    closes: readCloses(closeDirs, window),
    commits: [],
    recentFixes: [],
  };
}

// The lines of the activity log, every day kept, the oldest first. A request can be days older than the day it's done.
export function logLines(dir = path.join(os.homedir(), ACTIVITY_DIR)) {
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((name) => name.endsWith(".jsonl") && dayIn(name));
  } catch {}
  return linesIn(files.sort().map((name) => fs.readFileSync(path.join(dir, name), "utf8")));
}
// The GitHub repos the day's sessions worked in, like "someone/app", and how many folders led to none.
function githubRepos(folders) {
  const names = [...new Set(folders.filter(Boolean))].map((cwd) => {
    const { stdout } = spawnSync("git", ["-C", cwd, "remote", "get-url", "origin"], {
      encoding: "utf8",
      windowsHide: true,
    });
    return /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\s*$/.exec(stdout ?? "")?.[1];
  });
  return { repos: [...new Set(names.filter(Boolean))], gone: names.filter((name) => !name).length };
}
const HOUR = 3600_000;
// What the day's stories, as Activity has them, show that single lines don't. Where a request stands is as of now, since the retro
// runs the morning after and one finished since is no longer open. One you've answered is with its session, as Home has it, and `needing`
// is the docs that still ask something.
export function readStories(lines, { since, until }, needing) {
  const inDay = (at) => at >= since && at < until,
    all = entriesOf(lines),
    entries = all.filter(({ at }) => inDay(at)),
    asks = heardIn(asksOf(lines), answersOf(lines), needing),
    isOpen = ({ stands }) => ASK_OPEN.includes(stands),
    names = new Set([...entries, ...asks].map(({ by }) => by).filter((by) => by && by !== "hq")),
    decisions = decisionsOf(entries, names),
    // As each stands now. Two sessions' docs can both have a question 1, so one is known by an entry it was in as well.
    backNow = decisionsOf(all, names).filter(({ back }) => back),
    // A story ends at midnight, and one that broke late can be fixed the morning after. A push CI failed (`newest`) knows by itself when.
    fixedSince = ({ by, repo, at }) =>
      all.some((entry) => entry.kind === "shipped" && entry.by === by && entry.repo === repo && entry.at > at);
  const again = [];
  for (const one of decisions) {
    // One answered since no longer says it was sent back, so each time it was answered is read by itself.
    const backs = one.entries.flatMap((entry) =>
      decisionsOf([entry], names).filter((said) => said.back && (one.id ? said.id === one.id : said.key === one.key)),
    );
    const ids = new Set(one.entries.map(({ id }) => id));
    if (backs.length)
      again.push({
        at: backs.at(-1).at,
        by: one.by,
        title: one.title,
        rounds: backs.length,
        note: backs.at(-1).note,
        asks: true,
        waits: backNow.some(
          (now) => (one.id ? now.id === one.id : now.key === one.key) && now.entries.some(({ id }) => ids.has(id)),
        ),
      });
  }
  // A request that was finished and then taken up again.
  const stood = new Map(),
    reopened = new Map();
  for (const line of lines) {
    const number = askNumber(line.id);
    if (!number || !line.ask || line.kept || line.at >= until) continue;
    const was = stood.get(number);
    stood.set(number, line.ask);
    if (["live", "done", "answered"].includes(was) && ASK_OPEN.includes(line.ask) && inDay(line.at))
      reopened.set(number, { at: line.at, rounds: (reopened.get(number)?.rounds ?? 0) + 1 });
  }
  for (const { number, by, title, more, ...ask } of asks)
    if (reopened.has(number)) again.push({ ...reopened.get(number), by, title, note: more, waits: isOpen(ask) });
  const finished = asks.filter((ask) => ["live", "done", "answered"].includes(ask.stands) && inDay(ask.went)),
    stories = storiesOf({ entries, asks: finished });
  return {
    many: new Set(stories.map(({ by, project, id }) => (by ? `${by}@${project}` : id))).size,
    finished: finished.length,
    again: again.sort((a, b) => b.rounds - a.rounds || a.at - b.at),
    waited: finished
      .map(({ title, by, asked, went }) => ({ title, by, at: went, ms: went - asked }))
      .filter(({ ms }) => ms >= WAITED)
      .sort((a, b) => b.ms - a.ms),
    open: asks
      .filter((ask) => isOpen(ask) && ask.asked < until)
      .sort((a, b) => a.asked - b.asked)
      .map(({ title, by, stands, asked }) => ({ title, by, stands, ms: until - asked })),
    broken: stories
      .map((story) => ({ title: story.title, by: story.by, wrong: troubleIn(story) }))
      .filter(({ wrong }) => wrong && (wrong.newest || !fixedSince(wrong))),
  };
}
// What the log likely has wrong of a day, each as a sentence, for the retro to look into before it changes any. `shas` are the day's commits.
export function doubtsOf(lines, { since, until }, shas = []) {
  const inDay = (at) => at >= since && at < until,
    entries = entriesOf(lines),
    ours = entries.filter(({ kind, at }) => kind === "shipped" && inDay(at)),
    isOf = ({ links }) => links.some((link) => shas.includes(/\/commit\/([0-9a-f]{7,40})/.exec(link)?.[1].slice(0, 7)));
  return [
    ...asksOf(lines).flatMap(({ number, title, stands, by, went, links }) => {
      const is = `Request ${number}, ${short(title, 60)},`;
      if (["working", "next"].includes(stands)) {
        const since = by && ours.find((one) => one.by === by && one.at > went);
        return since ? [`${is} is still at ${stands}, and ${by} shipped "${short(since.title, 60)}" after that`] : [];
      }
      return stands === "live" && inDay(went) && !links.length ? [`${is} is live with no link`] : [];
    }),
    ...entries
      .filter((one) => one.at >= until && one.at < until + 48 * HOUR && isOf(one))
      .map((one) => `${one.id}, ${short(one.title, 60)}, is on ${dayName(one.at)}, and its commit is from this day`),
  ];
}
// Under this a request was part of the day's flow, so its wait says nothing.
const WAITED = 6 * HOUR;
const lasted = (ms) => (ms >= 48 * HOUR ? `${Math.round(ms / 24 / HOUR)} days` : `${Math.round(ms / HOUR)}h`);

function millions(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : `${Math.round(n / 1000)}K`;
}

export function render(data) {
  const { window, stories } = data;
  const lines = [
    `Retro evidence for ${dayName(window.since)}, ${clock(window.since)} to ${clock(window.until)} local (UTC ${new Date(window.since).toISOString()} to ${new Date(window.until).toISOString()})`,
    "Claude Code tokens and minutes are whole-session totals; costs come from token-spend.",
    `Its log: { activity --json ${dayName(window.since)}; activity --json ${dayName(window.since + 86400_000)}; } | jq -c 'select(.at >= ${window.since} and .at < ${window.until})'`,
    ...(data.feedback
      ? [
          `Feedback to read: from ${new Date(data.feedback.from).toISOString()} to ${new Date(data.feedback.until).toISOString()}`,
        ]
      : []),
    "",
    `Sessions (${data.sessions.length}, by tokens)`,
  ];
  data.sessions.slice(0, 25).forEach((s, i) => {
    const hq = s.label === "hq" ? `  <- HQ, #${i + 1} by tokens` : "";
    lines.push(
      `  ${s.label.padEnd(18)} ${s.models.join("+").padEnd(16)} ${String(s.minutes).padStart(4)}m ${millions(s.tokens).padStart(6)} ${String(s.calls).padStart(4)} calls ${s.reviews} reviews${hq}`,
    );
  });
  if (data.sessions.length > 25) lines.push(`  ...and ${data.sessions.length - 25} more`);
  if (data.leftOut?.length) {
    const more = data.leftOut.length > 8 ? `, and ${data.leftOut.length - 8} more` : "";
    lines.push(
      `  Left out ${data.leftOut.length} test sessions, started in a scratchpad, cache, or worktree subfolder, or by a worker: ${data.leftOut.slice(0, 8).join(", ")}${more}`,
    );
  }
  // Flagged rows always print, first; the rest fill up to the row cap.
  const section = (title, items, format, flagged = () => false, most = MAX_ROWS) => {
    lines.push("", `${title} (${items.length})`);
    if (!items.length) lines.push("  none");
    const red = items.filter(flagged);
    const shown = [...red, ...items.filter((item) => !flagged(item)).slice(0, Math.max(0, most - red.length))];
    for (const item of shown) lines.push(`  ${format(item)}`);
    if (items.length > shown.length) lines.push(`  ...and ${items.length - shown.length} more`);
  };
  if (data.sources)
    section(
      "Everything that ran, one row per source",
      data.sources,
      (one) => `${one.name} · ${one.says} · ${one.where}`,
      undefined,
      Infinity,
    );
  const oc = data.openCode;
  if (oc?.missed) lines.push("", `OpenCode: ${oc.missed}`);
  else if (oc) {
    const helpers = oc.sessions.filter((s) => s.helper).length;
    section(
      `OpenCode: ${oc.sessions.length} sessions, ${helpers} helpers, by tokens this day`,
      oc.sessions,
      (s) => `${s.hq ? "hq " : ""}${s.id}${s.helper ? " (helper)" : ""} · ${s.tokens} tokens, ${s.calls} calls`,
      (s) => s.hq,
    );
    const hq = (m) => m.where.startsWith("hq "),
      first = new Set(),
      messages = oc.messages.filter((m) => {
        if (hq(m)) return true;
        if (first.has(m.id)) return false;
        first.add(m.id);
        return true;
      });
    section(
      `OpenCode user messages: ${messages.length - first.size} in HQ, first message from ${first.size} other sessions`,
      messages,
      (m) => `${clock(m.at)} ${m.where}${m.correction ? " · correction" : ""}`,
      hq,
    );
  }
  if (stories) {
    const by = (one) => (one.by ? ` (${one.by})` : ""),
      few = (title, items, format) => section(title, items, format, undefined, STORY_ROWS);
    lines.push("", `Stories: ${stories.many} pieces of work, ${stories.finished} requests finished`);
    few(
      "Went another round",
      stories.again,
      (one) =>
        `${clock(one.at)} ${short(one.title)}${by(one)} · ${one.rounds}x${one.waits ? `, ${one.asks ? "no pick under this number since" : "still open"}` : ""}${one.note ? ` · ${short(one.note)}` : ""}`,
    );
    few(
      "Waited longest before it was done",
      stories.waited,
      (one) => `${lasted(one.ms)} ${short(one.title)}${by(one)}`,
    );
    few(
      "Asked for and not finished, the oldest first",
      stories.open,
      (one) => `${lasted(one.ms)} ${short(one.title)}${by(one)} · ${one.stands}`,
    );
    few(
      "Went wrong with nothing shipped since",
      stories.broken,
      (one) => `${clock(one.wrong.at)} ${short(one.wrong.title)}${by(one)}`,
    );
  }
  if (data.doubts) section("Likely wrong in Activity", data.doubts, (one) => one);
  section("Rule breaks", data.flags, (f) => `${clock(f.ts)} ${f.label} · ${f.text}`);
  section(
    "Subagents by model and type",
    [...data.subagents].sort((a, b) => b[1] - a[1]),
    ([key, count]) => `${count}x ${key}`,
  );
  section("Gathering subagents on Fable", data.topLookups, (s) => `${s.label} · ${s.type} · ${s.description}`);
  section(
    "Tool errors and hook blocks in 2+ sessions or 3+ times",
    data.errors,
    (g) =>
      `${g.count}x in ${g.sessions.size} (${[...g.sessions].slice(0, 4).join(", ")}) · ${g.key}${g.command ? ` · cmd: ${g.command}` : ""} · first ${g.where}`,
  );
  section("Denied by a permission or safety check", data.denials, (d) => `${d.where} · ${d.command} · ${d.text}`);
  section(
    "Hook blocks, each a miss caught or a false alarm",
    data.hookBlocks,
    (b) => `${b.where} · ${b.command} · ${b.text}`,
  );
  section(
    "WARN lines in command output",
    data.warns,
    (w) =>
      `${w.count}x in ${w.sessions.size} (${[...w.sessions].slice(0, 4).join(", ")}) · ${w.key} · first ${w.where}`,
  );
  section(
    `Worker turn ends HQ made no call after for ${LATE_WAKE_MINUTES}+ minutes`,
    data.lateWakes,
    (w) =>
      `${clock(w.ts)} ${w.where} · HQ's next call ${w.minutes} minutes later${w.count > 1 ? ` · ${w.count} late in this session` : ""}`,
  );
  const replies = data.replies ?? [],
    usual = usualReply(replies);
  lines.push(
    "",
    `HQ's first words back to you (${replies.length}${usual === undefined ? "" : `, usually ${spell(usual)}`})`,
  );
  for (const one of replies.slice(0, 5))
    lines.push(
      `  ${one.took === null ? "none yet" : spell(one.took)} · ${one.where} at ${clock(one.ts)} · ${one.text}`,
    );
  const long = longStretches(data.stretches ?? []);
  section(
    `On autopilot, with ${(data.stretches ?? []).length - long.length} stretches under 15 minutes left out`,
    long,
    (one) =>
      `${clock(one.from)} to ${one.on ? (one.to < window.until ? "now, still on" : "the day's end") : clock(one.to)} · ${one.where} · ${one.started} started, longest without a start ${spell(one.gap)}`,
  );
  section("User interrupts", data.interrupts, (x) => `${x.where} · ${x.text}`);
  // One of OpenCode's has no words to read here.
  const raised = [
    ...(data.raised ?? []),
    ...data.corrections.filter(({ where }) => !data.raised?.some((one) => one.where === where)),
  ];
  section(
    "What you had to point out, some of it only a question",
    raised,
    (x) => `${x.ts ? `${clock(x.ts)} ` : ""}${x.where} · ${x.text}`,
    undefined,
    40,
  );
  section("Misses HQ or a session of yours admitted", data.ownMisses, (x) => `${x.where} · ${x.text}`);
  lines.push(
    "",
    `For the trend line: ${raised.length} things you pointed out, ${data.corrections.length} of them typed as a correction, ${data.hookBlocks.length} hook blocks. Read both lists before you count, and add what reviews and checks caught, and the look flaws we and the user each found first.`,
  );
  section(
    "Pushes",
    data.pushes,
    (p) =>
      `${p.where} · ${p.shared ? (p.bySha ? "shared checkout, by sha" : "SHARED CHECKOUT, NOT BY SHA") : "worktree"} · ${p.command}`,
    (p) => p.shared && !p.bySha,
    STORY_ROWS,
  );
  section("Posts outside the session", data.posts, (p) => `${p.where} · ${p.command}`);
  section("Closes", data.closes, (c) => `${c.name} (${c.dir}) · ${closeCell(c)}`, closeMissesChecks);
  lines.push("", `Fixes of a change from the ${FIX_WINDOW_HOURS} hours before`);
  const fixed = (data.recentFixes ?? []).filter((repo) => repo.fixes);
  if (!fixed.length) lines.push("  none found");
  for (const repo of fixed) {
    // git log doesn't record whether a change went through the full review or
    // a worker's one-pass push, so the count isn't split by route.
    lines.push(
      `  ${repo.repo}: ${repo.rows.length} of ${repo.fixes} fix or revert commits changed lines another commit wrote in the ${FIX_WINDOW_HOURS} hours before; full review or one pass isn't told apart, since git log doesn't record it`,
    );
    for (const row of repo.rows.slice(0, STORY_ROWS)) {
      const before = row.earlier
        .map(
          (e) =>
            `${e.sha} ${short(e.subject, 60)}, ${e.minutes >= 120 ? `${Math.round(e.minutes / 60)}h` : `${e.minutes}m`} before`,
        )
        .join("; ");
      lines.push(`    ${row.sha} ${short(row.subject, 70)} <- ${before}`);
    }
    if (repo.rows.length > STORY_ROWS) lines.push(`    ...and ${repo.rows.length - STORY_ROWS} more`);
  }
  lines.push("", "Commits");
  if (!data.commits.length) lines.push("  none found");
  for (const repo of data.commits) {
    lines.push(`  ${repo.repo} (${repo.lines.length})`);
    for (const line of repo.lines.slice(0, MAX_ROWS)) lines.push(`    ${short(line, 100)}`);
    if (repo.lines.length > MAX_ROWS) lines.push(`    ...and ${repo.lines.length - MAX_ROWS} more`);
  }
  return lines;
}

// Every row of what went wrong, with none left out and one for each time, for the rules that are to stop some of them (better.mjs).
export function tracesOf(data) {
  const row = (name, ...words) => `${name} · ${words.join(" · ")}`;
  return [
    ...data.flags.map((one) => row("Rule break", one.label, one.text)),
    ...data.allErrors.flatMap((one) => Array(one.count).fill(row("Error", one.key, one.command ?? ""))),
    ...data.denials.map((one) => row("Denied", one.command, one.text)),
    ...data.hookBlocks.map((one) => row("Hook block", one.command, one.text)),
    ...data.warns.flatMap((one) => Array(one.count).fill(row("Warning", one.key))),
    ...data.lateWakes.map((one) => row("Late wake", one.where, `${one.minutes} minutes`)),
    ...data.interrupts.map((one) => row("Interrupt", one.text)),
    ...data.corrections.map((one) => row("Correction", one.text)),
    ...data.ownMisses.map((one) => row("Own miss", one.text)),
    ...data.pushes.filter((one) => one.shared && !one.bySha).map((one) => row("Shared push", one.command)),
    ...data.closes.filter(closeMissesChecks).map((one) => row("No checks", one.name)),
    ...(data.recentFixes ?? []).flatMap((repo) => (repo.rows ?? []).map((one) => row("Soon fixed", one.subject))),
  ];
}

async function main(argv) {
  if (argv[0] === "due" && (argv.length === 1 || (argv.length === 2 && argv[1] === "tonight"))) {
    const lines = logLines(),
      days = summariesOf(lines);
    const done = (day) => {
      try {
        return isFinished(fs.readFileSync(retroDoc(day), "utf8"));
      } catch {
        return false;
      }
    };
    const due = dueDay({
      shipped: entriesOf(lines)
        .filter((entry) => entry.kind === "shipped")
        .map((entry) => entry.at),
      recapped: (day) => days.get(day)?.recap?.at,
      isDone: done,
      tonight: argv.length === 2,
    });
    if (due) console.log(due.needs === "retro" ? due.day : `${due.day} ${due.needs}`);
    return 0;
  }
  if (argv.length > 1 || (argv[0] && !/^\d{4}-\d{2}-\d{2}$/.test(argv[0]))) {
    console.error("usage: day.mjs [YYYY-MM-DD | due [tonight]]");
    return 2;
  }
  const window = localDay(argv[0]);
  if (!window) {
    console.error(`day.mjs: ${argv[0]} is not a date`);
    return 2;
  }
  const kept = readKept();
  const data = collect({
    projectsDir: path.join(os.homedir(), ".claude", "projects"),
    openCodeDb: path.join(
      process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"),
      "opencode",
      "opencode.db",
    ),
    closeDirs: closeDirsIn(os.homedir()),
    window,
  });
  Object.assign(
    data,
    gitHistory(
      data.sessions.map(({ cwd }) => cwd),
      window,
    ),
  );
  const day = dayName(window.since);
  const feedback = feedbackStretch(day, window.until, kept, finishedDays());
  add({ day, found: countRules(tracesOf(data), kept, day), until: feedback?.until });
  const log = logLines(),
    shas = data.commits.flatMap(({ lines }) => lines.map((line) => line.slice(0, 7)));
  console.log(
    render({
      ...data,
      stories: readStories(log, window, needingDocs()),
      doubts: doubtsOf(log, window, shas),
      feedback,
      sources: await sourceRows({
        window,
        data,
        home: os.homedir(),
        ...githubRepos([
          ...data.sessions.map(({ cwd }) => cwd),
          ...(data.openCode?.sessions ?? []).map(({ directory }) => directory),
        ]),
      }),
    }).join("\n"),
  );
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await main(process.argv.slice(2));
}
