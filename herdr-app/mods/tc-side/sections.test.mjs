import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, loadMod, find, findAll, kids, style, text, theme } from "../../test/fake-host.mjs";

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
  const ticks = [], cx = { redraws: 0, after: [], timer: { every: (_ms, fn) => ticks.push(fn), after: (_ms, fn) => cx.after.push(fn) }, notify() { cx.redraws++; }, stop_propagation() {}, sleep: () => new Promise(() => {}), spawn: (fn) => fn(cx) };
  const sections = new Sections(cx, true);
  await sections.load(cx);
  const rows = () => sections.rows(theme(), 362);
  return { sections, cx, rows, tick: () => ticks.forEach((t) => t(cx)), ids: () => rows().map((r) => r.elementId), row: (id) => find({ children: rows() }, id) };
}
// Inbox's line and heading, which are there with nothing under them too.
const EMPTY = ["rule-answer", "section-answer"];
const click = (el, cx) => el.handlers.on_click({}, cx);

test("Inbox lists HQ's questions with who asked and the pick, then the docs no question names, and counts both", async () => {
  const { ids, row } = await open();

  assert.deepEqual(ids(), ["rule-answer", "section-answer", "question-9", "question-10", `needs-${needs[1].path}`]);
  assert.equal(text(row("section-answer")), "Inbox3Use all recommended");
  assert.equal(text(row("question-10")), "10Menu lookRecommended 10a: three sections");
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

test("the line under a question is a sentence on up to two lines, and resting on it shows every choice whole", async () => {
  const why = "It keeps one list to scan, and the counts stay in sight while the rest of the sidebar scrolls under them all day.";
  const doc = asking({ questions: [{ ...asking().questions[0], options: [{ letter: "a", label: "One list", why, more: `${why} It costs a row.`, recommended: true }, { letter: "b", label: "Two", why: "More room.", recommended: false }] }] });
  const id = `${PICKS}-k1`, { row, cx } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } }), says = () => row(`says-${id}`);
  assert.match(text(says()), /^Recommended 1a: One list\. It keeps one list/);
  assert.equal(kids(says()).length, 2);
  assert.equal(row(`question-row-${id}`).tip, undefined, "a tooltip would open over the card");
  const card = () => text(row(`question-${id}-card`).card);
  assert.equal(card(), `1. Where does sign-in go?Asked by fix-sign-inaOne listRecommended${why} It costs a row.bTwoMore room.`);

  for (const at of [`question-row-${id}`, `choice-${id}-b`]) click(row(at), cx);
  assert.equal(text(says()), "fix-sign-in", "its open choices say the rest");
  assert.equal(row(`question-${id}-card`), null);
  click(row(`question-row-${id}`), cx);
  assert.equal(text(says()), "Your pick 1b: Two");
  assert.match(card(), /aOne listRecommended.*bTwoYour pick/);
});

test("one press takes every recommended pick, sends nothing, and leaves a pick already made", async () => {
  const other = asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" } });
  const { row, cx, sent } = await answerHQ({ shared: { "tc.docs.needs": [], "tc.docs.questions": [other] } });
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  assert.equal(row("recommend-all").tip, "Pick 9a 1a. Nothing goes out until you press Send.");
  let stopped = 0; cx.stop_propagation = () => { stopped++; };
  click(row("recommend-all"), cx);
  assert.equal(stopped, 1, "or the press would fold the section too");
  assert.deepEqual([text(row("send-hq")), text(row("send-/other.md"))], ["Send 9a 10b to hq", "Send 1a to other"]);
  assert.deepEqual(sent, []);
  assert.equal(row("recommend-all"), null, "nothing is left to take");
});

test("while one session's answers are on their way, one press takes the picks of the others only", async () => {
  const other = asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" } });
  const { row, cx } = await open({ shared: { "tc.docs.needs": [], "tc.docs.questions": [other] }, hc: () => new Promise(() => {}) });
  for (const id of ["question-row-10", "choice-10-b", "send-hq"]) click(row(id), cx);
  assert.equal(row("recommend-all").tip, "Pick 1a. Nothing goes out until you press Send.");
});

