import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { find, findAll, focus_handle, host, kids, loadMod, text } from "../../test/fake-host.mjs";

const arg = (name, required = false) => ({ name, required });
const COMMANDS = [
  { name: "tab.new", args: [arg("name"), arg("mod")] }, { name: "tab.close", args: [arg("id")] }, { name: "tab.rename", args: [arg("id"), arg("name")] },
  { name: "pane.split", args: [arg("direction", true)] }, { name: "layout.switch", args: [arg("name")] }, { name: "layout.clone", args: [arg("name", true)] }, { name: "mod.clone", args: [arg("name", true)] },
  { name: "mod.open", args: [arg("name", true)] }, { name: "app.theme", args: [arg("name", true)] }, { name: "app.palette", args: [] }, { name: "window.close", args: [] },
  { name: "terminal.kill", args: [arg("terminal", true)] }, { name: "terminal.dance", args: [], about: "Something new." },
];
const claude = { name: "Claude Code", agent: true, icon: "claude.svg" }, shell = { name: "pwsh", shell: true, icon: "shell.svg" };
const terminal = (address, over) => ({ address, state: "live", status: "idle", program: claude, cwd: "/code/shop", labels: {}, ...over });
const DOCS = [["nav/plan.md", "Stop the nav flicker"], ["nav/report.md", "Report: nav"], ["bills/plan.md", "Which invoices fail"]].map(([path, title], i) => ({ path: `/fake/home/docs/${path}`, title, at: Date.now() - i * 1000 }));
const STATE = {
  commands: COMMANDS, layouts: ["main", "tc"], keys: [{ section: "global", keys: "ctrl-shift-t", action: "tab.new" }, { section: "terminal", keys: "ctrl-w", action: "tab.close" }],
  shared: { "tc.docs.list": DOCS }, props: { overlay: "mod-tc-search" },
  terminals: [terminal("k1", { name: "bills" }), terminal("k2", { name: "nav-flicker", status: "blocked", report: { msg: "Push it to main?" } }), terminal("k3", { program: shell, name: "logs" })],
  agents: [{ address: "k1", space: "s1" }, { address: "k2", space: "s1" }],
  spaces: [{ id: "s1", name: "shop", tabs: [{ id: "t1" }, { id: "t2" }] }],
  panes: [{ pane: "p1", tab: "t1", terminal: "k1", program: claude }, { pane: "p3", tab: "t2", terminal: "k3", program: shell, name: "logs" }],
};

async function open(state = {}) {
  host.reset({ ...STATE, ...state });
  const { default: Search } = await loadMod("tc-search/main.js"), search = new Search(), work = [];
  const cx = { focus_handle, notify() {}, stop_propagation() {}, spawn: (fn) => work.push(fn(cx)), timer: { after() {} } };
  search.init(null, cx);
  await Promise.all(work);
  const draw = () => search.render(cx);
  const isRow = (n) => /^search-(?:page|agent|doc|space|tab|pane|more|[\w-]+\.\w+):/.test(n.elementId ?? "") && !/-(lit|lift|tip)$/.test(n.elementId);
  // Read in a window so tall that every row is near enough to be drawn.
  const rows = () => { const { tall } = search; search.tall = 1e5; const found = findAll(draw(), isRow); search.tall = tall; return found; };
  return {
    search, draw, rows: () => rows().map(text), ran: () => host.ran,
    type: (words) => { search.input.set_value(words); search.input.listeners.change({}, cx); },
    keys: (...keys) => { for (const key of keys) { find(draw(), "search").handlers.on_key_down({ key }, cx); } },
    picked: () => search.picked()?.title, enter: () => { draw(); search.input.listeners.submit({}, cx); },
    click: (at) => rows()[at].handlers.on_click({}, cx),
  };
}

test("with nothing typed it shows the pages, the agents that need you first, the docs and every command with its keys", async () => {
  const search = await open(), rows = search.rows();
  assert.deepEqual(rows.slice(0, 4), ["Home", "Agents", "Docs", "Activity"]);
  assert.match(rows[4], /^nav-flickerPush it to main\?Needs you/);
  assert.match(rows[5], /^bills/);
  assert.match(rows[6], /^Stop the nav flicker/);
  assert.ok(rows.includes("New tabCtrl ⇧ T"));
  assert.ok(rows.includes("Close tab"), "a key that works only in a terminal isn't the command's");
});

