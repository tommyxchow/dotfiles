import { test } from "node:test";
import assert from "node:assert/strict";
import { InputState } from "../../test/fake-modules/gpui-base.mjs";
import { find, host, loadMod, style, text } from "../../test/fake-host.mjs";

const claude = { name: "Claude Code", icon: "claude.svg", agent: true };
const NAMES = ["hq", "nav", "export"];
// `at` is which of the three are at work. None has a box to read here: close-check.test.mjs has those.
const agents = (at, asks = []) => {
  host.state.agents = host.state.terminals = NAMES.map((name) => ({
    address: name,
    name,
    program: { name: "pwsh", shell: true },
    status: asks.includes(name) ? "blocked" : at.includes(name) ? "working" : "done",
    report: asks.includes(name) ? { msg: `Push ${name}?` } : at.includes(name) ? { msg: `Busy with ${name}` } : null,
  }));
};
// `since` is how long ago it opened.
async function open(props, at = [], since = 1000) {
  host.reset({
    props: { overlay: "o1", ...props },
    spaces: [{ id: "s1", name: "shop", active: true, tabs: [{ id: "t1", active: true }, { id: "t2" }] }],
    panes: NAMES.map((name, i) => ({ pane: `p-${name}`, tab: i ? "t2" : "t1", terminal: name, program: claude })),
  });
  agents(at);
  const { default: Ask } = await loadMod("tc-ask/main.js"),
    ask = new Ask(),
    after = [],
    took = [],
    bound = [];
  const cx = {
    bind_keys: (some) => bound.push(...some),
    focus_handle: () => ({
      focus() {
        InputState.focused = null;
        took.push(1);
      },
      is_focused: () => true,
    }),
    notify() {},
    stop_propagation() {},
    spawn() {},
    timer: { after: (_ms, fn) => after.push(fn), every() {} },
  };
  ask.init(null, cx);
  ask.at -= since;
  const draw = () => ask.render(cx);
  return {
    ask,
    draw,
    later: () => after.splice(0).forEach((fn) => fn(cx)),
    took: () => took.splice(0).length,
    says: () => text(draw()),
    ran: () => host.ran,
    closed: () => host.state.closed ?? null,
    hold: (key) => find(draw(), "dialog-box").handlers.on_key_down({ key, is_held: true }, cx),
    press: () => find(draw(), "dialog-box").handlers.on_mouse_up({}, cx),
    focus: () => (InputState.focused = null),
    keys: (...keys) => {
      for (const key of keys) {
        const { handlers } = find(draw(), "dialog-box");
        // The kit keeps Tab for itself and moves the keyboard behind the box, so only a bound one ever gets here.
        if (key.endsWith("tab"))
          handlers[`on_action ${bound.find(({ keystroke }) => keystroke === key)?.action}`]?.({}, cx);
        else handlers.on_key_down({ key }, cx);
      }
      return ask.on;
    },
    click: (id) => find(draw(), id).handlers.on_click({}, cx),
    red: () => style(find(draw(), "ask-close"), "text_color") === "#background", // Words on red are the page's color (buttons.js).
  };
}
const SPACE = { close: "space", id: "s1" },
  CLOSE = ["space.close", { id: "s1", confirmed: true }];

test("with nobody at work Enter closes it, and Escape and Cancel don't", async () => {
  const at = await open(SPACE);
  assert.equal(at.says(), "Close space “shop”?This ends 3 terminals.CancelClose space");
  assert.equal(at.red(), false);
  at.keys("enter");
  assert.deepEqual([at.ran(), at.closed()], [[CLOSE], "o1"]);
  for (const leave of [(d) => d.keys("escape"), (d) => d.click("ask-cancel")]) {
    const d = await open(SPACE);
    leave(d);
    assert.deepEqual([d.ran(), d.closed()], [[], "o1"]);
  }
});

test("a dictation while it asks goes to the chat, and closes nothing but the box", async () => {
  const at = await open(SPACE);
  find(at.draw(), "dialog-box").handlers.on_key_down({ key: "v", keystroke: "ctrl-v" }, { stop_propagation() {} });
  assert.deepEqual([at.ran(), at.closed()], [[["tc-tabs.paste", undefined]], "o1"]);
});

