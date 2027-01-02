import { test } from "node:test";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { overlay } from "../../test/open-docs.mjs";
import assert from "node:assert/strict";
import { host, loadMod, nested, find, findAll, icons, kids, style, text } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { paste } from "../../test/paste.mjs";
import { asWritten } from "../../test/doc-page.mjs";
import { random } from "../../random.mjs";
import { patience } from "../../test/patience.mjs";
import { runsOut } from "../../test/runs-out.mjs";

const settle = () => new Promise((resolve) => setImmediate(resolve));
const DIR = "/fake/home/.claude/plans",
  KEY = "~/.claude/plans/plan.md";
const PLAN =
  "# Plan\n\nVerdict: good, nothing for you.\n\n**TL;DR**\n\n- Short one.\n\n## One\n\nFirst part.\n\nSecond part.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n";
const ASKS =
  "# Plan\n\nVerdict: needs you: one question.\n\nWhy we ask.\n\n## 20. Which way?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The reader.** Nicest.\n\n## 21. Now?\n\n- **a. Yes.** Recommended: now.\n- **b. No.** Later.\n";
const HQ = {
  address: "t14",
  name: "hq",
  state: "live",
  labels: { "tc.agent": "hq" },
  report: { app: "claude-code" },
  cwd: "/work",
  created_ms: 1,
};

function context(copied) {
  const cx = {
    new: (View, props) => nested(View, props, cx),
    bind_keys() {},
    notify() {},
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    stop_propagation() {},
    sleep: () => Promise.resolve(),
    write_to_clipboard: (words) => copied.push(words),
    focus_handle: () => ({ focus() {} }),
    timer: { every() {}, after() {} },
  };
  cx.spawn = (fn) => {
    fn(cx);
  };
  return cx;
}
// The page open on the doc, whose session is HQ unless `from` says it isn't known.
async function open({ body = PLAN, terminals = [HQ], from = { address: "t14", name: "hq" }, hc } = {}) {
  for (const one of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) one.box = one.left = null; // What the test before was typing.
  const files = { "plan.md": body },
    sent = [],
    copied = [];
  let saves = 0;
  host.reset({
    appHome: tempFolder("docs-comments-"),
    window: { platform: "macos", visible: true },
    terminals,
    exec: async () => ({
      code: 0,
      stdout: Object.entries(files)
        .map(([name, b]) => `${Date.now() + saves++} ${b.length} ${DIR}/${name}`)
        .join("\n"),
      stderr: "",
    }),
    readTextFile: async (path) => files[path.slice(path.lastIndexOf("/") + 1)] ?? null,
    hc:
      hc ??
      (async (args) => {
        sent.push(args.map(asWritten));
        return { code: 0, stdout: "", stderr: "" };
      }),
    shared: from ? { "tc.docs.answers": { [KEY]: { from, said: {} } } } : {},
  });
  const { default: Docs } = await loadMod("tc-docs/main.js");
  const page = async () => {
    const cx = context(copied),
      docs = new Docs();
    docs.init(null, cx);
    docs.pieces.ahead = Infinity;
    await settle();
    docs.width = 1400;
    docs.show(KEY, cx);
    const draw = () => docs.render(cx),
      at = (id) => find(draw(), id),
      click = async (id) => {
        at(id).handlers.on_click({}, cx);
        await settle();
      };
    const part = (words) => docs.doc().blocks.findIndex((b) => (b.text ?? "").includes(words));
    const hover = (index, on = true) => {
      (at(`near-${KEY}|${index}`) ?? at(`part-${KEY}|${index}`)).handlers.on_hover(on, cx);
    };
    const type = (words) => {
      const { input } = docs.comments;
      input.set_value(words);
      input.listeners.change({}, cx);
    };
    const write = async (words, note) => {
      const i = part(words);
      hover(i);
      await click(`comment-${i}`);
      type(note);
      await click("comment-add");
    };
    const save = async (next) => {
      files["plan.md"] = next;
      await docs.load(cx);
      docs.comments.tick(docs.doc());
    };
    return { docs, cx, draw, at, click, part, hover, type, write, save };
  };
  return { ...(await page()), files, sent, copied, page };
}
const kept = () => host.state.shared["tc.docs.comments"]?.[KEY] ?? { list: [], drafts: [] };
const ids = () => kept().list.map((c) => c.id);
const under = (page, index) => text(find(page.draw(), page.docs.boxOf(page.docs.doc(), index + 1)));

test("a quick press on Add is never lost without a word", async () => {
  const page = await open(),
    i = page.part("Second"),
    press = (click_count) => page.at("comment-add").handlers.on_click({ click_count }, page.cx);
  page.hover(i);
  await page.click(`comment-${i}`);
  page.type("why?");
  press(2);
  assert.deepEqual([kept().list.length, text(page.at("comment-add"))], [0, "Press again"]);
  await new Promise((resolve) => setTimeout(resolve, 300));
  press(3);
  assert.equal(kept().list.length, 1);
});

test("Add looks the same in an empty box, and a press there keeps nothing and says what's missing in the box", async () => {
  const page = await open(),
    i = page.part("Second"),
    shiny = () => Boolean(find(page.at("comment-add"), "comment-add-words"));
  page.hover(i);
  await page.click(`comment-${i}`);
  assert.ok(shiny());
  assert.equal(page.at("comment-lacks"), null);
  await page.click("comment-add");
  assert.equal(kept().list.length, 0);
  assert.equal(text(page.at("comment-lacks")), "Write your comment first");
  const [field] = findAll(page.draw(), (el) => kids(el).some((one) => one.elementId === "comment-lacks"));
  assert.equal(
    kids(field).at(-1).elementId,
    "comment-lacks",
    "over the field's own hint, which shows through under it",
  );
  const edge = () => style(page.at("comment-box"), "border_color");
  const said = edge();
  page.type("why?");
  assert.equal(page.at("comment-lacks"), null);
  assert.notEqual(edge(), said, "its edge says so too, as an answer's does");
  await page.click("comment-add");
  assert.equal(kept().list.length, 1);
});

test("a paragraph, a heading, a table, a point of the TL;DR and the verdict all take one", async () => {
  const page = await open({ body: PLAN.replace(/^Verdict: .*$/m, "Verdict: good, one thing is left") }),
    all = [page.part("Second"), page.part("One"), page.part("| a"), page.part("Short"), -1];
  for (const i of all) {
    page.hover(i);
    await page.click(`comment-${i}`);
    page.type(`on ${i}`);
    await page.click("comment-add");
  }
  assert.deepEqual(
    kept().list.map((c) => c.on.kind),
    ["text", "h2", "table", "text", "verdict"],
  );
  assert.match(text(page.at("tldr")), /Short one\.on \d.*Not sent yet/s, "in the summary, under its point");
  assert.match(text(page.at("top-card")), /One thing is left.*on -1/is);
  assert.match(text(page.at("answer-bar")), /^5 unsent comments/);
});

test("a comment on a verdict that nothing needs you keeps that on the page, with the words under it", async () => {
  const body = PLAN.replace(/^Verdict: .*$/m, "Verdict: good, one thing is left"),
    page = await open({ body });
  page.hover(-1);
  await page.click("comment--1");
  page.type("Which one?");
  await page.click("comment-add");
  page.docs.docs = page.docs.docs.map((doc) => ({ ...doc, verdict: { kind: "good", label: "Good", text: "" } }));
  assert.match(text(page.at("top-card")), /Nothing needs you.*Which one\?/s);
});

test("a box under what a doc asks of you has no fill behind its line, which would be a box in a box, and one in the text has", async () => {
  const page = await open({ body: PLAN.replace(/^Verdict: .*$/m, "Verdict: needs you: pick one") }),
    inside = { asked: "top-card", Short: "top-card", Second: `piece-${KEY}|${page.part("Second") + 1}` },
    // What lies behind its words, as large as the part. Add has a face of its own.
    lies = (part) =>
      findAll(part, (el) => style(el, "absolute") && style(el, "bottom") !== undefined && style(el, "bg")).length,
    filled = (words) => {
      const part = page.at(inside[words]),
        add = find(part, "comment-add");
      return lies(part) - (add ? lies(add) : 0);
    };
  for (const [words, more] of [
    ["asked", 0],
    ["Short", 1],
    ["Second", 1],
  ]) {
    const i = words === "asked" ? -1 : page.part(words),
      before = filled(words);
    page.hover(i);
    await page.click(`comment-${i}`);
    page.hover(i, false);
    assert.equal(filled(words) - before, more, words);
    page.docs.shutBox();
  }
});

test("every comment goes in one message to the doc's session, and then says when", async () => {
  const page = await open();
  await page.write("First", "Why first?");
  await page.write("Second", "Drop it.");
  assert.deepEqual(page.sent, []);
  await page.click("answers-send");
  assert.deepEqual(page.sent, [
    [
      "send",
      "t14",
      `My comments on "Plan", from Docs (${DIR}/plan.md):\n\nComment 1: on the paragraph in "One"\n   > First part.\n   Why first?\n\nComment 2: on the paragraph in "One"\n   > Second part.\n   Drop it.`,
    ],
  ]);
  assert.match(under(page, page.part("First")), /First part\.Why first\?Sent \d+:\d\d[ap]m/);
  assert.match(text(page.at("answer-bar")), /^Sent to HQ at \d+:\d\d[ap]mClose doc$/);
  await page.click("answers-send").catch(() => {});
  assert.equal(page.sent.length, 1, "and not again");
});

test("answers and comments go together, each as what it is, and comments alone leave the questions asking", async () => {
  const page = await open({ body: ASKS }),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    [q] = questionsIn(page.docs.doc());
  await page.write("Why we", "Say more.");
  await page.click("answers-send");
  assert.equal(page.sent.length, 1);
  const bar = () => text(page.at(`float-${KEY}-in`));
  assert.match(bar(), /^0 of 2 answered/);
  assert.equal(page.at("undo-done"), null, "it still needs an answer");
  await page.click(`choice-${q.key}-b`);
  await page.write("Which way", "Is there a third?");
  assert.match(bar(), /^1 of 2 answered, 1 unsent comment/);
  page.docs.width = 272; // A 320px window with the sidebar folded.
  const counts = page.at("answer-counts");
  for (const words of ["1 of 2 answered", "1 unsent comment"])
    assert.ok(findAll(counts, (el) => text(el) === words).length, `${words} fits on its own line`);
  page.docs.width = 1400;
  assert.match(bar(), /^1 of 2 answered, 1 unsent comment/);
  await page.click("answers-send");
  assert.equal(
    page.sent[1][2],
    `20b\n\nAnswered in Docs, on "Plan".\n\nApart from those answers, my comments on parts of that doc (${DIR}/plan.md):\n\nComment 1: on the heading\n   > 20. Which way?\n   Is there a third?`,
  );
  assert.equal(host.state.shared["tc.docs.answers"][KEY].said[q.key].pick, "b");
});

test("words still in the box go with Send, and an empty box doesn't", async () => {
  const page = await open(),
    i = page.part("First");
  page.hover(i);
  await page.click(`comment-${i}`);
  page.type("Not added yet");
  assert.match(text(page.at("answer-bar")), /^1 unsent comment/);
  await page.click("answers-send");
  assert.match(page.sent[0][2], /Not added yet$/);
  assert.equal(page.at("comment-box"), null);
  page.hover(i);
  await page.click(`comment-${i}`);
  page.type("   ");
  await page.click("comment-add");
  assert.equal(ids().length, 1, "an empty one is let go");
});

test("a comment you change while a draft holds its Send stays yours, and the others go as you sent them", async () => {
  const { sendBoth } = await loadMod("../shared/deliver.js");
  for (const [all, both] of [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ]) {
    const page = await open();
    host.state.boxes = () => "draft";
    page.cx.sleep = () => settle();
    await page.write("First", "Why first?");
    await page.write("Second", "Drop it.");
    void page.docs.answers.send(page.docs.doc(), page.cx);
    for (let i = 0; i < 20; i++) await settle();
    assert.deepEqual(page.sent, []);
    const shared = host.state.shared["tc.docs.comments"],
      list = shared[KEY].list.map((c, i) => (i === 0 || all ? { ...c, text: `${c.text} Or not.` } : c));
    host.state.shared["tc.docs.comments"] = { ...shared, [KEY]: { ...shared[KEY], list } };
    if (both) await sendBoth("t14", 1, page.cx).catch(() => {}); // Send both now, which takes what waits along with your draft.
    else host.state.boxes = () => "empty";
    for (let i = 0; i < 60; i++) await settle();
    assert.deepEqual(
      page.sent.map(([, , words]) => [/Why first/.test(words), /Drop it\.$/.test(words)]),
      all ? [] : [[false, true]],
    );
    assert.deepEqual(
      kept().list.map((c) => Boolean(c.sent)),
      [false, !all],
    );
    assert.match(text(page.at(`float-${KEY}-in`)), all ? /^2 unsent comments/ : /^1 unsent comment/);
  }
});

test("when a long comment can't be prepared, the others go and a retry sends only that comment", async () => {
  const page = await open(),
    { docs, cx } = page,
    long = "abc".repeat(12000);
  await page.write("First", long);
  await page.write("Second", "Short one");
  const send = () => docs.answers.send(docs.doc(), cx);
  host.state.writeTextFile = async () => {
    throw new Error("full");
  };
  const hc = host.state.hc;
  host.state.hc = async (args) => {
    if (args[2].length > 32000) throw new Error("too long for Windows");
    return hc(args);
  };
  await send();
  assert.equal(page.sent.length, 1);
  assert.match(page.sent[0][2], /Short one/);
  assert.deepEqual(
    kept().list.map((c) => Boolean(c.sent)),
    [false, true],
  );
  assert.match(docs.answers.failedOn(docs.doc()), /long comment/i);
  let message;
  host.state.writeTextFile = async (_file, words) => {
    message = words;
  };
  host.state.exec = async () => ({ code: 0, stdout: "sent", stderr: "" });
  await send();
  assert.ok(message.includes(long) && !message.includes("Short one"));
  assert.ok(kept().list.every((c) => c.sent));
  assert.equal(docs.answers.failedOn(docs.doc()), null);
});

test("a failed send keeps every comment and says so", async () => {
  const page = await open({ hc: async () => ({ code: 1, stdout: "", stderr: "it is busy" }) });
  await page.write("First", "Why?");
  await page.click("answers-send");
  assert.match(
    text(page.at(`float-${page.docs.doc().key}-in`)),
    /Couldn't send to HQ: .*Your comments are still here\..*1 unsent comment/s,
  );
  assert.match(under(page, page.part("First")), /Why\?Not sent yet/);
});

test("with no session open the same words are copied", async () => {
  const page = await open({ terminals: [], from: null });
  await page.write("First", "Why?");
  assert.match(text(page.at(`float-${page.docs.doc().key}-in`)), /^1 unsent commentCopy comments$/);
  await page.click("answers-send");
  assert.deepEqual(
    [page.sent, page.copied],
    [
      [],
      [
        `My comments on "Plan", from Docs (${DIR}/plan.md):\n\nComment 1: on the paragraph in "One"\n   > First part.\n   Why?`,
      ],
    ],
  );
  assert.match(under(page, page.part("First")), /Copied \d/);
});

test("one changed after it went goes again and says so, and one opened and left alone doesn't", async () => {
  const page = await open();
  await page.write("First", "Why?");
  await page.click("answers-send");
  const [id] = ids();
  await page.click(`edit-${id}`);
  assert.match(text(page.at("comment-add")), /Save/);
  await page.click("comment-add");
  assert.ok(kept().list[0].sent, "nothing changed");
  await page.click(`edit-${id}`);
  page.type("Why now?");
  await page.click("comment-cancel");
  assert.deepEqual([kept().list[0].text, kept().drafts], ["Why?", []]);
  await page.click(`edit-${id}`);
  page.type("Why now?");
  await page.click("comment-add");
  assert.match(under(page, page.part("First")), /Why now\?Edited, not sent again/);
  await page.click("answers-send");
  assert.match(page.sent[1][2], /Comment 1, sent before \(\d+:\d\d[ap]m\) and edited since: on the paragraph in "One"/);
});

test("a comment removed while it's being sent, then brought back, isn't sent again", async () => {
  let go;
  const page = await open({
    hc: () =>
      new Promise((resolve) => {
        go = () => resolve({ code: 0, stdout: "", stderr: "" });
      }),
  });
  await page.write("First", "One.");
  const [one] = ids();
  await page.click("answers-send");
  await page.click(`remove-${one}`);
  go();
  await settle();
  await page.click(`undo-${one}`);
  assert.ok(kept().list[0].sent, "it went");
  assert.doesNotMatch(text(page.at("answer-bar") ?? { children: [] }), /unsent/);
});

test("Remove and Undo put the saved comment and unfinished rewrite back exactly, even after a reload", async () => {
  const page = await open();
  await page.write("First", "The saved words");
  const [id] = ids();
  await page.click(`edit-${id}`);
  const rewrite = "The saved words and a long unfinished rewrite";
  page.type(rewrite);
  page.docs.comments.open(page.docs.doc(), page.part("Second"));
  page.type("Also unfinished");
  page.docs.comments.keep();
  const before = structuredClone(kept());
  const first = () => under(page, page.part("First"));
  const shown = first();
  assert.ok(shown.includes(rewrite));
  await page.click(`remove-${id}`);
  assert.ok(page.at(`undo-${id}`));
  await page.click(`undo-${id}`);
  assert.deepEqual(kept(), before);
  assert.equal(first(), shown);
  page.docs.comments.keep();
  delete globalThis.tcComments;
  const next = await page.page();
  assert.deepEqual(kept(), before);
  await next.click(`edit-${id}`);
  assert.equal(next.docs.comments.input.value(), rewrite);
  await next.click("comment-cancel");
  assert.equal(kept().list[0].text, "The saved words");
});

test("after reloading an empty edit the pencil opens the saved words", async () => {
  const page = await open();
  await page.write("First", "Saved before reload");
  const [id] = ids();
  await page.click(`edit-${id}`);
  page.type("");
  page.docs.comments.keep();
  delete globalThis.tcComments;
  const next = await page.page();
  await next.click(`edit-${id}`);
  next.docs.comments.tick(next.docs.doc());
  assert.equal(next.docs.comments.input.value(), "Saved before reload");
  next.type("Saved before reload and more");
  await next.click("comment-add");
  assert.equal(kept().list[0].text, "Saved before reload and more");
});

test("a removed comment can be brought back to its place until the doc is left", async () => {
  const page = await open();
  await page.write("First", "One.");
  await page.write("First", "Two.");
  await page.write("First", "Three.");
  const [, two] = ids(),
    all = ids();
  await page.click(`remove-${two}`);
  assert.match(under(page, page.part("First")), /One\..*Removed “Two\.”Undo.*Three\./s);
  assert.match(text(page.at("answer-bar")), /^2 unsent comments/);
  await page.click(`undo-${two}`);
  assert.deepEqual(ids(), all);
  await page.click(`remove-${two}`);
  page.docs.show(null, page.cx);
  page.docs.show(KEY, page.cx);
  assert.equal(page.at(`undo-${two}`), null);
});

test("what's written outlasts the doc being left and Herdr being closed, the box included", async () => {
  const page = await open(),
    i = page.part("Second");
  await page.write("First", "Kept.");
  page.hover(i);
  await page.click(`comment-${i}`);
  page.type("Half a thou");
  page.docs.show(null, page.cx);
  assert.equal(kept().drafts[0].text, "Half a thou");
  const again = await page.page();
  assert.match(under(again, again.part("First")), /Kept\./);
  assert.ok(find(again.at(again.docs.boxOf(again.docs.doc(), i + 1)), "comment-box"));
  assert.equal(again.docs.comments.input.value(), "Half a thou");
});

test("a save keeps each comment on its part, and one whose part changed says so", async () => {
  const page = await open();
  await page.write("First", "On first.");
  await page.write("Second", "On second.");
  await page.save(PLAN.replace("## One\n\n", "## One\n\nA new line.\n\n").replace("Second part.", "Not that at all."));
  assert.match(under(page, page.part("First")), /First part\.On first\.Not sent yet/);
  assert.match(
    under(page, page.part("Not that")),
    /Not that at all\.On second\.On text that changed\. It said “Second part\.”Not sent yet/,
  );
  await page.click("answers-send");
  assert.match(
    page.sent[0][2],
    /on the paragraph in "One", which has changed since I wrote this\n   > Second part\.\n   On second\./,
  );
});

test("a save while the box is open keeps its words and the keyboard", async () => {
  const page = await open(),
    i = page.part("Second"),
    { comments } = page.docs;
  page.hover(i);
  await page.click(`comment-${i}`);
  comments.input.listeners.focus({}, page.cx);
  page.type("Half");
  await page.save(PLAN.replace("## One\n\n", "## One\n\nA new line.\n\n"));
  assert.ok(find(page.at(page.docs.boxOf(page.docs.doc(), page.part("Second") + 1)), "comment-box"));
  assert.deepEqual([comments.input.value(), comments.typingAt(page.docs.doc())], ["Half", page.part("Second")]);
});

test("two pages on one doc show the same comments, one opened later has the box too, and neither writes over the other", async () => {
  const one = await open(),
    i = one.part("Second"),
    early = await one.page();
  host.state.panes = ["p1", "p2", "p3"].map((pane) => ({ pane, mod: "tc-docs", tab: pane }));
  await one.write("First", "From one.");
  assert.match(under(early, i - 1), /From one\./);
  one.hover(i);
  await one.click(`comment-${i}`);
  one.type("Half");
  one.docs.comments.keep();
  const two = await one.page();
  assert.equal(two.docs.comments.input.value(), "Half");
  await two.click("comment-add");
  one.docs.comments.tick(one.docs.doc());
  assert.equal(one.at("comment-box"), null);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["From one.", "Half"],
  );
  // Both write on the same part at once.
  one.hover(i);
  await one.click(`comment-${i}`);
  two.hover(i);
  await two.click(`comment-${i}`);
  one.type("A");
  two.type("B");
  await one.click("comment-add");
  await two.click("comment-add");
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["From one.", "Half", "A", "B"],
  );
});

test("a comment that was open in another page too closes there, and that page follows what was saved", async () => {
  const one = await open();
  await one.write("First", "Original");
  const [id] = ids(),
    two = await one.page();
  one.docs.comments.edit(one.docs.doc(), id);
  two.docs.comments.edit(two.docs.doc(), id);
  one.type("New version");
  await one.click("comment-add");
  assert.equal(two.at("comment-add"), null);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["New version"],
  );

  one.docs.comments.edit(one.docs.doc(), id);
  two.docs.comments.edit(two.docs.doc(), id);
  one.type("Newer");
  await one.click("comment-add");
  two.docs.comments.tick(two.docs.doc());
  assert.deepEqual(
    two.docs.comments.waiting(two.docs.doc()).map((c) => c.text),
    ["Newer"],
  );
  two.docs.comments.edit(two.docs.doc(), id);
  await one.click(`remove-${id}`);
  await two.click("comment-add");
  assert.deepEqual(kept().list, [], "nor does it bring back one removed there");
});

test("an empty edit keeps the saved comment in place for Inbox Send", async () => {
  const { unsentOn, stillSays, wayOf } = await loadMod("../shared/doc-comments.js");
  for (const empty of ["", "   \n"]) {
    const page = await open(),
      doc = page.docs.doc();
    await page.write("First", "Old words");
    await page.write("Second", "Still send me");
    const [old] = unsentOn(doc),
      before = ids();
    await page.click(`edit-${old.id}`);
    page.type(empty);
    assert.deepEqual(
      unsentOn(doc).map((c) => c.text),
      ["Old words", "Still send me"],
    );
    assert.equal(stillSays(doc, wayOf(old)), true, "even for a Send waiting behind a draft");
    assert.ok(page.at("comment-cancel"), "the box stays open to type a replacement");
    page.docs.comments.shut(true);
    assert.equal(page.at(`undo-${old.id}`), null);
    assert.deepEqual(ids(), before);
    assert.deepEqual(
      unsentOn(doc).map((c) => c.text),
      ["Old words", "Still send me"],
    );
  }
});

test("Send and Close discard only the empty draft and keep the saved version intact", async () => {
  const { writeEdit, accept, sendEdits } = await loadMod("tc-docs/comment-edit.js");
  const saved = { id: "one", on: { kind: "doc" }, text: "Original words", at: 1 },
    start = { list: [saved], drafts: [], gone: [] },
    longer = "Original words, much longer now",
    typed = writeEdit(start, saved, longer, 2),
    empty = writeEdit(typed, saved, "", 3),
    again = writeEdit(structuredClone(empty), saved, "Hm", 4);
  assert.deepEqual(empty.list, [saved]);
  assert.deepEqual(sendEdits(empty), start);
  assert.equal(again.drafts.length, 1);
  const [edit] = again.drafts;
  assert.deepEqual([again.list[0].at, empty.drafts[0].at, edit.at], [1, 3, 4]);
  assert.equal(sendEdits(again).list[0].text, "Hm");
  assert.deepEqual(sendEdits(again).drafts, []);
  assert.deepEqual(accept(empty, empty.drafts[0]), start);
  assert.equal(typed.drafts[0].text, longer);
});

test("closing a cleared longer edit works like Cancel", async () => {
  for (const action of ["close", "cancel"]) {
    const page = await open(),
      { comments } = page.docs,
      doc = page.docs.doc();
    await page.write("First", "Original words");
    const [id] = ids();
    comments.edit(doc, id);
    page.type("Original words, much longer now");
    comments.open(doc, page.part("Second"));
    comments.edit(doc, id);
    page.type("");
    if (action === "close") comments.shut(true);
    else comments.cancel(doc);
    assert.equal(page.at(`undo-${id}`), null);
    assert.equal(kept().list[0]?.text, "Original words");
  }
});

test("the editor owns no words and another window can cancel a replacement before typing rests", async () => {
  const page = await open(),
    other = await page.page(),
    doc = page.docs.doc();
  await page.write("First", "Saved");
  const [id] = ids();
  page.docs.comments.edit(doc, id);
  page.type("");
  page.type("Replacement");
  assert.equal(kept().drafts[0].text, "Replacement");
  const box = page.docs.comments.box;
  assert.ok(
    !Object.values(Object.getOwnPropertyDescriptors(box)).some((d) => ["Saved", "Replacement"].includes(d.value)),
  );
  other.docs.comments.edit(other.docs.doc(), id);
  assert.equal(other.docs.comments.input.value(), "Replacement");
  assert.match(text(other.at("comment-add")), /Save/);
  other.docs.comments.cancel(other.docs.doc());
  page.docs.comments.tick(doc);
  page.docs.comments.take(doc);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Saved"],
  );
});

