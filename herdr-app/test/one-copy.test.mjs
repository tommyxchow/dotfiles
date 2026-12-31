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
    spawned = [],
    order = [], // The jobs and the pauses.
    cx = {
      new: (View, props) => nested(View, props, cx),
      bind_keys() {},
      notify() {},
      spawn: (task) => void spawned.push(task),
      sleep: async () => void order.push("pause"),
      focus_handle: () => ({ focus() {}, is_focused: () => false }),
      timer: { every: (ms, run) => timers.push({ ms, run }), after() {} },
    };
  return { cx, timers, spawned, order };
}

test("each of the Inbox's steps copies each list once, also as HQ writes to its board", async () => {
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
    readTextFile: async (path) =>
      path.endsWith("/board.md") ? "## Needs you\n- 1. nav: which menu (a, pick: one / b: two)\n" : null,
    shared: {
      "tc.docs.questions": questions,
      "tc.docs.needs": questions.map(({ path, title }) => ({ path, title, ask: title, at: Date.now() })),
      "tc.docs.answers": Object.fromEntries(paths.map((path) => [path, { from: null, said: {} }])),
    },
  });
  const { default: Side } = await loadMod("tc-side/main.js"),
    { cx, timers, spawned, order } = panel(),
    side = new Side();
  side.init({ part: "inbox" }, cx);
  for (const { run } of timers) few(looks(() => run(cx)));
  // Each is counted from its last wait, since what comes before that is a step of its own.
  let step = {};
  const { inbox } = side,
    real = host.state.shared;
  host.state.shared = new Proxy(real, {
    get: (all, key) => ((step[key] = (step[key] ?? 0) + 1), all[key]),
  });
  await inbox.load({ ...cx, timer: { after() {} } });
  assert.equal(inbox.questions.length, 1, "it read the board");
  few(step);
  step = {};
  inbox.heard = [];
  inbox.hear();
  few(step);
  host.state.shared = real;
  // What was typed is heard in a step of its own, after the one that read the log.
  order.length = 0;
  inbox.typed.lines = async () => (order.push("read"), []);
  inbox.typed.watch = (cx, load) => load(cx);
  inbox.hear = () => void order.push("hear");
  await spawned.find((task) => /typed\.watch/.test(task))(cx);
  assert.deepEqual(order, ["read", "pause", "hear"]);
});

// Counts the looks during one job of a panel, which stands in the middle of what waits here and there, and puts each job in `order`.
function looksIn(name, order) {
  let now = null,
    by = null;
  const seen = {};
  Object.defineProperty(globalThis.tcStood, "job", {
    configurable: true,
    get: () => now,
    set(next) {
      by = next?.name === name ? seen : null;
      if (next) order.push(next.name);
      now = next;
    },
  });
  host.state.shared = new Proxy(host.state.shared, {
    get(all, key) {
      if (by) by[key] = (by[key] ?? 0) + 1;
      return all[key];
    },
  });
  const done = () =>
    Object.defineProperty(globalThis.tcStood, "job", { configurable: true, writable: true, value: null });
  return { seen, done };
}
for (const [who, props] of [
  ["an open page", null],
  ["the part in the sidebar", { part: "sidebar" }],
])
  test(`docs that come in to ${who} copy each list once`, async () => {
    let saves = 0;
    const says = (path) =>
        `# ${path}\n\nVerdict: needs you: which one\n\n**1. Which one?** A or B\n\n${"Words.\n\n".repeat(saves)}`,
      keys = paths.map((path) => path.replace("/fake/home", "~"));
    host.reset({
      appHome: tempFolder("one-copy-"),
      window: { platform: "macos", visible: true },
      props,
      shared: {
        "tc.docs.answers": Object.fromEntries(
          keys.map((key) => [key, { from: null, said: { a: { pick: "A", sent: 1 } } }]),
        ),
      },
      readTextFile: async (path) => (paths.includes(path) ? says(path) : null),
      exec: async () => ({
        code: 0,
        stdout: paths.map((path) => `${Date.now() + saves} ${says(path).length} ${path}`).join("\n"),
      }),
    });
    const { default: Docs } = await loadMod("tc-docs/main.js"),
      { cx, order } = panel(),
      page = new Docs();
    page.init(props, cx);
    await page.load(cx);
    assert.equal(page.docs?.length, DOCS);
    if (!props) Object.assign(page, { open: [...keys], past: [...keys], future: [...keys] });
    saves++;
    order.length = 0;
    const { seen, done } = looksIn("docs coming in", order);
    try {
      await page.load(cx);
    } finally {
      done();
    }
    assert.ok(Object.keys(seen).length, "it looked at something");
    few(seen);
    // Else the half second Herdr gives a step could end while what it read is still kept, and a press after that would write over what
    // another panel saved since.
    assert.deepEqual(order.slice(-3), ["the list of docs", "pause", "docs coming in"]);
  });

test("a page with a doc open copies each list once at a tick, however many questions the doc has", async () => {
  const [path] = paths,
    key = path.replace("/fake/home", "~"),
    many = Array.from({ length: 8 }, (_, i) => i + 1),
    says = `# Which\n\nVerdict: needs you: which ones\n\n${many.map((n) => `**${n}. Which ${n}?** A or B\n\n- **a.** One\n- **b.** Two\n`).join("\n")}`;
  host.reset({
    appHome: tempFolder("one-copy-"),
    window: { platform: "macos", visible: true },
    shared: {
      "tc.docs.answers": {
        [key]: { from: null, said: Object.fromEntries(many.map((n) => [String(n), { pick: "a", sent: null }])) },
      },
    },
    readTextFile: async (at) => (at === path ? says : null),
    exec: async () => ({ code: 0, stdout: `${Date.now()} ${says.length} ${path}` }),
  });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    { cx, timers } = panel(),
    page = new Docs();
  page.init(null, cx);
  await page.load(cx);
  Object.assign(page, { open: [key], active: key });
  page.scrolls.set(key, page.scrolls.get("list"));
  assert.equal(page.doc()?.key, key, "it's open");
  for (const { run } of timers) run(cx); // The first look has things to set down.
  for (const { run } of timers) {
    few(looks(() => run(cx)));
  }
});
