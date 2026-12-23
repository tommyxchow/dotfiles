// What the sidebar shares with the Home page (shared/home-data.js), out of the real parts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, focus_handle, nested } from "../../test/fake-host.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { cheer } = await loadMod("../shared/cheer.js");
const REPO = "/code/app/.git", claude = { name: "Claude Code", key: "claude", agent: true, icon: "claude.svg", tint: "#d97757" };
const hq = { address: "hq", name: "hq", state: "live", status: "working", program: claude, cwd: "/code/hq", labels: { "tc.agent": "hq" }, created_ms: 1 };
const worker = (name, more = {}) => ({ address: name, name, parent: "hq", state: "live", status: "idle", program: claude, cwd: `/code/${name}`, created_ms: 1, ...more });
const push = (sha, state) => ({ sha, branch: "main", main: true, title: `feat(app): add ${sha}`, state, url: `https://ci/${sha}`, pushed: Date.now(), at: Date.now() });

// One part of the sidebar with its timers in hand: `tick` is a second going by.
async function part(name, { files = {}, pushes = [], workers = [], ...state } = {}) {
  const every = [], tasks = [], all = [hq, ...workers];
  const found = { folders: Object.fromEntries(all.map((k) => [k.cwd, { checkout: k.cwd, repo: REPO, branch: k.name, ahead: 0, made: [[k.name, Date.now() / 1000]] }])), repos: { [REPO]: { pushes, prs: [] } } };
  host.reset({
    focused: { tab: "t9" }, panes: [{ pane: "p9", tab: "t9", mod: "tc-docs" }], shared: { "tc.docs.shows": { t9: "home" } }, props: { part: name }, sidebarWidth: 362, terminals: all, localStorage: { pipeline: JSON.stringify(found) },
    agents: [{ address: "hq", status: "working", pane: "p1", tab: "t1", space: "s1", space_name: "app", tab_name: "1", title: "", program: claude, seq: 1, pinned: false, focused: false }],
    spaces: [{ id: "s1", name: "app", tabs: [{ id: "t1", name: "1" }] }], exec: () => new Promise(() => {}),
    readTextFile: async (path) => Object.entries(files).find(([end]) => path.endsWith(end))?.[1] ?? null, ...state,
  });
  const cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every: (_ms, fn) => every.push(fn), after() {} }, notify() {}, stop_propagation() {}, sleep: () => new Promise(() => {}), spawn: (fn) => tasks.push(fn(cx)) };
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide();
  side.init(null, cx);
  let now = Date.now();
  const settle = () => new Promise((resolve) => setImmediate(resolve)), realNow = Date.now;
  const tick = () => { now += 1500; Date.now = () => now; try { for (const fn of every) fn(cx); } finally { Date.now = realNow; } };
  await settle(); await settle();
  return { side, cx, tick };
}

test("Home gets every agent but HQ with the state its own row shows, worst first, and the work no agent has", async () => {
  const { side, cx, tick } = await part("agents", { workers: [worker("nav"), worker("menu", { status: "working" }), worker("docs", { status: "blocked" })], pushes: [push("nav", "failed"), push("gone", "failed", { branch: "gone" }), push("going", "running", { branch: "going" })] });
  tick();
  const { agents, loose } = host.state.shared[WORK];
  assert.deepEqual(agents.map(({ address, state }) => [address, state]), [["docs", "blocked"], ["nav", "wrong"], ["menu", "working"]]);
  assert.equal(agents[1].wrong, true);
  assert.deepEqual([agents[1].steps.at(-1).at, agents[1].steps.at(-1).ci.says], ["done", "CI failed"]);
  assert.deepEqual(agents[1].app, { icon: "claude.svg", tint: true });
  assert.deepEqual(loose.map(({ state, says, url }) => [state, says, url]), [["wrong", "CI failed", "https://ci/gone"]], "and not one that only runs");
  for (const { address } of agents) assert.ok(find(side.render(cx), `mark-${address}`), `${address} has a row in the sidebar too`);
});

