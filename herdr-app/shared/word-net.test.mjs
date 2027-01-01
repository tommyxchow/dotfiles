import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { host, loadMod } from "../test/fake-host.mjs";
import { storage } from "../test/fake-modules/herdr.mjs";

let clock = 0,
  mods = 0;
beforeEach((t) => {
  host.reset({ props: null });
  anew();
  for (const mod of ["after", "broken"]) globalThis.localStorage.removeItem(`tc.words.net.tc-${mod}`);
  clock = 1_000_000;
  t.mock?.method(Date, "now", () => clock);
});
// Herdr starts another script engine, which has nothing of what the one before had in memory.
function anew() {
  for (const name of ["net", "net.engine", "net.gone"]) delete globalThis[Symbol.for(`tc.words.${name}`)];
}
const box = (text = "") => ({
  text,
  value() {
    return this.text;
  },
});
// A mod with one store, by place.
async function net(mod = `tc-${mods++}`, kept = {}) {
  const { WordNet, heard, lets, looksAtAll, sets } = await loadMod("../shared/word-net.js"),
    open = new Set(),
    make = () =>
      new WordNet(mod, {
        has: () => true,
        kept: (place) => kept[place] ?? [],
        puts: (place, words) => (kept[place] = [...(kept[place] ?? []), words]),
      });
  const types = (one, input, text) => {
    input.text = text;
    heard(input);
  };
  const waits = (one, ms) => {
    for (let at = 0; at < ms; at += 500) {
      clock += 500;
      one.looks();
    }
  };
  const on = (one, input, place) =>
    one.on(input, {
      place: () => place,
      had: () => input.text,
      isDone: () => !open.has(input),
      isOpen: () => open.has(input),
    });
  return { on, sets, lets, looksAtAll, make, kept, open, types, waits };
}
const withClock = (name, does) =>
  test(name, async (t) => {
    t.mock.method(Date, "now", () => clock);
    await does(t);
  });

withClock("words whose box is gone unsaved are back as a draft of their own, once", async () => {
  const { on, sets, lets, make, kept, open, types, waits } = await net(),
    one = make(),
    input = box();
  open.add(input);
  kept.a = ["the note"];
  on(one, input, "a");
  types(one, input, "Ship it");
  waits(one, 60_000);
  assert.deepEqual(kept.a, ["the note"], "not while you have them in front of you");
  const next = make();
  waits(next, 11_000);
  assert.deepEqual(kept.a, ["the note"], "nor while the next box can still take them over");
  waits(next, 60_000);
  assert.deepEqual(kept.a, ["the note", "Ship it"]);
});

withClock("nothing is back that was saved, sent, dropped or taken out", async () => {
  for (const how of ["saved", "sent", "dropped", "taken out", "on in another box"]) {
    const { on, sets, lets, make, kept, open, types, waits } = await net(),
      one = make(),
      input = box();
    open.add(input);
    on(one, input, "a");
    types(one, input, "Ship it");
    if (how === "saved") kept.a = ["Ship it now"];
    if (how === "sent") ((kept.a = ["Ship it"]), one.looks(), (kept.a = []));
    if (how === "dropped") lets(input);
    if (how === "taken out") types(one, input, "");
    if (how === "on in another box") kept.a = ["Ship it\nand more"];
    const before = JSON.stringify(kept);
    waits(make(), 60_000);
    assert.equal(JSON.stringify(kept), before, how);
  }
});

withClock(
  "what our own code puts over unsaved words leaves those on the list, also where nobody heard of them",
  async () => {
    for (const isHeard of [true, false]) {
      const { on, sets, lets, make, kept, open, types, waits } = await net(),
        one = make(),
        input = box("old");
      open.add(input);
      on(one, input, "a");
      if (isHeard) types(one, input, "old and new");
      else input.text = "old and new";
      sets(input, "from elsewhere");
      input.text = "from elsewhere";
      kept.a = ["from elsewhere"];
      waits(one, 60_000);
      assert.deepEqual(kept.a, ["from elsewhere", "old and new"]);
    }
  },
);

