import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, text } from "../test/fake-host.mjs";

const { CloseAsk, asksAbout, lookFirst } = await loadMod("../shared/close-check.js");
const { LOOK, closeHere, closePane, closeSession, closeSpace, closeTab, removeWorktree } =
  await loadMod("../shared/close-tab.js");
const { closeOverlay, setShared } = await import("../test/fake-modules/herdr.mjs");
const claude = { name: "Claude Code", key: "claude", agent: true },
  shell = { name: "pwsh", key: "pwsh", shell: true };
const settle = async () => {
  for (let i = 0; i < 40; i++) await new Promise((resolve) => setImmediate(resolve));
};
const CROSS = { x: 900, y: 16, width: 22, height: 22 };

// Tab "t" with these sessions, each { address, ...more }, beside another tab. `stands` is what the look at their work finds of each. `boxes`
// is what's typed in each now, and `reads(address)` runs right after one is read. `press` is one on the ×, and `on` the question it opened.
function setUp(t, sessions, { stands = {}, boxes = {}, reads = () => {}, prompt = "PS C:\\shop>", ...more } = {}) {
  let now = 1e9;
  const timers = [],
    looks = [];
  t.mock.method(Date, "now", () => now);
  const all = sessions.map((one) => ({
    name: one.address,
    state: "live",
    status: one.program?.shell ? undefined : "idle",
    program: claude,
    turn: 1,
    ...one,
  }));
  host.reset({
    agents: all,
    terminals: all,
    spaces: [{ id: "s", name: "app", active: true, tabs: [{ id: "t", active: true }, { id: "u" }] }],
    panes: all.map((k) => ({ pane: `p-${k.address}`, tab: "t", terminal: k.address, program: k.program })),
    // PowerShell's own look at a shell, and finish.mjs's at a session's work.
    exec: async (command, [, what, ...rest]) => {
      if (command !== "node") return { code: 0, stdout: "runs 50 1\non 50 50\n50 1 -" };
      looks.push(what);
      const said = JSON.parse(rest[0]).map(({ address }) => [address, { why: null, ...stands[address] }]);
      return { code: 0, stderr: "", stdout: JSON.stringify(Object.fromEntries(said)) };
    },
    boxes: async (address) => {
      looks.push("box");
      await reads(address);
      return boxes[address] ?? "empty";
    },
    hc: async ([what]) => ({
      code: 0,
      stdout: JSON.stringify(
        what === "read"
          ? { text: prompt, complete: true }
          : { state: "live", pid: 50, foreground: { pid: 50, name: "pwsh.exe", argv: ["pwsh.exe"] } },
      ),
    }),
    ...more,
  });
  const cx = {
    focus_handle: () => ({ focus() {}, is_focused: () => true }),
    bind_keys() {},
    stop_propagation() {},
    notify() {},
    spawn: (fn) => void fn(cx),
    timer: { every() {}, after: (ms, fn) => (timers.push({ at: now + ms, fn }), { cancel() {} }) },
  };
  const closer = new CloseAsk(),
    pass = (ms) => {
      now += ms;
      for (const timer of timers.splice(0)) timer.at <= now ? timer.fn(cx) : timers.push(timer);
    };
  let ask = null;
  const draw = () => ask.render(cx);
  // What opened, as the box or the popup draws it.
  const open = async (props) => {
    const { default: Ask } = await loadMod("tc-ask/main.js");
    host.state.props = { overlay: "o", ...props };
    ask = new Ask();
    ask.init(null, cx);
  };
  return {
    looks,
    pass,
    boxes,
    open,
    draw,
    closer,
    says: () => text(draw()),
    isRed: () => style(find(draw(), "ask-close"), "text_color") === "#background",
    ran: () => host.ran.filter(([what]) => what !== "openOverlay"),
    asked: () => host.ran.filter(([what]) => what === "openOverlay").map(([, spec]) => spec),
    gone: () => ask.close(),
    isReading: () => Boolean(ask.closing), // Whether a press on Close still waits for its last read.
    isShut: () => (host.state.closed ?? null) === "o",
    click(id) {
      draw();
      pass(1000);
      // As Herdr's: what a press is handed ends with it, and only what `spawn` and `timer` hand on goes on after a wait.
      let isOver = false;
      const own = { ...cx, notify: () => assert.ok(!isOver, "a redraw asked of a press that was over") };
      find(draw(), id).handlers.on_click({}, own);
      isOver = true;
    },
    key: (key) => find(draw(), "dialog-box").handlers.on_key_down({ key }, cx),
    beside: () => find(draw(), "menu-shade").handlers["on_mouse_down left"]({}, cx),
    // Any other way to close something: `does` it, and has tc-tabs do the look it asks for.
    async by(does, meanwhile = () => {}) {
      host.ran = [];
      // What a press is handed ends with it, as in `click`.
      let isOver = false;
      does(closer, { ...cx, notify: () => assert.ok(!isOver, "a redraw asked of a press that was over") });
      isOver = true;
      const heard = `tc-tabs.${LOOK}`;
      for (const [said] of host.ran.filter(([command]) => command.startsWith(heard)))
        lookFirst(said.slice(heard.length), cx.timer);
      meanwhile();
      await settle();
      host.ran = host.ran.filter(([command]) => !command.startsWith(heard));
      const spec = host.ran.filter(([command]) => command === "openOverlay").at(-1)?.[1];
      if (spec) await open(spec.props);
      return spec;
    },
    async press(what = "tab", id = "t", under = CROSS) {
      host.ran = [];
      closer.press(what, id, under, cx);
      const quiet = closer.isLooking(id);
      await settle();
      const [spec] = host.ran.filter(([command]) => command === "openOverlay").map(([, given]) => given);
      if (spec) await open(spec.props);
      return { quiet, spec };
    },
  };
}
const LINES = {
  typed: "Words typed, not sent.",
  unpushed: "Commits not pushed.",
  unsure: "Couldn't check for unfinished work.",
  nogit: "Folder not in Git.",
  null: "Nothing unfinished.",
};
const CLOSED = [["tab.close", { id: "t", confirmed: true }]],
  AT_ONCE = [["tab.close", { id: "t" }]];