test("the tag leads the reason when it doesn't fit beside the name, shortened where it would break", async () => {
  const doc = asking(), { sections, row, cx } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } });
  click(row(`question-row-${PICKS}-k1`), cx);
  const at = (width) => text(find({ children: sections.rows(theme(), width) }, `choice-${PICKS}-k1-a`));
  assert.match(at(362), /came fromRecommendedIt's/);
  assert.match(at(234), /came fromRecommended: It's/);
  assert.match(at(160), /came fromRec: It's/);

  // HQ's board gives no reasons, so there the tag leads the name, and never has a line to itself.
  const drawn = async (name, width) => {
    const { sections, row, cx } = await open({ files: { [BOARD]: board.replace("three sections", name) } });
    click(row("question-row-10"), cx);
    return text(find({ children: sections.rows(theme(), width) }, "choice-10-a"));
  };
  assert.equal(await drawn("a page of its own in Docs", 234), "aRecommended: a page of its own in Docs");
  assert.equal(await drawn("documentation for every separate panel", 234), "aRec: documentation for every separate panel");
});

test("a question with a pick goes quiet, so red marks only what is left", async () => {
  const { row, cx } = await open(), color = (id) => style(findAll(row(`question-row-${id}`), (n) => n.kind === "div" && text(n) === id)[0], "text_color");
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  assert.deepEqual([color("9"), color("10")], [theme().ansi9, theme().dim]);
});

test("the control for every pick gets shorter before it would crowd the heading, and one question has no all", async () => {
  const { sections, cx, row } = await open(), at = (width) => text(find({ children: sections.rows(theme(), width) }, "recommend-all"));
  assert.deepEqual([at(362), at(218), at(160)], ["Use all recommended", "Use recommended", "Use all"]);
  for (const id of ["question-row-9", "choice-9-a"]) click(row(id), cx);
  assert.deepEqual([at(362), at(160)], ["Use recommended", "Use pick"]);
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
  assert.equal(row("send-bar-hq"), null, "nothing is picked beforehand");

  click(row("question-row-10"), cx);
  click(row("choice-10-b"), cx);
  click(row("question-row-10"), cx);
  assert.equal(text(row("question-row-10")), "10Menu lookYour pick 10b: one list");
  assert.equal(text(row("send-bar-hq")), "Send 10b to hq");
  click(row("recommend-all"), cx);
  assert.equal(text(row("send-bar-hq")), "Send 9a 10b to hq", "a choice already made stays");
  click(row("send-hq"), cx);
  await settle();

  assert.deepEqual(sent, [["send", "t1", "9a 10b\n\nAnswered in the sidebar."]]);
  assert.equal(text(row("question-row-10")), "Menu lookSent 10b: one list");
  assert.equal(row("send-bar-hq"), null);
  assert.equal(text(row("section-answer")), "Inbox1", "the doc is what's left");
});

test("a sent answer can be changed and sent again, and stays sent after a restart", async () => {
  const { row, cx, sent } = await answerHQ();
  for (const id of ["question-row-9", "choice-9-a"]) click(row(id), cx);
  click(row("send-hq"), cx);
  await settle();

  const { Sections } = await loadMod("tc-side/sections.js"), again = new Sections(cx, false), at = (id) => find({ children: again.rows(theme(), 362) }, id);
  await again.load(cx);
  assert.equal(text(at("question-row-9")), "Save the ruleSent 9a: yes");
  click(at("question-row-10"), cx);
  click(at("choice-10-a"), cx);
  click(at("choice-10-b"), cx);
  click(at("choice-10-b"), cx);
  assert.equal(at("send-bar-hq"), null, "a second click takes a pick back");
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
  assert.equal(text(row("send-hq")), "Send 10a to hq", "a board that couldn't be read for a moment changes nothing");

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
  assert.deepEqual(ids(), ["rule-answer", "section-answer", `question-${PICKS}-k1`, `needs-${needs[1].path}`]);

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
  assert.match(text(row("question-row-10")), /lookSent 10b: one list/);
});

test("with no HQ running an old board asks nothing, and the docs still show", async () => {
  for (const terminals of [[], [{ ...hq, state: "finished" }], [{ ...hq, program: { name: "pwsh", agent: false } }]]) {
    const { ids } = await open({ terminals });
    assert.deepEqual(ids(), ["rule-answer", "section-answer", ...needs.map((d) => `needs-${d.path}`)]);
  }
});

test("a board of an HQ on another machine asks nothing here", async () => {
  const { ids } = await open({ terminals: [{ ...hq, address: "vps/t1" }], shared: {} });
  assert.deepEqual(ids(), EMPTY);
});

test("questions that can't be read are never called clear", async () => {
  const none = { terminals: [hq], shared: {} }, empty = { [BOARD]: "## Needs you\n\n- A note with no number." };
  const says = async (state) => text((await open({ ...none, ...state })).row("section-answer"));
  assert.equal(await says({ files: empty }), "InboxNothing needs you");
  const unread = "InboxCan't read HQ's questions";
  for (const [why, state, line] of [
    ["HQ runs and has no board", { files: {} }, unread],
    ["HQ is on another machine", { files: empty, terminals: [{ ...hq, address: "vps/t1" }] }, unread],
    ["a second HQ is on another machine", { files: empty, terminals: [hq, { ...hq, address: "vps/t1" }] }, unread],
    ["a numbered line isn't in the board's shape", { files: { [BOARD]: "## Needs you\n\n- 9. Save the rule or not?" } }, unread],
    ["the board asks, and its HQ is being replaced", { terminals: [{ ...hq, labels: { "tc.agent": "hq-retired" } }] }, "InboxHQ closed with 2 questions open"],
    ["the same with one", { files: { [BOARD]: "## Needs you\n\n- 9. ui: Save the rule (a, pick: yes / b: no)" }, terminals: [] }, "InboxHQ closed with 1 question open"],
    // Known in a moment, so nothing flashes by first.
    ["Herdr lost this computer's terminals", { files: empty, machines: [{ name: null, layout: "unavailable" }] }, "Inbox"],
    ["another machine is still connecting", { files: empty, machines: [{ name: null, layout: "ready" }, { name: "vps", layout: "loading" }] }, "Inbox"],
  ]) assert.equal(await says(state), line, why);
  assert.equal(await says({ files: empty, machines: [{ name: null, layout: "ready" }, { name: "vps", layout: "unavailable" }] }), "InboxNothing needs you", "an offline machine asks nothing now");
});

test("a board that can't be read for a moment keeps its questions, and is read again soon", async () => {
  const { sections, cx, row } = await open({ shared: {} }), read = host.state.readTextFile;
  const before = text(row("section-answer"));
  assert.match(before, /^Inbox/);
  host.state.readTextFile = async () => { throw new Error("busy"); };
  await sections.load(cx);
  assert.equal(text(row("section-answer")), before);
  host.state.readTextFile = async (path) => (path === BOARD ? "## Needs you\n" : read(path));
  await cx.after.pop()(cx);
  await new Promise((done) => setTimeout(done));
  assert.equal(text(row("section-answer")), "InboxNothing needs you");
  host.state.readTextFile = async () => { throw new Error("busy"); };
  await sections.load(cx);
  assert.equal(text(row("section-answer")), "InboxCan't read HQ's questions", "clear a moment ago, and not known now");

  const failed = await open({ terminals: [], shared: {}, readTextFile: async () => { throw new Error("busy"); } });
  assert.equal(text(failed.row("section-answer")), "InboxCan't read HQ's questions", "not known yet");
});

test("the tint behind Inbox is red while something waits, green when all is clear, and gone until that's known", async () => {
  const hues = (el) => findAll(el, (n) => n.kind === "paint_path").map((n) => n.arg.stops[0].color.slice(0, -2));
  const none = { terminals: [], agents: [], shared: {}, files: {} };
  const waiting = await open();
  assert.deepEqual(hues(waiting.row("rule-answer")), [theme().blocked]);
  const clear = await open(none);
  assert.deepEqual(hues(clear.row("rule-answer")), [theme().ansi2]);
  const starting = await open({ ...none, machines: [{ name: null, layout: "loading" }] });
  assert.deepEqual(hues(starting.row("rule-answer")), []);
  assert.deepEqual(hues(waiting.sections.rule(theme(), "pipeline", 3)), [], "no other section has one");
});

test("with nothing to answer, one line says so, in green only when nothing anywhere needs you", async () => {
  const none = { terminals: [], agents: [], shared: {}, files: {}, localStorage: { pipeline: JSON.stringify({ folders: {}, repos: {} }) } }, check = (el) => findAll(el, (n) => n.kind === "svg").map((n) => [n.arg, style(n, "text_color")]);
  const { ids, row, cx } = await open(none);
  assert.equal(cx.redraws, 1, "drawn again once that's known");
  assert.deepEqual(ids(), EMPTY);
  assert.equal(text(row("section-answer")), "InboxNothing needs you");
  assert.deepEqual(check(row("section-answer")), [["mods/workspace-chrome/check.svg", theme().ansi2]]);
  assert.equal(row("section-answer").handlers.on_click, undefined, "there is nothing to fold");

  const { row: starting } = await open({ ...none, machines: [{ name: null, layout: "loading" }] });
  assert.deepEqual([text(starting("section-answer")), check(starting("section-answer"))], ["Inbox", []]);
});

test("with nothing to answer and an agent stopped on you, Inbox says which, in red, and a click goes to it", async () => {
  const agent = (address, name) => ({ address, name, status: "blocked", program: claude, state: "live", pane: `p-${address}` });
  const at = (...agents) => open({ terminals: agents, agents, shared: {}, files: {} });
  const hue = (page) => findAll(page.row("rule-answer"), (n) => n.kind === "paint_path").map((n) => n.arg.stops[0].color.slice(0, -2));
  const one = await at(agent("t9", "nav-menu"));
  assert.equal(text(one.row("section-answer")), "Inboxnav-menu needs you");
  assert.deepEqual(hue(one), [theme().blocked]);
  click(one.row("section-answer"), one.cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p-t9" }]);

  const two = await at(agent("t8", "csv"), agent("t9", "nav-menu"));
  assert.equal(text(two.row("section-answer")), "Inbox2 agents need you");
  assert.equal(two.row("section-answer").handlers.on_click, undefined, "there isn't one to go to");

  // Not known to be clear otherwise, and still true.
  const unread = await open({ terminals: [hq, agent("t9", "nav-menu")], agents: [agent("t9", "nav-menu")], shared: {}, files: {} });
  assert.equal(text(unread.row("section-answer")), "Inboxnav-menu needs you");
});

test("on a narrow sidebar what Inbox says gets shorter before it would be cut, with all of it on hover", async () => {
  const none = { terminals: [], agents: [], shared: {}, files: {} }, long = { address: "t9", name: "question-lines-two", status: "blocked", program: claude, state: "live" };
  const at = async (state, width) => { const el = find({ children: (await open(state)).sections.rows(theme(), width) }, "inbox-quiet"); return [text(el), el.tip]; };
  assert.deepEqual([await at(none, 362), await at(none, 234), await at(none, 160)], [["Nothing needs you", undefined], ["Nothing needs you", undefined], ["All clear", "Nothing needs you"]]);
  assert.deepEqual(await at({ ...none, terminals: [long], agents: [long] }, 160), ["1 needs you", "question-lines-two needs you"]);
});

test("folded by hand, Inbox still says so once nothing is left", async () => {
  const { row } = await open({ terminals: [], agents: [], shared: {}, files: {}, localStorage: { "answer.folded": "true" } });
  assert.equal(text(row("section-answer")), "InboxNothing needs you");
  assert.equal(findAll(row("section-answer"), (n) => n.kind === "svg").length, 1, "the check, and no chevron");
});

test("a session that ends shows under Finished with its last words, and still does after a restart", async () => {
  const one = { address: "t2", state: "live", program: claude, name: "nav-menu", status: "working", report: { msg: "The menu stays open now" } }, shell = { address: "t3", state: "live", program: { agent: false } };
  const real = Date.now;
  try {
    const { ids, rows, tick } = await open({ terminals: [one, shell], shared: {}, files: {} });
    assert.deepEqual(ids(), EMPTY);
    host.state.terminals = [shell];
    tick();
    Date.now = () => real() + 15000;
    tick();

    assert.deepEqual(ids().slice(2, 4), ["rule-finished", "section-finished"]);
    assert.match(text(rows()[4]), /^nav-menu\d+:\d\d[ap]mThe menu stays open now$/);

    const { Sections } = await loadMod("tc-side/sections.js");
    assert.equal(new Sections({}, false).rows(theme(), 362).length, 5);
  } finally { Date.now = real; }
});

test("a worker's saved report gives its outcome under Finished", async () => {
  const home = mkdtempSync(join(tmpdir(), "side-test-")), dir = join(home, ".local/state/hq/closes-archive"), p = (n) => String(n).padStart(2, "0"), d = new Date(Date.now() - 60000);
  mkdirSync(dir, { recursive: true });
  const file = `nav-menu-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.md`;
  writeFileSync(join(dir, file), "");
  const { rows } = await open({ home, terminals: [], shared: {}, readTextFile: async (path) => (path.endsWith(file) ? "The menu is **fixed**. More follows." : null) });

  assert.match(text(rows()[4]), /The menu is fixed\.$/);
});

test("a click on a section's heading folds it to its count, and the choice is kept", async () => {
  const { ids, row, cx } = await open();

  click(row("section-answer"), cx);

  assert.deepEqual(ids(), ["rule-answer", "section-answer"]);
  assert.equal(text(row("section-answer")), "Inbox3");
  const { Sections } = await loadMod("tc-side/sections.js");
  assert.equal(new Sections(cx, false).rows(theme(), 362).length, 2);
});

test("a long question takes two lines and no more, with the whole of it on hover", async () => {
  const long = "make the private test window open on a space of its own so that nothing in it can show or resize a terminal somebody is using right now in another window";
  const { row, cx } = await open({ files: { [BOARD]: `## Needs you\n- 3. hq: ${long} (pick a: yes)\n` }, shared: {} });

  const question = row("question-row-3"), says = row("says-3");
  const lines = (el) => findAll(el, (n) => n.calls?.some(([m, [v]]) => m === "h" && v === 18) && n.calls.some(([m]) => m === "truncate")).length;
  assert.equal(lines(question) - lines(says), 2);
  assert.ok(text(row("question-3-card").card).toLowerCase().startsWith(`3. ${long}`));
  click(question, cx);
  assert.ok(row("question-row-3").tip.toLowerCase().startsWith(long), "open too, where it has no card");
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
  assert.equal(count.tip, "Inbox: Save the rule, Menu look, Audit");
  assert.equal(find(draw(), "answer-clear"), null);
  assert.equal(find(find(draw(), "sheet-agents-rail"), "answer-count"), null, "a long list can't scroll it away");
});

test("folded with nothing to answer, a green check stands where the count was, unless an agent waits on you", async () => {
  const { draw } = await sidebar(44, { terminals: [], agents: [], shared: {}, files: {} });
  assert.equal(find(draw(), "answer-count"), null);
  assert.equal(find(draw(), "answer-clear").tip, "Nothing needs you");
  const stopped = { address: "t9", name: "nav-menu", status: "blocked", program: claude, seq: 1 };
  const page = await sidebar(44, { terminals: [{ ...stopped, state: "live" }], agents: [stopped], shared: {}, files: {} });
  assert.equal(find(page.draw(), "answer-clear"), null);
});

test("a click on the folded count unfolds the sidebar at Inbox, open even if it was folded", async () => {
  const { side, cx, draw } = await sidebar(44);
  localStorage.setItem("answer.folded", "true");

  click(find(draw(), "answer-count"), cx);
  assert.equal(host.ran.at(-1)[0], "layout.resize");
  host.state.sidebarWidth = 362;
  const list = kids(find(draw(), "sheet-agents")), went = () => side.scroll.scrolledTo.map((at) => list[at].elementId);
  assert.deepEqual(went(), [`needs-${needs[1].path}`], "its end first");
  cx.after.forEach((fn) => fn(cx));
  assert.deepEqual(went(), [`needs-${needs[1].path}`, "section-answer"], "then its heading, in case it's taller than the list");
  draw();
  assert.equal(side.scroll.scrolledTo.length, 2, "once, so the list can be scrolled after");
});

// Lays the sidebar out: every row of the list as tall as `tall` says (28 unless it says), under
// `agents` px of agents, in a list `room` px high scrolled to `y`.
async function short(room, { agents = 300, y = 0, tall = {}, ...state } = {}) {
  const page = await sidebar(362, state), { side, cx, draw } = page;
  const lay = (at = { y, room }) => {
    side.scroll.y = at.y;
    const root = draw();
    find(root, "agents-block").handlers.on_size_change({ height: agents }, cx);
    find(root, "sheet-agents-room").handlers.on_size_change({ height: at.room ?? room }, cx);
    for (const row of kids(find(root, "sheet-agents")).slice(1)) row.handlers.on_size_change?.({ height: row.elementId.startsWith("rule") ? 1 : tall[row.elementId] ?? 28 }, cx);
    return draw();
  };
  const below = (root) => { const el = find(root, "sections-below"); return el ? kids(el).map((k) => k.elementId) : []; };
  return { ...page, lay, below };
}

test("a heading below the edge stays at the bottom with its count, and goes once its own place is in sight", async () => {
  // Agents end at 300, then a line and the heading: 10 + 1 + 8 + 28 + 2 = 349. Four rows and the Send button follow.
  // A pixel off is in sight.
  const { lay, below } = await short(347);
  assert.deepEqual(below(lay()), ["section-answer"]);
  assert.equal(text(find(lay(), "sections-below")), "Inbox3");
  assert.deepEqual(below(lay({ y: 1 })), []);
  assert.deepEqual(below(lay({ y: 0, room: 348 })), []);
});

test("with nothing to answer, the line that says so is kept in sight too, with nothing to press", async () => {
  const { lay, below } = await short(300, { shared: {}, files: {}, terminals: [] });
  assert.deepEqual(below(lay()), ["section-answer"]);
  const kept = find(find(lay(), "sections-below"), "section-answer");
  assert.equal(text(kept), "InboxNothing needs you");
  assert.equal(kept.handlers.on_click, undefined);
});

test("several headings stack in order, and one is only let go when the ones after it leave it room", async () => {
  const ended = { live: {}, ended: [{ address: "t5", name: "audit", say: "Done.", at: Date.now() }] };
  const { lay, below } = await short(300, { localStorage: { sessions: JSON.stringify(ended) } });
  assert.deepEqual(below(lay()), ["section-answer", "section-finished"]);
  assert.deepEqual(below(lay({ y: 75 })), ["section-answer", "section-finished"], "349 is past 300 + 75 less Finished's 28, and a pixel");
  assert.deepEqual(below(lay({ y: 76 })), ["section-finished"]);
});

test("a click on a heading kept at the bottom opens its section and scrolls there", async () => {
  const { side, cx, lay, draw } = await short(300, { localStorage: { "answer.folded": "true" } });
  click(find(find(lay(), "sections-below"), "section-answer"), cx);
  const list = kids(find(draw(), "sheet-agents"));
  assert.equal(list[side.scroll.scrolledTo.at(-1)].elementId, `needs-${needs[1].path}`);
  assert.ok(find({ children: list }, "question-9"), "open again");
});

test("the Send button stays in reach once something is picked, until its own place is in sight", async () => {
  const { cx, lay, below, draw } = await short(420);
  assert.deepEqual(below(lay()), [], "nothing to send yet");
  click(find(draw(), "question-row-10"), cx);
  click(find(draw(), "choice-10-b"), cx);
  // 349, two questions of 28, then the button's own 28.
  assert.deepEqual(below(lay()), ["send-bar-hq"]);
  assert.equal(text(find(find(lay(), "sections-below"), "send-hq")), "Send 10b to hq");
  assert.deepEqual(below(lay({ y: 12 })), ["send-bar-hq"], "its own place is in the list's fade, which would gray it");
  assert.deepEqual(below(lay({ y: 44 })), []);

  // With nothing under it there is no fade, so its own place will do as soon as it's in sight.
  const last = await short(420, { shared: {} });
  click(find(last.draw(), "question-row-10"), last.cx);
  click(find(last.draw(), "choice-10-b"), last.cx);
  assert.deepEqual([below(last.lay({ y: 11 })), below(last.lay({ y: 12 }))], [["send-bar-hq"], []]);
  assert.deepEqual(below(lay({ y: 0, room: 340 })), ["section-answer"], "with its section out of sight, the heading leads there");
  assert.deepEqual(below(lay({ y: 0, room: 375 })), ["section-answer"], "and so it does where the button would cover the heading");
  assert.deepEqual(below(lay({ y: 0, room: 376 })), ["send-bar-hq"]);
});

test("with picks for two sessions, the Send button kept is the open question's", async () => {
  const { side, cx, lay, below } = await short(380, { shared: { "tc.docs.needs": [], "tc.docs.questions": [asking({ path: `${HOME}/docs/menu.md`, key: "~/docs/menu.md" })] } });
  lay();
  const [first, second] = side.sections.answers().groups;
  for (const group of [first, second]) side.sections.answering.pick(group, group.asks[0], group.asks[0].options[0].letter);
  assert.deepEqual(below(lay()), [`send-bar-${first.id}`]);
  side.sections.answering.opened = `${second.id}|${second.asks[0].key}`;
  assert.deepEqual(below(lay()), [`send-bar-${second.id}`]);
});

test("the list draws again when scrolling changes what is kept at the bottom, not on every step", async () => {
  const { side, cx, lay, draw } = await short(340);
  lay();
  side.fadesDrawn = "bottom"; side.scroll.content = 9999;
  const wheel = (y) => { const before = cx.redraws; side.scroll.y = y; find(draw(), "sheet-agents").handlers.on_scroll_wheel({}, cx); return cx.redraws - before; };
  const moves = (from, to) => { side.scroll.y = from; draw(); const before = cx.redraws; side.scroll.y = to; side.sections.moved(cx); return cx.redraws - before; };
  assert.equal(moves(0, 7), 0);
  assert.equal(moves(7, 8), 1);
  assert.equal(moves(8, 40), 0);
  assert.equal(wheel(41), 0);
});

test("with no agents a heading below the edge is still kept, and at 200% zoom the same list keeps the same ones", async () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ path: `${HOME}/docs/d${i}.md`, title: `Doc ${i}`, ask: "Choose.", at: Date.now() }));
  const ended = { live: {}, ended: [{ address: "t5", name: "audit", say: "Done.", at: Date.now() }] };
  const state = { terminals: [], agents: [], files: {}, shared: { "tc.docs.needs": many }, localStorage: { sessions: JSON.stringify(ended) } };
  const { lay, below } = await short(200, { agents: 0, ...state });
  assert.deepEqual(below(lay()), ["section-finished"]);

  // Sizes come in window pixels, twice the script's: 56 is a 28px row.
  const big = await short(400, { agents: 0, settings: { zoom: 2 }, ...state });
  const tall = (px) => Object.fromEntries(["section-answer", "section-finished", ...many.map((d) => `needs-${d.path}`)].map((id) => [id, px]));
  const at = await short(800, { agents: 0, settings: { zoom: 2 }, tall: tall(56), ...state });
  assert.deepEqual(below(big.lay()), ["section-finished"]);
  // 10 + .5 + 8 + 28 + 2 and ten rows of 28 end at 328.5; the next heading at 377.
  assert.deepEqual(at.below(at.lay({ y: 0, room: 750 })), ["section-finished"]);
  assert.deepEqual(at.below(at.lay({ y: 0, room: 754 })), []);
});

