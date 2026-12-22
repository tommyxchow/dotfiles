import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { tabFace, folderName, liveTerminals } = await loadMod("../shared/tab.js");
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

test("a doc's tab needs you while the doc in it does", () => {
  const page = [pane({ program: null, mod: "tc-docs", name: "Invoices" })], doc = { path: "/d/plan.md", title: "Invoices", ask: "Question 41" };
  const at = (needs, more) => face(page, { panes: page, shared: { "tc.docs.shows": { t: "docs" }, "tc.docs.reads": { t: "/d/plan.md" }, "tc.docs.needs": needs, ...more } });
  assert.deepEqual([at([doc]).state, at([doc]).says, at([doc]).about.doc], ["blocked", "Invoices · Needs you: Question 41", doc]);
  assert.equal(at([{ ...doc, path: "/d/other.md" }]).state, null);
  assert.equal(at([doc], { "tc.docs.shows": { t: "home" } }).state, null, "Home is up in its place");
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

test("a doc's tab opened behind says it needs you before anyone has looked at it", () => {
  const page = [pane({ program: null, mod: "tc-docs" })], needs = [{ path: "/d/a.md", title: "Name the export", ask: "Pick one" }, { path: "/d/b.md", title: "Another", ask: "Pick one" }];
  const at = (name, more) => face(page, { panes: page, tab: { named: true, name }, shared: { "tc.docs.needs": needs, ...more } });
  assert.deepEqual([at("Name the export").state, at("Name the export").about?.doc.path], ["blocked", "/d/a.md"]);
  assert.equal(at("Docs").state, null);
  assert.equal(at("Name the export", { "tc.docs.reads": { t: "/d/c.md" } }).state, null, "and once it has said which it shows, that counts");
});
