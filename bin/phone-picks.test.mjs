import assert from "node:assert/strict";
import { LATE, open, read, SOON, test, TRIP } from "./phone-picks.fixture.mjs";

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
  // One that's told late every time isn't chased without end: each time it's heard is answered once.
  await p.js("window.tried = []; elsewhere(old); elsewhere(old)");
  await p.js("new Promise((done) => setTimeout(done, 300))");
  assert.ok((await p.js("tried.length")) <= 2);
});

test("a refused save that lands right over a newer one is found by reading back, before it ever says Saved", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive(); window.failing = true");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.until('document.getElementById("next").textContent === "Try again"');
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.press("#list");
  // Nothing is ever told here, so only the page's own look can find it. Each time it says Saved, what stands then is noted.
  await p.js(`window.old = tried.at(-1); window.failing = false; window.said = [];
    window.landsAfter = () => { window.landsAfter = null; window.kept = old; };
    new MutationObserver(() => { if (document.getElementById("next").textContent.startsWith("Saved")) said.push(kept.done?.picks); }).observe(document.getElementById("next"), { childList: true, subtree: true, characterData: true })`);
  await p.next();
  await p.saved();
  assert.deepEqual([...new Set(await p.js("said"))], ["12B"]);
});

test("after a refused save nothing goes over a record that can't be read, and it doesn't say Saved", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive(); window.failing = true");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.until('document.getElementById("next").textContent === "Try again"');
  await p.js("window.failing = false; window.unreadable = true");
  await p.next();
  await p.js("new Promise((done) => setTimeout(done, 900))");
  assert.deepEqual([await p.says("#next"), await p.js("window.kept")], ["Try again", null]);
  await p.js("window.unreadable = false");
  await p.next();
  await p.saved();
});

test("an older change to an answer never wins over a newer one, whichever save lands last", async () => {
  const [one, two] = read(TRIP).questions,
    p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.until("window.kept !== null");
  const e = { [`p${one.key}`]: [1, "other"], [`p${two.key}`]: [1, "other"] };
  await p.js(
    `window.tried = []; elsewhere(${JSON.stringify({ round: "this round", p: { [one.key]: "b", [two.key]: "b" }, w: {}, e })})`,
  );
  await p.until("tried.length === 1");
  assert.deepEqual(await p.js("kept.p"), { [one.key]: "a", [two.key]: "b" });
  // The other device ends up with the same, so what it saves is this, and nobody saves again.
  await p.js("elsewhere(kept); elsewhere(kept); new Promise((done) => setTimeout(done, 700))");
  assert.equal(await p.js("tried.length"), 1);
});

const WATCHES_SAVED =
  'window.said = []; new MutationObserver(() => { if (document.getElementById("next").textContent.startsWith("Saved")) said.push(kept.done?.picks); }).observe(document.getElementById("next"), { childList: true, subtree: true, characterData: true });';
const AT = (ms) => [Date.now() + ms, "other"];

test("a refused save told of while the record is read back isn't covered by that older read", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive(); window.failing = true");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.until('document.getElementById("next").textContent === "Try again"');
  await p.js("window.old = tried.at(-1)");
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.press("#list");
  await p.until('document.getElementById("next").textContent === "Try again"');
  await p.js(
    `window.failing = false; window.landsAfter = () => { window.landsAfter = null; window.holding = true; }; ${WATCHES_SAVED}`,
  );
  await p.next();
  await p.until("Boolean(window.letRead) && kept?.done?.picks === '12B'");
  await p.js("window.holding = false; window.kept = old; elsewhere(old); letRead()");
  await p.saved();
  assert.deepEqual([...new Set(await p.js("said"))], ["12B"]);
});

test("what's picked before the record arrives wins over a device whose clock is ahead", async () => {
  const [one] = read(TRIP).questions,
    at = AT(120_000),
    done = { round: "this round", at: "2026-12-31T07:00:00.000Z", picks: "12B" };
  const p = await open(TRIP, {
    before: LATE({ round: "this round", p: { [one.key]: "b" }, w: {}, done, e: { [`p${one.key}`]: at, done: at } }),
  });
  await p.until("Boolean(window.arrive)");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.js("arrive()");
  await p.until("kept?.done?.picks === '12A'");
  await p.saved();
  assert.equal(await p.says("#text"), "12A");
});

