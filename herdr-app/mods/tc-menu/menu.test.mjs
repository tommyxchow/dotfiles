import test from "node:test";
import assert from "node:assert/strict";
import { find, findAll, focus_handle, host, loadMod, text, saidNow } from "../../test/fake-host.mjs";

const { STILLS } = await loadMod("../shared/docs-page.js");
const SPACE = { id: "s1", active: true, folder: "/code/api", tabs: [{ id: "t1" }] };
const PANE = { pane: "p1", tab: "t1", terminal: "k1", cwd: "/code/api", focused: true };
const agent = (key, installed = true) => ({ key, name: key, icon: `${key}.svg`, tint: true, installed, run: [key] });

// A menu as the popup draws it, with what it asks for answered.
async function open(props, state = {}) {
  host.reset({
    props: { overlay: "o1", ...props },
    spaces: [SPACE],
    panes: [PANE],
    terminals: [{ address: "k1" }],
    ...state,
  });
  const { default: Menu } = await loadMod("tc-menu/main.js"),
    menu = new Menu(),
    work = [],
    after = [];
  const cx = {
    focus_handle,
    notify() {},
    stop_propagation() {},
    spawn: (fn) => work.push(fn(cx)),
    open_url: (url) => host.ran.push(["browser", url]),
    timer: { after: (_ms, fn) => after.push(fn) },
  };
  menu.init(null, cx);
  await Promise.all(work);
  const draw = () => menu.render(cx),
    rows = () =>
      findAll(draw(), (n) => /^menu-/.test(n.elementId ?? "") && !/-(shade|lift|lit|tip)$/.test(n.elementId));
  return {
    menu,
    draw,
    over: () => after.splice(0).forEach((fn) => fn(cx)),
    names: () => rows().map((row) => text(row)),
    ran: () => host.ran.map(([name, args]) => [name, args]),
    click: (id) => find(draw(), id).handlers.on_click?.({}, cx),
    keys: (...keys) => {
      for (const key of keys) find(draw(), "tc-menu").handlers.on_key_down({ key, modifiers: {} }, cx);
    },
  };
}
const git = (top, common) => async (_cmd, args) => ({
  code: 0,
  stdout: `${args.includes("--show-toplevel") ? top : common}\n`,
  stderr: "",
});

test("a PR's right click brings back a hidden repo, even when the PR failed", async () => {
  const repo = "github.com/me/shop",
    url = "https://github.com/me/shop/pull/1";
  for (const tab of ["pull", "failure"]) {
    const menu = await open(
      { tab, target: { repo, url, failure: { url } } },
      { shared: { "tc.repos.hidden": ["billing"] } },
    );
    assert.equal(menu.names().at(-1), "Show billing's pull requests");
    menu.click("menu-pull-show-billing");
    assert.deepEqual(host.state.shared["tc.repos.hidden"], []);
  }
});

test("a terminal's menu acts on the one that was clicked, and leaves out the pane's rows where it has none", async () => {
  const menu = await open({ tab: "pane", target: { pane: "p1", terminal: "k1" } });
  assert.deepEqual(
    menu.names(),
    ["Rename", "Split right", "Split down", "Close pane"],
    "one alone fills its tab already",
  );
  menu.click("menu-pane.split-down");
  assert.deepEqual(menu.ran(), [["pane.split", { direction: "down", pane: "p1" }]]);
  const loose = await open({ tab: "pane", target: { pane: "block", terminal: "k1" } });
  assert.deepEqual(loose.names(), ["Send right-clicks to the terminal"], "never an empty menu");
  const helper = await open(
    { tab: "pane", target: { pane: "block", terminal: "k1" } },
    {
      terminals: [
        { address: "k1", parent: "k0" },
        { address: "k0", name: "nav" },
      ],
    },
  );
  assert.deepEqual(helper.names(), ["Send back to Nav"]);
  const byHq = await open(
    { tab: "pane", target: { pane: "block", terminal: "k1" } },
    {
      terminals: [
        { address: "k1", parent: "k0" },
        { address: "k0", name: null, labels: { "tc.agent": "hq" } },
      ],
    },
  );
  assert.deepEqual(byHq.names(), ["Send back to HQ"], "HQ's own terminal has no name");
});

