import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, icons, style, text } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { scaledTo } from "./zoom.js";

const settle = () => new Promise((resolve) => setImmediate(resolve));
const DIR = "/fake/home/.claude/plans", KEY = "~/.claude/plans/plan.md";
const PLAN = "# Plan\n\nVerdict: good, nothing for you.\n\n**TL;DR**\n\n- Short one.\n\n## One\n\nFirst part.\n\nSecond part.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n";
const ASKS = "# Plan\n\nVerdict: needs you: one question.\n\nWhy we ask.\n\n## 20. Which way?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The reader.** Nicest.\n\n## 21. Now?\n\n- **a. Yes.** Recommended: now.\n- **b. No.** Later.\n";
const HQ = { address: "t14", name: "hq", state: "live", labels: { "tc.agent": "hq" }, report: { app: "claude-code" }, cwd: "/work", created_ms: 1 };

function context(copied) {
  const cx = { notify() {}, theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }), stop_propagation() {}, sleep: () => Promise.resolve(), write_to_clipboard: (words) => copied.push(words), focus_handle: () => ({ focus() {} }), timer: { every() {}, after() {} } };
  cx.spawn = (fn) => { fn(cx); };
  return cx;
}
// The page open on the doc, whose session is HQ unless `from` says it isn't known.
async function open({ body = PLAN, terminals = [HQ], from = { address: "t14", name: "hq" }, hc } = {}) {
  for (const one of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) one.box = one.left = null; // What the test before was typing.
  const files = { "plan.md": body }, sent = [], copied = [];
  let saves = 0;
  host.reset({
    appHome: tempFolder("docs-comments-"), window: { platform: "macos", visible: true }, terminals,
    exec: async () => ({ code: 0, stdout: Object.entries(files).map(([name, b]) => `${Date.now() + saves++} ${b.length} ${DIR}/${name}`).join("\n"), stderr: "" }),
    readTextFile: async (path) => files[path.slice(path.lastIndexOf("/") + 1)] ?? null,
    hc: hc ?? (async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; }),
    shared: from ? { "tc.docs.answers": { [KEY]: { from, said: {} } } } : {},
  });
  const { default: Docs } = await loadMod("tc-docs/main.js");
  const page = async () => {
    const cx = context(copied), docs = new Docs();
    docs.init(null, cx); docs.pieces.ahead = Infinity;
    await settle();
    docs.width = 1400; docs.show(KEY, cx);
    const draw = () => docs.render(cx), at = (id) => find(draw(), id), click = async (id) => { at(id).handlers.on_click({}, cx); await settle(); };
    const part = (words) => docs.doc().blocks.findIndex((b) => (b.text ?? "").includes(words));
    const hover = (index, on = true) => { (at(`near-${KEY}|${index}`) ?? at(`part-${KEY}|${index}`)).handlers.on_hover(on, cx); };
    const type = (words) => { const { input } = docs.comments; input.set_value(words); input.listeners.change({}, cx); };
    const write = async (words, note) => { const i = part(words); hover(i); await click(`comment-${i}`); type(note); await click("comment-add"); };
    const save = async (next) => { files["plan.md"] = next; await docs.load(cx); docs.comments.tick(docs.doc()); };
    return { docs, cx, draw, at, click, part, hover, type, write, save };
  };
  return { ...(await page()), files, sent, copied, page };
}
const kept = () => host.state.shared["tc.docs.comments"]?.[KEY] ?? { list: [], drafts: [] };
const ids = () => kept().list.map((c) => c.id);
const under = (page, index) => text(find(page.draw(), `piece-${KEY}|${index + 1}`));

test("parts passing under the pointer as the page scrolls don't draw it again, and the button comes once it's still", async () => {
  const page = await open(), { docs, cx } = page, i = page.part("First"), shows = () => page.at(`comment-${i}`) !== null;
  let drawn = 0; cx.notify = () => { drawn++; };
  page.draw(); page.draw(); // Twice, so the page knows where its pieces are.
  docs.pieces.movedAt = Date.now() + 5; docs.pieces.moving = () => true;
  page.hover(i); assert.deepEqual([drawn, shows()], [0, false]);
  docs.pieces.moving = () => false;
  docs.followScroll(cx); assert.deepEqual([drawn > 0, shows()], [true, true]);
  assert.equal(docs.comments.pointsElsewhere(), false, "and that's all");
});

test("the button shows only beside the part the pointer is on, and opens a box under it", async () => {
  const page = await open(), i = page.part("First");
  assert.equal(findAll(page.draw(), (n) => /^comment-\d+$/.test(n.elementId)).length, 0);
  page.hover(i);
  assert.deepEqual(findAll(page.draw(), (n) => /^comment--?\d+$/.test(n.elementId)).map((n) => n.elementId), [`comment-${i}`]);
  await page.click(`comment-${i}`);
  assert.ok(find(page.at(`piece-${KEY}|${i + 1}`), "comment-box"));
  page.hover(i, false);
  assert.equal(page.at(`comment-${i}`), null);
  assert.equal(page.at("answer-bar"), null, "nothing to send yet");
});

test("a paragraph, a heading, a table, a point of the TL;DR and the verdict all take one", async () => {
  const page = await open(), all = [page.part("Second"), page.part("One"), page.part("| a"), page.part("Short"), -1];
  for (const i of all) { page.hover(i); await page.click(`comment-${i}`); page.type(`on ${i}`); await page.click("comment-add"); }
  assert.deepEqual(kept().list.map((c) => c.on.kind), ["text", "h2", "table", "text", "verdict"]);
  assert.match(text(page.at("tldr")), /Short one\.on \d.*Not sent yet/s, "in the card, under its point");
  assert.match(text(page.at("top-card")), /nothing needs you.*on -1/is);
  assert.match(text(page.at("answer-bar")), /^5 unsent comments/);
});

test("every comment goes in one message to the doc's session, and then says when", async () => {
  const page = await open();
  await page.write("First", "Why first?"); await page.write("Second", "Drop it.");
  assert.deepEqual(page.sent, []);
  await page.click("answers-send");
  assert.deepEqual(page.sent, [["send", "t14", `My comments on "Plan", from Docs (${DIR}/plan.md):\n\nComment 1: on the paragraph in "One"\n   > First part.\n   Why first?\n\nComment 2: on the paragraph in "One"\n   > Second part.\n   Drop it.`]]);
  assert.match(under(page, page.part("First")), /First part\.Why first\?Sent \d+:\d\d[ap]m/);
  assert.match(text(page.at("answer-bar")), /^Sent to HQ at \d+:\d\d[ap]m$/);
  await page.click("answers-send").catch(() => {});
  assert.equal(page.sent.length, 1, "and not again");
});

test("answers and comments go together, each as what it is, and comments alone leave the questions asking", async () => {
  const page = await open({ body: ASKS }), { questionsIn } = await loadMod("tc-docs/questions.js"), [q] = questionsIn(page.docs.doc());
  await page.write("Why we", "Say more.");
  await page.click("answers-send");
  assert.equal(page.sent.length, 1);
  assert.match(text(page.at("answer-bar")), /^0 of 2 answered/);
  assert.equal(page.at("undo-done"), null, "it still needs an answer");
  await page.click(`choice-${q.key}-b`); await page.write("Which way", "Is there a third?");
  assert.match(text(page.at("answer-bar")), /^1 of 2 answered, 1 unsent comment/);
  await page.click("answers-send");
  assert.equal(page.sent[1][2], `20b\n\nAnswered in Docs, on "Plan".\n\nApart from those answers, my comments on parts of that doc (${DIR}/plan.md):\n\nComment 1: on the heading\n   > 20. Which way?\n   Is there a third?`);
  assert.equal(host.state.shared["tc.docs.answers"][KEY].said[q.key].pick, "b");
});

