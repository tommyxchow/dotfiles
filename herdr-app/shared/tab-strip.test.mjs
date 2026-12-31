import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, theme } from "../test/fake-host.mjs";
const { NARROW, TAB_MOST, TabStrip } = await loadMod("../shared/tab-strip.js");

const GAP = 4,
  STEP = 4; // What a width is rounded to.
const near = (wide, want) => wide >= want && wide < want + STEP;
// A row `room` wide with a tab for each of `wants`, by how wide its words are, and a clock.
function row(wants, room, open = 0, zoom = 1, { gap = GAP, button = 80 } = {}) {
  host.reset({ settings: { zoom } });
  const strip = new TabStrip(),
    waits = [],
    cx = { notify() {}, timer: { after: (ms, fn) => (waits.push({ ms, fn }), { cancel() {} }) } },
    r = {
      strip,
      cx,
      room,
      tabs: wants.map((want, i) => ({ id: `t${i}`, name: `name ${i}`, want })),
      open: `t${open}`,
      // How wide each is as it's drawn.
      draw: () => {
        strip.fit(r.tabs, r.room, { of: r.room, open: r.open, gap, button }, cx);
        return r.tabs.map(({ id }) => strip.wide(id));
      },
      over: (on) => (strip.hover(on, cx), r.draw()),
      // The ones in sight, and how much of the row they leave empty.
      sight: () => {
        const wide = r.draw(),
          seen = r.tabs.map((_, i) => i).filter((i) => strip.shows(i));
        return { seen, empty: r.room - 80 - seen.reduce((sum, i) => sum + wide[i] + GAP, -GAP) };
      },
    };
  return r;
}
const took = (all) => all.reduce((sum, one) => sum + one + GAP, -GAP);

test("the left button reaches both ends of a zoomed row and leaves whole tabs in sight", () => {
  const r = row([140, 155, 170, 230, 240, 150, 230], 500, 0, 1.5);
  r.draw();
  const bar = () => r.strip.bar(theme(), "tabs", r.strip.shown)[0],
    cx = { ...r.cx, stop_propagation() {} },
    drag = (x) => {
      bar().handlers.on_mouse_down({ position: { x: 0 } }, cx);
      bar().handlers.on_window_mouse_move({ position: { x }, pressed_button: "left" }, cx);
      bar().handlers.on_window_mouse_up({}, cx);
    };
  drag(2000);
  assert.equal(r.sight().seen.at(-1), 6);
  drag(-2000);
  assert.equal(r.sight().seen[0], 0);
  r.room = 2400;
  r.draw();
  assert.equal(bar(), undefined);
});

test("a bar that disappears during a drag leaves no press for the next row", () => {
  for (const gone of [true, false]) {
    const r = row([180, 180, 180, 180, 180], 400);
    r.draw();
    const press = () => r.strip.bar(theme(), "tabs", r.strip.shown)[0];
    press().handlers.on_mouse_down({ position: { x: 0 } }, { ...r.cx, stop_propagation() {} });
    assert.ok(press().handlers.on_window_mouse_move);
    if (gone) r.strip.gone();
    else {
      r.room = 1400;
      r.draw();
      assert.equal(press(), undefined);
      r.room = 400;
    }
    r.draw();
    assert.equal(press().handlers.on_window_mouse_move, undefined);
    assert.equal(r.strip.moving, null);
  }
});

test("a tab is as wide as what it says, up to the most", () => {
  const [short, middling, long] = row([62, 180, 400], 1000).draw();
  assert.ok(near(short, 62) && near(middling, 180), `${short} and ${middling}`);
  assert.equal(long, TAB_MOST);
});

test("with too little room the widest give way first, all down to one width, and the short ones stay whole", () => {
  const r = row([62, 230, 170, 400, 90], 620),
    wide = r.draw();
  assert.ok(near(wide[0], 62) && near(wide[4], 90));
  assert.equal(new Set(wide.slice(1, 4)).size, 1);
  assert.ok(took(wide) <= 620 && took(wide) > 620 - 3 * STEP, `${took(wide)}`);
  assert.equal(r.strip.fits, true);
});

