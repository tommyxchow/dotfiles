import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadMod, findAll, screen, style, text } from "../test/fake-host.mjs";

const { div } = await import("gpui-kit"),
  { ScrollHandle } = await import("gpui-base");
const { CARD_ENDS, CARD_SIDE, CardParts, HoverCards, WIDTH } = await loadMod("../shared/hover-card.js"),
  { Tips, tipOn } = await loadMod("../shared/tip.js"),
  { moreAt } = await loadMod("../shared/scroll-bar.js");
const t = { border: "#333333", popover: "#111111", foreground: "#ffffff", muted: "#888888", dim: "#777777" };

// Each test has a window of its own, with the pointer on no card yet.
beforeEach(() => Object.assign(globalThis.tcPointed, { row: null, card: null }));

test("a button on an open menu cannot open the row's card underneath it", () => {
  const r = rows();
  r.cards.covered = () => true;
  r.to("a");
  r.pass(1200);
  assert.equal(r.cards.on, null);
});

test("a row under another list's card opens nothing while the pointer is on that card, and does once it's back on the row", () => {
  const top = rows(),
    r = rows(),
    pass = (ms) => [top, r].forEach((one) => one.pass(ms));
  top.to("a");
  pass(700);
  // Off the card's edge onto the row and back, and Herdr doesn't say it left the row.
  r.to("b");
  pass(100);
  top.onto("a");
  assert.equal(r.cards.lit("b"), false);
  pass(2000);
  assert.deepEqual([top.up(), r.up()], ["about a", ""]);
  r.to("b");
  pass(2000);
  assert.equal(r.up(), "", "nor when it says so from under the card");
  top.off("a");
  top.cards.leave("a", "card", top.cx);
  pass(1000);
  r.move("b", { x: 1, y: 1 }, { x: 0, y: 0, width: 9, height: 9 });
  pass(700);
  assert.deepEqual([top.up(), r.up()], ["", "about b"]);
});

test("a press opens a row's card at once while the pointer is on another list's", () => {
  const top = rows(),
    r = rows();
  top.to("a");
  top.pass(700);
  top.onto("a");
  r.cards.now("b", r.cx);
  r.pass(700);
  assert.equal(r.up(), "about b");
});

test("a row that stays under the pointer as its list starts over opens its card at the next move", () => {
  const r = rows();
  r.to("a");
  r.pass(700);
  r.cards.startsOver();
  assert.equal(r.up(), "");
  r.move("a", { x: 1, y: 1 }, { x: 0, y: 0, width: 9, height: 9 });
  r.pass(700);
  assert.equal(r.up(), "about a");
});

test("rows still open their cards after a panel closed with its card up under the pointer", () => {
  const gone = rows(),
    r = rows();
  gone.to("a");
  gone.pass(700);
  gone.onto("a");
  r.to("b");
  r.move("b", { x: 1, y: 1 }, { x: 0, y: 0, width: 9, height: 9 });
  r.pass(700);
  assert.equal(r.up(), "about b");
});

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

