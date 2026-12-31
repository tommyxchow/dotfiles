import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";

test("the replay counts a worker's merge with its file list, without showing session text", (t) => {
  const home = tempFolder("replay-");
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dir = join(home, ".claude2/projects/menu");
  mkdirSync(dir, { recursive: true });
  const timestamp = new Date().toISOString();
  const pr = { number: 7, changedFiles: 1, files: [{ path: "standards/menu.md" }] };
  const rows = [
    { type: "user", message: { content: [{ type: "tool_result", content: JSON.stringify(pr) }] } },
    {
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "Bash", input: { command: "gh pr merge 7" } }] },
    },
    { type: "system", subtype: "turn_duration" },
  ];
  writeFileSync(join(dir, "worker.jsonl"), rows.map((r) => JSON.stringify({ ...r, timestamp })).join("\n"));
  const result = spawnSync(process.execPath, [join(import.meta.dirname, "replay-checks.mjs")], {
    env: { ...process.env, HOME: home, USERPROFILE: home },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /menu|gh pr merge/);
  const { counts, hits } = JSON.parse(result.stdout);
  assert.equal(counts.merges, 1);
  assert.equal(counts.unknownFiles, 0);
  assert.equal(hits[414], 1);
});