test("it lists what Herdr's own list does: a layout each, new commands, and none that needs a target", async () => {
  const rows = (await open()).rows();
  for (const title of ["Layout: Herdr", "Layout: Tc", "Dance terminal", "Herdr's own command list", "Close window"]) assert.ok(rows.includes(title), title);
  assert.ok(!rows.some((row) => /^Kill/.test(row)));
  const mac = (await open({ window: { platform: "macos" } })).rows();
  assert.ok(!mac.includes("Close window"), "macOS has it in the menu bar");
});

test("only the themes of the window's own lightness are offered", async () => {
  const themes = [{ name: "ink", light: false }, { name: "paper", light: true }], of = (rows) => rows.filter((row) => row.startsWith("Theme:"));
  assert.deepEqual(of((await open({ themes, settings: { dark: true } })).rows()), ["Theme: ink"]);
  assert.deepEqual(of((await open({ themes, settings: { dark: false } })).rows()), ["Theme: paper"]);
});

test("a mod's own commands are listed, once each, and not the ones that can't run", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "tc-search-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (mod, palette) => { mkdirSync(join(root, "mods", mod), { recursive: true }); writeFileSync(join(root, "mods", mod, "mod.json"), typeof palette === "string" ? palette : JSON.stringify({ palette })); };
  put("notes", [{ title: "Take a note", command: "notes.take" }, { title: "Split again", command: "pane.split", args: { direction: "right" } }, { title: "No side", command: "pane.split" }, { title: "Gone", command: "mod.open", args: { name: "nowhere" } }, { command: "notes.untitled" }, null]);
  put("broken", "{");
  put("tc-docs", [{ title: "Home", command: "tab.new", args: { mod: "tc-docs", name: "Home" } }]);
  const search = await open({ appHome: root }), rows = search.rows();
  assert.ok(rows.includes("Take a note"));
  for (const title of ["Split again", "No side", "Gone"]) assert.ok(!rows.includes(title), title);
  assert.equal(rows.filter((row) => row === "Home").length, 1);
  search.type("take a note"); search.enter();
  assert.deepEqual(search.ran(), [["notes.take", {}]]);
});

test("Enter opens the best match: a page, an agent with a pane or without one, a doc, a tab, a space", async () => {
  const goes = async (words) => { const search = await open(); search.type(words); search.enter(); assert.equal(host.state.closed, "mod-tc-search"); return search.ran(); };
  assert.equal((await goes("home"))[0][0], "tab.new");
  assert.deepEqual(await goes("bills"), [["pane.focus", { pane: "p1" }]]);
  assert.deepEqual(await goes("nav-flicker"), [["terminal.peek", { terminal: "k2" }]]);
  assert.ok(JSON.stringify([await goes("which invoices"), host.state.shared]).includes("bills/plan.md"));
  assert.deepEqual(await goes("logs"), [["tab.select", { id: "t2" }]]);
  assert.deepEqual(await goes("shop"), [["space.select", { id: "s1" }]]);
  assert.deepEqual(await goes("new tab"), [["tab.new", {}]]);
});

test("a command that needs a name asks for it", async () => {
  const search = await open();
  search.type("duplicate mod"); search.enter();
  assert.equal(search.ran()[0][0], "openOverlay");
  const other = await open({ shared: { layout: "tc" } });
  other.type("duplicate layout"); other.enter();
  assert.deepEqual(other.ran(), [["layout.clone", { name: "tc" }]]);
});

test("the arrows and the page keys move the pick and stop at the ends, and Esc closes", async () => {
  const search = await open();
  search.draw();
  assert.equal(search.picked(), "Home");
  search.keys("up"); assert.equal(search.picked(), "Home");
  search.keys("down", "down"); assert.equal(search.picked(), "Docs");
  search.keys("pagedown"); assert.equal(search.search.rows.indexOf(search.search.picked()), 12);
  search.keys("pageup", "pageup"); assert.equal(search.picked(), "Home");
  for (let i = 0; i < 20; i++) search.keys("pagedown");
  assert.equal(search.search.picked(), search.search.rows.at(-1));
  search.keys("escape"); assert.equal(host.state.closed, "mod-tc-search");
});

test("the pick stays on its row when an agent starts above it, and goes back to the top on a new letter", async () => {
  const search = await open();
  search.draw();
  for (let i = 0; i < 6; i++) search.keys("down");
  assert.equal(search.picked(), "Stop the nav flicker");
  host.state.terminals = [...host.state.terminals, terminal("k9", { name: "new-one", status: "working" })];
  search.draw(); assert.equal(search.picked(), "Stop the nav flicker");
  search.type("na"); search.draw(); assert.equal(search.search.picked(), search.search.rows[0]);
});

