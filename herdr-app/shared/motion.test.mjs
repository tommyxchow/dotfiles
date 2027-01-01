import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, find, findAll, kids, style, text } from "../test/fake-host.mjs";
import { div } from "../test/fake-modules/gpui-kit.mjs";

const { Tips } = await loadMod("../shared/tip.js");
const { Motion, lit, setStill, shy } = await loadMod("../shared/motion.js");
const theme = { hover: "#111", selected: "#222" };

// A view's motion, with a clock that runs what is due when told to.
function moving() {
  const motion = new Motion(),
    waits = [],
    cx = { notify() {}, spawn() {}, timer: { after: (_ms, fn) => waits.push(fn) } };
  return { motion, cx, on: () => motion.on(theme, cx), next: () => waits.shift()(cx), waiting: () => waits.length };
}

test("a section opens to the height its rows measure, and its rows stay until it has closed", () => {
  const m = moving(),
    draw = (open) => {
      m.on();
      return div().children(m.motion.folded("s", open, () => ["row"]));
    };
  const tall = (el) => style(find(el, "s-fold"), "h");
  m.motion.fold("s", true, m.cx);
  assert.equal(tall(draw(true)), 0);
  find(draw(true), "s-folded").handlers.on_size_change({ height: 80 }, m.cx);
  assert.equal(tall(draw(true)), 80);
  m.next();
  assert.equal(tall(draw(true)), 80);
  m.next();
  assert.equal(tall(draw(true)), undefined, "then it's as tall as its rows are");
  m.motion.fold("s", false, m.cx);
  assert.equal(tall(draw(false)), 80);
  m.next();
  assert.equal(tall(draw(false)), 0);
  assert.equal(text(draw(false)), "row");
  m.next();
  assert.equal(text(draw(false)), "");
});

test("what opens by itself starts slowly, where one you press starts at once, and what's in it shows once its room is there", () => {
  const m = moving(),
    how = (el, side) => el.calls.find(([name, [of]]) => name === "transition" && of === side)[1][1],
    of = (id) => {
      const [box] = m.motion.folded(id, true, () => [div().child("row")]);
      return [how(box, "height"), how(find(box, `${id}-folded`), "opacity")];
    };
  m.motion.fold("press", true, m.cx);
  m.motion.opensItself("came", m.cx);
  assert.equal(of("press")[0].easing, "ease-out");
  const [room, fill] = of("came");
  assert.equal(room.easing, "ease-in-out");
  assert.equal(fill.delay, room.duration);
});

test("what's new in such a list opens up, but not what it has from the start or what came while nobody saw it", () => {
  const m = moving(),
    draw = (...keys) => {
      m.on();
      m.motion.leaving(
        "l",
        keys.map((key) => ({ key })),
        m.cx,
        { comes: true },
      );
      return [...m.motion.folds.keys()];
    };
  Object.assign(m.motion, { seenAt: Date.now(), back: 0 });
  assert.deepEqual(draw("a"), []);
  assert.deepEqual(draw("b", "a"), ["l-b"]);
  m.motion.back = Date.now();
  assert.deepEqual(draw("c", "b", "a"), ["l-b"]);
});

test("one that goes on under another key takes its place at once, and only those a list says yes to open up", () => {
  const m = moving(),
    draw = (...keys) => {
      m.on();
      return m.motion
        .leaving(
          "l",
          keys.map((key) => ({ key })),
          m.cx,
          { done: () => false, comes: ({ key }) => key !== "quiet", goesOn: (was, now) => now.key === `${was.key}2` },
        )
        .map(({ item, going }) => `${item.key}${going ? " goes" : ""}`);
    };
  Object.assign(m.motion, { seenAt: Date.now(), back: 0 });
  draw("a", "b");
  assert.deepEqual(draw("a2", "b", "quiet"), ["a2", "b", "quiet"]);
  assert.equal(m.motion.folds.size, 0);
  assert.deepEqual(draw("a2", "c", "quiet"), ["a2", "b goes", "c", "quiet"]);
  assert.deepEqual([...m.motion.folds.keys()].sort(), ["l-b", "l-c"]);
});

test("a page comes in from its side with the one draw its press makes, in a box that stood there empty", () => {
  const motion = new Motion(),
    boxes = () =>
      motion
        .arriving(div().child("a page"))
        .map((el) => [el.elementId, style(el, "left"), style(el, "opacity"), text(el)]),
    holds = () => boxes().find(([, , , says]) => says);
  let was = boxes();
  assert.deepEqual(holds().slice(1, 3), [0, 1], "the first page is just there");
  for (const [way, left] of [
    [1, 8],
    [1, 8],
    [-1, -8],
    [0, 0],
    [1, 8],
  ]) {
    motion.arrives(way);
    const [id, ...now] = holds(),
      [, from, faint, says] = was.find(([one]) => one === id);
    assert.deepEqual([from, says], [left, ""], `it waited ${left} to the side`);
    assert.ok(faint < 1);
    assert.deepEqual(now.slice(0, 2), [0, 1]);
    was = boxes();
    assert.equal(was.filter(([, , , says]) => says).length, 1);
  }
  setStill(true);
  assert.ok(
    boxes().every(([, left]) => left === undefined),
    "with less motion it only fades",
  );
  setStill(false);
});