test("the row that zooms a pane says what it does to one that's zoomed already", async () => {
  const menu = await open(
    { tab: "pane", target: { pane: "p1", terminal: "k1" } },
    {
      panes: [
        { ...PANE, zoomed: true },
        { ...PANE, pane: "p2" },
      ],
    },
  );
  assert.ok(menu.names().includes("Show all panes"));
  assert.ok(!menu.names().includes("Zoom"));
  const split = await open(
    { tab: "pane", target: { pane: "p1", terminal: "k1" } },
    { panes: [PANE, { ...PANE, pane: "p2" }] },
  );
  assert.ok(split.names().includes("Zoom"));
});

test("the button for a session alone in its tab splits it and copies its folder and branch, each only where there is one", async () => {
  const strap = { tab: "strap", target: { pane: "p1" } },
    both = await open(strap, { panes: [{ ...PANE, branch: "nav" }] }),
    copied = [];
  assert.deepEqual(both.names(), ["Split right", "Split down", "Copy folder path", "Copy branch name"]);
  for (const [id, words] of [
    ["menu-copy", "/code/api"],
    ["menu-copy-branch", "nav"],
  ]) {
    find(both.draw(), id).handlers.on_click({}, { notify() {}, write_to_clipboard: (text) => copied.push(text) });
    assert.equal(copied.at(-1), words);
  }
  assert.deepEqual((await open(strap)).names(), ["Split right", "Split down", "Copy folder path"]);
});

test("a terminal that sends its right-clicks on keeps the row that turns it off", async () => {
  const menu = await open(
    { tab: "pane", target: { pane: "p1", terminal: "k1" } },
    { terminals: [{ address: "k1", labels: { "herdr.right-click": "program" } }] },
  );
  assert.ok(menu.names().includes("Show this menu on right-click"));
  menu.click("menu-terminal.right_click-menu");
  assert.deepEqual(menu.ran(), [["terminal.right_click", { terminal: "k1", to: "menu" }]]);
});

test("a dictation while a menu is open goes to the chat, and the menu closes", async () => {
  for (const tab of ["pane", "new"]) {
    const menu = await open({ tab, target: { pane: "p1", terminal: "k1" } });
    find(menu.draw(), "tc-menu").handlers.on_key_down({ key: "v", keystroke: "ctrl-v" }, { stop_propagation() {} });
    assert.deepEqual([menu.ran(), host.state.closed], [[["tc-tabs.paste", undefined]], "o1"], tab);
  }
});

test("an open doc's tab has a menu that pins or unpins it and closes it", async () => {
  const target = { key: "~/docs/a b/plan.md", pane: "p1" };
  const menu = await open({ tab: "doc", target: { ...target, pinned: false } });
  assert.deepEqual(menu.names(), ["Pin", "Close tab"]);
  menu.click("menu-doc-pin");
  assert.deepEqual(menu.ran(), [["tc-docs.to=p1 press=pin=~/docs/a b/plan.md", undefined]]);
  const pinned = await open({ tab: "doc", target: { ...target, pinned: true } });
  assert.deepEqual(pinned.names(), ["Unpin", "Close tabpinned"]);
  pinned.click("menu-doc-close");
  assert.deepEqual(pinned.ran(), [], "a pinned one stays until it's unpinned");
});

