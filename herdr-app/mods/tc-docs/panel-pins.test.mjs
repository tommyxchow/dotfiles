// The tests here skip the clock ahead by most of an hour in all, and late at night that made today's docs yesterday's.
import "../../test/midday.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  restOn,
  host,
  loadMod,
  find,
  findAll,
  text,
  style,
  storage,
  theme,
  kids,
  saidOf,
  saidNow,
} from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { InputState, ScrollHandle } from "../../test/fake-modules/gpui-base.mjs";
import { keepRows } from "../../test/kept-rows.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { nameSeen } from "../../test/name-seen.mjs";
import { until } from "../../test/patience.mjs";
import {
  DOCS,
  KINDS_OF,
  LONG,
  NOW,
  PLANS,
  SESSION,
  SIDEBAR,
  TRIO,
  WORDY,
  app,
  asked,
  bar,
  button,
  click,
  comes,
  context,
  day,
  docsMod,
  dragged,
  dress,
  finding,
  gone,
  here,
  inMenu,
  keeps,
  key,
  loads,
  lookOf,
  markDone,
  marked,
  move,
  moves,
  now,
  open,
  opened,
  over,
  page,
  partsOf,
  pass,
  passOn,
  pick,
  pinnable,
  press,
  pressed,
  readAll,
  reread,
  row,
  runs,
  says,
  settle,
  skipped,
  statusOf,
  stepping,
  tabbed,
  two,
  viewsIn,
  waiting,
  skip,
} from "../../test/panel.fixture.mjs";

const { placeOf } = await loadMod("tc-docs/comment-store.js");
// Herdr says how tall a title or heading came out up to each place it can break: `lines(words)` is how many lines that is.
function laysOut(page, words, cx, lines = () => 1) {
  for (const n of findAll(page, (n) => n.elementId?.includes?.(`|${words}|`) && n.handlers.on_size_change))
    n.handlers.on_size_change({ width: 600, height: 30 * lines(text(n)) }, cx);
}
// The clock has moved on, for what goes by which came first.
const later = () => {
  skip(3);
  return settle();
};
// How many docs the sidebar is told are unread, which it is right after a draw.
const unreadIn = ({ draw, cx }) => {
  draw();
  cx.soon(cx);
  assert.equal(host.state.shared["tc.docs.unread"], undefined, "a write draws every panel");
  return saidOf("tc.docs.unread") ?? 0;
};
const { docShown } = await loadMod("../shared/doc-tab.js");
test("the list holds a pin or unpin made on another page until the pointer leaves Docs", async () => {
  const p = await pinnable(),
    was = p.parts(),
    pinOf = (name) => find(p.draw(), `pin-row-doc-${key(name)}`);
  comes(p.draw, p.cx);
  p.docs.pin(key("d.md"), true);
  p.rests();
  assert.deepEqual(p.parts(), was);
  assert.equal(pinOf("d.md").tip ?? pinOf("d.md").label, "Unpin", "even after a minute at rest");
  assert.ok(!pinOf("c.md"));
  gone(p.draw, p.cx);
  p.rests();
  assert.equal(p.parts().pinned, "d");
  assert.ok(!pinOf("d.md"), "there its heading says it");
  comes(p.draw, p.cx);
  p.docs.pin(key("d.md"), false);
  p.rests();
  assert.equal(p.parts().pinned, "d");
  gone(p.draw, p.cx);
  p.rests();
  assert.deepEqual(p.parts(), was);
});
test("Pinned is there as the list comes back under a resting pointer, after a search and once the docs are read", async () => {
  const p = await pinnable();
  p.draw();
  comes(p.draw, p.cx);
  p.docs.query = "d";
  p.draw();
  comes(p.draw, p.cx);
  p.press("d.md");
  p.docs.query = "";
  assert.equal(p.parts().pinned, "d");
  const { docs } = p.docs;
  p.docs.pin(key("d.md"), false);
  gone(p.draw, p.cx);
  p.rests();
  p.docs.docs = null;
  p.draw();
  p.docs.resting.here.add("lists");
  p.docs.pin(key("c.md"), true);
  p.draw();
  p.docs.docs = docs;
  assert.equal(p.parts().pinned, "c");
});
test("a search's rows know a pin made elsewhere meanwhile, and a press then lets it go", async () => {
  const p = await pinnable();
  p.press("c.md");
  p.docs.query = "d";
  p.draw();
  localStorage.setItem("tabs.kept", JSON.stringify([key("d.md"), key("c.md")]));
  p.press("d.md");
  assert.deepEqual(JSON.parse(localStorage.getItem("tabs.kept")), [key("c.md")]);
});
test("Pinned folded shut has the red dot while an old question is in it", async () => {
  const p = await pinnable(),
    dotted = () =>
      findAll(find(p.draw(), "more-pinned"), (n) => n.calls?.some(([call, [px]]) => call === "size" && px === 8))
        .length;
  p.press("e.md");
  p.rests();
  click(find(p.draw(), "more-pinned"), p.cx);
  p.rests();
  assert.equal(dotted(), 1);
});
test("a pin in the list is the pin of its tab, and closing the tab keeps it", async () => {
  const p = await pinnable(),
    tab = (name) => p.docs.bar().docs.find((doc) => doc.key === key(name));
  p.docs.show(key("d.md"), p.cx);
  p.docs.show(null, p.cx);
  p.press("d.md");
  assert.equal(tab("d.md").kept, true);
  p.docs.runCommand(`pin=${key("d.md")}`, p.cx);
  p.rests();
  assert.equal(p.parts().pinned, undefined);
  p.docs.runCommand(`pin=${key("d.md")}`, p.cx);
  p.docs.close(key("d.md"), p.cx);
  p.rests();
  assert.deepEqual([tab("d.md").kept, p.parts().pinned], [true, "d"], "its square stays, since it's still pinned");
  p.docs.runCommand(`pin=${key("d.md")}`, p.cx);
  p.rests();
  assert.equal(p.parts().pinned, undefined, "the command does it on one that isn't open too");
  p.docs.runCommand(`pin=${key("d.md")}`, p.cx);
  p.docs.show(key("d.md"), p.cx);
  assert.equal(tab("d.md").kept, true, "and it's pinned as it opens again");
});
test("a pinned doc that moved stays pinned however many move after it, and one that's gone leaves by itself", async () => {
  const p = await pinnable();
  for (const name of ["c.md", "d.md"]) p.press(name);
  p.rests();
  p.files["f.md"] = p.files["d.md"];
  delete p.files["d.md"];
  await p.docs.load(p.cx);
  p.rests();
  assert.equal(p.parts().pinned, "cf");
  host.state.shared["tc.docs.moved"] = {}; // Only so many moves are remembered.
  p.rests();
  assert.equal(p.parts().pinned, "cf");
  delete p.files["c.md"];
  await p.docs.load(p.cx);
  p.rests();
  assert.equal(p.parts().pinned, "f");
});
test("a pin made on another page shows in a list that's up, and the list's next skeleton has room for Pinned", async () => {
  const p = await pinnable({ focused: { pane: "p2", tab: "t1" }, panes: [{ pane: "p2", tab: "t1", mod: "tc-docs" }] });
  p.draw();
  let asked = 0;
  const cx = { ...p.cx, notify: () => asked++ };
  p.docs.seePins(cx);
  p.docs.seePins(cx);
  assert.equal(asked, 0);
  localStorage.setItem("tabs.kept", JSON.stringify([key("d.md")]));
  p.docs.seePins(cx);
  p.docs.seePins(cx);
  assert.equal(asked, 1);
  const heads = () => {
    p.draw();
    p.docs.keepShape();
    return JSON.parse(localStorage.getItem("docs.shape")).parts.map(({ rows, top }) => [rows.length, top]);
  };
  p.rests();
  assert.deepEqual(heads()[0], [1, true]);
  assert.equal(heads().length, 4, "over Still waiting, Unread and the day");
});
test("a change's picture opens over the page that's on screen, or over Home with none, and keeps Home visible", async () => {
  const { openPicture } = await loadMod("../shared/open-page.js");
  const row = await open(DOCS, { props: SIDEBAR, ...SESSION });
  host.ran.length = 0;
  openPicture("/d/two.png");
  const sent = saidNow["tc.docs.open"];
  assert.deepEqual([host.ran[0][0], sent.picture, sent.page, sent.stays], ["tab.new", "/d/two.png", "home", undefined]);
  host.state.panes = [...SESSION.panes, { pane: "p2", mod: "tc-docs", tab: "tab1" }];
  host.ran.length = 0;
  click(button(row.draw(), "home"), row.cx);
  openPicture("/d/two.png");
  const want = saidNow["tc.docs.open"];
  assert.deepEqual([moves(), want.page, want.stays], [[], "home", true]);
  const { docs, draw, cx } = await open(DOCS, { ...here, panes: host.state.panes });
  assert.equal(docs.turnsNow({ ...want, picture: undefined }), true);
  assert.equal(docs.turnsNow(want), false, "a file never opens in the middle of a draw");
  const opened = [];
  docs.openFile = (path) => opened.push(path);
  docs.showPage("home", cx);
  Object.assign(docs, { width: 1000, height: 800 });
  docs.takes(want, cx);
  assert.deepEqual([opened, docs.here()], [["/d/two.png"], "home"]);
  let drawn = 0;
  const own = docs.home.draw;
  docs.home.draw = function (...all) {
    drawn += 1;
    return own.apply(this, all);
  };
  draw();
  assert.equal(drawn, 1);
  docs.openImage({ path: "docs-images/a.png", size: { width: 2000, height: 1000 } });
  docs.zoomed.phase = "open";
  const over = draw();
  assert.equal(drawn, 1, "the picture doesn't rebuild Home");
  assert.ok(find(over, "zoomed"));
  assert.equal(drawn, 2, "Home shows through the dimming");
  docs.zoomed = null;
  draw();
  assert.equal(drawn, 3);
});
// An enlarged image in a 1000 by 800 page, and the pointer over it.
async function enlarged(size = { width: 2000, height: 1000 }) {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  Object.assign(docs, { width: 1000, height: 800 });
  docs.openImage({ path: "docs-images/a.png", size });
  draw(); // The page tells the image its size as it draws.
  const send = (name, event) => find(draw(), "zoomed").handlers[name](event, cx),
    at = (x, y) => ({ local_position: { x, y } });
  return {
    docs,
    draw,
    cx,
    send,
    at,
    click: async (x, y, click_count = 1) => {
      send("on_mouse_down left", { click_count, ...at(x, y) });
      send("on_mouse_up left", { click_count, ...at(x, y) });
      for (let i = 0; i < 400; i++) await null;
      await settle();
    },
    percent: () => text(find(draw(), "zoomed-real")),
  };
}
test("an image opens whole, a click goes to its real size, and a double click shows all of it again", async () => {
  const { docs, click: press, percent } = await enlarged();
  assert.equal(percent(), "48%");
  await press(500, 400);
  await press(500, 400, 2);
  assert.equal(percent(), "100%", "a double click on a whole image is one zoom in, not in and out");
  await press(500, 400);
  await press(500, 400, 2);
  assert.equal(percent(), "48%");
  await press(500, 20);
  assert.equal(docs.zoomed, null, "a click beside it closes it");
});
// A doc with four pictures, the third of them gone, and the first one enlarged by a press on it.
async function gallery(name = "a.md") {
  const pics = ["one", "two", "gone", "one"].map((file, i) => `![Caption ${i + 1}](${file}.png)`);
  const files = { "a.md": `# A\n\n${pics.join("\n\nText.\n\n")}\n`, "b.md": "# B\n\n![Only](one.png)\n" };
  const page = await open(files, here),
    { docs, draw, cx } = page,
    k = key(name);
  Object.assign(docs, { width: 1000, height: 800 });
  docs.show(k, cx);
  draw();
  const hash = docs.doc().hash,
    sizes = { one: { width: 800, height: 400 }, two: { width: 2000, height: 300 } };
  for (const [file, size] of Object.entries(sizes))
    docs.images.set(`${k}|${file}.png`, { hash, path: `docs-images/${file}.png`, size });
  docs.images.set(`${k}|gone.png`, { hash });
  const first = docs.doc().blocks.findIndex((b) => b.kind === "image") + 1;
  click(find(draw(), `image-${k}|${first}`), cx);
  const event = { ...cx, stop_propagation() {} };
  return {
    ...page,
    k,
    event,
    save: async (change) => {
      files[name] = change(files[name]);
      await docs.load(cx);
      draw();
    },
    press: (id) => {
      const el = find(draw(), id);
      el.handlers.on_click?.({}, event);
    },
    keys: (...names) => names.forEach((one) => docs.key({ key: one }, event)),
    says: () => {
      const at = find(draw(), "zoomed-at"),
        words = find(draw(), "zoomed-words");
      return [at && text(at), words && text(words)];
    },
  };
}
test("opening a picture dismisses a hover card already up on the page", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  const id = `doc-${key("report.md")}`;
  assert.ok(restOn(docs.cards, id, draw, cx));
  docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 400 } });
  assert.equal(find(draw(), `${id}-inside`), null);
});
test("the Docs list ignores pointer moves over the picture, including on kept rows", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  const id = `doc-${key("report.md")}`;
  const before = find(draw(), id);
  find(draw(), "docs-list").handlers.on_hover(true, cx);
  before.handlers.on_hover(true, cx);
  assert.equal(docs.over, id);
  docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 400 } });
  let asks = 0;
  const over = { ...cx, notify: () => asks++ };
  for (const row of [before, find(draw(), id)]) row.handlers.on_hover(true, over);
  find(draw(), "docs-list").handlers.on_mouse_move({}, over);
  assert.equal(asks, 0);
  assert.equal(docs.resting.here.size, 0);
  assert.notEqual(docs.over, id);
  docs.closeImage();
  find(draw(), id).handlers.on_hover(true, over);
  assert.equal(docs.over, id);
});
test("the paragraph, title, time and tooltip under a picture never ask for a draw", async () => {
  const { docs, draw, cx, k } = await gallery();
  const index = docs.doc().blocks.findIndex((block) => block.text === "Text.");
  const part = `part-${k}|${index}`;
  docs.zoomed.phase = "open";
  draw();
  const page = docs.behind.view.render(cx);
  let asks = 0;
  const over = { ...cx, notify: () => asks++ };
  for (const id of [part, `title-row-${k}`, "updated"]) {
    const row = find(page, id);
    assert.ok(row, id);
    row.handlers.on_hover?.(true, over);
  }
  const tip = find(page, "updated").tipLayer;
  assert.ok(tip);
  tip.handlers.on_mouse_move?.({ position: { x: 2, y: 4 }, bounds: { x: 0, y: 0, width: 80, height: 24 } }, over);
  assert.equal(asks, 0);
  assert.equal(docs.motion.tips.over.size, 0);
  assert.equal(find(draw(), `comment-${index}`), null);
  assert.ok(find(draw(), "zoomed").handlers.on_window_mouse_move);
  docs.closeImage();
  find(draw(), part).handlers.on_hover(true, over);
  assert.ok(find(draw(), `comment-${index}`));
});
test("Home rows including one kept from before a picture stay quiet until it closes", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.showPage("home", cx);
  Object.assign(docs, { width: 1000, height: 800 });
  let held = 0;
  docs.home.holdRows = () => held++;
  const before = find(draw(), "page-rows");
  docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 400 } });
  const behind = find(draw(), "page-rows");
  for (const row of [before, behind]) {
    row.handlers.on_hover?.(true, cx);
    row.handlers.on_mouse_move?.({}, cx);
  }
  assert.equal(held, 0);
  docs.closeImage();
  before.handlers.on_hover(true, cx);
  assert.equal(held, 1);
});
test("news read by a closed picture no longer wakes Docs", async () => {
  const { wakeReaders } = await loadMod("../shared/lists.js");
  const { docs, cx } = await gallery();
  const live = { ...cx, spawn: (fn) => void fn(live) };
  docs.render(live);
  cx.soon(live);
  await settle();
  const used = new Set(docs.pictureMotion.used);
  docs.closeImage();
  docs.render(live);
  cx.soon(live);
  await settle();
  const only = [...used].find((key) => !docs.motion.used.has(key));
  assert.ok(only);
  let asks = 0;
  live.notify = () => asks++;
  wakeReaders(only);
  await settle();
  assert.equal(asks, 0);
});
test("the doc stays behind the picture without being rebuilt for zoom and pan", async () => {
  const { docs, draw, cx, k } = await gallery();
  docs.zoomed.phase = "open";
  const page = draw();
  assert.ok(find(page, `scroll-${k}`), "the reader stays where it was");
  assert.equal(
    style(find(page, `frame-${k}|${docs.zoomed.set.index + 1}`), "opacity"),
    0,
    "no second copy peeking out",
  );
  assert.ok(findAll(page, (n) => n.view && find(n, `scroll-${k}`)).length, "the reader has its own view");
  const layer = find(page, "zoomed");
  docs.page = () => assert.fail("the picture redrew the reader");
  const at = { local_position: { x: 480, y: 350 } };
  const stage = layer.handlers;
  stage.on_scroll_wheel({ ...at, delta: { x: 0, y: 300 } }, cx);
  const zoom = docs.zoomed.shown();
  assert.ok(zoom.scale > docs.zoomed.fit().scale);
  stage["on_mouse_down left"](at, cx);
  stage.on_window_mouse_move({ pressed_button: "left", local_position: { x: 430, y: 350 } }, cx);
  assert.equal(docs.zoomed.shown().x, zoom.x - 50);
  assert.ok(find(layer, "zoomed-real"));
  draw();
});
test("only the pixels of a picture crossing the top get a line, not its caption or the following text", async () => {
  const { docs, k, draw } = await gallery();
  docs.closeImage();
  const doc = docs.doc(),
    scroll = docs.scrolls.get(k);
  const first = doc.blocks.findIndex((b) => b.kind === "image") + 1;
  for (let i = 0; i <= doc.blocks.length; i++) docs.heights.set(`${k}|${i}`, i === first ? 520 : 90);
  const start = docs.tops(doc)[first];
  const edge = (y) => {
    scroll.y = y;
    return find(draw(), "page-cut");
  };
  assert.equal(edge(0), null);
  assert.equal(edge(start + 12), null);
  assert.ok(edge(start + 40));
  assert.equal(edge(start + 490), null);
  assert.equal(edge(start + 550), null);
});
test("a doc saved under an enlarged picture asks for no draws until the picture closes", async () => {
  const p = await gallery(),
    { docs, draw, cx } = p;
  docs.pieces.waits = () => true; // No piece here ever gets a height, which a page that has come in asks for draws to learn.
  let asked = 0;
  const looks = () => {
    asked = 0;
    for (let i = 0; i < 3; i++) {
      docs.followScroll({ ...cx, notify: () => asked++ });
      draw();
    }
    return asked;
  };
  docs.zoomed.phase = "open";
  draw();
  assert.equal(looks(), 0);
  await p.save((body) => `${body}\n## Questions\n\n1. Which one?\n   - **a. This.** Recommended.\n   - **b. That.**\n`);
  assert.equal(looks(), 0, "the page waits until the picture closes to follow the scroll again");
  docs.zoomed = null;
  draw();
  assert.equal(looks(), 0, "and the first one after has it");
});
test("pictures that come in one by one share their draws, and none shows before it's drawn on its way in", async () => {
  const { docs } = await gallery(),
    timers = [];
  let drew = 0;
  const cx = { notify: () => drew++, timer: { after: (ms, then) => timers.push({ ms, then }) } },
    runs = () => timers.splice(0).map(({ ms, then }) => (then(cx), ms));
  Object.assign(docs, { pictureDraw: 0, picturesAt: 0 });
  docs.motion.comes("a");
  docs.pictureNews(cx);
  for (const id of ["b", "c"]) {
    docs.motion.comes(id);
    docs.pictureNews(cx);
  }
  const there = () => ["a", "b", "c"].map((id) => docs.motion.arrived(id)).join();
  assert.deepEqual([runs(), drew, there()], [[0], 1, "false,false,false"], "the first waits for nothing");
  runs();
  assert.deepEqual([drew, there()], [2, "true,true,true"]);
  docs.pictureNews(cx);
  const [wait] = runs();
  assert.ok(wait > 100 && wait <= 270, `the next waits for others: ${wait}`);
  assert.deepEqual([drew, timers.length], [3, 0], "with nothing that comes in, one draw is enough");
  // The timer can go with the page it was asked for, before the draw or right after it.
  for (const lost of [0, 1]) {
    docs.motion.comes("d");
    docs.pictureNews(cx);
    if (lost) runs();
    timers.length = 0;
    docs.loadAgain(cx);
    assert.equal(timers.length, 0, "not while it can still come");
    Object.assign(docs, { pictureDraw: Math.min(docs.pictureDraw, 1), picturesAt: 1 });
    docs.loadAgain(cx);
    runs();
    runs();
    assert.ok(docs.motion.arrived("d"), `lost at ${lost}`);
  }
});
test("a picture with a light copy follows the theme in the page and enlarged, and a comment's spot stays where it is", async () => {
  const { docs, draw, k, cx } = await gallery();
  const worn = (background, foreground) => {
    const was = theme();
    host.state.theme = new Proxy(was, { get: (_t, name) => ({ background, foreground })[name] ?? was[name] });
  };
  Object.assign(docs.images.get(`${k}|one.png`), { light: "docs-images/one-light.png" });
  const shown = () => {
    const tree = draw();
    return [docs.zoomed?.path, docs.zoomed && find(tree, "zoomed-picture").calls.filter(([name]) => name === "left")];
  };
  worn("#100f0f", "#e6e4d9");
  const [dark, place] = shown();
  worn("#faf9f7", "#100f0f");
  const [light, after] = shown();
  assert.deepEqual([dark, light], ["docs-images/one.png", "docs-images/one-light.png"]);
  assert.deepEqual(after, place);
  assert.equal(docs.seenOn(docs.zoomed, { doc: docs.doc(), index: docs.zoomed.set.index }).file, "one-light.png");
  docs.openImage({
    path: "docs-images/linked.png",
    light: "docs-images/linked-light.png",
    size: { width: 9, height: 9 },
  });
  assert.equal(shown()[0], "docs-images/linked-light.png", "one a link opened too");
  docs.closeImage(cx);
  worn("#100f0f", "#e6e4d9");
  docs.openImage({
    path: "docs-images/linked.png",
    light: "docs-images/linked-light.png",
    size: { width: 9, height: 9 },
  });
  assert.equal(shown()[0], "docs-images/linked.png");
});
test("the enlarged picture steps through the doc's pictures by button and by key, and stops at both ends", async () => {
  const { docs, draw, press, keys, says } = await gallery();
  assert.deepEqual(says(), ["1 of 4", "Caption 1"]);
  keys("left");
  assert.deepEqual(says(), ["1 of 4", "Caption 1"], "nothing before the first");
  press("zoomed-next");
  assert.deepEqual([says(), docs.zoomed.path], [["2 of 4", "Caption 2"], "docs-images/two.png"]);
  keys("right");
  assert.deepEqual(says(), ["3 of 4", null], "one that is gone says so in its place");
  assert.match(text(find(draw(), "zoomed")), /Couldn't show the image “Caption 3”\./);
  press("zoomed-in");
  keys("+");
  assert.deepEqual([says()[0], docs.zoomed.view], ["3 of 4", null], "with nothing to zoom");
  keys("right", "right");
  assert.deepEqual(says(), ["4 of 4", "Caption 4"], "the same file twice is two pictures");
  press("zoomed-prev");
  keys("left");
  assert.deepEqual(says(), ["2 of 4", "Caption 2"]);
});
test("a file that goes missing while it's zoomed in ends the zoom", async () => {
  const { docs, draw, keys, says, k } = await gallery();
  keys("+");
  docs.images.set(`${k}|one.png`, { hash: docs.doc().hash });
  draw();
  assert.deepEqual([docs.zoomed.goal, docs.zoomed.view, says()[0]], [null, null, "1 of 4"]);
});
test("a wheel zooms where the pointer is, in lines or in pixels, and a sideways one moves the image", async () => {
  const { docs, cx, send, at, percent } = await enlarged();
  const wheel = (delta, more = {}) =>
    send("on_scroll_wheel", { delta: { x: 0, y: 0, ...delta }, modifiers: {}, ...at(500, 400), ...more });
  wheel({ y: 60 }, { delta_lines: { x: 0, y: 30 } });
  for (let i = 0; i < 400; i++) await null;
  await settle();
  assert.equal(percent(), "389%");
  const { x } = docs.zoomed.view;
  wheel({ x: 25, y: 3 });
  assert.deepEqual([docs.zoomed.view.x, percent()], [x + 25, "389%"]);
  // Shift turns it sideways too, for a mouse whose turn still comes as up and down.
  wheel({ y: 40 }, { modifiers: { shift: true }, delta_lines: { x: 0, y: 2 } });
  assert.deepEqual([docs.zoomed.view.x, percent()], [x + 65, "389%"]);
  wheel({ x: 99999, y: -9999 }, { modifiers: { control: true } }); // Fingers drift as they pinch.
  assert.equal(percent(), "48%");
  // A smooth mouse and a trackpad say no lines.
  const under = () => (300 - docs.zoomed.shown().x) / docs.zoomed.shown().scale,
    was = under();
  wheel({ y: 300 }, at(300, 400));
  assert.notEqual(percent(), "48%");
  assert.ok(Math.abs(under() - was) < 1);

  docs.key({ key: "escape" }, cx);
  assert.equal(docs.zoomed, null);
});
const counted = (draw) => text(find(draw(), "find-count"));
test("Find in the menu keeps the words of a search that's already open", async () => {
  const opened = await finding("needle");
  click(find(inMenu(opened), "find-open"), opened.cx);
  assert.equal(opened.docs.search.open, true);
  assert.match(counted(opened.draw), /1 of/);
});
test("find counts the matches in the open doc and steps through them, around the ends", async () => {
  const { docs, draw, cx } = await finding("needle");

  assert.equal(counted(draw), "1 of 5");
  docs.search.input.listeners.submit({}, cx);
  assert.equal(counted(draw), "2 of 5");
  docs.search.input.listeners.submit({ shift: true }, cx);
  docs.search.input.listeners.submit({ shift: true }, cx);
  assert.equal(counted(draw), "5 of 5");
  click(find(draw(), "find-next"), cx);
  assert.equal(counted(draw), "1 of 5");
});
test("a match off screen is scrolled to, and one on screen stays put", async () => {
  const { docs, draw, cx } = await finding("needle");
  const doc = docs.doc(),
    scroll = docs.scrolls.get(doc.key);
  draw();
  doc.blocks.forEach((b, i) => docs.heights.set(`${doc.key}|${i + 1}`, b.kind === "h2" ? 60 : 2000));
  docs.heights.set(`${doc.key}|0`, 150);
  scroll.content = 2300;
  scroll.scrolledTo = [];

  docs.search.input.listeners.submit({}, cx);
  draw();
  assert.deepEqual(scroll.scrolledTo, []);

  docs.search.input.listeners.submit({ shift: true }, cx);
  docs.search.input.listeners.submit({ shift: true }, cx);
  const anchor = find(draw(), "scroll-anchor"),
    end = docs.tops(doc).at(-1) + docs.after(doc);
  assert.equal(scroll.scrolledTo.length, 1);
  const at = docs.place(doc, docs.hits(doc).at(-1)),
    top = style(anchor, "top");
  assert.ok(
    at > top && at < top + style(anchor, "h") && top + style(anchor, "h") <= end,
    "the last match's place, not past the end",
  );
});
async function findOverComment({ width, height, title, heading, late, from = 0, source }) {
  const { docs, draw, cx } = await open(
    { "a.md": source ?? `# Plan\n\nFirst.\n\n## ${title}\n\nLater.\n` },
    { ...here, width },
  );
  docs.show(key("a.md"), cx);
  docs.height = height;
  const doc = docs.doc(),
    scroll = docs.scrolls.get(doc.key),
    editor = 186;
  scroll.viewport = height;
  scroll.content = 1800;
  const page = draw(),
    piece = doc.blocks.findIndex((block) => block.text === title) + 1,
    headingBox = find(page, `piece-${doc.key}|${piece}`),
    inset = style(kids(headingBox)[0], "pt") ?? 0;
  for (let i = 0; i <= doc.blocks.length; i++) {
    const measured = i === 0 ? 240 : i === piece ? heading : i < piece ? 582 : 900;
    find(page, `piece-${doc.key}|${i}`).handlers.on_size_change({ width, height: measured }, cx);
  }
  click(find(draw(), "comment-whole"), cx);
  draw();
  typeIn(docs.comments.input, "1\n2\n3\n4\n5\n6\n7\n8", cx);
  const measure = () => find(draw(), `float-${doc.key}-in`).handlers.on_size_change({ width, height: editor }, cx);
  if (!late) measure();
  scroll.y = from;
  press(draw, "ctrl-f", cx);
  docs.comments.input.listeners.blur({}, cx);
  typeIn(docs.search.input, "Target middle", cx);
  if (late) {
    const anchor = find(draw(), "scroll-anchor");
    if (from) assert.equal(anchor, null, "the match starts clear");
    else scroll.y = style(anchor, "top");
    measure();
  }
  const tree = draw(),
    bar = find(tree, "find-bar"),
    above = style(bar, "top") + style(bar, "h"),
    below = height - style(find(tree, `float-${doc.key}`), "bottom") - editor,
    anchor = find(tree, "scroll-anchor"),
    y = anchor ? style(anchor, "top") : scroll.y,
    top = docs.tops(doc)[piece] - y,
    match = docs.place(doc, docs.hits(doc)[0]) - y;
  assert.ok(find(tree, "comment-box"));
  docs.search.input.listeners.blur({}, cx);
  return { above, below, top, match, y, inset };
}
test("Ctrl+F keeps the heading between Find and a whole-doc comment, or just the match if space is tight", async () => {
  const heading = 54;
  for (const [width, height, late, from = 0] of [
    [760, 330],
    [455, 270],
    [760, 300],
    [760, 480],
    [760, 330, true],
    [760, 330, true, 690],
    [760, 480, true, 680],
    [760, 240],
  ]) {
    const { above, below, top, match, y } = await findOverComment({
      width,
      height,
      title: "Target middle",
      heading,
      late,
      from,
    });
    if (below - above >= heading)
      assert.ok(top >= above && top + heading <= below, `heading ${top}–${top + heading} outside ${above}–${below}`);
    else if (below > above) assert.ok(match > above && match < below, `match ${match} outside ${above}–${below}`);
    else assert.ok(match > 0 && match < below, "even with the bars overlapping, the editor leaves the match exposed");
    if (height === 480 && from) assert.equal(y, from, "the editor still leaves the match clear");
    if (height === 480 && !from) assert.ok(Math.abs(match - height / 2) <= 0.5, "the usual jump already fits");
  }
});
test("Find makes room for the matched line of a wrapped heading when only one line fits", async () => {
  const line = 27.5,
    before = 36,
    heading = before + 3 * line + 5;
  const others = "A long section with more than a single line of text in the narrow reader";
  for (const [title, row] of [
    [`Target middle ${others}`, 0],
    [`${others} the Target middle`, 2],
  ]) {
    const { top, above, below } = await findOverComment({ width: 455, height: 270, title, heading });
    const middle = top + before + (row + 0.5) * line;
    assert.ok(middle > above && middle < below, `line ${row + 1} at ${middle} outside ${above}–${below}`);
  }
});
test("Find clears the editor below a wrapped question heading with extra space above it", async () => {
  const title = "2. Target middle A long section with more than a single line of text in the narrow reader",
    ordinary = `# Plan\n\nFirst.\n\n## ${title}\n\nLater.\n`,
    questions = `# Plan\n\nFirst.\n\n## 1. Which way?\n\n- **a. One.** Recommended: quicker.\n- **b. Two.** Nicest.\n\n## ${title}\n\n- **a. One.** Recommended: quicker.\n- **b. Two.** Nicest.\n\nLater.\n`,
    line = 27.5,
    before = 36;
  for (const [source, extra] of [
    [ordinary, 0],
    [questions, 12],
  ]) {
    const { above, below, top, inset } = await findOverComment({
      width: 455,
      height: 270,
      source,
      title,
      heading: before + extra + 3 * line + 5,
    });
    assert.equal(inset, extra, "the fake host draws the expected inset above the heading");
    const center = top + inset + before + line / 2;
    assert.ok(
      Math.abs(center - (above + below) / 2) <= 0.5,
      `line center at ${center} should be centered in ${above}–${below} (inset ${inset})`,
    );
  }
});
test("Ctrl+F opens find, Escape closes it and gives the page the keyboard back", async () => {
  const { draw, cx } = await open(WORDY);
  click(find(draw(), `doc-${key("long.md")}`), cx);

  press(draw, "ctrl-f", cx);
  const drawn = findAll(draw(), (n) => ["find-bar", "page-edge"].includes(n.elementId)).map((n) => n.elementId);
  assert.deepEqual(drawn, ["page-edge", "find-bar"], "over the page's faded edge");
  press(draw, "escape", cx);
  assert.equal(find(draw(), "find-bar"), null);
  assert.deepEqual(host.ran.at(-1), ["page.focus"]);
});
test("find keeps its words for the next doc, and isn't on the list", async () => {
  const { docs, draw, cx } = await finding("match");
  assert.equal(counted(draw), "No results");

  docs.show(key("other.md"), cx);
  assert.equal(counted(draw), "1 of 1");
  docs.show(null, cx);
  assert.equal(find(draw(), "find-bar"), null);
});
test("one command Herdr refuses leaves the row hearing the ones after it", async () => {
  const w = await row(DOCS),
    { wait } = w;
  host.refuse = () => true;
  try {
    host.command(`tc-docs.read=${PLANS}/report.md`);
    await settle();
  } finally {
    host.refuse = null;
  }
  await wait("report.md");
  assert.equal(unreadIn(w), 1);
});
test("a link Claude Code passes on is followed with no page up, and one to a doc that's gone says so", async () => {
  await row(DOCS);
  const said = [];
  host.state.notify = ({ title }) => said.push(title);
  host.command("tc-docs.link=file:///C:/fake/gone/plan.md#two");
  await until(() => said.length); // It looks on the real disk.
  assert.deepEqual(said, ["Couldn't find gone/plan.md"]);
});
test("a session's finished pull request opens in Changes only while that session is in front, and stays open", async () => {
  await row(DOCS);
  const { tellKept } = await loadMod("../shared/tell.js"),
    pull = "https://github.com/ada/shop/pull/12",
    shown = () => host.state.shared["tc-changes.shown"]?.s1?.pull ?? null,
    say = async (command) => {
      host.command(`tc-docs.${command}`);
      await settle();
    };
  tellKept("tc.checkouts", { "github.com/ada/shop": { folder: "/code/shop", on: null } });
  Object.assign(host.state, {
    layout: { children: [{ id: "panel", hidden: false, children: [{ id: "panel-body", active: "changes" }] }] },
    spaces: [{ id: "s1", active: true, tabs: [] }],
    focused: { tab: "tb1", terminal: "t1" },
    panes: [{ pane: "p1", tab: "tb1", terminal: "t1" }],
  });
  await say(`pull=${pull} from t2`);
  assert.equal(shown(), null);
  // From a chat.
  await say(`link=${pull}`);
  assert.deepEqual(host.ran.at(-1), ["open_url", pull]);
  await say("link=https://github.com/ada/other/pull/3");
  assert.deepEqual(host.ran.at(-1), ["open_url", "https://github.com/ada/other/pull/3"]);
  await say(`pull=${pull}`); // What a doc's menu says.
  assert.equal(shown(), pull);
  await say(`pull=${pull}`);
  assert.equal(shown(), pull, "it stays open");
  await say(`link=${pull}#herdr=changes`);
  assert.equal(shown(), null);
  await say(`link=${pull}#herdr=changes`);
  assert.equal(shown(), pull);
  await say(`link=${pull}#herdr=changes`);
  assert.equal(shown(), null);
  // A box in Changes that has the keyboard gets no more letters once another change is up.
  for (const kept of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) kept.box = null; // An earlier test's.
  const { KeepTyping } = await loadMod("../shared/keep-typing.js"),
    keeps = new KeepTyping("tc-changes"),
    box = { value: () => "", selected_range: () => ({ start: 0, end: 0 }) };
  keeps.on(box, () => ({}));
  await say(`pull=${pull} from t1`);
  assert.equal(shown(), null, "not while a comment is being typed");
  keeps.off(box);
  await say(`pull=${pull} from t1`);
  assert.equal(shown(), pull);
  await say(`pull=${pull} from t1`);
  assert.equal(shown(), pull, "saying it twice doesn't close it");
});
test("a doc that asks opens no tab, and is one of those that need you", async () => {
  const w = await row({ "asks.md": DOCS["asks.md"] });
  await w.wait("asks.md");
  await w.wait("asks.md");
  await w.tick();
  assert.deepEqual([w.tabs.length, host.ran], [1, []]);
  assert.deepEqual(
    host.state.shared["tc.docs.needs"].map((doc) => doc.path),
    [`${PLANS}/asks.md`],
  );
  assert.equal(unreadIn(w), 0, "nor is it one to read");
});
test("drawing the sidebar buttons visits none of the 625 docs, even when the unread count changes", async () => {
  const w = await row(DOCS),
    asks = w.docs.docs.find((d) => d.key === key("asks.md")),
    report = w.docs.docs.find((d) => d.key === key("report.md"));
  let visits = 0;
  w.docs.docs = Array.from({ length: 625 }, (_, i) => ({
    ...(i % 2 ? asks : report),
    get key() {
      visits++;
      return `plan-${i}`;
    },
  }));
  const mark = (seen) => {
    host.state.shared["tc.docs"] = { ...host.state.shared["tc.docs"], since: Date.now() + 1, seen };
  };
  mark({ "plan-0": null, "plan-1": null });
  host.state.shared["tc.docs.moved"] = {};
  w.draw();
  assert.equal(visits, 0, "no scan in the draw");
  for (const key of ["tc.docs", "tc.docs.moved", "tc.docs.threads", "tc.docs.comments"])
    assert.ok(w.docs.motion.used.has(key), `a change to ${key} still wakes the buttons`);
  mark({ "plan-0": null, "plan-1": null, "plan-624": null });
  assert.equal(unreadIn(w), 2, "use the latest count after the draw, leaving questions to the Inbox");
  visits = 0;
  assert.equal(unreadIn(w), 2);
  assert.equal(visits, 0, "unchanged buttons need no recount");
  host.state.shared["tc.docs.comments"] = { "plan-2": { list: [{ id: "note", text: "Here" }] } };
  host.state.shared["tc.docs.threads"] = { note: { replies: [{ text: "Fixed" }], seen: 0 } };
  assert.equal(unreadIn(w), 3, "a new reply also changes the count");
  host.state.shared["tc.docs.threads"] = {};
  assert.equal(unreadIn(w), 2);
  assert.match(w.docs.showsNow(), /sidebar.*625/);
});
test("a doc sent with nothing to answer opens no tab and is unread until it's read, whatever its verdict says", async () => {
  const files = {
    "done.md": "# All done\n\nVerdict: good, nothing for you\n\nText.\n",
    "report-nav.md": "# Report: nav\n\nThe menu works.\n",
  };
  const w = await row(files),
    count = () => unreadIn(w),
    status = (name) => statusOf(w, name);
  assert.equal(count(), 0, "saved and not sent, neither is news");
  await w.wait("done.md");
  await w.wait("done.md");
  await w.wait("report-nav.md");
  await w.tick();
  assert.deepEqual([w.tabs.length, host.ran, count()], [1, [], 2]);

  host.state.props = null;
  const main = await page();
  assert.match(text(find(main.draw(), "docs-list")), /Unread2.*All done/s);
  main.docs.show(key("report-nav.md"), main.cx);
  pass(1, main);
  main.docs.show(null, main.cx);
  assert.equal(count(), 2, "a glance at one isn't reading it");
  main.docs.show(key("done.md"), main.cx);
  pass(31, main);
  assert.deepEqual([status("done.md"), count()], ["read", 1]);

  const again = () => w.docs.hear(`wait=${PLANS}/done.md`, w.cx); // The fake gives a command to one listener, now the page.
  await again();
  assert.equal(count(), 1, "sent again as it was read, it's no news");
  files["done.md"] += "\nMore.\n";
  await w.docs.load(w.cx);
  assert.equal(count(), 1, "nor is a save nobody sent");
  await again();
  assert.equal(count(), 2);
});
test("the page bar centers its dot and count with the same padding for one or two digits", async () => {
  const { row } = await stepping(),
    { figuresPx } = await loadMod("../shared/figures.js"),
    { TEXT } = await loadMod("../shared/look.js");
  const padding = [1, 3, 9, 10, 28].map((many) => {
    const rows = Array.from({ length: many }, (_, key) => ({ key, title: `Doc ${key}`, why: "Needs you" })),
      el = find(row.needing(dress(theme()), { rows, unread: 0 }, 800, false, false), "pile-button");
    assert.equal(text(el), String(many));
    assert.ok(style(el, "justify_center"));
    return style(el, "w") - figuresPx(many, TEXT);
  });
  assert.equal(new Set(padding).size, 1);
});
test("Next goes through the docs that need you from the oldest ask, each unanswered one in a tab of its own, and Back returns", async () => {
  const p = await stepping();
  assert.equal(p.count(), "3");
  assert.deepEqual(
    [text(p.next()), p.next().tip],
    ["Next", "Next doc that needs you\nThree"],
    "the one open is the last to ask, so it goes round",
  );
  const seen = [];
  for (let i = 0; i < 3; i++) {
    click(p.next(), p.cx);
    seen.push([p.title(), ...p.names()]);
  }
  assert.deepEqual(seen, [
    ["Three", "one.md", "three.md"],
    ["Two", "one.md", "three.md", "two.md"],
    ["One", "one.md", "three.md", "two.md"],
  ]);
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "Two");
  click(p.next(), { ...p.cx, spawn() {} });
  assert.equal(p.docs.motion.box.way, 1, "it comes from the right, as a link's page does");
});
test("a press that goes nowhere leaves the page as it was", async () => {
  const { docs, cx } = await stepping();
  docs.arrivesUntil = 0;
  const { box } = docs.motion;
  docs.turn(1, docs.here(), cx);
  assert.deepEqual([docs.motion.box, docs.comingIn()], [box, false]);
});
test("a page measures what's out of sight once it's in, but at once where it has a place to get to", async () => {
  const { docs, cx } = await stepping(),
    measures = () => docs.pieces.rests();
  docs.held = null;
  docs.turn(1, key("two.md"), cx);
  docs.held = null;
  assert.equal(measures(), false);
  docs.held = { resuming: true };
  assert.equal(measures(), true, "where you left off");
  docs.held = null;
  docs.arriving = { section: "#one", until: Infinity };
  assert.equal(measures(), true, "the part a link asked for");
  docs.arriving = null;
  docs.arrivesUntil = 0;
  assert.equal(measures(), true);
});
test("a doc left with words in it that haven't gone keeps its tab", async () => {
  const p = await stepping();
  p.docs.runCommand("answer=1a", p.cx);
  click(p.next(), p.cx);
  assert.deepEqual([p.title(), p.names()], ["Three", ["one.md", "three.md"]]);
  p.docs.runCommand("comment=open 0", p.cx);
  p.docs.comments.input.set_value("Not this one");
  p.docs.comments.input.listeners.change?.({}, p.cx);
  click(p.next(), p.cx);
  assert.deepEqual(p.names(), ["one.md", "three.md", "two.md"]);
});
test("the switcher, Today and the doc strip keep their x positions as either dot comes and goes", async () => {
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset();
  const cx = context(),
    row = new PageBar(cx);
  // Compare the horizontal advances up to the strip. The fake host doesn't shape text;
  // each run of unchanged text contributes the same width on both draws.
  const flow = (el) => kids(el).filter((kid) => !style(kid, "absolute"));
  function advance(el) {
    if (typeof el === "string") return el.length;
    const children = flow(el);
    const inside =
      style(el, "w") ??
      style(el, "size") ??
      2 * (style(el, "px") ?? 0) +
        children.reduce((sum, kid) => sum + advance(kid), 0) +
        Math.max(0, children.length - 1) * (style(el, "gap") ?? 0);
    return inside + (style(el, "ml") ?? 0) + (style(el, "mr") ?? 0) + 2 * (style(el, "mx") ?? 0);
  }
  function positions(changed, news) {
    host.state.shared["tc.changed"] = changed ? { docs: [{ key: "d", title: "Remember the filter" }] } : {};
    const bar = row.draw(
      row.motion.on(theme(), cx),
      { pane: "p1", tab: "t1" },
      { page: "docs", today: { phase: "day", news }, docs: [{ key: "one", name: "Orders", on: true }] },
      cx,
    );
    assert.equal(Boolean(find(bar, "changed-docs")), changed);
    if (changed) {
      const trigger = find(bar, "changed-docs");
      const corner = findAll(bar, (el) => kids(el).some((kid) => kid?.elementId === "changed-docs-popover"))[0];
      const left = style(corner, "left");
      const wide = style(find(bar, "page-name"), "w");
      assert.ok(left > wide / 2, "most of the name still goes to the page's front");
      assert.ok(left + (style(trigger, "w") ?? style(trigger, "size")) <= wide, "the arrow still opens the menu");
    }
    assert.equal(Boolean(find(bar, "today-news")), news);
    const line = kids(find(bar, "page-bar"))[0],
      xs = [];
    let x = 0;
    for (const child of flow(line)) {
      if (find(child, "page-name") || find(child, "today-tab")) xs.push(x);
      x += advance(child) + style(line, "gap");
      if (find(child, "today-tab")) return [...xs, x];
    }
    assert.fail("Today is missing");
  }
  for (row.width of [460, 1200]) {
    const plain = positions(false, false);
    for (const news of [false, true]) {
      assert.deepEqual(positions(true, news), plain);
      assert.deepEqual(positions(false, news), plain);
    }
  }
});
test("the row over a page draws while the docs it closed together aren't read yet, and brings them back once they are", async () => {
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset({});
  const cx = context(),
    row = new PageBar(cx),
    draw = (closed) =>
      row.draw(
        row.motion.on(theme(), cx),
        { pane: "p2", tab: "t1" },
        { page: "docs", tools: null, closed, together: 3 },
        cx,
      );
  row.width = 1200;
  assert.ok(find(draw([]), "page-name"));
  row.pages.open = true;
  assert.ok(!find(draw([]), "bring-back"));
  assert.ok(find(draw([{ key: "a", title: "Nav", left: null }]), "bring-back"));
});
test("Home's row has the search in its middle, a door to the one over the window, and in a narrow pane its icon", async () => {
  const { PageBar } = await loadMod("../shared/page-bar.js"),
    { SEARCH } = await loadMod("../shared/search.js");
  host.reset({ keys: [{ section: "global", keys: "ctrl-shift-p", action: "mod.open:tc-search" }] });
  const cx = context(),
    row = new PageBar(cx),
    at = (width, page = "home") => {
      row.width = width;
      return find(row.draw(row.motion.on(theme(), cx), { pane: "p1", tab: "t1" }, { page }, cx), "home-search");
    };
  assert.match(text(at(1200)), /^Search requests, docs and agents/);
  assert.equal(text(at(700)), "Search requests, docs and agents", "without its keys");
  assert.equal(text(at(570)), "Search requests, docs and agents");
  assert.match(at(570).tip, /^Search or run/);
  assert.equal(text(at(500)), "");
  for (const width of [1200, 500]) {
    host.ran = [];
    at(width).handlers.on_click({}, cx);
    assert.deepEqual(host.ran, [[SEARCH.name, SEARCH.args]]);
  }
  // Search opens over the box you pressed, and from the keyboard it has no box to stand over.
  const { told } = await loadMod("../shared/tell.js"),
    { PRESSED_AT } = await loadMod("../shared/search.js"),
    bounds = { x: 900, y: 60, width: 356, height: 28 };
  assert.equal(told(PRESSED_AT), undefined);
  at(1200).handlers["on_mouse_down left"]({ bounds }, cx);
  at(1200).handlers.on_click({}, cx);
  assert.deepEqual(told(PRESSED_AT).box, bounds);
  for (const page of ["agents", "docs", "activity"]) assert.equal(at(1200, page), null, page);
});
// What a doc's tab has to press at its end, from the left.
const tabEnds = (el, key) =>
  [
    [`pintab-${key}`, "pin"],
    [`close-${key}`, "×"],
  ]
    .filter(([id]) => find(el, id))
    .map(([, name]) => name);
