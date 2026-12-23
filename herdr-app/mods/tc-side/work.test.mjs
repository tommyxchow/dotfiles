import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, style, text, theme, focus_handle, nested } from "../../test/fake-host.mjs";

const { entriesIn } = await loadMod("../shared/activity.js");
const { stateColor, stateMark, workState } = await loadMod("../shared/work-states.js"), { dress } = await loadMod("../shared/look.js");
// A step still ahead and one that's done, as the sidebar's look has them.
const { next: ahead, done, skipped } = dress(theme()).look.steps;
const REPO = "/code/app/.git", claude = { name: "Claude Code", key: "claude", agent: true };
const push = (sha, state, more = {}) => ({ sha, branch: "main", main: true, title: `feat(app): add ${sha}`, state, url: `https://ci/${sha}`, pushed: Date.now(), at: Date.now(), ...more });
// HQ with a pane, and workers under it, each in a checkout of its own where it made the commit named after it.
const hq = { address: "hq", name: "hq", state: "live", status: "idle", program: claude, cwd: "/code/hq", labels: { "tc.agent": "hq" }, created_ms: 1 };
const worker = (name, more = {}) => ({ address: name, name, parent: "hq", state: "live", status: "idle", program: claude, cwd: `/code/${name}`, created_ms: 1, ...more });

// The Agents part with that work found. `log` goes in as the activity log's entries, newest first.
async function sidebar({ workers = [], pushes = [], prs = [], merged = [], folders = {}, log = [], width = 362, reads = {}, localStorageMore = {}, ...state } = {}) {
  const asked = [], tasks = [], timers = [], all = [hq, ...workers], found = {
    folders: Object.fromEntries(all.map((k) => [k.cwd, { checkout: k.cwd, repo: REPO, branch: k.name, added: null, removed: null, ahead: 0, made: [[k.name, Date.now() / 1000]], ...folders[k.cwd.split("/").at(-1)] }])), repos: { [REPO]: { pushes, prs, merged } },
  };
  host.reset({
    props: { part: "agents" }, sidebarWidth: width, terminals: all, localStorage: { pipeline: JSON.stringify(found), "idle.open": "true", ...localStorageMore },
    agents: [{ address: "hq", status: "idle", pane: "p1", tab: "t1", space: "s1", space_name: "app", tab_name: "1", title: "", program: claude, seq: 1, pinned: false, focused: false }],
    spaces: [{ id: "s1", name: "app", tabs: [{ id: "t1", name: "1" }] }], exec: () => new Promise(() => {}),
    hc: async (args) => { asked.push(args); return reads[args[1]] ?? { code: 1, stdout: "" }; }, ...state,
  });
  const cx = { new: (View, props) => nested(View, props, cx), focus_handle, redraws: 0, timer: { every() {}, after: (_ms, fn) => { timers.push(fn); } }, notify() { cx.redraws++; }, stop_propagation() {}, open_url() {}, sleep: () => new Promise(() => {}), spawn: (fn) => { tasks.push(fn(cx)); } };
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide();
  side.init(null, cx);
  Object.defineProperty(side.sections.log, "entries", { get: () => log, set() {} });
  const row = (id) => find(side.render(cx), id), settle = () => new Promise((resolve) => setImmediate(resolve));
  // Resting there long enough for every timer it starts to go off, as one does before a card opens. By then each row is a view of its own.
  const restOn = (id) => { timers.length = 0; side.render(cx); for (const fn of timers.splice(0)) fn(cx); row(`row-${id}`).handlers.on_hover(true, cx); for (const fn of timers.splice(0)) fn(cx); return row(`${id}-inside`); }, rest = (id) => restOn(`agent-${id}`);
  // Each mark's color, a skipped one's being its edge.
  const slots = (id) => ["plan", "build", "review", "uat", "shipped"].map((step) => { const slot = row(`step-${id}-${step}`); return slot && (style(slot, "bg") ?? style(slot, "border_color") ?? style(findAll(slot, (n) => n.kind === "svg")[0], "text_color")); });
  const markOf = (id) => { const [mark] = findAll(row(`mark-${id}`), (n) => n.kind === "svg" || style(n, "rounded_full")); return mark && [mark.arg ?? "dot", style(mark, "text_color")]; };
  const away = (id) => { row(`row-agent-${id}`).handlers.on_hover(false, cx); for (const fn of timers.splice(0)) fn(cx); };
  return { side, cx, asked, row, rest, restOn, away, settle, slots, markOf, fire: () => { for (const fn of timers.splice(0)) fn(cx); } };
}

test("work shows on its own agent's row, as the five steps and what went wrong, and isn't listed again", async () => {
  const t = theme(), { row, slots, markOf } = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "failed")] });
  assert.deepEqual(slots("nav"), [skipped, t.finished, skipped, skipped, stateColor(t, "wrong")], "it went in all the same, and what failed is on Shipped");
  assert.match(text(row("status-nav")), /^CI failed/);
  assert.equal(text(row("mark-nav")), "Shipped", "it went in, and the line under its name says what failed");
  assert.deepEqual(markOf("nav"), [workState("wrong").icon, stateColor(t, "wrong")]);
  assert.equal(row(`work-push-${REPO}-main-nav`), null);
  assert.equal(row("steps-hq"), null, "HQ has no task of its own");
});

test("a press on an agent, or on work with none here, takes the row's card down", async () => {
  const { row, rest, restOn, cx } = await sidebar({ workers: [worker("nav")], prs: [PR("other", "open")] });
  assert.ok(rest("nav"));
  row("agent-nav").handlers.on_click({}, cx);
  assert.equal(row("agent-nav-inside"), null);
  const { elementId: id } = findAll(row("sheet-agents"), (n) => /^work-pr-/.test(n.elementId ?? ""))[0];
  assert.ok(restOn(id));
  row(id).handlers.on_click({}, cx);
  assert.equal(row(`${id}-inside`), null);
});

test("a narrow sidebar keeps the mark and the steps, and gives its words to the name", async () => {
  const { row, slots } = await sidebar({ width: 280, workers: [worker("nav")], pushes: [push("nav", "failed")] });
  assert.equal(text(row("mark-nav")), "");
  assert.equal(slots("nav").filter(Boolean).length, 5);
});

test("a name keeps its room: words for the step give way to a computer's name and to the arrow over an agent's helpers", async () => {
  const says = async (more) => { const { row } = await sidebar({ width: 330, workers: [], ...more }); return text(row("mark-nav") ?? row("mark-far-away-machine/nav")); };
  const own = (address) => ({ agents: [{ address, status: "working", pane: "p2", tab: "t1", space: "s1", space_name: "app", tab_name: "1", title: "", program: claude, seq: 2, pinned: false, focused: false }] });
  const k = worker("nav", { parent: null, status: "working" }), helper = { ...worker("helper", { status: "working" }), parent: "nav" };
  assert.equal(await says({ ...own("nav"), terminals: [k] }), "Working");
  assert.equal(await says({ ...own("nav"), terminals: [k, helper] }), "");
  assert.equal(await says({ ...own("far-away-machine/nav"), terminals: [{ ...k, address: "far-away-machine/nav" }] }), "");
});

