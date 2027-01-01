// What a doc said before, against what it says now.
// Run: node --test herdr-app/mods/tc-docs/was.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { cpuMs } from "../../test/cpu-ms.mjs";
import { loadMod } from "../../test/fake-host.mjs";

const { changedWords, isSmall, whatChanged, LOST } = await loadMod("tc-docs/was.js");

const words = (was, now) =>
  changedWords(was, now)?.map(({ from, to, was, small }) => `${was}→${now.slice(from, to)}${small ? " (small)" : ""}`);

test("only the words that changed are marked, each with what stood there", () => {
  assert.deepEqual(words("Orders after 5pm wait.", "Orders after 3pm wait."), ["5pm→3pm"]);
  assert.deepEqual(words("It holds for a day.", "It holds for two hours, and then it stops."), [
    "a day→two hours, and then it stops",
  ]);
  assert.deepEqual(words("Weekends count too.", "Weekends don't count too."), ["→don't"]);
  assert.deepEqual(words("Mail them the day and the hour.", "Mail them the day."), ["and the hour→"], "only taken out");
  assert.deepEqual(words("Same words.", "Same words."), []);
});

test("a word or two between two changes goes with them, and bold alone is no change", () => {
  assert.deepEqual(words("The page says a range of days there.", "The page says one last day there."), [
    "a range of days→one last day",
  ]);
  assert.deepEqual(words("Pick the red one.", "Pick the **red** one."), []);
});

test("a quote is marked with both of its marks", () => {
  assert.deepEqual(
    words(
      "It shows a range, like “in 3 to 5 days”, there.",
      "It shows the last day it can be, like “by Friday”, there.",
    ),
    ["a range, like “in 3 to 5 days”→the last day it can be, like “by Friday”"],
  );
});

test("one that's written anew has no marks of its own", () =>
  assert.equal(changedWords("Nothing here stays at all.", "Every word of it is another."), null));

test("a comma, a capital or a date is a small change, and a number or a lost not never is", () => {
  for (const [was, now] of [
    ["", ","],
    ["The", "the"],
    ["a", "the"],
    ["Monday, January 11", "Thursday, January 14"],
    ["12/24", "12/26"],
  ])
    assert.equal(isSmall(was, now), true, `${was} → ${now}`);
  for (const [was, now] of [
    ["5pm", "3pm"],
    ["$40", "$65"],
    ["can", "can't"],
    ["", "not"],
    ["fastest", "slowest"],
    ["1", "2"],
    ["✅", "❌"],
    ["<", ">"],
    ["-5%", "5%"],
    ["$65", "€65"],
    ["1.5", "15"],
    ["5M", "5m"],
    ["3/4", "1/4"], // Two shares, as "3/4 of users".
    ["13/40", "13/41"],
    ["passed", "paused"],
    ["stable", "stale"],
    ["Buy milk", "~~Buy milk~~"],
  ])
    assert.equal(isSmall(was, now), false, `${was} → ${now}`);
});

test("a star between two words is a sign and not bold", () => {
  assert.deepEqual(words("It takes 2 * 3 days.", "It takes 2 3 days."), ["*→"]);
  assert.deepEqual(words("It takes _two_ days.", "It takes two days."), []);
});

test("a sign that turns the meaning around is marked with what it was", () => {
  assert.deepEqual(words("Warn at load < 5.", "Warn at load > 5."), ["<→>"]);
  assert.deepEqual(words("Sales went -5% there.", "Sales went 5% there."), ["-5%→5%"]);
  assert.deepEqual(words("It takes ~40 minutes.", "It takes 40 minutes."), ["~40→40"]);
  assert.deepEqual(words("We gave 2/3 of it away.", "We gave 3/4 of it away."), ["2/3→3/4"]);
  assert.deepEqual(
    words("- Buy the milk", "- ~~Buy the milk~~"),
    ["→Buy the milk"],
    "it's called off, and says the same",
  );
});

test("a comma is marked with the word it follows, so there's something to see", () => {
  assert.deepEqual(words("In the morning we ship it.", "In the morning, we ship it."), ["morning→morning, (small)"]);
  assert.deepEqual(words("In the morning, we ship it.", "In the morning we ship it."), ["morning,→morning (small)"]);
});

