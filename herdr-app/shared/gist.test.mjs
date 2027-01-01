// Tests for gist.js, which picks what an entry's card says out of its report. Run: node --test herdr-app/shared/gist.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { kids, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { under } from "../test/under.mjs";

const { gistOf, isStatus, shippedWords } = await loadMod("../shared/gist.js");
const of = (report, entry = {}) =>
  gistOf({ kind: "shipped", title: "Logged", more: "", report: "a.md", ...entry }, report);
const said = ({ title, says }) => [title, ...says];

test("a sentence ending in an explicit gap counts in Checks, not in ordinary prose", () => {
  for (const ending of ["remains unverified", "remain unproven", "is still untested", "are still unverified"]) {
    const subject = ending.startsWith("are") || ending.startsWith("remain ") ? "Both themes" : "Touch input";
    const sentence = `${subject} ${ending}.`;
    assert.equal(of(`It opens.\n\nChecks: Windows passed. ${sentence} Types passed.`).unproven, sentence);
    assert.equal(of(`It opens.\n\n${sentence}`).unproven, undefined);
  }
  assert.equal(of("It opens.\n\nChecks: The account is unverified until you sign in.").unproven, undefined);
  assert.equal(
    of("It opens.\n\nChecks: Windows passed. macOS remains unverified.").unproven,
    "macOS remains unverified.",
  );
  assert.equal(of("It opens.\n\nChecks: Nothing remains unverified.").unproven, undefined);
  assert.equal(of("It opens.\n\nChecks: Windows passed.\n\nThe account is unverified.").unproven, undefined);
});

test("a report's explicit gaps follow the summary, even when the commit supplies its title", () => {
  const words = `The list stays put. You can still scroll.

\`\`\`
Unproven: example
\`\`\`

**Still unproven:** The [Mac](https://example.org) and a real trackpad. Windows passed.

Checks: the tests pass.`;
  assert.equal(of(words).unproven, "The Mac and a real trackpad.");
  assert.deepEqual(of(words).says, ["You can still scroll"]);
  assert.equal(of(words, { last: "The list stays put" }).unproven, "The Mac and a real trackpad.");
  assert.equal(of("It opens.\n\n## Not checked\n\n- Touch input\n- Dark mode").unproven, "Touch input");
  assert.equal(of("It opens.\n\n## What nobody checked\n\n- A real mouse.").unproven, "A real mouse.");
  assert.equal(
    of("It opens.\n\n**Unproven or left alone**\n- **Touch:** still pending.").unproven,
    "Touch: still pending.",
  );
  assert.equal(of("It opens.\n\nChecks: Unverified: macOS.").unproven, "macOS.");
  assert.equal(of("It opens.\n\nChecks: Windows passed. Unverified: macOS.").unproven, "macOS.");
  assert.equal(of("It opens.\n\nChecks: everything passed.").unproven, undefined);
  assert.equal(of("It opens.\n\nChecks: Windows passed.\n\n## Still unproven\n\n- Mac input").unproven, "Mac input");
  assert.deepEqual(
    of(words, { last: "The list stays put", more: "Details.\nAlso: Keep the menu open; Fix the hover." }).says,
    ["Details", "Also: Keep the menu open; Fix the hover"],
  );
});

test("a long first sentence is a short headline and what it means, and neither says the other's words", () => {
  assert.deepEqual(
    said(
      of(
        "Every card on the page is now the same height, and every picture on them is one size, so the empty corners are gone. It's five commits on me/cards, not pushed.",
      ),
    ),
    [
      "Every card on the page is now the same height",
      "Every picture on them is one size, so the empty corners are gone",
    ],
  );
  assert.deepEqual(said(of("The menu is live.")), ["The menu is live"]);
});

test("how it got there isn't news: the headline is the part that says what happened, without commits, paths or CI", () => {
  assert.deepEqual(
    said(
      of("CI passed on macOS and Windows for c0df6fff, so the speed work is finished: all twelve commits are on main."),
    ),
    ["The speed work is finished"],
  );
  assert.deepEqual(
    said(
      of(
        "The new list is live on this PC and on main at 2f26c0ac.\n\nI pushed it as three commits. The list keeps its place now. The picture is C:/Users/me/docs/list/after.png.",
      ),
    ),
    ["The new list is live", "The list keeps its place now"],
  );
  assert.equal(of("The review is written: C:\\Users\\me\\docs\\review\\plan.md").title, "The review is written");
});

