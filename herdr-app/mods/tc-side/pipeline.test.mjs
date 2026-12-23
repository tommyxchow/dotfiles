import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, host, loadMod, find, style, text, theme, focus_handle, nested } from "../../test/fake-host.mjs";
const { dress } = await loadMod("../shared/look.js"), { done, next: ahead, skipped } = dress(theme()).look.steps;

const NOW = Date.parse("2026-12-19T12:00:00Z"), MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const REPO = "/code/app/.git";
const session = (name, folder = `/code/${name}`, since = NOW - 5 * HOUR) => ({ address: `t-${name}`, name, folder, since });
const folder = (checkout, more = {}) => ({ checkout, repo: REPO, branch: "topic", added: null, removed: null, ahead: 0, made: [], ...more });
const made = (...shas) => shas.map((sha) => [sha, (NOW - HOUR) / 1000]);
const push = (sha, state, minutes, more = {}) => ({ sha, branch: "main", title: `feat(app): add ${sha}`, state, from: "github.com/me/app", url: `https://ci/${sha}`, pushed: NOW - minutes * MIN, at: NOW - minutes * MIN, ...more });
const pr = (number, review, more = {}) => ({ number, title: `Title ${number}`, branch: `pr-${number}`, review, ci: "passed", url: `https://pr/${number}`, at: NOW - number * MIN, ...more });

const { STATES, newsOf, pipelineRows, stepsFor, wordsOf, countsOf, spelled } = await loadMod("tc-side/pipeline.js");
// Each row as "whose: words", or by what it is when it's no session's. With no folders given, one session sits in the repo with nothing to show.
const told = ({ folders = { "/code/idle": folder("/code/idle") }, sessions = Object.keys(folders).map((f) => session(f.split("/").at(-1), f)), pushes = [], prs = [], repos = { [REPO]: { pushes, prs } } }) =>
  pipelineRows({ folders, repos }, sessions, NOW);
const whoOf = (row) => row.whose?.map((at) => at.slice(2)).join(", ") || row.name;
const rows = (state) => told(state).map((row) => `${whoOf(row)}: ${wordsOf(row)}`);

test("the worst comes first, whatever order it was found in", () => {
  assert.deepEqual(rows({
    folders: { "/code/lines": folder("/code/lines", { added: "+88", removed: "−12" }), "/code/ahead": folder("/code/ahead", { ahead: 2 }) },
    pushes: [push("a", "running", 1), push("b", "passed", 5, { branch: "other" }), push("c", "failed", 9, { branch: "third" })],
    prs: [pr(1, "draft"), pr(2, "open"), pr(3, "approved"), pr(4, "changes"), pr(5, "rereview")],
  }), ["Add c: CI failed", "Title 4: #4 changes requested", "Title 3: #3 approved", "Add a: CI running", "Title 5: #5 waiting on re-review", "Title 2: #2 in review", "Title 1: #1 draft", "ahead: 2 to push", "lines: +88 −12", "Add b: CI passed"]);
});

test("a pull request's failed CI outranks its review, and a running one only shows with no review in yet", () => {
  const state = (review, ci) => wordsOf(told({ prs: [pr(1, review, { ci })] })[0]);
  assert.deepEqual([state("approved", "failed"), state("approved", "stopped"), state("changes", "running"), state("approved", "running"), state("open", "running"), state("open", null), state("rereview", "failed"), state("rereview", "running")], ["#1 CI failed", "#1 CI cancelled", "#1 changes requested", "#1 approved", "#1 CI running", "#1 in review", "#1 CI failed", "#1 CI running"]);
});

test("a push belongs to the session that made its commit", () => {
  const folders = { "/code/nav": folder("/code/nav", { made: made("a") }), "/code/other": folder("/code/other") };
  assert.deepEqual(rows({ folders, pushes: [push("a", "running", 1), push("b", "running", 2)] }), ["nav: CI running", "Add b: CI running"]);
  // Git can't say which session in a checkout it was, so each that had started by then is named.
  const at = (since) => session(`from-${since}`, "/code/nav", NOW - since * MIN);
  assert.deepEqual(rows({ folders, sessions: [at(300), at(90), at(10)], pushes: [push("a", "running", 1)] }), ["from-90, from-300: CI running"]);
  assert.deepEqual(rows({ folders, sessions: [at(10)], pushes: [push("a", "running", 1)] }), ["Add a: CI running"]);
});

