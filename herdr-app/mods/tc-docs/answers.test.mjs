import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, kids, seen, text, style } from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const settle = () => new Promise((resolve) => setImmediate(resolve));
const PLANS = "/fake/home/.claude/plans", KEY = "~/.claude/plans/picks.md";
const PICKS = "# Picks\n\nVerdict: needs you: two questions.\n\n## 20. Which direction?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The reader.** Nicest.\n\n## 21. Answer here?\n\n- **a. Yes.** Recommended: it's closer.\n- **b. No.** Stay in chat.\n";
const HQ = { address: "t14", name: "hq", state: "live", labels: { "tc.agent": "hq" }, report: { app: "claude-code" }, cwd: "/work", created_ms: 1 };

// The page open on the doc, with HQ as the session that asked.
async function open({ body = PICKS, terminals = [HQ], from = { address: "t14", name: "hq" }, hc, dir = PLANS, ...state } = {}) {
  const files = { "picks.md": body }, sent = [], copied = [], KEY = `${dir.replace("/fake/home", "~")}/picks.md`;
  host.reset({
    appHome: tempFolder("docs-answers-"),
    window: { platform: "macos", visible: true },
    exec: async () => ({ code: 0, stdout: Object.entries(files).map(([name, b]) => `${Date.now()} ${b.length} ${dir}/${name}`).join("\n"), stderr: "" }),
    readTextFile: async (path) => files[path.slice(path.lastIndexOf("/") + 1)] ?? null,
    hc: hc ?? (async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; }),
    terminals,
    shared: from ? { "tc.docs.answers": { [KEY]: { from, said: {} } } } : {},
    ...state,
  });
  const cx = { notify() {}, theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }), stop_propagation() {}, sleep: () => Promise.resolve(), write_to_clipboard: (words) => copied.push(words), focus_handle: () => ({ focus() {} }), ticks: [], timer: { every: (_ms, fn) => cx.ticks.push(fn), after() {} } };
  cx.spawn = (fn) => { fn(cx); };
  const { default: Docs } = await loadMod("tc-docs/main.js"), docs = new Docs();
  docs.init(null, cx); docs.born = Infinity; // As if made for whatever a test asks it.
  docs.pieces.ahead = Infinity; // The whole doc, so a test finds any piece of it.
  await settle();
  docs.width = 1400;
  docs.show(KEY, cx);
  const q = docs.doc().blocks.length && (await loadMod("tc-docs/questions.js")).questionsIn(docs.doc()).map((found) => found.key);
  const draw = () => docs.render(cx), at = (id) => find(draw(), id), click = async (id) => { at(id).handlers.on_click({}, cx); await settle(); };
  const type = (nth, words) => { const { input } = docs.answers.notes.get(`${KEY}|${q[nth]}`); input.set_value(words); input.listeners.change({}, cx); return input; };
  return { docs, cx, files, q, sent, copied, draw, at, click, type, choice: (nth, letter) => `choice-${q[nth]}-${letter}` };
}
// All the bar over the page says, line by line.
const lines = (page) => page.at(`float-${page.docs.doc().key}-in`)[RAW].children.map((n) => text(n)), bar = (page) => lines(page).join("");

test("a click picks a choice, another replaces it, and the bar counts the answers", async () => {
  const page = await open();
  assert.match(bar(page), /^0 of 2 answered/);
  await page.click(page.choice(0, "a"));
  await page.click(page.choice(0, "b"));
  assert.match(bar(page), /^1 of 2 answered/);
  await page.click("answers-send");
  assert.deepEqual(page.sent, [["send", "t14", "20b\n\nAnswered in Docs, on \"Picks\"."]]);
});

// Which piece the page has gone to, with each 100 tall: where the last step put what it scrolls to.
function landing({ docs, cx }) {
  const gone = [], scroll = docs.scrolls.get(KEY);
  cx.notify = () => { const to = docs.glide.at.get(scroll); if (to) gone.push(Math.round(to.top / 100)); };
  return gone;
}

test("the sidebar's button opens the doc at its question, once the doc is drawn", async () => {
  const page = await open(), { docs, cx, q } = page, scrolled = landing(page), { blocks } = docs.doc();
  docs.scrolls.get(KEY).content = 1e4;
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
  const before = docs.scrolls.get(KEY).scrolledTo.length;
  ask("99", Date.now() + 2);
  await settle();
  assert.equal(docs.scrolls.get(KEY).scrolledTo.length, before, "one that has gone leaves the doc where it was");
});

test("a doc opened at a question starts at the picture above it, or above the first of the questions that share it", async () => {
  const ask = (n, words) => `## ${n}. ${words}?\n\n- **a. Yes.** Recommended: it fits.\n- **b. No.** It stays.\n\n`;
  const body = `# Picks\n\nVerdict: needs you: five questions.\n\n![Old](old.png)\n\nWords under it.\n\n${ask(1, "Alone")}![New](new.png)\n\n${ask(2, "First")}${ask(3, "Second")}That was the picture.\n\n${ask(4, "After")}| a | b |\n|---|---|\n| 1 | 2 |\n\n${ask(5, "By table")}`;
  const page = await open({ body }), { docs, cx } = page, { blocks } = docs.doc(), scrolled = landing(page);
  docs.scrolls.get(KEY).content = 1e4;
  [null, ...blocks].forEach((_block, i) => docs.heights.set(`${KEY}|${i}`, 100));
  const piece = (words) => blocks.findIndex((block) => (block.text ?? "").includes(words)) + 1;
  let at = Date.now();
  const lands = async (question) => { host.state.shared["tc.docs.open"] = { path: `${PLANS}/picks.md`, question, at: at++ }; docs.takeHandoff(cx); docs.arrive(cx); await settle(); return scrolled.at(-1); };
  assert.equal(await lands("1"), piece("Alone"), "words between it and the picture");
  assert.equal(await lands("2"), piece("new.png"));
  assert.equal(await lands("3"), piece("new.png"), "the second of two that share it");
  assert.equal(docs.jumpedTo, piece("Second") - 1, "and the outline marks the one it was opened at");
  docs.runCommand(`ask=${KEY}#3`, cx); docs.arrive(cx); await settle();
  assert.equal(scrolled.at(-1), piece("Second"), "but from the list under its tab each has its own place, as with the arrows");
  assert.equal(await lands("4"), piece("After"), "nothing above it");
  assert.equal(await lands("5"), piece("| a | b |"));
});

test("answers sent from the doc go in the activity log as one decision", async () => {
  const page = await open(), list = host.state.exec, logged = [];
  host.state.exec = async (command, args, ...more) => { if (args?.[2] === "decided") { logged.push(args.slice(3).filter((arg) => !arg.startsWith("--answers="))); return { code: 0, stdout: "", stderr: "" }; } return list(command, args, ...more); };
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
  assert.match(text(page.draw()), /Done.*BThe readerSent \S+.*both, for nowSent \S+/s);
  assert.match(bar(page), /^All sent to HQ at \d+:\d\d[ap]m\. No other doc needs you\.$/);
  const hq = host.state.terminals.find((k) => k.address === "t14");
  hq.turn = 1; assert.doesNotMatch(bar(page), /is on it/, "not known when it went, so nothing is claimed");
});

test("it says HQ is on what was sent only once HQ has begun a turn since", async () => {
  const page = await open({ body: PICKS }), hq = host.state.terminals.find((k) => k.address === "t14"); hq.turn = 4;
  await page.click("recommend"); await page.click("answers-send");
  assert.doesNotMatch(bar(page), /on it/);
  hq.turn = 5; assert.match(bar(page), /^All sent to HQ at \S+\. HQ is on it\. No other doc needs you\.$/);
});

test("an answered question folds with the code and words that go with its choices", async () => {
  const page = await open({ body: PICKS.replace("quicker.\n", "quicker.\n\n    ```sh\n    pnpm dev\n    ```\n\n    Then look.\n") });
  assert.match(text(page.draw()), /Recommended.*sh.*pnpm dev.*B/s);
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.doesNotMatch(text(page.draw()), /pnpm dev/);
});

test("sending some leaves the rest open, and what was sent can't change or go twice", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.equal(find(page.draw(), "undo-done"), null, "one question is still open");
  assert.equal(page.at(page.choice(0, "a")), null, "the answered one is folded to what was picked");
  await page.click(page.choice(1, "a")); await page.click("answers-send");
  assert.deepEqual(page.sent.map(([, , words]) => words.split("\n")[0]), ["20b", "21a"]);
});

test("an answered question opens to show its choices again, which no longer take a click", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  await page.click(`answered-${page.q[0]}`);
  assert.ok(page.at(page.choice(0, "a")));
  assert.match(text(page.at(page.choice(0, "b"))), /Sent \d/, "the one that was picked says so, with when it went");
  assert.doesNotMatch(text(page.at(page.choice(0, "a"))), /Sent/);
  assert.equal(page.at(page.choice(0, "a")).handlers.on_click, undefined);
});

test("a choice shows a capital and is picked by either, and goes as the small letter a doc has", async () => {
  const page = await open();
  assert.match(text(page.at(page.choice(0, "b"))), /^BThe reader/);
  page.docs.runCommand("answer=20B", page.cx); page.docs.runCommand("answer=21a", page.cx);
  await page.click("answers-send");
  assert.equal(page.sent[0][2].split("\n")[0], "20b 21a");
});

test("Use all recommended fills only what was left alone", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click("recommend");
  assert.equal(page.at("recommend"), null, "nothing is left for it");
  await page.click("answers-send");
  assert.equal(page.sent[0][2].split("\n")[0], "20b 21a");
});