test("one section that opens as another shuts starts from the same draw, at the same pace", () => {
  const motion = new Motion(),
    waits = [],
    cx = { notify() {}, spawn() {}, timer: { after: (ms, fn) => waits.push({ ms, fn }) } },
    now = () => {
      motion.on(theme, cx);
      const page = div().children([
        ...motion.folded("a", false, () => ["one"]),
        ...motion.folded("b", true, () => ["two"]),
      ]);
      return ["a", "b"].map((id) => find(page, `${id}-fold`));
    },
    tall = () => now().map((el) => style(el, "h"));
  motion.sizes.set("a", 60);
  motion.swap("a", "b", cx);
  find(now()[1], "b-folded").handlers.on_size_change({ height: 80 }, cx);
  assert.deepEqual(tall(), [60, 0], "neither moves before the other can");
  const soonest = Math.min(...waits.map(({ ms }) => ms));
  for (const { ms, fn } of waits) if (ms === soonest) fn(cx);
  assert.deepEqual(tall(), [0, 80]);
  assert.deepEqual(...now().map((el) => style(el, "transition")));
});

// What an icon that turns shows: which of its drawings can be seen now, once every switch that was due has run.
const drawings = (el) =>
  kids(el)
    .flatMap((layer) =>
      layer.elementId
        ? style(layer, "opacity") && style(kids(layer)[0], "opacity")
          ? [kids(kids(layer)[0])[0].arg]
          : []
        : [layer.arg],
    )
    .map((path) => path.split("/").at(-1));

test("a draw that runs out of memory marks the whole engine unsafe, even after the next draw works", (t) => {
  const motion = new Motion(),
    engine = globalThis.tcEngine;
  const before = engine.exhausted;
  t.after(() => (engine.exhausted = before));
  const cx = { timer: { after() {} } };
  assert.throws(
    () =>
      motion.drawing(cx, () => {
        throw Error("out of memory");
      }),
    /out of memory/,
  );
  assert.equal(
    motion.drawing(cx, () => "page"),
    "page",
  );
  assert.equal(engine.exhausted, true);
});

test("a draw Herdr cut off is drawn again a moment later, and one that finished isn't", () => {
  const motion = new Motion(),
    waits = [];
  let redrawn = 0;
  const cx = {
      notify() {
        redrawn++;
      },
      timer: { after: (ms, fn) => waits.push([ms, fn]) },
    },
    look = () => waits.shift()[1](cx);
  // A draw that's cut off never comes back, which a throw stands in for.
  const cut = () => {
    try {
      motion.drawing(cx, () => {
        throw new Error("interrupted");
      });
    } catch {
      /* Herdr shows its bar */
    }
  };
  assert.equal(
    motion.drawing(cx, () => "page"),
    "page",
  );
  look();
  assert.equal(redrawn, 0);
  cut();
  cut();
  assert.equal(waits.length, 1, "one look, however many draws");
  look();
  assert.equal(redrawn, 1);
  motion.drawing(cx, () => "page");
  look();
  assert.equal(redrawn, 1, "it made it, so nothing more");
  // One that goes on missing is tried less and less often, for as long as its bar would stay.
  const apart = [];
  for (cut(); apart.length < 10; cut()) {
    apart.push(waits[0][0]);
    look();
  }
  assert.deepEqual(apart, [80, 160, 320, 640, 1280, 2560, 5120, 10_000, 10_000, 10_000]);
});

test("what lights up under the pointer does it at once, since Herdr lays out the whole panel at every step of a fade", () => {
  const { cx, on: draw } = moving(),
    moves = (el) => findAll(el, (one) => style(one, "transition") || style(one, "spring")).map((one) => one.elementId);
  for (const on of [false, true, false]) {
    const t = draw(),
      row = lit(t, "row", div()),
      link = shy(t, "row", div().id("link"));
    assert.deepEqual([...moves(row), ...moves(link)], []);
    const light = find(row, "row-lit");
    // Ours stays when a key puts out Herdr's own light, as the link does.
    assert.equal(style(light, "bg") === style(light.hoverStyle, "bg"), on);
    assert.deepEqual(style(link, "opacity"), on ? 1 : 0);
    light.handlers.on_hover(!on, cx);
  }
});

