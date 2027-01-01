// Tests for leak-check. Run: node --test bin/leak-check.test.mjs
// Every company, person, host, and token below is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SECRET_NAME, scanText } from "./leak-check.mjs";
import { SECRET_NAME as NAME_IN_HERDR } from "../herdr-app/mods/tc-side/secrets.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const script = fileURLToPath(new URL("./leak-check.mjs", import.meta.url));

// Fake tokens are joined at runtime so the literal never sits in this file,
// where GitHub's push protection would take it for a real one.
const FAKE_GITHUB = ["ghp", "Q7f2kLm9Xp3RtV8wYz1BcD4eFgH6jK0nMsAa"].join("_");
const FAKE_SLACK = ["xoxb", "2840193847", "5839201938", "QfAbCdEfGhIjKlMn"].join("-");
const FAKE_AWS = ["AKIA", "Q4FZ7XK2MW9TB3NP"].join("");

// A note shaped like docs/upstream.md's, with one planted identifier per
// line from 3 on. Each entry is [line, kind, the text it must catch].
const PLANTED = [
  [
    "   Change: clone from https://github.quillfeather-corp.com/platform/dotfiles first.",
    "git host",
    "github.quillfeather-corp.com",
  ],
  [
    "   Why: the runbook at https://wiki.qfcorp.net/display/ENG/agents says so.",
    "unlisted URL host",
    "wiki.qfcorp.net",
  ],
  ["   Change: name the branch QFP-4821 like the tracker does.", "ticket id", "QFP-4821"],
  ["   Why: m.okafor@quillfeather.co asked for it.", "email", "m.okafor@quillfeather.co"],
  ["   Change: post the summary in #qf-platform-help when done.", "chat channel", "#qf-platform-help"],
  ["   Why: Marisol Okafor reviews every agent change.", "denylisted name", "Marisol Okafor"],
  ["   Change: run brannock lint before the push.", "denylisted name", "brannock"],
  [`   File: .claude/settings.json with GH_TOKEN=${FAKE_GITHUB}`, "GitHub token", FAKE_GITHUB],
  [`   Change: the bot uses ${FAKE_SLACK} to post.`, "Slack token", FAKE_SLACK],
  ["   Why: CI pulls with git@git.qfcorp.net:infra/tools.git over SSH.", "git host", "git.qfcorp.net"],
  [
    "   Change: link tickets on quillfeather.atlassian.net from the PR body.",
    "tenant host",
    "quillfeather.atlassian.net",
  ],
  ["   Why: the cache lives on build-cache.qf.internal behind the VPN.", "private host", "build-cache.qf.internal"],
  [`   Change: export AWS_ACCESS_KEY_ID=${FAKE_AWS} for the deploy step.`, "AWS key", FAKE_AWS],
  ["   Why: mirrors from qfplatform.ghe.com run nightly.", "git host", "qfplatform.ghe.com"],
];

const DENYLIST = "# made-up work names\nQuillfeather\nMarisol Okafor\nBrannock\n";

const NOTE = [
  "UPSTREAM NOTE 2026-12-06",
  "Based on: 2f115d6",
  ...PLANTED.map(([line]) => line),
  "Left out: 2 work-specific ideas",
  "",
].join("\n");

function scratch(name, text) {
  const dir = tempFolder("leak-check-");
  const file = join(dir, name);
  writeFileSync(file, text);
  return file;
}

function run(args, { input, denylist } = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    input,
    encoding: "utf8",
    env: { ...process.env, LEAK_CHECK_DENYLIST: denylist ?? join(tmpdir(), "no-such-denylist.txt") },
  });
}

test("every planted identifier in the fixture note is caught, each as its own kind", () => {
  const denylist = scratch("denylist.txt", DENYLIST);
  const result = run([scratch("note.txt", NOTE)], { denylist });
  assert.equal(result.status, 1);
  PLANTED.forEach(([, kind, match], index) => {
    const lineNo = index + 3;
    assert.ok(result.stdout.includes(`note.txt:${lineNo}  ${kind}\n`), `line ${lineNo}: ${kind}`);
    assert.ok(!(result.stdout + result.stderr).includes(match));
  });
  assert.ok(PLANTED.length >= 12);
  assert.equal(new Set(PLANTED.map(([, kind]) => kind)).size >= 10, true);
});

test("the rest of a key past what was recognized isn't shown either", () => {
  const start = ["GH_TOKEN=abcdefghij", "klmnopqrstu1"].join(""),
    result = run([scratch("dotted.txt", `say ${start}.SECONDHALF99 "and more"\n`)]);
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /SECONDHALF99|klmnop/);
  assert.doesNotMatch(result.stdout, /say |and more|GH_TOKEN/);
});

test("without the denylist, the names it would add are not reported, and the shapes still are", () => {
  const hits = scanText(NOTE, "note");
  assert.equal(
    hits.some((hit) => hit.kind === "denylisted name"),
    false,
  );
  assert.equal(new Set(hits.map((hit) => hit.line)).size, PLANTED.length - 2);
});