test("a question's choices get no button, since their note is right under them", async () => {
  const page = await open({ body: ASKS });
  assert.equal(page.at(`part-${KEY}|${page.part("The list")}`).handlers.on_hover, undefined);
});

test("words still in the box go with Send, and an empty box doesn't", async () => {
  const page = await open(), i = page.part("First");
  page.hover(i); await page.click(`comment-${i}`); page.type("Not added yet");
  assert.match(text(page.at("answer-bar")), /^1 unsent comment/);
  await page.click("answers-send");
  assert.match(page.sent[0][2], /Not added yet$/);
  assert.equal(page.at("comment-box"), null);
  page.hover(i); await page.click(`comment-${i}`); page.type("   "); await page.click("comment-add");
  assert.equal(ids().length, 1, "an empty one is let go");
});

test("a failed send keeps every comment and says so", async () => {
  const page = await open({ hc: async () => ({ code: 1, stdout: "", stderr: "it is busy" }) });
  await page.write("First", "Why?"); await page.click("answers-send");
  assert.match(text(page.at(`float-${page.docs.doc().key}-in`)), /Couldn't send to HQ: .*Your comments are still here\..*1 unsent comment/s);
  assert.match(under(page, page.part("First")), /Why\?Not sent yet/);
});

test("with no session open the same words are copied", async () => {
  const page = await open({ terminals: [], from: null });
  await page.write("First", "Why?");
  assert.match(text(page.at(`float-${page.docs.doc().key}-in`)), /Can't tell which session wrote this, so copy these and paste them there\..*Copy comments/s);
  await page.click("answers-send");
  assert.deepEqual([page.sent, page.copied], [[], [`My comments on "Plan", from Docs (${DIR}/plan.md):\n\nComment 1: on the paragraph in "One"\n   > First part.\n   Why?`]]);
  assert.match(under(page, page.part("First")), /Copied \d/);
});

test("one changed after it went goes again and says so, and one opened and left alone doesn't", async () => {
  const page = await open();
  await page.write("First", "Why?"); await page.click("answers-send");
  const [id] = ids();
  await page.click(`edit-${id}`); assert.match(text(page.at("comment-add")), /Save/);
  await page.click("comment-add");
  assert.ok(kept().list[0].sent, "nothing changed");
  await page.click(`edit-${id}`); page.type("Why now?"); await page.click("comment-cancel");
  assert.deepEqual([kept().list[0].text, kept().drafts], ["Why?", []]);
  await page.click(`edit-${id}`); page.type("Why now?"); await page.click("comment-add");
  assert.match(under(page, page.part("First")), /Why now\?Edited, not sent again/);
  await page.click("answers-send");
  assert.match(page.sent[1][2], /Comment 1, sent before \(\d+:\d\d[ap]m\) and edited since: on the paragraph in "One"/);
});

test("a comment removed while it's being sent, then brought back, isn't sent again", async () => {
  let go; const page = await open({ hc: () => new Promise((resolve) => { go = () => resolve({ code: 0, stdout: "", stderr: "" }); }) });
  await page.write("First", "One.");
  const [one] = ids();
  await page.click("answers-send"); await page.click(`remove-${one}`);
  go(); await settle();
  await page.click(`undo-${one}`);
  assert.ok(kept().list[0].sent, "it went");
  assert.doesNotMatch(text(page.at("answer-bar") ?? { children: [] }), /unsent/);
});

test("a removed comment can be brought back to its place until the doc is left", async () => {
  const page = await open();
  await page.write("First", "One."); await page.write("First", "Two."); await page.write("First", "Three.");
  const [, two] = ids(), all = ids();
  await page.click(`remove-${two}`);
  assert.match(under(page, page.part("First")), /One\..*Removed “Two\.”Undo.*Three\./s);
  assert.match(text(page.at("answer-bar")), /^2 unsent comments/);
  await page.click(`undo-${two}`);
  assert.deepEqual(ids(), all);
  await page.click(`remove-${two}`); page.docs.show(null, page.cx); page.docs.show(KEY, page.cx);
  assert.equal(page.at(`undo-${two}`), null);
});

test("what's written outlasts the doc being left and Herdr being closed, the box included", async () => {
  const page = await open(), i = page.part("Second");
  await page.write("First", "Kept.");
  page.hover(i); await page.click(`comment-${i}`); page.type("Half a thou");
  page.docs.show(null, page.cx);
  assert.equal(kept().drafts[0].text, "Half a thou");
  const again = await page.page();
  assert.match(under(again, again.part("First")), /Kept\./);
  assert.ok(find(again.at(`piece-${KEY}|${i + 1}`), "comment-box"));
  assert.equal(again.docs.comments.input.value(), "Half a thou");
});

test("a save keeps each comment on its part, and one whose part changed says so", async () => {
  const page = await open();
  await page.write("First", "On first."); await page.write("Second", "On second.");
  await page.save(PLAN.replace("## One\n\n", "## One\n\nA new line.\n\n").replace("Second part.", "Not that at all."));
  assert.match(under(page, page.part("First")), /First part\.On first\.Not sent yet/);
  assert.match(under(page, page.part("Not that")), /Not that at all\.On second\.On text that changed\. It said “Second part\.”Not sent yet/);
  await page.click("answers-send");
  assert.match(page.sent[0][2], /on the paragraph in "One", which has changed since I wrote this\n   > Second part\.\n   On second\./);
});

test("a save while the box is open keeps its words and the keyboard", async () => {
  const page = await open(), i = page.part("Second"), { comments } = page.docs;
  page.hover(i); await page.click(`comment-${i}`); comments.input.listeners.focus({}, page.cx); page.type("Half");
  await page.save(PLAN.replace("## One\n\n", "## One\n\nA new line.\n\n"));
  assert.ok(find(page.at(`piece-${KEY}|${page.part("Second") + 1}`), "comment-box"));
  assert.deepEqual([comments.input.value(), comments.typingAt(page.docs.doc())], ["Half", page.part("Second")]);
});

test("two pages on one doc show the same comments, one opened later has the box too, and neither writes over the other", async () => {
  const one = await open(), i = one.part("Second"), early = await one.page();
  host.state.panes = ["p1", "p2", "p3"].map((pane) => ({ pane, mod: "tc-docs", tab: pane }));
  await one.write("First", "From one.");
  assert.match(under(early, i - 1), /From one\./);
  one.hover(i); await one.click(`comment-${i}`); one.type("Half"); one.docs.comments.keep();
  const two = await one.page();
  assert.equal(two.docs.comments.input.value(), "Half");
  await two.click("comment-add");
  one.docs.comments.tick(one.docs.doc());
  assert.equal(one.at("comment-box"), null);
  assert.deepEqual(kept().list.map((c) => c.text), ["From one.", "Half"]);
  // Both write on the same part at once.
  one.hover(i); await one.click(`comment-${i}`); two.hover(i); await two.click(`comment-${i}`); one.type("A"); two.type("B");
  await one.click("comment-add"); await two.click("comment-add");
  assert.deepEqual(kept().list.map((c) => c.text), ["From one.", "Half", "A", "B"]);
});

test("a comment open but untouched in another page follows what was saved, and its Save changes nothing", async () => {
  const one = await open(); await one.write("First", "Original");
  const [id] = ids(), two = await one.page();
  one.docs.comments.edit(one.docs.doc(), id); two.docs.comments.edit(two.docs.doc(), id);
  one.type("New version"); await one.click("comment-add");
  await two.click("comment-add");
  assert.deepEqual(kept().list.map((c) => c.text), ["New version"]);

  one.docs.comments.edit(one.docs.doc(), id); two.docs.comments.edit(two.docs.doc(), id);
  one.type("Newer"); await one.click("comment-add");
  two.docs.comments.tick(two.docs.doc());
  assert.equal(two.docs.comments.input.value(), "Newer");
  assert.deepEqual(two.docs.comments.waiting(two.docs.doc()).map((c) => c.text), ["Newer"]);
  await one.click(`remove-${id}`); await two.click("comment-add");
  assert.deepEqual(kept().list, [], "nor does it bring back one removed there");
});

test("a saved comment's box that's been emptied stays empty for what's typed next", async () => {
  const page = await open(); await page.write("First", "Original");
  const [id] = ids(), { comments } = page.docs;
  comments.edit(page.docs.doc(), id); page.type("");
  comments.keep(); comments.ready(page.docs.doc());
  assert.equal(comments.input.value(), "");
  page.type("New"); await page.click("comment-add");
  assert.deepEqual(kept().list.map((c) => c.text), ["New"]);
});

test("a comment removed in another page while it's being sent isn't sent again by its Undo", async () => {
  let go; const one = await open({ hc: () => new Promise((resolve) => { go = () => resolve({ code: 0, stdout: "", stderr: "" }); }) });
  await one.write("First", "Only once.");
  const [id] = ids(), two = await one.page();
  await one.click("answers-send"); await two.click(`remove-${id}`);
  go(); await settle();
  await two.click(`undo-${id}`);
  assert.ok(kept().list[0].sent, "it went");
  assert.deepEqual(two.docs.comments.waiting(two.docs.doc()), []);
});

test("what's remembered of a removed comment that went is forgotten after a day", async () => {
  const page = await open(), old = { id: "old", text: "Gone.", sent: Date.now() - 90_000_000 }, recent = { id: "recent", text: "Gone.", sent: Date.now() - 1000 };
  host.state.shared["tc.docs.comments"] = { [KEY]: { list: [], drafts: [], gone: [old, recent] } };
  await page.save(`${page.docs.doc().body ?? ""}\n\nMore.`);
  assert.deepEqual(kept().gone, [recent]);
});

test("a doc cut down to its title still shows its comments, to edit or remove", async () => {
  const page = await open(); await page.write("First", "Why?");
  const [id] = ids();
  await page.save("# Plan\n");
  assert.match(text(page.at(`comment-card-${id}`)), /Why\?/);
  await page.click(`remove-${id}`);
  assert.deepEqual(kept().list, []);
  await page.click(`undo-${id}`);
  assert.equal(kept().list.length, 1);

  const { docs } = page, went = [];
  docs.scrolls.set(KEY, { offset: () => ({ y: 0 }), viewport_size: () => ({ height: 100 }) });
  docs.measured = () => true; docs.glide.to = (_scroll, place) => { went.push(place()); };
  docs.comments.edit(docs.doc(), id);
  docs.comments.grew({ timer: { after: (_ms, run) => run({ spawn: (work) => work({}) }) } });
  assert.deepEqual(went, [], "its box is at the top, so there's nowhere to scroll to");
});

test("a comment changed while it's on its way still has to go", async () => {
  let done;
  const page = await open({ hc: () => new Promise((resolve) => { done = () => resolve({ code: 0, stdout: "", stderr: "" }); }) });
  await page.write("First", "Old."); await page.write("Second", "Same.");
  await page.click("answers-send");
  assert.match(text(page.at("answer-bar")), /Sending/);
  await page.click(`edit-${ids()[0]}`); page.type("New."); await page.click("comment-add");
  done(); await settle(); await settle();
  assert.deepEqual(kept().list.map((c) => [c.text, Boolean(c.sent)]), [["New.", false], ["Same.", true]]);
  assert.match(under(page, page.part("First")), /New\.Edited, not sent again/, "the session has the first words");
  assert.match(text(page.at("answer-bar")), /^1 unsent comment/);
});

test("a comment goes along with a doc that moves to another folder", async () => {
  const page = await open();
  await page.write("First", "Mine.");
  const body = page.files["plan.md"], moved = "~/docs/new/plan.md";
  host.state.exec = async () => ({ code: 0, stdout: `${Date.now()} ${body.length} /fake/home/docs/new/plan.md`, stderr: "" });
  await page.docs.load(page.cx);
  assert.equal(host.state.shared["tc.docs.comments"][moved].list[0].text, "Mine.");
});

test("a very long comment shows its start and opens to all of it", async () => {
  const page = await open(), long = Array.from({ length: 40 }, (_, i) => `Line ${i}.`).join("\n");
  await page.write("First", long);
  const [id] = ids();
  assert.equal(text(page.at(`whole-${id}`)), "Show more");
  await page.click(`whole-${id}`);
  assert.equal(text(page.at(`whole-${id}`)), "Show less");
});

test("in a narrow pane Show more has a line of its own, so how a long comment stands fits in the card", async () => {
  const page = await open(), long = Array.from({ length: 40 }, (_, i) => `Line ${i}.`).join("\n");
  await page.write("First", long);
  const [id] = ids(), state = host.state.shared["tc.docs.comments"], [at] = Object.keys(state);
  state[at] = { ...state[at], list: state[at].list.map((c) => ({ ...c, was: "Sent before." })) };
  const shares = () => findAll(page.at(`comment-card-${id}`), (n) => style(n, "justify_between") && find(n, `whole-${id}`) && find(n, `edit-${id}`)).length;
  assert.deepEqual([1400, 360].map((width) => { page.docs.width = width; return shares(); }), [1, 0]);
});

test("two pages writing on two parts at the same time lose nothing", async () => {
  const one = await open(), two = await one.page(), i = one.part("First"), j = one.part("Second");
  one.hover(i); await one.click(`comment-${i}`); one.type("From one, not kept yet");
  two.hover(j); await two.click(`comment-${j}`); two.type("From two"); two.docs.comments.keep();
  one.docs.comments.keep(); one.docs.comments.tick(one.docs.doc()); two.docs.comments.tick(two.docs.doc());
  assert.deepEqual([one, two].map((page) => page.docs.comments.input.value()), ["From one, not kept yet", "From two"], "each keeps its own box");
  assert.match(under(two, i), /From one, not kept yetNot sent yet/, "and shows the other's words");
  assert.match(text(two.at("answer-bar")), /^2 unsent comments/);
  await two.click("answers-send");
  assert.match(one.sent[0][2], /From one, not kept yet[^]*From two$/, "in the order of the doc");
});

test("words typed after another page took the first ones are still there, whatever it does with those", async () => {
  for (const act of ["add", "send"]) {
    const one = await open(), i = one.part("First");
    one.hover(i); await one.click(`comment-${i}`); one.type("Words"); one.docs.comments.keep();
    const two = await one.page(); assert.equal(two.docs.comments.input.value(), "Words"); one.type("Words and the rest");
    await two.click(act === "add" ? "comment-add" : "answers-send");
    one.docs.comments.tick(one.docs.doc()); one.docs.comments.keep();
    await one.click("comment-add");
    assert.deepEqual(kept().list.map((c) => c.text), ["Words and the rest"], act);
  }
});

test("a new comment cancelled with words in it can be brought back", async () => {
  const page = await open(), i = page.part("First");
  page.hover(i); await page.click(`comment-${i}`); page.type("Hold on"); const { id } = page.docs.comments.box;
  await page.click("comment-cancel");
  assert.deepEqual(kept(), { list: [], drafts: [] });
  assert.match(under(page, i), /Removed “Hold on”Undo/);
  await page.click(`undo-${id}`);
  assert.deepEqual(kept().list.map((c) => c.text), ["Hold on"]);
});

test("a box still being written goes along with a doc that moves", async () => {
  for (const keep of [true, false]) {
    const page = await open(), i = page.part("First"), moved = "~/docs/new/plan.md", body = page.files["plan.md"];
    page.hover(i); await page.click(`comment-${i}`);
    if (keep) { page.type("Half"); page.docs.comments.keep(); }
    page.type("Half a thought more");
    host.state.exec = async () => ({ code: 0, stdout: `${Date.now()} ${body.length} /fake/home/docs/new/plan.md`, stderr: "" });
    await page.docs.load(page.cx); page.docs.show(moved, page.cx);
    assert.equal(page.docs.comments.input.value(), "Half a thought more");
    assert.deepEqual(Object.entries(host.state.shared["tc.docs.comments"]).filter(([key]) => key === moved).map(([, all]) => all.drafts.map((d) => d.text)), [["Half a thought more"]]);
  }
});

test("a comment on a point that left the TL;DR still shows", async () => {
  const body = PLAN.replace("- Short one.", "- Short one.\n- Long two."), page = await open({ body });
  await page.write("Short", "Mine.");
  await page.save(body.replace("- Short one.\n", ""));
  assert.match(text(page.at("tldr")), /Long two\..*Mine\..*On text that changed.*Short one\./s);
});

test("the page goes to a box only as it opens and grows, not when it's drawn again", async () => {
  const page = await open(), i = page.part("Second"), { docs } = page, went = [];
  docs.glide.to = (_scroll, place) => went.push(place()); docs.measured = () => true;
  docs.doc().blocks.forEach((_b, at) => docs.heights.set(`${KEY}|${at + 1}`, 400)); docs.heights.set(`${KEY}|0`, 400);
  docs.scrolls.get(KEY).viewport_size = () => ({ width: 800, height: 600 });
  const cx = { ...page.cx, timer: { after: (_ms, run) => run(page.cx) } };
  page.hover(i); await page.click(`comment-${i}`);
  docs.comments.grew(cx); assert.equal(went.length, 1); assert.equal(went[0].at, i + 1);
  docs.comments.grew(cx); assert.equal(went.length, 1, "drawn again");
  page.type("More words"); docs.comments.grew(cx); assert.equal(went.length, 2, "taller while typing");
});

test("a page never opens a box another page is writing in, once it's up itself", async () => {
  const one = await open(), two = await one.page(), i = one.part("First"), j = one.part("Second");
  two.hover(j); await two.click(`comment-${j}`); two.type("Half a th"); two.docs.comments.keep();
  one.docs.comments.tick(one.docs.doc()); assert.equal(one.docs.comments.box, null);
  await one.write("First", "Done."); one.docs.comments.tick(one.docs.doc());
  assert.equal(one.docs.comments.box, null);
  assert.deepEqual([kept().list.map((c) => c.text), kept().drafts.map((d) => d.text)], [["Done."], ["Half a th"]]);
});

test("a comment on a label that becomes the TL;DR's own still shows", async () => {
  const body = PLAN.replace("- Short one.", "| a | b |\n|---|---|\n| 5 | 6 |"), page = await open({ body });
  await page.write("TL;DR", "Say more.");
  await page.save(PLAN);
  assert.match(text(page.at("tldr")), /Short one\..*Say more\./s);
});

// How far a comment's words are from the left and the top of its box, the line around it included.
const inset = (el) => { const line = style(el, "border_1") ? 1 : 0; return [style(el, "px") + line, style(el, "py") + line, style(el, "gap")]; };

test("a comment's words don't move as it's opened to edit, removed or sent", async () => {
  const page = await open();
  await page.write("First", "Why?");
  const [id] = ids(), saved = inset(page.at(`comment-card-${id}`));
  page.docs.comments.edit(page.docs.doc(), id);
  assert.deepEqual(inset(page.at("comment-box")), saved);
  page.docs.comments.cancel(page.docs.doc());
  await page.docs.answers.send(page.docs.doc(), page.cx);
  assert.match(text(page.at(`comment-card-${id}`)), /Why\?Sent/); assert.deepEqual(inset(page.at(`comment-card-${id}`)), saved);
  await page.click(`remove-${id}`);
  assert.deepEqual(inset(page.at(`comment-removed-${id}`)), saved);
  const gone = page.at(`comment-removed-${id}`), line = findAll(gone, (n) => style(n, "pr") !== undefined && find(n, `undo-${id}`)).at(-1);
  assert.ok(style(gone, "px") + style(line, "pr") >= 32, "Undo is never where the x was, or a double click on that would bring it back");
});

test("a comment starts where its part's words do, and every one ends at the same edge", async () => {
  const page = await open({ body: "# Plan\n\nFirst part.\n\n- An item.\n\n1. A step.\n\n## One\n\nLast.\n" });
  const span = (words) => { const el = findAll(page.at(`piece-${KEY}|${page.part(words) + 1}`), (n) => style(n, "pl") !== undefined && style(n, "pb") === 20)[0]; return [style(el, "pl"), style(el, "w")]; };
  for (const words of ["First", "An item", "A step"]) await page.write(words, "Why?");
  assert.deepEqual(["First", "An item", "A step"].map(span), [[0, 640], [22, 640], [22, 640]]);
  page.docs.setWide(page.docs.doc(), true);
  assert.deepEqual(["First", "An item"].map(span), [[0, 640], [22, 640]], "and no wider on a wide page, where its buttons would be far from it");
});

test("in a narrow pane how a comment stands goes under its words, and so do the box's buttons", async () => {
  const page = await open(), beside = (el) => findAll(el, (n) => style(n, "self_end") || /^Not sent yet/.test(text(n)) && style(n, "justify_end")).length;
  await page.write("First", "Why?");
  const [id] = ids();
  assert.match(text(page.at(`comment-card-${id}`)), /Why\?Not sent yet/);
  assert.equal(beside(page.at(`comment-card-${id}`)), 0);
  page.docs.width = 380;
  assert.equal(beside(page.at(`comment-card-${id}`)), 1);
  page.docs.comments.edit(page.docs.doc(), id);
  assert.equal(beside(page.at("comment-box")), 0, "under them");
  page.docs.width = 1400;
  assert.equal(beside(page.at("comment-box")), 1, "at the end of the last line");
});

test("one short line shares its line with the buttons, and any more has the full width with them under it", async () => {
  const page = await open(), LONG = "A comment that goes on for longer than the room there is beside the two buttons.";
  // What's on the words' own line, and what's on the one under them.
  const under = (el, id) => findAll(el, (n) => find(n, id) && (style(n, "pt") === 8 || (style(n, "justify_end") && /^Not sent yet/.test(text(n))))).length > 0;
  page.hover(page.part("First")); await page.click(`comment-${page.part("First")}`);
  const box = () => under(page.at("comment-box"), "comment-cancel");
  for (const [words, down] of [["", false], ["Why?", false], ["Why?\n", true], [LONG, true], ["Why?", false]]) { page.type(words); assert.equal(box(), down, JSON.stringify(words)); for (const id of ["comment-cancel", "comment-add"]) assert.equal(Boolean(style(page.at(id), "flex_1")), down, `${id} shares the whole width only on its own line`); }
  page.type(LONG); await page.click("comment-add");
  const [id] = ids(), card = () => page.at(`comment-card-${id}`);
  assert.equal(under(card(), `edit-${id}`), true, "and so does the comment it becomes");
  page.docs.comments.edit(page.docs.doc(), id); page.type("Why?"); await page.click("comment-add");
  assert.equal(under(card(), `edit-${id}`), false);
});

test("the end of a doc has a box for a comment on all of it, which goes with the others and says so", async () => {
  const page = await open(), last = page.docs.doc().blocks.length, end = () => page.at(`end-${KEY}`);
  assert.match(text(end()), /^Comment on the whole doc$/);
  await page.write("First", "Why first?");
  await page.click("comment-whole");
  assert.ok(find(end(), "comment-box")); assert.equal(find(end(), "comment-whole"), null, "one box, not two");
  page.docs.comments.inputs.part.set_value("left over"); page.docs.comments.inputs.part.listeners.blur({}, page.cx);
  assert.equal(page.docs.comments.box.text, "", "the other box's words stay its own");
  page.type("Too long.\nCut it."); await page.click("comment-add");
  assert.match(text(end()), /^Too long\.\nCut it\.Not sent yet · whole doc$/, "with no empty box after it");
  assert.doesNotMatch(under(page, last - 1), /Too long/, "it isn't on the last part");
  assert.equal(page.docs.varies(page.docs.doc()).has(-1), false);
  await page.save(PLAN.replace("First part.", "Another part.").replace("Second part.", "Gone."));
  assert.doesNotMatch(text(end()), /changed/, "whatever is rewritten, it's still on the doc");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /Comment 2: on the whole doc\n   Too long\.\n   Cut it\.$/);
  assert.match(text(end()), /Sent \d+:\d\d[ap]m · whole docComment on the whole doc$/, "and another can follow once it went");
});

test("going from a part's box to the whole doc's keeps the first's words and gives the second the keyboard", async () => {
  const page = await open(), { comments } = page.docs, i = page.part("First");
  page.hover(i); await page.click(`comment-${i}`); page.type("Half a"); comments.inputs.part.listeners.focus({}, page.cx);
  await page.click("comment-whole"); comments.inputs.doc.listeners.focus({}, page.cx); comments.inputs.part.listeners.blur({}, page.cx);
  assert.deepEqual([comments.focused, comments.box.text, comments.input === comments.inputs.doc], [true, "", true]);
  assert.match(under(page, i), /Half a/);
});

test("the bar opens the comment on the whole doc, and its words are kept as any other's", async () => {
  const page = await open(); await page.write("First", "Why first?");
  await page.click("comment-end");
  assert.ok(find(page.at(`end-${KEY}`), "comment-box"));
  page.type("All good."); await page.click("comment-end"); assert.equal(page.docs.comments.box.text, "All good.", "a second press only goes back to it");
  await page.click("comment-add"); await page.click("comment-end"); assert.equal(page.docs.comments.box.text, "All good.", "added, it's opened to go on with");
  page.type("");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /on the whole doc\n   All good\.$/, "words still in the box go too");
});

