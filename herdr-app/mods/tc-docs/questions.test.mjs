import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { parseDoc } = await loadMod("tc-docs/docs.js");
const { askOf, questionsIn, missedSome, answerText, splitAsk } = await loadMod("tc-docs/questions.js");
const { named } = await loadMod("../shared/decision.js");

const doc = (text) => parseDoc("x.md", `# Picks\n\nVerdict: needs you: pick.\n\n${text}`, 2026);
const asked = (text) =>
  questionsIn(doc(text)).map((q) => [
    q.id,
    q.title,
    q.options.map((o) => `${o.letter}${o.recommended ? "*" : ""}`).join(" "),
  ]);

// The way HQ's picks docs write them.
const PICKS = `## 20. Which direction for Files?

![Three](three.png)

- **a. The list beside the diff.** Recommended: it reuses what is there.
- **b. One long scroll.** Files fold away.
- **c. The reader.** Nicest for docs.

Each one is larger in the plan.

## 21. Answer from the doc?

- **a. Yes.** Your click goes to the session that asked. Recommended: Done can't answer anything.
- **b. No.** Keep Done.

## Already done

- **Bigger text.** Shorter lines.
- **More space.** Between items.
`;

// The way a retro writes them.
const RETRO = `## Picks

**R1. One command that pushes** · \`ask\`

I said it was pushed.

- **a (recommended):** a small script.
- **b:** leave it.

**R2. Long builds**
The terminal was still labeled HQ.
- **a (recommended):** one worker.
- **b:** keep building here.

**R3. Check line length** · \`dispatch\`, done

The docs page had a comment.
`;

test("each set of lettered choices is a question, named by the heading above it", () => {
  assert.deepEqual(asked(PICKS), [
    ["20", "Which direction for Files?", "a* b c"],
    ["21", "Answer from the doc?", "a* b"],
  ]);
});

test("a question can be named by a bold line, as retros do", () => {
  assert.deepEqual(asked(RETRO), [
    ["R1", "One command that pushes", "a* b"],
    ["R2", "Long builds", "a* b"],
  ]);
});

test("a question with no number keeps its words as its name", () => {
  assert.deepEqual(asked("## Which font?\n\n- **a.** Figtree\n- **b.** Inter. *Recommended: it's narrower.*\n"), [
    [null, "Which font?", "a b*"],
  ]);
});

test("a list that isn't a set of choices stays a list", () => {
  assert.deepEqual(asked("## Notes\n\n- **a day later** it broke\n- **b-side** is fine\n"), []);
  assert.deepEqual(asked("## One\n\n- **a.** only one\n"), [], "one choice is no choice");
  assert.deepEqual(asked("## Two\n\n- **b.** starts late\n- **c.** and goes on\n"), []);
  assert.deepEqual(asked("- **a.** nothing\n- **b.** names these\n"), [], "no question above them");
});

test("two sets of choices under one heading don't share it", () => {
  assert.deepEqual(asked("## 4. Font?\n\n- **a.** x\n- **b.** y\n\nAnd then:\n\n- **a.** z\n- **b.** w\n"), [
    ["4", "Font?", "a b"],
  ]);
});

test("a choice gives its label and its words as the page draws them", () => {
  const [first, second] = questionsIn(doc(PICKS))[0].options;
  assert.equal(first.label.text, "The list beside the diff.");
  assert.equal(first.body.text, "It reuses what is there.", "the tag says it's recommended");
  assert.equal(second.body.text, "Files fold away.");
  const retro = questionsIn(doc(RETRO))[0].options[0];
  assert.deepEqual([retro.label.text, retro.body.text], ["", "a small script."]);
});

test("the words after a choice's name start a line of their own, without the mark that joined them", () => {
  const said = (line) => questionsIn(doc(`## 3. Which?\n\n- ${line}\n- **b. No.**`))[0].options[0].body;
  assert.equal(
    said("**a. One more review first**, then live if it finds nothing.").text,
    "Then live if it finds nothing.",
  );
  assert.equal(said("**a. Yes**, recommended: it's quick.").text, "It's quick.");
  assert.equal(said("**a. Yes,** then live.").text, "Then live.");
  for (const joined of ["** (recommended), ", "**: ", "** - ", "** \u2014 ", " (recommended)**, "])
    assert.equal(said(`**a. Yes${joined}then live.`).text, "Then live.", joined);
  assert.equal(said("**a. Yes** then live.").text, "then live.", "it goes on with no mark, so it's as written");
  assert.equal(said("**a. Yes**.").text, "");
  assert.equal(said("**a. Narrower** .5px on each side.").text, ".5px on each side.");
  assert.equal(said("**a.** , as it was.").text, ", as it was.", "with no name it's the only line there is");
  const source = "- **a. Yes**, then live.",
    body = said(source.slice(2)),
    at = source.indexOf("live");
  assert.deepEqual(body.range(at, at + 4), [5, 9], "what's marked in it stays on its word");
});

