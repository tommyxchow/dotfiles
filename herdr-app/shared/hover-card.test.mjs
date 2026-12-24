import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadMod, findAll, screen, text } from "../test/fake-host.mjs";

const { div } = await import("gpui-kit");
const { HoverCards } = await loadMod("../shared/hover-card.js"),
  { tipOn } = await loadMod("../shared/tip.js");
const t = { border: "#333", popover: "#111", foreground: "#fff" };

// Three rows, with a pointer that moves between them and a clock.
function rows() {
  const cards = new HoverCards(),
    waits = [];
  let now = 0;
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } };
  const draw = (id) => cards.card(id, t, "row", () => `about ${id}`),
    inside = (id) => findAll(draw(id), (n) => n.elementId === `${id}-inside`)[0];
  const frame = screen(() => div().children(["a", "b", "c"].map(draw)), cx);
  return {
    cards,
    frame,
    later: (ms, fn) => waits.push({ at: now + ms, fn }),
    // Once the draws this asks for are through. A card that isn't up yet, or not any more, is there and not seen.
    up: () => {
      let shows = [];
      for (let i = 0; i < 4; i++) shows = frame();
      return cards.warm && !shows.length ? text(inside(cards.on)) : shows.join();
    },
    to: (id, from = null) => {
      draw(id).handlers.on_hover(true, cx);
      if (from) draw(from).handlers.on_hover(false, cx);
    },
    off: (id) => draw(id).handlers.on_hover(false, cx),
    onto: (id) => inside(id).handlers.on_hover(true, cx),
    cx,
    move: (id, position, bounds, pressed_button) =>
      draw(id).handlers.on_mouse_move({ position, bounds, pressed_button }, cx),
    pass: (ms) => {
      const until = now + ms;
      for (;;) {
        const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        waits.splice(waits.indexOf(due), 1);
        now = due.at;
        due.fn(cx);
      }
      now = until;
    },
  };
}

test("only the first card waits, and the next ones are up at once, one at a time, until the pointer has left the rows", () => {
  const r = rows();
  r.to("a");
  r.pass(599);
  assert.equal(r.up(), "");
  r.pass(1);
  assert.equal(r.up(), "about a");
  r.to("b", "a");
  assert.equal(r.up(), "about b");
  r.pass(1000);
  assert.equal(r.up(), "about b");
  r.off("b");
  r.pass(299);
  assert.equal(r.up(), "about b");
  r.pass(1);
  assert.equal(r.up(), "");
  r.to("c");
  r.pass(599);
  assert.equal(r.up(), "");
});

// Herdr says once that the pointer is on a row, and then nothing more about it (hover-card.js, `lost`).
function silent(tt) {
  const r = rows(),
    card = { x: 60, y: 0, width: 100, height: 400 },
    boxes = { a: { x: 0, y: 0, width: 40, height: 20 }, b: { x: 0, y: 20, width: 40, height: 20 } },
    was = globalThis.window;
  tt.after(() => {
    globalThis.window = was;
  });
  const to = (x, y, pressed_button) => {
    const position = { x, y };
    globalThis.window = { ...was, mouse_position: () => position };
    if (r.cards.on && r.cards.warm) r.cards.moved(r.cards.on, { position, bounds: card, pressed_button }, r.cx);
    for (const [id, box] of Object.entries(boxes))
      if (x <= 40 && y >= box.y && y < box.y + box.height) r.move(id, position, box, pressed_button);
  };
  return {
    ...r,
    at: to,
    start: (id, y) => {
      r.to(id);
      to(20, y);
      r.pass(600);
      assert.equal(r.up(), `about ${id}`);
    },
  };
}

test("a card goes once the pointer is off it and its row, though Herdr never said it left, and comes again when it's back", (tt) => {
  const r = silent(tt);
  r.start("a", 10);
  r.at(20, 12);
  r.pass(1000);
  assert.equal(r.up(), "about a", "still on the row");
  r.at(20, 500);
  r.at(20, 600);
  r.pass(1000);
  assert.equal(r.up(), "", "off both");
  r.at(20, 10);
  r.pass(600);
  assert.equal(r.up(), "about a", "back, which Herdr doesn't say either");
  r.off("a");
  r.pass(1000);
  assert.equal(r.up(), "", "and when it does say so");
});

for (const ends of ["hide", "finish"]) {
}