test("a passed push shows for an hour and only the newest on its branch; a failed one until a later one passes", () => {
  assert.deepEqual(rows({ pushes: [push("a", "passed", 59)] }), ["Add a: CI passed"]);
  assert.deepEqual(rows({ pushes: [push("a", "passed", 60)] }), []);
  assert.deepEqual(rows({ pushes: [push("b", "passed", 5), push("a", "passed", 9)] }), ["Add b: CI passed"]);
  assert.deepEqual(rows({ pushes: [push("b", "passed", 90), push("a", "failed", 95)] }), [], "fixed, though the fix is no longer shown");
  assert.deepEqual(rows({ pushes: [push("b", "passed", 90), push("a", "failed", 95, { nightly: true })] }), ["Add a: CI failed"], "but a nightly run's failure, since a push may not run what failed there");
  assert.deepEqual(rows({ pushes: [push("b", "running", 1), push("a", "failed", 9)] }), ["Add a: CI failed", "Add b: CI running"]);
  assert.deepEqual(rows({ pushes: [push("b", "passed", 1, { branch: "other" }), push("a", "failed", 9)] }), ["Add a: CI failed", "Add b: CI passed"]);
  assert.deepEqual(rows({ pushes: [push("a", "failed", 7 * DAY / MIN)] }), []);
  assert.deepEqual(rows({ pushes: [push("b", "passed", 1), push("a", "running", 2)] }), ["Add a: CI running", "Add b: CI passed"]);
});

test("a run cancelled because a newer push took its place isn't shown, and one cancelled on its own is", () => {
  assert.deepEqual(rows({ pushes: [push("b", "running", 1), push("a", "stopped", 2)] }), ["Add b: CI running"]);
  assert.deepEqual(rows({ pushes: [push("a", "stopped", 2)] }), ["Add a: CI cancelled"]);
});

test("one session's work is one row, its worst state, with the rest on hover", () => {
  const [row, ...more] = told({ folders: { "/code/nav": folder("/code/nav", { made: made("a"), ahead: 1, added: "+3" }) }, pushes: [push("a", "failed", 5)] });
  assert.equal(more.length, 0);
  assert.equal(`${whoOf(row)}: ${wordsOf(row)}`, "nav: CI failed");
  assert.deepEqual([row, ...row.also].map(spelled), ["CI failed", "1 commit to push", "not committed"]);
  // Passed is the one state that says less than work still here.
  assert.deepEqual(rows({ folders: { "/code/nav": folder("/code/nav", { made: made("a"), added: "+3" }) }, pushes: [push("a", "passed", 5)] }), ["nav: +3"]);
});

test("a checkout's lines read in full where there's room, and short in its row", () => {
  const says = (more) => { const [row] = told({ folders: { "/code/nav": folder("/code/nav", more) } }); const { added, removed } = countsOf(row); return [wordsOf(row), row.state === "lines" ? [added, removed].filter(Boolean).join(" ") : spelled(row)]; };
  assert.deepEqual(says({ added: "+12K", removed: "−40", lines: [12345, 40] }), ["+12K −40", "+12,345 −40"]);
  assert.deepEqual(says({ added: "+1", lines: [1, 0] }), ["+1", "+1"]);
  assert.deepEqual(says({ removed: "−1.2K", lines: [0, 1204] }), ["−1.2K", "−1,204"]);
  assert.deepEqual(says({ added: "+12.3k", removed: "−1" }), ["+12.3k −1", "+12.3k −1"], "one kept from before the exact counts");
  assert.deepEqual(says({ ahead: 1204 }), ["1,204 to push", "1,204 commits to push"]);
});

test("a session's own fix takes the place of the push that failed", () => {
  const folders = { "/code/nav": folder("/code/nav", { made: made("b", "a") }) };
  assert.deepEqual(rows({ folders, pushes: [push("b", "running", 1), push("a", "failed", 9)] }), ["nav: CI running"]);
  assert.deepEqual(told({ folders, pushes: [push("b", "running", 1), push("a", "failed", 9)] })[0].also, []);
  // A run stopped for a newer push of someone else's is over, and so is what the session pushed before it.
  assert.deepEqual(rows({ folders, pushes: [push("c", "running", 1), push("b", "stopped", 5), push("a", "failed", 9)] }), ["Add c: CI running"]);
});

test("a pull request stands for its branch's pushes, and belongs to the session on that branch", () => {
  const folders = { "/code/nav": folder("/code/nav", { branch: "pr-7", made: made("a"), ahead: 2 }) };
  assert.deepEqual(rows({ folders, prs: [pr(7, "open")], pushes: [push("a", "failed", 1, { branch: "pr-7" })] }), ["nav: #7 in review"]);
});