withClock("one that can't be looked at holds up no other, and is tried again", async () => {
  const { on, sets, lets, make, kept, open, waits, types } = await net(),
    one = make(),
    [bad, good] = [box(), box()];
  for (const [input, place] of [
    [bad, "bad"],
    [good, "good"],
  ]) {
    open.add(input);
    on(one, input, place);
    types(one, input, `in ${place}`);
  }
  const next = make();
  let isFull = true;
  const { kept: reads } = next;
  next.kept = (place) => {
    if (isFull && place === "bad") throw new Error("out of memory");
    return reads(place);
  };
  waits(next, 30_000);
  assert.deepEqual(kept, { good: ["in good"] });
  isFull = false;
  waits(next, 1000);
  assert.deepEqual(kept, { good: ["in good"], bad: ["in bad"] });
});

withClock(
  "a new script engine finds them on disk, and a list it can't read is set aside and stops nothing",
  async () => {
    const mod = "tc-after",
      key = `tc.words.net.${mod}`,
      { on, make, kept, open, types } = await net(mod),
      one = make(),
      input = box();
    open.add(input);
    on(one, input, "a");
    types(one, input, "Ship it");
    anew();
    const after = await net(mod, kept);
    after.waits(after.make(), 30_000);
    assert.deepEqual(kept.a, ["Ship it"]);
    assert.ok(!globalThis.localStorage.getItem(key));
    anew();
    globalThis.localStorage.setItem(key, '[{"words":"half');
    assert.equal((await net(mod, kept)).make().looks(), false);
    assert.equal(globalThis.localStorage.getItem(`${key}.unread`), '[{"words":"half');
  },
);

withClock(
  "a box that shows words another one never got kept has them as its own, and is asked to keep them",
  async () => {
    const { sets, make, kept, open, types, waits } = await net(),
      { keepsAll } = await loadMod("../shared/word-net.js"),
      one = make(),
      [was, now] = [box(), box()],
      at = (input, more = {}) => ({
        place: () => "a",
        had: () => "",
        isDone: () => !open.has(input),
        isOpen: () => open.has(input),
        ...more,
      });
    open.add(was);
    one.on(was, at(was));
    types(one, was, "Ship it");
    open.clear();
    open.add(now);
    one.on(now, at(now, { keeps: () => (kept.a = [now.text]) }));
    sets(now, "Ship it");
    now.text = "Ship it"; // Our own code put them there, so its page takes them for kept.
    assert.equal(
      keepsAll(() => {}),
      true,
    );
    assert.deepEqual(kept.a, ["Ship it"]);
    kept.a = [];
    types(one, was, ""); // Nothing is left on the list for the box that's gone.
    waits(one, 60_000);
    assert.deepEqual(kept.a, []);
  },
);

withClock("as Herdr closes it isn't all kept while a box can't be read, or is for nothing yet", async () => {
  const { on, make, open, types } = await net(),
    { keepsAll } = await loadMod("../shared/word-net.js"),
    one = make(),
    input = box();
  open.add(input);
  on(one, input, "a");
  assert.equal(
    keepsAll(() => {}),
    true,
  );
  const { value } = input;
  input.value = () => {
    throw new Error("out of memory");
  };
  assert.equal(
    keepsAll(() => {}),
    false,
  );
  input.value = value;
  const { kept: reads } = one;
  one.kept = () => null;
  types(one, input, "Ship it");
  assert.equal(
    keepsAll(() => {}),
    false,
  );
  one.kept = reads;
});

withClock("words go along with what they're for, also over a new script engine", async () => {
  const mod = "tc-after",
    moved = {},
    { make, kept, open, types, on } = await net(mod),
    follows = (place) => {
      if (!moved[place.key]) return false;
      place.key = moved[place.key];
      return true;
    },
    its = {
      has: () => true,
      follows,
      kept: ({ key }) => kept[key] ?? [],
      puts: ({ key }, words) => (kept[key] = [words]),
    },
    one = Object.assign(make(), its),
    input = box();
  open.add(input);
  on(one, input, { key: "a" });
  types(one, input, "Ship it");
  moved.a = "b";
  clock += 1000;
  one.looks();
  delete moved.a; // Another is at "a" from here on.
  anew();
  const after = await net(mod, kept);
  after.waits(Object.assign(after.make(), its), 30_000);
  assert.deepEqual(kept, { b: ["Ship it"] });
});

withClock(
  "after a new script engine they're back before you can have typed on, since no box can take them over",
  async () => {
    const mod = "tc-after",
      { on, make, kept, open, types } = await net(mod),
      one = make(),
      input = box();
    open.add(input);
    on(one, input, "a");
    types(one, input, "Ship it");
    anew();
    const after = await net(mod, kept);
    after.waits(after.make(), 3000);
    assert.deepEqual(kept.a, ["Ship it"]);
  },
);

