import { test } from "node:test";
import assert from "node:assert/strict";
import { CalmOrder, RUNS_MS, SETTLES_MS, STARTS_MS, highest } from "./calm-order.js";

// Sessions named a, b, c… started in that order. `look` takes how each stands and gives the list from the top.
function list(kept) {
  const order = new CalmOrder(kept);
  let now = 1_000_000;
  const look = (all, after = 0, more = {}) => {
    now += after;
    const moved = order.look(
      Object.entries(all).map(([address, status]) => ({ address, status, ...more[address] })),
      now,
    );
    const names = Object.keys(all).map((address) => ({ address, born: address.charCodeAt(0) }));
    return Object.assign(
      names
        .sort((x, y) => order.sort(x, y))
        .map(({ address }) => address)
        .join(""),
      { moved },
    );
  };
  return { order, look: (...args) => String(look(...args)), now: () => now };
}

test("a list that opens has each where it stands now, and moves none of them quickly after that", () => {
  const { order, look, now } = list();
  look({ a: "working", b: "working" });
  assert.equal(look({ a: "done", b: "working" }, 1000), "ab");
  order.look([{ address: "a", status: "done" }], now(), { opens: true });
  assert.equal(order.in("a"), "done");
  assert.equal(look({ a: "done", b: "done" }, 1000), "ba");
  assert.equal(order.in("b"), "working");
});

test("sessions at work stand in the order they were started, and a new one joins at the end", () => {
  const { look } = list();
  assert.equal(look({ c: "working", a: "working", b: "working" }), "abc");
  assert.equal(look({ c: "working", a: "working", b: "waiting" }, 60_000), "abc");
  assert.equal(look({ d: "working", c: "working", a: "working", b: "working" }, 60_000), "abcd");
});

test("a short stop moves nothing, and one that lasts goes down, the latest first", () => {
  const { look, order } = list(),
    all = { a: "working", b: "working", c: "working" };
  look(all);
  assert.equal(look({ ...all, a: "idle" }, 1000), "abc");
  assert.notEqual(order.due, null);
  assert.equal(look(all, SETTLES_MS - 1000), "abc");
  assert.equal(order.due, null, "nothing left to draw for");
  assert.equal(look({ ...all, a: "idle" }, 60_000), "abc");
  assert.equal(look({ ...all, a: "idle" }, SETTLES_MS - 1), "abc", "it counts from the last stop");
  assert.equal(look({ ...all, a: "idle" }, 1), "bca");
  look({ ...all, a: "idle", b: "idle" }, 60_000);
  assert.equal(look({ ...all, a: "idle", b: "idle" }, SETTLES_MS), "cba");
});

test("what needs you goes up at once, under those that have waited longer, and back to its own place once answered", () => {
  const { look } = list(),
    all = { a: "working", b: "working", c: "working", d: "working" };
  look(all);
  assert.equal(look({ ...all, c: "blocked" }, 1000), "cabd");
  assert.equal(look({ ...all, c: "blocked", b: "blocked" }, 1000), "cbad");
  assert.equal(look({ ...all, b: "blocked" }, 1000), "bacd");
});

test("one that goes on while your answer is still open stays with what needs you", () => {
  const { look } = list();
  look({ a: "working", b: "blocked" });
  assert.equal(look({ a: "working", b: "working" }, 60_000, { b: { stays: true } }), "ba");
  assert.equal(look({ a: "working", b: "working" }, 1000), "ab");
});

test("a command of its own still running keeps it up, but not forever", () => {
  const { look } = list(),
    runs = { a: { settles: RUNS_MS } };
  look({ a: "working", b: "working" });
  assert.equal(look({ a: "idle", b: "working" }, 1000, runs), "ab");
  assert.equal(look({ a: "idle", b: "working" }, RUNS_MS - 1, runs), "ab");
  assert.equal(look({ a: "idle", b: "working" }, 1, runs), "ba");

  // As the command ends it's at rest for a moment before it goes on.
  const other = list();
  other.look({ a: "working", b: "working" });
  other.look({ a: "idle", b: "working" }, 1000, runs);
  assert.equal(other.look({ a: "idle", b: "working" }, RUNS_MS / 2), "ab");
  assert.equal(other.look({ a: "idle", b: "working" }, SETTLES_MS - 1), "ab");
  assert.equal(other.look({ a: "idle", b: "working" }, 1), "ba");
});

test("several that stop close together make one move", () => {
  const { look } = list(),
    all = { a: "working", b: "working", c: "working", d: "working" },
    seen = [look(all)];
  const stops = { a: 0, b: 2, c: 4 }; // The second each one stops in.
  for (let s = 0; s < 60; s++) {
    const now = Object.fromEntries(Object.keys(all).map((one) => [one, s >= stops[one] ? "idle" : "working"]));
    const next = look(now, 1000);
    if (next !== seen.at(-1)) seen.push(next);
  }
  assert.deepEqual(seen, ["abcd", "dcba"]);
});

