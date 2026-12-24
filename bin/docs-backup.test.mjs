// Tests for docs-backup, each in a throwaway home folder with a folder standing in for GitHub.
// Run: node --test bin/docs-backup.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dayOf } from "../herdr-app/shared/activity.js";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const at = (name) => fileURLToPath(new URL(name, import.meta.url));
const BACKUP = at("./docs-backup.mjs"),
  HISTORY = at("./docs-history.mjs");
// No sample hooks in the repos made here: they were a fifth of the files written, and Windows scans each one.
process.env.GIT_TEMPLATE_DIR = "";
const PROJECT = "C--Users-me-app";
// Made up, and put together here so that no scanner takes this file for one that holds a key.
const KEY = ["ghp", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("_");

function computer(t, { on = true, docs = { "nav/plan.md": "one\n" }, notes = { "MEMORY.md": "- a note\n" } } = {}) {
  const dir = tempFolder("docs-backup-");
  t.after(() => {
    for (const file of holders.keys()) unreadable(file, false);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const github = path.join(dir, "github"),
    remote = path.join(github, "me", "copy.git"),
    state = path.join(dir, "home", ".local", "state");
  const env = {
    ...process.env,
    HOME: path.join(dir, "home"),
    USERPROFILE: path.join(dir, "home"),
    HC_TERMINAL_ID: "",
    DOCS_BACKUP_TEST: github,
  };
  const put = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const c = {
    env,
    remote,
    docs: path.join(dir, "home", "docs"),
    state: (file) => path.join(state, "docs-backup", file),
    put: (file, text) => put(path.join(state, file), text),
    words: (...lines) => put(path.join(state, "docs-backup", "work-words"), `${lines.join("\n")}\n`),
    everything: () => c.git("cat-file", "--batch-all-objects", "--batch", "--buffer"),
    doc: (file, text) => put(path.join(dir, "home", "docs", file), text),
    note: (file, text, project = PROJECT) =>
      put(path.join(dir, "home", ".claude", "projects", project, "memory", file), text),
    noteFile: (file) => path.join(dir, "home", ".claude", "projects", PROJECT, "memory", file),
    github: (says) =>
      put(
        path.join(github, "gh.mjs"),
        `import fs from "node:fs"; fs.appendFileSync(${JSON.stringify(path.join(github, "asked"))}, process.argv.slice(2).join(" ") + "\\n"); console.log(${JSON.stringify(says)});`,
      ),
    asked: () => fs.existsSync(path.join(github, "asked")),
    run: (...args) => {
      const r = spawnSync(process.execPath, [BACKUP, ...args], { encoding: "utf8", env });
      return { code: r.status, out: r.stdout + r.stderr };
    },
    turn: () =>
      assert.equal(
        spawnSync(process.execPath, [HISTORY, "hook"], { input: JSON.stringify({ session_id: "s" }), env }).status,
        0,
      ),
    git: (...args) =>
      execFileSync("git", ["--git-dir", remote, ...args], {
        encoding: "utf8",
        env,
        stdio: ["ignore", "pipe", "pipe"],
      }).trim(),
    // With the options the header's command has, on a computer set as Git for Windows sets it.
    clone: (branch, to) => {
      const [, options] = /git clone (-c .+ -c \S+) -b docs /.exec(fs.readFileSync(BACKUP, "utf8")),
        settings = path.join(dir, "gitconfig");
      fs.writeFileSync(settings, "[core]\n\tautocrlf = true\n");
      execFileSync("git", ["clone", "--quiet", ...options.split(" "), "-b", branch, remote, to], {
        env: { ...env, GIT_CONFIG_GLOBAL: settings },
      });
    },
    heads: () => c.git("for-each-ref", "--format=%(refname:short)").split("\n").filter(Boolean),
    files: (branch) => c.git("ls-tree", "-r", "--name-only", branch).split("\n").filter(Boolean),
    log: () => {
      const folder = path.join(state, "activity");
      return fs.existsSync(folder)
        ? fs
            .readdirSync(folder)
            .filter((name) => name.endsWith(".jsonl"))
            .flatMap((name) =>
              fs
                .readFileSync(path.join(folder, name), "utf8")
                .split("\n")
                .filter(Boolean)
                .map((line) => JSON.parse(line)),
            )
        : [];
    },
  };
  for (const [file, text] of Object.entries(docs)) c.doc(file, text);
  for (const [file, text] of Object.entries(notes)) c.note(file, text);
  put(path.join(dir, "home", ".claude", "projects", PROJECT, "session.jsonl"), "a transcript\n");
  execFileSync("git", ["init", "--quiet", "--bare", "--initial-branch=docs", remote]);
  c.github("true");
  assert.equal(spawnSync(process.execPath, [HISTORY, "init"], { env }).status, 0);
  if (on)
    assert.deepEqual(c.run("on", "me/copy"), {
      code: 0,
      out: "On: this computer sends its docs, its memory notes, its activity log and HQ's notes to me/copy once a day.\n",
    });
  return c;
}
const until = async (seen, what) => {
  for (const end = Date.now() + 60_000; !seen(); await new Promise((done) => setTimeout(done, 100)))
    assert.ok(Date.now() < end, what);
};
const sent = (c) => {
  const r = c.run("send");
  assert.equal(r.code, 0, `${r.code}: ${r.out}`);
  assert.match(r.out, /^Sent to /m);
  return r.out;
};

test("a computer it wasn't switched on for sends nothing, by a turn's end or by hand", (t) => {
  const c = computer(t, { on: false });
  c.doc("nav/plan.md", "two\n");
  c.turn();
  assert.equal(c.run("send").out, "docs-backup is off on this computer, so nothing was sent.\n");
  assert.equal(fs.existsSync(c.state("")), false, "a send would have left its folder");
  assert.equal(c.asked(), false);
  assert.deepEqual(c.heads(), []);
});

test("a home folder copied from a computer it's on for sends nothing, and puts nothing in Herdr", (t) => {
  const c = computer(t),
    on = JSON.parse(fs.readFileSync(c.state("on.json"), "utf8"));
  fs.writeFileSync(c.state("on.json"), JSON.stringify({ ...on, machine: "another computer's" }));
  fs.rmSync(path.join(path.dirname(path.dirname(c.remote)), "asked"));
  for (let i = 0; i < 2; i++)
    assert.deepEqual(c.run("send"), {
      code: 1,
      out: "docs-backup: it was switched on for another computer, so nothing was sent from this one\n",
    });
  assert.equal(c.asked(), false);
  assert.deepEqual(c.heads(), []);
  assert.match(c.run("status").out, /^Off on this computer: it isn't the one it was switched on for/);
  assert.deepEqual([c.log(), fs.existsSync(c.state("trouble.json"))], [[], false]);
});

test("what a copied home folder brings along can't write over the first computer's copy", (t) => {
  const c = computer(t);
  sent(c);
  const heads = c.git("for-each-ref"),
    refused = /holds is another computer's, so nothing was sent/;
  // The folder came along and knows every commit on GitHub, so only what it was made on tells the two apart.
  for (const part of ["docs.git", "memory.git"])
    fs.writeFileSync(path.join(c.state(part), "made-on"), "another computer's");
  c.doc("nav/plan.md", "work's\n");
  assert.match(c.run("send").out, refused);
  assert.equal(c.run("off").code, 0);
  assert.match(c.run("on", "me/copy").out, refused);
  assert.equal(fs.existsSync(c.state("on.json")), false);
  // One that says nothing is from before folders did, and is this computer's only while it's switched on here.
  fs.rmSync(path.join(c.state("docs.git"), "made-on"));
  fs.rmSync(path.join(c.state("memory.git"), "made-on"));
  assert.match(c.run("on", "me/copy").out, refused);
  // Started fresh, it's refused by what is on GitHub, even in a branch this computer has nothing for.
  fs.rmSync(c.state(""), { recursive: true });
  assert.match(c.run("on", "me/copy").out, /the docs branch on GitHub isn't from this computer/);
  c.git("update-ref", "-d", "refs/heads/docs");
  assert.match(c.run("on", "me/copy").out, /the memory branch on GitHub isn't from this computer/);
  assert.equal(fs.existsSync(c.state("on.json")), false);
  assert.equal(
    c.git("for-each-ref"),
    heads
      .split("\n")
      .filter((line) => !line.endsWith("/docs"))
      .join("\n"),
  );
});

test("one branch from another computer stops all of them, before any is sent", (t) => {
  const c = computer(t);
  c.put("hq/board.md", "mine\n");
  const tree = execFileSync("git", ["--git-dir", c.remote, "mktree"], { input: "", encoding: "utf8" }).trim();
  c.git(
    "update-ref",
    "refs/heads/state",
    c.git("-c", "user.name=x", "-c", "user.email=x@localhost", "commit-tree", "-m", "x", tree),
  );
  assert.match(c.run("send").out, /the state branch on GitHub isn't from this computer/);
  assert.deepEqual(c.heads(), ["state"]);
});

test("a repo that isn't private gets nothing, when it's switched on and later", (t) => {
  const c = computer(t, { on: false });
  for (const says of ["false", "", "null"]) {
    c.github(says);
    assert.match(c.run("on", "me/copy").out, /^docs-backup: GitHub doesn't say me\/copy is private/);
    assert.equal(fs.existsSync(c.state("on.json")), false);
  }
  c.github("true");
  assert.equal(c.run("on", "me/copy").code, 0);
  c.github("false");
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(c.heads(), []);
});

test("every doc and note comes back from a clone as the header says, and nothing else from Claude Code's folder", (t) => {
  const picture = Buffer.from([137, 80, 0, 13, 10, 255]);
  const c = computer(t, {
    docs: {
      "nav/plan.md": "one\r\ntwo\r\n",
      "nav/unix.md": "one\ntwo\n",
      "nav/shot.png": picture,
      "é x.md": "y",
      "nav/clip.mp4": "video",
      "phone/copy.pdf": "p",
      ".gitignore": "*.md\n",
      ".gitattributes": "* text eol=crlf\n",
      "node_modules/x.js": "x",
    },
  });
  const before = fs.statSync(c.noteFile("MEMORY.md"));
  assert.equal(
    sent(c),
    "Sent to me/copy: 8 docs files, 1 memory notes, and 0 files of the activity log and HQ's notes.\n",
  );
  const clone = (branch) => {
    const to = path.join(path.dirname(c.remote), branch);
    c.clone(branch, to);
    return (file) => fs.readFileSync(path.join(to, file));
  };
  const docs = clone("docs"),
    memory = clone("memory");
  assert.equal(c.git("show", "docs:nav/unix.md"), "one\ntwo");
  assert.deepEqual(docs("nav/shot.png"), picture);
  assert.equal(docs("é x.md").toString(), "y");
  assert.equal(memory(`${PROJECT}/memory/MEMORY.md`).toString(), "- a note\n");
  assert.deepEqual(c.files("memory"), [`${PROJECT}/memory/MEMORY.md`]);
  assert.deepEqual(
    [fs.statSync(c.noteFile("MEMORY.md")).ino, fs.lstatSync(path.dirname(c.noteFile("x"))).isSymbolicLink()],
    [before.ino, false],
  );
  // The .gitattributes among these docs changes line ends in any clone, so the stored bytes are what counts for them.
  assert.equal(
    execFileSync("git", ["--git-dir", c.remote, "cat-file", "blob", "docs:nav/plan.md"]).toString(),
    "one\r\ntwo\r\n",
  );
});

test("a clone made as the header says keeps every line end, with Git for Windows' own setting on", (t) => {
  const c = computer(t, { docs: { "a.md": "one\ntwo\n", "b.md": "one\r\ntwo\r\n" } }),
    to = path.join(path.dirname(c.remote), "back");
  sent(c);
  c.clone("docs", to);
  assert.deepEqual(
    ["a.md", "b.md"].map((file) => fs.readFileSync(path.join(to, file), "utf8")),
    ["one\ntwo\n", "one\r\ntwo\r\n"],
  );
});

test("each send adds one commit that names no file, and a deleted note stays in the older one", (t) => {
  const c = computer(t, { notes: { "MEMORY.md": "- a note\n", "old.md": "old\n" } });
  sent(c);
  c.doc("nav/plan.md", "two\n");
  fs.rmSync(c.noteFile("old.md"));
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "two");
  assert.equal(c.git("show", "docs~1:nav/plan.md"), "one");
  assert.deepEqual(c.files("memory"), [`${PROJECT}/memory/MEMORY.md`]);
  assert.equal(c.git("show", `memory~1:${PROJECT}/memory/old.md`), "old");
  assert.equal(
    sent(c),
    "Sent to me/copy: 1 docs files, 1 memory notes, and 0 files of the activity log and HQ's notes.\n",
  );
  assert.deepEqual(c.git("log", "--format=%an %B", "docs").split(/\n+/), [
    "docs-backup 1 file changed",
    "docs-backup 1 file changed",
  ]);
});

test("a file or folder on the left-out list is nowhere in what's sent, however it's written, and goes from what was", (t) => {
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
  // Put on the list after it was sent, it goes from the older commits too.
  fs.appendFileSync(c.state("left-out"), "docs/nav/plan.md\n");
  c.doc("other.md", "x");
  sent(c);
  assert.deepEqual(c.git("log", "--format=", "--name-only", "docs").split("\n"), ["other.md"]);
  fs.appendFileSync(c.state("left-out"), "docs/other.md\n");
  fs.rmSync(path.join(c.docs, "work"), { recursive: true }); // A line about a file that is gone since is no typo.
  assert.equal(
    sent(c),
    "Sent to me/copy: 0 docs files, 1 memory notes, and 0 files of the activity log and HQ's notes.\n",
  );
  assert.equal(c.git("log", "--format=", "--name-only", "docs"), "");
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
    "Allowed in docs/keys/a.md, and anywhere else: GitHub token on line 2. It goes with the next send.\n",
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

test("starting over keeps the version GitHub had of a file that holds a key now", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "keys/a.md": "clean\n", "work.md": "theirs\n" } });
  sent(c);
  c.doc("keys/a.md", `${KEY}\n`);
  fs.writeFileSync(c.state("left-out"), "docs/work.md\n");
  sent(c);
  assert.deepEqual(
    [c.git("show", "docs:keys/a.md"), c.files("docs"), c.git("rev-list", "--count", "docs")],
    ["clean", ["keys/a.md", "nav/plan.md"], "1"],
  );
});

test("a failed send is told once, and says when one goes through again", (t) => {
  const c = computer(t),
    away = `${c.remote}.away`;
  fs.renameSync(c.remote, away);
  for (let i = 0; i < 2; i++) assert.equal(c.run("send").code, 1);
  assert.deepEqual(
    c.log().map((line) => line.title),
    ["The daily copy of your docs didn't reach GitHub"],
  );
  assert.match(c.run("status").out, / Failing since /);
  fs.renameSync(away, c.remote);
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "one");
  assert.deepEqual(
    [c.log().length, new Set(c.log().map((line) => line.id)).size, c.log().at(-1).title],
    [2, 1, "The daily copy of your docs reached GitHub again"],
  );
});

test("a send that was killed at any point is made up for by the next, but another computer's branch is left alone", (t) => {
  const c = computer(t);
  sent(c);
  // Killed in the middle of a git command, or after a commit and before its push.
  for (const name of ["index.lock", "HEAD.lock", "packed-refs.lock", "refs/heads/main.lock"])
    fs.writeFileSync(path.join(c.state("docs.git"), name), "");
  c.doc("nav/plan.md", "two\n");
  sent(c);
  c.git("update-ref", "refs/heads/docs", "docs~1");
  c.doc("nav/plan.md", "three\n");
  sent(c);
  assert.deepEqual([c.git("show", "docs:nav/plan.md"), c.git("rev-list", "--count", "docs")], ["three", "3"]);
  const theirs = c.git(
    "-c",
    "user.name=x",
    "-c",
    "user.email=x@localhost",
    "commit-tree",
    "-m",
    "another computer's",
    "docs^{tree}",
  );
  c.git("update-ref", "refs/heads/docs", theirs);
  assert.match(c.run("send").out, /isn't from this computer/);
  assert.equal(c.git("rev-parse", "docs"), theirs);
});

test("a ~/docs that is gone is a failure, and empties nothing on GitHub", (t) => {
  const c = computer(t);
  sent(c);
  fs.rmSync(c.docs, { recursive: true });
  assert.match(c.run("send").out, /there is no ~\/docs to send/);
  fs.writeFileSync(c.docs, "a file, so listing it fails");
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
});

test("a turn's end sends in the background once a day, and again two hours after a failure", async (t) => {
  const c = computer(t);
  c.turn();
  await until(() => fs.existsSync(c.state("last.json")) && !fs.existsSync(c.state("lock")), "the first turn sends");
  assert.deepEqual(c.heads(), ["docs", "memory"]);
  const last = fs.readFileSync(c.state("last.json"), "utf8"),
    ago = (hours) => {
      const then = new Date(Date.now() - hours * 3_600_000);
      fs.utimesSync(c.state("tried"), then, then);
      return fs.statSync(c.state("tried")).mtimeMs;
    };
  const tried = ago(23);
  c.turn();
  assert.equal(fs.statSync(c.state("tried")).mtimeMs, tried, "not within a day");
  fs.writeFileSync(
    c.state("trouble.json"),
    JSON.stringify({ since: new Date().toISOString(), why: "offline", id: "x" }),
  );
  c.turn();
  await until(
    () =>
      fs.readFileSync(c.state("last.json"), "utf8") !== last &&
      !fs.existsSync(c.state("trouble.json")) &&
      !fs.existsSync(c.state("lock")),
    "it tries again after a failure",
  );
});

test("switched off it sends nothing more, and what was sent stays", (t) => {
  const c = computer(t);
  sent(c);
  const heads = c.git("for-each-ref");
  assert.equal(c.run("off").code, 0);
  c.doc("nav/plan.md", "two\n");
  c.turn();
  assert.match(c.run("send").out, /is off/);
  assert.equal(c.git("for-each-ref"), heads);
  assert.equal(c.run("on", "me/copy").code, 0);
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "two");
});

test("status names what stays off GitHub, and a wrong command says how it's used", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "work.md": "theirs\n" } });
  fs.writeFileSync(c.state("left-out"), "docs/work.md\n");
  c.doc("big.zip", "");
  fs.truncateSync(path.join(c.docs, "big.zip"), 51 * 1024 * 1024);
  sent(c);
  assert.match(
    c.run("status").out,
    /^On: sends to me\/copy once a day\. Last saved .+: 1 docs files, 1 memory notes, and 1 files of the activity log and HQ's notes\. 3 stay off GitHub:\n {2}docs\/work\.md\n {2}docs\/big\.zip \(over 50 MB\)\n {2}state\/activity\/[\d-]+\.jsonl \(1 of its 1 lines\)\n$/,
  );
  assert.match(c.log()[0].more, /docs\/big\.zip \(over 50 MB\)/);
  for (const args of [[], ["on"], ["on", "https://github.com/me/copy"], ["send", "x"], ["allow"]])
    assert.equal(c.run(...args).code, 64);
});