test("a late receipt survives as long as the open edit, even on returning days later", async () => {
  const { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js");
  const page = await open(),
    doc = page.docs.doc();
  await page.write("First", "Saved");
  const [original] = unsentOn(doc);
  page.docs.comments.edit(doc, original.id);
  page.type("");
  page.type("Replacement");
  page.docs.comments.keep();
  commentsWent(doc, [original], { at: Date.now() - 3 * 86_400_000, to: "t14" });
  page.docs.close();
  const other = await page.page();
  other.docs.comments.cancel(other.docs.doc());
  assert.deepEqual(unsentOn(doc), []);
  assert.ok(kept().list[0].sent);
});

test("after leaving an empty edit and reloading, Send includes the original and no replacement", async () => {
  const page = await open(),
    doc = page.docs.doc();
  await page.write("First", "Saved");
  await page.write("Second", "Other");
  const [id] = ids();
  page.docs.comments.edit(doc, id);
  page.type("Saved and extended");
  page.type("");
  page.docs.show(null, page.cx);
  const other = await page.page();
  await other.docs.answers.send(other.docs.doc(), other.cx);
  assert.match(page.sent[0][2], /Saved/);
  assert.doesNotMatch(page.sent[0][2], /extended/);
  assert.equal(other.at(`undo-${id}`), null);
  assert.equal(kept().list[0].text, "Saved");
});

test("a stale window can't close or send another window's cleared edit", async () => {
  for (const action of ["close", "send"]) {
    const first = await open(),
      other = await first.page(),
      doc = first.docs.doc();
    await first.write("First", "Saved");
    await first.write("Second", "Other");
    const [id] = ids();
    first.docs.comments.edit(doc, id);
    first.type("Longer draft");
    first.docs.comments.keep();
    other.docs.comments.edit(other.docs.doc(), id);
    first.type("");
    assert.deepEqual(
      other.docs.comments.waiting(other.docs.doc()).map((c) => c.text),
      ["Saved", "Other"],
    );
    if (action === "close") other.docs.comments.shut(true);
    else await other.docs.answers.send(other.docs.doc(), other.cx);
    first.type("Hm");
    first.docs.comments.keep();
    first.docs.comments.cancel(doc);
    assert.equal(kept().list[0].text, "Saved", action);
  }
});

test("clearing a reopened draft leaves the words that were ready for Inbox Send", async () => {
  const { unsentOn } = await loadMod("../shared/doc-comments.js");
  const page = await open(),
    { comments } = page.docs,
    doc = page.docs.doc();
  comments.open(doc, page.part("First"));
  page.type("Closed earlier");
  comments.shut(true);
  const [before] = unsentOn(doc);
  comments.edit(doc, before.id);
  page.type("");
  comments.shut(true);
  assert.equal(page.at(`undo-${before.id}`), null);
  assert.deepEqual(unsentOn(doc), [before]);
});

test("clearing the words on a drawing keeps the saved ink and its receipt", async () => {
  const { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js");
  const page = await marking(),
    { comments } = page.docs,
    doc = page.docs.doc();
  await page.stroke(...loop(600, 500, 200));
  page.type("Here");
  comments.add(doc);
  const [pin] = unsentOn(doc);
  page.docs.openPin(pin.id);
  page.type("");
  comments.shut(true);
  assert.deepEqual(unsentOn(doc), [pin]);
  commentsWent(doc, [pin], { at: 5, to: "t14" });
  assert.equal(page.at(`undo-${pin.id}`), null);
  assert.deepEqual(
    kept().list.map((c) => [c.text, c.sent]),
    [["Here", 5]],
  );
  assert.deepEqual(kept().drafts, []);
  assert.deepEqual(unsentOn(doc), []);
});

test("an extra stroke on a cleared edit stays with the saved words after a late receipt", async () => {
  const { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js");
  const page = await marking(),
    { comments } = page.docs,
    doc = page.docs.doc();
  await page.stroke(...loop(600, 500, 200));
  page.type("Here");
  comments.add(doc);
  const [pin] = unsentOn(doc);
  page.docs.openPin(pin.id);
  page.type("");
  await page.stroke([600, 500], [700, 600]);
  const ink = comments.box.on.spot.ink;
  assert.equal(ink.length, 2);
  comments.shut(true);
  commentsWent(doc, [pin], { at: 5, to: "t14" });
  assert.deepEqual(kept().drafts, []);
  assert.deepEqual(
    unsentOn(doc).map((c) => [c.text, c.was, c.on.spot.ink]),
    [["Here", 5, ink]],
  );
});

test("Undo restores a sent drawing and the unfinished words and ink above it", async () => {
  const { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js");
  const page = await marking(),
    { comments } = page.docs,
    doc = page.docs.doc();
  await page.stroke(...loop(600, 500, 200));
  page.type("Saved drawing");
  comments.add(doc);
  const [pin] = unsentOn(doc);
  commentsWent(doc, [pin], { at: 5, to: "t14" });
  page.docs.openPin(pin.id);
  page.type("Still drawing");
  await page.stroke([600, 500], [700, 600]);
  comments.keep();
  const before = structuredClone(kept());
  assert.equal(before.drafts[0].on.spot.ink.length, 2);
  comments.remove(doc, pin.id);
  assert.deepEqual(comments.all(doc), []);
  comments.undo(doc, pin.id);
  assert.deepEqual(kept(), before);
  assert.equal(comments.waiting(doc)[0].text, "Still drawing");
  comments.edit(doc, pin.id);
  comments.cancel(doc);
  assert.deepEqual(unsentOn(doc), []);
  assert.deepEqual(kept().list, before.list);
});

test("a newer version survives a stale clear and a reload after an empty edit", async () => {
  const first = await open(),
    second = await first.page();
  await first.write("First", "Keep this");
  const [id] = ids();
  await first.click(`edit-${id}`);
  await second.click(`edit-${id}`);
  second.type("Newer words");
  await second.click("comment-add");
  first.type("");
  first.docs.comments.shut();
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Newer words"],
  );
  await second.click(`edit-${id}`);
  second.type("");
  second.docs.close();
  const again = await first.page();
  assert.deepEqual(
    again.docs.comments.waiting(again.docs.doc()).map((c) => c.text),
    ["Newer words"],
  );
});

test("Cancel restores the saved comment in place after clearing, with or without a replacement", async () => {
  for (const replacement of ["", "Hm"]) {
    const page = await open(),
      { comments } = page.docs;
    await page.write("First", "Original");
    await page.write("Second", "Still here");
    const before = kept().list,
      [{ id }] = before;
    await page.click(`edit-${id}`);
    page.type("");
    if (replacement) page.type(replacement);
    comments.keep();
    await page.click("comment-cancel");
    assert.deepEqual(kept().list, before);
    assert.deepEqual(kept().drafts, []);
    assert.equal(page.at(`undo-${id}`), null);
  }
});

test("Add on an emptied edit keeps the saved words without Undo", async () => {
  const page = await open(),
    { comments } = page.docs,
    doc = page.docs.doc();
  await page.write("First", "Original");
  const [saved] = kept().list;
  comments.edit(doc, saved.id);
  page.type("");
  assert.deepEqual(kept().list, [saved]);
  assert.deepEqual(
    kept().drafts.map((d) => [d.id, d.text]),
    [[saved.id, ""]],
  );
  comments.add(doc);
  assert.equal(page.at(`undo-${saved.id}`), null);
  assert.deepEqual(kept().list, [saved]);
});

test("a replacement after clearing still says when the original went, even if its receipt came after clearing", async () => {
  const { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js");
  for (const late of [false, true])
    for (const close of ["add", "shut", "reload"]) {
      const page = await open(),
        { comments } = page.docs,
        doc = page.docs.doc();
      await page.write("First", "Original");
      const [original] = kept().list,
        { id } = original,
        receipt = { at: Date.now(), to: "t14" };
      if (!late) {
        commentsWent(doc, [original], receipt);
        comments.edit(doc, id);
        page.type("First edit");
        comments.add(doc);
      }
      comments.edit(doc, id);
      page.type("");
      if (late) commentsWent(doc, [original], receipt);
      page.type("Hm");
      if (close === "add") comments.add(doc);
      if (close === "shut") comments.shut(true);
      if (close === "reload") {
        comments.keep();
        page.docs.close();
        const next = await page.page();
        next.docs.comments.edit(next.docs.doc(), id);
        next.docs.comments.add(next.docs.doc());
      }
      assert.deepEqual(
        unsentOn(doc).map((c) => [c.text, c.was]),
        [["Hm", receipt.at]],
        `${close}, late: ${late}`,
      );
    }
});

test("a later Send supersedes the late receipt for words that had been cleared", async () => {
  const { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js"),
    page = await open(),
    { comments } = page.docs,
    doc = page.docs.doc();
  await page.write("First", "Original");
  const [first] = kept().list,
    { id } = first;
  comments.edit(doc, id);
  page.type("");
  commentsWent(doc, [first], { at: 5, to: "t14" });
  page.type("Next");
  comments.add(doc);
  commentsWent(doc, unsentOn(doc), { at: 10, to: "t14" });
  comments.edit(doc, id);
  page.type("Changed");
  comments.add(doc);
  comments.edit(doc, id);
  page.type("");
  comments.cancel(doc);
  assert.equal(kept().list[0].was, 10);
});

test("a saved comment's box that's been emptied stays empty for what's typed next", async () => {
  const page = await open();
  await page.write("First", "Original");
  const [id] = ids(),
    { comments } = page.docs;
  comments.edit(page.docs.doc(), id);
  page.type("");
  comments.keep();
  comments.ready(page.docs.doc());
  assert.equal(comments.input.value(), "");
  page.type("New");
  await page.click("comment-add");
  assert.equal(page.at(`undo-${id}`), null, "no second copy after a replacement");
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["New"],
  );
});

test("a comment removed in another page while it's being sent isn't sent again by its Undo", async () => {
  let go;
  const one = await open({
    hc: () =>
      new Promise((resolve) => {
        go = () => resolve({ code: 0, stdout: "", stderr: "" });
      }),
  });
  await one.write("First", "Only once.");
  const [id] = ids(),
    two = await one.page();
  await one.click("answers-send");
  await two.click(`remove-${id}`);
  go();
  await settle();
  await two.click(`undo-${id}`);
  assert.ok(kept().list[0].sent, "it went");
  assert.deepEqual(two.docs.comments.waiting(two.docs.doc()), []);
});

test("a doc cut down to its title still shows its comments, to edit or remove", async () => {
  const page = await open();
  await page.write("First", "Why?");
  const [id] = ids();
  await page.save("# Plan\n");
  assert.match(text(page.at(`comment-card-${id}`)), /Why\?/);
  await page.click(`remove-${id}`);
  assert.deepEqual(kept().list, []);
  await page.click(`undo-${id}`);
  assert.equal(kept().list.length, 1);

  const { docs } = page,
    went = [];
  docs.scrolls.set(KEY, { offset: () => ({ y: 0 }), viewport_size: () => ({ height: 100 }) });
  docs.measured = () => true;
  docs.glide.to = (_scroll, place) => {
    went.push(place());
  };
  docs.comments.edit(docs.doc(), id);
  docs.comments.grew({ timer: { after: (_ms, run) => run({ spawn: (work) => work({}) }) } });
  assert.deepEqual(went, [], "its box is at the top, so there's nowhere to scroll to");
});

test("a comment changed while it's on its way still has to go", async () => {
  let done;
  const page = await open({
    hc: () =>
      new Promise((resolve) => {
        done = () => resolve({ code: 0, stdout: "", stderr: "" });
      }),
  });
  await page.write("First", "Old.");
  await page.write("Second", "Same.");
  await page.click("answers-send");
  assert.match(text(page.at("answer-bar")), /^Sent to HQ/, "it looks sent at once");
  assert.match(under(page, page.part("Second")), /Same\.Sent/);
  assert.deepEqual(
    kept().list.map((c) => Boolean(c.sent)),
    [false, false],
    "and is kept as sent once it has arrived",
  );
  await page.click(`edit-${ids()[0]}`);
  page.type("New.");
  await page.click("comment-add");
  assert.match(under(page, page.part("First")), /New\.Not sent yet/);
  done();
  await settle();
  await settle();
  assert.deepEqual(
    kept().list.map((c) => [c.text, Boolean(c.sent)]),
    [
      ["New.", false],
      ["Same.", true],
    ],
  );
  assert.match(under(page, page.part("First")), /New\.Edited, not sent again/, "the session has the first words");
  assert.match(text(page.at("answer-bar")), /^1 unsent comment/);
});

test("a comment goes along with a doc that moves to another folder", async () => {
  const { stillSays, wayOf } = await loadMod("../shared/doc-comments.js");
  const page = await open();
  await page.write("First", "Mine.");
  const [saved] = kept().list,
    way = wayOf(saved);
  const body = page.files["plan.md"],
    moved = "~/docs/new/plan.md";
  host.state.exec = async () => ({
    code: 0,
    stdout: `${Date.now()} ${body.length} /fake/home/docs/new/plan.md`,
    stderr: "",
  });
  await page.docs.load(page.cx);
  assert.equal(host.state.shared["tc.docs.comments"][moved].list[0].text, "Mine.");
  assert.equal(stillSays({ key: KEY }, way), true);
  page.docs.comments.edit({ key: moved }, saved.id);
  page.type("");
  assert.equal(stillSays({ key: KEY }, way), true, "an empty edit leaves the saved words alone");
  page.docs.comments.remove({ key: moved }, saved.id);
  assert.equal(stillSays({ key: KEY }, way), false, "a waiting Send can't take the old copy after a move");
});

test("two pages writing on two parts at the same time lose nothing", async () => {
  const one = await open(),
    two = await one.page(),
    i = one.part("First"),
    j = one.part("Second");
  one.hover(i);
  await one.click(`comment-${i}`);
  one.type("From one, not kept yet");
  two.hover(j);
  await two.click(`comment-${j}`);
  two.type("From two");
  two.docs.comments.keep();
  one.docs.comments.keep();
  one.docs.comments.tick(one.docs.doc());
  two.docs.comments.tick(two.docs.doc());
  assert.deepEqual(
    [one, two].map((page) => page.docs.comments.input.value()),
    ["From one, not kept yet", "From two"],
    "each keeps its own box",
  );
  assert.match(under(two, i), /From one, not kept yetNot sent yet/, "and shows the other's words");
  assert.match(text(two.at("answer-bar")), /^2 unsent comments/);
  await two.click("answers-send");
  assert.match(one.sent[0][2], /From one, not kept yet[^]*From two$/, "in the order of the doc");
});

test("words typed after another page took the first ones are still there, whatever it does with those", async () => {
  for (const act of ["add", "send"]) {
    const one = await open(),
      i = one.part("First");
    one.hover(i);
    await one.click(`comment-${i}`);
    one.type("Words");
    one.docs.comments.keep();
    const two = await one.page();
    assert.equal(two.docs.comments.input.value(), "Words");
    one.type("Words and the rest");
    assert.equal(two.docs.comments.box, null, "it's open where the keyboard is");
    await (act === "add" ? one.click("comment-add") : two.click("answers-send"));
    one.docs.comments.tick(one.docs.doc());
    one.docs.comments.keep();
    assert.equal(one.docs.comments.box, null, "the edit is finished");
    assert.deepEqual(
      kept().list.map((c) => c.text),
      ["Words and the rest"],
      act,
    );
  }
});

test("keys still reach a comment another page adds twice as you type on", async () => {
  const one = await open(),
    i = one.part("First");
  one.hover(i);
  await one.click(`comment-${i}`);
  const { comments } = one.docs,
    { input } = comments,
    two = await one.page(),
    key = (words) => {
      input.set_value(words);
      input.listeners.change({}, one.cx);
      comments.keep();
    };
  comments.focused = true;
  key("Words");
  for (const words of ["Words more", "Words more still"]) {
    two.docs.comments.ready(two.docs.doc());
    two.docs.comments.edit(two.docs.doc(), kept().drafts[0].id);
    two.docs.comments.add(two.docs.doc());
    comments.tick(one.docs.doc());
    assert.equal(comments.box, null);
    key(words);
  }
  assert.deepEqual(
    kept().drafts.map((d) => d.text),
    ["Words more still"],
  );
});

test("what's typed in an empty box that's closing goes in the one that opened", async () => {
  const page = await open();
  await page.write("First", "Hello");
  const { comments } = page.docs,
    i = page.part("Second");
  page.hover(i);
  await page.click(`comment-${i}`);
  const closing = comments.input;
  comments.reply(page.docs.doc(), kept().list[0].id);
  assert.notEqual(comments.input, closing);
  for (const letters of ["M", "ine"]) {
    closing.set_value(letters);
    closing.listeners.change({}, page.cx);
  }
  comments.keep();
  assert.deepEqual([comments.input.value(), kept().drafts.map((d) => d.text)], ["Mine", ["Mine"]]);
});

test("a closing box passes on what's typed in it, and not the words it was opened on", async () => {
  const page = await open(),
    { comments } = page.docs,
    doc = page.docs.doc();
  comments.quote(doc, page.part("Second"), "Second part");
  const closing = comments.input;
  comments.open(doc, -2);
  if (comments.input === closing) assert.fail("the whole doc's box is another");
  const quote = closing.value(),
    says = [];
  for (const words of [quote.slice(0, -2), `M${quote}`, "ine"]) {
    comments.left.passedOn = words === "ine";
    closing.set_value(words);
    closing.listeners.change({}, page.cx);
    says.push(comments.input.value());
  }
  assert.deepEqual(says, ["", "M", "Mine"]);
});

test("a new comment cancelled with words in it can be brought back", async () => {
  const page = await open(),
    i = page.part("First");
  page.hover(i);
  await page.click(`comment-${i}`);
  page.type("Hold on");
  const { id } = page.docs.comments.box;
  await page.click("comment-cancel");
  assert.deepEqual(kept(), { list: [], drafts: [] });
  assert.match(under(page, i), /Removed “Hold on”Undo/);
  await page.click(`undo-${id}`);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Hold on"],
  );
});

test("a box still being written goes along with a doc that moves", async () => {
  for (const keep of [true, false]) {
    const page = await open(),
      i = page.part("First"),
      moved = "~/docs/new/plan.md",
      body = page.files["plan.md"];
    page.hover(i);
    await page.click(`comment-${i}`);
    if (keep) {
      page.type("Half");
      page.docs.comments.keep();
    }
    page.type("Half a thought more");
    host.state.exec = async () => ({
      code: 0,
      stdout: `${Date.now()} ${body.length} /fake/home/docs/new/plan.md`,
      stderr: "",
    });
    await page.docs.load(page.cx);
    page.docs.show(moved, page.cx);
    assert.equal(page.docs.comments.input.value(), "Half a thought more");
    assert.deepEqual(
      Object.entries(host.state.shared["tc.docs.comments"])
        .filter(([key]) => key === moved)
        .map(([, all]) => all.drafts.map((d) => d.text)),
      [["Half a thought more"]],
    );
  }
});

test("a comment being written goes along with its doc, and never to another that takes the path it left", async () => {
  const page = await open(),
    second = await page.page(),
    i = page.part("First");
  page.hover(i);
  await page.click(`comment-${i}`);
  page.type("Half");
  page.files["moved.md"] = page.files["plan.md"];
  delete page.files["plan.md"];
  await second.docs.load(second.cx);
  page.draw(); // As Herdr does when what's shared changes.
  page.files["plan.md"] = PLAN.replace("# Plan", "# Another doc");
  await second.docs.load(second.cx);
  page.type("Half a thought");
  page.docs.close();
  assert.deepEqual(kept().drafts, []);
  assert.deepEqual(
    host.state.shared["tc.docs.comments"]["~/.claude/plans/moved.md"].drafts.map((d) => d.text),
    ["Half a thought"],
  );
});

test("a comment on a point that left the TL;DR still shows", async () => {
  const body = PLAN.replace("- Short one.", "- Short one.\n- Long two."),
    page = await open({ body });
  await page.write("Short", "Mine.");
  await page.save(body.replace("- Short one.\n", ""));
  assert.match(text(page.at("tldr")), /Long two\..*Mine\..*On text that changed.*Short one\./s);
});

test("a page never opens a box another page is writing in, once it's up itself", async () => {
  const one = await open(),
    two = await one.page(),
    i = one.part("First"),
    j = one.part("Second");
  two.hover(j);
  await two.click(`comment-${j}`);
  two.type("Half a th");
  two.docs.comments.keep();
  one.docs.comments.tick(one.docs.doc());
  assert.equal(one.docs.comments.box, null);
  await one.write("First", "Done.");
  one.docs.comments.tick(one.docs.doc());
  assert.equal(one.docs.comments.box, null);
  assert.deepEqual([kept().list.map((c) => c.text), kept().drafts.map((d) => d.text)], [["Done."], ["Half a th"]]);
});

test("Love it adds an ordinary comment, and only that press's words can be taken back", async () => {
  const page = await open();
  await page.click("comment-whole");
  page.type("Love it");
  await page.click("comment-add");
  const written = ids();
  assert.ok(page.at("whole-love"), "Love it beside Comment");
  await page.click("whole-love");
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Love it", "Love it"],
  );
  assert.equal(page.docs.comments.box, null);
  assert.match(text(page.at(`end-${KEY}`)), /Love itNot sent yet\u2003whole doc/);
  assert.deepEqual(page.sent, []);
  await (await page.page()).click("whole-love");
  assert.deepEqual(ids(), written);
});

test("in a short pane the marks appear once at the doc's end and stay when Send needs the bar", async () => {
  const page = await open();
  page.docs.height = 320;
  assert.ok(page.at("end-love"));
  assert.equal(Boolean(page.at("whole-love")), false);
  await page.click("end-love");
  assert.ok(page.at("answers-send"));
  await page.click("end-love");
  assert.deepEqual(kept().list, []);
});

test("the first mark brings Send up above the buttons under the pointer and both rows end flush", async () => {
  for (const width of [1400, 380, 320]) {
    const page = await open();
    page.docs.width = width;
    const bar = () => page.at(`float-${KEY}-in`),
      label = text(page.at("comment-whole")),
      ends = () => {
        const rows = kids(bar()),
          send = rows.find((row) => find(row, "answers-send")),
          tools = rows.at(-1);
        assert.ok(send && send !== tools);
        assert.ok(style(send, "w_full") && (style(send, "justify_between") || style(send, "justify_end")));
        assert.equal(kids(tools).at(-1).elementId, "to-top");
        assert.ok(style(tools, "w_full") && style(find(tools, "to-top"), "ml_auto"), `arrow at the end at ${width}`);
        assert.equal(text(find(tools, "comment-whole")), label);
        assert.ok(!style(find(tools, "comment-whole"), "flex_1"), "the heart stays beside Comment");
      };
    bar().handlers.on_size_change({ width: Math.min(width, 320), height: 42 }, page.cx);
    bar().handlers.on_hover(true, page.cx);
    await page.click("whole-love");
    assert.match(text(bar()), /^1 unsent comment/);
    ends();
    bar().handlers.on_hover(false, page.cx);
    ends();
    await page.write("First", "More.");
    assert.match(text(bar()), /^2 unsent comments/);
    ends();
  }
});

test("on a doc with questions the marks are at the end, clear of the choices and answer count", async () => {
  const page = await open({ body: ASKS });
  assert.ok(page.at("end-why"));
  assert.equal(page.at("whole-why"), null);
  await page.click("end-love");
  assert.deepEqual(page.docs.answers.waiting(page.docs.doc()), []);
  assert.equal(kept().list[0].text, "Love it");
});

test("Comment gives up its label before the marks push Close off a narrow bar", async () => {
  const page = await open();
  page.docs.width = 320;
  assert.equal(text(page.at("comment-whole")), "");
  assert.ok(page.at("whole-why"));
  assert.ok(page.at("close-doc"));
});

test("Not this and Don't get it leave the caret at the end and a press outside keeps the comment", async () => {
  for (const [name, words] of [
    ["not", "Not this"],
    ["why", "Don't get it"],
  ]) {
    const page = await open(),
      { comments } = page.docs;
    assert.ok(page.at(`whole-${name}`), words);
    await page.click(`whole-${name}`);
    assert.equal(comments.input.value(), words);
    assert.deepEqual(comments.input.selected_range(), { start: words.length, end: words.length });
    assert.deepEqual([kept().list, kept().drafts.map((d) => d.text)], [[], [words]], "still being written, and kept");
    const later = [];
    page.cx.timer.after = (_ms, fn) => later.push(fn);
    comments.input.listeners.focus({}, page.cx);
    comments.input.listeners.blur({}, page.cx);
    for (const after of later) after(page.cx);
    assert.equal(comments.box, null);
    assert.deepEqual([kept().list.map((c) => c.text), kept().drafts], [[words], []]);
    assert.ok(page.at("answers-send"));
    assert.deepEqual(page.sent, []);
    await page.click(`whole-${name}`);
    assert.deepEqual(kept().list, []);
  }
});

// Every place a mark has a box: under the doc, on words you selected, and over an enlarged picture.
const markedOn = {
  "all of the doc": async () => {
    const page = await open();
    return { page, press: () => page.click("whole-not") };
  },
  "selected words": async () => {
    const page = await open(),
      select = selecting(page);
    return {
      page,
      press: () => {
        select([page.part("Second") + 1, "Second"]);
        return page.click("quote-not");
      },
    };
  },
  "a picture": async () => {
    const page = await enlarged();
    await page.whole();
    return { page, press: () => page.click("zoomed-not") };
  },
};
for (const [where, begins] of Object.entries(markedOn)) {
  test(`Cancel takes out a mark on ${where} that's still being written, and Undo brings back its reason too`, async () => {
    const { unsentOn } = await loadMod("../shared/doc-comments.js");
    for (const reload of [false, true]) {
      const { page, press } = await begins();
      await press();
      const { id } = page.docs.comments.box;
      page.type("Not this, it's too wide");
      page.docs.comments.keep();
      let { docs } = page;
      if (reload) {
        // Another copy of Docs goes on with the box, as after an update.
        docs = (await page.page()).docs;
        if (!docs.comments.box) docs.comments.edit(docs.doc(), id); // One on all of the doc waits at its end.
        assert.equal(docs.comments.box.id, id);
      }
      docs.comments.cancel(docs.doc());
      assert.deepEqual(
        [kept().list, kept().drafts, unsentOn(docs.doc())],
        [[], [], []],
        "nothing of it waits for a Send",
      );
      docs.comments.undo(docs.doc(), id);
      assert.deepEqual(
        kept().list.map((c) => c.text),
        ["Not this, it's too wide"],
      );
    }
  });

  test(`Cancel right after a mark on ${where} takes it out, and Undo brings it back`, async () => {
    const { page, press } = await begins(),
      { comments } = page.docs;
    await press();
    const { id } = comments.box;
    comments.cancel(page.docs.doc());
    assert.deepEqual([kept().list, kept().drafts], [[], []]);
    comments.undo(page.docs.doc(), id);
    assert.deepEqual(
      kept().list.map((c) => c.text),
      ["Not this"],
    );
  });

  test(`a mark on ${where} whose box is still open is kept as you go elsewhere, and pressed again it's taken back`, async () => {
    const { page, press } = await begins(),
      { comments } = page.docs;
    if (where !== "all of the doc") {
      // There the box has the place of the buttons.
      await press();
      await press();
      assert.deepEqual([kept().list, kept().drafts, comments.box], [[], [], null]);
    }
    await press();
    comments.leave();
    assert.deepEqual([kept().list.map((c) => c.text), kept().drafts], [["Not this"], []]);
  });

  test(`a reason on ${where} that you clear to write another holds the mark back from every Send`, async () => {
    const { unsentOn } = await loadMod("../shared/doc-comments.js"),
      { page, press } = await begins(),
      { comments } = page.docs;
    await press();
    page.type("Not this, because it");
    comments.keep();
    page.type("");
    comments.input.listeners.blur({}, page.cx);
    assert.deepEqual([unsentOn(page.docs.doc()), kept().list], [[], []]);
  });

  test(`a reason you're halfway through on ${where} stays open and isn't sent from elsewhere as you click away`, async () => {
    const { openOn, unsentOn } = await loadMod("../shared/doc-comments.js"),
      { page, press } = await begins(),
      { comments } = page.docs,
      later = [],
      leaves = () => {
        comments.input.listeners.focus({}, page.cx);
        comments.input.listeners.blur({}, page.cx);
        for (const after of later.splice(0)) after(page.cx);
      };
    page.cx.timer.after = (_ms, fn) => later.push(fn);
    await press();
    page.type("Not this, because it");
    leaves();
    assert.ok(page.at("comment-cancel"));
    assert.equal(page.at("comment-remove"), null, "Cancel is what takes it out");
    assert.equal(comments.box?.text, "Not this, because it");
    assert.deepEqual(unsentOn(page.docs.doc()), []);
    assert.equal(openOn(page.docs.doc()).length, 1);
    page.type("Not this");
    leaves();
    assert.equal(comments.box, null, "back to only the mark there's nothing more to it");
    assert.deepEqual(
      unsentOn(page.docs.doc()).map((c) => c.text),
      ["Not this"],
    );
  });
}

test("Cancel on a mark that was added before is as on any comment: it says what it said", async () => {
  const page = await open(),
    { comments } = page.docs;
  await page.click("whole-not");
  page.type("Not this size");
  await page.click("comment-add");
  const [{ id }] = kept().list;
  comments.edit(page.docs.doc(), id);
  page.type("Not this size or color");
  comments.cancel(page.docs.doc());
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Not this size"],
  );
});

test("a Send from elsewhere takes a mark with nothing added, none from the first letter on, and one here takes it with its reason", async () => {
  const { unsentOn } = await loadMod("../shared/doc-comments.js"),
    page = await open(),
    select = selecting(page);
  select([page.part("Second") + 1, "Second"]);
  await page.click("quote-not");
  const says = () => unsentOn(page.docs.doc()).map((c) => c.text);
  assert.deepEqual(says(), ["Not this"]);
  page.type("Not this,");
  assert.deepEqual(says(), [], "before the typing rests");
  page.type("Not this, it's too wide");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /Not this, it's too wide/);
  assert.deepEqual(
    kept().list.map((c) => [c.text, Boolean(c.sent)]),
    [["Not this, it's too wide", true]],
  );
});

test("a mark whose pane closed or stopped with its box open still goes with any Send, once", async () => {
  const { commentsWent, openOn, unsentOn } = await loadMod("../shared/doc-comments.js");
  for (const [where, begins] of Object.entries(markedOn))
    for (const closes of [true, false]) {
      const { page, press } = await begins(),
        doc = page.docs.doc();
      await press();
      if (closes) page.docs.close(undefined, page.cx);
      const all = unsentOn(doc);
      assert.deepEqual([all.map((c) => c.text), openOn(doc)], [["Not this"], []], where);
      commentsWent(doc, all, { at: 5, to: "t14" });
      assert.deepEqual(
        [kept().list.map((c) => [c.text, c.sent]), kept().drafts, unsentOn(doc)],
        [[["Not this", 5]], [], []],
        where,
      );
    }
});

test("another pane that opens the doc and goes on leaves the mark's box you're in open, with its reason held back", async () => {
  const { unsentOn } = await loadMod("../shared/doc-comments.js"),
    page = await open(),
    select = selecting(page);
  select([page.part("Second") + 1, "Second"]);
  await page.click("quote-not");
  const { comments } = page.docs,
    { id } = comments.box;
  comments.focused = true;
  const other = await page.page();
  assert.equal(other.docs.comments.box, null);
  other.docs.comments.leave();
  comments.tick(page.docs.doc());
  assert.equal(comments.box?.id, id);
  page.type("Not this, it's too wide");
  assert.deepEqual(unsentOn(page.docs.doc()), []);
  comments.cancel(page.docs.doc());
  assert.deepEqual([kept().list, kept().drafts], [[], []]);
  comments.undo(page.docs.doc(), id);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Not this, it's too wide"],
  );
});

test("a reason typed after its mark went comes back with Undo as a comment of its own", async () => {
  const { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js"),
    page = await open(),
    { comments } = page.docs,
    doc = page.docs.doc();
  await page.click("whole-not");
  const { box } = comments;
  commentsWent(doc, unsentOn(doc), { at: 5, to: "t14" });
  comments.edit(doc, box.id);
  page.type("Not this, it's too wide");
  comments.cancel(doc);
  const says = () => kept().list.map((c) => [c.text, c.sent]);
  assert.deepEqual(says(), [["Not this", 5]], "what went stays");
  const [{ comment }] = comments.removed;
  assert.match(text(page.at(`end-${KEY}`)), /Removed .Not this, it's too wide/);
  comments.undo(doc, comment.id);
  assert.deepEqual(says(), [
    ["Not this", 5],
    ["Not this, it's too wide", undefined],
  ]);
});

test("a mark you erase to the last letter is gone as any comment is, and isn't sent", async () => {
  const { unsentOn } = await loadMod("../shared/doc-comments.js");
  for (const [where, begins] of Object.entries(markedOn)) {
    const { page, press } = await begins();
    await press();
    page.type("");
    page.docs.comments.leave();
    assert.deepEqual([kept().list, kept().drafts, unsentOn(page.docs.doc())], [[], [], []], where);
  }
});

test("a Send that waits its turn leaves one that's being written again, also after its doc moved to another folder", async () => {
  const { stillSays, unsentOn, wayOf } = await loadMod("../shared/doc-comments.js");
  for (const kind of ["a mark", "a comment"]) {
    const page = await open(),
      { comments } = page.docs;
    if (kind === "a mark") await page.click("whole-not");
    else {
      comments.open(page.docs.doc(), page.part("Second"));
      page.type("It's too wide");
      comments.shut(true);
    }
    const [c] = unsentOn(page.docs.doc()),
      way = wayOf(c);
    page.files["moved.md"] = page.files["plan.md"];
    delete page.files["plan.md"];
    await page.docs.load(page.cx);
    await settle();
    assert.notEqual(page.docs.doc().key, KEY);
    assert.ok(stillSays({ key: KEY }, way), kind);
    if (kind === "a comment") comments.edit(page.docs.doc(), c.id);
    page.type(`${c.text}, and`);
    comments.keep();
    assert.equal(stillSays({ key: KEY }, way), false, kind);
  }
});

test("a mark open in two panes goes once, and closes in the other as it's taken back or cancelled", async () => {
  for (const act of ["press", "cancel"]) {
    const page = await open(),
      other = await page.page();
    await page.click("whole-not");
    other.docs.comments.tick(other.docs.doc());
    other.draw();
    if (act === "press") await other.click("whole-not");
    else {
      const { id } = page.docs.comments.box;
      other.docs.comments.edit(other.docs.doc(), id);
      other.docs.comments.cancel(other.docs.doc());
    }
    page.docs.comments.tick(page.docs.doc());
    assert.equal(page.docs.comments.box, null, act);
    assert.deepEqual([kept().list, kept().drafts], [[], []], act);
  }
});

test("a reason typed while Docs loads again is still a new comment's, so Cancel gives it back", async () => {
  const page = await open(),
    { keepTyped } = await loadMod("../mods/tc-docs/comment-store.js"),
    select = selecting(page);
  select([page.part("Second") + 1, "Second"]);
  await page.click("quote-not");
  const { box } = page.docs.comments;
  keepTyped({ ...box }, "Not this, it's too wide", box.text);
  const { docs } = await page.page();
  docs.comments.cancel(docs.doc());
  assert.deepEqual([kept().list, kept().drafts], [[], []]);
  docs.comments.undo(docs.doc(), box.id);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Not this, it's too wide"],
  );
});

test("a mark on a few words stays with their part as a save moves it, and never goes to the one that took its place", async () => {
  // Long enough that its own words find it wherever it goes, which the few selected ones wouldn't.
  const green = "Green is the color of most leaves, and of the light that says go at a crossing.",
    lines = ["Red.", green, "Blue.", "Gray."],
    body = (some) => `# Colors\n\n## One\n\n${some.join("\n\n")}\n\n## Two\n\nThe end.\n`,
    page = await open({ body: body(lines) }),
    select = selecting(page),
    i = page.part("Green");
  select([i + 1, "Gr"]);
  await page.click("quote-love");
  const [{ on }] = kept().list,
    { anchorOf, placeOf } = await loadMod("../mods/tc-docs/comment-store.js");
  const { index, key, text: said } = anchorOf(page.docs.doc(), i);
  await page.save(body(["Red.", "Yellow.", "Blue.", "Gray."]).replace("The end.", `The end.\n\n${green}`));
  assert.deepEqual(placeOf(page.docs.doc(), on), { index: page.part("Green"), changed: false });
  assert.deepEqual([on.index, on.key, on.text], [index, key, said], "its part is kept as any comment's is");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /> Gr\n   Love it/);
});

test("a mark on a long selection keeps it short, as Comment does, and each selection has its own", async () => {
  const { inShort } = await loadMod("../shared/markdown.js"),
    long = (end) => `${"so many words of one paragraph ".repeat(1500)}${end}`,
    page = await open(),
    select = selecting(page),
    i = page.part("Second"),
    marks = (words) => {
      select([i + 1, words]);
      return page.click("quote-love");
    };
  await marks(long("here"));
  await marks(long("here").replace("so many words", "so many WORDS").replaceAll("of one", "of  one"));
  await marks(`${"so many words of one paragraph ".repeat(1501)}here`);
  assert.equal(kept().list.length, 3);
  assert.ok(JSON.stringify(kept().list).length < 5000);
  await marks(long("here"));
  assert.equal(kept().list.length, 2, "pressed again on the same words it's taken back");
  await page.click("answers-send");
  assert.ok(page.sent[0][2].length < 5000, `${page.sent[0][2].length} letters`);
  assert.ok(page.sent[0][2].includes(`> ${inShort(long("here"))}`));
});

test("a mark kept before its words had a place of their own still shows, goes and can be taken back", async () => {
  const page = await open(),
    select = selecting(page),
    { keepComments, anchorOf } = await loadMod("../mods/tc-docs/comment-store.js"),
    doc = page.docs.doc(),
    i = page.part("Second"),
    old = (n, text) => ({ id: `mark-love-${n}`, on: { ...anchorOf(doc, i), text }, text: "Love it" });
  keepComments(doc, { list: [old(1, "Second"), old(2, "far too long ".repeat(4000))] });
  assert.match(under(page, i), /Love it/);
  select([i + 1, "Second"]);
  assert.ok(page.at("quote-love"));
  await page.click("answers-send");
  assert.match(page.sent[0][2], /> Second\n   Love it/);
  assert.ok(page.sent[0][2].length < 5000, "one that's too long for a message doesn't hold up the rest");
  keepComments(doc, { list: [old(1, "Second")] });
  select([i + 1, "Second"]);
  await page.click("quote-love");
  assert.deepEqual(kept().list, []);
});

test("a press never takes back words since typed here or in another pane", async () => {
  const page = await open(),
    other = await page.page();
  await page.click("whole-not");
  const takeBack = other.at("whole-not").handlers.on_click;
  page.type("Not this size");
  await page.click("comment-add");
  takeBack({}, other.cx);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Not this size"],
  );
  await other.click("whole-not");
  other.type("Not this color");
  other.docs.comments.keep();
  await page.click("whole-not");
  assert.deepEqual(
    page.docs.comments.waiting(page.docs.doc()).map((c) => c.text),
    ["Not this size", "Not this color", "Not this"],
  );
});

test("marks on selected words keep each selection with its own comment", async () => {
  const page = await open(),
    select = selecting(page),
    i = page.part("Second");
  select([i + 1, "Second"]);
  assert.ok(page.at("quote-love"));
  await page.click("quote-love");
  assert.match(under(page, i), /Love it/);
  select([i + 1, "part"]);
  await page.click("quote-love");
  select([i + 1, "Second"]);
  await page.click("quote-love");
  await page.click("quote-why");
  assert.equal(page.docs.comments.input.value(), "Don't get it");
  page.type("Don't get it yet");
  await page.click("comment-add");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /> part\n   Love it/);
  assert.match(page.sent[0][2], /> Second\n   Don't get it yet/);
});

test("a selection that touches a question or its choices never offers marks", async () => {
  for (const part of ["Which way", "The reader"]) {
    const page = await open({ body: ASKS }),
      select = selecting(page);
    select([page.part("Why we ask") + 1, "ask"]);
    assert.ok(page.at("quote-love"));
    select([page.part(part) + 1, part]);
    assert.ok(page.at("copy-quote"));
    assert.equal(Boolean(page.at("quote-love")), false);
  }
});

test("a late press can't mark words, a picture or a doc that's no longer there", async () => {
  const page = await open(),
    select = selecting(page),
    i = page.part("First");
  select([i + 1, "First"]);
  const quote = page.at("quote-not").handlers.on_click;
  select([i + 1, "part"]);
  quote({}, page.cx);
  assert.deepEqual(ids(), []);
  const whole = page.at("whole-love").handlers.on_click;
  page.docs.show(null, page.cx);
  whole({}, page.cx);
  assert.deepEqual(ids(), []);
  const pictures = await enlarged(),
    picture = pictures.at("zoomed-why").handlers.on_click;
  await pictures.click("zoomed-next");
  picture({}, pictures.cx);
  assert.deepEqual(ids(), []);
});

