// Tests for docs-backup, each in a throwaway home folder with a folder standing in for GitHub.
// Run: node --test bin/docs-backup.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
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
    remote,
    docs: path.join(dir, "home", "docs"),
    state: (file) => path.join(state, "docs-backup", file),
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
      out: "On: this computer sends its docs and memory notes to me/copy once a day.\n",
    });
  return c;
}
const until = async (seen, what) => {
  for (const end = Date.now() + 60_000; !seen(); await new Promise((done) => setTimeout(done, 100)))
    assert.ok(Date.now() < end, what);
};
const sent = (c) => {
  const r = c.run("send");
  assert.equal(r.code, 0, r.out);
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

test("a home folder copied from a computer it's on for sends nothing, and says so once", (t) => {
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
  assert.equal(c.log().length, 1);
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
  assert.equal(sent(c), "Sent to me/copy: 8 docs files and 1 memory notes.\n");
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
  assert.equal(sent(c), "Sent to me/copy: 1 docs files and 1 memory notes.\n");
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
  assert.equal(sent(c), "Sent to me/copy: 0 docs files and 1 memory notes.\n");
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
  assert.equal(c.run("allow", "docs/keys/a.md").out, "docs/keys/a.md goes with the next send.\n");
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
  assert.match(c.run("status").out, /\nFailing since /);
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
    /^On: sends to me\/copy once a day\.\nLast saved .+: 1 docs files and 1 memory notes\.\n {2}stays off GitHub: docs\/work\.md\n {2}stays off GitHub: docs\/big\.zip \(over 50 MB\)\n$/,
  );
  assert.match(c.log()[0].more, /docs\/big\.zip \(over 50 MB\)/);
  for (const args of [[], ["on"], ["on", "https://github.com/me/copy"], ["send", "x"], ["allow"]])
    assert.equal(c.run(...args).code, 64);
});
