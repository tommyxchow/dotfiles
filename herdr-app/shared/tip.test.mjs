import test from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, kids, loadMod, screen, style, text } from "../test/fake-host.mjs";

const { tipOn, tipRoom } = await loadMod("../shared/tip.js");
const { Motion } = await import("./motion.js");
const { textPx } = await import("./lines.js");
const { TEXT } = await import("./look.js");
const { div } = await import("gpui-kit");
const { theme } = await import("herdr");

const BOX = { pin: { x: 200, y: 400, width: 30, height: 30 }, copy: { x: 240, y: 400, width: 30, height: 30 }, row: { x: 100, y: 380, width: 400, height: 60 } };

const popups = (root) => findAll(root, (n) => Boolean(n.tipLayer)).flatMap((n) => findAll(n.tipLayer, (at) => at.kind === "popup"));

// Controls under a pointer, drawn again on every read. `pass` lets time go by.
function view({ boxes = BOX, ...more } = {}) {
  const motion = new Motion(), waits = [];
  let now = 0;
  // As Herdr's, each is good for the one call it's given to.
  const given = (call) => { let over = false; const valid = () => assert.ok(!over, "cx is no longer valid"), own = { notify: valid, timer: { after: (ms, fn) => { valid(); waits.push({ at: now + ms, fn }); } } }; try { return call(own); } finally { over = true; } };
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } };
  const r = { motion, shown: Object.keys(boxes), words: {} };
  const draw = () => {
    const t = motion.on(theme(), null);
    motion.tipsWithin = "room" in more ? more.room : 1000;
    return div().children(r.shown.map((id) => div().id(id).map(tipOn(t, id, r.words[id] ?? `${id} words`, more))));
  };
  const layer = (root, id) => find(root, id)?.tipLayer, hears = (id, name, ...args) => given((cx) => layer(draw(), id)?.handlers[name]?.(...args, cx));
  const inside = ({ x, y, width, height }, at) => at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;
  let on = new Set();
  // As Herdr says it: what the pointer came onto hears it, and what it left hears that after.
  r.at = (x, y) => {
    const position = { x, y }, next = new Set(r.shown.filter((id) => inside(boxes[id], position)));
    for (const id of next) hears(id, "on_mouse_move", { position, bounds: boxes[id] });
    for (const id of on) if (!next.has(id)) hears(id, "on_hover", false);
    on = next;
  };
  r.onto = (x, y) => { const up = r.popup(); r.at(x, y); findAll(up, (n) => n.handlers?.on_mouse_move)[0].handlers.on_mouse_move({ position: { x, y } }, cx); };
  r.scroll = (id) => hears(id, "on_scroll_wheel", {});
  r.press = (id) => hears(id, "on_mouse_down left", {});
  r.pass = (ms) => { const until = now + ms; for (;;) { const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0]; if (!due) break; waits.splice(waits.indexOf(due), 1); now = due.at; given(due.fn); } now = until; };
  r.popup = () => popups(draw())[0];
  r.frame = screen(draw, cx);
  // Once the next one has taken the last one's place.
  r.says = () => { if (motion.tips?.hand.last) { r.frame(); r.frame(); } const root = draw(), up = popups(root); assert.ok(up.length < 2, "one at a time"); return up.length ? text(up[0]) : ""; };
  r.anchor = () => r.popup().calls.find(([call]) => call === "anchor")[1][0];
  return r;
}

test("the first one waits for the pointer to rest, and the next along a row is there at once", () => {
  const r = view();
  r.at(210, 410); r.pass(599); assert.equal(r.says(), "");
  r.pass(1); assert.equal(r.says(), "pin words");
  r.at(250, 410); assert.equal(r.says(), "copy words");
  r.at(0, 0); r.pass(1000); assert.equal(r.says(), "");
  r.at(210, 410); assert.equal(r.says(), "", "and the wait is back once it has gone");
});

