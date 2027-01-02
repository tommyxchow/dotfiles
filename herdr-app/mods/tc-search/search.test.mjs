import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { find, findAll, focus_handle, host, loadMod, style, text, windowOf } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const arg = (name, required = false) => ({ name, required });
const COMMANDS = [
  { name: "tab.new", args: [arg("name"), arg("mod")] },
  { name: "tab.close", args: [arg("id")] },
  { name: "tab.rename", args: [arg("id"), arg("name")] },
  { name: "pane.split", args: [arg("direction", true)] },
  { name: "layout.switch", args: [arg("name")] },
  { name: "layout.clone", args: [arg("name", true)] },
  { name: "mod.clone", args: [arg("name", true)] },
  { name: "mod.open", args: [arg("name", true)] },
  { name: "app.theme", args: [arg("name", true)] },
  { name: "app.palette", args: [] },
  { name: "window.close", args: [] },
  { name: "terminal.kill", args: [arg("terminal", true)] },
  { name: "terminal.dance", args: [], about: "Something new." },
];
const claude = { name: "Claude Code", agent: true, icon: "claude.svg" },
  shell = { name: "pwsh", shell: true, icon: "shell.svg" };
const terminal = (address, over) => ({
  address,
  state: "live",
  status: "idle",
  program: claude,
  cwd: "/code/shop",
  labels: {},
  ...over,
});
const DOCS = [
  ["nav/plan.md", "Stop the nav flicker"],
  ["nav/report.md", "Report: nav"],
  ["bills/plan.md", "Which invoices fail"],
].map(([path, title], i) => ({ path: `/fake/home/docs/${path}`, title, at: Date.now() - i * 1000 }));
const STATE = {
  commands: COMMANDS,
  layouts: ["main", "tc"],
  keys: [
    { section: "global", keys: "ctrl-shift-t", action: "tab.new" },
    { section: "terminal", keys: "ctrl-w", action: "tab.close" },
  ],
  shared: { "tc.docs.list": DOCS },
  props: { overlay: "mod-tc-search" },
  terminals: [
    terminal("k1", { name: "bills" }),
    terminal("k2", { name: "nav-flicker", status: "blocked", report: { msg: "Push it to main?" } }),
    terminal("k3", { program: shell, name: "logs" }),
  ],
  agents: [
    { address: "k1", space: "s1" },
    { address: "k2", space: "s1" },
  ],
  spaces: [{ id: "s1", name: "shop", tabs: [{ id: "t1" }, { id: "t2" }] }],
  panes: [
    { pane: "p1", tab: "t1", terminal: "k1", program: claude },
    { pane: "p3", tab: "t2", terminal: "k3", program: shell, name: "logs" },
  ],
};

