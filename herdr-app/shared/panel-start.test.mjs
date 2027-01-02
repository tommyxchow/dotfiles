import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { lookAtStarts } = await loadMod("../shared/panel-start.js");
const cut = (mod) => `mod ${mod}: Error blocking on a promise resulted in a dead lock`;
const NOW = Date.now();

// A window where `errors` is what Herdr says of its panels, which may change, and whose saves are kept.
function windowWith(t, errors = [cut("tc-side")]) {
  const files = new Map(),
    its = { errors, files, saves: [], looks: 0, now: NOW, saved: true };
  delete globalThis.tcStarts;
  const { tcEngine, tcClearing } = globalThis;
  globalThis.tcEngine = Object.assign(tcEngine, {
    busy: 0,
    sound: true,
    exhausted: false,
    restarting: false,
    ownAt: 0,
  });
  globalThis.tcClearing = { left: 100 };
  t.after(() => Object.assign(globalThis, { tcClearing }));
  host.reset({
    exec: async (command) => {
      if (command === "node") return { code: 0, stdout: its.saved ? "saved" : "" };
      its.looks++;
      if (its.fails) return { code: 1, stdout: "" };
      return { code: 0, stdout: JSON.stringify({ errors: its.errors, overlays: [] }) };
    },
    readTextFile: async (path) => files.get(path) ?? null,
    writeTextFile: async (path, text, was) => {
      assert.equal(was ?? null, files.get(path) ?? null);
      files.set(path, text);
      const [, mod] = path.match(/mods\/([^/]+)\/start\.json$/) ?? [];
      if (mod) its.saves.push(mod);
    },
  });
  host.state.window.active = false;
  const cx = { sleep: async () => {}, spawn: () => {}, timer: { after: () => ({ cancel() {} }) } };
  // Looks for as long as there's a next one, and says when the last was.
  its.run = async (until = Infinity) => {
    for (let next = 4000; next !== null && its.now - NOW < until;) {
      its.now += next;
      next = await lookAtStarts(cx, its.now);
    }
    return its.now - NOW;
  };
  its.look = (now) => lookAtStarts(cx, now);
  return its;
}

test("a panel whose copy Herdr cut off twice is loaded again within seconds of the start", async (t) => {
  const its = windowWith(t);
  await its.run(4000);
  assert.deepEqual(its.saves, ["tc-side"], "at the first look, four seconds after the start");
  its.errors = [];
  await its.run();
  assert.deepEqual(its.saves, ["tc-side"], "and once it's there it's left alone");
  assert.match(its.files.get("/fake/herdr-app/herdr-errors.jsonl"), /loaded again, 1 of 3/);
});

test("any of the panels is, each up to three times", async (t) => {
  const its = windowWith(t, [cut("tc-side"), cut("tc-tabs"), cut("tc-docs")]);
  await its.run();
  for (const mod of ["tc-side", "tc-tabs", "tc-docs"])
    assert.equal(its.saves.filter((one) => one === mod).length, 3, mod);
  assert.equal(its.saves.length, 9);
});

test("with all of them there it looks four times in the first minutes, and then never again", async (t) => {
  const its = windowWith(t, []);
  assert.ok((await its.run()) <= 64_000);
  assert.equal(its.looks, 4);
  assert.equal(await its.look(its.now + 3_600_000), null);
  assert.equal(its.looks, 4);
  const broken = windowWith(t, []);
  broken.fails = true;
  await broken.run();
  assert.equal(broken.looks, 4, "nor does a Herdr that can't say keep it busy");
});

test("other errors, and a panel that isn't ours, load nothing again", async (t) => {
  const its = windowWith(t, [
    "mod tc-side: interrupted",
    "mod tc-side: x is not defined",
    cut("agents"),
    cut("tc-../x"),
  ]);
  await its.run();
  assert.deepEqual(its.saves, []);
});

test("several copies look as one", async (t) => {
  const its = windowWith(t);
  await Promise.all([its.look(NOW + 4000), its.look(NOW + 4000), its.look(NOW + 4001)]);
  assert.equal(its.looks, 2, "one for what failed and one for what lies over the window");
  assert.deepEqual(its.saves, ["tc-side"]);
});

test("a look that's ended by the very reload it asked for leaves nothing in the way of the next one", async (t) => {
  const its = windowWith(t, [cut("tc-side"), cut("tc-tabs")]),
    write = host.state.writeTextFile;
  host.state.writeTextFile = async (path, ...rest) => {
    await write(path, ...rest);
    if (path.endsWith("/tc-side/start.json")) return new Promise(() => {}); // Nothing of that copy runs any more.
  };
  void its.look(NOW + 4000);
  for (let i = 0; i < 20; i++) await new Promise(setImmediate);
  assert.deepEqual(its.saves, ["tc-side"]);
  its.errors = [cut("tc-tabs")];
  await its.look(NOW + 8000);
  assert.deepEqual(its.saves, ["tc-side", "tc-tabs"], "a new copy goes on four seconds later");
});

test("words that aren't on disk yet hold it, without using up a try, and it asks less and less often", async (t) => {
  const its = windowWith(t);
  its.saved = false;
  await its.run(600_000);
  assert.deepEqual(its.saves, []);
  assert.ok(its.looks <= 2 * 16, `${its.looks} looks in ten minutes`);
  its.saved = true;
  await its.run(700_000);
  assert.equal(its.saves[0], "tc-side");
});

test("a file of that name that isn't ours is never replaced", async (t) => {
  const its = windowWith(t);
  its.files.set("/fake/herdr-app/mods/tc-side/start.json", "{}");
  await its.run();
  assert.deepEqual(its.saves, []);
});