test("names keep their own signs, and only what makes words bold or code is left out", () => {
  assert.deepEqual(words("It goes by `user_id` for now.", "It goes by `account_id` for now."), ["user_id→account_id"]);
  assert.deepEqual(words("It reads *.js for now.", "It reads *.ts for now."), ["js→ts"]);
  assert.deepEqual(words("It is **quite late** for now.", "It is **early** for now."), ["quite late→early"]);
});

test("a long paragraph still has only its own changes marked", () => {
  const long = Array.from({ length: 900 }, (_, i) => `word${i % 7 ? i : ""}`).join(" ");
  assert.deepEqual(words(`Today ${long} ends here.`, `Tonight ${long} ends there.`), ["Today→Tonight", "here→there"]);
});

const p = (text, kind = "text") => ({ kind, text });
test("each piece is as it was, changed, new or written anew, and what's gone is known by where it stood", () => {
  const old = [
      p("Costs", "h2"),
      p("It costs $40 a month."),
      p("We drop this."),
      p("The team pays for all of it, until spring."),
    ],
    now = [
      p("Costs", "h2"),
      p("It costs $65 a month."),
      p("The team pays for all of it, until spring."),
      p("Brand new."),
    ],
    { pieces, gone, whole } = whatChanged(old, now);
  assert.deepEqual(pieces, [null, [[9, 12]], null, []]);
  assert.deepEqual([...gone], [[2, [p("We drop this.")]]]);
  assert.equal(whole[3], null, "it was nothing before");
  assert.equal(LOST.length, 1);
});

test("a piece that moved says which way and from where, once for all that went together", () => {
  const says = (was, now) => {
    const { pieces, moved, gone } = whatChanged(was, now);
    assert.equal(gone.size, 0);
    for (const at of moved.keys()) assert.equal(pieces[at], LOST);
    return [...moved].map(([at, { way, from, quiet }]) => [at, way, from, quiet]);
  };
  const [a, b, c] = ["One of them stands here.", "Another one goes on.", "The third is last."].map((text) => p(text));
  assert.deepEqual(says([a, b, c], [c, a, b]), [[0, "up", null, false]]);
  const [here, there] = [p("Here", "h2"), p("There", "h2")];
  assert.deepEqual(says([here, a, b, there, c], [here, there, c, a, b]), [
    [3, "down", "Here", false],
    [4, "down", "Here", true],
  ]);
  const items = ["- Bread and jam", "- Milk for tea", "- Six brown eggs", "- A bag of rice", "- Green soap bars"].map(
    (text) => p(text),
  );
  assert.deepEqual(
    says(items, items.toReversed()).map(([, way]) => way),
    Array(4).fill("order"),
    "a list most of which moved",
  );
});

test("one that moved and was reworded has both, and one of two that say the same can go", () => {
  const long = (words) => p(`The harbor master keeps ${words} in the wooden cabinet beside the window.`),
    [a, b] = [p("Before it."), p("After it.")],
    { marks, moved, gone } = whatChanged([long("the spare keys"), a, b], [a, b, long("two spare keys")]);
  assert.deepEqual([moved.get(2)?.way, marks[2].map(({ was }) => was), gone.size], ["down", ["the"], 0]);
  const twice = whatChanged([p("- Call them"), a, p("- Call them")], [a, p("- Call them")]);
  assert.deepEqual([...twice.gone], [[0, [p("- Call them")]]]);
});

test("one that was split or joined only says the words that changed", () => {
  const says = (was, now) => {
      const { marks, gone, whole } = whatChanged(
        was.map((text) => p(text)),
        now.map((text) => p(text)),
      );
      return [
        marks.map((parts, i) => parts?.map(({ from, to, was }) => `${was}→${now[i].slice(from, to)}`) ?? null),
        gone.size,
        whole.filter(Boolean).length,
      ];
    },
    [one, two] = ["Water the beds before eight on weekdays.", "Leave the herbs alone until the rain stops."];
  assert.deepEqual(says([`${one} ${two}`], [one, two]), [[null, null], 0, 0]);
  assert.deepEqual(says([one, two], [`${one} ${two}`]), [[null], 0, 0]);
  assert.deepEqual(says([`${one} ${two}`], [one, two.replace("rain", "wind")]), [[null, ["rain→wind"]], 0, 0]);
});

