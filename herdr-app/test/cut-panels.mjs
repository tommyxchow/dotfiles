// Loads every panel of a folder bundle-mods.mjs wrote, and fails when one doesn't come out whole: node herdr-app/test/cut-panels.mjs <folder>
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadMod } from "./fake-host.mjs";

const from = process.argv[2],
  panels = readdirSync(from).filter((name) => existsSync(join(from, name, "main.js")));
// Reads between pieces count against Herdr's roughly 500 ms limit for loading a panel.
const batches = [];
let reading = false;
let broken;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("./.pieces/")) {
      if (!reading) {
        reading = true;
        batches.push([]);
        queueMicrotask(() => (reading = false));
      }
      batches.at(-1).push(specifier.slice("./.pieces/".length));
      if (specifier === broken) throw new Error("missing piece");
    }
    return next(specifier, context);
  },
});
let cut = 0,
  early = 0;
// The sidebar's and Docs' first copies in an engine are empty and read their code a piece at a time, or Herdr cuts them off on a full computer.
async function starts(panel, main, whole) {
  // A clock that's far along at every look, as on a full computer, where the load has room for one piece.
  const { now } = Date;
  let at = now();
  Date.now = () => (at += 250);
  const { default: Empty } = await import(`${main}?first`).finally(() => (Date.now = now)),
    all = globalThis.tcPieces;
  if (Empty.name !== "Starting") return;
  early++;
  assert.equal(batches.flat().length, 1, `${panel} stops reading before Herdr cuts it off`);
  // Starts one copy, and waits until it's the panel or says what's wrong. What the panel does as it starts isn't what's tested here.
  const Whole = () => Object.getPrototypeOf(views[0]),
    views = [];
  const start = (view = new Empty()) =>
    new Promise((over) => {
      const cx = {
        notify: () => over(view),
        timer: { after: (_ms, run) => setImmediate(() => void run(cx)) },
      };
      view.init({ part: "x" }, cx);
    });
  // So its own init is put aside once its code has run, before any copy turns into it.
  const begun = [],
    { setPrototypeOf } = Object;
  Object.setPrototypeOf = (view, proto) => {
    if (view instanceof Empty && !(proto instanceof Empty) && proto !== Empty.prototype)
      proto.init = function (props) {
        begun.push([this, props]);
        if (fails) throw new Error("it can't start");
      };
    return setPrototypeOf(view, proto);
  };
  let fails = false;
  try {
    // One that can't read a piece says so in its place, as with any panel that fails.
    const { names } = all.of[panel];
    broken = `./.pieces/${names.at(-1)}`;
    const unread = await start();
    broken = undefined;
    assert.throws(() => unread.render(), /missing piece/);
    for (const name of names.slice(1)) all.made.delete(name);
    batches.length = 1;

    // Two copies at once, as the sidebar has three: each piece is read once, and both become one and the same panel.
    const waiting = new Empty();
    assert.ok(waiting.render(), `${panel} draws an empty place meanwhile`);
    views.push(...(await Promise.all([start(waiting), start()])));
    assert.deepEqual([...new Set(batches.flat())], names, `${panel} reads its pieces one after another`);
    assert.ok(batches.length > 1, "and not all at once");
    assert.deepEqual(
      Object.getOwnPropertyNames(Whole()).sort(),
      Object.getOwnPropertyNames(whole.prototype).sort(),
      `${panel} has all the panel has, its close too`,
    );
    assert.equal(Object.getPrototypeOf(views[1]), Whole(), `${panel} has one class for all its copies`);
    assert.deepEqual(
      Object.keys(new whole()),
      [],
      `${panel} makes nothing before its init, which a copy that becomes it would lack`,
    );
    assert.deepEqual(begun, [
      [views[0], { part: "x" }],
      [views[1], { part: "x" }],
    ]);
    // One that opens later is the panel from its first frame.
    const later = new Empty();
    later.init(undefined, { notify() {} });
    assert.equal(Object.getPrototypeOf(later), Whole());
    assert.ok(all.ran.has(panel), "from then on an update goes in whole");

    // And so does one whose own start fails.
    fails = true;
    const failed = await start();
    assert.throws(() => failed.render(), /it can't start/);
    fails = false;
  } finally {
    Object.setPrototypeOf = setPrototypeOf;
  }

  // An engine from before all this doesn't say what ran in it. An update that wasn't read ahead goes in whole there.
  globalThis.tcPieces = { made: new Map(), of: {} };
  const { default: updated } = await import(`${main}?older`);
  assert.notEqual(updated.name, "Starting", `${panel} in use is never replaced by an empty one`);
  globalThis.tcPieces = { ...all, made: new Map() };
  batches.length = 0;
}
for (const panel of panels) {
  batches.length = 0;
  const main = pathToFileURL(join(from, panel, "main.js")).href,
    whole = await loadMod(`${panel}/main.js`);
  await starts(panel, main, whole.default);
  const one = await import(main);
  assert.deepEqual(Object.keys(one).sort(), Object.keys(whole).sort(), panel);
  assert.equal(typeof one.default, "function", panel);
  // Each method is there, a getter as one, and hidden from a loop.
  const has = ({ prototype }) =>
    Object.entries(Object.getOwnPropertyDescriptors(prototype))
      .map(([name, its]) => `${name} ${["get", "set", "value", "enumerable"].filter((key) => its[key])}`)
      .sort();
  assert.deepEqual(has(one.default), has(whole.default), panel);
  const its = globalThis.tcPieces?.of[panel];
  if (!its) continue;
  cut++;
  // Herdr cuts a piece off after half a second however it's read. 485 KB took 80 ms on a calm computer, and one three times slower than a full one couldn't
  // read it. Files that import each other in a circle are one piece, so the way to a smaller one is to break the circle. A long class is cut by itself
  // (`parted` in pieces.mjs), but for the methods that name the class itself or a `let` from the top of its file.
  for (const name of its.names) {
    const kb = Math.round(statSync(join(from, panel, ".pieces", name)).size / 1000);
    assert.ok(kb <= 160, `${panel} has a piece of ${kb} KB, which a slow computer can't read in time: ${name}`);
  }
  assert.deepEqual(batches, [its.names], `${panel} starts all its reads together`);
  batches.length = 0;
  // The next copy calls the same pieces, and has everything of its own.
  const read = new Map(globalThis.tcPieces.made),
    next = await import(`${main}?again`);
  assert.notEqual(next.default, one.default, panel);
  assert.deepEqual(batches, [], `${panel} reuses every piece on a reload`);
  for (const name of its.names)
    assert.equal(globalThis.tcPieces.made.get(name), read.get(name), `${panel} read ${name} again`);
  // If read-ahead stopped partway through an update, a miss mustn't reload the whole panel.
  const missing = its.names.filter((_, i) => i % 2 === 1);
  for (const name of missing) globalThis.tcPieces.made.delete(name);
  await import(`${main}?partial`);
  assert.deepEqual(batches, missing.length ? [missing] : [], `${panel} reads only the missing pieces`);
  for (const name of missing) assert.equal(globalThis.tcPieces.made.get(name), read.get(name), name);

  // Even one failed import must leave every other piece available for the next attempt.
  for (const name of its.names) globalThis.tcPieces.made.delete(name);
  const last = its.names.at(-1);
  broken = `./.pieces/${last}`;
  await assert.rejects(import(`${main}?broken`), /missing piece/);
  broken = undefined;
  batches.length = 0;
  await import(`${main}?fixed`);
  assert.deepEqual(batches, [[last]], `${panel} retries only the broken piece`);

  if (panel === "tc-docs" && process.argv[3]) {
    // Leave about 200 ms of the load budget for everything else. Reading between pieces used it up.
    const dir = join(process.argv[3], panel);
    cpSync(join(from, panel), dir, { recursive: true });
    copyFileSync(new URL("../mods/tc-docs/mod.json", import.meta.url), join(dir, "mod.json"));
    const file = join(dir, ".pieces", last),
      text = readFileSync(file, "utf8"),
      start = "export default function ($theirs, $ours) {";
    assert.ok(text.startsWith(start));
    writeFileSync(
      file,
      text.replace(start, `${start}\n{ const start = Date.now(); while (Date.now() - start < 300) {} }`),
    );
    execFileSync("herdr-app", ["check", dir], { env: { ...process.env, HERDR_APP_HOME: process.argv[3] } });
  }
}
assert.equal(early, 2, "the sidebar and Docs start this way");
assert.ok(cut >= 8, `${cut} panels are in pieces`);
process.exit(0);