test("a pin lets go of its tab where it was pressed, on whichever doc is open, and never turns into a ×", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset({});
  const cx = context(),
    row = new PageBar(cx),
    open = ["one", "two", "three", "four"].map((key, i) => ({ key, name: key, path: key, title: key, on: i === 0 })),
    draw = () => row.docs(row.motion.on(theme(), cx), open, cx),
    pressed = [];
  Object.assign(row, { width: 1200, room: 1000 });
  row.press = (does) => {
    pressed.push(does);
    const [, how, key] = /^(\w+)=(.+)$/.exec(does),
      doc = open.find((one) => one.key === key);
    if (how === "pin") doc.kept = !doc.kept;
  };
  // A press as Herdr hands it out: to what's in the tab first, and then to the tab.
  const press = (id, key, click_count = 1) => {
      const el = draw(),
        on = find(el, id);
      row.motion.hovering(id)(true, cx);
      on.handlers["on_mouse_down left"]?.({ click_count }, cx);
      find(el, `tab-${key}`).handlers["on_mouse_down left"]({ click_count }, cx);
      click(on, cx);
    },
    leaves = (id) => {
      row.motion.hovering(id)(false, cx);
      row.strip.movedAt++;
      for (let look = 0; look < 2; look++) row.settlePin(cx);
    };

  open[0].kept = true;
  assert.equal(style(find(draw(), "pintab-one"), "accessibility_label"), "Unpin");
  for (const over of ["tab-one", "tab-two"]) row.motion.hovering(over)(true, cx);
  assert.deepEqual(tabEnds(draw(), "one"), ["pin"], "pinned, with nothing beside it to close it by");
  press("pintab-one", "one");
  assert.deepEqual(
    [tabEnds(draw(), "one"), open[0].kept],
    [["pin"], false],
    "it lets go there, with no × under the pointer",
  );
  assert.equal(style(find(draw(), "pintab-one"), "accessibility_label"), "Pin");
  press("pintab-one", "one", 2);
  assert.deepEqual([tabEnds(draw(), "one"), open[0].kept], [["pin"], true], "a second quick press pins it again");
  press("pintab-one", "one");
  row.motion.hovering("pintab-one")(false, cx);
  row.strip.movedAt++;
  row.settlePin(cx);
  row.motion.hovering("pintab-one")(true, cx);
  row.settlePin(cx);
  row.settlePin(cx);
  assert.deepEqual(tabEnds(draw(), "one"), ["pin"], "a slip off it changes nothing");
  leaves("pintab-one");
  assert.deepEqual(tabEnds(draw(), "one"), ["×"], "then the × is back, and no pin");

  // Only the open one has its name and pin. One that was pinned already gets them a moment after it's opened.
  const opens = (key) => {
    for (const doc of open) doc.on = doc.key === key;
    draw();
    t.mock.timers.tick(LATEST);
    draw();
  };
  open[1].kept = true;
  opens("two");
  press("pintab-two", "two");
  assert.deepEqual(
    [tabEnds(draw(), "two"), open[1].kept],
    [["pin"], false],
    "the next one's lets go too, and is still there",
  );
  press("pintab-two", "two", 2);
  assert.equal(open[1].kept, true, "to be pinned again");
  press("pintab-two", "two");
  leaves("pintab-two");
  assert.deepEqual(tabEnds(draw(), "two"), ["×"]);

  // What's pinned keeps its pin beside the mark of what waits in it.
  Object.assign(open[0], { kept: true });
  Object.assign(open[1], { kept: true, asks: true, unsent: 2 });
  Object.assign(open[2], { kept: true, unsent: 2 });
  row.motion.over.clear();
  assert.deepEqual([tabEnds(draw(), "two"), tabEnds(draw(), "three")], [["pin"], []]);
  assert.ok(find(draw(), "unsent-three"), "a small one still says what you haven't sent");
  opens("three");
  row.motion.over.clear();
  assert.equal(style(find(draw(), "pintab-three"), "text_color"), theme().foreground);
  assert.ok(!pressed.some((does) => !does.startsWith("pin=")), pressed.join());

  // The second press of two on the × of a tab that went lands on the next one, and does nothing there if that's pinned.
  pressed.length = 0;
  row.motion.hovering("tab-four")(true, cx);
  draw();
  t.mock.timers.tick(200);
  press("close-four", "four");
  press("pintab-three", "three", 2);
  press("pintab-three", "three", 3);
  assert.deepEqual(pressed, ["close=four"], "nor does the third");

  // Herdr doesn't say the pointer is on what came under it as it held still, so only one that moved has left.
  open[2].unsent = 0;
  press("pintab-three", "three");
  row.motion.over.clear();
  for (let look = 0; look < 5; look++) row.settlePin(cx);
  assert.deepEqual([tabEnds(draw(), "three"), open[2].kept], [["pin"], false]);
  row.strip.inside = true;
  press("pintab-three", "three");
  row.motion.over.clear();
  row.strip.hover(false, cx);
  for (let look = 0; look < 2; look++) row.settlePin(cx);
  assert.equal(row.pressedPin, null, "and one that left the row has");
});
test("Forward never moves anything under the pointer: it opens at once under Back, and else once the pointer is off the row", async () => {
  const r = await bar([{ key: "a", on: true }, { key: "b" }]),
    draw = (forward) =>
      r.row.draw(
        r.row.motion.on(theme(), r.cx),
        { pane: "p", tab: "t" },
        { page: "docs", back: true, forward, docs: [{ key: "a", name: "a", on: true }], tools: null },
        r.cx,
      ),
    wide = (forward) => {
      const el = draw(forward),
        [place, rest] = ["forward-place", "forward-rest"].map((id) => style(find(el, id), "w"));
      assert.equal(place + rest, 30, "the tabs have the same room either way");
      return place;
    },
    over = (inside, forward) => find(draw(forward), "page-bar").handlers.on_hover(inside, r.cx);
  assert.equal(wide(false), 0);
  assert.equal(wide(true), 30);
  over(true, true);
  assert.equal(wide(false), 30, "what was pressed stays under the pointer");
  over(false, false);
  assert.equal(wide(false), 0);
  over(true, false);
  assert.equal(wide(true), 0);
  assert.equal(find(draw(true), "forward"), null, "no button where nothing shows");
  r.row.motion.hovering("back")(true, r.cx);
  assert.equal(wide(true), 30);
  assert.ok(find(draw(true), "forward"));
});
test("a doc's tab is as wide as its name and what's at its end, so a short one's pin is right after its word", async () => {
  const long = "Verify customer emails before the first checkout of the day and after returns",
    r = await bar([{ key: "Today", kept: true, on: true }, { key: "FAQ" }, { key: "Checkout totals" }, { key: long }]),
    [today, faq, totals, most] = (r.draw(), r.wide());
  assert.ok(today < 120, `${today}`);
  assert.ok(faq < totals && totals < most, `${faq}, ${totals}`);
  assert.equal(most, 400);
  assert.equal(style(r.tab("Today"), "justify_between"), undefined, "its pin isn't pushed to the far end");
  assert.equal(nameSeen(find(r.draw(), "tab-name-Today")), "Today");
});
test("one doc has the whole row for its title, even past the limit for tabs", async () => {
  const title = "How the refund flow should treat orders that ship in two boxes and come back in one",
    single = await bar([{ key: title, on: true }], 1500);
  assert.equal(nameSeen(find(single.tab(title), `tab-name-${title}`)), title);
  assert.ok(style(single.tab(title), "w") > 400);
  single.row.room = 320;
  assert.match(nameSeen(find(single.tab(title), `tab-name-${title}`)), /…$/);
});
test("unsent comments stay beside the × and keep their tooltip while pointing at the tab", async () => {
  for (const asks of [false, true]) {
    const r = await bar([{ key: "Today", unsent: 2, on: true, asks }, { key: "FAQ" }]);
    assert.ok(find(r.tab("Today"), "unsent-Today"));
    const before = r.wide();
    r.row.motion.hovering("tab-Today")(true, r.cx);
    const tab = r.tab("Today");
    assert.ok(find(tab, "close-Today"));
    const mark = find(tab, "unsent-Today");
    assert.ok(mark);
    mark.tipLayer.handlers.on_mouse_move(
      { position: { x: 66, y: 15 }, bounds: { x: 60, y: 7, width: 16, height: 16 } },
      r.cx,
    );
    r.settle();
    assert.match(text(find(r.tab("Today"), "unsent-Today").tipLayer), /2 comments not sent/);
    assert.deepEqual(r.wide(), before);
    assert.match(nameSeen(find(tab, "tab-name-Today")), /^To/, "the name gives up its end, not the mark");
  }
});
test("moving on a doc after its menu closes brings back the × without a new enter", async () => {
  const r = await bar([{ key: "Today", on: true }, { key: "FAQ" }]);
  const move = { position: { x: 45, y: 14 } };
  r.row.motion.hovering("tab-Today")(true, r.cx);
  r.tab("Today").handlers["on_mouse_down right"](move, r.cx);
  assert.equal(style(find(r.tab("Today"), "close-Today"), "opacity"), 0);
  r.tab("Today").handlers.on_mouse_move(move, r.cx);
  assert.equal(r.row.strip.over, true);
  assert.notEqual(style(find(r.tab("Today"), "close-Today"), "opacity"), 0);
});
test("only a pinned tab has a pin, or any room for one, and only a short name has a little for its ×", async () => {
  const names = ["Today", "FAQ", "Delivery dates"],
    ends = async (kept) => {
      const r = await bar(names.map((key) => ({ key, kept: key === kept, on: key === "FAQ" })));
      for (const key of names) r.row.motion.hovering(`tab-${key}`)(true, r.cx);
      return names.map((key) => tabEnds(r.draw(), key).join());
    };
  assert.deepEqual(await ends(), ["×", "×", "×"]);
  assert.deepEqual(await ends("Today"), ["", "×", "×"], "a small one has room for neither");
  assert.deepEqual(await ends("FAQ"), ["×", "pin", "×"], "the open one has its own");
  const { namePx } = await loadMod("../shared/tab-name.js"),
    r = await bar(names.map((key) => ({ key, on: key === "FAQ" })));
  r.draw();
  assert.equal(r.wide().length, names.length);
  r.wide().forEach((wide, i) => {
    const spare = wide - namePx(names[i], 13),
      most = names[i] === "FAQ" ? 8 : 0; // Past its two ends. Tabs come in steps of 4px.
    assert.ok(
      spare >= 40 + most && spare < 44 + most + 1,
      `${names[i]} has ${spare}px beside it, its picture's 30 included`,
    );
  });
});
test("letting go of the pin of a doc that asks moves neither the pin nor its name until the pointer has left", async () => {
  for (const docs of [[{ key: "Hours", on: true }], [{ key: "Hours", on: true }, { key: "FAQ" }]]) {
    const r = await bar(docs.map((doc) => ({ ...doc, kept: true, asks: true }))),
      tab = () => {
        const el = find(r.draw(), "tab-Hours");
        return [style(el, "w") ?? style(el, "max_w"), nameSeen(find(el, "tab-name-Hours"))];
      },
      was = tab();
    assert.equal(was[1], "Hours");
    click(find(r.draw(), "pintab-Hours"), r.cx);
    assert.deepEqual(tab(), was, `${docs.length} open`);
    r.row.pressedPin = null;
    assert.ok(tab()[0] < was[0], "then only its dot is left");
  }
});
test("a doc's tab holds its width as you open another, point at one, or pin it under the pointer", async () => {
  const docs = [{ key: "Today" }, { key: "Late orders", on: true }, { key: "Delivery dates" }],
    r = await bar(docs),
    was = (r.draw(), r.wide());
  r.row.motion.hovering("tab-Delivery dates")(true, r.cx);
  assert.deepEqual(r.wide(), was, "its × came");
  assert.deepEqual(tabEnds(r.draw(), "Delivery dates"), ["×"]);
  r.row.motion.over.clear();
  for (const on of docs.map(({ key }) => key)) {
    const other = await bar(docs.map((doc) => ({ ...doc, on: doc.key === on })));
    other.draw();
    assert.deepEqual(other.wide(), was, `${on} open`);
  }
  r.row.strip.hover(true, r.cx);
  r.row.press("pin=Late orders");
  r.draw();
  const [pinned, ...others] = r.wide();
  assert.ok(pinned > was[1], "the open one keeps its name as it's pinned, beside its tile and its pin");
  assert.deepEqual(others, [was[0], was[2]], "under the pointer");
});
test("a doc that asks has the same × as any, and a quick press still opens the doc", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await bar([
    { key: "Today", on: true },
    { key: "Notes", asks: true },
  ]);
  r.draw();
  r.row.motion.hovering("tab-Notes")(true, r.cx);
  const tab = r.tab("Notes"),
    cross = find(tab, "close-Notes");
  assert.ok(cross);
  assert.match(nameSeen(find(tab, "tab-name-Notes")), /^No/);
  t.mock.timers.tick(199);
  cross.handlers["on_mouse_down left"]({ click_count: 1 }, r.cx);
  t.mock.timers.tick(1);
  let stopped = false;
  cross.handlers.on_click({}, { ...r.cx, stop_propagation: () => (stopped = true) });
  if (!stopped) click(tab, r.cx);
  assert.deepEqual(r.pressed, ["soon=32 Notes"]);
  cross.handlers["on_mouse_down left"]({ click_count: 1 }, r.cx);
  click(cross, r.cx);
  assert.deepEqual(r.pressed, ["soon=32 Notes", "close=Notes"]);
});
test("a doc's menu takes the pointer away from the ×", async () => {
  const r = await bar([{ key: "Today", on: true }]);
  r.draw();
  r.row.strip.hover(true, r.cx);
  r.row.motion.hovering("tab-Today")(true, r.cx);
  const tab = r.tab("Today");
  tab.handlers["on_mouse_down right"]({ position: { x: 8, y: 8 } }, r.cx);
  assert.equal(style(find(r.tab("Today"), "close-Today"), "opacity"), 0);
  assert.equal(r.row.strip.over, false);
});
test("a doc's tooltip and the fade of its name go by how wide its own tab is", async () => {
  const long = "Verify customer emails before the first checkout of the day and after returns",
    r = await bar([{ key: "Today", on: true }, { key: "Checkout totals" }, { key: long }]),
    seen = (key) => [
      nameSeen(find(r.draw(), `tab-name-${key}`)) === key,
      Boolean(find(r.draw(), `tab-name-${key}`).tipLayer),
    ];
  assert.deepEqual([seen("Today"), seen("Checkout totals")[0], seen(long)[0]], [[true, false], true, false]);
  r.row.room = 330;
  r.draw();
  assert.deepEqual([seen("Today")[0], seen("Checkout totals")[0]], [true, true], "the longest gives way first");
});
test("a doc's tab dragged along the row lands there and stays, and a press that hardly moves still opens it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await dragged([{ key: "one", on: true }, { key: "two" }, { key: "three" }]),
    tab = (key) => find(r.draw(), `tab-${key}`);
  assert.equal(r.draw().handlers.on_window_mouse_move, undefined, "at rest nothing hears the window's moves");
  r.down("two", 300);
  r.move(302);
  assert.equal(r.lifted(), null);
  click(tab("two"), r.cx);
  r.drop();
  r.settle();
  assert.deepEqual(r.pressed, ["soon=32 two"]);

  r.down("one", 50);
  r.move(50 + r.takes("two"));
  assert.equal(style(r.lifted(), "left"), r.takes("two"), "it follows the pointer");
  assert.equal(style(r.lifted(), "bg"), theme().background, "and no name it passes shows through it");
  assert.deepEqual(r.pressed, ["soon=32 two"], "and nothing's kept before the drop");
  r.drop();
  click(tab("one"), r.cx);
  assert.deepEqual(r.pressed, ["soon=32 two", "place=one//three"], "whose release opens nothing");
  assert.deepEqual(
    [r.page(), r.names()],
    [
      ["two", "one", "three"],
      ["two", "one", "three"],
    ],
  );
  r.settle();
  r.settle();
  r.down("two", 50);
  r.move(900);
  r.drop();
  assert.deepEqual([r.pressed.at(-1), r.names()], ["place=two//", ["one", "three", "two"]], "last has none after it");

  // Far over or under the row is a change of mind.
  for (const y of [-80, 120]) {
    r.settle();
    r.settle();
    const many = r.pressed.length;
    r.down("one", 50);
    r.move(400);
    r.move(400, y);
    r.drop();
    assert.equal(r.pressed.length, many);
  }
  // Its pin and its × don't pick it up.
  r.settle();
  r.settle();
  r.row.motion.hovering("tab-one")(true, r.cx);
  const cross = find(r.draw(), "close-one");
  t.mock.timers.tick(200);
  cross.handlers["on_mouse_down left"]({ click_count: 1 }, r.cx);
  r.down("one", 50);
  assert.equal(r.row.drag.press, null);
});
test("pinned tabs stay together at the start, and none goes there while the pointer is on the row", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await dragged([{ key: "Late orders", kept: true }, { key: "b", on: true }, { key: "c" }, { key: "d" }]);
  // The only pinned one has nowhere to go, so it isn't picked up, and another goes no further than after it.
  r.down("Late orders", 50);
  r.move(300);
  assert.equal(r.lifted(), null);
  r.drop();
  r.down("c", 300);
  r.move(10);
  assert.equal(style(r.lifted(), "left"), 0, "the first of its own");
  r.drop();
  assert.deepEqual([r.pressed, r.page()], [["place=c//b"], ["Late orders", "c", "b", "d"]]);
  r.settle();
  r.settle();

  // From its menu, or by Next, the pointer isn't on its pin.
  r.row.strip.hover(true, r.cx);
  r.row.press("pin=d");
  assert.deepEqual(r.names(), ["Late orders", "d", "c", "b"], "at once");
  r.row.press("pin=d");
  r.row.press("place=d//");
  r.row.strip.hover(false, r.cx);
  assert.deepEqual(r.names(), ["Late orders", "c", "b", "d"]);
  r.settle();
  r.settle();

  r.row.press("pin=b");
  assert.deepEqual(r.names(), ["Late orders", "b", "c", "d"]);
  r.settle();
  r.settle();
  r.open("Late orders");
  r.draw();
  t.mock.timers.tick(LATEST);
  r.row.strip.hover(true, r.cx);
  click(find(r.draw(), "pintab-Late orders"), r.cx);
  assert.deepEqual(
    [r.page(), r.names()],
    [
      ["b", "Late orders", "c", "d"],
      ["Late orders", "b", "c", "d"],
    ],
    "not under the pointer",
  );
  r.row.pressedPin = null;
  assert.deepEqual(pinsOf(r).shows, ["Late orders", "b"], "nor beside its pin, on the row");
  const before = r.takes("Late orders");
  r.row.strip.hover(false, r.cx);
  assert.deepEqual(r.names(), ["b", "Late orders", "c", "d"]);
  const freed = before - r.takes("Late orders");
  assert.deepEqual(
    [...r.row.drag.slides.by].filter(([key]) => r.names().includes(key)),
    [
      ["b", before],
      ["c", freed],
      ["d", freed],
    ],
    "it slides there",
  );
});
// The pinned docs of the row as they stand in it: a small one by its letter, the open one by its name, and what's behind the count.
const LATEST = 350; // By when a name has come, however long the doc takes (small-pins.js).
const pinsOf = (r) => {
  const el = find(r.draw(), "pinned-docs");
  return {
    shows: r.row.stood.filter((key) => el && find(el, `tab-${key}`)),
    named: r.row.stood.filter((key) => el && style(find(el, `beside-${key}`) ?? el, "opacity") === 1),
    more: el && find(el, "pin-list-button") ? text(find(el, "pin-list-button")) : null,
  };
};
const pinnedDocs = (many, more = {}) =>
  Array.from({ length: many }, (_, i) => ({ key: `p${i + 1}`, kept: true, ...more[`p${i + 1}`] }));
