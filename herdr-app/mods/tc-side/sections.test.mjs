import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, loadMod, find, findAll, kids, text, theme } from "../../test/fake-host.mjs";

const HOME = "/fake/home", BOARD = `${HOME}/.local/state/hq/board.md`, PICKS = `${HOME}/.claude/plans/picks.md`;
const claude = { name: "Claude Code", key: "claude", agent: true };
const hq = { address: "t1", state: "live", program: claude, labels: { "tc.agent": "hq" } };
const board = `## Needs you
- 10. nav-menu: menu look (a, pick: three sections / b: one list). In ~/.claude/plans/picks.md.
- 9. hq: save the rule (pick a: yes).
`;
const needs = [{ path: PICKS, title: "Picks", ask: "Pick a look.", at: Date.now() }, { path: `${HOME}/.claude/plans/audit.md`, title: "Audit", ask: "Choose.", at: Date.now() - 1000 }];

async function open({ files = { [BOARD]: board, [PICKS]: "# Picks" }, ...state } = {}) {
  host.reset({
    terminals: [hq], agents: [{ address: "t1", pane: "p1" }], shared: { "tc.docs.needs": needs },
    readTextFile: async (path) => files[path] ?? null, ...state,
  });
  const { Sections } = await loadMod("tc-side/sections.js");
  const ticks = [], cx = { redraws: 0, timer: { every: (_ms, fn) => ticks.push(fn) }, notify() { cx.redraws++; }, stop_propagation() {}, sleep: () => new Promise(() => {}), spawn: (fn) => fn(cx) };
  const sections = new Sections(cx, true);
  await sections.load(cx);
  const rows = () => sections.rows(theme(), 362);
  return { sections, cx, rows, tick: () => ticks.forEach((t) => t(cx)), ids: () => rows().map((r) => r.elementId), row: (id) => find({ children: rows() }, id) };
}
const click = (el, cx) => el.handlers.on_click({}, cx);

test("To answer lists HQ's questions with who asked and the pick, then the docs no question names, and counts both", async () => {
  const { ids, row } = await open();

  assert.deepEqual(ids(), ["rule-answer", "section-answer", "question-9", "question-10", "send-bar-hq", `needs-${needs[1].path}`]);
  assert.equal(text(row("section-answer")), "To answer3");
  assert.equal(text(row("question-10")), "10Menu looknav-menu·pick 10a, three sections");
});

test("a question with no choices to read opens its doc, or goes to HQ when it names none the Docs page has", async () => {
  const held = "## Needs you\n- 10. fonts: the serif font, on hold. In ~/.claude/plans/picks.md.\n", opens = [`tc-docs.read=${PICKS}`, undefined], goes = ["pane.focus", { pane: "p1" }];
  const outside = held.replace("~/.claude/plans/picks.md", "~/notes/picks.md");
  for (const [files, ran] of [[{ [BOARD]: held, [PICKS]: "# Picks" }, opens], [{ [BOARD]: held }, goes], [{ [BOARD]: outside, [`${HOME}/notes/picks.md`]: "# Picks" }, goes]]) {
    const { row, cx } = await open({ files });
    click(row("question-row-10"), cx);
    assert.deepEqual(host.ran, [ran]);
  }
  const { row, cx } = await open();
  click(row(`needs-${needs[1].path}`), cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${needs[1].path}`, undefined]]);
});

test("a question on a doc in its task's folder opens that doc", async () => {
  const nested = `${HOME}/docs/nav-menu/picks.md`;
  const { row, cx } = await open({ files: { [BOARD]: board.replace("~/.claude/plans/picks.md", "~/docs/nav-menu/picks.md"), [nested]: "# Picks" } });
  click(row("question-row-10"), cx);
  click(row("question-doc-10"), cx);
  assert.deepEqual(host.ran[0], [`tc-docs.read=${nested}`, undefined]);
});

test("an open question's title leaves room for its doc's button", async () => {
  const { sections, cx } = await open(), title = () => { const row = find({ children: sections.rows(theme(), 160) }, "question-row-10"); return text(kids(row)[1]); };
  sections.questions = sections.questions.map((q) => ({ ...q, text: "Move the 60 old docs" }));
  const lines = () => findAll(find({ children: sections.rows(theme(), 160) }, "question-row-10"), (n) => n.calls?.some(([m]) => m === "truncate") && /Move|docs|old/.test(text(n))).map(text);
  assert.deepEqual(lines(), ["Move the 60 old", "docs"]);
  click(find({ children: sections.rows(theme(), 160) }, "question-row-10"), cx);
  assert.deepEqual(lines(), ["Move the 60", "old docs"]);
  assert.match(title(), /^Move the 60old docs/);
});

test("a question opens in place to its choices, one question at a time, and its doc is a button away", async () => {
  const { row, cx } = await open();
  assert.equal(row("choice-10-a"), null);

  click(row("question-row-10"), cx);
  assert.equal(text(row("choice-10-a")), "athree sectionsRecommended");
  assert.equal(text(row("choice-10-b")), "bone list");
  click(row("question-doc-10"), cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${PICKS}`, undefined]]);

  click(row("question-row-9"), cx);
  assert.equal(row("choice-10-a"), null);
  assert.equal(row("question-doc-9"), null, "it names no doc");
  click(row("question-row-9"), cx);
  assert.equal(row("choice-9-a"), null);
});

