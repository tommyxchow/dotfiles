import test from "node:test";
import { globSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, screen, text } from "../test/fake-host.mjs";
import * as labels from "../test/needless-tips.mjs";

const { Tips, tipOn } = await loadMod("../shared/tip.js");
const { Motion } = await import("./motion.js");
const { HoverCards } = await import("./hover-card.js");
const { Resting } = await import("./held-list.js");
const { pathTip, faceOf, rich } = await import("./tip-face.js");
const { tipNaming } = await import("./session-line.js");
const { AGAIN, LESSONS } = await import("./lessons.js");
const { tellKept, toldKept } = await import("./tell.js");
const { div } = await import("gpui-kit");
const { theme } = await import("herdr");

const BOX = {
  pin: { x: 200, y: 400, width: 30, height: 30 },
  copy: { x: 240, y: 400, width: 30, height: 30 },
  row: { x: 100, y: 380, width: 400, height: 60 },
};

const popups = (root) =>
  findAll(root, (n) => Boolean(n.tipLayer)).flatMap((n) => findAll(n.tipLayer, (at) => at.kind === "popup"));

test("the panel checks catch a distant icon label, a repeated label and a missing one", () => {
  const icon = { kind: "svg", calls: [["size", [14]]] },
    button = { elementId: "example", handlers: { on_click() {} }, calls: [["size", [28]]], children: [icon] },
    named = { ...button, tip: "Close" };
  assert.ok(labels.repeats({ ...named, children: ["Close"] }));
  assert.ok(labels.unnamed(button));
  assert.ok(!labels.unnamed(named));
  assert.ok(!labels.tooWide(named));
  assert.ok(labels.tooWide({ ...named, calls: [["w", [340]]] }));
  assert.ok(labels.tooWide({ ...named, calls: [["w_full", []]], children: [button] }));
  assert.ok(!labels.tooWide({ ...named, calls: [["w_full", []]], children: ["A long title", icon] }));
});

test("pointing anywhere on a picture labels the sign at its right edge, clear of the sign and the caption", async (test) => {
  const { enlarges } = await import("./saved-picture.js");
  const was = globalThis.window;
  test.after(() => {
    globalThis.window = was;
  });
  globalThis.window = { ...was, viewport_size: () => ({ width: 600, height: 500 }) };
  const value = (el, key) => el.calls.find(([name]) => name === key)?.[1][0];
  for (const small of [true, false]) {
    for (const y of [12, 460]) {
      const motion = new Motion(),
        t = motion.on(theme(), null),
        timers = [];
      const cx = { timer: { after: (_, fn) => timers.push(fn) }, notify() {}, stop_propagation() {} };
      let clicks = 0;
      const draw = () => enlarges(t, "photo", div().w(370).h(120), () => clicks++, { small });
      const bounds = { x: 220, y, width: 370, height: 120 };
      draw().tipLayer.handlers.on_mouse_move({ bounds, position: { x: 230, y: y + 8 } }, cx);
      while (timers.length) timers.shift()(cx);
      const photo = draw(),
        mark = find(photo, "photo-mark"),
        [popup] = popups(photo);
      assert.equal(value(popup, "anchor"), y === 12 ? "top_right" : "bottom_right");
      assert.equal(value(popup, "left"), bounds.width - value(mark, "right"));
      assert.equal(value(popup, "top"), value(mark, "top"));
      assert.equal(value(popup, "h"), value(mark, "size"));
      photo.handlers.on_click({}, cx);
      assert.equal(clicks, 1);
      const label = find(popup, "photo-tip-over");
      for (const offset of [53, -20]) {
        label.handlers["on_mouse_down left"]({ position: { x: 560, y: y + offset } }, cx);
        label.handlers.on_click({}, cx);
      }
      assert.equal(clicks, 2, "only the part of the label over the picture takes its click");
      label.handlers["on_mouse_down left"]({ position: { x: 560, y: y + 53 } }, cx);
      find(popups(draw())[0], "photo-tip-over").handlers.on_click({}, cx);
      assert.equal(clicks, 3, "a redraw between press and release keeps the picture press");
    }
  }
});