test("a list that's a table now, and a heading over the same words, say what they were", () => {
  const table = p("| Thing | Count |\n| --- | --- |\n| Two buckets | 2 |\n| One spade | 1 |", "table"),
    list = [p("- Two buckets"), p("- One spade")];
  assert.deepEqual(whatChanged(list, [table]).whole, [list]);
  assert.deepEqual(whatChanged([table], list).whole, [[table], null]);
  const under = p("Everyone pays by the end of the month.");
  assert.deepEqual(whatChanged([p("Who pays", "h2"), under], [p("Money back", "h2"), under]).whole, [
    [p("Who pays", "h2")],
    null,
  ]);
});

test("another number, bullet, space, or line ending is no news, and a tick or a link that goes elsewhere is", () => {
  const { pieces, moved, gone } = whatChanged(
    [p("3. Order   the shoes"), p("* A line\n  * under it")],
    [p("2) Order the shoes"), p("- A line\n    - under it")],
  );
  assert.deepEqual([pieces, moved.size, gone.size], [[null, null], 0, 0]);
  assert.deepEqual(
    changedWords("- [ ] Book it", "- [x] Book it").map(({ was, ticked }) => [was, ticked]),
    [["", true]],
  );
  assert.deepEqual(
    changedWords("- [x] Book it", "- [ ] Book it").map(({ ticked }) => ticked),
    [false],
  );
  assert.deepEqual(words("At [the shop](https://a.example/one).", "At [the shop](https://a.example/two)."), [
    "a.example/one→the shop",
  ]);
});

test("a line that went from under an item is kept as it was, and the item's own line is compared with itself", () => {
  const [mine, gone] = changedWords(
    "- Run far, with plans to go over at the end\n  - Shoes\n  - Water in the fridge",
    "- Walk\n  - Shoes",
  );
  assert.equal(mine.from, 2);
  assert.deepEqual(
    gone.rows.map(({ lead, body }) => [lead, body]),
    [["  - ", "Water in the fridge"]],
  );
});

test("a table is compared by its cells, and says which one a number stood in", () => {
  const was = "| Part | Cost |\n| --- | --- |\n| Mail | $40 |\n| Desk | $5 |",
    now = "| Part | Cost |\n| --- | --- |\n| Mail | $65 |\n| Phone | $9 |",
    { marks, gone, tables } = whatChanged([p(was, "table")], [p(now, "table")]);
  assert.deepEqual(
    marks[0].map(({ from, to, was, of, row }) => [now.slice(from, to), was, row ? "new row" : of]),
    [
      ["$65", "$40", "Mail, Cost"],
      ["Phone | $9", "", "new row"],
      ["", "Desk\u2003$5", ""],
    ],
  );
  assert.equal(gone.size, 0);
  assert.equal(
    tables[0].text.replaceAll("\u2060", ""),
    "| Part | Cost |\n| --- | --- |\n| Mail | ~~$40~~ $65 |\n| ~~Desk~~ | ~~$5~~ |\n| Phone | $9 |",
  );
});

const cells = (was, now) => {
  const { marks, gone } = whatChanged([p(was, "table")], [p(now, "table")]);
  return {
    marks: marks[0]?.map(({ from, to, was, row }) =>
      row ? `new ${now.slice(from, to)}` : `${was}→${now.slice(from, to)}`,
    ),
    gone: [...gone.values()].flat().map(({ text }) => text),
  };
};
test("rows that start alike are paired by all of their words, the same ones first", () => {
  assert.deepEqual(
    cells(
      "| Day | Who | Calls |\n| --- | --- | --- |\n| Tue | Ann | 3 |",
      "| Day | Who | Calls |\n| --- | --- | --- |\n| Tue | Bob | 9 |\n| Tue | Ann | 3 |",
    ).marks,
    ["new Tue | Bob | 9"],
  );
  assert.deepEqual(
    cells(
      "| Day | Who | Calls |\n| --- | --- | --- |\n| Tue | Ann | 3 |\n| Tue | Bob | 9 |",
      "| Day | Who | Calls |\n| --- | --- | --- |\n| Tue | Bob | 8 |\n| Tue | Ann | 4 |",
    ).marks,
    ["9→8", "3→4"],
  );
});
test("two columns with the same name are each compared with their own", () =>
  assert.deepEqual(
    cells(
      "| Shop | Cost | Cost |\n| --- | --- | --- |\n| Elm | 1 | 2 |\n| Oak | 3 | 4 |",
      "| Shop | Cost | Cost |\n| --- | --- | --- |\n| Elm | 1 | 7 |\n| Oak | 3 | 4 |",
    ).marks,
    ["2→7"],
  ));
