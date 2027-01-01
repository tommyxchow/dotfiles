import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { host, loadMod } from "../test/fake-host.mjs";

const { tellKept } = await loadMod("../shared/tell.js");
const HOME = "/fake/home",
  T = new Date(2026, 11, 24, 14, 0).getTime();
mock.timers.enable({ apis: ["Date"], now: T }); // Or a test running at 5am would begin on one day and end on the next.
// Things a saved count must never have in it, each of them somewhere a press or a page could take it from.
const PRIVATE = ["~/docs/divorce/plan.md", "t41", "Nav flicker", "what I typed"];

// A window with the row of tabs counting, and the file as Herdr would keep it. `at` is where the keyboard is.
async function open({ app = `${HOME}/.config/herdr-app`, count, files = {} } = {}) {
  delete globalThis.tcCount;
  globalThis.tcKept?.facts.clear();
  const mouse = { x: 1, y: 1 };
  globalThis.window = { ...globalThis.window, mouse_position: () => ({ ...mouse }) };
  const it = { files, writes: 0, refuse: false, mouse, timers: [] };
  host.reset({
    shared: count ? { "tc.count": count } : {},
    readTextFile: async (path) => it.files[path] ?? null,
    writeTextFile: async (path, text, was) => {
      if (it.refuse) throw new Error("busy");
      if (it.hangs === "before") return new Promise(() => {});
      assert.equal(was, it.files[path] ?? null);
      it.files[path] = text;
      it.writes += 1;
      if (it.hangs === "after") return new Promise(() => {});
    },
  });
  const herdr = await import("../test/fake-modules/herdr.mjs");
  it.homes = [herdr.home(), herdr.appHome()];
  Object.assign(it, await loadMod("../shared/use-count.js"));
  if (app !== null) host.state.appHome = app;
  // One terminal to a tab, or a page alone, or beside the terminal `t1`.
  it.go = (terminal, page = false) => {
    const tab = terminal ? `b-${terminal}` : "b";
    host.state.focused = { terminal, pane: page ? "p1" : "p0", tab };
    host.state.panes = [
      ...(terminal ? [{ pane: "p0", tab, terminal }] : []),
      ...(page ? [{ pane: "p1", mod: "tc-docs", tab, terminal: null }] : []),
    ];
    host.state.spaces = [{ id: "s", tabs: [{ id: tab, name: "x" }] }];
  };
  it.page = (id, { doc = null, beside = null } = {}) => {
    it.go(beside, true);
    host.state.shared = {
      ...host.state.shared,
      "tc.docs.shows": { p1: id },
    };
    // Told as a page tells it, so shared state has it only later.
    tellKept("tc.docs.bar", { p1: { page: id, docs: doc ? [{ key: doc, on: true }] : [] } });
  };
  it.saved = () => {
    const [[path, text]] = Object.entries(it.files);
    return { path, ...JSON.parse(text) };
  };
  it.start = () => it.startCounting({ timer: { every: (ms, fn) => it.timers.push({ ms, fn }) } });
  return it;
}

test("a press adds to its part's number, by day, and a file is written once a minute and not on a press", async () => {
  const it = await open();
  it.start();
  for (let i = 0; i < 3; i++) it.press("tc-side", "agent-t41", null, 1, T + i * 9000);
  it.press("tc-tabs", "tab-t41", "right", 1, T + 40_000);
  assert.equal(it.writes, 0);
  await it.save(T + 60_000);
  assert.equal(it.writes, 1);
  const { path, ...day } = it.saved();
  assert.match(path, /\/herdr-used\/2026-12-24\.json$/);
  assert.deepEqual(day, { pressed: { "tc-side agent-*": 3 }, right: { "tc-tabs tab-*": 1 } });
  await it.save(T + 120_000);
  assert.equal(it.writes, 1, "nothing new");
  it.press("tc-side", "agent-t2", null, 1, T + 130_000);
  await it.save(T + 180_000);
  assert.equal(it.saved().pressed["tc-side agent-*"], 4);
});

