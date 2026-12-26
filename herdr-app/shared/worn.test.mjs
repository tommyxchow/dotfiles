// Tests for worn.js. Run: node --test herdr-app/shared/worn.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { CREW, REGULARS, THINGS, labelOf, thingOf, wornBy } from "./worn.js";

const agents = (...names) => names.map((name, i) => ({ address: `t-${name}`, name, born: i })),
  many = (n) => agents(...Array.from({ length: n }, (_, i) => `job-${i}`)),
  things = (worn) => Object.values(worn);

test("no two characters share a name or a thing or could be typed for each other, and none is a word that means something else here", () => {
  const all = (of) => new Set(CREW.map(of)).size;
  assert.equal(
    all(({ name }) => name),
    CREW.length,
  );
  assert.equal(
    all(({ thing }) => thing),
    CREW.length,
  );
  const apart = (a, b) => {
    let row = [...b, ""].map((_one, i) => i);
    for (const [i, letter] of [...a].entries())
      row = row.reduce((now, _one, j) => {
        now.push(j ? Math.min(row[j] + 1, now[j - 1] + 1, row[j - 1] + (letter === b[j - 1] ? 0 : 1)) : i + 1);
        return now;
      }, []);
    return row.at(-1);
  };
  for (const { name } of CREW)
    for (const { name: other } of CREW)
      if (name !== other) assert.ok(apart(name.toLowerCase(), other.toLowerCase()) > 1, `${name} and ${other}`);
  const TAKEN =
    /^(claude|open ?code|codex|herdr|fable|opus|sonnet|haiku|gemini|gpt|grok|sage|raven|otter|puffin|sparrow|falcon|starling|bun|bash|git|pass|review|polish|vet|learn|retro|critic|plan|build|ship|main|hq)$/i;
  for (const { name } of CREW) {
    assert.match(name, /^[A-Z][a-z]{2,8}$/, name);
    assert.doesNotMatch(name, TAKEN);
    assert.equal(
      thingOf(labelOf(CREW.find((one) => one.name === name).thing)),
      CREW.find((one) => one.name === name).thing,
    );
  }
});

test("the regulars come first, no two are ever the same one, and past the last there's none", () => {
  assert.deepEqual(new Set(things(wornBy(many(REGULARS)))), new Set(THINGS.slice(0, REGULARS)));
  assert.deepEqual(new Set(things(wornBy(many(THINGS.length)))), new Set(THINGS));
  const full = wornBy(many(THINGS.length + 5));
  assert.equal(things(full).length, THINGS.length);
  assert.equal(new Set(things(full)).size, THINGS.length);
  assert.equal(wornBy(many(THINGS.length + 5), full), full, "and with nothing free there's nothing to write");
});

test("alone it goes by the name, so the same job has the same one on another day", () => {
  for (const name of ["loading", "sleight", "Fix the year in the footer", ""]) {
    const [one] = things(wornBy(agents(name)));
    assert.ok(THINGS.slice(0, REGULARS).includes(one));
    assert.deepEqual(things(wornBy([{ address: "elsewhere", name, born: 9 }])), [one]);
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
  assert.ok(!things(first).includes(later.new), "a new one is one nobody was lately");
  assert.equal(wornBy([{ ...all[0], name: "another" }], first)["t-job-0"], first["t-job-0"]);
});

test("once all the regulars have been here, a new one is the one that's been gone the longest", () => {
  let worn = {};
  for (let i = 0; i < REGULARS; i++) worn = wornBy([{ address: `a${i}`, name: `n${i}`, born: i }], worn);
  assert.equal(new Set(things(worn)).size, REGULARS);
  const next = wornBy([{ address: "next", name: "n7", born: 9 }], worn);
  assert.equal(next.next, worn.a0);
});

test("what its terminal says counts for more than what was written down, and of two that say the same the older has it", () => {
  const [one, other] = agents("one", "other");
  assert.equal(wornBy([{ ...one, label: "wolf" }], { "t-one": "glasses" })["t-one"], "scarf");
  const both = wornBy([
    { ...other, label: "wolf" },
    { ...one, label: "wolf" },
  ]);
  assert.equal(both["t-one"], "scarf");
  assert.ok(both["t-other"] && both["t-other"] !== "scarf");
  assert.ok(THINGS.includes(wornBy([{ ...one, label: "nobody" }])["t-one"]));
});

test("one that runs with a name from before has the new name of the same thing, and never none", () => {
  const OLD = {
    turtle: "glasses",
    lizard: "shades",
    warbler: "headphones",
    heron: "scarf",
    bramble: "bandana",
    magpie: "mask",
    osprey: "goggles",
    clover: "flower",
    quail: "plume",
    dandelion: "puff",
    fennel: "cape",
    nutmeg: "sweater",
    parsnip: "bowtie",
    kumquat: "patch",
    egret: "ruff",
    urchin: "spikes",
  };
  const ran = Object.keys(OLD).map((label, i) => ({ address: label, name: `job-${i}`, born: i, label })),
    worn = wornBy(ran);
  assert.deepEqual(worn, OLD);
  for (const [was, thing] of Object.entries(OLD)) {
    assert.notEqual(labelOf(thing), was, "its label says the new name from then on");
    assert.equal(thingOf(labelOf(worn[was])), thing);
  }
});

test("it doesn't grow without end, and never forgets one that's there", () => {
  let worn = {};
  const stays = { address: "stays", name: "stays", born: 0 };
  worn = wornBy([stays], worn);
  const own = worn.stays;
  for (let i = 0; i < 300; i++) worn = wornBy([stays, { address: `a${i}`, name: `n${i}`, born: i }], worn);
  assert.equal(worn.stays, own);
  assert.ok(Object.keys(worn).length <= 60, String(Object.keys(worn).length));
});

test("a thing that's no longer one of them is worn no more", () => {
  assert.ok(THINGS.includes(wornBy(agents("one"), { "t-one": "beard" })["t-one"]));
});
