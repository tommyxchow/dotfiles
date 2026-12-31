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
async function open(text, { round = "this round", phone = PHONES[0], ...options } = {}) {
  const file = path.join(home, `page ${++made}.html`),
    picks = { ...read(text), round };
  fs.writeFileSync(file, htmlFor(picks));
  const page = await onPhone(browser, file, phone, options);
  const type = (words) =>
    page.js(
      `(() => { const n = document.getElementById("note"); n.value = ${JSON.stringify(words)}; n.dispatchEvent(new Event("input", { bubbles: true })); })()`,
    );
  const says = (what) => page.js(`document.querySelector(${JSON.stringify(what)})?.textContent ?? null`);
  const pick = (letter) => page.press(`[data-l=${letter}] .head`),
    next = () => page.press("#next");
  const copy = async () => {
    await page.press("#copy");
    await page.until(
      'document.getElementById("copy").textContent.startsWith("Copied") || document.getElementById("said").textContent !== ""',
    );
    return page.js("window.copied ?? null");
  };
  const kept = (words) => page.until(`(sessionStorage.getItem("picks/now") ?? "").includes(${JSON.stringify(words)})`);
  const saved = () => page.until('document.getElementById("next").textContent.startsWith("Saved")'),
    record = () => page.js('JSON.parse(sessionStorage.getItem("picks/now"))');
  return { ...page, type, says, pick, next, copy, kept, saved, record };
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

test("a picture above the options that's captioned with a letter goes under that option", () => {
  const { pictures, options } = read(
    "## 3. Which look?\n\n![All of them](all.svg)\n\n![Today](today.svg)\n\n![a. Floating controls](a.svg)\n\n![b. Quiet frame](b.svg)\n\n![d. Not an option](d.svg)\n\n- **a. Floating controls.** Recommended: newer.\n- **b. Quiet frame.**\n- **c. Today's look.**",
  ).questions[0];
  assert.deepEqual(
    [pictures.map((p) => p.alt), options.map((o) => o.pictures.map((p) => p.alt))],
    [
      ["All of them", "Today", "d. Not an option"],
      [["a. Floating controls"], ["b. Quiet frame"], []],
    ],
  );
});

test("a caption can be only the letter, or have the question's number before it, but not another's", () => {
  const { pictures, options } = read(
    "## 3. Which look?\n\n![3a. One](1.svg)\n\n![b.](2.svg)\n\n![4b. Of another](3.svg)\n\n- **3a. One.**\n- **3b. Two.**",
  ).questions[0];
  assert.deepEqual(
    [pictures.map((p) => p.alt), options.map((o) => o.pictures.map((p) => p.alt))],
    [["4b. Of another"], [["3a. One"], ["b."]]],
  );
});

test("a picture too big to put beside the page opens as a copy that says so", async () => {
  const p = await open(TRIP, { before: "" });
  await p.next();
  await p.js('document.querySelector(".pic img").dataset.small = ""');
  await p.press(".pic");
  assert.match(await p.says("#sharp"), /too big/);
  const { questions } = read(TRIP);
  questions[1].pictures[0].small = true;
  assert.match(htmlFor({ questions, settled: [] }), /"small":true/);
});

test("the words after an option's name don't start with the comma that joined them", async () => {
  const p = await open("## 3. Live now?\n\n- **a. Yes.**\n- **b. One more review first**, then live.");
  assert.deepEqual(
    [await p.says("[data-l=b] b"), await p.says("[data-l=b] .said")],
    ["One more review first", "Then live."],
  );
});

// A real picture file with too much in it to be light.
async function photo(file, wide, high) {
  const p = await open(TRIP);
  const data = await p.js(
    `(() => { const c = document.createElement("canvas"); c.width = ${wide}; c.height = ${high}; const d = c.getContext("2d"), all = d.createImageData(${wide}, ${high}); for (let i = 0, n = 7; i < all.data.length; i++) { n = (n * 48271) % 2147483647; all.data[i] = i % 4 === 3 ? 255 : 90 + (n & 15); } d.putImageData(all, 0, 0); return c.toDataURL("image/png"); })()`,
  );
  p.cdp.close();
  fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
}

test("a picture opens as its whole file, zooms under two fingers, and says so when only the small copy is there", async () => {
  const docs = path.join(home, "big"),
    doc = path.join(docs, "Picks.md");
  fs.mkdirSync(docs, { recursive: true });
  await photo(path.join(docs, "wide.png"), 2400, 1500);
  fs.writeFileSync(doc, "# Picks\n\n## 3. Which?\n\n![Both](wide.png)\n\n- **a. One.**\n- **b. Two.**");
  const made = await phonePicks(doc, { docs, folder: docs }),
    whole = fs.readFileSync(path.join(docs, "wide.png"));
  assert.deepEqual([made.wrong, made.warnings, made.files.length], [[], [], 1]);
  assert.ok(whole.equals(fs.readFileSync(made.files[0].file)), "the file itself, not a copy made worse");
  assert.match(report(made, "none"), new RegExp(`^attach: .+ as ${made.files[0].as}$`, "m"));

  const page = await onPhone(browser, made.to, PHONES[0], { still: true }),
    { js, press, until, cdp } = page,
    state = 'document.getElementById("pan").dataset.sharp',
    wide = () => js('document.querySelector("#pan img").getBoundingClientRect().width');
  assert.equal(await js('document.querySelector(".pic img").naturalWidth'), 1320);
  await press(".pic");
  await until(`${state} === "yes"`);
  assert.equal(await js('document.querySelector("#pan img").naturalWidth'), 2400);
  assert.equal(await js('document.querySelector("#pan img").getBoundingClientRect().top'), 60, "it opens at its top");

  const touch = (type, ...at) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  // What's under the middle of the fingers, as a part of the picture.
  const under = (x, y) =>
    js(
      `(() => { const b = document.querySelector("#pan img").getBoundingClientRect(); return [(${x} - b.left) / b.width, (${y} - b.top) / b.height]; })()`,
    );
  // A wide picture opens at twice the screen or more, so there is less room to grow than to shrink.
  const before = await wide(),
    spot = await under(220, 400);
  await touch("touchStart", [190, 400], [250, 400]);
  await touch("touchMove", [187, 400], [253, 400]);
  await touch("touchMove", [182.5, 400], [257.5, 400]);
  assert.ok(Math.abs((await wide()) - before * 1.25) < 2, `${await wide()} from ${before}`);
  (await under(220, 400)).forEach((part, i) => assert.ok(Math.abs(part - spot[i]) < 0.01, `${part} from ${spot[i]}`));
  await touch("touchMove", [218, 400], [222, 400]);
  assert.equal(await wide(), 440, "back to the width of the screen");
  await touch("touchMove", [120, 400], [320, 400]);
  // The finger that stays down after a pinch carries on moving the picture.
  const scrolled = () => js('document.getElementById("pan").scrollLeft'),
    from = await scrolled();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [{ x: 320, y: 400, id: 1 }] });
  await touch("touchMove", [100, 400]);
  await touch("touchMove", [70, 400]);
  assert.ok(Math.abs((await scrolled()) - from - 50) < 2, `${await scrolled()} from ${from}`);
  await touch("touchEnd");
  await press("#shut");

  // On its side the whole picture fits, clear of the camera.
  const side = await onPhone(browser, made.to, PHONES[4], { still: true });
  await side.press(".pic");
  const box = await side.js(
    '(() => { const b = document.querySelector("#pan img").getBoundingClientRect(); return [b.left, b.bottom]; })()',
  );
  assert.ok(box[0] > 30 && box[1] <= PHONES[4].height - PHONES[4].top - PHONES[4].home, String(box));

  fs.rmSync(made.files[0].file);
  await page.load();
  await press(".pic");
  await until(`${state} === "no"`);
  assert.match(await js('document.getElementById("sharp").textContent'), /didn't load/);
  assert.ok((await tryPage(browser, made.to, made, [PHONES[0]])).some((what) => /whole file doesn't open/.test(what)));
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
  assert.equal(await p.says(".own b"), "Write your own answer");
  await p.js(
    'Promise.all(document.querySelector("#back:disabled").getAnimations().map(a => a.finished)).then(() => true)',
  );
  assert.equal(await p.js('getComputedStyle(document.querySelector("#back:disabled")).opacity'), "1");
  const head = () => p.js(`document.querySelector(".opt .head").getBoundingClientRect().height`);
  const before = await head();
  await p.pick("a");
  assert.equal(await head(), before);
  assert.equal(await p.says(".picked .rec"), "Recommended");
  assert.equal(await p.js("document.querySelector('#note').placeholder"), "Add a note");
  assert.equal(await p.says("h1"), "12Which train?");
  await p.type("only  by the\nwindow");
  await p.pick("b");
  assert.equal(await p.js('document.getElementById("note").value'), "only  by the\nwindow");
  await p.next();
  assert.equal(await p.says("h1"), "13Which map?");
  await p.press("#list");
  assert.equal(await p.copy(), "12B (only by the window)");
  assert.equal(await p.says("#copy"), "Copied");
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
  assert.equal(await p.says("#copy"), "Copy");
  await p.js('window.refuse = "both"; window.copied = null');
  assert.equal(await p.copy(), null);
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
  const p = await open(TRIP, { before: LATE(old) });
  await p.until("Boolean(window.arrive)");
  await p.pick("b");
  await p.js("arrive()");
  await p.until("window.kept !== null");
  assert.deepEqual(await p.js("({ p: kept.p, w: kept.w })"), { p: { [one.key]: "b", [two.key]: "a" }, w: {} });
  await p.press("#list");
  assert.equal(await p.says("#text"), "12B 13A");
});

// A record whose answer comes when the test says: `arrive` with more to add to that answer, and `elsewhere` for what another device saves.
const LATE = (old) =>
  `window.kept = null; window.claude = { use: async (name) => name === "db" ? { doc: () => ({ onSnapshot: (next, fail) => { window.arrive = (more) => next({ exists: true, data: () => (${JSON.stringify(old)}), metadata: { fromCache: false }, ...more }); window.elsewhere = (data) => next({ exists: true, data: () => data, metadata: { fromCache: false } }); window.unread = () => fail({ code: "unavailable" }); }, set: async (v) => { (window.tried ??= []).push(v); if (window.failing) throw new Error("no"); if (window.hanging) await new Promise((done, fail) => { window.landSave = done; window.refuseSave = () => fail(new Error("no")); }); window.kept = v; } }) } : null }`;
test("saved answers that arrive after a copy take back Copied", async () => {
  const p = await open(TRIP, { before: LATE({ p: { [read(TRIP).questions[1].key]: "b" }, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.pick("a");
  await p.press("#list");
  assert.equal(await p.copy(), "12A");
  await p.js("arrive()");
  await p.until('document.getElementById("text").textContent === "12A 13B"');
  assert.equal(await p.says("#copy"), "Copy");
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

// The page's own limit on waiting for a save, cut short, so a test needn't sit it out.
const SOON =
  "const wait = setTimeout; window.setTimeout = (run, ms, ...more) => wait(run, ms === 10000 ? 60 : ms, ...more)";

test("Done keeps the answers it stood for, with its round and time, and only then says Saved", async () => {
  const p = await open(TRIP, { before: "window.hanging = true" });
  await p.press("#list");
  assert.equal(await p.js('document.getElementById("next").disabled'), true, "nothing is picked yet");
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.type("by the window");
  await p.press("#list");
  await p.next();
  await p.until('document.getElementById("next").textContent === "Saving…"');
  await p.js("window.hanging = false; window.land()");
  await p.saved();
  assert.match(await p.says("#next"), /Type “done” in the chat$/);
  const { done } = await p.record();
  assert.deepEqual([done.round, done.picks, "inChat" in done], ["this round", "12B (by the window)", false]);
  assert.ok(Math.abs(Date.now() - Date.parse(done.at)) < 60_000, done.at);
  assert.deepEqual(p.errors, []);
});

test("a save that fails says so with a large copy button, and Try again makes it good", async () => {
  const p = await open(TRIP, { before: "window.failing = true" });
  await p.pick("a");
  await p.until('document.getElementById("said").textContent !== ""');
  assert.match(await p.says("#said"), /^Couldn't save your answers, so don't type “done”\./);
  assert.equal(await p.copy(), "12A");
  await p.press("#list");
  assert.deepEqual([await p.says("#copy"), await p.says("#next")], ["Copy my answers", "Try again"]);
  await p.next();
  await p.until('document.getElementById("next").textContent === "Try again"');
  assert.match(await p.says("#said"), /^Couldn't save/);
  assert.equal(await p.record(), null);
  await p.js("window.failing = false");
  await p.next();
  await p.saved();
  assert.deepEqual([await p.says("#said"), (await p.record()).done.picks], ["", "12A"]);
  assert.deepEqual(p.errors, []);
});

test("a save that never answers says so, and turns to Saved if it lands after all", async () => {
  const p = await open(TRIP, { before: `window.hanging = true;${SOON}` });
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.until('document.getElementById("said").textContent !== ""');
  assert.match(await p.says("#said"), /^Your answers still aren't saved, so don't type “done” yet\./);
  assert.equal(await p.copy(), "12A");
  await p.js("window.hanging = false; window.land()");
  await p.saved();
  assert.deepEqual([await p.says("#said"), (await p.record()).done.picks], ["", "12A"]);
});

test("a page that can't save at all says so instead of Saved", async () => {
  const p = await open(TRIP, { before: "window.claude = { use: async () => null }" });
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.until('document.getElementById("said").textContent !== ""');
  assert.match(await p.says("#said"), /^Couldn't save/);
  assert.equal(await p.js('document.getElementById("next").hidden'), true, "trying again can't help");
});

test("a tap or a word after Done takes it back, and the page says so", async () => {
  const p = await open(TRIP);
  await p.pick("a");
  await p.press("#list");
  for (const change of [() => p.pick("b"), () => p.type("early")]) {
    await p.next();
    await p.saved();
    await p.press('.row[data-i="0"]');
    await change();
    await p.until('!JSON.parse(sessionStorage.getItem("picks/now")).done');
    assert.match(await p.says("#said"), /press Done again/);
    await p.press("#list");
    assert.equal(await p.says("#next"), "Done");
  }
  await p.next();
  await p.saved();
  assert.deepEqual([await p.says("#said"), (await p.record()).done.picks], ["", "12B (early)"]);
});

test("a change that can't be saved after Done says not to type done, since the old answers still stand", async () => {
  const p = await open(TRIP);
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.saved();
  await p.press('.row[data-i="0"]');
  await p.js("window.failing = true");
  await p.pick("b");
  await p.until('document.getElementById("said").textContent.startsWith("Couldn\'t")');
  assert.match(await p.says("#said"), /don't type “done”/);
  assert.equal((await p.record()).done.picks, "12A");
  await p.pick("b");
  assert.match(await p.says("#said"), /don't type “done”/, "also with nothing left picked");
});

test("Done from an earlier round doesn't count for this one, though its picks come back", async () => {
  const first = await open(TRIP, { round: "round one" });
  await first.pick("a");
  await first.press("#list");
  await first.next();
  await first.saved();
  const old = JSON.stringify(await first.record());
  const carry = `if (!sessionStorage.getItem("picks/now")) sessionStorage.setItem("picks/now", ${JSON.stringify(old)})`;
  const next = await open(TRIP + "\n", { round: "round two", before: carry });
  await next.until('document.querySelector("h1").textContent.startsWith("13")');
  await next.press("#list");
  assert.deepEqual([await next.says("#text"), await next.says("#next"), await next.says("#said")], ["12A", "Done", ""]);
  await next.next();
  await next.saved();
  assert.equal((await next.record()).done.round, "round two");
});

test("Done stays when the page is opened again, also when it's scrolled before the answers arrive", async () => {
  const [one] = read(TRIP).questions,
    done = { round: "this round", at: "2026-12-31T07:00:00.000Z", picks: "12A" };
  const p = await open(TRIP, { before: LATE({ p: { [one.key]: "a" }, w: {}, done }) });
  await p.until("Boolean(window.arrive)");
  await p.next();
  await p.press("#list");
  await p.js("arrive()");
  await p.saved();
  assert.deepEqual(
    [await p.js("window.kept"), await p.says("#said")],
    [null, ""],
    "nothing changed, so nothing is written",
  );
  // One whose picks are no longer the ones beside it isn't this page's Done.
  const other = await open(TRIP, { before: LATE({ p: { [one.key]: "b" }, w: {}, done }) });
  await other.until("Boolean(window.arrive)");
  await other.js("arrive()");
  await other.until('document.getElementById("said").textContent !== ""');
  await other.press("#list");
  assert.equal(await other.says("#next"), "Done");
});

test("a copy of the record that may be old brings back no Done and writes nothing", async () => {
  const [one] = read(TRIP).questions,
    done = { round: "this round", at: "2026-12-31T07:00:00.000Z", picks: "12A" };
  const p = await open(TRIP, { before: LATE({ p: { [one.key]: "a" }, w: {}, done }) });
  await p.until("Boolean(window.arrive)");
  await p.next();
  await p.js("arrive({ metadata: { fromCache: true } })");
  await p.press("#list");
  assert.deepEqual([await p.says("#next"), await p.js("window.kept")], ["Done", null]);
  await p.js(`elsewhere(${JSON.stringify({ p: { [one.key]: "b" }, w: {}, done: { ...done, picks: "12B" } })})`);
  await p.saved();
  assert.deepEqual([await p.says("#text"), await p.js("window.kept")], ["12B", null]);
});

test("what another device saves shows here, so Saved never stands for older picks", async () => {
  const [one] = read(TRIP).questions;
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.saved();
  await p.js(`elsewhere(${JSON.stringify({ p: { [one.key]: "b" }, w: {} })})`);
  assert.deepEqual([await p.says("#text"), await p.says("#next")], ["12B", "Done"]);
});

test("Done pressed again before the record arrives says one thing, not two", async () => {
  const [one, two] = read(TRIP).questions,
    done = { round: "this round", at: "2026-12-31T07:00:00.000Z", picks: "12A 13B" };
  const p = await open(TRIP, { before: LATE({ p: { [one.key]: "a", [two.key]: "b" }, w: {}, done }) });
  await p.until("Boolean(window.arrive)");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.js("arrive()");
  await p.saved();
  assert.equal(await p.says("#said"), "");
});

test("a record that can't be read says not to type done, since an old one may still be there", async () => {
  const p = await open(TRIP, { before: LATE({}) });
  await p.until("Boolean(window.unread)");
  await p.js("unread()");
  await p.pick("b");
  await p.until('document.getElementById("said").textContent !== ""');
  assert.match(await p.says("#said"), /don't type “done”/);
});

test("answers that arrive after Done was pressed take it back, since it didn't stand for them", async () => {
  const p = await open(TRIP, { before: LATE({ p: { [read(TRIP).questions[1].key]: "b" }, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.js("arrive()");
  await p.until("window.kept !== null");
  assert.equal(await p.js("window.kept.done ?? null"), null);
  assert.match(await p.says("#said"), /press Done again/);
});

test("what can't be undone is typed in the chat, and Done leaves it out", async () => {
  const p = await open(FINAL + TRIP);
  assert.match(await p.says(".chat"), /Type this one in the chat: 15a, 15b/);
  await p.pick("a");
  // A limit in a note would be missing from what's typed, so both are for the chat.
  assert.deepEqual([await p.says("[data-l=own]"), await p.says("#note")], [null, null]);
  await p.next();
  await p.pick("b");
  await p.press("#list");
  assert.match(await p.says('.row[data-i="0"]'), /in the chat/);
  await p.next();
  await p.saved();
  assert.match(await p.says("#next"), /Type “done 15a” in the chat$/);
  const { done } = await p.record();
  assert.deepEqual([done.picks, done.inChat], ["12B", "15A"]);
});

// Two copies of the page as two devices that share one record, in frames of a third that has none. Each has its own way of
// saving, and hears of changes a little later. What hangs can land after the page that sent it is gone.
const DEVICES = `if (window.top === window) {
  window.claude = { use: async () => null };
  let kept = null;
  window.devices = [0, 1].map(() => ({ mode: "lands", stuck: [], after: [], hear: () => {}, late: 1 }));
  window.kept = () => kept;
  window.rest = (ms) => new Promise((done) => setTimeout(done, ms));
  window.put = (value) => { kept = JSON.parse(value); for (const d of devices) { const to = d.hear, now = kept; setTimeout(() => to(now), 1); } };
  window.boot = (at) => { const d = devices[at]; d.hear = () => {}; document.getElementById("device" + at)?.remove();
    const f = Object.assign(document.createElement("iframe"), { id: "device" + at, srcdoc: "<!DOCTYPE html>" + document.documentElement.outerHTML.replace(/<iframe[^]*?<\\/iframe>/g, "") }); document.body.append(f); };
} else {
  const d = parent.devices[Number(frameElement.id.at(-1))], wait = window.setTimeout.bind(window);
  // The page's 10 seconds is 20 ms here, and its shorter waits 2.
  window.setTimeout = (run, ms, ...more) => wait(run, ms === 10000 ? 20 : ms >= 300 ? 2 : ms, ...more);
  window.claude = { use: async (name) => name === "db" ? { doc: () => ({
    onSnapshot: (next) => { const tell = (now, waits = false) => next({ exists: now !== null, data: () => now, metadata: { fromCache: false, hasPendingWrites: waits } }); parent.setTimeout(() => { d.hear = tell; tell(parent.kept()); }, d.late); },
    set: async (value) => {
      const how = d.mode, once = d.once && (d.mode = "lands"), now = JSON.stringify(value), { put, rest, kept, setTimeout: later } = parent, hear = d.hear, back = () => hear(kept());
      // As the real one does: a save shows here at once as pending, and a refused one gives way to what's kept, before or after the page hears no.
      later(() => hear(JSON.parse(now), true));
      if (how === "fails") { await rest(1); back(); throw new Error("no"); }
      if (how === "fails, then goes back") { await rest(1); later(back, 1); throw new Error("no"); }
      if (how === "refused, lands later") { d.after.push(() => put(now)); await rest(1); back(); throw new Error("no"); }
      if (how === "hangs") return new Promise((done, fail) => d.stuck.push((lands) => { if (lands) put(now); else back(); lands ? done() : fail(new Error("no")); }));
      if (how === "slow") await rest(6);
      put(now);
      if (how === "lands, says no") throw new Error("no");
    } }) } : null };
}`;

// With one device in use, nothing but its own taps may change its answers either.
const inAnyOrder = (devicesInUse) => async () => {
  for (const seed of [1, 2, 3]) {
    let n = seed * 7919;
    const any = (list) => list[Math.floor(((n = (n * 48271) % 2147483647) / 2147483647) * list.length)],
      steps = [],
      alone = devicesInUse.length === 1,
      p = await open(TRIP, { before: DEVICES });
    let own = "";
    await p.js("(async () => { boot(0); boot(1); await rest(60); })()");
    // What each device shows, and what's in the record.
    const look = () =>
      p.js(`(() => ({ record: kept(), devices: [0, 1].map((at) => {
        const page = document.getElementById("device" + at).contentDocument, by = (id) => page.getElementById(id);
        if (page.querySelector("h1").textContent !== "Your answers") by("list").click();
        return { saved: by("next").textContent.startsWith("Saved"), shown: by("text").hidden ? "" : by("text").textContent, words: by("said").textContent };
      }) }))()`);
    const picked = (record) =>
      read(TRIP)
        .questions.filter((q) => record?.p[q.key])
        .map((q) => `${q.id}${record.p[q.key].toUpperCase()}${record.w[q.key] ? ` (${record.w[q.key]})` : ""}`)
        .join(" ");
    const check = async (when) => {
      const { record, devices } = await look(),
        told = `${when}, seed ${seed}: ${steps.join(", ")}`,
        stands = record?.done?.picks ?? null;
      if (alone) assert.equal(devices[0].shown, own, `an answer changed by itself, ${told}`);
      devices.forEach(({ saved, shown, words }, at) => {
        if (saved) assert.equal(stands, shown, `device ${at} says Saved for what isn't there, ${told}`);
        if (stands !== null && shown !== "" && stands !== shown)
          assert.notEqual(words, "", `device ${at} has no word of an old Done, ${told}`);
        if (when === "later" && !/^(Couldn't|Your answers still|Still)/.test(words))
          assert.equal(shown, picked(record), `device ${at} shows what isn't saved and doesn't say so, ${told}`);
      });
    };
    for (let i = 0; i < 40; i++) {
      const at = any(devicesInUse),
        step = any(["pick", "pick", "pick", "note", "note", "done", "done", "done", "land", "land", "gap", "reload"]),
        row = any([0, 1, 2]),
        letter = any(["a", "b"]);
      const mode = any([
        "lands",
        "lands",
        "slow",
        "fails",
        "fails, then goes back",
        "refused, lands later",
        "hangs",
        "lands, says no",
      ]);
      const once = any([true, false]);
      steps.push([at, step, row, letter, mode, once ? "once" : "on"].join(" "));
      // What it shows right at the tap, before any save has had time to go wrong.
      const tapped = await p.js(`(async () => {
        const d = devices[${at}], page = document.getElementById("device${at}").contentDocument, find = (what) => page.querySelector(what);
        const list = () => { if (find("h1").textContent !== "Your answers") find("#list").click(); }, go = () => { list(); find('.row[data-i="${row}"]').click(); };
        // How this step's saves go, and whether only the first does.
        d.mode = "${mode}"; d.once = ${once};
        if ("${step}" === "pick") { go(); find("[data-l=${letter}] .head").click(); }
        if ("${step}" === "note") { go(); const n = find("#note"); if (n) { n.focus(); n.value = "note ${i}"; n.dispatchEvent(new Event("input", { bubbles: true })); } }
        if ("${step}" === "done") { list(); find("#next").click(); }
        if ("${step}" === "land") { for (const land of [...d.after.splice(0), ...d.stuck.splice(0)]) land(${row > 0}); }
        if ("${step}" === "gap") d.hear(kept());
        if ("${step}" === "reload") { d.late = ${letter === "a" ? 1 : 12}; if (${alone}) { d.after = []; d.stuck = []; } boot(${at}); }
        const show = () => { list(); return find("#text").hidden ? "" : find("#text").textContent; }, now = ${alone && ["pick", "note"].includes(step)} ? show() : null;
        await rest(${step === "reload" ? 40 : 10}); return now;
      })()`);
      await p.until(
        'Boolean(document.getElementById("device0").contentDocument.querySelector("h1") && document.getElementById("device1").contentDocument.querySelector("h1"))',
      );
      if (alone && step === "reload") own = (await look()).devices[0].shown;
      own = tapped ?? own;
      if (any([true, false])) await check("soon");
      await p.js("rest(30)");
      if (any([true, false])) await check("later");
    }
    // Once the connection is good and each device has had one more change, both show what the record holds.
    await p.js(
      "(async () => { for (const d of devices) { d.mode = 'lands'; for (const land of [...d.after.splice(0), ...d.stuck.splice(0)]) land(true); } await rest(40); })()",
    );
    for (const at of [0, 1])
      await p.js(
        `(async () => { const page = document.getElementById("device${at}").contentDocument; if (page.querySelector("h1").textContent !== "Your answers") page.getElementById("list").click(); page.querySelector('.row[data-i="${at}"]').click(); page.querySelector(".opt:not(.picked) .head").click(); await rest(40); })()`,
      );
    const { record, devices } = await look();
    for (const { shown } of devices)
      assert.equal(shown, picked(record), `the end of seed ${seed}: ${steps.join(", ")}`);
    assert.deepEqual(p.errors, []);
    p.cdp.close();
  }
};
test(
  "two devices, bad saves and reloads in any order: Saved is true, an old Done has a warning, and nothing picked is lost",
  inAnyOrder([0, 1]),
);
test("one device, bad saves and reloads in any order: its answers change only by its own taps", inAnyOrder([0]));

test("a letter changed on another device shows while its note is being typed, and is still told after more typing", async () => {
  const [one] = read(TRIP).questions,
    p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.js('document.getElementById("note").focus()');
  await p.type("window");
  await p.until("window.kept?.w && Object.keys(window.kept.w).length === 1");
  await p.js(`elsewhere(${JSON.stringify({ p: { [one.key]: "b" }, w: { [one.key]: "window" } })})`);
  assert.equal(await p.js('document.querySelector(".opt.picked").dataset.l'), "b");
  assert.equal(await p.js("document.activeElement.id"), "note");
  await p.js("document.activeElement.blur()");
  await p.until('Boolean(document.querySelector(".opt.picked #note"))');
  await p.type("window seat");
  await p.press("#list");
  assert.deepEqual(
    [await p.says("#text"), await p.says("#said")],
    ["12B (window seat)", "Your answers changed on another device."],
  );
});

test("a refused save that lands after a newer one is written over again, and the page keeps its picks", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.saved();
  await p.js("window.old = kept; elsewhere(old)");
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.press("#list");
  await p.next();
  await p.saved();
  await p.js("elsewhere(kept); window.kept = old; elsewhere(old)");
  await p.until('kept.done?.picks === "12B"');
  await p.saved();
  assert.equal(await p.says("#text"), "12B");
});

test("an update that hands over its picks after the record arrived doesn't cover the record", async () => {
  const [one] = read(TRIP).questions,
    p = await open(TRIP, {
      before: `${LATE({ p: { [one.key]: "b" }, w: {} })}; window.claude.hot = { snapshot: () => {}, ready: (run) => { window.handOver = run; } }; const waits = setInterval(() => { if (window.arrive) { clearInterval(waits); window.arrive(); } }, 5)`,
    });
  await p.js(`handOver(${JSON.stringify({ i: 0, p: { [one.key]: "a" }, w: {}, mine: [] })})`);
  await p.press("#list");
  assert.equal(await p.says("#text"), "12B");
});

test("a refused save that lands right behind a newer one is written over too, though only it was heard", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive(); window.failing = true");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.until('document.getElementById("next").textContent === "Try again"');
  await p.js("window.old = tried.at(-1); window.failing = false");
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.press("#list");
  await p.next();
  await p.saved();
  await p.js("window.kept = old; elsewhere(old)");
  await p.until('kept.done?.picks === "12B"');
  await p.saved();
  // One that's told late every time isn't chased without end.
  await p.js("window.tried = []; elsewhere(old); elsewhere(old)");
  await p.js("new Promise((done) => setTimeout(done, 300))");
  assert.ok((await p.js("tried.length")) <= 1);
});

test("while a note is typed after Done, a save that fails says so above the keyboard", async () => {
  for (const phone of PHONES.filter((x) => !x.desktop)) {
    const p = await open(TRIP, { phone });
    await p.pick("a");
    await p.press("#list");
    await p.next();
    await p.saved();
    await p.press('.row[data-i="0"]');
    await p.js("window.failing = true");
    await p.js('document.getElementById("note").focus()');
    await p.type("only the slow one");
    await p.until('document.getElementById("unsaved").textContent !== ""');
    await p.js("new Promise((done) => setTimeout(done, 600))"); // The page scrolls to the note.
    const { top, bottom, keys } = await p.js(
      `(() => { const r = document.getElementById("unsaved").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, keys: innerHeight - ${phone.keys} }; })()`,
    );
    assert.ok(bottom > top && top >= 0 && bottom <= keys, `${phone.name}: ${JSON.stringify({ top, bottom, keys })}`);
    assert.equal(await p.says("#unsaved"), "Not saved, so don't type “done” yet.");
    // Going back into a long note shows it too, before anything is typed.
    await p.type("a longer note that goes on and on ".repeat(6));
    await p.js('document.getElementById("note").blur()');
    await p.until('!document.documentElement.classList.contains("typing")');
    await p.js(
      'document.getElementById("main").scrollTop = 0; document.getElementById("note").focus({ preventScroll: true })',
    );
    await p.js("new Promise((done) => setTimeout(done, 900))");
    const back = await p.js('document.getElementById("unsaved").getBoundingClientRect().bottom');
    assert.ok(back <= keys, `${phone.name}: ${back} is under the keyboard at ${keys}`);
  }
});

test("a copy that's refused after a failed save still says not to type done", async () => {
  const p = await open(TRIP, { before: 'window.refuse = "both"; window.failing = true' });
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.until('document.getElementById("next").textContent === "Try again"');
  await p.press("#copy");
  await p.until('document.getElementById("said").textContent.startsWith("Couldn\'t copy")');
  assert.match(await p.says("#said"), /Don't type “done”, since your answers aren't saved\.$/);
});

test("a page whose round is replaced while it waits to try again doesn't, and this round isn't taken over by an older one", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive(); window.failing = true");
  await p.pick("a");
  await p.until("window.tried?.length === 1");
  await p.js(`window.failing = false; elsewhere(${JSON.stringify({ round: "~ newer", p: { other: "b" }, w: {} })})`);
  await p.js("new Promise((done) => setTimeout(done, 1000))");
  assert.equal(await p.js("tried.length"), 1);

  const q = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await q.until("Boolean(window.arrive)");
  await q.js("arrive()");
  await q.pick("a");
  await q.type("window seat");
  await q.press("#list");
  await q.next();
  await q.saved();
  await q.js(
    `window.kept = null; elsewhere(${JSON.stringify({ round: "! older", p: { other: "a" }, w: {}, done: { round: "! older", at: "x", picks: "7A" } })})`,
  );
  await q.until("window.kept !== null");
  await q.saved();
  assert.equal(await q.js("kept.done.picks"), "12A (window seat)");
});

test("an update that hands over a pick made after Done takes that Done back", async () => {
  const [one] = read(TRIP).questions,
    old = { p: { [one.key]: "a" }, w: {}, done: { round: "this round", at: "2026-12-31T07:00:00.000Z", picks: "12A" } };
  const p = await open(TRIP, {
    before: `${LATE(old)}; window.claude.hot = { snapshot: () => {}, ready: (run) => { window.handOver = run; } }; const waits = setInterval(() => { if (window.arrive) { clearInterval(waits); window.arrive(); } }, 5)`,
  });
  await p.js(`handOver(${JSON.stringify({ i: 0, p: { [one.key]: "b" }, w: {}, mine: [`p${one.key}`] })})`);
  await p.until("window.kept !== null");
  assert.equal(await p.js("kept.done ?? null"), null);
  await p.press("#list");
  assert.equal(await p.says("#next"), "Done");
});

test("a page from the round before never writes over this one", async () => {
  const p = await open(TRIP, { before: `${LATE({ p: {}, w: {} })}; window.failing = true` });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.until('document.getElementById("next").textContent === "Try again"');
  await p.js(
    `window.failing = false; elsewhere(${JSON.stringify({ round: "~ a newer round", p: { other: "b" }, w: {} })})`,
  );
  assert.equal(
    await p.says("#said"),
    "This page has been replaced, so don't type “done”. Open it again for the newest questions.",
  );
  await p.js("new Promise((done) => setTimeout(done, 900))");
  assert.equal(await p.js("window.kept"), null);
});

test("a page that can't hear the record any more asks for it again once, then saves nothing over it", async () => {
  const p = await open(TRIP, { before: `${LATE({ p: {}, w: {} })};${SOON}` });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.js("window.arrive = null; unread()");
  await p.pick("a");
  await p.until("Boolean(window.arrive)");
  assert.equal(await p.js("window.kept"), null, "it waits to hear what's there");
  await p.js("arrive()");
  await p.until("window.kept !== null");
  await p.js("window.kept = null; unread()");
  await p.press("#list");
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.press("#list");
  await p.until('document.getElementById("said").textContent.startsWith("Couldn")');
  assert.equal(await p.js("window.kept"), null);
});

test("Done pressed again while an old one may stand keeps saying not to type done", async () => {
  const p = await open(TRIP);
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.saved();
  await p.js("window.hanging = true");
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.until('document.getElementById("said").textContent.startsWith("Still saving")');
  await p.press("#list");
  await p.next();
  assert.match(await p.says("#said"), /^Still saving, so don't type “done” yet\./);
  await p.js("window.hanging = false; window.land()");
  await p.saved();
  assert.deepEqual([await p.says("#said"), (await p.record()).done.picks], ["", "12B"]);
});

test("what another device saves while a note is being typed isn't written over", async () => {
  const [one, two] = read(TRIP).questions;
  const p = await open(TRIP, { before: LATE({ p: { [one.key]: "a" }, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.press("#strip button");
  await p.js('document.getElementById("note").focus()');
  await p.js(`elsewhere(${JSON.stringify({ p: { [one.key]: "a", [two.key]: "b" }, w: {} })})`);
  await p.type("early");
  await p.until("window.kept !== null");
  assert.deepEqual(await p.js("({ p: kept.p, w: kept.w })"), {
    p: { [one.key]: "a", [two.key]: "b" },
    w: { [one.key]: "early" },
  });
});

test("a newer Done from another device isn't replaced by this one's when its save is refused", async () => {
  const [one] = read(TRIP).questions,
    done = { round: "this round", at: "2026-12-31T07:00:00.000Z", picks: "12B" };
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.press("#list");
  await p.js("window.hanging = true");
  await p.next();
  await p.js(`elsewhere(${JSON.stringify({ p: { [one.key]: "b" }, w: {}, done })})`);
  await p.js("window.hanging = false; window.kept = null; refuseSave()");
  await p.saved();
  assert.deepEqual([await p.says("#text"), await p.says("#said")], ["12B", "Your answers changed on another device."]);
  const kept = await p.js("window.kept");
  if (kept) assert.deepEqual(kept.done, done);
});

test("what comes in while a save is out is kept, and an echo of an older save undoes nothing", async () => {
  const [one, two] = read(TRIP).questions;
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.js("window.hanging = true");
  await p.pick("a");
  await p.until("Boolean(window.landSave)");
  await p.js(`elsewhere(${JSON.stringify({ p: { [two.key]: "b" }, w: {} })})`);
  await p.js("window.hanging = false; landSave()");
  await p.until("tried.length === 2");
  assert.deepEqual(await p.js("kept.p"), { [one.key]: "a", [two.key]: "b" });
  await p.js("elsewhere(tried[0])");
  await p.press("#list");
  assert.equal(await p.says("#text"), "12A 13B");
});

test("a save that landed but said it didn't counts once the record shows it, and one refused late isn't sent again", async () => {
  const p = await open(TRIP, { before: `${LATE({ p: {}, w: {} })};${SOON}` });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.until("window.kept !== null");
  await p.press("#list");
  await p.js("window.tried = []; window.hanging = true");
  await p.next();
  await p.until('document.getElementById("said").textContent.startsWith("Your answers still")');
  await p.js("window.hanging = false; refuseSave()");
  await p.until('document.getElementById("next").textContent === "Try again"');
  await p.js("new Promise((done) => setTimeout(done, 900))"); // Longer than the page waits before a second try.
  assert.equal(await p.js("tried.length"), 1);
  await p.js("window.failing = true; elsewhere(tried[0])");
  await p.saved();
  assert.equal(await p.says("#said"), "");
});

test("Done pressed on another device for the same picks shows as Saved here", async () => {
  const [one] = read(TRIP).questions;
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.until("window.kept !== null");
  await p.js(
    `elsewhere(${JSON.stringify({ p: { [one.key]: "a" }, w: {}, done: { round: "this round", at: "2026-12-31T07:00:00.000Z", picks: "12A" } })})`,
  );
  await p.press("#list");
  await p.saved();
});

test("a page updated in place brings along only what it hadn't saved", async () => {
  const [one, two] = read(TRIP).questions,
    now = { p: { [one.key]: "b", [two.key]: "b" }, w: {} };
  for (const [mine, shows] of [
    [undefined, "12B 13B"],
    [[`p${one.key}`], "12A 13B"],
  ]) {
    const p = await open(TRIP, {
      before: `${LATE(now)}; window.claude.hot = { snapshot: () => {}, data: ${JSON.stringify({ i: 0, p: { [one.key]: "a" }, w: {}, mine })} }`,
    });
    await p.until("Boolean(window.arrive)");
    await p.js("arrive()");
    await p.press("#list");
    assert.equal(await p.says("#text"), shows);
    assert.equal(await p.js("window.kept !== null"), Boolean(mine), "it writes only what's its own");
  }
});

test("one question is finished from where it's asked", async () => {
  const p = await open(TRIP.slice(0, TRIP.indexOf("## 13")));
  const fill = () =>
    p.js(`(async () => {
    const button = document.getElementById("next");
    await Promise.all(button.getAnimations().map(a => a.finished));
    return getComputedStyle(button).backgroundColor;
  })()`);
  assert.equal(await p.js('document.getElementById("next").disabled'), true);
  const disabled = await fill();
  await p.pick("b");
  assert.notEqual(await fill(), disabled, "Done looks ready only after a pick");
  assert.equal(await p.copy(), "12B");
  await p.next();
  await p.saved();
  assert.equal((await p.record()).done.picks, "12B");
});

test("the try says when a picture doesn't open, and passes twenty questions", async () => {
  const twenty = {
    round: "r",
    ...read(
      Array.from(
        { length: 20 },
        (_, i) =>
          `## ${i + 90}. Question ${i} with averyveryverylongunbrokenwordthathasnowheretowrapatall/in/it?\n\n- **a. Yes.** Recommended: why.\n- **b. No.**`,
      ).join("\n\n"),
    ),
  };
  const file = path.join(home, "try.html");
  fs.writeFileSync(file, htmlFor(twenty));
  assert.deepEqual(await tryPage(browser, file, twenty), []);
  const bad = read("## 3. Which?\n\n![Gone](broken.svg)\n\n- **a. One.**\n- **b. Two.**");
  fs.writeFileSync(file, htmlFor(bad));
  assert.match(
    (await tryPage(browser, file, bad, [PHONES[0]])).join("\n"),
    /3 on a large iPhone: has a picture that doesn't open/,
  );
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
    `attach: ${out} as index.html\ntitle: Phone picks\nupdate: https://example.com/page\nread: once “done” is typed in the chat, get_artifact on that address gives the slug db_get needs for picks/now, and done.round there has to be ${made.round}\nlink: **[Answer 3 questions (about a minute)](https://example.com/page)**`,
  );
  assert.match(fs.readFileSync(out, "utf8"), new RegExp(`"round":"${made.round}"`));
  // Every phone was tried just above, and doing it again came close to this test's minute on GitHub's Windows.
  const again = await phonePicks(doc, { docs, folder, phones: [PHONES[0]] });
  assert.notEqual(again.round, made.round, "the same doc sent twice is two rounds");
});
