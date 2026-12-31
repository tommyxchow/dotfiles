import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { parseDoc } = await loadMod("tc-docs/docs.js"),
  { cutOf, leadEnd, pointsIn, topOrder } = await loadMod("tc-docs/tldr.js"),
  { questionsIn } = await loadMod("tc-docs/questions.js");
// What's drawn of the summary, top to bottom, and what's left on the page under it.
const summed = (text) => {
  const made = parseDoc("x.md", `# T\n\n${text}\n`, 2026),
    { blocks, top } = made;
  return (
    top && {
      shows: topOrder(top).map((i) => blocks[i].text.slice(cutOf(made, i))),
      page: blocks.slice(top.to).map((b) => b.text),
    }
  );
};
const doc = (text) => parseDoc("x.md", `# T\n\n${text}\n`, 2026);
// The words in the card, then the pieces left on the page.
const split = (text) => {
  const { blocks, tldr } = doc(text),
    words = (some) => some.map((b) => b.text).filter(Boolean);
  return tldr
    ? {
        card: words([{ text: blocks[tldr.at].text.slice(tldr.skip).trim() }, ...blocks.slice(tldr.at + 1, tldr.to)]),
        page: words([...blocks.slice(0, tldr.at), ...blocks.slice(tldr.to)]),
      }
    : null;
};