// What HQ and the activity log keep, with the kinds of file beside them that stay here.
// The days are recent ones, since the log lets go of old ones.
const [DAY, NEXT_DAY, LAST_DAY] = [3, 2, 1].map((ago) => dayOf(Date.now() - ago * 24 * 60 * 60_000));
const line = (one) => `\n${JSON.stringify(one)}\n`;
function history(c) {
  c.put(`activity/${DAY}.jsonl`, line({ id: "a", title: "one", report: "a.md" }) + line({ id: "b", title: "two" }));
  c.put("activity/reports/a.md", "the whole of one\n");
  c.put("hq/board.md", "# Board\n");
  c.put("hq/notes/deep/plan.txt", "a note\n");
  c.put("hq/closes/seen/nav.md", "a close\n");
  c.put("hq/closes-archive/nav.md", "an old close\n");
  c.put("retro/trend.md", "- a day\n");
  for (const file of [
    "hq/board-before-trim.md",
    "hq/notes/board-before-trim.md",
    "hq/notes/memory-backup-1/x.md",
    "hq/watch.json",
    "hq/keep-awake.log",
    "hq/closes/x.lock",
    "retro/overkill.jsonl",
    "gh/hosts.yml",
  ])
    c.put(file, "stays\n");
}
const HISTORY_FILES = [
  `activity/${DAY}.jsonl`,
  "activity/reports/a.md",
  "hq/board.md",
  "hq/closes-archive/nav.md",
  "hq/closes/seen/nav.md",
  "hq/notes/deep/plan.txt",
  "retro/trend.md",
];

