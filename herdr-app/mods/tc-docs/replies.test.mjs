// What a session answers under your comment, and what you answer back: it gets there by the command its message carries, nothing of it is lost,
// and what you're typing meanwhile stays as it is, where it is.

import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, host, kids, loadMod, style, text } from "../../test/fake-host.mjs";
import { ASKS, HQ, KEY, NAV, PLAN, kept, open, settle } from "../../test/doc-page.mjs";

const { setStill } = await import("../../shared/motion.js"); // The one the page has.
const { WHOLE } = await loadMod("tc-docs/comment-store.js");
const threads = () => host.state.shared["tc.docs.threads"] ?? {},
  idOf = (words) => kept().list.find((c) => c.text === words).id,
  said = (id) => (threads()[id]?.replies ?? []).map(({ by, text }) => [by.name, text]),
  // The command a message says to run, for the comment with these words in it.
  commandIn = (message, words, reply) => {
    const id = message
      .split(/\n\n/)
      .find((part) => part.startsWith("Comment") && part.includes(words))
      .match(/\(([^)\s]+)\)/)[1];
    return `${/herdr-app do 'tc-docs\.(reply=\S+) <your answer>'/.exec(message)[1].replace("<id>", id)} ${reply}`;
  };
// A comment that was sent, and what its session said to it.
async function answered(reply = "It's the main one.", from = {}) {
  const page = await open(from);
  await page.write("First", "Why first?");
  await page.click("answers-send");
  const id = idOf("Why first?"),
    says = (words, of = "Why first?") => page.says(commandIn(page.sent[0][2], of, words)),
    card = () => text(page.at(`comment-card-${id}`)).replace(/\s+/g, " ");
  if (reply) await says(reply);
  return { ...page, id, card, answer: says };
}

test("the time stays beside the reply's name and the dot has room after it", async () => {
  const page = await answered();
  const dot = page.at(`new-reply-${page.id}-0`);
  const time = findAll(page.at(`reply-${page.id}-0`), (el) =>
    kids(el).some((kid) => kid?.elementId === dot.elementId),
  )[0];
  assert.equal(style(dot, "right"), 0);
  assert.equal(style(time, "pl") ?? 0, 0);
  assert.equal(style(time, "pr"), style(dot, "size") + 6);
});

test("the message says how to reply, and what's said lands under that comment and no other", async () => {
  const page = await open();
  await page.write("First", "Why first?");
  await page.write("Second", "Drop it.");
  await page.click("answers-send");
  const words = `It's the "main" one.\nThe table has $why.`;
  await page.says(commandIn(page.sent[0][2], "Drop it.", words));
  assert.deepEqual([said(idOf("Why first?")), said(idOf("Drop it."))], [[], [["nav-flicker", words]]]);
  assert.match(text(page.at(`comment-card-${idOf("Drop it.")}`)), /Drop it\.[^]*Nav flicker[^]*“main” one/);
  assert.ok(!page.has(`answer-back-${idOf("Why first?")}-0`));
});

test("HQ passes comments on, so its message asks for the terminal of whoever answers", async () => {
  const page = await open({ body: ASKS, from: { address: "t14", name: "hq" } });
  await page.write("Why we ask", "Which session?");
  await page.click("answers-send");
  const command = commandIn(page.sent[0][2], "Which session?", "Mine.");
  assert.match(command, /@<terminal> Mine\.$/);
  await page.says(command.replace("<terminal>", "t22"));
  assert.deepEqual(said(idOf("Which session?")), [["nav-flicker", "Mine."]]);
});