test("ordinary public text is clean", () => {
  const clean = [
    "UPSTREAM NOTE 2026-12-06",
    "Based on: 2f115d6",
    "1. Branch names follow the tracker",
    "   File: .claude/CLAUDE.md",
    "   Change: a branch is the ticket id, like ABC-123, or ABC-49 in the hq tests.",
    "   Why: see https://github.com/tommyxchow/dotfiles#readme and https://code.claude.com/docs/en/hooks.",
    "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>",
    "Co-authored-by: Cursor Agent <cursoragent@cursor.com>",
    "Claude-Session: https://claude.ai/code/session_014bie9wSECfvPDiBVteQHLm",
    "git clone git@github.com:tommyxchow/dotfiles.git",
    "Times are UTF-8 text in ISO-8601, hashed with SHA-256 per RFC-9110 and the Apache LICENSE-2.0.",
    "See [the gotchas](#gotchas-and-fixes) and settings.local.json, git.exe, github.event.pull_request.",
    "# A heading",
    'token = "terminal_title_stripped"',
    'session.shell(2, "cat .env", "SECRET=FAKE-not-a-real-secret");',
    "Hosts like github.example.com and api.example stay reserved for docs.",
    "Push to gitlab.com or bitbucket.org, read pnpm.io and nextjs.org.",
  ].join("\n");
  assert.deepEqual(scanText(clean, "clean"), []);
});

test("a denylisted name matches as a whole word in any case, never inside another word", () => {
  const denylist = scratch("denylist.txt", DENYLIST);
  const result = run([], { input: "QUILLFEATHER's build\nquillfeathered prose\nBrannock-based\n", denylist });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /stdin:1  denylisted name\n/);
  assert.doesNotMatch(result.stdout, /stdin:2/);
  assert.match(result.stdout, /stdin:3  denylisted name\n/);
  assert.doesNotMatch(result.stdout, /made-up work names|quillfeather|brannock/i);
});

test("private paths and lines stay out of refusals and log output", () => {
  const denylist = scratch("denylist.txt", DENYLIST);
  const input = "safe\nBrannock adjacent\nsafe again\n";
  const result = run([scratch("Brannock.md", input)], { denylist });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /:2  denylisted name/);
  assert.doesNotMatch(result.stdout + result.stderr, /Brannock|adjacent/);
  const log = run(["redact"], { input, denylist });
  assert.equal(log.status, 0);
  assert.match(log.stdout, /^safe\n.*denylisted name.*\nsafe again\n$/);
  assert.doesNotMatch(log.stdout + log.stderr, /Brannock|adjacent/);
  const failure = run(["redact"], {
    input:
      "::error::bin/a.test.sh failed: Brannock adjacent\nb.test.mjs failed: Brannock\nBrannock.test.sh failed: skip\n",
    denylist,
  });
  assert.match(
    failure.stdout,
    /^::error::bin\/a\.test\.sh failed: \[private line: denylisted name\]\nb\.test\.mjs failed: /,
  );
  assert.doesNotMatch(failure.stdout, /Brannock|adjacent|skip/);
  const { dir, git } = repo();
  writeFileSync(join(dir, "Brannock.md"), input);
  git("add", ".");
  git("commit", "-qm", "docs: marker");
  const checked = scanLast(dir, denylist);
  assert.equal(checked.status, 1);
  assert.doesNotMatch(checked.stdout + checked.stderr, /Brannock|adjacent/);
});

test("a missing file is an error, not a clean result", () => {
  const result = run([join(tmpdir(), "no-such-note.txt")]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /leak-check:/);
});

function repo() {
  const dir = tempFolder("leak-check-repo-");
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "test");
  writeFileSync(join(dir, "README.md"), "base\n");
  git("add", ".");
  git("commit", "-q", "-m", "base");
  return { dir, git };
}

function withDestination() {
  const { dir, git } = repo();
  const remote = tempFolder("leak-destination-");
  // A clone doesn't inherit the source repo's local author settings.
  git("clone", "-q", "--no-local", "-c", "user.name=test", "-c", "user.email=test@example.com", dir, remote);
  return { dir, git, remote };
}

