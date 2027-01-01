// A test file is stopped after 180 seconds (a Node one, by the time a part gets before a push) or 600 (a shell suite, and 150
// before a push, which runs on Linux). On a slow computer one takes twice its usual time, so a file is named here, by the times
// in test-seconds, while it still passes: split it by subject, or find what takes the time.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// In the order of test-seconds' columns.
const HALF = { Windows: [90, 300], Linux: [90, 75], "a Mac": [90, 300] };

export const slow = (list) =>
  list
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      const [windows, linux, mac, file] = line.split(" ");
      return Object.entries(HALF).flatMap(([system, [node, shell]], at) => {
        const seconds = Number([windows, linux, mac][at]),
          half = file.endsWith(".sh") ? shell : node;
        return seconds > half ? [`${file} usually takes ${seconds}s on ${system}, over ${half}s`] : [];
      });
    });

test("no test file usually takes over half of what stops it", () => {
  assert.deepEqual(slow(readFileSync(new URL("test-seconds", import.meta.url), "utf8")), []);
});

test("a file over half its limit is named, with the system and the limit", () => {
  assert.deepEqual(slow("90 90 90 a.test.mjs\n300 75 300 b.test.sh\n91 0 0 c.test.mjs\n0 76 301 d.test.sh\n"), [
    "c.test.mjs usually takes 91s on Windows, over 90s",
    "d.test.sh usually takes 76s on Linux, over 75s",
    "d.test.sh usually takes 301s on a Mac, over 300s",
  ]);
});