test("while an agent is at work the keyboard starts on Cancel, the button is red, and it says who and what", async () => {
  const at = await open(SPACE, ["hq", "nav"]);
  assert.match(at.says(), /3 terminals, and 2 agents are still working.*HQBusy with hq.*NavBusy with nav/);
  assert.equal(at.red(), true);
  at.keys("enter");
  assert.deepEqual([at.ran(), at.closed()], [[], "o1"]);
  const sure = await open(SPACE, ["hq"]);
  sure.keys("tab", "enter");
  assert.deepEqual(sure.ran(), [CLOSE]);
});

test("closing HQ is red and starts on Cancel, also while HQ is at rest", async () => {
  const at = await open({ close: "tab", id: "t1" });
  Object.assign(host.state.terminals[0], { state: "live", program: claude, labels: { "tc.agent": "hq" } });
  assert.match(at.says(), /^Close HQ\?This ends HQ, and anything it started may end too\./);
  assert.equal(at.red(), true);
  at.keys("enter");
  assert.deepEqual([at.ran(), at.closed()], [[], "o1"]);
});

test("the second of two quick presses on Enter in the menu before it closes nothing", async (t) => {
  let now = 5000;
  t.mock.method(Date, "now", () => now);
  const at = await open(SPACE, [], 0);
  for (const key of ["enter", "space"]) at.keys(key);
  now += 299;
  at.keys("enter");
  assert.deepEqual([at.ran(), at.closed()], [[], null]);
  now += 1;
  at.keys("enter");
  assert.deepEqual([at.ran(), at.closed()], [[CLOSE], "o1"]);
});

test("it takes the keyboard again once a menu that opened it is gone, or its keys would go to the terminal behind", async () => {
  const at = await open(SPACE, ["hq"]);
  at.took();
  at.later();
  assert.equal(at.took(), 2, "on its first draw, and once more");
});

test("removing a worktree names who is at work, and goes on to Herdr's own box only from its button", async () => {
  const REMOVE = { close: "worktree", id: "s1" },
    at = await open(REMOVE, ["nav"]);
  assert.match(at.says(), /Remove worktree “shop”\?.*one agent is still working.*NavBusy with nav/);
  at.keys("enter");
  assert.deepEqual([at.ran(), at.closed()], [[], "o1"]);
  const sure = await open(REMOVE, ["nav"]);
  sure.click("ask-close");
  assert.deepEqual(
    sure.ran().map(([what, spec]) => [what, spec.mod, spec.props]),
    [["openOverlay", "worktree", { space: "s1", action: "remove" }]],
  );
});

test("one that waits on you is in it too, with what it asks", async () => {
  const at = await open(SPACE);
  agents(["hq"], ["nav"]);
  assert.match(
    at.says(),
    /This ends 3 terminals\. One agent is still working, and one needs you\..*HQBusy with hq.*NavPush nav\?/,
  );
  agents([], ["nav"]);
  const alone = await open(SPACE);
  agents([], ["nav"]);
  assert.match(alone.says(), /3 terminals, and one agent needs you\./);
  assert.deepEqual([alone.red(), alone.ask.on], [true, "cancel"]);
});

test("Tab goes to every agent and button and around, back with Shift, and a press on an agent goes there instead", async () => {
  const at = await open(SPACE, ["hq", "nav"]);
  at.draw();
  assert.deepEqual(
    [at.keys("tab"), at.keys("tab"), at.keys("tab"), at.keys("tab"), at.keys("shift-tab")],
    ["close", "p-hq", "p-nav", "cancel", "p-nav"],
  );
  at.keys("space");
  assert.deepEqual([at.ran(), at.closed()], [[["pane.focus", { pane: "p-nav" }]], "o1"]);
  const other = await open(SPACE, ["hq"]);
  other.click("ask-p-hq");
  assert.deepEqual(other.ran(), [["pane.focus", { pane: "p-hq" }]]);
});