test("a column that's gone and a cell that was emptied leave what they said", () => {
  assert.deepEqual(
    cells("| Shop | Owner |\n| --- | --- |\n| Elm | Ann |\n| Oak | Bob |", "| Shop |\n| --- |\n| Elm |\n| Oak |"),
    { marks: ["Owner\u2003Ann\u2003Bob→"], gone: [] },
  );
  assert.deepEqual(
    cells("| Shop | Owner |\n| --- | --- |\n| Elm | Ann |", "| Shop | Owner |\n| --- | --- |\n| Elm | |").marks,
    ["Ann→"],
  );
});

test("the advice on a choice is told apart from its words, as gone from one and given to another", () => {
  const old = [
      p("- **1a. Nothing.** Recommended: it's quiet, and nobody is misled."),
      p("- **1b. Mail them.** One more mail goes out."),
      p("- **1c. Both.** It's slow."),
    ],
    now = [
      p("- **1a. Nothing.** It's quiet, and people write to ask."),
      p("- **1b. Mail them.** Recommended, as before: one more mail goes out."),
      p("- **1c. Both.** (recommended) It's slow."),
    ];
  const { pieces, marks } = whatChanged(old, now),
    said = marks.map((parts, i) =>
      parts.map(({ from, to, was, advice }) => [now[i].text.slice(from, to), was, advice?.what, advice?.letter]),
    );
  assert.deepEqual(said, [
    [
      ["", "Recommended", "gone", "a"],
      ["people write to ask", "nobody is misled", undefined, undefined],
    ],
    [["Recommended, as before: ", "", "given", "b"]],
    [["(recommended) ", "", "given", "c"]],
  ]);
  assert.deepEqual(
    pieces.map((parts) => parts.length),
    [2, 1, 1],
  );
  assert.deepEqual(whatChanged(now.slice(1, 2), now.slice(1, 2)).pieces, [null]);
});

test("words that made room for the advice are still known", () => {
  const [parts] = whatChanged(
      [p("- **1b. Both.** Only if legal agrees, it costs $40 and it's done in a week or two.")],
      [p("- **1b. Both.** Recommended: it costs $40 and it's done in a week or two.")],
    ).marks,
    was = parts.find(({ was }) => /legal/.test(was));
  assert.ok(was, JSON.stringify(parts));
  assert.ok(parts.every(({ from, to }) => from <= to));
});

test("in code no change is small, and lines that went right over a changed one are kept", () => {
  const code = (was, now) =>
    whatChanged([p(`js\n${was}`, "code")], [p(`js\n${now}`, "code")]).marks[0].map(
      ({ from, to, was, small }) => `${was}→${`js\n${now}`.slice(from, to)}${small ? " (small)" : ""}`,
    );
  assert.deepEqual(code("go(a && !b);", "go(a || b);"), ["&& !→||"]);
  assert.deepEqual(code("if (a == b) go();", "if (a != b) go();"), ["==→!="]);
  assert.deepEqual(code("read(*args)", "read(args)"), ["*→"]);
  assert.deepEqual(code("setup();\ncall(a, 1);", "call(a, 2);"), ["setup();→", "1→2"]);
});

test("in a long doc what's gone is known by where it stood", () => {
  const doc = Array.from({ length: 260 }, (_, i) => p(`Paragraph ${i} says something of its own.`)),
    now = [p("A new start."), ...doc.slice(1, 130), ...doc.slice(131, -1), p("A new end.")],
    { pieces, gone } = whatChanged(doc, now);
  assert.deepEqual(gone.get(130), [doc[130]]);
  assert.equal(pieces.filter(Boolean).length, 2);
});