test("a mark added between Send and its answer stays behind, even with the same words", async () => {
  const answer = Promise.withResolvers(),
    got = [];
  const page = await open({
    hc: async (args) => {
      got.push(asWritten(args[2]));
      return answer.promise;
    },
  });
  await page.click("whole-love");
  await page.click("answers-send");
  assert.equal(got.length, 1);
  await page.click("whole-love");
  await page.click("whole-not");
  answer.resolve({ code: 0, stdout: "", stderr: "" });
  await settle();
  page.docs.comments.shut();
  assert.equal(got.length, 1);
  assert.equal(got[0].match(/Love it/g).length, 1);
  assert.doesNotMatch(got[0], /Not this/);
  assert.deepEqual(
    kept().list.map((c) => [c.text, Boolean(c.sent)]),
    [
      ["Love it", true],
      ["Love it", false],
      ["Not this", false],
    ],
  );
});

test("a mark added while the recipient's draft holds Send stays out of the message", async () => {
  const page = await open();
  host.state.boxes = () => "draft";
  page.cx.sleep = settle;
  await page.write("First", "Only this.");
  await page.click("answers-send");
  assert.deepEqual(page.sent, []);
  await page.click("whole-love");
  host.state.boxes = () => "empty";
  for (let i = 0; i < 60 && !page.sent.length; i++) await settle();
  assert.match(page.sent[0][2], /Only this\.$/);
  assert.doesNotMatch(page.sent[0][2], /Love it/);
  assert.deepEqual(
    kept().list.map((c) => Boolean(c.sent)),
    [true, false],
  );
});

test("a cleared edit follows its id through windows, other comments, doc changes, reloads and late receipts", async () => {
  const { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js");
  const from = Number(process.env.SEED ?? 1);
  for (let seed = from; seed < from + Number(process.env.RUNS ?? 6); seed++) {
    const roll = random(seed),
      first = await open(),
      saved = new Map();
    first.files["other.md"] = "# Another page\n\nOther words.\n";
    await first.docs.load(first.cx);
    let page = first,
      other = await first.page();
    const doc = () => page.docs.doc(),
      editor = () => page.docs.comments;
    for (let step = 0; step < 8; step++) {
      const trace = `seed ${seed}, step ${step}`;
      editor().open(doc(), page.part("First"));
      const id = editor().box.id,
        original = `original-${seed}-${step}.`;
      saved.set(id, original);
      page.type(original);
      editor().add(doc());
      const sent = unsentOn(doc()).find((c) => c.id === id);
      editor().edit(doc(), id);
      page.type("");
      assert.equal(unsentOn(doc()).find((c) => c.id === id)?.text, original, trace);
      const draft = `replacement-${seed}-${step}.`;
      page.type(draft);
      editor().keep();
      const route = Math.floor(roll() * 4);
      if (route === 0) {
        editor().open(doc(), page.part("Second"));
        page.type(`other ${step}`);
        editor().add(doc());
      } else if (route === 1) {
        page.docs.show("~/.claude/plans/other.md", page.cx);
        assert.deepEqual(unsentOn(doc()), []);
        page.docs.show(KEY, page.cx);
      } else if (route === 2) {
        page.docs.close();
        page = await first.page();
      } else [page, other] = [other, page];
      editor().tick(doc());
      if (editor().box?.id !== id) editor().edit(doc(), id);
      assert.equal(editor().input.value(), draft, trace);
      const cancel = step === 0 || roll() < 0.5,
        late = step > 0 && roll() < 0.4;
      if (!cancel) {
        page.type("");
        editor().shut(true);
      }
      if (late) commentsWent(doc(), [sent], { at: 10, to: "t14" });
      if (cancel) editor().cancel(doc());
      else assert.equal(page.at(`undo-${id}`), null, trace);
      const back = kept().list.find((c) => c.id === id);
      assert.equal(back?.text, saved.get(id), `${trace}, route ${route}: lost the original`);
      if (late) assert.equal(back.sent, 10, trace);
      saved.delete(id);
      if (roll() < 0.4) await page.docs.answers.send(doc(), page.cx);
    }
  }
});

test("empty edits, Undo, long and short sends, retries and reloads in any order", async () => {
  const { unsentOn } = await loadMod("../shared/doc-comments.js");
  const from = Number(process.env.SEED ?? 1);
  for (let seed = from; seed < from + Number(process.env.RUNS ?? 5); seed++) {
    const roll = random(seed),
      first = await open(),
      pending = new Map(),
      delivered = [],
      expected = [];
    first.files["other.md"] = "# Another page\n\nOther words.\n";
    await first.docs.load(first.cx);
    let page = first,
      other = await first.page(),
      lose = false,
      full = false,
      message;
    const run = host.state.exec;
    host.state.writeTextFile = async (_file, words) => {
      if (full) throw new Error("no room");
      message = words;
    };
    host.state.exec = async (cmd, args, ...more) => {
      if (args[1] !== "send-file") return run(cmd, args, ...more);
      delivered.push(message);
      if (lose) throw new Error("lost reply");
      return { code: 0, stdout: "sent", stderr: "" };
    };
    host.state.hc = async ([, , words]) => {
      assert.ok(words.length < 32000);
      delivered.push(words);
      return { code: 0, stdout: "", stderr: "" };
    };
    for (let step = 0; step < 32; step++) {
      const doc = page.docs.doc(),
        { comments, answers } = page.docs,
        action = Math.floor(roll() * 15),
        label = `word-${seed}-${step}:`,
        where = `seed ${seed}, step ${step}, action ${action}`;
      const add = (words) => {
        comments.open(doc, page.part("First"));
        page.type(words);
        comments.add(doc);
        pending.set(ids().at(-1), words);
      };
      if (!pending.size || action < 3) {
        const words = label + (action === 0 ? "x".repeat(35000) : "short");
        add(words);
      } else if (action < 10) {
        const [id, old] = [...pending][Math.floor(roll() * pending.size)];
        const order = ids();
        comments.edit(doc, id);
        page.type(roll() < 0.5 ? "" : "   ");
        assert.equal(unsentOn(other.docs.doc()).find((c) => c.id === id)?.text, old, where);
        if (action === 3 || action === 4) {
          if (action === 3) {
            page.type(label);
            if (roll() < 0.5) comments.keep();
          }
          comments.cancel(doc);
          assert.equal(kept().list.find((c) => c.id === id)?.text === old, true, `${where}: Cancel lost the original`);
          assert.deepEqual(ids(), order, where);
          pending.set(id, old);
        } else if (action === 5) {
          page.docs.close();
          page = await first.page();
        } else if (action === 6) {
          page.docs.show("~/.claude/plans/other.md", page.cx);
          assert.equal(page.docs.doc().key, "~/.claude/plans/other.md");
          assert.deepEqual(unsentOn(page.docs.doc()), []);
          page.docs.show(KEY, page.cx);
        } else if (action === 7) {
          page.type(label);
          comments.add(doc);
          pending.set(id, label);
        } else {
          if (action === 8) comments.add(doc);
          else comments.shut(true);
          assert.equal(page.at(`undo-${id}`), null, where);
          comments.remove(doc, id);
          pending.delete(id);
          if (roll() < 0.5) {
            comments.undo(doc, id);
            pending.set(id, old);
          }
        }
      } else if (action === 10) {
        [page, other] = [other, page];
        page.docs.comments.tick(page.docs.doc());
      } else {
        full = action === 11;
        lose = action === 12;
        if (lose) add(label + "y".repeat(35000));
        let clear;
        if (action === 13) {
          const id = [...pending.keys()][Math.floor(roll() * pending.size)];
          clear = () => {
            other.docs.comments.edit(other.docs.doc(), id);
            other.type("");
            other.docs.comments.shut(true);
            clear = null;
          };
        }
        host.state.boxes = () => {
          clear?.();
          return "none";
        };
        const goes = [...pending].filter(([, words]) => !full || words.length < 32000);
        if (goes.length) expected.push(goes.map(([, words]) => words).sort());
        await answers.send(doc, page.cx);
        assert.ok(!clear, where);
        if (lose) assert.match(answers.failedOn(doc), /may have/, where);
        else for (const [id] of goes) pending.delete(id);
        assert.deepEqual(
          delivered.map((s) => s.match(/word-\d+-\d+:\w*/g)?.sort()),
          expected,
          where,
        );
      }
      assert.deepEqual(new Map(unsentOn(page.docs.doc()).map((c) => [c.id, c.text])), pending, where);
    }
  }
});

test("marks, typing, taking back, Send, reloads and closing Docs in any order", async () => {
  const marks = { love: "Love it", not: "Not this", why: "Don't get it" },
    { openOn, unsentOn } = await loadMod("../shared/doc-comments.js");
  const from = Number(process.env.SEED ?? 1);
  for (let seed = from; seed < from + Number(process.env.RUNS ?? 5); seed++) {
    const roll = random(seed),
      first = await open(),
      expected = [],
      sent = [];
    let page = first;
    for (let step = 0; step < 32; step++) {
      const action = ["love", "not", "why", "love", "type", "send", "close", "reload"][Math.floor(roll() * 8)];
      const restart = async () => {
        page.docs.close();
        page = await first.page();
      };
      if (action in marks) {
        const text = marks[action],
          i = expected.findIndex((c) => !c.sent && c.text === text);
        await page.click(`whole-${action}`);
        if (i >= 0) expected.splice(i, 1);
        else {
          const next = { text, sent: false };
          expected.push(next);
          if (action !== "love") {
            if (roll() < 0.5) {
              next.text += ` because ${step}`;
              page.type(page.docs.comments.input.value() + ` because ${step}`);
            }
            if (roll() < 0.5) await restart();
            else await page.click("comment-add");
          }
        }
      } else if (action === "type") {
        const text = `word ${step}`;
        await page.write("First", text);
        expected.push({ text, sent: false });
      } else if (action === "send" && expected.some((c) => !c.sent)) {
        sent.push(
          expected
            .filter((c) => !c.sent)
            .map((c) => c.text)
            .sort(),
        );
        for (const c of expected) c.sent = true;
        await page.click("answers-send");
      } else if (action === "close") {
        page.docs.close(KEY, page.cx);
        page.docs.show(KEY, page.cx);
      } else if (action === "reload") await restart();
      const where = `seed ${seed}, step ${step}: ${action}`;
      // One you're still writing comes after those that were added.
      const inOrder = (some) => some.map(({ text, sent }) => `${text}${sent ? ", sent" : ""}`).sort();
      assert.deepEqual(inOrder(page.docs.comments.all(page.docs.doc())), inOrder(expected), where);
      // From the Inbox too, unless it says you're still writing it. One that's in neither would wait there unseen.
      const doc = page.docs.doc(),
        elsewhere = [...unsentOn(doc), ...openOn(doc).map((d) => ({ ...d, text: d.text.trim() }))];
      assert.deepEqual(inOrder(elsewhere), inOrder(expected.filter((c) => !c.sent)), where);
      assert.deepEqual(
        first.sent.map(([, , message]) =>
          message
            .split("\n")
            .filter((line) => /^   [^>]/.test(line))
            .map((line) => line.trim())
            .sort(),
        ),
        sent,
        where,
      );
    }
  }
});

test("the bar takes a comment on all of a doc, which stands at its end, goes with the others and says so", async () => {
  const page = await open(),
    last = page.docs.doc().blocks.length,
    end = () => page.at(`end-${KEY}`),
    bar = () => page.at(`float-${KEY}`);
  assert.match(text(bar()), /^CommentClose doc$/, "there with nothing else to say");
  await page.write("First", "Why first?");
  await page.click("comment-whole");
  assert.ok(find(bar(), "comment-box"));
  assert.equal(find(bar(), "answers-send"), null, "the box is all of the bar");
  assert.equal(text(end()), "");
  assert.equal(page.docs.typedAt(page.docs.doc()), null, "so the page isn't held by it");
  page.docs.comments.inputs.part.set_value("left over");
  page.docs.comments.inputs.part.listeners.blur({}, page.cx);
  assert.equal(page.docs.comments.box.text, "", "the other box's words stay its own");
  page.type("Too long.\nCut it.");
  await page.click("comment-add");
  assert.match(text(end()), /^Too long\.\nCut it\.Not sent yet\u2003whole doc$/);
  assert.match(text(bar()), /2 unsent comments/);
  assert.doesNotMatch(under(page, last - 1), /Too long/, "it isn't on the last part");
  assert.equal(page.docs.varies(page.docs.doc()).has(-1), false);
  await page.save(PLAN.replace("First part.", "Another part.").replace("Second part.", "Gone."));
  assert.doesNotMatch(text(end()), /changed/, "whatever is rewritten, it's still on the doc");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /Comment 2: on the whole doc\n   Too long\.\n   Cut it\.$/);
  assert.match(text(end()), /Sent \d+:\d\d[ap]m\u2003whole doc$/);
  assert.ok(page.at("comment-whole"), "and another can follow");
});

test("going from a part's box to the whole doc's keeps the first's words and gives the second the keyboard", async () => {
  const page = await open(),
    { comments } = page.docs,
    i = page.part("First");
  page.hover(i);
  await page.click(`comment-${i}`);
  page.type("Half a");
  comments.inputs.part.listeners.focus({}, page.cx);
  await page.click("comment-whole");
  comments.inputs.doc.listeners.focus({}, page.cx);
  comments.inputs.part.listeners.blur({}, page.cx);
  assert.deepEqual([comments.focused, comments.box.text, comments.input === comments.inputs.doc], [true, "", true]);
  assert.match(under(page, i), /Half a/);
});

test("a comment on the whole doc keeps its words however its box is left, and an empty box gives the bar back", async () => {
  const page = await open(),
    { comments } = page.docs,
    blur = () => {
      comments.inputs.doc.listeners.focus({}, page.cx);
      comments.inputs.doc.listeners.blur({}, page.cx);
    };
  const later = [];
  page.cx.timer = {
    ...page.cx.timer,
    after: (_ms, fn) => {
      later.push(fn);
      return { cancel() {} };
    },
  };
  const left = () => {
    blur();
    for (const fn of later.splice(0)) fn(page.cx);
  };
  await page.click("comment-whole");
  const active = globalThis.window.is_window_active;
  globalThis.window.is_window_active = () => false;
  blur();
  later.shift()(page.cx);
  assert.ok(comments.box, "another window in front leaves it open");
  globalThis.window.is_window_active = active;
  later.length = 0;
  left();
  assert.equal(comments.box, null);
  assert.ok(page.at("comment-whole"));
  await page.click("comment-whole");
  page.type("All good.");
  left();
  assert.equal(comments.box.text, "All good.", "one with words stays open");
  page.docs.key({ key: "escape" }, { ...page.cx, stop_propagation() {} });
  assert.equal(comments.box, null);
  assert.match(text(page.at(`end-${KEY}`)), /^All good\./, "Escape puts them with the others");
  page.docs.show(null, page.cx);
  page.docs.show(KEY, page.cx);
  comments.tick(page.docs.doc());
  assert.equal(comments.box, null);
  assert.ok(page.at("answers-send"), "back in the doc, they don't take the place of Send");
  await page.click("comment-whole");
  assert.equal(comments.box.text, "All good.", "and a press goes on with them");
  await page.click("comment-add");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /on the whole doc\n   All good\.$/);
});

test("Undo after removing a whole-doc comment restores its saved words", async () => {
  const page = await open(),
    { comments } = page.docs;
  await page.click("comment-whole");
  page.type("First words.");
  await page.click("comment-add");
  const [id] = ids();
  await page.click(`edit-${id}`);
  page.type("First words. And more.");
  await page.click("comment-remove");
  assert.equal(comments.box, null);
  await page.click(`undo-${id}`);
  assert.equal(kept().list[0].text, "First words.");
});

// ---- on an enlarged picture

const PICTURES =
  "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\n![First](one.png)\n\nWords.\n\n![Second](two.png)\n";
// The page open on a doc with two pictures, the first of them enlarged.
async function enlarged(body = PICTURES) {
  const page = await open({ body }),
    { docs, cx } = page,
    sizes = { one: { width: 2000, height: 1000 }, two: { width: 500, height: 2000 } };
  cx.bind_keys ??= () => {};
  // The files aren't there, so the page isn't left to look for them: it could find that out in the middle of a test,
  // even from its first draw.
  docs.imageOf = ({ src }) => ({ path: `docs-images/${src}`, size: sizes[src.replace(".png", "")] ?? null });
  docs.height = 900;
  page.draw();
  await settle();
  const enlarge = () => {
    for (const [name, size] of Object.entries(sizes))
      docs.images.set(`${KEY}|${name}.png`, { hash: docs.doc().hash, path: `docs-images/${name}.png`, size });
    docs.enlarge(docs.doc());
    page.draw();
  };
  enlarge();
  let onPage = 0,
    held = true; // How often the page took the keyboard, and whether it has it.
  Object.assign(docs.handle, {
    focus: () => {
      onPage++;
      held = true;
    },
    is_focused: () => held,
  });
  for (const input of Object.values(docs.comments.inputs))
    input.focus = () => {
      held = false;
    };
  const keys = (...names) => names.forEach((key) => docs.key({ key, keystroke: key }, cx));
  // The box for the whole picture, which Comment opens. After Add it's still on, so the first press ends it then.
  const whole = async () => {
      const isOpen = () => Boolean(page.at("comment-box")) && !docs.comments.box.on.spot;
      if (docs.marking.on && !isOpen()) await page.click("zoomed-comment");
      if (!isOpen()) await page.click("zoomed-comment");
    },
    say = async (words) => {
      await whole();
      page.type(words);
    },
    icon = () => (page.draw(), icons(page.at("zoomed-comment")))[0],
    // Which of the two is on, by the fill it has then.
    tool = () => ["zoomed-comment", "zoomed-draw"].find((id) => style(page.at(id), "bg") !== undefined) ?? null;
  const sits = () => {
    const { x, y, scale } = docs.zoomed.aim();
    return [x, y, scale];
  };
  return { ...page, enlarge, keys, whole, say, icon, tool, sits, onPage: () => onPage };
}

test("a picture's marks leave a draft alone and stay on that picture", async () => {
  const page = await enlarged(),
    { docs } = page;
  await page.say("in progress");
  assert.ok(page.at("zoomed-love"));
  await page.click("zoomed-love");
  assert.equal(docs.comments.input.value(), "in progress");
  await page.click("zoomed-why");
  assert.equal(docs.comments.input.value(), "Don't get it");
  assert.ok(page.at("comment-box"));
  await page.click("zoomed-why");
  assert.equal(docs.comments.box, null);
  assert.deepEqual(
    kept().drafts.map((c) => c.text),
    ["in progress"],
  );
  await page.click("zoomed-next");
  await page.click("zoomed-love");
  assert.deepEqual(
    kept().list.map((c) => c.on.text),
    ["![First](one.png)", "![Second](two.png)"],
  );
});

test("a question's pictures have no marks", async () => {
  const page = await enlarged(ASKS.replace("Which way?", "Which way?\n\n![First](one.png)"));
  assert.ok(page.at("zoomed-comment"));
  assert.equal(Boolean(page.at("zoomed-love")), false);
});

test("Comment moves the page's one live box to the picture and keeps the draft", async () => {
  const page = await enlarged();
  const { docs, cx } = page;
  const index = docs.zoomed.set.index;
  docs.closeImage();
  docs.comments.open(docs.doc(), index);
  page.type("Half a thought");
  const due = [];
  cx.timer.after = (ms, fn) => {
    if (!ms) due.push(fn);
  };
  let kept;
  cx.notify = (view) => {
    if (view === docs.behind) kept = null;
  };
  Object.defineProperty(docs.behind[RAW], "children", {
    get: () => (kept ??= [docs.behind.view.render(cx)]),
  });
  const boxes = () => {
    const tree = page.draw();
    for (const fn of due.splice(0)) fn(cx);
    return findAll(tree, (n) => n.elementId === "comment-box").length;
  };
  page.enlarge();
  assert.equal(boxes(), 1);
  docs.pickTool("box", cx);
  assert.equal(docs.zoomed.writes, docs.comments.box.id);
  assert.equal(boxes(), 1);
  assert.equal(docs.comments.input.value(), "Half a thought");
  docs.backOut(cx);
  if (docs.zoomed) docs.backOut(cx);
  assert.deepEqual(
    docs.comments.waiting(docs.doc()).map((c) => c.text),
    ["Half a thought"],
  );
});