test("folded with something kept at the bottom, nothing there asks for another draw", async () => {
  const { side, cx, lay, draw } = await short(420);
  click(find(draw(), "question-row-10"), cx);
  click(find(draw(), "choice-10-b"), cx);
  lay();
  host.state.sidebarWidth = 44; draw();
  const group = side.sections.answers().groups[0];
  side.sections.answering.keep(group.asks.find((ask) => ask.id === "10"), { pick: "b", sent: Date.now() });
  const before = cx.redraws;
  side.sections.moved(cx);
  assert.equal(cx.redraws, before);
});

test("opening a question brings its choices into view", async () => {
  const { side, cx, draw } = await sidebar(362);
  click(find(draw(), "question-row-10"), cx);
  const list = kids(find(draw(), "sheet-agents"));
  assert.equal(list[side.scroll.scrolledTo.at(-1)].elementId, "question-10");
  const before = side.scroll.scrolledTo.length;
  click(find(draw(), "question-row-10"), cx);
  draw();
  assert.equal(side.scroll.scrolledTo.length, before, "closing one moves nothing");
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
  assert.match(text(drawn[4]), /^nav-menu/);
});

test("while Herdr is still loading this computer's terminals, none count as ended", async () => {
  const { drawn } = await closed({}, { machines: [{ name: null, layout: "loading" }] });
  assert.deepEqual(drawn.map((r) => r.elementId), EMPTY);
  assert.deepEqual((await closed({}, { machines: [{ name: null, layout: "unavailable" }] })).drawn.map((r) => r.elementId), EMPTY, "or while it has lost them");
  assert.equal((await closed({}, { machines: [{ name: null, layout: "ready" }, { name: "vps", layout: "unavailable" }] })).drawn.length, 5, "another machine doesn't matter");
});

