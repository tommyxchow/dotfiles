import { after, before, test as nodeTest } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { launchChrome } from "../plugins/tc/skills/uat/walk.mjs";
import { htmlFor, onPhone, phonePicks, PHONES, picksIn, report, tryPage } from "./phone-picks.mjs";
import { ownTemp } from "../herdr-app/test/temp-folder.mjs";

const home = ownTemp("phone picks, test-");
// A frozen Chrome answers nothing, and three such waits once held a run for five minutes each.
const test = (says, run) => nodeTest(says, { timeout: 60_000 }, run);
let browser;
before(async () => {
  browser = await launchChrome(PHONES[0]);
});
after(async () => {
  await browser?.close();
});

const SQUARE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="teal"/></svg>';
const shot = (src, alt) => ({
  src: `data:image/svg+xml;base64,${Buffer.from(src.includes("broken") ? "<svg" : SQUARE).toString("base64")}`,
  alt,
});
const read = (text) => picksIn(`# Picks for the trip\n\n${text}`, shot);
const TRIP = `## 12. Which train?

The early one is quieter.

- **a. The 8:10am.** Recommended: it leaves an hour spare.
- **b. The 9:40am.**

## 13. Which map?

![Two maps](maps.svg)

- **a. The big one.** Recommended: it's readable.
- **b. The folding one.**

## 14. Drop the second hotel?

**Takes away:** the pool.

- **a. Cancel it.** Recommended: nobody swims.
- **b. Keep both.**

## Settled

- **10a:** Thursday.
`;
const FINAL =
  "## 15. Delete the old bookings?\n\nThis can't be undone.\n\n- **a. Delete them.** Recommended: they're over.\n- **b. Keep them.**\n\n";
let made = 0;
async function open(text, options) {
  const file = path.join(home, `page ${++made}.html`),
    picks = read(text);
  fs.writeFileSync(file, htmlFor(picks));
  const page = await onPhone(browser, file, PHONES[0], options);
  const type = (words) =>
    page.js(
      `(() => { const n = document.getElementById("note"); n.value = ${JSON.stringify(words)}; n.dispatchEvent(new Event("input", { bubbles: true })); })()`,
    );
  const says = (what) => page.js(`document.querySelector(${JSON.stringify(what)})?.textContent ?? null`);
  const pick = (letter) => page.press(`[data-l=${letter}] .head`),
    next = () => page.press("#next");
  const copy = async () => {
    await page.press("#next");
    await page.until(
      'document.getElementById("next").textContent.startsWith("Copied") || document.getElementById("said").textContent !== ""',
    );
    return page.js("window.copied ?? null");
  };
  const kept = (words) => page.until(`(sessionStorage.getItem("picks/now") ?? "").includes(${JSON.stringify(words)})`);
  return { ...page, type, says, pick, next, copy, kept };
}

test("a picks doc gives each question its number, options and pictures, and what's settled", () => {
  const { questions, settled, warnings } = read(TRIP);
  assert.deepEqual(
    questions.map((q) => [
      q.id,
      q.title,
      q.pictures.length,
      q.options.map((o) => `${o.letter} ${o.name}${o.recommended ? " *" : ""}`),
    ]),
    [
      ["12", "Which train?", 0, ["a The 8:10am *", "b The 9:40am"]],
      ["13", "Which map?", 1, ["a The big one *", "b The folding one"]],
      ["14", "Drop the second hotel?", 0, ["a Cancel it *", "b Keep both"]],
    ],
  );
  assert.deepEqual([settled, warnings], [["<b>10a:</b> Thursday."], []]);
});

test("a picture under an option is that option's, and one after the last only when each has its own", () => {
  const each = read("## 3. Which?\n\n- **a. One.**\n\n![One](1.svg)\n\n- **b. Two.**\n\n![Two](2.svg)").questions[0];
  assert.deepEqual(
    each.options.map((o) => o.pictures.map((p) => p.alt)),
    [["One"], ["Two"]],
  );
  const after = read("## 3. Which?\n\n- **a. One.**\n- **b. Two.**\n\n![Something later](2.svg)").questions[0];
  assert.deepEqual([after.options.map((o) => o.pictures.length), after.afterPictures.length], [[0, 0], 1]);
});

