// The tests here skip the clock ahead by most of an hour in all, and late at night that made today's docs yesterday's.
import "../../test/midday.mjs";
import { test } from "node:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { host, loadMod, nested, find, findAll, text, style, theme } from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { sidebarTells } from "../../test/home-pages.mjs";
import { hush } from "../../shared/quiet.js";
import { blocksTall } from "../../shared/folded.js";

// Runs what the page starts in the background until it waits on something the test doesn't give.
export const settle = () => new Promise((resolve) => setImmediate(resolve));
sidebarTells();
export function context() {
  const cx = {
    bind_keys() {},
    new: (View, props) => nested(View, props, cx),
    notify() {},
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    stop_propagation() {},
    open_url(url) {
      host.ran.push(["open_url", url]);
    },
    ticks: [],
  };
  const due = []; // What was asked for once a draw or a press is over.
  cx.soon = (cx) => due.splice(0).forEach((fn) => fn(cx));
  cx.sleep = () => Promise.resolve();
  cx.spawn = (fn) => {
    fn(cx);
  };
  cx.focus_handle = () => ({
    focus() {
      host.ran.push(["page.focus"]);
    },
    is_focused: () => false,
  });
  cx.timer = {
    every: (_ms, fn) => cx.ticks.push(fn),
    after(ms, fn) {
      if (!ms) due.push(fn);
    },
  };
  return cx;
}
export const PLANS = "/fake/home/.claude/plans";
export const NOW = Date.now();
export const DOCS = {
  "asks.md":
    "# Pick a font\n\nVerdict: needs you: pick one of the two.\n\nSee [the report](report.md) or [a site](https://example.com).\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n",
  "report.md": "# The report\n\nVerdict: keep the old font.\n\nFirst line.\n\nSecond line.\n",
};
export const here = { spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }] };
// The part of the sidebar for the page buttons, which hears the commands too.
export const SIDEBAR = { part: "sidebar" };
export const sidebarAt = (width, px = blocksTall(true).pages) => ({
  id: "root",
  children: [{ id: "sidebar", size: { px: width }, children: [{ id: "pages", size: { px } }] }],
});
// The page over these files. `files` can change between loads, as a save would, and one that did has a later time.
export async function open(files = DOCS, { width = 1400, ...state } = {}) {
  const last = new Map(),
    saves = (name, body) => {
      const was = last.get(name),
        n = was && was.body !== body ? was.n + 1 : (was?.n ?? 0);
      last.set(name, { body, n });
      return n;
    };
  const read = () =>
    Object.entries(files)
      .map(([name, body], i) => `${NOW - i * 1000 + saves(name, body)} ${body.length} ${PLANS}/${name}`)
      .join("\n");
  host.reset({
    appHome: tempFolder("docs-test-"),
    window: { platform: "macos", visible: true },
    exec: async () => ({ code: 0, stdout: read(), stderr: "" }),
    readTextFile: async (path) =>
      path.includes("/docs-were/")
        ? existsSync(path)
          ? readFileSync(path, "utf8")
          : null
        : (files[path.slice(PLANS.length + 1)] ?? null),
    writeTextFile: async (path, text) => {
      if (path.includes("/docs-were/")) writeFileSync(path, text);
    },
    ...(state.props === SIDEBAR && { layout: sidebarAt(48) }), // Folded, where the part has the page buttons.
    ...state,
  });
  hush(0); // The last test's page can still be sliding.
  return page(width);
}
// What Herdr was asked to do with its panes and tabs, without the word to the page that it's asked for something.
export const moves = () => host.ran.filter(([command]) => !command.endsWith(" asked"));
export let opened = null; // The last page made.
export let docsMod = null; // The module the last page came from, for a second page that shares it.
export async function page(width = 1400) {
  const loaded = await loadMod("tc-docs/main.js"),
    Docs = loaded.default;
  docsMod = async () => loaded;
  const cx = context(),
    docs = new Docs();
  docs.init(null, cx);
  const its = host.state.panes?.find(({ mod }) => mod === "tc-docs");
  if (its) docs.isIn(its.pane); // The one page there is, which it would find out a moment later.
  docs.pieces.ahead = Infinity; // The whole doc, so a test finds any piece of it.
  // A slow draw leaves rows of the list for the next one, which a test on a busy computer would miss.
  Object.defineProperty(docs.motion, "spent", { get: () => 0, configurable: true });
  for (const page of [docs.activity, docs.home]) if (page) page.onPage = (press) => press(cx); // A press on a row runs at once.
  await settle();
  docs.width = width;
  const { PageBar } = await loadMod("../shared/page-bar.js"),
    row = new PageBar(cx);
  opened = docs;
  return { docs, cx, row, files: host.state, draw: () => withRow(docs, row, cx) };
}
// The page under the row that tc-pane draws in its header, whose presses the page hears at once.
export function withRow(docs, row, cx) {
  const page = docs.render(cx);
  if (docs.inSidebar || docs.sender) return page; // Neither has one.
  docs.home.views.settle(cx); // Which Herdr does a moment after the draw.
  row.width = docs.width;
  row.press = (command) => docs.obey(`press=${command}`, cx);
  const drawn = row.draw(row.motion.on(theme(), cx), { pane: docs.me ?? "p2", tab: docs.at }, docs.bar(), cx);
  return { [RAW]: { children: [drawn, page] } };
}
export const says = (node, words) => findAll(node, (n) => text(n) === words).length > 0;
export const click = (node, cx) => node.handlers.on_click({}, cx);
export const key = (name) => `~/.claude/plans/${name}`;
// As if each doc asked when it was last saved, for a test that made it older.
export function askedThen({ docs }) {
  const all = host.state.shared["tc.docs.answers"];
  for (const { key, at } of docs) if (all?.[key]?.asks) all[key] = { ...all[key], asks: { ...all[key].asks, at } };
}
// Marks a doc done from its menu in the list, by a right click on it.
export function markDone(draw, id, cx) {
  const { pane, height } = opened;
  find(draw(), `doc-${id}`).handlers["on_mouse_down right"]({ position: { x: 500, y: 300 } }, cx);
  draw();
  Object.assign(opened, { pane: { x: 0, y: 0, width: 1400, height: 900 }, height: 900 });
  click(find(draw(), "row-done"), cx);
  Object.assign(opened, { pane, height });
}
// Loads of the docs whose waits a test ends itself: `load()` starts one, with its own waits in `load.waits`. Each look at
// the clock is `ms` after the last, so with the usual 50 every step of the reading has taken long enough for a wait.
export async function loads(t, ms = 50) {
  const was = Date.now.under ?? Date.now,
    clock = { at: was(), ms }; // A test can start two of these, over the clock the file keeps.
  Date.now = Object.assign(() => (clock.at += clock.ms), { under: was });
  t.after(() => {
    Date.now = was;
  });
  const { loadDocs } = await loadMod("tc-docs/store.js");
  const load = (meanwhile, opens = true) => {
    const waits = [],
      done = loadDocs(() => new Promise((go) => waits.push(go)), { opens, meanwhile });
    return { waits, done };
  };
  const finish = async (...all) => {
    let pauses = 0;
    for (let quiet = 0; quiet < 5;) {
      await settle();
      const one = all.find(({ waits }) => waits.length);
      if (one) {
        quiet = 0;
        pauses++;
        one.waits.shift()();
      } else quiet++;
    }
    return pauses;
  };
  return { load, finish, clock };
}
// Time passing on the page, in seconds, with the pointer moving over it or not. It's drawn each second and whenever it asks for that.
export function pass(seconds, { docs, draw, cx }, moving = true) {
  let drawn = null;
  const its = { ...cx, notify: () => (drawn = null) };
  for (let i = 0; i < seconds * 5; i++) {
    if (moving) {
      if (i % 5 === 0) drawn = null;
      drawn ??= find(draw(), "docs");
      drawn.handlers.on_mouse_move({}, its);
    }
    docs.reading(its);
  }
}
export const statusOf = (page, name) => {
  const { seen } = host.state.shared["tc.docs"],
    doc = page.docs.doc(key(name));
  return seen[doc.key] === doc.hash ? "read" : "unread";
};
// The pieces of the open doc that are all new, with the blue behind them, and the lines of its TL;DR that are.
export const { dress, lookOf } = await loadMod("../shared/look.js"),
  { fresh: MARK, small: SMALL, pane: FRESH } = lookOf(dress(theme())).marks;