// Tommy's window, 12/26: "t14k" over HQ's answer, on a page whose own bar said HQ.
test("HQ's answer is signed HQ under its dragon, also once HQ has ended or its terminal is another's", async () => {
  const hq = { ...HQ, name: null, program: { ...HQ.program, icon: "claude.svg" } },
    page = await open({ body: ASKS, from: { address: "t14", name: "hq" }, terminals: [hq, NAV] });
  await page.write("Why we ask", "Which session?");
  await page.click("answers-send");
  await page.says(commandIn(page.sent[0][2], "Which session?", "Mine.").replace("<terminal>", "t14"));
  const id = idOf("Which session?"),
    card = () => text(page.at(`comment-card-${id}`)),
    icon = () => findAll(page.at(`reply-${id}-0`), (el) => el.arg).map((el) => el.arg);
  assert.deepEqual(said(id), [["HQ", "Mine."]]);
  assert.match(card(), /HQ.*Mine\./);
  const dragon = icon();
  assert.match(dragon.join(), /dragon/);
  for (const [then, terminal] of [
    ["a shell", { ...hq, labels: {}, program: null }],
    ["another session", { ...hq, name: "nav", labels: {} }],
    ["gone", null],
  ]) {
    host.state.terminals = host.state.terminals.filter(({ address }) => address !== "t14").concat(terminal ?? []);
    assert.match(card(), /HQ/, then);
    assert.doesNotMatch(card(), /t14/, then);
    assert.deepEqual(icon(), dragon, then);
  }
});

test("an answer from before names were kept is signed HQ as Docs starts where it's HQ's, and nobody else's is guessed", async () => {
  const { nameReplies, signedBy } = await loadMod("../shared/doc-threads.js"),
    from = (address, name = null) => ({ at: 1, by: { address, name, app: null }, text: "Done." });
  await open({
    terminals: [
      { ...HQ, name: null },
      // It can be another session than the one that answered, in the same terminal.
      { ...HQ, address: "t15", name: "nav-menu", labels: {} },
    ],
  });
  host.state.shared = {
    "tc.docs.threads": {
      a: {
        replies: [from("t14"), from("t15"), from("t99"), from(null), from("t15", "totals")],
        seen: 2,
      },
    },
  };
  nameReplies();
  const { replies, seen } = threads().a;
  assert.deepEqual(
    replies.map(({ by }) => signedBy(by)),
    ["HQ", "A session", "A session", "A session", "Totals"],
  );
  assert.equal(seen, 2);
});

test("nothing says how to reply where that couldn't work: on another computer, or in a copy", async () => {
  const { howToReply, textOf } = await loadMod("../shared/doc-comments.js"),
    list = [{ id: "abc", on: { kind: "doc", index: WHOLE }, text: "Shorter." }],
    doc = { key: KEY, title: "Plan", path: "plan.md" };
  for (const to of ["work/t3", null]) {
    assert.equal(howToReply(to), "");
    assert.match(textOf(doc, list, { to }), /\n\nComment 1: on the whole doc/);
  }
  assert.match(howToReply("t3"), /reply=<id>@t3 /);
});

test("your reply goes with Send like any comment, and says what it goes on from", async () => {
  const page = await answered();
  await page.click(`answer-back-${page.id}-0`);
  page.type("Then say so.");
  await page.click("comment-add");
  assert.match(page.card(), /Why first\?.*Nav flicker.*Then say so\. ?Not sent yet/);
  await page.click("answers-send");
  assert.equal(page.sent.length, 2);
  const [, to, message] = page.sent[1];
  assert.equal(to, "t22");
  assert.match(
    message,
    /going on from my comment "Why first\?", which got the reply "It's the main one\.", on the paragraph/,
  );
  await page.says(commandIn(message, "Then say so.", "Done."));
  assert.match(page.card(), /Then say so\..*Done\./);
  assert.match(page.card(), /^\s*Why first\?/);
});

test("a reply is news until it was in view: the bar has the way to it, and its doc is unread", async () => {
  const page = await answered(),
    { newReplies } = await loadMod("../shared/doc-comments.js"),
    { statusOf } = await loadMod("tc-docs/docs.js"),
    state = { since: Infinity, seen: {}, opened: {} },
    doc = page.docs.doc();
  measured(page, -5000);
  assert.match(text(page.at("new-replies")), /1 new reply/);
  measured(page, 0);
  assert.ok(!page.has("new-replies"), "one that's in view says it by itself");
  measured(page, -5000);
  assert.equal(newReplies()[KEY].length, 1);
  assert.equal(statusOf(doc, state), "unread");
  page.docs.comments.sawReplies(page.docs.comments.newAt());
  assert.ok(!page.has("new-replies"));
  assert.ok(page.has(`new-reply-${page.id}-0`), "its dot stays while you're there");
  assert.equal(statusOf(doc, state), "read");
});