test("a space moves by its menu, only where there's a place to go", async () => {
  const state = { spaces: ["s1", "s2", "s3"].map((id) => ({ id, tabs: [] })) };
  const space = await open({ tab: "space", target: { id: "s2", git: null, back: "s1", on: null } }, state);
  assert.deepEqual(space.names(), ["Rename", "Move up", "Color", "Close space"]);
  space.click("menu-space-back");
  assert.deepEqual(space.ran(), [["space.move", { id: "s2", index: 1 }]]);
});

test("a tab's menu pins it, and a pinned one closes only once it's unpinned, but for HQ", async () => {
  const at = { tab: "tab", target: { id: "t1" } },
    pins = () => host.state.shared["tc.tabs.pins"];
  const menu = await open(at, { panes: [{ pane: "p1", tab: "t1", terminal: "k1" }] });
  menu.click("menu-tab-pin");
  assert.deepEqual(pins().ids, ["t1"]);
  const pinned = await open(at, { panes: [{ pane: "p1", tab: "t1", terminal: "k1" }], shared: host.state.shared });
  assert.deepEqual(pinned.names(), ["Unpin", "Rename", "Close tabpinned"]);
  pinned.click("menu-tab.close-");
  assert.deepEqual(pinned.ran(), []);
  pinned.click("menu-tab-pin");
  assert.deepEqual(pins().ids, []);
  const over = await open(at, {
    panes: [{ pane: "p1", tab: "t1", terminal: "k1" }],
    terminals: [{ address: "k1", state: "exited", labels: {} }],
  });
  assert.equal(over.names()[0], "Pinended");
  over.click("menu-tab-pin");
  assert.equal(pins()?.ids?.length ?? 0, 0, "there's nothing in it to pin");
  const hq = await open(at, {
    panes: [{ pane: "p1", tab: "t1", terminal: "k1" }],
    terminals: [
      { address: "k1", state: "live", program: { key: "claude", agent: true }, labels: { "tc.agent": "hq" } },
    ],
  });
  assert.deepEqual(hq.names().slice(0, 2), ["Unpin", "Rename"]);
  assert.ok(!hq.names().some((name) => name.endsWith("pinned")), "HQ still closes from here");
  hq.click("menu-tab-pin");
  assert.equal(pins().hq, false);
});

test("a tab's menu renames and closes it", async () => {
  const menu = await open({ tab: "tab", target: { id: "t1" } });
  assert.deepEqual(menu.names(), ["Pin", "Rename", "Close tab"]);
});

test("a space's menu has the worktree rows its checkout calls for", async () => {
  const names = async (target, state) => (await open({ tab: "space", target: { id: "s1", ...target } }, state)).names();
  assert.deepEqual(await names({ git: null }), ["Rename", "Color", "Close space"]);
  assert.deepEqual(await names({ git: "main" }), ["Rename", "New worktree", "Open worktree", "Color", "Close space"]);
  assert.deepEqual(await names({ git: "linked" }), [
    "Rename",
    "New worktree",
    "Open worktree",
    "Remove worktree",
    "Color",
    "Close space",
  ]);
  // The sidebar didn't know yet, so the menu asks.
  assert.equal((await names({}, { exec: git("/code/api", "/code/api/.git") })).includes("New worktree"), true);
  assert.equal((await names({}, { exec: git("/code/nav", "/code/api/.git") })).includes("Remove worktree"), true);
  assert.equal((await names({})).includes("New worktree"), false, "nor does git");
});

test("Remove worktree asks about an agent at work there before Herdr's own box opens", async () => {
  const pressed = async (status) => {
    const menu = await open(
      { tab: "space", target: { id: "s1", git: "linked" } },
      {
        spaces: [{ ...SPACE, name: "shop" }],
        panes: [{ ...PANE, program: { name: "Claude Code", agent: true }, status }],
      },
    );
    menu.click("menu-worktree-remove");
    return menu.ran().map(([what, spec]) => (spec ? [spec.mod, spec.props] : what));
  };
  assert.deepEqual(await pressed("working"), [["tc-ask", { close: "worktree", id: "s1" }]]);
  // tc-tabs looks for words typed there first, and opens Herdr's (close-check.test.mjs).
  assert.deepEqual(await pressed("done"), ["tc-tabs.look=worktree s1"]);
});

