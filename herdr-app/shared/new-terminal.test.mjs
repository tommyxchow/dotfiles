// node --test herdr-app/shared/new-terminal.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { newSpace, newTab, startsIn } = await loadMod("../shared/new-terminal.js");

test("a new terminal starts in the project you're in, else in the folder for projects, and never in your home folder", () => {
  const home = "C:\\Users\\me",
    projects = "C:/Users/me/Developer";
  for (const [cwd, folder] of [
    ["C:\\Users\\me\\Developer\\shop", "C:\\Users\\me\\Developer\\shop"],
    ["D:\\work", "D:\\work"],
    ["C:\\Users\\meg\\shop", "C:\\Users\\meg\\shop"],
    ["c:/users/me/", projects],
    ["C:\\Users", projects],
    ["C:\\", projects],
    [null, projects],
  ])
    assert.equal(startsIn([cwd], home, projects), folder, String(cwd));
  assert.equal(startsIn(["/home/me"], "/home/me", null), null, "with no such folder it's Herdr's to say");
  assert.equal(startsIn(["/"], "/home/me", "/home/me/Developer"), "/home/me/Developer");
});

test("a tab and a space get that folder, and one on another computer is left alone", () => {
  globalThis.tcProjects.folder = "/fake/home/Developer";
  host.state.spaces = [
    { id: "here", active: true, machine: null, tabs: [{ id: "t", active: true }] },
    { id: "far", active: false, machine: "mini", tabs: [] },
  ];
  const inPane = (cwd) => (host.state.panes = [{ pane: "p", tab: "t", focused: true, terminal: cwd && "k1", cwd }]);
  inPane(null); // One of our pages.
  const ran = (press) => {
    globalThis.tcProjects.folder = "/fake/home/Developer";
    host.ran.length = 0;
    press();
    return host.ran[0];
  };
  const folder = "/fake/home/Developer";
  assert.deepEqual(
    ran(() => newTab({ space: "here", argv: ["claude"] })),
    ["tab.new", { space: "here", argv: ["claude"], folder }],
  );
  assert.deepEqual(
    ran(() => newTab({ space: "far" })),
    ["tab.new", { space: "far" }],
  );
  assert.deepEqual(
    ran(() => newSpace()),
    ["space.new", { folder }],
  );
  assert.deepEqual(
    ran(() => newSpace({ machine: "mini" })),
    ["space.new", { machine: "mini" }],
  );
  host.state.spaces[0].folder = "/code/shop";
  assert.deepEqual(
    ran(() => newTab()),
    ["tab.new", { folder: "/code/shop" }],
    "from a page in a project's space",
  );
  inPane("/code/app");
  assert.deepEqual(
    ran(() => newSpace({ machine: "" })),
    ["space.new", { machine: "", folder: "/code/app" }],
  );
});