const answerHQ = (more = {}) => { const sent = []; return open({ hc: async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; }, ...more }).then((page) => ({ ...page, sent })); };
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("picks go to HQ as one message, then the questions say what was sent and stop counting", async () => {
  const { row, cx, sent } = await answerHQ();
  assert.equal(text(row("send-bar-hq")), "Use recommended", "nothing is picked beforehand");

  click(row("question-row-10"), cx);
  click(row("choice-10-b"), cx);
  assert.equal(text(row("question-row-10")), "10Menu looknav-menu·10b, one list");
  assert.equal(text(row("send-bar-hq")), "Use recommendedSend 10b to hq");
  click(row("recommend-hq"), cx);
  assert.equal(text(row("send-bar-hq")), "Send 9a 10b to hq", "a choice already made stays");
  click(row("send-hq"), cx);
  await settle();

  assert.deepEqual(sent, [["send", "t1", "9a 10b\n\nAnswered in the sidebar."]]);
  assert.equal(text(row("question-row-10")), "Menu looknav-menu·Sent 10b, one list");
  assert.equal(row("send-bar-hq"), null);
  assert.equal(text(row("section-answer")), "To answer1", "the doc is what's left");
});

test("a sent answer can be changed and sent again, and stays sent after a restart", async () => {
  const { row, cx, sent } = await answerHQ();
  for (const id of ["question-row-9", "choice-9-a"]) click(row(id), cx);
  click(row("send-hq"), cx);
  await settle();

  const { Sections } = await loadMod("tc-side/sections.js"), again = new Sections(cx, false), at = (id) => find({ children: again.rows(theme(), 362) }, id);
  await again.load(cx);
  assert.equal(text(at("question-row-9")), "Save the rulehq·Sent 9a, yes");
  click(at("question-row-10"), cx);
  click(at("choice-10-a"), cx);
  click(at("choice-10-b"), cx);
  click(at("choice-10-b"), cx);
  assert.equal(text(at("send-bar-hq")), "Use recommended", "a second click takes a pick back");
  click(at("question-row-9"), cx);
  click(at("choice-9-a"), cx);
  assert.match(text(at("question-row-9")), /Sent 9a/, "the same choice again changes nothing");
  assert.equal(sent.length, 1);
});

