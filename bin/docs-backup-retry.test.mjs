import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { KEY, computer, sent, startedOver, unreadable } from "./docs-backup.fixture.mjs";
import { hold } from "./replace-file.mjs";

// Interrupt just the child doing the backup, after its test home and local remote exist.
function interrupt(c, body) {
  const file = c.state("fault.cjs");
  const loaded = c.state("loaded");
  fs.writeFileSync(
    file,
    `${body}\nrequire("node:module").syncBuiltinESMExports();
    require("node:fs").writeFileSync(${JSON.stringify(loaded)}, "ready");`,
  );
  c.env.NODE_OPTIONS = `--require "${file.replaceAll("\\", "/")}"`;
  try {
    const result = c.run("send");
    assert.ok(fs.existsSync(loaded), result.out);
    fs.unlinkSync(loaded);
    return result;
  } finally {
    delete c.env.NODE_OPTIONS;
  }
}

test("a copy stays local if its newly excluded original or parent is busy, or the list changes during staging", (t) => {
  const c = computer(t);
  sent(c);
  const last = fs.readFileSync(c.state("last.json"), "utf8"),
    heads = c.git("show-ref");
  c.doc("hidden/original.md", "only here");
  c.doc("twin.md", "only here");
  for (const fault of ["readFileSync", "readdirSync", "change"]) {
    fs.writeFileSync(c.state("left-out"), "docs/hidden\n");
    const result = interrupt(
      c,
      `
      const fs = require("node:fs"), path = require("node:path");
      const op = "${fault}" === "change" ? "writeFileSync" : "${fault}", original = fs[op];
      fs[op] = (file, ...rest) => {
        const name = typeof file === "string" && path.basename(file);
        if ((op === "readFileSync" && name === "original.md") || (op === "readdirSync" && name === "hidden"))
          throw Object.assign(new Error("held"), {code:"EBUSY"});
        if (op === "writeFileSync" && name === "attributes")
          original(${JSON.stringify(c.state("left-out"))}, "docs/nav\\n");
        return original(file, ...rest);
      };`,
    );
    assert.equal(result.code, 1, `${fault}: ${result.out}`);
    assert.equal(c.git("show-ref"), heads);
    assert.equal(fs.readFileSync(c.state("last.json"), "utf8"), last);
  }
  fs.writeFileSync(c.state("left-out"), "docs/hidden\n");
  sent(c);
  assert.doesNotMatch(c.everything(), /only here/);
});

test("an exclusion added during the last GitHub check still stops the push", (t) => {
  const c = computer(t);
  c.doc("late.md", "private at push time");
  fs.appendFileSync(
    path.join(c.remote, "../../gh.cjs"),
    `
    let calls = 0;
    module.exports = () => {
      if (++calls === 2) require("node:fs").writeFileSync(${JSON.stringify(c.state("left-out"))},"docs/late.md\\n");
      return "true";
    };`,
  );
  const result = c.run("send");
  assert.equal(result.code, 1, result.out);
  assert.deepEqual(c.heads(), []);
  sent(c);
  assert.doesNotMatch(c.everything(), /private at push time/);
});