test("a send that failed has a red sign and plain words over a picture too", async () => {
  const page = await enlarged();
  page.docs.answers.failedOn = () => "Couldn't send to Nav";
  const [said] = findAll(page.draw(), (n) => n.elementId === "zoomed-failed");
  assert.match(text(said), /Couldn't send to Nav/);
  assert.equal(icons(said).length, 1);
  assert.equal(style(said, "text_color"), "#foreground");
});

test("a comment written on an enlarged picture is the page's own, and leaves the picture as it was", async () => {
  const page = await enlarged(),
    { docs } = page,
    was = page.sits(),
    i = page.part("First");
  assert.equal(page.icon(), "message-area.svg");
  await page.say("Too dark");
  assert.ok(page.at("comment-box"));
  assert.deepEqual([page.sits(), docs.zoomed.path], [was, "docs-images/one.png"]);
  const before = page.onPage();
  await page.click("comment-add");
  assert.deepEqual(
    [page.at("comment-box"), page.icon(), page.onPage() - before],
    [null, "message-area-fill.svg", 1],
    "the page has the keyboard again",
  );
  assert.deepEqual(
    kept().list.map((c) => [c.text, c.on.kind]),
    [["Too dark", "image"]],
  );
  page.keys("escape");
  assert.match(
    page.at("zoomed-comment").tip,
    /^Opens yours on the whole image, not sent yet\nType, click a spot, or drag a box\n/,
  );
  await page.whole();
  assert.equal(docs.comments.input.value(), "Too dark");
  assert.match(text(page.at("comment-add")), /Save/);
  page.type("Too dark here");
  await page.click("comment-add");
  page.keys("escape", "escape");
  docs.leaving = null;
  assert.equal(docs.zoomed, null);
  assert.match(under(page, i), /Too dark here/);
  await page.click("answers-send");
  assert.match(page.sent.at(-1)[2], /on the image in "One"\n   > .*First.*\n   Too dark here$/);
});

test("a comment whose picture was taken out isn't on the one beside it, and one with a new caption still is", async () => {
  const three =
      "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\n![First](one.png)\n\n![Mid](mid.png)\n\n![Second](two.png)\n",
    page = await enlarged(three),
    { docs, cx } = page;
  docs.closeImage();
  docs.comments.open(docs.doc(), page.part("Mid"));
  page.type("About mid");
  docs.comments.add(docs.doc());
  await page.save(three.replace("![Mid](mid.png)\n\n", ""));
  page.enlarge();
  await page.click("zoomed-draw");
  assert.equal(page.icon(), "message-area.svg");
  await page.say("About first");
  await page.click("comment-add");
  assert.deepEqual(
    kept().list.map((c) => [c.text, c.on.text]),
    [
      ["About mid", "![Mid](mid.png)"],
      ["About first", "![First](one.png)"],
    ],
  );
  await page.save(three.replace("![Mid](mid.png)\n\n", "").replace("![First]", "![The first one]"));
  page.enlarge();
  await page.click("zoomed-draw");
  await page.whole();
  assert.equal(docs.comments.input.value(), "About first");
});

test("Escape ends commenting with the box it opened and keeps its words, then closes the picture", async () => {
  const page = await enlarged(),
    { docs } = page;
  await page.say("Half a thou");
  page.keys("escape");
  assert.deepEqual(
    [page.at("comment-box"), Boolean(docs.zoomed), kept().list.map((d) => d.text), page.icon()],
    [null, true, ["Half a thou"], "message-area-fill.svg"],
  );
  assert.equal(page.tool(), null);
  await page.whole();
  assert.equal(docs.comments.input.value(), "Half a thou");
  page.keys("escape");
  assert.deepEqual([Boolean(docs.zoomed), page.tool()], [true, null]);
  page.keys("escape");
  docs.leaving = null;
  assert.equal(docs.zoomed, null);
  assert.match(under(page, page.part("First")), /Half a thou.*Not sent yet/s);
  assert.match(text(page.at("answer-bar")), /^1 unsent comment/);
});

test("a comment whose box you closed goes with a Send from the Inbox, and one opened again since waits", async () => {
  const page = await enlarged(),
    { docs } = page,
    { commentsWent, openOn, unsentOn } = await loadMod("../shared/doc-comments.js"),
    says = () => [unsentOn(docs.doc()), openOn(docs.doc())].map((all) => all.map(({ text }) => text));
  await page.say("More room");
  docs.comments.keep();
  assert.deepEqual(says(), [[], ["More room"]], "it's still being written");
  page.keys("escape");
  assert.deepEqual(says(), [["More room"], []]);
  const [one] = unsentOn(docs.doc());
  await page.whole();
  assert.deepEqual(says(), [[], ["More room"]]);
  page.type("More room, please");
  page.keys("escape");
  commentsWent(docs.doc(), [one], { at: 5, to: "t14" });
  assert.deepEqual([kept().drafts, says()], [[], [["More room, please"], []]], "what it says now still has to go");
  commentsWent(docs.doc(), unsentOn(docs.doc()), { at: 6, to: "t14" });
  assert.deepEqual([kept().list.map(({ text, sent }) => [text, sent]), says()], [[["More room, please", 6]], [[], []]]);
});

test("a comment you leave half typed for another one isn't added, so the Inbox doesn't send it, and it's still open to go on with", async () => {
  const page = await open(),
    { docs } = page,
    { openOn, unsentOn } = await loadMod("../shared/doc-comments.js"),
    says = () => [unsentOn(docs.doc()), openOn(docs.doc())].map((all) => all.map(({ text }) => text)),
    i = page.part("First"),
    j = page.part("Second"),
    box = async (at) => {
      page.hover(at);
      await page.click(`comment-${at}`);
    };
  await box(i);
  page.type("Half a th");
  await box(j);
  assert.match(under(page, i), /Half a th/, "its words stay where they were");
  page.type("All of it");
  await page.click("comment-add");
  assert.deepEqual(says(), [["All of it"], ["Half a th"]]);

  const [half] = kept().drafts;
  docs.comments.edit(docs.doc(), half.id);
  assert.equal(text(page.at("comment-add")), "Add", "it was never added");
  page.type("Half a thought no more");
  await page.click("comment-add");
  assert.deepEqual(says(), [["All of it", "Half a thought no more"], []]);
});

test("an edit that ends as it began leaves nothing open, whether the comment has gone or not", async () => {
  for (const sent of [false, true]) {
    const page = await open(),
      { comments } = page.docs,
      doc = page.docs.doc(),
      { openOn, unsentOn } = await loadMod("../shared/doc-comments.js");
    await page.write("First", "Shorter");
    if (sent) await page.click("answers-send");
    comments.edit(doc, ids()[0]);
    page.type("Shorter, a");
    comments.keep();
    page.type("Shorter ");
    page.hover(page.part("Second"));
    await page.click(`comment-${page.part("Second")}`);
    assert.deepEqual([openOn(doc).length, unsentOn(doc).length], [0, sent ? 0 : 1], sent ? "sent" : "added");
  }
});

test("leaving an edit you didn't touch keeps what another page has typed in it since", async () => {
  for (const act of ["leave", "another", "again"]) {
    const one = await open();
    await one.write("First", "Shorter");
    const [id] = ids(),
      two = await one.page(),
      doc = one.docs.doc();
    one.docs.comments.edit(doc, id);
    two.docs.comments.edit(two.docs.doc(), id);
    two.type("Shorter, and much more");
    two.docs.comments.keep();
    if (act === "leave") one.docs.comments.leave();
    if (act === "another") one.docs.comments.open(doc, one.part("Second"));
    if (act === "again") one.docs.comments.edit(doc, id);
    assert.deepEqual(
      kept().drafts.map((d) => d.text),
      ["Shorter, and much more"],
      act,
    );
  }
});

test("a half-typed comment opened again has its words to the last space, and what it quoted", async () => {
  const page = await open(),
    { comments } = page.docs,
    doc = page.docs.doc(),
    leave = async () => {
      page.hover(page.part("Second"));
      await page.click(`comment-${page.part("Second")}`);
    };
  comments.quote(doc, page.part("First"), "First");
  page.type('"First": why ');
  const { id } = comments.box;
  await leave();
  comments.edit(doc, id);
  assert.equal(comments.input.value(), '"First": why ');
  const { set_value } = comments.input;
  let puts = 0;
  comments.input.set_value = function (...all) {
    puts++;
    return set_value.apply(this, all);
  };
  comments.tick(doc);
  assert.equal(puts, 0, "putting them in again would send the caret to the start");
  comments.input.set_value = set_value;
  page.type('"First": ');
  assert.equal(comments.waiting(doc).length, 0, "the quote alone says nothing");
});

test("an added comment you leave halfway through an edit keeps its words for Cancel to go back to", async () => {
  const page = await open(),
    { comments } = page.docs,
    doc = page.docs.doc();
  await page.write("First", "Shorter");
  const [id] = ids();
  comments.edit(doc, id);
  page.type("Shorter, and wi");
  page.hover(page.part("Second"));
  await page.click(`comment-${page.part("Second")}`);
  assert.equal(kept().list[0].text, "Shorter");
  comments.edit(doc, id);
  assert.equal(comments.input.value(), "Shorter, and wi");
  await page.click("comment-cancel");
  assert.deepEqual([kept().list.map((c) => c.text), kept().drafts], [["Shorter"], []]);
});

test("an enlarged picture of a file that's only here to be read offers no comment, which no list would say waits", async () => {
  const page = await enlarged(),
    { docs } = page;
  assert.ok(docs.commentedAt(docs.zoomed));
  docs.doc().visits = true;
  try {
    assert.equal(docs.commentedAt(docs.zoomed), null);
    page.draw();
    assert.deepEqual([page.at("zoomed-comment"), page.at("zoomed-marker")], [null, null]);
    docs.putSpot({ x: 1, y: 1 });
    assert.equal(docs.comments.box, null);
  } finally {
    delete docs.doc().visits;
  }
});

test("a comment whose box is open again as its send ends keeps its place, and an edit you added since", async () => {
  const page = await enlarged(),
    { docs } = page,
    { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js"),
    doc = docs.doc(),
    how = { at: 5, to: "t14" };
  await page.say("First words");
  page.keys("escape");
  // After a reload the send knows only this much of it.
  const [{ id, text }] = unsentOn(doc);
  await page.whole();
  commentsWent(doc, [{ id, text }], how);
  assert.deepEqual(
    kept().list.map((c) => [c.text, c.sent, c.on?.kind]),
    [["First words", 5, "image"]],
  );
  assert.ok(page.draw());
  page.type("Second words");
  await page.click("comment-add");
  await page.whole();
  page.type("Second words, longer");
  docs.comments.keep();
  commentsWent(doc, [{ id, text }], { ...how, at: 6 });
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Second words"],
    "not the words that went",
  );
});

test("an edit whose box is opened again as it's sent isn't sent twice, and Cancel doesn't bring the old words back", async () => {
  for (const cancels of [false, true]) {
    const page = await enlarged(),
      { docs } = page,
      { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js"),
      doc = docs.doc();
    await page.say("First words");
    await page.click("comment-add");
    await page.whole();
    page.type("First words, longer");
    page.keys("escape");
    const going = unsentOn(doc).map(({ id, text }) => ({ id, text }));
    await page.whole();
    commentsWent(doc, going, { at: 5, to: "t14" });
    if (cancels) docs.comments.cancel(doc);
    else page.keys("escape");
    assert.deepEqual([kept().list.map((c) => [c.text, c.sent]), unsentOn(doc)], [[["First words, longer", 5]], []]);
  }
});

test("each picture keeps its saved words through stepping and leaving an empty edit", async () => {
  const page = await enlarged(),
    { docs } = page;
  await page.say("On one");
  await page.click("zoomed-next");
  assert.deepEqual(
    [docs.comments.input.value(), page.icon()],
    ["", "message-area.svg"],
    "and the next one's box is ready",
  );
  await page.say("On two");
  await page.click("zoomed-prev");
  await page.whole();
  assert.equal(docs.comments.input.value(), "On one");
  await page.click("zoomed-next");
  await page.whole();
  assert.equal(docs.comments.input.value(), "On two");
  page.type("");
  page.keys("escape");
  assert.deepEqual(
    kept().list.map((d) => d.text),
    ["On one", "On two"],
  );
});

test("a press beside the picture closes the box before the picture, and closing the picture keeps the words", async () => {
  const page = await enlarged(),
    { docs, cx } = page,
    beside = { click_count: 1, local_position: { x: 2, y: 2 } };
  const press = () => {
    page.at("zoomed").handlers["on_mouse_down left"](beside, cx);
    page.at("zoomed").handlers.on_mouse_up(beside, cx);
  };
  await page.say("Mine");
  press();
  assert.deepEqual([page.at("comment-box"), Boolean(docs.zoomed)], [null, true]);
  await page.whole();
  page.type("Mine too");
  await page.click("zoomed-x");
  assert.deepEqual([docs.zoomed, docs.comments.box, kept().list.map((d) => d.text)], [null, null, ["Mine too"]]);
});

test("the page still draws when the doc goes away under a comment on its enlarged picture, whose words are kept", async () => {
  const page = await enlarged(),
    { docs, cx } = page,
    all = docs.docs;
  await page.say("Mine");
  docs.docs = [];
  assert.doesNotThrow(() => docs.render(cx));
  assert.equal(page.at("comment-box"), null);
  docs.docs = all;
  docs.comments.keep();
  assert.deepEqual(
    kept().drafts.map((d) => d.text),
    ["Mine"],
  );
});

test("a save while a comment is written on an enlarged picture keeps the box, and one that drops the picture its words", async () => {
  const page = await enlarged(),
    { docs } = page;
  await page.say("Still here");
  await page.save(PICTURES.replace("## One", "New.\n\n## One"));
  assert.ok(page.at("comment-box"));
  page.type("Still here now");
  await page.click("comment-add");
  assert.deepEqual([kept().list.map((c) => c.text), page.icon()], [["Still here now"], "message-area-fill.svg"]);
  await page.whole();
  await page.save("# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\nWords.\n");
  assert.ok(docs.render(page.cx));
  page.keys("escape", "escape");
  assert.deepEqual([docs.zoomed, docs.comments.waiting(docs.doc()).map((c) => c.text)], [null, ["Still here now"]]);
});

// ---- pins, each on one spot of a picture

// Keep a made-up picture off the real disk: a simulated clock can run out before even a missing file answers.
function closeUpsFor(docs, now, found = {}) {
  const asked = [],
    list = host.state.exec;
  host.state.exec = async (program, args, ...more) => {
    if (!String(args[0]).endsWith("close-up.mjs")) return list(program, args, ...more);
    asked.push(JSON.parse(args[1]));
    return {
      code: 0,
      stdout: JSON.stringify(Object.fromEntries(asked.at(-1).pins.map(({ id }) => [id, found]))),
      stderr: "",
    };
  };
  docs.answers.copyOf = async () => ({ path: `docs-images/${now}` });
  return asked;
}

// The same page, with what a click at a pixel of the first picture does, and what close-up.mjs was asked and says.
async function pinning(found = {}, now = "one.png") {
  const page = await enlarged();
  await page.click("zoomed-comment"); // On, and it stays on.
  const { docs, cx } = page,
    asked = closeUpsFor(docs, now, found);
  const over = (px, py) => {
    const { x, y, scale } = docs.zoomed.shown();
    return { x: x + (px + 0.5) * scale, y: y + (py + 0.5) * scale };
  };
  const press = async (px, py, click_count = 1) => {
    const e = { click_count, local_position: over(px, py) };
    page.at("zoomed").handlers["on_mouse_down left"](e, cx);
    page.at("zoomed").handlers["on_mouse_up left"](e, cx);
    await settle();
  };
  // A drag from one pixel to another, with `midway` done before it's let go, on the picture or on one of its area's own parts.
  const drag = async (from, to, { midway, on = "zoomed" } = {}) => {
    const at = (spot) => ({ click_count: 1, local_position: over(...spot) }),
      stage = (name, e) => page.at("zoomed").handlers[name](e, cx);
    // Herdr measures a press from the corner of what's pressed, and the moves after it from the page's.
    const el = page.at(on),
      press = at(from),
      { x, y } = press.local_position;
    el.handlers["on_mouse_down left"](
      { ...press, local_position: { x: x - (style(el, "left") ?? 0), y: y - (style(el, "top") ?? 0) } },
      cx,
    );
    stage("on_window_mouse_move", { ...at(to), pressed_button: "left" });
    const last = at(to);
    midway?.(last);
    stage("on_mouse_up left", last);
    await settle();
  };
  const area = () => docs.comments.pinsOn(docs.doc(), page.part("First")).at(-1)?.on.spot;
  const pins = (start = "pin-") =>
    findAll(page.draw(), (n) => n.elementId?.startsWith(start) && !n.elementId.endsWith("-in")).map((n) => n.elementId);
  const send = async () => {
    await page.click("zoomed-send");
    for (let i = 0; i < 6; i++) await settle();
    return page.sent.at(-1)[2];
  };
  // One that went opens its conversation, whose pencil opens its box.
  const rewrite = async () => {
    await page.click(pins()[0]);
    await page.click(pins("card-edit-")[0]);
  };
  return { ...page, asked, press, drag, area, pins, send, rewrite };
}

test("a click on an enlarged picture pins a comment to that pixel, and what's sent says the spot, the mark and the close-up", async () => {
  const page = await pinning({
      panel: "After",
      mark: { n: "", says: "Send moved.", inside: true },
      closeUp: "/fake/close-ups/a.png",
    }),
    was = page.sits();
  await page.press(1200, 300);
  assert.deepEqual(
    [page.pins().length, Boolean(page.at("comment-box")), page.sits()],
    [1, true, was],
    "and the picture stays put",
  );
  page.type("Too close to the edge");
  const words = await page.send();
  assert.match(
    words,
    /Comment 1: on one spot of the image in "One"\n   > Picture: .*one\.png\n   > Spot: 1200, 300 of 2000 × 1000 px, in the panel "After", inside the mark "Send moved\."\n   > Caption: First\n   > Close-up, the spot ringed in orange: \/fake\/close-ups\/a\.png\n   Too close to the edge$/,
  );
  const [{ files, x, y, of }] = page.asked[0].pins;
  assert.deepEqual(
    [files[0].split("/").slice(-2).join("/"), files[1].endsWith("/one.png"), x, y, of],
    ["docs-images/one.png", true, 1200, 300, [2000, 1000]],
  );
  assert.deepEqual([page.pins().length, page.at("comment-box")], [1, null], "the pin stays, sent");
});

test("each spot has its own comment, apart from the one on the whole image, and an empty pin goes with the next click", async () => {
  const page = await pinning(),
    { docs } = page;
  await page.press(100, 100);
  await page.press(400, 100);
  assert.equal(page.pins().length, 1);
  page.type("Here");
  await page.press(1500, 900);
  page.type("And here");
  await page.click("comment-add");
  await page.press(700, 700);
  await page.say("All of it");
  await page.click("comment-add");
  assert.deepEqual(
    [kept().list, kept().drafts].map((all) => all.map((c) => [c.text, c.on.spot?.x])),
    [
      [
        ["And here", 1500],
        ["All of it", undefined],
      ],
      [["Here", 400]],
    ],
    "the first was never added",
  );
  const first = page.pins().find((id) => id.includes(kept().drafts[0].id));
  await page.click(first);
  assert.equal(docs.comments.input.value(), "Here");
  await page.click(first);
  assert.equal(page.at("comment-box"), null, "and a second press closes it");
});

// A turn of the wheel over an element, which goes from there outwards until something keeps it.
function wheelOver(page, id) {
  let kept = false;
  const cx = {
      bind_keys() {},
      ...page.cx,
      stop_propagation() {
        kept = true;
      },
    },
    e = { delta: { x: 0, y: 300 }, modifiers: {}, local_position: { x: 300, y: 300 } };
  const around = (node) =>
    node?.elementId === id
      ? [node]
      : (kids(node)
          .map(around)
          .find((path) => path?.length)
          ?.concat(node) ?? []);
  for (const el of around(page.draw())) if (!kept) el.handlers?.on_scroll_wheel?.(e, cx);
}

test("the wheel zooms the picture with the pointer over a comment's box too", async () => {
  const page = await pinning(),
    scale = () => page.docs.zoomed.aim().scale;
  let was = scale();
  await page.press(100, 100);
  wheelOver(page, "comment-box");
  assert.ok(scale() > was, "one on a pin");
  page.keys("escape");
  was = scale();
  await page.whole();
  wheelOver(page, "comment-box");
  assert.ok(scale() > was, "one on the whole image");
});

test("a pin is removed from its own box, and Undo brings it back", async () => {
  const page = await pinning();
  await page.press(1000, 500);
  assert.equal(page.at("comment-remove"), null, "a new one has nothing to remove");
  page.type("Here");
  await page.click("comment-add");
  await page.click(page.pins()[0]);
  await page.click("comment-remove");
  assert.deepEqual([page.pins(), kept().list, page.at("comment-box")], [[], [], null]);
  await page.click(
    find(page.at("zoomed-said"), (n) => n.elementId?.startsWith("undo-"))?.elementId ??
      findAll(page.draw(), (n) => n.elementId?.startsWith("undo-"))[0].elementId,
  );
  assert.deepEqual([page.pins().length, kept().list[0].on.spot.x], [1, 1000]);
});

test("a pin whose words wait in the page's box opens with them, and stays open", async () => {
  const page = await pinning(),
    { docs } = page;
  await page.press(10, 20);
  page.type("Half a tho");
  await page.click("comment-add");
  docs.closeImage();
  docs.leaving = null;
  docs.comments.edit(docs.doc(), kept().list[0].id);
  page.type("Half a thought");
  docs.comments.keep();
  page.draw();
  await page.click(page.pins("small-pin-")[0]);
  docs.comments.tick(docs.doc());
  page.draw();
  assert.deepEqual(
    [docs.zoomed?.path, docs.comments.input.value(), Boolean(page.at("comment-box"))],
    ["docs-images/one.png", "Half a thought", true],
  );
});

test("a pin is sent with its spot when no close-up can be cut", async () => {
  const page = await pinning(),
    was = host.state.exec;
  host.state.exec = async (program, args, ...more) => {
    if (String(args[0]).endsWith("close-up.mjs")) throw new Error("no node");
    return was(program, args, ...more);
  };
  await page.press(10, 20);
  page.type("Here");
  assert.match(
    await page.send(),
    /Picture: .*one\.png\n   > Spot: 10, 20 of 2000 × 1000 px\n   > Caption: First\n   Here$/,
  );
});

test("a pin on a video is on the frame it was put on: it's sent with its second, and shows on no other", async () => {
  const page = await pinning(),
    { docs } = page;
  let now = 4.25;
  const { imageOf } = docs;
  docs.imageOf = (block) => ({ ...imageOf(block), clip: { file: "/fake/one.mp4", seconds: 9 } });
  page.draw();
  Object.assign(docs.clips, { frameOf: () => ({ second: now, copy: null }), shows: (second) => second === now });
  await page.press(10, 20);
  page.type("Too fast");
  assert.equal(page.pins().length, 1);
  await page.click("comment-add");
  now = 0;
  assert.equal(page.pins().length, 0);
  const words = await page.send();
  assert.match(words, /\n   > Video: .*\n   > Frame: at 4\.25 s\n   > Spot: 10, 20 of 2000 × 1000 px\n/);
  assert.equal(page.asked[0].pins[0].second, 4.25);
});

test("an area on a video keeps its frame when it's moved while another shows", async () => {
  const page = await pinning(),
    { docs } = page,
    { imageOf } = docs;
  docs.imageOf = (block) => ({ ...imageOf(block), clip: { file: "/fake/one.mp4", seconds: 9 } });
  page.draw();
  Object.assign(docs.clips, { frameOf: () => ({ second: 4.25, copy: "docs-ready/older.jpg" }), shows: () => true });
  await page.drag([1000, 200], [1700, 600]);
  page.type("Too wide");
  Object.assign(docs.clips, { frameOf: () => ({ second: 0, copy: null }), shows: () => false });
  const { marks, pins } = docs.pinsOver(
    (await import("../../test/fake-modules/herdr.mjs")).theme(),
    docs.zoomed,
    docs.commentedAt(docs.zoomed),
  );
  marks.reshape(pins[0].id, [900, 100, 1600, 500]);
  const { area, second, file } = page.area();
  assert.deepEqual([area, second, file], [[900, 100, 1600, 500], 4.25, "older.jpg"], "and the version it was put on");
  // Moved on its own frame of a newer version, it's on that one.
  Object.assign(docs.clips, { frameOf: () => ({ second: 4.25, copy: "docs-ready/newer.jpg" }), shows: () => true });
  marks.reshape(pins[0].id, [800, 100, 1500, 500]);
  assert.deepEqual([page.area().second, page.area().file], [4.25, "newer.jpg"]);
});

test("beside a video a picture's pins are on no frame, so they're there whichever shows", async () => {
  const { docs } = await enlarged(),
    clip = { file: "/fake/two.mp4" },
    view = {
      pair: {
        shown: [
          { index: 1, clip: null },
          { index: 2, clip },
        ],
      },
    };
  assert.equal(docs.secondOf(view, { index: 1, spot: {} }), null);
  assert.equal(docs.secondOf(view, { index: 2, spot: {} }), 0);
  assert.equal(docs.secondOf(view, { index: 2, spot: { second: 3 } }), 3);
  const [pair, alone] = [
    { pair: view.pair, clip: null, path: null },
    { clip, path: "b.jpg", pair: null },
  ].map((one) => docs.playedIn(one).file);
  assert.notEqual(pair, alone);
});

test("a video known before its first frame is there waits for it, and still plays then", async () => {
  const { docs, cx } = await enlarged(),
    asked = [],
    view = { clip: { file: "/fake/one.mp4", seconds: 6 }, path: null, pair: null, plays: true };
  docs.clips.ready = (file, _tracks, _cx, { plays }) => asked.push([file, plays]);
  docs.readyClip(view, cx);
  assert.deepEqual([asked, view.plays], [[], true]);
  docs.readyClip(Object.assign(view, { path: "docs-images/one.jpg" }), cx);
  assert.deepEqual([asked, view.plays], [[["/fake/one.mp4", true]], false]);
});

test("a pair of a picture and a video is the same one in either theme, and as the whole picture comes", async () => {
  const { docs } = await enlarged(),
    video = { path: "docs-images/b.jpg", clip: { file: "/fake/b.mp4" } },
    named = (path) => docs.playedIn({ pair: { shown: [{ path, file: "/fake/a.png" }, video] } }).file;
  assert.equal(named("docs-images/a.png"), named("docs-images/a-light.png"));
  assert.equal(named("docs-ready/a-960.png"), named("docs-images/a.png"));
});

// ---- areas

test("a drag while commenting draws a box, and what's sent says its corners in the picture's own pixels, its marks and its crop", async () => {
  const page = await pinning({
      panels: ["After"],
      marks: [
        { n: "2", says: "Send moved." },
        { n: "3", says: "" },
      ],
      closeUp: "/fake/a.png",
      crop: [900, 100, 1800, 700],
      size: [900, 600],
    }),
    was = page.sits();
  await page.drag([1700, 600], [1000, 200]);
  assert.deepEqual(
    [page.area().area, page.area().shape, page.area().of, page.sits(), Boolean(page.at("comment-box"))],
    [[1000, 200, 1701, 601], "box", [2000, 1000], was, true],
    "from any corner, and the picture stays put",
  );
  page.type("Too wide");
  assert.match(
    await page.send(),
    /Comment 1: on one area of the image in "One"\n   > Picture: .*one\.png\n   > Area: \[1000, 200, 1701, 601\], as \[x1, y1, x2, y2\] in pixels from the top left of the full picture, 2000 × 1000 px\. You may see it shrunk, so scale these to match\n   > In the panel "After", around mark 2, "Send moved\."; mark 3\n   > Caption: First\n   > Close-up, the area outlined in orange, showing \[900, 100, 1800, 700\] of the picture: \/fake\/a\.png\n   Too wide$/,
  );
  assert.deepEqual(page.asked[0].pins[0].area, [1000, 200, 1701, 601]);
});

test("commenting stays on, for the next picture too, until its button", async () => {
  const page = await pinning();
  await page.drag([500, 200], [900, 300]);
  page.type("Wide");
  await page.click("comment-add");
  assert.equal(page.tool(), "zoomed-comment");
  await page.click("zoomed-next");
  assert.equal(page.tool(), "zoomed-comment");
  await page.click("zoomed-comment");
  assert.equal(page.tool(), null);
  assert.ok(page.at("zoomed-real"));
});

test("a comment made with the circle there was before still shows and still goes, by its corners", async () => {
  const page = await pinning(),
    doc = page.docs.doc();
  await page.drag([500, 200], [900, 600]);
  page.type("Round");
  await page.click("comment-add");
  const now = kept(),
    [one] = now.list;
  host.state.shared["tc.docs.comments"][doc.key] = {
    ...now,
    list: [{ ...one, on: { ...one.on, spot: { ...one.on.spot, shape: "circle" } } }],
  };
  page.docs.comments.tick(doc);
  const [ring] = kids(page.at(page.pins("area-")[0]));
  assert.equal(style(ring, "rounded"), style(ring, "w") / 2);
  assert.match(
    await page.send(),
    /on one area of the image in "One"[^]*Area: the circle in \[500, 200, 901, 601\][^]*Round$/,
  );
});

// ---- the marker

// The same with the marker picked, and `draw` as a stroke through some pixels.
async function marking(found) {
  const page = await pinning(found),
    { cx, docs } = page,
    bound = [];
  let penned = 0;
  Object.assign(cx, {
    bind_keys: (all) => bound.push(...all),
    new: (Kind, given) => {
      const made = new Kind();
      made.init(given, cx);
      return made;
    },
    notify: (on) => void (on && on === docs.pen && penned++),
  });
  await page.click("zoomed-draw");
  const at = (spot) => {
      const { x, y, scale } = docs.zoomed.shown();
      return {
        click_count: 1,
        pressed_button: "left",
        local_position: { x: x + spot[0] * scale, y: y + spot[1] * scale },
      };
    },
    stage = (name, spot) => page.at("zoomed").handlers[name](at(spot), cx);
  const stroke = async (...spots) => {
    stage("on_mouse_down left", spots[0]);
    for (const spot of spots.slice(1)) stage("on_window_mouse_move", spot);
    stage("on_mouse_up left", spots.at(-1));
    await settle();
  };
  const undo = () => docs.key({ key: "z", keystroke: "ctrl-z" }, cx);
  return { ...page, bound, stroke, stage, undo, penned: () => penned };
}
// Around a middle, by `r`.
const loop = (x, y, r) =>
  Array.from({ length: 25 }, (_, i) => [
    x + r * Math.cos((i / 24) * 2 * Math.PI),
    y + r * Math.sin((i / 24) * 2 * Math.PI),
  ]);

test("a loop drawn with the marker is a comment with its ink, and what's sent says it's a freehand mark and gives a close-up with it", async () => {
  const page = await marking({ closeUp: "/fake/a.png", crop: [300, 200, 900, 800], size: [600, 600] });
  await page.stroke(...loop(600, 500, 200));
  const { shape, ink, area } = page.area();
  assert.deepEqual([shape, ink.length, Boolean(page.at("comment-box"))], ["ink", 1, true]);
  for (const [i, n] of [400, 300, 800, 700].entries()) assert.ok(Math.abs(area[i] - n) < 25, `${area}`);
  page.type("Too close");
  assert.match(
    await page.send(),
    /on what I marked by hand on the image in "One"[^]*Area: the freehand mark I drew with a red marker, in \[[^]*Close-up, with my red mark on it, showing \[300, 200, 900, 800\] of the picture: \/fake\/a\.png\n   Too close$/,
  );
  assert.deepEqual(page.asked[0].pins[0].ink, ink);
});

test("while the marker draws only the ink is drawn again, never the page", async () => {
  const page = await marking(),
    { cx, docs } = page;
  let whole = 0;
  const only = cx.notify;
  cx.notify = (on) => (on ? only(on) : whole++);
  page.stage("on_mouse_down left", [300, 300]);
  whole = 0;
  const was = page.penned();
  for (let i = 1; i <= 40; i++) page.stage("on_window_mouse_move", [300 + i * 9, 300 + i * 2]);
  assert.deepEqual([whole, page.penned() - was, docs.zoomed.wet.stroke.points.length > 20], [0, 40, true]);
});

test("what you drew is there again after Escape and after the picture is left, though nothing was said of it, and it isn't sent like that", async () => {
  const page = await marking(),
    { docs, cx } = page,
    { openOn, unsentOn } = await loadMod("../shared/doc-comments.js");
  await page.stroke(...loop(600, 500, 200));
  await page.stroke([600, 500], [700, 600]);
  const { ink } = page.area();
  page.keys("escape");
  assert.equal(page.at("comment-box"), null);
  assert.deepEqual([page.area()?.ink, page.pins().length], [ink, 1]);
  docs.closeImage(cx);
  docs.leaving = null;
  docs.comments.leave();
  docs.draw?.(cx);
  page.draw();
  assert.deepEqual([docs.comments.box, page.area()?.ink], [null, ink], "and no box opens by itself for it");
  const doc = docs.doc();
  assert.deepEqual([unsentOn(doc), openOn(doc), docs.comments.take(doc)], [[], [], []]);
  assert.equal((await loadMod("tc-docs/answers.js")).holdsWords(doc), false, "nor does it keep the doc's tab");
  docs.comments.edit(doc, kept().drafts[0].id);
  page.type("Too close");
  docs.comments.add(doc);
  assert.deepEqual([kept().list.map(({ text, on }) => [text, on.spot.ink]), kept().drafts], [[["Too close", ink]], []]);
});

test("what you drew or moved on a comment that has gone is kept as you leave it, though its words end as they began", async () => {
  const { commentsWent, unsentOn } = await loadMod("../shared/doc-comments.js");
  for (const change of ["stroke", "move"])
    for (const on of ["leave", "another"]) {
      const page = await marking(),
        { docs } = page,
        doc = docs.doc();
      await page.stroke(...loop(600, 500, 200));
      page.type("Too close");
      docs.comments.add(doc);
      commentsWent(
        doc,
        unsentOn(doc).map(({ id, text }) => ({ id, text })),
        { at: 5, to: "t14" },
      );
      const [id] = ids(),
        { area } = kept().list[0].on.spot;
      docs.openPin(id);
      page.type("Too close!");
      docs.comments.keep();
      if (change === "stroke") await page.stroke([600, 500], [700, 600]);
      else docs.comments.reshape(doc, id, { area: area.map((n) => n + 40) });
      const { spot } = docs.comments.box.on;
      assert.notDeepEqual([spot.area, spot.ink], [area, kept().list[0].on.spot.ink], change);
      page.type("Too close");
      if (on === "leave") docs.comments.leave();
      else docs.comments.open(doc, page.part("Second"));
      assert.deepEqual(
        kept().drafts.map((d) => [d.id, d.text, d.on.spot.area, d.on.spot.ink]),
        [[id, "Too close", spot.area, spot.ink]],
        `${change}, ${on}`,
      );
    }
});

test("a changed drawing on a comment that has gone goes again though its words end as they began, with Add and with the doc's Send", async () => {
  const { commentsWent, unsentOn, wayOf } = await loadMod("../shared/doc-comments.js"),
    goes = (doc) => {
      const sent = unsentOn(doc);
      commentsWent(doc, sent, { at: 5, to: "t14" });
      return sent.map(wayOf);
    };
  for (const how of ["add", "take"]) {
    const page = await marking(),
      { comments } = page.docs,
      doc = page.docs.doc();
    await page.stroke(...loop(600, 500, 200));
    page.type("Too close");
    comments.add(doc);
    const [first] = goes(doc);
    page.docs.openPin(ids()[0]);
    page.type("Too close!");
    await page.stroke([600, 500], [700, 600]);
    page.type("Too close");
    const { ink } = comments.box.on.spot;
    comments[how](doc);
    assert.deepEqual([kept().list[0].on.spot.ink, kept().list[0].sent, kept().drafts], [ink, undefined, []], how);
    const [second] = goes(doc);
    assert.notEqual(first, second);
    assert.deepEqual([kept().list[0].sent, unsentOn(doc)], [5, []]);
  }
});

test("a drawing changed while its comment is on its way goes again", async () => {
  const { commentsWent, fromWay, unsentOn, wayOf } = await loadMod("../shared/doc-comments.js"),
    page = await marking(),
    { comments } = page.docs,
    doc = page.docs.doc();
  await page.stroke(...loop(600, 500, 200));
  page.type("Too close");
  comments.add(doc);
  const went = unsentOn(doc).map(wayOf);
  comments.reshape(doc, ids()[0], { area: [0, 0, 9, 9] });
  commentsWent(doc, went.map(fromWay), { at: 5, to: "t14" }); // As a page that was reloaded has it.
  assert.deepEqual([kept().list[0].sent, kept().list[0].was, unsentOn(doc).length], [undefined, 5, 1]);
  commentsWent(doc, unsentOn(doc).map(wayOf).map(fromWay), { at: 6, to: "t14" });
  assert.equal(kept().list[0].sent, 6);
});

test("a comment opened while it's on its way and left as it was isn't one that's not saved yet", async () => {
  const { commentsWent, openOn, unsentOn } = await loadMod("../shared/doc-comments.js"),
    page = await open(),
    { comments } = page.docs,
    doc = page.docs.doc();
  comments.open(doc, page.part("First"));
  page.type("Mine");
  comments.shut(true);
  const went = unsentOn(doc);
  assert.equal(went.length, 1);
  comments.edit(doc, went[0].id);
  comments.open(doc, page.part("Second"));
  commentsWent(doc, went, { at: 5, to: "t14" });
  assert.deepEqual([kept().list[0].sent, openOn(doc), unsentOn(doc)], [5, [], []]);
});

test("of two pages on one edit, the one that didn't move its mark takes the new place, also with its words as they were", async () => {
  const one = await marking(),
    doc = one.docs.doc();
  await one.stroke(...loop(600, 500, 200));
  one.type("Too close");
  one.docs.comments.add(doc);
  const [id] = ids(),
    two = await one.page();
  one.docs.comments.edit(doc, id);
  one.type("Too close!");
  one.docs.comments.keep();
  two.docs.comments.edit(doc, id);
  two.docs.comments.reshape(doc, id, { area: [0, 0, 9, 9] });
  one.type("Too close");
  one.docs.comments.tick(doc);
  one.type("Not here");
  one.docs.comments.add(doc);
  assert.deepEqual([kept().list[0].text, kept().list[0].on.spot.area], ["Not here", [0, 0, 9, 9]]);
});

test("whatever a draft has on its picture that its comment hasn't, it stays as you leave it", async () => {
  // Every field a mark or a pin has, also one it gets later: each changed, taken away, and one more.
  const pinned = await pinning();
  await pinned.press(400, 300);
  pinned.type("Too close");
  await pinned.click("comment-add");
  const { docs } = pinned,
    doc = docs.doc(),
    pin = kept().list[0],
    ink = {
      shape: "ink",
      ink: [
        [
          [1, 2],
          [3, 4],
        ],
      ],
      area: [1, 2, 3, 4],
    },
    leaves = (from, to) => {
      const at = (spot) => ({ ...pin, on: { ...pin.on, spot } });
      host.state.shared["tc.docs.comments"][KEY] = {
        list: [at(from)],
        drafts: [{ ...at(to), text: pin.text }],
        gone: [],
      };
      docs.comments.edit(doc, pin.id);
      docs.comments.leave();
      return kept().drafts.map((d) => d.on.spot);
    };
  for (const spot of [pin.on.spot, { ...pin.on.spot, ...ink }]) {
    assert.deepEqual(leaves(spot, spot), [], "the same, so nothing is left open");
    assert.ok(Object.keys(spot).length > 2);
    for (const key of Object.keys(spot)) {
      const { [key]: _, ...less } = spot,
        other = { ...spot, [key]: Array.isArray(spot[key]) ? [...spot[key], 7] : `${spot[key]}7` };
      for (const to of [less, other]) assert.deepEqual(leaves(spot, to), [to], key);
    }
    assert.deepEqual(leaves(spot, { ...spot, more: 1 }), [{ ...spot, more: 1 }]);
    assert.deepEqual(leaves(undefined, spot), [spot], "one that went from the whole picture to a spot");
  }
});

test("an arrow and its head are one comment, and undo takes back the head, then the arrow and the comment with it", async () => {
  const page = await marking(),
    count = () => page.area()?.ink.length ?? 0;
  await page.stroke([300, 300], [500, 340], [900, 400]);
  await page.stroke([860, 340], [900, 400], [840, 440]);
  assert.deepEqual([page.pins().length, count()], [1, 2]);
  assert.deepEqual(
    page.bound.map((b) => b.keystroke),
    ["ctrl-z", "cmd-z"],
    "the text box has the keyboard and would take the key",
  );
  page.undo();
  assert.deepEqual([page.pins().length, count(), Boolean(page.at("comment-box"))], [1, 1, true]);
  page.undo();
  assert.deepEqual([page.pins().length, Boolean(page.at("comment-box")), Boolean(page.docs.zoomed)], [0, false, true]);
});

test("once there are words, a stroke beside the mark still joins it, one far off starts another comment, and undo is for the words", async () => {
  const page = await marking(),
    counts = () => page.docs.comments.pinsOn(page.docs.doc(), page.part("First")).map((c) => c.on.spot.ink.length);
  await page.stroke(...loop(300, 300, 100));
  page.type("Both of these");
  page.undo();
  assert.deepEqual(counts(), [1]);
  await page.stroke([410, 300], [500, 300], [600, 300]);
  assert.deepEqual([counts(), page.docs.comments.input.value()], [[2], "Both of these"]);
  page.undo();
  assert.deepEqual(counts(), [1], "the stroke came last");
  await page.stroke(...loop(1500, 700, 100));
  assert.deepEqual(counts(), [1, 1]);
});

test("where marks cross no edge cuts a line: every mark's edge is under all of the ink, with the wet ink between", async () => {
  const page = await marking();
  await page.stroke(...loop(600, 500, 200));
  page.type("One");
  await page.stroke([1200, 500], [1400, 500], [1600, 600]);
  assert.equal(page.pins().length, 2);
  page.stage("on_mouse_down left", [300, 800]);
  const { pen } = page.docs,
    named = findAll(page.draw(), (el) => el === pen || /^ink-/.test(el.elementId ?? ""));
  assert.deepEqual(
    named.map((el) => (el === pen ? "pen" : el.elementId)),
    ["ink-edge", "pen", "ink-red"],
  );
});

test("a stroke that runs off the picture settles onto it, so its area is all of its ink, also once it's moved", async () => {
  const page = await marking(),
    holds = ({ area: [x1, y1, x2, y2], ink }) =>
      ink.flat().every((n, i) => (i % 3 === 0 ? n >= x1 && n <= x2 : i % 3 === 1 ? n >= y1 && n <= y2 : true));
  await page.stroke([-300, 500], [0, 500], [300, 500]);
  assert.ok(holds(page.area()) && page.area().ink[0][0] > 0, `${page.area().ink[0]}`);
  page.type("Move");
  await page.click("zoomed-draw");
  await page.click(page.pins()[0]);
  await page.drag([150, 500], [650, 500], { on: page.pins("hold-")[0] });
  assert.ok(holds(page.area()) && page.area().area[0] > 400, `${page.area().area}`);
});

test("undo with a stroke under the pointer lets go of that one alone", async () => {
  const page = await marking();
  await page.stroke([300, 300], [500, 340], [900, 400]);
  page.stage("on_mouse_down left", [860, 340]);
  page.stage("on_window_mouse_move", [900, 400]);
  page.undo();
  page.stage("on_mouse_up left", [900, 400]);
  await settle();
  assert.deepEqual([page.docs.zoomed.wet, page.area().ink.length], [null, 1]);
});

test("a stroke goes on another comment while the open one is on its way to the session", async () => {
  const page = await marking();
  await page.stroke(...loop(600, 500, 100));
  page.type("One");
  const { comments } = page.docs,
    { id } = comments.box;
  comments.since = (_doc, c) => (c.id === id ? Date.now() : null);
  await page.stroke(...loop(620, 520, 100));
  assert.deepEqual([page.pins().length, comments.box.id !== id], [2, true]);
});

test("ink left wet by a picture that's gone, or by the next one coming up, isn't drawn there and breaks nothing", async () => {
  const page = await marking(),
    { docs } = page,
    pen = () => findAll(page.draw(), (el) => el === docs.pen).length;
  page.stage("on_mouse_down left", [300, 300]);
  page.stage("on_window_mouse_move", [500, 400]);
  assert.equal(pen(), 1);
  const up = page.at("zoomed").handlers["on_mouse_up left"],
    { size } = docs.zoomed;
  docs.zoomed.size = null;
  up({ click_count: 1, local_position: { x: 400, y: 400 } }, page.cx);
  assert.deepEqual([docs.zoomed.wet, docs.zoomed.drag, page.pins()], [null, null, []]);
  docs.zoomed.size = size;
  page.stage("on_mouse_down left", [300, 300]);
  page.stage("on_window_mouse_move", [500, 400]);
  docs.stepImage(1, page.cx);
  assert.equal(pen(), 0);
});

test("the marker puts a pin where it's only clicked, and a stroke beside the picture nothing; Escape lets go of one", async () => {
  const page = await marking();
  await page.stroke([-80, 100], [-60, 400], [-50, 700]);
  assert.deepEqual(page.pins(), []);
  page.stage("on_mouse_down left", [300, 300]);
  page.stage("on_window_mouse_move", [500, 500]);
  page.keys("escape");
  assert.deepEqual([page.pins(), page.docs.zoomed.wet, page.tool()], [[], null, "zoomed-draw"]);
  page.stage("on_mouse_up left", [500, 500]);
  await page.press(700, 400);
  assert.deepEqual([page.pins().length, page.area().x, page.area().ink], [1, 700, undefined]);
});

test("a mark is moved whole by its open comment, and while you draw a drag goes right across it", async () => {
  const page = await marking(),
    hold = () => page.pins("hold-")[0];
  await page.stroke(...loop(600, 500, 200));
  assert.equal(hold(), undefined);
  page.type("Move");
  await page.click("zoomed-draw");
  await page.click(page.pins()[0]);
  const was = page.area();
  assert.deepEqual(page.pins("grip-"), [], "ink isn't stretched");
  await page.drag([600, 500], [700, 450], { on: hold() });
  const now = page.area();
  assert.deepEqual(
    now.area.map((n, i) => n - was.area[i]),
    [100, -50, 100, -50],
  );
  assert.ok(
    Math.abs(now.ink[0][0] - was.ink[0][0] - 100) < 0.01 && Math.abs(now.ink[0][1] - was.ink[0][1] + 50) < 0.01,
  );
  assert.equal(page.docs.comments.input.value(), "Move");
});

test("without commenting a drag moves the picture and a click zooms it, and neither puts anything there", async () => {
  const page = await pinning();
  await page.click("zoomed-comment");
  await page.press(1000, 500);
  for (let i = 0; i < 400; i++) await null;
  await settle();
  const [x, y] = page.sits();
  await page.drag([1000, 500], [1100, 500]);
  assert.deepEqual(
    [page.pins(), page.at("comment-box"), Math.round(page.sits()[0] - x) > 0, page.sits()[1]],
    [[], null, true, y],
  );
});

// Takes hold of the picture with `button` and moves it, with what's under the hand as it goes.
function hauling({ at, cx, docs, draw }) {
  const heard = (name, e = {}) => (at("zoomed-hand")?.handlers[name] ?? at("zoomed").handlers[name])(e, cx),
    where = (x, y) => ({ click_count: 1, local_position: { x, y } });
  const haul = (button, [dx, dy] = [90, 40]) => {
    const was = docs.zoomed.shown();
    heard(`on_mouse_down ${button}`, where(500, 400));
    at("zoomed").handlers.on_window_mouse_move({ ...where(500 + dx, 400 + dy), pressed_button: button }, cx);
    draw();
    const holding = style(at("zoomed-hand"), "cursor_grabbing") ?? false;
    heard(`on_mouse_up ${button}`, where(500 + dx, 400 + dy));
    const { x, y } = docs.zoomed.shown();
    return [Math.round(x - was.x), Math.round(y - was.y), holding];
  };
  const space = (is_held = false) => docs.key({ key: "space", keystroke: "space", is_held }, cx),
    up = () => docs.keyUp({ key: "space" }, cx),
    closer = () => docs.zoomed.jump({ scale: 2, x: -800, y: -500 });
  return { haul, space, up, closer };
}

test("the middle button, or Space with the left one, moves the picture while commenting, with the marker too, and puts nothing there", async () => {
  const page = await marking(),
    { haul, space, up, closer } = hauling(page);
  closer();
  assert.deepEqual(haul("middle"), [90, 40, true]);
  space();
  assert.deepEqual(haul("left"), [90, 40, true]);
  up();
  await page.click("zoomed-comment");
  assert.deepEqual(haul("middle"), [90, 40, true]);
  assert.deepEqual([page.pins(), page.docs.comments.input.value(), page.docs.zoomed.wet], [[], "", null]);
  await page.drag([700, 500], [800, 600]);
  assert.equal(page.pins().length, 1);
});

test("the picture moves halfway through a comment, whose words stay and keep the keyboard, and Space there types only where nothing was moved", async () => {
  const page = await pinning(),
    input = page.docs.comments.inputs.part,
    { haul, space, up, closer } = hauling(page);
  closer();
  await page.press(700, 500);
  page.type("Too close to");
  const kept = page.onPage();
  assert.deepEqual(haul("middle").slice(0, 2), [90, 40]);
  // Herdr types it once the page has heard the key.
  const types = () => {
    const end = input.value().length;
    input.set_selected_range({ start: end, end });
    space();
    page.type(`${input.value()} `);
  };
  types();
  assert.equal(page.at("zoomed-hand"), null, "a space as you type isn't a hand");
  up();
  assert.equal(input.value(), "Too close to ");
  types();
  space(true);
  page.docs.comments.keep(); // Held for a moment, the draft is saved with the space.
  assert.ok(page.at("zoomed-hand"));
  assert.deepEqual(haul("left").slice(0, 2), [90, 40]);
  up();
  page.docs.comments.ready(page.docs.doc());
  assert.deepEqual(
    [input.value(), page.onPage() - kept, page.pins().length, Boolean(page.at("comment-box"))],
    ["Too close to ", 0, 1, true],
  );
});

test("Space and a quick press on a pin or an area moves the picture, before the key has repeated", async () => {
  const page = await pinning(),
    { docs, cx } = page,
    input = docs.comments.inputs.part,
    { space, up } = hauling(page);
  docs.zoomed.jump({ scale: 2, x: -800, y: -500 });
  await page.drag([700, 500], [800, 600]);
  page.type("Too close");
  const [open] = page.pins(),
    spot = () => JSON.stringify(docs.comments.box.on.spot),
    was = spot();
  // What a press on `id` does, and the picture under it, which hears whatever that lets through.
  const presses = (id) => {
    let let_through = true;
    input.set_selected_range({ start: 9, end: 9 });
    space();
    page.type(`${input.value()} `);
    page
      .at(id)
      .handlers["on_mouse_down left"](
        { local_position: { x: 5, y: 5 } },
        { ...cx, stop_propagation: () => (let_through = false) },
      );
    assert.ok(let_through, id);
    const from = docs.zoomed.shown().x;
    page.at("zoomed").handlers["on_mouse_down left"]({ click_count: 1, local_position: { x: 500, y: 400 } }, cx);
    page.at("zoomed").handlers.on_window_mouse_move({ local_position: { x: 540, y: 400 }, pressed_button: "left" }, cx);
    page.at("zoomed").handlers["on_mouse_up left"]({ click_count: 1, local_position: { x: 540, y: 400 } }, cx);
    page.at(id).handlers.on_click?.({}, cx);
    up();
    assert.deepEqual([Math.round(docs.zoomed.shown().x - from), spot(), input.value()], [40, was, "Too close"], id);
    assert.ok(page.at("comment-box"), id);
  };
  const { id } = docs.comments.box;
  presses(`hold-${id}`);
  presses(`pin-${id}`);
  assert.deepEqual(page.pins(), [open]);
});

test("a selection Space typed over is back once the picture is moved, whatever it starts with", async () => {
  const page = await pinning(),
    input = page.docs.comments.inputs.part,
    { haul, space, up, closer } = hauling(page);
  closer();
  await page.press(700, 500);
  for (const [start, end] of [
    [3, 15],
    [4, 9],
    [0, 15],
    [15, 15],
  ]) {
    page.type("Too close to it");
    input.set_selected_range({ start, end });
    space();
    page.type(`${"Too close to it".slice(0, start)} ${"Too close to it".slice(end)}`);
    space(true);
    haul("left");
    up();
    assert.deepEqual([input.value(), input.selected_range()], ["Too close to it", { start, end }]);
  }
});

test("Space let go in another app isn't held any more, and Escape lets go of the picture before anything closes", async () => {
  const page = await marking(),
    { space, closer } = hauling(page),
    { zoomed } = page.docs;
  closer();
  space();
  assert.ok(page.at("zoomed-hand"));
  host.state.window.active = false;
  assert.equal(page.at("zoomed-hand"), null);
  host.state.window.active = true;
  assert.equal(page.at("zoomed-hand"), null);
  space();
  const at = host.state.focused;
  host.state.focused = { ...at, pane: "beside" };
  assert.equal(page.at("zoomed-hand"), null, "nor once you're in the terminal beside it");
  host.state.focused = at;
  space();
  page.docs.handle.is_focused = () => false;
  assert.equal(page.at("zoomed-hand"), null, "nor in a box that's no pane, like the sidebar's");
  delete page.docs.handle.is_focused;
  page.at("zoomed").handlers["on_mouse_down middle"]({ local_position: { x: 500, y: 400 } }, page.cx);
  page.keys("escape");
  assert.deepEqual([page.docs.zoomed, zoomed.drag, page.docs.marking.on], [zoomed, null, true]);
});

test("the wheel zooms halfway through a drag, whose start stays on its pixel", async () => {
  const page = await pinning(),
    { docs } = page,
    was = docs.zoomed.aim().scale;
  await page.drag([400, 300], [800, 600], {
    midway: ({ local_position }) =>
      page.at("zoomed").handlers.on_scroll_wheel({ delta: { x: 0, y: 200 }, modifiers: {}, local_position }, page.cx),
  });
  assert.ok(docs.zoomed.aim().scale > was);
  assert.deepEqual(page.area().area, [400, 300, 801, 601]);
});

test("Escape lets go of an area being drawn, a hand that barely moved puts a pin, and a drag beside the picture nothing", async () => {
  const page = await pinning(),
    { docs } = page;
  await page.drag([400, 300], [800, 600], { midway: () => page.keys("escape") });
  assert.deepEqual([page.pins(), Boolean(docs.zoomed), page.tool()], [[], true, "zoomed-comment"]);
  await page.drag([-60, 100], [-30, 700]);
  assert.deepEqual(page.pins(), []);
  await page.drag([400, 300], [412, 300]);
  assert.deepEqual([page.area().area, page.area().x], [undefined, 400]);
});

test("an area is moved and resized while its box is open, keeps what's typed, and holds still once it's sent", async () => {
  const page = await pinning(),
    { docs } = page,
    part = (start) => page.pins(start)[0];
  await page.drag([400, 300], [800, 600]);
  page.type("Half");
  await page.drag([500, 400], [600, 350], { on: part("hold-") });
  assert.deepEqual(page.area().area, [500, 250, 901, 551]);
  await page.drag([500, 400], [-5000, 400], { on: part("hold-") });
  assert.deepEqual(page.area().area, [0, 250, 401, 551], "whole at the edge");
  await page.drag([401, 551], [1001, 851], { on: part("grip-11") });
  assert.deepEqual(page.area().area, [0, 250, 1001, 851]);
  assert.equal(docs.comments.input.value(), "Half");
  await page.click("comment-add");
  assert.deepEqual(
    [kept().list[0].on.spot.area, part("hold-")],
    [[0, 250, 1001, 851], undefined],
    "closed, a drag on it draws",
  );
  await page.click(page.pins()[0]);
  await page.drag([500, 400], [600, 400], { on: part("hold-") });
  await page.click("comment-add");
  assert.deepEqual([kept().list[0].on.spot.area, kept().list[0].text], [[100, 250, 1101, 851], "Half"]);
  await page.send();
  await page.rewrite();
  assert.equal(part("hold-"), undefined);
  await page.click("comment-remove");
  assert.deepEqual(page.pins("area-"), []);
});

test("the second press of a double click while commenting leaves the keyboard with the box the first one opened", async () => {
  const page = await pinning();
  await page.press(1000, 500);
  let taken = 0;
  page.docs.zoomed.focus = () => taken++;
  await page.press(1000, 500, 2);
  assert.deepEqual([taken, page.pins().length, Boolean(page.at("comment-box"))], [0, 1, true]);
});

test("an area sent already stays where the session has it until its new words are kept", async () => {
  const page = await pinning(),
    hold = () => page.pins("hold-")[0];
  await page.drag([400, 300], [800, 600]);
  page.type("Here");
  await page.send();
  await page.rewrite();
  page.type("Here too");
  await page.drag([500, 400], [600, 400], { on: hold() });
  assert.deepEqual(page.area().area, [500, 300, 901, 601]);
  await page.click("comment-cancel");
  assert.deepEqual([kept().list[0].on.spot.area, Boolean(kept().list[0].sent)], [[400, 300, 801, 601], true]);
  await page.rewrite();
  page.type("Here too");
  await page.drag([500, 400], [600, 400], { on: hold() });
  await page.click("comment-add");
  assert.deepEqual([kept().list[0].on.spot.area, kept().list[0].sent], [[500, 300, 901, 601], undefined]);
});

test("an area moved in another page stays there when the words are changed here", async () => {
  const page = await pinning(),
    { comments } = page.docs,
    doc = page.docs.doc();
  await page.drag([400, 300], [800, 600]);
  page.type("Here");
  await page.click("comment-add");
  await page.click(page.pins()[0]);
  const now = kept(),
    [one] = now.list,
    area = [0, 0, 401, 301];
  host.state.shared["tc.docs.comments"][doc.key] = {
    ...now,
    list: [{ ...one, on: { ...one.on, spot: { ...one.on.spot, area } } }],
  };
  assert.equal(comments.tick(doc), true);
  page.type("Here too");
  await page.click("comment-add");
  assert.deepEqual([kept().list[0].on.spot.area, kept().list[0].text], [area, "Here too"]);
});

test("zoomed far in, a hand that barely moved still puts a pin", async () => {
  const page = await pinning(),
    { docs, cx } = page;
  docs.zoomed.jump({ x: -15000, y: -7500, scale: 16 });
  const at = (x) => ({ click_count: 1, pressed_button: "left", local_position: { x, y: 300 } }),
    stage = (name, x) => page.at("zoomed").handlers[name](at(x), cx);
  stage("on_mouse_down left", 300);
  stage("on_window_mouse_move", 306);
  stage("on_mouse_up left", 306);
  await settle();
  assert.deepEqual([page.area().area, page.area().x], [undefined, 956]);
});

test("a pin in an open area lies over what the area is moved by", async () => {
  const page = await pinning();
  await page.press(600, 400);
  page.type("In it");
  await page.click("comment-add");
  await page.drag([400, 300], [800, 600]);
  const ids = findAll(page.draw(), (n) => /^(hold|pin)-/.test(n.elementId ?? "")).map((n) => n.elementId);
  assert.deepEqual([ids.length > 2, ids[0]], [true, page.pins("hold-")[0]]);
});

test("Escape on a press that hasn't moved yet ends commenting, and puts no pin as it's let go", async () => {
  const page = await pinning(),
    e = { click_count: 1, local_position: { x: 300, y: 300 } };
  page.at("zoomed").handlers["on_mouse_down left"](e, page.cx);
  page.keys("escape");
  page.at("zoomed").handlers["on_mouse_up left"](e, page.cx);
  await settle();
  assert.deepEqual([page.pins(), page.tool(), Boolean(page.docs.zoomed)], [[], null, true]);
});

// Words selected in parts of the doc, each [its place on the page, its words], and the bar by them.
function selecting({ docs, cx, draw }) {
  docs.pane = { x: 0, y: 0 };
  docs.height = 900;
  draw();
  return (...parts) => {
    for (const [piece, words] of parts)
      docs.selects(docs.doc(), piece)(words && { text: words, position: { x: 200, y: 300 } }, cx);
    draw();
  };
}

const draftText = (page, id) => findAll(page.draw(), (node) => node.arg?.id === id)[0] ?? null;
test("a draft past 300 source lines stays in Code and still copies the entire draft", async () => {
  const paragraphs = Array.from(
    { length: 1500 },
    (_, i) => `Paragraph ${i} with **bold** words and \`code\` in "quotes".`,
  );
  const limit = paragraphs.slice(0, 150).join("\n\n") + "\nDone.",
    source = paragraphs.join("\n\n"),
    page = await open({
      body: `# Plan\n\n~~~md\n${limit}\n~~~\n\n~~~md\n${limit}\nOne more.\n~~~\n\n~~~markdown\n${source}\n~~~`,
    });
  assert.ok(page.at(`draft-more-${KEY}|1`));
  for (const n of [2, 3]) {
    assert.equal(Boolean(page.at(`draft-${KEY}|${n}-page`)), false);
    assert.ok(draftText(page, `${KEY}|${n}`));
  }
  await page.click(`copy-${KEY}|3`);
  assert.equal(page.copied[0], source);
});

test("draft switches and folds survive a save and a clear edit, independently on two pages", async () => {
  const draft = "```md\nOne.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.\n```",
    body = `# Plan\n\nIntro.\n\n${draft}\n\nBetween.\n\n${draft}`,
    page = await open({ body }),
    other = await page.page();
  await page.click(`draft-more-${KEY}|2`);
  await page.click(`draft-${KEY}|4-code`);
  assert.doesNotMatch(text(other.draw()), /Five\./);
  const moved = body.replace("Intro.", "Before.\n\nNote.");
  await page.save(moved);
  assert.ok(draftText(page, `${KEY}|3-draft-4`), "first twin remains expanded");
  assert.ok(draftText(page, `${KEY}|5`), "second twin stays Code");
  await page.save(moved.replace("Five.", "Six."));
  page.docs.showChanges(page.docs.doc(), false, page.cx);
  assert.equal(text(draftText(page, `${KEY}|3-draft-4`)), "Six.");
  assert.ok(draftText(page, `${KEY}|5`));
  await page.click(`copy-${KEY}|3`);
  assert.match(page.copied[0], /Six\./);
});

test("when a different draft moves past two twins their switches follow occurrence order", async () => {
  const twin = "```md\n## Terms\n```",
    other = "```md\n## Prices\n```",
    page = await open({ body: `# Plan\n\n${twin}\n\n${twin}\n\n${other}` });
  await page.click(`draft-${KEY}|1-code`);
  await page.save(`# Plan\n\n${other}\n\n${twin}\n\n${twin}`);
  page.docs.showChanges(page.docs.doc(), false, page.cx);
  assert.ok(draftText(page, `${KEY}|2`));
  assert.equal(draftText(page, `${KEY}|3`), null);
});

test("Find unfolds a draft as Code until the hit goes away or the reader picks Page", async () => {
  const page = await open({ body: "# Plan\n\n```md\nOne.\n\nTwo.\n\nThree.\n\nFour needle.\n\nFive.\n```" }),
    id = `${KEY}|1`,
    search = page.docs.search;
  const findWords = async (words) => {
    search.open = Boolean(words);
    search.input.set_value(words);
    search.input.listeners.change({}, page.cx);
    await settle();
  };
  assert.ok(page.at(`draft-more-${id}`));
  await findWords("needle");
  const hit = draftText(page, id);
  assert.ok(hit?.calls.some(([name]) => name === "highlight_range"));
  assert.match(text(hit), /Four needle/);
  await findWords("");
  assert.ok(page.at(`draft-more-${id}`));
  await findWords("needle");
  await page.click(`draft-${id}-page`);
  assert.ok(page.at(`draft-more-${id}`));
  await findWords("");
  await findWords("needle");
  await page.click(`draft-${id}-code`);
  await findWords("");
  assert.ok(draftText(page, id));
});

test("an indented closing fence inside a draft leaves the verdict and comment in Copy", async () => {
  for (const mark of ["```", "~~~"]) {
    const source = `- Step\n\n    ${mark}sh\n    ls\n    ${mark}\n\nVerdict: needs you: pick\n\n<!-- note -->\nLast`,
      page = await open({ body: `# Plan\n\n${mark}md\n${source}\n   ${mark}\n\nAfter.\n` });
    assert.equal(page.docs.doc().verdict, null);
    await page.click(`copy-${KEY}|1`);
    assert.equal(page.copied[0], source);
    assert.equal(page.docs.doc().blocks.at(-1).text, "After.");
    const listed = await open({
      body: `# Plan\n\n1.  Send this:\n\n    ${mark}md\n    - item\n\n        ${mark}sh\n        ls\n        ${mark}\n    Then:\n    <!-- keep me -->\n    Last\n    ${mark}\n\nAfter <!-- hidden --> x\n`,
    });
    await listed.click(`copy-${KEY}|2`);
    assert.equal(listed.copied[0], `- item\n\n    ${mark}sh\n    ls\n    ${mark}\nThen:\n<!-- keep me -->\nLast`);
    assert.equal(listed.docs.doc().blocks.at(-1).text, "After  x");
  }
});

test("a folded draft hides a comment whose end lies past the cut", async () => {
  const source = "Before.\n\n<!-- private\nline\nstill\nend -->\n\nAfter.",
    page = await open({ body: `# Plan\n\n\`\`\`md\n${source}\n\`\`\`` });
  assert.doesNotMatch(text(page.draw()), /private|still|After\./);
  await page.click(`draft-more-${KEY}|1`);
  assert.match(text(page.draw()), /After\./);
  await page.click(`copy-${KEY}|1`);
  assert.equal(page.copied[0], source);
});

test("a skill draft draws its front matter as fields and keeps its own title", async () => {
  const page = await open({ body: "# Plan\n\n```md\n---\nname: ship\ndescription: Ships it\n---\n# Ship\n```" });
  const words = text(page.draw());
  assert.doesNotMatch(words, /name: ship|description: Ships it/);
  assert.match(words, /name.*ship.*description.*Ships it.*Ship/s);
});

test("folding just before nested code leaves no empty code box", async () => {
  const source = "## Heading\n\nHello\n\n```js\nlet x;\n```",
    page = await open({ body: `# Drafts\n\n\`\`\`\`md\n${source}\n\`\`\`\`` }),
    id = `${KEY}|1`;
  assert.equal(page.at(`name-${id}-draft-2`), null);
  await page.click(`draft-more-${id}`);
  assert.equal(text(page.at(`name-${id}-draft-2`)), "js");
});

test("empty drafts can switch and a different language stays code", async () => {
  const page = await open({ body: "# Plans\n\n```md\n```\n\n```js\n## Shop\n```\n\n```markdown" });
  assert.equal(page.at(`draft-${KEY}|2-code`), null);
  for (const n of [1, 3]) {
    await page.click(`draft-${KEY}|${n}-code`);
    await page.click(`copy-${KEY}|${n}`);
  }
  assert.deepEqual(page.copied, ["", ""]);
});

test("Copy keeps the unfinished last line of a draft, even the start of another fence", async () => {
  const source = "First\n\n```js  ",
    page = await open({ body: `# A draft\n\n\`\`\`md\n${source}` });
  await page.click(`copy-${KEY}|1`);
  assert.equal(page.copied[0], source);
});

test("each draft switches on its own, and Copy always takes its untouched source", async () => {
  const source = "# Notes\n\n**Ready**  \n\n- [ ] Finish",
    block = `~~~markdown\n${source}\n~~~`,
    page = await open({ body: `# Plans\n\n${block}\n\n${block}\n\n\`\`\`\n${source}\n\`\`\`` });
  const first = `${KEY}|1`,
    second = `${KEY}|2`;
  assert.ok(draftText(page, `${first}-draft-1`));
  assert.equal(page.at(`draft-${KEY}|3-page`), null, "a pasteable prompt is still code");
  await page.click(`copy-${first}`);
  await page.click(`draft-${first}-code`);
  assert.ok(draftText(page, first));
  assert.ok(draftText(page, `${second}-draft-1`));
  await page.click(`copy-${first}`);
  await page.click(`draft-${first}-page`);
  assert.ok(draftText(page, `${first}-draft-1`));
  assert.deepEqual(page.copied, [source, source]);
});

test("words selected across a draft copy together and their comment names the block and source lines", async () => {
  const page = await open({ body: "# Plan\n\n## Notes\n\n```md\nFirst line\n\nSecond line\n```\n" });
  selecting(page);
  for (const [i, words] of ["First line", "Second line"].entries())
    draftText(page, `${KEY}|2-draft-${i}`).handlers.on_selection_change(
      { text: words, position: { x: 200, y: 300 } },
      page.cx,
    );
  assert.equal(page.docs.copied(), "First line\nSecond line");
  await page.click("comment-quote");
  page.type('"First line Second line": swap these');
  await page.click("comment-add");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /Markdown draft, block 2, lines 6–8/);
});

test("a long draft folds, copies in full, and can show both the last line and its source", async () => {
  const source = "One\n\nTwo\n\nThree\n\nFour\n\nFive",
    page = await open({ body: `# Drafts\n\n\`\`\`md\n${source}\n\`\`\`` }),
    id = `${KEY}|1`;
  assert.equal(draftText(page, `${id}-draft-4`), null);
  await page.click(`copy-${id}`);
  assert.deepEqual(page.copied, [source]);
  await page.click(`draft-more-${id}`);
  assert.equal(text(draftText(page, `${id}-draft-4`)), "Five");
  await page.click(`draft-${id}-code`);
  assert.match(text(draftText(page, id)), /Five/);
  await page.click(`draft-${id}-page`);
  await page.click(`draft-more-${id}`);
  assert.equal(draftText(page, `${id}-draft-4`), null);
});

test("Comment by selected words opens their part's box with the words in it, and what's typed goes with them", async () => {
  const page = await open(),
    select = selecting(page),
    i = page.part("Second"),
    { docs } = page;
  select([i + 1, "Second"]);
  await page.click("comment-quote");
  assert.ok(find(page.at(page.docs.boxOf(page.docs.doc(), i + 1)), "comment-box"), "under its part");
  assert.equal(docs.comments.input.value(), '"Second": ');
  assert.equal(find(page.draw(), "quote")?.handlers.on_hover, undefined, "the bar is on its way out");
  page.type('"Second": say third');
  await page.click("comment-add");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /on the paragraph in "One"\n   > Second part\.\n   "Second": say third$/);
});

test("the bar over selected words is there only where all of it fits over the page's end", async () => {
  const page = await open();
  selecting(page);
  const { docs, cx } = page,
    at = (y) => {
      docs.selects(docs.doc(), page.part("Second") + 1)({ text: "Second", position: { x: 200, y } }, cx);
      return Boolean(find(page.draw(), "quote")?.handlers.on_hover); // One on its way out takes no pointer.
    };
  assert.equal(at(docs.height - 14 - 38), true);
  assert.equal(at(docs.height - 14 - 37), false);
});

test("words quoted while a comment on that part is being written join it, and on another part start a new one", async () => {
  const page = await open(),
    select = selecting(page),
    i = page.part("Second"),
    { docs } = page;
  page.hover(i);
  await page.click(`comment-${i}`);
  page.type("Two things.");
  select([i + 1, "part"]);
  await page.click("comment-quote");
  assert.equal(docs.comments.input.value(), 'Two things.\n"part": ');
  select([page.part("First") + 1, "First"]);
  await page.click("comment-quote");
  assert.equal(docs.comments.input.value(), '"First": ');
  assert.deepEqual(
    kept().drafts.map((c) => c.text.trim()),
    ['Two things.\n"part":'],
  );
});

test("the bar's buttons stay where they are whatever is on, at any width, with the same ones there, and nothing in it goes over the pane", async () => {
  const page = await enlarged(),
    { docs } = page,
    all = (el = page.at("zoomed-bar")) => kids(el).flatMap((one) => (one.elementId ? [one.elementId] : all(one))),
    left = () => style(page.at("zoomed-tools"), "left");
  for (const width of [1400, 700, 560, 480, 420, 360]) {
    docs.width = width;
    const off = [left(), ...all()];
    assert.ok(off.includes("zoomed-comment") && off.includes("zoomed-draw") && off[0] >= 16, `${width} wide`);
    for (const id of ["zoomed-comment", "zoomed-draw"]) {
      await page.click(id);
      assert.deepEqual([left(), ...all()], off, `${width} wide with ${id}`);
      await page.click(id);
    }
  }
});

test("the bar has looking on its left and saying something on its right, with one line between them", async () => {
  const page = await enlarged();
  page.docs.width = 1400;
  const flat = (el) => kids(el).flatMap((one) => (one.elementId || !kids(one).length ? [one] : flat(one))),
    names = () =>
      flat(page.at("zoomed-bar"))
        .map((el) => el.elementId ?? "|")
        .filter((name) => !/-tips$/.test(name))
        .map((name) => (name.startsWith("copy-") ? "copy" : name.replace("zoomed-", "")))
        .join(" "),
    looking = "prev at next out real in fit copy | comment love not why draw";
  assert.equal(names(), looking, "no Send while there's nothing to send");
  const own = findAll(page.draw(), (el) => el.elementId === `float-${KEY}`);
  assert.ok(own.length && own.every((el) => style(el, "invisible") !== undefined), "the doc's own bar isn't under it");
  await page.click("zoomed-comment");
  page.type("Too dark");
  await page.click("comment-add");
  assert.equal(names(), `${looking} send`);
});

test("a picture whose size can't be read has no layer for ink, which would have no height", async () => {
  const page = await enlarged(),
    layers = () => findAll(page.draw(), (el) => el.elementId === "small-ink-red").length;
  page.keys("escape", "escape");
  assert.equal(layers(), 0);
});

test("the bar has the names beside Comment and Draw where there's room, and their tooltips say them only where there's none", async () => {
  const page = await enlarged(),
    names = (width) => {
      page.docs.width = width;
      return ["zoomed-comment", "zoomed-draw"].map((id) => [text(page.at(id)), page.at(id).tip.split("\n")[0]]);
    };
  assert.deepEqual(names(1400), [
    ["Comment", "Type, click a spot, or drag a box"],
    ["Draw", "Draw in red, then say what it means"],
  ]);
  assert.deepEqual(names(480), [
    ["", "Comment"],
    ["", "Draw"],
  ]);
});

test("in a very narrow pane the bar lets go of the arrows too, before it goes over the edge", async () => {
  const page = await pinning(),
    steps = (width) => {
      page.docs.width = width;
      return Boolean(page.at("zoomed-prev"));
    };
  page.type("Too dark");
  await page.click("comment-add");
  assert.equal(steps(360), true, "there's room beside Send");
  host.state.terminals = [];
  delete host.state.shared["tc.docs.answers"][KEY].from;
  assert.deepEqual([420, 300].map(steps), [true, false], "Copy comments is wider");
  assert.ok(page.at("zoomed-why"));
  assert.ok(style(page.at("zoomed-tools"), "left") <= 4, "the 292px of buttons fit in 300px");
});

test("one press on Comment has the words' box open and ready, another ends it, and Draw takes over from it with its words kept", async () => {
  const page = await enlarged(),
    { docs } = page,
    { image } = docs.comments.inputs,
    box = () => Boolean(page.at("comment-box"));
  let ready = 0;
  image.focus = () => ready++;
  await page.click("zoomed-comment");
  assert.deepEqual([page.tool(), box(), ready, docs.comments.input === image], ["zoomed-comment", true, 1, true]);
  await page.click("zoomed-comment");
  assert.deepEqual([page.tool(), box(), kept().drafts ?? []], [null, false, []], "and an empty one leaves nothing");
  await page.click("zoomed-comment");
  page.type("Half a thou");
  await page.click("zoomed-draw");
  assert.deepEqual(
    [page.tool(), box(), kept().list.map((d) => d.text)],
    ["zoomed-draw", false, ["Half a thou"]],
    "never two at once",
  );
  await page.click("zoomed-draw");
  assert.equal(page.tool(), null);
  await page.click("zoomed-draw");
  await page.click("zoomed-comment");
  assert.deepEqual([page.tool(), docs.comments.input.value()], ["zoomed-comment", "Half a thou"]);
});

test("a spot picked after the first words takes them along, with the caret where it was, and only that one is kept", async () => {
  const page = await pinning(),
    { docs } = page,
    { comments } = docs,
    { part } = comments.inputs;
  page.type("Too dark here");
  comments.input.set_selected_range({ start: 4, end: 8 });
  comments.keep(); // Typing rested, so it's saved as one on the whole image.
  assert.equal(page.icon(), "message-area.svg", "the icon fills once one is added, not under your hands");
  let ready = 0;
  part.focus = () => ready++;
  await page.press(700, 400);
  assert.deepEqual(
    [comments.input === part, part.value(), part.selected_range(), ready, page.pins().length],
    [true, "Too dark here", { start: 4, end: 8 }, 1, 1],
  );
  assert.equal(page.area().x, 700);
  comments.keep();
  comments.tick(docs.doc());
  const all = [...(kept().list ?? []), ...kept().drafts];
  assert.deepEqual(
    all.map(({ text, on }) => [text, on.spot?.x]),
    [["Too dark here", 700]],
  );
  // The next one starts empty: those words have their spot.
  await page.drag([1000, 200], [1700, 600]);
  assert.deepEqual([comments.input.value(), page.pins().length], ["", 2]);
});

test("words left half typed still go to a spot once their box is open again, after Escape or Draw", async () => {
  for (const leave of [(page) => page.keys("escape"), (page) => page.click("zoomed-draw")]) {
    const page = await pinning();
    page.type("Half a th");
    await leave(page);
    await page.click("zoomed-comment");
    assert.equal(page.docs.comments.input.value(), "Half a th");
    await page.press(700, 400);
    assert.deepEqual([page.docs.comments.input.value(), page.area()?.x], ["Half a th", 700]);
    assert.equal(page.docs.comments.isAdded(page.docs.doc(), page.docs.comments.box), false);
    page.keys("escape");
    assert.deepEqual(
      kept().list.map((c) => [c.text, c.on.spot.x]),
      [["Half a th", 700]],
    );
  }
});

test("words that are on their way stay about the whole image, and a spot picked then starts a comment of its own", async () => {
  const page = await pinning(),
    { comments } = page.docs;
  page.type("Half");
  page.keys("escape");
  const [{ id }] = kept().list;
  comments.since = (_doc, c) => (c.id === id ? 5 : null); // Sent from the Inbox, and not there yet.
  await page.click("zoomed-comment");
  await page.press(700, 400);
  assert.deepEqual([comments.input.value(), comments.box.on.spot.x, comments.box.id === id], ["", 700, false]);
  assert.equal([...kept().list, ...kept().drafts].find((c) => c.id === id).on.spot, undefined);
});

test("a spot is on the picture that's on screen, also once the one before it was taken out of the doc", async () => {
  const page = await pinning(),
    { docs } = page;
  page.type("Half");
  await page.save(PICTURES.replace("![First](one.png)\n\n", ""));
  page.draw();
  await page.press(100, 100);
  assert.deepEqual([docs.comments.input.value(), docs.comments.box.on.text], ["Half", "![Second](two.png)"]);
  await page.click("comment-add");
  assert.equal(page.pins().length, 1);
});

test("a picture you come back to has the words you left there half typed, open again", async () => {
  const page = await pinning();
  page.type("Half");
  await page.click("zoomed-next");
  assert.equal(page.docs.comments.input.value(), "");
  await page.click("zoomed-prev");
  assert.deepEqual(
    [page.tool(), Boolean(page.at("comment-box")), page.docs.comments.input.value()],
    ["zoomed-comment", true, "Half"],
  );
});

test("an area that comes to nothing leaves the keyboard in the box that's open", async () => {
  const page = await pinning(),
    { docs } = page;
  page.type("Half");
  await page.drag([200, 200], [600, 500], { midway: () => page.keys("escape") });
  assert.deepEqual([page.pins().length, docs.comments.input.value(), docs.handle.is_focused()], [0, "Half", false]);
  await page.drag([-300, 100], [-100, 300]);
  assert.deepEqual([page.pins().length, docs.comments.input.value(), docs.handle.is_focused()], [0, "Half", false]);
});

test("a comment opened by command while Comment is still on gets its words", async () => {
  const { docs, cx, tool } = await enlarged(),
    say = (act, words) => docs.onComment(docs.doc(), act, NaN, words, cx);
  say("open", "One");
  say("add");
  say("open", "Two");
  assert.deepEqual([tool(), docs.comments.input.value()], ["zoomed-comment", "Two"]);
});

test("what was said of the whole image before stays on it when a spot is picked", async () => {
  const page = await pinning(),
    { docs } = page;
  page.type("All of it");
  await page.click("comment-add");
  assert.equal(page.tool(), "zoomed-comment", "it's still on for the next one");
  await page.whole();
  assert.equal(docs.comments.input.value(), "All of it");
  await page.press(700, 400);
  assert.equal(docs.comments.input.value(), "");
  page.type("Here");
  await page.click("comment-add");
  assert.deepEqual(
    kept().list.map(({ text, on }) => [text, on.spot?.x]),
    [
      ["All of it", undefined],
      ["Here", 700],
    ],
  );
});

test("Cancel on the box Comment opened ends commenting, and on a spot's box only that comment goes", async () => {
  const page = await pinning();
  await page.press(700, 400);
  await page.click("comment-cancel");
  assert.deepEqual([page.tool(), page.pins()], ["zoomed-comment", []]);
  await page.whole();
  await page.click("comment-cancel");
  assert.deepEqual([page.tool(), page.at("comment-box")], [null, null]);
});

test("the arrows still go to the next picture while the box is empty, and through the words once there are some", async () => {
  const page = await enlarged(),
    { docs, cx } = page,
    bound = [],
    inKeys = () => find(page.draw(), docs.comments.box && `over-${docs.comments.box.id}`),
    context = () => style(inKeys(), "key_context");
  cx.bind_keys = (all) => bound.push(...all);
  await page.click("zoomed-comment");
  docs.comments.input.listeners.focus({}, { ...cx, notify() {} });
  assert.deepEqual(
    bound.map(({ keystroke }) => keystroke),
    ["left", "right"],
  );
  assert.ok(bound.every((one) => one.context === `${context()} > Input`));
  page.at("docs").handlers[`on_action ${bound[1].action}`]({}, cx);
  assert.deepEqual([docs.zoomed.set.index, page.tool()], [page.part("Second"), "zoomed-comment"]);
  assert.ok(page.at("comment-box"), "with its box ready too");
  assert.equal(docs.comments.focused, true, "which has the keyboard, though the same text box can't say so again");
  page.type("Words");
  assert.equal(context(), undefined);
  assert.equal(bound.length, 2, "bound once");
});

test("the sidebar is told which docs have comments that haven't gone, and whose they are", async () => {
  const page = await open(),
    { publishComments } = await loadMod("tc-docs/answers.js"),
    told = () => {
      publishComments(page.docs.docs);
      return host.state.shared["tc.docs.commented"] ?? [];
    };
  assert.deepEqual(told(), []);
  await page.write("First", "Why first?");
  assert.deepEqual(told(), [{ key: KEY, path: `${DIR}/plan.md`, title: "Plan", to: { address: "t14", name: "hq" } }]);
  const tab = () => page.docs.bar().docs.find(({ key }) => key === KEY);
  assert.equal(tab().unsent, 1);
  page.hover(page.part("Second"));
  await page.click(`comment-${page.part("Second")}`);
  page.type("Half a");
  page.docs.comments.keep();
  assert.equal(tab().unsent, 2, "one that's still open counts too");
  await page.click("answers-send");
  assert.deepEqual(told(), []);
  assert.equal(tab().unsent, 0);
});

test("the one press that answers a doc from its card takes the comments on it, but not one that's still open", async () => {
  const one =
      "# Plan\n\nVerdict: needs you: 20\n\n## 20. Which way?\n\n- **a. Left.** Recommended: short.\n- **b. Right.** Long.\n\nWhy we ask.\n",
    page = await open({ body: one });
  await page.write("Why we", "Say more.");
  page.hover(page.part("Which way"));
  await page.click(`comment-${page.part("Which way")}`);
  page.type("Half a");
  page.docs.comments.keep();
  const next = page.docs.nextOf(page.docs.doc());
  assert.equal(next.kind, "send");
  assert.match(next.does, /^Sends HQ “A\. Left” with your 1 comment$/);
  page.docs.doNext(page.docs.doc(), next, page.cx);
  await settle();
  await settle();
  assert.match(page.sent[0][2], /^20a[^]*Say more\.$/);
  assert.doesNotMatch(page.sent[0][2], /Half a/);
  assert.equal(kept().drafts.length, 1);
});

test("a long dictation into a comment ends with its last words in sight, on the whole doc and on a part", async () => {
  const page = await open(),
    { comments } = page.docs;
  comments.open(page.docs.doc(), -2);
  for (const input of [comments.inputs.doc, comments.inputs.part]) {
    assert.ok(paste(input, "word ".repeat(700), page.cx) > 0);
    assert.equal(paste(input, "a", page.cx), 0, "a key needs no help");
  }
});

test("a comment opened again goes on at the end of its words", async () => {
  const page = await open(),
    { input } = page.docs.comments;
  assert.ok(paste(input, "word ".repeat(700), page.cx, "focus") > 0);
  assert.equal(paste(input, "", page.cx, "focus"), 0, "not as the window comes back");
});

// ---- a group of pictures, which is what pictures on touching lines are

const GROUP =
  "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\n![From the road](wide.png)\n![The tower](tall.png)\n![A close look](small.png)\n\nWords under it.\n\n![By itself](alone.png)\n";
const SHAPES = {
  wide: { width: 3840, height: 2160 },
  tall: { width: 900, height: 2400 },
  small: { width: 300, height: 200 },
  alone: { width: 1600, height: 900 },
  old: { width: 3840, height: 2160 },
  new: { width: 1920, height: 1080 },
};
async function gallery(body = GROUP) {
  const page = await open({ body }),
    { docs } = page;
  const know = () => {
    for (const [name, size] of Object.entries(SHAPES))
      docs.images.set(`${KEY}|${name}.png`, { hash: docs.doc().hash, path: `docs-images/${name}.png`, size });
  };
  docs.height = 900;
  know();
  page.draw();
  await settle();
  const first = page.part("One") + 1,
    key = `${KEY}|${first}`;
  const foot = () => text(page.at(`foot-${key}`)),
    high = () => [style(page.at(`stage-${key}`), "h"), style(page.at(`foot-${key}`), "h")];
  return {
    ...page,
    know,
    first,
    key,
    footId: `foot-${key}`,
    foot,
    high,
    next: `group-next-${key}`,
    prev: `group-prev-${key}`,
  };
}

test("pictures on touching lines are one group: an arrow or a small one goes to its picture and words, in the same room", async () => {
  const page = await gallery(),
    was = page.high();
  assert.match(page.foot(), /From the road.*1 of 3/);
  await page.click(page.next);
  assert.match(page.foot(), /The tower.*2 of 3/);
  assert.deepEqual(page.high(), was);
  await page.click(`group-to-${page.key}-2`);
  assert.match(page.foot(), /A close look.*3 of 3/);
  assert.deepEqual(page.high(), was);
  await page.click(page.next); // One press too many.
  assert.match(page.foot(), /3 of 3/);
  assert.equal(page.docs.zoomed, null);
  assert.equal(find(page.at(`stage-${page.key}`), page.next), null, "nothing lies over a picture");
  await page.click(page.prev);
  assert.match(page.foot(), /2 of 3/);
  assert.equal(find(page.draw(), `stage-${KEY}|${page.part("Words under") + 1}`), null); // One alone is no group.
});

test("a group that opens its doc goes back to its first picture too", async () => {
  const { docs, at, click } = await gallery("# Plan\n\n![From the road](wide.png)\n![The tower](tall.png)\n\nWords.\n"),
    first = docs.doc().blocks.findIndex(({ kind }) => kind === "image"),
    key = `${KEY}|${first}`;
  assert.equal(first, 0, "its title is drawn apart from its pieces");
  await click(`group-next-${key}`);
  await click(`group-prev-${key}`);
  assert.match(text(at(`foot-${key}`)), /From the road.*1 of 2/);
});

test("a group's arrows fit the count at rest and stay put as it goes from one digit to two", async () => {
  const page = await gallery(
      `# Plan\n\n## One\n\n${Array.from({ length: 20 }, (_, i) => `![Take ${i + 1}](wide.png)`).join("\n")}\n\nEnd.`,
    ),
    { figuresPx } = await loadMod("../shared/figures.js"),
    { TEXT } = await loadMod("../shared/look.js"),
    turns = () => findAll(page.at(page.footId), (e) => style(e, "w") && find(e, page.next)).at(-1),
    hover = (on) => page.at(`around-${page.key}`).handlers.on_hover(on, page.cx);
  for (const width of [576, 1344]) {
    page.docs.width = width;
    const count = () => style(turns(), "w");
    const initial = count();
    assert.ok(initial <= figuresPx("1 of 20", TEXT) + 2 * (32 + 2) + 2);
    hover(true);
    for (let n = 1; n < 10; n++) await page.click(page.next);
    assert.equal(count(), initial);
    hover(false);
    assert.ok(count() > initial);
    for (let n = 1; n < 10; n++) await page.click(page.prev);
  }
});

test("beside twenty small pictures, short words still have room for one line", async () => {
  const page = await gallery(
      `# Plan\n\nIntro.\n\n## One\n\n${Array.from({ length: 20 }, (_, i) => `![Take ${i + 1}](wide.png)`).join("\n")}\n\nEnd.\n`,
    ),
    { textPx } = await loadMod("../shared/lines.js"),
    [words] = findAll(page.at(page.footId), (e) => style(e, "w") && text(e) === "Take 1");
  assert.ok(page.at(`strip-${page.key}`));
  assert.ok(style(words, "w") >= textPx("Take 20", 13));
});

test("the pictures beside the one that shows are ready while the pointer is on it or its line, also as a press there ends", async () => {
  const page = await gallery(),
    beside = () => findAll(page.at(`stage-${page.key}`), (e) => style(e, "w") === 1).length,
    around = page.at(`around-${page.key}`);
  assert.equal(beside(), 0);
  assert.ok(
    find(around, `foot-${page.key}`) && !around.handlers.on_click,
    "Herdr has one that takes presses left for as long as the button is down",
  );
  around.handlers.on_hover(true, page.cx);
  assert.equal(beside(), 1);
  page.at(`around-${page.key}`).handlers.on_hover(false, page.cx);
  assert.equal(beside(), 0);
});

test("a picture keeps round corners where the room cuts it as it slides, at its own height and in the color around it", async () => {
  const cuts = async (body, press) => {
    const page = await gallery(body),
      waits = [],
      { after } = page.cx.timer,
      all = () =>
        findAll(page.draw(), (e) => /^(?:cut|round)-/.test(e.elementId ?? "")).map((e) => [
          e.elementId.replace(page.key, "").replace(/-+/g, " "),
          style(kids(e)[0], "h"),
          style(findAll(e, (one) => style(one, "border_color"))[0], "border_color"),
        ]);
    page.cx.timer.after = (ms, run) => void waits.push(run);
    assert.deepEqual(all(), [], "at rest each picture has its own");
    await press(page);
    const during = all();
    waits.splice(0).forEach((run) => run(page.cx));
    assert.deepEqual(all(), [], "and once it's there");
    page.cx.timer.after = after;
    return { during, high: style(page.at(`stage-${page.key}`), "h"), first: page.first };
  };
  const alike = GROUP.replace("tall.png", "wide.png").replace("small.png", "wide.png");
  let { during, high, first } = await cuts(alike, (page) => page.click(page.next));
  assert.deepEqual(during, [
    [`cut ${first} left`, high, "#background"],
    [`cut ${first + 1} right`, high, "#background"],
  ]);
  ({ during } = await cuts(alike, (page) => {
    page.docs.isBlue = () => true;
    return page.click(page.next);
  }));
  assert.ok(
    during.length === 2 && during.every(([, , color]) => color && color !== "#background"),
    "new ones stand on blue",
  );
  ({ during, high, first } = await cuts(GROUP, async (page) => {
    await page.click(page.next);
    await page.click(page.next);
    await page.click(page.prev);
  }));
  let [names, highs] = [0, 1].map((k) => during.map((one) => one[k]));
  assert.ok(names.includes(`cut ${first + 2} right`) && names.includes(`cut ${first + 1} left`), names.join());
  assert.equal(names.at(-1), "round ", "the room has a color of its own there, and so its own corners");
  assert.ok(highs[names.indexOf(`cut ${first + 2} right`)] < high, "the small one is cut at its own height");
  assert.notEqual(during[0][2], during.at(-1)[2]);
  // Two quick presses: the one in the middle is still coming in as it's sent on, so it's cut at both sides.
  ({ during, first } = await cuts(GROUP, async (page) => {
    await page.click(page.next);
    await page.click(page.next);
  }));
  names = during.map(([name]) => name);
  assert.deepEqual(names.slice(0, 3), [`cut ${first} left`, `cut ${first + 1} left right`, `cut ${first + 2} right`]);
  // One that's still read has its size from its file, and its room is that high.
  const slow = async (page) => {
    page.docs.images.get(`${KEY}|small.png`).path = null;
    page.docs.images.get(`${KEY}|small.png`).loading = true;
    await page.click(`group-to-${page.key}-2`);
  };
  ({ during, high, first } = await cuts(GROUP, slow));
  [names, highs] = [0, 1].map((k) => during.map((one) => one[k]));
  assert.ok(highs[names.indexOf(`cut ${first + 2} right`)] < high);
});

test("a see-through color is worked out as it looks over the page, and a solid one is itself", async () => {
  const { seenOver } = await loadMod("../shared/look.js");
  assert.equal(seenOver("#100f0f", "#fffcf010"), "#1f1e1d");
  assert.equal(seenOver("#fffcf0", "#100f0f80"), "#87857f");
  assert.equal(seenOver("#100f0f", "#223345"), "#223345");
});

test("a doc saved while you look stays at the picture you were on, also with one more before it, and at the first once it's gone", async () => {
  const page = await gallery();
  await page.click(page.next);
  await page.save(GROUP.replace("![From the road]", "![New](alone.png)\n![From the road]"));
  page.know();
  assert.match(page.foot(), /The tower.*3 of 4/);
  await page.save(GROUP.replace("![The tower](tall.png)\n", ""));
  page.know();
  assert.match(page.foot(), /From the road.*1 of 2/);
});

test("the options of a question are never a group, since each has to be seen beside the others", async () => {
  const pictures = "![From the road](wide.png)\n![The tower](tall.png)\n",
    page = await gallery(
      `${ASKS.replace("## 20", `${pictures}\n## 20`).replace("way?\n\n", `way?\n\n${pictures}\n`).replace("Nicest.\n", `Nicest.\n\n${pictures}`)}\n## One\n\n${pictures}`,
    );
  const { groupAt } = await loadMod("tc-docs/groups.js"),
    doc = page.docs.doc(),
    at = doc.blocks.flatMap((b, i) => (b.kind === "image" ? [i] : []));
  assert.deepEqual(
    at.map((i) => groupAt(doc, i)?.all.length ?? 0),
    [0, 0, 0, 0, 0, 0, 2, 2], // Right above the question, above its options, under them, and in a section of its own.
  );
});

test("a large picture goes on through the page, and closing it leaves the group at the one last seen", async () => {
  const page = await gallery(),
    { docs, cx } = page;
  docs.enlarge(docs.doc());
  page.draw();
  docs.stepImage(1, cx);
  assert.equal(docs.zoomed.alt, "The tower");
  docs.zoomed = null;
  assert.match(page.foot(), /The tower.*2 of 3/);
});

test("a comment on a picture of a group stays with that one, says which, and its label goes there", async () => {
  const page = await gallery(),
    tall = page.first + 1;
  await page.click(page.next);
  page.docs.comments.open(page.docs.doc(), tall);
  page.type("Too dark");
  await page.click("comment-add");
  assert.equal(kept().list.length + kept().drafts.length, 1);
  await page.click(page.prev);
  assert.match(under(page, page.first), /On image 2 of 3.*Too dark/);
  const labels = () => findAll(page.draw(), (e) => text(e) === "On image 2 of 3").flatMap((e) => style(e, "h") ?? []),
    was = labels();
  await page.click(`group-comment-${ids()[0]}`);
  assert.deepEqual(labels()[0], was[0], "or what's under it would move");
  assert.match(page.foot(), /The tower.*2 of 3/);
});

// ---- a before and an after, on one line of the doc

const PAIR = GROUP.replace(/!\[From[^]*small\.png\)/, "![Before: a gray list](old.png) ![After: a blue one](new.png)");
test("a comparison in the viewer is one stop, at the page's split, with both originals in one zoom", async () => {
  const page = await pair(),
    { docs, cx } = page;
  page.press(0.5);
  page.drag(0.7);
  await page.letGo();
  page.press(0.2);
  await page.letGo();
  const large = await overlay(page);
  const pictures = () => findAll(large.at("zoomed-picture"), (el) => el.kind === "image").map((el) => el.arg);
  assert.deepEqual(pictures().sort(), ["docs-images/new.png", "docs-images/old.png"]);
  const split = () => style(large.at("pair-before-zoomed"), "w") / style(large.at("zoomed-picture"), "w");
  assert.ok(Math.abs(split() - 0.7) < 0.001);
  assert.equal(large.docs.zoomed.among.of, 2);
  large.docs.images.set(`${KEY}|alone.png`, docs.images.get(`${KEY}|alone.png`));
  large.docs.stepImage(1, cx);
  assert.deepEqual(pictures(), ["docs-images/alone.png"]);
  large.docs.stepImage(-1, cx);
  assert.equal(pictures().length, 2);
  assert.ok(Math.abs(split() - 0.7) < 0.001);
  large.docs.images.set(`${KEY}|old.png`, { hash: docs.doc().hash, path: "tall.png", size: SHAPES.tall });
  assert.equal(pictures().length, 2, "another shape is still one stop");
  assert.equal(large.docs.zoomed.among.of, 2);
});

test("Undo on the comparison or the page restores a removed pin with its saved words", async () => {
  const page = await pair(),
    { cx } = page;
  page.docs.enlarge(page.docs.doc());
  const { docs, at } = await overlay(page),
    click = (id) => at(id).handlers.on_click({}, cx),
    type = (words) => {
      docs.comments.input.set_value(words);
      docs.comments.input.listeners.change({}, cx);
    };
  click("zoomed-comment");
  const stage = at("zoomed"),
    e = { click_count: 1, local_position: { x: 150, y: 400 } };
  stage.handlers["on_mouse_down left"](e, cx);
  stage.handlers["on_mouse_up left"](e, cx);
  type("Here");
  click("comment-add");
  const [{ id, on }] = kept().list;
  for (const back of [false, true]) {
    click(`pin-${id}`);
    const words = back ? "Here\nand just below" : "Here too";
    type(words);
    docs.comments.keep();
    const before = structuredClone(kept());
    click("comment-remove");
    assert.deepEqual(kept().list, []);
    assert.ok(at(`undo-${id}`), "Undo over the comparison");
    if (back) {
      docs.closeImage(cx);
      host.state.props = {};
      page.docs.tick(cx);
      assert.ok(page.at(`undo-${id}`), "Undo back on the page");
      await page.click(`undo-${id}`);
    } else click(`undo-${id}`);
    assert.deepEqual(kept(), before);
    assert.equal(kept().drafts[0].text, words);
    assert.deepEqual(
      kept().list.map((c) => [c.id, c.on, c.text]),
      [[id, on, "Here"]],
    );
    assert.equal(page.at(`undo-${id}`), null);
  }
});

test("a render and an upright photo lie over each other, each whole, and a comment stays on its own spot", async () => {
  const page = await pair(),
    { docs, cx } = page,
    old = docs.images.get(`${KEY}|old.png`),
    upright = { width: 1600, height: 2000 };
  docs.images.set(`${KEY}|old.png`, { ...old, size: upright });
  docs.images.set(`${KEY}|new.png`, { ...docs.images.get(`${KEY}|new.png`), size: { width: 2560, height: 1440 } });
  const [render, photo] = ["new", "old"].map((name) => {
    const [el] = findAll(page.el(), (n) => n.kind === "image" && n.arg.includes(name));
    return [style(el, "w"), style(el, "h")];
  });
  assert.equal(photo[1], render[1], "as tall as each other");
  assert.ok(Math.abs(photo[0] / photo[1] - 0.8) < 0.01, "and not stretched");
  page.docs.enlarge(page.docs.doc());
  const large = await overlay(page);
  large.docs.images.set(`${KEY}|old.png`, docs.images.get(`${KEY}|old.png`));
  large.docs.images.set(`${KEY}|new.png`, docs.images.get(`${KEY}|new.png`));
  large.docs.readImage(large.docs.zoomed, cx);
  large.at("zoomed");
  const view = large.docs.zoomed,
    { x, scale } = view.shown(),
    box = view.boxOf(0);
  assert.ok(box.x > 0);
  // A quarter of the way into the photo, which stands in the middle of the frame, and under the before.
  const at = { x: x + (box.x + box.width / 4) * scale, y: view.shown().y + (box.height / 4) * scale },
    e = { click_count: 1, local_position: at };
  large.at("zoomed-comment").handlers.on_click({}, cx);
  const stage = large.at("zoomed");
  stage.handlers["on_mouse_down left"](e, cx);
  stage.handlers["on_mouse_up left"](e, cx);
  const { spot } = large.docs.comments.box.on;
  assert.deepEqual(spot.of, [upright.width, upright.height]);
  assert.ok(Math.abs(spot.x - 400) < 3 && Math.abs(spot.y - 500) < 3, JSON.stringify(spot));
  // And it's drawn back where the press was.
  const shown = view.sideView(view.shown(), box);
  assert.ok(Math.abs(shown.x + (spot.x / spot.of[0]) * box.width * shown.scale - at.x) < 3);
  assert.ok(!view.isAway(spot));
});

test("a mark on a side that doesn't fill the frame stays whole on it, and there's none on the ground beside it", async () => {
  const page = await pair(),
    { docs, cx } = page,
    sizes = { old: { width: 1600, height: 2000 }, new: { width: 2560, height: 1440 } };
  for (const name of ["old", "new"])
    docs.images.set(`${KEY}|${name}.png`, { ...docs.images.get(`${KEY}|${name}.png`), size: sizes[name] });
  docs.enlarge(docs.doc());
  const large = await overlay(page);
  for (const name of ["old", "new"]) large.docs.images.set(`${KEY}|${name}.png`, docs.images.get(`${KEY}|${name}.png`));
  large.docs.readImage(large.docs.zoomed, cx);
  large.at("zoomed");
  const view = large.docs.zoomed,
    box = view.boxOf(0),
    { x, y, scale } = view.shown(),
    on = (left, top) => ({ x: x + (box.x + left) * scale, y: y + (box.y + top) * scale }),
    spotOf = (area) =>
      large.docs.seenOn(view, { doc: large.docs.doc(), index: view.pair.shown[0].index }, { area }).area;
  view.markSide = 0;
  // An area moved far past the left edge stops there, as wide as it was.
  view.grab(
    { local_position: on(300, 600) },
    { id: "a", side: 0, spot: { area: [159, 400, 641, 1000], of: [1600, 2000] } },
    null,
    0,
    0,
  );
  Object.assign(view.drag, { moved: true, last: on(-900, 600) });
  const [left, , right] = spotOf(view.drawing().area);
  assert.ok(left <= 1 && Math.abs(right - left - 482) < 3, `${left} to ${right}`);
  // One drawn from inside to past the edge ends at it, and one that's all on the ground is none.
  const drawn = (from, to, shape = "box") => {
    view.drag = { at: from, last: to, moved: true, by: "left", kind: "draw", shape, start: view.pointAt(from) };
    return view.drawing();
  };
  assert.equal(spotOf(drawn(on(500, 600), on(-500, 900)).area)[0], 0);
  assert.equal(drawn(on(-500, 600), on(-100, 900)), null);
  view.drag = null;
  // So is a click there, and ink.
  const said = [],
    marks = {
      none: () => said.push("none"),
      put: () => said.push("put"),
      ink: () => said.push("ink"),
      draw: () => said.push("draw"),
    };
  const press = (to) => {
    const e = (at) => ({ click_count: 1, pressed_button: "left", local_position: at });
    view.press(e(on(-400, 600)), "ink", cx);
    view.markSide = 0;
    if (to) view.move(e(to), cx, marks);
    view.release(e(to ?? on(-400, 600)), cx, () => said.push("closed"), marks);
  };
  press(null);
  press(on(-200, 700));
  assert.ok(said.length >= 2 && said.every((one) => one === "none"), said.join());
  // Ink that runs off the side is held at its edge.
  const edge = (at) => ({ click_count: 1, pressed_button: "left", local_position: at });
  let kept = null;
  view.press(edge(on(400, 600)), "ink", cx);
  view.markSide = 0;
  for (const left of [200, 0, -300]) view.move(edge(on(left, 700)), cx, marks);
  view.release(edge(on(-300, 700)), cx, () => said.push("closed"), { ...marks, ink: (stroke) => (kept = stroke) });
  const spot = large.docs.seenOn(
    view,
    { doc: large.docs.doc(), index: view.pair.shown[0].index },
    { ink: [kept], area: [0, 0, 1, 1] },
  );
  const across = spot.ink[0].filter((_, i) => i % 3 === 0);
  assert.ok(Math.min(...across) >= 0 && Math.max(...across) > 300, across.join());
});

// Two pictures of other shapes, enlarged, with `marks` as the page has them and `saved` what a mark is saved as on a side.
async function twoShapes(old, now) {
  const page = await pair(),
    { docs, cx } = page,
    sizes = { old, new: now };
  const set = (to) => {
    for (const name of ["old", "new"])
      to.images.set(`${KEY}|${name}.png`, { ...docs.images.get(`${KEY}|${name}.png`), size: sizes[name] });
  };
  set(docs);
  docs.enlarge(docs.doc());
  const large = await overlay(page);
  set(large.docs);
  large.docs.readImage(large.docs.zoomed, cx);
  large.at("zoomed");
  const view = large.docs.zoomed;
  return {
    page,
    large,
    view,
    cx,
    on: (side, x, y) => {
      const box = view.boxOf(side),
        size = view.pair.pictures[side].size,
        { x: left, y: top, scale } = view.shown();
      return {
        x: left + (box.x + (x * box.width) / size.width) * scale,
        y: top + (box.y + (y * box.height) / size.height) * scale,
      };
    },
    saved: (side, spot) =>
      large.docs.seenOn(view, { doc: large.docs.doc(), index: view.pair.pictures[side].index }, spot),
  };
}

test("an area moved there and back on either side of two shapes keeps its size and place", async () => {
  const { large, view, cx, on } = await twoShapes({ width: 1600, height: 2000 }, { width: 2560, height: 1440 }),
    { docs } = large;
  for (const side of [0, 1]) {
    view.markSide = side;
    view.pair.share = side ? 0 : 1;
    docs.marking = { on: true, shape: "box" };
    const press = (at) => ({ click_count: 1, pressed_button: "left", local_position: at });
    const stage = () => large.at("zoomed").handlers;
    stage()["on_mouse_down left"](press(on(side, 500, 500)), cx);
    stage().on_mouse_move?.(press(on(side, 600, 600)), cx);
    view.move(press(on(side, 600, 600)), cx);
    stage()["on_mouse_up left"](press(on(side, 600, 600)), cx);
    const { id } = docs.comments.box,
      spot = () => docs.comments.all(docs.doc()).find((c) => c.id === id)?.on.spot ?? docs.comments.box.on.spot,
      was = spot();
    assert.ok(was.area, JSON.stringify(was));
    const away = [
      [100, 60],
      [-100, -60],
    ];
    for (let i = 0; i < 10; i++) {
      const [dx, dy] = away[i % 2],
        now = spot();
      view.grab({ ...press(on(side, 550, 550)) }, { id, side, spot: now }, null, 0, 0);
      view.move(press(on(side, 550 + dx, 550 + dy)), cx);
      stage()["on_mouse_up left"](press(on(side, 550 + dx, 550 + dy)), cx);
      if (!(i % 2)) assert.ok(Math.abs(spot().area[0] - was.area[0] - 100) <= 2, "it did move");
    }
    assert.deepEqual(spot().area, was.area, `side ${side}`);
    assert.deepEqual(spot().of, was.of);
    docs.comments.remove(docs.doc(), id);
  }
});

test("a moved area goes as far as the hand did, wherever Herdr stops the release", async () => {
  const press = (at) => ({ click_count: 1, pressed_button: "left", local_position: at });
  for (let nth = 1, stopped = true; stopped; nth++) {
    const { large, view, cx, on } = await twoShapes({ width: 1600, height: 2000 }, { width: 2560, height: 1440 }),
      { docs } = large,
      release = () => {
        const { handlers } = large.at("zoomed");
        return () => handlers["on_mouse_up left"](press(on(1, 650, 610)), cx);
      };
    Object.assign(view, { markSide: 1 }).pair.share = 0;
    docs.marking = { on: true, shape: "box" };
    large.at("zoomed").handlers["on_mouse_down left"](press(on(1, 500, 500)), cx);
    view.move(press(on(1, 600, 600)), cx);
    large.at("zoomed").handlers["on_mouse_up left"](press(on(1, 600, 600)), cx);
    docs.comments.typed("Too tight");
    docs.comments.keepsNow();
    const { id } = docs.comments.box,
      spot = () => docs.comments.all(docs.doc()).find((c) => c.id === id)?.on.spot ?? docs.comments.box.on.spot,
      was = spot().area;
    view.grab(press(on(1, 550, 550)), { id, side: 1, spot: spot() }, null, 0, 0);
    view.move(press(on(1, 650, 610)), cx);
    stopped = runsOut(nth, false, release());
    if (stopped) release()();
    const went = spot().area.map((n, i) => n - was[i]);
    assert.ok(
      [100, 60, 100, 60].every((n, i) => Math.abs(went[i] - n) <= 2),
      `stopped at ${nth}: ${went}`,
    );
    docs.comments.remove(docs.doc(), id);
    assert.ok(nth < 200);
  }
});

test("a picture by itself saved at another size takes the box being drawn on it along", async () => {
  const page = await gallery("# Plan\n\n![a list](old.png)"),
    { docs, cx } = page,
    size = (width, height) =>
      docs.images.set(`${KEY}|old.png`, { ...docs.images.get(`${KEY}|old.png`), size: { width, height } });
  size(1000, 500);
  docs.enlarge(docs.doc());
  docs.readImage(docs.zoomed, cx);
  const view = docs.zoomed,
    start = { x: 400, y: 200 };
  assert.equal(view.size?.width, 1000);
  view.drag = { at: start, last: start, moved: true, by: "left", kind: "draw", shape: "box", start };
  const ready = docs.images.get(`${KEY}|old.png`);
  docs.images.set(`${KEY}|old.png`, { ...ready, path: null, loading: true });
  docs.readImage(view, cx);
  docs.images.set(`${KEY}|old.png`, ready);
  size(2000, 1000);
  docs.readImage(view, cx);
  assert.equal(view.size.width, 2000);
  assert.deepEqual(view.drag.start, { x: 800, y: 400 });
});

test("ink at the end of the shorter of two equally wide pictures ends with that picture", async () => {
  const { view, saved } = await twoShapes({ width: 2240, height: 402 }, { width: 2240, height: 602 });
  assert.deepEqual(view.boxOf(0), { x: 0, y: 0, width: 2240, height: 402 });
  const { area, of } = saved(0, { shape: "ink", ink: [[200, 300, 4, 400, 401, 4]], area: [196, 296, 404, 405] });
  assert.deepEqual(of, [2240, 402]);
  assert.ok(area[3] <= 402, `${area}`);
});

test("a picture saved at another size while a box is drawn on a side leaves the box where the hand began it", async () => {
  const { view, saved, on } = await twoShapes({ width: 1600, height: 2000 }, { width: 2560, height: 1440 });
  view.markSide = 0;
  const at = on(0, 400, 500);
  view.drag = { at, last: at, moved: true, by: "left", kind: "draw", shape: "box", start: view.pointAt(at) };
  const [before, after] = view.pair.pictures;
  view.compare([before, { ...after, size: { width: 5120, height: 2880 } }], 0.5);
  view.drag.last = on(0, 800, 1000);
  const { area } = saved(0, { area: view.drawing().area });
  assert.ok(
    [400, 500, 800, 1000].every((n, i) => Math.abs(area[i] - n) <= 2),
    `${area}`,
  );
});

test("on the page, a press on the ground beside the Before puts nothing on the After that lies under it", async () => {
  const page = await pair(),
    { docs, cx } = page;
  docs.images.set(`${KEY}|old.png`, { ...docs.images.get(`${KEY}|old.png`), size: { width: 1600, height: 2000 } });
  docs.images.set(`${KEY}|new.png`, { ...docs.images.get(`${KEY}|new.png`), size: { width: 2560, height: 1440 } });
  docs.marking = { on: true, shape: "box" };
  const index = docs.doc().blocks.findIndex(({ src }) => src === "new.png"),
    glass = () => find(page.el(), `draw-on-${index}`),
    e = (x) => ({ click_count: 1, pressed_button: "left", local_position: { x, y: 90 }, bounds: { x: 0, y: 0 } });
  glass().handlers["on_mouse_down left"](e(30), cx);
  await settle();
  assert.ok(!docs.pageHand?.drag, "the After isn't there to be marked");
  glass().handlers["on_mouse_down left"](e(style(glass(), "w") - 30), cx);
  await settle();
  assert.ok(docs.pageHand?.drag, "right of the line it is");
});

test("two charts or diagrams the picture tool drew, each with its light copy, are a pair too", async () => {
  const page = await pair();
  for (const name of ["old", "new"]) {
    const key = `${KEY}|${name}.png`;
    page.docs.images.set(key, { ...page.docs.images.get(key), light: `docs-images/${name}-light.png` });
  }
  assert.ok(findAll(page.el(), (n) => n.kind === "image").length >= 2);
});

test("moving the line in a 4K window never asks for either file again", async () => {
  const page = await pair();
  page.docs.enlarge(page.docs.doc());
  const { at, docs } = await overlay(page);
  docs.width = 3840;
  docs.height = 2160;
  docs.imageOf = () => assert.fail("a draw went back to the page for an image");
  const view = docs.zoomed;
  at("pair-grip-zoomed").handlers["on_mouse_down left"]({ local_position: { x: 12, y: 100 } }, page.cx);
  view.move({ pressed_button: "left", local_position: { x: 1100, y: 200 } }, page.cx);
  const split = view.split();
  assert.equal(split.left + style(at("pair-handle-zoomed"), "left") + 20, 1100);
  assert.equal(findAll(at("zoomed-picture"), (n) => n.kind === "image").length, 2);
  at("zoomed").handlers["on_mouse_up left"]({}, page.cx);
  const draws = page.docs.pairs.onPage.ran;
  docs.closeImage(page.cx);
  host.state.props = {};
  await settle();
  assert.ok(page.docs.pairs.onPage.ran > draws, "the page redraws when uncovered");
  assert.equal(page.line(), Math.round(((1100 - split.left) / split.wide) * 100), "the page keeps the split");
  page.press(page.line() / 100);
  page.drag(0.8);
  await page.letGo();
  page.docs.enlarge(page.docs.doc());
  const again = await overlay(page);
  assert.equal(Math.round(again.docs.zoomed.pair.share * 100), page.line());
});

test("stepping from a single picture to a pair opens it across the window and keeps the drawing tool", async () => {
  const page = await pair(),
    { docs, cx } = page;
  const doc = docs.doc(),
    index = doc.blocks.findIndex((b) => b.src === "alone.png");
  docs.openImage(docs.images.get(`${KEY}|alone.png`), null, { doc, blocks: doc.blocks, index });
  await page.click("zoomed-draw");
  docs.stepImage(-1, cx);
  const large = await overlay(page);
  assert.ok(large.at("pair-handle-zoomed"));
  assert.deepEqual(large.docs.marking, { on: true, shape: "ink" });
  assert.equal(docs.zoomed, null);
});

async function pair(body = PAIR) {
  const page = await gallery(body),
    { cx } = page,
    el = () => page.at(`pair-${page.key}`),
    wide = () => style(el(), "w") - 2;
  const spot = (share, more = {}) => ({
    bounds: { x: 100, y: 200, width: wide(), height: 500 },
    local_position: { x: share * wide(), y: 50 },
    position: { x: share * wide(), y: 50 },
    pressed_button: "left",
    click_count: 1,
    ...more,
  });
  return {
    ...page,
    el,
    spot,
    press: (share, more) => el().handlers["on_mouse_down left"](spot(share, more), cx),
    drag: (share, more) => el().handlers.on_window_mouse_move?.(spot(share, more), cx),
    letGo: async () => {
      const { handlers } = el();
      handlers.on_window_mouse_up({}, cx);
      handlers.on_click({}, cx);
      await settle();
    },
    line: () => Math.round((100 * style(page.at(`pair-before-${page.key}`), "w")) / wide()),
  };
}

test("a before and an after share the room of one, half way each, and a drag moves the line", async () => {
  const page = await pair();
  assert.equal(page.line(), 50);
  assert.match(text(page.el()), /After.*Before/);
  assert.match(text(page.at(`foot-pair-${page.key}`)), /Before\s*a gray list.*After\s*a blue one/);
  assert.equal(find(page.draw(), page.next), null, "no arrows");
  page.press(0.8);
  assert.equal(page.line(), 50, "a click can open the pair without moving the line");
  page.drag(0.8001);
  page.drag(0.3);
  assert.equal(page.line(), 30);
  page.drag(-0.4);
  assert.equal(page.line(), 0, "past the edge it's at the edge");
  page.drag(0.6);
  await page.letGo();
  page.drag(0.1);
  assert.equal(page.line(), 60, "let go, it stays");
  page.press(0.61);
  assert.equal(page.line(), 60, "a press on the line takes hold of it where it is");
  page.drag(0.71);
  assert.equal(page.line(), 70);
  page.drag(0.2, { pressed_button: undefined });
  assert.equal(page.line(), 70, "it was let go outside the window");
  page.press(0.7);
  await page.letGo();
  page.press(0.7, { click_count: 2 });
  assert.equal(page.line(), 50, "a double click on it puts it back");
});

test("a second press beside the line doesn't reset the split", async () => {
  const page = await pair();
  page.press(0.5);
  page.drag(0.2);
  await page.letGo();
  page.press(0.8, { click_count: 2 });
  assert.equal(page.line(), 20);
});

test("losing the pair during a drag leaves the next paragraph open to comments", async () => {
  const page = await pair();
  page.press(0.5);
  page.drag(0.7);
  await page.save(PLAN);
  const i = page.part("One");
  page.hover(i);
  assert.ok(page.at(`comment-${i}`));
});

test("a comment goes on the side that shows more, says which, and going to it brings that side back", async () => {
  const page = await pair(),
    { docs } = page;
  assert.equal(
    docs.groups.shown(docs.doc(), (await loadMod("tc-docs/groups.js")).groupAt(docs.doc(), page.first)),
    page.first + 1,
  );
  page.press(0.5);
  page.drag(0.9);
  page.hover(page.first);
  assert.equal(Boolean(page.at(`comment-${page.first + 1}`)), false, "no comment target while dragging");
  await page.letGo();
  await page.click(`comment-${page.first}`);
  page.type("Too gray");
  await page.click("comment-add");
  assert.match(under(page, page.first), /On “Before”.*Too gray/);
  page.press(0.9);
  page.drag(0);
  await page.letGo();
  assert.equal(page.line(), 0);
  await page.click(`group-comment-${ids()[0]}`);
  assert.equal(page.line(), 50);
});

test("a pair keeps its line through a save, also with another shape, and one with a file gone is a group instead", async () => {
  const page = await pair();
  page.press(0.5);
  page.drag(0.25);
  await page.letGo();
  await page.save(PAIR.replace("## One", "New words.\n\n## One"));
  page.know();
  page.draw();
  const { groupAt } = await loadMod("tc-docs/groups.js"),
    { docs } = page;
  const now = () =>
    groupAt(
      docs.doc(),
      docs.doc().blocks.findIndex((b) => b.side),
    );
  assert.equal(docs.pairs.share(now()), 0.25);
  assert.ok(docs.isPair(docs.doc(), now()));
  const old = docs.images.get(`${KEY}|old.png`);
  docs.images.set(`${KEY}|old.png`, { ...old, size: SHAPES.tall });
  assert.ok(docs.isPair(docs.doc(), now()));
  assert.equal(docs.pairs.share(now()), 0.25);
  docs.images.set(`${KEY}|old.png`, { hash: old.hash });
  assert.equal(docs.isPair(docs.doc(), now()), false);
  assert.ok(find(page.draw(), `stage-${KEY}|${now().first}`));
});

for (const kind of ["a single picture", "a pair", "an added pin on a pair"])
  test(`Add this and send takes the letters typed since the button was drawn on ${kind}`, async () => {
    const single = kind === "a single picture",
      edit = kind === "an added pin on a pair",
      page = single ? await enlarged() : await pair(),
      { cx } = page;
    if (!single) {
      page.press(0.8);
      await page.letGo();
    }
    const { docs, at } = single ? page : await overlay(page);
    const type = (words) => {
      docs.comments.input.set_value(words);
      docs.comments.input.listeners.change({}, cx);
    };
    at("zoomed-comment").handlers.on_click({}, cx);
    if (!single) {
      const stage = at("zoomed"),
        { left, wide } = docs.zoomed.split();
      const e = { click_count: 1, local_position: { x: left + wide * 0.75, y: docs.zoomed.middle().y } };
      stage.handlers["on_mouse_down left"](e, cx);
      stage.handlers["on_mouse_up left"](e, cx);
      closeUpsFor(docs, "new.png");
    }
    if (edit) {
      type("Dark");
      at("comment-add").handlers.on_click({}, cx);
      docs.openPin(kept().list[0].id);
      at("zoomed");
    }
    type(edit ? "Dark h" : "T");
    const send = at("zoomed-send"),
      words = edit ? "Dark here" : "Too dark";
    type(words);
    const tasks = [];
    send.handlers.on_click({}, { ...cx, spawn: (fn) => tasks.push(fn(cx)) });
    await Promise.all(tasks);
    const messages = page.sent.filter(([kind]) => kind === "send");
    assert.equal(messages.length, 1);
    assert.ok(messages[0][2].includes(words));
    assert.deepEqual(
      kept().list.map((c) => [c.text, Boolean(c.sent)]),
      [[words, true]],
    );
    assert.equal(docs.comments.box, null);
  });

function readingPair(docs) {
  docs.imageOf = (block, doc) => {
    const id = `${doc.key}|${block.src}`,
      known = docs.images.get(id);
    if (known?.hash !== doc.hash) docs.images.set(id, { ...known, hash: doc.hash, reading: true });
    return docs.images.get(id);
  };
}

for (const draw of [false, true])
  test(`a ${draw ? "stroke" : "pin"} ending just after a save stays on the pair before its next tick`, async () => {
    const page = await pair(),
      { cx } = page;
    page.press(0.8);
    await page.letGo();
    const { docs, at } = await overlay(page);
    at(draw ? "zoomed-draw" : "zoomed-comment").handlers.on_click({}, cx);
    const stage = at("zoomed"),
      { left, wide } = docs.zoomed.split(),
      y = docs.zoomed.middle().y;
    const point = (d) => ({
      click_count: 1,
      pressed_button: "left",
      local_position: { x: left + wide * 0.75 + d, y: y + d },
    });
    stage.handlers["on_mouse_down left"](point(0), cx);
    if (draw) for (let d = 5; d < 60; d += 5) docs.zoomed.move(point(d), cx, null);
    page.files["plan.md"] = PAIR.replace("## One", "## One\n\nNew words.");
    readingPair(docs);
    await docs.load(cx);
    at("zoomed").handlers["on_mouse_up left"](point(draw ? 60 : 0), cx);
    const spot = docs.comments.box?.on.spot;
    assert.equal(spot?.src, "new.png");
    assert.equal(spot.file, "new.png");
    if (draw) assert.equal(spot.ink.length, 1);
  });

test("a save above an enlarged pair keeps each pin on the picture pressed while the files are read", async () => {
  const page = await pair(),
    { cx } = page;
  page.press(0.8);
  await page.letGo();
  const { docs, at } = await overlay(page);
  at("zoomed-comment").handlers.on_click({}, cx);
  page.files["plan.md"] = PAIR.replace("## One", "## One\n\nNew words.");
  readingPair(docs);
  await docs.load(cx);
  docs.aloneTick(cx);
  for (const [share, src] of [
    [0.75, "new.png"],
    [0.25, "old.png"],
  ]) {
    const stage = at("zoomed"),
      { left, wide } = docs.zoomed.split();
    const e = { click_count: 1, local_position: { x: left + wide * share, y: docs.zoomed.middle().y } };
    stage.handlers["on_mouse_down left"](e, cx);
    stage.handlers["on_mouse_up left"](e, cx);
    const { spot } = docs.comments.box.on;
    assert.deepEqual([spot.src, spot.file], [src, src]);
    docs.comments.input.set_value(`On ${src}`);
    docs.comments.input.listeners.change({}, cx);
    docs.shutBox();
  }
  for (const image of docs.images.values()) image.reading = false;
  docs.draw(cx);
  assert.deepEqual(
    kept()
      .list.map(({ text, on }) => [text, on.spot.src])
      .sort(),
    [
      ["On new.png", "new.png"],
      ["On old.png", "old.png"],
    ],
  );
});

test("Find closes an enlarged pair, keeps the draft and focuses the page's search", async () => {
  const page = await pair(),
    { cx } = page;
  host.state.focused = { pane: "reader", tab: "one" };
  page.press(0.8);
  await page.letGo();
  const { docs, at } = await overlay(page);
  const focused = [];
  docs.search.input.focus = () => focused.push("overlay");
  page.docs.search.input.focus = () => focused.push("page");
  docs.handle.is_focused = () => true;
  at("zoomed-comment").handlers.on_click({}, cx);
  docs.comments.input.set_value("half a thought");
  docs.comments.input.listeners.change({}, cx);
  docs.key({ key: "f", keystroke: "ctrl-f" }, cx);
  assert.equal(host.state.closed, host.state.props.overlay);
  assert.ok(!host.ran.some(([command]) => command === "pane.focus"), "the pane would take the keys back");
  host.state.props = {};
  page.docs.tick(cx);
  assert.deepEqual(focused, ["page"]);
  assert.ok(page.docs.search.open);
  assert.deepEqual(
    kept().list.map((d) => d.text),
    ["half a thought"],
  );
});

async function escaping(t, { lands = true } = {}) {
  const page = await pair(),
    { cx } = page;
  host.state.focused = { pane: "agent", tab: "one", terminal: "t14" };
  page.docs.enlarge(page.docs.doc());
  const large = await overlay(page);
  const { shutPicture } = await loadMod("../shared/ask-picture.js");
  t.after(() => shutPicture(false));
  host.state.closed = null;
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.now() });
  cx.timer.every = (ms, fn) => {
    const timer = setInterval(() => fn(cx), ms);
    return { cancel: () => clearInterval(timer) };
  };
  cx.timer.after = (ms, fn) => {
    const timer = setTimeout(() => fn(cx), ms);
    return { cancel: () => clearTimeout(timer) };
  };
  const escape = (event, held = false) => {
    let stopped = false;
    large
      .at("docs-picture")
      .handlers[event](
        { key: "escape", keystroke: "escape", is_held: held },
        { ...cx, stop_propagation: () => (stopped = true) },
      );
    assert.ok(stopped);
    assert.ok(!host.ran.some(([name]) => name === "pane.focus"), "the agent got the keyboard mid-press");
  };
  const tick = (ms) => t.mock.timers.tick(ms);
  large.draw();
  tick(0);
  tick(GROW);
  assert.equal(large.docs.zoomed.phase, "open");
  escape("on_key_down");
  assert.equal(large.docs.zoomed.phase, "back", "it's on its way at once");
  if (!lands) return { large, cx, escape, tick };
  tick(BACK);
  assert.ok(!large.at("zoomed"), "the first draw after it's back shows the page again");
  assert.equal(style(large.draw(), "w"), 0, "a click can reach the page while the window has the keys");
  return { large, cx, escape, tick };
}

