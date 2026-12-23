// The agent cards, through the whole Home page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, find, findAll, loadMod, style, text } from "../../test/fake-host.mjs";
import { PAGE, homePage, later } from "../../test/home-pages.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { stepsOf } = await loadMod("../shared/steps.js");
const agent = (name, state = "working", more = {}) => ({ address: name, name, app: { icon: "icons/claude.svg", tint: false }, state, since: 1, says: null, task: null, steps: stepsOf({ now: "build", done: ["plan"] }), wrong: state === "wrong", folder: `/code/${name}`, born: 1, plan: null, run: null, model: "Opus", work: [], context: null, did: [], ...more });
const change = { kind: "change", key: "k", at: 5, name: "nav.js", path: "src/nav.js", lines: [["-", "old"], ["+", "new"]], added: 12, removed: 3 };
const RUN = "https://github.com/o/r/actions/runs/7", run = { url: RUN, name: "CI on main", jobs: [{ name: "windows", state: "running", from: 1000, to: null }, { name: "macos", state: "failed", from: 1000, to: 361_000, step: "Shell tests" }] };

// What looks.js knows of an agent outlives a page, so each test that looks at one names its own.
// A page with these agents. `found` is what look.mjs answers, and `words` what each terminal says.
async function home(agents, { found = {}, words = {}, open = true, ...state } = {}) {
  const asked = [], page = await homePage({
    panes: [PAGE], agents: agents.map(({ address }) => ({ address, pane: `pane-${address}` })), terminals: agents.map(({ address }) => ({ address, state: "live", labels: {}, turn: 1 })),
    shared: { [NEEDS]: { at: Date.now() + 1000, open: 0, older: 0, quiet: { kind: "clear", says: "Nothing needs you" }, items: [] }, [WORK]: { at: Date.now() + 1000, agents, loose: [] } },
    exec: async (_node, args) => { if (!args[0].endsWith("/look.mjs")) return { code: 1, stdout: "", stderr: "no" }; const all = JSON.parse(args[1]); asked.push(all); return { code: 0, stdout: JSON.stringify(typeof found === "function" ? found(all) : found), stderr: "" }; },
    hc: async ([, address]) => ({ code: 0, stdout: words[address] ?? "", stderr: "" }), ...state,
  });
  // A look that was answered is over once its picture is read or can't be, which takes the disk as long as it takes. The next
  // look, in any test after this one too, waits for it.
  const { looks, cards } = page.it, look = looks.look; let under = null;
  looks.look = (...args) => (under = look.apply(looks, args));
  // What an agent has in front of it is on the card that opens on its own, and only one that's open is looked at. Here all of them count as open.
  if (open) cards.live = () => true;
  const opened = (name) => { cards.on = `home-${name}`; cards.warm = true; cards.had.clear(); return find(page.draw(), `home-${name}-inside`); };
  const at = (id) => (id.startsWith("look-") ? find(opened(id.slice(5)), id) : page.at(id));
  return { ...page, asked, opened, at, tick: async () => { const before = asked.length; page.draw(); page.tick(); await page.settle(); if (asked.length > before) await under; } };
}
// A page whose cards are too narrow for the six names, so their steps are the small ones.
const NARROW = { width: 290 };
// The agent's icon on its steps, whose id has the card's width in it.
const walker = (page, id) => findAll(page.draw(), (n) => new RegExp(`^walker-(named-)?\\d+-${id}$`).test(n.elementId ?? ""))[0];
const cards = (page) => findAll(page.draw(), (n) => /^face-/.test(n.elementId ?? "")).map((n) => n.elementId.slice(5));
const many = (n) => Array.from({ length: n }, (_, i) => agent(`w${i}`));

test("a card says what its agent is for, what it's doing, what it finished and where it is, and no code", async () => {
  const page = await home([agent("nav", "working", { task: "A calmer menu", says: "Moving the menu", finished: { title: "The menu has a test", at: new Date().setHours(0, 33) }, since: Date.now() - 65 * 60_000 })], { found: { nav: { seen: change, run: null } } });
  await page.tick();
  assert.equal(text(page.at("face-nav")), "navWorking1h 5mA calmer menuMoving the menuThe menu has a test12:33amBuild2 of 6");
  assert.equal(text(page.at("look-nav")), "−old+newnav.js+12−3", "that's on the card that opens on it");
});

