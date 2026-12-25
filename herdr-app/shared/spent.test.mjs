import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, text, theme } from "../test/fake-host.mjs";

const { pieces, rankTip, shareOf, spentLine, spentOf } = await loadMod("../shared/spent.js"),
  { agentCard } = await loadMod("../shared/agent-card.js"),
  { tell } = await loadMod("../shared/tell.js");
const one = (today, more) => ({ name: "", all: today, today, helpers: 0, worked: 0, ...more });
const TOLD = {
  total: 100,
  by: { t1: one(50, { name: "nav" }), t2: one(9.9, { name: "docs", all: 1284 }), t3: null, t5: one(0, { all: 58 }) },
  others: [40, 0.1],
  due: ["t4"],
};
const said = (address) => text(spentLine(theme(), address, 288, spentOf(address, TOLD))).replace(/\s+/g, " ");

test("a card says its share of today and all it used", () => {
  assert.match(said("t1"), /Today’s share ?50% ?\$50 ?so far at API prices/);
  assert.match(said("t2"), /9% ?\$1,284/); // A used share rounds down.
  assert.match(said("t5"), /0% ?\$58/);
  assert.equal(shareOf(0.1, 100), "<1%");
});

test("one being counted waits, and one with no session here says nothing", () => {
  assert.equal(spentOf("t4", TOLD), "waits");
  assert.doesNotMatch(said("t4"), /\d/);
  for (const address of ["t3", "far/t1", "review-12"]) assert.equal(spentOf(address, TOLD), null);
  assert.equal(spentOf("t1", undefined), null);
  assert.equal(spentLine(theme(), "t3", 288, null), null);
});

test("the strand always fills its room, with one piece of the agent's own", () => {
  const sets = [
    [50, 40, 9.9, 0.1],
    [100],
    [1, 1],
    Array.from({ length: 80 }, (_, i) => 1 + i / 100).reverse(),
    [900, ...Array.from({ length: 60 }, () => 0.01)],
  ];
  for (const all of sets) {
    const sessions = all.map((today, i) => ({ address: `t${i}`, today }));
    for (const { address } of [sessions[0], sessions.at(-1)]) {
      const some = pieces(sessions, address, 288);
      assert.equal(some.reduce((sum, { px }) => sum + px, 0) + 2 * (some.length - 1), 288, `${all.length} sessions`);
      assert.equal(some.filter(({ own }) => own).length, 1);
      assert.ok(some.every(({ px }) => px >= 3));
    }
  }
  assert.ok(
    pieces([{ today: 3 }, { today: 2 }], undefined, 288).every(({ own }) => !own),
    "a closed one is nobody's",
  );
  assert.deepEqual(pieces([], "t1", 288), []);
});

test("the tooltip ranks the sessions, says which is this one, and never leaves it out", () => {
  const said = (address, it = TOLD) => {
    const { sessions, total } = spentOf(address, it),
      { title, rows } = rankTip(sessions, address, total);
    return [title, ...rows.map(({ label, value }) => `${label} ${value}`)];
  };
  assert.deepEqual(said("t2"), [
    "3rd most of 4 sessions today",
    "nav 50%",
    "One not open here 40%",
    "This one 9%",
    "One not open here <1%",
  ]);
  assert.equal(said("t5")[0], "Nothing used today");
  const many = { ...TOLD, others: [40, 30, 20, 15, 12], total: 176.9 };
  assert.deepEqual(said("t2", many), [
    "7th most of 7 sessions today",
    "nav 28%",
    "One not open here 22%",
    "One not open here 16%",
    "This one 5%",
    "3 others 26%",
  ]);
});

test("the card has it at its foot, over how full it is", () => {
  tell("tc.side.spent", TOLD);
  const foot = (id) =>
    text(agentCard(theme(), { id, name: "nav", context: { percent: 12, says: "Context 12% full" } }).foot);
  assert.match(foot("t1"), /50%[^]*Context 12% full/);
  assert.doesNotMatch(foot("t3"), /share/);
  tell("tc.side.spent", undefined);
});