test("one you've replied to has no dot any more", async () => {
  const page = await answered();
  await page.click(`answer-back-${page.id}-0`);
  page.type("Thanks.");
  assert.ok(page.has(`new-reply-${page.id}-0`), "nothing is sent yet");
  await page.click("comment-add");
  await page.click("answers-send");
  assert.ok(!page.has(`new-reply-${page.id}-0`));
});

// ---- while you type

// All of the page measured, at `y` and `tall` high, with each of its parts 100 px tall but those that `heights` has.
function measured({ docs }, y, heights = {}) {
  const doc = docs.doc(),
    scroll = docs.scrolls.get(KEY);
  for (let i = 0; i <= doc.blocks.length; i++) docs.heights.set(`${KEY}|${i}`, heights[i] ?? 100);
  docs.heights.set(`${KEY}|whole`, heights.whole ?? 0);
  Object.assign(scroll, { offset: () => ({ x: 0, y }), viewport_size: () => ({ width: 1000, height: 400 }) });
  return scroll;
}
// Where the place it holds is in the view, once the part at `piece` is `more` px taller.
function heldAfter({ docs }, y, piece, more) {
  const doc = docs.doc(),
    id = `${KEY}|${piece}`;
  docs.heights.set(id, docs.heights.get(id) + more);
  return { moves: docs.heldAt(doc, docs.held).top - y };
}

for (const where of ["the same thread", "another thread above it", "another thread under it"])
  test(`a reply that comes in while you're typing leaves your words, the caret and the place alone, in ${where}`, async () => {
    const page = await open(),
      { docs } = page;
    const [mine, other] = where.endsWith("under it") ? ["First", "Second"] : ["Second", "First"];
    await page.write(mine, "Mine.");
    await page.write(other, "Other.");
    await page.click("answers-send");
    const message = page.sent[0][2],
      says = (of, words) => page.says(commandIn(message, of, words));
    await says("Mine.", "One.");
    await page.click(`answer-back-${idOf("Mine.")}-0`);
    const { input } = docs.comments;
    page.type("Half a tho");
    input.set_selected_range({ start: 4, end: 4 });
    input.listeners.focus?.({}, page.cx);
    measured(page, 250);
    page.has("comment-box");
    const before = input.value(),
      onto = where === "the same thread" ? "Mine." : "Other.";
    await says(onto, "Two.\nMore.");
    assert.ok(page.has("comment-box"), "the box is still there");
    assert.equal(docs.comments.input, input);
    assert.equal(input.value(), before);
    assert.deepEqual(input.selected_range(), { start: 4, end: 4 });
    assert.equal(docs.comments.focused, true);
    assert.equal(docs.comments.box.text, "Half a tho");
    // The reply is 60 px tall. Over the box, the page goes along with it; under it, the page stays.
    const piece = page.part(onto === "Mine." ? mine : other) + 1,
      { moves } = heldAfter(page, 250, piece, 60);
    assert.equal(moves, where.endsWith("under it") ? 0 : 60);
    await page.click("comment-add");
    assert.ok(kept().list.some((c) => c.text === "Half a tho" && !c.sent));
  });

test("with nothing being typed, what you're reading stays where it is", async () => {
  const page = await answered(null);
  measured(page, 350);
  page.has("comment-box");
  await page.answer("Two.");
  page.has("comment-box");
  assert.equal(heldAfter(page, 350, page.part("First") + 1, 60).moves, 60);
});

// ---- removed, moved and heard twice

// Where the box you type in goes when an answer 60 px tall comes in over it.
async function followed(page, id, piece) {
  const { docs } = page;
  docs.comments.input.listeners.focus?.({}, page.cx);
  measured(page, 100 * piece);
  page.has("comment-box");
  await page.says(`reply=${id}@t22 Two.`);
  assert.ok(page.has("comment-box"));
  return heldAfter(page, 100 * piece, piece, 60).moves;
}
test("the box stays put for an answer on another picture that shares its place", async () => {
  const page = await open({
      body: `# Plan\n\nVerdict: good, nothing for you.\n\n![One](one.png)\n![Two](two.png)\n${"\nMore.\n".repeat(9)}`,
    }),
    { comments } = page.docs,
    doc = page.docs.doc(),
    [one, two] = doc.blocks.flatMap((b, i) => (b.kind === "image" ? [i] : []));
  comments.open(doc, one);
  page.type("On one.");
  comments.add(doc);
  await page.click("answers-send");
  comments.open(doc, two);
  page.type("Half a tho");
  assert.equal(await followed(page, idOf("On one."), one + 1), 60);
});

