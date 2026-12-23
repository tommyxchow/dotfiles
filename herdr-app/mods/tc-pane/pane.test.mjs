import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, style, text } from "../../test/fake-host.mjs";

const cx = () => ({ focus_handle: () => ({ focus() {}, is_focused: () => false }), timer: { every() {}, after() {} }, notify() {}, spawn() {} });

test("the × over a terminal asks first while its session works, and closes it at once when it's at rest", async () => {
  for (const [status, want] of [["working", "openOverlay"], ["done", "pane.close"]]) {
    host.reset({ props: { pane: "p" }, panes: [{ pane: "p", tab: "t", terminal: "k", cwd: "/code", status }, { pane: "q", tab: "t", terminal: "j" }] });
    const { default: Pane } = await loadMod("tc-pane/main.js"), pane = new Pane();
    pane.init(null, cx()); pane.hovered = true;
    find(pane.render(), "ph-x-p").handlers.on_click({}, { stop_propagation() {} });
    assert.deepEqual(host.ran.map(([what]) => what), [want]);
  }
});

test("a draw of a terminal's row that was cut off is tried again", async () => {
  host.reset({ props: { pane: "p" }, panes: [{ pane: "p", tab: "t", terminal: "k", get cwd() { throw new Error("interrupted"); } }] });
  const { default: Pane } = await loadMod("tc-pane/main.js"), pane = new Pane(), waits = []; let redrawn = 0;
  const at = { ...cx(), notify() { redrawn++; }, timer: { every() {}, after: (_ms, fn) => waits.push(fn) } };
  pane.init(null, at);
  assert.throws(() => pane.render(at)); waits.shift()?.(at);
  assert.equal(redrawn, 1);
});

test("over a page it's the page's own row, and a press gives the page the keyboard, but for Find, whose box takes it", async () => {
  const doc = { key: "~/docs/plan.md", title: "The plan", name: "The plan", on: true, asks: false }, bar = { page: "docs", back: true, forward: false, docs: [doc], tools: { changes: null, find: false, contents: null, beside: false, wide: null, serif: null }, next: null, waits: 0, split: "beside" };
  host.reset({ props: { pane: "p" }, panes: [{ pane: "p", tab: "t", mod: "tc-docs", name: "Docs" }], focused: { tab: "t", pane: "p" }, spaces: [{ id: "s", tabs: [{ id: "t" }] }], shared: { "tc.docs.bar": { t: bar } } });
  const { default: Pane } = await loadMod("tc-pane/main.js"), pane = new Pane(), at = cx();
  pane.init(null, at); pane.bar.width = 1200;
  const row = pane.render(at), press = (id) => { host.ran = []; find(row, id).handlers.on_click({}, { ...at, stop_propagation() {} }); return host.ran; };
  assert.match(text(row), /Docs.*The plan/);
  assert.equal(find(row, "ph-x-p"), null, "none of the buttons over a terminal");
  assert.deepEqual(press("back"), [["pane.focus", { pane: "p" }], ["tc-docs.press=back", undefined]]);
  assert.deepEqual(press("find-open"), [["tc-docs.press=find", undefined]]);
  assert.deepEqual(press(`close-${doc.key}`).at(-1), [`tc-docs.press=close=${doc.key}`, undefined]);
  host.state.shared = {};
  assert.match(text(pane.render(at)), /^Docs$/, "until the page says more, its name");
});

