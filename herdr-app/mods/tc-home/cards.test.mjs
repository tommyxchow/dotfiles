// The agent cards, through the whole Home page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, find, findAll, loadMod, style, text } from "../../test/fake-host.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { stepsOf } = await loadMod("../shared/steps.js");
const agent = (name, state = "working", more = {}) => ({ address: name, name, app: { icon: "icons/claude.svg", tint: false }, state, since: 1, says: null, task: null, steps: stepsOf({ now: "build", done: ["plan"] }), wrong: state === "wrong", folder: `/code/${name}`, born: 1, plan: null, run: null, model: "Opus", work: [], context: null, did: [], ...more });
const change = { kind: "change", key: "k", at: 5, name: "nav.js", path: "src/nav.js", lines: [["-", "old"], ["+", "new"]], added: 12, removed: 3 };
const RUN = "https://github.com/o/r/actions/runs/7", run = { url: RUN, name: "CI on main", jobs: [{ name: "windows", state: "running", from: 1000, to: null }, { name: "macos", state: "failed", from: 1000, to: 361_000, step: "Shell tests" }] };

// What looks.js knows of an agent outlives a page, so each test that looks at one names its own.
// A page with these agents. `found` is what look.mjs answers, and `words` what each terminal says.
async function home(agents, { found = {}, words = {}, width = 1490, height = 1000, ...state } = {}) {
  const every = [], asked = [], tasks = [];
  host.reset({
    focused: { tab: "t1", pane: "p1" }, panes: [{ pane: "p2", tab: "t1", mod: "tc-home" }], agents: agents.map(({ address }) => ({ address, pane: `pane-${address}` })),
    shared: { [NEEDS]: { at: Date.now(), open: 0, older: 0, quiet: { kind: "clear", says: "Nothing needs you" }, items: [] }, [WORK]: { at: Date.now(), agents, loose: [] } },
    exec: async (_node, args) => { if (!args[0].endsWith("/look.mjs")) return { code: 1, stdout: "", stderr: "no" }; const all = JSON.parse(args[1]); asked.push(all); return { code: 0, stdout: JSON.stringify(typeof found === "function" ? found(all) : found), stderr: "" }; },
    hc: async ([, address]) => ({ code: 0, stdout: words[address] ?? "", stderr: "" }), ...state,
  });
  let drew = 0;
  const cx = { timer: { every: (_ms, fn) => every.push(fn), after() {} }, notify() { drew++; }, stop_propagation() {}, focus_handle: () => ({}), sleep: () => new Promise(() => {}), spawn: (fn) => { tasks.push(fn(cx)); } };
  const { default: Home } = await loadMod("tc-home/main.js"), it = new Home();
  it.init(null, cx); it.width = width; it.height = height;
  const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve)); }, draw = () => it.render(cx);
  return { it, cx, asked, draw, at: (id) => find(draw(), id), click: (id) => find(draw(), id).handlers.on_click({}, cx), drew: () => drew, tick: async () => { draw(); every.forEach((fn) => fn(cx)); await settle(); } };
}
async function later(ms, fn) { const real = Date.now, at = real() + ms; Date.now = () => at; try { return await fn(); } finally { Date.now = real; } }
const cards = (page) => findAll(page.draw(), (n) => /^foot-/.test(n.elementId ?? "")).map((n) => n.elementId.slice(5));
const many = (n) => Array.from({ length: n }, (_, i) => agent(`w${i}`));

test("a card shows the change its agent is on, its line, and the step it stands on", async () => {
  const page = await home([agent("nav", "working", { says: "Moving the menu" })], { found: { nav: { seen: change, run: null } } });
  assert.equal(text(page.at("look-nav")), "", "nothing is claimed before it's known");
  await page.tick();
  assert.equal(text(page.at("look-nav")), "−old+newnav.js+12−3");
  assert.match(text(page.at("foot-nav")), /navMoving the menu/);
  assert.equal(text(page.at("walker-nav")), "Build");
});