const { BACK, GROW } = await loadMod("tc-docs/image-view.js"),
  { setStill } = await import("../../shared/motion.js");
test("a letter typed while a comparison flies back goes to the terminal at once, and only there", async (t) => {
  const { large, cx } = await escaping(t, { lands: false });
  large.at("docs-picture").handlers.on_key_down({ key: "l", keystroke: "l", key_char: "l" }, cx);
  assert.equal(host.state.closed, host.state.props.overlay);
  assert.deepEqual(
    host.ran.filter(([name]) => name === "terminal.send_key"),
    [["terminal.send_key", { terminal: "t14", keys: "l" }]],
  );
});

test("a letter typed after a comparison was closed with the mouse goes to the terminal too, and its line is no longer taken hold of", async (t) => {
  const { large, cx, tick } = await escaping(t, { lands: false });
  tick(BACK / 2);
  large.docs.zoomed.from = { x: 0, y: 0, width: 900, height: 900 };
  large.docs.turnsBack({ local_position: { x: 200, y: 200 } }, cx);
  tick(GROW);
  large.docs.closeImage(cx);
  assert.equal(large.docs.zoomed.phase, "back");
  let stopped = false;
  large
    .at("pair-grip-zoomed")
    .handlers["on_mouse_down left"](
      { click_count: 1, local_position: { x: 1, y: 1 } },
      { ...cx, stop_propagation: () => (stopped = true) },
    );
  assert.deepEqual([stopped, large.docs.zoomed.sliding], [false, null], "that press is for turning it around");
  large.at("docs-picture").handlers.on_key_down({ key: "l", keystroke: "l", key_char: "l" }, cx);
  assert.equal(host.state.closed, host.state.props.overlay);
  assert.deepEqual(
    host.ran.filter(([name]) => name === "terminal.send_key"),
    [["terminal.send_key", { terminal: "t14", keys: "l" }]],
  );
});