test("a send that fails says why and keeps the picks, and one under way can't be sent twice or changed", async () => {
  let finish;
  const { row, cx } = await open({ hc: () => new Promise((resolve) => { finish = resolve; }) });
  for (const id of ["question-row-10", "choice-10-a", "send-hq"]) click(row(id), cx);
  assert.equal(text(row("send-bar-hq")), "Sending…");
  assert.equal(row("send-hq").handlers.on_click, undefined);
  assert.equal(row("choice-10-b").handlers.on_click, undefined);

  finish({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' });
  await settle();
  assert.match(text(row("send-failed-hq")), /^Couldn't send to hq: it's waiting on a prompt/);
  assert.match(text(row("send-bar-hq")), /Send 10a to hq/);
  click(row("choice-10-b"), cx);
  assert.equal(row("send-failed-hq"), null);
});

test("an answer to a question HQ took off the board is forgotten", async () => {
  const files = { [BOARD]: board }, { row, cx, sections } = await open({ files });
  for (const id of ["question-row-10", "choice-10-a"]) click(row(id), cx);
  files[BOARD] = null;
  await sections.load(cx);
  files[BOARD] = board;
  await sections.load(cx);
  assert.match(text(row("question-row-10")), /·10a/, "a board that couldn't be read for a moment changes nothing");

  files[BOARD] = board.replace(/- 10.*\n/, "");
  await sections.load(cx);
  assert.deepEqual(host.state.shared["tc.side.answers"].said, {});
});

// What the Docs sidebar row says one doc asks.
const asking = (more = {}) => ({ key: "~/.claude/plans/picks.md", path: PICKS, title: "Picks", at: Date.now(), needs: true, whole: true, to: { address: "t5", name: "fix-sign-in" },
  questions: [{ key: "k1", id: "1", title: "Where does sign-in go?", options: [{ letter: "a", label: "The page you came from", why: "It's what people expect.", recommended: true }, { letter: "b", label: "Home", why: "", recommended: false }] }], ...more });
const DOC_ID = `send-${PICKS}`;

test("with no HQ, a doc's questions are answered here and go to the session that asked", async () => {
  const { ids, row, cx, sent } = await answerHQ({ terminals: [], shared: { "tc.docs.needs": needs, "tc.docs.questions": [asking()] } });
  assert.deepEqual(ids(), ["rule-answer", "section-answer", `question-${PICKS}-k1`, `send-bar-${PICKS}`, `needs-${needs[1].path}`]);

  click(row(`question-row-${PICKS}-k1`), cx);
  assert.equal(text(row(`choice-${PICKS}-k1-a`)), "aThe page you came fromRecommendedIt's what people expect.");
  click(row(`choice-${PICKS}-k1-a`), cx);
  assert.equal(host.state.shared["tc.docs.answers"][asking().key].said.k1.pick, "a", "kept where Docs keeps it");
  click(row(DOC_ID), cx);
  await settle();

  assert.deepEqual(sent, [["send", "t5", '1a\n\nAnswered in the sidebar, on "Picks".']]);
  assert.deepEqual(host.ran, [[`tc-docs.answered=${PICKS}`, undefined]]);
});

test("a doc whose session has closed, with more than four questions, or with choices that can't be read stays one row", async () => {
  const [one] = asking().questions, five = [1, 2, 3, 4, 5].map((n) => ({ ...one, id: String(n), key: `k${n}` }));
  for (const more of [{ to: { address: null, name: "gone" } }, { questions: five }, { whole: false }]) {
    const { ids } = await open({ terminals: [], shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [asking(more)] } });
    assert.deepEqual(ids(), ["rule-answer", "section-answer", `needs-${PICKS}`]);
  }
});

test("a board question its doc also asks has the doc's choices and the note written there, and still says it was sent once the doc drops it", async () => {
  const doc = asking({ questions: [{ ...asking().questions[0], id: "10" }] }), state = { "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "b", note: "for now" } } } } };
  const page = await answerHQ({ shared: state });
  const { row, cx, sent } = page;
  click(row("question-row-10"), cx);
  assert.equal(text(row("choice-10-b")), "bHome");
  assert.equal(text(row("note-10")), "Your note: for now");
  click(row("send-hq"), cx);
  await settle();
  assert.deepEqual(sent, [["send", "t1", "10b\n10: for now\n\nAnswered in the sidebar."]]);

  click(row("question-row-10"), cx);
  page.tick();
  host.state.shared["tc.docs.questions"] = [];
  assert.ok(row("choice-10-b"), "it stays open as the doc changes");
  assert.match(text(row("question-row-10")), /·Sent 10b, one list/);
});

test("with no HQ running an old board asks nothing, and the docs still show", async () => {
  for (const terminals of [[], [{ ...hq, state: "finished" }], [{ ...hq, program: { name: "pwsh", agent: false } }]]) {
    const { ids } = await open({ terminals });
    assert.deepEqual(ids(), ["rule-answer", "section-answer", ...needs.map((d) => `needs-${d.path}`)]);
  }
});

test("a board of an HQ on another machine asks nothing here", async () => {
  const { ids } = await open({ terminals: [{ ...hq, address: "vps/t1" }], shared: {} });
  assert.deepEqual(ids(), []);
});

test("with nothing to answer and nothing finished, neither section is drawn", async () => {
  const { ids } = await open({ terminals: [], shared: {}, files: {} });
  assert.deepEqual(ids(), []);
});

test("a session that ends shows under Finished with its last words, and still does after a restart", async () => {
  const one = { address: "t2", state: "live", program: claude, name: "nav-menu", status: "working", report: { msg: "The menu stays open now" } }, shell = { address: "t3", state: "live", program: { agent: false } };
  const real = Date.now;
  try {
    const { ids, rows, tick } = await open({ terminals: [one, shell], shared: {}, files: {} });
    assert.deepEqual(ids(), []);
    host.state.terminals = [shell];
    tick();
    Date.now = () => real() + 15000;
    tick();

    assert.deepEqual(ids().slice(0, 2), ["rule-finished", "section-finished"]);
    assert.match(text(rows()[2]), /^nav-menu\d+:\d\d[ap]mThe menu stays open now$/);

    const { Sections } = await loadMod("tc-side/sections.js");
    assert.equal(new Sections({}, false).rows(theme(), 362).length, 3);
  } finally { Date.now = real; }
});

test("a worker's saved report gives its outcome under Finished", async () => {
  const home = mkdtempSync(join(tmpdir(), "side-test-")), dir = join(home, ".local/state/hq/closes-archive"), p = (n) => String(n).padStart(2, "0"), d = new Date(Date.now() - 60000);
  mkdirSync(dir, { recursive: true });
  const file = `nav-menu-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.md`;
  writeFileSync(join(dir, file), "");
  const { rows } = await open({ home, terminals: [], shared: {}, readTextFile: async (path) => (path.endsWith(file) ? "The menu is **fixed**. More follows." : null) });

  assert.match(text(rows()[2]), /The menu is fixed\.$/);
});

test("a click on a section's heading folds it to its count, and the choice is kept", async () => {
  const { ids, row, cx } = await open();

  click(row("section-answer"), cx);

  assert.deepEqual(ids(), ["rule-answer", "section-answer"]);
  assert.equal(text(row("section-answer")), "To answer3");
  const { Sections } = await loadMod("tc-side/sections.js");
  assert.equal(new Sections(cx, false).rows(theme(), 362).length, 2);
});

test("a long question takes two lines and no more, with the whole of it on hover", async () => {
  const long = "make the private test window open on a space of its own so that nothing in it can show or resize a terminal somebody is using right now in another window";
  const { row } = await open({ files: { [BOARD]: `## Needs you\n- 3. hq: ${long} (pick a: yes)\n` }, shared: {} });

  const question = row("question-row-3");
  assert.equal(findAll(question, (n) => n.calls?.some(([m, [v]]) => m === "h" && v === 18) && n.calls.some(([m]) => m === "truncate")).length, 2);
  assert.ok(question.tip.toLowerCase().startsWith(long));
});

// The whole Agents part, as the layout draws it, at a width.
async function sidebar(width, state = {}) {
  const { cx } = await open({ props: { part: "agents" }, sidebarWidth: width, ...state });
  host.state.sidebarWidth = width;
  const { default: SheetSide } = await loadMod("tc-side/main.js");
  const side = new SheetSide();
  side.init(null, cx);
  await side.sections.load(cx);
  return { side, cx, draw: () => side.render(cx) };
}

test("folded, the sidebar keeps the count of what waits on you, under the list, and names the first few on hover", async () => {
  const { draw } = await sidebar(44);

  const count = find(draw(), "answer-count");
  assert.equal(text(count), "3");
  assert.equal(count.tip, "To answer: Save the rule, Menu look, Audit");
  assert.equal(find(find(draw(), "sheet-agents-rail"), "answer-count"), null, "a long list can't scroll it away");
});

test("folded with nothing to answer, there is no count", async () => {
  const { draw } = await sidebar(44, { terminals: [], agents: [], shared: {}, files: {} });
  assert.equal(find(draw(), "answer-count"), null);
});

test("a click on the folded count unfolds the sidebar at To answer, open even if it was folded", async () => {
  const { side, cx, draw } = await sidebar(44);
  localStorage.setItem("answer.folded", "true");

  click(find(draw(), "answer-count"), cx);
  assert.equal(host.ran.at(-1)[0], "layout.resize");
  host.state.sidebarWidth = 362;
  const list = find(draw(), "sheet-agents"), at = side.scroll.scrolledTo.at(-1);

  assert.equal(kids(list)[at].elementId, `needs-${needs[1].path}`);
  draw();
  assert.equal(side.scroll.scrolledTo.length, 1, "once, so the list can be scrolled after");
});

test("folding and unfolding each keep their own place in the list", async () => {
  const { side, draw } = await sidebar(362);
  draw();
  side.scroll.y = 300;
  host.state.sidebarWidth = 44; draw();
  assert.equal(side.scroll.offset().y, 0);
  host.state.sidebarWidth = 362; draw();
  assert.equal(side.scroll.offset().y, 300);
});

const shell = { address: "t9", state: "live", program: { agent: false } };
const worker = (extra) => ({ address: "t2", state: "live", program: claude, name: "nav-menu", status: "idle", report: { msg: "The menu stays open" }, ...extra });
// Opens with `worker` running, closes it, and gives the section two looks to notice.
async function closed(extra, state = {}) {
  const real = Date.now;
  try {
    const side = await open({ shared: {}, files: {}, terminals: [worker(extra), shell], ...state });
    side.cx.redraws = 0;
    host.state.terminals = [shell];
    side.tick();
    Date.now = () => real() + 15000;
    side.tick();
    return { ...side, drawn: side.rows() };
  } finally { Date.now = real; }
}
const endMark = (rows) => find({ children: rows }, JSON.parse(localStorage.getItem("sessions")).ended.map((e) => `end-${e.name}-${e.at}`)[0]);

test("only a session that was done gets a check; one closed in the middle says so", async () => {
  assert.equal(endMark((await closed()).drawn).tip, undefined);
  assert.equal(endMark((await closed({ status: "working" })).drawn).tip, "Closed while it was working");
  assert.equal(endMark((await closed({ status: "blocked" })).drawn).tip, "Closed while it waited on you");
  const watching = { status: "working", report: { app: "claude-code", state: "done", msg: "Pushed" }, records: { b1: { app: "claude-code", state: "working", title: "Watch CI" } } };
  assert.equal(endMark((await closed(watching)).drawn).tip, undefined, "its turn was over, and only a command still ran");
});

test("a session that ends is drawn at once, even when the list of ended ones is already full", async () => {
  const ended = [...Array(24)].map((_, i) => ({ address: `e${i}`, name: `e${i}`, say: "x", at: Date.now() - 60000 - i }));
  const { cx, drawn } = await closed({}, { localStorage: { sessions: JSON.stringify({ live: {}, ended }) } });
  assert.equal(cx.redraws, 1);
  assert.match(text(drawn[2]), /^nav-menu/);
});

test("while Herdr is still loading this computer's terminals, none count as ended", async () => {
  const { drawn } = await closed({}, { machines: [{ name: null, layout: "loading" }] });
  assert.deepEqual(drawn, []);
  assert.deepEqual((await closed({}, { machines: [{ name: null, layout: "unavailable" }] })).drawn, [], "or while it has lost them");
  assert.equal((await closed({}, { machines: [{ name: null, layout: "ready" }, { name: "vps", layout: "unavailable" }] })).drawn.length, 3, "another machine doesn't matter");
});

test("a session's last words are its own, not the count of commands it left running", async () => {
  const real = Date.now;
  try {
    const { tick, rows } = await open({ shared: {}, files: {}, terminals: [worker(), shell] });
    host.state.terminals = [worker({ report: { msg: "1 shell still running" } }), shell]; tick();
    host.state.terminals = [shell]; tick();
    Date.now = () => real() + 15000; tick();
    assert.match(text(rows()[2]), /The menu stays open$/);
  } finally { Date.now = real; }
});

test("a board saved before its folder could be watched, or while it's watched, shows without a click", async () => {
  const files = {}, saves = [];
  const { sections, rows } = await open({ shared: {}, files, watchFolder: () => {
    if (!files[BOARD]) return Promise.reject(new Error("no folder"));
    return new Promise((resolve) => saves.push(resolve));
  } });
  const naps = [], cx = { notify() {}, sleep: () => new Promise((resolve) => naps.push(resolve)) }, settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  sections.watch(cx);
  await settle();
  assert.deepEqual(rows(), []);

  files[BOARD] = "## Needs you\n- 1. hq: first (pick a: yes)\n";
  naps.shift()();
  await settle();
  assert.equal(text(rows()[2]), "1Firsthq·pick 1a, yes");

  files[BOARD] = "## Needs you\n- 2. hq: second (pick a: yes)\n";
  saves.at(-1)();
  await settle(); naps.shift()(); await settle();
  assert.equal(text(rows()[2]), "2Secondhq·pick 2a, yes");
  assert.equal(naps.length, 0, "then it waits for the next save instead of reading again");

  files[BOARD] = "## Needs you\n- 3. hq: third (pick a: yes)\n";
  saves.at(-1)();
  await settle(); naps.shift()(); await settle();
  assert.equal(text(rows()[2]), "3Thirdhq·pick 3a, yes", "and every save after it");
});

test("while answers are on their way nothing can change or repeat them, here or in Docs, and one changed there anyway still waits", async () => {
  const doc = asking(), key = doc.key, real = Date.now, sent = [];
  let finish;
  const page = await open({ terminals: [], shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] }, hc: (args) => { sent.push(args); return new Promise((resolve) => { finish = resolve; }); } });
  const { answering } = page.sections, group = () => page.sections.answers().groups[0], kept = () => host.state.shared["tc.docs.answers"][key];
  answering.pick(group(), group().asks[0], "a");
  const going = answering.send(group(), page.cx);

  answering.pick(group(), group().asks[0], "b");
  await answering.send(group(), page.cx);
  assert.equal(kept().said.k1.pick, "a");
  assert.equal(sent.length, 1);
  assert.ok(real() - kept().sending < 1000, "Docs holds its own send");
  try {
    Date.now = () => real() + 50_000;
    page.tick();
    Date.now = () => real() + 100_000;
    assert.ok(Date.now() - kept().sending < 60_000, "and still does once a minute has passed");
  } finally { Date.now = real; }

  host.state.shared["tc.docs.answers"] = { [key]: { ...kept(), said: { k1: { pick: "a", note: "but later" } } } };
  finish({ code: 0, stdout: "", stderr: "" });
  await going;
  assert.equal(kept().said.k1.sent, undefined, "the note wasn't in the message");
  assert.equal(kept().sending, null);
});

