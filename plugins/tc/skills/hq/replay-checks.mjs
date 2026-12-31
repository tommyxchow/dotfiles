// Local report only. Read each conversation once, even with linked accounts.
// Never run a recorded command, print its text or fetch a historical PR.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileLines, listTranscripts } from "./transcripts.mjs";
import { questions, questionHash, claims, brokenLinks, turnOf, waitsForUser } from "./turn-check.mjs";
import { screen, guideReads } from "./screen-read.mjs";

const home = os.homedir(),
  since = Date.now() - 7 * 86400000;
const hooks = path.resolve(import.meta.dirname, "../../../../.claude/hooks");
const counts = {
  accounts: 0,
  folders: 0,
  files: 0,
  turns: 0,
  hq: 0,
  waits: 0,
  human: 0,
  questions: 0,
  repeats: 0,
  boards: 0,
  unknownDocs: 0,
  merges: 0,
  unknownFiles: 0,
  screens: 0,
  unreadable: 0,
};
const hits = { 402: 0, 408: 0, 416: 0, 412: 0, 414: 0, 415: 0 };
const samples = {};
function hit(id, file, line) {
  hits[id]++;
  const list = (samples[id] ??= []);
  if (list.length < 5) list.push([file, line]);
}
const roots = new Set();
for (const account of [".claude", ".claude2"]) {
  const dir = path.join(home, account, "projects");
  if (fs.existsSync(dir)) {
    counts.accounts++;
    roots.add(fs.realpathSync(dir));
  }
}
counts.folders = roots.size;
function jq(file, input, mode) {
  const args = ["-r", "-L", hooks];
  if (mode) args.push("-Rs", "--arg", "mode", mode);
  const run = spawnSync("jq", [...args, "-f", path.join(hooks, file)], {
    input: JSON.stringify(input),
    encoding: "utf8",
  });
  if (run.status !== 0) {
    counts.unreadable++;
    return "";
  }
  return run.stdout.trim();
}
function historicalDoc(doc, time) {
  const cwd = path.join(home, "docs");
  const ref = spawnSync("git", ["rev-list", "-1", `--before=${new Date(time + 60000).toISOString()}`, "HEAD"], {
    cwd,
    encoding: "utf8",
  });
  if (!ref.stdout?.trim()) {
    counts.unknownDocs++;
    return undefined;
  }
  const result = spawnSync("git", ["show", `${ref.stdout.trim()}:${doc.slice(7)}`], { cwd, encoding: "utf8" });
  if (result.status === 0) return result.stdout;
  if (result.stderr?.includes("does not exist")) return null;
  counts.unknownDocs++;
}
const reported = new Map();
function report(rows, file, line, hq) {
  counts.turns++;
  if (!hq) return;
  counts.hq++;
  const { prompts, commands, reply } = turnOf(rows);
  // A ceiling: historical boards aren't saved at every turn.
  if (waitsForUser(reply)) counts.waits++;
  if (prompts.length) counts.human++;
  if (questions(prompts, []).length) counts.questions++;
  const missing = questions(prompts, commands);
  if (missing.length) {
    const hash = questionHash(file, missing);
    if (reported.get(file) === hash) counts.repeats++;
    else hit(402, file, line);
    reported.set(file, hash);
  }
  if (claims(reply, commands).length) hit(416, file, line);
  // Only test board lines written in this turn against the doc as saved then.
  const board = new Map();
  for (const row of rows) {
    if (row.type !== "assistant") continue;
    for (const { name, input } of row.message?.content ?? []) {
      const shell = /^(Bash|PowerShell)$/.test(name) && input.command?.includes("board.md");
      if (!shell && (!/^(Write|Edit)$/.test(name) || !/[\\/]hq[\\/]board\.md$/.test(input.file_path))) continue;
      const source = shell ? input.command : (input.new_string ?? input.content ?? "");
      for (const line of source.split("\n")) {
        const match = /- (?:\*\*)?(\d+)\./.exec(line);
        if (match && line.includes("~/docs/")) board.set(match[1], line.slice(match.index));
      }
    }
  }
  if (board.size) {
    counts.boards++;
    const time = Date.parse(rows.at(-1).timestamp);
    if (brokenLinks("## Needs you\n" + [...board.values()].join("\n"), (doc) => historicalDoc(doc, time)).length)
      hit(408, file, line);
  }
}
function replay({ file, main }) {
  counts.files++;
  let hq = false,
    edited = false,
    n = 0,
    rows = [],
    start = 0;
  const guides = guideReads();
  for (const line of fileLines(file)) {
    n++;
    if (line.startsWith('{"type":"agent-name"') || line.startsWith('{"type":"custom-title"')) {
      const row = JSON.parse(line);
      if (main && (row.agentName ?? row.customTitle) === "hq") hq = true;
      continue;
    }
    if (
      !line.includes('"type":"assistant"') &&
      !line.includes('"type":"user"') &&
      !line.includes('"subtype":"turn_duration"') &&
      !line.includes('"queued_command"')
    )
      continue;
    const files = line.includes("changedFiles");
    if (!hq && !files && line.includes('"type":"tool_result"') && !guides.pending.size) continue;
    const row = JSON.parse(line);
    const recent = Date.parse(row.timestamp) >= since;
    if (row.subtype === "turn_duration") {
      if (recent && rows.length) report(rows, file, start, hq);
      rows = [];
      continue;
    }
    if (recent && (row.type === "user" || row.type === "assistant" || row.type === "attachment")) {
      if (!rows.length) start = n;
      rows.push(hq || files ? row : { timestamp: row.timestamp });
    }
    if (!Array.isArray(row.message?.content)) continue;
    for (const b of row.message.content) {
      guides.see(b);
      if (b.type !== "tool_use") continue;
      if (!edited && /^(Edit|Write)$/.test(b.name) && screen(b.input)) {
        edited = true;
        if (recent) {
          counts.screens++;
          if (!guides.covers(b.input.file_path)) hit(415, file, n);
        }
      }
      if (!recent || !/^(Bash|PowerShell)$/.test(b.name)) continue;
      const cmd = b.input?.command ?? "";
      if (!/\bgh(?:\.exe)?\s/.test(cmd) || cmd.length > 32000) continue;
      const input = { tool_input: b.input, tool_name: b.name };
      if ((cmd.includes("watch") || /checks.*-w/.test(cmd)) && jq("watch-guard.jq", input) === "true")
        hit(412, file, n);
      if (/\bmerge\b/.test(cmd) && jq("merge-guard.jq", input, "parse").includes("\x1f")) {
        counts.merges++;
        const sample = (samples.merges ??= []);
        if (sample.length < 20) sample.push([file, n]);
        // The historical list is usable only if the transcript contains the full response.
        const pr = rows
          .flatMap((r) => (Array.isArray(r.message?.content) ? r.message.content : []))
          .filter(
            (x) => x.type === "tool_result" && typeof x.content === "string" && x.content.includes('"changedFiles"'),
          )
          .map((x) => {
            try {
              return JSON.parse(x.content);
            } catch {
              return null;
            }
          })
          .find(
            (x) =>
              Number.isInteger(x?.number) &&
              new RegExp(`merge ${x.number}\\b`).test(cmd) &&
              Array.isArray(x.files) &&
              x.files.length === x.changedFiles,
          );
        if (!pr) counts.unknownFiles++;
        else if (jq("merge-guard.jq", { ...pr, body: "" }, "scan").startsWith("record")) hit(414, file, n);
      }
    }
  }
}
for (const root of roots)
  for (const entry of listTranscripts(root, since)) {
    try {
      replay(entry);
    } catch {
      counts.unreadable++;
    }
  }
console.log(JSON.stringify({ counts, hits }));
// Optional local pointers for manual sampling. No message or tool text.
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(samples), { flag: "wx", mode: 0o600 });