test("the box stays put in the first of two you haven't sent on one thread", async () => {
  const page = await answered();
  for (const words of ["Mine one.", "Mine two."]) {
    await page.click(`answer-back-${page.id}-0`);
    page.type(words);
    await page.click("comment-add");
  }
  await page.click(`edit-${idOf("Mine one.")}`);
  assert.equal(await followed(page, page.id, page.part("First") + 1), 60);
});

test("an answer that lands while another program is in front is still new when you're back", async () => {
  const { newReplies } = await loadMod("../shared/doc-comments.js"),
    page = await answered(null),
    { docs } = page,
    had = host.state.window;
  docs.onScreen = () => true;
  const looks = () => {
    page.has("comment-box");
    docs.seeReplies(docs.doc(), page.cx);
    docs.seeReplies(docs.doc(), page.cx);
    return newReplies()[KEY]?.length ?? 0;
  };
  measured(page, 0, { 1: 20, 2: 20, 3: 20, 4: 20 });
  host.state.window = { ...had, active: false };
  await page.answer("Because.");
  assert.equal(looks(), 1);
  host.state.window = { ...had, active: true };
  assert.equal(looks(), 0);
  host.state.window = had;
});

test("a pair keeps a reply new and the reading position still until the page can be seen again", async () => {
  const { newReplies } = await loadMod("../shared/doc-comments.js"),
    { shutPicture } = await loadMod("../shared/ask-picture.js"),
    page = await answered(null, {
      body: PLAN.replace("![The page](page.png)", "![Before: a](old.png) ![After: b](new.png)"),
    }),
    { docs, cx } = page;
  docs.onScreen = () => true;
  docs.height = 900;
  for (const src of ["old.png", "new.png"])
    docs.images.set(`${KEY}|${src}`, {
      hash: docs.doc().hash,
      path: `docs-images/${src}`,
      size: { width: 2000, height: 1000 },
    });
  measured(page, 20, { 1: 20, 2: 20, 3: 20, 4: 20 });
  docs.enlarge(docs.doc());
  await page.answer("Because.");
  const looks = () => {
    page.has("comment-box");
    for (let i = 0; i < 2; i++) {
      docs.seeReplies(docs.doc(), cx);
      docs.notePlace();
    }
    docs.placeNow();
    return [newReplies()[KEY]?.length ?? 0, docs.noted.get(KEY) ?? 0];
  };
  assert.deepEqual(looks(), [1, 0]);
  shutPicture();
  assert.deepEqual(looks(), [0, 20]);
});

test("a doc marked read by its path has no new answer either", async () => {
  const page = await answered(),
    { newReplies } = await loadMod("../shared/doc-comments.js");
  page.docs.markAll([page.docs.doc().path], false);
  assert.equal(newReplies()[KEY], undefined);
});

test("an emoji where a long text is cut isn't cut in half", async () => {
  const words = `${"a".repeat(159)}😀 and more`,
    page = await open();
  await page.write("First", words);
  await page.click("answers-send");
  const id = idOf(words);
  await page.says(`reply=${id}@t22 ${"b".repeat(5999)}😀 rest`);
  assert.ok(threads()[id].replies[0].text.isWellFormed());
  await page.click(`answer-back-${id}-0`);
  page.type("Ok.");
  await page.click("comment-add");
  await page.click("answers-send");
  assert.ok(page.sent[1][2].isWellFormed());
});

test("with nothing answered, a comment you write leaves the list of docs as it was worked out", async () => {
  const page = await open(),
    { newReplies } = await loadMod("../shared/doc-comments.js"),
    before = newReplies();
  await page.start("First", "abc");
  page.docs.comments.keep();
  assert.equal(newReplies(), before);
});

