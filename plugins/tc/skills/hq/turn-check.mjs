import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content ?? [])
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("\n");

// Keep only confirmed tool calls. A denied or failed save is still missing.
export function turnOf(rows) {
  const prompts = [],
    commands = [],
    tools = new Map();
  let reply = "";
  for (const row of rows) {
    const content = row.message?.content;
    if (row.type === "assistant") {
      reply = textOf(content);
      for (const item of content ?? []) if (item.type === "tool_use") tools.set(item.id, item.input);
    } else if (row.type === "user" && !row.isMeta) {
      if (row.origin?.kind === "human") prompts.push(textOf(content).trim());
      if (Array.isArray(content))
        for (const part of content) {
          const input = tools.get(part.tool_use_id);
          if (part.type === "tool_result" && !part.is_error && input?.command) commands.push(input.command);
        }
    } else if (row.attachment?.type === "queued_command" && row.attachment.origin?.kind === "human")
      prompts.push(textOf(row.attachment.prompt).trim());
  }
  return { prompts, commands, reply };
}

// A large HQ transcript can span several days. Only the last turn matters.
function recent(file) {
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const bytes = Buffer.alloc(Math.min(size, 4 * 1024 * 1024));
    if (fs.readSync(fd, bytes, 0, bytes.length, size - bytes.length) !== bytes.length) return [];
    const lines = bytes.toString().trimEnd().split("\n");
    const rows = [];
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!i && size > bytes.length) return [];
      const row = JSON.parse(lines[i]);
      if (row.subtype === "turn_duration") break;
      rows.push(row);
      if (row.type === "user" && !row.isMeta && row.origin?.kind === "human") break;
    }
    return rows.reverse();
  } finally {
    fs.closeSync(fd);
  }
}

export function assess(event, home = os.homedir()) {
  if (event.stop_hook_active || !event.session_id || event.agent_id) return [];
  const root = path.join(home, ".local/state/hq");
  try {
    if (fs.readFileSync(path.join(root, "session-id"), "utf8").trim() !== event.session_id) return [];
    const rows = recent(event.transcript_path);
    if (!rows.length) return [];
    const { prompts, commands, reply } = turnOf(rows);
    const missing = questions(prompts, commands);
    const reminders = claims(event.last_assistant_message ?? reply, commands);
    if (missing.length)
      reminders.push(
        `Check Activity and save missing questions with activity ask, including the answer if known: ${missing.join(" ")}`,
      );
    return reminders;
  } catch {
    return [];
  }
}

// Dictated questions without a clear boundary are too easy to mistake for instructions.
export function questions(prompts, commands) {
  const direct = prompts.flatMap((prompt) => {
    if (
      prompt.length > 750 ||
      /^(?:[<>{}#/]|[-*] |["“`])|```|https?:|Answered (?:in|from) (?:Docs|the sidebar)/im.test(prompt)
    )
      return [];
    return prompt
      .split(/(?<=[?!.])\s+|\n/)
      .filter(
        (part) =>
          /^(?:why|where|when|which|what|who|how|is|are|can|could|did|does|do|would|should|will|was|were|has|have)\b[^?]{6,220}\?$/i.test(
            part,
          ) &&
          !/^(?:are we good|what about (?:this|that)\?|is (?:it|that|this) (?:done|ready|good|working)\?|how(?:'s| is) it going|(?:can|could|would) you (?:please |just )?(?:add|fix|make|change|run|start|open|remove|update|push|commit|check)\b)/i.test(
            part,
          ),
      );
  });
  const saved = commands.flatMap(
    (cmd) =>
      cmd.match(
        /(?:^|[;&|\n])\s*(?:node\s+)?(?:\S*\/)?activity(?:\.mjs)?\s+ask\s+(?:"[^"\n]* [^"\n]+"|'[^'\n]* [^'\n]+')/g,
      ) ?? [],
  );
  let unmatched = 0;
  for (const save of saved) {
    const index = direct.findIndex((question) => save.includes(question));
    if (index < 0) unmatched++;
    else direct.splice(index, 1);
  }
  return direct.slice(unmatched);
}

export function claims(reply, commands) {
  const missing = [];
  const plain = reply.replace(/\[([^\]\n]+)\]\([^)]+\)/g, "$1").replace(/\*\*/g, "");
  const parts = commands.flatMap((command) => command.split(/[\n;&|]/).map((part) => part.trim()));
  for (const [claim, lookup, help] of [
    [
      /\b(?:PR|pull request|it)\s*#?(\d*)\s+(?:will|won['’]t|will not)\s+(?:auto[- ]?)?merge\b/gi,
      /^gh (?:pr view .*autoMergeRequest|api .*autoMergeRequest|pr merge .*--auto)/i,
      "Check the PR’s auto-merge setting with gh pr view --json autoMergeRequest.",
    ],
    [
      /\b(?:I forgot|we forgot|was forgotten|never (?:got |been )?set (?:it |that )?up)\b/gi,
      /^(?:git (?:-C \S+ )?(?:log|show)|gh (?:search prs|pr list .*--state (?:all|merged|closed))|activity find)\b/i,
      "Search past commits or pull requests before saying it was forgotten or never set up.",
    ],
    [
      /\b(?:the (?:doc|document|plan) is (?:now )?open|I(?:’ve|'ve)? opened the (?:doc|document|plan))\b/gi,
      /^(?:herdr-app do .*tc-docs\.read=|jq .*tc\.docs\.here.*shared\.json|activity find .*--open)/i,
      "Check which document is open before saying it’s open.",
    ],
  ]) {
    for (const match of plain.matchAll(claim)) {
      const checked = parts.some((part) => {
        if (!lookup.test(part)) return false;
        const number = /gh pr (?:view|merge) (?:https:\/\/[^ ]+\/pull\/)?(\d+)\b/.exec(part)?.[1];
        return !match[1] || !number || number === match[1];
      });
      if (!checked) {
        missing.push(help);
        break;
      }
    }
  }
  return missing;
}

if (import.meta.main) {
  try {
    const reminders = assess(JSON.parse(fs.readFileSync(0, "utf8")));
    if (reminders.length) console.log(JSON.stringify({ decision: "block", reason: reminders.join("\n") }));
  } catch {
    /* Unreadable hook input must let the turn end. */
  }
}