test("a press on a comparison that flies back turns it around, and one beside it lets it go", async (t) => {
  const { large, cx, tick } = await escaping(t, { lands: false }),
    view = large.docs.zoomed,
    press = (x, y) => large.docs.turnsBack({ local_position: { x, y } }, cx);
  view.from = { x: 100, y: 100, width: 300, height: 200 };
  tick(BACK / 2);
  press(200, 200);
  assert.equal(view.phase, "growing");
  tick(BACK);
  assert.notEqual(host.state.closed, host.state.props.overlay, "what would have ended it is off");
  tick(1500);
  assert.equal(view.phase, "open");
  assert.notEqual(host.state.closed, host.state.props.overlay);
  large.docs.closeImage(cx);
  assert.equal(view.phase, "back");
  press(20, 20);
  assert.equal(host.state.closed, host.state.props.overlay);
});

test("a comparison grows out of the pair that was pressed and goes back to it, or fades with reduced motion", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const still of [false, true]) {
    const page = await pair();
    setStill(still);
    try {
      page.docs.pane = { x: 400, y: 0, width: 900, height: 800 };
      page.docs.pairs.pressed = { x: 500, y: 200, width: 402, height: 302 };
      page.docs.enlarge(page.docs.doc());
      const large = await overlay(page),
        view = large.docs.zoomed;
      view.phase = "placed";
      const box = ["left", "top", "w", "h"].map((side) => style(large.at("zoomed-picture"), side));
      if (still) assert.equal(view.from, null);
      else {
        assert.deepEqual(box, [501, 201, 400, 300]);
        assert.equal(style(large.at("pair-before-zoomed"), "w"), 400 * view.pair.share);
      }
    } finally {
      setStill(false);
    }
  }
});

