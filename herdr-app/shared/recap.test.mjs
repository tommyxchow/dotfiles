// The biggest things of a day and their pictures. Run: node --test herdr-app/shared/recap.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { MOST, aboutOf, biggestOf, isClear, viewIn } from "./recap.js";

const line = (title, more = {}) => ({ id: title, title, kind: "live", main: true, ...more }),
  shot = (more) => ({ src: "../a/menu.png", size: [1280, 720], ...more }),
  sheet = (...panels) => ({ panels: panels.map(([cap, ...box]) => ({ cap, box })), marks: [] });

test("of a comparison sheet the page shows what came out, never the Before", () => {
  const { view } = viewIn(sheet(["Before: It jumped", 80, 300, 1000, 560], ["After: It stays", 1160, 300, 1000, 560]));
  assert.deepEqual(view, [1164, 304, 992, 552], "without the sheet's own frame");
  assert.deepEqual(viewIn(sheet(["Before", 80, 300, 1000, 560])), { isSheet: true }, "one with only a Before has none");
  assert.deepEqual(viewIn(sheet(["After", 80, 300, 2080, 220])), { isSheet: true }, "and a strip says nothing");
  assert.deepEqual(
    viewIn(sheet(["Today: it jumps", 80, 300, 1000, 560], ["a. It waits", 1160, 300, 1000, 560])).view,
    [1164, 304, 992, 552],
  );
  for (const broken of [{ panels: null }, { panels: [{}] }, { panels: "x" }, { marks: 3 }, 7])
    assert.deepEqual(viewIn(broken), {});
  assert.deepEqual(viewIn(null), {}, "a picture that's no sheet is shown whole");
});

test("a photo with a mark drawn on it is never the one shown by itself", () => {
  const two = sheet(["After: The rows", 80, 300, 1000, 560], ["After: The page", 1160, 300, 1000, 560]),
    on = (...box) => ({ ...two, marks: [...two.marks, { n: "", box }] });
  assert.deepEqual(viewIn(on(900, 400, 16, 120)).view, [1164, 304, 992, 552]);
  assert.deepEqual(viewIn({ panels: two.panels.slice(0, 1), marks: on(900, 400, 16, 120).marks }), { isSheet: true });
});

test("a light page gets the sheet's light photo where it has one", () => {
  const its = viewIn(sheet(["Page, light", 80, 300, 1000, 400], ["Page, dark", 80, 900, 1000, 400]));
  assert.equal(its.view[1], 904);
  assert.equal(its.viewLight[1], 304);
  assert.equal(viewIn(sheet(["After", 80, 300, 1000, 400])).viewLight, undefined);
});

test("a sheet with nothing to show by itself is told in words, and so is a tiny picture", () => {
  assert.ok(isClear(shot()));
  assert.ok(isClear(shot({ src: "../a/before-after.png", view: [84, 304, 992, 552] })));
  assert.ok(!isClear(shot({ src: "../a/before-after.png" })));
  assert.ok(!isClear(shot({ isSheet: true })));
  assert.ok(!isClear(shot({ size: [320, 180] })));
  assert.ok(!isClear(null));
  assert.ok(!isClear(shot({ src: "../menu/comparison.png" })));
  assert.ok(!isClear(shot({ size: [3950, 4308], view: [84, 280, 3782, 3944] })), "nor is a wall of small ones");
  assert.ok(!isClear(shot({ src: "../today-colors/page.png" })), "and a picture of the page itself isn't shown in it");
});

test("the biggest are the best of each part first: seen, said plainly, and never a chore or a commit's words", () => {
  const groups = [
      {
        name: "Docs",
        lines: [line("All 474 docs checked", { picture: shot() }), line("Drafts open as a page", { picture: shot() })],
      },
      { name: "Home", lines: [line("Keep the total right", { rough: true }), line("The board stays put")] },
      {
        name: "Mail",
        lines: [line("Receipts go out"), line("Tiny", { main: false }), line("Broken", { kind: "wrong" })],
      },
    ],
    titles = biggestOf(groups).map(({ title }) => title);
  assert.deepEqual(titles.slice(0, 3), ["Drafts open as a page", "The board stays put", "Receipts go out"]);
  assert.ok(!titles.includes("Tiny") && !titles.includes("Broken"));
  const many = [{ name: "", lines: Array.from({ length: 40 }, (_, i) => line(`Change number ${i}`)) }];
  assert.equal(biggestOf(many).length, MOST);
});

test("the headline's picture is of what it's about, and of nothing where that isn't sure", () => {
  const lines = [
    line("The cart opens faster"),
    line("Today opens with what happened and shows whole pictures of the day"),
  ];
  assert.equal(aboutOf("Today shows your whole day, small things too", lines), lines[1]);
  assert.equal(aboutOf("A quiet week for the shop", lines), null);
});