test("an unfamiliar destination tip brings in history without changing refs or FETCH_HEAD", () => {
  const { dir, git, remote } = withDestination();
  git("-C", remote, "commit", "-qm", "elsewhere", "--allow-empty");
  git("-C", remote, "tag", "remote-only");
  git("commit", "-qm", "mine", "--allow-empty");
  git("remote", "add", "origin", remote);
  const before = git("show-ref");
  const fetchHead = join(dir, ".git", "FETCH_HEAD");
  writeFileSync(fetchHead, "keep me");
  const result = spawnSync(process.execPath, [script, "outgoing", "HEAD"], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /clean \(1 commits/);
  assert.equal(git("show-ref"), before);
  assert.equal(readFileSync(fetchHead, "utf8"), "keep me");
});

test("a failed fetch keeps known exclusions and scans everything else", () => {
  const { dir, git, remote } = withDestination();
  git("-C", remote, "branch", "known");
  git("-C", remote, "commit", "-qm", "unknown", "--allow-empty");
  git("commit", "-qm", "mine", "--allow-empty");
  // Only fetch reads this setting. ls-remote and the local object checks still work.
  git("config", "fetch.showForcedUpdates", "invalid");
  const scan = () => spawnSync(process.execPath, [script, "outgoing", "HEAD", remote], { cwd: dir, encoding: "utf8" });
  const result = scan();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /couldn't fetch missing branches/);
  assert.match(result.stdout, /clean \(1 commits/);
  git("commit", "-qm", "see " + ["QFP", 4821].join("-"), "--allow-empty");
  assert.equal(scan().status, 1);
});

test("a destination with 900 branches fits even on Windows", () => {
  const { dir, git } = repo();
  const remote = tempFolder("leak-many-");
  git("clone", "-q", "--bare", dir, remote);
  const base = git("rev-parse", "HEAD").trim();
  const updates = Array.from({ length: 900 }, (_, i) => `create refs/heads/topic-${i} ${base}\n`).join("");
  execFileSync("git", ["update-ref", "--stdin"], { cwd: remote, input: updates });
  git("commit", "-qm", "mine", "--allow-empty");
  const result = spawnSync(process.execPath, [script, "outgoing", "HEAD", remote], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /clean \(1 commits/);
});

test("an unreachable push destination gives a remedy without its address", () => {
  const { dir } = repo();
  const result = spawnSync(process.execPath, [script, "outgoing", "HEAD", join(dir, "unknown-mirror")], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /couldn't ask the push destination which commits it has, check the network or sign-in/);
  assert.doesNotMatch(result.stderr, /unknown-mirror/);
});

test("commits mode reports a leak in a message and in an added line, with sha and file line", () => {
  const { dir, git } = repo();
  writeFileSync(join(dir, "README.md"), "base\nclone https://github.quillfeather-corp.com/x\n");
  git("commit", "-q", "-am", "docs: follow QFP-4821");
  const sha = git("rev-parse", "--short=7", "HEAD").trim();
  const result = spawnSync(process.execPath, [script, "commits", "HEAD~1..HEAD"], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, LEAK_CHECK_DENYLIST: join(tmpdir(), "no-such-denylist.txt") },
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, new RegExp(`${sha} message:1  ticket id\n`));
  assert.match(result.stdout, new RegExp(`${sha} README\\.md:2  git host\n`));
  assert.match(result.stdout, /in 1 commits/);
});

test("commits mode flags a committed denylist file and ignores removed lines", () => {
  const { dir, git } = repo();
  writeFileSync(join(dir, "README.md"), "clone https://github.quillfeather-corp.com/x\n");
  git("commit", "-q", "--no-verify", "-am", "add");
  writeFileSync(join(dir, "README.md"), "base\n");
  writeFileSync(join(dir, "denylist.txt"), "nothing\n");
  git("add", ".");
  git("commit", "-q", "-m", "chore: tidy");
  const result = spawnSync(process.execPath, [script, "commits", "HEAD~1..HEAD"], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, LEAK_CHECK_DENYLIST: join(tmpdir(), "no-such-denylist.txt") },
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /denylist\.txt  denylist file/);
  assert.doesNotMatch(result.stdout, /quillfeather/);
});

test("commits mode flags work's own picks of tools, which only belong in the work copy", () => {
  const { dir, git } = repo();
  writeFileSync(join(dir, "work-tools.txt"), "fine|steady|open|nothing|brew:steady\n");
  git("add", ".");
  git("commit", "-q", "--no-verify", "-m", "chore: picks");
  const { status, stdout } = scanLast(dir);
  assert.equal(status, 1);
  assert.match(stdout, /work-tools\.txt  denylist file/);
});

const privateShapes = [
  [["qfp", "4821"].join("-"), "lowercase ticket"],
  [["xyz", "123"].join("-") + "-fix", "lowercase ticket"],
  ["ticket " + ["qfp", "42"].join("-"), "lowercase ticket"],
  [["qfp", "42"].join("-"), "lowercase ticket"],
  ["https://github.com/" + "quillfeather/ledger", "GitHub project"],
  ["git@github.com:" + "orchard-corp/notes.git", "GitHub project"],
  ["DB_PASSWORD=" + '"quietotterpaintsthefences"', "assigned secret"],
  ['"passphrase": ' + '"seven amber painted gates"', "assigned secret"],
];

test("lowercase tickets, unfamiliar GitHub projects and passwords without digits are caught", () => {
  for (const [value, kind] of privateShapes) assert.equal(scanText(value, "note")[0]?.kind, kind);
  assert.deepEqual(scanText("utf-8 choice-12 https://github.com/nodejs/node", "note"), []);
});

test("passphrases can have spaces and digits, unlike prompts and function calls", () => {
  for (const value of [
    '"passphrase": ' + '"seven amber 4 painted gates"',
    "password: " + "seven amber painted gates",
    "DB_PASSWORD=" + "lilac gold 8 jade",
  ]) {
    assert.equal(scanText(value, "note")[0]?.kind, "assigned secret");
  }
  for (const value of [
    "const password = readPasswordFrom(file)",
    'password: "Enter your password"',
    "password: getThePassword()",
    'password: "Type your password"',
  ])
    assert.deepEqual(scanText(value, "note"), []);
});

test("password fields can contain identifiers, paths or prompts", () => {
  for (const value of [
    "password: currentPassword,",
    "password: " + "long_local_value",
    "DB_PASSWORD=" + "quietotterpaintsthefences",
    'pwd="/Users/me/app"',
    'pwd="C:\\Users\\me\\app"',
    'pwd="../folder/subfolder"',
    'pwd="~/workspace/folder"',
    'forgotPassword: "Forgot your password?"',
    'errors.password = "Password is required"',
    'passphrase: "Confirm your passphrase"',
  ])
    assert.deepEqual(scanText(value, "note"), [], value);
});

test("passphrases in backticks, curly quotes and escaped JSON are caught", () => {
  const words = "seven amber 4 painted gates";
  for (const [open, close] of [
    ['"', '"'],
    ["'", "'"],
    ["`", "`"],
    ["“", "”"],
    ["‘", "’"],
  ]) {
    for (const slash of ["", "\\"]) {
      const left = slash + open,
        right = slash + close;
      const text = `${left}passphrase${right}: ${left}${words}${right}`;
      const [hit] = scanText(text, "note");
      assert.equal(hit?.kind, "assigned secret", text);
      assert.ok(hit.match.endsWith(right));
    }
  }
});

test("punctuated ticket references still block, unlike a nearby counter", () => {
  for (const lead of [
    "ticket:",
    "fixes #",
    "closes (",
    "closed: `",
    "resolves ",
    "resolved #",
    "fixed (",
    "issue: #",
  ]) {
    const [hit] = scanText(lead + "qfp-42", "note");
    assert.equal(hit?.kind, "lowercase ticket", lead);
    assert.ok(!hit.advisory, lead);
  }
  assert.equal(scanText("fixed the layout for row-120", "note")[0]?.advisory, true);
});

test("raw GitHub files identify a project but a bare pair of names does not", () => {
  const project = "tommyxchow/" + "imaginary-lilac";
  const [hit] = scanText(`https://raw.githubusercontent.com/${project}/main/file.txt`, "note");
  assert.equal(hit?.kind, "GitHub project");
  assert.ok(!hit.advisory);
  assert.equal(scanText("https://raw.githubusercontent.com/other/example/main/file", "note")[0]?.advisory, true);
  assert.deepEqual(scanText(project, "note"), []);
});

test("counters and unfamiliar projects warn on push or stdin, but stop a work copy", () => {
  const { dir, git } = repo();
  const denylist = scratch("denylist.txt", DENYLIST);
  const { out, env } = clipboardSpy();
  const file = join(dir, "README.md");
  for (const [value, kind] of [
    ["row-120", "lowercase ticket"],
    ["review-7188", "lowercase ticket"],
    ["https://github.com/" + "otterfield/lists", "GitHub project"],
  ]) {
    const input = `UPSTREAM NOTE\n${value}\n`;
    writeFileSync(file, input);
    git("commit", "-qam", "note");
    for (const r of [scanLast(dir, denylist), run([], { input, denylist })]) {
      assert.equal(r.status, 0);
      assert.ok(r.stdout.includes(`:2  ${kind}`));
      assert.doesNotMatch(r.stdout, /otterfield|row-120|review-7188/);
    }
    const copy = spawnSync(process.execPath, [script, "copy", file], {
      env: { ...process.env, LEAK_CHECK_CLIPBOARD: env, LEAK_CHECK_DENYLIST: denylist },
    });
    assert.equal(copy.status, 1);
    assert.equal(existsSync(out), false);
  }
});

test("an explicit ticket or unlisted personal repo still stops a push", () => {
  const { dir, git } = repo();
  for (const input of [
    "ticket " + "qfp-42",
    "fixes " + "qfp-123",
    "row-120 closes " + "row-120",
    "git@github.com:tommyxchow/" + "imaginary-lilac.git",
  ]) {
    writeFileSync(join(dir, "README.md"), input);
    git("commit", "-qam", "note");
    const result = scanLast(dir);
    assert.equal(result.status, 1);
    if (input.startsWith("git@")) {
      assert.match(result.stdout, /PUBLIC_PROJECTS/);
      assert.doesNotMatch(result.stdout, /PUBLIC_HOSTS/);
    }
    assert.equal(run([], { input }).status, 1);
  }
});

test("copy and commit scans identify the same private shapes", () => {
  const { dir, git } = repo();
  const denylist = scratch("denylist.txt", DENYLIST);
  const { out, env } = clipboardSpy();
  const file = join(dir, "README.md");
  writeFileSync(file, ["UPSTREAM NOTE", ...privateShapes.map(([value]) => value)].join("\n"));
  git("commit", "-qam", "docs: note");
  const copy = spawnSync(process.execPath, [script, "copy", file], {
    encoding: "utf8",
    env: { ...process.env, LEAK_CHECK_CLIPBOARD: env, LEAK_CHECK_DENYLIST: denylist },
  });
  for (const result of [scanLast(dir, denylist), copy]) {
    assert.equal(result.status, 1);
    privateShapes.forEach(([, kind], i) => assert.ok(result.stdout.includes(`README.md:${i + 2}  ${kind}`)));
  }
  assert.equal(existsSync(out), false);
});

test("commits mode skips only the planted examples, even with another hit on the same line", () => {
  const { dir, git } = repo();
  for (const folder of ["bin", "git/hooks"]) mkdirSync(join(dir, folder), { recursive: true });
  const host = "https://github.quillfeather-corp.com";
  const lines = [host, `${host} Quuxcorp`, ...privateShapes.map(([value]) => value)].join("\n");
  for (const file of ["bin/leak-check.test.mjs", "git/hooks/pre-push.test.sh"]) writeFileSync(join(dir, file), lines);
  writeFileSync(join(dir, "bin/other.mjs"), host);
  git("add", ".");
  git("commit", "-q", "-m", "test: plant");
  const result = scanLast(dir, scratch("denylist.txt", "Quuxcorp"));
  assert.equal(result.status, 1);
  assert.match(result.stdout, /bin\/other\.mjs:1/);
  for (const file of ["bin/leak-check.test.mjs", "git/hooks/pre-push.test.sh"]) {
    assert.ok(!result.stdout.includes(`${file}:1  `));
    assert.ok(result.stdout.includes(`${file}:2  denylisted name`));
    privateShapes.forEach(([, kind], i) => assert.ok(result.stdout.includes(`${file}:${i + 3}  ${kind}`)));
  }
});

test("commits mode reads every added line, whatever it starts with, and one that only a merge adds", () => {
  const { dir, git } = repo();
  const at = (n) => `https://github.quillfeather-corp.com/${n}`;
  // Git's own marks around a file's diff, as a doc of a diff has them in its text.
  const lines = [
    `++ ${at(1)}`,
    "++ /dev/null",
    at(3),
    "++ b/bin/leak-check.test.mjs",
    at(5),
    "@@ -1 +90 @@",
    `-- ${at(7)}`,
  ];
  writeFileSync(join(dir, "README.md"), `base\n${lines.join("\n")}`);
  git("commit", "-q", "-am", "docs: tidy");
  const found = (result) =>
    [...result.stdout.matchAll(/README\.md:(\d+) {2}git host/g)].map(([, line]) => Number(line));
  assert.deepEqual(found(scanLast(dir)), [2, 4, 6, 8]);

  // Git takes a text with a zero byte in it, as all of UTF-16 has, for a binary file.
  writeFileSync(join(dir, "README.md"), `one\0\n${at(2)}\n`);
  git("commit", "-q", "-am", "docs: odd");
  assert.deepEqual(found(scanLast(dir)), [2]);
  writeFileSync(join(dir, "README.md"), Buffer.from(`\ufeffone\n${at(2)}\n`, "utf16le"));
  git("commit", "-q", "-am", "docs: odd too");
  assert.deepEqual(found(scanLast(dir)), [2]);
  writeFileSync(join(dir, "Serif.ttf"), `\0\x01\n${at(1)}\n`);
  git("add", ".");
  git("commit", "-q", "-m", "feat: a font");
  assert.equal(scanLast(dir).status, 0, "a font's bytes aren't text");
  writeFileSync(join(dir, "my shot.png"), `\0\x01\n${at(1)}\n`);
  git("add", ".");
  git("commit", "-q", "-m", "docs: a picture");
  assert.equal(scanLast(dir).status, 0, "nor a picture's with a space in its name");
  writeFileSync(join(dir, "Serif.ttf"), `\0\x01\nghp_${"aB3dE6gH9k".repeat(4)}\n`);
  git("commit", "-q", "-am", "feat: a font with a key in it");
  assert.equal(scanLast(dir).status, 1);
  git("reset", "-q", "--hard", "HEAD~5");

  git("checkout", "-q", "-b", "side", "HEAD~1");
  writeFileSync(join(dir, "side.md"), "side\n");
  git("add", ".");
  git("commit", "-q", "-m", "docs: side");
  git("merge", "-q", "--no-commit", "-");
  writeFileSync(join(dir, "README.md"), `merged\n++ ${at(2)}\n`);
  git("commit", "-q", "-am", "docs: merge");
  assert.deepEqual(found(scanLast(dir)), [2, 2, 4, 6, 8]);
});

test("outgoing pictures and videos are named once, even when removed before the push", () => {
  const { dir, git } = repo();
  for (const file of ["night shot.PNG", "clip.mov", "font.ttf", "design.svg"]) writeFileSync(join(dir, file), "one");
  git("add", ".");
  git("commit", "-qm", "add media");
  git("rm", "-q", "clip.mov");
  writeFileSync(join(dir, "night shot.PNG"), "two");
  git("commit", "-qam", "edit media");
  const result = spawnSync(process.execPath, [script, "commits", "HEAD~2..HEAD"], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 0);
  for (const file of ["night shot.PNG", "clip.mov", "design.svg"]) assert.equal(result.stdout.split(file).length, 2);
  assert.doesNotMatch(result.stdout, /font\.ttf/);
});

test("commits mode with a bad range is an error", () => {
  const { dir } = repo();
  const result = spawnSync(process.execPath, [script, "commits", "no-such-ref..HEAD"], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 2);
});

test("shapes from the review are caught: IP and single-word URL hosts, path tenants, tickets leading a branch", () => {
  const text = [
    "http://10.20.30.40:8080/jenkins",
    "http://jenkins:8080/job/x",
    "https://dev.azure.com/quillfeather/proj",
    "git switch -c QFP-4821-fix-login",
    "feature/QFP-4821_fix",
  ].join("\n");
  assert.deepEqual(
    scanText(text, "t").map((hit) => [hit.line, hit.kind, hit.match]),
    [
      [1, "IP host", "10.20.30.40"],
      [2, "single-word host", "jenkins"],
      [3, "tenant path", "dev.azure.com/quillfeather"],
      [4, "ticket id", "QFP-4821"],
      [5, "ticket id", "QFP-4821"],
    ],
  );
  const clean =
    "chrome://extensions, http://localhost:3000, http://127.0.0.1:5173, https://linear.app, https://linear.app/docs, http://x, http://host/path, GPL-3.0, MPL-2.0, CVE-2024-1234";
  assert.deepEqual(scanText(clean, "t"), []);
});

// Joined at runtime like the tokens above. It has no shape of its own, so only
// the name it's assigned to gives it away.
const FAKE_VALUE = ["q7Xk2mVb9", "Rt4Lw8Zc3Np6"].join("");

test("a secret's value is caught under the names it usually has, whatever leads or follows the key word", () => {
  const caught = [
    `OPENAI_API_KEY=${FAKE_VALUE}`,
    `export AWS_SECRET_ACCESS_KEY="${FAKE_VALUE}"`,
    `client_secret: ${FAKE_VALUE}`,
    `  "clientSecret": "${FAKE_VALUE}",`,
    `STRIPE_KEY=${FAKE_VALUE}`,
    `//registry.example/:_authToken=${FAKE_VALUE}`,
    `DB_PASSWORD='${FAKE_VALUE}'`,
    `api_key=${FAKE_VALUE}`,
    // The name says example, and the value is still a real one.
    `EXAMPLE_API_KEY=${FAKE_VALUE}`,
    // Words and a number are a plain name under a _KEY, and a passphrase here.
    "DB_PASSWORD=" + "quiet-otter-paints-fences-7",
  ];
  for (const line of caught)
    assert.deepEqual(
      scanText(line, "t").map((hit) => hit.kind),
      ["assigned secret"],
      line,
    );
  const clean = [
    "OPENAI_API_KEY=FAKE-TEST-KEY-1-not-a-real-secret",
    "AWS_SECRET_ACCESS_KEY=$DEPLOY_SECRET_FROM_THE_VAULT_2",
    "client_secret: read it from the vault in step 2",
    "const cache_key = buildTheCacheKeyForThisPage;",
    `monkey=${FAKE_VALUE}`,
    'const STORAGE_KEY = "docs-panel-open-state-v2";',
  ];
  assert.deepEqual(scanText(clean.join("\n"), "t"), []);
});

function scanLast(dir, denylist = join(tmpdir(), "no-such-denylist.txt")) {
  return spawnSync(process.execPath, [script, "commits", "HEAD~1..HEAD"], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, LEAK_CHECK_DENYLIST: denylist },
  });
}

