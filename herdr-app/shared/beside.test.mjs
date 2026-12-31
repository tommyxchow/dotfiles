import { test } from "node:test";
import assert from "node:assert/strict";
import { find, style, host, loadMod } from "../test/fake-host.mjs";
const { TabDrag } = await loadMod("../shared/tab-drag.js");
const { TabStrip } = await loadMod("../shared/tab-strip.js");
const { OffRow, besideRows, doJob, landsOn, letGo, offRow, putBack, takeOff } = await loadMod("../shared/beside.js");
const { stripUp } = await import("./edges.js");
const { PASTE } = await loadMod("../shared/paste.js");
const { paneRows, tabRows } = await loadMod("tc-menu/items.js");
// The rows of a tab's menu that show it beside the open pane.
const toBeside = (id) => tabRows({ id }).filter((row) => row.id.startsWith("beside"));
const { setStill } = await import("./motion.js");
const { dress } = await loadMod("../shared/look.js");
const { theme } = await import("../test/fake-modules/herdr.mjs");
const { div } = await import("../test/fake-modules/gpui-kit.mjs");

// A window 1920 by 1000 with the sidebar 600 wide, "work" open with one session in it, and "linux" beside it in the row.
const ROW = { x: 600, y: 0, width: 1320, height: 46 };
function open({ panes = [], tabs = ["work", "linux"], sent = { code: 0, stdout: "work" }, ...more } = {}) {
  putBack();
  globalThis.tcBeside.job = null;
  globalThis.window = { viewport_size: () => ({ width: 1920, height: 1000 }), paint_path: () => div() };
  const ran = [],
    notes = [];
  host.reset({
    spaces: [
      { id: "s", active: true, tabs: tabs.map((id) => ({ id, name: id, active: id === "work" })), ...more.space },
    ],
    panes: [
      { pane: "p-work", tab: "work", terminal: "t-work", focused: true },
      { pane: "p-linux", tab: "linux", terminal: "t-linux" },
      ...panes,
    ],
    focused: { tab: "work", pane: "p-work" },
    settings: { zoom: more.zoom ?? 1 },
    props: { overlay: "o" },
    layout: more.layout,
    exec: async (command, args) => {
      ran.push(args.slice(1));
      await null;
      if (sent.code === 0 && args[1] === "beside")
        for (const one of host.state.panes) if (one.tab === args[2]) one.tab = "work";
      if (sent.code === 0 && args[1] === "apart")
        host.state.panes = host.state.panes.map((one) => (one.pane === args[2] ? { ...one, tab: "new" } : one));
      return sent;
    },
    notify: (note) => notes.push(note),
  });
  const timers = [],
    jobs = [];
  const cx = {
    notify() {},
    stop_propagation() {},
    focus_handle: () => ({ focus() {} }),
    sleep: () => new Promise((done) => setTimeout(done, 1)),
    spawn: (job) => jobs.push(job(cx)),
    timer: { every: (_ms, fn) => timers.push(fn), after: (_ms, fn) => timers.push(fn) },
  };
  const took = (id = "linux", far = false) =>
    takeOff(id, { grab: { x: 20, y: 10 }, look: {}, at: { x: 1000, y: 80 }, row: ROW, far });
  // The popup over the window, with the pointer in it.
  const popup = () => {
    const view = new OffRow(
        () => div(),
        () => ({ name: "Linux", icon: null }),
        cx,
      ),
      draw = () => view.render(dress(theme()));
    draw();
    return {
      draw,
      lit: () => find(draw(), "lands-1"),
      move: (x, y, pressed_button = "left") =>
        draw().handlers.on_window_mouse_move({ position: { x, y }, pressed_button }, cx),
      drop: (x, y) => draw().handlers["on_window_mouse_up left"]?.({ position: { x, y } }, cx),
      key: (key) => draw().handlers.on_key_down({ key, keystroke: key, modifiers: {} }, cx),
    };
  };
  return {
    cx,
    ran,
    notes,
    took,
    popup,
    tick: () => timers.splice(0).forEach((fn) => fn(cx)),
    // The row of tabs, which does what a menu or a drop asks of it.
    done: () => {
      doJob(cx);
      return Promise.all(jobs);
    },
  };
}