test("a question is the same one after its answer's wording changes, and a new one when its choices do", () => {
  const key = (text) => questionsIn(doc(text))[0].key;
  assert.equal(key(PICKS), key(PICKS.replace("Files fold away.", "Files fold.")));
  assert.notEqual(key(PICKS), key(PICKS.replace("One long scroll", "Two columns")));
  assert.notEqual(key(PICKS), key(PICKS.replace("Which direction for Files?", "Which direction for Changes?")));
});

test("a heading that ends in (live now) asks about what's already live, and stays the same question", () => {
  const [plain] = questionsIn(doc(PICKS)),
    marked = questionsIn(doc(PICKS.replace("Which direction for Files?", "Which direction for Files? (live now)")));
  assert.deepEqual([marked[0].live, marked[0].title, marked[0].key], [true, plain.title, plain.key]);
  assert.equal(marked[1].live, undefined);
  // Said anywhere else it's only words.
  const said = questionsIn(doc(PICKS.replace("Which direction for Files?", "Is (live now) a good mark?")));
  assert.equal(said[0].live, undefined);
});

test("which choice is live already is said by that mark, or in the words over the choices", () => {
  const over = (words, title = "Which direction for Files?") =>
    questionsIn(
      doc(
        `## 20. ${title}\n\n${words}\n\n- **a. The list.** Recommended: it reuses what is there.\n- **b. One long scroll.** Files fold.`,
      ),
    )[0].kept;
  assert.equal(over("All three show where the tab would land, and a is live now."), "a"); // Asked on 12/25.
  assert.equal(over("**b** is already live, so nothing waits."), "b");
  assert.equal(over("Nothing waits on it.", "Which direction for Files? (live now)"), "a", "with the pick");
  for (const none of ["A is built and waits.", "It is live now.", "d is live now.", "Once a is live, b goes."])
    assert.equal(over(none), undefined, none);
});

test("the answers read like a reply typed in chat, with notes under them", () => {
  const qs = questionsIn(doc(PICKS)),
    [one, two] = qs.map((q) => q.key);
  assert.equal(
    answerText("Picks", qs, { [one]: { pick: "c" }, [two]: { pick: "a" } }),
    '20c 21a\n\nAnswered in Docs, on "Picks".',
  );
  assert.equal(
    answerText("Picks", qs, {
      [one]: { note: " both a and c,\nwith c first \n" },
      [two]: { pick: "b", note: "for now" },
    }),
    '21b\n20: both a and c,\n    with c first\n21: for now\n\nAnswered in Docs, on "Picks".',
  );
  assert.equal(
    answerText("Picks", qs, { [two]: { pick: "a" } }),
    '21a\n\nAnswered in Docs, on "Picks".',
    "one left alone isn't mentioned",
  );
});

test("a question with no number is answered by its words, so a reply never starts with a slash or a bang", () => {
  const qs = questionsIn(doc("## /compact now?\n\n- **a.** yes\n- **b.** no\n"));
  assert.equal(
    answerText("P", qs, { [qs[0].key]: { pick: "a", note: "after lunch" } }),
    '"/compact now?" a\n"/compact now?": after lunch\n\nAnswered in Docs, on "P".',
  );
});

test("the wait command names a doc and, with it, the session that asks", () => {
  assert.deepEqual(splitAsk("C:/a/Picks 2026-12-19.md from t14k"), { path: "C:/a/Picks 2026-12-19.md", from: "t14k" });
  assert.deepEqual(splitAsk("/a/notes from home.md"), { path: "/a/notes from home.md", from: null });
  assert.deepEqual(splitAsk("/a/x.md from mac/t7"), { path: "/a/x.md", from: "mac/t7" });
  assert.deepEqual(
    splitAsk("/a/x.md from "),
    { path: "/a/x.md", from: null },
    "outside a Herdr terminal the address is empty",
  );
});

