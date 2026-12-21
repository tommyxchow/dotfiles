// The Home page and its sidebar row, drawn whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, find, findAll, kids, loadMod, style, text, theme } from "../../test/fake-host.mjs";
import { mondayOf } from "./usage.js";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { stepsOf } = await loadMod("../shared/steps.js");
const { stateColor } = await loadMod("../shared/work-states.js");
const { dayOf } = await loadMod("../shared/activity.js");
const { firstMonday } = await loadMod("tc-home/grid.js");
const claude = { icon: "claude.svg", tint: false };
const agent = (name, state, more = {}) => ({ address: name, name, app: claude, state, since: null, says: null, task: null, steps: stepsOf({ now: "build", done: ["plan"] }), wrong: state === "wrong", ...more });
const work = (agents = [], loose = []) => ({ agents, loose });
const CLEAR = { open: 0, older: 0, quiet: { kind: "clear", says: "Nothing needs you" }, items: [] };
const asks = (items, more = {}) => ({ open: items.length, older: 0, quiet: null, items, ...more });
const doc = (n) => ({ id: `doc ${n}`, kind: "doc", title: `Pick ${n}`, doc: `Doc ${n}`, at: Date.now(), path: `/docs/${n}.md` });
const TERMINAL = { pane: "p1", tab: "t1", terminal: "k1" };
const space = (...tabs) => [{ id: "s1", active: true, folder: "/code", tabs: tabs.map((id) => ({ id })) }];

// A copy of the mod: the row with `part`, or a page `width` wide.
async function mod({ part, width = 1490, height = 1000, entries = [], execs = {}, ...state } = {}) {
  const every = [], asked = [], opened = [], tasks = [];
  host.reset({
    props: part ? { part } : {}, focused: { tab: "t1", pane: "p1" }, panes: [TERMINAL], spaces: space("t1"),
    exec: async (_node, args) => { const name = args[0].split("/").at(-1); asked.push([name, ...args.slice(1)]); return { code: execs[name] ? 0 : 1, stdout: JSON.stringify(execs[name] ?? null), stderr: "no" }; }, ...state,
  });
  const cx = { timer: { every: (_ms, fn) => every.push(fn), after() {} }, notify() {}, stop_propagation() {}, open_url: (url) => opened.push(url), focus_handle: () => ({}), sleep: () => new Promise(() => {}), spawn: (fn) => { tasks.push(fn(cx)); } };
  const { default: Home } = await loadMod("tc-home/main.js"), it = new Home();
  it.init(null, cx);
  it.width = part ? 300 : width; it.height = height;
  if (it.data) Object.defineProperty(it.data.log, "entries", { get: () => entries, set() {} });
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve)); };
  return { it, cx, asked, opened, settle, tick: () => every.forEach((fn) => fn(cx)), draw: () => it.render(cx), at: (id) => find(it.render(cx), id), click: (id) => find(it.render(cx), id).handlers.on_click({}, cx) };
}
const shared = (needs, its, more = {}) => ({ shared: { [NEEDS]: { at: Date.now(), ...needs }, [WORK]: { at: Date.now(), ...its }, ...more } });
const said = () => host.ran.map(([command, args]) => [command, args].filter(Boolean));

test("the row opens Home in a tab first, and goes back to the one this space has instead of opening another", async () => {
  const { click } = await mod({ part: "row" });
  click("home-row");
  assert.deepEqual(said(), [["tab.new", { mod: "tc-home", name: "Home" }]]);

  host.ran = []; host.state.panes = [TERMINAL, { pane: "p2", tab: "t2", mod: "tc-home" }]; host.state.spaces = space("t1", "t2");
  click("home-row");
  assert.deepEqual(said(), [["tab.select", { id: "t2" }]]);
});

test("put beside the terminal it takes a pane there, leaves the keyboard, opens there from then on, and a click puts it away", async () => {
  const { it, cx, click } = await mod({ part: "row" });
  it.over = true;
  click("home-beside");
  assert.deepEqual(said(), [["pane.split", { direction: "right", mod: "tc-home", pane: "p1" }], ["pane.focus", { pane: "p1" }]]);

  host.ran = []; host.state.panes = [TERMINAL, { pane: "p2", tab: "t1", mod: "tc-home" }];
  click("home-row");
  assert.deepEqual(said(), [["pane.close", { pane: "p2" }]]);

  host.ran = []; host.state.panes = [TERMINAL];
  click("home-row");
  assert.equal(host.ran[0][0], "pane.split");
  assert.ok(cx);
});