test("work in a checkout two agents share is neither's, and has a row that goes by what it is, whose card names both but not HQ", async () => {
  const { row, restOn, side, cx } = await sidebar({ terminals: [{ ...hq, cwd: "/code/nav" }, worker("nav"), worker("menu", { cwd: "/code/nav" })], workers: [worker("nav")], folders: { nav: { made: [["shared", Date.now() / 1000]] } }, pushes: [push("shared", "failed")] });
  assert.deepEqual([row("steps-nav"), row("steps-menu")], [null, null]);
  const id = `work-push-${REPO}-main-shared`;
  assert.match(text(row(id)), /^Add sharedCI failed/);
  assert.match(text(restOn(id)), /^Add sharedshared by (nav and menu|menu and nav)/);
  assert.equal(text(find(side.render(cx), "agents-block")).includes("Add shared"), false, "it isn't in the agents' list");
});

test("a click on work no one agent has always says something, and only one that leads to a session goes there", async () => {
  const at = (address) => ({ address, status: "idle", pane: `p-${address}`, tab: "t2", space: "s1", space_name: "app", tab_name: "2", title: "", program: claude, seq: 2, pinned: false, focused: false });
  const open = async (terminal, more = {}) => { const page = await sidebar({ workers: [worker("nav", { created_ms: 2 }), worker("menu", { cwd: "/code/nav" })], agents: [at("nav"), at("menu")], focused: { tab: "t2", ...terminal }, ...more }); return { ...page, press: (id) => page.row(id).handlers.on_click({}, page.cx) }; };
  const shared = `work-lines-/code/nav`, lines = { folders: { nav: { added: "+3" } } }, front = await open({ terminal: "nav" }, lines);
  front.press(shared);
  assert.match(text(front.row(shared)), /Already open/);
  assert.deepEqual(host.ran, [], "it's in front already");
  front.fire();
  assert.doesNotMatch(text(front.row(shared)), /Already open/);

  // One with no pane of its own shows over the tab that has the focus.
  const over = await open({ terminal: "menu", shown: "nav" }, lines);
  over.press(shared);
  assert.match(text(over.row(shared)), /Already open/);

  const behind = await open({ terminal: "menu" }, lines);
  behind.press(shared);
  assert.deepEqual(host.ran, [["pane.focus", { pane: "p-nav" }]]);
  assert.doesNotMatch(text(behind.row(shared)), /Already open/);

  const gone = `work-push-${REPO}-main-gone`, online = await open({}, { pushes: [push("gone", "failed")] }), opened = [];
  online.cx.open_url = (url) => opened.push(url);
  online.press(gone);
  assert.deepEqual(opened, ["https://ci/gone"]);
  assert.match(text(online.row(gone)), /Opening…/);
  online.cx.open_url = () => { throw new Error("expects an absolute HTTP(S) URL"); };
  online.press(gone);
  assert.match(text(online.row(gone)), /Couldn't open it/);
});

test("what isn't pushed says which session a click opens, HQ too", async () => {
  const card = async (more) => text((await sidebar({ folders: { nav: { added: "+3" } }, ...more })).restOn("work-lines-/code/nav"));
  assert.match(await card({ workers: [worker("nav"), worker("menu", { cwd: "/code/nav" })] }), /^navshared by (nav and menu, opens nav|menu and nav, opens menu)/);
  assert.match(await card({ terminals: [{ ...hq, cwd: "/code/nav" }], workers: [worker("nav")] }), /^navopens hq/);
  // A newer helper, and HQ, are in none of its words, so a click doesn't go to one either.
  const { row, cx } = await sidebar({ workers: [worker("nav", { created_ms: 1 }), worker("menu", { cwd: "/code/nav", created_ms: 2 }), worker("aide", { cwd: "/code/nav", parent: "nav", created_ms: 3 })], folders: { nav: { added: "+3" } } });
  row("work-lines-/code/nav").handlers.on_click({}, cx);
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "menu" }]);
});

test("each kind of work no agent has is a section that says what it is, and folds", async () => {
  const pr = { number: 41, title: "feat: x", url: "https://pr/41", branch: "old", review: "open", ci: "passed", at: Date.now() }, pushed = push("gone", "failed", { branch: "other" });
  const heads = async (more) => { const { row } = await sidebar({ workers: [worker("nav"), worker("menu", { cwd: "/code/nav" })], ...more }); return ["prs", "pushes", "folder"].map((id) => { const head = row(`section-${id}`); return head && text(head); }); };
  assert.deepEqual(await heads({}), [null, null, null]);
  assert.deepEqual(await heads({ prs: [pr], folders: { nav: { added: "+3" } } }), ["Your pull requests1", null, "Not pushed yet1"]);
  assert.deepEqual(await heads({ pushes: [pushed] }), [null, "Failed pushes1", null]);
  assert.deepEqual(await heads({ prs: [pr], pushes: [pushed] }), ["Your pull requests1", "Failed pushes1", null]);

  // One that runs or passed is nothing to act on.
  for (const [state, says] of [["stopped", "Failed pushes1"], ["running", null], ["unrun", null], ["passed", null]]) assert.deepEqual(await heads({ pushes: [push("gone", state, { branch: "other" })] }), [null, says, null], state);
  // What else is in its folder still is, and the push isn't said beside it. Home has the same, whoever isn't on it.
  const both = await sidebar({ workers: [worker("nav"), worker("menu", { cwd: "/code/nav" })], pushes: [push("menu", "running")], folders: { nav: { added: "+3" } } });
  assert.equal(text(both.row("section-folder")), "Not pushed yet1");
  assert.deepEqual([both.side.sections.work.loose.map((row) => [row.state, row.also.length]), both.side.sections.work.besides(new Set()).map(({ row }) => row.state)], [[["lines", 0]], ["lines"]]);
  // Behind a push that's HQ's, the edits of the one session there stay on its own row.
  const before = Date.now() - 60000, hqs = await sidebar({ workers: [worker("nav", { cwd: "/code/hq", created_ms: before + 1000 })], pushes: [push("hq", "running", { at: before })], folders: { hq: { added: "+3", made: [["hq", before / 1000]] } } });
  assert.deepEqual([hqs.row("section-folder"), hqs.side.sections.work.loose, hqs.side.sections.work.owned.get("nav")?.state], [null, [], "lines"]);
  const owned = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "running")] });
  assert.match(text(owned.rest("nav")), /CI running/, "a push on its way still shows on its own session's card");
  assert.deepEqual(owned.side.sections.work.besides(new Set()), []);

  const { row, cx, fire } = await sidebar({ workers: [worker("nav")], prs: [pr] });
  assert.ok(row(`work-pr-${REPO}-41`));
  row("section-prs").handlers.on_click({}, cx);
  assert.ok(row(`work-pr-${REPO}-41`), "still there while it closes");
  fire();
  assert.equal(row(`work-pr-${REPO}-41`), null);
  assert.ok(row("section-prs"));
});

