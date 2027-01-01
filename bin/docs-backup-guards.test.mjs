import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { BACKUP, DAY, computer, history, sent, startedOver } from "./docs-backup.fixture.mjs";
import { list, local } from "./docs-backup-guards.fixture.mjs";

test("a missing branch cannot lose an old day even after Git expires its reflogs", (t) => {
  const c = computer(t);
  history(c);
  sent(c);
  const day = `activity/${DAY}.jsonl`,
    old = c.git("show", `state:${day}`);
  fs.unlinkSync(c.state(`../${day}`));
  sent(c);
  const tip = c.git("rev-parse", "state");
  c.git("update-ref", "-d", "refs/heads/state", tip);
  c.doc("new.md", "unrelated");
  const result = c.run("send");
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /start-over state/);
  assert.ok(!c.heads().includes("state"));
  assert.ok(!c.files("docs").includes("new.md"));
  local(c, "state", "reflog", "expire", "--expire=now", "--all");
  local(c, "state", "gc", "--prune=now", "--quiet");
  assert.equal(local(c, "state", "show", `refs/sent/main~1:${day}`), old);
  startedOver(c, "state");
  assert.ok(!c.files("state").includes(day));
  sent(c);
});
test("a new destination needs an explicit start-over for each missing branch", (t) => {
  const c = computer(t);
  sent(c);
  const other = path.join(c.remote, "../second.git");
  execFileSync("git", ["init", "-q", "--bare", other], { env: c.env });
  assert.equal(c.run("on", "me/second").code, 0);
  const heads = () =>
    execFileSync("git", ["--git-dir", other, "for-each-ref", "--format=%(refname:short)"], {
      encoding: "utf8",
      env: c.env,
    }).trim();
  assert.equal(c.run("send").code, 1);
  assert.equal(heads(), "");
  for (const branch of ["docs", "memory"]) {
    const r = c.run("start-over", branch);
    assert.equal(r.code, 0, r.out);
    if (branch === "docs") assert.equal(heads(), "docs");
  }
  sent(c);
  assert.match(heads(), /memory/);
});
test("restarting one branch keeps the last successful send from before confirmed refs existed", (t) => {
  const c = computer(t);
  sent(c);
  for (const branch of ["docs", "memory"]) {
    local(c, branch, "update-ref", "-d", "refs/sent/main");
    c.git("update-ref", "-d", `refs/heads/${branch}`);
  }
  startedOver(c, "docs");
  const r = c.run("send");
  assert.match(r.out, /start-over memory/);
  assert.deepEqual(c.heads(), ["docs"]);
});
function atPush(c, body) {
  fs.appendFileSync(
    path.join(c.remote, "../../gh.cjs"),
    `
    let calls = 0;
    module.exports = () => {
      if (++calls === 2) { ${body} }
      return "true";
    };`,
  );
}
test("a work word added during GitHub's reply stops every branch", (t) => {
  const c = computer(t);
  c.doc("late.md", "about quillmark");
  atPush(c, `require("node:fs").writeFileSync(${JSON.stringify(c.state("work-words"))},"quillmark\\n");`);
  const r = c.run("send");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /rules changed/);
  assert.deepEqual(c.heads(), []);
  sent(c);
  assert.doesNotMatch(c.everything(), /about quillmark/);
});
test("a listed phone file protects its copies without scanning its siblings", (t) => {
  const c = computer(t);
  c.doc("phone/sub/a.pdf", "private PDF");
  c.doc("phone/sub/b.pdf", "ordinary PDF");
  c.doc("a.pdf", "private PDF");
  c.doc("b.pdf", "ordinary PDF");
  list(c, "docs/phone/sub/a.pdf");
  sent(c);
  assert.deepEqual(c.files("docs"), ["b.pdf", "nav/plan.md"]);
  assert.doesNotMatch(c.everything(), /private PDF/);
});
test("off during the first privacy check stops the pending push and all later branches", (t) => {
  const c = computer(t);
  sent(c);
  const heads = c.git("show-ref");
  c.doc("later.md", "new doc");
  c.note("later.md", "new note");
  atPush(c, `require("node:child_process").execFileSync(process.execPath,[${JSON.stringify(BACKUP)},"off"]);`);
  const result = c.run("send");
  assert.match(result.out, /switched off/);
  assert.match(c.run("status").out, /^Off/);
  assert.equal(c.git("show-ref"), heads);
});