// The words marked as changed, by where they are, from Herdr's own mark: nothing here has a size, so none of ours is up yet.
export const marked = (node) =>
  findAll(node, ({ calls }) => calls?.some(([name]) => name === "highlight_range")).flatMap(({ calls }) =>
    calls
      .filter(([name, [, , color]]) => name === "highlight_range" && [MARK.fill, SMALL.fill].includes(color))
      .map(([, [from, to]]) => [from, to]),
  );
export async function reread(name, was, now) {
  const files = { [name]: was },
    page = await open(files, here),
    { docs, draw, cx } = page;
  docs.height = 900;
  docs.show(key(name), cx);
  pass(31, page);
  files[name] = now;
  await docs.load(cx);
  const scroll = docs.scrolls.get(key(name)),
    measure = (tall = () => 200) => {
      const all = [null, ...docs.doc().blocks];
      all.forEach((_b, i) => docs.heights.set(`${key(name)}|${i}`, tall(i)));
      Object.assign(scroll, { viewport: 400, content: docs.tops(docs.doc()).at(-1) + 96 });
    };
  measure();
  draw();
  draw();
  // Where it is without the time, which "the bar counts..." below checks.
  const bar = () => {
    const drawn = find(draw(), "changes-bar");
    return drawn && text(drawn).replace(/^(\d+ of \d+)\D.*/, "$1");
  };
  const lands = () => docs.heldAt(docs.doc(), docs.held).top;
  return {
    ...page,
    files,
    scroll,
    measure,
    bar,
    lands,
    press: (id) => click(find(draw(), id), cx),
    wheel: () => find(draw(), `scroll-${key(name)}`).handlers.on_scroll_wheel({}, cx),
  };
}
export const LONG = ["# Long", "Top.", "## One", "a", "b", "## Two", "c", "d", "## Three", "e", "f"].join("\n\n");
// What takes a moment, like a card folding away, is over at once: each wait is skipped on the clock too, and `over` draws until it is.
export let skipped = 0;
// An imported name can't be assigned to, so a test moves the clock through this.
export const skip = (ms) => {
  skipped += ms;
};
export const { now } = Date;
Date.now = () => now() + skipped;
export const hurry = (cx) => {
    cx.timer.after = (ms, then) => {
      skipped += ms;
      then(cx);
    };
  },
  over = (draw) => {
    for (let i = 0; i < 4; i++) draw();
  };