// Controls under a pointer, drawn again on every read. `pass` lets time go by.
function view({ boxes = BOX, ...more } = {}) {
  const motion = new Motion(),
    waits = [];
  let now = 0;
  // As Herdr's, each is good for the one call it's given to.
  const given = (call) => {
    let over = false;
    const valid = () => assert.ok(!over, "cx is no longer valid"),
      own = {
        notify: valid,
        timer: {
          after: (ms, fn) => {
            valid();
            waits.push({ at: now + ms, fn });
          },
        },
        spawn: valid,
      };
    try {
      return call(own);
    } finally {
      over = true;
    }
  };
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } };
  const r = { motion, shown: Object.keys(boxes), words: {} };
  const draw = () => {
    const t = motion.on(theme(), null);
    motion.tipsWithin = "room" in more ? more.room : 1000;
    return div().children(
      r.shown.map((id) =>
        div()
          .id(id)
          .map(tipOn(t, id, r.words[id] ?? `${id} words`, more)),
      ),
    );
  };
  const layer = (root, id) => find(root, id)?.tipLayer,
    hears = (id, name, ...args) => given((cx) => layer(draw(), id)?.handlers[name]?.(...args, cx));
  const inside = ({ x, y, width, height }, at) => at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;
  let on = new Set();
  // As Herdr says it: what the pointer came onto hears it, and what it left hears that after.
  r.at = (x, y) => {
    const position = { x, y },
      next = new Set(r.shown.filter((id) => inside(boxes[id], position)));
    for (const id of next) hears(id, "on_mouse_move", { position, bounds: boxes[id] });
    for (const id of on) if (!next.has(id)) hears(id, "on_hover", false);
    on = next;
  };
  r.onto = (x, y) => {
    const up = r.popup();
    r.at(x, y);
    findAll(up, (n) => n.handlers?.on_mouse_move)[0].handlers.on_mouse_move({ position: { x, y } }, cx);
  };
  r.scroll = (id) => hears(id, "on_scroll_wheel", {});
  r.press = (id, e = {}) => hears(id, "on_mouse_down left", e);
  r.pass = (ms) => {
    const until = now + ms;
    for (;;) {
      const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      waits.splice(waits.indexOf(due), 1);
      now = due.at;
      given(due.fn);
    }
    now = until;
  };
  r.popup = () => popups(draw())[0];
  r.leaveCard = () => find(r.popup(), "pin-tip-over").handlers.on_hover(false, cx);
  r.frame = screen(draw, cx);
  // Once the next one has taken the last one's place.
  r.says = () => {
    if (motion.tips?.hand.last) {
      r.frame();
      r.frame();
    }
    const root = draw(),
      up = popups(root);
    assert.ok(up.length < 2, "one at a time");
    return up.length ? text(up[0]) : "";
  };
  r.heard = (id) => find(draw(), id).tip;
  r.anchor = () => r.popup().calls.find(([call]) => call === "anchor")[1][0];
  return r;
}