test("the question ends where the tab does, and stays inside the window for a tab near either edge", async (t) => {
  const was = globalThis.window;
  t.after(() => (globalThis.window = was));
  globalThis.window = { ...was, viewport_size: () => ({ width: 1920, height: 1080 }) };
  const { EDGE } = await loadMod("../shared/place.js"),
    at = setUp(t, [{ address: "nav" }], { stands: { nav: { why: "unpushed" } } }),
    ends = async (x, width) => {
      const { spec } = await at.press("tab", "t", { ...CROSS, x, width });
      at.gone();
      const { zoom = 1 } = host.state.settings;
      return [spec.at.x, spec.at.x + (spec.width - spec.props.shade.right) * zoom];
    };
  assert.equal((await ends(600, 140))[1], 740, "the tab's right edge");
  assert.ok((await ends(4, 60))[0] >= EDGE);
  assert.equal((await ends(1880, 140))[1], 1920 - EDGE);
  for (const zoom of [1, 1.1, 1.25, 1.5])
    for (let width = 1200; width < 1960; width += 40) {
      host.state.settings = { ...host.state.settings, zoom };
      globalThis.window.viewport_size = () => ({ width, height: 1080 });
      const right = (await ends(width - 60, 140))[1];
      assert.ok(Math.abs(right - (width - EDGE)) < 0.1, `${width} at ${zoom}: ${right}`);
    }
});

test("the × asks right under itself, says what closing would lose, and waits for as long as you do", async (t) => {
  for (const [stand, words] of [
    [null, "Nothing unfinished."],
    ["unpushed", "Commits not pushed."],
    ["typed", "Words typed, not sent."],
  ]) {
    const at = setUp(t, [{ address: "nav" }], { stands: { nav: { why: stand } } }),
      { spec } = await at.press();
    assert.equal(spec.mod, "tc-ask");
    assert.equal(at.says(), "Close tab “Nav”?Checking…CancelClose");
    await settle();
    assert.equal(at.says(), `Close tab “Nav”?${words}CancelClose`);
    at.pass(60_000);
    assert.deepEqual([at.isShut(), at.ran()], [false, []]);
    at.click("ask-close");
    await settle();
    assert.deepEqual([at.isShut(), at.ran()], [true, CLOSED]);
    t.mock.restoreAll();
  }
});

test("Cancel, Escape, Enter and a press beside it leave the session as it was", async (t) => {
  for (const leave of [
    (at) => at.click("ask-cancel"),
    (at) => at.key("escape"),
    (at) => at.key("enter"),
    (at) => at.beside(),
  ]) {
    const at = setUp(t, [{ address: "nav" }]);
    await at.press();
    at.pass(1000);
    leave(at);
    await settle();
    assert.deepEqual([at.isShut(), at.ran()], [true, []]);
    t.mock.restoreAll();
  }
});

test("the second half of a double click on the × neither closes the session nor takes the question away", async (t) => {
  const at = setUp(t, [{ address: "nav" }]);
  await at.press();
  at.pass(299);
  at.beside();
  at.key("right");
  at.key("enter");
  find(at.draw(), "ask-close").handlers.on_click({}, { stop_propagation() {}, notify() {}, spawn() {} });
  await settle();
  assert.deepEqual([at.isShut(), at.ran()], [false, []]);
});