test("work another session took to land has nothing left, so it rests under Idle, where it can be closed", async () => {
  const some = { workers: [worker("nav", { turn: 1 })], folders: { nav: { ahead: 3, joined: "landing" } } }, page = await sidebar(some), idle = "agent-section-status-idle";
  assert.deepEqual([page.row("agent-section-status-waiting"), text(page.row(idle))], [null, "Idle1"]);
  assert.equal(text(page.row("mark-nav")), "To ship");
  assert.match(text(page.rest("nav")), /3 commits in landing/);
  // It went through its steps while the sidebar ran, as nearly every one does.
  const labels = JSON.stringify([["nav", { value: "build,review", at: 9, back: 5 }]]), been = await sidebar({ ...some, workers: [worker("nav", { turn: 1, labels: { "tc.step": "build,review" } })], localStorageMore: { "work.labels": labels } });
  assert.equal(text(been.row("mark-nav")), "To ship");
  assert.equal(text((await sidebar({ ...some, localStorageMore: { "idle.open": "false" } })).row(idle)), "Idle1", "and isn't called unfinished");
});

test("a helper in its parent's checkout is on the parent's work", async () => {
  const helper = { ...worker("tests"), parent: "nav", cwd: "/code/nav" }, { row } = await sidebar({ workers: [worker("nav"), helper], folders: { nav: { added: "+3" } } });
  assert.ok(row("steps-nav"));
  assert.equal(row("steps-tests"), null);
});

test("on Home, a helper's failed run in a checkout of its own is listed, and nobody's work is there twice", async () => {
  const lead = { address: "lead", status: "idle", pane: "p2", tab: "t2", space: "s1", space_name: "app", tab_name: "2", title: "", program: claude, seq: 2, pinned: false, focused: false };
  const nav = worker("nav"), fix = worker("fix", { parent: "lead" }), deep = worker("deep", { parent: "nav" });
  const { side, row } = await sidebar({ workers: [worker("lead", { parent: undefined }), fix, nav, deep], agents: [lead], pushes: [push("fix", "failed"), push("deep", "failed"), push("nav", "running"), push("gone", "failed", { branch: "old" })] });
  row("nav");
  const agents = side.agents.forHome(), loose = side.sections.forHome(agents);
  assert.deepEqual(agents.map((one) => one.address).sort(), ["lead", "nav"]);
  assert.deepEqual(loose.map((one) => [one.name, one.state]).sort(), [["Add deep", "wrong"], ["Add fix", "wrong"], ["Add gone", "wrong"]]);
  assert.deepEqual(loose.map((one) => [one.name, ...one.by]).sort(), [["Add deep", "deep"], ["Add fix", "fix"], ["Add gone"]]);
  assert.equal(row(`work-push-${REPO}-main-fix`), null, "the sidebar has it on the helper's own row");
});

// Out of its turn, with a command of its own still watching the run.
const WATCHES = { status: "working", turn: 1, report: { app: "claude-code", msg: "Pushed", state: "done" }, records: { b1: { app: "claude-code", state: "working", title: "Watch CI" } } };
test("work that's live is at rest while CI runs, even with its session watching the run, and its last mark says what CI came to", async () => {
  const t = theme();
  for (const k of [{}, WATCHES]) {
    const page = await sidebar({ workers: [worker("nav", k)], pushes: [push("nav", "running")] });
    assert.deepEqual([text(page.row("agent-section-status-idle")), page.row("agent-section-status-waiting"), page.markOf("nav")[0], text(page.row("mark-nav"))], ["Idle1", null, workState("shipped").icon, "Shipped"]);
    assert.match(text(page.rest("nav")), /CI running/);
  }
  const last = async (state, more) => { const { row } = await sidebar({ workers: [worker("nav", WATCHES)], pushes: [push("nav", state, more)] }); return [findAll(row("step-nav-shipped"), (n) => n.kind === "svg")[0].arg.split("/").at(-1), row("agent-section-status-wrong") ? "wrong" : "rests"]; };
  assert.deepEqual([await last("running"), await last("passed"), await last("unrun", { where: ["Mac"] })], [["circle-dashed.svg", "rests"], ["check-bold.svg", "rests"], ["minus.svg", "rests"]]);
  // Others push after it, tonight's way: GitHub has no Mac for any of them, or one of them passed at last.
  const after = async (mine, theirs) => { const { row } = await sidebar({ workers: [worker("nav", WATCHES)], pushes: [push("gone", theirs), push("nav", mine)] }), [mark] = findAll(row("step-nav-shipped"), (n) => n.kind === "svg"); return [text(row("mark-nav")), mark?.arg.split("/").at(-1)]; };
  assert.deepEqual([await after("unrun", "unrun"), await after("unrun", "passed"), await after("failed", "passed"), await after("failed", "running")], [["Shipped", "minus.svg"], ["Shipped", "check-bold.svg"], ["Shipped", "check-bold.svg"], ["Shipped", "x-bold.svg"]]);
  const failed = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "failed", { where: ["Windows"] })] }), unrun = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "unrun", { where: ["Mac"] })] });
  assert.match(text(failed.row("status-nav")), /^CI failed on Windows/);
  assert.match(text(failed.rest("nav")), /CI failed on Windows/);
  assert.match(text(unrun.rest("nav")), /GitHub had no Mac for CI/);
  assert.equal(failed.slots("nav").at(-1), stateColor(t, "wrong"));
});

test("a session that went back to the start after a push is on the next thing, and hears of that push again only if it failed", async () => {
  const look = async (state) => {
    const nav = worker("nav", { status: "working", labels: { "tc.step": "build,review" } }), page = await sidebar({ workers: [nav], pushes: [push("nav", state, { pushed: Date.now() - 5000 })] });
    page.row("agent-nav");
    nav.labels["tc.step"] = "build"; page.side.render(page.cx);
    nav.labels["tc.step"] = "build,review"; page.side.render(page.cx); // Further with it, and still not at the one before.
    return [text(page.row("mark-nav")), findAll(page.row("step-nav-shipped"), (n) => n.kind === "svg").length];
  };
  assert.deepEqual([await look("running"), await look("passed"), await look("failed")], [["Review3 of 5", 0], ["Review3 of 5", 0], ["Review3 of 5", 1]]);
});

test("work that still has to go in waits on CI, and one still working keeps its spinner whatever CI says", async () => {
  const waiting = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "running", { main: false, branch: "nav" })] });
  assert.match(text(waiting.rest("nav")), /Waiting on GitHub for CI/);
  assert.equal(waiting.markOf("nav")[0], "mods/tc-side/circle-dashed.svg");
  assert.match(text(waiting.row("status-nav")), /^Waiting on CI/);
  const working = await sidebar({ workers: [worker("nav", { status: "working", report: { msg: "Fixing the test" } })], pushes: [push("nav", "failed")] });
  assert.notEqual(working.markOf("nav")?.[0], workState("wrong").icon);
  assert.match(text(working.row("status-nav")), /^Fixing the test/);
});