// The same a step at a time: `waits` keeps what is due, and `runs` goes through it, drawing as it goes.
export const keeps = (cx) => {
  const waits = [];
  cx.timer.after = (ms, then) =>
    waits.push((cx) => {
      skipped += ms;
      then(cx);
    });
  return waits;
};
export const runs = (waits, draw, cx) => {
  for (let i = 0; waits.length && i < 50; i++) {
    waits.shift()(cx);
    draw();
  }
};
export const button = (tree, page) => find(tree, `page-${page}`);
export const SESSION = { focused: { tab: "tab1", pane: "p1" }, panes: [{ pane: "p1", tab: "tab1", terminal: "t1" }] };
export const two = () =>
  tabbed({ ...DOCS, "pick.md": "# A second pick\n\nText.\n" }, [
    { id: "tab1", name: "Docs", named: true },
    { id: "tab2", name: "Docs", named: true },
  ]);
// The ⋯ at the page's top right.
export const openedIn = (menu, draw) => {
    draw(); // As the page was when the press came.
    menu.open = true;
    const tree = draw();
    menu.open = false;
    return tree;
  },
  inMenu = ({ row, draw }) => openedIn(row.pageMenu, draw);
// Nothing is unread, also a doc dated at noon in a test that runs in the morning.
export const readAll = { "tc.docs": { since: NOW + 86400000, seen: {}, done: {} } };
// Moves a doc's file, or removes it with no `to`.
export const move = (files, from, to) => {
  if (to) files[to] = files[from];
  delete files[from];
};
// A task with three finished docs, one of each kind but the plan, which is two.
export const KINDS_OF = {
  "nav/plan.md":
    "# Menus\n\nVerdict: good, nothing for you: it's live.\n\n**TL;DR**\n\n- **One** menu, not two.\n- It opens on hover.\n- It closes on Esc.\n- It has icons.\n",
  "nav/report-nav.md": "# Report: nav\n\nThe menu is live.\n",
  "stars/stars.md": "# What the stars say\n\nVerdict: good.\n\nMostly type.\n",
};
export const app = (tree, id) => find(tree, `app-${id}`)?.tip ?? null;
// The pointer comes onto the list, or goes.
export const comes = (draw, cx) => {
    host.state.window = { ...host.state.window, active: true };
    find(draw(), "docs-list").handlers.on_mouse_move({}, cx);
  },
  gone = (draw, cx) => find(draw(), "docs-list").handlers.on_hover(false, cx);