test("status warns when the sender stopped without recording a failure", (t) => {
  const c = computer(t);
  sent(c);
  c.doc("nav/plan.md", "unsaved");
  const result = interrupt(
    c,
    `
    const fs = require("node:fs"), write = fs.writeFileSync;
    fs.writeFileSync = (file, ...rest) => {
      if (String(file).endsWith("attributes")) process.exit(99);
      return write(file,...rest);
    };`,
  );
  assert.equal(result.code, 99);
  assert.match(c.run("status").out, /The latest send hasn't confirmed which changes reached GitHub/);
  sent(c);
  assert.doesNotMatch(c.run("status").out, /hasn't confirmed/);
});

test("a skipped link is never opened and a junction cannot redirect a backup root", (t) => {
  const c = computer(t);
  const link = path.join(c.docs, "link");
  fs.symlinkSync(c.state("."), link, "junction");
  fs.writeFileSync(c.state("left-out"), "docs/link\n");
  const result = interrupt(
    c,
    `
    const fs = require("node:fs"), read = fs.readFileSync;
    fs.readFileSync = (file, ...args) => {
      if (file === ${JSON.stringify(link)}) process.exit(88);
      return read(file, ...args);
    };`,
  );
  assert.equal(result.code, 0, result.out);
  const outside = path.join(c.docs, "..", "outside");
  fs.mkdirSync(path.join(outside, "notes"), { recursive: true });
  fs.writeFileSync(path.join(outside, "notes", "private.md"), "outside the tree");
  fs.symlinkSync(outside, c.state("../hq"), "junction");
  sent(c);
  assert.doesNotMatch(c.everything(), /outside the tree/);
  fs.renameSync(c.docs, `${c.docs}-moved`);
  fs.symlinkSync(`${c.docs}-moved`, c.docs, "junction");
  assert.equal(c.run("send").code, 1);
});

test("the phone folder is never opened and doesn't suppress an ordinary picture", (t) => {
  const c = computer(t);
  c.doc("Phone/render.pdf", "private");
  c.doc("Phone/images/tile.jpeg", "tiles");
  c.doc("kitchen/tile.jpeg", "tiles");
  const result = interrupt(
    c,
    `
    const fs = require("node:fs"), list = fs.readdirSync;
    fs.readdirSync = (file, ...args) => {
      if (file === ${JSON.stringify(path.join(c.docs, "Phone"))}) process.exit(88);
      return list(file, ...args);
    };`,
  );
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(c.files("docs"), ["kitchen/tile.jpeg", "nav/plan.md"]);
  assert.match(c.run("status").out, /docs\/Phone /);
});

test("a failed push never becomes history after a private doc is listed", (t) => {
  const c = computer(t);
  sent(c);
  c.doc("private.markdown", "never to leave");
  const result = interrupt(
    c,
    `
    const cp = require("node:child_process"), run = cp.execFileSync;
    cp.execFileSync = (cmd, args, ...rest) => {
      if (args.includes("push")) throw new Error("offline");
      return run(cmd, args, ...rest);
    };`,
  );
  assert.equal(result.code, 1);
  fs.writeFileSync(c.state("left-out"), "docs/private.markdown\n");
  sent(c);
  assert.doesNotMatch(c.everything(), /never to leave/);
});

test("repeated offline sends don't pile up local recovery branches", (t) => {
  const c = computer(t);
  sent(c);
  for (const version of ["two", "three", "four"]) {
    c.doc("nav/plan.md", version);
    const failed = interrupt(
      c,
      `
      const cp = require("node:child_process"), run = cp.execFileSync;
      cp.execFileSync = (cmd,args,...rest) => {
        if (args.includes("push")) throw new Error("offline");
        return run(cmd,args,...rest);
      };`,
    );
    assert.equal(failed.code, 1);
  }
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "four");
  assert.equal(c.git("rev-list", "--count", "docs"), "2");
  assert.equal(
    execFileSync("git", ["--git-dir", c.state("docs.git"), "for-each-ref", "refs/recovery"], {
      env: c.env,
      encoding: "utf8",
    }),
    "",
  );
});

test("status names each picture waiting for packing and each unused picture", (t) => {
  const c = computer(t);
  c.doc("nav/unused.png", "unused");
  c.doc("nav/plan.md", "![picture](new.png)");
  c.doc("nav/new.png", Buffer.alloc(1024 * 1024));
  sent(c);
  const status = c.run("status").out;
  assert.match(status, /docs\/nav\/unused.png \(no doc or log names it, or it can be drawn again\)/);
  assert.match(status, /docs\/nav\/new.png \(not packed yet\)/);
});

test("a zero-filled first branch can start over after the remote confirms it has no branch", (t) => {
  const c = computer(t);
  const result = interrupt(
    c,
    `
    const cp = require("node:child_process"), run = cp.execFileSync;
    cp.execFileSync = (cmd, args, ...rest) => {
      if (args.includes("push")) throw new Error("offline");
      return run(cmd, args, ...rest);
    };`,
  );
  assert.equal(result.code, 1);
  assert.deepEqual(c.heads(), []);
  fs.writeFileSync(c.state("docs.git/refs/heads/main"), Buffer.alloc(41));
  sent(c);
  assert.equal(c.git("rev-list", "--count", "docs"), "1");
});

test("a moved note is remembered if matched.json was interrupted", (t) => {
  const c = computer(t);
  c.doc("private.md", "private");
  fs.writeFileSync(c.state("left-out"), "docs/private.md\n");
  const result = interrupt(
    c,
    `
    const fs = require("node:fs"), write = fs.writeFileSync;
    fs.writeFileSync = (file,...args) => {
      if (String(file).endsWith("matched.json.new")) process.exit(99);
      return write(file,...args);
    };`,
  );
  assert.equal(result.code, 99);
  fs.renameSync(path.join(c.docs, "private.md"), path.join(c.docs, "gone.md"));
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
});

test("a moved note edited in place still belongs to the exclusion that knew it", (t) => {
  const c = computer(t);
  c.doc("private.markdown", "# P\nwords");
  fs.writeFileSync(c.state("left-out"), "docs/private.markdown\n");
  sent(c);
  fs.renameSync(path.join(c.docs, "private.markdown"), path.join(c.docs, "gone.md"));
  c.doc("gone.md", "# P\nwords changed");
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  assert.match(c.run("status").out, /docs\/gone.md/);
});

test("a future lock and a Git without show-ref --exists still allow the next backup", (t) => {
  const c = computer(t);
  sent(c);
  const file = c.state("docs.git/index.lock"),
    then = new Date(Date.now() + 10 * 86400000);
  fs.writeFileSync(file, "");
  fs.utimesSync(file, then, then);
  const r = interrupt(
    c,
    `
    const cp = require("node:child_process"), run = cp.execFileSync;
    cp.execFileSync = (cmd,args,...rest) => {
      if (args.includes("--exists")) process.exit(88);
      return run(cmd,args,...rest);
    };`,
  );
  assert.equal(r.code, 0, r.out);
});

test("an unreadable note keeps its last version and lets unrelated files through", (t) => {
  const c = computer(t);
  c.doc("local.md", "private");
  fs.writeFileSync(c.state("left-out"), "docs/local.md\n");
  sent(c);
  c.doc("nav/plan.md", "two");
  c.doc("public.txt", "ordinary");
  const held = path.join(c.docs, "nav/plan.md");
  unreadable(held);
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "one");
  assert.equal(c.git("show", "docs:public.txt"), "ordinary");
  assert.match(c.run("status").out, /docs\/nav\/plan.md \(can't be read/);
  unreadable(held, false);
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "two");
});

test("a huge listed file is never opened", (t) => {
  const c = computer(t);
  c.doc("movie.mp4", "placeholder");
  fs.writeFileSync(c.state("left-out"), "docs/movie.mp4\n");
  const r = interrupt(
    c,
    `
    const fs = require("node:fs"), read = fs.readFileSync, stat = fs.statSync;
    const movie = ${JSON.stringify(path.join(c.docs, "movie.mp4"))};
    fs.statSync = (file,...args) => file === movie ? {size:2**31+10} : stat(file,...args);
    fs.readFileSync = (file,...args) => {
      if (file === movie) process.exit(88);
      return read(file,...args);
    };`,
  );
  assert.equal(r.code, 0, r.out);
});

test("a deliberate empty list takes the exact line in the error", (t) => {
  const c = computer(t);
  c.doc("x.md", "private");
  fs.writeFileSync(c.state("left-out"), "docs/x.md\n");
  sent(c);
  fs.writeFileSync(c.state("left-out"), "# empty\n");
  const failed = c.run("send");
  assert.equal(failed.code, 1);
  assert.match(failed.out, /\/\/ intentionally empty/);
  fs.writeFileSync(c.state("left-out"), "// intentionally empty\n");
  assert.match(sent(c), /held until the next send/);
  assert.ok(!c.files("docs").includes("x.md"));
  sent(c);
  assert.equal(c.git("show", "docs:x.md"), "private");
});

test("an expired Git lock is cleared only after taking the system lock", (t) => {
  const c = computer(t);
  sent(c);
  const lock = c.state("docs.git/index.lock");
  fs.writeFileSync(lock, "");
  fs.utimesSync(lock, 1, 1);
  const release = hold(c.state("backup.turn"));
  try {
    assert.equal(c.run("send").code, 1);
    assert.ok(fs.existsSync(lock));
    assert.deepEqual(c.log(), []);
  } finally {
    release();
  }
  c.doc("nav/plan.md", "two");
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "two");
  assert.ok(!fs.existsSync(lock));
});