test("an agent comes with what its card needs: its folder, plan, how full it is, its work, and a CI run only while there's something to see in it", async () => {
  const at = Date.now(), plan = "/fake/home/docs/nav/plan.md", { tick } = await part("agents", { shared: { "tc.docs.shows": { t9: "home" }, "tc.docs.plans": [{ address: "nav", path: plan, title: "A calmer nav" }] }, workers: [worker("nav", { labels: { ctx: "45% 180K/400K", model: "Opus" }, created_ms: at }), worker("menu"), worker("docs")], pushes: [push("nav", "failed"), push("menu", "passed"), push("docs", "running")] });
  tick();
  const { agents } = host.state.shared[WORK], by = Object.fromEntries(agents.map((one) => [one.name, one]));
  assert.deepEqual([by.nav.folder, by.nav.born, by.nav.run, by.docs.run, by.menu.run], ["/code/nav", at, "https://ci/nav", "https://ci/docs", null]);
  assert.deepEqual([by.nav.going, by.docs.going, by.menu.going], [false, true, false]);
  assert.deepEqual([by.nav.plan, by.nav.task, by.menu.plan], [plan, "A calmer nav", null]);
  assert.deepEqual(by.nav.context, { percent: 45, high: false, says: "Context 45% full" });
  assert.deepEqual([by.nav.work[0].hue, by.nav.work[0].url, by.menu.context], ["wrong", "https://ci/nav", null]);
  assert.deepEqual(JSON.parse(JSON.stringify(agents)), agents, "plain data, since it goes from one mod to another");
});

test("nothing is shared again while it's the same, or before Herdr knows every agent", async () => {
  const machines = [{ name: null, layout: "loading" }], { tick } = await part("agents", { workers: [worker("nav")], machines });
  tick();
  assert.equal(host.state.shared[WORK], undefined);
  machines[0].layout = "ready";
  tick();
  const first = host.state.shared[WORK];
  assert.equal(first.agents.length, 1);
  tick();
  assert.equal(host.state.shared[WORK], first);
  for (let i = 0; i < 45; i++) tick();
  assert.ok(host.state.shared[WORK].at > first.at + 55_000, "said again each minute, so Home can tell it from one that stopped");
  assert.deepEqual({ ...host.state.shared[WORK], at: 0 }, { ...first, at: 0 });
});

test("the friendly line keeps quiet once a worker of HQ's went wrong, with no tab of its own and no Home on screen", async () => {
  const says = async (state) => { const { tick } = await part("agents", { workers: [worker("nav")], pushes: [push("nav", state)] }); host.state.focused = { tab: "t1" }; tick(); return cheer(() => ({ commits: 41 }), { random: () => 0.99 }); };
  assert.ok(await says("passed")); assert.equal(await says("failed"), "");
});

test("nothing is shared while neither Home nor Agents is on screen", async () => {
  const { tick } = await part("agents", { workers: [worker("nav")] });
  host.state.focused = { tab: "t1" };
  tick();
  assert.equal(host.state.shared[WORK], undefined);
  host.state.focused = { tab: "t9" }; host.state.shared["tc.docs.shows"] = { t9: "docs" };
  tick();
  assert.equal(host.state.shared[WORK], undefined, "another of its pages is there");
  host.state.shared["tc.docs.shows"] = { t9: "agents" };
  tick();
  assert.equal(host.state.shared[WORK].agents.length, 1);
});

test("a finished turn is only shipped once its work is pushed", async () => {
  const { side, cx, tick } = await part("agents", {
    workers: ["nav", "menu"].map((name) => worker(name, { parent: null, status: "done" })), pushes: [push("menu", "passed")],
    agents: ["nav", "menu"].map((name, i) => ({ address: name, status: "done", pane: name, tab: "t1", space: "s1", space_name: "app", tab_name: "1", title: "", program: claude, seq: i, pinned: false, focused: false })),
  });
  side.render(cx);
  tick();
  assert.deepEqual(host.state.shared[WORK].agents.map(({ address, state }) => [address, state]).sort(), [["menu", "shipped"], ["nav", "done"]]);
});

test("Home gets what Inbox lists: the stopped agent, HQ's question with its doc, and a doc that asks", async () => {
  const at = Date.now(), board = "## Needs you\n- 10. nav: menu look (a, pick: sections / b: list). In ~/docs/nav/plan.md.\n";
  const { tick } = await part("inbox", { workers: [worker("docs", { status: "blocked" })], files: { "board.md": board, "nav/plan.md": "# Nav plan" }, shared: { "tc.docs.shows": { t9: "home" }, "tc.docs.needs": [{ path: "/fake/home/docs/nav/plan.md", title: "Nav plan", ask: "pick a menu", at }, { path: "/fake/home/docs/cards/plan.md", title: "Cards", ask: "pick `a` width", at }] } });
  tick();
  const { open, items, quiet } = host.state.shared[NEEDS];
  assert.deepEqual(items.map(({ kind, title, path = null, question = null }) => [kind, title, path, question]), [
    ["agent", "docs needs you", null, null],
    ["question", "Menu look", "/fake/home/docs/nav/plan.md", "10"],
    ["doc", "pick a width", "/fake/home/docs/cards/plan.md", null],
  ]);
  assert.deepEqual([open, quiet, items[1].doc, items[1].letter, items[1].pick], [3, null, "Nav plan", "a", "sections"]);
  assert.deepEqual([items[0].app?.icon, items[0].runs], [claude.icon, true], "with its harness, for the icon beside its name");
});