test("a TL;DR is found however it's written, and ends where its list does", () => {
  const card = ["- One.", "- Two."];
  for (const label of [
    "**TL;DR**",
    "**TL;DR:**",
    "TL;DR",
    "TLDR:",
    "## TL;DR",
    "### TL;DR (30 seconds)",
    "**TL;DR (30 seconds)**",
    "**TL;DR** (30 seconds)",
    "__TL;DR__",
    "_TL;DR_",
    "TL;DR \u2014",
  ])
    assert.deepEqual(
      split(`${label}\n\n- One.\n- Two.\n\nAfter.`),
      { card: /^#/.test(label) ? [...card, "After."] : card, page: /^#/.test(label) ? [] : ["After."] },
      label,
    );
  assert.deepEqual(
    split("**TL;DR**\n- One.\n- Two.\n\n## Next\n\nAfter."),
    { card, page: ["Next", "After."] },
    "with no blank line before the list",
  );
  assert.deepEqual(split("**TL;DR:** it's live.\n\nAfter."), { card: ["it's live."], page: ["After."] });
  assert.deepEqual(split("**TL;DR**\n\nIt's live.\n\nAfter."), { card: ["It's live."], page: ["After."] });
  assert.deepEqual(split("**TL;DR**\n\nIt's live.\n\n- One.\n  - Under it.\n\n```sh\nls\n```"), {
    card: ["It's live.", "- One.\n  - Under it."],
    page: ["```sh\nls\n```"],
  });
});

test("one written inside a quote joins the card without its quote marks, and ends where the quote does", () => {
  const card = ["- One.", "- Two."];
  for (const text of [
    "> **TL;DR**\n>\n> - One.\n> - Two.",
    ">**TL;DR:**\n>- One.\n>- Two.",
    "> ## TL;DR\n> - One.\n> - Two.",
  ])
    assert.deepEqual(split(`${text}\n\n- After.`), { card, page: ["- After."] }, text);
  assert.deepEqual(split("> **TL;DR:** it's live.\n\nAfter."), { card: ["it's live."], page: ["After."] });
  const { body, blocks } = doc("> **TL;DR:** it's live.\n\nAfter.");
  assert.ok(body.includes(blocks[0].text), "so what changed in it can be found");
  for (const text of [
    "> TL;DR cards are next.",
    "Text.\n\n> A quote.\n> **TL;DR:** inside it.",
    "> **TL;DR**\n>\n> ```sh\n> ls\n> ```",
    "```md\n> **TL;DR:** an example.\n```",
    "> ## TL;DR\n> - **a. Red.** Warm.\n> - **b. Blue.** Cold.",
    "**TL;DR:** the first.\n\n> **TL;DR:** the second.",
    "> **TL;DR:** it is live and\nworks well.",
  ])
    assert.equal(doc(text).body.trim(), text, "anything else stays the quote it is");
});

test("words that only mention one, an empty one, and one in a later section stay on the page", () => {
  assert.deepEqual(
    split("Do this first.\n\n**TL;DR**\n\n- One."),
    { card: ["- One."], page: ["Do this first."] },
    "a line before it stays too",
  );
  for (const text of [
    "TL;DR cards are next.",
    "TL;DR-style cards are next.",
    "TL;DR, verdict and date share a card.",
    "TL;DR's card is next.",
    "**TL;DR**, verdict and date share a card.",
    "**TL;DR**'s card is next.",
    "`TL;DR` cards are next.",
    "## TL;DR in the top card\n\n- One.",
    "- **TL;DR** in the card.",
    "**TL;DR**",
    "**TL;DR**\n\n![A picture](a.png)",
    "Text.",
    "## One\n\na\n\n## Two\n\n**TL;DR:** b.",
  ])
    assert.equal(split(text), null, text);
});

test("a TL;DR on its label's line keeps its first characters, whatever they are", () => {
  for (const words of [
    "`pnpm dev` works.",
    "[The report](r.md) says yes.",
    "~/docs is the folder.",
    "$5 a month.",
    "-5% on load.",
    "\u00dcber alles gut.",
    "*Maybe* later.",
    "**One** menu.",
    "skip `src/**` now.",
    "(Mac only) it works.",
    "(1) do this, (2) do that.",
  ]) {
    for (const label of ["TL;DR:", "**TL;DR:**", "**TL;DR**:", "**TL;DR.**", "**TL;DR (short):**", "TL;DR -"])
      assert.deepEqual([split(`${label} ${words}`)?.card, doc(`${label} ${words}`).tldr?.lead], [[words], ""], label);
  }
  const said = (text) => {
    const { blocks, tldr } = doc(text);
    return [tldr.lead, pointsIn(blocks, tldr).said];
  };
  assert.deepEqual(
    said("**TL;DR: skip `src/**` now.**"),
    ["**", "skip `src/**` now."],
    "the stars it opened are still open",
  );
  assert.deepEqual(said("**TL;DR: it closes** on **Esc**."), ["**", "it closes on **Esc**."]);
});

test("a question right under a TL;DR's heading stays on the page", () => {
  const asks = "**1. Which color?**\n\n- **1a. Red.** Recommended: it's warm.\n- **1b. Blue.** Cold.";
  assert.deepEqual(split(`## TL;DR\n\n- It works.\n\n${asks}`).card, ["- It works."]);
  assert.equal(split(`## TL;DR\n\n${asks}`), null);
  assert.equal(
    split("## TL;DR\n\n- **a. Red.** Warm.\n- **b. Blue.** Cold."),
    null,
    "nor when the heading is the question's own name",
  );
  const named = doc("## TL;DR\n\nIt works. Pick a color:\n\n- **a. Red.** Warm.\n- **b. Blue.** Cold.");
  assert.deepEqual([named.tldr, questionsIn(named).length], [null, 1], "with a line between them too");
});

// ---- the summary at the top

const WHY = "**Why you have this:** you asked.";
test("a doc is summed up by what it opens with, under Where it stands, down to why you have it", () => {
  const at = "## Where it stands\n\n";
  assert.deepEqual(summed(`${at}It's live.\n\n${WHY}\n\nMore.`), { shows: ["It's live.", WHY], page: ["More."] });
  assert.deepEqual(
    summed(`${at}It's live.\n\n- One.\n- Two.\n\n${WHY}\n\n## Next`),
    { shows: ["It's live.", "- One.", "- Two.", WHY], page: ["Next"] },
    "with its points",
  );
  assert.deepEqual(summed(`${at}It's live.\n\n${WHY}`).shows.at(-1), WHY, "why comes last");
  assert.deepEqual(
    summed(`${at}It's live.\n\nThe strip is painted now.\n\n![a](a.png)`),
    { shows: ["It's live."], page: ["The strip is painted now.", "![a](a.png)"] },
    "a line over a picture stays with it",
  );
  const six = "- a\n- b\n- c\n- d\n- e\n- f";
  assert.deepEqual(summed(`${at}It's live.\n\n${six}`).shows, ["It's live."], "a long list isn't cut in two");
  assert.deepEqual(
    summed(`${at}It's live.\n\n${"word ".repeat(95)}`).shows,
    ["It's live."],
    "nor is it a wall of words",
  );
  assert.deepEqual(
    summed(`${at}It's live.\n\n- Two.\n- Run this to finish:\n\n\`\`\`sh\nls\n\`\`\``).page,
    ["- Two.", "- Run this to finish:", "```sh\nls\n```"],
    "a list that ends in a step stays with what's run",
  );
});

test("a TL;DR's first point says the result, and a doc with neither opens with its first paragraph alone", () => {
  assert.deepEqual(summed("## TL;DR\n\n- **It's live.**\n- Two.\n\n## Next"), {
    shows: ["**It's live.**", "- Two."],
    page: ["Next"],
  });
  assert.deepEqual(summed("**TL;DR:** it's live.\n\nAfter.").shows, ["it's live."]);
  assert.deepEqual(summed("One.\n\nTwo."), { shows: ["One."], page: ["Two."] });
});

test("a doc that opens with a picture, a question, a list, a quote or a step has no result to lift out", () => {
  for (const text of [
    "![a](a.png)",
    "- One.\n- Two.",
    "> Said.",
    "**The parts**\n\nOne.",
    "What works now:\n\n- One.",
    "Type `yes` in the `nav` session.",
    `## Where it stands\n\n${WHY}`,
    "## Another part\n\nOne.",
    "**1. Which color?**\n\n- **1a. Red.** Warm.\n- **1b. Blue.** Cold.",
  ])
    assert.equal(summed(text), null, text);
});

test("the result is its first sentence, cut only where nothing is left open", () => {
  const cut = (text) => [text.slice(0, leadEnd(text)), text.slice(leadEnd(text))];
  assert.deepEqual(cut("The nav is live. A Mac is untried."), ["The nav is live. ", "A Mac is untried."]);
  assert.deepEqual(cut("**The nav is live.** `x` is next."), ["**The nav is live.** ", "`x` is next."]);
  for (const whole of [
    "The nav is live",
    "It's v2.1 now, e.g. on a Mac",
    "**It's live. And it works.**",
    "[It's live. Look](a.md)",
    "It says `a. B` now",
  ])
    assert.deepEqual(cut(whole), [whole, ""]);
  assert.equal(cut("**December 30, 9:27pm.** The pool plays. More.")[0], "**December 30, 9:27pm.** The pool plays. ");
});

test("the first sentence never ends inside a mark, a name's title or a country's", () => {
  const first = (text) => text.slice(0, leadEnd(text)).trim();
  assert.equal(first("*It's live. And it works.* More."), "*It's live. And it works.*");
  assert.equal(first("_It's live. And it works._ More."), "_It's live. And it works._");
  assert.equal(first("~~It's live. And it works.~~ More."), "~~It's live. And it works.~~");
  assert.equal(first("Mr. Smith's page is live. More."), "Mr. Smith's page is live.");
  assert.equal(first("The U.S. Mac is live. More."), "The U.S. Mac is live.");
  assert.equal(first("The some_name file is *live*. More."), "The some_name file is *live*.");
  for (const plain of [
    "All `*.md` files are read.",
    "The `_private` folder is gone.",
    "It is 5 * 3 wide.",
    "It takes `~~` now.",
  ])
    assert.equal(first(`${plain} More of it. And more.`), plain);
});
