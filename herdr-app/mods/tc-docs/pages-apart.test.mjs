// Several of our pages up at once in one tab. Herdr here is a stand-in that really splits, swaps and closes panes, and like the real
// one it lists a new pane only after the call that made it, every page on screen hears each command, and the strip over a page in a
// split is drawn right before it. One alone in its tab has none.
import test from "node:test";
import assert from "node:assert/strict";
import { findAll, host, loadMod, nested } from "../../test/fake-host.mjs";

import { tempFolder } from "../../test/temp-folder.mjs";

const FOLDER = "/fake/home/.claude/plans",
  FILES = { "one.md": "# One\n\nText.\n", "two.md": "# Two\n\nText.\n", "three.md": "# Three\n\nText.\n" },
  key = (name) => `~/.claude/plans/${name}`;
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((done) => setImmediate(done));
};

// A window with one tab, `panes` in it. Each page of ours in there is really run.
async function desk(panes = [{ pane: "k", tab: "t", terminal: "session" }], { opens = "below", shared = {} } = {}) {
  host.reset({
    appHome: tempFolder("apart-"),
    window: { platform: "macos", visible: true },
    spaces: [{ id: "s", active: true, tabs: [{ id: "t", name: "Docs", named: true }] }],
    panes,
    focused: { tab: "t", pane: panes[0].pane },
    shared: { "tc.docs.opens-in": opens, ...shared },
    exec: async () => ({
      code: 0,
      stdout: Object.entries(FILES)
        .map(([name, body], i) => `${Math.floor(Date.now() / 1000) - i} ${body.length} ${FOLDER}/${name}`)
        .join("\n"),
      stderr: "",
    }),
    readTextFile: async (path) => FILES[path.slice(FOLDER.length + 1)] ?? null,
  });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    open = await loadMod("../shared/open-page.js"),
    pages = await loadMod("../shared/pages.js");
  const { state } = host,
    up = new Map(), // Each page that runs, by its pane.
    coming = [];
  let made = 0;
  const front = (pane) => {
    state.focused = { tab: state.panes.find((p) => p.pane === pane).tab, pane };
  };
  // Herdr lists a tab's panes from the left and the top. A page's size is all it's told of how the two lie.
  const ways = new Map(), // The way each tab was split last, "right" or "down".
    TALL = { width: 500, height: 820 },
    LOW = { width: 1000, height: 400 };
  const sized = () => {
    for (const [pane, { page }] of up) {
      const { tab } = state.panes.find((p) => p.pane === pane) ?? {};
      if (state.panes.filter((p) => p.tab === tab).length === 2)
        Object.assign(page, ways.get(tab) === "right" ? TALL : LOW);
    }
  };
  // One pane let go on a side of another, or on its middle with none, as with the pointer.
  const drag = (pane, target, side = null) => {
    if (!side) {
      does["pane.swap"]({ pane, target });
      return;
    }
    const moved = state.panes.find((p) => p.pane === pane),
      others = state.panes.filter((p) => p !== moved),
      at = others.findIndex((p) => p.pane === target);
    state.panes = others.toSpliced(side === "right" || side === "bottom" ? at + 1 : at, 0, moved);
    ways.set(moved.tab, side === "right" || side === "left" ? "right" : "down");
    sized();
  };
  const does = {
    "pane.split": ({ mod, pane: by, direction }) => {
      const pane = `new${++made}`,
        { tab } = state.panes.find((p) => p.pane === by);
      coming.push({ pane, mod, tab, name: "", by });
      ways.set(tab, direction);
      state.focused = { tab: "t", pane };
    },
    "pane.swap": ({ pane = state.focused.pane, target }) => {
      const [a, b] = [pane, target].map((id) => state.panes.findIndex((p) => p.pane === id));
      if (a >= 0 && b >= 0) state.panes = state.panes.with(a, state.panes[b]).with(b, state.panes[a]);
      const one = coming.find((p) => p.pane === pane);
      if (one?.by === target) one.before = true;
    },
    "tab.new": ({ mod, name }) => {
      const pane = `new${++made}`,
        tab = `tab${made}`;
      state.spaces[0].tabs.push({ id: tab, name, named: true });
      coming.push({ pane, mod, tab, name: "" });
      state.focused = { tab, pane };
    },
    "tab.select": ({ id }) => front(state.panes.find((p) => p.tab === id).pane),
    "tab.close": ({ id }) => {
      state.panes = state.panes.filter((p) => p.tab !== id);
      state.spaces[0].tabs = state.spaces[0].tabs.filter((tab) => tab.id !== id);
    },
    "tab.rename": ({ id, name }) => {
      state.spaces[0].tabs.find((tab) => tab.id === id).name = name;
    },
    "pane.focus": ({ pane }) => front(pane),
    "pane.close": ({ pane }) => {
      state.panes = state.panes.filter((p) => p.pane !== pane);
      if (state.focused.pane === pane && state.panes.length) front(state.panes[0].pane);
    },
  };
  host.refuse = (command, args) => {
    does[command]?.(args);
    const heard = /^tc-docs\.(.+)$/.exec(command)?.[1];
    if (heard)
      for (const [pane, { page, cx }] of up)
        if (state.panes.find((p) => p.pane === pane)?.tab === state.focused.tab) page.obey(heard, cx);
    return false;
  };
  const start = (pane) => {
    const page = new Docs(),
      soon = [],
      cx = {
        bind_keys() {},
        new: (View, props) => nested(View, props, cx),
        timer: { every() {}, after: (ms, fn) => ms || soon.push(fn) },
        notify() {},
        stop_propagation() {},
        open_url() {},
        write_to_clipboard() {},
        focus_handle: () => ({ focus() {}, is_focused: () => state.focused.pane === pane }),
        theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
        sleep: () => new Promise((done) => setImmediate(done)),
        spawn: (fn) => {
          fn(cx);
        },
      };
    page.init(null, cx);
    Object.assign(page, { width: 1000, height: 700 }); // Shorter than the window, so nothing says it lies beside anything.
    const draw = () => {
      const { tab } = state.panes.find((p) => p.pane === pane);
      if (state.panes.filter((p) => p.tab === tab).length > 1) pages.stripDrawn(pane);
      page.render(cx);
      for (const fn of soon.splice(0)) fn(cx);
    };
    up.set(pane, { page, cx, draw });
  };
  // What a second or two bring: new panes are listed, their pages start, and each page on screen is drawn and looks round.
  const later = async () => {
    for (const { by, before, ...one } of coming.splice(0)) {
      const at = state.panes.findIndex((p) => p.pane === by);
      state.panes = state.panes.toSpliced(at < 0 ? state.panes.length : at + (before ? 0 : 1), 0, one);
    }
    for (const pane of up.keys()) if (!state.panes.some((p) => p.pane === pane)) up.delete(pane);
    for (const { pane, mod } of state.panes) if (mod === "tc-docs" && !up.has(pane)) start(pane);
    sized();
    await settle();
    for (let i = 0; i < 4; i++)
      for (const [pane, { page, cx, draw }] of up)
        if (state.panes.find((p) => p.pane === pane)?.tab === state.focused.tab) {
          draw();
          page.sayBar(); // Herdr does once nothing moves anymore, which here depended on how fast the computer was.
          page.takeHandoff(cx);
          page.findOwnPane(cx);
          page.sayShown();
          page.seePlace();
        }
  };
  await later();
  return {
    ...open,
    ...pages,
    state,
    later,
    page: (pane) => up.get(pane).page,
    cx: (pane) => up.get(pane).cx,
    front,
    drag,
    // What each page on screen shows, by its pane.
    shows: () => Object.fromEntries([...up].map(([pane, { page }]) => [pane, page.doc()?.title ?? page.pageId()])),
    // Herdr starts again: the panes, what each was made with and the shared state are still there.
    restart: async () => {
      up.clear();
      await later();
    },
  };
}
test.afterEach(() => {
  host.refuse = null;
});