// But for today's log, which only the backup itself writes in here.
const historyOf = (c) => c.files("state").filter((file) => file !== `activity/${dayOf(Date.now())}.jsonl`);

test("the activity log, HQ's notes and the retro's trend come back whole, and nothing else of ~/.local/state goes", (t) => {
  const c = computer(t);
  history(c);
  sent(c);
  assert.deepEqual(historyOf(c), HISTORY_FILES);
  const home = path.join(path.dirname(c.remote), "new"),
    back = path.join(home, ".local", "state");
  c.clone("state", back);
  for (const file of HISTORY_FILES)
    assert.deepEqual(fs.readFileSync(path.join(back, file)), fs.readFileSync(c.state(`../${file}`)), file);
  const read = spawnSync(process.execPath, [at("./activity.mjs"), "--json", DAY], {
    encoding: "utf8",
    env: { ...process.env, HOME: home, USERPROFILE: home, HC_TERMINAL_ID: "" },
  });
  assert.equal(read.status, 0, read.stderr);
  // Only what changed goes up next.
  c.put("hq/board.md", "# Board\n- new\n");
  sent(c);
  assert.deepEqual(c.git("log", "-1", "--format=", "--name-only", "state").split("\n"), ["hq/board.md"]);
});

test("an entry about work stays here with its later lines and its report, however it's written, and its day still goes", (t) => {
  const c = computer(t);
  history(c);
  c.words("# a comment", "Quill Feather", "/^SCROLL \\d+/");
  const day = [
    { id: "a", title: "fine", report: "a.md" },
    { id: "b", title: "about QUILL  feather", report: "b.md" },
    { id: "c", more: "first\nquill feather starts a line" },
    { id: "d", more: "first\nSCROLL 12 from there" },
    { id: "e", more: JSON.stringify({ nested: "x\nquill feather" }) },
    { id: "f", more: "Quillfeathers and a SCROLL 12 inside a line are other words" },
    { id: "g", more: "ticket QF" + "X-1234 is one" },
    { id: "h", more: "a login at someone@quill" + "feather-corp.com" },
  ];
  const text = `${day.map(line).join("")}{"id":"cut","title":"cut o`;
  c.put(`activity/${DAY}.jsonl`, text);
  c.put(
    `activity/${NEXT_DAY}.jsonl`,
    line({ id: "b", more: "its later line says no such word" }) + line({ id: "z", title: "fine too" }),
  );
  c.put("activity/reports/b.md", "nothing of note\n");
  c.put("hq/notes/quill feather.md", "only its name says it\n");
  c.put("hq/notes/brief.md", "one\nwith quill\nfeather over two lines\n");
  c.put("hq/notes/shot.png", "a picture");
  c.put("hq/notes/wide.txt", Buffer.from("quill feather", "utf16le"));
  c.doc("nav/theirs.md", "for Quill Feather\n");
  sent(c);
  const ids = (file) =>
    [...c.git("show", `state:activity/${file}.jsonl`).matchAll(/"id":"(\w+)"/g)].map(([, id]) => id);
  assert.deepEqual([ids(DAY), ids(NEXT_DAY)], [["a", "f"], ["z"]]);
  assert.deepEqual(historyOf(c), [`activity/${DAY}.jsonl`, `activity/${NEXT_DAY}.jsonl`, ...HISTORY_FILES.slice(1)]);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  assert.equal(fs.readFileSync(c.state(`../activity/${DAY}.jsonl`), "utf8"), text, "the log itself is only read");
  assert.equal(/quill\s+feather|someone@|its later line/i.test(c.everything()), false);
  const status = c.run("status").out;
  for (const name of [
    `state/activity/${DAY}.jsonl (7 of its 9 lines: about work, email, ticket id)`,
    `state/activity/${NEXT_DAY}.jsonl (1 of its 2 lines)`,
    "state/activity/reports/b.md (the report of a line that stays here)",
    "state/hq/notes/brief.md (about work, line 2)",
    "state/hq/notes/shot.png (a picture, which can't be checked)",
    "state/hq/notes/wide.txt (not a text, so it can't be checked)",
  ])
    assert.ok(status.includes(name), `${name} in ${status}`);
  const told = fs
    .readFileSync(c.state(`../activity/${dayOf(Date.now())}.jsonl`), "utf8")
    .trim()
    .split("\n");
  assert.equal(told.length, 1, "what stays here as it should is only in the status");
  assert.match(JSON.parse(told[0]).more, /^docs\/nav\/theirs\.md \(about work, line 1\)/);
  assert.match(
    c.run("allow", "docs/nav/theirs.md").out,
    /still stays here: about work on line 1\. A word on your list of work words can't be allowed/,
  );
});

