import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, loadMod, find, findAll, kids, text, style } from "../../test/fake-host.mjs";

const settle = () => new Promise((resolve) => setImmediate(resolve));
const PLANS = "/fake/home/.claude/plans", KEY = "~/.claude/plans/picks.md";
const PICKS = "# Picks\n\nVerdict: needs you: two questions.\n\n## 20. Which direction?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The reader.** Nicest.\n\n## 21. Answer here?\n\n- **a. Yes.** Recommended: it's closer.\n- **b. No.** Stay in chat.\n";
const HQ = { address: "t14", name: "hq", state: "live", report: { app: "claude-code" }, cwd: "/work", created_ms: 1 };

// The page open on the doc, with HQ as the session that asked.
async function open({ body = PICKS, terminals = [HQ], from = { address: "t14", name: "hq" }, hc, ...state } = {}) {
  const files = { "picks.md": body }, sent = [], copied = [];
  host.reset({
    appHome: mkdtempSync(join(tmpdir(), "docs-answers-")),
    window: { platform: "macos", visible: true },
    exec: async () => ({ code: 0, stdout: Object.entries(files).map(([name, b]) => `${Date.now()} ${b.length} ${PLANS}/${name}`).join("\n"), stderr: "" }),
    readTextFile: async (path) => files[path.slice(path.lastIndexOf("/") + 1)] ?? null,
    hc: hc ?? (async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; }),
    terminals,
    shared: from ? { "tc.docs.answers": { [KEY]: { from, said: {} } } } : {},
    ...state,
  });
  const cx = { notify() {}, theme: () => ({ typography: { mono: "Mono", mono_md: { size: 13 } } }), stop_propagation() {}, sleep: () => Promise.resolve(), write_to_clipboard: (words) => copied.push(words), focus_handle: () => ({ focus() {} }), timer: { every() {}, after() {} } };
  cx.spawn = (fn) => { fn(cx); };
  const { default: Docs } = await loadMod("tc-docs/main.js"), docs = new Docs();
  docs.init(null, cx);
  await settle();
  docs.width = 1400;
  docs.show(KEY, cx);
  const q = docs.doc().blocks.length && (await loadMod("tc-docs/questions.js")).questionsIn(docs.doc()).map((found) => found.key);
  const draw = () => docs.render(cx), at = (id) => find(draw(), id), click = async (id) => { at(id).handlers.on_click({}, cx); await settle(); };
  const type = (nth, words) => { const { input } = docs.answers.notes.get(`${KEY}|${q[nth]}`); input.set_value(words); input.listeners.change({}, cx); return input; };
  return { docs, cx, files, q, sent, copied, draw, at, click, type, choice: (nth, letter) => `choice-${q[nth]}-${letter}` };
}
const bar = (page) => text(page.at("answer-bar"));

test("a click picks a choice, another replaces it, and the bar counts the answers", async () => {
  const page = await open();
  assert.match(bar(page), /^0 of 2 answered/);
  await page.click(page.choice(0, "a"));
  await page.click(page.choice(0, "b"));
  assert.match(bar(page), /^1 of 2 answered/);
  await page.click("answers-send");
  assert.deepEqual(page.sent, [["send", "t14", "20b\n\nAnswered in Docs, on \"Picks\"."]]);
});

test("the sidebar's button opens the doc at its question, once the doc is drawn", async () => {
  const page = await open(), { docs, cx, q } = page, scrolled = docs.scrolls.get(KEY).scrolledTo, { blocks } = docs.doc();
  const ask = (question, at) => { host.state.shared["tc.docs.open"] = { path: `${PLANS}/picks.md`, question, at }; docs.takeHandoff(cx); docs.arrive(cx); };
  const title = (words) => blocks.findIndex((block) => block.text?.includes(words)) + 1;
  ask("21", Date.now());
  assert.deepEqual(scrolled, [], "where it is isn't known yet");
  [null, ...blocks].forEach((_block, i) => docs.heights.set(`${KEY}|${i}`, 100));
  docs.arrive(cx);
  await settle();
  assert.equal(scrolled.at(-1), title("Answer here?"));
  docs.arrive(cx);
  ask(q[0], Date.now() + 1);
  await settle();
  assert.equal(scrolled.at(-1), title("Which direction?"), "by its key where it has no number");
  const before = scrolled.length;
  ask("99", Date.now() + 2);
  await settle();
  assert.equal(scrolled.length, before, "one that has gone leaves the doc where it was");
});