test("words alone never make a hint a command or a path", () => {
  for (const hint of [
    "Not in git yet",
    "3/5 steps done",
    "Opened 12/26",
    "and/or",
    "Approve Bash: echo hello",
    "Quote this in Nav's input for you to finish and send",
  ])
    assert.equal(rich(hint), false, hint);
});
const selections = (el) => findAll(el, (n) => n.calls?.some(([key]) => key === "selectable"));
test("a wrapped command and a wrapped path each have one selection", () => {
  const path = "src/reports/this-is-a-long-name-for-the-report-number-2.js";
  for (const tip of [{ title: path, copy: path }, { code: `node ${path}` }]) {
    const face = faceOf(theme(), tip, { preview: "wrap" });
    assert.equal(selections(face.boxed(true)(div())).length, 1);
  }
});
for (const part of ["color", "icon"])
  test(`preview keeps its ${part}`, () => {
    const t = Object.assign(Object.create(theme()), {
        foreground: "#111111",
        muted: "#555555",
        background: "#ffffff",
        popover: "#ffffff",
      }),
      face = faceOf(
        t,
        { title: "Send to Nav", under: "The second line", rows: [{ label: "Failed", value: "3", color: "#990000" }] },
        { ...tipNaming(t, [{ name: "Nav", app: { icon: "icons/claude.svg" } }]), preview: "send" },
      );
    const root = face.boxed(true)(div());
    if (part === "icon")
      assert.ok(
        findAll(root, (n) => n.kind === "svg").length >
          findAll(find(root, "send-copy"), (n) => n.kind === "svg").length,
      );
    const colors = selections(root).map((n) => n.calls.find(([key]) => key === "text_color")?.[1][0]);
    assert.ok(colors.every(Boolean));
    assert.ok(new Set(colors).size >= 3);
  });
test("a rich preview waits, stays for selection, copies intact and goes when left", () => {
  for (const words of [
    { title: "Build", rows: [{ label: "Tests", value: "17 passed" }] },
    { title: "Run", code: "bun test" },
    pathTip("notes/first.md", "notes/old.md"),
    { title: "Approve Bash: echo hello", under: "Example session", copy: "echo hello" },
    pathTip("notes/first.md"),
    "First\nSecond\nThird",
    { title: "Look", picture: { wide: 80, tall: 40, draw: () => div() } },
  ]) {
    const r = view();
    r.words.pin = words;
    r.at(210, 410);
    r.pass(599);
    assert.equal(r.says(), "");
    r.pass(51);
    const face = find(r.popup(), "pin-tip-over");
    assert.ok(face.handlers.on_hover, JSON.stringify(words));
    assert.ok(findAll(face, (n) => n.calls?.some(([key, [yes]]) => key === "selectable" && yes)).length);
    let copied;
    const cx = {
      notify() {},
      stop_propagation() {},
      write_to_clipboard(value) {
        copied = value;
      },
      timer: { after() {} },
    };
    face.handlers.on_hover(true, cx);
    r.at(0, 0);
    r.pass(1200);
    assert.ok(r.popup());
    find(r.popup(), "pin-tip-copy").handlers.on_click({}, cx);
    assert.equal(copied, words.copy ?? words.code ?? r.heard("pin"));
    r.leaveCard();
    r.pass(500);
    assert.equal(r.says(), "");
  }
});

function opened() {
  const r = view({ boxes: { pin: BOX.pin } });
  r.words.pin = { title: "Run", code: "bun test" };
  r.at(210, 410);
  r.pass(700);
  const face = find(r.popup(), "pin-tip-over");
  const cx = {
    notify() {},
    timer: { after() {} },
    stop_propagation() {
      this.stopped = true;
    },
  };
  return { r, face, cx, tips: r.motion.tips };
}
for (const action of ["on_mouse_down_out", "on_key_down", "on_scroll_wheel"])
  test(`a preview handles ${action}`, () => {
    const { r, face, cx } = opened();
    face.handlers[action]({ key: "escape" }, cx);
    if (action !== "on_scroll_wheel") assert.equal(r.says(), "");
    if (action !== "on_mouse_down_out") assert.ok(cx.stopped);
  });
