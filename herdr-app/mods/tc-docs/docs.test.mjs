import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";
import { splitBlocks, columnsOf, plain, imageSize, literal } from "../../shared/markdown.js";

const {
  parseDoc,
  when,
  byDay,
  lineKeys,
  changedLines,
  groupDocs,
  tally,
  statusOf,
  findRepeats,
  isFinished,
  looksOf,
  needsYou,
  fileNamed,
  parseListing,
  docLink,
  findIn,
  readyToFind,
  readMore,
  beside,
  handsTo,
  verdictIn,
} = await loadMod("tc-docs/docs.js");
const { searchDocs, wordsIn } = await loadMod("tc-docs/search-docs.js");
const { Words } = await import("../../shared/words.js");

const doc = (text, file = "x.md") => parseDoc(file, text, 2026);

test("a doc's title and verdict come from its first lines", () => {
  const d = doc(
    "# Cuts-only audit, 2026-12-17\n\nVerdict: needs you: pick which of the 14 cuts below to build. Nothing was edited.\n\n## TL;DR\n\nHi\n",
  );
  assert.equal(d.title, "Cuts-only audit, December 17");
  assert.deepEqual(d.verdict, {
    kind: "needs",
    label: "Needs you",
    text: "Pick which of the 14 cuts below to build. Nothing was edited.",
  });
});

test("a verdict keeps its own words when they carry more than the label", () => {
  assert.deepEqual(doc("# T\n\nVerdict: good to hand to the artist.\n").verdict, {
    kind: "good",
    label: "Good",
    text: "Good to hand to the artist.",
  });
  assert.deepEqual(doc("# T\n\nVerdict: done; the tab test is left for later.\n").verdict, {
    kind: "good",
    label: "Done",
    text: "The tab test is left for later.",
  });
  assert.equal(doc("# T\n\nVerdict: paused for the night.\n").verdict.kind, "paused");
  assert.deepEqual(doc("# T\n\nVerdict: nothing for you; this records why.\n").verdict, {
    kind: "other",
    label: "Verdict",
    text: "Nothing for you; this records why.",
  });
  assert.deepEqual(doc("# T\n\nVerdict: good\n").verdict, { kind: "good", label: "Good", text: "" });
});

test("a page says a good verdict as what it means for you, and a bare number as a question", () => {
  const page = (verdict) => Object.values(verdictIn(doc(`# T\n\nVerdict: ${verdict}\n`).verdict));
  assert.deepEqual(page("good"), ["Nothing needs you", ""]);
  assert.deepEqual(page("good, nothing for you: live on **this PC**."), ["Nothing needs you", "Live on **this PC**."]);
  assert.deepEqual(page("good, one look open to a veto"), ["Nothing needs you", "One look open to a veto"]);
  assert.deepEqual(
    page("good, nothing for you until CI passes"),
    ["Nothing needs you", "Nothing for you until CI passes"],
    "a condition stays",
  );
  assert.deepEqual(page("nothing for you; this records why."), ["Nothing needs you", "This records why."]);
  assert.deepEqual(
    page("good, nothing needs you. It's live."),
    ["Nothing needs you", "It's live."],
    "never the same words twice",
  );
  assert.deepEqual(
    page("good. **Nothing for you.** It's live."),
    ["Nothing needs you", "It's live."],
    "its bold goes with it",
  );
  assert.deepEqual(
    page("good, **live now. Nothing for you.**"),
    ["Nothing needs you", "**live now.**"],
    "and bold around more still closes",
  );
  for (const kept of [
    "Live on this PC, and nothing needs you.",
    'It says "nothing needs you." on Home',
    "Nothing needs you: but CI is red",
    "`2 ** 3` and `4 ** 5` both work",
    "**Nothing for you** until CI passes",
  ])
    assert.equal(page(`good, ${kept}`)[1], kept, "left as written");
  assert.deepEqual(
    page("shipped: live on this PC"),
    ["Shipped", "Live on this PC"],
    "a word that says what happened stays",
  );
  assert.deepEqual(page("it depends on the font."), ["Verdict", "It depends on the font."]);
  assert.deepEqual(
    [page("needs you: 21"), page("needs you: questions 41 and 42."), page("needs you: pick 21")],
    [
      ["Needs you", "Question 21"],
      ["Needs you", "Questions 41 and 42"],
      ["Needs you", "Pick 21"],
    ],
  );
});

test("a bold verdict, one that wraps, and one that says needs you without a colon all read", () => {
  assert.equal(doc("# T\n\n**Verdict:** needs you: approve\nthe plan.\n\nBody").verdict.text, "Approve the plan.");
  assert.equal(doc("# T\n\nVerdict: needs you to approve the plan.\n").verdict.kind, "needs");
  assert.equal(doc("# T\n\nVerdict: needs you: \n").verdict.text, "");
});

