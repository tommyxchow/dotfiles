// Home and Agents, drawn whole through Docs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, find, findAll, kids, loadMod, style, text, theme } from "../../test/fake-host.mjs";
import { PAGE, TERMINAL, homePage, later } from "../../test/home-pages.mjs";
const { dress } = await loadMod("../shared/look.js"), { done, next: ahead, skipped } = dress(theme()).look.steps;

const { mondayOf } = await loadMod("tc-docs/home-usage.js");
const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { stepsOf } = await loadMod("../shared/steps.js");
const { stateColor } = await loadMod("../shared/work-states.js");
const { dayOf } = await loadMod("../shared/activity.js");
const { firstMonday } = await loadMod("tc-docs/home-grid.js");
const claude = { icon: "claude.svg", tint: false };
const agent = (name, state, more = {}) => ({ address: name, name, app: claude, state, since: null, says: null, task: null, steps: stepsOf({ now: "build", done: ["plan"] }), wrong: state === "wrong", ...more });
const work = (agents = [], loose = []) => ({ agents, loose });
const CLEAR = { open: 0, older: 0, quiet: { kind: "clear", says: "Nothing needs you" }, items: [] };
const asks = (items, more = {}) => ({ open: items.length, older: 0, quiet: null, items, ...more });
const doc = (n) => ({ id: `doc ${n}`, kind: "doc", title: `Pick ${n}`, doc: `Doc ${n}`, at: Date.now(), path: `/docs/${n}.md` });
// `execs` is what each script answers, and `entries` the activity log.
async function mod({ entries = [], asked: list = [], execs = {}, ...state } = {}) {
  const asked = [], page = await homePage({ exec: async (_node, args) => { const name = args[0].split("/").at(-1); if (args[0].endsWith(".mjs") || execs[name]) asked.push([name, ...args.slice(1)]); return { code: execs[name] ? 0 : 1, stdout: JSON.stringify(execs[name] ?? null), stderr: "no" }; }, ...state });
  Object.defineProperty(page.it.log, "entries", { get: () => entries, set() {} });
  Object.defineProperty(page.it.log, "asks", { get: () => list, set() {} });
  return { ...page, asked };
}
const shared = (needs, its, more = {}) => ({ shared: { [NEEDS]: { at: Date.now(), ...needs }, [WORK]: { at: Date.now(), ...its }, ...more } });
const said = () => host.ran.map(([command, args]) => [command, args].filter(Boolean));

test("the headline counts what waits by its kind, and says so when nothing can be known", async () => {
  const page = await mod(shared(asks([doc(1), doc(2)]), work()));
  assert.match(text(page.at("section-needs")), /^2docs need you/);
  const { headlineOf } = await loadMod("tc-docs/home-needs.js");
  assert.deepEqual(headlineOf(asks([doc(1), { kind: "agent" }])).says, "things need you");
  assert.deepEqual([headlineOf(CLEAR).clear, headlineOf(CLEAR).says], [true, "Nothing needs you"]);
  assert.equal(headlineOf({ ...CLEAR, quiet: { kind: "unknown", says: "Couldn't read HQ's questions" } }).clear, false);
  assert.equal(headlineOf({ ...CLEAR, quiet: null, older: 1 }).says, "1 older doc is waiting");
  assert.equal(headlineOf(null).says, "");
});

test("a sidebar that stopped is said to be hidden, soon after, and its last facts are gone", async () => {
  const old = { at: Date.now() - 10 * 60_000 };
  for (const facts of [shared({ ...asks([doc(1)]), ...old }, { ...work([agent("docs", "working")]), ...old }), { shared: {} }]) {
    const page = await mod({ ...facts }); let drew = 0;
    page.cx.notify = () => drew++;
    page.tick(); page.draw(); await page.settle(); drew = 0;
    later(2000, () => { page.it.minute = Math.floor(Date.now() / 60_000); page.tick(); });
    assert.equal(drew, 0);
    later(4000, () => { page.it.ticked = Date.now(); page.it.minute = Math.floor(Date.now() / 60_000); page.tick(); });
    assert.equal(drew, 1, "without waiting for the next minute");
    later(4000, () => {
      assert.equal(text(page.at("section-needs")), "Can't tell what needs youThe sidebar checks that, and it's hidden. Show it to see.");
      assert.equal(page.at("section-agents"), null);
      page.show("agents");
      assert.equal(text(page.at("page-agents")), "AgentsThe sidebar checks that, and it's hidden. Show it to see.");
      assert.equal(page.at("agents-view"), null, "nothing to switch");
      page.show("home");
    });
  }
});

test("Agents says there are none only once that's known", async () => {
  assert.equal(text((await mod({ page: "agents" })).at("page-agents")), "Agents");
  const none = await mod({ page: "agents", ...shared(CLEAR, work()) });
  assert.equal(text(none.at("page-agents")), "AgentsNo agents are running. Each one you start shows here.");
  assert.equal(none.at("agents-view"), null);
});

test("back from minimized, the last facts stay up too, though the page was drawn meanwhile", async () => {
  const page = await mod({ ...shared(asks([doc(1)]), work()) });
  page.tick(); page.draw();
  host.state.window = { ...host.state.window, visible: false };
  for (let s = 1; s <= 300; s++) later(s * 1000, page.draw);
  host.state.window = { ...host.state.window, visible: true };
  later(301_000, () => assert.match(text(page.at("section-needs")), /^1doc needs you/));
});

test("back on Home after a while, the last facts stay up until the sidebar says them again, and no card plays as done", async () => {
  const page = await mod({ ...shared(asks([doc(1)]), work([agent("docs", "working")])) });
  page.tick(); page.draw();
  later(10 * 60_000, () => {
    assert.match(text(page.at("section-needs")), /^1doc needs you/);
    assert.equal(style(page.at("needs-doc 1-acts"), "opacity"), 1);
    assert.ok(page.at("section-agents"));
  });
});

test("a card goes where its answer is given: the doc at its question, the agent, or HQ", async () => {
  const items = [doc(1), { id: "q", kind: "question", number: "165", title: "Which red", path: "/docs/r.md", question: "165", address: "hq" }, { id: "a", kind: "agent", title: "Run this?", from: "nav", address: "nav" }, { id: "h", kind: "question", number: "9", title: "Now?", path: null, address: "hq" }];
  const { click, at, cx } = await mod({ ...shared(asks(items), work()), agents: [{ address: "nav", pane: "p9" }] });
  for (const id of ["doc 1", "q", "a", "h"]) click(`needs-${id}-go`);
  click("needs-doc 1-done"); // Before it shows, a tap there is one on the card.
  assert.equal(style(at("needs-doc 1-done"), "opacity"), 0);
  at("needs-doc 1-lift").handlers.on_hover(true, cx); click("needs-doc 1-done");
  assert.equal(style(at("needs-doc 1-done"), "opacity"), 1);
  assert.deepEqual(said(), [["tc-docs.read=/docs/1.md"], ["tc-docs.read=/docs/r.md#165"], ["pane.focus", { pane: "p9" }], ["terminal.peek", { terminal: "hq" }], ["tc-docs.read=/docs/1.md"], [`tc-docs.asked-done=${JSON.stringify({ path: "/docs/1.md", ask: "Pick 1" })}`]]);
});

