import { test } from "node:test";
import assert from "node:assert/strict";
import { host } from "../test/fake-host.mjs";

const { guard, hold, holds } = await import("./guard.js");
const { handleLink } = await import("./link.js");

// A stand-in for Herdr's world, whose own functions must never be reached, and what the guard wrote.
function start() {
  const files = {},
    ran = [],
    real = () => assert.fail("reached the real one");
  host.reset({
    writeTextFile: async (path, text) => {
      files[path.split("/").at(-1)] = text;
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
  return { world, files, ran, settle: () => new Promise((done) => setTimeout(done, 5)) };
}

test("links and copies are written down, and the last copy reads back", async () => {
  const { world, files, settle } = start();
  guard(world);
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
  guard(world);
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
  guard(world);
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

test("a file handed to its usual program is written down, and never opens on the person's screen", async () => {
  const { world, files, ran, settle } = start();
  guard(world);
  await world.__host_async_call("herdr", "exec", "powershell", ["-Command", "Invoke-Item -LiteralPath 'C:\\a.pdf'"]);
  await world.__host_async_call("herdr", "exec", "open", ["/a.pdf"]);
  await settle();
  assert.deepEqual(ran, []);
  assert.equal(files["opened.log"], "Invoke-Item -LiteralPath 'C:\\a.pdf'\n/a.pdf\n");
});

test("with a function gone it says so and never says it's ready", async () => {
  const { world, files, settle } = start();
  delete world.__open_url;
  assert.throws(() => guard(world), /no longer has __open_url/);
  await settle();
  assert.deepEqual(files, {});
});

test("a link pressed in a terminal is written down with the rest", async () => {
  const { world, files, settle } = start(),
    names = Object.keys(world);
  Object.assign(globalThis, world);
  try {
    assert.equal(handleLink({ link: { kind: "url", raw: "x", url: "https://example.com/t" } }), "handled");
    assert.equal(handleLink({ link: { kind: "file", raw: "a.png:3", path: null } }), "handled");
    await settle();
    assert.equal(files["opened.log"], "https://example.com/t\na.png:3\n");
  } finally {
    for (const name of [...names, "__trySafe"]) delete globalThis[name];
  }
});

test("what a panel reads can be held back, and only that: not a write, a key, or anything once it's over", async () => {
  const { world, ran } = start(),
    waits = [];
  globalThis.localStorage.removeItem("hold");
  guard(world);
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

test("what Herdr gives back for a watched folder can still be cancelled", () => {
  const { world } = start(),
    watch = Object.assign(Promise.resolve([]), { cancel() {} });
  world.__host_async_call = () => watch;
  guard(world);
  assert.equal(world.__host_async_call("herdr", "watchFolder", "C:/a"), watch);
});