withClock("an emptied box nobody told of isn't kept over the words", async () => {
  const { make, open, types, waits, kept } = await net(),
    { keepsAll } = await loadMod("../shared/word-net.js"),
    one = make(),
    input = box();
  let asked = 0;
  open.add(input);
  one.on(input, {
    place: () => "a",
    had: () => "",
    isDone: () => false,
    isOpen: () => open.has(input),
    keeps: () => asked++,
  });
  kept.a = ["Ship it"];
  types(one, input, "Ship it");
  input.text = ""; // Its page was stopped before it had put them in.
  const { kept: reads } = one;
  one.kept = () => {
    throw new Error("out of memory");
  };
  keepsAll(() => {});
  waits(one, 30_000);
  one.kept = reads;
  assert.equal(asked, 0);
});

withClock("words that never get saved are tried less and less often, and are held all the same", async () => {
  const { make, open, types, waits } = await net(),
    { keepsAll } = await loadMod("../shared/word-net.js"),
    one = make(),
    input = box();
  let asked = 0;
  open.add(input);
  one.on(input, {
    place: () => "a",
    had: () => "",
    isDone: () => false,
    isOpen: () => open.has(input),
    keeps: () => {
      asked++;
      throw new Error("out of memory");
    },
  });
  types(one, input, "Ship it");
  waits(one, 60_000);
  assert.ok(asked > 2 && asked < 8, `${asked} tries in the first minute`);
  asked = 0;
  waits(one, 600_000);
  assert.ok(asked > 5 && asked < 12, `${asked} tries in the ten after it`);
  assert.equal(
    keepsAll(() => {}),
    false,
  );
});

test("words two versions share the start of are still found where those were put together", async () => {
  const { isIn } = await loadMod("../shared/word-net.js");
  for (const [text, words, is] of [
    ["Ship it\ntoday", "Ship today", true],
    ["Ship it\ntoday", "Ship tonight", false],
    ["Ship it\ntoday", "Sell today", false],
    ["Ship it now", "Ship it", true],
    ["no\nyes", "no yes", true],
    ["Ship it", "", true],
  ])
    assert.equal(isIn([text], words), is, `${words} in ${text}`);
});

withClock("a letter typed before its box was for anything belongs to what that's for next", async () => {
  const { sets, make, kept, open, types, waits } = await net(),
    one = make(),
    input = box();
  let place = null;
  open.add(input);
  one.on(input, { place: () => place, had: () => "", isDone: () => false, isOpen: () => open.has(input) });
  types(one, input, "S");
  place = "a";
  kept.a = ["the note"];
  sets(input, "the note");
  input.text = "the note";
  waits(one, 30_000);
  assert.deepEqual(kept.a, ["the note", "S"]);
});

withClock("a list it can't read says so without a word of what's in it", async (t) => {
  const mod = "tc-broken",
    said = [];
  t.mock.method(console, "log", (...all) => said.push(all.join(" ")));
  globalThis.localStorage.setItem(`tc.words.net.${mod}`, "secret plan");
  (await net(mod)).make().looks();
  assert.equal(said.length, 1);
  assert.ok(!/secret|plan/.test(said[0]), said[0]);
});

withClock("words belong to what their box was for as they were typed, also once it's for something else", async () => {
  const { sets, make, kept, open, types, waits } = await net(),
    one = make(),
    input = box();
  let place = { id: "first" };
  const named = ({ id }) => kept[id] ?? [];
  Object.assign(one, { kept: named, puts: ({ id }, words) => (kept[id] = [...named({ id }), words]) });
  open.add(input);
  one.on(input, { place: () => place, had: () => "", isDone: () => false, isOpen: () => open.has(input) });
  types(one, input, "Ship it");
  place = { id: "second" };
  one.looks(); // A press has moved it on, and its words aren't out of it yet.
  sets(input, "");
  input.text = "";
  waits(one, 30_000);
  assert.deepEqual(kept, { first: ["Ship it"] });
  types(one, input, "Not yet");
  open.clear();
  waits(one, 30_000);
  assert.deepEqual(kept, { first: ["Ship it"], second: ["Not yet"] });
});

