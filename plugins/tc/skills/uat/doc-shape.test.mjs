import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { ownTemp } from "../../../../herdr-app/test/temp-folder.mjs";
import { photo, shades } from "../../../../bin/docs-pictures.fixture.mjs";
import { pageIn, redrawn } from "../../../../herdr-app/kitchen-page.mjs";
import { shapeOf } from "./doc-shape.mjs";
import { toolPng, withNote } from "./picture.mjs";
import { serveOutput } from "./walk.mjs";

const words = (many) => Array(many).fill("word").join(" ");
const doc = ({ stands = "It's live on Windows. A Mac is untried.", top = "", rest = "## Details\n\nOne part." } = {}) =>
  `# A list keeps its place\n\nVerdict: good, nothing for you\n\n## Where it stands\n\n${stands}\n\n${top}\n\n${rest}\n`;
const said = (text, file) => shapeOf(text, file).map(({ line, says }) => `${line}: ${says}`);
const points = (many) => Array.from({ length: many }, () => `- ${words(5)}\n`).join("");
const sections = (many, marks = "##") =>
  Array.from({ length: many }, (_, i) => `${marks} Part ${i + 1} of it\n\na\n`).join("\n");

test("a doc in the shape docs.md gives has nothing to fix", () => {
  assert.deepEqual(said(doc()), []);
  assert.deepEqual(said(doc({ top: words(200), rest: `${sections(5)}\n## For the next session\n\nb` })), []);
  assert.deepEqual(said("# Only a title\n"), []);
});

test("too many words at the top are counted without questions, pictures, links' addresses, code and comments", () => {
  const [one, ...more] = said(doc({ top: words(260) }));
  assert.match(one, /^1: 2\d\d words come before the first named section/);
  assert.deepEqual(more, []);
  for (const top of [
    `## 20. Which font?\n\n${words(300)}`,
    `![${words(300)}](a.png)`,
    `[a](${"b/".repeat(300)}c.md)`,
    `\`\`\`\n${words(300)}\n\`\`\``,
    `<!--\n${words(300)}\n-->`,
  ])
    assert.deepEqual(said(doc({ top })), [], top.slice(0, 20));
  assert.match(said(doc({ top: `## 20. Which font?\n\na\n\n## How it was solved\n\n${words(260)}` }))[0], /words come/);
});

test("a pile of parts is named, whether they're main sections or all under one", () => {
  assert.match(said(doc({ rest: sections(6) }))[0], /^\d+: 6 main sections\. Group them/);
  assert.match(said(doc({ rest: `## Details\n\n${sections(8, "###")}` }))[0], /^11: Details holds 8 parts/);
  assert.match(said(doc({ rest: `## Which won\n\n${sections(8, "###")}` }))[0], /"Which won" holds 8 parts/);
  assert.deepEqual(said(doc({ rest: `## Details\n\n${sections(7, "###")}` })), []);
});

test("the result at the top is one sentence, with at most three points under it", () => {
  const result = "It's live on Windows.";
  assert.match(said(doc({ stands: words(50) }))[0], /^7: The result at the top takes 50 words/);
  assert.match(said(doc({ stands: `${result}\n\n${points(4)}` }))[0], /^7: 4 points under the result/);
  assert.deepEqual(said(doc({ stands: `${result}\n\n${points(3)}` })), []);
  assert.deepEqual(
    said(doc({ stands: `${result}\n\n**Why you have this:** you asked.\n\n${points(5)}` })),
    [],
    "not under it",
  );
  const tldr = (many) => said(`# A\n\n**TL;DR**\n\n${points(many)}\n## Which won\n\na`);
  assert.match(tldr(5)[0], /^5: 4 points under the result/, "its first is the result");
  assert.deepEqual(tldr(4), []);
  const under = (list) => said(doc({ stands: `${result}\n\n${list}` }));
  assert.deepEqual(under("- a\n  - b\n  - c\n- d\n- e"), [], "one under a point is part of it");
  assert.match(under("- a\nwrapped\n- b\n- c\n- d")[0], /4 points/, "a wrapped line doesn't end the list");
  const inline = (many) => said(`# A\n\n**TL;DR:** it works.\n\n${points(many)}\n## Which won\n\na`);
  assert.match(inline(4)[0], /^3: 4 points under the result/, "the result is on its label's line");
  assert.deepEqual(inline(3), []);
  assert.deepEqual(said(doc({ stands: "## Next" })), []);
});