test("one that covers its control starts at that one's lower edge, takes its press, stays as the pointer goes up it, and has nothing to select", () => {
  const pressed = [],
    r = view({ covers: true, press: () => pressed.push("pin") });
  r.words.pin = { title: "Menu", under: ["The menu opens at once", "Needs you", "Push it?"], onlyRead: true };
  r.at(210, 410);
  r.pass(650);
  const value = (name) => r.popup().calls.find(([key]) => key === name)?.[1][0],
    face = find(r.popup(), "pin-tip-over");
  assert.equal(value("anchor"), "bottom_center");
  assert.equal(value("top"), BOX.pin.height + 6, "the gap a tooltip keeps is taken back, and the control's own height");
  assert.equal(findAll(face, (n) => n.calls?.some(([key, [yes]]) => key === "selectable" && yes)).length, 0);
  face.handlers.on_hover(true, { notify() {}, timer: { after() {} } });
  r.at(0, 0);
  r.pass(2000);
  assert.match(r.says(), /Push it/, "it's read for as long as the pointer is on it");
  face.handlers.on_click({}, { notify() {}, timer: { after() {} } });
  assert.deepEqual(pressed, ["pin"]);
  assert.equal(r.says(), "");
});

test("dragging from a preview onto another row preserves selection and keeps its card closed", async () => {
  const { r, face, cx } = opened(),
    cards = new HoverCards(),
    waits = [];
  const { chosenWords } = await import("./pretty.js");
  const row = cards.card("other", Object.assign(Object.create(theme()), { motion: r.motion }), div(), () =>
    div().child("Other"),
  );
  face.handlers.on_hover(true, cx);
  face.handlers["on_mouse_down left"]({}, cx);
  selections(face)[1].handlers.on_selection_change({ text: "bun test" }, cx);
  r.at(0, 0);
  const context = {
    ...cx,
    timer: {
      after(ms, fn) {
        waits.push(fn);
      },
    },
  };
  row.handlers.on_hover(true, context);
  assert.ok(r.motion.tips.activePreview?.pressed);
  for (let n = 0; n < 8 && waits.length; n++) waits.shift()(context);
  assert.deepEqual([cards.warm, chosenWords()], [false, "bun test"]);
});
test("a send button's preview copies a sentence containing a session name intact", async () => {
  const { actionButton } = await import("./actions.js");
  const { chosenWords, forgetChosen } = await import("./pretty.js");
  forgetChosen();
  const motion = new Motion(),
    waits = [],
    title = "Send to Nav, then open it";
  const cx = {
    notify() {},
    timer: {
      after(ms, fn) {
        waits.push(fn);
      },
    },
  };
  const draw = () =>
    actionButton(motion.on(theme(), null), "send", "send", () => {}, {
      quiet: true,
      does: { title, code: "example" },
      who: [{ name: "Nav", app: { icon: "icons/claude.svg" } }],
    }).tipLayer;
  draw().handlers.on_mouse_move({ position: { x: 12, y: 12 }, bounds: { x: 0, y: 0, width: 120, height: 24 } }, cx);
  for (let n = 0; n < 3; n++) for (const fn of waits.splice(0)) fn(cx);
  const parts = selections(find(draw(), "send-tip-over"));
  for (const part of parts.slice(0, -1)) part.handlers.on_selection_change({ text: text(part) }, cx);
  assert.equal(chosenWords(), title);
});
test("panels route key presses through the same Escape rule", () => {
  const root = new URL("../", import.meta.url);
  const bypass = globSync("{mods/*,shared}/*.js", { cwd: root }).filter((file) => {
    const path = file.replaceAll("\\", "/");
    return (
      path !== "shared/motion.js" &&
      path !== "shared/hover-card.js" &&
      /\.on_key_down\(/.test(readFileSync(new URL(path, root), "utf8"))
    );
  });
  assert.deepEqual(bypass, [], "use panelKeys so Escape dismisses the preview first");
});
test("a different row cannot replace the preview during selection", () => {
  const { r, tips, face, cx } = opened();
  face.handlers["on_mouse_down left"]({}, cx);
  r.at(0, 0);
  const b = view({ boxes: { copy: BOX.copy } });
  b.motion.tips = Object.assign(new Tips(), { group: tips.group });
  b.words.copy = { code: "bun run" };
  b.at(250, 410);
  b.pass(800);
  assert.equal(b.says(), "");
  assert.ok(r.popup());
});
test("a list rests while a row's preview is being read", () => {
  const { tips } = opened();
  const list = new Resting(),
    cards = new HoverCards();
  cards.tips = tips;
  list.cards.add(cards);
  assert.ok(list.resting);
});
for (const action of ["outside", "focus"])
  test(`a card owns its preview press: ${action}`, () => {
    const { tips, face, cx, r } = opened();
    const holder = new HoverCards();
    holder.on = "question";
    holder.warm = holder.up = true;
    holder.keeps = () => true;
    let left = false;
    const root = holder.card("question", r.motion.on(theme(), null), div(), () => div(), {
      outside: () => {
        left = true;
      },
    });
    tips.preview.holder = holder;
    holder.inner.add(tips.preview);
    face.handlers.on_hover(true, cx);
    face.handlers["on_mouse_down left"]({}, cx);
    if (action === "focus") assert.ok(holder.took);
    find(root, "question-inside").handlers.on_mouse_down_out({}, cx);
    assert.equal(left, false);
  });
test("crossing a list of rich previews never opens the ones passed over", () => {
  const r = view({ boxes: { pin: BOX.pin, copy: BOX.copy } });
  r.words.pin = { title: "Pin", under: "Keep it open" };
  r.words.copy = { title: "Run", code: "bun test" };
  r.at(210, 410);
  r.pass(700);
  assert.ok(!find(r.popup(), "pin-tip-over").handlers.on_hover);
  r.at(250, 410);
  r.pass(300);
  assert.equal(r.says(), "");
  r.at(0, 0);
  r.pass(900);
  assert.equal(r.says(), "");
  r.at(250, 410);
  r.pass(700);
  assert.ok(r.says().includes("bun test"));
  r.at(210, 410);
  r.pass(400);
  assert.equal(r.says(), "");
  r.pass(300);
  assert.ok(r.says().includes("Pin"));
});

test("the first one waits for the pointer to rest, and the next along a row is there at once", () => {
  const r = view();
  r.at(210, 410);
  r.pass(599);
  assert.equal(r.says(), "");
  r.pass(1);
  assert.equal(r.says(), "pin words");
  r.at(250, 410);
  assert.equal(r.says(), "copy words");
  r.at(0, 0);
  r.pass(1000);
  assert.equal(r.says(), "");
  r.at(210, 410);
  assert.equal(r.says(), "", "and the wait is back once it has gone");
});

test("no tooltip comes up under a tab that's dragged over the controls", (tt) => {
  tt.after(() => delete globalThis.tcBeside);
  const r = view();
  globalThis.tcBeside = { up: {} };
  r.at(210, 410);
  r.pass(2000);
  assert.equal(r.says(), "");
  globalThis.tcBeside.up = null;
  r.at(0, 0);
  r.at(210, 410);
  r.pass(2000);
  assert.equal(r.says(), "pin words");
});

test("a press that changes its control's words shows them at once, and they go as the pointer does", () => {
  const r = view(),
    now = () => r.motion.tips.now("pin", BOX.pin, { notify() {} });
  r.at(210, 410);
  r.press("pin");
  r.pass(1000);
  assert.equal(r.says(), "", "any other press hides them");
  r.words.pin = "Press again";
  now();
  assert.equal(r.says(), "Press again");
  r.at(0, 0);
  r.pass(1000);
  assert.equal(r.says(), "");
  now();
  assert.equal(r.says(), "Press again", "also for a press nothing came before");
});

test("one with a reason, keys and facts shows all of them, and a screen reader hears the same", () => {
  const r = view();
  r.words.pin = {
    title: "Mark as read",
    keys: ["Ctrl", "K"],
    under: ["Changed since you read it", null],
    rows: [{ label: "CI", value: "failed" }],
  };
  r.at(210, 410);
  r.pass(600);
  const shown = text(r.popup()),
    heard = r.heard("pin");
  for (const words of ["Mark as read", "Ctrl", "K", "Changed since you read it", "CI", "failed"]) {
    assert.ok(shown.includes(words), `${words} shows`);
    assert.ok(heard.includes(words), `${words} is heard`);
  }
});

test("a title that isn't known is asked for once the pointer has rested, and the box stays as wide when it comes", () => {
  const r = view(),
    asked = [];
  const waits = (id) => ({
    title: `${id}.org/a`,
    under: "Opens in your browser",
    looks: (_cx, still) => asked.push({ id, still }),
  });
  r.words = { pin: waits("pin"), copy: waits("copy"), row: null };
  const wide = () => {
    const [box] = findAll(r.popup(), (n) => n.calls?.some(([name, args]) => name === "w" && args[0] > 300));
    return box?.calls.find(([name]) => name === "w")[1][0];
  };
  r.at(210, 410);
  r.pass(500);
  assert.equal(asked.length, 0, "a pointer on its way over asks nothing");
  r.pass(200);
  assert.deepEqual(
    asked.map(({ id }) => id),
    ["pin"],
  );
  assert.ok(asked[0].still());
  const before = wide();
  assert.ok(before > 300);
  r.words.pin = { title: "Pin", under: "pin.org" };
  assert.equal(wide(), before);
  // The next one is there at once, and asked for only when the pointer stays.
  r.at(250, 410);
  r.pass(300);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].still(), false);
  r.at(210, 410);
  r.pass(300);
  assert.equal(wide(), undefined, "come back to, it's as wide as its words");
  r.at(250, 410);
  r.pass(700);
  assert.deepEqual(
    asked.map(({ id }) => id),
    ["pin", "copy"],
  );
});