const asks = (body) => questionsIn(parseDoc("a.md", `# A\n\nVerdict: needs you: picks\n\n${body}`, 2026));
const shape = (body) =>
  asks(body).map((q) => `${q.id}${q.options.map((o) => o.letter + (o.recommended ? "*" : "")).join("")}`);

test("a choice may carry its question's number, and a second number starts a second question", () => {
  const [q] = asks(
    "## 3. How much color?\n\n- **3a (recommended): short tint.** It fades.\n- **3b: full page.** Loud.\n",
  );
  assert.deepEqual(
    [q.id, q.title, q.options.map((o) => [o.label.text, o.body.text])],
    [
      "3",
      "How much color?",
      [
        ["short tint.", "It fades."],
        ["full page.", "Loud."],
      ],
    ],
  );
  assert.deepEqual(shape("## Both\n\n- **1a. Yes.**\n- **1b. No.**\n- **2a. Yes.**\n- **2b. No.**\n"), ["1ab", "2ab"]);
});

test("a list with the one that was built isn't asked again, unless anything around it still asks", () => {
  const dot = ({
    title = "The blue dot",
    lead = "It sat half on the edge.",
    last = "Built: the left says how it stands.",
    end = "",
  }) =>
    asks(
      `## ${title}\n\n${lead}\n\n- **a. Past the dot.** Two marks at the left.\n- **b. By the time.** ${last}\n\n${end}\n\n## Next\n\nWhy?\n`,
    ).length;
  assert.equal(dot({}), 0);
  for (const asking of [
    { last: "Easy to miss." },
    { last: "Built on the old one." },
    { last: "Built, tested and live within a day." },
    { last: "Built: it's live now. Keep it?" },
    { title: "Where does the blue dot go?" },
    { title: "Pick the dot's look" },
    { lead: "Tell me what you'd like." },
    { lead: "Which one do you want?\n\nIt sat half on the edge." },
    { end: "Which one do you want?" },
  ])
    assert.equal(dot(asking), 1, JSON.stringify(asking));
});

test("a pick doesn't stay on a letter whose picture was swapped for another", () => {
  const key = (...pictures) =>
    asks(`## 5. Which look?\n\n${pictures.map((picture, i) => `- **${"ab"[i]}.**\n\n${picture}\n`).join("\n")}`)[0].key;
  const [bar, list] = ["![A bar](bar.png)", "![A list](list.png)"],
    swapped = (alts) =>
      assert.notEqual(
        key(...alts.map((alt, i) => `![${alt}](${["bar", "list"][i]}.png)`)),
        key(...alts.map((alt, i) => `![${alt}](${["list", "bar"][i]}.png)`)),
        alts[0],
      );
  assert.equal(key(bar, list), key(bar, list));
  assert.notEqual(key(bar, list), key(list, bar));
  for (const alts of [
    ["Screenshot", "Screenshot"],
    ["Option A", "Option B"],
    ["5a", "5b"],
  ])
    swapped(alts);
});

test("(recommended) counts wherever it stands by a choice's letter or name, and never shows twice", () => {
  const says = (line) => {
    const [q] = asks(`## 1. Which?\n\n- ${line}\n- **b. Call.** Slower.\n`),
      [a] = q.options,
      source = line.toLowerCase();
    assert.equal(a.tagAt[0], source.indexOf("recommended") + 2);
    return [a.recommended, a.label.text, a.body.text];
  };
  for (const line of [
    "**a. Letter** (recommended). Quick.",
    "**a. Letter (recommended).** Quick.",
    "**a. Letter (recommended)** - Quick.",
    "**a. Letter** (Recommended) — Quick.",
    "**a (recommended): Letter** Quick.",
  ])
    assert.deepEqual(says(line), [true, "Letter", "Quick."], line);
  assert.deepEqual(says("**a. Letter.** (recommended)"), [true, "Letter.", ""]);
  const [q] = asks(
    "## 1. Which?\n\n- **a. Letter** (recommended only if it rains). Quick.\n- **b. Call** (not recommended). Slow.\n",
  );
  assert.deepEqual(
    q.options.map((o) => [o.recommended, o.body.text]),
    [
      [false, "(recommended only if it rains). Quick."],
      [false, "(not recommended). Slow."],
    ],
  );
});

