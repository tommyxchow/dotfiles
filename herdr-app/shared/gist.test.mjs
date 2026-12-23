// Tests for gist.js, which picks what an entry's card says out of its report. Run: node --test herdr-app/shared/gist.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { gistOf, isStatus, newsIn } = await loadMod("../shared/gist.js");
const of = (report, entry = {}) => gistOf({ kind: "shipped", title: "Logged", more: "", report: "a.md", ...entry }, report);
const said = ({ title, says }) => [title, ...says];

test("a long first sentence is a short headline and what it means, and neither says the other's words", () => {
  assert.deepEqual(said(of("Every card on the page is now the same height, and every picture on them is one size, so the empty corners are gone. It's five commits on me/cards, not pushed.")),
    ["Every card on the page is now the same height", "Every picture on them is one size, so the empty corners are gone"]);
  assert.deepEqual(said(of("The menu is live.")), ["The menu is live"]);
});

test("how it got there isn't news: the headline is the part that says what happened, without commits, paths or CI", () => {
  assert.deepEqual(said(of("CI passed on macOS and Windows for c0df6fff, so the speed work is finished: all twelve commits are on main.")), ["The speed work is finished"]);
  assert.deepEqual(said(of("The new list is live on this PC and on main at 2f26c0ac.\n\nI pushed it as three commits. The list keeps its place now. The picture is C:/Users/me/docs/list/after.png.")), ["The new list is live", "The list keeps its place now"]);
  assert.equal(of("The review is written: C:\\Users\\me\\docs\\review\\plan.md").title, "The review is written");
});

test("when nothing in the sentence says what happened, the commit it ended on does", () => {
  const report = "CI is green on both macOS and Windows for 6758bfb3, so nothing in this push is left to fix.";
  assert.equal(of(report, { change: "perf(install): compare a mod's files with one program" }).title, "Compare a mod's files with one program");
  assert.ok(of(report).title, "and with no commit known it still has a title");
});

test("the list of what changed is up to three points, each a name and one whole thought about it", () => {
  const { points, more, says } = of(`The arrows turn with what they open.

**Why nobody caught it:** nobody filmed it.

What moves now
- **Section arrows** turn from right to down in the same time as their rows, and turn back cleanly if you press again halfway. This covers menus.
- **Folders:** they tip open as their files slide in.
- **The count opens the pile.** It used to do nothing.
- **Fourth** is one too many.

Checks: ran the tests.
- **Not this** since it's under the checks.`);
  assert.deepEqual(points, [
    { lead: "Section arrows", words: "turn from right to down in the same time as their rows" },
    { lead: "Folders:", words: "they tip open as their files slide in" },
    { lead: "The count opens the pile", words: "" },
  ]);
  assert.deepEqual([more, says], [1, []]);
});

test("a list for whoever builds next isn't what changed, whichever way its heading is written", () => {
  for (const heading of ["## Built this way, say if not", "**Turned down**", "The options:"]) {
    const { points } = of(`The menu is live.\n\n${heading}\n- **a. Blue** as it was.\n- **b. Red** is louder.\n\n## What works now\n\n- **Menus** open at once.\n- **Rows** keep their place.`);
    assert.deepEqual(points.map(({ lead }) => lead), ["Menus", "Rows"], heading);
  }
});

test("words that run past a card end at a whole thought, and one with nowhere to end stays whole for the card to cut", () => {
  const tail = "and it goes on about the many other places this has an effect on for a good while longer than fits";
  assert.equal(of(`It's done now.\n\n- **Rows** keep their place under the pointer, ${tail}.\n- **B** is short.`).points[0].words, "keep their place under the pointer");
  assert.ok(of(`It's done now.\n\n- **Rows** when something is under the pointer, ${tail}.\n- **B** is short.`).points[0].words.endsWith("fits"), "\"when it's so\" alone says nothing");
});

test("a message has more news when it says what changed than when it says only that it's done, or how CI went", () => {
  const rated = (...titles) => titles.map((title) => newsIn(title));
  assert.deepEqual(rated("The nav holds still while you scroll", "The menu opens at once, and it's live"), [2, 2]);
  assert.deepEqual(rated("The report-copy change is done and committed as 3f7a06df, rebased on main", "All three fixes are live", "Pushed and installed"), [1, 1, 1]);
  assert.deepEqual(rated("CI passed for 1a2b3c4, so nothing is left to do", "main is green again", "Nothing is left to do"), [0, 0, 0]);
});

test("an opening that only says what wasn't done gives its place to the next sentence that says something", () => {
  assert.equal(of("I haven't pushed. CI is still running. The menu opens at once now.").title, "The menu opens at once now");
  assert.equal(of("I haven't pushed. CI is still running.").title, "I haven't pushed", "with nothing better it stands");
});