test("typing draws the doc again only as the buttons move or there's something to add", async () => {
  const page = await open(), { comments } = page.docs; let draws = 0;
  page.hover(page.part("First")); await page.click(`comment-${page.part("First")}`); page.draw();
  const type = (words) => { comments.input.set_value(words); comments.input.listeners.change({}, { notify: () => draws++ }); page.draw(); };
  const drawn = (words) => { const was = draws; type(words); return draws - was; };
  assert.deepEqual(["W", "Wh", "Wh\n", "Wh\ny", "Wh"].map(drawn), [1, 0, 1, 0, 1]);
});

test("what a changed part said shares the line of a comment's buttons, cut to fit, and has its own in the box", async () => {
  const LONG = "The second part, which said a good deal more than there is any room for on one line beside two buttons.", page = await open({ body: PLAN.replace("Second part.", LONG) });
  await page.write("The second", "Why?"); await page.save(PLAN.replace("Second part.", "Something else now."));
  const [id] = ids(), doc = page.docs.doc(), was = () => find(page.draw(), `was-${id}`);
  const whole = text(was());
  assert.match(whole, /^On text that changed\. It said “The second part, .+…”$/);
  assert.equal(findAll(page.at(`comment-card-${id}`), (n) => style(n, "justify_between") && find(n, `was-${id}`) && find(n, `edit-${id}`)).length, 1);
  page.docs.comments.edit(doc, id);
  assert.ok(find(page.at("comment-box"), `was-${id}`)); assert.ok(text(was()).length >= whole.length, "with the line to itself it shows no less");
});

