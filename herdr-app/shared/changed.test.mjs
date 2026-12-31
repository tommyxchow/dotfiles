// The dot on a part that changed: who gets one, what it opens and when it goes away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { tempFolder } from "../test/temp-folder.mjs";
import { find, findAll, host, loadMod, theme, text, saidNow, style, kids } from "../test/fake-host.mjs";
import { PARTS, changesIn, timeUsed } from "./changed-parts.js";

const { CHANGED, SEEN, changedDot, changesNow } = await loadMod("../shared/changed.js");
const hollow = (dot, t) => findAll(dot, (el) => style(el, "border_color") === t.dim).length === 1;
const NOW = 1_800_000_000_000,
  HOUR = 3_600_000;
const ask = (number, on, more = {}) => ({
  number,
  on,
  stands: "live",
  title: `Ask ${number}`,
  links: [],
  went: NOW - number * HOUR,
  ...more,
});

test("a live ask that names its part gets a dot there, the newest three, at most two days", () => {
  const at = (asks, seen) =>
    Object.entries(changesIn(asks, seen, [], NOW)).map(([part, [one]]) => `${part} ${one.title}`);
  assert.deepEqual(
    at([
      ask(1, "inbox"),
      ask(2, undefined),
      ask(3, "gone-part"),
      ask(4, "docs", { stands: "working" }),
      ask(48, "home"),
    ]),
    ["inbox Ask 1"],
  );
  assert.deepEqual(at([ask(5, "home"), ask(2, "docs"), ask(3, "inbox"), ask(1, "spaces")]), [
    "spaces Ask 1",
    "docs Ask 2",
    "inbox Ask 3",
  ]);
  assert.deepEqual(
    at([ask(2, "inbox"), ask(1, "inbox")]),
    ["inbox Ask 1"],
    "one dot a part, for the last thing that changed there",
  );
  const [{ key }] = changesIn([ask(1, "inbox")], [], [], NOW).inbox;
  assert.deepEqual(at([ask(1, "inbox")], [key]), []);
  assert.deepEqual(at([ask(1, "inbox", { went: NOW })], [key]), ["inbox Ask 1"], "changed again, it's new again");
  assert.deepEqual(
    at([ask(1, "inbox"), ask(2, "inbox"), ask(3, "docs")], [key]),
    ["inbox Ask 2", "docs Ask 3"],
    "an older unseen one still has its turn",
  );
  assert.equal(
    changesIn([ask(1, "inbox", { links: ["/d/plan.md", "/d/two.png"] })], [], [], NOW).inbox[0].picture,
    "/d/two.png",
  );
  const both = ["/d/nav-before.png", "/d/nav-after.png"];
  assert.equal(
    changesIn([ask(1, "inbox", { links: both })], [], [], NOW).inbox[0].picture,
    both[1],
    "never how it was",
  );
  assert.equal(
    changesIn([ask(1, "inbox", { links: ["https://example.com/two.png"] })], [], [], NOW).inbox[0].picture,
    null,
    "one on the web opens in no page",
  );
});

// A name in the list whose part was taken out or renamed would take an --on and never show a dot.
test("every part that can be named is drawn somewhere", () => {
  const dir = new URL("../mods/tc-docs/", import.meta.url),
    home = readdirSync(dir)
      .filter((name) => /^home-.*\.js$/.test(name))
      .map((name) => readFileSync(new URL(name, dir), "utf8"))
      .join("\n");
  const pages = readFileSync(new URL("./pages.js", import.meta.url), "utf8"),
    side = readFileSync(new URL("../mods/tc-side/main.js", import.meta.url), "utf8");
  for (const part of Object.keys(PARTS)) {
    const section = /^home-(.+)$/.exec(part)?.[1],
      page = part === "agents-page" ? "agents" : part;
    assert.ok(
      section
        ? new RegExp(`heading\\(\\s*t,\\s*"${section}"`).test(home)
        : part === "inbox" || pages.includes(`id: "${page}"`) || side.includes(`this.part === "${part}"`),
      part,
    );
  }
});

