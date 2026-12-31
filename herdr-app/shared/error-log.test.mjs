import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { CUT, errorFile, failed, saveErrors, traceOf } = await loadMod("../shared/error-log.js"),
  { panelIn } = await loadMod("../shared/panel-in.js");
const { Motion } = await loadMod("../shared/motion.js");
const { partOf } = await loadMod("../shared/stalls.js");

// The file, as Herdr would keep it: a write goes through only over what was read.
function disk(text = null, state = {}) {
  const at = { text, writes: 0 };
  Object.assign(globalThis.tcErrors, { by: new Map(), saving: null, since: 0 });
  host.reset({
    readTextFile: async () => at.text,
    writeTextFile: async (path, next, was) => {
      assert.equal(was, at.text);
      Object.assign(at, { path, text: next, writes: at.writes + 1 });
    },
    ...state,
  });
  at.all = () =>
    at.text
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  return at;
}
const STACK =
  "    at draw (C:\\Users\\me\\.config\\herdr-app\\mods\\tc-side\\inbox.js?v=7:1971:13)\n    at render (native)\n    at <anonymous> (/Users/me/.config/herdr-app/mods/tc-side/shared/motion.js:120:4)";

test("one line for each error with how often it came, and the count goes on after Herdr starts again", async () => {
  const at = disk();
  await saveErrors();
  assert.equal(at.writes, 0, "nothing went wrong");
  for (const drawing of ["question-41-row", "question-42-row"])
    failed({ panel: "tc-side inbox", drawing, says: "boom", stack: STACK });
  await saveErrors();
  await saveErrors();
  assert.equal(at.writes, 1);
  const [one, ...rest] = at.all();
  assert.equal(rest.length, 0);
  assert.deepEqual(
    [one.count, one.panel, one.says, one.drawing, one.trace],
    [
      2,
      "tc-side inbox",
      "boom",
      "question",
      ["draw (mods/tc-side/inbox.js:1971)", "<anonymous> (mods/tc-side/shared/motion.js:120)"],
    ],
  );
  const again = disk(at.text);
  failed({ panel: "tc-side inbox", drawing: "question", says: "boom", stack: STACK });
  await saveErrors();
  assert.deepEqual([again.all()[0].count, again.all()[0].first], [3, one.first]);
});

test("each error's line has how many came on each day, which begins at 5am, for two weeks", async () => {
  const at = disk(),
    on = (day, hour) => new Date(2026, 11, day, hour).getTime(),
    boom = (when) => failed({ panel: "tc-docs", says: "boom" }, when);
  for (const when of [on(6, 23), on(7, 4), on(7, 5)]) boom(when);
  await saveErrors(on(7, 5));
  assert.deepEqual(at.all()[0].days, { "2026-12-06": 2, "2026-12-07": 1 });
  boom(on(7, 6));
  await saveErrors(on(7, 6));
  const [{ days, counted, first }] = at.all();
  assert.deepEqual([days, counted], [{ "2026-12-06": 2, "2026-12-07": 2 }, first]);
  boom(on(24, 6));
  await saveErrors(on(24, 6));
  assert.deepEqual([at.all()[0].days, at.all()[0].count], [{ "2026-12-24": 1 }, 5]);
  // A line from before days were counted says since when they are.
  const { days: _, counted: __, ...old } = at.all()[0];
  const later = disk(JSON.stringify(old));
  boom(on(24, 9));
  await saveErrors(on(24, 9));
  const [one] = later.all();
  assert.deepEqual([one.count, one.days, one.counted], [6, { "2026-12-24": 1 }, new Date(on(24, 9)).toISOString()]);
});

test("a panel's cut-off draws are one line, wherever each of them was", async () => {
  const at = disk();
  for (const drawing of ["older-docs", "needs-open", null]) failed({ panel: "tc-side", drawing, says: CUT });
  await saveErrors();
  assert.deepEqual(
    at.all().map(({ count, drawing }) => [count, drawing]),
    [[3, ""]],
  );
});

test("a cut-off draw says what was open, the newest few of them with their times", async () => {
  const at = disk(),
    motion = new Motion();
  for (let i = 0; i < 12; i++) {
    Object.assign(motion, { whole: false, told: false, shows: () => `a doc of ${i} parts` });
    motion.wasCut();
  }
  await saveErrors();
  const [one, ...more] = at.all();
  assert.deepEqual([more.length, one.count, one.trace.length], [0, 12, 8]);
  assert.match(one.trace[0], /^a doc of 11 parts \(20.+Z\)$/);
  Object.assign(motion, {
    whole: false,
    told: false,
    shows: () => {
      throw new Error("half drawn");
    },
  });
  motion.wasCut();
  await saveErrors();
  assert.equal(at.all()[0].count, 13);
});

test("each part of a panel that's cut off has its own line, so HQ hears of a second one the same day", async () => {
  const at = disk(),
    cuts = (id) => {
      const motion = Object.assign(new Motion(), { own: id && { id }, whole: false, told: false });
      motion.wasCut();
    };
  for (const id of ["asked", "asked", "today", null]) cuts(id);
  await saveErrors();
  const lines = at.all().filter(({ says }) => says === CUT);
  // The newest is first, and which that is depends on whether the clock ticked in between.
  assert.deepEqual(Object.fromEntries(lines.map(({ panel, count }) => [panel.split(" ").at(-1), count])), {
    asked: 2,
    today: 1,
    [panelIn("")]: 1,
  });
  assert.equal(new Set(lines.map(({ key }) => key)).size, 3);
});

