import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { host, loadMod } from "../test/fake-host.mjs";

const tick = () => new Promise((done) => setImmediate(done));
// Each panel has its own copy of the file, and they share what's global. `asked` is who asked Herdr itself.
async function panel() {
  const { terminals, terminalsFor, lend, follow, soon } = await loadMod("../shared/lists.js"),
    timers = [],
    drawn = [];
  const cx = {
    notify: (view = "itself") => drawn.push(view),
    spawn: (task) => task(cx),
    timer: { every: (ms, run) => timers.push({ ms, run }), after: (_ms, run) => run(cx) },
  };
  const view = { used: new Set(), own: null };
  return {
    terminals,
    soon,
    cx,
    view,
    drawn,
    lend: () => lend(view, cx),
    beat: () => timers.forEach(({ run }) => run(cx)),
    // What a draw does, as shared/motion.js has it. `row` is one in a view's list.
    draw(uses, row = null) {
      const motion = row ? { used: new Set(), own: { entity: row, list: { motion: view } } } : view;
      motion.used = new Set();
      uses(terminalsFor(motion.used));
      follow(motion, cx);
      return motion;
    },
  };
}
const one = (address, { msg = "Reading", ctx = "10% 40K/400K", ...more } = {}) => ({
  address,
  name: address,
  status: "working",
  status_ms: 1,
  report: { app: "claude-code", state: "working", msg },
  labels: { ctx, "tc.step": "build" },
  ...more,
});
const reset = (...terminals) => {
  host.reset({ terminals });
  Object.assign((globalThis.tcLists ??= { ears: new Set() }), { lender: null });
  globalThis.tcLists.ears.clear();
};

test("a view is drawn for what it shows, and not for what changes all the time on another", async () => {
  reset(one("t1"), one("t2"));
  const row = await panel(),
    names = await panel(),
    says = await panel(),
    full = await panel();
  row.lend();
  names.draw((list) => list.map((k) => [k.name, k.status, k.labels["tc.step"]]));
  says.draw((list) => list.find((k) => k.address === "t1").report.msg);
  full.draw((list) => list.map((k) => k.labels.ctx));
  const news = async (...terminals) => {
    host.state.terminals = terminals;
    row.draw(() => {}); // As Herdr does at each change.
    await tick();
    return [names, says, full].map(({ drawn }) => drawn.splice(0).length);
  };
  assert.deepEqual(await news(one("t1"), one("t2")), [0, 0, 0], "nothing new");
  assert.deepEqual(await news(one("t1", { ctx: "11% 44K/400K" }), one("t2")), [0, 0, 1]);
  assert.deepEqual(await news(one("t1", { ctx: "11% 44K/400K" }), one("t2", { msg: "Testing" })), [0, 0, 0]);
  assert.deepEqual(await news(one("t1", { msg: "Testing" }), one("t2")), [0, 1, 1]);
  assert.deepEqual(await news(one("t1", { status: "done" }), one("t2")), [1, 1, 1], "how it stands is everyone's");
  assert.deepEqual(await news(one("t1", { status: "done" })), [1, 1, 1], "and so is one that went");
  assert.equal(names.terminals().length, 1);
});

test("what only a row in a list shows draws that row", async () => {
  reset(one("t1"), one("t2"));
  const row = await panel(),
    list = await panel();
  row.lend();
  const card = list.draw((all) => all[0].labels.ctx, "the row");
  list.draw((all) => all.length);
  host.state.terminals = [one("t1", { ctx: "50% 200K/400K" }), one("t2")];
  row.draw(() => {});
  await tick();
  assert.deepEqual(list.drawn.splice(0), ["the row"]);
  card.own.gone = true;
  host.state.terminals = [one("t1", { ctx: "51% 204K/400K" }), one("t2")];
  row.draw(() => {});
  await tick();
  assert.deepEqual(list.drawn, [], "one that went is told nothing");
});