test("the open name gets up to 400 first, without moving a neighbor under the pointer", () => {
  const r = row([420, 310, 280], 740);
  const wide = r.draw();
  assert.equal(wide[0], 400);
  assert.ok(wide.slice(1).every((px) => px >= NARROW));
  r.over(true);
  r.open = "t1";
  assert.deepEqual(r.draw(), wide);
  assert.ok(near(r.over(false)[1], 310));
});

test("past the least the row goes sideways, and wherever it rests whole tabs fill it from end to end", () => {
  const wants = [62, 230, 170, 400, 90, 300, 300, 75, 220, 180, 64, 240];
  for (const room of [500, 640, 800, 1000])
    for (let open = 0; open < wants.length; open++) {
      const r = row(wants, room, open),
        { seen, empty } = r.sight(),
        wide = r.draw();
      assert.equal(r.strip.fits, false);
      assert.ok(seen.includes(open), `${open} of ${seen} in ${room}`);
      assert.ok(empty >= 0 && empty < STEP, `${empty} left in ${room} at ${r.strip.at}`);
      for (const i of seen) assert.ok(wide[i] >= Math.min(wants[i], NARROW - STEP), `${wide[i]} for ${wants[i]}`);
    }
});

test("twenty short names stay as wide as what they say, and what's left of the row is less than one more", () => {
  const r = row(Array(20).fill(75), 700),
    { seen, empty } = r.sight();
  assert.ok(seen.length > 6 && empty >= 0 && empty < 75 + STEP);
  assert.ok(r.draw().every((px) => near(px, 75)));
});

test("where only one tab shows it's as wide as what it says too", () => {
  const r = row([100, 100, 100], 270, 1);
  assert.equal(r.draw()[1], 100);
  assert.deepEqual(r.sight().seen, [1]);
});

// Herdr puts every box on whole pixels of the screen by itself, so the bits lost over the tabs out of sight would add up.
test("each tab takes whole pixels of the screen, at any zoom and on a screen of 125, 150 or 175 percent", () => {
  for (const zoom of [1, 1.1, 1.2, 1.5])
    for (const room of [900.4, 400]) {
      const { strip, draw } = row([62, 230, 170, 400, 90], room, 0, zoom);
      draw();
      for (const take of strip.last.takes.values())
        for (const screen of [1, 1.25, 1.5, 1.75, 2]) {
          const px = take * zoom * screen;
          assert.ok(Math.abs(px - Math.round(px)) < 1e-6, `${px} at ${zoom} on ${screen}`);
        }
    }
});

test("no tab gets wider than the most as others close, the row gets wider or it was swiped to its end", () => {
  const long = Array(8).fill(300);
  const closed = row(long, 900, 7);
  closed.draw();
  closed.tabs.splice(0, 2);
  const wider = row(long, 900, 7);
  wider.draw();
  wider.room = 1100;
  const swiped = row([...Array(10).fill(75), ...long], 700);
  swiped.over(true);
  swiped.strip.go(99, swiped.cx);
  swiped.over(false);
  const one = row([300, 300, 300], 340);
  for (const [name, r, least] of [
    ["closed", closed, 3],
    ["wider", wider, 4],
    ["swiped", swiped, 4],
    ["one", one, 1],
  ]) {
    const wide = r.draw(),
      { seen, empty } = r.sight();
    assert.ok(Math.max(...wide) <= TAB_MOST, `${name}: ${wide}`);
    assert.ok(seen.length >= least, `${name}: ${seen}`);
    assert.ok(empty < STEP || seen.length === 1, `${name}: ${empty}`);
  }
});

test("a tab that comes where one closed under the pointer ends where that one did, so the next press on a × closes it too", () => {
  const r = row([200, 90, 150, 240], 1000),
    [first, second, third, last] = r.draw();
  r.over(true);
  r.tabs.shift();
  assert.deepEqual(r.draw(), [first, third, last]);
  r.tabs.shift();
  assert.deepEqual(r.draw(), [first, last]);
  r.tabs.shift();
  assert.deepEqual(r.draw(), [first]);
  r.tabs = [{ id: "t1", name: "name 1", want: 90 }];
  assert.deepEqual(r.over(false), [second]);
});

