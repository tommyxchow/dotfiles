import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { tendUpdate } = await loadMod("tc-side/waiting-update.js");
const MINUTE = 60_000,
  APP = "C:/Users/you/.config/herdr-app";

test("an update that waits is asked about once it's due, or once the pointer has rested, and never one of another window", async (t) => {
  const was = globalThis.window;
  t.after(() => (globalThis.window = was));
  let x = 0,
    now = 10_000_000,
    file = null;
  globalThis.window = { mouse_position: () => ({ x, y: 0 }) };
  const ran = [];
  host.reset({
    appHome: APP,
    readTextFile: async () => file && JSON.stringify(file),
    exec: async (...what) => {
      ran.push(what.slice(0, 2));
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  const goes = async (after, moves) => {
    now += after;
    if (moves) x++;
    ran.length = 0;
    await tendUpdate(now);
    return ran.length;
  };
  assert.equal(await goes(2000, true), 0, "with nothing waiting");
  file = { app: APP.replaceAll("/", "\\"), repo: "C:\\dotfiles", since: now, due: now + 27 * MINUTE };
  assert.equal(await goes(2000, true), 0);
  assert.equal(await goes(2 * MINUTE), 0);
  assert.equal(await goes(MINUTE), 1, "the pointer has rested for three minutes");
  assert.deepEqual(ran, [["node", ["C:\\dotfiles/herdr-app/panels-wait.mjs", "go", file.app]]]);
  assert.equal(await goes(2000), 0, "once a minute");
  assert.equal(await goes(MINUTE, true), 0, "somebody is back");
  now = file.due - 2000;
  assert.equal(await goes(2000, true), 1, "it's due");
  assert.equal(await goes(-24 * 60 * MINUTE, true), 1, "the clock was put back");
  file.gaveUp = true;
  assert.equal(await goes(2 * MINUTE), 0, "HQ knows of it");
  delete file.gaveUp;
  file.app = "C:\\somewhere\\else";
  assert.equal(await goes(2 * MINUTE, true), 0);
});