test("a video is what came of it like a picture is", () => {
  const its = (links) => changesIn([ask(1, "inbox", { links })], [], [], NOW).inbox[0].picture;
  assert.equal(its(["/d/menu-before.png", "/d/menu-after.mp4"]), "/d/menu-after.mp4");
  assert.equal(its(["/d/drawing.svg", "/d/two.png"]), "/d/two.png");
});

test("with no picture it opens what its session shipped nearest to then, and Activity itself when nothing is known", () => {
  const entry = (id, by, hours, kind = "shipped") => ({ id, by, kind, at: NOW - hours * HOUR }),
    entries = [
      entry("late", "nav", 0),
      entry("near", "nav", 2.1),
      entry("read", "nav", 2, "read"),
      entry("other", "hq", 2),
    ];
  const opens = (by) => changesIn([ask(2, "inbox", { by })], [], entries, NOW).inbox[0].entry;
  assert.deepEqual([opens("nav"), opens("gone"), opens("")], ["near", null, null]);
  const picks = (...entries) => changesIn([ask(2, "inbox", { by: "nav" })], [], entries, NOW).inbox[0].entry;
  assert.equal(picks(entry("old", "nav", 72)), null, "its own may still be waiting on CI, and this is other work");
  assert.equal(
    picks(entry("other", "nav", 3), { ...entry("own", "nav", 0), took: { live: { at: NOW - 2 * HOUR } } }),
    "own",
    "a later close moves an entry's time, never when it went live",
  );
});

function previewOfDocs(asks = [ask(1, "docs")]) {
  host.reset({ shared: { [CHANGED]: changesIn(asks, [], [], NOW) } });
  const t = Object.assign(Object.create(theme()), { motion: { draws: 0 } }),
    draw = () => changedDot(t, "docs"),
    timers = [];
  let draws = 0;
  const cx = {
    notify() {
      draws++;
    },
    stop_propagation() {},
    timer: { after: (ms, fn) => timers.push({ ms, fn }) },
  };
  const hover = (over) => find(draw(), "changed-docs").handlers.on_hover(over, cx);
  const run = (until = Infinity) => {
    for (const timer of timers.splice(0).sort((a, b) => a.ms - b.ms)) {
      if (timer.ms <= until) timer.fn(cx);
      else timers.push(timer);
    }
  };
  return { t, draw, cx, hover, run, draws: () => draws };
}

test("crossing a dot in 50ms only redraws once", () => {
  const { hover, run, draws } = previewOfDocs();
  hover(true);
  run(50);
  hover(false);
  run();
  assert.equal(draws(), 1);
});

test("Open in Activity from the resting card marks the change read only on press", () => {
  const { draw, cx, hover, run } = previewOfDocs();
  hover(true);
  run();
  const link = find(draw(), "changed-activity-1");
  assert.equal(host.state.shared[SEEN], undefined);
  hover(false);
  link.handlers.on_click({}, cx);
  assert.equal(host.state.shared[SEEN]?.length, 1);
  assert.ok(hollow(draw(), theme()));
  assert.ok(!find(draw(), "changed-card"));
});

test("the resting card keeps its own rows on expiry and cannot reopen on a later change", () => {
  const { t, draw, cx, hover, run } = previewOfDocs();
  hover(true);
  run();
  const card = findAll(draw(), (e) => e.handlers?.on_hover && find(e, "changed-card")).at(-1);
  hover(false);
  card.handlers.on_hover(true, cx);
  host.state.shared[CHANGED] = {};
  assert.match(text(find(draw(), "changed-card")), /Ask 1/);
  host.state.shared[CHANGED] = changesIn([ask(2, "docs")], [], [], NOW);
  assert.match(text(find(draw(), "changed-card")), /Ask 1/);
  t.motion.draws += 2; // A keyboard switch removed the entire row, without a leave event.
  assert.ok(!find(draw(), "changed-card"));
  assert.equal(style(find(draw(), "changed-docs"), "accessibility_label"), "Changed: Ask 2");
});

