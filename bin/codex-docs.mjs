// What Codex is told as its turn ends: what a doc that turn wrote breaks, in the words `picture.mjs --check` has for every agent.
// codex/hooks.json runs it through `docs-history check`.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { codexTurn } from "./transcript.mjs";

const CHECK = fileURLToPath(new URL("../plugins/tc/skills/uat/picture.mjs", import.meta.url));
// Codex waits for this, up to the 8 seconds in hooks.json. Past that it calls the hook failed.
const CHECK_MS = 4000;

const escaped = (text) => text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
// Codex often writes a doc with a command, which its transcript doesn't list as an edit, so a doc is taken for this turn's when it
// changed since the turn began and one tool call names it, or its folder and its file apart.
function writtenIn({ began, calls }, docs) {
  const said = calls.map((call) => call.replace(/["'`]\s*,\s*["'`]|[\\/]+/g, "/"));
  const names = (file) => {
    const { dir, base } = path.posix.parse(file),
      folder = new RegExp(`\\bdocs/${dir ? `${escaped(dir)}(?![\\w-])` : ""}`, "i"),
      name = new RegExp(`(?<![\\w-])${escaped(base)}(?![\\w-])`, "i");
    return said.some((call) => folder.test(call) && name.test(call));
  };
  return fs
    .readdirSync(docs, { recursive: true })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.md$/i.test(file) && !/^today\/|(?:^|\/)node_modules\//.test(file) && names(file))
    .filter((file) => fs.statSync(path.join(docs, file), { throwIfNoEntry: false })?.mtimeMs >= began);
}

const checked = (file, timeout) =>
  spawnSync(process.execPath, [CHECK, "--check", file], { encoding: "utf8", timeout, windowsHide: true });

// Codex's answer to its Stop hook, or "" to let the turn end. A turn goes on once at most, since the next stop says it already did.
// `note` takes what went wrong.
export function answerTo(hook, docs, { note, check = checked }) {
  if (hook.stop_hook_active || !hook.transcript_path) return "";
  const until = Date.now() + CHECK_MS,
    breaks = [];
  for (const file of writtenIn(codexTurn(hook.transcript_path, hook.turn_id), docs)) {
    const { status, stdout, stderr, error } = check(path.join(docs, file), Math.max(1, until - Date.now()));
    if (error || (status && !stdout.trim()))
      note(new Error(`${file} wasn't checked: ${error?.message ?? stderr.trim().replace(/\s+/g, " ").slice(0, 300)}`));
    else if (stdout.trim()) breaks.push(`~/docs/${file}, by line:\n${stdout.trim()}`);
    if (Date.now() >= until) break;
  }
  if (!breaks.length) return "";
  const reason = [
    "The docs check found this in what this turn wrote. ~/.claude/references/docs.md has the shape.",
    ...breaks,
    "Fix what is yours, and leave a doc this turn only read. Then send your last message again, whole and without a word about this, since only the newest one is read.",
  ].join("\n\n");
  return JSON.stringify({ decision: "block", reason });
}
