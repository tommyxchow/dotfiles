import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

host.reset({});
const { parseDoc } = await loadMod("tc-docs/docs.js"),
  { VERDICT, anchorOf, placeOf, followParts, commentsText } = await loadMod("tc-docs/comment-store.js"),
  { commentsOn, keepComments, textOf, unsentOn } = await loadMod("../shared/doc-comments.js");
const doc = (body) => ({ ...parseDoc("x.md", `# T\n\n${body}\n`, 2026), key: "~/docs/x.md", path: "C:/docs/x.md" });
const at = (d, words) => d.blocks.findIndex((b) => (b.text ?? "").includes(words));
// Where a comment on the part with `words` is once the doc says `after`: the words there now, and whether it changed.
const moved = (before, words, after) => {
  const was = doc(before),
    now = doc(after),
    { index, changed } = placeOf(now, anchorOf(was, at(was, words)));
  return [now.blocks[index]?.text ?? now.verdict.text, changed];
};

const BODY =
  "## One\n\nFirst part.\n\nSecond part.\n\n- An item.\n- Another.\n\n## Two\n\nSame words.\n\n## Three\n\nSame words.";
test("a comment stays on its part when the doc around it changes", () => {
  assert.deepEqual(moved(BODY, "Second", `New top.\n\n${BODY}`), ["Second part.", false], "with a paragraph above");
  assert.deepEqual(
    moved(BODY, "Second", BODY.replace("Second part.\n\n", "").replace("## Three", "Second part.\n\n## Three")),
    ["Second part.", false],
    "moved to another section",
  );
  assert.deepEqual(
    moved("A long line that is wrapped.", "long", "A long line\nthat is wrapped."),
    ["A long line\nthat is wrapped.", false],
    "wrapped elsewhere",
  );
  assert.deepEqual(moved("1. One.\n2. Two.", "Two", "1. One.\n2. New.\n3. Two."), ["3. Two.", false], "numbered again");
  assert.deepEqual(moved("## A\n\nText.", "A", "### A\n\nText."), ["A", false], "a heading a level down");
});

test("of parts that say the same, it stays on its own", () => {
  const was = doc(BODY),
    last = was.blocks.length - 1,
    now = doc(`Up here.\n\nSame words.\n\n${BODY}`);
  assert.equal(placeOf(now, anchorOf(was, last)).index, now.blocks.length - 1);
  assert.equal(
    placeOf(now, anchorOf(was, at(was, "Same words"))).index,
    now.blocks.findIndex((b) => b.text === "Two") + 1,
  );
});

test("on a part that was reworded or taken out, it says so and stays where that was", () => {
  assert.deepEqual(moved(BODY, "Second", BODY.replace("Second part.", "Now it's this.")), ["Now it's this.", true]);
  assert.deepEqual(
    moved(BODY, "Second", BODY.replace("Second part.\n\n", "")),
    ["First part.", true],
    "taken out, under what was over it",
  );
  assert.deepEqual(
    moved(BODY, "Another", BODY.replace("- An item.\n- Another.", "Neither.")),
    ["Neither.", true],
    "by what comes after",
  );
  assert.deepEqual(
    moved(BODY, "Same", "## Two\n\nAll new.\n\nAnd this."),
    ["All new.", true],
    "under its section's heading",
  );
  assert.deepEqual(moved(BODY, "First", "Nothing left."), ["Nothing left.", true]);
  assert.equal(placeOf(doc(""), anchorOf(doc(BODY), 0)).changed, true, "in an empty doc too");
  const back = doc(BODY);
  assert.deepEqual(
    placeOf(back, anchorOf(back, 2)),
    { index: 2, changed: false },
    "and it's back on the part when that is",
  );
});

test("a comment on the verdict stays with the verdict", () => {
  const was = doc("Verdict: keep it.\n\nText."),
    on = anchorOf(was, VERDICT);
  assert.deepEqual(placeOf(doc("Verdict: keep it.\n\nOther.\n\nMore."), on), { index: VERDICT, changed: false });
  assert.deepEqual(placeOf(doc("Verdict: drop it.\n\nText."), on), { index: VERDICT, changed: true });
  assert.equal(placeOf(doc("Text."), on).changed, true, "with none any more");
});

test("a part reworded after several saves is still found by what was around it last", () => {
  const first = doc("Old over.\n\nMine.\n\nOld under."),
    second = doc("New.\n\nNew over.\n\nMine.\n\nNew under."),
    third = doc("New.\n\nNew over.\n\nReworded.\n\nNew under.");
  host.reset({});
  keepComments(first, { list: [{ id: "a", on: anchorOf(first, 1), text: "Why?" }] });
  followParts(second);
  const [{ on }] = commentsOn(first).list;
  assert.deepEqual(placeOf(third, on), { index: 2, changed: true });
  assert.equal(on.text, "Mine.");
});

