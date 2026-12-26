import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ORDER,
  busiest,
  frontIn,
  hoursOf,
  linesUnder,
  partOfDay,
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
  for (const text of ["# Today\n", '# Today\n\n<!-- today {"stories":[ -->\n', "# Today\n\n<!-- today {} -->\n"])
    assert.equal(frontIn(text), null);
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
