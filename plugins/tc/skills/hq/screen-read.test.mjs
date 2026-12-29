import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { needsRead } from "./screen-read.mjs";
import { spawnSync } from "node:child_process";

test("the Herdr guide covers only Herdr, and either account's UI guide covers all screens", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "guide-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const transcript_path = join(dir, "turn.jsonl");
  const needs = (file_path) => needsRead({ transcript_path, tool_input: { file_path } });
  const read = (name, input, is_error = false) =>
    writeFileSync(
      transcript_path,
      [
        { message: { content: "Start" } },
        { message: { content: [{ type: "tool_use", id: "guide", name, input }] } },
        { message: { content: [{ type: "tool_result", tool_use_id: "guide", is_error }] } },
      ]
        .map((row) => JSON.stringify(row))
        .join("\n"),
    );
  read("Read", { file_path: "docs/herdr-ui.md" });
  assert.equal(needs("herdr-app/mods/menu/view.js"), false);
  assert.equal(needs("src/menu.tsx"), true);
  assert.equal(needs("other-herdr-app/menu.tsx"), true);
  read("PowerShell", { command: String.raw`Get-Content .\docs\herdr-ui.md` });
  assert.equal(needs(String.raw`C:\example\herdr-app\shared\page.js`), false);
  read("Bash", { command: "cat docs/herdr-ui.md" }, true);
  assert.equal(needs("herdr-app/menu.css"), true);
  read("Read", { file_path: "~/.claude2/references/ui.md" });
  assert.equal(needs("src/menu.tsx"), false);
  read("Bash", { command: "cat ~/.claude2/references/ui-done.md" });
  assert.equal(needs("src/menu.tsx"), false);
});

test("each editor needs its own successful read, with either guide enough", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "guide-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const event = { transcript_path: join(dir, "s.jsonl"), tool_input: { file_path: "src/panel.tsx" } };
  const child = { ...event, agent_id: "a1" };
  assert.equal(needsRead(event), false);
  const save = (file, guide, failed = false) =>
    writeFileSync(
      file,
      [
        {
          type: "assistant",
          message: {
            content: [
              { type: "tool_use", name: "Read", id: "one", input: { file_path: `~/.claude/references/${guide}` } },
            ],
          },
        },
        { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "one", is_error: failed }] } },
      ]
        .map((row) => JSON.stringify(row))
        .join("\n"),
    );
  save(event.transcript_path, "other.md");
  assert.equal(
    needsRead({
      ...event,
      tool_input: { file_path: "herdr-app/mods/tc-side/inbox.js", new_string: "button.style.width = '50%'" },
    }),
    true,
  );
  assert.equal(needsRead(event), true);
  const result = spawnSync(process.execPath, [join(import.meta.dirname, "screen-read.mjs")], {
    input: JSON.stringify(event),
    encoding: "utf8",
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /ui\.md/);
  assert.equal(needsRead({ ...event, tool_input: { file_path: "src/panel.test.tsx" } }), false);
  save(event.transcript_path, "ui.md");
  assert.equal(needsRead(event), false);
  mkdirSync(join(dir, "s/subagents"), { recursive: true });
  const file = join(dir, "s/subagents/agent-a1.jsonl");
  save(file, "ui.md", true);
  assert.equal(needsRead(child), true);
  save(file, "ui-done.md");
  assert.equal(needsRead(child), false);
});