// Before, a second press and the box both closed over a draft in all four of these.
for (const full of [false, true])
  for (const mixed of [false, true])
    test(`words that come while you decide keep it open: ${full ? "the box" : "the popup"}, ${mixed ? "beside a shell" : "one agent"}`, async (t) => {
      const at = setUp(t, [{ address: "nav" }, ...(mixed ? [{ address: "sh", program: shell }] : [])]);
      if (full) await at.open({ close: "tab", id: "t" });
      else await at.press();
      await settle();
      at.draw();
      at.boxes.nav = "draft";
      at.click("ask-close");
      await settle();
      assert.deepEqual([at.isShut(), at.ran()], [false, []]);
      assert.match(at.says(), /Kept open\..*[Ww]ords typed.*, not sent/);
      at.click("ask-close");
      await settle();
      assert.deepEqual([at.isShut(), at.ran()], [true, CLOSED], "closing anyway is then your own answer");
    });

test("nothing is read or waited for between the last look at what's typed and the close", async (t) => {
  const order = [];
  const at = setUp(t, [{ address: "nav" }, { address: "sh", program: shell }], { reads: () => void order.push("box") });
  await at.press();
  await settle();
  const { hc, exec } = host.state;
  host.state.hc = (...args) => (order.push("hc"), hc(...args));
  host.state.exec = (...args) => (order.push(args[1][1]), exec(...args));
  at.click("ask-close");
  await settle();
  assert.equal(order.at(-1), "box");
  assert.deepEqual(at.ran(), CLOSED);
});

test("one that took a turn, went to work or was replaced while its box was read stays open and says so", async (t) => {
  for (const [change, words] of [
    [{ turn: 2 }, /Kept open, since it changed just now\.Not checked\./],
    [{ status: "working" }, /Its agent is still working, and this ends it\./],
    [{ created_ms: 5 }, /Kept open, since it changed just now\.Nothing unfinished\./],
  ]) {
    const at = setUp(t, [{ address: "nav" }]);
    await at.press();
    await settle();
    at.draw();
    host.state.boxes = async () => {
      host.state.agents = host.state.terminals = host.state.terminals.map((k) => ({ ...k, ...change }));
      at.draw(); // Drawn anew before the answer is in, which must not make it the answer to that.
      return "empty";
    };
    at.click("ask-close");
    await settle();
    assert.deepEqual([at.isShut(), at.ran()], [false, []], JSON.stringify(change));
    assert.match(at.says(), words);
    t.mock.restoreAll();
  }
});

test("a box that can't be read keeps it open once, and says why", async (t) => {
  const at = setUp(t, [{ address: "nav" }]);
  await at.press();
  await settle();
  at.draw();
  at.boxes.nav = "unknown";
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), []);
  assert.match(at.says(), /Kept open\. Couldn't check for words typed there\./);
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), CLOSED);
});

test("a change of mind while the box is read closes nothing", async (t) => {
  // Herdr's own Escape closes it and only calls `close`.
  for (const leave of [
    (at) => at.key("escape"),
    (at) => at.click("ask-cancel"),
    (at) => at.beside(),
    (at) => (closeOverlay("o"), at.gone()),
  ]) {
    const at = setUp(t, [{ address: "nav" }]);
    await at.press();
    await settle();
    let answer;
    host.state.boxes = () => new Promise((resolve) => (answer = () => resolve("empty")));
    at.click("ask-close");
    at.click("ask-close");
    leave(at);
    answer();
    await settle();
    assert.deepEqual([at.isShut(), at.ran()], [true, []]);
    t.mock.restoreAll();
  }
});

test("one at work or waiting on you asks in the same place, in red", async (t) => {
  for (const [status, words] of [
    ["working", "Its agent is still working, and this ends it."],
    ["blocked", "Its agent needs you, and this ends it."],
  ]) {
    const at = setUp(t, [{ address: "nav", status }]),
      { spec } = await at.press();
    assert.equal(spec.props.under, true);
    assert.equal(at.says(), `Close tab “Nav”?${words}CancelClose`);
    assert.equal(at.isRed(), true);
    t.mock.restoreAll();
  }
});

test("each session of a tab has its line from the start, so no button moves, and past five the rest are counted", async (t) => {
  const some = (n) => Array.from({ length: n }, (_, i) => ({ address: `s${i + 1}` })),
    lines = (at) => findAll(at.draw(), (n) => /^(s\d: |And \d)/.test(text(n)) && n.kind === "div" && !n.elementId);
  const at = setUp(t, some(2), { stands: { s2: { why: "edits" } } });
  await at.press();
  const before = lines(at).length;
  assert.equal(at.says(), "Close tab “s1”?This ends 2 sessions.s1: Checking…s2: Checking…CancelClose");
  await settle();
  assert.equal(
    at.says(),
    "Close tab “s1”?This ends 2 sessions.s1: Nothing unfinished.s2: Changes not committed.CancelClose",
  );
  assert.equal(lines(at).length, before);
  t.mock.restoreAll();
  const many = setUp(t, some(7));
  await many.press();
  assert.match(many.says(), /s4: Checking…And 3 moreCancel/);
});