test("resting on the corner shows the note without marking it read, then a press keeps only one card", () => {
  const asks = [ask(1, "docs", { more: "Your filter stays selected." }), ask(2, "docs")];
  const { draw, cx, hover, run: rest } = previewOfDocs(asks);
  assert.equal(style(find(draw(), "changed-docs"), "h"), 20);
  hover(true);
  hover(false);
  rest();
  assert.equal(find(draw(), "changed-card"), null);
  hover(true);
  rest();
  assert.match(text(find(draw(), "changed-card")), /Your filter stays selected.*Ask 2/);
  const scroll = style(find(draw(), "changed-card"), "track_scroll");
  assert.ok(scroll);
  assert.equal(style(find(draw(), "changed-card"), "track_scroll"), scroll);
  assert.equal(host.state.shared[SEEN], undefined);
  draw().handlers.on_open_change(true, cx);
  rest();
  assert.equal(findAll(draw(), (el) => el.elementId === "changed-card").length, 1);
  assert.notEqual(style(find(draw(), "changed-card"), "track_scroll"), scroll);
  assert.equal(host.state.shared[SEEN].length, 2);
  draw().handlers.on_open_change(false, cx);
  assert.equal(find(draw(), "changed-card"), null);
  hover(false);
});

test("a dot shows its note after a panel closed with its card up under the pointer", () => {
  const { draw, cx, hover, run: rest } = previewOfDocs([ask(1, "docs")]);
  // A card of a list that's gone, and Herdr never said the pointer left it.
  globalThis.tcPointed.card = { warm: true, over: new Set(["card"]) };
  hover(true);
  find(draw(), "changed-docs").handlers.on_mouse_move({ bounds: { x: 0, y: 0, width: 9, height: 9 } }, cx);
  rest();
  assert.ok(find(draw(), "changed-card"));
  hover(false);
});

test("press, close and reopen the dot without leaving the heading", (test) => {
  const five = +new Date(2026, 11, 28, 5);
  test.mock.timers.enable({ apis: ["Date"], now: five - 1 });
  const asks = [ask(1, "inbox", { title: "Send", more: "Undo stays for seven seconds.", by: "nav" })];
  host.reset({ shared: { [CHANGED]: changesIn(asks, [], [], NOW) } });
  const t = theme(),
    cx = { notify() {}, stop_propagation() {} };
  const draw = () => changedDot(t, "inbox");
  assert.equal(changedDot(t, "docs"), null);
  assert.equal(style(find(draw(), "changed-inbox"), "accessibility_label"), "Changed: Send");
  assert.equal(host.state.shared[SEEN], undefined);
  const toggle = (open) => draw().handlers.on_open_change(open, cx);
  toggle(true);
  assert.match(text(draw()), /Undo stays/);
  toggle(false);
  assert.doesNotMatch(text(draw()), /Undo stays/);
  assert.ok(hollow(find(draw(), "changed-inbox"), t), "a dim hollow dot remains");
  assert.equal(host.state.shared[SEEN][0].until, five - 1 + 120_000);
  host.state.shared[CHANGED] = changesIn(
    asks,
    host.state.shared[SEEN],
    [{ id: "late", by: "nav", kind: "shipped", at: NOW }],
    Date.now(),
  );
  toggle(true);
  assert.match(text(draw()), /Undo stays/);
  assert.equal(saidNow["tc.docs.open"], undefined);
  assert.equal(text(find(draw(), "changed-activity-1")), "Open in Activity");
  find(draw(), "changed-activity-1").handlers.on_click({}, cx);
  assert.equal(saidNow["tc.docs.open"].activity.id, "late");
});

test("one card keeps its changes in order and hollow dots leave room for three unread parts", () => {
  const five = +new Date(2026, 11, 28, 5),
    asks = [3, 1, 2].map((n) => ask(n, "agents", { went: five - n * HOUR }));
  asks.push(ask(4, "agents", { went: five - 47 * HOUR }));
  const rows = changesIn(asks, [], [], five - 2).agents;
  assert.deepEqual(
    rows.map((row) => row.number),
    [1, 2, 3, 4],
  );
  const seen = rows.map(({ key }) => ({ key, until: five }));
  assert.equal(changesIn(asks, seen, [], five - 1).agents.length, 4);
  assert.deepEqual(changesIn(asks, seen, [], five), {});
  assert.deepEqual(
    Object.keys(
      changesIn(
        [
          ...asks,
          ...["home", "docs", "spaces", "inbox"].map((part, n) => ask(n + 5, part, { went: five - (5 + n) * HOUR })),
        ],
        seen,
        [],
        five - 1,
      ),
    ),
    ["agents", "home", "docs", "spaces"],
  );
});

