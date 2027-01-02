// The check for empty room finds what looks uneven, and lets be what only seems to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEFT, MEANT, emptyRoom, isLeft, unmeant, unmeasured } from "./room.mjs";

// What ink.mjs reads from the photos of a line of words whose letters stand on `foot`, and of an icon.
let key = 0;
const words = (says, left, foot, { wide = 60, size = 14, inside = [], ...more } = {}) => ({
    kind: "words",
    part: "p",
    says,
    size,
    ink: { left, right: left + wide, top: foot - 9, bottom: foot + 1 },
    lines: [{ left, right: left + wide - 1, top: foot - 9, bottom: foot, foot }],
    chain: [[`k${key++}`, null], ...inside.map((id) => [id, id])],
    scrolls: [],
    column: null,
    page: true,
    ...more,
  }),
  icon = (says, left, top, more) => ({
    kind: "icon",
    part: "p",
    says: `mods/x/${says}.svg`,
    ink: { left, right: left + 14, top, bottom: top + 14 },
    chain: [[`k${key++}`, null]],
    scrolls: [],
    ...more,
  }),
  box = (says, left, top, wide, tall, more) => ({
    part: "p",
    id: says,
    says,
    box: { left, top, right: left + wide, bottom: top + tall },
    corners: [8, 8, 8, 8],
    cut: [false, false, false, false],
    scrolls: [],
    line: null,
    ...more,
  }),
  rule = (top, more) => box("rule", 10, top, 400, 1, more);
// The page, which everything is in.
const PAGE = box("page", 0, 0, 420, 900, { stretches: true });
const says = (leaves, ...shapes) => emptyRoom(leaves, [PAGE, ...shapes]).map(({ says }) => says);

test("a line with more room over it than under it is found, as in the sidebar under Reads on 12/28", () => {
  const reads = words("One page wins.", 40, 100),
    agents = (foot) => words("Agents", 40, foot);
  assert.deepEqual(says([reads, agents(161)], rule(133)), [
    "the line between “One page wins.” and “Agents” has 32px over it and 18px under it",
  ]);
  assert.deepEqual(says([reads, agents(147)], rule(119)), []);
});

test("a line under what scrolls is held to the last row only where all of it is in sight", () => {
  const list = (stretches) => ({ scrolls: [{ id: "list", stretches }] }),
    last = words("Last", 40, 100, list(false)),
    next = words("Next", 40, 161);
  assert.equal(says([last, next], rule(133)).length, 1);
  assert.deepEqual(
    says([last, { ...words("Under the edge", 40, 0, list(false)), ink: null, lines: [] }, next], rule(133)),
    [],
  );
  // As tall as its room, so what's under the last row is what was left.
  assert.deepEqual(says([words("Last", 40, 100, list(true)), next], rule(133)), []);
});

test("a line on the edge of a box, or partway across, parts nothing", () => {
  const over = words("Over", 40, 100),
    under = words("Under", 40, 161);
  assert.deepEqual(says([over, under], { ...rule(133), box: { left: 40, right: 120, top: 133, bottom: 134 } }), []);
  assert.deepEqual(says([over, under], rule(133), box("card", 10, 133, 400, 60, { stretches: true })), []);
});

test("an upright line in a bar with more room on one side is found, as beside \u201c28 changes\u201d on 12/28", () => {
  const upright = box("rule", 120, 20, 1, 16),
    count = (left) => words("28 changes", left, 33, { wide: 70 }),
    close = words("Close", 133, 33, { wide: 30 });
  assert.deepEqual(says([count(20), close], upright), [
    "the line between “28 changes” and “Close” has 30px left of it and 12px right of it",
  ]);
  assert.deepEqual(says([count(38), close], upright), []);
  assert.deepEqual(says([close], upright), [], "with nothing on one side it parts nothing");
});

test("a button is measured in a wrapper of its own size too, as “Go through 3” was on 12/28", () => {
  const label = words("Go through 3", 22, 33, { wide: 78 });
  const button = (id) => box(id, 10, 16, 122, 24);
  assert.deepEqual(says([label], button("go-through"), button("go-through-tip")).slice(0, 1), [
    "the button “Go through 3” has 12px left of its label and 32px right of it",
  ]);
});

test("a button is measured in the top row of its page too", () => {
  const label = words("Go through 3", 22, 33, { wide: 78 });
  const found = emptyRoom([label, words("One page wins.", 40, 100)], [box("go-through", 10, 16, 122, 24)]);
  assert.deepEqual(
    found.map(({ id }) => id),
    ["go-through"],
  );
  const row = box("row", 10, 16, 122, 24, { cut: [false, false, true, true] });
  assert.deepEqual(emptyRoom([label, words("One page wins.", 40, 100)], [row]), [], "but not one that's cut there");
});

