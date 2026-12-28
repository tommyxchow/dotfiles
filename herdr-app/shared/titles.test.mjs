import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { bare, changeIn, fallbackName, pullMark } from "./titles.js";

test("only agents get New session as their fallback name", () => {
  for (const name of ["OpenCode", "Claude Code", "Codex"])
    assert.equal(fallbackName({ name, agent: true }), "New session");
  assert.equal(fallbackName({ name: "pwsh", shell: true }), "pwsh");
  assert.equal(fallbackName({ name: "vim" }), "vim");
  assert.equal(fallbackName(undefined), null);
});

test("a title says what kind of change it is, and of what part, whatever stands around that", () => {
  for (const [title, icon, part, says, name] of [
    ["fix(chat): keep trying", "wrench", "chat", "Fix in chat", "Keep trying"],
    ["ABC-12 feat(api)!: add a page", "star", "API", "Feature in API", "Add a page"],
    ["test: an empty order", "flask", "", "Test", "An empty order"],
    ["ci: run less", "box", "", "CI", "Run less"],
    ["build(deps, chat): newer ones", "box", "deps, chat", "Build in deps, chat", "Newer ones"],
    ["docs(): say how", "broom", "", "Docs", "Say how"],
  ]) {
    const change = changeIn(title);
    assert.deepEqual([change.part, change.says, bare(title)], [part, says, name], title);
    assert.equal(change.icon, `mods/tc-side/${icon}.svg`);
    assert.equal(pullMark({ title, state: "draft" }), change.icon, "however it stands");
    assert.ok(existsSync(new URL(`../${change.icon}`, import.meta.url)), change.icon);
  }
});

test("a title that names no kind keeps the mark of a pull request", () => {
  for (const title of [
    "Bring back the old page",
    "Fix: with a capital",
    "wip: half of it",
    "constructor: a word",
    "",
    undefined,
  ])
    assert.equal(changeIn(title), null, `${title}`);
  assert.equal(pullMark({ title: "Bring back the old page" }), "mods/tc-side/git-pull-request.svg");
  assert.equal(
    pullMark({ title: "Bring back the old page", state: "draft" }),
    "mods/tc-side/git-pull-request-draft.svg",
  );
});
