// Tests for agent-animals.js. Run: node --test herdr-app/shared/agent-animals.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COATS,
  COMMON,
  CREW,
  HQ_ANIMAL,
  LOOKS,
  THINGS,
  breedOf,
  characterOf,
  coatOf,
  inCoats,
  isAnimal,
  labelOf,
  thingOf,
  animalsFor,
} from "./agent-animals.js";

const agents = (...names) => names.map((name, i) => ({ address: `t-${name}`, name, born: i })),
  many = (n) => agents(...Array.from({ length: n }, (_, i) => `job-${i}`)),
  things = (animals) => Object.values(animals);

test("no two characters share a name, before or now, or could be typed for each other, and none is a word that means something else here", () => {
  const all = CREW.flatMap(({ name, was }) => [name.toLowerCase(), ...was]);
  assert.equal(new Set(all).size, all.length);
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
    assert.equal(characterOf(thingOf(name)), name);
    assert.equal(thingOf(labelOf(name.toLowerCase())), name.toLowerCase());
  }
});

test("a dog and a cat have a coat for life, the usual one about half the time and never one that rests, and are still Dog and Cat", () => {
  assert.equal(coatOf("wolf", "t1"), "wolf");
  assert.equal(coatOf(null, "t1"), null);
  for (const [thing, coats] of Object.entries(COATS)) {
    const seen = new Map();
    for (let i = 0; i < 4000; i++) {
      const look = coatOf(thing, `term-${i.toString(36)}`);
      assert.equal(coatOf(thing, `term-${i.toString(36)}`), look, "the same each time it's asked");
      seen.set(look, (seen.get(look) ?? 0) + 1);
    }
    const worn = coats.filter(({ rests }) => !rests);
    assert.deepEqual([...seen.keys()].sort(), worn.map(({ look }) => look).sort());
    for (const [i, { look }] of worn.entries()) {
      const part = seen.get(look) / 4000;
      assert.ok(Math.abs(part - (worn.length === 1 ? 1 : i ? 0.25 : 0.5)) < 0.05, `${look}: ${part}`);
    }
    for (const { look, says } of coats) {
      assert.deepEqual([characterOf(look), breedOf(look)], [characterOf(thing), says]);
      assert.ok(isAnimal(look) && LOOKS.includes(look));
    }
  }
  assert.deepEqual([breedOf("wolf"), breedOf(HQ_ANIMAL), breedOf(null)], ["Wolf", null, null]);
  assert.ok(
    Object.values(animalsFor(many(THINGS.length))).every((thing) => THINGS.includes(thing)),
    "none is written down",
  );
});

test("a table by animal has a line for each coat, its own where it has one", () => {
  const its = inCoats({ wolf: 1, dog: 2, collie: 3, "cat-looks": 4 });
  assert.deepEqual(its, {
    ...{ wolf: 1, dog: 2, eskimo: 2, collie: 3 },
    ...{ "cat-looks": 4, "blackcat-looks": 4, "whitecat-looks": 4 },
  });
});

test("no two are ever the same one, a common one or a rare one is never missing while the other is free, and past the last there's none", () => {
  for (const n of [COMMON, COMMON + 1, THINGS.length - 1]) {
    const some = things(animalsFor(many(n)));
    assert.equal(some.length, n);
    assert.equal(new Set(some).size, n);
  }
  assert.deepEqual(new Set(things(animalsFor(many(THINGS.length)))), new Set(THINGS));
  const full = animalsFor(many(THINGS.length + 5));
  assert.equal(things(full).length, THINGS.length);
  assert.equal(new Set(things(full)).size, THINGS.length);
  assert.equal(animalsFor(many(THINGS.length + 5), full), full, "and with nothing free there's nothing to write");
});

test("the common ones come seven times out of eight, each about as often as another, and a rare guest the eighth", () => {
  const n = 8000,
    came = Map.groupBy(
      Array.from({ length: n }, (_, i) => things(animalsFor([{ address: `term-${i}`, born: 1.7e12 + 40_009 * i }]))[0]),
      (one) => one,
    ),
    often = (one) => came.get(one)?.length ?? 0,
    rare = THINGS.slice(COMMON);
  assert.deepEqual(rare, ["fox", "koala", "penguin", "seal", "raccoon", "capybara", "octopus", "narwhal"]);
  const share = rare.reduce((sum, one) => sum + often(one), 0) / n;
  assert.ok(Math.abs(share - 1 / 8) < 0.02, `a rare one ${share}`);
  for (const [some, part] of [
    [THINGS.slice(0, COMMON), 7 / 8 / COMMON],
    [rare, 1 / 8 / rare.length],
  ])
    for (const one of some) assert.ok(Math.abs(often(one) / n / part - 1) < 0.3, `${one} ${often(one)}`);
});