test("a card says only what something said: a plain session leads with its name, and one with no line has none", async () => {
  const bare = { steps: null, model: null, since: null, folder: "/code/shop" }, page = await home([agent("fix the login", "working", { ...bare, folder: "/code/Fix the login", says: "Reading the page" }), agent("quiet", "working", bare), agent("asks", "blocked", bare)]);
  assert.equal(text(page.at("face-fix the login")), "fix the loginWorkingReading the pageNo steps yet", "once, though its folder has that name too");
  assert.match(text(page.at("face-quiet")), /^shopWorkingquiet/, "over its name, the folder it runs in");
  assert.equal(text(page.at("lines-quiet")), "");
  assert.equal(text(page.at("lines-asks")), "Needs an answer");
});

test("one that ended says what it finished and when, once, and one that says it already doesn't say it twice", async () => {
  const at = new Date().setHours(0, 5), last = { finished: { title: "The menu is live", at }, since: at + 60_000 }, later = { ...last, since: at + 3_600_000 };
  const page = await home([agent("a", "shipped", { ...last, says: "Pushed and installed" }), agent("b", "done", { says: "Ready for you to look" }), agent("c", "working", { ...last, says: "The menu is live." }), agent("d", "done", { ...later, says: "Answered your question" })]);
  assert.equal(text(page.at("face-a")), "aShippedThe menu is live12:05amPlanBuildCIReviewUATShipped", "with one time, the one it finished at");
  assert.deepEqual(["a", "b", "c", "d"].map((id) => text(page.at(`lines-${id}`))), ["The menu is live12:05am", "Ready for you to look", "The menu is live.", "Answered your questionThe menu is live12:05am"]);
  const again = await home([agent("e", "shipped", { ...later, says: "Answered your question" })]);
  assert.equal(text(again.at("face-e")), "eShippedAnswered your questionThe menu is live12:05amPlanBuildCIReviewUATShipped", "and never a later turn's as when it shipped");
});

test("cards in a row are one height, so their steps are level, and a long goal takes two lines and no more", async () => {
  const goal = "Every small flaw on the list that came in at half past two is fixed, the step bars and the red cards and the tabs that were cut off among them, and nothing else moves";
  const page = await home([agent("short"), agent("long", "working", { task: goal, says: "On it", finished: { title: "One", at: Date.now() } })]);
  assert.equal(findAll(page.at("title-long"), (n) => style(n, "truncate")).length, 2);
  assert.equal(style(page.at("face-short"), "h"), style(page.at("face-long"), "h"));
});

test("nothing is claimed of what an agent has in front of it before it's known, or with nothing there", async () => {
  const page = await home([agent("new")]);
  assert.equal(page.at("look-new"), null);
  await page.tick();
  assert.equal(page.at("look-new"), null);
});

test("one at it again after its work shipped says that, and doesn't call itself shipped", async () => {
  const steps = stepsOf({ done: ["build", "shipped"] }), page = await home([agent("again-on-it", "working", { steps }), agent("rests-now", "shipped", { steps })], NARROW);
  assert.equal(text(walker(page, "again-on-it")) + text(page.at("ahead-again-on-it")), "");
  assert.equal(text(page.at("ahead-rests-now")), "Shipped");
});

test("a pointer that only brushes a card starts no look, then or later", async () => {
  const page = await home([agent("brushed"), agent("beside")], { open: false }), { cards } = page.it;
  cards.enter("home-brushed", "row", page.cx);
  page.draw();
  cards.leave("home-brushed", "row", page.cx);
  for (const s of [1, 2, 30, 59]) await later(s * 1000, async () => { page.it.looks.tick(page.cx); await page.settle(); });
  assert.deepEqual(page.asked, []);
});

test("a page closed in the middle of a look doesn't hold up the next one", async () => {
  const never = await home([agent("left")], { exec: () => new Promise(() => {}) });
  await never.tick();
  const page = await home([agent("next")]);
  await page.tick();
  assert.deepEqual(page.asked.map((all) => all.map(({ id }) => id)), [["next"]]);
});