test("a space's color is picked by hand or by the arrow keys, and Escape folds the colors first", async () => {
  const menu = await open(
    { tab: "space", target: { id: "s1", git: null } },
    { shared: { "space.colors": { s2: "ansi1" } } },
  );
  assert.equal(find(menu.draw(), "swatch-ansi4"), null);
  menu.click("menu-color");
  menu.click("swatch-ansi4");
  assert.deepEqual(host.state.shared["space.colors"], { s2: "ansi1", s1: "ansi4" });
  menu.over();
  menu.keys("escape");
  assert.ok(find(menu.draw(), "swatch-ansi4"), "still there while they close");
  menu.over();
  assert.equal(find(menu.draw(), "swatch-ansi4"), null);
  menu.keys("enter", "right", "right", "enter"); // Still on Color, from the click.
  assert.equal(host.state.shared["space.colors"].s1, "ansi3");
});

test("leaving Color with either arrow gives the keys back to the highlighted row", async () => {
  for (const key of ["down", "up"]) {
    const menu = await open(
      { tab: "space", target: { id: "s1", git: null } },
      { spaces: [{ ...SPACE, name: "shop" }] },
    );
    menu.keys("up", "up", "enter");
    menu.over();
    assert.ok(find(menu.draw(), "swatch-ansi3"));
    menu.keys(key, "right", "right", "enter");
    assert.equal(host.state.shared["space.colors"]?.s1, undefined);
    assert.ok(menu.ran().length, "Enter acts on the new row");
  }
});

const PAGES = ["Home", "Agents", "Docs", "Activity", "Analytics", "Files", "Changes"];
test("the + menu follows HQ after a resume on the other account with shared history", async () => {
  const files = new Map(
    [".claude", ".claude2"].map((dir) => [`/fake/home/${dir}/sessions/50.json`, '{"sessionId":"hq-chat"}']),
  );
  for (const [platform, account, command] of [
    ["windows", "claude", ["claude"]],
    ["windows", "claude2", ["pwsh", "-NoProfile", "-File", "C:/Fake Home/.local/bin/claude2.ps1"]],
    ["macos", "claude2", ["claude2"]],
    ["windows", null, ["claude"]],
  ]) {
    const menu = await open(
      { tab: "new" },
      {
        terminals: account
          ? [
              {
                address: "k1",
                state: "live",
                labels: { "tc.agent": "hq", "tc.account": account },
                program: { key: "claude", agent: true },
              },
            ]
          : [],
        window: { platform },
        home: platform === "windows" ? "C:/Fake Home" : "/fake/home",
        knownAgents: [{ ...agent("claude"), run: ["claude", "--model", "opus"] }],
        readTextFile: async (path) => files.get(path) ?? null,
      },
    );
    menu.click("menu-agent-claude");
    assert.deepEqual(menu.ran(), [
      ["tab.new", { space: "s1", argv: [...command, "--model", "opus"], folder: "/code/api" }],
    ]);
  }
});
test("the + menu offers only Claude Code and OpenCode, by click or by number, whatever else is installed", async () => {
  const known = [agent("claude"), agent("gemini"), agent("codex", false), agent("opencode"), agent("pi", false)];
  const menu = await open({ tab: "new" }, { shared: { "new-menu.agents": { "": known } }, knownAgents: known });
  assert.deepEqual(menu.names(), ["Terminal", "claude1", "opencode2", ...PAGES]);
  menu.keys("2", "3");
  assert.deepEqual(menu.ran(), [["tab.new", { space: "s1", argv: ["opencode", "mini"], folder: "/code/api" }]]);
});

