import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeAs } from "../../test/node-as.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { noHandle, takeOff } from "./no-handle.mjs";

const block = (id, content, more) => ({ content, id, size: { weight: 0.5 }, type: "block", ...more });
const tabs = (...roots) => ({
  spaces: [{ id: "s1", name: "shop", tabs: roots.map((root, i) => ({ id: `tab${i}`, root })) }],
});
const half = () =>
  tabs({ id: "r", type: "row", children: [block("p1", { terminal: "t1" }), block("p2", { mod: "tc-docs" })] });

// A document in hc, which refuses a write on any version but its own. `meanwhile` is what Herdr saves between a read and a write.
function core(value, meanwhile = () => {}) {
  const at = { value, version: 4, writes: 0 };
  const call = async (method, { name, ...sent }) => {
    assert.equal(name, "herdr-app");
    if (method === "doc.get") {
      const said = structuredClone({ value: at.value, version: at.version });
      meanwhile(at);
      return said;
    }
    if (sent.version !== at.version) throw Object.assign(new Error("old"), { kind: "conflict" });
    Object.assign(at, { value: sent.value, version: at.version + 1, writes: at.writes + 1 });
  };
  return { at, call };
}

test("only the page loses its handle, wherever it is in the tab, and everything else stays as Herdr saved it", async () => {
  const { at, call } = core(half()),
    was = half();
  assert.equal(await noHandle(call, ["p2"]), true);
  was.spaces[0].tabs[0].root.children[1].movable = false;
  assert.deepEqual(at.value, was);
  const deep = tabs({
    id: "r",
    type: "row",
    children: [
      { id: "c", type: "column", children: [block("p2", { mod: "tc-docs" }), block("p1", { terminal: "t1" })] },
    ],
  });
  assert.deepEqual(takeOff(deep, ["p2"]), { found: 1, lost: 1 }, "below a terminal too");
});

const soon = async () => {};
test("a terminal and a pane Herdr has no longer say so, one with a choice of its own is left alone, and nothing is written", async () => {
  for (const pane of ["p1", "p9"]) {
    const { at, call } = core(half());
    await assert.rejects(noHandle(call, [pane], soon), /hasn't saved/);
    assert.equal(at.writes, 0);
  }
  for (const movable of [true, false]) {
    const { at, call } = core(tabs({ id: "r", type: "row", children: [block("p2", { mod: "tc-docs" }, { movable })] }));
    assert.equal(await noHandle(call, ["p2"], soon), false);
    assert.equal(at.writes, 0);
  }
});

test("a document in a shape it doesn't know is left as it is", () => {
  for (const doc of [
    null,
    {},
    { spaces: {} },
    { spaces: [null, { tabs: 3 }, { tabs: [null, { root: { children: "x" } }] }] },
  ])
    assert.deepEqual(takeOff(structuredClone(doc), ["p2"]), { found: 0, lost: 0 });
});

test("what Herdr saves meanwhile is kept, and it gives up on one that never holds still", async () => {
  let once = true;
  const { at, call } = core(half(), (doc) => {
    if (once) {
      once = false;
      doc.value = half();
      doc.value.spaces[0].name = "new name";
      doc.version += 1;
    }
  });
  assert.equal(await noHandle(call, ["p2"]), true);
  assert.deepEqual([at.value.spaces[0].name, at.value.spaces[0].tabs[0].root.children[1].movable], ["new name", false]);
  const busy = core(half(), (doc) => {
    doc.version += 1;
  });
  await assert.rejects(noHandle(busy.call, ["p2"]), /meanwhile/);
  assert.equal(busy.at.writes, 0);
});

test("a pane on screen before Herdr has saved it is found once it is", async () => {
  const { at, call } = core(tabs({ id: "r", type: "row", children: [block("p1", { terminal: "t1" })] }));
  let waits = 0;
  assert.equal(
    await noHandle(call, ["p2"], async () => {
      waits += 1;
      if (waits === 2) {
        at.value = half();
        at.version += 1;
      }
    }),
    true,
  );
  assert.equal(at.value.spaces[0].tabs[0].root.children[1].movable, false);
});

// Runs it as Herdr does, with an `hc` that is node under another name: `hc connect` runs the file `connect` beside it.
async function run({ says = null, linked = false } = {}) {
  const root = tempFolder("no-handle-"),
    doc = join(root, "doc.json"),
    mods = dirname(fileURLToPath(import.meta.url));
  mkdirSync(join(root, "bin"));
  nodeAs(join(root, "bin/hc"));
  writeFileSync(doc, JSON.stringify({ value: half(), version: 4 }));
  writeFileSync(
    join(root, "connect"),
    `const fs = require("fs"); let first = true;
    require("readline").createInterface({ input: process.stdin }).on("line", (line) => {
      const { id, method, params } = JSON.parse(line), at = JSON.parse(fs.readFileSync("doc.json", "utf8")), say = (more) => console.log(JSON.stringify({ jsonrpc: "2.0", id, ...more }));
      if (${JSON.stringify(says)}) return console.log(${JSON.stringify(says)});
      if (method === "doc.get") return say({ result: at });
      if (first || params.version !== at.version) { first = false; return say({ error: { code: -32000, message: "old", data: { kind: "conflict" } } }); }
      fs.writeFileSync("doc.json", JSON.stringify({ value: params.value, version: at.version + 1 })); say({ result: {} });
    });`,
  );
  if (linked) symlinkSync(mods, join(root, "linked"), "junction");
  const env = { ...process.env, PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}` };
  delete env.Path;
  const said = await new Promise((done) =>
    execFile(
      process.execPath,
      [join(linked ? join(root, "linked") : mods, "no-handle.mjs"), "p2"],
      { cwd: root, env, encoding: "utf8" },
      (err, _out, stderr) => done({ code: err?.code ?? 0, stderr: stderr.trim() }),
    ),
  );
  return { ...said, page: JSON.parse(readFileSync(doc, "utf8")).value.spaces[0].tabs[0].root.children[1] };
}

test("run as a program it takes a refused write again, also from a linked folder, and says when hc makes no sense", async () => {
  for (const linked of [false, true]) {
    const { code, page } = await run({ linked });
    assert.deepEqual([code, page.movable], [0, false], linked ? "linked" : "as it is");
  }
  const { code, stderr, page } = await run({ says: "what?" });
  assert.deepEqual([code, stderr, page.movable], [1, "hc said something else", undefined]);
});