test("an agent waiting on CI shows its jobs, the failed one first, and one back at work shows its newer change", async () => {
  const later = { ...change, at: 5000 }, answer = { found: { waits: { seen: later, run } } };
  const waits = await home([agent("waits", "waiting", { run: RUN })], answer);
  await waits.tick();
  assert.match(text(waits.at("look-waits")), /^macosfailed in 6mShell testswindows.+ so farCI on main$/);
  const works = await home([agent("works", "working", { run: RUN })], { found: { works: answer.found.waits } });
  await works.tick();
  assert.match(text(works.at("look-works")), /nav\.js/);
});

test("with nothing found it shows its last words, and says so when there are none", async () => {
  const page = await home([agent("quiet"), agent("new")], { words: { quiet: "● The menu holds at every width.\n\n" } });
  await page.tick();
  assert.equal(text(page.at("look-quiet")), "The menu holds at every width.Last said");
  assert.equal(text(page.at("look-new")), "Nothing to show");
});

test("a card opened before its agent was ever looked at is still looked at", async () => {
  const page = await home([agent("hovered")], { found: { hovered: { seen: change, run: null } }, words: { hovered: "● Hello there.\n" } });
  page.draw();
  page.it.looks.cx = page.cx; page.it.looks.said({ address: "hovered" }, 1);
  await page.tick(); await page.tick();
  assert.match(text(page.at("look-hovered")), /nav\.js/);
});

test("a picture that can't be read, and a look that fails, leave what was there", async () => {
  let answer = { kept: { seen: change, run: null } };
  const page = await home([agent("kept")], { found: () => answer });
  await page.tick();
  answer = { kept: { seen: { kind: "image", key: "p", at: 9, name: "gone.png", path: "/none/gone.png" }, run: null } };
  await later(21_000, page.tick);
  assert.equal(page.asked.length, 2);
  assert.match(text(page.at("look-kept")), /nav\.js/);
  answer = {};
  await later(42_000, page.tick);
  assert.match(text(page.at("look-kept")), /nav\.js/);
});

test("only a live agent is looked at again, every twenty seconds, and one at rest once its state changes", async () => {
  const its = [agent("live"), agent("done", "shipped")], page = await home(its, { found: { live: { seen: change, run: null }, done: { seen: change, run: null } } });
  const who = () => page.asked.map((all) => all.filter(({ skip }) => !skip).map(({ id }) => id));
  await page.tick();
  await later(19_000, page.tick);
  assert.deepEqual(who(), [["live", "done"]]);
  await later(21_000, page.tick);
  assert.deepEqual(who().at(-1), ["live"]);
  assert.deepEqual(page.asked.at(-1).map(({ id, known }) => [id, known]), [["live", "k"], ["done", "k"]], "the other is named, since they could share a checkout");
  host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents: [its[0], { ...its[1], since: 2 }] } };
  await later(24_000, page.tick);
  assert.deepEqual(who().at(-1), ["done"]);
});

test("a CI run is asked for every thirty seconds, and never again once every job has ended", async () => {
  let jobs = run.jobs;
  const page = await home([agent("runs", "waiting", { run: RUN })], { found: () => ({ runs: { seen: null, run: { ...run, jobs } } }) }), asks = () => page.asked.filter(([it]) => it.run).length;
  await page.tick();
  await later(21_000, page.tick);
  assert.equal(asks(), 1);
  jobs = jobs.map((job) => ({ ...job, state: "passed", to: 9000 }));
  await later(43_000, page.tick);
  assert.equal(asks(), 2);
  await later(90_000, page.tick);
  assert.deepEqual([asks(), page.asked.length], [2, 4]);
});

test("more pushed to a pull request, or a run started again, is asked for though the last answer had ended", async () => {
  const PULL = "https://github.com/o/r/pull/12", its = agent("again", "wrong", { run: PULL }), failed = { ...run, url: PULL, jobs: [{ name: "test", state: "failed", from: 1000, to: 61_000 }] };
  let answer = failed;
  const page = await home([its], { found: () => ({ again: { seen: null, run: answer } }) }), asks = () => page.asked.filter(([it]) => it.run).length;
  const turn = (more) => { host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents: [{ ...its, ...more }] } }; };
  await page.tick(); await later(40_000, page.tick);
  assert.equal(asks(), 1);
  answer = { ...failed, jobs: [{ name: "test", state: "running", from: 90_000, to: null }] };
  turn({ state: "waiting", since: 2, going: true });
  await later(100_000, page.tick);
  assert.equal(asks(), 2);
  assert.match(text(page.at("look-again")), /so far/);
});

