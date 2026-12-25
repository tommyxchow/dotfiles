// The threads of a doc's comments: a session's reply gets onto the right one with the command its message carries, and none of what was
// said on one is lost.

import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";
import { ASKS, DIR, HQ, KEY, NAV, kept, open, session, settle } from "../../test/doc-page.mjs";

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