test("a verdict that asks after saying what's finished still needs you, and one that only talks of what needs you doesn't", () => {
  const read = (verdict) => {
    const { kind, text } = doc(`# T\n\nVerdict: ${verdict}\n`).verdict;
    return [kind, text];
  };
  assert.deepEqual(read("shipped, and needs you for two picks"), ["needs", "For two picks"]);
  assert.deepEqual(read("live and needs you for one test"), ["needs", "For one test"]);
  assert.deepEqual(
    read("good, but two picks need you before Friday"),
    ["needs", "Two picks before Friday"],
    "what needs you is kept",
  );
  assert.deepEqual(read("applied; needs your yes on one line"), ["needs", "Your yes on one line"]);
  assert.deepEqual(
    read("good. Nothing is broken, but it needs you for a look"),
    ["needs", "For a look"],
    "a no in another part doesn't answer for this one",
  );
  assert.deepEqual(read("good, with two picks that need you"), ["needs", "With two picks"]);
  assert.deepEqual(read("done; what needs you: pick a or b"), ["needs", "Pick a or b"]);
  assert.deepEqual(read("needs you: open it again, when it suits you: with HQ"), [
    "needs",
    "Open it again, when it suits you",
  ]);
  assert.deepEqual(read("good, nothing broke—needs you for a test"), ["needs", "For a test"]);
  for (const whole of [
    "Done, all but the merge, which needs you",
    "Good. The one thing that needs you: approve the plan",
    "Live; what's left needs you: two picks",
    "Done. When you're back it needs you for one test",
    "The merge needs your yes",
  ])
    assert.deepEqual(
      read(whole),
      ["needs", whole],
      "as written, since it breaks without those words, and marking it done must not cover the next one",
    );
  for (const calm of [
    "good, nothing needs you. It's live.",
    "good, no picks that need you",
    "good: Home shows what needs you",
    "done, it no longer needs you",
    "good, this doesn't need you",
    "good: Home shows who needs you, live now",
    "shipped, and nothing here still needs you",
  ])
    assert.equal(read(calm)[0], "good", calm);
});

test("a doc with no verdict has none, and the word further down isn't one", () => {
  assert.equal(doc("# T\n\nText\n").verdict, null);
  assert.equal(doc(`# T\n\n${"para\n\n".repeat(20)}Verdict: good\n`).verdict, null);
});

test("only real dates in file names and headings become calendar dates", () => {
  assert.equal(doc("", "draft-2027-01-00.md").title, "Draft 2027-01-00");
  assert.equal(doc("", "retro-2027-02-29.md").title, "Retro 2027-02-29");
  assert.equal(doc("# Notes (2026-04-31)").title, "Notes (2026-04-31)");
  assert.equal(doc("# Notes (2028-02-29)").title, "Notes, February 29, 2028");
});

test("a hash line inside code is never the title", () => {
  const d = doc("Some intro.\n\n```sh\n# Run from a shell\nls\n```\n", "herdr-issue-silent-wait-2026-12-06.md");
  assert.equal(d.title, "Herdr issue silent wait, December 6");
  assert.equal(d.blocks.length, 2);
});

test("front matter opens the page as names and values, without the page's own settings or Windows line endings", () => {
  const d = doc("---\nname: x\nwide: true\n---\r\n# T\r\n\r\nVerdict: good\r\n\r\nBody\r\n");
  assert.equal(d.title, "T");
  assert.deepEqual(
    d.blocks.map((b) => b.rows ?? b.text),
    [[["name", "x"]], "Body"],
  );
  assert.deepEqual(
    doc("---\nwide: true\n---\n# T\n\nBody\n").blocks.map((b) => b.text),
    ["Body"],
  );
  assert.deepEqual(
    findIn(d, "body").map((h) => h.piece),
    [2],
    "find counts the header block as a piece it can't mark",
  );
});

test("blocks split at headings, tables, code and images, and headings lose their markup", () => {
  const b = splitBlocks(
    "Intro\n\n## The `plan` **now**\n\n| a | b |\n|---|---|\n| 1 | 2 |\nafter\n\n```js\n## not a heading\n| not | a table |\n```\n\n![A shot](shots/a b.png)\n\n### Sub\n- x\n  - y",
  );
  assert.deepEqual(
    b.map((x) => x.kind),
    ["text", "h2", "table", "text", "code", "image", "h3", "text"],
  );
  assert.equal(b[1].text, "The plan now");
  assert.deepEqual([b[5].alt, b[5].src], ["A shot", "shots/a b.png"]);
  assert.equal(b[7].text, "- x\n  - y");
});

test("an image inside a sentence still draws, with the words around it kept", () => {
  const b = splitBlocks("Before ![x](a.png) after");
  assert.deepEqual(
    b.map((x) => [x.kind, x.kind === "image" ? x.src : x.text]),
    [
      ["text", "Before"],
      ["image", "a.png"],
      ["text", "after"],
    ],
  );
  assert.equal(splitBlocks("See `![x](a.png)` there")[0].kind, "text", "a code span is left alone");
});

test("an unclosed code fence keeps the rest of the doc as code instead of losing it", () => {
  const b = splitBlocks("a\n\n```\nx\n## y");
  assert.deepEqual(
    b.map((x) => x.kind),
    ["text", "code"],
  );
  assert.ok(b[1].text.includes("## y"));
});

