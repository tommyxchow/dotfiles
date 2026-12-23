import { test } from "node:test";
import assert from "node:assert/strict";
import { host, kids, loadMod, text } from "../test/fake-host.mjs";

const { MARKS } = await loadMod("../shared/work-states.js"), { paneState, tabFace, tabMark, markPx, folderName, liveTerminals } = await loadMod("../shared/tab.js"), { ICON } = await loadMod("../shared/look.js");
const claude = { name: "Claude Code", agent: true, icon: "claude.svg" }, shell = { name: "pwsh", shell: true, icon: "shell.svg", tint: true }, vim = { name: "vim", icon: "vim.svg" };
const pane = (over) => ({ tab: "t", terminal: "k1", program: claude, ...over });
const face = (panes, { tab = {}, live = [], ...state } = {}) => {
  host.reset({ home: "C:\\Users\\sam", ...state });
  return tabFace({ id: "t", ...tab }, panes, new Map(live.map((k) => [k.address, k])));
};

test("a tab says what is open in it", () => {
  const live = [{ address: "k1", name: "nav-flicker" }];
  assert.equal(face([pane()], { live }).name, "nav-flicker", "an agent by the name its row has");
  assert.equal(face([pane({ program: shell, cwd: "C:\\Users\\sam\\shop\\" })]).name, "shop", "a resting shell by its folder");
  assert.equal(face([pane({ program: shell, cwd: "c:/users/sam" })]).name, "~");
  assert.equal(face([pane({ program: vim, cwd: "C:\\Users\\sam\\shop" })]).name, "vim", "anything else by its program");
  const page = [pane({ program: null, mod: "tc-docs" })], shows = (id) => ({ panes: page, shared: { "tc.docs.shows": { t: id } } });
  assert.deepEqual(["home", "agents", "docs", "activity"].map((id) => face(page, shows(id)).name), ["Home", "Agents", "Docs", "Activity"], "one of our pages by which it is");
  assert.equal(face([]).name, "Terminal", "one with nothing in it yet");
});

test("a name someone gave wins, and one Herdr made from the program doesn't", () => {
  const live = [{ address: "k1", name: "nav-flicker" }];
  assert.equal(face([pane()], { live, tab: { named: true, name: "Sign-in" } }).name, "Sign-in");
  assert.equal(face([pane()], { live, tab: { named: true, name: "Claude Code" } }).name, "nav-flicker");
});

test("folders at the root of a drive or a disk still have a name", () => {
  host.reset({ home: "/Users/sam" });
  assert.equal(folderName("C:\\"), "C:"); assert.equal(folderName("/"), "/"); assert.equal(folderName(null), null);
});

test("two agents in one tab: it's named after the first and marked for the one that needs you", () => {
  const two = face([pane({ program: shell, terminal: "k0", cwd: "/x/shop" }), pane({ status: "working" }), pane({ terminal: "k2", status: "blocked" })], { live: [{ address: "k1", name: "hq" }, { address: "k2", name: "invoices" }] });
  assert.equal(two.name, "hq"); assert.equal(two.state, "blocked"); assert.equal(two.icon, "claude.svg");
  assert.equal(two.says, "hq, shop, invoices · Needs you");
});

test("a tooltip has what the agent is asking or doing, and not what one at rest said last", () => {
  const live = (status) => ({ live: [{ address: "k1", name: "nav", report: { msg: "Push it to main?" } }], ...status });
  assert.equal(face([pane({ status: "blocked" })], live()).says, "nav · Needs you: Push it to main?");
  assert.equal(face([pane({ status: "done" })], live()).says, "nav · Finished");
});

test("a finished turn says so, and one at rest has no mark", () => {
  assert.equal(face([pane({ status: "done" })]).state, "done");
  assert.match(face([pane({ status: "done" })]).says, /Finished$/);
  assert.equal(face([pane({ status: "idle" })]).state, null);
});