test("commits mode checks who wrote and who committed, and passes the addresses this repo already shows", () => {
  const { dir, git } = repo();
  const commit = (author, committer) => {
    execFileSync("git", ["commit", "-q", "--allow-empty", "-m", "docs: tidy"], {
      cwd: dir,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Sam",
        GIT_AUTHOR_EMAIL: author,
        GIT_COMMITTER_NAME: "Sam",
        GIT_COMMITTER_EMAIL: committer,
      },
    });
    return git("rev-parse", "--short=7", "HEAD").trim();
  };
  const own = "test@example.com";

  let sha = commit("sam@quillfeather.co", own);
  let result = scanLast(dir);
  assert.equal(result.status, 1);
  assert.match(result.stdout, new RegExp(`${sha} author  email\n`));
  assert.doesNotMatch(result.stdout, /committer/);

  // Git makes up an address with no dot when none is set.
  sha = commit(own, "sam@quillfeather-laptop");
  result = scanLast(dir);
  assert.equal(result.status, 1);
  assert.match(result.stdout, new RegExp(`${sha} committer  email\n`));
  assert.doesNotMatch(result.stdout, /author/);

  for (const [author, committer] of [
    ["tommyxchow@gmail.com", "noreply@github.com"],
    ["noreply@anthropic.com", "Tommyxchow@gmail.com"],
    ["1+sam@users.noreply.github.com", own],
  ]) {
    commit(author, committer);
    assert.equal(scanLast(dir).status, 0, `${author}, ${committer}`);
  }
});