test("the row over a page is no button, however close its parts stand", () => {
  const label = words("All", 38, 33, { wide: 92 }),
    row = (id) => says([label], box(id, 10, 16, 122, 24));
  assert.deepEqual(row("go"), ["the button “All” has 28px left of its label and 2px right of it"]);
  assert.deepEqual(row("page-bar"), []);
});

test("a reply covering the end of a floating bar doesn't turn the visible part into a lopsided button", () => {
  const label = words("Comment", 42, 120, { isOver: true }),
    bar = box("tools", 30, 96, 91, 38, { floats: true });
  assert.deepEqual(says([label], bar), ["the button “Comment” has 12px left of its label and 19px right of it"]);
  assert.deepEqual(says([label], { ...bar, cut: [true, true, false, false] }), says([label], bar));
  for (const cut of [
    [false, true, true, false],
    [true, false, false, true],
  ])
    assert.deepEqual(says([label], { ...bar, cut }), []);
});

test("a page whose boxes never came is no even one", () => {
  const leaves = [words("One page wins.", 40, 100)];
  assert.deepEqual(unmeasured(leaves, []), ["p"]);
  assert.deepEqual(unmeasured(leaves, [PAGE]), []);
  assert.deepEqual(unmeasured([...leaves, words("CPU", 40, 100, { part: "foot" })], [PAGE]), [], "one can have none");
  assert.deepEqual(unmeasured(leaves, [PAGE], ["p"]), ["p"], "or came in part");
});

test("what's let be is only as uneven as it was, and only where it was", () => {
  const upright = (id, by) => ({ kind: "upright", id, by, part: "p" });
  assert.deepEqual(
    [4, 14, 40].map((by) => isLeft(upright("find-steps", by))),
    [true, false, false],
  );
  const line = (part) => ({ kind: "line", id: "changes", by: 57, part });
  assert.equal(unmeant([line("changes-page: Commenting on lines, One"), line("changes-page: Files")]).length, 1);
});

test("the old heading stands apart, but the new heading stays close to its paragraph", () => {
  const gap = (piece, by) => ({
    kind: "box",
    part: "docs-page: Headings before and after a change, New paragraphs above a renamed heading",
    id: `part-~/docs/ferry/plan.md|${piece}`,
    by,
  });
  const odd = [gap(1, 11), gap(0, 20), gap(3, 11), gap(4, 25)];
  assert.deepEqual(unmeant([gap(0, 11), gap(3, 4), gap(4, 9), ...odd]), odd);
});

test("a letter by itself stands on its lowest pixel, and not on the bar of an A", () => {
  const letter = words("A", 14, 24, { wide: 9 });
  letter.lines[0].bottom = 27;
  assert.deepEqual(says([letter], box("choice", 10, 11, 18, 23, { corners: [6, 6, 6, 6] })), []);
});

test("two letters on a doc's small picture stand on their lowest pixel, but for one with a tail", () => {
  const seen = (two) => {
    const letters = words(two, 14, 19, { wide: 11, size: 11 }); // The bar of the T.
    Object.assign(letters.lines[0], { top: 18, bottom: 26 });
    return says([letters], box("tile", 10, 12, 20, 20, { corners: [4, 4, 4, 4] }));
  };
  for (const two of ["Tr", "Tt", "Ta", "T2"]) assert.deepEqual(seen(two), [], two);
  for (const two of ["Ty", "Qt"]) assert.equal(seen(two).length, 1, two);
});

test("a hole in a floating bar is found, even on both sides of its words, as beside “28 changes” on 12/28", () => {
  const over = { floats: true },
    bar = box("bar", 10, 10, 330, 36, over),
    arrow = icon("chevron-down", 30, 21, { isOver: true }),
    close = words("Close", 290, 33, { wide: 30, isOver: true }),
    count = (left) => words("28 changes", left, 33, { wide: 70, isOver: true });
  assert.deepEqual(says([arrow, count(130), close], bar), [
    "a bar has 90px with nothing in it between “28 changes” and “Close”",
  ]);
  assert.deepEqual(says([arrow, count(60), words("Close", 150, 33, { wide: 30, isOver: true })], bar), []);
});

test("a box with more room at one end is found, and one that's cut or has something over it isn't", () => {
  const inIt = [words("First", 30, 39), words("Last", 30, 79)],
    card = box("card", 10, 10, 200, 100);
  assert.deepEqual(says(inIt, card), ["the box “card” has 20px over “First” and 30px under “Last”"]);
  assert.deepEqual(says(inIt, box("card", 10, 10, 200, 90)), []);
  assert.deepEqual(says(inIt, { ...card, cut: [false, false, true, true] }), []);
  assert.deepEqual(says(inIt, card, box("menu", 100, 60, 200, 100, { floats: true })), []);
});

