// What film.mjs films, and what jumps.mjs says of a film whose presses are known.
import { test } from "node:test";
import assert from "node:assert/strict";
import { agreed, filmAll, filmedCount, pressSheet, report, touched } from "./film.mjs";
import { faultSays, pathsOf, wobbles } from "./jumps.mjs";
import { CONTROLS, MOVES, SCENES, STILL, callsIn, controlsIn } from "./parts/moves.js";

const root = new URL(".", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"),
  calls = callsIn(root);

test("everything that moves has a line in parts/moves.js, or one in STILL that says why it isn't filmed", () => {
  const has = new Set([...MOVES.flatMap(({ moves }) => moves), ...Object.keys(STILL)]);
  assert.deepEqual(
    [...calls.keys()].filter((call) => !has.has(call)),
    [],
    "add a line to MOVES that presses it",
  );
  assert.deepEqual(
    [...has].filter((call) => !calls.has(call)),
    [],
    "these are gone from the code, so take them out",
  );
  for (const [call, why] of Object.entries(STILL))
    assert.ok(why.length > 8 && !MOVES.some(({ moves }) => moves.includes(call)), call);
});

// "Nothing that stays on screen moves by itself" holds only for what's pressed and looked at, and a list that opened with no motion was one nobody pressed.
test("what folds or picks a view has a line that presses it, and what folds goes by the shared fold", () => {
  const controls = [...controlsIn(root).keys()];
  assert.ok(controls.length > 20);
  assert.deepEqual(
    controls.filter((one) => !CONTROLS[one]),
    [],
    "add it to CONTROLS in parts/moves.js, with the line that presses it",
  );
  assert.deepEqual(
    Object.keys(CONTROLS).filter((one) => !controls.includes(one)),
    [],
    "these are gone from the code, so take them out",
  );
  for (const [one, says] of Object.entries(CONTROLS)) {
    if (says.includes(" ")) continue; // Why nothing presses it.
    const line = MOVES.find(({ name }) => name === says);
    assert.ok(line, `${one}: no line is called ${says}`);
    if (one.includes(" foldArrow "))
      assert.ok(
        line.moves.some((move) => move.includes(" fold ")),
        one,
      );
  }
});

test("each line has a name of its own and a scene there is", () => {
  assert.equal(new Set(MOVES.map(({ name }) => name)).size, MOVES.length);
  for (const { name, scene, open } of MOVES) assert.ok(SCENES[scene] && open.length, name);
});

test("the sheet pairs each actual press with its own frame, clip time and place in the crop", () => {
  const takes = [
    [
      { id: "at:760,320", at: 550 },
      { id: "key:escape", at: 1260 },
    ],
    [
      { id: "at:790,330", at: 1050 },
      { id: "key:escape", at: 1740 },
    ],
  ];
  const { rows } = pressSheet(takes, [660, 220, 700, 330]);
  assert.deepEqual(rows, [
    [
      { frame: 33, ms: 150, action: "press", point: [100, 100] },
      { frame: 63, ms: 150, action: "press", point: [130, 110] },
    ],
    [
      { frame: 76, ms: 860, action: "escape", point: null },
      { frame: 104, ms: 840, action: "escape", point: null },
    ],
  ]);
});

test("the sheet widens a tight view for a moved target and never gives a command the next pointer's ring", () => {
  const actions = [
    { id: "mod.open", at: 110 },
    { id: "to:840,555", at: 810 },
    { id: "at:550,220", at: 1000 },
  ];
  const {
    view: [x, y, width, height],
    rows,
  } = pressSheet([actions, actions], [660, 220, 700, 330]);
  assert.deepEqual(rows[0][0], { frame: 7, ms: 110, action: "command", point: null });
  assert.equal(rows[1][0].action, "hover");
  assert.ok(x <= 550 && x + width >= 1360 && y <= 220 && y + height > 555);
  assert.deepEqual(rows[2][1].point, [550 - x, 220 - y]);
});

test("the sheet keeps a hover near either corner inside the recorded window", () => {
  const actions = [
    { id: "to:10,10", at: 200 },
    { id: "to:1590,990", at: 900 },
  ];
  const { view } = pressSheet([actions, actions], [660, 220, 700, 330]);
  assert.deepEqual(view, [0, 0, 1600, 1000]);
});

test("only what a change touches is filmed, and all of it once the motion they share does", () => {
  assert.deepEqual(touched(["mods/tc-docs/comments.js"]), ["comment"]);
  assert.deepEqual(touched(["guide/motion.md", "mods/tc-docs/comments.test.mjs"]), []);
  assert.equal(touched(["shared/motion.js"]).length, MOVES.length);
});

test("a scene that can't get ready leaves every requested interaction in it unfilmed", async () => {
  const room = {
    async app() {
      throw new Error("no document");
    },
  };
  const messages = [];
  const result = await filmAll(["doc-contents", "comment", "comment"], { room, tell: (line) => messages.push(line) });
  assert.equal(result.filmed, 0);
  assert.equal(result.requested, 2);
  assert.deepEqual(result.found, [
    { name: "doc-contents", kind: "missed" },
    { name: "comment", kind: "missed" },
  ]);
  assert.equal(messages.length, 2);
  assert.equal(
    report(result, 4, (line) => messages.push(line)),
    1,
  );
  assert.equal(messages.at(-1), "0 of 2 filmed in 4 seconds.");
});

test("a press missed in rehearsal is not a capture either", async (t) => {
  t.mock.method(globalThis, "setTimeout", (done) => done());
  const room = { app() {}, find: () => new Map(), looked: () => Buffer.alloc(0) };
  const result = await filmAll(["doc-choice"], { room, tell() {} });
  assert.equal(result.found[0].kind, "missed");
  assert.equal(result.filmed, 0);
  assert.equal(result.requested, 1);
});

test("a retry counts once and a missed scene is separate from faults in captured animations", () => {
  const jump = { kind: "jump", does: "opens" };
  const filmed = filmedCount(
    new Map([
      ["comment", [{ faults: [jump] }, { faults: [jump] }, { faults: [] }]],
      ["doc-choice", [{ faults: [] }]],
    ]),
  );
  const found = [
    { name: "reply", kind: "missed" },
    { name: "comment", ...jump },
  ];
  const messages = [];
  assert.equal(
    report({ found, busy: [], filmed, requested: 3 }, 7, (line) => messages.push(line)),
    1,
  );
  assert.equal(messages.at(-1), "2 of 3 filmed in 7 seconds, 1 with a fault.");
});

test("complete runs keep their summary and exit status, even when a film was too slow to judge", () => {
  const messages = [],
    tell = (line) => messages.push(line),
    result = { found: [], busy: [], filmed: 2, requested: 2 };
  assert.equal(report(result, 7, tell), 0);
  assert.equal(messages.at(-1), "2 filmed in 7 seconds, all smooth.");
  assert.equal(report({ ...result, busy: ["comment"] }, 7, tell), 3);
  assert.equal(messages.at(-1), "2 filmed in 7 seconds, 1 smooth.");
});

test("a fault counts once most of the films of a thing have it", () => {
  const jump = { kind: "jump", does: "opens" },
    late = { kind: "late", does: "closes" };
  assert.deepEqual(agreed([[]]), []);
  assert.deepEqual(agreed([[jump, late], [jump], []]), [jump]);
  assert.deepEqual(agreed([[jump], [{ ...jump, does: "closes" }], []]), []);
});

// Steps of `by` px each, a picture apart, of one thing that goes down.
const path = (...by) => {
  let y = 100;
  const steps = by.map((dy, i) => {
    const step = { at: 500 + i * 17, dx: 0, dy, spots: 40, box: [0, y, 160, 60] };
    y += dy;
    return step;
  });
  return pathsOf(steps.filter(({ dy }) => dy))[0];
};
const kinds = (path, changed = []) => wobbles(path, changed).map(({ kind }) => kind);

test("a spring that goes past its place by a pixel or two and settles is no fault, and one that does more is", () => {
  assert.deepEqual(kinds(path(20, 12, 6, 2, -1, -1)), []);
  assert.deepEqual(kinds(path(20, 12, 6, 6, -3, -2)), ["past"]);
  assert.deepEqual(kinds(path(20, 12, 6, 2, -2, 2, -2, 2, -1)), ["swings"]);
  assert.deepEqual(kinds(path(20, 12, 6, ...Array(16).fill(0), 1)), ["settles"]);
});

test("what stands still on its way is a fault only while the rest goes on, since a busy computer stops all of it", () => {
  const stands = path(10, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 10);
  assert.deepEqual(kinds(stands, []), []);
  assert.deepEqual(kinds(stands, [540, 560, 580]), ["stands"]);
});

test("a fault says what, how far, when and where", () => {
  assert.equal(
    faultSays({ kind: "back", does: "opens", dx: 0, dy: -17, box: [10, 20, 30, 40], after: 60 }),
    "goes 17 px up and comes back, as it opens (at 10,20,30,40, 60 ms after)",
  );
});