// An element as Herdr's are: what it takes is on the prototype they all share.
async function elements() {
  const { div } = await import("../test/fake-modules/gpui-kit.mjs"),
    proto = Object.getPrototypeOf(div());
  const takes = (name) =>
    function (...args) {
      (this.took ??= []).push([name, ...args]);
      return this;
    };
  Object.assign(proto, {
    id: takes("id"),
    on_click: takes("on_click"),
    on_mouse_down: takes("on_mouse_down"),
    on_scroll_wheel: takes("on_scroll_wheel"),
  });
  const plain = { ...proto },
    later = [],
    cx = { timer: { after: (ms, then) => later.push(then) } };
  const drawn = (panel, draw) => {
    globalThis.tcCount.panel = panel;
    try {
      return draw(Object.create(proto));
    } finally {
      globalThis.tcCount.panel = null;
    }
  };
  const does = (el, name, button) => {
    const [, ...args] = el.took.find(([one, first]) => one === name && (!button || first === button));
    return args.at(-1)({ click_count: 1 }, cx);
  };
  return { proto, plain, drawn, does, later };
}

test("a new button is counted with nobody telling, and does what it did, even when the counting fails", async () => {
  const { proto, plain, drawn, does } = await elements(),
    it = await open(),
    done = [];
  it.start();
  const el = drawn("tc-side", (el) => el.on_click(() => done.push("a") && "kept").id("sheet-search"));
  assert.equal(does(el, "on_click"), "kept");
  assert.deepEqual(globalThis.tcCount.days[it.dayOf(Date.now())].pressed, { "tc-side sheet-search": 1 });
  globalThis.tcCount.last = null;
  globalThis.tcCount.days = null;
  does(el, "on_click");
  assert.deepEqual(done, ["a", "a"]);
  globalThis.tcCount.days = {};
  const other = () => {};
  assert.equal(
    drawn(null, (el) => el.id("x").on_click(other)).took[1][1],
    other,
    "one that isn't our panels' is left alone",
  );
  it.setCounting("off");
  globalThis.tcCount.looked = 0;
  it.tend();
  assert.deepEqual({ ...proto }, plain, "switched off, Herdr's own are back");
});

test("a button that takes no id is counted by the one it's given for this", async () => {
  const { drawn, does } = await elements(),
    it = await open(),
    { named } = await loadMod("../shared/counted.js");
  it.start();
  does(
    drawn("tc-tabs", (el) => named("restore-sidebar")(el).on_click(() => {})),
    "on_click",
  );
  assert.deepEqual(globalThis.tcCount.days[it.dayOf(Date.now())].pressed, { "tc-tabs restore-sidebar": 1 });
});

test("a reload of the row of tabs doesn't count a press twice", async () => {
  const { proto, plain, drawn, does } = await elements(),
    it = await open();
  it.start();
  Object.assign(it, await loadMod("../shared/use-count.js?again"));
  it.start();
  const el = drawn("tc-side", (el) => el.id("sheet-search").on_click(() => {}));
  assert.equal(el.took.length, 2);
  does(el, "on_click");
  assert.deepEqual(globalThis.tcCount.days[it.dayOf(Date.now())].pressed, { "tc-side sheet-search": 1 });
  assert.equal(globalThis.tcCount.was.on_click, plain.on_click);
  assert.notEqual(proto.on_click, plain.on_click);
});

test("a menu that opens as the button goes down counts, and a button that also takes a click counts once", async () => {
  const { drawn, does } = await elements(),
    it = await open();
  it.start();
  const menu = drawn("tc-pane", (el) => el.id("pages-button").on_mouse_down("left", () => {}));
  does(menu, "on_mouse_down", "left");
  const both = drawn("tc-tabs", (el) =>
    el
      .id("tab-t1")
      .on_mouse_down("left", () => {})
      .on_click(() => {}),
  );
  does(both, "on_mouse_down", "left");
  const { pressed } = globalThis.tcCount.days[it.dayOf(Date.now())];
  assert.deepEqual(pressed, { "tc-pane pages-button": 1 });
});

test("going right back between two tabs counts without waiting for the next look", async () => {
  const { drawn, does, later } = await elements(),
    it = await open();
  it.start();
  const tab = (id) => drawn("tc-tabs", (el) => el.id(`tab-${id}`).on_mouse_down("left", () => it.go(id)));
  const press = (id) => {
    globalThis.tcCount.last = null; // Or two in one test's millisecond are one press.
    does(tab(id), "on_mouse_down", "left");
    later.splice(0).forEach((then) => then());
  };
  for (const id of ["t1", "t2", "t1"]) press(id);
  const day = globalThis.tcCount.days[it.dayOf(Date.now())];
  assert.deepEqual([day.opened, day.left, day.back], [{ session: 3 }, { session: 2 }, { "tc-tabs tab-*": 1 }]);
});