test("a TL;DR beside Where it stands says it twice", () => {
  assert.match(said(doc({ top: "**TL;DR**\n\n- It's live." }))[0], /Keep one/);
  assert.deepEqual(said("# A\n\n**TL;DR**\n\n- It's live.\n\n## Which won\n\na"), []);
});

test("a doc that's live at its top and not pushed in its handoff is named by the old line", () => {
  const rest = (line) => `## Details\n\na\n\n### For the next session\n\n${line}`;
  const [one] = said(doc({ stands: "The rows went live at 11:20pm.", rest: rest("One local commit, not pushed.") }));
  assert.match(one, /^17: .*"One local commit, not pushed\."/);
  assert.deepEqual(said(doc({ stands: "Nothing is live yet.", rest: rest("One local commit, not pushed.") })), []);
  assert.deepEqual(said(doc({ rest: rest("Live as `abc`. The Mac fix isn't pushed.") })), [], "a line that says both");
  const other = rest("The Mac branch isn't merged.");
  assert.match(said(doc({ stands: "The fix is live since 5am.", rest: other }))[0], /still true/, "asked, not ordered");
  assert.deepEqual(said(doc({ stands: "The fix is live.\n\nIts Mac half isn't merged.", rest: other })), []);
  assert.deepEqual(said(doc({ stands: "All live charts draw faster, on the branch.", rest: other })), []);
});

test("Today, a picks doc and the Kitchen sink have shapes of their own", () => {
  for (const file of ["C:\\home\\docs\\today\\plan.md", "/home/docs/picks/Picks 2026-12-28.md"])
    assert.deepEqual(said(doc({ top: words(400) }), file), []);
});

test("picture.mjs --check prints what a doc breaks, and exits 1 for it", () => {
  const file = path.join(ownTemp("doc-shape-"), "plan.md"),
    check = () =>
      spawnSync(process.execPath, [fileURLToPath(new URL("picture.mjs", import.meta.url)), "--check", file], {
        encoding: "utf8",
      });
  writeFileSync(file, doc({ rest: sections(6) }));
  const { status, stdout } = check();
  assert.equal(status, 1);
  assert.match(stdout, /^\d+: 6 main sections/);
  writeFileSync(file, doc());
  assert.deepEqual([check().status, check().stdout], [0, ""]);
});

test("Before and After on one line need two distinct local pictures", () => {
  const dir = ownTemp("doc-pair-");
  const file = path.join(dir, "plan.md");
  writeFileSync(path.join(dir, "a.png"), photo(24, 16, shades));
  writeFileSync(
    path.join(dir, "b.png"),
    photo(24, 16, (x, y) => shades(x + 1, y)),
  );
  const check = (rest) => {
    writeFileSync(file, doc({ rest }));
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("picture.mjs", import.meta.url)), "--check", file],
      { encoding: "utf8" },
    );
    assert.equal(stderr, "");
    return [status, stdout.trim().replace(/\r/g, "")];
  };
  const before = "![Before: the row wraps after two words](a.png)";
  assert.deepEqual(check(`${before} ![After: the whole row fits](b.png)`), [0, ""]);
  assert.deepEqual(check(`${before} ![After: it fits](b.png)`), [
    1,
    '11: "After" says too little. Say what it shows and the one thing to notice, in a whole sentence.',
  ]);
  assert.equal(
    check("![Before](a.png) ![After](b.png)")[1].match(/says too little/g).length,
    2,
    "a side with no words",
  );
  assert.deepEqual(check(before), [1, "11: a.png (no stamp)"]);
  assert.deepEqual(check(`${before} ![After: same](./a.png)`), [1, "11: a.png (no stamp)\n11: ./a.png (no stamp)"]);
  assert.deepEqual(check(`${before} ![Before: more](b.png)`), [1, "11: a.png (no stamp)\n11: b.png (no stamp)"]);
  assert.deepEqual(check(`${before} ![After: the picture is gone](lost.png)`), [1, "11: lost.png (missing)"]);
});