test("one at rest is asked about up to when it stopped, since a later change there is someone else's", async () => {
  const page = await home([agent("stopped", "idle", { since: 5000 }), agent("going"), agent("no-pane", "idle", { since: 5000 })], { agents: [{ address: "stopped", since: 7000 }, { address: "going", since: 6000 }] });
  page.show("agents");
  await page.tick();
  assert.deepEqual(page.asked[0].map(({ id, until }) => [id, until]), [["stopped", 17_000], ["going", undefined], ["no-pane", 15_000]], "by Herdr's own time where it has one");
});

test("no agent is looked at until a card opens: its own at once, then the others, which the pointer can go on to, and not again after", async () => {
  const page = await home([agent("rested on"), agent("other")], { open: false, found: { "rested on": { seen: change, run: null } } }), who = () => page.asked.map((all) => all.filter(({ skip }) => !skip).map(({ id }) => id));
  await page.tick();
  assert.deepEqual(who(), []);
  const { cards } = page.it;
  cards.enter("home-rested on", "row", page.cx); cards.opens("home-rested on");
  page.draw(); await page.settle();
  assert.deepEqual(who(), [["rested on"], ["other"]], "without waiting for the next second");
  cards.reset();
  await later(60_000, page.tick);
  assert.equal(page.asked.length, 2);
});

test("a card that's up doesn't grow as what it shows comes late, and has it the next time, while a run's jobs go on", async () => {
  let jobs = run.jobs;
  const page = await home([agent("reads slowly"), agent("builds", "waiting", { run: RUN })], { open: false, found: () => ({ "reads slowly": { seen: change, run: null }, builds: { seen: null, run: { ...run, jobs } } }), words: { "reads slowly": "● It holds still now.\n" } }), { cards } = page.it, up = (id) => text(find(page.draw(), `home-${id}-inside`));
  // From another card, so it's up before anything was read.
  const onto = (id) => { cards.warm = true; cards.on = "another"; cards.enter(`home-${id}`, "row", page.cx); return up(id); };
  const first = onto("reads slowly");
  await page.settle(); await page.settle();
  assert.equal(up("reads slowly"), first);
  assert.match(onto("reads slowly"), /Last saidIt holds still now\..*nav\.js/);
  assert.match(onto("builds"), /failed in 6mShell tests/);
  jobs = run.jobs.map((job) => ({ ...job, state: "failed", to: 721_000 }));
  for (let ms = 1000; ms <= 42_000; ms += 1000) await later(ms, page.tick); // A second at a time, or the page takes it for a sleep.
  assert.match(up("builds"), /windows.*failed in 12m/, "its jobs are what you're watching");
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

test("what's in front of an agent is only as tall as it needs, up to its limit", async () => {
  const long = { ...change, lines: Array.from({ length: 30 }, (_, i) => ["+", `line ${i}`]) }, done = { ...run, jobs: [{ name: "test", state: "passed", from: 0, to: 60_000 }] };
  const page = await home([agent("brief"), agent("lengthy"), agent("onejob", "waiting", { run: RUN })], { found: { brief: { seen: change, run: null }, lengthy: { seen: long, run: null }, onejob: { seen: null, run: done } } });
  await page.tick();
  const tall = (id) => { page.at(`look-${id}`); return style(find(page.opened(id), `look-room-${id}`), "h"); };
  assert.deepEqual(["brief", "lengthy", "onejob"].map(tall), [36, 126, 36]);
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

test("an agent whose card isn't open is named too, since it could share a checkout", async () => {
  const its = [...Array.from({ length: 6 }, (_, i) => agent(`crowd${i}`)), agent("sits", "idle", { steps: null })], page = await home(its);
  await page.tick();
  assert.deepEqual(page.asked[0].map(({ id, skip }) => [id, skip]), its.map(({ name }, i) => [name, i > 3]));
});

test("an agent at rest is looked at again once another joins or leaves, or moves folder, since its checkout may be shared now", async () => {
  const its = agent("alone", "idle"), other = agent("joins", "idle", { folder: "/code/alone/deep" }), shares = (all) => all.filter(({ folder }) => folder.startsWith("/code/alone")).length > 1;
  const page = await home([its], { found: (all) => Object.fromEntries(all.map(({ id }) => [id, { seen: shares(all) ? null : change, run: null }])) });
  const turn = (...agents) => { host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents } }; };
  page.show("agents");
  await page.tick();
  assert.match(text(page.at("look-alone")), /nav\.js/);
  turn(its, other);
  await later(3000, page.tick);
  assert.doesNotMatch(text(page.at("look-alone")), /nav\.js/, "nobody can say whose change it is");
  turn(other, its);
  await later(60_000, page.tick);
  assert.equal(page.asked.length, 2, "the same agents in another order are no news");
  turn(its, { ...other, folder: "/code/joins" });
  await later(63_000, page.tick);
  assert.match(text(page.at("look-alone")), /nav\.js/, "it moved away");
  turn(its, other);
  await later(66_000, page.tick);
  turn(its);
  await later(69_000, page.tick);
  assert.match(text(page.at("look-alone")), /nav\.js/, "it left");
});

test("what another agent changed in a shared checkout isn't put down to one at rest once the other has left", async () => {
  const mine = agent("mine", "idle"), late = agent("late", "idle"), guest = agent("guest", "working", { folder: "/code/mine" });
  const theirs = { ...change, key: "g", at: 9, name: "guest.js", path: "src/guest.js" };
  let answer = { mine: { seen: change }, late: { seen: null } };
  const page = await home([mine, late], { found: () => answer }), turn = (...agents) => { host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents } }; };
  page.show("agents");
  await page.tick();
  turn(mine, late, guest); answer = { mine: { seen: null }, late: { seen: null }, guest: { seen: null } };
  await later(3000, page.tick);
  assert.doesNotMatch(text(page.at("look-mine")), /\.js/);
  turn(mine, late); answer = { mine: { seen: theirs }, late: { seen: theirs } };
  await later(6000, page.tick);
  assert.match(text(page.at("look-mine")), /nav\.js/, "its own is back");
  assert.doesNotMatch(text(page.at("look-late")), /\.js/, "and one that had none has none");
  turn({ ...mine, state: "working", since: 2 }, late);
  await later(9000, page.tick);
  assert.match(text(page.at("look-mine")), /guest\.js/, "back at work, the newest is its own again");
});

