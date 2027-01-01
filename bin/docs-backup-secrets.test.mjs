import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { KEY, PROJECT, computer, sent, startedOver, stillThere } from "./docs-backup.fixture.mjs";

test("a file or folder on the left-out list is nowhere in what's sent, however it's written, and goes from what was once it's told to start over", (t) => {
  const c = computer(t, {
    docs: {
      "nav/plan.md": "one\n",
      "work/[a] note.md": "theirs\n",
      "Acme/deep/plan.md": "theirs\n",
      "Étude.md": "theirs\n",
    },
    notes: { "MEMORY.md": "x\n", "work.md": "theirs\n" },
  });
  fs.writeFileSync(
    c.state("left-out"),
    `# not mine to send\r\ndocs\\work\\[a] note.md\r\ndocs/acme/ \r\n${"docs/étude.md".normalize("NFD")}\r\nmemory/${PROJECT}/memory/work.md\r\n`,
  );
  sent(c);
  const everything = () => c.git("cat-file", "--batch-all-objects", "--batch", "--buffer");
  assert.deepEqual([c.files("docs"), c.files("memory")], [["nav/plan.md"], [`${PROJECT}/memory/MEMORY.md`]]);
  for (const word of ["theirs", "Acme", "[a] note", "tude"]) assert.equal(everything().includes(word), false, word);
  // Put on the list after it was sent, it goes from the older commits only when somebody says so.
  fs.appendFileSync(c.state("left-out"), "docs/nav/plan.md\n");
  c.doc("other.md", "x");
  sent(c);
  assert.deepEqual([c.files("docs"), stillThere(c)], [["other.md"], ["docs/nav/plan.md"]]);
  assert.equal(c.git("show", "docs~1:nav/plan.md"), "one");
  startedOver(c, "docs");
  assert.deepEqual(c.git("log", "--format=", "--name-only", "docs").split("\n"), ["other.md"]);
  fs.appendFileSync(c.state("left-out"), "docs/other.md\n");
  fs.rmSync(path.join(c.docs, "work"), { recursive: true }); // A line about a file that is gone since is no typo.
  assert.match(sent(c), /^Sent to me\/copy: 0 docs files, 1 memory notes, /);
  assert.deepEqual([c.files("docs"), stillThere(c)], [[], ["docs/other.md"]]);
});

test("losing the left-out list stops a send without forgetting earlier exclusions", (t) => {
  const c = computer(t);
  c.doc("local.md", "private");
  fs.writeFileSync(c.state("left-out"), "docs/local.md\n");
  sent(c);
  const ids = fs.readFileSync(c.state("left-out-ids.json"));
  c.doc("copy.md", "private");
  fs.unlinkSync(c.state("left-out"));
  for (const text of [null, "", "# only a comment\n"]) {
    if (text !== null) fs.writeFileSync(c.state("left-out"), text);
    assert.equal(c.run("send").code, 1);
    assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
    assert.deepEqual(fs.readFileSync(c.state("left-out-ids.json")), ids);
  }
  fs.writeFileSync(c.state("left-out"), "docs/local.md\n");
  fs.renameSync(path.join(c.docs, "local.md"), path.join(c.docs, "gone.md"));
  fs.unlinkSync(c.state("left-out-ids.json"));
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
});