test("no card opens under a tab that's dragged over the rows, and one does as the pointer moves once it's let go", (tt) => {
  tt.after(() => delete globalThis.tcBeside);
  const r = rows(),
    move = (button) => r.move("a", { x: 5, y: 5 }, { x: 0, y: 0, width: 40, height: 20 }, button);
  globalThis.tcBeside = { up: {} };
  r.to("a");
  move("left");
  r.pass(1000);
  assert.equal(r.up(), "");
  globalThis.tcBeside.up = null;
  move(null);
  r.pass(1000);
  assert.equal(r.up(), "about a");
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

test("a card that was up as an update went in is back at once, while the pointer is still on its row", async (tt) => {
  tt.after(() => ["TC_CARRIES_ON", "tcCardUp"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const cx = { notify() {}, timer: { after() {} } };
  const copy = async () => new (await loadMod("../shared/hover-card.js")).HoverCards();
  const was = await copy();
  was.now("a", cx);
  const other = await copy();
  other.enter("b", "row", cx);
  assert.equal(other.shows("b"), false, "another row's card waits");
  const next = await copy();
  next.enter("a", "row", cx);
  assert.equal(next.shows("a"), true);
  next.hide(cx);
  const later = await copy();
  later.enter("a", "row", cx);
  assert.equal(later.shows("a"), false, "one that was closed before it waits as ever");
  delete globalThis.tcCardUp;
  const from = await copy();
  from.enter("a", "row", cx);
  from.comes("a", cx);
  from.enter("b", "row", cx, true);
  const to = await copy();
  to.enter("b", "row", cx);
  assert.equal(to.shows("b"), true, "and one you went on to is up at once too");
});

// Home's agents drew twice for each row the pointer only passed (2026-12-25).
test("where each row waits for its own rest, the card that's up goes at the next row and nothing flashes on the way down", () => {
  const r = rows();
  r.cards.anew = true;
  r.to("a");
  r.pass(600);
  assert.equal(r.up(), "about a");
  for (const [id, from] of [
    ["b", "a"],
    ["c", "b"],
  ]) {
    r.to(id, from);
    r.pass(300);
    assert.equal(r.up(), "");
  }
  r.pass(300);
  assert.equal(r.up(), "about c");
});

test("a row the pointer only crosses is drawn for nothing where that's asked for, and its card comes up as ever", () => {
  const drawsOf = (quiet) => {
    const r = rows();
    let draws = 0;
    r.cards.quiet = quiet;
    r.cx.notify = () => draws++;
    for (const [id, from] of [["a"], ["b", "a"], ["c", "b"]]) {
      r.to(id, from);
      r.pass(50);
    }
    r.off("c");
    r.pass(1000);
    const crossed = draws;
    r.to("a");
    r.pass(600);
    assert.equal(r.up(), "about a");
    r.to("b", "a");
    assert.equal(r.up(), "about b", "and the next one is there at once");
    r.off("b");
    r.pass(1000);
    assert.equal(r.up(), "");
    return crossed;
  };
  assert.equal(drawsOf(true), 0);
  assert.ok(drawsOf(false) >= 3, "where the row lights up by it, as the rail's counts do");
});

test("what's lit by its card is drawn again as the pointer leaves it before the card is up", () => {
  const leaves = (lit) => {
    const r = rows();
    let draws = 0;
    r.to("a");
    assert.equal(r.cards[lit]("a"), true);
    r.pass(50);
    r.cx.notify = () => draws++;
    r.off("a");
    assert.equal(r.cards[lit]("a"), false);
    return draws;
  };
  assert.equal(leaves("lit"), 1);
  assert.equal(leaves("live"), 0, "and a row that lights up by itself isn't");
});

test("a row is drawn with its card from when the pointer comes until it's gone, and like any other after that", () => {
  const r = rows(),
    holds = () => ["a", "b"].filter((id) => r.cards.holds(id)).join();
  r.to("a");
  assert.equal(holds(), "a", "on its way");
  r.off("a");
  assert.equal(holds(), "", "only crossed");
  r.to("a");
  r.pass(600);
  r.off("a");
  r.pass(200);
  assert.equal(holds(), "a", "still on its way out");
  r.pass(300);
  assert.equal(holds(), "", "gone, though it's the last row the pointer was on");
  r.to("b");
  r.pass(600);
  r.up();
  assert.equal(holds(), "b");
});

test("its row stays lit from the moment its card is on its way, also when the pointer leaves just then", () => {
  const r = rows(),
    tips = new Tips();
  tips.cards.add(r.cards);
  r.to("a");
  r.cards.rows.set("a", { lights: "a" });
  const lit = () => tips.shows("a");
  r.pass(599);
  assert.equal(lit(), false, "the pointer lights it itself");
  r.pass(6);
  r.off("a");
  for (let ms = 605; ms < 750; ms += 5) {
    assert.equal(lit(), true, `${ms} ms`);
    r.pass(5);
  }
  r.pass(300);
  assert.equal(lit(), false);
});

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

test("a row that passes under a resting pointer as its list unfolds opens nothing, and the first move over one does", (tt) => {
  const r = silent(tt);
  r.cards.sweeps();
  r.to("a"); // No move with it: the row came by under the pointer.
  r.pass(1000);
  assert.equal(r.up(), "");
  r.to("b");
  r.at(20, 30);
  r.pass(600);
  assert.equal(r.up(), "about b");
  r.to("a");
  r.pass(600);
  assert.equal(r.up(), "about a", "and from then on as ever");
});

for (const ends of ["hide", "finish"]) {
}

for (const [how, own] of Object.entries({
  "was let go": { entity: "gone", gone: true },
  "closed with its page, which nobody is told": { entity: "gone" },
}))
  test(`a card whose row ${how} goes down, and the list is drawn instead`, () => {
    const r = rows(),
      drawn = [];
    r.to("a");
    r.pass(600);
    r.up();
    // As Herdr has it: it takes no view that's been let go.
    r.cx.notify = (view) => {
      if (view === "gone") throw new Error("cx.notify(entity) expects a live Entity");
      drawn.push(view ?? "list");
    };
    r.cards.redraw = (cx) => cx.notify();
    r.cards.rows.set("a", { ...r.cards.rows.get("a"), own });
    r.cards.hide(r.cx);
    assert.deepEqual(drawn.slice(-1), ["list"]);
  });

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

// A row with a part that has a card of its own, like the count in HQ's row. Herdr tells the part of a move before its row.
function withPart(tt) {
  const cards = new HoverCards(),
    waits = [],
    was = globalThis.window,
    boxes = {
      row: { x: 0, y: 0, width: 100, height: 50 },
      part: { x: 70, y: 25, width: 26, height: 22 },
      next: { x: 0, y: 50, width: 100, height: 50 },
    },
    over = new Set();
  let now = 5000,
    gone = false;
  tt.mock.method(Date, "now", () => now);
  tt.after(() => {
    globalThis.window = was;
  });
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } },
    holds = (id, { x, y }) => {
      const b = boxes[id];
      return x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height;
    };
  const draw = (id) =>
    cards.card(id, t, "row", () => `about ${id}`, { beside: true, ...(id === "part" && { inside: "row" }) });
  const r = {
    cards,
    up: () => (cards.up ? cards.on : null),
    // `order` is which hears of it first.
    // `unsaid` is the one whose leaving Herdr fails to say.
    to: (x, y, order = ["part", "row", "next"], unsaid = null) => {
      const position = { x, y };
      globalThis.window = { ...was, mouse_position: () => position };
      // The card that's up hears it before any row, wherever it is.
      if (cards.on && cards.warm && !(gone && cards.on === "part"))
        findAll(draw(cards.on), (n) => n.handlers?.on_window_mouse_move)[0]?.handlers.on_window_mouse_move(
          { position, bounds: { x: 110, y: boxes[cards.on].y, width: 300, height: 200 } },
          cx,
        );
      for (const id of order) {
        if (id === "part" && gone) continue;
        if (id === unsaid && !holds(id, position)) continue;
        const on = holds(id, position),
          el = draw(id);
        if (on !== over.has(id)) {
          on ? over.add(id) : over.delete(id);
          el.handlers.on_hover(on, cx);
        }
        if (on) el.handlers.on_mouse_move({ position, bounds: boxes[id] }, cx);
      }
    },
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
    // A hand's way there, at a move each 16ms.
    line: ([x, y], [toX, toY], ms) => {
      const n = Math.round(ms / 16);
      for (let i = 1; i <= n; i++) {
        r.to(Math.round(x + ((toX - x) * i) / n), Math.round(y + ((toY - y) * i) / n));
        r.pass(16);
      }
    },
    drop: () => {
      gone = true;
      over.delete("part");
    },
    back: () => {
      gone = false;
    },
  };
  return r;
}

for (const order of [
  ["part", "row", "next"],
  ["row", "part", "next"],
])
  test(`a part of a row with a card of its own has that one up in place of the row's, and gives it back, with the ${order[0]} told first`, (tt) => {
    const r = withPart(tt),
      to = (x, y) => r.to(x, y, order);
    to(80, 35);
    to(81, 35);
    r.pass(700);
    assert.equal(r.up(), "part", "straight onto it");
    to(20, 10);
    to(21, 10);
    r.pass(700);
    assert.equal(r.up(), "row", "back on the row");
    to(80, 35);
    r.pass(700);
    assert.equal(r.up(), "part", "and over the part again");
    to(20, 70);
    to(21, 70);
    r.pass(700);
    assert.equal(r.up(), "next", "on to another row");
    to(20, 10);
    r.pass(700);
    assert.equal(r.up(), "row");
    to(80, 35);
    r.pass(700);
    to(300, 300);
    r.pass(700);
    assert.equal(r.up(), null, "off all of them");
  });

test("a part that went from under the pointer leaves its row's card working", (tt) => {
  const r = withPart(tt);
  r.to(80, 35);
  r.pass(700);
  r.drop();
  r.to(20, 10);
  r.to(21, 10);
  r.pass(700);
  assert.equal(r.up(), "row");
});

test("from its row's own card, a part gets its card once the pointer rests on it", (tt) => {
  const r = withPart(tt);
  r.to(9, 35);
  r.to(10, 35);
  r.pass(800);
  assert.equal(r.up(), "row");
  r.line([10, 35], [80, 35], 250);
  r.pass(1000);
  assert.equal(r.up(), "part");
});

test("a part that goes while the pointer holds still on it gives its place to the row, and leaves nothing up", (tt) => {
  const r = withPart(tt);
  r.to(80, 35);
  r.pass(700);
  r.drop();
  for (const x of [81, 82, 83]) r.to(x, 35);
  r.pass(1500);
  assert.equal(r.up(), "row", "where the part was");

  const off = withPart(tt);
  off.to(80, 35);
  off.pass(700);
  off.drop();
  off.to(300, 300);
  off.pass(1500);
  assert.equal(off.up(), null);
  assert.equal(off.cards.shows("part"), false, "or it would be up by itself when the part is back");
});

test("a part Herdr never said the pointer left still gets its card when it's back", (tt) => {
  const r = withPart(tt);
  r.to(80, 35);
  r.pass(700);
  for (const x of [20, 21, 22]) r.to(x, 35, undefined, "part");
  r.pass(1500);
  assert.equal(r.up(), "row");
  r.to(80, 35);
  r.to(81, 35);
  r.pass(1500);
  assert.equal(r.up(), "part");
});

// The card for `parts` in a window `high` tall, as [what stays over the list, the list, what stays under it].
function laid(tt, parts, high = 1000) {
  const was = globalThis.window;
  tt.after(() => {
    globalThis.window = was;
  });
  globalThis.window = { ...was, viewport_size: () => ({ width: 1000, height: high }) };
  const el = new HoverCards().within("a", t, new CardParts(parts)),
    list = findAll(el, (n) => n.elementId === "a-says")[0],
    all = text(el),
    [over, under] = list ? all.split(text(list)) : [all, ""];
  return [over, list ? text(list) : null, under];
}
const PARTS = { top: "Who", body: ["what", null, "how far"], foot: "how full" };

test("a card's top and foot stay, and only what's between them scrolls", (tt) => {
  assert.deepEqual(laid(tt, PARTS), ["Who", "whathow far", "how full"]);
  assert.deepEqual(laid(tt, { ...PARTS, foot: null }), ["Who", "whathow far", ""], "with nothing to press, no foot");
  assert.deepEqual(laid(tt, { top: "Who" }), ["Who", null, ""], "and nothing to scroll with only a name");
  assert.deepEqual(laid(tt, { ...PARTS, top: null }), ["", "whathow far", "how full"]);
});
test("a top that would leave little to scroll goes with the rest, and the foot still stays", (tt) => {
  assert.deepEqual(laid(tt, { ...PARTS, long: true }), ["", "Whowhathow far", "how full"]);
  assert.deepEqual(laid(tt, PARTS, 200), ["", "Whowhathow far", "how full"], "in a short window");
});
test("a card that fits has the same gaps in three parts as in one", (tt) => {
  const was = globalThis.window;
  tt.after(() => {
    globalThis.window = was;
  });
  globalThis.window = { ...was, viewport_size: () => ({ width: 1000, height: 1000 }) };
  // All the room over and under words in it, whichever part it's in.
  const room = (parts) =>
    findAll(new HoverCards().within("a", t, parts), () => true).reduce(
      (sum, n) => sum + (style(n, "pt") ?? 0) + (style(n, "pb") ?? 0),
      0,
    );
  for (const gap of [0, 8, 10])
    for (const parts of [PARTS, { ...PARTS, foot: null }, { ...PARTS, body: [] }, { ...PARTS, top: null }]) {
      const count = [parts.top, ...parts.body, parts.foot].filter(Boolean).length;
      assert.equal(
        room(new CardParts({ ...parts, gap })),
        2 * CARD_ENDS + (count - 1) * gap,
        `${gap} ${JSON.stringify(parts)}`,
      );
    }
});

test("a card laid out later than it was drawn is drawn again once it turns out to scroll, and only if it asked", (tt) => {
  for (const asks of [true, false]) {
    const cards = new HoverCards(),
      waits = [],
      heard = [];
    let draws = 0;
    const cx = { notify: () => draws++, timer: { after: (_ms, fn) => waits.push(fn) } },
      draw = () =>
        cards.card("a", t, "row", (it) => {
          if (asks) heard.push(it.scrolls);
          return new CardParts({ top: "Who", body: ["what"] });
        });
    cards.now("a", cx);
    while (waits.length) waits.shift()(cx);
    const sized = () => findAll(draw(), (n) => /^sized-/.test(n.elementId ?? ""))[0],
      list = sized();
    assert.deepEqual(heard, asks ? [false] : []);
    draws = 0;
    cards.scroll.content = 900;
    list.handlers.on_size_change({ width: 300, height: 400 }, cx);
    while (waits.length) waits.shift()(cx);
    assert.equal(draws, asks ? 1 : 0);
    draw();
    assert.deepEqual(heard, asks ? [false, true] : []);
    list.handlers.on_size_change({ width: 300, height: 400 }, cx);
    while (waits.length) waits.shift()(cx);
    assert.equal(draws, asks ? 1 : 0, "and not again");
    cards.hide(cx);
    while (waits.length) waits.shift()(cx);
    cards.now("a", cx);
    assert.notEqual(sized().elementId, list.elementId, "opened again it's told its size again, though it's the same");
  }
});
test("a part of the body is brought into view past a top that scrolls with it", (tt) => {
  const was = globalThis.window;
  tt.after(() => {
    globalThis.window = was;
  });
  for (const [high, to] of [
    [1000, 1],
    [200, 2],
  ]) {
    globalThis.window = { ...was, viewport_size: () => ({ width: 1000, height: high }) };
    const cards = new HoverCards();
    cards.within("a", t, new CardParts(PARTS));
    cards.reveal(1);
    assert.deepEqual(cards.scroll.scrolledTo.flat(), [to]);
  }
});
test("the wheel scrolls a card from its top and foot too, and never what's behind it", () => {
  const cards = new HoverCards();
  cards.now("a", { notify() {}, timer: { after() {} } });
  const drawn = (parts) => cards.card("a", t, "row", () => new CardParts(parts)),
    has = (parts) => findAll(drawn(parts), (n) => n.elementId === "a-wheels").length;
  assert.deepEqual([has(PARTS), has({ top: "Who" }), has({ body: ["what"] })], [1, 0, 0]);
  let stopped = 0;
  findAll(drawn(PARTS), (n) => n.elementId === "a-inside")[0].handlers.on_scroll_wheel(
    {},
    { stop_propagation: () => stopped++ },
  );
  assert.equal(stopped, 1);
});

test("a list says which ends have more", () => {
  const at = (y, content) => moreAt(Object.assign(ScrollHandle.new(), { y, content, viewport: 400 }));
  assert.equal(at(0, 400), null);
  assert.deepEqual(at(0, 900), { over: false, under: true });
  assert.deepEqual(at(200, 900), { over: true, under: true });
  assert.deepEqual(at(500, 900), { over: true, under: false });
});

test("a card is as tall as half a tall window up to a limit, and never covers the row it's over or under", (tt) => {
  const was = globalThis.window;
  tt.after(() => {
    globalThis.window = was;
  });
  const tall = (high, box, options = {}) => {
    const mouse = { x: box.x + 1, y: box.y + 1 };
    globalThis.window = {
      ...was,
      viewport_size: () => ({ width: 1000, height: high }),
      mouse_position: () => mouse,
    };
    const cards = new HoverCards();
    const draw = () => cards.card("a", t, "row", () => new CardParts(PARTS), options),
      cx = { notify() {}, timer: { after() {} } };
    draw().handlers.on_mouse_move({ position: mouse, bounds: box }, cx);
    cards.now("a", cx);
    cards.warm = true;
    draw();
    return cards.place.now.most;
  };
  const row = { x: 10, y: 10, width: 100, height: 30 };
  assert.equal(tall(2160, row, { below: true }), 720, "half of a 4K window is more than a card should be");
  assert.equal(tall(1200, row, { below: true }), 600);
  assert.equal(tall(2160, row, { below: true, head: { high: 300, el: div() } }), 720, "with its picture too");
  assert.equal(tall(900, row, { below: true }), 480);
  assert.equal(tall(400, row, { below: true }), 400 - 40 - 4 - 16);
  assert.equal(tall(400, row, { beside: true }), 400 - 32, "one beside its row can be as tall as the window");
  assert.equal(tall(240, row, { below: true }), 208, "and with hardly any room it covers it after all");
  const mid = { x: 10, y: 410, width: 100, height: 180 };
  assert.equal(tall(1000, mid, { below: true }), 390);
  assert.equal(
    tall(1000, mid, { below: true, head: { el: "", high: 300 } }),
    540,
    "the words under a picture keep room to be read",
  );
});

test("over a small thing in a wider part, a card stands over its middle, slid in only as far as that part's edges", (tt) => {
  const was = globalThis.window;
  tt.after(() => {
    globalThis.window = was;
  });
  globalThis.window = { ...was, viewport_size: () => ({ width: 1000, height: 1000 }) };
  const amid = { left: 8, right: 412 },
    leftOf = (x, width = 340) => {
      const cards = new HoverCards(),
        cx = { notify() {}, timer: { after() {} } },
        draw = () => cards.card("a", t, "row", () => "about", { amid, width });
      globalThis.window.mouse_position = () => ({ x: x + 5, y: 960 });
      draw().handlers.on_mouse_move(
        { position: { x: x + 5, y: 960 }, bounds: { x, y: 950, width: 80, height: 36 } },
        cx,
      );
      cards.now("a", cx);
      cards.warm = true;
      const from = findAll(draw(), (n) => style(n, "w") === 0 && style(n, "left") !== undefined)[0];
      return x + style(from, "left");
    };
  assert.deepEqual([leftOf(170), leftOf(100), leftOf(330)], [40, 8, 72]);
  assert.equal(leftOf(330, 500), 8, "one wider than the part starts where the part does");
});

test("a doc tab's list of questions fits its words, and is as wide as it was with other docs under them", async () => {
  const { TabAsks } = await loadMod("../shared/tab-asks.js"),
    rows = [{ id: "q", ask: { title: "Which one?" }, action() {} }],
    drawn = (others) =>
      TabAsks.prototype.drawn.call({ at: -1, choose() {} }, t, { heading: "Nav", rows, others }, rows);
  const { words } = drawn([]);
  assert.ok(words > 40 && words < 200, `${words}px`);
  assert.equal(drawn([{ id: "o", el: div(), action() {} }]).words, null);
});

test("a card that fits its words is as wide as the longest of them, up to a card's width, and keeps that while it's up", () => {
  const cards = new HoverCards();
  cards.place.at = () => ({ side: "above", sure: true });
  Object.assign(cards, { on: "a", warm: true, up: true });
  let words = 120;
  const width = (fits) => {
    const drawn = cards.card("a", t, div(), () => new CardParts({ body: [div()], words }), { fits });
    return style(findAll(drawn, (n) => n.elementId === "a-inside")[0], "w");
  };
  assert.equal(width(false), WIDTH, "in a list its cards agree");
  assert.equal(width(true), 120 + 2 * CARD_SIDE);
  words = 130;
  assert.equal(width(true), 120 + 2 * CARD_SIDE);
  cards.opens("a");
  words = 9999;
  assert.equal(width(true), WIDTH);
});

test("a card that fits again once it moved something to its foot stays as it is until it's opened again", () => {
  // Its whole height is `past` over its limit, and 4 less with what it moved at its foot. Herdr lays it out a frame after a draw.
  for (const past of [-2, 0, 2, 4, 6, 40]) {
    const cards = new HoverCards(),
      waits = [],
      heard = [],
      limit = 478;
    let now = 0,
      size = null,
      dirty = false;
    const cx = {
      notify: () => (dirty = true),
      timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) },
    };
    const draw = () => {
      const el = cards.card("a", t, "row", ({ scrolls }) => {
        heard.push(scrolls);
        return new CardParts({ top: "Who", body: ["what"], foot: heard.at(-1) && "links" });
      });
      const sized = findAll(el, (n) => /^sized-/.test(n.elementId ?? ""))[0],
        foot = heard.at(-1);
      if (!sized) return;
      waits.push({
        at: now + 16,
        fn: () => {
          const whole = limit + past - (foot ? 4 : 0),
            stays = foot ? 80 : 40,
            view = Math.min(whole, limit) - stays;
          Object.assign(cards.scroll, { viewport: view, content: whole - stays });
          if (size !== view) sized.handlers.on_size_change({ width: 300, height: (size = view) }, cx);
        },
      });
    };
    cards.now("a", cx);
    draw();
    dirty = false;
    while (waits.length && now < 3000) {
      waits.sort((a, b) => a.at - b.at);
      const next = waits.shift();
      now = next.at;
      next.fn(cx);
      if (dirty) draw();
      dirty = false;
    }
    assert.ok(heard.length <= 4, `${past}: drawn ${heard.length} times`);
    assert.equal(heard.at(-1), past > 0, String(past));
  }
});
test("a height it had with other room doesn't say which side it goes on", async () => {
  const { Placing } = await loadMod("../shared/place.js");
  const was = globalThis.window;
  globalThis.window = { ...was, viewport_size: () => ({ width: 1000, height: 1000 }) };
  try {
    const at = (tall, cap, most) => {
      const place = new Placing();
      place.talls.set("a", { tall, most: cap });
      return place.at("a", { x: 10, y: 420, width: 100, height: 100 }, 300, most, "above", { gap: 4 }).sure;
    };
    assert.equal(at(300, 300, 460), false, "one that was cut is measured again");
    assert.equal(at(200, 300, 460), true, "one that wasn't is as tall as it was");
  } finally {
    globalThis.window = was;
  }
});