test("which one is by chance and not by its name, and the same for whoever asks before it's written down", () => {
  const born = 1.7e12,
    one = animalsFor([{ address: "here", name: "loading", born }]);
  assert.deepEqual(animalsFor([{ address: "here", name: "another name", born }]), one);
  const days = Array.from({ length: 30 }, (_, i) =>
    things(animalsFor([{ address: "here", name: "loading", born: born + 86_400_000 * i }])),
  );
  assert.ok(new Set(days.flat()).size > 8, "the same job is somebody else on another day");
});

test("HQ is a dragon, which no agent is", () => {
  assert.equal(HQ_ANIMAL, "dragon");
  assert.ok(!isAnimal(HQ_ANIMAL));
  assert.equal(characterOf(HQ_ANIMAL), null);
});

test("nobody changes as others come and go, or gets a new name, or is missing for a moment", () => {
  const all = many(7),
    first = animalsFor(all);
  assert.equal(animalsFor(all, first), first, "with nobody new there's nothing to write");
  assert.equal(animalsFor([...all].reverse(), first), first);
  const fewer = animalsFor(all.slice(3), first),
    later = animalsFor([...all.slice(3), { address: "new", name: "job-0", born: 99 }], fewer);
  for (const { address } of all) assert.equal(later[address], first[address], address);
  assert.ok(!things(first).includes(later.new), "a new one is one nobody was lately");
  assert.equal(animalsFor([{ ...all[0], name: "another" }], first)["t-job-0"], first["t-job-0"]);
});

test("a new one is none of the last few that left while there's another", () => {
  for (let i = 0; i < 200; i++) {
    const gone = { a: "tiger", b: "wolf", c: "fox", d: "whale" },
      { next } = animalsFor([{ address: "next", born: i }], gone);
    assert.ok(!Object.values(gone).includes(next), next);
  }
  const all = THINGS.slice(1).map((label, i) => ({ address: label, label, born: i }));
  assert.equal(animalsFor([...all, { address: "next", born: 99 }], { gone: "tiger" }).next, "tiger", "but there it is");
});

test("what its terminal says counts for more than what was written down, and of two that say the same the older has it", () => {
  const [one, other] = agents("one", "other");
  assert.equal(animalsFor([{ ...one, label: "wolf" }], { "t-one": "giraffe" })["t-one"], "wolf");
  const both = animalsFor([
    { ...other, label: "wolf" },
    { ...one, label: "wolf" },
  ]);
  assert.equal(both["t-one"], "wolf");
  assert.ok(both["t-other"] && both["t-other"] !== "wolf");
  assert.ok(THINGS.includes(animalsFor([{ ...one, label: "nobody" }])["t-one"]));
});

test("one that ran before the animals has the animal its old name became, and never none", () => {
  const OLD = {
    lizard: ["shades", "cat"],
    warbler: ["headphones", "dog"],
    heron: ["scarf", "wolf"],
    bramble: ["bandana", "tiger"],
    urchin: ["spikes", "rhino"],
    osprey: ["goggles", "seal"],
    clover: ["flower", "lion"],
    magpie: ["mask", "raccoon"],
    dandelion: ["puff", "capybara"],
    egret: ["ruff", "elephant"],
    nutmeg: ["sweater", "zebra"],
    parsnip: ["bowtie", "penguin"],
    kumquat: ["patch", "octopus"],
    fennel: ["cape", "fox"],
    quail: ["plume", "narwhal"],
  };
  const now = Object.fromEntries(Object.entries(OLD).map(([was, [, animal]]) => [was, animal])),
    ran = Object.keys(OLD).map((was, i) => ({ address: was, name: `job-${i}`, born: i })),
    kept = Object.fromEntries(Object.entries(OLD).map(([was, [thing]]) => [was, thing]));
  assert.deepEqual(animalsFor(ran.map((one) => ({ ...one, label: one.address }))), now, "by the label on its terminal");
  assert.deepEqual(animalsFor(ran, kept), now, "by what the sidebar wrote down");
  assert.ok(things(animalsFor(ran, kept)).every(isAnimal), "and that's written down again");
  const [one] = agents("one");
  assert.equal(
    animalsFor([one], { "t-one": "glasses" })["t-one"],
    "giraffe",
    "what the old Turtle wore is the giraffe",
  );
  assert.equal(animalsFor([{ ...one, label: "turtle" }])["t-one"], "turtle", "and its name is an animal's again");
  const next = animalsFor([{ address: "next", name: "job-0", born: 99 }], { gone: "scarf" });
  assert.notEqual(next.next, "wolf", "one that has gone still counts as here lately");
});

test("it doesn't grow without end, and never forgets one that's there", () => {
  let animals = {};
  const stays = { address: "stays", name: "stays", born: 0 };
  animals = animalsFor([stays], animals);
  const own = animals.stays;
  for (let i = 0; i < 300; i++) animals = animalsFor([stays, { address: `a${i}`, name: `n${i}`, born: i }], animals);
  assert.equal(animals.stays, own);
  assert.ok(Object.keys(animals).length <= 60, String(Object.keys(animals).length));
});

test("an animal that's no longer one of them is nobody's", () => {
  assert.ok(THINGS.includes(animalsFor(agents("one"), { "t-one": "beard" })["t-one"]));
});