// It has been there for a minute, and whatever would have folded has.
export const rested = (waits, draw, cx) => {
  draw();
  runs(waits, draw, cx);
  skipped += 60_000;
  draw();
  runs(waits, draw, cx);
  draw();
};
// A list of older asks, with the pointer over one of them.
export async function waiting(
  files = {
    "old.md": "# Old\n\nVerdict: needs you: pick one.\n",
    "older.md": "# Older\n\nVerdict: needs you: pick two.\n",
  },
) {
  const page = await open(files, here),
    { docs, draw } = page;
  docs.docs.forEach((doc, i) => {
    doc.at = Date.now() - (5 + i) * 86400000;
  });
  askedThen(docs);
  const row = (name) => find(draw(), `doc-${key(name)}`),
    point = (name) => find(row(name), `doc-${key(name)}`).handlers.on_hover(true, page.cx),
    leave = (name) => find(row(name), `doc-${key(name)}`).handlers.on_hover(false, page.cx);
  return {
    ...page,
    row,
    point,
    leave,
    list: () => text(find(draw(), "docs-list")),
  };
}
// Which docs each part of the list has, by their file's letter, in the order they stand.
export const partsOf = (tree) => {
  const all = {};
  let part = null;
  for (const n of findAll(find(tree, "docs-list"), (n) => /^(?:more|card|doc)-/.test(n.elementId ?? ""))) {
    const head = /^more-(?:day:)?([\w ]+)$/.exec(n.elementId)?.[1],
      name = /^(?:card|doc)-.*\/(\w+)\.md$/.exec(n.elementId)?.[1];
    if (head) part = head;
    else if (name && !all[part ?? "cards"]?.includes(name))
      all[part ?? "cards"] = `${all[part ?? "cards"] ?? ""}${name}`;
  }
  return all;
};
export async function pinnable(more = {}) {
  const files = {
      a: "# A\n\nVerdict: needs you: pick one.\n",
      b: "# B\n",
      c: "# C\n",
      d: "# D\n",
      e: "# E\n\nVerdict: needs you: pick two.\n",
    },
    at = { a: 0, b: 1, c: 2, d: 3, e: 9 * 86400000 },
    names = Object.fromEntries(Object.entries(files).map(([name, body]) => [`${name}.md`, body])),
    p = await open(names, { ...here, ...more });
  const dated = () => {
    for (const doc of p.docs.docs) doc.at = new Date().setHours(0, 0, 9, 0) - at[doc.key.at(-4)] * 1000;
    p.docs.doc(key("e.md")) && (p.docs.doc(key("e.md")).at = Date.now() - at.e);
  };
  dated();
  askedThen(p.docs);
  for (const name of ["c.md", "d.md"]) host.state.shared["tc.docs"].seen[key(name)] = p.docs.doc(key(name)).hash;
  const waits = keeps(p.cx);
  return {
    ...p,
    files: names,
    parts: () => partsOf(p.draw()),
    rests: () => rested(waits, p.draw, p.cx),
    // By the pin on its row, with the pointer there.
    press: (name) => {
      p.docs.over = `doc-${key(name)}`;
      click(find(p.draw(), `pin-row-doc-${key(name)}`), p.cx);
      p.docs.over = null;
    },
  };
}
export const WORDY = {
  "long.md": `# Long one\n\nVerdict: good, a needle here\n\n## Needles\n\nOne needle and two **needle**s.\n\n${"filler line\n\n".repeat(40)}\nThe last needle.\n`,
  "other.md": "# Other\n\nNo match.\n",
};
// The doc open with the find bar up and `words` typed in it.
export async function finding(words, files = WORDY) {
  const opened = await open(files),
    { docs, draw, cx } = opened;
  click(find(draw(), `doc-${key("long.md")}`), cx);
  click(find(inMenu(opened), "find-open"), cx);
  docs.search.input.set_value(words);
  docs.search.input.listeners.change({}, cx);
  return opened;
}
export const press = (draw, keystroke, cx) =>
  find(draw(), "docs").handlers.on_key_down({ keystroke, key: keystroke.split("-").at(-1) }, cx);