test("a session's last words are its own, not the count of commands it left running", async () => {
  const real = Date.now;
  try {
    const { tick, rows } = await open({ shared: {}, files: {}, terminals: [worker(), shell] });
    host.state.terminals = [worker({ report: { msg: "1 shell still running" } }), shell]; tick();
    host.state.terminals = [shell]; tick();
    Date.now = () => real() + 15000; tick();
    assert.match(text(rows()[4]), /The menu stays open$/);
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
  assert.equal(rows().length, EMPTY.length);

  files[BOARD] = "## Needs you\n- 1. hq: first (pick a: yes)\n";
  naps.shift()();
  await settle();
  assert.equal(text(rows()[2]), "1FirstRecommended 1a: yes");

  files[BOARD] = "## Needs you\n- 2. hq: second (pick a: yes)\n";
  saves.at(-1)();
  await settle(); naps.shift()(); await settle();
  assert.equal(text(rows()[2]), "2SecondRecommended 2a: yes");
  assert.equal(naps.length, 0, "then it waits for the next save instead of reading again");

  files[BOARD] = "## Needs you\n- 3. hq: third (pick a: yes)\n";
  saves.at(-1)();
  await settle(); naps.shift()(); await settle();
  assert.equal(text(rows()[2]), "3ThirdRecommended 3a: yes", "and every save after it");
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
  assert.deepEqual(page.ids(), EMPTY, "a minute after it went, it's gone");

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
  assert.match(text(row("question-row-10")), /lookSent 10b: one list/);

  host.state.shared["tc.docs.questions"] = shared;
  click(row("question-row-10"), cx);
  click(row("choice-10-a"), cx);
  host.state.shared["tc.docs.questions"] = [];
  click(row("question-row-10"), cx);
  assert.match(text(row("question-row-10")), /Your pick 10a: three sections/);
  assert.match(text(row("send-bar-hq")), /Send 10a to hq/);
});

test("a pick doesn't move to a choice HQ reworded, and a question sent isn't sent for the new ones", async () => {
  const files = { [BOARD]: board }, { row, cx, sections } = await open({ files });
  for (const id of ["question-row-10", "choice-10-a"]) click(row(id), cx);
  files[BOARD] = board.replace("a, pick: three sections / b: one list", "a, pick: one list / b: three sections");
  await sections.load(cx);
  assert.match(text(row("question-row-10")), /Recommended 10a: one list/);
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
  assert.deepEqual(ids(), ["rule-answer", "section-answer", "question-9", "question-10"]);
});

test("an answer changed but never sent doesn't hold a doc that no longer asks that question", async () => {
  const doc = asking({ needs: false }), gone = { pick: "b", was: { pick: "a", sent: 1 } };
  const { ids } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { old: gone } } } } });
  assert.deepEqual(ids(), EMPTY);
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
  assert.match(text(row("question-row-10")), /Recommended 10a/, "taken back on the Docs page");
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
  assert.match(text(row("question-row-10")), /Sent 10b/);
  reword("k9");
  assert.match(text(row("question-row-10")), /Sent 10b/);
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
  assert.match(text(row("question-row-10")), /Sent 10b/);
  assert.ok(docsAnswer().sent);
});

