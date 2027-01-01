// What the search finds, over docs read by the panel that reads them and requests from a real log. Run:
//   node --test herdr-app/mods/tc-search/found.test.mjs

import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { SEARCHES } from "../../test/searches.mjs";
import { findAll, style, text } from "../../test/fake-host.mjs";
import { look, Words } from "../../shared/words.js";
import { opened } from "../../test/opened.mjs";

// A busy runner can spend the 6 ms for descriptions on the first row alone.
// Only the slow-draw test advances the clock between rows.
beforeEach((t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
});

test("a search still on the previous code never sees the packed lists during an update", async (t) => {
  const { tell, told } = await import("../../shared/tell.js");
  const previous = "tc.docs.words";
  tell(previous, new Words());
  t.after(() => globalThis.tcTold.by.delete(previous));
  const { search } = await opened(t, {
    docs: [{ path: "garden/plan.md", text: "# Garden\n\nPear trees.\n", ago: 1 }],
    requests: [],
  });
  assert.ok(search.docWords().has("pear"));
  assert.ok(!told(previous), "the old search falls back to titles and lets go of the old index");
});

test("each of the searches has what it should first", async (t) => {
  const search = await opened(t),
    missed = [];
  for (const [typed, group, first, never] of SEARCHES) {
    search.type(typed);
    const titles = search.titles(group);
    if (titles[0] !== first || titles.includes(never))
      missed.push(`${typed}: ${titles.slice(0, 3).join(" | ") || "nothing"}`);
  }
  t.diagnostic(`${SEARCHES.length - missed.length} of ${SEARCHES.length} right`);
  assert.deepEqual(missed, []);
});

const marked = (tree) => findAll(tree, (n) => style(n, "rounded") === 4 && style(n, "bg") && text(n)).map(text);

test("slow draws finish the descriptions and keep them while another search runs", async (t) => {
  const docs = Array.from({ length: 127 }, (_, i) => ({
    path: `sample-${i}/plan.md`,
    text: `# Volume ${i}\n\nThe question tool in chapter ${i}.\n`,
    ago: i,
  }));
  const requests = [{ number: 777, ago: 1000, title: "A choice", said: "Use the question tool in the demo." }];
  const { type, draw, search, cx, save, read, tick } = await opened(t, { docs, requests });
  const other = new Words();
  other.add({ key: "elsewhere", title: "Orchard" });
  type("question tool");
  // Enough time for one new line per draw. A different lookup can run between any two draws.
  let now = Date.now();
  t.mock.method(Date, "now", () => (now += 5));
  for (let i = 0; i < 10; i++) {
    look("orchard", [other]);
    if (i) search.point(search.rows[i % 8], cx);
    const tree = draw(),
      shown = text(tree);
    assert.match(shown, /Show 119 more/);
    assert.equal(marked(tree).filter((word) => word === "question").length, Math.min(i + 1, 9));
    if (i < 8) continue;
    assert.match(shown, /in the demo/);
    for (let n = 0; n < 8; n++) assert.ok(shown.includes(`in chapter ${n}.`));
  }
  save({ ...docs[4], ago: 0, text: "# Volume 4\n\nThe question tool now has an answer.\n" });
  save({ path: "later/plan.md", ago: 150, text: "# Accessories\n\nA question about a toolbox.\n" });
  await read();
  tick();
  const updated = text(draw());
  assert.match(updated, /now has an answer/);
  assert.doesNotMatch(updated, /in chapter 4/);
  assert.equal(updated.match(/in chapter/g)?.length, 7);
  assert.match(updated, /in the demo/);
});

test("typing another part of the same word moves the marks in the title and the line", async (t) => {
  const docs = [{ path: "fruit/plan.md", ago: 0, text: "# Pineapple\n\nA pineapple farm.\n" }];
  const { type, draw } = await opened(t, { docs, requests: [] });
  type("apple farm");
  assert.deepEqual(marked(draw()), ["apple", "apple", "farm"]);
  type("pineapple farm");
  assert.deepEqual(marked(draw()), ["Pineapple", "pineapple", "farm"]);
});

