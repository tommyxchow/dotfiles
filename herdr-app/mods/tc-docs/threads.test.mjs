// The threads of a doc's comments: a session's reply gets onto the right one with the command its message carries, and none of what was
// said on one is lost.

import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, text } from "../../test/fake-host.mjs";
import { ASKS, DIR, HQ, KEY, NAV, kept, open, session, settle } from "../../test/doc-page.mjs";

const { WHOLE, anchorOf } = await loadMod("tc-docs/comment-store.js");
const threads = (key = KEY) => host.state.shared["tc.docs.threads"]?.[key] ?? {};
const idOf = (words) => kept().list.find((c) => c.text === words).id;
const said = (id, key) => (threads(key)[id]?.replies ?? []).map(({ by, text }) => [by.name, text]);
// What the message has to run, with these words as the reply.
const commandIn = (message, words, id = "<id>") =>
  new RegExp(`herdr-app do 'tc-docs\\.(reply=${id}.*?) <your reply>'`).exec(message)[1].replace("<id>", id) +
  ` ${words}`;

test("a sent comment's message says how to reply, and doing so puts the reply on its thread and no other", async () => {
  const page = await open();
  await page.write("First", "Why first?");
  await page.write("Second", "Drop it.");
  await page.click("answers-send");
  const [, , message] = page.sent[0],
    [first, second] = [idOf("Why first?"), idOf("Drop it.")];
  assert.ok(message.includes(`comment 1 is ${first}, comment 2 is ${second}`));
  assert.deepEqual(threads(), {}, "sent is not answered");
  const words = `It's the "main" one.\nThe table has $why.`;
  await page.says(commandIn(message, words).replace("<id>", second));
  assert.deepEqual([said(first), said(second)], [[], [["nav-flicker", words]]]);
  assert.equal(threads()[second].seen, 0, "and it's new");
});

test("one comment's command has its id in it already", async () => {
  const page = await open();
  await page.write("First", "Why first?");
  await page.click("answers-send");
  await page.says(commandIn(page.sent[0][2], "Cut it.", idOf("Why first?")));
  assert.deepEqual(said(idOf("Why first?")), [["nav-flicker", "Cut it."]]);
});

test("HQ, who passes comments on, is told to have the session that answers say who it is", async () => {
  const page = await open({ body: ASKS, from: { address: "t14", name: "hq" } });
  await page.write("Why we ask", "Which session?");
  await page.click("answers-send");
  const id = idOf("Which session?"),
    command = commandIn(page.sent[0][2], "Mine.", id);
  assert.match(command, / from <terminal> /);
  await page.says(command.replace("<terminal>", "t22"));
  await page.says(`reply=${id} And from HQ.`);
  assert.deepEqual(said(id), [
    ["nav-flicker", "Mine."],
    ["hq", "And from HQ."],
  ]);
});

test("nothing says how to reply where it couldn't work: on another computer, or copied for you to paste", async () => {
  const { howToReply } = await loadMod("../shared/doc-comments.js"),
    list = [{ id: "a", on: { kind: "doc", index: -2 }, text: "Shorter." }];
  assert.equal(howToReply([{ key: KEY, title: "Plan", list }], { address: "work/t3" }), "");
  assert.equal(howToReply([{ key: KEY, title: "Plan", list }], { address: null }), "");
  assert.match(howToReply([{ key: KEY, title: "Plan", list }], { address: "t3" }), /reply=a <your reply>/);
});

test("two windows that hear one reply keep it once, and the same words later are another", async () => {
  const page = await open(),
    { hearReply } = await loadMod("../shared/doc-threads.js");
  await page.write("First", "Why first?");
  await page.click("answers-send");
  const id = idOf("Why first?"),
    at = Date.now();
  for (const later of [0, 40, 60_000]) hearReply({ id, from: null, words: "Done." }, { now: at + later });
  assert.equal(said(id).length, 2);
});

test("a reply for a comment that isn't there is said in the log and changes nothing", async () => {
  const page = await open();
  await page.says("reply=nobody Hello.");
  assert.deepEqual(threads(), {});
});