test("a finished turn you've looked at is at rest in its tab, as in the sidebar, and hides no one else's mark", () => {
  // A terminal's own word stays "done"; Herdr's agents have been looked at.
  host.reset({ terminals: [{ address: "k1", name: "nav", status: "done" }, { address: "k2", name: "menu", status: "working" }], agents: [{ address: "k1", status: "idle" }, { address: "k2", status: "working" }] });
  assert.equal(tabFace({ id: "t" }, [pane({ status: "idle" })], liveTerminals()).state, null);
  assert.equal(tabFace({ id: "t" }, [pane({ status: "idle" }), pane({ terminal: "k2", status: "working" })], liveTerminals()).state, "working");
});

test("shipped work has a check on its tab only until you've looked", () => {
  const shared = { "tc.marks": { k1: "shipped" } };
  assert.equal(face([pane({ status: "done" })], { shared }).state, "done");
  assert.equal(face([pane({ status: "idle" })], { shared }).state, null);
});

const DAY = 864e5, askDoc = (path, over) => ({ path: `/d/${path}.md`, title: `The ${path} doc`, ask: "Question 41", at: Date.now(), ...over });
// The Docs tab with `said` of the doc in it, and `needs` waiting.
const docsTab = (said, needs = [], { tab = {}, name = "Docs", ...more } = {}) => { const page = [pane({ program: null, mod: "tc-docs", name: "Docs" })]; return face(page, { panes: page, tab: { named: true, name, ...tab }, shared: { "tc.docs.shows": { t: "docs" }, "tc.docs.needs": needs, ...(said && { "tc.docs.shown": { t: { path: null, title: null, away: false, left: {}, ...said } } }), ...more } }); };
const says = ({ name, state, asks }) => [name, state, asks];
const reading = { path: "/d/notes.md", title: "Release notes" };

test("the Docs tab goes by the doc in it, and by Docs on the list", () => {
  assert.deepEqual(says(docsTab(reading)), ["Release notes", null, 0]);
  assert.deepEqual(says(docsTab({})), ["Docs", null, 0]);
  assert.equal(docsTab({ path: "/d/r.md", title: "Report: nav-flicker" }).name, "nav-flicker", "a report without the word they all start with");
  assert.match(docsTab({ path: "/d/r.md", title: "Report: nav-flicker" }).says, /^Report: nav-flicker/, "which its tooltip has");
});

test("a doc that begins to ask while the tab is behind another names it and marks it", () => {
  const font = askDoc("font"), away = { ...reading, away: true };
  assert.deepEqual(says(docsTab(away, [font])), ["The font doc", "blocked", 1]);
  assert.match(docsTab(away, [font]).says, /The font doc · Needs you: Question 41$/);
  assert.deepEqual(says(docsTab(away, [font, askDoc("tax", { at: Date.now() - 9 })])), ["The font doc", "blocked", 2], "the newest of several, and how many");
  assert.match(docsTab(away, [font, askDoc("tax", { at: Date.now() - 9 })]).says, /The font doc · Needs you: Question 41, and 1 more doc needs you$/);
  assert.deepEqual(says(docsTab({ away: true }, [font])), ["The font doc", "blocked", 1], "over the list too");
  assert.deepEqual(says(docsTab(away, [])), ["Release notes", null, 0], "answered meanwhile, it's the doc you were reading again");
  assert.deepEqual(says(docsTab(away, [askDoc("old", { at: Date.now() - 9 * DAY })])), ["Release notes", null, 0], "one from days ago only stands in the list, as in the Inbox");
});

test("in front, the tab goes by what's on screen, and says so when that asks", () => {
  const font = askDoc("font");
  assert.deepEqual(says(docsTab(reading, [font])), ["Release notes", null, 1]);
  assert.match(docsTab(reading, [font]).says, /1 other doc needs you$/);
  assert.deepEqual(says(docsTab({ path: font.path, title: "Its old title" }, [font])), ["The font doc", "blocked", 1]);
  assert.deepEqual(says(docsTab({}, [font])), ["Docs", null, 1]);
});