test("a key in the log keeps its line here and is told of without it, once", (t) => {
  const c = computer(t);
  history(c);
  c.put(`activity/${DAY}.jsonl`, line({ id: "a", more: `token ${KEY}` }) + line({ id: "b", title: "two" }));
  for (let i = 0; i < 2; i++) sent(c);
  assert.equal(c.everything().includes(KEY), false);
  assert.match(c.git("show", `state:activity/${DAY}.jsonl`), /"two"/);
  const told = c.log().filter(({ by }) => by === "docs-backup");
  assert.equal(told.length, 1);
  assert.match(told[0].more, /^state\/activity\/[\d-]+\.jsonl \(1 of its 2 lines: GitHub token\)/);
  assert.equal(c.run("allow", `state/activity/${DAY}.jsonl`).code, 0);
  sent(c);
  assert.ok(c.git("show", `state:activity/${DAY}.jsonl`).includes(KEY));
});

test("a file held back by name stays here after it's filed away under another", (t) => {
  const c = computer(t);
  history(c);
  c.put("hq/closes/seen/theirs.md", "a note from there\n");
  c.put("hq/closes/seen/empty.md", "");
  fs.writeFileSync(c.state("left-out"), "state/hq/closes/seen/theirs.md\nstate/hq/closes/seen/empty.md\n");
  sent(c);
  fs.renameSync(c.state("../hq/closes/seen/theirs.md"), c.state("../hq/closes-archive/theirs-2026_seen.md"));
  c.put("hq/closes/other.md", "");
  sent(c);
  assert.equal(c.everything().includes("a note from there"), false);
  assert.deepEqual(
    c.files("state").filter((file) => /theirs|other/.test(file)),
    ["hq/closes/other.md"],
  );
});