test("a line of code has its own words marked, and one that's gone is kept with what took its place", () => {
  const was = "js\nconst a = 17;\nold(a);\nend();",
    now = "js\nconst a = 15;\nend();\n// More.",
    { marks } = whatChanged([p(was, "code")], [p(now, "code")]);
  assert.deepEqual(
    marks[0].map(({ from, to, was }) => [now.slice(from, to), was]),
    [
      ["15", "17"],
      ["", "old(a);"],
      ["// More.", ""],
    ],
  );
});

test("a long doc with a change in each paragraph is compared in a moment", () => {
  const doc = (n) =>
      Array.from({ length: 400 }, (_, i) =>
        p(`Paragraph ${i} has some words of its own, number ${i * n}, and then it goes on for a line or two more.`),
      ),
    now = doc(7),
    from = cpuMs(),
    pieces = whatChanged(doc(3), now).pieces,
    ms = cpuMs() - from;
  assert.equal(pieces.length, 400);
  assert.ok(ms < 400, `took ${ms}ms`);
});

const list = (...items) => items.map((text) => ({ kind: "text", text }));
test("items joined into one say nothing but their own words", () => {
  for (const [was, now] of [
    [
      list("- Buy bread at the shop.", "- Buy milk at the farm."),
      list("- Buy bread at the shop. Buy milk at the farm."),
    ],
    [
      list("1. Buy bread at the shop.", "2. Buy milk at the farm."),
      list("1. Buy bread at the shop. Buy milk at the farm."),
    ],
    [
      list("- [x] Buy bread at the shop.", "- [x] Buy milk at the farm."),
      list("- [x] Buy bread at the shop. Buy milk at the farm."),
    ],
  ]) {
    const { pieces, gone } = whatChanged(was, now);
    assert.deepEqual([pieces, gone.size], [[null], 0], now[0].text);
  }
});

test("an item that was set in under another, or came out again, is neither new nor taken out", () => {
  const flat = list("- Bring the tent", "- Bring the stove", "- Bring the lamp"),
    under = list("- Bring the tent\n  - Bring the stove", "- Bring the lamp");
  const into = whatChanged(flat, under);
  assert.equal(into.gone.size, 0);
  assert.deepEqual(
    into.marks[0].map(({ was, shifted }) => [was, shifted]),
    [["", true]],
  );
  const out = whatChanged(under, flat);
  assert.equal(out.gone.size, 0);
  assert.equal(out.marks[0], null, "what it had under it isn't said to be gone");
  assert.equal(out.moved.get(1)?.way, "place");
  assert.equal(out.marks[1], null, "and it isn't new");
  // One with others under it goes in with them.
  const all = whatChanged(
    list("- Bring the tent", "- Bring the big stove\n  - Two cans of gas\n  - A box of matches", "- Bring the lamp"),
    list("- Bring the tent\n  - Bring the big stove\n  - Two cans of gas\n  - A box of matches", "- Bring the lamp"),
  );
  assert.deepEqual([all.gone.size, all.marks[0].every(({ shifted }) => shifted)], [0, true]);
  // A whole list, under a new item over it.
  const parent = whatChanged(flat, list("- For the camp\n  - Bring the tent\n  - Bring the stove\n  - Bring the lamp"));
  assert.equal(parent.gone.size, 0);
});

test("what's left of an item that was set in elsewhere stands as a list of its own", () => {
  const { gone } = whatChanged(
    list("- Trip north today\n    - Slice it thin first\n      - By hand", "- Beta two here"),
    list("- Beta two here\n    - Trip north today"),
  );
  assert.deepEqual(
    [...gone.values()].flat().map(({ text }) => text),
    ["- Slice it thin first\n  - By hand"],
  );
});

test("a line between two parts that went is nothing to read", () => {
  const other = whatChanged(list("One is here.", "---", "Two is here."), list("One is here.", "***", "Two is here."));
  assert.deepEqual([other.gone.size, other.pieces.filter(Boolean).length], [0, 0], "nor is one drawn by another sign");
  const { gone, pieces } = whatChanged(
    [...list("One is here."), { kind: "rule", text: "---" }, ...list("Two is here.")],
    list("One is here.", "Two is here."),
  );
  assert.deepEqual([gone.size, pieces.filter(Boolean).length], [0, 0]);
});
