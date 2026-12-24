import { test } from "node:test";
import assert from "node:assert/strict";
import { answersTyped, isTyped } from "./chat-answers.js";
import { answerText } from "./answer-text.js";
import { loadMod } from "../test/fake-host.mjs";

const { commentsText } = await loadMod("tc-docs/comment-store.js");
const { reviewMessage } = await loadMod("tc-changes/review-message.js");

const ask = (id, letters = "abc") => ({ id, options: [...letters].map((letter) => ({ letter })) });
const open = [ask("20"), ask("21"), ask("170"), ask("R1", "ab"), ask("5", "")];
const read = (message, asks = open) =>
  answersTyped(message, asks).map(({ ask, pick, note }) => `${ask.id}${pick ?? ""}${note ? ` | ${note}` : ""}`);

test("picks at the start of a line count, with what is said after them as the note", () => {
  assert.deepEqual(read("20c 21a"), ["20c", "21a"]);
  assert.deepEqual(read("20C, 21a and r1b"), ["20c", "21a", "R1b"]);
  assert.deepEqual(read("ok go with 20c"), ["20c"]);
  assert.deepEqual(read("**20c** but make it blue\n21a"), ["20c | but make it blue", "21a"]);
  assert.deepEqual(read("looks good!\n\n- 170b: only on the wide one"), ["170b | only on the wide one"]);
  assert.deepEqual(read("20a\n20b actually"), ["20b | actually"]);
  assert.deepEqual(read("20c please\n21b (for now)"), ["20c | please", "21b | (for now)"]);
  assert.deepEqual(read("20c 21a and can you also fix the footer?"), ["20c", "21a | and can you also fix the footer?"]);
});

test("a number with words and no letter sends the question back, and so does a pick that is asked about", () => {
  assert.deepEqual(read("170: i feel like it should show all"), ["170 | i feel like it should show all"]);
  assert.deepEqual(read("170 - why not both"), ["170 | why not both"]);
  assert.deepEqual(read("170? what is that"), ["170 | ? what is that"]);
  assert.deepEqual(read("20c? what does it cost"), ["20 | 20c? what does it cost"]);
  assert.deepEqual(read("20c but what about the phone?"), ["20 | 20c but what about the phone?"]);
  assert.deepEqual(read("5: call it Home"), ["5 | call it Home"]);
  assert.deepEqual(
    read("20a\n20: only on the wide one"),
    ["20a | only on the wide one"],
    "a pick and its note on two lines are one answer",
  );
  assert.deepEqual(read("20a, please\n21b\n20: pin it. or is there a way to do that?"), [
    "21b",
    "20a | please\npin it. or is there a way to do that?",
  ]);
  for (const asked of [
    "but why not both?",
    "is it safe on the phone?",
    "which one is cheaper?",
    "should it be both?",
    "will it work on Mac?",
    "isn't that slower?",
    "do we need it?",
    "can it do both?",
  ]) {
    assert.deepEqual(read(`20a\n20: ${asked}`), [`20 | ${asked}`]);
    for (const mark of [",", ":", "."]) assert.deepEqual(read(`20a${mark} ${asked}`), [`20 | 20a${mark} ${asked}`]);
  }
  assert.deepEqual(read("20a\n20: can you also fix the footer?"), ["20a | can you also fix the footer?"]);
  for (const more of [
    "could you fix the footer too?",
    "do the footer too, ok?",
    "don't forget the footer, ok?",
    "could we also fix the footer?",
    "when that's done can you also fix the footer?",
  ])
    assert.deepEqual(read(`20a, ${more}`), [`20a | ${more}`]);
});

test("a letter after the number and a colon is the pick, as one right after the number is", () => {
  assert.deepEqual(read("20: a"), ["20a"]);
  assert.deepEqual(read("20:B\n21 - c, but smaller\n170: a. thanks"), ["20b", "21c | but smaller", "170a | thanks"]);
  assert.deepEqual(read("20: a?"), ["20 | a?"], "asked about, so still open");
  for (const note of [
    "a or b, not sure",
    "a bit bigger",
    "a, b",
    "z",
    "all of them",
    "a, or b",
    "a, not b",
    "a. no wait, b",
    "b, actually a",
    "b, a is better",
    "b. a looks better",
    "b-tree index",
    "c.f. the other one",
  ])
    assert.deepEqual(read(`20: ${note}`), [`20 | ${note}`]);
});

