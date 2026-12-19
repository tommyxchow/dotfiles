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

  assert.deepEqual(ids(), ["rule-answer", "section-answer", "question-9", "question-10", `needs-${needs[1].path}`]);
  assert.equal(text(row("section-answer")), "To answer3");
  assert.equal(text(row("question-10")), "10Menu looknav-menu·pick 10a, three sections");
});

test("a question that names a doc opens it, one that doesn't goes to HQ, and a doc's row opens the doc", async () => {
  const { row, cx } = await open();

  for (const id of ["question-10", "question-9", `needs-${needs[1].path}`]) click(row(id), cx);

  assert.deepEqual(host.ran, [[`tc-docs.read=${PICKS}`, undefined], ["pane.focus", { pane: "p1" }], [`tc-docs.read=${needs[1].path}`, undefined]]);
});

test("a question on a doc in its task's folder opens that doc", async () => {
  const nested = `${HOME}/docs/nav-menu/picks.md`;
  const { row, cx } = await open({ files: { [BOARD]: board.replace("~/.claude/plans/picks.md", "~/docs/nav-menu/picks.md"), [nested]: "# Picks" } });
  click(row("question-10"), cx);
  assert.deepEqual(host.ran[0], [`tc-docs.read=${nested}`, undefined]);
});

test("a question whose doc is gone, or isn't one the Docs page has, goes to HQ", async () => {
  const outside = board.replace("~/.claude/plans/picks.md", "~/notes/picks.md");
  for (const files of [{ [BOARD]: board }, { [BOARD]: outside, [`${HOME}/notes/picks.md`]: "# Picks" }]) {
    const { row, cx } = await open({ files });
    click(row("question-10"), cx);
    assert.deepEqual(host.ran, [["pane.focus", { pane: "p1" }]]);
  }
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

  const question = row("question-3");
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
