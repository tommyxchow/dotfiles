// What the search finds, over docs read by the panel that reads them and requests from a real log. Run:
//   node --test herdr-app/mods/tc-search/found.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { SEARCHES } from "./searches.mjs";
import { findAll, style, text } from "../../test/fake-host.mjs";
import { opened } from "./opened.mjs";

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
