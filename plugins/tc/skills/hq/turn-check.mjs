import { linesAsking } from "../../../../herdr-app/mods/tc-side/asks.js";
import { pageOf } from "../../../../herdr-app/shared/markdown.js";
import { questionsIn } from "../../../../herdr-app/shared/questions.js";
import { verdictAt } from "../../../../herdr-app/shared/verdict.js";
import fs from "node:fs";
import { createHash } from "node:crypto";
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

// The seven-day replay still flagged over one in ten human turns. Keep this reminder off.
export function assess(event, home = os.homedir(), remindQuestions = false) {
  if (event.stop_hook_active || !event.session_id || event.agent_id) return [];
  const root = path.join(home, ".local/state/hq");
  try {
    if (fs.readFileSync(path.join(root, "session-id"), "utf8").trim() !== event.session_id) return [];
    const rows = recent(event.transcript_path);
    if (!rows.length) return [];
    const { prompts, commands, reply } = turnOf(rows);
    const missing = remindQuestions ? questions(prompts, commands) : [];
    const last = event.last_assistant_message ?? reply;
    const reminders = claims(last, commands);
    if (missing.length) {
      const marker = path.join(root, "questions-reported");
      const digest = questionHash(event.session_id, missing);
      if (!fs.existsSync(marker) || fs.readFileSync(marker, "utf8") !== digest) {
        fs.writeFileSync(marker, digest, { mode: 0o600 });
        reminders.push(
          `Check Activity and save missing questions with activity ask, including the answer if known: ${missing.join(" ")}`,
        );
      }
    }
    const board = path.join(root, "board.md");
    const text = fs.existsSync(board) ? fs.readFileSync(board, "utf8") : null;
    if (waitsForUser(last, text))
      reminders.push("Number the question, put it under Needs you on the board and include its number in this reply.");
    if (text !== null) {
      const wrong = brokenLinks(text, (doc) => {
        const file = path.join(home, doc.slice(2));
        try {
          const stat = fs.statSync(file);
          if (!stat.isFile() || stat.size > 512000) return undefined;
          return fs.readFileSync(file, "utf8");
        } catch (error) {
          return error.code === "ENOENT" ? null : undefined;
        }
      });
      // A stale board line can outlast the turn. Only remember its number.
      const marker = path.join(root, "links-reported");
      const previous = fs.existsSync(marker) ? fs.readFileSync(marker, "utf8") : "";
      const seen = previous.split("\n");
      const fresh = wrong.filter((n) => seen[0] !== event.session_id || !seen.includes(n));
      const next = wrong.length ? [event.session_id, ...wrong].join("\n") : "";
      if (next !== previous) fs.writeFileSync(marker, next, { mode: 0o600 });
      if (fresh.length)
        reminders.push(
          `Fix Needs you ${fresh.join(", ")}: link a document with that question number, its choices and a “Verdict: needs you” line, or remove the line if answered.`,
        );
    }
    return reminders;
  } catch {
    return [];
  }
}