test("a takes-away line counts wherever it starts, and is marked in red", () => {
  for (const line of ["The second hotel.\n**Takes away:** the pool.", "- **Takes away:** the pool.", null]) {
    const options = "- **a. Yes.** Recommended: it's old.\n- **b. No.**";
    const { questions, warnings } = read(
      `## 3. Remove it?\n\n${line ? `${line}\n\n${options}` : `${options}\n\n**Takes away:** the pool.`}`,
    );
    assert.deepEqual([questions[0].options.map((o) => o.recommended), warnings.length], [[true, false], 0], line);
    assert.match(questions[0].why + questions[0].after, /<b class="cost">Takes away:<\/b>/);
  }
});

test("nothing in the doc goes missing without a word", () => {
  const { options, after } = read(
    "## 3. Which message?\n\n- **a. Short.**\n\n```\nfix: one\n```\n\n- **b. Long.**\n\n```\nfix: two\n```\n\nEither can change later.\n\n## Notes\n\nNot this.",
  ).questions[0];
  assert.match(options[0].more, /fix: one/);
  assert.match(options[1].more, /fix: two/);
  assert.match(after, /Either can change later/);
  assert.doesNotMatch(after, /Not this/);
  const costs = read(
    "## 3. One?\n\n- **a. A.**\n- **b. B.**\n\n#### What it costs\n\nB needs a paid plan.\n\n### Settled\n\n- **1a:** Done.",
  ).questions[0].after;
  assert.match(costs, /<b>What it costs<\/b>[^]*paid plan/);
  assert.doesNotMatch(costs, /Done/);
  assert.match(
    read("## 3. One?\n\n- **a. A.**\n- **b. B.**\n\n## 4. Two?\n\n- **a. C.**\n- **c. D.**").warnings[0],
    /couldn't be read as a question/,
  );
});

test("two numbered sets under one heading stay apart", () => {
  const set = (small) =>
    read(`## Fonts\n\nFor the docs.\n\n- **3a. Serif.**\n- **3b. Sans.**\n\n- **4a. Large.**\n- **4b. ${small}.**`)
      .questions;
  assert.deepEqual(
    set("Small").map((q) => [q.id, q.options.length, /Large|Serif/.test(q.why + q.after)]),
    [
      ["3", 2, false],
      ["4", 2, false],
    ],
  );
  assert.equal(set("Small")[0].key, set("Tiny")[0].key);
});

test("the same short question about something else is another question", () => {
  const key = (about) => read(`## 1. Push it?\n\n${about}\n\n- **a. Yes.**\n- **b. No.**`).questions[0].key;
  assert.equal(key("The nav fix."), key("The nav fix."));
  assert.notEqual(key("The nav fix."), key("The billing fix."));
});

test("a doc that can't be answered by number is refused", () => {
  assert.throws(() => read("Nothing to pick."), /no questions here/);
  assert.throws(() => read("## Which train?\n\n- **a. One.** Recommended: yes.\n- **b. Two.**"), /has no number/);
  assert.throws(
    () => read("## 3. One?\n\n- **a. A.**\n- **b. B.**\n\n## 3. Two?\n\n- **a. C.**\n- **b. D.**"),
    /two questions are numbered 3/,
  );
});

test("a pick stays put and takes a note, and only Next moves on", async () => {
  const p = await open(TRIP);
  await p.pick("a");
  assert.equal(await p.says("h1"), "12Which train?");
  await p.type("only  by the\nwindow");
  await p.pick("b");
  assert.equal(await p.js('document.getElementById("note").value'), "only  by the\nwindow");
  await p.next();
  assert.equal(await p.says("h1"), "13Which map?");
  await p.press("#list");
  assert.equal(await p.copy(), "12B (only by the window)");
  assert.equal(await p.says("#next"), "Copied. Paste it in the chat.");
  assert.deepEqual(p.errors, []);
});

