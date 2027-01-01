import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, kids, loadMod, saidNow, style, text, theme } from "../test/fake-host.mjs";
const { div } = await import("gpui-kit"),
  { Popover } = await import("gpui-base");
const { Menu } = await loadMod("../shared/menu.js"),
  { Motion } = await loadMod("../shared/motion.js"),
  { PageBar } = await loadMod("../shared/page-bar.js");

function header() {
  host.reset({});
  const cx = {
      notify() {},
      spawn() {},
      stop_propagation() {},
      timer: { after() {}, every() {} },
      focus_handle: () => ({}),
    },
    bar = new PageBar(cx),
    t = bar.motion.on(theme(), cx);
  return { bar, t, cx };
}

test("Enter follows a project called all when it moves, and never clears the filter if it goes away", () => {
  const { bar, t, cx } = header(),
    draw = (active) => {
      saidNow["tc.projects"] = { active };
      return find(bar.project(t), "projects-list").handlers.on_key_down;
    };
  bar.projects.setOpen(true, cx);
  draw(["shop", "all"])({ key: "up" }, cx);
  draw(["all", "shop"])({ key: "enter" }, cx);
  assert.equal(host.state.shared["tc.projects.only"], "all");

  bar.projects.setOpen(true, cx);
  draw(["shop", "all"])({ key: "up" }, cx);
  const key = draw(["shop", "other"]);
  key({ key: "enter" }, cx);
  assert.equal(bar.projects.open, true);
  key({ key: "down" }, cx);
  key({ key: "enter" }, cx);
  assert.equal(host.state.shared["tc.projects.only"], null);
});

test("the project menu can't change the filter after its button disappears", () => {
  const { bar, t, cx } = header(),
    draw = (active) => {
      saidNow["tc.projects"] = { active };
      return bar.draw(t, { pane: "p", tab: "t" }, { page: "docs" }, cx);
    };
  bar.width = 800;
  bar.projects.setOpen(true, cx);
  const old = find(draw(["one", "two"]), "projects-list").handlers.on_key_down;
  old({ key: "up" }, cx);
  assert.equal(find(draw(["one"]), "projects-button"), null);
  old({ key: "enter" }, cx);
  assert.equal(host.state.shared["tc.projects.only"], undefined);
  assert.equal(find(draw(["one", "two"]), "projects-list"), null);
});

const tools = { wide: false };
const openDocs = {
  tools,
  docs: Array.from({ length: 8 }, (_, i) => ({ key: `doc-${i}`, name: `Shipping orders ${i}`, on: i === 0 })),
};
for (const [menu, why, before, after, room] of [
  [
    "pile",
    "nothing needs an answer",
    { ...openDocs, pile: { rows: [{ key: "other", title: "Shipping", why: "One question" }] } },
    openDocs,
  ],
  ["list", "the last doc closes", openDocs, {}],
  ["list", "all tabs fit", openDocs, { ...openDocs, docs: openDocs.docs.slice(0, 1) }],
  ["list", "only the current tab fits", openDocs, openDocs, 100],
]) {
  test(`the ${menu} menu ignores Enter when ${why}`, () => {
    const { bar, t, cx } = header(),
      pressed = [],
      draw = (state) => bar.draw(t, { pane: "p", tab: "t" }, { page: "docs", ...state }, cx),
      { id } = bar[menu];
    bar.press = (command) => pressed.push(command);
    bar.width = 800;
    bar.room = 340;
    assert.ok(find(draw(before), `${id}-button`));
    bar[menu].setOpen(true, cx);
    const old = find(draw(before), `${id}-list`).handlers.on_key_down;
    old({ key: "down" }, cx);
    if (room) bar.room = room;
    assert.equal(find(draw(after), `${id}-button`), null);
    old({ key: "enter" }, cx);
    assert.deepEqual(pressed, []);
    bar.room = 340;
    assert.equal(find(draw(before), `${id}-list`), null);
  });
}

test("the ⋯ goes with its doc, and an old key of it does nothing over the page that came", () => {
  const { bar, t, cx } = header(),
    pressed = [],
    draw = (state) => bar.draw(t, { pane: "p", tab: "t" }, { page: "docs", ...state }, cx);
  bar.press = (command) => pressed.push(command);
  bar.width = 800;
  draw({ tools });
  bar.pageMenu.setOpen(true, cx);
  const old = find(draw({ tools }), "page-menu-list").handlers.on_key_down;
  old({ key: "down" }, cx);
  // Herdr stops a panel that asks for a draw in the middle of one.
  const { notify } = cx;
  cx.notify = () => assert.fail("asked for a draw while drawing");
  assert.equal(find(draw({}), "page-menu-list"), null);
  cx.notify = notify;
  old({ key: "enter" }, cx);
  assert.deepEqual(pressed, []);
  bar.pageMenu.setOpen(true, cx);
  assert.ok(find(draw({}), "place-tab"), "it opens there too");
});

