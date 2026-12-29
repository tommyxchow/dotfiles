import { test } from "node:test";
import assert from "node:assert/strict";
import { host } from "../test/fake-host.mjs";

const { guard, hold, holds } = await import("./guard.js");
const { handleLink } = await import("./link.js");
const { Clicks } = await import("../shared/work-rows.js");

// As in main.js, each new guard view starts a listener. Only the fake host delivers its commands.
function mount(world) {
  guard(world).listen();
}

// A stand-in for Herdr's world, whose own functions must never be reached, and what the guard wrote.
function start() {
  const files = {},
    ran = [],
    real = () => assert.fail("reached the real one"),
    name = (path) => path.split("/").at(-1);
  host.reset({
    readTextFile: async (path) => files[name(path)] ?? null,
    writeTextFile: async (path, text, expected = null) => {
      // Herdr's mod_files::write: omitted or null means create only, even for an empty file.
      if ((files[name(path)] ?? null) !== expected) throw new Error("The file changed outside Herdr");
      files[name(path)] = text;
    },
  });
  const world = {
    __open_url: real,
    __clipboard_write_text: real,
    __clipboard_read_text: real,
    __host_async_call: async (...args) => {
      ran.push(args);
      return { code: 0 };
    },
  };
  async function settle() {
    for (const call of host.ran.splice(0)) {
      assert.deepEqual(call, ["try-safe.flush", undefined]);
      host.command("flush");
      await Promise.resolve();
    }
    // All fake writes are microtasks, except when a test holds one.
    await new Promise((done) => setImmediate(done));
  }
  return { world, files, ran, settle };
}

test("links and copies are written down, and the last copy reads back", async () => {
  const { world, files, settle } = start();
  mount(world);
  assert.equal(world.__clipboard_read_text(), undefined, "it starts with nothing copied, not with what the person has");
  world.__open_url("https://example.com/a");
  world.__open_url("http://example.com/b");
  world.__clipboard_write_text("one");
  world.__clipboard_write_text("two\nlines");
  assert.equal(world.__clipboard_read_text(), "two\nlines");
  assert.throws(() => world.__open_url("https://"), /absolute HTTP/);
  assert.throws(() => world.__open_url("file:///C:/a"), /absolute HTTP/);
  await settle();
  assert.deepEqual(files, {
    ready: "",
    "opened.log": "https://example.com/a\nhttp://example.com/b\n",
    "copied.txt": "two\nlines",
  });
});

test("a tool that would copy isn't run, and every other program is", async () => {
  const { world, files, ran, settle } = start();
  mount(world);
  const run = (...args) => world.__host_async_call("herdr", "exec", ...args);
  await run("powershell", ["-Command", "[Windows.Clipboard]::SetDataObject($data, $true)"], {});
  await run("osascript", ["-e", "$.NSPasteboard.generalPasteboard"]);
  await run("pbcopy");
  assert.deepEqual(ran, []);
  await run("rg", ["Set-Clipboard"]);
  await run("powershell", ["-Command", "Get-ChildItem"]);
  await world.__host_async_call("herdr", "hc", ["ls"]);
  assert.equal(ran.length, 3);
  await settle();
  assert.match(files["copied.txt"], /copied by pbcopy/);
});

test("a notification of the system's is written down, and never comes up on the person's screen", async () => {
  const { world, files, ran, settle } = start();
  mount(world);
  await world.__host_async_call("herdr", "exec", "powershell", [
    "-Command",
    "[ToastNotificationManager]::Show($toast)",
  ]);
  await world.__host_async_call("herdr", "exec", "osascript", [
    "-e",
    "display notification (item 2 of argv)",
    "nav",
    "Push?",
  ]);
  await settle();
  assert.deepEqual(ran, []);
  assert.match(files["told.txt"], /ToastNotification[^]*"nav","Push\?"/);
});