test("a look owed, a run turning up, or its tab being read leaves an agent at rest with its own change", async () => {
  const theirs = { ...change, key: "g", at: 9, name: "guest.js" }, shot = { kind: "image", key: "/code/x/logo.png 9", at: 9, name: "logo.png", path: "/code/x/logo.png" };
  for (const [name, then, seen, fails] of [["read", { state: "idle" }, theirs], ["ran", { state: "wrong", since: 2 }, theirs], ["owed", {}, theirs, true], ["drawn", {}, shot]]) {
    const its = agent(name, "done"), guest = agent("guest", "working", { folder: `/code/${name}` });
    let answer = { [name]: { seen: change, run: null } };
    const page = await home([its], { found: () => answer, sizes: {} }), turn = (...agents) => { host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents } }; };
    page.show("agents");
    await page.tick();
    turn(its, guest); answer = { [name]: { seen: null, run: null }, guest: { seen: null } };
    await later(3000, page.tick);
    if (fails) { turn(its); answer = {}; await later(6000, page.tick); }
    turn({ ...its, ...then }); answer = { [name]: { seen, run: null } };
    await later(30_000, page.tick);
    assert.match(text(page.at(`look-${name}`)), /nav\.js/, name);
  }
});

test("a picture that lands in an agent's own folder at rest is its own, and is back once a guest has left", async () => {
  const { home: base } = await import("herdr"), its = agent("poses", "idle"), guest = agent("guest", "working", { folder: "/code/poses" });
  const shot = { kind: "image", key: `${base()}/docs/poses/shot.png 7`, at: 7, name: "shot.png", path: "/x/shot.png" };
  let answer = { poses: { seen: change } };
  const page = await home([its], { found: () => answer }), turn = (...agents) => { host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents } }; };
  page.it.looks.picture = async (seen) => ({ ...seen, image: seen.path, size: null });
  page.show("agents");
  await page.tick();
  turn(its, guest); answer = { poses: { seen: shot }, guest: { seen: null } };
  await later(3000, page.tick);
  assert.equal(page.it.looks.of(its).name, "shot.png");
  turn(its); answer = { poses: { seen: { ...change, key: "g", at: 9, name: "guest.js" } } };
  await later(6000, page.tick);
  assert.equal(page.it.looks.of(its).name, "shot.png");
});