// A doc whose first text runs from 500 to 700, read from 450 in a view 300 tall, so a third of
// the way down is 550, a quarter into that text.
export async function midway() {
  const files = { "a.md": "# A\n\n![](a.png)\n\nOne.\n\nTwo.\n", "b.md": "# B\n\nText.\n" };
  const { docs, draw, cx } = await open(files, here);
  docs.show(key("a.md"), cx);
  const doc = docs.doc(),
    scroll = docs.scrolls.get(doc.key);
  const measure = (i, height) =>
    find(draw(), `piece-${doc.key}|${i}`).handlers.on_size_change({ width: 900, height }, cx);
  const resize = (width) => find(draw(), "docs").handlers.on_size_change({ width, height: 900 }, cx);
  const anchor = () => {
    const el = find(draw(), "scroll-anchor");
    return el && [style(el, "top"), style(el, "h")];
  };
  [100, 400, 200, 1000].forEach((height, i) => measure(i, height));
  scroll.viewport = 300;
  scroll.y = 450;
  draw();
  docs.pieces.movedAt = 0; // It has held still for a while.
  return { files, docs, draw, cx, doc, scroll, measure, resize, anchor };
}
// The Docs part in the sidebar in a window whose tabs act as Herdr's do, hearing one command at a time.
export async function row(files) {
  const opened = await open(files, {
    props: SIDEBAR,
    focused: SESSION.focused,
    panes: [...SESSION.panes],
    spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1", name: "1" }] }],
  });
  const tabs = host.state.spaces[0].tabs;
  let n = 1;
  const settleTabs = async () => {
    await settle();
    await settle();
    for (const [command, args] of host.ran.splice(0)) {
      if (command === "tab.new") {
        tabs.push({ id: `tab${++n}`, name: args.name, args });
        host.state.panes.push({ pane: `p${n}`, mod: args.mod, tab: `tab${n}` });
      }
      if (command === "tab.close")
        tabs.splice(
          tabs.findIndex((tab) => tab.id === args.id),
          1,
        );
    }
  };
  return {
    ...opened,
    tabs,
    wait: async (name) => {
      host.command(`tc-docs.wait=${PLANS}/${name}`);
      await settleTabs();
    },
    tick: async () => {
      for (const tick of opened.cx.ticks) tick(opened.cx);
      await settleTabs();
    },
  };
}
// Three docs that ask, newest first, with the first one open.
export const TRIO = {
  "one.md":
    "# One\n\nVerdict: needs you: pick one.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n",
  "two.md": "# Two\n\nVerdict: needs you: pick two.\n",
  "three.md": "# Three\n\nVerdict: needs you: pick three.\n",
};
export async function stepping(files = TRIO, more = {}) {
  const p = await open(files, { ...here, ...more });
  p.docs.show(key("one.md"), p.cx);
  const pile = () => {
    if (!p.row.pile.open) p.row.pile.setOpen(true, p.cx);
    return p.docs.bar().pile.rows.map((one) => find(p.draw(), `pile-${one.key}`));
  };
  return {
    ...p,
    // As far from the last press as one that's meant.
    next: () => {
      p.docs.answers.turnedAt = 0;
      return find(p.draw(), "next-ask");
    },
    count: () => {
      const el = find(p.draw(), "pile-button");
      return el && text(el);
    },
    pile,
    names: () => p.docs.open.map((one) => one.slice(one.lastIndexOf("/") + 1)),
    title: () => p.docs.doc().title,
  };
}
// The sessions that asked, as `askers` has them by doc: one that's `gone` has closed since.
export async function asked(askers) {
  const agent = (name, status) => ({
    address: name,
    name,
    state: "live",
    report: { app: "claude-code" },
    cwd: "/w",
    status,
  });
  const p = await stepping(TRIO, {
    terminals: [...Object.entries(askers).map(([, [name, status]]) => agent(name, status)), agent("other", "idle")],
  });
  const answers = host.state.shared["tc.docs.answers"];
  for (const [file, [name]] of Object.entries(askers))
    answers[key(file)] = { ...answers[key(file)], from: { address: name, name } };
  host.state.terminals = host.state.terminals.filter((one) => one.status !== "gone");
  return p;
}
// The row with these docs, a pointer to press and drag with, and a page that does what it's told.
export async function dragged(docs) {
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset({});
  const cx = context(),
    waits = [],
    row = new PageBar(cx),
    pressed = [];
  cx.timer.after = (ms, fn) => {
    const wait = { ms, fn, cancel() {} };
    waits.push(wait);
    return wait;
  };
  let open = docs.map(({ key, ...more }) => ({ key, name: key, path: key, title: key, on: false, ...more }));
  Object.assign(row, { width: 1600, room: 1500, pane: "p" });
  const first = (all) => [...all.filter((doc) => doc.kept), ...all.filter((doc) => !doc.kept)];
  row.press = (does) => {
    pressed.push(does);
    const [, how, rest] = /^(\w+)=(.+)$/.exec(does),
      [key, next] = rest.split("//"),
      doc = open.find((one) => one.key === key);
    if (how === "pin") open = open.map((one) => (one === doc ? { ...one, kept: !one.kept } : one));
    if (how === "place") {
      const others = open.filter((one) => one !== doc),
        at = others.findIndex((one) => one.key === next);
      others.splice(at < 0 ? others.length : at, 0, doc);
      open = others;
    }
    open = first(open);
  };
  const draw = () => row.docs(row.motion.on(theme(), cx), open, cx),
    at = (x, y = 14) => ({ position: { x, y }, local_position: { x, y }, pressed_button: "left", click_count: 1 }),
    room = () => draw().handlers;
  const r = {
    row,
    cx,
    waits,
    pressed,
    draw,
    // How far the tab `key` starts from the first, and how far the one after it is from it.
    from: (key) => (draw(), row.stood.slice(0, row.stood.indexOf(key)).reduce((sum, one) => sum + r.takes(one), 0)),
    takes: (key) => style(find(draw(), `tab-${key}`), "w") + 4,
    page: () => open.map(({ key }) => key),
    names: () => (draw(), row.stood),
    down: (key, x) => find(draw(), `tab-${key}`).handlers["on_mouse_down left"](at(x), cx),
    move: (x, y) => room().on_window_mouse_move(at(x, y), cx),
    drop: () => {
      room()["on_window_mouse_up left"](at(0), cx);
      draw(); // As it asks for.
    },
    open: (key) => {
      open = open.map((doc) => ({ ...doc, on: doc.key === key }));
    },
    close: (key) => {
      open = open.filter((doc) => doc.key !== key);
    },
    lifted: () => find(draw(), "tab-lifted"),
    settle: () => {
      for (const { fn } of waits.splice(0)) fn(cx);
    },
  };
  return r;
}
// The row in `room`, with how wide each of its tabs is.
export const bar = async (docs, room = 1500) => {
  const r = await dragged(docs);
  r.row.room = room;
  r.tab = (key) => find(r.draw(), `tab-${key}`);
  r.wide = () => r.row.stood.map((key) => style(r.tab(key), "w"));
  return r;
};
// Gives the page the commands asked of Herdr for it, as Herdr does.
export async function passOn() {
  for (const [command] of host.ran.splice(0))
    if (command.startsWith("tc-docs.")) {
      host.command(command);
      await settle();
    }
}
// Two tabs of the page, both open at once in a window whose tabs act as Herdr's do: only the shown one draws.
export async function tabbed(files, tabs) {
  const opened = await open(files, {
    spaces: [{ id: "s1", active: true, tabs }],
    panes: tabs.map((tab, i) => ({ pane: `p${i + 1}`, mod: "tc-docs", name: "Docs", tab: tab.id })),
    focused: { tab: tabs[0].id, pane: "p1" },
  });
  const Docs = (await docsMod()).default,
    pages = tabs.map(() => {
      const page = new Docs(),
        cx = context();
      page.asked = true;
      cx.notify = () => {
        page.asked = true;
      };
      page.init(null, cx);
      page.width = 1400;
      return { page, cx };
    });
  await settle();
  const names = () => tabs.map((tab) => tab.name);
  return {
    ...opened,
    tabs,
    names,
    pages,
    tick: (n = 1) => {
      for (; n; n--)
        pages.forEach(({ page, cx }, i) => {
          if (page.asked && host.state.focused.tab === tabs[i]?.id) {
            page.asked = false;
            page.render(cx);
          }
          page.findOwnPane(cx);
          for (const [command, args] of host.ran.splice(0))
            if (command === "tab.rename") {
              const tab = tabs.find((one) => one.id === args.id);
              tab.name = args.name;
              tab.named = true;
            }
        });
      return names();
    },
    front: (i) => {
      host.state.focused = { tab: tabs[i].id, pane: `p${i + 1}` };
      pages[i].page.asked = true;
    },
  };
}
// The old way round: heard in the draw, and done right after it.
export function pressed(page, cx) {
  const { after } = cx.timer,
    soon = [];
  cx.timer.after = (ms, fn) => {
    if (!ms) soon.push(fn);
  };
  try {
    page.render(cx);
    soon.splice(0).forEach((fn) => fn(cx));
    return page.render(cx);
  } finally {
    cx.timer.after = after;
  }
}
// A day of docs, d1 to d12, where d3 and d6 ask something. `said` is what the notices said.
export async function day(more = {}) {
  const files = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `d${i + 1}.md`,
        i === 2 || i === 5
          ? `# Doc ${i + 1}\n\nVerdict: needs you: pick.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n`
          : `# Doc ${i + 1}\n\nWords.\n\n[on](d${i + 2}.md)\n`,
      ]),
    ),
    said = [],
    p = await open(files, { ...here, notify: (note) => said.push(note), ...more });
  let at = Date.now();
  const real = Date.now;
  return {
    ...p,
    bar: p.row,
    files,
    said,
    // Each a minute after the last, as nobody reads two docs in one millisecond.
    read: (...all) => {
      for (const n of all) {
        at += 60000;
        Date.now = () => at;
        try {
          p.docs.show(key(`d${n}.md`), p.cx);
        } finally {
          Date.now = real;
        }
      }
    },
    row: () => p.docs.open.map((one) => Number(/d(\d+)\.md$/.exec(one)[1])),
    closed: () => p.docs.bar().closed.map(({ title }) => Number(title.slice(4))),
  };
}
export const viewsIn = (el) => (el ? findAll(el, (n) => n.kind === "text_view") : []),
  pick = (view, words, cx, from = 0) =>
    view.handlers.on_selection_change(
      { text: words, range: { start: from, end: from + words.length }, position: { x: 200, y: 300 } },
      cx,
    );