test("a card shows the harness icon beside the session that asked, and none where it isn't known", async () => {
  const app = { name: "Claude Code", icon: "icons/claude.svg", tint: false }, asked = { kind: "question", number: "9", title: "Now?", path: null, address: "hq", doc: null };
  const { draw } = await mod(shared(asks([{ ...asked, id: "q", from: "nav", app, runs: true }, { ...asked, id: "r", from: "shop", app: null, runs: false }]), work()));
  assert.ok(find(draw(), "app-needs-q"));
  assert.ok(!find(draw(), "app-needs-r"));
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

const PR = { id: "pr", name: "Fix uploads", number: 3, state: "idle", icon: "mods/tc-side/git-pull-request.svg", url: "https://x/pull/3", address: null, says: "#3 in review", by: [] };

// Docs as the page has them, read from their own words.
const { parseDoc } = await loadMod("tc-docs/docs.js");
const written = (n, text, at = Date.now()) => ({ ...parseDoc(`~/docs/${n}.md`, text, 2026), key: `~/docs/${n}.md`, path: `/docs/${n}.md`, at });
const asking = (n, count, title = `Doc ${n}`) => written(n, `# ${title}\n\nVerdict: needs you: ${count} choices\n\n${Array.from({ length: count }, (_, i) => `## ${i + 1}. Which one is ${n}.${i + 1}?\n\n- **a. Keep ${i + 1}.** It stays.\n- **b. Drop ${i + 1}.** Recommended: it goes.\n`).join("\n")}`);

test("a doc that needs you lists what it asks and what it recommends, and each goes to its question", async () => {
  const page = await mod(shared(asks([doc(1)]), work())), one = asking(1, 3);
  page.docs.docs = [one];
  assert.equal(text(page.at("needs-doc 1-asks")), "Recommended1Which one is 1.1?B: Drop 12Which one is 1.2?B: Drop 23Which one is 1.3?B: Drop 3");
  host.ran = []; page.click("needs-doc 1-ask-2");
  assert.deepEqual(said(), [["tc-docs.read=/docs/1.md#2"]]);
  const { say } = await loadMod("../shared/doc-answers.js"), { questionsIn } = await loadMod("tc-docs/questions.js");
  say(one, questionsIn(one)[0], { pick: "a", sent: Date.now() }); say(one, questionsIn(one)[1], { pick: "a" });
  assert.equal(text(page.at("needs-doc 1-asks")), "Recommended2Which one is 1.2?B: Drop 23Which one is 1.3?B: Drop 3", "one that was sent is done with, and one only picked isn't");
  page.docs.height = 500;
  assert.equal(page.at("needs-doc 1-asks"), null, "a short page has only the cards");
});

test("the docs that need you share the room for their questions, and say how many more they have", async () => {
  const { shareOf } = await loadMod("tc-docs/home-needs.js");
  assert.deepEqual([shareOf([14, 5, 1], 10), shareOf([2, 9], 5), shareOf([0, 0], 5), shareOf([6], 5), shareOf([3], 0)], [[5, 5, 1], [2, 3], [0, 0], [6], [0]]);
  const page = await mod(shared(asks([doc(1), doc(2)]), work()));
  page.docs.docs = [asking(1, 7), asking(2, 2)];
  assert.match(text(page.at("needs-doc 1-asks")), /Which one is 1\.3\?B: Drop 34 more in the doc$/);
  assert.equal(findAll(page.at("needs-doc 2-asks"), (n) => /^needs-doc 2-ask-\d$/.test(n.elementId ?? "")).length, 2);
});

test("a doc's only question isn't said twice, and neither are several its verdict spells out", async () => {
  const page = await mod(shared(asks([{ ...doc(1), title: "1. Which one is 1.1?" }, { ...doc(2), title: "1. Which one is 2.1? 2. Which one is 2.2?" }]), work()));
  page.docs.docs = [asking(1, 1), asking(2, 2)];
  assert.equal(page.at("needs-doc 1-asks"), null);
  assert.match(text(page.at("needs-doc 1-card")), /^1\. Which one is 1\.1\?Recommended 1B: Drop 1\. It goes\.Doc 1/);
  assert.match(text(page.at("needs-doc 2-card")), /^Doc 2\d+:\d\d[ap]mRecommended1Which one is 2\.1/);
});

test("a pick that is only a sentence is said once", async () => {
  const page = await mod(shared(asks([{ ...doc(1), title: "1. Which font?" }]), work()));
  page.docs.docs = [written(1, "# Doc 1\n\nVerdict: needs you: 1 choice\n\n## 1. Which font?\n\n- **a.** Keep the serif.\n- **b.** Recommended: use the sans. It matches the app.\n")];
  assert.equal(text(page.at("needs-doc 1-card")).split("It matches the app").length, 2);
  assert.match(text(page.at("needs-doc 1-card")), /Recommended 1B: Use the sans/);
});

test("one question left is still named where the card's own words don't say it", async () => {
  const page = await mod(shared(asks([{ ...doc(1), title: "3 choices" }]), work()));
  page.docs.docs = [asking(1, 1)];
  assert.match(text(page.at("needs-doc 1-asks")), /Which one is 1\.1\?B: Drop 1$/);
});

test("what a card is from ends its line, and gives way to Mark done under the pointer", async () => {
  const page = await mod({ ...shared(asks([{ ...doc(1), title: "1. Which one is 1.1?" }]), work()), width: 1500 });
  page.docs.docs = [asking(1, 1)];
  const seen = () => [style(page.at("needs-doc 1-from"), "opacity"), style(page.at("needs-doc 1-done"), "opacity")];
  assert.deepEqual(seen(), [1, 0]);
  page.at("needs-doc 1-lift").handlers.on_hover(true, page.cx);
  assert.deepEqual(seen(), [0, 1]);
  page.click("needs-doc 1-done");
  assert.deepEqual(said().at(-1), [`tc-docs.asked-done=${JSON.stringify({ path: "/docs/1.md", ask: "1. Which one is 1.1?" })}`]);
});

test("a question that fits beside its button isn't wrapped for Mark as done, which comes up under its line instead", async () => {
  const card = async (title, width) => {
    const page = await mod({ ...shared(asks([{ ...doc(1), title }]), work()), width });
    page.docs.docs = [asking(1, 1)];
    const at = page.at("needs-doc 1-card"), acts = find(at, "needs-doc 1-acts");
    return { lines: findAll(at, (n) => style(n, "line_height") === "22px").length, top: style(kids(acts)[0], "top") };
  };
  assert.deepEqual(await card("1. What shows while it waits for the nav?", 660), { lines: 1, top: 14 });
  assert.deepEqual(await card("1. What shows while it waits?", 1500), { lines: 1, top: 0 }, "beside it, both fit");
  assert.equal((await card("1. What shows while the nav waits for the session, and for how long does it stay?", 660)).lines, 2);
});

test("a narrow card says what's recommended and when, with its doc's name on hover", async () => {
  const from = async (width) => { const page = await mod({ ...shared(asks([{ ...doc(1), title: "1. Which one is 1.1?" }]), work()), width }); page.docs.docs = [asking(1, 1)]; const card = page.at("needs-doc 1-card"); return [/Doc 1/.test(text(find(card, "needs-doc 1-from"))), card.tip ?? find(card, "needs-doc 1-card")?.tip ?? null]; };
  assert.deepEqual(await from(660), [false, "Doc 1"]);
  assert.deepEqual(await from(1500), [true, null]);
});

test("a question with a card of its own isn't listed in its doc's too", async () => {
  const own = { id: "question 1", kind: "question", number: "1", title: "Which one is 1.1?", from: null, doc: "Doc 1", path: doc(1).path, question: "1", letter: "b", pick: "Drop 1", why: "It goes.", address: null };
  const page = await mod(shared(asks([own, { ...doc(1), title: "3 choices" }]), work()));
  page.docs.docs = [asking(1, 3)];
  assert.match(text(page.at("needs-question 1-card")), /Recommended 1B: Drop 1\. It goes\./, "with the reason after the pick");
  assert.doesNotMatch(text(page.at("needs-doc 1-asks")), /1\.1/);
  assert.match(text(page.at("needs-doc 1-asks")), /1\.2\?.*1\.3\?/);
});

test("a question from HQ's board says what it recommends", async () => {
  const page = await mod(shared(asks([{ id: "question 4", kind: "question", number: "4", title: "Build it?", from: "files", pick: "Build the button", path: null, question: null, address: "k1" }]), work()));
  assert.match(text(page.at("needs-question 4-card")), /4\. Build it\?Recommended: Build the button/);
});

// ---- the lists under the cards

const HOUR = 3_600_000;
const at = (ago, hour) => new Date(Date.now()).setHours(hour, 0, 0, 0) - ago * 24 * HOUR;
const ship = (id, when, change, more = {}) => ({ id, at: when, kind: "shipped", title: `CI passed for ${id}`, more: "", by: "nav-menu", repo: "site", links: [], ...(change && { change }), ...more });

test("with one column Today comes before what shipped, and with two what shipped is under the agents", async () => {
  const order = async (width) => { const page = await mod({ ...shared(CLEAR, work([agent("nav", "working")])), width, entries: [ship("a", at(0, 0), "fix: one")] }); return findAll(page.draw(), (n) => /^section-(agents|today|shipped)$/.test(n.elementId ?? "")).map((n) => n.elementId.slice(8)); };
  assert.deepEqual([await order(740), await order(1400)], [["agents", "today", "shipped"], ["agents", "shipped", "today"]]);
});
test("an area keeps the capitals of its name", async () => {
  const page = await mod({ ...shared(CLEAR, work()), entries: [ship("a", at(0, 0), "docs(ui): name the check"), ship("b", at(0, 0), "fix(opencode): record a turn")] });
  assert.match(text(page.at("section-shipped")), /See allUIName the check.*OpenCodeRecord a turn/);
});

test("a heading's See all shows only while the pointer is on that heading", async () => {
  const page = await mod({ ...shared(CLEAR, work([agent("nav", "working")])), entries: [ship("a", at(0, 0), "fix: one")] }), shown = () => ["agents", "today", "shipped"].filter((id) => style(page.at(`${id}-more`), "opacity") === 1);
  assert.deepEqual(shown(), []);
  const reach = (id, side) => style(page.at(id), side), wide = [reach("today-heading", "mx"), -reach("today-heading", "px")];
  assert.deepEqual(wide, [reach("today-more", "mr"), reach("today-name", "ml")], "it's pointed at wherever its name or its link is");
  page.at("today-heading").handlers.on_hover(true, page.cx);
  assert.deepEqual(shown(), ["today"]);
  page.at("today-heading").handlers.on_hover(false, page.cx);
  assert.deepEqual(shown(), []);
});

test("what shipped reads as the change and not as its CI run, once each, and opens in Activity", async () => {
  const noon = at(0, 0), page = await mod({ ...shared(CLEAR, work()), entries: [ship("a", noon + 3, "feat(nav): add a menu"), ship("b", noon + 2, "feat(nav): add a menu"), ship("c", noon + 1, null, { title: "The banner is live" })] });
  assert.match(text(page.at("section-shipped")), /^Shipped todaySee allNavAdd a menu\d+:\d\d[ap]mSiteThe banner is live\d+:\d\d[ap]m$/);
  assert.equal(page.at("shipped-b"), null, "two sessions that closed on one commit are one change");
  const took = { started: { at: noon, by: "typed" }, live: { at: noon + 90 * 60_000, by: "push" } }, timed = await mod({ ...shared(CLEAR, work()), entries: [ship("a", noon + 3, "feat(nav): add a menu", { took })] });
  assert.doesNotMatch(text(timed.at("section-shipped")), /Live in/, "a row at rest is as it was");
  assert.equal(findAll(timed.at("shipped-a"), (n) => n.tip || style(n, "accessibility_label")).map((n) => n.tip ?? style(n, "accessibility_label"))[0], "Live in 1h 30m");
  page.click("shipped-a");
  assert.deepEqual(host.state.shared["tc.docs.open"].activity, { id: "a", report: false });
  for (const way of ["shipped-more", "shipped-name"]) {
    host.state.shared["tc.docs.open"] = null; page.click(way);
    assert.deepEqual(host.state.shared["tc.docs.open"].activity, { id: "shipped", report: false });
  }
});

test("a lone agent's card fills the row, and two still share one", async () => {
  const px = async (...agents) => { const page = await mod({ ...shared(CLEAR, work(agents)), width: 1500 }); return agents.map(({ address }) => style(page.at(`face-${address}`), "w")); };
  const [one] = await px(agent("a", "working")), [left, right] = await px(agent("a", "working"), agent("b", "working"));
  const { AGENT_GAP } = await loadMod("tc-docs/home-style.js");
  assert.equal(left, right); assert.ok(Math.abs(one - left * 2 - AGENT_GAP) <= 1);
});

test("the same words in two repos are two changes", async () => {
  const page = await mod({ ...shared(CLEAR, work()), entries: [ship("a", at(0, 0), "chore(deps): bump packages"), ship("b", at(0, 0), "chore(deps): bump packages", { repo: "api" })] });
  assert.ok(page.at("shipped-a") && page.at("shipped-b"));
});

test("a quiet day goes on into the ones before it, under their names", async () => {
  const entries = [ship("a", at(0, 0), "fix: one"), ship("b", at(1, 12), "fix: two"), ship("c", at(2, 12), "fix: three")], page = await mod({ ...shared(CLEAR, work()), entries });
  assert.match(text(page.at("section-shipped")), /Shipped today.*One.*Yesterday.*Two.*day, \w+ \d+.*Three/);
  const none = await mod({ ...shared(CLEAR, work()), entries: entries.slice(1) });
  assert.match(text(none.at("section-shipped")), /^Last shippedYesterdaySee all/, "with nothing today it says when the last was");
  const busy = await mod({ ...shared(CLEAR, work()), entries: Array.from({ length: 13 }, (_, n) => n + 1).map((n) => ship(`n${n}`, at(0, 0), `fix: number ${n}`)).concat(entries[1]) });
  assert.equal(busy.at(`shipped-day-${dayOf(entries[1].at)}`), null, "and a full one leaves them to Activity");
});

test("what you decided leads with the pick, and a note alone stands for one", async () => {
  const answers = [{ id: "4", key: "k4", title: "Which font?", pick: "a", says: "keep the serif", doc: "~/docs/f.md" }, { id: "5", key: "k5", title: "Which color?", pick: "", note: "something\nwarmer", doc: "~/docs/f.md" }];
  const page = await mod({ ...shared(CLEAR, work()), entries: [{ id: "d", at: Date.now(), kind: "decided", title: "4a and 5", more: "", by: "hq", repo: "", links: [], answers }] });
  assert.equal(text(page.at("section-decided")), "You decidedSee all4AKeep the serifWhich font?5Something warmerWhich color?");
  page.click("decided-~/docs/f.md#4");
  assert.equal(host.state.shared["tc.docs.open"].activity.id, "d");
});

test("a plain yes isn't among what you decided, and older choices take its place", async () => {
  const say = (n, pick, choices, note) => { const over = choices.filter(([letter]) => letter !== pick), [, says] = choices.find(([letter]) => letter === pick); return { id: `d${n}`, at: Date.now() - n * 1000, kind: "decided", title: `${n}`, by: "hq", repo: "", links: [],
    more: `${n}. Do ${n}? Picked ${pick}, ${says}. Over ${over.map((one) => one.join(", ")).join("; ")}.${note ? ` Your note: ${note}.` : ""}`, answers: [{ id: String(n), key: `k${n}`, title: `Do ${n}?`, pick, says, doc: "~/docs/f.md", ...(note && { note }) }] }; };
  const push = [["a", "Push it"], ["b", "Hold it"]], entries = [say(1, "a", push), say(2, "a", [["a", "Yes, build it"], ["b", "No, keep today's card"]]), say(3, "b", push), say(4, "a", push, "ty"),
    say(5, "a", [["a", "Add it"], ["b", "Only half"], ["c", "Skip it"]]), say(6, "a", [["a", "Build it as drawn"], ["b", "Build it, but calmer"]])];
  const page = await mod({ ...shared(CLEAR, work()), entries });
  assert.equal(text(page.at("section-decided")), "You decidedSee all3BHold itDo 3?5AAdd itDo 5?6ABuild it as drawnDo 6?");
  // A no that was the first choice is one worth seeing.
  const nos = await mod({ ...shared(CLEAR, work()), entries: [say(7, "a", [["a", "Keep them"], ["b", "Delete them"]]), say(8, "a", [["a", "Hold it"], ["b", "Push it"]])] });
  assert.equal(text(nos.at("section-decided")), "You decidedSee all7AKeep themDo 7?8AHold itDo 8?");
});

test("a question answered twice shows the last answer, and one sent back since isn't decided", async () => {
  const day = (id, ago, one) => ({ id, at: Date.now() - ago, kind: "decided", title: "4", more: "", by: "hq", repo: "", links: [], answers: [{ id: "4", key: "k4", title: "Which font?", doc: "~/docs/f.md", ...one }] });
  const first = day("d1", 9000, { pick: "a", says: "keep the serif" }), later = async (one) => mod({ ...shared(CLEAR, work()), entries: [day("d2", 1000, one), first] });
  assert.match(text((await later({ pick: "b", says: "use the sans" })).at("section-decided")), /4BUse the sansWhich font\?$/);
  assert.equal((await later({ pick: "", note: "show me more", back: true })).at("section-decided"), null);
});

test("a failed push is there until one passes, and Today says so once all have", async () => {
  const fail = (id, more) => ({ id: `failed-${id}`, at: at(2, 9), kind: "wrong", title: `CI failed on ${id}`, more: "", by: "", repo: "site", links: [], ...more });
  const open = await mod({ ...shared(CLEAR, work()), entries: [fail("one"), fail("two", { fixed: Date.now() })] });
  assert.match(text(open.at("section-wrong")), /^Went wrong1See allCI failed on one/);
  assert.equal(open.at("wrong-failed-two"), null);
  const now = Date.now(), counts = async (...entries) => text((await mod({ ...shared(CLEAR, work()), entries })).at("section-today"));
  assert.match(await counts(fail("a", { at: now, fixed: now }), fail("b", { at: now, fixed: now })), /2failed, fixed/);
  assert.match(await counts(fail("a", { at: now, fixed: now }), fail("b", { at: now })), /2went wrong/);
  const old = await mod({ ...shared(CLEAR, work()), entries: [{ ...fail("x"), id: "limit-1", title: "The usage limit stopped work" }] });
  assert.equal(old.at("section-wrong"), null, "anything else is over with its day");
});

test("the docs to read are the unread ones and then the newest, without the ones a card has or a report says again", async () => {
  const day = 24 * HOUR, page = await mod(shared(asks([doc(1)]), work(), { "tc.docs": { since: Date.now() - day / 2, seen: {}, done: {}, opened: {} } }));
  page.docs.docs = [asking(1, 2), written("plan", "# A plan\n\n## TL;DR\n\n- **It works.** The rest is detail.\n", Date.now() - day), written("new", "# Something new\n\nWords.\n", Date.now() - 1000), written("report-nav", "# Report: nav\n\nDone.\n", Date.now() - day)];
  const rows = findAll(page.at("section-docs"), (n) => /^read-/.test(n.elementId ?? "")).map((n) => n.elementId);
  assert.deepEqual([...new Set(rows)].filter((id) => !/-(lit|tip)$/.test(id)), ["read-~/docs/new.md", "read-~/docs/plan.md"]);
  assert.match(text(page.at("section-docs")), /^Docs1 unreadSee all/);
  page.click("read-~/docs/plan.md");
  assert.equal(page.docs.active, "~/docs/plan.md");
  page.docs.show("home", page.cx); page.click("docs-more");
  assert.equal(page.docs.active, null, "and the heading goes to all of them");
});

test("each repo has its week's commits and how its last push ended, which opens on GitHub", async () => {
  const { reposIn } = await loadMod("tc-docs/home-repos.js"), now = Date.now(), day = (ago) => dayOf(now - ago * 24 * HOUR);
  const pushes = new Map([["app", { repo: "app", at: now, passed: false, link: "https://github.com/x/app/actions/runs/1" }], ["quiet", { repo: "quiet", at: now - 9 * 24 * HOUR, passed: true, link: null }]]);
  assert.deepEqual(reposIn({ [day(0)]: { site: 2 }, [day(6)]: { site: 1, app: 1 }, [day(8)]: { site: 50, old: 9 } }, pushes, now).map(({ repo, commits }) => [repo, commits]), [["site", 3], ["app", 1]]);
  const page = await withCommits({ [day(0)]: { site: 2 } });
  page.it.log.pushes = pushes;
  assert.match(text(page.at("section-repos")), /^Reposlast 7 daysCommitsLast pushsite2app0\d/);
  page.click("repo-app");
  assert.deepEqual(page.opened, ["https://github.com/x/app/actions/runs/1"]);
  assert.equal(page.at("repo-site").handlers.on_click, undefined, "one with no run known opens nothing");
});

test("Agents has every agent, as cards or by their steps, and is on the one it was left on", async () => {
  const t = theme(), agents = [agent("docs", "blocked", { says: "Pick a red" }), agent("nav", "wrong", { says: "CI failed" }), agent("live", "shipped", { steps: stepsOf({ done: ["build", "shipped"] }) }), agent("scratch", "idle", { steps: null, task: "A look around" })];
  const facts = { page: "agents", ...shared(CLEAR, work(agents, [PR])) }, page = await mod(facts);
  assert.match(text(page.at("agents-stand")), /^1 needs you, 1 went wrong, 1 shipped, 1 idle$/);
  assert.ok(page.at("agent-scratch-card"));
  page.click("agents-view-steps");
  for (const [id, says] of [["docs", "Pick a red"], ["nav", "CI failed"], ["scratch", "Idle"]]) assert.equal(text(page.at(`now-${id}`)), says);
  assert.deepEqual(["docs", "nav"].map((id) => style(page.at(`now-${id}`), "text_color")), [t.foreground, stateColor(t, "wrong")], "its dot has the red, so its words don't");
  assert.match(text(page.at("work-scratch")), /A look aroundNo steps yetIdle/);
  assert.equal(page.at("steps-scratch"), null, "and no bar, which would say none of them is done");
  assert.equal(page.at("work-pr"), null, "a pull request isn't one of the agents");
  assert.equal(text(page.at("section-loose")), "Your pull requests1Fix uploads#3 in review");
  page.click("loose-pr");
  assert.deepEqual(page.opened, ["https://x/pull/3"]);

  const kept = localStorage.getItem("agents.view"), again = await mod(facts);
  localStorage.setItem("agents.view", kept);
  assert.ok(again.at("work-docs"));
});

test("the table's steps are the marks a row has: filled when done, a gray slash when skipped, and the state's color on the one it's at", async () => {
  const page = await mod({ page: "agents", ...shared(CLEAR, work([agent("a", "blocked", { steps: stepsOf({ now: "review", done: ["build"] }) }), agent("b", "shipped", { steps: stepsOf({ done: ["build", "shipped"] }) })])) });
  localStorage.setItem("agents.view", "steps");
  const t = theme(), drawn = page.draw(), fill = (id, step) => { const mark = find(drawn, `step-${id}-${step}`); return mark && (style(mark, "bg") ?? style(mark, "border_color") ?? style(findAll(mark, (n) => n.kind === "svg")[0], "text_color")); };
  assert.deepEqual(["plan", "build", "review", "uat", "shipped"].map((step) => fill("a", step)), [skipped, done, stateColor(t, "blocked"), ahead, ahead]);
  assert.equal(fill("b", "shipped"), t.finished);
});

test("a row of the table has a tooltip only for what's cut", async () => {
  const long = "a-session-whose-name-says-all-of-what-it-is-for-and-then-a-good-deal-more", says = "Reading every file under the panels, one after another, before it changes any";
  for (const width of [1400, 500]) {
    const page = await mod({ page: "agents", width, ...shared(CLEAR, work([agent("nav", "working", { says: "On it", task: "A menu" }), agent(long, "working", { says, task: `${long} task` })])) });
    localStorage.setItem("agents.view", "steps");
    const drawn = page.draw(), tips = (id) => ["name", "under", "now"].map((part) => find(drawn, `${part}-${id}`)).filter(Boolean).map((el) => el.tip);
    assert.ok(tips("nav").length > 1 && tips("nav").every((tip) => tip === undefined), `${width}`);
    assert.deepEqual(tips(long), width === 1400 ? [long, `${long} task`, says] : [long, says], `${width}`);
  }
});

test("a skipped step says why under the pointer, Shipped says what CI came to, and the rest say nothing", async () => {
  const page = await mod({ page: "agents", ...shared(CLEAR, work([agent("a", "working", { steps: stepsOf({ now: "uat", done: ["build", "review"], ci: { state: "failed", says: "CI failed on Windows", url: null } }) })])) });
  localStorage.setItem("agents.view", "steps");
  const drawn = page.draw();
  const tips = (n) => n.tip ?? style(n, "accessibility_label"), said = findAll(drawn, tips).map(tips).filter((words) => /skipped:|CI/.test(words));
  assert.deepEqual(said, ["Plan skipped: no plan file", "CI failed on Windows"]);
});

test("with no room for the table's columns, a row says its step in words over the bar, as the sidebar does", async () => {
  const page = await mod({ page: "agents", width: 500, ...shared(CLEAR, work([agent("a", "working", { says: "On it" }), agent("b", "idle", { steps: null }), agent("c", "working", { steps: null, since: Date.now() - 12.5 * 60_000 })])) });
  localStorage.setItem("agents.view", "steps");
  assert.deepEqual(["a", "b", "c"].map((id) => text(page.at(`status-block-${id}`))), ["Build2 of 5", "Idle", "Working12m"]);
});

test("a card shows a check only for what was dealt with, never for a question that was taken back", async () => {
  const ask = (id) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true }), page = await mod(shared(asks([ask("1"), ask("2"), ask("3")]), work()));
  page.at("section-needs");
  host.state.shared[NEEDS] = { at: Date.now(), ...asks([ask("3")], { went: ["question 1"] }) };
  const checked = (id) => { const mark = page.at(`needs-question ${id}-mark-check`); return mark ? style(mark, "w") > 0 : false; };
  assert.deepEqual(["1", "2", "3"].map(checked), [true, false, false]);
});

test("a doc's card shows a check once the doc is settled, and none when the doc was deleted or moved", async () => {
  const doc = (n) => ({ id: `doc /${n}.md`, kind: "doc", title: `Read ${n}`, doc: n, path: `/${n}.md`, at: Date.now() }), page = await mod(shared(asks([doc("a"), doc("b")]), work()));
  page.at("section-needs");
  Object.assign(host.state.shared, { [NEEDS]: { at: Date.now(), ...asks([]) }, "tc.docs.needs": [], "tc.docs.list": [{ path: "/a.md", title: "a", at: 1 }] });
  const checked = (n) => { const mark = page.at(`needs-doc /${n}.md-mark-check`); return mark ? style(mark, "w") > 0 : false; };
  assert.deepEqual(["a", "b"].map(checked), [true, false]);
});

test("Home's cards don't close up while the pointer is on the page, however long it rests", async () => {
  const ask = (id) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true }), page = await mod(shared(asks([ask("1"), ask("2")]), work()));
  const card = (ms) => later(ms, () => { host.state.shared[NEEDS] = { at: Date.now(), ...asks([ask("2")], { went: ["question 1"] }) }; return page.at("needs-question 1-card"); });
  page.at("section-needs"); card(0);
  const over = pointer(page); later(1400, () => over(true));
  for (const ms of [1600, 2200, 60_000]) { card(ms); assert.equal(page.docs.motion.folds.size, 0, `still there after ${ms}`); }
  over(false); card(60_100);
  assert.equal(page.docs.motion.folds.size, 1, "once the pointer has gone, it goes");
});