test("an answer changed back to what was sent, in another pane, doesn't go again once its thread is removed", async () => {
  const page = await answered();
  await page.click(`answer-back-${page.id}-0`);
  page.type("Thanks for it.");
  await page.click("comment-add");
  await page.click("answers-send");
  const other = await page.page();
  await other.click(`edit-${idOf("Thanks for it.")}`);
  for (const words of ["Thanks for it. x", "Thanks for it."]) {
    other.type(words);
    other.docs.comments.keep();
  }
  await page.click(`remove-${page.id}`);
  assert.deepEqual(page.docs.comments.waiting(page.docs.doc()), []);
});

test("removing a comment takes what you sent on its thread along, and never what you haven't", async () => {
  const page = await answered(),
    adds = async (words) => {
      await page.click(`answer-back-${page.id}-0`);
      page.type(words);
      await page.click("comment-add");
    };
  await adds("Sent back.");
  await page.click("answers-send");
  await adds("Not sent.");
  await page.click(`remove-${page.id}`);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Not sent."],
  );
  assert.ok(page.has(`comment-card-${idOf("Not sent.")}`), "it stands alone");
  await page.answer("Said meanwhile.");
  await page.click(`undo-${page.id}`);
  assert.deepEqual(
    kept()
      .list.map((c) => c.text)
      .sort(),
    ["Not sent.", "Sent back.", "Why first?"],
  );
  assert.match(page.card(), /Why first\?.*main one.*Said meanwhile.*Not sent\./);
});

test("a reply finds its comment after the doc moved, and what was there came along", async () => {
  const page = await answered();
  page.files["moved.md"] = page.files["plan.md"];
  delete page.files["plan.md"];
  await page.docs.load(page.cx);
  await settle(6);
  await page.answer("And shorter.");
  const { newReplies } = await loadMod("../shared/doc-comments.js");
  assert.equal(newReplies()["~/.claude/plans/moved.md"].length, 2);
});

test("a box that comes back late after a reload keeps what you're writing in another by then", async () => {
  const { TextareaState } = await import("../../test/fake-modules/gpui-base.mjs"),
    page = await answered(),
    { comments } = page.docs;
  await page.click(`answer-back-${page.id}-0`);
  page.type("Half a thought.");
  const { on } = kept().list[0],
    was = { comment: { id: "old", key: KEY, on, text: "Typed before", typed: 1 } },
    { keepTyped } = await loadMod("tc-docs/comment-store.js");
  keepTyped(was.comment, "Typed before", "");
  comments.typeOn(page.docs.doc(), {
    was,
    input: TextareaState.new({ value: "Typed before" }),
    left: { wrote: "Typed before" },
  });
  assert.equal(comments.box.id, "old");
  assert.deepEqual(
    kept().drafts.map((d) => d.text),
    ["Half a thought.", "Typed before"],
  );
});

for (const [what, stand, now, result] of [
  ["you typed on in the page", "Typed before", "Typed before and after.", "Typed before and after."],
  ["both got words", "Typed before xyz", "Typed before and after.", "Typed before xyz"],
  ["only it got words", "Typed before xyz", "Typed before", "Typed before xyz"],
  ["you took words out just before the reload", "Typed", "Typed before", "Typed"],
])
  for (const isOpen of [true, false])
    test(`a box that comes back late loses no words: ${what}, with that comment ${isOpen ? "open" : "closed"}`, async () => {
      const { TextareaState } = await import("../../test/fake-modules/gpui-base.mjs"),
        page = await answered(),
        { comments } = page.docs;
      await page.click(`answer-back-${page.id}-0`);
      const { id, on } = comments.box;
      page.type(now);
      comments.keep(); // You rested, so it's saved.
      if (!isOpen) comments.shut();
      const base = what.startsWith("you took") ? now : "Typed before",
        input = TextareaState.new({ value: stand });
      input.set_selected_range({ start: stand.length, end: stand.length });
      comments.typeOn(page.docs.doc(), {
        was: { comment: { id, key: KEY, on, text: base, typed: 0 } },
        input,
        left: { wrote: base },
      });
      assert.equal(comments.box.text, result);
      assert.equal(comments.input.value(), result);
      const saved = kept().drafts.find((d) => d.id === comments.box.id)?.text;
      assert.equal(saved, result, "at once, or another pane could still open the older words");
      if (what.startsWith("both")) assert.equal(kept().drafts.find((d) => d.id === id)?.text, now, "the other version");
      if (what.startsWith("both")) assert.equal(comments.input.selected_range().end, result.length);
    });

