import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AWAY,
  awayIn,
  awaySays,
  busiest,
  earlyOn,
  frontIn,
  headlineIn,
  hoursOf,
  leftOff,
  linesUnder,
  ORDER,
  partOfDay,
  sentencesIn,
  sleptIn,
  withFront,
  withoutFront,
} from "./today-front.js";

const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const front = { stories: [{ title: "Ends --> early <!-- here" }], went: [[5, "One"]] };

test("what a page keeps comes back whole, whatever a title says, and the words around it stay", () => {
  const page = "# Today\n\n- One\n",
    kept = withFront(page, front);
  assert.deepEqual(frontIn(kept), front);
  assert.equal(kept.match(/-->/g).length, 1);
  assert.equal(withoutFront(kept), page);
  assert.equal(withFront(kept, front), kept, "written again it's there once");
});

test("a page with none, half of one, or one of something else is any other doc", () => {
  assert.equal(frontIn(withFront("# Today", { ...front, plan: { items: [null] } })), null);
  for (const text of ["# Today\n", '# Today\n\n<!-- today {"stories":[ -->\n', "# Today\n\n<!-- today {} -->\n"])
    assert.equal(frontIn(text), null);
});

test("a short page has its own words until full, and past days never promise more", () => {
  const early = earlyOn(front, "day", 0, at(22, 9, 12));
  assert.match(early, /1 change live.*go live.*Updated 9:12am/);
  assert.equal(earlyOn(front, "past", 1, at(22, 11)), "");
  assert.equal(earlyOn({ ...front, stories: Array(4).fill(front.stories[0]) }, "day", 0, at(22, 11)), "");
  assert.equal(leftOff("2026-12-21", at(22, 8)), "Yesterday");
  assert.equal(leftOff("2026-12-18", at(21, 8)), "You left off on Friday");
  assert.equal(leftOff("2026-12-18", at(28, 8)), "You left off on Friday, December 18");
});

test("a line of HQ's leads where its first link does", () => {
  const page =
    "## Worth trying now\n\n- [Open an **old** order](../a%20b/plan.md) and\n  look.\n- Press Help.\n\n## What I’d do tomorrow\n\n1. See ![a](b.png) <https://x.test>.\n";
  assert.deepEqual(linesUnder(page, "Worth trying now"), [
    { says: "Open an old order and look.", link: "../a%20b/plan.md" },
    { says: "Press Help.", link: null },
  ]);
  assert.equal(linesUnder(page, "What I'd do tomorrow")[0].link, null);
  assert.deepEqual(linesUnder(page, "Yesterday"), []);
});

test("the day turns at five, eleven and nine", () => {
  const parts = [4, 5, 10, 11, 20, 21, 0].map((hour) => partOfDay(at(26, hour)));
  assert.deepEqual(parts, ["night", "morning", "morning", "day", "day", "night", "night"]);
  for (const part of new Set(parts)) assert.ok(ORDER[part].length);
});

test("what went live at one in the night is in the day before's last hours", () => {
  const hours = hoursOf([
    [0, "a"],
    [65, "b"],
    [70, "c"],
    [20 * 60 + 3, "d"],
    [9999, "gone"],
  ]);
  assert.deepEqual([hours[0].hour, hours[1].titles.length, hours[20].hour], [5, 2, 1]);
  assert.equal(busiest(hours).hour, 6);
  assert.equal(busiest(hoursOf([[1, "a"]])), null);
});

test("you slept in the longest quiet stretch of the night, and nothing says so of a busy one", () => {
  const began = at(26, 5),
    acts = [at(25, 14), at(25, 23, 40), at(26, 0, 42), at(26, 8, 5), at(26, 8, 30)];
  assert.deepEqual(sleptIn(acts, began, at(26, 9)), { from: at(26, 0, 42), to: at(26, 8, 5) });
  assert.deepEqual(sleptIn(acts.slice(0, 3), began, at(26, 7)), { from: at(26, 0, 42), to: null }, "still asleep");
  assert.equal(sleptIn([at(26, 0), at(26, 2), at(26, 5), at(26, 8)], began, at(26, 9)), null);
  assert.equal(sleptIn([at(25, 9), at(26, 14)], began, at(26, 15)), null, "a day away is no night");
  assert.equal(sleptIn([], began, at(26, 9)), null);
  assert.deepEqual(
    sleptIn([at(23, 18), at(26, 8)], began, at(26, 9)),
    { from: at(25, 20), to: at(26, 8) },
    "a weekend away is one night, and not all that went live in it",
  );
});