test("what was picked comes back first the next time, and nothing is lost when it's gone", async () => {
  const search = await open();
  search.type("which invoices"); search.enter();
  const again = await open({ localStorage: { recent: JSON.stringify(["agent:gone", ...JSON.parse(localStorage.getItem("recent"))]) } });
  assert.match(again.rows()[0], /^Which invoices fail/);
  assert.equal(again.rows().filter((row) => row.startsWith("Which invoices fail")).length, 1);
});

test("nothing found says so with a way back, and Enter does nothing", async () => {
  const search = await open();
  search.type("zqx");
  assert.match(text(search.draw()), /Nothing matches “zqx”/);
  search.enter(); assert.deepEqual([search.ran(), host.state.closed], [[], undefined]);
  find(search.draw(), "search-clear").handlers.on_click({}, { stop_propagation() {}, notify() {}, timer: { after() {} } });
  assert.equal(search.rows()[0], "Home");
});

test("a command that fails says which, since the search has closed by then", async (t) => {
  const search = await open(), said = [];
  host.state.notify = (note) => said.push(note.title); host.refuse = () => true;
  t.after(() => { host.refuse = undefined; });
  search.type("new tab"); search.enter();
  assert.deepEqual(said, ["Couldn't run New tab"]);
});

test("a press beside it closes it, and one on it doesn't", async () => {
  const search = await open();
  let stopped = 0;
  find(search.draw(), "search").handlers["on_mouse_down left"]({}, { stop_propagation: () => stopped++ });
  assert.deepEqual([stopped, host.state.closed], [1, undefined]);
  find(search.draw(), "search-window").handlers["on_mouse_down left"]({}, {});
  assert.equal(host.state.closed, "mod-tc-search");
});

test("scrolling away from the pick takes it along, so Enter never runs a row that's out of sight", async () => {
  const search = await open();
  search.draw();
  Object.assign(search.search.scroll, { y: 200, viewport: 200 });
  search.search.scrolled({ notify() {} });
  const { rows, tops } = search.search, at = rows.indexOf(search.search.picked());
  assert.ok(tops[at] >= 200 && tops[at - 1] < 200, `${tops[at]}`);
  search.search.scroll.y = 0;
  search.search.scrolled({ notify() {} });
  const back = search.search.rows.indexOf(search.search.picked());
  assert.ok(tops[back] + 28 <= 200 && tops[back + 1] + 28 > 200, `${tops[back]}`);
});

test("a drag of the scroll bar draws the rows it lands on and takes the pick along, and a pointer over a still list draws nothing", async () => {
  const search = await open(), list = search.search; let drawn = 0; const cx = { notify() { drawn++; } };
  search.draw(); Object.assign(list.scroll, { viewport: 200 });
  const move = () => find(search.draw(), "search-window").handlers.on_window_mouse_move({}, cx);
  move(); assert.equal(drawn, 0);
  const window = find(search.draw(), "search-window");
  list.scroll.y = 200; window.handlers.on_window_mouse_move({}, cx);
  const at = list.rows.indexOf(list.picked());
  assert.ok(drawn === 1 && list.tops[at] >= 200 && list.tops[at] < 400, `${drawn} ${list.tops[at]}`);
  // Its last step lands only after the button is let go.
  const after = []; cx.timer = { after: (_ms, fn) => after.push(fn) };
  find(search.draw(), "search-window").handlers["on_window_mouse_up left"]({}, cx); list.scroll.y = 600;
  search.draw(); // Herdr can draw it before the look, as when an agent changes state.
  after.forEach((fn) => fn(cx));
  assert.ok(list.tops[list.rows.indexOf(list.picked())] >= 600);
});

test("Enter right after a letter runs what that letter finds, not what was drawn before it", async () => {
  const search = await open({ localStorage: { recent: JSON.stringify(["app.palette:{}"]) } });
  search.draw(); assert.equal(search.picked(), "Herdr's own command list");
  search.type("new tab"); search.search.input.listeners.submit({}, {});
  assert.deepEqual(search.ran(), [["tab.new", {}]]);
});