// Home to the left of a session, and Docs under Home.
async function three() {
  const it = await desk();
  it.openAt("home", "left");
  await it.later();
  it.front("new1");
  it.openAt("docs", "below");
  await it.later();
  return it;
}

test("Home and Docs stand beside a session, and each press goes to the page that's up for it, or else turns the one used last", async () => {
  const it = await three();
  assert.deepEqual(it.shows(), { new1: "home", new2: "docs" });
  assert.deepEqual([it.placeOf("new1"), it.placeOf("new2")], ["left", "below"]);
  it.front("k");
  it.openDoc(`${FOLDER}/one.md`);
  await it.later();
  assert.deepEqual(it.shows(), { new1: "home", new2: "One" }, "a doc goes to Docs");
  assert.equal(it.state.focused.pane, "k", "and the session keeps the keyboard");
  it.openPage("home");
  await it.later();
  assert.deepEqual(it.shows(), { new1: "home", new2: "One" });
  it.openPage("agents");
  await it.later();
  assert.deepEqual(it.shows(), { new1: "agents", new2: "One" }, "Home was used last");
  it.front("new2");
  it.openPage("activity");
  await it.later();
  assert.deepEqual(it.shows(), { new1: "agents", new2: "activity" }, "and now Docs was");
});

test("the same with no session in the tab, and with all five up", async () => {
  const it = await three();
  it.front("k");
  host.refuse("pane.close", { pane: "k" });
  await it.later();
  assert.deepEqual(it.shows(), { new1: "home", new2: "docs" }, "the last session closed leaves both");
  assert.equal(it.state.spaces[0].tabs[0].name, "Home", "the tab goes by the first of them");
  for (const [page, place] of [
    ["agents", "beside"],
    ["activity", "above"],
    ["analytics", "below"],
  ]) {
    it.openAt(page, place);
    await it.later();
  }
  const all = { new1: "home", new2: "docs", new3: "agents", new4: "activity", new5: "analytics" };
  assert.deepEqual(it.shows(), all);
  for (const { id } of it.PAGES) {
    it.openPage(id);
    await it.later();
  }
  assert.deepEqual(it.shows(), all, "each has its own");
  it.closeHalf("new3");
  await it.later();
  assert.deepEqual(it.shows(), { new1: "home", new2: "docs", new4: "activity", new5: "analytics" });
});

