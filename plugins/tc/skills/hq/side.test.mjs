// What opens beside HQ, and when. Run: node --test plugins/tc/skills/hq/side.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { look, place, realWorld } from "./side.mjs";

const block = (id, content, weight) => ({ type: "block", id, content, ...(weight && { size: { weight } }) });
const hqPane = (weight) => block("p1", { terminal: "t1" }, weight),
  docs = (weight) => block("p2", { mod: "tc-docs" }, weight);
const layout = (root) => ({ spaces: [{ id: "s", tabs: [{ id: "tab", root }] }] });
const WIDE = { address: "t1", cols: 170, rows: 24 },
  THIN = { address: "t1", cols: 87, rows: 53 };
// The tree as words: each terminal or mod with its share of what it's in.
const words = (node) => {
  const share = node.size?.weight ?? 1;
  return node.type === "block"
    ? `${node.content.terminal ?? node.content.mod}:${share}`
    : `${node.type}:${share}(${node.children.map(words).join(" ")})`;
};
const placed = (root, hq) => {
  const doc = layout(root);
  return [place(doc, hq, "t5"), words(doc.spaces[0].tabs[0].root)];
};

test("the worker takes its room from HQ alone, so Docs keeps its place and size", () => {
  assert.deepEqual(
    placed(
      { type: "row", children: [{ type: "column", size: { weight: 1 }, children: [hqPane(0.6), docs(0.4)] }] },
      WIDE,
    ),
    ["at the right of HQ", "row:1(column:1(row:0.6(t1:1 t5:1) tc-docs:0.4))"],
  );
  assert.deepEqual(placed({ type: "row", children: [hqPane(0.5), docs(0.5)] }, WIDE), [
    "at the right of HQ",
    "row:1(t1:0.25 t5:0.25 tc-docs:0.5)",
  ]);
  assert.deepEqual(placed({ type: "row", children: [hqPane(0.5), docs(0.5)] }, THIN), [
    "under HQ",
    "row:1(column:0.5(t1:1 t5:1) tc-docs:0.5)",
  ]);
  assert.throws(() => place(layout({ type: "row", children: [docs()] }), WIDE, "t5"), /no pane/);
});

const prompt = (address, more = {}) => ({
  address,
  name: address,
  parent: "t1",
  turn: 1,
  status: { state: "blocked", kind: "permission", msg: `approve ${address}` },
  ...more,
});
const working = (k) => ({ ...k, status: { state: "working", msg: "" } });

// A window with these terminals. Each look goes on from the one before.
function window(...terminals) {
  const at = {
    terminals: [{ address: "t1", name: "hq" }, ...terminals],
    shown: [],
    time: 0,
    typing: false,
    ours: [],
    state: {},
  };
  const world = {
    me: "t1",
    now: () => at.time,
    terminals: async () => at.terminals,
    isShown: async (address) => at.shown.includes(address),
    isTyping: async () => at.typing,
    ours: async () => at.ours,
    async show(_hq, address) {
      at.shown.push(address);
      return "at the right of HQ";
    },
    async putAway(address) {
      at.shown = at.shown.filter((one) => one !== address);
    },
  };
  at.change = (address, how) => (at.terminals = at.terminals.map((k) => (k.address === address ? how(k) : k)));
  at.look = async (later = 5000) => {
    at.time += later;
    const { says, ...state } = await look(at.state, world);
    at.state = JSON.parse(JSON.stringify(state)); // As the file keeps it.
    at.says = says;
    return at.shown;
  };
  return at;
}

test("one opens at a time, the longest waiting first, and the next once that's answered", async () => {
  const at = window(prompt("t6", { status_ms: 20 }), prompt("t5", { status_ms: 10 }));
  assert.deepEqual(await at.look(), ["t5"]);
  const open = ['Open at the right of HQ: t5 (t5), "approve t5"', "Next in line: t6 (t6)"];
  assert.deepEqual(at.says, open);
  assert.deepEqual(await at.look(), ["t5"]);
  assert.deepEqual(at.says, open, "each look says what's open, since the first can be one HQ doesn't hear");
  at.change("t5", working);
  assert.deepEqual(await at.look(), ["t5"], "another prompt often follows, so it stays a moment");
  assert.deepEqual(await at.look(), ["t6"]);
  at.change("t6", (k) => ({ ...k, state: "finished" }));
  at.shown = [];
  assert.deepEqual(await at.look(), []);
  assert.equal(at.state.open, null);
});

