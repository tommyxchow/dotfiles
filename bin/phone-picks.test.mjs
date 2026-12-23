import { after, before, test as nodeTest } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome } from "../plugins/tc/skills/uat/walk.mjs";
import { htmlFor, linkFor, onPhone, phonePicks, PHONES, picksIn, report, tryPage } from "./phone-picks.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "phone-picks.mjs");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "phone picks, test-"));
// A frozen Chrome answers nothing, and three such waits once held a run for five minutes each.
const test = (says, run) => nodeTest(says, { timeout: 60_000 }, run);
let browser;
before(async () => { browser = await launchChrome(PHONES[0]); });
after(async () => { await browser?.close(); fs.rmSync(home, { recursive: true, force: true }); });

const SQUARE = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="teal"/></svg>';
const shot = (src, alt) => ({ src: `data:image/svg+xml;base64,${Buffer.from(src.includes("broken") ? "<svg" : SQUARE).toString("base64")}`, alt });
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

- **a. Cancel it.**
- **b. Keep both.**

## Settled

- **10a:** Thursday.
`;
let made = 0;
async function open(text, options) {
  const file = path.join(home, `page ${++made}.html`), picks = read(text);
  fs.writeFileSync(file, htmlFor(picks));
  const page = await onPhone(browser, file, PHONES[0], options);
  const type = (words) => page.js(`(() => { const n = document.getElementById("note"); n.value = ${JSON.stringify(words)}; n.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  const says = (what) => page.js(`document.querySelector(${JSON.stringify(what)})?.textContent ?? null`);
  const pick = (letter) => page.press(`[data-l=${letter}] .head`), next = () => page.press("#next");
  const copy = async () => { await page.press("#next"); await page.until('document.getElementById("next").textContent.startsWith("Copied") || document.getElementById("said").textContent !== ""'); return page.js("window.copied ?? null"); };
  const kept = (words) => page.until(`(sessionStorage.getItem("picks/now") ?? "").includes(${JSON.stringify(words)})`);
  return { ...page, type, says, pick, next, copy, kept };
}

test("a picks doc gives each question its number, options and pictures, and what's settled", () => {
  const { questions, settled, warnings } = read(TRIP);
  assert.deepEqual(questions.map((q) => [q.id, q.title, q.pictures.length, q.options.map((o) => `${o.letter} ${o.name}${o.recommended ? " *" : ""}`)]), [
    ["12", "Which train?", 0, ["a The 8:10am *", "b The 9:40am"]], ["13", "Which map?", 1, ["a The big one *", "b The folding one"]], ["14", "Drop the second hotel?", 0, ["a Cancel it", "b Keep both"]],
  ]);
  assert.deepEqual([settled, warnings], [["<b>10a:</b> Thursday."], []]);
});

test("one that takes something away never shows a recommended option, and says so", () => {
  const { questions, warnings } = read("## 3. Remove it?\n\n**Takes away:** the pool.\n\n- **a. Yes.** Recommended: it's old.\n- **b. No.**");
  assert.ok(questions[0].options.every((o) => !o.recommended));
  assert.match(warnings[0], /^3 takes something away/);
});

test("a picture under an option is that option's, and one after the last only when each has its own", () => {
  const each = read("## 3. Which?\n\n- **a. One.**\n\n![One](1.svg)\n\n- **b. Two.**\n\n![Two](2.svg)").questions[0];
  assert.deepEqual(each.options.map((o) => o.pictures.map((p) => p.alt)), [["One"], ["Two"]]);
  const after = read("## 3. Which?\n\n- **a. One.**\n- **b. Two.**\n\n![Something later](2.svg)").questions[0];
  assert.deepEqual([after.options.map((o) => o.pictures.length), after.afterPictures.length], [[0, 0], 1]);
});

test("a takes-away line counts wherever it starts, and is marked in red", () => {
  for (const line of ["The second hotel.\n**Takes away:** the pool.", "- **Takes away:** the pool.", null]) {
    const options = "- **a. Yes.** Recommended: it's old.\n- **b. No.**";
    const { questions, warnings } = read(`## 3. Remove it?\n\n${line ? `${line}\n\n${options}` : `${options}\n\n**Takes away:** the pool.`}`);
    assert.deepEqual([questions[0].options.map((o) => o.recommended), warnings.length], [[false, false], 1], line);
    assert.match(questions[0].why + questions[0].after, /<b class="cost">Takes away:<\/b>/);
  }
});

test("nothing in the doc goes missing without a word", () => {
  const { options, after } = read("## 3. Which message?\n\n- **a. Short.**\n\n```\nfix: one\n```\n\n- **b. Long.**\n\n```\nfix: two\n```\n\nEither can change later.\n\n## Notes\n\nNot this.").questions[0];
  assert.match(options[0].more, /fix: one/);
  assert.match(options[1].more, /fix: two/);
  assert.match(after, /Either can change later/);
  assert.doesNotMatch(after, /Not this/);
  const costs = read("## 3. One?\n\n- **a. A.**\n- **b. B.**\n\n#### What it costs\n\nB needs a paid plan.\n\n### Settled\n\n- **1a:** Done.").questions[0].after;
  assert.match(costs, /<b>What it costs<\/b>[^]*paid plan/);
  assert.doesNotMatch(costs, /Done/);
  assert.match(read("## 3. One?\n\n- **a. A.**\n- **b. B.**\n\n## 4. Two?\n\n- **a. C.**\n- **c. D.**").warnings[0], /couldn't be read as a question/);
});

test("two numbered sets under one heading stay apart", () => {
  const set = (small) => read(`## Fonts\n\nFor the docs.\n\n- **3a. Serif.**\n- **3b. Sans.**\n\n- **4a. Large.**\n- **4b. ${small}.**`).questions;
  assert.deepEqual(set("Small").map((q) => [q.id, q.options.length, /Large|Serif/.test(q.why + q.after)]), [["3", 2, false], ["4", 2, false]]);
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
  assert.throws(() => read("## 3. One?\n\n- **a. A.**\n- **b. B.**\n\n## 3. Two?\n\n- **a. C.**\n- **b. D.**"), /two questions are numbered 3/);
});

test("the link says how many questions and about how long", () => {
  const { questions } = read(TRIP);
  assert.equal(linkFor(questions, "https://example.com/x"), "**[Answer 3 questions (about a minute)](https://example.com/x)**");
  assert.equal(linkFor(questions.slice(1, 2), "u"), "**[Answer 1 question (about a minute)](u)**");
  assert.match(linkFor(Array.from({ length: 12 }, () => ({ words: 60 })), "u"), /Answer 12 questions \(about 5 minutes\)/);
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
  await p.next(); await p.pick("own");
  assert.equal(await p.says("#next"), "Skip");
  await p.type("<b>the old</b> one");
  await p.next(); await p.pick("a"); await p.pick("a"); await p.next();
  assert.equal(await p.says("#text"), "13 something else (<b>the old</b> one)");
  assert.deepEqual(await p.js('[document.querySelectorAll(".row .no").length, document.querySelector(\'.row[data-i="1"] b\').innerHTML]'), [2, "&lt;b&gt;the old&lt;/b&gt; one"]);
});

test("with nothing answered there's nothing to copy", async () => {
  const p = await open(TRIP);
  await p.press("#list");
  assert.deepEqual(await p.js('[document.getElementById("next").disabled, document.getElementById("text").hidden]'), [true, true]);
});

test("taking the recommended ones leaves out what takes something away", async () => {
  const p = await open(TRIP);
  await p.press("#list"); await p.press(".fill");
  assert.equal(await p.says("#text"), "12A 13A");
  assert.equal(await p.says(".fill"), null);
});

test("Copied shows only once it's true", async () => {
  const p = await open(TRIP, { before: 'window.refuse = "new"' });
  await p.pick("a"); await p.press("#list");
  assert.equal(await p.copy(), "12A");
  await p.press('.row[data-i="1"]'); await p.pick("b"); await p.next(); await p.next();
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
  await p.pick("a"); await p.press("#list");
  assert.equal(await p.copy(), "12A");
});

test("from the list, changing one answer goes straight back to the list", async () => {
  const p = await open(TRIP);
  await p.pick("a"); await p.press("#list"); await p.press('.row[data-i="0"]');
  assert.equal(await p.says("#next"), "Back to your answers");
  await p.pick("b"); await p.next();
  assert.equal(await p.says("#text"), "12B");
});

test("opening it again brings back the answers, at the first one left", async () => {
  const p = await open(TRIP);
  await p.pick("a"); await p.type("early"); await p.kept("early");
  await p.load();
  await p.until('document.querySelector("h1").textContent.startsWith("13")');
  await p.press("#list");
  assert.equal(await p.says("#text"), "12A (early)");
});

test("an answer given before the saved ones arrive wins, and the others still come back", async () => {
  const [one, two] = read(TRIP).questions, old = { p: { [one.key]: "a", [two.key]: "a", gone: "a" }, w: { gone: "an old round" } };
  const p = await open(TRIP, { before: `window.kept = null; window.claude = { use: async (name) => name === "db" ? { doc: () => ({ get: () => new Promise((done) => { window.arrive = () => done({ exists: true, data: () => (${JSON.stringify(old)}) }); }), set: async (v) => { window.kept = v; } }) } : null }` });
  await p.until("Boolean(window.arrive)");
  await p.pick("b"); await p.js("arrive()"); await p.until("window.kept !== null");
  assert.deepEqual(await p.js("window.kept"), { p: { [one.key]: "b", [two.key]: "a" }, w: {} });
  await p.press("#list");
  assert.equal(await p.says("#text"), "12B 13A");
});

const LATE = (old) => `window.kept = null; window.claude = { use: async (name) => name === "db" ? { doc: () => ({ get: () => new Promise((done) => { window.arrive = (more) => done({ exists: true, data: () => (${JSON.stringify(old)}), ...more }); }), set: async (v) => { window.kept = v; } }) } : null }`;
test("saved answers that arrive after a copy take back Copied", async () => {
  const p = await open(TRIP, { before: LATE({ p: { [read(TRIP).questions[1].key]: "b" }, w: {} }) });
  await p.until("Boolean(window.arrive)"); await p.pick("a"); await p.press("#list");
  assert.equal(await p.copy(), "12A");
  await p.js("arrive()"); await p.until('document.getElementById("text").textContent === "12A 13B"');
  assert.equal(await p.says("#next"), "Copy my answers");
});

test("a saved note that arrives while its field is in use shows there", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: { [read(TRIP).questions[0].key]: "kept note" } }) });
  await p.until("Boolean(window.arrive)"); await p.pick("b"); await p.js('document.getElementById("note").focus()');
  await p.js("arrive()"); await p.until("window.kept !== null");
  assert.equal(await p.js('document.getElementById("note").value'), "kept note");
});