test("the + menu leaves out the one that isn't installed, and names both when neither is", async () => {
  const agentsOf = async (...known) =>
    (await open({ tab: "new" }, { knownAgents: known })).names().slice(1, -PAGES.length);
  assert.deepEqual(await agentsOf(agent("claude"), agent("opencode", false), agent("gemini")), ["claude1"]);
  const menu = await open({ tab: "new" }, { knownAgents: [agent("claude", false), agent("opencode", false)] });
  assert.deepEqual(menu.names().slice(1, 3), ["claudenot installed", "opencodenot installed"]);
  menu.click("menu-agent-claude");
  menu.keys("1");
  assert.deepEqual(menu.ran(), []);
});

test("Rename asks in our own box, for a pane, a tab and a space", async () => {
  for (const [tab, target, args] of [
    ["pane", { pane: "p1", terminal: "k1" }, { pane: "p1" }],
    ["tab", { id: "t1" }, { id: "t1" }],
    ["space", { id: "s1", git: null }, { id: "s1" }],
  ]) {
    const menu = await open({ tab, target });
    menu.click(`menu-${tab}.rename-`);
    assert.deepEqual(
      menu.ran().map(([name, { props }]) => [name, props.command]),
      [["openOverlay", { name: `${tab}.rename`, args }]],
    );
  }
});

test("Close pane, tab and space ask before they end an agent at work", async () => {
  const state = {
    spaces: [{ id: "s1", name: "api", tabs: [{ id: "t1" }, { id: "t2" }] }],
    panes: [
      { pane: "p1", tab: "t1", terminal: "k1", status: "working", program: { name: "Claude Code", agent: true } },
    ],
  };
  for (const [tab, target] of [
    ["pane", { pane: "p1", terminal: "k1" }],
    ["tab", { id: "t1" }],
    ["space", { id: "s1", git: null }],
  ]) {
    const menu = await open({ tab, target }, state);
    menu.keys("up", "enter");
    assert.deepEqual(
      menu.ran().map(([name, { props }]) => [name, props.close]),
      [["openOverlay", tab === "pane" ? "tab" : tab]],
    ); // Alone in its tab, it takes the tab with it.
  }
});

test("the way to end HQ is in its tab's and its pane's menu, and it always asks", async () => {
  const hq = { name: "Claude Code", agent: true },
    state = {
      spaces: [{ id: "s1", name: "api", tabs: [{ id: "t1" }, { id: "t2" }] }],
      panes: [
        { pane: "p1", tab: "t1", terminal: "k1", program: hq },
        { pane: "p2", tab: "t1", terminal: "k2", program: { shell: true } },
      ],
      terminals: [
        { address: "k1", state: "live", status: "idle", program: hq, labels: { "tc.agent": "hq" } },
        { address: "k2", state: "live" },
      ],
    };
  for (const [tab, target, close] of [
    ["pane", { pane: "p1", terminal: "k1" }, { close: "pane", id: "p1" }],
    ["tab", { id: "t1" }, { close: "tab", id: "t1" }],
  ]) {
    const menu = await open({ tab, target }, state);
    assert.equal(menu.names().at(-1), "Close HQ…");
    menu.keys("up", "enter");
    assert.deepEqual(
      menu.ran().map(([name, { props }]) => [name, props]),
      [["openOverlay", close]],
    );
  }
  const beside = await open({ tab: "pane", target: { pane: "p2", terminal: "k2" } }, state);
  assert.equal(beside.names().at(-1), "Close pane");
  // Alone in its tab it takes that along, and closing its space is a way to end it too.
  const alone = { ...state, panes: state.panes.slice(0, 1) };
  for (const [tab, target, close] of [
    ["pane", { pane: "p1", terminal: "k1" }, { close: "tab", id: "t1" }],
    ["space", { id: "s1", git: null }, { close: "space", id: "s1" }],
  ]) {
    const menu = await open({ tab, target }, alone);
    menu.keys("up", "enter");
    assert.deepEqual(
      menu.ran().map(([name, { props }]) => [name, props]),
      [["openOverlay", close]],
    );
  }
});