test("a doc last saved before yesterday is left to the Docs page, and one from yesterday's first minute isn't", async () => {
  const start = new Date(); start.setDate(start.getDate() - 1); start.setHours(0, 0, 0, 0);
  const [a, b] = needs, { ids, sections } = await open({ terminals: [], shared: { "tc.docs.needs": [{ ...a, at: start.getTime() }, { ...b, at: start.getTime() - 1 }] } });
  assert.deepEqual(ids(), ["rule-answer", "section-answer", `needs-${a.path}`, "older-docs"]);
  host.state.shared["tc.docs.questions"] = [asking({ at: start.getTime() - 1 })];
  assert.deepEqual(ids(), ["rule-answer", "section-answer", `needs-${a.path}`, "older-docs"], "nor its questions");
  assert.equal(text(find(sections.rail(theme(), () => {}), "answer-count")), "1");
});

test("docs that asked before yesterday are one quiet line the count leaves out, and it opens the Docs list", async () => {
  const old = (n) => ({ path: `${HOME}/docs/old-${n}.md`, title: `Old ${n}`, ask: "Choose.", at: Date.now() - n * 86400000 });
  const { row, ids } = await open({ shared: { "tc.docs.needs": [...needs, old(3), old(9)] } });
  assert.equal(text(row("older-docs")), "2 older waiting");
  assert.equal(text(row("section-answer")), "Inbox3Use all recommended");
  click(row("older-docs"));
  assert.equal(host.state.shared["tc.docs.open"].path, null);
  assert.equal(host.ran.at(-1)[0], "tab.new");

  // One whose doc asks more than the board does is still counted.
  host.state.shared["tc.docs.needs"] = [{ ...old(3), path: PICKS }];
  const two = asking(), q = two.questions[0];
  host.state.shared["tc.docs.questions"] = [{ ...two, at: old(3).at, questions: [{ ...q, id: "10" }, { ...q, key: "k2", id: "11" }] }];
  assert.ok(ids().includes("older-docs"));
  host.state.shared["tc.docs.questions"] = [];
  // One a board question already asks isn't counted again.
  host.state.shared["tc.docs.needs"] = [{ ...old(3), path: PICKS }];
  assert.ok(!ids().includes("older-docs"));

  // With nothing newer, the line is still there, under a heading with no count.
  const alone = await open({ terminals: [], files: {}, shared: { "tc.docs.needs": [old(3)] } });
  assert.deepEqual(alone.ids(), ["rule-answer", "section-answer", "older-docs"]);
  assert.equal(text(alone.row("section-answer")), "Inbox");
  assert.equal(alone.sections.rail(theme(), () => {}), null);
});

test("an answer changed after it was sent stays with its question when the doc is reworded", async () => {
  const q = { key: "k1", id: "10", title: "Menu look", options: [{ letter: "a", label: "three sections", why: "", recommended: true }, { letter: "b", label: "one list", why: "", recommended: false }] };
  const { row, cx } = await answerHQ({ shared: { "tc.docs.needs": needs, "tc.docs.questions": [asking({ questions: [q] })] } });
  for (const id of ["question-row-10", "choice-10-a", "send-hq"]) click(row(id), cx);
  await settle();
  click(row("question-row-10"), cx);
  click(row("choice-10-b"), cx);
  host.state.shared["tc.docs.questions"] = [asking({ questions: [{ ...q, key: "k9", title: "Menu look, reworded" }] })];
  click(row("question-row-10"), cx);
  assert.match(text(row("question-row-10")), /10b: one list$/);
  assert.match(text(row("send-bar-hq")), /Send 10b to hq/);
});