test("over the list of docs the ⋯ has how it's grouped, and over a doc or another page it hasn't", () => {
  const { bar, t, cx } = header(),
    pressed = [],
    draw = (state) => find(bar.draw(t, { pane: "p", tab: "t" }, { page: "docs", ...state }, cx), "page-menu-list");
  bar.press = (command) => pressed.push(command);
  bar.width = 800;
  draw({ groups: "kind" });
  bar.pageMenu.setOpen(true, cx);
  assert.match(text(draw({ groups: "kind" })), /^Group docs.*By day.*By kind.*Page position/);
  find(draw({ groups: "kind" }), "view-day").handlers.on_click({}, cx);
  assert.deepEqual(pressed, ["view=day"]);
  bar.pageMenu.setOpen(true, cx);
  assert.equal(find(draw({}), "view-day"), null);
});

test("the menu of pages hangs from the page's name and its arrow as one, and a press on the name stays the name's", () => {
  const { bar, t, cx } = header(),
    pressed = [],
    draw = (state) => bar.draw(t, { pane: "p", tab: "t" }, state, cx);
  bar.press = (command) => pressed.push(command);
  bar.width = 800;
  for (const state of [{ page: "activity" }, { page: "docs", ...openDocs }]) {
    draw(state);
    bar.pages.setOpen(true, cx);
    const [whole, list] = kids(find(draw(state), "pages"));
    assert.ok(find(whole, "page-name") && find(whole, "pages-button"), "so its left edge is the name's");
    find(list, "page-analytics").handlers.on_click({}, cx);
    assert.equal(pressed.at(-1), "page=analytics");
    assert.equal(bar.pages.open, false);
    // Herdr opens it at a press anywhere on what it hangs from that gets as far as that.
    let stopped = 0;
    findAll(whole, (el) => el !== whole && find(el, "page-name") && el.handlers["on_mouse_down left"]).forEach((el) =>
      el.handlers["on_mouse_down left"]({}, { ...cx, stop_propagation: () => stopped++ }),
    );
    assert.equal(stopped, 1);
  }
});

test("the arrow keys go to Page position and along it, past the places that are off", () => {
  const { bar, t, cx } = header(),
    pressed = [],
    draw = () => bar.draw(t, { pane: "p", tab: "t" }, { page: "home" }, cx),
    key = (name) => find(draw(), "page-menu-list").handlers.on_key_down({ key: name }, cx);
  bar.press = (command) => pressed.push(command);
  bar.width = 800;
  for (const [panes, keys, goes] of [
    [2, ["enter"], "tab"],
    [2, ["right", "enter"], "below"],
    [2, ["right", "right", "left", "left", "left", "enter"], "left"],
    [1, ["right", "right", "enter"], "tab"],
  ]) {
    host.state.panes = [
      { pane: "p", tab: "t" },
      { pane: "k", tab: "t", terminal: "t1" },
    ].slice(0, panes);
    draw();
    bar.pageMenu.setOpen(true, cx);
    key("up");
    keys.forEach(key);
    assert.equal(pressed.at(-1), `move=${goes}`, `${keys} beside ${panes - 1}`);
    assert.equal(bar.pageMenu.open, false);
  }
});

test("an old key handler can't open the wrong plan.md after another tab closes", () => {
  const { bar, t, cx } = header(),
    opened = [],
    docs = ["one", "two", "three"].map((folder) => ({ key: `~/docs/${folder}/plan.md`, name: "plan.md" })),
    draw = () =>
      find(
        bar.rest(t, docs, () => null),
        "tab-list-list",
      )?.handlers.on_key_down;
  bar.press = (command) => opened.push(command);
  bar.strip.shows = () => false;
  draw();
  bar.list.setOpen(true, cx);
  const old = draw();
  old({ key: "down" }, cx);
  old({ key: "down" }, cx);
  docs.shift();
  docs[0].name = "New title";
  const current = draw();
  old({ key: "enter" }, cx);
  assert.deepEqual(opened, []);
  current({ key: "enter" }, cx);
  assert.deepEqual(opened, ["open=~/docs/two/plan.md"]);
  current({ key: "down" }, cx);
  current({ key: "enter" }, cx);
  assert.equal(opened.length, 1, "closing retires the last handler too");
});