test("a fence closes only on one as long as it opened with", () => {
  const b = splitBlocks("````md\n```\ninner\n```\n## still code\n````\n\n## real");
  assert.deepEqual(
    b.map((x) => x.kind),
    ["code", "h2"],
  );
});

test("changed lines are the ones not there last time, and neighbours count as one part", () => {
  const before = lineKeys("one\n\ntwo\nthree\n\nfour");
  const d = changedLines("one\n\ntwo!\nnew\n\nfour\n\nfive", before);
  assert.deepEqual(d.lines, new Set(["two!", "new", "five"]));
  assert.equal(d.parts, 2);
  assert.equal(changedLines("one", null).parts, 0, "a first read marks nothing");
});

test("a doc counts as rewritten once more than two thirds of its text is new, however many lines that is", () => {
  const before = lineKeys("aaaa\nb\nc");
  assert.equal(changedLines(`aaaa\n${"x".repeat(8)}`, before).rewritten, false, "exactly two thirds");
  assert.equal(changedLines(`aaaa\n${"x".repeat(9)}`, before).rewritten, true, "one long line");
  assert.equal(changedLines("aaaa\nx\ny\nz", before).rewritten, false, "most of the lines, but short ones");
  assert.equal(changedLines("", before).rewritten, false, "emptied");
});

const D = (key, over = {}) => ({ key, hash: "h1", at: 100, verdict: null, title: key, ...over });

test("a doc is new, changed or read by what was last opened", () => {
  const state = { since: 50, seen: { a: "h1", b: "h0", d: "h0" }, opened: { a: true, b: true }, done: {} };
  assert.equal(statusOf(D("a"), state), "read");
  assert.equal(statusOf(D("b"), state), "changed");
  assert.equal(statusOf(D("c"), state), "new");
  assert.equal(statusOf(D("d"), state), "new", "marked read from the list, never opened");
  assert.equal(statusOf(D("c", { at: 40 }), state), "read", "older than the first run");
  assert.equal(statusOf(D("c", { at: 40 }), { ...state, seen: { c: null } }), "unread", "marked by hand");
  const good = (key) => D(key, { verdict: { kind: "good", label: "Good", text: "nothing for you" } }),
    sent = { ...state, sent: { a: true, b: true, c: true } };
  assert.equal(statusOf(good("c"), state), "read", "it says there's nothing in it for you");
  assert.deepEqual(
    ["a", "b", "c"].map((key) => statusOf(good(key), sent)),
    ["read", "changed", "new"],
    "sent as finished, it's news until this version is read",
  );
});

test("the full dots are the docs Unread counts, and one nobody opened that needs nothing has a mark of its own", () => {
  const state = { since: 50, seen: { b: "h0" }, opened: { b: true }, done: {} },
    good = (key) => D(key, { verdict: { kind: "good", label: "Good", text: "nothing for you" } }),
    docs = [D("a"), D("b"), good("c"), D("d", { at: 40 })],
    looks = docs.map((doc) => looksOf(doc, state));
  assert.deepEqual(looks, ["new", "changed", "unopened", "read"]);
  assert.equal(
    looks.filter((look) => look !== "read" && look !== "unopened").length,
    groupDocs(docs, state).updated.length,
  );
});

test("a worker's filed report is read until it's opened", () => {
  const key = "~/docs/nav-menu/report-nav-menu.md",
    state = { since: 50, seen: {}, opened: {}, done: {} };
  const report = D(key, { title: parseDoc("report-nav-menu.md", "# Report: nav-menu\n\nThe menu works.").title });
  assert.equal(statusOf(report, state), "read");
  assert.equal(statusOf(report, { ...state, seen: { [key]: "h0" } }), "read", "filed again, never opened");
  assert.equal(
    statusOf(report, { ...state, seen: { [key]: "h0" }, opened: { [key]: true } }),
    "changed",
    "filed again after it was read",
  );
  assert.equal(statusOf(report, { ...state, seen: { [key]: null } }), "unread", "marked by hand");
  assert.equal(
    statusOf(D(key, { title: "What the menu tests found" }), state),
    "new",
    "a doc that only shares the name",
  );
  const dated = "~/docs/retro/report-retro-2026-12-16.md";
  assert.equal(
    statusOf(
      D(dated, { title: parseDoc("report-retro-2026-12-16.md", "# Report: retro-2026-12-16\n\nDone.").title }),
      state,
    ),
    "read",
    "a name that ends in a date",
  );
});

test("marking done lasts until the verdict says something else", () => {
  const needs = D("a", { verdict: { kind: "needs", label: "Needs you", text: "Pick one." } });
  const done = { since: 0, seen: {}, done: { a: "Pick one." } };
  assert.equal(needsYou(needs, { since: 0, seen: {}, done: {} }), true);
  assert.equal(needsYou(needs, done), false);
  assert.equal(needsYou({ ...needs, hash: "h2" }, done), false, "an edit elsewhere in the doc doesn't bring it back");
  assert.equal(needsYou({ ...needs, verdict: { ...needs.verdict, text: "Pick two." } }, done), true);
});