test("an interrupted write to either exclusion file can be retried after space is freed", (t) => {
  const c = computer(t);
  sent(c);
  c.doc("private.md", "private");
  c.doc("duplicate.md", "private");
  for (const [file, line] of [
    ["left-out-ids", "docs/private.md"],
    ["matched", "docs/private"],
  ]) {
    if (file === "matched") c.doc("private/other.md", "private");
    fs.writeFileSync(c.state("left-out"), `${line}\n`);
    const result = interrupt(
      c,
      `
      const fs = require("node:fs"), write = fs.writeFileSync;
      fs.writeFileSync = (name, ...args) => {
        if (name.endsWith("${file}.json.new")) throw new Error("disk full");
        return write(name, ...args);
      };`,
    );
    assert.equal(result.code, 1);
    assert.match(result.out, /disk full/);
    sent(c);
    assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  }
});

test("a zero-filled branch recovers only from a verified remote, and other damage stays untouched", (t) => {
  const c = computer(t);
  sent(c);
  const tip = c.state("docs.git/refs/heads/main"),
    head = c.git("rev-parse", "docs");
  c.doc("nav/plan.md", "two");
  const damaged = Buffer.alloc(41);
  damaged[40] = 1;
  fs.writeFileSync(tip, damaged);
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(fs.readFileSync(tip), damaged);
  fs.writeFileSync(tip, Buffer.alloc(41));
  c.github("false");
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(fs.readFileSync(tip), Buffer.alloc(41));
  c.github("true");
  sent(c);
  assert.equal(c.git("rev-parse", "docs~1"), head);
});