test("what wasn't there yet draws who asked for it once it comes", async () => {
  const bare = { ...one("t1"), report: { app: "claude-code", state: "working" }, labels: {} };
  reset(bare);
  const row = await panel(),
    says = await panel(),
    full = await panel();
  row.lend();
  says.draw(([k]) => k.report.msg);
  full.draw(([k]) => assert.deepEqual([k.labels.ctx, Object.keys(k.labels)], [undefined, []]));
  host.state.terminals = [{ ...bare, report: { ...bare.report, msg: "Reading" } }];
  row.draw(() => {});
  await tick();
  assert.deepEqual(
    [says, full].map(({ drawn }) => drawn.splice(0).length),
    [1, 0],
  );
  host.state.terminals = [{ ...host.state.terminals[0], labels: { ctx: "1% 4K/400K" } }];
  row.draw(() => {});
  await tick();
  assert.deepEqual(
    [says, full].map(({ drawn }) => drawn.length),
    [0, 1],
  );
});

test("a change of the list draws its view, which knows which rows look different", async () => {
  reset(one("t1"));
  const row = await panel(),
    list = await panel();
  row.lend();
  list.draw((all) => all[0].labels.ctx, "the row");
  list.draw((all) => all.length);
  host.state.terminals = [one("t1", { status: "done" })];
  row.draw(() => {});
  await tick();
  assert.deepEqual(list.drawn, ["itself"]);
});

test("with no row there, or once it's gone, a panel reads for itself", async (t) => {
  reset(one("t1"));
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const row = await panel(),
    other = await panel(),
    another = await panel();
  assert.equal(other.terminals()[0].name, "t1");
  row.lend();
  other.draw((all) => all.length);
  another.draw((all) => all.length);
  host.state.terminals = [one("t2")];
  assert.equal(other.terminals()[0].name, "t1", "what the row saw last");
  t.mock.timers.tick(4000);
  other.beat();
  t.mock.timers.tick(4000);
  other.beat();
  assert.equal(other.drawn.length, 0, "a computer that slept says nothing of the row");
  other.beat();
  await tick();
  assert.deepEqual([other.drawn.length, another.drawn.length], [1, 1], "whoever finds out tells everyone");
  assert.equal(other.terminals()[0].name, "t2");
  row.beat();
  host.state.terminals = [one("t3")];
  assert.equal(other.terminals()[0].name, "t2", "and it's heard of again");
});

test("nobody can change what another reads", async () => {
  reset(one("t1"));
  const row = await panel(),
    other = await panel();
  row.lend();
  other.terminals()[0].name = "mine";
  assert.equal(other.terminals()[0].name, "t1");
});

test("what a starting panel reads waits for the row, and for nothing once that's there", async () => {
  reset(one("t1"));
  const row = await panel(),
    other = await panel(),
    done = [];
  const later = [];
  const cx = { timer: { after: (_ms, run) => later.push(run) } };
  other.soon(cx, () => done.push("first"));
  assert.deepEqual([done.length, later.length], [0, 1]);
  row.lend();
  other.soon(cx, () => done.push("second"));
  assert.deepEqual([done, later.length], [["second"], 1]);
});

test("only this file takes the terminals from Herdr, and only one-read.js writes to shared state", () => {
  const root = new URL("../", import.meta.url),
    files = ["shared", ...readdirSync(new URL("mods", root)).map((mod) => `mods/${mod}`)].flatMap((folder) =>
      readdirSync(new URL(folder, root))
        .filter((name) => name.endsWith(".js"))
        .map((name) => `${folder}/${name}`),
    );
  const takes = (what) =>
    files.filter((file) => {
      const [, names = ""] = /import \{([^}]*)\} from "herdr";/.exec(readFileSync(new URL(file, root), "utf8")) ?? [];
      return names.split(",").some((name) => name.trim().split(" as ")[0] === what);
    });
  assert.deepEqual(takes("terminals"), ["shared/lists.js"]);
  assert.deepEqual(takes("setShared"), ["shared/one-read.js"]);
});
