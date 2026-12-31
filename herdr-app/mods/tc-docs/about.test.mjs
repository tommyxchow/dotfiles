import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { aboutOf } = await loadMod("tc-docs/about.js");
const { parseDoc, statusOf } = await loadMod("tc-docs/docs.js");
const { searchDocs, wordsIn } = await loadMod("tc-docs/search-docs.js");
const { Words } = await import("../../shared/words.js");

// A doc at `key`, under the home folder, as the page loads it.
const doc = (key, text) => ({
  ...parseDoc(key.split("/").at(-1), text, 2026),
  path: `/home/${key}`,
  key: `~/${key}`,
  task: key.split("/").at(-2),
  at: 100,
});
const kind = (key, text) => aboutOf(doc(key, text)).kind.id;
const line = (text, key = "docs/nav/plan.md") => aboutOf(doc(key, text)).line;

test("a doc's kind comes from its file, its folder and its title", () => {
  assert.equal(kind("docs/nav/plan.md", "# A shorter menu\n\nText."), "plan");
  assert.equal(kind(".claude/plans/quiet-otter.md", "# A shorter menu\n\nText."), "plan", "where plan mode writes");
  assert.equal(kind("docs/nav/notes.md", "# A shorter menu\n\n## Done when\n\nText."), "plan", "by its sections");
  assert.equal(kind("docs/nav/report-nav.md", "# Report: nav\n\nText."), "report");
  assert.equal(kind("docs/main-review/notes.md", "# The branch through December\n\nText."), "review", "by its folder");
  assert.equal(kind("docs/retro/Retro 2026-12-16.md", "# Retro 2026-12-16\n\nText."), "review");
  assert.equal(kind("docs/stars/plan.md", "# What your stars say about your taste\n\nText."), "research");
  assert.equal(
    kind("Developer/dotfiles/docs/audit.md", "# Audit the setup\n\nText."),
    "guide",
    "the repo's own docs, whatever they're named",
  );
});

test("a file called plan.md is a plan, unless its title says it's something else", () => {
  const links = Array.from({ length: 10 }, (_, i) => `[Page ${i}](https://example.com/${i})`).join("\n");
  assert.equal(kind("docs/abc-12/plan.md", `# ABC-12: checks on the order form\n\n${links}`), "plan");
  assert.equal(
    kind("docs/abc-12/notes.md", `# The order form\n\n${links}`),
    "research",
    "any other file still goes by them",
  );
  assert.equal(kind("docs/main-review/plan.md", "# The branch through December\n\nText."), "plan");
  assert.equal(
    kind("docs/form/plan.md", "# Reviews show on the order page\n\nText."),
    "plan",
    "what it's about, not what it is",
  );
  for (const [title, says] of [
    ["Review of the order form", "review"],
    ["A review of the order form", "review"],
    ["Audit: the order form", "review"],
    ["Retro 12/16", "review"],
    ["Research: order forms", "research"],
    ["A survey of order forms", "research"],
    ["Which order form to use", "research"],
    ["Report on the order form", "report"],
    ["Draft: the order form is live", "post"],
    ["Reply to Sam about the form", "post"],
    ["Reply to a comment without leaving the form", "plan"],
    ["Post to Slack when an order fails", "plan"],
    ["Comment post on Enter", "plan"],
    ["Draft for the new order form", "plan"],
    ["Rankings on the order page", "plan"],
    ["Audit on every save", "plan"],
    ["Review for each order in the list", "plan"],
  ])
    assert.equal(kind("docs/form/plan.md", `# ${title}\n\nText.`), says, title);
  const work = "# What broke on the order form is fixed\n\n## Where it stands\n\nText.";
  assert.equal(kind("docs/form/plan.md", work), "plan", "a piece of work, by its sections");
});

