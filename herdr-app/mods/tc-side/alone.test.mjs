import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { GREW_MS, aloneNow } from "./alone.mjs";

// A home with one worktree of `repo` on `branch`, whose transcript, and its helper's, grew that long ago.
function worktree(home, { repo = "shop", branch, grew, helper = null, account = ".claude" }) {
  const folder = join(home, ".herdr/worktrees", repo, branch.replaceAll("/", "-")),
    git = join(home, "git", branch),
    kept = join(home, account, "projects", folder.replace(/[^A-Za-z0-9]/g, "-")),
    write = (path, ago) => {
      writeFileSync(path, "{}\n");
      const at = new Date(Date.now() - ago);
      utimesSync(path, at, at);
    };
  for (const one of [folder, git, join(kept, "s1/subagents")]) mkdirSync(one, { recursive: true });
  writeFileSync(join(folder, ".git"), `gitdir: ${git}\n`);
  writeFileSync(join(git, "HEAD"), `ref: refs/heads/${branch}\n`);
  write(join(kept, "s0.jsonl"), GREW_MS * 9);
  write(join(kept, "s1.jsonl"), grew);
  if (helper !== null) write(join(kept, "s1/subagents/agent-1.jsonl"), helper);
}

test("a session with no terminal is at work while its transcript, or its helper's, grows", (t) => {
  const home = mkdtempSync(join(tmpdir(), "alone-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  assert.deepEqual(aloneNow(home), []); // A computer with no worktrees and no Claude Code.
  worktree(home, { branch: "sam/tidy-cart", grew: 60_000 });
  worktree(home, { branch: "sam/tidy-cart", grew: GREW_MS * 2, account: ".claude2" });
  worktree(home, { branch: "sam/checkout", grew: 60_000, account: ".claude2" });
  worktree(home, { branch: "sam/waits-on-helper", grew: GREW_MS * 2, helper: 60_000 });
  worktree(home, { branch: "sam/over", grew: GREW_MS + 60_000, helper: GREW_MS * 3 });
  assert.deepEqual(
    aloneNow(home)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ name, project }) => ({ name, project })),
    [
      { name: "checkout", project: "shop" },
      { name: "tidy-cart", project: "shop" },
      { name: "waits-on-helper", project: "shop" },
    ],
  );
  const [{ folder, grew }] = aloneNow(home).filter(({ name }) => name === "tidy-cart");
  assert.equal(folder, join(home, ".herdr/worktrees/shop/sam-tidy-cart"));
  assert.ok(Math.abs(Date.now() - 60_000 - grew) < 5000, "when it last wrote");
});