test("a fork's push of the same commit is its own work, not the session's that made it in the source repo", () => {
  const FORK = "/code/fork/.git", folders = { "/code/app": folder("/code/app", { made: made("a") }), "/code/fork": folder("/code/fork", { repo: FORK }) };
  const repos = { [REPO]: { pushes: [push("a", "failed", 9)] }, [FORK]: { pushes: [push("a", "passed", 5)] } };
  assert.deepEqual(rows({ folders, repos }), ["app: CI failed", "Add a: CI passed"]);
  // Each repo's own session has its own, whichever was looked in first.
  folders["/code/fork"].made = made("a");
  assert.deepEqual(rows({ folders, repos }), ["app: CI failed", "fork: CI passed"]);
  assert.deepEqual(rows({ folders, repos, sessions: [session("fork"), session("app")] }), ["app: CI failed", "fork: CI passed"]);
});

test("a repo cloned through an SSH alias and by its address is one repo, so its push has the session that made it", () => {
  const folders = { "/code/app": folder("/code/app", { repo: "github.com/me/app", made: made("a") }), "/code/app2": folder("/code/app2", { repo: "work/me/app" }) };
  const pushes = [push("a", "failed", 9)], [row, ...more] = told({ folders, repos: { "github.com/me/app": { pushes }, "work/me/app": { pushes } } });
  assert.deepEqual([whoOf(row), more], ["app", []]);
  // The log hears of it once, from the one with that session, whichever GitHub answered for first.
  for (const order of [["github.com/me/app", "work/me/app"], ["work/me/app", "github.com/me/app"]]) {
    const news = newsOf({ folders, repos: Object.fromEntries(order.map((repo) => [repo, { pushes }])) }, [session("app"), session("app2")], NOW);
    assert.deepEqual(news.map((one) => [one.folder, one.args.at(-1)]), [["/code/app", "--by=app"]]);
  }
});

test("a branch of the same name in another repo isn't the pull request's", () => {
  const folders = { "/code/nav": folder("/code/nav", { branch: "pr-7" }), "/code/docs": folder("/code/docs", { branch: "main", repo: "/code/docs/.git" }) };
  const repos = { [REPO]: { prs: [] }, "/code/docs/.git": { prs: [pr(7, "open")] } };
  assert.deepEqual(rows({ folders, repos }), ["Title 7: #7 in review"]);
});

test("a row goes by what the work is, its title without the kind of change, or the folder it's still in", () => {
  const names = (state) => told(state).map(({ name }) => name), folders = { "/code/nav": folder("/code/nav", { branch: "pr-7", ahead: 1 }) };
  assert.deepEqual(names({ folders }), ["nav"]);
  assert.deepEqual(names({ folders, prs: [pr(7, "open", { title: "fix(nav)!: keep the links" })] }), ["Keep the links"]);
});

test("two sessions in one checkout share its lines and it's either's, the newest first, and nothing shows for a repo with no session", () => {
  const folders = { "/code/nav": folder("/code/nav", { added: "+3" }), "/code/nav/src": folder("/code/nav", { added: "+3" }) };
  assert.deepEqual(rows({ folders, sessions: [session("old", "/code/nav", 1), session("new", "/code/nav/src", 2)] }), ["new, old: +3"]);
  assert.deepEqual(rows({ folders, sessions: [], pushes: [push("a", "failed", 1)], prs: [pr(1, "open")] }), []);
  assert.deepEqual(rows({ folders: { "/home": null, "/broken": { error: "git" } } }), [], "a folder outside git");
});

// ---- in the sidebar

test("the activity log hears of each push CI is done with and each merged pull request, oldest first, with whose it likely is", () => {
  const folders = { "/code/nav": folder("/code/nav", { made: made("a") }), "/code/menu": folder("/code/menu", { branch: "menu" }) }, sessions = [session("nav"), session("menu")];
  const merged = [{ title: "feat: the menu", about: "It opens.", branch: "menu", url: "https://pr/9", at: NOW - 90 * MIN }, { title: "Old", branch: "x", url: "https://pr/1", at: NOW - 8 * DAY }];
  const news = newsOf({ folders, repos: { [REPO]: { pushes: [push("a", "failed", 30), push("b", "running", 5), push("c", "passed", 60), push("d", "stopped", 70), push("e", "passed", 9 * 24 * 60)], merged }, "/elsewhere": { pushes: [push("z", "failed", 1)] } } }, sessions, NOW);
  assert.deepEqual(news.map((one) => one.key), ["https://pr/9", "github.com/me/app c main passed", "github.com/me/app a main failed"]);
  const said = (args, name) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1) ?? args[args.indexOf(name) + 1];
  assert.deepEqual(news.map(({ args }) => [args[0], said(args, "--by"), said(args, "--branch")]), [["merged", "menu", "menu"], ["pushed", "", "main"], ["pushed", "nav", "main"]]);
  assert.deepEqual(news[2].args.slice(0, 2), ["pushed", "failed"]);
  assert.deepEqual([news[0].args[1], said(news[0].args, "--more"), said(news[0].args, "--title"), said(news[0].args, "--at"), news[0].folder], ["https://pr/9", "It opens.", "feat: the menu", String(NOW - 90 * MIN), "/code/nav"]);
});