test("moved from a half to below or to its own tab, the old one closes", async () => {
  const { it, click } = await mod({ part: "row", panes: [TERMINAL, { pane: "p2", tab: "t1", mod: "tc-home" }], shared: { "tc.home.place": "beside" } });
  it.over = true;
  click("home-below");
  assert.deepEqual(said().map(([command, args]) => [command, args.direction ?? args.pane]), [["pane.split", "down"], ["pane.focus", "p1"], ["pane.close", "p2"]]);
  host.ran = [];
  click("home-tab");
  assert.deepEqual(said().map(([command]) => command), ["tab.new", "pane.close"]);
  host.ran = []; host.state.panes = [{ ...TERMINAL }, { pane: "p3", tab: "t2", mod: "tc-home" }]; host.state.spaces = space("t1", "t2"); host.state.focused = { tab: "t2", pane: "p3" };
  click("home-beside");
  assert.deepEqual(said().map(([command, args]) => [command, args.id ?? args.pane]), [["tab.select", "t1"], ["pane.split", "p1"], ["pane.focus", "p1"], ["tab.close", "t2"]]);
});

test("where Home sits is known for each tab, whatever another space did last", async () => {
  const { it, click } = await mod({ part: "row", panes: [TERMINAL, { pane: "p2", tab: "t1", mod: "tc-home" }], shared: { "tc.home.place": "below", "tc.home.placed": { t1: "beside", gone: "below" } } });
  it.over = true;
  click("home-beside");
  assert.deepEqual(said(), [], "it's there already");
  click("home-below");
  assert.deepEqual(said().map(([command, args]) => [command, args.direction ?? args.pane]), [["pane.split", "down"], ["pane.focus", "p1"], ["pane.close", "p2"]]);
  assert.deepEqual(host.state.shared["tc.home.placed"], { t1: "below" });
});

test("a tab opened by the command palette gives way to the Home its space has", async () => {
  const { oneHome } = await loadMod("tc-home/open.js"), page = (pane, tab) => ({ pane, tab, mod: "tc-home" });
  host.reset({ focused: { tab: "t1" }, spaces: space("t1", "t2", "t3"), panes: [TERMINAL, page("p2", "t2"), page("p3", "t3"), page("p4", "other-space")] });
  assert.equal(oneHome(), false, "its tab isn't the shown one yet");
  host.state.panes.push(page("p5", "t1"));
  assert.equal(oneHome(), false, "nor is it with one on a half here");
  host.state.panes.pop();
  host.state.focused = { tab: "t3" };
  assert.equal(oneHome(), true);
  assert.deepEqual(said(), [["tab.select", { id: "t2" }], ["tab.close", { id: "t3" }]]);
  host.ran = []; host.state.panes = [TERMINAL, page("p3", "t3"), page("p4", "other-space")];
  assert.equal(oneHome(), false);
  assert.deepEqual(said(), []);
});

test("a pane is named once it has stayed a second", async () => {
  const { tick } = await mod({ part: "row", panes: [TERMINAL, { pane: "p2", tab: "t2", mod: "tc-home" }] });
  tick();
  assert.deepEqual(said(), []);
  tick();
  assert.deepEqual(said(), [["pane.rename", { pane: "p2", name: "Home" }]]);
});

test("with no terminal in the space only a tab of its own can be picked", async () => {
  const { it, click } = await mod({ part: "row", panes: [] });
  it.over = true;
  click("home-beside");
  assert.deepEqual(said(), []);
  click("home-tab");
  assert.equal(host.ran[0][0], "tab.new");
});