test("the list of what changed is up to three points, or four where that's all of them, each a name and one whole thought about it", () => {
  const { points, more, says } = of(`The arrows turn with what they open.

**Why nobody caught it:** nobody filmed it.

What moves now
- **Section arrows** turn from right to down in the same time as their rows, and turn back cleanly if you press again halfway. This covers menus.
- **Folders:** they tip open as their files slide in.
- **The count opens the pile.** It used to do nothing.
- **Fourth** is one too many.
- **Fifth** is another.

Checks: ran the tests.
- **Not this** since it's under the checks.`);
  assert.deepEqual(points, [
    {
      lead: "Section arrows",
      words: "turn from right to down in the same time as their rows, and turn back cleanly if you press again halfway",
    },
    { lead: "Folders:", words: "they tip open as their files slide in" },
    { lead: "The count opens the pile", words: "" },
  ]);
  assert.deepEqual([more, says], [2, []]);
  const four = of(
    "What moves now\n- **One** is first.\n- **Two** is next.\n- **Three** is after.\n- **Four** fits too.",
  );
  assert.deepEqual([four.points.length, four.more], [4, 0], "and 1 more would take the room the one does");
});

test("what went wrong is each change that did, once, and whether it still is", () => {
  const wrong = (more, rest) =>
    gistOf({ id: "failed-a", kind: "wrong", title: "CI failed on 2 pushes to main in app", more, ...rest });
  const { points, state, says } = wrong(
    "fix(docs): clear the search for real, and spl…\nfix(docs): clear the search for real, and split long ones\nfeat: open on the list\nPassed again at 8:03pm.",
    { fixed: 1 },
  );
  assert.deepEqual(
    points.map(({ lead }) => lead),
    ["Clear the search for real, and split long ones", "Open on the list"],
  );
  assert.deepEqual([state, says], [{ words: "Passed again at 8:03pm", good: true }, ["What was pushed:"]]);
  const one = wrong("fix(tabs): closing waits\nIt hasn't passed since.");
  assert.deepEqual(
    [one.points, one.says, one.state],
    [[], ["What was pushed: Closing waits"], { words: "It hasn't passed since", good: false }],
    "one alone needs no list",
  );
  assert.deepEqual([wrong("").state, wrong("").says], [null, []], "with nothing said there's no mark with no words");
  const own = gistOf({
    id: "a1",
    kind: "wrong",
    title: "The deploy failed",
    more: "The disk was full.\nIt's up again.",
  });
  assert.deepEqual(
    [own.says, own.state],
    [["The disk was full.", "It's up again."], null],
    "one written down by hand isn't a push",
  );
  assert.equal(wrong("one\ntwo\nthree\nfour\nfive\nIt hasn't passed since.").more, 2);
});

test("a point says something by itself or isn't there, and what a review or a test found is no news", () => {
  const points = (...items) =>
    gistOf(
      { kind: "shipped", title: "A new line costs less", report: "r.md" },
      `A new line in the log costs less.\n\n${items.map((item) => `- ${item}`).join("\n")}\n`,
    ).points;
  const two = ["**The list opens at once.** Always.", "**Folders** close with their files."],
    kept = [
      { lead: "The list opens at once", words: "" },
      { lead: "Folders", words: "close with their files" },
    ];
  assert.deepEqual(
    points(
      "**It says the same as before.** A new test makes random changes to made-up logs.",
      "**The review caught a real bug.** One line without a title would have stopped the whole log.",
      "The tests pass on Windows.",
      ...two,
    ),
    kept,
  );
  assert.deepEqual(points("**It stays where you left it.** The page keeps its place for a day.", two[1]), [
    { lead: "It stays where you left it.", words: "The page keeps its place for a day" },
    kept[1],
  ]);
  assert.equal(points("**Reviews** open in Changes.", two[1])[0].lead, "Reviews", "the thing with that name is news");
  assert.deepEqual(
    points(
      "**The final review** caught a bad link.",
      "**The tests** passed.",
      "**The layout** now stays still when you open a folder,\n  even when the last filename takes two lines and the list scrolls. Another sentence.",
      "**Tabs** keep your place.",
    ),
    [
      {
        lead: "The layout",
        words:
          "now stays still when you open a folder, even when the last filename takes two lines and the list scrolls",
      },
      { lead: "Tabs", words: "keep your place" },
    ],
  );
});

