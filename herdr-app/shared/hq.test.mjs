import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { called } = await loadMod("../shared/hq.js");

test("HQ is in capitals however its session is written, and another session someone named that keeps its name", () => {
  host.reset({ terminals: [{ address: "t1", name: "hq", state: "live", labels: { "tc.agent": "hq" } }, { address: "t2", name: "hq", state: "live", labels: {} }] });
  assert.deepEqual([called("hq", "t1"), called("hq"), called("HQ", "t1"), called("hq", "t2")], ["HQ", "HQ", "HQ", "hq"]);
  assert.equal(called("hq", "t9"), "HQ", "one that has closed");
  assert.deepEqual([called("hq-tools", "t2"), called(null), called(undefined)], ["hq-tools", null, undefined], "only that whole name");
});