test("the headline counts what waits by its kind, and says so when nothing can be known", async () => {
  const page = await mod(shared(asks([doc(1), doc(2)]), work()));
  assert.match(text(page.at("section-needs")), /^2docs need you/);
  const { headlineOf } = await loadMod("tc-home/needs.js");
  assert.deepEqual(headlineOf(asks([doc(1), { kind: "agent" }])).says, "things need you");
  assert.deepEqual([headlineOf(CLEAR).clear, headlineOf(CLEAR).says], [true, "Nothing needs you"]);
  assert.equal(headlineOf({ ...CLEAR, quiet: { kind: "unknown", says: "Can't read HQ's questions" } }).clear, false);
  assert.equal(headlineOf({ ...CLEAR, quiet: null, older: 1 }).says, "1 older doc is waiting");
  assert.equal(headlineOf(null).says, "");
});

const HOME = [TERMINAL, { pane: "p2", tab: "t1", mod: "tc-home" }];
// Runs `fn` as if `ms` had gone by.
function later(ms, fn) { const real = Date.now, at = real() + ms; Date.now = () => at; try { return fn(); } finally { Date.now = real; } }

test("a sidebar that stopped is said to be hidden, soon after, and its last facts are gone", async () => {
  const old = { at: Date.now() - 10 * 60_000 };
  for (const facts of [shared({ ...asks([doc(1)]), ...old }, { ...work([agent("docs", "working")]), ...old }), { shared: {} }]) {
    const page = await mod({ ...facts, panes: HOME }); let drew = 0;
    page.cx.notify = () => drew++;
    page.tick(); page.draw(); await page.settle(); drew = 0;
    later(2000, () => { page.it.minute = Math.floor(Date.now() / 60_000); page.tick(); });
    assert.equal(drew, 0);
    later(4000, () => { page.it.ticked = Date.now(); page.it.minute = Math.floor(Date.now() / 60_000); page.tick(); });
    assert.equal(drew, 1, "without waiting for the next minute");
    later(4000, () => {
      assert.equal(text(page.at("section-needs")), "Can't tell what needs youThe sidebar checks that, and it's hidden. Show it to see.");
      assert.equal(page.at("section-pipeline"), null);
      page.click("tab-pipeline");
      assert.equal(text(page.at("section-pipeline")), "PipelineThe sidebar checks that, and it's hidden. Show it to see.");
    });
  }
});

test("the Pipeline tab says nothing is under way only once that's known", async () => {
  const page = await mod({ panes: HOME });
  page.click("tab-pipeline");
  assert.equal(text(page.at("section-pipeline")), "Pipeline");
});

test("back from minimized, the last facts stay up too, though the page was drawn meanwhile", async () => {
  const page = await mod({ ...shared(asks([doc(1)]), work()), panes: HOME });
  page.tick(); page.draw();
  host.state.window = { ...host.state.window, visible: false };
  for (let s = 1; s <= 300; s++) later(s * 1000, page.draw);
  host.state.window = { ...host.state.window, visible: true };
  later(301_000, () => assert.match(text(page.at("section-needs")), /^1doc needs you/));
});

test("back on Home after a while, the last facts stay up until the sidebar says them again, and no card plays as done", async () => {
  const page = await mod({ ...shared(asks([doc(1)]), work([agent("docs", "working")])), panes: HOME });
  page.tick(); page.draw();
  later(10 * 60_000, () => {
    assert.match(text(page.at("section-needs")), /^1doc needs you/);
    assert.equal(style(page.at("needs-doc 1-acts"), "opacity"), 1);
    assert.ok(page.at("section-pipeline"));
  });
});

test("a card goes where its answer is given: the doc at its question, the agent, or HQ", async () => {
  const items = [doc(1), { id: "q", kind: "question", number: "165", title: "Which red", path: "/docs/r.md", question: "165", address: "hq" }, { id: "a", kind: "agent", title: "Run this?", from: "nav", address: "nav" }, { id: "h", kind: "question", number: "9", title: "Now?", path: null, address: "hq" }];
  const { click } = await mod({ ...shared(asks(items), work()), agents: [{ address: "nav", pane: "p9" }] });
  for (const id of ["doc 1", "q", "a", "h"]) click(`needs-${id}-go`);
  click("needs-doc 1-done");
  assert.deepEqual(said(), [["tc-docs.read=/docs/1.md"], ["tc-docs.read=/docs/r.md#165"], ["pane.focus", { pane: "p9" }], ["terminal.peek", { terminal: "hq" }], ["tc-docs.mark-done=/docs/1.md"]]);
});