test("what's skipped is left out, and an answer in your own words says it is one", async () => {
  const p = await open(TRIP);
  await p.next();
  await p.pick("own");
  assert.equal(await p.says("#next"), "Skip");
  await p.type("<b>the old</b> one");
  await p.next();
  await p.pick("a");
  await p.pick("a");
  await p.next();
  assert.equal(await p.says("#text"), "13 something else (<b>the old</b> one)");
  assert.deepEqual(
    await p.js(
      '[document.querySelectorAll(".row .no").length, document.querySelector(\'.row[data-i="1"] b\').innerHTML]',
    ),
    [2, "&lt;b&gt;the old&lt;/b&gt; one"],
  );
});

test("taking the recommended ones takes what removes something, and leaves out what can't be undone", async () => {
  const p = await open(FINAL + TRIP);
  await p.press("#list");
  await p.press(".fill");
  assert.equal(await p.says("#text"), "12A 13A 14A");
  assert.equal(await p.says(".fill"), null);
});

test("Copied shows only once it's true", async () => {
  const p = await open(TRIP, { before: 'window.refuse = "new"' });
  await p.pick("a");
  await p.press("#list");
  assert.equal(await p.copy(), "12A");
  await p.press('.row[data-i="1"]');
  await p.pick("b");
  await p.next();
  await p.next();
  assert.equal(await p.says("#next"), "Copy my answers");
  await p.js('window.refuse = "both"; window.copied = null');
  assert.equal(await p.copy(), null);
  assert.equal(await p.says("#next"), "Try again");
  assert.match(await p.says("#said"), /^Couldn't copy\. Press and hold/);
  assert.equal(await p.js("getSelection().toString()"), "12A 13B");
});

test("a copy that never answers falls back to the older way", async () => {
  const p = await open(TRIP);
  await p.js("navigator.clipboard.writeText = () => new Promise(() => {})");
  await p.pick("a");
  await p.press("#list");
  assert.equal(await p.copy(), "12A");
});

test("opening it again brings back the answers, at the first one left", async () => {
  const p = await open(TRIP);
  await p.pick("a");
  await p.type("early");
  await p.kept("early");
  await p.load();
  await p.until('document.querySelector("h1").textContent.startsWith("13")');
  await p.press("#list");
  assert.equal(await p.says("#text"), "12A (early)");
});

test("an answer given before the saved ones arrive wins, and the others still come back", async () => {
  const [one, two] = read(TRIP).questions,
    old = { p: { [one.key]: "a", [two.key]: "a", gone: "a" }, w: { gone: "an old round" } };
  const p = await open(TRIP, {
    before: `window.kept = null; window.claude = { use: async (name) => name === "db" ? { doc: () => ({ get: () => new Promise((done) => { window.arrive = () => done({ exists: true, data: () => (${JSON.stringify(old)}) }); }), set: async (v) => { window.kept = v; } }) } : null }`,
  });
  await p.until("Boolean(window.arrive)");
  await p.pick("b");
  await p.js("arrive()");
  await p.until("window.kept !== null");
  assert.deepEqual(await p.js("window.kept"), { p: { [one.key]: "b", [two.key]: "a" }, w: {} });
  await p.press("#list");
  assert.equal(await p.says("#text"), "12B 13A");
});

const LATE = (old) =>
  `window.kept = null; window.claude = { use: async (name) => name === "db" ? { doc: () => ({ get: () => new Promise((done) => { window.arrive = (more) => done({ exists: true, data: () => (${JSON.stringify(old)}), ...more }); }), set: async (v) => { window.kept = v; } }) } : null }`;
test("saved answers that arrive after a copy take back Copied", async () => {
  const p = await open(TRIP, { before: LATE({ p: { [read(TRIP).questions[1].key]: "b" }, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.pick("a");
  await p.press("#list");
  assert.equal(await p.copy(), "12A");
  await p.js("arrive()");
  await p.until('document.getElementById("text").textContent === "12A 13B"');
  assert.equal(await p.says("#next"), "Copy my answers");
});

test("a saved note that arrives while its field is in use shows there", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: { [read(TRIP).questions[0].key]: "kept note" } }) });
  await p.until("Boolean(window.arrive)");
  await p.pick("b");
  await p.js('document.getElementById("note").focus()');
  await p.js("arrive()");
  await p.until("window.kept !== null");
  assert.equal(await p.js('document.getElementById("note").value'), "kept note");
});

