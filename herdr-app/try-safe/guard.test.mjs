import { test } from "node:test";
import assert from "node:assert/strict";
import { host } from "../test/fake-host.mjs";

const { guard } = await import("./guard.js");
const { handleLink } = await import("./link.js");

// A stand-in for Herdr's world, whose own functions must never be reached, and what the guard wrote.
function start() {
  const files = {}, real = () => assert.fail("reached the real one");
  host.reset({ writeTextFile: async (path, text) => { files[path.split("/").at(-1)] = text; } });
  const world = { __open_url: real };
  return { world, files, settle: () => new Promise((done) => setTimeout(done, 5)) };
}

test("links are written down", async () => {
  const { world, files, settle } = start();
  guard(world);
  world.__open_url("https://example.com/a"); world.__open_url("http://example.com/b");
  assert.throws(() => world.__open_url("https://"), /absolute HTTP/);
  assert.throws(() => world.__open_url("file:///C:/a"), /absolute HTTP/);
  await settle();
  assert.deepEqual(files, { ready: "", "opened.log": "https://example.com/a\nhttp://example.com/b\n" });
});

test("with a function gone it says so and never says it's ready", async () => {
  const { world, files, settle } = start();
  delete world.__open_url;
  assert.throws(() => guard(world), /no longer has __open_url/);
  await settle();
  assert.deepEqual(files, {});
});

test("a link pressed in a terminal is written down with the rest", async () => {
  const { world, files, settle } = start(), names = Object.keys(world);
  Object.assign(globalThis, world);
  try {
    assert.equal(handleLink({ link: { kind: "url", raw: "x", url: "https://example.com/t" } }), "handled");
    assert.equal(handleLink({ link: { kind: "file", raw: "a.png:3", path: null } }), "handled");
    await settle();
    assert.equal(files["opened.log"], "https://example.com/t\na.png:3\n");
  } finally { for (const name of [...names, "__trySafe"]) delete globalThis[name]; }
});