test("answers Docs is sending can't be sent from here too", async () => {
  const doc = asking(), state = { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { sending: Date.now(), said: { k1: { pick: "a" } } } } };
  const { row } = await open({ terminals: [], shared: state });
  assert.equal(text(row(`send-bar-${PICKS}`)), "Sending…");
});

test("an answer changed after it was sent stays to be sent, and taking the change back leaves what was sent", async () => {
  // A plain doc that has stopped asking, sent well over a minute ago.
  const doc = asking({ needs: false }), long = Date.now() - 3600_000, kept = () => host.state.shared["tc.docs.answers"][doc.key].said.k1;
  const page = await answerHQ({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "a", sent: Date.now() } } } } } });
  const { answering } = page.sections, [group] = page.sections.answers().groups, [ask] = group.asks;
  host.state.shared["tc.docs.answers"] = { [doc.key]: { said: { k1: { pick: "a", sent: long } } } };
  assert.deepEqual(page.ids(), [], "a minute after it went, it's gone");

  answering.pick(group, ask, "b");
  assert.match(text(page.row(`send-bar-${PICKS}`)), /Send 1b to fix-sign-in/);
  answering.pick(group, ask, "b");
  assert.deepEqual([kept().pick, kept().sent], ["a", long], "a second click takes the change back");
  answering.pick(group, ask, "b");
  answering.pick(group, ask, "a");
  assert.equal(kept().sent, long, "so does picking what was sent");
  answering.pick(group, ask, "b");
  await answering.send(group, page.cx);
  assert.equal(page.sent.length, 1);
  assert.deepEqual([kept().pick, kept().was], ["b", null]);
});