test("how many are answered shares a row with the buttons, with anything to look out for on the line above", async () => {
  const page = await open({ hc: async () => ({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }) });
  await page.click(page.choice(0, "b"));
  assert.deepEqual(lines(page), ["1 of 2 answeredUse all recommendedSend to HQ"]);
  await page.click("answers-send");
  assert.equal(lines(page).length, 2); assert.match(lines(page)[0], /^Couldn't send/); assert.match(lines(page)[1], /^1 of 2 answered/);
});

test("in a narrow pane the count goes over the buttons, and in a short one too the Send button's name gives way instead", async () => {
  const page = await open({ terminals: [{ ...HQ, name: "docs-history" }] }), { docs } = page;
  docs.width = 470; docs.height = 1000;
  assert.deepEqual(lines(page), ["0 of 2 answered", "Use all recommendedSend to docs-history"]);
  docs.height = 300;
  assert.deepEqual(lines(page), ["0 of 2 answeredUse all recommendedSend"]);
});

// A doc of three questions with words between them, each piece 100 tall in a view of `tall`, as a page that has been drawn.
async function measured({ tall = 500, body, ...more } = {}) {
  const ask = (n) => `## ${n}. Question ${n}?\n\n- **a. Yes.** Recommended: it fits.\n- **b. No.** It stays.\n\n`, words = "Words.\n\nMore words.\n\n".repeat(3);
  const page = await open({ body: body ?? `# Picks\n\nVerdict: needs you: three questions.\n\n${words}${[1, 2, 3].map(ask).join(words)}${words}`, ...more }), { docs, cx } = page, scroll = docs.scrolls.get(KEY), { blocks } = docs.doc();
  let y = 0;
  Object.assign(scroll, { content: 1e4, offset: () => ({ x: 0, y }), viewport_size: () => ({ width: 1400, height: tall }) });
  [null, ...blocks].forEach((_block, i) => docs.heights.set(`${KEY}|${i}`, 100));
  page.draw();
  // Where a question's heading is, from the top of the view, and a click that goes where the page then scrolls to.
  const down = (words) => docs.tops(docs.doc())[blocks.findIndex((block) => block.text?.includes(words)) + 1] - y;
  const step = async (id) => { await page.click(id); y = docs.heldAt(docs.doc(), docs.held).top; docs.held = null; };
  const on = (id) => style(page.at(id), "cursor_pointer") !== undefined; // Dimmed, it has no hand.
  return { ...page, scroll, down, step, on };
}

test("the bar's arrows step through every question, the answered ones too, and stop at both ends", async () => {
  const page = await measured(), shown = (n) => { const at = page.down(`Question ${n}`); return at >= 0 && at < 250; };
  assert.deepEqual([page.on("answers-back"), page.on("answers-next")], [false, true]);
  await page.click(page.choice(1, "a"));
  for (const n of [1, 2, 3]) { await page.step("answers-next"); assert.ok(shown(n), `question ${n}`); }
  assert.deepEqual([page.on("answers-back"), page.on("answers-next")], [true, false]);
  assert.match(bar(page), /^1 of 3 answered/, "it says what's left, wherever they are");
  await page.step("answers-back");
  assert.ok(shown(2));
});

test("questions that share one table are each stepped to, the table with the first", async () => {
  const ask = (n) => `## ${n}. Question ${n}?\n\n- **a. Yes.** Recommended: it fits.\n- **b. No.** It stays.\n\n`, words = "Words.\n\n".repeat(6);
  const page = await measured({ body: `# Picks\n\nVerdict: needs you: three questions.\n\n${words}| Now | Then |\n|---|---|\n| 1 | 2 |\n\n${[1, 2, 3].map(ask).join("")}${words}` });
  for (const [n, from, to] of [[1, 100, 350], [2, 0, 250], [3, 0, 250]]) { await page.step("answers-next"); const at = page.down(`Question ${n}`); assert.ok(at >= from && at < to, `question ${n} at ${at}`); }
  assert.equal(page.on("answers-next"), false);
});

test("in a doc with changes too, each pair of arrows is on a row of its own, and a step with one starts the other over", async () => {
  const page = await measured(), { docs } = page, { blocks } = docs.doc();
  docs.changesAt = () => docs.changed.look(docs.doc(), changed, docs.viewOf(docs.doc()), docs.going(docs.doc()));
  const changed = blocks.map((_block, i) => i === 1 || i === blocks.length - 1);
  docs.width = 3000;
  for (const n of [0, 1, 2]) await page.click(page.choice(n, "a"));
  const rows = lines(page).filter(Boolean);
  assert.match(rows[0], /^2 changes/); assert.match(rows[1], /^3 of 3 answered/);
  await page.step("answers-next"); assert.equal(docs.askSteps.at, 0);
  await page.step("changes-next"); assert.deepEqual([docs.askSteps.at, docs.changed.at >= 0], [-1, true]);
  await page.step("answers-back"); assert.equal(docs.changed.at, -1, "from the last change, the questions are all above");
});

test("a short pane keeps its one row over the arrows, and a doc that asks nothing has none", async () => {
  const page = await open(), { docs } = page;
  docs.width = 470; docs.height = 300;
  assert.equal(page.at("answers-next"), null); assert.equal(lines(page).length, 1);
  docs.height = 1000;
  assert.ok(page.at("answers-next")); assert.equal(lines(page).length, 2);
  // Too narrow for the arrows beside a long count.
  docs.comments.waiting = () => [{}, {}]; docs.width = 340;
  assert.equal(page.at("answers-next"), null); docs.width = 470; assert.ok(page.at("answers-next"));
  // With nobody to send to, the button's own words are longer than "Send".
  const alone = await open({ terminals: [{ ...HQ, state: "finished" }] });
  alone.docs.height = 300;
  const kinds = new Set();
  for (let width = 440; width <= 680; width += 10) { alone.docs.width = width; if (alone.at("answers-next")) assert.equal(alone.at("answer-says"), null, `${width} wide`); kinds.add(Boolean(alone.at("answers-next"))); }
  assert.equal(kinds.size, 2, "some have them and some don't");
  // With its questions still in it, a comment keeps the bar there.
  const done = await open({ body: PICKS.replace("needs you: two questions.", "good, nothing for you") });
  done.docs.comments.waiting = () => [{}];
  assert.match(bar(done), /1 unsent comment/); assert.equal(done.at("answers-next"), null);
});

test("a send that fails keeps every answer and says why", async () => {
  const page = await open({ hc: async () => ({ code: 9, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }) });
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  assert.match(bar(page), /Couldn't send to HQ: it's waiting on a prompt.*1 of 2 answered/);
  assert.equal(find(page.draw(), "undo-done"), null);
  assert.ok(page.at(page.choice(0, "a")).handlers.on_click, "it can still change");
});

test("with the session gone the bar says so and copies the answers", async () => {
  const page = await open({ terminals: [{ ...HQ, state: "finished" }] });
  assert.match(bar(page), /HQ has closed\.0 of 2/, "with nothing to copy yet");
  await page.click(page.choice(0, "b")); assert.match(bar(page), /HQ has closed, so copy these instead/);
  await page.click("answers-send");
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
  page.docs.runCommand("done", page.cx);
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
  const picked = (letter) => style(page.at(`${page.choice(0, letter)}-picked`), "opacity");
  assert.equal(picked("b"), 0);
  await page.click(page.choice(0, "b"));
  assert.deepEqual([picked("a"), picked("b")], [0, 1]);
});

test("find marks a word inside a choice, also in a question already answered", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  page.docs.openFind(); page.docs.look("nicest", page.cx);
  const marked = findAll(page.draw(), (n) => n.kind === "text_view" && n.calls.some(([name]) => name === "highlight_range"));
  assert.deepEqual(marked.map((n) => [n.arg.text, n.calls.find(([name]) => name === "highlight_range")[1].slice(0, 2)]), [["Nicest.", [0, 6]]]);
});

test("typing a note draws the page again only when what's around the box changes", async () => {
  const page = await open();
  let drawn = 0;
  page.cx.notify = () => { drawn++; };
  const draws = (words) => { drawn = 0; page.type(0, words); return drawn; };

  assert.equal(draws("h"), 1);
  assert.match(bar(page), /^1 of 2 answered/);
  assert.equal(draws("ha"), 0);
  assert.equal(draws("half"), 0);
  assert.equal(draws(""), 1);
  assert.match(bar(page), /^0 of 2 answered/);
  assert.equal(draws("a"), 1);
  page.docs.answers.failed = { key: KEY, text: "Couldn't send to HQ" };
  assert.equal(draws("ab"), 1);
  assert.doesNotMatch(bar(page), /Couldn't send/);
  page.docs.answers.keepNotes(page.docs.doc());
  assert.equal(host.state.shared["tc.docs.answers"][KEY].said[page.q[0]].note, "ab");

  // Its session clears the answer while the box is still being typed in.
  host.state.shared["tc.docs.answers"] = { [KEY]: { from: { address: "t14", name: "hq" }, said: {} } };
  assert.match(bar(page), /^0 of 2 answered/);
  assert.equal(draws("abc"), 1);
  assert.match(bar(page), /^1 of 2 answered/);
});

// Two questions a long way apart, with a picture between them. Every piece is 100 tall and the view 400.
const LONG = PICKS.replace("## 21.", `${"Some words.\n\n".repeat(30)}![A picture](shot.png)\n\n${"More words.\n\n".repeat(30)}## 21.`);
async function long() {
  const page = await open({ body: LONG }), { docs, cx, draw } = page, scroll = docs.scrolls.get(KEY), pieces = () => [null, ...docs.doc().blocks];
  docs.loading = () => false; // The picture's file isn't there to read.
  docs.pieces.ahead = 0.5; docs.pieces.enough = Infinity; // On a busy machine a draw runs out of time for what's off screen.
  const tall = (i) => docs.heights.set(`${KEY}|${i}`, 100);
  pieces().forEach((_b, i) => tall(i)); docs.held = null;
  while (docs.sized.pieces.size < pieces().length) { docs.pieces.movedAt = 0; draw(); }
  scroll.content = pieces().length * 100;
  const there = () => { const tree = draw(); return pieces().map((_b, i) => i).filter((i) => find(tree, `piece-${KEY}|${i}`)); };
  const boxOf = (words) => docs.doc().blocks.findIndex((b) => words.test(b.text)) + 1;
  return { ...page, scroll, there, boxOf, last: pieces().length - 1 };
}

test("a long doc draws what's near the view, and an empty space as tall as the rest", async () => {
  const page = await long(), { scroll, there, last } = page, gap = (i) => style(find(page.draw(), `gap-${KEY}|${i}`), "h");
  assert.deepEqual(there(), [0, 1, 2, 3, 4, 5]);
  assert.equal(gap(6), (last - 5) * 100);
  scroll.y = 3000;
  assert.deepEqual(there(), [28, 29, 30, 31, 32, 33, 34, 35]);
  assert.deepEqual([gap(0), gap(36)], [2800, (last - 35) * 100]);
});

test("the box being typed in stays drawn wherever it is, or it would lose the keyboard", async () => {
  const page = await long(), { docs, cx, scroll, there, boxOf } = page, input = page.type(0, "h");
  input.listeners.focus?.({}, cx);
  scroll.y = 3000;
  assert.ok(there().includes(boxOf(/The reader/)));
  input.listeners.blur({}, cx);
  assert.ok(!there().includes(boxOf(/The reader/)));
  assert.equal(docs.answers.notes.get(`${KEY}|${page.q[0]}`).input.value(), "h");
});

test("find draws its match and what's around it, however far off that is", async () => {
  const page = await long(), { docs, cx, there, boxOf } = page;
  docs.openFind();
  docs.search.input.set_value("answer here"); docs.search.input.listeners.change({}, cx);
  const all = there();
  assert.ok(all.includes(1) && all.includes(boxOf(/Answer here/)) && all.length < 20, all.join());
});

test("a question that folds is measured again by itself, and a save or a new width measures all of it", async () => {
  const page = await long(), { docs, draw } = page, known = () => docs.sized.pieces.size, whole = known();
  const [first, second] = (await loadMod("tc-docs/questions.js")).questionsIn(docs.doc()), lost = [];
  const { draw: own } = docs.pieces; docs.pieces.draw = (...all) => { lost.push(whole - known()); return own.apply(docs.pieces, all); };
  draw(); assert.equal(lost.at(-1), 0);
  host.state.shared["tc.docs.answers"] = { [KEY]: { said: { [second.key]: { pick: "a", sent: Date.now() } } } };
  draw(); assert.equal(lost.at(-1), second.options.at(-1).at - second.options[0].at + 1, "only its choices");
  assert.notEqual(first.key, second.key);
  docs.setWide(docs.doc(), !docs.isWide(docs.doc()));
  draw(); assert.equal(lost.at(-1), whole);
});

test("text selected, or swept over with the button down, stays drawn as it's scrolled away", async () => {
  const page = await long(), { docs, cx, draw, scroll, there } = page;
  find(draw(), "docs").handlers["on_mouse_down left"]({ position: { x: 0, y: 0 } }, cx);
  assert.ok(docs.sweeping, "a press starts it"); draw();
  scroll.y = 3000;
  assert.ok([1, 2, 3].every((i) => there().includes(i)));
  find(draw(), "press").handlers.on_window_mouse_up({}, cx);
  assert.ok(!there().includes(1));
  docs.picked = { hash: docs.doc().hash, parts: new Map([[2, "Some words."]]) };
  assert.ok(there().includes(2) && !there().includes(1));
});

test("measuring what's above the view holds what's being read where it is", async () => {
  const page = await long(), { docs, scroll, draw } = page;
  scroll.y = 3000; draw(); docs.held = null; docs.pieces.movedAt = 0;
  docs.sized.pieces.delete(60); draw(); assert.equal(docs.held, null, "one below moves nothing");
  docs.pieces.movedAt = 0; docs.sized.pieces.delete(4); draw();
  assert.ok(docs.held?.piece >= 30);
});

// Herdr lays out all a mod drew for each step of a scroll, so a long page has to cost as much as a short one.
test("a step of a scroll draws and measures no more of a long doc than of a short one", async () => {
  const cost = async (times) => {
    const page = await open({ body: `${PICKS}\n\n${"Some words.\n\n".repeat(60 * times)}` }), { docs, cx, draw } = page, scroll = docs.scrolls.get(KEY), all = docs.doc().blocks.length + 1;
    docs.pieces.ahead = 0.5; docs.pieces.enough = Infinity; docs.loading = () => false; scroll.content = all * 100;
    for (let i = 0; i < all; i++) docs.heights.set(`${KEY}|${i}`, 100);
    docs.held = null; while (docs.sized.pieces.size < all) { docs.pieces.movedAt = 0; draw(); }
    const made = { pieces: 0, reads: 0, draws: 0, most: 0 }, { piece } = docs, { get } = docs.heights;
    docs.piece = (...of) => { made.pieces++; return piece.apply(docs, of); };
    docs.heights.get = (id) => { made.reads++; return get.call(docs.heights, id); };
    cx.notify = () => { const was = made.pieces; made.draws++; draw(); made.most = Math.max(made.most, made.pieces - was); };
    for (scroll.y = 1000; scroll.y < 4000; scroll.y += 50) docs.followScroll(cx);
    return made;
  };
  const short = await cost(1), long = await cost(10);
  assert.ok(short.draws > 5 && short.draws < 40, `${short.draws} draws for 60 steps`);
  // Real time passes, so a draw can come a step sooner or later.
  assert.ok(Math.abs(long.draws - short.draws) < 5, `${long.draws} and ${short.draws} draws`);
  assert.deepEqual([long.most, long.reads], [short.most, 0]);
  assert.ok(long.most < 15, `${long.most} pieces in a draw`);
});

test("a draw or the row's timer copies what's saved as often for many docs as for one", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() }); // A draw reads afresh after 40ms, which a slow computer takes.
  const copies = async (many, part) => {
    const page = await open(), count = { n: 0 };
    for (let i = 0; i < many; i++) page.files[`more-${i}.md`] = PICKS.replace("# Picks", `# More ${i}`);
    host.state.props = { part };
    const { default: Docs } = await loadMod("tc-docs/main.js"), docs = new Docs(), ticks = [], cx = { ...page.cx, timer: { every: (_ms, fn) => ticks.push(fn), after() {} } };
    cx.spawn = (fn) => { fn(cx); };
    docs.init(null, cx);
    await settle();
    docs.width = 1400;
    if (!part) docs.show(null, cx); // The list, with every doc in it.
    const run = () => (part === "row" ? ticks.forEach((tick) => tick(cx)) : docs.render(cx));
    run(); // The first says what changed.
    const kept = host.state.shared;
    host.state.shared = new Proxy(kept, { get: (all, key) => { if (key === "tc.docs.answers" || key === "tc.docs") count.n++; return all[key]; } });
    run();
    return count.n;
  };
  for (const part of ["row", undefined]) assert.equal(await copies(12, part), await copies(1, part), part);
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