test("the arrow beside Aa lists every reading font, each in its own, and stays open as one after another is pressed", async () => {
  const doc = { key: "~/docs/plan.md", title: "The plan", name: "The plan", on: true, asks: false }, bar = { page: "docs", back: true, forward: false, docs: [doc], tools: { changes: null, find: false, contents: null, beside: false, wide: null, serif: true, font: "Literata" }, next: null, waits: 0, split: "beside" };
  host.reset({ props: { pane: "p" }, panes: [{ pane: "p", tab: "t", mod: "tc-docs", name: "Docs" }], focused: { tab: "t", pane: "p" }, spaces: [{ id: "s", tabs: [{ id: "t" }] }], shared: { "tc.docs.bar": { t: bar } }, layoutOptions: { docs_font: "libron" } });
  const { SERIFS } = await loadMod("../shared/serifs.js"), { default: Pane } = await loadMod("tc-pane/main.js"), pane = new Pane(), at = cx(), ticks = [];
  at.timer.every = (_ms, fn) => ticks.push(fn);
  pane.init(null, at); pane.bar.width = 1200;
  assert.ok(find(pane.render(at), "fonts-button"));
  pane.bar.fonts.setOpen(true, at);
  const wanted = [["allo", "Sans", "Allo TT"], ...SERIFS.map(({ value, label, family }) => [value, label, family])];
  for (const [value, label, family] of wanted) {
    host.ran = [];
    const row = find(pane.render(at), `font-${value}`);
    assert.equal(text(row), label);
    assert.ok(findAll(row, (el) => style(el, "font_family") === family).length, `${label} is in its own font`);
    row.handlers.on_click({}, { ...at, stop_propagation() {} });
    assert.deepEqual(host.ran, [[`tc-docs.press=font=${value}`, undefined]], "with the keyboard left where it is");
    assert.equal(pane.bar.fonts.open, true);
  }
  // The same with the arrow keys, and it goes with the keyboard.
  const list = pane.bar.fonts, press = (key) => find(pane.render(at), "fonts-list").handlers.on_key_down({ key }, { ...at, stop_propagation() {} });
  host.ran = []; press("down"); press("down"); press("enter");
  assert.deepEqual([host.ran, list.open], [[["tc-docs.press=font=literata", undefined]], true]);
  let focused = true;
  list.handle = { ...list.handle, is_focused: () => focused };
  const tick = () => ticks.forEach((fn) => fn(at));
  tick(); assert.equal(list.open, true);
  focused = false; tick(); assert.equal(list.open, false, "left behind, it would be open again on the way back");
  pane.bar.width = 500;
  assert.equal(find(pane.render(at), "fonts-button"), null, "a narrow row has only Aa");
  assert.ok(find(pane.render(at), "font"));
});
test("the strip says how its session does with the mark it has everywhere, over any color a program draws", async () => {
  const drawn = async (status, program_background, zoomed = false) => {
    host.reset({ props: { pane: "p" }, panes: [{ pane: "p", tab: "t", terminal: "k", cwd: "/code", branch: "main", status, zoomed, program_background }] });
    const { default: Pane } = await loadMod("tc-pane/main.js"), pane = new Pane();
    pane.init(null, cx()); return pane.render(cx()); // The stand-in for Herdr rejects a color that's missing.
  };
  for (const under of [null, "#1b2b34", "#fdf6e3"]) for (const zoomed of [false, true]) {
    const says = {}; for (const status of ["working", "blocked", "done", "idle"]) says[status] = await drawn(status, under, zoomed);
    assert.deepEqual(Object.entries(says).filter(([, el]) => /Needs you/.test(text(el))).map(([status]) => status), ["blocked"], `over ${under}`);
    const marks = (el) => findAll(el, (n) => n.kind === "svg").length - findAll(says.idle, (n) => n.kind === "svg").length;
    assert.deepEqual([marks(says.working), marks(says.done), marks(says.blocked)], [1, 1, 0], "a ring, a check, and a dot, which isn't a picture");
  }
});

test("the strip marks its session as its tab does: one that only waits doesn't spin, and one with an error needs you", async () => {
  const drawn = async (pane, terminal = {}, more = {}) => {
    host.reset({ props: { pane: "p" }, panes: [{ pane: "p", tab: "t", terminal: "k", cwd: "/code", ...pane }], terminals: [{ address: "k", status: pane.status, ...terminal }], ...more });
    const { default: Pane } = await loadMod("tc-pane/main.js"), view = new Pane();
    view.init(null, cx()); return view.render(cx());
  };
  const spins = (el) => findAll(el, (n) => style(n, "spin")).length, waiting = { report: { app: "claude-code", state: "done" }, records: { b1: { app: "claude-code", state: "working" } } };
  assert.equal(spins(await drawn({ status: "working" })), 1);
  assert.equal(spins(await drawn({ status: "working" }, waiting)), 0);
  assert.match(text(await drawn({ status: "error" })), /Needs you/);
  assert.equal(findAll(await drawn({ status: "idle" }, {}, { shared: { "tc.marks": { k: "wrong" } } }), (n) => style(n, "text_color") === "#wrong").length, 1);
});

test("your home folder is ~ whichever way Windows writes it, and each button says what it does", async () => {
  const drawn = async (cwd) => { host.reset({ home: "C:/Users/Sam", props: { pane: "p" }, panes: [{ pane: "p", tab: "t", terminal: "k", cwd, branch: "main" }] }); const { default: Pane } = await loadMod("tc-pane/main.js"), pane = new Pane(); pane.init(null, cx()); pane.hovered = true; return pane.render(cx()); };
  for (const [cwd, says] of [["C:\\Users\\Sam\\code", "~/code · main"], ["c:/users/sam", "~ · main"], ["C:\\Users\\Samuel\\code", "C:\\Users\\Samuel\\code · main"], ["D:/code", "D:/code · main"]]) assert.ok(text(await drawn(cwd)).includes(says), cwd);
  const row = await drawn("D:/code");
  assert.deepEqual(["r", "d", "z", "x"].map((id) => style(find(row, `ph-${id}-p`), "accessibility_label")), ["Split right", "Split down", "Zoom", "Close pane"]);
});