test("only the open pinned doc has its name, and past a few the rest are behind their count, but for the open one", async () => {
  const on = { on: true },
    seen = async (many, more, others = [{ key: "a", on: !more }, { key: "b" }]) =>
      pinsOf(await bar([...pinnedDocs(many, more), ...others]));
  assert.deepEqual(await seen(1), { shows: ["p1"], named: [], more: null });
  assert.deepEqual(await seen(3, { p2: on }), { shows: ["p1", "p2", "p3"], named: ["p2"], more: null });
  // A fourth takes the room its count would.
  assert.deepEqual((await seen(4)).shows, ["p1", "p2", "p3", "p4"]);
  assert.deepEqual(await seen(5), { shows: ["p1", "p2", "p3"], named: [], more: "+2" });
  assert.deepEqual(await seen(8, { p6: on }), { shows: ["p1", "p2", "p3", "p6"], named: ["p6"], more: "+4" });
  assert.deepEqual(await seen(2, { p1: on }, []), { shows: ["p1", "p2"], named: ["p1"], more: null });
});
test("a pinned doc you leave keeps its name until the pointer is off the row, so what you pressed stays under it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await bar([...pinnedDocs(2, { p1: { on: true } }), { key: "a" }]),
    wide = (key) => style(r.tab(key), "w");
  assert.ok(wide("p1") > 28);
  r.row.strip.hover(true, r.cx);
  r.open("a");
  const held = wide("p1");
  assert.ok(held > 28, `${held}`);
  r.row.strip.hover(false, r.cx);
  r.draw();
  t.mock.timers.tick(LATEST);
  assert.equal(wide("p1"), 28);
});
test("from one pinned doc to another, one name goes in the draw the other comes in, also under the pointer", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await bar([...pinnedDocs(3, { p1: { on: true } }), { key: "a" }]),
    wide = () => ["p1", "p2", "p3"].map((key) => style(r.tab(key), "w"));
  r.row.strip.hover(true, r.cx);
  for (const key of ["p2", "p3", "p1"]) {
    const was = wide();
    r.open(key);
    assert.deepEqual(wide(), was, "all wait for the doc");
    t.mock.timers.tick(LATEST);
    assert.deepEqual(
      [wide().map((px) => px > 28), pinsOf(r).named],
      [["p1", "p2", "p3"].map((one) => one === key), [key]],
    );
  }
});
test("the second press of two that lands on the tab that came under the pointer opens nothing", async () => {
  const r = await bar([{ key: "a", on: true }, { key: "b" }, { key: "c" }]),
    pressed = [];
  r.row.press = (does) => pressed.push(does);
  for (const [key, click_count] of [
    ["b", 1],
    ["c", 2],
    ["c", 1],
  ]) {
    r.tab(key).handlers["on_mouse_down left"]({ click_count, position: { x: 0, y: 0 } }, r.cx);
    r.row.drag.press = null;
    click(r.tab(key), r.cx);
  }
  assert.deepEqual(pressed, ["soon=32 b", "soon=32 c"]);
});
test("a press lights the tab and opens its name before the page has drawn its doc, and the page hears of it right away", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await bar(pinnedDocs(3, { p1: { on: true } })),
    wide = () => ["p1", "p2", "p3"].map((key) => style(r.tab(key), "w") > 28);
  r.row.strip.hover(true, r.cx);
  for (const key of ["p2", "p3"]) {
    click(r.tab(key), r.cx);
    click(r.tab(key), r.cx);
    assert.deepEqual(
      [wide(), r.pressed.splice(0)],
      [["p1", "p2", "p3"].map((one) => one === key), [`soon=240 ${key}`]],
    );
  }
  r.open("p3");
  assert.deepEqual(wide(), [false, false, true]);
  r.open("p1");
  r.draw();
  t.mock.timers.tick(350);
  assert.deepEqual(wide(), [true, false, false], "then the page leads again");

  // A page that never came isn't shown as open.
  click(r.tab("p2"), r.cx);
  assert.deepEqual(wide(), [false, true, false]);
  t.mock.timers.tick(2000);
  r.draw();
  t.mock.timers.tick(350);
  assert.deepEqual(wide(), [true, false, false]);
});
test("a doc closed while another one's press is on its way leaves the row at once, and the press stands", async () => {
  const r = await bar([{ key: "a", on: true }, { key: "b" }, { key: "c" }]);
  click(r.tab("c"), r.cx);
  const a = () => r.tab("a");
  a().handlers["on_mouse_down middle"]({}, r.cx);
  a().handlers["on_mouse_up middle"]({}, r.cx);
  assert.equal(a(), null);
  assert.deepEqual(r.pressed, ["soon=32 c", "close=a"]);
  assert.ok(r.row.ahead.goes?.key === "c");
});
test("what comes after a press on a doc's tab is about that doc, also before it's drawn", async () => {
  const went = async (...then) => {
    const p = await day();
    p.docs.show(key("d1.md"), p.cx);
    p.docs.obey(`press=soon=240 ${key("d2.md")}`, p.cx);
    assert.equal(p.docs.active, key("d1.md"), "the doc waits");
    for (const command of then) p.docs.obey(command, p.cx);
    return p.docs;
  };
  const closed = await went("close");
  assert.ok(!closed.open.includes(key("d2.md")) && closed.open.includes(key("d1.md")));
  assert.equal((await went(`press=soon=240 ${key("d3.md")}`, "back")).active, key("d1.md"));
  for (const press of [
    (docs) => docs.key({ key: "j", keystroke: "j", modifiers: {} }, context()),
    (docs) => docs.sendByKey(context()),
  ]) {
    const docs = await went();
    press(docs);
    assert.equal(docs.active, key("d2.md"), "a key is for the doc its row shows too");
  }
  const home = await went("page=home");
  home.opensNow(context());
  assert.equal(home.here(), "home", "a page you went to since stays");
});
test("a doc that opens a moment after its press takes no keyboard, which may be in a terminal by then", async () => {
  const p = await day(),
    { docs } = p;
  docs.show(key("d1.md"), p.cx);
  docs.render(p.cx);
  let took = 0;
  const { focus } = docs.handle;
  docs.handle.focus = () => took++;
  host.ran.length = 0;
  docs.obey(`press=soon=240 ${key("d2.md")}`, p.cx);
  assert.equal(took, 1, "with the press");
  docs.opensNow(context());
  docs.render(p.cx);
  docs.tick(p.cx);
  docs.handle.focus = focus;
  assert.equal(docs.active, key("d2.md"));
  assert.deepEqual([took, host.ran.filter(([command]) => command === "pane.focus")], [1, []]);
});
test("a press on a doc's tab draws nothing in the page till it's due, and a mouse's Back goes from that doc", async () => {
  const p = await day(),
    { docs } = p;
  docs.show(key("d1.md"), p.cx);
  let draws = 0;
  assert.equal(docs.obey(`press=soon=240 ${key("d2.md")}`, { ...p.cx, notify: () => draws++ }), false);
  assert.equal(draws, 0);
  const el = docs.render(p.cx),
    [back] = findAll(el, (one) => one.handlers?.["on_mouse_down back"]);
  back.handlers["on_mouse_down back"]({}, context());
  assert.equal(docs.active, key("d1.md"), "from the one pressed to the one before");
  assert.deepEqual(docs.future, [key("d2.md")]);
});
test("as one of the docs closes, the rest start where they were and as wide, side by side", async () => {
  const r = await bar([{ key: "a", on: true }, { key: "a longer name" }, { key: "c" }, { key: "d" }]),
    were = new Map(["a", "c", "d"].map((key) => [key, r.from(key)])),
    wide = r.takes("c");
  r.close("a longer name");
  r.draw();
  const { slides } = r.row.drag;
  for (const key of ["c", "d"]) assert.equal(r.from(key) + (slides.by.get(key) ?? 0), were.get(key), key);
  assert.equal(r.takes("c"), wide);
});
test("a pinned doc's name comes a moment after it's opened, once the doc is drawn, and at once with less motion", async (t) => {
  const { setStill } = await import("../../shared/motion.js");
  t.after(() => setStill(false));
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  for (const still of [false, true]) {
    setStill(still);
    const r = await bar([...pinnedDocs(2), { key: "a", on: true }]);
    r.draw();
    r.open("p1");
    assert.deepEqual(pinsOf(r).named, still ? ["p1"] : []);
    t.mock.timers.tick(LATEST);
    assert.deepEqual(pinsOf(r).named, ["p1"]);
  }
});
test("pinned docs keep their place as the other tabs go sideways, and are tabs like the rest where there's no room for both", async () => {
  const others = Array.from({ length: 12 }, (_, i) => ({ key: `t${i}`, on: i === 11 })),
    r = await bar([...pinnedDocs(2), ...others], 600);
  assert.deepEqual(pinsOf(r).shows, ["p1", "p2"]);
  assert.ok(r.row.strip.at > 0);
  r.row.room = 260;
  assert.equal(find(r.draw(), "pinned-docs"), null);
  r.row.room = 600;
  assert.deepEqual(pinsOf(r).shows, ["p1", "p2"]);
});
test("small pinned docs are dragged among themselves, and the ones behind the count stay behind it", async () => {
  const r = await dragged([...pinnedDocs(6), { key: "a", on: true }, { key: "b" }]);
  r.down("p1", 14);
  r.move(14 + 64);
  r.drop();
  assert.deepEqual([r.pressed, r.names().slice(0, 6)], [["place=p1//p4"], ["p2", "p3", "p1", "p4", "p5", "p6"]]);
  r.settle();
  r.settle();
  r.down("p2", 14);
  r.move(900);
  r.drop();
  assert.deepEqual([r.pressed.at(-1), pinsOf(r).shows], ["place=p2//p4", ["p3", "p1", "p2"]]);
});
test("a dropped tab stays where it was dropped, also when the page has kept it before the next draw", async () => {
  const r = await dragged([{ key: "a", on: true }, { key: "b" }, { key: "c" }]);
  r.row.strip.hover(true, r.cx);
  r.down("a", 14);
  r.move(900);
  r.drop();
  assert.deepEqual(
    [r.page(), r.names()],
    [
      ["b", "c", "a"],
      ["b", "c", "a"],
    ],
  );
  assert.deepEqual(r.names(), ["b", "c", "a"], "and in the draw after");
});
test("a dropped tab beside pinned docs is where it was dropped before the page has kept it", async () => {
  const r = await dragged([{ key: "p", kept: true }, { key: "a", on: true }, { key: "b" }]);
  r.row.press = (does) => r.pressed.push(does); // The page takes a moment.
  r.down("a", 14);
  r.move(900);
  r.drop();
  assert.deepEqual([r.pressed, r.page(), r.names()], [["place=a//"], ["p", "a", "b"], ["p", "b", "a"]]);
});
test("a small pinned doc can't be dropped where it would go behind the count, and the open one can go anywhere", async () => {
  const r = await dragged(pinnedDocs(6, { p6: { on: true } }));
  assert.deepEqual(pinsOf(r).shows, ["p1", "p2", "p3", "p6"]);
  r.down("p1", 14);
  r.move(14 + 90);
  r.drop();
  assert.deepEqual([r.pressed, pinsOf(r).shows], [["place=p1//p4"], ["p2", "p3", "p1", "p6"]]);
  r.settle();
  r.settle();
  r.down("p6", 14);
  r.move(-900);
  r.drop();
  assert.equal(r.pressed.at(-1), "place=p6//p2");
});
test("closing the last tab beside pinned docs under the pointer leaves no button for what doesn't fit", async () => {
  const r = await bar([...pinnedDocs(1, { p1: { on: true } }), { key: "a" }]);
  r.draw();
  r.row.strip.hover(true, r.cx);
  r.close("a");
  r.draw();
  assert.ok(r.row.strip.fits);
  assert.equal(r.row.strip.stays, 0);
});
test("a pinned doc dropped in a row with room for only the open doc stays there before the page has kept it", async () => {
  const [a, b] = ["Which date goes on an invoice", "What an order says as its parcel leaves"],
    r = await dragged([...pinnedDocs(2), { key: a, on: true }, { key: b }, { key: "c" }]);
  r.row.room = 366;
  r.draw();
  assert.deepEqual(r.row.drag.ids.includes(b), false, "only the open one is there");
  r.row.press = (does) => r.pressed.push(does); // The page takes a moment.
  r.down("p1", 14);
  r.move(900);
  r.drop();
  assert.deepEqual([r.pressed, r.names()], [["place=p1//"], ["p2", "p1", a, b, "c"]]);
});
test("a name that waits for its doc is forgotten once the row has no tabs", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await bar([...pinnedDocs(2), { key: "a", on: true }]),
    draw = (page, docs) =>
      r.row.draw(
        r.row.motion.on(theme(), r.cx),
        { pane: "p", tab: "t" },
        { page, docs, tools: null, back: false },
        r.cx,
      );
  const docs = (on) =>
    ["p1", "p2", "a"].map((key) => ({ key, name: key, path: key, title: key, on: key === on, kept: key !== "a" }));
  draw("docs", docs("a"));
  draw("docs", docs("p1"));
  assert.ok(r.row.pins.lateAt);
  draw("home", []);
  assert.equal(r.row.pins.lateAt, null);
});
test("a doc's picture and the dot on it stay as they are as it's opened, pinned or named like another", async () => {
  const { stateColor } = await loadMod("../shared/work-states.js"),
    t = theme(),
    red = stateColor(t, "blocked"),
    names = ["Tax rules", "Two weeks away", "Garden"];
  // What's in the tab before its name: its letters, and each dot with where it is.
  const seen = async (docs) => {
    const r = await bar(docs);
    return names.map((key) => {
      const tab = r.tab(key),
        dots = findAll(tab, (n) => findAll(n, (one) => [t.unread, red].includes(style(one, "bg"))).length === 2);
      return {
        says: text(tab).replace(names.find((name) => text(tab).includes(name)) ?? "", ""),
        starts: style(tab, "pl"),
        dots: dots.filter((n) => style(n, "left") !== undefined).map((n) => [style(n, "left"), style(n, "top")]),
        reds: findAll(tab, (n) => style(n, "bg") === red).length,
        blues: findAll(tab, (n) => style(n, "bg") === t.unread).length,
      };
    });
  };
  const docs = (on, kept) =>
      names.map((key, i) => ({ key, on: key === on, kept: key === kept, asks: i === 0, news: i === 2 })),
    was = await seen(docs("Two weeks away", null));
  assert.deepEqual(
    was.map(({ says, reds, blues }) => [says, reds, blues]),
    [
      ["Tr", 1, 0],
      ["Tw", 0, 0],
      ["G", 0, 1],
    ],
  );
  assert.deepEqual(await seen(docs("Tax rules", null)), was, "opened");
  assert.deepEqual(await seen(docs("Two weeks away", "Tax rules")), was, "pinned");
  assert.deepEqual(await seen(docs("Tax rules", "Tax rules")), was, "pinned and open");
  // The tabs are lower in a row that goes sideways, and the dot is as far over the picture there.
  const over = async (room) => {
    const r = await bar(
        [...docs("Two weeks away", null), ...Array.from({ length: 9 }, (_, i) => ({ key: `t${i}` }))],
        room,
      ),
      tab = r.tab("Tax rules"),
      [ring] = findAll(
        tab,
        (n) => style(n, "left") !== undefined && findAll(n, (one) => style(one, "bg") === red).length,
      );
    return [style(tab, "h"), style(tab, "h") / 2 - style(ring, "top")];
  };
  const [[high, whole], [low, sideways]] = [await over(3000), await over(600)];
  assert.ok(low < high);
  assert.equal(sideways, whole);
  // And a pinned one's is as high as those, since the row lifts both by the same.
  const many = (...kept) => [
      ...docs("Two weeks away", ...kept),
      ...Array.from({ length: 9 }, (_, i) => ({ key: `t${i}` })),
    ],
    r = await bar(many("Tax rules"), 600);
  assert.equal(style(r.tab("Tax rules"), "h"), low);
  assert.equal(style(find(r.draw(), "pinned-docs"), "mt"), low - 32);
  // The count of more pins is no higher than they are, nor is Today's tab, or the row cuts their tops.
  const more = await bar([...pinnedDocs(12), ...many()], 900);
  assert.equal(style(find(more.draw(), "pin-list-button"), "h"), low);
  const today = find(
    r.row.draw(
      r.row.motion.on(theme(), r.cx),
      { pane: "p", tab: "t" },
      {
        page: "docs",
        back: true,
        today: { phase: "day" },
        docs: many("Tax rules").map((doc) => ({ name: doc.key, ...doc })),
        tools: null,
      },
      r.cx,
    ),
    "today-tab",
  );
  assert.deepEqual([style(today, "h"), style(today, "mt")], [low, low - 32]);
  assert.ok(!style(find((await bar(many("Tax rules"), 3000)).draw(), "pinned-docs"), "mt"));
});
test("a doc's tab has the small copy of its photo, and its letter until there is one", async () => {
  const { photoOf } = await loadMod("tc-docs/doc-photo.js"),
    { READY } = await loadMod("tc-docs/doc-pictures.js"),
    path = "C:/docs/house/photo-of-tab.jpg",
    doc = { path: "C:/docs/house/plan.md", blocks: [{ kind: "image", src: "photo-of-tab.jpg" }] },
    known = globalThis.tcDocPictures.known,
    size = { width: 4000, height: 3000 };
  known.set(path, { size, name: null });
  assert.equal(photoOf(doc), null);
  known.set(path, { size, name: "whole.jpg", small: null });
  assert.equal(photoOf(doc), null, "the page's own copy is too large for a tab");
  globalThis.tcDocPictureSources.set(`${READY}/whole.jpg`, { from: path, small: `${READY}/small.png` });
  assert.deepEqual(photoOf(doc), { path: `${READY}/small.png`, ...size });
  // One whose name says nothing is a photo once its copy is one.
  const unsaid = { path: doc.path, blocks: [{ kind: "image", src: "walk.webp" }] };
  assert.equal(photoOf(unsaid), null);
  known.set("C:/docs/house/walk.webp", { size, name: "whole.jpg" });
  assert.equal(photoOf(unsaid)?.path, `${READY}/small.png`);
  known.delete("C:/docs/house/walk.webp");
  known.delete(path);
});
test("a small pinned doc has the dot of what needs you or is new, on its corner and by the count it's behind", async () => {
  const { stateColor } = await loadMod("../shared/work-states.js"),
    t = theme(),
    r = await bar([
      ...pinnedDocs(5, { p1: { news: true }, p2: { asks: true, news: true }, p5: { news: true } }),
      { key: "a" },
    ]),
    dots = (id) =>
      findAll(find(r.draw(), id), (n) => [t.unread, stateColor(t, "blocked")].includes(style(n, "bg"))).map((n) =>
        style(n, "bg"),
      );
  assert.deepEqual(dots("tab-p1"), [t.unread]);
  assert.deepEqual(dots("tab-p2"), [stateColor(t, "blocked")]);
  assert.deepEqual(dots("tab-p3"), []);
  assert.deepEqual(dots("pin-list-button"), [t.unread]);
});
test("letters tell pinned docs apart: one is enough until two start alike", async () => {
  const { pinLetters } = await loadMod("../shared/pin-tile.js");
  assert.deepEqual(pinLetters(["Your dream house", "Tax rules"]), ["Y", "T"]);
  assert.deepEqual(pinLetters(["Tabs that fit", "Two weeks away", "garden"]), ["Tt", "Tw", "G"]);
  assert.deepEqual(pinLetters(["Tax rules", "Tea room"]), ["Ta", "Te"]);
  assert.deepEqual(pinLetters(["Plan", "Plan"]), ["P", "P"]);
  assert.deepEqual(pinLetters(["🏠 Élan vital", "2027 budget", "🌊", ""]), ["É", "2", "", ""]);
});
test("a tab held against the end of a row that goes on stays in sight as the row moves under it", async () => {
  const r = await dragged(Array.from({ length: 12 }, (_, i) => ({ key: `t${i}`, on: i === 0 })));
  r.row.room = 340;
  r.draw();
  r.down("t0", 50);
  r.move(900);
  for (let turn = 0; turn < 12; turn++) {
    r.settle();
    assert.equal(style(find(r.lifted(), "tab-t0"), "invisible"), undefined, `at ${r.row.strip.at}`);
  }
  assert.ok(r.row.strip.at > 3, `${r.row.strip.at}`);
});
test("the row of open docs is as wide at every step of a swipe, and holds all that shows", async () => {
  const long = (i) => (i === 3 ? "A much longer name than any of the others has here" : `Doc ${i}`),
    r = await dragged(Array.from({ length: 12 }, (_, i) => ({ key: `t${i}`, title: long(i), on: i === 0 })));
  r.row.room = 420;
  const wide = () => style(find(r.draw(), "open-docs"), "w"),
    at = wide(),
    ends = new Set();
  for (let step = 0; step < 6; step += 0.5) {
    r.row.strip.at = step;
    ends.add(r.row.strip.shown);
    assert.ok(r.row.strip.shown <= r.row.strip.seen, `${step}`);
    assert.equal(wide(), at, `${step}`);
  }
  assert.ok(ends.size > 1, "though what's whole there changes");
});
test("a drop beside a tab just unpinned in place lands where it was let go", async () => {
  // The next one of its own group says where, since the other group's go elsewhere once the pointer has left.
  const u = await dragged([{ key: "u", kept: true, on: true }, { key: "p", kept: true }, { key: "a" }, { key: "b" }]);
  u.row.strip.hover(true, u.cx);
  u.draw();
  click(find(u.draw(), "pintab-u"), u.cx);
  u.down("b", 50 + u.from("b"));
  u.move(50 + u.from("p"));
  u.drop();
  u.settle();
  u.settle();
  u.row.pressedPin = null;
  u.row.strip.hover(false, u.cx);
  assert.deepEqual([u.pressed.at(-1), u.names()], ["place=b//a", ["p", "u", "b", "a"]]);
});
test("a tab pinned or moved in one page stands there in the other's row too, and after a reload from before pins came first", async () => {
  const p = await day(),
    all = [1, 2, 3].map((n) => key(`d${n}.md`));
  const row = () => p.docs.bar().docs.map((doc) => all.indexOf(doc.key) + 1);
  p.docs.show(all[0], p.cx);
  p.docs.open = [...all];
  p.docs.save();
  localStorage.setItem("tabs.kept", JSON.stringify([all[2]]));
  assert.deepEqual(row(), [3, 1, 2]);
  localStorage.setItem("open", JSON.stringify([all[1], all[0], all[2]]));
  assert.deepEqual(row(), [3, 2, 1]);
});
test("every pinned doc is in the row, also one that was never open, and can be moved there", async () => {
  const p = await day(),
    all = [1, 2, 3].map((n) => key(`d${n}.md`)),
    row = () => p.docs.bar().docs.map((doc) => all.indexOf(doc.key) + 1);
  p.docs.show(all[0], p.cx);
  localStorage.setItem("tabs.kept", JSON.stringify([all[2], all[1], key("gone.md")]));
  assert.deepEqual(row(), [3, 2, 1]);
  p.docs.runCommand(`place=${all[1]}//${all[2]}`, p.cx);
  assert.deepEqual(row(), [2, 3, 1]);
  localStorage.setItem("tabs.kept", JSON.stringify([]));
  p.docs.sync();
  assert.ok(row().includes(1));
});
test("a doc with a | in its name moves like any other", async () => {
  const p = await day(),
    [one, two] = ["~/docs/a|b/plan.md", key("d2.md")];
  p.docs.open = [two, one];
  p.docs.sync = () => {};
  p.docs.runCommand(`place=${one}//${two}`, p.cx);
  assert.deepEqual(p.docs.open, [one, two]);
});
test("the order you drag tabs into is kept, with a doc's place found by what it's before", async () => {
  const p = await day();
  for (const n of [1, 2, 3]) p.docs.show(key(`d${n}.md`), p.cx);
  localStorage.setItem("open", JSON.stringify([1, 2, 3].map((n) => key(`d${n}.md`))));
  const place = (n, next) =>
    p.docs.runCommand(`press=place=${key(`d${n}.md`)}//${next ? key(`d${next}.md`) : ""}`, p.cx);
  place(3, 1);
  assert.deepEqual(p.row(), [3, 1, 2]);
  place(3);
  assert.deepEqual(p.row(), [1, 2, 3]);
  p.docs.runCommand(`pin=${key("d3.md")}`, p.cx);
  assert.deepEqual(p.row(), [3, 1, 2]);
  place(1, 3);
  assert.deepEqual(p.row(), [3, 1, 2], "nothing goes before a pinned one");
  place(9, 1);
  assert.deepEqual(p.row(), [3, 1, 2], "and one that has closed meanwhile isn't opened");
  assert.deepEqual(
    JSON.parse(localStorage.getItem("open")),
    [3, 1, 2].map((n) => key(`d${n}.md`)),
  );
});
// Herdr gives each panel a storage of its own, and code that another panel sets off runs with that one's, here `theirs`. What it asks
// of Herdr gets to the page with the page's.
async function fromElsewhere(act, theirs) {
  const mine = globalThis.localStorage;
  host.ran = [];
  globalThis.localStorage = theirs;
  try {
    act();
    await settle();
  } finally {
    globalThis.localStorage = mine;
  }
  await passOn();
}
test("a middle click on a doc's tab closes that doc and no other, once or four times fast, whichever panel the row is drawn by", async () => {
  const files = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`d${n}.md`, `# Doc ${n}\n\nWords.\n`])),
    p = await stepping(files),
    { PageBar } = await loadMod("../shared/page-bar.js"),
    row = new PageBar(p.cx),
    theirs = storage({ open: JSON.stringify([key("d1.md")]) }), // What an older press left in the storage of the row's panel.
    click = (name) => row.press(`close=${key(name)}`);
  p.docs.me = row.pane = "clicked"; // No other test's page has this name: one that's still in memory would take the press.
  localStorage.setItem("tabs.held", JSON.stringify(Object.keys(files).map(key))); // Or they'd close as the next one opens.
  for (const name of Object.keys(files)) p.docs.show(key(name), p.cx);
  const all = p.names();
  await fromElsewhere(() => click("d3.md"), theirs);
  assert.deepEqual(
    p.names(),
    all.filter((name) => name !== "d3.md"),
  );
  await fromElsewhere(() => ["d4.md", "d5.md", "d6.md", "d7.md"].forEach(click), theirs);
  assert.deepEqual([p.names().sort(), p.title()], [["d1.md", "d2.md", "d8.md", "d9.md"], "Doc 9"]);
  assert.deepEqual(
    JSON.parse(theirs.getItem("open")),
    [key("d1.md")],
    "nothing of the page's is put in another panel's storage",
  );
});
test("a tab goes with the click that closes it, so the next click is on another, and is back when its doc never closed", async (t) => {
  const { PageBar } = await loadMod("../shared/page-bar.js"),
    keys = ["one", "two", "three", "four"];
  host.reset({});
  const cx = context(),
    row = new PageBar(cx),
    start = Date.now();
  let gone = 0;
  t.mock.method(Date, "now", () => start + gone);
  const late = [];
  cx.timer.after = (ms, fn) => ms === 3000 && late.push(fn);
  row.width = 1200;
  row.room = 1000;
  // The page hasn't answered yet, so it goes on saying all four.
  const says = {
      page: "docs",
      docs: keys.map((key) => ({ key, name: key, title: key, on: key === "three" })),
      tools: null,
    },
    tabs = () => {
      const el = row.draw(row.motion.on(theme(), cx), { pane: "p1", tab: "t1" }, says, cx);
      return keys.map((key) => find(el, `tab-${key}`)).filter(Boolean);
    },
    names = () => tabs().map((node) => node.elementId.slice(4)),
    lit = () => row.left(says.docs, false, cx).filter((doc) => doc.on),
    third = () => {
      const { handlers } = tabs()[2];
      for (const way of ["down", "up"]) handlers[`on_mouse_${way} middle`]({}, cx);
    };
  assert.deepEqual(names(), keys);
  third();
  assert.deepEqual([names(), lit().map((doc) => doc.key)], [["one", "two", "four"], ["four"]]);
  third();
  assert.deepEqual([names(), lit().map((doc) => doc.key)], [["one", "two"], ["two"]]);
  assert.deepEqual(
    host.ran.map(([command]) => command).filter((command) => command.startsWith("tc-docs.")),
    ["tc-docs.to=p1 press=close=three", "tc-docs.to=p1 press=close=four"],
  );
  assert.equal(late.length, 1, "it draws itself again once that's over");
  gone = 3000;
  assert.deepEqual(names(), keys);
  third();
  says.docs.push({ key: "five", name: "five", title: "five", on: false });
  says.reading = true;
  gone = 9000;
  assert.deepEqual(names(), ["one", "two", "four"], "the page is still reading its docs, and closes it after");
  says.reading = false;
  for (const doc of says.docs) doc.on = doc.key === "one";
  names();
  third();
  for (const doc of says.docs) doc.on = doc.key === "four";
  assert.ok(names().includes("four"), "opened again meanwhile, it's up");
});
test("a file from outside the docs keeps its tab as others open and close, and its tab closes and opens it", async () => {
  const p = await stepping(),
    out = "~/code/README.md";
  p.docs.visitors.set(out, {
    ...p.docs.doc(),
    key: out,
    path: "/fake/home/code/README.md",
    title: "Read me",
    visits: true,
  });
  p.docs.show(out, p.cx);
  p.docs.show(key("two.md"), p.cx);
  p.docs.show(key("three.md"), p.cx);
  assert.deepEqual(p.names(), ["one.md", "README.md", "two.md", "three.md"]);
  p.docs.runCommand(`open=${out}`, p.cx);
  assert.equal(p.title(), "Read me");
  p.docs.runCommand(`close=${out}`, p.cx);
  assert.deepEqual([p.names(), p.title()], [["one.md", "two.md", "three.md"], "Two"]);
  assert.ok(!localStorage.getItem("open").includes("README"));
});
test("a doc opened from the sidebar joins the ones that are open, and brings and drops none", async () => {
  const p = await stepping(TRIO, {
      focused: { tab: "tab1", pane: "p1" },
      panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }],
    }),
    { openDoc } = await loadMod("../shared/open-page.js"),
    theirs = storage({ open: JSON.stringify([key("two.md")]) });
  p.docs.me = "p1";
  await fromElsewhere(() => openDoc(`${PLANS}/three.md`), theirs);
  assert.deepEqual([p.names(), p.title()], [["one.md", "three.md"], "Three"]);
  assert.deepEqual(JSON.parse(theirs.getItem("open")), [key("two.md")]);
});
// Herdr takes no shared write, no handle and no request for another draw from inside a draw, which the stand-in for it allows.
function strict(page) {
  const render = page.render.bind(page),
    no = (what) => () => {
      throw new Error(`${what} in a draw`);
    };
  page.render = (cx) => {
    const { shared } = host.state,
      { notify } = cx,
      make = ScrollHandle.new;
    host.state.shared = new Proxy(shared, { set: (_all, key) => no(`${key} was shared`)() });
    cx.notify = no("another draw was asked for");
    ScrollHandle.new = no("a handle was made");
    try {
      return render(cx);
    } finally {
      host.state.shared = shared;
      cx.notify = notify;
      ScrollHandle.new = make;
    }
  };
}
test("a press on a page's button does nothing in its draw that no draw may, whatever is open, and is never lost", async () => {
  for (const [why, before] of [
    [
      "the page's tab was behind an agent's",
      ({ page }) => {
        page.sayDoc(true);
      },
    ],
    [
      "a doc was opened in another space",
      () => {
        localStorage.setItem("open", JSON.stringify([key("report.md")]));
      },
    ],
    [
      "Find is open",
      ({ page }) => {
        page.search.open = true;
      },
    ],
    [
      "a doc is open",
      ({ page, cx }) => {
        page.show(key("asks.md"), cx);
      },
    ],
  ]) {
    const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]),
      [{ page, cx }] = w.pages,
      { openPage } = await loadMod("../shared/open-page.js");
    w.tick(4);
    await later();
    before({ page, cx });
    strict(page);
    openPage("home");
    assert.ok(find(pressed(page, cx), "page-home"), why);
    await later();
    openPage("agents");
    assert.ok(find(pressed(page, cx), "page-agents"), `${why}, and a second press`);
    await later();
    openPage("docs");
    pressed(page, cx);
    assert.equal(page.active, null, `${why}, and the list`);
  }
});
test("tabs brought back from a session are there in the page's first draw, on Docs, wherever the page was left", async () => {
  const { openTabsBack } = await loadMod("../shared/open-page.js"),
    gone = ["report.md", "b.md"].map(key),
    files = { ...DOCS, "b.md": "# B\n\nWords.\n" };
  for (const left of ["home", null, key("asks.md")]) {
    const w = await tabbed(files, [
        { id: "tab1", name: "Docs", named: true },
        { id: "tab2", name: "Shell", named: true },
      ]),
      [{ page, cx }] = w.pages;
    w.tick(4);
    await later();
    if (left === "home") page.showPage("home", cx);
    else page.show(left, cx);
    page.open = page.open.filter((one) => !gone.includes(one));
    page.save();
    localStorage.setItem("tabs.closed", JSON.stringify(gone));
    localStorage.setItem("tabs.together", JSON.stringify(gone));
    host.state.panes = host.state.panes.map((p) => (p.pane === "p2" ? { pane: "p2", terminal: "t9", tab: "tab2" } : p));
    host.state.focused = { tab: "tab2", pane: "p2" };
    strict(page);
    openTabsBack();
    pressed(page, cx);
    await later();
    assert.deepEqual([page.pageId(), page.open.filter((one) => gone.includes(one))], ["docs", gone], `left on ${left}`);
  }
});
test("tabs come back past a pane that's zoomed over the page too, and stay on the doc it shows", async () => {
  const p = await day(),
    { openTabsBack } = await loadMod("../shared/open-page.js");
  p.docs.me = "p1";
  host.state.panes = [
    { pane: "p1", mod: "tc-docs", tab: "tab1", name: "Docs" },
    { pane: "p2", terminal: "t9", tab: "tab1", zoomed: true },
  ];
  host.state.focused = { tab: "tab1", pane: "p2" };
  host.ran.length = 0;
  openTabsBack();
  assert.ok(host.ran.some(([command]) => command === "pane.zoom"));
  p.read(1);
  p.docs.close(key("d4.md"), p.cx);
  localStorage.setItem("tabs.closed", JSON.stringify([key("d4.md")]));
  localStorage.setItem("tabs.together", JSON.stringify([key("d4.md")]));
  p.docs.takes({ path: null, back: true }, p.cx);
  assert.deepEqual([p.row(), p.docs.doc().title], [[4, 1], "Doc 1"]);
});
test("a tab someone names after another page, or back to an earlier one, keeps that", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]),
    [{ page, cx }] = w.pages;
  page.showPage("home", cx);
  assert.deepEqual(w.tick(20), ["Home"]);
  w.tabs[0].name = "Docs";
  assert.deepEqual(w.tick(20), ["Docs"]);
  w.tabs[0].name = "Home";
  page.showPage("agents", cx);
  assert.deepEqual(w.tick(20), ["Agents"]);
  w.tabs[0].name = "Home";
  assert.deepEqual(w.tick(20), ["Home"]);
});
test("a page out of sight doesn't keep asking to be drawn, nor one on screen", async () => {
  const w = await tabbed(DOCS, [
    { id: "tab1", name: "Docs", named: true },
    { id: "tab2", name: "Docs", named: true },
  ]);
  w.tick(4);
  let asked = 0;
  for (const { cx } of w.pages)
    cx.notify = () => {
      asked++;
    };
  w.tick(20);
  assert.equal(asked, 0);
});
test("over a day the row keeps the doc you read, the one before it, and those that ask, hold words or are kept", async () => {
  const p = await day(),
    rows = [];
  for (let n = 1; n <= 12; n++) {
    p.read(n);
    if (n === 2) p.docs.runCommand(`pin=${key("d2.md")}`, p.cx);
    if (n === 8) {
      p.docs.runCommand("comment=open 1", p.cx);
      p.docs.comments.input.set_value("Half a thought");
      p.docs.comments.input.listeners.change?.({}, p.cx);
    }
    rows.push(p.row());
  }
  assert.deepEqual(rows.slice(0, 5), [[1], [2, 1], [2, 1, 3], [2, 1, 3, 4], [2, 3, 4, 5]]);
  assert.deepEqual(rows.at(-1), [2, 3, 6, 8, 11, 12]);
  assert.deepEqual(p.closed(), [10, 9, 7, 5, 4], "the last five, the last one first");
  assert.deepEqual(p.said, [], "one at a time goes without a word");
});
test("a doc you followed a link from stays, Back opens one that closed, and going between tabs closes none", async () => {
  const p = await day();
  p.read(1, 2);
  assert.deepEqual(p.row(), [1, 2]);
  p.read(1, 4);
  assert.deepEqual(p.row(), [1, 4], "back to the first and on by its next link");
  p.read(1, 4, 1, 4);
  assert.deepEqual(p.row(), [1, 4]);
  p.read(5, 7);
  assert.deepEqual(
    [p.row(), p.closed()],
    [
      [5, 7],
      [4, 1, 2],
    ],
  );
  p.docs.go("back", p.cx);
  p.docs.go("back", p.cx);
  assert.equal(p.docs.doc().title, "Doc 4");
  assert.ok(p.row().includes(4) && !p.closed().includes(4));
});
test("the doc you were in as a question came is still there once Next took you on from it", async () => {
  const p = await day();
  p.read(1, 3);
  p.docs.cameIn = true;
  p.docs.runCommand("done", p.cx);
  localStorage.setItem("looked", JSON.stringify({ [key("d1.md")]: 1, [key("d3.md")]: 2 }));
  p.docs.goNext(p.docs.doc(), p.docs.doc(key("d6.md")), p.cx, true);
  assert.deepEqual([...p.row()].sort(), [1, 6]);
});
test("a file from outside the docs gives up its tab too, and a kept doc that moves keeps its pin", async () => {
  const p = await day();
  const file = { ...p.docs.doc(key("d1.md")), key: "C:/notes/a.md", path: "C:/notes/a.md", title: "Doc 99" };
  p.docs.visitors.set(file.key, file);
  p.docs.show(file.key, p.cx);
  localStorage.setItem("looked", JSON.stringify({ [file.key]: 1 }));
  p.read(1, 2);
  assert.deepEqual([p.docs.open, p.closed()], [[key("d1.md"), key("d2.md")], [99]]);

  localStorage.setItem("tabs.kept", JSON.stringify(["~/docs/old/plan.md"]));
  localStorage.setItem("tabs.closed", JSON.stringify(["~/docs/older/plan.md"]));
  host.state.shared["tc.docs.moved"] = { "~/docs/old/plan.md": key("d1.md"), "~/docs/older/plan.md": key("d4.md") };
  p.read(7, 8);
  assert.deepEqual([p.row(), p.docs.bar().docs[0].kept], [[1, 7, 8], true]);
  assert.ok(p.closed().includes(4));
});
test("a doc that moves while its tab is open keeps the tab and its pin, and stays on screen", async () => {
  const p = await day();
  p.read(1);
  p.docs.runCommand(`pin=${key("d1.md")}`, p.cx);
  p.read(2);
  const place = p.docs.scrolls.get(key("d2.md"));
  for (const n of [1, 2]) {
    p.files[`moved-${n}.md`] = p.files[`d${n}.md`];
    delete p.files[`d${n}.md`];
  }
  await p.docs.load(p.cx);
  assert.deepEqual(
    p.docs.bar().docs.map(({ title, on, kept }) => [title, on, kept]),
    [
      ["Doc 1", false, true],
      ["Doc 2", true, false],
    ],
  );
  assert.equal(p.docs.scrolls.get(key("moved-2.md")), place);
  p.docs.go("back", p.cx);
  assert.equal(p.docs.doc().title, "Doc 1");
});
test("closing another doc at the old path leaves the moved doc's scroll alive", async () => {
  const p = await day(),
    from = key("d1.md"),
    to = key("saved.md");
  p.read(1);
  const place = p.docs.scrolls.get(from);
  move(p.files, "d1.md", "saved.md");
  await p.docs.load(p.cx);
  p.files["d1.md"] = "# Another doc\n\nNew words.\n";
  await p.docs.load(p.cx);
  p.read(1);
  const other = p.docs.scrolls.get(from);
  p.docs.close(from, p.cx);
  assert.equal(p.docs.active, to);
  assert.equal(p.docs.scrolls.get(to), place);
  assert.ok(other.released && !place.released);
  assert.ok(text(p.draw()).includes("Doc 1"));
});
test("a lost scroll starts at the top, both in a draw and coming back from another tab", async () => {
  const p = await day(),
    lose = () => {
      const scroll = p.docs.scrolls.get(key("d1.md"));
      scroll.y = 600;
      scroll.release();
      scroll.offset = scroll.viewport_size = () => {
        throw new TypeError("this scroll handle has been released");
      };
    };
  p.read(1);
  p.draw();
  for (const away of [false, true]) {
    if (away) p.read(2);
    lose();
    if (away) p.read(1);
    const make = ScrollHandle.new;
    ScrollHandle.new = () => assert.fail("Herdr can't make a scroll handle in a draw");
    try {
      assert.ok(text(p.draw()).includes("Doc 1"));
    } finally {
      ScrollHandle.new = make;
    }
    assert.equal(p.docs.scrolls.get(key("d1.md")).offset().y, 0);
    p.cx.soon(p.cx);
  }
  p.docs.scrolls.delete(key("d1.md"));
  assert.ok(text(p.draw()).includes("Doc 1"));
  p.docs.scrolls.get(key("d1.md")).offset = () => {
    throw new Error("unrelated error");
  };
  assert.throws(p.draw, /unrelated error/);
});
test("a doc that's up in another tab of Herdr's keeps its tab here", async () => {
  const p = await day();
  p.read(1, 2);
  host.state.panes = [...(host.state.panes ?? []), { pane: "other", mod: "tc-docs", tab: "tab9" }];
  host.state.shared["tc.docs.shown"] = { other: { path: p.docs.doc(key("d1.md")).path } };
  p.read(4, 5);
  assert.deepEqual(p.row(), [1, 4, 5]);
});
test("the tabs open from before go at once, with a line that brings them all back, and then they stay", async () => {
  const p = await day();
  for (const n of [1, 2, 3, 4, 5, 7, 8]) p.docs.open.push(key(`d${n}.md`));
  p.docs.save();
  localStorage.removeItem("tabs.kept");
  p.docs.tidiedFirst = false;
  p.docs.settled = true;
  p.docs.onScreen = () => false;
  p.docs.newDay(p.cx);
  assert.equal(p.row().length, 7, "never out of your sight");
  p.docs.onScreen = () => true;
  p.docs.newDay(p.cx);
  assert.deepEqual(p.row(), [3, 8]);
  assert.deepEqual(
    p.said.map(({ title, action }) => [title, action.name]),
    [["Closed 5 docs that don’t need you", "tc-docs.bring-back"]],
  );
  assert.equal(p.docs.bar().together, 5);
  p.docs.runCommand("bring-back", p.cx);
  assert.deepEqual([p.row(), p.closed()], [[1, 2, 4, 5, 7, 3, 8], []]);
  p.read(9);
  assert.deepEqual(p.row(), [1, 2, 4, 5, 7, 3, 8, 9]);

  // Pressed from a session, with no page on screen: Docs opens with them.
  for (const n of [1, 2, 4]) p.docs.close(key(`d${n}.md`), p.cx);
  localStorage.setItem("tabs.together", JSON.stringify([1, 2, 4].map((n) => key(`d${n}.md`))));
  p.docs.takes({ path: null, back: true }, p.cx);
  assert.deepEqual(p.row(), [1, 2, 4, 5, 7, 3, 8, 9]);
  p.docs.newDay(p.cx);
  assert.equal(p.said.length, 1, "it's said once");
  for (const n of [1, 2, 4]) p.docs.close(key(`d${n}.md`), p.cx);
  p.read(1);
  p.docs.runCommand("bring-back", p.cx);
  assert.ok(
    [1, 2, 4].every((n) => p.row().includes(n)),
    "with one of them open already, the line brings back the rest",
  );
  p.docs.open = [1, 2, 4, 5, 7, 3, 8, 9].map((n) => key(`d${n}.md`));
  p.docs.save();
  localStorage.setItem("tabs.kept", "[]");
  p.docs.tidiedFirst = false; // As after a reload.
  p.docs.newDay(p.cx);
  assert.equal(p.row().length, 8, "and only the first time");
  localStorage.setItem("tabs.kept", JSON.stringify(p.docs.open));
});
test("closing a doc by hand says what you wrote is kept, and it's still there when it opens again", async () => {
  const p = await day();
  p.read(1);
  p.docs.runCommand("comment=open 1", p.cx);
  p.docs.comments.input.set_value("Half a thought");
  p.docs.comments.input.listeners.change?.({}, p.cx);
  p.docs.runCommand("close", p.cx);
  assert.deepEqual([p.row(), p.said.map(({ title }) => title)], [[], ["Your comment is kept"]]);
  assert.equal(host.state.shared["tc.docs.comments"][key("d1.md")].drafts[0].text, "Half a thought");
  p.read(3);
  p.docs.runCommand("answer=1a", p.cx);
  p.docs.runCommand(`close=${key("d3.md")}`, p.cx);
  assert.equal(p.said.at(-1).title, "Your answer is kept");
  p.read(4);
  p.docs.runCommand("close", p.cx);
  assert.equal(p.said.length, 2, "nothing to say of one with nothing in it");
});
test("a doc you keep outlives a day alone and a reload", async () => {
  const p = await day();
  p.read(1);
  p.docs.runCommand(`pin=${key("d1.md")}`, p.cx);
  p.read(2, 4, 5);
  localStorage.setItem("looked", JSON.stringify({ [key("d1.md")]: 1 }));
  p.docs.closeStale(p.cx);
  assert.ok(p.row().includes(1));
  const again = await page();
  assert.ok(again.docs.open.includes(key("d1.md")));
  assert.equal(again.docs.bar().docs.find((one) => one.key === key("d1.md")).kept, true);
});
test("nothing you press closes a pinned doc until it's unpinned, and Today stays either way", async () => {
  const { isKeptTab } = await loadMod("tc-docs/tidy-tabs.js"),
    today = "~/docs/today/plan.md";
  for (const [way, of] of [
    ["its tab and its menu", (p, one) => p.docs.runCommand(`press=close=${one}`, p.cx)],
    ["the page's own command", (p, one) => (p.docs.show(one, p.cx), p.docs.runCommand("close", p.cx))],
    ["Close at its foot", (p, one) => p.docs.closeToBack(p.docs.doc(one), p.cx)],
  ])
    for (const one of [key("d1.md"), today]) {
      const p = await day();
      p.files["today/plan.md"] ??= "# Today\n\nWords.\n";
      p.docs.show(key("d2.md"), p.cx);
      p.docs.visitors.set(today, { ...p.docs.doc(key("d2.md")), key: today, path: today, title: "Today" });
      p.docs.show(one, p.cx);
      if (!isKeptTab(one)) p.docs.runCommand(`pin=${one}`, p.cx);
      of(p, one);
      assert.ok(p.docs.open.includes(one), `${way}, on ${one}`);
      p.docs.runCommand(`pin=${one}`, p.cx);
      p.docs.show(one, p.cx);
      of(p, one);
      assert.equal(p.docs.open.includes(one), one === today, `${way}, on ${one} unpinned`);
    }
});
test("a pinned doc whose file is gone still closes", async () => {
  const p = await day();
  p.read(1);
  p.docs.runCommand(`pin=${key("d1.md")}`, p.cx);
  p.docs.docs = p.docs.docs.filter((doc) => doc.key !== key("d1.md"));
  p.docs.runCommand("close", p.cx);
  assert.deepEqual(p.docs.open, []);
});
test("a middle press on a pinned tab closes nothing and nudges its pin, once, and not with less motion asked for", async (t) => {
  const { setStill } = await import("../../shared/motion.js");
  t.after(() => setStill(false));
  const r = await dragged([
      { key: "a", kept: true },
      { key: "b", on: true },
    ]),
    middle = (key) => {
      const tab = () => find(r.draw(), `tab-${key}`).handlers;
      tab()["on_mouse_down middle"]({}, r.cx);
      tab()["on_mouse_up middle"]({}, r.cx);
    },
    at = () =>
      findAll(find(r.draw(), "tab-a"), (n) => n.calls?.some(([call]) => call === "left"))
        .map((n) => style(n, "left"))
        .reduce((most, px) => (Math.abs(px) > Math.abs(most) ? px : most), 0);
  assert.equal(at(), 0);
  middle("a");
  const seen = [at()];
  for (let n = 0; n < 4; n++) {
    r.settle();
    seen.push(at());
  }
  assert.deepEqual(r.pressed, []);
  assert.ok(seen[0] !== 0 && seen.some((px) => Math.sign(px) === -Math.sign(seen[0])), `${seen}`);
  assert.equal(seen.at(-1), 0);
  setStill(true);
  middle("a");
  assert.equal(at(), 0);
  middle("b");
  assert.deepEqual(r.pressed, ["close=b"]);
  r.row.press("pin=a");
  middle("a");
  assert.equal(r.pressed.at(-1), "close=a");
});
test("a doc that moved, as another page read first, has one tab in a page that hasn't read it yet", async () => {
  const p = await day(),
    other = new (await docsMod()).default(),
    cx = context();
  p.read(1, 2);
  other.init(null, cx);
  await settle();
  p.files["moved-2.md"] = p.files["d2.md"];
  delete p.files["d2.md"];
  await other.load(cx);
  p.read(4);
  await p.docs.load(p.cx);
  assert.deepEqual(
    p.docs.bar().docs.map(({ title }) => title),
    ["Doc 2", "Doc 4"],
  );
  assert.equal(new Set(p.docs.open).size, p.docs.open.length);
});
test("the menu of pages lists the docs you closed on Docs and over a doc, and is the pages alone on any other", async () => {
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset({});
  const cx = context(),
    row = new PageBar(cx),
    closed = [
      { key: "a", title: "Nav" },
      { key: "b", title: "Totals" },
    ];
  const rows = (page, width = 1200, more = {}) => {
    row.width = width;
    const el = row.draw(
        row.motion.on(theme(), cx),
        { pane: "p2", tab: "t1" },
        { page, tools: null, closed, together: 2, ...more },
        cx,
      ),
      menu = findAll(el, (n) => find(n, "page-home") && style(n, "w") !== undefined).at(-1);
    return {
      pages: findAll(el, (n) => /^page-(?!name)/.test(n.elementId ?? "")).map((n) => n.elementId),
      closed: Boolean(find(el, "closed-a")),
      back: Boolean(find(el, "bring-back")),
      wide: menu && style(menu, "w"),
      tip: findAll(el, (n) => /^(Go to another|Other pages)/.test(n.tip ?? ""))[0]?.tip,
    };
  };
  const shut = (page) => rows(page).tip;
  assert.equal(shut("docs"), "Other pages, and docs you closed");
  row.pages.setOpen(true, cx);
  const doc = { key: "c", path: "~/docs/c.md", title: "C", name: "C", on: true },
    onDocs = rows("docs"),
    reading = rows("docs", 1200, { docs: [doc] });
  for (const is of [onDocs, reading, rows("docs", 300)]) assert.deepEqual([is.closed, is.back], [true, true]);
  // Also with the menu open as the page changes under it.
  for (const page of ["home", "agents", "activity", "analytics"]) {
    for (const is of [rows(page), rows(page, 300)]) {
      assert.deepEqual([is.closed, is.back, is.pages], [false, false, onDocs.pages], page);
      assert.ok(is.wide < onDocs.wide, `${is.wide} of ${onDocs.wide}`);
    }
  }
  row.pages.setOpen(false, cx);
  for (const page of ["home", "agents", "activity", "analytics"]) assert.equal(shut(page), "Go to another page");
});
test("a press on a doc you closed in the menu of pages opens it, and the list says how many closed", async () => {
  const p = await day();
  p.read(1, 2, 4);
  p.docs.show(null, p.cx);
  const bar = new p.bar.constructor(p.cx);
  bar.pages.setOpen(true, p.cx);
  bar.width = 1000;
  const el = bar.draw(bar.motion.on(theme(), p.cx), { pane: "p1", tab: "tab1" }, p.docs.bar(), p.cx);
  assert.match(text(el), /Recently closed.*Doc 1/s);
  assert.ok(find(el, `closed-${key("d1.md")}`));
  localStorage.setItem("tabs.closed", JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => key(`d${n}.md`))));
  const { closed } = p.docs.bar();
  assert.equal(closed.length, 5);
  const nine = bar.draw(
    bar.motion.on(theme(), p.cx),
    { pane: "p1", tab: "tab1" },
    { ...p.docs.bar(), closed, together: 9 },
    p.cx,
  );
  assert.match(text(nine), /Last 5 closed.*Bring back all 9/s, "it says why nine come back from a list of five");
});
test("each doc you closed says how long ago, as it was when the menu opened, and one from before times were kept says none", async () => {
  const p = await day(),
    MINUTE = 60_000,
    now = Date.now();
  localStorage.setItem("tabs.closed", JSON.stringify([key("d2.md")]));
  p.docs.show(key("d1.md"), p.cx);
  p.docs.runCommand(`close=${key("d1.md")}`, p.cx);
  const [one, two] = p.docs.bar().closed;
  assert.ok(one.key === key("d1.md") && Math.abs(one.at - now) < MINUTE, JSON.stringify(one));
  assert.deepEqual([two.key, two.at], [key("d2.md"), null]);
  p.docs.show(key("d1.md"), p.cx);
  assert.deepEqual(
    p.docs.bar().closed.map((doc) => doc.key),
    [key("d2.md")],
    "and one open again is off the list",
  );

  // A page still running the code from before adds one that's here already, as its key alone.
  localStorage.setItem("tabs.closed", JSON.stringify([key("d2.md"), { key: key("d2.md"), at: now }]));
  assert.deepEqual(
    p.docs.bar().closed.map((doc) => doc.key),
    [key("d2.md")],
  );

  const bar = new p.bar.constructor(p.cx);
  bar.width = 1000;
  const ends = (all) => {
      const docs = {
          ...p.docs.bar(),
          closed: all.map((doc, i) => ({ key: `k${i}`, title: `Gone ${i}`, left: null, ...doc })),
        },
        el = bar.draw(bar.motion.on(theme(), p.cx), { pane: "p1", tab: "tab1" }, docs, p.cx);
      return all.map((_, i) => text(find(el, `closed-k${i}`)).replace(`Gone ${i}`, ""));
    },
    real = Date.now,
    noon = new Date(2026, 11, 24, 12).getTime(),
    HOUR = 60 * MINUTE;
  try {
    Date.now = () => noon;
    bar.pages.setOpen(true, p.cx);
    const all = [
      { at: noon - 20_000 },
      { at: noon - 5 * MINUTE, left: "3 min left" },
      { at: noon - 2.9 * HOUR },
      { at: noon - 26 * HOUR },
      { at: noon - 4 * 24 * HOUR },
      { at: null, left: "9 min left" },
      { at: null },
    ];
    const said = ["now", "3 min left5m", "2h", "Yesterday", "Sun", "9 min left", ""];
    assert.deepEqual(ends(all), said);
    Date.now = () => noon + 10 * MINUTE;
    assert.deepEqual(ends(all), said, "nothing changes under you while it's open");
    bar.pages.setOpen(false, p.cx);
    ends(all);
    bar.pages.setOpen(true, p.cx);
    assert.equal(ends(all)[0], "10m");
  } finally {
    Date.now = real;
  }
});
const good = (files, name) => {
  files[name] = files[name].replace(/needs you: .*/, "good, that's settled");
};
test("tidying up never closes the doc being read, one that changed since, or one with no time kept yet", async () => {
  const files = { "a.md": "# A\n\na\n", "b.md": "# B\n\nb\n", "c.md": "# C\n\nc\n" };
  const { docs, cx } = await open(files, here);
  docs.show(key("c.md"), cx);
  docs.open = ["a.md", "b.md", "c.md"].map(key);
  docs.save();
  const old = Date.now() - 9 * 86400000;
  localStorage.setItem("looked", JSON.stringify({ [key("b.md")]: old, [key("c.md")]: old }));

  files["b.md"] += "\nNew.\n";
  await docs.load(cx);
  assert.deepEqual(docs.open, [key("a.md"), key("b.md"), key("c.md")]);
});
test("searching lists what it found, best first, and one found by its text opens at the words", async () => {
  const { docs, draw, cx } = await open(
    {
      "a.md": "# Apples\n\nVerdict: good, all picked.\n\n## The gate\n\nThe orchard gate is locked.\n",
      "b.md": "# Orchard plan\n\nTrees.\n",
    },
    here,
  );
  docs.query = "orchard";
  const list = text(find(draw(), "docs-list"));
  assert.ok(list.indexOf("Orchard plan") < list.indexOf("The orchard gate is locked."), list);
  assert.ok(!list.includes("Unread"));

  docs.query = "orchard gate";
  click(find(draw(), `doc-${key("a.md")}`), cx);
  assert.deepEqual([docs.active, docs.search.open, docs.search.words], [key("a.md"), true, "orchard gate"]);
  const doc = docs.doc(),
    scroll = docs.scrolls.get(doc.key);
  for (let i = 0; i <= doc.blocks.length; i++) docs.heights.set(`${doc.key}|${i}`, 2000);
  scroll.content = 4000;
  for (const tick of cx.ticks) tick(cx);
  assert.ok(docs.heldAt(doc, docs.held).top > 2000, "it goes to the words, wherever they are once the doc is measured");
  docs.show(null, cx);
  docs.query = "nowhere to be found";
  assert.ok(text(find(draw(), "docs-list")).includes("No docs match “nowhere to be found”"));
  click(find(draw(), "none-found"), cx);
  assert.equal(docs.query, "");
});
test("searching finds any form of a word, says why, and opens the doc at that line", async () => {
  const { docs, draw, cx } = await open(
      {
        "a.md": `# Apples\n\nVerdict: good, all picked.\n\n${"A line of its own.\n\n".repeat(40)}The orchards by the river were flooded.\n`,
        "b.md": "# Pears\n\nSweet ones.\n",
        "c.md": "# Plums\n\n<!-- an orchard only we see -->\n\nSour ones.\n",
      },
      here,
    ),
    list = () => text(find(draw(), "docs-list")),
    marked = () =>
      findAll(find(draw(), "docs-list"), (n) => style(n, "rounded") === 4 && style(n, "bg") && text(n)).map(text);
  docs.query = "flooding orchard";
  assert.ok(list().includes("The orchards by the river were flooded."), list());
  assert.ok(!/Pears|Plums|Nothing has all/.test(list()), "a comment isn't on the page, so it isn't found");
  assert.deepEqual(marked(), ["orchards", "flooded"]);
  click(find(draw(), `doc-${key("a.md")}`), cx);
  assert.deepEqual([docs.active, docs.search?.open ?? false], [key("a.md"), false], "Find has no such words together");
  assert.equal(docs.arriving?.line, 85);

  docs.show(null, cx);
  docs.query = "sweet orchard gondola";
  assert.match(list(), /Nothing has all of these words\. These have the most of them\./);
  assert.ok(list().includes("Apples") && list().includes("Pears"), list());
});
test("a doc is found by what it says now, a moment after it was saved, and one that's gone isn't", async () => {
  const files = { "a.md": "# Apples\n\nRed ones.\n", "b.md": "# Pears\n\nA lantern.\n" },
    { docs, cx } = await open(files, here),
    titles = (query) => {
      docs.query = query;
      return docs.foundDocs().all.map(({ doc }) => doc.title);
    };
  assert.deepEqual([titles("lanterns"), titles("violet")], [["Pears"], []]);
  files["a.md"] = "# Apples\n\nViolet ones.\n";
  delete files["b.md"];
  await docs.load(cx);
  await settle();
  assert.deepEqual([titles("lanterns"), titles("violet"), titles("red")], [[], ["Apples"], []]);
});
test("a doc read and left alone for a day closes its tab, with nothing saved meanwhile, and the list says when it was read", async () => {
  const page = await open(DOCS, here),
    { docs, draw, cx } = page;
  for (const name of ["report.md", "asks.md", "report.md"]) {
    docs.show(key(name), cx);
    pass(31, page);
  }
  docs.show(null, cx);
  const hours = (n) =>
    localStorage.setItem(
      "looked",
      JSON.stringify({ [key("report.md")]: Date.now() - n * 3600000, [key("asks.md")]: Date.now() - n * 3600000 }),
    );
  const later = () => {
    docs.tidied = Date.now() - 3700000;
    docs.newDay(cx);
  };

  hours(23);
  later();
  assert.deepEqual(docs.open, [key("report.md"), key("asks.md")]);
  hours(25);
  docs.newDay(cx);
  assert.equal(docs.open.length, 2, "it looks once an hour");
  docs.active = key("report.md");
  later();
  assert.equal(docs.open.length, 2, "never the one on screen");
  docs.active = null;
  later();
  assert.deepEqual(docs.open, [key("asks.md")], "one that needs you stays");
  assert.ok(!/Read \d/.test(text(find(draw(), `doc-${key("report.md")}`))), "the gray dot says it");
  assert.match(
    text(restOn(docs.cards, `doc-${key("report.md")}`, draw, cx)),
    /Read .*\d:\d\d[ap]m/,
    "and the card says when",
  );
});
test("a doc read and left alone with a comment that hasn't gone keeps its tab", async () => {
  const page = await open(DOCS, here),
    { docs, cx } = page,
    one = { id: "c1", on: { text: "First line." }, text: "Which font?" };
  docs.show(key("report.md"), cx);
  pass(31, page);
  docs.show(null, cx);
  localStorage.setItem("looked", JSON.stringify({ [key("report.md")]: 1 }));
  for (const kept of [{ list: [one] }, { list: [], drafts: [one] }]) {
    host.state.shared["tc.docs.comments"] = { [key("report.md")]: kept };
    docs.closeStale(cx);
    assert.equal(docs.open.length, 1);
  }
  host.state.shared["tc.docs.comments"] = { [key("report.md")]: { list: [{ ...one, sent: 1 }] } };
  docs.closeStale(cx);
  assert.deepEqual(docs.open, []);
});
test("the search hears of every doc, newest first, one that's done too", async () => {
  // The listing comes in any order, here oldest first.
  const exec = async () => ({
    code: 0,
    stdout: Object.entries(DOCS)
      .map(([name, body], i) => `${NOW - i * 1000} ${body.length} ${PLANS}/${name}`)
      .reverse()
      .join("\n"),
    stderr: "",
  });
  const { draw, cx } = await open(DOCS, { exec }),
    names = Object.keys(DOCS).map((name) => `${PLANS}/${name}`);
  const listed = () => host.state.shared["tc.docs.list"];
  assert.deepEqual(
    listed().map((d) => d.path),
    names,
  );
  assert.ok(listed().every((d) => d.title && d.at > 0));

  markDone(draw, key("asks.md"), cx);

  assert.deepEqual(
    listed().map((d) => d.path),
    names,
  );
});
test("a doc saved again with nothing new to show has no panel draw, and one with a new title does", async () => {
  const { writes } = await loadMod("../shared/one-read.js"),
    files = { ...DOCS },
    saved = Object.keys(files).map((name, i) => [name, NOW - i * 1000]);
  const exec = async () => ({
      code: 0,
      stdout: saved.map(([name, at]) => `${at} ${files[name].length} ${PLANS}/${name}`).join("\n"),
      stderr: "",
    }),
    { docs, cx } = await open(files, { exec });
  const [name, last] = Object.keys(DOCS),
    titleOf = (all) => all.find(({ path }) => path.endsWith(`/${name}`)).title;
  const before = writes();
  for (const [i, one] of [name, last].entries()) {
    files[one] += "\nOne more line.\n";
    saved.find(([it]) => it === one)[1] = NOW + 5000 * (i + 1);
    await docs.load(cx);
    assert.equal(writes(), before, one);
    assert.ok(saidOf("tc.docs.list")[0].path.endsWith(`/${one}`), "and it leads the list");
  }
  files[name] = files[name].replace(/^# .*/m, "# Another name");
  saved[0][1] += 20_000;
  await docs.load(cx);
  assert.ok(writes() > before);
  assert.equal(titleOf(host.state.shared["tc.docs.list"]), "Another name");

  // So does one with another verdict, or one that's gone, also right after saves that showed nothing new.
  for (const change of [
    () => (files[last] = `${/^# .*/m.exec(files[last])[0]}\n\nVerdict: paused\n`),
    () => saved.splice(1, 1),
  ]) {
    for (let i = 0; i < 2; i++) {
      files[name] += "\nOne more line.\n";
      saved[0][1] += 5000;
      await docs.load(cx);
    }
    const quiet = writes();
    change();
    for (const one of saved.slice(1)) one[1] += 5000;
    await docs.load(cx);
    assert.ok(writes() > quiet, String(change));
    const row = host.state.shared["tc.docs.list"].find(({ path }) => path.endsWith(`/${last}`));
    assert.equal(row?.says, saved.some(([it]) => it === last) ? "Paused" : undefined);
    assert.deepEqual(
      host.state.shared["tc.docs.list"].map(({ path }) => path).sort(),
      saved.map(([it]) => `${PLANS}/${it}`).sort(),
    );
  }
});
test("the next look at the docs puts the list right after an older copy of the page wrote its own, or a write that was cut off", async () => {
  const LIST = "tc.docs.list",
    files = { ...DOCS },
    saved = Object.keys(files).map((name, i) => [name, NOW - i * 1000]);
  const exec = async () => ({
      code: 0,
      stdout: saved.map(([name, at]) => `${at} ${files[name].length} ${PLANS}/${name}`).join("\n"),
      stderr: "",
    }),
    { docs, cx } = await open(files, { exec });
  const [name] = Object.keys(DOCS),
    titles = () =>
      [host.state.shared[LIST], saidOf(LIST)].map((all) => all.find(({ path }) => path.endsWith(`/${name}`)).title),
    rename = (title) => {
      files[name] = files[name].replace(/^# .*/m, `# ${title}`);
      saved[0][1] += 20_000;
    },
    older = structuredClone(host.state.shared[LIST]);
  rename("Another name");
  await docs.load(cx);
  assert.deepEqual(titles(), ["Another name", "Another name"]);
  globalThis.tcKept.facts.delete(LIST); // The way every version writes one.
  host.state.shared[LIST] = older;
  await docs.load(cx);
  assert.deepEqual(titles(), ["Another name", "Another name"]);

  const real = host.state.shared;
  let cut = 0;
  host.state.shared = new Proxy(real, {
    set(all, key, value) {
      if (key === LIST && !cut++) throw new Error("interrupted");
      all[key] = value;
      return true;
    },
  });
  rename("A third name");
  await docs.load(cx).catch(() => {});
  assert.equal(cut, 1);
  await docs.load(cx);
  assert.deepEqual(titles(), ["A third name", "A third name"]);
});
test("the sidebar hears which docs need you, newest first, and one marked done leaves at once", async () => {
  const files = { "later.md": "# A later question\n\nVerdict: needs you: yes or no.\n", ...DOCS };
  // The listing comes in any order, here oldest first.
  const exec = async () => ({
    code: 0,
    stdout: Object.entries(files)
      .map(([name, body], i) => `${NOW - i * 1000} ${body.length} ${PLANS}/${name}`)
      .reverse()
      .join("\n"),
    stderr: "",
  });
  const { draw, cx } = await open(files, { exec });
  const listed = () => host.state.shared["tc.docs.needs"].map((d) => [d.title, d.ask]);
  assert.deepEqual(listed(), [
    ["A later question", "Yes or no."],
    ["Pick a font", "Pick one of the two."],
  ]);

  markDone(draw, key("later.md"), cx);

  assert.deepEqual(
    listed().map(([title]) => title),
    ["Pick a font"],
  );
});
test("a doc opened from the sidebar shows in a tab of its own", async () => {
  await open(DOCS, { props: SIDEBAR, ...SESSION });
  host.command(`tc-docs.read=${PLANS}/asks.md`);
  await settle();

  assert.equal(saidNow["tc.docs.open"].path, `${PLANS}/asks.md`);
  assert.deepEqual(host.ran, [["tab.new", { mod: "tc-docs", name: "Docs" }]]);
});
test("a heading's button copies the doc's title, the section and the path, then says so for a moment", async () => {
  const { docs, draw, cx } = await open();
  docs.show(key("asks.md"), cx);
  const at = docs.doc().blocks.findIndex((b) => b.text === "Two"),
    id = `${key("asks.md")}|${at + 1}`;
  let copied = null,
    wake;
  const copy = {
    ...cx,
    write_to_clipboard: (words) => {
      copied = words;
    },
    sleep: () =>
      new Promise((resolve) => {
        wake = resolve;
      }),
  };
  copy.spawn = (fn) => {
    fn(copy);
  };
  const button = () => find(draw(), `link-${id}`);

  assert.equal(button(), null, "nothing is laid out for a heading the pointer was never on");
  find(draw(), `heading-${id}`).handlers.on_hover(true, cx);
  laysOut(draw(), "Two", cx);
  assert.equal(style(button(), "opacity"), 1);
  find(draw(), `heading-${id}`).handlers.on_hover(false, cx);
  assert.equal(style(button(), "opacity"), 0, "it fades out in its place");
  find(draw(), `heading-${id}`).handlers.on_hover(true, cx);

  click(button(), copy);
  assert.equal(copied, `Pick a font, section "Two": ${PLANS}/asks.md`);
  assert.equal(button().tip, "Copied");
  wake();
  await settle();
  assert.equal(button().tip, "Copy a link to this section");
});
test("code in a title or a heading keeps its quote marks, there and in the list of sections", async () => {
  const { docs, draw, cx } = await open({
    "a.md": '# "Say" `echo "hi"`\n\n## Set `"model"` in "it"\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n',
  });
  docs.show(key("a.md"), cx);
  docs.width = 1490;
  docs.height = 900;
  const drawn = text(draw());
  assert.ok(drawn.includes('“Say” echo "hi"'), "the title");
  assert.equal(drawn.split('Set "model" in “it”').length - 1, 2, "the heading and its line in the list");
});
test("quote marks are drawn curly, and a copy of them, by Ctrl+C or the button, has the doc's own", async () => {
  const body = 'It\'s "quick" and `it\'s "code"`.';
  const files = { "a.md": `# Tom's "plan"\n\nVerdict: good, it's done.\n\n## Why\n\n${body}\n\nPlain.\n` },
    { docs, draw, cx } = await open(files);
  docs.show(key("a.md"), cx);
  docs.pane = { x: 0, y: 0 };
  docs.height = 900;
  const drawn = (words) => findAll(draw(), (e) => e.kind === "text_view" && e.arg.text.includes(words))[0];
  assert.ok(drawn("Tom’s “plan”"));
  const words = drawn("“quick”");
  assert.equal(text(words), 'It’s “quick” and `it\'s "code"`.');
  assert.equal(
    docs.doc().blocks.some((b) => b.text === body),
    true,
    "the doc itself is as it was",
  );
  let copied = null;
  const press = () =>
    find(draw(), "docs").handlers["on_action tc-copy-exact"](null, {
      ...cx,
      write_to_clipboard: (words) => {
        copied = words;
      },
    });
  const select = (el, words) => {
    const start = el.arg.text.indexOf(words);
    el.handlers.on_selection_change(
      words ? { text: words, range: { start, end: start + words.length }, position: { x: 200, y: 300 } } : null,
      cx,
    );
  };
  select(words, "“quick” and");
  press();
  assert.equal(copied, '"quick" and');
  click(quoted(draw()), { ...cx, write_to_clipboard: (words) => (copied = words) });
  assert.equal(copied, `"'quick' and" (${key("a.md")}, "Why")`);
  copied = null;
  docs.show(key("a.md"), cx);
  files["a.md"] += "\n## More\n\nAdded.\n";
  await docs.load(cx);
  press();
  assert.equal(copied, '"quick" and', "it's still selected after an agent saves the doc");
  files["a.md"] = files["a.md"].replace("quick", "slow");
  await docs.load(cx);
  copied = null;
  press();
  assert.equal(copied, null, "what was selected isn't there any more");
  select(words, "");
  select(drawn("Tom’s “plan”"), "Tom");
  select(drawn("Tom’s “plan”"), drawn("Tom’s “plan”").arg.text);
  files["a.md"] += "\nMore.\n";
  await docs.load(cx);
  press();
  assert.equal(copied, `Tom's "plan"`, "the title is as it was");
  select(drawn("Tom’s “plan”"), "");
  select(words, "");
  select(drawn("Plain."), "Plain");
  press();
  assert.equal(copied, "Plain", "with no such mark in it too");
  select(drawn("Plain."), "");
  copied = null;
  press();
  assert.equal(copied, null, "with nothing selected the clipboard stays as it is");
});
test("two prices leave find's marks and a copied quote mark where they are in the doc", async () => {
  const words = 'It\'s $5 and **$6** for a "quick" and "quick" fix.',
    { docs, draw, cx } = await open({ "a.md": `# A\n\n${words}\n` }, here);
  docs.show(key("a.md"), cx);
  docs.width = 1200;
  docs.height = 1000;
  docs.runCommand("find=fix", cx);
  const el = () => findAll(draw(), (n) => /fix\.$/.test(n.arg?.text ?? "") && n.handlers?.on_selection_change)[0],
    { text } = el().arg;
  assert.ok(text.includes("\\$5 and **\\$6**"), text);
  const [, [from, to]] = el().calls.find(([name]) => name === "highlight_range");
  assert.equal(text.slice(from, to), "fix");
  let copied = null;
  const start = text.lastIndexOf("“quick”");
  el().handlers.on_selection_change(
    { text: "“quick” fix", range: { start, end: start + 11 }, position: { x: 200, y: 300 } },
    cx,
  );
  find(draw(), "docs").handlers["on_action tc-copy-exact"](null, {
    ...cx,
    write_to_clipboard: (said) => (copied = said),
    propagate() {},
  });
  assert.equal(copied, '"quick" fix');
});
// The button by a selection, while it can be pressed: one on its way out is still drawn for a moment.
const quoted = (root, id = "copy-quote") => (find(root, "quote")?.handlers.on_hover ? find(root, id) : null);
test("pressing the button by a selection copies it though the press clears it, and then says so", async () => {
  const { docs, draw, cx } = await open({
    "a.md": "# Plan\n\nVerdict: good, done.\n\n## Why\n\nIt is quick.\n\nIt is small.\n",
  });
  let copied = null,
    wake;
  const copy = {
      ...cx,
      write_to_clipboard: (words) => {
        copied = words;
      },
      sleep: () =>
        new Promise((resolve) => {
          wake = resolve;
        }),
    },
    button = () => quoted(draw());
  copy.spawn = (fn) => {
    fn(copy);
  };
  docs.show(key("a.md"), cx);
  docs.pane = { x: 0, y: 0 };
  docs.height = 900;
  draw();
  const at = docs.doc().blocks.findIndex((b) => b.text === "It is quick.") + 1,
    select = (piece, words) =>
      docs.selects(docs.doc(), piece)(words && { text: words, position: { x: 200, y: 300 } }, cx);
  select(at, "quick");
  select(at + 1, "It");
  find(draw(), "quote").handlers.on_hover(true, cx);
  select(at, null);
  select(at + 1, null); // As Herdr does on the press.
  click(button(), copy);
  assert.equal(copied, `"quick It" (${key("a.md")}, "Why")`);
  assert.equal(button().tip, "Copied");
  wake();
  await settle();
  assert.equal(button(), null);
  select(at + 1, "small");
  click(button(), copy);
  assert.match(copied, /^"small" \(/, "the next selection starts afresh");
  select(at + 1, null);
  select(at, "quick");
  find(draw(), "quote").handlers.on_hover(true, cx);
  find(draw(), "quote").handlers.on_hover(false, cx);
  select(at, null);
  assert.equal(button(), null, "a press elsewhere clears it");
});
// ---- code blocks

const NAV_SESSION = {
  address: "t7",
  name: "nav",
  state: "live",
  status: "idle",
  report: { app: "claude-code" },
  cwd: "/work",
  created_ms: 1,
};
const CODE =
  "# Nav\n\nVerdict: good, done.\n\nRun this:\n\n```bash\npnpm dev\n```\n\nPaste this into the `nav` session:\n\n```text\nRead the plan and build slice 2, then tell me before you change anything in the settings page at all.\n```\n";
const blockId = (docs, n) =>
  `${docs.doc().key}|${
    docs
      .doc()
      .blocks.map((b, i) => (b.kind === "code" ? i : -1))
      .filter((i) => i >= 0)[n] + 1
  }`;
test("every block of code copies without its fences, and says so for a moment", async () => {
  const { docs, draw, cx } = await open({ "a.md": CODE });
  let copied = null,
    wake;
  const copy = {
    ...cx,
    write_to_clipboard: (words) => {
      copied = words;
    },
    sleep: () =>
      new Promise((resolve) => {
        wake = resolve;
      }),
  };
  copy.spawn = (fn) => {
    fn(copy);
  };
  docs.show(key("a.md"), cx);
  const button = () => find(draw(), `copy-${blockId(docs, 0)}`);
  click(button(), copy);
  assert.equal(copied, "pnpm dev");
  assert.equal(button().tip, "Copied");
  assert.equal(
    style(findAll(button(), (n) => n.kind === "svg").at(-1), "text_color"),
    theme().finished,
    "on the icon, since the button's own color changes under the pointer",
  );
  wake();
  await settle();
  assert.equal(button().tip, "Copy");
});
test("a block the line above hands to a running session opens it, and others don't offer to", async () => {
  const { docs, draw, cx } = await open({ "a.md": CODE }, { terminals: [NAV_SESSION] });
  docs.show(key("a.md"), cx);
  assert.equal(find(draw(), `type-${blockId(docs, 0)}`), null);
  assert.equal(text(find(draw(), `type-${blockId(docs, 1)}`)), "Type into Nav");
  host.state.terminals = [];
  assert.equal(find(draw(), `type-${blockId(docs, 1)}`), null, "its session has closed");
});
// ---- the one thing a doc asks for

const STEP = "# Two commits\n\nVerdict: needs you: say yes.\n\nType `yes` in the `nav` session.\n";
test("the Send bar is drawn in place of the page, and goes without an error", async () => {
  const { dress, lookOf } = await loadMod("../shared/look.js"),
    { docs, draw, cx } = await open(DOCS, {
      props: { part: "send", to: { name: "nav", address: "t7" }, said: "“yes”", overlay: "o1" },
      terminals: [NAV_SESSION],
    });
  assert.equal(
    style(find(draw(), "send-bar"), "border_color"),
    lookOf(dress(theme())).line,
    "in the look the rest of Docs has",
  );
  assert.match(text(draw()), /Typed “yes” into.*Nav.*Send/);
  docs.close(cx);
});
// A press just after a card opened doesn't count.
const aSecondOn = (t, act) => {
  const now = Date.now() + 1000,
    clock = t.mock.method(Date, "now", () => now);
  act();
  clock.mock.restore();
};
test("a doc's card on Home does what it does in Docs and names the session it goes to, and one question on HQ's board keeps Answer", async (t) => {
  const ONE =
      "# Menu\n\nVerdict: needs you: answer question 20.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n",
    LONG = `# Long\n\nVerdict: needs you: start it.\n\nPaste this into the \`nav\` session:\n\n\`\`\`text\n${"word ".repeat(500)}\n\`\`\`\n`;
  const { docs, draw, cx } = await open(
    { "a.md": STEP, "b.md": "# B\n\nVerdict: needs you: merge?\n", "c.md": ONE, "d.md": LONG },
    {
      terminals: [NAV_SESSION],
      shared: { "tc.docs.answers": { [key("c.md")]: { from: { address: "t7", name: "nav" }, said: {} } } },
    },
  );
  const { askOf, questionsIn } = await loadMod("tc-docs/questions.js"),
    named = (name) => docs.docs.find((doc) => doc.key === key(name));
  const item = (id, name, more) => ({
      id,
      kind: "doc",
      title: askOf(named(name)),
      doc: id,
      at: Date.now(),
      path: named(name).path,
      ...more,
    }),
    question = { kind: "question", number: "20", question: "20", asks: questionsIn(named("c.md"))[0].key };
  const items = [
    item("a", "a.md"),
    item("b", "b.md"),
    item("c", "c.md", question),
    item("board", "c.md", { ...question, onBoard: true }),
    item("d", "d.md"),
  ];
  docs.show("home", cx);
  // One card is open at a time, so each is there by itself.
  const alone = (id) => {
    host.state.shared["tc.home.needs"] = {
      at: Date.now(),
      open: 1,
      older: 0,
      quiet: null,
      items: items.filter((one) => one.id === id),
    };
    return text(find(draw(), `needs-${id}-go`));
  };
  assert.deepEqual(
    items.map(({ id }) => alone(id)),
    ["Go to Nav", "Open", "Send answer", "Answer", "Go to Nav"],
  );
  assert.equal(find(draw(), "needs-d-go").tip.length, 301, "a long prompt's tooltip ends");
  alone("a");
  assert.match(text(find(draw(), "needs-a-card")), /Types “yes” in Nav, unsent/);
  alone("c");
  assert.match(text(find(draw(), "needs-c-card")), /Sends Nav “A\. The list”/);
  alone("b");
  aSecondOn(t, () => click(find(draw(), "needs-b-go"), cx));
  assert.equal(docs.active, key("b.md"));
});
test("a card on Home sends nothing for a doc saved with another question since it was listed", async (t) => {
  const body = (id, title) =>
      `# Menu\n\nVerdict: needs you: answer question ${id}.\n\n## ${id}. ${title}\n\n- **a. Yes.** Recommended: it's quicker.\n- **b. No.** Nicer.\n`,
    sent = [],
    files = { "a.md": body(20, "Which menu?") };
  const { docs, draw, cx } = await open(files, {
    terminals: [NAV_SESSION],
    hc: async (args) => {
      sent.push(args);
      return { code: 0, stdout: "", stderr: "" };
    },
    shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } },
  });
  const { askOf, questionsIn } = await loadMod("tc-docs/questions.js"),
    [doc] = docs.docs,
    more = { at: Date.now(), path: doc.path };
  const items = [
      {
        id: "q",
        kind: "question",
        number: "20",
        title: "Which menu?",
        question: "20",
        asks: questionsIn(doc)[0].key,
        ...more,
      },
      { id: "d", kind: "doc", title: askOf(doc), ...more },
    ],
    label = (id) => {
      const alone = items.filter((one) => one.id === id); // Only one card is open at a time.
      host.state.shared["tc.home.needs"] = { at: Date.now(), open: 1, older: 0, quiet: null, items: alone };
      return text(find(draw(), `needs-${id}-go`));
    };
  docs.show("home", cx);
  assert.deepEqual([label("d"), label("q")], ["Send answer", "Send answer"]);
  for (const [id, title] of [
    [20, "Push it to main?"],
    [21, "Which menu?"],
  ]) {
    files["a.md"] = body(id, title);
    await docs.load(cx);
    assert.deepEqual([label("d"), label("q")], ["Answer", "Answer"], title);
    aSecondOn(t, () => click(find(draw(), "needs-q-go"), cx));
    await settle();
    await settle();
  }
  assert.deepEqual(sent, []);
});
test("a card on Home that recommends one answer never sends another its doc recommends since", async () => {
  const body = (a, b) =>
      `# Menu\n\nVerdict: needs you: answer question 20.\n\n## 20. Which menu?\n\n- **a. The list.** ${a}It's quicker.\n- **b. The grid.** ${b}Nicer.\n`,
    files = { "a.md": body("Recommended: ", "") };
  const { docs, draw, cx } = await open(files, {
    terminals: [NAV_SESSION],
    shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } },
  });
  const { questionsIn } = await loadMod("tc-docs/questions.js"),
    [doc] = docs.docs;
  host.state.shared["tc.home.needs"] = {
    at: Date.now(),
    open: 1,
    older: 0,
    quiet: null,
    items: [
      {
        id: "q",
        kind: "question",
        number: "20",
        title: "Which menu?",
        question: "20",
        asks: questionsIn(doc)[0].key,
        pick: "The list",
        why: "It's quicker.",
        at: Date.now(),
        path: doc.path,
      },
    ],
  };
  docs.show("home", cx);
  const label = () => text(find(draw(), "needs-q-go"));
  assert.match(text(find(draw(), "needs-q-card")), /Recommended: The list\. It's quicker/);
  assert.equal(label(), "Send answer");
  Object.assign(docs, { width: 500, height: 500 });
  assert.match(
    text(find(draw(), "needs-q-card")),
    /Recommended: The list\. It's quicker/,
    "in a short, narrow pane too",
  );
  files["a.md"] = body("", "Recommended: ");
  await docs.load(cx);
  assert.equal(label(), "Answer");
});
test("one question's recommended answer goes out from its card, and a note says where", async () => {
  const sent = [],
    notes = [];
  const { draw, cx } = await open(
    {
      "a.md":
        "# Menu\n\nVerdict: needs you: pick one.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n",
    },
    {
      terminals: [NAV_SESSION],
      shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } },
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
      notify: (note) => notes.push(note),
    },
  );
  const button = find(draw(), `act-${key("a.md")}`);
  assert.equal(text(button), "Send answer");
  click(button, cx);
  await settle();
  await settle();
  assert.deepEqual(
    sent.map(([verb, to, words]) => [verb, to, words.split("\n")[0]]),
    [["send", "t7", "20a"]],
  );
  assert.equal(notes[0].title, "Sent to Nav");
});
test("a card's one-click answer sends nothing when what it was drawn from has changed, and opens its doc instead", async () => {
  const BODY =
      "# Menu\n\nVerdict: needs you: pick one.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n",
    KEY = key("a.md");
  const kept = (change) => {
    const all = host.state.shared["tc.docs.answers"];
    host.state.shared["tc.docs.answers"] = { ...all, [KEY]: { ...all[KEY], ...change } };
  };
  const q = async (docs) =>
    (await loadMod("tc-docs/questions.js")).questionsIn(docs.docs.find((doc) => doc.key === KEY))[0].key;
  for (const [name, change] of Object.entries({
    "another page picked b": async (docs) => kept({ said: { [await q(docs)]: { pick: "b" } } }),
    "a note was written": async (docs) => kept({ said: { [await q(docs)]: { note: "Neither." } } }),
    "a note is still under the doc's older words": () =>
      kept({ said: { old: { note: "Neither.", asked: { id: "20", title: "Which menu?" } } } }),
    "another session asks now": () => kept({ from: { address: "t8", name: "menu" } }),
    "its session closed": () => {
      host.state.terminals = [];
    },
    "the doc asks something else": async (docs, cx, files) => {
      files["a.md"] = BODY.replace("Which menu?", "Which menu goes?");
      await docs.load(cx);
    },
  })) {
    const sent = [],
      notes = [],
      copied = [],
      files = { "a.md": BODY };
    const { docs, draw, cx } = await open(files, {
      terminals: [NAV_SESSION, { ...NAV_SESSION, address: "t8", name: "menu" }],
      shared: { "tc.docs.answers": { [KEY]: { from: { address: "t7", name: "nav" }, said: {} } } },
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
      notify: (note) => notes.push(note),
    });
    cx.write_to_clipboard = (words) => copied.push(words);
    const button = find(draw(), `act-${KEY}`);
    await change(docs, cx, files);
    click(button, cx);
    await settle();
    await settle();
    assert.deepEqual([sent, notes, copied], [[], [], []], name);
    assert.equal(docs.active, KEY, name);
  }
});
test("a card's one-click answer leaves a comment still being written", async () => {
  const sent = [],
    comment = { id: "c1", on: { kind: "text", text: "The list.", section: "", index: 0 }, text: "Half a thou" };
  const { draw, cx } = await open(
    {
      "a.md":
        "# Menu\n\nVerdict: needs you: pick one.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n",
    },
    {
      terminals: [NAV_SESSION],
      shared: {
        "tc.docs.comments": { [key("a.md")]: { list: [], drafts: [comment] } },
        "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } },
      },
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
    },
  );
  click(find(draw(), `act-${key("a.md")}`), cx);
  await settle();
  await settle();
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0][2], /Half a thou/);
  assert.deepEqual(host.state.shared["tc.docs.comments"][key("a.md")].drafts, [comment]);
});
test("the doc on screen and its section can be looked up, once the scrolling rests", async () => {
  const { docs, draw, cx } = await open();
  const here = () => {
    const { path, section } = host.state.shared["tc.docs.here"] ?? {};
    return [path?.split("/").at(-1), section];
  };
  const tick = () => {
      for (const fn of cx.ticks) fn(cx);
    },
    rest = () => {
      for (let i = 0; i < 6; i++) tick();
    };
  docs.show(key("asks.md"), cx);
  docs.arrivesUntil = 0; // The page is in.
  draw();
  rest();
  assert.deepEqual(here(), [undefined, undefined], "where its sections are isn't known yet");
  // Each piece is 100 tall, so the second heading is 400 down.
  for (const name of ["asks.md", "report.md"]) for (let i = 0; i < 12; i++) docs.heights.set(`${key(name)}|${i}`, 100);
  rest();
  assert.deepEqual(here(), ["asks.md", "One"]);

  docs.scrolls.get(key("asks.md")).y = 420;
  draw();
  tick();
  tick();
  assert.deepEqual(here(), ["asks.md", "One"], "still on the way there");
  rest();
  assert.deepEqual(here(), ["asks.md", "Two"]);

  docs.show(key("report.md"), cx);
  docs.arrivesUntil = 0;
  rest();
  assert.deepEqual(here(), ["asks.md", "Two"], "a page that isn't drawn isn't on screen");
  draw();
  rest();
  assert.deepEqual(here(), ["report.md", null]);
});
test("a long doc drawn when there's no time keeps what's on screen, and the rest holds its place", async () => {
  const body = Array.from({ length: 40 }, (_v, i) => `Line ${i + 1}.`).join("\n\n"),
    { docs, draw, cx } = await open({ "a.md": `# Long\n\nVerdict: good, done.\n\n${body}\n` });
  docs.show(key("a.md"), cx);
  draw();
  const k = docs.doc().key,
    scroll = docs.scrolls.get(k),
    has = (n) => says(draw(), `Line ${n}.`),
    gap = (i) => find(draw(), `gap-${k}|${i}`);
  [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${k}|${i}`, 100 + i));
  scroll.viewport_size = () => ({ width: 1000, height: 400 });
  docs.held = null;
  docs.pieces.ahead = 0.5;
  docs.pieces.enough = 0;
  assert.deepEqual([has(1), has(3), has(20), has(40)], [true, true, false, false]);
  const from = findAll(draw(), (n) => /^gap-/.test(n.elementId ?? ""))[0],
    first = Number(from.elementId.split("|").at(-1)),
    tops = docs.tops(docs.doc());
  assert.equal(style(from, "h"), tops.at(-1) - tops[first], "as tall as all it stands for");
  scroll.offset = () => ({ x: 0, y: docs.tops(docs.doc())[20] });
  assert.ok(docs.pieces.near(scroll.offset().y));
  assert.deepEqual([has(1), has(20), gap(20)], [false, true, null]);
  docs.pieces.ahead = Infinity;
  assert.deepEqual([has(1), has(40), gap(1)], [true, true, null], "with time, all of it");
});
test("a draw of the page that was cut off is tried again", async () => {
  const { docs, cx } = await open();
  const waits = [];
  let redrawn = 0;
  const own = {
    ...cx,
    notify() {
      redrawn++;
    },
    timer: { ...cx.timer, after: (_ms, fn) => waits.push(fn) },
  };
  docs.motion.looking = false;
  docs.draw = () => {
    throw new Error("interrupted");
  };
  assert.throws(() => docs.render(own));
  waits.shift()(own);
  assert.equal(redrawn, 1);
});
// ---- the TL;DR in the top card

const pointsOf = (draw) => findAll(find(draw(), "tldr") ?? {}, (n) => n.arg?.text !== undefined).map((n) => n.arg.text);
test("a question right under a TL;DR's heading can still be answered", async () => {
  const { docs, draw, cx } = await open({
    "a.md":
      "# A\n\nVerdict: needs you: pick one\n\n## TL;DR\n\n- It works.\n\n**1. Which color?**\n\n- **1a. Red.** Recommended: it's warm.\n- **1b. Blue.** Cold.\n",
  });
  docs.show(key("a.md"), cx);
  assert.deepEqual(pointsOf(draw), ["It works."], "the first is the result, with no mark of a list");
  const [q] = docs.asks;
  assert.ok(find(draw(), `choice-${q.key}-a`) && find(draw(), `choice-${q.key}-b`));
});
// A doc in a real folder, so what it links to can be there or not. `press` follows a link, and `said` is what it says it did.
async function linked(files = DOCS) {
  const root = tempFolder("docs-links-").replace(/\\/g, "/");
  mkdirSync(`${root}/docs/task`, { recursive: true });
  mkdirSync(`${root}/away`);
  for (const [name, body] of [
    ["docs/task/near.png", "p"],
    ["docs/task/two words.png", "p"],
    ["away/far.JPG", "p"],
    ["docs/task/data.csv", "a"],
    ["docs/task/100%.txt", "a"],
    ["docs/task/cafe\u0301.csv", "a"],
  ])
    writeFileSync(`${root}/${name}`, body);
  mkdirSync(`${root}/app/docs-images`, { recursive: true });
  const opened = await open(files, { ...here, appHome: `${root}/app` }),
    { docs, draw, cx } = opened,
    copied = [];
  docs.show(key(Object.keys(files)[0]), cx);
  Object.assign(docs, { width: 1000, height: 800 });
  // A click's own cx is spent once the click is over, as Herdr has it; what it starts gets another.
  let spent = false,
    goesOn = false;
  Object.assign(cx, { write_to_clipboard: (words) => copied.push(words), timer: { every() {}, after() {} } });
  const clicked = {
    ...cx,
    write_to_clipboard: (words) => {
      if (spent) throw new Error("the cx is spent");
      copied.push(words);
    },
    spawn: (run) => {
      goesOn = true;
      run(cx);
    },
  };
  const doc = { ...docs.doc(), path: `${root}/docs/task/plan.md` };
  const press = async (url) => {
    docs.closeImage();
    docs.said.leave();
    copied.length = 0;
    spent = goesOn = false;
    docs.openLink(url, doc)(clicked);
    spent = true;
    if (goesOn) await until(() => docs.zoomed || docs.said.now); // One with nowhere to go is over at once.
  };
  return {
    ...opened,
    root,
    doc,
    copied,
    press,
    said: () => {
      const el = find(draw(), "said");
      return el && text(el);
    },
  };
}
test("a link to a picture opens it enlarged, wherever its file is", async () => {
  const { docs, root, press, copied, said } = await linked();
  for (const [url, file] of [
    ["near.png", "docs/task/near.png"],
    ["two%20words.png", "docs/task/two words.png"],
    ["two words.png", "docs/task/two words.png"],
    ["../../away/far.JPG", "away/far.JPG"],
    [`file:///${root.replace(/^\//, "")}/away/far.JPG`, "away/far.JPG"],
  ]) {
    await press(url);
    assert.equal(docs.enlargedOf(docs.zoomed)?.file, `${root}/${file}`, url);
    assert.deepEqual([docs.zoomed.alt, copied, said()], [file.split("/").at(-1), [], null]);
  }
});
test("a picture asked for by its path opens with a # or a % in it, and a link to a line of a doc in the list goes there", async () => {
  const { docs, doc } = await linked(),
    asked = [];
  docs.openFile = (url) => asked.push(partsOf(url).path);
  const { partsOf } = await loadMod("../shared/open-file.js"),
    { resolvePath } = await loadMod("../shared/markdown.js");
  docs.takes({ picture: "C:/C#/100%25.png", stays: true }, { notify() {} });
  assert.equal(resolvePath(asked[0], ""), "C:/C#/100%25.png");

  for (const [end, line, section] of [
    ["#L3", 3, null],
    ["#steps", null, "#steps"],
  ]) {
    docs.openLink(`${docs.docs[0].path}${end}`, doc)({ notify() {}, spawn() {} });
    assert.deepEqual([docs.arriving.line, docs.arriving.section], [line, section]);
  }
});
test("a link to any other file opens it in Files, and one to nothing says that", async () => {
  const { docs, doc, root, press, copied, said } = await linked(),
    shown = () => {
      const { root: folder, path, line } = host.state.shared["tc-files.open"] ?? {};
      delete host.state.shared["tc-files.open"];
      return folder ? [`${folder}/${path}`, line] : null;
    },
    opens = async (url) => {
      const pressed = press(url);
      await until(() => host.state.shared["tc-files.open"]);
      docs.said.now = { words: null }; // It says nothing, so the press would wait for words.
      await pressed;
      docs.said.now = null;
      return shown();
    };
  for (const [url, file, line = null] of [
    ["data.csv", "docs/task/data.csv"],
    ["data.csv:3", "docs/task/data.csv", 3],
    ["100%.txt", "docs/task/100%.txt"],
    ["caf\u00e9.csv", "docs/task/caf\u00e9.csv"], // An accent the disk writes the other way.
  ])
    assert.deepEqual([await opens(url), copied], [[`${root}/${file}`, line], []], url);
  for (const url of ["gone.png", "gone.csv", "nowhere/near.png"]) {
    await press(url);
    assert.deepEqual([copied, docs.zoomed, said()], [[], null, `Couldn't find ${url.split("/").at(-1)}`]);
  }
  await press("../gone/plan.md");
  assert.equal(said(), "Couldn't find gone/plan.md", "most docs are called plan.md, so its folder says which");
  docs.openLink(
    `#${doc.title
      .toLowerCase()
      .replace(/[^a-z0-9 -]/g, "")
      .replace(/ /g, "-")}`,
    doc,
  )({ notify() {}, spawn() {} });
  assert.equal(docs.said.now?.words, "Couldn't find gone/plan.md", "its own title is the top, so nothing new is said");
  await press("#nowhere");
  assert.deepEqual([copied, said()], [[], "Couldn't find that section"]);
  await press("");
  assert.deepEqual([copied, docs.zoomed, said()], [[], null, null], "a link with no address");
  for (const url of ["//host/share/near.png", "file://host/share/near.png"]) {
    await press(url);
    assert.deepEqual(
      [copied, docs.zoomed, said()],
      [["//host/share/near.png"], null, "Copied the path to near.png"],
      "a share's host isn't asked",
    );
  }
  await press("mailto:someone@example.com");
  assert.deepEqual([copied, said()], [["someone@example.com"], "Copied the address"]);
});
// Why a doc is there, and what changed in it, as its session writes them between the verdict and the summary.
const WHY = '**Why you have this:** you said "people drop off".',
  topped = (says, rest = "a") =>
    `# One page\n\nVerdict: needs you: pick one.\n\n${says}\n\n## TL;DR\n\n- One page.\n\n## The order\n\n${rest}\n\n### Fields\n\nb\n\n## The total\n\nc\n`;