test("one that has nothing to lose closes at once: a page, a program that ended, an idle shell, and a session never asked anything", async (t) => {
  const page = setUp(t, []);
  host.state.panes = [{ pane: "p", tab: "t", mod: "tc-docs" }];
  for (const at of [page, setUp(t, [{ address: "a", state: "exited" }])]) {
    if (at === page) host.state.panes = [{ pane: "p", tab: "t", mod: "tc-docs" }];
    await at.press();
    assert.deepEqual([at.asked(), at.ran()], [[], AT_ONCE]);
    t.mock.restoreAll();
  }
  for (const [one, given] of [
    [{ address: "a", program: shell }, {}],
    [{ address: "a", turn: 0 }, { stands: { a: { why: "fresh" } } }],
  ]) {
    const at = setUp(t, [one], given),
      { quiet, spec } = await at.press();
    assert.deepEqual([quiet, spec, at.ran()], [true, undefined, AT_ONCE], JSON.stringify(one));
    t.mock.restoreAll();
  }
});

test("a shell with something typed at its prompt, and a new session with a draft, ask first and know why already", async (t) => {
  for (const [one, given, words] of [
    [{ address: "a", program: shell }, { prompt: "PS C:\\shop> git pu" }, "Can't check pwsh."],
    [{ address: "a", turn: 0 }, { stands: { a: { why: "fresh" } }, boxes: { a: "draft" } }, "Words typed, not sent."],
  ]) {
    const at = setUp(t, [one], given);
    await at.press();
    assert.deepEqual(at.ran(), []);
    assert.ok(at.says().includes(words), at.says());
    t.mock.restoreAll();
  }
});

test("over a pane and in the usage card it names just that session, also one in no tab", async (t) => {
  const at = setUp(t, [{ address: "a" }, { address: "b" }], { stands: { b: { why: "unpushed" } } });
  await at.press("pane", "p-b");
  await settle();
  assert.equal(at.says(), "Close pane “B”?Commits not pushed.CancelClose");
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), [["pane.close", { pane: "p-b" }]]);
  t.mock.restoreAll();
  const none = setUp(t, [{ address: "a" }]);
  host.state.panes = [];
  await none.press("session", "a");
  await settle();
  none.click("ask-close");
  await settle();
  assert.deepEqual(none.ran(), [["terminal.kill", { terminal: "a" }]]);
});

test("where the space goes with its last tab, the popup says so after what's unfinished, and its button too", async (t) => {
  const also = "It's the last tab in app, so the space closes too.CancelClose tab and space";
  for (const [status, words] of [
    ["working", "Its agent is still working, and this ends it. "],
    ["idle", "Commits not pushed."],
  ]) {
    const at = setUp(t, [{ address: "nav", status }], { stands: { nav: { why: "unpushed" } } });
    host.state.spaces[0].tabs.pop();
    await at.press();
    await settle();
    assert.equal(at.says(), `Close tab “Nav”?${words}${also}`);
    t.mock.restoreAll();
  }
});

test("Close is red only where something is lost for sure, and what nobody could tell stays quiet", async (t) => {
  for (const [why, isLost] of [
    ["typed", true],
    ["unpushed", true],
    ["unsure", false],
    ["nogit", false],
    [null, false],
  ]) {
    const at = setUp(t, [{ address: "nav" }], { stands: { nav: { why } } });
    await at.press();
    at.says(); // Its first draw asks for the look.
    await settle();
    const isQuiet = findAll(at.draw(), (el) => text(el) === LINES[why]).some(
      (el) => style(el, "text_color") === "#muted",
    );
    assert.deepEqual([at.isRed(), isQuiet], [isLost, !isLost], why ?? "nothing");
    t.mock.restoreAll();
  }
});

