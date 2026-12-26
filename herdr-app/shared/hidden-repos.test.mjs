import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { hiddenRepos, hideRepo, isHidden, isUnsaved, readHidden, repoName, saveHidden, showRepo } =
  await loadMod("../shared/hidden-repos.js");
const kept = (list) => host.reset({ shared: { "tc.repos.hidden": list } });

test("a repo is hidden by its name, with as much of its address as was written", () => {
  for (const [list, hidden] of [
    [["shop"], true],
    [["Me/Shop"], true],
    [["github.com/me/shop.git"], true],
    [["you/shop"], false],
    [["op"], false],
    [[""], false],
    [[], false],
  ]) {
    kept(list);
    assert.equal(isHidden("github.com/me/shop"), hidden, JSON.stringify(list));
  }
  kept(["app"]);
  assert.ok(isHidden("/code/app/.git"), "one with no address goes by its folder");
  assert.equal(repoName("github.com/me/shop"), "shop");
});

// The file with `text` in it, where `fails` says why the next write doesn't go through.
function file(text, fails = () => null) {
  const its = { text, said: [] };
  host.reset({
    notify: ({ title, body }) => its.said.push(title, body),
    readTextFile: async () => its.text,
    writeTextFile: async (_path, to, was) => {
      const why = fails(its);
      if (why) throw new Error(why);
      assert.equal(was, its.text);
      its.text = to;
    },
  });
  return its;
}

test("a press hides one at once, and the sidebar saves it after the menu has closed", async () => {
  const its = file('["billing"]');
  await readHidden();
  hideRepo("github.com/me/shop");
  assert.deepEqual([hiddenRepos(), isUnsaved()], [["billing", "me/shop"], true]);
  await readHidden();
  assert.deepEqual(hiddenRepos(), ["billing", "me/shop"], "a look at the file before that doesn't bring it back");
  await saveHidden();
  assert.deepEqual([JSON.parse(its.text), isUnsaved()], [["billing", "me/shop"], false]);
  showRepo("billing");
  await saveHidden();
  assert.deepEqual([JSON.parse(its.text), hiddenRepos()], [["me/shop"], ["me/shop"]]);
});

test("a list a session wrote meanwhile is read again, so neither loses the other's", async () => {
  let writes = 0;
  const its = file('["billing"]', (its) => {
    if (writes++) return null;
    its.text = '["billing", "old-site"]';
    return "it changed";
  });
  await readHidden();
  hideRepo("github.com/me/shop");
  await saveHidden();
  assert.deepEqual(JSON.parse(its.text), ["billing", "old-site", "me/shop"]);
});

test("an empty list, and one a Windows program wrote, are read like any other", async () => {
  file('\uFEFF["billing"]');
  await readHidden();
  assert.deepEqual(hiddenRepos(), ["billing"]);
  const its = file("\n");
  hideRepo("github.com/me/shop");
  await saveHidden();
  assert.deepEqual(JSON.parse(its.text), ["me/shop"]);
});

test("one that can't be saved comes back, and says so", async () => {
  file('["billing"]', () => "the disk is full");
  await readHidden();
  hideRepo("github.com/me/shop");
  await saveHidden();
  assert.deepEqual([hiddenRepos(), isUnsaved()], [["billing"], false]);

  const broken = file("billing, shop");
  host.state.shared["tc.repos.hidden"] = ["billing"];
  hideRepo("github.com/me/shop");
  await saveHidden();
  assert.deepEqual([hiddenRepos(), broken.text], [["billing"], "billing, shop"]);
  assert.equal(broken.said[0], "Couldn't hide shop's pull requests");
  assert.match(broken.said[1], /herdr-hidden-repos\.json/);
});
