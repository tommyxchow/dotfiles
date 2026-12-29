// How long sessions sat in commands that only wait, by kind and day, for slow-steps. It reads Claude Code's transcripts,
// the sessions' own and not their helpers'.
//
// A wait is a `sleep`, or a loop round one. A loop counts for as long as the command took, and a plain sleep only for its own
// seconds, since such a command does its work too. One that runs in the background holds nobody up, so it isn't one.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { replaceFile } from "./replace-file.mjs";

const SLEEP = /\bsleep\s+(\d+(?:\.\d+)?)|\bStart-Sleep\s+(?:-Seconds\s+)?(\d+(?:\.\d+)?)/g;
// What it waited for, by the words in it. The first that fits is it.
const KINDS = [
  ["CI or a push", /\bgh (?:run|pr|api)\b|\bgit (?:fetch|ls-remote)\b|push-watch/],
  ["a private Herdr window", /HERDR_APP_HOME|try\.sh|herdr-app (?:do|shot|status)|\bshot\b/],
  [
    "a job they started",
    /\.png\b|tasks[\\/]+\w+\.output|\b(?:grep|tail|cat)\b[^|;&]*(?:\.(?:txt|log|out|output)\b|\$\w+)/,
  ],
];
// A command without what it only writes, looks for or says: a heredoc, a comment, and text in quotes. What a shell is told to run stays, and
// so does what runs inside a text.
const TO_A_SHELL = /(?:^|[\n;&|(])\s*(?:\S*\/)?(?:ba|z|da)?sh(?:\.exe)?(?:\s+-\S+)*\s*$/;
const ran = (command) =>
  command
    .replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n([\s\S]*?)\n\s*\2(?=\n|$)/g, (_, _quote, _end, rest, script, at) =>
      TO_A_SHELL.test(command.slice(0, at)) ? `${rest}\n${script}` : rest,
    )
    .replace(
      // A complete $(...) can't also match as plain text, even when the closing quote is missing.
      /\\[\s\S]|(\b(?:(?:ba|z|da|pw)?sh|powershell)(?:\.exe)?\s+(?:-\w+\s+)*-\w*c\s+|-Command\s+)?("(?:\\[\s\S]|\$\((?:[^()"]|"[^"]*"|\([^()]*\))*\)|[^"\\$]|\$(?!\((?:[^()"]|"[^"]*"|\([^()]*\))*\)))*"|'[^']*')|(?<![^\s;&|()])#.*/g,
      (all, shell, text) => {
        if (all.startsWith("\\")) return all;
        if (shell)
          return ` ${ran(text.startsWith('"') ? text.slice(1, -1).replace(/\\(["\\$`])/g, "$1") : text.slice(1, -1))} `;
        const inside = text?.startsWith('"') ? [...text.matchAll(/\$\(((?:[^()]|\([^()]*\))*)\)/g)] : [];
        return ['""', ...inside.map(([, runs]) => ran(runs))].join("; ");
      },
    );
// What a command waits for and for how many seconds, or null seconds for as long as it takes. Null when it doesn't wait.
function planOf(command) {
  const runs = ran(command),
    sleeps = [...runs.matchAll(SLEEP)].map(([, a, b]) => Number(a ?? b));
  if (!sleeps.length) return null;
  const loops =
    /\b(?:for|while|until)\b[\s\S]*\bdo\b[\s\S]*\bsleep\b[\s\S]*\bdone\b|\bwhile\s*\([\s\S]*Start-Sleep/.test(runs);
  return {
    kind: KINDS.find(([, words]) => words.test(command))?.[0] ?? "something else",
    seconds: loops ? null : sleeps.reduce((sum, one) => sum + one, 0),
  };
}
const held = (plan, seconds) => plan && { kind: plan.kind, seconds: Math.min(seconds, plan.seconds ?? seconds) };

// Adds what these lines hold to one transcript's `kept`: { days: { "<day's start>": { all: seconds in commands, waits: { kind:
// seconds } } }, open: { id: [when, plan] } }, where `open` are the commands with no answer yet. A command can have a key in it, so
// it's never kept itself.
export function readInto(kept, lines, dayStart) {
  for (const line of lines) {
    if (!line.includes('"tool_use"') && !line.includes('"tool_result"')) continue;
    let one;
    try {
      one = JSON.parse(line);
    } catch {
      continue;
    }
    const at = Date.parse(one.timestamp),
      parts = one.message?.content;
    if (!at || !Array.isArray(parts)) continue;
    for (const part of parts) {
      if (part?.type === "tool_use" && typeof part.input?.command === "string" && !part.input.run_in_background)
        kept.open[part.id] = [at, planOf(part.input.command)];
      const [from, plan] = (part?.type === "tool_result" && kept.open[part.tool_use_id]) || [];
      if (!from) continue;
      delete kept.open[part.tool_use_id];
      const seconds = Math.min(900, (at - from) / 1000), // A longer one sat at a permission prompt.
        day = (kept.days[dayStart(from)] ??= { all: 0, waits: {} }),
        wait = held(plan, seconds);
      day.all += seconds;
      if (wait) day.waits[wait.kind] = (day.waits[wait.kind] ?? 0) + wait.seconds;
    }
  }
  return kept;
}

// What was added to a file since `kept.read`, in whole lines. A line over LONG holds a picture, never a command.
const CHUNK = 8 << 20,
  LONG = 1 << 20;
export function* added(file, kept, size) {
  const handle = fs.openSync(file, "r");
  try {
    let rest = Buffer.alloc(0);
    for (let at = kept.read; at < size;) {
      const chunk = Buffer.alloc(Math.min(CHUNK, size - at)),
        got = fs.readSync(handle, chunk, 0, chunk.length, at);
      if (!got) return;
      at += got;
      const text = Buffer.concat([rest, chunk.subarray(0, got)]);
      let from = 0;
      for (let end; (end = text.indexOf(10, from)) !== -1; from = end + 1)
        if (end - from < LONG) yield text.toString("utf8", from, end);
      rest = text.subarray(from);
      kept.read = at - rest.length;
    }
  } finally {
    fs.closeSync(handle);
  }
}

// Each day's sums over every session, from the day `since` starts. `cache` keeps how far each file was read, so a look reads only what
// was added since the last one: a week of them is 16 GB (2026-12-24). The first look takes only
// the files changed since `first`, and no later one goes further back.
export function waitedDays({ cache, since, first, dayStart, root = path.join(os.homedir(), ".claude", "projects") }) {
  let kept = { from: first, files: {} };
  try {
    kept = JSON.parse(fs.readFileSync(cache, "utf8"));
    // Until 12/24/2026 the command itself was kept, so this can go once every cache was written since, in February 2027.
    for (const { open } of Object.values(kept.files))
      for (const one of Object.values(open)) if (typeof one[1] === "string") one[1] = planOf(one[1]);
  } catch {
    /* The first look. */
  }
  const { files } = kept,
    from = Math.max(since, kept.from);
  for (const project of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    let names = [];
    try {
      names = fs.readdirSync(path.join(root, project)).filter((name) => name.endsWith(".jsonl"));
    } catch {
      continue; // Not a folder.
    }
    for (const name of names) {
      const file = path.join(root, project, name);
      try {
        const { size, mtimeMs } = fs.statSync(file);
        if (mtimeMs < from || files[file]?.read === size) continue;
        // A shorter one than before was written anew.
        if (!files[file] || size < files[file].read) files[file] = { read: 0, days: {}, open: {} };
        readInto(files[file], added(file, files[file], size), dayStart);
      } catch {
        /* Gone since. */
      }
    }
  }
  const sums = {};
  for (const [file, { days }] of Object.entries(files)) {
    for (const day of Object.keys(days)) if (Number(day) < since) delete days[day];
    if (!Object.keys(days).length && !fs.existsSync(file)) delete files[file];
    for (const [day, { all, waits }] of Object.entries(days)) {
      const sum = (sums[day] ??= { all: 0, waits: {} });
      sum.all += all;
      for (const [kind, seconds] of Object.entries(waits)) sum.waits[kind] = (sum.waits[kind] ?? 0) + seconds;
    }
  }
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(`${cache}.${process.pid}`, JSON.stringify(kept));
  replaceFile(`${cache}.${process.pid}`, cache);
  return sums;
}