test("a box that comes back late stays shut for a comment you finished since", async () => {
  const { TextareaState } = await import("../../test/fake-modules/gpui-base.mjs"),
    page = await answered(),
    { comments } = page.docs;
  await page.click(`answer-back-${page.id}-0`);
  const { id, on } = comments.box;
  page.type("Typed before and after.");
  await page.click("comment-add");
  const input = TextareaState.new({ value: "Typed before" });
  comments.typeOn(page.docs.doc(), {
    was: { comment: { id, key: KEY, on, text: "Typed before", typed: 0 } },
    input,
    left: { wrote: "Typed before" },
  });
  assert.equal(comments.box, null);
});

test("what's in the box as the doc moves is saved where the doc is now, also before the page has seen the move", async () => {
  const page = await open(),
    to = KEY.replace("plan.md", "sub/plan.md"),
    all = () => host.state.shared["tc.docs.comments"] ?? {};
  await page.write("First", "Added before.");
  await page.start("Second", "Half a thought.");
  // As the Docs part in the sidebar does, which sees it first.
  const { [KEY]: was } = all();
  Object.assign(host.state.shared, { "tc.docs.moved": { [KEY]: to }, "tc.docs.comments": { [KEY]: was, [to]: was } });
  await page.click("comment-add");
  assert.deepEqual(
    all()[to].list.map((c) => c.text),
    ["Added before.", "Half a thought."],
  );
  assert.equal(all()[KEY].list.length, 1);
});

test("a reply that was sent twice is kept once, and the same words later are another", async () => {
  const { addReply } = await loadMod("../shared/doc-threads.js"),
    by = { address: "t3", name: null, app: null };
  host.state.shared = {};
  for (const at of [1000, 1040, 90_000]) addReply("abc", { by, text: "Done." }, at);
  assert.equal(threads().abc.replies.length, 2);
});

test("replies to a comment that's long gone are let go as Docs starts, and none that's there or can come back", async () => {
  const { forgetGone } = await loadMod("../shared/doc-threads.js"),
    one = (at) => ({ replies: [{ at, by: { address: null, name: null, app: null }, text: "Done." }], seen: 1 }),
    now = 10 * 86_400_000;
  host.state.shared = { "tc.docs.threads": { there: one(0), gone: one(0), justGone: one(now - 1000) } };
  forgetGone((id) => id === "there", now);
  assert.deepEqual(Object.keys(threads()), ["there", "justGone"]);
});

// ---- the Inbox

test("a reply you're still writing stays while the Inbox sends the doc's other comments, and goes with the next Send", async () => {
  const page = await answered(),
    { unsentOn, openOn } = await loadMod("../shared/doc-comments.js");
  await page.write("Second", "Drop it.");
  await page.click(`answer-back-${page.id}-0`);
  page.type("Half a tho");
  page.docs.comments.keep();
  assert.deepEqual(
    unsentOn({ key: KEY }).map((c) => c.text),
    ["Drop it."],
    "what the Inbox takes",
  );
  assert.deepEqual(
    openOn({ key: KEY }).map((c) => c.text),
    ["Half a tho"],
    "and what it says isn't saved yet",
  );
  page.type("Half a thought.");
  await page.click("answers-send");
  assert.match(page.sent[1][2], /Half a thought\./);
  assert.equal(kept().drafts.length, 0);
});

// ---- the real Inbox

// The Inbox's own Send, on this doc as Docs tells it.
async function fromInbox(page) {
  const { Answering } = await loadMod("tc-side/answering.js"),
    { publishComments } = await loadMod("tc-docs/answers.js");
  publishComments(page.docs.docs);
  const inbox = new Answering(() => []);
  return inbox.sendComments(inbox.commented()[0], page.cx);
}