test("a new work word takes what was sent before out of GitHub's history, and leaves the other branches' alone", (t) => {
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
  assert.match(seen, /^state: .+, and its older days go$/m);
  assert.match(seen, /^docs: 1 files on GitHub after the next send, 1 of them new, changed or deleted$/m);
  sent(c);
  assert.deepEqual([c.git("rev-list", "--count", "state"), c.git("rev-list", "--count", "docs")], ["1", "2"]);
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

const day = (...entries) => entries.map(line).join("");
const lastOf = (c, file) => c.git("show", `state:${file}`);

test("an entry and its report stay together, whichever of the two is about work and whenever it's found out", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather");
  c.put(
    `activity/${DAY}.jsonl`,
    day(
      { id: "a", title: "calm words", report: "a.md" },
      { id: "b", title: "later", report: "b.md" },
      { id: "z", title: "fine" },
    ),
  );
  c.put("activity/reports/a.md", "it was for quill feather\n");
  c.put("activity/reports/b.md", "b's whole story\n");
  sent(c);
  assert.equal(c.everything().includes("calm words"), false, "its report is about work");
  assert.ok(c.files("state").includes("activity/reports/b.md"));
  // A later line says what b was about, so all of it goes from GitHub, the older days too.
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "b", more: "for quill feather" }));
  sent(c);
  const log = c.git("log", "-p", "state");
  for (const gone of ["b's whole story", '"later"']) assert.equal(log.includes(gone), false, gone);
  assert.match(c.run("status").out, /state\/activity\/reports\/b\.md \(the report of a line that stays here\)/);
  // The day that said so is let go after a while, or can't be read, and b still stays.
  fs.rmSync(c.state(`../activity/${NEXT_DAY}.jsonl`));
  c.put(`activity/${LAST_DAY}.jsonl`, day({ id: "b", title: "carried on" }, { id: "y", title: "fine too" }));
  sent(c);
  assert.equal(/carried on|b's whole story/.test(c.git("log", "-p", "state")), false);
  assert.match(lastOf(c, `activity/${LAST_DAY}.jsonl`), /fine too/);
  // A day that grew is looked through again.
  fs.appendFileSync(c.state(`../activity/${LAST_DAY}.jsonl`), day({ id: "x", title: "more for quill feather" }));
  sent(c);
  assert.equal(c.git("log", "-p", "state").includes("more for quill"), false);
  // A word taken off the list lets it all go.
  c.words("another word");
  sent(c);
  assert.match(lastOf(c, `activity/${LAST_DAY}.jsonl`), /carried on/);
});

test("a work word is found however a name is written, and in a list or a file PowerShell wrote", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather", "Quillmark", "caf\u00e9zebra", '/says "zebra"/');
  const ways = [
    "quill-feather-login",
    "quill_feather",
    "theQuillFeatherApp",
    "quill%20feather",
    "x%2Fquillmark",
    "\u001b[31mquillmark\u001b[0m",
    "QUILLMARK",
    "com.quill.feather.app",
    "q=quill+feather",
    "quill/feather",
    "**Quill** Feather",
    "quill&nbsp;feather",
    "quill\u200bfeather",
    "'quill' 'feather'",
    "quillfeather2",
    "cafe\u0301zebra",
    'he says \\"zebra\\" now',
  ];
  for (const [i, way] of ways.entries()) c.put(`hq/notes/n${i}.md`, `a ${way} b\n`);
  c.put("hq/notes/quill-feather.md", "fine\n");
  c.put("hq/notes/fine.md", "quillmarks and a quill, feathers\n");
  c.put(
    `activity/${DAY}.jsonl`,
    day(...ways.map((way, i) => ({ id: `n${i}`, title: way })), { id: "z", title: "fine" }),
  );
  c.doc("nav/wide.md", Buffer.from("for quill feather", "utf16le"));
  sent(c);
  assert.deepEqual(
    c.files("state").filter((file) => /notes/.test(file)),
    ["hq/notes/deep/plan.txt", "hq/notes/fine.md"],
  );
  assert.deepEqual(
    [...lastOf(c, `activity/${DAY}.jsonl`).matchAll(/"id":"(\w+)"/g)].map(([, id]) => id),
    ["z"],
  );
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  fs.writeFileSync(c.state("work-words"), Buffer.from("quill feather\r\n", "utf16le"));
  assert.match(c.run("send").out, /the list of work words isn't plain text, so nothing was sent/);
});

