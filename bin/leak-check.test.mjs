// Tests for leak-check. Run: node --test bin/leak-check.test.mjs
// Every company, person, host, and token below is made up. leak-check skips
// this file's added lines when it scans commits, since they are planted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scanText } from "./leak-check.mjs";

const script = fileURLToPath(new URL("./leak-check.mjs", import.meta.url));

// Fake tokens are joined at runtime so the literal never sits in this file,
// where GitHub's push protection would take it for a real one.
const FAKE_GITHUB = ["ghp", "Q7f2kLm9Xp3RtV8wYz1BcD4eFgH6jK0nMsAa"].join("_");
const FAKE_SLACK = ["xoxb", "2840193847", "5839201938", "QfAbCdEfGhIjKlMn"].join("-");
const FAKE_AWS = ["AKIA", "Q4FZ7XK2MW9TB3NP"].join("");

// A note shaped like docs/upstream.md's, with one planted identifier per
// line from 3 on. Each entry is [line, kind, the text it must catch].
const PLANTED = [
  ["   Change: clone from https://github.quillfeather-corp.com/platform/dotfiles first.", "git host", "github.quillfeather-corp.com"],
  ["   Why: the runbook at https://wiki.qfcorp.net/display/ENG/agents says so.", "unlisted URL host", "wiki.qfcorp.net"],
  ["   Change: name the branch QFP-4821 like the tracker does.", "ticket id", "QFP-4821"],
  ["   Why: m.okafor@quillfeather.co asked for it.", "email", "m.okafor@quillfeather.co"],
  ["   Change: post the summary in #qf-platform-help when done.", "chat channel", "#qf-platform-help"],
  ["   Why: Marisol Okafor reviews every agent change.", "denylisted name", "Marisol Okafor"],
  ["   Change: run brannock lint before the push.", "denylisted name", "brannock"],
  [`   File: .claude/settings.json with GH_TOKEN=${FAKE_GITHUB}`, "GitHub token", FAKE_GITHUB],
  [`   Change: the bot uses ${FAKE_SLACK} to post.`, "Slack token", FAKE_SLACK],
  ["   Why: CI pulls with git@git.qfcorp.net:infra/tools.git over SSH.", "git host", "git.qfcorp.net"],
  ["   Change: link tickets on quillfeather.atlassian.net from the PR body.", "tenant host", "quillfeather.atlassian.net"],
  ["   Why: the cache lives on build-cache.qf.internal behind the VPN.", "private host", "build-cache.qf.internal"],
  [`   Change: export AWS_ACCESS_KEY_ID=${FAKE_AWS} for the deploy step.`, "AWS key", FAKE_AWS],
  ["   Why: mirrors from qfplatform.ghe.com run nightly.", "git host", "qfplatform.ghe.com"],
];

const DENYLIST = "# made-up work names\nQuillfeather\nMarisol Okafor\nBrannock\n";

const NOTE = ["UPSTREAM NOTE 2026-12-06", "Based on: 2f115d6", ...PLANTED.map(([line]) => line), "Left out: 2 work-specific ideas", ""].join("\n");

function scratch(name, text) {
  const dir = mkdtempSync(join(tmpdir(), "leak-check-"));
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
    assert.match(result.stdout, new RegExp(`note\\.txt:${lineNo}  ${kind}: ${match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\n`), `line ${lineNo}: ${kind}`);
  });
  assert.ok(PLANTED.length >= 12);
  assert.equal(new Set(PLANTED.map(([, kind]) => kind)).size >= 10, true);
});

test("without the denylist, the names it would add are not reported, and the shapes still are", () => {
  const hits = scanText(NOTE, "note");
  assert.equal(hits.some((hit) => hit.kind === "denylisted name"), false);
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
    "token = \"terminal_title_stripped\"",
    "session.shell(2, \"cat .env\", \"SECRET=FAKE-not-a-real-secret\");",
    "Hosts like github.example.com and api.example stay reserved for docs.",
    "Push to gitlab.com or bitbucket.org, read pnpm.io and nextjs.org.",
  ].join("\n");
  assert.deepEqual(scanText(clean, "clean"), []);
});

test("a denylisted name matches as a whole word in any case, never inside another word", () => {
  const denylist = scratch("denylist.txt", DENYLIST);
  const result = run([], { input: "QUILLFEATHER's build\nquillfeathered prose\nBrannock-based\n", denylist });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /stdin:1  denylisted name: QUILLFEATHER/);
  assert.doesNotMatch(result.stdout, /stdin:2/);
  assert.match(result.stdout, /stdin:3  denylisted name: Brannock/);
  assert.match(result.stdout, /denylist: 3 names/);
  assert.doesNotMatch(result.stdout, /made-up work names/);
});