test("a report that's only a line, or whose task has a doc, isn't news, and advice once applied isn't either", () => {
  const state = {
      since: 0,
      seen: {},
      opened: { "a/report-x.md": true, "b/report-y.md": true, "c/report-z.md": true },
      done: {},
    },
    long = "word ".repeat(150);
  const report = (key, body) => D(key, { title: "Report: x", task: key[0], body, words: body.split(" ").length });
  const docs = [
    D("a/plan.md", { task: "a", body: long }),
    report("a/report-x.md", long),
    report("b/report-y.md", "CI passed."),
    report("c/report-z.md", long),
  ];
  findRepeats(docs);
  assert.deepEqual(
    docs.map((d) => statusOf(d, state)),
    ["new", "read", "read", "new"],
  );
  assert.equal(
    statusOf(docs[1], { ...state, seen: { "a/report-x.md": null } }),
    "unread",
    "marked unread by hand it shows",
  );
  const { verdict } = doc("# A\n\nVerdict: applied: long sessions restart fresh now\n");
  assert.deepEqual(
    [verdict.label, verdict.text, isFinished({ key: "a", verdict })],
    ["Applied", "Long sessions restart fresh now", true],
  );
});

test("the page groups docs once each, newest first", () => {
  const v = { kind: "needs", label: "Needs you", text: "x" };
  const g = groupDocs(
    [D("old", { at: 1 }), D("n1", { verdict: v, at: 10 }), D("n2", { verdict: v, at: 20 }), D("new", { at: 60 })],
    { since: 50, seen: {}, done: {} },
  );
  assert.deepEqual(
    [g.needs, g.updated, g.rest].map((l) => l.map((d) => d.key)),
    [["n2", "n1"], ["new"], ["old"]],
  );
});

test("search looks at the title, file, verdict, day, status and text, and ranks them", () => {
  const now = new Date(2026, 11, 19, 12).getTime(),
    on = (d) => new Date(2026, 11, d, 9).getTime(),
    state = { since: on(18), seen: {}, done: {} };
  const doc = (key, title, body, at, verdict = null) =>
    D(key, {
      title,
      body,
      at,
      verdict,
      path: `/plans/${key}.md`,
      blocks: body.split("\n\n").map((text) => ({ kind: "text", text })),
    });
  const docs = [
    doc(
      "retro",
      "Retro, December 16",
      "Spend was high.\n\n- The **sleep** bug came back twice, after the long weekend away from this desk.",
      on(17),
      { kind: "needs", label: "Needs you", text: "Pick R3." },
    ),
    doc("sleep", "Sleep and wake", "The receiver.", on(10)),
    doc("fonts", "Fonts", "Figtree won.", on(19)),
  ];
  const words = new Words();
  for (const one of docs) words.add(wordsIn(one, [one.verdict?.text, one.body].filter(Boolean).join("\n\n")));
  const keys = (query) => searchDocs(docs, query, state, words, now).hits.map((hit) => hit.doc.key);
  assert.deepEqual(keys("sleep"), ["sleep", "retro"]);
  assert.deepEqual(
    [
      keys("SLEEP bug"),
      keys("dec 17"),
      keys("12/17"),
      keys("2026-12-10"),
      keys("thursday").sort(),
      keys("today"),
      keys("needs you"),
      keys("r3"),
      keys("new"),
      keys("fonts.md"),
    ],
    [
      ["retro"],
      ["retro"],
      ["retro"],
      ["sleep"],
      ["retro", "sleep"],
      ["fonts"],
      ["retro"],
      ["retro"],
      ["fonts"],
      ["fonts"],
    ],
  );
  assert.deepEqual(keys("unread"), ["fonts"], "every dot is unread, whatever put it there");
  assert.deepEqual([keys(""), keys("  "), keys("zebra")], [[], [], []]);
  const most = searchDocs(docs, "sleep zebra", state, words, now);
  assert.deepEqual([most.isWhole, most.hits.map((hit) => hit.doc.key)], [false, ["sleep", "retro"]]);

  // What a doc says is kept from one search to the next, but not past midnight or a press of Mark as read.
  const later = (query, state) =>
    searchDocs(docs, query, state, words, now + 86_400_000).hits.map((hit) => hit.doc.key);
  assert.deepEqual([later("today", state), later("yesterday", state)], [[], ["fonts"]]);
  assert.deepEqual(later("unread", { ...state, seen: { ...state.seen, fonts: docs.at(-1).hash } }), []);

  const [hit] = searchDocs(docs, "long weekend", state, words, now).hits;
  assert.deepEqual(
    [hit.inText, hit.place().says],
    [true, "…sleep bug came back twice, after the long weekend away from this desk."],
  );
  assert.equal(
    searchDocs(docs, "sleep wake", state, words, now).hits[0].place(),
    null,
    "nothing to quote when the title says it",
  );
});

