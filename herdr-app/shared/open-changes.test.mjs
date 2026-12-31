import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, theme } from "../test/fake-host.mjs";

const { changeFrom, closeChange, isChangeShown, openChange, shownChange } = await loadMod("../shared/open-changes.js");

const side = (hidden, active) => ({
  id: "root",
  children: [{ id: "panel", hidden, children: [{ id: "panel-body", active }] }],
});
function at(hidden, active, space = "s1") {
  host.reset({ layout: side(hidden, active), spaces: [{ id: space, active: true, tabs: [] }] });
}
// Herdr's part: what the panel's commands do to the layout.
const obeyed = () => {
  const [panel] = host.state.layout.children;
  for (const [name, given] of host.ran.splice(0)) {
    if (name === "layout.select") panel.children[0].active = given.child;
    if (name === "layout.show") panel.hidden = false;
    if (name === "layout.hide") panel.hidden = true;
  }
  return [panel.hidden, panel.children[0].active];
};
const row = (id) => ({ id, folder: `/code/${id}`, compare: "unpushed" });
const rowShown = () => ["nav", "menu"].find((id) => isChangeShown(row(id))) ?? null;

test("a press opens Changes at the side on that change, and the same press again puts the side back", () => {
  for (const was of [
    [true, "files"],
    [false, "files"],
    [false, "changes"],
  ]) {
    at(...was);
    openChange(row("nav"));
    assert.deepEqual(obeyed(), [false, "changes"]);
    assert.equal(rowShown(), "nav");
    openChange(row("nav"));
    assert.deepEqual(obeyed(), was);
    assert.equal(shownChange(), null);
  }
});

test("from one change to the next, closing goes back to before the first", () => {
  at(true, "files");
  openChange(row("nav"));
  obeyed();
  openChange(row("menu"));
  obeyed();
  assert.equal(rowShown(), "menu");
  closeChange();
  assert.deepEqual(obeyed(), [true, "files"]);
});

test("a change stays in the space it was opened in, and a side closed by hand shows none", () => {
  at(false, "changes");
  openChange(row("nav"));
  obeyed();
  host.state.layout.children[0].hidden = true;
  assert.equal(rowShown(), null);
  openChange(row("nav"));
  assert.deepEqual(obeyed(), [false, "changes"], "so the next press opens it again");
  host.state.spaces = [{ id: "s2", active: true, tabs: [] }];
  assert.equal(shownChange(), null);
});

test("a line of changed work on a card shows it, once the card is down, and one with a page of its own still opens that", async () => {
  const { agentCard } = await loadMod("../shared/agent-card.js");
  at(true, "files");
  const did = [],
    change = { id: "lines-/code/nav", folder: "/code/nav", target: "k1", compare: "uncommitted" },
    { body } = agentCard(theme(), {
      id: "k1",
      name: "nav",
      leaving: () => did.push("down"),
      work: [
        { icon: "a.svg", color: "#fff", says: "not committed", counts: { added: "+3" }, change },
        { icon: "a.svg", color: "#fff", says: "#12 in review", url: "https://a.test/pull/12" },
      ],
    }),
    press = (id) =>
      find({ children: [body].flat() }, id).handlers.on_click({}, { open_url: (url) => did.push(url), notify() {} });
  press("fact-k1-0");
  assert.deepEqual(did, ["down"]);
  assert.equal(shownChange().id, change.id);
  assert.deepEqual(obeyed(), [false, "changes"]);
  press("fact-k1-1");
  assert.deepEqual(did, ["down", "https://a.test/pull/12"]);
});

test("each space keeps its own, and its own way back", () => {
  at(true, "files");
  openChange(row("nav"));
  obeyed();
  const first = host.state.layout;
  host.state.spaces = [
    { id: "s1", active: false, tabs: [] },
    { id: "s2", active: true, tabs: [] },
  ];
  host.state.layout = side(false, "files");
  openChange(row("menu"));
  obeyed();
  closeChange();
  assert.deepEqual(obeyed(), [false, "files"]);
  host.state.spaces = [{ id: "s1", active: true, tabs: [] }];
  host.state.layout = first;
  assert.equal(rowShown(), "nav");
  closeChange();
  assert.deepEqual(obeyed(), [true, "files"]);
});

test("after a look at one of its files in Files, the same row still leads back to before the first press", () => {
  at(true, "files");
  openChange(row("nav"));
  obeyed();
  host.state.layout.children[0].children[0].active = "files"; // Open in Files.
  openChange(row("nav"));
  obeyed();
  openChange(row("nav"));
  assert.deepEqual(obeyed(), [true, "files"]);
});

test("with no side to open it in, a tab has the same change at the same line, and only once", () => {
  host.reset({
    layout: { id: "root", children: [] },
    spaces: [{ id: "s1", active: true, tabs: [] }],
    focused: { tab: "t1", pane: "p1" },
    panes: [{ pane: "p1", tab: "t1", terminal: "k1" }],
  });
  const asked = { ...row("nav"), path: "a.js", line: 7 };
  openChange(asked);
  assert.equal(host.ran.splice(0).at(-1)[0], "tab.new");
  const { cwd, compare, path, line } = host.state.shared["tc-changes.tabFrom"];
  assert.deepEqual([cwd, compare, path, line], ["/code/nav", "unpushed", "a.js", 7]);
  host.state.spaces[0].tabs = [{ id: "t2", active: true }];
  host.state.focused = { tab: "t2", pane: "p2" };
  host.state.panes.push({ pane: "p2", tab: "t2", mod: "tc-changes" });
  openChange(asked);
  assert.deepEqual(host.ran, []);
});

test("a row is lit by its code, whatever opened it, and a file of it is one more place to go", () => {
  at(true, "files");
  openChange({ id: "count", folder: "\\code\\nav", compare: "unpushed" });
  obeyed();
  assert.equal(isChangeShown(row("nav")), true);
  assert.equal(isChangeShown({ ...row("nav"), compare: "uncommitted" }), false);
  openChange({ ...row("nav"), id: "file", path: "a.js" });
  assert.deepEqual(obeyed(), [false, "changes"]);
  assert.equal(shownChange().path, "a.js");
  openChange(row("nav"));
  assert.deepEqual(obeyed(), [true, "files"]);
});

test("from a file of one change to another change, closing leads back to that file and its folder", () => {
  at(true, "files");
  openChange(row("nav"));
  obeyed();
  const { at: first } = shownChange();
  host.state.layout.children[0].children[0].active = "files"; // Open in Files.
  openChange({ ...row("nav"), id: "file", compare: "uncommitted", path: "b.js" });
  obeyed();
  assert.equal(changeFrom(first).folder, "/code/nav", "Files stays there behind it");
  closeChange();
  assert.deepEqual([obeyed(), changeFrom(first)?.id], [[false, "files"], "nav"]);
  closeChange();
  assert.deepEqual([obeyed(), changeFrom(first)], [[true, "files"], null]);
});

test("another session's press in the same folder keeps it open, with that one to comment to", () => {
  at(true, "files");
  openChange({ ...row("nav"), target: "a" });
  obeyed();
  openChange({ ...row("nav"), target: "b" });
  assert.deepEqual([obeyed(), shownChange().target], [[false, "changes"], "b"]);
  openChange(row("nav"));
  assert.equal(shownChange(), null, "one that names none closes it");
});