withClock("what came for a box while it was closed isn't yours to keep once it's open for something else", async () => {
  const { sets, make, kept, open, waits } = await net(),
    { skips } = await loadMod("../shared/word-net.js"),
    one = make(),
    input = box();
  one.on(input, { place: () => "a", had: () => "", isDone: () => false, isOpen: () => open.has(input) });
  input.text = "late";
  skips(input);
  open.add(input);
  sets(input, "");
  input.text = "";
  waits(one, 30_000);
  assert.deepEqual(kept, {});
});

withClock(
  "words whose box went halfway to something else go back to what they were for, and then all is kept",
  async () => {
    const { make, kept, open, types, waits } = await net(),
      { keepsAll } = await loadMod("../shared/word-net.js"),
      one = make(),
      input = box();
    let place = { id: "first" };
    const named = ({ id }) => kept[id] ?? [];
    Object.assign(one, { kept: named, puts: ({ id }, words) => (kept[id] = [...named({ id }), words]) });
    open.add(input);
    one.on(input, {
      place: () => place,
      had: () => "",
      isDone: () => false,
      isOpen: () => open.has(input),
      keeps() {},
    });
    types(one, input, "Ship it");
    place = { id: "second" }; // Stopped there, with its words still in it.
    waits(one, 20_000);
    assert.deepEqual(kept, { first: ["Ship it"] });
    assert.equal(
      keepsAll(() => {}),
      true,
    );
    open.clear();
    input.text = "Ship it now"; // And closed, with a letter nobody heard of.
    assert.equal(
      keepsAll(() => {}),
      false,
    );
  },
);

withClock("what isn't an entry of ours is set aside beside what was set aside before", async () => {
  const { make, waits, kept } = await net("tc-aside"),
    entry = (id, more) => ({ id, place: id, words: id, when: 1, engine: "before", ...more });
  localStorage.setItem("tc.words.net.tc-aside", "not a list");
  const one = make();
  waits(one, 1000);
  localStorage.setItem(
    "tc.words.net.tc-aside",
    JSON.stringify([entry("no place", { place: null }), null, entry("whole")]),
  );
  waits(one, 20_000);
  const aside = localStorage.getItem("tc.words.net.tc-aside.unread");
  assert.match(aside, /^not a list\n.*no place/);
  assert.deepEqual(kept, { whole: ["whole"] });
});

withClock("another storage's old list doesn't bring back what was let go", async () => {
  const { make, waits, kept } = await net("tc-later"),
    one = make(),
    list = JSON.stringify([{ id: "a", place: "q", words: "Ship it", when: 1, engine: "before" }]);
  kept.q = ["Ship it"];
  localStorage.setItem("tc.words.net.tc-later", list);
  waits(one, 1000);
  delete kept.q; // Sent.
  localStorage.setItem("tc.words.net.tc-later", list); // The tab you open later.
  waits(one, 30_000);
  assert.deepEqual(kept, {});
});