test("the button in the margin stays clear of the pane's edge, even where the margin is short", async () => {
  const wide = Array.from({ length: 14 }, (_, i) => `column number ${i}`), row = (cells) => `| ${cells.join(" | ")} |`;
  const page = await open({ body: `# Plan\n\nFirst part.\n\n${[row(wide), row(wide.map(() => "---")), row(wide)].join("\n")}\n` });
  const { docs } = page, table = docs.doc().blocks.findIndex((b) => b.kind === "table");
  const spare = (i) => { page.hover(i); const { left } = docs.across(docs.doc()); const at = findAll(page.draw(), (n) => typeof style(n, "left") === "number" && find(n, `comment-${i}`)).at(-1); page.hover(i, false); return docs.width - left - style(at, "left") - 24; };
  for (const [width, full] of [[640, false], [710, false], [1100, true], [1920, false]]) {
    docs.width = width; docs.setWide(docs.doc(), full);
    for (const i of [page.part("First"), table]) assert.ok(spare(i) >= 4, `${width} wide${full ? ", full page" : ""}, ${docs.doc().blocks[i].kind}: ${spare(i)}`);
  }
});

// ---- on an enlarged picture

const PICTURES = "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\n![First](one.png)\n\nWords.\n\n![Second](two.png)\n";
// The page open on a doc with two pictures, the first of them enlarged.
async function enlarged(body = PICTURES) {
  const page = await open({ body }), { docs, cx } = page, sizes = { one: { width: 2000, height: 1000 }, two: { width: 500, height: 2000 } };
  docs.height = 900; page.draw(); await settle();
  // The files aren't there, so the page isn't left to look for them: it could find that out in the middle of a test.
  docs.imageOf = ({ src }) => ({ path: `docs-images/${src}`, size: sizes[src.replace(".png", "")] ?? null });
  const enlarge = () => { for (const [name, size] of Object.entries(sizes)) docs.images.set(`${KEY}|${name}.png`, { hash: docs.doc().hash, path: `docs-images/${name}.png`, size }); docs.enlarge(docs.doc()); page.draw(); };
  enlarge();
  let onPage = 0, held = true; // How often the page took the keyboard, and whether it has it.
  Object.assign(docs.handle, { focus: () => { onPage++; held = true; }, is_focused: () => held }); docs.comments.input.focus = () => { held = false; };
  const keys = (...names) => names.forEach((key) => docs.key({ key, keystroke: key }, cx));
  const say = async (words) => { await page.click("zoomed-comment"); page.type(words); }, icon = () => (page.draw(), icons(page.at("zoomed-comment")))[0];
  const sits = () => { const { x, y, scale } = docs.zoomed.aim(); return [x, y, scale]; };
  return { ...page, enlarge, keys, say, icon, sits, onPage: () => onPage };
}