test("a reload can strand a notification after it lands without blocking links or copies", async () => {
  const { world, files, ran, settle } = start(),
    write = host.state.writeTextFile;
  // Like Herdr's contextMembers, made before the swap and looking up each function at call time.
  const cx = {
    open_url: (url) => world.__open_url(String(url)),
    write_to_clipboard: (text) => world.__clipboard_write_text(String(text)),
    read_from_clipboard: () => world.__clipboard_read_text(),
    notify() {},
    timer: { after() {} },
  };
  host.state.writeTextFile = async (path, ...args) => {
    await write(path, ...args);
    if (path.endsWith("/told.txt")) return new Promise(() => {});
  };
  mount(world);
  await settle();
  assert.equal(files.ready, "");
  await world.__host_async_call("herdr", "exec", "powershell", ["ToastNotification"]);
  await settle();
  assert.equal(files["told.txt"], '["ToastNotification"]\n');
  const reloaded = await import("./guard.js?reload");
  host.reset(host.state); // The old listener is gone; the guard and its queues survive.
  reloaded.guard(world).listen();
  const url = "https://example.com/code";
  for (const id of ["sidebar", "Home"]) {
    const clicks = new Clicks();
    clicks.go({ id, url }, cx, () => assert.fail("unexpected session switch"));
    assert.equal(clicks.says(id), "Opening…");
  }
  cx.write_to_clipboard("safe");
  assert.equal(cx.read_from_clipboard(), "safe");
  await settle();
  assert.equal(files["opened.log"], `${url}\n${url}\n`);
  assert.equal(files["copied.txt"], "safe");
  assert.deepEqual(ran, []);
});

test("a missing completion holds later copies in order across a panel reload, even if the first landed", async () => {
  const { world, files, ran, settle } = start(),
    write = host.state.writeTextFile,
    completion = Promise.withResolvers(),
    attempts = [];
  host.state.writeTextFile = async (path, text, expected) => {
    if (path.endsWith("/copied.txt")) attempts.push(text);
    await write(path, text, expected);
    if (text === "first") await completion.promise;
  };
  mount(world);
  world.__clipboard_write_text("first");
  await settle();
  assert.equal(files["copied.txt"], "first");
  host.reset(host.state);
  mount(world);
  world.__clipboard_write_text("second");
  world.__open_url("https://example.com/code");
  await settle();
  assert.deepEqual(attempts, ["first"]);
  assert.equal(files["copied.txt"], "first");
  assert.equal(world.__clipboard_read_text(), "second");
  assert.equal(files["opened.log"], "https://example.com/code\n");
  assert.deepEqual(ran, []);
  // Disposal can leave it here forever. Only a real completion lets the next copy proceed.
  completion.resolve();
  await settle();
  assert.deepEqual(attempts, ["first", "second"]);
  assert.equal(files["copied.txt"], "second");
});

test("a menu can close before the first read and the guard still records the whole burst", async () => {
  const { world, files, settle } = start(),
    read = host.state.readTextFile,
    write = host.state.writeTextFile,
    copies = [];
  mount(world);
  await settle();
  let inMenu = true;
  host.state.readTextFile = (path) => (inMenu ? new Promise(() => {}) : read(path));
  host.state.writeTextFile = async (path, text, expected) => {
    await write(path, text, expected);
    if (path.endsWith("/copied.txt")) copies.push(text);
  };
  world.__clipboard_write_text("first");
  world.__clipboard_write_text("second");
  world.__clipboard_write_text("last");
  world.__open_url("https://example.com/menu");
  // Drain the caller's microtasks before the host delivers commands to the guard.
  await new Promise((done) => setImmediate(done));
  inMenu = false;
  await settle();
  assert.deepEqual(copies, ["first", "second", "last"]);
  assert.equal(files["copied.txt"], "last");
  assert.equal(files["opened.log"], "https://example.com/menu\n");
});

test("a refused wake-up never marks ready or falls through, and a new listener drains the queue once", async () => {
  const { world, files, ran, settle } = start();
  host.refuse = () => true;
  try {
    mount(world);
    world.__open_url("https://example.com/refused");
    await world.__host_async_call("herdr", "exec", "pbcopy");
    await settle();
    assert.deepEqual(files, {});
    assert.deepEqual(ran, []);
  } finally {
    delete host.refuse;
  }
  host.reset(host.state);
  mount(world);
  await settle();
  assert.deepEqual(files, {
    ready: "",
    "opened.log": "https://example.com/refused\n",
    "copied.txt": "[a picture, or words, copied by pbcopy]",
  });
});

