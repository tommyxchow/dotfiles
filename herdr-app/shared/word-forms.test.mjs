import { test } from "node:test";
import assert from "node:assert/strict";
import { formsOf, isSlip, isSwap } from "./word-forms.js";

test("the forms of a word find each other, whichever is typed", () => {
  const families = [
    "theme themes",
    "scroll scrolls scrolled scrolling",
    "review reviews reviewed reviewing",
    "drag drags dragged dragging",
    "copy copies copied copying",
    "save saves saved saving",
    "use uses used using",
    "box boxes boxed",
    "commit commits committed committing",
    "control controls controlled",
    "cancel cancels canceled cancelled",
    "tie ties tied tying",
    "agree agreed agreeing",
    "paste pasted pasting",
    "PR PRs".toLowerCase(),
    "evening evenings",
    "echo echoes",
  ];
  for (const family of families) {
    const all = family.split(" ");
    for (const one of all)
      assert.deepEqual(
        all.filter((other) => !formsOf(one).includes(other)),
        [],
        one,
      );
  }
});

test("another word isn't a form of it, either way round", () => {
  const apart = [
    ["using", "us"],
    ["uses", "us"],
    ["news", "new"],
    ["theme", "them"],
    ["themed", "them"],
    ["evening", "even"],
    ["seed", "see"],
    ["thing", "the"],
    ["caring", "car"],
    ["hoping", "hop"],
    ["string", "str"],
    ["need", "nee"],
    ["speed", "spe"],
    ["shed", "she"],
    ["review", "reviewer"],
    ["2026", "202"],
  ];
  for (const [a, b] of apart)
    assert.deepEqual([formsOf(a).includes(b), formsOf(b).includes(a)], [false, false], `${a} ${b}`);
});

test("a slip is a letter more, less, other or swapped, and a swap only the last or a letter doubled", () => {
  assert.deepEqual(
    ["pictrue", "pictre", "pictuure", "pivture", "picttre"].map((one) => isSlip(one, "picture", 1)),
    [true, true, true, true, true],
  );
  assert.equal(isSlip("pitcrue", "picture", 1), false);
  assert.deepEqual(
    ["pictrue", "pictuure", "scrol", "lines", "pictre"].map((one, i) =>
      isSwap(one, ["picture", "picture", "scroll", "lanes", "picture"][i]),
    ),
    [true, true, true, false, false],
  );
});