test("a comment written on an enlarged picture is the page's own, and leaves the picture as it was", async () => {
  const page = await enlarged(), { docs } = page, was = page.sits(), i = page.part("First");
  assert.equal(page.icon(), "message-square.svg");
  await page.say("Too dark"); assert.ok(page.at("comment-box"));
  assert.deepEqual([page.sits(), docs.zoomed.path], [was, "docs-images/one.png"]);
  const before = page.onPage(); await page.click("comment-add");
  assert.deepEqual([page.at("comment-box"), page.icon(), page.onPage() - before], [null, "message-square-fill.svg", 1], "the page has the keyboard again");
  assert.deepEqual(kept().list.map((c) => [c.text, c.on.kind]), [["Too dark", "image"]]);
  assert.equal(page.at("zoomed-comment").tip, "Edit this comment, not sent yet");
  await page.click("zoomed-comment"); assert.equal(docs.comments.input.value(), "Too dark"); assert.match(text(page.at("comment-add")), /Save/);
  page.type("Too dark here"); await page.click("comment-add");
  page.keys("escape"); docs.leaving = null;
  assert.equal(docs.zoomed, null); assert.match(under(page, i), /Too dark here/);
  await page.click("answers-send");
  assert.match(page.sent.at(-1)[2], /on the image in "One"\n   > .*First.*\n   Too dark here$/);
});