test("Activity limits each point to three lines, including plain points and long bold names", async () => {
  const { gistLines } = await loadMod("../shared/gist-view.js"),
    { wordLines } = await loadMod("../shared/lines.js"),
    words = "stay open after you return to the same page, but only if you left them open on this computer",
    points = [
      { lead: "Folders", words },
      { lead: "", words: `Folders ${words}` },
      { lead: `Folders ${words}`, words: "today" },
    ],
    [list] = gistLines(theme(), "open", { ...of("The list remembers."), points }, { room: 175, size: 14 });
  assert.equal(kids(list).length, points.length);
  for (const [i, row] of kids(list).entries()) {
    const expected = wordLines(`Folders ${words}`, 14, 175 - 12 - (i === 1 ? 0 : 10), 3).join(" ");
    assert.equal(text(row).replaceAll("**", ""), expected);
    assert.match(text(row), /…/);
  }
});

test("a point on a narrow card keeps the condition at the end, with the bullet in its own column", async () => {
  const { gistLines } = await loadMod("../shared/gist-view.js");
  const gist = of(`The list remembers what was open.

- **Folders** stay open after you return to the same page, but only if you left them open on this computer.
- **Tabs** keep their names.`);
  const [list] = gistLines(theme(), "open", gist, { room: 175, column: 22 });
  assert.equal(style(kids(list)[0], "ml"), -22);
  assert.equal(style(kids(kids(list)[0])[0], "w"), 22);
  assert.match(text(list), /only if you left them open on this computer/);
  assert.doesNotMatch(text(list), /…/);
});

test("shipped sentences skip housekeeping, unfinished quotes and missing endings", () => {
  assert.equal(
    shippedWords(`- **The review caught a real bug.** One line without a title would have stopped the whole log.
- **Checks passed.** Only Windows has run the suite.
- **Home** opens on the last list you used.`),
    "Home opens on the last list you used.",
  );
  for (const line of [
    "All 83 tests passed.",
    "The final review raised two concerns.",
    "The local checks all passed.",
    "Checks: all passed.",
    "When you reopen the folder,",
    "The list stays open…",
    "The list stays open if",
    "style(nav): fix the menu",
    'The first tab says "New.',
  ])
    assert.equal(shippedWords(line), "", line);
  assert.equal(shippedWords("Reviews open in Changes."), "Reviews open in Changes.");
  assert.equal(
    shippedWords("I want Home to remember my last tab. Checks passed.", { request: true }),
    "I want Home to remember my last tab.",
  );
  assert.equal(shippedWords("Restore tabs", { request: true }), "Restore tabs");
});

test("commits in a row, or a long run of anything, never hold it up", () => {
  const sha = "0123456789abcdef0123456789abcdef01234567",
    list = (n) => Array(n).fill(sha).join(", ");
  assert.equal(of(`The list keeps its place (${list(3)}).`).title, "The list keeps its place");
  assert.equal(
    of(`The list keeps its place (${sha.slice(0, 8)} and [the second](https://a.test/x), ${sha}).`).title,
    "The list keeps its place",
  );
  for (const words of [
    `(${list(20)} on it)`,
    `(${sha.repeat(20)} x)`,
    `(${Array(40).fill("[a](https://a.test/b)").join(", ")} x)`,
    " ".repeat(20_000),
    ".".repeat(4000) + "x",
    "([".repeat(5000),
    "/a b".repeat(5000),
    "!\[".repeat(5000),
  ])
    under(250, () => of(`The list keeps ${words} its place.`), words.slice(0, 40));
});

test("headlines are worked out a little at a time, and kept when the log is read again", async () => {
  const { atFirst, ready, titleOf } = await loadMod("../shared/gist.js"),
    made = () =>
      [...Array(400)].map((_, i) => ({
        id: `r${i}`,
        kind: "shipped",
        title: `CI passed for 1a2b3c4, so step ${i} is quick`,
        more: "It waits for the session.",
        report: "r.md",
      }));
  const slept = [],
    cx = {
      sleep: async (ms) => {
        slept.push(ms);
      },
    },
    clock = Date.now;
  let at = clock();
  const [one] = made();
  assert.equal(titleOf(one), one.title, "a row only looks");
  Date.now = () => (at += 1); // As if each took a while.
  try {
    assert.equal(await ready(made(), cx), true);
  } finally {
    Date.now = clock;
  }
  assert.ok(slept.length > 20, "it lets go of the thread on the way");
  assert.equal(titleOf(made()[7]), "Step 7 is quick");
  assert.equal(atFirst(made()[7]), atFirst(made()[7]));
  assert.equal(await ready(made(), cx), false);
});

