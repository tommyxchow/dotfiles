import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";
import { InputState, TextareaState } from "../test/fake-modules/gpui-base.mjs";

const MOD = "tc-notes",
  TAB = { pane: "p1", mod: MOD, tab: "t1" };
beforeEach(() => {
  delete globalThis[Symbol.for("tc.typing")]?.[MOD];
  delete globalThis.window;
  InputState.focused = null;
  host.reset({ props: null, focused: { pane: "p1", tab: "t1" }, panes: [TAB] });
});

// A build of the mod, as a saved file makes one.
const build = async () => new (await loadMod("../shared/keep-typing.js")).KeepTyping(MOD);
// Typed at the caret, as the box Herdr sends the letters to takes them.
function type(input, letters) {
  const words = input.value(),
    { start, end } = input.selected_range(),
    at = start + letters.length;
  input.set_value(words.slice(0, start) + letters + words.slice(end));
  input.set_selected_range({ start: at, end: at });
}
function typedIn(keeps, letters, what = () => "the note") {
  const box = InputState.new();
  keeps.on(box, what);
  box.focus();
  type(box, letters);
  return box;
}
// A copy as its mod draws it: `draw` is one draw, with what waited for it run after unless `later`.
function copyOf(back, keeps) {
  const waits = [],
    cx = { notify() {}, timer: { after: (_ms, fn) => waits.push(fn) } },
    copy = { over: false };
  const ran = () => {
    for (const fn of waits.splice(0)) fn(cx);
  };
  copy.draw = ({ later = false } = {}) => {
    if (!copy.over)
      keeps.stand(back, cx, () => {
        copy.over = true;
      });
    if (!later) ran();
  };
  copy.ran = ran;
  return copy;
}

test("what's typed goes on after a reload, with its caret and the keyboard, once the real box is drawn", async () => {
  const old = typedIn(await build(), "Ship  today");
  old.set_selected_range({ start: 5, end: 5 });
  const keeps = await build(),
    back = keeps.back(),
    copy = copyOf(back, keeps),
    box = InputState.new(),
    said = [];
  assert.equal(back.was, "the note");
  type(InputState.focused, "it");
  copy.draw(); // The page is still loading.
  keeps.give(back, box, (words) => said.push(words));
  assert.notEqual(InputState.focused, box, "a box that isn't drawn gets no letters");
  type(InputState.focused, "!");
  copy.draw();
  assert.equal(InputState.focused, box);
  assert.deepEqual([box.value(), box.selected_range()], ["Ship it! today", { start: 8, end: 8 }]);
  copy.draw();
  assert.ok(copy.over);
  assert.equal(said.at(-1), "Ship it! today");
});

test("a letter Herdr still gave the stand-in as the keyboard moved goes before the ones after it, once", async () => {
  typedIn(await build(), "abc");
  const keeps = await build(),
    back = keeps.back(),
    copy = copyOf(back, keeps),
    box = InputState.new(),
    stand = InputState.focused;
  keeps.give(back, box);
  copy.draw({ later: true });
  copy.draw(); // Drawn twice before anything runs.
  type(stand, "d");
  type(box, "ef");
  copy.draw({ later: true });
  copy.draw({ later: true });
  copy.ran();
  assert.deepEqual([box.value(), box.selected_range()], ["abcdef", { start: 6, end: 6 }]);
});

test("a caret you move once the real box has the keyboard stays where you put it", async () => {
  typedIn(await build(), "abc");
  const keeps = await build(),
    back = keeps.back(),
    copy = copyOf(back, keeps),
    box = InputState.new();
  keeps.give(back, box);
  copy.draw();
  box.set_selected_range({ start: 0, end: 0 });
  copy.draw();
  assert.deepEqual([box.value(), box.selected_range()], ["abc", { start: 0, end: 0 }]);
});