test("a cut-off draw says which of its named parts it was in, and a view of the hills which of them it is", async () => {
  const at = disk(),
    cx = { notify() {}, timer: { after() {} } },
    lists = new Motion(),
    crew = Object.assign(new Motion(), { own: { id: "hills-people" } }),
    doc = Object.assign(new Motion(), { own: { id: "doc-secret-plan.md" } }),
    says = () => Object.fromEntries(at.all().map(({ panel, trace }) => [panel.split(" ").at(-1), trace[0] ?? ""]));
  lists.drawing(cx, () => partOf("tc-side lists", "what's new", () => "rows"));
  crew.drawing(cx, () => "people");
  // Looked at only once others have drawn.
  for (const motion of [lists, crew, doc]) Object.assign(motion, { whole: false, told: false });
  for (const motion of [lists, crew, doc]) motion.wasCut();
  await saveErrors();
  assert.match(says()[panelIn("")], /^after what's new \d+ms/);
  assert.match(says().hills, /^hills-people/);
  assert.doesNotMatch(JSON.stringify(at.all()), /secret/);
});

test("what another window wrote stays, and so does what's there when a read or a write fails, or a reload strands one", async () => {
  const at = disk(),
    boom = (says) => failed({ panel: "tc-docs", drawing: "needs", says }),
    counts = () => Object.fromEntries(at.all().map(({ says, count }) => [says, count]));
  boom("ours");
  await saveErrors();
  at.text += `${JSON.stringify({ ...at.all()[0], key: "theirs", says: "theirs", count: 9 })}\n`;
  boom("ours");
  await saveErrors();
  assert.deepEqual(counts(), { ours: 2, theirs: 9 });
  const { readTextFile } = host.state;
  host.state.readTextFile = async () => {
    throw new Error("locked");
  };
  boom("ours");
  await saveErrors();
  assert.deepEqual(counts(), { ours: 2, theirs: 9 });
  host.state.readTextFile = () => new Promise(() => {});
  saveErrors(); // Never ends.
  boom("ours");
  host.state.readTextFile = readTextFile;
  await saveErrors();
  assert.deepEqual(counts(), { ours: 2, theirs: 9 }, "it may still be at it");
  await saveErrors(Date.now() + 11_000);
  assert.deepEqual(counts(), { ours: 4, theirs: 9 });
});

test("it stays small: fifty errors, and none older than two weeks", async () => {
  const now = Date.now(),
    old = { key: "old", last: new Date(now - 15 * 86_400_000).toISOString(), first: "", count: 1, trace: [] },
    at = disk(`${JSON.stringify(old)}\nnot json\n`);
  for (let i = 0; i < 60; i++) failed({ panel: `tc-${i}`, drawing: "row", says: "boom" }, now + i);
  await saveErrors(now);
  assert.equal(at.all().length, 50);
  assert.equal(at.all()[0].panel, "tc-59", "the newest are kept");
  assert.ok(!at.text.includes('"old"'));
});

test("it never has what a doc or a chat says", async () => {
  const at = disk();
  failed({
    panel: "tc-docs",
    drawing: "doc-C:/Users/me/docs/pay rise/plan.md",
    says: `unexpected token 'raise' in "Ask Sam for a raise"`,
  });
  failed({ panel: "tc-docs", drawing: "folder-pay-rise", says: "null" });
  failed({ panel: "tc-docs", drawing: "asked-7", says: "cannot read property 'title' of undefined" });
  await saveErrors();
  assert.ok(!/raise|rise|Sam/.test(at.text), at.text);
  assert.ok(at.text.includes("property 'title'"));
});

test("only the real window writes the file HQ reads", () => {
  disk(null, { home: "C:\\Users\\me", appHome: "C:\\Users\\me\\.config\\herdr-app" });
  assert.equal(errorFile(), "C:/Users/me/.local/state/herdr-errors.jsonl");
  disk(null, { home: "/Users/me", appHome: "/tmp/try/app" });
  assert.equal(errorFile(), "/tmp/try/app/herdr-errors.jsonl");
});

test("a panel's draw that throws is logged as Herdr shows its bar, and one that's cut off at the next look", async () => {
  const at = disk(null, { props: { part: "inbox" } }),
    motion = new Motion(),
    waits = [],
    cx = { notify() {}, spawn() {}, timer: { after: (_ms, fn) => waits.push(fn) } };
  assert.throws(() => motion.drawing(cx, () => (motion.hovering("card-3"), null.title)));
  await saveErrors();
  assert.deepEqual([at.all()[0].drawing, at.all()[0].count], ["card", 1]);
  assert.match(at.all()[0].panel, /inbox$/);
  // Nothing of ours runs in a draw that's cut off, so it leaves things as they are halfway.
  Object.assign(motion, { whole: false, told: false, last: "question-41" });
  waits.shift()(cx);
  motion.drawing(cx, () => "page");
  await saveErrors();
  const cut = at.all().find(({ says }) => says === CUT);
  assert.deepEqual([cut.drawing, cut.count], ["question", 1], "once, though both the look and the next draw see it");
});

test("the panel is the one whose folder the file was loaded from", () => {
  assert.equal(panelIn(STACK), "tc-side");
  assert.equal(panelIn("at x (C:/dotfiles/herdr-app/shared/motion.js:1:1)"), "?");
  assert.deepEqual(traceOf(undefined), []);
});