test("what went wrong is each change that did, once, and whether it still is", () => {
  const wrong = (more, rest) => gistOf({ id: "failed-a", kind: "wrong", title: "CI failed on 2 pushes to main in app", more, ...rest });
  const { points, state, says } = wrong("fix(docs): clear the search for real, and spl…\nfix(docs): clear the search for real, and split long ones\nfeat: open on the list\nPassed again at 8:03pm.", { fixed: 1 });
  assert.deepEqual(points.map(({ lead }) => lead), ["Clear the search for real, and split long ones", "Open on the list"]);
  assert.deepEqual([state, says], [{ words: "Passed again at 8:03pm", good: true }, ["What was pushed:"]]);
  const one = wrong("fix(tabs): closing waits\nIt hasn't passed since.");
  assert.deepEqual([one.points, one.says, one.state], [[], ["What was pushed: Closing waits"], { words: "It hasn't passed since", good: false }], "one alone needs no list");
  assert.deepEqual([wrong("").state, wrong("").says], [null, []], "with nothing said there's no mark with no words");
  const own = gistOf({ id: "a1", kind: "wrong", title: "The deploy failed", more: "The disk was full.\nIt's up again." });
  assert.deepEqual([own.says, own.state], [["The disk was full.", "It's up again."], null], "one written down by hand isn't a push");
  assert.equal(wrong("one\ntwo\nthree\nfour\nfive\nIt hasn't passed since.").more, 2);
});

test("one whose report isn't read yet says the log's few words the same way, and one with none says all of its own", () => {
  assert.deepEqual(said(of(null, { title: "The menu is live", more: "It opens at once now.\nCI is still running." })), ["The menu is live", "It opens at once now"]);
  assert.deepEqual(of("", { title: "Read me" }), { title: "Read me", points: [], more: 0, says: [], state: null });
  assert.equal(gistOf({ kind: "decided", title: "95b: Yes, and it's live: keep the list where it is, so nothing moves", more: "", report: "a.md" }).title, "95B: Yes, and it's live: keep the list where it is, so nothing moves");
  for (const kind of ["shipped", "read", "wrong"]) assert.deepEqual(said(gistOf({ id: "a1", kind, title: "The printer works again", more: "I turned off the old driver.\nNobody has tried it on a Mac." })), ["The printer works again", "I turned off the old driver.", "Nobody has tried it on a Mac."], kind);
});

test("a headline the log cut short says so, and one that ends at a whole thought before the cut doesn't", () => {
  const title = (words) => gistOf({ kind: "shipped", title: words, more: "", report: "a.md" }).title;
  assert.equal(title("Every row of the list that opens on the side keeps the place it had before the wind…"), "Every row of the list that opens on the side keeps the place it had before the wind…");
  assert.equal(title("The arrows turn with whatever they open on every page, and all of them are now on ma…"), "The arrows turn with whatever they open on every page");
  assert.equal(title('The rows under "No agent on it" now say what they are, and a press on one always tells you what happened'), 'The rows under "No agent on it" now say what they are');
});

test("commits in a row, or a long run of anything, never hold it up", () => {
  const sha = "0123456789abcdef0123456789abcdef01234567", list = (n) => Array(n).fill(sha).join(", ");
  assert.equal(of(`The list keeps its place (${list(3)}).`).title, "The list keeps its place");
  assert.equal(of(`The list keeps its place (${sha.slice(0, 8)} and [the second](https://a.test/x), ${sha}).`).title, "The list keeps its place");
  for (const words of [`(${list(20)} on it)`, `(${sha.repeat(20)} x)`, `(${Array(40).fill("[a](https://a.test/b)").join(", ")} x)`, " ".repeat(20_000), ".".repeat(4000) + "x", "([".repeat(5000), "/a b".repeat(5000), "!\[".repeat(5000)]) {
    const from = performance.now(); of(`The list keeps ${words} its place.`);
    assert.ok(performance.now() - from < 250, `${words.slice(0, 40)} took ${Math.round(performance.now() - from)} ms`);
  }
});

test("a headline has no path in it, and a commit's name that was cut short ends at a whole thought", () => {
  assert.equal(of("The doc is at C:/Users/me/docs/parts/plan.md. It lists every part once.").title, "It lists every part once");
  assert.equal(of("The doc is at C:/Users/me/docs/parts/plan.md.").title, "The doc is at parts/plan.md");
  for (const words of ["The bug was in herdr-app/mods/tc-docs/main.js", "It shows on Mon/Tue/Wed/Thu", "The page is up at https://github.com/me/app/pull/12"]) assert.equal(of(`${words}.`).title, words);
  assert.equal(of("CI is green for 6758bfb3.", { change: "fix(ci): wait for every check on the commit, like a Cloudfla…" }).title, "Wait for every check on the commit");
});

