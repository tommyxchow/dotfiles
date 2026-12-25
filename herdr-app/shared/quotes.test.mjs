import assert from "node:assert/strict";
import { test } from "node:test";

import { cpuMs } from "../test/cpu-ms.mjs";
import { literal, splitBlocks } from "./markdown.js";
import { curly, curlyHeading, exactly } from "./quotes.js";

const cases = (all) => {
  for (const [from, to] of all) {
    assert.equal(curly(from), to);
    assert.equal(curly(from).length, from.length, "a place in it is the same place in the doc");
  }
};

test("quotes and apostrophes in running text are drawn curly", () => {
  cases([
    [`It's under "Finished" now, and Herdr's too.`, `It’s under “Finished” now, and Herdr’s too.`],
    [`"One," said 'the other'.`, `“One,” said ‘the other’.`],
    [`He said "she said 'no'" twice ("no", "no").`, `He said “she said ‘no’” twice (“no”, “no”).`],
    [`the dogs' beds—"all of them"`, `the dogs’ beds—“all of them”`],
    [`"Wrapped over\ntwo lines" and on`, `“Wrapped over\ntwo lines” and on`],
    [`".env", "/clear", '--flag' and "…so on"`, `“.env”, “/clear”, ‘--flag’ and “…so on”`],
    [`"wait—" they said, "yes"/"no"`, `“wait—” they said, “yes”/“no”`],
    [`it shows "OC | " and "Couldn't send to <session>" now`, `it shows “OC | ” and “Couldn’t send to <session>” now`],
    [`"Hello,"[^1] and "one:"<br>two, "a","b"`, `“Hello,”[^1] and “one:”<br>two, “a”,“b”`],
    [`split at "," or ";" here`, `split at “,” or “;” here`],
    [`no marks`, `no marks`],
  ]);
});

test("both kinds of mark open and close the same way, whatever stands beside them", () => {
  // Each with " and with ': ( and ) stand for the opening and the closing one, and = for one that stays straight.
  for (const [shape] of [
    ["(Hello,)[^1] and (one:)<br>two"],
    ["(Hello,)[1](a.md), (Hello.)[^1]"],
    ["**(Note:)**text and (yes!)"],
    ["(a),(b);(c)"],
    ["split at (,) or (;) here"],
    ["title:== here and == alone"],
    ["(so—) they said, (yes)/(no)"],
    ["{(one):(two)}"],
  ])
    for (const [straight, open, close] of [
      ['"', "“", "”"],
      ["'", "‘", "’"],
    ]) {
      // A link's own brackets aren't marks.
      const parts = shape.split("[1](a.md)"),
        put = (o, c) =>
          parts.map((s) => s.replace(/\(/g, o).replace(/\)/g, c).replace(/=/g, straight)).join("[1](a.md)");
      assert.equal(curly(put(straight, straight)), put(open, close));
    }
});

test("an apostrophe at the start of a word isn't an opening quote", () => {
  cases([
    [`the summer of '24, the '90s, rock 'n' roll`, `the summer of ’24, the ’90s, rock ’n’ roll`],
    [`'Tis so, tell 'em, 'til then`, `’Tis so, tell ’em, ’til then`],
    [`'24 hours' is a title`, `’24 hours’ is a title`],
    [`press 'em' or '24' there`, `press ‘em’ or ‘24’ there`],
  ]);
});

test("feet and inches stay straight", () => {
  cases([
    [`6'2" tall, a 27" screen, 5' 10" and 12'`, `6'2" tall, a 27" screen, 5' 10" and 12'`],
    [`"in 2024" and 'version 2'`, `“in 2024” and ‘version 2’`],
    [`the 1990's`, `the 1990’s`],
  ]);
});

test("quotes beside code, links and bold know which way they face", () => {
  cases([
    ['"`hc ls`" and `hc`\'s "other"', "“`hc ls`” and `hc`’s “other”"],
    [`**"Bold" one's** and *"slanted"*`, `**“Bold” one’s** and *“slanted”*`],
    [
      `"[a link](x.md)" and ["another"](y.md "it's a title")'s`,
      `“[a link](x.md)” and [“another”](y.md "it's a title")’s`,
    ],
    [`- **a. "Yes."** It's done`, `- **a. “Yes.”** It’s done`],
  ]);
});

