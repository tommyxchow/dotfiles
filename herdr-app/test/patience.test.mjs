import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { until } from "./patience.mjs";

test("a wait gives back what came, also with the test's clock and timers standing still", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setImmediate", "Date"] });
  let looks = 0;
  assert.equal(await until(() => ++looks > 150 && "it"), "it");
});

const root = join(import.meta.dirname, "../..");
const git = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trimEnd();

// Some existing tests freeze a panel on purpose as it closes. Check additions
// against the same base as run-tests.sh, including new files before git add.
function newWaits(text, diff) {
  const found = [];
  let ranges;
  for (const [pattern, help] of [
    [
      /\bsleep\s*(?:[:=]\s*(?:async\s*)?(?:\(\s*\w*\s*\)|\w+)\s*=>\s*(?:\{\s*return\s+)?|\(\s*\w*\s*\)\s*\{\s*return\s+)new\s+Promise\s*\(\s*\(\s*\)\s*=>\s*\{\s*\}\s*\)/g,
      "let the reader yield, or keep a resolver to resume it",
    ],
    [/\btimeout\s*:\s*\d[\d_]*(?=\s*[,}])/g, "use until, patience or PATIENCE"],
  ]) {
    for (const hit of text.matchAll(pattern)) {
      const start = text.slice(0, hit.index).split("\n").length,
        end = start + hit[0].split("\n").length - 1;
      if (diff) {
        ranges ??= [...diff().matchAll(/^@@ .*? \+(\d+)(?:,(\d+))? @@/gm)];
        if (
          !ranges.some(
            ([, at, count = 1]) => Number(count) > 0 && Number(at) <= end && Number(at) + Number(count) > start,
          )
        )
          continue;
      }
      found.push(`${start}: ${help}`);
    }
  }
  return found;
}

test("a new sleep must be able to finish, even if only its second line changed", () => {
  const stuck = ["sleep: () =>", "new Promise(() => {})"].join("\n"),
    source = [stuck, stuck, "{ timeout" + ":300 }"].join("\n");
  assert.equal(newWaits(source).length, 3);
  const added = newWaits(source, () => "@@ -4 +4 @@\n@@ -6,2 +5,0 @@");
  assert.equal(added.length, 1);
  assert.match(added[0], /^3:/);
  assert.deepEqual(newWaits("sleep: () => new Promise(setImmediate), timeout: PATIENCE"), []);
});

// A number of its own fits the computer it was written on, and a slower one then fails the test.
test("no test says for itself how long it waits for something to come", () => {
  const files = git(["ls-files", "-co", "--exclude-standard", "*.test.mjs", "*.fixture.mjs", "herdr-app/test/*.mjs"]),
    base =
      process.env.BEFORE ||
      (git(["branch", "-r", "--list", "origin/main"]) ? git(["merge-base", "origin/main", "HEAD"]) : "HEAD"),
    untracked = new Set(git(["ls-files", "-o", "--exclude-standard"]).split("\n")),
    changed = new Set(git(["diff", "--name-only", "--no-renames", "--end-of-options", base, "--"]).split("\n"));
  const own = [
    /\bfor \(const \w+ = (?:performance|Date)\.now\(\) \+ [\d_]+/, // A loop with an end.
    /\b(?:end|deadline) = (?:performance|Date)\.now\(\) \+ [\d_]+/,
    /\btimeout: \d[\d_]{3,}(?! ?\*)\b/, // A program's, or a test's.
    /AbortSignal\.timeout\([\d_]+\)/,
  ];
  const found = new Set();
  for (const file of files.split("\n").filter(Boolean)) {
    const text = readFileSync(join(root, file), "utf8");
    text.split("\n").forEach((line, i) => {
      if (own.some((one) => one.test(line))) found.add(`${file}:${i + 1}: use until, patience or PATIENCE`);
    });
    if (!changed.has(file) && !untracked.has(file)) continue;
    const diff = () => git(["diff", "--no-color", "--no-renames", "-U0", "--end-of-options", base, "--", file]);
    for (const hit of newWaits(text, untracked.has(file) ? null : diff)) found.add(`${file}:${hit}`);
  }
  assert.deepEqual([...found], [], "unsafe waits in tests (herdr-app/test/patience.mjs)");
});
