// The worst moments for what you've typed, like Herdr closing right after a key, one case at a time, where any-order.test.mjs comes by them once in
// hundreds of rounds or not at all. Each simulated restart loads fresh imports that Node keeps until the process exits. The save and restart
// cases run in test files of their own so the first batch's code can go away. Together they filled the 768 MB heap before the last two cases ran.
import assert from "node:assert/strict";
import { STOPPED, Window, heldIn, random } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { begins } from "./your-words.mjs";

// Opens the question `place` in `panel` with the keyboard in its box.
export const opens = async (it, { by }, place, panel) => {
  if (!by.boxOf(place, by[panel])) {
    await it.press(by.about(place, by[panel]).find(({ id, on }) => on.on_click && by.ROWS.test(id)));
    await it.pass(500);
  }
  await it.press(by.boxOf(place, by[panel]));
  await it.pass(100);
};
export const inWindow = async (does, more = {}) => {
  const it = new Window(random(1));
  try {
    await does(it, await begins(it, { calm: true, ...more }));
    assert.deepEqual(it.errors, []);
  } finally {
    delete host.refuseShared;
    it.close();
  }
};
// What's in the box now, as if you had changed it to that.
export const becomes = (it, words) => {
  const { box, panel } = it.keyboard;
  box.set_value(words);
  box.set_selected_range({ start: words.length, end: words.length });
  it.tells(box, "change", panel);
};
// What's written down for the sidebar and not taken yet (shared/written-down.js).
export const stillDown = () => host.state.shared["tc.words.typed"] ?? [];
// The notes the Inbox keeps, whichever question they're for.
export const notes = () =>
  Object.values(host.state.shared["tc.side.answers"].said).flatMap(({ note }) => (note ? [note] : []));
// Herdr stops what runs too long on a busy computer. Here that's as `at(key, value)` is about to be saved, once, and then all goes on.
export const stopsAt = (at) => {
  host.refuseShared = (key) => {
    if (!at(key)) return;
    delete host.refuseShared;
    throw new Error(STOPPED);
  };
};
export const isSomewhere = ({ by, kept }, word) =>
  by.got.some(({ text }) => text.includes(word)) || heldIn(kept(), word).length > 0;
export const restarts = async (it) => {
  await it.starts({ restart: true });
  await it.pass(4000);
};

export const secondInbox = (it) =>
  it.add(async (cx, load) => {
    const { default: Side } = await load("mods/tc-side/main.js"),
      side = new Side();
    side.init(null, cx);
    return side;
  });
// Until the given time the board takes that long to read, and nothing is found to answer.
export const slowBoard = (it, ms) => {
  const read = host.state.readTextFile,
    until = it.now + ms;
  host.state.readTextFile = async (path) => {
    if (path.endsWith("/board.md") && it.now < until) await new Promise((done) => it.after(until - it.now, done));
    return read(path);
  };
};
// Minimized, a window isn't drawn and its sidebar's looks do nothing.
export const hides = (panel) => {
  const { render } = panel,
    { inbox } = panel.view;
  Object.assign(panel, { render: () => null });
  Object.assign(inbox, { tick() {}, closeIfLeft() {} });
  return () => {
    Object.assign(panel, { render, isDirty: true });
    delete inbox.tick;
    delete inbox.closeIfLeft;
  };
};