test("answers sent from the doc go in the activity log as one decision", async () => {
  const page = await open(), list = host.state.exec, logged = [];
  host.state.exec = async (command, args, ...more) => { if (args?.[2] === "decided") { logged.push(args.slice(3)); return { code: 0, stdout: "", stderr: "" }; } return list(command, args, ...more); };
  await page.click(page.choice(0, "b")); await page.click(page.choice(1, "a")); await page.click("answers-send"); await settle();
  assert.deepEqual(logged, [["--more=20. Which direction? Picked b, The reader. Over a, The list.\n21. Answer here? Picked a, Yes. Over b, No.", "--by=hq", `--link=${PLANS}/picks.md`, "--", "20b and 21a: The reader; Yes"]]);
});

test("a second click on a choice takes it back, and Send does nothing with no answer", async () => {
  const page = await open();
  await page.click(page.choice(0, "a")); await page.click(page.choice(0, "a"));
  assert.match(bar(page), /^0 of 2 answered/);
  await page.click("answers-send");
  assert.deepEqual(page.sent, []);
});

test("nothing is sent before Send, and then every answer goes as one message and the doc stops asking", async () => {
  const page = await open();
  await page.click(page.choice(0, "b"));
  page.type(1, "both, for now");
  assert.deepEqual(page.sent, []);
  await page.click("answers-send");
  assert.deepEqual(page.sent, [["send", "t14", "20b\n21: both, for now\n\nAnswered in Docs, on \"Picks\"."]]);
  assert.match(text(page.draw()), /Done.*The reader\.Sent .*both, for nowSent /s);
  assert.match(bar(page), /^Sent to hq$/);
});

test("an answered question folds with the code and words that go with its choices", async () => {
  const page = await open({ body: PICKS.replace("quicker.\n", "quicker.\n\n    ```sh\n    pnpm dev\n    ```\n\n    Then look.\n") });
  assert.match(text(page.draw()), /Recommendedsh ?Copyb/);
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.doesNotMatch(text(page.draw()), /Copy/);
});

test("sending some leaves the rest open, and what was sent can't change or go twice", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.ok(find(page.draw(), "mark-done"), "one question is still open");
  assert.equal(page.at(page.choice(0, "a")), null, "the answered one is folded to what was picked");
  await page.click(page.choice(1, "a")); await page.click("answers-send");
  assert.deepEqual(page.sent.map(([, , words]) => words.split("\n")[0]), ["20b", "21a"]);
});

test("an answered question opens to show its choices again, which no longer take a click", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  await page.click(`answered-${page.q[0]}`);
  assert.ok(page.at(page.choice(0, "a")));
  assert.equal(page.at(page.choice(0, "a")).handlers.on_click, undefined);
});

test("Use all recommended fills only what was left alone", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click("recommend");
  assert.equal(page.at("recommend"), null, "nothing is left for it");
  await page.click("answers-send");
  assert.equal(page.sent[0][2].split("\n")[0], "20b 21a");
});

test("a send that fails keeps every answer and says why", async () => {
  const page = await open({ hc: async () => ({ code: 9, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }) });
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.match(bar(page), /1 of 2 answered.*Couldn't send to hq: it's waiting on a prompt/);
  assert.ok(find(page.draw(), "mark-done"));
  assert.ok(page.at(page.choice(0, "a")).handlers.on_click, "it can still change");
});

test("with the session gone the bar says so and copies the answers", async () => {
  const page = await open({ terminals: [{ ...HQ, state: "finished" }] });
  assert.match(bar(page), /hq has closed/);
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.deepEqual([page.sent, page.copied], [[], ["20b\n\nAnswered in Docs, on \"Picks\"."]]);
});

test("a plan's answers go to the newest session that calls it its plan when none is named", async () => {
  const label = { "tc.plan": "/fake/home/.claude/plans/picks.md" }, page = await open({ from: null, terminals: [{ ...HQ, labels: label }, { ...HQ, address: "t20", name: "panels", labels: label, created_ms: 5 }, { ...HQ, address: "t30", name: "other", created_ms: 9 }] });
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.equal(page.sent[0][1], "t20");
});

test("Undo opens the questions again with what was picked, to change and send again", async () => {
  const page = await open();
  await page.click("recommend"); await page.click("answers-send");
  await page.click("undo-done");
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.deepEqual(page.sent.map(([, , words]) => words.split("\n")[0]), ["20a 21a", "20b 21a"]);
});