test("a title in the next paragraph is asked for too, though its words were there at once", () => {
  let now = 0;
  const waits = [],
    asked = [],
    cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } };
  const pass = (ms) => {
    const until = now + ms;
    for (;;) {
      const next = waits.sort((a, b) => a.at - b.at)[0];
      if (!next || next.at > until) break;
      waits.shift();
      now = next.at;
      next.fn(cx);
    }
    now = until;
  };
  const shared = { group: { shows: null }, cards: new Set(), rooms: new Map() };
  const [one, other] = ["one", "other"].map((id, i) => {
    const tips = Object.assign(new Tips(), shared, { own: { entity: id, gone: false } });
    tips.looks.set(id, () => asked.push(id));
    const box = { x: 0, y: 20 * i, width: 50, height: 16 };
    return {
      on: () => tips.move(id, { position: { x: 5, y: 20 * i + 5 }, bounds: box }, cx),
      off: () => tips.leave(id, cx),
    };
  });
  one.on();
  pass(1000);
  one.off();
  pass(20);
  other.on();
  pass(300);
  assert.deepEqual(asked, ["one"], "it may only be passing over");
  pass(700);
  assert.deepEqual(asked, ["one", "other"]);
});

test("a title that takes over from one whose page has closed still comes up", () => {
  const waits = [],
    drawn = [],
    cx = {
      // As Herdr has it: it takes no view that went with its page.
      notify: (view) => {
        if (view === "went") throw new Error("cx.notify(entity) expects a live Entity");
        drawn.push(view ?? "this");
      },
      timer: { after: (_ms, fn) => waits.push(fn) },
    },
    group = { shows: null },
    shared = { group, cards: new Set(), rooms: new Map() },
    [went, here] = ["went", "here"].map((entity) => Object.assign(new Tips(), shared, { own: { entity } }));
  group.shows = went;
  went.hand.last = { by: here };
  here.move("a", { position: { x: 5, y: 5 }, bounds: { x: 0, y: 0, width: 50, height: 16 } }, cx);
  assert.equal(group.shows, here);
  assert.ok(waits.length, "and it still counts to when it opens");
});

