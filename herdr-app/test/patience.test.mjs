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

// A number of its own fits the computer it was written on, and a slower one then fails the test.
test("no test says for itself how long it waits for something to come", () => {
  const root = join(import.meta.dirname, "../.."),
    files = execFileSync(
      "git",
      ["ls-files", "-co", "--exclude-standard", "*.test.mjs", "*.fixture.mjs", "herdr-app/test/*.mjs"],
      {
        cwd: root,
        encoding: "utf8",
      },
    );
  const own = [
    /\bfor \(const \w+ = (?:performance|Date)\.now\(\) \+ [\d_]+/, // A loop with an end.
    /\b(?:end|deadline) = (?:performance|Date)\.now\(\) \+ [\d_]+/,
    /\btimeout: \d[\d_]{3,}(?! ?\*)\b/, // A program's, or a test's.
    /AbortSignal\.timeout\([\d_]+\)/,
  ];
  const found = files
    .split("\n")
    .filter(Boolean)
    .flatMap((file) =>
      readFileSync(join(root, file), "utf8")
        .split("\n")
        .flatMap((line, i) => (own.some((one) => one.test(line)) ? [`${file}:${i + 1} ${line.trim()}`] : [])),
    );
  assert.deepEqual(found, [], "use until, patience or PATIENCE of herdr-app/test/patience.mjs");
});