test("what you type in the real box before the stand-in is done with stays, and so does what came for the stand-in", async () => {
  for (const [letters, all] of [
    ["", "abc more"],
    ["d", "abcd more"],
  ]) {
    typedIn(await build(), "abc");
    const keeps = await build(),
      back = keeps.back(),
      copy = copyOf(back, keeps),
      box = InputState.new(),
      stand = InputState.focused,
      said = [];
    keeps.give(back, box, (words) => said.push(words));
    type(stand, letters);
    box.focus();
    type(box, " more");
    copy.draw();
    assert.deepEqual([box.value(), said.at(-1)], [all, all]);
    copy.draw();
    assert.equal(box.value(), all);
  }
});

test("a second reload before the first is over takes the words on from there", async () => {
  typedIn(await build(), "one ");
  const first = await build();
  first.back();
  type(InputState.focused, "two ");
  const keeps = await build(),
    back = keeps.back(),
    copy = copyOf(back, keeps),
    box = InputState.new();
  type(InputState.focused, "three");
  keeps.give(back, box);
  copy.draw();
  copy.draw();
  assert.equal(box.value(), "one two three");
  assert.equal(InputState.focused, box);
});

test("a box the keyboard had left stays as it is, and one that only waits for the window comes back", async () => {
  const before = await build(),
    left = typedIn(before, "done");
  before.off(left);
  assert.equal((await build()).back(), null);

  const now = await build(),
    box = typedIn(now, "half a");
  globalThis.window = { is_window_active: () => false };
  now.off(box); // Another program is in front.
  assert.equal((await build()).back().input.value(), "half a");
});

test("a box left for another program, and not come back to with the window, stays as it is", async () => {
  let active = false;
  globalThis.window = { is_window_active: () => active };
  const leave = async () => {
    const keeps = await build(),
      box = typedIn(keeps, "half a");
    active = false;
    keeps.off(box);
    active = true;
    return box;
  };
  await leave(); // Back by a click in a terminal, which no box is told of.
  assert.equal((await build()).back(), null);
  type(await leave(), " word"); // Back in the box, and typed in.
  assert.equal((await build()).back().input.value(), "half a word");
});

test("a copy started twice by one build goes on with the words, though the first start had them back in its box", async () => {
  typedIn(await build(), "one ");
  const keeps = await build(),
    first = keeps.back(),
    copy = copyOf(first, keeps),
    box = InputState.new();
  keeps.give(first, box);
  copy.draw();
  copy.draw();
  type(box, "two");
  assert.equal(keeps.back()?.input.value(), "one two");
  assert.equal(InputState.focused.value(), "one two");
});

test("a copy started twice before the first start is drawn has the words, though that one had given them to its box", async () => {
  typedIn(await build(), "hello");
  const keeps = await build(),
    first = keeps.back();
  keeps.give(first, InputState.new());
  const back = keeps.back(),
    copy = copyOf(back, keeps),
    box = InputState.new();
  assert.ok(keeps.mine(back));
  keeps.give(back, box);
  copy.draw();
  copy.draw();
  assert.deepEqual([box.value(), InputState.focused === box], ["hello", true]);
});

test("a stand-in that goes with the copy that made it, started twice, is made again with its words and the keyboard", async () => {
  for (const tabs of [1, 2]) {
    host.state.panes = [TAB, { ...TAB, pane: "p2", tab: "t2" }].slice(0, tabs);
    typedIn(await build(), "one ");
    const keeps = await build();
    keeps.back();
    const first = InputState.focused;
    type(first, "two ");
    first.listeners.change({});
    const back = keeps.back(),
      copy = copyOf(back, keeps),
      box = InputState.new();
    assert.ok(keeps.claim(back));
    first.value = () => {
      throw new TypeError("this input state has been released");
    };
    const made = InputState.new;
    InputState.new = () => {
      throw new Error("no box is made while drawing");
    };
    copy.draw({ later: true });
    InputState.new = made;
    copy.ran();
    assert.notEqual(InputState.focused, first);
    type(InputState.focused, "three");
    keeps.give(back, box);
    copy.draw();
    copy.draw();
    assert.equal(box.value(), "one two three");
    assert.equal(InputState.focused, box);
  }
});