const claude = { name: "Claude Code", key: "claude", agent: true };
const nav = { address: "t2", name: "nav", state: "live", status: "working", program: claude, cwd: "/code/nav", created_ms: 1 };
const answer = (pushes, more = {}) => ({ code: 0, stderr: "", stdout: JSON.stringify({ folders: { "/code/nav": folder("/code/nav", { made: [["a", Date.now() / 1000]], ...more }) }, repos: { [REPO]: pushes ? { pushes, prs: [] } : { error: "gh: offline" } } }) });
const fresh = (sha, state) => push(sha, state, 0, { at: Date.now() });

// What the sidebar asks GitHub for besides, the pull requests to review, gets no answer here (reviews.test.mjs has it).
const notReviews = (run) => async (command, args) => (args[0].endsWith("/reviews.mjs") ? new Promise(() => {}) : run(command, args));

async function sidebar(exec, { width = 362, ...state } = {}) {
  const asked = [], timers = [], tasks = [];
  host.reset({ props: { part: "agents" }, sidebarWidth: width, terminals: [nav], exec: notReviews(async (command, args) => { asked.push(args.slice(1)); return exec(); }), ...state });
  const cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every: (ms, fn) => timers.push([ms, fn]), after() {} }, notify() {}, stop_propagation() {}, opened: [], open_url: (url) => cx.opened.push(url), sleep: () => new Promise(() => {}), spawn: (fn) => { tasks.push(fn(cx)); } };
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide();
  side.init(null, cx);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  await settle();
  return { side, cx, asked, settle, draw: () => side.render(cx), row: (id) => find(side.render(cx), id), minute: () => timers.filter(([ms]) => ms === 60_000).forEach(([, fn]) => fn(cx)) };
}

test("a title or a name that starts with a dash reaches the log as words", () => {
  const news = newsOf({ folders: { "/code/nav": folder("/code/nav") }, repos: { [REPO]: { pushes: [{ ...push("a", "failed", 5), title: "- drop the nav" }], merged: [{ url: "https://pr/9", title: "-x", branch: "topic", at: NOW }] } } }, [{ name: "-n", folder: "/code/nav", since: 0 }], NOW);
  for (const { args } of news) {
    assert.ok(args.some((arg) => arg.startsWith("--title=-")), args.join(" "));
    assert.ok(args.some((arg) => arg.startsWith("--by=")) && !args.includes("--by"));
  }
  assert.equal(news.length, 2);
});

test("work of a session with no row of its own has one after the agents, and a click opens the run, or the session while the work is only here", async () => {
  const { row, cx } = await sidebar(() => answer([fresh("a", "failed")]));
  assert.equal(text(row("work-push-/code/app/.git-main-a")), "Add aCI failed");
  row("work-push-/code/app/.git-main-a").handlers.on_click({}, cx);
  assert.deepEqual(cx.opened, ["https://ci/a"]);

  const local = await sidebar(() => answer([], { ahead: 1 }));
  local.row("work-to-push-/code/nav").handlers.on_click({}, local.cx);
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "t2" }]);
});

test("with no agents, or nothing on its way out, there is no section", async () => {
  assert.equal((await sidebar(() => answer([]))).row("section-pushes"), null);
  const { row, asked } = await sidebar(() => answer([fresh("a", "failed")]), { terminals: [] });
  assert.equal(row("section-pushes"), null);
  assert.deepEqual(asked, [], "and nothing is looked up");
});