test("an agent at rest whose fixes are in waits on the re-review, and one with changes still to make went wrong", async () => {
  const look = async (review) => { const { row, markOf } = await sidebar({ workers: [worker("nav")], prs: [PR("nav", review)] }); return [markOf("nav")[0], text(row("status-nav")).replace(/^#\d+ /, ""), ["waiting", "wrong"].map((state) => row(`agent-section-status-${state}`)).filter(Boolean).map(text).join()]; };
  assert.deepEqual(await look("rereview"), ["mods/tc-side/circle-dashed.svg", "waiting on re-review", "Waiting1"]);
  assert.deepEqual(await look("changes"), [workState("wrong").icon, "changes requested", "Went wrong1"]);
  const { side, row } = await sidebar({ workers: [worker("nav")], prs: [PR("gone", "rereview")] });
  row("agent-nav");
  assert.deepEqual(side.sections.forHome([]).map((one) => [one.says, one.state]), [["#41 waiting on re-review", "waiting"]], "and on Home with no agent of its own");
});

test("work that's live keeps the mark of shipped work, not the check of a finished turn, and a green bar once its agent rests", async () => {
  const t = theme(), { slots, markOf, rest } = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "passed")] });
  assert.deepEqual(slots("nav"), [skipped, t.finished, skipped, skipped, t.finished]);
  assert.deepEqual(markOf("nav"), [workState("shipped").icon, t.finished]); assert.notEqual(workState("shipped").icon, stateMark(t, "done").arg);
  assert.match(text(find(rest("nav"), "card-head-nav")), /Shipped/);
});

test("the tab bar is given the marks only the sidebar knows, and none for an agent whose turn says enough", async () => {
  const marks = async (state) => { const { side, row } = await sidebar(state); row("nav"); return side.agents.tabMarks(); };
  // One with a tab, as a session I start myself has.
  const agents = (status) => [{ address: "nav", status, pane: "p2", tab: "t2", space: "s1", space_name: "app", tab_name: "2", title: "", program: claude, seq: 2, pinned: false, focused: false }];
  assert.deepEqual(await marks({ workers: [worker("nav")], agents: agents("idle"), pushes: [push("nav", "failed")] }), { nav: "wrong" });
  assert.deepEqual(await marks({ workers: [worker("nav")], agents: agents("idle"), pushes: [push("nav", "running")] }), { nav: "shipped" });
  assert.deepEqual(await marks({ workers: [worker("nav")], agents: agents("idle"), pushes: [push("nav", "running", { main: false, branch: "nav" })] }), { nav: "waiting" });
  assert.deepEqual(await marks({ workers: [worker("nav")], agents: agents("idle"), pushes: [push("nav", "passed")] }), { nav: "shipped" });
  assert.deepEqual(await marks({ workers: [worker("nav", { status: "working" })], agents: agents("working"), pushes: [push("nav", "failed")] }), {});
});

test("a plan Docs found is the first step, and a session's own label moves it on", async () => {
  const t = theme(), shared = { "tc.docs.plans": [{ address: "nav", path: "/docs/nav/plan.md", title: "A calmer nav" }] };
  const planned = await sidebar({ workers: [worker("nav")], shared });
  assert.deepEqual(planned.slots("nav"), [t.muted, ahead, ahead, ahead, ahead]);
  const said = await sidebar({ workers: [worker("nav", { labels: { "tc.step": "build,review" } })], shared });
  assert.deepEqual(said.slots("nav"), [done, done, t.muted, ahead, ahead]);
});

test("resting on an agent shows its task, steps, last words, what it did today and how full it is", async () => {
  const screen = { code: 0, stdout: "● Bash(ls)\n  ⎿  a\n\n● The nav waits now.\n  Next is its test.\n\n> \n" }, at = Date.now();
  const log = [{ id: "e1", at, kind: "shipped", title: "The nav has a test", by: "nav", links: [] }, { id: "e2", at, kind: "decided", title: "Someone else's", by: "menu", links: [] }];
  const page = await sidebar({ workers: [worker("nav", { status: "working", report: { msg: "Writing the nav's test" }, labels: { ctx: "39% 156K/400K", model: "Opus 5.5", effort: "high" } })], log, reads: { nav: screen }, shared: { "tc.docs.plans": [{ address: "nav", path: "/p.md", title: "A calmer nav" }] }, folders: { nav: { added: "+3" } } });
  page.rest("nav"); await page.settle(); page.away("nav");
  const words = text(page.rest("nav"));
  for (const says of [
    "A calmer nav",
    "+3not committed",
    "NowWriting the nav's test", "Last saidThe nav waits now. Next is its test.", "LatelyThe nav has a test",
    "Context 39% full",
    "Opus · high",
  ]) assert.ok(words.includes(says), `${says} in ${words}`);
  assert.ok(!words.includes("Someone else's"));
  page.row("agent-nav"); await page.settle();
  assert.equal(page.asked.filter(([verb]) => verb === "read").length, 2, "one at work is read once an opening");
});

test("a card leads with what the agent is for: its label, else its plan, and its own name where neither says", async () => {
  const plans = { shared: { "tc.docs.plans": [{ address: "nav", path: "/p.md", title: "A calmer nav" }] } }, head = async (labels, more = {}) => text(find((await sidebar({ workers: [worker("nav", { labels })], ...more })).rest("nav"), "card-head-nav"));
  assert.equal(await head({ "tc.goal": "The nav holds still\nwhile you scroll" }, plans), "navIdleThe nav holds still while you scroll");
  assert.equal(await head({}, plans), "navIdleA calmer nav");
  assert.equal(await head({}), "navIdle");
});

test("a terminal that can't be read leaves its last words out of the card", async () => {
  const page = await sidebar({ workers: [worker("nav")], reads: {} });
  page.rest("nav"); await page.settle();
  assert.ok(!text(page.rest("nav")).includes("Last said"));
});

test("HQ's row is drawn like the rows under it, with what shipped today where they have their steps", async () => {
  const now = Date.now(), shipped = (id, more = {}) => ({ id, at: now, kind: "shipped", title: id, by: "nav", links: [], ...more });
  const log = [shipped("a"), shipped("b"), shipped("c", { kind: "decided" }), shipped("d", { at: now - 48 * 3600_000 })];
  const terminals = [{ ...hq, report: { msg: "Two building" }, labels: { "tc.agent": "hq", ctx: "20% 80K/400K" } }, worker("nav", { report: { msg: "Done" } })], shared = { "tc.side.holding": "until 3:40pm" };
  const { row, rest } = await sidebar({ log, terminals, shared, width: 430 });
  assert.equal(text(row("status-hq")), "Two building2 shipped today");
  assert.equal(text(row("hq-holding")), "Holding new work until 3:40pm");
  assert.ok(!text(row("agent-hq")).includes("20%"));
  assert.match(text(rest("hq")), /Context 20% full/);
  const look = (id) => ["px", "pt", "pb", "rounded", "bg", "mb"].map((name) => style(row(`agent-${id}`), name));
  assert.deepEqual(look("hq"), look("nav"));

  const at = async (width) => { const page = await sidebar({ log, terminals, shared, width }); return ["hq-shipped", "hq-holding"].map((id) => page.row(id) && text(page.row(id))); };
  assert.deepEqual([await at(300), await at(240), await at(160)], [["2 shipped", "Holding new work until 3:40pm"], ["2 shipped", "Holding until 3:40pm"], [null, "until 3:40pm"]], "each is said shorter before it's cut");
  assert.equal((await sidebar({ log, terminals })).row("hq-holding"), null);
  const asks = await sidebar({ log, terminals: [{ ...terminals[0], status: "blocked", report: { msg: "Push both to main now?" } }], width: 240, agents: [{ address: "hq", status: "blocked", pane: "p1", tab: "t1", space: "s1", space_name: "app", tab_name: "1", title: "", program: claude, seq: 1, pinned: false, focused: false }] });
  assert.equal(text(asks.row("status-hq")), "Push both to main now?", "and it goes before it cuts what HQ asks you");

  const plain = await sidebar({ log, shared, terminals: [{ ...hq, labels: {} }] });
  assert.deepEqual([plain.row("hq-shipped"), plain.row("hq-holding")], [null, null], "a session that isn't HQ has neither");
});