test("an answer handed over by an update that a newer one replaces is said", async () => {
  const [one] = read(TRIP).questions,
    field = `p${one.key}`;
  const p = await open(TRIP, {
    before: `${LATE({ round: "this round", p: { [one.key]: "b" }, w: {}, e: { [field]: AT(120_000) } })}; window.claude.hot = { snapshot: () => {}, data: ${JSON.stringify({ i: 0, p: { [one.key]: "a" }, w: {}, mine: [[field, [5, "before"]]] })} }`,
  });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.press("#list");
  assert.deepEqual([await p.says("#text"), await p.says("#said")], ["12B", "Your answers changed on another device."]);
});

test("an answer from another device heard after Done takes Done back and says so, though it was picked before", async () => {
  const [one] = read(TRIP).questions,
    field = `p${one.key}`;
  const p = await open(TRIP, {
    before: LATE({ round: "this round", p: { [one.key]: "a" }, w: {}, e: { [field]: [5, "other"] } }),
  });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.press("#list");
  await p.next();
  await p.saved();
  await p.js(
    `elsewhere(${JSON.stringify({ round: "this round", p: { [one.key]: "b" }, w: {}, e: { [field]: [9, "other"] } })})`,
  );
  await p.until("!kept.done");
  assert.deepEqual(
    [await p.says("#text"), await p.says("#said"), await p.says("#next")],
    ["12B", "Your answers changed on another device, so check them and press Done again.", "Done"],
  );
});

test("an unsaved answer handed over after the record is in says so too when a newer one stands", async () => {
  const [one] = read(TRIP).questions,
    field = `p${one.key}`;
  const p = await open(TRIP, {
    before: `${LATE({ round: "this round", p: { [one.key]: "b" }, w: {}, e: { [field]: [9, "other"] } })}; window.claude.hot = { snapshot: () => {}, ready: (run) => { window.handOver = run; } }; const waits = setInterval(() => { if (window.arrive) { clearInterval(waits); window.arrive(); } }, 5)`,
  });
  await p.js(
    `handOver(${JSON.stringify({ i: 0, p: { [one.key]: "a" }, w: {}, unsaved: true, mine: [[field, [5, "before"]]] })})`,
  );
  await p.press("#list");
  assert.deepEqual([await p.says("#text"), await p.says("#said")], ["12B", "Your answers changed on another device."]);
});

test("of two answers without a time, from before they had one, the record's stands", async () => {
  const [one] = read(TRIP).questions,
    was = { round: "this round", p: { [one.key]: "a" }, w: {}, e: {} };
  const p = await open(TRIP, { before: LATE(was) });
  await p.until("Boolean(window.arrive)");
  await p.js(`arrive(); elsewhere(${JSON.stringify({ ...was, p: { [one.key]: "b" } })})`);
  await p.press("#list");
  assert.equal(await p.says("#text"), "12B");
});

test("a Done handed over before it was saved is saved by the updated page", async () => {
  const p = await open(TRIP, {
    before: `${LATE({ p: {}, w: {} })}; window.claude.hot = { snapshot: (run) => { window.snap = run; } }`,
  });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.until("window.kept !== null");
  await p.press("#list");
  await p.js("window.hanging = true");
  await p.next();
  const handed = await p.js("JSON.parse(JSON.stringify(snap()))"),
    old = await p.js("kept");
  const q = await open(TRIP, {
    before: `${LATE(old)}; window.claude.hot = { snapshot: () => {}, data: ${JSON.stringify(handed)} }`,
  });
  await q.until("Boolean(window.arrive)");
  await q.js("arrive()");
  await q.until("kept?.done?.picks === '12A'");
  await q.press("#list");
  await q.saved();
});

test("a save that another one replaced before it was answered is sent again", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive(); window.hanging = true");
  await p.pick("a");
  await p.until("Boolean(window.landSave)");
  await p.js(`window.hanging = false; elsewhere({ p: {}, w: {} });
    window.landsAfter = () => { window.landsAfter = null; window.kept = { p: {}, w: {} }; }; landSave()`);
  await p.until("Object.values(kept?.p ?? {}).join() === 'a'");
});

