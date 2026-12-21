// commits.mjs against real repos made here.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { commits, repoAt } from "./commits.mjs";
import { loadMod } from "../../test/fake-host.mjs";

const { dayOf } = await loadMod("../shared/activity.js"); // The page looks a day up by this name.

const root = mkdtempSync(join(tmpdir(), "commits-"));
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

  const found = await commits(NOW - 7 * DAY, [one, tree, join(one, "deep"), two, root, join(root, "gone")]);

  assert.equal(found.repos, 2);
  assert.deepEqual(await commits(NOW - 7 * DAY, [one, one.toUpperCase(), two]), found, "a path in another case is the same repo where the disk takes any");
  assert.deepEqual(found.days, { [dayOf(NOW - DAY)]: { one: 1 }, [dayOf(NOW - 2 * DAY)]: { one: 1 }, [dayOf(NOW - 3 * DAY)]: { two: 1 } });
});

test("a commit in two clones of one repo counts once", async () => {
  const from = repo("from"), clone = join(root, "clone");
  commit(from, "feat: one", NOW - DAY);
  git(root, ["clone", "-q", from, clone]);
  git(clone, ["config", "user.email", "me@example.test"]);
  assert.deepEqual(await commits(NOW - 7 * DAY, [from, clone]), { repos: 2, days: { [dayOf(NOW - DAY)]: { from: 1 } } });
});

test("a repo with no commits yet, or no email, has none and stops nothing", async () => {
  const empty = repo("empty"), other = repo("other");
  commit(other, "feat: one", NOW - DAY);
  assert.deepEqual((await commits(NOW - 7 * DAY, [empty, other])).days, { [dayOf(NOW - DAY)]: { other: 1 } });
});

test("two repos of one name are told apart by the folders around them", async () => {
  mkdirSync(join(root, "work")); mkdirSync(join(root, "own"));
  const all = ["work/site", "own/site", "own/app"].map(repo);
  for (const [i, folder] of all.entries()) commit(folder, `feat: ${i}`, NOW - DAY);
  assert.deepEqual((await commits(NOW - 7 * DAY, all)).days, { [dayOf(NOW - DAY)]: { "work/site": 1, "own/site": 1, app: 1 } });
  mkdirSync(join(root, "work/web")); mkdirSync(join(root, "own/web"));
  const deep = ["work/web/app", "own/web/app"].map(repo);
  for (const folder of deep) commit(folder, `fix: ${folder}`, NOW - DAY);
  assert.deepEqual((await commits(NOW - 7 * DAY, deep)).days, { [dayOf(NOW - DAY)]: { "work/web/app": 1, "own/web/app": 1 } }, "as far up as it takes");
});