test("along a row of buttons there's a tooltip in every draw, and only ever one", () => {
  const r = view({ boxes: { pin: BOX.pin, copy: BOX.copy } });
  r.at(210, 410); r.pass(1000); r.frame(); assert.deepEqual(r.frame(), ["pin words"]);
  for (const [x, was, now] of [[250, "pin", "copy"], [210, "copy", "pin"]]) {
    r.at(x, 410);
    const draws = [r.frame(), r.frame(), r.frame(), r.frame()], at = draws.findIndex(([shows]) => shows === `${now} words`);
    assert.ok(at > 0 && at < 3, `the next one is there within three draws: ${draws}`);
    assert.deepEqual(draws, draws.map((_shows, i) => [`${i < at ? was : now} words`]), "and until then the last one");
  }
});

test("words that are drawn in the control open only where they're cut", () => {
  const name = "A name as long as this one", drawn = textPx(name, TEXT) * 0.95, box = (width) => ({ name: { x: 200, y: 400, width, height: 18 } });
  for (const [width, says] of [[drawn, ""], [drawn + 200, ""], [drawn / 2, name]]) {
    const r = view({ boxes: box(width), cut: TEXT }); r.words.name = name;
    r.at(205, 405); r.pass(700);
    assert.deepEqual([r.says(), r.motion.tips.over.size], [says, says ? 1 : 0], `${Math.round(width)}px, where a card needn't give way to it either`);
  }
});

test("the gap between two buttons doesn't count as leaving", () => {
  const r = view({ boxes: { pin: BOX.pin, copy: BOX.copy } });
  r.at(210, 410); r.pass(600); r.at(235, 410); r.pass(100); r.at(250, 410);
  assert.equal(r.says(), "copy words");
});

test("a control on a row has the row's words give way to its own, and come back after", () => {
  const r = view();
  r.at(120, 410); r.pass(600); assert.equal(r.says(), "row words");
  r.at(210, 410); assert.equal(r.says(), "pin words");
  r.at(120, 410); assert.equal(r.says(), "row words");
});

test("a press takes it away until the pointer has left and come back", () => {
  const r = view({ boxes: { pin: BOX.pin } });
  r.at(210, 410); r.pass(600); r.press("pin"); assert.equal(r.says(), "");
  r.at(212, 412); r.pass(2000); assert.equal(r.says(), "");
  r.at(0, 0); r.at(210, 410); r.pass(600); assert.equal(r.says(), "pin words");
});

test("scrolling on before it's up keeps it away, and scrolling once it's up takes it away", () => {
  const r = view({ boxes: { pin: BOX.pin } });
  r.at(210, 410); r.pass(300); r.scroll("pin"); r.pass(2000); assert.equal(r.says(), "");
  r.at(0, 0); r.at(210, 410); r.pass(600); assert.equal(r.says(), "pin words");
  r.scroll("pin"); assert.equal(r.says(), "");
});

test("it goes as soon as the pointer moves onto it, since it takes the clicks of what it covers", () => {
  const r = view({ boxes: { pin: BOX.pin } });
  r.at(210, 410); r.pass(600); r.onto(205, 380);
  assert.equal(r.says(), "");
});

test("a press before it's up keeps it from coming up over what the press opened", () => {
  const r = view({ boxes: { pin: BOX.pin } });
  r.at(210, 410); r.pass(300); r.press("pin"); r.pass(2000);
  assert.equal(r.says(), "");
});

test("a control that goes away under the pointer takes its tooltip with it", () => {
  const r = view({ boxes: { pin: BOX.pin } });
  r.at(210, 410); r.pass(600); r.shown = []; r.says(); r.says();
  r.shown = ["pin"]; assert.equal(r.says(), "");
});

test("one that scrolled out from under the pointer is let go at the next move", () => {
  const boxes = { pin: { ...BOX.pin }, copy: { ...BOX.copy } }, r = view({ boxes });
  r.at(210, 410); r.pass(600);
  boxes.pin.y = 700; boxes.copy.x = 200; // The list moved, and Herdr hasn't said the pointer left.
  r.at(210, 412); assert.equal(r.says(), "copy words");
});