test("it stays true while it's open: one that finishes keeps its row, and the keyboard never moves to closing by itself", async () => {
  const at = await open(SPACE, ["hq"]);
  at.draw();
  agents([]);
  assert.match(at.says(), /This ends 3 terminals\..*HQFinished/);
  assert.deepEqual([at.red(), at.ask.on], [false, "cancel"]);
  const calm = await open(SPACE);
  calm.draw();
  assert.equal(calm.ask.on, "close");
  agents(["nav"]);
  calm.draw();
  assert.equal(calm.ask.on, "cancel", "one that starts takes it off closing");
  calm.keys("tab");
  agents(["nav", "hq"]);
  calm.draw();
  assert.equal(calm.ask.on, "close", "but not once you put it there");
});

test("one whose pane closes takes its row along, and the keyboard goes to Cancel, never to closing", async () => {
  const at = await open(SPACE, ["nav"]);
  at.draw();
  assert.equal(at.keys("shift-tab"), "p-nav");
  host.state.panes = host.state.panes.filter(({ pane }) => pane !== "p-nav");
  at.draw();
  assert.equal(at.ask.on, "cancel");
  at.keys("enter");
  assert.deepEqual([at.ran(), at.closed()], [[], "o1"]);
});

test("a key still held from what opened it answers nothing", async () => {
  const at = await open(SPACE);
  at.hold("enter");
  at.hold("space");
  assert.deepEqual([at.ran(), at.closed()], [[], null]);
  at.keys("enter");
  assert.deepEqual(at.ran(), [CLOSE]);
});

test("it goes away when what it asks about has closed, and two quick presses are one answer", async () => {
  const at = await open(SPACE);
  host.state.spaces = [];
  at.draw();
  at.later();
  assert.deepEqual([at.closed(), at.ran()], ["o1", []]);
  const twice = await open(SPACE);
  twice.keys("enter", "enter");
  assert.equal(twice.ran().length, 1);
});

const NAME = {
  title: "Rename tab",
  action: "Rename",
  name: "Orders",
  hint: "Leave it empty to go back to “shop”.",
  command: { name: "tab.rename", args: { id: "t1" } },
};
test("a name starts selected with the keyboard in it, and Enter gives the command what was typed", async () => {
  const at = await open(NAME),
    { input } = at.ask;
  assert.deepEqual(
    [input.value(), input.selected_range(), InputState.focused === input],
    ["Orders", { start: 0, end: 6 }, true],
  );
  assert.match(at.says(), /go back to “shop”/);
  input.set_value(" Returns ");
  input.listeners.submit();
  assert.deepEqual([at.ran(), at.closed()], [[["tab.rename", { id: "t1", name: "Returns" }]], "o1"]);
});

test("the name gets the keyboard once more after a double-click, and back after a press on the box", async () => {
  const at = await open(NAME);
  at.focus();
  at.later();
  assert.equal(InputState.focused, at.ask.input);
  at.focus();
  at.press();
  at.later();
  assert.equal(InputState.focused, at.ask.input);
  at.keys("tab");
  at.later();
  assert.equal(InputState.focused, null, "not once you've gone on to a button");
});

test("Tab leaves the name for the buttons and comes back, and the box keeps its own keys", async () => {
  const at = await open(NAME);
  assert.equal(at.keys("left", "enter", "space"), "input");
  assert.deepEqual([at.keys("tab"), at.keys("tab"), at.keys("tab")], ["cancel", "save", "input"]);
  assert.equal(InputState.focused, at.ask.input);
  at.keys("tab", "enter");
  assert.deepEqual([at.ran(), at.closed()], [[], "o1"]);
});

test("an empty name is an answer, except where one is needed", async () => {
  const at = await open({ ...NAME, name: "" });
  at.click("ask-save");
  assert.deepEqual(at.ran(), [["tab.rename", { id: "t1", name: "" }]]);
  const needed = await open({ ...NAME, name: "", needed: true });
  needed.click("ask-save");
  assert.deepEqual([needed.ran(), needed.closed()], [[], null]);
});