test("allow lets go only of what it names, a secret before anything else", (t) => {
  const c = computer(t);
  history(c);
  const ticket = "QF" + "X-1234";
  c.put("hq/notes/both.md", `token ${KEY}\nticket ${ticket}\n`);
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: ticket }, { id: "b", title: KEY }));
  sent(c);
  assert.match(c.run("status").out, /\(2 of its 2 lines: GitHub token, ticket id\)/);
  assert.match(
    c.run("allow", `state/activity/${DAY}.jsonl`).out,
    /GitHub token on line 4[^]+still stays here: ticket id on line 2/,
  );
  sent(c);
  assert.equal(c.everything().includes(ticket), false);
  assert.ok(c.everything().includes(KEY));
  assert.match(c.run("allow", "state/hq/notes/both.md").out, /ticket id on line 2\. It goes with the next send\./);
  sent(c);
  assert.match(lastOf(c, "hq/notes/both.md"), new RegExp(ticket));
});

test("a file left out goes from GitHub with every copy of it, whatever it was called there, and so does what names it in the log", (t) => {
  const c = computer(t);
  history(c);
  c.put("hq/closes/seen/theirs.md", "a note from there\n");
  c.put("hq/notes/twin.md", "a note from there\n");
  c.put(
    `activity/${DAY}.jsonl`,
    day(
      { id: "a", title: "read this", links: ["C:\\\\Users\\\\me\\\\docs\\\\client\\\\plan.md"] },
      { id: "z", title: "fine" },
    ),
  );
  c.doc("client/plan.md", "x\n");
  c.put(
    `activity/${NEXT_DAY}.jsonl`,
    day(
      { id: "a", more: "a's later line" },
      { id: "r", title: "calm words", report: "r.md" },
      { id: "s", title: "its twin", report: "r.md" },
    ),
  );
  c.put("activity/reports/r.md", "see file:///C:/me/docs/client%2Fplan.md\n");
  sent(c);
  fs.renameSync(c.state("../hq/closes/seen/theirs.md"), c.state("../hq/closes-archive/theirs-2026.md"));
  fs.writeFileSync(c.state("left-out"), "state/hq/closes-archive/theirs-2026.md\ndocs/client\n");
  sent(c);
  const work = /a note from there|read this|later line|calm words|its twin|client%2F/;
  assert.equal(work.test(c.git("log", "-p", "state")), false);
  // The day that named it is let go of, and its entry stays all the same.
  fs.rmSync(c.state(`../activity/${DAY}.jsonl`));
  sent(c);
  assert.equal(work.test(c.git("log", "-p", "state")), false);
  assert.match(c.run("status").out, /state\/hq\/notes\/twin\.md \(a copy of one on the left-out list\)/);
  // What stayed before is only known from these once a file moved or a day is gone, so a broken one stops the send.
  for (const name of ["left-out-ids.json", "held.json"]) {
    const was = fs.readFileSync(c.state(name));
    fs.writeFileSync(c.state(name), '["abc');
    assert.ok(c.run("send").out.includes(`${name} can't be read, so nothing was sent`), name);
    fs.writeFileSync(c.state(name), was);
  }
  // Off the list, all of it goes again. What was only on it for a preview was never kept.
  fs.writeFileSync(c.state("left-out"), "state/hq/board.md\n");
  assert.equal(c.run("preview").code, 0);
  fs.writeFileSync(c.state("left-out"), "");
  sent(c);
  assert.ok(
    ["hq/board.md", "hq/notes/twin.md", "activity/reports/r.md"].every((file) => c.files("state").includes(file)),
  );
  assert.match(lastOf(c, `activity/${NEXT_DAY}.jsonl`), /later line[^]+calm words/);
});

test("what the backup itself says in the log stays here", (t) => {
  const c = computer(t);
  history(c);
  c.doc("nav/key.md", KEY);
  for (let i = 0; i < 2; i++) sent(c);
  assert.equal(c.log().filter(({ by }) => by === "docs-backup").length, 1);
  assert.equal(c.everything().includes("nav/key.md"), false);
  // A session can have the same name.
  c.put("activity/reports/own.md", "what it built\n");
  c.put(
    `activity/${NEXT_DAY}.jsonl`,
    day({ id: "s", kind: "shipped", title: "a backup", by: "docs-backup", report: "own.md" }),
  );
  sent(c);
  assert.match(lastOf(c, `activity/${NEXT_DAY}.jsonl`), /a backup/);
  assert.ok(c.files("state").includes("activity/reports/own.md"));
});

// On Windows another program holds the file for itself, since an administrator, as GitHub's runner is, reads one whose rights
// say no.
const holders = new Map();
// GitHub's runner still reads it, and what the holder said there is in the failure. Linux and a PC run these in full.
const ON_RUNNER =
  process.platform === "win32" && process.env.CI ? "GitHub's Windows runner reads a file that's held" : false;
function unreadable(file, yes = true) {
  if (process.platform !== "win32") return fs.chmodSync(file, yes ? 0 : 0o644);
  if (yes) {
    const said = path.join(tempFolder("held-"), "said"),
      out = fs.openSync(said, "w");
    holders.set(file, {
      said,
      child: spawn(
        "powershell.exe",
        [
          "-NoProfile",
          "-Command",
          "for (;;) { try { $held = [IO.File]::Open($env:HELD, 'Open', 'Read', 'None'); break } catch { $_.Exception.Message; [Threading.Thread]::Sleep(200) } }; 'held'; [Threading.Thread]::Sleep(300000)",
        ],
        { env: { ...process.env, HELD: file }, stdio: ["ignore", out, out], windowsHide: true },
      ),
    });
    fs.closeSync(out);
  } else holders.get(file).child.kill();
  const reads = () => {
    try {
      fs.readFileSync(file);
      return true;
    } catch {
      return false;
    }
  };
  for (const end = Date.now() + 30_000; reads() === yes;) {
    assert.ok(
      Date.now() < end,
      `${file} should ${yes ? "not " : ""}be readable by now: ${fs.readFileSync(holders.get(file).said, "utf8").slice(-600)}`,
    );
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
  if (!yes) holders.delete(file);
}

test(
  "what an unreadable day or report would say is waited for, and the days before stay as they were",
  { skip: process.getuid?.() === 0 && "root reads everything", todo: ON_RUNNER },
  (t) => {
    const c = computer(t);
    history(c);
    c.words("quill feather");
    c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "for quill feather" }, { id: "p", title: "old p" }));
    c.put(
      `activity/${NEXT_DAY}.jsonl`,
      day({ id: "a", more: "a's later line" }, { id: "q", title: "q here", report: "q.md" }),
    );
    c.put("activity/reports/q.md", "for quill feather\n");
    const first = c.state(`../activity/${DAY}.jsonl`),
      report = c.state("../activity/reports/q.md");
    c.put("activity/reports/alone.md", "a report no line has yet\n");
    unreadable(first);
    unreadable(report);
    sent(c);
    assert.equal(/later line|q here|no line has/.test(c.everything()), false, "the first day may say why a stays");
    unreadable(first, false);
    sent(c);
    assert.equal(/later line|q here/.test(c.everything()), false, "q waits for its report");
    assert.match(lastOf(c, `activity/${DAY}.jsonl`), /old p/);
    unreadable(report, false);
    // p is found out while its first day can't be read, and still goes from it.
    unreadable(first);
    c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "p", more: "for quill feather" }));
    sent(c);
    assert.equal(c.git("log", "-p", "state").includes("old p"), false);
    unreadable(first, false);
  },
);

