#!/usr/bin/env node
// For the retro: which commands HQ, the other Claude sessions and OpenCode's typed together over and over, so the costliest becomes one step.
//
//   repeats.mjs [YYYY-MM-DD]        that day, 5am to 5am, or today
//   repeats.mjs week [YYYY-MM-DD]   the seven days that end with it
//
// A row is a set of commands that stood in one call, in any order, with how many calls had all of them, how much was typed for those and how
// long they ran. A call counts in one row only. It prints commands and the names of our own scripts and state files, and nothing else of what was typed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fileLines, listTranscripts } from "../hq/transcripts.mjs";
import { localDay } from "./day.mjs";

const DAY = 24 * 60 * 60_000,
  ROWS = 5,
  LEAST = 8, // Calls a day under which a set is no habit yet. A guess.
  MOST = 4, // Commands in one set.
  LONGEST = 10 * 60_000; // One that ran on counts as this.

// What only passes text along or holds a command says nothing of what the call was for.
const PLUMBING = new Set(
  "cut head tail grep rg sed awk sort uniq wc tr echo printf cd for do done while until if then else fi case esac break continue set export unset exit true test read shift local return ls cat cp mkdir export source trap xargs tee pwd [ [[ { }".split(
    " ",
  ),
);
const WITH_VERB = new Set("git gh hc herdr-app activity bun opencode".split(" "));
// State files of ours, whose names are fine to print. Any other file's name could say what someone works on.
const STATE = /\b(board\.md|schedule\.json|shared\.json|plan\.md|closes|notes)\b/;