test("a comment whose picture was taken out isn't on the one beside it, and one with a new caption still is", async () => {
  const three = "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\n![First](one.png)\n\n![Mid](mid.png)\n\n![Second](two.png)\n", page = await enlarged(three), { docs, cx } = page;
  docs.closeImage(); docs.comments.open(docs.doc(), page.part("Mid")); page.type("About mid"); docs.comments.add(docs.doc());
  await page.save(three.replace("![Mid](mid.png)\n\n", "")); page.enlarge();
  assert.equal(page.icon(), "message-square.svg");
  await page.say("About first"); await page.click("comment-add");
  assert.deepEqual(kept().list.map((c) => [c.text, c.on.text]), [["About mid", "![Mid](mid.png)"], ["About first", "![First](one.png)"]]);
  await page.save(three.replace("![Mid](mid.png)\n\n", "").replace("![First]", "![The first one]")); page.enlarge();
  await page.click("zoomed-comment"); assert.equal(docs.comments.input.value(), "About first");
});

test("keys typed in the box over a picture never move it, and those pressed on the picture still do", async () => {
  const page = await enlarged(), was = page.sits();
  await page.say("a");
  page.keys("+", "-", "0", "left", "right", "up", "down", "=");
  assert.deepEqual([page.sits(), page.docs.zoomed.set.index], [was, page.part("First")]);
  page.docs.handle.focus(); page.keys("+");
  assert.ok(page.sits()[2] > was[2]); assert.ok(page.at("comment-box"), "and the box stays");
});

test("Escape closes the box and keeps its words, then the picture", async () => {
  const page = await enlarged(), { docs } = page;
  await page.say("Half a thou"); page.keys("escape");
  assert.deepEqual([page.at("comment-box"), Boolean(docs.zoomed), kept().drafts.map((d) => d.text), page.icon()], [null, true, ["Half a thou"], "message-square-fill.svg"]);
  await page.click("zoomed-comment"); assert.equal(docs.comments.input.value(), "Half a thou");
  page.keys("escape", "escape"); docs.leaving = null;
  assert.equal(docs.zoomed, null); assert.match(under(page, page.part("First")), /Half a thou.*Not sent yet/s);
  assert.match(text(page.at("answer-bar")), /^1 unsent comment/);
});

test("the box is drawn once, as a picture grows and as it flies back", async () => {
  const page = await enlarged(), { docs, cx } = page, boxes = () => findAll(page.draw(), (n) => n.elementId === "comment-box").length;
  docs.zoomed.phase = "growing"; await page.say("Mine"); assert.equal(boxes(), 1);
  await page.click("comment-add"); docs.closeImage(cx); assert.ok(docs.leaving);
  docs.comments.edit(docs.doc(), ids()[0]); assert.equal(boxes(), 1);
});

test("each picture keeps its own words as they step through, and an empty box leaves nothing", async () => {
  const page = await enlarged(), { docs } = page;
  await page.say("On one"); await page.click("zoomed-next");
  assert.deepEqual([page.at("comment-box"), page.icon()], [null, "message-square.svg"]);
  await page.say("On two"); await page.click("zoomed-prev"); await page.click("zoomed-comment");
  assert.equal(docs.comments.input.value(), "On one");
  await page.click("zoomed-next"); await page.click("zoomed-comment"); assert.equal(docs.comments.input.value(), "On two");
  page.type(""); page.keys("escape");
  assert.deepEqual(kept().drafts.map((d) => d.text), ["On one"]);
});

test("a comment sent from another page while it's written on an enlarged picture gives the page the keyboard back", async () => {
  const page = await enlarged(), { docs, cx } = page, { comments } = docs;
  const send = async () => { await page.say("Mine"); comments.keep(); host.state.shared["tc.docs.comments"] = {}; comments.tick(docs.doc()); assert.equal(page.at("comment-box"), null); const was = page.onPage(); docs.freeKeys(); return page.onPage() - was; };
  comments.input.listeners.focus({}, cx); assert.equal(await send(), 1);
  comments.input.listeners.blur({}, cx); assert.equal(await send(), 0, "and leaves it where someone took it");
});

test("a press beside the picture closes the box before the picture, and closing the picture keeps the words", async () => {
  const page = await enlarged(), { docs, cx } = page, beside = { click_count: 1, local_position: { x: 2, y: 2 } };
  const press = () => { page.at("zoomed").handlers["on_mouse_down left"](beside, cx); page.at("zoomed").handlers.on_mouse_up(beside, cx); };
  await page.say("Mine"); press();
  assert.deepEqual([page.at("comment-box"), Boolean(docs.zoomed)], [null, true]);
  await page.click("zoomed-comment"); page.type("Mine too"); await page.click("zoomed-x");
  assert.deepEqual([docs.zoomed, docs.comments.box, kept().drafts.map((d) => d.text)], [null, null, ["Mine too"]]);
});

test("a box open in the page stays under an enlarged picture, whose own is another", async () => {
  const page = await enlarged(), { docs, cx } = page, i = page.part("Words");
  docs.closeImage(); page.hover(i); await page.click(`comment-${i}`); page.type("On the words");
  page.enlarge(); assert.equal(page.at("comment-box"), null);
  docs.closeImage(cx); docs.leaving = null; assert.ok(page.at("comment-box"), "and it's there after");
  page.enlarge(); await page.say("On one"); await page.click("comment-add");
  assert.deepEqual(docs.comments.waiting(docs.doc()).map((c) => c.text), ["On the words", "On one"]);
});

test("a picture still flies back where the box that closed was on the whole doc, after everything", async () => {
  const page = await enlarged(), { docs } = page, from = { x: 1, y: 2, width: 3, height: 4 };
  docs.closeImage(); docs.comments.open(docs.doc(), -2); page.enlarge(); docs.zoomed.from = docs.zoomed.set.first.from = from; await page.click("zoomed-comment");
  assert.deepEqual(docs.zoomed.from, from);
});

test("a picture doesn't fly back to a place that a box closed above it has moved", async () => {
  const page = await enlarged(), { docs, cx } = page, from = { x: 1, y: 2, width: 3, height: 4 }, i = page.part("Words");
  const opens = async (index) => { docs.closeImage(); docs.comments.open(docs.doc(), index); page.enlarge(); docs.zoomed.from = docs.zoomed.set.first.from = from; await page.click("zoomed-comment"); return docs.zoomed.from; };
  assert.equal(await opens(page.part("First") - 1), null); assert.equal(await opens(i), from, "and one below it moves nothing");
});