test("a file handed to its usual program is written down, and never opens on the person's screen", async () => {
  const { world, files, ran, settle } = start();
  mount(world);
  await world.__host_async_call("herdr", "exec", "powershell", ["-Command", "Invoke-Item -LiteralPath 'C:\\a.pdf'"]);
  await world.__host_async_call("herdr", "exec", "open", ["/a.pdf"]);
  await settle();
  assert.deepEqual(ran, []);
  assert.equal(files["opened.log"], "Invoke-Item -LiteralPath 'C:\\a.pdf'\n/a.pdf\n");
});

test("with a function gone it says so and never says it's ready", async () => {
  const { world, files, settle } = start();
  delete world.__open_url;
  assert.throws(() => mount(world), /no longer has __open_url/);
  await settle();
  assert.deepEqual(files, {});
});

test("a terminal handler finishes its record before its runtime closes, without marking the panels ready", async () => {
  // No panel globals: Herdr starts each handler in a fresh runtime.
  const { files } = start();
  assert.equal(await handleLink({ link: { kind: "url", raw: "x", url: "https://example.com/t" } }), "handled");
  assert.deepEqual(files, { "opened.log": "https://example.com/t\n" });
  assert.equal(await handleLink({ link: { kind: "file", raw: "a.png:3", path: null } }), "handled");
  assert.equal(files["opened.log"], "https://example.com/t\na.png:3\n");
});

test("a terminal link stays handled when recording fails, even with no panel wrappers", async () => {
  const { files, ran } = start();
  let attempts = 0;
  host.state.writeTextFile = async () => {
    attempts++;
    throw new Error("disk full");
  };
  assert.equal(await handleLink({ link: { url: "https://example.com/fail" } }), "handled");
  assert.equal(attempts, 1);
  host.state.readTextFile = () => {
    throw new Error("missing host binding");
  };
  assert.equal(await handleLink({ link: { raw: "file.pdf" } }), "handled");
  assert.equal(attempts, 1);
  assert.deepEqual(files, {});
  assert.deepEqual(ran, []);
});

test("a terminal still consumes the click if every append conflicts", async () => {
  const { files } = start();
  let attempts = 0;
  host.state.writeTextFile = async () => {
    if (++attempts > 3) throw new Error("too many attempts");
    throw new Error("`herdr.writeTextFile`: The file changed while saving.");
  };
  assert.equal(await handleLink({ link: { raw: "file.pdf" } }), "handled");
  assert.equal(attempts, 3);
  assert.deepEqual(files, {});
});

test("a panel and a terminal racing to append keep both records, in commit order", async () => {
  const { world, files, settle } = start(),
    write = host.state.writeTextFile,
    delayed = Promise.withResolvers();
  files["opened.log"] = "before reload\n";
  host.state.writeTextFile = async (path, text, expected) => {
    if (text.endsWith("/panel\n")) await delayed.promise;
    await write(path, text, expected);
  };
  mount(world);
  world.__open_url("https://example.com/panel");
  world.__open_url("https://example.com/next");
  await settle();
  assert.equal(files["opened.log"], "before reload\n");
  assert.equal(await handleLink({ link: { url: "https://example.com/terminal" } }), "handled");
  assert.equal(files["opened.log"], "before reload\nhttps://example.com/terminal\n");
  delayed.resolve();
  await settle();
  assert.equal(
    files["opened.log"],
    "before reload\nhttps://example.com/terminal\nhttps://example.com/panel\nhttps://example.com/next\n",
  );
});

