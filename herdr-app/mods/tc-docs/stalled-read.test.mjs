// What our panels wait for while the disk gives nothing. It has a file of its own since no test before it may have read the docs.
// Run: node --test herdr-app/mods/tc-docs/stalled-read.test.mjs

import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, nested } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const PLANS = "/fake/home/.claude/plans",
  REFUSED = 1024,
  AT_REST = 160; // What all our panels wait for anyway.
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("pages that try again for ten minutes don't fill up what Herdr lets our panels wait for", async () => {
  const names = Array.from({ length: 300 }, (_, i) => `d${i}.md`);
  let open = 0,
    reads = 0,
    over = false; // Then nobody looks again, or this file would never end.
  const never = () => new Promise(() => open++);
  const cx = {
    new: (View, props) => nested(View, props, cx),
    bind_keys() {},
    notify() {},
    spawn(fn) {
      open++;
      Promise.resolve(fn(cx)).finally(() => open--);
    },
    async sleep() {
      open++;
      await (over ? new Promise(() => {}) : settle());
      open--;
    },
    focus_handle: () => ({ focus() {}, is_focused: () => false }),
    timer: { every() {}, after() {} },
  };
  host.reset({
    appHome: tempFolder("stalled-read-"),
    window: { platform: "macos", visible: true },
    shared: { "tc.docs.list": names.map((name) => ({ path: `${PLANS}/${name}`, title: name, at: Date.now() })) },
    readTextFile: () => (reads++, never()),
    exec: never,
  });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    pages = Array.from({ length: 5 }, () => new Docs());
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    for (const page of pages) page.init(null, cx);
    for (let second = 0; second < 600; second++) {
      mock.timers.tick(1000);
      for (const page of pages) page.loadAgain(cx);
      for (let i = 0; i < 5; i++) await settle();
    }
    assert.ok(reads > 200, `another page did try: ${reads}`);
    assert.ok(open <= REFUSED - AT_REST, `${open} waited for after ten minutes`);
  } finally {
    over = true;
    mock.timers.reset();
  }
});