test("the nearest side of the pane under the pointer is the one a tab lands on", () => {
  const areas = [
    { id: "a", left: 600, right: 1000, top: 50, bottom: 1050 },
    { id: "docs", left: 1010, right: 1910, top: 50, bottom: 1050 },
  ];
  const side = (x, y) => {
    const to = landsOn(areas, { x, y });
    return to && `${to.pane} ${to.side}`;
  };
  assert.deepEqual(
    [side(620, 500), side(980, 500), side(800, 90), side(800, 1000), side(1500, 60), side(1880, 700)],
    ["a left", "a right", "a top", "a bottom", "docs top", "docs right"],
  );
  assert.deepEqual([side(300, 500), side(1005, 500), side(800, 20)], [null, null, null]);
  assert.deepEqual(landsOn(areas, { x: 1880, y: 700 }).half, { left: 1460, right: 1910, top: 50, bottom: 1050 });
  assert.deepEqual(landsOn(areas, { x: 800, y: 1000 }).half, { left: 600, right: 1000, top: 550, bottom: 1050 });
});

test("a tab dropped on a pane goes beside it there, once", async () => {
  const { took, popup, ran, done, tick } = open();
  assert.equal(took(), true);
  const it = popup();
  assert.equal(it.lit(), null); // Most drags go on from the top half, so nothing flashes there.
  tick();
  it.move(1800, 500);
  assert.ok(it.lit());
  it.drop(1800, 500);
  it.drop(1800, 500);
  await done();
  assert.deepEqual(ran, [["beside", "linux", "p-work", "right"]]);
  assert.equal(offRow(), null);
});

test("the popup lets go of the keyboard soon after a drop, also while the move isn't done", async () => {
  for (const soon of [(there) => there.tick(), (_there, it) => it.key("h"), (_there, it) => it.key("ctrl-v")]) {
    const there = open({ sent: new Promise(() => {}) });
    there.took();
    const it = there.popup();
    it.drop(1800, 500);
    assert.equal(host.state.closed, undefined);
    soon(there, it);
    assert.equal(host.state.closed, "o");
    assert.ok(offRow()); // The row keeps its place empty until it's done.
  }
  assert.equal(host.ran.at(-1)[0], PASTE); // A dictation comes as that key, and goes to the chat.
});

test("Esc, a drop outside the panes, one beside the window, and a popup that went away all move nothing", async () => {
  for (const calls of [
    (it) => it.key("escape"),
    (it) => it.drop(300, 500),
    (it) => it.drop(2100, 500),
    (it) => it.move(1800, 500, null),
  ]) {
    const { took, popup, ran, done } = open();
    took();
    const it = popup();
    it.move(1800, 500);
    calls(it);
    assert.equal(offRow(), null);
    assert.equal(host.state.closed, "o");
    it.drop(1800, 500); // The button comes up after an Esc.
    await done();
    assert.deepEqual(ran, []);
  }
  const { cx, took, tick, ran } = open();
  took();
  letGo(cx);
  tick();
  assert.equal(offRow(), null);
  assert.deepEqual(ran, []);
});

test("a popup that opens after the drag was called off closes at once, or it would keep the keyboard", () => {
  const { took, popup, tick } = open();
  took();
  putBack();
  popup();
  tick();
  assert.equal(host.state.closed, "o");
});

test("only a name you gave a tab goes along with it, and Files is called Files again", async () => {
  const named = async (name, program) => {
    const there = open();
    host.state.spaces[0].tabs[1] = { id: "linux", name, named: true };
    host.state.panes[1].program = program;
    toBeside("linux")[0].go(there.cx);
    await there.done();
    return there.ran[0].slice(4);
  };
  const claude = { name: "Claude Code", agent: true };
  assert.deepEqual(await named("Linux", claude), ["Linux"]);
  assert.deepEqual(await named("Claude Code", claude), []);

  const files = open({ panes: [{ pane: "p-files", tab: "work", mod: "tc-files", name: "shop" }] });
  paneRows({ pane: "p-files" })
    .find((row) => row.label === "Move to its own tab")
    .go(files.cx);
  await files.done();
  assert.deepEqual(files.ran, [["apart", "p-files", "Files"]]);
});

