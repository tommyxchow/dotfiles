// week.mjs against real repos made here.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoAt, week } from "./week.mjs";

const root = mkdtempSync(join(tmpdir(), "week-"));
after(() => rmSync(root, { recursive: true, force: true }));
const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (folder, args, more = {}) => execFileSync("git", ["-C", folder, ...args], { env: { ...env, ...more }, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const NOW = Date.now(), DAY = 86_400_000, at = (ms) => new Date(ms).toISOString();
function commit(folder, words, when, email = "me@example.test") {
  git(folder, ["-c", `user.email=${email}`, "-c", "user.name=x", "commit", "--allow-empty", "-m", words], { GIT_AUTHOR_DATE: at(when), GIT_COMMITTER_DATE: at(NOW) });
}
function repo(name) {
  const folder = join(root, name);
  mkdirSync(folder);
  git(folder, ["init", "-q", "-b", "main"]);
  git(folder, ["config", "user.email", "me@example.test"]);
  return folder;
}

test("it counts your commits on every branch once, whatever folder of the repo it's given", async () => {
  const one = repo("one"), two = repo("two"), tree = join(root, "one-tree");
  commit(one, "feat: first", NOW - DAY);
  commit(one, "feat: theirs", NOW - DAY, "them@example.test");
  commit(one, "feat: long ago", NOW - 30 * DAY); // Made then and only rebased today.
  git(one, ["worktree", "add", "-q", "-b", "side", tree]);
  commit(tree, "feat: second", NOW - 2 * DAY);
  commit(one, "feat: second", NOW - 2 * DAY); // The same one, rebased onto main.
  commit(two, "fix: other repo", NOW - 3 * DAY);
  mkdirSync(join(one, "deep"));
  assert.equal(repoAt(tree).repo, repoAt(join(one, "deep")).repo);

  const found = await week(NOW - 7 * DAY, [one, tree, join(one, "deep"), two, root, join(root, "gone")]);

  assert.equal(found.repos, 2);
  assert.deepEqual(await week(NOW - 7 * DAY, [one, one.toUpperCase(), two]), found, "a path in another case is the same repo where the disk takes any");
  assert.deepEqual(found.times.map((ms) => Math.round((NOW - ms) / DAY)), [3, 2, 1]);
});

test("a commit in two clones of one repo counts once", async () => {
  const from = repo("from"), clone = join(root, "clone");
  commit(from, "feat: one", NOW - DAY);
  git(root, ["clone", "-q", from, clone]);
  git(clone, ["config", "user.email", "me@example.test"]);
  const found = await week(NOW - 7 * DAY, [from, clone]);
  assert.deepEqual([found.repos, found.times.length], [2, 1]);
});

test("a repo with no commits yet, or no email, has none and stops nothing", async () => {
  const empty = repo("empty"), other = repo("other");
  commit(other, "feat: one", NOW - DAY);
  assert.deepEqual((await week(NOW - 7 * DAY, [empty, other])).times.length, 1);
});
