import { test } from "node:test";
import assert from "node:assert/strict";
import { questionsOn, unreadable } from "./asks.js";

const HOME = "C:/Users/someone";

// The shapes HQ's board had on 2026-12-19, with made-up work.
const BOARD = `# Board

## Needs you
- 10. nav-menu: menu look (a, pick: B three sections / b: A roomier rows / c: C one list). In the picks doc ~/.claude/plans/Picks 2026-12-19 evening.md; set its verdict to good once answered.
- 9. hq: make \`try.sh\` open its window on a private space (pick a: yes, small worker after the current ones; cause not confirmed).
- 4. docs-looks: serif reading font, on hold. The picture is being redrawn.
- The garden project is parked: 3. is not a question.

## Workers
- 11. nobody: not a question (pick a: no)
`;

test("the board's numbered questions keep its order, the most urgent first, each with who asked, the pick, and the doc it names", () => {
  assert.deepEqual(questionsOn(BOARD, HOME), [
    { number: "10", who: "nav-menu", text: "Menu look", pick: "10a, B three sections", options: [["a", "B three sections"], ["b", "A roomier rows"], ["c", "C one list"]].map(([letter, label]) => ({ letter, label, why: "", recommended: letter === "a" })), doc: `${HOME}/.claude/plans/Picks 2026-12-19 evening.md` },
    { number: "9", who: "hq", text: "Make try.sh open its window on a private space", pick: "9a, yes, small worker after the current ones", options: [{ letter: "a", label: "yes, small worker after the current ones", why: "", recommended: true }], doc: null },
    { number: "4", who: "docs-looks", text: "Serif reading font, on hold", pick: null, options: [], doc: null },
  ]);
});

test("a board with no Needs you section, or no board, has no questions", () => {
  assert.deepEqual(questionsOn("# Board\n\n## Workers\n- 1. a: b\n", HOME), []);
  assert.deepEqual(questionsOn(null, HOME), []);
});

test("the pick is found wherever the options put it, with its words, and a file it names reads by its name", () => {
  const choices = (says) => questionsOn(`## Needs you\n- 13. fonts: ${says}\n`, HOME)[0].options.map((o) => `${o.letter}${o.recommended ? "*" : ""} ${o.label}`.trim());
  assert.deepEqual(choices("menu (a, pick: three sections / b: one list). See x"), ["a* three sections", "b one list"]);
  assert.deepEqual(choices("save the rule (a: yes / b: no; pick a)"), ["a* yes", "b no"]);
  assert.deepEqual(choices("save the rule (a / b, pick b)"), ["a", "b*"]);
  assert.deepEqual(choices("the rule (pick a: yes, small worker after; cause not confirmed)"), ["a* yes, small worker after"]);
  assert.deepEqual(choices("where (a, pick: in Files / Changes / b: in `Docs` (top))"), ["a* in Files / Changes", "b in Docs (top)"]);
  assert.deepEqual(choices("a font, on hold"), []);
  // Written by hand with other marks, so a pick isn't logged as a letter alone.
  for (const says of ["(a. one list / b. two lists; pick a)", "(a = one list / b = two lists, pick a)", "(a - one list / b - two lists; pick a)", "(a - one list / b - two lists - pick a)"]) assert.deepEqual(choices(`menu ${says}`), ["a* one list", "b two lists"], says);
  assert.deepEqual(choices("menu (a: one list / b. two lists, pick a)"), ["a* one list", "b two lists"]);
  assert.deepEqual(choices("menu (a. don't ask / b. what's new; pick a)"), ["a* don't ask", "b what's new"]);
  // A line in the usual shape keeps its words, whatever letters they hold.
  for (const says of ["do it, e.g. now", "ship it, b later", "keys j, k and l", "Files / c drive"]) assert.deepEqual(choices(`menu (a, pick: ${says} / b: wait)`), [`a* ${says}`, "b wait"]);
  // Nothing is made up where a letter may be a word, a choice has no words, or the pick isn't among them.
  for (const [says, letters] of [["(a quick look, a longer one, pick a)", ["a*"]], ["(a or b, b is cheaper, pick a)", ["a*"]], ["(a and b both work, b costs more, pick a)", ["a*"]], ["(a. one list, b. two lists, c, pick a)", ["a*", "c"]], ["(a. one list / b. two lists / c, pick)", ["c*"]], ["(a. one list, b. two lists, pick c)", ["c*"]],
    ["(a. one list / b. two lists / c three, pick b)", ["b*"]], ["(a. one list, b. two lists or c. three; pick b)", ["b*"]], ["(a. one list, b. two lists or c three; pick b)", ["b*"]]]) assert.deepEqual(choices(`menu ${says}`), letters, says);
  const ask = (says) => { const [q] = questionsOn(`## Needs you\n- 13. fonts: ${says}\n`, HOME); return [q.text, q.pick]; };
  assert.deepEqual(ask("reading font, on the doc ~/.claude/plans/fonts.md (open in a waiting tab; pick a: Libron alone). Two more are drawn."), ["Reading font, on the doc fonts.md", "13a, Libron alone"]);
  assert.deepEqual(ask("save the rule (a: yes / b: no; pick a)"), ["Save the rule", "13a, yes"]);
  assert.deepEqual(ask("save the rule (a / b, pick b)"), ["Save the rule", "13b"]);
  assert.deepEqual(ask("merge the rule into `~/.claude/CLAUDE.md` (pick a: yes)"), ["Merge the rule into CLAUDE.md", "13a, yes"]);
  assert.deepEqual(ask("delete ~/.claude/plans/old.md and ~/.claude/plans/older.md (pick a: yes)"), ["Delete old.md and older.md", "13a, yes"]);
  assert.deepEqual(ask("the fix (now) (a, pick: use `foo()` here / b: wait)"), ["The fix (now)", "13a, use foo() here"]);
});

test("a question's number can be bold, and a numbered line in no shape it knows is noticed", () => {
  const board = (line) => `## Needs you\n\n${line}\n\n## Workers\n\n- 3. not a question\n`;
  const [bold] = questionsOn(board("- **7.** nav-flicker: approve the plan (pick a: yes)"), "C:/Users/me");
  assert.deepEqual([bold.number, bold.who, bold.text, bold.pick], ["7", "nav-flicker", "Approve the plan", "7a, yes"]);
  for (const line of ["- **7.** nav-flicker: approve it", "- 7. nav-flicker: approve it", "- Offered once 12/16: nothing to do", ""]) assert.equal(unreadable(board(line)), false, line);
  for (const line of ["- 7. approve the plan?", "- **7**. nav-flicker: approve it", "* 7) nav-flicker: approve it"]) assert.equal(unreadable(board(line)), true, line);
  assert.equal(unreadable(null), false);
});