// A list that is a card itself, as the folded sidebar's are: the strip's cell at the left, its card beside it with rows `a` and `b`, and
// what a row opens beside that. The pointer goes by where it is, and each part hears what Herdr would say of it.
function cardInCard(tt) {
  const holder = new HoverCards(undefined, 200),
    cards = new HoverCards(),
    waits = [],
    was = globalThis.window,
    boxes = {
      strip: { x: 0, y: 0, width: 40, height: 60 },
      other: { x: 0, y: 60, width: 40, height: 40 },
      list: { x: 52, y: 0, width: 300, height: 300 },
      a: { x: 56, y: 0, width: 292, height: 50 },
      b: { x: 56, y: 50, width: 292, height: 50 },
      about: { x: 364, y: 0, width: 340, height: 200 },
    };
  cards.standIn(holder);
  let now = 5000,
    over = new Set();
  tt.mock.method(Date, "now", () => now);
  tt.after(() => {
    globalThis.window = was;
  });
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } },
    holds = (id, { x, y }) => {
      const b = boxes[id];
      return x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height;
    },
    list = () => holder.on === "strip" && holder.warm,
    about = () => list() && cards.on && cards.warm;
  const row = (id) => cards.card(id, t, "row", () => `about ${id}`, { beside: true }),
    cell = (id) =>
      holder.card(id, t, "cell", () => (id === "strip" ? div().children(["a", "b"].map(row)) : "other"), {
        beside: true,
      });
  const hears = (id, of, on) => of().handlers.on_hover(on, cx),
    inside = (el, id) => findAll(el, (n) => n.elementId === `${id}-inside`)[0];
  const r = {
    holder,
    cards,
    cx,
    deaf: null, // What Herdr says no more of the pointer to.
    frame: screen(() => div().children(["strip", "other"].map(cell)), cx),
    up: () => [holder.up && holder.on, holder.up && cards.up && cards.on].filter(Boolean).join(" "),
    to: (x, y) => {
      const position = { x, y };
      globalThis.window = { ...was, mouse_position: () => position };
      const on = new Set(
        about() && holds("about", position)
          ? ["about"]
          : list() && holds("list", position)
            ? ["list", ...["a", "b"].filter((id) => holds(id, position))]
            : ["strip", "other"].filter((id) => holds(id, position)),
      );
      if (about()) cards.moved(cards.on, { position, bounds: boxes.about }, cx);
      if (holder.on && holder.warm) holder.moved(holder.on, { position, bounds: boxes.list }, cx);
      const of = {
        strip: () => cell("strip"),
        other: () => cell("other"),
        a: () => row("a"),
        b: () => row("b"),
        list: () => inside(cell("strip"), "strip"),
        about: () => inside(row(cards.on), cards.on),
      };
      const before = over;
      over = on;
      for (const id of before) if (!on.has(id) && of[id]() && id !== r.deaf) hears(id, of[id], false);
      for (const id of on) {
        if (!before.has(id) && id !== r.deaf) hears(id, of[id], true);
        if (!["list", "about"].includes(id)) of[id]().handlers.on_mouse_move({ position, bounds: boxes[id] }, cx);
      }
    },
    line: ([x, y], [toX, toY], ms) => {
      const steps = Math.ceil(ms / 16);
      for (let i = 1; i <= steps; i++) {
        r.pass(16);
        r.to(x + ((toX - x) * i) / steps, y + ((toY - y) * i) / steps);
      }
    },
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
    // On the strip, across to row `a`, and its card is up.
    open: () => {
      r.to(20, 20);
      r.pass(300);
      assert.equal(r.up(), "strip");
      r.line([20, 20], [200, 25], 120);
      r.pass(300);
      assert.equal(r.up(), "strip a", "as soon as the list itself came, since that was asked for already");
    },
  };
  return r;
}