test("a held Escape or two rapid presses stay with the comparison until it closes", async (t) => {
  const { escape, tick } = await escaping(t);
  escape("on_key_down", true);
  escape("on_key_up");
  escape("on_key_down");
  tick(200);
  escape("on_key_down", true);
  escape("on_key_up");
  tick(200);
  assert.equal(host.state.closed, host.state.props.overlay);
  assert.equal(host.ran.filter(([name]) => name === "pane.focus").length, 1);
});

test("without an Escape release the next letter goes to the original terminal once", async (t) => {
  const { large, cx, tick } = await escaping(t);
  let stopped = false;
  large
    .at("docs-picture")
    .handlers.on_key_down(
      { key: "l", keystroke: "l", key_char: "l" },
      { ...cx, stop_propagation: () => (stopped = true) },
    );
  assert.equal(host.state.closed, host.state.props.overlay);
  assert.ok(stopped);
  tick(1500);
  assert.deepEqual(
    host.ran.filter(([name]) => name === "terminal.send_key" || name === "pane.focus"),
    [
      ["pane.focus", { pane: "agent" }],
      ["terminal.send_key", { terminal: "t14", keys: "l" }],
    ],
  );
});

test("without an Escape release an inactive window gives the keyboard back", async (t) => {
  const { tick } = await escaping(t);
  host.state.window.active = false;
  tick(50);
  assert.equal(host.state.closed, host.state.props.overlay);
});

test("a letter after Escape never goes to a replacement terminal", async (t) => {
  const { large, cx } = await escaping(t);
  host.state.focused.shown = "t9";
  large.at("docs-picture").handlers.on_key_down({ key: "a", keystroke: "a" }, cx);
  assert.equal(host.state.closed, host.state.props.overlay);
  assert.ok(!host.ran.some(([name]) => name === "terminal.send_key"));
});

test("a click anywhere after Escape leaves the clicked control in charge", async (t) => {
  const { large, cx, tick } = await escaping(t);
  large.at("docs-picture").handlers.on_mouse_down_out?.({}, cx);
  assert.equal(host.state.closed, host.state.props.overlay);
  tick(1500);
  assert.ok(!host.ran.some(([name]) => name === "pane.focus"));
});

test("a missing Escape release keeps the keys for at most 1.2 seconds", async (t) => {
  const { tick } = await escaping(t);
  tick(1200);
  assert.equal(host.state.closed, host.state.props.overlay);
});

for (const released of [true, false]) {
  test(`five seconds of Escape repeats stay with the picture, then close ${released ? "on release" : "even with no release"}`, async (t) => {
    const { tick, escape } = await escaping(t);
    for (let i = 0; i < 10; i++) {
      tick(500);
      escape("on_key_down", true);
    }
    if (released) escape("on_key_up");
    tick(released ? 199 : 1199);
    assert.notEqual(host.state.closed, host.state.props.overlay);
    tick(1);
    assert.equal(host.state.closed, host.state.props.overlay);
  });
}

test("a single picture keeps Escape on the way back to the page", async () => {
  const { docs, cx, at } = await enlarged();
  let stopped = 0;
  cx.stop_propagation = () => stopped++;
  const press = (is_held) => at("docs").handlers.on_key_down({ key: "escape", is_held }, cx);
  press(true);
  assert.ok(docs.zoomed);
  press(false);
  assert.ok(docs.leaving);
  press(false);
  assert.equal(stopped, 3);
});

test("the button on a pair enlarges both pictures over the window and Escape leaves the page in place", async () => {
  const page = await pair(),
    { docs, cx } = page;
  const enlarge = async (i) => {
    find(page.draw(), `enlarge-${KEY}|${i + 1}`).handlers.on_click({}, { ...cx, stop_propagation() {} });
    await settle();
    const large = await overlay(page);
    assert.match(text(large.at("zoomed")), /Before\s*a gray list.*After\s*a blue one/);
    assert.equal(findAll(large.at("zoomed-picture"), (n) => n.kind === "image").length, 2);
    large.docs.key({ key: "escape", keystroke: "escape" }, cx);
    assert.equal(large.docs.zoomed.phase, "back");
    large.docs.key({ key: "escape", keystroke: "escape" }, cx); // A second press doesn't wait for it.
    assert.equal(host.state.closed, host.state.props.overlay);
    assert.equal(docs.zoomed, null);
  };
  await enlarge(page.first + 1);
  page.press(0.5);
  page.drag(1);
  await page.letGo();
  assert.equal(docs.pairs.pressed, null, "dragging the line is no place to grow from later");
  await enlarge(page.first);
});

test("at an edge a pair's handle stays whole and can be taken hold of, and the covered side's name and words step back", async () => {
  const page = await pair(),
    part = (name) => page.at(`pair-${name}${page.key}`),
    wide = style(page.el(), "w") - 2;
  assert.equal(style(part("line-"), "opacity"), 1);
  page.press(0.5);
  page.drag(1);
  await page.letGo();
  const left = style(part("handle-"), "left");
  assert.ok(left > 0 && left + style(part("handle-"), "size") <= wide, `${left} of ${wide}`);
  assert.equal(style(part("line-"), "opacity"), 0);
  assert.deepEqual(
    [0, 1].map((side) => style(page.at(`pair-name-${page.key}-${side}`), "opacity")),
    [1, 0],
  );
  page.press((left + 6) / wide);
  assert.equal(page.line(), 100, "a press on the handle holds it where it is");
  page.drag((left + 6) / wide - 0.3);
  assert.equal(page.line(), 70);
});

test("a pair's right click names the side under the pointer", async () => {
  const page = await pair(),
    asked = [];
  page.docs.pictures.ask = (picture) => asked.push(picture.name);
  page.press(0.5);
  page.drag(0.7);
  await page.letGo();
  for (const share of [0.2, 0.9]) page.el().handlers["on_mouse_down right"](page.spot(share), page.cx);
  // In the press itself, as the page notes where a menu goes in that same one.
  assert.deepEqual(asked, ["Before", "After"]);
});

test("a pair's menu comes in on the page, not only in the pair's own view", async () => {
  const page = await pair(),
    { docs } = page,
    { menu } = docs.pictures,
    own = [];
  menu.handle.is_focused = () => false;
  page.cx.timer.after = (_ms, then) => void then(page.cx);
  // The pair's view has its own, which would draw only that.
  const cx = {
    ...page.cx,
    stop_propagation() {},
    notify: () => own.push("draw"),
    timer: { after: () => own.push("timer") },
  };
  page.el().handlers["on_mouse_down right"]({ ...page.spot(0.2), position: { x: 300, y: 300 } }, cx);
  assert.ok(menu.open, "open in the press itself, as the page notes there where it was");
  assert.equal(menu.up, false);
  await settle();
  await settle();
  assert.deepEqual([menu.up, own], [true, []]);
});

test("the handle takes its press over a comment under it, and holds the line where it is", async () => {
  const page = await pair(),
    handle = () => page.at(`pair-handle-${page.key}`);
  let stopped = 0;
  const press = () =>
    handle().handlers["on_mouse_down left"](
      { bounds: { x: 0, y: 0, width: 40, height: 40 }, local_position: { x: 30, y: 20 }, click_count: 1 },
      { ...page.cx, stop_propagation: () => stopped++ },
    );
  press();
  assert.deepEqual([page.line(), stopped], [50, 1]);
  page.drag(0.7);
  assert.ok(Math.abs(page.line() - 70) <= 2, `${page.line()}`);
});

test("a copy from a pair goes on when the pair's own view is gone", async () => {
  const page = await pair(),
    copied = [];
  page.docs.pictures.copy = (picture, cx) => copied.push(cx === page.cx);
  find(page.draw(), `copy-${KEY}|${page.first + 2}`).handlers.on_click({}, { ...page.cx, stop_propagation() {} });
  await settle();
  assert.deepEqual(copied, [false], "it isn't the pair's to run");
});

test("a click beside the handle opens the pair at its current split, a drag still moves it on the page", async () => {
  const page = await pair();
  page.press(0.5);
  page.drag(0.7);
  await page.letGo();
  // Both events can land in the same frame, before a redraw registers a window release.
  const { handlers } = page.el();
  handlers["on_mouse_down left"](page.spot(0.2), page.cx);
  handlers.on_window_mouse_up?.({}, page.cx);
  handlers.on_click({}, page.cx);
  await settle();
  const large = await overlay(page);
  assert.ok(large.at("pair-handle-zoomed"));
  assert.equal(large.docs.zoomed.pair.share, 0.7);
  assert.equal(page.line(), 70);
  const { groupAt } = await loadMod("tc-docs/groups.js"),
    doc = page.docs.doc();
  assert.equal(page.docs.groups.shown(doc, groupAt(doc, page.first)), page.first, "a comment is still on the before");
});

test("copy and pins follow the visible original, even when the after has half as many pixels", async () => {
  const page = await pair(),
    { cx } = page;
  page.press(0.8);
  await page.letGo();
  const { docs, at } = await overlay(page);
  const asked = [];
  docs.pictures.ask = (picture) => asked.push([picture.name, picture.path]);
  const press = (share, button) => {
    const stage = at("zoomed"),
      { left, wide } = docs.zoomed.split();
    const e = { click_count: 1, local_position: { x: left + wide * share, y: docs.zoomed.middle().y } };
    stage.handlers[`on_mouse_down ${button}`](e, cx);
    if (button === "left") stage.handlers["on_mouse_up left"](e, cx);
  };
  for (const share of [0.25, 0.75]) press(share, "right");
  assert.deepEqual(asked, [
    ["Before", "docs-images/old.png"],
    ["After", "docs-images/new.png"],
  ]);
  at("zoomed-comment").handlers.on_click({}, cx);
  for (const [x, src, width] of [
    [0.25, "old.png", 3840],
    [0.75, "new.png", 1920],
  ]) {
    press(x, "left");
    const {
      on: { spot },
      id,
    } = docs.comments.box;
    assert.deepEqual([spot.src, spot.file, spot.of[0]], [src, src, width]);
    assert.ok(Math.abs(spot.x - x * width) <= width / docs.zoomed.split().wide, "within one pixel of the screen");
    assert.ok(text(at("comment-box")).includes(x < 0.5 ? "On “Before”" : "On “After”"));
    docs.comments.input.set_value("Keep this");
    docs.comments.input.listeners.change({}, cx);
    at("comment-add").handlers.on_click({}, cx);
    assert.ok(at(`pin-${id}`));
    docs.zoomed.divide(x < 0.5 ? 0 : 1);
    assert.equal(at(`pin-${id}`), null);
    docs.zoomed.divide(0.5);
  }
});

test("a stroke belongs to the side where it started, and the other side keeps its own ink", async () => {
  const page = await pair(),
    { cx } = page;
  page.press(0.8);
  await page.letGo();
  const { docs, at } = await overlay(page);
  at("zoomed-draw").handlers.on_click({}, cx);
  const stage = (key, share) => {
    const { left, wide, top, high } = docs.zoomed.split();
    at("zoomed").handlers[key](
      {
        click_count: 1,
        pressed_button: "left",
        local_position: { x: left + share * wide, y: top + high * 0.3 },
      },
      cx,
    );
  };
  const draw = (from, to) => {
    stage("on_mouse_down left", from);
    stage("on_window_mouse_move", to);
    stage("on_mouse_up left", to);
    return docs.comments.box;
  };
  const first = draw(0.2, 0.6);
  assert.equal(first.on.spot.src, "old.png");
  const second = draw(0.7, 0.8);
  assert.notEqual(first.id, second.id);
  assert.equal(second.on.spot.src, "new.png");
  assert.deepEqual(second.on.spot.of, [1920, 1080]);
  assert.equal(second.on.spot.ink.length, 1);
  assert.ok(Math.abs(second.on.spot.ink[0][0] - 1344) < 1);
  assert.equal(draw(0.8, 0.9).on.spot.ink.length, 2);
  docs.unInk(cx);
  assert.equal(docs.comments.box.on.spot.ink.length, 1);
});

test("a comment pinned to the after isn't there where the before covers it", async () => {
  const page = await pair(),
    { docs } = page,
    { width, height } = SHAPES.new;
  docs.comments.pinsOn = (_doc, i) =>
    i === page.first + 1
      ? [{ id: "p", text: "Here", on: { spot: { x: width / 10, y: height / 2, of: [width, height] } } }]
      : [];
  const pin = () => find(page.draw(), "small-pin-p");
  assert.equal(pin(), null);
  page.press(0.5);
  page.drag(0.02);
  await page.letGo();
  assert.ok(pin());
});

test("words selected under a pair are a comment's like any other caption's", async () => {
  const page = await pair(),
    heard = [];
  const box = () => page.at(`image-${page.key}`).handlers,
    foot = () => page.at(`foot-pair-${page.key}`).handlers["on_mouse_down left"];
  // Herdr has the words hear a press before the box around them, and the box alone hears the click where it's let go on the picture.
  foot()({}, { ...page.cx, stop_propagation: () => assert.fail("the page hears it too") });
  box()["on_mouse_down left"]({}, page.cx);
  box().on_click({}, page.cx);
  const opened = () => host.ran.some(([name]) => name === "openOverlay");
  assert.ok(!opened(), "words selected up into the picture don't enlarge it");
  box()["on_mouse_down left"]({}, page.cx);
  box().on_click({}, page.cx);
  assert.ok(opened(), "a press on the picture still does");
  page.docs.selects =
    (_doc, piece) =>
    ({ range }) =>
      heard.push([piece, range]);
  const words = findAll(
    page.draw(),
    (n) =>
      /^a (gray list|blue one)$/.test((n.arg?.text ?? "").replaceAll("\u00a0", " ")) && n.handlers?.on_selection_change,
  );
  for (const el of words) el.handlers.on_selection_change({ text: "a", range: { start: 0, end: 1 } }, page.cx);
  // The side's name stands beside them, and the doc has it in front.
  assert.deepEqual(heard, [
    [page.first + 1, { start: "Before: ".length, end: "Before: a".length }],
    [page.first + 2, { start: "After: ".length, end: "After: a".length }],
  ]);
});

// Every piece's height, as the window says once it has drawn them. A group's pictures but the first have none.
async function laid(page, at) {
  const { groupAt } = await loadMod("tc-docs/groups.js"),
    { docs } = page,
    doc = docs.doc(),
    scroll = docs.scrolls.get(KEY);
  [null, ...doc.blocks].forEach((_b, i) => {
    const group = i ? groupAt(doc, i - 1) : null;
    docs.heights.set(`${KEY}|${i}`, group ? (group.first === i - 1 ? 500 : 0) : 100);
  });
  docs.heights.set(`${KEY}|whole`, 20);
  Object.assign(scroll, { viewport: 600, content: 5000 });
  docs.laidOut = KEY;
  if (at !== undefined) {
    docs.held = null;
    docs.glide.stop();
    scroll.offset = () => ({ x: 0, y: at });
  }
}
const NEW_FIRST = GROUP.replace("![From", "![New](alone.png)\n![From");

test("the button for a comment stays under the pointer as you go to another picture, and goes with it", async () => {
  const page = await gallery();
  page.hover(page.first);
  assert.ok(page.at(`comment-${page.first}`));
  await page.click(page.next);
  assert.ok(page.at(`comment-${page.first + 1}`), "and it's for the one that shows");
  page.hover(page.first, false);
  await page.click(page.prev);
  assert.equal(page.at(`comment-${page.first}`), null);
});

test("a new picture that doesn't show is one of the changes to step through, and that goes to it", async () => {
  const page = await gallery(),
    { docs, cx } = page,
    last = page.first + 2;
  await laid(page);
  const pieces = [];
  pieces[last] = [];
  docs.tintedIn = () => pieces;
  const { stops } = docs.changesAt(docs.doc());
  assert.deepEqual(
    stops.map(({ at }) => at),
    [last],
  );
  assert.equal(docs.placesOf(docs.doc(), pieces).length, 1, "and it's counted at the top");
  docs.goToChange(docs.doc(), stops[0], cx);
  assert.match(page.foot(), /A close look.*3 of 3/);
});

test("a picture put before the one you look at moves neither it nor the page, whether you pressed an arrow or not", async () => {
  const { seatOf } = await loadMod("tc-docs/groups.js");
  for (const press of [false, true]) {
    const page = await gallery(),
      { docs } = page;
    if (press) await page.click(page.next);
    await laid(page);
    const top = docs.tops(docs.doc())[page.first + 1];
    await laid(page, top);
    await page.save(NEW_FIRST);
    page.know();
    assert.match(page.foot(), press ? /The tower.*3 of 4/ : /From the road.*2 of 4/);
    const { held } = docs;
    assert.equal(held.piece - 1, seatOf(docs.doc(), held.piece - 1));
    await laid(page);
    assert.equal(docs.heldAt(docs.doc(), held).top, top);
  }
});