test("past four cards the rest wait behind a button, but never just one", async () => {
  const cards = (page) => findAll(page.draw(), (n) => /^needs-doc \d+-card$/.test(n.elementId ?? "")).length;
  const many = await mod(shared(asks([1, 2, 3, 4, 5, 6, 7].map(doc)), work()));
  assert.equal(cards(many), 4);
  assert.equal(text(many.at("needs-more")), "Show 3 more");
  many.click("needs-more");
  assert.equal(cards(many), 7);
  assert.equal(cards(await mod(shared(asks([1, 2, 3, 4, 5].map(doc)), work()))), 5);
});

test("Pipeline has a row for each agent with work, says how it stands, and leaves the rest to its tab", async () => {
  const t = theme(), agents = [agent("docs", "blocked", { says: "Pick a red" }), agent("nav", "wrong", { says: "CI failed" }), ...[1, 2, 3, 4, 5, 6].map((n) => agent(`w${n}`, "working")), agent("scratch", "idle", { steps: null })];
  const page = await mod(shared(CLEAR, work(agents, [{ ...agent("Fix uploads", "idle"), id: "pr", address: null, url: "https://x/pull/3", says: "#3 in review" }])));
  assert.equal(text(page.at("now-docs")), "Pick a red");
  assert.equal(style(page.at("now-docs"), "text_color"), stateColor(t, "blocked"));
  assert.equal(text(page.at("now-nav")), "CI failed");
  const { nowOf } = await loadMod("tc-home/pipeline.js"), { agentsLine } = await loadMod("tc-home/needs.js");
  assert.equal(nowOf(t, { state: "done", says: "2 commits to push" })[0], "2 commits to push");
  assert.equal(nowOf(t, { state: "done" })[0], "Finished");
  assert.equal(agentsLine(work([agent("a", "done"), agent("b", "shipped")])), "1 agent shipped, 1 finished");
  assert.equal(page.at("work-scratch"), null);
  assert.equal(page.at("work-pr"), null, "past the first six");
  page.click("pipeline-more");
  assert.ok(page.at("work-pr"));
  page.click("work-pr");
  assert.deepEqual(page.opened, ["https://x/pull/3"]);
});

test("with nothing to show a section isn't there at all, and the Pipeline tab says what would be", async () => {
  const page = await mod(shared(CLEAR, work([agent("one", "working", { steps: null })])));
  for (const id of ["pipeline", "today", "commits", "usage"]) assert.equal(page.at(`section-${id}`), null, id);
  assert.match(text(page.at("section-needs")), /Nothing needs you1 agent working/);
  page.click("tab-pipeline");
  assert.match(text(page.at("section-pipeline")), /Nothing is under way/);
});

test("the usage bars come from the sessions' labels, and with none from the week's dollars once there's a budget", async () => {
  const live = (labels) => ({ address: "k1", state: "live", cwd: "/code", labels }), soon = Math.floor(Date.now() / 1000) + 9000;
  const both = await mod({ ...shared(CLEAR, work()), terminals: [live({ limits: `5h:81:${soon} 7d:12:${soon}` })] });
  assert.match(text(both.at("limit-5h")), /5 hours81%resets in 2h 30m/);
  assert.ok(both.at("limit-7d"));

  const home = [{ pane: "p2", tab: "t1", mod: "tc-home" }];
  const none = await mod({ ...shared(CLEAR, work()), terminals: [live({ model: "Opus" })], panes: home });
  none.tick(); await none.settle();
  assert.equal(none.at("section-usage"), null);
  assert.ok(!none.asked.some(([name]) => name === "token-spend"), "no budget, so nothing is read");

  const budget = await mod({ ...shared(CLEAR, work(), { "tc.home.budget": 250 }), terminals: [live({ model: "Opus" })], panes: home, execs: { "token-spend": { dollars: 200 } } });
  budget.tick(); await budget.settle();
  assert.match(text(budget.at("section-usage")), /This week80%\$200 of \$250/);
});