test("a doc marked done without an answer, or one that never asked, keeps its plain list", async () => {
  const page = await open();
  await page.click("mark-done");
  assert.equal(page.at(page.choice(0, "a")), null);
  assert.equal(page.at("answer-bar"), null);
  const good = await open({ body: PICKS.replace("needs you: two questions", "good") });
  assert.equal(good.at(good.choice(0, "a")), null);
  assert.equal(good.at("answer-bar"), null);
});

test("what was picked still shows once the session writes that it's settled", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click(page.choice(1, "a")); await page.click("answers-send");
  page.files["picks.md"] = PICKS.replace("needs you: two questions", "good, both are answered");
  await page.docs.load(page.cx);
  assert.match(text(page.at(`answered-${page.q[0]}`)), /The reader/);
});

test("a picked choice looks picked", async () => {
  const page = await open();
  const before = style(page.at(page.choice(0, "b")), "border_color");
  await page.click(page.choice(0, "b"));
  assert.notEqual(style(page.at(page.choice(0, "b")), "border_color"), before);
});

test("find marks a word inside a choice, also in a question already answered", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  page.docs.openFind(); page.docs.look("nicest", page.cx);
  const marked = findAll(page.draw(), (n) => n.kind === "text_view" && n.calls.some(([name]) => name === "highlight_range"));
  assert.deepEqual(marked.map((n) => [n.arg.text, n.calls.find(([name]) => name === "highlight_range")[1].slice(0, 2)]), [["Nicest.", [0, 6]]]);
});

test("a note being typed isn't lost when another doc is opened, and comes back with this one", async () => {
  const page = await open();
  page.type(0, "half a thou");
  page.docs.show(null, page.cx);
  assert.equal(host.state.shared["tc.docs.answers"][KEY].said[page.q[0]].note, "half a thou");
});

test("the wait command remembers the session that asks", async () => {
  await open({ from: null });
  host.state.props = { part: "row" };
  const { default: Docs } = await loadMod("tc-docs/main.js"), row = new Docs(), cx = { notify() {}, sleep: () => Promise.resolve(), timer: { every() {} } };
  cx.spawn = (fn) => { fn(cx); };
  row.init(null, cx);
  await settle();
  host.command(`wait=${PLANS}/picks.md from t14`); host.command(`wait=${PLANS}/picks.md from t14`);
  await settle(); await settle();
  assert.deepEqual(host.state.shared["tc.docs.answers"][KEY].from, { address: "t14", name: "hq" });
});

// A send that waits until `arrive` is called.
function slow() {
  const sent = [], waits = [];
  return { sent, arrive: async () => { waits.shift()(); await settle(); await settle(); }, hc: (args) => { sent.push(args[2].split("\n\n")[0]); return new Promise((resolve) => waits.push(() => resolve({ code: 0, stdout: "", stderr: "" }))); } };
}

test("a note changed during a send stays open, since the message didn't have it", async () => {
  const send = slow(), page = await open({ hc: send.hc });
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  page.type(0, "but only for docs");
  await send.arrive();
  assert.equal(page.at(`answered-${page.q[0]}`), null);
  await page.click("answers-send"); await send.arrive();
  assert.deepEqual(send.sent, ["20b", "20b\n20: but only for docs"]);
  assert.ok(page.at(`answered-${page.q[0]}`));
});

test("a second page can't change or send what's already on its way", async () => {
  const send = slow(), page = await open({ hc: send.hc });
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  const { default: Docs } = await loadMod("tc-docs/main.js"), other = new Docs();
  other.init(null, page.cx); await settle(); other.width = 1400; other.show(KEY, page.cx);
  assert.equal(find(other.render(page.cx), page.choice(0, "a")).handlers.on_click, undefined);
  find(other.render(page.cx), "answers-send").handlers.on_click({}, page.cx); await settle();
  other.answers.send(other.doc(), page.cx); await settle(); // As the send command does.
  assert.deepEqual(send.sent, ["20b"]);
});

test("a question the session adds during the last send keeps the doc asking", async () => {
  const send = slow(), page = await open({ hc: send.hc });
  await page.click("recommend"); await page.click("answers-send");
  page.files["picks.md"] = `${PICKS}\n## 22. One more?\n\n- **a. Yes.**\n- **b. No.**\n`;
  await send.arrive();
  assert.ok(page.at("mark-done"));
  assert.match(bar(page), /^2 of 3 answered, 2 sent/);
});