test("what's lit stays lit when something better comes in above it", async () => {
  const search = await open();
  search.type("nav-"); search.draw(); assert.equal(search.picked(), "nav-flicker");
  host.state.terminals = [terminal("k8", { name: "nav-", status: "blocked" }), ...host.state.terminals];
  search.draw(); assert.equal(search.search.rows[0].title, "nav-");
  assert.equal(search.picked(), "nav-flicker");
  assert.equal(search.search.scroll.scrolledTo.at(-1), 1);
});

test("when what's lit goes away, the one in its place is lit, not the first of the list", async () => {
  const search = await open();
  search.draw(); search.keys("down", "down", "down", "down", "down"); search.draw();
  assert.equal(search.picked(), "bills");
  host.state.terminals = host.state.terminals.filter((k) => k.address !== "k1");
  search.draw(); assert.equal(search.picked(), "Stop the nav flicker");
});

test("an agent's state ends its row, where a doc's date and a command's keys do", async () => {
  const search = await open(), last = (id) => text(kids(find(search.draw(), `search-${id}`)).at(-1));
  assert.deepEqual([last("agent:k2"), last("agent:k1")], ["Needs you", "Idle"]);
});

test("finished helpers with no pane don't push a working agent out", async () => {
  const helpers = Array.from({ length: 7 }, (_, i) => terminal(`h${i}`, { name: `helper-${i}`, status: "done" }));
  const search = await open({ terminals: [...helpers, terminal("k1", { name: "bills", status: "working" })], agents: [{ address: "k1", space: "s1", status: "working" }] });
  assert.match(search.rows()[4], /^bills.*Working/);
  assert.match(search.rows()[5], /^helper-0Idle/);
});

test("an agent is found by the name you gave its tab, and so is a pane beside it", async () => {
  const beside = { pane: "p4", tab: "t1", terminal: "k3", program: shell, name: "server" };
  const search = await open({ spaces: [{ id: "s1", name: "shop", tabs: [{ id: "t1", name: "Release", named: true }, { id: "t2" }] }], panes: [...STATE.panes, beside] });
  search.type("release");
  assert.deepEqual(search.rows().map((row) => row.replace(/(shop|Release).*/, "")), ["bills", "server"]);
});

test("clearing the search starts its list at the top again", async () => {
  const search = await open();
  search.type("n"); search.draw(); search.search.scroll.scrolledTo.length = 0;
  search.search.clear({ notify() {}, timer: { after() {} } });
  assert.deepEqual([search.search.scroll.scrolledTo, search.rows()[0]], [[0], "Home"]);
});

test("a command that ends something isn't first in the list next time", async () => {
  const search = await open();
  search.type("close tab"); search.enter();
  assert.deepEqual([search.ran()[0][0], localStorage.getItem("recent")], ["tab.close", undefined]);
});

test("Close tab closes the one on screen, and asks before it ends an agent at work", async () => {
  const spaces = [{ id: "s1", name: "shop", active: true, tabs: [{ id: "t1", active: true }, { id: "t2" }] }], close = async (status) => {
    const search = await open({ spaces, agents: [{ address: "k1", space: "s1", status }] });
    search.type("close tab"); search.enter();
    return search.ran()[0];
  };
  assert.deepEqual(await close("idle"), ["tab.close", { id: "t1" }]);
  const [name, { props }] = await close("working");
  assert.deepEqual([name, props.close, props.id], ["openOverlay", "tab", "t1"]);
});

test("in a tall window the list is half of it, from the first draw of the next time", async () => {
  const most = (search) => findAll(search.draw(), (n) => n.elementId === "search-rows")[0].calls.find(([name]) => name === "max_h")[1][0];
  const search = await open({ settings: { zoom: 2 } }), short = most(search);
  search.draw().handlers.on_size_change({ height: 4000 }, { notify() {}, timer: { after() {} } });
  assert.deepEqual([most(search), short < 1000], [1000, true]);
  assert.equal(most(await open({ localStorage: { tall: localStorage.getItem("tall") } })), 1000);
});

test("the word commands in a group's name doesn't find what's in the group", async () => {
  const search = await open();
  search.type("commands");
  assert.deepEqual(search.rows().filter((row) => /^(New tab|Close tab)/.test(row)), []);
  search.type("tab");
  assert.equal(search.rows().some((row) => row.startsWith("New tab")), true);
});