test("one that failed is looked at while its other jobs run on", async () => {
  let jobs = run.jobs;
  const page = await home([agent("halfway", "wrong", { run: RUN })], { found: () => ({ halfway: { seen: null, run: { ...run, jobs } } }) });
  await page.tick();
  jobs = jobs.map((job) => ({ ...job, state: "failed", to: 121_000 }));
  await later(31_000, page.tick);
  assert.doesNotMatch(text(page.at("look-halfway")), /so far/);
  await later(300_000, page.tick);
  assert.equal(page.asked.length, 2, "and no more once they've ended");
});

test("with GitHub, Git or the finder not answering, the card keeps what it had and is owed another look", async () => {
  let answer = { holds: { seen: change, run } };
  const page = await home([agent("holds", "waiting", { run: RUN }), agent("rests", "shipped")], { found: () => answer }), who = () => page.asked.at(-1).filter(({ skip }) => !skip).map(({ id }) => id);
  await page.tick();
  answer = { holds: {}, rests: { seen: change, run: null } };
  await later(31_000, page.tick);
  assert.deepEqual(who(), ["holds", "rests"], "one at rest too, since its first look failed");
  assert.match(text(page.at("look-holds")), /CI on main/);
  assert.match(text(page.at("look-rests")), /nav\.js/);
  await later(52_000, page.tick);
  assert.deepEqual(who(), ["holds"]);
  assert.equal(page.asked.at(-1)[0].run, null, "and GitHub no sooner than its thirty seconds");
});

test("a change stays up when Git doesn't answer, and a run GitHub never told of is asked for no sooner than one it did", async () => {
  let answer = { edits: { seen: change } };
  const page = await home([agent("edits", "working", { run: RUN })], { found: () => answer });
  await page.tick();
  answer = { edits: {} };
  await later(21_000, page.tick);
  assert.match(text(page.at("look-edits")), /nav\.js/);
  assert.deepEqual(page.asked.map(([it]) => it.run), [RUN, null]);
});

test("one whose look keeps failing is asked for ever more rarely", async () => {
  const page = await home([agent("stuck", "shipped")], { found: { stuck: {} } }), at = [];
  for (let s = 0; s <= 900; s += 10) { const before = page.asked.length; await later(s * 1000, page.tick); if (page.asked.length > before) at.push(s); }
  assert.deepEqual(at, [0, 20, 60, 140, 300, 600, 900]);
});

test("an agent whose card isn't drawn is named too, since it could share a checkout", async () => {
  const its = [...Array.from({ length: 6 }, (_, i) => agent(`crowd${i}`)), agent("sits", "idle", { steps: null })], page = await home(its);
  await page.tick();
  assert.deepEqual(page.asked[0].map(({ id, skip }) => [id, skip]), its.map(({ name }, i) => [name, i > 3]));
});

test("a Home opened again reads an agent's last words again", async () => {
  const words = { speaks: "● First.\n" }, its = [agent("speaks")], found = { speaks: { seen: change, run: null } };
  const says = async () => { const page = await home(its, { found, words }); await page.tick(); page.it.looks.cx = page.cx; page.it.looks.said({ address: "speaks" }, 1); await page.tick(); return page.it.looks.said({ address: "speaks" }, 1); };
  assert.equal(await says(), "First.");
  words.speaks = "● Second.\n";
  assert.equal(await says(), "Second.");
});

test("a card open when Home goes away, or its tab changes, isn't still open on the way back", async () => {
  const page = await home([agent("left")]);
  await page.tick();
  page.it.cards.on = "home-left";
  await later(60_000, page.draw);
  assert.equal(page.it.cards.on, null);
  page.it.cards.on = "home-left";
  page.click("tab-agents");
  assert.equal(page.it.cards.on, null);
});

test("once its CI run is over with, the card goes back to the agent's own change", async () => {
  const its = agent("over", "waiting", { run: RUN }), page = await home([its], { found: { over: { seen: change, run } } });
  await page.tick();
  assert.match(text(page.at("look-over")), /CI on main/);
  host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents: [{ ...its, run: null }] } };
  await later(3000, page.tick);
  assert.match(text(page.at("look-over")), /nav\.js/);
});