test("commits mode checks an author's name and address against the denylist", () => {
  const { dir, git } = repo();
  // A company-managed GitHub account carries the company in its name.
  git(
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "docs: tidy",
    "--author",
    "Sam <1+sam_quillfeather@users.noreply.github.com>",
  );
  assert.match(scanLast(dir, scratch("denylist.txt", DENYLIST)).stdout, /author  denylisted name\n/);
  git("commit", "-q", "--allow-empty", "-m", "docs: tidy", "--author", "Marisol Okafor <test@example.com>");
  assert.match(scanLast(dir, scratch("denylist.txt", DENYLIST)).stdout, /author  denylisted name\n/);
});

test("commits mode checks the path of a file a commit adds or changes, even an empty one, and not one it deletes", () => {
  const { dir, git } = repo();
  const denylist = scratch("denylist.txt", DENYLIST);
  mkdirSync(join(dir, "docs"));
  writeFileSync(join(dir, "docs", "quillfeather-setup.md"), "");
  git("add", ".");
  git("commit", "-q", "-m", "docs: add setup");
  const sha = git("rev-parse", "--short=7", "HEAD").trim();
  const result = scanLast(dir, denylist);
  assert.equal(result.status, 1);
  assert.match(result.stdout, new RegExp(`${sha} path  denylisted name\n`));
  assert.doesNotMatch(result.stdout, /quillfeather/);

  git("rm", "-q", "docs/quillfeather-setup.md");
  writeFileSync(join(dir, "icon@2x.png"), "");
  git("add", ".");
  git("commit", "-q", "-m", "docs: drop setup, add an icon");
  assert.equal(scanLast(dir, denylist).status, 0);
});