test("pointing at a row picks it, so one row is lit and it's the one Enter runs", async () => {
  const search = await open(), at = (id) => find(search.draw(), id), lit = () => findAll(search.draw(), (n) => /^search-.*:/.test(n.elementId ?? "") && n.calls.some(([name]) => name === "bg")).map(text);
  assert.deepEqual(lit(), ["Home"]);
  at("search-doc:/fake/home/docs/nav/report.md").handlers.on_mouse_move({}, { notify() {} });
  assert.equal(search.picked(), "Report: nav");
  assert.equal(lit().length, 1);
  search.keys("up"); assert.equal(search.picked(), "Stop the nav flicker", "the arrows go on from there");
  search.enter(); assert.ok(JSON.stringify([search.ran(), host.state.shared]).includes("nav/plan.md"));

  const again = await open(), old = find(again.draw(), "search-doc:/fake/home/docs/nav/report.md").handlers;
  again.type("nav"); old.on_mouse_move({}, { notify() {} });
  assert.notEqual(again.picked(), "Report: nav", "a pointer that moves before what was typed is drawn picks nothing");
  again.type("tab"); const now = again.picked(); old.on_mouse_move({}, { notify() {} });
  assert.equal(again.picked(), now, "nor does a row that's gone, once the arrows have listed the new ones");
});

test("a group with more than it shows ends in a row that shows them all, by a click or by Enter", async () => {
  const docs = Array.from({ length: 12 }, (_, i) => ({ path: `/fake/home/docs/d${i}/plan.md`, title: `Doc number ${i}`, at: Date.now() - i * 1000 }));
  const search = await open({ shared: { "tc.docs.list": docs } }), count = () => search.rows().filter((row) => row.startsWith("Doc number")).length, more = () => search.rows().findIndex((row) => row.startsWith("Show "));
  assert.deepEqual([count(), search.rows()[more()]], [5, "Show 7 more"]);
  search.click(more());
  assert.deepEqual([count(), more(), host.state.closed, search.ran()], [12, -1, undefined, []]);
  assert.equal(search.picked(), "Doc number 5", "the first of the ones that came in");

  search.type("number"); assert.deepEqual([count(), search.rows()[more()]], [8, "Show 4 more"], "and another search starts short again");
  search.draw(); for (let i = 0; i < 8; i++) search.keys("down");
  assert.equal(search.picked(), "Show 4 more");
  search.enter(); assert.deepEqual([count(), host.state.closed], [12, undefined]);
  assert.equal(localStorage.getItem("recent"), undefined, "it isn't something you picked");
});

test("each command we name has an icon that's there", async () => {
  const named = readFileSync(new URL("commands.js", import.meta.url), "utf8").matchAll(/^  (?:\.\.\.SIDES\.map\(\(side\) => )?\["([\w.]+)"/gm);
  await open({ commands: [...new Set([...named].map(([, name]) => name))].map((name) => ({ name, args: [] })) });
  const { commandList } = await loadMod("tc-search/commands.js"), icons = commandList().map(({ icon }) => icon).filter((icon) => !icon.startsWith("mods/workspace-chrome/")); // Those are Herdr's.
  assert.ok(icons.length > 30);
  for (const icon of icons) assert.ok(existsSync(new URL(icon.replace("mods/", "../"), import.meta.url)), icon);
});

test("a long group shown whole draws only the rows near the view and the pick, and keeps the place of the rest", async () => {
  const docs = Array.from({ length: 200 }, (_, i) => ({ path: `/fake/home/docs/d${i}/plan.md`, title: `Doc number ${i}`, at: Date.now() - i * 1000 }));
  const search = await open({ shared: { "tc.docs.list": docs } });
  search.type("number"); search.click(search.rows().findIndex((row) => row.startsWith("Show ")));
  const { search: view } = search; view.tall = 1080;
  const drawn = () => findAll(search.draw(), (n) => /^search-doc:/.test(n.elementId ?? "")).length;
  assert.ok(drawn() < 80, `${drawn()} drawn`); assert.equal(view.tops.length, 200); assert.equal(view.tops[199] - view.tops[0], 199 * 28);
  const last = () => Boolean(find(search.draw(), "search-doc:/fake/home/docs/d199/plan.md"));
  assert.equal(last(), false);
  Object.assign(view.scroll, { y: 199 * 28 - 200, viewport: 400 });
  assert.equal(last(), true, "scrolled to, it's drawn");
});

test("what's typed goes on after a reload, on the list it had found", async () => {
  const search = await open(); search.search.input.listeners.focus({}, null);
  search.type("nav"); const found = search.rows();

  const again = await open();
  assert.equal(again.search.input.value(), "nav");
  assert.deepEqual(again.rows(), found);
});