// HQ's question 10, which its doc asks too.
const both = (said) => { const doc = asking({ questions: [{ ...asking().questions[0], id: "10" }, { ...asking().questions[0], id: "11", key: "k2" }] }); return { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said } } }; };

test("a board question answered on the Docs page, or changed since, still says so once the doc drops it", async () => {
  const { row, cx, tick } = await answerHQ({ shared: both({ k1: { pick: "b", sent: Date.now() } }) });
  tick();
  const shared = host.state.shared["tc.docs.questions"];
  host.state.shared["tc.docs.questions"] = [];
  assert.match(text(row("question-row-10")), /·Sent 10b, one list/);

  host.state.shared["tc.docs.questions"] = shared;
  click(row("question-row-10"), cx);
  click(row("choice-10-a"), cx);
  host.state.shared["tc.docs.questions"] = [];
  assert.match(text(row("question-row-10")), /·10a, three sections/);
  assert.match(text(row("send-bar-hq")), /Send 10a to hq/);
});

test("a pick doesn't move to a choice HQ reworded, and a question sent isn't sent for the new ones", async () => {
  const files = { [BOARD]: board }, { row, cx, sections } = await open({ files });
  for (const id of ["question-row-10", "choice-10-a"]) click(row(id), cx);
  files[BOARD] = board.replace("a, pick: three sections / b: one list", "a, pick: one list / b: three sections");
  await sections.load(cx);
  assert.match(text(row("question-row-10")), /·pick 10a, one list/);
});