test("a reply box that's open in Docs while the Inbox sends that doc keeps its words and caret, and they go once, with the next Send", async () => {
  const page = await answered();
  await page.write("Second", "Drop it.");
  await page.click(`answer-back-${page.id}-0`);
  page.type("Half a tho");
  const { input } = page.docs.comments;
  input.set_selected_range({ start: 4, end: 4 });
  page.docs.comments.keep();
  await fromInbox(page);
  assert.equal(page.sent.length, 2);
  assert.match(page.sent[1][2], /Drop it\./);
  assert.doesNotMatch(page.sent[1][2], /Half a tho/);
  page.docs.comments.tick(page.docs.doc());
  assert.ok(page.has("comment-box"));
  assert.equal(page.docs.comments.input, input);
  assert.deepEqual([input.value(), input.selected_range()], ["Half a tho", { start: 4, end: 4 }]);
  page.type("Half a thought.");
  await page.click("answers-send");
  assert.equal(page.sent.length, 3);
  assert.match(page.sent[2][2], /Half a thought\./);
  assert.doesNotMatch(page.sent[2][2], /Drop it\./);
  assert.match(page.card(), /Half a thought\. ?Sent/);
});

test("a reply you change in Docs while the Inbox has it on its way goes as it was, and the change waits for a Send of its own", async () => {
  const page = await answered();
  await page.click(`answer-back-${page.id}-0`);
  page.type("Then say so.");
  await page.click("comment-add");
  const id = idOf("Then say so."),
    going = fromInbox(page);
  await page.click(`edit-${id}`);
  page.type("Then say so twice.");
  await going;
  await settle(3);
  assert.equal(page.sent.length, 2);
  assert.match(page.sent[1][2], /Then say so\.\n/);
  assert.equal(page.docs.comments.input.value(), "Then say so twice.");
  await page.click("answers-send");
  assert.equal(page.sent.length, 3);
  assert.match(page.sent[2][2], /edited since.*Then say so twice\./s);
  await page.pass();
  assert.equal(page.sent.length, 3);
});

test("a reply box at the doc's end, on all of it, opens clear of the bar", async () => {
  const page = await open(),
    { docs } = page;
  await page.click("comment-whole");
  page.type("All good?");
  await page.click("comment-add");
  await page.click("answers-send");
  await page.says(commandIn(page.sent[0][2], "All good?", "Yes."));
  const doc = docs.doc(),
    high = 100 * (doc.blocks.length + 1);
  measured(page, high - 300, { whole: 300 });
  let to = null;
  docs.glide.to = (_scroll, place) => (to = place());
  page.cx.timer.after = (_ms, then) => then(page.cx);
  await page.click(`answer-back-${idOf("All good?")}-0`);
  page.has("comment-box");
  docs.comments.grew(page.cx);
  assert.ok(to, "it moves");
  assert.equal(to.at, doc.blocks.length + 1);
  assert.ok(to.down + 300 <= docs.overBar(doc), "all of it is over the bar");
});

// What a thread's place has in it: its height while it moves, and how visible each of the two that trade there is.
const placeOf = (page) => {
  const id = `comment-place-${page.id}-card`,
    of = (name, says) => style(page.at(`${id}-${name}`), says);
  return { tall: style(page.at(`${id}-eases`), "h"), field: of("field", "opacity"), link: of("link", "opacity") };
};
test("Reply turns into its field in one place, and Cancel turns it back", async () => {
  const page = await answered(),
    { motion } = page.docs,
    place = `comment-place-${page.id}-card`,
    grows = (height) => page.at(`${place}-eased`).handlers.on_size_change({ height }, page.cx);
  grows(120);
  assert.equal(placeOf(page).tall, undefined);
  await page.click(`answer-back-${page.id}-0`);
  page.at("comment-box");
  assert.ok(motion.lasts(place) > 0, "it moves");
  const opens = placeOf(page);
  assert.ok(
    opens.link !== undefined && opens.field !== undefined,
    "the link is there till it has faded, over the field",
  );
  assert.ok(opens.tall >= 120, `never under what it was: ${opens.tall}`);
  motion.folds.clear();
  assert.ok(!page.has(`answer-back-${page.id}-0`));

  await page.click("comment-cancel");
  for (let i = 0; i < 3; i++) assert.ok(page.has("comment-box"), "it's there for all of its way");
  assert.ok(motion.folds.get(place) && !motion.folds.get(place).open);
  assert.equal(kept().drafts.length, 0);
  motion.folds.clear();
  assert.ok(page.has(`answer-back-${page.id}-0`));
  page.at("comment-box");
  assert.ok(!page.has("comment-box"), "and gone after");
});