test("one of a list you read down has it beside the list, and on the side with room for it", () => {
  const row = { x: 20, y: 400, width: 380, height: 60 },
    r = view({ boxes: { row }, aside: true });
  r.at(100, 420);
  r.pass(700);
  assert.equal(r.anchor(), "left_center", "to the right of it, off the ones over it and under it");
  const plain = view({ boxes: { row } });
  plain.at(100, 420);
  plain.pass(700);
  assert.match(plain.anchor(), /^bottom_/);
});

test("beside a list it has far more words, and with room on neither side of it it's over it after all", () => {
  const words = "It takes a while. ".repeat(40).trim(),
    row = { x: 20, y: 400, width: 380, height: 60 },
    of = (more, viewport) => {
      const was = globalThis.window;
      if (viewport) globalThis.window = { ...was, viewport_size: () => viewport };
      const r = view({ boxes: { row }, ...more });
      r.words.row = words;
      r.at(100, 420);
      r.pass(700);
      const said = [r.anchor(), r.says()];
      globalThis.window = was;
      return said;
    };
  assert.ok(!of({ aside: true })[1].includes("…"));
  assert.ok(of({})[1].includes("…"));
  assert.match(of({ aside: true }, { width: 500, height: 900 })[0], /^(bottom|top)_/);
  assert.match(
    of({ aside: true, below: true }, { width: 500, height: 900 })[0],
    /^top_/,
    "under a pick, clear of its question",
  );
});