test("a card stays open, then both windows and a restart get two minutes from close", async (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: NOW });
  const log = { asks: [3, 1, 2].map((n) => ask(n, "inbox")) };
  host.reset();
  host.state.shared[CHANGED] = changesNow(log);
  const t = theme(),
    draw = () => changedDot(t, "inbox"),
    cx = { notify() {} };
  draw().handlers.on_open_change(true, cx);
  assert.match(text(find(draw(), "changed-card")), /Ask 1.*Ask 2.*Ask 3/);
  const other = await import("./changed.js?second");
  assert.ok(other.changeOn("inbox").quiet);
  log.asks.push(ask(4, "inbox", { went: NOW }));
  host.state.shared[CHANGED] = other.changesNow(log);
  assert.equal(other.changeOn("inbox").quiet, false);
  assert.doesNotMatch(text(draw()), /Ask 4/);
  test.mock.timers.tick(180_000);
  host.state.shared[CHANGED] = other.changesNow(log);
  assert.match(text(draw()), /Ask 1.*Ask 2.*Ask 3/s);
  draw().handlers.on_open_change(false, cx);
  const saved = structuredClone(host.state.shared);
  host.reset({ shared: saved });
  test.mock.timers.tick(119_999);
  assert.equal(other.changesNow(log).inbox.length, 4);
  test.mock.timers.tick(1);
  host.state.shared[CHANGED] = changesNow(log);
  assert.equal(other.changeOn("inbox").quiet, false);
  assert.deepEqual(
    other.changeOn("inbox").rows.map((one) => one.number),
    [4],
  );
});

test("only time in use counts, once across windows, and expiry waits for the pointer", async (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: NOW });
  host.reset();
  const { counting } = await import("./counted.js");
  const log = { asks: [ask(7, "docs")] },
    t = theme(),
    draw = () => changedDot(t, "docs");
  const tick = () => {
    counting().sign = Date.now();
    host.state.shared[CHANGED] = changesNow(log);
    changesNow(log);
    if (host.state.window.active) {
      host.state.window.active = false;
      changesNow(log);
      host.state.window.active = true;
    }
  };
  for (let i = 0; i < 60; i++) {
    test.mock.timers.tick(60_000);
    changesNow(log);
  }
  tick();
  test.mock.timers.tick(12 * HOUR);
  changesNow(log);
  host.state.window.active = false;
  for (let i = 0; i < 60; i++) {
    test.mock.timers.tick(60_000);
    tick();
  }
  host.state.window.active = true;
  tick();
  for (let i = 0; i < 60; i++) {
    assert.ok(find(draw(), "changed-docs"));
    if (i === 59) find(draw(), "changed-docs").handlers.on_hover(true, { notify() {} });
    test.mock.timers.tick(60_000);
    tick();
  }
  assert.deepEqual(host.state.shared[CHANGED], {});
  find(draw(), "changed-docs").handlers.on_hover(false, { notify() {} });
  assert.equal(draw(), null, "no button or blank column after leaving");
});

test("an hour with one unread dot starts no saves, and closing saves the hour for restart", async (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: NOW });
  host.reset();
  const { saveKept } = await import("./tell.js"),
    { counting } = await import("./counted.js");
  const log = { asks: [ask(8, "home")] },
    writes = [];
  host.afterShared = (key) => writes.push(key);
  test.after(() => {
    host.afterShared = null;
  });
  for (let i = 0; i <= 3600; i++) {
    counting().sign = Date.now();
    changesNow(log);
    saveKept();
    test.mock.timers.tick(1000);
  }
  assert.equal(writes.length, 0);
  saveKept(true);
  assert.equal(writes.length, 1);
  host.reset({ shared: structuredClone(host.state.shared) });
  const restarted = await import("./changed.js?restart");
  assert.deepEqual(restarted.changesNow(log), {});
});

