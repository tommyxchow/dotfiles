// Tests for settle.mjs, what an answer puts in a doc, and for how events.mjs replaces a file. Run: node --test plugins/tc/skills/hq/settle.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { swap } from "./events.mjs";
import { offBoard, onBoard, onList, settle } from "./settle.mjs";

const LINE = "**Settled:** 446a (12/26, 3:40pm). Inter, since it's here.",
  said = (more) => ({ number: "446", pick: "a", line: LINE, was: [], ...more });
const CHOICES = "- **a. Inter.** Recommended: it's here.\n- **b. Geist.** New.\n";
const doc = ({
  verdict = "needs you: pick a font (question 446)",
  top = `## 446. Which font?\n\n${CHOICES}`,
  rest = "\n## Details\n\nWhat ran.\n",
} = {}) => `# Fonts\n\nVerdict: ${verdict}\n\n${top}${rest}`;
const verdictOf = (text) => /^\**Verdict.*$/m.exec(text)[0];
const GOOD = "Verdict: good, nothing for you: 446 is answered";

test("the line goes under the question's own heading, and every other line stays as it is", () => {
  for (const [top, becomes] of [
    [`## 446. Which font?\n\n${CHOICES}`, `## 446. Which font?\n\n${LINE}\n\n${CHOICES}`],
    [`**446. Which font?**\n\n${CHOICES}\nMore.\n`, `**446. Which font?**\n\n${LINE}\n\n${CHOICES}\nMore.\n`],
    [
      `### 446. Which font? <!-- asked 12/24 -->\nOne line.\n\n> Calm, he said,\nand not loud.\n\n![Both](a.png)\n\n${CHOICES}\n[r]: https://example.com\n`,
      `### 446. Which font? <!-- asked 12/24 -->\n\n${LINE}\n\nOne line.\n\n> Calm, he said,\nand not loud.\n\n![Both](a.png)\n\n${CHOICES}\n[r]: https://example.com\n`,
    ],
  ]) {
    for (const end of ["\n", "\r\n"]) {
      const { text, left } = settle(doc({ top }).replaceAll("\n", end), said());
      assert.equal(
        text,
        doc({ top: becomes, verdict: "good, nothing for you: 446 is answered" }).replaceAll("\n", end),
      );
      assert.equal(left, "trim 446's section");
    }
  }
});

