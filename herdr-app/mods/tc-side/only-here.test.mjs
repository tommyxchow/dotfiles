import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { isOnlyHere, onHome, saysOf, whyOf } = await loadMod("tc-side/only-here.js");
const lines = (...files) => ({ state: "lines", name: "dotfiles", files: files.slice(0, 3), changed: files.length }),
  commits = (count) => ({ state: "push", name: "dotfiles", count });
host.reset({ window: { platform: "windows" } });

test("a row says what it is in words, and less where there's less room", () => {
  assert.deepEqual(saysOf(lines("src/nav.js")), ["nav.js changed in dotfiles", "nav.js changed", "1 file changed"]);
  assert.equal(saysOf(lines(".claude/settings.json"))[0], "Claude settings changed in dotfiles");
  assert.equal(saysOf(lines("app/settings.json"))[1], "settings.json changed");
  assert.deepEqual(saysOf(lines("a", "b", "c", "d")), ["4 files changed in dotfiles", "4 files changed"]);
  assert.deepEqual(saysOf(commits(1)), ["1 commit in dotfiles", "1 commit"]);
  // Kept since before the script gave the names.
  assert.equal(saysOf({ state: "lines", name: "dotfiles" })[0], "Changes in dotfiles");
  assert.deepEqual(onHome(lines("nav.js")), { name: "nav.js changed in dotfiles", says: "not committed" });
  assert.deepEqual(onHome(commits(3)), { name: "3 commits in dotfiles", says: "to push" });
});

test("its card says why it's listed and who should save it", () => {
  assert.equal(
    whyOf(lines("settings.json"), [], "HQ"),
    "It isn't in a commit yet, so a push leaves it out and this PC has the only copy. HQ works in this folder and should commit it.",
  );
  assert.equal(
    whyOf(lines("a", "b", "c", "d", "e"), ["nav", "menu"], "nav"),
    "a, b, c and 2 more. They aren't in a commit yet, so a push leaves them out and this PC has the only copy. One of the sessions that share this folder should commit them.",
  );
  assert.equal(
    whyOf(commits(2), ["nav"], "nav"),
    "They aren't on GitHub yet, so this PC has the only copy. nav works in this folder and should push them.",
  );
  assert.match(whyOf(lines("a", "b"), [], null), /^a and b\. .*No session is open there, so ask one to commit them\.$/);
  // One just started has no name yet.
  assert.match(
    whyOf(commits(1), [undefined, undefined]),
    /One of the sessions that share this folder should push it\.$/,
  );
  assert.match(whyOf(commits(1), ["nav", undefined], "nav"), /One of the sessions that share this folder/);
  assert.match(whyOf(commits(1), [undefined]), /The session in this folder should push it\.$/);
});

test("one that's landing in another branch or has a page on GitHub says how it stands instead", () => {
  assert.equal(isOnlyHere({ state: "joined" }), false);
  assert.equal(isOnlyHere({ state: "push", url: "https://github.com/a/b/pull/1" }), false);
  assert.equal(isOnlyHere(commits(1)), true);
});