test("one back at work comes up once it's more than a word", () => {
  const { look } = list();
  look({ a: "working", b: "idle" });
  assert.equal(look({ a: "idle", b: "working" }, 60_000), "ab");
  assert.equal(look({ a: "working", b: "idle" }, STARTS_MS - 1), "ab");
  look({ a: "working", b: "working" }, 60_000);
  look({ a: "working", b: "working" }, STARTS_MS);
  assert.equal(look({ a: "idle", b: "working" }, SETTLES_MS), "ab");
  assert.equal(look({ a: "idle", b: "working" }, SETTLES_MS), "ba");
});

test("the places outlive a reload of the panel, and opening a finished one moves only it", () => {
  const { look, order } = list();
  look({ a: "blocked", b: "working", c: "working" });
  look({ a: "blocked", b: "blocked", c: "working" }, 1000);
  const again = list(JSON.parse(JSON.stringify(order.keeps())));
  assert.equal(again.look({ a: "blocked", b: "blocked", c: "working" }), "abc");
  assert.deepEqual(
    again.order.keeps((address) => address === "c").map(([address]) => address),
    ["a", "b"],
  );

  const other = list();
  other.look({ a: "done", b: "idle", c: "idle" }, 0, { a: { at: 3 }, b: { at: 9 }, c: { at: 1 } });
  assert.equal(other.look({ a: "idle", b: "idle", c: "idle" }, 1000), "bac");
});

test("a session stands as the most pressing of its helpers does, and one at work outranks one that's done", () => {
  assert.equal(highest(["done", "working"]), "working");
  assert.equal(highest(["idle", "waiting", "blocked"]), "blocked");
  assert.equal(highest(["idle", null]), "idle");
});

test("one that went wrong is never late either, also with a command of its own running", () => {
  const { look } = list();
  look({ a: "working", b: "working", c: "idle" });
  assert.equal(look({ a: "working", b: "wrong", c: "idle" }, 1000, { b: { settles: RUNS_MS } }), "bac");
  assert.equal(look({ a: "working", b: "wrong", c: "wrong" }, 1000), "bca");
});

test("those that finished while nobody looked are down at once, the latest first", () => {
  const { look, now } = list(),
    all = { a: "working", b: "working", c: "working" };
  look(all, 0, { a: { at: 1 }, b: { at: 1 }, c: { at: 1 } });
  const at = now() + 60_000;
  assert.equal(look({ ...all, a: "idle", b: "idle" }, 3_600_000, { a: { at }, b: { at: at + 60_000 } }), "cba");
});

test("one whose helper just stopped waits as long as any other, however long it was at rest itself", () => {
  const { look, now } = list(),
    old = { a: { at: 5 } };
  look({ a: "working", b: "working" }, 0, old);
  for (let s = 0; s < 300; s += 30) look({ a: "working", b: "working" }, 30_000, old);
  assert.equal(look({ a: "idle", b: "working" }, 1000, old), "ab");
  assert.equal(look({ a: "idle", b: "working" }, SETTLES_MS - 2000, old), "ab");
  assert.equal(look({ a: "idle", b: "working" }, 2000, old), "ba");
  assert.ok(now());
});

test("a finished one that did more while nobody looked is the latest, and a quick word in sight moves nothing", () => {
  const { look, now } = list(),
    rest = { a: "idle", b: "idle" };
  assert.equal(look(rest, 0, { a: { at: 1 }, b: { at: 2 } }), "ba");
  assert.equal(look(rest, 1000, { a: { at: now() }, b: { at: 2 } }), "ba");
  assert.equal(look(rest, 20 * 60_000, { a: { at: now() + 60_000 }, b: { at: 2 } }), "ab");
});

test("one that waited on its command and goes on comes up as soon as any other", () => {
  const { look } = list(),
    runs = { b: { settles: RUNS_MS } };
  look({ a: "idle", b: "idle", c: "working" });
  look({ a: "idle", b: "waiting", c: "working" }, 1000, runs);
  assert.equal(look({ a: "idle", b: "working", c: "working" }, STARTS_MS - 1000), "cba");
  assert.equal(look({ a: "idle", b: "working", c: "working" }, 1000), "bca");
});

test("back from a while away one that finished again stands on top at once, and a stop just seen has its whole wait", () => {
  const away = list();
  away.look({ a: "idle", b: "idle" }, 0, { a: { at: 1 }, b: { at: 2 } });
  assert.equal(
    away.look({ a: "done", b: "done" }, 20 * 60_000, { a: { at: away.now() + 60_000 }, b: { at: 2 } }),
    "ab",
  );

  const { look } = list(),
    old = { a: { at: 5 } };
  look({ a: "working", b: "working" }, 0, old);
  assert.equal(look({ a: "idle", b: "working" }, 25_000, old), "ab");
  assert.equal(look({ a: "idle", b: "working" }, SETTLES_MS - 1, old), "ab");
  assert.equal(look({ a: "idle", b: "working" }, 1, old), "ba");
});