// Found by a review (2027-01-01).
withClock("what you made shorter is held once its box is gone, and counts as kept once it's on disk", async () => {
  const { on, make, kept, open, types, waits } = await net("tc-after"),
    { keepsAll } = await loadMod("../shared/word-net.js"),
    asks = () => keepsAll(() => true),
    one = make(),
    input = box("Do not merge this");
  kept.a = ["Do not merge this"];
  open.add(input);
  on(one, input, "a");
  types(one, input, "merge this");
  assert.equal(asks(), false);
  open.delete(input);
  waits(one, 1000);
  assert.equal(asks(), true);
  assert.match(globalThis.localStorage.getItem("tc.words.net.tc-after"), /merge this/);
  waits(one, 20_000);
  assert.deepEqual(kept.a, ["Do not merge this", "merge this"]);
});
withClock(
  "what you made shorter is there after a yes and a new engine, and after another box shows the longer one",
  async () => {
    for (const how of ["new engine", "another box"]) {
      anew();
      const older = await net("tc-after"),
        { on, sets, make, kept, open, types, waits } = older,
        { keepsAll } = await loadMod("../shared/word-net.js"),
        one = make(),
        input = box("Do not merge this");
      kept.a = ["Do not merge this"];
      open.add(input);
      on(one, input, "a");
      types(one, input, "merge this");
      waits(one, 500);
      open.delete(input);
      waits(one, 1000);
      assert.equal(
        keepsAll(() => true),
        true,
      );
      if (how === "new engine") {
        anew();
        const newer = await net("tc-after", kept);
        newer.waits(newer.make(), 20_000);
      } else {
        const again = box();
        open.add(again);
        on(one, again, "a");
        sets(again, "Do not merge this");
        again.text = "Do not merge this";
        waits(one, 20_000);
      }
      assert.deepEqual(kept.a, ["Do not merge this", "merge this"], how);
    }
  },
);
withClock("what was left alone for another engine is back once that one is gone", async () => {
  const older = await net("tc-after"),
    was = older.make();
  was.looks();
  anew();
  clock += 100;
  const newer = await net("tc-after", older.kept),
    now = newer.make(),
    input = box();
  newer.open.add(input);
  newer.on(now, input, "a");
  newer.types(now, input, "Ship it");
  older.waits(was, 120_000);
  assert.deepEqual(older.kept.a, ["Ship it"]);
});
withClock("with its shared state full an engine still writes down what you type", async () => {
  const key = "tc.words.net.tc-after";
  localStorage.setItem(key, JSON.stringify([{ id: "x", place: "b", words: "before", when: clock, engine: "gone" }]));
  host.refuseShared = () => {
    throw new Error("out of memory");
  };
  try {
    const { on, make, open, types } = await net("tc-after"),
      one = make(),
      input = box();
    open.add(input);
    on(one, input, "a");
    types(one, input, "Ship it");
    assert.match(localStorage.getItem(key), /before/);
    assert.match(localStorage.getItem(key), /Ship it/);
  } finally {
    delete host.refuseShared;
  }
});
withClock("a second engine that starts later is heard of too", async () => {
  const older = await net("tc-after"),
    was = older.make(),
    input = box();
  host.state.shared["tc.words.net.runs"] = "one that was gone at once";
  older.waits(was, 120_000);
  older.open.add(input);
  older.on(was, input, "a");
  older.types(was, input, "Ship it");
  older.open.delete(input);
  anew();
  const { make, kept, waits } = await net("tc-after", older.kept),
    now = make();
  now.looks();
  kept.a = ["Ship it"];
  now.looks();
  kept.a = [];
  for (let i = 0; i < 40; i++) {
    older.waits(was, 500);
    waits(now, 500);
  }
  assert.deepEqual(kept.a, []);
});
withClock(
  "as another mod's panel hears that Herdr closes, the list isn't written into that mod's storage",
  async () => {
    const { on, make, kept, open, types, waits } = await net("tc-after"),
      tabs = storage(),
      docs = globalThis.localStorage,
      one = make(),
      input = box();
    open.add(input);
    on(one, input, "a");
    types(one, input, "Ship it");
    const { keepsAll } = await loadMod("../shared/word-net.js"); // The copy that mod runs, which has no boxes of its own under the net.
    globalThis.localStorage = tabs;
    try {
      assert.equal(
        keepsAll(() => true),
        false,
      );
      assert.ok(!tabs.getItem("tc.words.net.tc-after"));
    } finally {
      globalThis.localStorage = docs;
    }
    waits(one, 1000);
    assert.match(docs.getItem("tc.words.net.tc-after"), /Ship it/);
    assert.deepEqual(kept, {});
  },
);
const twoEngines = async () => {
  const older = await net("tc-after"),
    was = older.make();
  anew();
  clock += 1000;
  const newer = await net("tc-after", older.kept);
  return { older, was, newer, now: newer.make() };
};
withClock("while an older engine still runs beside this one, what you sent here isn't put back by either", async () => {
  const { older, was, newer, now } = await twoEngines(),
    { kept, open, on, types } = newer,
    { looksAtAll } = newer,
    input = box();
  open.add(input);
  on(now, input, "a");
  const both = (times) => {
    for (let i = 0; i < times; i++) {
      clock += 250;
      was.looks();
      clock += 250;
      now.looks();
    }
  };
  both(1);
  types(now, input, "Ship it");
  clock += 250;
  was.looks();
  kept.a = ["Ship it"];
  looksAtAll(); // As a press on Send does.
  kept.a = [];
  open.delete(input);
  input.text = "";
  clock += 250;
  now.looks();
  both(6);
  newer.waits(now, 120_000);
  assert.deepEqual(kept.a, []);
});
withClock("an older engine leaves what was sent here alone, also once nothing is held here", async () => {
  const older = await net("tc-after"),
    was = older.make(),
    input = box();
  older.open.add(input);
  older.on(was, input, "a");
  older.types(was, input, "Ship it");
  older.open.delete(input);
  clock += 100;
  anew();
  const { make, kept, waits } = await net("tc-after", older.kept),
    now = make();
  now.looks();
  kept.a = ["Ship it"];
  now.looks();
  kept.a = [];
  for (let i = 0; i < 40; i++) {
    older.waits(was, 500);
    waits(now, 500);
  }
  assert.deepEqual(kept.a, []);
});
withClock("the last letters in an older engine are written down, also once a newer one wrote there", async () => {
  const older = await net("tc-after"),
    was = older.make(),
    input = box();
  older.open.add(input);
  older.on(was, input, "a");
  was.looks();
  clock += 1000;
  older.types(was, input, "Ship");
  clock += 100;
  older.types(was, input, "Ship it now");
  anew();
  const { make } = await net("tc-after", older.kept);
  make().looks();
  was.looks();
  assert.match(globalThis.localStorage.getItem("tc.words.net.tc-after"), /Ship it now/);
});
withClock("words written down while the clock was ahead are back all the same", async () => {
  const older = await net("tc-after"),
    one = older.make(),
    input = box();
  older.open.add(input);
  older.on(one, input, "a");
  older.types(one, input, "Ship it");
  anew();
  clock -= 3600_000 / 4;
  const newer = await net("tc-after", older.kept);
  newer.waits(newer.make(), 60_000);
  assert.deepEqual(older.kept.a, ["Ship it"]);
});