test("Also open keeps the same doc highlighted as questions and tabs disappear", () => {
  const { bar, t, cx } = header(),
    opened = [],
    doc = {
      key: "current",
      name: "Current",
      on: true,
      asks: true,
      questions: [{ key: "q1", id: "1", title: "Which?" }],
    },
    docs = ["zero", "one", "two", "three"].map((folder) => ({ key: `~/docs/${folder}/plan.md`, name: "plan.md" })),
    draw = () => find(bar.docs(t, [doc, ...docs], cx), "tab-current-inside"),
    key = (name) => draw().handlers.on_key_down({ key: name }, cx);
  bar.press = (command) => opened.push(command);
  bar.width = 600;
  bar.room = 160;
  draw();
  bar.asks.press("tab-current", cx);
  const old = draw().handlers.on_key_down;
  for (let i = 0; i < 4; i++) old({ key: "down" }, cx);
  docs.splice(0, 2);
  docs[0].name = "New title";
  doc.name = doc.title = "A long title that scrolls with the rows. ".repeat(15);
  const current = draw();
  assert.equal(style(current, "track_focus"), bar.asks.handle);
  assert.equal(style(find(current, "also-~/docs/two/plan.md"), "bg"), t.selected);
  const list = find(current, "tab-current-says"),
    revealed = style(list, "track_scroll").scrolledTo.at(-1);
  assert.ok(find(kids(list)[revealed], "also-~/docs/two/plan.md"), "scroll to the highlighted doc past the heading");
  old({ key: "enter" }, cx);
  current.handlers.on_key_down({ key: "enter" }, cx);
  assert.deepEqual(opened, ["open=~/docs/two/plan.md"]);

  bar.asks.press("tab-current", cx);
  key("down");
  doc.questions = [];
  doc.asks = false;
  key("enter");
  assert.equal(opened.length, 1, "the first tab didn't inherit the missing question's highlight");
  key("up");
  key("enter");
  assert.equal(opened.at(-1), "open=~/docs/three/plan.md");
});

// How many of a row's own parts stand before its words, and after them.
const around = (el, id) => {
  const parts = kids(find(el, id)),
    at = parts.findIndex((part) => text(part).includes(id));
  return [at, parts.length - at - 1];
};

test("a menu keeps room for icons only in the group that has them", () => {
  host.reset({});
  const cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after() {} }, focus_handle: () => ({}) },
    menu = new Menu("m", cx),
    t = new Motion(cx).on(theme(), cx),
    action = () => {},
    icon = () => ({ id: "icon" });
  menu.setOpen(true, cx);
  const el = menu.list(
    t,
    [
      { id: "home", label: "home", lead: icon(), checked: true, action },
      { id: "plain", label: "plain", checked: false, action, line: true },
      { id: "one", label: "one", title: "Closed", action },
      { id: "two", label: "two", action, line: true },
      { id: "back", label: "back", lead: icon(), action },
      { id: "last", label: "last", title: "Another heading, with no line over it", action },
    ],
    300,
  );
  assert.deepEqual(around(el, "home"), [1, 1]);
  assert.deepEqual(around(el, "plain"), [1, 0], "one with no icon lines up with those beside it");
  for (const id of ["one", "two", "last"]) assert.deepEqual(around(el, id), [0, 0], id);
  assert.deepEqual(around(el, "back"), [1, 0]);
});

test("what's last on a menu's row ends at its right edge, with no room kept there for a check it doesn't show", () => {
  host.reset({});
  const cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after() {} }, focus_handle: () => ({}) },
    menu = new Menu("m", cx),
    t = new Motion(cx).on(theme(), cx),
    action = () => {};
  menu.setOpen(true, cx);
  const el = menu.list(
      t,
      [
        { id: "tab", label: "tab", checked: true, count: "3", action },
        { id: "side", label: "side", checked: false, count: "12", action },
        { id: "read", label: "read", count: "12", action, line: true },
        { id: "sans", label: "sans", checked: true, stays: true, action },
        { id: "serif", label: "serif", checked: false, stays: true, action },
      ],
      300,
    ),
    last = (id) => text(kids(find(el, id)).at(-1));
  for (const id of ["side", "read"]) assert.equal(last(id), "12", id);
  assert.deepEqual(around(el, "tab"), [0, 2], "one with both has its count before the check");
  // The menu stays open as one of these is picked, so a name that's cut would be cut elsewhere under the pointer.
  assert.deepEqual(
    [around(el, "sans"), around(el, "serif")],
    [
      [0, 1],
      [0, 1],
    ],
  );
});

test("a menu that draws something of its own has that in its box, and leaves the arrow keys alone", () => {
  host.reset({});
  const cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after() {} }, focus_handle: () => ({}) },
    menu = new Menu("m", cx),
    t = new Motion(cx).on(theme(), cx),
    draws = () => div().id("month").child("December");
  menu.setOpen(true, cx);
  assert.equal(text(find(menu.render(t, "Pick a day", [], { width: 300, draws }), "month")), "December");
  menu.key({ key: "down" }, [], cx);
  assert.equal(menu.at, -1, "with no rows there's none to be on");
  menu.key({ key: "escape" }, [], cx);
  assert.equal(menu.open, false);
});

test("what opens can't be drawn outside its own box, where no press is heard, nor in something that only holds it", () => {
  const opens = (content) => () => Popover.new("list").content(content),
    pulled = () => div().mt(-32);
  assert.throws(opens(pulled()), /list: mt\(-32\)/);
  assert.throws(opens(div().child(pulled())), /list: mt\(-32\)/);
  // A row's highlight that reaches into the room around it is still in the box.
  opens(div().px(8).child(div().mx(-8).px(8)))();
});