test("the doc check accepts originals and the recorder's sheet, but flags a handmade comparison", async () => {
  const dir = ownTemp("doc-media-");
  const png = photo(24, 16, shades);
  writeFileSync(path.join(dir, "woods.png"), png);
  // The checker reads only the JPEG signature, not the pixels.
  const jpeg = Buffer.from("ffd8ffe000104a46494600010100000100010000ffd9", "hex");
  writeFileSync(path.join(dir, "hill.jpg"), jpeg);
  writeFileSync(path.join(dir, "comparison.jpg"), jpeg);
  writeFileSync(path.join(dir, "marked.png"), toolPng(png, "measure.mjs"));
  writeFileSync(path.join(dir, "diagram.png"), withNote(png, { panels: [], marks: [] }));
  writeFileSync(
    path.join(dir, "pair.png"),
    photo(48, 16, (x, y) => shades(x % 24, y)),
  );
  const kitchen = redrawn(
    pageIn({ said: path.join(dir, "missing.json") }),
    { drawn: [{ id: "tab", dark: png, light: png }], order: ["tab"], sections: [], hashes: {} },
    dir,
  );
  const { url, close } = await serveOutput(dir);
  try {
    const result = await fetch(`${url}upload/contact-sheet.png`, { method: "POST", body: png });
    assert.equal(result.status, 204);
  } finally {
    close();
  }
  const file = path.join(dir, "plan.md");
  const images = [
    "![Photo: woods](woods.png)",
    "![Render: woods](woods.png)",
    "![A hill](hill.jpg)",
    "![Before: the path after rain](hill.jpg)",
    "![Before and after](comparison.jpg)",
    "![Walk](contact-sheet.png)",
    "![Measured](marked.png)",
    `![A tab](${kitchen.parts.tab.picture}.png)`,
    `![A tab](${kitchen.parts.tab.picture}-light.png)`,
    "![Before and after](pair.png)",
    "![Options](comparison.jpg)",
    "![Photo: before and after](diagram.png)",
    "![Render: woods](diagram.png)",
    "![The same rows at twice the size](pair.png)",
    "![Photo: lost](missing.png)",
  ];
  writeFileSync(file, doc({ rest: images.join("\n") }));
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("picture.mjs", import.meta.url)), "--check", file],
    {
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(
    result.stdout
      .trim()
      .replace(/^\d+: /gm, "")
      .split(/\r?\n/),
    [
      "comparison.jpg (no stamp)",
      "pair.png (no stamp)",
      "comparison.jpg (no stamp)",
      "diagram.png (no stamp)",
      "diagram.png (no stamp)",
      "pair.png (no stamp)",
      "missing.png (missing)",
    ],
  );
});

test("notes that open with their day are a log from the third on, and a day anywhere else isn't one", () => {
  const notes = [
    "**December 28, 9:27pm.** The pool is new.",
    "- **Dec 29:** The door is.",
    "### 12/30",
    "- Update, 2026-12-31: The roof is.",
  ];
  assert.deepEqual(said(doc({ rest: `## The house\n\n${notes.slice(0, 2).join("\n\n")}` })), []);
  const [one, ...more] = said(doc({ rest: `## The house\n\n${notes.join("\n\n")}` }));
  assert.match(one, /^13: 4 notes open with a day/);
  assert.deepEqual(more, []);
  const about =
    "- December 25 is a holiday.\n- On December 26 it broke.\n- May 5 people come?\n- It went live 12/27.\n- 2026-12-23: $3; 8M\n- 2026-12-24: 12\n- 12/25: $4\n";
  assert.deepEqual(said(doc({ rest: `## The house\n\n${about}` })), []);
  assert.deepEqual(said(doc({ rest: `## For the next session\n\n${notes.join("\n\n")}` })), []);
  assert.match(said(doc({ stands: "**December 30, 9:27pm.** The pool plays." }))[0], /^7: The result opens with a day/);
});