// The pointer comes onto Home, or goes.
const pointer = (page) => (on) => { const { handlers } = findAll(page.draw(), (el) => el.elementId === "page-home" && el.handlers.on_mouse_move)[0]; if (on) handlers.on_mouse_move({}, page.cx); else handlers.on_hover(false, page.cx); };

test("under a pointer, nothing on Home moves when a card is dealt with or taken back: no card comes in, none grows, and no line comes over them", async () => {
  const ask = (id) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true }), six = ["1", "2", "3", "4", "5", "6"].map(ask);
  const page = await mod(shared(asks(six), work())), over = pointer(page), cards = () => findAll(page.draw(), (el) => /^needs-question \d-card$/.test(el.elementId ?? "")).map((el) => el.elementId.match(/\d/)[0]).join("");
  const first = cards(), left = (items, more) => { host.state.shared[NEEDS] = { at: Date.now(), ...asks(items, more) }; };
  assert.ok(first.length < 6, "more than it shows");
  over(true); left(six.slice(1), { went: ["question 1"] });
  assert.equal(cards(), first, "dealt with");
  const taken = () => left(six.slice(2), { went: ["question 1"] });
  later(9000, () => { taken(); assert.equal(cards(), first, "and one taken back"); });
  const clear = () => left([], { went: ["question 1"], quiet: { kind: "clear", says: "Nothing needs you" } });
  later(9000, () => { clear(); assert.equal(cards(), first); assert.equal(page.at("cheer"), null, "the line under an all clear waits for the cards"); });
});