test("and one that's gone as the next build starts gives its words all the same", async () => {
  typedIn(await build(), "one ");
  (await build()).back();
  const first = InputState.focused;
  type(first, "two");
  first.listeners.change({});
  first.value = () => {
    throw new TypeError("this input state has been released");
  };
  assert.equal((await build()).back().input.value(), "one two");
});

test("another tab that starts once the words are back in their box leaves them there", async () => {
  host.state.panes = [TAB, { ...TAB, pane: "p2", tab: "t2" }];
  typedIn(await build(), "abc");
  const keeps = await build(),
    shown = keeps.back(),
    copy = copyOf(shown, keeps),
    box = InputState.new();
  keeps.claim(shown);
  keeps.give(shown, box);
  copy.draw();
  copy.draw();
  for (const start of ["the other tab", "one of them again, and nobody can say which"]) {
    assert.equal(keeps.back(), null, start);
    assert.equal(InputState.focused, box);
  }
});

test("a click in another pane before the words are back leaves the keyboard there, and says so", async () => {
  typedIn(await build(), "abc");
  const keeps = await build(),
    back = keeps.back(),
    copy = copyOf(back, keeps),
    box = InputState.new(),
    elsewhere = (InputState.focused = InputState.new());
  host.state.focused = { pane: "p2", tab: "t1" };
  let left = 0;
  assert.ok(!keeps.has(back));
  keeps.give(
    back,
    box,
    () => {},
    () => {
      left++;
    },
  );
  copy.draw();
  copy.draw();
  assert.deepEqual([InputState.focused === elsewhere, box.value(), left], [true, "abc", 1]);
});

test("the stand-in is a box of one line for one of those, where Enter adds none", async () => {
  typedIn(await build(), "abc");
  assert.equal((await build()).back().input.constructor, InputState);
  const keeps = await build(),
    long = TextareaState.new();
  keeps.on(long, () => null);
  assert.equal((await build()).back().input.constructor, TextareaState);
});

test("with the person in another pane by then the words come back, and the keyboard stays where they are", async () => {
  typedIn(await build(), "abc");
  const elsewhere = (InputState.focused = InputState.new());
  host.state.focused = { pane: "p2", tab: "t1" };
  const keeps = await build(),
    back = keeps.back(),
    copy = copyOf(back, keeps),
    box = InputState.new();
  keeps.give(back, box);
  copy.draw();
  copy.draw();
  assert.equal(box.value(), "abc");
  assert.equal(InputState.focused, elsewhere);
});

test("of two tabs that start alike, the one drawn has it, and so has a later start of that one", async () => {
  host.state.panes = [TAB, { ...TAB, pane: "p2", tab: "t2" }];
  typedIn(await build(), "abc");
  const keeps = await build(),
    hidden = keeps.back(),
    shown = keeps.back();
  assert.ok(!keeps.mine(hidden) && !keeps.mine(shown), "neither knows yet");
  assert.ok(keeps.claim(shown));
  const again = keeps.back(); // Two reloads close together start one copy twice.
  assert.ok(keeps.claim(again));
  assert.ok(!keeps.claim(shown));
  assert.ok(!keeps.mine(shown));
  const box = InputState.new(),
    copy = copyOf(again, keeps);
  keeps.give(again, box);
  copy.draw();
  copy.draw();
  assert.equal(box.value(), "abc");
  assert.ok(!keeps.claim(hidden), "it's back in its box");
});

test("a copy drawn only once the words are back in their box, or long after the reload, takes nothing", async () => {
  host.state.panes = [TAB, { ...TAB, pane: "p2", tab: "t2" }];
  typedIn(await build(), "abc");
  const keeps = await build(),
    shown = keeps.back(),
    hidden = keeps.back(),
    copy = copyOf(shown, keeps);
  keeps.claim(shown);
  keeps.give(shown, InputState.new());
  copy.draw();
  copy.draw();
  assert.ok(!keeps.claim(hidden));

  typedIn(await build(), "abc");
  const next = await build();
  next.back().left.at -= 60_000;
  assert.equal(next.back(), null);
});

