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
const git = (folder, args, more = {}) =>
  execFileSync("git", ["-C", folder, ...args], {
    env: { ...env, ...more },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
const NOW = Date.now(),
  DAY = 86_400_000,
  at = (ms) => new Date(ms).toISOString();
function commit(folder, words, when, email = "me@example.test") {
  git(folder, ["-c", `user.email=${email}`, "-c", "user.name=x", "commit", "--allow-empty", "-m", words], {
    GIT_AUTHOR_DATE: at(when),
    GIT_COMMITTER_DATE: at(NOW),
  });
}
// The branch's last commit made again on this folder's branch, as a rebase does, with an ID of its own.
function rebased(folder, branch) {
  commit(folder, "chore: theirs meanwhile", NOW - DAY, "them@example.test");
  git(folder, ["-c", "user.name=x", "cherry-pick", "--allow-empty", branch]);
  assert.notEqual(git(folder, ["rev-parse", "HEAD"]), git(folder, ["rev-parse", branch]));
}
function repo(name) {
  const folder = join(root, name);
  mkdirSync(folder);
  git(folder, ["init", "-q", "-b", "main"]);
  git(folder, ["config", "user.email", "me@example.test"]);
  return folder;
}

test("it counts your commits on every branch once, whatever folder of the repo it's given", async () => {
  const one = repo("one"),
    two = repo("two"),
    tree = join(root, "one-tree");
  commit(one, "feat: first", NOW - DAY);
  commit(one, "feat: theirs", NOW - DAY, "them@example.test");
  commit(one, "feat: long ago", NOW - 30 * DAY); // Made then and only rebased today.
  git(one, ["worktree", "add", "-q", "-b", "side", tree]);
  commit(tree, "feat: second", NOW - 2 * DAY);
  rebased(one, "side"); // The same one, on main too.
  commit(two, "fix: other repo", NOW - 3 * DAY);
  mkdirSync(join(one, "deep"));
  assert.equal(repoAt(tree).repo, repoAt(join(one, "deep")).repo);

  const found = await commits(NOW - 7 * DAY, [one, tree, join(one, "deep"), two, root, join(root, "gone")]);

  assert.equal(found.repos, 2);
  assert.deepEqual(
    await commits(NOW - 7 * DAY, [one, one.toUpperCase(), two]),
    found,
    "a path in another case is the same repo where the disk takes any",
  );
  assert.deepEqual(found.days, {
    [dayOf(NOW - DAY)]: { one: 1 },
    [dayOf(NOW - 2 * DAY)]: { one: 1 },
    [dayOf(NOW - 3 * DAY)]: { two: 1 },
  });
});

test("one rebased in another clone counts once, though its ID is new", async () => {
  const from = repo("before"),
    clone = join(root, "after");
  commit(from, "feat: start", NOW - 30 * DAY);
  git(root, ["clone", "-q", from, clone]);
  git(clone, ["config", "user.email", "me@example.test"]);
  git(from, ["checkout", "-q", "-b", "side"]);
  commit(from, "feat: one", NOW - DAY);
  git(clone, ["fetch", "-q", "origin", "side"]);
  rebased(clone, "FETCH_HEAD");
  git(clone, ["update-ref", "-d", "refs/remotes/origin/side"]); // Gone from GitHub since, so only the new one is there.
  assert.deepEqual((await commits(NOW - 7 * DAY, [from, clone])).days, { [dayOf(NOW - DAY)]: { before: 1 } });
});

test("one amended in a shallow clone counts once, though that clone's history starts elsewhere", async () => {
  const from = repo("deep-one"),
    clone = join(root, "shallow");
  commit(from, "feat: start", NOW - 30 * DAY);
  commit(from, "feat: one", NOW - DAY);
  git(root, ["clone", "-q", "--depth", "1", `file://${from.replace(/\\/g, "/").replace(/^(?!\/)/, "/")}`, clone]);
  git(clone, ["config", "user.email", "me@example.test"]);
  git(clone, ["-c", "user.name=x", "commit", "-q", "--amend", "--allow-empty", "--no-edit"]);
  assert.deepEqual((await commits(NOW - 7 * DAY, [from, clone])).days, { [dayOf(NOW - DAY)]: { "deep-one": 1 } });
});

test("a line Git words oddly stops no other repo's count", async () => {
  const odd = repo("odd"),
    fine = repo("plain");
  commit(odd, "feat: pasted\u2028words", NOW - DAY);
  commit(fine, "feat: one", NOW - DAY);
  git(odd, ["config", "log.showSignature", "true"]);
  assert.deepEqual((await commits(NOW - 7 * DAY, [odd, fine])).days, { [dayOf(NOW - DAY)]: { odd: 1, plain: 1 } });
});

test("a repo with no commits yet, or no email, has none and stops nothing", async () => {
  const empty = repo("empty"),
    other = repo("other");
  commit(other, "feat: one", NOW - DAY);
  assert.deepEqual((await commits(NOW - 7 * DAY, [empty, other])).days, { [dayOf(NOW - DAY)]: { other: 1 } });
});