test("with no agents, dropping what an earlier run found doesn't ask for a redraw in the middle of a draw", async () => {
  const found = { folders: { "/code/nav": folder("/code/nav", { added: "+3" }) }, repos: {} };
  const { side, cx, settle } = await sidebar(() => answer([]), { terminals: [], machines: [{ name: null, layout: "loading" }], localStorage: { pipeline: JSON.stringify(found) } });
  let drawing = false, asked = 0;
  cx.notify = () => { if (drawing) throw new Error("cx.notify() is not allowed during the render phase"); asked++; };
  host.state.machines = [{ name: null, layout: "ready" }];
  const errors = [], { spawn } = cx;
  cx.spawn = (fn) => spawn((cx) => Promise.resolve(fn(cx)).catch((err) => errors.push(err.message)));
  drawing = true; side.render(cx); drawing = false;
  await settle();
  assert.deepEqual([errors, asked > 0], [[], true]);
});

test("the folded sidebar counts a push with no agent's row only when its CI failed", async () => {
  for (const [state, says] of [["failed", "1"], ["running", null], ["passed", null]]) {
    const { row } = await sidebar(() => answer([fresh("a", state)]), { width: 48 }), at = row({ failed: "count-wrong", running: "count-waiting", passed: "count-wrong" }[state]);
    assert.equal(at && text(at), says, state);
  }
});

const STEPS_SAY = "PlanBuildReviewUATTo ship";
// The words of the card that resting on a row opens, which are only there while the pointer is.
const rest = ({ side, row, cx }, id) => { row(`row-${id}`).handlers.on_hover(true, cx); for (const { cards } of [side.sections, side.agents]) cards.warm = Boolean(cards.on); return row(`${id}-inside`); };
const { stateColor } = await loadMod("../shared/work-states.js");
test("resting on a row shows whose work it could be, its whole title, its steps, and every state it is in", async () => {
  const page = await sidebar(() => answer([fresh("a", "failed")], { added: "+3" }));
  assert.equal(page.row("work-push-/code/app/.git-main-a").tip, undefined, "a tooltip would open over the card");
  assert.equal(text(rest(page, "work-push-/code/app/.git-main-a")), `Add aby nav${STEPS_SAY}CI failed+3not committed`);

  // No session's here.
  const other = await sidebar(() => answer([fresh("b", "failed")]));
  assert.equal(text(rest(other, "work-push-/code/app/.git-main-b")), `Add b${STEPS_SAY}CI failed`);
});

test("a row's steps fill up to the one it's at, and none is done that nothing says is", () => {
  const drawn = (row, more) => stepsFor(row, more).map(({ at }) => ({ done: "✓", now: "●", next: "○", skipped: "–" })[at]).join("");
  const at = (state, more = {}, known) => drawn({ state, ...more }, known);
  assert.deepEqual(["lines", "push", "running", "failed", "stopped", "passed"].map((state) => at(state)), ["–●––○", "–●––○", "–✓––●", "–✓––●", "–✓––●", "–✓––●"]);
  for (const state of ["passed", "checking", "failed", "stopped", "unrun"]) assert.equal(at(state, { main: true }), "–✓––✓", `live, whatever CI says: ${state}`);
  const pr = (state, ci = "passed") => at(state, { number: 7, ci });
  assert.deepEqual(["running", "failed", "draft", "open", "changes", "rereview", "approved"].map((state) => pr(state, state === "running" || state === "failed" ? state : "passed")), ["–✓●–○", "–✓●–○", "–✓●–○", "–✓●–○", "–✓●–○", "–✓●–○", "–✓✓–●"]);
  assert.equal(at("running", {}, { plan: true }), "✓✓––●");
});

test("what a session says of itself counts unless GitHub says something worse, or later", () => {
  const drawn = (row, more) => stepsFor(row, more)?.map(({ at }) => ({ done: "✓", now: "●", next: "○", skipped: "–" })[at]).join("");
  assert.equal(drawn({ state: "lines" }, { label: "build,review" }), "–✓●–○");
  assert.equal(drawn({ state: "failed" }, { label: "build,review" }), "–✓●–○", "a run on its own branch doesn't take it off its step");
  assert.equal(drawn({ state: "changes", number: 7 }, { label: "build,review,uat" }), "–✓●–○", "but someone who asked for changes does");
  assert.equal(drawn({ state: "open", number: 7 }, { label: "plan" }), "✓✓●–○", "it named that step and is past it");
  assert.equal(drawn({ state: "checking", main: true }, { label: "build,review" }), "–✓✓–✓", "pushed and live is shipped");
  assert.equal(drawn(null, { plan: true }), "●○––○");
  assert.equal(drawn(null, { plan: true, shipped: { live: "passed" } }), "✓✓––✓");
  assert.equal(drawn(null, { shipped: { live: "merged" } }), "–✓––✓");
  assert.equal(drawn(null, { shipped: {} }), "––––✓", "one written by hand says only that it shipped");
  assert.equal(drawn(null, { label: "plan,build,review,uat", shipped: { live: "passed" } }), "✓✓✓✓✓");
  assert.equal(drawn(null), undefined, "nothing is known, so there's no bar");
});