test("a card on its way out under the pointer keeps the questions it had, and the ones under it keep theirs", async () => {
  const page = await mod(shared(asks([doc(1), doc(2)]), work()));
  page.docs.docs = [asking(1, 7), asking(2, 4)];
  const rows = () => [1, 2].map((n) => findAll(page.draw(), (el) => new RegExp(`^needs-doc ${n}-ask-\\d$`).test(el.elementId ?? "")).length).join();
  const first = rows();
  assert.match(first, /^[1-9],[1-9]$/);
  pointer(page)(true);
  later(9000, () => {
    page.docs.docs = [asking(1, 0), page.docs.docs[1]]; host.state.shared[NEEDS].at = Date.now();
    assert.equal(rows(), first, "the doc is read before what needs you is counted again");
    host.state.shared[NEEDS] = { at: Date.now(), ...asks([doc(2)]) }; assert.equal(rows(), first);
  });
});

const question = (id, more = {}) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true, ...more });
const cardsOf = (page) => findAll(page.draw(), (el) => /^needs-question \d-card$/.test(el.elementId ?? "")).map((el) => el.elementId.match(/\d/)[0]).join("");
const need = (items, more) => { host.state.shared[NEEDS] = { at: Date.now(), ...asks(items, more) }; };

test("under a pointer, no card comes out from behind the button and the button stays, whichever are settled", async () => {
  const six = ["1", "2", "3", "4", "5", "6"].map((id) => question(id)), without = (...ids) => six.filter(({ number }) => !ids.includes(number));
  for (const [gone, label] of [[["6"], "Show 1 more"], [["1", "5"], "Show 1 more"], [["1", "2", "3", "4", "5", "6"], "Show more"]]) {
    const page = await mod(shared(asks(six), work())); assert.equal(cardsOf(page), "1234"); pointer(page)(true);
    need(without(...gone), { went: gone.map((id) => `question ${id}`) });
    assert.equal(cardsOf(page), "1234", `${gone} settled`); assert.equal(text(page.at("needs-more")), label);
    pointer(page)(false); if (gone[0] === "6") assert.equal(cardsOf(page), "12345", "and once it has gone the last comes in");
  }
});