// The replay uses an empty board to count every possible wait. Live, a
// question has to appear both in the reply and in the Inbox.
export function waitsForUser(reply, board = "") {
  const plain = reply
    .replace(/```[\s\S]*?(?:```|$)/g, "")
    .replace(/^[ \t]*>.*$/gm, "")
    .replace(/`[^`\n]+`|“[^”]*”|"[^"\n]*"|(?:^|\s)(?:‘[^’\n]*’|'[^'\n]*')(?=\s|[.,;:!?]|$)/g, " ")
    .replace(/\[([^\]\n]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+|\b(?:PR|pull request|issue|run|build)\s*#?\d+\b/gi, " ")
    .replace(/\*\*|__/g, "");
  const waiting = plain.split(/[.!?;:,\n]|\b(?:and|but|however)\b/i).some((part) => {
    const wait = /\b(?:wait(?:s|ing)?\s+(?:for|on)|await(?:s|ing)?)\s+your\s+(?:yes|ok(?:ay)?|answer|approval)\b/i.exec(
      part,
    );
    if (!wait) return false;
    const before = part.slice(0, wait.index);
    return !/\b(?:no|nothing|neither|never|not|nobody|none|without|if|unless|would|any|anything|once|when|whatever)\b|n['’]t\b|\b(?:was|were) (?:still )?$/i.test(
      before,
    );
  });
  if (!waiting) return false;
  const open = new Set(
    linesAsking(board)
      .filter(({ ask }) => ask)
      .map(({ number }) => number),
  );
  // Recognize a question, a numbered Next line or a pick such as 7a.
  // An ordinary count ("7 checks passed") does not name question 7.
  for (const match of plain.matchAll(/(?<![\w./])(#?)(\d+)([a-fh-z]?)\b(?![./]\d)/gi)) {
    const [token, hash, number, pick] = match;
    if (!open.has(number)) continue;
    const before = plain.slice(0, match.index);
    const after = plain.slice(match.index + token.length);
    if (
      hash ||
      pick ||
      /\b(?:question|see|on|ask)\s+$/i.test(before) ||
      /^(?:[.):]|\s+(?:still\s+)?(?:wait|await)|[ \t]*(?:\n|$))/i.test(after)
    )
      return false;
  }
  return true;
}

export function questionHash(session, missing) {
  return createHash("sha256")
    .update(JSON.stringify([session, missing]))
    .digest("hex");
}

// A single saved ask can cover several questions in the same turn.
export function questions(prompts, commands) {
  const save =
    /(?:^|[;&|\n]|\$\()\s*(?:node\s+)?(?:\S*\/)?activity(?:\.mjs)?\s+ask\s+(?:"[^"\n]* [^"\n]+"|'[^'\n]* [^'\n]+')/;
  if (commands.some((cmd) => save.test(cmd))) return [];
  return prompts.flatMap((prompt) => {
    if (
      prompt.length > 750 ||
      /^(?:[<>{}#/]|[-*] |["“`])|```|https?:|Answered (?:in|from) (?:Docs|the sidebar)/im.test(prompt)
    )
      return [];
    return prompt
      .split(/(?<=[?!.])\s+|\n/)
      .filter(
        (part) =>
          part.trim().split(/\s+/).length >= 7 &&
          /^(?:why|where|when|which|what|who|how|is|are|can|could|did|does|do|would|should|will|was|were|has|have)\b[^?]{6,220}\?$/i.test(
            part,
          ) &&
          !/^(?:are we good|what about (?:this|that)\?|is (?:it|that|this) (?:done|ready|good|working)\?|how(?:'s| is) it going|(?:can|could|would) you (?:please |just )?(?:add|fix|make|change|run|start|open|remove|update|push|commit|check)\b)/i.test(
            part,
          ),
      );
  });
}

export function claims(reply, commands) {
  const missing = [];
  const plain = reply.replace(/\[([^\]\n]+)\]\([^)]+\)/g, "$1").replace(/\*\*/g, "");
  const parts = commands.flatMap((command) => command.split(/[\n;&|]/).map((part) => part.trim()));
  for (const [claim, lookup, help] of [
    [
      /\b(?:(?:PR|pull request)\s*#?(\d*)\s+(?:will|won['’]t|will not)\s+(?:auto[- ]?)?|it\s+(?:will|won['’]t|will not)\s+auto[- ]?)merge\b/gi,
      /^gh (?:pr view .*autoMergeRequest|api .*autoMergeRequest|pr merge .*--auto)/i,
      "Check the PR’s auto-merge setting with gh pr view --json autoMergeRequest.",
    ],
    [
      /\b(?:(?:I|we) forgot to (?!(?:say|mention|tell|explain|note|clarify|point out)\b)[a-z]+|was forgotten|never (?:got |been )?set (?:it |that )?up)\b/gi,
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

export function brokenLinks(board, readDoc) {
  return linesAsking(board).flatMap(({ line, number, docs }) => {
    if (line.includes("(live now)") || /^[^:]*\(to do\):/.test(line)) return [];
    for (const path of docs) {
      if (!/^~\/docs\/[^/\\:]+\/[^/\\:]+\.md$/.test(path) || path.includes("/../")) continue;
      const text = readDoc(path);
      if (text === undefined) continue; // Unreadable, as opposed to known missing.
      if (!text) return [number];
      const lines = text.split(/\r?\n/);
      const verdict = lines
        .slice(0, 12)
        .map((_, i) => verdictAt(lines, i))
        .find(Boolean);
      if (
        verdict?.verdict.kind !== "needs" ||
        !questionsIn(pageOf(text)).some((q) => String(q.id) === number && q.options.length >= 2)
      )
        return [number];
    }
    return [];
  });
}

if (import.meta.main) {
  try {
    const reminders = assess(JSON.parse(fs.readFileSync(0, "utf8")));
    if (reminders.length) console.log(JSON.stringify({ decision: "block", reason: reminders.join("\n") }));
  } catch {
    /* Unreadable hook input must let the turn end. */
  }
}