test("a report and a name that turn out to be about work go from GitHub's history too", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather");
  // Its line stayed for the key in it, so only the report went.
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: KEY, report: "a.md" }));
  c.put("hq/notes/zebra.md", "fine\n");
  sent(c);
  assert.ok(c.files("state").includes("activity/reports/a.md"));
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "a", more: "for quill feather" }));
  sent(c);
  assert.equal(c.git("log", "--format=", "--name-only", "state").includes("reports/a.md"), false);
  fs.rmSync(c.state("../hq/notes/zebra.md"));
  c.words("quill feather", "zebra");
  sent(c);
  assert.equal(c.git("log", "--format=", "--name-only", "state").includes("zebra"), false);
});

test("a key or a work word taken out of the log and its reports lets them go", (t) => {
  const c = computer(t);
  history(c);
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: KEY, report: "a.md" }));
  c.put("activity/reports/a.md", `${KEY}\n`);
  c.words("quill feather");
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "b", title: "b here", report: "b.md" }));
  c.put("activity/reports/b.md", "for quill feather\n");
  sent(c);
  assert.equal(c.everything().includes("b here"), false);
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "clean now", report: "a.md" }));
  c.put("activity/reports/a.md", "clean too\n");
  c.put("activity/reports/b.md", "clean as well\n");
  sent(c);
  assert.match(lastOf(c, `activity/${NEXT_DAY}.jsonl`), /b here/);
  assert.match(lastOf(c, `activity/${DAY}.jsonl`), /clean now/);
  assert.equal(lastOf(c, "activity/reports/a.md"), "clean too");
});

test("a send that failed right after its commit is looked through again by the next", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather");
  c.put("hq/notes/later.md", "for quill feather\n");
  sent(c);
  c.words("");
  fs.rmSync(c.state("seen-state.json"));
  fs.mkdirSync(c.state("seen-state.json"));
  assert.equal(c.run("send").code, 1);
  fs.rmdirSync(c.state("seen-state.json"));
  c.words("quill feather");
  sent(c);
  assert.equal(c.git("log", "-p", "state").includes("for quill feather"), false);
});

test("a day that can't be read when a work word is new doesn't stay on GitHub with it", { todo: ON_RUNNER }, (t) => {
  const c = computer(t);
  history(c);
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "quill feather" }, { id: "z", title: "fine" }));
  sent(c);
  c.words("quill feather");
  unreadable(c.state(`../activity/${DAY}.jsonl`));
  sent(c);
  if (process.getuid?.() !== 0) assert.match(c.run("status").out, /\.jsonl \(can't be read\)/);
  assert.equal(c.git("log", "-p", "state").includes("quill feather"), false);
});

test("a board that stops being saved is told of, once", (t) => {
  const c = computer(t);
  history(c);
  c.put(`activity/${DAY}.jsonl`, day({ id: "ask-1", title: "an ask" }));
  sent(c);
  const ticket = "WIN" + "-11";
  for (const file of ["hq/board.md", "hq/notes/deep/plan.txt", "hq/notes/new.md"])
    c.put(file, `one\n${ticket} looks like a ticket\n`);
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "ask-1", more: ticket }));
  for (let i = 0; i < 2; i++) sent(c);
  assert.deepEqual([lastOf(c, "hq/board.md"), lastOf(c, "hq/notes/deep/plan.txt")], ["# Board", "a note"]);
  assert.match(lastOf(c, `activity/${DAY}.jsonl`), /an ask/, "only the line with the ticket stays");
  const told = c.log().filter(({ by }) => by === "docs-backup");
  assert.equal(told.length, 1);
  assert.match(
    told[0].more,
    /^state\/hq\/board\.md \(ticket id, line 2\), state\/hq\/notes\/deep\/plan\.txt \(ticket id, line 2\)\. /,
  );
});

test("a day of the log that hasn't changed isn't looked through again", (t) => {
  const c = computer(t);
  history(c);
  sent(c);
  // Its first look is what it goes by, so a mark put there shows that nothing looked again.
  const seen = JSON.parse(fs.readFileSync(c.state("log-seen.json"), "utf8")),
    of = seen.days[`activity/${DAY}.jsonl`];
  of.hits.push({ at: 3, kind: "ticket id", line: 1, why: "hit:x" });
  fs.writeFileSync(c.state("log-seen.json"), JSON.stringify(seen));
  sent(c);
  assert.equal(/"two"/.test(lastOf(c, `activity/${DAY}.jsonl`)), false);
});