test("a doc with choices that couldn't be read keeps asking and says where to answer them", async () => {
  const page = await open({ body: `${PICKS}\n## 22. One more?\n\n- **b. Yes.**\n- **c. No.**\n` });
  await page.click("recommend"); await page.click("answers-send");
  assert.ok(page.at("mark-done"));
  assert.match(bar(page), /Answer the rest in chat\./);
});

test("Change opens one sent answer again while the others stay sent", async () => {
  const page = await open({ body: `${PICKS}\n## 22. One more?\n\n- **a. Yes.**\n- **b. No.**\n` });
  await page.click("recommend"); await page.click("answers-send");
  await page.click(`change-${page.q[0]}`);
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.deepEqual(page.sent.map(([, , words]) => words.split("\n")[0]), ["20a 21a", "20b"]);
});

test("a doc that named its session never sends to another one that has it as its plan", async () => {
  const page = await open({ terminals: [{ ...HQ, address: "t20", name: "panels", labels: { "tc.plan": "/fake/home/.claude/plans/picks.md" } }] });
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.deepEqual([page.sent, page.copied.length], [[], 1]);
});

test("the Recommended tag shares a choice's first line, also when the choice has no name", async () => {
  const body = "# Picks\n\nVerdict: needs you: one.\n\n## 20. Who builds it?\n\n- **a (recommended):** one worker.\n- **b. Two workers.** Faster.\n";
  const page = await open({ body }), [line] = findAll(page.at(page.choice(0, "a")), (n) => kids(n).some((c) => kids(c)[0] === "Recommended"));
  assert.equal(findAll(line, (n) => n.kind === "text_view")[0].arg.text, "one worker.", "its own words are on that line");
});

test("find marks the Recommended tag for the word it stands for", async () => {
  const page = await open(), tags = () => findAll(page.draw(), (n) => n.kind === "div" && text(n) === "Recommended" && style(n, "bg"));
  assert.equal(tags().length, 0);
  page.docs.openFind(); page.docs.look("recommended", page.cx);
  assert.equal(tags().length, 2);
});

test("a send that takes minutes stays locked, here and on a second page", async (t) => {
  const send = slow(), page = await open({ hc: send.hc });
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  for (let i = 0; i < 6; i++) { t.mock.timers.tick(30000); page.docs.answers.renew(); }
  assert.ok(Date.now() - host.state.shared["tc.docs.answers"][KEY].sending < 60000, "a second page still sees it");
  t.mock.timers.tick(90000); // Even with the renewing held up.
  await page.click("answers-send");
  assert.equal(page.at(page.choice(0, "a")).handlers.on_click, undefined);
  assert.deepEqual(send.sent, ["20b"]);
});

test("sending from a second doc keeps the first one's send locked", async (t) => {
  const send = slow(), page = await open({ hc: send.hc });
  page.files["other.md"] = PICKS.replace("# Picks", "# Other");
  await page.docs.load(page.cx);
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  page.docs.show("~/.claude/plans/other.md", page.cx);
  await page.click(page.choice(0, "a")); await page.click("answers-send"); // Nobody named, so it's copied at once.
  for (let i = 0; i < 4; i++) { t.mock.timers.tick(30000); page.docs.answers.renew(); }
  page.docs.show(KEY, page.cx);
  await page.click("answers-send");
  assert.deepEqual([send.sent, page.copied.length], [["20b"], 1]);
});

test("a pick or a send in the sidebar shows on the page, and one made on the page shows in the sidebar", async () => {
  const page = await open(), { publishQuestions, settle: finish } = await loadMod("tc-docs/answers.js"), { Answering } = await loadMod("tc-side/answering.js");
  publishQuestions([page.docs.doc()]);
  const side = new Answering(), group = () => side.groups([], null)[0], answers = () => group().asks.map((ask) => side.answer(ask).pick ?? null);
  assert.deepEqual(group().to, { address: "t14", name: "hq" });

  side.pick(group(), group().asks[0], "b");
  assert.match(bar(page), /1 of 2/);
  await page.click(page.choice(1, "a"));
  assert.deepEqual(answers(), ["b", "a"]);

  await side.send(group(), page.cx);
  assert.deepEqual(page.sent, [["send", "t14", '20b 21a\n\nAnswered in the sidebar, on "Picks".']]);
  finish(page.docs.doc());
  assert.equal(host.state.shared["tc.docs"].done[KEY], page.docs.doc().verdict.text, "the doc stops asking");
  assert.ok(page.at(`answered-${page.q[0]}`), "the page says it was answered");
  publishQuestions([page.docs.doc()]);
  assert.ok(group().asks.every((ask) => side.answer(ask).sent), "and the sidebar says so for a moment");
});

