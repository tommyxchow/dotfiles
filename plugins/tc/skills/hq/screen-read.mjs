import { fileLines } from "./watch.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const screen = ({ file_path: file = "", new_string, content } = {}) =>
  !/(?:^|[./\\])(?:test|spec|tests|__tests__|fixtures)[./\\]/i.test(file) &&
  (/\.(?:tsx|jsx|vue|svelte|astro|html|s?css|less)$/i.test(file) ||
    /(?:View|Screen|Page)\.(?:swift|kt|dart|js)$/i.test(file) ||
    (/herdr-app[/\\](?:mods|shared)[/\\].*\.js$/.test(file) &&
      (/(?:[/\\]|-)(?:index|page|view|render|styles)\.js$/.test(file) ||
        /(?:\.style\b|\.classList\b|\.className\b|\.innerHTML\b|\.createElement\(|\.appendChild\(|\bdisplay:\s*(?:flex|grid))/.test(
          new_string ?? content,
        ))));

export function guideReads() {
  const pending = new Map();
  let general = false,
    herdr = false;
  function see(block) {
    if (block.type === "tool_result") {
      const guide = pending.get(block.tool_use_id);
      pending.delete(block.tool_use_id);
      if (block.is_error) return;
      if (guide === "general") general = true;
      if (guide === "herdr") herdr = true;
      return;
    }
    if (block.type !== "tool_use" || !block.id || general) return;
    let text = block.input?.file_path;
    if (block.name !== "Read") {
      if (block.name !== "Bash" && block.name !== "PowerShell") return;
      text = block.input?.command;
      if (!/(?:^|[;&|]\s*)\s*(cat|head|sed|Get-Content)\s/i.test(text)) return;
    }
    if (/(?:^|[/\\])\.claude2?[/\\]references[/\\]ui(?:-done)?\.md(?:$|["'\s;|])/i.test(text))
      pending.set(block.id, "general");
    else if (/(?:^|[/\\"'\s])docs[/\\]herdr-ui\.md(?:$|["'\s;|])/i.test(text)) pending.set(block.id, "herdr");
  }
  return { see, pending, covers: (file) => general || (herdr && /(?:^|[/\\])herdr-app[/\\]/.test(file)) };
}

export function needsRead(event) {
  if (!screen(event.tool_input) || !event.transcript_path) return false;
  const id = event.agent_id;
  if (id && !/^[\w-]+$/.test(id)) return false;
  const file = id
    ? join(event.transcript_path.replace(/\.jsonl$/, ""), "subagents", `agent-${id}.jsonl`)
    : event.transcript_path;
  const guides = guideReads();
  let present = false;
  try {
    for (const line of fileLines(file)) {
      if (!line.trim()) continue;
      if (!present || /ui(?:-done)?\.md/i.test(line) || guides.pending.size) {
        const row = JSON.parse(line);
        present = true;
        const blocks = row.message?.content;
        if (Array.isArray(blocks)) blocks.forEach(guides.see);
        if (guides.covers(event.tool_input.file_path)) return false;
      }
    }
    return present;
  } catch {
    return false;
  }
}

if (import.meta.main) {
  try {
    if (needsRead(JSON.parse(readFileSync(0, "utf8")))) {
      console.error(
        "This is a screen, and this session hasn't read `~/.claude/references/ui.md`, which holds how screens should look. Read it, then make the edit again.",
      );
      process.exitCode = 2;
    }
  } catch {
    /* Missing input leaves the edit alone. */
  }
}