const topLine = (page, id = "top-line") => {
  const line = find(page.draw(), id);
  return line && text(line);
};
// What's under the result, as its label without the time and the words of each row.
const updates = (page) => {
  const all = find(page.draw(), "updates");
  if (!all) return null;
  const rows = findAll(all, ({ elementId: id }) => /^update-\d+$/.test(id ?? ""));
  return {
    label: text(find(all, "updates-label")).replace(/ at .*$/, ""),
    rows: rows.map((row) => text(row).replace(/^(?:\d+:\d\d[ap]m|Yesterday)/, "")),
  };
};
const sinceRead = (page) => {
  const { label, rows } = updates(page);
  return label === "New since you read it" ? rows.join(" ") : undefined;
};
test("a mostly rewritten doc hides what changed until the count in its bar shows it, in a narrow panel too", async () => {
  const page = await reread(
      "new.md",
      topped(WHY),
      `# One page\n\nVerdict: good.\n\n${WHY}\n\n## Another\n\n${"All of this is other words. ".repeat(20)}\n\n## And one more\n\n${"So is this. ".repeat(20)}\n`,
    ),
    button = () => find(page.draw(), "highlights"),
    counts = () => text(find(page.draw(), "changed-words")),
    shows = () => page.docs.highlighted(page.docs.doc());
  assert.deepEqual(
    updates(page),
    {
      label: "Mostly rewritten since you read it",
      rows: ["New: [Another](#another), [And one more](#and-one-more). Taken out: ~~The order~~, ~~The total~~."],
    },
    "the line says so, and which parts are new and gone",
  );
  for (const width of [1200, 380]) {
    page.docs.width = width;
    assert.match(counts(), /^\d+ changes?$/);
    assert.equal(shows(), false);
    click(button(), page.cx);
    assert.equal(shows(), true);
    click(button(), page.cx);
    assert.equal(shows(), false);
  }
});
test("what changed says since when until you've read it, and why you have the doc stays under it", async () => {
  const page = await reread(
    "one.md",
    topped(WHY),
    topped(`${WHY}\n\n**What changed:** the card comes last in [the order](#the-order).`, "a, then the card"),
  );
  assert.equal(
    sinceRead(page),
    "The card comes last in [the order](#the-order)",
    "the section it links to isn't named again",
  );
  click(find(inMenu(page), "read-mark"), page.cx);
  page.docs.close(key("one.md"), page.cx);
  page.docs.show(key("one.md"), page.cx);
  assert.deepEqual(
    updates(page),
    { label: "Latest updates", rows: ["The card comes last in [the order](#the-order)"] },
    "read again",
  );
  assert.match(topLine(page, "top-why"), /^\*\*Why you have this:\*\* you said “people drop off”\.$/);
});
test("a doc that says why under Where it stands still names the sections that changed since you read it", async () => {
  const doc = (order) =>
      `# Two\n\nVerdict: good.\n\n## Where it stands\n\nIt's live.\n\n${WHY}\n\n## The order\n\n${order}\n\n## The total\n\nc\n`,
    page = await reread("in-page.md", doc("a"), doc("a, then the card"));
  assert.equal(sinceRead(page), "[The order](#the-order) changed.");
});
test("what changed never names the heading over the summary, which isn't on the page", async () => {
  const doc = (live, order = "a", more = "") =>
      `# Two\n\nVerdict: good.\n\n## Where it stands\n\nIt's live${live}.\n\n${WHY}\n\n${more}## The order\n\n${order}\n\n${"The same words stay here. ".repeat(10)}\n`,
    says = async (...now) => sinceRead(await reread("over.md", doc(""), doc(...now)));
  assert.equal(await says(" on a Mac"), "The summary changed.");
  assert.equal(await says(" on a Mac", "a, then the card"), "[The order](#the-order) changed.");
  assert.equal(await says("", "a", "One more thing.\n\n"), "The start of it changed.");
  const long = (words) => `${words} `.repeat(40),
    page = await reread(
      "new.md",
      `# Two\n\n## The old part\n\n${long("Some old words.")}\n`,
      `# Two\n\n## Where it stands\n\nIt's live.\n\n## Another\n\n${long("Nothing like that.")}\n`,
    );
  assert.match(topLine(page), /New: \[Another\]\(#another\)\. Taken out/);
});
test("every doc opens with its result, then what's new, what it asks of you, and why you have it", async () => {
  const { docs, draw, cx } = await open({
      "list.md": topped(WHY),
      "stands.md": `# Two\n\nVerdict: needs you: pick one.\n\n**What changed:** the total.\n\n## Where it stands\n\nIt's live.\n\n${WHY}\n\nMore of it.\n`,
      "only.md": "# Three\n\nVerdict: good, it's live since noon.\n",
      "bare.md": "# Four\n\nVerdict: good, nothing for you: with HQ\n",
      "other.md": "# Five\n\n## The order\n\nIt opens with a section.\n",
    }),
    top = (name) => {
      docs.show(key(name), cx);
      const card = find(draw(), "top-card");
      return card && text(card);
    };
  assert.match(top("list.md"), /^One page\.Needs you.*Pick one\..*Why you have this/s);
  assert.match(top("stands.md"), /^It’s live\.Latest updates.*The totalNeeds you.*Pick one\..*Why you have this/s);
  assert.equal(text(draw()).match(/Why you have this/g).length, 1, "nothing shows twice");
  assert.match(text(draw()), /More of it\./, "the rest is right under it");
  assert.match(top("only.md"), /^It’s live since noon\.$/, "the verdict is the result where nothing else says it");
  assert.equal(top("bare.md"), null, "nothing to say, so nothing shows");
  assert.equal(top("other.md"), null);
});
test("what changed in a doc comes right after its result", async () => {
  const page = await reread("one.md", topped(WHY), topped(`${WHY}\n\n**What changed:** the total.`, "other")),
    drawn = text(find(page.draw(), "top-card"));
  assert.match(drawn, /^One page\.New since you read it.*The total\[The order.* also changed\.Needs you/s);
});
test("a link in a doc's top line that leads nowhere has the wavy line, as one on the page has", async () => {
  const page = await reread("one.md", topped(WHY), topped("**Why you have this:** it's in [the plan](nowhere.md)."));
  click(find(inMenu(page), "read-mark"), page.cx);
  page.docs.close(key("one.md"), page.cx);
  page.docs.show(key("one.md"), page.cx);
  assert.match(topLine(page, "top-why"), /the plan/);
  assert.equal(find(page.draw(), `why-${key("one.md")}-dead`), null);
  page.docs.dead.of = () => new Set(["nowhere.md"]);
  assert.ok(find(page.draw(), `why-${key("one.md")}-dead`));
});
// The page after a reload: another copy starts while the last one's boxes can still be read, and is drawn until what was
// being typed is back in its box.
async function reloaded() {
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null; // A test's copies share the build that says so.
  const next = await page(),
    waits = [];
  next.cx.timer.after = (_ms, fn) => waits.push(fn);
  for (let i = 0; i < 4; i++) {
    next.draw();
    await settle();
    for (const fn of waits.splice(0)) fn(next.cx);
  }
  return next;
}
const ONE_PAGE = { focused: { pane: "p1", tab: "tab1" }, panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }] };
const typeIn = (input, words, cx) => {
  input.listeners.focus({}, cx);
  input.set_value(words);
  input.set_selected_range({ start: 2, end: 2 });
  input.listeners.change({}, cx);
};
test("a note, a comment or a search being typed goes on after a reload, in the same doc or list", async () => {
  const files = {
    "asks.md":
      "# Pick a font\n\nVerdict: needs you: question 1\n\n## 1. Which font?\n\n- **a. The old one:** it reads well.\n- **b. The new one:** it's wider.\n\nMore text.\n",
    "report.md": DOCS["report.md"],
  };
  const note = ({ docs }) => [...docs.answers.notes.values()][0]?.input;
  const boxes = {
    note: {
      open: ({ docs, cx }) => docs.show(key("asks.md"), cx),
      box: note,
      says: ({ docs }) =>
        Object.values(host.state.shared["tc.docs.answers"][key("asks.md")].said)[0].note === "half a word",
    },
    comment: {
      open: ({ docs, cx }) => {
        docs.show(key("report.md"), cx);
        docs.comments.open(docs.doc(), 1);
      },
      box: ({ docs }) => docs.comments.input,
      says: ({ docs }) =>
        docs.comments.box.text === "half a word" && placeOf(docs.doc(), docs.comments.box.on).index === 1,
    },
    find: {
      open: ({ docs, cx }) => {
        docs.show(key("report.md"), cx);
        docs.openFind();
      },
      box: ({ docs }) => docs.search.input,
      says: ({ docs }) => docs.search.open && docs.search.words === "half a word",
    },
    list: {
      open: ({ docs, cx }) => docs.show(null, cx),
      box: ({ docs }) => docs.find,
      says: ({ docs }) => docs.query === "half a word",
    },
  };
  for (const [name, { open: opens, box, says }] of Object.entries(boxes)) {
    const was = await open(files, ONE_PAGE);
    opens(was);
    const at = was.docs.here();
    typeIn(box(was), "half a word", was.cx);

    const other = at === key("asks.md") ? null : key("asks.md"),
      beside = await page();
    beside.docs.at = "tab2";
    beside.docs.show(other, beside.cx); // Another tab turned to something else since.
    const now = await reloaded();
    assert.equal(now.docs.here(), at, `${name}: the same page`);
    assert.equal(box(now).value(), "half a word", name);
    assert.deepEqual(box(now).selected_range(), { start: 2, end: 2 }, `${name}: the caret`);
    assert.equal(InputState.focused, box(now), `${name}: the keyboard`);
    assert.ok(says(now), `${name}: and the page knows`);
    assert.equal(now.docs.wasTyping, null, `${name}: once`);

    box(now).listeners.blur({}, now.cx);
    assert.equal(globalThis[Symbol.for("tc.typing")]["tc-docs"].box, null, `${name}: not once it was left`);
  }
});
test("a search opened on the list with nothing typed yet stays open through a reload", async () => {
  const was = await open(DOCS, ONE_PAGE);
  was.docs.show(null, was.cx);
  click(find(was.draw(), "find-open"), was.cx);
  was.docs.find.listeners.focus({}, was.cx);
  const now = await reloaded();
  assert.equal(InputState.focused, now.docs.find);
  assert.ok(find(now.draw(), "find"), "it's drawn, since a box that isn't gets no letters");
  now.docs.find.listeners.focus({}, now.cx);
  now.docs.find.listeners.blur({}, now.cx);
  assert.ok(find(now.draw(), "find-open"), "and folds once it's left");
});
// A note half typed in the doc that asks, with its page.
async function halfTyped(state = {}) {
  const files = {
    "asks.md":
      "# Pick a font\n\nVerdict: needs you: question 1\n\n## 1. Which font?\n\n- **a. The old one:** it reads well.\n- **b. The new one:** it's wider.\n",
  };
  const was = await open(files, { ...ONE_PAGE, ...state });
  was.docs.show(key("asks.md"), was.cx);
  const [note] = was.docs.answers.notes.values();
  typeIn(note.input, "half a word", was.cx);
  return { was, note, said: () => Object.values(host.state.shared["tc.docs.answers"][key("asks.md")].said)[0] };
}
// A page as Herdr starts, left on asks.md with the report open too, whose list doesn't come until `list` is called.
async function starting(shows = {}, want = null) {
  const come = [],
    kept = Object.keys(DOCS).map((name) => ({ path: `${PLANS}/${name}`, title: name, at: NOW })),
    state = { ...ONE_PAGE, shared: { "tc.docs.list": kept, ...shows } },
    was = await open(DOCS, state),
    { exec } = host.state;
  was.docs.show(key("report.md"), was.cx);
  was.docs.show(key("asks.md"), was.cx);
  host.state.exec = async (...args) => {
    await new Promise((done) => come.push(done));
    return exec(...args);
  };
  // The list from the page before is there for the next in these tests, where Herdr has just started.
  const now = await page();
  now.docs.docs = null;
  if (want) saidNow["tc.docs.open"] = want;
  now.cx.spawn((cx) => now.docs.readEarly(cx));
  await settle();
  const list = async () => {
    for (const go of come.splice(0)) go();
    for (let i = 0; i < 4; i++) await settle();
  };
  return { ...now, list };
}
test("a page left on a doc shows it before the rest is listed", async () => {
  const { docs, draw, list } = await starting();
  assert.equal(docs.docs, null);
  assert.equal(docs.doc()?.title, "Pick a font");
  assert.match(text(draw()), /Pick a font/);

  const { blocks } = docs.doc();
  await list();
  assert.equal(docs.docs.length, 2);
  assert.equal(docs.doc().blocks, blocks, "the same doc, so nothing on it is drawn anew");
});
test("a doc isn't shown early in a tab that was left on another page", async () => {
  const { docs, list } = await starting({ "tc.docs.shows": { tab1: "home" } });
  assert.equal(docs.doc(), null);
  await list();
  assert.equal(docs.docs.length, 2);
});
test("a page's row keeps its tabs until the docs are read, with what it knew of each, and still says where you went meanwhile", async () => {
  const { docs, cx, draw, list } = await starting(),
    row = () => saidOf("tc.docs.bar").p1,
    on = () => row().docs.map((tab) => [tab.key, tab.on, tab.asks]),
    [first, second] = docs.open,
    asks = { key: first, name: "First", title: "First", on: docs.active === first, unsent: 2, asks: true },
    [early] = docs.early;
  draw();
  globalThis.tcKept.facts.clear();
  host.state.shared["tc.docs.bar"] = { p1: { page: "docs", docs: [asks], tools: { find: true } } };
  docs.early = null; // The page learns its tab, and its row is due, before that doc is read.
  for (const read of [null, [early]]) {
    docs.early = read;
    docs.sayBar();
    assert.deepEqual(on(), [
      [first, docs.active === first, true],
      [second, docs.active === second, false],
    ]);
    assert.deepEqual([row().tools, row().docs[0].unsent], [{ find: true }, 2]);
  }
  docs.error = "busy";
  docs.sayBar();
  assert.equal(row().reading, false, "a read that failed holds back no tab that was closed meanwhile");
  docs.error = null;
  docs.show("home", cx);
  docs.sayBar();
  assert.deepEqual([row().page, row().reading], ["home", true]);
  assert.deepEqual(on(), [
    [first, false, true],
    [second, false, false],
  ]);
  await list();
  docs.sayBar();
  assert.equal(row().docs[0].unsent, 0, "and then what they are now");
});
test("a page opened for another doc waits for it, and doesn't show the one it was left on", async () => {
  const want = { path: `${PLANS}/report.md`, pane: "p1", at: Date.now() };
  const { docs, cx, list } = await starting({}, want);
  assert.equal(docs.doc(), null);
  await list();
  docs.takeHandoff(cx);
  assert.equal(docs.doc()?.title, "The report");
});
test("marking a doc done before the others are read leaves what needs you as it was", async () => {
  const { docs } = await open(),
    [doc] = docs.docs,
    needs = [{ path: "x" }, { path: "y" }];
  host.state.shared["tc.docs.needs"] = needs;
  const { setDone } = await loadMod("tc-docs/store.js"); // One that has read nothing yet.
  setDone(doc, true);
  assert.deepEqual(host.state.shared["tc.docs.needs"], needs);
});
test("a page left for another while Docs is still loading after a reload stays left, and the words are kept", async () => {
  const { said } = await halfTyped(),
    { readTextFile } = host.state;
  let come;
  host.state.exec = (
    (exec) =>
    async (...args) => {
      await new Promise((done) => {
        come = done;
      });
      return exec(...args);
    }
  )(host.state.exec);
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const next = await page(),
    waits = [];
  next.cx.timer.after = (_ms, fn) => waits.push(fn);
  next.docs.docs = null;
  next.docs.wasTyping.input.set_value("half a word more");
  next.docs.wasTyping.input.listeners.blur({}, next.cx);
  next.docs.show("home", next.cx);
  come();
  for (let i = 0; i < 4; i++) {
    await settle();
    next.draw();
    for (const fn of waits.splice(0)) fn(next.cx);
  }
  assert.equal(next.docs.here(), "home");
  assert.equal(said().note, "half a word more");
  assert.equal(next.docs.wasTyping, null);
});
test("a note that went while Docs was reloaded doesn't come back", async () => {
  const { said } = await halfTyped();
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const answers = globalThis[Symbol.for("tc.typing")]["tc-docs"].box,
    { what } = answers;
  answers.what = () => {
    const was = what();
    const all = host.state.shared["tc.docs.answers"];
    const [[id, one]] = Object.entries(all[key("asks.md")].said);
    host.state.shared["tc.docs.answers"] = {
      ...all,
      [key("asks.md")]: { ...all[key("asks.md")], said: { [id]: { ...one, note: "" } } },
    };
    return was;
  };
  const next = await reloaded(),
    [note] = next.docs.answers.notes.values();
  next.docs.answers.keepNotes(next.docs.doc());
  assert.deepEqual([note.input.value(), said().note], ["", ""]);
});
test("the box that stands in after a reload goes when what it waits for never comes", async () => {
  const waited = async (next) => {
    const waits = [];
    next.cx.timer.after = (_ms, fn) => waits.push(fn);
    const run = async () => {
      for (let i = 0; i < 4; i++) {
        for (const tick of next.cx.ticks) tick(next.cx);
        next.draw();
        await settle();
        for (const fn of waits.splice(0)) fn(next.cx);
      }
    };
    await run();
    assert.ok(next.docs.wasTyping, "it's still waited for");
    next.docs.wasTyping.left.at -= 60_000;
    await run();
    assert.equal(next.docs.wasTyping, null);
  };
  await halfTyped();
  host.state.exec = async () => {
    throw new Error("no shell");
  };
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const next = await page();
  next.docs.docs = null;
  next.docs.error = "no shell";
  await waited(next);

  const { docs, cx } = await open(DOCS, ONE_PAGE);
  docs.show("activity", cx);
  typeIn(docs.activity.box, "nav", cx); // Its log is empty, as when it can't be read.
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  await waited(await page());
});
// The Docs tab beside a terminal's, with the clock and both tabs acting as Herdr's do. `go` brings one to the front.
async function behind(more = {}) {
  const w = await tabbed({ ...DOCS, "notes.md": "# Release notes\n\nText.\n", ...more }, [
      { id: "tab1", name: "Docs", named: true, active: true },
      { id: "tab2", name: "2" },
    ]),
    [{ page, cx }] = w.pages;
  host.state.panes[1] = { pane: "p2", terminal: "t9", tab: "tab2" };
  w.pages.pop();
  const { tabFace } = await loadMod("../shared/tab.js"),
    { openDoc } = await loadMod("../shared/open-page.js");
  const turn = () => {
      page.comeBack();
      page.takeHandoff(cx);
    },
    face = () => {
      const { name, state } = tabFace(w.tabs[0], host.state.panes, new Map());
      return [name, state];
    };
  const go = (i) => {
    w.tabs.forEach((tab, n) => {
      tab.active = n === i;
    });
    host.state.focused = { tab: w.tabs[i].id, pane: `p${i + 1}` };
  };
  w.tick(4);
  page.settled = true;
  // As the store listed them, so each has the time it asked at.
  const listed = host.state.shared["tc.docs.needs"],
    needs = (...names) => {
      host.state.shared["tc.docs.needs"] = names.map((name) => {
        const doc = listed.find((one) => one.path.endsWith(`/${name}`));
        assert.ok(doc, name);
        return doc;
      });
    };
  needs();
  page.show(key("notes.md"), cx);
  page.arrivesUntil = 0; // It's in, and says so.
  page.comeBack();
  page.past = [];
  return { page, cx, turn, face, go, needs, openDoc };
}
test("a doc that begins to ask while Docs is behind another tab is the one you land on, with what you were reading a Back away", async () => {
  const { page, cx, turn, face, go, needs } = await behind();
  assert.deepEqual(face(), ["Release notes", null]);
  go(1);
  turn();
  needs("asks.md");
  assert.deepEqual(face(), ["Pick a font", "blocked"]);
  assert.equal(page.active, key("notes.md"), "nothing turns out of sight");
  go(0);
  turn();
  assert.equal(page.active, key("asks.md"));
  assert.deepEqual(face(), ["Pick a font", "blocked"], "looking at it doesn't take the mark away");
  page.go("back", cx);
  turn();
  assert.deepEqual([page.active, face()], [key("notes.md"), ["Release notes", null]]);
  saidNow["tc.docs.open"].at -= 5000; // Well after that turn, which the page waits out.
  go(1);
  turn();
  needs("asks.md");
  assert.deepEqual(face(), ["Release notes", null], "one you went on from doesn't take you off your doc again");
  go(0);
  turn();
  assert.equal(page.active, key("notes.md"));
});
async function overQuestion(pair) {
  const doc = { key: key("looks.md") };
  const { showPicture, showPair } = await loadMod("../shared/ask-picture.js");
  const { docs, cx } = await open(
    { "looks.md": "# Looks\n\n## One\n\n![First](one.png)\n" },
    { props: { part: "picture", doc, index: 1, card: pair ? 0 : 400, pair }, focused: { tab: "t1", pane: "p1" } },
  );
  if (pair) showPair(pair, docs.doc(), 1);
  else showPicture("hq 7", { left: 60, card: 400 }, { doc, index: 1 });
  const at = host.ran.findLastIndex(([name]) => name === "openOverlay");
  host.state.props = { ...host.ran[at][1].props, overlay: `overlay-${at + 1}` };
  docs.height = 900;
  docs.imageOf = () => ({ path: "docs-images/one.png", size: { width: 2000, height: 1000 } });
  return { docs, cx };
}
test("questions and pairs show the dimmed page even before their first tick", async () => {
  for (const pair of [{ pictures: [] }, null]) {
    const { docs, cx } = await overQuestion(pair);
    const drawn = docs.render(cx),
      shade = pair ? find(drawn, "docs-picture-shade") : drawn; // A pair's fades in as it grows.
    assert.equal(style(shade, "bg"), `${dress(theme()).background}cc`);
  }
});
test("Escape belongs to a picture even before it loads, and can't close its replacement", async () => {
  const { showFile, bigPicture, shutPicture } = await loadMod("../shared/ask-picture.js");
  const { docs, cx } = await overQuestion();
  assert.ok(host.ran.some(([name]) => name === "page.focus"));
  const { handlers } = find(docs.render(cx), "docs-picture"),
    due = [];
  cx.timer.after = (_ms, fn) => due.push(fn);
  let stopped = 0;
  cx.stop_propagation = () => stopped++;
  handlers.on_key_down({ key: "escape" }, cx);
  handlers.on_key_up({ key: "escape" }, cx);
  assert.equal(stopped, 2);
  showFile({ file: "next.png" });
  due.forEach((fn) => fn(cx));
  assert.equal(bigPicture(), "next.png");
  shutPicture(false);
});
test("a question's picture stays up for a comment that's still going, and Escape closes it once that has gone, or at a second press", async () => {
  const body =
      "# Looks\n\nVerdict: needs you: one.\n\n## 7. Which look?\n\n![Two looks](two.png)\n\n- **a. A drop.** Recommended: exact.\n- **b. A dot.**\n",
    key = "~/.claude/plans/looks.md",
    { showPicture, bigPicture, hasUnsent } = await loadMod("../shared/ask-picture.js");
  for (const presses of [1, 2]) {
    const { docs, cx } = await open(
      { "looks.md": body },
      { props: { part: "picture", doc: { key }, index: 1 }, focused: { tab: "t1", pane: "p1" } },
    );
    showPicture("hq 7", { left: 392 }, { doc: { key }, index: 1 });
    const [, spec] = host.ran.findLast(([name]) => name === "openOverlay");
    host.state.props = {
      ...spec.props,
      overlay: `overlay-${host.ran.findLastIndex(([name]) => name === "openOverlay") + 1}`,
    };
    docs.height = 900;
    docs.imageOf = () => ({ path: "docs-images/two.png", size: { width: 2000, height: 1000 } });
    docs.aloneTick(cx);
    assert.equal(style(docs.render(cx), "rounded"), 13, "it has the corner of the pane it's over");
    docs.answers.busy = 1;
    docs.aloneTick(cx);
    assert.equal(hasUnsent(), true);
    for (let i = 0; i < presses; i++) docs.key({ key: "escape", keystroke: "escape" }, cx);
    docs.aloneTick(cx);
    assert.equal(bigPicture(), presses === 1 ? "hq 7" : null);
    if (presses > 1) continue;
    docs.answers.busy = 0;
    docs.aloneTick(cx);
    assert.equal(bigPicture(), null);
  }
});
for (const when of ["just before its picture opens", "while its picture is up"])
  test(`a doc that moves ${when} still has it on screen, and takes a comment on it`, async () => {
    const { showPicture, bigPicture, shutPicture } = await loadMod("../shared/ask-picture.js"),
      [from, to] = ["looks.md", "moved.md"].map((name) => `~/.claude/plans/${name}`),
      isFirst = when.startsWith("just"),
      body = "# Looks\n\nVerdict: good, nothing for you.\n\nWords.\n\n![Two looks](two.png)\n",
      about = { doc: { key: from }, index: 1 },
      files = { [isFirst ? "moved.md" : "looks.md"]: body };
    const { docs, cx } = await open(files, {
      props: { part: "picture", ...about, width: 1200, height: 900 },
      focused: { tab: "t1", pane: "p1" },
      shared: isFirst ? { "tc.docs.moved": { [from]: to } } : {},
    });
    showPicture("hq 7", { left: 392 }, about);
    host.state.props = {
      ...host.state.props,
      overlay: `overlay-${host.ran.findLastIndex(([name]) => name === "openOverlay") + 1}`,
    };
    docs.height = 900;
    docs.imageOf = () => ({ path: "docs-images/two.png", size: { width: 2000, height: 1000 } });
    const isDrawn = () => Boolean(find(docs.render(cx), "zoomed-picture"));
    if (!isFirst) {
      docs.aloneTick(cx);
      assert.ok(isDrawn());
      move(files, "looks.md", "moved.md");
      await docs.load(cx);
    }
    docs.aloneTick(cx);
    assert.ok(isDrawn());
    assert.equal(docs.doc()?.key, to);
    assert.equal(bigPicture(), "hq 7");
    click(find(docs.render(cx), "zoomed-comment"), cx);
    docs.comments.input.set_value("Too dark");
    docs.comments.input.listeners.change({}, cx);
    click(find(docs.render(cx), "comment-add"), cx);
    assert.deepEqual(
      docs.comments.waiting(docs.doc()).map(({ text }) => text),
      ["Too dark"],
    );
    shutPicture(false);
  });
test("a still opens ready for a comment, with a failure's words in the box, and keeps them through a reload", async () => {
  const { showStill, shutPicture } = await loadMod("../shared/ask-picture.js"),
    key = "~/.claude/plans/looks.md",
    still = { src: "two.png", copy: "docs-ready/two.png", size: { width: 2000, height: 1000 } },
    files = { "looks.md": "# Looks\n\nVerdict: good, nothing for you.\n\n![Taken then](two.png)\n" },
    { cx } = await open(files, { focused: { tab: "t1", pane: "p1" } });
  showStill(key, still, "Couldn't send\nIt stopped answering\n");
  const [, spec] = host.ran.findLast(([name]) => name === "openOverlay"),
    props = {
      ...spec.props,
      width: 1200,
      height: 900,
      overlay: `overlay-${host.ran.findLastIndex(([name]) => name === "openOverlay") + 1}`,
    },
    opened = async () => {
      host.state.props = props;
      const page = new (await loadMod("tc-docs/main.js")).default();
      page.init({}, cx);
      page.height = 900;
      await settle();
      page.aloneTick(cx);
      page.render(cx);
      return page;
    };
  const page = await opened();
  assert.equal(page.zoomed?.path ?? page.images.get(`${key}|two.png`)?.path, still.copy);
  assert.equal(page.comments.input.value(), "Couldn't send\nIt stopped answering\n");
  assert.equal(page.zoomed.alt, "Taken then");
  assert.equal(find(page.render(cx), "zoomed-caption"), null, "what it says of itself is for the session");
  page.comments.input.set_value("Couldn't send\nIt stopped answering\nAgain today");
  page.comments.input.listeners.change({}, cx);
  assert.match((await opened()).comments.input.value(), /Again today$/);
  shutPicture(false);
});
// A still of the window as the button opens it, in a copy of Docs of its own. `reload` is what an update of the panel does.
async function stillUp(panes = [], isQuestion = false, history = null, prepare = null) {
  for (const kept of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) kept.box = kept.left = null; // An earlier test's.
  const { showPicture, showStill, shutPicture } = await loadMod("../shared/ask-picture.js"),
    { commentsOn } = await loadMod("../shared/doc-comments.js"),
    key = "~/.claude/plans/looks.md",
    size = { width: 2000, height: 1000 },
    { cx, docs } = await open(
      {
        "looks.md":
          "# Looks\n\nVerdict: good, nothing for you.\n\n![New](two.png)\n\nBetween.\n\n![Old](one.png)\n" +
          (history ? "\n## Skipped\n\n![Empty](empty.png)\n\n## Earlier\n\n![Older](older.png)\n" : ""),
      },
      { focused: { tab: "t1", pane: "p1" }, panes },
    );
  cx.focus_handle = () => ({
    focus() {
      host.ran.push(["page.focus"]);
      const was = InputState.focused; // The box that had the keyboard loses it.
      InputState.focused = null;
      was?.listeners.blur?.({}, cx);
    },
    is_focused: () => false,
  });
  prepare?.(docs.docs[0]);
  if (isQuestion)
    showPicture(
      "hq 7",
      { left: 0 },
      { doc: { key }, index: docs.docs[0].blocks.findIndex(({ src }) => src === "two.png") },
    );
  else showStill(key, { src: "two.png", copy: "docs-ready/two.png", size, history });
  const [, spec] = host.ran.findLast(([name]) => name === "openOverlay"),
    overlay = `overlay-${host.ran.findLastIndex(([name]) => name === "openOverlay") + 1}`,
    tick = (page) => {
      page.aloneTick(cx);
      page.render(cx);
    },
    opened = async ({ starts = null } = {}) => {
      const { default: Docs } = await loadMod("tc-docs/main.js");
      host.state.props = {};
      if (starts) new Docs().init({}, cx); // The page behind it is loaded again too, and first.
      host.state.props = { ...spec.props, width: 1200, height: 900, overlay };
      const page = new Docs();
      page.init({}, cx);
      page.height = 900;
      starts?.(); // It waits for its doc now.
      await settle();
      if (page.wasTyping) {
        tick(page);
        assert.equal(page.zoomed, null, "its box waits for a size, or it gets no letters");
      }
      page.width = 1200;
      if (isQuestion && page.wasTyping) {
        for (const name of ["one", "two"]) page.images.delete(`${key}|${name}.png`);
        tick(page);
        assert.ok(!page.wasTyping.to, "the letters wait for its picture, since a box that isn't drawn gets none");
      }
      for (const name of ["one", "two", ...(history ? ["older", "empty"] : [])]) {
        page.wholes.set(`docs-ready/${name}.png`, {});
        page.images.set(`${key}|${name}.png`, {
          hash: page.docs?.[0].hash,
          path: `docs-ready/${name}.png`,
          size,
          reading: false,
        });
      }
      tick(page);
      return page;
    };
  return {
    cx,
    key,
    tick,
    page: await opened(),
    reload(page) {
      tick(page);
      return opened();
    },
    loads: opened,
    types(page, words) {
      page.comments.input.set_value(words);
      page.comments.input.listeners.change({}, cx);
    },
    steps(page) {
      page.stepImage(1, cx);
      tick(page);
    },
    kept: () => commentsOn({ key }),
    // Each comment's words, and where its area begins.
    said() {
      const { list, drafts } = commentsOn({ key });
      return [...list, ...drafts].map(({ text, on }) => [text, on.spot?.area?.[0] ?? null]).sort();
    },
    shut: () => shutPicture(false),
  };
}
test("the still arrows visit each commented picture with its own words and answer, skipping empty looks", async () => {
  const { page, cx, tick, shut } = await stillUp([], false, ["one.png", "older.png"]),
    { anchorOf } = await loadMod("tc-docs/comment-store.js"),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    { addReply } = await loadMod("../shared/doc-threads.js"),
    doc = page.doc(),
    list = ["one", "older"].map((id, i) => {
      const src = `${id}.png`,
        on = anchorOf(
          doc,
          doc.blocks.findIndex((b) => b.src === src),
        );
      if (i) on.spot = { area: [880, 840, 990, 960], shape: "box", of: [2000, 1000], src };
      return { id, on, text: `Comment ${id}`, sent: Date.now() - 5000, at: Date.now() - 6000 };
    });
  keepComments(doc, { list });
  for (const { id } of list) addReply(id, { by: { address: "t1", name: "HQ", app: null }, text: `Answer ${id}` });
  const draw = () => page.render(cx);
  assert.equal(text(find(draw(), "zoomed-at")), "1 of 3");
  for (const [arrow, position, name] of [
    ["next", 2, "one"],
    ["next", 3, "older"],
    ["prev", 2, "one"],
  ]) {
    click(find(draw(), `zoomed-${arrow}`), cx);
    tick(page);
    const tree = draw();
    assert.equal(text(find(tree, "zoomed-at")), `${position} of 3`);
    assert.equal(page.zoomed.src, `${name}.png`);
    assert.ok(text(tree).includes(`Comment ${name}`), text(tree));
    assert.ok(text(tree).includes(`Answer ${name}`), text(tree));
    assert.ok(!text(tree).includes(`Answer ${name === "one" ? "older" : "one"}`));
    if (name === "older") {
      const card = find(tree, "zoomed-said"),
        area = page.zoomed.onScreen(list[1].on.spot, page.zoomed.shown());
      assert.ok(
        style(card, "left") >= area.x + area.wide ||
          style(card, "left") + style(card, "w") <= area.x ||
          style(card, "top") + page.zoomed.boxTall <= area.y,
        "the thread leaves the marked area visible",
      );
    }
  }
  shut();
});
test("only answers in view for two consecutive looks count as seen on a still", async () => {
  const { page, cx, tick, steps, shut } = await stillUp([], false, ["one.png"]),
    { anchorOf } = await loadMod("tc-docs/comment-store.js"),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    { addReply, answersOn } = await loadMod("../shared/doc-threads.js"),
    doc = page.doc(),
    on = anchorOf(
      doc,
      doc.blocks.findIndex((b) => b.src === "one.png"),
    ),
    list = ["first", "below"].map((id) => ({ id, on, text: `Comment ${id}`, sent: Date.now() - 5000 }));
  keepComments(doc, { list });
  for (const { id } of list) addReply(id, { by: { address: "t1", name: "HQ" }, text: `Answer ${id}` });
  steps(page);
  const line = find(page.render(cx), "zoomed-said");
  assert.match(text(line), /Answer first.*Answer below/);
  const scroll = style(kids(line)[0], "track_scroll");
  for (const row of kids(kids(line)[0])) row.handlers.on_size_change?.({ width: 400, height: 180 }, cx);
  if (scroll) Object.assign(scroll, { viewport: 200, content: 360 });
  const seen = () => list.map(({ id }) => answersOn(id).seen);
  tick(page);
  assert.deepEqual(seen(), [0, 0]);
  host.state.window.active = false;
  tick(page);
  host.state.window.active = true;
  tick(page);
  assert.deepEqual(seen(), [0, 0]);
  tick(page);
  assert.deepEqual(seen(), [1, 0]);
  scroll.y = 160;
  tick(page);
  assert.deepEqual(seen(), [1, 0]);
  tick(page);
  assert.deepEqual(seen(), [1, 1]);
  shut();
});
test("the still arrows show the heading's comment and the new picture's own comment on return", async () => {
  const { anchorOf } = await loadMod("tc-docs/comment-store.js"),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    { page, cx, tick, types, shut } = await stillUp([], false, ["Earlier"], (doc) => {
      const on = anchorOf(
        doc,
        doc.blocks.findIndex((b) => b.kind === "h2" && b.text === "Earlier"),
      );
      keepComments(doc, { list: [{ id: "heading", on, text: "On the heading" }] });
    });
  types(page, "On the new picture");
  page.comments.add(page.doc());
  for (const [arrow, words, other] of [
    ["next", "On the heading", "On the new picture"],
    ["prev", "On the new picture", "On the heading"],
  ]) {
    click(find(page.render(cx), `zoomed-${arrow}`), cx);
    tick(page);
    const shown = text(find(page.render(cx), "zoomed-said"));
    assert.ok(shown.includes(words), `expected ${words}, saw ${shown}`);
    assert.ok(!shown.includes(other));
  }
  shut();
});
const AREA = { area: [200, 100, 600, 300], shape: "box" },
  OTHER = { area: [900, 500, 1200, 700], shape: "box" };
const STOOD = {
  "in the box of an area": async ({ page, types, reload, said }) => {
    page.putSpot(AREA);
    types(page, "This gap");
    const next = await reload(page);
    assert.equal(next.comments.input.value(), "This gap");
    assert.deepEqual(next.comments.box.on.spot.area, AREA.area);
    types(next, "This gap is too wide");
    assert.deepEqual(said(), [["This gap is too wide", 200]]);
  },
  "with ink and no word yet, and then some": async ({ page, cx, types, reload, said }) => {
    page.pickTool("ink", cx);
    page.putSpot({ ink: [AREA.area], area: AREA.area });
    const next = await reload(page);
    assert.ok(next.comments.box.on.spot.ink);
    assert.equal(next.marking.shape, "ink");
    types(next, "This gap");
    const last = await reload(next);
    types(last, `${last.comments.input.value()} is too wide`);
    assert.deepEqual(
      said().map(([text]) => text),
      ["This gap is too wide"],
    );
  },
  "on an older still": async ({ page, types, steps, reload, said }) => {
    steps(page);
    types(page, "This gap");
    const next = await reload(page),
      { doc, index } = next.zoomed.set;
    assert.equal(doc.blocks[index].src, "one.png");
    types(next, `${next.comments.input.value()} is too wide`);
    assert.deepEqual(said(), [["This gap is too wide", null]]);
  },
  "back in the first of two areas": async ({ page, types, reload, said }) => {
    page.putSpot(AREA);
    types(page, "First");
    const { id } = page.comments.box;
    page.putSpot(OTHER);
    types(page, "Second");
    page.openPin(id);
    const next = await reload(page);
    types(next, `${next.comments.input.value()} more`);
    assert.deepEqual(said(), [
      ["First more", 200],
      ["Second", 900],
    ]);
  },
  "on an area with no word yet": async ({ page, types, reload, said }) => {
    page.putSpot(AREA);
    types(page, "First");
    page.putSpot(OTHER);
    const next = await reload(page);
    assert.equal(next.comments.input.value(), "");
    types(next, "Second");
    assert.deepEqual(said(), [
      ["First", 200],
      ["Second", 900],
    ]);
  },
  "in one that was added": async ({ page, types, reload, kept }) => {
    page.putSpot(AREA);
    types(page, "Added");
    page.comments.add(page.doc());
    const [{ id }] = kept().list;
    page.openPin(id);
    const next = await reload(page);
    assert.deepEqual([next.comments.box.id, next.comments.input.value()], [id, "Added"]);
  },
  "in an area that was marked a moment before it": async ({ page, types, tick, loads, said }) => {
    page.putSpot(AREA);
    types(page, "First");
    tick(page);
    page.putSpot(OTHER);
    types(page, "Sec");
    const next = await loads();
    types(next, `${next.comments.input.value()}ond`);
    assert.deepEqual(said(), [
      ["First", 200],
      ["Second", 900],
    ]);
  },
  "with Draw on and nothing drawn": async ({ page, cx, reload }) => {
    page.pickTool("ink", cx);
    const { marking, comments } = await reload(page);
    assert.deepEqual([marking.on, marking.shape, comments.box], [true, "ink", null]);
  },
  "with no tool on": async ({ page, reload }) => {
    page.stopMarking();
    const { marking, comments } = await reload(page);
    assert.deepEqual([marking.on, comments.box], [false, null]);
  },
};
for (const [where, check] of Object.entries(STOOD))
  test(`a reload opens a still where you were, ${where}`, async () => {
    const still = await stillUp();
    await check(still);
    still.shut();
  });
// Starts a still again while you type in it. `types` is asked before each step until the box has its words back, for letters of that moment.
async function typedThrough(still, page, types) {
  const { cx, tick, loads } = still,
    { after } = cx.timer,
    waits = [],
    old = page.comments.input,
    keys = () => {
      const more = types(),
        input = InputState.focused;
      if (!more || !input || input === old) return; // With no box, or one that went with its copy, the letter is gone.
      const { start } = input.selected_range(),
        words = input.value();
      input.set_value(words.slice(0, start) + more + words.slice(start));
      input.set_selected_range({ start: start + more.length, end: start + more.length });
      input.listeners.change({}, cx);
    };
  tick(page);
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null; // A test's copies share the build that says so.
  cx.timer.after = (_ms, fn) => waits.push(fn);
  old.listeners.blur = null; // Herdr tells a copy that's ending nothing more.
  const next = await loads({
    starts() {
      old.value = () => {
        throw new Error("gone");
      };
      old.listeners = {};
      keys();
    },
  });
  for (let i = 0; i < 5; i++) {
    keys();
    tick(next);
    await settle();
    for (const fn of waits.splice(0)) {
      keys();
      fn(cx);
    }
  }
  cx.timer.after = after;
  return next;
}
const writesIn = ({ comments }, words, cx) => {
  const end = words.length;
  InputState.focused = comments.input;
  comments.input.listeners.focus({}, cx);
  comments.input.set_value(words);
  comments.input.set_selected_range({ start: end, end });
  comments.input.listeners.change({}, cx);
};
const letters = (from = 0) => {
  let n = from;
  return {
    next: () => String.fromCharCode(97 + (n++ % 26)),
    all: () => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + (i % 26))).join(""),
  };
};
test("what you type on a still or a question's picture as Docs loads is all in its box, in order, through one reload after another", async () => {
  for (const [start, docsPanes, isQuestion] of [
    ["This gap ", 1, false],
    ["", 1, false],
    ["This gap ", 2, false],
    ["This gap ", 1, true],
    ["This gap ", 2, true],
  ]) {
    const still = await stillUp(
        Array.from({ length: docsPanes }, (_, i) => ({ pane: `p${i + 1}`, mod: "tc-docs", tab: "t1" })),
        isQuestion,
      ),
      { cx, said, shut } = still,
      typed = letters();
    let { page } = still;
    page.putSpot(AREA);
    writesIn(page, start, cx);
    for (let i = 0; i < 3; i++) {
      page = await typedThrough(still, page, typed.next);
      assert.equal(
        page.comments.input.value(),
        start + typed.all(),
        `after reload ${i + 1}, with Docs panes: ${docsPanes}`,
      );
      assert.deepEqual(page.comments.box.on.spot.area, AREA.area);
      assert.ok(page.writesOn(page.zoomed), "its box is the one over the picture");
      assert.equal(InputState.focused, page.comments.input, "with the keyboard");
      assert.equal(page.wasTyping, null);
      assert.deepEqual(said(), [[start + typed.all(), 200]]);
    }
    shut();
  }
});
test("a question's other picture is the one that's up again after a reload, with the box you were typing in", async () => {
  const still = await stillUp([{ pane: "p1", mod: "tc-docs", tab: "t1" }], true),
    { cx, said, shut, steps } = still,
    typed = letters();
  let { page } = still;
  steps(page);
  assert.equal(
    page.zoomed.set.index,
    page.doc().blocks.findIndex(({ src }) => src === "one.png"),
  );
  page.putSpot(AREA);
  writesIn(page, "This one ", cx);
  page = await typedThrough(still, page, typed.next);
  assert.equal(
    page.zoomed.set.index,
    page.doc().blocks.findIndex(({ src }) => src === "one.png"),
  );
  assert.ok(page.writesOn(page.zoomed));
  assert.deepEqual(said(), [["This one " + typed.all(), 200]]);
  shut();
});
test("the box over a picture stays there when its words become a second version", async () => {
  for (const isQuestion of [false, true]) {
    const still = await stillUp([], isQuestion),
      { cx, key, page, kept, shut, tick } = still,
      { keepComments } = await loadMod("tc-docs/comment-store.js");
    page.putSpot(AREA);
    writesIn(page, "send it", cx);
    keepComments({ key }, { drafts: kept().drafts.map((d) => ({ ...d, text: "send it today" })) });
    for (const words of ["send it later", "send it later on"]) {
      still.types(page, words);
      tick(page);
      assert.ok(page.writesOn(page.zoomed), words);
      assert.equal(page.comments.input.value(), words);
    }
    assert.deepEqual(new Set(kept().drafts.map(({ text }) => text)), new Set(["send it today", "send it later on"]));
    shut();
  }
});
test("a still's comment that another window added with more words as Docs loads opens with those, and no other does", async () => {
  const still = await stillUp(),
    { cx, page, tick, types, kept, key, shut } = still,
    { keepComments } = await loadMod("../shared/doc-comments.js");
  page.putSpot(OTHER);
  types(page, "Another");
  page.putSpot(AREA);
  const { id } = page.comments.box;
  writesIn(page, "This gap", cx);
  tick(page);
  let added = false;
  const next = await typedThrough(still, page, () => {
    if (!added) {
      added = true;
      const { list, drafts } = kept(),
        its = drafts.find((d) => d.id === id);
      keepComments(
        { key },
        { list: [...list, { ...its, text: "This gap and more" }], drafts: drafts.filter((d) => d !== its) },
      );
    }
    return "";
  });
  assert.deepEqual([next.comments.box?.id, next.comments.input.value()], [id, "This gap and more"]);
  assert.ok(next.writesOn(next.zoomed));
  assert.equal(InputState.focused, next.comments.input, "with the keyboard");
  shut();
});
test("a still that two quick reloads start twice keeps its words with the later one, beside two Docs panes", async () => {
  const still = await stillUp([1, 2].map((n) => ({ pane: `p${n}`, mod: "tc-docs", tab: "t1" }))),
    { cx, page, tick, shut } = still,
    { default: Docs } = await loadMod("tc-docs/main.js");
  page.putSpot(AREA);
  writesIn(page, "This gap", cx);
  // The start before hears of its doc only after the later one has.
  tick(page);
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const [first, second] = [new Docs(), new Docs()];
  for (const one of [first, second]) one.init({}, cx);
  await settle();
  for (const one of [first, second]) Object.assign(one, { width: 1200, height: 900 });
  tick(second);
  tick(first);
  assert.ok(second.wasTyping.to.input, "the later one has the words");
  assert.equal(first.wasTyping, null);
  shut();
});
test("a box you just closed on a still stays closed as it loads again", async () => {
  const { page, types, tick, loads, shut } = await stillUp();
  page.putSpot(AREA);
  types(page, "This gap");
  tick(page);
  page.shutBox();
  assert.equal((await loads()).comments.box, null);
  shut();
});
test("a still's comment sent from elsewhere as Docs loads stays as it went, and a letter typed since goes on as a change to it", async () => {
  for (const more of ["", "x"]) {
    const still = await stillUp(),
      { cx, page, tick, kept, key, shut } = still,
      { keepComments } = await loadMod("../shared/doc-comments.js");
    page.putSpot(AREA);
    writesIn(page, "This gap", cx);
    tick(page);
    let went = false;
    const next = await typedThrough(still, page, () => {
      if (went) return "";
      went = true; // This copy hasn't read its doc by then.
      host.ran.length = 0;
      const { list, drafts } = kept();
      keepComments({ key }, { list: [...list, ...drafts].map((c) => ({ ...c, sent: 5, to: "t1" })), drafts: [] });
      return more;
    });
    const { list, drafts } = kept();
    assert.deepEqual(
      list.map((c) => [c.text, c.sent]),
      [["This gap", 5]],
    );
    assert.equal(next.wasTyping, null);
    if (more) {
      assert.deepEqual(
        drafts.map((d) => [d.id, d.text]),
        [[list[0].id, "This gapx"]],
      );
      assert.equal(next.comments.input.value(), "This gapx");
      assert.equal(InputState.focused, next.comments.input);
    } else {
      assert.deepEqual([drafts, next.comments.box], [[], null]);
      assert.ok(
        host.ran.some(([name]) => name === "page.focus"),
        "Escape closes the picture again",
      );
    }
    shut();
  }
});
// Whatever you did before it, a reload changes nothing you'd see: the picture, the tool, the box and its words, and what's kept.
test("at random, a reload leaves a still as it was, and never opens what has been sent", async () => {
  for (let seed = 1; seed <= 12; seed++) {
    const still = await stillUp(),
      { page: first, cx, key, tick, reload, loads, types, steps, kept, shut } = still,
      { keepComments } = await loadMod("../shared/doc-comments.js"),
      did = [];
    let page = first,
      turn = seed * 7919,
      word = 0;
    const random = (n) => (turn = (turn * 48271) % 2147483647) % n,
      pick = (some) => some[random(some.length)],
      open = () => (page.writesOn(page.zoomed) ? page.comments.box : null),
      sent = (all) => all.map((c) => (c.sent ? c : { ...c, sent: 5, to: "t1" })),
      goes = () => {
        const { list, drafts } = kept(),
          said = drafts.filter((d) => d.text.trim());
        keepComments(
          { key },
          { list: sent([...list.filter((c) => !said.some((d) => d.id === c.id)), ...said]), drafts: [] },
        );
      },
      stands = () => {
        const { set } = page.zoomed,
          { on, shape } = page.marking,
          box = open(),
          { list, drafts } = kept();
        return {
          src: set.doc.blocks[set.index].src,
          tool: on ? shape : null,
          box: box && { words: box.text, area: box.on.spot?.area ?? null },
          said: [...list, ...drafts.filter((d) => d.text.trim())].map(({ id, text }) => `${id} ${text}`).sort(),
        };
      };
    const step = {
      area: () => page.putSpot(pick([AREA, OTHER])),
      types: () => open() && types(page, `${open().text}w${word++} `),
      pin: () => {
        const { doc, index } = page.zoomed.set,
          pin = pick(page.comments.pinsOn(doc, index));
        if (pin) page.openPin(pin.id);
      },
      adds: () => open()?.text.trim() && page.comments.add(page.doc()),
      shuts: () => open() && page.shutBox(),
      tool: () => page.pickTool(pick(["box", "ink"]), cx),
      steps: () => steps(page),
      back: () => page.stepImage(-1, cx),
      goes,
    };
    for (let i = 0; i < 25; i++) {
      const name = pick(Object.keys(step));
      await step[name]();
      did.push(name);
      tick(page);
      if (random(3)) continue;
      const was = stands();
      if (was.box && random(2)) {
        const { id } = open(),
          before = kept(),
          typed = letters();
        writesIn(page, was.box.words, cx);
        page = await typedThrough(still, page, () => (random(2) ? typed.next() : ""));
        was.box.words += typed.all();
        const { list } = before; // One that was added or sent stays as it was, beside its change.
        was.said = [...list, ...before.drafts.filter((d) => d.id !== id && d.text.trim()), { id, text: was.box.words }]
          .filter((c) => c.text.trim())
          .map((c) => `${c.id} ${c.text}`)
          .sort();
        did.push("typed through a reload");
      } else {
        page = await reload(page);
        did.push("reload");
      }
      assert.deepEqual(stands(), was, `seed ${seed} after ${did.join(", ")}`);
      // It can go to its session as the panel loads.
      const { list, drafts } = kept(),
        waits = [...list.filter((c) => !c.sent), ...drafts].some((c) => c.id === open()?.id && c.text.trim());
      if (random(4) || !waits) continue;
      tick(page);
      goes();
      page = await loads();
      assert.equal(open(), null, `seed ${seed}: a sent one opened after ${did.join(", ")}`);
      did.push("sent as it loaded");
    }
    shut();
  }
});
test("a picture never takes the keyboard from where you went, nor fails where its doc lost all pictures", async () => {
  const { page, key, types, tick, shut } = await stillUp(),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    focuses = () => host.ran.filter(([name]) => name === "page.focus").length;
  page.putSpot(AREA);
  types(page, "This gap");
  page.comments.focused = true;
  tick(page);
  const had = focuses();
  page.comments.focused = false; // You pressed Send in the Inbox.
  page.answers.busy++; // One of its own is still on its way.
  keepComments({ key }, { list: [], drafts: [] });
  tick(page);
  assert.equal(page.comments.box, null);
  assert.equal(focuses(), had);
  page.zoomed.set.index = -1;
  assert.doesNotThrow(() => page.aloneTick(page.cx));
  shut();
});
test("Send in a picture leaves the picture with the keyboard, though the send blurs its box", async () => {
  const { page, types, tick, kept, shut } = await stillUp(),
    focuses = () => host.ran.filter(([name]) => name === "page.focus").length;
  page.putSpot(AREA);
  types(page, "This gap");
  tick(page);
  const had = focuses();
  page.answers.busy++; // Its own send, pressed here.
  page.comments.take(page.doc());
  tick(page);
  assert.equal(page.comments.box, null);
  assert.equal(kept().drafts.length, 0);
  assert.equal(focuses(), had + 1);
  shut();
});
// A picture that opened to be commented on goes once its Send is there. Whatever you did meanwhile keeps it, and no word goes with it.
const SENDS = {
  "goes once its Send is there": [async () => {}, true],
  "goes with a comment on all of it": [async () => {}, true, { onAll: true }],
  "stays when the Send failed": [async () => {}, false, { fails: true }],
  "stays with another comment written since": [
    ({ page, types }) => (page.putSpot(OTHER), types(page, "And this")),
    false,
  ],
  "stays with a spot marked since and no word yet": [({ page }) => page.putSpot(OTHER), false],
  "stays while something is being drawn": [({ page }) => page.zoomed.begin({ x: 400, y: 300 }, "ink", page.cx), false],
  "stays with another comment that waits with its box closed": [
    ({ page, types }) => {
      page.putSpot(OTHER);
      types(page, "And this");
      page.shutBox();
    },
    false,
  ],
  "stays on an older one you went to": [
    ({ page, steps }) => {
      steps(page);
      page.shutBox();
    },
    false,
  ],
  "stays when it's a question's": [async () => {}, false, { isQuestion: true }],
  "stays when it was sent from an older one": [
    ({ page, cx }) => {
      page.stepImage(-1, cx);
      page.shutBox();
    },
    false,
    { first: ({ page, steps }) => steps(page) },
  ],
};
for (const [
  name,
  [meanwhile, goes, { fails = false, isQuestion = false, onAll = false, first = null } = {}],
] of Object.entries(SENDS))
  test(`a picture you commented on ${name}`, async () => {
    const still = await stillUp([], isQuestion),
      { page, cx, key, tick, types, said, shut } = still,
      { bigPicture } = await loadMod("../shared/ask-picture.js"),
      sent = [],
      lands = async () => {
        await until(() => tried); // It looks on the real disk first.
        for (let i = 0; i < 30; i++) await settle();
      };
    let tried = false;
    Object.assign(host.state, {
      terminals: [
        { address: "t7", name: "nav", state: "live", labels: {}, report: { app: "claude-code" }, cwd: "/work" },
      ],
      hc: async (args) => {
        const words = args.join(" ");
        if (!/This gap/.test(words)) return { code: 0, stdout: "", stderr: "" };
        tried = true;
        if (fails) return { code: 1, stdout: "", stderr: "it's gone" };
        sent.push(words);
        return { code: 0, stdout: "", stderr: "" };
      },
    });
    host.state.shared["tc.docs.answers"] = { [key]: { from: { address: "t7", name: "nav" }, said: {} } };
    first?.(still);
    if (!onAll) page.putSpot(AREA);
    types(page, onAll ? "This gap\n" : "This gap");
    tick(page);
    host.ran.length = 0;
    click(find(page.render(cx), "zoomed-send"), cx);
    await lands();
    tick(page);
    assert.equal(sent.length, fails ? 0 : 1);
    assert.ok(bigPicture(), "how it ended is seen first");
    await meanwhile(still);
    const words = said();
    skip(5000);
    tick(page);
    assert.equal(bigPicture() === null, goes);
    assert.deepEqual(said(), words);
    assert.equal(
      host.ran.some(([command, args]) => command === "pane.focus" && args.pane === "p1"),
      goes,
      "the keyboard goes back to where you were",
    );
    if (goes) return;
    skip(5000);
    tick(page);
    assert.ok(bigPicture(), "nor later");
    shut();
  });