test("a choice the doc warns against isn't the recommended one, and keeps its words", () => {
  const [q] = asks(
    "## 20. Drop it?\n\n- **a. Drop it.** Not recommended: can't undo.\n- **b. Keep it.** It works. Recommended: safer.\n",
  );
  assert.deepEqual(
    q.options.map((o) => [o.recommended, o.body.text]),
    [
      [false, "Not recommended: can't undo."],
      [true, "It works. Safer."],
    ],
  );
});

test("a recommendation can say more before its colon, unless that's when it holds", () => {
  const says = (words) => {
    const [a] = asks(`## 1. Which?\n\n- **a. Letter.** ${words}\n- **b. Call.** Slower.\n`)[0].options;
    return [a.recommended, a.body.text];
  };
  for (const [words, body] of [
    ["Recommended, as reworked: quick.", "Quick."],
    ["Recommended, and live: your own idea.", "Live: your own idea."],
    ["Recommended and built: every edge lines up.", "Built: every edge lines up."],
  ])
    assert.deepEqual(says(words), [true, body]);
  for (const words of [
    "Recommended, if it rains: quick.",
    "Recommended, and only when it rains: quick.",
    "Recommended and not live: quick.",
    "Not recommended, and live: quick.",
  ])
    assert.deepEqual(says(words), [false, words]);
});

test("a picture between two choices doesn't end the question", () => {
  assert.deepEqual(
    shape(
      "## 4. Which?\n\n- **a. One.**\n\n![one](one.png)\n\n- **b. Two.**\n\n![two](two.png)\n\n## 5. Next?\n\n- **a. Yes.**\n- **b. No.**\n",
    ),
    ["4ab", "5ab"],
  );
});

test("code under a choice, however deep, doesn't end the question, and neither do the words after it", () => {
  for (const by of ["  ", "    "])
    assert.deepEqual(
      shape(
        `## 4. Which?\n\n- **a. One.** Run:\n\n${by}\`\`\`sh\n${by}pnpm dev\n${by}\`\`\`\n${by}Then look.\n- **b. Two.**\n`,
      ),
      ["4ab"],
    );
  assert.deepEqual(
    shape(
      "## 4. Which?\n\n- **a. One.** Run:\n\n    ```sh\n    a\n    ```\n\n    Then look.\n\n    ![shot](a.png)\n\n    Then wait.\n- **b. Two.**\n",
    ),
    ["4ab"],
    "however much of it follows",
  );
  assert.deepEqual(
    shape(
      "1. Run it:\n   ```sh\n   a\n   ```\n\n### 5. Which?\n\n- **a. One.** Because:\n  - this\n  - that\n- **b. Two.**\n",
    ),
    ["5ab"],
    "code in a list before it",
  );
  assert.deepEqual(
    shape("## 4. Which?\n\n- **a. One.**\n\n```sh\na\n```\n\n## 5. Next?\n\n- **b. No.**\n"),
    [],
    "a new heading does end it",
  );
});

test("a heading over the choices alone keeps the numbered question's name, and no two questions share a key", () => {
  const found = asks(
    "## 20. Font?\n\n### Options\n\n- **a. Yes.**\n- **b. No.**\n\n## 21. Size?\n\n### Options\n\n- **a. Yes.**\n- **b. No.**\n",
  );
  assert.deepEqual(
    found.map((q) => [q.id, q.title]),
    [
      ["20", "Font?"],
      ["21", "Size?"],
    ],
  );
  assert.deepEqual(shape("## 20. Font?\n\n### Background\n\nWords.\n\n### Options\n\n- **a. Yes.**\n- **b. No.**\n"), [
    "20ab",
  ]);
  assert.equal(
    asks("## 20. Font?\n\nWords.\n\n## Later\n\n### Options\n\n- **a. Yes.**\n- **b. No.**\n")[0].title,
    "Later",
  );
  const apart = asks(
    "## 3. Rollout\n\n### Which font?\n\n- **a. Yes.**\n- **b. No.**\n\n### Which color?\n\n- **a. Yes.**\n- **b. No.**\n",
  );
  assert.deepEqual(
    apart.map((q) => [q.id, q.title]),
    [
      [null, "Which font?"],
      [null, "Which color?"],
    ],
  );
  const same = asks("## Pick\n\n- **a. Yes.**\n- **b. No.**\n\n## Pick\n\n- **a. Yes.**\n- **b. No.**\n");
  assert.notEqual(same[0].key, same[1].key);
});