test("a message that only says how work went gives way to the news before it, and one with something wrong or open in it never does", () => {
  for (const said of [
    [
      "CI passed for 1a2b3c4, so nothing is left to do",
      "The rest of my close stands. Still slow: the first open of a long doc.",
    ],
    ["The fix is live"],
    ["Pushed"],
    ["I'm reverting nothing. main is green again"],
    ["CI passed on macOS and Windows for c0df6fff, so the speed work is finished: all twelve commits are on main"],
  ])
    assert.equal(isStatus(...said), true, said[0]);
  for (const said of [
    ["CI passed, but the page is slow on phones"],
    ["CI passed", "The deploy never finished."],
    ["It's live, but sign-in doesn't work on Safari"],
    ["Pushed, and the rollback needs your yes"],
    ["It's live. Sign-in now takes one click"],
    ["The change is that sign-in now remembers you"],
    ["Main is green, but the deploy timed out"],
    ["The fix is reverted"],
    ["Both picks are waiting for you"],
    ["3 findings are still open"],
    ["The fix is live except on Windows"],
    ["Pushed, and it waits for your yes"],
    ["CI passed", "Two questions are open for you."],
    ["CI passed, and the page is blurry on phones"],
    ["Nothing is saved when you press Back"],
  ])
    assert.equal(isStatus(...said), false, said[0]);
});

test("a closed Activity page keeps short keys and only measures the titles its rows need", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_LOG_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "compact" });
  const { useWidths } = await import("./lines.js"),
    widths = new Map();
  useWidths(widths);
  t.after(() => useWidths());
  const measured = t.mock.method(widths, "get"),
    { atFirst, keyOf, shortTitleOf } = await import("./gist.js?titles"),
    entry = { title: "A document listing now has a photo beside each entry", more: "A report. ".repeat(500) },
    gist = atFirst(entry);
  assert.ok(keyOf(entry).length <= 64);
  assert.equal(keyOf({ ...entry }), keyOf(entry));
  assert.notEqual(keyOf({ ...entry, more: `${entry.more}New.` }), keyOf(entry));
  assert.equal(measured.mock.callCount(), 0);
  assert.equal(shortTitleOf(entry, 1000), gist.title);
  assert.ok(measured.mock.callCount() > 0);
  assert.notEqual(shortTitleOf(entry, 100), gist.title);
});

test("after an update the headlines are there before the log is read again", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_LOG_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "a" });
  const entry = {
      title: "The nav no longer flickers on sign-in, and it waits for the session before it draws any of its links",
      body: "",
    },
    was = await import("./gist.js?copy=1"),
    its = was.atFirst(entry);
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc");
  for (let i = 0; i < 5; i++) {
    await new Promise((done) => setImmediate(done));
    gc();
  }
  assert.equal((await import("./gist.js?copy=2")).glance(entry), its);
});

test("the sidebar and Activity share a headline but keep the days only one of them shows", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_LOG_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "same" });
  const { together } = await import("./carry-on.js"),
    previous = ["tc-side", "tc-docs"].map((panel) =>
      together(`headlines of ${panel}`, "before sharing", () => ({ kept: new Map([["a", {}]]), replaced: false })),
    ),
    side = await import("./gist.js?mods/tc-side/one"),
    page = await import("./gist.js?mods/tc-docs/two"),
    all = Array.from({ length: 1000 }, (_, i) => ({ id: `${i}`, title: `Invoice ${i}`, body: "" })),
    today = [all[0]],
    first = side.atFirst(today[0]);
  assert.equal(await page.ready(today, {}), false, "the page already has the sidebar's headline");
  for (const old of previous) assert.ok(old.replaced && !old.kept.size, "the old panel released its own headlines");
  assert.equal(page.glance({ ...today[0] }), first);
  const last = all.map(page.atFirst).at(-1);
  page.forget(all);
  side.forget(today);
  assert.equal(page.glance(all.at(-1)), last);
  page.forget(today);
  assert.notEqual(page.glance(all.at(-1)), last, "neither list still shows that day");
  assert.equal(side.glance(today[0]), first);
});

test("replacing the log reader releases its old headlines even while Herdr keeps its module", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_LOG_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  const entry = { title: "An invoice has its date", body: "" };
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "before" });
  const old = await import("./gist.js?before"),
    first = new WeakRef(old.atFirst(entry));
  globalThis.TC_LOG_CODE = "after";
  const next = await import("./gist.js?after"),
    second = next.atFirst(entry);
  assert.notEqual(first.deref(), second);
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc");
  for (let i = 0; i < 5; i++) {
    await new Promise((done) => setImmediate(done));
    gc();
  }
  assert.equal(first.deref(), undefined);
  assert.equal(next.glance(entry), second);
  assert.equal(await old.ready([entry], {}), false, "a late read cannot fill the old cache again");
});
