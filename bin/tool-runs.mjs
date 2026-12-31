// The read-only `token-spend runs` mode. Only fixed labels and numbers leave this module.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileLines, listTranscripts } from "../plugins/tc/skills/hq/transcripts.mjs";
import { localDay, parseDays, tokensOf, windowStart } from "./token-spend.mjs";

const minute = 60_000;
const commands = [
  "git diff",
  "git status",
  "git show",
  "git log",
  "git add",
  "git commit",
  "git fetch",
  "git pull",
  "git rebase",
  "git cherry-pick",
  "git merge-base",
  "git rev-parse",
  "git branch",
  "git merge",
  "git push",
  "git worktree",
  "git",
  "gh run",
  "gh pr",
  "gh api",
  "gh",
  "node --test",
  "node",
  "bun",
  "hc run",
  "hc wait",
  "hc read",
  "hc",
  "herdr-app",
  "rg",
  "grep",
  "ls",
  "cat",
  "jq",
  "bash",
  "sed",
  "head",
  "tail",
  "find",
  "wc",
  "awk",
  "python",
  "python3",
  "sleep",
  "token-spend",
  "slow-steps",
  "phone-doc",
  "activity times",
  "activity ask",
  "activity add",
  "activity",
  "push-watch",
  "wait-for",
];
const commandLabels = new Map([
  ...commands.map((key) => [key, key]),
  ["git worktree list", "worktree list"],
  ["git worktree add", "worktree add"],
  ["git worktree remove", "worktree remove"],
  ["herdr-app shot", "screenshots"],
  ["magick", "image edit"],
  ["sips", "image edit"],
  ["ffmpeg", "video"],
]);
// Only names, no links: these label a command and nothing here runs them, so .github/covering.mjs skips each list marked like this.
const nodeScripts = new Map([
  ["herdr-app/win.mjs", "test window"],
  ["herdr-app/film.mjs", "motion check"],
  ["herdr-app/stress.mjs", "speed check"],
  ["bin/token-spend.mjs", "token-spend"],
  ["bin/slow-steps.mjs", "slow-steps"],
  ["tldr/report.mjs", "PR report"],
  ["retro/day.mjs", "retro"],
]);
// Only names, no links.
const shellScripts = new Map([
  ["herdr-app/photos.sh", "screenshots"],
  [".github/linux-tests.sh", "repo tests"],
  [".github/run-tests.sh", "repo tests"],
  ["hq/start-worker.sh", "worker setup"],
  ["hq/hq-wait.sh", "HQ wait"],
  ["hq/finished-workers.sh", "finish workers"],
]);
// Only names, no links.
const pictureScripts = new Set(["uat/picture.mjs", "picture.mjs", "./picture.mjs"]);
const tools = ["Edit", "Write", "Grep", "Glob", "Agent", "Skill", "SendMessage", "TaskOutput", "SubagentHandback"];

// Only accept simple words. A backslash outside quotes can escape the
// separator, making the next apparent command part of a path instead.
const word = /(?:"(?:\$HOME\/)?[\w./\\~: -]+(?<!\\)"|'[\w./\\~: -]+'|(?:\$HOME\/)?[\w./~:-]+)/.source;
const changeDir = new RegExp(String.raw`^cd[ \t]+${word}[ \t]*(?:&&|;|\n)\s*`);
const assignments = new RegExp(String.raw`^(?:[a-zA-Z_]\w*=${word}(?:[ \t]+|;\s*))+`);
const gitDir = new RegExp(String.raw`^git[ \t]+-C[ \t]+${word}[ \t]+`);
const script = new RegExp(String.raw`^(?:(node|bash)[ \t]+)?(?!["']?-)(${word})(?=$|[ \t;&|<>\r\n])`);

