import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import {
  DAY,
  HISTORY_FILES,
  KEY,
  computer,
  history,
  historyOf,
  line,
  sent,
  startedOver,
  stillThere,
} from "./docs-backup.fixture.mjs";

test("a history larger than Git's output buffer is still checked through the last file", (t) => {
  const c = computer(t);
  sent(c);
  const inputTo = (input, ...args) =>
    execFileSync("git", ["--git-dir", c.remote, ...args], { input, env: c.env, encoding: "utf8" }).trim();
  const blob = inputTo("old note\n".padEnd(1024 * 1024, " "), "hash-object", "-w", "--stdin");
  const files = Array.from({ length: 1025 }, (_, i) => `100644 blob ${blob}\told-${i}.md\n`);
  const big = ["a", "b"].map((letter) =>
    inputTo(`old note ${letter}\n`.padEnd(26 * 1024 * 1024, " "), "hash-object", "-w", "--stdin"),
  );
  for (const id of big) files.push(`100644 blob ${id}\told-${files.length}.md\n`);
  const tree = inputTo(files.join(""), "mktree");
  const commit = (...args) =>
    c.git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit-tree", ...args);
  const old = commit(tree, "-p", "docs", "-m", "many copies");
  const tip = commit("docs^{tree}", "-p", old, "-m", "back to today");
  c.git("update-ref", "refs/heads/docs", tip);
  execFileSync("git", ["--git-dir", c.state("docs.git"), "fetch", "-q", c.remote, "docs"], { env: c.env });
  // Stop before allocating a gigabyte on the failing version. Count Git's
  // actual requested bytes, including the same blob at different paths.
  const hook = c.state("guard.cjs");
  fs.writeFileSync(
    hook,
    `
    const proc = require("node:child_process"), run = proc.execFileSync;
    proc.execFileSync = (cmd, args, opts) => {
      if (args.includes("--batch")) {
        const input = opts.input.toString().split("\\n");
        if (input.filter(id => id === "${blob}").length * 1024 ** 2 >= opts.maxBuffer || ${JSON.stringify(big)}.every(id => input.includes(id)))
          throw Object.assign(new Error("too much output"), {code:"ENOBUFS"});
      }
      return run(cmd, args, opts);
    };
    require("node:module").syncBuiltinESMExports();`,
  );
  c.env.NODE_OPTIONS = `--require "${hook.replaceAll("\\", "/")}"`;
  c.words("old note");
  c.doc("next.md", "today");
  sent(c);
  assert.equal(c.git("rev-parse", "docs~1"), tip);
  assert.equal(stillThere(c).filter((name) => name.includes("old-")).length, files.length);
});

test("a new work word never erases an older day on GitHub, which only starting over does, and only for that branch", (t) => {
  const c = computer(t);
  history(c);
  c.put("hq/notes/later.md", "quill feather\n");
  sent(c);
  c.put("hq/notes/later.md", "gone from it now\n");
  c.put(`activity/${DAY}.jsonl`, line({ id: "a", title: "quill feather" }) + line({ id: "b", title: "two" }));
  c.put("hq/board.md", "quill feather\n");
  sent(c);
  c.doc("nav/plan.md", "two\n");
  c.words("quill feather");
  const seen = c.run("preview").out;
  assert.match(seen, /^ {2}still in the older days: state\/hq\/board\.md$/m);
  assert.match(seen, /^docs: 1 files on GitHub after the next send, 1 of them new, changed or deleted$/m);
  sent(c);
  const days = () => ["state", "docs"].map((branch) => c.git("rev-list", "--count", branch)),
    old = [`state/activity/${DAY}.jsonl`, "state/hq/board.md", "state/hq/notes/later.md"],
    told = () => c.log().filter(({ by, more }) => by === "docs-backup" && /start-over state/.test(more));
  assert.deepEqual([days(), stillThere(c)], [["3", "2"], old]);
  c.doc("nav/plan.md", "three\n");
  sent(c);
  // The line that told of it is in the log, so that's one more.
  assert.deepEqual(
    [days(), stillThere(c), told().length],
    [["4", "3"], old, 1],
    "it's told once and stays in the status",
  );
  startedOver(c, "state");
  assert.deepEqual([days(), stillThere(c)], [["1", "3"], []]);
  assert.equal(/quill feather/.test(c.git("log", "-p", "state")), false);
  assert.ok(!c.files("state").includes("hq/board.md"));
  // The list going missing would let all of it out, and so would a line that matches nothing or everything.
  const heads = c.git("for-each-ref");
  c.put("hq/board.md", "x\n");
  fs.rmSync(c.state("work-words"));
  assert.match(c.run("send").out, /the list of work words is gone/);
  for (const bad of ["/(/", "/x*/"]) {
    c.words("quill feather", bad);
    assert.match(c.run("send").out, /line 2 of the list of work words isn't a pattern that works/);
  }
  assert.equal(c.git("for-each-ref"), heads);
});

test("a preview names what would go and what stays, and changes nothing on GitHub or in the Activity log", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "work.md": "theirs\n", "key.md": KEY } });
  history(c);
  fs.writeFileSync(c.state("left-out"), "docs/work.md\nstate/hq/closes-archive\n");
  const r = c.run("preview");
  assert.equal(r.code, 0, r.out);
  for (const said of [
    "docs: 1 files on GitHub after the next send, 1 of them new, changed or deleted",
    "  goes: docs/nav/plan.md",
    "  stays: docs/work.md (on the left-out list)",
    "  stays: docs/key.md (GitHub token, line 1)",
    "  goes: state/hq/board.md",
    "  stays: state/hq/closes-archive/nav.md (on the left-out list)",
  ])
    assert.ok(r.out.split("\n").includes(said), `${said} in ${r.out}`);
  assert.equal(r.out.includes(KEY), false);
  assert.deepEqual([c.heads(), c.log().filter(({ by }) => by === "docs-backup")], [[], []]);
  sent(c);
  assert.deepEqual([c.files("docs"), historyOf(c).length], [["nav/plan.md"], HISTORY_FILES.length - 1]);
});