test("Home is told what was dealt with: a question that's answered, and an agent that goes on", async () => {
  const board = "## Needs you\n- 10. nav: menu look (a, pick: sections / b: list).\n", at = Date.now();
  const { side, tick } = await part("inbox", { workers: [worker("docs", { status: "working" })], files: { "board.md": board }, shared: { "tc.docs.shows": { t9: "home" } } });
  tick();
  assert.deepEqual(host.state.shared[NEEDS].went, host.state.terminals.map(({ address }) => `agent ${address}`));
  const [ask] = side.inbox.answers().waiting, [item] = host.state.shared[NEEDS].items;
  side.inbox.answering.keep(ask, { pick: "a", sent: at }); tick();
  assert.deepEqual([host.state.shared[NEEDS].items, host.state.shared[NEEDS].went.at(-1)], [[], item.id]);
});

test("with nothing open Home gets Inbox's own words, which don't call an HQ it can't read clear", async () => {
  const clear = await part("inbox", { files: { "board.md": "## Needs you\n\n## Workers\n" } });
  clear.tick();
  const { at: _at, went: _went, ...says } = host.state.shared[NEEDS];
  assert.deepEqual(says, { open: 0, older: 0, quiet: { kind: "clear", says: "Nothing needs you" }, items: [] });
  const none = await part("inbox");
  none.tick();
  assert.equal(host.state.shared[NEEDS].quiet.kind, "unknown");
});

test("a question's picture is under it in the Inbox, opens big beside the sidebar with the question open, and goes once that's answered", async () => {
  const path = "/fake/home/docs/nav/plan.md", key = "~/docs/nav/plan.md", options = [{ letter: "a", label: "Sections", recommended: true, why: "" }, { letter: "b", label: "List", why: "" }];
  const asks = [{ key, path, title: "Nav", at: 1, asked: Date.now(), needs: true, whole: true, to: { address: "hq", name: "hq" }, questions: [{ key: "q10", id: "10", title: "Which menu?", options, picture: { file: "/fake/home/docs/nav/two.png", index: 3, at: 1 } }] }];
  const { side, cx, tick } = await part("inbox", { files: { "board.md": "## Needs you\n- 10. nav: which menu? (a, pick: sections / b: list). In ~/docs/nav/plan.md.\n", "nav/plan.md": "# Nav" }, focused: { tab: "t9", pane: "p9" }, shared: { "tc.docs.shows": { t9: "home" }, "tc.docs.questions": asks } });
  const { inbox } = side, starts = (id) => findAll(side.render(cx), (n) => n.elementId?.startsWith(id))[0] ?? null;
  inbox.pictures.known.set("/fake/home/docs/nav/two.png", { at: 1, path: "ask-images/two.png", size: { width: 2000, height: 900 } });
  const row = () => starts("ask-picture-"), press = (el) => el.handlers.on_click({}, cx);
  const { sayUnsent, takesKeys, bigPicture, goesOnAs } = await loadMod("../shared/ask-picture.js");
  assert.equal(row(), null, "not while it's closed");
  press(starts("question-row-")); assert.ok(row());
  press(row()); const opened = inbox.answering.opened;
  const [, spec] = host.ran.find(([name]) => name === "openOverlay");
  assert.deepEqual([spec.props.doc, spec.props.index, host.state.closed], [{ key }, 3, undefined]);
  tick(); assert.equal(host.state.closed, undefined, "it stays while the question is open");
  host.state.shared["tc.docs.questions"] = []; inbox.answering.opened = "gone"; inbox.beside.id = "gone"; goesOnAs("gone"); tick(); assert.ok(host.state.closed, "and goes with one that's no longer asked");
  host.state.shared["tc.docs.questions"] = asks; host.state.closed = undefined; inbox.answering.opened = null; press(starts("question-row-")); press(row());
  sayUnsent(true); inbox.answering.opened = null; tick(); assert.equal(host.state.closed, undefined, "nor while a comment on it waits to be sent"); assert.equal(takesKeys(), true, "which it has the keyboard for");
  sayUnsent(false); tick(); assert.deepEqual([bigPicture(), host.ran.at(-1)], [null, ["pane.focus", { pane: "p9" }]]);
  // In the folded sidebar's card, which has the keyboard again only where you still are.
  let focuses = 0; inbox.card.handle = { focus: () => { focuses++; }, is_focused: () => false };
  const again = () => { inbox.answering.opened = opened; inbox.card.open = true; inbox.beside = { id: null, tab: "t9", file: "" }; };
  again(); tick(); assert.deepEqual([focuses, inbox.card.open], [1, true]);
  again(); host.state.focused = { tab: "t2", pane: "p2" }; tick(); assert.deepEqual([focuses, inbox.card.open], [1, false]);
});