test("a sent answer closes up around what was picked, and nothing reads or writes a doc until it has", async (t) => {
  const send = slow(), page = await open({ hc: send.hc }), { docs, cx } = page, [picked, other] = ["b", "a"].map((letter) => page.choice(0, letter));
  let over = [], naps = [], reads = 0, logged = 0;
  cx.timer.after = (_ms, fn) => over.push(fn); cx.sleep = (ms) => (ms > 100 ? new Promise((resolve) => naps.push(resolve)) : Promise.resolve());
  const folder = host.state.exec; host.state.exec = (command, args, ...how) => { if (args?.[2] === "decided") { logged++; return Promise.resolve({ code: 0, stdout: "", stderr: "" }); } reads++; return folder(command, args, ...how); };
  [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${KEY}|${i}`, 40)); docs.scrolls.get(KEY).viewport_size = () => ({ width: 700, height: 2000 });
  await page.click(picked); page.draw(); const wide = () => style(page.at("answer-counts"), "min_w"), before = wide(); await page.click("answers-send"); page.draw();
  await send.arrive();
  t.after(() => { for (const nap of naps) nap(); });
  assert.ok(page.at(picked) && page.at(other), "what wasn't picked is there to fade");
  assert.doesNotMatch(seen(page.draw()), /The list/, "from the first draw after it went");
  assert.match(bar(page), /^1 of 2 sent/);
  assert.equal(wide(), before, "so the buttons beside it stay where they were");
  assert.equal(logged, 1, "its tab can be closed from here on");
  const was = reads; docs.load(cx); for (const tick of cx.ticks) tick(cx); await settle();
  assert.equal(reads, was, "a save in the middle waits");
  for (const nap of naps.splice(0)) nap(); for (const then of over.splice(0)) then(cx); await settle(); await settle();
  assert.equal(page.at(other), null);
  assert.ok(reads > was);
  assert.match(seen(page.at(`answered-${page.q[0]}`)), /BThe reader.*Sent/);
});

test("once an answer has gone the next question comes into view, unless they went on with something", async () => {
  const jumps = async (meanwhile = () => {}, tall = 100) => {
    const page = await open(), { docs, cx } = page, naps = [], went = [];
    [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${KEY}|${i}`, 100)); docs.scrolls.get(KEY).viewport_size = () => ({ width: 700, height: tall });
    docs.pieces.movedAt = 0; docs.jump = (_doc, at) => went.push(docs.doc().blocks[at].text);
    cx.sleep = (ms) => (ms > 100 ? new Promise((resolve) => naps.push(resolve)) : Promise.resolve());
    await page.click(page.choice(0, "b")); page.docs.answers.notes.get(`${KEY}|${page.q[0]}`).focused = true;
    await page.click("answers-send"); await settle(); await meanwhile(page);
    for (const nap of naps) nap(); await settle(); await settle();
    return went;
  };
  assert.deepEqual(await jumps(), ["21. Answer here?"], "with the keyboard still in the note that went");
  assert.deepEqual(await jumps(undefined, 5000), [], "in view already");
  assert.deepEqual(await jumps(async (page) => { page.docs.answers.notes.get(`${KEY}|${page.q[0]}`).focused = false; await page.click(`change-${page.q[0]}`); }), [], "changing what they sent");
  assert.deepEqual(await jumps((page) => { page.docs.comments.typingAt = () => 1; }), [], "writing a comment");
  assert.deepEqual(await jumps((page) => { page.docs.pieces.movedAt = Date.now(); }), [], "reading somewhere else");
});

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
  assert.equal(page.at("undo-done"), null);
  assert.match(bar(page), /^2 of 3 sent/);
});

test("a doc with choices that couldn't be read keeps asking and says where to answer them", async () => {
  const page = await open({ body: `${PICKS}\n## 22. One more?\n\n- **b. Yes.**\n- **c. No.**\n` });
  await page.click("recommend"); await page.click("answers-send");
  assert.equal(page.at("undo-done"), null);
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
  const page = await open({ body }), [line] = findAll(page.at(page.choice(0, "a")), (n) => kids(n).some((c) => /-tag$/.test(c.elementId) && text(c) === "Recommended"));
  assert.equal(findAll(line, (n) => n.kind === "text_view")[0].arg.text, "one worker.", "its own words are on that line");
});

test("a choice's name ends without its full stop over a reason, and keeps a question mark or an ellipsis", async () => {
  const page = await open({ body: "# Picks\n\nVerdict: needs you: one.\n\n## 20. Which?\n\n- **a. The list.** It's quick.\n- **b. The reader** It's calm.\n- **c. Both?** Maybe.\n- **d. Or...** Later.\n- **e. Neither.**\n" });
  const name = (letter) => findAll(page.at(page.choice(0, letter)), (n) => n.arg?.text !== undefined || typeof n.arg === "string").map((n) => n.arg?.text ?? n.arg);
  const said = ["a", "b", "c", "d", "e"].map((letter) => text(page.at(page.choice(0, letter))));
  assert.deepEqual([/The list(?!\.)/, /The reader/, /Both\?/, /Or\.\.\./, /Neither\./].map((words, i) => words.test(said[i])), [true, true, true, true, true], JSON.stringify([said, name("a")]));
});

test("the Recommended tag goes over a choice's name that needs the whole line", async () => {
  const LONG = "The order stays in the list with the day the money should arrive, and a line that says it's on its way.";
  const page = await open({ body: `# Picks\n\nVerdict: needs you: one.\n\n## 20. Which?\n\n- **a. ${LONG}** Recommended: nobody asks.\n- **b. A mail.** It's missed.\n` });
  const said = text(page.at(page.choice(0, "a")));
  assert.ok(said.indexOf("Recommended") < said.indexOf("The order stays"), said);
});

