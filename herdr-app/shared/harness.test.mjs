import { test } from "node:test";
import assert from "node:assert/strict";
import { linesIn } from "./activity.js";
import { HARNESSES, appsIn, harnessOf } from "./harness.js";

const { claude, opencode } = HARNESSES;
const UUID = "0a4c1f2e-1111-4222-8333-944445555666";

test("a session's own id says which harness it ran in, and one that isn't either's says nothing", () => {
  assert.deepEqual([UUID, "ses_4f1demo", "t14k", "", undefined].map(harnessOf), [claude, opencode, null, null, null]);
});

test("the log gives an entry the harness of its own session, and a name the one it last ran in", () => {
  const line = (id, by, session) => JSON.stringify({ id, by, session, at: "2026-12-21T09:00:00Z", closed: true, title: id });
  const { entries, names } = appsIn(linesIn([[line("e1", "Nav", "ses_1"), line("e2", "nav", UUID), line("e3", "nav", "t9")].join("\n")]));
  assert.deepEqual([entries.get("e1"), entries.get("e2"), entries.get("e3"), names.get("nav")], [opencode, claude, undefined, claude]);
});