test("a tab opened meanwhile, or one that was closed, takes nothing", async () => {
  const keeps = await build(),
    box = typedIn(keeps, "abc");
  host.state.panes = [TAB, { ...TAB, pane: "p2", tab: "t2" }];
  assert.equal(keeps.back(), null, "a new tab of the same build");
  assert.equal(InputState.focused, box);
  host.state.props = { waiting: "plan.md" };
  host.state.panes = [TAB];
  assert.equal((await build()).back(), null, "a tab made for something else");

  host.state.props = null;
  typedIn(await build(), "gone").value = () => {
    throw new TypeError("this input state has been released");
  };
  assert.equal((await build()).back(), null);
});

test("a box reloaded while another program is in front, and not come back to with the window, stays left", async () => {
  let active = true;
  globalThis.window = { is_window_active: () => active };
  const first = await build(),
    typed = typedIn(first, "half a");
  active = false;
  first.off(typed);
  const keeps = await build(),
    back = keeps.back(),
    copy = copyOf(back, keeps),
    box = InputState.new();
  keeps.give(back, box);
  copy.draw();
  copy.draw();
  active = true;
  const terminal = (InputState.focused = InputState.new()); // A click there, which no box is told of.
  (await build()).back();
  assert.equal(InputState.focused, terminal);
});

test("the stand-in left for somewhere else in the same pane stays left when the copy is started again", async () => {
  typedIn(await build(), "abc");
  const keeps = await build();
  keeps.back();
  const stand = InputState.focused;
  const terminal = (InputState.focused = InputState.new());
  stand.listeners.blur({});
  const back = keeps.back(),
    copy = copyOf(back, keeps),
    box = InputState.new();
  keeps.give(back, box);
  copy.draw();
  copy.draw();
  assert.equal(InputState.focused, terminal);
  assert.equal(box.value(), "abc");
});

test("and its words stay through another reload, for a moment", async () => {
  for (const [ago, words] of [
    [0, "a long comment"],
    [60_000, undefined],
  ]) {
    typedIn(await build(), "a long comment");
    (await build()).back();
    const stand = InputState.focused,
      terminal = (InputState.focused = InputState.new());
    stand.listeners.blur({});
    globalThis[Symbol.for("tc.typing")][MOD].box.left.at -= ago;
    assert.equal((await build()).back()?.input.value(), words);
    assert.equal(InputState.focused, terminal);
  }
});

test("of two windows that start alike only the first to have its box goes on with the words, and the other where that one is never drawn", async () => {
  for (const isDrawn of [true, false]) {
    typedIn(await build(), "Ship");
    const keeps = await build(),
      [first, second] = [keeps.back(), keeps.back()],
      copy = copyOf(first, keeps),
      [box, other] = [InputState.new(), InputState.new()];
    let dropped = 0;
    assert.ok(!keeps.isElsewhere(first) && !keeps.isElsewhere(second));
    keeps.give(first, box, undefined, undefined, undefined, () => dropped++);
    assert.ok(keeps.isElsewhere(second) && !keeps.isElsewhere(first));
    assert.ok(!keeps.claim(second), "it's on its way to a box");
    type(InputState.focused, " today");
    if (isDrawn) {
      copy.draw();
      copy.draw();
    }
    first.left.gaveAt -= 60_000;
    assert.equal(keeps.isElsewhere(second), isDrawn);
    if (!isDrawn) {
      const drawn = copyOf(second, keeps);
      keeps.give(second, other);
      drawn.draw();
      drawn.draw();
      assert.ok(keeps.isElsewhere(first));
    }
    const has = isDrawn ? box : other;
    assert.deepEqual([InputState.focused === has, has.value(), dropped], [true, "Ship today", isDrawn ? 0 : 1]);
  }
});