test("what passes under the pointer on a long page lights up once the page has stopped", () => {
  const m = moving(),
    draws = [];
  let moves = true;
  m.motion.scrolling = () => moves;
  m.cx.notify = () => draws.push(1);
  m.motion.lights(m.cx);
  m.motion.lights(m.cx);
  assert.deepEqual([m.waiting(), draws.length], [1, 0], "all the rows that pass share one wait");
  m.next();
  assert.deepEqual([m.waiting(), draws.length], [1, 0]);
  moves = false;
  m.next();
  assert.deepEqual([m.waiting(), draws.length], [0, 1]);
});

test("a pointer over what only lights up draws nothing again, and over what more hangs on it does", () => {
  const { cx, on: draw } = moving();
  let draws = 0;
  cx.notify = () => draws++;
  const pointed = (show, moves = true, id = "row") => {
    const { on_hover, on_mouse_move } = find(show(draw()), `${id}-lit`).handlers;
    draws = 0;
    on_hover(true, cx);
    if (moves) on_mouse_move({}, cx);
    on_hover(false, cx);
    return draws;
  };
  assert.equal(
    pointed((t) => lit(t, "row", div())),
    0,
    "Changes was drawn whole 14 times a second for it",
  );
  assert.equal(
    pointed((t) => lit(t, "row", div()), false),
    1,
    "Herdr leaves one lit that came under a still pointer, like on a page just opened",
  );
  // A row with a card stays lit while that's up, which only a draw can say. With none up there's nothing to say.
  const cards = { rows: new Map([["a", { lights: "row" }]]), on: "a", up: false },
    carded = (change) =>
      pointed((t) => {
        t.motion.tips = Object.assign(new Tips(), { cards: new Set([cards]) });
        const row = lit(t, "row", div());
        change?.();
        return row;
      });
  assert.equal(carded(), 0, "each row of Home's agents had all of them drawn for it");
  assert.equal(
    carded(() => (cards.up = true)),
    2,
    "it came up since the draw",
  );
  assert.equal(carded(), 0, "that draw has it lit");
  assert.equal(
    carded(() => (cards.up = false)),
    2,
    "and it went since",
  );
  cards.rows.set("b", { lights: "own" });
  assert.equal(
    pointed((t) => t.motion.layer("own", { radius: 4, color: t.hover, on: false }), true, "own"),
    2,
    "one whose light its view keeps itself",
  );
  assert.equal(
    pointed((t) => {
      const row = lit(t, "row", div());
      shy(t, "row", div().id("link"));
      return row;
    }),
    2,
  );
});

test("a draw that fails on what the last copy of the panel knew is done over without it, and any other error shows", async () => {
  const { lendTo } = await import("./carry-on.js"), // The copy motion.js has.
    motion = new Motion(),
    cx = { notify() {}, spawn() {}, timer: { after() {} } };
  const own = { board: null },
    draw = () => motion.drawing(cx, () => (own.board ? own.board.rows.length : "starts empty"));
  own.board = {};
  assert.throws(draw, /length/);
  own.board = null;
  lendTo(own, { board: { lines: "in another shape" } });
  assert.equal(draw(), "starts empty");
  own.board = {};
  assert.throws(draw, /length/, "once");
});

test("what a heading says only while it's folded fades as its rows come, and is back once they've gone", () => {
  const motion = new Motion(),
    later = [],
    cx = { notify() {}, timer: { after: (_ms, then) => later.push(then) } },
    next = () => later.shift()(cx),
    seen = (open) => {
      const fades = motion.closing("rows", open);
      return fades && style(fades(div()), "opacity");
    };
  assert.equal(seen(true), null, "with its rows out it isn't there");
  assert.equal(seen(false), undefined, "at rest it's plain");
  motion.fold("rows", true, cx);
  assert.equal(seen(true), 1, "still there in the draw that opens it, or it would have nothing to fade from");
  next();
  assert.equal(seen(true), 0);
  next();
  assert.equal(seen(true), null);
  motion.fold("rows", false, cx);
  assert.equal(seen(false), 0);
  next();
  assert.equal(seen(false), 1);
  next();
  assert.equal(seen(false), undefined);
});

// A place as a thread has it: `isOpen` for the field in it, and else the link that opens it.
function place() {
  const m = moving(),
    draw = (isOpen) => {
      m.on();
      const field = m.motion.trades("p", "field", isOpen),
        link = m.motion.trades("p", "link", !isOpen);
      const all = [
        [field, "Field"],
        [link, "Reply"],
      ].flatMap(([puts, words]) => (puts ? [puts(div()).child(words)] : []));
      return m.motion.eased("p", div().children(all));
    };
  const is = (el) => ({
    tall: style(el, "h"),
    field: style(find(el, "p-field"), "opacity"),
    link: style(find(el, "p-link"), "opacity"),
  });
  return {
    ...m,
    draw,
    now: (isOpen) => is(draw(isOpen)),
    grows: (isOpen, height) => find(draw(isOpen), "p-eased").handlers.on_size_change({ height }, m.cx),
    pace: (el) => el.calls.find(([name, [of]]) => name === "transition" && of === "height")[1][1].duration,
  };
}
const OPENS = { comes: "field", goes: "link" },
  SHUTS = { opens: false, comes: "link", goes: "field" };