test("an agent that worked again while no Home was on screen shows its new change, though the sidebar never says since when", async () => {
  const its = agent("hidden", "idle", { since: null }), page = await home([its], { found: () => answer }), turn = (more) => { host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents: [{ ...its, ...more }] } }; };
  let answer = { hidden: { seen: change, run: null } };
  page.show("agents");
  await page.tick();
  host.state.terminals = [{ address: "hidden", state: "live", labels: {}, turn: 2 }];
  turn({ plan: "/x/plan.md", state: "done" }); answer = { hidden: { seen: { ...change, key: "2", name: "second.js" }, run: null } };
  await later(3000, page.tick);
  assert.match(text(page.at("look-hidden")), /second\.js/);
});

test("a failed run that goes and comes back within thirty seconds has its jobs again", async () => {
  const its = agent("back", "wrong", { run: RUN }), page = await home([its], { found: (all) => ({ back: { seen: change, run: all[0].run && { ...run, jobs: [run.jobs[1]] } } }) });
  const turn = (more) => { host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents: [{ ...its, ...more }] } }; };
  await page.tick();
  assert.match(text(page.at("look-back")), /CI on main/);
  turn({ run: null });
  await later(3000, page.tick);
  assert.match(text(page.at("look-back")), /nav\.js/);
  turn({});
  await later(6000, page.tick);
  assert.match(text(page.at("look-back")), /CI on main/);
  await later(60_000, page.tick);
  assert.equal(page.asked.length, 3, "and once it has them all it isn't asked again");
});

test("a Home opened again reads an agent's last words again", async () => {
  const words = { speaks: "● First.\n" }, its = [agent("speaks")], found = { speaks: { seen: change, run: null } };
  const says = async () => { const page = await home(its, { found, words }); await page.tick(); page.it.looks.cx = page.cx; page.it.looks.said({ address: "speaks" }, 1); await page.tick(); return page.it.looks.said({ address: "speaks" }, 1); };
  assert.equal(await says(), "First.");
  words.speaks = "● Second.\n";
  assert.equal(await says(), "Second.");
});

test("a card open when Home goes away, or another page takes its place, isn't still open on the way back", async () => {
  const page = await home([agent("left")]);
  await page.tick();
  page.it.cards.on = "home-left";
  await later(60_000, page.draw);
  assert.equal(page.it.cards.on, null);
  page.it.cards.on = "home-left";
  page.show("agents");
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
  const away = await home([agent("far")], { panes: [{ pane: "p2", tab: "t2", mod: "tc-docs" }] });
  await away.tick();
  assert.equal(away.asked.length, 0);
  const far = await home([agent("box/t1")], { words: { "box/t1": "● Hi from the box.\n" } });
  await far.tick();
  assert.equal(far.asked.length, 0);
  far.it.cards.opens("home-box/t1"); far.opened("box/t1"); await far.settle();
  assert.match(text(far.opened("box/t1")), /Last saidHi from the box/);
});

test("an agent isn't looked at while the page shows its steps and not its card", async () => {
  const page = await home([agent("nav")], { page: "agents" });
  page.it.pick("steps");
  await page.tick();
  assert.equal(page.asked.length, 0);
});

test("Home shows what fits, one row on a short page and three on a tall one, and Agents has them all", async () => {
  assert.equal(cards(await home(many(12))).length, 4);
  assert.equal(cards(await home(many(12), { height: 500 })).length, 2);
  assert.equal(cards(await home(many(12), { height: 2000 })).length, 6);
  assert.equal(cards(await home(many(12), { width: 930 })).length, 4, "two abreast beside the charts");
  assert.equal(cards(await home(many(12), { width: 420 })).length, 3);
  const page = await home(many(12));
  page.click("agents-more");
  assert.equal(page.docs.pageId(), "agents");
  assert.equal(cards(page).length, 12);
});

test("an agent that only sits there is left to Agents, and with none under way the section isn't there", async () => {
  const page = await home([agent("nav"), agent("idle", "idle", { steps: null })]);
  assert.deepEqual(cards(page), ["nav"]);
  page.show("agents");
  assert.deepEqual(cards(page), ["nav", "idle"]);
  const none = await home([]);
  assert.equal(none.at("section-agents"), null);
  none.show("agents");
  assert.match(text(none.at("page-agents")), /No agents are running/);
});