test("a card with words at one end and a button at the other may have the line's own room over its letters", () => {
  const card = (tall) => box("card", 10, 10, 200, tall),
    title = words("Title", 30, 36), // 17 over its letters.
    button = box("do", 30, 80, 80, 28);
  assert.deepEqual(says([title], card(109), button), []);
  assert.deepEqual(says([title], card(100), button), ["the box “card” has 17px over “Title” and 2px under “do”"]);
});

test("a row that's lit at one end of a menu doesn't make it uneven", () => {
  const rows = [words("Lit", 30, 33), words("Not lit", 30, 61)];
  assert.deepEqual(says(rows, box("menu", 10, 10, 200, 66), box("lit", 14, 14, 192, 28)), []);
});

test("a label off the middle of its button is found, and not one in a field or a row as wide as its list", () => {
  const go = words("Go through 3", 22, 33, { wide: 80 }),
    button = (wide, more) => box("go", 10, 14, wide, 28, more);
  assert.deepEqual(says([go], button(124)), [
    "the button “Go through 3” has 12px left of its label and 32px right of it",
  ]);
  assert.deepEqual(says([go], button(104)), []);
  assert.deepEqual(says([go], button(124, { isField: true })), []);
  assert.deepEqual(says([go], button(124), box("list", 6, 10, 132, 200, { stretches: true })), []);
});

test("one of a list that stands further off is found, and not one of another kind or size", () => {
  const rows = (...feet) => feet.map((foot, i) => words(`Row ${i}`, 40, foot, { inside: [`row-ask-${i}`, "list"] }));
  assert.deepEqual(says(rows(50, 80, 118)), ["“Row 2” is 28px under “Row 1”, and “Row 1” 20px under “Row 0”"]);
  assert.deepEqual(says(rows(50, 80, 110)), []);
  assert.deepEqual(says([...rows(50, 80, 110), words("Later", 40, 170, { inside: ["later-1", "list"] })]), []);
});

test("a column kept for an icon with nothing in it is found, as in the row under Unpushed on 12/28", () => {
  const row = (leaves) => words("5 commits", 40, 33, { column: { wide: 22, leaves } }),
    mark = icon("git-commit", 16, 21);
  assert.deepEqual(says([row([])]), ["“5 commits” has a column of 22px before it with nothing in it"]);
  assert.deepEqual(says([row([mark.chain[0][0]]), mark]), []);
  assert.deepEqual(says([row([]), mark]), [], "one that's laid over the row");
});

test("a row with its heading's own icon is found, as each cloud agent was on 12/28", () => {
  const heading = (id, top, says) => ({
      ...icon(says, 16, top),
      chain: [
        [`k${key++}`, null],
        [id, `section-${id}`],
      ],
    }),
    list = [heading("cloud", 20, "cloud"), icon("fox", 16, 50), heading("reviews", 90, "pull"), icon("star", 16, 120)];
  assert.deepEqual(says(list), []);
  assert.deepEqual(says([heading("prs", 20, "chevron-down"), icon("chevron-down", 16, 50)]), [], "an arrow folds each");
  assert.deepEqual(says([...list, icon("pull", 380, 120)]), [], "at a row's other end it's another thing");
  assert.deepEqual(says([...list, icon("cloud", 16, 150)]), [], "nor is it one further up, under another heading");
  assert.deepEqual(says([...list, icon("pull", 16, 150)]), [
    "a row under reviews has its heading's own icon, pull.svg",
  ]);
});

test("what's meant is let be by what it's called, and each line in that list says why", () => {
  for (const { kind, id, why } of [...MEANT, ...LEFT]) {
    assert.ok(["line", "upright", "box", "button", "between", "column", "hole"].includes(kind) && id instanceof RegExp);
    assert.ok(why.length > 20, `${id} has its reason`);
  }
  const table = (by) => ({ kind: "line", id: "section-table", part: "home-page: Agents, Table", by, says: "" });
  assert.deepEqual(unmeant([table(5), table(8)]), [table(8)], "the z of one asleep, and no more than that");
  const gap = (id, by, part = "p") => ({ kind: "between", id, by, part, says: "" }),
    meant = [{ kind: "between", id: /^row-/, by: 8, part: /^p/, why: "" }];
  const left = [gap("other", 8), gap("row-1", 14), gap("row-1", 8, "q"), { ...gap("row-1", 8), kind: "box" }];
  assert.deepEqual(unmeant([gap("row-1", 8.4), ...left], meant), left, "only that much of it, there");
});