test("a command goes to the page its row is over, or the one that can do it, and never to both", async () => {
  const it = await three(),
    run = (await import("herdr")).run;
  it.openDoc(`${FOLDER}/one.md`);
  await it.later();
  it.front("new1");
  run("tc-docs.to=new2 press=back");
  assert.deepEqual(it.shows(), { new1: "home", new2: "docs" });
  run("tc-docs.to=new2 press=page=home");
  await it.later();
  assert.deepEqual(it.shows(), { new1: "home", new2: "docs" }, "Home is up beside it already, so it's gone to there");
  assert.equal(it.state.focused.pane, "new1");
  run("tc-docs.page=activity");
  assert.deepEqual(it.shows(), { new1: "activity", new2: "docs" }, "with none up, the one you're in");
});

test("Back and Forward pass over a page that's up beside this one", async () => {
  const it = await desk([{ pane: "a", tab: "t", mod: "tc-docs", name: "" }]),
    page = it.page("a"),
    cx = it.cx("a");
  for (const to of ["home", "activity", key("one.md")]) page.show(to, cx);
  assert.equal(page.past[page.ahead("back")], "activity");
  it.openAt("activity", "below"); // Activity isn't up: Docs is, and it's in Docs' history.
  await it.later();
  assert.deepEqual(it.shows(), { a: "One", new1: "activity" });
  page.go("back", cx);
  assert.deepEqual(it.shows(), { a: "home", new1: "activity" });
});

test("a page that moves keeps its doc, its place and where Back goes, and takes over no other page", async () => {
  const it = await three(),
    page = it.page("new2"),
    cx = it.cx("new2");
  for (const to of [key("one.md"), key("two.md")]) page.show(to, cx);
  page.takes({ path: `${FOLDER}/three.md` }, cx);
  assert.equal(page.doc().title, "Three");
  const { past } = page;
  it.front("k");
  it.openAt("docs", "above");
  await it.later();
  assert.deepEqual(it.shows(), { new1: "home", new3: "Three" });
  assert.deepEqual(it.page("new3").past, past);
  assert.equal(it.placeOf("new3"), "above");
  assert.equal(it.noteOn("new3").beside, "k");
});

test("to the other side of the same pane they trade places, so neither ends up smaller", async () => {
  const it = await three(),
    page = it.page("new2"),
    order = () => it.state.panes.map((p) => p.pane),
    was = order(),
    { beside } = it.noteOn("new2");
  const across = { above: "below", below: "above" }[it.placeOf("new2")];
  it.page("new2").move(across);
  await it.later();
  assert.equal(it.page("new2"), page, "it's still the same page");
  assert.equal(it.placeOf("new2"), across);
  assert.equal(it.noteOn("new2").beside, beside);
  const now = order();
  assert.deepEqual([now.indexOf("new2"), now.indexOf(beside)], [was.indexOf(beside), was.indexOf("new2")]);
  Object.assign(page, { width: 1000, height: 400 });
  page.move(across);
  assert.deepEqual(order(), now, "and to where it is already is nowhere");
});