test("what CI came to is on the last step in words, and says so where a merge waits on it", () => {
  const ci = (row, more) => stepsFor(row, more).at(-1).ci?.says ?? null;
  assert.deepEqual([ci({ state: "passed", main: true }), ci({ state: "checking", main: true }), ci({ state: "failed", main: true, where: ["Windows"] }), ci({ state: "failed", main: true, where: ["Mac", "Windows"] }), ci({ state: "failed", main: true })], ["CI passed", "CI running", "CI failed on Windows", "CI failed on Mac and Windows", "CI failed"]);
  assert.deepEqual([["Mac"], ["Windows"], undefined].map((where) => ci({ state: "unrun", main: true, where })), ["GitHub had no Mac for CI", "GitHub had no Windows machine for CI", "GitHub had no machine for CI"]);
  assert.deepEqual([ci({ state: "approved", number: 7, ci: "running" }), ci({ state: "running", number: 7, ci: "running" }), ci({ state: "running" }), ci({ state: "approved", number: 7, ci: "passed" })], ["Waiting on GitHub for CI", "Waiting on GitHub for CI", "Waiting on GitHub for CI", "CI passed"]);
  assert.deepEqual([ci({ state: "lines" }), ci(null, { shipped: { live: "merged" } }), ci(null, { shipped: { live: "passed" } })], [null, null, "CI passed"]);
});

test("the card names each step under its mark, and one nobody has asked for is ahead like the rest", async () => {
  const id = "push-/code/app/.git-main-a", card = rest(await sidebar(() => answer([fresh("a", "failed")])), `work-${id}`), t = theme();
  const fill = (step) => { const mark = find(card, `step-${id}-${step}`); return mark && (style(mark, "bg") ?? style(mark, "border_color") ?? style(findAll(mark, (n) => n.kind === "svg")[0], "text_color")); };
  assert.deepEqual(["build", "shipped"].map(fill), [done, stateColor(t, "wrong")]);
  assert.deepEqual(["plan", "review", "uat"].map(fill), [skipped, skipped, skipped]);
  assert.doesNotMatch(text(card), /skipped|planned/);
});

test("while GitHub can't be asked, what it said last stays beside the new counts", async () => {
  let says = answer([fresh("a", "failed")]);
  const page = await sidebar(() => says), { row, minute, settle } = page;
  says = answer(null, { added: "+9" });
  minute(); await settle();
  assert.equal(text(row("work-push-/code/app/.git-main-a")), "Add aCI failed");
  assert.match(text(rest(page, "work-push-/code/app/.git-main-a")), /\+9not committed/);
});

test("it looks again when a session stops or starts waiting on CI, and at a new folder, but not on every draw", async () => {
  const { draw, asked, settle } = await sidebar(() => answer([]));
  const looks = async (terminals) => { const before = asked.length; host.state.terminals = terminals; draw(); await settle(); draw(); await settle(); return asked.length - before; };
  assert.equal(await looks([nav]), 0);
  const waits = { ...nav, report: { app: "claude-code", msg: "Pushed", state: "done" }, records: { b1: { app: "claude-code", state: "working", title: "Watch CI" } } };
  assert.equal(await looks([waits]), 1, "waiting on CI");
  assert.equal(await looks([{ ...nav, status: "done" }]), 1, "done");
  assert.equal(await looks([{ ...nav, status: "done" }, { ...nav, address: "t3", cwd: "/code/new" }]), 1, "a folder the script says nothing of is asked about once");
});

test("each piece of news is told once, told again when that failed, and not at all without the log", async () => {
  let code = 1;
  const there = { readTextFile: async (path) => (path.endsWith("/.local/bin/activity") ? "#!" : null) }, calls = [];
  const exec = async (_command, args) => (args[1] === "--pipeline" ? answer([fresh("a", "passed"), fresh("b", "running")]) : (calls.push(args.slice(1, 3)), { code, stdout: "", stderr: "later" }));
  const { minute, settle, side } = await sidebar(null, { ...there, exec }), look = async () => { calls.length = 0; minute(); for (let i = 0; i < 8; i++) await settle(); return calls; };
  assert.deepEqual(await look(), [["pushed", "passed"]]);
  code = 0;
  assert.equal((await look()).length, 1);
  assert.deepEqual(await look(), []);
  assert.ok(side);
  const without = [], other = await sidebar(null, { exec: notReviews(async (_c, args) => { without.push(args[1]); return answer([fresh("a", "passed")]); }) });
  other.minute(); for (let i = 0; i < 8; i++) await other.settle();
  assert.deepEqual(without, ["--pipeline", "--pipeline"]);
});