function clipboardSpy() {
  const dir = tempFolder("leak-check-clip-");
  const out = join(dir, "clipboard.txt");
  const spy = join(dir, "spy.mjs");
  writeFileSync(spy, `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(out)}, fs.readFileSync(0));\n`);
  return { out, env: JSON.stringify([process.execPath, spy]) };
}

test("copy puts a clean note on the clipboard without printing it", () => {
  const { out, env } = clipboardSpy();
  const note = "UPSTREAM NOTE 2026-12-06\nBased on: 2f115d6\n1. Clean item\n";
  const result = spawnSync(process.execPath, [script, "copy", scratch("note.txt", note)], {
    encoding: "utf8",
    env: { ...process.env, LEAK_CHECK_CLIPBOARD: env, LEAK_CHECK_DENYLIST: scratch("names", DENYLIST) },
  });
  assert.equal(result.status, 0);
  assert.equal(readFileSync(out, "utf8"), note);
  assert.match(result.stdout, /copied to the clipboard/);
  assert.doesNotMatch(result.stdout + result.stderr, /Clean item/);
});

test("a work copy needs names even when the note has no recognizable shape", () => {
  const { out, env } = clipboardSpy();
  const file = scratch("note.txt", "UPSTREAM NOTE\nlocal-only-marker\n");
  for (const denylist of [
    join(tmpdir(), "no-such-denylist.txt"),
    scratch("empty", ""),
    scratch("names", "  # none\n  "),
  ]) {
    const result = spawnSync(process.execPath, [script, "copy", file], {
      encoding: "utf8",
      env: { ...process.env, LEAK_CHECK_CLIPBOARD: env, LEAK_CHECK_DENYLIST: denylist },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /denylist/);
    assert.doesNotMatch(result.stdout + result.stderr, /local-only-marker/);
    assert.equal(existsSync(out), false);
  }
});

// The exact text a helper tried copy mode with on 2026-12-22, which replaced
// what the user had copied.
test("copy refuses non-notes without printing them or touching the clipboard", () => {
  const { out, env } = clipboardSpy();
  const text = "const cache_key = makeKey2(folder);\nconst row_key = keyOf(row1);\n";
  for (const body of [text, `${text}UPSTREAM NOTE 2026-12-06\n`]) {
    const result = spawnSync(process.execPath, [script, "copy", scratch("lk.txt", body)], {
      encoding: "utf8",
      env: { ...process.env, LEAK_CHECK_CLIPBOARD: env, LEAK_CHECK_DENYLIST: scratch("names", DENYLIST) },
    });
    assert.notEqual(result.status, 0);
    assert.equal(existsSync(out), false, "it wrote the clipboard");
    assert.match(result.stdout + result.stderr, /UPSTREAM NOTE/);
    assert.doesNotMatch(result.stdout + result.stderr, /cache_key/);
  }
});

test("copy refuses a note with a hit and never touches the clipboard", () => {
  const { out, env } = clipboardSpy();
  const denylist = scratch("denylist.txt", DENYLIST);
  const result = spawnSync(process.execPath, [script, "copy", scratch("note.txt", NOTE)], {
    encoding: "utf8",
    env: { ...process.env, LEAK_CHECK_CLIPBOARD: env, LEAK_CHECK_DENYLIST: denylist },
  });
  assert.equal(result.status, 1);
  assert.equal(existsSync(out), false);
  assert.match(result.stdout, /so nothing was copied/);
  assert.match(result.stdout, /denylisted name\n/);
  assert.doesNotMatch(result.stdout, /Marisol|Okafor/);
});

test("the checker runs as one file, with nothing else from the repo beside it", () => {
  const alone = join(tempFolder("leak-alone"), "leak-check.mjs");
  copyFileSync(script, alone);
  const env = { ...process.env, LEAK_CHECK_DENYLIST: `${alone}.none` };
  const clean = spawnSync(process.execPath, [alone], { input: "nothing private here", encoding: "utf8", env });
  assert.equal(clean.status, 0, clean.stderr);
  assert.equal(
    spawnSync(process.execPath, [alone], { input: `API_KEY=${FAKE_VALUE}`, encoding: "utf8", env }).status,
    1,
  );
});

test("the checker and Herdr call the same names secret", () => assert.equal(SECRET_NAME, NAME_IN_HERDR));

// Joined at runtime like the tokens above.
const MORE_KEYS = [
  ["Stripe key", ["sk", "live", "4eC39HqLyjWDarjtT1zdp7dc"].join("_")],
  ["Stripe key", ["rk", "test", "4eC39HqLyjWDarjtT1zdp7dc"].join("_")],
  ["npm token", `npm_${"aB3dE6gH9k".repeat(4).slice(0, 36)}`],
  ["Hugging Face token", `hf_${"aBcdEfgHik".repeat(4).slice(0, 34)}`],
  ["Google OAuth secret", ["GOCSPX", "aB3dE6gH9kaB3dE6gH9kaB3d"].join("-")],
  ["Linear key", ["lin", "api", "aB3dE6gH9k".repeat(4)].join("_")],
  ["bearer token", `Bearer ${"aB3dE6gH9k".repeat(3)}`],
  ["password in an address", `postgres://app:${"hunter2horse"}@db.example.com`],
  ["private key", ["-----BEGIN PGP", "PRIVATE KEY BLOCK-----"].join(" ")],
];

test("a key each service hands out is found, and a word that only looks like one isn't", () => {
  for (const [kind, key] of MORE_KEYS)
    assert.ok(
      scanText(`curl -H "x: ${key}" there`, "note").some((hit) => hit.kind === kind),
      kind,
    );
  for (const line of [
    "Authorization: Bearer $TOKEN",
    "a bearer token-that-is-only-words-here-now",
    "postgres://user:password@localhost/app",
    "https://user:$PASSWORD123@example.com",
    "npm_config_minimum_release_age=1440",
    "the hf_ and npm_ prefixes",
  ])
    assert.deepEqual(scanText(line, "note"), [], line);
});

test("a key that's found is never printed whole", () => {
  const dir = tempFolder("leak-check-hide-"),
    file = join(dir, "note.md");
  writeFileSync(file, `one\nexport GH_TOKEN=${FAKE_GITHUB} and again ${FAKE_GITHUB}\n`);
  const { stdout, stderr, status } = spawnSync(process.execPath, [script, file], { encoding: "utf8" });
  assert.equal(status, 1);
  assert.match(stdout, /:2 {2}GitHub token\n/);
  assert.ok(!(stdout + stderr).includes(FAKE_GITHUB.slice(6)), stdout);
});

test("a key right after a zero byte or a letter in a binary file is found", () => {
  const { dir, git } = repo();
  for (const before of ["\0", "\0L", "x\0\0"]) {
    writeFileSync(
      join(dir, "app.bin"),
      Buffer.from(`\0\x01${before}${FAKE_GITHUB}\0AKIA${FAKE_AWS.slice(4)}\0end\n`, "latin1"),
    );
    git("add", ".");
    git("commit", "-q", "-m", "feat: a program");
    const { stdout, status } = scanLast(dir);
    assert.equal(status, 1, JSON.stringify(before));
    assert.match(stdout, /GitHub token/);
    assert.match(stdout, /AWS key/);
  }
});