test("the wheel is a sign that you're reading", async () => {
  const { drawn, does } = await elements(),
    it = await open();
  it.start();
  does(
    drawn("tc-docs", (el) => el.on_scroll_wheel(() => {})),
    "on_scroll_wheel",
  );
  assert.ok(Date.now() - globalThis.tcCount.sign < 1000);
});

test("a save that landed though nobody heard so isn't added again, and one that didn't is", async () => {
  for (const lands of [true, false]) {
    const it = await open();
    it.start();
    it.press("tc-side", "sheet-search", null, 1, T);
    it.hangs = lands ? "after" : "before";
    it.save(T);
    await new Promise((done) => setImmediate(done));
    it.hangs = null;
    it.press("tc-side", "sheet-search", null, 1, T + 50_000);
    await it.save(T + 61_000);
    assert.equal(it.saved().pressed["tc-side sheet-search"], 2);
  }
});

test("nothing that's saved is anything but a name from the list, whatever a part's id has in it", async () => {
  const it = await open();
  it.start();
  let now = T;
  for (const words of PRIVATE)
    for (const [panel, id] of [
      ["tc-docs", `doc-${words}`],
      ["tc-docs", words],
      ["tc-search", `search-doc:${words}`],
      ["tc-nobody", `link-${words}`],
      ["tc-side", undefined],
    ]) {
      it.press(panel, id, null, 1, (now += 9000));
      it.rest(panel, id, now);
      it.page("docs", { doc: words });
      it.look((now += 1000));
      it.go(words);
      it.look((now += 1000));
    }
  await it.save(now);
  const { path, ...groups } = it.saved(),
    { PARTS, DOWN, PLACES } = await loadMod("../shared/part-names.js");
  const part = (name) => {
    const [panel, ...key] = name.split(" ");
    return panel in PARTS && [PARTS, DOWN].some((table) => [panel, "any"].some((one) => table[one]?.[key.join(" ")]));
  };
  const place = (name) => name in PLACES;
  const allowed = {
    pressed: part,
    right: part,
    middle: part,
    rested: part,
    undone: part,
    back: part,
    unnamed: (name) => name === "other" || name in PARTS,
    opened: place,
    seconds: place,
    left: place,
    way: (name) => place(name.split(" < ")[0]) && part(name.split(" < ")[1]),
  };
  for (const [group, names] of Object.entries(groups))
    for (const [name, by] of Object.entries(names)) {
      assert.ok(allowed[group]?.(name), `${group}: ${name}`);
      assert.ok(Number.isInteger(by));
    }
  assert.ok(groups.unnamed.other && groups.opened.doc && groups.way);
  for (const words of PRIVATE) assert.ok(!JSON.stringify([path, groups]).includes(words), words);
});