test("the log hears of one commit again when it reaches another branch or another repo", async () => {
  const at = Date.now(), topic = { ...fresh("a", "passed"), branch: "topic" }, main = fresh("a", "passed"), calls = [];
  const fork = { ...nav, address: "t3", name: "fork", cwd: "/code/fork" };
  let pushes = [topic], forked = [];
  const says = () => ({ code: 0, stderr: "", stdout: JSON.stringify({ folders: { "/code/nav": folder("/code/nav"), "/code/fork": folder("/code/fork", { repo: "/code/fork/.git" }) }, repos: { [REPO]: { pushes }, "/code/fork/.git": { pushes: forked } } }) });
  const exec = async (_command, args, { cwd } = {}) => { if (args[1] === "--pipeline") return says(); calls.push(`${cwd} ${args[args.indexOf("--branch") + 1]}`); return { code: 0, stdout: "", stderr: "" }; };
  // What a sidebar from before this kept: a commit and its state, with no repo or branch.
  const { minute, settle } = await sidebar(null, { terminals: [nav, fork], readTextFile: async (path) => (path.endsWith("/.local/bin/activity") ? "#!" : null), exec, localStorage: { "pipeline.told": JSON.stringify(["old passed"]) } });
  const look = async () => { calls.length = 0; minute(); for (let i = 0; i < 12; i++) await settle(); return [...calls]; };
  await look();
  assert.deepEqual(await look(), [], "told once");
  pushes = [main, topic];
  assert.deepEqual(await look(), ["/code/nav main"], "the branch's result doesn't use up the main one's");
  forked = [{ ...main, from: "github.com/you/app" }];
  assert.deepEqual(await look(), ["/code/fork main"]);
  assert.deepEqual(await look(), []);
  // In a fork's checkout GitHub can list the source's pushes, which were told already, or are by the source's own.
  forked = [main, { ...fresh("b", "failed") }]; pushes = [main, fresh("b", "failed")];
  assert.deepEqual(await look(), ["/code/nav main"], "one push is told once, however many list it");
  host.state.terminals = [fork];
  assert.deepEqual(await look(), [], "nor again once the source's agent is gone");
  host.state.terminals = [nav, fork];
  pushes = [{ ...fresh("old", "passed"), at }];
  assert.deepEqual(await look(), [], "nor is a week of old news told again");
});

test("a new copy of the sidebar draws what was last found at once", async () => {
  const { found } = { found: JSON.parse(answer([fresh("a", "failed")]).stdout) };
  const { row } = await sidebar(() => new Promise(() => {}), { localStorage: { pipeline: JSON.stringify(found) } });
  assert.equal(text(row("work-push-/code/app/.git-main-a")), "Add aCI failed");
});

test("a row says how its work stands where there's room, and what a click did at any width", async () => {
  const id = "work-push-/code/app/.git-main-a", at = async (width) => { const page = await sidebar(() => answer([fresh("a", "failed")]), { width }), said = text(page.row(id)); page.row(id).handlers.on_click({}, page.cx); return [said, text(page.row(id))]; };
  assert.deepEqual(await at(362), ["Add aCI failed", "Add aOpening…"]);
  assert.deepEqual(await at(160), ["Add a", "Add aOpening…"]);
});

test("a hidden window looks nothing up, and neither does an agent on another machine", async () => {
  const { minute, asked, settle } = await sidebar(() => answer([]), { terminals: [nav, { ...nav, address: "vps/t3", cwd: "/srv/app" }] });
  assert.deepEqual(asked, [["--pipeline", "/code/nav"]]);
  minute(); await settle();
  assert.equal(asked.length, 2);
  host.state.window = { ...host.state.window, visible: false };
  minute(); await settle();
  assert.equal(asked.length, 2);
});

test("a commit that lands during a look is looked at right after it", async () => {
  let finish;
  const { draw, asked, settle } = await sidebar(() => new Promise((resolve) => { finish = resolve; }));
  draw(); // The first look is still going.
  host.state.terminals = [{ ...nav, status: "done" }];
  draw(); draw();
  assert.equal(asked.length, 1);
  finish(answer([])); await settle();
  assert.equal(asked.length, 2);
});