test("a name you gave a tab of Docs or a split tab comes back with the pane it was named after", async () => {
  const apartArgs = async (there, pane) => {
    paneRows({ pane })
      .find((row) => row.label === "Move to its own tab")
      .go(there.cx);
    await there.done();
    return there.ran.at(-1);
  };
  const docs = open({ tabs: ["work", "linux", "docs"], panes: [{ pane: "p-docs", tab: "docs", mod: "tc-docs" }] });
  host.state.spaces[0].tabs[2] = { id: "docs", name: "Reading", named: true };
  toBeside("docs")[0].go(docs.cx);
  await docs.done();
  assert.deepEqual(await apartArgs(docs, "p-docs"), ["apart", "p-docs", "Reading"]);
  // Once it has a tab again, that one's name counts.
  host.state.spaces[0].tabs.push({ id: "new", name: "Docs", named: true });
  toBeside("new")[0].go(docs.cx);
  await docs.done();
  assert.deepEqual(await apartArgs(docs, "p-docs"), ["apart", "p-docs"]);

  const split = open({ panes: [{ pane: "p-more", tab: "linux", terminal: "t-more" }] });
  host.state.panes[2].program = { name: "Claude Code", agent: true };
  host.state.spaces[0].tabs[1] = { id: "linux", name: "Release", named: true };
  toBeside("linux")[0].go(split.cx);
  await split.done();
  assert.deepEqual(await apartArgs(split, "p-linux"), ["apart", "p-linux"]);
  host.state.panes = host.state.panes.filter((one) => one.pane !== "p-linux");
  assert.deepEqual(await apartArgs(split, "p-more"), ["apart", "p-more", "Release"]);

  // Alone in its tab since, and with a newer name.
  const later = open({ panes: [{ pane: "p-more", tab: "linux", terminal: "t-more" }] });
  for (const name of ["Old", "New"]) {
    host.state.panes.find((one) => one.pane === "p-linux").tab = "linux";
    host.state.spaces[0].tabs[1] = { id: "linux", name, named: true };
    toBeside("linux")[0].go(later.cx);
    await later.done();
    host.state.panes = host.state.panes.filter((one) => one.pane !== "p-more");
  }
  assert.deepEqual(await apartArgs(later, "p-linux"), ["apart", "p-linux"]); // "New" is on the session itself.
});

test("the drag ends also where Herdr refuses what comes after the move", async (tt) => {
  tt.after(() => delete host.refuse);
  const { took, popup, done } = open({ panes: [{ pane: "p-docs", tab: "work", mod: "tc-docs", zoomed: true }] });
  host.refuse = (command) => command === "pane.zoom";
  took();
  popup().drop(1800, 500);
  await assert.rejects(done(), /refused/);
  assert.equal(offRow(), null);
});

test("the side panel's room and the zoom count for one session alone", () => {
  const { took } = open({
    zoom: 2,
    layout: { id: "root", children: [{ id: "panel", size: { px: 200 } }] },
  });
  took();
  const [area] = offRow().areas;
  assert.deepEqual([area.id, area.left, area.top, area.bottom], ["p-work", 600, 46, 1000]);
  assert.ok(area.right < 1920 - 2 * 200 && area.right > 1920 - 2 * 200 - 20);
});

test("a tab isn't offered beside itself, nor on another computer, and a page not where it's up already", async () => {
  const labels = (rows) => rows.map((row) => row.label);
  assert.equal(open().took("work"), false);
  assert.deepEqual(besideRows("work"), []);
  const away = open({ space: { machine: "attic" }, panes: [{ pane: "p-2", tab: "work", terminal: "t-2" }] });
  assert.equal(away.took(), false);
  assert.deepEqual(labels(tabRows({ id: "linux" })), ["Rename", "Move left", "Close tab"]);
  assert.ok(!labels(paneRows({ pane: "p-2", terminal: "t-2" })).includes("Move to its own tab"));

  // Pulled far down all the same, it says why, and goes nowhere.
  for (const [id, more] of [
    ["work", {}],
    ["linux", { space: { machine: "attic" } }],
  ]) {
    const it = open(more);
    assert.equal(it.took(id, true), true);
    it.popup().drop(1800, 500);
    await it.done();
    assert.ok(find((it.took(id, true), it.popup()).draw(), "why-not"));
    assert.deepEqual(it.ran, []);
  }

  const { took, popup, ran, done } = open({
    tabs: ["work", "linux", "files"],
    panes: [
      { pane: "p-f1", tab: "work", mod: "tc-files" },
      { pane: "p-f2", tab: "files", mod: "tc-files" },
    ],
  });
  assert.equal(took("files"), true);
  assert.equal(offRow().no, "Files is already here");
  const why = (y) => {
    const it = popup();
    it.move(1800, y);
    return style(find(it.draw(), "why-not"), "top");
  };
  assert.ok(why(500) > 0);
  assert.ok(why(990) < 0); // Under it would be out of the window.
  popup().drop(1800, 500);
  await done();
  assert.deepEqual(ran, []);
  assert.deepEqual(
    besideRows("files").map(({ label, off }) => [label, off]),
    [["Files is already here", true]],
  );
});