test("a doc the board names keeps its row while it asks something the board doesn't", async () => {
  const { ids } = await open({ shared: both({}) });
  assert.ok(ids().includes(`needs-${PICKS}`));
  host.state.shared["tc.docs.answers"] = { [asking().key]: { said: { k2: { pick: "a", sent: 1 } } } };
  assert.ok(!ids().includes(`needs-${PICKS}`));
});

test("two questions with one number don't share a row, and a finished send leaves another session's open", async () => {
  const doc = asking({ questions: [{ ...asking().questions[0], id: "9" }] });
  let finish;
  const { row, cx, rows } = await open({ shared: { "tc.docs.needs": [], "tc.docs.questions": [{ ...doc, key: "~/other.md", path: "/other.md" }] }, hc: () => new Promise((resolve) => { finish = resolve; }) });
  const named = () => findAll({ children: rows() }, (n) => n.elementId).map((n) => n.elementId);
  assert.equal(new Set(named()).size, named().length);

  for (const id of ["question-row-9", "choice-9-a", "send-hq", "question-row-/other.md-k1"]) click(row(id), cx);
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.match(text(row("question-row-9")), /Sent 9a/);
  assert.ok(row("choice-/other.md-k1-a"));
});

const docsAnswer = (key = "k1") => host.state.shared["tc.docs.answers"][asking().key].said[key];

