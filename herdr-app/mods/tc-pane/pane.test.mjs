import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, nested, style, text } from "../../test/fake-host.mjs";
import { dear, turning } from "../../test/turning.mjs";

const tipOf = (el) =>
  findAll(el.tipLayer, (n) => n.kind === "popup")
    .map(text)
    .join();

const cx = () => {
  const own = {
    focus_handle: () => ({ focus() {}, is_focused: () => false }),
    timer: { every() {}, after() {} },
    notify() {},
    spawn() {},
    new: (View, props) => nested(View, props, own),
  };
  return own;
};

const settle = () => new Promise((resolve) => setImmediate(resolve)); // A press goes as a command only once no page has heard it.
test("only a terminal in history has a line inside its header", async () => {
  host.reset({ props: { pane: "p" }, panes: [{ pane: "p", tab: "t", terminal: "k" }] });
  const { default: Pane } = await loadMod("tc-pane/main.js"),
    pane = new Pane();
  pane.init(null, cx());
  const line = (scroll) => {
    host.state.panes[0].scroll = scroll;
    return find(pane.render(), "history-p");
  };
  assert.equal(line(null), null);
  assert.equal(line({ from_bottom: 0 }), null);
  assert.equal(style(line({ from_bottom: 36 }), "bottom"), 0);
  assert.equal(line({ from_bottom: 0 }), null);
});
test("the pane shows a named session even before it has a title, unless the pane has its own name", async () => {
  const program = { name: "OpenCode", key: "opencode", agent: true };
  host.reset({
    props: { pane: "p" },
    panes: [{ pane: "p", tab: "t", terminal: "k", program, title: "OpenCode" }],
    terminals: [{ address: "k", state: "live", program, labels: { "tc.agent": "nav-flicker" } }],
  });
  const { default: Pane } = await loadMod("tc-pane/main.js"),
    pane = new Pane();
  pane.init(null, cx());
  assert.match(text(pane.render()), /Nav flicker/);
  host.state.panes[0].name = "custom";
  assert.match(text(pane.render()), /custom/);
});

test("the × over a terminal asks first while its session works, and closes it on a second press when it's at rest", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (const [status, want] of [
    ["working", "openOverlay"],
    ["done", "pane.close"],
  ]) {
    host.reset({
      props: { pane: "p" },
      panes: [
        { pane: "p", tab: "t", terminal: "k", cwd: "/code", status },
        { pane: "q", tab: "t", terminal: "j" },
      ],
    });
    const { default: Pane } = await loadMod("tc-pane/main.js"),
      pane = new Pane();
    pane.init(null, cx());
    pane.hovered = true;
    assert.ok(find(pane.render(), "pane-head-p").tipRoom, "its buttons' tooltips keep to its own pane");
    const button = () => find(pane.render(), "ph-x-p"),
      press = () => {
        now += 1000;
        button().handlers["on_mouse_down left"]({ bounds: { x: 300, y: 40, width: 22, height: 22 } }, cx());
        button().handlers.on_click({}, { ...cx(), stop_propagation() {} });
        return host.ran.map(([what]) => what);
      };
    assert.deepEqual(press(), status === "done" ? [] : [want]);
    if (status !== "done") continue;
    assert.match(style(button(), "accessibility_label"), /Close anyway\?$/);
    assert.equal(style(button(), "text_color"), pane.dressed.error_words);
    assert.match(tipOf(button()), /Close anyway\?$/, "its tooltip is up at once");
    assert.deepEqual(press(), [want]);
  }
});

test("over HQ there's no ×, and over what's beside it there is", async () => {
  const program = { name: "Claude Code", key: "claude", agent: true };
  for (const [label, seen] of [
    ["hq", false],
    ["hq-retired", true],
  ]) {
    for (const [at, closes] of [
      ["p", seen],
      ["q", true],
    ]) {
      host.reset({
        props: { pane: at },
        panes: [
          { pane: "p", tab: "t", terminal: "k", program },
          { pane: "q", tab: "t", terminal: "j" },
        ],
        terminals: [{ address: "k", state: "live", program, labels: { "tc.agent": label } }],
      });
      const { default: Pane } = await loadMod("tc-pane/main.js"),
        pane = new Pane();
      pane.init(null, cx());
      pane.hovered = true;
      const drawn = pane.render();
      assert.deepEqual([find(drawn, `ph-x-${at}`), find(drawn, `ph-z-${at}`)].map(Boolean), [closes, true], at);
    }
  }
});

test("over a page it's the page's own row, and a press gives the page the keyboard, but for Find, whose box takes it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const doc = { key: "~/docs/plan.md", title: "The plan", name: "The plan", on: true, asks: false },
    bar = {
      page: "docs",
      back: true,
      forward: false,
      docs: [doc],
      tools: { changes: null, contents: null, beside: false, wide: null, serif: null },
      next: null,
      waits: 0,
      split: "beside",
    };
  host.reset({
    props: { pane: "p" },
    panes: [{ pane: "p", tab: "t", mod: "tc-docs", name: "Docs" }],
    focused: { tab: "t", pane: "p" },
    spaces: [{ id: "s", tabs: [{ id: "t" }] }],
    shared: { "tc.docs.bar": { p: bar } },
  });
  const { default: Pane } = await loadMod("tc-pane/main.js"),
    pane = new Pane(),
    at = cx();
  pane.init(null, at);
  pane.bar.width = 1200;
  let row = pane.render(at);
  const press = async (id) => {
    host.ran = [];
    find(row, id).handlers.on_click({}, { ...at, stop_propagation() {} });
    await settle();
    return host.ran;
  };
  assert.match(text(row), /Docs.*The plan/);
  assert.equal(find(row, "ph-x-p"), null, "none of the buttons over a terminal");
  assert.deepEqual(await press("back"), [
    ["pane.focus", { pane: "p" }],
    ["tc-docs.to=p press=back", undefined],
  ]);
  pane.bar.look.open = true;
  row = pane.render(at);
  assert.deepEqual(await press("find-open"), [["tc-docs.to=p press=find", undefined]]);
  pane.bar.motion.hovering(`tab-${doc.key}`)(true, at);
  row = pane.render(at);
  t.mock.timers.tick(200);
  find(row, `close-${doc.key}`).handlers["on_mouse_down left"]({ click_count: 1 }, at);
  assert.deepEqual((await press(`close-${doc.key}`)).at(-1), [`tc-docs.to=p press=close=${doc.key}`, undefined]);
  host.state.shared = {};
  assert.match(text(pane.render(at)), /^Docs$/, "until the page says more, its name");
});

