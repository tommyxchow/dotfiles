// Tests for what presses.mjs presses and what it takes for an error, with no window. Run: node --test herdr-app/presses.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { ON, failedIn, howItWent, pressesFrom, saysOf, thrownIn } from "./presses.mjs";
import { statements } from "./parts/tc-parts/worst-day.js";
import { loadMod } from "./test/fake-host.mjs";

test("a seed is the same presses each time, and another seed is others", () => {
  assert.deepEqual(pressesFrom(7, 200), pressesFrom(7, 200));
  assert.notDeepEqual(pressesFrom(7, 200), pressesFrom(8, 200));
});

test("no press closes the window, is a second one on the same spot, or copies or pastes for real", () => {
  for (let seed = 0; seed < 50; seed++) {
    const all = pressesFrom(seed, 300),
      spots = all.filter((one) => one.press).map((one) => one.press);
    for (const [x, y] of spots) {
      assert.ok(x >= 8 && x < 1912 && y >= 8 && y < 1072, `${x},${y} is inside the window`);
      assert.ok(x <= 1760 || y >= 48, `${x},${y} isn't on the window's own buttons`);
    }
    spots
      .slice(1)
      .forEach(([x, y], i) => assert.ok(Math.hypot(x - spots[i][0], y - spots[i][1]) >= 12, `seed ${seed}`));
    for (const { key } of all) assert.ok(!key || ["escape", "down", "up", "backspace", "enter"].includes(key));
  }
});

test("each page is pressed, and first down its middle, where a card opens as another closes", () => {
  const all = pressesFrom(1, 72),
    pages = all.flatMap((one, i) => (one.do ? [i] : []));
  assert.equal(pages.length, 6);
  for (const at of pages) {
    const down = all.slice(at + 1, at + 8).map((one) => one.press);
    assert.ok(
      down.every((spot, i) => spot && (!i || spot[1] > down[i - 1][1])),
      saysOf(all[at]),
    );
  }
});

test("on long docs each of them is opened, with the list between two", () => {
  const does = pressesFrom(1, 96, undefined, ON.docs.pages)
    .filter((one) => one.do)
    .map(saysOf);
  for (const name of ["huge-a", "heavy-a", "pair", "links"]) assert.ok(does.some((says) => says.includes(`/${name}/`)));
  assert.equal(does.filter((says) => says.endsWith("press=home")).length, 4);
});

test("the crowded day reaches the statements doc with a six-way choice", async () => {
  const { parseDoc } = await loadMod("tc-docs/docs.js");
  const { questionsIn } = await loadMod("tc-docs/questions.js");
  const route = pressesFrom(1, 96, undefined, ON.heavy.pages).find((step) => step.do?.[0].includes("/statements/"));
  assert.ok(route, "presses reach the statements doc");
  const doc = parseDoc("statements/plan.md", statements(), 2026);
  assert.deepEqual(
    questionsIn(doc).map((q) => q.options.length),
    [6],
  );
});

test("a panel's error counts, and a slow draw on a busy computer doesn't", () => {
  const lines = [
    { panel: "tc-docs", says: "element was already added to a parent", trace: ["own.js:1"] },
    { panel: "tc-side", says: "render took too long and was interrupted" },
    { panel: "window", says: "the window keeps standing still for over 100ms" },
  ];
  assert.deepEqual(failedIn(`${lines.map((one) => JSON.stringify(one)).join("\n")}\n{"panel":"tc-`), [
    "tc-docs: element was already added to a parent at own.js:1",
  ]);
  const log = [
    "\x1b[31mERROR\x1b[0m unhandled rejection in gpui.spawn: cx.notify(entity) expects a live Entity",
    "    at listens (C:/x/home/mods/tc-side/own.js?v=4:302:21)",
    "WARN handler failed: TypeError: cannot read property 'x' of undefined",
    "WARN a reload stranded script tasks that will never settle",
    "INFO tc-side: gh run list failed",
  ];
  assert.deepEqual(thrownIn(log.join("\n")), [
    "ERROR unhandled rejection in gpui.spawn: cx.notify(entity) expects a live Entity at listens (mods/tc-side/own.js?v=4:302:21)",
    log[2],
  ]);
});

test("a run in the Linux that broke before its first press fails, as it does here, and never passes for skipped", () => {
  const ok = "presses: ok, 104 presses at random and 1 install with no error in 17 seconds, seed 7.";
  assert.deepEqual(howItWent(["panels: 5s", ok, "This held the timing window for 1 minute."], 0), {
    code: 0,
    words: ok,
  });
  const bad = ["presses: FAILED after 3 presses, 2 seconds, seed 7:", "  tc-side: not a function"];
  assert.deepEqual(howItWent([...bad, "This held the timing window for 1 minute."], 1), {
    code: 1,
    words: bad.join("\n"),
  });
  assert.throws(
    () => howItWent(["panels: 5s", "Error: try.sh wait: the window is up but reports errors", "    at x"], 1),
    /reports errors/,
  );
});