test("Enter picks the row that was lit, though agents came in above it meanwhile", async () => {
  const menu = await open({ tab: "new" }, { knownAgents: [] });
  menu.keys("down", "down");
  menu.menu.agents = [agent("claude"), agent("opencode")];
  menu.keys("enter");
  assert.deepEqual(menu.ran().at(-1), ["tab.new", { mod: "tc-docs", name: "Home" }]);
});

test("the + menu opens a page in a tab, and goes to the tab this space has for it already", async () => {
  const tabs = ["t1", "t2", "t3", "t4"].map((id) => ({ id })),
    page = (tab, mod) => ({ pane: `p-${tab}`, tab, mod });
  const space = { spaces: [{ id: "s1", name: "api", active: true, tabs }], focused: { tab: "t1", pane: "p1" } },
    term = { pane: "p1", tab: "t1", terminal: "k1", cwd: "/code/api" };
  const pick = async (row, state = {}) => {
    const menu = await open({ tab: "new" }, { ...space, panes: [term], ...state });
    menu.click(`menu-page-${row}`);
    return menu.ran().filter(([command]) => !command.endsWith(" asked")); // The page hears it's asked for something besides.
  };
  assert.deepEqual(await pick("docs"), [["tab.new", { mod: "tc-docs", name: "Docs" }]]);
  // Another page keeps its tab, one beside a terminal isn't a tab of its own, and the one on screen already is where you are.
  const shows = { "tc.docs.shows": { t1: "docs", t2: "home", t3: "docs" } };
  const panes = [term, page("t2", "tc-docs"), page("t3", "tc-docs")];
  assert.deepEqual(await pick("activity", { panes, shared: shows }), [
    ["tab.new", { mod: "tc-docs", name: "Activity" }],
  ]);
  assert.deepEqual(await pick("docs", { panes: [term, page("t1", "tc-docs"), page("t3", "tc-docs")], shared: shows }), [
    ["tab.select", { id: "t3" }],
  ]);
  assert.deepEqual(await pick("docs", { panes, shared: shows, focused: { tab: "t3", pane: "p-t3" } }), []);
  // Docs is its list, there too, and not the doc it was left on.
  assert.deepEqual([saidNow["tc.docs.open"].pane, saidNow["tc.docs.open"].path], ["p-t3", null]);
});

test("a right click on a page's button lists where it can go, next to what, and where it is now", async () => {
  const space = {
      spaces: [{ id: "s1", name: "api", active: true, tabs: [{ id: "t1" }] }],
      focused: { tab: "t1", pane: "p1" },
    },
    term = { pane: "p1", tab: "t1", name: "nav-flicker", terminal: "k1", cwd: "/code/api" },
    docs = { pane: "d1", tab: "t1", mod: "tc-docs" };
  const lists = async (target, state) => {
    const menu = await open({ tab: "page", target }, { ...space, ...state });
    return menu.menu.rows({}).map(({ title, label, hint, off }) => [title, label, hint, off].filter(Boolean).join("|"));
  };
  const sides = ["Above", "To the right", "To the left"];
  assert.deepEqual(await lists("home", { panes: [term] }), [
    "Open Home|In its own tab",
    "Next to nav-flicker|Below",
    ...sides,
  ]);
  const shared = {
    "tc.docs.shows": { d1: "docs" },
    "tc.docs.keys": { d1: { pane: "d1", page: "docs", place: "below", beside: "p1" } },
  };
  assert.deepEqual(await lists("docs", { panes: [term, docs], shared }), [
    "Move Docs|In its own tab",
    "Next to nav-flicker|Below|now",
    ...sides,
  ]);
  assert.deepEqual(
    (await lists("docs", { panes: [docs], focused: { tab: "t1", pane: "d1" }, shared })).slice(1),
    ["Below", ...sides].map((side) => `${side}|nothing beside it|true`),
  );
  const menu = await open({ tab: "page", target: "home" }, { ...space, panes: [term] });
  menu.click("menu-place-left");
  assert.deepEqual(menu.ran().slice(0, 2), [
    ["pane.split", { direction: "right", mod: "tc-docs", pane: "p1" }],
    ["pane.swap", { target: "p1" }],
  ]);
});

