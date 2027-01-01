import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent, startedOver } from "./docs-backup.fixture.mjs";

const list = (c, ...lines) => fs.writeFileSync(c.state("left-out"), `${lines.join("\n")}\n`);

test("starting over without the memory folder fails before sending any branch", (t) => {
  const c = computer(t);
  sent(c);
  const before = c.git("show-ref");
  c.doc("nav/plan.md", "a later change");
  fs.renameSync(path.join(c.docs, "../.claude/projects"), path.join(c.docs, "../elsewhere"));
  const { code, out } = c.run("start-over", "memory");
  assert.equal(code, 1, out);
  assert.match(out, /memory folder is missing/);
  assert.doesNotMatch(out, /started over/);
  assert.equal(c.git("show-ref"), before);
});

test("a rule interrupted during scanning can be removed before the next send", (t) => {
  const c = computer(t);
  c.words("quillmark");
  sent(c);
  c.words("/(a+)+$/");
  // Simulate stopping a stuck scan without evaluating the slow pattern.
  const hook = c.state("stop.cjs");
  fs.writeFileSync(
    hook,
    `
    const match = RegExp.prototype[Symbol.matchAll];
    RegExp.prototype[Symbol.matchAll] = function(text) {
      if (this.source === "(a+)+$") process.exit(99);
      return match.call(this, text);
    };
  `,
  );
  c.env.NODE_OPTIONS = `--require "${hook.replaceAll("\\", "/")}"`;
  assert.equal(c.run("send").code, 99);
  c.words("other");
  c.doc("held.md", "quillmark");
  sent(c);
  assert.ok(!c.files("docs").includes("held.md"));
});

test("a missing source is named instead of counting it as zero notes", (t) => {
  const c = computer(t);
  fs.renameSync(path.join(c.docs, "../.claude/projects"), path.join(c.docs, "../elsewhere"));
  for (const out of [sent(c), c.run("status").out, c.run("preview").out]) {
    assert.match(out, /memory folder is missing/);
    assert.doesNotMatch(out, /0 memory notes/);
  }
  assert.ok(c.heads().includes("docs"));
  fs.renameSync(path.join(c.docs, "../elsewhere"), path.join(c.docs, "../.claude/projects"));
  sent(c);
  assert.ok(c.heads().includes("memory"));
});

test("comments are fine until the first real exclusion", (t) => {
  const c = computer(t);
  list(c, "# later");
  sent(c);
  sent(c);
  list(c, "docs/nav");
  sent(c);
  list(c, "# later");
  assert.match(c.run("send").out, /missing or empty/);
});

test("an empty or zero-filled sent ref recovers only from a verified branch", (t) => {
  const c = computer(t);
  sent(c);
  const ref = c.state("docs.git/refs/sent/main");
  for (const size of [0, 41]) {
    const previous = c.git("rev-parse", "docs");
    fs.writeFileSync(ref, Buffer.alloc(size));
    c.doc("nav/plan.md", `new ${size}`);
    sent(c);
    assert.equal(c.git("rev-parse", "docs~1"), previous);
    assert.equal(fs.readFileSync(ref, "utf8").trim(), c.git("rev-parse", "docs"));
  }
  fs.writeFileSync(ref, "");
  c.git("update-ref", "-d", "refs/heads/docs");
  assert.equal(c.run("send").code, 1);
  assert.ok(!c.heads().includes("docs"));
  assert.equal(fs.statSync(ref).size, 0);
});

test("a work word cut at a line end protects old and new files for one full successful send", (t) => {
  const c = computer(t);
  c.words("quillmark", "featherco");
  c.doc("w.md", "about featherco");
  sent(c);
  fs.truncateSync(c.state("work-words"), 10);
  c.note("new.md", "also featherco");
  assert.equal(c.run("preview").code, 0);
  c.git("update-ref", "-d", "refs/heads/docs");
  assert.equal(c.run("send").code, 1);
  startedOver(c, "docs");
  sent(c);
  assert.doesNotMatch(c.everything(), /featherco/);
  const notices = c.log().filter(({ title }) => /removed/.test(title));
  assert.equal(notices.length, 1);
  assert.doesNotMatch(JSON.stringify(notices), /featherco|w\.md|new\.md/);
  sent(c);
  assert.match(c.git("show", "docs:w.md"), /featherco/);
  assert.ok(c.files("memory").some((file) => file.endsWith("/new.md")));
});