const HOUR = 3_600_000;
// The activity log in a folder of its own: each request as { number, ago, title, said, more, stands }, by the day it was asked.
function logWith(t, requests, junk = []) {
  const root = tempFolder("tc-search-log-"),
    folder = join(root, ".local/state/activity"),
    days = new Map();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(folder, { recursive: true });
  for (const { number, ago, title, said = "", more = "", stands = "live", by, project } of requests) {
    const at = new Date(Date.now() - ago),
      day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`,
      time = at.toISOString();
    days.set(day, [
      ...(days.get(day) ?? []),
      JSON.stringify({ id: `ask-${number}`, at: time, asked: time, ask: stands, title, said, more, by, project }),
    ]);
  }
  for (const [day, lines] of days) writeFileSync(join(folder, `${day}.jsonl`), [...lines, ...junk, ""].join("\n"));
  return { home: root, readTextFile: async (path) => readFileSync(path, "utf8") };
}

async function open(state = {}, during) {
  host.reset({ ...STATE, ...state });
  const { default: Search } = await loadMod("tc-search/main.js"),
    search = new Search(),
    work = [];
  const cx = {
    focus_handle,
    notify() {},
    stop_propagation() {},
    spawn: (fn) => work.push(fn(cx)),
    sleep: async () => {},
    timer: { after() {}, every() {} },
  };
  search.init(null, cx);
  during?.(search, cx);
  await Promise.all(work);
  const draw = () => search.render(cx);
  const isRow = (n) =>
    /^search-(?:page|agent|ask|doc|space|tab|pane|more|[\w-]+\.\w+):/.test(n.elementId ?? "") &&
    !/-(lit|lift|tip)$/.test(n.elementId);
  // Read in a window so tall that every row is near enough to be drawn.
  const rows = () => {
    const { tall } = search;
    search.tall = 1e5;
    const found = findAll(draw(), isRow);
    search.tall = tall;
    return found;
  };
  return {
    search,
    draw,
    rows: () => rows().map(text),
    ran: () => host.ran,
    type: (words) => {
      search.input.set_value(words);
      search.input.listeners.change({}, cx);
    },
    keys: (...keys) => {
      for (const key of keys) {
        find(draw(), "search").handlers.on_key_down({ key }, cx);
      }
    },
    picked: () => search.picked()?.title,
    enter: () => {
      draw();
      search.input.listeners.submit({}, cx);
    },
    click: (at) => rows()[at].handlers.on_click({}, cx),
  };
}

test("Search holds the result rows while history is outstanding and only then reports no matches", async (t) => {
  const log = logWith(t, [{ number: 8, ago: HOUR, title: "Marzipan orders" }]);
  const due = [];
  const search = await open({ ...log, shared: { "tc.docs.list": [] } }, (search, cx) => {
    cx.timer.after = (ms, fn) => due.push([ms, () => fn(cx)]);
    search.asks("marzipan", cx);
    assert.doesNotMatch(text(search.render(cx)), /Nothing matches/);
    for (const [ms, fn] of due.splice(0)) if (ms === 400) fn();
    assert.ok(find(search.render(cx), "search-loading-bars"));
  });
  assert.match(text(search.draw()), /Marzipan orders/);
  assert.ok(find(search.draw(), "search-loading-bars"));
  for (let i = 0; i < 3; i++) for (const [, fn] of due.splice(0)) fn();
  assert.equal(find(search.draw(), "search-loading-bars"), null);
  search.type("xylophone");
  assert.match(text(search.draw()), /Nothing matches/);
});

test("before doc text arrives, even a search with no matches says it only checked titles", async () => {
  const search = await open();
  for (const query of ["nav", "marzipan"]) {
    search.type(query);
    assert.match(text(search.draw()), /doc titles only/i);
  }
});

test("it opens over the box you pressed on Home, inside the window, and in the middle from a key", async (t) => {
  const { tell } = await loadMod("../shared/tell.js"),
    { PRESSED_AT } = await loadMod("../shared/search.js"),
    was = globalThis.window;
  t.after(() => {
    globalThis.window = was;
    tell(PRESSED_AT, undefined);
  });
  const leftFrom = async (x, ago = 0) => {
    tell(PRESSED_AT, { box: { x, y: 60, width: 356, height: 28 }, at: Date.now() - ago });
    globalThis.window = { ...was, viewport_size: () => ({ width: 1600, height: 1000 }) };
    return (await open()).search.over?.left ?? null;
  };
  assert.equal(await leftFrom(700), 700 + 178 - 320, "its middle over the box's");
  assert.equal(await leftFrom(1240), 1600 - 640 - 16, "and no further than the window goes");
  assert.equal(await leftFrom(700, 10_000), null, "a press from before says nothing");
});

test("with nothing typed it shows the pages, the agents that need you first, the docs and every command with its keys", async () => {
  const search = await open(),
    rows = search.rows();
  assert.deepEqual(rows.slice(0, 5), ["Home", "Agents", "Docs", "Activity", "Analytics"]);
  assert.match(rows[5], /^Nav flickerPush it to main\?Needs you/);
  assert.match(rows[6], /^Bills/);
  assert.match(rows[7], /^Stop the nav flicker/);
  assert.ok(rows.includes("New tabCtrl ⇧ T"));
  assert.ok(rows.includes("Close tab"), "a key that works only in a terminal isn't the command's");
});

test("before typing, working and waiting agents come before finished ones, newest first in each group", async () => {
  const terminals = [
    terminal("HQ", { status: "done" }),
    terminal("nav-flicker", { status: "blocked" }),
    terminal("git-tags", { status: "done" }),
    terminal("footer-year"),
    terminal("round-the-totals", { status: "blocked" }),
    terminal("rename-the-total", { status: "working" }),
    terminal("notes"),
    terminal("send-the-receipts-again", { status: "blocked" }),
    terminal("sort-orders"),
    terminal("invoice-export", { status: "working" }),
    terminal("customer-email", { status: "done" }),
    terminal("search-box", {
      status: "working",
      report: { app: "claude-code", state: "working", msg: "1 shell still running" },
      records: { b1: { app: "claude-code", state: "working" } },
    }),
    terminal("tax-rules", { status: "error", report: { msg: "You've hit your limit · resets 7pm" } }),
  ].map((k, i) => ({ ...k, name: k.address, created_ms: i + 1 }));
  // The last four run under HQ without panes.
  const agents = terminals.slice(0, 9).map(({ address, status }) => ({ address, status })),
    search = await open({ terminals, agents }),
    listed = () => {
      search.draw();
      return search.search.rows.filter(({ kind }) => kind === "agent").map(({ title }) => title);
    };
  const first = [
    "Send the receipts again",
    "Round the totals",
    "Nav flicker",
    "Invoice export",
    "Rename the total",
    "Tax rules",
  ];
  assert.deepEqual(listed(), first);
  const more = search.rows().indexOf("Show 7 more");
  assert.ok(more > 0);
  search.keys(...Array(more).fill("down"));
  search.enter();
  assert.deepEqual(listed(), [
    ...first,
    "Search box",
    "Git tags",
    "HQ",
    "Customer email",
    "Sort orders",
    "Notes",
    "Footer year",
  ]);
  assert.equal(search.picked(), "Search box");
});

test("typing ranks agents by the match and keeps the order of tied initials", async () => {
  const search = await open({
    terminals: [
      terminal("k1", { name: "queue-zones", status: "working" }),
      terminal("k2", { name: "quick-zoom", status: "done" }),
    ],
  });
  search.type("qz");
  assert.equal(search.picked(), "Quick zoom");
  search.type("queue");
  assert.equal(search.picked(), "Queue zones");
});

test("a permission it waits on starts with a capital, as the sidebar says it", async () => {
  const report = { msg: "approve Bash: git push" };
  const { rows } = await open({ terminals: [terminal("k2", { name: "nav-flicker", status: "blocked", report })] });
  assert.ok(rows().some((row) => row.startsWith("Nav flickerApprove Bash: git push")));
});

test("the command that zooms a pane says it brings the others back while one is zoomed", async () => {
  const commands = [...COMMANDS, { name: "pane.zoom", args: [] }];
  assert.ok((await open({ commands })).rows().includes("Zoom pane"));
  const panes = STATE.panes.map((pane) => ({ ...pane, zoomed: pane.pane === "p1" }));
  const rows = (await open({ commands, panes, focused: { pane: "p1" } })).rows();
  assert.ok(rows.includes("Show all panes"));
  assert.ok(!rows.includes("Zoom pane"));
});

test("it lists what Herdr's own list does, new commands too, but none that needs a target and no other layout", async () => {
  const rows = (await open()).rows();
  for (const title of ["Dance terminal", "Herdr's own command list", "Close window"])
    assert.ok(rows.includes(title), title);
  assert.ok(!rows.some((row) => /^Kill|^Layout: |^Next layout|^Duplicate |^Clone |^Switch /.test(row)));
  const mac = (await open({ window: { platform: "macos" } })).rows();
  assert.ok(!mac.includes("Close window"), "macOS has it in the menu bar");
});

test("a mod's own commands are listed, once each, and not the ones that can't run", async (t) => {
  const root = tempFolder("tc-search-");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (mod, palette) => {
    mkdirSync(join(root, "mods", mod), { recursive: true });
    writeFileSync(
      join(root, "mods", mod, "mod.json"),
      typeof palette === "string" ? palette : JSON.stringify({ palette }),
    );
  };
  put("notes", [
    { title: "Take a note", command: "notes.take" },
    { title: "Split again", command: "pane.split", args: { direction: "right" } },
    { title: "No side", command: "pane.split" },
    { title: "Gone", command: "mod.open", args: { name: "nowhere" } },
    { command: "notes.untitled" },
    null,
  ]);
  put("broken", "{");
  put("tc-docs", [{ title: "Home", command: "tab.new", args: { mod: "tc-docs", name: "Home" } }]);
  const search = await open({ appHome: root }),
    rows = search.rows();
  assert.ok(rows.includes("Take a note"));
  for (const title of ["Split again", "No side", "Gone"]) assert.ok(!rows.includes(title), title);
  assert.equal(rows.filter((row) => row === "Home").length, 1);
  search.type("take a note");
  search.enter();
  assert.deepEqual(search.ran(), [["notes.take", {}]]);
});

test("Enter opens the best match: a page, an agent with a pane or without one, a doc, a tab, a space", async () => {
  const goes = async (words) => {
    const search = await open();
    search.type(words);
    search.enter();
    assert.equal(host.state.closed, "mod-tc-search");
    return search.ran();
  };
  assert.equal((await goes("home"))[0][0], "tab.new");
  assert.deepEqual(await goes("bills"), [["pane.focus", { pane: "p1" }]]);
  assert.equal(windowOf((await goes("nav-flicker"))[0]), "k2");
  assert.ok(JSON.stringify([await goes("which invoices"), host.state.shared]).includes("bills/plan.md"));
  assert.deepEqual(await goes("logs"), [["tab.select", { id: "t2" }]]);
  assert.deepEqual(await goes("shop"), [["space.select", { id: "s1" }]]);
  assert.deepEqual(await goes("new tab"), [["tab.new", {}]]);
});

test("the arrows and the page keys move the pick and stop at the ends, and Esc closes", async () => {
  const search = await open();
  search.draw();
  assert.equal(search.picked(), "Home");
  search.keys("up");
  assert.equal(search.picked(), "Home");
  search.keys("down", "down");
  assert.equal(search.picked(), "Docs");
  search.keys("pagedown");
  assert.equal(search.search.rows.indexOf(search.search.picked()), 12);
  search.keys("pageup", "pageup");
  assert.equal(search.picked(), "Home");
  for (let i = 0; i < 20; i++) search.keys("pagedown");
  assert.equal(search.search.picked(), search.search.rows.at(-1));
  search.keys("escape");
  assert.equal(host.state.closed, "mod-tc-search");
});

test("the pick stays on its row when an agent starts above it, and goes back to the top on a new letter", async () => {
  const search = await open();
  search.draw();
  for (let i = 0; i < 7; i++) search.keys("down");
  assert.equal(search.picked(), "Stop the nav flicker");
  host.state.terminals = [...host.state.terminals, terminal("k9", { name: "new-one", status: "working" })];
  search.draw();
  assert.equal(search.picked(), "Stop the nav flicker");
  search.type("na");
  search.draw();
  assert.equal(search.search.picked(), search.search.rows[0]);
});

test("what was picked comes back first the next time, and nothing is lost when it's gone", async () => {
  const search = await open();
  search.type("which invoices");
  search.enter();
  const again = await open({
    localStorage: { recent: JSON.stringify(["agent:gone", ...JSON.parse(localStorage.getItem("recent"))]) },
  });
  assert.match(again.rows()[0], /^Which invoices fail/);
  assert.equal(again.rows().filter((row) => row.startsWith("Which invoices fail")).length, 1);
});

test("a command that fails says which, since the search has closed by then", async (t) => {
  const search = await open(),
    said = [];
  host.state.notify = (note) => said.push(note.title);
  host.refuse = () => true;
  t.after(() => {
    host.refuse = undefined;
  });
  search.type("new tab");
  search.enter();
  assert.deepEqual(said, ["Couldn't run New tab"]);
});

test("scrolling away from the pick takes it along, so Enter never runs a row that's out of sight", async () => {
  const search = await open();
  search.draw();
  Object.assign(search.search.scroll, { y: 200, viewport: 200 });
  search.search.scrolled({ notify() {} });
  const { rows, tops } = search.search,
    at = rows.indexOf(search.search.picked());
  assert.ok(tops[at] >= 200 && tops[at - 1] < 200, `${tops[at]}`);
  search.search.scroll.y = 0;
  search.search.scrolled({ notify() {} });
  const back = search.search.rows.indexOf(search.search.picked());
  assert.ok(tops[back] + 28 <= 200 && tops[back + 1] + 28 > 200, `${tops[back]}`);
});

test("Enter right after a letter runs what that letter finds, not what was drawn before it", async () => {
  const search = await open({ localStorage: { recent: JSON.stringify(["app.palette:{}"]) } });
  search.draw();
  assert.equal(search.picked(), "Herdr's own command list");
  search.type("new tab");
  search.search.input.listeners.submit({}, {});
  assert.deepEqual(search.ran(), [["tab.new", {}]]);
});

test("an agent is found by the name you gave its tab, and so is a pane beside it", async () => {
  const beside = { pane: "p4", tab: "t1", terminal: "k3", program: shell, name: "server" };
  const search = await open({
    spaces: [{ id: "s1", name: "shop", tabs: [{ id: "t1", name: "Release", named: true }, { id: "t2" }] }],
    panes: [...STATE.panes, beside],
  });
  search.type("release");
  assert.deepEqual(
    search.rows().map((row) => row.replace(/(shop|Release).*/, "")),
    ["Bills", "server"],
  );
});

test("search finds New session by its name, program or folder until it has a title", async () => {
  const program = { name: "OpenCode", key: "opencode", agent: true },
    findSession = (title) => open({ terminals: [terminal("k1", { program, title, cwd: "/code/warehouse" })] });
  const fresh = await findSession("OpenCode");
  for (const query of ["opencode", "new session", "warehouse"]) {
    fresh.type(query);
    assert.equal(fresh.picked(), "New session", query);
  }
  const titled = await findSession("OC | Fix the footer");
  titled.type("fix the footer");
  assert.equal(titled.picked(), "Fix the footer");
});

test("an agent's animal is its icon, and is named only beside one that has no name of its own", async () => {
  const { terminals } = STATE,
    worn = (terminal, says) => ({
      terminals: [{ ...terminal, status: "working", report: { msg: "Running the tests" } }],
      shared: { ...STATE.shared, "tc.side.animals": { k1: "wolf" }, ...says },
    }),
    row = async (state) => (await open(state)).rows().find((one) => /Running the tests/.test(one));
  const named = { ...terminals[0], address: "k1", name: "nav-flicker" };
  assert.equal(await row(worn(named)), "Nav flickerRunning the testsWorking");
  assert.match(await row(worn({ ...named, name: "", title: "" })), /Wolf\u2003Running the testsWorking$/);
  assert.match(
    await row(worn(named, { "tc.names.first": true })),
    /^WolfNav flicker\u2003Running the testsWorking$/,
    "led by it",
  );
});

test("a command that ends something isn't first in the list next time", async () => {
  const search = await open({
    spaces: [{ id: "s1", name: "shop", active: true, tabs: [{ id: "t1", active: true }, { id: "t2" }] }],
  });
  search.type("close tab");
  search.enter();
  assert.deepEqual([search.ran()[0][0], localStorage.getItem("recent")], ["tc-tabs.look=tab t1", undefined]);
});

test("Close tab closes the one on screen, and asks before it ends an agent at work", async () => {
  const spaces = [{ id: "s1", name: "shop", active: true, tabs: [{ id: "t1", active: true }, { id: "t2" }] }],
    close = async (status) => {
      const search = await open({ spaces, agents: [{ address: "k1", space: "s1", status }] });
      search.type("close tab");
      search.enter();
      return search.ran()[0];
    };
  // tc-tabs looks for words typed there first, and closes it (close-check.test.mjs).
  assert.deepEqual(await close("idle"), ["tc-tabs.look=tab t1", undefined]);
  const [name, { props }] = await close("working");
  assert.deepEqual([name, props.close, props.id], ["openOverlay", "tab", "t1"]);
});

test("pointing at a row picks it, so one row is lit and it's the one Enter runs", async () => {
  const search = await open(),
    at = (id) => find(search.draw(), id),
    lit = () =>
      findAll(
        search.draw(),
        (n) => /^search-.*:/.test(n.elementId ?? "") && n.calls.some(([name]) => name === "bg"),
      ).map(text);
  assert.deepEqual(lit(), ["Home"]);
  at("search-doc:/fake/home/docs/nav/report.md").handlers.on_mouse_move({}, { notify() {} });
  assert.equal(search.picked(), "Report: nav");
  assert.equal(lit().length, 1);
  search.keys("up");
  assert.equal(search.picked(), "Stop the nav flicker", "the arrows go on from there");
  search.enter();
  assert.ok(JSON.stringify([search.ran(), host.state.shared]).includes("nav/plan.md"));

  const again = await open(),
    old = find(again.draw(), "search-doc:/fake/home/docs/nav/report.md").handlers;
  again.type("nav");
  old.on_mouse_move({}, { notify() {} });
  assert.notEqual(again.picked(), "Report: nav", "a pointer that moves before what was typed is drawn picks nothing");
  again.type("tab");
  const now = again.picked();
  old.on_mouse_move({}, { notify() {} });
  assert.equal(again.picked(), now, "nor does a row that's gone, once the arrows have listed the new ones");
});

test("a group with more than it shows ends in a row that shows them all, by a click or by Enter", async () => {
  const docs = Array.from({ length: 12 }, (_, i) => ({
    path: `/fake/home/docs/d${i}/plan.md`,
    title: `Doc number ${i}`,
    at: Date.now() - i * 1000,
  }));
  const search = await open({ shared: { "tc.docs.list": docs } }),
    count = () => search.rows().filter((row) => row.startsWith("Doc number")).length,
    more = () => search.rows().findIndex((row) => row.startsWith("Show "));
  assert.deepEqual([count(), search.rows()[more()]], [5, "Show 7 more"]);
  search.click(more());
  assert.deepEqual([count(), more(), host.state.closed, search.ran()], [12, -1, undefined, []]);
  assert.equal(search.picked(), "Doc number 5", "the first of the ones that came in");

  search.type("number");
  assert.deepEqual([count(), search.rows()[more()]], [8, "Show 4 more"], "and another search starts short again");
  search.draw();
  for (let i = 0; i < 8; i++) search.keys("down");
  assert.equal(search.picked(), "Show 4 more");
  search.enter();
  assert.deepEqual([count(), host.state.closed], [12, undefined]);
  assert.equal(localStorage.getItem("recent"), undefined, "it isn't something you picked");
});

test("what's typed goes on after a reload, on the list it had found", async () => {
  const search = await open();
  search.search.input.listeners.focus({}, null);
  search.type("nav");
  const found = search.rows();

  const again = await open();
  assert.equal(again.search.input.value(), "nav");
  assert.deepEqual(again.rows(), found);
});

test("only the supported themes for this appearance are offered, even on a shipped layout", async () => {
  const offered = async (dark, layout) => {
    const { type, rows } = await open({
      themes: [
        ...["graphite", "ink", "moss", "atom-one-dark", "tidy-dark", "OLED", "Monokai Black"].map((name) => ({
          name,
          light: false,
        })),
        ...["paper", "win98", "tidy-light", "Vivid Light"].map((name) => ({ name, light: true })),
      ],
      layouts: ["main", "tc", "terminals", "win98"],
      settings: { dark },
      shared: { layout },
    });
    type("theme:");
    return rows()
      .map((row) => /Theme: (OLED|Monokai Black|Tidy Dark|Tidy Light|.*)/.exec(row)?.[1])
      .filter(Boolean)
      .sort();
  };
  assert.deepEqual(await offered(true, "tc"), ["Monokai Black", "OLED", "Tidy Dark"]);
  assert.deepEqual(await offered(false, "tc"), ["Tidy Light"]);
  assert.deepEqual(await offered(false, "win98"), ["Tidy Light"]);
});

test("the Bearded themes are found by that word, which their names leave out", async () => {
  const { type, rows } = await open({
    themes: ["graphite", "OLED", "tidy-dark", "Monokai Black"].map((name) => ({ name, light: false })),
    settings: { dark: true },
  });
  type("bearded");
  assert.deepEqual(
    rows()
      .map((row) => /Theme: (OLED|Monokai Black|.*)/.exec(row)?.[1])
      .sort(),
    ["Monokai Black", "OLED"],
  );
});

test("a worktree is made or opened from here, for the project of the terminal you're in", async () => {
  for (const [words, action] of [
    ["new worktree", "new"],
    ["open worktree", "open"],
  ]) {
    const page = await open({
      spaces: [{ ...STATE.spaces[0], active: true }],
      panes: [{ ...STATE.panes[0], cwd: "/code/shop" }],
      focused: { pane: "p1" },
    });
    page.type(words);
    page.enter();
    const { mod, props } = page.ran().find(([name]) => name === "openOverlay")[1];
    assert.deepEqual([mod, props], ["worktree", { space: "s1", folder: "/code/shop", action }]);
  }
});

test("a session is found by who it is, too", async () => {
  const { type, rows } = await open({ shared: { ...STATE.shared, "tc.side.animals": { k2: "wolf" } } });
  type("wolf");
  assert.equal(rows().length, 1);
  assert.match(rows()[0], /^Nav flicker/);
});

test("what you asked for is found by its title, by your own words and by what came back, the newest you asked first", async (t) => {
  const log = logWith(
      t,
      [
        {
          number: 1,
          ago: 60_000,
          title: "Stop the menu jumping",
          said: "the menu hops when I scroll",
          stands: "working",
        },
        {
          number: 2,
          ago: 30 * HOUR,
          title: "Shorter welcome mail",
          more: "It's three lines now, with the parcel first.",
        },
        { number: 3, ago: 40 * 24 * HOUR, title: "Parcel labels", stands: "not-doing" },
        { number: 4, ago: 2 * HOUR, title: "Parcel weight", stands: "dropped" },
        { number: 5, ago: 50 * HOUR, title: "Parcel order" },
      ],
      ["not a line", JSON.stringify({ id: "x", at: new Date().toISOString(), title: "Parcel news", kind: "live" })],
    ),
    search = await open(log);
  search.type("hops");
  assert.match(search.rows()[0], /^Stop the menu jumping.*menu hops when I scroll/, "with the words that were found");
  assert.match(search.rows()[0], /\d+:\d\d[ap]m$/, "and when you asked");
  assert.equal(findAll(search.draw(), (one) => style(one, "spin")).length, 1, "the ring of one being worked on turns");
  search.type("parcel");
  assert.deepEqual(
    search.rows().map((row) => /^(?:Parcel order|Parcel labels|Shorter welcome mail)/.exec(row)?.[0]),
    ["Parcel order", "Parcel labels", "Shorter welcome mail"],
    "in a title before further on, from long ago too, and never one you let go",
  );
  assert.ok(!search.rows()[0].includes("…"), "its title says it already");
  search.enter();
  const { request } = await loadMod("../shared/pages.js");
  assert.deepEqual([request().page, request().request.number], ["home", 5]);
});

test("search only starts requests for the newest matching terminal in their project", async (t) => {
  const active = ["shop", "billing", "notes"],
    log = logWith(
      t,
      active.map((project, i) => ({
        number: i + 1,
        title: `Sort ${project}`,
        ago: (30 + i) * HOUR,
        stands: "next",
        by: "NAV",
        project,
      })),
    ),
    at = Date.now(),
    { search } = await open({
      ...log,
      terminals: [
        terminal("a", { name: "nav", created_ms: at - 32 * HOUR }),
        terminal("b", { name: "Nav", created_ms: at - 31 * HOUR }),
        terminal("c", { name: "nav", created_ms: at - HOUR }),
      ],
      shared: {
        "tc.projects": { active, of: { a: "shop", b: "billing", c: "shop" }, names: { nav: "shop" }, spaces: {} },
      },
    }),
    states = () => search.requests.items().map(({ ask }) => [ask.project, ask.stands]);
  assert.deepEqual(states(), [
    ["shop", "next"],
    ["billing", "working"],
    ["notes", "next"],
  ]);
  host.state.shared["tc.projects"].of.b = "notes";
  assert.deepEqual(states(), [
    ["shop", "next"],
    ["billing", "next"],
    ["notes", "working"],
  ]);
});

test("search never starts an HQ request on a namesake", async (t) => {
  const { search } = await open({
    ...logWith(t, [{ number: 1, title: "Sort orders", ago: HOUR, stands: "next", by: "HQ", project: "shop" }]),
    terminals: [terminal("t2", { name: "hq", created_ms: Date.now() })],
    shared: { "tc.projects": { active: ["shop"], of: { t2: "shop" }, names: { hq: "shop" }, spaces: {} } },
  });
  assert.equal(search.requests.items()[0].ask.stands, "next");
});

test("search leaves unscoped namesakes alone and notices a project correction", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_LOG_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "projects" });
  const log = logWith(t, [{ number: 1, title: "Sort orders", ago: HOUR, stands: "next", by: "nav" }]),
    folder = join(log.home, ".local/state/activity"),
    file = join(folder, readdirSync(folder)[0]),
    line = JSON.parse(readFileSync(file, "utf8")),
    state = {
      ...log,
      terminals: [terminal("t1", { name: "nav", created_ms: Date.now() })],
      shared: {
        "tc.projects": { active: ["shop", "billing"], of: { t1: "shop" }, names: { nav: "shop" }, spaces: {} },
        "tc.home.work": {
          at: Date.now(),
          agents: [],
          cloud: [{ id: "c1", name: "Nav", stands: "working", repo: { repo: "billing" } }],
        },
      },
    },
    status = async () => (await open(state)).search.requests.items()[0].ask.stands;
  assert.equal(await status(), "next");
  appendFileSync(
    file,
    `${JSON.stringify({ id: line.id, at: new Date().toISOString(), asked: line.asked, project: "shop" })}\n`,
  );
  assert.equal(await status(), "working");
});

test("with nothing typed the five newest requests are there, and with 500 a word finds them all", async (t) => {
  const search = await open(
    logWith(
      t,
      Array.from({ length: 500 }, (_, i) => ({
        number: i + 1,
        ago: (i + 1) * HOUR,
        title: `Refund ${i + 1}`,
        said: "please",
      })),
    ),
  );
  search.type(""); // What another test left there comes back.
  assert.deepEqual(
    search
      .rows()
      .filter((row) => row.startsWith("Refund"))
      .map((row) => Number(/^Refund (\d)/.exec(row)[1])),
    [1, 2, 3, 4, 5],
  );
  assert.ok(search.rows().includes("Show 495 more"));
  search.type("refund");
  assert.match(search.rows()[0], /^Refund 1/);
  assert.equal(search.rows().at(-1), "Show 492 more");
  const { said } = search.search;
  search.draw();
  assert.equal(search.search.said, said, "and it isn't looked for again as the pointer moves");
});

test("words you added to a request later find it at the next search", async (t) => {
  const log = logWith(t, [{ number: 1, ago: HOUR, title: "Stop the flicker" }]),
    folder = join(log.home, ".local/state/activity"),
    [file] = readdirSync(folder),
    first = await open(log);
  first.type("flicker");
  assert.match(first.rows().join(), /Stop the flicker/);
  const line = JSON.parse(readFileSync(join(folder, file), "utf8"));
  appendFileSync(
    join(folder, file),
    `${JSON.stringify({ id: line.id, at: new Date().toISOString(), asked: line.asked, said: "the zebra menu blinks" })}\n`,
  );
  const next = await open(log);
  next.type("zebra");
  assert.match(next.rows().join(), /Stop the flicker/);
});

test("an old day that couldn't be read is read again at the next search", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_LOG_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "a" });
  const log = logWith(
      t,
      Array.from({ length: 12 }, (_, i) => ({
        number: i + 1,
        ago: (i * 24 + 1) * HOUR,
        title: `Thing ${i + 1} wanted`,
      })),
    ),
    shut = readdirSync(join(log.home, ".local/state/activity")).sort()[2];
  let isShut = true;
  const its = {
      ...log,
      readTextFile: async (path) => {
        if (isShut && path.endsWith(shut)) throw new Error("busy");
        return log.readTextFile(path);
      },
    },
    first = await open(its);
  first.type("wanted");
  assert.equal(first.rows().at(-1), "Show 3 more");
  assert.match(text(first.draw()), /Some request history couldn't be read/);
  isShut = false;
  const next = await open(its);
  next.type("wanted");
  assert.equal(next.rows().at(-1), "Show 4 more");
  assert.doesNotMatch(text(next.draw()), /Some request history/);
});