test("it stands on the step under way, at the end once shipped, and on no step while nothing is known of its work", async () => {
  const done = ["plan", "build", "ci", "review", "uat"];
  const page = await home([agent("a", "wrong", { steps: stepsOf({ now: "ci", done: ["build"] }) }), agent("b", "done", { steps: stepsOf({ now: "shipped", done }) }), agent("c", "shipped", { steps: stepsOf({ done: [...done, "shipped"] }) }), agent("d", "working", { steps: null })], NARROW);
  page.show("agents");
  assert.deepEqual(["a", "b", "c", "d"].map((id) => text(page.at(`ahead-${id}`)) + text(walker(page, id))), ["CI3 of 6", "To ship", "Shipped", "No steps yet"]);
  const left = (id) => style(walker(page, id), "left");
  assert.equal(left("d"), 0);
  assert.ok(left("a") > left("d") && left("b") > left("a"), "where it is on the card, so a walk to the last step goes forward");
  assert.equal(left("b"), left("c"));
  const { AGENT_X } = await loadMod("tc-docs/home-style.js"), room = style(page.at("face-b"), "w") - 2 * AGENT_X;
  assert.equal(left("b") + 24, room);
  assert.equal(Math.round(style(page.at("steps-b"), "w")), room, "the steps end where the card's words do");
  assert.equal(page.at("step-d-plan"), null, "no steps, since six empty marks would say none of them is done");
  const now = findAll(page.at("steps-a"), (n) => n.elementId?.startsWith("now-"))[0], pace = (n) => JSON.stringify(n.calls.find(([name]) => name === "transition"));
  assert.equal(left("a") + 12, style(now, "left") + style(now, "size") / 2, "its middle over the ring's");
  assert.equal(pace(walker(page, "a")), pace(now), "and they walk together");
  const { WALK_ROOM, WALKERS, WALKER } = await loadMod("tc-docs/home-style.js"), { STEPS_H } = await loadMod("../shared/steps-view.js"), feet = style(walker(page, "a"), "bottom");
  for (const { size, under } of [WALKER, ...Object.values(WALKERS)]) assert.ok(STEPS_H + 2 - under + size <= WALK_ROOM, `a ${size}px one fits under the words`);
  assert.equal(feet + WALKERS["icons/claude.svg"].under, STEPS_H + 2, "its feet clear of the mark");
});

test("a skipped step is a gray circle with a slash on the card, never a filled one", async () => {
  const page = await home([agent("a", "working", { steps: stepsOf({ now: "ci", done: ["build"] }) })]), slot = page.at("step-a-plan");
  assert.equal(style(slot, "bg"), undefined);
  assert.equal(findAll(slot, (n) => n.kind === "svg").length, 1);
  assert.ok(style(page.at("step-a-build"), "bg"));
});