test("a second prompt right after the first keeps it open", async () => {
  const at = window(prompt("t5"));
  await at.look();
  at.change("t5", working);
  await at.look();
  at.change("t5", () => prompt("t5", { status: { state: "blocked", kind: "permission", msg: "approve more" } }));
  await at.look();
  at.change("t5", working);
  assert.deepEqual(await at.look(), ["t5"]);
});

test("it stays while he's still typing in it", async () => {
  const at = window(prompt("t5"));
  await at.look();
  at.change("t5", working);
  at.typing = true;
  await at.look();
  assert.deepEqual(await at.look(), ["t5"]);
  at.typing = false;
  assert.deepEqual(await at.look(), []);
});

test("a no that ends its turn puts it away at the next look, since no look may follow", async () => {
  const at = window(prompt("t5"));
  await at.look();
  at.change("t5", (k) => ({ ...k, status: { state: "idle", msg: "" } }));
  assert.deepEqual(await at.look(), []);
});

test("one he only looks at stays while it works, and gives its place to a prompt", async () => {
  const at = window(working(prompt("t5")), working(prompt("t6")));
  at.shown = ["t5"];
  at.state = { open: { address: "t5", stays: true, says: "Open" } };
  at.change("t5", (k) => ({ ...k, turn: 3 }));
  assert.deepEqual(await at.look(), ["t5"]);
  at.change("t6", () => prompt("t6"));
  assert.deepEqual(await at.look(), ["t6"]);
});

test("one opened by a look that was cut off is still put away, and no second one opens beside it", async () => {
  const at = window(prompt("t5"), prompt("t6"));
  at.shown = at.ours = ["t5"];
  assert.deepEqual(await at.look(), ["t5"]);
  at.change("t5", (k) => ({ ...k, status: { state: "idle", msg: "" } }));
  at.ours = [];
  assert.deepEqual(await at.look(), ["t6"]);
});

test("a question card, another session's worker, and one he has open himself are left alone", async () => {
  const at = window(
    prompt("t5", { status: { state: "blocked", kind: "question", msg: "answer: red or blue?" } }),
    prompt("t6", { parent: "t9" }),
    prompt("t7"),
  );
  at.shown = ["t7"];
  assert.deepEqual(await at.look(), ["t7"]);
  assert.deepEqual(at.says, []);
});

test("one he closed stays closed until it stops at something else", async () => {
  const at = window(prompt("t5"));
  await at.look();
  at.shown = [];
  assert.deepEqual(await at.look(), []);
  assert.deepEqual(await at.look(), []);
  at.change("t5", () => prompt("t5", { turn: 2 }));
  assert.deepEqual(await at.look(), ["t5"]);
});

test("one that says nothing about its prompt opens by hand, in its turn, and goes once it moves", async () => {
  const at = window(prompt("t5"), { address: "t6", name: "servers", parent: "t1", turn: 0, status: null });
  await at.look();
  at.state.asked = [{ address: "t6", mark: "0  " }];
  assert.deepEqual(await at.look(), ["t5"]);
  at.change("t5", working);
  await at.look();
  assert.deepEqual(await at.look(), ["t6"]);
  assert.deepEqual(await at.look(), ["t6"]);
  at.change("t6", working);
  await at.look();
  assert.deepEqual(await at.look(), []);
});

test("a write Herdr refuses or drops is made again, on what Herdr has by then", async () => {
  let doc = { value: layout({ type: "row", children: [hqPane(1)] }), version: 4 },
    writes = 0;
  const call = async (method, params) => {
    if (method === "doc.get") return structuredClone(doc);
    writes += 1;
    if (writes === 1) {
      doc = { value: layout({ type: "row", children: [hqPane(0.5), docs(0.5)] }), version: 5 };
      throw Object.assign(new Error("old"), { kind: "conflict" });
    }
    assert.equal(params.version, doc.version);
    doc = { value: writes === 2 ? doc.value : params.value, version: doc.version + 1 };
    return {};
  };
  assert.equal(await realWorld(call, "t1", async () => "").show(WIDE, "t5"), "at the right of HQ");
  assert.equal(writes, 3);
  assert.equal(words(doc.value.spaces[0].tabs[0].root), "row:1(t1:0.25 t5:0.25 tc-docs:0.5)");
});
