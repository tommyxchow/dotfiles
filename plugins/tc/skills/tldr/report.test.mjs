// report.mjs in a real checkout of a made-up repo, with no gh to ask, so it goes by git alone and by what an earlier start left.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";

const REPORT = fileURLToPath(new URL("report.mjs", import.meta.url)),
  URL_OF = "https://github.com/ada/shop/pull/7";
const SETTINGS = {
  "user.name": "t",
  "user.email": "t@example.com",
  "commit.gpgsign": "false",
  "core.autocrlf": "false",
};
let env, source, work, home;
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
const report = (...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [REPORT, ...args], {
    cwd: work,
    env,
    encoding: "utf8",
  });
  return { status, stdout, stderr };
};
const kept = (end = ".json") => join(home, ".local/state/tldr/reports", `ada-shop-7${end}`),
  draft = () => JSON.parse(readFileSync(kept(".draft.json"), "utf8")),
  fill = (over) => writeFileSync(kept(".draft.json"), JSON.stringify({ ...draft(), ...over }));
const WORDS = {
  what: "A bill's total is right to the cent.",
  risk: { level: "low", why: "Hardly anyone would notice." },
  parts: [{ title: "Round once", says: "It rounds at the end.", risk: "low", files: ["bill.js"] }],
  left: [{ why: "Made by a program", files: ["made/"] }],
};
const put = (path, words, says) => {
  mkdirSync(join(source, "made"), { recursive: true });
  writeFileSync(join(source, path), words);
  git(source, "add", path);
  git(source, "commit", "-qm", says);
};
before(() => {
  const top = tempFolder("report-");
  [source, work, home] = ["source", "work", "home"].map((name) => {
    mkdirSync(join(top, name));
    return join(top, name).replaceAll("\\", "/");
  });
  const { GIT_DIR: _dir, GIT_WORK_TREE: _tree, GIT_INDEX_FILE: _index, ...rest } = process.env,
    settings = Object.entries(SETTINGS);
  // The checkout is of a repo on GitHub, and what would sign in there reads the made-up one instead.
  writeFileSync(join(top, "ssh.sh"), 'exec git upload-pack "$MADE_UP"\n');
  env = {
    ...rest,
    HOME: home,
    MADE_UP: source,
    GIT_SSH_COMMAND: `sh "${join(top, "ssh.sh").replaceAll("\\", "/")}"`,
    GIT_SSH_VARIANT: "simple",
    GH_TOKEN: "",
    GH_CONFIG_DIR: join(top, "no-gh"),
    GH_HOST: "gh.invalid",
    HTTPS_PROXY: "http://127.0.0.1:9",
    GIT_CONFIG_GLOBAL: join(top, "none"),
    GIT_CONFIG_COUNT: String(settings.length),
    ...Object.fromEntries(
      settings.flatMap(([key, value], i) => [
        [`GIT_CONFIG_KEY_${i}`, key],
        [`GIT_CONFIG_VALUE_${i}`, value],
      ]),
    ),
  };
  git(source, "init", "-q", "-b", "main");
  put("bill.js", "one\n", "start");
  git(work, "clone", "-q", "ssh://github.com/ada/shop.git", ".");
  git(source, "switch", "-qc", "topic");
  put("bill.js", "one\ntwo\n", "feat: bills round once");
  put("made/a.js", "made\n", "make it");
  git(source, "update-ref", "refs/pull/7/head", "HEAD");
});

test("start gives git's own files and an empty draft, and moves nothing in the checkout", () => {
  const was = git(work, "rev-parse", "HEAD"),
    { status, stdout, stderr } = report("start", URL_OF);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /2 changed files, by git:\nM \+1 -0 bill\.js\nA \+1 -0 made\/a\.js/);
  assert.equal(draft().commit, git(source, "rev-parse", "topic"));
  assert.equal(git(work, "rev-parse", "HEAD"), was);
  assert.equal(git(work, "status", "--porcelain"), "");
  assert.equal(git(work, "branch", "--format=%(refname)"), "refs/heads/main");
});

test("save turns down one that misses a file, and keeps the draft", () => {
  fill({ ...WORDS, left: [] });
  const { status, stderr } = report("save", URL_OF);
  assert.equal(status, 1);
  assert.match(stderr, /made\/a\.js/);
  assert.ok(!existsSync(kept()) && existsSync(kept(".draft.json")));
});

test("save keeps one that holds, where Changes reads it", () => {
  fill(WORDS);
  const { status, stderr } = report("save", URL_OF);
  assert.equal(status, 0, stderr);
  assert.equal(JSON.parse(readFileSync(kept(), "utf8")).what, WORDS.what);
  assert.ok(!existsSync(kept(".draft.json")));
});

test("a later start keeps the words and names what changed", () => {
  put("bill.js", "one\ntwo\nthree\n", "once more");
  git(source, "update-ref", "refs/pull/7/head", "HEAD");
  const { status, stdout, stderr } = report("start", URL_OF);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /files changed since: 1 \(Round once\)/);
  assert.equal(draft().what, WORDS.what);
  assert.equal(draft().commit, git(source, "rev-parse", "topic"));
});

test("a kept one that no longer passes still gives its words back", () => {
  writeFileSync(kept(), JSON.stringify({ ...JSON.parse(readFileSync(kept(), "utf8")), what: "word ".repeat(200) }));
  const { status, stdout, stderr } = report("start", URL_OF);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /no longer passes/);
  assert.match(draft().what, /^word word/);
});

test("any other address, or none, only says how to use it", () => {
  for (const args of [["start"], ["start", "https://example.com/x"], ["start", `${URL_OF}\nrm`], ["read", URL_OF]])
    assert.equal(report(...args).status, 2, args.join(" "));
});