const PR = (branch, review) => ({ number: 41, title: "feat: x", url: "https://pr/41", branch, review, ci: "passed", at: Date.now() });
// Which of `names` have a row, or the heading over the idle ones.
const listed = (row, names) => names.filter((name) => row(`agent-${name}`) ?? row(`helper-hq-${name}`)), IDLE = "agent-section-status-idle";

test("Idle folds every row it has, and its heading says how many of them are unfinished", async () => {
  const names = ["lines", "both", "side", "draft", "plain", "live"], folded = { "idle.open": "false" };
  const some = await sidebar({ workers: names.map((name) => worker(name)), prs: [PR("draft", "draft")], pushes: [push("live", "passed"), push("side", "passed", { main: false, branch: "side" })], folders: { lines: { added: "+9" }, both: { added: "+9", ahead: 3 } }, localStorageMore: folded });
  assert.deepEqual(listed(some.row, names), []);
  assert.equal(text(some.row(IDLE)), "Idle64unfinished");
  assert.doesNotMatch(text(some.row(IDLE)), /Close/);

  const press = () => { some.row(IDLE).handlers.on_click(null, some.cx); for (let i = 0; i < 3; i++) some.fire(); };
  press();
  assert.deepEqual([listed(some.row, names), text(some.row(IDLE))], [names, "Idle6"], "open, each row says it itself");
  press();
  assert.deepEqual(listed(some.row, names), []);

  const every = await sidebar({ workers: ["lines", "both"].map((name) => worker(name)), folders: { lines: { added: "+9" }, both: { added: "+9", ahead: 3 } }, localStorageMore: folded });
  assert.deepEqual([listed(every.row, names), text(every.row(IDLE))], [[], "Idle2unfinished"]);
  const none = await sidebar({ workers: ["plain", "live"].map((name) => worker(name)), pushes: [push("live", "passed")], localStorageMore: folded });
  assert.deepEqual([listed(none.row, names), text(none.row(IDLE))], [[], "Idle2"]);
});

test("a helper with work left counts on Idle's heading too", async () => {
  const lead = { address: "lead", status: "idle", pane: "p2", tab: "t2", space: "s1", space_name: "app", tab_name: "2", title: "", program: claude, seq: 2, pinned: false, focused: false };
  const { row } = await sidebar({ agents: [lead, { ...lead, address: "own", tab: "t3", seq: 3, status: "working" }], terminals: [worker("lead", { parent: null }), worker("own", { parent: null, status: "working" }), worker("kid", { parent: "lead" })], workers: [worker("lead", { parent: null }), worker("kid", { parent: "lead" })], folders: { kid: { added: "+2" } }, localStorageMore: { "idle.open": "false" } });
  assert.deepEqual([row("agent-lead"), row("helper-lead-kid")], [null, null]);
  assert.equal(text(row(IDLE)), "Idle21unfinished");
});

test("a helper that hasn't said how it is yet counts as idle, and so does its work", async () => {
  const lead = { address: "lead", status: "idle", pane: "p2", tab: "t2", space: "s1", space_name: "app", tab_name: "2", title: "", program: claude, seq: 2, pinned: false, focused: false };
  const { row } = await sidebar({ agents: [lead, { ...lead, address: "own", tab: "t3", seq: 3, status: "working" }], workers: [worker("lead", { parent: null }), worker("own", { parent: null, status: "working" }), worker("kid", { parent: "lead", status: null })], folders: { kid: { added: "+2" } }, localStorageMore: { "idle.open": "false" } });
  assert.equal(text(row(IDLE)), "Idle21unfinished");
});

test("a branch merged since its push, and a tag on a commit main has, are finished", async () => {
  const at = Date.now(), side = push("side", "passed", { main: false, branch: "side", pushed: at - 9e5, at: at - 6e5 }), tag = push("live", "passed", { main: false, branch: "v2" });
  const heading = async (more) => text((await sidebar({ workers: ["side", "live"].map((name) => worker(name)), localStorageMore: { "idle.open": "false" }, ...more })).row(IDLE));
  assert.equal(await heading({ pushes: [tag, side, push("live", "passed")], merged: [{ branch: "side", at: at - 3e5, title: "side", url: "https://pr/1" }] }), "Idle2");
  assert.equal(await heading({ pushes: [side, push("live", "passed")], merged: [{ branch: "side", at: at - 2e6, title: "side", url: "https://pr/1" }] }), "Idle21unfinished", "pushed again after that merge");
});

test("the card on Idle's folded heading leads with the unfinished ones and says what each has left", async () => {
  const at = { side: { }, lines: { added: "+9", ahead: 3 }, ahead: { ahead: 3 } };
  const { restOn } = await sidebar({ workers: ["plain", "lines", "ahead", "side", "draft"].map((name) => worker(name)), prs: [PR("draft", "draft")], pushes: [push("side", "passed", { main: false, branch: "side" })], folders: at, localStorageMore: { "idle.open": "false" } });
  const says = text(restOn(IDLE));
  assert.match(says, /^Idle54unfinished/);
  for (const words of ["linesNot committed", "ahead3 commits to push", "sideNot merged", "draft#41 draft"]) assert.ok(says.includes(words), `${words} in ${says}`);
  assert.ok(says.indexOf("plain") > says.indexOf("draft#41"), says);

  const many = Array.from({ length: 12 }, (_, i) => `w${i}`), long = await sidebar({ workers: many.map((name) => worker(name)), folders: Object.fromEntries(many.slice(2).map((name) => [name, { added: "+1" }])), localStorageMore: { "idle.open": "false" } });
  assert.match(text(long.restOn(IDLE)), /and 4 more, 2 unfinished$/);
});