test("a tooltip's words and a space's branch are copied as they are, and with no branch there's no row for one", async () => {
  const copied = async (props, state) => {
    const menu = await open(props, state),
      said = [];
    menu.menu.choose(
      menu.menu.rows({}).find((row) => row.copies),
      { write_to_clipboard: (words) => said.push(words) },
    );
    return [menu.names(), said, host.state.closed];
  };
  assert.deepEqual(await copied({ tab: "copy", target: { label: "Copy path", words: "a dir/b_c.js" } }), [
    ["Copy path"],
    ["a dir/b_c.js"],
    "o1",
  ]);
  const [names, said] = await copied(
    { tab: "space", target: { id: "s1", git: "main" } },
    { panes: [{ ...PANE, branch: "me/nav_fix" }] },
  );
  assert.deepEqual([names.slice(0, 2), said], [["Rename", "Copy branch name"], ["me/nav_fix"]]);
});

test("a right click on an agent goes to its session or its doc, and says when it has none yet", async () => {
  const at = (doc) => ({ tab: "agent", target: { address: "k1", doc } });
  assert.deepEqual((await open(at("/fake/home/docs/nav/plan.md"))).names(), ["Go to session", "Open its doc"]);
  const none = await open(at(null));
  assert.ok(text(find(none.draw(), "menu-agent-doc")).includes("none yet"));
  assert.equal(find(none.draw(), "menu-agent-doc").handlers?.on_click, undefined);
});

test("what comes on a sidebar row under the pointer is in its menu too, for a touch screen", async () => {
  const names = async (tab, target) => (await open({ tab, target })).names();
  for (const [pinned, says] of [
    [false, "Pin to the top"],
    [true, "Unpin"],
  ]) {
    const menu = await open({ tab: "agent", target: { address: "k1", doc: null, pinned } });
    assert.ok(menu.names().includes(says));
    menu.click("menu-agent-pin");
    assert.deepEqual(host.ran.find(([name]) => name === "terminal.pin")[1], { terminal: "k1", pinned: !pinned });
    host.ran.length = 0;
  }
  const failure = { url: "https://github.com/a/b/actions/runs/1" };
  const target = { path: "/docs/nav/plan.md", id: "20", entry: "e1" };
  for (const [readTextFile, goes] of [
    [async () => "# Nav", "tc-docs.read=/docs/nav/plan.md#20"],
    [() => Promise.reject(new Error("gone")), "tc-docs.activity=decided/e1"],
  ]) {
    const decided = await open({ tab: "decided", target }, { readTextFile });
    assert.deepEqual(decided.names(), ["Open its doc at this question"]);
    decided.click("menu-decided-doc");
    await new Promise(setImmediate);
    assert.deepEqual(host.ran.at(-1)[0], goes);
  }
  // Ours have a box and a shadow of their own, and close on a press beside them: only a terminal's is in Herdr's frame.
  for (const [tab, target] of [
    ["agent", { address: "k1", doc: null }],
    ["failure", { failure }],
    ["read", { path: "/docs/nav/plan.md" }],
    ["decided", { path: "/docs/nav/plan.md", id: "20" }],
  ])
    assert.ok(find((await open({ tab, target })).draw(), "menu-shade"), tab);
  assert.equal(find((await open({ tab: "pane", target: { id: "p1" } })).draw(), "menu-shade"), null);
  assert.deepEqual(await names("failure", { failure }), ["Open on GitHub", "Dismiss"]);
  assert.deepEqual(await names("failure", { failure, stays: true }), ["Open on GitHub"]);
  assert.deepEqual(await names("failure", { failure: { url: "https://ci.example/1" } }), ["Open its page", "Dismiss"]);
  const repo = "github.com/me/shop",
    hide = "Hide shop's pull requests";
  assert.deepEqual(await names("failure", { failure, repo }), ["Open on GitHub", "Dismiss", hide]);
  assert.deepEqual(await names("pull", { url: "https://github.com/me/shop/pull/1", repo }), ["Open on GitHub", hide]);
  const hidden = await open({ tab: "hidden", target: {} }, { shared: { "tc.repos.hidden": ["billing", "me/shop"] } });
  assert.deepEqual(hidden.names(), ["Show billing's pull requests", "Show shop's pull requests"]);
  const read = await open({ tab: "read", target: { path: "/docs/nav/plan.md" } });
  assert.deepEqual(read.names(), ["Open it", "Don't show this here again"]);
  read.click("menu-read-off");
  assert.equal(host.state.shared["tc.reads.waved"].path, "/docs/nav/plan.md");
  assert.ok(host.ran.some(([name]) => name === "tc-docs.wave-off=/docs/nav/plan.md"));
});

