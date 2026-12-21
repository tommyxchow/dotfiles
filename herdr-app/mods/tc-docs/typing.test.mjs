import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, text } from "../../test/fake-host.mjs";

const NAV = { name: "nav", address: "t7" };
// The session's tab comes up on the second look, as Herdr's does.
async function start({ status = "idle", shown = true, clipboard = "mine" } = {}) {
  const notes = [], clip = { text: clipboard, all: [] };
  host.reset({ terminals: [{ address: "t7", name: "nav", state: "live", report: {}, status }], panes: [{ pane: "p1", terminal: "t7", tab: "tab2" }], focused: { tab: "tab1", terminal: null }, notify: (note) => notes.push(note) });
  let slept = 0;
  const cx = { ticks: [], timer: { every: (_ms, fn) => cx.ticks.push(fn) }, notify() {}, stop_propagation() {}, spawn: (fn) => fn(cx),
    read_from_clipboard: () => clip.text, write_to_clipboard: (words) => { clip.text = words; clip.all.push(words); },
    sleep: async () => { slept += 1; if (shown && slept === 1) host.state.focused = { tab: "tab2", terminal: "t7" }; } };
  const typing = await loadMod("tc-docs/typing.js");
  return { ...typing, cx, notes, clip, ran: () => host.ran.map(([name]) => name) };
}

test("words are pasted once the session is on screen, unsent, and the clipboard comes back", async () => {
  const { typeInto, cx, clip, ran } = await start();
  assert.equal(await typeInto(NAV, "yes", null, cx), true);
  assert.deepEqual(ran(), ["pane.focus", "terminal.paste", "openOverlay"]);
  assert.deepEqual(clip.all, ["yes", "mine"]);
});

test("the bar opens by the press that asked for it, and in the middle without one", async () => {
  const opened = () => host.ran.find(([name]) => name === "openOverlay")[1].at;
  let page = await start(); await page.typeInto(NAV, "yes", null, page.cx, { x: 1400, y: 500, right: 1900 });
  assert.deepEqual(opened(), { x: 1140, y: 512 });
  page = await start(); await page.typeInto({ ...NAV, name: "a-session-with-a-long-name" }, "yes to all of it, please", null, page.cx, { x: 1880, y: 500, right: 1900 });
  assert.ok(opened().x < 1900 - 500, "a long one ends inside the page");
  page = await start(); await page.typeInto(NAV, "yes", null, page.cx);
  assert.equal(opened(), undefined);
});

test("something copied meanwhile is left on the clipboard", async () => {
  const { typeInto, cx, clip } = await start(), sleep = cx.sleep;
  cx.sleep = async (ms) => { await sleep(ms); if (host.ran.some(([name]) => name === "terminal.paste")) clip.text = "newer"; };
  await typeInto(NAV, "yes", null, cx);
  assert.equal(clip.text, "newer");
});

for (const [why, state] of [["at a permission prompt", { status: "blocked" }], ["that never comes on screen", { shown: false }]]) {
  test(`nothing is typed into a session ${why}: the words are copied and a note says so`, async () => {
    const { typeInto, cx, clip, notes, ran } = await start(state);
    assert.equal(await typeInto(NAV, "yes", null, cx), false);
    assert.ok(!ran().includes("terminal.paste"));
    assert.equal(clip.text, "yes");
    assert.match(notes[0].body, /copied/);
  });
}

for (const [what, change] of [["a permission prompt comes up", () => { host.state.terminals[0].status = "blocked"; }], ["the agent leaves a plain shell", () => { host.state.terminals[0].report = null; }], ["its pane shows another terminal", () => { host.state.focused.shown = "t9"; }]]) {
  test(`nothing is typed when ${what} during the wait`, async () => {
    const { typeInto, cx, ran } = await start(), sleep = cx.sleep;
    cx.sleep = async (ms) => { await sleep(ms); change(); };
    assert.equal(await typeInto(NAV, "yes", null, cx), false);
    assert.ok(!ran().includes("terminal.paste"));
  });
}