// Marks when the page's own wait before a save is over, so a test can look right after it for what a save must not do.
const MARKS_SAVE = `const later = setTimeout; window.setTimeout = (run, ms) => later(() => { run(); if (run.name === "save") window.triedToSave = true; }, ms)`;
test("nothing found in a saved copy isn't taken for nothing kept", async () => {
  const p = await open(TRIP, { before: `${LATE({})};${MARKS_SAVE}` });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive({ exists: false, metadata: { fromCache: true } })");
  await p.pick("a");
  await p.until("window.triedToSave");
  assert.equal(await p.js("window.kept"), null);
});

test("a page updated while it's open keeps its place and answers", async () => {
  const [one, two] = read(TRIP).questions;
  const p = await open(TRIP, {
    before: `window.claude = { use: async () => null, hot: { snapshot: () => {}, data: ${JSON.stringify({ i: 1, p: { [one.key]: "b", gone: "a" }, w: { [two.key]: "half typed" } })} } }`,
  });
  assert.equal(await p.says("h1"), "13Which map?");
  await p.press("#list");
  assert.equal(await p.says("#text"), "12B");
});

test("saving that fails says nothing and stops nothing", async () => {
  const p = await open(TRIP, { before: `window.failing = true;${MARKS_SAVE}` });
  await p.pick("a");
  await p.until("window.triedToSave");
  assert.equal(await p.says("#said"), ""); // Before the list, which clears it.
  await p.press("#list");
  assert.equal(await p.says("#said"), "");
  assert.equal(await p.copy(), "12A");
  assert.deepEqual(p.errors, []);
});

test("one question copies from where it's asked", async () => {
  const p = await open(TRIP.slice(0, TRIP.indexOf("## 13")));
  assert.equal(await p.js('document.getElementById("next").disabled'), true);
  await p.pick("b");
  assert.equal(await p.copy(), "12B");
});

test("the try says when a picture doesn't open, and passes twenty questions", async () => {
  const twenty = read(
    Array.from(
      { length: 20 },
      (_, i) =>
        `## ${i + 90}. Question ${i} with averyveryverylongunbrokenwordthathasnowheretowrapatall/in/it?\n\n- **a. Yes.** Recommended: why.\n- **b. No.**`,
    ).join("\n\n"),
  );
  const file = path.join(home, "try.html");
  fs.writeFileSync(file, htmlFor(twenty));
  assert.deepEqual(await tryPage(browser, file, twenty), []);
  const bad = read("## 3. Which?\n\n![Gone](broken.svg)\n\n- **a. One.**\n- **b. Two.**");
  fs.writeFileSync(file, htmlFor(bad));
  assert.match((await tryPage(browser, file, bad)).join("\n"), /3 on a large iPhone: has a picture that doesn't open/);
});

test("words in the doc can't end the page's data early", async () => {
  const p = await open("## 3. Close `</script>`?\n\n- **a. `<!--`.**\n- **b. No.**");
  assert.equal(await p.says("h1"), "3Close </script>?");
});

test("a doc becomes a page, and what's printed says where it goes, before and after there is one", async () => {
  const docs = path.join(home, "docs"),
    doc = path.join(docs, "Picks.md"),
    folder = path.join(home, "a session's own"),
    out = path.join(folder, "picks.html"),
    address = path.join(home, "picks-page");
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(doc, `# Picks for the trip\n\n${TRIP}`);
  const made = await phonePicks(doc, { docs, folder: path.relative(process.cwd(), folder) });
  assert.deepEqual(
    [made.wrong, made.warnings, fs.existsSync(out)],
    [[], ["left out a picture, not found: maps.svg"], true],
  );
  assert.match(report(made, address), /^new: no page yet\./m);
  fs.writeFileSync(address, "https://example.com/page\n");
  assert.equal(
    report(made, address),
    `attach: ${out}\ntitle: Phone picks\nupdate: https://example.com/page\nlink: **[Answer 3 questions (about a minute)](https://example.com/page)**`,
  );
});