test("a stale copy cannot overwrite a newer one, and a failed write never runs the tool", async () => {
  const { world, files, ran, settle } = start(),
    write = host.state.writeTextFile;
  files["copied.txt"] = "";
  let attempts = 0;
  host.state.writeTextFile = async (path, text, expected) => {
    if (path.endsWith("/copied.txt")) {
      attempts++;
      if (text === "stale") files["copied.txt"] = "newer";
      if (text.includes("pbcopy")) throw new Error("disk full");
    }
    await write(path, text, expected);
  };
  mount(world);
  world.__clipboard_write_text("stale");
  await world.__host_async_call("herdr", "exec", "pbcopy");
  await settle();
  assert.equal(attempts, 2);
  assert.equal(files["copied.txt"], "newer");
  assert.deepEqual(ran, []);
  world.__clipboard_write_text("after");
  await settle();
  assert.equal(files["copied.txt"], "after");
});

test("holding panel reads cannot hold the read needed to record a copy", async () => {
  const { world, files, settle } = start(),
    read = host.state.readTextFile,
    waits = [];
  // Like Herdr's generated bindings, resolve the host function when called.
  world.__host_async_call = (from, name, path) => {
    assert.deepEqual([from, name], ["herdr", "readTextFile"]);
    return read(path);
  };
  host.state.readTextFile = (path) => world.__host_async_call("herdr", "readTextFile", path);
  mount(world);
  holds((ms) => new Promise((done) => waits.push([ms, done])));
  await settle();
  host.command("hold=3");
  await settle();
  try {
    world.__clipboard_write_text("now");
    await settle();
    assert.equal(files["copied.txt"], "now");
    const panel = host.state.readTextFile("a.md");
    assert.equal(waits.length, 1);
    assert.equal(waits[0][0], 3000, "flush preserved the hold");
    waits[0][1]();
    await panel;
  } finally {
    hold("0");
  }
});

test("what a panel reads can be held back, and only that: not a write, a key, or anything once it's over", async () => {
  const { world, ran } = start(),
    waits = [];
  globalThis.localStorage.removeItem("hold");
  mount(world);
  holds((ms) => new Promise((done) => waits.push([ms, done])));
  const names = () => ran.map(([, name]) => name).filter((name) => name !== "writeTextFile");
  hold("3");
  const read = world.__host_async_call("herdr", "exec", "git", ["status"]);
  await world.__host_async_call("herdr", "watchFolder", "C:/a");
  await world.__host_async_call("herdr", "hc", ["keys", "t1", "y"]);
  assert.deepEqual(names(), ["watchFolder", "hc"]);
  assert.equal(waits[0][0], 3000);
  waits[0][1]();
  await read;
  assert.deepEqual(names(), ["watchFolder", "hc", "exec"]);
  holds((ms) => new Promise((done) => waits.push([ms, done]))); // As after a start.
  world.__host_async_call("herdr", "hc", ["ls"]);
  assert.equal(waits.length, 2, "it's kept over a start");
  hold("0");
  await world.__host_async_call("herdr", "readTextFile", "a.md");
  assert.equal(waits.length, 2);
});

test("a slow reader leaves the other five alone, even on reopening", () => {
  const { world } = start(),
    waits = [];
  mount(world);
  const calls = {
    machine: ["exec", "node", ["tc-side/machine.mjs", "now"]],
    log: ["readTextFile", "a/.local/state/activity/day.jsonl"],
    docs: ["readTextFile", "a/docs/order/plan.md"],
    git: ["exec", "git", ["status"]],
    reviews: ["exec", "node", ["tc-side/reviews.mjs"]],
    sessions: ["hc", ["ls"]],
  };
  for (const reader of Object.keys(calls)) {
    hold(`3:${reader}`);
    holds((ms) => new Promise(() => waits.push(ms)));
    for (const [name, call] of Object.entries(calls)) {
      world.__host_async_call("herdr", ...call);
      assert.deepEqual(waits.splice(0), name === reader ? [3000] : [], name);
    }
    world.__host_async_call("herdr", "readTextFile", "a/.local/state/hq/board.md");
    assert.deepEqual(waits.splice(0), [], "the board isn't the Docs reader");
  }
  hold("0");
});

test("what Herdr gives back for a watched folder can still be cancelled", () => {
  const { world } = start(),
    watch = Object.assign(Promise.resolve([]), { cancel() {} });
  world.__host_async_call = () => watch;
  mount(world);
  assert.equal(world.__host_async_call("herdr", "watchFolder", "C:/a"), watch);
});