test("docs sit under the day they were saved, by the calendar and not by hours", () => {
  const now = new Date(2026, 11, 19, 0, 30).getTime(),
    at = (...when) => ({ at: new Date(...when).getTime() });
  const docs = [
    at(2026, 11, 19, 0, 5),
    at(2026, 11, 18, 23, 50),
    at(2026, 11, 18, 0, 0),
    at(2026, 11, 17, 23, 59),
    at(2026, 11, 12),
    at(2026, 11, 11),
    at(2026, 10, 19),
    at(2026, 10, 18),
    at(2025, 11, 19),
  ];
  assert.deepEqual(
    byDay(docs, now).map(([name, of]) => [name, of.length]),
    [
      ["Today", 1],
      ["Yesterday", 2],
      ["Last 7 days", 2],
      ["Last 30 days", 2],
      ["Older", 2],
    ],
  );
  assert.deepEqual(
    byDay(docs, now).flatMap(([, of]) => of),
    docs,
  );
  assert.deepEqual(byDay([], now), []);
  assert.equal(byDay([{ at: now + 60000 }], now)[0][0], "Today");
});

test("a listing keeps names with spaces and skips junk lines", () => {
  assert.deepEqual(parseListing("1766100000123 55 C:\\Users\\T\\plans\\Retro 2026-12-16.md\r\n\r\nnoise\r\n"), [
    { at: 1766100000123, size: 55, path: "C:/Users/T/plans/Retro 2026-12-16.md" },
  ]);
});

test("a link to another doc resolves beside this one, and a web link is left alone", () => {
  const known = ["C:/h/plans/a.md", "C:/h/plans/b c.md"];
  assert.equal(docLink("b%20c.md#part", "C:/h/plans/a.md", known), "C:/h/plans/b c.md");
  assert.equal(docLink("./a.md", "C:/h/plans/a.md", known), "C:/h/plans/a.md");
  assert.equal(docLink("c:\\h\\plans\\a.md", "C:/h/docs/z.md", known), "C:/h/plans/a.md");
  assert.equal(docLink("file:///C:/h/plans/a.md", "C:/h/docs/z.md", known), "C:/h/plans/a.md");
  assert.equal(docLink("https://example.com/a.md", "C:/h/plans/a.md", known), null);
  assert.equal(docLink("100%.md", "C:/h/plans/a.md", known), null);
});

test("plain text drops markdown marks but keeps what they wrap", () => {
  assert.equal(plain("**Pick** `a_b` from [the list](x.md), not *that*"), "Pick a_b from the list, not that");
  assert.equal(plain("2 * 3 * 4 and snake_case_name"), "2 * 3 * 4 and snake_case_name");
});

test("an image's size comes from the start of its file, and is unknown for one cut short or of another kind", () => {
  const bytes = (...parts) =>
    new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));
  const png = bytes([0x89], "PNG\r\n\x1a\n", [0, 0, 0, 13], "IHDR", [0, 0, 4, 0xd5, 0, 0, 1, 0x59]);
  // A thumbnail block comes before the frame header, as a camera's file has.
  const jpeg = bytes([
    0xff, 0xd8, 0xff, 0xe1, 0, 4, 9, 9, 0xff, 0xc4, 0, 3, 7, 0xff, 0xc2, 0, 17, 8, 1, 0x59, 4, 0xd5, 3,
  ]);

  assert.deepEqual(imageSize(png), { width: 1237, height: 345 });
  assert.deepEqual(imageSize(jpeg), { width: 1237, height: 345 });
  assert.equal(imageSize(png.slice(0, 12)), null);
  assert.equal(imageSize(bytes("<svg xmlns='http://www.w3.org/2000/svg'>")), null);
});

test("bold around a verdict, or an ask that comes second, still says the doc needs you", () => {
  const ask = (line) => {
    const { kind, text } = parseDoc("a.md", `# A\n\n${line}\n`).verdict;
    return [kind, text];
  };
  assert.deepEqual(ask("Verdict: **needs you**: pick one"), ["needs", "Pick one"]);
  assert.deepEqual(ask("**Verdict: needs you: pick one.**"), ["needs", "Pick one."]);
  assert.deepEqual(ask("Verdict: done; needs Tommy only for one test."), ["needs", "Only for one test."]);
  assert.deepEqual(ask("Verdict: good, nothing needs you"), ["good", "Nothing needs you"]);
  assert.deepEqual(ask("Verdict: good: needs you to sign in"), ["needs", "To sign in"]);
  assert.deepEqual(ask("Verdict: done, but needs you for one test"), ["needs", "For one test"]);
});

test("a table's columns are the words in its cells, without its rule or its marks", () => {
  const read = (text) => columnsOf(splitBlocks(text)[0]);
  assert.deepEqual(read("| Name | What |\n|---|---|\n| `one` | **two** |\n| [three](x.md) |\n"), [
    ["Name", "one", "three"],
    ["What", "two", ""],
  ]);
  assert.deepEqual(read("| a | b \\| c |\n|---|---|\n"), [["a"], ["b | c"]], "an escaped bar isn't a column");
  assert.deepEqual(read("Words | and a bar.\n"), []);
});