test("under a pointer, the words over the cards change without the agents' line going under them or away", async () => {
  // How many lines are over the cards. One beside the headline takes none.
  const place = (page) => kids(kids(page.at("section-needs"))[0]).length;
  const working = work([agent("a", "working"), agent("b", "working")]), say = (needs, its) => Object.assign(host.state.shared, { [NEEDS]: { at: Date.now(), ...needs }, [WORK]: { at: Date.now(), ...its } });
  // A longer headline, and an agents' line that's over: the ones that need you have a card each.
  for (const [needs, its] of [[asks([], { older: 3, went: ["question 1"] }), working], [asks([question("1")]), work([agent("a", "blocked"), agent("b", "blocked")])]]) {
    let moved = 0;
    for (let width = 340; width <= 700; width += 10) {
      const page = await mod({ width, ...shared(asks([question("1")]), working) }), first = place(page), under = () => kids(kids(page.at("section-needs"))[0]).filter((n) => n.elementId === "older-docs" || find(n, "older-docs")).length;
      pointer(page)(true); say(needs, its); assert.equal(place(page), first, `${width}`);
      pointer(page)(false); page.docs.motion.forget("needs"); if (place(page) - under() !== first) moved++;
    }
    assert.ok(moved > 0, "some width would have moved it");
  }
});

test("a doc's card doesn't take in the question whose own card is on its way out", async () => {
  const own = question("9", { path: "/docs/1.md", question: 1 }), page = await mod(shared(asks([own, doc(1)]), work())); page.docs.docs = [asking(1, 3)];
  const rows = () => findAll(page.draw(), (el) => /^needs-doc 1-ask-\d$/.test(el.elementId ?? "")).length, first = rows();
  assert.equal(first, 2); pointer(page)(true); need([doc(1)], { went: ["question 9"] });
  assert.equal(rows(), first);
});

test("under a pointer, Home's own list of docs keeps its rows when one is deleted or read elsewhere", async () => {
  const note = (n) => written(n, `# Note ${n}\n\nText.\n`, Date.now() - n * 1000), page = await mod(shared(CLEAR, work())), all = Array.from({ length: 9 }, (_, i) => note(i + 1)); page.docs.docs = all;
  const listed = () => findAll(page.at("section-docs"), (n) => /^read-/.test(n.elementId ?? "")).map((n) => n.elementId).join(), first = listed();
  pointer(page)(true); page.docs.docs = all.slice(1); assert.equal(listed(), first);
  page.docs.docs = [all[2], all[1], ...all.slice(3)]; assert.equal(listed(), first, "nor in another order");
  pointer(page)(false); assert.notEqual(listed(), first);
});

test("a card asked again from behind the button comes out once the pointer has gone", async () => {
  const six = ["1", "2", "3", "4", "5", "6"].map((id) => question(id)), page = await mod(shared(asks(six), work())); cardsOf(page); pointer(page)(true);
  need([six[5], ...six.slice(0, 5)]); assert.equal(cardsOf(page), "1234"); assert.ok(page.it.rest.waits, "and it's drawn again then");
  pointer(page)(false); assert.equal(cardsOf(page), "6123");
});

test("under a pointer, a push that failed keeps its place once it's over", async () => {
  const bad = (n) => ({ id: `failed-${n}`, kind: "wrong", title: `Push ${n} failed`, at: Date.now() - n * 1000, repo: "x" }), entries = [bad(1), bad(2)], page = await mod({ entries, ...shared(CLEAR, work()) });
  const listed = () => new Set(findAll(page.draw(), (el) => /^wrong-failed-\d$/.test(el.elementId ?? "")).map((el) => el.elementId)).size;
  assert.equal(listed(), 2); pointer(page)(true); entries.shift(); assert.equal(listed(), 2);
  pointer(page)(false); assert.equal(listed(), 1);
});

test("a card waiting under a pointer that went without a word goes at the next look", async () => {
  const ask = (id) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true }), page = await mod(shared(asks([ask("1"), ask("2")]), work()));
  page.draw(); pointer(page)(true); host.state.shared[NEEDS] = { at: Date.now(), ...asks([ask("2")], { went: ["question 1"] }) };
  later(100, () => page.draw());
  later(2000, () => { page.draw(); assert.equal(page.docs.motion.folds.size, 0); const before = page.drew(); page.soon(); assert.equal(page.drew(), before, "nothing while it's there"); });
  const was = host.state.window; host.state.window = { ...was, visible: true, active: false };
  later(2100, () => { const before = page.drew(); page.soon(); assert.ok(page.drew() > before, "another window has it"); page.draw(); });
  host.state.window = was;
  assert.equal(page.docs.motion.folds.size, 1);
});

test("work a helper has, or agents that share a folder, says whose it could be, with what isn't pushed under a heading of its own", async () => {
  const here = { ...PR, id: "app", name: "app", number: null, url: null, address: "nav", says: "not committed", counts: { added: "+3", removed: "−1" }, by: ["nav", "menu", "docs", "side"] };
  const page = await mod({ page: "home", ...shared(CLEAR, work([agent("nav", "working")], [{ ...PR, by: ["fix"] }, here])) });
  assert.equal(text(page.at("section-prs")), "Your pull requests1Fix uploads#3 in review, by fix");
  assert.equal(text(page.at("section-folder")), "Not pushed yet1app+3−1not committed, shared by nav, menu and 2 more");
  page.click("loose-app");
  assert.deepEqual(said().at(-1), ["terminal.peek", { terminal: "nav" }]);
});

test("work no agent has is a line under the agents, on Home and on Agents, and opens where it is", async () => {
  for (const name of ["home", "agents"]) for (const agents of [[agent("nav", "working")], []]) {
    const page = await mod({ page: name, ...shared(CLEAR, work(agents, [PR])) });
    assert.equal(text(page.at("section-loose")), "Your pull requests1Fix uploads#3 in review", name);
    page.click("loose-pr");
    assert.deepEqual(page.opened, ["https://x/pull/3"]);
    assert.match(text(page.at("loose-pr")), /Opening…/, "or a browser behind the window looks like a dead click");
  }
});

test("pull requests that wait for your review come over your own on Home, say what the sidebar's do, and aren't there with none", async () => {
  const review = (n, more = {}) => ({ id: `review-${n}`, title: `feat: part ${n}`, name: `Part ${n}`, number: n, url: `https://x/pull/${n}`, repo: "shop", by: "Ada", added: 3, removed: 1, files: 2, mine: true, team: null, asked: Date.now() - 50 * 3_600_000, ci: { icon: "check.svg", hue: "finished", says: "CI passed" }, ...more });
  const on = (reviews, more = {}) => mod({ page: "home", ...shared(CLEAR, { ...work([agent("nav", "working")], [PR]), reviews }), ...more });
  for (const none of [[], undefined]) {
    const page = await on(none);
    assert.equal(page.at("section-reviews"), null);
    assert.doesNotMatch(text(page.at("page-home")), /to review/);
  }
  const page = await on([review(1)]), whole = text(page.at("page-home"));
  assert.equal(text(page.at("section-reviews")), "Waiting for your review1Part 12 days");
  assert.ok(whole.indexOf("Waiting for your review") < whole.indexOf("Your pull requests"));
  assert.match(whole, /1 agent working, 1 to review/, "or Home says all is clear over them");
  page.click("review-1");
  assert.deepEqual(page.opened, ["https://x/pull/1"]);
  assert.match(text(page.at("review-1")), /Opening…/);
  page.show("agents");
  assert.equal(page.at("section-reviews"), null, "none of them is an agent's work");

  const many = await on(Array.from({ length: 12 }, (_, i) => review(i))), listed = () => findAll(many.draw(), (n) => /^review-\d+$/.test(n.elementId ?? "")).length;
  assert.deepEqual([listed(), text(many.at("reviews-more"))], [5, "Show 7 more"]);
  many.click("reviews-more");
  assert.deepEqual([listed(), text(many.at("reviews-more"))], [12, "Show fewer"]);
});