test("a card with something unfinished in it outlasts the pointer, and gives way only to a row it rests on", () => {
  const r = rows();
  let why = true;
  r.cards.keeps = () => why;
  r.to("a");
  r.pass(600);
  r.onto("a");
  r.off("a");
  const leave = () => r.cards.leave("a", "card", { timer: { after: (ms, fn) => r.later(ms, fn) }, notify() {} });
  leave();
  r.pass(2000);
  assert.equal(r.up(), "about a");
  r.to("b");
  r.pass(400);
  r.off("b");
  r.to("c");
  r.pass(400);
  r.off("c");
  r.pass(1000);
  assert.equal(r.up(), "about a", "passed over");
  why = "keys";
  r.to("b");
  r.pass(2000);
  assert.equal(r.up(), "about a", "never from under the keyboard");
  r.off("b");
  why = true;
  r.to("b");
  r.pass(600);
  assert.equal(r.up(), "about b");
});

// A list of 28px rows with a card beside each, and a pointer Herdr tells of as it does: the card that's up hears each move
// first, then what it came onto, then what it left. Says which row's card is up, and how long the last one waited for it.
function list({ top = 945, left = 8, right = 422, tall = 300, width = 360, beside = true } = {}) {
  const cards = new HoverCards(),
    waits = [],
    real = Date.now,
    first = 10; // The row that starts at `top`.
  let now = 5000,
    over = null;
  Date.now = () => now;
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } },
    idOf = (row) => `r${row}`,
    topOf = (id) => top + (Number(id.slice(1)) - first) * 28;
  const draw = (id) => cards.card(id, t, "row", () => `about ${id}`, { beside }),
    inside = (id) => findAll(draw(id), (n) => n.elementId === `${id}-inside`)[0];
  const up = () => (cards.on && inside(cards.on) ? cards.on : null),
    box = (id) =>
      beside ? { x: 434, y: topOf(id), width, height: tall } : { x: left, y: topOf(id) - tall, width, height: tall };
  const heard = (id) => findAll(draw(id), (n) => n.handlers?.on_window_mouse_move)[0];
  const holds = (b, x, y) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
  const tell = (part, on) =>
    part.card ? inside(part.id)?.handlers.on_hover(on, cx) : draw(part.id).handlers.on_hover(on, cx);
  return {
    cards,
    up,
    end: () => {
      Date.now = real;
    },
    timers: () => waits.length,
    pass(ms) {
      const until = now + ms;
      for (;;) {
        const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        waits.splice(waits.indexOf(due), 1);
        now = due.at;
        due.fn(cx);
      }
      now = until;
    },
    move(x, y) {
      const id = up();
      globalThis.window = { ...globalThis.window, mouse_position: () => ({ x, y }) };
      if (id) heard(id).handlers.on_window_mouse_move({ position: { x, y }, bounds: box(id) }, cx);
      const next =
        up() && holds(box(up()), x, y)
          ? { id: up(), card: true }
          : x >= left && x <= right
            ? { id: idOf(first + Math.floor((y - top) / 28)), card: false }
            : null;
      if (next?.id === over?.id && next?.card === over?.card) return;
      const was = over;
      over = next;
      if (next) tell(next, true);
      if (was) tell(was, false);
    },
    on: () => over,
  };
}
const PATHS = JSON.parse(readFileSync(new URL("../test/pointer-paths.json", import.meta.url), "utf8"));
for (const [name, { want, path }] of Object.entries(PATHS))
  test(`a pointer's path as Herdr reported it, over a dense list: ${name}`, () => {
    const r = list({ tall: name === "up the list" ? 500 : 300 }),
      window = globalThis.window;
    try {
      r.move(path[0][1], path[0][2]);
      r.pass(700);
      const first = r.up();
      assert.ok(first, "the first row's card is up");
      let last = 0,
        late = 0;
      for (const [ms, x, y] of path) {
        r.pass(ms - last);
        last = ms;
        r.move(x, y);
        if (/straight|drift|up the/.test(name) && r.on() && r.up() !== r.on().id) late++;
      }
      if (want === "card") {
        r.pass(1000);
        assert.deepEqual([r.up(), r.on()], [first, { id: first, card: true }], "and still is, with the pointer on it");
      } else {
        assert.equal(late, 0, "each row's card is up the moment the pointer is on the row");
        r.pass(400);
        assert.equal(r.up(), r.on().id, "the row it ends on has its card");
        assert.notEqual(r.up(), first);
      }
    } finally {
      r.end();
      globalThis.window = window;
    }
  });