// What each match covers in its block's source, with the block it's in.
const found = (text, words) => {
  const doc = parseDoc("a.md", text);
  return findIn(doc, words).map((m) => [
    m.piece,
    (m.in === "title" ? doc.title : m.in === "verdict" ? doc.verdict.text : doc.blocks[m.piece - 1].text).slice(
      m.from,
      m.to,
    ),
  ]);
};

test("find reads what the page shows: any case, across markup and line breaks", () => {
  assert.deepEqual(found("Pick the **Bold** one.\nThen\n  stop.\n", "the bold one. then stop"), [
    [1, "the **Bold** one.\nThen\n  stop"],
  ]);
  assert.deepEqual(found("See [the report](report.md).\n", "the report."), [[1, "the report](report.md)."]]);
  assert.deepEqual(found("See [the report](report.md).\n", "report.md"), [], "a link's address isn't on the page");
  assert.deepEqual(found("Set `a*b*c` and snake_case.\n", "a*b*c"), [[1, "a*b*c"]]);
  assert.deepEqual(found("Set `a` and snake_case.\n", "snake_case"), [[1, "snake_case"]]);
});

test("each paragraph and list item is its own piece, with a quote and anything tied to its neighbors whole", () => {
  const pieces = (text) => splitBlocks(text).map((b) => b.text);

  assert.deepEqual(pieces("One.\nStill one.\n\nTwo.\n\n\nThree.\n"), ["One.\nStill one.", "Two.", "Three."]);
  assert.deepEqual(pieces("Before:\n\n- a\n\n- b\n\n  more b\n\nAfter.\n"), [
    "Before:",
    "- a",
    "- b\n\n  more b",
    "After.",
  ]);
  assert.deepEqual(pieces("Before:\n1. a\n   - under a\n2. b\nstill b\n"), [
    "Before:",
    "1. a\n   - under a",
    "2. b\nstill b",
  ]);
  assert.deepEqual(
    pieces("1. a\n1. b\n2. c\n\nAfter.\n"),
    ["1. a\n1. b\n2. c", "After."],
    "a list that doesn't count up keeps its numbers",
  );
  assert.deepEqual(pieces("1. a\n\n1. b\n"), ["1. a\n\n1. b"]);
  assert.deepEqual(
    pieces("  - a\n    - under a\n\n  - b\n"),
    ["  - a\n    - under a", "  - b"],
    "a list set in a little",
  );
  assert.deepEqual(pieces("- a\n  - under a\n- b\n"), ["- a\n  - under a", "- b"]);
  assert.deepEqual(pieces("   1. a\n1. b\n"), ["   1. a\n1. b"]);
  assert.deepEqual(pieces("3. a\n4. b\n- c\n"), ["3. a", "4. b", "- c"]);
  assert.deepEqual(pieces("It shipped in\n2026. Then more.\n"), ["It shipped in\n2026. Then more."]);
  assert.deepEqual(pieces("> q\n> r\n\nAfter.\n"), ["> q\n> r", "After."]);
  assert.deepEqual(pieces("See [a].\n\n[a]: https://example.com\n"), ["See [a].\n\n[a]: https://example.com"]);
  assert.deepEqual(pieces("<details>\n\nInside.\n\n</details>\n"), ["<details>\n\nInside.\n\n</details>"]);
});

test("find keeps its place past a letter whose lowercase is longer, and finds nothing for blanks", () => {
  assert.deepEqual(found("\u0130\u0130 then font.\n", "font"), [[1, "font"]]);
  assert.deepEqual(found("\u{10400} then\n", "\u{10400}").length, 1);
  assert.deepEqual(found("a font\n", "   "), []);
  assert.deepEqual(found("aaaa\n", "aa").length, 2, "matches don't overlap");
});

test("a very long doc is read for find a slice at a time, and has no matches until then", () => {
  const doc = parseDoc("a.md", `# A\n\n${"Some words here.\n\n".repeat(5000)}The last one.\n`);
  assert.equal(readyToFind(doc), false);
  assert.deepEqual(findIn(doc, "last"), []);
  let slices = 1;
  while (!readMore(doc)) slices++;
  assert.ok(slices > 5 && slices < 30, `${slices} slices`);
  assert.equal(readyToFind(doc), true);
  assert.equal(findIn(doc, "last").length, 1);
  assert.equal(findIn(doc, "some words").length, 5000);
  const places = (text) => findIn(parseDoc("x.md", `# T\n\n${text}\n`, 2026), "apples").map((hit) => hit.in);
  const news = "**What changed:** more apples.";
  assert.deepEqual(places(`Verdict: good, apples are in\n\n${news}`), ["verdict", "news"], "the result is drawn first");
  assert.deepEqual(
    places(`Verdict: needs you: pick the apples\n\n${news}`),
    ["news", "verdict"],
    "what it asks is last",
  );
  assert.deepEqual(
    places(
      `Verdict: good, a Mac has no apples\n\n**Why you have this:** you asked.\n\n${news}\n\n## Where it stands\n\nIt's live.`,
    ),
    ["verdict", "news"],
    "a note is under the result",
  );
  assert.equal(readyToFind(parseDoc("b.md", "# B\n\nShort.\n")), true);
});