test("a private window counts nothing, nor does one with it switched off", async () => {
  for (const given of [{ app: "/tmp/try/home" }, { count: "off" }]) {
    const it = await open(given);
    it.start();
    it.tend(T);
    assert.equal(globalThis.tcCount.press, null);
    await it.save(T);
    assert.deepEqual(it.files, {});
  }
  const it = await open({ app: "/tmp/try/home", count: "try" });
  it.start();
  it.press("tc-side", "sheet-search", null, 1, T);
  await it.save(T);
  assert.match(it.saved().path, /^\/tmp\/try\/home\/herdr-used\//);
});

test("the switch takes hold while the window is open, and what was counted before it is still saved", async () => {
  const it = await open();
  it.start();
  it.press("tc-side", "sheet-search", null, 1, Date.now() - 90_000);
  it.setCounting("off");
  globalThis.tcCount.saved = Date.now() - 90_000;
  it.tend();
  await new Promise((done) => setImmediate(done));
  assert.equal(globalThis.tcCount.press, null);
  assert.equal(it.saved().pressed["tc-side sheet-search"], 1);
  it.setCounting("on");
  globalThis.tcCount.looked = 0;
  it.tend();
  assert.equal(typeof globalThis.tcCount.press, "function");
});

test("a page someone pressed their way to counts, with the time on it and what led there", async () => {
  const it = await open();
  it.start();
  it.go("t1");
  it.look(T);
  it.press("tc-side", "page-docs", null, 1, T + 10_000);
  it.page("docs");
  for (let at = 10_300; at <= 70_300; at += 2000) it.look(T + at);
  await it.save(T + 71_000);
  const day = it.saved();
  assert.deepEqual(day.opened, { docs: 1 });
  assert.deepEqual(day.seconds, { docs: 60 });
  assert.deepEqual(day.way, { "docs < tc-side page-docs": 1 });
  assert.equal(day.back, undefined);
});

test("every page there is counts as one you opened", async () => {
  const { PLACES } = await loadMod("../shared/part-names.js"),
    { PAGES } = await loadMod("../shared/pages.js");
  assert.deepEqual(
    PAGES.map(({ id }) => id).filter((id) => !PLACES[id]),
    [],
  );
});

test("closing a large picture is one press, of its button and not of the box around it", async () => {
  const it = await open();
  it.start();
  it.press("tc-docs", "zoomed-close", "left", 1, T);
  it.press("tc-docs", "zoomed-x", null, 1, T + 120);
  assert.deepEqual(globalThis.tcCount.days[it.dayOf(T)].pressed, { "tc-docs zoomed-x": 1 });
});

test("a page an agent opened counts only once there's a sign of you on it, and time stops when you're away", async () => {
  const it = await open();
  it.start();
  it.look(T);
  it.page("activity");
  for (let at = 2000; at <= 20_000; at += 2000) it.look(T + at);
  await it.save(T + 20_000);
  assert.deepEqual(it.files, {});
  it.mouse.x = 9;
  for (let at = 22_000; at <= 600_000; at += 2000) it.look(T + at);
  await it.save(T + 600_000);
  const { opened, seconds, way } = it.saved();
  assert.deepEqual(opened, { activity: 1 });
  assert.equal(way, undefined);
  assert.ok(seconds.activity > 150 && seconds.activity < 210, `${seconds.activity}s`);
});

test("going right back counts against what was pressed, and a longer stay or going on somewhere else doesn't", async () => {
  const it = await open();
  it.start();
  it.page("home");
  it.mouse.x = 2;
  it.look(T);
  it.mouse.x = 3;
  it.look(T + 2000);
  const visit = (at, stays, then) => {
    it.press("tc-side", "page-activity", null, 1, T + at);
    it.page("activity");
    it.look(T + at + 300);
    it.press("tc-side", "page-home", null, 1, T + at + stays);
    then();
    it.look(T + at + stays + 300);
  };
  visit(10_000, 3000, () => it.page("home"));
  await it.save(T + 20_000);
  assert.deepEqual(it.saved().back, { "tc-side page-activity": 1 });
  assert.deepEqual(it.saved().left, { activity: 1 });
  visit(60_000, 20_000, () => it.page("home"));
  visit(120_000, 3000, () => it.go("t1"));
  await it.save(T + 130_000);
  assert.equal(it.saved().back["tc-side page-activity"], 1);
  assert.equal(it.saved().left.activity, 2);
});

test("a page opened beside a session counts though the keyboard stays there, and closing it again is going right back", async () => {
  const it = await open();
  it.start();
  it.go("t1");
  it.press("tc-tabs", "tab-t1", "left", 1, T);
  it.look(T + 300);
  it.press("tc-side", "page-home", null, 1, T + 10_000);
  it.page("home", { beside: "t1" });
  it.look(T + 10_300);
  it.look(T + 12_300);
  it.press("tc-side", "page-home", null, 1, T + 13_000);
  it.go("t1");
  it.look(T + 13_300);
  await it.save(T + 14_000);
  const { opened, seconds, back, way } = it.saved();
  assert.deepEqual(opened, { session: 1, home: 1 });
  assert.equal(seconds.home, 2);
  assert.deepEqual(back, { "tc-side page-home": 1 });
  assert.deepEqual(way, { "session < tc-tabs tab-*": 1, "home < tc-side page-home": 1 });
});

test("pressing what folds twice in a moment takes the first press back, and pressing Next twice doesn't", async () => {
  const it = await open();
  it.start();
  for (const at of [0, 2000, 3000]) it.press("tc-side", "section-agents", null, 1, T + at);
  for (const at of [9000, 9500]) it.press("tc-docs", "answers-next", null, 1, T + at);
  await it.save(T + 10_000);
  assert.deepEqual(it.saved().undone, { "tc-side section-*": 1 });
});

test("a press on a button in a row, which Herdr tells both of, counts once", async () => {
  const it = await open();
  it.start();
  it.press("tc-side", "pin-t1", null, 1, T);
  it.press("tc-side", "agent-t1", null, 1, T + 1);
  await it.save(T + 10);
  assert.deepEqual(it.saved().pressed, { "tc-side pin-*": 1 });
});

test("a save that fails is tried again with nothing lost, and the night belongs to the day before", async () => {
  const it = await open();
  it.start();
  it.press("tc-side", "sheet-search", null, 1, new Date(2026, 11, 25, 2, 30).getTime());
  it.refuse = true;
  await it.save(T);
  assert.deepEqual(it.files, {});
  it.refuse = false;
  it.press("tc-side", "sheet-search", null, 1, T);
  await it.save(T);
  assert.equal(it.saved().pressed["tc-side sheet-search"], 2);
  assert.equal(Object.keys(it.files).length, 1);
});

test("a file cut off halfway doesn't stop the counting", async () => {
  const path = `${HOME}/.local/state/herdr-used/2026-12-24.json`,
    it = await open({ files: { [path]: '{"pressed":{"tc-si' } });
  it.start();
  it.press("tc-side", "sheet-search", null, 1, T);
  await it.save(T);
  assert.deepEqual(it.saved().pressed, { "tc-side sheet-search": 1 });
});

// What a panel's own tests happen not to draw, like a button for when nothing is found, is read off the code instead.
test("each button made with an id in the code has a name", async () => {
  const { DOWN, PANELS, PARTS, partOf } = await loadMod("../shared/part-names.js"),
    made =
      /\b(?:[a-z]*Button|quiet|button|Button\.new|v_virtual_list|this\.cell)\(\s*(?:t,\s*)?(["`])([a-z][a-z0-9-]*(?:\$\{[^}]*\}[a-z0-9-]*)*)\1/g,
    // The first four get the start of their id elsewhere, one is a view, the diff's lines hear a press by where it is, and nobody presses the sky.
    apart = ["edit", "remove", "files", "changes", "sheet-agents-top-now", "changes-diff", "home-sky-row"],
    nameless = [];
  for (const file of globSync("{mods/tc-*,shared}/*.js", { cwd: new URL("..", import.meta.url) })) {
    const own = /mods[\\/](tc-[a-z]+)/.exec(file)?.[1],
      panels = own ? [own, ...(own === "tc-docs" ? ["tc-pane"] : [])] : Object.keys(PANELS);
    for (const [, , id] of readFileSync(new URL(`../${file.replace(/\\/g, "/")}`, import.meta.url), "utf8").matchAll(
      made,
    )) {
      const like = id.replace(/\$\{[^}]*\}/g, "x");
      if (!apart.includes(id) && !panels.some((one) => partOf(one, like, PARTS) ?? partOf(one, like, DOWN)))
        nameless.push(`${file}: ${id}`);
    }
  }
  assert.deepEqual(nameless, []);
});

test("every line names something, and the longest that fits wins", async () => {
  const { DOWN, PANELS, PARTS, partOf, wordsOf } = await loadMod("../shared/part-names.js");
  for (const table of [PARTS, DOWN])
    for (const [panel, lines] of Object.entries(table)) {
      assert.ok(panel === "any" || PANELS[panel], panel);
      for (const [key, words] of Object.entries(lines)) {
        assert.ok(words && key.split("*").length <= 3, key);
        assert.equal(wordsOf(`${panel === "any" ? "tc-side" : panel} ${key}`) !== null, true);
      }
    }
  assert.equal(partOf("tc-side", "agent-section-status-idle"), "tc-side agent-section-*");
  assert.equal(partOf("tc-side", "agent-t1"), "tc-side agent-*");
  assert.equal(partOf("tc-tabs", "session-t3"), "tc-tabs session-t*");
  assert.equal(partOf("tc-side", "card-e1-reply"), "tc-side card-*-reply");
  assert.equal(partOf("tc-docs", "entry-e1-link-0"), "tc-docs entry-*-link-*");
  // The page draws a doc's menu, and so does the bar over it in a split.
  for (const [id, words] of [
    ["read-mark", "A doc: mark as read"],
    ["mark-done", "A doc: mark as done"],
  ])
    for (const panel of ["tc-docs", "tc-pane"]) assert.ok(wordsOf(partOf(panel, id)).endsWith(words), panel);
  assert.equal(partOf("tc-side", "whatever"), null);
});