test("a row in a card opens its own card, and the two stay up while the pointer is on either", (tt) => {
  const r = cardInCard(tt);
  r.open();
  r.to(200, 75);
  r.pass(50);
  assert.equal(r.up(), "strip b", "down the list it changes at once");
  r.line([200, 30], [420, 100], 200);
  r.pass(3000);
  assert.equal(r.up(), "strip a", "and across to it, over the gap");
  r.line([420, 100], [200, 75], 200);
  r.pass(3000);
  assert.equal(r.up(), "strip b", "and back on the list");
});

test("a row's card in a card is reached on a slant over the rows under it, slowly too", (tt) => {
  const r = cardInCard(tt);
  r.open();
  r.line([200, 25], [420, 150], 1200);
  assert.equal(r.up(), "strip a");
  r.pass(3000);
  assert.equal(r.up(), "strip a");
});

test("off both, a card and the one it stands in go together", (tt) => {
  const r = cardInCard(tt);
  r.open();
  r.line([200, 25], [420, 100], 200);
  r.pass(1000);
  r.to(900, 700);
  r.pass(250);
  assert.equal(r.holder.up, r.cards.up);
  r.pass(100);
  assert.equal(r.up(), "");
  assert.deepEqual([r.holder.warm, r.cards.warm], [false, false]);
});

