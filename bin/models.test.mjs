// A helper's own file and settings.json can't read the model table, so this fails when one of them names another model or
// effort than its row in .claude/references/models.md. docs/models.md says how the table is changed.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."),
  read = (file) => readFileSync(path.join(root, file), "utf8"),
  rows = read(".claude/references/models.md")
    .split("\n")
    .filter((line) => line.startsWith("| "))
    .map((line) => line.split("|").map((cell) => cell.trim()));

// The model and effort of the one row whose work names it in backticks.
function row(name) {
  const [found, ...more] = rows.filter(([, work]) => work.includes(`\`${name}\``));
  assert.ok(found && !more.length, `the table needs exactly one row that names \`${name}\``);
  return { model: found[2].toLowerCase(), effort: found[3].replaceAll("`", "") };
}

test("every helper runs on the model and effort of its row", () => {
  const helpers = globSync(".claude/agents/*.md", { cwd: root });
  assert.ok(helpers.length);
  for (const file of helpers) {
    const [, top] = read(file).split(/^---\r?$/m),
      says = (key) => top.match(new RegExp(`^${key}:\\s*(\\S+)`, "m"))?.[1];
    assert.deepEqual({ model: says("model"), effort: says("effort") }, row(says("name")), file);
  }
});

test("a helper started with no model runs on the one its row names", () => {
  const key = "CLAUDE_CODE_SUBAGENT_MODEL";
  assert.equal(JSON.parse(read(".claude/settings.json")).env[key], row(key).model);
});
