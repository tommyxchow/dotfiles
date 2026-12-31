import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";
import { UPDATES, withVersion, written } from "../../shared/doc-updates.js";

const { Updates, noStop, shortNews, updatesByDay, whenOf } = await loadMod("tc-docs/updates.js"),
  { parseDoc } = await loadMod("tc-docs/docs.js");
const HOME = "/fake/home",
  HOUR = 3_600_000,
  NOON = new Date(2026, 11, 20, 12).getTime(),
  text = (stands, news = "") => `# Nav\n\n${news && `**What changed:** ${news}\n\n`}## Where it stands\n\n${stands}\n`;
const versions = [
  [text("The nav is drawn."), NOON - 30 * HOUR],
  [text("I'm building the menu."), NOON - 3 * HOUR],
  [text("The menu is wider and has two rows."), NOON - 2 * HOUR],
  [text("Everything about it is live.", "the search finds [short words](#find)."), NOON - HOUR],
];
const told = new Updates(),
  updatesOf = (...of) => told.of(...of);
async function page(kept = versions) {
  const record = kept.reduce((record, [text, at]) => withVersion(record, text, at), null);
  const text = written({ "nav/plan.md": record });
  host.reset({
    home: HOME,
    readTextFile: async (path) => (path === `${HOME}/.local/state/docs-history/${UPDATES}` ? text : null),
  });
  await told.recall();
  const [now] = versions.at(-1);
  return { ...parseDoc("plan.md", now, 2026), path: `${HOME}/docs/nav/plan.md`, at: NOON };
}

test("a doc's top has what it says is new and then what came of the work before, without what was only being done", async () => {
  const doc = await page(),
    { rows, all } = updatesOf(doc, { result: "Everything about it is live." });
  assert.deepEqual(
    rows.map(({ words, own }) => [words, own]),
    [
      ["the search finds [short words](#find).", true],
      ["The menu is wider and has two rows", false],
      ["The nav is drawn", false],
    ],
  );
  assert.equal(rows[0].at, NOON - HOUR); // When that was said, and not when the file was saved last.
  assert.equal(all.length, 4);
});

test("what a doc says is new stands by when it was said, and stays there however old it is", async () => {
  const news = "the search finds short words.",
    said = [
      [text("The nav is drawn.", news), NOON - 50 * HOUR],
      ...["The menu is wider.", "Closing it is quick.", "A Mac draws it well."].map((stands, i) => [
        text(stands, news),
        NOON - (9 - i) * HOUR,
      ]),
    ],
    doc = { ...(await page(said)), news };
  assert.deepEqual(
    updatesOf(doc).rows.map(({ words }) => words),
    ["A Mac draws it well", "Closing it is quick", news],
  );
});

test("only what came since you read it is new, and nothing is in a doc you haven't read", async () => {
  const doc = await page(),
    isNew = (read) => updatesOf(doc, { read, isNews: read > 0 }).rows.map(({ isNew }) => isNew);
  assert.deepEqual(isNew(NOON - 2.5 * HOUR), [true, true, false]);
  assert.deepEqual(isNew(0), [false, false, false]);
});

test("with no history a doc has what it says itself, or nothing", async () => {
  await page();
  const doc = { path: `${HOME}/docs/other/plan.md`, news: "It's wider.", at: NOON };
  assert.deepEqual(
    updatesOf(doc).rows.map(({ words, at }) => [words, at]),
    [["It's wider.", NOON]],
  );
  assert.deepEqual(updatesOf({ ...doc, news: "" }), { rows: [], all: [] });
});

test("a day is said once for its rows, today has the time, and the open list goes by day", async () => {
  const at = [NOON - HOUR, NOON - 2 * HOUR, NOON - 26 * HOUR, NOON - 27 * HOUR].map((at) => ({ at }));
  assert.deepEqual(
    at.map((_, i) => whenOf(at, i, NOON)),
    ["11:00am", "10:00am", "Yesterday", ""],
  );
  assert.deepEqual(
    updatesByDay(at, NOON).map(({ name, rows }) => [name, rows.map(({ time }) => time)]),
    [
      ["Today", ["11:00am", "10:00am"]],
      ["Yesterday", ["10:00am", "9:00am"]],
    ],
  );
});

test("a long word on what changed is cut after a whole sentence, and its first is never cut", () => {
  const long = `${"One word more ".repeat(20)}ends.`;
  assert.equal(shortNews(`${long} And this.`), long);
  assert.equal(shortNews(`A short one. Two. ${long}`), "A short one. Two.");
  assert.equal(shortNews("A short one. Two."), "A short one. Two.");
});

test("a list that was cut off or written into is as good as none", async () => {
  const doc = await page(),
    kept = written({ "nav/plan.md": versions.reduce((record, [text, at]) => withVersion(record, text, at), null) });
  for (const bad of [`${kept}xx\n`, kept.trimEnd().slice(0, -9)]) {
    host.reset({ home: HOME, readTextFile: async () => bad });
    await told.recall();
    assert.equal(updatesOf(doc).rows.length, 1); // What it says itself.
  }
});

test("an update that only repeats another sentence of the summary isn't in the list", async () => {
  const doc = await page(),
    says = (result) => updatesOf(doc, { result }).all.map(({ words }) => words);
  assert.ok(says("It's live.").includes("The menu is wider and has two rows"));
  assert.ok(!says("It's live. The menu is wider and has two rows now.").includes("The menu is wider and has two rows"));
});

test("a row has no full stop unless it's more than one sentence", () => {
  assert.deepEqual(["One is.", "One is. Two are.", "And so on..."].map(noStop), [
    "One is",
    "One is. Two are.",
    "And so on...",
  ]);
});
