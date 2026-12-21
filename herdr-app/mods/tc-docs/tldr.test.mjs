import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { parseDoc, findIn } = await loadMod("tc-docs/docs.js"), { pointsIn } = await loadMod("tc-docs/tldr.js"), { questionsIn } = await loadMod("tc-docs/questions.js");
const doc = (text) => parseDoc("x.md", `# T\n\n${text}\n`, 2026);
// The words in the card, then the pieces left on the page.
const split = (text) => {
  const { blocks, tldr } = doc(text), words = (some) => some.map((b) => b.text).filter(Boolean);
  return tldr ? { card: words([{ text: blocks[tldr.at].text.slice(tldr.skip).trim() }, ...blocks.slice(tldr.at + 1, tldr.to)]), page: words([...blocks.slice(0, tldr.at), ...blocks.slice(tldr.to)]) } : null;
};

test("a TL;DR is found however it's written, and ends where its list does", () => {
  const card = ["- One.", "- Two."];
  for (const label of ["**TL;DR**", "**TL;DR:**", "TL;DR", "TLDR:", "## TL;DR", "### TL;DR (30 seconds)", "**TL;DR (30 seconds)**", "**TL;DR** (30 seconds)", "__TL;DR__", "_TL;DR_", "TL;DR \u2014"]) assert.deepEqual(split(`${label}\n\n- One.\n- Two.\n\nAfter.`), { card: /^#/.test(label) ? [...card, "After."] : card, page: /^#/.test(label) ? [] : ["After."] }, label);
  assert.deepEqual(split("**TL;DR**\n- One.\n- Two.\n\n## Next\n\nAfter."), { card, page: ["Next", "After."] }, "with no blank line before the list");
  assert.deepEqual(split("**TL;DR:** it's live.\n\nAfter."), { card: ["it's live."], page: ["After."] });
  assert.deepEqual(split("**TL;DR**\n\nIt's live.\n\nAfter."), { card: ["It's live."], page: ["After."] });
  assert.deepEqual(split("**TL;DR**\n\nIt's live.\n\n- One.\n  - Under it.\n\n```sh\nls\n```"), { card: ["It's live.", "- One.\n  - Under it."], page: ["```sh\nls\n```"] });
});

test("one written inside a quote joins the card without its quote marks, and ends where the quote does", () => {
  const card = ["- One.", "- Two."];
  for (const text of ["> **TL;DR**\n>\n> - One.\n> - Two.", ">**TL;DR:**\n>- One.\n>- Two.", "> ## TL;DR\n> - One.\n> - Two."]) assert.deepEqual(split(`${text}\n\n- After.`), { card, page: ["- After."] }, text);
  assert.deepEqual(split("> **TL;DR:** it's live.\n\nAfter."), { card: ["it's live."], page: ["After."] });
  const { body, blocks } = doc("> **TL;DR:** it's live.\n\nAfter."); assert.ok(body.includes(blocks[0].text), "so what changed in it can be found");
  for (const text of ["> TL;DR cards are next.", "Text.\n\n> A quote.\n> **TL;DR:** inside it.", "> **TL;DR**\n>\n> ```sh\n> ls\n> ```", "```md\n> **TL;DR:** an example.\n```", "> ## TL;DR\n> - **a. Red.** Warm.\n> - **b. Blue.** Cold.", "**TL;DR:** the first.\n\n> **TL;DR:** the second.", "> **TL;DR:** it is live and\nworks well."]) assert.equal(doc(text).body.trim(), text, "anything else stays the quote it is");
});

test("words that only mention one, an empty one, and one in a later section stay on the page", () => {
  assert.deepEqual(split("Do this first.\n\n**TL;DR**\n\n- One."), { card: ["- One."], page: ["Do this first."] }, "a line before it stays too");
  for (const text of ["TL;DR cards are next.", "TL;DR-style cards are next.", "TL;DR, verdict and date share a card.", "TL;DR's card is next.", "**TL;DR**, verdict and date share a card.", "**TL;DR**'s card is next.", "`TL;DR` cards are next.", "## TL;DR in the top card\n\n- One.", "- **TL;DR** in the card.", "**TL;DR**", "**TL;DR**\n\n![A picture](a.png)", "Text.", "## One\n\na\n\n## Two\n\n**TL;DR:** b."]) assert.equal(split(text), null, text);
});

test("its heading is no section of the page, and find skips the label the card leaves out", () => {
  const d = doc("## TL;DR\n\n- The TL;DR is one card.\n\n## Next\n\nAfter.");
  assert.deepEqual(d.blocks.filter((b) => b.kind === "h2").map((b) => b.text), ["Next"]);
  assert.deepEqual(findIn(d, "tl;dr").map((h) => h.piece), [2]);
  const inline = doc("**TL;DR:** the TL;DR is one card.");
  assert.deepEqual(findIn(inline, "tl;dr").map(({ from, to }) => inline.blocks[0].text.slice(from, to)), ["TL;DR"]);
  assert.equal(findIn(inline, "tl;dr")[0].from, 15);
});

test("a TL;DR on its label's line keeps its first characters, whatever they are", () => {
  for (const words of ["`pnpm dev` works.", "[The report](r.md) says yes.", "~/docs is the folder.", "$5 a month.", "-5% on load.", "\u00dcber alles gut.", "*Maybe* later.", "**One** menu.", "skip `src/**` now.", "(Mac only) it works.", "(1) do this, (2) do that."]) {
    for (const label of ["TL;DR:", "**TL;DR:**", "**TL;DR**:", "**TL;DR.**", "**TL;DR (short):**", "TL;DR -"]) assert.deepEqual([split(`${label} ${words}`)?.card, doc(`${label} ${words}`).tldr?.lead], [[words], ""], label);
  }
  const said = (text) => { const { blocks, tldr } = doc(text); return [tldr.lead, pointsIn(blocks, tldr).said]; };
  assert.deepEqual(said("**TL;DR: skip `src/**` now.**"), ["**", "skip `src/**` now."], "the stars it opened are still open");
  assert.deepEqual(said("**TL;DR: it closes** on **Esc**."), ["**", "it closes on **Esc**."]);
});

test("a question right under a TL;DR's heading stays on the page", () => {
  const asks = "**1. Which color?**\n\n- **1a. Red.** Recommended: it's warm.\n- **1b. Blue.** Cold.";
  assert.deepEqual(split(`## TL;DR\n\n- It works.\n\n${asks}`).card, ["- It works."]);
  assert.equal(split(`## TL;DR\n\n${asks}`), null);
  assert.equal(split("## TL;DR\n\n- **a. Red.** Warm.\n- **b. Blue.** Cold."), null, "nor when the heading is the question's own name");
  const named = doc("## TL;DR\n\nIt works. Pick a color:\n\n- **a. Red.** Warm.\n- **b. Blue.** Cold.");
  assert.deepEqual([named.tldr, questionsIn(named).length], [null, 1], "with a line between them too");
});

test("find goes through the card first, then a line written above the TL;DR", () => {
  assert.deepEqual(findIn(doc("Press esc.\n\n**TL;DR**\n\n- Esc closes it.\n\n## How\n\nEsc."), "esc").map((h) => h.piece), [3, 1, 5]);
});