test("closing one after another at the end of a row that goes sideways moves nothing before it, until the pointer leaves", () => {
  for (const wants of [
    [118, 174, 202, 162, 82, 241, 86, 165],
    [220, 90, 180, 240, 110, 200, 140, 230],
  ]) {
    const r = row(wants, 760, 7),
      wide = r.draw(),
      at = () => r.tabs.map((_, i) => r.strip.starts[i] - r.strip.px),
      first = r.strip.at;
    assert.ok(first > 1);
    r.over(true);
    const was = at(),
      ends = was[first + 1] + wide[first + 1];
    for (const left of [7, 6, 5, 4]) {
      r.tabs.splice(first + 1, 1);
      r.open = r.tabs.at(-1).id;
      const now = r.draw();
      if (left - 1 < first + 1) break;
      assert.deepEqual(at().slice(0, first + 2), was.slice(0, first + 2));
      assert.equal(at()[first + 1] + now[first + 1], ends);
    }
    // One out of sight that ends by itself moves nothing either.
    const seen = r.tabs[r.strip.at].id,
      kept = r.strip.wide(seen);
    r.tabs.shift();
    r.draw();
    assert.deepEqual(
      [r.tabs[r.strip.at].id, r.strip.starts[r.strip.at] - r.strip.px, r.strip.wide(seen)],
      [seen, 0, kept],
    );
    r.over(false);
    const { empty } = r.sight();
    assert.ok(r.strip.fits || empty < STEP, `${empty}`);
  }
});

test("a tab out of sight is never wider than the row, or a narrow row would share itself anew under the pointer", () => {
  const r = row([273, 105], 214, 1, 1.75, { gap: 8, button: 84 });
  r.draw();
  const wide = r.over(true);
  r.strip.at = 0.4;
  assert.deepEqual(r.draw(), wide);
});

test("a row either fits with every tab whole, or goes sideways", () => {
  for (const zoom of [1, 1.2, 1.3])
    for (let room = 300; room < 900; room += 0.275)
      for (const wants of [
        [300, 79, 300],
        [90, 300, 140, 300],
      ]) {
        const { strip, draw } = row(wants, room, 0, zoom, { gap: 8 });
        draw();
        assert.equal(strip.fits, !strip.last.sideways, `${wants} in ${room} at ${zoom}`);
      }
});

test("a tab that opens under the pointer takes what's free, and moves the others only where that's too little for it", () => {
  const r = row([200, 220, 240], 850),
    wide = r.over(true);
  r.tabs.push({ id: "new", name: "new", want: 240 });
  const now = r.draw();
  assert.deepEqual(now.slice(0, 3), wide);
  assert.ok(now[3] >= NARROW - STEP && took(now) <= 850, `${now}`);
  assert.ok(r.strip.waits);
  r.tabs.push({ id: "more", name: "more", want: 240 });
  assert.ok(r.draw()[2] < wide[2]);
});

test("only a tab the row had no room for counts as cut, not one whose name got longer since", () => {
  const r = row([80, 80], 900);
  r.draw();
  r.tabs[0] = { id: "t0", name: "longer", want: 220 };
  r.over(true);
  assert.equal(r.strip.cuts("t0"), false);
  const tight = row([80, 300, 300], 500);
  tight.draw();
  assert.deepEqual(
    ["t0", "t1"].map((id) => tight.strip.cuts(id)),
    [false, true],
  );
});

test("under a pointer on the row no tab takes another width as one closes, opens or is renamed, and they do once it left", () => {
  const r = row([200, 220, 240, 200, 210], 700),
    wide = r.draw();
  assert.deepEqual(r.over(true), wide);
  r.tabs.pop();
  assert.deepEqual(r.draw(), wide.slice(0, 4));
  r.tabs[0] = { ...r.tabs[0], want: 60 };
  r.tabs.push({ id: "new", name: "new", want: 72 });
  assert.deepEqual(r.draw(), [...wide.slice(0, 4), 72], "and a new one takes what's free");
  assert.ok(r.strip.waits);
  assert.equal(r.over(false)[0], 60);
  assert.equal(r.strip.waits, false);
  // One there's no room for shares it anew, or it would be out of sight.
  r.over(true);
  r.tabs.push(...[1, 2, 3].map((n) => ({ id: `new${n}`, name: "n", want: 240 })));
  r.open = "new3";
  assert.ok(r.sight().seen.includes(7));
});