test("a broken turn file reports the failure once and announces recovery", (t) => {
  const c = computer(t);
  fs.rmSync(c.state("backup.turn"), { force: true });
  fs.mkdirSync(c.state("backup.turn"));
  for (let i = 0; i < 2; i++) assert.equal(c.run("send").code, 1);
  assert.equal(c.log().length, 1);
  assert.match(c.run("status").out, /Failing since /);
  fs.rmdirSync(c.state("backup.turn"));
  sent(c);
  assert.match(c.log().at(-1).title, /reached GitHub again/);
});

test("an expired legacy lock lets the next sender through", (t) => {
  const c = computer(t);
  fs.writeFileSync(c.state("lock"), "old sender");
  fs.utimesSync(c.state("lock"), 1, 1);
  sent(c);
  assert.ok(!fs.existsSync(c.state("lock")));
});

test("a failed lock lookup is reported, while another owner and a fresh legacy lock stop the backup", (t) => {
  const c = computer(t);
  const release = hold(c.state("backup.turn"));
  try {
    assert.equal(c.run("send").code, 1);
    assert.equal(c.run("off").code, 0);
  } finally {
    release();
  }
  assert.equal(c.run("on", "me/copy").code, 0);
  fs.writeFileSync(c.state("lock"), "old sender");
  assert.equal(c.run("send").code, 1);
  assert.equal(c.run("off").code, 0);
  assert.equal(fs.readFileSync(c.state("lock"), "utf8"), "old sender");
  fs.unlinkSync(c.state("lock"));
  assert.equal(c.run("on", "me/copy").code, 0);
  assert.deepEqual(c.heads(), []);
  sent(c);
  hold(c.state("backup.turn"))();
  const busy = interrupt(
    c,
    `
    const fs = require("node:fs"), stat = fs.lstatSync;
    fs.lstatSync = (file, ...args) => {
      if (file === ${JSON.stringify(c.state("lock"))}) throw Object.assign(new Error("busy"), {code:"EBUSY"});
      return stat(file, ...args);
    };`,
  );
  assert.equal(busy.code, 1, busy.out);
  assert.match(c.run("status").out, /Failing since .+: a file is busy or can.t be opened \(EBUSY\)/);
  fs.writeFileSync(c.state("docs.git/refs/heads/main.lock"), "another writer");
  assert.equal(c.run("preview").code, 1);
  assert.equal(fs.readFileSync(c.state("docs.git/refs/heads/main.lock"), "utf8"), "another writer");
});

