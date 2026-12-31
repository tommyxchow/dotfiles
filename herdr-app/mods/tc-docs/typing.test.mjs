import { test } from "node:test";
import assert from "node:assert/strict";
import { dress } from "../../shared/look.js";
import { host, loadMod, find, text, theme } from "../../test/fake-host.mjs";

const NAV = { name: "nav", address: "t7" },
  DOC = { path: "/docs/a.md", hash: "h1" };
// The session's tab comes up on the second look, as Herdr's does.
async function start({ status = "idle", shown = true, clipboard = "mine" } = {}) {
  const notes = [],
    clip = { text: clipboard, all: [] };
  host.reset({
    terminals: [{ address: "t7", name: "nav", state: "live", report: {}, status }],
    panes: [{ pane: "p1", terminal: "t7", tab: "tab2" }],
    focused: { tab: "tab1", terminal: null },
    notify: (note) => notes.push(note),
  });
  let slept = 0;
  const cx = {
    bind_keys() {},
    ticks: [],
    timer: { every: (_ms, fn) => cx.ticks.push(fn) },
    notify() {},
    stop_propagation() {},
    spawn: (fn) => fn(cx),
    read_from_clipboard: () => clip.text,
    write_to_clipboard: (words) => {
      clip.text = words;
      clip.all.push(words);
    },
    sleep: async () => {
      slept += 1;
      if (shown && slept === 1) host.state.focused = { tab: "tab2", terminal: "t7" };
    },
  };
  const typing = await loadMod("tc-docs/typing.js");
  return { ...typing, cx, notes, clip, ran: () => host.ran.map(([name]) => name) };
}

test("words are pasted once the session is on screen, unsent, and the clipboard comes back", async () => {
  const { typeInto, cx, clip, ran } = await start();
  assert.equal(await typeInto(NAV, "yes", null, cx), true);
  assert.deepEqual(ran(), ["pane.focus", "terminal.paste"]);
  assert.deepEqual(clip.all, ["yes", "mine"]);
});