test("a field that comes in the place of a link opens its room once, from the height there was, and what goes is over it", () => {
  const p = place();
  p.grows(false, 20);
  assert.deepEqual(p.now(false), { tall: undefined, field: undefined, link: undefined }, "nothing on it at rest");
  p.motion.eases("p", p.cx, OPENS);
  assert.deepEqual(p.now(true), { tall: 20, field: 0, link: 1 }, "it starts as it was");
  p.grows(true, 43);
  assert.equal(p.now(true).tall, 20, "the new height is known, and Herdr moves only what had its size a draw before");
  p.next();
  assert.deepEqual(p.now(true), { tall: 43, field: 1, link: 0 }, "straight to it");
  assert.equal(style(find(p.draw(true), "p-link"), "absolute"), true, "what goes takes no room");
  assert.ok(p.motion.lasts("p") > 0);
  p.next();
  assert.deepEqual(p.now(true), { tall: undefined, field: undefined, link: undefined });
  assert.equal(text(p.draw(true)), "Field");
  assert.equal(p.motion.lasts("p"), 0);
});

test("pressed again on its way it turns around where it is, whichever way it went", () => {
  for (const [first, second, opensLast] of [
    [OPENS, SHUTS, false],
    [SHUTS, OPENS, true],
  ]) {
    const p = place(),
      [before, after] = opensLast ? [43, 20] : [20, 43];
    p.grows(opensLast, before);
    p.motion.eases("p", p.cx, first);
    p.grows(!opensLast, after);
    p.next();
    assert.equal(p.now(!opensLast).tall, after);
    p.motion.eases("p", p.cx, second);
    p.grows(opensLast, before);
    const { tall, field, link } = p.now(opensLast);
    assert.deepEqual([tall, field, link], [before, Number(opensLast), Number(!opensLast)], "with no draw that waits");
    p.next(); // The end of the first one, which is over already.
    assert.equal(p.now(opensLast).tall, before, "and it isn't cut short");
    p.next();
    assert.equal(p.now(opensLast).tall, undefined);
  }
});

test("a place closes quicker than it opens, and as quick as the one that opens beside it", () => {
  const p = place(),
    pace = (how) => {
      p.motion.eases("p", p.cx, how);
      return p.pace(p.draw(false));
    };
  const opens = pace(OPENS),
    shuts = pace(SHUTS);
  assert.ok(shuts < opens && opens <= 200, `${shuts} then ${opens}`);
  assert.equal(pace({ ...SHUTS, along: true }), opens);
});

test("with less motion a place just is what a press made of it", () => {
  const p = place();
  p.grows(false, 20);
  setStill(true);
  try {
    p.motion.eases("p", p.cx, OPENS);
    assert.deepEqual(p.now(true), { tall: undefined, field: undefined, link: undefined });
    assert.equal(text(p.draw(true)), "Field");
    assert.equal(p.waiting(), 0);
  } finally {
    setStill(false);
  }
});

test("what stands around a place that moves asks for no draw at each step of it", () => {
  const p = place();
  let asked = 0;
  p.motion.asks = () => asked++;
  const around = (height) =>
    find(p.motion.eased("around", p.draw(true)), "around-eased").handlers.on_size_change({ height }, p.cx);
  p.motion.eases("p", p.cx, OPENS);
  for (const height of [100, 110, 120]) around(height);
  assert.equal(asked, 0);
  p.grows(true, 43);
  assert.equal(asked, 1, "its own height does");
});

test("what's under a line of a list opens and closes as one, and what has to stay as it closes does", () => {
  const m = moving(),
    row = (id, under = null, open = true) => ({ under, open, draw: () => [div().id(id)] }),
    ids = (rows) => {
      m.on();
      return findAll(div().children(m.motion.underLines(rows)), ({ elementId }) => elementId).map((el) => el.elementId);
    };
  const all = (open) => [row("line"), row("a", "u", open), row("kept"), row("b", "u", open), row("last")];
  assert.deepEqual(ids(all(true)), ["line", "a", "kept", "b", "last"], "at rest they're rows of the list itself");
  m.motion.fold("u", false, m.cx, 40);
  assert.deepEqual(ids(all(false)), ["line", "u-fold", "u-folded", "a", "kept", "last"]);
  m.motion.folds.delete("u");
  assert.deepEqual(ids(all(false)), ["line", "kept", "last"]);
});