test("a tab's menu shows it beside the pane you're in, and a pane of a split goes back to a tab and you with it", async () => {
  const there = open(),
    rows = toBeside("linux");
  assert.equal(rows[0].title, "Show beside this tab");
  assert.deepEqual(
    rows.map((row) => row.label),
    ["To the right", "To the left", "Above", "Below"],
  );
  rows[3].go(there.cx);
  await there.done();
  assert.deepEqual(there.ran, [["beside", "linux", "p-work", "bottom"]]);

  paneRows({ pane: "p-linux", terminal: "t-linux" })
    .find((row) => row.label === "Move to its own tab")
    .go(there.cx);
  await there.done();
  assert.deepEqual(there.ran[1], ["apart", "p-linux"]);
  assert.deepEqual(host.ran.at(-1), ["tab.select", { id: "new" }]);
  assert.ok(!paneRows({ pane: "p-work" }).some((row) => row.label === "Move to its own tab")); // It's alone again.
});

test("a zoomed pane shows the tab that went beside it, and a move that fails says why and leaves the zoom", async () => {
  const zoomed = [{ pane: "p-docs", tab: "work", mod: "tc-docs", zoomed: true }];
  const good = open({ panes: zoomed });
  toBeside("linux")[0].go(good.cx);
  await good.done();
  assert.deepEqual(good.ran[0].slice(2), ["p-docs", "right"]);
  assert.deepEqual(host.ran.at(-1), ["pane.zoom", { pane: "p-docs" }]);

  const bad = open({ panes: zoomed, sent: { code: 1, stderr: "That tab has closed.\n" } });
  toBeside("linux")[0].go(bad.cx);
  await bad.done();
  assert.ok(!host.ran.some(([command]) => command === "pane.zoom"));
  assert.deepEqual(bad.notes, [{ title: "Couldn't move it", body: "That tab has closed.", level: "error" }]);
});

test("a tab pulled down comes off its row once, goes back in over it, and isn't clicked or reordered by the drop", () => {
  open();
  const said = [],
    order = [];
  const strip = new TabStrip(),
    drag = new TabDrag(strip, {
      tall: 35,
      moves: (...given) => order.push(given),
      off: {
        takes: ({ id }) => said.push(`takes ${id}`) > 0,
        back: () => said.push("back"),
        drop: () => said.push("drop"),
      },
    }),
    cx = { notify: () => said.push("draws"), timer: { after() {}, every() {} } };
  const at = (x, y) => ({
    position: { x, y },
    local_position: { x, y },
    pressed_button: "left",
    bounds: { x: 100, y: 0, width: 100, height: 28 },
  });
  drag.lay(["a", "b", "c"], new Map([..."abc"].map((id) => [id, 100])), cx);
  drag.pressed(at(110, 10), "b");
  drag.moved(at(111, 50), cx);
  assert.deepEqual(said, []);
  drag.moved(at(111, 60), cx);
  assert.deepEqual(said.splice(0), ["takes b", "draws"]);
  drag.emptied(cx);
  said.length = 0;
  for (const x of [200, 300, 400]) drag.moved(at(x, 400), cx);
  drag.moved(at(400, 50), cx); // Not quite back.
  assert.deepEqual(said, []); // The row isn't drawn while the pointer is off it.
  drag.moved(at(240, 40), cx);
  assert.equal(said[0], "back");
  drag.moved(at(240, 400), cx);
  said.length = 0;
  assert.equal(drag.isClick("b"), false);
  drag.dropped(cx);
  assert.ok(said.includes("drop"));
  assert.deepEqual(order, []);

  drag.pressed(at(110, 10), "b");
  drag.moved(at(111, 400), cx);
  drag.emptied(cx, true); // Esc, with the button still down.
  drag.moved(at(300, 20), cx);
  drag.dropped(cx);
  assert.deepEqual(order, []);
});

