// No message about a send that failed says which file it was or where it is.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent, unreadable } from "./docs-backup.fixture.mjs";
import { linkTo, list, outside, sendWith } from "./docs-backup-left-out.fixture.mjs";

// Nothing in the terminal, in Activity or in `status` may say which file it was or where it is.
function saysNothing(c, r, why) {
  const reason = JSON.parse(fs.readFileSync(c.state("trouble.json"), "utf8")).why; // What `status` shows.
  for (const text of [r.out, JSON.stringify(c.log()), reason]) {
    assert.doesNotMatch(text, /quill/i, `${why}: ${text}`);
    assert.doesNotMatch(text, /[a-z]:[\\/](?!\/)|[\\/]home[\\/]|\.local|\.claude/i, `${why}: ${text}`);
  }
  assert.ok(reason, why);
}

test(
  "a left-out file that can't be opened stops the send, and the message names its line only",
  { skip: process.getuid?.() === 0 && "root reads everything" },
  (t) => {
    for (const name of ["quill.md", "quill.bak.md"]) {
      const c = computer(t);
      sent(c);
      const before = c.git("show-ref"),
        file = c.state(`../hq/notes/${name}`);
      c.put(`hq/notes/${name}`, "private");
      c.doc("twin.md", "private");
      list(c, "# mine", `state/hq/notes/${name}`);
      unreadable(file);
      const r = c.run("send");
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /left-out line 2 has a file that can't be read, so nothing was sent/);
      saysNothing(c, r, name);
      assert.equal(c.git("show-ref"), before);
      if (name === "quill.bak.md") {
        unreadable(file, false);
        sent(c);
        unreadable(file);
        // A line that was taken off holds for its last send, and can't stop it.
        c.doc("twin.md", "another");
        list(c, "docs/nav");
        sent(c);
      }
      unreadable(file, false);
      assert.doesNotMatch(c.everything(), /private/);
    }
  },
);

test("no error of the system's or of Git's brings a name or a path into a message", (t) => {
  const c = computer(t);
  c.doc("quill/note.md", "private");
  c.doc("nav/plan.md", "two");
  c.put("hq/notes/a.md", "a note");
  outside(c, "quill/far.md", "private far");
  linkTo(c, "quill", path.join(c.docs, "quill-link"));
  list(c, "docs/quill", "docs/quill-link");
  // As Node words it, with the whole path in the text.
  const fails = (op, end, code = "EACCES") => `
    const was = fs.${op};
    const fail = (file, ...rest) => {
      if (String(file).replaceAll("\\\\", "/").endsWith(${JSON.stringify(end)}))
        throw Object.assign(new Error("${code}: permission denied, ${op} '" + file + "'"), { code: "${code}", syscall: "${op}", path: file });
      return was(file, ...rest);
    };
    fs.${op} = Object.assign(fail, was);
    if (${op === "realpathSync"}) fs.realpathSync.native = fail;`;
  const git = (command, stderr) => `
    const run = cp.execFileSync;
    cp.execFileSync = (program, args, ...rest) => {
      if (args.includes(${JSON.stringify(command)}))
        throw Object.assign(new Error("Command failed: git " + args.join(" ") + "\\n" + ${JSON.stringify(stderr)}), { status: 128, stderr: ${JSON.stringify(stderr)} });
      return run(program, args, ...rest);
    };`;
  const home = path.join(c.docs, "..");
  const cases = {
    "reading a left-out file": fails("readFileSync", "quill/note.md", "EBUSY"),
    "looking at a left-out file": fails("lstatSync", "quill/note.md", "EPERM"),
    "following a left-out link": fails("realpathSync", "docs/quill-link"),
    "listing what a left-out link leads to": fails("readdirSync", "outside/quill"),
    "listing the docs": fails("readdirSync", "home/docs"),
    "looking at the notes": fails("lstatSync", ".local/state/hq/notes"),
    "reading the left-out list": fails("readFileSync", "docs-backup/left-out"),
    "reading the work words": fails("readFileSync", "docs-backup/work-words"),
    "a folder where a file was": fails("readFileSync", "docs-backup/matched.json", "ENOTDIR"),
    "a name that's too long": fails("lstatSync", "docs/quill-link", "ENAMETOOLONG"),
    "Git making its folder": git("init", ""),
    "a full disk": fails("writeFileSync", "info/attributes", "ENOSPC"),
    "Git reading a file": git("read-tree", `error: open("quill/note.md"): Permission denied\nfatal: no quill\n`),
    "Git with no words of its own": git("read-tree", ""),
    "a push over a file here": git("push", `fatal: unable to read ${home}/quill/a note.md: Permission denied\n`),
    "a push that quotes one": git("push", `error: couldn't open 'quill/note.md'\n`),
    "a push with a short name": git("push", "error: File quill.mov is 123.00 MB\n"),
    "a push with a relative name": git("push", "fatal: cannot open ./quill/note: Permission denied\n"),
  };
  for (const [why, body] of Object.entries(cases)) {
    const r = sendWith(c, body);
    assert.equal(r.code, 1, `${why}: ${r.out}`);
    saysNothing(c, r, why);
    assert.deepEqual(c.heads(), [], why);
    fs.rmSync(c.state("trouble.json"), { force: true }); // So Activity is told of each.
  }
  // What GitHub says is still told.
  for (const answer of [
    "fatal: unable to access 'https://github.com/me/copy.git/': Could not resolve host: github.com",
    "! [remote rejected] main -> docs (pre-receive hook declined)",
    "remote: error: GH013: Repository rule violations found for refs/heads/docs",
    "error: RPC failed; curl 92 HTTP/2 stream 0 was not closed cleanly",
  ])
    assert.ok(sendWith(c, git("push", `${answer}\n`)).out.includes(answer), answer);
  sent(c);
  assert.doesNotMatch(c.everything(), /private/);
});