test("nothing is looked at with no Home on screen, or for another computer's agents", async () => {
  const away = await home([agent("far")], { panes: [{ pane: "p2", tab: "t2", mod: "tc-home" }] });
  await away.tick();
  assert.equal(away.asked.length, 0);
  const far = await home([agent("box/t1")], { words: { "box/t1": "● Hi from the box.\n" } });
  await far.tick();
  assert.equal(far.asked.length, 0);
  assert.match(text(far.at("look-box/t1")), /Hi from the box/);
});

test("an agent on another tab of Home isn't looked at while its cards aren't drawn", async () => {
  const page = await home([agent("nav")]);
  page.click("tab-pipeline");
  await page.tick();
  assert.equal(page.asked.length, 0);
});

test("Home shows what fits, one row on a short page and three on a tall one, and the Agents tab has them all", async () => {
  assert.equal(cards(await home(many(12))).length, 4);
  assert.equal(cards(await home(many(12), { height: 500 })).length, 2);
  assert.equal(cards(await home(many(12), { height: 2000 })).length, 6);
  assert.equal(cards(await home(many(12), { width: 930 })).length, 4, "two abreast beside the charts");
  assert.equal(cards(await home(many(12), { width: 420 })).length, 3);
  const page = await home(many(12));
  page.click("agents-more");
  assert.equal(cards(page).length, 12);
});

test("an agent that only sits there is left to its tab, and with none under way the section isn't there", async () => {
  const page = await home([agent("nav"), agent("idle", "idle", { steps: null })]);
  assert.deepEqual(cards(page), ["nav"]);
  page.click("tab-agents");
  assert.deepEqual(cards(page), ["nav", "idle"]);
  const none = await home([]);
  assert.equal(none.at("section-agents"), null);
  none.click("tab-agents");
  assert.match(text(none.at("section-agents")), /No agents are running/);
});

test("it stands on the step under way, at the end once shipped, and on no step while nothing is known of its work", async () => {
  const done = ["plan", "build", "ci", "review", "uat"];
  const page = await home([agent("a", "wrong", { steps: stepsOf({ now: "ci", done: ["build"] }) }), agent("b", "done", { steps: stepsOf({ now: "shipped", done }) }), agent("c", "shipped", { steps: stepsOf({ done: [...done, "shipped"] }) }), agent("d", "working", { steps: null })]);
  assert.deepEqual(["a", "b", "c", "d"].map((id) => text(page.at(`ahead-${id}`)) + text(page.at(`walker-${id}`))), ["CI", "To ship", "Shipped", "No step yet"]);
  const left = (id) => style(page.at(`walker-${id}`), "left");
  assert.equal(left("d"), 0);
  assert.ok(left("a") > left("d") && left("b") > left("a"), "where it is on the card, so a walk to the last step goes forward");
  assert.equal(left("b"), left("c"));
  assert.equal(left("b") + 24, style(page.at("steps-b"), "w") ?? 0);
  const same = (id) => style(page.at(`step-d-${id}`), "bg");
  assert.equal(new Set(["plan", "build", "ci", "review", "uat", "shipped"].map(same)).size, 1, "none of them is done or under way");
  assert.notEqual(same("plan"), style(page.at("step-a-build"), "bg"));
});

test("a skipped step is a hollow slot on the card, never a filled one", async () => {
  const page = await home([agent("a", "working", { steps: stepsOf({ now: "ci", done: ["build"] }) })]), slot = page.at("step-a-plan");
  assert.equal(style(slot, "bg"), undefined);
  assert.ok(style(slot, "border_1"));
  assert.ok(style(page.at("step-a-build"), "bg"));
});

test("with animation off it's on its next step at once", async () => {
  const { setStill } = await import("../../shared/motion.js"), page = await home([agent("nav")]), moves = () => page.at("walker-nav").calls.some(([name]) => name === "transition");
  assert.equal(moves(), true);
  setStill(true);
  try { assert.equal(moves(), false); } finally { setStill(false); }
});

test("a card opens its agent", async () => {
  const page = await home([agent("nav")]);
  page.click("agent-nav-card");
  assert.deepEqual(host.ran.at(-1).slice(0, 2), ["pane.focus", { pane: "pane-nav" }]);
});

