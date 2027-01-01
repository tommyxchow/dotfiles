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
// Keep Git's expected diagnostic for a non-commit out of a passing test's log.
const git = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" }).trimEnd();

// A shallow checkout can lack the previous tip or even a common ancestor.
function ifPresent(args) {
  try {
    return git(args);
  } catch (error) {
    if (error.status !== 1) throw error;
  }
}

function baseFor(before) {
  const tip = before && ifPresent(["rev-parse", "-q", "--verify", "--end-of-options", `${before}^{commit}`]);
  if (tip) return tip;
  const main = git(["branch", "-r", "--list", "origin/main"]);
  return (main && ifPresent(["merge-base", "origin/main", "HEAD"])) || "HEAD";
}

test("an unavailable push base falls back to the same comparison as a local run", () => {
  const local = baseFor();
  assert.equal(baseFor("0".repeat(40)), local);
  assert.equal(baseFor("1".repeat(40)), local);
  assert.equal(baseFor(git(["rev-parse", "HEAD^{tree}"])), local);
  assert.equal(baseFor("HEAD"), git(["rev-parse", "HEAD"]));
});

const intentional = /\/\/\s*intentional wait(?:\s*:.*)?\s*$/;

// Some existing tests freeze a panel on purpose as it closes. Check additions
// against the same base as run-tests.sh, including new files before git add.
function newWaits(text, diff) {
  const found = [],
    lines = text.split("\n");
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
      if (intentional.test(lines[end - 1])) continue;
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

test("a panel that closed can stop time on purpose without hiding the next stuck reader", () => {
  const sleep = "page.cx.sleep" + " = () => new Promise(() => {});";
  const found = newWaits(`${sleep} // intentional wait: the panel closed\n${sleep}`);
  assert.equal(found.length, 1);
  assert.match(found[0], /^2:/);
  assert.deepEqual(newWaits(sleep.replace("new Promise", "\n  new Promise") + " // intentional wait"), []);
});

test("the timeout being tested can stay a number on the marked line only", () => {
  const limit = "{ timeout" + ": 300 }";
  const found = newWaits(`${limit} // intentional wait\n${limit}`);
  assert.equal(found.length, 1);
  assert.match(found[0], /^2:/);
});

// A number of its own fits the computer it was written on, and a slower one then fails the test.
test("no test says for itself how long it waits for something to come", () => {
  const files = git(["ls-files", "-co", "--exclude-standard", "*.test.mjs", "*.fixture.mjs", "herdr-app/test/*.mjs"]),
    base = baseFor(process.env.BEFORE),
    untracked = new Set(git(["ls-files", "-o", "--exclude-standard"]).split("\n")),
    changed = new Set(git(["diff", "--name-only", "--no-renames", "--end-of-options", base, "--"]).split("\n"));
  const own = [
    /\bfor \(const \w+ = (?:performance|Date)\.now\(\) \+ [\d_]+/, // A loop with an end.
    /\b(?:end|deadline) = (?:performance|Date)\.now\(\) \+ [\d_]+/,
    /AbortSignal\.timeout\([\d_]+\)/,
  ];
  const found = new Set();
  for (const file of files.split("\n").filter(Boolean)) {
    const text = readFileSync(join(root, file), "utf8");
    text.split("\n").forEach((line, i) => {
      const timeout = /\btimeout: \d[\d_]{3,}(?! ?\*)\b/.test(line) && !intentional.test(line);
      if (timeout || own.some((one) => one.test(line))) found.add(`${file}:${i + 1}: use until, patience or PATIENCE`);
    });
    if (!changed.has(file) && !untracked.has(file)) continue;
    const diff = () => git(["diff", "--no-color", "--no-renames", "-U0", "--end-of-options", base, "--", file]);
    for (const hit of newWaits(text, untracked.has(file) ? null : diff)) found.add(`${file}:${hit}`);
  }
  assert.deepEqual(
    [...found],
    [],
    "Unsafe waits in tests (herdr-app/test/patience.mjs). For a closed panel or a timeout under test, add // intentional wait on that line.",
  );
});