test("one that's drawn only with the pointer on its row stays until it has faded, and while the row's card is up", () => {
  const motion = new Motion(),
    t = motion.on(theme(), null),
    cx = { notify() {}, timer: { after() {} } },
    drawn = () =>
      Boolean(
        div()
          .id("pin")
          .map(tipOn(t, "pin", "Pin", { within: "row" })).tipLayer,
      );
  assert.equal(drawn(), false);
  motion.over.add("row");
  assert.equal(drawn(), true);
  motion.tips.now("pin", BOX.pin, cx);
  motion.over.delete("row");
  assert.equal(drawn(), true, "it's up as the pointer leaves the row");
  motion.tips.away();
  assert.equal(drawn(), false);
  motion.tips.cards.add({ up: true, on: "one", rows: new Map([["one", { lights: "row" }]]) });
  assert.equal(drawn(), true, "Herdr can say the pointer left the row as its card opens");
});

const LESSON = { title: "Edit", keys: ["E"], lesson: { name: "test-edit", under: "Or double-click the code" } };
const untaught = () => tellKept(LESSONS, null);

test("reading twice without pressing shortens the next visit, never the one still open", () => {
  untaught();
  const r = view();
  r.words.pin = { title: "Comment", lesson: { name: "picture-comment", under: "Type, click a spot, or drag a box" } };
  for (let visit = 1; visit <= 2; visit++) {
    r.at(210, 410);
    r.pass(600);
    assert.match(r.says(), /drag a box/);
    r.pass(1500);
    assert.deepEqual(toldKept(LESSONS), { "picture-comment": visit });
    r.pass(5000);
    assert.match(r.says(), /drag a box/);
    r.at(0, 0);
    r.pass(500);
  }
  r.at(210, 410);
  r.pass(600);
  assert.equal(r.says(), "Comment");
  r.pass(AGAIN);
  assert.match(r.says(), /drag a box/);
});

test("passing over a lesson ten times never adds up to a read", () => {
  untaught();
  const r = view();
  r.words.pin = LESSON;
  r.at(250, 410);
  r.pass(600);
  for (let i = 0; i < 10; i++) {
    r.at(210, 410);
    assert.match(r.says(), /double-click/);
    r.pass(i === 0 ? 1499 : 100);
    r.at(250, 410);
    r.pass(200);
  }
  r.pass(2000);
  assert.equal(toldKept(LESSONS), null);
  r.at(210, 410);
  r.pass(1500);
  assert.deepEqual(toldKept(LESSONS), { "test-edit": 1 });
});

test("a control that stops teaching while open doesn't finish a read", () => {
  untaught();
  const r = view();
  r.words.pin = LESSON;
  r.at(210, 410);
  r.pass(800);
  assert.match(r.says(), /double-click/);
  r.words.pin = "Stop editing";
  assert.equal(r.says(), "Stop editing");
  r.pass(1500);
  assert.equal(toldKept(LESSONS), null);
});