test("a Done taken back stays so on a device whose clock is behind, also with the same answers again", async () => {
  const [one] = read(TRIP).questions,
    at = AT(120_000),
    done = { round: "this round", at: "2026-12-31T07:00:00.000Z", picks: "12A" },
    was = { round: "this round", p: { [one.key]: "a" }, w: {}, done, e: { [`p${one.key}`]: at, done: at } };
  const p = await open(TRIP, { before: LATE(was) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.press("#list");
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.pick("a");
  await p.until("Object.values(kept?.p ?? {}).join() === 'a'");
  await p.js(`window.kept = null; elsewhere(${JSON.stringify(was)})`);
  await p.until("window.kept !== null");
  assert.equal(await p.js("kept.done ?? null"), null);
  await p.press("#list");
  assert.equal(await p.says("#next"), "Done");
});

test("typing while a save is out saves once after a pause, not at each letter", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive(); window.hanging = true");
  await p.pick("a");
  await p.until("Boolean(window.landSave)");
  const [tried, words] = await p.js(`(async () => {
    const n = document.getElementById("note"), rest = (ms) => new Promise((done) => setTimeout(done, ms));
    n.value = "w"; n.dispatchEvent(new Event("input", { bubbles: true }));
    window.hanging = false; landSave(); await rest(100);
    return [window.tried.length, document.getElementById("said").textContent];
  })()`);
  assert.deepEqual([tried, words], [1, ""]);
  await p.until("tried.length === 2");
});

test("an update hands over what was saved too, so a refused save that lands during it undoes nothing", async () => {
  const p = await open(TRIP, {
    before: `${LATE({ p: {}, w: {} })}; window.claude.hot = { snapshot: (run) => { window.snap = run; } }`,
  });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.saved();
  const old = await p.js("kept");
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.until("!kept.done");
  const handed = await p.js("JSON.parse(JSON.stringify(snap()))");
  const q = await open(TRIP, {
    before: `${LATE(old)}; window.claude.hot = { snapshot: () => {}, data: ${JSON.stringify(handed)} }`,
  });
  await q.until("Boolean(window.arrive)");
  await q.js("arrive()");
  await q.until("window.kept !== null");
  assert.equal(await q.js("kept.done ?? null"), null);
  await q.press("#list");
  assert.deepEqual([await q.says("#text"), await q.says("#next")], ["12B", "Done"]);
});

test("an old Done that comes back while a note is typed is taken out at once, with a word when that's slow", async () => {
  const p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.pick("a");
  await p.press("#list");
  await p.next();
  await p.saved();
  await p.js("window.old = kept");
  await p.press('.row[data-i="0"]');
  await p.pick("b");
  await p.until("!kept.done");
  await p.js(`(() => { const n = document.getElementById("note"); window.hanging = true; window.tried = [];
    n.value = "w"; n.dispatchEvent(new Event("input", { bubbles: true })); elsewhere(old); window.atOnce = tried.length; })()`);
  assert.equal(await p.js("atOnce"), 1);
  await p.until('document.getElementById("said").textContent.startsWith("Still saving")');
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

test("a save that landed but said it didn't is read before anything is sent again, so what another device did since stays", async () => {
  const [one, two] = read(TRIP).questions,
    p = await open(TRIP, { before: LATE({ p: {}, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive(); window.hanging = true; window.tried = []");
  await p.pick("a");
  await p.until("tried.length === 1");
  // It's in, the other device goes on from there, and only then is this one told that it failed.
  await p.js(`window.hanging = false;
    window.kept = { ...tried[0], p: { ...tried[0].p, [${JSON.stringify(two.key)}]: "b" }, e: { ...tried[0].e, [${JSON.stringify(`p${two.key}`)}]: [Date.now(), "other"] } };
    refuseSave(); new Promise((done) => setTimeout(done, 1500))`);
  assert.deepEqual(await p.js("kept.p"), { [one.key]: "a", [two.key]: "b" });
  assert.equal(await p.js("tried.length"), 1);
});

test("a note typed on two devices at once keeps both, one under the other", async () => {
  const [one] = read(TRIP).questions,
    p = await open(TRIP, { before: LATE({ p: { [one.key]: "a" }, w: {} }) });
  await p.until("Boolean(window.arrive)");
  await p.js("arrive()");
  await p.press("#strip button");
  await p.js('document.getElementById("note").focus()');
  await p.type("from here");
  await p.js(
    `elsewhere(${JSON.stringify({ round: "this round", p: { [one.key]: "a" }, w: { [one.key]: "from there" }, e: { [`w${one.key}`]: AT(60_000) } })})`,
  );
  await p.until("(kept?.w ?? {}) && Object.values(kept?.w ?? {}).join().includes('from here')");
  assert.equal(await p.js(`kept.w[${JSON.stringify(one.key)}]`), "from here\nfrom there");
});