test("behind another, one you left open while it asks keeps the tab, and one you went on from gives it up until it asks again", () => {
  const font = askDoc("font"), tax = askDoc("tax", { at: Date.now() - 9 });
  assert.equal(docsTab({ path: tax.path, title: tax.title, away: true }, [font, tax]).name, "The tax doc", "you come back to where you were");
  const left = { [font.path]: font.at };
  assert.deepEqual(says(docsTab({ ...reading, away: true, left }, [font])), ["Release notes", null, 1], "it's still counted");
  assert.equal(docsTab({ ...reading, away: true, left }, [{ ...font, at: font.at + 5 }]).name, "The font doc");
  assert.equal(docsTab({ away: true, left }, [font]).name, "The font doc", "the list has no place to lose");
});

test("a Docs page with a terminal beside it stays on its doc, and counts the ones that ask", () => {
  const both = [pane({ program: null, mod: "tc-docs", name: "Docs" }), pane({ program: null })], tab = { named: true, name: "Docs", active: false };
  const one = face(both, { panes: both, tab, shared: { "tc.docs.shows": { t: "docs" }, "tc.docs.needs": [askDoc("font")], "tc.docs.shown": { t: { ...reading, away: true, left: {} } } } });
  assert.deepEqual(says(one), ["Release notes", null, 1]);
});

test("a name you gave the Docs tab stays, with its mark", () => {
  const font = askDoc("font"), mine = docsTab({ ...reading, away: true }, [font], { name: "Reading" });
  assert.deepEqual(says(mine), ["Reading", "blocked", 1]);
  assert.match(mine.says, /^Reading, The font doc · Needs you/, "its tooltip has which doc");
  assert.equal(docsTab(reading, [], { name: "Docs", "tc.docs.named": { t: ["Home"] } }).name, "Docs", "even Docs, where the page had named it something else");
});

test("the Docs tab's mark is the dot an agent has, with a count where more than its own doc needs you", () => {
  const t = { needs_words: "red", blocked: "red", foreground: "ink" }, font = askDoc("font"), tax = askDoc("tax"), at = (said, needs) => { const one = docsTab(said, needs), mark = tabMark(t, one); return [mark && text(mark), mark ? kids(mark).length : 0, markPx(one) > ICON]; };
  assert.deepEqual(at({ away: true }, [font]), ["", 0, false]);
  assert.deepEqual(at({ away: true }, [font, tax]), ["2", 2, true], "the dot stays beside the count");
  assert.deepEqual(at(reading, [font, tax]), ["2", 1, false], "and only a number is other docs than this one");
  assert.deepEqual(at(reading, []), [null, 0, false]);
});

test("no other page and no session with Docs beside it counts the docs", () => {
  const page = [pane({ program: null, mod: "tc-docs", name: "Docs" })], at = (panes, shows) => face(panes, { panes, shared: { "tc.docs.shows": { t: shows }, "tc.docs.needs": [askDoc("font")] } });
  assert.deepEqual([says(at(page, "home")), says(at([pane(), ...page], "docs"))], [["Home", null, 0], ["Claude Code", null, 0]]);
});

test("an agent at rest takes the mark of its row, and one that's busy again doesn't", () => {
  const shared = { "tc.marks": { k1: "wrong" } };
  assert.equal(face([pane({ status: "idle" })], { shared }).state, "wrong");
  assert.equal(face([pane({ status: "working" })], { shared }).state, "working");
});

test("Files and Changes in a tab have the icons their buttons have, and another mod has none", () => {
  const icon = (mod) => tabFace({ id: "t", named: true, name: "It" }, [{ pane: "p", tab: "t", mod }], new Map()).icon;
  assert.deepEqual(["tc-files", "tc-changes", "someone-elses"].map(icon), ["mods/files/file.svg", "mods/tc-tabs/git-branch.svg", null]);
});

test("an agent that only waits on a command shows what its work came to, like a failed run", () => {
  const k = { address: "k1", told: "working", status: "working", report: { app: "claude-code", state: "done" }, records: { b1: { state: "working", app: "claude-code", title: "Watch CI" } } };
  const as = (mark) => { host.reset({ shared: mark ? { [MARKS]: { k1: mark } } : {} }); return paneState(pane(), k); };
  assert.deepEqual([as(null), as("wrong"), as("shipped")], ["waiting", "wrong", "shipped"]);
});