for (const first of ["one press", "an old saved count"]) {
  test(`${first} plus one read shortens the next visit`, () => {
    untaught();
    const r = view();
    r.words.pin = LESSON;
    if (first === "one press") r.press("pin");
    else tellKept(LESSONS, { "test-edit": 1 });
    r.at(210, 410);
    r.pass(600);
    assert.match(r.says(), /double-click/);
    r.pass(1500);
    r.at(0, 0);
    r.pass(500);
    r.at(210, 410);
    r.pass(600);
    assert.doesNotMatch(r.says(), /double-click/);
  });
}

test("what a tooltip teaches stops once its button was used twice, and its name and keys stay", () => {
  untaught();
  const r = view();
  r.words.pin = { ...LESSON, under: "Changed just now" };
  const shows = () => {
    r.at(210, 410);
    r.pass(600);
    return r.says();
  };
  const uses = (e) => {
    r.press("pin", e);
    r.at(0, 0);
    r.pass(1000);
  };
  assert.match(shows(), /double-click/);
  r.at(0, 0);
  r.pass(1000);
  assert.match(shows(), /double-click/, "a brief glimpse doesn't count");
  uses();
  assert.match(shows(), /double-click/);
  uses({ click_count: 2 });
  assert.match(shows(), /double-click/, "the second press of a double click is the same use");
  uses();
  const known = shows();
  assert.doesNotMatch(known, /double-click/);
  for (const words of ["Edit", "E", "Changed just now"]) assert.ok(known.includes(words), `${words} still shows`);
  assert.match(r.heard("pin"), /double-click/, "a screen reader hears all of it");
  assert.deepEqual(toldKept(LESSONS), { "test-edit": 2 }, "and it's kept for the next start");
});

test("a lesson you know comes back for a pointer that stays, and is short again the next time", () => {
  tellKept(LESSONS, { "test-edit": 2 });
  const r = view();
  r.words.pin = LESSON;
  r.at(210, 410);
  r.pass(600 + AGAIN - 1);
  assert.doesNotMatch(r.says(), /double-click/);
  r.pass(1);
  assert.match(r.says(), /double-click/);
  r.at(0, 0);
  r.pass(1000);
  r.at(210, 410);
  r.pass(600);
  assert.doesNotMatch(r.says(), /double-click/);
  // Going on to the next button before that, it's that one's own time.
  r.pass(AGAIN - 100);
  r.at(250, 410);
  r.pass(200);
  assert.equal(r.says(), "copy words");
  r.at(210, 410);
  assert.doesNotMatch(r.says(), /double-click/);
  untaught();
});

test("one that has only a lesson says nothing once it's known, until the pointer stays", () => {
  tellKept(LESSONS, { "test-only": 2 });
  const r = view();
  r.words.pin = { lesson: { name: "test-only", under: "Nothing goes out until you press Send" } };
  r.at(210, 410);
  r.pass(600);
  assert.equal(r.says(), "");
  r.pass(AGAIN);
  assert.equal(r.says(), "Nothing goes out until you press Send");
  untaught();
});

test("in a card, a control's words come as soon as anywhere, though the pointer still moves a little", () => {
  const r = view(),
    cards = {
      up: true,
      warm: true,
      on: "a",
      rows: new Map(),
      onCard: true,
      going: () => true,
      clears: () => null,
      turned() {},
    };
  r.at(0, 0);
  r.popup();
  r.motion.tips.cards.add(cards);
  r.at(210, 410);
  r.pass(600);
  assert.equal(r.says(), "pin words");
  r.at(0, 0);
  r.pass(1000);
  cards.onCard = false;
  r.at(210, 410);
  r.pass(600);
  assert.equal(r.says(), "", "on its way to a card, it only crosses them");
});