test("a list that Herdr stops telling of the pointer, as after a right click in it, still goes once the pointer is off it", (tt) => {
  const r = cardInCard(tt);
  r.open();
  r.deaf = "list";
  r.to(600, 600);
  r.pass(100);
  r.to(200, 200);
  r.pass(3000);
  assert.equal(r.up(), "strip", "and it stays for one that came back in time");
  r.to(600, 600);
  r.pass(1000);
  assert.equal(r.up(), "");
});

test("what a press opens in place of a row's card has the list it's in gone too, or it would be under it", (tt) => {
  const r = cardInCard(tt);
  r.open();
  r.cards.hide(r.cx);
  assert.equal(r.up(), "strip", "a press that stays on the page leaves the list");
  r.pass(3000);
  r.cards.goes(r.cx);
  assert.equal(r.up(), "");
});

test("another cell of the strip takes the row's card down with the list it was in", (tt) => {
  const r = cardInCard(tt);
  r.open();
  r.line([200, 25], [20, 80], 200);
  r.pass(400);
  assert.equal(r.holder.on, "other");
  assert.equal(r.cards.on, null);
  r.line([20, 80], [20, 20], 100);
  r.pass(1000);
  assert.equal(r.up(), "strip", "and it doesn't come back by itself");
});

test("a row that goes with the pointer on its card leaves the list to close as it would have", (tt) => {
  const r = cardInCard(tt);
  r.open();
  r.line([200, 25], [420, 100], 200);
  r.pass(1000);
  r.cards.reset();
  r.to(421, 100);
  r.to(600, 400);
  r.pass(1000);
  assert.equal(r.holder.warm, false);
});