test("a pick taken back for another choice in words this can't read is left for the session", () => {
  for (const message of [
    "20a, actually 20b",
    "20a. no wait, 20b",
    "20a - wait 20b",
    "20a, not 20b",
    "20a\nactually 20b",
    "20a\n20: hm, 20b",
    "20: a, no 20b",
  ])
    assert.deepEqual(read(message), [], message);
  for (const message of [
    "20a, actually b",
    "20a, or b",
    "20b, no, a",
    "20a\nactually b",
    "20a\n20: no, b",
    "20b, no, a is better",
    "20b\n20: a is better",
    "20a\nI meant b",
    "20a\nlet's go with b instead",
    "20b, a would be better",
    "20b, a's better",
    "20a\nb instead",
    "20a\ngo with b",
    "20a\nb",
  ])
    assert.deepEqual(read(message), [], message);
  assert.deepEqual(read("20b, a bit smaller"), ["20b | a bit smaller"], "a as a word");
  assert.deepEqual(read("20a, keep b's icon"), ["20a | keep b's icon"]);
  assert.deepEqual(read("20a\nthen do plan b"), ["20a"], "and a line about something else");
  assert.deepEqual(read("20a, no 20b\n21c"), ["21c"], "the others still count");
  assert.deepEqual(read("I liked 20b at first\n20a"), ["20a"], "what was said before the pick doesn't take it back");
  assert.deepEqual(read("20a, no 20b\n20c"), ["20c"], "and a pick after it settles it");
  assert.deepEqual(read("20a, as 20a was the pick"), ["20a | as 20a was the pick"]);
  assert.deepEqual(read("20a, no 20z or 22b"), ["20a | no 20z or 22b"], "neither is a choice of it");
});

test("a pick called fine isn't sent back by a request after it", () =>
  assert.deepEqual(read("20a is fine, can you also fix the footer?"), []));

test("only what's typed around a paste is read, and a quoted line isn't", () => {
  const paste = (words, id = "c043") => `\n\n<pasted_content id="${id}">\n${words}\n</pasted_content id="${id}">\n\n`;
  assert.deepEqual(read(`${paste("20: Which menu should it use?")}what is this about`), []);
  assert.deepEqual(read(`20a${paste("20: Which menu should it use?")}`), ["20a"]);
  assert.deepEqual(
    read(`${paste("20a (Home)\n20: first line\nsecond line\n\nAnswered in Docs.")}21b, and fix the footer`),
    ["21b | and fix the footer"],
  );
  assert.deepEqual(read(`${paste("20a")}21b${paste("170a", "d1")}`), ["21b"]);
  assert.deepEqual(read("> 20a: keep it\n21a"), ["21a"]);
});

test("nothing else is taken for an answer", () => {
  for (const message of [
    "why 20c",
    "is it 20c or 21a?",
    "20",
    "20 files changed",
    "20z",
    "22a",
    "at 5pm",
    "v20c.1",
    "1. do this\n2. do that",
    "20cm wide",
    "",
    "/clear",
    "see 170 below",
    "g",
    "20b looks off on mobile, fix that first",
    "20b is ugly, 20c is better",
    "my 20a idea was bad",
    "20a or 20b, not sure",
    "the 20c icons are missing",
    "20:40pm works for me",
    "5:30 is fine",
    "just 20a things",
    "20's fine",
  ])
    assert.deepEqual(read(message), [], message);
  assert.deepEqual(read("20c", [ask("20"), ask("20")]), [], "two questions share the number");
});

test("what Docs and the sidebar send, and what other sessions say, isn't typed", () => {
  const said = { a: { pick: "c", note: "yes" } },
    asks = [{ id: "20", key: "a", title: "Which?" }];
  for (const where of ["in Docs", "in the sidebar"])
    for (const title of ['A "plan"', null])
      for (const [from, to] of [
        ["", ""],
        ['<pasted_content id="c043">\n', '\n</pasted_content id="c043">'],
      ])
        assert.equal(isTyped(`${from}${answerText(title, asks, said, where)}${to}`), false);
  const doc = { title: "Plan", path: "/d/a.md", key: "/d/a.md", blocks: [] },
    comment = { id: "c", on: { kind: "text", text: "20: a line", section: "", index: 0 }, text: "20: why not both?" };
  assert.equal(
    isTyped(`${answerText("Plan", asks, said)}\n\n${commentsText(doc, [comment], true)}`),
    false,
    "answers with comments after them",
  );
  assert.equal(isTyped(commentsText(doc, [comment])), false, "comments alone");
  assert.equal(
    isTyped(reviewMessage([{ path: "a.js", lines: "Line 2", quote: ["+20a"], text: "20a" }], "C:/repos/api")),
    false,
    "comments on changes",
  );
  assert.equal(
    isTyped(
      '20a\n\nAnswered in the sidebar.\n\nApart from those answers, my comments on "Plan" (~/docs/a/plan.md):\n\n21b',
    ),
    false,
    "a doc's comments behind the Inbox's answers",
  );
  assert.equal(isTyped("My comments on this: 20c"), true);
  assert.equal(isTyped('<cross-session-message from="x">20c</cross-session-message>'), false);
  assert.deepEqual(read("<task-notification>\n20c"), []);
  assert.deepEqual(read('<hc from="t9">\nstatus\n20b\n</hc>'), []);
  assert.equal(isTyped("20c. Answered in Docs before."), true);
});