test("a verdict that asks without `needs you` is named, since it reaches nobody's Inbox", () => {
  const verdict = (says) => said(doc().replace("good, nothing for you", says));
  for (const asks of [
    "good, one question for you: which font?",
    "good, two picks for you",
    "good: it waits for your answer",
    "good: the fix is live, and one question for you is below",
    "good: it is built, waiting for your pick",
    "applied: all fixes are in, with one question for you",
    "good: it needs a decision from you",
  ])
    assert.match(verdict(asks)[0], /^3: The verdict asks for something/, asks);
  for (const fine of [
    "applied: the two picks from you are in",
    "good: the two choices for you are settled",
    "good, not waiting for you",
    "needs you: one question for you",
    "good, nothing for you: with HQ",
    "good, no question for you",
    "good, with nothing left that waits for you",
  ])
    assert.deepEqual(verdict(fine), [], fine);
});

test("grades aren't days, and days of one month aren't grades", () => {
  const log = ["a card came", "it moved", "it's red"].map((words) => `- 12/10: ${words}`).join("\n");
  assert.match(said(doc({ rest: `## The fonts\n\n${log}` }))[0], /3 notes open with a day/);
  assert.deepEqual(
    said(doc({ rest: "## The fonts\n\n- 4/5: the first one\n- **3/5** for speed\n- 5/5: the last one" })),
    [],
  );
});

test("what the list of docs shows has to make sense there: the title and the first sentence", () => {
  const named = (title) => said(doc().replace("# A list keeps its place", title));
  assert.match(named("# Plan")[0], /^1: "Plan" in a list of docs says nothing/);
  assert.match(said("HQ kept it on a branch.\n")[0], /^1: It has no title/);
  assert.deepEqual(named("# Plan of the new garden"), []);
  for (const [stands, code] of [
    ["`town-bay.js` holds the land. A Mac is untried.", "town-bay.js"],
    ["The land is in SEA_FROM and OAKS.", "SEA_FROM"],
    ["It's on main as 83402fad7.", "83402fad7"],
    ["`glance()` is faster.", "glance()"],
  ])
    assert.match(
      said(doc({ stands }))[0],
      new RegExp(`^7: The list of docs shows.*"${code.replace(/[().]/g, "\\$&")}"`),
    );
  for (const stands of [
    "The land is larger. It's in `town-bay.js`.",
    "[The shorter guard](https://github.com/me/repo/commit/83402fad7451733bd9e8459c99224753ecaa74d8) is live.",
    "AGENTS.md says it in one place, for 1234567 people.",
    "Next.js 16 is live, and the Three.js scene runs at 60 frames.",
  ])
    assert.deepEqual(said(doc({ stands })), []);
  assert.match(
    said("# The Bay\n\nVerdict: good\n\n## What changes\n\nIt flies.\n")[0],
    /^1: It has no summary, so the list shows whatever/,
  );
});

test("what Docs would show as raw text is named by its line, with what to use instead", () => {
  const says = (...lines) => said(doc({ rest: `## Details\n\n${lines.join("\n")}` }));
  for (const [lines, one] of [
    [["```mermaid", "graph TD", "a --> b", "```"], /^13: Docs shows Mermaid as raw code\. Draw it with a `draw` panel/],
    [["> [!NOTE]", "> Mind the gap."], /^13: Docs shows a callout/],
    [["It holds.[^1]"], /^13: Docs shows a footnote/],
    [["<details>"], /^13: Docs shows a fold-out section/],
    [["Term", ": what it means"], /^14: Docs shows a definition list/],
  ]) {
    const all = says(...lines);
    assert.equal(all.length, 1, lines[0]);
    assert.match(all[0], one);
  }
  // Quoted, they're words about them.
  assert.deepEqual(
    says("Leave out `[!NOTE]` and `[^1]`.", "", "````md", "```mermaid", "a --> b", "```", "[^1]: b", "````"),
    [],
  );
  assert.deepEqual(says("```js", "const a = /[^b]/;", "```", "", "See [the page](https://a.b/#c)."), []);
});