test("find marks the Recommended tag for the word it stands for", async () => {
  const page = await open(), tags = () => findAll(page.draw(), (n) => n.kind === "div" && text(n) === "Recommended" && style(n, "bg"));
  assert.equal(tags().length, 0);
  page.docs.openFind(); page.docs.look("recommended", page.cx);
  assert.equal(tags().length, 2);
  page.docs.closeFind(); page.docs.runCommand("recommended", page.cx); await page.click("answers-send");
  await settle();
  assert.equal(page.sent.length, 1);
  page.docs.openFind(); page.docs.look("recommended", page.cx);
  assert.equal(tags().length, 2, "also on the ones that were picked and sent");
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
  const send = slow(), page = await open({ hc: send.hc, terminals: [{ ...HQ, labels: {} }] });
  page.files["other.md"] = PICKS.replace("# Picks", "# Other");
  await page.docs.load(page.cx);
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  page.docs.show("~/.claude/plans/other.md", page.cx);
  await page.click(page.choice(0, "a")); await page.click("answers-send"); // Nobody named and no HQ, so it's copied at once.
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

test("a choice that is only a picture is known by what the picture shows, in the sidebar and in the log", async () => {
  const page = await open({ body: "# Picks\n\nVerdict: needs you: one.\n\n## 20. Which menu?\n\n- **a.**\n\n![One list](a.png)\n\n- **b.**\n\n![Two lists](b.png)\n\n- **c. Neither.**\n\n![A sketch](c.png)\n" }), { publishQuestions } = await loadMod("tc-docs/answers.js"), { recorded } = await import("../../shared/decision.js");
  publishQuestions([page.docs.doc()]);
  assert.deepEqual(host.state.shared["tc.docs.questions"][0].questions[0].options.map((o) => o.label || o.why), ["One list", "Two lists", "Neither"]);
  const [question] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.equal(recorded([question], { [question.key]: { pick: "a" } }, {})[0].says, "One list");
});

test("a picture that isn't clearly one choice's own gives none of them its words", async () => {
  const { questionsIn } = await loadMod("tc-docs/questions.js"), { parseDoc } = await loadMod("tc-docs/docs.js");
  const shows = (body) => questionsIn(parseDoc("x.md", `# Picks\n\nVerdict: needs you: one.\n\n## 20. Which menu?\n\n${body}\n`, 2026)).map((q) => q.options.map((o) => o.shows));
  for (const body of ["- **a.**\n\n- **b.**\n\n![Both menus side by side](x.png)", "![One list](x.png)\n\n- **a.**\n\n![Two lists](y.png)\n\n- **b.**", "- **a.**\n\n![Screenshot](x.png)\n\n- **b.**\n\n![Screenshot](y.png)"]) assert.deepEqual(shows(body), [[undefined, undefined]], body);
  for (const body of ["- **a.**\n\n![Both menus](x.png)\n\n- **b.**\n\n![Both menus](y.png)"]) assert.deepEqual(shows(body), [[undefined, undefined]], body);
  assert.deepEqual(shows("- **a.**\n\n![Side rail](side-rail.png)\n\n- **b.**\n\n![Which menu](y.png)\n\n- **c.**\n\n![Screenshot](z.png)"), [["Side rail", "Which menu", undefined]], "named as its file or the question is");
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

// The sidebar's row of the Docs page, which takes the commands, beside a page already open.
async function rowOf() {
  host.state.props = { part: "row" };
  const { default: Docs } = await loadMod("tc-docs/main.js"), row = new Docs(), cx = { notify() {}, sleep: () => Promise.resolve(), timer: { every() {} } };
  cx.spawn = (fn) => { fn(cx); };
  row.init(null, cx);
  await settle();
  // The open page hears commands too, and the two take turns, so the page is given an empty one first.
  return { row, command: async (words) => { for (const one of ["", words]) { host.command(one); for (let i = 0; i < 4; i++) await settle(); } } };
}
const done = () => host.state.shared["tc.docs"]?.done?.[KEY];

test("a wait from a session that has already closed keeps its address, so the answers don't go to another that calls the doc its plan", async () => {
  const planned = { address: "t1", name: "other", state: "live", report: {}, labels: { "tc.plan": KEY }, created_ms: 1 };
  const page = await open({ from: null, terminals: [planned] }), { command } = await rowOf();
  await command(`wait=${PLANS}/picks.md from t2`);
  assert.deepEqual(host.state.shared["tc.docs.answers"][KEY].from, { address: "t2", name: null });
  const { asker } = await loadMod("tc-docs/answers.js");
  assert.equal(asker(page.docs.doc()).address, null);
  assert.match(bar(page), /Copy answers/);
});

test("a session that closes and asks again keeps the name it had", async () => {
  await open({ from: null }); const { command } = await rowOf();
  await command(`wait=${PLANS}/picks.md from t14`);
  host.state.terminals = [];
  await command(`wait=${PLANS}/picks.md from t14`);
  assert.deepEqual(host.state.shared["tc.docs.answers"][KEY].from, { address: "t14", name: "hq" });
});

test("a session named like its doc's folder gets the answers, as the page says it's its doc, but no one-click one", async () => {
  const body = PICKS.replace(/\n## 21[\s\S]*$/, "\n");
  const page = await open({ body, from: null, dir: "/fake/home/docs/nav", terminals: [{ ...HQ, address: "t3", name: "nav" }] });
  const { asker } = await loadMod("tc-docs/answers.js");
  assert.deepEqual(asker(page.docs.doc()), { name: "nav", address: "t3", guessed: true });
  assert.match(bar(page), /answered.*Send to nav$/, "the button says who gets it, and nothing asks you to check");
  assert.equal(page.docs.nextOf(page.docs.doc()), null);
  const kept = await open({ body, from: null, dir: "/fake/home/docs/nav", terminals: [{ ...HQ, address: "t3", name: "nav", labels: {} }, { ...HQ, address: "t1", name: "hq", labels: { "tc.agent": "hq" } }] });
  assert.match(bar(kept), /answered.*Send to nav$/, "with HQ here too");
});

test("with its session gone, or never known, a doc's answers go to HQ while that's here", async () => {
  const keeper = { ...HQ, address: "t1", name: "keeper", labels: { "tc.agent": "hq" } }, words = "20b\n\nAnswered in Docs, on \"Picks\".";
  const gone = await open({ from: { address: "t14", name: "nav" }, terminals: [keeper] });
  assert.match(bar(gone), /nav has closed, so keeper gets these\..*Send to keeper/);
  await gone.click(gone.choice(0, "b")); await gone.click("answers-send");
  assert.deepEqual([gone.sent, gone.copied], [[["send", "t1", words]], []]);
  const never = await open({ from: null, terminals: [keeper] });
  assert.match(bar(never), /Can't tell which session asked, so keeper gets these\..*Send to keeper/);
  const asked = await open({ from: { address: "t2", name: "nav" }, terminals: [keeper, { ...HQ, address: "t2", name: "nav" }] });
  assert.match(bar(asked), /Send to nav/, "one that's still here gets its own");
  for (const no of [{ address: "far-away/t1" }, { state: "finished" }]) assert.match(bar(await open({ from: null, terminals: [{ ...keeper, ...no }] })), /Copy answers/, JSON.stringify(no));
});

test("a send whose doc gets a new question while the list can't be read leaves the doc asking, and settles once it can be read", async () => {
  const send = slow(), page = await open({ hc: send.hc }), list = host.state.exec;
  await page.click(page.choice(0, "a")); await page.click(page.choice(1, "a")); await page.click("answers-send");
  page.files["picks.md"] = `${PICKS}\n## 22. One more?\n\n- **a. Yes.**\n- **b. No.**\n`;
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "listing failed" });
  await send.arrive();
  assert.equal(done(), undefined, "the old copy isn't settled");
  host.state.exec = list;
  await page.docs.load(page.cx);
  assert.equal(done(), undefined, "and the new one still asks");
  assert.match(bar(page), /2 of 3 sent/);
});

test("the sidebar's answered command settles the doc only from a fresh read", async () => {
  const page = await open(), doc = page.docs.doc(), { command } = await rowOf(), { keepAnswers } = await loadMod("../shared/doc-answers.js");
  keepAnswers(doc, { said: { [page.q[0]]: { pick: "a", sent: Date.now() }, [page.q[1]]: { pick: "a", sent: Date.now() } } });
  const list = host.state.exec;
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "listing failed" });
  await command(`answered=${PLANS}/picks.md`);
  assert.equal(done(), undefined);
  host.state.exec = list;
  await command(`answered=${PLANS}/picks.md`);
  assert.equal(done(), doc.verdict.text);
});

test("a doc moved during its send is marked sent where it went, and can't be sent again", async () => {
  const send = slow(), page = await open({ hc: send.hc }), moved = "~/.claude/plans/moved.md";
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  page.files["moved.md"] = page.files["picks.md"]; delete page.files["picks.md"];
  await page.docs.load(page.cx);
  await send.arrive();
  const kept = host.state.shared["tc.docs.answers"][moved];
  assert.ok(kept.said[page.q[0]].sent, "its answer is sent at its new path");
  assert.equal(kept.sending, null);
});

test("the × of a page on half the window doesn't close it while its answers are going", async () => {
  const send = slow(), page = await open({ hc: send.hc, panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }, { pane: "p2", terminal: "t14", tab: "tab1" }], focused: { tab: "tab1", pane: "p1" } });
  await page.click(page.choice(0, "b")); await page.click("answers-send");
  const { closeHalf } = await loadMod("../shared/docs-open.js");
  host.ran.length = 0;
  closeHalf();
  assert.ok(!host.ran.some(([name]) => name === "pane.close"));
  await send.arrive();
  closeHalf();
  assert.ok(host.ran.some(([name]) => name === "pane.close"), "and does once they've gone");
});

test("a pick changed in the sidebar after it went opens the doc again, and taking it back marks it done again", async () => {
  const page = await open(), doc = page.docs.doc(), { command } = await rowOf(), { keepAnswers } = await loadMod("../shared/doc-answers.js");
  const went = { [page.q[0]]: { pick: "a", sent: 1 }, [page.q[1]]: { pick: "a", sent: 1 } };
  keepAnswers(doc, { said: went });
  await command(`answered=${PLANS}/picks.md`);
  assert.ok(done());
  keepAnswers(doc, { said: { ...went, [page.q[0]]: { pick: "b", sent: null, was: { pick: "a", sent: 1 } } } });
  await command(`changed=${PLANS}/picks.md`);
  assert.equal(done(), undefined);
  assert.ok(page.at(page.choice(0, "b")), "its choices are open to change on the page");
  keepAnswers(doc, { said: went });
  await command(`changed=${PLANS}/picks.md`);
  assert.equal(done(), doc.verdict.text);
});

test("the sidebar's doc button waits for a fresh list when its doc isn't in the one it has", async () => {
  const page = await open(), { docs, cx } = page;
  page.files["new.md"] = "# New\n\nVerdict: needs you: pick one.\n";
  host.state.shared["tc.docs.open"] = { path: `${PLANS}/new.md`, at: Date.now() };
  docs.takeHandoff(cx);
  for (let i = 0; i < 4; i++) await settle();
  docs.takeHandoff(cx);
  assert.equal(docs.active, "~/.claude/plans/new.md");
});

test("a doc saved twice in one second at the same size shows the second save, where the listing has only whole seconds", async () => {
  const page = await open(), second = Math.floor(Date.now() / 1000) * 1000;
  host.state.exec = async () => ({ code: 0, stdout: Object.entries(page.files).map(([name, b]) => `${second} ${b.length} ${PLANS}/${name}`).join("\n"), stderr: "" });
  await page.docs.load(page.cx);
  page.files["picks.md"] = PICKS.replace("Which direction?", "Which placement?");
  await page.docs.load(page.cx);
  assert.match(text(page.draw()), /Which placement\?/);
});

test("Enter pressed on a doc's step doesn't mark done a newer request saved since", async () => {
  const body = "# Step\n\nVerdict: needs you: type `yes` in the `hq` session.\n", page = await open({ body }), { command } = await rowOf();
  const typed = { path: `${PLANS}/picks.md`, hash: page.docs.doc().hash };
  for (const newer of [body.replace("yes", "no, wait"), `${body}\nType \`publish it\` there too.\n`]) {
    page.files["picks.md"] = newer;
    await command(`step-sent=${JSON.stringify(typed)}`);
    assert.equal(done(), undefined);
  }
  page.files["picks.md"] = body;
  await command(`step-sent=${JSON.stringify(typed)}`);
  assert.ok(done(), "and does when it still asks the same");
});

test("the row hears that answers went as soon as they do, so closing Docs right after still marks the doc done", async () => {
  const page = await open();
  await page.click(page.choice(0, "a")); await page.click(page.choice(1, "a"));
  host.state.exec = () => new Promise(() => {}); // The page is closed before its list comes back.
  await page.click("answers-send");
  assert.ok(host.ran.some(([name]) => name === `tc-docs.answered=${KEY}`));
});

test("with no session known the bar says to copy only once there's something to", async () => {
  const page = await open({ terminals: [], from: null });
  assert.match(bar(page), /Can't tell which session asked\.0 of 2/);
  await page.click(page.choice(0, "b")); assert.match(bar(page), /Can't tell which session asked, so copy these and paste them there\.1 of 2/);
});

test("a step for the session that asked, which has closed, is copied and never typed into another with the same plan", async () => {
  const body = "# Step\n\nVerdict: needs you: approve it.\n\nType `yes` in this session.\n", planned = { address: "t1", name: "other", state: "live", report: {}, labels: { "tc.plan": KEY }, created_ms: 1 };
  const page = await open({ body, from: { address: "t2", name: "gone" }, terminals: [planned] });
  page.draw();
  assert.equal(page.docs.nextOf(page.docs.doc()).kind, "copy");
});

// ---- a session that goes on editing its doc after the answers went

const { follow, askNow } = await loadMod("tc-docs/answers.js");
const MIN = 60_000, working = { ...HQ, status: "working" }, resting = { ...HQ, status: "idle" };
const kept = () => host.state.shared["tc.docs.answers"][KEY].said;
// Answers both questions, the first with what `first` gives, and has the doc settle.
async function answered(first) {
  const page = await open({ terminals: [working] });
  await first(page);
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  assert.ok(done(), "nothing in it is left to answer");
  const edit = async (from, to) => { page.files["picks.md"] = page.files["picks.md"].replace(from, to); await page.docs.load(page.cx); };
  return { ...page, edit, look: (minutes = 0) => follow([page.docs.doc()], Date.now() + minutes * MIN), asks: () => done() !== page.docs.doc().verdict.text };
}
const back = (page) => { page.type(0, "Show me two more."); };
const picked = (page) => page.click(page.choice(0, "b"));

test("a doc whose session is still working on the answers doesn't ask again, and does once that session stops", async () => {
  const page = await answered(picked);
  await page.edit("needs you: two questions", "needs you: try it on your Mac");
  assert.ok(page.asks());
  page.look();
  assert.ok(!page.asks(), "its session is still on it");
  host.state.terminals = [resting];
  page.look(2);
  assert.ok(!page.asks(), "one look at rest can fall between two turns");
  page.look(3);
  assert.ok(page.asks());
  page.look(4);
  assert.ok(page.asks(), "and it stays");
});

test("a session that says its doc is ready is heard at once, though it works on", async () => {
  const page = await answered(picked);
  await page.edit("needs you: two questions", "needs you: sign in to the store");
  page.look();
  askNow(page.docs.doc());
  assert.ok(page.asks());
  page.look();
  assert.ok(page.asks(), "and it isn't quieted again");
});

test("a question worded another way keeps its answer, and one with another choice asks again", async () => {
  const page = await answered(picked);
  await page.edit("Which direction?", "Which direction should it go?");
  page.look();
  const [first] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.notEqual(first.key, page.q[0]);
  assert.equal(kept()[first.key].pick, "b");
  await page.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  page.look();
  const [changed] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.equal(kept()[changed.key], undefined);
});

const keysNow = async (page) => (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc()).map((q) => q.key);
const saved = async (page, from, to) => { page.files["picks.md"] = page.files["picks.md"].replace(from, to); await page.docs.load(page.cx); page.docs.answers.tick(page.docs.doc()); };

test("a pick not sent yet stays when its question is worded another way, and only the note when a choice changes", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); page.type(0, "But smaller."); page.docs.answers.keepNotes(page.docs.doc());
  await saved(page, "Which direction?", "Which direction should it go?");
  let [first] = await keysNow(page);
  assert.notEqual(first, page.q[0]);
  assert.deepEqual([kept()[first].pick, kept()[first].note], ["b", "But smaller."]);
  assert.match(bar(page), /^1 of 2 answered/);
  await saved(page, "- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  [first] = await keysNow(page);
  assert.deepEqual([kept()[first].pick ?? null, kept()[first].note], [null, "But smaller."], "b is another choice now");
  assert.equal(page.docs.answers.notes.get(`${KEY}|${first}`).input.value(), "But smaller.");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /^20\b.*But smaller\./);
});