test("the card that opens on its name has the state in a word, and the rest", async () => {
  const page = await home([agent("nav", "working", { says: "Moving the menu to the left of the page", task: "A calmer menu", context: { percent: 45, high: false, says: "45% of 400K" }, work: [{ icon: "icons/arrow-up.svg", hue: "foreground", says: "2 commits to push", url: null }] })]);
  assert.doesNotMatch(text(page.at("foot-nav")), /45%/, "how full it is stays off the card itself");
  page.it.cards.on = "home-nav";
  const card = findAll(page.draw(), (n) => n.kind === "hover_card")[0].card;
  assert.match(text(find(card, "card-head-nav")), /^navWorkingA calmer menu$/);
  assert.match(text(card), /2 commits to push.*Moving the menu to the left.*45% of 400K.*Opus/s);
});

test("a job that hasn't run a minute, one that did, and one that never began each read right", async () => {
  const { jobSays, took } = await loadMod("tc-home/cards.js");
  assert.equal(took(59_000), "under 1m");
  assert.equal(took(3_900_000), "1h 5m");
  assert.equal(jobSays({ state: "running", from: 0 }, 180_000), "3m so far");
  assert.equal(jobSays({ state: "waiting" }, 0), "not started");
  assert.equal(jobSays({ state: "stopped", from: 0, to: 5 }, 0), "cancelled");
});

test("more jobs than fit end in how many more there are", async () => {
  const jobs = Array.from({ length: 9 }, (_, i) => ({ name: `job ${i}`, state: i === 8 ? "failed" : "passed", from: 0, to: 60_000 }));
  const page = await home([agent("jobs", "waiting", { run: RUN })], { found: { jobs: { seen: null, run: { ...run, jobs } } } });
  await page.tick();
  assert.match(text(page.at("look-jobs")), /^job 8failed.*6 moreCI on main$/);
});

test("every color on the cards is one Herdr can read, in the real themes", async () => {
  const wrong = new Set(), found = { a: { seen: change, run: null }, b: { seen: null, run: { ...run, jobs: ["passed", "failed", "running", "waiting", "stopped", "skipped"].map((state) => ({ name: state, state, from: 0, to: 1 })) } } };
  for (const name of ["flexoki-dark", "flexoki-light"]) {
    const { ansi, colors } = JSON.parse(readFileSync(new URL(`../../themes/${name}.json`, import.meta.url), "utf8")), theme = new Proxy({ ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors }, { get: (all, key) => all[key] ?? "#808080" });
    const page = await home([agent("a"), agent("b", "waiting", { run: RUN }), agent("c", "shipped"), agent("d", "working", { steps: null })], { found, theme, height: 2000 });
    await page.tick();
    findAll(page.draw(), (n) => { for (const [method, args] of n.calls ?? []) for (const arg of args) if (typeof arg === "string" && arg.startsWith("#") && !/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(arg)) wrong.add(`${method} ${arg}`); return false; });
  }
  assert.deepEqual([...wrong], []);
});

test("an agent's pictures are looked for beside its plan and in the folder with its name", async () => {
  const { foldersOf } = await loadMod("tc-home/looks.js");
  assert.deepEqual(foldersOf({ name: "nav", plan: "C:\\Users\\me\\docs\\menu\\plan.md" }, "C:\\Users\\me"), ["C:/Users/me/docs/menu", "C:/Users/me/docs/nav"]);
  assert.deepEqual(foldersOf({ name: "nav", plan: "/home/me/code/plan.md" }, "/home/me"), ["/home/me/docs/nav"]);
  assert.deepEqual(foldersOf({ name: "fix the menu/now", plan: null }, "/home/me"), []);
});

// Last, since the looks it leaves hanging would hold up the ones after it.
test("while one look is under way no other starts, and one that never came back holds up nothing for good", async () => {
  const page = await home([agent("slow")], { exec: (_node, args) => { if (args[0].endsWith("/look.mjs")) asks++; return new Promise(() => {}); } });
  let asks = 0;
  await page.tick(); await later(21_000, page.tick);
  assert.equal(asks, 1);
  await later(31_000, page.tick);
  assert.equal(asks, 2);
});