test("the older label counts only where a session still runs, and where none has the newer one", async () => {
  const k = (labels, agent = true) => ({ address: "k1", state: "live", cwd: "/code", program: { agent }, labels }), bars = async (...all) => (await mod({ ...shared(CLEAR, work()), terminals: all })).at("section-usage");
  assert.match(text(await bars(k({ usage: "7d 60%" }))), /7 days60%/);
  assert.equal(await bars(k({ usage: "5h 82%" }, false)), null, "a shell whose session quit");
  assert.equal(await bars(k({ usage: "5h 82%" }), k({ limits: "7d:12:1" })), null);
});

const DAY = 86_400_000;
// Home with these commits already kept, as it opens, on a `width` wide page.
async function withCommits(days, { now = Date.now(), ...more } = {}) {
  const page = await mod({ ...shared(CLEAR, work()), panes: HOME, ...more });
  localStorage.setItem("commits", JSON.stringify({ monday: mondayOf(now), repos: 2, days }));
  page.it.data.reload();
  return page;
}

test("the grid has a square a day up to today, and the week's total beside its name", async () => {
  const now = new Date(2026, 11, 23, 15).getTime();
  const page = await withCommits({ "2026-12-21": { dotfiles: 1200 }, "2026-12-23": { dotfiles: 3, site: 1 }, "2026-12-20": { site: 7 } }, { now });
  later(now - Date.now(), () => {
    const section = page.at("section-commits"), squares = findAll(section, (n) => /^day-\d{4}-\d\d-\d\d$/.test(n.elementId ?? ""));
    assert.match(text(section), /^Commits1,204 this week/);
    assert.equal(squares.length, 16 * 7);
    assert.notEqual(style(find(section, "square-2026-12-21"), "bg"), style(find(section, "square-2026-12-20"), "bg"));
    assert.equal(style(find(section, "square-2026-12-24"), "bg"), undefined, "a day still to come isn't filled");
  });
});

test("today's name is always among the days named beside the grid, and is the bright one", async () => {
  for (const [date, names, today] of [[21, "MonWedFriSun", "Mon"], [22, "TueThuSat", "Tue"], [27, "MonWedFriSun", "Sun"]]) {
    const now = new Date(2026, 11, date, 15).getTime(), page = await withCommits({ "2026-12-14": { site: 1 } }, { now });
    later(now - Date.now(), () => {
      const section = page.at("section-commits"), bright = findAll(section, (n) => style(n, "text_color") === theme().foreground).map(text);
      assert.match(text(section), new RegExp(`week${names}Sep`));
      assert.deepEqual(bright.filter((name) => name !== "Commits"), [today, "Now"]);
    });
  }
});

test("a month is named under the grid only where the next name leaves it room", async () => {
  // December just fits in the narrowest column, and on the 10th neither August, a week before September, nor December does.
  for (const [now, width, names] of [[new Date(2026, 11, 21, 15), 950, "SunSepOctNovDecNow"], [new Date(2026, 11, 10, 15), 950, "SatSepOctNovNow"], [new Date(2027, 0, 1, 15), 1490, "SunSepOctNovDecNow"]]) {
    const page = await withCommits({ "2026-12-01": { site: 1 } }, { now: now.getTime(), width });
    later(now - Date.now(), () => assert.ok(text(page.at("section-commits")).endsWith(names), text(page.at("section-commits"))));
  }
});

test("on a half the grid stands alone beside Today and Usage", async () => {
  const page = await withCommits({ [dayOf(Date.now())]: { site: 1 } }, { width: 740 });
  page.it.data.windows = () => [{ id: "5h", name: "5 hours", used: 20 }];
  const order = findAll(page.draw(), (n) => /^section-(today|usage|commits)$/.test(n.elementId ?? "")).map((n) => n.elementId);
  assert.deepEqual(order.slice(-2), ["section-usage", "section-commits"]);
});