test("a change in which spellings match replaces the line and its marks", async (t) => {
  const docs = [
    { path: "fruit/plan.md", ago: 1, text: "# Fruit\n\nA lantren by the gate.\n\nA lantern by the sycamore.\n" },
  ];
  const { type, draw, save, read, tick } = await opened(t, { docs, requests: [] });
  type("lantern");
  assert.deepEqual(marked(draw()), ["lantren"]);
  for (const name of ["shed", "barn"]) save({ path: `${name}/plan.md`, ago: 0, text: `# ${name}\n\nA lantern.\n` });
  await read();
  tick();
  const tree = draw();
  assert.match(text(tree), /A lantern by the sycamore/);
  assert.deepEqual(marked(tree), ["lantern", "lantern", "lantern"]);
  // The line by the sycamore still matches, but now the earlier one wins again.
  save({ path: "shed/plan.md", ago: 1, text: "# Shed\n\nA spade.\n" });
  await read();
  tick();
  assert.match(text(draw()), /A lantren by the gate/);
});

test("a new way to split a word can change the marks even in text joined by Markdown", async (t) => {
  const docs = [{ path: "route/plan.md", ago: 1, text: "# Route\n\nOne railway near the ra**il** way.\n" }];
  const { type, draw, save, read, tick } = await opened(t, { docs, requests: [] });
  type("railway");
  assert.deepEqual(marked(draw()), ["railway"]);
  save({ path: "travel/plan.md", ago: 2, text: "# Travel\n\nA rail way.\n" });
  await read();
  tick();
  assert.deepEqual(marked(draw()), ["railway", "rail way", "rail way"]);
});

test("a previously hidden match can win when a spelling becomes eligible again", async (t) => {
  const docs = [
    {
      path: "fruit/plan.md",
      ago: 0,
      text: "# Fruit\n\n[A link](lantern) near the lan**tren**.\n\nA lantern by the tree.\n",
    },
    { path: "barn/plan.md", ago: 1, text: "# Barn\n\nA lantren beside the lantern.\n" },
    { path: "shed/plan.md", ago: 2, text: "# Shed\n\nA lantern.\n" },
  ];
  const { type, draw, save, read, tick } = await opened(t, { docs, requests: [] });
  type("lantern");
  assert.match(text(draw()), /A lantern by the tree/);
  save({ ...docs[2], ago: 0, text: "# Shed\n\nA spade.\n" });
  await read();
  tick();
  assert.match(text(draw()), /A link near the lantren/);
});

test("a doc found by what it says has that line under its title, and opens there", async (t) => {
  const { search, cx, type, draw, titles } = await opened(t);
  type("raising lane");
  assert.equal(titles("Docs")[0], "The kanban board");
  const tree = draw();
  assert.match(text(tree), /the board has raised lanes with a soft shadow/);
  assert.ok(marked(tree).includes("raised") && marked(tree).includes("lanes"), marked(tree).join());
  // What the row's press is given, since the page that opens it is another panel's.
  const item = search.rows.find(({ title }) => title === "The kanban board"),
    opens = [];
  search.go({ ...item, go: (line) => opens.push(line) }, cx);
  assert.deepEqual(opens, [13]);
});

test("with nothing that has every word, the closest show under a line that says so", async (t) => {
  const { type, draw, titles } = await opened(t),
    says = /Nothing has all of these words\. These have the most of them\./;
  type("swim club");
  assert.doesNotMatch(text(draw()), says);
  type("swim club gondola");
  assert.match(text(draw()), says);
  assert.equal(titles("Docs")[0], "Swim club timetable");
  type("gondola");
  assert.doesNotMatch(text(draw()), says);
});

test("a doc that's saved while the search is up is found without another letter", async (t) => {
  const { type, draw, titles, save, read, tick } = await opened(t);
  type("quokkas");
  draw();
  assert.deepEqual(titles("Docs"), []);
  save({ path: "zoo/plan.md", text: "# The zoo\n\nA quokka moved in.\n", ago: 0 });
  await read();
  tick();
  assert.match(text(draw()), /A quokka moved in/);
});

test("typing between a save and the next refresh still finds the new doc", async (t) => {
  const { type, draw, titles, save, read, tick } = await opened(t);
  draw();
  for (const [folder, query, title, body] of [
    ["island", "quokka", "Island wildlife", "A quokka lives here."],
    ["coast", "lighthouse", "Lighthouse repairs", "Replace the lamp."],
  ]) {
    save({ path: `${folder}/plan.md`, text: `# ${title}\n\n${body}\n`, ago: 0 });
    await read();
    type(query);
    draw();
    tick();
    assert.deepEqual(titles("Docs"), [title]);
  }
});
