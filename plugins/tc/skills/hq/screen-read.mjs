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

export function readGuide(block, pending) {
  if (block.type === "tool_use") {
    const file = block.input?.file_path ?? "";
    const command = block.input?.command ?? "";
    const guide = /(?:^|[/\\])\.claude[/\\]references[/\\]ui(?:-done)?\.md(?:$|["'\s;|])/i;
    if (
      (block.name === "Read" && guide.test(file)) ||
      (/^(?:Bash|PowerShell)$/.test(block.name) &&
        /(?:^|[;&|]\s*)\s*(cat|head|sed|Get-Content)\s/i.test(command) &&
        guide.test(command))
    )
      pending.add(block.id);
  }
  return block.type === "tool_result" && pending.delete(block.tool_use_id) && !block.is_error;
}

export function needsRead(event) {
  if (!screen(event.tool_input) || !event.transcript_path) return false;
  const id = event.agent_id;
  if (id && !/^[\w-]+$/.test(id)) return false;
  const file = id
    ? join(event.transcript_path.replace(/\.jsonl$/, ""), "subagents", `agent-${id}.jsonl`)
    : event.transcript_path;
  const pending = new Set();
  let present = false;
  try {
    for (const line of fileLines(file)) {
      if (!line.trim()) continue;
      if (!present || line.includes("ui.md") || line.includes("ui-done.md") || pending.size) {
        const row = JSON.parse(line);
        present = true;
        const blocks = row.message?.content;
        if (Array.isArray(blocks) && blocks.some((block) => readGuide(block, pending))) return false;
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