test("an entry with a ticket in it sends nothing more of itself, and what GitHub had of it stays", (t) => {
  const c = computer(t);
  history(c);
  const ticket = "QF" + "X-1234";
  c.put(
    `activity/${DAY}.jsonl`,
    day({ id: "a", title: ticket, report: "a.md" }, { id: "b", title: "b so far", report: "b.md" }),
  );
  c.put("activity/reports/a.md", "a's whole story\n");
  c.put("activity/reports/b.md", "b's whole story\n");
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "a", more: "a's later line" }));
  sent(c);
  assert.equal(/a's whole story|a's later line/.test(c.everything()), false);
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "b", more: ticket }, { id: "b", more: "b's later line" }));
  c.put("activity/reports/b.md", "b's longer story\n");
  sent(c);
  assert.equal(/b's later line|b's longer story/.test(c.everything()), false);
  assert.match(lastOf(c, `activity/${DAY}.jsonl`), /b so far/);
  assert.equal(lastOf(c, "activity/reports/b.md"), "b's whole story");
  assert.equal(c.git("rev-list", "--count", "state"), "2");
  // The day with the ticket is let go of, and the entry still adds nothing.
  fs.rmSync(c.state(`../activity/${NEXT_DAY}.jsonl`));
  c.put(`activity/${LAST_DAY}.jsonl`, day({ id: "b", more: "b's last line" }));
  sent(c);
  assert.equal(c.everything().includes("b's last line"), false);
});

test("two entries with one report stay together, and a work word may start or end with a sign", (t) => {
  const c = computer(t);
  history(c);
  c.words("@quillmark.com", ".zebra.dev", "quill feather");
  c.doc("nav/a.md", `mail someone${"@"}quillmark.com\n`);
  c.doc("nav/b.md", "see app.zebra.dev/x\n");
  c.doc("nav/c.md", "quillmark.com and zebra.dev alone are fine\n");
  c.put(
    `activity/${DAY}.jsonl`,
    day({ id: "a", title: "for quill feather", report: "x.md" }, { id: "b", title: "calm words", report: "x.md" }),
  );
  c.put("activity/reports/x.md", "nothing of note\n");
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/c.md", "nav/plan.md"]);
  assert.equal(/calm words|nothing of note/.test(c.everything()), false);
});

test("a list written another way still knows what moved and which days are gone", (t) => {
  const c = computer(t, {
    docs: {
      "nav/plan.md": "one\n",
      "client a/plan.md": "theirs\n",
      "client a/logo.md": "a logo\n",
      "client a/b.md": "b\n",
    },
  });
  history(c);
  c.words("quill feather");
  fs.writeFileSync(c.state("left-out"), "docs/client a/plan.md\n");
  c.put(
    `activity/${DAY}.jsonl`,
    day(
      { id: "a", title: "for quill feather" },
      { id: "b", title: "file:///C:/me/docs/client%20a/plan.md" },
      { id: "d", title: "d here", report: "d.md" },
    ),
  );
  c.put("activity/reports/d.md", "theirs\n");
  sent(c);
  assert.equal(/client%20a|d here/.test(c.everything()), false);
  fs.mkdirSync(path.join(c.docs, "done"));
  fs.renameSync(path.join(c.docs, "client a", "plan.md"), path.join(c.docs, "done", "x.md"));
  fs.rmSync(c.state(`../activity/${DAY}.jsonl`));
  fs.rmSync(c.state("../activity/reports/d.md"));
  c.put(`activity/${NEXT_DAY}.jsonl`, day(...["a", "b", "d"].map((id) => ({ id, more: `${id}'s later line` }))));
  c.words("/quill/");
  fs.writeFileSync(c.state("left-out"), "docs/client a\n");
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  assert.equal(/later line/.test(c.everything()), false);
  // Narrowed again, the file that was only in the folder goes, and the one that moved doesn't.
  fs.writeFileSync(c.state("left-out"), "docs/client a/logo.md\n");
  sent(c);
  assert.deepEqual(c.files("docs"), ["client a/b.md", "nav/plan.md"]);
});

test(
  "a report on the list since it was rewritten, and a day that grew before it couldn't be read, keep their entries here",
  { todo: ON_RUNNER },
  (t) => {
    const c = computer(t);
    history(c);
    c.words("quill feather");
    c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "a here", report: "a.md" }));
    c.put("activity/reports/a.md", "as it was\n");
    sent(c);
    c.put("activity/reports/a.md", "written over\n");
    c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "a", more: "a's later line" }));
    fs.writeFileSync(c.state("left-out"), "state/activity/reports/a.md\n");
    sent(c);
    assert.equal(/a's later line/.test(c.everything()), false);
    if (process.getuid?.() === 0) return;
    const grown = c.state(`../activity/${NEXT_DAY}.jsonl`);
    fs.appendFileSync(grown, day({ id: "g", title: "for quill feather" }));
    unreadable(grown);
    c.put(`activity/${LAST_DAY}.jsonl`, day({ id: "g", more: "g's later line" }));
    sent(c);
    unreadable(grown, false);
    assert.equal(/g's later line/.test(c.everything()), false);
  },
);

test("an entry that went while its file was off the list goes from the history, even after a send that failed", (t) => {
  const c = computer(t);
  history(c);
  c.doc("client/plan.md", "x\n");
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "see docs/client/plan.md" }));
  fs.writeFileSync(c.state("left-out"), "docs/client/plan.md\n");
  sent(c);
  fs.writeFileSync(c.state("left-out"), "");
  fs.rmSync(c.state("seen-state.json"));
  fs.mkdirSync(c.state("seen-state.json"));
  assert.equal(c.run("send").code, 1);
  fs.rmdirSync(c.state("seen-state.json"));
  fs.writeFileSync(c.state("left-out"), "docs/client/plan.md\n");
  sent(c);
  assert.equal(c.git("log", "-p", "state").includes("see docs/client"), false);
});

test("a change to what looks for work words has everything looked through again", (t) => {
  const c = computer(t),
    dir = path.join(path.dirname(c.docs), "bin");
  history(c);
  fs.mkdirSync(dir);
  for (const name of ["docs-backup.mjs", "leak-check.mjs"]) fs.copyFileSync(at(`./${name}`), path.join(dir, name));
  const rules = () => {
    const r = spawnSync(process.execPath, [path.join(dir, "docs-backup.mjs"), "send"], {
      encoding: "utf8",
      env: c.env,
    });
    assert.match(r.stdout + r.stderr, /^Sent to /);
    return JSON.parse(fs.readFileSync(c.state("checked.json"), "utf8")).state;
  };
  const seen = [rules()];
  for (const name of ["docs-backup.mjs", "leak-check.mjs"]) {
    fs.appendFileSync(path.join(dir, name), "// changed\n");
    seen.push(rules());
  }
  assert.equal(new Set(seen).size, 3);
});