test("plain words written as markdown keep every character as it is", () => {
  assert.equal(literal("1. Use `a_b` *now*"), "1\\. Use \\`a\\_b\\` \\*now\\*");
});

test("a heading inside a comment isn't part of the doc", () => {
  assert.deepEqual(
    parseDoc("a.md", "# A\n\n<!--\n## Old\n-->\n\nText").blocks.map((b) => b.text),
    ["Text"],
  );
});

const MIDDAY = new Date(2026, 11, 19, 16, 30).getTime(),
  hours = (h) => MIDDAY + (h - 16.5) * 3600000;
const saved = (name, h, kind = "good") => ({
  key: name,
  hash: name,
  title: name,
  path: name,
  at: hours(h),
  verdict: { kind, text: name },
});

test("the bar counts every ask and unread doc, never the rest, and is gone without both", () => {
  const doc = D("a", { at: Date.now() }),
    of = (needs, updated, rest) => tally({ needs, updated, rest });
  assert.deepEqual(of([doc], [doc, doc], [doc, doc, doc]), { needs: 1, unread: 2 });
  for (const one of [
    [[], [], [doc]],
    [[], [doc], [doc]],
    [[doc], [], [doc]],
    [[], [], []],
  ])
    assert.equal(of(...one), null);
});

test("a step in a block of code is read with the line above it", () => {
  const step = (body) => parseDoc("t.md", `# T\n\nVerdict: needs you: do it.\n\n${body}\n`, 2026).step;
  const code = "\n\n```text\nRead the plan.\nBuild it.\n```";
  assert.deepEqual(step(`Paste this into the \`nav\` session:${code}`), {
    kind: "type",
    words: "Read the plan.\nBuild it.",
    session: "nav",
    sure: true,
    at: 1,
  });
  assert.deepEqual(step(`Type this in this session:${code}`), {
    kind: "type",
    words: "Read the plan.\nBuild it.",
    session: null,
    sure: true,
    at: 1,
  });
  assert.deepEqual(step(`**Run this:**${code}`), { kind: "run", words: "Read the plan.\nBuild it.", at: 1 });
  assert.equal(step(`Here is what it said:${code}`), null);
  assert.equal(step(`Run the tests first. It printed:${code}`), null);
  assert.equal(
    step(`Merge the PR. Then paste this into the \`nav\` session:${code}`),
    null,
    "it asks for two things, and the button would do one",
  );
  assert.equal(step("Type `pnpm dev` in `~/app`.").sure, false);
  assert.equal(step(`Run this in the \`nav\` worktree:${code}`).kind, "run");
  assert.equal(
    step(`Paste this into the \`nav\` session.${code}`),
    null,
    "a sentence that's over isn't about the code",
  );
  assert.equal(step("Paste this into the `nav` session:\n\n```\n```"), null, "there's nothing to type");
});

test("a line hands its code to the session it names, and one that only names something doesn't", () => {
  assert.deepEqual(handsTo("Paste this into the `nav` session:"), { session: "nav", sure: true });
  assert.deepEqual(handsTo("- Then tell `nav`:"), { session: "nav", sure: false });
  assert.deepEqual(handsTo("It's ready. Send this to `nav`:"), { session: "nav", sure: false });
  assert.equal(handsTo("Run this in the `nav` worktree:"), null);
  assert.equal(handsTo("Ask `nav` first. It printed this:"), null);
  assert.deepEqual(handsTo("Say this in this session:"), { session: null, sure: true });
  assert.equal(handsTo("The `nav` session printed this:"), null);
  assert.equal(handsTo("Run `pnpm dev`:"), null);
});

test("the step under a verdict is read when it's the whole of the first line", () => {
  const step = (line, verdict = "needs you: say yes") =>
    parseDoc("a.md", `# A\n\nVerdict: ${verdict}.\n\n${line}\n\nMore.\n`).step;
  for (const line of [
    "Type `yes` in the `nav-flicker` session.",
    "**Type `yes` in `nav-flicker`.**",
    "type `yes` in the `nav-flicker` session",
  ])
    assert.deepEqual(
      step(line),
      { kind: "type", words: "yes", session: "nav-flicker", sure: / session/.test(line) },
      line,
    );
  assert.deepEqual(step("Run `pnpm dev`."), { kind: "run", words: "pnpm dev" });
  for (const line of [
    "Run `a`, then `b`.",
    "Type `yes` in the session.",
    "Running `a` is slow.",
    "Don't run `a`.",
    "Text.",
  ])
    assert.equal(step(line), null, line);
  assert.equal(step("Run `pnpm dev`.", "good"), null, "a doc that asks nothing has no step");
});