test("a reply finds its thread after its doc was moved, and what was on it came along", async () => {
  const page = await open();
  await page.write("First", "Why first?");
  await page.click("answers-send");
  const id = idOf("Why first?");
  await page.says(`reply=${id} It's quicker.`);
  page.files["moved.md"] = page.files["plan.md"];
  delete page.files["plan.md"];
  await page.docs.load(page.cx);
  await settle(6);
  const now = "~/.claude/plans/moved.md";
  assert.deepEqual(said(id, now), [["nav-flicker", "It's quicker."]]);
  await page.says(`reply=${id} And shorter.`);
  assert.equal(said(id, now).length, 2);
});

// ---- on its line

// A comment that was sent, and the session's reply to it.
async function answered(reply = "It's the main one.\n\nSo it stays.", from = {}) {
  const page = await open(from);
  await page.write("First", "Why first?");
  await page.click("answers-send");
  const id = idOf("Why first?");
  if (reply) await page.says(`reply=${id} ${reply}`);
  const card = () => page.has(`comment-card-${id}`),
    // Everything it reads, with no break in it that only the drawing has.
    reads = () => (card() ? text(card()).replace(/\s/g, " ") : null);
  return { ...page, id, card, reads };
}
const esc = (page) => page.docs.key({ key: "escape", keystroke: "escape" }, page.cx);

test("a new reply shows on its line, folded, and opening it says who and what and that it was seen", async () => {
  const page = await answered();
  assert.match(page.reads(), /Why first\?.*Sent .*It’s the main one/);
  assert.doesNotMatch(page.reads(), /So it stays/, "folded, it's the first line");
  assert.equal(threads()[page.id].seen, 0);
  await page.click(`thread-${page.id}`);
  assert.match(page.reads(), /Why first\?.*Nav flicker/);
  assert.ok(page.has(`thread-field-${page.id}`), "with a field to go on");
  assert.equal(threads()[page.id].seen, 1);
});

test("one that's sent with no reply says only that it was sent", async () => {
  const page = await answered(null);
  assert.match(page.reads(), /^Why first\?Sent /);
  await page.click(`thread-${page.id}`);
  assert.match(page.reads(), /Sent /);
  assert.doesNotMatch(page.reads(), /[Aa]nswered|Nav flicker/);
});

test("a comment from before there were threads opens as one", async () => {
  const page = await answered(null),
    { [KEY]: mine } = host.state.shared["tc.docs.comments"];
  assert.equal(host.state.shared["tc.docs.threads"], undefined, "as an old one has nothing there");
  assert.equal(mine.list.length, 1);
  await page.click(`thread-${page.id}`);
  assert.ok(page.has(`thread-field-${page.id}`));
});

test("what you write on a thread waits unsent there, and goes with the next Send, which says what it goes on from", async () => {
  const page = await answered();
  await page.click(`thread-${page.id}`);
  await page.click(`thread-field-${page.id}`);
  page.type("Then say so in the doc.");
  await page.click("comment-add");
  assert.equal(page.sent.length, 1, "nothing goes by itself");
  assert.match(page.reads(), /It’s the main one/);
  assert.match(page.reads(), /Then say so in the doc\.Not sent yet/);
  assert.match(text(page.at("answer-bar")), /^1 unsent comment/);
  await page.click("answers-send");
  const [, to, message] = page.sent[1];
  assert.equal(to, "t22");
  assert.match(
    message,
    /going on from my comment "Why first\?", which got the reply "It's the main one\. So it stays\."/,
  );
  assert.match(message, /\n {3}Then say so in the doc\.\n/);
  await page.says(commandIn(message, "Said.", page.id));
  assert.equal(said(page.id).length, 2, "and its reply is on the same thread");
});

test("Escape folds a thread, its box first, and what was in that waits there", async () => {
  const page = await answered();
  await page.click(`thread-${page.id}`);
  await page.click(`thread-field-${page.id}`);
  page.type("Half a thou");
  page.docs.comments.focused = true;
  esc(page);
  assert.equal(page.docs.comments.box, null);
  assert.ok(page.has(`thread-field-${page.id}`), "still open");
  esc(page);
  assert.equal(page.has(`thread-field-${page.id}`), null);
  assert.match(page.reads(), /Half a thou.*Not sent yet/);
  assert.equal(kept().drafts[0].text, "Half a thou");
});