test("a draft of a post, a reply or a pull request's text is a post", () => {
  for (const [file, title] of [
    ["post", "The order form is live"],
    ["reply-to-sam", "About the form"],
    ["replies", "About the form"],
    ["pr-body", "What changed on the order form"],
    ["launch-post", "The order form is live"],
    ["draft-2026-12-16", "The order form is live"],
    ["notes", "PR text for the order form"],
    ["notes", "Slack reply about the order form"],
    ["notes", "Draft post: the order form"],
  ])
    assert.equal(kind(`docs/form/${file}.md`, `# ${title}\n\nText.`), "post", `${file}, ${title}`);
  for (const file of ["post-mortem", "threaded-replies", "sidebar-posts", "comment-reply", "reply-box"])
    assert.equal(kind(`docs/form/${file}.md`, "# The order form\n\nText."), "note", file);
  assert.equal(kind("docs/form/rules-draft.md", "# The new rules\n\nText."), "note", "a draft of something else");
  for (const title of ["Posts load faster", "Draft orders keep their items", "Replies go under their comment"])
    assert.equal(kind("docs/form/notes.md", `# ${title}\n\nText.`), "note", title);
});

test("a doc with no verdict or summary, as any session may write, still has a kind and a line", () => {
  const {
    kind: { one },
    line: says,
    points,
  } = aboutOf(doc("docs/auth/auth.md", "# Auth\n\nTokens move to the server.\n"));
  assert.deepEqual([one, says, points], ["Note", "Tokens move to the server.", []]);
  assert.equal(aboutOf(doc("docs/auth/empty.md", "")).line, "");
});

test("a doc that says it has nothing for you isn't unread until it's marked so by hand", () => {
  const state = { since: 50, seen: {}, opened: {}, done: {} };
  const status = (verdict, s = state, key = "docs/nav/plan.md") =>
    statusOf(doc(key, `# T\n\n${verdict && `Verdict: ${verdict}\n\n`}Text.\n`), s);
  for (const verdict of [
    "good, nothing for you",
    "done: it's in.",
    "paused until spring.",
    "nothing for you; this records why.",
    "the branch is merged. Nothing for you.",
  ])
    assert.equal(status(verdict), "read", verdict);
  for (const verdict of [
    "",
    "keep the old menu.",
    "needs you: pick one.",
    "adopt Drizzle, and drop Prisma.",
    "merged. Nothing for you until CI is green.",
  ])
    assert.equal(status(verdict), "new", verdict);
  assert.equal(status("", state, "Developer/dotfiles/docs/audit.md"), "read", "a guide is for agents");
  assert.equal(status("good", { ...state, seen: { "~/docs/nav/plan.md": null } }), "unread");
  assert.equal(
    status("good", { ...state, seen: { "~/docs/nav/plan.md": "old" }, opened: { "~/docs/nav/plan.md": true } }),
    "read",
    "saved again after it was read",
  );
});

test("searching finds docs by their kind", () => {
  const docs = [doc("docs/stars/plan.md", "# What the stars say\n\nText."), doc("docs/nav/plan.md", "# Menu\n\nText.")];
  const words = new Words();
  for (const one of docs) words.add(wordsIn(one, one.body));
  assert.deepEqual(
    searchDocs(docs, "research", { since: 0, seen: {}, opened: {}, done: {} }, words).hits.map((hit) => hit.doc.task),
    ["stars"],
  );
});

test("where a doc's work stands is the first sentence under that heading, or else the first thing left there", () => {
  const stands = (part) => aboutOf(doc("docs/nav/plan.md", `# Nav\n\nVerdict: good.\n\nIntro.\n\n${part}`)).stands;
  assert.equal(
    stands("## Where it stands\n\nNow drawing it. **Next:** the test.\n\n- [ ] one\n\n## Details\n\nx\n"),
    "Now drawing it. Next: the test.",
  );
  assert.equal(
    stands("## Where it stands\n\n- [x] one\n- [ ] the `menu` opens\n- [ ] three\n"),
    "Next: the menu opens",
  );
  assert.equal(
    stands("## Where it stands\n\n- [x] one\n\n## Details\n\nNot this.\n"),
    "",
    "another part's words aren't it",
  );
  assert.equal(stands("## Details\n\nx\n"), "");
});

test("a doc with no summary says how it stands, and never the notes for the next agent", () => {
  const says = line(
    "# The Bay\n\nVerdict: good: live since 12/28.\n\n## What changes\n\n1. The dragon flies.\n\n## For the next session\n\n`town-bay.js` holds the land.\n",
  );
  assert.equal(says, "Live since 12/28.");
  const about = (heading) => line(`# The light\n\n## ${heading}\n\nType came first, then color.\n`);
  assert.equal(about("History of the window"), "Type came first, then color.");
  assert.equal(about("History (older rounds)"), "");
});
