import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, loadMod } from "../../test/fake-host.mjs";

const { Harnesses } = await loadMod("tc-docs/harness.js");
const line = (subject, session) => `${subject}\tses_1 (${session})`;

test("a closed session takes its icon from the history, and with no history it has none and git isn't asked", async () => {
  const home = mkdtempSync(join(tmpdir(), "docs-harness-")),
    doc = { key: "~/docs/nav/plan.md" },
    own = { name: "Nav", address: null };
  let asked = 0;
  const ask = async (exec) => {
    host.reset({
      home,
      exec: async (...of) => {
        asked++;
        return exec(...of);
      },
    });
    const known = new Harnesses();
    await known.learn([doc], () => own);
    return known.of(doc, own)?.name ?? null;
  };
  const saved = async () => ({ code: 0, stdout: line("nav/plan.md added by nav", "OpenCode"), stderr: "" });
  try {
    assert.deepEqual([await ask(saved), asked], [null, 0]);
    mkdirSync(join(home, ".local/state/docs-history"), { recursive: true });
    assert.equal(await ask(saved), "OpenCode");
    assert.equal(await ask(async () => ({ code: 128, stdout: "", stderr: "not a git repository" })), null);
    assert.equal(
      await ask(async () => {
        throw new Error("no git");
      }),
      null,
    );
  } finally {
    rmSync(home, { recursive: true });
  }
});