test("a reply that comes while its thread is open stays new until that's folded", async () => {
  const page = await answered();
  await page.click(`thread-${page.id}`);
  await page.says(`reply=${page.id} One more thing.`);
  assert.equal(threads()[page.id].seen, 1);
  assert.match(page.reads(), /One more thing|Nav flicker.*Nav flicker/);
  esc(page);
  assert.equal(threads()[page.id].seen, 2);
});

test("a settled thread leaves the page and keeps all that was said, and a new reply brings it back", async () => {
  const page = await answered();
  await page.click(`thread-${page.id}`);
  await page.click(`settle-${page.id}`);
  assert.equal(page.card(), null);
  assert.ok(page.has(`reopen-${page.id}`), "a line to undo it is where it was");
  const again = await page.page();
  assert.equal(again.has(`comment-card-${page.id}`), null);
  assert.equal(again.has(`reopen-${page.id}`), null, "and only until the doc is left");
  assert.deepEqual([said(page.id).length, kept().list.length], [1, 1]);
  await page.says(`reply=${page.id} Wait, one more.`);
  assert.ok(again.has(`comment-card-${page.id}`));
});

test("a thread can't be settled with words of yours on it that still have to go", async () => {
  const page = await answered();
  await page.click(`thread-${page.id}`);
  await page.click(`thread-field-${page.id}`);
  page.type("Wait.");
  await page.click("comment-add");
  assert.equal(page.has(`settle-${page.id}`), null);
});

test("removing a comment takes its thread along, and Undo brings back all of it, a reply that came meanwhile too", async () => {
  const page = await answered();
  await page.click(`thread-${page.id}`);
  await page.click(`thread-field-${page.id}`);
  page.type("Mine too.");
  await page.click("comment-add");
  await page.click(`remove-${page.id}`);
  assert.deepEqual([page.card(), kept().list.length + kept().drafts.length], [null, 0]);
  await page.says(`reply=${page.id} Late.`);
  await page.click(`undo-${page.id}`);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Why first?", "Mine too."],
  );
  assert.equal(said(page.id).length, 2);
  assert.equal(threads()[page.id].gone, null);
});

test("when its line is reworded or gone the thread is still there, and says which words it was on", async () => {
  for (const now of ["Another one entirely.", ""]) {
    const page = await answered();
    page.files["plan.md"] = page.files["plan.md"].replace("First part.", now);
    await page.docs.load(page.cx);
    await settle(3);
    assert.match(page.reads(), /It said “First part\.”/);
    assert.match(page.reads(), /It’s the main one/);
  }
});

test("what you add to a thread stays on it when the doc is saved again and when Docs is started again", async () => {
  const page = await answered();
  await page.click(`thread-${page.id}`);
  await page.click(`thread-field-${page.id}`);
  page.type("Kept?");
  page.docs.comments.keep();
  page.files["plan.md"] = page.files["plan.md"].replace("## One", "## One\n\nA new line.");
  await page.docs.load(page.cx);
  await settle(3);
  assert.equal(kept().drafts[0].on.re, page.id);
  const again = await page.page();
  assert.equal(again.docs.comments.box.text, "Kept?");
  assert.ok(find(again.has(`comment-card-${page.id}`), "comment-box"), "its box is in the thread");
});

test("a thread on the whole doc is written on in the thread, not in the bar", async () => {
  const page = await open();
  page.docs.comments.open(page.docs.doc(), -2);
  page.type("Shorter.");
  page.docs.comments.add(page.docs.doc());
  await page.click("answers-send");
  const id = idOf("Shorter.");
  await page.click(`thread-${id}`);
  await page.click(`thread-field-${id}`);
  assert.equal(page.docs.comments.onAll(), false);
  assert.ok(find(page.has(`comment-card-${id}`), "comment-box"));
  page.type("Much.");
  await page.click("comment-add");
  page.docs.comments.open(page.docs.doc(), -2);
  assert.equal(page.docs.comments.box.text, "", "and the bar's is a new one");
});

test("words you add to a settled thread bring it back to its line until they've gone", async () => {
  const page = await answered(),
    { docs, id } = page;
  docs.comments.settleThread(docs.doc(), id);
  docs.comments.reply(docs.doc(), id);
  page.type("One more thing.");
  await page.click("comment-add");
  docs.comments.foldThread();
  assert.match(text(page.card()), /One more thing\./);
  await page.click("answers-send");
  assert.equal(page.sent.length, 2);
  assert.equal(page.card(), null, "sent, so it's put away again");
});