test("failed branch and ancestry reads leave the tip and last success alone", (t) => {
  const c = computer(t);
  sent(c);
  const tip = c.state("docs.git/refs/heads/main"),
    last = fs.readFileSync(c.state("last.json"), "utf8"),
    before = fs.readFileSync(tip, "utf8");
  c.doc("nav/plan.md", "new");
  for (const failure of ["rev-parse", "merge-base", "timeout", "late"]) {
    if (failure === "merge-base") {
      const next = execFileSync(
        "git",
        [
          "--git-dir",
          c.state("docs.git"),
          "-c",
          "user.name=t",
          "-c",
          "user.email=t@example.com",
          "commit-tree",
          "main^{tree}",
          "-p",
          "main",
          "-m",
          "unsent",
        ],
        { env: c.env },
      );
      fs.writeFileSync(tip, next);
    } else fs.writeFileSync(tip, before);
    const local = fs.readFileSync(tip, "utf8");
    const result = interrupt(
      c,
      `
      const cp = require("node:child_process"), run = cp.execFileSync;
      let changed = false;
      cp.execFileSync = (cmd, args, opts) => {
        if (opts.env.GIT_DIR?.endsWith("docs.git") && args.includes("update-ref")) changed = true;
        if (opts.env.GIT_DIR?.endsWith("docs.git") && (args.includes("${failure === "timeout" ? "rev-parse" : failure}") ||
          ("${failure}" === "late" && changed && args.includes("rev-parse"))))
          throw Object.assign(new Error("lookup failed"), ${failure === "timeout" ? '{code:"ETIMEDOUT"}' : "{status:128}"});
        return run(cmd, args, opts);
      };`,
    );
    assert.equal(result.code, 1, `${failure}: ${result.out}`);
    if (failure === "late") assert.notEqual(fs.readFileSync(tip, "utf8"), local);
    else assert.equal(fs.readFileSync(tip, "utf8"), local);
    assert.equal(c.git("rev-parse", "docs"), before.trim());
    assert.equal(fs.readFileSync(c.state("last.json"), "utf8"), last);
  }
});

test("a push that landed before the reply was lost isn't sent a second time", (t) => {
  const c = computer(t);
  sent(c);
  const last = fs.readFileSync(c.state("last.json"), "utf8");
  c.doc("nav/plan.md", "changed");
  const afterPush = `
    const cp = require("node:child_process"), run = cp.execFileSync;
    cp.execFileSync = (cmd, args, opts) => {
      const result = run(cmd, args, opts);
      if (args.includes("push") && opts.env.GIT_DIR?.endsWith("docs.git")) throw new Error("reply lost");
      return result;
    };`;
  assert.equal(interrupt(c, afterPush).code, 1);
  assert.equal(c.git("show", "docs:nav/plan.md"), "changed");
  assert.equal(fs.readFileSync(c.state("last.json"), "utf8"), last);
  const again = interrupt(c, afterPush);
  assert.equal(again.code, 0, again.out);
  assert.equal(c.git("rev-list", "--count", "docs"), "2");
});