test("a page alone in its tab, with no strip over it, knows its pane by its second draw, and never takes another tab's", async () => {
  const it = await desk([{ pane: "home", tab: "t", mod: "tc-docs" }]),
    { default: Docs } = await loadMod("tc-docs/main.js"),
    soon = [],
    cx = Object.assign(Object.create(it.cx("home")), { timer: { every() {}, after: (ms, fn) => ms || soon.push(fn) } }),
    fresh = new Docs(),
    draw = () => {
      fresh.render(cx);
      for (const fn of soon.splice(0)) fn(cx);
    };
  fresh.init(null, cx);
  // Drawn a moment before its own tab counts as the shown one.
  draw();
  it.state.panes = [...it.state.panes, { pane: "new", tab: "u", mod: "tc-docs" }];
  it.state.spaces[0].tabs.push({ id: "u", name: "Docs", named: true });
  it.state.focused = { tab: "u", pane: "new" };
  draw();
  assert.equal(fresh.me, null, "the tab changed since it asked, so it asks again");
  draw();
  assert.equal(fresh.me, "new");
});

test("a page moved into another tab has the row that tab gives it, and its own again once it's back in one alone", async () => {
  const it = await desk([{ pane: "home", tab: "t", mod: "tc-docs" }]),
    { default: Docs } = await loadMod("tc-docs/main.js"),
    soon = [],
    cx = Object.assign(Object.create(it.cx("home")), { timer: { every() {}, after: (ms, fn) => ms || soon.push(fn) } }),
    page = new Docs(),
    ownRow = () => {
      let has = false;
      for (let i = 0; i < 3; i++) {
        has = findAll(page.render(cx), (n) => n === page.topRow || n.view === page.topRow).length > 0;
        for (const fn of soon.splice(0)) fn(cx);
      }
      return has;
    },
    goes = (tab, ...beside) => {
      it.state.spaces[0].tabs = [{ id: tab, name: "x", active: true }];
      it.state.panes = [{ pane: "home", tab, mod: "tc-docs" }, ...beside];
      it.state.focused = { tab, pane: "home" };
    };
  page.init(null, cx);
  assert.equal(ownRow(), true);
  goes("u", { pane: "k", tab: "u", terminal: "session" });
  assert.equal(ownRow(), false);
  goes("v");
  assert.equal(ownRow(), true);
});

test("a restart brings each page back where it was, on what it had, and a tab from before opens as it was", async () => {
  const it = await three();
  it.openDoc(`${FOLDER}/two.md`);
  await it.later();
  await it.restart();
  assert.deepEqual(it.shows(), { new1: "home", new2: "Two" });
  assert.deepEqual([it.placeOf("new1"), it.placeOf("new2")], ["left", "below"], "and where each one is");

  const was = await desk(
    [
      { pane: "k", tab: "t", terminal: "session" },
      { pane: "old", tab: "t", mod: "tc-docs", name: "" },
    ],
    { shared: { "tc.docs.shows": { t: "agents" } } },
  );
  assert.deepEqual(was.shows(), { old: "agents" });
});

test("a page goes on in the tab it's already up in, or to its own tab and back beside the session", async () => {
  const it = await three();
  it.front("k");
  it.openAt("home", "tab");
  await it.later();
  const [tab] = it.state.spaces[0].tabs.filter((one) => one.name === "Home" && one.id !== "t");
  assert.ok(tab, "Home has a tab of its own");
  assert.equal(it.state.panes.filter((p) => p.tab === "t").length, 2, "and left the other one");
  const [home] = it.pagesIn(tab.id);
  it.page(home).move("left");
  await it.later();
  assert.ok(!it.state.spaces[0].tabs.includes(tab), "back beside the session, its tab closes");
  assert.deepEqual(Object.values(it.shows()).toSorted(), ["docs", "home"]);
  const now = it.pageAt("home", "t");
  assert.deepEqual([it.placeOf(now), it.noteOn(now).beside], ["left", "k"]);
});

test("a command from no press, like a session's, doesn't change which page you used last", async () => {
  const it = await three(),
    { run } = await import("herdr");
  it.front("new1");
  it.openPage("home");
  it.front("k");
  run(`tc-docs.wait=${FOLDER}/one.md from session`);
  assert.equal(it.shownPage(), "home");
  run("tc-docs.to=new2 press=back");
  assert.equal(it.shownPage(), "docs", "a press on a page's own row does");
});