test("what's kept is found with words written by hand under it, and those stay", () => {
  const front = { stories: [], went: [], before: { day: "2026-12-24", title: "The shop has a search" } },
    text = `${withFront("# Today\n\nWords.\n", front)}\n## A part of my own\n\nWritten by hand.\n`;
  assert.deepEqual(frontIn(text), front);
  assert.deepEqual(frontIn(text.replaceAll("\n", "\r\n")), front, "also as Windows ends a line");
  assert.equal(withoutFront(text), "# Today\n\nWords.\n\n## A part of my own\n\nWritten by hand.\n");
  assert.equal(withFront(text, front).split("<!-- today").length, 2, "and it's kept once");
});

test("a headline is a statement that fits, and a long one is cut where a thought ends", () => {
  assert.equal(headlineIn("Why was HQ so slow, was it me, and why is Claude quicker?"), null, "a question is none");
  assert.equal(headlineIn("“Is it done?”"), null);
  assert.equal(headlineIn("All six are built, in 21 commits ending at 8a28e3a6"), null, "nor what only an agent reads");
  assert.deepEqual(headlineIn("Every invoice exports."), { title: "Every invoice exports", rest: "" });
  assert.deepEqual(
    headlineIn("A table in a doc can show as a chart: point at it to read its numbers, or switch back to the table"),
    {
      title: "A table in a doc can show as a chart",
      rest: "Point at it to read its numbers, or switch back to the table.",
    },
  );
  assert.deepEqual(
    headlineIn(
      "The shop exports every invoice, and the six that failed when they had no email went out again last night",
    ),
    {
      title: "The shop exports every invoice",
      rest: "And the six that failed when they had no email went out again last night.",
    },
  );
  const long = "The shop exports every invoice again with the six that failed because they had no address of their own";
  assert.equal(headlineIn(long), null, "one with nowhere to cut isn't cut in the middle");
  assert.equal(headlineIn(`${long.slice(0, 60)}…`), null, "nor is one that was");
});

test("words that are too long end with a thought, and never with three dots where one is there", () => {
  const says =
    "The arrow shows only under the pointer, a tooltip is one line, and a closed card has only its name on it";
  assert.equal(sentencesIn(says, 70), "The arrow shows only under the pointer, a tooltip is one line.");
  assert.equal(sentencesIn("It holds. The other one holds too, for as long as it's there", 20), "It holds.");
  assert.equal(sentencesIn("It holds", 20), "It holds.");
  assert.equal(sentencesIn("The table holds exactly 12,500 rows of invoices", 30), "The table holds exactly…");
  assert.equal(sentencesIn("Averyveryverylongwordwithnothingtocutitat andmore", 20).at(-1), "…");
});

test("an absence is the quiet stretch the words were written in, or the one just before you came back", () => {
  const at = (hour, minute = 0, day = 28) => new Date(2026, 11, day, hour, minute).getTime(),
    acts = [at(23, 0, 27), at(0, 40), at(8, 57), at(9, 5)];
  assert.deepEqual(awayIn(acts, at(3), at(9, 10)), { from: at(0, 40), to: at(8, 57) });
  assert.deepEqual(awayIn(acts, at(9, 1), at(9, 10)), { from: at(0, 40), to: at(8, 57) }, "written as you came back");
  assert.deepEqual(awayIn(acts.slice(0, 2), at(3), at(4)), { from: at(0, 40), to: null }, "you're still away");
  assert.equal(awayIn([at(9), at(9, 10)], at(9, 12), at(9, 15)), null, "ten minutes is none");
  assert.equal(awayIn([], at(9), at(9)), null);
  // Quiet once more after the words were written, which is another absence and not theirs.
  assert.deepEqual(awayIn(acts, at(9, 1), at(11)), { from: at(0, 40), to: at(8, 57) }, "you read for an hour");
  const evening = [at(20, 0, 27), at(23, 0, 27)];
  assert.deepEqual(awayIn(evening, at(23, 2, 27), at(5, 5)), { from: evening[0], to: evening[1] }, "you went to bed");
  assert.deepEqual(awayIn([at(0, 40)], at(0, 50), at(5)), { from: at(0, 40), to: null }, "written as you left");
  assert.equal(awaySays({ from: at(0, 40), to: at(8, 57) }), "12:40am to 8:57am");
  assert.equal(awaySays({ from: at(0, 40), to: null }, at(9)), "since 12:40am");
  assert.equal(awaySays({ from: at(18, 5, 25), to: at(8, 57) }), "Friday 6:05pm to Monday 8:57am");
});

test("a line of HQ's has its picture, also one on a line of its own, which is no line more", () => {
  const text = `# T

## While you were away

- ![Before](../a/one.png) ![The menu](../a/two.png) [The menu](../a/plan.md) stays put.
- Every invoice exports.

  ![Invoices](../b/three.png)
- Nobody tried it on a Mac.
`;
  assert.deepEqual(linesUnder(text, AWAY), [
    { says: "The menu stays put.", link: "../a/plan.md", picture: "../a/two.png" },
    { says: "Every invoice exports.", link: null, picture: "../b/three.png" },
    { says: "Nobody tried it on a Mac.", link: null },
  ]);
});
