import { test } from "node:test";
import assert from "node:assert/strict";
import {
  firstOf,
  isDoing,
  linesIn,
  openingOf,
  recordIn,
  updatesFor,
  withSave,
  withVersion,
  written,
} from "./doc-updates.js";

const doc = ({ news = "", stands = "", more = "" }) =>
  `# Nav\n\nVerdict: good, nothing for you\n\n${news && `**What changed:** ${news}\n\n`}## Where it stands\n\n${stands}\n\n**Why you have this:** You asked.\n\n${more}\n`;
const after = (...versions) => versions.reduce((record, text, i) => withVersion(record, text, i + 1), null);
const lines = ({ all }) => all.map(({ at, says }) => `${at} ${says}`);

test("a doc opens with what it says changed and the sentence under Where it stands, a TL;DR or its title", () => {
  const { news, result } = openingOf(
    doc({ news: "the [menu](#menu) is wider.", stands: "The nav is live. A Mac is untried." }),
  );
  assert.deepEqual([news, result], ["The menu is wider", "The nav is live"]);
  assert.equal(openingOf("# T\n\n**TL;DR**\n\n- **Use a.** It's faster.\n- b\n").result, "Use a");
  assert.equal(openingOf("# T\n\n## TL;DR\n\nUse a. Then b.\n").result, "Use a");
  assert.equal(openingOf("# T\n\n**TL;DR:** use a. Then b.\n").result, "Use a");
  assert.equal(openingOf("# T\n\nPlain words\nthat wrap. More.\n\n## Next\n\nNo.\n").result, "Plain words that wrap");
  assert.equal(openingOf("# T\n\n## Next\n\nNot how it stands.\n").result, "");
  assert.equal(openingOf("# T\n\n```\nTL;DR: code\n```\n\n<!-- hidden words -->\n").result, "");
});

test("a date and a Now in front of a line go, since its row says when", () => {
  assert.equal(
    firstOf("**December 30, 9:27pm.** [The pool](a.mp4) plays at 4.5 seconds. Both are new."),
    "The pool plays at 4.5 seconds",
  );
  assert.equal(firstOf("**Now: the freeze at each update.** It's long."), "The freeze at each update");
  assert.ok(firstOf(`One ${"word ".repeat(60)}`).length <= 181);
});

test("each version that says something new is an update, and one that only says it another way replaces the last", () => {
  const record = after(
    doc({ stands: "The nav is drawn. Nothing is live." }),
    doc({ stands: "The nav is drawn. It's in review." }), // Its first sentence is the same.
    doc({ stands: "The nav is live since 5am on Windows." }),
    doc({ stands: "The nav is live since 5am on Windows and Mac." }),
    doc({ news: "the menu is wider.", stands: "The nav is live since 5am on Windows and Mac." }),
  );
  assert.deepEqual(lines(record), [
    "1 The nav is drawn",
    "4 The nav is live since 5am on Windows and Mac",
    "5 The menu is wider",
  ]);
});

test("a doc that moved keeps its updates, and one that's gone leaves none", () => {
  const text = doc({ stands: "The nav is live." }),
    docs = withSave(
      {},
      [
        { file: "a/plan.md", text },
        { file: "b/plan.md", text: doc({ stands: "Other." }) },
      ],
      1,
    );
  const moved = withSave(
    docs,
    [
      { file: "a/plan.md", text: null },
      { file: "c/plan.md", text },
      { file: "b/plan.md", text: null },
    ],
    2,
  );
  assert.deepEqual(Object.keys(moved), ["c/plan.md"]);
  assert.deepEqual(moved["c/plan.md"].all, [{ at: 1, says: "The nav is live" }]);
});

test("what was being done is told apart from what came of it", () => {
  for (const says of [
    "Just started, reading what you asked for",
    "I'm timing it",
    "Checking the tests",
    "I’m drawing",
    "Now I'm looking",
    "Reading how words are kept",
    "The menu is being drawn again",
    "One script is built and in review",
    "The nav is built, but it isn't live yet",
  ])
    assert.ok(isDoing(says), says);
  for (const says of ["Everything is live", "Nothing waits", "The fix is live", "Building the app is faster"])
    assert.ok(!isDoing(says), says);
});

test("the file gives back each doc's own record, and one that's full keeps every doc with its newest few", () => {
  const record = (at) => ({
    last: { news: "", result: "" },
    had: [],
    all: Array.from({ length: 9 }, (_, i) => ({ at: at + i, says: `Update ${i} of it` })),
  });
  const docs = { 'a "b"/plan.md': record(100), "c/plan.md": record(200) },
    read = linesIn(written(docs));
  assert.deepEqual(
    [...read].map(([file, line]) => [file, recordIn(line)]),
    Object.entries(docs),
  );
  const full = linesIn(written(docs, written(docs).length - 50));
  assert.deepEqual(
    [...full.values()].map((line) => recordIn(line).all.map(({ at }) => at)),
    [[106, 107, 108], docs["c/plan.md"].all.map(({ at }) => at)],
  );
  assert.equal(linesIn("0\n[]\n"), null);
});

test("a page shows the newest first and not what it says at its top already", () => {
  const record = after(
    doc({ stands: "The nav is drawn." }),
    doc({ stands: "The menu is wider." }),
    doc({ stands: "The nav is live." }),
  );
  assert.deepEqual(
    updatesFor(record, ["**The nav is live.** More."]).map(({ at }) => at),
    [2, 1],
  );
});

test("the list stays under its limit however many docs there are, and the ones with the oldest news go first", () => {
  const docs = Object.fromEntries(
      Array.from({ length: 50 }, (_, i) => [
        `d${i}.md`,
        {
          last: { news: "", result: "" },
          all: Array.from({ length: 9 }, (_, n) => ({ at: i * 100 + n, says: `Thing ${n}` })),
        },
      ]),
    ),
    text = written(docs, 2000),
    kept = [...linesIn(text).keys()];
  assert.ok(text.length <= 2010, String(text.length));
  assert.ok(kept.includes("d49.md") && !kept.includes("d0.md"));
});