test("a pointer on a row that goes sideways moves it with no tab changing width, and the row fills up once it left", () => {
  const r = row([62, 230, 170, 400, 90, 300, 300, 75, 220, 180], 640);
  r.over(true);
  const wide = r.draw();
  r.strip.go(3, r.cx);
  assert.deepEqual(r.draw(), wide);
  r.strip.at = 3.4;
  r.strip.over = false;
  assert.deepEqual(r.draw(), wide, "nor in the middle of a swipe");
  r.strip.at = 4;
  const { seen, empty } = r.sight();
  assert.ok(seen.length && empty < STEP);
});

test("a name that stood gives its tab the new one's room at once, as when you go to another page in it", (t) => {
  let now = 1e6;
  t.mock.method(Date, "now", () => now);
  const r = row([80, 100], 900);
  r.draw();
  now += 5000;
  r.tabs[0] = { id: "t0", name: "Agents", want: 120 };
  assert.equal(r.draw()[0], 120);
  assert.equal(r.draw()[0], 120);
  now += 500;
  r.tabs[0] = { id: "t0", name: "Analytics", want: 140 };
  assert.equal(r.draw()[0], 120, "one right after it waits");
  now += 3000;
  assert.equal(r.draw()[0], 140);
});

test("a page's tab has the room of each page you go to at once, however short the last one was open", (t) => {
  let now = 1e6;
  t.mock.method(Date, "now", () => now);
  const r = row([80, 100], 900),
    goes = (name, want) => {
      now += 500;
      r.tabs[0] = { id: "t0", name, want, settled: true };
      return r.draw()[0];
    };
  goes("Docs", 80);
  assert.equal(goes("Agent cards worth looking at", 240), 240);
  assert.equal(goes("Docs", 80), 80);
});

test("a name that keeps changing moves no other tab, and one that stands takes its room", (t) => {
  let now = 1e6;
  t.mock.method(Date, "now", () => now);
  const r = row([100, 100], 900),
    says = (name, want) => (r.tabs[0] = { id: "t0", name, want });
  r.draw();
  for (let n = 0; n < 30; n++) {
    says(`step ${n}`, 100 + n);
    assert.equal(r.draw()[0], 100);
    now += 1000;
  }
  assert.equal(r.draw()[0], 100);
  now += 3000;
  assert.equal(r.draw()[0], 132);
  says("step 29", 152); // A mark came, which its name hasn't to do with.
  assert.equal(r.draw()[0], 152);
});

test("a swipe follows the fingers over tabs of any width, and stops at the last", () => {
  const r = row([62, 230, 170, 400, 90, 300, 300, 75, 220, 180], 640);
  r.draw();
  let was = 0;
  for (let n = 0; n < 200; n++) {
    r.strip.wheel({ delta: { x: -7, y: 0 } }, r.cx);
    const { px } = r.strip;
    assert.ok(px - was >= 0 && px - was <= 8, `${px - was}`);
    assert.ok(px - was >= 6 || r.strip.at === r.strip.end, `stuck at ${r.strip.at}`);
    was = px;
  }
  assert.equal(r.strip.at, r.strip.end);
});

test("in a page that takes long to draw, a swipe draws the row in a view of its own, and nothing else does", () => {
  const { tabs, cx } = row([200, 220, 240, 200, 210], 500),
    own = {},
    strip = new TabStrip({ notify() {}, new: () => own }),
    timed = { ...cx, notify() {} };
  const draw = () => {
    strip.fit(tabs, 500, { gap: GAP, button: 80 }, timed);
    return strip.draw(() => "the row");
  };
  assert.equal(draw(), "the row");
  strip.wheel({ delta: { x: -30, y: 0 } }, timed);
  assert.equal(draw(), own);
});