test("a restart halfway through the hour restores the unused half", async (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: NOW });
  host.reset();
  const { counting } = await import("./counted.js"),
    { saveKept } = await import("./tell.js");
  const log = { asks: [ask(2, "docs")] };
  const use = (read) => {
    counting().sign = Date.now();
    return read(log);
  };
  use(changesNow);
  for (let i = 0; i < 30; i++) {
    test.mock.timers.tick(60_000);
    assert.ok(use(changesNow).docs);
  }
  saveKept(true);
  host.reset({ shared: structuredClone(host.state.shared) });
  test.mock.timers.tick(8 * HOUR);
  const { changesNow: restarted } = await import("./changed.js?morning");
  for (let i = 0; i < 30; i++) {
    assert.ok(use(restarted).docs);
    test.mock.timers.tick(60_000);
  }
  assert.deepEqual(use(restarted), {});
});

test("with counting off, moving the pointer starts the hour", async (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: NOW });
  host.reset();
  const { counting } = await import("./counted.js"),
    old = globalThis.window;
  Object.assign(counting(), { press: null, sign: 0 });
  let x = 0;
  globalThis.window = { ...old, mouse_position: () => ({ x, y: 4 }) };
  test.after(() => {
    globalThis.window = old;
  });
  const log = { asks: [ask(1, "home")] };
  changesNow(log);
  for (x = 1; x <= 60; x++) {
    assert.ok(changesNow(log).home);
    test.mock.timers.tick(60_000);
  }
  assert.deepEqual(changesNow(log), {});
});

test("the fourth part gets its own hour after a place opens up", () => {
  const asks = ["home", "docs", "agents", "inbox"].map((part, i) => ask(i + 1, part));
  const used = timeUsed(asks, [], {}, NOW, HOUR);
  assert.deepEqual(Object.keys(changesIn(asks, [], [], NOW, used)), ["inbox"]);
  assert.deepEqual(changesIn(asks, [], [], NOW + HOUR, timeUsed(asks, [], used, NOW + HOUR, HOUR)), {});
});

function dotWindow() {
  const log = { asks: [ask(1, "docs")] },
    t = Object.create(theme()),
    cx = { notify() {} };
  host.reset();
  const refresh = () => {
    host.state.shared[CHANGED] = changesNow(log);
  };
  refresh();
  const draw = () => changedDot(t, "docs"),
    dot = () => find(draw(), "changed-docs");
  return {
    t,
    refresh,
    draw,
    dot,
    hover: (over) => dot().handlers.on_hover(over, cx),
    toggle: (open) => draw().handlers.on_open_change(open, cx),
  };
}

test("a page change by key drops the old hover without a pointer event", async (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { Motion } = await import("./motion.js"),
    motion = new Motion();
  const { t, hover, draw } = dotWindow();
  Object.assign(t, motion.on(theme()));
  hover(true);
  host.state.shared[CHANGED] = {};
  motion.on(theme());
  changedDot(t, "home");
  motion.on(theme());
  assert.equal(draw(), null);
});

test("closing under the pointer keeps the hollow dot until the pointer leaves", (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { hover, toggle, refresh, dot, t } = dotWindow();
  hover(true);
  toggle(true);
  toggle(false);
  test.mock.timers.tick(120_000);
  refresh();
  assert.ok(dot());
  assert.ok(hollow(dot(), t));
  hover(false);
});

test("a long read leaves a hollow dot immediately on close, before the next refresh", (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { toggle, refresh, dot, t } = dotWindow();
  toggle(true);
  test.mock.timers.tick(180_000);
  refresh();
  toggle(false);
  assert.ok(dot());
  assert.ok(hollow(dot(), t));
  refresh();
  assert.ok(dot());
});