test("a choice with no name that now says something else is another question, so no pick carries over", () => {
  const key = (b) => asks(`**R1. The script?**\n\n- **a (recommended):** fix it.\n- **b:** ${b}\n`)[0].key;
  assert.notEqual(key("leave it."), key("delete it."));
});

test("choices that couldn't be read are known about", () => {
  const missed = (body) => missedSome(parseDoc("a.md", `# A\n\n${body}`, 2026));
  assert.equal(missed("## 1. One?\n\n- **a. Yes.**\n- **b. No.**\n"), false);
  assert.equal(
    missed("## 1. One?\n\n- **a. Yes.**\n- **b. No.**\n\n## 2. Two?\n\n- **b. Yes.**\n- **c. No.**\n"),
    true,
  );
  assert.equal(missed("## 1. One?\n\n- **a. Yes.**\n- **b. No.**\n- **c (recommended, cheapest): maybe.**\n"), true);
  assert.equal(
    missed(
      "## What you decided\n\n- **20c.** The reader.\n- **21a.** Answer from the doc.\n\nThen:\n\n- **a.** One more.\n",
    ),
    false,
  );
});

// What a close lists for a veto: each letter is its own item, already done, with what he'd get instead.
test("a list of what was already built is no question, and doesn't make a doc ask for more", () => {
  const instead =
    "- **a.** The list is one column. Instead it stays two.\n- **b.** `x`: groups open. Otherwise they'd keep their folds.\n- **c.** The button is gone.\n";
  const missed = (text) => missedSome(doc(text)),
    real = "## 1. One?\n\n- **a. Yes.** Recommended: quick.\n- **b. No.** Slow.\n\n";
  assert.deepEqual(asked(`### Worth your eye\n\n${instead}`), []);
  assert.deepEqual(
    asked("## Built this way, say if not\n\n- **a. One column.** Easier.\n- **b. No button.** Quieter.\n"),
    [],
    "its heading says so",
  );
  assert.deepEqual(
    asked(
      "## What works now\n\nIt's live.\n\n**Built this way, say if not:**\n\n- **a. One column.** Easier.\n- **b. No button.** Quieter.\n",
    ),
    [],
    "or the bold line right above it",
  );
  assert.equal(missed(`${real}### Worth your eye\n\n${instead}`), false);
  assert.equal(
    missed(`${real}### Worth your eye\n\n- **q.** One card. Instead two.\n- **r.** No line. Instead it comes back.\n`),
    false,
    "one that carries on from another list's letters",
  );
  assert.equal(
    missed(`${real}## Later\n\n- **q.** One card.\n- **r.** Two cards.\n`),
    true,
    "a list that says neither may still ask",
  );
});

test("choices that say instead are still a question when the doc asks one", () => {
  const body = "- **a. Keep it.** As now.\n- **b. Drop it.** Instead you get a menu.\n";
  assert.equal(asked(`## Keep the button?\n\n${body}`).length, 1, "a question mark");
  assert.equal(asked(`## 4. The button\n\n${body}`).length, 1, "a number");
  assert.equal(
    asked(`## The button\n\n${body.replace("As now", "Recommended: as now")}`).length,
    1,
    "a recommended choice",
  );
  assert.equal(asked(`## Keep it or not? Pick one\n\n${body}`).length, 1, "a question mark before the end");
  assert.equal(
    asked(`## The button\n\nWhich do you want?\n\n- **a. Keep it.** Otherwise it goes.\n${body.split("\n")[1]}\n`)
      .length,
    1,
    "one in the line right above",
  );
  assert.equal(asked(`## The button\n\n${body}`).length, 1, "only half of them say it");
  assert.equal(
    asked(
      "## Pick a layout\n\n- **a. Cards.** One each, instead of a row.\n- **b. Table.** Denser, instead of a card each.\n",
    ).length,
    1,
    "instead of is a comparison",
  );
  assert.equal(
    asked(
      "## The tasks view\n\n- **a. Keep it.** Nothing changes.\n- **b. Cards** instead, one per task.\n- **c. Rows** instead, one line each.\n",
    ).length,
    1,
    "and so is one right after a choice's name",
  );
  assert.equal(
    asked(
      "## The layout\n\nI went with cards for now, say if not.\n\n- **a. Cards.** One each.\n- **b. Table.** Denser.\n",
    ).length,
    1,
    "words in passing above it",
  );
});