test("a correction not sent yet stays ahead of the answer it corrects, however its question is worded next", async () => {
  const BODY = PICKS.replace("Which direction?", "Keep the tabs?");
  for (const back of ["Keep tabs?", "Keep the tabs?"]) for (const letter of ["b", null]) {
    const page = await open({ body: BODY }), name = `${back} ${letter}`;
    await page.click(page.choice(0, "a")); await page.click("answers-send");
    await saved(page, "Keep the tabs?", "Should we keep the tabs?");
    let [first] = await keysNow(page);
    assert.equal(kept()[first].pick, "a", "the answer comes along");
    await page.click(`change-${first}`);
    await page.click(`choice-${first}-${letter ?? "a"}`);
    await saved(page, "Should we keep the tabs?", back);
    [first] = await keysNow(page);
    assert.deepEqual([kept()[first].pick ?? null, Boolean(kept()[first].sent)], [letter, false], name);
    assert.match(bar(page), letter ? /^1 of 2 answered/ : /^0 of 2 answered/, name);
    if (letter) { await page.click("answers-send"); assert.match(page.sent.at(-1)[2], /^20b\n/, name); }
  }
});

test("an answer sent for a question stays, though a draft from before it is still kept under its old words", async () => {
  const page = await open({ body: PICKS.replace("Which direction?", "Keep the tabs?") });
  await page.click(page.choice(0, "b"));
  page.files["picks.md"] = page.files["picks.md"].replace("Keep the tabs?", "Should we keep the tabs?"); await page.docs.load(page.cx);
  const [first] = await keysNow(page), { said } = host.state.shared["tc.docs.answers"][KEY];
  host.state.shared["tc.docs.answers"] = { [KEY]: { ...host.state.shared["tc.docs.answers"][KEY], said: { ...said, [first]: { pick: "a", note: "", sent: Date.now(), asked: { ...said[page.q[0]].asked, title: "Should we keep the tabs?" } } } } };
  page.docs.answers.tick(page.docs.doc());
  assert.deepEqual([kept()[first].pick, Boolean(kept()[first].sent)], ["a", true]);
});