test("the preview comes up from the window's side of its half, slides to another half as the same one, and draws back where you leave", () => {
  const { took, popup, tick } = open();
  took(); // Held near the top of the pane.
  const it = popup(),
    box = () => it.lit() && ["left", "top", "w", "h"].map((side) => style(it.lit(), side));
  tick();
  const [left, top, wide, none] = box();
  assert.equal(none, 0);
  tick();
  const [, still, , half] = box();
  assert.equal(still, top); // Its far side stays at the window's.
  assert.ok(half > 400);
  it.move(1800, 500);
  const [from, , narrow, tall] = box();
  assert.equal(Math.round(from + narrow), Math.round(left + wide));
  assert.ok(narrow < wide && tall > half);
  it.move(300, 500);
  assert.equal(box()[2], 0);
  tick();
  assert.equal(box(), null);
  // A hand on its way sends many moves before the first draw, and the edge is still where it starts.
  it.move(1800, 500);
  it.move(1790, 500);
  assert.equal(style(find(it.draw(), "lands-2"), "w"), 0);
  tick();
  assert.ok(style(find(it.draw(), "lands-2"), "w") > 600);
});

test("a hand that wavers between two sides stays with the one it had", () => {
  const areas = [{ id: "a", left: 0, right: 1000, top: 0, bottom: 1000 }],
    was = landsOn(areas, { x: 900, y: 500 });
  assert.equal(landsOn(areas, { x: 900, y: 910 }).side, "bottom");
  assert.equal(landsOn(areas, { x: 900, y: 910 }, was).side, "right");
  assert.equal(landsOn(areas, { x: 900, y: 960 }, was).side, "bottom");
});

test("with less motion the preview is there at once, and gone at once", async (tt) => {
  setStill(true);
  tt.after(() => setStill(false));
  const { took, popup } = open();
  took();
  const it = popup();
  it.move(1800, 500);
  assert.ok(style(it.lit(), "w") > 600);
});

test("after a drop the preview stands in an overlay with no keyboard until the pane is there, and the popup goes as soon as it does", async () => {
  let arrive;
  const { cx, took, popup, done } = open({ sent: new Promise((yes) => (arrive = yes)) });
  took();
  const it = popup();
  it.drop(1800, 500);
  const [, opened] = host.ran.findLast(([name]) => name === "openOverlay");
  assert.equal(opened.kind, "window");
  host.state.props = { overlay: "w", ...opened.props };
  let focused = false;
  const stands = new OffRow(
    () => div(),
    () => ({ name: "Linux", icon: null }),
    { ...cx, focus_handle: () => ({ focus: () => (focused = true) }) },
  );
  assert.equal(focused, false);
  const drawn = () => stands.render(dress(theme()));
  assert.ok(style(find(drawn(), "lands"), "w") > 600);
  assert.equal(drawn().handlers.on_key_down, undefined);
  // Only over the half it stands in, so the rest of the window takes a click, and one on it ends it.
  assert.deepEqual([opened.at.x, opened.width], [1260 - 8, 660 + 16]);
  arrive({ code: 0, stdout: "work" });
  await done();
  assert.equal(offRow(), null);
  assert.equal(style(find(drawn(), "landings"), "opacity"), 1);
  drawn().handlers["on_mouse_down left"]({}, cx);
  assert.equal(host.state.closed, "w");
});

test("the preview stands until the pane is drawn, and not only moved", async () => {
  const { cx, took, popup, done } = open();
  let looks = 0,
    stood;
  // Drawn at the third look.
  cx.sleep = async () => {
    // The move is done, and Herdr may say so only later.
    if (!looks && !host.state.panes.some(({ pane, tab }) => pane === "p-linux" && tab === "work")) return;
    if (!looks) host.state.panes.find(({ pane }) => pane === "p-linux").tab = "linux";
    stood = offRow();
    if (++looks === 3) stripUp("p-linux");
  };
  took();
  popup().drop(1800, 500);
  await done();
  assert.equal(offRow(), null);
  assert.ok(stood);
  assert.equal(looks, 3);
});

test("at another zoom the preview stays in its place at the drop", () => {
  const { took, popup } = open({ zoom: 1.25 });
  took();
  popup().drop(1800, 500);
  const [, { at, width, props }] = host.ran.findLast(([name]) => name === "openOverlay");
  assert.deepEqual([at.x, width], [1260 - 8 * 1.25, 660 / 1.25 + 16]);
  assert.equal(props.box.at.x, 1260 / 1.25 - 8);
});