test("Reply pressed as the last one is still closing opens it again in the same place", async () => {
  const page = await answered(),
    place = `comment-place-${page.id}-card`;
  await page.click(`answer-back-${page.id}-0`);
  await page.click("comment-cancel");
  await page.click(`answer-back-${page.id}-0`);
  page.at("comment-box");
  assert.equal(page.docs.comments.left, null);
  assert.ok(page.docs.motion.folds.get(place).open);
  page.type("Again.");
  await page.click("comment-add");
  assert.match(page.card(), /Again\./);
});

test("an empty comment that's cancelled with less motion, or after its part was out of sight, leaves the doc as it was", async () => {
  for (const still of [true, false]) {
    const page = await open(),
      { comments } = page.docs;
    try {
      await page.start("First", "");
      assert.ok(page.has("comment-box"));
      setStill(still); // By now the page has asked the computer, which would undo it.
      page.docs.motion.folds.clear();
      if (still) await page.click("comment-cancel");
      else {
        // As one is whose part comes into sight a while after.
        comments.closes(page.docs.doc());
        comments.cancel(page.docs.doc());
        page.docs.motion.folds.clear();
        for (const how of comments.changes.values()) how.at -= 2000;
      }
      assert.ok(page.has(`part-${KEY}|${page.part("First")}`), "the doc draws");
      assert.ok(!page.has("comment-box"));
      assert.equal(comments.left, null);
    } finally {
      setStill(false);
    }
  }
});

test("a removed comment and the reply left under it are each in their own place", async () => {
  const page = await answered();
  await page.click(`answer-back-${page.id}-0`);
  page.type("Mine too.");
  await page.click("comment-add");
  const { comments } = page.docs,
    doc = page.docs.doc(),
    mine = kept().list.find((c) => c.text === "Mine too."),
    first = kept().list.find((c) => c.id === page.id);
  page.has("comment-box");
  assert.equal(comments.placeFor(doc, mine), comments.placeFor(doc, first), "in one thread");
  comments.remove(doc, first.id);
  assert.ok(page.has(`undo-${first.id}`), "the removed comment offers Undo");
  assert.notEqual(comments.placeFor(doc, mine), comments.placeFor(doc, first));
});

test("a reply that's edited as an empty one closes is the only box you can press, and stays in its place", async () => {
  const page = await answered();
  for (const words of ["One.", "Two."]) {
    await page.click(`answer-back-${page.id}-0`);
    page.type(words);
    await page.click("comment-add");
  }
  await page.click(`answer-back-${page.id}-0`);
  await page.click(`edit-${idOf("One.")}`);
  const card = page.at(`comment-card-${page.id}`),
    boxes = findAll(card, (n) => n.elementId === "comment-box"),
    closing = page.at(`comment-place-${page.id}-card-field`);
  assert.equal(boxes.length, 2, "one of them on its way out");
  assert.equal(findAll(closing, (n) => n.elementId === "comment-box").length, 1);
  assert.ok(style(closing, "absolute"), "over the rest");
  page.docs.motion.folds.clear();
  page.has("comment-box");
  assert.doesNotMatch(page.card(), /Two\..*Save/, "it's still over the second");
});

test("Edit pressed as an empty comment on the same part still closes keeps its own place", async () => {
  const page = await open();
  await page.write("First", "Why?");
  await page.start("First", "");
  await page.click("comment-cancel");
  const id = idOf("Why?");
  await page.click(`edit-${id}`);
  assert.equal(page.docs.comments.placeFor(page.docs.doc(), { id, on: {} }), `comment-place-${id}`);
});