test("nothing found in a saved copy isn't taken for nothing kept", async () => {
  const p = await open(TRIP, { before: LATE({}) });
  await p.until("Boolean(window.arrive)"); await p.js("arrive({ exists: false, metadata: { fromCache: true } })");
  await p.pick("a"); await new Promise((done) => setTimeout(done, 700));
  assert.equal(await p.js("window.kept"), null);
});

test("a page updated while it's open keeps its place and answers", async () => {
  const [one, two] = read(TRIP).questions;
  const p = await open(TRIP, { before: `window.claude = { use: async () => null, hot: { snapshot: () => {}, data: ${JSON.stringify({ i: 1, p: { [one.key]: "b", gone: "a" }, w: { [two.key]: "half typed" } })} } }` });
  assert.equal(await p.says("h1"), "13Which map?");
  await p.press("#list");
  assert.equal(await p.says("#text"), "12B");
});

test("from the list there's a way back to where you were, and one left leads to the next one left", async () => {
  const p = await open(TRIP);
  await p.next(); await p.pick("b"); await p.press("#list");
  assert.equal(await p.says("#list"), "Back to 13");
  await p.press("#list");
  assert.equal(await p.says("h1"), "13Which map?");
  await p.press("#list"); await p.press('.row[data-i="0"]');
  assert.equal(await p.says("#next"), "Skip");
  await p.pick("a"); await p.next();
  assert.equal(await p.says("h1"), "14Drop the second hotel?");
  await p.pick("b");
  assert.equal(await p.says("#next"), "Back to your answers");
  await p.next();
  assert.equal(await p.says("#text"), "12A 13B 14B");
});