test("a note never becomes the answer to another question that takes its number", async () => {
  const page = await open();
  page.type(0, "Yes, delete the old one"); page.docs.answers.keepNotes(page.docs.doc());
  await saved(page, /## 20[\s\S]*?(?=## 21)/, ""); await saved(page, "## 21. Answer here?", "## 20. Answer here?");
  assert.match(bar(page), /^0 of 1 answered/);
  await page.click("answers-send");
  assert.deepEqual(page.sent, []);

  const same = await open({ body: PICKS.replace(/(## 20\. Which direction\?\n)[\s\S]*?(?=## 21)/, (_all, head) => `${head}\n${PICKS.slice(PICKS.indexOf("- **", PICKS.indexOf("## 21")))}\n`) });
  same.type(0, "Yes, delete it"); same.docs.answers.keepNotes(same.docs.doc());
  await saved(same, /## 20[\s\S]*?(?=## 21)/, ""); await saved(same, "## 21. Answer here?", "## 20. Answer here?");
  assert.match(bar(same), /^0 of 1 answered/, "though both are a yes or a no");
});

test("what you wrote stays with the words it was for when its question asks for more, in sight and never sent, until you take it over", async () => {
  const BODY = PICKS.replace("Which direction?", "Deploy to staging?").replace("**a. The list.**", "**a. Today.**").replace("**b. The reader.**", "**b. Tomorrow.**");
  for (const typing of [false, true]) {
    const page = await open({ body: BODY });
    if (!typing) await page.click(page.choice(0, "a"));
    page.type(0, "Approved for tonight"); if (!typing) page.docs.answers.keepNotes(page.docs.doc());
    await saved(page, "Deploy to staging?", "Deploy to staging and production?");
    const [first] = await keysNow(page);
    assert.match(bar(page), /^0 of 2 answered/);
    await page.click("answers-send");
    assert.deepEqual(page.sent, []);
    assert.equal(text(page.at(`left-${first}`)), `Not sent, from when it asked “Deploy to staging?”${typing ? "" : "A: Today"}Approved for tonightUse the note hereDismiss`);
    await page.click(`use-${page.q[0]}`);
    assert.equal(page.docs.answers.notes.get(`${KEY}|${first}`).input.value(), "Approved for tonight");
    assert.equal(page.at(`left-${first}`) && text(page.at(`left-${first}`)), typing ? null : "Not sent, from when it asked “Deploy to staging?”A: TodayDismiss", "only the note moves");
    await page.click("answers-send");
    assert.deepEqual(page.sent.map(([, , words]) => words.split("\n")[0]), ["20: Approved for tonight"]);
  }
});

test("what you wrote for a question that's gone shows under the last one, and what a pick was for when only its choices changed", async () => {
  const page = await open();
  page.type(0, "Neither."); page.docs.answers.keepNotes(page.docs.doc());
  await page.click(page.choice(1, "b"));
  await saved(page, /## 20[\s\S]*?(?=## 21)/, ""); await saved(page, "**b. No.**", "**b. Later.**");
  const [last] = await keysNow(page);
  assert.equal(text(page.at(`left-${last}`)), "Not sent, from question 20, “Which direction?”Neither.DismissNot sent, from before its choices changedB: NoDismiss");
  assert.equal(page.at(`use-${page.q[0]}`), null, "it was for another question");
  await page.click(`choice-${last}-a`); await page.click("answers-send");
  assert.equal(page.sent[0][2].split("\n")[0], "21a");
  assert.equal(page.at(`left-${last}`), null, "until that's answered");
});

test("a pick asked again with Undo goes along when its question is worded another way", async () => {
  const page = await open();
  for (const nth of [0, 1]) await page.click(page.choice(nth, "b"));
  await page.click("answers-send");
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
  await saved(page, "Which direction?", "Which direction should it go?");
  assert.equal(kept()[(await keysNow(page))[0]].pick, "b");
});

test("an older answer to other words of a question never comes back over a newer one", async () => {
  const [ONE, TWO, THREE] = ["Keep the tabs?", "Should we keep the tabs?", "Should we keep tabs?"], { say } = await loadMod("../shared/doc-answers.js"), start = async (both) => {
    const page = await open({ body: PICKS.replace("Which direction?", ONE) });
    await page.click(page.choice(0, "a")); if (both) await page.click(page.choice(1, "a")); await page.click("answers-send");
    say({ key: KEY }, { key: page.q[0] }, { words: "Said on the board" });
    await saved(page, ONE, TWO);
    return [page, (await keysNow(page))[0]];
  };
  let [page, first] = await start(true);
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
  await page.click(`choice-${first}-b`);
  await saved(page, TWO, ONE);
  assert.equal(kept()[(await keysNow(page))[0]].pick, "b", "asked again with Undo, the old pick isn't a new one");
  await page.click("answers-send");
  assert.equal(page.sent.at(-1)[2].split("\n")[0], "20b 21a");

  for (const next of [THREE, ONE]) {
    [page, first] = await start();
    await page.click(`change-${first}`); await page.click(`choice-${first}-b`); await page.click("answers-send");
    await saved(page, TWO, next);
    const now = kept()[(await keysNow(page))[0]];
    assert.deepEqual([now.pick, Boolean(now.sent), now.words ?? null], ["b", true, null], next);
  }
});

test("a note that stayed behind is still in sight after Undo, only under its own question, and Dismiss lets it go", async () => {
  const page = await open({ body: PICKS.replace("Which direction?", "Deploy to staging?") });
  page.type(0, "Approved for tonight"); page.docs.answers.keepNotes(page.docs.doc());
  await saved(page, "Deploy to staging?", "Deploy to staging and production?");
  const [one, two] = await keysNow(page);
  for (const key of [one, two]) await page.click(`choice-${key}-b`);
  await page.click("answers-send");
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
  assert.match(text(page.at(`left-${one}`)), /Approved for tonight/);
  await page.click(`drop-${page.q[0]}`);
  assert.equal(page.at(`left-${one}`), null);
  assert.equal(kept()[page.q[0]], undefined);
  await page.click(`restore-${page.q[0]}`);
  assert.match(text(page.at(`left-${one}`)), /Approved for tonight/, "Undo brings it back");
  assert.equal(page.at(`dropped-${page.q[0]}`), null);
  await page.click(`drop-${page.q[0]}`); assert.ok(page.at(`restore-${page.q[0]}`));
  await saved(page, "Deploy to staging and production?", "Deploy to staging and production tonight?");
  const [now] = await keysNow(page);
  assert.notEqual(now, one); assert.ok(page.at(`restore-${page.q[0]}`), "it follows the question as it's worded again");
  const { key } = page.docs.doc(); page.docs.show(null, page.cx); page.docs.show(key, page.cx);
  assert.ok(page.at(`choice-${now}-b`) && !page.at(`restore-${page.q[0]}`), "until the doc is left");

  const choices = "\n\n- **a. Yes.** Ok.\n- **b. No.** Ok.\n\n", many = await open({ body: `# P\n\nVerdict: needs you: three.\n\n## Rename the file?${choices}## Delete the old repo?${choices}## Ship it?${choices}` });
  many.type(0, "Yes, go ahead"); many.docs.answers.keepNotes(many.docs.doc());
  await saved(many, "Rename the file?", "Rename the file and the folder?");
  const keys = await keysNow(many);
  assert.deepEqual(keys.map((key) => many.at(`left-${key}`) && text(many.at(`left-${key}`))), [null, null, "Not sent, from “Rename the file?”Yes, go aheadDismiss"], "with no number, it's no other question's to use");
});

test("a note that went before Undo isn't asked for again by an answer typed in chat", async () => {
  const page = await open();
  await page.click(page.choice(0, "a")); page.type(0, "Until March"); await page.click(page.choice(1, "a")); await page.click("answers-send");
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
  const { merged } = await loadMod("../shared/doc-answers.js"), heard = { pick: "b", note: "", sent: Date.now() + 1000 };
  assert.deepEqual([merged(kept()[page.q[0]], heard).sent, merged(kept()[page.q[0]], heard).note], [heard.sent, ""]);
  assert.equal(merged({ ...kept()[page.q[0]], note: "Until April" }, heard).note, "Until April");
});

test("a note that went while its question was answered in chat isn't asked for again", async () => {
  const send = slow(), page = await open({ hc: send.hc });
  await page.click(page.choice(0, "a")); page.type(0, "Until March"); page.docs.answers.keepNotes(page.docs.doc());
  await page.click("answers-send");
  const { say, answersTo } = await loadMod("../shared/doc-answers.js"), doc = { key: KEY }, at = Date.now() + 5;
  say(doc, { key: page.q[0] }, { pick: "b", note: "Until March", sent: null, was: { pick: "b", note: "", sent: at } });
  await send.arrive();
  const { pick, note, sent, was } = answersTo(doc).said[page.q[0]];
  assert.deepEqual([pick, note, sent, was ?? null], ["b", "Until March", at, null]);
});

test("what a send delivered stands over an answer typed in chat before it, that was heard meanwhile", async () => {
  const { merged } = await loadMod("../shared/doc-answers.js");
  for (const more of [null, "And tell Sam"]) {
    const send = slow(), page = await open({ hc: send.hc }), [key] = page.q, set = (answer) => { const all = host.state.shared["tc.docs.answers"]; host.state.shared["tc.docs.answers"] = { ...all, [KEY]: { ...all[KEY], said: { ...all[KEY].said, [key]: answer } } }; };
    await page.click(page.choice(0, "a")); page.type(0, "Until March"); page.docs.answers.keepNotes(page.docs.doc());
    await page.click("answers-send");
    set(merged({ ...kept()[key], ...(more && { note: more }) }, { pick: "b", note: "", sent: Date.now() - 60_000 }));
    await send.arrive();
    const now = kept()[key];
    assert.deepEqual([now.pick, now.note, Boolean(now.sent), now.was?.pick ?? null], more ? ["a", more, false, "a"] : ["a", "Until March", true, null]);
  }
});

test("a note that was only copied still has to go after Undo or Change, whatever is typed in chat", async () => {
  const { merged } = await loadMod("../shared/doc-answers.js");
  for (const how of ["Undo", "Change"]) {
    const page = await open({ terminals: [] });
    await page.click(page.choice(0, "a")); page.type(0, "Until March"); if (how === "Undo") await page.click(page.choice(1, "a")); await page.click("answers-send");
    assert.equal(kept()[page.q[0]].copied, true);
    if (how === "Undo") (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false); else await page.click(`change-${page.q[0]}`);
    const { pick, note, sent } = merged(kept()[page.q[0]], { pick: "b", note: "", sent: Date.now() + 1000 });
    assert.deepEqual([pick, note, sent], ["b", "Until March", null], how);
  }
});

test("every doc of a big folder that moves is followed", async () => {
  const page = await open(), { keyNow } = await loadMod("tc-docs/store.js"), body = page.files["picks.md"];
  for (let i = 0; i < 60; i++) page.files[`d${i}.md`] = `# Doc ${i}\n`;
  await page.docs.load(page.cx);
  for (const name of Object.keys(page.files)) { page.files[`new-${name}`] = page.files[name]; delete page.files[name]; }
  await page.docs.load(page.cx);
  assert.equal(page.files["new-picks.md"], body);
  assert.equal(keyNow(KEY), KEY.replace("picks.md", "new-picks.md"));
  assert.equal(Object.keys(host.state.shared["tc.docs.moved"]).length, 61);
});

test("a note that went stays gone from its box when the question gets other choices", async () => {
  const page = await open(), input = page.type(0, "Show me both."); input.listeners.focus({}, page.cx);
  await page.click("answers-send");
  await saved(page, "- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  const [first] = await keysNow(page);
  assert.equal(page.docs.answers.notes.get(`${KEY}|${first}`).input.value(), "");
});

test("a pick goes back with its question to a wording where one was taken back", async () => {
  const page = await open();
  await page.click(page.choice(0, "b")); await page.click(page.choice(0, "b"));
  await saved(page, "Which direction?", "Which direction should it go?");
  await page.click(`choice-${(await keysNow(page))[0]}-a`);
  await saved(page, "Which direction should it go?", "Which direction?");
  assert.equal(kept()[page.q[0]].pick, "a");
  assert.match(bar(page), /^1 of 2 answered/);
});

test("what you said last round stays with a note that moves to its question's new choices", async () => {
  const page = await open(), told = { text: "Show more", at: 5 };
  host.state.shared["tc.docs.answers"][KEY].said = { [page.q[0]]: { pick: null, note: "", sent: null, told, asked: { id: "20", to: "t14" } } };
  page.type(0, "Smaller."); page.docs.answers.keepNotes(page.docs.doc());
  await saved(page, "- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  const [first] = await keysNow(page);
  assert.deepEqual([kept()[first].note, kept()[first].told], ["Smaller.", told]);
});

test("a note being typed as its question is worded another way goes on in the same box", async () => {
  const page = await open(), input = page.type(0, "Make it sm");
  await saved(page, "Which direction?", "Which direction should it go?");
  const [first] = await keysNow(page), box = page.docs.answers.notes.get(`${KEY}|${first}`);
  assert.equal(box.input, input);
  input.set_value("Make it small."); input.listeners.change({}, page.cx); input.listeners.blur({}, page.cx);
  assert.equal(kept()[first].note, "Make it small.");
});

test("a note being typed as its doc moves is kept where the doc went, in the same box", async () => {
  // With "gap" the page hasn't read its folder since, and with "window" another window's page read it first.
  for (const how of ["blur", "rest", "page", "gap", "window"]) {
    const page = await open(), moved = "~/.claude/plans/moved.md", { answers } = page.docs, input = page.type(0, "Only after tests");
    input.listeners.focus({}, page.cx);
    page.files["moved.md"] = page.files["picks.md"]; delete page.files["picks.md"];
    if (how === "window" || how === "gap") { for (const one of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) one.box = one.left = null; const row = new (await loadMod("tc-docs/main.js")).default(); row.init(null, { ...page.cx, ticks: [], timer: { every() {}, after() {} } }); await settle(); }
    if (how === "gap") { const was = page.docs.doc(); answers.tick(was); assert.equal(answers.notes.get(`${KEY}|${page.q[0]}`)?.input ?? input, input, "no blank box in its place"); }
    await page.docs.load(page.cx);
    if (how === "blur") input.listeners.blur({}, page.cx);
    if (how === "page") { answers.notes.forEach((note) => { if (note.typed) note.typed = 1; }); page.cx.ticks[0](page.cx); assert.equal(host.state.shared["tc.docs.answers"][moved].said[page.q[0]]?.note, "Only after tests", "before the doc is opened again"); }
    const doc = page.docs.docs.find((one) => one.key === moved);
    answers.notes.forEach((note) => { if (note.typed) note.typed = 1; });
    answers.tick(doc);
    const all = host.state.shared["tc.docs.answers"];
    assert.equal(all[moved].said[page.q[0]]?.note, "Only after tests", how);
    assert.equal(all[KEY]?.said[page.q[0]]?.note, undefined, "and not where it was");
    assert.equal(answers.notes.get(`${moved}|${page.q[0]}`).input, input);
    input.set_value("Only after tests pass"); input.listeners.change({}, page.cx); input.listeners.blur({}, page.cx);
    assert.equal(host.state.shared["tc.docs.answers"][moved].said[page.q[0]].note, "Only after tests pass");
  }
});

test("an answer that was on its way when its session took the verdict out is still logged", async () => {
  const page = await open(), list = host.state.exec, logged = [];
  host.state.exec = async (command, args, ...more) => { if (args?.[2] === "decided") { logged.push(args.at(-1)); return { code: 0, stdout: "", stderr: "" }; } return list(command, args, ...more); };
  host.state.hc = async () => { page.files["picks.md"] = page.files["picks.md"].replace(/^Verdict:.*$/m, ""); return { code: 0, stdout: "", stderr: "" }; };
  await page.click(page.choice(0, "b")); await page.click(page.choice(1, "a")); await page.click("answers-send"); await settle();
  assert.deepEqual(logged, ["20b and 21a: The reader; Yes"]);
});

test("a question sent back whose session has closed says HQ gets it, never that HQ stopped", async () => {
  const keeper = { ...working, address: "t1", name: "keeper", labels: { "tc.agent": "hq" } }, page = await answered(back);
  page.look(5);
  host.state.terminals = [keeper];
  page.look(5); page.look(6);
  assert.equal(kept()[page.q[0]].returned, true);
  assert.match(bar(page), /HQ has closed, so keeper gets these\./);
  assert.doesNotMatch(bar(page), /stopped/);
});

test("a note HQ passes on isn't asked again while a new session of that name works on it", async () => {
  const keeper = { ...working, address: "t1", name: "keeper", labels: { "tc.agent": "hq" } }, nav = { ...working, address: "t30", name: "nav" };
  const page = await open({ from: { address: "t14", name: "nav" }, terminals: [keeper] });
  page.type(0, "Show me two more."); await page.click(page.choice(1, "a")); await page.click("answers-send");
  const at = (m) => follow([page.docs.doc()], Date.now() + m * 60_000), returned = () => kept()[page.q[0]].returned;
  const { reworking } = await loadMod("../shared/sent-back.js");
  assert.deepEqual([kept()[page.q[0]].asked.who, kept()[page.q[0]].asked.via], ["nav", true]);
  assert.deepEqual([...reworking()], [["t1", ["20"]]], "HQ's row says what it's on until then");
  host.state.terminals = [{ ...keeper, status: "idle" }, nav]; at(2); at(3);
  assert.deepEqual([...reworking()], [["t30", ["20"]]]);
  assert.equal(returned(), false);
  host.state.terminals = [{ ...keeper, status: "idle" }, { ...nav, status: "idle" }]; at(4); at(5);
  assert.equal(returned(), true);
});

test("a question sent back stays quiet while its session works, and asks again when it stops with the same choices", async () => {
  const page = await answered(back);
  assert.equal(kept()[page.q[0]].back, true);
  assert.ok(!kept()[page.q[1]].back, "one with a pick is answered");
  page.look(5);
  assert.ok(!page.asks());
  host.state.terminals = [resting];
  page.look(5);
  page.look(6);
  assert.ok(page.asks());
  assert.equal(kept()[page.q[0]].returned, true);
  assert.ok(kept()[page.q[1]].sent, "the other stays answered");
  assert.match(bar(page), /HQ stopped with the same choices for 20\./);
  // What was said went, so the box is empty and nothing would send it again.
  page.docs.answers.ready(page.docs.doc());
  assert.equal(page.docs.answers.notes.get(page.docs.answers.noteKey(page.docs.doc(), { key: page.q[0] })).input.value(), "");
  assert.deepEqual(page.docs.answers.waiting(page.docs.doc()), []);
  assert.match(text(page.at("answer-bar")), /1 of 2 sent/);
  assert.match(text(page.at(`told-${page.q[0]}`)), /^Your last note.*Sent.*Show me two more\.$/);
  await page.click(page.choice(0, "a"));
  assert.doesNotMatch(bar(page), /stopped/);
});

test("a question folding while it's off screen with no time gives up its place", async () => {
  const page = await open({ terminals: [working] }), { docs } = page, doc = docs.doc();
  [null, ...doc.blocks].forEach((_b, i) => docs.heights.set(`${doc.key}|${i}`, 900));
  docs.scrolls.get(doc.key).viewport_size = () => ({ width: 1000, height: 400 }); docs.held = null; page.at("answer-bar");
  const second = (await loadMod("tc-docs/questions.js")).questionsIn(doc)[1], piece = `piece-${doc.key}|${second.options[1].at + 1}`;
  docs.pieces.ahead = 0.5; docs.pieces.enough = 0; assert.ok(!page.at(piece));
  host.state.shared["tc.docs.answers"] = { [KEY]: { said: { [second.key]: { pick: "a", sent: Date.now(), asked: { to: "t14" } } } } };
  docs.pieces.movedAt = 0; assert.ok(page.at(piece), "it's drawn again, as nothing");
  docs.held = null; docs.motion.folds.clear(); page.at("answer-bar"); assert.ok(!page.at(piece), "known by now");
  docs.search.open = true; docs.pieces.movedAt = 0; assert.ok(page.at(piece), "Find unfolds it, so it's measured open");
});

test("the note being typed in stays on the page when it's scrolled away with no time to draw it", async () => {
  const page = await open({ terminals: [working] }), { docs } = page, doc = docs.doc(), q = page.q[1];
  [null, ...doc.blocks].forEach((_b, i) => docs.heights.set(`${doc.key}|${i}`, 900));
  docs.scrolls.get(doc.key).viewport_size = () => ({ width: 1000, height: 400 }); docs.held = null; page.at("answer-bar");
  docs.pieces.ahead = 0.5; docs.pieces.enough = 0; page.at("answer-bar"); assert.ok(!page.at(`note-${q}`));
  docs.answers.notes.get(docs.answers.noteKey(doc, { key: q })).focused = true;
  assert.ok(page.at(`note-${q}`));
});

test("a question sent back is asked afresh when its session says the new choices are ready", async () => {
  const page = await answered(back);
  askNow(page.docs.doc());
  assert.ok(page.asks());
  const { note, sent, returned, told } = kept()[page.q[0]];
  assert.deepEqual([note, sent, returned, told.text], ["", null, undefined, "Show me two more."], "the last round's note is only what was said");
  // With other choices it's another question, which has the note too, until it's answered.
  await page.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  page.look();
  const [changed] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.match(text(page.at(`told-${changed.key}`)), /Show me two more\.$/);
  await page.click(`choice-${changed.key}-a`);
  await page.click("answers-send");
  assert.ok(!page.at(`told-${changed.key}`));
});

test("a question sent back counts as worked on until its session asks it another way or the doc is settled", async () => {
  const { reworking } = await loadMod("../shared/sent-back.js");
  for (const [from, to] of [["- **b. The reader.** Nicest.", "- **b. The page.** Nicest."], ["needs you: two questions", "good, all settled"]]) {
    const page = await answered(back);
    assert.deepEqual([...reworking()], [["t14", ["20"]]]);
    await page.edit(from, to);
    page.look();
    assert.deepEqual([...reworking()], []);
  }
});

test("an answer from before these were kept is left as it was", async () => {
  const page = await answered(picked), old = Object.fromEntries(Object.entries(kept()).map(([key, { pick, note, sent }]) => [key, { pick, note, sent }]));
  host.state.shared["tc.docs.answers"][KEY].said = old;
  host.state.terminals = [resting];
  page.look();
  page.look(5);
  assert.deepEqual(kept(), old);
  assert.ok(!page.asks());
});

test("another question with an answered one's number and choices is asked", async () => {
  const page = await answered(picked);
  await page.edit("Which direction?", "Delete the old docs for good?");
  page.look();
  assert.ok(page.asks());
  const [q] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.equal(kept()[q.key], undefined);
});

test("new choices ask at once under the same verdict, but not once you mark the doc done", async () => {
  const page = await answered(back);
  await page.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  page.look();
  assert.ok(page.asks());
  page.look();
  const { setDone } = await loadMod("tc-docs/store.js");
  setDone(page.docs.doc(), true);
  page.look();
  page.look(10);
  assert.ok(!page.asks(), "done by hand stays done");
});

test("a doc with a new verdict and new choices that you mark done by hand stays done", async () => {
  const page = await answered(back);
  await page.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  await page.edit("needs you: two questions", "needs you: one more look");
  page.look();
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), true);
  page.look();
  assert.ok(!page.asks());
});

test("a question added while its doc's new verdict waits is asked at once", async () => {
  const page = await answered(picked);
  await page.edit("needs you: two questions", "needs you: one more");
  page.look();
  assert.ok(!page.asks());
  page.files["picks.md"] += "\n## 22. Which icon?\n\n- **a. A leaf.** Recommended: calm.\n- **b. A star.** Loud.\n";
  await page.docs.load(page.cx);
  page.look();
  assert.ok(page.asks());
});

test("a question sent back survives a pause: it asks again with the same choices once its session stops", async () => {
  for (const pause of ["paused: reworking 20", "good, one moment"]) {
    const page = await answered(back);
    await page.edit("needs you: two questions", pause);
    page.look();
    await page.edit(pause, "needs you: two questions");
    page.look();
    assert.ok(!page.asks(), pause);
    host.state.terminals = [resting];
    page.look(5);
    page.look(6);
    assert.ok(page.asks(), pause);
  }
});

test("a session with only its own background command left has stopped, after a few minutes", async () => {
  const page = await answered(back);
  host.state.terminals = [{ ...HQ, status: "working", report: { app: "claude-code", state: "done", msg: "" }, records: { b1: { app: "claude-code", state: "working" } } }];
  page.look(2);
  page.look(4);
  assert.ok(!page.asks(), "it may be a test run");
  page.look(8);
  assert.ok(page.asks());
});

test("a question sent to a session that has closed comes back, and keeps no other doc from asking", async () => {
  const page = await answered(back);
  host.state.terminals = [{ ...HQ, address: "t99", name: "someone-else" }];
  page.look(5);
  page.look(6);
  assert.ok(page.asks());
});

test("a doc you marked done with a question still open stays done when its session stops", async () => {
  const page = await open({ terminals: [working] }), { say } = await loadMod("../shared/doc-answers.js");
  say(page.docs.doc(), { key: page.q[0] }, { pick: null, note: "Show more", sent: Date.now(), back: true, asked: { id: "20", to: "t14" } });
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), true);
  host.state.terminals = [resting];
  for (const minutes of [5, 6, 7]) follow([page.docs.doc()], Date.now() + minutes * MIN);
  assert.ok(done());
});

test("a title that only contains the old one is another question", async () => {
  const { isReworded, sameAs } = await loadMod("../shared/sent-back.js"), of = (title) => ({ id: "21", title, options: [{ letter: "a", label: "Yes" }, { letter: "b", label: "No" }] });
  const same = (one, other) => isReworded({ of: sameAs(of(one)), title: one }, of(other));
  for (const [one, other] of [["Keep the tabs?", "Don't keep the tabs?"], ["The menu?", "Delete the menu?"], ["Archive the docs?", "Archive the docs, then delete the docs for good?"]]) assert.equal(same(one, other), false, other);
  assert.equal(same("Keep the tabs?", "Should we keep the tabs?"), true);
});

test("a yes never carries over to a question that says something else, however few words changed", async () => {
  const { isReworded, sameAs } = await loadMod("../shared/sent-back.js"), of = (title) => ({ id: "21", title, options: [{ letter: "a", label: "Yes" }, { letter: "b", label: "No" }] });
  const same = (one, other) => isReworded({ of: sameAs(of(one)), title: one }, of(other));
  for (const [one, other] of [["Should we enable public file sharing?", "Should we disable public file sharing?"], ["Replace the old list with the new list?", "Replace the new list with the old list?"], ["Delete the old branch in each repo?", "Delete the old branches in each repo?"],
    ["Keep the tabs and the menu?", "Keep the tabs or the menu?"], ["Write the helper in C++?", "Write the helper in C#?"], ["Keep docs for 5 days?", "Keep docs for 50 days?"], ["Move the docs, notes and plans to Home?", "Move the docs, notes and plans from Home?"],
    ["Remove the Go service?", "Remove the service?"], ["Should we go live?", "Should we live?"], ["Delete the IT folder?", "Delete the folder?"], ["IT folder: delete it?", "Folder: delete it?"], ["Deploy to staging?", "Deploy to staging and production?"]]) assert.equal(same(one, other), false, other);
  assert.equal(same("Which direction?", "Which direction should it go?"), true);
  assert.equal(same("Should We Keep It?", "Should we keep it?"), true);
  for (const other of ["Enable **public** file sharing", "Should we enable \u201cpublic\u201d file sharing?", "Should we enable public file sharing \u2014 ?"]) assert.equal(same("Should we enable public file sharing?", other), true, other);
  assert.equal(same("Go?", "Should it?"), false, "with nothing left to compare it's asked again");
});

test("a doc whose question turns into its opposite asks again", async () => {
  const page = await open({ terminals: [working], body: PICKS.replace("Which direction?", "Should we enable public file sharing?") });
  for (const nth of [0, 1]) await page.click(page.choice(nth, "a"));
  await page.click("answers-send");
  page.files["picks.md"] = page.files["picks.md"].replace("enable public", "disable public");
  await page.docs.load(page.cx);
  follow([page.docs.doc()], Date.now());
  const [q] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.equal(kept()[q.key], undefined);
  assert.notEqual(done(), page.docs.doc().verdict.text);
});

test("a doc that asks for a question on HQ's board stops asking once that's answered there", async () => {
  const LATER = Date.now() + 1e9, board = (id, more = {}) => ({ [`board-${id}`]: { pick: "a", sent: LATER, back: false, asked: { id }, ...more } });
  const { settleNamed } = await loadMod("tc-docs/answers.js"), { needsYou } = await loadMod("tc-docs/docs.js"), { state, setDone } = await loadMod("tc-docs/store.js");
  const page = async (verdict, rest = "Text.\n") => {
    const { docs } = await open({ body: `# Picks\n\nVerdict: needs you: ${verdict}\n\n${rest}` }), doc = docs.docs.find((one) => one.key === KEY);
    return { doc, after: (said) => { host.state.shared["tc.side.answers"] = { said }; settleNamed(docs.docs); settleNamed(docs.docs); return needsYou(doc, state()); } };
  };
  const needs = async (verdict, said, rest) => (await page(verdict, rest)).after(said);
  assert.equal(await needs("answer question 164 in the HQ chat, whether this goes live", board("164")), false);
  assert.equal(await needs("answer question 164 in the HQ chat", board("165")), true, "another one");
  assert.equal(await needs("three picks left, questions 172, 174 and 177", { ...board("172"), ...board("174") }), true, "one still open");
  assert.equal(await needs("three picks left, questions 172, 174 and 177", { ...board("172"), ...board("174"), ...board("177") }), false);
  assert.equal(await needs("pick a width (196)", board("196", { back: true })), true, "sent back for another round");
  assert.equal(await needs("pick a width (196)", board("196", { sent: null })), true, "picked and not sent");
  assert.equal(await needs("pick a width (196)", board("196", { sent: 1 })), true, "answered before the doc asked");
  assert.equal(await needs("look at 164 pictures", board("164")), true, "a number that isn't a question");
  const own = "## 20. Which way?\n\n- **a. This.** It fits.\n- **b. That.** It stays.\n";
  assert.equal(await needs("answer question 164", board("164"), own), true, "the doc has a question of its own open");
  assert.equal(await needs("answer question 164", board("164"), own.replace("- **b. That.** It stays.", "- **c. That.** It stays.")), true, "and one it couldn't read");

  const { doc, after } = await page("answer question 164 in the HQ chat");
  assert.equal(after(board("164")), false);
  setDone(doc, false);
  assert.equal(after(board("164")), true, "asked again with Undo, it stays");
  assert.equal(after(board("164", { sent: LATER + 5 })), false, "until there's a new answer");
  assert.equal(after(board("164", { sent: null, was: { pick: "a", sent: LATER + 5 } })), true, "one changed since asks again");
  assert.equal(after(board("164", { sent: LATER + 5 })), false, "and not once the change is taken back");
  assert.equal(after(board("164", { sent: LATER + 9, back: true })), true, "nor one sent back");
  assert.equal(after(board("164", { sent: LATER + 12 })), false);
  assert.equal(after({}), false, "HQ clearing the line says nothing");

  const byHand = await page("answer question 165 in the HQ chat");
  assert.equal(byHand.after({}), true);
  setDone(byHand.doc, true);
  assert.equal(byHand.after(board("165")), false);
  setDone(byHand.doc, false);
  assert.equal(byHand.after(board("165")), true, "answered while it was marked done by hand, Undo stays too");

  const three = await page("three picks left, questions 172, 174 and 177");
  assert.equal(three.after(board("172")), true);
  assert.equal(three.after({ ...board("172", { sent: null, was: { pick: "a", sent: LATER } }), ...board("174") }), true);
  assert.equal(three.after(board("177")), true, "172 was changed and never sent again");
  assert.equal(three.after(board("172", { sent: LATER + 3 })), false, "HQ took each line off its board once it was answered");
});

// A doc that asks for questions 20 and 21, with 20 in it and 21 on HQ's board.
const MIXED = "# Picks\n\nVerdict: needs you: answer questions 20 and 21\n\n## 20. Which way?\n\n- **a. This.** It fits.\n- **b. That.** It stays.\n";
async function mixed(body = MIXED) {
  const { settleNamed } = await loadMod("tc-docs/answers.js"), { needsYou } = await loadMod("tc-docs/docs.js"), { state, setDone } = await loadMod("tc-docs/store.js");
  const page = await open({ terminals: [working], body }), all = () => page.docs.docs, look = () => { follow(all()); settleNamed(all()); return needsYou(page.docs.doc(), state()); };
  const onBoard = (id, more = {}) => { host.state.shared["tc.side.answers"] = { open: ["21"], said: { [id]: { pick: "a", sent: Date.now() + 1e9, back: false, asked: { id }, ...more } } }; };
  const here = async () => { await page.click(page.choice(0, "a")); await page.click("answers-send"); };
  host.state.shared["tc.side.answers"] = { open: ["21"], said: {} };
  look();
  return { page, look, onBoard, here, setDone };
}

test("a doc that asks for a question of its own and one on HQ's board stays until both are answered, whichever is first", async () => {
  const own = await mixed();
  await own.here();
  assert.equal(done(), undefined, "21 is still open on the board");
  assert.equal(own.look(), true);
  assert.match(bar(own.page), /Answer the rest in chat\./);
  own.onBoard("21");
  assert.equal(own.look(), false);
  host.state.terminals = [resting];
  for (const minutes of [2, 3, 4]) follow([own.page.docs.doc()], Date.now() + minutes * MIN);
  assert.equal(own.look(), false, "nor once its session stops, since all of it is answered");

  const board = await mixed();
  board.onBoard("21");
  assert.equal(board.look(), true);
  await board.here();
  assert.equal(board.look(), false);
  board.onBoard("21", { sent: null, was: { pick: "a", sent: 1 } });
  assert.equal(board.look(), true, "changed on the board since");
});

test("a doc waits only for a number that's on HQ's board, and not once HQ takes it off", async () => {
  for (const [verdict, title] of [["answer question 1", "Question 1: Which way?"], ["answer question 1", "Q1. Which way?"], ["pick a layout (2)", "Which layout?"], ["pick the roadmap (2026)", "3. Which roadmap?"]]) {
    const { look, here } = await mixed(MIXED.replace("answer questions 20 and 21", verdict).replace("20. Which way?", title));
    await here();
    assert.equal(look(), false, `${verdict}, ${title}`);
  }
  for (const terminal of [working, resting]) {
    const { look, here } = await mixed();
    host.state.terminals = [terminal];
    await here();
    assert.equal(look(), true);
    host.state.shared["tc.side.answers"] = { open: [], said: {} };
    assert.equal(look(), false);
  }
});

test("a new request for numbers HQ's board doesn't have yet is still asked", async () => {
  const { page, look, here } = await mixed(MIXED.replace("questions 20 and 21", "question 20"));
  await here();
  host.state.terminals = [resting];
  page.files["picks.md"] = MIXED.replace("questions 20 and 21", "questions 30 and 31");
  await page.docs.load(page.cx);
  look();
  assert.equal(look(), true);
});

test("a doc that finished before its number was on HQ's board asks again once it is, unless it was marked done by hand", async () => {
  const at = (open) => { host.state.shared["tc.side.answers"] = { open, said: {} }; };
  const early = await mixed();
  at([]); early.look();
  await early.here();
  assert.equal(early.look(), false);
  at(["21"]);
  assert.equal(early.look(), true);
  early.setDone(early.page.docs.doc(), true);
  assert.equal(early.look(), false);
  assert.equal(early.look(), false);
});

test("a doc held while its session works, asked again and then marked done by hand, stays done once that session stops", async () => {
  const { page, look, here, setDone } = await mixed(MIXED.replace("questions 20 and 21", "question 20"));
  await here();
  page.files["picks.md"] = MIXED.replace("questions 20 and 21", "question 30");
  await page.docs.load(page.cx);
  assert.equal(look(), false);
  host.state.shared["tc.side.answers"] = { open: ["30"], said: {} };
  assert.equal(look(), true);
  setDone(page.docs.doc(), true);
  host.state.terminals = [resting];
  for (const minutes of [2, 3, 4]) follow([page.docs.doc()], Date.now() + minutes * MIN);
  assert.equal(look(), false);
});

test("a board question that another doc has too counts for the doc that only asks for its number", async () => {
  const { look, here } = await mixed(), other = (answer) => { host.state.shared["tc.docs.answers"]["~/other.md"] = { said: { k1: answer } }; };
  await here();
  host.state.shared["tc.side.answers"] = { open: ["21"], said: {}, links: { line: { doc: "~/other.md", key: "k1", id: "21" } } };
  assert.equal(look(), true);
  other({ pick: "a", sent: Date.now() + 1e9 });
  assert.equal(look(), false);
  other({ pick: "b", sent: null, was: { pick: "a", sent: 1 } });
  assert.equal(look(), true, "changed since");
});

test("a mixed doc asked again with Undo stays open until there's a new answer", async () => {
  const { page, look, onBoard, here, setDone } = await mixed();
  onBoard("21"); look();
  await here();
  assert.equal(look(), false);
  setDone(page.docs.doc(), false);
  assert.equal(look(), true);
  assert.equal(look(), true);
});

test("a doc's new request for a question on HQ's board is asked at once, though its session works on", async () => {
  const { page, look } = await mixed(MIXED.replace("questions 20 and 21", "question 20"));
  await page.click(page.choice(0, "a")); await page.click("answers-send");
  assert.equal(look(), false);
  page.files["picks.md"] = MIXED.replace("questions 20 and 21", "question 21");
  await page.docs.load(page.cx);
  assert.equal(look(), true);
});

test("an answer from before the doc asked for that number again doesn't count", async () => {
  const { page, look, here } = await mixed(MIXED.replace("questions 20 and 21", "question 20")), { say } = await loadMod("../shared/doc-answers.js");
  say(page.docs.doc(), { key: "old" }, { pick: "a", sent: 1, asked: { id: "21" } });
  page.files["picks.md"] = MIXED;
  await page.docs.load(page.cx);
  look();
  await here();
  assert.equal(look(), true);
});

test("a question answered on the doc and then taken out of it isn't waited for", async () => {
  const two = `${MIXED}\n## 21. Which size?\n\n- **a. Small.** Fits.\n- **b. Large.** Reads.\n`, { page, look } = await mixed(two);
  await page.click(page.choice(1, "a")); await page.click("answers-send");
  page.files["picks.md"] = MIXED;
  await page.docs.load(page.cx);
  assert.equal(look(), true);
  await page.click(page.choice(0, "a")); await page.click("answers-send");
  assert.equal(look(), false);
});

test("changing a board answer in the sidebar makes its doc ask again, until the change is taken back", async () => {
  const page = await open({ body: "# Picks\n\nVerdict: needs you: answer question 164 in the HQ chat\n\nText.\n" }), doc = page.docs.docs.find((one) => one.key === KEY);
  const { settleNamed } = await loadMod("tc-docs/answers.js"), { needsYou } = await loadMod("tc-docs/docs.js"), { state } = await loadMod("tc-docs/store.js"), { Answering } = await loadMod("tc-side/answering.js");
  const side = new Answering(), board = [{ number: "164", who: "nav", text: "Go live?", doc: null, options: [{ letter: "a", label: "yes", why: "" }, { letter: "b", label: "wait", why: "" }] }], group = () => side.groups(board, { address: "t4", name: "hq" })[0];
  const pick = (letter) => side.pick(group(), group().asks[0], letter), asks = () => { settleNamed(page.docs.docs); return needsYou(doc, state()); };
  assert.equal(asks(), true);
  pick("a"); assert.equal(asks(), true, "picked and not sent");
  await side.send(group(), page.cx); assert.equal(asks(), false);
  pick("b"); assert.equal(asks(), true);
  pick("a"); assert.equal(asks(), false);
  pick("b"); assert.equal(asks(), true);
  await side.send(group(), page.cx); assert.equal(asks(), false);
  board[0] = { ...board[0], options: [{ letter: "a", label: "tonight", why: "" }, { letter: "b", label: "tomorrow", why: "" }] };
  side.forget(board); assert.equal(asks(), true, "asked again with other choices");
  assert.equal(side.waiting(group()).length, 0);
  board.length = 0; side.forget(board); assert.equal(asks(), true, "taken off the board with no answer");
});

test("a verdict names its questions only when they're clearly all it asks", async () => {
  const { numbersIn } = await loadMod("tc-docs/answers.js");
  for (const [verdict, numbers] of [
    ["Pick on four ideas for your setup (118 to 121)", "118,119,120,121"], ["Answer questions 118-120", "118,119,120"], ["Answer questions 20 TO 22", "20,21,22"], ["Answer questions 118 & 119", "118,119"],
    ["Pick the page's layout, question 168", "168"], ["Answer question 164 in the HQ chat, whether this goes live without a fourth review", "164"], ["Three picks left, questions 172, 174 and 177", "172,174,177"], ["Pick which of the six merged lines go in (91), and how long a spinner waits (92)", "91,92"],
  ]) assert.equal(numbersIn(verdict)?.join(), numbers, verdict);
  for (const verdict of ["Answer question 118, then 119", "Pick a width (118), then say go on the build", "Sign in to GitHub, then answer question 118 in the HQ chat", "Sign in to GitHub and answer question 118",
    "Built as you picked (164), say if it ships", "Pick which of the lines go in (88), then two smaller questions (89, 90)", "The go to push steps 3 to 6, which are built and tested (12/20)", "Answer question 118. Sign in after", "Pick a name",
    "Answer question 164 and the go to push", "Answer question 164, your go on the push", "Answer question 164 with your go on the push", "Answer question 164, a sign-in to GitHub", "Answer question 164 (and sign in to GitHub)",
    "Answer question 164 - approve the push", "Answer question 164 — approve the push", "Answer question 164 & approve the push", "Answer question 164 plus sign in to GitHub", "Sign in to GitHub, question 164", "Approve the push (164)",
    "Pick a width (118), and whether to push", "Pick which lines go in (91), and how long a spinner waits", "Answer question 164 and whether this goes live", "Answer question 164 as well as the push", "Answer question 164 after you sign in to GitHub", "Answer questions 118-20"]) assert.equal(numbersIn(verdict), null, verdict);
});

test("the row over the page hears that a doc no longer asks only once its last answer has closed up", async () => {
  const body = PICKS.slice(0, PICKS.indexOf("\n## 21."));
  const page = await open({ body, panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1", name: "Docs" }], focused: { tab: "tab1", pane: "p2" }, spaces: [{ id: "s", tabs: [{ id: "tab1", name: "Docs" }] }] }), { docs, cx } = page, waits = [];
  cx.sleep = (ms) => (ms > 100 ? new Promise(() => {}) : Promise.resolve()); // It never ends here.
  docs.at = "tab1"; docs.saying = null; cx.timer.after = (ms, fn) => { waits.push([ms, fn]); return waits.length; };
  const due = (upTo) => waits.splice(0).filter(([ms, fn]) => { if (ms > upTo) return true; fn(cx); return false; }), asks = () => host.state.shared["tc.docs.bar"].tab1.docs.map((doc) => doc.asks);
  await page.click(page.choice(0, "b")); page.draw(); due(0);
  assert.deepEqual(asks(), [true]);
  const send = page.at("answers-send"); due(0); send.handlers.on_click({}, cx); await settle(); page.draw();
  const later = due(0); assert.deepEqual(asks(), [true], "nothing draws the page again while it closes");
  for (const [, fn] of later) fn(cx);
  assert.deepEqual(asks(), [false]);
});

test("the Inbox gets the picture right above a question's choices, else the first among them, and none from anywhere else in its doc", async () => {
  const ask = (n, over = "", among = "") => `## ${n}. Which ${n}?\n\n${over}- **a. One.** Recommended: it fits.\n\n${among}- **b. Two.**\n`;
  const page = await open({ body: `# Picks\n\nVerdict: needs you: six.\n\n![Not one](not.png)\n\nWords.\n\n${ask(20, "![Over](over.png)\n\n")}\n${ask(21, "", "![Among](among.png)\n\n")}\n${ask(22)}\n${ask(23, "Today:\n\n![Today](today.png)\n\nThe looks:\n\n![Looks](looks.png)\n\n")}\n![Shared](shared.png)\n\n${ask(24)}\n${ask(25, "![Own](own.png)\n\n")}` });
  const { publishQuestions } = await loadMod("tc-docs/answers.js"), { Answering } = await loadMod("tc-side/answering.js"), doc = page.docs.doc();
  publishQuestions([doc]);
  const board = ["20", "21", "22", "23", "24", "25"].map((number) => ({ number, who: "picks", text: `Which ${number}`, pick: `${number}a`, options: [], doc: doc.path }));
  const pictures = new Answering().groups(board, { address: "t14", name: "hq" })[0].asks.map(({ picture }) => picture && [picture.file.split("/").at(-1), doc.blocks[picture.index].alt, picture.at === doc.at]);
  assert.deepEqual(pictures, [["over.png", "Over", true], ["among.png", "Among", true], undefined, ["looks.png", "Looks", true], ["shared.png", "Shared", true], ["own.png", "Own", true]]);
});