test("opening a second panel's picture preserves the sidebar's saved crop on disk", async () => {
  const home = tempFolder("changed-").replaceAll("\\", "/"),
    appHome = `${home}/app`;
  const asks = ["inbox", "docs"].map((part, i) => {
    const dir = `${home}/docs/${part}`;
    mkdirSync(`${dir}/card`, { recursive: true });
    writeFileSync(`${dir}/card/card.json`, JSON.stringify({ of: "a.png", at: NOW, small: [80, 40], big: [160, 80] }));
    for (const size of ["small", "big"]) writeFileSync(`${dir}/card/dark-${size}.png`, Buffer.alloc(32, i + 1));
    return ask(i + 1, part, { links: [`${dir}/a.png`] });
  });
  host.reset({ home, appHome, shared: { [CHANGED]: changesIn(asks, [], [], NOW) } });
  const jobs = [],
    cx = { notify() {}, sleep: () => new Promise(() => {}), spawn: (fn) => jobs.push(fn(cx)) };
  const open = async (mod, part, number) => {
    const t = theme(),
      draw = () => mod.changedDot(t, part);
    draw().handlers.on_open_change(true, cx);
    await Promise.all(jobs.splice(0));
    const path = kids(find(draw(), `changed-picture-${number}`))[0].arg;
    assert.ok(existsSync(`${appHome}/${path}`));
    return `${appHome}/${path}`;
  };
  const sidebar = await open(await import("./changed.js?side"), "inbox", 1);
  await open(await import("./changed.js?docs"), "docs", 2);
  assert.ok(existsSync(sidebar), "the sidebar image still exists");
});

test("only a saved close look opens, with the live note as its caption", async () => {
  const home = tempFolder("changed-").replaceAll("\\", "/"),
    folder = `${home}/docs/nav`,
    more = "The arrows sit under the picture.";
  mkdirSync(`${folder}/card`, { recursive: true });
  writeFileSync(
    `${folder}/card/card.json`,
    JSON.stringify({ of: "before-after.png", at: NOW, small: [80, 40], big: [160, 80] }),
  );
  for (const size of ["small", "big"]) writeFileSync(`${folder}/card/dark-${size}.png`, Buffer.alloc(32));
  const pair = ["before", "after"].map((side) => {
    const dir = `${folder}/${side}`;
    mkdirSync(`${dir}/card`, { recursive: true });
    writeFileSync(
      `${dir}/card/card.json`,
      JSON.stringify({ of: `nav-${side}.png`, at: NOW, small: [80, 40], big: [160, 80] }),
    );
    for (const size of ["small", "big"]) writeFileSync(`${dir}/card/dark-${size}.png`, Buffer.alloc(32));
    return `${dir}/nav-${side}.png`;
  });
  const asks = [
    ask(1, "docs", { more, links: [`${folder}/before-after.png`] }),
    ask(2, "docs", { links: [`${folder}/window.png`] }),
    ask(3, "docs", { more, links: pair }),
  ];
  host.reset({ home, appHome: `${home}/app`, shared: { [CHANGED]: changesIn(asks, [], [], NOW) } });
  const jobs = [],
    cx = { notify() {}, stop_propagation() {}, sleep: () => new Promise(() => {}), spawn: (fn) => jobs.push(fn(cx)) },
    draw = () => changedDot(theme(), "docs");
  draw().handlers.on_open_change(true, cx);
  await Promise.all(jobs);
  assert.match(text(draw()), /Ask 1.*arrows.*Ask 2/s);
  assert.equal(host.state.shared[SEEN].length, 3);
  assert.ok(find(draw(), "changed-picture-3-before"));
  assert.ok(find(draw(), "changed-picture-3"));
  assert.equal(find(draw(), "changed-picture-2"), null);
  const picture = find(draw(), "changed-picture-1");
  assert.ok(picture, "the card shows the saved crop");
  const card = find(draw(), "changed-card");
  assert.ok(find(draw(), "changed-card-bar"));
  assert.ok(style(card, "gap") > style(kids(card)[0], "gap"));
  const image = kids(picture)[0];
  assert.equal(style(image, "w"), style(card, "w") - 2 * (style(card, "px") + 1));
  assert.ok(style(image, "rounded"));
  picture.handlers.on_click({}, cx);
  assert.equal(host.ran.find(([cmd]) => cmd === "openOverlay")[1].props.alt, more);
});