test("one stuck on you shows what it asked, since the question can lie over it", async (t) => {
  const at = setUp(t, [{ address: "nav", status: "blocked", report: { msg: "Want me to push it to main?" } }]);
  await at.press();
  assert.equal(
    at.says(),
    "Close tab “Nav”?Its agent needs you, and this ends it.“Want me to push it to main?”CancelClose",
  );
  // Where the box is under what it asked, that comes after.
  at.boxes.nav = "none";
  at.click("ask-close");
  await settle();
  assert.match(at.says(), /to main\?”Kept open\. Couldn't check for words typed there\.Cancel/);
  assert.equal(at.isShut(), false);
});

test("words typed while a new session is still looked into are never lost to one press", async (t) => {
  for (const others of [[], [{ address: "sh", program: shell }]]) {
    const at = setUp(t, [{ address: "nav", turn: 0 }, ...others], { stands: { nav: { why: "fresh" } } }),
      { exec } = host.state;
    let goOn;
    const waits = new Promise((resolve) => (goOn = resolve));
    host.state.exec = async (...given) => (await waits, exec(...given));
    await at.press();
    at.boxes.nav = "draft";
    goOn();
    await settle();
    assert.deepEqual([at.ran(), at.asked().length], [[], 1], `beside ${others.length}`);
    t.mock.restoreAll();
  }
});

test("one that did its first work before its turn was counted is asked about", async (t) => {
  const at = setUp(t, [{ address: "nav", turn: 0 }], { stands: { nav: { why: null } } });
  await at.press();
  assert.deepEqual([at.ran(), at.asked().length], [[], 1]);
});

test("a page beside it that's still sending is let finish, also where that began under the question", async (t) => {
  const sends = () =>
    setShared("tc.docs.answers", { "c:/a.md": { sendId: "page-1@d", sending: Date.now(), goes: {} } });
  for (const isEarly of [true, false]) {
    const at = setUp(t, [{ address: "nav" }]),
      said = [];
    host.state.notify = ({ title }) => said.push(title);
    host.state.panes.push({ pane: "d", tab: "t", mod: "tc-docs" });
    if (isEarly) sends();
    await at.press();
    assert.equal(at.asked().length, isEarly ? 0 : 1);
    if (!isEarly) {
      await settle();
      sends();
      at.click("ask-close");
      await settle();
      assert.equal(at.isShut(), true);
    }
    assert.deepEqual(at.ran(), []);
    assert.deepEqual(said, ["Docs is still sending"]);
    setShared("tc.docs.answers", {});
    t.mock.restoreAll();
  }
  // The middle button says so too, and asks nothing first.
  const at = setUp(t, [{ address: "nav", status: "working" }]);
  host.state.panes.push({ pane: "d", tab: "t", mod: "tc-docs" });
  sends();
  assert.deepEqual([await at.by(middle), at.ran()], [undefined, []]);
  setShared("tc.docs.answers", {});
});

test("a last read that finds no box, as under a menu, keeps it open", async (t) => {
  const at = setUp(t, [{ address: "nav" }]);
  await at.press();
  await settle();
  at.boxes.nav = "none";
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), []);
  assert.match(at.says(), /Kept open\. Couldn't check for words typed there\./);
  // Also where the look already found something else.
  t.mock.restoreAll();
  const other = setUp(t, [{ address: "nav" }], { stands: { nav: { why: "unpushed" } }, boxes: { nav: "none" } });
  await other.press();
  await settle();
  assert.match(other.says(), /Commits not pushed\. Couldn't check for words typed there\./);
});

test("the usage card closes a session as the × over it does, with its space where that goes too", async (t) => {
  const at = setUp(t, [{ address: "nav" }]);
  host.state.spaces[0].tabs.pop();
  await at.press("session", "nav");
  await settle();
  assert.match(at.says(), /^Close tab “Nav”\?.*It's the last tab in app, so the space closes too\./);
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), CLOSED);
});

test("a second question takes the first one's place, and only its own end lets the tab go", async (t) => {
  const at = setUp(t, [{ address: "nav" }]);
  await at.press();
  host.state.closed = null;
  await at.press();
  assert.equal(host.state.closed, "overlay-1");
  await at.open({ close: "tab", id: "t" });
  at.gone();
  assert.equal(asksAbout("t"), true, "one in the middle of the window has no say in it");
});

test("one that shows no box holds up the read of the others, so those are read once more", async (t) => {
  const at = setUp(t, [{ address: "a" }, { address: "b" }], { boxes: { b: "none" } });
  await at.press();
  await settle();
  at.draw();
  const { boxes } = host.state;
  let goOn;
  const waits = new Promise((resolve) => (goOn = resolve));
  host.state.boxes = async (address) => {
    const box = await boxes(address);
    if (address === "b") await waits; // Watched until its time is up.
    return box;
  };
  at.click("ask-close");
  await settle();
  at.boxes.a = "draft";
  goOn();
  await settle();
  assert.deepEqual(at.ran(), []);
  assert.match(at.says(), /a: Words typed, not sent\./i);
});

// OpenCode opens vim for a longer message, and Herdr calls it idle meanwhile.
test("a draft that's open in an editor there is typed words like any other", async (t) => {
  const at = setUp(t, [{ address: "nav" }]);
  await at.press();
  await settle();
  at.draw();
  at.boxes.nav = "editor";
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), []);
  assert.match(at.says(), /Kept open\. Words typed, not sent\./);
});

test("a draft in one of two agents is said of that one, and keeps the tab open", async (t) => {
  const at = setUp(t, [{ address: "a" }, { address: "b" }]);
  await at.press();
  await settle();
  at.draw();
  at.boxes.b = "draft";
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), []);
  assert.match(at.says(), /a: Nothing unfinished\..*b: Words typed, not sent\./i);
});

test("of many sessions, the ones with words typed or out of sight are named first", async (t) => {
  const names = ["s1", "s2", "s3", "s4", "s5", "s6", "s7"];
  const at = setUp(
    t,
    names.map((address) => ({ address })),
    { boxes: { s6: "none" } },
  );
  await at.press();
  await settle();
  at.draw();
  assert.match(at.says(), /This ends 7 sessions\.S6: Couldn't check for words typed there\./i);
  at.boxes.s7 = "draft";
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), []);
  assert.match(at.says(), /Kept open\. S7: Words typed, not sent\..*S6: Couldn't check.*And 3 more/i);
  for (const address of names) at.boxes[address] = "draft";
  at.draw();
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), []);
  assert.match(at.says(), /And 3 more, with words typed, not sent\./);
});