test("saving that fails says nothing and stops nothing", async () => {
  const p = await open(TRIP, { before: "window.failing = true" });
  await p.pick("a"); await new Promise((done) => setTimeout(done, 700)); await p.press("#list");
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

test("a picture opens larger, and once more for its small print", async () => {
  const p = await open(TRIP);
  await p.next(); await p.press(".pic");
  const wide = () => p.js('document.querySelector("#pan img").getBoundingClientRect().width');
  await p.js('document.querySelector("#pan img").decode()');
  const first = await wide();
  await p.press("#pan img");
  const larger = await wide();
  assert.ok(larger >= first * 1.9, `${first} then ${larger}`);
  await p.press("#shut");
  assert.equal(await p.js('document.getElementById("big").open'), false);
});

test("the try says when a picture doesn't open, and passes twenty questions", async () => {
  const twenty = read(Array.from({ length: 20 }, (_, i) => `## ${i + 90}. Question ${i} with averyveryverylongunbrokenwordthathasnowheretowrapatall/in/it?\n\n- **a. Yes.** Recommended: why.\n- **b. No.**`).join("\n\n"));
  const file = path.join(home, "try.html");
  fs.writeFileSync(file, htmlFor(twenty));
  assert.deepEqual(await tryPage(browser, file, twenty), []);
  const bad = read("## 3. Which?\n\n![Gone](broken.svg)\n\n- **a. One.**\n- **b. Two.**");
  fs.writeFileSync(file, htmlFor(bad));
  assert.match((await tryPage(browser, file, bad)).join("\n"), /3 on a large iPhone: has a picture that doesn't open/);
});

test("the try fails when a control touches the home bar, a corner or the cutout, or the keyboard covers the note", async () => {
  const picks = read(TRIP.slice(0, TRIP.indexOf("## 13"))), file = path.join(home, "shape.html"), page = htmlFor(picks);
  assert.match(page, /<title>Phone picks<\/title>/, "every round keeps the page's one name");
  const tried = async (from, to) => { assert.ok(page.includes(from), from); fs.writeFileSync(file, page.replaceAll(from, to)); return (await tryPage(browser, file, picks)).join("\n"); };
  const low = await tried("--room:max(38px", "--room:max(13px");
  assert.match(low, /12 on a large iPhone: “Copy my answer” touches the home bar/);
  assert.match(low, /12 on a large iPhone: “Copy my answer” touches a round corner/);
  assert.ok(fs.statSync(path.join(home, "shape-wrong.png")).size > 1000);
  assert.match(await tried("min(760px,100vw - 2*var(--side))", "100vw"), /sideways: .* touches the cutout/);
  assert.match(await tried('.scrollIntoView({ block: "start"', '.scrollIntoView({ block: "nearest"'), /the keyboard covers the note/);
  assert.match(await tried("overflow-anchor:none;", ""), /a long note runs out of sight/);
  assert.equal(await tried("--room", "--room"), "");
  assert.equal(fs.existsSync(path.join(home, "shape-wrong.png")), false);
});

test("leaving the note brings the steps and buttons back on a phone on its side", async () => {
  const file = path.join(home, "side.html"), side = PHONES.find((p) => p.name === "a small iPhone sideways");
  fs.writeFileSync(file, htmlFor(read(TRIP)));
  const p = await onPhone(browser, file, side), shown = () => p.js('getComputedStyle(document.getElementById("end")).display !== "none"');
  await p.press("[data-l=a] .head"); await p.js('document.getElementById("note").focus()');
  assert.equal(await shown(), false);
  await p.js('document.getElementById("note").blur()'); await p.until('getComputedStyle(document.getElementById("end")).display !== "none"');
  await p.js('document.getElementById("note").focus()'); await p.press("#next");
  assert.equal(await shown(), true);
});

// The installer links it into ~/.local/bin, where a shell on macOS runs only an executable file.
test("git keeps the command executable", () => {
  assert.match(spawnSync("git", ["-C", path.dirname(SCRIPT), "ls-files", "-s", "phone-picks.mjs"], { encoding: "utf8" }).stdout, /^100755 /);
});

test("words in the doc can't end the page's data early", async () => {
  const p = await open("## 3. Close `</script>`?\n\n- **a. `<!--`.**\n- **b. No.**");
  assert.equal(await p.says("h1"), "3Close </script>?");
});

test("a doc becomes a page, and what's printed says where it goes, before and after there is one", async () => {
  const docs = path.join(home, "docs"), doc = path.join(docs, "Picks.md"), out = path.join(docs, "phone", "picks.html"), address = path.join(home, "picks-page");
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(doc, `# Picks for the trip\n\n${TRIP}`);
  const made = await phonePicks(doc, { docs, out });
  assert.deepEqual([made.wrong, made.warnings, fs.existsSync(out)], [[], ["left out a picture, not found: maps.svg"], true]);
  assert.match(report(made, address), /^new: no page yet\./m);
  fs.writeFileSync(address, "https://example.com/page\n");
  assert.equal(report(made, address), `page: ${out}\ntitle: Phone picks\nupdate: https://example.com/page\nlink: **[Answer 3 questions (about a minute)](https://example.com/page)**`);
});

test("the command takes one doc, and says when it can't be read", () => {
  const run = (...args) => { const { status, stderr } = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" }); return [status, stderr]; };
  assert.deepEqual(run("notes.txt"), [2, "usage: phone-picks <doc.md>\n"]);
  const [status, said] = run(path.join(home, "gone.md"));
  assert.equal(status, 1);
  assert.match(said, /^phone-picks: ENOENT/);
});