test("one Escape leaves a still with nothing typed in it, and words or a tool you picked take one more", async () => {
  const cases = {
    "just opened": [() => {}, 1],
    "sent, with no box": [({ page }) => page.comments.shut(), 1],
    "words in the box": [({ page, types }) => types(page, "This gap"), 2],
    "Draw picked": [({ page, cx }) => page.pickTool("ink", cx), 2],
  };
  for (const [name, [first, presses]] of Object.entries(cases)) {
    const still = await stillUp(),
      { page, cx, said } = still;
    first(still);
    let closed = 0;
    for (let i = 1; !closed && i < 5; i++) page.backOut(cx, () => (closed = i));
    assert.equal(closed, presses, name);
    assert.equal(said().length, name === "words in the box" ? 1 : 0, name);
    still.shut();
  }
});
test("once the comment you were typing on a picture has gone to its session, Escape still closes the picture", async () => {
  const { page, key, types, tick, shut } = await stillUp(),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    focuses = () => host.ran.filter(([name]) => name === "page.focus").length;
  page.putSpot(AREA);
  types(page, "This gap");
  page.comments.focused = true;
  tick(page);
  const had = focuses();
  keepComments({ key }, { list: [], drafts: [] });
  tick(page);
  assert.equal(page.comments.box, null);
  assert.equal(focuses(), had + 1, "the picture has the keyboard");
  tick(page);
  assert.equal(focuses(), had + 1, "and takes it once");
  shut();
});
test("a question's picture, opened from the Inbox, is the picture view alone, and closing it leaves the docs that were open as they were", async () => {
  const body =
      "# Looks\n\nVerdict: needs you: one.\n\n## 7. Which look?\n\n![Two looks](two.png)\n\n- **a. A drop.** Recommended: exact.\n- **b. A dot.**\n",
    key = "~/.claude/plans/looks.md",
    { showPicture, bigPicture, strayed } = await loadMod("../shared/ask-picture.js");
  const { docs, cx } = await open(
    { "looks.md": body },
    {
      props: { part: "picture", doc: { key }, index: 1 },
      localStorage: { open: '["other"]', active: "other" },
      focused: { tab: "t1", pane: "p1" },
    },
  );
  showPicture("hq 7", { left: 392 }, { doc: { key }, index: 1 });
  const [, spec] = host.ran.find(([name]) => name === "openOverlay");
  assert.deepEqual([spec.mod, spec.kind, spec.at.x, spec.props.index], ["tc-docs", "window", 392, 1]);
  host.state.props = {
    ...spec.props,
    overlay: `overlay-${host.ran.findIndex(([name]) => name === "openOverlay") + 1}`,
  };
  docs.height = 900;
  docs.imageOf = () => ({ path: "docs-images/two.png", size: { width: 2000, height: 1000 } });
  docs.aloneTick(cx);
  const drawn = docs.render(cx);
  assert.deepEqual([docs.zoomed.alt, Boolean(find(drawn, "zoomed")), find(drawn, "docs")], ["Two looks", true, null]);
  assert.ok(
    find(drawn, "docs-picture").handlers["on_action docs-take-back-stroke"],
    "a text box there takes the undo key as its own, so the page has to hear it as an action",
  );
  assert.deepEqual([host.state.localStorage.open, host.state.localStorage.active], ['["other"]', "other"]);
  docs.key({ key: "escape", keystroke: "escape" }, cx);
  assert.deepEqual(
    [host.state.closed, bigPicture(), host.ran.at(-1)],
    [`overlay-${host.ran.findIndex(([name]) => name === "openOverlay") + 1}`, null, ["pane.focus", { pane: "p1" }]],
  );
  showPicture("hq 7", { left: 392 }, { doc: { key }, index: 1 });
  assert.equal(strayed(), false);
  saidNow["tc.docs.open"] = { at: 5 };
  assert.equal(strayed(), true, "another page was asked for under it");
  docs.key({ key: "v", keystroke: "cmd-v" }, cx);
  assert.equal(bigPicture(), null, "a paste is for the chat it covers, so it goes");
  assert.ok(host.ran.some(([name]) => name === "tc-tabs.paste"));
});
test("a card keeps both previews until both originals are ready and swaps without moving the zoom or line", async () => {
  const dir = tempFolder("pair-full-").replaceAll("\\", "/");
  const pictures = ["Before", "After"].map((name) => ({
    name,
    file: `${dir}/${name}.png`,
    path: `card/${name}-small.png`,
    size: { width: 400, height: 200 },
  }));
  const { docs, cx } = await open();
  docs.height = 900;
  docs.onlyPicture = host.state.props = { part: "picture", pair: { pictures, share: 0.25 } };
  const header = Buffer.alloc(33);
  header.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  header.writeUInt32BE(2400, 16);
  header.writeUInt32BE(1200, 20);
  writeFileSync(pictures[0].file, header);
  const paths = () => findAll(find(docs.render(cx), "zoomed-picture"), (n) => n.kind === "image").map((n) => n.arg);
  await docs.openAlone(cx);
  assert.deepEqual(paths(), ["card/After-small.png", "card/Before-small.png"]);
  writeFileSync(pictures[1].file, header);
  const ready = docs.openAlone(cx);
  assert.deepEqual(paths(), ["card/After-small.png", "card/Before-small.png"]);
  docs.zoomed.pinch(2, docs.zoomed.middle(), cx);
  docs.zoomed.divide(0.7);
  const box = () =>
    ["left", "top", "w", "h"].map((side) => Math.round(style(find(docs.render(cx), "zoomed-picture"), side)));
  const before = box();
  await ready;
  assert.deepEqual(
    paths().map((path) => path.split("/")[0]),
    ["card", "docs-images", "card", "docs-images"],
    "each whole one over its small one, which shows until Herdr has opened it",
  );
  assert.equal(docs.zoomed.size.width, 2400);
  assert.equal(docs.zoomed.pair.share, 0.7);
  assert.deepEqual(box(), before);
});
test("a picture an agent saved opens big by itself, in no doc, as the smaller one its card had once the file is gone, and Escape closes it", async () => {
  const { showFile, bigPicture } = await loadMod("../shared/ask-picture.js"),
    folder = tempFolder("alone-"),
    file = `${folder.replace(/\\/g, "/")}/after.png`,
    drawn = { path: "card-images/spot.png", light: null, size: { width: 796, height: 360 } };
  // Its size is in the header, which is all that's read of it here.
  const header = Buffer.alloc(33);
  header.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  header.writeUInt32BE(1200, 16);
  header.writeUInt32BE(800, 20);
  writeFileSync(file, header);
  for (const [name, shows] of [
    [file, 1200],
    [`${file}.gone.png`, 796],
    [null, 796],
  ]) {
    const { docs, cx } = await open(DOCS, {
      props: { part: "picture", file: name, drawn, alt: "" },
      localStorage: { open: '["other"]', active: "other" },
      focused: { tab: "t1", pane: "p1" },
    });
    showFile({ file: name, drawn, alt: "" });
    const at = host.ran.findLastIndex(([ran]) => ran === "openOverlay");
    host.state.props = { ...host.ran[at][1].props, overlay: `overlay-${at + 1}` };
    docs.height = 900;
    await until(() => docs.zoomed); // The disk's own time.
    docs.aloneTick(cx);
    const page = docs.render(cx);
    assert.deepEqual([docs.zoomed.size.width, Boolean(find(page, "zoomed")), find(page, "docs")], [shows, true, null]);
    assert.deepEqual([host.state.localStorage.open, host.state.localStorage.active], ['["other"]', "other"]);
    assert.equal(bigPicture(), name ?? drawn.path);
    docs.docs = [{ path: "C:/docs/other.md", title: "Other" }]; // The page before it had these.
    for (const key of ["ctrl-f", "cmd-f"]) docs.key({ key: "f", keystroke: key }, cx);
    assert.ok(docs.zoomed, "there's nothing under it to search");
    const { handlers } = find(page, "docs-picture"),
      due = [];
    cx.timer.after = (_ms, fn) => due.push(fn);
    handlers.on_key_down({ key: "escape" }, cx);
    assert.ok(!find(docs.render(cx), "zoomed"), "the saved picture goes at key-down");
    handlers.on_key_down({ key: "escape", is_held: true }, cx);
    assert.equal(bigPicture(), name ?? drawn.path);
    handlers.on_key_up({ key: "escape" }, cx);
    due.forEach((fn) => fn(cx));
    assert.equal(bigPicture(), null);
  }
});
test("the header has a switch over the lanes and their projects from two projects up, on every page but over an open doc", async () => {
  const sharing = (active, more) => ({ "tc.projects": { active, of: {}, names: {}, spaces: {}, ...more } });
  const { PageBar } = await loadMod("../shared/page-bar.js");
  const drawn = (active, tools = null, more = {}) => {
    host.reset({ shared: sharing(active, more) });
    const row = new PageBar(context());
    row.width = 1200;
    return find(
      row.draw(row.motion.on(theme(), context()), { pane: "p2", tab: "t1" }, { page: "home", tools }, context()),
      "projects-button",
    );
  };
  assert.equal(text(drawn(["shop", "billing"])), "All");
  assert.ok(!drawn(["shop"]));
  assert.ok(!drawn(["shop"], null, { bare: ["Projects"] }), "one lane is nothing to pick between");
  assert.ok(drawn(["shop"], null, { bare: ["Everyday"] }));
  assert.ok(!drawn(["shop", "billing"], { find: false }));
  host.reset({ shared: sharing(["shop", "billing", "dotfiles"], { bare: ["Everyday"] }) });
  const cx = context(),
    row = new PageBar(cx),
    draw = () => row.draw(row.motion.on(theme(), cx), { pane: "p2", tab: "t1" }, { page: "home", tools: null }, cx);
  row.width = 1200;
  row.projects.open = true;
  assert.deepEqual(
    findAll(draw(), (el) => /^project-(?:repo-)?[^-]+$/.test(el.elementId ?? "")).map(text),
    ["All", "SetupYour own tools", "Projects", "shop", "billing", "EverydayIn no project"],
    "no lane with nothing in it, and Setup's one project isn't said twice",
  );
  for (const [pick, says] of [
    ["repo-billing", "billing"],
    ["Projects", "Projects"],
    ["Setup", "Setup"],
    ["Everyday", "Everyday"],
    ["all", "All"],
  ]) {
    row.projects.open = true;
    find(draw(), `project-${pick}`).handlers.on_click({}, cx);
    assert.equal(text(find(draw(), "projects-button")), says);
  }
});
test("Docs shows a lane's docs, a search in it too, with those of no project in Everyday", async () => {
  const { docs, draw, cx } = await open(
    {
      "nav/plan.md": "# Nav\n\nText.\n",
      "old/plan.md": "# Old\n\nText about Nav.\n",
      "lost/plan.md": "# Lost\n\nVerdict: needs you: pick one\n",
    },
    {
      shared: {
        "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {}, bare: ["Everyday"] },
        "tc.projects.only": "Projects",
      },
    },
  );
  docs.origins = new Map(
    docs.docs
      .filter(({ path }) => path.includes("nav"))
      .map(({ path }) => [path.replaceAll("\\", "/").toLowerCase(), "shop"]),
  );
  docs.showPage("docs", cx);
  const there = () => ["nav", "old", "lost"].filter((name) => find(draw(), `doc-${key(`${name}/plan.md`)}`));
  assert.deepEqual(there(), ["nav"]);
  assert.match(text(draw()), /1 in Everyday/, "what needs you there is a press away");
  docs.query = "nav";
  assert.deepEqual(there(), ["nav"]);
  host.state.shared["tc.projects.only"] = "Everyday";
  assert.deepEqual(there(), ["old"]);
  docs.query = "";
  assert.deepEqual(there(), ["old", "lost"]);
  host.state.shared["tc.projects.only"] = null;
  assert.deepEqual(there(), ["nav", "old", "lost"]);
  assert.match(text(find(draw(), `doc-${key("lost/plan.md")}`)), /in Everyday/);
});
test("a doc's summary starts right under its title whoever wrote it, and its session is the animal before it and a name on its card", async () => {
  const rowOf = async (terminals) => {
    const p = await open({ "invoice-export/plan.md": "# Every one goes out\n\nText.\n" }, { terminals });
    p.docs.showPage("docs", p.cx);
    return { ...p, id: key("invoice-export/plan.md") };
  };
  const own = await rowOf([
      {
        ...NAV_SESSION,
        name: "invoice-export",
        program: { agent: true, icon: "icons/claude.svg", name: "Claude Code" },
      },
    ]),
    none = await rowOf([]);
  for (const { draw, id } of [own, none])
    assert.equal(text(find(draw(), `says-${id}`)), "Text.", "nothing stands before the words");
  assert.doesNotMatch(text(find(own.draw(), `doc-${own.id}`)), /Invoice export/);
  assert.ok(find(own.draw(), `from-${own.id}`), "the animal, which goes to the session");
  assert.ok(!find(none.draw(), `from-${none.id}`));
  assert.match(text(restOn(own.docs.cards, `doc-${own.id}`, own.draw, own.cx)), /Invoice export/);
});
test("a doc whose project was looked up before has it from the first draw", async () => {
  const { docs, draw, cx } = await open(
    { "nav/plan.md": "# Nav\n\nText.\n", "old/plan.md": "# Old\n\nText.\n" },
    {
      shared: {
        "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {} },
        "tc.projects.only": "shop",
      },
    },
  );
  const [nav] = docs.docs.filter(({ path }) => path.includes("nav"));
  localStorage.setItem(
    "docs.projects.looked-up",
    JSON.stringify([[nav.path.replaceAll("\\", "/").toLowerCase(), "shop"]]),
  );
  docs.lookedUp = null;
  docs.projects = null;
  docs.showPage("docs", cx);
  assert.ok(find(draw(), `doc-${key("nav/plan.md")}`));
  assert.ok(!find(draw(), `doc-${key("old/plan.md")}`));
  localStorage.setItem("docs.projects.looked-up", "[]");
});
test("Docs has the shown project's docs, and a line for what needs you in the rest", async () => {
  const asks = (title) => `# ${title}\n\nVerdict: needs you: pick one\n`,
    projects = { active: ["shop", "billing"], of: {}, names: {}, spaces: {} };
  const { docs, draw, cx } = await open(
    { "export/plan.md": asks("Export"), "nav/plan.md": asks("Nav") },
    { shared: { "tc.projects": projects, "tc.projects.only": "shop" } },
  );
  docs.origins = new Map(
    docs.docs.map(({ path }) => [path.replaceAll("\\", "/").toLowerCase(), path.includes("nav") ? "shop" : "billing"]),
  );
  docs.showPage("docs", cx);
  assert.match(text(draw()), /1 doc needs you/);
  assert.match(text(draw()), /Nav/);
  assert.doesNotMatch(text(draw()), /Export/);
  assert.equal(text(find(draw(), "needs-elsewhere")), "1 more in billing");
  click(find(draw(), "needs-elsewhere"), cx);
  assert.match(text(draw()), /2 docs need you/);
  assert.match(text(draw()), /in billing/);
});
test("a row of the list that's kept shows what it would if it were drawn again, whatever changed", async () => {
  const files = {
      ...DOCS,
      "one/plan.md": "# One's plan\n\nVerdict: good, nothing for you.\n",
      "one/notes.md": "# One's notes\n\nn\n",
    },
    { docs, cx, draw } = await open(files),
    { state } = host,
    told = [];
  const after = [];
  cx.timer.after = (ms, fn) => void after.push(fn);
  cx.notify = (row) => {
    if (row) told.push([...docs.rowViews.views].find(([, own]) => own.entity === row)?.[0]);
  };
  const settled = () => {
      draw();
      for (const fn of after.splice(0)) fn(cx);
    },
    stale = keepRows(cx, docs.rowViews, settled),
    row = key("report.md");
  assert.deepEqual(stale(), []);
  assert.ok(docs.rowViews.views.size >= 3, `${[...docs.rowViews.views.keys()]}`);
  told.length = 0;
  settled();
  assert.deepEqual(told, [], "nothing changed");
  const load = async () => {
    await docs.load(cx);
    await settle();
  };
  const changes = {
    "it's read": () => host.command(`tc-docs.mark-read=${PLANS}/report.md`),
    "it's unread": () => docs.toggleRead(docs.docs.find((doc) => doc.key === row)),
    "it's saved with another title": () => {
      files["report.md"] = "# The other report\n\nVerdict: a new font.\n\nFirst line.\n";
      return load();
    },
    "a new one comes": () => {
      files["new.md"] = "# A new one\n\nn\n";
      return load();
    },
    "what it asks is done": () => host.command(`tc-docs.mark-done=${PLANS}/asks.md`),
    "the page is narrow": () => (docs.width = 420),
    "and wide": () => (docs.width = 1400),
    "the pointer is on it": () => find(draw(), `doc-${row}`).handlers.on_hover(true, stale.cxOf(`doc-${row}`)),
    "and leaves": () => find(draw(), `doc-${row}`).handlers.on_hover(false, stale.cxOf(`doc-${row}`)),
    "a session is on it": () =>
      (state.terminals = [
        { address: "t1", state: "live", program: { name: "Claude Code", key: "claude", agent: true }, name: "report" },
      ]),
    "one goes": () => {
      delete files["new.md"];
      return load();
    },
    "a search finds a line": () => (docs.query = "first"),
    "the same row matches by title": () => (docs.query = "report"),
    "the search is cleared": () => (docs.query = ""),
  };
  for (const [what, change] of Object.entries(changes)) {
    await change();
    await settle();
    assert.deepEqual(stale(), [], what);
  }
});
test("the list's first draw stops on a busy computer and the rest comes a moment later, but nothing a search found goes away", async () => {
  const files = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [`d${i}.md`, `# Doc number ${i}\n\nThe gate.\n`]),
    ),
    { docs, cx, draw } = await open(files),
    after = [];
  cx.timer.after = (ms, fn) => void (ms ? null : after.push(fn));
  docs.height = 1000;
  Object.defineProperty(docs.motion, "spent", { get: () => 40 });
  const shown = () => new Set(text(draw()).match(/Doc number \d/g)).size;
  assert.equal(shown(), 0);
  const later = () => after.splice(0).forEach((fn) => fn(cx));
  later();
  assert.equal(shown(), 7);
  docs.query = "gate";
  assert.equal(shown(), 7, "while it's typed");
  later();
  assert.equal(
    findAll(draw(), (node) => node.elementId?.startsWith("view-doc-")).length,
    7,
    "each hit can redraw on its own before typing pauses",
  );
  docs.query = "Doc number 3";
  assert.equal(shown(), 1, "the next keystrokes narrow the visible results");
  later();
  assert.match(text(draw()), /Doc number 3/);
  docs.query = "gate";
  assert.equal(shown(), 7, "before the other results have views again");
  later();
  docs.query = "The gate";
  docs.rowViews.views.clear();
  docs.scrolls.get("list").y = 500;
  assert.equal(shown(), 7, "scrolled, too");
});
test("the first draw back on the list has each row as it is by then, from another page or another tab", async () => {
  const waits = "# One\n\nVerdict: needs you: pick one.\n",
    its = { pane: "p1", tab: "tab1" },
    old = NOW - 4 * 86_400_000;
  for (const away of ["another page", "another tab"])
    for (const [body, says] of [
      ["# One\n\nVerdict: needs you: pick two.\n", /pick two/i],
      ["# One\n\nVerdict: good, nothing for you.\n", /nothing for you/i],
    ]) {
      const files = { "new.md": "# New\n\nText.\n", "one.md": waits };
      let saves = 0;
      const read = () =>
        Object.entries(files)
          .map(([name, text]) => `${name === "one.md" ? old + saves : NOW} ${text.length} ${PLANS}/${name}`)
          .join("\n");
      const { docs, draw, cx } = await open(files, {
        focused: its,
        panes: [{ ...its, mod: "tc-docs" }],
        shared: { "tc.docs": { since: 0, seen: {}, done: {} } },
        exec: async () => ({ code: 0, stdout: read(), stderr: "" }),
      });
      docs.show(null, cx);
      docs.isIn("p1");
      docs.isOpen = () => true; // What waits from before yesterday is unfolded.
      const after = [],
        run = () => {
          for (const fn of after.splice(0)) fn(cx);
        },
        tick = () => cx.ticks.forEach((fn) => fn(cx));
      cx.timer.after = (ms, fn) => void (ms || after.push(fn));
      cx.notify = () => {};
      const stale = keepRows(cx, docs.rowViews, () => {
          draw();
          run();
        }),
        row = () => text(find(draw(), `doc-${key("one.md")}`));
      assert.deepEqual(stale(), []);
      assert.match(row(), /pick one/i, away);
      run();
      if (away === "another page") docs.show("home", cx);
      else host.state.focused = { pane: "p9", tab: "tab9" };
      if (away === "another page") draw();
      run();
      tick();
      saves++;
      files["one.md"] = body;
      await docs.load(cx);
      await settle();
      tick();
      if (away === "another page") docs.show(null, cx);
      else host.state.focused = its;
      const first = row();
      run();
      assert.doesNotMatch(first, /pick one/i, away);
      assert.match(row(), says.source.includes("nothing") ? /One/ : says, away);
      assert.equal(row(), first, "and it stays so");
      run();
      assert.deepEqual(stale(), [], away);
    }
});
test("a right click on a doc whose card is up takes the card away, though the list never drew it", async () => {
  const { docs, cx, draw } = await open(DOCS),
    after = [];
  cx.timer.after = (_ms, fn) => void after.push(fn);
  cx.notify = () => {};
  const run = (at) => {
      for (const fn of after.splice(0)) fn(at);
    },
    stale = keepRows(cx, docs.rowViews, () => {
      draw();
      run(cx);
    }),
    id = `doc-${key("report.md")}`,
    inRow = (part) => find({ children: [draw()] }, part);
  stale();
  inRow(`row-${id}`).handlers.on_hover(true, stale.cxOf(id));
  for (let i = 0; i < 5; i++) run(stale.cxOf(id));
  assert.ok(inRow(`${id}-inside`), "its card is up");
  docs.askRow(
    docs.docs.find((doc) => `doc-${doc.key}` === id),
    { position: { x: 1, y: 1 } },
    cx,
  );
  assert.deepEqual(stale(), []);
  assert.equal(inRow(`${id}-inside`), null);
});
test("what every panel hears of a press waits until the page is in, or until you go on or close it", async () => {
  const { page, cx, face, needs } = await behind({ "two.md": "# Pick a day\n\nVerdict: needs you: pick one.\n" }),
    name = () => face()[0],
    tick = () => {
      for (const fn of cx.ticks) fn(cx);
    },
    left = () => Object.keys(docShown(page.me).left);
  page.show(key("two.md"), cx, true); // So the one to its right, which closing it goes to, isn't the one that asks.
  page.show(key("notes.md"), cx, true);
  page.arrivesUntil = 0;
  tick();
  assert.equal(name(), "Release notes");
  page.turn(1, key("report.md"), cx);
  tick();
  assert.equal(name(), "Release notes", "the press draws only its own page");
  page.arrivesUntil = 0;
  tick();
  assert.equal(name(), "The report");

  page.turn(1, key("asks.md"), cx);
  page.turn(-1, key("notes.md"), cx);
  assert.equal(name(), "Pick a font", "gone on from before it was in, it's still said");
  page.arrivesUntil = 0;
  tick();
  needs("asks.md", "two.md");
  page.turn(1, key("asks.md"), cx);
  page.arrivesUntil = 0;
  tick();
  page.turn(1, key("two.md"), cx);
  page.close(key("two.md"), cx);
  page.arrivesUntil = 0;
  tick();
  assert.deepEqual(
    left()
      .map((path) => path.split("/").at(-1))
      .sort(),
    ["asks.md", "two.md"],
    "and so is the one before a page you close at once",
  );
});
test("the menu at the end of a doc's row marks it done and not done, and a doc that asks for nothing has no such line", async () => {
  const asks = "# Phone\n\nVerdict: needs you: try it on your phone\n",
    { docs, draw, cx, row } = await open(
      { "ask.md": asks, "good.md": "# Good\n\nVerdict: good, nothing for you\n" },
      here,
    ),
    line = () => {
      row.pageMenu.setOpen(true, cx);
      return find(draw(), "mark-done");
    },
    needs = () => host.state.shared["tc.docs.needs"].map(({ title }) => title);
  docs.show(key("ask.md"), cx);
  for (const [says, left] of [
    ["Mark as done", []],
    ["Mark as not done", ["Phone"]],
  ]) {
    assert.equal(text(line()).trim(), says);
    click(line(), cx);
    assert.deepEqual(needs(), left);
  }
  docs.show(key("good.md"), cx);
  assert.equal(line(), null);
});
test("marking a doc read is in the menu at the end of its row, and not on the page", async () => {
  const page = await open(DOCS, here),
    { docs, draw, cx } = page,
    line = () => text(find(inMenu(page), "read-mark")).trim();
  docs.show(key("report.md"), cx);
  assert.equal(find(draw(), "read-mark"), null);
  assert.equal(line(), "Mark as read");
  click(find(inMenu(page), "read-mark"), cx);
  assert.deepEqual([statusOf(page, "report.md"), line()], ["read", "Mark as unread"]);
});
test("finding words in a doc is in that menu too, with its key", async () => {
  const page = await open(DOCS, here);
  page.docs.show(key("report.md"), page.cx);
  assert.equal(find(page.draw(), "find-open"), null);
  assert.match(text(find(inMenu(page), "find-open")), /^Find in this doc\s*⌘F$/);
});
test("the docs of running agents lead the list, new until you open them, and say what's new and where they stand", async () => {
  const good = (name, rest = "") => `# ${name}\n\nVerdict: good, nothing for you: with HQ\n\n${rest}`,
    files = {
      "other.md": "# Other\n\nWords.\n",
      "over.md": good("Over", "Done.\n"),
      "house.md": good("House", "Why.\n\n![one](a.png)\n\n## Where it stands\n\nDrawing the third one.\n"),
    };
  const label = { "tc.plan": `${PLANS}/house.md` };
  const page = await open(files, {
    terminals: [
      { address: "t7", name: "house", state: "live", status: "working", program: { agent: true }, labels: label },
    ],
  });
  host.state.shared["tc.docs.plans"] = [{ address: "t7", path: `${PLANS}/house.md`, title: "House", at: NOW }];
  const list = () => text(find(page.draw(), "docs-list"));
  assert.match(list(), /In progress.*House.*Drawing the third one\.1Unread.*Other.*Everything else.*Over/s);
  assert.equal(list().match(/House/g).length, 1, "and only there");
  const { state } = await loadMod("tc-docs/store.js"),
    mark = () => find(page.draw(), `mark-${key("house.md")}`),
    dots = (how) => findAll(mark(), (n) => style(n, how) === theme().unread).length,
    isHollow = () => dots("bg") === 0 && dots("border_color") === 1; // Unread doesn't count one that needs nothing.
  const plans = host.state.shared["tc.docs.plans"];
  host.state.shared["tc.docs.plans"] = [];
  assert.match(list(), /Everything else.*House/s);
  assert.ok(isHollow(), "its agent closed before you opened it");
  find(page.draw(), `doc-${key("house.md")}`).handlers["on_mouse_down right"](
    { position: { x: 500, y: 300 } },
    page.cx,
  );
  page.draw();
  Object.assign(page.docs, { pane: { x: 0, y: 0, width: 1400, height: 900 }, height: 900 });
  assert.equal(text(find(page.draw(), "row-read")).trim(), "Mark as read", "the menu says what the dot does");
  page.docs.rowMenu.setOpen(false, page.cx);
  host.state.shared["tc.docs.plans"] = plans;
  assert.ok(isHollow());
  click(mark(), { ...page.cx, stop_propagation() {} });
  assert.equal(typeof state().seen[key("house.md")], "string", "its dot marks it read, though its verdict had it so");
  host.state.shared["tc.docs.plans"] = [];
  assert.ok(!list().includes("In progress"), "its agent closed");
});
test("a doc settled while the list is behind another tab isn't there in the first draw back, and one that goes in front of you shows its check", async () => {
  const asks = (title) => `# ${title}\n\nVerdict: needs you: pick one.\n`,
    files = { "one.md": asks("One"), "two.md": asks("Two"), "three.md": asks("Three") },
    its = { pane: "p1", tab: "tab1" };
  const { docs, draw, cx } = await open(files, {
    focused: its,
    panes: [{ ...its, mod: "tc-docs" }],
    shared: { "tc.docs": { since: 0, seen: {}, done: {} } },
  });
  docs.show(null, cx);
  docs.isIn("p1");
  const tick = () => cx.ticks.forEach((fn) => fn(cx)),
    cards = () =>
      ["one", "two", "three"].filter((name) => {
        const row = find(draw(), `doc-${key(`${name}.md`)}`);
        return row && /pick one/i.test(text(row));
      }),
    settle = async (name) => {
      files[`${name}.md`] = `# ${name}\n\nVerdict: good, nothing for you.\n`;
      await docs.load(cx);
    };
  assert.deepEqual(cards(), ["one", "two", "three"]);
  host.state.focused = { pane: "p9", tab: "tab9" };
  tick();
  await settle("one");
  tick();
  host.state.focused = its;
  const first = draw();
  assert.match(text(find(first, "docs-list")), /^(?:(?!need).)*2 docs? need you/s, "nor counted");
  assert.deepEqual(
    docs.motion.lists.get("needs").was.map(({ title }) => title),
    ["Two", "Three"],
  );
  await settle("two");
  draw();
  assert.deepEqual(
    docs.motion.lists.get("needs").was.map(({ title }) => title),
    ["Two", "Three"],
    "its check shows",
  );
});
test("the sidebar's page buttons are drawn again as the window's light changes", async () => {
  const { sayLight } = await loadMod("../shared/window-light.js"),
    { cx } = await open(DOCS, { props: SIDEBAR });
  let drew = 0;
  cx.notify = () => drew++;
  for (const stands of ["needs", "calm"]) {
    sayLight(stands);
    await settle();
  }
  assert.equal(drew, 2);
});
test("each new search result draws once, in its own view from the first frame", async (t) => {
  const counts = { apple: 20, pear: 22, plum: 21 },
    files = Object.fromEntries(
      Object.entries(counts).flatMap(([fruit, length]) =>
        Array.from({ length }, (_, i) => [`${fruit}-${i}.md`, `# ${fruit} ${i}\n`]),
      ),
    ),
    { docs, draw, cx } = await open(files, here),
    lines = t.mock.method(docs, "lineIn");
  docs.query = "none";
  draw();
  cx.soon(cx);
  for (const [query, count] of Object.entries(counts)) {
    docs.find.set_value(query);
    docs.find.listeners.change({}, cx);
    lines.mock.resetCalls();
    const page = draw();
    assert.equal(text(find(page, "docs-list")).match(new RegExp(query, "g"))?.length, count);
    cx.soon(cx);
    // One that's drawn by the list needs a second draw to put it in its own view.
    for (const { entity, drawn } of docs.rowViews.views.values()) if (!drawn) void entity[RAW].children;
    assert.equal(lines.mock.callCount(), count, query);
  }
});
test("a search row that needs another draw asks the page after the list's draw is over", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Apples\n\nA lantern by the gate.\n" }, here);
  docs.query = "none";
  draw();
  cx.soon(cx);
  docs.query = "lantern";
  const timer = { ...cx.timer },
    page = docs.render({ ...cx, timer });
  let asked = 0;
  docs.activity.onPage = () => asked++;
  docs.linesNow.since = 0; // No room left for the matching line in this draw.
  timer.after = () => assert.fail("the row used the list's expired context");
  text(find(page, "docs-list"));
  assert.equal(asked, 1);
});
test("every found line comes within a few draws, also with a word that could be a day or how a doc stands", async (t) => {
  const files = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [`d${i}.md`, `# Doc ${i}\n\nA zebra to read in march, ${i}.\n`]),
    ),
    { docs, draw } = await open(files, here),
    real = Date.now,
    start = real();
  let now = start;
  t.after(() => (Date.now = real));
  for (const query of ["zebra", "zebra march", "zebra read"]) {
    docs.query = query;
    Date.now = () => (now += 1);
    let shown = "";
    for (let i = 0; i < 12; i++) shown = text(find(draw(), "docs-list"));
    Date.now = real;
    assert.equal(shown.match(/A zebra to read/g)?.length, 12, query);
  }
});
test("an unrelated save leaves the lines already found in the Docs list in place", async (t) => {
  const files = {
      "gate.md": "# Apples\n\nA lantern by the gate.\n",
      "tree.md": "# Pears\n\nA lantern by the tree.\n",
    },
    { docs, draw, cx } = await open(files, here),
    list = () => text(find(draw(), "docs-list"));
  docs.query = "lantern";
  list();
  const before = list();
  assert.equal(before.match(/A lantern by/g)?.length, 2, before);
  files["plums.md"] = "# Plums\n\nAlmost ripe.\n";
  await docs.load(cx);
  await settle();
  let now = Date.now();
  t.mock.method(Date, "now", () => (now += 5));
  assert.equal(list().match(/A lantern by/g)?.length, 2);
});
test("a comment's mark inside code hides nothing after it from a search", async () => {
  const { docs } = await open({ "a.md": "# Apples\n\nWrite `<!--` to start one.\n\nThe quokka lives here.\n" }, here);
  docs.query = "quokka";
  assert.deepEqual(
    docs.foundDocs().all.map(({ doc }) => doc.title),
    ["Apples"],
  );
});
test("a page that closes while it reads the docs' words leaves the rest to another's tick", async () => {
  const files = { "a.md": "# Apples\n\nA lantern.\n", "b.md": "# Pears\n\nA quokka.\n" },
    { docs, cx } = await open(files, here),
    real = Date.now,
    many = (query) => {
      docs.query = query;
      return docs.foundDocs().all.length;
    },
    closed = { ...cx, sleep: () => new Promise(() => {}) }, // intentional wait: this one never ends.
    { readWords } = docs;
  let now = real();
  assert.equal(many("quokka"), 1);
  docs.readWords = () => readWords.call(docs, { ...cx, spawn: (task) => void task(closed) });
  for (const name of ["a.md", "b.md"]) files[name] = files[name].replace(/A \w+/, "A wombat");
  Date.now = () => (now += 20); // Each look is past what one step may take, so every step waits.
  try {
    await docs.load(cx);
    await settle();
    docs.readWords = readWords;
    docs.keepWords(cx);
    for (let i = 0; i < 20; i++) await settle();
    assert.notEqual(many("wombat"), 2, "it isn't given up on at once");
    now += 6000;
    docs.keepWords(cx);
    for (let i = 0; i < 20; i++) await settle();
  } finally {
    Date.now = real;
  }
  assert.equal(many("wombat"), 2);
});
test("a doc's first photo goes over its title, or the one it names, and never a picture that's at its top already", async () => {
  const doc = (more) => `# Two\n\n## Where it stands\n\nIt's live.\n\n## The house\n\nWords.\n\n${more}\n`,
    { docs, draw, cx } = await open({
      "photo.md": doc("![a](shot.png)\n\nMore.\n\n![b](house.jpg)\n\n![c](yard.jpg)"),
      "named.md": doc("<!-- cover: shot.png -->\n\n![a](shot.png)\n\n![b](house.jpg)"),
      "shots.md": doc("![a](shot.png)"),
      "first.md": "# Two\n\n## Where it stands\n\nIt's live.\n\n![b](house.jpg)\n",
      "soon.md": doc("![c](yard.jpg)").replace("## The house", "Look at the glass:\n\n![b](house.jpg)\n\n## The house"),
    }),
    over = (name) => {
      docs.show(key(name), cx);
      draw();
      const at = docs.coverOf(docs.doc());
      return at < 0 ? null : docs.doc().blocks[at].src;
    };
  assert.deepEqual(
    ["photo.md", "named.md", "shots.md", "first.md", "soon.md"].map(over),
    ["house.jpg", "shot.png", null, null, "yard.jpg"], // The last would have the same picture twice on one screen.
  );
  docs.show(key("photo.md"), cx);
  click(find(draw(), "cover"), cx);
  assert.equal(docs.zoomed.set.index, docs.coverOf(docs.doc()), "a press opens it large, among the doc's others");
  docs.zoomed = null;
  docs.images.set(`${docs.doc().key}|house.jpg`, { hash: docs.doc().hash });
  assert.equal(find(draw(), "cover"), null, "one whose file is missing leaves no empty box");
});
test("all updates of a doc open under its result, by day, and close again", async () => {
  const files = { "one.md": topped(`${WHY}\n\n**What changed:** the total.`) },
    page = await open(files),
    at = (days) => new Date().setHours(12, 0, 0, 0) - days * 24 * 3_600_000;
  page.docs.versions.recordOf = () => ({
    last: {},
    all: Array.from({ length: 30 }, (_, i) => ({
      at: at(40 - i),
      says: `Part ${String.fromCharCode(97 + (i % 26))}${i} works`,
    })),
  });
  page.docs.show(key("one.md"), page.cx);
  assert.equal(updates(page).rows.length, 3);
  click(find(page.draw(), "all-updates"), page.cx);
  assert.deepEqual([updates(page).label, updates(page).rows.length], ["Latest updates", 23]);
  click(find(page.draw(), "more-updates"), page.cx);
  assert.equal(updates(page).rows.length, 31);
  click(find(page.draw(), "all-updates"), page.cx);
  page.docs.motion.folds.clear(); // Once they have folded away.
  assert.equal(updates(page).rows.length, 3);
});
test("the end of a long line on what changed is a press away, also in a doc with no history", async () => {
  const long = Array.from({ length: 6 }, (_, i) => `Part ${i} of it now says how many there are left.`).join(" "),
    page = await open({ "one.md": topped(`${WHY}\n\n**What changed:** ${long}`) }),
    shows = () => updates(page).rows.join(" ").includes("Part 5");
  page.docs.show(key("one.md"), page.cx);
  assert.equal(shows(), false);
  assert.match(text(find(page.draw(), "all-updates")), /Show more/);
  click(find(page.draw(), "all-updates"), page.cx);
  assert.equal(shows(), true);
});
test("the doc's own news stays in the open list under twenty newer updates", async () => {
  const page = await open({ "one.md": topped(`${WHY}\n\n**What changed:** the total.`) }),
    now = Date.now();
  page.docs.versions.recordOf = () => ({
    last: {},
    all: [{ at: now - 90 * 3_600_000, says: "the total" }].concat(
      Array.from({ length: 25 }, (_, i) => ({ at: now - (30 - i) * 60_000, says: `Step${i} number${i} works${i}` })),
    ),
  });
  page.docs.show(key("one.md"), page.cx);
  click(find(page.draw(), "all-updates"), page.cx);
  assert.equal(updates(page).rows.length, 23);
  assert.match(updates(page).rows[2], /The total$/, "the ones there were stay where they are");
});
const TAIL =
  " A Mac is untried, and so is a very narrow window with no room for the row of tabs at the top, however long that gets.";