test("only a verdict that asks for this question alone turns to good", () => {
  const size = "\n## 447. Which size?\n\n- **a. Large.** Recommended: it reads.\n- **b. Small.** It fits.\n";
  for (const [verdict, more = "", becomes] of [
    ["needs you: 446", "", GOOD],
    ["needs you: question 446.", "", GOOD],
    ["needs you: pick a font (question 446)", "", GOOD],
    ["needs you: pick a font (446)", size.replace("size?", "size? (live now)").replace("447.", "Size:"), GOOD],
    ["good, nothing for you: with HQ", "", "Verdict: good, nothing for you: with HQ"],
    ...[
      "needs you: pick a font",
      "needs you: 446 and 447",
      "needs you: 446 to 448",
      "needs you: try it on your phone",
      "needs you: 446, your password for the site",
      "needs you: Inter, or look at the invoice (question 446)",
      "needs you: pick a font and sign in (question 446)",
      "needs you: pick a font (question 447)",
      "send me the logo file, and question 446 needs you",
      "live on the site since Friday, but question 446 needs you",
      "good on desktop; needs you for the font",
      "done; the invoice is due 12/30; needs you: 446",
      "needs you: 446 <!-- and the invoice -->",
    ].map((words) => [words]),
    // Something else there may be a question, in whatever shape.
    ...[
      size,
      "\n## 447. What do you call the new page?\n\nIn your words.\n",
      "\n**447. What do you call the new page?**\n",
      "\n- **447.** What do you call it, in your own words\n",
      "\n## 447 The name of the page\n",
      "\n## Question 447: the name of the page\n",
      "\n**What do you call it (447)?**\n",
      "\nWhat do you call it?\n---\n",
      "\n## Already settled\n\n- One\n\n## 447. The name\n",
      "\n## Which one?\n\n- **a) This.** One.\n- **b) That.** Two.\n",
    ].map((rest) => ["needs you: 446", rest]),
  ]) {
    const now = settle(doc({ verdict, rest: `${more}\n## Details\n\n## 12. Old?\n` }), said()),
      should = becomes ?? `Verdict: ${verdict}`;
    assert.equal(verdictOf(now.text), should, verdict + more);
    assert.equal(/; its verdict still says "/.test(now.left), should !== GOOD && /needs/.test(verdict), verdict + more);
    assert.ok(now.text.includes(`${LINE}\n\n${CHOICES}${more}`));
  }
  const bold = (from) =>
    verdictOf(settle(doc().replace("Verdict: needs you: pick a font (question 446)", from), said()).text);
  assert.equal(bold("**Verdict:** needs you: 446"), "**Verdict:** good, nothing for you: 446 is answered");
  assert.equal(bold("**Verdict: needs you:** 446"), "**Verdict: good, nothing for you: 446 is answered**");
});

test("a question whose place isn't sure leaves the doc as it is", () => {
  const numbered = (n) => `- **${n}a. Inter.** Recommended: it's here.\n- **${n}b. Geist.** New.\n`;
  for (const [text, why, more] of [
    [
      doc({ top: `## What I need from you\n\n${numbered(446)}\n${numbered(447)}` }),
      /where the line of question 446 goes isn't clear/,
    ],
    [
      doc({ top: `## 446. Which font?\n\n${CHOICES}\n## 446. Which size?\n\n${CHOICES.replaceAll("Inter", "Big")}` }),
      /it asks 446 twice/,
    ],
    [doc({ top: `## 446. Which <!-- a\nb --> font?\n\n${CHOICES}` }), /isn't clear/],
    [doc(), /its 446 has no choice c/, { pick: "c" }],
    [doc(), /it asks another question numbered 446 now/, { asked: "Which name goes on the invoice?" }],
    [doc({ top: "" }), /it doesn't ask 446 any more/],
  ]) {
    const now = settle(text, said(more));
    assert.deepEqual([now.text, why.test(now.left)], [null, true], now.left);
    assert.match(now.left, /so settle 446 there by hand$/);
  }
});

test("a second answer takes the first one's line wherever it is, and words added to a line stay", () => {
  const first = settle(doc(), said()).text,
    line = "**Settled:** 446b (12/26, 3:40pm). Geist.",
    second = said({ line, was: [LINE], pick: "b" });
  assert.equal(settle(first, said()).text, first);
  assert.equal(settle(first, second).text, first.replace(LINE, line));
  const added = first.replace(LINE, `${LINE} Built 12/27, he likes it.`);
  assert.equal(settle(added, said()).text, added);
  // Even where an answer before it has the very same line.
  assert.equal(settle(added, said({ was: [line, LINE] })).text, added);
  assert.equal(settle(added, second).text, added.replace(LINE, line));
  // Its session has trimmed the section since.
  const trimmed = doc({ top: "", rest: `## Details\n\n### Settled\n\n${LINE}\n` });
  assert.deepEqual(settle(trimmed, second), { text: trimmed.replace(LINE, line) });
  assert.equal(onList(null, said()), `# Settled answers\n\n${LINE}\n`);
  assert.equal(onList("- one\n\n", said()), `- one\n${LINE}\n\n`);
  assert.equal(onList(`${LINE}\r\n- two\r\n`, second), `${line}\r\n- two\r\n`);
});

test("the board loses only the line that asks the same", () => {
  const its = {
      number: "446",
      title: "Which font?",
      line: "- **446.** nav: which font? a (pick) Inter, it's here / b Geist",
    },
    board = (line) =>
      `## Needs you\n\n${line}\n  - a note under it\n- **447.** nav: which size? a (pick) big, it reads / b small\n`;
  const rest = "## Needs you\n\n- **447.** nav: which size? a (pick) big, it reads / b small\n";
  assert.deepEqual(offBoard(board(its.line), its), { text: rest, went: ["  - a note under it"] });
  assert.equal(offBoard(board("- **446.** nav: which font? a (pick) Inter, new words / b Geist"), its).text, rest);
  assert.equal(offBoard(board("- **446.** nav: which color? a (pick) blue, it's calm / b red"), its), null);
  assert.equal(
    onBoard("## Workers\n\nNone yet.\n", "add", "nav", "site, fix it · worker").text,
    "## Workers\n\n- nav: site, fix it · worker\n\nNone yet.\n",
  );
  assert.equal(
    onBoard("# Board", "add", "nav", "site, fix it · worker").text,
    "# Board\n\n## Workers\n\n- nav: site, fix it · worker\n",
  );
});

test("a file somebody saves in the meantime is read again, and one with nothing to do isn't touched", () => {
  const file = join(tempFolder("swap-"), "doc.md");
  writeFileSync(file, "one\n");
  let looks = 0;
  swap(file, (text) => {
    if (!looks++) writeFileSync(file, "one, and theirs\n");
    return `${text}mine\n`;
  });
  assert.deepEqual([readFileSync(file, "utf8"), looks], ["one, and theirs\nmine\n", 2]);
  swap(file, () => null);
  assert.deepEqual([readFileSync(file, "utf8"), existsSync(`${file}.recording`)], ["one, and theirs\nmine\n", false]);
});