test("after an update a page's row has its names from the first draw, as wide as its own pane was", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const bar = { page: "home", back: false, forward: false, docs: [], tools: null, pile: null, split: null };
  host.reset({
    panes: ["p", "q"].map((pane) => ({ pane, tab: "t", mod: "tc-docs", name: "Docs" })),
    spaces: [{ id: "s", tabs: [{ id: "t" }] }],
    shared: { "tc.docs.bar": { p: bar, q: bar } },
  });
  const { default: Pane } = await loadMod("tc-pane/main.js"),
    drawn = (pane) => {
      const one = new Pane();
      host.state.props = { pane };
      one.init(null, cx());
      return { one, row: one.render(cx()) };
    };
  for (const [pane, width] of [
    ["p", 1200],
    ["q", 300],
  ])
    find(drawn(pane).row, "page-bar").handlers.on_size_change({ width, height: 40 }, cx());
  assert.equal(drawn("p").one.bar.width, 1200);
  assert.equal(drawn("q").one.bar.width, 300);
  assert.match(text(drawn("p").row), /Home/);
});

test("one press opens a doc's tab while the pointer has been on a tab with questions, and a middle press closes it", async () => {
  const doc = (name, more) => ({ key: `~/docs/${name}.md`, title: name, name, on: false, asks: false, ...more }),
    asking = doc("asks", { asks: true, questions: [{ key: "q", id: "1", title: "Which one?" }] }),
    other = doc("other");
  host.reset({
    props: { pane: "p" },
    panes: [{ pane: "p", tab: "t", mod: "tc-docs", name: "Docs" }],
    focused: { tab: "t", pane: "p" },
    spaces: [{ id: "s", tabs: [{ id: "t" }] }],
    shared: {
      "tc.docs.bar": {
        p: {
          page: "docs",
          docs: [doc("open", { on: true }), asking, other],
          tools: { changes: null, contents: null, beside: false, wide: null, serif: null },
          split: "beside",
        },
      },
    },
  });
  const { default: Pane } = await loadMod("tc-pane/main.js"),
    pane = new Pane(),
    own = cx();
  pane.init(null, own);
  pane.bar.width = 1200;
  // Herdr refuses a draw's `cx` once the draw is over.
  const drawn = () => {
    const at = cx();
    let over = false;
    const row = pane.render({
      ...at,
      notify() {
        if (over) throw new Error("cx is no longer valid");
      },
    });
    over = true;
    return row;
  };
  for (const { key } of [other, asking])
    for (const [button, says] of [
      ["on_click", "open"],
      ["on_mouse_up middle", "close"],
    ]) {
      find(drawn(), `row-tab-${asking.key}`).handlers.on_hover(true, cx());
      host.ran = [];
      if (says === "close") find(drawn(), `tab-${key}`).handlers["on_mouse_down middle"]({}, cx());
      find(drawn(), `tab-${key}`).handlers[button]({}, { ...cx(), stop_propagation() {} });
      await settle();
      assert.deepEqual(host.ran.at(-1), [`tc-docs.to=p press=${says}=${key}`, undefined]);
      if (says === "close") assert.equal(find(drawn(), `tab-${key}`), null, "gone with the press");
    }
});

test("the ring over a terminal turns where a step of it is cheap, with the pointer there too", async () => {
  host.reset({
    props: { pane: "p" },
    panes: [
      { pane: "p", tab: "t", terminal: "k", cwd: "/code", status: "working" },
      { pane: "q", tab: "t", terminal: "j" },
    ],
    agents: [{ address: "k", pane: "p", status: "working" }],
  });
  const { default: Pane } = await loadMod("tc-pane/main.js"),
    pane = new Pane();
  pane.init(null, cx());
  for (pane.hovered of [false, true]) {
    assert.equal(turning(pane.render()).turns.length, 1);
    assert.deepEqual(dear(pane.render()), []);
  }
});

test("a terminal alone in its tab leaves its mark to the tab, but still says that it needs you", async () => {
  const drawn = async (status, others = []) => {
    host.reset({
      props: { pane: "p" },
      panes: [{ pane: "p", tab: "t", terminal: "k", cwd: "/code", status }, ...others],
      agents: [{ address: "k", pane: "p", status }],
    });
    const { default: Pane } = await loadMod("tc-pane/main.js"),
      pane = new Pane();
    pane.init(null, cx());
    return pane.render();
  };
  const docs = { pane: "d", tab: "t", mod: "tc-docs" },
    other = { pane: "q", tab: "t", terminal: "j" },
    elsewhere = { pane: "r", tab: "u", terminal: "l" };
  assert.equal(turning(await drawn("working")).turns.length, 0);
  assert.equal(turning(await drawn("working", [docs, elsewhere])).turns.length, 0);
  assert.equal(turning(await drawn("working", [other])).turns.length, 1);
  assert.match(text(await drawn("blocked")), /Needs you/);
});