test("a comment you removed keeps what was said on it for a day, and then lets go of it", async () => {
  const page = await answered(),
    { forgetGone } = await loadMod("../shared/doc-threads.js"),
    doc = page.docs.doc(),
    HOUR = 3_600_000;
  await page.click(`remove-${page.id}`);
  forgetGone(doc, Date.now() + 23 * HOUR);
  assert.ok(threads()[page.id]);
  forgetGone(doc, Date.now() + 25 * HOUR);
  assert.equal(threads()[page.id], undefined);
});

test("a very long reply is cut where it's kept, and says where the rest is", async () => {
  const page = await answered();
  await page.says(`reply=${page.id} ${"word ".repeat(5000)}`);
  const long = threads()[page.id].replies.at(-1).text;
  assert.ok(long.length < 7000);
  assert.match(long, /in its chat\.$/);
});

test("in the large view a picture has its own comment, not what was added to its thread", async () => {
  const page = await open(),
    { docs } = page,
    at = docs.doc().blocks.findIndex(({ kind }) => kind === "image");
  docs.comments.start(docs.doc(), { id: "own", on: anchorOf(docs.doc(), at), text: "" });
  page.type("Too dark.");
  await page.click("comment-add");
  await page.click("answers-send");
  docs.comments.reply(docs.doc(), "own");
  page.type("Or too small.");
  await page.click("comment-add");
  assert.equal(docs.comments.lastOn(docs.doc(), at).text, "Too dark.");
});

test("folding a thread while you're writing on it keeps your words, and it stays folded", async () => {
  const page = await answered();
  await page.click(`thread-${page.id}`);
  await page.click(`thread-field-${page.id}`);
  page.type("Half a thou");
  await page.click(`thread-${page.id}`);
  page.docs.render(page.cx); // A box still in it would open it again.
  assert.equal(page.docs.comments.threadOpen(page.docs.doc()), null);
  assert.deepEqual(
    kept().drafts.map((c) => c.text),
    ["Half a thou"],
  );
});

// ---- none of it is lost, over Undo, other windows and Escape

// A comment you add to the page's thread, sent too.
async function goesOn(page, words) {
  page.docs.comments.reply(page.docs.doc(), page.id);
  page.type(words);
  await page.click("comment-add");
}

test("Undo brings back what you'd added to a thread as sent, so the next Send doesn't send it again", async () => {
  const page = await answered();
  await goesOn(page, "Mine too.");
  await page.click("answers-send");
  await page.click(`remove-${page.id}`);
  await page.click(`undo-${page.id}`);
  assert.deepEqual(
    kept().list.map((c) => [c.text, Boolean(c.sent)]),
    [
      ["Why first?", true],
      ["Mine too.", true],
    ],
  );
});