test("it opens above, below where that's the window's top, and stays inside its part of the window", () => {
  const near = (box, more) => { const r = view({ boxes: { pin: { width: 30, height: 30, ...box } }, ...more }); r.at(box.x + 5, box.y + 5); r.pass(600); return r.anchor(); };
  assert.equal(near({ x: 200, y: 400 }), "bottom_center");
  assert.equal(near({ x: 200, y: 20 }), "top_center");
  assert.equal(near({ x: 960, y: 400 }), "bottom_right");
  assert.equal(near({ x: 20, y: 400 }, { room: 56 }), "left_center", "beside the folded sidebar");
  assert.equal(near({ x: 50, y: 400 }, { room: 159 }), "left_center", "at the widest it folds at too");
  assert.equal(near({ x: 390, y: 400 }, { room: 56 }), "bottom_center", "but not in a card the folded sidebar opens over the page");
  assert.equal(near({ x: 200, y: 400 }, { below: true }), "top_center", "where a control says so");
});

test("with no width given, it keeps to the window at any zoom", async () => {
  const window = globalThis.window;
  globalThis.window = { viewport_size: () => ({ width: 2000, height: 1000 }) }; host.state.settings.zoom = 2;
  try {
    const at = (x) => { const r = view({ boxes: { pin: { x, y: 800, width: 60, height: 60 } }, room: undefined }); r.at(x + 5, 805); r.pass(600); return r.anchor(); };
    assert.deepEqual([at(400), at(1920)], ["bottom_center", "bottom_right"]);
  } finally { globalThis.window = window; host.reset(); }
});

test("a control with no words is drawn the same, and nothing opens", () => {
  const t = new Motion().on(theme(), null), el = div().id("a");
  assert.equal(tipOn(t, "a", "")(el), el);
  assert.equal(el.tipLayer, null);
});

test("a tooltip follows its words while it's up", () => {
  const r = view({ boxes: { pin: BOX.pin } });
  r.at(210, 410); r.pass(600); r.words.pin = "Unpin";
  assert.equal(r.says(), "Unpin");
});

test("a tooltip given a whole paragraph stops at about seven lines", () => {
  const r = view({ boxes: { pin: BOX.pin } });
  r.words.pin = "word ".repeat(200); r.at(210, 410); r.pass(600);
  assert.ok(r.says().length <= 361 && r.says().endsWith("word…"), r.says().slice(-20));
});

test("no line of it is wider than its box, on a name that doesn't wrap or is cut, and it says all of it", () => {
  const WIDTH = 360, name = "Where the text runs out: a section name far too long for one line, and one that goes on past the end of a second";
  const path = "C:/Users/someone/worktrees/dotfiles/a-very-long-branch-name-with-no-spaces/herdr-app/mods/tc-docs/changes.test.mjs";
  for (const [words, whole] of [[name, name], [path, path], [`${name}\n${path}`, `${name} ${path}`]]) {
    const r = view({ boxes: { pin: BOX.pin } });
    r.words.pin = words; r.at(210, 410); r.pass(600);
    const lines = findAll(r.popup(), (n) => kids(n).some((child) => typeof child === "string")).map(text);
    for (const line of lines) assert.ok(textPx(line, TEXT) * 0.97 < WIDTH - 20, line);
    assert.equal(lines.join("").replaceAll(" ", ""), whole.replaceAll(" ", ""));
  }
});

test("a control in a row takes the pointer only while it's on that row", () => {
  const motion = new Motion(), cx = { notify() {} };
  const draw = () => { const t = motion.on(theme(), null); return div().children(["one", "two"].map((id) => div().id(id).on_hover(motion.hovering(id)).child(div().id(`${id}-time`).map(tipOn(t, `${id}-time`, "Today, 8:36pm", { within: id }))))); };
  const hears = () => { const root = draw(); return ["one", "two"].filter((id) => find(root, `${id}-time`).tipLayer); }, over = (id, on) => find(draw(), id).handlers.on_hover(on, cx);
  assert.deepEqual(hears(), []);
  over("one", true); assert.deepEqual(hears(), ["one"]);
  over("one", false); over("two", true); assert.deepEqual(hears(), ["two"]);
});