test("the sidebar gets a reason's first sentence, and all of it only when there is more, up to a limit", async () => {
  const page = await open({ body: `# Picks\n\nVerdict: needs you: one.\n\n## 20. Who builds it?\n\n- **a. One worker.** Recommended: it is quick. But it blocks the release.\n- **b. Two.** Faster.\n- **c. Three.** Short. ${"long ".repeat(400)}\n` }), { publishQuestions } = await loadMod("tc-docs/answers.js");
  publishQuestions([page.docs.doc()]);
  const [a, b, c] = host.state.shared["tc.docs.questions"][0].questions[0].options;
  assert.deepEqual([a.why, a.more, b.why, b.more], ["It is quick.", "It is quick. But it blocks the release.", "Faster.", undefined]);
  assert.ok(c.more.length <= 1201 && c.more.endsWith("…"));
});

test("the sidebar hears only of docs that still ask, or were answered a moment ago", async () => {
  const page = await open(), { publishQuestions } = await loadMod("tc-docs/answers.js"), told = () => { publishQuestions([page.docs.doc()]); return (host.state.shared["tc.docs.questions"] ?? []).map((d) => d.needs); };
  assert.deepEqual(told(), [true]);
  host.state.shared["tc.docs"] = { since: 0, seen: {}, done: { [KEY]: page.docs.doc().verdict.text } };
  assert.deepEqual(told(), [], "answered in chat");
  host.state.shared["tc.docs.answers"] = { [KEY]: { said: { [page.q[0]]: { pick: "a", sent: Date.now() - 1000 } } } };
  assert.deepEqual(told(), [false]);
  host.state.shared["tc.docs.answers"] = { [KEY]: { said: { [page.q[0]]: { pick: "a", sent: Date.now() - 3600_000 } } } };
  assert.deepEqual(told(), []);
  host.state.shared["tc.docs.answers"] = { [KEY]: { said: { [page.q[0]]: { pick: "b", was: { pick: "a", sent: Date.now() - 3600_000 } } } } };
  assert.deepEqual(told(), [false], "an answer changed since still has to go");
  host.state.shared["tc.docs.answers"] = { [KEY]: { said: { gone: { pick: "b", was: { pick: "a", sent: 1 } }, left: { pick: "a", sent: Date.now() } } } };
  assert.deepEqual(told(), [], "but not to a question the doc no longer asks");
});

test("a note still being typed as the sidebar's send lands is kept, and waits to be sent", async () => {
  const page = await open(), { settle: finish } = await loadMod("tc-docs/answers.js"), { keepAnswers } = await loadMod("../shared/doc-answers.js"), doc = page.docs.doc();
  page.type(0, "but not today");
  keepAnswers(doc, { said: { [page.q[0]]: { pick: "a", sent: Date.now() }, [page.q[1]]: { pick: "a", sent: Date.now() } } });
  finish(doc);
  page.docs.answers.keepNotes(doc);

  const { said } = host.state.shared["tc.docs.answers"][KEY];
  assert.deepEqual([said[page.q[0]].note, said[page.q[0]].sent], ["but not today", null]);
  assert.ok(said[page.q[1]].sent, "the other stays sent");
  assert.equal(host.state.shared["tc.docs"].done[KEY], undefined, "the doc asks again");
  assert.match(bar(page), /1 of 2|Send/);
});

test("a doc told it needs nothing while its answers were going still counts as read and done", async () => {
  let finish;
  const page = await open({ hc: () => new Promise((resolve) => { finish = resolve; }) });
  await page.click(page.choice(0, "a"));
  await page.click(page.choice(1, "a"));
  const going = page.docs.answers.send(page.docs.doc(), page.cx);
  page.files["picks.md"] = PICKS.replace("needs you: two questions", "good, all answered");
  await page.docs.load(page.cx);
  finish({ code: 0, stdout: "", stderr: "" });
  await going;
  assert.ok(host.state.shared["tc.docs"].done[KEY]);
});