test("a session's tab keeps the name you gave it, also one of ours, and a page's own tab is still the page's to name", async () => {
  const it = await desk();
  Object.assign(it.state.spaces[0].tabs[0], { name: "Agents", named: true });
  it.openAt("home", "below");
  await it.later();
  assert.equal(it.state.spaces[0].tabs[0].name, "Agents");
  it.openAt("activity", "tab");
  await it.later();
  const { tab } = it.state.focused,
    name = () => it.state.spaces[0].tabs.find((one) => one.id === tab).name;
  it.state.panes = [...it.state.panes, { pane: "new-k", tab, terminal: "other" }];
  it.openPage("agents");
  for (let i = 0; i < 5; i++) await it.later(); // Once you stay there.
  assert.equal(name(), "Agents", "with a terminal put beside it too");
});

test("a page moved from its own menu leaves the keyboard with the session, and so does one opened from Files", async () => {
  const it = await desk([
    { pane: "k", tab: "t", terminal: "session" },
    { pane: "f", tab: "t", mod: "tc-files" },
  ]);
  it.front("f");
  it.openAt("home", "below");
  assert.equal(it.state.focused.pane, "f");
  await it.later();
  it.front("k");
  it.openAt("docs", "below");
  await it.later();
  it.front("new2");
  it.page("new2").move("left");
  assert.equal(it.state.focused.pane, "k");
});

test("a page in its own tab goes back beside a session, not beside the page it was opened from", async () => {
  const it = await desk();
  it.openAt("home", "tab");
  await it.later();
  it.openAt("docs", "tab");
  await it.later();
  const { pane } = it.state.focused;
  assert.equal(it.pageIn(pane), "docs");
  it.page(pane).move("below");
  await it.later();
  assert.deepEqual(it.pagesIn("t").map(it.pageIn), ["docs"]);
});

test("a page's own tab goes back beside the session it was opened from, also from a page under it or from another's tab", async () => {
  const it = await desk([
    { pane: "k1", tab: "t1", terminal: "one" },
    { pane: "k", tab: "t", terminal: "session" },
  ]);
  it.state.spaces[0].tabs.unshift({ id: "t1", name: "one", named: true });
  it.front("k");
  it.openAt("docs", "below");
  await it.later();
  const [docs] = it.pagesIn("t"),
    goesBack = (page) => it.noteOn(page).beside;
  it.front(docs);
  it.openAt("home", "tab");
  await it.later();
  const home = it.state.focused.pane;
  assert.equal(goesBack(home), "k", "from Docs under the second session");
  it.openPageTab("activity");
  await it.later();
  const { pane: log } = it.state.focused;
  assert.equal(goesBack(log), "k", "from Home's own tab");
  it.openPageTab("home");
  await it.later();
  assert.deepEqual([it.state.focused.pane, goesBack(home)], [home, "k"], "and going to one that's there keeps its own");
});

test("each Docs is on its own doc after a restart, and one that takes over another's keeps where its Back goes", async () => {
  const it = await three(),
    { run } = await import("herdr");
  it.openDoc(`${FOLDER}/one.md`);
  await it.later();
  it.front("k");
  host.refuse("tab.new", { mod: "tc-docs", name: "Docs" });
  await it.later();
  const { pane: other, tab } = it.state.focused;
  it.openDoc(`${FOLDER}/two.md`);
  await it.later();
  await it.restart();
  assert.equal(it.shows()[other], "Two");
  run("tab.select", { id: "t" });
  await it.later();
  assert.equal(it.shows().new2, "One");
  run("tab.select", { id: tab });
  await it.later();
  const { past } = it.page("new2");
  it.page(other).move("below");
  await it.later();
  assert.equal(it.shows().new2, "Two");
  assert.ok(it.page("new2").past.length >= past.length);
});

test("what Herdr refuses to make leaves nothing for the next page to take", async () => {
  const it = await desk(),
    { refuse } = host;
  host.refuse = (command) => command === "pane.split";
  assert.throws(() => it.openAt("home", "below"));
  host.refuse = refuse;
  it.openAt("agents", "below");
  await it.later();
  assert.deepEqual(Object.values(it.shows()), ["agents"]);
  host.refuse = (command) => command === "tab.new";
  assert.throws(() => it.openAt("home", "tab"));
  host.refuse = refuse;
  it.openAt("activity", "tab");
  await it.later();
  assert.deepEqual(Object.values(it.shows()), ["agents", "activity"], "nor for the next tab");
});

