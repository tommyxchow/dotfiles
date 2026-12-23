import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { host, loadMod, find, findAll, icons, kids, layOut, seen as visible, style, text as drawn, theme, focus_handle, nested } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

// What is drawn, with the space that keeps a name and its words apart as a plain one.
const text = (el) => drawn(el).replaceAll("\u00a0", " "), seen = (el) => visible(el).replaceAll("\u00a0", " ");

const { NEXT } = await loadMod("../shared/motion.js"), { textPx } = await loadMod("../shared/lines.js"), { TEXT } = await loadMod("../shared/look.js"), { SEARCH } = await loadMod("../shared/search.js");
const HOME = "/fake/home", BOARD = `${HOME}/.local/state/hq/board.md`, PICKS = `${HOME}/.claude/plans/picks.md`;
const claude = { name: "Claude Code", key: "claude", agent: true };
const hq = { address: "t1", state: "live", program: claude, labels: { "tc.agent": "hq" } };
const board = `## Needs you
- 9. hq: save the rule (pick a: yes).
- 10. nav-menu: menu look (a, pick: three sections / b: one list). In ~/.claude/plans/picks.md.
`;
const needs = [{ path: PICKS, title: "Picks", ask: "Pick a look.", at: Date.now() }, { path: `${HOME}/.claude/plans/audit.md`, title: "Audit", ask: "Choose.", at: Date.now() - 1000 }];

// As if the pointer had been on a row long enough for its card to open.
const rested = (...parts) => { for (const { cards } of parts.filter(Boolean)) cards.warm = Boolean(cards.on); };
// The panel opened last. An answered question leaves the list, so `went` is what its row says on its way out, or "" for one
// that still waits, and `reopen` is a press on it there.
let latest;
function asked(id) {
  const { inbox } = latest; inbox.rows(theme(), 362);
  return inbox.answers().groups.flatMap((group) => group.asks.map((ask) => ({ inbox, group, ask, answer: inbox.answering.answer(ask) }))).find(({ ask }) => [ask.id, `${ask.path}-${ask.key}`].includes(id));
}
const went = (id) => { const { inbox, group, ask, answer } = asked(id) ?? {}; return answer?.sent ? seen(inbox.question(theme(), group, ask, 308, answer)) : ""; };
const reopen = (id, cx) => { const { inbox, group, ask, answer } = asked(id); find(inbox.question(theme(), group, ask, 308, answer), `question-row-${id}`).handlers.on_click({}, cx); };
async function open({ files = { [BOARD]: board, [PICKS]: "# Picks" }, ...state } = {}) {
  for (const one of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) one.box = one.left = null; // What the test before was typing.
  globalThis[Symbol.for("tc.side.pressed")]?.splice(0); // And what it had just picked.
  host.reset({
    terminals: [hq], agents: [{ address: "t1", pane: "p1" }], shared: { "tc.docs.needs": needs },
    readTextFile: async (path) => files[path] ?? null, ...state,
  });
  const ticks = [], cx = { new: (View, props) => nested(View, props, cx), focus_handle, redraws: 0, after: [], timer: { every: (_ms, fn) => ticks.push(fn), after: (ms, fn) => cx.after.push(Object.assign((...of) => fn(...of), { ms })) }, frames() { for (const fn of cx.after.filter(({ ms }) => ms === NEXT)) { cx.after.splice(cx.after.indexOf(fn), 1); fn(cx); } }, notify(row) { if (!row) cx.redraws++; }, stop_propagation() {}, sleep: (ms) => (ms > 100 ? new Promise(() => {}) : new Promise((done) => setImmediate(done))), spawn: (fn) => fn(cx) };
  const sections = latest = await panel(cx, true);
  await sections.load(cx);
  const rows = () => sections.rows(theme(), 362);
  const row = (id) => find({ children: rows() }, id), rest = (id) => { row(`row-${id}`).handlers.on_hover(true, cx); rested(sections.inbox, sections.under); return row(`${id}-inside`); };
  return { sections, cx, rows, tick: () => ticks.forEach((t) => t(cx)), ids: () => rows().map((r) => r.elementId), row, rest };
}
// Inbox and the sections under the agents as one list, from the top of the sidebar down.
async function panel(cx, persist) {
  const [{ Inbox }, { Sections }] = [await loadMod("tc-side/inbox.js"), await loadMod("tc-side/sections.js")], inbox = new Inbox(cx, persist), sections = new Sections(cx, persist);
  return {
    inbox, under: sections, answering: inbox.answering, load: async (cx) => { await inbox.load(cx); await sections.log.load(cx); },
    rows: (t, width) => { const rows = inbox.rows(t, width); return [inbox.rule(t), inbox.heading(t, width), ...inbox.top, ...rows, ...sections.rows(t, width)]; },
  };
}
// Inbox's line and heading, which are there with nothing under them too.
const EMPTY = ["rule-answer", "section-answer"];
// A click, and the two frames after which what it picked is kept or its Send goes. `tap` is the click alone.
const tap = (el, cx) => el.handlers.on_click({}, cx), click = (el, cx) => { tap(el, cx); cx?.frames?.(); };

test("Inbox lists HQ's questions with who asked and the pick, then the docs no question names, and counts both", async () => {
  const { ids, row } = await open();

  assert.deepEqual(ids(), ["rule-answer", "section-answer", "question-9", "question-10", `row-needs-${needs[1].path}`]);
  assert.equal(text(row("section-answer")), "Inbox3Use all recommended");
  assert.equal(text(row("question-10")), "10Menu looknav-menu · Picks");
});

test("a question with no choices to read opens its doc, or when it names none the Docs page has, a box to answer it in", async () => {
  const held = "## Needs you\n- 10. fonts: the serif font, on hold. In ~/.claude/plans/picks.md.\n", opens = [[`tc-docs.read=${PICKS}#10`, undefined]];
  const outside = held.replace("~/.claude/plans/picks.md", "~/notes/picks.md");
  for (const [files, ran] of [[{ [BOARD]: held, [PICKS]: "# Picks" }, opens], [{ [BOARD]: held }, []], [{ [BOARD]: outside, [`${HOME}/notes/picks.md`]: "# Picks" }, []]]) {
    const { row, cx } = await open({ files });
    click(row("question-row-10"), cx);
    assert.deepEqual([host.ran, Boolean(row("own-10"))], [ran, !ran.length]);
  }
  const { row, cx } = await open();
  click(row(`needs-${needs[1].path}`), cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${needs[1].path}`, undefined]]);
});

test("a question on a doc in its task's folder opens that doc", async () => {
  const nested = `${HOME}/docs/nav-menu/picks.md`;
  const { row, cx } = await open({ files: { [BOARD]: board.replace("~/.claude/plans/picks.md", "~/docs/nav-menu/picks.md"), [nested]: "# Picks" } });
  click(row("question-row-10"), cx);
  click(row("question-open-10"), cx);
  assert.deepEqual(host.ran[0], [`tc-docs.read=${nested}#10`, undefined]);
});

test("a closed question shows a button that opens its doc at that question, and opens nothing else", async () => {
  const { row, cx } = await open();
  let stopped = 0; cx.stop_propagation = () => { stopped++; };
  assert.equal(row("question-open-10").tip, "Open its doc at this question");
  click(row("question-open-10"), cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${PICKS}#10`, undefined]]);
  assert.equal(stopped, 1, "or the press would open its choices too");
  assert.deepEqual([row("question-open-9"), /No doc/.test(text(row("question-row-9")))], [null, false], "it names no doc");

  const unnumbered = asking({ questions: [{ ...asking().questions[0], id: null }] }), doc = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [unnumbered] } });
  click(doc.row(`question-open-${PICKS}-k1`), doc.cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${PICKS}#k1`, undefined]]);
});

test("the line under a question is one line, and resting on it shows every choice whole", async () => {
  const why = "It keeps one list to scan, and the counts stay in sight while the rest of the sidebar scrolls under them all day.";
  const doc = asking({ questions: [{ ...asking().questions[0], options: [{ letter: "a", label: "One list", why, more: `${why} It costs a row.`, recommended: true }, { letter: "b", label: "Two", why: "More room.", recommended: false }] }] });
  const id = `${PICKS}-k1`, { row, cx, rest } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } }), says = () => row(`says-${id}`);
  assert.equal(text(says()), "fix-sign-in · Picks");
  assert.equal(style(says(), "h"), 18);
  assert.equal(row(`question-row-${id}`).tip, undefined, "a tooltip would open over the card");
  const card = () => text(rest(`question-${id}`));
  assert.match(card(), /^1Where does sign-in go\?fix-sign-in.*AOne listRecommended/);
  assert.ok(card().includes(`${why} It costs a row.`) && card().includes("BTwoMore room."));

  for (const at of [`question-row-${id}`, `choice-${id}-b`]) click(row(at), cx);
  assert.equal(text(says()), "fix-sign-in · Picks", "its open choices say the rest");
  assert.equal(row(`row-question-${id}`), null);
  click(row(`question-row-${id}`), cx);
  assert.equal(text(says()), "fix-sign-in · Your pick 1B: TwoSend");
  assert.match(card(), /AOne listRecommended.*BTwoSend/);
});

test("one press takes every recommended pick, sends nothing, and leaves a pick already made", async () => {
  const other = asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" } });
  const { row, cx, sent } = await answerHQ({ shared: { "tc.docs.needs": [], "tc.docs.questions": [other] } });
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  assert.equal(row("recommend-all").tip, "Pick 9A 1A. Nothing goes out until you press Send.");
  let stopped = 0; cx.stop_propagation = () => { stopped++; };
  click(row("recommend-all"), cx);
  assert.equal(stopped, 1, "or the press would fold the section too");
  assert.deepEqual([text(row("send-all")), row("send-all").tip], ["Send 3", "Sends 9A 10B to HQ, 1A to other"]);
  assert.deepEqual(sent, []);
  assert.equal(row("recommend-all"), null, "nothing is left to take");
});

test("one press leaves a question with nothing recommended to you, on the board or in a doc", async () => {
  const none = asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" }, questions: [{ ...asking().questions[0], options: [{ letter: "a", label: "Delete them", why: "", recommended: false }, { letter: "b", label: "Keep them", why: "", recommended: false }] }] });
  const { row, cx, sent } = await answerHQ({ files: { [BOARD]: `${board}- 11. hq: delete the old copies? (a: yes / b: no)\n- 12 (old copies): delete them? a yes / b no.\n`, [PICKS]: "# Picks" }, shared: { "tc.docs.needs": [], "tc.docs.questions": [none] } });
  assert.equal(row("recommend-all").tip, "Pick 9A 10A. Nothing goes out until you press Send.");
  click(row("recommend-all"), cx);
  assert.deepEqual([row("send-all").tip, sent], ["Sends 9A 10A to HQ", []]);
  // Each can be taken back before it goes.
  click(row("question-row-10"), cx); click(row("choice-10-a"), cx);
  assert.deepEqual([row("send-all"), row("send-10"), Boolean(row("send-9"))], [null, null, true]);
});

test("while an answer is on its way, one press takes the picks of those left, for the same session too", async () => {
  const other = asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" } });
  const { row, cx } = await open({ shared: { "tc.docs.needs": [], "tc.docs.questions": [other] }, hc: () => new Promise(() => {}) });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  assert.equal(row("recommend-all").tip, "Pick 9A 1A. Nothing goes out until you press Send.");
});

test("only your pick has the fill, not the recommended choice, and what a choice gives up has a line of its own", async () => {
  const doc = asking({ questions: [{ ...asking().questions[0], options: [{ letter: "a", label: "One list", why: "It keeps one place to look; drops the tabs.", recommended: true }, { letter: "b", label: "Two", why: "More room.", recommended: false }] }] });
  const { row, cx } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } }), id = `${PICKS}-k1`;
  click(row(`question-row-${id}`), cx);
  const drawn = () => ["a", "b"].map((letter) => style(row(`choice-${id}-${letter}-picked`), "opacity"));
  assert.equal(text(row(`choice-${id}-a`)), "AOne listRecommendedIt keeps one place to look.Drops the tabs");
  assert.deepEqual(drawn(), [0, 0]);
  click(row(`choice-${id}-b`), cx);
  assert.deepEqual(drawn(), [0, 1]);
  assert.equal(text(row(`choice-${id}-b`)), "BTwoSendMore room.");
});

test("the tag goes over a name it would squeeze, and is never shortened", async () => {
  const doc = asking(), { sections, row, cx } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } });
  click(row(`question-row-${PICKS}-k1`), cx);
  const at = (width) => text(find({ children: sections.rows(theme(), width) }, `choice-${PICKS}-k1-a`));
  assert.match(at(420), /came fromRecommendedIt's/);
  // Send can come beside it, so there has to be room for both.
  for (const width of [362, 234, 160]) assert.match(at(width), /^ARecommendedThe page you came fromIt's/);

  // The same for a choice on HQ's board, which gives no reasons.
  const drawn = async (name, width) => {
    const { sections, row, cx } = await open({ files: { [BOARD]: board.replace("three sections", name) } });
    click(row("question-row-10"), cx);
    return text(find({ children: sections.rows(theme(), width) }, "choice-10-a"));
  };
  assert.equal(await drawn("a page of its own in Docs", 234), "ARecommendedA page of its own in Docs");
  assert.equal(await drawn("documentation for every separate panel", 234), "ARecommendedDocumentation for every separate panel");
  assert.equal(await drawn("the page you came from before you signed in", 362), "ARecommendedThe page you came from before you signed in", "one of two lines too, which it would squeeze both of");
});

test("a question with a pick goes quiet, so what is left stands out", async () => {
  const { row, cx } = await open(), color = (id) => style(findAll(row(`question-row-${id}`), (n) => n.kind === "div" && text(n) === id).at(-1), "text_color");
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  assert.deepEqual([color("9"), color("10")], [theme().muted, theme().dim]);
});

test("a row says what its session is for, else the doc it's in, and one with neither says what is recommended", async () => {
  const menu = { address: "t2", state: "live", name: "nav-menu", program: claude, status: "idle", labels: { "tc.goal": "The menu fits on a laptop" } };
  const { row, rest } = await open({ terminals: [hq, menu] });
  assert.equal(text(row("says-10")), "nav-menu · The menu fits on a laptop");
  assert.equal(text(row("says-9")), "HQ · Recommended 9A: yes");
  assert.match(text(rest("question-10")), /The menu fits on a laptop/);
  host.state.terminals = [hq];
  assert.match(text(row("says-10")), /^nav-menu · The menu fits on a laptop/, "once it has closed too, or the row would get shorter under a pointer");
  host.state.terminals = [hq, { ...menu, labels: {} }];
  assert.match(text(row("says-10")), /^nav-menu · Picks/, "a new session of that name is for something else");
});

test("an agent stopped on a prompt says what it's for too", async () => {
  const wk = { address: "t9", state: "live", name: "csv", program: claude, status: "blocked", labels: { "tc.goal": "Orders export as a file" } };
  const { row } = await open({ terminals: [hq, wk], agents: [{ address: "t9", pane: "p9", status: "blocked", program: claude }] });
  assert.match(text(row("stopped-t9")), /^csv· Orders export as a file/);
});

test("a doc's row starts with the first number it still asks, and says them all under its title", async () => {
  const drawn = async (ids, sent = [], ask = ids.length > 1 ? "Pick a look." : `${ids[0]}. Pick a look.`) => {
    const doc = asking({ questions: ids.map((id) => ({ ...asking().questions[0], id, key: `k${id}` })), to: { ...asking().to, guessed: true } });
    const { row } = await open({ files: {}, terminals: [], shared: { "tc.docs.needs": [{ ...needs[0], ask }], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: Object.fromEntries(sent.map((id) => [`k${id}`, { pick: "a", sent: Date.now() }])) } } } });
    return [text(row(`start-${PICKS}`)), text(row(`says-${PICKS}`)).split(" · ").at(-1)];
  };
  assert.deepEqual(await drawn(["84", "85", "86", "87", "88", "89", "90", "91"]), ["84", "84–91: Pick a look."]);
  assert.deepEqual(await drawn(["84", "85", "86", "87", "88", "89"], ["84"]), ["85", "85–89: Pick a look."], "one that's answered is off it");
  assert.deepEqual(await drawn(["99"]), ["99", "Pick a look."]);
  assert.deepEqual(await drawn(["30", "31"], [], "30. Which words? 31. How long?"), ["30", "30. Which words? 31. How long?"], "and once, where the doc's words have them");
  const { numbersOf } = await loadMod("tc-side/inbox.js");
  assert.deepEqual([["99"], ["84", "85"], ["84", "86", "87", "88"], ["1", "3", "5", "7", "8", "9"], []].map(numbersOf), ["99", "84, 85", "84, 86–88", "1, 3 +4", ""]);
});

test("on the narrowest sidebar a question's line still says which choice, recommended or picked", async () => {
  const { sections, row, cx } = await open(), says = (width, id = 10) => text(find({ children: sections.rows(theme(), width) }, `says-${id}`)), bunched = (words) => words.replaceAll(" ", "");
  assert.deepEqual([says(268, 9), says(160, 9)].map(bunched), ["HQ·Recommended9A:yes", "HQ·Rec9A:yes"]);
  for (const id of ["question-row-10", "choice-10-b", "question-row-10"]) click(row(id), cx);
  assert.deepEqual([says(268), says(160)].map(bunched), ["nav-menu·Yourpick10B:onelistSend", "nav-menu·Pick10B:onelistSend"]);
});

test("the control for every pick gets shorter before it would crowd the heading, and one question has no all", async () => {
  const { sections, cx, row } = await open(), at = (width) => text(find({ children: sections.rows(theme(), width) }, "recommend-all"));
  assert.deepEqual([at(362), at(270), at(256), at(160)], ["Use all recommended", "Use recommended", "Use all", "Use all"], "with the red dot's room taken off");
  for (const id of ["question-row-9", "choice-9-a"]) click(row(id), cx);
  assert.deepEqual([at(362), at(160)], ["Use recommended", "Use pick"]);
});

test("a question opens in place to its choices, one question at a time, and its doc is a button away", async () => {
  const { row, cx } = await open();
  assert.equal(row("choice-10-a"), null);

  click(row("question-row-10"), cx);
  assert.equal(text(row("choice-10-a")), "AThree sectionsRecommended");
  assert.equal(text(row("choice-10-b")), "BOne list");
  click(row("question-open-10"), cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${PICKS}#10`, undefined]]);

  click(row("question-row-9"), cx);
  assert.equal(row("choice-10-a"), null);
  assert.equal(row("question-open-9"), null, "it names no doc");
  click(row("question-row-9"), cx);
  assert.equal(row("choice-9-a"), null);
});

const answerHQ = (more = {}) => { const sent = []; return open({ hc: async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; }, ...more }).then((page) => ({ ...page, sent })); };
const settle = () => new Promise((resolve) => setImmediate(resolve));
// The box for your own words, and typing in it as Herdr has it: the words change, then the mod hears of it. Enter puts its
// line in before it says so.
const ownBox = (inbox = latest.inbox) => inbox.own.input;
function type(words, cx, inbox = latest.inbox) {
  const box = ownBox(inbox);
  box.listeners.focus({}, cx); box.set_value(words); box.set_selected_range({ start: words.length, end: words.length }); box.listeners.change({}, cx);
}
function enter(cx, { shift = false, inbox = latest.inbox } = {}) { inbox.rows(theme(), 362); type(`${ownBox(inbox).value()}\n`, cx, inbox); ownBox(inbox).listeners.submit({ shift }, cx); cx.frames?.(); }
const unfold = (row, id, cx, inbox = latest.inbox) => { click(row(`question-row-${id}`), cx); inbox.write(cx); };
const boardSaid = () => Object.values(host.state.shared["tc.side.answers"]?.said ?? {}).map(({ pick, note, sent }) => [pick, note, Boolean(sent)]);

// ---- the press, and what it does two frames later

test("a press shows at once, and is kept and sent two frames later, with nothing said to have gone before it has", async () => {
  let ends; const { row, cx, sent } = await answerHQ({ hc: (args) => { sent.push(args); return new Promise((resolve) => { ends = resolve; }); } }), kept = () => JSON.stringify(host.state.shared["tc.side.answers"]);
  click(row("question-row-10"), cx); row("question-10"); const before = kept();
  tap(row("choice-10-b"), cx);
  assert.deepEqual([style(row("choice-10-b-picked"), "opacity"), text(row("send-10")), kept()], [1, "Send", before], "keeping it draws every mod, so that waits");
  cx.frames(); assert.deepEqual(boardSaid().map(([pick]) => pick), ["b"]);

  const picked = kept(); tap(row("send-10"), cx);
  assert.deepEqual([style(row("send-10"), "opacity"), kept(), sent.length], [0.6, picked, 0]);
  tap(row("send-10"), cx); assert.equal(row("choice-10-a").handlers.on_click, undefined, "too late to change, and it goes once");
  cx.frames(); assert.deepEqual([sent.length, style(row("send-10"), "opacity")], [1, 0.6]);
  assert.doesNotMatch(text(row("question-10")), /Sent/, "it's only on its way");
  ends({ code: 0, stdout: "", stderr: "" }); await settle(); await settle();
  assert.match(went("10"), /Sent 10B/);
});

test("a pick and its Send both pressed within two frames go as that pick", async () => {
  const { row, cx, sent } = await answerHQ(); click(row("question-row-10"), cx); row("question-10");
  tap(row("choice-10-b"), cx); tap(row("send-10"), cx); cx.frames(); await settle();
  assert.match(sent[0][2], /^10b\n/);
});

test("a Send that can't go any more once its press has shown says so, and so does one that fails", async () => {
  const other = board.replace("three sections / b: one list", "tabs / b: one list"), cases = [
    [(page) => { page.files[BOARD] = other; return page.sections.load(page.cx); }, /didn't go to HQ: the question changed or went away while it waited/],
    [(page) => { page.files[BOARD] = "## Needs you\n"; return page.sections.load(page.cx); }, /didn't go to HQ: it wasn't there when this one's turn came|didn't go to HQ: the question changed or went away/],
    [() => { host.state.terminals = [{ ...hq, address: "t9" }]; }, /Couldn't send to HQ: it started again while this one waited/],
    [() => {}, /Couldn't send to HQ: down/],
  ];
  for (const [i, [change, why]] of cases.entries()) {
    const files = { [BOARD]: board, [PICKS]: "# Picks" }, page = await open({ files, hc: async (args) => { sent.push(args); return { code: 1, stdout: "", stderr: "down" }; } }), sent = []; page.files = files;
    const { row, rows, cx } = page; unfold(row, "10", cx); click(row("choice-10-b"), cx); tap(row("send-10"), cx);
    await change(page); const drawn = cx.redraws; cx.frames(); await settle(); await settle();
    assert.ok(cx.redraws > drawn, "drawn again, or it would stay dim and say nothing");
    assert.equal(sent.length, i === 3 ? 1 : 0); assert.match(text({ children: rows() }), why); assert.doesNotMatch(text({ children: rows() }), /Sent/);
  }
});

test("a reload between a press and what it does loses neither the pick nor the words, and sends nothing by itself", async () => {
  const page = await answerHQ(), { row, cx, sent } = page; unfold(row, "10", cx); type("but keep the count", cx); row("question-10");
  tap(row("choice-10-b"), cx);
  const first = new (await startedOver("picked"))(cx, true); await first.load(cx); page.cx.after.splice(0); // The old one's timers stop.
  assert.deepEqual(boardSaid(), [["b", "but keep the count", false]]);

  const bare = await answerHQ(); click(bare.row("question-row-10"), bare.cx); bare.row("question-10"); tap(bare.row("choice-10-b"), bare.cx); // With no words, no box hands it on.
  // All of a new copy's code is loaded again, so only what outlives that has it.
  const { Answering } = await loadMod("tc-side/answering.js?bare"); new Answering().catchUp();
  assert.deepEqual(boardSaid().map(([pick, , sent]) => [pick, sent]), [["b", false]]);

  const again = await answerHQ(); unfold(again.row, "10", again.cx); click(again.row("choice-10-b"), again.cx); type("and the names", again.cx); again.row("question-10");
  tap(again.row("send-10"), again.cx);
  const second = new (await startedOver("sending"))(again.cx, true); await second.load(again.cx);
  assert.deepEqual([boardSaid(), sent.length + again.sent.length], [[["b", "and the names", false]], 0]);
});

// ---- the box for your own words

test("an answer typed under a question goes on Enter, with every word on screen and to that question alone", async () => {
  const { row, cx, sent } = await answerHQ();
  click(row("question-row-9"), cx); click(row("choice-9-a"), cx);
  unfold(row, "10", cx);
  assert.deepEqual([text(row("own-hint-10")), row("send-10")], ["Write your own answer", null]);
  type("Two lists,", cx);
  assert.deepEqual([row("own-hint-10"), text(find(row("own-10"), "send-10"))], [null, "Send"], "from the first letter");
  enter(cx, { shift: true });
  assert.deepEqual([sent.length, ownBox().value()], [0, "Two lists,\n"], "Shift and Enter is a new line");
  type("Two lists,\nside by side", cx); enter(cx); await settle();
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /^10: Two lists,\n +side by side\n/, "sent before it had been kept");
  assert.doesNotMatch(sent[0][2], /9a/, "that one waits for its own Send");
  assert.match(went("10"), /Sent your note: Two lists, side by side$/);
});

test("words typed on a pick go with it as a note, from the pick's Send, and Enter with nothing to send does nothing", async () => {
  const { row, cx, sent } = await answerHQ();
  unfold(row, "10", cx);
  enter(cx); await settle();
  assert.deepEqual([sent.length, ownBox().value()], [0, ""]);
  click(row("choice-10-b"), cx);
  assert.equal(text(row("own-hint-10")), "Add a note");
  type("for now", cx);
  assert.equal(find(row("own-10"), "send-10"), null, "one Send, on the pick");
  click(find(row("choice-10-b"), "send-10"), cx); await settle();
  assert.match(sent[0][2], /^10b\n10: for now\n/);
});

test("Enter over selected words sends them, not what's left without them", async () => {
  const { row, cx, sent } = await answerHQ(), box = () => ownBox();
  unfold(row, "10", cx); type("Two lists", cx); row("send-10");
  box().set_value("\n"); box().set_selected_range({ start: 1, end: 1 }); box().listeners.change({}, cx); box().listeners.submit({}, cx); cx.frames();
  await settle();
  assert.match(sent[0][2], /^10: Two lists\n/);
});

test("what's typed is still there after a pick, a redraw and a fold, and each question keeps its own", async () => {
  const { row, cx, sections } = await answerHQ();
  unfold(row, "10", cx); type("Two lists", cx);
  click(row("choice-10-a"), cx); row("question-10"); latest.inbox.write(cx);
  assert.deepEqual([ownBox().value(), boardSaid()], ["Two lists", [["a", "Two lists", false]]]);
  type("Two lists, please", cx);
  click(row("question-row-9"), cx);
  assert.equal(findAll(row("own-9"), (n) => n.kind === "textarea").length, 0, "drawn before the box has followed");
  assert.equal(text(row("own-9")), "Write your own answer");
  latest.inbox.write(cx);
  assert.equal(ownBox().value(), "", "none of the other question's words");
  type("Not yet", cx);
  unfold(row, "10", cx);
  assert.deepEqual([ownBox().value(), ownBox().selected_range().start], ["Two lists, please", 17], "to go on at its end");
  click(row("section-answer"), cx); await sections.load(cx); click(row("section-answer"), cx); latest.inbox.write(cx);
  assert.deepEqual([ownBox().value(), text(row("send-all"))], ["Two lists, please", "Send 2"]);
});

test("the line you type stays in sight as the box grows past the end of the list", async () => {
  const { row, cx, sections } = await answerHQ(), to = [], grow = (id, height) => row(`question-${id}`) && find({ children: sections.inbox.rows(theme(), 362) }, `question-${id}`).handlers.on_size_change({ height, width: 340 }, cx);
  sections.inbox.scroll.scroll_to_item = (at) => to.push(at);
  unfold(row, "10", cx); type("Two lists", cx);
  grow("10", 100); grow("9", 40); grow("9", 60);
  assert.deepEqual(to, [], "only as it grows, and only its own question");
  grow("10", 119);
  assert.deepEqual(to, [1]);
});

test("the box and its doc's have one note: each takes the other's words, and an answer from either is of what it shows", async (t) => {
  const now = Date.now(); t.mock.timers.enable({ apis: ["Date"], now });
  const doc = asking(), id = `${PICKS}-k1`, { keepAnswers } = await loadMod("../shared/doc-answers.js"), said = () => host.state.shared["tc.docs.answers"]?.[doc.key]?.said.k1;
  const { row, cx, sent } = await answerHQ({ terminals: [], files: {}, shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } });
  unfold(row, id, cx); type("Neither", cx);
  assert.equal(said()?.note, undefined, "not on every key, since each write draws every panel again");
  latest.inbox.tick(cx); assert.equal(said()?.note, undefined);
  t.mock.timers.setTime(now + 600); latest.inbox.tick(cx);
  assert.equal(said().note, "Neither");
  row(DOC_ID);
  keepAnswers({ key: doc.key }, { said: { k1: { ...said(), note: "Neither, ask again" } } });
  await latest.inbox.send(latest.inbox.own.at.id, cx);
  assert.deepEqual([sent.length, ownBox().value()], [0, "Neither, ask again"], "shown before it can go");
  click(row(DOC_ID), cx); await settle();
  assert.match(sent[0][2], /Neither, ask again/);
});

test("a question answered elsewhere while you type stays open with your words, still to go", async () => {
  const doc = asking(), id = `${PICKS}-k1`, { keepAnswers } = await loadMod("../shared/doc-answers.js");
  const { row, cx, sections } = await answerHQ({ terminals: [], files: {}, shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } }), draw = () => { sections.inbox.part(theme(), false, 362, cx); sections.inbox.write(cx); };
  unfold(row, id, cx); draw(); type("But keep the count", cx);
  keepAnswers({ key: doc.key }, { said: { k1: { pick: "a", note: "", sent: Date.now(), asked: { title: doc.questions[0].title } } } });
  draw();
  assert.deepEqual([ownBox().value(), Boolean(row(`own-${id}`))], ["But keep the count", true]);
  assert.equal(sections.answering.answer(sections.inbox.answers().groups.flatMap((g) => g.asks).find((ask) => ask.key === "k1")).sent, null, "your words haven't gone");
});

test("words typed on an answer that went change it, and taking them out again puts it back", async () => {
  const { row, cx, sections } = await answerHQ();
  unfold(row, "10", cx); click(row("choice-10-a"), cx); click(row("send-10"), cx); await settle();
  reopen("10", cx); sections.inbox.write(cx);
  assert.equal(row("send-10"), null);
  type("with counts", cx);
  assert.ok(row("send-10"));
  type("", cx);
  assert.equal(row("send-10"), null, "what went stands");
  sections.inbox.own.keep();
  assert.deepEqual(boardSaid(), [["a", undefined, true]]);
});

// What you wrote and haven't sent is never dropped or out of sight, whatever HQ does with its line.
const plain = "## Needs you\n- 10. nav-menu: menu look (a, pick: three sections / b: one list).\n";
for (const typing of [true, false]) for (const [what, line] of [["reworded", "menu look? (a, pick: three sections / b: one list)"], ["given another choice", "menu look (a, pick: three sections / b: one list / c: neither)"]]) test(`an answer you wrote stays with a question that's ${what}, ${typing ? "with its box still open" : "folded"}`, async () => {
  const files = { [BOARD]: plain }, { row, cx, sections, sent } = await answerHQ({ files });
  unfold(row, "10", cx); type("Two lists", cx); if (!typing) unfold(row, "10", cx);
  files[BOARD] = `## Needs you\n- 10. nav-menu: ${line}.\n`; await sections.load(cx); sections.inbox.part(theme(), false, 480, cx); sections.inbox.write(cx);
  assert.equal(row("left-over-0"), null);
  if (typing) assert.deepEqual([ownBox().value(), Boolean(row("own-10"))], ["Two lists", true]);
  else assert.match(text(row("question-10")), /Your note: Two lists/);
  click(row("send-10"), cx); await settle();
  assert.match(sent[0][2], /^10: Two lists\n/);
});

for (const [what, line] of [["its line is gone", "9. hq: save the rule (pick a: yes)"], ["its number went to another question", "10. nav-menu: which font? (a, pick: Inter / b: Geist)"], ["its pick is another choice by now", "10. nav-menu: menu look (a, pick: one list / b: three sections)"]]) for (const typing of [true, false]) test(`an answer you wrote and never sent stays over the list when ${what}, ${typing ? "typed in" : "folded"}`, async () => {
  const files = { [BOARD]: plain }, { row, cx, sections, sent } = await answerHQ({ files });
  unfold(row, "10", cx); if (/pick/.test(what)) click(row("choice-10-a"), cx); type("Two lists", cx); if (!typing) unfold(row, "10", cx);
  files[BOARD] = `## Needs you\n- ${line}.\n`; await sections.load(cx); sections.inbox.part(theme(), false, 480, cx); sections.inbox.write(cx);
  assert.match(text(row("left-over-0")), /^Menu look\s*No longer asked, never sent\s*Two lists$/);
  assert.equal(ownBox().value(), "", "never an answer to what's asked now");
  assert.doesNotMatch(text(row("question-10") ?? row("question-9")), /Two lists/);
  assert.match(sections.inbox.answers().missed.join(), /Two lists/, "the folded sidebar says it too");
  files[BOARD] = plain; await sections.load(cx);
  assert.equal(row("left-over-0"), null, "its line is back, and so is the answer");
  assert.match(text(row("question-10")), /Two lists/);
  files[BOARD] = `## Needs you\n- ${line}.\n`; await sections.load(cx);
  click(row("put-away-0"), cx);
  assert.deepEqual([row("left-over-0"), sent], [null, []]);
});

// ---- words that lost their question, wherever its answer is kept
const GONE = "## Needs you\n- 9. hq: save the rule (pick a: yes).\n";
const docWith = (questions) => [asking({ questions })], LOOK = { key: "k10", id: "10", title: "Menu look", options: [{ letter: "a", label: "Three sections", why: "", recommended: true }, { letter: "b", label: "One list", why: "", recommended: false }] };
const redraw = (inbox, cx) => { for (let i = 0; i < 3; i++) { inbox.part(theme(), false, 480, cx); for (const fn of cx.after.splice(0)) fn(cx); } };
// A send that waits until `ends[i]` is called.
const held = async (files) => { const ends = [], sent = [], page = await answerHQ({ files, hc: (args) => { sent.push(args[2]); return new Promise((done) => ends.push((code = 0) => done({ code, stdout: "", stderr: code ? "no such terminal" : "" }))); } }); return { ...page, sent, ends }; };

for (const [what, now] of [["is taken off", GONE], ["gets another choice", plain.replace("one list)", "one list / c: neither)")]]) test(`words on their way are never called unsent, or sent again, when their line ${what} meanwhile`, async () => {
  const files = { [BOARD]: plain }, { row, cx, sections, sent, ends } = await held(files);
  unfold(row, "10", cx); type("Two lists", cx); enter(cx); await settle();
  files[BOARD] = now; await sections.load(cx); redraw(sections.inbox, cx);
  assert.equal(row("left-over-0"), null, "while it's sending");
  ends[0](); await settle(); await settle(); redraw(sections.inbox, cx);
  assert.deepEqual([row("left-over-0"), row("send-10"), sent.length], [null, null, 1]);
  files[BOARD] = plain; await sections.load(cx); redraw(sections.inbox, cx);
  assert.doesNotMatch(text(row("question-10") ?? row("question-9") ?? { children: [] }), /Two lists/, "nor when it's back");
});

test("words on a doc's question stay over the list once nothing asks it, with HQ and without, and go back to it", async () => {
  const doc = asking(), { row, cx, sections } = await answerHQ({ terminals: [], files: {}, shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } }), id = `${PICKS}-k1`;
  unfold(row, id, cx); type("Neither", cx); sections.inbox.own.keep();
  host.state.shared["tc.docs.questions"] = []; redraw(sections.inbox, cx);
  assert.match(text(row("left-over-0")), /^Where does sign-in go\?\s*No longer asked, never sent\s*Neither$/);
  host.state.shared["tc.docs.questions"] = [doc]; redraw(sections.inbox, cx);
  assert.equal(row("left-over-0"), null);

  const files = { [BOARD]: board, [PICKS]: "# Picks" }, hqs = await answerHQ({ files, shared: { "tc.docs.needs": [], "tc.docs.questions": docWith([LOOK]) } });
  unfold(hqs.row, "10", hqs.cx); type("Two lists", hqs.cx); hqs.sections.inbox.own.keep();
  files[BOARD] = GONE; host.state.shared["tc.docs.questions"] = []; await hqs.sections.load(hqs.cx); redraw(hqs.sections.inbox, hqs.cx);
  assert.match(text(hqs.row("left-over-0")), /Two lists$/);
});

test("words that went from their doc's page aren't called unsent", async () => {
  const doc = asking(), { row, cx, sections } = await answerHQ({ terminals: [], files: {}, shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } });
  unfold(row, `${PICKS}-k1`, cx); type("Neither", cx); sections.inbox.own.keep();
  const kept = host.state.shared["tc.docs.answers"][doc.key];
  Object.assign(host.state.shared, { "tc.docs.questions": [], "tc.docs.answers": { [doc.key]: { ...kept, said: { k1: { ...kept.said.k1, sent: Date.now() } } } } });
  redraw(sections.inbox, cx);
  assert.deepEqual([row("left-over-0"), sections.inbox.answers().missed], [null, []]);
});

test("words kept here and a note its doc turns out to have are both there", async () => {
  const { row, cx, sections } = await answerHQ();
  unfold(row, "10", cx); type("my own words", cx); sections.inbox.own.keep(); redraw(sections.inbox, cx);
  const [doc] = docWith([LOOK]); Object.assign(host.state.shared, { "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k10: { pick: null, note: "from the doc" } } } } });
  redraw(sections.inbox, cx); sections.inbox.answering.link(sections.inbox.answers().groups); redraw(sections.inbox, cx);
  assert.equal(ownBox().value(), "from the doc\nmy own words");
});

test("a doc's question reworded while you type keeps its box open, with the newest words", async () => {
  const doc = asking(), { row, cx, sections } = await answerHQ({ terminals: [], files: {}, shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } });
  unfold(row, `${PICKS}-k1`, cx); type("Neither", cx); sections.inbox.own.keep(); type("Neither, ask again", cx);
  const kept = host.state.shared["tc.docs.answers"][doc.key];
  Object.assign(host.state.shared, { "tc.docs.answers": { [doc.key]: { ...kept, said: { k2: kept.said.k1 } } }, "tc.docs.questions": docWith([{ ...doc.questions[0], key: "k2", title: "Where does the sign-in go?" }]) });
  redraw(sections.inbox, cx);
  assert.deepEqual([Boolean(row(`own-${PICKS}-k2`)), ownBox().value()], [true, "Neither, ask again"]);
  sections.inbox.own.keep();
  assert.equal(host.state.shared["tc.docs.answers"][doc.key].said.k2.note, "Neither, ask again");
});

test("the box stays open when HQ gives a question its doc has too another choice", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, { row, cx, sections } = await answerHQ({ files, shared: { "tc.docs.needs": [], "tc.docs.questions": docWith([LOOK]) } });
  unfold(row, "10", cx); type("Two lists", cx); redraw(sections.inbox, cx);
  files[BOARD] = board.replace("b: one list)", "b: one list / c: neither)"); await sections.load(cx); redraw(sections.inbox, cx);
  assert.deepEqual([Boolean(row("own-10")), ownBox().value()], [true, "Two lists"]);
});

test("words over the list go back to their question when it's asked again in other words, or in a doc", async () => {
  for (const again of [plain.replace("menu look (", "the menu look? ("), plain.replace("list).", "list). In ~/.claude/plans/picks.md.")]) {
    const files = { [BOARD]: plain, [PICKS]: "# Picks" }, { row, cx, sections } = await answerHQ({ files });
    unfold(row, "10", cx); type("Two lists", cx); unfold(row, "10", cx);
    files[BOARD] = GONE; await sections.load(cx); redraw(sections.inbox, cx);
    assert.ok(row("left-over-0"));
    files[BOARD] = again; await sections.load(cx); redraw(sections.inbox, cx);
    assert.equal(row("left-over-0"), null);
    assert.match(text(row("question-10")), /Your note: Two lists/);
  }
});

test("words wait in sight while HQ is closed, and a letter typed as their line goes is among them", async () => {
  const files = { [BOARD]: plain }, { row, cx, sections } = await answerHQ({ files });
  unfold(row, "10", cx); type("Two list", cx); sections.inbox.own.keep(); type("Two lists", cx);
  host.state.terminals = [{ address: "t9", state: "live", program: claude }]; redraw(sections.inbox, cx);
  assert.match(text(row("left-over-0")), /Not sent\. It waits for HQ to run again\.\s*Two lists$/);
  host.state.terminals = [hq]; redraw(sections.inbox, cx);
  assert.equal(row("left-over-0"), null);
  assert.deepEqual([Boolean(row("own-10")), ownBox().value()], [true, "Two lists"], "open as it was");
  type("Two lists.", cx); files[BOARD] = GONE; await sections.load(cx); type("Two lists. Yes", cx); redraw(sections.inbox, cx);
  assert.match(text(row("left-over-0")), /Two lists\. Yes$/);
});

test("words that wait cost nothing while nothing changes", async () => {
  const files = { [BOARD]: plain.replace("- 10.", "- 9. hq: save the rule (pick a: yes).\n- 10.") }, { row, cx, sections } = await answerHQ({ files }), { inbox } = sections;
  for (const id of ["9", "10"]) { unfold(row, id, cx); type(`On ${id}`, cx); inbox.own.keep(); }
  const at = () => host.state.shared["tc.side.answers"], step = () => inbox.answering.bringBack(inbox.answers().groups);
  step(); const before = at(); step(); step();
  assert.equal(at(), before, "nothing was written, so no mod is drawn again");
});

test("words go back to their question while another answer is on its way", async () => {
  const both = `${GONE}${plain.split("\n")[1]}\n`, files = { [BOARD]: both }, { row, cx, sections, ends } = await held(files);
  unfold(row, "10", cx); type("Two lists", cx);
  files[BOARD] = GONE; await sections.load(cx); redraw(sections.inbox, cx);
  assert.ok(row("left-over-0"));
  unfold(row, "9", cx); click(row("choice-9-a"), cx); click(row("send-9"), cx); await settle();
  files[BOARD] = both; await sections.load(cx); redraw(sections.inbox, cx);
  assert.equal(row("left-over-0"), null);
  assert.match(text(row("question-10")), /Your note: Two lists/);
  ends[0](); await settle();
});

test("a question that got another choice stays shut while your words for it are on their way", async () => {
  const files = { [BOARD]: plain }, { row, cx, sections, ends } = await held(files);
  unfold(row, "10", cx); type("Two lists", cx); enter(cx); await settle();
  files[BOARD] = plain.replace("one list)", "one list / c: neither)"); await sections.load(cx); redraw(sections.inbox, cx);
  const [group] = sections.inbox.answers().groups; sections.inbox.answering.pick(group, group.asks[0], "b");
  assert.equal(sections.inbox.answering.answer(group.asks[0]).pick ?? null, null);
  ends[0](); await settle();
});

test("a note its doc moves is followed there: unsent it stays in sight, and sent it isn't called unsent", async () => {
  const doc = asking(), saidBy = () => host.state.shared["tc.docs.answers"][doc.key].said, moved = (said) => { host.state.shared["tc.docs.answers"] = { [doc.key]: { ...host.state.shared["tc.docs.answers"][doc.key], said } }; };
  const start = async () => { const page = await answerHQ({ terminals: [], files: {}, shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": {} } }); unfold(page.row, `${PICKS}-k1`, page.cx); return page; };
  const a = await start(); click(a.row(`choice-${PICKS}-k1-b`), a.cx); type("but keep the count", a.cx); a.sections.inbox.own.keep();
  const was = saidBy().k1; moved({ k1: { ...was, note: "" }, k2: { ...was, pick: null } });
  host.state.shared["tc.docs.questions"] = [asking({ questions: [{ ...doc.questions[0], key: "k2", options: [...doc.questions[0].options, { letter: "c", label: "Neither", why: "", recommended: false }] }] })];
  redraw(a.sections.inbox, a.cx); a.sections.inbox.answering.bringBack(a.sections.inbox.answers().groups);
  host.state.shared["tc.docs.questions"] = []; redraw(a.sections.inbox, a.cx);
  assert.match(text(a.row("left-over-0")), /but keep the count$/);

  const b = await start(); type("Neither of them", b.cx); b.sections.inbox.own.keep();
  moved({ k2: { ...saidBy().k1, sent: Date.now() } }); host.state.shared["tc.docs.questions"] = []; redraw(b.sections.inbox, b.cx);
  assert.equal(b.row("left-over-0"), null);
});

test("words on their way from their doc's page aren't called unsent", async () => {
  const doc = asking(), { row, cx, sections } = await answerHQ({ terminals: [], files: {}, shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } });
  unfold(row, `${PICKS}-k1`, cx); type("Neither", cx); sections.inbox.own.keep();
  const kept = host.state.shared["tc.docs.answers"][doc.key];
  Object.assign(host.state.shared, { "tc.docs.questions": [], "tc.docs.answers": { [doc.key]: { ...kept, sending: Date.now(), sendId: "page-1" } } }); redraw(sections.inbox, cx);
  assert.equal(row("left-over-0"), null);
});

test("a short answer isn't taken for part of a longer word", async () => {
  const one = asking().questions[0], { row, cx, sections } = await answerHQ({ terminals: [], files: {}, shared: { "tc.docs.needs": [], "tc.docs.questions": docWith([one, { ...one, key: "k2", id: "2", title: "Keep the count?" }]) } });
  unfold(row, `${PICKS}-k1`, cx); type("no", cx); unfold(row, `${PICKS}-k2`, cx); type("I don't know, ask me later", cx); sections.inbox.own.keep();
  host.state.shared["tc.docs.questions"] = docWith([{ ...one, key: "k2", id: "2", title: "Keep the count?" }]); redraw(sections.inbox, cx);
  assert.match(text(row("left-over-0")), /no$/);
  const { merged } = await loadMod("../shared/doc-answers.js");
  assert.equal(merged({ note: "Not before Friday" }, { note: "No" }).note, "Not before Friday\nNo");
});

// Whatever happens, in any order: words you wrote are on screen or were sent, once, and never called unsent when they went.
// Each run is a list of steps drawn from its seed, so one that fails fails the same way again.
const RUNS = 40, STEPS = 30;
test("words you wrote are never lost, sent twice or called unsent, whatever happens and in whatever order", async () => {
  const LINES = { a: "menu look (a, pick: three sections / b: one list)", reworded: "the menu look? (a, pick: three sections / b: one list)", more: "menu look (a, pick: three sections / b: one list / c: neither)", other: "which font? (a, pick: Inter / b: Geist)" };
  const IN_DOC = { a: ["Three sections", "One list"], more: ["Three sections", "One list", "Neither"], other: ["Inter", "Geist"] };
  for (let run = 1; run <= RUNS; run++) {
    let seed = run * 7919, ten = "a", nine = true, inDoc = run % 2 > 0, words = 0;
    const next = () => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32; }, any = (all) => all[Math.floor(next() * all.length)];
    const onBoard = () => `## Needs you\n${nine ? "- 9. hq: save the rule (pick a: yes).\n" : ""}${ten ? `- 10. nav-menu: ${LINES[ten]}.${inDoc ? " In ~/.claude/plans/picks.md." : ""}\n` : ""}`;
    const files = { [BOARD]: onBoard(), [PICKS]: "# Picks" }, { row, cx, sections, sent, ends } = await held(files), { inbox } = sections, { own, answering } = inbox, wrote = new Set(), again = new Set(), log = [];
    const asks = () => inbox.answers().groups.flatMap((group) => group.asks.map((ask) => ({ group, ask, id: `${group.id}|${ask.boardKey ?? ask.key}` }))), board = async () => { files[BOARD] = onBoard(); await sections.load(cx); };
    const open = (id) => { const one = asks().find(({ ask }) => ask.id === id); if (one) answering.opened = answering.opened === one.id ? null : one.id; };
    const over = async (code) => { for (const end of ends.splice(0)) end(code); for (let i = 0; i < 3; i++) await settle(); };
    const write = () => {
      if (!own.at || own.at.id !== answering.opened || own.behind || answering.holds(own.at.group, own.at.ask) || !row(`own-${own.at.ask.boardKey ? own.at.ask.id : `${own.at.group.id}-${own.at.ask.key}`}`)) return;
      const was = own.input.value();
      if (next() < 0.8) { const word = `w${++words}z`; wrote.add(word); type(was ? `${was} ${word}` : word, cx); } else { for (const word of [...wrote].filter((one) => was.includes(one))) wrote.delete(word); type("", cx); }
    };
    const soon = () => { if (next() < 0.6) cx.frames(); }; // Else whatever comes next is between the press and what it does.
    const steps = {
      open10: () => open("10"), open9: () => open("9"), write, more: write, rest: () => own.typed && own.keep(), 
      // A pick on words that went sends both, as the answer it is now.
      pick: () => { const one = asks().find(({ ask }) => ask.id === "10"); if (!one) return; for (const word of wrote) if (answering.answer(one.ask).note?.includes(word)) again.add(word); answering.press([{ group: one.group, ask: one.ask, letter: "b" }], cx); soon(); },
      send: async () => { if (own.at) { inbox.send(own.at.id, cx); soon(); await settle(); } }, sendAll: async () => { inbox.send(null, cx); soon(); await settle(); }, frames: () => cx.frames(), went: () => over(0), failed: () => over(1),
      line: () => { ten = any([null, "a", ...Object.keys(LINES)]); return board(); }, again: () => { ten = any([null, "a"]); return board(); }, nine: () => { nine = !nine; return board(); }, path: () => { inDoc = !inDoc; return board(); },
      hq: () => { host.state.terminals = host.state.terminals[0].address === hq.address ? [{ address: "t9", state: "live", name: "other", program: claude }] : [hq]; },
      doc: () => { const now = any([null, ...Object.keys(IN_DOC)]); host.state.shared["tc.docs.questions"] = now ? docWith([{ key: `k-${now}`, id: "10", title: now === "other" ? "Which font?" : "Menu look", options: IN_DOC[now].map((label, i) => ({ letter: "abc"[i], label, why: "", recommended: !i })) }]) : []; },
    };
    redraw(inbox, cx);
    for (let i = 0; i < STEPS; i++) {
      const step = any(Object.keys(steps)); log.push(step); await steps[step](); redraw(inbox, cx); await settle();
      const { left } = inbox.answers(), seen = [...asks().map(({ ask }) => answering.answer(ask).note), ...left.map(({ note }) => note), ...Object.values(host.state.shared["tc.side.answers"]?.out ?? {}).flatMap(({ asks, next }) => [...asks, ...next]).map(({ note }) => note)].join("\n");
      const failed = log.includes("failed"), said = `run ${run}: ${log.join(" ")}`;
      for (const word of wrote) {
        const times = sent.filter((one) => one.includes(word)).length;
        assert.ok(times || seen.includes(word), `${word} is lost, ${said}`);
        assert.ok(times < 2 || failed || again.has(word), `${word} went twice, ${said}`);
        assert.ok(!times || failed || again.has(word) || !left.some(({ note, why }) => why !== "maybe" && note.includes(word)), `${word} went and is called unsent, ${said}`);
      }
    }
    await over(0);
  }
});

test("what's typed goes to the session that asks now, not to the one that asked when it was opened", async () => {
  const { row, cx, sent } = await answerHQ();
  unfold(row, "10", cx); type("Two lists", cx); row("send-10");
  host.state.terminals = [{ ...hq, address: "t9" }];
  click(row("send-10"), cx); await settle();
  assert.deepEqual(sent.map(([, to]) => to), ["t9"]);
});

test("a note its doc turns out to have is shown before it's sent, and never takes the place of what you typed", async () => {
  const joined = () => { const doc = asking({ questions: [{ ...asking().questions[0], id: "10" }] }); Object.assign(host.state.shared, { "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: null, note: "from the doc" } } } } }); };
  const { row, cx, sent } = await answerHQ();
  unfold(row, "10", cx); row("question-10"); joined();
  const box = ownBox(); box.set_value("\n"); box.set_selected_range({ start: 1, end: 1 }); box.listeners.change({}, cx); box.listeners.submit({}, cx); await settle();
  assert.deepEqual([sent.length, ownBox().value()], [0, "from the doc"]);

  const other = await answerHQ();
  unfold(other.row, "10", other.cx); joined(); latest.inbox.part(theme(), false, 362, other.cx);
  type("my own words", other.cx);
  click(other.row("send-10"), other.cx); await settle();
  assert.match(other.sent[0][2], /my own words/);
});

test("while an answer is on its way its words are drawn, not typed in", async () => {
  let finish; const { row, cx } = await answerHQ({ hc: () => new Promise((resolve) => { finish = resolve; }) });
  unfold(row, "10", cx); type("Two lists", cx); enter(cx); await settle();
  assert.equal(findAll(row("own-10"), (n) => n.kind === "textarea").length, 0);
  assert.equal(text(row("own-says-10")), "Two lists");
  finish({ code: 1, stdout: "", stderr: "" }); await settle(); latest.inbox.write(cx);
  assert.equal(findAll(row("own-10"), (n) => n.kind === "textarea").length, 1);
  assert.deepEqual([ownBox().value(), Boolean(row("send-failed-10"))], ["Two lists", true], "one that didn't go is still there");
});

// The Inbox of a copy that starts now. What keeps the typing goes by when its copy began, and here every copy shares the
// one made as this file was loaded, which is long ago on a busy computer.
async function startedOver(name) {
  const { Inbox } = await loadMod(`tc-side/inbox.js?${name}`), { keeps } = await import("./own-words.js");
  keeps.born = Date.now();
  return Inbox;
}
test("words being typed go on after a reload, on the same question, once it's read", async () => {
  const page = await answerHQ(); unfold(page.row, "10", page.cx); type("Two li", page.cx);
  const Inbox = await startedOver("again"), { cx } = page, inbox = new Inbox(cx, true);
  inbox.write(cx);
  assert.equal(inbox.answering.opened, null, "the board isn't read yet");
  await inbox.load(cx); inbox.write(cx);
  assert.equal(inbox.answering.opened, page.sections.inbox.answering.opened);
  for (let i = 0; i < 3; i++) { inbox.part(theme(), false, 362, cx); for (const fn of page.cx.after.splice(0)) fn(cx); }
  assert.deepEqual([ownBox(inbox).value(), inbox.wasTyping, boardSaid()], ["Two li", null, [[null, "Two li", false]]]);
});

test("a question you're writing an answer to keeps its box when its doc turns up", async () => {
  const files = { [BOARD]: "## Needs you\n- 10. fonts: the serif font, on hold. In ~/.claude/plans/picks.md.\n" }, { row, cx, sections } = await answerHQ({ files });
  unfold(row, "10", cx);
  assert.equal(text(row("own-hint-10")), "Write your answer");
  type("Literata", cx);
  files[PICKS] = "# Picks"; await sections.load(cx); row("question-10"); sections.inbox.write(cx);
  assert.equal(ownBox().value(), "Literata");
  assert.equal(findAll(row("own-10"), (n) => n.kind === "textarea").length, 1);
});

// HQ's board asks 10 and names a doc Docs hasn't read yet. `joins` is Docs having read it.
const joins = () => { host.state.shared["tc.docs.questions"] = [asking({ questions: [{ key: "k10", id: "10", title: "Menu look", options: [{ letter: "a", label: "Three sections", why: "", recommended: true }, { letter: "b", label: "One list", why: "", recommended: false }] }] })]; };
for (const [how, go] of [["Send", (row, cx) => click(row("send-10"), cx)], ["Enter", (_row, cx) => enter(cx)]]) test(`words taken out just after the doc was read don't go with ${how}`, async () => {
  const { row, cx, sent, sections: { inbox } } = await answerHQ();
  unfold(row, "10", cx); click(row("choice-10-a"), cx); type("rename it first", cx); inbox.own.keep();
  joins(); row("send-10"); type("", cx);
  assert.ok(inbox.answers().groups[0].asks[1].doc, "its doc has it now");
  go(row, cx); await settle();
  assert.equal(sent.length, 1); assert.match(sent[0][2], /^10a\n/); assert.doesNotMatch(sent[0][2], /rename/);
});

// A reload with its box in a question that has no choices, and whose doc turned up since.
async function afterReload(words, name) {
  const files = { [BOARD]: "## Needs you\n- 10. fonts: the serif font, on hold. In ~/.claude/plans/picks.md.\n" }, page = await answerHQ({ files }), { row, cx, sections } = page;
  unfold(row, "10", cx); type("Literata", cx);
  files[PICKS] = "# Picks"; await sections.load(cx); row("question-10"); type(words, cx);
  const Inbox = await startedOver(name), inbox = new Inbox(cx, true);
  return { ...page, inbox, was: sections.inbox.answering.opened, look: () => { inbox.part(theme(), false, 362, cx); for (const fn of cx.after.splice(0)) fn(cx); } };
}

test("a second Enter before the sidebar draws again doesn't send a note that only just turned up", async () => {
  const { row, cx, sent, sections: { inbox } } = await answerHQ(), doc = asking({ questions: [{ ...asking().questions[0], id: "10" }] });
  const draw = () => { inbox.part(theme(), false, 480, cx); for (const fn of cx.after.splice(0)) fn(cx); inbox.part(theme(), false, 480, cx); };
  const enter = async () => { const { input } = inbox.own; input.set_value(`${input.value()}\n`); input.set_selected_range({ start: input.value().length, end: input.value().length }); input.listeners.change({}, cx); input.listeners.submit({}, cx); cx.frames(); await settle(); };
  unfold(row, "10", cx); draw();
  Object.assign(host.state.shared, { "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: null, note: "from the doc" } } } } });
  await enter(); await enter();
  assert.deepEqual(sent, []);
  draw(); await enter();
  assert.equal(sent.length, 1, "it goes once it has been on screen");
});

test("a note that turns up before the box is on its question is shown before a press sends it", async () => {
  const { row, cx, sent, sections: { inbox } } = await answerHQ(), draw = () => inbox.part(theme(), false, 480, cx), catchUp = () => { for (const fn of cx.after.splice(0)) fn(cx); };
  joins(); draw(); catchUp(); draw(); unfold(row, "9", cx); click(row("choice-9-a"), cx); catchUp(); draw();
  click(row("question-row-10"), cx); draw(); // Drawn open, and its box follows after the draw.
  assert.notEqual(inbox.own.at?.id, inbox.answering.opened, "the box isn't there yet");
  const [doc] = host.state.shared["tc.docs.questions"];
  host.state.shared["tc.docs.answers"] = { [doc.key]: { said: { k10: { pick: null, note: "from the doc" } } } };
  await inbox.send(inbox.answering.opened, cx);
  assert.deepEqual(sent, []);
});

test("words taken out, or a pick taken back, just after the doc was read stay out through a rest, a fold and a reload", async () => {
  const { row, cx, sections: { inbox } } = await answerHQ(), said = () => { const { pick, note } = inbox.answering.answer(inbox.answers().groups[0].asks.find(({ id }) => id === "10")); return [pick, note]; };
  unfold(row, "10", cx); click(row("choice-10-a"), cx); type("rename it first", cx); inbox.own.keep();
  joins(); row("send-10"); type("", cx); inbox.own.keep(); inbox.write(cx);
  assert.deepEqual([ownBox().value(), ...said()], ["", "a", ""]);
  click(row("choice-10-a"), cx);
  assert.deepEqual(said(), [null, ""]);
  click(row("question-row-10"), cx); inbox.write(cx); unfold(row, "10", cx);
  assert.deepEqual([ownBox().value(), ...said()], ["", null, ""]);
  const Inbox = await startedOver("after"), again = new Inbox(cx, true);
  await again.load(cx);
  const { pick, note } = again.answering.answer(again.answers().groups[0].asks.find(({ id }) => id === "10"));
  assert.deepEqual([pick, note], [null, ""]);
});

test("Docs hears that an answer that went is being changed, also when its doc turned up while you typed", async () => {
  const { row, cx, sections: { inbox } } = await answerHQ(), told = () => host.ran.filter((args) => JSON.stringify(args).includes("changed=")).length;
  unfold(row, "10", cx); click(row("choice-10-a"), cx); click(row("send-10"), cx); await settle();
  inbox.answering.opened = inbox.answers().groups[0].asks.filter(({ id }) => id === "10").map((ask) => `hq|${ask.boardKey}`)[0]; inbox.write(cx);
  type("rename it", cx); inbox.own.keep(); const before = told(); joins();
  type("rename it first", cx); inbox.own.keep();
  assert.equal(told(), before + 1);
});

test("a box that was empty as the sidebar was started over comes back too, for what you type next", async () => {
  const { cx, inbox, was, look } = await afterReload("", "emptied");
  await inbox.load(cx); inbox.write(cx); for (let i = 0; i < 3; i++) look();
  assert.deepEqual([inbox.answering.opened, inbox.own.at?.id, inbox.wasTyping], [was, was, null]);
  assert.deepEqual(boardSaid(), [[null, "", false]], "and what you took out stays out");
});

test("a question opened while a reload still waits for the board gives way to the one you were typing in", async () => {
  const { cx, inbox, was, look } = await afterReload("Litera", "waits");
  host.state.shared["tc.docs.questions"] = [asking({ path: `${HOME}/docs/x/plan.md`, key: "~/docs/x/plan.md" })];
  const [group] = inbox.answers().groups; inbox.answering.opened = `${group.id}|${group.asks[0].key}`; inbox.own.follow(inbox.answers().groups);
  await inbox.load(cx); inbox.write(cx); for (let i = 0; i < 3; i++) look();
  assert.deepEqual([inbox.answering.opened, ownBox(inbox).value()], [was, "Litera"]);
});

test("the Inbox works out what's asked between draws only for words that are due to be kept", async (t) => {
  const now = Date.now(); t.mock.timers.enable({ apis: ["Date"], now });
  const { row, cx, sections: { inbox } } = await answerHQ(), { answers } = inbox; let asked = 0; inbox.answers = function () { asked++; return answers.call(this); };
  inbox.tick(cx); assert.equal(asked, 0);
  unfold(row, "10", cx); type("Two", cx); asked = 0;
  inbox.tick(cx); assert.equal(asked, 0);
  t.mock.timers.setTime(now + 600); inbox.tick(cx);
  assert.deepEqual([asked > 0, boardSaid()], [true, [[null, "Two", false]]]);
});

test("the folded sidebar's card has the same box, and typing in it keeps the card open", async () => {
  const { side, cx, tick, draw } = await sidebar(48, {}, "inbox"), up = () => Boolean(find(draw(), "answer-card-inside"));
  side.inbox.card.handle.is_focused = () => false;
  find(draw(), "answer-card").handlers.on_open_change(true, cx); side.inbox.write(cx);
  click(find(draw(), "question-row-10"), cx); side.inbox.write(cx);
  type("Two lists", cx, side.inbox); tick(); tick();
  assert.ok(up() && find(draw(), "own-10"));
  assert.equal(ownBox(side.inbox).value(), "Two lists");
  ownBox(side.inbox).listeners.blur({}, cx); tick(); tick();
  assert.ok(!up(), "until the keyboard goes elsewhere");
  assert.deepEqual(boardSaid(), [[null, "Two lists", false]]);
});

test("the folded sidebar's card stays open while you're in another window, and goes if you come back to something else", async () => {
  const { side, cx, tick, draw } = await sidebar(48, {}, "inbox"), up = () => Boolean(find(draw(), "answer-card-inside")), box = () => ownBox(side.inbox).listeners;
  side.inbox.card.handle.is_focused = () => false;
  host.state.window = { visible: true, active: true };
  find(draw(), "answer-card").handlers.on_open_change(true, cx); side.inbox.write(cx);
  click(find(draw(), "question-row-10"), cx); side.inbox.write(cx);
  type("Two lists", cx, side.inbox); tick();
  // Herdr says the box lost the keyboard as another window comes to the front, and says it's back a moment after this one does.
  const away = () => { box().blur({}, cx); tick(); host.state.window = { visible: true, active: false }; for (let i = 0; i < 8; i++) tick(); };
  away(); assert.ok(up(), "you're in another window");
  host.state.window = { visible: true, active: true }; tick(); box().focus({}, cx); tick(); tick();
  assert.ok(up(), "back in the box");
  // Minimized before the next look, so nothing saw this window go behind.
  box().blur({}, cx); tick(); host.state.window = { visible: false, active: false }; tick(); host.state.window = { visible: true, active: true }; tick(); box().focus({}, cx); tick();
  assert.ok(up(), "back from minimized");
  away(); assert.ok(up(), "away again");
  host.state.window = { visible: true, active: true }; tick(); tick();
  assert.ok(!up(), "back, but in something else");
});

// HQ can give a question's number to another one while the doc still asks the first, and an answer to that has to stay there.
const MENU = "- 10. nav-menu: menu look (a, pick: three sections / b: one list). In ~/.claude/plans/picks.md.", FONT = "- 10. nav-menu: which font? (a, pick: Inter / b: Geist). In ~/.claude/plans/picks.md.";
const menuIn = (title = "Menu look") => { host.state.shared["tc.docs.questions"] = [asking({ questions: [{ key: "k10", id: "10", title, options: [{ letter: "a", label: "Three sections", why: "", recommended: true }, { letter: "b", label: "One list", why: "", recommended: false }] }] })]; };
const inDocs = async (pick) => { const { say } = await import("../../shared/doc-answers.js"), [doc] = host.state.shared["tc.docs.questions"]; say(doc, doc.questions[0], { pick, note: "", sent: null, asked: { id: "10" } }); };
async function renumbered(title) {
  const files = { [BOARD]: `## Needs you\n${MENU}\n`, [PICKS]: "# Picks" }, page = await answerHQ({ files }), { row, cx, sections } = page; menuIn(title); await sections.load(cx);
  return { ...page, open: () => { click(row("question-row-10"), cx); row("question-10"); }, says: async (...lines) => { for (const said of lines) { files[BOARD] = `## Needs you\n${said}\n`; await sections.load(cx); sections.inbox.part(theme(), false, 480, cx); } } };
}
const PICKED = [["picked", ({ open, row, cx }) => { open(); click(row("choice-10-b"), cx); }], ["picked with Use recommended", ({ row, cx }) => { row("question-10"); click(row("recommend-all"), cx); }], ["picked in Docs", () => inDocs("b")]];
for (const [how, pick] of PICKED) for (const [when, wait] of [["at once", () => {}], ["after the Inbox's next check", ({ tick }) => tick()]]) test(`an answer ${how} never goes to the question that took its number, ${when}`, async () => {
  const page = await renumbered(), { row, cx, sent } = page;
  if (how === "picked in Docs") page.tick(); // The Inbox has seen the two as one question, as it has five seconds after both are there.
  await pick(page); wait(page); await page.says(FONT);
  const said = text(row("question-10"));
  assert.match(said, /Which font/); assert.doesNotMatch(said, /Your pick|One list|Three sections/);
  const button = row("send-10"); if (button?.handlers.on_click) { click(button, cx); await settle(); }
  assert.deepEqual(sent, []);
});
const STAYS = [["gets another choice", [MENU.replace("one list", "one list / c: neither")]], ["has a choice written another way", [MENU.replace("three sections", "3 sections")]], ["gives way to another and comes back", [FONT, MENU]], ["comes back in its doc's words", [FONT, MENU.replace("menu look", "how should the nav menu look?")], "How should the nav menu look?"]];
for (const [what, lines, only] of STAYS) for (const title of only ? [only] : ["Menu look", "How should the nav menu look?"]) test(`a pick not sent yet stays in the Inbox when its question ${what}, asked in its doc as ${title}`, async () => {
  const page = await renumbered(title), { row, cx, sent } = page;
  page.open(); click(row("choice-10-b"), cx); click(row("question-row-10"), cx); await page.says(...lines);
  assert.match(text(row("question-10")), /Your pick 10b: One list/i);
  click(row("send-10"), cx); await settle();
  assert.match(sent[0][2], /^10b/);
});
test("a doc whose question lost its number to another has its own row, with or without a pick for it that isn't sent", async () => {
  const page = await renumbered(), { row, cx, sections: { inbox } } = page, docs = () => inbox.rows(theme(), 480).map((one) => text(one)).filter((one) => /Pick a look/.test(one)).length;
  page.open(); click(row("choice-10-b"), cx);
  assert.equal(docs(), 0);
  await page.says(FONT);
  assert.equal(docs(), 1);
  await inDocs(null);
  assert.equal(docs(), 1);
  await page.says(MENU);
  assert.equal(docs(), 0);
});
test("a new pick for an answer that went before its doc was read is told to Docs once", async () => {
  const page = await answerHQ({ files: { [BOARD]: `## Needs you\n${MENU}\n`, [PICKS]: "# Picks" } }), { row, cx } = page;
  click(row("question-row-10"), cx); row("question-10"); click(row("choice-10-b"), cx); click(row("send-10"), cx); await settle();
  menuIn(); host.ran.length = 0;
  const { answering, inbox } = page.sections, [group] = inbox.answers().groups;
  answering.pick(group, group.asks.find((ask) => ask.id === "10"), "a"); page.tick(); await settle();
  assert.equal(host.ran.filter((one) => /changed=/.test(JSON.stringify(one))).length, 1);
});

// The card over a question's row, up for as long as the pointer or what's unfinished in it says, with a clock.
async function overRow(more) {
  const page = await answerHQ(more), { cx, row, sections } = page, waits = []; let now = 0;
  cx.timer.after = (ms, fn) => waits.push({ at: now + ms, fn });
  cx.frames = () => pass(NEXT);
  const pass = (ms) => { const until = now + ms; for (;;) { const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0]; if (!due) break; waits.splice(waits.indexOf(due), 1); now = due.at; due.fn(cx); } now = until; };
  const card = (id) => { sections.inbox.part(theme(), false, 362, cx); return row(`question-${id}-inside`); }, on = (id) => (over) => row(id).handlers.on_hover(over, cx);
  const inPart = (id) => find(sections.inbox.part(theme(), false, 362, cx), id);
  const to = (id) => { on(`row-question-${id}`)(true); pass(700); }, off = (id) => { on(`row-question-${id}`)(false); };
  const press = (id) => { click(row(id), cx); pass(0); }, open = (id) => press(`question-row-${id}`);
  return { ...page, pass, card, to, press, open, onto: (id) => { on(`question-${id}-inside`)(true); off(id); }, leave: (id) => on(`question-${id}-inside`)(false), elsewhere: (id) => row(`question-${id}-inside`).handlers.on_mouse_down_out({}, cx), inPart };
}

test("a question is answered from the card over its row, and the row stays closed", async () => {
  const { row, cx, card, to, onto, press, sent, pass } = await overRow();
  to("10"); assert.match(text(card("10")), /^10/); onto("10"); assert.equal(row("send-10-card"), null);
  press("choice-10-b");
  assert.match(text(card("10")), /BOne listSend$/);
  assert.deepEqual([text(row("send-10-card")), row("send-10-card").tip, row("choices-10")], ["Send", "To HQ", null]);
  click(row("send-10-card"), cx); await settle();
  assert.match(sent[0][2], /^10b\n/, "sent in small letters, as HQ has them");
  card("10"); pass(500);
  assert.equal(card("10"), null, "done with, though the pointer is still on it");
});

test("a card you only look at takes nothing, and goes with the pointer", async () => {
  const { card, to, onto, leave, pass, sections } = await overRow();
  to("10"); onto("10"); leave("10"); pass(400);
  assert.deepEqual([card("10"), sections.inbox.answering.carded], [null, null]);
});

test("no card opens over a row that's open", async () => {
  const { row, card, to, open } = await overRow();
  open("10"); row("question-10"); assert.equal(row("row-question-10"), null); to("9");
  assert.deepEqual([card("10"), Boolean(card("9"))], [null, true]);
});

test("a pick made in the card is there in the row, and the other way around", async () => {
  const { row, card, to, onto, press, open } = await overRow();
  to("10"); onto("10"); press("choice-10-b"); open("10");
  assert.equal(card("10"), null);
  assert.match(text(row("choice-10-b")), /Send$/);
  press("choice-10-a"); open("10"); to("10"); card("10");
  assert.match(text(row("choice-10-a")), /Send$/);
});

test("the card stays with a pick to send until a press elsewhere, which keeps it", async () => {
  const { row, card, to, onto, press, pass, leave, elsewhere } = await overRow();
  to("10"); onto("10"); press("choice-10-b"); leave("10"); pass(2000);
  assert.ok(card("10"), "with the pointer gone");
  elsewhere("10"); pass(400);
  assert.equal(card("10"), null);
  assert.match(text(row("says-10")), /Your pick 10B: one listSend$/);
});

test("a pick taken back lets the card go with the pointer", async () => {
  const { card, to, onto, press, pass, leave } = await overRow();
  to("10"); onto("10"); press("choice-10-a"); press("choice-10-a"); leave("10"); pass(400);
  assert.equal(card("10"), null);
});

test("an answer from the card that didn't go keeps it up, with why", async () => {
  const { row, cx, card, to, onto, press, pass, leave } = await overRow({ hc: async () => ({ code: 1, stdout: "", stderr: "gone" }) });
  to("10"); onto("10"); press("choice-10-a"); leave("10");
  click(row("send-10-card"), cx); await settle(); pass(1000);
  assert.match(text(card("10")), /Couldn't send to HQ/);
});

test("a question answered elsewhere takes its card away", async () => {
  const { keepAnswers } = await loadMod("../shared/doc-answers.js"), doc = asking(), id = `${PICKS}-k1`;
  const { card, to, onto, press, pass } = await overRow({ terminals: [], files: {}, shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } });
  to(id); onto(id); press(`choice-${id}-b`); card(id);
  keepAnswers({ key: doc.key }, { said: { k1: { pick: "a", note: "", sent: Date.now(), asked: { title: doc.questions[0].title } } } });
  card(id); pass(400);
  assert.equal(card(id), null);
});

test("Send waits for one more press when what it would send isn't what it says", async () => {
  const { row, cx, card, to, onto, press, sent } = await overRow();
  menuIn(); card("10"); to("10"); onto("10"); press("choice-10-b"); card("10");
  const button = row("send-10-card"); await inDocs("a");
  click(button, cx); await settle(); assert.deepEqual(sent, []);
  card("10"); assert.ok(find(row("choice-10-a"), "send-10-card"));
  click(row("send-10-card"), cx); await settle(); assert.match(sent[0][2], /^10a/);
});

test("a pick made in a card has one Send, in the card, and its closed row has it once the card has gone", async () => {
  const { row, cx, to, onto, press, pass, card, elsewhere, leave, sent } = await overRow();
  to("10"); onto("10"); press("choice-10-b"); card("10");
  assert.deepEqual([Boolean(row("send-10-card")), row("send-10")], [true, null]);
  leave("10"); elsewhere("10"); pass(400); card("10");
  assert.equal(text(find(row("says-10"), "send-10")), "Send", "at the end of the line that says your pick");
  click(row("send-10"), cx); await settle();
  assert.match(sent[0][2], /^10b\n/);
});

test("an answer from a card that didn't go says why under its question once the card has gone", async () => {
  let finish; const { row, cx, to, onto, press, pass, card, elsewhere, leave } = await overRow({ hc: () => new Promise((resolve) => { finish = resolve; }) });
  to("10"); onto("10"); press("choice-10-b"); card("10"); click(row("send-10-card"), cx); card("10");
  assert.equal(row("send-10-card").tip, undefined, "dim, with nothing to press, while it's on its way");
  finish({ code: 1, stdout: "", stderr: "" }); await settle(); card("10");
  assert.deepEqual([Boolean(row("send-failed-10-card")), row("send-failed-10")], [true, null]);
  leave("10"); elsewhere("10"); pass(400); card("10");
  assert.ok(find(row("question-10"), "send-failed-10"));
});

test("a pointer left lying on a card you only read lets go of the list after a minute", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { cx, to, onto, press, card, sections: { inbox } } = await overRow(); host.state.window = { visible: true, active: true };
  const beat = (ms) => { for (let left = ms; left > 0; left -= 250) { t.mock.timers.tick(250); inbox.split.still.tick(cx); inbox.closeIfLeft(cx); } return inbox.split.still.held; };
  to("10"); onto("10"); card("10");
  assert.deepEqual([beat(50_000), beat(20_000)], [true, false]);
  press("choice-10-b"); card("10");
  assert.equal(beat(120_000), true, "one you're answering in keeps it");
});

test("the list holds still for as long as the pointer is on the card, however long you take", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, page = await overRow({ files }), { cx, row, to, onto, press, card, leave, pass, sections } = page, { inbox } = sections;
  host.state.window = { visible: true, active: true };
  const beat = (ms) => { for (let left = ms; left > 0; left -= 250) { t.mock.timers.tick(250); inbox.split.still.tick(cx); inbox.closeIfLeft(cx); } };
  to("10"); onto("10"); press("choice-10-b"); card("10"); beat(12_000);
  files[BOARD] = board.replace("## Needs you\n", "## Needs you\n- 8. hq: push it? (a, pick: yes / b: no)\n"); await sections.load(cx); card("10");
  assert.equal(row("question-8"), null);
  leave("10"); pass(100); card("10");
  assert.ok(row("question-8"));
});

test("a card says a choice's new words before it sends them, and stays where the board has its number twice", async () => {
  const doc = asking(), id = `${PICKS}-k1`, page = await overRow({ files: {}, terminals: [hq, { address: "t5", state: "live", name: "fix-sign-in", program: claude }], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } }), { row, cx, card, to, onto, press, sent } = page;
  to(id); onto(id); press(`choice-${id}-b`); card(id);
  const button = row(`send-${PICKS}-k1-card`), [q] = doc.questions;
  host.state.shared["tc.docs.questions"] = [{ ...doc, questions: [{ ...q, options: [q.options[0], { ...q.options[1], label: "Delete everything" }] }] }];
  click(button, cx); await settle(); assert.deepEqual(sent, []);
  const twice = await overRow({ files: { [BOARD]: `${board}\n- 10. hq: another ten? (a, pick: yes / b: no)\n`, [PICKS]: "# Picks" } });
  twice.to("10"); twice.onto("10"); twice.press("choice-10-b"); twice.card("10"); twice.pass(400);
  assert.ok(twice.card("10"));
});

test("answering in one question's card leaves another's Send as it was", async () => {
  const { row, cx, to, onto, press, card, open, sent } = await overRow();
  open("9"); press("choice-9-a"); to("10"); onto("10"); press("choice-10-b"); card("10");
  assert.deepEqual([Boolean(row("send-9")?.handlers.on_click), Boolean(row("send-10-card"))], [true, true]);
  click(row("send-10-card"), cx); await settle();
  assert.match(sent[0][2], /^10b\n/, "and sends its own answer alone");
});

test("Send in a card you only just opened, on a pick made in its row, is done with that card too", async () => {
  const { row, cx, card, to, onto, pass, sent, sections, open, press } = await overRow();
  open("10"); press("choice-10-b"); open("10");
  to("10"); onto("10"); card("10"); click(row("send-10-card"), cx); await settle();
  assert.match(sent[0][2], /^10b\n/);
  card("10"); pass(500);
  assert.equal(card("10"), null, "with the pointer still on it");
  card("10"); pass(0);
  assert.equal(sections.inbox.over, false, "nor is the list held still for a pointer on it");
});

test("going to another tab closes the card and keeps your pick", async () => {
  const { row, cx, card, to, onto, press, pass, sections: { inbox } } = await overRow();
  host.state.focused = { space: "s1", tab: "one" };
  to("10"); onto("10"); press("choice-10-b"); inbox.closeIfLeft(cx);
  assert.ok(card("10"), "not while you stay");
  host.state.focused = { space: "s1", tab: "two" }; inbox.closeIfLeft(cx); pass(400);
  assert.equal(card("10"), null);
  assert.match(text(row("says-10")), /Your pick 10B: one listSend$/);
});

test("a card left with a pick in it closes by itself once that's taken back somewhere else", async () => {
  const { cx, card, to, onto, press, pass, sections: { inbox }, leave } = await overRow();
  to("10"); onto("10"); press("choice-10-b"); leave("10"); pass(2000); inbox.closeIfLeft(cx);
  assert.ok(card("10"));
  const [group] = inbox.answers().groups; inbox.answering.pick(group, group.asks.find(({ id }) => id === "10"), "b");
  inbox.closeIfLeft(cx); pass(400);
  assert.equal(card("10"), null);
});

test("folding the sidebar takes its card away for good", async () => {
  const { cx, card, to, onto, press, pass, sections } = await overRow();
  to("10"); onto("10"); press("choice-10-b"); sections.inbox.part(theme(), true, 48, cx); pass(0);
  assert.equal(sections.inbox.over, false);
  assert.equal(card("10"), null);
});

test("a card whose number HQ gives to another question goes at once, and your pick stays with the first", async () => {
  const files = { [BOARD]: `## Needs you\n${MENU}\n`, [PICKS]: "# Picks" }, page = await overRow({ files }), { row, cx, card, to, onto, press, pass, sections, sent } = page;
  menuIn(); card("10"); to("10"); onto("10"); press("choice-10-b"); card("10");
  const button = row("send-10-card");
  files[BOARD] = `## Needs you\n${FONT}\n`; await sections.load(cx);
  click(button, cx); await settle(); assert.deepEqual(sent, [], "a press as it changed sends nothing");
  assert.equal(card("10"), null); pass(1000);
  assert.doesNotMatch(text(row("question-10")), /Your pick/);
  files[BOARD] = `## Needs you\n${MENU}\n`; await sections.load(cx); card("10");
  assert.match(text(row("says-10")), /Your pick 10B: One list/);
});

test("a card offers no Send for a question its doc has dropped", async () => {
  const [one] = asking().questions, two = { ...one, key: "k2", id: "2", title: "What does it say?" }, asks = (...questions) => { host.state.shared["tc.docs.questions"] = [asking({ questions })]; };
  const page = await overRow({ files: {}, terminals: [hq, { address: "t5", state: "live", name: "fix-sign-in", program: claude }], shared: { "tc.docs.needs": [], "tc.docs.questions": [asking({ questions: [one, two] })] } }), { row, card, to, onto, press, open } = page;
  const [a, b] = [`${PICKS}-k1`, `${PICKS}-k2`];
  open(b); press(`choice-${b}-a`); open(b);
  to(a); onto(a); press(`choice-${a}-b`); card(a);
  assert.equal(row(`send-${PICKS}-k1-card`).tip, "To fix-sign-in");
  asks(two); card(a);
  assert.match(text(row(`says-${a}`)), /No longer asked/);
  assert.deepEqual([row(`send-${PICKS}-k1-card`), row(`choice-${a}-b`).handlers.on_click ?? null], [null, null]);
});

test("a pick taken back in its card leaves the note's Send on its row", async () => {
  const { row, card, to, onto, press } = await overRow(), { inbox } = latest;
  inbox.answering.keep(inbox.answers().groups[0].asks.find((ask) => ask.id === "10"), { pick: "b", note: "but smaller", sent: null });
  to("10"); card("10"); onto("10"); press("choice-10-b");
  assert.ok(row("send-10"));
});

test("a card has the note you wrote in its doc, which goes with the pick", async () => {
  const { row, card, to } = await overRow(), { say } = await import("../../shared/doc-answers.js");
  menuIn(); const [doc] = host.state.shared["tc.docs.questions"]; say(doc, doc.questions[0], { pick: "b", note: "for now", sent: null, asked: { id: "10" } });
  card("10"); to("10");
  assert.match(text(card("10")), /Your note: for now/);
});

test("picks go to HQ as one message, then the questions leave the list and stop counting", async () => {
  const { row, cx, sent } = await answerHQ();
  assert.deepEqual([row("send-10"), row("send-all")], [null, null], "nothing is picked beforehand");

  click(row("question-row-10"), cx);
  click(row("choice-10-b"), cx);
  click(row("question-row-10"), cx);
  assert.equal(text(row("question-row-10")), "10Menu looknav-menu · Your pick 10B: one listSend");
  assert.deepEqual([text(row("send-10")), row("send-all")], ["Send", null], "one waiting needs no more than its own");
  click(row("recommend-all"), cx);
  assert.deepEqual([text(row("send-all")), row("send-all").tip], ["Send 2", "Sends 9A 10B to HQ"], "a choice already made stays");
  click(row("send-all"), cx);
  await settle();

  assert.deepEqual(sent, [["send", "t1", "9a 10b\n\nAnswered in the sidebar."]]);
  assert.deepEqual([row("question-row-9"), row("question-row-10")], [null, null]);
  assert.equal(went("10"), "Menu looknav-menu · Sent 10B: one list");
  assert.deepEqual([row("send-10"), row("send-all")], [null, null]);
  assert.equal(text(row("section-answer")), "Inbox1", "the doc is what's left");
});

// The Inbox as it moves, on a clock of its own: `later` passes some of it, and `says` is each row in the list, with "+" where it shows its check.
async function moving(t, more = {}, width = 362) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const page = await sidebar(width, { hc: async () => ({ code: 0, stdout: "", stderr: "" }), shared: { "tc.docs.needs": needs }, ...more }, "inbox"), { cx, draw } = page, row = (id) => find(draw(), id);
  const later = (ms) => { t.mock.timers.tick(ms); cx.after.splice(0).forEach((fn) => fn(cx)); };
  const says = () => kids(row("inbox-list")).map(seen).filter(Boolean), checked = (id) => style(row(`went-${id}-check`), "w") > 0;
  return { ...page, row, later, says, checked, press: (...ids) => ids.forEach((id) => click(row(id), cx)) };
}

test("an answered question drops off the count at once, shows its check, then leaves, and the ones around it stay", async (t) => {
  const { row, later, checked, press } = await moving(t);
  press("question-row-10", "choice-10-b", "send-10"); await settle();
  assert.match(text(row("section-answer")), /^Inbox2/);
  assert.equal(seen(row("question-row-10")), "Menu looknav-menu · Sent 10B: one list");
  assert.deepEqual([checked("10"), checked("9")], [true, false]);
  later(1000);
  assert.ok(row("question-row-10"));
  later(600); row("question-row-10"); later(600);
  assert.deepEqual([row("question-row-10"), Boolean(row("question-row-9")), Boolean(row(`needs-${needs[1].path}`))], [null, true, true]);
});

test("a sent question's choices close up under it in one move, while it shows its check", async (t) => {
  const { row, later, checked, press, side } = await moving(t), high = () => side.motion.folds.get("choices-question-10")?.up;
  press("question-row-10", "choice-10-b", "send-10"); row("question-10"); await settle();
  assert.ok(row("choice-10-a"), "there to fade");
  assert.equal(findAll(row("choice-10-b"), (el) => el.kind === "svg").length, 0, "the check is on its number");
  assert.doesNotMatch(seen(row("question-row-10")), /three sections/i, "from the first draw after it went");
  assert.equal(style(row("send-10"), "opacity"), 0.6, "it goes with its choice, and can't be pressed again");
  assert.deepEqual([checked("10"), high()], [true, false]);
  later(600); row("question-10");
  assert.deepEqual([row("choice-10-a"), row("send-10"), checked("10")], [null, null, true], "and the question is still there");
});

test("one opened while an answered question closes up stays open", async (t) => {
  const { row, later, press } = await moving(t);
  press("question-row-10", "choice-10-b", "send-10"); row("question-10"); await settle();
  press("question-row-9");
  later(600);
  assert.deepEqual([row("choice-10-a"), Boolean(row("choice-9-a"))], [null, true]);
});

test("a question closed, or another opened, while its answer is going leaves nothing of it open", async (t) => {
  for (const pressed of ["question-row-10", "question-row-9"]) {
    let finish; const { row, later, press } = await moving(t, { hc: () => new Promise((resolve) => { finish = resolve; }) });
    press("question-row-10", "choice-10-b", "send-10"); row("question-10"); press(pressed); row("question-10");
    finish({ code: 0, stdout: "", stderr: "" }); await settle(); row("question-10"); later(600);
    assert.equal(row("choice-10-b"), null);
    assert.equal(Boolean(row("choice-9-a")), pressed === "question-row-9", "the one opened meanwhile stays open");
    t.mock.timers.reset();
  }
});

test("a press on an answered question before it has gone opens it again, to change what was sent", async (t) => {
  const { row, later, press } = await moving(t);
  press("question-row-10", "choice-10-b", "send-10"); await settle();
  press("question-row-10"); later(5000);
  assert.ok(row("choice-10-a"), "it stays while it's open");
  press("choice-10-a");
  assert.equal(text(find(row("choice-10-a"), "send-10")), "Send");
});

test("a question that's taken back, or a send that fails, never shows a check", async (t) => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, page = await moving(t, { files, readTextFile: async (path) => files[path] ?? null, hc: async () => ({ code: 1, stdout: "", stderr: "no" }) }), { row, checked, press, side, cx } = page;
  press("question-row-10", "choice-10-b", "send-10"); await settle();
  assert.equal(checked("10"), false);
  assert.match(text(row("send-failed-10")), /Couldn't send/);
  assert.match(text(row("section-answer")), /^Inbox3/);
  files[BOARD] = board.replace(/- 9.*\n/, ""); row("question-row-9");
  await side.inbox.load(cx);
  assert.ok(!row("question-row-9") || !checked("9"));
  page.later(300);
  assert.equal(row("question-row-9"), null, "and it doesn't wait");
});

test("while the pointer is on the Inbox no row moves or leaves, and once it goes or rests for five seconds they catch up", async (t) => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, page = await moving(t, { files, readTextFile: async (path) => files[path] ?? null }), { row, later, cx, side, tick, checked } = page;
  host.state.window = { visible: true, active: true };
  const part = () => row("sheet-inbox-part").handlers, ids = () => findAll(row("inbox-list"), (n) => /^question-row-\d+$|^needs-(?!open).*\.md$/.test(n.elementId ?? "")).map((n) => n.elementId), write = async (lines) => { files[BOARD] = `## Needs you\n${lines.join("\n")}\n`; await side.inbox.load(cx); };
  const nine = "- 9. hq: save the rule (pick a: yes).", ten = board.split("\n")[2], eight = "- 8. hq: push it? (a, pick: yes / b: no)", before = ids();
  part().on_hover(true, cx);
  assert.equal(before.length, 3);
  await write([eight, ten]); // A new one on top, and one HQ dropped.
  assert.deepEqual(ids(), before);
  assert.match(text(row("section-answer")), /^Inbox3/, "the count is what's so");
  part().on_hover(false, cx); side.split.still.moves("agents"); later(50);
  assert.deepEqual(ids(), before, "on its way to the agents it's on neither for a moment");
  side.split.still.leaves("agents", cx, () => {}); later(50); row("question-row-9"); later(500);
  assert.deepEqual([Boolean(row("question-row-8")), row("question-row-9")], [true, null]);

  // A doc dealt with says so in its place, and goes with the rest.
  part().on_hover(true, cx); host.state.shared["tc.docs.list"] = needs; host.state.shared["tc.docs.needs"] = [needs[0]];
  assert.ok(checked(needs[1].path)); later(3000); row("inbox-list"); later(700);
  assert.ok(row(`needs-${needs[1].path}`));
  later(1400); tick();
  await write([nine, eight, ten]);
  assert.ok(row("question-row-9"), "a pointer left lying there holds nothing");
  later(500);
  assert.equal(row(`needs-${needs[1].path}`), null);
});

test("a question opened from elsewhere comes in while the pointer is on the Inbox", async (t) => {
  const { row, cx, side, press, later } = await moving(t);
  press("question-row-10", "choice-10-b", "send-10"); await settle(); row("question-row-10"); later(1600); row("question-row-10"); later(600);
  assert.equal(row("question-row-10"), null);
  row("sheet-inbox-part").handlers.on_hover(true, cx);
  side.inbox.revisit({ id: "10", key: "10", title: "Menu look", entry: "e", doc: null, gone: PICKS }, cx);
  assert.ok(row("question-row-10"));
});

// The Inbox with the pointer on it, and a way to change what HQ's board asks.
async function pointed(t, width = 362, more = {}) {
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, page = await moving(t, { files, readTextFile: async (path) => files[path] ?? null, ...more }, width), { row, cx, side, later } = page;
  host.state.window = { visible: true, active: true };
  const over = (on) => { side.split.still.rests("lists", on && width > 48, cx); row("sheet-inbox-part").handlers.on_hover(on, cx); }, move = () => row("sheet-inbox-part").handlers.on_mouse_move({}, cx);
  over(true); move();
  return { ...page, over, wait: (ms) => { for (; ms > 0; ms -= 500) { move(); later(500); row("inbox-list"); } }, write: async (...lines) => { files[BOARD] = `## Needs you\n${lines.join("\n")}\n`; await side.inbox.load(cx); } };
}
const [NINE, TEN] = board.split("\n").slice(1);

test("what you answered doesn't come back unanswered under the pointer once HQ or its session has dropped it", async (t) => {
  const { row, press, wait, write, over, later, checked } = await pointed(t);
  press("question-row-10", "choice-10-b", "send-10"); await settle(); wait(3000);
  assert.ok(checked("10"), "it waits for the pointer");
  await write(NINE); wait(1000);
  assert.ok(checked("10"));
  over(false); later(50); row("question-row-10"); later(500);
  assert.equal(row("question-row-10"), null);
  t.mock.timers.reset();

  const agent = { address: "t5", state: "live", program: claude, name: "wk", status: "blocked" }, at = (status) => { host.state.terminals = [hq, ...(status ? [{ ...agent, status }] : [])]; host.state.agents = [{ address: "t1", pane: "p1" }, ...(status ? [{ address: "t5", pane: "p5", status, program: claude }] : [])]; };
  const other = await pointed(t, 362, { terminals: [hq, agent], agents: [{ address: "t5", pane: "p5", status: "blocked", program: claude }] });
  assert.ok(other.row("stopped-t5"));
  at("working"); assert.ok(other.checked("stopped-t5")); other.wait(1000);
  at(null); assert.ok(other.checked("stopped-t5"), "its check stays after it closes");
});

test("a question HQ took back under the pointer keeps its place and can't be answered", async (t) => {
  const { row, press, write } = await pointed(t);
  press("question-row-10"); assert.ok(row("choice-10-b"));
  await write();
  assert.deepEqual([text(row("says-10")), row("choice-10-b").handlers.on_click, row("send-10")], ["nav-menu · No longer asked", undefined, null]);
  press("question-row-9");
  assert.deepEqual([text(row("says-9")), row("choice-9-a")], ["HQ · No longer asked", null]);
});

test("Use all recommended leaves out a question that waits out of sight", async (t) => {
  const { row, press, write, over, later } = await pointed(t);
  await write(NINE, TEN, "- 12. hq: delete the old copies? (a, pick: yes / b: no)");
  assert.equal(row("question-row-12"), null);
  assert.doesNotMatch(row("recommend-all").tip, /12a/);
  press("recommend-all");
  assert.equal(row("send-all").tip, "Sends 9A 10A to HQ");
  over(false); later(50);
  assert.match(row("recommend-all").tip, /^Pick 12A\./, "it's there to take once you can see it");
});

test("the folded sidebar's card opens with what's asked now, not with what it last held", async (t) => {
  const { row, cx, write, over, later } = await pointed(t, 48), card = (on) => row("answer-card").handlers.on_open_change(on, cx);
  card(true); later(100); assert.match(text(row("answer-card-inside")), /Menu look/);
  assert.deepEqual(findAll(row("answer-card-inside"), (n) => n.tip && /^(question-row|needs|stopped)-(?!open)/.test(n.elementId)), [], "no tooltip over a whole row");
  over(true); card(false); row("answer-card"); later(3_600_000);
  await write("- 11. hq: a new one (a, pick: yes / b: no)", "- 12. hq: another (a, pick: yes / b: no)");
  row("answer-card"); over(true); card(true); later(100);
  assert.deepEqual(["9", "10", "11", "12"].map((id) => Boolean(row(`question-row-${id}`))), [false, false, true, true]);
});

test("with the pointer on the agents, an answered question and an open Decided stay until it goes", async (t) => {
  const { row, side, cx, press, over, later } = await pointed(t), { still } = side.split;
  press("question-row-10", "choice-10-b", "send-10"); await settle(); row("question-row-10");
  over(false); still.moves("agents"); later(50);
  for (let i = 0; i < 12; i++) { still.moves("agents"); later(250); row("inbox-list"); }
  assert.ok(row("question-row-10"));
  side.inbox.look = "elsewhere"; side.inbox.tidy(cx);
  assert.equal(side.inbox.look, "elsewhere");
  still.leaves("agents", cx); later(50); row("question-row-10"); later(600);
  assert.equal(row("question-row-10"), null);
  side.inbox.tidy(cx); assert.equal(side.inbox.look, null);
});

test("the folded sidebar's card stays while the pointer is on it, though HQ took back all it had", async (t) => {
  const { row, cx, over, write, later } = await pointed(t, 48, { shared: { "tc.docs.needs": [] } });
  row("answer-card").handlers.on_open_change(true, cx); row("answer-card-inside"); over(true);
  await write();
  assert.ok(row("answer-card-inside"));
  over(false); later(50); row("answer-card-inside"); later(600); row("answer-card-inside");
  assert.equal(row("answer-card-inside"), null);
});

test("a pointer that leaves with nothing held doesn't stop the next one from holding", async () => {
  const { side, cx } = await sidebar(362, {}, "inbox"), { still } = side.split, draw = () => side.render(cx), go = () => cx.after.splice(0).forEach((fn) => fn(cx));
  draw(); still.leaves("inbox", cx); go();
  still.moves("inbox");
  assert.ok(still.of("inbox")?.length);
});

test("once the lists let go both are drawn, whichever saw it", async () => {
  const { side, cx } = await sidebar(362, {}, "lists"), told = [];
  host.state.window = { visible: true, active: true };
  const { still } = side.split; side.render(cx);
  still.told = () => told.push("both");
  still.drew("inbox", []); still.moves("agents"); still.leaves("agents", cx); cx.after.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual([told, still.of("inbox")], [["both"], null]);
});

const { SEEN_IN_A_ROW } = await loadMod("../shared/motion.js");
test("a sent question holds its place while the pointer is on the Inbox, however long it rests, so a click lands where it was aimed", async (t) => {
  const { row, later, press, cx, tick, side } = await moving(t), part = () => row("sheet-inbox-part").handlers;
  host.state.window = { visible: true, active: true };
  part().on_hover(true, cx); part().on_mouse_move({}, cx); side.split.still.rests("lists", true, cx);
  press("question-row-10", "choice-10-b", "send-10"); await settle(); press("question-row-9");
  for (let i = 0; i < 16; i++) { later(500); tick(); assert.ok(row("question-row-10"), `still there ${(i + 1) / 2}s on`); }
  assert.equal(side.split.still.held, false, "the list itself let go after five seconds");
  let drew = 0; side.split.still.told = () => { drew++; };
  part().on_hover(false, cx); side.split.still.rests("lists", false, cx); later(50);
  assert.ok(drew, "and leaving asks for the draw it goes in");
  row("question-row-10"); later(500);
  assert.equal(row("question-row-10"), null);
});

test("a sent question goes once you're in another window, since Herdr never says the pointer went past the edge", async (t) => {
  const { row, later, press, cx, side } = await moving(t);
  host.state.window = { visible: true, active: true }; row("sheet-inbox-part").handlers.on_hover(true, cx); side.split.still.rests("lists", true, cx);
  press("question-row-10", "choice-10-b", "send-10"); await settle(); row("question-row-10"); later(2000);
  assert.ok(row("question-row-10"));
  host.state.window = { visible: true, active: false };
  const { still } = side.split; still.free(); // The list itself let go long ago.
  let drew = 0; still.told = () => { drew++; }; still.tick(cx);
  assert.ok(drew); row("question-row-10"); later(500);
  assert.equal(row("question-row-10"), null);
  host.state.window = { visible: true, active: true };
  assert.equal(still.here.size, 0, "back by keyboard, it counts once it moves here");
});

test("a sent question waits while a card is up beside any of the lists, since the card moves with its row", async (t) => {
  const { row, later, press, cx, tick, side } = await moving(t), { still } = side.split;
  host.state.window = { visible: true, active: true };
  press("question-row-10", "choice-10-b", "send-10"); await settle(); row("question-row-10");
  const reviews = { warm: true }; still.cards.add(reviews); still.rests("lists", true, cx); still.rests("lists", false, cx); // Onto it from its row.
  for (let i = 0; i < 16; i++) { later(500); tick(); assert.ok(row("question-row-10"), `still there ${(i + 1) / 2}s on`); }
  assert.ok(row(`needs-${needs[1].path}`));
  let drew = 0; still.told = () => { drew++; }; still.tick(cx); assert.equal(drew, 0, "and nothing draws meanwhile");
  reviews.warm = false; still.tick(cx); assert.equal(drew, 1);
  row("question-row-10"); still.tick(cx); assert.equal(drew, 1, "once, not all the way out"); later(500);
  assert.equal(row("question-row-10"), null);
});

test("a sent question goes though Herdr never says the pointer went from the lists into a card and on from there", async (t) => {
  const { row, later, press, cx, side } = await moving(t), { still } = side.split, was = globalThis.window, at = { x: 200, y: 600 };
  host.state.window = { visible: true, active: true }; globalThis.window = { ...was, mouse_position: () => ({ ...at }) }; t.after(() => { globalThis.window = was; });
  press("question-row-10", "choice-10-b", "send-10"); await settle(); row("question-row-10");
  const agents = { warm: true }; still.cards.add(agents); still.rests("lists", true, cx, { x: 0, y: 40, width: 430, height: 1000 });
  later(2000); assert.ok(row("question-row-10"));
  at.x = 520; later(500); assert.ok(row("question-row-10"), "in the card");
  let drew = 0; still.told = () => { drew++; }; at.x = 1300; agents.warm = false; still.tick(cx);
  assert.equal(drew, 1); row("question-row-10"); later(500);
  assert.equal(row("question-row-10"), null);
});

test("every list's cards count for that", async () => {
  const { side } = await sidebar(362), { cards } = side.split.still;
  assert.deepEqual([cards.has(side.agents.cards), cards.has(side.sections.cards)], [true, true]);
  const { side: { inbox, split } } = await sidebar(362, {}, "inbox"); assert.ok(split.still.cards.has(inbox.cards));
});

test("a sent question also waits while the pointer rests on what's under the Inbox", async (t) => {
  const { row, later, press, cx, tick, side } = await moving(t), { still } = side.split;
  host.state.window = { visible: true, active: true };
  press("question-row-10", "choice-10-b", "send-10"); await settle(); row("question-row-10"); still.rests("lists", true, cx);
  for (let i = 0; i < 16; i++) { later(500); tick(); assert.ok(row("question-row-10"), `still there ${(i + 1) / 2}s on`); }
  still.rests("lists", false, cx); later(50); row("question-row-10"); later(500);
  assert.equal(row("question-row-10"), null);
});

test("a sent question waits in the folded sidebar's card, whether its cell hears that the pointer went first, last or never", async (t) => {
  for (const order of ["cell", "card", "never"]) {
    const { row, later, press, cx, tick } = await moving(t, {}, 48), cell = (on) => row("sheet-inbox-part").handlers.on_hover(on, cx), card = (on) => row("answer-card-inside").handlers.on_hover(on, cx);
    host.state.window = { visible: true, active: true };
    cell(true); row("answer-card").handlers.on_open_change(true, cx); row("answer-card-inside");
    if (order === "cell") cell(false);
    card(true); if (order === "card") cell(false);
    press("question-row-10", "choice-10-b", "send-10"); await settle();
    for (let i = 0; i < 16; i++) { later(500); tick(); assert.ok(row("question-row-10"), `${order} first, still there ${(i + 1) / 2}s on`); }
    card(false); later(50); row("question-row-10"); later(500);
    assert.equal(row("question-row-10"), null);
    t.mock.timers.reset();
  }
});

test("a sidebar folded under the pointer doesn't go on counting it as on the Inbox", async (t) => {
  const { row, cx, side, draw } = await moving(t), { inbox } = side;
  row("sheet-inbox-part").handlers.on_hover(true, cx); assert.equal(inbox.over, true);
  host.state.sidebarWidth = 48; draw();
  assert.equal(inbox.over, false);
  // Nor does its card, once that closes under it.
  row("answer-card").handlers.on_open_change(true, cx); row("answer-card-inside").handlers.on_hover(true, cx); assert.equal(inbox.over, true);
  inbox.shut();
  assert.equal(inbox.over, false);
});

test("with the pointer elsewhere a sent question leaves by itself", async (t) => {
  const { row, later, press } = await moving(t);
  press("question-row-10", "choice-10-b", "send-10"); await settle(); row("question-row-10"); later(SEEN_IN_A_ROW - 100);
  assert.ok(row("question-row-10")); later(150); row("question-row-10"); later(500);
  assert.equal(row("question-row-10"), null);
});

test("an agent you answered and a doc that's settled leave with a check too, and one whose terminal died without", async (t) => {
  const agent = (address, status) => ({ address, state: "live", name: `at-${address}`, program: claude, status, report: { msg: "Run it?" } });
  const all = (...agents) => ({ terminals: [hq, ...agents], agents: [{ address: "t1", pane: "p1" }, ...agents] });
  const { row, checked, later } = await moving(t, { ...all(agent("t2", "blocked"), agent("t3", "blocked")), shared: { "tc.docs.needs": needs, "tc.docs.list": needs } });
  assert.ok(row("stopped-t2") && row("stopped-t3"));
  Object.assign(host.state, all(agent("t2", "working")));
  host.state.shared["tc.docs.needs"] = [needs[0]];
  assert.deepEqual([checked("stopped-t2"), checked(needs[1].path)], [true, true]);
  assert.ok(!row("stopped-t3") || !checked("stopped-t3"));
  later(1600); row("stopped-t2"); later(500);
  assert.deepEqual([row("stopped-t2"), row("stopped-t3"), row(`needs-${needs[1].path}`)], [null, null, null]);
});

test("a doc that's deleted or moved leaves without a check, since nobody dealt with it", async (t) => {
  const { row, checked } = await moving(t, { shared: { "tc.docs.needs": needs, "tc.docs.list": needs } });
  assert.ok(row(`needs-${needs[1].path}`));
  Object.assign(host.state.shared, { "tc.docs.needs": [needs[0]], "tc.docs.list": [needs[0]] });
  assert.ok(!row(`needs-${needs[1].path}`) || !checked(needs[1].path));
});

test("a question that's open here leaves with its check once it's answered in Docs or in chat", async (t) => {
  const { row, checked, later, press, side } = await moving(t), { inbox } = side;
  press("question-row-9"); assert.ok(row("choice-9-a"));
  const ask = inbox.answers().groups[0].asks.find(({ id }) => id === "9");
  inbox.answering.keep(ask, { pick: "a", note: "", sent: Date.now() });
  assert.deepEqual([checked("9"), inbox.answering.opened], [true, null]);
  later(1600); row("question-row-9"); later(500);
  assert.equal(row("question-row-9"), null);
});

test("a question isn't in Decided while it's still on its way out", async (t) => {
  const { row, later, press, side } = await moving(t), { inbox } = side;
  press("question-row-9", "choice-9-a", "send-9"); await settle();
  inbox.lately = [{ id: "9", key: "9", row: "#9", entry: "e", title: "Save the rule", pick: "a", says: "yes", over: [], by: "hq", doc: null, at: Date.now() }];
  assert.ok(row("question-row-9")); assert.equal(row("section-decided"), null);
  later(1600); row("question-row-9"); later(500); row("question-row-9");
  assert.ok(row("section-decided"));
});

test("with motion off an answered question is in Decided as soon as it has left", async (t) => {
  const { row, later, press, side, cx } = await moving(t), { inbox } = side, { setStill } = await import("../../shared/motion.js");
  press("question-row-9", "choice-9-a", "send-9"); await settle();
  setStill(true); // After the first draw, which asks the system.
  try {
    inbox.lately = [{ id: "9", key: "9", row: "#9", entry: "e", title: "Save the rule", pick: "a", says: "yes", over: [], by: "hq", doc: null, at: Date.now() }];
    assert.ok(row("question-row-9"));
    later(1600);
    assert.ok(row("section-decided"), "in the draw it leaves in, since nothing asks for another");
    assert.equal(row("question-row-9"), null);
  } finally { setStill(false); }
});

test("the folded sidebar's card shows the last check, then closes, with older docs waiting or none", async (t) => {
  for (const older of [[], [{ ...needs[0], at: Date.now() - 9 * 86_400_000 }]]) {
    const { row, later, press, cx } = await moving(t, { files: { [BOARD]: "## Needs you\n- 9. hq: save the rule (pick a: yes).\n" }, shared: { "tc.docs.needs": older, "tc.docs.list": older } }, 48);
    row("answer-card").handlers.on_open_change(true, cx);
    press("choice-9-a", "send-9"); await settle();
    row("answer-card"); later(1000);
    assert.ok(row("answer-card-inside"), "not before the check has been seen");
    later(700); row("answer-card"); later(500); row("answer-card");
    assert.equal(row("answer-card-inside"), null);
    t.mock.timers.reset();
  }
});

test("a draw that Herdr cuts off doesn't leave the Inbox with what was so then", async (t) => {
  const { row, side } = await moving(t), { inbox } = side;
  row("question-row-9");
  inbox.asOf = { at: Date.now(), answers: inbox.answers() };
  host.state.shared["tc.docs.needs"] = [];
  assert.match(text(row("section-answer")), /^Inbox2/);
  inbox.asOf = { at: Date.now() - 60, answers: { open: 9 } };
  assert.equal(inbox.answers().open, 2);
});

test("sent answers go in the activity log as one decision, and answers that didn't go don't", async () => {
  const logged = [], exec = async (_command, args) => { if (args[2] === "decided") logged.push(args.slice(3).filter((arg) => !arg.startsWith("--answers="))); return { code: 0, stdout: "{}", stderr: "" }; };
  const { row, cx } = await answerHQ({ exec });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  assert.deepEqual(logged, [["--more=10. Menu look. Picked b, one list. Over a, three sections.", "--by=nav-menu", `--link=${PICKS}`, "--", "10b: One list. Menu look"]]);
  const failed = await open({ exec, hc: async () => ({ code: 1, stdout: "", stderr: "no" }) });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(failed.row(id), failed.cx);
  await settle();
  assert.equal(logged.length, 1);
});

test("an answer to a board line with only letters is logged as its doc's question, whose choices it was picked from", async () => {
  const titles = [], exec = async (_command, args) => { if (args[2] === "decided") titles.push(args.at(-1)); return { code: 0, stdout: "{}", stderr: "" }; };
  for (const line of ["(pick a)", "(a / b, pick b)", "(a, pick: three sections / b: one list)"]) {
    const { row, cx } = await answerHQ({ exec, files: { [BOARD]: board.replace("(a, pick: three sections / b: one list)", line), [PICKS]: "# Picks" }, shared: worded("Blue", "Red", "Which color?") });
    for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
    await settle();
  }
  assert.deepEqual(titles, ["10b: Red. Which color?", "10b: Red. Which color?", "10b: Red. Menu look"]);
});

test("a sent answer can be changed and sent again, and stays sent after a restart", async () => {
  const { row, cx, sent } = await answerHQ();
  for (const id of ["question-row-9", "choice-9-a"]) click(row(id), cx);
  click(row("send-9"), cx);
  await settle();

  const again = await panel(cx, false), at = (id) => find({ children: again.rows(theme(), 362) }, id);
  await again.load(cx);
  latest = again;
  assert.equal(at("question-row-9"), null, "it left, and stays gone");
  assert.equal(went("9"), "Save the ruleHQ · Sent 9A: yes");
  click(at("question-row-10"), cx);
  click(at("choice-10-a"), cx);
  click(at("choice-10-b"), cx);
  click(at("choice-10-b"), cx);
  assert.equal(at("send-10"), null, "a second click takes a pick back");
  reopen("9", cx);
  click(at("choice-9-a"), cx);
  assert.match(text(at("question-row-9")), /Sent \d+:\d\d[ap]m$/, "the same choice again changes nothing");
  assert.equal(sent.length, 1);
});

test("beside a three-digit question every row's words start on its column, the line for older docs too", async () => {
  const at = async (id) => { const { row } = await open({ files: { [BOARD]: `## Needs you\n- ${id}. hq: save the rule (pick a: yes).\n` }, shared: { "tc.docs.needs": [{ ...needs[0], at: Date.now() - 9 * 86_400_000 }] } }); return [style(kids(row(`question-row-${id}`))[0], "w"), style(kids(row("older-docs"))[0], "w")]; };
  const [two, three] = [await at("27"), await at("270")];
  assert.deepEqual([two[0], three[0]], [two[1], three[1]]);
  assert.notDeepEqual(two, three);
});

test("a pick moves no words under its question, at any width", async () => {
  const words = "nav-menu: menu look (a, pick: three sections with their own headings / b: one list that scrolls).", { sections, row, cx } = await open({ files: { [PICKS]: "# Picks", [BOARD]: `## Needs you\n- 10. ${words} In ~/.claude/plans/picks.md.\n` } });
  // Each line of words in the two choices, without what a tag or Send adds.
  const lines = (width) => ["a", "b"].map((letter) => { const at = find({ children: sections.rows(theme(), width) }, `choice-10-${letter}-words`); return [kids(at).length, style(find(at, `choice-10-${letter}-name`) ?? {}, "max_w") ?? null]; });
  click(row("question-row-10"), cx);
  const widths = Array.from({ length: 280 }, (_, i) => 220 + i), before = widths.map(lines);
  for (const letter of ["a", "b"]) { click(row(`choice-10-${letter}`), cx); assert.deepEqual(widths.map(lines), before, letter); }
});

test("a send that fails says why and keeps the picks, and one under way can't be sent twice or changed", async () => {
  let finish;
  const { row, cx } = await open({ hc: () => new Promise((resolve) => { finish = resolve; }) });
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
  assert.deepEqual([style(row("send-10"), "opacity"), row("send-10").tip], [0.6, undefined], "dim, and as wide");
  assert.equal(row("choice-10-b").handlers.on_click, undefined);

  finish({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' });
  await settle();
  assert.match(text(row("send-failed-10")), /^Couldn't send to HQ: it's waiting on a prompt/);
  assert.equal(row("send-10").tip, "To HQ");
  click(row("choice-10-b"), cx);
  assert.equal(row("send-failed-10"), null);
});

test("an answer to a question HQ took off the board is forgotten", async () => {
  const files = { [BOARD]: board }, { row, cx, sections } = await open({ files });
  for (const id of ["question-row-10", "choice-10-a"]) click(row(id), cx);
  files[BOARD] = null;
  await sections.load(cx);
  files[BOARD] = board;
  await sections.load(cx);
  assert.ok(row("send-10"), "a board that couldn't be read for a moment changes nothing");

  files[BOARD] = board.replace(/- 10.*\n/, "");
  await sections.load(cx);
  assert.deepEqual(host.state.shared["tc.side.answers"].said, {});
});

// What the Docs sidebar row says one doc asks.
const asking = (more = {}) => ({ key: "~/.claude/plans/picks.md", path: PICKS, title: "Picks", at: Date.now(), needs: true, whole: true, to: { address: "t5", name: "fix-sign-in" },
  questions: [{ key: "k1", id: "1", title: "Where does sign-in go?", options: [{ letter: "a", label: "The page you came from", why: "It's what people expect.", recommended: true }, { letter: "b", label: "Home", why: "", recommended: false }] }], ...more });
const DOC_ID = `send-${PICKS}-k1`;

test("a row says whose it is, and a click on the name goes to that session while it's live", async () => {
  const menu = { address: "t2", state: "live", name: "nav-menu", program: claude }, doc = { path: `${HOME}/docs/builtins-audit/plan.md`, title: "What ships", ask: "One line in the `builtins-audit` session.", at: Date.now() };
  const { row, cx } = await open({ terminals: [hq, menu], agents: [{ address: "t2", pane: "p2" }], shared: { "tc.docs.needs": [doc] } });
  click(row("owner-10"), cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p2" }]);
  assert.equal(row("owner-10").tip, undefined, "it isn't cut, so there's nothing to add");
  // Its session has closed, so its task's folder names it, with nowhere to go.
  assert.equal(text(row(`says-${doc.path}`))  , "builtins-audit · One line in the builtins-audit session.");
  assert.equal(row(`owner-${doc.path}`).handlers.on_click, undefined);
  assert.equal(row(`needs-${doc.path}`).tip, undefined, "a tooltip would open over the card");

  // A ticket's folder is in capitals and its session isn't.
  const ticket = { ...doc, path: `${HOME}/docs/ABC-12/plan.md` }, its = await open({ terminals: [hq, { ...menu, name: "abc-12" }], agents: [{ address: "t2", pane: "p2" }], shared: { "tc.docs.needs": [ticket] } });
  assert.equal(text(its.row(`owner-${ticket.path}`)), "ABC-12");
  click(its.row(`owner-${ticket.path}`), its.cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p2" }]);

  const planner = { address: "t3", state: "live", labels: { "tc.agent": "audit-two", "tc.plan": doc.path.replaceAll("/", "\\") }, program: claude };
  const live = await open({ terminals: [hq, planner, { ...planner, address: "t4", state: "exited" }], agents: [], shared: { "tc.docs.needs": [doc] } });
  assert.equal(text(live.row(`owner-${doc.path}`)), "audit-two", "a live session that calls it its plan comes first");
  click(live.row(`owner-${doc.path}`), live.cx);
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "t3" }]);

  const loose = await open({ terminals: [hq], shared: { "tc.docs.needs": [needs[1]] } });
  assert.equal(text(loose.row(`says-${needs[1].path}`)), "Choose.", "a doc in no task's folder says only what it asks");
  assert.equal(loose.row(`owner-${needs[1].path}`), null);
});

test("a name two sessions share goes to this computer's newest, and another machine's plan isn't this one's doc", async () => {
  const at = (address, created_ms, more) => ({ address, state: "live", name: "nav-menu", program: claude, created_ms, ...more }), doc = { path: `${HOME}/docs/ABC-1/plan.md`, title: "Plan", ask: "Choose.", at: Date.now() };
  const { row, cx } = await open({ terminals: [hq, at("vps/t3", 9), at("t2", 1), at("t4", 5), at("t6", 8, { state: "exited" }), { ...at("vps/t9", 7), name: "far", labels: { "tc.plan": "~/docs/ABC-1/plan.md" } }], agents: [], shared: { "tc.docs.needs": [doc] } });
  click(row("owner-10"), cx);
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "t4" }]);
  assert.equal(text(row(`owner-${doc.path}`)), "ABC-1");

  const planned = (address, created_ms, name) => ({ ...at(address, created_ms), name, labels: { "tc.plan": doc.path } });
  const two = await open({ terminals: [hq, planned("t2", 1, "old"), planned("t4", 5, "new")], shared: { "tc.docs.needs": [doc] } });
  assert.equal(text(two.row(`owner-${doc.path}`)), "new");
});

test("a doc row names the session that asked its questions, live or closed", async () => {
  const doc = { path: PICKS, title: "Picks", ask: "Choose.", at: Date.now() }, asked = (address) => ({ "tc.docs.needs": [doc], "tc.docs.questions": [asking({ whole: false, questions: [], to: { address, name: "fix-sign-in" } })] });
  const live = await open({ terminals: [{ address: "t5", state: "live", name: "renamed", program: claude }], agents: [], files: {}, shared: asked("t5") });
  assert.equal(text(live.row(`owner-${PICKS}`)), "fix-sign-in");
  click(live.row(`owner-${PICKS}`), live.cx);
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "t5" }], "by its address, whatever it's called now");
  const closed = await open({ terminals: [], agents: [], files: {}, shared: asked(null) });
  assert.equal(text(closed.row(`owner-${PICKS}`)), "fix-sign-in");
});

test("a long name leaves the words half the line, and an open question keeps its name whole", async () => {
  const who = "a-session-with-a-very-long-name-that-someone-typed-by-hand";
  const { row, cx } = await open({ files: { [BOARD]: `## Needs you\n- 3. ${who}: menu look (a, pick: three sections / b: one)\n` }, shared: {} });
  assert.equal(text(row("owner-3")), who);
  assert.match(text(row("says-3")), /Recommended 3A: three sections$/);
  assert.equal(style(row("owner-3"), "max_w"), 154);
  click(row("question-row-3"), cx);
  assert.equal(text(row("says-3")), who);
});

test("a long name is whole where the words beside it are short enough to leave it the room", async () => {
  await open();
  const who = "invoice-export-and-refunds", most = (words) => style(find(latest.inbox.says(theme(), "3", { name: who }, words, 308), "owner-3"), "max_w");
  assert.ok(textPx(who, TEXT) > 154);
  assert.ok(most("Picked 3a: one") >= textPx(who, TEXT));
  assert.equal(most("Picked 3a: one list to scan, with the counts in sight"), 154);
});

test("with no HQ, a doc's questions are answered here and go to the session that asked", async () => {
  const { ids, row, cx, sent } = await answerHQ({ terminals: [], shared: { "tc.docs.needs": needs, "tc.docs.questions": [asking()] } });
  assert.deepEqual(ids(), ["rule-answer", "section-answer", `question-${PICKS}-k1`, `row-needs-${needs[1].path}`]);

  click(row(`question-row-${PICKS}-k1`), cx);
  assert.equal(text(row(`choice-${PICKS}-k1-a`)), "ARecommendedThe page you came fromIt's what people expect.");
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
    assert.deepEqual(ids(), ["rule-answer", "section-answer", `row-needs-${PICKS}`]);
  }
});

test("a board question its doc also asks has the doc's choices and the note written there, and still says it was sent once the doc drops it", async () => {
  const doc = asking({ questions: [{ ...asking().questions[0], id: "10" }] }), state = { "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "b", note: "for now" } } } } };
  const page = await answerHQ({ shared: state });
  const { row, cx, sent } = page;
  click(row("question-row-10"), cx);
  assert.equal(text(row("choice-10-b")), "BHomeSend");
  latest.inbox.write(cx);
  assert.equal(row("own-10") && ownBox().value(), "for now");
  click(row("send-10"), cx);
  await settle();
  assert.deepEqual(sent, [["send", "t1", "10b (Home)\n10: for now\n\nAnswered in the sidebar."]]);

  reopen("10", cx);
  page.tick();
  host.state.shared["tc.docs.questions"] = [];
  assert.ok(row("choice-10-b"), "it stays open as the doc changes");
  assert.match(text(row("question-row-10")), /looknav-menu · Sent \d+:\d\d[ap]m$/, "open, its choices show which");
  assert.equal(text(row("choice-10-b")), "BHome");
  latest.inbox.write(cx);
  assert.equal(ownBox().value(), "for now");
  click(row("question-row-10"), cx);
  assert.match(went("10"), /looknav-menu · Sent 10B: Home. for now$/);
});

test("a sent answer its doc words differently still says what it was once it's opened, and its day once that has passed", async () => {
  const doc = asking({ questions: [{ ...asking().questions[0], id: "10" }] }), said = { pick: null, words: "one list", sent: Date.now() - 3 * 86400000 };
  const { row, cx } = await answerHQ({ shared: { "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: said } } } } });
  reopen("10", cx);
  assert.match(text(row("question-row-10")), /Sent (?:Sun|Mon|Tue|Wed|Thu|Fri|Sat): one list$/);
});

test("with no HQ running an old board asks nothing, and the docs still show", async () => {
  for (const terminals of [[], [{ ...hq, state: "finished" }], [{ ...hq, program: { name: "pwsh", agent: false } }]]) {
    const { ids } = await open({ terminals });
    assert.deepEqual(ids(), ["rule-answer", "section-answer", ...needs.map((d) => `row-needs-${d.path}`)]);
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
  const unread = "InboxCouldn't read HQ's questions";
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
  assert.equal(text(row("section-answer")), "InboxCouldn't read HQ's questions", "clear a moment ago, and not known now");

  const failed = await open({ terminals: [], shared: {}, readTextFile: async () => { throw new Error("busy"); } });
  assert.equal(text(failed.row("section-answer")), "InboxCouldn't read HQ's questions", "not known yet");
});

test("until when HQ holds new work back is told to its card, and goes with the file", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks", [`${HOME}/.local/state/hq/holding`]: "until 3:40pm\nmore" }, page = await open({ files }), told = () => host.state.shared["tc.side.holding"];
  assert.equal(told(), "until 3:40pm");
  delete files[`${HOME}/.local/state/hq/holding`];
  await page.sections.load(page.cx);
  assert.equal(told(), null);
});

test("Send comes at the end of the choice you pick, moves to another with it, and has no line of its own", async () => {
  const { row, cx, sent } = await answerHQ();
  click(row("question-row-10"), cx);
  assert.equal(row("send-10"), null, "there is nothing to send, so nothing holds room for it");
  for (const letter of ["a", "b"]) { click(row(`choice-10-${letter}`), cx); assert.equal(text(find(row(`choice-10-${letter}`), "send-10")), "Send"); }
  assert.equal(find(row("choice-10-a"), "send-10"), null);
  click(row("send-10"), cx); await settle();
  assert.equal(sent.length, 1);
  reopen("10", cx);
  assert.equal(row("send-10"), null, "until you pick another");
});

test("a second answer sent while the first is on its way goes right after it, once, and waits where the first didn't go", async () => {
  for (const code of [0, 1]) {
    const went = [], waits = [], { row, cx } = await open({ hc: (args) => { went.push(args[2]); return new Promise((resolve) => waits.push(() => resolve({ code, stdout: "", stderr: "" }))); } });
    for (const id of ["question-row-10", "choice-10-b", "send-10", "question-row-9", "choice-9-a", "send-9"]) click(row(id), cx);
    assert.deepEqual([went.length, style(row("send-9"), "opacity"), row("choice-9-a").handlers.on_click], [1, 0.6, undefined], "its turn hasn't come, and it can't be changed or sent twice");
    waits.shift()(); await settle(); row("question-9");
    assert.equal(went.length, code ? 1 : 2);
    if (code) { assert.ok(row("send-9").handlers.on_click); assert.ok(row("send-failed-10")); continue; }
    assert.match(went[1], /^9a\n/);
    waits.shift()(); await settle();
    assert.equal(went.length, 2);
  }
});

test("one that waited its turn doesn't go once its line on the board is another question", async () => {
  const waits = [], went = [], files = { [BOARD]: `## Needs you\n- 9. hq: save the rule (pick a: yes).\n${MENU}\n`, [PICKS]: "# Picks" };
  const { row, cx, sections } = await open({ files, hc: (args) => { went.push(args[2]); return new Promise((resolve) => waits.push(() => resolve({ code: 0, stdout: "", stderr: "" }))); } });
  menuIn();
  for (const id of ["recommend-all", "send-9", "send-10"]) click(row(id), cx);
  files[BOARD] = `## Needs you\n- 9. hq: save the rule (pick a: yes).\n${FONT}\n`; await sections.load(cx);
  assert.match(text(row("question-row-10")), /which font/i);
  waits.shift()(); await settle(); await settle();
  assert.equal(went.length, 1); assert.match(went[0], /^9a\n/);
});

const THREE = "## Needs you\n- 8. hq: rename it (pick a: yes).\n- 9. hq: save the rule (pick a: yes).\n- 10. nav-menu: menu look (a, pick: three sections / b: one list).\n";
// The Inbox with sends that wait for `lands(code)`, the oldest first, and `board` to change what HQ's board says.
async function slowly(words = THREE, questions = null) {
  const waits = [], went = [], files = { [BOARD]: words, [PICKS]: "# Picks" }, page = await open({ files, ...(questions && { shared: { "tc.docs.needs": [], "tc.docs.questions": questions } }), hc: (args) => { went.push(args[2].split("\n")[0]); return new Promise((resolve) => waits.push((code) => resolve({ code, stdout: "", stderr: "down" }))); } });
  return { ...page, went, press: (...ids) => ids.forEach((id) => { const el = page.row(id); if (el?.handlers.on_click) click(el, page.cx); }), lands: async (code = 0) => { waits.shift()(code); await settle(); await settle(); }, board: async (words) => { files[BOARD] = words; await page.sections.load(page.cx); }, failed: () => ["8", "9", "10"].filter((id) => page.row(`send-failed-${id}`)), why: (id) => text(page.row(`send-failed-${id}`)) };
}
// The sidebar as it comes back from a reload while 10a was on its way and 9a waited, with `screen` what the session's terminal shows.
async function reloaded(quiet) {
  const page = await slowly(); page.press("recommend-all", "send-10", "send-9");
  const { BOARD_ANSWERS } = await import("../../shared/doc-answers.js"), kept = structuredClone(host.state.shared[BOARD_ANSWERS]), ran = [];
  kept.sending = Object.fromEntries(Object.keys(kept.sending).map((id) => [id, Date.now() - quiet]));
  const again = async () => {
    const next = await open({ files: { [BOARD]: THREE, [PICKS]: "# Picks" }, shared: { ...host.state.shared, [BOARD_ANSWERS]: shared() }, hc: async (args) => { ran.push(args[2]); return { code: 0, stdout: "", stderr: "" }; } });
    next.row("send-10");
    return { ...next, looks: () => next.sections.answering.resume(next.cx), failed: (id) => { const el = next.row(`send-failed-${id}`); return el && text(el); } };
  }, shared = () => structuredClone(host.state.shared[BOARD_ANSWERS]);
  host.state.shared[BOARD_ANSWERS] = kept;
  return { ...await again(), ran, again, shared, keep: (change) => { host.state.shared[BOARD_ANSWERS] = { ...shared(), ...change }; } };
}
test("an answer on its way when the sidebar reloads says it may have gone, in every window and after another reload, until it's sent again", async () => {
  const page = await reloaded(61_000);
  assert.equal(style(page.row("send-10"), "opacity"), 0.6, "on its way until something is known, however long that takes");
  page.looks(); assert.equal(page.failed("10"), null, "a window that just woke gets a moment to say it's still sending");
  page.looks();
  const says = /HQ may have this already: the sidebar reloaded while it was sending\. Look there before you send again\./;
  assert.match(page.failed("10"), says);
  assert.match(page.failed("9"), /the sidebar reloaded before its turn came\. Your answer is still here/, "one behind it never left");
  assert.equal(went("10"), "", "never marked as sent"); assert.deepEqual(page.ran, [], "and never sent by itself");
  const next = await page.again(); assert.match(next.failed("10"), says);
  click(next.row("send-10"), next.cx); await settle();
  assert.deepEqual([next.failed("10"), page.ran.length, page.shared().lost.length], [null, 1, 1]); assert.match(went("10"), /Sent 10A/);
  click(next.row("choice-9-a") ?? next.row("question-row-9"), next.cx); click(next.row("choice-9-a"), next.cx);
  assert.deepEqual([next.failed("9"), page.shared().lost], [null, []], "one you change is yours again");
});
test("a send another window is still at is left to it", async () => {
  const page = await reloaded(1000); page.looks(); page.looks(); assert.equal(page.failed("10"), null);
  const woke = await reloaded(61_000); woke.looks();
  woke.keep({ sending: { hq: Date.now() } }); woke.looks();
  woke.keep({ sending: { hq: Date.now() - 61_000 } }); woke.looks(); assert.equal(woke.failed("10"), null, "it was heard of in between");
});

test("a question HQ words another way while its answer is on the way isn't sent twice, and counts as sent", async () => {
  const { press, went: sent, lands, board, row } = await slowly();
  press("recommend-all", "send-10"); await board(THREE.replace("menu look (", "the menu look ("));
  assert.equal(style(row("send-10"), "opacity"), 0.6); press("send-10");
  await lands(); assert.deepEqual(sent, ["10a"]); assert.match(went("10"), /Sent 10A/);
});

test("one that waits its turn still goes when HQ words its question another way", async () => {
  const { press, went: sent, lands, board } = await slowly();
  press("recommend-all", "send-9", "send-10"); await board(THREE.replace("menu look (", "the menu look ("));
  await lands(); await lands(); assert.deepEqual(sent, ["9a", "10a"]); assert.match(went("10"), /Sent/);
});

test("every answer that didn't go is told of, whatever became of the first", async () => {
  const each = await slowly();
  each.press("recommend-all", "send-8", "send-9", "send-10"); await each.lands(1);
  assert.deepEqual(each.failed(), ["8", "9", "10"], "three presses");
  const all = await slowly();
  all.press("recommend-all", "send-all"); await all.board(THREE.replace(/- 8.*\n/, "")); await all.lands(1);
  assert.deepEqual(all.failed(), ["9"], "one press, so once, under the first that's still asked");
  assert.match(text(all.row("send-failed-9")), /Your answers are still here/);
});

test("an answer counts as sent when HQ adds the doc to its line, or Docs reads it, while it's on the way or waits", async () => {
  const bare = "- 10. nav-menu: menu look (a, pick: three sections / b: one list).", one = await slowly(`## Needs you\n${bare}\n`);
  one.press("recommend-all", "send-10"); menuIn(); await one.board(`## Needs you\n${MENU}\n`); await one.lands();
  assert.match(went("10"), /Sent 10A/); one.press("send-10"); await settle(); assert.deepEqual(one.went, ["10a"]);
  const two = await slowly(`## Needs you\n- 9. hq: save the rule (pick a: yes).\n${MENU}\n`);
  two.press("recommend-all", "send-9", "send-10"); menuIn(); await two.lands(); await two.lands();
  assert.deepEqual(two.went, ["9a", "10a"], "its choices are only capitalized there");
});

test("one that waits its turn and can't go says why", async () => {
  const gone = await slowly(); gone.press("recommend-all", "send-9", "send-10");
  host.state.terminals = []; await gone.lands(); host.state.terminals = [{ ...hq, address: "t2" }]; await gone.sections.load(gone.cx);
  assert.deepEqual([gone.went, gone.why("10")], [["9a"], "Couldn't send to HQ: it wasn't there when this one's turn came. Your answer is still here."]);

  const q = (key, id, title) => ({ key, id, title, options: [{ letter: "a", label: "Three sections", why: "", recommended: true }, { letter: "b", label: "One list", why: "" }] });
  const taken = await slowly("## Needs you\n", [asking({ questions: [q("k1", "1", "Where to?"), q("k10", "10", "Menu look")] })]);
  taken.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k10`); await taken.board(`## Needs you\n${MENU}\n`); await taken.lands();
  assert.deepEqual([taken.went, taken.why("10")], [["1a"], "Couldn't send to fix-sign-in: HQ asks this now. Your answer is still here."]);

  const busy = await slowly(); busy.press("recommend-all", "send-9", "send-10");
  host.state.shared["tc.docs.answers"] = { "~/.claude/plans/picks.md": { said: {}, sending: Date.now(), sendId: "page-1" } };
  await busy.board(`${THREE}- 11. x: which font? (a, pick: Inter / b: Geist). In ~/.claude/plans/picks.md.\n`); await busy.lands();
  assert.deepEqual([busy.went, busy.why("10")], [["9a"], "Couldn't send to HQ: another answer was on its way. Your answer is still here."]);

  const other = await slowly(); other.press("recommend-all", "send-9", "send-10");
  const { inbox } = latest, ask = () => inbox.answers().groups[0].asks[2];
  inbox.answering.keep(ask(), { ...inbox.answering.answer(ask()), pick: "b" }); await other.lands(); // As another window would.
  assert.deepEqual([other.went, other.why("10")], [["9a"], "Couldn't send to HQ: it changed while it waited. Your answer is still here."]);
});

// The menu question's doc with its choices in longer words than the board's.
const LONGER = [{ letter: "a", label: "Three sections, one per kind of thing", why: "", recommended: true }, { letter: "b", label: "One list of everything", why: "" }];
const longerIn = (more = {}) => { host.state.shared["tc.docs.questions"] = [asking({ questions: [{ key: "k10", id: "10", title: "Menu look", options: LONGER }], ...more })]; };
test("an answer counts as sent when HQ adds a doc that words its choices another way while it's on its way", async () => {
  const bare = "- 10. nav-menu: menu look (a, pick: three sections / b: one list).", page = await slowly(`## Needs you\n${bare}\n`);
  page.press("recommend-all", "send-10"); longerIn(); await page.board(`## Needs you\n${MENU}\n`); await page.lands();
  const [doc] = host.state.shared["tc.docs.questions"], { answersTo } = await import("../../shared/doc-answers.js"), { sent, pick, words } = answersTo(doc).said.k10;
  assert.deepEqual([Boolean(sent), pick, words], [true, null, "three sections"], "in HQ's words, since the doc's A says something else");
  assert.equal(page.row("recommend-all"), null); page.press("send-10"); await settle(); assert.deepEqual(page.went, ["10a"]);
});

// What's said over the list, of answers whose question is gone or changed.
const missed = (page) => { page.rows(); return [0, 1, 2].map((i) => page.row(`send-missed-${i}`)).filter(Boolean).map(text); };
const LINE_9 = "- 9. hq: save the rule (pick a: yes).", LINE_10 = "- 10. nav-menu: menu look (a, pick: three sections / b: one list).", boardOf = (...lines) => `## Needs you\n${lines.join("\n")}\n`;
const CHANGED = "Your 10A for \u201cMenu look\u201d didn't go to HQ: the question changed or went away while it waited.";
test("an answer that waited and lost its pick says so over the list, with the question it was for", async () => {
  const now = (page) => [page.went, page.failed(), missed(page)];
  const read = await slowly(boardOf(LINE_9, MENU));
  read.press("recommend-all", "send-9", "send-10"); longerIn(); await read.lands();
  assert.deepEqual(now(read), [["9a"], [], [CHANGED]], "Docs read its doc, which has other words for its choices");
  read.press("question-row-10", "choice-10-b"); assert.deepEqual(missed(read), [], "gone once there's a new pick");

  const board = await slowly(); board.press("recommend-all", "send-9", "send-10");
  await board.board(THREE.replace("b: one list", "b: a single list")); await board.lands();
  assert.deepEqual(now(board), [["9a"], [], [CHANGED]], "HQ wrote a choice another way");
  board.press("dismiss-0"); assert.deepEqual(missed(board), []);

  const failed = await slowly(); failed.press("recommend-all", "send-10");
  await failed.board(THREE.replace("b: one list", "b: a single list")); await failed.lands(1);
  assert.deepEqual(now(failed), [["10a"], [], ["Your 10A for \u201cMenu look\u201d didn't go to HQ: down."]], "so does one that failed on its way");
});

test("an answer whose question leaves the board and comes back is never dropped without a word", async () => {
  const waits = await slowly(); waits.press("recommend-all", "send-9", "send-10");
  await waits.board(boardOf(LINE_9)); await waits.board(THREE); await waits.lands();
  assert.deepEqual([waits.went, missed(waits)], [["9a"], [CHANGED]], "it waited");
  const going = await slowly(); going.press("recommend-all", "send-10");
  await going.board(boardOf(LINE_9)); await going.board(THREE); await going.lands(1);
  assert.equal(missed(going).length, 1, "it was on its way");
  const later = await slowly(); later.press("recommend-all", "send-9", "send-10");
  await later.board(boardOf(LINE_9)); await later.lands(); assert.deepEqual(missed(later), [CHANGED], "while it's gone");
  await later.board(THREE); assert.deepEqual(missed(later), [CHANGED], "and once it's back");
});

test("HQ rewording the line of a question its doc has too doesn't lose the answer on its way", async () => {
  const start = async () => { const page = await slowly(boardOf(LINE_9, MENU)); menuIn(); page.press("recommend-all"); page.tick(); return page; }, more = boardOf(LINE_9, MENU.replace("one list", "one list / c: neither"));
  const waits = await start(); waits.press("send-9", "send-10"); await waits.board(more); await waits.lands(); await waits.lands();
  assert.deepEqual(waits.went, ["9a", "10a"], "it still goes at its turn");
  const fails = await start(); fails.press("send-10"); await fails.board(more); await fails.lands(1);
  assert.equal(fails.why("10"), "Couldn't send to HQ: down. Your answer is still here.");
  const twice = await start(); twice.press("send-10"); await twice.board(more); twice.row("send-10"); twice.press("send-10"); await twice.lands(); await settle();
  assert.deepEqual([twice.went, twice.failed(), missed(twice)], [["10a"], [], []], "a second press while it goes sends nothing, and it isn't said to have failed");
});

test("a lost answer is never told of under another question with its number", async () => {
  const page = await slowly(); page.press("recommend-all", "send-9"); await page.lands(1); await page.board(boardOf(LINE_10));
  await page.board(boardOf("- 9. hq: buy the domain (pick a: yes / b: no).", LINE_10));
  assert.deepEqual([page.failed(), missed(page)], [[], ["Your 9A for \u201cSave the rule\u201d didn't go to HQ: down."]]);
});

test("a doc's question its session rewrote while the answer waited says so too, numbered or not", async () => {
  const q = (key, id, title) => ({ ...asking().questions[0], key, id, title });
  for (const [id, name] of [["2", "2A"], [null, "A"]]) {
    const doc = asking({ questions: [q("k1", id && "1", "Where to?"), q("k2", id, "And then?")] }), page = await slowly("## Needs you\n", [doc]);
    page.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k2`);
    host.state.shared["tc.docs.questions"] = [{ ...doc, questions: [doc.questions[0], q("k3", id && "3", "Who pays for it?")] }]; await page.lands();
    assert.equal(page.went.length, 1); assert.equal(missed(page).length, 1); assert.match(missed(page)[0], new RegExp(`^Your ${name} for \u201cAnd then\\?\u201d didn't go to fix-sign-in: `));
  }
});

test("what didn't go shows with the list folded, and Inbox isn't all clear beside it", async () => {
  const page = await slowly(boardOf(LINE_9), []); page.press("recommend-all", "send-9"); await page.lands(1); await page.board(boardOf());
  assert.equal(missed(page).length, 1); assert.equal(page.row("inbox-quiet"), null);
  localStorage.setItem("answer.folded", "true"); assert.equal(missed(page).length, 1); localStorage.removeItem("answer.folded");
  page.press("dismiss-0"); assert.deepEqual(missed(page), []); assert.ok(page.row("inbox-quiet"));
});

const docQ = (key, id, title, more = {}) => ({ ...asking().questions[0], key, id, title, ...more }), docsHas = (...docs) => { host.state.shared["tc.docs.questions"] = docs; };
const hears = (one) => latest.answering.hear([one], latest.inbox.answers().groups);
test("an answer typed in chat is never said not to have gone, whatever its own send did", async () => {
  const doc = asking({ questions: [docQ("k1", "1", "Where to?"), docQ("k2", "2", "And then?")] }), chat = (id) => hears({ id, key: `k${id}`, title: id === "1" ? "Where to?" : "And then?", pick: "a", says: "One list", note: "", doc: PICKS, to: "t5", typed: "t5", at: Date.now() });
  const waits = await slowly("## Needs you\n", [doc]); waits.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k2`);
  chat("2"); docsHas({ ...doc, questions: [doc.questions[0]] }); await waits.lands(); assert.deepEqual([waits.went, missed(waits)], [["1a"], []], "it waited");
  const goes = await slowly("## Needs you\n", [doc]); goes.press("recommend-all", `send-${PICKS}-k1`);
  chat("1"); docsHas({ ...doc, questions: [doc.questions[1]] }); await goes.lands(1); assert.deepEqual(missed(goes), [], "it was on its way");
  const board = await slowly(); board.press("recommend-all", "send-9", "send-10");
  hears(typedAt(Date.now(), { pick: "a", says: "three sections" })); hears(typedAt(Date.now(), { id: "9", key: "board-9", title: "Save the rule", pick: "a", says: "yes" }));
  await board.board(boardOf("- 8. hq: rename it (pick a: yes).")); await board.lands(1); assert.deepEqual(missed(board), [], "on HQ's board, both");
});

test("what didn't go follows its doc to another folder, and ends once it went from there", async () => {
  const doc = asking({ questions: [docQ("k1", "1", "Where to?")] }), to = { ...doc, key: "/moved/picks.md", path: "/moved/picks.md" }, page = await slowly("## Needs you\n", [doc]);
  const move = (...docs) => { const { [doc.key]: kept, ...rest } = host.state.shared["tc.docs.answers"]; host.state.shared["tc.docs.answers"] = { ...rest, [to.key]: kept }; docsHas(...docs); };
  page.press("recommend-all", `send-${PICKS}-k1`); await page.lands(1); move(to);
  assert.deepEqual([missed(page), text(page.row("send-failed-/moved/picks.md-k1"))], [[], "Couldn't send to fix-sign-in: down. Your answer is still here."]);
  page.press("send-/moved/picks.md-k1"); await page.lands(); assert.deepEqual([page.went, missed(page)], [["1a", "1a"], []]);

  const { say } = await import("../../shared/doc-answers.js"), inDocsToo = await slowly("## Needs you\n", [doc]);
  inDocsToo.press("recommend-all", `send-${PICKS}-k1`); await inDocsToo.lands(1); docsHas(); assert.equal(missed(inDocsToo).length, 1);
  say(doc, doc.questions[0], { sent: Date.now() }); assert.deepEqual(missed(inDocsToo), [], "sent from Docs"); move(); assert.deepEqual(missed(inDocsToo), [], "and still once the doc moves");
});

test("each answer that was lost has a line with its own question, and a double click dismisses one", async () => {
  const page = await slowly(); page.press("recommend-all", "send-all"); await page.lands(1);
  await page.board(boardOf("- 9. hq: buy the domain (pick a: yes / b: no).", "- 10. hq: delete the backups (pick a: yes / b: no)."));
  assert.deepEqual(missed(page).map((says) => says.match(/\u201c(.*)\u201d/)[1]), ["Rename it", "Save the rule", "Menu look"]);
  for (const click_count of [1, 2]) page.row("dismiss-0").handlers.on_click({ click_count }, page.cx);
  assert.equal(missed(page).length, 2);
});

test("a pick taken back in Docs isn't said to be lost, with a note in its place or its session closed", async () => {
  const { say, answersTo } = await import("../../shared/doc-answers.js"), back = (doc, note = "") => { const [q] = doc.questions; say(doc, q, { pick: null, note, asked: { ...answersTo(doc).said[q.key].asked } }); };
  const noted = await slowly(boardOf(LINE_9, MENU)); menuIn(); noted.press("recommend-all"); noted.tick(); noted.press("send-10"); await noted.lands(1);
  back(host.state.shared["tc.docs.questions"][0], "neither, ask me tomorrow"); assert.deepEqual(missed(noted), []);
  const doc = asking({ questions: [docQ("k1", "1", "Where to?")] }), closed = await slowly("## Needs you\n", [doc]); closed.press("recommend-all", `send-${PICKS}-k1`); await closed.lands(1);
  docsHas({ ...doc, to: { address: null, name: "fix-sign-in" } }); assert.equal(missed(closed).length, 1); back(doc); assert.deepEqual(missed(closed), []);
});

test("an unnumbered question asked again with other choices drops the old line once it's answered", async () => {
  const doc = asking({ questions: [docQ("k1", null, "Where to?")] }), page = await slowly("## Needs you\n", [doc]); page.press("recommend-all", `send-${PICKS}-k1`); await page.lands(1);
  docsHas({ ...doc, questions: [docQ("k2", null, "Where to?", { options: LONGER })] }); assert.equal(missed(page).length, 1);
  page.press("recommend-all", `send-${PICKS}-k2`); await page.lands(); assert.deepEqual(missed(page), []);
});

test("a pick taken back while it waited isn't said to be lost", async () => {
  const page = await slowly(); page.press("recommend-all", "send-9", "send-10");
  const { inbox } = latest, ask = inbox.answers().groups[0].asks[2]; inbox.answering.keep(ask, { ...inbox.answering.answer(ask), pick: null }); await page.lands(); // As another window would.
  assert.deepEqual([page.went, page.failed()], [["9a"], []]);
});

test("answers to a doc whose session closed on them say so over the list", async () => {
  const needs = [{ key: asking().key, path: PICKS, title: "Picks", ask: "Two picks.", at: Date.now() }], q = (key, id, title) => ({ ...asking().questions[0], key, id, title }), doc = asking({ questions: [q("k1", "1", "Where to?"), q("k2", "2", "And then?")] });
  const page = await slowly("## Needs you\n", [doc]); host.state.terminals = host.state.terminals.filter((k) => k.address !== hq.address);
  page.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k2`);
  host.state.shared["tc.docs.questions"] = [{ ...doc, to: { address: null, name: "fix-sign-in" } }]; host.state.shared["tc.docs.needs"] = needs; await page.lands(1);
  assert.deepEqual([page.went, missed(page)], [["1a"], ["Your 1A for \u201cWhere to?\u201d didn't go to fix-sign-in: down. It's still in the doc.", "Your 2A for \u201cAnd then?\u201d didn't go to fix-sign-in: down. It's still in the doc."]]);
});

test("one that waits its turn never goes to another session than its Send named", async () => {
  const q = (key, id, title) => ({ ...asking().questions[0], key, id, title }), doc = asking({ questions: [q("k1", "1", "Where to?"), q("k2", "2", "And then?")] });
  const page = await slowly("## Needs you\n", [doc]); page.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k2`);
  host.state.shared["tc.docs.questions"] = [{ ...doc, to: { address: hq.address, name: "hq" } }]; await page.lands();
  assert.deepEqual([page.went, text(page.row(`send-failed-${PICKS}-k2`))], [["1a"], "Couldn't send to fix-sign-in: HQ asks this now. Your answer is still here."]);
  page.press(`send-${PICKS}-k2`); await page.lands(); assert.deepEqual(page.went, ["1a", "2a"], "and goes there on a new press");

  const again = await slowly(); again.press("recommend-all", "send-9", "send-10");
  host.state.terminals = host.state.terminals.map((k) => (k.address === hq.address ? { ...k, address: "t99" } : k)); await again.lands();
  assert.deepEqual([again.went, again.why("10")], [["9a"], "Couldn't send to HQ: it started again while this one waited. Your answer is still here."]);
});

test("a doc's question that waits its turn still goes once its session words it another way", async () => {
  const opts = [{ letter: "a", label: "Three sections", why: "", recommended: true }, { letter: "b", label: "One list", why: "" }], doc = (key, title) => asking({ questions: [{ key: "k1", id: "1", title: "Where to?", options: opts }, { key, id: "10", title, options: opts }] });
  const page = await slowly("## Needs you\n", [doc("k10", "Menu look")]), { say, answersTo } = await import("../../shared/doc-answers.js"), after = doc("k11", "The menu look");
  page.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k10`);
  host.state.shared["tc.docs.questions"] = [after]; say(after, { key: "k11" }, answersTo(after).said.k10); // As Docs does.
  await page.lands(); await page.lands(); assert.deepEqual(page.went, ["1a", "10a"]);
});

test("a failed send's words go once it's pressed again, though it waits its turn", async () => {
  const { press, lands, failed } = await slowly();
  press("recommend-all", "send-9"); await lands(1); assert.deepEqual(failed(), ["9"]);
  press("send-10", "send-9"); assert.deepEqual(failed(), []);
});

test("why an answer didn't go is gone once it went another way", async () => {
  const { row, cx } = await open({ hc: async () => ({ code: 1, stdout: "", stderr: "down" }) }), { say } = await import("../../shared/doc-answers.js"); menuIn();
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle(); await settle(); assert.ok(row("send-failed-10"));
  const [doc] = host.state.shared["tc.docs.questions"]; say(doc, doc.questions[0], { pick: "b", note: "", sent: Date.now(), asked: { id: "10" } });
  reopen("10", cx); assert.equal(row("send-failed-10"), null);
  latest.answering.settle(latest.inbox.answers().groups); // As each draw does.
  say(doc, doc.questions[0], { pick: "a", note: "", sent: null, asked: { id: "10" } }); assert.equal(row("send-failed-10"), null, "nor is it back once that's changed");
});

const OTHER = () => asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" } }), OTHERS = "/other.md-k1";
test("each send that fails says so under its own question, until that one is answered or sent again", async () => {
  const { row, cx } = await open({ shared: { "tc.docs.needs": [], "tc.docs.questions": [OTHER()] }, hc: async () => ({ code: 1, stdout: "", stderr: "down" }) }), failed = () => ["9", OTHERS].map((id) => Boolean(row(`send-failed-${id}`)));
  click(row("recommend-all"), cx); click(row("send-all"), cx); await settle(); await settle();
  assert.deepEqual(failed(), [true, true]);
  for (const id of ["question-row-9", "choice-9-a"]) click(row(id), cx);
  assert.deepEqual(failed(), [false, true]);
});

test("another session's failed send doesn't hold back the one waiting for HQ", async () => {
  const waits = [], went = [], { row, cx } = await open({ shared: { "tc.docs.needs": [], "tc.docs.questions": [OTHER()] }, hc: (args) => { went.push(args[1]); return new Promise((resolve) => waits.push((code) => resolve({ code, stdout: "", stderr: "" }))); } });
  click(row("recommend-all"), cx);
  for (const id of ["send-10", "send-9", `send-${OTHERS}`]) click(row(id), cx);
  assert.equal(went.length, 2);
  waits[1](1); await settle(); waits[0](0); await settle(); await settle();
  assert.deepEqual(went.map((to) => to === "t7"), [false, true, false], "HQ's second goes after its first");
});

test("what Send all says it sends leaves out one that's on its way", async () => {
  const { row, cx } = await open({ shared: { "tc.docs.needs": [], "tc.docs.questions": [OTHER()] }, hc: () => new Promise(() => {}) });
  click(row("recommend-all"), cx); click(row("send-10"), cx);
  assert.equal(text(row("send-all")), "Send 2"); assert.doesNotMatch(row("send-all").tip, /10/);
});

test("two questions under one number each go by their own Send", async () => {
  const { row, rows, cx, sections: { inbox } } = await answerHQ({ files: { [BOARD]: "## Needs you\n- 10. hq: save the rule (pick a: yes / b: no).\n- 10. nav-menu: menu look (a, pick: three sections / b: one list).\n" } });
  click(row("recommend-all"), cx);
  click(findAll({ children: rows() }, (el) => el.elementId === "send-10")[0], cx); await settle();
  assert.deepEqual(inbox.answers().groups[0].asks.map((ask) => Boolean(inbox.answering.answer(ask).sent)), [true, false]);
});

test("a note with no pick has its Send beside it", async () => {
  const doc = asking(), { row, cx, sent } = await answerHQ({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { note: "neither, ask again" } } } } } }), id = `${PICKS}-k1`;
  click(row(`question-row-${id}`), cx);
  assert.ok(find(row(`own-${id}`), DOC_ID)); latest.inbox.write(cx);
  click(row(DOC_ID), cx); await settle();
  assert.match(sent[0][2], /neither, ask again/);
});

test("a double click on a choice picks it and sends nothing", async () => {
  const { row, cx, sent } = await answerHQ();
  click(row("question-row-10"), cx); click(row("choice-10-b"), cx);
  row("send-10").handlers.on_click({ click_count: 2 }, cx); await settle();
  assert.deepEqual(sent, []);
  click(row("send-10"), cx); await settle();
  assert.equal(sent.length, 1);
});

// One part of the sidebar, drawn at a width, in a window like `on`. Its layout has the place Herdr gives macOS's own buttons.
const MAC = { platform: "macos", titlebar: "none", fullscreen: false, visible: true };
async function partAt(part, width, on, zoom = 1, more = {}) {
  host.reset({ ...more, props: { part }, window: on, settings: { font_size: 14, zoom }, layout: { id: "root", traffic_lights: [15, 20.5], children: [{ id: "sidebar", size: { px: width } }] } });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide(), cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every() {}, after() {} }, notify() {}, spawn() {} };
  side.init(null, cx);
  return side.render(cx);
}

test("on macOS search and the fold button share the top row, clear of the window's own buttons", async () => {
  const top = await partAt("top", 268, MAC);
  assert.ok(find(top, "sheet-search") && find(top, "sheet-sidebar-toggle"));
  assert.ok(style(top, "pl") >= 16 + 52, "past the last of the three");
  assert.equal(find(await partAt("spaces", 268, MAC), "sheet-search"), null, "and nowhere else");
  // Zoomed in, our px are bigger and the buttons aren't.
  assert.ok(style(await partAt("top", 268, MAC, 2), "pl") * 2 >= 16 + 52);
  assert.ok(style(await partAt("top", 268, MAC, 2), "pl") < style(top, "pl"));
});

test("where macOS's own buttons aren't over the sidebar, its top row is the one Windows has", async () => {
  const windows = style(await partAt("top", 268, { platform: "windows", titlebar: "none", fullscreen: false }), "pl");
  for (const on of [{ ...MAC, fullscreen: true }, { ...MAC, titlebar: "system" }]) {
    assert.equal(style(await partAt("top", 268, on), "pl"), windows);
    assert.ok(find(await partAt("top", 84, on), "sheet-sidebar-toggle"), "folded, the button is at the top");
    assert.equal(find(await partAt("agents", 84, on), "sheet-agents-expand"), null, "so not at the foot too");
  }
  assert.equal(find(await partAt("top", 84, MAC), "sheet-sidebar-toggle"), null, "folded under them, there's no room");
  assert.ok(find(await partAt("agents", 84, MAC), "sheet-agents-expand"));
});

const WINDOWS = { platform: "windows", titlebar: "none", fullscreen: false, visible: true };
const PAGE_BUTTONS = ["home", "agents", "docs", "activity"].map((page) => `page-${page}`);
test("the four pages have their names, how many docs are unread, and search as an icon at the end", async () => {
  const at = (unread, width = 430) => partAt("top", width, WINDOWS, 1, { shared: { "tc.docs.unread": unread } }), says = (top) => PAGE_BUTTONS.map((id) => text(find(top, id)));
  const top = await at(12), tips = PAGE_BUTTONS.map((id) => [find(top, id).tip].find((tip) => typeof tip === "string") ?? null);
  assert.deepEqual(says(top), ["Home", "Agents", "Docs12", "Activity"]);
  assert.deepEqual(tips, [null, null, "12 unread docs", null], "a name isn't said twice");
  assert.deepEqual([style(find(top, "page-docs-dot"), "opacity"), text(find(top, "sheet-search"))], [0, ""]);
  assert.deepEqual(says(await at(0)), ["Home", "Agents", "Docs", "Activity"]);
  // All four or none, and never by how many are unread.
  let least = 430; while (says(await at(0, least - 1))[0]) least--;
  assert.ok(least <= 392, `from ${least}, and mine is 392 wide`);
  for (const unread of [0, 5, 99, 120]) assert.deepEqual([says(await at(unread, least))[1], says(await at(unread, least - 1)).join("")], ["Agents", ""], `${unread} unread`);
  const cx = { stop_propagation() {}, notify() {} };
  host.ran = []; click(find(top, "page-agents"), cx);
  assert.equal(host.state.shared["tc.docs.open"].page, "agents");
  // On a Mac they're after the window's own buttons, and a press on one doesn't start dragging the window.
  const mac = await partAt("top", 480, MAC);
  assert.deepEqual(says(mac), ["Home", "Agents", "Docs", "Activity"]);
  assert.ok(style(mac, "pl") >= 16 + 52, "past the last of the three");
  for (const id of [...PAGE_BUTTONS, "sheet-search"]) { let held = 0; find(mac, id).handlers.on_mouse_down("left", { stop_propagation() { held++; } }); assert.equal(held, 1, id); }
});

test("with no room for their names the four pages are icons, with their names in tooltips and a dot while a doc is unread", async () => {
  const shown = { panes: [{ pane: "p2", mod: "tc-docs", tab: "t2" }], focused: { tab: "t2", pane: "p2" } }, at = (unread) => partAt("top", 380, WINDOWS, 1, { ...shown, shared: { "tc.docs.shows": { t2: "home" }, "tc.docs.unread": unread } });
  const top = await at(3), cx = { stop_propagation() {}, notify() {} };
  assert.deepEqual(PAGE_BUTTONS.map((id) => find(top, id).tip ?? find(top, id).accessibilityLabel), ["Home", "Agents", "Docs, 3 unread docs", "Activity"]);
  assert.deepEqual([...PAGE_BUTTONS, "page-here"].map((id) => style(find(top, id), "bg") !== undefined), [false, false, false, false, true], "only the page you're on is filled");
  assert.deepEqual([style(find(top, "page-docs-dot"), "opacity"), find(await at(0), "page-docs-dot")], [1, null]);
  host.ran = []; click(find(top, "page-agents"), cx);
  assert.equal(host.state.shared["tc.docs.open"].page, "agents");
  host.ran = []; click(find(top, "sheet-search"), cx);
  assert.equal(host.ran.at(-1)?.[0], SEARCH.name);
  assert.equal(find(await partAt("top", 48, WINDOWS), "page-home"), null, "folded, they're a column under it");
});

// Every width a drag of the sidebar's edge passes, one px at a time.
const drawnRow = (top, width) => {
  const start = style(top, "pl"), end = width - style(top, "pr") - style(find(top, "sheet-search"), "w") - style(find(top, "sheet-sidebar-toggle"), "w"), pages = PAGE_BUTTONS.map((id) => find(top, id));
  const left = pages.map((el) => start + style(el, "left")), wide = pages.map((el) => style(el, "w"));
  return { start, end, left, wide, right: left.map((x, i) => x + wide[i]), icon: PAGE_BUTTONS.map((id, i) => left[i] + style(find(top, `${id}-face`), "left")), names: pages.filter((el) => text(el)).length };
};
test("dragged to any width, the four pages fill the row up to search, and nothing on it jumps, beside macOS's own buttons too", async () => {
  for (const [name, on, from] of [["Windows", WINDOWS, 160], ["macOS", MAC, 230]]) {
    let before = null, turns = 0;
    for (let width = 480; width >= from; width--) {
      const top = await partAt("top", width, on), row = drawnRow(top, width), says = `${name} at ${width}`;
      assert.equal(text(find(top, "sheet-search")), "", says);
      assert.ok(row.names === 0 || row.names === 4, says);
      assert.deepEqual([row.left[0], ...row.left.slice(1).map((x, i) => x - row.right[i]), row.end - row.right[3]], [row.start, 2, 2, 2, 4], `${says}, with no hole`);
      assert.ok(Math.min(...row.wide) >= 22, says);
      if (!row.names) assert.ok(Math.max(...row.wide) - Math.min(...row.wide) <= 1, `${says}, all as wide`);
      // Where the names go the icons slide to the middle of their buttons. Everywhere else they move no more than the drag does, give or take what rounding adds.
      if (before && row.names === before.names) for (const [i, x] of row.icon.entries()) assert.ok(Math.abs(x - before.icon[i]) <= 3, `${says}, ${PAGE_BUTTONS[i]} from ${before.icon[i]} to ${x}`);
      if (before && before.names !== row.names) turns++;
      before = row;
    }
    assert.equal(turns, 1, `${name}: the names go once and stay gone`);
  }
});

test("named, all four have the same room left and right of what they hold, whatever the width and the number of unread docs", async () => {
  const { DRAWN, DIGIT_EM, AFTER } = await loadMod("../shared/page-buttons.js");
  for (const [on, widths] of [[WINDOWS, [386, 387, 389, 392, 401, 430, 480]], [MAC, [470, 480]]]) for (const width of widths) for (const unread of [0, 2, 12, 99, 120]) {
    const row = drawnRow(await partAt("top", width, on, 1, { shared: { "tc.docs.unread": unread } }), width), says = `${unread} at ${width}`;
    assert.equal(row.names, 4, says);
    const sides = Object.values(DRAWN).flatMap(({ blank, em }, i) => {
      const left = row.icon[i] + (blank / 24) * 14, right = row.icon[i] + 14 + 5 + em * 13 - AFTER + (i === 2 && unread ? 5 + String(unread).length * DIGIT_EM * 13 : 0);
      return [left - row.left[i], row.right[i] - right];
    });
    // Whole pixels, and an icon starts on one, so no two can be closer than that.
    assert.ok(Math.max(...sides) - Math.min(...sides) <= 1.6, `${says}: ${sides.map((px) => px.toFixed(1))}`);
    assert.ok(Math.min(...sides) >= (unread > 99 ? 5 : 6.2), `${says}: ${sides.map((px) => px.toFixed(1))}`);
  }
});

test("beside macOS's own buttons a very narrow sidebar has the pages on a line of their own, and search where it was", async () => {
  const at = async (width, zoom) => { const top = await partAt("top", width, MAC, zoom); return [Boolean(find(top, "page-home")), Boolean(find(top, "sheet-search")), Boolean(find(top, "sheet-sidebar-toggle"))]; };
  assert.deepEqual([await at(268), await at(223), await at(160)], [[true, true, true], [false, true, true], [false, true, true]], "268 is the width it starts at");
  assert.deepEqual(await at(205, 0.5), [false, false, true], "with no room for both, search is left out rather than put under them");
});

test("the names fade as they go, and only then are they gone", async () => {
  const at = (px) => ({ id: "root", children: [{ id: "sidebar", size: { px } }] });
  host.reset({ props: { part: "top" }, window: WINDOWS, settings: { font_size: 14, zoom: 1 }, layout: at(430) });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide(), cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every() {}, after() {} }, notify() {}, spawn() {} };
  side.init(null, cx);
  const name = () => { const el = find(side.render(cx), "page-home-name"); return el && style(el, "opacity"); };
  assert.equal(name(), 1);
  host.state.layout = at(380);
  assert.equal(name(), 0, "still there, on its way out");
  side.motion.asides.get("page-names").until = 0;
  assert.equal(name(), null);
});

test("where the names come or go the icons slide, everywhere else they follow the drag at once, and with less motion nothing slides or lingers", async () => {
  const at = (px) => ({ id: "root", children: [{ id: "sidebar", size: { px } }] }), { setStill } = await import("../../shared/motion.js");
  host.reset({ props: { part: "top" }, window: WINDOWS, settings: { font_size: 14, zoom: 1 }, layout: at(430) });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide(), cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every() {}, after() {} }, notify() {}, spawn() {} };
  side.init(null, cx);
  // How long an icon takes to its place at a width, or null where it's put there.
  const slides = (px) => { host.state.layout = at(px); return find(side.render(cx), "page-agents-face").calls.find(([name, [side] = []]) => name === "transition" && side === "left")?.[1][1].duration ?? null; };
  const rests = () => { side.motion.asides.get("page-names").since = 0; };
  assert.deepEqual([slides(430), slides(390)], [1, 1]);
  assert.deepEqual([slides(380), slides(378)], [200, 200], "as they go, and while the drag goes on");
  rests(); assert.equal(slides(376), 1);
  assert.equal(slides(390), 200, "as they come back");
  // A number that comes, gets a digit or goes takes room from all four, and one as wide as the last takes none.
  const counts = (many) => { rests(); host.state.shared["tc.docs.unread"] = many; return slides(390); };
  assert.deepEqual([2, 3, 12, 0].map(counts), [200, 1, 200, 200]);
  rests(); setStill(true);
  try {
    assert.equal(slides(380), null);
    assert.equal(find(side.render(cx), "page-agents-name"), null, "gone at once, or it would lie over the next button");
  } finally { setStill(false); }
});

test("the fill is the size of the page you're on, slides to the next one, fades out with no page open, and with less motion is just there", async () => {
  const { NEXT, setStill } = await import("../../shared/motion.js"), on = (page) => ({ panes: page ? [{ pane: "p2", mod: "tc-docs", tab: "t2" }] : [], focused: { tab: "t2", pane: "p2" }, shared: { "tc.docs.shows": { t2: page } } });
  host.reset({ ...on("home"), props: { part: "top" }, window: WINDOWS, settings: { font_size: 14, zoom: 1 }, layout: { id: "root", children: [{ id: "sidebar", size: { px: 392 } }] } });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide(), soon = [], cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every() {}, after: (ms, fn) => { if (ms <= NEXT) soon.push(fn); } }, notify() {}, spawn() {} };
  side.init(null, cx);
  // Where the fill is a moment after the press, if it's on the page named, how long it takes to get there, and how much of it shows.
  const fill = (page, named = page) => {
    Object.assign(host.state, on(page)); side.render(cx); soon.splice(0).forEach((fn) => fn(cx));
    const drawn = side.render(cx), el = find(drawn, "page-here"), at = find(drawn, `page-${named}`);
    return el && [style(el, "left") === style(at, "left") && style(el, "w") === style(at, "w"), el.calls.find(([name, [side] = []]) => name === "transition" && side === "left")?.[1][1].duration ?? null, style(el, "opacity") ?? 1];
  };
  const rests = () => { side.motion.asides.get("page-here").since = 0; };
  assert.deepEqual([fill("home"), fill("docs"), fill("activity")], [[true, 1, 1], [true, 200, 1], [true, 200, 1]]);
  rests(); assert.deepEqual(fill("activity"), [true, 1, 1]);
  // The draw a press brings is a long one, and the slide would lose its first frames in it.
  Object.assign(host.state, on("home")); const pressed = side.render(cx);
  assert.equal(style(find(pressed, "page-here"), "left"), style(find(pressed, "page-activity"), "left"));
  soon.length = 0; rests(); fill("activity"); rests();
  assert.equal(fill(null, "activity")[2], 0, "on its way out, where it was");
  assert.equal(fill(null, "activity")[0], true);
  side.motion.asides.get("page-here").until = 0;
  assert.equal(fill(null, "activity"), null);
  setStill(true);
  try { assert.deepEqual([fill("home"), fill("docs"), fill(null, "docs")], [[true, null, 1], [true, null, 1], null]); } finally { setStill(false); }
});

test("Tab stops at each of the four pages, where its button is, and Enter or Space opens it", async () => {
  const top = await partAt("top", 392, WINDOWS), cx = { stop_propagation() {}, notify() {} }, stops = PAGE_BUTTONS.map((id) => find(top, `${id}-stop`));
  assert.deepEqual(stops.map((el) => [style(el, "tab_index"), style(el, "left"), style(el, "w")]), PAGE_BUTTONS.map((id) => [0, style(find(top, id), "left"), style(find(top, id), "w")]));
  const pressed = (key, more = {}) => { host.state.shared["tc.docs.open"] = null; stops[1].handlers.on_key_down({ key, ...more }, cx); return host.state.shared["tc.docs.open"]?.page ?? null; };
  // No press of the mouse on a button gets to the stop under it, which would take the keyboard from a terminal.
  for (const button of ["left", "right", "middle"]) { let held = 0; find(top, "page-docs").handlers.on_mouse_down(button, { stop_propagation() { held++; } }); assert.equal(held, 1, button); }
  const docs = find(await partAt("top", 392, WINDOWS, 1, { shared: { "tc.docs.unread": 3 } }), "page-docs-stop");
  assert.equal(style(docs, "accessibility_label"), "Docs, 3 unread docs");
  assert.deepEqual([pressed("enter"), pressed("space"), pressed("a"), pressed("enter", { is_held: true })], ["agents", "agents", null, null]);
});

test("the number of unread docs fades in where it's new, and is there at once in a sidebar that opens", async () => {
  const at = (px) => ({ id: "root", children: [{ id: "sidebar", size: { px } }] }), timers = [];
  host.reset({ props: { part: "top" }, window: WINDOWS, settings: { font_size: 14, zoom: 1 }, layout: at(392), shared: { "tc.docs.unread": 3 } });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide(), cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every() {}, after(_ms, run) { timers.push(run); } }, notify() {}, spawn() {} };
  side.init(null, cx);
  const shows = (px, unread) => { host.state.layout = at(px); host.state.shared["tc.docs.unread"] = unread; const el = find(side.render(cx), "page-docs-count"); for (const run of timers.splice(0)) run(cx); return el && style(el, "opacity"); };
  assert.equal(shows(392, 3), 1);
  assert.deepEqual([shows(48, 3), shows(392, 3)], [null, 1], "folded and open again");
  const on = (page) => Object.assign(host.state, { panes: [{ pane: "p2", mod: "tc-docs", tab: "t2" }], focused: { tab: "t2", pane: "p2" } }).shared["tc.docs.shows"] = { t2: page };
  on("home"); shows(392, 3); shows(48, 3); on("docs");
  assert.equal(shows(392, 3), 1, "on another page too");
  assert.deepEqual([shows(392, 0), shows(392, 2), shows(392, 2)], [null, 0, 1], "one that's new");
});

test("folded under macOS's own buttons, the fold button forgets the pointer that was on it", async () => {
  const at = (px) => ({ id: "root", traffic_lights: [15, 20.5], children: [{ id: "sidebar", size: { px } }] });
  host.reset({ props: { part: "top" }, window: MAC, settings: { font_size: 14, zoom: 1 }, layout: at(268) });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide(), cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every() {}, after() {} }, notify() {}, spawn() {} };
  side.init(null, cx);
  const lit = () => { const layer = find(side.render(cx), "sheet-sidebar-toggle-lit"); return layer && [layer, style(layer, "opacity")]; };
  lit()[0].handlers.on_hover(true, cx);
  assert.equal(lit()[1], 1);
  host.state.layout = at(84);
  assert.equal(lit(), null, "gone from under the pointer, which Herdr never reports as leaving");
  host.state.layout = at(268);
  assert.equal(lit()[1], 0, "so opened again, it isn't lit");
});

test("a sidebar folded at an older width on macOS gets the one its window buttons are centered in", async () => {
  const { fitRail } = await loadMod("tc-side/sidebar.js");
  for (const [px, asks] of [[76, [84]], [84, []], [268, []]]) {
    host.reset({ window: MAC, layout: { id: "root", children: [{ id: "sidebar", size: { px } }] } });
    fitRail();
    assert.deepEqual(host.ran.filter(([name]) => name === "layout.resize").map(([, args]) => args.px), asks, `at ${px}`);
  }
});

test("Home's button, the first on the top row, starts where a lit row under it does", async () => {
  for (const width of [430, 362, 200, 160]) {
    const top = await partAt("top", width, WINDOWS), home = find(top, "page-home");
    assert.equal(style(top, "pl") + style(home, "left"), 9, `at ${width}`);
  }
});

test("the tint behind Inbox is red while something waits, green when all is clear, and gone until that's known", async () => {
  const hues = (el) => findAll(el, (n) => n.kind === "paint_path").map((n) => n.arg.stops[0].color.slice(0, -2));
  const none = { terminals: [], agents: [], shared: {}, files: {} };
  const waiting = await open();
  assert.deepEqual(hues(waiting.row("rule-answer")), [theme().needs]);
  const clear = await open(none);
  assert.deepEqual(hues(clear.row("rule-answer")), [theme().finished]);
  const starting = await open({ ...none, machines: [{ name: null, layout: "loading" }] });
  assert.deepEqual(hues(starting.row("rule-answer")), []);
  assert.deepEqual(hues((await open({ ...UNDER })).row("rule-activity")), [], "no other section has one");
});

test("with nothing to answer, one line says so, in green only when nothing anywhere needs you", async () => {
  const none = { terminals: [], agents: [], shared: {}, files: {}, localStorage: { pipeline: JSON.stringify({ folders: {}, repos: {} }) } }, check = (el) => findAll(el, (n) => n.kind === "svg").map((n) => [n.arg, style(n, "text_color")]);
  const { ids, row, cx } = await open(none);
  assert.equal(cx.redraws, 2, "drawn again once that's known, and once the log is read");
  assert.deepEqual(ids(), EMPTY);
  assert.equal(text(row("section-answer")), "InboxNothing needs you");
  assert.deepEqual(check(row("section-answer")), [["mods/tc-side/check-bold.svg", theme().finished]]);
  assert.equal(row("section-answer").handlers.on_click, undefined, "there is nothing to fold");

  const { row: starting } = await open({ ...none, machines: [{ name: null, layout: "loading" }] });
  assert.deepEqual([text(starting("section-answer")), check(starting("section-answer"))], ["Inbox", []]);
});

test("with nothing to answer and an agent stopped on you, Inbox says which, beside a red dot, and a click goes to it", async () => {
  const agent = (address, name) => ({ address, name, status: "blocked", program: claude, state: "live", pane: `p-${address}` });
  const at = (...agents) => open({ terminals: agents, agents, shared: {}, files: {} });
  const hue = (page) => findAll(page.row("rule-answer"), (n) => n.kind === "paint_path").map((n) => n.arg.stops[0].color.slice(0, -2));
  const dots = (el) => findAll(el, (n) => style(n, "bg") === theme().needs && style(n, "size") === 8).length;
  const one = await at(agent("t9", "nav-menu"));
  assert.equal(text(one.row("section-answer")), "Inboxnav-menu needs you");
  assert.deepEqual([hue(one), dots(one.row("section-answer"))], [[theme().needs], 1]);
  click(one.row("section-answer"), one.cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p-t9" }]);

  const asks = await at({ ...agent("t9", "nav-menu"), report: { msg: "Push it to main?" } });
  assert.equal(text(asks.row("section-answer")), "Inboxnav-menu: Push it to main?", "and what it wants, once it has said");

  // More than one have a row each, as everything else in Inbox does.
  const two = await at({ ...agent("t8", "csv"), report: { msg: "Which name?" } }, agent("t9", "nav-menu"));
  assert.equal(text(two.row("section-answer")), "Inbox2");
  assert.deepEqual([text(two.row("stopped-t8")), text(two.row("stopped-t9"))], ["csvWhich name?", "nav-menuNeeds you"]);
  assert.ok(findAll(two.row("stopped-t8"), (el) => text(el) === "Which name?" && style(el, "text_color") === theme().muted).length, "in ordinary words");
  assert.deepEqual(["section-answer", "stopped-t8", "stopped-t9"].map((id) => dots(two.row(id))), [1, 0, 0], "one dot says it for all of them");
  click(two.row("stopped-t8"), two.cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p-t8" }]);

  // Not known to be clear otherwise, and still true.
  const unread = await open({ terminals: [hq, agent("t9", "nav-menu")], agents: [agent("t9", "nav-menu")], shared: {}, files: {} });
  assert.equal(text(unread.row("section-answer")), "Inboxnav-menu needs you");
});

test("an agent stopped on you is in Inbox beside the questions, counted, and first", async () => {
  const stopped = { address: "t9", name: "csv", status: "blocked", program: claude, state: "live", report: { msg: "Which name?" } };
  const state = { terminals: [hq, stopped], agents: [{ address: "t1", pane: "p1" }, stopped] }, { ids, row, sections } = await open(state);
  assert.deepEqual(ids().slice(0, 4), ["rule-answer", "section-answer", "row-stopped-t9", "question-9"]);
  assert.match(text(row("section-answer")), /^Inbox4/);
  const count = find(sections.inbox.rail(theme()), "answer-count");
  assert.deepEqual([text(count), count.tip], ["4", "Inbox: csv needs you, Save the rule, Menu look, and 1 more"]);
});

test("on a narrow sidebar what Inbox says gets shorter before it would be cut, with all of it on hover", async () => {
  const none = { terminals: [], agents: [], shared: {}, files: {} }, long = { address: "t9", name: "question-lines-two", status: "blocked", program: claude, state: "live" };
  const at = async (state, width) => { const el = find({ children: (await open(state)).sections.rows(theme(), width) }, "inbox-quiet"); return [text(el), el.tip]; };
  assert.deepEqual([await at(none, 362), await at(none, 234), await at(none, 160)], [["Nothing needs you", undefined], ["Nothing needs you", undefined], ["All clear", "Nothing needs you"]]);
  assert.deepEqual(await at({ ...none, terminals: [long], agents: [long] }, 160), ["1 needs you", "question-lines-two needs you"]);
  const asks = { ...long, name: "csv", report: { msg: "Push the script to main, or wait for the review to end?" } }, full = "csv: Push the script to main, or wait for the review to end?";
  assert.deepEqual(await at({ ...none, terminals: [asks], agents: [asks] }, 234), ["csv needs you", full]);
});

test("folded by hand, Inbox still says so once nothing is left", async () => {
  const { row } = await open({ terminals: [], agents: [], shared: {}, files: {}, localStorage: { "answer.folded": "true" } });
  assert.equal(text(row("section-answer")), "InboxNothing needs you");
  assert.equal(findAll(row("section-answer"), (n) => n.kind === "svg").length, 1, "the check, and no chevron");
});

test("a click on a section's heading folds it to its count, and the choice is kept", async () => {
  const { ids, row, cx } = await open();

  click(row("section-answer"), cx);

  assert.deepEqual(ids(), ["rule-answer", "section-answer"]);
  assert.equal(text(row("section-answer")), "Inbox3");
  assert.equal((await panel(cx, false)).rows(theme(), 362).length, 2);
});

test("a long question takes two lines and no more, with the whole of it on hover", async () => {
  const long = "make the private test window open on a space of its own so that nothing in it can show or resize a terminal somebody is using right now in another window";
  const { row, cx, rest } = await open({ files: { [BOARD]: `## Needs you\n- 3. hq: ${long} (pick a: yes)\n` }, shared: {} });

  const question = row("question-row-3"), says = row("says-3");
  const lines = (el) => findAll(el, (n) => n.calls?.some(([m, [v]]) => m === "h" && v === 18) && n.calls.some(([m]) => m === "truncate")).length;
  assert.equal(lines(question) - lines(says), 2);
  assert.ok(text(rest("question-3")).toLowerCase().startsWith(`3${long}`));
  click(question, cx);
  const opened = row("question-row-3");
  assert.deepEqual([opened.tip, lines(opened) - lines(row("says-3"))], [undefined, 1], "open, all of it is there, so there's nothing left to say");
  assert.ok(text(opened).toLowerCase().replaceAll(" ", "").includes(long.replaceAll(" ", "")));
});

test("a question's arrow and doc button take room from the first line of its title only", async () => {
  const title = "What should the export do with an invoice it can't read when the customer has closed it or asked us for a copy of everything";
  const doc = asking({ questions: asking().questions.map((one) => ({ ...one, title })) });
  const { sections } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } });
  const row = find({ children: sections.rows(theme(), 362) }, `question-row-${PICKS}-k1`), beside = findAll(row, (n) => text(n).startsWith("What should") && find(n, `question-open-${PICKS}-k1`)).at(-1);
  assert.equal(text(beside), "What should the export do with an invoice");
  assert.match(text(row), /it can't read when the customer/);
});

test("what only some rows have goes before what each has, so a row without a doc has no blank at its end", async () => {
  // What follows the words on a row's first line: each one's icon, or its words, or "blank".
  const parts = (el) => (kids(el).length > 1 ? kids(el).flatMap(parts) : icons(el).length ? icons(el) : [text(el) || "blank"]);
  const after = (el, words) => kids(findAll(el, (n) => kids(n).length > 1 && text(kids(n)[0]) === words).at(-1)).slice(1).flatMap(parts);
  const { row } = await open();
  assert.deepEqual([after(row("question-row-10"), "Menu look"), after(row("question-row-9"), "Save the rule")], [["file-text.svg", "chevron-right.svg"], ["chevron-right.svg"]]);

  const { inbox } = latest, now = new Date(2026, 11, 22, 15, 40).getTime(), ends = (doc) => after(inbox.decision(theme(), { row: "x", id: "7", title: "Which day?", doc, by: "nav", at: now, pick: "a", says: "Monday" }, now, 308, false), "Which day?");
  assert.deepEqual([ends(PICKS), ends(null)], [["file-text.svg", "3:40pm"], ["3:40pm"]]);
});

test("a title that starts with a long path has words on both of its lines", async () => {
  const title = "herdr-app/mods/tc-docs/comments-and-answers.test.mjs keeps failing on Windows", doc = asking({ questions: asking().questions.map((one) => ({ ...one, title })) });
  const { sections } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } });
  for (const width of [234, 260, 300, 362]) {
    const row = find({ children: sections.rows(theme(), width) }, `question-row-${PICKS}-k1`);
    assert.ok(text(findAll(row, (n) => find(n, `question-open-${PICKS}-k1`)).at(-2)).startsWith("herdr-app"), `${width}`);
  }
});

// A whole part of the sidebar, as the layout draws it, at a width.
// Which way each arrow in `el` points.
const arrowsOf = (el) => icons(el).filter((icon) => icon.startsWith("chevron"));

// `room` is how much height the column of the three lists has.
async function sidebar(width, { room = 900, ...state } = {}, part = "agents") {
  const { cx, tick } = await open({ props: { part }, sidebarWidth: width, ...state });
  host.state.sidebarWidth = width;
  const { default: SheetSide } = await loadMod("tc-side/main.js");
  const side = new SheetSide();
  side.init(null, cx);
  if (side.split) Object.assign(side.split, { total: room, alone: false }); // As in the column.
  await (side.inbox ?? side.sections.log).load(cx);
  return { side, cx, tick, draw: () => side.render(cx) };
}

test("folded, the sidebar keeps the count of what waits on you, and names the first few on hover", async () => {
  const { draw } = await sidebar(44, {}, "inbox");

  const count = find(draw(), "answer-count");
  assert.equal(text(count), "3");
  assert.equal(count.tip, "Inbox: Save the rule, Menu look, Audit");
  assert.equal(find(draw(), "answer-clear"), null);
});

test("folded with nothing to answer, a green check stands where the count was, unless an agent waits on you", async () => {
  const { draw } = await sidebar(44, { terminals: [], agents: [], shared: {}, files: {} }, "inbox");
  assert.equal(find(draw(), "answer-count"), null);
  assert.equal(find(draw(), "answer-clear").tip, "Inbox: nothing needs you");
  const stopped = { address: "t9", name: "nav-menu", status: "blocked", program: claude, seq: 1 };
  const page = await sidebar(44, { terminals: [{ ...stopped, state: "live" }], agents: [stopped], shared: {}, files: {} }, "inbox");
  assert.equal(find(page.draw(), "answer-clear"), null);
});

test("the folded count opens what waits on you beside it, at the first question left, to answer there", async () => {
  const sent = [], { cx, draw } = await sidebar(48, { hc: async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; }, localStorage: { "answer.folded": "true" } }, "inbox"), at = (id) => find(draw(), id);
  assert.equal(at("question-9"), null);
  at("answer-card").handlers.on_open_change(true, cx);
  assert.ok(at("choice-9-a"), "the first is open");
  assert.equal(at("choice-10-a"), null);
  click(at("choice-9-a"), cx); click(at("send-9"), cx); await settle();
  assert.equal(sent.length, 1);
  assert.equal(text(at("answer-count")), "2");

  // What goes to a doc leaves nothing over it.
  click(at(`needs-${needs[1].path}`), cx);
  assert.equal(host.ran.at(-1)[0], `tc-docs.read=${needs[1].path}`);
  assert.equal(at("answer-card-inside"), null);
  assert.equal(at("answer-count").tip, "Inbox: Menu look, Audit");
});

test("one agent stopped on you and nothing else has a row in the card, which closes on the way to it", async () => {
  const stopped = { address: "t9", name: "csv", status: "blocked", program: claude, seq: 1, pane: "p9" };
  const { cx, draw } = await sidebar(48, { terminals: [{ ...stopped, state: "live", report: { msg: "Allow this command?" } }], agents: [stopped], files: {}, shared: {} }, "inbox"), at = (id) => find(draw(), id);
  at("answer-card").handlers.on_open_change(true, cx);
  assert.deepEqual([text(at("section-answer")), text(at("stopped-t9"))], ["Inbox1", "csvAllow this command?"]);
  click(at("stopped-t9"), cx);
  assert.deepEqual([host.ran.at(-1), at("answer-card-inside")], [["pane.focus", { pane: "p9" }], null]);
});

test("a question the card opened by itself closes with it, and one you opened stays open", async () => {
  for (const [own, left] of [[false, null], [true, "choice-10-a"]]) {
    const { cx, draw } = await sidebar(48, {}, "inbox"), at = (id) => find(draw(), id);
    at("answer-card").handlers.on_open_change(true, cx);
    if (own) click(at("question-row-10"), cx);
    host.state.sidebarWidth = 362;
    assert.deepEqual(findAll(draw(), (n) => /^choice-\d+-a$/.test(n.elementId ?? "")).map((n) => n.elementId), [left].filter(Boolean));
  }
});

test("a card left behind, like by a switch to another tab, closes once it has lost the keyboard", async () => {
  const { side, cx, tick, draw } = await sidebar(48, {}, "inbox"), up = () => Boolean(find(draw(), "answer-card-inside"));
  let focused = false;
  side.inbox.card.handle.is_focused = () => focused;
  find(draw(), "answer-card").handlers.on_open_change(true, cx);
  tick(); assert.ok(up(), "it hasn't had it yet");
  focused = true; tick(); assert.ok(up());
  focused = false; tick(); tick(); assert.ok(!up());
});

test("in a card taller than its room, a question opened low down is scrolled to", async () => {
  const many = `## Needs you\n${Array.from({ length: 24 }, (_, i) => `- ${i + 10}. q${i}: thing ${i} (a, pick: yes / b: no).`).join("\n")}\n`;
  const { side, cx, tick, draw } = await sidebar(48, { files: { [BOARD]: many }, shared: {}, room: 0 }, "inbox"), { scroll } = side.inbox.card.rows, asked = [];
  scroll.scroll_to_item = (at) => asked.push(at);
  find(draw(), "answer-card").handlers.on_open_change(true, cx);
  click(find(draw(), "question-row-20"), cx); draw();
  assert.deepEqual(asked, [0, 10], "after the one it opened at");
  scroll.offset = () => ({ x: 0, y: 4000 });

  // Its list is where it was left, so it goes back to the question that's open.
  for (const open of [false, true]) find(draw(), "answer-card").handlers.on_open_change(open, cx);
  draw();
  assert.deepEqual(asked, [0, 10, 10]);

  tick(); cx.redraws = 0; tick();
  assert.equal(cx.redraws, 0, "left alone, it isn't drawn again");
});

test("the folded check unfolds the sidebar, with Inbox open even if it was folded", async () => {
  const { cx, draw } = await sidebar(48, { terminals: [], agents: [], shared: {}, files: {}, localStorage: { "answer.folded": "true" } }, "inbox");
  click(find(draw(), "answer-clear"), cx);
  assert.deepEqual([host.ran.at(-1)[0], host.ran.at(-1)[1].id, localStorage.getItem("answer.folded")], ["layout.resize", "sidebar", "false"]);
});

test("a sidebar folded at an older, narrower width widens to what's drawn in it, and one that's open or hidden is left alone", async () => {
  const at = async (px, hidden = false) => { const { tick } = await sidebar(px, { layout: { id: "root", children: [{ id: "sidebar", hidden, size: { px } }] } }); tick(); return host.ran.filter(([name]) => name === "layout.resize"); };
  assert.deepEqual(await at(44), [["layout.resize", { id: "sidebar", px: 48 }]]);
  for (const [px, hidden] of [[48], [362], [44, true]]) assert.deepEqual(await at(px, hidden), [], `${px}`);
});

// Lays Inbox out: its part `part` px high, every row as tall as `tall` says (28 unless it says), in a
// list scrolled to `y`. Three rows by default: two questions and a doc.
async function tray({ part = 400, agents = 400, zoom = 1, tall = {}, shared = { "tc.docs.needs": needs }, ...state } = {}) {
  const page = await sidebar(362, { settings: { zoom }, shared, room: agents && part + agents, ...state }, "inbox"), { side, cx, draw } = page;
  const lay = (at = {}) => {
    side.inbox.scroll.y = at.y ?? 0;
    const root = draw();
    // Each is in a fold of its own, which has the space over it too.
    for (const row of kids(find(root, "inbox-list"))) { const own = kids(kids(row)[0])[0]; row.handlers.on_size_change({ height: ((tall[own?.elementId] ?? 28) + (style(own, "mt") ?? 0)) * zoom }, cx); }
    return draw();
  };
  // How tall the list of what waits may be, under the line and the heading's 39 and over the line at its end.
  const most = () => style(find(draw(), "inbox-room"), "max_h") + 40;
  return { ...page, lay, most, inbox: side.inbox };
}

test("Inbox says how tall it ends up once its rows are measured, once for all in a draw, whatever the zoom", async () => {
  for (const zoom of [1, 2]) {
    const { lay, inbox, cx, side } = await tray({ zoom }), over = () => cx.after.splice(0).forEach((fn) => fn(cx));
    lay();
    assert.equal(side.split.inbox, 0);
    const before = cx.redraws;
    over();
    // 39 for the line and the heading, three rows of 28, 6 over the doc, and 9 under it.
    assert.equal(side.split.inbox, 138);
    assert.ok(cx.redraws <= before + 2, "not once for each row");
    localStorage.setItem("answer.folded", "true");
    lay();
    over();
    assert.deepEqual([inbox.need(), side.split.inbox], [48, 48], "a heading alone, though no row's size said so");
  }
});

test("Inbox tells the others its height only once what folds has", async () => {
  const { lay, cx, side, draw } = await tray(), over = () => cx.after.splice(0).forEach((fn) => fn(cx));
  lay(); over(); lay(); over();
  assert.equal(side.split.inbox, 138);
  const { fold } = side.motion;
  side.motion.fold = (id, open, _cx, known) => fold.call(side.motion, id, open, { ...cx, timer: { after() {} } }, known); // One that hasn't ended.
  click(find(draw(), "section-answer"), cx);
  draw(); over(); draw(); over();
  assert.equal(side.split.inbox, 138, "while it closes");
  side.motion.folds.clear();
  draw(); over();
  assert.equal(side.split.inbox, 48);
});

test("in a block of its own, as an older layout has it, Inbox shows its rows", async () => {
  const { draw, side } = await sidebar(362, { room: 0 }, "inbox");
  side.split.alone = true;
  assert.ok(style(find(draw(), "inbox-room"), "max_h") > 300);
});

test("a question HQ words another way keeps its row whole, though Herdr says nothing of a height that stayed", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, page = await sidebar(362, { files, shared: { "tc.docs.needs": [] } }, "inbox"), { side, cx, draw } = page, said = new Map();
  // As Herdr does: a size is said for an element that is new, or whose size changed, by its id.
  const settle = () => {
    const rows = kids(find(draw(), "inbox-list"));
    for (const id of said.keys()) if (!rows.some((row) => row.elementId === id)) said.delete(id);
    for (const row of rows) if (said.get(row.elementId) !== 86) { said.set(row.elementId, 86); row.handlers.on_size_change({ height: 86 }, cx); }
    return side.inbox.need();
  };
  const whole = 39 + 2 * 86 + 9;
  assert.equal(settle(), whole);
  for (const [was, now] of [["menu look", "the look of the menu"], ["three sections", "three parts"]]) {
    files[BOARD] = files[BOARD].replace(was, now);
    await side.inbox.load(cx);
    assert.match(text(draw()), new RegExp(now, "i"));
    assert.equal(settle(), whole);
  }
});

test("a long Inbox takes up to half of what it shares with the agents, and one with nothing in it keeps its heading", async () => {
  const long = { "question-9": 300, "question-10": 300 }, taken = async (room) => { const { lay, most } = await tray({ ...room, tall: long }); lay(); return most(); };
  assert.equal(await taken({ part: 200, agents: 601 }), 400);
  assert.equal(await taken({ part: 200, agents: 0 }), 40, "a heading alone until what they share is known");
  assert.equal(await taken({ part: 20, agents: 30 }), 40);
});

test("Spaces folded still counts as tall as it is open, so what is over it holds still as it's pressed", async () => {
  const { lay, most, side } = await tray({ part: 400, agents: 601, tall: { "question-9": 300, "question-10": 300 } });
  side.split.spaces = 201;
  lay();
  assert.equal(most(), 400);
});

test("folded, Inbox takes its cell and the gap under it, and no room at all while there's nothing to say yet", async () => {
  const at = async (state) => { const { side, draw } = await sidebar(48, state, "inbox"), el = find(draw(), "sheet-inbox-part"); return [side.inbox.need(), style(el, "pb"), kids(el).length]; };
  assert.deepEqual(await at({}), [44, 12, 1]);
  assert.deepEqual(await at({ machines: [{ name: null, layout: "loading" }], terminals: [], agents: [], shared: {}, files: {} }), [0, undefined, 0]);
});

test("folded, an answer that was never sent isn't in the red number, as it isn't in the card's heading, and shows as the heading's dot once it's all there is", async () => {
  const { side, cx, draw } = await sidebar(48, {}, "inbox"), { inbox } = side, answers = inbox.answers.bind(inbox), cell = () => find(draw(), "answer-count");
  const now = (more) => { inbox.answers = () => ({ ...answers(), missed: ["Your 9A didn't go"], ...more }); };
  now();
  assert.equal(text(cell()), "3");
  find(draw(), "answer-card").handlers.on_open_change(true, cx);
  assert.match(text(find(draw(), "section-answer")), /^Inbox3/, "the same as in the card");
  find(draw(), "answer-card").handlers.on_open_change(false, cx);
  now({ open: 0, stopped: [], only: undefined, waiting: [], docs: [], groups: [] });
  assert.deepEqual([text(cell()), findAll(cell(), (n) => style(n, "bg") === theme().needs).length, cell().tip], ["", 1, "Inbox: Your 9A didn't go"]);
});

test("folding and opening again asks for the blocks that are another height along with the width, and the first draw has all three lists that way", async () => {
  const at = (px, pages, foot) => ({ id: "root", children: [{ id: "sidebar", size: { px }, children: [{ id: "pages", size: { px: pages } }, { id: "sidebar-footer", size: { px: foot } }] }] });
  const { side, draw } = await sidebar(362, {}, "lists"), { toggleSidebar } = await loadMod("tc-side/sidebar.js");
  const asks = () => { host.ran = []; toggleSidebar(); return host.ran.filter(([name]) => name === "layout.resize").map(([, { id, px }]) => [id, px]); };
  host.state.layout = at(362, 4, 32); draw();
  assert.deepEqual(asks(), [["sidebar", 48], ["pages", 178], ["sidebar-footer", 65]]);
  side.split.total = 1000;
  host.state.layout = at(48, 178, 65);
  const drawn = draw();
  assert.ok(find(drawn, "answer-count") && !find(drawn, "section-answer") && !find(drawn, "section-spaces"), "none of them is a frame behind");
  assert.equal(side.split.total, 1000 - 174 - 33, "nor is the room they share");
  assert.deepEqual([side.split.inbox, side.split.spaces], [44, 0], "or what each of them takes of it");
  assert.deepEqual(asks(), [["sidebar", 362], ["pages", 4], ["sidebar-footer", 32]]);
});

test("a foot left at the other height, like by a drag, gets its own", async () => {
  const { fitRail } = await loadMod("tc-side/sidebar.js");
  for (const [px, foot, asks] of [[48, 32, [65]], [48, 65, []], [268, 65, [32]]]) {
    host.reset({ window: WINDOWS, layout: { id: "root", children: [{ id: "sidebar", size: { px }, children: [{ id: "sidebar-footer", size: { px: foot } }] }] } });
    fitRail();
    assert.deepEqual(host.ran.map(([, args]) => args.px), asks, `${foot} at ${px}`);
  }
});

test("Decided's heading holds still as it's opened, and what it opens has the rest of two thirds", async () => {
  // What waits has 40 and its rows, Decided 46 and its rows, and the two share 900 with the agents.
  const shares = async (waits, decided) => {
    const { lay, inbox } = await tray({ part: 450, agents: 450, tall: { "question-9": waits, "question-10": 0 }, shared: { "tc.docs.needs": [] } }), own = () => Math.min(40 + inbox.tall(), inbox.most().own);
    inbox.lately = [{ id: "1", key: "k1", row: "#1", entry: "e", title: "Which?", pick: "a", says: "this", over: [], by: "hq", at: Date.now() }];
    lay(); const closed = own();
    inbox.look = ""; lay(); inbox.past.laid.forEach(({ id }) => inbox.heights.set(id, decided));
    assert.equal(own(), closed);
    return [closed, inbox.most().past];
  };
  assert.deepEqual(await shares(50, 900), [90, 510]);
  assert.deepEqual(await shares(900, 900), [404, 196]);
});

test("Spaces makes way for just what Decided and what waits draw, closed, open, or with the questions folded", async () => {
  const { lay, inbox, draw } = await tray({ part: 450, agents: 450, tall: { "question-9": 28, "question-10": 0 }, shared: { "tc.docs.needs": [] } });
  inbox.lately = [{ id: "1", key: "k1", row: "#1", entry: "e", title: "Which?", pick: "a", says: "this", over: [], by: "hq", at: Date.now() }];
  // The Inbox's line and heading, its rows, Decided's heading and rows, what each list keeps free at its end, and the line under it all.
  const drawn = () => { const root = draw(), end = (id) => style(find(root, id), "pb"); return 39 + inbox.tall() + end("inbox-list") + 38 + inbox.tall(inbox.past.laid) + end("decided-list") + 1; };
  lay(); assert.deepEqual([inbox.need(), drawn()], [114, 114]);
  inbox.look = ""; lay(); inbox.past.laid.forEach(({ id }) => inbox.heights.set(id, 70));
  assert.deepEqual([inbox.need(), drawn()], [184, 184]);
  inbox.look = null; localStorage.setItem("answer.folded", "true"); lay();
  assert.deepEqual([inbox.need(), drawn()], [86, 86]);
});

test("Decided gives up room to what waits as it grows", async () => {
  const { lay, inbox, draw, cx } = await tray({ part: 450, agents: 450, tall: { "question-9": 50, "question-10": 0 }, shared: { "tc.docs.needs": [] } }), most = () => style(find(draw(), "decided-part"), "max_h");
  inbox.lately = [{ id: "1", key: "k1", row: "#1", entry: "e", title: "Which?", pick: "a", says: "this", over: [], by: "hq", at: Date.now() }];
  inbox.look = ""; lay(); cx.after.splice(0).forEach((fn) => fn(cx));
  const was = most(), redraws = cx.redraws;
  inbox.heights.set("question 9", 150); inbox.fitSoon(cx); cx.after.splice(0).forEach((fn) => fn(cx));
  assert.equal(cx.redraws, redraws + 1);
  assert.equal(most(), was - 100);
});

test("the agent that needs you opens on a click, with older docs under it that the heading folds", async () => {
  const stopped = { address: "t9", name: "nav-menu", status: "blocked", program: claude, seq: 1, pane: "p9" };
  const { cx, draw } = await sidebar(362, { terminals: [{ ...stopped, state: "live" }], agents: [stopped], files: {}, shared: { "tc.docs.needs": [{ ...needs[1], at: Date.now() - 9 * 86_400_000 }] } }, "inbox");
  click(find(draw(), "inbox-quiet"), cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p9" }]);
  assert.notEqual(localStorage.getItem("answer.folded"), "true");
  click(find(draw(), "section-answer"), cx);
  assert.equal(localStorage.getItem("answer.folded"), "true");
  host.state.sidebarWidth = 44;
  assert.deepEqual([text(find(draw(), "answer-count")), find(draw(), "answer-count").tip], ["1", "Inbox: nav-menu needs you"]);
});

test("opening a question scrolls to it once, and closing it or picking in it moves nothing", async () => {
  const { cx, lay, draw, inbox } = await tray({ part: 100, agents: 100 });
  click(find(draw(), "question-row-10"), cx);
  draw();
  assert.deepEqual(inbox.scroll.scrolledTo, [1]);
  cx.after.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual(inbox.scroll.scrolledTo.splice(1), [1]);
  draw();
  assert.equal(inbox.scroll.scrolledTo.length, 1, "once, so the list can be scrolled after");
  click(find(draw(), "question-row-10"), cx);
  draw();
  assert.equal(inbox.scroll.scrolledTo.length, 1, "closing one moves nothing");
  click(find(draw(), "question-row-10"), cx);
  draw();
  cx.after.splice(0).forEach((fn) => fn(cx));
  inbox.scroll.scrolledTo.length = 0;
  click(find(draw(), "choice-10-b"), cx);
  for (const y of [60, 0, 60, 0]) { lay({ y }); lay({ y }); }
  cx.after.splice(0).forEach((fn) => fn(cx));
  draw();
  assert.deepEqual(inbox.scroll.scrolledTo, [], "a pick moves nothing");
});

// A home whose activity log has these entries, each some minutes old, and the state that reads it.
function logged(entries, home = tempFolder("side-test-")) {
  const dir = join(home, ".local/state/activity"), two = (n) => String(n).padStart(2, "0");
  mkdirSync(dir, { recursive: true });
  for (const { minutes = 1, ...entry } of entries) {
    const at = new Date(NOW - minutes * 60_000);
    appendFileSync(join(dir, `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}.jsonl`), `${JSON.stringify({ at: at.toISOString(), kind: "shipped", title: `Work ${entry.id}`, ...entry })}\n`);
  }
  return { home, readTextFile: async (path) => { try { return readFileSync(path, "utf8"); } catch { return null; } } };
}
// Noon, so that a few hours either way are the same day.
const NOW = new Date().setHours(12, 0, 0, 0);
const atNoon = async (check) => { const real = Date.now; Date.now = () => NOW; try { return await check(); } finally { Date.now = real; } };

// One session's work on its way out, and one thing that shipped: a row each.
const UNDER = {
  ...logged([{ id: "a", title: "Done", by: "audit" }]),
  terminals: [{ address: "t2", state: "live", name: "nav", program: claude, cwd: "/code/nav", created_ms: 1 }], agents: [], files: {}, shared: {},
  localStorage: {
    pipeline: JSON.stringify({ folders: { "/code/nav": { checkout: "/code/nav", repo: "/code/.git", branch: "nav", added: "+3", removed: null, ahead: 0, made: [] } }, repos: {} }),
  },
};
const only = (key) => ({ ...UNDER, ...(key === "pipeline" ? { home: undefined } : { localStorage: {} }) });

// Lays the Agents part out: every row of the list as tall as `tall` (28 unless it says), under
// `above` px of agents, in a list `room` px high scrolled to `y`.
async function short(room, { above = 300, y = 0, tall = 28, ...state } = UNDER) {
  const page = await sidebar(362, state), { side, cx, draw } = page;
  const lay = (at = { y, room }) => {
    side.scroll.y = at.y;
    const root = draw();
    const size = (id, height) => find(root, `${id}-size`)?.handlers.on_size_change({ height }, cx);
    size("agents-block", above);
    // The 6px under the list scrolls with its last row, so it counts in the list's height.
    size("sheet-agents-room", (at.room ?? room) + 6 * (state.settings?.zoom ?? 1));
    for (const { id } of side.sections.laid) size(id.replace(" ", "-"), tall);
    return draw();
  };
  const below = (root) => { const el = find(root, "sections-below"); return el ? kids(el).map((k) => k.elementId) : []; };
  return { ...page, lay, below };
}

// A press on the strip over the list is run as one on the list, a moment after.
const pressTop = async (root, id, cx) => { click(find(find(root, "sheet-agents-top"), id), cx); for (let i = 0; i < 4; i++) await null; };
// The unseen place in the list that it scrolls to: which child it is, and how far down it's put.
const marker = (root) => { const list = kids(find(root, "sheet-agents")), at = list.findIndex((el) => el.view?.of); return { at, top: style(list[at].view.render(), "top") }; };
// What the strip over the list says: what can be pressed there, and what's drawn over that while the list moves.
const strip = (root) => { const top = find(root, "sheet-agents-top"), [over] = findAll(top, (el) => el.arg?.id === "sheet-agents-top-now"); return { top, pressed: kids(top).filter((el) => el.elementId).map(text), over: text(over), live: findAll(over, (el) => el.handlers && Object.keys(el.handlers).length > 0).length }; };

test("over the list is the heading of the section at its top edge, and the next one pushes it out", async () => {
  // Activity's rows start at 349, and its heading takes the 38 over them.
  const { lay } = await short(300, only("activity")), at = (y) => strip(lay({ y })).pressed;
  lay();
  assert.deepEqual(at(0), ["Agents"]);
  assert.deepEqual(at(310), ["Agents"], "right under it, and not in it yet");
  assert.deepEqual(at(330), ["Agents", "Activity1 todaySee all"]);
  assert.deepEqual(at(349), ["Activity1 todaySee all"]);
  assert.deepEqual(at(900), ["Activity1 todaySee all"]);
});

test("while the list moves, the strip shows where it is now with nothing there to press, and is drawn to be pressed once it rests", async () => {
  const { side, cx, lay, draw } = await short(300, only("activity"));
  lay();
  const real = Date.now, faces = side.sections.faces;
  let now = real();
  assert.equal(strip(draw()).over, "", "still, only what can be pressed is there");
  try {
    Date.now = () => now;
    find(draw(), "sheet-agents").handlers.on_scroll_wheel({}, cx);
    // Herdr asks for the list's one row on each frame, and here that's as it's made, so the list moves between the two.
    const { offset } = side.scroll; let asked = 0;
    side.scroll.offset = () => ({ x: 0, y: asked++ ? 349 : 0 });
    const moving = strip({ children: [side.top.draw(theme(), faces)] });
    assert.deepEqual([moving.pressed, moving.over, moving.live], [["Agents"], "Activity1 todaySee all", 0]);
    side.scroll.offset = offset; side.scroll.y = 349;
    assert.equal(side.top.stale(), false, "it still moves");
    now += 200;
    assert.equal(side.top.stale(), true);
    assert.deepEqual(strip(draw()).pressed, ["Activity1 todaySee all"]);
    assert.equal(side.top.stale(), false);
  } finally { Date.now = real; }
});

test("a press on the heading over the list folds its section, with the list at that section's start", async () => {
  const { side, cx, lay, draw } = await short(300, only("activity"));
  lay(); lay({ y: 500 });
  side.scroll.content = 1000;
  await pressTop(draw(), "section-activity", cx);
  assert.equal(host.state.localStorage["activity.folded"] ?? localStorage.getItem("activity.folded"), "true");
  const { at, top } = marker(draw());
  assert.deepEqual([side.scroll.scrolledTo.at(-1), top], [at, 349]);
  await pressTop(draw(), "section-activity", cx);
  assert.equal(side.scroll.scrolledTo.length, 1, "opened again, the list stays where it is");
});

test("with less motion asked for, a section folded from over the list still leaves it at that section's start", async () => {
  const { setStill } = await import("../../shared/motion.js"), { side, cx, lay, draw } = await short(300, only("activity"));
  lay(); lay({ y: 500 });
  side.scroll.content = 1000;
  setStill(true);
  try { await pressTop(draw(), "section-activity", cx); assert.equal(side.sections.motion.folds.size, 0); assert.deepEqual([side.scroll.scrolledTo.at(-1), marker(draw()).top], [marker(draw()).at, 349], "with its rows gone at once"); } finally { setStill(false); }
});

test("a heading's copies each light up on their own, so none stays lit where the pointer isn't", async () => {
  const opacity = (root, inside, id) => style(find(find(root, inside), `${id}-lit`), "opacity"), list = await short(300, only("activity"));
  list.lay(); list.lay({ y: 500 });
  find(find(list.draw(), "sheet-agents-top"), "activity-all-top-lit").handlers.on_hover(true, list.cx);
  assert.equal(opacity(list.draw(), "sheet-agents-top", "activity-all-top"), 1);
  assert.equal(opacity(list.lay({ y: 100 }), "sheet-agents", "activity-all"), 0);

  // With less motion, the one at the bottom is over the list by the next draw.
  const { setStill } = await import("../../shared/motion.js"), { side, cx, lay, draw } = await short(300, { ...only("activity"), localStorage: { "activity.folded": "true" } });
  setStill(true);
  try {
    find(find(lay(), "sections-below"), "section-activity-kept-lit").handlers.on_hover(true, cx);
    click(find(find(draw(), "sections-below"), "section-activity"), cx);
    draw(); Object.assign(side.scroll, { y: 700, content: 1400 });
    assert.equal(opacity(draw(), "sheet-agents-top", "section-activity-top"), 0);
  } finally { setStill(false); }
});

test("a press right after a scroll is on the heading that shows, not the one that was there before", async () => {
  const folded = async (y) => {
    const { side, cx, lay } = await short(300, only("activity"));
    lay(); const root = lay({ y: 200 });
    side.scroll.y = y;
    await pressTop(root, "section-agents", cx);
    return ["agents", "activity"].filter((id) => localStorage.getItem(`${id}.folded`) === "true");
  };
  assert.deepEqual([await folded(210), await folded(349), await folded(320), await folded(340)], [["agents"], ["activity"], ["agents"], ["activity"]]);
});

test("a heading over the list can still be drawn once the last of its rows is gone", async () => {
  const at = Date.now(), push = { sha: "abc", branch: "x", state: "failed", title: "T", url: "https://ci/1", at: at - 1000, pushed: at - 2000 }, folder = { checkout: "/code/nav", repo: "/code/.git", branch: "main", added: null, removed: null, ahead: 0, made: [] };
  const { side, lay } = await short(300, { ...only("activity"), localStorage: { pipeline: JSON.stringify({ folders: { "/code/nav": folder }, repos: { "/code/.git": { pushes: [push], prs: [], merged: [] } } }) } });
  lay();
  const draw = () => text(side.sections.faces.get("pushes").draw(false, theme())), was = draw(), real = Date.now;
  assert.match(was, /pushes1$/);
  try { Date.now = () => at + 1000 * HOUR * 60_000; side.agents.tabMarks(); assert.equal(side.sections.groups().length, 0); assert.equal(draw(), was); } finally { Date.now = real; }
});

test("a turn of the wheel over the strip scrolls the list, as far as it goes", async () => {
  const { side, cx, lay, draw } = await short(300, only("activity"));
  lay();
  Object.assign(side.scroll, { content: 1000 });
  const most = 1000 - side.scroll.viewport_size().height, turn = (y) => { find(draw(), "sheet-agents-top").handlers.on_scroll_wheel({ delta: { x: 0, y } }, cx); return marker(draw()).top; };
  assert.equal(turn(-60), 60);
  assert.equal(turn(-60), 120, "each goes on from the last, which the list may not have done yet");
  assert.equal(turn(-5000), most);
  const asked = side.scroll.scrolledTo.length;
  turn(-60);
  assert.equal(side.scroll.scrolledTo.length, asked, "there's nowhere further to go");
  assert.equal(turn(5000), 0);
  // The headings at the bottom answer it as they do a turn over the list, which has them, so that's what is drawn again.
  let told = 0; side.top.onList = () => { told++; };
  side.sections.moved = (view) => view.notify();
  cx.after.length = 0; turn(-60); cx.after.splice(0).forEach((fn) => fn(cx));
  assert.equal(told, 1);
});

test("the place the list scrolls to stays until the last of several turns is done, and then takes no room", async () => {
  const { side, cx, lay, draw } = await short(300, only("activity")), height = () => style(kids(find(draw(), "sheet-agents"))[marker(draw()).at].view.render(), "h");
  lay();
  side.scroll.content = 1000;
  cx.after.length = 0;
  side.top.goes(5000, cx);
  assert.equal(marker(draw()).top, 1000 - 400, "and never past the list's end, or there'd be more of it for a moment");
  cx.after.length = 0;
  side.top.goes(200, cx); side.top.goes(200, cx);
  const [, first, , second] = cx.after.splice(0);
  first(cx);
  assert.equal(height(), 400);
  second(cx);
  assert.equal(height(), 0);
});

test("folding the agents from their heading goes to the top of the list, and the heading's look alone has no menu", async () => {
  const { side, cx, lay, draw } = await short(300, only("activity"));
  lay(); lay({ y: 200 });
  await pressTop(draw(), "section-agents", cx);
  assert.deepEqual([side.scroll.scrolledTo.length, marker(draw()).top], [1, 0]);
  const menus = (el) => findAll(el, (one) => one.elementId === "sheet-agent-sort").length;
  localStorage.setItem("agents.folded", "false"); draw();
  assert.deepEqual([menus(side.sections.faces.get("agents").draw(true, theme())), menus(side.sections.faces.get("agents").draw(false, theme()))], [1, 0]);
});

test("in a list too short for every heading, the next ones stay at the bottom", async () => {
  const { lay, below, side } = await short(800, UNDER);
  lay();
  const groups = side.sections.laid.filter((row) => row.heading).map((row) => row.section);
  assert.ok(groups.length > 1);
  assert.deepEqual(below(lay({ y: 0, room: 100 })), [`section-${groups[0]}`]);
});

test("a heading below the edge stays at the bottom with its count, and goes once its own place is in sight", async () => {
  // Agents end at 300, then a line and the heading: 10 + 1 + 8 + 28 + 2 = 349. A pixel off is in sight.
  const { lay, below } = await short(347, only("activity"));
  assert.deepEqual(below(lay()), ["section-activity"]);
  assert.equal(text(find(lay(), "sections-below")), "Activity1 today");
  assert.deepEqual(below(lay({ y: 1 })), []);
  assert.deepEqual(below(lay({ y: 0, room: 348 })), []);
});

test("a click on a heading kept at the bottom opens its section and scrolls there", async () => {
  const { side, cx, lay, draw } = await short(300, { ...UNDER, localStorage: { "activity.folded": "true" } });
  click(find(find(lay(), "sections-below"), "section-activity"), cx);
  const list = kids(find(draw(), "sheet-agents")), went = () => side.scroll.scrolledTo.map((at) => list[at].elementId ?? kids(list[at])[0].elementId);
  assert.deepEqual(went(), ["rows-activity-fold"], "to its end, and open again");
  cx.after.forEach((fn) => fn(cx));
  draw();
  assert.equal(side.scroll.scrolledTo.length, 1, "once, so the list can be scrolled after");
});

test("a section taller than the list opens at its start, not its end", async () => {
  const { side, cx, lay, draw } = await short(300, { ...UNDER, localStorage: { "activity.folded": "true" } });
  click(find(find(lay(), "sections-below"), "section-activity"), cx);
  draw();
  side.scroll.y = 700; side.scroll.content = 1000; // Herdr went to its end.
  cx.after.splice(0).forEach((fn) => fn(cx));
  assert.equal(side.scroll.scrolledTo.at(-1), marker(draw()).at);
  assert.equal(marker(draw()).top, 349);
});

test("it follows the end of a section that is still folding in, which was nothing to scroll to at the press", async () => {
  const { side, cx, lay, draw } = await short(300, { ...UNDER, localStorage: { "activity.folded": "true" } });
  click(find(find(lay(), "sections-below"), "section-activity"), cx);
  draw();
  const { scrolledTo } = side.scroll, step = () => cx.after.splice(0).forEach((fn) => fn(cx)), end = scrolledTo[0];
  let left = 3;
  side.motion.lasts = () => (left-- > 0 ? 100 : 0);
  side.scroll.y = 700; side.scroll.content = 1000;
  for (let i = 0; i < 4; i++) step();
  assert.deepEqual(scrolledTo.slice(0, 4), [end, end, end, end]);
  assert.equal(scrolledTo.length, 5);
  assert.equal(scrolledTo[4], marker(draw()).at, "and then its start");
});

test("the list draws again when scrolling changes what is kept at the bottom, not on every step", async () => {
  const { side, cx, lay, draw } = await short(340, only("activity"));
  lay(); cx.after.splice(0).forEach((fn) => fn(cx)); // Each row is a view of its own by now.
  // As GPUI does, the handler runs before the list moves.
  const wheel = (y) => { const before = cx.redraws; find(draw(), "sheet-agents").handlers.on_scroll_wheel({}, cx); side.scroll.y = y; cx.after.splice(0).forEach((fn) => fn(cx)); return cx.redraws - before; };
  const moves = (from, to) => { side.scroll.y = from; draw(); const before = cx.redraws; side.scroll.y = to; side.sections.moved(cx); return cx.redraws - before; };
  assert.equal(moves(0, 7), 0);
  assert.equal(moves(7, 8), 1);
  assert.equal(moves(8, 40), 0);
  assert.equal(wheel(41), 0);
  assert.equal(wheel(7), 1, "a turn of the wheel counts where the list lands");
});

test("the Agents list's last row holds the 6px above the divider, with sections under it or none", async () => {
  const end = (root) => { const last = kids(find(root, "sheet-agents")).at(-1); return [style(last, "pb"), style(find(root, "sheet-agents-part"), "pb")]; };
  const { draw } = await sidebar(362, UNDER), bare = await sidebar(362, { agents: [], terminals: [], files: {}, shared: {}, localStorage: {} });
  assert.deepEqual(end(draw()), [6, undefined]);
  assert.equal(kids(find(bare.draw(), "sheet-agents")).length, 2, "the agents, and the place to scroll to");
  assert.deepEqual(end(bare.draw()), [6, undefined]);
});

test("at 200% zoom the same list keeps the same headings", async () => {
  const { lay, below } = await short(47, { ...only("activity"), above: 0 });
  assert.deepEqual(below(lay()), ["section-activity"], "the line and its heading end at 49");
  // Sizes come in window pixels, twice the script's: 56 is a 28px row, and the line is half a pixel.
  const big = await short(94, { ...only("activity"), above: 0, settings: { zoom: 2 }, tall: 56 });
  assert.deepEqual(big.below(big.lay()), ["section-activity"]);
  assert.deepEqual(big.below(big.lay({ y: 0, room: 96 })), []);
});

test("folded with a heading kept at the bottom, nothing there asks for another draw", async () => {
  const { side, cx, lay, draw } = await short(300);
  lay();
  host.state.sidebarWidth = 44; draw();
  side.sections.pipeline.found = {};
  const before = cx.redraws;
  side.sections.moved(cx);
  assert.equal(cx.redraws, before);
});

test("a board saved before its folder could be watched, or while it's watched, shows without a click", async () => {
  const files = {}, saves = [];
  const { sections, rows } = await open({ shared: {}, files, watchFolder: () => {
    if (!files[BOARD]) return Promise.reject(new Error("no folder"));
    return new Promise((resolve) => saves.push(resolve));
  } });
  const naps = [], cx = { notify() {}, sleep: () => new Promise((resolve) => naps.push(resolve)) }, settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  sections.inbox.watch(cx);
  await settle();
  assert.equal(rows().length, EMPTY.length);

  files[BOARD] = "## Needs you\n- 1. hq: first (pick a: yes)\n";
  naps.shift()();
  await settle();
  assert.equal(text(rows()[2]), "1FirstHQ · Recommended 1A: yes");

  files[BOARD] = "## Needs you\n- 2. hq: second (pick a: yes)\n";
  saves.at(-1)();
  await settle(); naps.shift()(); await settle();
  assert.equal(text(rows()[2]), "2SecondHQ · Recommended 2A: yes");
  assert.equal(naps.length, 0, "then it waits for the next save instead of reading again");

  files[BOARD] = "## Needs you\n- 3. hq: third (pick a: yes)\n";
  saves.at(-1)();
  await settle(); naps.shift()(); await settle();
  assert.equal(text(rows()[2]), "3ThirdHQ · Recommended 3A: yes", "and every save after it");
});

test("while answers are on their way nothing can change or repeat them, here or in Docs, and one changed there anyway still waits", async () => {
  const doc = asking(), key = doc.key, real = Date.now, sent = [];
  let finish;
  const page = await open({ terminals: [], shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] }, hc: (args) => { sent.push(args); return new Promise((resolve) => { finish = resolve; }); } });
  const { answering } = page.sections, group = () => page.sections.inbox.answers().groups[0], kept = () => host.state.shared["tc.docs.answers"][key];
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
  assert.equal(style(row(DOC_ID), "opacity"), 0.6);
});

test("an answer changed after it was sent stays to be sent, and taking the change back leaves what was sent", async () => {
  // A plain doc that has stopped asking, sent well over a minute ago.
  const doc = asking({ needs: false }), long = Date.now() - 3600_000, kept = () => host.state.shared["tc.docs.answers"][doc.key].said.k1;
  const page = await answerHQ({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "a", sent: Date.now() } } } } } });
  const { answering } = page.sections, [group] = page.sections.inbox.answers().groups, [ask] = group.asks;
  host.state.shared["tc.docs.answers"] = { [doc.key]: { said: { k1: { pick: "a", sent: long } } } };
  assert.deepEqual(page.ids(), EMPTY, "a minute after it went, it's gone");

  answering.pick(group, ask, "b");
  assert.equal(page.row(DOC_ID).tip, "To fix-sign-in");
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
  assert.match(went("10"), /looknav-menu · Sent 10B: Home/, "the doc's words, which the letter was picked by");

  host.state.shared["tc.docs.questions"] = shared;
  reopen("10", cx);
  click(row("choice-10-a"), cx);
  host.state.shared["tc.docs.questions"] = [];
  click(row("question-row-10"), cx);
  assert.match(text(row("question-row-10")), /Your pick 10A: The page you came ?from/);
  assert.equal(row("send-10").tip, "To HQ");
});

test("a pick doesn't move to a choice HQ reworded, and a question sent isn't sent for the new ones", async () => {
  const files = { [BOARD]: board }, { row, cx, sections } = await open({ files });
  for (const id of ["question-row-10", "choice-10-a"]) click(row(id), cx);
  files[BOARD] = board.replace("a, pick: three sections / b: one list", "a, pick: one list / b: three sections");
  await sections.load(cx);
  assert.match(text(row("question-row-10")), /Recommended 10A: one list/);
});

test("a doc the board names keeps its row while it asks something the board doesn't", async () => {
  const { ids } = await open({ shared: both({}) });
  assert.ok(ids().includes(`row-needs-${PICKS}`));
  host.state.shared["tc.docs.answers"] = { [asking().key]: { said: { k2: { pick: "a", sent: 1 } } } };
  assert.ok(!ids().includes(`row-needs-${PICKS}`));
});

test("two questions with one number don't share a row, and a finished send leaves another session's open", async () => {
  const doc = asking({ questions: [{ ...asking().questions[0], id: "9" }] });
  let finish;
  const { row, cx, rows } = await open({ shared: { "tc.docs.needs": [], "tc.docs.questions": [{ ...doc, key: "~/other.md", path: "/other.md" }] }, hc: () => new Promise((resolve) => { finish = resolve; }) });
  const named = () => findAll({ children: rows() }, (n) => n.elementId).map((n) => n.elementId);
  assert.equal(new Set(named()).size, named().length);

  for (const id of ["question-row-9", "choice-9-a", "send-9", "question-row-/other.md-k1"]) click(row(id), cx);
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.match(went("9"), /Sent 9A/);
  assert.ok(row("choice-/other.md-k1-a"));
});

// The board's question 10 as the doc asks it, with choices of its own.
const worded = (a, b, title = "Menu look?") => { const [q] = asking().questions, doc = asking({ questions: [{ ...q, id: "10", title, options: q.options.map((o, i) => ({ ...o, label: [a, b][i], why: "" })) }] }); return { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc], "tc.docs.answers": {} }; };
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
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
  await settle();
  host.state.shared["tc.docs.questions"] = [];
  reopen("10", cx); click(row("choice-10-b"), cx);
  assert.equal(docsAnswer().pick, "b", "changed here after the doc stopped asking");
  click(row("send-10"), cx);
  await settle();
  host.state.shared["tc.docs.questions"] = asks;
  tick();
  assert.match(went("10"), /Sent 10B/);

  host.state.shared["tc.docs.answers"] = { [asking().key]: { said: { k1: { pick: null, note: null, sent: null, was: { pick: "b", sent: 1 } } } } };
  assert.match(text(row("question-row-10")), /nav-menu · Picks$/, "taken back on the Docs page");
});

test("a pick made before Docs had read the doc moves to it", async () => {
  const { row, cx, tick } = await open({ shared: { "tc.docs.needs": [] } });
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  Object.assign(host.state.shared, worded("Three sections, each with a heading", "One list"));
  tick();
  assert.equal(docsAnswer().pick, "b");
  assert.deepEqual(host.state.shared["tc.side.answers"].said, {});
});

test("a pick made before Docs had read the doc is asked again where its letter is another choice there", async () => {
  for (const labels of [["One list", "Three sections"], ["Left", "Right"], ["One list of sections", "One list of names"]]) {
    const { row, cx, tick } = await open({ shared: { "tc.docs.needs": [] } });
    for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
    Object.assign(host.state.shared, worded(...labels));
    tick();
    assert.equal(docsAnswer().pick, null, labels.join());
    assert.equal(row("send-10"), null);
  }
});

test("where the doc's letter is another choice than the board's, the answer says which in words", async () => {
  const apart = await answerHQ({ shared: worded("One list", "Three sections") });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(apart.row(id), apart.cx);
  await settle();
  assert.match(apart.sent[0][2], /^10b \(Three sections\)\n/);
  const alike = await answerHQ({ shared: worded("Three sections", "One list") });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(alike.row(id), alike.cx);
  await settle();
  assert.match(alike.sent[0][2], /^10b\n/);
});

test("taking a change back keeps a note written since, which still has to go", async () => {
  const doc = asking(), { sections, row } = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "b", note: "after lunch", was: { pick: "a", sent: 1 } } } } } } });
  const [group] = sections.inbox.answers().groups;
  sections.answering.pick(group, group.asks[0], "b");
  assert.deepEqual([docsAnswer().pick, docsAnswer().note, docsAnswer().sent], ["a", "after lunch", null]);
  assert.ok(row(DOC_ID));
});

test("a question already answered stays answered when the session rewords it in the doc, during the send or after", async () => {
  let finish;
  const { row, cx, tick, ids, sections } = await open({ shared: both({ k2: { pick: "a", sent: 1 } }), hc: () => new Promise((resolve) => { finish = resolve; }) }), [doc] = host.state.shared["tc.docs.questions"];
  const reword = (key) => { host.state.shared["tc.docs.questions"] = [{ ...doc, questions: [{ ...doc.questions[0], key, title: `Where does sign-in go${key === "k8" ? "" : " \u2014"}` }, doc.questions[1]] }]; tick(); };
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  reword("k8");
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.match(went("10"), /Sent 10B/);
  reword("k9");
  assert.match(went("10"), /Sent 10B/);
  assert.ok(!ids().includes(`row-needs-${PICKS}`), "its new words aren't a second question");
  const [group] = sections.inbox.answers().groups, other = { ...group.asks.find((ask) => ask.id === "10"), id: "11", key: "k2" };
  assert.equal(sections.answering.asksMore(PICKS, [{ ...group, asks: [...group.asks, other] }]), false, "nor with the doc's other question on the board too");
});

test("a pick on its way as Docs first reads its doc is marked sent", async () => {
  let finish;
  const { row, cx, tick } = await open({ shared: { "tc.docs.needs": [] }, hc: () => new Promise((resolve) => { finish = resolve; }) });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  Object.assign(host.state.shared, worded("Three sections", "One list"));
  tick();
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.match(went("10"), /Sent 10B/);
  assert.equal(row("send-10"), null);
  tick();
  assert.ok(docsAnswer().sent);
  assert.ok(host.ran.some(([name]) => name === `tc-docs.changed=${PICKS}`), "and Docs is told, or the doc would ask on with nothing left to answer");
});

// Docs' own reading of question 10's doc, whose b says `b`, as its row does each second.
async function docsReads(b, more = "", id = "10", key = asking().key) {
  const { parseDoc } = await loadMod("tc-docs/docs.js"), { publishQuestions } = await loadMod("tc-docs/answers.js");
  const doc = { ...parseDoc("picks.md", `# Picks\n\nVerdict: needs you: pick.\n\n## ${id}. Menu look?\n\n- **a. Three sections.** Ok.\n- **b. ${b}.** Ok.\n${more}`, 2026), path: PICKS, key, at: Date.now() };
  publishQuestions([doc]);
  const [q] = (await loadMod("tc-docs/questions.js")).questionsIn(doc);
  return { key: q.key, answer: () => host.state.shared["tc.docs.answers"][key].said[q.key] };
}

test("an answer HQ got before Docs had read the doc is there as soon as Docs reads it, whatever HQ has done since", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, waits = [];
  const { row, cx, sections } = await open({ files, shared: { "tc.docs.needs": [] }, hc: () => new Promise((resolve) => waits.push(() => resolve({ code: 0, stdout: "", stderr: "" }))) });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  waits.shift()(); await settle();
  assert.equal(row("send-10"), null, "nothing here still says it's sending");
  for (const id of ["question-row-9", "choice-9-a", "send-9"]) click(row(id), cx); // A second send, still under way.
  files[BOARD] = board.replace(/- 10.*\n/, "");
  await sections.load(cx); // HQ takes the question off its board.
  host.ran.length = 0;
  const { answer } = await docsReads("One list");
  assert.deepEqual([answer().pick, Boolean(answer().sent)], ["b", true]);
  assert.ok(host.ran.some(([name]) => name === `tc-docs.changed=${asking().key}`), "and the doc can stop asking");
});

// Question 10 answered b and sent, with each send waiting for its turn in `arrive`.
async function sentEarly() {
  const waits = [], page = await open({ shared: { "tc.docs.needs": [] }, hc: () => new Promise((resolve) => waits.push(() => resolve({ code: 0, stdout: "", stderr: "" }))) });
  const picks = (letter, ...more) => { reopen("10", page.cx); for (const id of [`choice-10-${letter}`, ...more]) click(page.row(id), page.cx); };
  const arrive = async () => { waits.shift()(); await settle(); };
  picks("b", "send-10");
  return { ...page, picks, arrive };
}

test("a note written in Docs while HQ's answer is on its way is kept, and still has to go", async () => {
  const { arrive, tick } = await sentEarly(), { answer, key } = await docsReads("One list"), { say } = await loadMod("../shared/doc-answers.js");
  say({ key: asking().key }, { key }, { note: "keep the old one for a week" });
  await arrive();
  for (const step of [() => docsReads("One list"), tick]) {
    await step();
    assert.deepEqual([answer().pick, answer().note, answer().sent], ["b", "keep the old one for a week", null]);
  }
});

test("an answer changed and sent again is the one that stands, though Docs took the first during the second", async () => {
  const { arrive, tick, picks, row } = await sentEarly();
  await arrive(); picks("a", "send-10");
  const { answer } = await docsReads("One list");
  assert.equal(answer().pick, "b");
  await arrive(); await docsReads("One list"); tick();
  assert.deepEqual([answer().pick, Boolean(answer().sent)], ["a", true]);
  assert.match(went("10"), /Sent 10A/);
});

test("an answer changed here before Docs read the doc opens the doc again there", async () => {
  const { arrive, tick, picks } = await sentEarly();
  await arrive(); picks("a");
  const { answer } = await docsReads("One list");
  host.ran.length = 0;
  tick();
  assert.deepEqual([answer().pick, answer().sent], ["a", null]);
  assert.ok(host.ran.some(([name]) => name === `tc-docs.changed=${PICKS}`));
});

test("an answer waits for its question when Docs first reads a copy without it, and follows a doc moved meanwhile", async () => {
  const { arrive } = await sentEarly(), kept = host.state.shared["tc.docs.answers"], moved = "~/.claude/plans/moved.md";
  host.state.shared["tc.docs.answers"] = { ...kept, [moved]: kept[asking().key] };
  await arrive();
  await docsReads("One list", "", "11");
  assert.ok((await docsReads("One list")).answer().sent);
  assert.ok((await docsReads("One list", "", "10", moved)).answer().sent);
});

test("merging the two answers to one question keeps the newest that went, and never loses a note or calls it sent", async () => {
  const { merged } = await loadMod("../shared/doc-answers.js"), one = (list) => list[Math.floor(Math.random() * list.length)];
  const some = () => { const sent = one([null, 1, 2, 3]), answer = { pick: one([null, "a", "b"]), note: one([null, "", "x", "y"]), sent }; return sent || Math.random() < 0.5 ? answer : { ...answer, was: { pick: one(["a", "b"]), note: null, sent: one([1, 2, 3]) } }; };
  const went = (answer) => answer?.sent || answer?.was?.sent || 0;
  for (let i = 0; i < 5000; i++) {
    const there = some(), early = some(), result = merged(there, early), says = JSON.stringify({ there, early, result });
    assert.equal(went(result), Math.max(went(there), went(early)), says);
    if (there.note && !there.sent && went(there) < went(early)) assert.ok(result.note === there.note && (!result.sent || early.note === there.note), says);
    assert.deepEqual(merged(result, early), result, `the second to merge changes nothing: ${says}`);
  }
});

test("an answer left for a doc is dropped after ten minutes, when its number may be another question's", async () => {
  const { row, cx } = await answerHQ({ shared: { "tc.docs.needs": [] } }), real = Date.now;
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  Date.now = () => real() + 11 * 60000;
  try { assert.equal((await docsReads("One list")).answer(), undefined); } finally { Date.now = real; }
});

test("an answer sent before Docs had read the doc never becomes the doc's choice with that letter when it says something else", async () => {
  const { row, cx, tick, sent } = await answerHQ({ files: { [BOARD]: board.replace("one list", "do not publish"), [PICKS]: "# Picks" }, shared: { "tc.docs.needs": [] } });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  const { answer } = await docsReads("Publish now");
  tick();
  assert.deepEqual([answer().pick, answer().words, Boolean(answer().sent)], [null, "do not publish", true]);
  assert.match(went("10"), /Sent do not publish/);
  reopen("10", cx); for (const id of ["choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  assert.match(sent[1][2], /^10b \(Publish now\)\n\nAnswered/, "changed since, it says only the new choice");
});

test("an answer sent before Docs had read the doc stays on HQ's row when the doc asks something else under that number", async () => {
  const line = (words) => ({ [BOARD]: board.replace("menu look (a, pick: three sections / b: one list)", `${words} (a, pick: yes / b: no)`), [PICKS]: "# Picks" });
  for (const [words, title, moves] of [["enable public sharing", "Disable public sharing?", false], ["enable public sharing", "Enable public sharing?", true]]) {
    for (const sends of [true, false]) {
      const { row, cx, tick, ids, sections } = await answerHQ({ files: line(words), shared: { "tc.docs.needs": [needs[0]] } });
      for (const id of ["question-row-10", "choice-10-a", ...(sends ? ["send-10"] : [])]) click(row(id), cx);
      await settle();
      const { parseDoc } = await loadMod("tc-docs/docs.js"), { publishQuestions, settle: finish } = await loadMod("tc-docs/answers.js"), { questionsIn } = await loadMod("tc-docs/questions.js");
      const doc = { ...parseDoc("picks.md", `# Picks\n\nVerdict: needs you: answer question 10.\n\n## 10. ${title}\n\n- **a. Yes.** Ok.\n- **b. No.** Ok.\n`, 2026), path: PICKS, key: asking().key, at: Date.now() };
      publishQuestions([doc]); finish(doc); tick();
      const [q] = questionsIn(doc), there = host.state.shared["tc.docs.answers"]?.[doc.key]?.said?.[q.key] ?? {}, name = `${title} ${sends}`;
      assert.deepEqual([there.pick ?? null, Boolean(there.sent)], moves ? ["a", sends] : [null, false], name);
      assert.equal(Boolean(host.state.shared["tc.docs"]?.done?.[doc.key]), moves && sends, "the doc asks on unless its own question was answered");
      const answer = sections.answering.answer(sections.inbox.answers().groups[0].asks[1]);
      assert.deepEqual([answer.pick, Boolean(answer.sent)], ["a", sends], "and what you said stays where you said it");
      if (sends) assert.equal(ids().includes(`row-needs-${PICKS}`), !moves, "with the doc's question in a row of its own");
      assert.deepEqual(sections.answering.failed, []);
    }
  }
});

test("one answer sent to HQ is never left for another doc's question, though both are on its board", async () => {
  const OTHER = `${HOME}/.claude/plans/other.md`, files = { [BOARD]: "## Needs you\n- 20. one: keep the tabs (a, pick: yes / b: no). In ~/.claude/plans/picks.md.\n- 21. two: ship it (a, pick: yes / b: no). In ~/.claude/plans/other.md.\n", [PICKS]: "# Picks", [OTHER]: "# Other" };
  const { row, cx } = await answerHQ({ files, shared: { "tc.docs.needs": [] } });
  for (const id of ["question-row-20", "choice-20-a", "send-20"]) click(row(id), cx);
  await settle();
  const kept = host.state.shared["tc.docs.answers"];
  assert.deepEqual(Object.keys(kept[asking().key].early), ["20"]);
  assert.equal(kept["~/.claude/plans/other.md"].early, undefined);
  assert.equal(kept["~/.claude/plans/other.md"].sending, null, "and it's free again too");
});

test("a line HQ hands to another worker, or to another doc, is asked again, word for word the same or not", async () => {
  const OTHER = `${HOME}/.claude/plans/other.md`, line = (who, doc) => `## Needs you\n- 20. ${who}: deploy now (a, pick: yes / b: no).${doc ? ` In ~/.claude/plans/${doc}.md.` : ""}\n`;
  for (const [from, to, stays] of [[["one", "picks"], ["two", "other"], false], [["one", "picks"], ["one", "other"], false], [["one", null], ["two", null], false], [["one", null], ["one", "picks"], true], [["one", "picks"], ["one", null], true]]) {
    for (const how of ["sent", "typed", "picked"]) {
      const files = { [BOARD]: line(...from), [PICKS]: "# Picks", [OTHER]: "# Other" }, { sections, row, cx, tick } = await answerHQ({ files, shared: { "tc.docs.needs": [] } });
      const name = `${from} to ${to}, ${how}`, said = { id: "20", key: "board-20", title: "Deploy now", pick: "a", says: "yes", note: "", doc: from[1] ? `${HOME}/.claude/plans/${from[1]}.md` : "", who: from[0], to: "", typed: "t1", at: Date.now() };
      if (how === "typed") { files[BOARD] = line(...to); await sections.load(cx); sections.answering.hear([said], sections.inbox.answers().groups); }
      else {
        for (const id of ["question-row-20", "choice-20-a", ...(how === "sent" ? ["send-20"] : [])]) click(row(id), cx);
        await settle();
        files[BOARD] = line(...to); await sections.load(cx);
      }
      tick();
      const [ask] = sections.inbox.answers().groups[0].asks;
      assert.equal(sections.answering.answer(ask).pick ?? null, stays ? "a" : null, name);
      assert.equal(sections.answering.answer(ask).asked?.who ?? to[0], to[0], name);
    }
  }
});

test("an answer kept before a board line's worker and doc were known stays with its question", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, { sections, row, cx } = await answerHQ({ files });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  const { said, ...rest } = host.state.shared["tc.side.answers"], [{ asked: { path: _path, ...asked }, ...answer }] = Object.values(said);
  host.state.shared["tc.side.answers"] = { ...rest, said: { "10|Menu look|athree sections|bone list": { ...answer, asked } } };
  files[BOARD] = board.replace("save the rule", "save it");
  await sections.load(cx);
  assert.match(went("10"), /Sent 10B/);
});

test("an answer sent for a choice with no words keeps its letter as the words", async () => {
  const { inDoc } = await loadMod("../shared/answer-text.js"), blank = [{ letter: "b", label: "" }];
  assert.equal(inDoc({ pick: "b", sent: 1 }, blank, [{ letter: "b", label: "Publish now" }]).words, "b on HQ's board");
});

test("a pick made before Docs had read the doc is asked again where the doc's choice with that letter says something else", async () => {
  // Each pair shares words and means the opposite, by a "not" or by the order alone.
  for (const [from, to] of [["Do not publish", "Publish now"], ["Merge dev into main", "Merge main into dev"]]) {
    const { row, cx, tick } = await open({ files: { [BOARD]: board.replace("one list", from), [PICKS]: "# Picks" }, shared: { "tc.docs.needs": [] } });
    for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
    Object.assign(host.state.shared, worded("Wait", to));
    tick();
    assert.equal(docsAnswer().pick, null, to);
  }
});

test("a doc's choice with no name goes to HQ in the words it has", async () => {
  const state = worded("", ""), [doc] = state["tc.docs.questions"];
  doc.questions[0].options[1].why = "Keep it in chat.";
  const page = await answerHQ({ shared: state });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(page.row(id), page.cx);
  await settle();
  assert.match(page.sent[0][2], /^10b \(Keep it in chat\.\)\n/);
});

test("answers that went aren't called unsent when Docs can't be told", async () => {
  const { row, cx, sections } = await answerHQ({ shared: both({}) }), ran = host.ran;
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  host.ran = { push([name]) { if (name.startsWith("tc-docs.")) throw new Error("no page listening"); } };
  try { click(row("send-10"), cx); await settle(); } finally { host.ran = ran; }
  assert.deepEqual(sections.answering.failed, []);
  assert.ok(docsAnswer().sent);
});

test("answers copied in Docs, with nobody there to get them, still wait to go to HQ", async () => {
  const { row, cx, sent } = await answerHQ({ shared: both({ k1: { pick: "b", sent: Date.now(), copied: true } }) });
  click(row("question-row-10"), cx);
  assert.ok(row("send-10"));
  assert.doesNotMatch(text(row("question-row-10")), /Sent/);
  click(row("send-10"), cx);
  await settle();
  assert.match(sent[0][2], /^10b \(Home\)\n/);
  assert.deepEqual([Boolean(docsAnswer().sent), docsAnswer().copied], [true, null], "and once they have, they count as sent");
});

test("a send to HQ under way before Docs reads its doc holds the doc too, so Docs can't send the same pick", async () => {
  let finish;
  const { row, cx } = await open({ shared: { "tc.docs.needs": [] }, hc: () => new Promise((resolve) => { finish = resolve; }) });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  const { sendUnderWay } = await loadMod("../shared/doc-answers.js");
  assert.ok(sendUnderWay({ key: asking().key }), "Docs sees the send under way");
  finish({ code: 1, stdout: "", stderr: "no such terminal" });
  await settle();
  assert.ok(!sendUnderWay({ key: asking().key }), "and lets go of the doc when it fails");
});

test("a doc with questions Inbox couldn't read keeps its row once the ones it could are answered", async () => {
  const doc = asking({ whole: false, questions: [{ ...asking().questions[0], id: "10" }] });
  const { ids } = await open({ shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "a", sent: 1 } } } } } });
  assert.ok(ids().includes(`row-needs-${PICKS}`));
});

test("a slow read of the old board doesn't undo the new one that landed meanwhile", async () => {
  let release;
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, slowDoc = new Promise((resolve) => { release = resolve; });
  const page = await open({ files });
  let first = true;
  host.state.readTextFile = async (path) => { if (path === PICKS && first) { first = false; await slowDoc; } return files[path] ?? null; };
  const old = page.sections.inbox.load(page.cx);
  files[BOARD] = "## Needs you\n- 11. hq: a new one (pick a: yes / b: no).\n";
  await page.sections.inbox.load(page.cx);
  assert.deepEqual(page.sections.inbox.questions.map((q) => q.number), ["11"]);
  release();
  await old;
  assert.deepEqual(page.sections.inbox.questions.map((q) => q.number), ["11"], "the older read is dropped");
});

test("changing a doc's answer here after it went tells Docs, so it asks again there, and taking it back tells Docs too", async () => {
  const doc = asking({ needs: false });
  const page = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "a", sent: Date.now() } } } } } });
  const { answering } = page.sections, [group] = page.sections.inbox.answers().groups;
  host.ran.length = 0;
  answering.pick(group, group.asks[0], "b");
  assert.deepEqual(host.ran, [[`tc-docs.changed=${PICKS}`, undefined]]);
  answering.pick(group, group.asks[0], "b");
  assert.deepEqual(host.ran.at(-1), [`tc-docs.changed=${PICKS}`, undefined]);
});

test("a doc last saved before yesterday is left to the Docs page, and one from yesterday's first minute isn't", async () => {
  const start = new Date(); start.setDate(start.getDate() - 1); start.setHours(0, 0, 0, 0);
  const [a, b] = needs, { ids, sections } = await open({ terminals: [], shared: { "tc.docs.needs": [{ ...a, at: start.getTime() }, { ...b, at: start.getTime() - 1 }] } });
  assert.deepEqual(ids(), ["rule-answer", "section-answer", `row-needs-${a.path}`, "older-docs"]);
  host.state.shared["tc.docs.questions"] = [asking({ at: start.getTime() - 1 })];
  assert.deepEqual(ids(), ["rule-answer", "section-answer", `row-needs-${a.path}`, "older-docs"], "nor its questions");
  assert.equal(text(sections.inbox.rail(theme())), "1");
});

test("a doc updated yesterday says so, as the Docs page does, and its card says when", async () => {
  const at = new Date(); at.setDate(at.getDate() - 1); at.setHours(15, 40, 0, 0);
  const { row, rest } = await open({ terminals: [], shared: { "tc.docs.needs": [{ ...needs[0], at: at.getTime() }] } });
  assert.equal(text(row(`saved-${PICKS}`)), "Yesterday");
  assert.match(text(rest(`needs-${PICKS}`)), /Updated yesterday 3:40pm/);
});

test("resting on a doc shows what it asks whole, then the questions it holds, or else what it says first", async () => {
  const doc = { ...needs[0], ask: "Read the six that failed, and say which customers to write to.", points: ["6 of 1,204 failed."] }, card = async (shared) => text((await open({ terminals: [], shared })).rest(`needs-${PICKS}`));
  assert.match(await card({ "tc.docs.needs": [doc] }), /^Picks.*Needs youRead the six that failed, and say which customers to write to\..*6 of 1,204 failed\.$/);
  const closed = asking({ to: { address: null, name: "gone" } }), asks = await card({ "tc.docs.needs": [doc], "tc.docs.questions": [closed] });
  assert.match(asks, /1Where does sign-in go\?Recommended A: /);
  assert.doesNotMatch(asks, /1,204/);
});

test("resting on an agent that's stopped shows the agents list's card, and what Herdr says of it until the list has", async () => {
  const stopped = { address: "t9", name: "csv", status: "blocked", program: claude, state: "live", report: { msg: "Which name?" } };
  const steps = ["plan", "build", "review", "uat", "shipped"].map((id) => ({ id, name: id, at: id === "review" ? "now" : "next" })), told = { address: "t9", name: "csv", state: "blocked", task: "Fewer columns", steps, since: Date.now() - 5 * 60000 };
  const card = async (shared) => (await open({ terminals: [hq, stopped], agents: [{ address: "t1", pane: "p1" }, stopped], shared })).rest("stopped-t9");
  const full = await card({ "tc.side.stopped": [told] });
  assert.match(text(full), /^csvNeeds you since \d+:\d\d[ap]mFewer columnsWhich name\?/);
  assert.ok(find(full, "steps-t9"));
  assert.equal(text(await card({})), "csvNeeds youWhich name?");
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
  for (const id of ["answer-count", "answer-clear"]) assert.equal(find(alone.sections.inbox.rail(theme()), id), null);
});

test("an open question says what its doc asks where that's worded another way, since the choices are the doc's", async () => {
  const says = async (title) => {
    const { row, cx } = await answerHQ({ shared: { "tc.docs.needs": needs, "tc.docs.questions": [asking({ questions: [{ ...asking().questions[0], id: "10", title }] })] } });
    click(row("question-row-10"), cx);
    const line = row("in-doc-10");
    return line && text(line);
  };
  assert.equal(await says("Which look should the menu lose?"), "Its doc asks: Which look should the menu lose?");
  assert.equal(await says("Menu look?"), null, "the same question is said once");
});

test("an answer changed after it was sent stays with its question when the doc is reworded", async () => {
  const q = { key: "k1", id: "10", title: "Menu look", options: [{ letter: "a", label: "three sections", why: "", recommended: true }, { letter: "b", label: "one list", why: "", recommended: false }] };
  const { row, cx } = await answerHQ({ shared: { "tc.docs.needs": needs, "tc.docs.questions": [asking({ questions: [q] })] } });
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
  await settle();
  reopen("10", cx);
  click(row("choice-10-b"), cx);
  host.state.shared["tc.docs.questions"] = [asking({ questions: [{ ...q, key: "k9", title: "Menu look, reworded" }] })];
  click(row("question-row-10"), cx);
  assert.match(text(row("question-row-10")), /10B: one listSend$/);
  assert.ok(row("send-10"));
});

const HOUR = 60;
const activity = (entries, { width = 362, ...state } = {}) => atNoon(async () => {
  const page = await sidebar(width, { terminals: [], agents: [], shared: {}, ...logged(entries), ...state });
  const row = (id) => atNoonNow(() => find(page.draw(), id));
  // The card that resting on a row opens, whose words are only there while the pointer is.
  const rest = (id) => { row(`row-${id}`).handlers.on_hover(true, page.cx); rested(page.side.inbox, page.side.sections); return row(`${id}-inside`); };
  return { ...page, rest, row, ids: () => atNoonNow(() => kids(find(page.draw(), "sheet-agents")).slice(2).map((el) => (el.elementId ? el : kids(el)[0])).flatMap((el) => (el.elementId === "rows-activity-fold" ? kids(kids(el)[0]) : [el])).map((el) => el.elementId)) }; // The last row is inside the 6px it holds.
});
const atNoonNow = (draw) => { const real = Date.now; Date.now = () => NOW; try { return draw(); } finally { Date.now = real; } };

test("a press on a row that opens something takes its card down, which would cover it", async () => {
  const { row, rest, cx } = await open(), doc = needs[1].path;
  for (const button of [`needs-${doc}`, `needs-open-${doc}`]) {
    assert.ok(rest(`needs-${doc}`));
    click(row(button), cx);
    assert.equal(row(`needs-${doc}-inside`), null, button);
  }
  const log = await activity([{ id: "one", by: "nav", minutes: 5 }]);
  assert.ok(log.rest("activity-one"));
  click(log.row("activity-one"), log.cx);
  assert.equal(log.row("activity-one-inside"), null);
  // And one in the card itself.
  const terminals = [{ address: "t3", state: "live", program: claude, name: "nav", created_ms: 2 }], day = [{ id: "one", by: "nav", minutes: 5, report: "2026-12-19-nav.md" }, { id: "two", by: "nav", minutes: 9 }];
  for (const id of ["card-one-by", "card-one-report", "card-one-two"]) {
    const { row, rest, cx } = await activity(day, { terminals });
    click(find(rest("activity-one"), id), cx);
    assert.equal(row("activity-one-inside"), null, id);
  }
});

test("a row of Activity says what shipped, and its card has the last step under it", async () => {
  const { row, rest } = await activity([{ id: "one", by: "nav", minutes: 5, title: "Wait for the session", more: "It no longer flickers.", last: "Two nits are fixed" }]);
  assert.match(text(row("activity-one")), /^Wait for the session/);
  assert.match(text(rest("activity-one")), /It no longer flickers\.Last step: Two nits are fixed/);
});

test("Activity has today with a row for each session, which says how much more it did, and only then", async () => {
  const day = [...[...Array(9)].map((_, i) => ({ id: `e${i}`, by: `agent-${i}`, minutes: 100 - i })), { id: "early", title: "The nav has a test", by: "Nav", minutes: 120 }, { id: "top", title: "The nav waits for the session", by: "nav", kind: "wrong" }];
  const { ids, row } = await activity([{ id: "old", minutes: 40 * HOUR, title: "Two days ago" }, ...day]);
  assert.deepEqual(ids(), ["rule-activity", "section-activity", "activity-row-top", ...[8, 7, 6, 5, 4, 3].map((i) => `activity-row-e${i}`), "activity-more"]);
  assert.equal(text(row("activity-more")), "Show 3 more");
  assert.equal(text(row("section-activity")), "Activity11 todaySee all");
  assert.equal(text(row("activity-top")), "The nav waits for the session+111:59am");
  assert.equal(text(row("activity-e8")), "Work e810:28am");
});

test("a tall sidebar fills its room with Activity, and gives it back once the agents need it, but not under the pointer", async () => {
  const page = await activity([...Array(40)].map((_, i) => ({ id: `e${i}`, by: `agent-${i}`, minutes: 10 + i }))), { sections } = page.side, after = [];
  // Herdr's `cx` is good only for the call it came with.
  const during = (work) => { let over = false; work({ ...page.cx, timer: { after: (_ms, fn) => { if (over) throw new Error("cx is no longer valid"); after.push(fn); } } }); over = true; };
  const rows = () => page.ids().filter((id) => id.startsWith("activity-row-")).length, waits = () => { for (const fn of after.splice(0)) during(fn); };
  const sizes = (above, room) => { Object.assign(page.side, { agentsHeight: above, listHeight: room }); during((cx) => sections.moved(cx, { above, room })); };
  rows(); sizes(300, 1200);
  const tall = rows();
  assert.ok(tall > 20 && tall < 40, `${tall} rows`);
  assert.equal(text(page.row("activity-more")), `Show ${40 - tall} more`);
  sizes(500, 1200); assert.equal(rows(), tall, "on its way");
  sizes(600, 1200); waits(); assert.equal(rows(), tall, "still moving"); sizes(600, 1200);
  sections.cards.over.add("activity-e3"); waits(); sizes(600, 1200); assert.equal(rows(), tall, "under the pointer");
  sections.cards.over.clear(); waits();
  assert.ok(rows() < tall && rows() > 7, `${rows()} rows`);
  sizes(600, 500); waits(); assert.equal(rows(), 7, "a short one keeps its seven");
});

test("rows of Activity that share a time say it once, on the first of them, and each keeps it in its card", async () => {
  const { row, rest } = await activity([...[1, 2, 3].map((i) => ({ id: `e${i}`, by: `agent-${i}`, minutes: 9 })), { id: "last", by: "nav", minutes: 20 }]);
  assert.deepEqual(["e1", "e2", "e3", "last"].map((id) => text(row(`activity-${id}`)).replace(`Work ${id}`, "")), ["11:51am", "", "", "11:40am"]);
  assert.match(text(rest("activity-e3")), /11:51am/);
});

test("a cut title in Activity ends one gap before its time, which is only as wide as it is", async () => {
  const { row } = await activity([{ id: "long", by: "nav", minutes: 5, title: "The nav waits for the session before it draws any of its links on the page" }]), time = findAll(row("activity-long"), (el) => text(el) === "11:55am")[0];
  assert.deepEqual([style(time, "w"), style(time, "ml")], [undefined, undefined]);
});

test("a busy day's Activity shows its newest seven until it's asked for the rest, and starts short again the next day", async () => {
  const day = (n) => [...Array(n)].map((_, i) => ({ id: `e${i}`, by: `agent-${i}`, minutes: 10 + i })), joined = (page, id) => findAll(page.row(id), (el) => style(el, "w") === 1).length;
  const eight = await activity(day(8));
  assert.deepEqual([eight.ids().length, eight.row("activity-more")], [2 + 8, null], "never just one away");
  const { ids, row, cx, ...page } = await activity(day(12)), rows = () => ids().filter((id) => id.startsWith("activity-row-")).length;
  assert.deepEqual([rows(), text(row("activity-more"))], [7, "Show 5 more"]);
  // The line between the icons ends at the last one that shows.
  const ends = (id) => joined({ row }, `activity-${id}`);
  assert.deepEqual([ends("e0"), ends("e5"), ends("e6")], [1, 1, 0]);
  atNoonNow(() => click(find(page.draw(), "activity-more"), cx));
  assert.deepEqual([rows(), text(row("activity-more")), ends("e6"), ends("e11")], [12, "Show fewer", 1, 0]);
  atNoonNow(() => click(find(page.draw(), "activity-more"), cx));
  assert.equal(rows(), 7);
  atNoonNow(() => click(find(page.draw(), "activity-more"), cx));
  const { sections } = page.side, DAY = 24 * HOUR * 60_000, real = Date.now;
  sections.log.entries = sections.log.entries.map((entry) => ({ ...entry, at: new Date(new Date(entry.at).getTime() + DAY).toISOString() }));
  try { Date.now = () => NOW + DAY; assert.equal(text(find(page.draw(), "activity-more")), "Show 5 more", "the next day's twelve"); } finally { Date.now = real; }
});

test("the button under Activity counts what the heading does, so the two add up", async () => {
  const { row } = await activity([...Array(20)].map((_, i) => ({ id: `e${i}`, by: `agent-${i % 10}`, minutes: 10 + i })));
  assert.match(text(row("section-activity")), /^Activity20 today/);
  assert.equal(text(row("activity-more")), "Show 6 more", "three sessions with two each, under seven with two each");
});

test("two entries with no session known stay apart, and before today has anything the last three show", async () => {
  const { ids } = await activity([{ id: "a" }, { id: "b" }]);
  assert.equal(ids().length, 4);
  const early = await activity([1, 2, 3, 4].map((n) => ({ id: `e${n}`, by: "nav", minutes: (30 + n) * HOUR })));
  assert.deepEqual(early.ids(), ["rule-activity", "section-activity", "activity-row-e1", "activity-row-e2", "activity-row-e3"]);
  assert.equal(text(early.row("section-activity")), "ActivitySee all");
});

test("a session's card lists what else it did today, and a click there opens that one", async () => {
  const page = await activity([...Array(9)].map((_, i) => ({ id: `e${i}`, by: "nav", title: `Step ${i}`, minutes: i + 1 }))), card = page.rest("activity-e0");
  assert.match(text(card), /Earlier todayStep 111:58am.*Step 611:53amand 2 more in Activity$/);
  click(find(card, "card-e0-e3"), page.cx);
  assert.deepEqual(host.ran.at(-1), ["tc-docs.activity=e3", undefined]);
});

test("with nothing in the log there is no section, and its first entry brings one without a click", async () => {
  const home = tempFolder("side-test-"), naps = [], saves = [];
  let there = false;
  const { row } = await activity([], { ...logged([], home), watchFolder: () => (there ? new Promise((resolve) => saves.push(resolve)) : Promise.reject(new Error("no folder"))) });
  assert.equal(row("section-activity"), null);

  const { ActivityLog } = await loadMod("../shared/activity-view.js"), log = new ActivityLog(7);
  // It reads real files, which a busy computer can take a while over.
  const until = async (there) => { for (let i = 0; i < 500 && !there(); i++) await new Promise((resolve) => setTimeout(resolve, 10)); assert.ok(there(), String(there)); };
  log.watch({ notify() {}, sleep: (ms) => new Promise((resolve) => naps.push([ms, resolve])) });
  await until(() => naps.length);
  assert.ok(naps[0][0] <= 5000, "a first entry shows within about five seconds");
  there = true; logged([{ id: "a" }], home);
  naps.shift()[1](); await until(() => log.entries.length);
  assert.deepEqual(log.entries.map((entry) => entry.id), ["a"]);
  logged([{ id: "b", minutes: 0 }, { id: "a", title: "More of it", minutes: 0 }], home);
  saves.at(-1)(); await until(() => naps.length); naps.shift()[1](); await until(() => log.entries.length > 1);
  assert.deepEqual(log.entries.map((entry) => entry.title).sort(), ["More of it", "Work b"], "and every one after it");
});

test("a click opens the entry on the Docs page, its card's name goes to its session while it's live, and See all opens the page", async () => {
  const sessions = [{ address: "t2", state: "live", program: claude, name: "nav", created_ms: 1 }, { address: "t3", state: "live", program: claude, name: "nav", created_ms: 2 }];
  const { row, rest, cx } = await activity([{ id: "a", by: "nav" }, { id: "b", by: "gone" }, { id: "c", repo: "app" }], { terminals: sessions, agents: [{ address: "t3", pane: "p3" }] });
  for (const el of [row("activity-a"), find(rest("activity-a"), "card-a-by"), row("activity-all")]) click(el, cx);
  assert.deepEqual(host.ran, [["tc-docs.activity=a", undefined], ["pane.focus", { pane: "p3" }], ["tc-docs.activity", undefined]]);
  assert.equal(find(rest("activity-b"), "card-b-by").handlers?.on_click, undefined, "a session that has closed has nowhere to go");
  assert.match(text(find(rest("activity-c"), "card-c-by")), /in app$/, "with no session known, the repo says whose it is");
});

test("See all shows only while the pointer is on its heading, and a press on it doesn't fold the section", async () => {
  const { row, cx } = await activity([{ id: "a", by: "nav" }]), shows = () => style(row("activity-all"), "opacity"), over = (id, on) => find(row("section-activity"), id).handlers.on_hover(on, cx);
  assert.equal(shows(), 0);
  over("section-activity-lit", true);
  assert.equal(shows(), 1);
  over("activity-all-lit", true);
  assert.equal(shows(), 1, "on the link, the pointer is still on the heading");
  let stopped = false;
  row("activity-all").handlers.on_click({}, { ...cx, stop_propagation() { stopped = true; } });
  assert.deepEqual([stopped, Boolean(row("activity-a"))], [true, true]);
  over("activity-all-lit", false); over("section-activity-lit", false);
  assert.equal(shows(), 0);
});

test("a doc's link has its folder's name too when its own is one word", async () => {
  const { linkName } = await loadMod("../shared/activity-view.js");
  assert.deepEqual(["~/docs/nav/plan.md", "~/docs/nav/nav-plan.md", "~/docs/nav/before.png", "https://a.test/nav/plan.md"].map(linkName), ["nav/plan", "nav-plan", "before.png", "a.test"]);
});

test("a failed run links each of its runs, and what shipped has one quiet link to its last commit after its docs", async () => {
  const { linksOf } = await loadMod("../shared/activity-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme()), run = (n) => `https://github.com/me/app/actions/runs/${n}`, commit = (n) => `https://github.com/me/app/commit/abc123${n}def`;
  const names = (entry) => linksOf(t, "x", entry).map(seen);
  assert.equal(linksOf(t, "x", { kind: "wrong", links: [commit(1), run(1), run(2), run(3)] }).length, 3);
  assert.equal(linksOf(t, "x", { kind: "shipped", links: ["a", "b", "c", "d"].map((name) => `https://${name}.test/`) }).length, 4);
  assert.deepEqual(names({ kind: "shipped", links: [commit(1), run(1), "https://a.test/", commit(2)] }), ["a.test", "abc1232"]);
});

test("an entry goes to its session while that runs, before the faint link to its commit", async () => {
  const { linksOf } = await loadMod("../shared/activity-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme()), commit = "https://github.com/me/app/commit/abc1231def", did = [];
  host.reset({ terminals: [{ address: "t9" }], panes: [] });
  const drawn = (entry, address) => linksOf(t, "x", entry, address, () => did.push("left")), entry = { kind: "shipped", links: ["https://a.test/", commit] };
  assert.deepEqual(drawn(entry, "t9").map(seen), ["a.test", "Go to session", "abc1231"]);
  assert.deepEqual(drawn(entry, null).map(seen), ["a.test", "abc1231"], "and nowhere once it has closed");
  assert.deepEqual(drawn({ kind: "wrong", links: [commit] }, "t9").map(seen), ["abc1231", "Go to session"], "where the run is what to look at");
  click(find(drawn(entry, "t9")[1], "x-session"), { notify() {}, stop_propagation() {} });
  assert.deepEqual([did, host.ran], [["left"], [["terminal.peek", { terminal: "t9" }]]]);
});

test("the card has the news in short, who and when, what it means, its links, and a line to paste to a session", async () => {
  const title = "A long title that runs well past the two lines a row of the sidebar has for it, so only the card can say all of it", home = tempFolder("side-test-");
  const entry = { id: "a", title, by: "nav", more: "First part.\nSecond part.", report: "2026-12-19-a.md", links: ["https://github.com/me/app/pull/12", "https://github.com/me/app/commit/abc1234def", "https://github.com/me/app/actions/runs/9", `${home.replaceAll("\\", "/")}/docs/nav/nav-plan.md`, "https://five.test/x"] };
  // From before today, with nothing today.
  const yesterday = await activity([{ id: "b", title: "Short", minutes: 30 * HOUR, more: "Why.", links: ["https://www.a.test/x"] }]), old = yesterday.rest("activity-b");
  const { rest, cx } = await activity([], logged([entry], home));
  const card = () => rest("activity-a");
  layOut(card(), cx); layOut(old, yesterday.cx);
  assert.equal(seen(card()), "A long title that runs well past the two lines a row of the sidebar has for itShipped 11:59am by navOnly the card can say all of itOpen the report#12nav-planfive.testabc1234");
  assert.match(seen(old), /^ShortShipped yesterday at 6:00amWhy\.a\.test$/);
  const copied = []; cx.open_url = (url) => copied.push(["open", url]); cx.write_to_clipboard = (words) => copied.push(["copy", words]);
  for (const id of ["card-a-link-0", "card-a-link-1", "card-a-report", "card-a-copy"]) click(find(card(), id), cx);
  click(find(yesterday.rest("activity-b"), "card-b-copy"), cx);
  const day = new Date(NOW), before = new Date(NOW - 30 * 3600_000), short = (d) => `${d.getMonth() + 1}/${d.getDate()}`, base = home.replaceAll("\\", "/");
  assert.deepEqual(copied, [["open", entry.links[0]], ["copy", `About "${title}" (${short(day)}, 11:59am), full report: ${base}/.local/state/activity/reports/2026-12-19-a.md.`], ["copy", `About "Short" (${short(before)}, 6:00am): Why. https://www.a.test/x`]]);
  assert.deepEqual(host.ran, [[`tc-docs.read=${entry.links[3]}`, undefined], ["tc-docs.report=a", undefined]]);
});

test("a card says what its report says once that's read, and doesn't change while it's open", async () => {
  const home = tempFolder("side-test-").replaceAll("\\", "/"), reports = `${home}/.local/state/activity/reports`;
  mkdirSync(reports, { recursive: true });
  writeFileSync(`${reports}/2026-12-19-a.md`, "The menu keeps its place.\n\n- **Rows** stay where they are.\n- **Groups** fold.\n");
  const page = await activity([], logged([{ id: "a", by: "nav", title: "The menu keeps its place", report: "2026-12-19-a.md" }, { id: "d", by: "slow", title: "A slow one", report: "2026-12-19-d.md" }], home)), { gists } = page.side.sections;
  page.row("activity-a"); for (let i = 0; i < 400 && gists.asked.size; i++) await new Promise((done) => setTimeout(done, 5));
  assert.match(seen(page.rest("activity-a")), /^The menu keeps its placeShipped 11:59am by nav\*\*Rows\*\* stay where they are\*\*Groups\*\* foldOpen the report$/);
  assert.match(seen(page.rest("activity-d")), /^A slow one/, "its own words where the report is gone");
  // One that lands while the card is up waits for the next one.
  const was = gists.known.get("d");
  const before = seen(page.rest("activity-d"));
  gists.known.set("d", { ...was, gist: { ...was.gist, title: "Something else happened" } });
  assert.equal(seen(page.row("activity-d-inside")), before);
});

test("a row has the same short headline as its card, there before its report is, and one the log cut short gets the rest", async () => {
  const home = tempFolder("side-test-").replaceAll("\\", "/"), reports = `${home}/.local/state/activity/reports`, long = "The list of everything your sessions did last week keeps its place while";
  mkdirSync(reports, { recursive: true });
  writeFileSync(`${reports}/2026-12-19-c.md`, `${long} more comes in.`);
  const page = await activity([], logged([{ id: "b", by: "one", title: "The two-tabs fix is live on this PC: 2b2e530b is on main, and ./install.sh finished", more: "Why.", report: "2026-12-19-b.md" }, { id: "c", by: "two", title: `${long}…`, report: "2026-12-19-c.md" }, { id: "d", by: "three", kind: "decided", title: "95b: Yes, and it's live: as drawn" }], home)), { gists } = page.side.sections;
  const says = (id) => seen(page.row(`row-activity-${id}`));
  assert.match(says("b"), /^The two-tabs fix is live(?! on)/); assert.ok(says("c").startsWith(`${long}…`));
  for (let i = 0; i < 400 && gists.asked.size; i++) await new Promise((done) => setTimeout(done, 5));
  assert.ok(says("c").startsWith(`${long} more comes in`)); assert.match(says("d"), /^95B: Yes, and it's live: as drawn/, "a decision keeps its own words");
  assert.match(seen(page.rest("activity-b")), /^The two-tabs fix is liveShipped/);
});

test("an entry with no report has every line of its own under its title, but one that is the title again", async () => {
  const { gistLines } = await loadMod("../shared/gist-view.js"), { gistOf } = await loadMod("../shared/gist.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme());
  const under = (title, more) => gistLines(t, "x", gistOf({ kind: "shipped", title, more }), { room: 300, past: title }).map(seen);
  assert.deepEqual(under("The printer in the office works again for everyone", "The printer in the office works again for everyone but Sam, who has to restart first."), ["The printer in the office works again for everyone but Sam, who has to restart first."]);
  assert.deepEqual(under("Nothing prints now", "No\nNothing prints now."), ["No"]);
});

test("a report Herdr cuts off on the way is tried again, and never holds up the others", async () => {
  const { Gists } = await loadMod("../shared/gist-view.js"), read = [], real = Date.now; let now = NOW, stuck = true;
  const gists = new Gists({ read: (entry) => { read.push(entry.id); return entry.id === "a" && stuck ? new Promise(() => {}) : Promise.resolve(`${entry.id} is what it says.`); }, find: async () => null });
  const cx = { spawn: (fn) => { fn(cx); }, timer: { after() {} }, sleep: () => new Promise((done) => setImmediate(done)), notify() {} }, turns = async () => { for (let i = 0; i < 40; i++) await new Promise((done) => setImmediate(done)); };
  const all = ["a", "b", "c"].map((id) => ({ id, kind: "shipped", title: `Own ${id}`, more: "", report: `${id}.md`, at: NOW - 3600_000 }));
  Date.now = () => now;
  try {
    gists.watch(cx); gists.want(all); await turns();
    assert.deepEqual(all.map((entry) => gists.of(entry).title), ["Own a", "b is what it says", "c is what it says"]);
    gists.want(all); await turns(); assert.equal(read.length, 3, "not while it may still come");
    assert.equal(gists.ready(all[0]), false); now += 1000; assert.equal(gists.ready(all[0]), true, "a view waits a second at most");
    now += 31_000; stuck = false; gists.want(all); await turns();
    assert.equal(gists.of(all[0]).title, "a is what it says"); assert.deepEqual(read, ["a", "b", "c", "a"]);
  } finally { Date.now = real; }
});

test("a card whose report is written over says the new one", async () => {
  const home = tempFolder("side-test-").replaceAll("\\", "/"), reports = `${home}/.local/state/activity/reports`, file = `${reports}/2026-12-19-a.md`;
  mkdirSync(reports, { recursive: true }); writeFileSync(file, "The first thing works.");
  const page = await activity([], logged([{ id: "a", by: "nav", report: "2026-12-19-a.md" }], home)), { gists } = page.side.sections, read = async () => { for (let i = 0; i < 400 && gists.asked.size; i++) await new Promise((done) => setTimeout(done, 5)); };
  const entry = { id: "a", kind: "shipped", title: "T", more: "", by: "nav", report: "2026-12-19-a.md", at: NOW };
  gists.want([entry]); await read(); assert.equal(gists.of(entry).title, "The first thing works");
  writeFileSync(file, "The second thing works.");
  const next = { ...entry, at: NOW + 1000 }; gists.want([next]);
  assert.equal(gists.of(next).title, "The first thing works", "until the new one is read");
  await read(); assert.equal(gists.of(next).title, "The second thing works");
});

test("each kind has its own color, and what went wrong is neither the red of what needs you nor the yellow of work", async () => {
  const { row } = await activity(["shipped", "decided", "wrong", "read"].map((kind) => ({ id: kind, kind }))), t = theme();
  const color = (kind) => style(findAll(row(`activity-${kind}`), (el) => el.kind === "svg")[0], "text_color");
  assert.deepEqual(["shipped", "decided", "read"].map(color), [t.finished, t.decided, t.unread]);
  assert.equal(new Set([color("wrong"), t.needs, t.ansi1, t.ansi3, t.needs_words]).size, 5);
});

test("an entry's card has its agent's picture on top, one saved near when it finished, and draws it anew each time", async () => {
  const home = tempFolder("side-test-").replaceAll("\\", "/"), reports = `${home}/.local/state/activity/reports`, card = (folder, minutes) => { mkdirSync(`${home}/docs/${folder}/card`, { recursive: true }); for (const size of ["small", "big"]) writeFileSync(`${home}/docs/${folder}/card/dark-${size}.png`, `${folder} ${size}`); writeFileSync(`${home}/docs/${folder}/card/card.json`, JSON.stringify({ at: NOW - minutes * 60_000, light: false, big: [796, 290], small: [384, 304] })); };
  mkdirSync(reports, { recursive: true });
  card("nav", 30); card("old", 3 * 24 * 60); card("slow", -60);
  for (const id of ["a", "b", "c"]) writeFileSync(`${reports}/2026-12-19-${id}.md`, "The menu keeps its place.\n\n- **Rows** stay where they are.\n- **Groups** fold.\n");
  const page = await activity([], { ...logged([{ id: "a", by: "nav", report: "2026-12-19-a.md" }, { id: "b", by: "old", report: "2026-12-19-b.md" }, { id: "c", by: "", report: "2026-12-19-c.md" }, { id: "d", by: "slow", title: "A slow one", report: "2026-12-19-d.md" }], home), appHome: `${home}/app` });
  const { gists } = page.side.sections, heads = (id) => findAll(page.rest(id), (n) => n.kind === "image").length;
  page.row("activity-a"); for (let i = 0; i < 400 && gists.asked.size; i++) await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual(["activity-a", "activity-b", "activity-c", "activity-d"].map(heads), [1, 0, 0, 0], "a picture saved days before, or well after, is of other work");
  page.rest("activity-a"); const [once, again] = [0, 1].map(() => findAll(page.row("activity-a-inside"), (n) => n.kind === "image")[0]);
  assert.ok(once && again && once !== again, "Herdr takes an element only once, so an open card's picture is a new one in each draw");
});

test("on the narrowest sidebar the heading keeps the bare count and See all, and folded only the count", async () => {
  const { row, cx } = await activity([{ id: "a", title: "Hi", by: "nav" }, { id: "b", title: "Hi", by: "calendar-survey" }], { width: 160 });
  assert.equal(text(row("activity-a")), "Hi", "with no room for both, the words win over the time");
  assert.equal(text(row("section-activity")), "Activity2See all");
  const shown = () => ["activity-today", "activity-all"].map((id) => style(row(id), "opacity"));
  assert.deepEqual(shown(), [1, 0]);
  find(row("section-activity"), "section-activity-lit").handlers.on_hover(true, cx);
  assert.deepEqual(shown(), [0, 1], "one spot for both, so the name keeps its room");
  click(row("section-activity"), cx);
  assert.equal(text(row("section-activity")), "Activity2");
  cx.after.splice(0).forEach((fn) => fn(cx));
  assert.equal(row("activity-a"), null);
});

test("how long it took is drawn to scale, and says the wait only where cutting it would show", async () => {
  const { tookLine } = await loadMod("../shared/took-view.js"), { dress } = await loadMod("../shared/look.js"), time = (hour, minute = 0, day = 19) => ({ at: new Date(2026, 11, day, hour, minute).getTime(), by: "push" });
  const draw = (took) => tookLine(dress(theme()), "x", { took }, 308)[0], widths = (el) => findAll(el, (n) => style(n, "h") === 2).map((n) => style(n, "w"));
  const half = draw({ started: time(9), ready: time(11), live: time(13) }), [built, waited] = widths(half);
  assert.ok(Math.abs(built - waited) <= 1, `${built} and ${waited}`);
  assert.equal(seen(half), "9:00amLive in 4h, partly waiting1:00pm");
  assert.equal(seen(draw({ started: time(9), ready: time(12, 55), live: time(13) })), "9:00amLive in 4h1:00pm");
  assert.match(seen(draw({ asked: time(23, 0, 18), started: time(0, 30), live: time(1) })), /^Fri 11:00pmLive in 2h, mostly waiting1:00am$/, "one from the day before says which");
  assert.equal(seen(draw({ started: time(19, 28), ready: time(21, 53), live: time(23, 13) })), "7:28pm3h 45m, partly waiting11:13pm", "where there's no room for all of it the wait stays");
  const seconds = { started: { ...time(9), at: time(9).at + 50_000 }, live: { ...time(9, 3), at: time(9, 3).at + 10_000 } };
  assert.equal(seen(draw(seconds)), "9:00amLive in 3m9:03am", "what you'd count between the two");
  const own = { background: "#101010", foreground: "#f0f0f0", muted: "#a0a0a0", finished: "#80a030" }, t = dress(new Proxy(own, { get: (all, name) => all[name] ?? "#707070" })), colors = (took) => findAll(tookLine(t, "x", { took }, 308)[0], (n) => style(n, "h") === 2).map((n) => style(n, "bg"));
  const [green, gray] = colors({ started: time(9), ready: time(11), live: time(13) }), short = colors({ started: time(9), ready: time(12, 58), live: time(13) }), unknown = colors({ asked: time(9), live: time(13) });
  assert.notEqual(green, gray); assert.deepEqual(short, [green, green], "a wait too short to see is no nick in the line");
  assert.ok(![green, gray].includes(unknown[0]), "and one nobody knows says neither");
});

test("a card always says its kind, and with its line of times names the day only when that isn't today", async () => {
  const { credit } = await loadMod("../shared/activity-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme());
  const at = NOW - 30 * 3600_000, took = { started: { at: at - 3600_000, by: "typed" }, live: { at, by: "push" } };
  assert.match(seen(credit(t, { id: "a", kind: "shipped", by: "nav", at, took }, NOW)), /^Shipped yesterday by\snav$/);
  assert.match(seen(credit(t, { id: "a", kind: "shipped", by: "nav", at: NOW, took }, NOW)), /^Shipped by\snav$/);
  assert.match(seen(credit(t, { id: "a", kind: "shipped", by: "hq", at: NOW, took }, NOW)), /^Shipped by\sHQ$/);
  assert.equal(seen(credit(t, { id: "a", kind: "shipped", repo: "shop", at: NOW, took }, NOW)), "Shipped in shop");
});

test("a doc moved while its answers go from here is marked sent where it went", async () => {
  let finish;
  const doc = asking(), moved = "~/.claude/plans/moved.md";
  const { cx, sections } = await open({ terminals: [], shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] }, hc: () => new Promise((resolve) => { finish = resolve; }) });
  const { answering } = sections, group = () => sections.inbox.answers().groups[0];
  answering.pick(group(), group().asks[0], "a");
  const going = answering.send(group(), cx), answers = host.state.shared["tc.docs.answers"];
  // What the Docs page does when it finds a doc at a new path.
  host.state.shared["tc.docs.answers"] = { ...answers, [moved]: answers[doc.key] };
  finish({ code: 0, stdout: "", stderr: "" });
  await going;
  const kept = host.state.shared["tc.docs.answers"][moved];
  assert.ok(kept.said.k1.sent, "so Docs can't send it again from there");
  assert.equal(kept.sending, null);
});

test("a doc whose session was found only by its name is left to the Docs page, which says who would get the answers", async () => {
  const doc = asking({ to: { address: "t5", name: "fix-sign-in", guessed: true } });
  const { ids } = await open({ terminals: [], shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] } });
  assert.deepEqual(ids(), [...EMPTY, `row-needs-${PICKS}`]);
});

test("a doc Docs couldn't fully read keeps its row when HQ asks none of the questions it could", async () => {
  const doc = asking({ whole: false, questions: [{ ...asking().questions[0], id: "11" }] });
  const { ids } = await open({ shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] } });
  assert.ok(ids().includes(`row-needs-${PICKS}`));
});

// ---- answers typed in chat, and questions sent back

const typedAt = (at, more) => ({ id: "10", key: "board-10", title: "Menu look", pick: "b", says: "one list", note: "", back: false, doc: "", to: "", typed: "t1", at, ...more });

test("an answer typed in chat to HQ's board shows as sent and stops counting, and is taken once", async () => {
  const { sections, row, cx } = await answerHQ(), hear = (list) => sections.answering.hear(list, sections.inbox.answers().groups), open = sections.inbox.answers().open;
  hear([typedAt(5000)]);
  assert.match(went("10"), /Sent 10B: one list/);
  assert.equal(sections.inbox.answers().open, open - 1);
  // Changed here since, so reading the log again must not undo that.
  reopen("10", cx);
  click(row("choice-10-a"), cx);
  click(row("question-row-10"), cx);
  hear([typedAt(5000)]);
  assert.match(text(row("question-row-10")), /10A: three sections/);
});

test("an answer typed in the session that asked is kept where Docs keeps it, and Docs is told", async () => {
  const doc = asking(), { sections, ids } = await answerHQ({ terminals: [], shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] } });
  sections.answering.hear([typedAt(Date.now(), { id: "1", key: "k1", pick: "a", doc: PICKS, to: "t5", typed: "t5" })], []);
  const { pick, sent, asked } = host.state.shared["tc.docs.answers"][doc.key].said.k1;
  assert.deepEqual([pick, Boolean(sent), asked.to], ["a", true, "t5"]);
  assert.deepEqual(host.ran, [[`tc-docs.answered=${PICKS}`, undefined]]);
  assert.ok(!ids().includes(`row-needs-${PICKS}`));
});

test("a letter typed to HQ is kept as the choice it named, when the doc has another choice there", async () => {
  const wait = board.replace("a, pick: three sections / b: one list", "a, pick: wait / b: deploy"), at = Date.now();
  const { sections } = await answerHQ({ files: { [BOARD]: wait, [PICKS]: "# Picks" }, shared: worded("Deploy", "Wait") });
  sections.answering.hear([typedAt(at, { pick: "a", title: "Menu look", says: "wait" })], sections.inbox.answers().groups);
  assert.deepEqual([docsAnswer().pick, docsAnswer().words, docsAnswer().sent], [null, "wait", at]);
  const same = await answerHQ({ files: { [BOARD]: wait, [PICKS]: "# Picks" }, shared: worded("Wait", "Deploy") });
  same.sections.answering.hear([typedAt(at, { pick: "a", title: "Menu look", says: "wait" })], same.sections.inbox.answers().groups);
  assert.equal(docsAnswer().pick, "a");
});

test("a letter typed before HQ changed its question's choices isn't taken for the new choice", async () => {
  const { sections, row } = await answerHQ(), hear = (more) => sections.answering.hear([typedAt(5000, { title: "Menu look", ...more })], sections.inbox.answers().groups);
  hear({ pick: "a", says: "one list" });
  assert.match(text(row("question-row-10")), /nav-menu · Picks$/, "still open");
  hear({ pick: "a", says: "Three sections.", at: 6000 });
  assert.match(went("10"), /Sent 10A: three sections/);
});

test("an answer typed for the question that had this number before leaves the new one open", async () => {
  const { sections } = await answerHQ(), open = sections.inbox.answers().open;
  sections.answering.hear([typedAt(5000, { title: "Delete the menu", says: "one list" })], sections.inbox.answers().groups);
  assert.equal(sections.inbox.answers().open, open);
});

test("an answer typed while HQ isn't there is taken once it is, and only once", async () => {
  const { sections, row, cx, tick } = await answerHQ({ terminals: [] }), list = [typedAt(5000, { title: "Menu look", says: "one list" }), typedAt(5000, { id: "9", key: "board-9", pick: "a", title: "Save the rule", says: "yes" })];
  sections.inbox.heard = list; sections.inbox.hear();
  sections.inbox.hear();
  host.state.terminals = [hq];
  tick();
  assert.match(went("10"), /Sent 10B: one list/);
  assert.match(went("9"), /Sent 9A/);
  reopen("10", cx); for (const id of ["choice-10-a", "question-row-10"]) click(row(id), cx);
  tick(); sections.inbox.hear();
  assert.match(text(row("question-row-10")), /10A: three sections/, "changed here since");
});

test("an answer that waited for its question gives way to a newer one", async () => {
  const { sections, row, tick } = await answerHQ({ terminals: [] });
  sections.inbox.heard = [typedAt(5000, { title: "Menu look", says: "one list" })]; sections.inbox.hear();
  sections.inbox.heard = [...sections.inbox.heard, typedAt(6000, { pick: "a", title: "Menu look", says: "three sections" })]; sections.inbox.hear();
  host.state.terminals = [hq];
  tick(); tick();
  assert.match(went("10"), /Sent 10A: three sections/);
});

test("an answer typed as HQ writes its question is taken once the board is read, and one to a question long gone never is", async () => {
  const said = (at) => typedAt(at, { title: "Menu look", says: "one list" }), gone = board.replace(/- 10.*\n/, "");
  for (const [ago, takes] of [[1000, true], [300_000, false]]) {
    const files = { [BOARD]: gone, [PICKS]: "# Picks" }, { sections, row, cx, tick } = await answerHQ({ files });
    sections.inbox.heard = [said(Date.now() - ago)]; sections.inbox.hear();
    files[BOARD] = board;
    await sections.load(cx);
    tick();
    assert.equal(/Sent 10B/.test(went("10")), takes, `${ago}`);
  }
});

test("an answer the log took late is heard, once, and never over one given after it", async () => {
  const { sections, tick } = await answerHQ({ terminals: [], shared: { "tc.docs.questions": [asking()] } }), said = () => host.state.shared["tc.docs.answers"]?.[asking().key]?.said ?? {};
  const now = Date.now(), one = (at, key, more) => typedAt(now + at, { id: key.slice(1), key, pick: "a", says: "", title: "Q", doc: PICKS, to: "t5", typed: "t5", ...more });
  const hear = (...list) => { sections.inbox.heard = list; sections.inbox.hear(); };
  hear(one(2000, "k2"));
  hear(one(2000, "k2"), one(1000, "k1"), one(1500, "k2", { pick: "b" }));
  assert.deepEqual([said().k1?.pick, said().k2.pick, said().k2.sent], ["a", "a", now + 2000]);
  host.state.shared["tc.docs.answers"] = {}; // Asked afresh.
  hear(one(2000, "k2")); hear(one(2000, "k2"), one(1000, "k1"), one(1500, "k2", { pick: "b" })); tick();
  assert.deepEqual(said(), {}, "none is heard again, though the log was read in part once");
});

test("what was heard before the names were kept isn't heard again", async () => {
  const { sections } = await answerHQ({ terminals: [], shared: { "tc.docs.questions": [asking()], "tc.side.heard": 2000 } });
  sections.inbox.heard = [typedAt(1000, { id: "1", key: "k1", pick: "a", title: "Q", doc: PICKS, to: "t5", typed: "t5" })]; sections.inbox.hear();
  assert.deepEqual(host.state.shared["tc.docs.answers"] ?? {}, {});
});

test("the newest answer stands here too: one sent from Docs for the question in new words, and one read late", async () => {
  const start = async () => {
    const page = await answerHQ({ shared: worded("three sections", "one list") });
    for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(page.row(id), page.cx);
    await settle(); page.tick();
    return [page, host.state.shared["tc.docs.answers"][asking().key].said.k1, host.state.shared["tc.docs.questions"][0]];
  };
  let [page, was, doc] = await start();
  host.state.shared["tc.docs.questions"] = [{ ...doc, questions: [{ ...doc.questions[0], key: "k9", title: "The menu look?" }] }];
  host.state.shared["tc.docs.answers"] = { [doc.key]: { said: { k1: was, k9: { ...was, pick: "b", sent: was.sent + 500 } } } };
  page.tick(); page.tick();
  assert.match(went("10"), /Sent 10B/);

  [page, was, doc] = await start();
  host.state.shared["tc.docs.answers"] = { [doc.key]: { said: { k1: { pick: "b", note: "", corrects: { sent: was.sent, note: "" }, asked: was.asked } } } };
  page.sections.answering.hear([typedAt(was.sent - 5000, { pick: "a", title: "Menu look", says: "three sections" })], page.sections.inbox.answers().groups);
  const now = host.state.shared["tc.docs.answers"][doc.key].said.k1;
  assert.deepEqual([now.pick, now.sent ?? null], ["b", null], "a correction begun in Docs since");
});

test("an answer waiting for HQ outlives a read of the log that misses it, and an old one is never heard twice", async () => {
  const files = { [BOARD]: "## Needs you\n", [PICKS]: "# Picks" }, page = await answerHQ({ files }), { sections } = page, now = Date.now(), hear = (...list) => { sections.inbox.heard = list; sections.inbox.hear(); };
  const other = typedAt(now - 9000, { id: "7", key: "k7", doc: "/x.md" });
  hear(other, typedAt(now - 1000));
  hear(other); // Another window's, a moment older.
  files[BOARD] = board; await sections.load(page.cx);
  hear(other, typedAt(now - 1000));
  assert.match(went("10"), /Sent 10B/);

  const old = typedAt(now - 5 * 86_400_000, { id: "1", key: "k1", pick: "a", title: "Q", doc: PICKS, to: "t5", typed: "t5" });
  hear(old); hear();
  host.state.shared["tc.docs.answers"] = {}; // Asked afresh.
  hear(old);
  assert.equal(host.state.shared["tc.docs.answers"][asking().key], undefined);
});

test("a note HQ got with an answer counts as gone, though another was typed in chat meanwhile", async () => {
  let finish;
  const page = await answerHQ({ shared: worded("three sections", "one list"), hc: () => new Promise((resolve) => { finish = resolve; }) }), ask = () => page.sections.inbox.answers().groups[0].asks.find((one) => one.id === "10"), { answering } = page.sections;
  click(page.row("question-row-10"), page.cx); click(page.row("choice-10-a"), page.cx);
  answering.keep(ask(), { ...answering.answer(ask()), note: "Until March" });
  click(page.row("send-10"), page.cx);
  answering.hear([typedAt(Date.now() + 5, { title: "Menu look" })], page.sections.inbox.answers().groups);
  finish({ code: 0, stdout: "", stderr: "" }); await settle();
  assert.deepEqual([docsAnswer().pick, docsAnswer().note, Boolean(docsAnswer().sent)], ["b", "Until March", true]);
});

test("what went to HQ stands over an answer typed before it and heard while it was going", async () => {
  let finish;
  const page = await answerHQ({ shared: worded("three sections", "one list"), hc: () => new Promise((resolve) => { finish = resolve; }) });
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(page.row(id), page.cx);
  page.sections.answering.hear([typedAt(Date.now() - 60_000, { title: "Menu look" })], page.sections.inbox.answers().groups);
  assert.equal(docsAnswer().pick, "b");
  finish({ code: 0, stdout: "", stderr: "" }); await settle();
  assert.deepEqual([docsAnswer().pick, Boolean(docsAnswer().sent)], ["a", true]);
});

test("an answer that waited for HQ leaves a newer one alone, though that was changed since", async () => {
  const { sections, row, tick } = await answerHQ({ terminals: [] });
  sections.inbox.heard = [typedAt(5000), typedAt(6000, { id: "1", key: "k1", pick: "a", says: "", title: "Where does sign-in go?", doc: PICKS, to: "t5", typed: "t5" })];
  sections.inbox.hear();
  host.state.terminals = [hq];
  const ask = sections.inbox.answers().groups[0].asks.find((one) => one.id === "10");
  sections.answering.keep(ask, { pick: "a", note: "", sent: null, was: { pick: "b", sent: 5500 } });
  tick();
  assert.match(text(row("question-row-10")), /Your pick 10A/);
  assert.equal(host.state.shared["tc.side.heard"], 6000, "what came after it isn't heard again");
  assert.deepEqual(host.state.shared["tc.side.unheard"], []);
  host.state.shared["tc.side.unheard"] = ["1 board-9"]; sections.inbox.hear();
  assert.deepEqual(host.state.shared["tc.side.unheard"], [], "one that's no longer in the log is let go");
});

test("an answer that waited for HQ keeps a note written meanwhile, which still has to go", async () => {
  const { sections, tick } = await answerHQ({ terminals: [], shared: worded("Three sections", "One list") });
  sections.inbox.heard = [typedAt(5000)]; sections.inbox.hear();
  host.state.shared["tc.docs.answers"] = { [asking().key]: { said: { k1: { pick: null, note: "only on weekdays" } } } };
  host.state.terminals = [hq];
  tick();
  assert.deepEqual([docsAnswer().pick, docsAnswer().note, docsAnswer().sent, docsAnswer().was.sent], ["b", "only on weekdays", null, 5000]);
});

test("an answer typed in chat leaves a note still to send in Docs, unless it says the same or that note went before", async () => {
  const doc = asking(), hear = async (kept, more = {}) => {
    const { sections } = await answerHQ({ terminals: [], shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said: { k1: kept } } } } });
    sections.answering.hear([typedAt(9000, { id: "1", key: "k1", pick: "a", doc: PICKS, to: "t5", typed: "t5", ...more })], []);
    const { pick, note, sent, was } = host.state.shared["tc.docs.answers"][doc.key].said.k1;
    return [pick, note, sent, was?.sent ?? null];
  };
  assert.deepEqual(await hear({ pick: null, note: "Keep until March" }), ["a", "Keep until March", null, 9000], "the pick went, and the note still has to");
  assert.deepEqual(await hear({ pick: "b", note: "" }), ["a", "", 9000, null], "a pick gives way to the later one");
  assert.deepEqual(await hear({ pick: null, note: "Keep until March" }, { note: "Keep until March" }), ["a", "Keep until March", 9000, null]);
  assert.deepEqual(await hear({ pick: "b", note: "Until March", was: { pick: "a", note: "Until March", sent: 5000 } }, { pick: "b" }), ["b", "", 9000, null], "told already, with the answer it corrects");
  assert.deepEqual(await hear({ pick: "b", note: "Until March", corrects: { sent: 5000, note: "Until March" } }, { pick: "b" }), ["b", "", 9000, null], "or with the one opened again in Docs");
});

test("a second answer typed in chat leaves no words of the first beside it", async () => {
  const wait = board.replace("a, pick: three sections / b: one list", "a, pick: wait / b: deploy"), { sections } = await answerHQ({ files: { [BOARD]: wait, [PICKS]: "# Picks" }, shared: worded("Hold", "Deploy") });
  const hear = (...said) => sections.answering.hear(said, sections.inbox.answers().groups);
  hear(typedAt(5000, { pick: "a", says: "wait" }));
  assert.equal(docsAnswer().words, "wait");
  hear(typedAt(6000, { pick: "b", says: "deploy" }));
  assert.deepEqual([docsAnswer().pick, docsAnswer().words], ["b", null]);
});

test("a question of only common words is answered from chat too", async () => {
  const { sections, row } = await answerHQ({ files: { [BOARD]: board.replace("menu look", "should we go?"), [PICKS]: "# Picks" } });
  sections.answering.hear([typedAt(5000, { title: "Should we go?" })], sections.inbox.answers().groups);
  assert.match(went("10"), /Sent 10B/);
});

test("answers sent from Docs or here aren't taken a second time from the log", async () => {
  const { sections } = await answerHQ({ terminals: [], shared: { "tc.docs.questions": [asking()] } });
  sections.answering.hear([typedAt(Date.now(), { key: "k1", doc: PICKS, typed: "" })], []);
  assert.equal(host.state.shared["tc.docs.answers"], undefined);
});

test("a question sent back to HQ is off the count, on its worker's row, and back once that worker stops with the same choices", async () => {
  const at = Date.now(), real = Date.now, menu = { address: "t2", state: "live", name: "nav-menu", parent: "t1", program: claude, status: "working", report: { msg: "Drawing three more" } };
  const { sections, row } = await answerHQ({ terminals: [{ ...hq, status: "working" }, menu], agents: [{ address: "t1", pane: "p1", status: "working", program: claude }], localStorage: { "idle.open": "true" } }), groups = () => sections.inbox.answers().groups, open = sections.inbox.answers().open;
  sections.answering.hear([typedAt(at, { pick: "", note: "Show more", back: true })], groups());
  assert.equal(sections.inbox.answers().open, open - 1);
  const { AgentList } = await loadMod("tc-side/agents.js"), list = new AgentList({ timer: { every() {} } }, false), status = () => text(find({ children: list.rows(theme()) }, "status-t2"));
  assert.equal(status(), "Reworking question 10 · Drawing three more");
  try {
    // HQ waits as long as any worker does, so it's the worker's own rest that counts.
    const look = (minutes) => { Date.now = () => at + minutes * 60_000; sections.answering.follow(groups()); };
    look(1);
    host.state.terminals = [{ ...hq, status: "working" }, { ...menu, status: "idle" }];
    look(2);
    assert.equal(sections.inbox.answers().open, open - 1);
    look(3);
  } finally { Date.now = real; }
  assert.equal(sections.inbox.answers().open, open);
  assert.match(text(row("question-row-10")), /nav-menu · Stopped with the same choices/);
  assert.equal(status(), "Drawing three more");
});

test("a question HQ words another way keeps what was sent, and one with other choices is asked again", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, { sections, row, cx } = await answerHQ({ files });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  files[BOARD] = board.replace("menu look", "the *menu* look");
  await sections.load(cx);
  assert.match(went("10"), /The \*menu\* look.*Sent 10B/);
  files[BOARD] = files[BOARD].replace("one list", "two lists");
  await sections.load(cx);
  assert.doesNotMatch(text(row("question-row-10")), /Sent/);
});

test("a question HQ turns into its opposite is asked again, on its board alone or with a doc that still has the old one", async () => {
  const says = (words) => board.replace("menu look (a, pick: three sections / b: one list)", `${words} (a, pick: yes / b: no)`);
  for (const shared of [{ "tc.docs.needs": [] }, worded("yes", "no")]) {
    const files = { [BOARD]: says("enable public file sharing"), [PICKS]: "# Picks" }, { sections, row, cx } = await answerHQ({ files, shared });
    for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
    await settle();
    sections.answering.link(sections.inbox.answers().groups);
    files[BOARD] = says("enable the public file sharing");
    await sections.load(cx);
    assert.match(went("10"), /Sent 10A/, "the same question");
    sections.answering.link(sections.inbox.answers().groups);
    files[BOARD] = says("disable public file sharing");
    await sections.load(cx);
    assert.doesNotMatch(text(row("question-row-10")), /Sent/);
    assert.ok(sections.inbox.answers().waiting.some((ask) => ask.id === "10"));
    const kept = () => host.state.shared["tc.docs.answers"]?.[asking().key], old = shared["tc.docs.questions"] && docsAnswer();
    for (const id of ["question-row-10", "choice-10-b", "send-10"]) if (id !== "question-row-10" || !row("choice-10-b")) click(row(id), cx);
    await settle();
    assert.match(went("10"), /Sent 10B/);
    if (old) assert.deepEqual([docsAnswer(), kept().early], [old, undefined], "the doc's old question keeps its own answer");
  }
});

test("a question HQ turned around stays asked, whatever HQ or the doc does to it next, until it's answered", async () => {
  const line = (words, choices = "a, pick: yes / b: no") => board.replace("menu look (a, pick: three sections / b: one list)", `${words} (${choices})`);
  const start = async (shared = worded("yes", "no", asking().questions[0].title)) => {
    const files = { [BOARD]: line("enable public file sharing"), [PICKS]: "# Picks" }, page = await answerHQ({ files, shared });
    for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(page.row(id), page.cx);
    await settle(); page.tick();
    const save = async (words) => { files[BOARD] = words; await page.sections.load(page.cx); page.tick(); return page.row("question-row-10") ? /Sent/.test(text(page.row("question-row-10"))) : Boolean(went("10")); };
    return { ...page, save };
  };
  const edited = await start();
  assert.equal(await edited.save(line("disable public file sharing")), false);
  assert.equal(await edited.save(line("disable the public file sharing")), false, "one more small edit");
  assert.equal(await edited.save(line("disable the public file sharing", "a, pick: yes, today / b: no")), false);

  assert.equal(await (await start()).save(line("enable public file sharing", "a, pick: no / b: yes")), false, "its choices swapped");

  const older = await start(), { links } = host.state.shared["tc.side.answers"];
  for (const key of Object.keys(links)) links[key] = { doc: links[key].doc, key: links[key].key, options: links[key].options };
  older.tick();
  assert.equal(await older.save(line("disable public file sharing")), false, "answered before links kept what was asked");

  const doc = await start(), title = asking().questions[0].title;
  assert.equal(await doc.save(line("disable public file sharing")), false);
  const { "tc.docs.questions": [read], "tc.docs.answers": answers } = host.state.shared;
  answers[read.key].said.k9 = answers[read.key].said.k1;
  host.state.shared["tc.docs.questions"] = [{ ...read, questions: [{ ...read.questions[0], key: "k9", title: `**${title}**` }] }];
  assert.equal(await doc.save(line("disable public file sharing ")), false, "the doc only writes its old one another way");

  delete answers[read.key].said.k1.asked;
  host.state.shared["tc.docs.questions"] = [read];
  assert.equal(await doc.save(line("disable all public file sharing")), false, "nor when nothing says what its answer was to");

  const links10 = () => Object.values(host.state.shared["tc.side.answers"].links).filter((link) => link.id === "10").length, gone = await start();
  await gone.save(board.replace(/- 10.*\n/, ""));
  assert.deepEqual([host.state.shared["tc.side.answers"].open, links10()], [["9"], 1], "Docs is told which are still on the board");
  assert.equal(await gone.save(line("disable public file sharing")), false, "off the board for a while");
  assert.equal(links10(), 1, "only the line that's there now has the number");
  const old = await start();
  docsAnswer().sent -= 2 * 86400_000;
  await old.save(board.replace(/- 10.*\n/, ""));
  assert.equal(links10(), 0, "and it's let go after a day");
  const same = await start();
  await same.save(board.replace(/- 10.*\n/, ""));
  assert.equal(await same.save(line("enable public file sharing")), true, "and the same question comes back answered");
});

test("a doc's question that says something else since its answer went to HQ gets a row of its own", async () => {
  const { row, cx, tick, ids } = await answerHQ({ shared: { ...worded("three sections", "one list", "Where does sign-in go?"), "tc.docs.needs": [needs[0]] } }), [doc] = host.state.shared["tc.docs.questions"];
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  const says = (title) => { host.state.shared["tc.docs.questions"] = [{ ...doc, questions: [{ ...doc.questions[0], key: "k9", title }] }]; tick(); return ids().includes(`row-needs-${PICKS}`); };
  assert.equal(says("**Where** does sign-in go"), false, "the same question");
  assert.equal(says("Where does sign-out go?"), true);
  reopen("10", cx); click(row("choice-10-a"), cx);
  assert.equal(says("Where does sign-out go?"), true, "nor is a change to the old answer about it");
});

test("a correction started on the Docs page shows here, though the doc has worded its question another way since", async () => {
  const { row, cx, tick } = await answerHQ({ shared: worded("three sections", "one list") }), [doc] = host.state.shared["tc.docs.questions"];
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
  await settle(); tick();
  const was = docsAnswer();
  host.state.shared["tc.docs.questions"] = [{ ...doc, questions: [{ ...doc.questions[0], key: "k9", title: "The menu look?" }] }];
  const now = (more) => { host.state.shared["tc.docs.answers"] = { [doc.key]: { said: { k1: was, k9: { pick: "b", note: "", asked: was.asked, ...more } } } }; tick(); return went("10") || text(row("question-row-10")); };
  assert.match(now({ corrects: { sent: was.sent - 1 } }), /Sent 10A/, "one from before that answer is no correction of it");
  assert.match(now({ corrects: { sent: was.sent } }), /Your pick 10B/);
});

test("a pick on a question that was sent back, taken back, leaves it sent back", async () => {
  const at = Date.now(), { sections, row, cx } = await answerHQ(), groups = () => sections.inbox.answers().groups, ten = () => sections.answering.answer(groups()[0].asks.find((ask) => ask.id === "10"));
  sections.answering.hear([typedAt(at, { pick: "", note: "Show more", back: true })], groups());
  const before = ten();
  reopen("10", cx); click(row("choice-10-a"), cx);
  assert.deepEqual([ten().pick, ten().note, ten().told.text], ["a", "", "Show more"], "the old note went already");
  click(row("choice-10-a"), cx);
  assert.deepEqual([ten().back, ten().sent, ten().note, ten().asked], [true, at, "Show more", before.asked]);
});

test("a pick not sent yet stays when HQ writes its question another way", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" }, { sections, row, cx } = await answerHQ({ files }), ten = () => sections.answering.answer(sections.inbox.answers().groups[0].asks.find((ask) => ask.id === "10"));
  click(row("question-row-10"), cx); click(row("choice-10-b"), cx);
  assert.equal(ten().pick, "b");
  files[BOARD] = board.replace("one list", "One list.");
  await sections.load(cx);
  assert.equal(ten().pick, "b");
  files[BOARD] = board.replace("one list", "two lists");
  await sections.load(cx);
  assert.equal(ten().pick ?? null, null, "b is another choice now");
});

test("a note that was sent back isn't offered to send again, and shows as sent", async () => {
  const at = Date.now() - 60_000, said = { k1: { pick: null, note: "", sent: null, returned: true, told: { text: "Show more", at }, asked: { id: "1" } } };
  const { ids, row, cx } = await answerHQ({ terminals: [], shared: { "tc.docs.needs": needs, "tc.docs.questions": [asking()], "tc.docs.answers": { [asking().key]: { said } } } });
  assert.ok(!ids().includes(DOC_ID), "nothing is left to send");
  click(row(`question-row-${PICKS}-k1`), cx);
  assert.match(text(row(`told-${PICKS}-k1`)), /^Your last note, sent .*: Show more$/);
  for (const id of [`choice-${PICKS}-k1-a`, DOC_ID]) click(row(id), cx);
  await settle();
  const { pick, sent, told } = host.state.shared["tc.docs.answers"][asking().key].said.k1;
  assert.deepEqual([pick, Boolean(sent), told], ["a", true, null], "answered, so that round is over");
});

test("a note's round on HQ's board is remembered until a later one is answered, whatever its choices", async () => {
  const at = Date.now() - 60_000, files = { [BOARD]: board, [PICKS]: "# Picks" }, { sections, row, cx } = await answerHQ({ files }), { lastSaidOf } = await loadMod("../shared/sent-back.js");
  const own = () => host.state.shared["tc.side.answers"].said, [group] = sections.inbox.answers().groups, ask = group.asks.find((one) => one.id === "10");
  sections.answering.keep(ask, { pick: null, note: "", sent: null, returned: true, told: { text: "Show more", at }, asked: { id: "10" } });
  files[BOARD] = board.replace("one list", "two lists");
  await sections.load(cx); click(row("question-row-10"), cx);
  assert.match(text(row("told-10")), /Show more$/);
  for (const id of ["choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  assert.equal(lastSaidOf(own(), "another", "10"), null, "answered since");
});

test("a doc's row says which question came back with the same choices", async () => {
  const { row } = await open({ shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [asking({ whole: false })], "tc.docs.answers": { [asking().key]: { said: { k1: { pick: null, note: "Show more", sent: null, returned: true } } } } } });
  assert.match(text(row(`needs-${PICKS}`)), /Stopped with the same choices for 1$/);
});

test("a doc whose questions are all answered but asks for something else has its own row", async () => {
  const { ids, rest } = await answerHQ({ terminals: [], shared: { "tc.docs.needs": [{ ...needs[0], points: ["Six failed."] }], "tc.docs.questions": [asking()], "tc.docs.answers": { [asking().key]: { said: { k1: { pick: "a", sent: Date.now() - 3600_000 } } } } } });
  assert.deepEqual(ids(), [...EMPTY, `row-needs-${PICKS}`]);
  assert.match(text(rest(`needs-${PICKS}`)), /In shortSix failed\.$/, "the answered question isn't asked again");
});

test("a note HQ hasn't passed on yet isn't taken for a worker that stopped", async () => {
  const at = Date.now(), real = Date.now, menu = { address: "t2", state: "live", name: "nav-menu", parent: "t1", program: claude, status: "idle" };
  const { sections } = await answerHQ({ terminals: [{ ...hq, status: "working" }, menu] }), groups = () => sections.inbox.answers().groups, open = sections.inbox.answers().open;
  sections.answering.hear([typedAt(at, { pick: "", note: "Show more", back: true })], groups());
  try {
    const look = (minutes) => { Date.now = () => at + minutes * 60_000; sections.answering.follow(groups()); return sections.inbox.answers().open; };
    assert.deepEqual([look(1), look(5)], [open - 1, open - 1]);
    look(11);
    assert.equal(look(12), open, "nobody took it up, so it's yours again");
  } finally { Date.now = real; }
});

test("the Agents list says it's empty only once Herdr knows every terminal", async () => {
  const says = async (layout) => text((await sidebar(268, { terminals: [], agents: [], shared: {}, files: {}, machines: [{ name: null, layout }] }, "agents")).draw()).includes("No agents to show yet");
  assert.deepEqual([await says("ready"), await says("loading")], [true, false]);
});

// Two answers sent together and an older one asked in no doc, with nothing waiting now.
const answered = (id, pick, says, over, doc) => ({ more: `${id}. Question ${id}. Picked ${pick}, ${says}. Over ${over}.`, answers: [{ id, key: `k${id}`, title: `Question ${id}`, pick, note: "", back: false, doc, to: "t1" }] });
const answers = (doc) => {
  const [ten, eleven] = [answered("10", "b", "one list", "a, three; c, none", doc), answered("11", "a", "blue", "b, red", doc)];
  return [{ id: "e2", kind: "decided", minutes: 5, by: "nav-menu", more: `${ten.more}\n${eleven.more}`, answers: [...ten.answers, ...eleven.answers] }, { id: "e1", kind: "decided", minutes: 50, by: "gone", ...answered("7", "a", "keep it", "b, drop it", null) }];
};
async function until(there) { for (let i = 0; i < 500 && !there(); i++) await new Promise((resolve) => setTimeout(resolve, 10)); assert.ok(there(), String(there)); }
// Inbox over a log of those answers, with their doc still there unless it says `gone`, `none` where nothing was answered, and HQ's board as `board` has it.
const inbox = ({ entries, none, gone, opened, board: said, ...state } = {}) => atNoon(async () => {
  const home = tempFolder("side-test-").replaceAll("\\", "/"), doc = `${home}/docs/checkout/plan.md`;
  const { readTextFile } = logged(entries?.(doc) ?? answers(doc), home), files = { ...(gone ? {} : { [doc]: "# Checkout" }), ...(said ? { [`${home}/.local/state/hq/board.md`]: said } : {}) };
  const page = await sidebar(362, { terminals: [], agents: [], shared: {}, home, ...state, files, readTextFile: async (path) => files[path.replaceAll("\\", "/")] ?? readTextFile(path) }, "inbox");
  await until(() => page.side.inbox.lately.length || none);
  if (opened) page.side.inbox.look = "";
  const row = (id) => atNoonNow(() => find(page.draw(), id)), rows = () => atNoonNow(() => findAll(page.draw(), (el) => /^decided-row-/.test(el.elementId ?? "")).map((el) => el.elementId.slice(12)));
  const rest = (id) => { row(`row-${id}`).handlers.on_hover(true, page.cx); rested(page.side.inbox); return row(`${id}-inside`); };
  return { ...page, doc, files, row, rows, rest };
});
const OPENED = { opened: true };

test("Decided opens what you last answered, with every choice on its own line and what you picked checked", async () => {
  const { doc, row, rows, cx } = await inbox(), arrows = () => (row("section-decided"), arrowsOf(row("section-decided"))), over = () => cx.after.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual([rows(), arrows()], [[], ["chevron-right.svg"]], "closed until you ask");
  click(row("section-decided"), cx);
  assert.deepEqual(arrows(), ["chevron-down.svg"], "and there to close it by");
  assert.deepEqual(rows(), [`${doc}#10`, `${doc}#11`, "#7"]);
  const ten = row(`decided-${doc}#10`);
  assert.match(text(ten), /^10Question 10\d+:\d\d[ap]mAThreeBOne listCNone$/, "in the order they were asked");
  assert.equal(findAll(ten, (el) => el.kind === "svg" && el.arg === "mods/tc-docs/check.svg").length, 1);
  assert.equal(text(row(`decided-${doc}#11`)), "11Question 11ABlueBRed", "sent along with the one above, which has the time for both");
  assert.match(text(row("decided-#7")), /^7Question 7\d+:\d\d[ap]m/);
  click(row("section-decided"), cx);
  assert.equal(rows().length, 3, "still there while it closes");
  over();
  assert.deepEqual([rows(), host.ran], [[], []]);
});

test("Decided closes by itself once you've gone elsewhere and the pointer has left, never while you read it", async () => {
  const page = await inbox(), { row, rows, cx } = page, open = () => click(row("section-decided"), cx), go = (tab) => { host.state.focused = { space: "s", tab, pane: "p", terminal: null }; }, over = (on) => find(page.draw(), "sheet-inbox-part").handlers.on_hover(on, cx), tick = () => page.side.inbox.closeIfLeft(cx);
  go("one"); over(true); open(); tick();
  over(false); tick();
  assert.equal(rows().length, 3, "read with the pointer elsewhere, on the tab you were on");
  over(true); go("two"); tick();
  assert.equal(rows().length, 3, "one opened from the list, with the pointer still on it");
  over(false); page.side.inbox.cards.warm = true; tick();
  assert.equal(rows().length, 3, "on its way to a row's card");
  page.side.inbox.cards.warm = false; cx.after.splice(0).forEach((fn) => fn(cx)); tick(); // The lists let go a moment after it leaves.
  cx.after.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual(rows(), []);
});

test("every row with a doc has the same button to it at its end, and only a row that opens in place has an arrow", async () => {
  const { row, cx } = await open(), at = row, doc = needs[1].path, DOC = "mods/tc-docs/file-text.svg", marks = (el) => findAll(el, (el) => el.kind === "svg").map((el) => el.arg);
  assert.deepEqual([at("question-open-10"), at(`needs-open-${doc}`)].map(marks), [[DOC], [DOC]]);
  assert.equal(marks(row(`needs-${doc}`)).filter((icon) => icon === DOC).length, 1, "its mark at the left isn't a second one");
  // Drawn twice, since the first draw after a press only gets the turn ready.
  const arrow = (id) => (row(id), arrowsOf(row(id)));
  assert.deepEqual([arrow("question-row-10"), arrow(`needs-${doc}`)], [["chevron-right.svg"], []]);
  click(row("question-row-10"), cx);
  assert.deepEqual(arrow("question-row-10"), ["chevron-down.svg"], "down while its choices show");
  click(at(`needs-open-${doc}`), cx);
  assert.deepEqual(host.ran.at(-1), [`tc-docs.read=${doc}`, undefined]);
});

test("a decided question opens its doc there, one asked in no doc or in one that's gone opens its Activity entry, and See all opens every one", async () => {
  const { doc, row, cx } = await inbox(OPENED);
  for (const id of [`decided-${doc}#11`, "decided-#7", "decided-all"]) { const before = host.ran.length; click(row(id), cx); await until(() => host.ran.length > before); }
  assert.deepEqual(host.ran, [[`tc-docs.read=${doc}#11`, undefined], ["tc-docs.activity=e1", undefined], ["tc-docs.activity=decided", undefined]]);
  const gone = await inbox({ ...OPENED, gone: true });
  click(gone.row(`decided-${gone.doc}#11`), gone.cx);
  await until(() => host.ran.length);
  assert.deepEqual(host.ran, [["tc-docs.activity=e2", undefined]]);
  const moved = await inbox(OPENED);
  moved.files[moved.doc] = undefined; // Since the log was read.
  click(moved.row(`decided-${moved.doc}#11`), moved.cx);
  await until(() => host.ran.length);
  assert.deepEqual(host.ran, [["tc-docs.activity=e2", undefined]]);
});

test("Decided is there whatever else waits, in no color, with today's count, and never with nothing ever answered", async () => {
  const board = "## Needs you\n- 9. hq: save the rule (pick a: yes).\n", agents = [{ address: "t1", pane: "p1" }];
  const waiting = await inbox({ board, terminals: [hq], agents });
  assert.match(text(waiting.row("section-answer")), /^Inbox1/);
  assert.equal(text(waiting.row("section-decided")), "Decided3 today");
  assert.match(text(kids(waiting.row("decided-part"))[0]), /^Decided/, "no line parts it from what waits");
  click(waiting.row("section-decided"), waiting.cx);
  assert.equal(waiting.rows().length, 3);
  waiting.side.inbox.closeIfLeft(waiting.cx);
  assert.equal(waiting.rows().length, 3, "and what waits doesn't close it");
  const unread = await inbox({ ...OPENED, board });
  assert.match(text(unread.row("section-answer")), /HQ closed with 1 question open$/);
  assert.equal(unread.rows().length, 3);
  const before = await inbox({ entries: (doc) => [{ id: "e", kind: "decided", minutes: 24 * HOUR, ...answered("7", "a", "keep it", "b, drop it", doc) }] });
  assert.equal(text(before.row("section-decided")), "Decided", "none today");
  const never = await inbox({ ...OPENED, none: true, entries: () => [{ id: "s" }] });
  assert.deepEqual([never.rows(), never.row("decided-part")], [[], null]);
});

test("a decided question the board still asks in no doc opens again in the list, to change what was sent", async () => {
  const board = "## Needs you\n- 7. gone: question 7 (a, pick: keep it / b: drop it).\n", page = await inbox({ ...OPENED, board, terminals: [hq], agents: [{ address: "t1", pane: "p1" }] }), { row, rows, cx, side } = page;
  await until(() => side.inbox.questions.length);
  const [group] = side.inbox.answers().groups;
  side.inbox.answering.keep(group.asks[0], { pick: "a", sent: Date.now() });
  assert.deepEqual([rows().includes("#7"), row("question-row-7")], [true, null]);
  click(row("decided-#7"), cx);
  assert.ok(row("choice-7-b"));
  assert.ok(!rows().includes("#7"), "it isn't there twice");
});

test("the folded sidebar's check opens the same answers in a card, open there whatever the fold says", async () => {
  const page = await inbox();
  host.state.sidebarWidth = 44;
  page.row("answer-card").handlers.on_open_change(true, page.cx);
  assert.match(text(page.row("answer-card-inside")), /Decided.*See all.*Question 10.*One list.*Question 7/);
  const never = await inbox({ none: true, entries: () => [{ id: "s" }] });
  host.state.sidebarWidth = 44;
  assert.equal(never.row("answer-card"), null);
  assert.ok(never.row("answer-clear").handlers.on_click, "with none, it unfolds the sidebar as before");
});

test("a question that's back with no answer says it was asked before, and what you picked then", async () => {
  const at = async (line, more) => { const page = await inbox({ board: `## Needs you\n- ${line}\n`, terminals: [hq], agents: [{ address: "t1", pane: "p1" }], ...more }); await until(() => page.side.inbox.questions.length); return text(page.row(`question-row-${parseInt(line, 10)}`)); };
  assert.match(await at("7. gone: question 7, with a third way (a, pick: keep it / b: drop it / c: wait)."), /gone · Recommended/, "HQ starts its numbers over, so other words are another question");
  assert.match(await at("7. gone: question 7 (a, pick: keep it / b: drop it / c: wait)."), /gone · Asked again after you picked 7A: keep it$/);
  assert.doesNotMatch(await at("8. gone: question 7 (a, pick: keep it / b: drop it)."), /Asked again/, "another number is another question");
  // Its doc went since, so its words are all there is to tell it by.
  assert.match(await at("10. gone: question 10 (a: three / b, pick: one list).", { gone: true }), /Asked again after you picked 10B/);
  assert.doesNotMatch(await at("10. gone: which price goes first (a: three / b, pick: one list).", { gone: true }), /Asked again/);
  const page = await inbox({ board: "## Needs you\n- 7. gone: question 7 (a, pick: keep it / b: drop it / c: wait).\n", terminals: [hq], agents: [{ address: "t1", pane: "p1" }] });
  await until(() => page.side.inbox.questions.length);
  page.row("question-row-7"); click(page.row("question-row-7"), page.cx); click(page.row("choice-7-b"), page.cx); click(page.row("question-row-7"), page.cx);
  assert.match(text(page.row("question-row-7")), /Your pick 7B: drop itSend$/, "until you pick now");
});

test("in the folded sidebar's card, words cut for room are in full on hover", async () => {
  const long = "a side list that stays open while you read and closes again once the pointer leaves it";
  const page = await inbox({ entries: (doc) => [{ id: "e", kind: "decided", minutes: 5, ...answered("7", "a", long, "b, drop it", doc) }] });
  host.state.sidebarWidth = 44;
  page.row("answer-card").handlers.on_open_change(true, page.cx);
  const tips = findAll(page.row(`decided-${page.doc}#7`), (el) => el.tip && !/^decided-open/.test(el.elementId)).map((el) => el.tip);
  assert.deepEqual(tips, [`${long[0].toUpperCase()}${long.slice(1)}`]);
});

test("a doc's new question under an old number isn't the one you answered", async () => {
  for (const [title, again] of [["Which payment provider?", false], ["Question 7", true]]) {
    const page = await inbox({ entries: (doc) => [{ id: "e", kind: "decided", minutes: 5, ...answered("7", "a", "blue", "b, red", doc) }] });
    host.state.shared["tc.docs.questions"] = [asking({ path: page.doc, key: "~/plan.md", questions: [{ ...asking().questions[0], id: "7", title }] })];
    host.state.shared["tc.docs.needs"] = [{ path: page.doc, title: "Checkout", ask: "Choose.", at: Date.now() }];
    assert.equal(/Asked again after you picked 7A/.test(text(page.row("inbox-list"))), again, title);
    assert.equal(Boolean(page.row("section-decided")), !again, "and Decided keeps the old one");
  }
});

test("a doc's new question under an old number isn't the one you answered when HQ asks it too, however HQ words it", async () => {
  for (const [title, line, again] of [["Which payment provider?", "which provider", false], ["Question 7", "blue or red for it", true]]) {
    const entries = (doc) => [{ id: "e", kind: "decided", minutes: 5, ...answered("7", "a", "blue", "b, red", doc) }], terminals = [hq], agents = [{ address: "t1", pane: "p1" }];
    const page = await inbox({ entries, terminals, agents, board: `## Needs you\n- 7. gone: ${line} (a, pick: blue / b: red). In ~/docs/checkout/plan.md.\n` });
    await until(() => page.side.inbox.questions.length);
    host.state.shared["tc.docs.questions"] = [asking({ path: page.doc, key: "~/plan.md", questions: [{ ...asking().questions[0], id: "7", title }] })];
    host.state.shared["tc.docs.needs"] = [{ path: page.doc, title: "Checkout", ask: "Choose.", at: Date.now() }];
    const [ask] = page.side.inbox.answers().groups.flatMap((group) => group.asks);
    assert.deepEqual([Boolean(ask.boardKey), ask.path, ask.inDoc], [true, page.doc, title]);
    assert.equal(/Asked again after you picked 7A/.test(text(page.row("inbox-list"))), again, title);
    assert.equal(Boolean(page.row("section-decided")), !again);
  }
});

test("a longer number in Decided doesn't move what waits as it opens", async () => {
  const { row, cx } = await inbox({ board: "## Needs you\n- 9. hq: save the rule (pick a: yes).\n", terminals: [hq], agents: [{ address: "t1", pane: "p1" }], entries: (doc) => [{ id: "e", kind: "decided", minutes: 5, ...answered("101", "a", "keep it", "b, drop it", doc) }] });
  const column = () => style(findAll(row("question-row-9"), (el) => typeof style(el, "w") === "number" && findAll(el, (n) => n.elementId === "start-9").length).at(-1), "w"), before = column();
  assert.ok(before > 0);
  click(row("section-decided"), cx);
  assert.equal(column(), before);
});

test("the folded sidebar's card, opened to answer a question, doesn't fill up with what you decided once you have", async () => {
  const page = await inbox({ board: "## Needs you\n- 9. hq: save the rule (pick a: yes).\n", terminals: [hq], agents: [{ address: "t1", pane: "p1" }] }), { inbox: side } = page.side;
  await until(() => side.questions.length);
  host.state.sidebarWidth = 44;
  page.row("answer-card").handlers.on_open_change(true, page.cx);
  assert.ok(side.card.open);
  assert.match(text(page.row("answer-card-inside")), /Decided3 today$/, "closed, under what waits");
  side.questions = [];
  for (let i = 0; i < 4; i++) { page.draw(); page.cx.after.splice(0).forEach((fn) => fn(page.cx)); } // Its row folds first.
  assert.equal(side.card.open, false);
  page.row("answer-card").handlers.on_open_change(true, page.cx);
  assert.match(text(page.row("answer-card-inside")), /Decided.*Question 10/, "and has them when that's what you open");
});

test("an answer in your own words is the one that's checked, in quotes, and a note is under the choice it came with", async () => {
  const say = (id, more, rest) => ({ id: `e${id}`, kind: "decided", more, answers: [{ id, key: `k${id}`, title: `Question ${id}`, back: false, doc: null, to: "t1", ...rest }] });
  const { row, rest } = await inbox({ ...OPENED, entries: () => [say("8", "8. Question 8. Your note: Both, on paper.", { pick: "", note: "Both,\non paper." }), say("9", "9. Question 9. Picked a, yes. Over b, no. Your note: for now.", { pick: "a", note: "for now" })] });
  assert.match(text(row("decided-#8")), /\u201cBoth, on paper\.\u201d$/);
  assert.equal(findAll(row("decided-#8"), (el) => el.kind === "svg" && el.arg === "mods/tc-docs/check.svg").length, 1);
  assert.match(text(rest("decided-#8")), /\d[ap]m\u201cBoth, on paper\.\u201d$/, "its card has it the same way");
  assert.match(text(rest("decided-#9")), /AYesYour note: for nowBNo$/);
});

test("Activity's card draws a decision as its choices, and one whose words aren't that as they were written", async () => {
  const at = async (entry) => { const { rest } = await activity([{ id: "a", kind: "decided", ...entry }]); return seen(rest("activity-a")); };
  const both = { ...answered("7", "a", "keep it", "b, drop it", null) };
  assert.match(await at(both), /^7\. Question 7Decided [\d:]+[ap]mAKeep itBDrop it$/);
  assert.match(findAll((await activity([{ id: "a", kind: "decided", ...both }])).rest("activity-a"), (n) => n.kind === "svg")[0].arg, /user-round-check/, "led by its kind's icon, as every other card");
  assert.match(await at({ ...both, more: "It was the calmer one." }), /It was the calmer one\./);
});

test("a session's harness icon is by its name in Inbox and in Activity, faded once it has closed", async () => {
  const app = { ...claude, icon: "claude.svg" }, stopped = { address: "t9", name: "nav-menu", status: "blocked", program: app, state: "live", pane: "p9" };
  const { rest } = await activity([{ id: "a", by: "nav" }, { id: "b", by: "gone", session: "ses_1" }, { id: "c", by: "who" }], { terminals: [{ address: "t2", state: "live", program: app, name: "nav", created_ms: 1 }], agents: [] });
  const icon = (entry) => { const el = find(rest(`activity-${entry}`), `app-credit-${entry}`); return el && style(el, "opacity"); };
  const [runs, closed, unknown] = ["a", "b", "c"].map(icon);
  assert.ok(closed < runs);
  assert.equal(unknown, null, "one whose harness nothing says");
  assert.ok(find((await inbox({ none: true, entries: () => [{ id: "s" }], terminals: [stopped], agents: [stopped] })).row("section-answer"), "app-inbox-quiet"));
});

test("an answer from days ago is still in Decided, whatever has been logged since", async () => {
  const day = 24 * HOUR, { rows, doc } = await inbox({ ...OPENED, entries: (doc) => [{ id: "s1" }, { id: "s2", minutes: day }, { id: "s3", minutes: 2 * day }, { id: "e", kind: "decided", minutes: 3 * day, ...answered("7", "a", "keep it", "b, drop it", doc) }] });
  assert.deepEqual(rows(), [`${doc}#7`]);
  const older = await inbox({ ...OPENED, none: true, entries: (doc) => [...Array(7)].map((_, i) => ({ id: `s${i}`, minutes: i * day + 1, by: "nav", session: "ses_1" })).concat({ id: "e", kind: "decided", minutes: 7 * day, ...answered("7", "a", "keep it", "b, drop it", doc) }) });
  await until(() => older.side.inbox.apps.names.size);
  assert.deepEqual(older.rows(), [], "one past the days Activity opens on would have no entry there");
});

test("an answer you gave yesterday says so in Decided and on its card", async () => {
  const { doc, row, rest } = await inbox({ ...OPENED, entries: (doc) => [{ id: "e", kind: "decided", minutes: 24 * HOUR, ...answered("7", "a", "keep it", "b, drop it", doc) }] }), id = `decided-${doc}#7`;
  assert.match(text(row(id)), /^7Question 7Yesterday/);
  assert.match(text(rest(id)), /Answered yesterday/);
});

test("a question with no number, or choices with no words, opens and shows whole like any other", async () => {
  const one = (doc) => ({ id: "e", kind: "decided", more: "Which? Picked a. Over b; c.", answers: [{ key: "k1", title: "Which?", pick: "a", note: "", back: false, doc, to: "t1" }] });
  const { doc, row, rest, cx } = await inbox({ ...OPENED, entries: (doc) => [one(doc)] }), id = `decided-${doc}#k1`;
  assert.match(text(rest(id)), /^\?Which\?.*Picked AOver B and C$/);
  click(row(id), cx);
  await until(() => host.ran.length);
  assert.deepEqual(host.ran, [[`tc-docs.read=${doc}#k1`, undefined]]);
});

test("a session with no name yet doesn't take the Inbox down", async () => {
  const { row } = await answerHQ({ terminals: [hq, { address: "t8", state: "live", title: "\u2733 Claude Code", program: claude }] });
  assert.ok(row("question-10"));
});
