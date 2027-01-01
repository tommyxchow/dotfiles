import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { BACKUP, DAY, computer, history, sent, startedOver } from "./docs-backup.fixture.mjs";

const list = (c, ...lines) => fs.writeFileSync(c.state("left-out"), `${lines.join("\n")}\n`);
const local = (c, branch, ...args) =>
  execFileSync("git", ["--git-dir", c.state(`${branch}.git`), ...args], { env: c.env, encoding: "utf8" }).trim();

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

test("a listed junction into another backed-up folder asks for the real path", (t) => {
  const c = computer(t);
  c.doc("priv/a.md", "old");
  list(c, "docs/priv");
  sent(c);
  const old = path.join(c.docs, "priv"),
    real = path.join(c.docs, "new");
  fs.renameSync(old, real);
  fs.symlinkSync(real, old, "junction");
  c.doc("priv/b.md", "new private text");
  const r = c.run("send");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /real path/);
  assert.doesNotMatch(c.everything(), /new private text/);
  list(c, "docs/new");
  sent(c);
  c.doc("priv/c.md", "another private note");
  sent(c);
  assert.doesNotMatch(c.everything(), /another private note/);
  assert.doesNotMatch(c.everything(), /new private text/);
});

test("a home reached through a junction still recognizes links back into the backup", (t) => {
  const c = computer(t);
  const home = path.dirname(c.docs),
    alias = `${home}-alias`;
  fs.symlinkSync(home, alias, "junction");
  c.env.HOME = c.env.USERPROFILE = alias;
  c.doc("priv/a.md", "old");
  list(c, "docs/priv");
  sent(c);
  const old = path.join(c.docs, "priv"),
    real = path.join(c.docs, "new");
  fs.renameSync(old, real);
  fs.symlinkSync(real, old, "junction");
  c.doc("priv/b.md", "new private text");
  const r = c.run("send");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /real path/);
  assert.doesNotMatch(c.everything(), /new private text/);
});

test("a list cut off at a line end protects the omitted file through one successful send", (t) => {
  const c = computer(t);
  c.doc("a.md", "private a");
  c.doc("b.md", "private b");
  list(c, "docs/a.md", "docs/b.md");
  sent(c);
  fs.truncateSync(c.state("left-out"), 10);
  assert.equal(c.run("preview").code, 0);
  c.github("false");
  assert.equal(c.run("send").code, 1);
  c.github("true");
  const first = sent(c);
  assert.doesNotMatch(c.everything(), /private b/);
  assert.match(first, /docs\/b.md/);
  assert.match(c.run("status").out, /docs\/b.md.*next send/);
  sent(c);
  assert.equal(c.git("show", "docs:b.md"), "private b");
  assert.doesNotMatch(c.run("status").out, /docs\/b.md/);
});

test("status identifies missing paths by their original line numbers, even while off", (t) => {
  const c = computer(t);
  c.doc("private.md", "not for sending");
  list(c, "# private", "", "docs/private.md", "docs/nav");
  sent(c);
  fs.renameSync(path.join(c.docs, "private.md"), path.join(c.docs, "moved.md"));
  sent(c);
  assert.doesNotMatch(JSON.stringify(c.log()), /private\.md|moved\.md/);
  for (const mode of ["on", "off"]) {
    if (mode === "off") assert.equal(c.run("off").code, 0);
    const status = c.run("status").out;
    assert.match(status, /line 3 needs a new path/);
    assert.doesNotMatch(status, /private\.md|line 4 needs/);
  }
});

test("Finder metadata stays out even when it names private files", (t) => {
  const c = computer(t);
  c.doc("nav/.DS_Store", "private Finder metadata");
  c.note(".DS_Store", "private Finder metadata");
  c.put("hq/notes/.DS_Store", "private Finder metadata");
  sent(c);
  assert.doesNotMatch(c.everything(), /private Finder metadata|\.DS_Store/);
});