test("once what a page was put beside has closed, it's on its side of the one that's left", async () => {
  const it = await three();
  host.refuse("pane.close", { pane: "k" });
  await it.later();
  assert.deepEqual([it.placeOf("new1"), it.placeOf("new2")], ["above", "below"], "Docs was opened under Home");
});

test("the × closes a page while another one sends, and what was being typed goes on only in the page it was typed in", async () => {
  const it = await three(),
    { closeHalf } = it,
    { setShared } = await import("herdr");
  setShared("tc.docs.answers", { "~/docs/one.md": { sendId: "page-1-0.5@new2", sending: Date.now() } });
  const { pageSending } = await loadMod("../shared/doc-answers.js");
  assert.deepEqual([pageSending(), pageSending("new2"), pageSending("new1")], [true, true, false]);
  closeHalf("new2");
  assert.ok(it.state.panes.some((p) => p.pane === "new2"));
  const waits = {
    "~/docs/one.md": {
      sendId: "page-1-0.5@new2",
      sending: Date.now(),
      next: { "page-1-0@": { at: Date.now(), goes: {} } },
    },
  };
  setShared("tc.docs.answers", waits);
  assert.equal(pageSending("new1"), true, "one of nobody it knows can be anyone's");
  setShared("tc.docs.answers", { "~/docs/one.md": { ...waits["~/docs/one.md"], next: null } });
  closeHalf("new1");
  assert.ok(!it.state.panes.some((p) => p.pane === "new1"));
  setShared("tc.docs.answers", {});

  const both = await three(),
    typed = { left: { pane: "new2", by: 0, at: Date.now() }, turn: 1, was: {} };
  both.page("new1").wasTyping = typed;
  both.page("new1").typeOn(both.cx("new1"));
  assert.equal(both.page("new1").wasTyping, null);
  assert.equal(both.shows().new1, "home");
});

// Herdr takes up to half a second to see what the helper wrote, and until then it takes back what's done to a tab. The page asks for the
// helper and the strip over it has the ×, and each of those panels has its own copy of the code.
test("the drag handle goes once the page has settled, and the strip's × and a move wait for Herdr to have seen that", async () => {
  const pane = { pane: "p1", mod: "tc-docs", tab: "t", movable: true },
    runs = [],
    closed = () => host.ran.filter(([name]) => name === "pane.close").length;
  host.reset({
    window: { platform: "macos", visible: true },
    spaces: [{ id: "s", active: true, tabs: [{ id: "t", name: "Docs", named: true }] }],
    panes: [{ pane: "k", tab: "t", terminal: "session" }, pane],
    focused: { tab: "t", pane: "k" },
    exec: (_program, args) => new Promise((done) => runs.push({ args, done })),
  });
  const page = await loadMod("../shared/open-page.js"),
    strip = await loadMod("../shared/open-page.js");
  assert.notEqual(page.closeHalf, strip.closeHalf);
  const tick = (now) => {
      page.finishWaiting(now);
      page.dropHandles(now);
    },
    // Another page, whose helper has started at `at`.
    opens = (name, at) => {
      Object.assign(pane, { pane: name, movable: true });
      tick(at - 2000);
      tick(at);
    };
  tick(10_000);
  tick(11_000);
  assert.equal(runs.length, 0, "it was only just opened");
  tick(12_000);
  assert.deepEqual(
    runs.map(({ args }) => args.at(-1)),
    ["p1"],
  );
  strip.closeHalf("p1");
  assert.equal(closed(), 0, "the helper is at it");
  runs[0].done({ code: 0, stdout: "", stderr: "" });
  await settle();
  tick(12_200);
  assert.equal(closed(), 0, "Herdr hasn't seen it");
  pane.movable = false;
  tick(12_400);
  tick(12_600);
  assert.equal(closed(), 1);

  // A page that moves waits too, and goes then with what it shows by then.
  opens("p2", 22_000);
  const moved = [];
  assert.equal(
    page.waitsForHerdr("p2", () => moved.push("p2")),
    true,
  );
  runs[1].done({ code: 1, stdout: "", stderr: "hc ended" });
  await settle();
  tick(22_200);
  assert.deepEqual(moved, [], "one that failed can have written for some");
  tick(23_800);
  assert.deepEqual([moved, closed()], [["p2"], 1]);
  assert.equal(
    page.waitsForHerdr("p2", () => {}),
    false,
  );

  // It never waits for long: not where Herdr doesn't say it saw, nor where the helper hangs.
  opens("p3", 32_000);
  strip.closeHalf("p3");
  runs[2].done({ code: 0, stdout: "", stderr: "" });
  await settle();
  tick(32_200);
  assert.equal(closed(), 1);
  tick(34_000);
  assert.equal(closed(), 2);
  opens("p4", 42_000);
  strip.closeHalf("p4");
  tick(42_200);
  tick(44_000);
  assert.equal(closed(), 2);
  tick(45_300);
  assert.equal(closed(), 3);

  // One that's been up for long waits for another's helper too, and one that went meanwhile is left alone.
  opens("p5", 52_000);
  host.state.panes.push({ pane: "old", mod: "tc-docs", tab: "t", movable: false });
  strip.closeHalf("old");
  strip.closeHalf("p5");
  assert.equal(closed(), 3);
  host.state.panes = host.state.panes.filter((one) => one !== pane);
  tick(52_200);
  tick(56_000);
  assert.deepEqual(host.ran.filter(([name]) => name === "pane.close").slice(3), [["pane.close", { pane: "old" }]]);
  assert.deepEqual(
    Object.values(globalThis.tcHandles).map(({ size }) => size),
    [0, 0, 0, 0],
  );
});