test("resting on a day says what was made in it, by repo", async () => {
  const day = dayOf(Date.now()), page = await withCommits({ [day]: { dotfiles: 3, site: 1 } });
  page.cx.timer.after = (_ms, fn) => fn(page.cx);
  const cards = () => findAll(page.draw(), (n) => n.card).map((n) => text(n.card)).filter(Boolean);
  assert.deepEqual(cards(), []);
  const over = (id) => page.at(id).handlers.on_hover(true, page.cx);
  over("row-commits"); over(`day-${day}`);
  assert.equal(cards().length, 1);
  assert.match(cards()[0], /4 commits in 2 reposdotfiles3site1$/);
  over(`day-${dayOf(Date.now() - 8 * DAY)}`);
  assert.match(cards()[0], /No commits$/, "and it follows the pointer");
});

test("every spot on the grid belongs to a day, the gaps too, so no card is about a day the pointer isn't on", async () => {
  const page = await withCommits({ [dayOf(Date.now())]: { site: 1 } }), days = findAll(page.at("section-commits"), (n) => /^day-/.test(n.elementId ?? ""));
  const { gridOf, layoutOf } = await loadMod("tc-home/style.js"), at = gridOf(layoutOf(1490, 1000).side, 16), columns = findAll(page.at("section-commits"), (n) => kids(n).some((one) => /^day-/.test(one?.elementId ?? "")));
  assert.equal(columns.reduce((sum, one) => sum + style(one, "w"), 0), at.wide - at.left(0));
  assert.equal(days.slice(0, 7).reduce((sum, one) => sum + style(one, "h"), 0), at.tall + 4);
});

test("on a Monday last week's commits are still there, without a total for a week they know nothing of", async () => {
  const day = dayOf(Date.now() - 9 * DAY), page = await withCommits({ [day]: { site: 2 } }, { now: Date.now() - 7 * DAY }), section = page.at("section-commits");
  assert.match(text(section), /^Commits(Mon|Tue)/);
  assert.ok(find(section, `square-${day}`));
});

test("with no commits this week it says so, and with none in sixteen weeks there's no grid", async () => {
  const quiet = await withCommits({ [dayOf(Date.now() - 20 * DAY)]: { site: 2 } });
  assert.match(text(quiet.at("section-commits")), /^Commitsnone this week/);
  assert.equal((await withCommits({})).at("section-commits"), null);
  assert.equal((await withCommits({ [dayOf(Date.now() - 300 * DAY)]: { site: 2 } })).at("section-commits"), null);
});

test("the grid stays inside its column at every width, with room for the names of its days", async () => {
  const { gridOf, layoutOf } = await loadMod("tc-home/style.js");
  for (let width = 320; width <= 3840; width += 4) {
    const { side } = layoutOf(width, 900), { left, size, wide } = gridOf(side, 16);
    assert.ok(left(0) >= 30 && left(15) + size === wide && wide <= side && size >= 12, `${width}: ${left(0)}, ${size}, ${wide} of ${side}`);
  }
});

test("two Homes ask once between them, and each has the answer", async () => {
  const home = [{ pane: "p2", tab: "t1", mod: "tc-home" }], page = await mod({ ...shared(CLEAR, work()), panes: home, execs: { "commits.mjs": { repos: 1, days: { [dayOf(Date.now())]: { one: 1 } } } } });
  const { HomeData } = await loadMod("tc-home/data.js"), other = new HomeData();
  page.tick(); await page.settle();
  assert.ok(page.at("section-commits"));
  let drew = 0;
  other.tick({ notify: () => drew++, spawn: (fn) => fn() });
  assert.deepEqual([page.asked.length, drew, other.commits.repos], [1, 1, 1]);
  assert.equal(Number(page.asked[0][1]), firstMonday(Date.now()), "it asks for all sixteen weeks");
});

test("a Home closed before its answer came doesn't keep the next one from asking", async () => {
  const page = await mod({ ...shared(CLEAR, work()), panes: HOME, exec: () => new Promise(() => {}) }), { HomeData } = await loadMod("tc-home/data.js");
  page.tick();
  const asks = () => { let n = 0; new HomeData().tick({ notify() {}, spawn: () => n++ }); return n; };
  assert.equal(asks(), 0, "the first may still be at it");
  later(61_000, () => assert.equal(asks(), 1));
});