test("a verdict that's only numbers gives way to the questions it means", () => {
  const says = (verdict, body = PICKS) =>
    askOf(parseDoc("x.md", `# Picks\n\nVerdict: needs you: ${verdict}\n\n${body}`, 2026));
  assert.equal(says("20 and 21"), "20. Which direction for Files? 21. Answer from the doc?");
  assert.equal(says("answer question 21."), "21. Answer from the doc?");
  assert.equal(says("answer 41"), "Question 41");
  assert.equal(says("21."), "21. Answer from the doc?");
  assert.equal(says("questions 20 to 21"), "20. Which direction for Files? 21. Answer from the doc?");
  assert.equal(
    says("19 to 20"),
    "Question 19. 20. Which direction for Files?",
    "a range's ends are named, so neither drops",
  );
  assert.equal(says("21 to 24"), "21. Answer from the doc? Question 24.");
  assert.equal(says("pick 20"), "Pick 20", "words of its own stay");
  assert.equal(says("41 and 42"), "Questions 41 and 42", "none of them can be read");
  assert.equal(says("41"), "Question 41");
  assert.equal(says("question 41"), "Question 41");
  assert.equal(
    says("20 and 42"),
    "20. Which direction for Files? Question 42.",
    "one the doc doesn't have still waits",
  );
  assert.equal(
    says("20 and 21", PICKS.replace("Which direction for Files?", "Files layout")),
    "20. Files layout. 21. Answer from the doc?",
  );
});

test("a picture under each choice is that choice's, and one that isn't under every one is nobody's own", async () => {
  const { picturesOf } = await loadMod("tc-docs/questions.js"),
    of = (body) => {
      const it = doc(body);
      return questionsIn(it).map((q) => picturesOf(it, q).map(({ letter, index }) => letter + it.blocks[index].src));
    };
  const left = "- **5a. Left** (recommended): x\n",
    right = "- **5b. Right**: y\n";
  assert.deepEqual(of(`**5. Which one?**\n\n${left}\n![l](l.png)\n\n${right}\n![r](r.png)\n`), [["al.png", "br.png"]]);
  assert.deepEqual(of(`**5. Which one?**\n\n![all](all.png)\n\n${left}${right}`), [[]]);
  assert.deepEqual(of(`**5. Which one?**\n\n${left}${right}\n![next](next.png)\n`), [[]], "what's after the last");
});

test("a choice with only its letter in bold is named by its first sentence, without its reason", () => {
  const names = (...choices) =>
    questionsIn(doc(`## 20. Which?\n\n${choices.map((says) => `- ${says}`).join("\n")}\n`))[0].options.map(named);
  assert.deepEqual(
    names(
      "**a.** Use it from now on. *Recommended: every new doc comes out this way.*",
      "**b.** Keep the old one, e.g. in work repos",
    ),
    ["Use it from now on", "Keep the old one, e.g. in work repos"],
  );
  assert.deepEqual(names("**a. Yes. For now.** Recommended: it's quicker.", "**b.** No. Leave it."), [
    "Yes. For now",
    "No",
  ]);
  // A short form's dot isn't the end of one.
  assert.deepEqual(
    names(
      "**a.** Match iOS vs. Android. It's what most apps do.",
      "**b.** Ask Dr. Lee on Main St. Louis can wait, e.g. Monday. It's slower.",
      "**c.** Show approx. 40 rows. More is slow.",
    ),
    ["Match iOS vs. Android", "Ask Dr. Lee on Main St. Louis can wait, e.g. Monday", "Show approx. 40 rows"],
  );
  assert.deepEqual(
    names(
      "**a.** Dr. Lee decides. It's quicker.",
      "**b.** Approx. 40 rows. Less.",
      "**c.** Keep No. 5 on top. It's best.",
    ),
    ["Dr. Lee decides", "Approx. 40 rows", "Keep No. 5 on top"],
  );
});