test("code, paths, addresses, HTML and escaped marks keep what was written", () => {
  for (const same of [
    '`it\'s "code"`',
    '``a ` "b"`` over',
    "~/docs/tom's/plan.md and C:\\Tom's\\it.md and tom's.txt",
    `<a title="it's">`,
    `[here]: it.md "it's"`,
    `wide="true" and it=\\"x\\"`,
    '```js\nconst a = "it\'s";\n```',
    '- item\n\n  ```\n  say "hi"\n  ```',
    `a lone " and ' and (")`,
  ])
    assert.equal(curly(same), same);
  assert.equal(curly(`"~/docs/plan.md" and he/she's`), `“~/docs/plan.md” and he/she’s`);
});

test("other languages' marks are left alone", () => {
  for (const same of [`„So“ und „so" weiter`, `« Oui » et „tak”`, `צה"ל`, `他说"你好"。`, `“done” and ‘done’`])
    assert.equal(curly(same), same);
  cases([[`l'homme dit « l'été »`, `l’homme dit « l’été »`]]);
});

test("a quote left open doesn't turn the next item or cell around", () => {
  cases([
    [`- "open\n- "closed" one`, `- “open\n- “closed” one`],
    [`| "a | "b" |\n|-|-|\n| it's | 27" |`, `| “a | “b” |\n|-|-|\n| it’s | 27" |`],
  ]);
});

test("a heading without its backticks still has the marks its code had", () => {
  const drawn = (line) => curlyHeading(splitBlocks(line)[0]);
  assert.equal(drawn('## Say "hi" with `echo "hi"`'), 'Say “hi” with echo "hi"');
  assert.equal(drawn(`## It's "here"`), "It’s “here”");
});

test("both marks around a bare web address stay straight, since a curly one would be read as part of it", () => {
  for (const same of [
    `"https://example.com/page"`,
    `see ("https://example.com/a.") now`,
    `'www.example.com'`,
    `"see https://example.com/page", so`,
  ])
    assert.equal(curly(same), same);
  cases([
    [
      `"https://example.com/a" and "b", "go <https://example.com>"`,
      `"https://example.com/a" and “b”, “go <https://example.com>”`,
    ],
  ]);
});

test("a long run of marks with no space between them is worked out in time to be drawn", () => {
  const data = (n) => Array.from({ length: n }, (_, i) => `"name${i}":'v${i}'`).join(","),
    time = (text) => {
      const from = cpuMs();
      curly(text);
      return cpuMs() - from;
    };
  time(data(100));
  // Four times as long takes about four times as long, where it took sixteen. A lot is let by, for a busy PC.
  assert.ok(time(data(220)) < 50);
  assert.ok(time(`${'"'.repeat(3900)}\n${"'".repeat(3900)}`) < 100);
  const long = data(600);
  assert.equal(curly(long), long, "a line that's data is left as it is");
});

test("what's selected is handed on with the doc's own marks", () => {
  const select = (source, from, to, wrap = (s) => s) => {
    let got;
    const drawn = curly(source),
      shown = wrap(drawn),
      [start, end] = [from, to].map((words) => shown.indexOf(words));
    exactly(
      (found) => (got = found),
      source,
      drawn,
      shown,
    )({ text: shown.slice(start, end + to.length).replace(/[\\*]/g, ""), range: { start, end } }, null);
    return got.text;
  };
  const source = `It's “curly” and "straight", it's 27" too`;
  assert.equal(select(source, "curly", "straight"), `curly” and "straight`);
  assert.equal(select(source, "straight", "too"), `straight", it's 27" too`);
  assert.equal(select(source, "straight", "too", literal), `straight", it's 27" too`);
  // A mark in an address isn't on the page, and one written by name is.
  const linked = `[it's](https://example.com/It’s_on) isn't &rsquo; "so"`,
    heard = (from, found) => {
      let got;
      exactly((all) => (got = all), from, curly(from))(found, null);
      return got.text;
    };
  assert.equal(heard(linked, { text: "it’s isn’t ’ “so”", range: { start: 1, end: 66 } }), `it's isn't ’ "so"`);
  assert.equal(heard(linked, { text: "’ “so”", range: { start: 42, end: 66 } }), `’ "so"`);
  assert.equal(heard(`“real” and "x"`, { text: "“x”" }), `"x"`, "Herdr may not say where it is");
  const hears = () => {};
  assert.equal(exactly(hears, "plain", "plain"), hears);
  assert.equal(exactly(null, `"a"`, `“a”`), null);
});
