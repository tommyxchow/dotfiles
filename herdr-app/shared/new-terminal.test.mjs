// node --test herdr-app/shared/new-terminal.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { lookForProjects, newSpace, newTab, startsIn } = await loadMod("../shared/new-terminal.js");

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

test("from a page or the Linux home folder, new terminals use that Linux's Developer folder", async (t) => {
  const home = "/home/a developer";
  host.reset({
    home: "C:/Users/me",
    settings: { wsl: "Tux" },
    spaces: [{ id: "here", active: true, tabs: [{ id: "t", active: true }] }],
    exec: async () => ({ code: 0, stdout: home, stderr: "" }),
  });
  t.after(() => {
    delete globalThis.tcProjects.linux;
    host.reset();
  });
  await lookForProjects();
  newTab({ argv: ["claude"] });
  const pane = { pane: "p", tab: "t", focused: true, terminal: "k1", cwd: home };
  host.state.panes = [pane];
  newSpace();
  pane.cwd = "/work/app";
  newTab();
  assert.deepEqual(host.ran, [
    ["tab.new", { argv: ["claude"], folder: `${home}/Developer` }],
    ["space.new", { folder: `${home}/Developer` }],
    ["tab.new", { folder: "/work/app" }],
  ]);
});

test("a first press waits for the selected Linux, even after changing distributions", async (t) => {
  host.reset({
    home: "C:/Users/me",
    settings: { wsl: "First" },
    spaces: [{ active: true, folder: "C:/Users/me/Developer", tabs: [] }],
    exec: async () => ({ code: 0, stdout: "/home/one", stderr: "" }),
  });
  t.after(() => {
    delete globalThis.tcProjects.linux;
    host.reset();
  });
  await newTab();
  host.state.settings.wsl = "Second";
  host.state.exec = async () => ({ code: 1, stdout: "/home/two", stderr: "" });
  await newSpace();
  host.state.spaces[0].folder = "/src/shop";
  await newTab();
  assert.deepEqual(host.ran, [
    ["tab.new", { folder: "/home/one/Developer" }],
    ["space.new", {}],
    ["tab.new", { folder: "/src/shop" }],
  ]);
});

test("a slow Linux lookup leaves the folder to Herdr after a short wait, including on the tab row", async (t) => {
  const limits = [];
  host.reset({
    settings: { wsl: "Slow" },
    spaces: [{ id: "here", active: true, tabs: [] }],
    exec: async (_command, _args, options) => {
      limits.push(options?.timeout);
      throw new Error("timed out");
    },
  });
  t.after(() => host.reset());
  await lookForProjects().catch(() => {});
  await newTab();
  await newSpace();
  assert.deepEqual(host.ran, [
    ["tab.new", {}],
    ["space.new", {}],
  ]);
  assert.equal(limits.length, 3);
  assert.ok(limits.every((ms) => ms > 0 && ms <= 1000));
});

test("two presses while Linux looks for the folder open one tab, and a later press opens another", async (t) => {
  const { promise, resolve } = Promise.withResolvers();
  host.reset({
    settings: { wsl: "Slow" },
    spaces: [{ id: "here", active: true, tabs: [] }],
    exec: () => promise,
  });
  t.after(() => {
    delete globalThis.tcProjects.linux;
    host.reset();
  });
  const first = newTab(),
    again = newTab(),
    space = newSpace();
  assert.deepEqual(host.ran, []);
  host.state.exec = async () => ({ code: 0, stdout: "/home/me", stderr: "" });
  await lookForProjects(); // The tab row got its answer before the first press did.
  newTab();
  assert.deepEqual(host.ran, []);
  resolve({ code: 0, stdout: "/home/me", stderr: "" });
  await Promise.all([first, again, space]);
  const folder = "/home/me/Developer";
  assert.deepEqual(host.ran, [
    ["tab.new", { folder }],
    ["space.new", { folder }],
  ]);
  newTab();
  assert.equal(host.ran.length, 3);
});

test("a press can take over a lost lookup after a reload without opening a second space on a late reply", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100 });
  const { promise, resolve } = Promise.withResolvers();
  host.reset({
    settings: { wsl: "Slow" },
    spaces: [{ id: "here", active: true, tabs: [] }],
    exec: () => promise,
  });
  t.after(() => {
    delete globalThis.tcProjects.linux;
    host.reset();
  });
  const lost = newSpace();
  t.mock.timers.tick(1001);
  host.state.exec = async () => ({ code: 0, stdout: "/home/me", stderr: "" });
  await newSpace();
  assert.deepEqual(host.ran, [["space.new", { folder: "/home/me/Developer" }]]);
  resolve({ code: 0, stdout: "/home/me", stderr: "" });
  await lost;
  assert.equal(host.ran.length, 1);
});

test("an agent never starts in a space switched to while Linux was answering", async (t) => {
  host.reset({
    settings: { wsl: "Tux" },
    spaces: [{ id: "here", active: true, tabs: [] }],
    exec: async () => ({ code: 0, stdout: "/home/me", stderr: "" }),
  });
  t.after(() => {
    delete globalThis.tcProjects.linux;
    host.reset();
  });
  const starting = newTab({ argv: ["claude"] });
  host.state.spaces = [{ id: "away", active: true, machine: "remote", tabs: [] }];
  await starting;
  assert.deepEqual(host.ran, []);
});