test("the step is read under Where it stands too, wherever it comes there, and not in a later section", () => {
  const step = (stands, rest = "") =>
    parseDoc("a.md", `# A\n\nVerdict: needs you: type yes.\n\n## Where it stands\n\n${stands}\n\n${rest}`).step;
  const type = "Type `yes` in the `nav` session.",
    yes = { kind: "type", words: "yes", session: "nav", sure: true };
  assert.deepEqual(step(`It works.\n\n**Why you have this:** you asked.\n\n${type}`), yes);
  assert.deepEqual(step(type), yes);
  assert.deepEqual(step("It works.\n\nPaste this into the `nav` session:\n\n```\nGo.\n```"), {
    ...yes,
    words: "Go.",
    at: 3,
  });
  assert.equal(step("It works.", `## Details\n\n${type}`), null);
});

test("why you have a doc and what changed end where something else starts, and leave it in the page", () => {
  const read = (top) => {
    const { verdict, why, news, blocks } = parseDoc("a.md", `# A\n\n${top}\n\n## One\n\na\n`);
    return [verdict?.text ?? null, why, news, blocks.map(({ kind, text }) => `${kind} ${text}`)];
  };
  const W = "**Why you have this:** you asked.",
    C = "**What changed:** the order.",
    rest = ["h2 One", "text a"];
  assert.deepEqual(read(`${W}\n${C}`), [null, "you asked.", "the order.", rest], "one right under the other");
  assert.deepEqual(
    read(`**Why you have this:** you\nasked.\n\n${C}`),
    [null, "you asked.", "the order.", rest],
    "over two lines",
  );
  assert.equal(read(`Verdict: good\n${W}`)[1], "you asked.", "right under the verdict");
  assert.equal(read(`${C}\n- one\n- two`)[2], "the order.");
  assert.match(read(`${C}\n- one\n- two`)[3][0], /one/);
  assert.deepEqual(read(`${C}\n\`\`\`\nb\n\nc\n\`\`\``)[3].slice(-2), rest, "code under it stays closed");
  assert.deepEqual(read(`${C}\n## Up`)[3][0], "h2 Up");
  assert.equal(
    read("**Why you have this:** you asked about question\n42. Then more.")[1],
    "you asked about question 42. Then more.",
    "a number that wrapped",
  );
});

test("why you have a doc is also read under Where it stands, and stays there for the page to draw", () => {
  const its = (body) => {
    const { why, whyInPage, blocks } = parseDoc("a.md", `# A\n\nVerdict: good\n\n${body}\n`);
    return [why, Boolean(whyInPage), blocks.map(({ text }) => text)];
  };
  const W = "**Why you have this:** you asked.";
  assert.deepEqual(its(`## Where it stands\n\nIt's live.\n\n${W}\n\n## One\n\na`), [
    "you asked.",
    true,
    ["Where it stands", "It's live.", W, "One", "a"],
  ]);
  assert.deepEqual(its(`${W}\n\n## Where it stands\n\nIt's live.`).slice(0, 2), ["you asked.", false], "over it");
  assert.equal(its(`${W}\n\n## Where it stands\n\n**Why you have this:** no.`)[0], "you asked.", "the first one");
  assert.equal(its(`## One\n\n${W}`)[0], "", "under any other heading it's only words");
  assert.equal(its(`## Where it stands\n\na\n\n### More\n\n${W}`)[0], "", "and under one below it");
});

test("words in the text that only start like it stay there", () => {
  for (const body of [
    "What changed: the parser splits rows.",
    "# Two\n\n**What changed:** the parser.",
    "## One\n\n**What changed:** the parser.",
    "```\n**What changed:** the parser.\n```",
  ])
    assert.equal(parseDoc("a.md", `# A\n\n${body}\n`).news, "", body);
});

test("a month and one digit find the doc saved that day, and a digit by itself no day", () => {
  const at = (month, day) => new Date(2026, month - 1, day, 12).getTime(),
    docs = [
      [12, 2],
      [12, 12],
      [12, 20],
      [11, 2],
    ].map(([month, day]) => ({
      ...{
        path: `/d/${month}-${day}.md`,
        key: `${month}-${day}`,
        task: "bread",
        title: "Bread",
        verdict: null,
        body: "Rye.",
        blocks: [{ kind: "text", text: "Rye." }],
      },
      at: at(month, day),
    })),
    words = new Words(),
    state = { since: 0, seen: {}, done: {}, sent: {}, waved: {}, opened: {} };
  for (const one of docs) words.add(wordsIn(one, one.body));
  const keys = (query) => {
    const { hits, isWhole } = searchDocs(docs, query, state, words, at(12, 21));
    return isWhole ? hits.map(({ doc }) => doc.key) : [];
  };
  assert.deepEqual([keys("dec 2"), keys("december 2"), keys("2")], [["12-2"], ["12-2"], []]);
});

test("a plan with no title goes by its folder's name, and any other doc by its own", () => {
  const called = (path) => parseDoc(fileNamed(path), "Some words.\n", 2026).title;
  assert.equal(called("/home/me/docs/rest-memory/plan.md"), "Rest memory");
  assert.equal(called("/home/me/docs/rest-memory/report.md"), "Report");
});
