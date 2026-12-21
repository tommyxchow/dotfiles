// node --test herdr-app/mods/tc-changes/plan.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";
import { labelPath } from "../../shared/plan-file.js";

const { namesCheckout, planProgress, planCount } = await loadMod("tc-changes/plan.js");

const home = "C:\\Users\\Tommy";

test("a label's ~ path opens under this computer's home folder", () => {
  assert.equal(labelPath("~/.claude/plans/nav-flicker.md", home), "C:\\Users\\Tommy/.claude/plans/nav-flicker.md");
  assert.equal(labelPath("C:/Users/Tommy/.claude/plans/nav-flicker.md", home), "C:/Users/Tommy/.claude/plans/nav-flicker.md");
});

test("a label written from Git Bash opens as a Windows path, and another machine's stays as written", () => {
  assert.equal(labelPath("/c/Users/Tommy/.claude/plans/nav-flicker.md", home), "C:/Users/Tommy/.claude/plans/nav-flicker.md");
  assert.equal(labelPath("/home/tommy/.claude/plans/nav-flicker.md", "/home/tommy"), "/home/tommy/.claude/plans/nav-flicker.md");
  assert.equal(labelPath("~/.claude/plans/nav-flicker.md", home, true), "~/.claude/plans/nav-flicker.md");
});

test("an empty or removed label names no plan", () => {
  assert.equal(labelPath("", home), null);
  assert.equal(labelPath(undefined, home), null);
});

test("a plan names a checkout by its path in any spelling Windows and Git Bash use", () => {
  const checkout = { root: "C:/Users/Tommy/Developer/review-demo-tmp", home, branch: "main" };
  assert.equal(namesCheckout("Test worker in ~/Developer/review-demo-tmp is blocked.", checkout), true);
  assert.equal(namesCheckout("cd C:\\Users\\Tommy\\Developer\\review-demo-tmp && ls", checkout), true);
  assert.equal(namesCheckout("cd /c/Users/Tommy/Developer/review-demo-tmp", checkout), true);
});

test("a plan naming a sibling folder doesn't count as naming this checkout", () => {
  const checkout = { root: "C:/Users/Tommy/Developer/dotfiles", home, branch: "main" };
  assert.equal(namesCheckout("Work fork lives in ~/Developer/dotfiles-work.", checkout), false);
});

test("a worktree is named by its folder or its own branch, but not by main", () => {
  const worktree = { root: "C:/Users/Tommy/.herdr/worktrees/tommychow.com/tommyxchow-nav-flicker", home, branch: "tommyxchow/nav-flicker" };
  assert.equal(namesCheckout("Worktree: tommyxchow-nav-flicker", worktree), true);
  assert.equal(namesCheckout("Branch `tommyxchow/nav-flicker`, then a draft PR.", worktree), true);
  const onMain = { root: "C:/Users/Tommy/Developer/tommychow.com", home, branch: "main" };
  assert.equal(namesCheckout("Straight to main, no PR.", onMain), false);
});

test("progress counts checkboxes anywhere and the acceptance list's numbered items by their words", () => {
  const plan = [
    "# Nav flicker",
    "## Steps",
    "1. Gate the nav on the session (done)",
    "- [x] Write the failing test",
    "- [ ] Drive sign-in in a browser",
    "## Acceptance checklist",
    "1. No flicker on sign-in. Check: browser. Done.",
    "2. Signed-out links never show while loading.",
    "   Check: the sign-in test. Verified",
    "3. ~~Skeleton for the avatar~~",
    "4. Dropped: keyboard shortcut for sign-out",
    "5. Works on the profile tab. Check: browser.",
    "   - sub-note that is done",
  ].join("\n");
  assert.deepEqual(planProgress(plan), { done: 3, dropped: 2, total: 7 });
  assert.deepEqual(planCount(planProgress(plan)), { text: "3 of 5", finished: false }, "the two dropped aren't left to do");
});

test("ordinary wording about done or verified doesn't mark an item done", () => {
  const plan = [
    "## Acceptance checklist",
    "1. The progress line counts items marked done.",
    "2. Works on the profile tab. Not verified.",
    "3. Plan reloads when the file is saved (done when CI is green is out of scope).",
    "4. Done-state badge uses the accent color.",
    "5. Sign-out works. (done 2026-12-02)",
  ].join("\n");
  assert.deepEqual(planProgress(plan), { done: 1, dropped: 0, total: 5 });
});

test("the ways agents mark an item done or dropped all count", () => {
  const plan = [
    "## Acceptance checklist",
    "1. Check: browser: done",
    "2. Foo works — done",
    "3. Foo works. Done (45a64cd).",
    "4. Foo works. Done 12-02.",
    "5. Done, verified in browser.",
    "6. Dropped (out of scope): keyboard shortcut",
  ].join("\n");
  assert.deepEqual(planProgress(plan), { done: 5, dropped: 1, total: 6 });
});

test("checklists inside code blocks and an unmarked acceptance list read as not done", () => {
  const plan = [
    "## Acceptance checklist",
    "1. Right sidebar's Changes tab shows tc-changes. Check: layout + screenshot.",
    "2. Picking a session shows that worktree's changes.",
    "```md",
    "- [x] an example inside a fence",
    "```",
  ].join("\n");
  assert.deepEqual(planProgress(plan), { done: 0, dropped: 0, total: 2 });
  assert.equal(planCount(planProgress(plan)), null, "nothing marked may mean nothing tracked");
});

test("a plan with no checklist, or one whose items were all dropped, has nothing to count", () => {
  assert.equal(planCount(planProgress("# Notes\n\nJust prose, and 1. a number mid-sentence.")), null);
  assert.equal(planCount({ done: 0, dropped: 2, total: 2 }), null);
  assert.equal(planCount({ done: 2, dropped: 1, total: 3 }).finished, true);
});