for (const damage of ["empty", "zero-filled"])
  test(`a damaged unsent blob (${damage}) recovers from the matching file`, (t) => {
    const c = computer(t);
    sent(c);
    const hook = path.join(c.remote, "hooks", "update");
    fs.mkdirSync(path.dirname(hook), { recursive: true });
    fs.writeFileSync(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    c.doc("new.md", "words of a new doc");
    assert.equal(c.run("send").code, 1);
    fs.unlinkSync(hook);
    const id = local(c, "docs", "rev-parse", "main:new.md"),
      file = c.state(`docs.git/objects/${id.slice(0, 2)}/${id.slice(2)}`);
    fs.chmodSync(file, 0o644);
    fs.writeFileSync(file, Buffer.alloc(damage === "empty" ? 0 : fs.statSync(file).size));
    sent(c);
    assert.equal(c.git("show", "docs:new.md"), "words of a new doc");
    assert.equal(c.git("rev-list", "--count", "docs"), "2");
  });

test("a damaged confirmed blob recovers from the identical local file", (t) => {
  const c = computer(t);
  sent(c);
  const id = c.git("rev-parse", "docs:nav/plan.md"),
    file = c.state(`docs.git/objects/${id.slice(0, 2)}/${id.slice(2)}`);
  fs.chmodSync(file, 0o644);
  fs.writeFileSync(file, Buffer.alloc(0));
  c.doc("next.md", "next");
  sent(c);
  assert.equal(local(c, "docs", "show", "main:nav/plan.md"), "one");
  assert.equal(c.git("show", "docs:next.md"), "next");
});

test("starting over a missing confirmed branch can intentionally publish an empty tree", (t) => {
  const c = computer(t);
  sent(c);
  c.git("update-ref", "-d", "refs/heads/docs");
  fs.unlinkSync(path.join(c.docs, "nav/plan.md"));
  startedOver(c, "docs");
  assert.deepEqual(c.files("docs"), []);
  sent(c);
});

test("an older damaged object can't be replaced by different bytes", (t) => {
  const c = computer(t);
  sent(c);
  const id = c.git("rev-parse", "docs:nav/plan.md"),
    file = c.state(`docs.git/objects/${id.slice(0, 2)}/${id.slice(2)}`);
  fs.chmodSync(file, 0o644);
  fs.writeFileSync(file, Buffer.alloc(12));
  c.doc("nav/plan.md", "different");
  c.words("new rule");
  const r = c.run("send");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, new RegExp(`docs\\.git.*${id}.*--refetch`));
  assert.equal(c.git("show", "docs:nav/plan.md"), "one");
  fs.renameSync(file, c.state("damaged-object"));
  local(c, "docs", "fetch", "--quiet", "--refetch", "--no-tags", c.remote, "refs/heads/docs");
  local(c, "docs", "fsck", "--full");
  sent(c);
  assert.equal(c.git("show", "docs~1:nav/plan.md"), "one");
  assert.equal(c.git("show", "docs:nav/plan.md"), "different");
});

test("a damaged Git tree identifies the exact object to restore", (t) => {
  const c = computer(t);
  sent(c);
  const id = c.git("rev-parse", "docs^{tree}"),
    file = c.state(`docs.git/objects/${id.slice(0, 2)}/${id.slice(2)}`);
  fs.chmodSync(file, 0o644);
  fs.writeFileSync(file, Buffer.alloc(0));
  const result = c.run("send");
  assert.equal(result.code, 1);
  assert.match(result.out, new RegExp(`docs\\.git.*${id}.*--refetch`));
});

test("missing and previously sent exclusions don't put private names in Activity", (t) => {
  const c = computer(t);
  c.doc("private.md", "only here");
  sent(c);
  list(c, "# exclusions", "docs/typo.md");
  assert.equal(c.run("send").code, 1);
  list(c, "docs/private.md");
  sent(c);
  assert.doesNotMatch(JSON.stringify(c.log()), /typo\.md|private\.md/);
});

test("a listed memory project replaced by a junction can't expose new notes", (t) => {
  const c = computer(t);
  const project = path.dirname(path.dirname(c.noteFile("file.md")));
  list(c, `memory/${path.basename(project)}/memory`);
  sent(c);
  fs.renameSync(project, `${project}-new`);
  fs.symlinkSync(`${project}-new`, project, "junction");
  c.note("new.md", "new private note");
  assert.match(c.run("send").out, /real path/);
  assert.doesNotMatch(c.everything(), /new private note/);
});

test("a listed phone folder replaced by a junction can't expose generated files", (t) => {
  const c = computer(t);
  c.doc("phone/a.pdf", "private export");
  list(c, "docs/phone");
  sent(c);
  const phone = path.join(c.docs, "phone");
  fs.renameSync(phone, `${phone}-new`);
  fs.symlinkSync(`${phone}-new`, phone, "junction");
  assert.match(c.run("send").out, /real path/);
  assert.doesNotMatch(c.everything(), /private export/);
});

test("a previously used list must still be present after a deliberate reset", (t) => {
  const c = computer(t);
  list(c, "docs/nav");
  sent(c);
  list(c, "// intentionally empty");
  sent(c);
  sent(c);
  fs.unlinkSync(c.state("left-out"));
  assert.match(c.run("send").out, /missing or empty/);
});
