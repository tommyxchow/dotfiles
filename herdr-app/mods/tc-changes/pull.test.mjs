import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import { loadMod } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const { askPull, commitsAfter, isRef, pullBase, refsOf } = await loadMod("tc-changes/pull.js");

const PULL = { host: "github.com", repo: "Ada/Shop", number: 7, url: "https://github.com/Ada/Shop/pull/7" };
let top, git, inSource, shas;
const run = (cwd) => (args) =>
  new Promise((done) =>
    execFile(
      "git",
      ["-c", "user.name=Ada", "-c", "user.email=ada@example.com", "-c", "commit.gpgsign=false", ...args],
      { cwd, env: { ...process.env, GIT_CONFIG_GLOBAL: join(top, "none"), GIT_TERMINAL_PROMPT: "0" } },
      (error, stdout, stderr) => done({ code: error ? (error.code ?? 1) : 0, stdout, stderr }),
    ),
  );
const noGh = async () => ({ code: 1, stdout: "", stderr: "gh: command not found" });

before(async () => {
  top = tempFolder("pull-");
  await run(top)(["init", "-q", "-b", "main", "source"]);
  const source = join(top, "source");
  inSource = run(source);
  const commit = async (name, text) => {
    writeFileSync(join(source, name), text);
    await inSource(["add", name]);
    await inSource(["commit", "-qm", name]);
    return (await inSource(["rev-parse", "HEAD"])).stdout.trim();
  };
  const start = await commit("a.txt", "one\n");
  await inSource(["checkout", "-qb", "topic"]);
  const head = await commit("b.txt", "two\n");
  await inSource(["update-ref", "refs/pull/7/head", head]);
  await inSource(["checkout", "-q", "main"]);
  const main = await commit("c.txt", "three\n");
  await inSource(["merge", "-q", "--no-ff", "-m", "trial", "topic"]);
  await inSource(["update-ref", "refs/pull/7/merge", "HEAD"]);
  await inSource(["reset", "-q", "--hard", main]);
  await inSource(["branch", "-qD", "topic"]);
  shas = { start, head, main };
  // A checkout made before any of it, whose remote is the repo's own address, served from the folder beside it.
  await run(top)(["init", "-q", "-b", "main", "here"]);
  const here = run(join(top, "here"));
  await here(["remote", "add", "origin", "git@github.com:ada/shop.git"]);
  await here(["config", `url.${source}.insteadOf`, "git@github.com:ada/shop.git"]);
  // `remote -v` says the address it goes by, so this stands in for the real one.
  git = async (args) =>
    args[0] === "remote"
      ? { code: 0, stdout: `origin\t${"git@github.com:ada/shop.git"} (fetch) [blob:none]\norigin\tx (push)\n` }
      : here(args);
});

const answers = (pr, more = {}) => {
  const asked = [];
  const gh = async (args) => {
    asked.push(args);
    const path = args.find((arg) => arg.startsWith("repos/"));
    if (args[1] === "graphql") return more.graphql ?? { code: 1, stdout: "", stderr: "" };
    if (path.endsWith("/pulls/7")) return { code: 0, stdout: JSON.stringify(pr()) };
    const by = args.find((arg) => /^(?:head|base)=/.test(arg));
    return { code: 0, stdout: JSON.stringify(more[by] ?? []) };
  };
  return { gh, asked };
};
const about = (over = {}) => ({
  number: 7,
  title: "Two",
  body: "Words",
  base: { sha: shas.main, ref: "main", repo: { full_name: "Ada/Shop", default_branch: "main" } },
  head: { sha: shas.head, ref: "topic", repo: { full_name: "Ada/Shop" } },
  ...over,
});

test("a pull request that was never fetched compares from where it left its base, and moves no branch", async () => {
  const { gh } = answers(() => about()),
    refs = async () => (await git(["for-each-ref", "--format=%(refname)"])).stdout.trim().split("\n");
  const got = await pullBase(git, gh, PULL);
  assert.deepEqual([got.sha, got.to, got.facts.title], [shas.start, shas.head, "Two"]);
  assert.deepEqual(
    (await refs()).filter((ref) => !ref.startsWith(refsOf(PULL))),
    [],
  );
  assert.equal((await git(["symbolic-ref", "HEAD"])).stdout.trim(), "refs/heads/main");
  assert.equal((await git(["status", "--porcelain"])).stdout, "");
});

test("without gh it goes by git alone, from the trial merge GitHub keeps", async () => {
  const got = await pullBase(git, noGh, PULL);
  assert.deepEqual([got.sha, got.to, got.facts], [shas.start, shas.head, null]);
});

test("what's here already isn't fetched again, and one that's gone says so", async () => {
  await pullBase(git, noGh, PULL);
  const asked = [],
    seen = async (args) => (asked.push(args.join(" ")), git(args));
  await pullBase(seen, answers(() => about()).gh, PULL);
  assert.equal(asked.filter((args) => args.includes("fetch")).length, 0);
  await assert.rejects(
    pullBase(git, noGh, { ...PULL, number: 8 }),
    /Couldn't get pull request #8: couldn't find remote ref/,
  );
  await assert.rejects(pullBase(git, noGh, { ...PULL, repo: "Ada/Other" }), /no remote for Ada\/Other/);
});

test("a stack has the one below and those above, and when the text was last edited", async () => {
  const { gh, asked } = answers(
    () => about({ base: { sha: shas.main, ref: "part-1", repo: { full_name: "Ada/Shop", default_branch: "main" } } }),
    {
      "head=Ada:part-1": [{ number: 6, title: "One" }],
      "base=topic": [{ number: 8, title: "Three" }, { number: "x" }],
      graphql: {
        code: 0,
        stdout: JSON.stringify({
          data: {
            repository: { pullRequest: { createdAt: "2026-01-01T00:00:00Z", lastEditedAt: "2026-01-02T00:00:00Z" } },
          },
        }),
      },
    },
  );
  const facts = await askPull(gh, PULL);
  assert.deepEqual([facts.below, facts.above], [{ number: 6, title: "One" }, [{ number: 8, title: "Three" }]]);
  assert.equal(facts.editedAt, Date.parse("2026-01-02T00:00:00Z"));
  assert.ok(asked.every((args) => args[args.indexOf("--hostname") + 1] === "github.com"));
});

test("a branch or a commit that isn't one never gets into a command", async () => {
  for (const name of ["--upload-pack=x", "a..b", "a b", "a:b", "", "a/.b", "a.lock", "a\nb", "@{u}x*", 7])
    assert.equal(isRef(name), false, String(name));
  for (const name of ["main", "ada/part-1", "release/1.2", "feat_ü"]) assert.equal(isRef(name), true, name);
  const bad = answers(() => about({ base: { sha: shas.main, ref: "--upload-pack=touch x", repo: {} } }));
  assert.equal(await askPull(bad.gh, PULL), null);
  assert.equal(await askPull(answers(() => about({ head: { sha: "HEAD", ref: "x" } })).gh, PULL), null);
});

test("the commits that came after a list are counted", async () => {
  await pullBase(git, noGh, PULL);
  const range = { sha: shas.start, to: shas.head };
  assert.equal(await commitsAfter(git, range, 0), 1);
  assert.equal(await commitsAfter(git, range, Date.now() + 60000), 0);
});