test("a zoomed picture's end can be dragged clear of the comment's box, and stays there once it's gone", async () => {
  const page = await enlarged(), { docs, cx } = page, view = docs.zoomed, end = () => { const { y, scale } = view.shown(); return Math.round(view.room.height - (y + view.size.height * scale)); };
  const down = () => { view.jump(scaledTo(view.fit(), 1, view.middle(), view.size, view.room)); view.wheel({ delta: { x: 0, y: -9000 }, local_position: { x: 9, y: 9 } }, cx); page.draw(); return end(); };
  const fit = page.sits(); assert.equal(down(), 24);
  view.jump(view.fit()); await page.say("Mine"); page.draw(); assert.deepEqual(page.sits(), fit, "a fitted one holds still");
  assert.equal(down(), 224); page.keys("escape"); page.draw(); assert.equal(end(), 224);
});

test("a picture from a link has no comment button, and one that takes comments does", async () => {
  const page = await enlarged(), { docs } = page;
  assert.ok(page.at("zoomed-comment"));
  docs.openImage({ path: "docs-images/a.png", size: { width: 10, height: 10 }, alt: "a.png" });
  assert.ok(page.at("zoomed")); assert.equal(page.at("zoomed-comment"), null);
});

test("the page still draws when the doc goes away under a comment on its enlarged picture, whose words are kept", async () => {
  const page = await enlarged(), { docs, cx } = page, all = docs.docs;
  await page.say("Mine"); docs.docs = [];
  assert.doesNotThrow(() => docs.render(cx)); assert.equal(page.at("comment-box"), null);
  docs.docs = all; docs.comments.keep(); assert.deepEqual(kept().drafts.map((d) => d.text), ["Mine"]);
});

test("a save while a comment is written on an enlarged picture keeps the box, and one that drops the picture its words", async () => {
  const page = await enlarged(), { docs } = page;
  await page.say("Still here"); await page.save(PICTURES.replace("## One", "New.\n\n## One"));
  assert.ok(page.at("comment-box")); page.type("Still here now"); await page.click("comment-add");
  assert.deepEqual([kept().list.map((c) => c.text), page.icon()], [["Still here now"], "message-square-fill.svg"]);
  await page.click("zoomed-comment"); await page.save("# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\nWords.\n");
  assert.ok(docs.render(page.cx)); page.keys("escape", "escape");
  assert.deepEqual([docs.zoomed, docs.comments.waiting(docs.doc()).map((c) => c.text)], [null, ["Still here now"]]);
});

test("a draft the page brought back goes on from its last word on the enlarged picture", async () => {
  const page = await enlarged(), { docs, cx } = page;
  await page.say("Half"); page.keys("escape", "escape"); docs.show(null, cx); docs.show(KEY, cx);
  assert.equal(docs.comments.input.value(), "Half", "opened in the page");
  let caret = null; docs.comments.input.set_selected_range = (range) => { caret = range; };
  page.enlarge(); await page.click("zoomed-comment");
  assert.deepEqual([caret, Boolean(page.at("comment-box"))], [{ start: 4, end: 4 }, true]);
});

// ---- pins, each on one spot of a picture

// The same page, with what a click at a pixel of the first picture does, and what close-up.mjs was asked and says.
async function pinning(found = {}, now = "one.png") {
  const page = await enlarged(), { docs, cx } = page, asked = [], list = host.state.exec;
  host.state.exec = async (program, args, ...more) => {
    if (!String(args[0]).endsWith("close-up.mjs")) return list(program, args, ...more);
    asked.push(JSON.parse(args[1]));
    return { code: 0, stdout: JSON.stringify(Object.fromEntries(asked.at(-1).pins.map(({ id }) => [id, found]))), stderr: "" };
  };
  docs.answers.copyOf = async () => ({ path: `docs-images/${now}` }); // The files aren't there.
  const over = (px, py) => { const { x, y, scale } = docs.zoomed.shown(); return { x: x + (px + 0.5) * scale, y: y + (py + 0.5) * scale }; };
  const press = async (px, py, click_count = 1) => { const e = { click_count, local_position: over(px, py) }; page.at("zoomed").handlers["on_mouse_down left"](e, cx); page.at("zoomed").handlers["on_mouse_up left"](e, cx); await settle(); };
  const pins = (start = "pin-") => findAll(page.draw(), (n) => n.elementId?.startsWith(start) && !n.elementId.endsWith("-in")).map((n) => n.elementId);
  const send = async () => { await page.click("zoomed-send"); for (let i = 0; i < 6; i++) await settle(); return page.sent.at(-1)[2]; };
  return { ...page, asked, press, pins, send };
}

test("a click on an enlarged picture pins a comment to that pixel, and what's sent says the spot, the mark and the close-up", async () => {
  const page = await pinning({ panel: "After", mark: { n: "", says: "Send moved.", inside: true }, closeUp: "/fake/close-ups/a.png" }), was = page.sits();
  await page.press(1200, 300);
  assert.deepEqual([page.pins().length, Boolean(page.at("comment-box")), page.sits()], [1, true, was], "and the picture stays put");
  page.type("Too close to the edge");
  const words = await page.send();
  assert.match(words, /Comment 1: on one spot of the image in "One"\n   > Picture: .*one\.png\n   > Spot: 1200, 300 of 2000 × 1000 px, in the panel "After", inside the mark "Send moved\."\n   > Caption: First\n   > Close-up, the spot ringed in orange: \/fake\/close-ups\/a\.png\n   Too close to the edge$/);
  const [{ files, x, y, of }] = page.asked[0].pins;
  assert.deepEqual([files[0].split("/").slice(-2).join("/"), files[1].endsWith("/one.png"), x, y, of], ["docs-images/one.png", true, 1200, 300, [2000, 1000]]);
  assert.deepEqual([page.pins().length, page.at("comment-box")], [1, null], "the pin stays, sent");
});

test("a pin on a picture that was drawn again since says so", async () => {
  const page = await pinning({}, "other.png"); await page.press(10, 20); page.type("Here");
  assert.match(await page.send(), /The picture was changed or moved after I put the pin there\./);
});

test("each spot has its own comment, apart from the one on the whole picture, and an empty pin goes with the next click", async () => {
  const page = await pinning(), { docs } = page;
  await page.press(100, 100); await page.press(400, 100); assert.equal(page.pins().length, 1);
  page.type("Here"); await page.press(1500, 900); page.type("And here"); await page.click("comment-add");
  await page.press(700, 700); await page.say("All of it"); await page.click("comment-add");
  assert.deepEqual(kept().list.map((c) => [c.text, c.on.spot?.x]), [["Here", 400], ["And here", 1500], ["All of it", undefined]]);
  const [first] = page.pins(); await page.click(first); assert.equal(docs.comments.input.value(), "Here");
  await page.click(first); assert.equal(page.at("comment-box"), null, "and a second press closes it");
});

test("a double click on a picture zooms in on the spot and leaves no pin, and another shows all of it", async () => {
  const page = await pinning(), { docs } = page, twice = async () => { await page.press(1000, 500); await page.press(1000, 500, 2); for (let i = 0; i < 400; i++) await null; await settle(); };
  await twice(); assert.deepEqual([docs.zoomed.zoomedIn(), page.pins(), kept().list], [true, [], []]);
  await twice(); assert.deepEqual([docs.zoomed.zoomedIn(), page.pins()], [false, []]);
});

test("a pin is removed from its own box, and Undo brings it back", async () => {
  const page = await pinning();
  await page.press(1000, 500); assert.equal(page.at("comment-remove"), null, "a new one has nothing to remove");
  page.type("Here"); await page.click("comment-add"); await page.click(page.pins()[0]); await page.click("comment-remove");
  assert.deepEqual([page.pins(), kept().list, page.at("comment-box")], [[], [], null]);
  await page.click(find(page.at("zoomed-said"), (n) => n.elementId?.startsWith("undo-"))?.elementId ?? findAll(page.draw(), (n) => n.elementId?.startsWith("undo-"))[0].elementId);
  assert.deepEqual([page.pins().length, kept().list[0].on.spot.x], [1, 1000]);
});