test("the menu names the pane a page really goes next to: the one you're in, or its own neighbour from the page itself", async () => {
  const it = await three(),
    { besideWhat } = it;
  for (const at of ["k", "new1", "new2"]) {
    it.front(at);
    const by = besideWhat("docs").pane;
    assert.equal(by, at === "new2" ? it.noteOn("new2").beside : at);
  }
  it.front("k");
  const by = besideWhat("docs").pane;
  it.openAt("docs", "above");
  await it.later();
  assert.equal(it.noteOn(it.pageAt("docs", "t")).beside, by);
});

test("Find, Forward and the Inbox's ways in go to one page, with two up", async () => {
  const it = await three(),
    { run } = await import("herdr");
  it.openDoc(`${FOLDER}/one.md`);
  await it.later();
  it.front("new1");
  run("tc-docs.find");
  assert.deepEqual([it.page("new1").search.open, it.page("new2").search.open], [false, true], "Find is for the doc");
  run("tc-docs.to=new2 press=back");
  run("tc-docs.to=new2 press=forward");
  assert.deepEqual(it.shows(), { new1: "home", new2: "One" });
  it.front("k");
  it.openPage("home");
  it.openActivity();
  await it.later();
  assert.deepEqual(it.shows(), { new1: "activity", new2: "One" }, "the log takes the page used last");
  it.openDoc(`${FOLDER}/two.md`, 1);
  await it.later();
  assert.deepEqual(it.shows(), { new1: "activity", new2: "Two" }, "and a question goes to Docs");
});

test("a page that moves keeps a half-typed note, and one that's sending stays where it is", async () => {
  const it = await three(),
    page = it.page("new2");
  it.openDoc(`${FOLDER}/one.md`);
  await it.later();
  const kept = [];
  page.answers.keepsNow = () => kept.push(page.doc().title);
  page.answers.busy = 1;
  page.move("above");
  assert.equal(it.page("new2"), page);
  assert.equal(it.placeOf("new2"), "below");
  page.answers.busy = 0;
  it.front("k");
  page.move("left");
  assert.deepEqual(kept, ["One"], "it's written down before the page goes");
  await it.later();
  assert.deepEqual(it.shows(), { new1: "home", new3: "One" });
});

const order = (it) => it.state.panes.map((p) => p.pane);
// Panes side by side, as a page tells by its own shape.
const tall = (it, ...pages) =>
  pages.forEach((pane) => {
    Object.assign(it.page(pane), { width: 400, height: 1000 });
    it.page(pane).sayBar();
  });

test("a page from before goes by the side kept for its tab then, and trades places too", async () => {
  const it = await desk(
    [
      { pane: "k", tab: "t", terminal: "session" },
      { pane: "old", tab: "t", mod: "tc-docs", name: "" },
    ],
    { shared: { "tc.docs.shows": { t: "home" }, "tc.docs.placed": { t: { place: "beside", session: "k" } } } },
  );
  const page = it.page("old");
  tall(it, "old");
  assert.equal(it.placeOf("old"), "beside");
  it.front("k");
  page.move("beside");
  assert.deepEqual(order(it), ["k", "old"], "it's there already");
  page.move("left");
  assert.deepEqual(order(it), ["old", "k"]);
  assert.deepEqual([it.placeOf("old"), it.noteOn("old").beside], ["left", "k"]);
});

