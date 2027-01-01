import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { host, loadMod } from "./test/fake-host.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

// The probe beside what stress.mjs puts next to it in its window.
async function theProbe() {
  const dir = tempFolder("stress-probe-");
  mkdirSync(join(dir, "shared"));
  cpSync(fileURLToPath(new URL("./stress-probe.js", import.meta.url)), join(dir, "stress-probe.mjs"));
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }');
  writeFileSync(join(dir, "stress-acts.js"), "export const ACTS = {}, KEYS = {};\n");
  writeFileSync(join(dir, "shared/one-read.js"), "export const setShared = () => {};\n");
  return (await import(pathToFileURL(join(dir, "stress-probe.mjs")).href)).probe;
}

// It knew that part by a field the panel had renamed, so from 2026-12-31 no step was ever answered and nobody could time anything.
test("the part of Docs in the sidebar does the steps, and a page of Docs doesn't", async () => {
  const probe = await theProbe(),
    { default: Docs } = await loadMod("tc-docs/main.js"),
    // What a view waits for once the probe is in it. The steps are looked for every 100 ms.
    beats = (props) => {
      host.reset({ window: { platform: "windows", visible: true } });
      host.state.props = props;
      const every = [],
        cx = {
          bind_keys() {},
          notify() {},
          new: () => ({ view: {}, set_props() {}, release() {} }),
          focus_handle: () => ({ focus() {}, is_focused: () => false }),
          timer: { every: () => ({ cancel() {} }), after: () => ({ cancel() {} }) },
          spawn() {},
        },
        view = new Docs(props);
      view.init(props, cx);
      probe(view, { timer: { every: (ms) => every.push(ms) } }, "tc-docs");
      return every;
    };
  assert.ok(beats({ part: "sidebar" }).includes(100), "nobody does the steps");
  assert.ok(!beats({}).includes(100), "a page does them too");
});

test("Spaces tells the timing check whether it folded from inside Agents", async () => {
  const probe = await theProbe();
  let tick, task, reply;
  const steps = ["spaces", "agents"].map((sidebar) => ({ sidebar, what: "rest", wait: 10, atOnce: true }));
  host.reset({
    readTextFile: async () => JSON.stringify({ n: 1, steps }),
    writeTextFile: (_path, words) => (reply = JSON.parse(words)),
  });
  const cx = {
    spawn: (fn) => (task = fn(cx)),
    sleep: async () => {
      globalThis.stress.sideSpaces = { y: 137 };
      globalThis.stress.sideAgents = { y: 395 };
    },
    timer: {
      every: (ms, fn) => {
        if (ms === 100) tick = fn;
      },
    },
  };
  probe(
    {
      part: "agents",
      inside: [{ part: "inbox" }, { part: "spaces", drawnFolded: true }],
      agents: { workingOpen: true },
    },
    cx,
    "tc-side",
  );
  probe({ inSidebar: true }, cx, "tc-docs");
  tick(cx);
  await task;
  assert.deepEqual(
    reply?.map((one) => [one.opened, one.box?.y]),
    [
      [false, 137],
      [true, 395],
    ],
  );
});