test("a left-out list that can't be understood or read sends nothing", (t) => {
  const c = computer(t);
  for (const line of [
    "nav/plan.md",
    "~/docs/nav/plan.md",
    "./docs/nav/plan.md",
    "docs/",
    "docs/../x",
    "docs/nav/*",
    "docs/nav/pl?n.md",
    "docs/nav//plan.md",
    "docs/nav/./plan.md",
    "docs/x/../nav/plan.md",
    "docs\\nav\\\\plan.md",
  ]) {
    fs.writeFileSync(c.state("left-out"), `${line}\n`);
    assert.match(c.run("send").out, /left-out list has a line that isn't the name of/, line);
  }
  fs.writeFileSync(c.state("left-out"), `docs/nav/plan.md\nmemory/${PROJECT}/memory/MEMROY.md\n`);
  assert.match(
    c.run("send").out,
    /the left-out list names memory\/.+MEMROY\.md, which isn't here, so nothing was sent/,
  );
  assert.deepEqual(c.heads(), []);
  fs.rmSync(c.state("left-out"));
  fs.mkdirSync(c.state("left-out"));
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(c.heads(), []);
});

test("a file with a key in it stays here and is told of once without the key, until the key is gone or allowed", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "keys/a.md": "clean\n" } });
  sent(c);
  c.doc("keys/a.md", `one\ntoken ${KEY}\n`);
  c.doc("keys/b.md", `one\ntoken ${KEY}\n`);
  c.note("key.md", KEY);
  c.doc("nav/plan.md", "two\n");
  sent(c);
  assert.deepEqual(c.files("docs"), ["keys/a.md", "nav/plan.md"]);
  assert.deepEqual([c.git("show", "docs:keys/a.md"), c.git("show", "docs:nav/plan.md")], ["clean", "two"]);
  assert.deepEqual(c.files("memory"), [`${PROJECT}/memory/MEMORY.md`]);
  assert.equal(c.git("cat-file", "--batch-all-objects", "--batch").includes(KEY), false);
  const told = JSON.stringify(c.log());
  for (const name of ["docs/keys/a.md (GitHub token, line 2)", "docs/keys/b.md", `memory/${PROJECT}/memory/key.md`])
    assert.ok(told.includes(name), name);
  assert.equal(told.includes(KEY), false);
  const entries = c.log().length;
  sent(c);
  assert.equal(c.log().length, entries, "it's told once");
  c.doc("keys/b.md", "the key is gone\n");
  sent(c);
  assert.deepEqual(c.files("docs"), ["keys/a.md", "keys/b.md", "nav/plan.md"]);
  assert.equal(
    c.run("allow", "docs/keys/a.md").out,
    "Allowed only in this version of docs/keys/a.md: GitHub token on line 2. It goes with the next send.\n",
  );
  sent(c);
  assert.equal(c.git("show", "docs:keys/a.md"), `one\ntoken ${KEY}`);
  c.doc("keys/a.md", `${KEY}\n${KEY.replace("a1", "b2")}\n`);
  sent(c);
  assert.equal(c.log().length, entries + 1, "another key in it is found all the same");
});

test("a file that can't be read or is a link is told of once, and keeps nothing else from going or failing out loud", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "secret/x.md": "old\n" } }),
    out = path.join(path.dirname(c.docs), "elsewhere");
  sent(c);
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, "private.md"), "not a doc\n");
  fs.symlinkSync(out, path.join(c.docs, "link"), "junction");
  const other = path.join(path.dirname(path.dirname(path.dirname(c.noteFile("x")))), "another");
  fs.mkdirSync(other);
  fs.symlinkSync(out, path.join(other, "memory"), "junction");
  // Windows keeps the name `nul` for itself, so git can't read a file called that. Elsewhere it's one nobody may open.
  const bad = path.join(c.docs, process.platform === "win32" ? "nul" : "locked.md");
  fs.writeFileSync(process.platform === "win32" ? path.toNamespacedPath(c.docs) + "\\nul" : bad, "x");
  if (process.platform !== "win32") fs.chmodSync(bad, 0);
  t.after(() => {
    if (process.platform === "win32") fs.rmSync(`${path.toNamespacedPath(c.docs)}\\nul`, { force: true });
  });
  c.doc("nav/plan.md", "two\n");
  c.doc("inner/new.md", "new\n");
  execFileSync("git", ["init", "--quiet", path.join(c.docs, "inner")]);
  for (let i = 0; i < 2; i++) sent(c);
  assert.deepEqual(
    c.files("docs").filter((file) => !/^(?:nul|locked\.md)$/.test(file)),
    ["inner/new.md", "nav/plan.md", "secret/x.md"],
  );
  assert.equal(c.git("show", "docs:nav/plan.md"), "two");
  assert.deepEqual(c.files("memory"), [`${PROJECT}/memory/MEMORY.md`]);
  assert.equal(c.log().length, 2, "one for the docs and one for the notes");
  assert.match(c.log()[0].more, /docs\/link \(a link\)/);
  if (process.getuid?.() !== 0)
    assert.match(c.log()[0].more, new RegExp(`docs/${path.basename(bad)} \\(can't be read\\)`));
  fs.renameSync(c.remote, `${c.remote}.away`);
  assert.equal(c.run("send").code, 1);
  assert.equal(c.log().length, 3, "a send that fails is told of all the same");
});

test("a folder that became a file, and a file that became a folder, are sent as they are", (t) => {
  const c = computer(t, { docs: { "keys/a.md": "in a folder\n", notes: "a file\n" } });
  sent(c);
  fs.rmSync(path.join(c.docs, "keys"), { recursive: true });
  fs.rmSync(path.join(c.docs, "notes"));
  c.doc("keys", "a file\n");
  c.doc("notes/b.md", "in a folder\n");
  sent(c);
  assert.deepEqual([c.files("docs"), c.log()], [["keys", "notes/b.md"], []]);
});