test("a side nobody noted is known too: with a terminal split off to its right, a page is on the left and goes where you say", async () => {
  const it = await desk();
  it.openAt("docs", "tab");
  await it.later();
  const { pane, tab } = it.state.focused,
    now = () => it.state.panes.filter((p) => p.tab === tab).map((p) => p.pane);
  it.state.panes = [...it.state.panes, { pane: "k2", tab, terminal: "two" }];
  tall(it, pane);
  it.page(pane).sayBar();
  assert.equal(it.placeOf(pane), "left");
  it.page(pane).move("left");
  assert.deepEqual(now(), [pane, "k2"], "it's there already");
  it.page(pane).move("beside");
  assert.deepEqual(now(), ["k2", pane]);
  assert.deepEqual([it.placeOf(pane), it.noteOn(pane).beside], ["beside", "k2"]);
});

test("what a page was put beside has closed and another came, so its side is of that one", async () => {
  const it = await desk();
  it.openAt("docs", "beside");
  await it.later();
  host.refuse("pane.close", { pane: "k" });
  it.state.panes = [...it.state.panes, { pane: "k2", tab: "t", terminal: "two" }];
  tall(it, "new1");
  it.page("new1").sayBar();
  it.front("new1");
  assert.equal(it.placeOf("new1"), "left");
  it.page("new1").move("beside");
  await it.later();
  assert.deepEqual([it.placeOf("new1"), it.noteOn("new1").beside], ["beside", "k2"]);
});

test("once two trade places, a page that stood by one stands by the other", async () => {
  const it = await three(); // Home to the left of the session, and Docs under Home.
  tall(it, "new1");
  it.front("k");
  it.page("new1").move("beside");
  assert.deepEqual([it.placeOf("new1"), it.noteOn("new1").beside], ["beside", "k"]);
  assert.deepEqual([it.placeOf("new2"), it.noteOn("new2").beside], ["below", "k"], "Docs is under the session now");
});

test("a drag to any side is where the page is at once, and where pages open from then on", async () => {
  const it = await desk(undefined, { opens: "beside" }),
    { barIn } = await loadMod("../shared/page-bar.js"),
    { usual } = it;
  it.openDoc(`${FOLDER}/one.md`);
  await it.later();
  assert.equal(it.placeOf("new1"), "beside");
  for (const [side, place] of [
    ["right", "left"],
    ["bottom", "above"],
    ["top", "below"],
    ["left", "beside"],
  ]) {
    it.drag("k", "new1", side);
    it.page("new1").sayBar(); // As its new size has it.
    assert.equal(it.placeOf("new1"), place, `the session let go at its ${side}`);
    assert.equal(barIn("new1").split, { left: "beside", above: "below" }[place] ?? place);
    await it.later();
    assert.deepEqual([usual(), it.noteOn("new1").place, it.noteOn("new1").beside], [place, place, "k"]);
  }
  it.drag("k", "new1"); // On its middle they trade places, and no size changes.
  assert.equal(it.placeOf("new1"), "left");
  it.page("new1").move("beside");
  assert.equal(it.placeOf("new1"), "beside", "and its menu goes on from there");
  assert.deepEqual(order(it), ["k", "new1"], "with the same page still in it");
});

test("a page put somewhere for once doesn't change where pages open, nor does a pane that closed or two pages dragged", async () => {
  const it = await desk(undefined, { opens: "beside" });
  it.openAt("home", "left");
  await it.later();
  assert.deepEqual([it.placeOf("new1"), it.usual()], ["left", "beside"]);
  it.openAt("docs", "below"); // Beside the session, so three of them.
  await it.later();
  it.drag("new1", "k", "right");
  await it.later();
  assert.equal(
    it.placeOf("new1"),
    null,
    "among three only what it was put beside can say so, and it's on its other side",
  );
  host.refuse("pane.close", { pane: "new2" });
  await it.later();
  assert.deepEqual([it.placeOf("new1"), it.usual()], ["beside", "beside"]);
  it.openAt("docs", "left");
  await it.later();
  host.refuse("pane.close", { pane: "k" });
  await it.later();
  const [a, b] = it.pagesIn("t");
  it.drag(a, b, "bottom");
  for (const page of [a, b]) it.page(page).sayBar(); // The stand-in runs no timer that waits.
  await it.later();
  assert.deepEqual([it.placeOf(a), it.placeOf(b), it.usual()], ["below", "above", "beside"]);
});