test("a look while Herdr is still loading its terminals keeps what was known, and the next draw after it looks", async () => {
  const found = JSON.parse(answer([fresh("a", "failed")]).stdout), machines = (layout) => [{ name: null, layout }];
  const { row, asked, settle, draw } = await sidebar(() => answer(null), { terminals: [], machines: machines("loading"), localStorage: { pipeline: JSON.stringify(found) } });
  draw(); await settle();
  assert.deepEqual(asked, []);
  host.state.terminals = [nav]; host.state.machines = machines("ready");
  draw(); await settle();
  assert.equal(asked.length, 1);
  assert.equal(text(row("work-push-/code/app/.git-main-a")), "Add aCI failed");
});

test("a folder git can't read this time keeps its counts and its repo's rows", async () => {
  let says = answer([fresh("a", "failed")], { added: "+3" });
  const page = await sidebar(() => says), { minute, settle } = page;
  says = { code: 0, stderr: "", stdout: JSON.stringify({ folders: { "/code/nav": { error: "index.lock" } }, repos: {} }) };
  minute(); await settle();
  assert.match(text(rest(page, "work-push-/code/app/.git-main-a")), /\+3not committed/);
});

test("a failed push still shows after one GitHub had no machine for, until one passes", () => {
  const folders = { "/code/nav": folder("/code/nav", { made: made("c", "b", "a") }) }, on = (...pushes) => told({ folders, pushes }).map((row) => [row, ...row.also].map((one) => wordsOf(one)));
  const [c, b, a] = [push("c", "unrun", 1, { main: true, where: ["Mac"] }), push("b", "unrun", 5, { main: true }), push("a", "failed", 9, { main: true, where: ["Windows"] })];
  assert.deepEqual(on(c, a), [["CI failed on Windows", "GitHub had no Mac for CI"]]);
  assert.deepEqual(on(c, b, a), [["CI failed on Windows", "GitHub had no Mac for CI"]], "and only the newest of those with no machine");
  assert.deepEqual(on({ ...c, state: "passed" }, b, a), [["CI passed"]]);
});

test("a session's push that a newer one took the place of has still shipped, quietly", () => {
  const folders = { "/code/nav": folder("/code/nav", { made: made("b") }) }, mine = push("b", "stopped", 5, { main: true });
  for (const state of ["running", "failed"]) {
    const row = told({ folders, pushes: [push("c", state, 1, { main: true }), mine] }).find((one) => whoOf(one) === "nav");
    assert.deepEqual([wordsOf(row), Boolean(STATES.find(({ id }) => id === row.state).loud)], ["CI went to a newer push", false]);
    const last = stepsFor(row).at(-1); assert.deepEqual([last.at, last.ci.state, last.ci.says], ["done", "unrun", "CI went to a newer push"]);
  }
  const both = { "/code/nav": folder("/code/nav", { made: made("b", "a") }) }, failed = push("a", "failed", 9, { main: true });
  assert.ok(rows({ folders: both, pushes: [push("c", "unrun", 1, { main: true }), mine, failed] }).includes("nav: CI failed"), "and a failure before it still shows");
  assert.deepEqual(told({ folders, pushes: [mine] }).map(wordsOf), ["CI cancelled"], "cancelled on its own is still said out loud");
});

test("an approved pull request whose CI failed has its review behind it", () => {
  const [row] = told({ prs: [pr(7, "approved", { ci: "failed" })] }), steps = stepsFor(row);
  assert.deepEqual([wordsOf(row), steps.find(({ id }) => id === "review").at, steps.at(-1).at, steps.at(-1).ci.state], ["#7 CI failed", "done", "now", "failed"]);
});

test("an answer counts as new only when GitHub could be asked, or never could", async () => {
  const offline = JSON.parse(answer([]).stdout); for (const repo of Object.keys(offline.repos)) offline.repos[repo] = { error: "offline" };
  let said = { code: 0, stdout: JSON.stringify(offline), stderr: "" };
  const { side, minute, settle } = await sidebar(() => said), { pipeline } = side.sections;
  await settle(); assert.ok(pipeline.answered, "one never answered for, like a repo kept elsewhere, holds nothing back");
  said = answer([]); minute(); await settle(); pipeline.answered = 0;
  said = { code: 0, stdout: JSON.stringify(offline), stderr: "" }; minute(); await settle(); assert.equal(pipeline.answered, 0);
  said = answer([]); minute(); await settle(); assert.ok(pipeline.answered);
});