test("a sidebar with no room beside Close finished leaves the unfinished to the card", async () => {
  const { side, row, restOn } = await sidebar({ width: 268, workers: ["plain", "lines"].map((name) => worker(name)), folders: { lines: { added: "+3" } }, localStorageMore: { "idle.open": "false" } });
  assert.equal(text(row(IDLE)), "Idle21unfinished");
  side.agents.finished.idle = [{ address: "plain", why: null }];
  side.agents.finished.look = () => {};
  assert.equal(text(row(IDLE)), "Idle2Close finished");
  assert.match(text(restOn(IDLE)), /^Idle21unfinished/);

  // Digits all draw as wide as each other there, and a 1 is narrow in the letters' own font.
  const names = Array.from({ length: 12 }, (_, i) => `w${i}`), ones = (width) => sidebar({ width, workers: names.map((name) => worker(name)), folders: Object.fromEntries(names.slice(1).map((name) => [name, { added: "+1" }])), localStorageMore: { "idle.open": "false" } });
  const least = async () => { for (let width = 260; ; width++) { const { side, row } = await ones(width); side.agents.finished.idle = [{ address: "w0", why: null }]; side.agents.finished.look = () => {}; if (/unfinished/.test(text(row(IDLE)))) return width; } };
  assert.ok(await least() >= 306, "the words come only once they fit");
});

const READY = "Ready to push", WAITING = "agent-section-status-waiting";
// One that ended a turn, and its pull request.
const rested = (name, more = {}) => worker(name, { turn: 1, ...more }), pull = (review) => ({ number: 41, title: "feat: x", url: "https://pr/41", branch: "nav", review, ci: "passed", at: Date.now() });
test("a session whose turn is over and whose commits only wait to be pushed says so, under Waiting and past Build", async () => {
  const t = theme(), { row, markOf, slots } = await sidebar({ workers: [rested("nav", { report: { msg: "The nav holds still now" } }), worker("plain")], folders: { nav: { ahead: 3 } } });
  assert.deepEqual([text(row(WAITING)), text(row("agent-section-status-idle"))], ["Waiting1", "Idle1"]);
  assert.equal(text(row("status-nav")), READY);
  assert.equal(markOf("nav")[0], "mods/tc-side/circle-dashed.svg");
  assert.equal(text(row("mark-nav")), "To ship");
  assert.equal(slots("nav")[1], done, "Build is behind it");
  assert.equal(slots("nav")[4], stateColor(t, "waiting"));
  const working = await sidebar({ workers: [rested("nav", { status: "working" })], folders: { nav: { ahead: 3 } } });
  assert.equal(text(working.row("mark-nav")), "Build2 of 5", "one at work again is back to building");
});

test("only a session at rest, with nothing loose and nothing sooner in the way, is ready to push", async () => {
  const says = async (more = {}, k = {}) => { const { row } = await sidebar({ workers: [rested("nav", k)], width: 280, folders: { nav: { ahead: 3 } }, ...more }), line = row("status-nav"); return [Boolean(row(WAITING)), Boolean(line) && text(line).startsWith(READY)]; };
  const yes = [true, true], no = [false, false];
  assert.deepEqual(await says(), yes);
  assert.deepEqual(await says({}, { status: "done" }), yes);
  assert.deepEqual(await says({}, { status: "working" }), no);
  assert.deepEqual(await says({}, { status: "blocked" }), no, "it asks you something first");
  assert.deepEqual(await says({}, { turn: 0 }), no, "one just opened on commits that were there made none of them");
  assert.deepEqual(await says({ folders: { nav: { ahead: 3, added: "+4" } } }), no, "stopped partway");
  assert.deepEqual(await says({ folders: { nav: { ahead: 3, loose: true } } }), no, "a changed picture has no lines");
  assert.deepEqual(await says({ folders: {} }), no, "no commits");
  assert.deepEqual(await says({ folders: {}, prs: [pull("draft")] }), no, "a draft has them on GitHub");
  assert.deepEqual(await says({ prs: [pull("draft")] }), yes, "and one with newer commits waits for those");
  assert.deepEqual(await says({ prs: [pull("open")] }), [true, false], "a review is what it waits on");
  assert.deepEqual(await says({ prs: [pull("changes")] }), no);
});

test("ready to push shows the same wherever a session does: under its parent, by space, folded, on Home and on its tab", async () => {
  const at = (address, status) => ({ address, status, pane: `p-${address}`, tab: `t-${address}`, space: "s1", space_name: "app", tab_name: "2", title: "", program: claude, seq: 2, pinned: false, focused: false });
  const workers = [rested("lead", { parent: null, status: "working" }), rested("kid", { parent: "lead" }), rested("own", { parent: null })], agents = [at("lead", "working"), at("own", "idle")], folders = { kid: { ahead: 1 }, own: { ahead: 2 } };
  const page = await sidebar({ terminals: workers, workers, agents, folders });
  assert.deepEqual(["kid", "own"].map((id) => text(page.row(`status-${id}`))), [READY, READY], "a session of your own needs no HQ");
  assert.equal(page.side.agents.counts(page.side.agents.arrange()).waiting, 2, "on the folded sidebar");
  assert.deepEqual(page.side.agents.forHome().filter(({ address }) => address === "own").map(({ state, says }) => [state, says]), [["waiting", READY]]);
  assert.deepEqual(page.side.agents.tabMarks(), { own: "waiting" });
  const bySpace = await sidebar({ terminals: workers, workers, agents, folders, shared: { "agents.sort": "grouped" } });
  assert.deepEqual([bySpace.row(WAITING), text(bySpace.row("status-own"))], [null, READY]);
});

test("a session with something to push says what HQ holds it for, and that it needs your yes when that's what it is", async () => {
  const says = async (held, folders = { nav: { ahead: 3 } }, k = {}) => { const page = await sidebar({ workers: [rested("nav", k)], folders, shared: { "tc.side.held": held } }), line = page.row("status-nav"); return line && text(line); };
  assert.equal(await says({ nav: "you" }), "Needs your yes");
  assert.equal(await says({ nav: "Waits for the invoice export" }), "Waits for the invoice export");
  assert.equal(await says({ other: "you" }), READY, "another session's hold isn't its own");
  assert.equal(await says({ nav: "you" }, { nav: { ahead: 3 } }, { status: "working", report: { msg: "Fixing the last nit" } }), "Fixing the last nit", "one back at work isn't held");
});

test("a status line starts with a capital, and a name in it keeps its own", async () => {
  const says = async (msg) => text((await sidebar({ workers: [rested("nav", { status: "working", report: { msg } })] })).row("status-nav"));
  assert.equal(await says("review confirmed 6 problems"), "Review confirmed 6 problems");
  for (const [msg, shown] of [["testing", "Testing"], ["re-running the tests", "Re-running the tests"], ["don't merge yet", "Don't merge yet"], ["a last look at the menu", "A last look at the menu"]]) assert.equal(await says(msg), shown);
  for (const msg of ["hc went quiet", "iPhone sizes next", "gist.js reads it now", "pnpm is installing"]) assert.equal(await says(msg), msg);
});

