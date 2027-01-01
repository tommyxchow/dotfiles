import assert from "node:assert/strict";
import { LATE, open, read, SOON, test, TRIP } from "./phone-picks.fixture.mjs";

const FINAL =
  "## 15. Delete the old bookings?\n\nThis can't be undone.\n\n- **a. Delete them.** Recommended: they're over.\n- **b. Keep them.**\n\n";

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
  await p.pick("a");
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

test("words in the doc can't end the page's data early", async () => {
  const p = await open("## 3. Close `</script>`?\n\n- **a. `<!--`.**\n- **b. No.**");
  assert.equal(await p.says("h1"), "3Close </script>?");
});