test("the reviews stay as they were while the pointer moves over Home, but never old ones, or none, for long", async () => {
  const review = (n) => ({ id: `review-${n}`, title: `Part ${n}`, name: `Part ${n}`, number: n, url: `https://x/pull/${n}`, repo: "shop", by: "Ada", added: 3, removed: 1, files: 2, mine: true, team: null, asked: Date.now() - 50 * 3_600_000, ci: null });
  const says = (reviews, at = Date.now()) => { host.state.shared["tc.home.work"] = { ...work([], [PR]), at, reviews }; };
  // Home as it is after `first` was shared, and what it lists under a pointer that has moved every second for a while.
  const from = async (first, awake = 0) => {
    const page = await mod({ page: "home", ...shared(CLEAR, {}) });
    first(); if (awake !== null) page.it.awake = awake;
    const listed = () => [findAll(page.draw(), (n) => /^review-\d+$/.test(n.elementId ?? "")).map((n) => n.elementId).join(" "), text(page.at("page-home")).match(/\d+ to review/)?.[0]];
    const keep = () => { for (const it of Object.values(host.state.shared)) if (it?.at) it.at = Date.now(); page.it.ticked = Date.now(); };
    const move = (s) => later(s * 1000, () => { keep(); page.at("page-rows").handlers.on_mouse_move({}, page.cx); page.tick(); return listed(); });
    return { page, listed, move, rest: (s) => later(s * 1000, () => { keep(); page.tick(); return listed(); }) };
  };
  const both = ["review-6 review-7", "2 to review"];

  const one = await from(() => says([review(7)]));
  one.move(0); says([review(6), review(7)]);
  for (const s of [1, 10, 20, 29]) assert.deepEqual(one.move(s), ["review-7", "1 to review"], `after ${s} seconds, and the headline says the same`);
  assert.deepEqual(one.move(31), both, "not for as long as it keeps moving");

  const rested = await from(() => says([review(7)]));
  rested.move(0); says([review(6), review(7)]);
  assert.deepEqual(rested.rest(6), both, "a pointer left lying there lets go");

  const left = await from(() => says([review(7)]));
  left.move(0); says([review(6), review(7)]);
  left.page.at("page-rows").handlers.on_hover(false, left.page.cx);
  assert.deepEqual(left.listed(), both);

  // What Home shows as it comes back on screen can be an hour old, or nothing yet, and isn't what it holds on to.
  for (const first of [() => { delete host.state.shared["tc.home.work"]; }, () => says([review(9)], Date.now() - 3_600_000)]) {
    const back = await from(first, null);
    back.move(0); says([review(6), review(7)]);
    assert.deepEqual(back.move(1), both);
  }
});

test("under a moving pointer no agent's card or row moves on either page when one closes, starts or goes idle, and each still says how it is now", async () => {
  for (const [page, view, row] of [["home", "cards", /^agent-(\w+)-card$/], ["agents", "cards", /^agent-(\w+)-card$/], ["agents", "steps", /^work-(\w+)$/]]) {
    const share = (agents) => { host.state.shared["tc.home.work"] = { at: Date.now(), ...work(agents) }; }, first = [agent("a", "working"), agent("b", "working"), agent("c", "working", { says: "Reading" })];
    const it = await mod({ page, ...shared(CLEAR, work(first)) }); localStorage.setItem("agents.view", view);
    const listed = () => [...new Set(findAll(it.draw(), (n) => row.test(n.elementId ?? "")).map((n) => n.elementId.match(row)[1]))].join("");
    assert.equal(listed(), "abc", `${page} ${view}`); it.it.awake = 0;
    it.at("page-rows").handlers.on_mouse_move({}, it.cx);
    share([agent("d", "blocked"), agent("b", "idle", { steps: null }), agent("c", "working", { says: "Writing it up" })]);
    assert.equal(listed(), "abc", `${page} ${view} under the pointer`);
    assert.match(text(it.at("page-rows")), /Writing it up/);
    const drew = it.drew(); it.at("page-rows").handlers.on_hover(false, it.cx);
    assert.ok(it.drew() > drew); assert.equal(listed(), page === "home" ? "dc" : "dbc", `${page} ${view} once it has gone`);
  }
});

test("a pull request no agent has keeps its place under a moving pointer once it's merged", async () => {
  const pr = (n) => ({ ...PR, id: `pr${n}`, name: `Part ${n}`, number: n }), page = await mod(shared(CLEAR, work([], [pr(1), pr(2)])));
  const listed = () => new Set(findAll(page.draw(), (el) => /^loose-pr\d$/.test(el.elementId ?? "")).map((el) => el.elementId)).size;
  assert.equal(listed(), 2); page.it.awake = 0; page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  host.state.shared[WORK] = { at: Date.now(), ...work([], [pr(2)]) }; assert.equal(listed(), 2);
  page.at("page-rows").handlers.on_hover(false, page.cx); assert.equal(listed(), 1);
});

test("one row of other work has its heading beside it, and more or a narrow page put the heading over them", async () => {
  const heads = async (rows, width) => { const page = await mod({ page: "home", width, ...shared(CLEAR, work([agent("nav", "working")], rows)) }); return kids(page.at("section-prs") ?? page.at("section-loose")).length; };
  assert.equal(await heads([PR], 740), 1);
  assert.equal(await heads([PR, { ...PR, id: "pr2" }], 740), 2);
  assert.equal(await heads([PR], 480), 2);
});

test("a card with several questions takes one line when Today would leave a half page, and two where there's room", async () => {
  const several = { ...doc(1), title: "41. When does the digest go out? 42. What still goes out at once, and to whom of the team?" };
  const long = { ...doc(2), title: "Pick the direction for the files panel, and say whether the old one stays for a week or two" };
  const lines = async (items, width, height, id = "doc 1") => {
    const card = (await mod({ ...shared(asks(items), work()), width, height })).at(`needs-${id}-card`);
    return { of: findAll(card, (n) => style(n, "line_height") === "22px").length, tip: card.tip ?? find(card, `needs-${id}-card`)?.tip };
  };

  const half = await lines([several, long], 740, 990);
  assert.equal(half.of, 1);
  assert.equal(half.tip, several.title, "the rest is on hover");
  assert.equal((await lines([several, long], 740, 990, "doc 2")).of, 2, "one question or a verdict's own words stay whole");
  assert.equal((await lines([several], 740, 990)).of, 2, "alone");
  assert.equal((await lines([several, long], 740, 2000)).of, 2, "a tall window");
});

test("how an agent stands is in words of its own, or its state's", async () => {
  const t = theme(), { nowOf } = await loadMod("tc-docs/home-steps.js"), { agentsLine } = await loadMod("tc-docs/home-needs.js");
  assert.equal(nowOf(t, { state: "done", says: "2 commits to push" })[0], "2 commits to push");
  assert.equal(nowOf(t, { state: "done" })[0], "Finished");
  const at = new Date().setHours(0, 5), shipped = (kind) => nowOf(t, { state: "shipped", since: at + 900_000, finished: { title: "Nav", at, kind } })[0];
  assert.deepEqual([shipped("shipped"), shipped("read"), nowOf(t, { state: "shipped", since: at })[0]], ["Shipped 12:05am", "Shipped", "Shipped"], "when it shipped, and no time where only a later one is known");
  assert.equal(agentsLine(work([agent("a", "done"), agent("b", "shipped")])), "1 agent shipped, 1 finished");
});

test("with nothing to show a section isn't there at all", async () => {
  const page = await mod(shared(CLEAR, work([agent("one", "idle", { steps: null })])));
  for (const id of ["agents", "loose", "shipped", "docs", "today", "wrong", "decided", "commits", "usage", "repos"]) assert.equal(page.at(`section-${id}`), null, id);
  assert.match(text(page.at("section-needs")), /Nothing needs you1 agent idle/);
});

test("the line under an all clear waits a moment for today's commits, and Docs then says the same", async () => {
  const started = Date.now(), page = await mod({ ...shared(CLEAR, work([agent("one", "idle")])), execs: { "commits.mjs": { repos: 1, days: { [dayOf(started)]: { app: 41 } } } } }), random = Math.random;
  Math.random = () => 0.99;
  try {
    assert.equal(text(page.at("cheer")), "\u00a0"); assert.equal(style(page.at("cheer"), "opacity"), 0);
    page.tick(); await page.settle();
    const says = text(page.at("cheer")); assert.match(says, /\d+/); assert.equal(style(page.at("cheer"), "opacity"), 1);
    localStorage.setItem("commits", JSON.stringify({ monday: mondayOf(started), days: { [dayOf(started)]: { app: 52 } } }));
    assert.equal(page.it.data.counted(Date.now()).days[dayOf(started)].app, 52, "what another tab counted since");
    page.docs.docs = [{ ...doc(1), key: "a", kind: "report" }];
    assert.equal(page.docs.cheer(), says);
    page.show("docs"); assert.equal(page.docs.cheer(), says);
  } finally { Math.random = random; }
});