test("a doc that asks the board's question under another number, or none, isn't listed as well", async () => {
  const doc = asking({ questions: [{ ...asking().questions[0], id: null }] });
  const { ids } = await open({ shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] } });
  assert.deepEqual(ids(), ["rule-answer", "section-answer", "question-9", "question-10", "send-bar-hq"]);
});

test("an answer changed but never sent doesn't hold a doc that no longer asks that question", async () => {
  const doc = asking({ needs: false }), gone = { pick: "b", was: { pick: "a", sent: 1 } };
  const { ids } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { old: gone } } } } });
  assert.deepEqual(ids(), []);
});

test("a board question's answer is the one Docs keeps, whichever place changed it last", async () => {
  const { row, cx, tick } = await answerHQ({ shared: both({}) }), asks = host.state.shared["tc.docs.questions"];
  for (const id of ["question-row-10", "choice-10-a", "send-hq"]) click(row(id), cx);
  await settle();
  host.state.shared["tc.docs.questions"] = [];
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  assert.equal(docsAnswer().pick, "b", "changed here after the doc stopped asking");
  click(row("send-hq"), cx);
  await settle();
  host.state.shared["tc.docs.questions"] = asks;
  tick();
  assert.match(text(row("question-row-10")), /Sent 10b/);

  host.state.shared["tc.docs.answers"] = { [asking().key]: { said: { k1: { pick: null, note: null, sent: null, was: { pick: "b", sent: 1 } } } } };
  assert.match(text(row("question-row-10")), /·pick 10a/, "taken back on the Docs page");
});