test("one in a bar stays inside that bar, at its ends too, and keeps its place as it fades out", () => {
  const motion = new Motion(), waits = [], cx = { notify() {}, timer: { after: (_ms, fn) => waits.push(fn) } };
  const BAR = { x: 300, y: 390, width: 200, height: 36 }, at = { first: 304, middle: 386, last: 468 };
  const draw = () => { const t = motion.on(theme(), null); return div().id("bar").map(tipRoom(t, "bar", 4)).children(Object.keys(at).map((id) => div().id(id).map(tipOn(t, id, "Previous image")))); };
  const popup = () => popups(draw())[0], anchor = () => style(popup(), "anchor");
  const over = (id) => {
    const position = { x: at[id] + 5, y: 400 }, bounds = { x: at[id], y: 394, width: 28, height: 28 };
    find(draw(), id).tipLayer.handlers.on_mouse_move({ position, bounds }, cx); draw().tipRoom.handlers.on_mouse_move({ position, bounds: BAR }, cx);
    motion.tips.on = id;
    return anchor();
  };
  assert.deepEqual(["first", "middle", "last"].map(over), ["bottom_left", "bottom_center", "bottom_right"]);
  draw().tipRoom.handlers.on_mouse_move({ position: { x: 450, y: 392 }, bounds: BAR }, cx); // On between two buttons.
  assert.equal(anchor(), "bottom_right");
  find(draw(), "last").tipLayer.handlers.on_hover(false, cx); motion.tips.on = "last"; // Left, and still fading.
  assert.equal(anchor(), "bottom_right", "and not over the middle once its button has forgotten the pointer");
});

test("a bar whose first and last button stand in by different amounts lines up with each", () => {
  const starts = (x) => {
    const r = view({ boxes: { pin: { x, y: 400, width: 24, height: 24 } } }), t = r.motion.on(theme(), null), position = { x: x + 5, y: 405 };
    r.words.pin = "Back to the page before"; r.at(position.x, position.y); r.pass(600);
    div().map(tipRoom(t, "page-bar", 8, 3)).tipRoom.handlers.on_mouse_move({ position, bounds: { x: 268, y: 390, width: 600, height: 36 } }); r.motion.tips.spot = null;
    return [r.anchor(), x + style(r.popup(), "left")];
  };
  assert.deepEqual([starts(276), starts(841)], [["bottom_left", 276], ["bottom_right", 865]]);
});

test("one under its button at the window's top stays under it as it fades out", () => {
  const r = view({ boxes: { pin: { x: 200, y: 20, width: 30, height: 30 } } });
  r.at(210, 30); r.pass(600); assert.equal(r.anchor(), "top_center");
  r.at(600, 600); r.pass(100); assert.equal(r.anchor(), "top_center");
});

test("one over a wide button is centered, as its label is", () => {
  const r = view({ boxes: { pin: { x: 300, y: 400, width: 162, height: 28 } } });
  r.at(310, 410); r.pass(600); assert.equal(r.anchor(), "bottom_center");
});

test("a bar the pointer isn't in has no say", () => {
  const r = view({ boxes: { pin: { ...BOX.pin } } }), t = r.motion.on(theme(), null);
  div().map(tipRoom(t, "gone", 0)).tipRoom.handlers.on_mouse_move({ position: { x: 205, y: 300 }, bounds: { x: 200, y: 290, width: 100, height: 200 } });
  r.at(210, 410); r.pass(600);
  assert.equal(r.anchor(), "bottom_center");
});

test("a copy button's tooltip opens on the side its row asks for", async () => {
  const { copyButton } = await loadMod("../shared/page.js"), bounds = { x: 400, y: 400, width: 24, height: 24 }, position = { x: 405, y: 405 };
  const opens = (side) => {
    const motion = new Motion(), draw = () => copyButton(motion.on(theme(), null), "copy", { click() {} }, "Copy a link to this doc", side);
    draw().tipLayer.handlers.on_mouse_move({ position, bounds }, { notify() {}, timer: { after() {} } }); motion.tips.on = "copy";
    return style(popups(div().child(draw()))[0], "anchor");
  };
  assert.deepEqual([opens(), opens({ below: true })], ["bottom_center", "top_center"]);
});