test("words being written on a picture stay where they are when the one before it is taken out", async () => {
  const page = await gallery(),
    { docs } = page;
  await page.click(`group-to-${page.key}-2`);
  docs.comments.open(docs.doc(), page.first + 2);
  docs.comments.focused = true;
  page.type("Too dark");
  await laid(page);
  const top = docs.tops(docs.doc())[page.first + 1];
  await laid(page, top);
  await page.save(GROUP.replace("![From the road](wide.png)\n", ""));
  const { held } = docs;
  await laid(page);
  assert.equal(docs.heldAt(docs.doc(), held).top, top);
});

test("words being written stay where they are through two saves before the page is drawn again", async () => {
  const page = await gallery(),
    { docs } = page,
    at = () => page.part("Words under it");
  docs.comments.open(docs.doc(), at());
  docs.comments.focused = true;
  page.type("Too dark");
  await laid(page);
  const top = docs.tops(docs.doc())[at() + 1];
  await laid(page, top);
  const once = GROUP.replace("## One\n", "One more.\n\nAnd another.\n\n## One\n");
  await page.save(once);
  await page.save(`${once}\nAnd an end.\n`);
  assert.equal(docs.held.piece - 1, at());
});

test("words being written are held where they are after their part was taken out and put back", async () => {
  const page = await gallery(),
    { docs } = page,
    at = () => page.part("Words under it");
  docs.comments.open(docs.doc(), at());
  docs.comments.focused = true;
  page.type("Too dark");
  await laid(page);
  await laid(page, docs.tops(docs.doc())[at() + 1]);
  await page.save(GROUP.replace("Words under it.\n\n", ""));
  await page.save(GROUP);
  assert.equal(docs.held.piece - 1, at());
});

test("two groups with the same picture in both each stay on their own", async () => {
  const page = await gallery(GROUP.replace("![By itself](alone.png)", "![Alone](alone.png)\n![Again](wide.png)")),
    second = page.docs.doc().blocks.findIndex((b) => b.alt === "Alone"),
    foot = () => text(page.at(`foot-${KEY}|${second}`));
  assert.match(foot(), /1 of 2/);
  await page.click(page.next);
  await page.click(`group-next-${KEY}|${second}`);
  assert.match(foot(), /2 of 2/);
  assert.match(page.foot(), /The tower.*2 of 3/);
});

test("the room is as tall as the wide ones need, so a small or flat one never shrinks a large one", async () => {
  const { roomOf } = await loadMod("tc-docs/groups.js"),
    across = { column: 720, reach: 200, past: 200, height: 900 },
    high = (...sizes) =>
      roomOf(
        sizes.map(([width, height]) => ({ width, height })),
        across,
      ).high;
  const alone = high([1600, 900]);
  assert.equal(high([1600, 900], [1200, 100]), alone);
  assert.equal(high([1600, 900], [1400, 40], [1400, 40]), alone);
  assert.ok(high([1600, 900], [900, 2400]) <= 1.26 * alone);
});

test("Next goes to a changed picture that doesn't show before one further down", async () => {
  const page = await gallery(),
    { docs } = page,
    last = page.first + 2,
    pieces = [];
  await laid(page);
  await laid(page, docs.tops(docs.doc())[page.first + 1] - 20);
  pieces[last] = [];
  pieces[page.part("Words under it") + 1] = [];
  docs.tintedIn = () => pieces;
  const next = () => {
    const now = docs.changesAt(docs.doc());
    return now.stops[now.next]?.at;
  };
  assert.equal(next(), last);
  docs.groups.show(docs.doc(), last);
  assert.notEqual(next(), last, "seen now");
});

test("the blue of a picture deepens under its comment button, whichever of the group shows", async () => {
  const page = await gallery(),
    t = { motion: { has: () => true } };
  page.hover(page.first);
  await page.click(page.next);
  assert.ok(page.docs.comments.marks(t, page.first + 1, page.first));
  assert.ok(!page.docs.comments.marks(t, page.first + 4, page.first + 4));
});

test("the pictures that don't show are still read after the docs were looked at again halfway", async () => {
  const page = await gallery(),
    { docs } = page,
    id = (name) => `${KEY}|${name}.png`;
  docs.images.set(id("tall"), { loading: true, hash: docs.doc().hash, reading: true });
  docs.images.delete(id("small"));
  docs.lookAgain(id("tall"));
  const areRead = () =>
    [id("tall"), id("small")].every((one) => docs.images.has(one) && !docs.images.get(one)?.loading);
  // They're read in as many turns as a busy computer takes.
  for (const waits = patience(); !areRead() && waits();) {
    page.draw();
    await settle();
  }
  assert.ok(areRead());
});

test("a video plays through a save of its doc, and stops when you go to another", async () => {
  const VIDEO = "# Walk\n\nWords.\n\n![A walk](walk.mp4)\n\nMore words.\n",
    page = await open({ body: VIDEO }),
    { docs, cx } = page,
    list = host.state.exec;
  let asked = 0;
  host.state.exec = async (program, args, ...more) => {
    if (!args?.some((one) => `${one}`.endsWith("clip.mjs"))) return list(program, args, ...more);
    asked++;
    const said = { name: "walk.jpg", seconds: 8, width: 1280, height: 720, sound: true };
    return args.includes("first") ? { code: 0, stdout: JSON.stringify(said), stderr: "" } : new Promise(() => {});
  };
  docs.images.clear();
  const plays = () => findAll(page.draw(), (el) => `${el.elementId ?? ""}`.startsWith("clip-play-"));
  // Its first frame is asked for and drawn in as many turns as a busy computer takes.
  for (const waits = patience(); !plays().length && waits();) await settle();
  assert.ok(asked, "the first frame was asked for");
  const play = plays();
  assert.equal(play.length, 1);
  play[0].handlers.on_click({}, cx);
  const { now } = docs.clips;
  assert.ok(now);
  await page.save(VIDEO.replace("Words.", "Other words.\n\nAnd more."));
  page.draw();
  assert.equal(docs.clips.now, now);
  docs.show("~/.claude/plans/other.md", cx);
  assert.equal(docs.clips.now, null);
});

// ---- a send that was cut off, and what's sent after it

const NEW = "~/docs/new/plan.md",
  saysIn = (args) => args[2].match(/(One|Two|Three)\./g).join("");
// A page whose waits take a turn each, with `then` run each second of `n`.
const waits = (page) => {
  page.cx.sleep = () => new Promise((done) => setImmediate(done));
};
const seconds = async (t, pages, n, step = 1000) => {
  for (let i = 0; i < n; i++) {
    t.mock.timers.tick(step);
    for (const { docs } of pages) docs.answers.renew();
    for (let k = 0; k < 6; k++) await settle();
  }
};
// The first comment on its way as a page that didn't know its own pane yet left it, `more` being what else is kept with it.
async function leftGoing(t, by = "", more = {}) {
  const { wayOf } = await loadMod("../shared/doc-comments.js"),
    way = wayOf(kept().list[0]),
    answers = host.state.shared["tc.docs.answers"];
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 1000 });
  const at = Date.now();
  host.state.shared["tc.docs.answers"] = {
    [KEY]: {
      ...answers[KEY],
      sending: at,
      sendId: `page-${at}-0.5@${by}`,
      goes: { [way]: at },
      went: {},
      goesTo: { address: "t14", name: "hq", chat: "90001 a" },
      words: "the message",
      ...more,
    },
  };
  t.mock.timers.tick(1000);
}
const moves = (page) => {
  const { length } = page.files["plan.md"];
  host.state.exec = async () => ({
    code: 0,
    stdout: `${Date.now()} ${length} /fake/home/docs/new/plan.md`,
    stderr: "",
  });
  return page.docs.load(page.cx);
};
// The page after a reload, once it has had `n` seconds to finish what the one before was sending.
async function reloads(t, key, n, picture) {
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    docs = new Docs(),
    cx = context([]),
    told = [];
  waits({ cx });
  docs.init(null, cx);
  await settle();
  Object.assign(docs, { me: "p9", width: 1400 });
  docs.answers.tellLost = (_doc, says) => told.push(says);
  if (picture) closeUpsFor(docs, picture);
  docs.show(key, cx);
  docs.answers.made = Date.now();
  docs.answers.resume(docs.docs, cx);
  await seconds(t, [{ docs }], n);
  return { docs, told };
}

for (const fails of ["is refused", "may have arrived"])
  test(`of two Sends behind one that was cut off, the last goes once, also where it ${fails}`, async (t) => {
    const page = await open(),
      went = [];
    waits(page);
    await page.write("First", "One.");
    await leftGoing(t);
    let has = "yes";
    host.state.boxes = () => "empty";
    host.state.arrived = () => has;
    host.state.hc = async (args) => {
      if (args[0] !== "send") return { code: 0, stdout: "" };
      went.push(saysIn(args));
      if (went.at(-1) !== "Three.") return { code: 0, stdout: "", stderr: "" };
      if (fails === "is refused") return { code: 1, stdout: "", stderr: "it is busy" };
      has = "unknown";
      t.mock.timers.tick(41_000);
      throw new Error("timeout");
    };
    for (const [part, words] of [
      ["First", "Two."],
      ["Second", "Three."],
    ]) {
      await page.write(part, words);
      page.docs.answers.send(page.docs.doc(), page.cx);
      await seconds(t, [page], 2);
    }
    await seconds(t, [page], 120);
    assert.deepEqual(went, ["Two.", "Three."]);
    assert.ok(page.docs.answers.failedOn(page.docs.doc()));
  });

test("where nobody can tell whether a cut-off one arrived, only that one comes back, and those behind it go", async (t) => {
  const page = await open(),
    went = [],
    told = [];
  waits(page);
  await page.write("First", "One.");
  await leftGoing(t);
  host.state.boxes = () => "empty";
  host.state.arrived = () => "unknown";
  host.state.hc = async (args) => {
    if (args[0] === "send") went.push(saysIn(args));
    return { code: 0, stdout: "", stderr: "" };
  };
  page.docs.answers.tellLost = (_doc, says) => told.push(says);
  for (const [part, words] of [
    ["First", "Two."],
    ["Second", "Three."],
  ]) {
    await page.write(part, words);
    page.docs.answers.send(page.docs.doc(), page.cx);
    await seconds(t, [page], 2);
  }
  await seconds(t, [page], 120);
  assert.deepEqual(went, ["Two.", "Three."]);
  assert.equal(told.length, 1);
  assert.match(told[0], /may have this already/);
  const { lost } = host.state.shared["tc.docs.answers"][KEY];
  assert.deepEqual(
    Object.entries(lost).map(([way, { maybe }]) => [way.split(" ")[1], maybe]),
    [["One.", true]],
  );
});

test("a Send that waits as the computer sleeps doesn't take over the one it waits for", async (t) => {
  const went = [],
    lands = Promise.withResolvers(),
    done = { code: 0, stdout: "", stderr: "" };
  const one = await open({
      hc: (args) => (args[0] !== "send" ? Promise.resolve(done) : went.push(saysIn(args)) === 1 ? lands.promise : done),
    }),
    two = await one.page();
  [one, two].forEach(waits);
  host.state.boxes = () => "empty";
  host.state.arrived = () => "no";
  const send = async (page, part, words) => {
    await page.write(part, words);
    page.docs.answers.send(page.docs.doc(), page.cx);
    for (let k = 0; k < 20; k++) await settle();
  };
  await send(two, "First", "One.");
  await send(one, "Second", "Two.");
  assert.deepEqual(went, ["One."]);
  // It wakes, and the page that waits looks before the one that sends has said it's still at it, which takes a moment.
  const said = Promise.withResolvers();
  one.cx.sleep = (ms) => (ms < 1000 ? settle() : said.promise);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 700_000 });
  for (let k = 0; k < 12; k++) await settle();
  for (const { docs } of [two, one]) docs.answers.renew();
  said.resolve();
  for (let k = 0; k < 60; k++) await settle();
  lands.resolve(done);
  for (let k = 0; k < 90; k++) await settle();
  assert.deepEqual(went, ["One.", "Two."]);
});

for (const [has, then] of [
  ["no", ["One.", "Two."]],
  ["yes", ["Two."]],
])
  test(`comments cut off as their doc moved still go, where the session says ${has} to having the first`, async (t) => {
    const page = await open({ hc: () => new Promise(() => {}) });
    page.docs.me = "p9";
    waits(page);
    await page.write("First", "One.");
    await page.click("answers-send");
    for (let k = 0; k < 9; k++) await settle();
    await page.write("Second", "Two.");
    page.docs.answers.send(page.docs.doc(), page.cx);
    for (let k = 0; k < 9; k++) await settle();
    await moves(page);
    page.cx.sleep = () => new Promise(() => {}); // It's gone.
    const went = [];
    host.state.arrived = () => has;
    host.state.hc = async (args) => {
      if (args[0] === "send") went.push(saysIn(args));
      return { code: 0, stdout: "", stderr: "" };
    };
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 5000 });
    const { told } = await reloads(t, NEW, 700);
    assert.deepEqual([went, told], [then, []]);
    assert.ok(host.state.shared["tc.docs.comments"][NEW].list.every(({ sent }) => sent));
  });

// The Docs part in the sidebar, which looks each second, and a wait that lasts as long as it says.
const looksOn = async (t, pages, row, n) => {
    for (let i = 0; i < n; i++) {
      await seconds(t, [...pages, { docs: { answers: { renew: () => row.docs.finishes?.renew() } } }], 1);
      row.docs.bringBack(row.cx);
      await settle();
    }
  },
  clocked = (page) => {
    page.cx.sleep = async (ms) => {
      const until = Date.now() + ms;
      do await settle();
      while (Date.now() < until);
      if (page.isClosed) await new Promise(() => {}); // Nothing goes on in it.
    };
  };

for (const has of ["yes", "no"])
  test(`a Send behind one of a page that's gone goes once as the row finishes that, also where it's refused, and the session says ${has}`, async (t) => {
    const page = await open(),
      row = await page.page(),
      went = [];
    [page, row].forEach(clocked);
    await page.write("First", "One.");
    await leftGoing(t);
    host.state.boxes = () => "empty";
    host.state.arrived = () => has;
    host.state.hc = async (args) => {
      if (args[0] === "send") went.push(saysIn(args));
      const isRefused = args[0] === "send" && went.at(-1) === "Two.";
      return isRefused ? { code: 1, stdout: "", stderr: "it is busy" } : { code: 0, stdout: "", stderr: "" };
    };
    await page.write("Second", "Two.");
    page.docs.answers.send(page.docs.doc(), page.cx);
    await looksOn(t, [page], row, 160);
    assert.deepEqual(went, has === "yes" ? ["Two."] : ["One.", "Two."]);
  });

test("a Send that finds one of a page that's gone is on its way for every page from the press, and goes once", async (t) => {
  const page = await open(),
    two = await page.page(),
    row = await page.page(),
    went = [];
  [page, two, row].forEach(clocked);
  await page.write("First", "One.");
  await leftGoing(t);
  host.state.boxes = () => "empty";
  host.state.arrived = () => "yes";
  host.state.hc = async (args) => {
    if (args[0] === "send") went.push(saysIn(args));
    return { code: 0, stdout: "", stderr: "" };
  };
  await page.write("Second", "Two.");
  await seconds(t, [page, two], 60);
  page.docs.answers.send(page.docs.doc(), page.cx);
  await looksOn(t, [page, two], row, 1);
  two.docs.answers.send(two.docs.doc(), two.cx);
  await looksOn(t, [page, two], row, 90);
  assert.deepEqual(went, ["Two."]);
});

test("a Send that another page took over, as the computer slept, doesn't go from its own page too", async (t) => {
  const page = await open(),
    row = await page.page(),
    went = [];
  [page, row].forEach(clocked);
  await page.write("First", "One.");
  await leftGoing(t);
  host.state.boxes = () => "empty";
  host.state.arrived = () => "yes";
  host.state.hc = async (args) => {
    if (args[0] === "send") went.push(saysIn(args));
    return { code: went.length > 1 ? 0 : 1, stdout: "", stderr: "it is busy" };
  };
  await page.write("Second", "Two.");
  page.docs.answers.send(page.docs.doc(), page.cx);
  const { sleep } = page.cx;
  page.cx.sleep = async (ms) => {
    await sleep(ms);
    while (!went.length) await settle(); // It hears nothing until the part in the sidebar has sent it, and it came back.
  };
  await looksOn(t, [], row, 200);
  assert.deepEqual(went, ["Two."]);
});

const lets = async (t, going) => {
    let isDone = false;
    going.then(() => (isDone = true));
    for (let i = 0; i < 400 && !isDone; i++) {
      t.mock.timers.tick(10);
      await settle();
    }
    assert.ok(isDone);
  },
  // A page that loads now, on a clock that runs, as the one in `pane`.
  loadsIn = async (t, pane, key = KEY) => {
    const { default: Docs } = await loadMod("tc-docs/main.js"),
      docs = new Docs(),
      cx = context([]);
    clocked({ cx });
    docs.init(null, cx);
    await seconds(t, [], 5, 30);
    Object.assign(docs, { me: pane, width: 1400 });
    docs.show(key, cx);
    docs.answers.made = Date.now();
    return { docs, cx };
  };

for (const then of ["the doc moves back", "both pages reload"])
  test(`a Send pressed where the page still has the old place of its doc goes once, also as ${then}`, async (t) => {
    const page = await open(),
      two = await page.page(),
      went = [],
      first = Promise.withResolvers(),
      done = { code: 0, stdout: "", stderr: "" };
    Object.assign(page.docs, { me: "p1" });
    Object.assign(two.docs, { me: "p2" });
    await page.write("First", "One.");
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 1000 });
    [page, two].forEach(clocked);
    host.state.boxes = () => "empty";
    host.state.arrived = () => "yes";
    host.state.hc = async (args) => {
      if (args[0] !== "send") return done;
      went.push(saysIn(args));
      return went.length > 1 ? done : first.promise;
    };
    page.docs.answers.send(page.docs.doc(), page.cx);
    await seconds(t, [page, two], 2);
    await two.write("Second", "Two.");
    const old = two.docs.doc(),
      was = host.state.exec;
    await lets(t, moves(page));
    two.docs.answers.send(old, two.cx);
    await seconds(t, [page, two], 2);
    if (then === "the doc moves back") {
      host.state.exec = was;
      await lets(t, page.docs.load(page.cx));
      first.resolve(done);
      await seconds(t, [page, two], 100);
    } else {
      for (const { cx } of [page, two]) cx.sleep = () => new Promise(() => {});
      const pages = [await loadsIn(t, "p1", NEW), await loadsIn(t, "p2", NEW)],
        row = await loadsIn(t, null, NEW);
      for (let i = 0; i < 100; i++) {
        for (const { docs, cx } of pages) docs.answers.resume(docs.docs, cx);
        await looksOn(t, pages, row, 1);
      }
    }
    assert.deepEqual(went, ["One.", "Two."]);
  });

test("a send that the part in the sidebar looks up isn't taken up by its own page too, as that loads meanwhile", async (t) => {
  const page = await open(),
    row = await page.page(),
    went = [];
  [page, row].forEach(clocked);
  await page.write("First", "One.");
  await leftGoing(t, "p1");
  page.cx.sleep = () => new Promise(() => {});
  const began = Date.now();
  // Its session's box has a draft in it for a while, so nothing goes yet.
  host.state.boxes = () => (Date.now() - began < 170_000 ? "draft" : "empty");
  host.state.arrived = () => "no";
  host.state.hc = async (args) => {
    if (args[0] === "send") went.push(saysIn(args));
    return { code: 0, stdout: "", stderr: "" };
  };
  await looksOn(t, [], row, 61);
  const mine = await loadsIn(t, "p1");
  for (let i = 0; i < 300; i++) {
    mine.docs.answers.resume(mine.docs.docs, mine.cx);
    await looksOn(t, [mine], row, 1);
  }
  assert.deepEqual(went, ["One."]);
});

test("one that may have arrived stays when a Send pressed before anyone could tell comes to its turn", async (t) => {
  const page = await open(),
    went = [],
    told = [];
  clocked(page);
  await page.write("First", "One.");
  await leftGoing(t);
  t.mock.timers.tick(600_000);
  host.state.boxes = () => "empty";
  host.state.arrived = () => "unknown";
  host.state.hc = async (args) => {
    if (args[0] === "send") went.push(saysIn(args));
    return { code: 0, stdout: "", stderr: "" };
  };
  page.docs.answers.tellLost = (_doc, says) => told.push(says);
  page.docs.answers.send(page.docs.doc(), page.cx);
  await seconds(t, [page], 30);
  assert.deepEqual([went, told.length], [[], 1], "with nothing else to send");
  assert.equal(page.docs.answers.told, null);
  assert.match(page.docs.answers.failedOn(page.docs.doc()), /^HQ may have this already/);
  await page.write("Second", "Two.");
  page.docs.answers.send(page.docs.doc(), page.cx);
  await seconds(t, [page], 30);
  assert.deepEqual(
    went.map((says) => [...says.matchAll(/One|Two/g)].map(String).sort().join()),
    ["One,Two"],
    "and goes with the next press, once you were told",
  );
});

test("a Send from the Inbox that waits takes nothing that was sent from Docs after it was pressed", async (t) => {
  const page = await open(),
    { Answering } = await loadMod("tc-side/answering.js"),
    side = new Answering(() => []),
    cx = context([]),
    went = [],
    first = Promise.withResolvers(),
    done = { code: 0, stdout: "", stderr: "" };
  await page.write("First", "One.");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 1000 });
  [page, { cx }].forEach(clocked);
  host.state.boxes = () => "empty";
  host.state.arrived = () => "unknown";
  host.state.hc = async (args) => {
    if (args[0] !== "send") return done;
    went.push(saysIn(args));
    if (went.length === 1) return first.promise;
    if (went.length > 2) return done;
    t.mock.timers.tick(41_000);
    throw new Error("timeout"); // It may have arrived.
  };
  page.docs.answers.send(page.docs.doc(), page.cx);
  await seconds(t, [page], 2);
  await page.write("Second", "Two.");
  host.state.shared["tc.docs.commented"] = [
    { key: KEY, path: `${DIR}/plan.md`, title: "Plan", to: { address: "t14", name: "hq" } },
  ];
  const [talk] = side.commented();
  assert.equal(talk.list.length, 1, "the one Docs has on its way isn't in it");
  side.sendComments(talk, cx);
  await seconds(t, [page], 2);
  await page.write("One", "Three.");
  page.docs.answers.send(page.docs.doc(), page.cx);
  await seconds(t, [page], 1);
  first.resolve(done);
  for (let i = 0; i < 100; i++) {
    side.renew();
    await seconds(t, [page], 1);
  }
  assert.equal(went.length, 2, went.join(" | "));
});

test("a comment on a picture that the version before this one was sending is finished too, and so is what it said of one", async (t) => {
  const page = await open();
  await page.write("First", "One.");
  const [one] = kept().list,
    old = `${one.id} One.`,
    spot = { x: 1, y: 2, of: [100, 100], src: "a.png", file: "a.png" };
  host.state.shared["tc.docs.comments"] = {
    [KEY]: { list: [{ ...one, on: { ...one.on, spot } }], drafts: [], gone: [] },
  };
  const { [KEY]: answers } = host.state.shared["tc.docs.answers"];
  host.state.shared["tc.docs.answers"] = { [KEY]: { ...answers, lost: { [old]: { to: "HQ", maybe: true } } } };
  const again = await reloads(t, KEY, 0);
  assert.match(again.docs.answers.failedOn(again.docs.doc()), /may have this already/);
  // Also of one in a box you closed, which goes with a Send from the Inbox.
  const { list } = kept();
  host.state.shared["tc.docs.comments"] = {
    [KEY]: { list: [], drafts: list.map((c) => ({ ...c, shut: true })), gone: [] },
  };
  host.state.shared["tc.docs.answers"][KEY] = { ...answers, lost: { [old]: { to: "HQ", maybe: true } } };
  const closed = await reloads(t, KEY, 0);
  assert.match(closed.docs.answers.failedOn(closed.docs.doc()), /may have this already/);
  host.state.shared["tc.docs.comments"] = { [KEY]: { list, drafts: [], gone: [] } };

  const went = [],
    since = { [old]: Date.now() };
  await leftGoing(t, "p9", {
    lost: null,
    goes: since,
    next: { at: Date.now(), goes: since, went: {}, chat: "90001 a" },
  });
  host.state.arrived = () => "no";
  host.state.hc = async (args) => {
    if (args[0] === "send") went.push(saysIn(args));
    return { code: 0, stdout: "", stderr: "" };
  };
  await reloads(t, KEY, 700, spot.file);
  assert.deepEqual(went, ["One."]);
  assert.ok(kept().list.find((c) => c.id === one.id)?.sent);
});

// What HQ does with each message, by turns, and what came: `how` is "takes", "is busy", "hangs" or "times out".
const hears = (t, went, ...how) => {
  host.state.boxes = () => "empty";
  host.state.hc = async (args) => {
    if (args[0] !== "send") return { code: 0, stdout: "", stderr: "" };
    went.push([...saysIn(args).matchAll(/One|Two/g)].map(String).sort().join());
    const does = how.length > 1 ? how.shift() : how[0];
    if (does === "hangs") return new Promise(() => {});
    if (does === "times out") {
      t.mock.timers.tick(41_000);
      throw new Error("timeout");
    }
    return does === "is busy" ? { code: 1, stdout: "", stderr: "it is busy" } : { code: 0, stdout: "", stderr: "" };
  };
};

test("a Send that waited in a page you closed leaves out one that may have arrived, unless you had been told by then", async (t) => {
  for (const wasTold of [false, true]) {
    const page = await open(),
      row = await page.page(),
      went = [];
    [page, row].forEach(clocked);
    await page.write("First", "One.");
    await leftGoing(t, "p1");
    t.mock.timers.tick(600_000);
    hears(t, went, "takes");
    host.state.arrived = () => "unknown";
    if (wasTold) {
      await looksOn(t, [], row, 5);
      host.state.shared["tc.docs.answers"][KEY] = {
        ...host.state.shared["tc.docs.answers"][KEY],
        sending: Date.now(), // Something else of the doc is on its way for a while, so this one waits.
        sendId: "side-1",
        goes: { other: Date.now() },
      };
    }
    page.docs.answers.send(page.docs.doc(), page.cx);
    await seconds(t, [page], 2);
    page.isClosed = true;
    await looksOn(t, [], row, 200);
    assert.deepEqual(went, wasTold ? ["One"] : [], wasTold ? "told first" : "told after");
    t.mock.timers.reset();
  }
});

test("one that didn't go once and may have arrived the next time says that, and only a press after it sends it", async (t) => {
  const page = await open(),
    row = await page.page(),
    went = [];
  [page, row].forEach(clocked);
  await page.write("First", "One.");
  await leftGoing(t, "p1");
  hears(t, went, "is busy", "hangs", "takes");
  host.state.arrived = () => "no";
  await looksOn(t, [], row, 100);
  assert.match(page.docs.answers.failedOn(page.docs.doc()), /^Couldn't send to HQ/);
  host.state.arrived = () => "unknown";
  page.docs.answers.send(page.docs.doc(), page.cx);
  await seconds(t, [page], 3);
  page.isClosed = true;
  await looksOn(t, [], row, 150);
  const next = await page.page();
  clocked(next);
  assert.match(next.docs.answers.failedOn(next.docs.doc()), /^HQ may have this already/);
  assert.deepEqual(went, ["One", "One"]);
  next.docs.answers.send(next.docs.doc(), next.cx);
  await seconds(t, [next], 5);
  assert.deepEqual(went, ["One", "One", "One"]);
  assert.equal(next.docs.answers.failedOn(next.docs.doc()), null);
});

test("one that may have arrived is still said where the rest of its Send didn't go", async (t) => {
  const page = await open(),
    went = [];
  clocked(page);
  await page.write("First", "One.");
  await leftGoing(t, "p1");
  t.mock.timers.tick(600_000);
  await page.write("Second", "Two.");
  hears(t, went, "is busy", "takes");
  host.state.arrived = () => "unknown";
  page.docs.answers.send(page.docs.doc(), page.cx);
  await seconds(t, [page], 30);
  assert.deepEqual(went, ["Two"]);
  assert.match(
    page.docs.answers.failedOn(page.docs.doc()),
    /^HQ may have this already: .+\. Look there before you send again\. Couldn't send to HQ: it is busy\. Your comments are still here\.$/,
  );
});

test("a Send that took too long is said to every page, and none that waited sends it again", async (t) => {
  const page = await open(),
    two = await page.page(),
    went = [];
  [page, two].forEach(clocked);
  await page.write("First", "One.");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 1000 });
  hears(t, went, "times out", "takes");
  host.state.arrived = () => "unknown";
  page.docs.answers.send(page.docs.doc(), page.cx);
  await seconds(t, [page, two], 200);
  for (const { docs } of [page, two])
    assert.match(docs.answers.failedOn(docs.doc()), /^HQ may have this already: sending took too long/);
  assert.deepEqual(went, ["One"]);
});

test("one the Inbox was sending as the sidebar reloaded isn't sent again once Docs sent it, and nobody can tell whether that arrived", async (t) => {
  const page = await open(),
    { Answering } = await loadMod("tc-side/answering.js"),
    side = new Answering(() => []),
    cx = context([]),
    went = [],
    first = Promise.withResolvers();
  await page.write("First", "One.");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 1000 });
  [page, { cx }].forEach(clocked);
  hears(t, went, "times out", "takes");
  const { hc } = host.state;
  host.state.hc = (args) => (args[0] === "send" && !went.length ? (went.push("One"), first.promise) : hc(args));
  host.state.arrived = () => "unknown";
  page.docs.answers.send(page.docs.doc(), page.cx);
  await seconds(t, [page], 2);
  await page.write("Second", "Two.");
  const to = { address: "t14", name: "hq" },
    { key, path, title } = page.docs.doc();
  host.state.shared["tc.docs.commented"] = [{ key, path, title, to }];
  side.sendComments({ key, list: [kept().list[1]], to, at: Date.now() }, cx); // As `takeUp` there does.
  await seconds(t, [page], 2);
  page.docs.answers.send(page.docs.doc(), page.cx);
  await seconds(t, [page], 1);
  first.resolve({ code: 0, stdout: "", stderr: "" });
  for (let i = 0; i < 100; i++) {
    side.renew();
    await seconds(t, [page], 1);
  }
  assert.deepEqual(went, ["One", "Two"]);
});

test("the place a doc was moved from says nothing of a send that's looked up in the new one", async (t) => {
  const page = await open(),
    row = await page.page(),
    went = [];
  [page, row].forEach(clocked);
  await page.write("First", "One.");
  await leftGoing(t, "p1");
  hears(t, went, "takes");
  host.state.arrived = () => "yes";
  await lets(t, moves(page));
  await lets(t, row.docs.load(row.cx));
  await looksOn(t, [], row, 200);
  const all = host.state.shared["tc.docs.answers"];
  assert.equal(Object.keys(all).length, 2);
  assert.deepEqual(
    Object.values(all).map(({ lost }) => Object.keys(lost ?? {}).length),
    [0, 0],
  );
  assert.deepEqual(went, []);
});

// Herdr stops a draw that takes over 50 ms wherever it is, and then draws again. What you typed is in none of what it had done by then.
test("wherever a draw is stopped, a comment, one you're still writing, a pick and its note are all there in the next one", async () => {
  const page = await open({ body: ASKS }),
    { docs, draw, at } = page,
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    [q, later] = questionsIn(docs.doc());
  await page.write("Why we", "Say more.");
  await page.click(`choice-${q.key}-b`);
  draw();
  const { input: note } = docs.answers.notes.get(`${KEY}|${later.key}`);
  note.set_value("But later");
  note.listeners.change({}, page.cx);
  const i = page.part("Which way");
  page.hover(i);
  await page.click(`comment-${i}`);
  page.type("Is there a th");
  const all = () => ({
    shared: Object.fromEntries(
      ["tc.docs.comments", "tc.docs.answers"].map((key) => [key, structuredClone(host.state.shared[key])]),
    ),
    shown: text(at(`float-${KEY}-in`)),
    first: /Say more\./.test(text(draw())),
    box: docs.comments.input.value(),
    isOpen: Boolean(at("comment-add")),
    note: docs.answers.notes.get(`${KEY}|${later.key}`).input.value(),
  });
  draw();
  const was = all();
  assert.deepEqual([was.first, was.box, was.isOpen, was.note], [true, "Is there a th", true, "But later"]);
  // Each call of the page, its comments and its answers is a place to stop at.
  let calls = 0,
    stop = Infinity;
  const owners = [docs, docs.comments, docs.answers];
  for (const one of owners)
    for (let its = Object.getPrototypeOf(one); its && its !== Object.prototype; its = Object.getPrototypeOf(its))
      for (const [name, { value }] of Object.entries(Object.getOwnPropertyDescriptors(its))) {
        if (typeof value !== "function" || name === "constructor" || Object.hasOwn(one, name)) continue;
        one[name] = function (...args) {
          if (++calls === stop) throw new Error("interrupted");
          return value.apply(this, args);
        };
      }
  draw();
  const many = calls;
  assert.ok(many > 200, `${many} places`);
  let stopped = 0;
  for (let nth = 1; nth <= many; nth += Math.ceil(many / 75)) {
    calls = 0;
    stop = nth;
    try {
      draw();
    } catch {
      stopped++;
    }
    stop = Infinity;
    await settle();
    assert.deepEqual(all(), was, `stopped at call ${nth} of ${many}`);
  }
  assert.ok(stopped > 30, `${stopped} were stopped`);
  page.type("Is there a third?");
  assert.equal(docs.comments.input.value(), "Is there a third?");
  await page.click("comment-add");
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Say more.", "Is there a third?"],
  );
});