test("a pick made before Docs had read the doc moves to it", async () => {
  const { row, cx, tick } = await open({ shared: { "tc.docs.needs": [] } });
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  Object.assign(host.state.shared, both({}));
  tick();
  assert.equal(docsAnswer().pick, "b");
  assert.deepEqual(host.state.shared["tc.side.answers"].said, {});
});

test("taking a change back keeps a note written since, which still has to go", async () => {
  const doc = asking(), { sections, row } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "b", note: "after lunch", was: { pick: "a", sent: 1 } } } } } } });
  const [group] = sections.answers().groups;
  sections.answering.pick(group, group.asks[0], "b");
  assert.deepEqual([docsAnswer().pick, docsAnswer().note, docsAnswer().sent], ["a", "after lunch", null]);
  assert.match(text(row(`send-bar-${PICKS}`)), /Send 1a/);
});

test("a question already answered stays answered when the session rewords it in the doc, during the send or after", async () => {
  let finish;
  const { row, cx, tick, ids, sections } = await open({ shared: both({ k2: { pick: "a", sent: 1 } }), hc: () => new Promise((resolve) => { finish = resolve; }) }), [doc] = host.state.shared["tc.docs.questions"];
  const reword = (key) => { host.state.shared["tc.docs.questions"] = [{ ...doc, questions: [{ ...doc.questions[0], key, title: `Reworded ${key}` }, doc.questions[1]] }]; tick(); };
  for (const id of ["question-row-10", "choice-10-b", "send-hq"]) click(row(id), cx);
  reword("k8");
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.match(text(row("question-row-10")), /·Sent 10b/);
  reword("k9");
  assert.match(text(row("question-row-10")), /·Sent 10b/);
  assert.ok(!ids().includes(`needs-${PICKS}`), "its new words aren't a second question");
  const [group] = sections.answers().groups, other = { ...group.asks.find((ask) => ask.id === "10"), id: "11", key: "k2" };
  assert.equal(sections.answering.asksMore(PICKS, [{ ...group, asks: [...group.asks, other] }]), false, "nor with the doc's other question on the board too");
});

test("a pick on its way as Docs first reads its doc is marked sent", async () => {
  let finish;
  const { row, cx, tick } = await open({ shared: { "tc.docs.needs": [] }, hc: () => new Promise((resolve) => { finish = resolve; }) });
  for (const id of ["question-row-10", "choice-10-b", "send-hq"]) click(row(id), cx);
  Object.assign(host.state.shared, both({}));
  tick();
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  tick();
  assert.match(text(row("question-row-10")), /·Sent 10b/);
  assert.ok(docsAnswer().sent);
});

test("a doc last saved before yesterday is left to the Docs page, and one from yesterday's first minute isn't", async () => {
  const start = new Date(); start.setDate(start.getDate() - 1); start.setHours(0, 0, 0, 0);
  const [a, b] = needs, { ids, sections } = await open({ terminals: [], shared: { "tc.docs.needs": [{ ...a, at: start.getTime() }, { ...b, at: start.getTime() - 1 }] } });
  assert.deepEqual(ids(), ["rule-answer", "section-answer", `needs-${a.path}`]);
  host.state.shared["tc.docs.questions"] = [asking({ at: start.getTime() - 1 })];
  assert.deepEqual(ids(), ["rule-answer", "section-answer", `needs-${a.path}`], "nor its questions");
  assert.match(sections.railCount(theme(), () => {}) && text(sections.railCount(theme(), () => {})), /^1$/);
});
