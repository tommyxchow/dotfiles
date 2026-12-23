import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { aboutOf } = await loadMod("tc-docs/about.js");
const { parseDoc, statusOf, searchDocs } = await loadMod("tc-docs/docs.js");

// A doc at `key`, under the home folder, as the page loads it.
const doc = (key, text) => ({ ...parseDoc(key.split("/").at(-1), text, 2026), path: `/home/${key}`, key: `~/${key}`, task: key.split("/").at(-2), at: 100 });
const kind = (key, text) => aboutOf(doc(key, text)).kind.id;
const line = (text, key = "docs/nav/plan.md") => aboutOf(doc(key, text)).line;

test("a doc's kind comes from its file, its folder and its title", () => {
  assert.equal(kind("docs/nav/plan.md", "# A shorter menu\n\nText."), "plan");
  assert.equal(kind(".claude/plans/quiet-otter.md", "# A shorter menu\n\nText."), "plan", "where plan mode writes");
  assert.equal(kind("docs/nav/notes.md", "# A shorter menu\n\n## Done when\n\nText."), "plan", "by its sections");
  assert.equal(kind("docs/nav/report-nav.md", "# Report: nav\n\nText."), "report");
  assert.equal(kind("docs/main-review/plan.md", "# The branch through December\n\nText."), "review", "its folder says more than the file");
  assert.equal(kind("docs/retro/Retro 2026-12-16.md", "# Retro 2026-12-16\n\nText."), "review");
  assert.equal(kind("docs/stars/plan.md", "# What your stars say about your taste\n\nText."), "research");
  assert.equal(kind("Developer/dotfiles/docs/audit.md", "# Audit the setup\n\nText."), "guide", "the repo's own docs, whatever they're named");
});

test("a doc no rule fits is a note, and one that links to many pages is research", () => {
  const pages = (n) => Array.from({ length: n }, (_, i) => `[p${i}](https://example.com/${i})`).join(" ");
  assert.equal(kind("docs/cli/cli.md", `# New commands\n\n${pages(8)}`), "research");
  assert.equal(kind("docs/cli/cli.md", `# New commands\n\n${pages(7)}`), "note");
  assert.equal(kind("docs/cli/cli.md", `# New commands\n\n${"[p](https://example.com) ".repeat(20)}`), "note", "one page linked many times");
});

test("a finished doc's line is what it's about, not where it stands", () => {
  assert.equal(line("# T\n\nVerdict: good, nothing for you: it's live.\n\n**TL;DR**\n\n- **The menu** opens on hover now.\n- More.\n"), "The menu opens on hover now.");
  assert.equal(line("# T\n\nVerdict: good, nothing for you: it's live.\n\n## TL;DR\n\n1. The menu opens on\n   hover now.\n2. More.\n"), "The menu opens on hover now.", "a wrapped item is whole");
  assert.equal(line("# T\n\nVerdict: good: it's live.\n\nThe menu opens\non hover now. It took a day.\n"), "The menu opens on hover now. It took a day.", "no summary, so its first paragraph");
  assert.equal(line("# T\n\nVerdict: good: it's live.\n"), "It's live.", "nothing else to say");
});

test("a verdict that is the answer is the line, and one that asked something isn't once it's settled", () => {
  assert.equal(line("# T\n\nVerdict: keep the old menu.\n\n**TL;DR**\n\n- Ten were tried.\n"), "Keep the old menu.");
  assert.equal(line("# T\n\nVerdict: needs you: pick a menu.\n\n**TL;DR**\n\n- Ten were tried.\n"), "Ten were tried.");
  assert.equal(line("# T\n\nVerdict: needs you: pick a menu.\n"), "");
});

test("a doc with no verdict or summary, as any session may write, still has a kind and a line", () => {
  const { kind: { one }, line: says, points } = aboutOf(doc("docs/auth/auth.md", "# Auth\n\nTokens move to the server.\n"));
  assert.deepEqual([one, says, points], ["Note", "Tokens move to the server.", []]);
  assert.equal(aboutOf(doc("docs/auth/empty.md", "")).line, "");
});

test("the summary's points stop at the end of its list", () => {
  const { points } = aboutOf(doc("docs/nav/plan.md", "# T\n\n**TL;DR**\n\n- One.\n- **Two:** more.\n\n## Next\n\n- Three.\n"));
  assert.deepEqual(points, ["One.", "Two: more."]);
});