test("older comments on unfinished code ignore trailing empty lines but notice edits", () => {
  for (const language of ["md", "js"]) {
    const source = `\`\`\`${language}\nlet a = 1;`,
      current = doc(`${source}\n  \n`),
      before = { ...current, blocks: [{ kind: "code", text: source }] },
      on = anchorOf(before, 0);
    assert.deepEqual(placeOf(current, on), { index: 0, changed: false });
    assert.equal(placeOf(doc(source.replace("1", "2")), on).changed, true);
  }
});

test("sending a draft comment locates the edited block now, even after undo restores an older anchor", () => {
  const draft = "```md\n## Shop\n\nNine.\n```",
    first = doc(`Intro.\n\n${draft}\n\nEnd.`),
    on = anchorOf(first, 1),
    next = doc(`Intro.\n\nMore.\n\nAnd more.\n\n${draft.replace("Nine.", "Ten.")}\n\nEnd.`);
  const message = commentsText(next, [{ on, text: "Say ten." }]);
  assert.match(message, /Markdown draft, block 4, lines 10–12, which has changed/);
  assert.match(message, /Nine\./);
  assert.doesNotMatch(commentsText(doc("Intro.\n\nEnd."), [{ on, text: "Gone?" }]), /block \d/);
});

test("sending from the Inbox without the doc quotes the draft without stale numbers", () => {
  const first = doc("Intro.\n\n```markdown\n## Shop\n\nNine.\n```");
  host.reset({});
  keepComments(first, { list: [{ id: "a", on: { ...anchorOf(first, 1), draft: "lines 6–8" }, text: "Say ten." }] });
  const header = { key: first.key, path: first.path, title: first.title },
    message = textOf(header, unsentOn(header));
  assert.match(message, /Markdown draft\n/);
  assert.match(message, /Nine\./);
  assert.doesNotMatch(message, /block \d|lines? \d/);
});

test("a comment on a draft follows the source lines as the doc grows above it", () => {
  const draft = "```md\n## Invoice\n```",
    first = doc(draft),
    next = doc(`A note.\n\n${draft}`);
  host.reset({});
  keepComments(first, { list: [{ id: "a", on: anchorOf(first, 0), text: "Which invoice?" }] });
  followParts(next);
  assert.match(commentsText(next, commentsOn(next).list), /Markdown draft, block 2, line 6/);
});

