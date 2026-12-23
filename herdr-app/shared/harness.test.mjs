import { test } from "node:test";
import assert from "node:assert/strict";
import { HARNESSES, harnessOf } from "./harness.js";

const { claude, opencode } = HARNESSES;
const UUID = "0a4c1f2e-1111-4222-8333-944445555666";

test("a session's own id says which harness it ran in, and one that isn't either's says nothing", () => {
  assert.deepEqual([UUID, "ses_4f1demo", "t14k", "", undefined].map(harnessOf), [claude, opencode, null, null, null]);
});