test("a summary written as a sentence is what the doc is about", () => {
  const about = (text) => aboutOf(doc("docs/nav/plan.md", `# T\n\n${text}\n\nMore text.\n`)).line;
  for (const text of ["TL;DR: the menu is shorter.", "**TL;DR** — the menu is shorter.", "**TL;DR: the menu is shorter.**", "## TL;DR\n\nThe menu is shorter."]) assert.equal(about(text), "The menu is shorter.", text);
  const points = (text) => aboutOf(doc("docs/nav/plan.md", `# T\n\n${text}\n\n- One.\n- Two.\n`)).points;
  assert.deepEqual([points("**TL;DR.** Yes, move it."), points("**TL;DR**\n\nYes, move it."), points("**TL;DR** In short:")], [["Yes, move it.", "One.", "Two."], ["Yes, move it.", "One.", "Two."], ["One.", "Two."]], "before a list, it's the first point");
  assert.deepEqual([points("**TL;DR (30 seconds)**"), points("## TL;DR (updated 12/20)")], [["One.", "Two."], ["One.", "Two."]], "a note in its label isn't a sentence");
  assert.equal(about("**TL;DR**"), "More text.", "an empty one has nothing to say");
});

test("a doc that says it has nothing for you isn't unread until it's marked so by hand", () => {
  const state = { since: 50, seen: {}, opened: {}, done: {} };
  const status = (verdict, s = state, key = "docs/nav/plan.md") => statusOf(doc(key, `# T\n\n${verdict && `Verdict: ${verdict}\n\n`}Text.\n`), s);
  for (const verdict of ["good, nothing for you", "done: it's in.", "paused until spring.", "nothing for you; this records why.", "the branch is merged. Nothing for you."]) assert.equal(status(verdict), "read", verdict);
  for (const verdict of ["", "keep the old menu.", "needs you: pick one.", "adopt Drizzle, and drop Prisma.", "merged. Nothing for you until CI is green."]) assert.equal(status(verdict), "new", verdict);
  assert.equal(status("", state, "Developer/dotfiles/docs/audit.md"), "read", "a guide is for agents");
  assert.equal(status("good", { ...state, seen: { "~/docs/nav/plan.md": null } }), "unread");
  assert.equal(status("good", { ...state, seen: { "~/docs/nav/plan.md": "old" }, opened: { "~/docs/nav/plan.md": true } }), "read", "saved again after it was read");
});

test("searching finds docs by their kind", () => {
  const docs = [doc("docs/stars/plan.md", "# What the stars say\n\nText."), doc("docs/nav/plan.md", "# Menu\n\nText.")];
  assert.deepEqual(searchDocs(docs, "research", { since: 0, seen: {}, opened: {}, done: {} }).map((hit) => hit.doc.task), ["stars"]);
});

test("a line about a doc leaves out the emoji it starts with, which would be the largest thing in its row", () => {
  assert.equal(line("# Review\n\n❌ 2 issues, worst first.\n"), "2 issues, worst first.");
  assert.equal(line("# Review\n\n⚠️ couldn't run it.\n"), "Couldn't run it.");
  assert.equal(line("# Review\n\nVerdict: ✅ 🎉 No findings.\n"), "No findings.", "a verdict too, and more than one");
  assert.equal(line("# Review\n\n**TL;DR**\n\n- 👩🏽‍💻 Built it.\n- 🇫🇷 In French.\n"), "Built it.");
  assert.deepEqual(aboutOf(doc("docs/a/plan.md", "# Review\n\n**TL;DR**\n\n- ✅ One.\n- ❌ Two.\n")).points, ["One.", "Two."]);
  // Only what starts it, and nothing that says something itself.
  for (const kept of ["It passed ✅ twice.", "2 issues.", "#42 is fixed.", "© 2026, all of it.", "™ is a sign.", "→ Next.", "“Quoted” first."]) assert.equal(line(`# Review\n\n${kept}\n`), kept);
});

test("an emoji that says how something came out is still known, by the line it was taken from", () => {
  const sign = (md) => aboutOf(doc("docs/a/plan.md", md)).sign;
  assert.equal(sign("# Review\n\n❌ 2 issues, worst first.\n"), "wrong");
  assert.equal(sign("# Review\n\n⚠️ couldn't run it.\n"), "careful");
  assert.equal(sign("# Review\n\n**TL;DR**\n\n- ✅ All of it works.\n- ❌ But one.\n"), "good");
  assert.equal(sign("# Review\n\n**TL;DR**\n\n- All of it works.\n- ❌ But one.\n"), null, "only the line that shows");
  assert.equal(sign("# Review\n\n☑ Done.\n"), "good"); assert.equal(line("# Review\n\n☑ Done.\n"), "Done.", "and it's said once");
  assert.equal(sign("# Party\n\n🎉 It's out.\n"), null, "one that says nothing of that");
});

test("what a doc asks, as the Inbox says it, leaves out a leading emoji too", async () => {
  const { askOf } = await loadMod("tc-docs/questions.js");
  const asks = (words) => askOf(doc("docs/a/plan.md", `# Plan\n\nVerdict: needs you: ${words}\n`));
  assert.equal(asks("⚠️ which color?"), "Which color?");
  assert.equal(asks("**⚠️ which color?** Or none."), "**Which color?** Or none.", "in bold, which stays");
  assert.equal(asks("**⚠️** which color?"), "Which color?");
  assert.equal(asks("⚠️ — which color?"), "Which color?");
  assert.equal(asks("**Which** color? ⚠️"), "**Which** color? ⚠️");
});