// Whether `keepsAll` says yes, with `input` the box that has the keyboard.
const saysYes = async (one, input) => {
  const { keepsAll } = await loadMod("../shared/word-net.js");
  one.typing = () => ({ input });
  return keepsAll(() => true);
};
withClock("it's no yes while the box you see says something else than what's kept", async () => {
  const { on, make, kept, open, types, waits } = await net("tc-after"),
    one = make(),
    input = box();
  open.add(input);
  on(one, input, "a");
  types(one, input, "merge this");
  kept.a = ["merge this"];
  waits(one, 1000);
  assert.equal(await saysYes(one, input), true);
  kept.a = ["Do not merge this"]; // An older box saved over it.
  assert.equal(await saysYes(one, input), false);
  open.delete(input);
  assert.equal(await saysYes(one, input), true, "with that box closed it's for nobody");
});
withClock("nor while what you took a word out of still waits to go over it", async () => {
  const { on, make, kept, open, types, waits } = await net("tc-after"),
    one = make(),
    input = box();
  let down = [];
  one.waits = () => down;
  open.add(input);
  on(one, input, "a");
  types(one, input, "Do not merge this");
  types(one, input, "merge this");
  kept.a = ["merge this"];
  waits(one, 1000);
  assert.equal(await saysYes(one, input), true);
  down = ["Do not merge this"];
  assert.equal(await saysYes(one, input), false);
  types(one, input, "merge that");
  kept.a = ["merge that"];
  down = ["merge that, please"]; // Typed on in another box, and on its way here.
  waits(one, 1000);
  assert.equal(await saysYes(one, input), true);
});
withClock(
  "and words you cancelled need nothing kept for a yes, nor does a box that's for the next one by now",
  async () => {
    const { on, lets, make, kept, open, types, waits } = await net("tc-after"),
      one = make(),
      input = box();
    one.kept = ({ id }) => kept[id] ?? [];
    open.add(input);
    on(one, input, { id: "a" });
    types(one, input, "Ship it");
    lets(input);
    assert.equal(await saysYes(one, input), true);
    types(one, input, "Ship it now");
    assert.equal(await saysYes(one, input), false);
    kept.a = ["Ship it now"];
    waits(one, 1000);
    one.on(input, { place: () => ({ id: "b" }), had: () => input.text, isDone: () => false, isOpen: () => true }); // Added, and emptying it was stopped.
    assert.equal(await saysYes(one, input), true);
  },
);
withClock("a word taken out as its box goes is noted by then", async () => {
  const { on, make, kept, open, types, waits } = await net("tc-after"),
    one = make(),
    input = box();
  kept.a = ["Do not merge this"];
  open.add(input);
  on(one, input, "a");
  types(one, input, "Do not merge this");
  types(one, input, "merge this");
  open.delete(input); // No look came in between.
  waits(one, 30_000);
  assert.deepEqual(kept.a, ["Do not merge this", "merge this"]);
});