test("the message names the doc, quotes each part and keeps comments apart from answers", () => {
  const d = doc("## Plan\n\nIt ships on *Friday*.\n\n- One item.\n\n```sh\nls\n```\n\n![Shot](a.png)"),
    on = (words) => anchorOf(d, at(d, words));
  assert.equal(
    commentsText(d, [
      { on: on("Friday"), text: "Why Friday?\n\nMonday works." },
      { on: on("One item"), text: "Drop it." },
    ]),
    'My comments on "T", from Docs (C:/docs/x.md):\n\nComment 1: on the paragraph in "Plan"\n   > It ships on *Friday*.\n   Why Friday?\n\n   Monday works.\n\nComment 2: on the list item in "Plan"\n   > - One item.\n   Drop it.',
  );
  assert.match(
    commentsText(d, [{ on: on("ls"), text: "x" }], true),
    /^Apart from those answers, my comments on parts of that doc \(C:\/docs\/x\.md\):\n\nComment 1: on the code in "Plan"\n   > ```sh\n   > ls/,
  );
  assert.match(commentsText(d, [{ on: on("Shot"), text: "x" }]), /on the image in "Plan"\n   > !\[Shot\]\(a\.png\)/);
  assert.match(
    commentsText(doc("Other."), [{ on: on("Friday"), text: "x" }]),
    /on the paragraph in "Plan", which has changed since I wrote this\n   > It ships/,
  );
  assert.match(
    commentsText(d, [{ on: on("Friday"), text: "x", was: new Date(2020, 0, 2, 15, 40).getTime() }]),
    /Comment 1, sent before \(.*2020\) and edited since: on the paragraph/,
  );
});

test("a long part is quoted by its start, and nothing kept leaves nothing behind", () => {
  const d = doc("word ".repeat(400));
  const { text } = anchorOf(d, 0);
  assert.ok(text.length < 410 && text.endsWith("…"));
  assert.equal(placeOf(d, anchorOf(d, 0)).changed, false, "and it's still found by all of it");
  host.reset({});
  keepComments(d, { list: [{ id: "a" }] });
  keepComments(d, { list: [] });
  assert.deepEqual(host.state.shared["tc.docs.comments"], {});
});

test("one of several that say the same is never taken for another, however alike what's around them is", () => {
  const rules = "## Login\n\nDone.\n\n---\n\n## Search\n\nDone.\n\n---\n\n## End",
    status = "## Login\n\n### Status\n\nDone.\n\n## Search\n\n### Status\n\nDone.",
    list = "## Asks\n\n- Yes.\n- Yes.\n- Yes.",
    days = "## Day\n\nDone.\n\n## Day\n\nDone.\n\n## Day\n\nDone.";
  for (const [was, index, from, to, at] of [
    [rules, 1, "Done.", "Works on desktop.", 1],
    [rules, 1, "Done.\n\n", "", 0],
    [status, 2, "Done.", "Not yet.", 2],
    [status, 1, "### Status", "### State", 1],
    [list, 1, "- Yes.", "- No.", 1],
    [days, 1, "Done.", "Not yet.", 1],
  ]) {
    const on = anchorOf(doc(was), index),
      now = placeOf(doc(was.replace(from, to)), on);
    assert.equal(now.changed, true, `${was} without ${from}`);
    assert.ok(Math.abs(now.index - at) <= 1, `${now.index} for ${at}`);
  }
  // The others changing, coming or going leaves it where it is.
  for (const [was, index, now, at] of [
    [rules, 4, rules.replace("Done.", "Works on desktop."), 4],
    [list, 1, "## Asks\n\n- Yes.\n- Yes.", 1],
    [status, 5, status.replace("## Login", "Intro.\n\n## Login"), 6],
    [rules, 1, rules.replace("## End", "## End\n\nDone."), 1],
    [rules, 4, rules.replace("## Search", "## Find"), 4],
  ])
    assert.deepEqual(placeOf(doc(now), anchorOf(doc(was), index)), { index: at, changed: false }, now);
});

test("a comment doesn't pass to another section on a divider they share", () => {
  const page = (one, two, more = "") => `## Login\n\n${one}\n\n---\n\n## Search\n\n${two}\n\n---${more}`,
    was = doc(page("Done.", "Waiting.")),
    on = anchorOf(was, at(was, "Done"));
  for (const now of [page("Waiting.", "Done."), page("Now this.\n\nAnd this.", "Done.")]) {
    const next = doc(now),
      { index, changed } = placeOf(next, on);
    assert.deepEqual([index, changed], [1, true], now);
    assert.match(commentsText(next, [{ id: "c", on, text: "Why?" }]), /in "Login", which has changed/);
  }
  const nested = (one, two) => `## Login\n\n### Status\n\n${one}\n\n---\n\n## Search\n\n### Status\n\n${two}\n\n---`,
    deep = doc(nested("Done.", "Waiting."));
  assert.deepEqual(
    placeOf(doc(nested("Waiting.", "Done.")), anchorOf(deep, at(deep, "Done"))),
    { index: 2, changed: true },
    "nor under a heading they share",
  );
  // The nearest divider can be the other section's once parts above went.
  const far = `${"Para.\n\n".repeat(5)}`,
    was2 = doc(far + nested("Done.", "Waiting.")),
    on2 = anchorOf(was2, at(was2, "Done"));
  for (const now of [nested("Waiting.", "Done."), nested("New words.", "Waiting.")])
    assert.deepEqual(
      placeOf(doc(now), on2),
      { index: 2, changed: true },
      "the section it was in, however far it moved",
    );
  // A heading put right above it changes nothing it says.
  const plain = doc("## One\n\nIntro.\n\nShort para."),
    headed = doc("## One\n\nIntro.\n\n## Status\n\nShort para.");
  assert.deepEqual(placeOf(headed, anchorOf(plain, 2)), { index: 3, changed: false });
  // A section with a new name still has its own words, and one that moved whole keeps them.
  assert.deepEqual(placeOf(doc(page("Done.", "Waiting.").replace("Login", "Sign in")), on), {
    index: 1,
    changed: false,
  });
  assert.deepEqual(placeOf(doc("## Search\n\nWaiting.\n\n---\n\n## Login\n\nDone.\n\n---"), on), {
    index: 4,
    changed: false,
  });
});

test("a doc with nothing left but its verdict keeps a comment there", () => {
  const now = parseDoc("Plan.md", "# Plan\n\nVerdict: good, nothing for you.\n");
  assert.deepEqual(placeOf(now, anchorOf(doc("## One\n\nText."), 1)), { index: -1, changed: true });
});

test("words that pass from one part to another don't take the comment with them", () => {
  const steps = (...said) => `## Steps\n\n${said.map((one, i) => `### ${"ABC"[i]}\n\nStatus: ${one}.`).join("\n\n")}`,
    days = (...all) => all.map((day) => `### ${day}\n\nNo changes.`).join("\n\n");
  const [doing, next] = ["in progress", "not started"];
  for (const [was, index, now, at, changed] of [
    [steps(doing, doing, next), 4, steps("done", doing, doing), 4, false],
    [steps(doing, doing, next), 2, steps("done", doing, doing), 2, true],
    [steps(doing, next), 2, steps("done", doing), 2, true],
    [
      `## A\n\nStatus: ${doing}.\n\n## B\n\nStatus: ${next}.`,
      1,
      `## A\n\nStatus: done.\n\n## B\n\nStatus: ${doing}.`,
      1,
      true,
    ],
    [days("Dec 3", "Dec 2", "Dec 1"), 1, days("Dec 4", "Dec 3", "Dec 2"), 3, false],
    [days("A", "B", "C"), 5, days("C", "A", "B"), 1, false],
    ["## Asks\n\n- Yes.\n- Maybe.\n- No.", 1, "## Asks\n\n- No.\n- Maybe.\n- Yes.", 1, true],
  ])
    assert.deepEqual(placeOf(doc(now), anchorOf(doc(was), index)), { index: at, changed }, `${was}\n=>\n${now}`);
});