// As `hc` lists a terminal whose agent has quit: what started there is a shell, and that's what it names.
const QUIT = { agent: "pwsh.exe", report: null, status: null, program: { name: "pwsh", shell: true, agent: false } };
test("nothing is typed into a shell its agent left behind, and a bar still up over it doesn't press Enter", async () => {
  const { typeInto, cx, notes, clip, ran } = await start();
  Object.assign(host.state.terminals[0], QUIT);
  assert.equal(await typeInto(NAV, "git push", null, cx), false);
  assert.deepEqual([ran(), clip.text], [["pane.focus"], "git push"]);
  assert.match(notes[0].title, /Couldn't type into Nav/);
  host.state.props = { to: NAV, doc: DOC, said: null, overlay: 1 };
  const { SendBar } = await loadMod("tc-docs/typing.js"),
    bar = new SendBar(cx);
  bar.opened = 0;
  await bar.send(cx);
  assert.equal(ran().includes("terminal.send_key"), false);
});

test("something copied meanwhile is left on the clipboard", async () => {
  const { typeInto, cx, clip } = await start(),
    sleep = cx.sleep;
  cx.sleep = async (ms) => {
    await sleep(ms);
    if (host.ran.some(([name]) => name === "terminal.paste")) clip.text = "newer";
  };
  await typeInto(NAV, "yes", null, cx);
  assert.equal(clip.text, "newer");
});

test("a copied picture is kept in a file for the paste and put back after, and says where it is when that fails", async () => {
  for (const [code, says] of [
    [0, null],
    [4, null], // Something else was copied since.
    [1, /^It's in .*held-picture-\d+\.png$/],
  ]) {
    const { typeInto, cx, clip, notes } = await start({ clipboard: undefined }),
      did = [];
    clip.text = undefined; // As Herdr says it of a picture.
    host.state.exec = async (_command, args) => {
      const back = /SetDataObject/.test(args.join(" "));
      did.push(back ? "back" : "kept");
      return { code: back ? code : 0, stdout: "", stderr: "" };
    };
    await typeInto(NAV, "yes", null, cx);
    assert.deepEqual(did, ["kept", "back"]);
    assert.deepEqual(clip.all, ["yes"]);
    assert.equal(notes.length, says ? 1 : 0);
    if (says) assert.match(notes[0].body, says);
  }
});

for (const [why, state] of [
  ["at a permission prompt", { status: "blocked" }],
  ["that never comes on screen", { shown: false }],
]) {
  test(`nothing is typed into a session ${why}: the words are copied and a note says so`, async () => {
    const { typeInto, cx, clip, notes, ran } = await start(state);
    assert.equal(await typeInto(NAV, "yes", null, cx), false);
    assert.ok(!ran().includes("terminal.paste"));
    assert.equal(clip.text, "yes");
    assert.match(notes[0].body, /copied/);
  });
}

for (const [what, change] of [
  [
    "a permission prompt comes up",
    () => {
      host.state.terminals[0].status = "blocked";
    },
  ],
  [
    "the agent leaves a plain shell",
    () => {
      host.state.terminals[0].report = null;
    },
  ],
  [
    "its pane shows another terminal",
    () => {
      host.state.focused.shown = "t9";
    },
  ],
]) {
  test(`nothing is typed when ${what} during the wait`, async () => {
    const { typeInto, cx, ran } = await start(),
      sleep = cx.sleep;
    cx.sleep = async (ms) => {
      await sleep(ms);
      change();
    };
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
  await typeInto(NAV, "yes", DOC, cx);
  assert.equal(clip.text, "yes");
  assert.equal(host.ran.find(([name]) => name === "openOverlay")[1].props.copied, true);
});

test("without a doc there's no bar, so a note says the words stay copied", async () => {
  const { typeInto, cx, clip, notes, ran } = await start({ clipboard: undefined });
  clip.text = undefined;
  await typeInto(NAV, "yes", null, cx);
  assert.ok(!ran().includes("openOverlay"));
  assert.match(notes[0].body, /still copied/);
});

test("a second bar takes the first one's place", async () => {
  const { typeInto, cx } = await start();
  await typeInto(NAV, "yes", DOC, cx);
  const first = `overlay-${host.ran.length}`;
  await typeInto(NAV, "no", DOC, cx);
  assert.equal(host.state.closed, first);
});

test("the bar is over the session, clear of the panels that are open, at any zoom", async () => {
  const at = async (blocks, zoom = 1) => {
    const { typeInto, cx } = await start();
    host.state.settings = { ...host.state.settings, zoom };
    host.state.layout = { id: "root", children: blocks };
    await typeInto(NAV, "yes", DOC, cx);
    return host.ran.findLast(([name]) => name === "openOverlay")[1].at.x;
  };
  const side = { id: "sidebar", size: { px: 300 } },
    panel = { id: "panel", size: { px: 500 } };
  const alone = await at([side]);
  assert.equal(await at([side, panel]), alone - 250);
  assert.equal(await at([side, { ...panel, hidden: true }]), alone);
  assert.equal(await at([{ ...side, hidden: true }]), alone - 150);
  const [near, far] = [await at([{ ...side, hidden: true }], 1.5), await at([side], 1.5)];
  assert.equal(far - near, 225);
});

async function bar(status = "idle") {
  const page = await start({ status }),
    realNow = Date.now;
  host.state.focused = { tab: "tab2", terminal: "t7" };
  host.state.props = { part: "send", to: NAV, said: "“yes”", doc: DOC, overlay: "o1" };
  let box = "draft";
  host.state.boxes = () => box;
  const send = new page.SendBar(page.cx),
    draw = () => send.render(dress(theme()));
  return {
    ...page,
    send,
    draw,
    boxIs(now) {
      box = now;
    },
    later(ms) {
      const at = realNow() + ms;
      Date.now = () => at;
    },
    back() {
      Date.now = realNow;
    },
    tick(next) {
      host.state.terminals = next ? [{ address: "t7", name: "nav", state: "live", report: {}, status: next }] : [];
      return Promise.all(page.cx.ticks.map((fn) => fn(page.cx)));
    },
  };
}
const press = async (page) => {
  find(page.draw(), "send-now").handlers.on_click({}, page.cx);
  await new Promise(setImmediate);
};

test("the send bar gives the whole recipient when a wide name is cut", async () => {
  const page = await bar();
  page.send.to = { ...NAV, name: "w".repeat(28) };
  const { Motion } = await import("../../shared/motion.js");
  const motion = new Motion();
  const drawn = page.send.render(dress(motion.on(theme(), page.cx)));
  assert.ok(find(drawn, "send-recipient").tipLayer);
  assert.match(text(drawn), /Ww{27}.*Send/);
});

test("Send presses Enter and marks the doc done, but not for the second half of a double click", async () => {
  const page = await bar();
  try {
    assert.match(text(page.draw()), /Typed “yes” into.*Nav.*Send.*Enter/);
    await press(page);
    assert.deepEqual(host.ran, []);
    page.later(600);
    await press(page);
    await press(page);
    assert.deepEqual(host.ran, [
      ["terminal.send_key", { keys: "enter", terminal: "t7" }],
      [`tc-docs.step-sent=${JSON.stringify({ path: "/docs/a.md", hash: "h1" })}`, undefined],
    ]);
  } finally {
    page.back();
  }
});

test("Send presses nothing while the words are open in an editor, and says so", async () => {
  const page = await bar();
  try {
    page.later(600);
    page.boxIs("editor");
    await press(page);
    assert.deepEqual(host.ran, []);
    assert.match(text(page.draw()), /Close what's open in.*Nav.*Send/);
    page.boxIs("draft");
    await press(page);
    assert.equal(host.ran[0][1].keys, "enter");
  } finally {
    page.back();
  }
});

test("Send presses Enter for an agent whose box nothing here can read", async () => {
  const page = await bar();
  try {
    page.later(600);
    page.boxIs("none");
    await press(page);
    assert.deepEqual(host.ran[0], ["terminal.send_key", { keys: "enter", terminal: "t7" }]);
  } finally {
    page.back();
  }
});

test("the bar goes once the session starts working, and the doc still asks, since the words may not be why", async () => {
  const page = await bar();
  page.tick("idle");
  assert.ok(!page.send.gone);
  page.tick("working");
  assert.ok(page.send.gone);
  assert.deepEqual(host.ran, []);
});

test("Enter is pressed once, even when marking the doc done fails", async () => {
  const page = await bar(),
    keys = [];
  host.state.hc = async (args) => {
    keys.push(args);
    return { code: 0 };
  };
  host.state.terminals[0].status = "working";
  const ran = host.ran;
  host.ran = {
    push(one) {
      ran.push(one);
      if (/step-sent/.test(one[0])) throw new Error("no page listening");
    },
  };
  try {
    page.later(600);
    await assert.rejects(page.send.send(page.cx));
    await page.send.send(page.cx);
    assert.deepEqual([ran.filter(([name]) => name === "terminal.send_key").length, keys.length], [1, 0]);
  } finally {
    page.back();
    host.ran = ran;
  }
});

test("the bar stays while a busy session finishes, also with the keyboard on something of ours", async () => {
  const page = await bar("working");
  host.state.focused = { tab: "tab2", terminal: null, shown: null };
  page.tick("done");
  assert.deepEqual(host.ran, []);
  assert.ok(!page.send.gone);
});

test("the bar goes when the session closes, is left, has another over it or stops at a prompt, and the doc still asks", async () => {
  for (const leave of [
    (p) => p.tick(null),
    (p) => p.tick("blocked"),
    (p) => {
      host.state.focused = { tab: "tab9" };
      return p.tick("idle");
    },
    (p) => {
      host.state.focused = { tab: "tab2", terminal: "t7", shown: "t9" };
      return p.tick("working");
    },
  ]) {
    const page = await bar();
    await leave(page);
    assert.ok(page.send.gone);
    assert.deepEqual(host.ran, []);
  }
});

test("the bar of a busy session goes once its box is empty, or after a while with nothing done", async () => {
  const page = await bar("working");
  try {
    await page.tick("working");
    assert.ok(!page.send.gone);
    page.boxIs("empty");
    await page.tick("working");
    assert.ok(page.send.gone);
    const left = await bar("working");
    left.later(600_000);
    await left.tick("working");
    assert.ok(left.send.gone);
  } finally {
    page.back();
  }
});

test("Send presses nothing once another session is over this one", async () => {
  const page = await bar("working");
  try {
    page.later(600);
    host.state.focused = { tab: "tab2", terminal: "t7", shown: "t9" };
    await press(page);
    assert.ok(page.send.gone);
    assert.deepEqual(host.ran, []);
  } finally {
    page.back();
  }
});