test("a pin shows on the picture in the page too, and a press there opens the picture on it", async () => {
  const page = await pinning(), { docs } = page;
  await page.press(1000, 500); page.type("Here"); await page.click("comment-add"); docs.closeImage(); docs.leaving = null;
  const [small] = page.pins("small-pin-"); await page.click(small);
  assert.deepEqual([docs.zoomed?.path, docs.comments.input.value(), Boolean(page.at("comment-box"))], ["docs-images/one.png", "Here", true]);
});

test("a pin whose words wait in the page's box opens with them, and stays open", async () => {
  const page = await pinning(), { docs } = page;
  await page.press(10, 20); page.type("Half a tho"); await page.click("comment-add"); docs.closeImage(); docs.leaving = null;
  docs.comments.edit(docs.doc(), kept().list[0].id); page.type("Half a thought"); docs.comments.keep(); page.draw();
  await page.click(page.pins("small-pin-")[0]); docs.comments.tick(docs.doc()); page.draw();
  assert.deepEqual([docs.zoomed?.path, docs.comments.input.value(), Boolean(page.at("comment-box"))], ["docs-images/one.png", "Half a thought", true]);
});

test("a pin's box is at its right, and with no room there over it, or under the spot, never on what was pinned", async () => {
  const { besidePin } = await loadMod("tc-docs/pins.js"), box = { wide: 320, tall: 90 }, room = { left: 16, top: 16, right: 984, bottom: 700 };
  assert.deepEqual(besidePin({ x: 200, y: 300 }, box, room), { x: 233, y: 275 });
  assert.deepEqual(besidePin({ x: 900, y: 300 }, box, room), { x: 605, y: 177 });
  assert.deepEqual(besidePin({ x: 900, y: 60 }, box, room), { x: 605, y: 88 });
  assert.deepEqual(besidePin({ x: 200, y: 699 }, box, room), { x: 233, y: 610 }, "and all of it is in the pane");
});

test("a pin is sent with its spot when no close-up can be cut", async () => {
  const page = await pinning(), was = host.state.exec;
  host.state.exec = async (program, args, ...more) => { if (String(args[0]).endsWith("close-up.mjs")) throw new Error("no node"); return was(program, args, ...more); };
  await page.press(10, 20); page.type("Here");
  assert.match(await page.send(), /Picture: .*one\.png\n   > Spot: 10, 20 of 2000 × 1000 px\n   > Caption: First\n   Here$/);
});

// Words selected in parts of the doc, each [its place on the page, its words], and the bar by them.
function selecting({ docs, cx, draw }) {
  docs.pane = { x: 0, y: 0 }; docs.height = 900; draw();
  return (...parts) => { for (const [piece, words] of parts) docs.selects(docs.doc(), piece)(words && { text: words, position: { x: 200, y: 300 } }, cx); draw(); };
}

test("Comment by selected words opens their part's box with the words in it, and what's typed goes with them", async () => {
  const page = await open(), select = selecting(page), i = page.part("Second"), { docs } = page;
  select([i + 1, "Second"]);
  await page.click("comment-quote");
  assert.ok(find(page.at(`piece-${KEY}|${i + 1}`), "comment-box"), "under its part");
  assert.equal(docs.comments.input.value(), '"Second": ');
  assert.equal(find(page.draw(), "quote")?.handlers.on_hover, undefined, "the bar is on its way out");
  page.type('"Second": say third'); await page.click("comment-add"); await page.click("answers-send");
  assert.match(page.sent[0][2], /on the paragraph in "One"\n   > Second part\.\n   "Second": say third$/);
});

test("a box with only the words quoted is empty: nothing to add, keep, bring back or send", async () => {
  for (const leave of [(page) => page.click("comment-cancel"), async (page) => page.docs.comments.shut(), (page) => { page.hover(page.part("First")); return page.click(`comment-${page.part("First")}`); }]) {
    const page = await open(), select = selecting(page), i = page.part("Second");
    select([i + 1, "Second"]); await page.click("comment-quote");
    await page.click("comment-add"); assert.deepEqual(ids(), [], "Add does nothing yet");
    select([i + 1, "Second"]); await page.click("comment-quote");
    page.type('"Second": x'); page.type('"Second": '); page.docs.comments.keep(); // Typed and taken out again.
    await leave(page);
    assert.deepEqual([kept(), page.docs.comments.removed.length], [{ list: [], drafts: [] }, 0]);
  }
});

test("words quoted while a comment on that part is being written join it, and on another part start a new one", async () => {
  const page = await open(), select = selecting(page), i = page.part("Second"), { docs } = page;
  page.hover(i); await page.click(`comment-${i}`); page.type("Two things.");
  select([i + 1, "part"]); await page.click("comment-quote");
  assert.equal(docs.comments.input.value(), 'Two things.\n"part": ');
  select([page.part("First") + 1, "First"]); await page.click("comment-quote");
  assert.equal(docs.comments.input.value(), '"First": ');
  assert.deepEqual(kept().list.map((c) => c.text), ['Two things.\n"part":']);
});

test("a box with quoted words that waited as a draft is still a new one, and still empty without more", async () => {
  const page = await open(), i = page.part("Second"), again = async () => { page.docs.comments.leave(); const next = await page.page(); next.draw(); return [next, selecting(next)]; };
  selecting(page)([i + 1, "Second"]); await page.click("comment-quote"); page.type('"Second": hm');
  let [back, select] = await again();
  assert.equal(back.docs.comments.input.value(), '"Second": hm');
  select([i + 1, "part"]); await back.click("comment-quote");
  assert.equal(back.docs.comments.input.value(), '"Second": hm\n"part": ', "more words join it");
  assert.deepEqual(kept().list, []);
  back.type('"Second": '); await back.click("comment-add");
  assert.deepEqual(kept().list, [], "Add does nothing");
  back.docs.comments.keep(); assert.deepEqual(kept().drafts, []);
  back.hover(i); await back.click(`comment-${i}`); back.type("One."); await back.click("comment-add");
  assert.deepEqual(Object.keys(kept().list[0]).sort(), ["id", "on", "text"], "what's kept of a comment is as it was");
});

test("Comment is there for the parts that take one, and goes on the last of several", async () => {
  const page = await open({ body: ASKS }), select = selecting(page), shows = () => page.at("comment-quote") !== null, clear = () => { page.docs.picked = null; page.draw(); };
  const choice = page.part("The list"), why = page.part("Why we ask"), heading = page.part("Which way");
  select([choice + 1, "The list"]); assert.deepEqual([shows(), page.at("copy-quote") !== null], [false, true], "a choice has its own note"); clear();
  select([-4, "Plan"]); assert.equal(shows(), false, "nor the doc's title"); clear();
  select([0, "one question"]); await page.click("comment-quote");
  assert.ok(find(page.at("top-card"), "comment-box"), "the verdict takes one"); clear();
  select([why + 1, "ask."], [heading + 1, "Which way?"], [choice + 1, "The list"]); await page.click("comment-quote");
  assert.ok(find(page.at(`piece-${KEY}|${heading + 1}`), "comment-box"));
  assert.equal(page.docs.comments.input.value(), '"ask. Which way? The list": ');
  const short = await open(), pick = selecting(short); pick([1 / 1e4 * (short.part("Short") + 1), "Short"]); await short.click("comment-quote");
  assert.ok(find(short.at("tldr"), "comment-box"), "a point of the TL;DR");
});