test("the usage bars come from the sessions' labels, and with none from the week's dollars once there's a budget", async () => {
  const live = (labels) => ({ address: "k1", state: "live", cwd: "/code", labels }), soon = Math.floor(Date.now() / 1000) + 9000;
  const both = await mod({ ...shared(CLEAR, work()), terminals: [live({ limits: `5h:81:${soon} 7d:12:${soon}` })] });
  assert.match(text(both.at("limit-5h")), /5 hours81%resets in 2h 30m/);
  assert.ok(both.at("limit-7d"));

  const none = await mod({ ...shared(CLEAR, work()), terminals: [live({ model: "Opus" })] });
  none.tick(); await none.settle();
  assert.equal(none.at("section-usage"), null);
  assert.ok(!none.asked.some(([name]) => name === "token-spend"), "no budget, so nothing is read");

  const budget = await mod({ ...shared(CLEAR, work(), { "tc.home.budget": 250 }), terminals: [live({ model: "Opus" })], execs: { "token-spend": { dollars: 200 } } });
  budget.tick(); await budget.settle();
  assert.match(text(budget.at("section-usage")), /This week80%about \$200 of \$250/);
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
  const page = await mod({ ...shared(CLEAR, work()), ...more });
  localStorage.setItem("commits", JSON.stringify({ monday: mondayOf(now), repos: 2, days }));
  page.it.data.reload();
  return page;
}

test("the grid has a square a day up to today, and the last seven days' total beside its name", async () => {
  const now = new Date(2026, 11, 23, 15).getTime();
  const page = await withCommits({ "2026-12-21": { dotfiles: 1200 }, "2026-12-23": { dotfiles: 3, site: 1 }, "2026-12-20": { site: 7 } }, { now });
  later(now - Date.now(), () => {
    const section = page.at("section-commits"), squares = findAll(section, (n) => /^day-\d{4}-\d\d-\d\d$/.test(n.elementId ?? ""));
    assert.match(text(section), /^Commits1,211 in 7 days/);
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
      assert.match(text(section), new RegExp(`days${names}Sep`));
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

test("on a half the lists are two abreast, with the grid at the end", async () => {
  const page = await withCommits({ [dayOf(Date.now())]: { site: 1 } }, { width: 740 });
  page.it.data.windows = () => [{ id: "5h", name: "5 hours", used: 20 }];
  const order = findAll(page.draw(), (n) => /^section-(today|usage|commits)$/.test(n.elementId ?? "")).map((n) => n.elementId);
  assert.deepEqual(order.slice(-2), ["section-usage", "section-commits"]);
});

test("with nothing for the other half, a lone list takes the whole width and more of them share it", async () => {
  const wide = async (id, used) => {
    const page = await mod({ ...shared(CLEAR, work()), width: 740 }); page.docs.docs = [written("new", "# Something new\n\nWords.\n")]; page.it.data.windows = () => used;
    const has = (n) => n === id || kids(n).some((kid) => kid?.elementId === id), columns = findAll(page.draw(), (n) => typeof style(n, "w") === "number" && has(n));
    return style(columns.at(-1), "w");
  };
  const used = [{ id: "5h", name: "5 hours", used: 20 }], [docs, usage, alone] = [await wide("section-docs", used), await wide("section-usage", used), await wide("section-docs", [])];
  assert.equal(docs, usage);
  assert.ok(alone > docs * 2, `${alone} beside ${docs}`);
});

test("resting on a day says what was made in it, by repo", async () => {
  const day = dayOf(Date.now()), page = await withCommits({ [day]: { dotfiles: 3, site: 1 } });
  page.cx.timer.after = (_ms, fn) => fn(page.cx);
  const cards = () => findAll(page.draw(), (n) => /-inside$/.test(n.elementId ?? "")).map((n) => text(n));
  assert.deepEqual(cards(), []);
  const over = (id) => page.at(id).handlers.on_hover(true, page.cx);
  over("row-commits"); over(`day-${day}`);
  assert.equal(cards().length, 1);
  assert.match(cards()[0], /4 commits in 2 reposdotfiles3site1$/);
  over(`day-${dayOf(Date.now() - 8 * DAY)}`);
  assert.match(cards()[0], /No commits$/, "and it follows the pointer");
});

test("Today and the commits, which take longest to draw, are drawn again only for a new log, new commits or another width", async () => {
  const page = await withCommits({ [dayOf(Date.now())]: { site: 1 } }), told = [], { it } = page, own = () => [it.views.views.get("today"), it.views.views.get("commits")].map((one) => one?.entity);
  page.cx.timer.after = (_ms, fn) => fn(page.cx); page.cx.notify = (one) => told.push(one);
  const again = () => { page.draw(); told.length = 0; page.draw(); const views = own(); return told.filter(Boolean).map((one) => views.indexOf(one)).filter((i) => i >= 0); };
  assert.deepEqual(again(), []);
  assert.ok(own()[1], "a view of its own");
  localStorage.setItem("windows", JSON.stringify([{ id: "5h", name: "5 hours", used: 20 }])); page.tick();
  told.length = 0; page.draw();
  assert.ok(!told.includes(own()[1]), "not for the plan's limits, or its card would close under the pointer");
  told.length = 0; page.docs.width = 1200; page.draw();
  assert.ok(told.includes(own()[1]), "narrower");
  told.length = 0; localStorage.setItem("commits", JSON.stringify({ ...JSON.parse(localStorage.getItem("commits")), days: { [dayOf(Date.now())]: { site: 7 } } })); page.tick(); page.draw();
  assert.ok(told.includes(own()[1]), "more commits");
  assert.match(text(page.at("section-commits")), /^Commits7 in 7 days/);
});

test("every spot on the grid belongs to a day, the gaps too, so no card is about a day the pointer isn't on", async () => {
  const page = await withCommits({ [dayOf(Date.now())]: { site: 1 } }), days = findAll(page.at("section-commits"), (n) => /^day-/.test(n.elementId ?? ""));
  const { gridOf, layoutOf } = await loadMod("tc-docs/home-style.js"), at = gridOf(layoutOf(1490, 1000).side, 16), columns = findAll(page.at("section-commits"), (n) => kids(n).some((one) => /^day-/.test(one?.elementId ?? "")));
  assert.equal(columns.reduce((sum, one) => sum + style(one, "w"), 0), at.wide - at.left(0));
  assert.equal(days.slice(0, 7).reduce((sum, one) => sum + style(one, "h"), 0), at.tall + 4);
});

test("on a Monday last week's commits are still there, without a total for a week they know nothing of", async () => {
  const day = dayOf(Date.now() - 9 * DAY), page = await withCommits({ [day]: { site: 2 } }, { now: Date.now() - 7 * DAY }), section = page.at("section-commits");
  assert.match(text(section), /^Commits(Mon|Tue)/);
  assert.ok(find(section, `square-${day}`));
});

test("with no commits in seven days it says so, and with none in sixteen weeks there's no grid", async () => {
  const quiet = await withCommits({ [dayOf(Date.now() - 20 * DAY)]: { site: 2 } });
  assert.match(text(quiet.at("section-commits")), /^Commitsnone in 7 days/);
  assert.equal((await withCommits({})).at("section-commits"), null);
  assert.equal((await withCommits({ [dayOf(Date.now() - 300 * DAY)]: { site: 2 } })).at("section-commits"), null);
});

test("the grid stays inside its column at every width, with room for the names of its days", async () => {
  const { gridOf, layoutOf } = await loadMod("tc-docs/home-style.js");
  for (let width = 320; width <= 3840; width += 4) {
    const { side } = layoutOf(width, 900), { left, size, wide } = gridOf(side, 16);
    assert.ok(left(0) >= 30 && left(15) + size === wide && wide <= side && size >= 12, `${width}: ${left(0)}, ${size}, ${wide} of ${side}`);
  }
});

test("two Homes ask once between them, and each has the answer", async () => {
  const page = await mod({ ...shared(CLEAR, work()), execs: { "commits.mjs": { repos: 1, days: { [dayOf(Date.now())]: { one: 1 } } } } });
  const { HomeData } = await loadMod("tc-docs/home-facts.js"), other = new HomeData();
  page.tick(); await page.settle();
  assert.ok(page.at("section-commits"));
  let drew = 0;
  other.tick({ notify: () => drew++, spawn: (fn) => fn() });
  assert.deepEqual([page.asked.length, drew, other.commits.repos], [1, 1, 1]);
  assert.equal(Number(page.asked[0][1]), firstMonday(Date.now()), "it asks for all sixteen weeks");
});

test("a Home closed before its answer came doesn't keep the next one from asking", async () => {
  const page = await mod({ ...shared(CLEAR, work()), exec: () => new Promise(() => {}) }), { HomeData } = await loadMod("tc-docs/home-facts.js");
  page.tick();
  const asks = () => { let n = 0; new HomeData().tick({ notify() {}, spawn: () => n++ }); return n; };
  assert.equal(asks(), 0, "the first may still be at it");
  later(61_000, () => assert.equal(asks(), 1));
});

test("nothing is asked for while the page isn't on screen", async () => {
  const away = await mod({ ...shared(CLEAR, work()), panes: [TERMINAL, { ...PAGE, tab: "t2" }] });
  away.tick(); await away.settle();
  assert.deepEqual(away.asked, []);
  host.state.focused = { tab: "t2", pane: "p2" };
  away.tick(); await away.settle();
  assert.deepEqual(away.asked.map(([name]) => name), ["commits.mjs"]);
});

test("today's dots sit in the hours they happened, one on another where they share a spot", async () => {
  const { dotsOf, hoursOf } = await loadMod("tc-docs/home-side.js"), day = (h, m = 0) => new Date(2026, 11, 20, h, m).getTime();
  const entries = [{ id: "a", at: day(9) }, { id: "b", at: day(13, 1) }, { id: "c", at: day(13, 2) }], hours = hoursOf(entries, day(16, 30));
  assert.deepEqual([hours.from, hours.to], [day(9), day(17)]);
  const { dots, tallest } = dotsOf(entries, hours, 360);
  assert.equal(tallest, 2);
  assert.deepEqual(dots.map(({ left, up }) => [left > 150, up]), [[false, 0], [true, 0], [true, 1]]);
  assert.equal(hoursOf([{ at: day(0, 5) }], day(0, 10)).from, day(0), "just past midnight it never runs into yesterday");
});

test("every width puts its columns inside the page, and two of them only where both fit", async () => {
  const { layoutOf, columnsOf, TABLE_AT } = await loadMod("tc-docs/home-style.js");
  for (let width = 320; width <= 3840; width += 20) {
    const at = layoutOf(width, 900), across = at.two ? at.main + at.gap + at.side : Math.max(at.main, at.abreast ? at.side * 2 + at.gap : at.side);
    assert.ok(at.left + across <= width, `${width}: ${at.left + across}`);
    if (at.two) assert.ok(at.main > at.side, `${width}`);
    if (at.main >= TABLE_AT) { const { name, step, who } = columnsOf(at.main); assert.ok(name + 5 * step + who <= at.main && name >= 180, `${width}: ${name}`); }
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
  for (const look of ["tidy-dark", "tidy-light"].map(realTheme)) {
    const page = await mod({ ...shared(asks([1, 2, 3, 4, 5, 6].map(doc)), work(states.map((state) => agent(state, state)))), theme: look, height: 2000, terminals: [{ address: "k", state: "live", labels: { limits: `5h:81:${resets} 7d:12:${resets}` } }] });
    for (let day = 0; day < 7; day++) later(day * 86_400_000, () => {
      localStorage.setItem("commits", JSON.stringify({ monday: mondayOf(Date.now()), repos: 1, days: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [dayOf(Date.now() - (n - 1) * DAY), { one: n }])) }));
      page.it.data.reload();
      const drawn = page.draw();
      for (const id of [`day-${dayOf(Date.now())}`, "needs-doc 1-card", "limit-5h", "agent-done-card"]) assert.ok(find(drawn, id), id);
      check(drawn);
    });
    page.docs.width = 420; check(page.draw());
    page.show("agents"); check(page.draw());
    page.docs.width = 1490; page.it.pick("steps"); check(page.draw()); page.it.pick("cards");
  }
  assert.deepEqual([...wrong], []);
});

// What you asked for, as the log gives it. The last look was an hour ago.
const want = (number, stands, ago = 2 * HOUR, more = {}) => ({ id: `ask-${number}`, number, stands, title: `Ask ${number}`, more: "", by: "", links: [], asked: Date.now() - 9 * HOUR, at: Date.now() - ago, ...more });
const LOOKED = { "home.looked": JSON.stringify({ since: Date.now() - HOUR, at: Date.now() }) }, titles = (page) => findAll(page.at("section-asked"), (n) => /^asked-\d+$/.test(n.elementId ?? "")).map((n) => Number(n.elementId.slice(6)));

test("what you asked leads with what's new, then what's open, then what's finished lately, and isn't there with nothing kept", async () => {
  assert.equal((await mod(shared(CLEAR, work()))).at("section-asked"), null);
  const list = [want(1, "live"), want(2, "next"), want(3, "working", 2 * HOUR, { by: "nav" }), want(4, "needs-you", 2 * HOUR, { more: "Pick a or b" }), want(5, "live", 60_000), want(6, "done", 9 * 24 * HOUR), want(7, "working", 1000, { asked: Date.now() - 1000 })];
  const page = await mod({ ...shared(CLEAR, work()), asked: list, localStorage: LOOKED, height: 2100 });
  assert.deepEqual(titles(page), [5, 4, 3, 7, 2, 1], "one you only just asked isn't news, and one from long ago waits under the button");
  assert.match(text(page.at("section-asked")), /^What you asked1 new, 4 openAsk 5.*Needs youPick a or b.*Being worked on in nav.*Show 1 more$/);
  page.click("asked-more");
  assert.deepEqual(titles(page), [5, 4, 3, 7, 2, 1, 6]);
  assert.match(text(page.at("section-asked")), /Show fewer$/);
  const over = await mod({ ...shared(CLEAR, work()), asked: [want(1, "live"), want(2, "answered", 2 * HOUR, { more: "Yes" }), want(3, "not-doing", 2 * HOUR, { more: "Slower" })] });
  assert.match(text(over.at("section-asked")), /^What you askedall done.*AnsweredYes.*Not doingSlower/);
  const old = await mod({ ...shared(CLEAR, work()), asked: [want(1, "live", 72 * HOUR), want(2, "done", 96 * HOUR)] });
  assert.equal(text(old.at("section-asked")), "What you askedall doneShow 2 more", "the ones from days ago stay in reach");
});

test("a row keeps its place once you open it, and the list holds still while the pointer is on it", async () => {
  let list = [want(1, "needs-you"), want(2, "live", 60_000, { links: ["/a.png", "https://b.test/x"] }), want(3, "live", 90_000)], page = await mod({ ...shared(CLEAR, work()), asked: list, localStorage: LOOKED });
  assert.deepEqual(titles(page), [2, 3, 1]);
  page.click("asked-2-link-1");
  assert.deepEqual(page.opened, ["https://b.test/x"]);
  assert.deepEqual(titles(page), [2, 3, 1]);
  assert.match(text(page.at("section-asked")), /^What you asked1 new, 1 open/, "and only its dot is gone");
  const move = () => page.at("section-asked").handlers.on_mouse_move({}, page.cx), over = (on) => page.at("section-asked").handlers.on_hover(on, page.cx);
  Object.defineProperty(page.it.log, "asks", { get: () => list, set() {} });
  over(true); list = [want(9, "live", 5), ...list];
  assert.deepEqual(titles(page), [2, 3, 1], "a new one waits");
  page.click("asked-2-link-1");
  assert.deepEqual(titles(page), [2, 3, 1], "through a press too");
  over(false);
  assert.deepEqual(titles(page), [9, 2, 3, 1]);
  // The pointer can go with the page, and then nothing says it left.
  over(true); page.it.leave(); list = [want(8, "live", 1), ...list];
  assert.deepEqual(titles(page), [8, 9, 2, 3, 1]);
  // One left lying on the list lets go of it, and one that keeps moving doesn't. Nor does a window you aren't in hold it.
  host.state.window = { visible: true, active: true };
  over(true); later(4000, move); later(8000, () => page.it.held.tick()); list = [want(7, "live", 0), ...list];
  assert.deepEqual(titles(page), [8, 9, 2, 3, 1]);
  later(9500, () => assert.equal(page.it.held.tick(), true));
  assert.deepEqual(titles(page), [7, 8, 9, 2, 3, 1]);
  over(true); host.state.window = { visible: true, active: false };
  assert.equal(page.it.held.tick(), true);
});

test("one being worked on opens its session, and one with nothing to open isn't pressed", async () => {
  const nav = { address: "t7", title: "nav", state: "live", labels: {}, program: { agent: true }, status: { app: "claude-code" } }, page = await mod({ ...shared(CLEAR, work()), terminals: [nav], asked: [want(1, "working", 2 * HOUR, { by: "nav" }), want(2, "working", 2 * HOUR, { by: "gone" }), want(3, "next")] });
  page.click("asked-1");
  assert.deepEqual(said().at(-1), ["terminal.peek", { terminal: "t7" }]);
  for (const n of [2, 3]) assert.equal(page.at(`asked-${n}`).handlers.on_click, undefined);
  // HQ keeps the list, so what no one is on yet opens it. One that's finished has nothing left to ask.
  const hq = { address: "t9", title: "hq", state: "live", labels: { "tc.agent": "hq" }, program: { agent: true }, status: { app: "claude-code" } }, under = await mod({ ...shared(CLEAR, work()), terminals: [nav, hq], asked: [want(1, "working", 2 * HOUR, { by: "nav" }), want(2, "working", 2 * HOUR, { by: "gone" }), want(3, "next"), want(4, "answered")] });
  for (const [n, to] of [[1, "t7"], [2, "t9"], [3, "t9"]]) { under.click(`asked-${n}`); assert.deepEqual(said().at(-1), ["terminal.peek", { terminal: to }]); }
  assert.equal(under.at("asked-4").handlers.on_click, undefined);
});

test("what's new counts from when you last left Home, and a short trip away is the same look", async () => {
  const { LastLook } = await loadMod("tc-docs/home-asked.js"), at = (min) => Date.now() + min * 60_000, news = (ago) => want(1, "live", -ago * 60_000);
  const page = await mod({ ...shared(CLEAR, work()), window: { visible: true, active: true } });
  localStorage.removeItem("home.looked");
  const look = new LastLook(); look.tick(at(0));
  assert.equal(look.isNew(news(-5)), false, "nothing is news the first time");
  assert.equal(look.isNew(news(1)), true);
  look.tick(at(5)); assert.equal(look.isNew(news(1)), true, "five minutes on, the dot is still there");
  look.tick(at(30)); assert.equal(look.isNew(news(1)), false); assert.equal(look.isNew(news(20)), true);
  host.state.window = { visible: true, active: false };
  look.tick(at(90)); assert.equal(look.isNew(news(20)), true, "a window you aren't in isn't a look");
  host.state.window = { visible: true, active: true };
  look.tick(at(30) - 2000); assert.equal(look.isNew(news(20)), true, "a clock set back a little keeps what's new");
  look.tick(at(-60)); assert.equal(look.isNew(news(-50)), true, "and one set back a lot starts the look over");
  assert.ok(page);
});