test("what was in the folder before a session's first turn doesn't put it at Build", async () => {
  const step = async (at, k) => { const mark = (await sidebar({ workers: [rested("nav", k)], folders: { nav: at } })).row("mark-nav"); return mark && text(mark); };
  for (const at of [{ added: "+3" }, { ahead: 2 }]) {
    for (const status of ["idle", null]) assert.doesNotMatch(await step(at, { turn: 0, status }) ?? "", /Build/, `${status}`);
    assert.equal(await step(at, { turn: 0, status: "working" }), "Build2 of 5", "its first turn can have made them");
  }
  assert.equal(await step({ added: "+3" }, {}), "Build2 of 5");
});

test("a changed picture, which has no lines, is work left like any other change", async () => {
  for (const at of [{ loose: true }, { loose: true, ahead: 3 }]) {
    const { row, rest } = await sidebar({ workers: [rested("nav")], folders: { nav: at } });
    assert.deepEqual([text(row("agent-section-status-idle")), text(row("mark-nav"))], ["Idle1", "Build2 of 5"]);
    assert.match(text(rest("nav")), /not committed/);
  }
});

test("a draft with newer commits to push is at the last step, as its words say", async () => {
  assert.equal(text((await sidebar({ workers: [rested("nav")], folders: { nav: { ahead: 3 } }, prs: [pull("draft")] })).row("mark-nav")), "To ship");
});

test("folding the agents keeps the work no agent has", async () => {
  const { row } = await sidebar({ workers: [worker("nav")], pushes: [push("gone", "failed")], localStorageMore: { "agents.folded": "true" } });
  assert.equal(row("agent-nav"), null);
  assert.ok(row(`work-push-${REPO}-main-gone`));
});

test("an agent's card opens its run on GitHub", async () => {
  const { cx, rest } = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "failed")] }), opened = [];
  cx.open_url = (url) => opened.push(url);
  find(rest("nav"), "fact-nav-0").handlers.on_click({}, cx);
  assert.deepEqual(opened, ["https://ci/nav"]);
});

test("a card that's up doesn't grow as its agent's words come late, and has them the next time", async () => {
  const reads = { nav: { code: 0, stdout: "● First thing." } }, { row, rest, away, settle } = await sidebar({ workers: [worker("nav", { status: "working" }), worker("menu")], reads }), card = () => text(row("agent-nav-inside"));
  rest("menu"); // Another's is up, so this one's is at once.
  const first = text(rest("nav"));
  await settle();
  assert.deepEqual([first.includes("Last said"), card()], [false, first]);
  away("nav"); reads.nav = { code: 0, stdout: "● Second thing." };
  assert.match(text(rest("nav")), /First thing/);
  await settle();
  assert.match(card(), /First thing/);
  away("nav"); rest("nav");
  assert.match(card(), /Second thing/, "one at work is read again each time");
});

test("an agent's words are read before anyone points at it, once each time it stops or starts, one terminal at a time", async () => {
  const workers = [worker("nav", { turn: 1 }), worker("menu", { turn: 1 }), worker("tabs", { turn: 1 })], reads = Object.fromEntries(["nav", "menu", "tabs"].map((id) => [id, { code: 0, stdout: `● ${id} is done.` }]));
  const { side, row, rest, settle, asked, cx } = await sidebar({ workers, reads }), looked = () => asked.filter(([verb]) => verb === "read").map(([, at]) => at).filter((at) => at !== "hq");
  cx.sleep = async () => {};
  const tick = async () => { row("agent-nav"); side.sections.work.ahead(cx); const now = looked().length; for (let i = 0; i < 12; i++) await settle(); return now; };
  assert.equal(await tick(), 0, "none before it settled");
  assert.deepEqual(looked().sort(), ["menu", "nav", "tabs"]);
  rest("menu");
  assert.match(text(rest("nav")), /nav is done/, "so it's there with the card");
  await tick(); await tick();
  assert.equal(looked().length, 3, "at rest, nothing is read again");
  host.state.terminals = host.state.terminals.map((k) => (k.address === "nav" ? { ...k, turn: 2 } : k)); reads.nav = { code: 1, stdout: "" };
  await tick();
  assert.deepEqual(looked().slice(3), ["nav"]);
  assert.match(text(rest("nav")), /nav is done/, "with nothing to read, it keeps what it had");
});

test("a step an agent moved past is done, and one it starts on after shipping isn't still shipped", async () => {
  const t = theme(), at = Math.max(Date.now() - 60_000, new Date().setHours(0, 0, 10, 0)), // Today, just past midnight too.
     nav = worker("nav", { labels: { "tc.step": "plan,build,review,uat" } });
  const log = entriesIn([[{ id: "a", closed: true, at: at - 5000, session: "s", sha: "abc", branch: "main", ahead: 0, title: "Nav is live", by: "nav", repo: "app" }, { id: "push-abc", push: "passed", at, since: at - 9000, session: "s", sha: "abc", branch: "main", by: "nav", repo: "app" }].map((one) => JSON.stringify({ ...one, at: new Date(one.at).toISOString(), ...(one.since && { since: new Date(one.since).toISOString() }) })).join("\n")]), { slots, row, side, cx } = await sidebar({ workers: [nav], log });
  assert.deepEqual(slots("nav"), Array(5).fill(t.finished));
  nav.labels["tc.step"] = "plan"; // The next task.
  side.render(cx);
  assert.equal(slots("nav")[0] === t.finished, false);
  assert.ok(row("steps-nav"));
  // And still, once the sidebar is loaded again.
  const kept = JSON.stringify([...side.sections.work.labels]), again = await sidebar({ workers: [nav], log, localStorageMore: { "work.labels": kept } });
  assert.equal(again.slots("nav")[0] === t.finished, false);
});

test("what an agent shipped still shows after midnight and after it did something else, until it's at work again", async () => {
  const t = theme(), DAY = 86_400_000, at = Date.now(), closed = (id, when, more) => ({ id, closed: true, at: when, session: "s", title: id, by: "nav", repo: "app", ...more });
  const live = [closed("a", at - DAY - 5000, { sha: "abc", branch: "main", ahead: 0 }), { id: "push-abc", push: "passed", at: at - DAY, since: at - DAY - 9000, session: "s", sha: "abc", branch: "main", by: "nav", repo: "app" }], read = { id: "doc", kind: "read", at: at - 1000, title: "What was tried", by: "nav", repo: "app" };
  const lines = (all) => entriesIn([all.map((one) => JSON.stringify({ ...one, at: new Date(one.at).toISOString(), ...(one.since && { since: new Date(one.since).toISOString() }) })).join("\n")]), of = async (log, more = {}) => (await sidebar({ workers: [worker("nav", { created_ms: at - 2 * DAY, ...more })], log: lines(log), localStorageMore: { "idle.open": "true" } })).slots("nav");
  assert.deepEqual([(await of(live)).at(-1), (await of([...live, read])).at(-1)], [t.finished, t.finished]);
  const home = async (log, more = {}) => (await sidebar({ workers: [worker("nav", { created_ms: at - 2 * DAY, ...more })], log: lines(log) })).side.agents.forHome().find((one) => one.address === "nav").finished?.title;
  assert.deepEqual([await home(live), await home([...live, read]), await home(live, { created_ms: at - 1000 })], ["a", "What was tried", undefined], "and Home's card says what that was");
  assert.equal((await of(live, { status: "working" })).at(-1), null, "on the next thing");
  assert.equal((await of(live, { created_ms: at - 1000 })).at(-1), null, "another had its name");
});

