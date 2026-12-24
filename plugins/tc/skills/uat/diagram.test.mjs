import assert from "node:assert/strict";
import { test } from "node:test";

import { drawDiagram, wrap } from "./diagram.js";

// About as wide as the real letters, so this needs no browser.
const measure = (words, size) => String(words).length * size * 0.52;
const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const strip = (s) => (s.flat ? { x: s.a, y: s.c, w: s.b - s.a, h: 0.01 } : { x: s.c, y: s.a, w: 0.01, h: s.b - s.a });

// The same made-up diagrams each time, boxes thrown anywhere on the grid, which is harsher than any a session places.
function* madeUp(count) {
  let seed = 7;
  const pick = (n) => {
    seed = (seed * 16807) % 2147483647;
    return seed % n;
  };
  for (let run = 0; run < count; run += 1) {
    const n = 3 + pick(5),
      across = 2 + pick(3),
      cells = Array.from({ length: across * (Math.ceil(n / across) + 1) }, (_, i) => [
        i % across,
        Math.floor(i / across),
      ]),
      boxes = {},
      lines = [];
    for (let i = 0; i < n; i += 1)
      boxes[`b${i}`] = {
        at: cells.splice(pick(cells.length), 1)[0],
        name: `Box ${i}`,
        ...(pick(2) && { says: "does a thing with some words" }),
      };
    if (pick(2)) boxes.b0.in = "A group";
    for (let i = 0; i < n; i += 1) {
      const to = (i + 1 + pick(n - 1)) % n;
      lines.push([`b${i}`, `b${to}`, "your words"]);
      if (pick(2)) lines.push([`b${to}`, `b${i}`, "its close"]);
    }
    yield { boxes, lines, steps: Boolean(pick(2)) };
  }
}

test("no line runs through a box, no words sit on anything, and words left out are said", () => {
  let words = 0;
  for (const spec of madeUp(25)) {
    const {
        svg,
        warnings,
        laid: { boxes, drawn },
      } = drawDiagram(spec, measure, { fill: 1040 }),
      say = JSON.stringify(spec);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, say);
    assert.equal(drawn.length, spec.lines.length, say);
    for (const line of drawn)
      for (const part of line.parts)
        for (const b of boxes) assert.ok(!hits(strip(part), { x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 }), say);
    const placed = drawn.filter((l) => l.spot);
    for (const [i, { spot, ...line }] of placed.entries()) {
      assert.ok(!boxes.some((b) => hits(spot, b)), say);
      assert.ok(!placed.slice(i + 1).some((o) => hits(spot, o.spot)), say);
      // Words with no room beside their line sit on it, and it stops for them.
      assert.ok(
        !drawn.some(
          (l) => !(spot.on && l.from === line.from && l.to === line.to) && l.parts.some((p) => hits(strip(p), spot)),
        ),
        say,
      );
    }
    assert.equal(
      warnings.some((w) => /No room for the words/.test(w)),
      placed.length < drawn.length,
      say,
    );
    words += placed.length;
  }
  assert.ok(words > 50);
});