test("nothing is asked for while the page isn't on screen", async () => {
  const away = await mod({ ...shared(CLEAR, work()), panes: [TERMINAL, { pane: "p2", tab: "t2", mod: "tc-home" }] });
  away.tick(); await away.settle();
  assert.deepEqual(away.asked, []);
  host.state.focused = { tab: "t2", pane: "p2" };
  away.tick(); await away.settle();
  assert.deepEqual(away.asked.map(([name]) => name), ["commits.mjs"]);
});

test("today's dots sit in the hours they happened, one on another where they share a spot", async () => {
  const { dotsOf, hoursOf } = await loadMod("tc-home/side.js"), day = (h, m = 0) => new Date(2026, 11, 20, h, m).getTime();
  const entries = [{ id: "a", at: day(9) }, { id: "b", at: day(13, 1) }, { id: "c", at: day(13, 2) }], hours = hoursOf(entries, day(16, 30));
  assert.deepEqual([hours.from, hours.to], [day(9), day(17)]);
  const { dots, tallest } = dotsOf(entries, hours, 360);
  assert.equal(tallest, 2);
  assert.deepEqual(dots.map(({ left, up }) => [left > 150, up]), [[false, 0], [true, 0], [true, 1]]);
  assert.equal(hoursOf([{ at: day(0, 5) }], day(0, 10)).from, day(0), "just past midnight it never runs into yesterday");
});

test("every width puts its columns inside the page, and two of them only where both fit", async () => {
  const { layoutOf, columnsOf, TABLE_AT } = await loadMod("tc-home/style.js");
  for (let width = 320; width <= 3840; width += 20) {
    const at = layoutOf(width, 900), across = at.two ? at.main + at.gap + at.side : Math.max(at.main, at.abreast ? at.side * 2 + at.gap : at.side);
    assert.ok(at.left + across <= width, `${width}: ${at.left + across}`);
    if (at.two) assert.ok(at.main > at.side, `${width}`);
    if (at.main >= TABLE_AT) { const { name, step, who } = columnsOf(at.main); assert.ok(name + 6 * step + who <= at.main && name >= 180, `${width}: ${name}`); }
  }
});

// A theme of ours as Herdr gives it. Some of its colors are see-through already, which the stand-in theme's aren't.
function realTheme(name) {
  const { ansi, colors } = JSON.parse(readFileSync(new URL(`../../themes/${name}.json`, import.meta.url), "utf8"));
  return new Proxy({ ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors }, { get: (all, key) => (key === "look" ? undefined : all[key] ?? "#808080") });
}

test("every color on the page is one Herdr can read, on each day of the week, in the real themes", async () => {
  const wrong = new Set(), states = ["blocked", "wrong", "working", "waiting", "done", "shipped"], resets = Math.floor(Date.now() / 1000) + 9_000_000;
  const check = (node) => findAll(node, (n) => {
    for (const [name, args] of n.calls ?? []) for (const arg of args) if (typeof arg === "string" && arg.startsWith("#") && !/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(arg)) wrong.add(`${name} ${arg}`);
    return false;
  });
  for (const look of ["flexoki-dark", "flexoki-light"].map(realTheme)) {
    const page = await mod({ ...shared(asks([1, 2, 3, 4, 5, 6].map(doc)), work(states.map((state) => agent(state, state)))), panes: HOME, theme: look, terminals: [{ address: "k", state: "live", labels: { limits: `5h:81:${resets} 7d:12:${resets}` } }] });
    for (let day = 0; day < 7; day++) later(day * 86_400_000, () => {
      localStorage.setItem("commits", JSON.stringify({ monday: mondayOf(Date.now()), repos: 1, days: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [dayOf(Date.now() - (n - 1) * DAY), { one: n }])) }));
      page.it.data.reload();
      const drawn = page.draw();
      for (const id of [`day-${dayOf(Date.now())}`, "needs-doc 1-card", "limit-5h", "work-done"]) assert.ok(find(drawn, id), id);
      check(drawn);
    });
    page.it.width = 420; check(page.draw());
    page.click("tab-pipeline"); check(page.draw());
    const row = await mod({ part: "row", panes: [], theme: look });
    row.it.over = true; check(row.draw());
  }
  assert.deepEqual([...wrong], []);
});