test("recovery won't replace a branch that changed since the lookup", (t) => {
  const c = computer(t);
  sent(c);
  c.doc("nav/plan.md", "second");
  sent(c);
  const tip = c.state("docs.git/refs/heads/main"),
    first = c.git("rev-parse", "docs~1"),
    remote = c.git("rev-parse", "docs");
  fs.writeFileSync(tip, `${first}\n`);
  const result = interrupt(
    c,
    `
    const cp = require("node:child_process"), run = cp.execFileSync;
    cp.execFileSync = (cmd, args, opts) => {
      if (opts.env.GIT_DIR?.endsWith("docs.git") && args.includes("update-ref") && args.includes("refs/heads/main"))
        require("node:fs").writeFileSync(${JSON.stringify(tip)}, "${remote}\\n");
      return run(cmd, args, opts);
    };`,
  );
  assert.equal(result.code, 1);
  assert.equal(fs.readFileSync(tip, "utf8").trim(), remote);
  assert.equal(c.git("rev-parse", "docs"), remote);
});

test("starting over keeps the version GitHub had of a file that holds a key now", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "keys/a.md": "clean\n", "work.md": "theirs\n" } });
  sent(c);
  c.doc("keys/a.md", `${KEY}\n`);
  fs.writeFileSync(c.state("left-out"), "docs/work.md\n");
  startedOver(c, "docs");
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
  assert.equal(c.run("send").code, 1);
  for (const name of ["index.lock", "HEAD.lock", "packed-refs.lock", "refs/heads/main.lock"])
    fs.unlinkSync(path.join(c.state("docs.git"), name));
  sent(c);
  const confirmed = c.git("rev-parse", "docs");
  c.git("update-ref", "refs/heads/docs", "docs~1");
  c.doc("nav/plan.md", "three\n");
  assert.match(c.run("send").out, /start-over docs/);
  c.git("update-ref", "refs/heads/docs", confirmed);
  sent(c);
  assert.deepEqual([c.git("show", "docs:nav/plan.md"), c.git("rev-list", "--count", "docs")], ["three", "3"]);
  assert.equal(c.git("show", "docs~1:nav/plan.md"), "two");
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

test("a copy that lost its own branch goes on from GitHub's, and one without the older days never writes over them", (t) => {
  const c = computer(t),
    here = (...args) =>
      execFileSync("git", ["--git-dir", c.state("docs.git"), ...args], { encoding: "utf8", env: c.env });
  sent(c);
  c.doc("nav/plan.md", "two\n");
  sent(c);
  here("update-ref", "-d", "refs/heads/main");
  c.doc("nav/plan.md", "three\n");
  sent(c);
  assert.deepEqual([c.git("rev-list", "--count", "docs"), c.git("show", "docs~2:nav/plan.md")], ["3", "one"]);
  // Half written, as a power cut can leave it.
  fs.writeFileSync(c.state("docs.git/refs/heads/main"), "");
  c.doc("nav/plan.md", "four\n");
  sent(c);
  assert.deepEqual([c.git("rev-list", "--count", "docs"), c.git("show", "docs~3:nav/plan.md")], ["4", "one"]);
  // As one that was stopped halfway through starting over.
  const alone = here(
      "-c",
      "user.name=x",
      "-c",
      "user.email=x@localhost",
      "commit-tree",
      "-m",
      "x",
      "main^{tree}",
    ).trim(),
    head = c.git("rev-parse", "docs");
  here("update-ref", "refs/heads/main", alone);
  c.doc("nav/plan.md", "five\n");
  sent(c);
  assert.equal(c.git("rev-parse", "docs~1"), head);
  startedOver(c, "docs");
});