test("a point keeps a word that's bold in part whole, and never ends inside a quote", () => {
  const { points } = of(`It's done.\n\n- **Home**'s cards are one height.\n- **Row**s keep their place, "as they were, for a good while longer than anybody would ever want to read here", and that's all.`);
  assert.deepEqual(points[0], { lead: "Home's", words: "cards are one height" });
  assert.equal(points[1].lead, "Rows");
  assert.equal(points[1].words.split('"').length % 2, 1, points[1].words);
});

test("a heading right under a line ends it, and code is never said, closed or not", () => {
  assert.equal(of("The menu is live.\n## What works\nIt opens.").title, "The menu is live");
  assert.deepEqual(said(of("The menu is live.\n  ```js\n  const x = 1;\n  ```\nIt opens at once.")), ["The menu is live", "It opens at once"]);
  assert.equal(of("```js\ncode and more code here").title, "Logged");
  assert.deepEqual(said(of("The menu is live.\n\n````md\n```\nstill code here\n```\n````\n\nIt opens at once.")), ["The menu is live", "It opens at once"]);
});

test("work told by its commits keeps their title and first words, with the report's list of what changed", () => {
  const entry = { title: "Wait for the session, and 2 more changes", more: "The nav no longer flickers on sign-in.\nAlso: A test.", last: "Pushed and live" };
  const { title, says, points } = of("Pushed and live.\n\nWhat changed:\n- **The nav** waits for the session.\n- **The menu** keeps its place.", entry);
  assert.deepEqual([title, says, points.length], [entry.title, ["The nav no longer flickers on sign-in"], 2]);
  assert.deepEqual(said(of("Pushed and live.", { ...entry, more: "Also: A test." })), [entry.title, "Pushed and live"], "with nothing else said, the last step is");
  assert.equal(of(null, entry).title, entry.title, "and before its report is read");
});

test("headlines are worked out a little at a time, and kept when the log is read again", async () => {
  const { atFirst, ready, titleOf } = await loadMod("../shared/gist.js"), made = () => [...Array(400)].map((_, i) => ({ id: `r${i}`, kind: "shipped", title: `CI passed for 1a2b3c4, so step ${i} is quick`, more: "It waits for the session.", report: "r.md" }));
  const slept = [], cx = { sleep: async (ms) => { slept.push(ms); } }, clock = Date.now; let at = clock();
  const [one] = made();
  assert.equal(titleOf(one), one.title, "a row only looks");
  Date.now = () => (at += 1); // As if each took a while.
  try { assert.equal(await ready(made(), cx), true); } finally { Date.now = clock; }
  assert.ok(slept.length > 20, "it lets go of the thread on the way");
  assert.equal(titleOf(made()[7]), "Step 7 is quick");
  assert.equal(atFirst(made()[7]), atFirst(made()[7]));
  assert.equal(await ready(made(), cx), false);
});

test("a log of any length keeps the headlines of all it has, and lets go of the ones it had", async () => {
  const { forget, ready, titleOf } = await loadMod("../shared/gist.js"), made = (from, many) => [...Array(many)].map((_, i) => ({ id: `r${from + i}`, kind: "shipped", title: `CI passed for 1a2b3c4, so step ${from + i} is quick`, more: "", report: "r.md" }));
  const cx = { sleep: async () => {} }, long = made(0, 7000), isReady = (entry) => titleOf(entry) !== entry.title;
  await ready(long, cx); forget(long);
  assert.equal(long.filter(isReady).length, 7000);
  const week = made(6900, 300);
  await ready(week, cx); forget(week);
  assert.deepEqual([week.every(isReady), isReady(long[0])], [true, false]);
});

test("a message that only says how work went gives way to the news before it, and one with something wrong or open in it never does", () => {
  for (const said of [["CI passed for 1a2b3c4, so nothing is left to do", "The rest of my close stands. Still slow: the first open of a long doc."], ["The fix is live"], ["Pushed"], ["I'm reverting nothing. main is green again"], ["CI passed on macOS and Windows for c0df6fff, so the speed work is finished: all twelve commits are on main"]]) assert.equal(isStatus(...said), true, said[0]);
  for (const said of [["CI passed, but the page is slow on phones"], ["CI passed", "The deploy never finished."], ["It's live, but sign-in doesn't work on Safari"], ["Pushed, and the rollback needs your yes"], ["It's live. Sign-in now takes one click"], ["The change is that sign-in now remembers you"], ["Main is green, but the deploy timed out"], ["The fix is reverted"], ["Both picks are waiting for you"], ["3 findings are still open"],
    ["The fix is live except on Windows"], ["Pushed, and it waits for your yes"], ["CI passed", "Two questions are open for you."], ["CI passed, and the page is blurry on phones"], ["Nothing is saved when you press Back"]]) assert.equal(isStatus(...said), false, said[0]);
});