// What a call runs, as a set: "hc ls", "board-line.mjs", "python on board.md", "sed -i on board.md", "sleep in a loop".
export function partsOf(command, isOurs) {
  const bare = command.replace(/\\\r?\n/g, " "),
    // A heredoc's text is data, or a script whose state file is all that counts.
    bodies = [],
    outer = bare.replace(
      /<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n([\s\S]*?)(?:^[ \t]*\2[ \t]*$|$(?![\s\S]))/gm,
      (_, _q, _name, rest, body) => {
        bodies.push(body);
        return ` <<${bodies.length - 1} ${rest}\n`;
      },
    ),
    quoted = [],
    open = outer.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, (words) => {
      if (/^["'][^\s;|&]*["']$/.test(words)) return words.slice(1, -1);
      quoted.push(words);
      return ` \u0001${quoted.length - 1} `;
    }),
    parts = new Set();
  if (/\b(?:while|until|for)\b[^\u0000]*\bsleep\b/.test(open)) parts.add("sleep in a loop");
  for (const piece of open.split(/&&|\|\||[;|\n&]/)) {
    const words = piece
      .trim()
      .replace(
        /^(?:(?:[A-Za-z_]\w*=\S*|if|then|do|else|while|until|!|time|env|command|exec|timeout\s+\S+|\(|\{|\$\()\s+)+/,
        "",
      )
      .split(/\s+/);
    const program = (words[0] ?? "").split(/[\\/]/).pop();
    if (
      /^\w+=/.test(words[0]) ||
      !/^[A-Za-z][\w.-]*$/.test(program) ||
      (PLUMBING.has(program) && !(program === "sed" && words.includes("-i")))
    )
      continue;
    if (program === "sleep") continue;
    const rest = words.slice(1),
      text = piece.replace(/<<(\d+)/g, (_, n) => bodies[n] ?? "").replace(/\u0001(\d+)/g, (_, n) => quoted[n] ?? ""),
      on = STATE.exec(text)?.[1];
    if (WITH_VERB.has(program)) {
      // git -C <folder> and -c <setting> come before what it does.
      const verb = rest.find((word, i) => /^[a-z][\w.-]*$/.test(word) && !/^-[Cc]$/.test(rest[i - 1] ?? "")) ?? "";
      parts.add(
        `${program} ${program === "opencode" && verb === "api" ? `api ${rest[rest.indexOf(verb) + 1] ?? ""}` : verb}`.trim(),
      );
    } else if (/^(?:node|bash|sh|python3?)$/.test(program)) {
      const file = rest
        .find((word) => /\.(?:[cm]?js|sh|py)$/.test(word))
        ?.split(/[\\/]/)
        .pop();
      if (file) parts.add(isOurs(file) ? file : `a script of its own (${program})`);
      else if (/<<\d|(?:^|\s)-[ec]\b|^\s*-\s*$/.test(piece) || rest[0] === "-")
        parts.add(`${program.replace("3", "")}${on ? ` on ${on}` : ", typed in place"}`);
    } else if (program === "sed") parts.add(`sed -i${on ? ` on ${on}` : ""}`);
    else if (/^(?:mv|rm)$/.test(program)) parts.add(`${program}${on ? ` in ${on}` : ""}`);
    else if (isOurs(program)) parts.add(program);
    else if (KNOWN.has(program)) parts.add(program);
  }
  return [...parts].sort();
}
const KNOWN = new Set("date jq curl ffmpeg powershell powershell.exe pwsh tar diff uv npm npx".split(" "));

// The sets that cost most, each call in one of them. One command alone is a step already, unless it's a script typed in place or a loop.
export function setsIn(calls, { least = LEAST, rows = ROWS } = {}) {
  let left = calls.filter(({ parts }) => parts.length);
  const found = [];
  while (found.length < rows) {
    const sets = new Map();
    for (const call of left)
      for (const one of subsets(call.parts.slice(0, 9))) {
        const set = sets.get(one) ?? { calls: 0, typed: 0, size: one.split(" + ").length };
        set.calls++;
        set.typed += call.typed;
        sets.set(one, set);
      }
    // A longer set says more of what the step is, so it wins over a part of it that only a few more calls had.
    const worth = ({ typed, size }) => typed * (1 + (size - 1) / 2);
    const [best] = [...sets]
      .filter(([name, set]) => set.calls >= least && (set.size > 1 || /typed in place| on |loop/.test(name)))
      .sort((a, b) => worth(b[1]) - worth(a[1]));
    if (!best) break;
    const names = best[0].split(" + "),
      has = ({ parts }) => names.every((name) => parts.includes(name)),
      its = left.filter(has);
    found.push({
      name: best[0],
      calls: its.length,
      typed: its.reduce((sum, one) => sum + one.typed, 0),
      ms: its.reduce((sum, one) => sum + one.ms, 0),
    });
    left = left.filter((call) => !has(call));
  }
  return found;
}
function* subsets(parts, from = 0, taken = []) {
  for (let i = from; i < parts.length; i++) {
    const next = [...taken, parts[i]];
    yield next.join(" + ");
    if (next.length < MOST) yield* subsets(parts, i + 1, next);
  }
}

const tokens = (text) => text.length / 4; // Near enough to rank by.

function claudeCalls(projects, { since, until }, isOurs) {
  const by = { hq: [], rest: [] },
    seen = new Set();
  for (const { file, main, mtimeMs } of listTranscripts(projects, 0)) {
    if (mtimeMs < since) continue;
    let isHq = false;
    const calls = new Map();
    for (const line of fileLines(file)) {
      if (main && !isHq && /"(?:agentName|customTitle)":"hq"/.test(line)) isHq = true;
      if (line.includes('"tool_result"')) {
        // Only the id and the time, since a result can be very long.
        const call = calls.get(/"tool_use_id":"([^"]+)"/.exec(line)?.[1]),
          at = Date.parse(/"timestamp":"([^"]+)"/.exec(line)?.[1]);
        if (call && !call.ran && at >= call.at) call.ms = Math.min(LONGEST, at - call.at);
        continue;
      }
      if (!line.includes('"tool_use"') || !line.includes('"Bash"')) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const at = Date.parse(entry.timestamp);
      if (!(at >= since && at < until) || !Array.isArray(entry.message?.content)) continue;
      for (const part of entry.message.content) {
        const command = part?.type === "tool_use" && part.name === "Bash" && part.input?.command;
        // A resumed session's file has the old calls again.
        if (typeof command !== "string" || seen.has(part.id)) continue;
        seen.add(part.id);
        // One in the background returns at once, and how long it ran isn't time anyone waited.
        calls.set(part.id, {
          at,
          parts: partsOf(command, isOurs),
          typed: tokens(command),
          ms: 0,
          ran: part.input.run_in_background,
        });
      }
    }
    (isHq ? by.hq : by.rest).push(...calls.values());
  }
  return by;
}

async function openCodeCalls(file, { since, until }, isOurs) {
  if (!fs.existsSync(file)) return [];
  const { DatabaseSync } = await import("node:sqlite"),
    db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db
      .prepare(
        `SELECT json_extract(data, '$.state.input.command') AS command, json_extract(data, '$.time.ran') AS ran, json_extract(data, '$.time.completed') AS ended
         FROM session_part WHERE type = 'tool' AND time_created >= ? AND time_created < ? AND json_extract(data, '$.name') = 'shell'`,
      )
      .all(since, until);
    return rows.flatMap(({ command, ran, ended }) =>
      typeof command === "string"
        ? [
            {
              parts: partsOf(command, isOurs),
              typed: tokens(command),
              ms: ran && ended > ran ? Math.min(LONGEST, ended - ran) : 0,
            },
          ]
        : [],
    );
  } finally {
    db.close();
  }
}

const k = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)));
export const rowSays = ({ name, calls, typed, ms }) =>
  `  ${calls} times, ${k(typed)} tokens typed, ${Math.round(ms / 60_000)}m: ${name}`;

async function main(args) {
  const isWeek = args[0] === "week",
    [date, ...more] = isWeek ? args.slice(1) : args,
    day = more.length || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) ? null : localDay(date);
  if (!day) {
    console.error("usage: repeats.mjs [week] [YYYY-MM-DD]");
    return 64;
  }
  const window = { since: isWeek ? day.since - 6 * DAY : day.since, until: day.until },
    repo = fileURLToPath(new URL("../../../../", import.meta.url)),
    ours = new Set(
      ["bin", "herdr-app", ".github", "plugins/tc/skills"].flatMap((folder) =>
        fs
          .readdirSync(path.join(repo, folder), { recursive: folder.startsWith("plugins") })
          .map((file) => path.basename(String(file))),
      ),
    ),
    isOurs = (file) => ours.has(file) || file === "install.sh",
    data = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local/share"),
    { hq, rest } = claudeCalls(path.join(os.homedir(), ".claude/projects"), window, isOurs),
    openCode = await openCodeCalls(path.join(data, "opencode/opencode.db"), window, isOurs),
    least = isWeek ? LEAST * 5 : LEAST;
  for (const [who, calls] of [
    ["HQ", hq],
    ["Other Claude sessions", rest],
    ["OpenCode", openCode],
  ]) {
    const sets = setsIn(calls, { least });
    console.log(
      `${who}: ${calls.length} shell calls${sets.length ? "" : calls.length ? ", nothing typed together often" : ""}`,
    );
    for (const set of sets) console.log(rowSays(set));
  }
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
