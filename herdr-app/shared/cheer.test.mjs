import test from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { LINES, cheer, cheerAt } = await loadMod("../shared/cheer.js");
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

test("the line fits the time of day, and holds for that whole part of it", () => {
  const said = [[4, 59, "night"], [5, 0, "morning"], [11, 59, "morning"], [12, 0, "afternoon"], [16, 59, "afternoon"], [17, 0, "evening"], [21, 59, "evening"], [22, 0, "night"]];
  for (const [hour, minute, part] of said) assert.ok(LINES[part].includes(cheerAt(at(21, hour, minute))), `${hour}:${minute}`);
  assert.equal(cheerAt(at(21, 5)), cheerAt(at(21, 11, 59)));
  assert.equal(cheerAt(at(21, 23)), cheerAt(at(22, 4)), "midnight doesn't change it");
});

test("every line has its turn before one comes back, over the end of a month too", () => {
  const days = Array.from({ length: 5 }, (_, i) => cheerAt(at(29 + i, 9)));
  assert.equal(new Set(days).size, LINES.morning.length);
});

test("nothing cute is said while an agent's work has gone wrong", () => {
  host.reset({ shared: { "tc.marks": { t1: "waiting" } } });
  assert.ok(cheer(at(21, 9)));
  host.reset({ shared: { "tc.marks": { t1: "waiting", t2: "wrong" } } });
  assert.equal(cheer(at(21, 9)), "");
  host.reset();
  assert.ok(cheer(at(21, 9)), "with no sidebar to say");
});