test("a pull request's link opens on GitHub or in Changes, by keys too, and Escape does neither", async () => {
  const url = "https://github.com/me/shop/pull/1",
    pressed = async (link, ...keys) => {
      const menu = await open({ tab: "pull-link", target: { url: link } });
      assert.deepEqual(menu.names(), ["Open on GitHub", "Open in Changes"]);
      menu.keys(...keys);
      return menu.ran().filter(([name]) => name !== "closeOverlay");
    };
  assert.deepEqual(await pressed(url, "down", "enter"), [["browser", url]]);
  assert.deepEqual(
    (await pressed(`${url}?a from t2`, "down", "down", "enter")).map(([name]) => name),
    [`tc-docs.pull=${url}`],
  );
  assert.deepEqual(await pressed(url, "down", "escape"), []);
});

test("Open on GitHub goes to the browser, also where a press on the row opens the pull request here", async () => {
  const repo = "github.com/me/shop",
    url = `https://${repo}/pull/1`,
    state = { shared: { "tc.checkouts": { [repo]: { folder: "/code/shop", on: null } } } };
  for (const [tab, target] of [
    ["pull", { url, repo }],
    ["failure", { failure: { url }, repo }],
  ]) {
    const menu = await open({ tab, target }, state);
    menu.click(`menu-${tab}-open`);
    assert.deepEqual(menu.ran(), [["browser", url]]);
  }
});

test("a right click on the comment button opens what's there, also right after the first, and checks who gets them", async () => {
  const live = { state: "live", program: { agent: "claude", name: "claude" } },
    terminals = [
      { address: "t1", labels: { "tc.agent": "hq" }, ...live },
      { address: "t2", labels: { "tc.agent": "Nav flicker" }, ...live },
    ],
    opened = (shared = {}) => open({ tab: "stills" }, { terminals, shared }),
    picked = (menu) =>
      ["t1", "t2"].filter((id) => findAll(find(menu.draw(), `menu-stills-to-${id}`), isCheck).length === 1),
    isCheck = (n) => n.kind === "svg" && /check\.svg$/.test(n.arg);
  const none = await opened();
  assert.equal(none.names()[0], "Open Comments on Herdrnone yet");
  assert.deepEqual(picked(none), ["t1"]);
  const one = { id: "a", on: { kind: "doc" }, text: "Too tight" },
    some = await opened({ "tc.docs.comments": { [STILLS]: { list: [one], drafts: [] } } });
  assert.equal(some.names()[0], "Open Comments on Herdr");
  some.click("menu-stills-to-t2");
  assert.deepEqual(picked(await opened(host.state.shared)), ["t2"]);
});