// Inspect only the leading invocation. Never search arguments, inline code
// or the rest of a pipeline for something that looks like a tool.
function shellLabel(value) {
  if (typeof value !== "string") return "shell";
  const command = value.trimStart().replace(changeDir, "").replace(assignments, "").replace(gitDir, "git ");
  if (/^\w+=/.test(command)) return "assignment";
  if (/^(?:for|until|while)\s/.test(command)) return "loop";
  const head = script.exec(command);
  if (head) {
    const [, runner, target] = head;
    const file = target.replace(/["']/g, "").split(/[/\\]/).slice(-2).join("/");
    if (runner === "node") {
      if (pictureScripts.has(file))
        return /^[ \t]+--check(?:\s|$)/.test(command.slice(head[0].length)) ? "picture check" : "picture";
      if (nodeScripts.has(file)) return nodeScripts.get(file);
    } else if (file.endsWith(".sh")) {
      return shellScripts.get(file) ?? "script";
    }
  }
  if (/^mv ~\/\.local\/state\/hq\/closes\/[\w.-]+\.md ~\/\.local\/state\/hq\/closes\/seen\/(?:\s|$)/.test(command))
    return "file close";
  const prefix = command.replace(/^git -c core\.longpaths=true /, "git ").split(/[ \t]+/, 3);
  while (prefix.length) {
    const label = commandLabels.get(prefix.join(" "));
    if (label) return label;
    prefix.pop();
  }
  return "shell";
}

function label({ name, input }) {
  if (name === "Bash") return shellLabel(input?.command);
  if (name === "Read") {
    const file = typeof input?.file_path === "string" ? input.file_path : "";
    if (/(^|[/\\])(CLAUDE|AGENTS|SKILL)\.md$/i.test(file)) return "read rules";
    if (/\.md$/i.test(file)) return "read doc";
    if (/\.test\.\w+$/i.test(file)) return "read test";
    if (/\.(?:[cm]?[jt]sx?|sh|py|css|html)$/i.test(file)) return "read code";
    if (/\.(?:png|jpe?g|webp)$/i.test(file)) return "read image";
    return "read other";
  }
  return tools.find((tool) => tool === name) ?? "other";
}

function verdictOf(input) {
  const text = Object.values(input ?? {})[0];
  if (typeof text !== "string") return "unknown";
  const opening = text.trimStart().replace(/^(?:quick|deep) review[^\n✅❌]*\s*/i, "");
  if (/^❌\s*[1-9]\d*\s+(?:(?:small|minor|low|medium|high)(?:[- ]severity)? )?issues?\b/i.test(opening))
    return "flagged";
  return /^✅\s*No blockers\b/i.test(opening) ? "clear" : "unknown";
}

// A response can arrive as several lines, each with the full usage. Share it
// between its tools and count a tool id only once, even in a resumed file.
function readThread({ file, main }, since, until, reviews) {
  const calls = new Map(),
    responses = new Map();
  let began,
    priorReport = false;
  for (const line of fileLines(file)) {
    if (!line.includes('"tool_use"') && !line.includes('"tool_result"') && !(reviews && line.includes('"user"')))
      continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof entry?.timestamp !== "string") continue;
    const at = Date.parse(entry.timestamp),
      message = entry.message;
    if (!(at <= until) || (!reviews && at < since)) continue;
    if (!main && entry.isSidechain === false) continue;
    // Use only the envelope of a brief, as in retro's looksIn. Parallel
    // reviewers may start using tools at very different times.
    if (
      reviews &&
      entry.type === "user" &&
      (!entry.isMeta || (entry.origin && entry.origin.kind !== "task-notification")) &&
      (typeof message?.content === "string" ||
        (Array.isArray(message?.content) && message.content.some((part) => part?.type === "text")))
    ) {
      began ??= at;
    }
    if (!Array.isArray(message?.content)) continue;
    for (const part of message.content) {
      if (entry.type === "user" && part?.type === "tool_result") {
        const call = calls.get(part.tool_use_id);
        if (call && at >= call.at && call.end === undefined) {
          call.end = at;
          if (part.is_error) call.target = undefined;
          if (
            reviews &&
            call.shell &&
            !part.is_error &&
            typeof part.content === "string" &&
            part.content.includes("diff --git ")
          ) {
            // Only Git's old/new object pairs, never filenames or patch text.
            call.versions = Array.from(
              part.content.matchAll(/^index ([a-f0-9]{7,40}\.\.[a-f0-9]{7,40})(?: \d+)?$/gm),
              (m) => m[1],
            );
          }
        }
      }
      if (entry.type !== "assistant" || part?.type !== "tool_use" || !part.id || calls.has(part.id)) continue;
      if (at < since) {
        if (part.name === "SubagentHandback") {
          priorReport = true;
          began = undefined;
        }
        continue;
      }
      const key = message.id ?? entry.requestId ?? part.id;
      if (!responses.has(key)) {
        const tokens = Object.values(tokensOf(message.usage ?? {})).reduce(
          (sum, n) => sum + (Number.isSafeInteger(n) && n >= 0 ? n : 0),
          0,
        );
        responses.set(key, { tokens, count: 0 });
      }
      const response = responses.get(key);
      response.count++;
      const call = { id: part.id, label: label(part), at, response };
      calls.set(part.id, call);
      if (reviews) call.began = began ?? at;
      if (reviews && part.name === "Bash") {
        call.shell = true;
        call.target = fixedTarget(part.input?.command);
      }
      if (reviews && part.name === "SubagentHandback") {
        call.verdict = verdictOf(part.input);
        call.resumed = priorReport;
        priorReport = true;
        began = undefined;
      }
    }
  }
  return [...calls.values()];
}

// A shared base alone says nothing about the working tree. Match only explicit
// objects or closed ranges, within a session. Never print the identifiers.
function fixedTarget(command) {
  // Review matching keeps its original wrapper rules independent of the run labels.
  if (typeof command !== "string") return;
  const git = command
    .trimStart()
    .replace(/^cd\s+(?:"[^"]*"|'[^']*'|[^\s;&]+)\s*(?:&&|;|\n)\s*/, "")
    .replace(/^(?:\w+=(?:"[^"]*"|'[^']*'|[^\s;&"'()]+)(?:\s+|;\s*))+/, "")
    .replace(/^git -C (?:"[^"]*"|'[^']*'|\S+)\s+/, "git ");
  return (
    /^git show (?:--[\w-]+ )*([a-f0-9]{7,40})(?=$| -- | \|)/.exec(git)?.[1] ??
    /^git diff (?:--[\w-]+ )*([a-f0-9]{7,40}(?:\.{2,3}| )[a-f0-9]{7,40})(?=$| -- | \|)/.exec(git)?.[1]
  );
}

function reviewer(file) {
  try {
    const meta = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, ".meta.json"), "utf8"));
    return /^(tc:)?reviewer(-quick|-deep)?$/.test(meta.agentType);
  } catch {
    return null;
  }
}

function addReviews(sessions, id, calls) {
  if (!sessions.has(id)) sessions.set(id, { helpers: [], reports: [] });
  const session = sessions.get(id);
  const helper = { start: calls[0].began };
  session.helpers.push(helper);
  let start;
  const targets = new Set(),
    versions = new Set();
  for (const call of calls) {
    start ??= call.began;
    if (call.target && call.end !== undefined) targets.add(call.target);
    for (const version of call.versions ?? []) versions.add(version);
    if (!call.verdict) continue;
    helper.verdict ??= call.verdict;
    const originals = [...versions].map((pair) => pair.split("..")[0]).sort();
    session.reports.push({
      start,
      end: call.at,
      resumed: call.resumed,
      verdict: call.verdict,
      target: targets.size === 1 ? [...targets][0] : null,
      versions: [...versions].sort().join(","),
      // Additions all start at zero and would link unrelated work.
      originals: originals.some((value) => /^0+$/.test(value)) ? "" : originals.join(","),
    });
    start = undefined;
    targets.clear();
    versions.clear();
  }
}

function counts(reports) {
  const count = (kind) => reports.filter((r) => r.verdict === kind).length;
  return `${reports.length} (${count("flagged")} flagged, ${count("clear")} clear, ${count("unknown")} unknown)`;
}

// Parallel reports are both follow-ups if an earlier matching review had
// already finished before their briefs arrived.
function follows(ends, key, report) {
  if (!key) return false;
  const first = ends.get(key) ?? Infinity;
  ends.set(key, Math.min(first, report.end));
  return first < report.start;
}

function printReviews(sessions, missing) {
  let helpers = 0,
    afterTwo = 0,
    matched = 0;
  const reports = [],
    repeats = [],
    exact = [],
    revised = [],
    later = [];
  for (const session of sessions.values()) {
    helpers += session.helpers.length;
    const thirdOn = session.helpers.sort((a, b) => a.start - b.start).slice(2);
    afterTwo += thirdOn.length;
    later.push(...thirdOn.filter((helper) => helper.verdict));
    const finished = new Map(),
      versions = new Map(),
      originals = new Map();
    for (const report of session.reports.sort((a, b) => a.start - b.start)) {
      reports.push(report);
      if (report.versions) {
        const sameOriginals = follows(originals, report.originals, report);
        if (follows(versions, report.versions, report)) exact.push(report);
        else if (sameOriginals) revised.push(report);
      }
      if (!report.target) continue;
      matched++;
      if (follows(finished, report.target, report)) repeats.push(report);
    }
  }
  console.log(
    `${helpers} reviewer helpers in ${sessions.size} sessions; ${helpers - sessions.size} after the first, ${afterTwo} after the first two.`,
  );
  console.log(`First reports from helpers after the first two: ${counts(later)}.`);
  console.log(`Reports: ${reports.length}. Same-helper follow-ups: ${counts(reports.filter((r) => r.resumed))}.`);
  console.log(
    `Reports with one fixed Git target: ${matched}. Later reports on a matching fixed Git target: ${counts(repeats)}.`,
  );
  console.log(
    `Reports with Git file versions: ${reports.filter((r) => r.versions).length}. Later exact matches: ${counts(exact)}.`,
  );
  console.log(`Changed versions from matching originals: ${counts(revised)}.`);
  console.log(
    `These groups can overlap. Flags are reported issues, not confirmed defects. Missing helper metadata: ${missing}.`,
  );
}

function addRuns(rows, calls, session) {
  const next = new Map();
  for (let i = 0; i + 2 < calls.length; i++) {
    const steps = calls.slice(i, i + 3);
    if (steps.some((step, j) => j && (step.at < steps[j - 1].at || step.at - steps[j - 1].at > 15 * minute))) continue;
    const name = steps.map((step) => step.label).join(" > ");
    if (i < next.get(name)) continue;
    next.set(name, i + 3);
    if (!rows.has(name)) rows.set(name, { name, runs: 0, sessions: new Set(), tokens: 0, ms: 0, missing: 0 });
    const row = rows.get(name);
    row.runs++;
    row.sessions.add(session);
    let through = 0;
    for (const { at, end, response } of steps) {
      row.tokens += response.tokens / response.count;
      if (!end) {
        row.missing++;
        continue;
      }
      // Union of the tool intervals, without pauses between calls.
      row.ms += Math.max(0, end - Math.max(at, through));
      through = Math.max(end, through);
    }
  }
}

function measure(since, until) {
  const rows = new Map(),
    seen = new Map(),
    sessions = new Map();
  let missing = 0;
  // A helper can keep working after its parent's last write. Check each
  // file's own date before opening it, independently of the parent's.
  const files = listTranscripts(path.join(os.homedir(), ".claude", "projects"), 0);
  const threads = [];
  for (const thread of files) {
    if (thread.mtimeMs < since) continue;
    const reviews = !thread.main && reviewer(thread.file);
    const calls = readThread(thread, since, until, reviews);
    if (calls.length) threads.push({ id: thread.id, reviews, calls });
  }
  // A resumed copy extends the original history. Give the prefix to the
  // shorter thread even when the original file was touched more recently.
  threads.sort((a, b) => a.calls.length - b.calls.length);
  for (const thread of threads) {
    thread.calls = thread.calls.filter((call) => {
      const first = seen.get(call.id);
      if (!first) {
        seen.set(call.id, call);
        return true;
      }
      // A resume may be the only file that has the tool's result.
      if (first.end === undefined && call.end !== undefined) {
        first.end = call.end;
        first.target = call.target;
        first.versions = call.versions;
      }
      return false;
    });
  }
  for (const thread of threads) {
    const { calls } = thread;
    if (thread.reviews === null && calls.length) missing++;
    if (thread.reviews && calls.length) addReviews(sessions, thread.id, calls);
    addRuns(rows, calls, thread.id);
  }
  const frequent = [...rows.values()].filter((row) => row.runs >= 5).sort((a, b) => b.tokens - a.tokens);
  const top = frequent.slice(0, 12);
  console.log(`Claude Code, ${localDay(since)} through ${localDay(until)}: ${seen.size} tool calls.`);
  console.log(`Top ${top.length} of ${frequent.length} sequences with at least five runs. Rows can overlap.`);
  console.log(`${"Steps".padEnd(52)} Runs Sessions     Tokens  Minutes Untimed calls`);
  for (const row of top) {
    console.log(
      [
        row.name.padEnd(52),
        String(row.runs).padStart(5),
        String(row.sessions.size).padStart(8),
        String(Math.round(row.tokens)).padStart(10),
        (row.ms / minute).toFixed(1).padStart(8),
        row.missing,
      ].join(" "),
    );
  }
  console.log(
    "Tokens include cache reads and are split across tools per response. Minutes count tool waits within each run.",
  );
  printReviews(sessions, missing);
}

export function main([span = "7", day, ...rest]) {
  const days = parseDays(span);
  const until = day === undefined ? Date.now() : Date.parse(`${day}T23:59:59.999`);
  const since = windowStart(days, until);
  if (!days || !Number.isFinite(since) || (day !== undefined && localDay(until) !== day) || rest.length) {
    console.error("usage: token-spend runs [days] [YYYY-MM-DD]");
    return 2;
  }
  try {
    measure(since, until);
    return 0;
  } catch {
    // An OS error includes the private path, and a parser error can quote input.
    console.error("Could not read the local transcripts. No report produced.");
    return 1;
  }
}