test("a spec that can’t be drawn says which part is wrong", () => {
  const boxes = { a: { at: [0, 0] }, b: { at: [1, 0] } };
  const wrong = (spec, says) => assert.throws(() => drawDiagram(spec, measure), says);
  wrong({ boxes, lines: [["a", "c"]] }, /a box that isn't there: c/);
  wrong({ boxes: { a: { at: [0, 0] }, b: { at: [0, 0] } } }, /"a" and "b" are both at 0, 0/);
  wrong({ boxes: { a: {} } }, /Box a needs at/);
  wrong(
    { boxes: { a: { at: [0, 0], in: "G" }, b: { at: [1, 0] }, c: { at: [2, 0], in: "G" } } },
    /"b" sits inside "G"/,
  );
  wrong({ boxes: { a: { at: [0, 0], icon: "cat" } } }, /icon this doesn't have: cat/);
  wrong({ boxes, lines: [["a", "b", "", "loud"]] }, /look this doesn't have: loud/);
  wrong({ who: { a: {} }, lines: [{ over: "z", says: "hm" }] }, /someone who isn't there: z/);
  wrong({ lanes: { a: [["noon", null, "x"]] } }, /A time is like 9:05pm/);
  wrong({ lanes: { a: [[5, 2, "x"]] } }, /ends before it starts/);
  wrong({ lanes: { a: [["13:99pm", null, "x"]] } }, /A time is like 9:05pm/);
  const swapped = [
    ["9:05pm", "9:10pm", "x"],
    ["9:40pm", "9:20pm", "y"],
  ];
  wrong({ lanes: { ok: [["9pm", null, "x"]], build: swapped } }, /The times in build don't run forward/);
  wrong({ lanes: { build: [] } }, /Lane build needs a list/);
  wrong({ boxes, lines: [["a", "a", "again"]] }, /A line goes from a to itself/);
  wrong({ boxes, lines: [{ from: "a", to: "b" }] }, /A line is a list/);
  wrong({ who: { a: {} }, lines: [{ over: "a" }] }, /A row is a line/);
  wrong({ who: { a: {} }, lines: [{ note: "a", says: "x" }] }, /A row is a line/);
  for (const empty of [{}, { boxes: {} }, { who: {} }, { lanes: {} }]) wrong(empty, /needs boxes, who, or lanes/);
});

test("a timeline is to scale, and goes past midnight", () => {
  const bars = (lanes) =>
    [...drawDiagram({ lanes }, measure).svg.matchAll(/<rect x="([\d.]+)"[^>]*width="([\d.]+)"[^>]*class="bar/g)].map(
      ([, x, w]) => [Number(x), Number(w)],
    );
  const [first, second] = bars({
    a: [
      ["11pm", "11:30pm", ""],
      ["11:30pm", "12:30am", ""],
    ],
  });
  assert.ok(Math.abs(second[0] - (first[0] + first[1])) < 3);
  assert.ok(Math.abs(second[1] / first[1] - 2) < 0.05);
});

test("a timeline starts at its earliest time, whichever lane has it, and can hold one moment", () => {
  const hours = (lanes, room) =>
    [...drawDiagram({ lanes }, measure, { room }).svg.matchAll(/y="17"[^>]*>([^<]+)</g)].map(([, says]) => says);
  const said = hours({
    Worker: [["9:20pm", "9:50pm", "builds"]],
    HQ: [
      ["9:05pm", "9:18pm", "plans"],
      ["9:55pm", null, "lands it"],
    ],
  });
  assert.equal(said[0], "9pm");
  assert.equal(said.at(-1), "10pm");
  // A quiet day longer than the night after it still starts in the morning.
  const day = hours({
    Work: [
      ["9am", "10am", "starts"],
      ["10pm", "11pm", "lands it"],
    ],
  });
  assert.match(day[0], /am$/);
  assert.ok(hours({ build: [["9pm", null, "pushed"]] }).length > 1);
  // On a phone there are fewer of them, so none runs into the next.
  const lanes = { build: [["9:05pm", "9:41pm", "x"]] };
  assert.ok(hours(lanes, 342).length < hours(lanes, 1040).length);
});

test("a sequence and a group leave room for all their words", () => {
  const note = { over: "a", says: "Checks that the worker still waits on this one" };
  const { svg, w } = drawDiagram({ who: { a: {}, b: {} }, lines: [note, { ...note, over: "b" }] }, measure);
  for (const [, x, wide] of svg.matchAll(/<rect x="([-\d.]+)"[^>]*width="([\d.]+)"[^>]*class="note-box"/g)) {
    assert.ok(Number(x) >= 0);
    assert.ok(Number(x) + Number(wide) <= w);
  }
  // Stacked, a line has to come in beside the group's name.
  const boxes = { a: { at: [0, 0], in: "Herdr desktop app" }, b: { at: [0, 1], in: "Background sessions" } };
  const { laid, warnings } = drawDiagram({ boxes, lines: [["a", "b", "your pick"]] }, measure);
  for (const f of laid.frames) assert.ok(f.title.x + f.title.w < f.x + f.w);
  assert.deepEqual(warnings, []);
  assert.equal(laid.drawn[0].parts.length, 1);
});

test("words wrap without leaving one alone, and keep every word", () => {
  const lines = wrap("Checks that the worker still waits", 172, (w) => measure(w, 14));
  assert.equal(lines.join(" "), "Checks that the worker still waits");
  assert.ok(lines.length === 2 && lines.every((line) => line.includes(" ")), lines.join(" | "));
  assert.deepEqual(
    wrap("averylongwordthatneverfitsanywhere ok", 100, (w) => measure(w, 14)),
    ["averylongwordthatneverfitsanywhere", "ok"],
  );
});