test("on steps with their names it stands over its own, clear of the mark, at every one", async () => {
  const ids = stepsOf({ now: "plan", done: [] }).map(({ id }) => id), page = await home(ids.map((now, i) => agent(`on-${now}`, "working", { steps: stepsOf({ now, done: ids.slice(0, i) }) })), { width: 1490 });
  page.show("agents");
  const { NAMED_H } = await loadMod("../shared/steps-view.js"), { WALKERS } = await loadMod("tc-docs/home-style.js");
  for (const id of ids) {
    const body = walker(page, `on-${id}`), named = page.at(`named-on-${id}`), now = findAll(named, (n) => n.elementId?.startsWith("now-"))[0], from = style(findAll(named, (n) => style(n, "pl"))[0], "pl");
    assert.ok(Math.abs(style(body, "left") + 12 - (from + style(now, "left") + style(now, "size") / 2)) <= 1, id);
    assert.equal(style(body, "bottom") + WALKERS["icons/claude.svg"].under, NAMED_H + 2);
  }
});
test("on steps with their names one that shipped stands at the end, working again or not, one with no icon has no body there, and it all fits", async () => {
  const steps = stepsOf({ done: ["build", "shipped"] }), page = await home([agent("named-end", "shipped", { steps }), agent("named-again", "working", { steps }), agent("named-plain", "working", { app: null })]);
  const { AGENT_HIGH, AGENT_Y, WALKER } = await loadMod("tc-docs/home-style.js"), { NAMED_H } = await loadMod("../shared/steps-view.js");
  for (const id of ["named-end", "named-again", "named-plain"]) { assert.ok(page.at(`named-${id}`), id); assert.equal(text(walker(page, id)) + text(page.at(`ahead-${id}`)), "", "its step is named under its mark"); }
  assert.equal(style(walker(page, "named-end"), "left"), style(walker(page, "named-again"), "left"));
  assert.ok(style(walker(page, "named-end"), "left") > style(walker(page, "named-plain"), "left"));
  assert.equal(findAll(walker(page, "named-plain"), (n) => ["svg", "image"].includes(n.kind)).length, 0);
  assert.ok(2 * AGENT_Y + 3 * 20 + 6 + NAMED_H + 2 + WALKER.size <= AGENT_HIGH, "its first line, two under it, and the walk");
});
test("only a step that changes under your eyes is walked to: not a first draw, a redraw, a new order, or one that changed while Home was hidden", async () => {
  const at = (name, now, state) => agent(name, state, { steps: now && stepsOf({ now, done: ["plan"] }) }), page = await home([at("one", "build"), at("two", "build"), at("new", null)]);
  const turn = (...agents) => { host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents } }; };
  const paces = () => { const all = page.draw(); return findAll(all, (n) => /^(walker|now|fill|ahead)-(named-)?\d+-/.test(n.elementId ?? "") && n.calls.some(([name]) => name === "transition")).filter((n) => n.calls.find(([name]) => name === "transition")[1][1].duration > 1).map((n) => n.elementId.split("-").at(-1)); };
  const walking = (ms) => later(ms, () => { page.tick(); return [...new Set(paces())]; });
  for (const ms of [0, 1000, 2000, 3000, 4000, 5000]) assert.deepEqual(walking(ms), [], "drawn again");
  later(5000, () => turn(at("two", "build", "wrong"), at("new", "build"), at("one", "build")));
  assert.deepEqual(walking(6000), [], "in another order, with one's steps known at last");
  later(6000, () => turn(at("two", "build"), at("new", "build"), at("one", "ci")));
  assert.deepEqual([walking(7000), walking(9000)], [["one"], []], "the one that moved on, once");
  later(9000, () => turn(at("two", "review"), at("new", "build"), at("one", "ci")));
  assert.deepEqual([walking(60_000), walking(61_000), walking(64_000)], [[], [], []], "nobody saw it change");
});

test("with animation off it's on its next step at once", async () => {
  const { setStill } = await import("../../shared/motion.js"), page = await home([agent("nav")]), moves = () => walker(page, "nav").calls.some(([name]) => name === "transition");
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
  const page = await home([agent("nav", "working", { says: "Moving the menu to the left of the page", task: "A calmer menu", context: { percent: 45, high: false, says: "Context 45% full" }, work: [{ icon: "icons/arrow-up.svg", hue: "foreground", says: "2 commits to push", url: null }] })]);
  assert.doesNotMatch(text(page.at("face-nav")), /45%/, "how full it is stays off the card itself");
  const card = page.opened("nav");
  assert.match(text(find(card, "card-head-nav")), /^navWorking.*A calmer menu$/);
  assert.equal(style(find(card, "named-nav"), "w"), style(find(card, "home-nav-inside"), "w") - 30, "its steps end where its words do, however wide it is");
  assert.match(text(card), /Moving the menu to the left.*2 commits to push.*Context 45% full.*Opus/s);
});

test("a job that hasn't run a minute, one that did, and one that never began each read right", async () => {
  const { jobSays, took } = await loadMod("tc-docs/home-cards.js");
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
  for (const name of ["tidy-dark", "tidy-light"]) {
    const { ansi, colors } = JSON.parse(readFileSync(new URL(`../../themes/${name}.json`, import.meta.url), "utf8")), theme = new Proxy({ ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors }, { get: (all, key) => (key === "look" ? undefined : all[key] ?? "#808080") });
    const page = await home([agent("a"), agent("b", "waiting", { run: RUN }), agent("c", "shipped"), agent("d", "working", { steps: null })], { found, theme, height: 2000 });
    await page.tick();
    findAll(page.draw(), (n) => { for (const [method, args] of n.calls ?? []) for (const arg of args) if (typeof arg === "string" && arg.startsWith("#") && !/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(arg)) wrong.add(`${method} ${arg}`); return false; });
  }
  assert.deepEqual([...wrong], []);
});

test("an agent's pictures are looked for beside its plan and in the folder with its name", async () => {
  const { foldersOf } = await loadMod("tc-docs/home-looks.js");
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
