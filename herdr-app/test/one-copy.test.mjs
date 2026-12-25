// What our panels do over and over copies each shared list once, however many docs and questions there are. Herdr copies a whole one
// at each look, and with 70KB of answers a step that looked for each doc held the window up for half a second (2026-12-24).
// Run: node --test herdr-app/test/one-copy.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, nested } from "./fake-host.mjs";
import { tempFolder } from "./temp-folder.mjs";

const DOCS = 30,
  FEW = 4; // One, and a look afresh after a write or two.
const PLANS = "/fake/home/.claude/plans",
  paths = Array.from({ length: DOCS }, (_, i) => `${PLANS}/d${i}.md`);

// Counts the looks at each key while `work` runs.
function looks(work) {
  const real = host.state.shared,
    by = {};
  host.state.shared = new Proxy(real, {
    get(all, key) {
      by[key] = (by[key] ?? 0) + 1;
      return all[key];
    },
  });
  try {
    work();
  } finally {
    host.state.shared = real;
  }
  return by;
}
const few = (by) =>
  assert.deepEqual(
    Object.entries(by).filter(([, times]) => times > FEW),
    [],
  );
function panel() {
  const timers = [],
    cx = {
      new: (View, props) => nested(View, props, cx),
      bind_keys() {},
      notify() {},
      spawn() {},
      sleep: async () => {},
      focus_handle: () => ({ focus() {}, is_focused: () => false }),
      timer: { every: (ms, run) => timers.push({ ms, run }), after() {} },
    };
  return { cx, timers };
}

test("the Inbox's step copies each list once", async () => {
  const questions = paths.map((path, i) => ({
    path,
    key: path,
    title: `Doc ${i}`,
    at: Date.now(),
    to: null,
    questions: [{ key: `q${i}`, id: `${i}A`, title: `Which one ${i}?`, options: [] }],
  }));
  host.reset({
    appHome: tempFolder("one-copy-"),
    window: { platform: "macos", visible: true },
    shared: {
      "tc.docs.questions": questions,
      "tc.docs.needs": questions.map(({ path, title }) => ({ path, title, ask: title, at: Date.now() })),
      "tc.docs.answers": Object.fromEntries(paths.map((path) => [path, { from: null, said: {} }])),
    },
  });
  const { default: Side } = await loadMod("tc-side/main.js"),
    { cx, timers } = panel(),
    side = new Side();
  side.init({ part: "inbox" }, cx);
  few(looks(() => timers.filter(({ ms }) => ms === 5000).forEach(({ run }) => run(cx))));
});
