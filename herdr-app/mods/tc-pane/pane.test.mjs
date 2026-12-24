import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, text } from "../../test/fake-host.mjs";

const cx = () => ({
  focus_handle: () => ({ focus() {}, is_focused: () => false }),
  timer: { every() {}, after() {} },
  notify() {},
  spawn() {},
});

test("the × over a terminal asks first while its session works, and closes it at once when it's at rest", async () => {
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
    find(pane.render(), "ph-x-p").handlers.on_click({}, { stop_propagation() {} });
    assert.deepEqual(
      host.ran.map(([what]) => what),
      [want],
    );
  }
});

test("over a page it's the page's own row, and a press gives the page the keyboard, but for Find, whose box takes it", async () => {
  const doc = { key: "~/docs/plan.md", title: "The plan", name: "The plan", on: true, asks: false },
    bar = {
      page: "docs",
      back: true,
      forward: false,
      docs: [doc],
      tools: { changes: null, find: false, contents: null, beside: false, wide: null, serif: null },
      next: null,
      waits: 0,
      split: "beside",
    };
  host.reset({
    props: { pane: "p" },
    panes: [{ pane: "p", tab: "t", mod: "tc-docs", name: "Docs" }],
    focused: { tab: "t", pane: "p" },
    spaces: [{ id: "s", tabs: [{ id: "t" }] }],
    shared: { "tc.docs.bar": { t: bar } },
  });
  const { default: Pane } = await loadMod("tc-pane/main.js"),
    pane = new Pane(),
    at = cx();
  pane.init(null, at);
  pane.bar.width = 1200;
  const row = pane.render(at),
    press = (id) => {
      host.ran = [];
      find(row, id).handlers.on_click({}, { ...at, stop_propagation() {} });
      return host.ran;
    };
  assert.match(text(row), /Docs.*The plan/);
  assert.equal(find(row, "ph-x-p"), null, "none of the buttons over a terminal");
  assert.deepEqual(press("back"), [
    ["pane.focus", { pane: "p" }],
    ["tc-docs.press=back", undefined],
  ]);
  assert.deepEqual(press("find-open"), [["tc-docs.press=find", undefined]]);
  assert.deepEqual(press(`close-${doc.key}`).at(-1), [`tc-docs.press=close=${doc.key}`, undefined]);
  host.state.shared = {};
  assert.match(text(pane.render(at)), /^Docs$/, "until the page says more, its name");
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
        t: {
          page: "docs",
          docs: [doc("open", { on: true }), asking, other],
          tools: { changes: null, find: false, contents: null, beside: false, wide: null, serif: null },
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
  for (const { key } of [asking, other])
    for (const [button, says] of [
      ["on_click", "open"],
      ["on_mouse_down middle", "close"],
    ]) {
      find(drawn(), `row-tab-${asking.key}`).handlers.on_hover(true, cx());
      host.ran = [];
      find(drawn(), `tab-${key}`).handlers[button]({}, { ...cx(), stop_propagation() {} });
      assert.deepEqual(host.ran.at(-1), [`tc-docs.press=${says}=${key}`, undefined]);
    }
});