test("a second click while the session is coming up types nothing more", async () => {
  const { typeInto, cx, ran } = await start();
  await Promise.all([typeInto(NAV, "yes", null, cx), typeInto(NAV, "yes", null, cx)]);
  assert.equal(ran().filter((name) => name === "terminal.paste").length, 1);
});

test("with no text to put back, the words stay copied and the bar is told", async () => {
  const { typeInto, cx, clip } = await start({ clipboard: undefined });
  clip.text = undefined;
  await typeInto(NAV, "yes", null, cx);
  assert.equal(clip.text, "yes");
  assert.equal(host.ran.find(([name]) => name === "openOverlay")[1].props.copied, true);
});

async function bar(status = "idle") {
  const page = await start({ status }), realNow = Date.now;
  host.state.focused = { tab: "tab2", terminal: "t7" }; host.state.props = { part: "send", to: NAV, said: "“yes”", doc: { path: "/docs/a.md", hash: "h1" }, overlay: "o1" };
  const send = new page.SendBar(page.cx), draw = () => send.render(host.theme ?? new Proxy({}, { get: (_t, name) => `#${String(name)}` }));
  return { ...page, send, draw, later(ms) { const at = realNow() + ms; Date.now = () => at; }, back() { Date.now = realNow; },
    tick(next) { host.state.terminals = next ? [{ address: "t7", name: "nav", state: "live", report: {}, status: next }] : []; for (const fn of page.cx.ticks) fn(page.cx); } };
}
const press = async (page) => { find(page.draw(), "send-now").handlers.on_click({}, page.cx); await new Promise(setImmediate); };

test("Send presses Enter and marks the doc done, but not for the second half of a double click", async () => {
  const page = await bar();
  try {
    assert.match(text(page.draw()), /Typed “yes” into.*nav.*Send.*Enter/);
    await press(page);
    assert.deepEqual(host.ran, []);
    page.later(600); await press(page); await press(page);
    assert.deepEqual(host.ran, [["terminal.send_key", { keys: "enter", terminal: "t7" }], [`tc-docs.step-sent=${JSON.stringify({ path: "/docs/a.md", hash: "h1" })}`, undefined]]);
  } finally { page.back(); }
});

test("the bar goes once the session starts working, and the doc still asks, since the words may not be why", async () => {
  const page = await bar();
  page.tick("idle"); assert.ok(!page.send.gone);
  page.tick("working"); assert.ok(page.send.gone);
  assert.deepEqual(host.ran, []);
});

test("Enter is pressed once, even when marking the doc done fails", async () => {
  const page = await bar(), keys = [];
  host.state.hc = async (args) => { keys.push(args); return { code: 0 }; };
  host.state.terminals[0].status = "working";
  const ran = host.ran; host.ran = { push(one) { ran.push(one); if (/step-sent/.test(one[0])) throw new Error("no page listening"); } };
  try {
    page.later(600);
    await assert.rejects(page.send.send(page.cx));
    await page.send.send(page.cx);
    assert.deepEqual([ran.filter(([name]) => name === "terminal.send_key").length, keys.length], [1, 0]);
  } finally { page.back(); host.ran = ran; }
});

test("the bar stays while a busy session finishes", async () => {
  const page = await bar("working");
  page.tick("done");
  assert.deepEqual(host.ran, []);
  assert.ok(!page.send.gone);
});

test("the bar goes when the session closes, is left, or stops at a prompt, and the doc still asks", async () => {
  for (const leave of [(p) => p.tick(null), (p) => p.tick("blocked"), (p) => { host.state.focused = { tab: "tab9" }; p.tick("idle"); }]) {
    const page = await bar();
    leave(page);
    assert.ok(page.send.gone);
    assert.deepEqual(host.ran, []);
  }
});