test("a thread begun on one that was removed elsewhere joins it when that comes back, with what was said on it", async () => {
  const page = await answered(),
    { docs, id } = page,
    doc = docs.doc();
  await page.click(`remove-${id}`);
  // Another page had its box open, and so it stands alone until the first is back. One goes on from it by then.
  const on = { ...anchorOf(doc, page.part("First")), re: id },
    sent = Date.now();
  host.state.shared["tc.docs.comments"] = {
    [KEY]: {
      ...kept(),
      list: [
        { id: "x", on, text: "Still here.", sent, to: "t3" },
        { id: "y", on: { ...on, re: "x" }, text: "And this.", sent, to: "t3" },
      ],
    },
  };
  await page.says("reply=x Said to x.");
  await page.click(`undo-${id}`);
  await page.click(`thread-${id}`);
  for (const words of [/Why first/, /It's the main one/, /Still here/, /Said to x/, /And this/])
    assert.match(page.reads().replaceAll("’", "'"), words);
  await page.says("reply=y Said to y.");
  assert.ok(said(id).some(([, words]) => words === "Said to y."));
});

test("a reply that's the first on a comment you removed is there after Undo, with who it was", async () => {
  const page = await answered(null);
  await page.click(`remove-${page.id}`);
  await page.says(`reply=${page.id} Late.`);
  await page.click(`undo-${page.id}`);
  assert.deepEqual(said(page.id), [["nav-flicker", "Late."]]);
});

test("a window that hears replies late adds none that's there already", async () => {
  const page = await answered(null),
    { hearReply } = await loadMod("../shared/doc-threads.js"),
    now = Date.now();
  for (const [words, later] of [
    ["One.", 0],
    ["Two.", 50],
    ["One.", 900],
    ["Two.", 950],
  ])
    hearReply({ id: page.id, from: null, words }, { now: now + later });
  assert.deepEqual(
    said(page.id).map(([, words]) => words),
    ["One.", "Two."],
  );
});

test("Escape while you write on another line leaves the thread and your box as they are", async () => {
  const page = await answered();
  await page.click(`thread-${page.id}`);
  await page.start("Second", "Half a thou");
  page.docs.comments.focused = true;
  esc(page);
  assert.equal(page.docs.comments.threadOpen(page.docs.doc()), page.id);
  assert.ok(page.docs.comments.box);
});

test("while you reword a sent comment its thread stays in sight, and a reply to the old words has its author", async () => {
  const page = await answered();
  await page.click(`edit-${page.id}`);
  assert.match(text(page.docs.render(page.cx)).replaceAll("’", "'"), /It's the main one/);
  page.type("Why is it first?");
  await page.click("comment-add");
  assert.equal(kept().list[0].sent, undefined, "it has to go again");
  await page.says(`reply=${page.id} To the old words.`);
  assert.deepEqual(said(page.id).at(-1), ["nav-flicker", "To the old words."]);
});

test("a settled thread that a reply brought back stays on its line once that's read", async () => {
  const page = await answered();
  page.docs.comments.settleThread(page.docs.doc(), page.id);
  await page.says(`reply=${page.id} One question back?`);
  await page.click(`thread-${page.id}`);
  esc(page);
  assert.ok(page.card());
});

test("a folded reply that goes on past its first line says so", async () => {
  const page = await answered("Both are on it now.\n\n- One.\n- Two.");
  assert.match(page.reads(), /Both are on it now…/);
  await page.says(`reply=${page.id} That's all.`);
  assert.doesNotMatch(page.reads(), /all\.?…/);
});

test("what another window did a moment ago stays when a reply comes or a comment is added here", async (t) => {
  const page = await answered(),
    { shared } = host.state;
  host.state.copies = true; // As in the app, where this window's own copy is up to two seconds old.
  t.after(() => (host.state.copies = false));
  page.reads();
  const [comments, answers] = ["tc.docs.comments", "tc.docs.threads"].map((key) => structuredClone(shared[key]));
  const theirs = { id: "theirs", on: anchorOf(page.docs.doc(), page.part("Second")), text: "From the other window." };
  comments[KEY].list.push(theirs);
  answers[KEY].other = { replies: [], seen: 0, settled: 5 };
  Object.assign(shared, { "tc.docs.comments": comments, "tc.docs.threads": answers });
  await page.says(`reply=${page.id} More.`);
  assert.equal(threads().other?.settled, 5);
  assert.deepEqual(
    said(page.id).map(([, words]) => words.slice(0, 5)),
    ["It's ", "More."],
  );
  await page.write("Second", "Mine.");
  assert.deepEqual(
    kept().list.map(({ text }) => text),
    ["Why first?", "From the other window.", "Mine."],
  );
});

test("folding a thread closes the box that adds to one it took in", async () => {
  const page = await answered(),
    { docs, id } = page,
    { comments } = docs,
    on = { ...anchorOf(docs.doc(), page.part("First")), re: id };
  host.state.shared["tc.docs.comments"][KEY].list.push({ id: "x", on, text: "Too.", sent: Date.now(), to: "t3" });
  comments.start(docs.doc(), { id: "y", on: { ...on, re: "x" }, text: "" });
  page.type("And.");
  page.reads();
  assert.equal(comments.threadOpen(docs.doc()), id);
  comments.foldThread();
  assert.equal(comments.box, null);
  assert.equal(kept().drafts[0].text, "And.");
});

test("Escape while you reword the comment of an open thread closes that box, then the thread, and keeps the words", async () => {
  const page = await answered(),
    { comments } = page.docs;
  await page.click(`thread-${page.id}`);
  await page.click(`edit-${page.id}`);
  page.type("Why is it first?");
  comments.focused = true;
  esc(page);
  assert.deepEqual([comments.box, comments.threadOpen(page.docs.doc())], [null, page.id]);
  assert.equal(kept().drafts[0].text, "Why is it first?");
  esc(page);
  assert.equal(comments.threadOpen(page.docs.doc()), null);
});

// ---- a comment that comes back some other way than Undo in the page that removed it

const DAY = 86_400_000;
// The doc saved again a day later, which is when what was removed is let go.
async function nextDay(page, t) {
  const { now } = Date;
  Date.now = () => now() + DAY + 1000;
  t.after(() => (Date.now = now));
  page.files["plan.md"] += "\nOne more.\n";
  await page.docs.load(page.cx);
  await settle(4);
  page.docs.comments.tick(page.docs.doc());
}
// One on the whole doc, sent.
async function onAll(page, words) {
  const { comments } = page.docs;
  comments.open(page.docs.doc(), WHOLE);
  page.type(words);
  comments.add(page.docs.doc());
  await page.click("answers-send");
  return idOf(words);
}

test("a comment saved again in one page after another removed it keeps every reply, also a day later", async (t) => {
  const page = await answered(),
    other = await page.page();
  await other.click(`edit-${page.id}`);
  await page.click(`remove-${page.id}`);
  other.type("Why is it first?");
  await other.click("comment-add");
  await page.says(`reply=${page.id} Late.`);
  await nextDay({ ...other, files: page.files }, t);
  assert.equal(said(page.id).length, 2);
});

test("a thread marked as on its way out keeps its replies while its comment is there", async (t) => {
  const page = await answered();
  threads()[page.id].gone = Date.now(); // As when the other window saved the comment again in the middle of its removal.
  await nextDay(page, t);
  assert.equal(said(page.id).length, 1);
});

test("removing a comment closes the box it was being reworded in, and Undo has the words", async () => {
  const page = await open(),
    id = await onAll(page, "Shorter."),
    { comments } = page.docs;
  await page.says(`reply=${id} It is short.`);
  comments.edit(page.docs.doc(), id);
  page.type("Much shorter.");
  await page.click(`remove-${id}`);
  assert.equal(comments.box, null);
  await page.click(`undo-${id}`);
  assert.deepEqual([kept().list.map((c) => c.text), said(id).length], [["Much shorter."], 1]);
});

test("a reply being written to a comment on the whole doc that's removed elsewhere is still there to finish", async () => {
  const page = await open(),
    id = await onAll(page, "Shorter."),
    other = await page.page();
  other.docs.comments.reply(other.docs.doc(), id);
  other.type("Half a thou");
  page.docs.comments.remove(page.docs.doc(), id);
  assert.ok(other.has("comment-box"));
  other.docs.comments.keep();
  const later = await page.page();
  later.docs.comments.tick(later.docs.doc());
  assert.ok(later.has("comment-box"), "and after a restart");
  assert.equal(kept().drafts[0].text, "Half a thou");
});

test("a reply to something you'd added and removed is on the thread after Undo", async () => {
  const page = await answered();
  await goesOn(page, "Mine too.");
  await page.click("answers-send");
  const mine = idOf("Mine too.");
  await page.click(`remove-${mine}`);
  await page.says(`reply=${mine} Yours too.`);
  await page.click(`undo-${mine}`);
  assert.deepEqual(said(page.id).at(-1), ["nav-flicker", "Yours too."]);
});

test("Undo of one that another page saved again by then leaves that one, once", async () => {
  const page = await answered(null),
    other = await page.page();
  await other.click(`edit-${page.id}`);
  await page.click(`remove-${page.id}`);
  other.type("Why is it first?");
  await other.click("comment-add");
  page.docs.comments.undo(page.docs.doc(), page.id);
  assert.deepEqual(
    kept().list.map((c) => c.text),
    ["Why is it first?"],
  );
});

test("a reply on a removed thread is from whoever had its last words", async () => {
  const page = await answered(null);
  await goesOn(page, "Mine too.");
  await page.click("answers-send");
  kept().list.find((c) => c.text === "Mine too.").to = "t14";
  await page.click(`remove-${page.id}`);
  await page.says(`reply=${page.id} Late.`);
  assert.deepEqual(said(page.id), [["hq", "Late."]]);
});

test("a reply to words on their way when you reworded and removed the comment is there after Undo", async () => {
  const page = await open(),
    { hc } = host.state;
  let land;
  host.state.hc = async (args) => {
    await new Promise((ok) => (land = ok));
    return hc(args);
  };
  await page.write("First", "Why first?");
  const id = idOf("Why first?");
  await page.click("answers-send");
  await page.click(`edit-${id}`);
  page.type("Why is it first?");
  await page.click("comment-add");
  await page.click(`remove-${id}`);
  land();
  await settle(10);
  await page.says(`reply=${id} Late.`);
  await page.click(`undo-${id}`);
  assert.deepEqual(said(id), [["nav-flicker", "Late."]]);
});

test("what another page adds to a thread whose first comment was removed here shows on its line", async () => {
  const page = await answered(),
    other = await page.page();
  other.docs.comments.reply(other.docs.doc(), page.id);
  other.type("Half a thou");
  await page.click(`remove-${page.id}`);
  await other.click("comment-add");
  assert.match(text(page.docs.render(page.cx)), /Half a thou/);
});

test("a reply goes to the doc by the name it has, also after its old one came back for a while", async () => {
  const page = await answered(null),
    { docs, files, cx } = page,
    turn = async (change) => {
      change();
      await docs.load(cx);
      await settle(6);
    };
  await turn(() => {
    files["moved.md"] = files["plan.md"];
    delete files["plan.md"];
  });
  await turn(() => (files["plan.md"] = files["moved.md"]));
  await turn(() => delete files["plan.md"]);
  await page.says(`reply=${page.id} Late.`);
  assert.deepEqual(said(page.id, KEY.replace("plan.md", "moved.md")), [["nav-flicker", "Late."]]);
});

// ---- the list of them all

test("the list has every thread, new replies first and settled ones last, and a press opens one on its line", async () => {
  const page = await open();
  assert.equal(page.has("threads-button"), null, "a doc with no comments has no list");
  await page.write("First", "Why first?");
  await page.write("Second", "Drop it.");
  await page.write("| a", "Add a row.");
  await page.click("answers-send");
  const [first, second, third] = ["Why first?", "Drop it.", "Add a row."].map(idOf);
  await page.says(`reply=${second} Dropped.`);
  page.docs.comments.settleThread(page.docs.doc(), first);
  const { rowsOf } = await loadMod("tc-docs/threads-list.js"),
    rows = () =>
      rowsOf(page.docs.doc(), page.docs.comments.asShown(page.docs.doc())).map(({ id, group }) => [id, group]);
  assert.deepEqual(rows(), [
    [second, "new"],
    [third, "open"],
    [first, "settled"],
  ]);
  assert.match(text(page.at("threads-button")), /1/, "one is new");
  page.docs.pane = { x: 0, y: 0, width: 960, height: 1080 }; // As a press on the page leaves it.
  page.docs.threads.menu.setOpen(true, page.cx);
  await page.click(`go-thread-${first}`);
  assert.ok(page.has(`thread-field-${first}`), "a settled one opens on its line too");
  assert.match(text(page.at(`settle-${first}`)), /Reopen/);
  await page.click(`settle-${first}`);
  assert.deepEqual(rows().at(-1)[1], "open");
});

test("the list takes the keyboard once the press that opened it is done, and not when it's shut by then", async () => {
  const page = await answered(),
    { menu } = page.docs.threads,
    later = [],
    cx = { ...page.cx, timer: { ...page.cx.timer, after: (_ms, run) => later.push(run) } };
  let took = 0;
  menu.handle = { focus: () => took++, is_focused: () => false };
  const rest = () => later.splice(0).forEach((run) => run(cx));
  menu.setOpen(true, cx);
  assert.equal(took, 0);
  rest();
  assert.equal(took, 1);
  menu.setOpen(true, cx);
  menu.setOpen(false, cx);
  rest();
  assert.equal(took, 1);
});

test("in the list a new reply shows even when its line was reworded, and once it's read the row says what it was on", async () => {
  const page = await answered(),
    { docs, id } = page,
    row = () => text(docs.threads.rows(docs.doc(), docs.comments.asShown(docs.doc()), () => {})[0].under);
  page.files["plan.md"] = page.files["plan.md"].replace("First part.", "Another one entirely.");
  await docs.load(page.cx);
  await settle(3);
  assert.match(row(), /It’s the main one/);
  docs.comments.openThread(docs.doc(), id);
  docs.comments.foldThread();
  assert.match(row(), /Was on “First part\.”/);
});