test("a pointer passing over rows reads no terminal, and one going between a row and its card reads once", async () => {
  const { row, rest, asked, cx } = await sidebar({ workers: [worker("nav"), worker("menu"), worker("tabs")] }), looks = () => asked.filter(([verb]) => verb === "read").length;
  for (const id of ["tabs", "menu", "tabs"]) { row(`row-agent-${id}`).handlers.on_hover(true, cx); row(`agent-${id}`); row(`row-agent-${id}`).handlers.on_hover(false, cx); }
  assert.equal(looks(), 0);
  const card = rest("nav");
  assert.equal(looks(), 1);
  row("row-agent-nav").handlers.on_hover(false, cx); card.handlers.on_hover(true, cx); row("agent-nav");
  card.handlers.on_hover(false, cx); row("row-agent-nav").handlers.on_hover(true, cx); row("agent-nav");
  assert.equal(looks(), 1);
});

test("while Herdr is loading, no agent's work shows as nobody's", async () => {
  const { row } = await sidebar({ workers: [worker("nav")], pushes: [push("gone", "failed")], machines: [{ name: null, layout: "loading" }] });
  assert.equal(row(`work-push-${REPO}-main-gone`), null);
});

test("an agent on a failed run keeps its × in sight while it's on it, and its own step has the working color, as has one that waits on it", async () => {
  const { stepState } = await loadMod("../shared/work-states.js"), { slots } = await sidebar({ workers: [worker("nav", { status: "working" })], pushes: [push("nav", "failed")] });
  assert.equal(slots("nav")[4], stateColor(theme(), "wrong"));
  assert.deepEqual(["waiting", "blocked", "idle"].map((status) => stepState(status, true)), ["working", "blocked", "wrong"]);
});

test("what a tab's card wants is read only while it's wanted, and at the next tick", async () => {
  const { MarkShare } = await loadMod("tc-side/home.js"), read = [];
  let wanted = null;
  host.reset();
  const share = new MarkShare(() => { read.push(wanted); return [wanted]; }, "tc.side.tab-agents", () => wanted);
  for (const [now, one] of [[1000, null], [1250, "a"], [1500, "a"], [1750, "b"], [2000, null], [2750, "b"]]) { wanted = one; share.tick(now); }
  assert.deepEqual(read, ["a", "b", "b"]);
});

test("the marks for the tabs are shared once a second at most, and only when one changed", async () => {
  const { MarkShare } = await loadMod("tc-side/home.js"), marks = [{ a: "wrong" }, { a: "wrong" }, null, {}], heard = [];
  let reads = 0;
  const share = new MarkShare(() => (reads++, marks.shift()));
  host.reset({ shared: new Proxy({}, { set: (to, key, value) => { heard.push(value); to[key] = value; return true; } }) });
  for (const now of [1000, 1500, 2000, 3000, 4000]) share.tick(now);
  assert.equal(reads, 4);
  assert.deepEqual(heard, [{ a: "wrong" }, {}], "and an unknown one leaves the last there");
});

test("work whose session has no name yet says whose else it is, or nothing", async () => {
  const { byline } = await loadMod("../shared/work-rows.js");
  assert.deepEqual([byline([null]), byline([null, "nav"]), byline(["nav", "hq"])], [null, "by nav", "shared by nav and HQ"]);
});

test("two cards drawn at once, as one takes the other's place, read each session only once", async () => {
  const { side } = await sidebar({}), { work } = side.sections, read = [], cx = { spawn: (task) => task() };
  work.read = (address) => read.push(address);
  const up = { address: "t1", status: "working" }, next = { address: "t2", status: "working" };
  work.said(up, cx, 1);
  for (let i = 0; i < 3; i++) { work.said(next, cx, 2); work.said(up, cx, 1); }
  assert.deepEqual(read, ["t1", "t2"]);
  work.said(up, cx, 3); assert.deepEqual(read, ["t1", "t2", "t1"], "and again the next time it opens");
});

test("the card says how long its agent has been on its step, and one that waits for you or has shipped doesn't", async () => {
  const now = Date.now(), label = { "tc.step": "build,review" }, on = (address, step, more) => [address, { step, ms: 6 * 60_000, from: null, known: true, at: now, ...more }];
  const kept = { on: [on("a", "review"), on("b", "review"), on("c", null)], past: {} };
  const { side, rest } = await sidebar({ workers: [worker("a", { status: "working", labels: label }), worker("b", { labels: label }), worker("c", { status: "working" })], pushes: [push("c", "passed")], localStorageMore: { "step.times": JSON.stringify(kept) } });
  const timeOf = (id) => { const card = find(rest(id), `time-${id}`); return card && text(card); };
  assert.match(timeOf("a"), /^Review for 6m, usually \d+ to \d+m$/);
  assert.equal(timeOf("b"), null); assert.equal(timeOf("c"), null);
  side.sections.work.time(now + 5000); side.sections.work.time(now + 65_000);
  assert.equal(side.sections.work.times.on.get("a").step, "review"); assert.equal(side.sections.work.times.on.get("a").from, now + 5000);
  assert.equal(side.sections.work.times.on.get("b").from, null);
});

test("a card says a failed pull request beside a failed push, and CI still running on live work quietly", async () => {
  const pr = { number: 5, title: "Add tax", branch: "nav", review: "open", ci: "failed", url: "https://pr/5", at: Date.now() - 1000 };
  const both = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "failed")], prs: [pr] });
  assert.match(text(both.rest("nav")), /CI failed.*#5 CI failed/);
  const live = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "running")] });
  assert.equal(style(findAll(find(live.rest("nav"), "fact-nav-0"), (n) => n.kind === "svg")[0], "text_color"), theme().muted);
});

test("a step is only trusted once Git and GitHub have answered since the window came back", async () => {
  const { side, cx } = await sidebar({ workers: [worker("a", { status: "working" }), worker("b", { status: "working", cwd: "/code/both" }), worker("c", { status: "working", cwd: "/code/both", labels: { "tc.step": "plan" } })], folders: { a: { added: "+3" }, both: { added: "+3" } }, window: { visible: true } });
  const { work, pipeline } = side.sections, now = Date.now(), blind = (id) => work.times.on.get(id).blind;
  side.render(cx); work.time(now); assert.equal(blind("a"), true, "nothing has answered yet");
  pipeline.answered = now + 1000; work.time(now + 5000);
  assert.deepEqual([blind("a"), work.times.on.get("a").step, blind("b"), blind("c")], [false, "build", true, true], "and edits two agents share are neither's");
  host.state.window = { visible: false }; work.time(now + 10_000); assert.equal(blind("a"), true);
  host.state.window = { visible: true }; work.time(now + 15_000); assert.equal(blind("a"), true, "what it said before is old");
});