test("a box out of sight is said also while the look at the work goes on", async (t) => {
  const at = setUp(t, [{ address: "nav" }], { boxes: { nav: "none" } });
  host.state.exec = () => new Promise(() => {});
  await at.press();
  await settle();
  assert.match(at.says(), /Checking… Couldn't check for words typed there\./);
  t.mock.restoreAll();
  const later = setUp(t, [{ address: "nav" }]);
  host.state.exec = () => new Promise(() => {});
  await later.press();
  await settle();
  later.draw();
  later.boxes.nav = "none";
  later.click("ask-close");
  await settle();
  assert.deepEqual(later.ran(), []);
  assert.match(later.says(), /Kept open\. Checking… Couldn't check for words typed there\./);
});

// Typing, slow looks and reads, presses and Cancel under a ×, in any order. Whatever comes, it closes only right after a read of each box, and
// only with what that read found said of that one on the question that was pressed. A box in sight answers at once, and one out of sight late.
test("in any order, nothing closes with words nobody said were there", async (t) => {
  let closes = 0,
    keeps = 0;
  for (let seed = 1; seed <= 400; seed++) {
    let at32 = seed * 2654435761;
    const random = () => ((at32 = Math.imul(at32 ^ (at32 >>> 15), 2246822519) + 1) >>> 0) / 2 ** 32,
      pick = (list) => list[Math.floor(random() * list.length)],
      log = [];
    const some = Array.from({ length: pick([1, 1, 2]) }, (_, i) => ({
      address: `s${i}`,
      turn: pick([0, 0, 1]),
      ...(i && random() < 0.5 && { program: shell }),
    }));
    const at = setUp(t, some, {
      stands: Object.fromEntries(
        some.map(({ address, turn }) => [address, { why: turn ? pick([null, "unpushed"]) : pick(["fresh", null]) }]),
      ),
    });
    const agents = some.filter((one) => !one.program).map(({ address }) => address),
      read = {},
      held = [];
    const { exec } = host.state;
    const later = () => new Promise((resolve) => held.push(resolve));
    host.state.exec = async (...given) => (await later(), exec(...given));
    host.state.boxes = async (address) => {
      await (batch ??= later().then(() => (batch = null)));
      const box = (read[address] = at.boxes[address] ?? "empty");
      if (box === "none" || box === "low") await later();
      return box;
    };
    let batch = null,
      shown = "",
      isUp = false;
    const seen = () => at.ran().length;
    await at.press();
    for (let step = 0; step < 14 && !seen(); step++) {
      if (!isUp && at.asked().length) {
        await at.open(at.asked().at(-1).props);
        isUp = true;
      }
      const act = pick(["type", "clear", "go", "go", "go", "close", "close", "leave"]);
      log.push(act);
      if (act === "type") at.boxes[pick(agents)] = pick(["draft", "stashed", "none", "low"]);
      else if (act === "clear") at.boxes[pick(agents)] = "empty";
      else if (act === "go") held.splice(Math.floor(random() * held.length), 1)[0]?.();
      else if (isUp && !at.isShut()) {
        if (act === "close") {
          if (!at.isReading()) shown = at.says(); // Of two presses only the first counts.
          at.click("ask-close");
        } else if (random() < 0.2) at.click("ask-cancel");
      }
      await settle();
      if (isUp && !at.isShut()) at.says();
    }
    if (seen()) {
      closes++;
      for (const address of agents)
        if ((read[address] ?? "empty") !== "empty")
          assert.match(
            some.length > 1
              ? (shown.split(/(?=S\d: )/i).find((one) => one.toLowerCase().startsWith(address)) ?? "")
              : shown,
            /not sent|words typed there/,
            `seed ${seed}: ${log.join(" ")} ${JSON.stringify(read)}`,
          );
      assert.deepEqual(
        agents.filter((address) => !(address in read)),
        [],
        `seed ${seed}: never read`,
      );
      assert.deepEqual(
        agents.filter((address) => read[address] === "empty" && ["draft", "stashed"].includes(at.boxes[address])),
        [],
        `seed ${seed}: typed after the read, ${log.join(" ")}`,
      );
    } else keeps++;
    t.mock.restoreAll();
  }
  assert.ok(closes > 40 && keeps > 40, `${closes} closed, ${keeps} stayed`);
});

// Every way to close a tab or a pane but its ×, which has the tests above.
const middle = (closer, cx) => closer.middle("t", { ...CROSS, width: 0 }, cx, (cx) => cx.notify()),
  WAYS = {
    "the middle button": middle,
    "the middle button in the list of tabs, and a tab's menu": () => closeTab("t", false, true),
    "the key and the command for a tab": () => closeHere("tab.close"),
    "the key and the command for a pane": () => closeHere("pane.close"),
    "a pane's menu": () => closePane("p-nav", false, true),
    "a session by its address": () => closeSession("nav"),
  };
const inFront = () => Object.assign(host.state.panes[0], { focused: true });

test("however it's closed, one with words typed asks first and keeps them, and an empty one closes at once", async (t) => {
  for (const [way, does] of Object.entries(WAYS)) {
    for (const [box, words] of [
      ["draft", /Words typed.*not sent\./],
      ["editor", /Words typed.*not sent\./],
      ["stashed", /Words typed.*not sent\./],
      ["low", /Couldn't check for words typed there\./],
      ["none", /Couldn't check for words typed there\./],
      ["unknown", /Couldn't check for words typed there\./],
    ]) {
      const at = setUp(t, [{ address: "nav" }], { boxes: { nav: box } });
      inFront();
      assert.ok(await at.by(does), `${way}, ${box}`);
      assert.deepEqual(at.ran(), [], `${way}, ${box}`);
      assert.match(at.says(), words, `${way}, ${box}`);
      at.pass(1000);
      at.key("enter");
      await settle();
      assert.deepEqual([at.ran(), at.isShut()], [[], true], `Enter is Cancel: ${way}, ${box}`);
    }
    const at = setUp(t, [{ address: "nav" }]);
    inFront();
    assert.equal(await at.by(does), undefined, way);
    assert.equal(at.ran().length, 1, way);
    assert.deepEqual(at.looks, ["box"], `only its box is read, for speed: ${way}`);
  }
});

test("words that come while the box is read keep it open, by the middle button and by a key", async (t) => {
  for (const does of [middle, WAYS["the key and the command for a tab"]]) {
    const boxes = {},
      at = setUp(t, [{ address: "nav" }, { address: "api" }], {
        boxes,
        // The second is out of sight, so the first is read again, and by then has words.
        reads: (address) => void (address === "api" && (boxes.nav = "draft")),
      });
    boxes.api = "none";
    assert.ok(await at.by(does));
    assert.deepEqual(at.ran(), []);
    assert.match(at.says(), /Words typed.*not sent/);
    // And one that went to work meanwhile.
    const busy = setUp(t, [{ address: "nav" }], {
      reads: () => void (host.state.terminals[0].status = host.state.agents[0].status = "working"),
    });
    assert.ok(await busy.by(does));
    assert.deepEqual(busy.ran(), []);
  }
});

test("nothing is waited for between the read of an empty box and the close", async (t) => {
  for (const does of [middle, WAYS["the key and the command for a tab"]]) {
    let late = null;
    const at = setUp(t, [{ address: "nav" }], {
      reads: () =>
        setImmediate(() => setImmediate(() => (late = host.ran.filter(([what]) => what === "tab.close").length))),
    });
    await at.by(does);
    assert.equal(late, 1);
  }
});

test("a session on another computer and a program that still runs ask, since nobody can read what's typed there", async (t) => {
  for (const [one, words] of [
    [{ address: "vps/nav" }, /Couldn't check for words typed there/],
    [{ address: "nav", program: { name: "vim", key: "vim" }, status: undefined }, /Something still running there/],
    [{ address: "nav", program: undefined }, /Couldn't check for words typed there/],
  ]) {
    const at = setUp(t, [one], { boxes: { [one.address]: "empty" } });
    assert.ok(await at.by(WAYS["the key and the command for a tab"]));
    assert.match(at.says(), words);
    assert.ok(await at.by(middle));
    assert.deepEqual(at.ran(), []);
  }
});

test("a middle click asks under its tab, where a key asks in the middle of the window", async (t) => {
  const at = setUp(t, [{ address: "nav" }], { boxes: { nav: "draft" } });
  assert.equal((await at.by(middle)).props.under, true);
  assert.ok(asksAbout("t"));
  at.gone();
  const { kind, props } = await at.by(WAYS["the key and the command for a tab"]);
  assert.deepEqual([kind, props.close, props.id, props.under], ["dialog", "tab", "t", undefined]);
  at.click("ask-close");
  await settle();
  assert.deepEqual(at.ran(), CLOSED);
  const busy = setUp(t, [{ address: "nav", status: "working" }]);
  assert.equal((await busy.by(middle)).props.under, true, "one at work asks there too");
});

test("middle clicks on several tabs, one right after another, each close or ask", async (t) => {
  const at = setUp(t, [{ address: "nav" }, { address: "api" }]);
  host.state.spaces[0].tabs.push({ id: "v" });
  host.state.panes[1].tab = "u";
  const spec = await at.by((closer, cx) => {
    for (const id of ["t", "u", "t"]) closer.middle(id, CROSS, cx);
  });
  assert.equal(spec, undefined);
  assert.deepEqual(at.ran(), [
    ["tab.close", { id: "t" }],
    ["tab.close", { id: "u" }],
  ]);
});

test("a whole space and a worktree say which words would go, and a worktree with none goes on to Herdr's box", async (t) => {
  for (const [does, title] of [
    [() => closeSpace("s", true), /^Close space/],
    [() => removeWorktree("s"), /^Remove worktree/],
  ]) {
    const at = setUp(t, [{ address: "nav" }], { boxes: { nav: "draft" } });
    await at.by(does);
    await settle();
    assert.match(at.says(), title);
    assert.match(at.says(), /Words typed there, not sent\./);
    assert.deepEqual(at.ran(), []);
  }
  const at = setUp(t, [{ address: "nav" }]);
  const spec = await at.by(() => removeWorktree("s"));
  assert.deepEqual([spec.mod, spec.props.action], ["worktree", "remove"]);
});

test("what changes while the box is read is asked about or let go, and a second press then is the same one", async (t) => {
  for (const does of [middle, WAYS["the key and the command for a tab"]]) {
    const turned = setUp(t, [{ address: "nav" }], { reads: () => void (host.state.terminals[0].turn = 2) });
    assert.ok(await turned.by(does), "it took a turn, so what's in it isn't what you closed");
    assert.deepEqual(turned.ran(), []);
    const unknown = setUp(t, [{ address: "nav" }]);
    host.state.terminals = host.state.agents = [];
    assert.ok(await unknown.by(does), "a terminal nobody knows anything of");
    assert.deepEqual(unknown.ran(), []);
    const gone = setUp(t, [{ address: "nav" }], {
      reads: () => void ((host.state.spaces = []), (host.state.panes = [])),
    });
    assert.equal(await gone.by(does), undefined, "it closed by itself");
    const twice = setUp(t, [{ address: "nav" }], { boxes: { nav: "draft" } });
    await twice.by((closer, cx) => [1, 2].forEach(() => does(closer, cx)));
    assert.equal(twice.asked().length, 1);
  }
});

test("a pane alone in its tab is asked about as that tab, and what was read isn't read again to ask", async (t) => {
  const at = setUp(t, [{ address: "nav" }], { boxes: { nav: "draft" } });
  inFront();
  const { props } = await at.by(WAYS["the key and the command for a pane"]);
  await settle();
  assert.deepEqual([props.close, props.id, at.looks], ["tab", "t", ["box"]]);
});

test("the key for a pane never closes one it hasn't looked at, also with a session's window over the tab", async (t) => {
  const key = WAYS["the key and the command for a pane"],
    draft = { boxes: { nav: "draft" } };
  // The keyboard is in that window, so no pane has it.
  const one = setUp(t, [{ address: "nav" }], draft);
  assert.ok(await one.by(key));
  assert.deepEqual(one.ran(), []);
  const said = [],
    two = setUp(t, [{ address: "nav" }, { address: "api" }], draft);
  host.state.notify = ({ title }) => said.push(title);
  assert.equal(await two.by(key), undefined);
  assert.deepEqual([two.ran(), said], [[], ["No pane was closed"]]);
});

test("a box read long before the slowest one is read again, and where all stay slow it asks", async (t) => {
  for (const does of [middle, WAYS["the key and the command for a tab"]])
    for (const [slow, isSafe] of [
      [1, true],
      [9, false],
    ]) {
      let rounds = 0;
      const boxes = {},
        at = setUp(t, [{ address: "nav" }, { address: "api" }], {
          boxes,
          reads: (address) => void (address === "api" && rounds++ < slow && at.pass(1500)),
        });
      assert.equal(!(await at.by(does)), isSafe);
      assert.equal(at.ran().length, isSafe ? 1 : 0);
      // And words that came to the first one meanwhile.
      const typed = {},
        late = setUp(t, [{ address: "nav" }, { address: "api" }], {
          boxes: typed,
          reads: async (address) => {
            if (address !== "api") return;
            await null;
            if (!typed.nav) late.pass(1500);
            typed.nav = "draft";
          },
        });
      assert.ok(await late.by(does));
      assert.match(late.says(), /Words typed.*not sent/);
      assert.deepEqual(late.ran(), []);
    }
});

test("one that you've now seen finish closes like any other at rest", async (t) => {
  const at = setUp(t, [{ address: "nav", status: "done" }], {
    reads: () => void (host.state.terminals[0].status = host.state.agents[0].status = "idle"),
  });
  assert.equal(await at.by(middle), undefined);
  assert.deepEqual(at.ran(), AT_ONCE);
});

test("a box that couldn't be read and is empty by the press on Close closes, and one with words by then doesn't", async (t) => {
  for (const does of [middle, WAYS["the key and the command for a tab"]])
    for (const [now, closes] of [
      ["empty", true],
      ["draft", false],
    ]) {
      const at = setUp(t, [{ address: "nav" }], { boxes: { nav: "unknown" } });
      await at.by(does);
      await settle();
      assert.match(at.says(), /Couldn't check for words typed there/);
      at.boxes.nav = now;
      at.click("ask-close");
      await settle();
      assert.deepEqual(at.ran(), closes ? CLOSED : []);
    }
});
