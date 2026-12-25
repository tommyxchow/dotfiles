// Tests for worn.js. Run: node --test herdr-app/shared/worn.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { THINGS, wornBy } from "./worn.js";

const agents = (...names) => names.map((name, i) => ({ address: `t-${name}`, name, born: i })),
  many = (n) => agents(...Array.from({ length: n }, (_, i) => `job-${i}`)),
  timesOf = (worn) => Object.values(Object.groupBy(Object.values(worn), (thing) => thing)).map((all) => all.length);

test("no two are alike until all are taken, and then each is worn as often as the others", () => {
  assert.equal(new Set(Object.values(wornBy(many(THINGS.length)))).size, THINGS.length);
  assert.deepEqual(new Set(timesOf(wornBy(many(THINGS.length * 2)))), new Set([2]));
  assert.ok(Math.max(...timesOf(wornBy(many(19)))) <= 3);
});

test("it goes by the name, so the same one has the same thing on another day", () => {
  for (const name of ["loading", "sleight", "Fix the year in the footer", ""]) {
    const [one] = Object.values(wornBy(agents(name)));
    assert.ok(THINGS.includes(one));
    assert.deepEqual(Object.values(wornBy([{ address: "elsewhere", name, born: 9 }])), [one]);
  }
});

test("nobody changes as others come and go, or gets a new name, or is missing for a moment", () => {
  const all = many(7),
    first = wornBy(all);
  assert.equal(wornBy(all, first), first, "with nobody new there's nothing to write");
  assert.equal(wornBy([...all].reverse(), first), first);
  const fewer = wornBy(all.slice(3), first),
    later = wornBy([...all.slice(3), { address: "new", name: "job-0", born: 99 }], fewer);
  for (const { address } of all) assert.equal(later[address], first[address], address);
  assert.ok(
    !all.slice(3).some(({ address }) => first[address] === later.new),
    "a new one has what nobody there has on",
  );
  assert.equal(wornBy([{ ...all[0], name: "another" }], first)["t-job-0"], first["t-job-0"]);
});

test("it doesn't grow without end, and never forgets one that's there", () => {
  let worn = {};
  const stays = { address: "stays", name: "stays", born: 0 };
  worn = wornBy([stays], worn);
  const own = worn.stays;
  for (let i = 0; i < 300; i++) worn = wornBy([stays, { address: `a${i}`, name: `n${i}`, born: i }], worn);
  assert.equal(worn.stays, own);
  assert.ok(Object.keys(worn).length <= 60, String(Object.keys(worn).length));
  assert.equal(Object.keys(wornBy(many(80), worn)).length, 80, "even with more there than it keeps");
});

test("a thing that's no longer one of them is worn no more", () => {
  assert.ok(THINGS.includes(wornBy(agents("one"), { "t-one": "beard" })["t-one"]));
});
