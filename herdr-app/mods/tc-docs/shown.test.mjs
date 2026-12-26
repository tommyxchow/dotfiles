// What a piece of a doc says on the page.
// Run: node --test herdr-app/mods/tc-docs/shown.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { says, shown } = await loadMod("tc-docs/shown.js");

test("no sign of Markdown is taken for a word", () => {
  for (const [text, said] of [
    ["- **Undo** in the [Inbox](https://example.com/a) and `docs`", "Undo in the Inbox and docs"],
    ["3. Pick the _animals_", "Pick the animals"],
    ["- [x] ~~Buy~~ milk", "Buy milk"],
    ["> A quote\n> on two lines", "A quote on two lines"],
    ["* One\n  * Two\n    1) Three", "One Two Three"],
    ["2 \\* 3 is 6, and user_id stays", "2 * 3 is 6, and user_id stays"],
    ["A ![small cat](cat.png) here<br>and &amp; there", "A small cat here and & there"],
    ["See <https://example.com/x> or https://example.com/y.", "See https://example.com/x or https://example.com/y."],
    ["**a `b` c**, `*.js`", "a b c, *.js"],
    ["One  \ntwo\\\nthree", "One two three"],
    ["-", ""],
    ["- [ ] ", ""],
    ["", ""],
  ])
    assert.equal(says(text), said);
});

test("each word knows where it stands in the Markdown", () => {
  for (const text of [
    "- **Undo** in the [Inbox](https://example.com/a) and `docs`\n  - further \\*in\\*\n    and on",
    "> A **quote**\n> on two lines",
    "Plain words, un**believ**able ones",
  ])
    for (const { words } of shown(text))
      for (const { word, from, to } of words)
        if (word.trim())
          assert.equal(text.slice(from, to).replace(/[\\*]/g, ""), word.replace(/[*]/g, ""), `${word} in ${text}`);
});

test("a line says its bullet, number, box and depth", () =>
  assert.deepEqual(
    shown("2. [x] Two\n   - under it\n   - [ ] a box").map(({ mark, number, box, depth, said }) => [
      mark,
      number,
      box,
      depth,
      said,
    ]),
    [
      ["1", 2, true, 0, "Two"],
      ["-", null, null, 3, "under it"],
      ["-", null, false, 3, "a box"],
    ],
  ));