test("clean input exits 0 and says no denylist was loaded", () => {
  const result = run([], { input: "Nothing here but github.com.\n" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /clean \(stdin, denylist: none\)/);
});

test("a missing file is an error, not a clean result", () => {
  const result = run([join(tmpdir(), "no-such-note.txt")]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /leak-check:/);
});

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "leak-check-repo-"));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "test");
  writeFileSync(join(dir, "README.md"), "base\n");
  git("add", ".");
  git("commit", "-q", "-m", "base");
  return { dir, git };
}

test("commits mode reports a leak in a message and in an added line, with sha and file line", () => {
  const { dir, git } = repo();
  writeFileSync(join(dir, "README.md"), "base\nclone https://github.quillfeather-corp.com/x\n");
  git("commit", "-q", "-am", "docs: follow QFP-4821");
  const sha = git("rev-parse", "--short=7", "HEAD").trim();
  const result = spawnSync(process.execPath, [script, "commits", "HEAD~1..HEAD"], { cwd: dir, encoding: "utf8", env: { ...process.env, LEAK_CHECK_DENYLIST: join(tmpdir(), "no-such-denylist.txt") } });
  assert.equal(result.status, 1);
  assert.match(result.stdout, new RegExp(`${sha} message:1  ticket id: QFP-4821`));
  assert.match(result.stdout, new RegExp(`${sha} README\\.md:2  git host: github\\.quillfeather-corp\\.com`));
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
  const result = spawnSync(process.execPath, [script, "commits", "HEAD~1..HEAD"], { cwd: dir, encoding: "utf8", env: { ...process.env, LEAK_CHECK_DENYLIST: join(tmpdir(), "no-such-denylist.txt") } });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /denylist file: denylist\.txt/);
  assert.doesNotMatch(result.stdout, /quillfeather/);
});

test("commits mode skips this test file's planted lines and nothing else", () => {
  const { dir, git } = repo();
  execFileSync("git", ["-C", dir, "checkout", "-q", "-b", "work"]);
  const bin = join(dir, "bin");
  execFileSync("git", ["-C", dir, "rm", "-q", "README.md"]);
  writeFileSync(join(dir, "README.md"), "base\n");
  execFileSync(process.platform === "win32" ? "cmd" : "mkdir", process.platform === "win32" ? ["/c", "mkdir", bin] : ["-p", bin]);
  writeFileSync(join(bin, "leak-check.test.mjs"), "const host = 'https://github.quillfeather-corp.com';\n");
  writeFileSync(join(bin, "other.mjs"), "const host = 'https://github.quillfeather-corp.com';\n");
  git("add", ".");
  git("commit", "-q", "-m", "test: plant");
  const result = spawnSync(process.execPath, [script, "commits", "HEAD~1..HEAD"], { cwd: dir, encoding: "utf8", env: { ...process.env, LEAK_CHECK_DENYLIST: join(tmpdir(), "no-such-denylist.txt") } });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /bin\/other\.mjs:1/);
  assert.doesNotMatch(result.stdout, /bin\/leak-check\.test\.mjs/);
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
  const clean = "chrome://extensions, http://localhost:3000, http://127.0.0.1:5173, https://linear.app, https://linear.app/docs, http://x, http://host/path, GPL-3.0, MPL-2.0, CVE-2024-1234";
  assert.deepEqual(scanText(clean, "t"), []);
});

function clipboardSpy() {
  const dir = mkdtempSync(join(tmpdir(), "leak-check-clip-"));
  const out = join(dir, "clipboard.txt");
  const spy = join(dir, "spy.mjs");
  writeFileSync(spy, `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(out)}, fs.readFileSync(0));\n`);
  return { out, env: JSON.stringify([process.execPath, spy]) };
}

test("copy puts a clean note on the clipboard and prints it", () => {
  const { out, env } = clipboardSpy();
  const note = "UPSTREAM NOTE 2026-12-06\nBased on: 2f115d6\n1. Clean item\n";
  const result = spawnSync(process.execPath, [script, "copy", scratch("note.txt", note)], {
    encoding: "utf8",
    env: { ...process.env, LEAK_CHECK_CLIPBOARD: env, LEAK_CHECK_DENYLIST: join(tmpdir(), "no-such-denylist.txt") },
  });
  assert.equal(result.status, 0);
  assert.equal(readFileSync(out, "utf8"), note);
  assert.match(result.stdout, /1\. Clean item\nleak-check: clean \(denylist: none\), copied to the clipboard/);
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
  assert.match(result.stdout, /denylisted name: Marisol Okafor/);
});