const standing = (words) =>
  `# Two\n\n## Where it stands\n\n${words}\n\n## The order\n\n${"The same words stay here. ".repeat(12)}\n`;
test("copying what's new has both its line and the sections that changed", async () => {
  const page = await reread(
      "one.md",
      topped(WHY, "A list of rows."),
      topped(`${WHY}\n\n**What changed:** the total is right.`, "A list of columns."),
    ),
    many = viewsIn(find(page.draw(), "updates")).length;
  assert.equal(many, 2);
  for (let i = 0; i < many; i++) {
    const view = viewsIn(find(page.draw(), "updates"))[i];
    pick(view, view.arg.text.trimEnd(), page.cx);
  }
  assert.match(page.docs.copied(), /The total is right[\s\S]*The order/);
});
test("what's copied from the updates is in the order they're drawn, also when the doc's own news isn't new", async () => {
  const news = `${WHY}\n\n**What changed:** the total is right.`,
    page = await reread("one.md", topped(news, "A list of rows."), topped(news, "A list of columns.")),
    drawn = viewsIn(find(page.draw(), "updates")).map(({ arg }) => arg.text.trimEnd()),
    plain = (words) => words.replace(/\W/g, "");
  assert.equal(drawn.length, 2);
  assert.match(drawn[0], /The order/);
  for (const i of [0, 1]) pick(viewsIn(find(page.draw(), "updates"))[i], drawn[i], page.cx);
  assert.deepEqual(page.docs.copied().split("\n").filter(Boolean).map(plain), drawn.map(plain));
});
test("a match at the end of what's new is marked inside its words", async () => {
  const page = await open({ "one.md": topped(`${WHY}\n\n**What changed:** the total is right.`) });
  page.docs.show(key("one.md"), page.cx);
  const seen = page.docs.found;
  page.docs.found = function (t, doc, piece, of) {
    return of === "news" ? [[13, 19, "#fff"]] : seen.call(this, t, doc, piece, of);
  };
  const [view] = viewsIn(find(page.draw(), "updates"));
  assert.ok(view.arg.text.trimEnd().length >= 19, view.arg.text);
});
test("a comment on words taken out of either part of the first paragraph keeps them readable", async () => {
  for (const lead of ["The nav is live. ", ""]) {
    const page = await reread(
      "w.md",
      standing(`${lead}The nav takes three colors for the labels.${TAIL}`),
      standing(`${lead}The nav takes four colors for the labels.${TAIL}`),
    );
    page.docs.pane ??= { x: 0, y: 0 };
    const view = viewsIn(find(page.draw(), "tldr")).find((view) => view.arg.text.includes("three"));
    pick(view, "three", page.cx, view.arg.text.indexOf("three"));
    click(find(page.draw(), "comment-quote"), page.cx);
    assert.ok(page.docs.quotedOld?.range, lead || "in the result");
  }
});
test("however a first paragraph was rewritten, neither of its two parts is cut inside what's crossed out", async () => {
  const lines = [
      "The nav is live.",
      "A Mac is untried.",
      "It has seven tabs now.",
      "Search finds [short words](#the-order).",
      "**Nothing jumps** when it opens.",
      'You said "people drop off".',
      "Building the pool now.",
      "*It waits. And it works.*",
    ],
    ends = [];
  let seed = 7;
  const roll = (n) => ((seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff) >>> 12) % n,
    some = () => Array.from({ length: 1 + roll(4) }, () => lines[roll(lines.length)]);
  for (let i = 0; i < 60; i++) {
    let was = some(),
      now = [...was];
    now.splice(roll(now.length), roll(3), lines[roll(lines.length)]);
    if (!i) [was, now] = [["Building the pool now.", "It takes a day more."], ["The nav is live."]];
    if (was.join() === now.join()) continue;
    const page = await reread("w.md", standing(was.join(" ") + TAIL), standing(now.join(" ") + TAIL));
    for (const { arg } of viewsIn(find(page.draw(), "tldr")))
      for (const sign of ["~~", "\u200a", "\u2060"])
        ends.push([(arg.text.split(sign).length - 1) % 2, `${was.join(" ")} -> ${now.join(" ")}: ${arg.text}`]);
  }
  assert.deepEqual(
    ends.filter(([odd]) => odd).map(([, how]) => how),
    [],
  );
});
test("of the docs that need you only the first has the solid button", async () => {
  const doc = (n) =>
      `# Doc ${n}\n\nVerdict: needs you: pick one.\n\n## ${n}. Which menu?\n\n- **a. The list.** Short.\n- **b. The grid.** Nicer.\n`,
    { draw } = await open({ "a.md": doc(20), "b.md": doc(21) }),
    ids = findAll(draw(), (n) => /^act-/.test(n.elementId)).map((n) => n.elementId),
    buttons = ids.filter((id) => id.endsWith(".md"));
  assert.equal(buttons.length, 2);
  // Its dark rim is only on a solid one.
  assert.deepEqual(
    ids.filter((id) => id.endsWith("-sunk")),
    [`${buttons[0]}-sunk`],
  );
});
test("a doc that changed since you read it says what's new first in the list, and its card the rest and its summary", async () => {
  const doc = (live) => `# Nav\n\n## Where it stands\n\nThe menu is live${live}.\n`,
    { docs, draw, cx } = await reread("nav.md", doc(""), doc(" on a Mac")),
    id = key("nav.md"),
    row = () => text(find(draw(), `says-${id}`));
  docs.show(null, cx);
  assert.equal(row(), "The menu is live on a Mac.", "with no history of it, its summary");
  const from = Date.now();
  // The last one is what it's busy with, and the first was there when you read it.
  docs.versions.recordOf = () => ({
    all: [
      { at: from - 9 * 3600000, says: "The menu opens on hover" },
      { at: from + 1000, says: "The menu has icons" },
      { at: from + 2000, says: "Every row opens its page" },
      { at: from + 3000, says: "Checking it on a Mac" },
    ],
  });
  docs.versions.lines = new Map(); // As after a read of the history.
  assert.equal(row(), "Every row opens its page");
  const card = text(restOn(docs.cards, `doc-${id}`, draw, cx)).replaceAll("\u00a0", " ");
  assert.match(card, /The menu is live on a Mac\..*New since you read it.*The menu has icons/s);
  assert.doesNotMatch(card, /opens on hover|Checking it|Every row/, "nor what its row says");
});
test("a word stands right before its own time, however long another row's time is", async () => {
  const { docs, draw } = await open(KINDS_OF, { ...here, shared: readAll }),
    DAY = 86400000,
    found = (of, name) =>
      findAll(find(draw(), "docs-list"), (n) => of.test(text(n))).flatMap((n) => style(n, name) ?? []);
  // Today's "3:40pm", and "Mon 3:40pm" in the week's.
  docs.docs.forEach((doc, i) => (doc.at = NOW - [0, 0, 3][i] * DAY));
  docs.unfolded.add("day:Last 7 days");
  assert.deepEqual(found(/^(Research|Report)$/, "w"), [], "each is only as wide as it is");
  const [nav, stars, ...others] = found(/^(\w{3} )?\d+:\d\d[ap]m$/, "min_w");
  assert.deepEqual([stars, others], [nav, []], "a row for the nav folder, and one for the stars");
  assert.ok(nav < 60, "no row keeps room for another's longer time");
});
test("a card shows the top of a tall picture as wide as the card, and a small one whole", async () => {
  const { docs, draw, cx } = await open({ "nav.md": "# Nav\n\n![The menu](menu.png)\n" }, here);
  draw();
  const [doc] = docs.docs,
    shown = (width, height) => {
      docs.heldImage = () => ({ path: "/menu.png", size: { width, height } });
      docs.cards.asOpened = (_id, _key, ready) => ready;
      const { path, ...sizes } = docs.smallPicture(cx.theme(), `doc-${doc.key}`, doc, 300);
      return sizes;
    };
  const { wide } = shown(1000, 2000);
  assert.ok(wide > 250);
  assert.deepEqual(shown(1000, 2000), { wide, high: wide * 2, shows: 150 });
  assert.deepEqual(shown(80, 60), { wide: 80, high: 60, shows: 60 });
});