test("the words of a control in a row's card leave the list it's in up", (tt) => {
  const r = cardInCard(tt);
  r.open();
  r.line([200, 25], [420, 100], 200);
  r.pass(500);
  r.holder.tips = r.cards.tips = { over: new Map([["button", {}]]), cards: new Set([r.holder, r.cards]) };
  r.holder.turned(r.cx);
  r.cards.turned(r.cx);
  r.pass(3000);
  assert.equal(r.up(), "strip a");
});

test("words selected in a row's card, past its edge, keep the list up as well", (tt) => {
  const r = cardInCard(tt);
  r.open();
  r.line([200, 25], [420, 100], 200);
  r.pass(500);
  findAll(
    r.cards.card("a", t, "row", () => "about a", { beside: true }),
    (n) => n.elementId === "a-inside",
  )[0].handlers.on_mouse_down.left?.({}, r.cx);
  r.cards.pressed = true;
  r.cards.leave("a", "card", r.cx);
  r.pass(3000);
  assert.equal(r.up(), "strip a");
  r.cards.letGo(r.cx);
  r.pass(1000);
  assert.equal(r.holder.warm, false);
});

test("next to a list of another view, one that's up gives its place at once, and one the pointer is on its way to keeps it", (tt) => {
  const waits = [],
    beside = new Set(),
    make = (id) => {
      const cards = new HoverCards(undefined, 200);
      cards.nextTo(beside);
      cards.redraw = () => {};
      const draw = () => cards.list(id, "cell", "top_left", () => div().id(`${id}-list`));
      return { cards, to: (on) => given((cx) => draw().handlers.on_hover(on, cx)) };
    };
  let now = 5000;
  tt.mock.method(Date, "now", () => now);
  // As Herdr's, each is good for the one call it's given to.
  const given = (call) => {
      let over = false;
      call({
        notify() {},
        timer: {
          after: (ms, fn) => {
            assert.ok(!over, "cx is no longer valid");
            waits.push({ at: now + ms, fn });
          },
        },
      });
      over = true;
    },
    pass = (ms) => {
      const until = now + ms;
      for (;;) {
        const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        waits.splice(waits.indexOf(due), 1);
        now = due.at;
        given(due.fn);
      }
      now = until;
    },
    [one, two] = [make("one"), make("two")];
  one.to(true);
  pass(150);
  assert.equal(one.cards.up, false);
  pass(200);
  assert.equal(one.cards.up, true);
  one.to(false);
  two.to(true);
  pass(150);
  assert.deepEqual([one.cards.warm, two.cards.up], [false, true]);
  two.to(false);
  one.to(true);
  two.cards.going = () => true;
  pass(100);
  assert.deepEqual([one.cards.warm, two.cards.warm], [false, true]);
  two.cards.going = () => false;
  pass(60);
  assert.deepEqual([one.cards.warm, two.cards.warm], [true, false], "once it isn't any more");
});

test("next to a list that's kept open, resting on another draws nothing until the pointer moves, and opens it once that one lets go", (tt) => {
  let now = 5000,
    draws = 0;
  tt.mock.method(Date, "now", () => now);
  const waits = [],
    beside = new Set(),
    cx = { notify: () => draws++, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } },
    pass = (ms) => {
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
    make = (id) => {
      const cards = new HoverCards(undefined, 200);
      cards.nextTo(beside);
      return { cards, row: () => cards.list(id, "cell", "top_left", () => div().id(`${id}-list`)).handlers };
    },
    [one, two] = [make("one"), make("two")];
  one.row().on_hover(true, cx);
  pass(400);
  one.cards.keeps = () => true;
  one.row().on_hover(false, cx);
  two.row().on_hover(true, cx);
  pass(400);
  draws = 0;
  pass(10_000);
  assert.deepEqual([draws, waits.length], [0, 0]);
  one.cards.keeps = () => false;
  two.row().on_mouse_move({ position: { x: 1, y: 1 } }, cx);
  pass(400);
  assert.deepEqual([one.cards.warm, two.cards.warm], [false, true]);
});
