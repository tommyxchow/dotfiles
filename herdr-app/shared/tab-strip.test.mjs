import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { TabStrip, evenly, widest } = await loadMod("../shared/tab-strip.js");
// A clock of its own, so the pauses in a swipe are what the test says.
const clock = () => {
  const due = []; let now = 0;
  const cx = { drawn: 0, notify() { cx.drawn++; }, timer: { after: (ms, run) => { const one = { at: now + ms, run, cancel() { due.splice(due.indexOf(one), 1); } }; due.push(one); return one; } } };
  const real = Date.now;
  return { cx, start: () => { Date.now = () => 1e6 + now; }, stop: () => { Date.now = real; }, wait: (ms) => { now += ms; for (let one; (one = due.filter((d) => d.at <= now).sort((a, b) => a.at - b.at)[0]);) { due.splice(due.indexOf(one), 1); one.run(cx); } } };
};
const row = (run) => { const c = clock(), strip = new TabStrip(); strip.lay({ all: 12, whole: 7, pitch: 130 }); c.start(); try { run({ ...c, strip, turn: (x, more = {}) => strip.wheel({ delta: { x, y: 0 }, touch_phase: "moved", modifiers: {}, ...more }, c.cx) }); } finally { c.stop(); } };

test("tabs keep their width while they fit, then the wide ones give way first", () => {
  assert.equal(widest([80, 150, 230], 460, { least: 128 }), Infinity);
  assert.equal(widest([80, 150, 230], 400, { least: 128 }), 170, "230 gives way alone");
  assert.equal(widest([80, 150, 230], 350, { least: 128 }), 135, "then 150 as well, and 80 stays");
  assert.equal(widest([80, 150, 230], 330, { least: 128 }), null, "and past that they go sideways");
  assert.equal(widest([230], 90, { least: 128 }), 90, "one alone has nowhere to go");
  assert.equal(widest([80, 150, 230], 364, { least: 128, gap: 7 }), 135);
});

test("a row that goes sideways shows whole tabs of one width", () => {
  for (const room of [90, 300, 641, 975, 1300]) for (const gap of [0, 4]) {
    const { whole, each } = evenly(room, { least: 128, gap }), used = whole * (each + gap) - gap;
    assert.ok(used <= room && room - used < whole, `${room}: ${whole} of ${each}`);
    assert.ok(whole === 1 || each >= 128);
  }
});

test("a swipe moves the row with the fingers and rests on whole tabs, the way it was going", () => row(({ strip, turn, wait, cx }) => {
  for (let i = 0; i < 10; i++) { assert.equal(turn(-16), true); wait(8); }
  assert.ok(strip.at > 1.2 && strip.at < 1.3, String(strip.at));
  assert.deepEqual([strip.shows(0), strip.shows(1), strip.shows(8), strip.shows(9)], [false, true, true, false]);
  wait(200); assert.equal(strip.at, 2);
  assert.deepEqual([strip.shows(1), strip.shows(2), strip.shows(8), strip.shows(9)], [false, true, true, false]);
  turn(5); wait(200); assert.equal(strip.at, 2, "a slip goes back");
  turn(40); wait(200); assert.equal(strip.at, 1);
  for (let i = 0; i < 40; i++) turn(-60);
  assert.equal(strip.at, 5, "and it stops at the last tab"); wait(500);
  assert.ok(cx.drawn > 0); assert.equal(strip.moving, null);
}));

test("each notch of a thumb wheel goes on by a tab, and small parts of one add up", () => row(({ strip, turn, wait }) => {
  const notch = (px) => turn(px, { delta_lines: { x: px / 20, y: 0 } });
  notch(-60); assert.equal(strip.at, 1); wait(100);
  notch(-60); assert.equal(strip.at, 2); wait(100);
  notch(60); assert.equal(strip.at, 1); wait(300);
  strip.lay({ all: 12, whole: 7, pitch: 260 }); notch(-20); wait(300); assert.equal(strip.at, 2, "one line is a notch too, however wide the tabs");
  notch(20); wait(300); assert.equal(strip.at, 1); strip.lay({ all: 12, whole: 7, pitch: 130 });
  for (let i = 0; i < 5; i++) { notch(-10); wait(10); }
  assert.ok(strip.at > 1.3 && strip.at < 1.5); wait(200); assert.equal(strip.at, 2);
}));

test("up and down isn't sideways, and one swipe stays one way", () => row(({ strip, turn, wait }) => {
  assert.equal(turn(0, { delta: { x: 0, y: 30 } }), false);
  assert.equal(turn(0, { delta: { x: -20, y: 5 } }), false, "it began as up and down"); wait(300);
  assert.equal(turn(0, { delta: { x: -20, y: 5 } }), true);
  assert.equal(turn(0, { delta: { x: -3, y: 9 } }), true, "it began sideways"); wait(300);
  const was = strip.at;
  assert.equal(turn(0, { delta: { x: 0, y: -60 }, delta_lines: { x: 0, y: -3 }, modifiers: { shift: true } }), true, "Shift with the wheel");
  assert.equal(strip.at, was + 1);
}));

test("a tab that's opened comes into view the shortest way, and stays there as tabs close", () => row(({ strip, cx, wait }) => {
  strip.show(3, cx); assert.equal(strip.at, 0);
  strip.show(9, cx); assert.equal(strip.at, 3);
  strip.show(4, cx); assert.equal(strip.at, 3);
  strip.show(1, cx); assert.equal(strip.at, 1);
  strip.show(11, cx); assert.equal(strip.at, 5); wait(500);
  strip.lay({ all: 9, whole: 7, pitch: 130 }); assert.equal(strip.at, 2);
  strip.lay({ all: 5 }); assert.deepEqual([strip.at, strip.px, strip.shows(4)], [0, 0, true]);
}));

test("in a page that hands over its cx, only the row is drawn again while a swipe moves it", () => row(({ cx, wait }) => {
  const notified = [], page = { new: (_Class, { strip }) => ({ strip }), notify: () => notified.push("page") }, strip = new TabStrip(page);
  cx.notify = (view) => notified.push(view?.strip === strip ? "row" : "page");
  strip.lay({ all: 12, whole: 7, pitch: 130 }); let built = 0; const draw = () => strip.draw(() => `built ${++built}`), swipe = (x) => strip.wheel({ delta: { x, y: 0 }, touch_phase: "moved", modifiers: {} }, cx);
  assert.equal(draw(), "built 1");
  swipe(-20); assert.deepEqual(notified.splice(0), ["page"], "which puts the row on its own"); assert.equal(draw(), strip.view); assert.equal(strip.build(), "built 2");
  swipe(-20); swipe(-20); assert.deepEqual(notified.splice(0), ["row", "row"]);
  strip.pressed(); assert.deepEqual(notified.splice(0), ["page"], "a press on a tab is the page's to draw");
  wait(200); wait(200); assert.equal(notified.at(-1), "page", "and it has the row back at rest"); assert.equal(draw(), "built 3");
  strip.pressed(); assert.equal(notified.splice(0).filter((one) => one === "page").length, 1);
}));
