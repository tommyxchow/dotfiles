// Tests for town-strip.js. Run: node --test herdr-app/mods/tc-side/town-strip.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { find, findAll, host, kids, loadMod, style, text, theme } from "../../test/fake-host.mjs";

const { TownStrip, placeOf, placesOf, sayingOf } = await loadMod("tc-side/town-strip.js");
const { tell } = await import("../../shared/tell.js"),
  { FULL } = await loadMod("tc-side/usage-foot.js");
const { reaches, signAt } = await import("../../shared/figure.js");
const { HOLIDAYS } = await import("../../shared/holidays.js");
const EDGE = 8;
const { HQ_WEARS } = await import("../../shared/worn.js");
const { Motion } = await import("../../shared/motion.js");
const { div } = await import("gpui-kit");
const NOON = new Date(2026, 11, 22, 12).getTime(),
  MINUTE = 60_000;
const pet = (address, state = "working", more = {}) => ({
  address,
  name: address,
  app: { icon: "icons/claude.svg", tint: false },
  state,
  yours: null,
  since: NOON,
  ...more,
});
// All an element is, but for what it does.
const whole = (el) =>
  el && typeof el === "object"
    ? [el.kind, el.elementId, el.calls.filter(([name]) => !name.startsWith("on_")), kids(el).map(whole)]
    : el;
const inFull = ({ name = "", says }) => (name + says).replace("\u00a0", " ");

test("its place is as high whatever shipped, and only the ground with who's on it takes about three rows", () => {
  assert.equal(placeOf("town"), 168);
  assert.ok(placeOf("pets") > 50 && placeOf("pets") < 90, `${placeOf("pets")}`);
  assert.ok(Number.isInteger(placeOf("pets")));
  assert.equal(placeOf(null), 0);
});

test("with no session and nothing shipped the hills are there all the same, from edge to edge", () => {
  for (const wide of [200, 301, 480]) {
    const one = standing([], { shipped: 0 });
    one.settle("town", wide);
    for (const form of ["town", "pets"]) {
      const drawn = one.draw(form, wide);
      assert.ok(find(drawn, "town-strip"));
      assert.ok(one.strip.shown.its.to - one.strip.shown.its.from >= wide / 2);
      assert.equal(style(drawn, "h"), placeOf(form));
    }
  }
});

test("one more that shipped comes in over what was there, and a new width shows more of it", () => {
  const one = standing([]),
    fronts = () => findAll(one.draw(), (n) => n.elementId?.startsWith("town-front-")).map((n) => style(n, "opacity"));
  assert.deepEqual(fronts(), [1]);
  one.told.shipped = 2;
  assert.deepEqual(fronts(), [1], "until the new ones are made");
  const seen = [];
  for (let i = 0; i < 200; i++) {
    one.fire();
    seen.push(fronts().join());
  }
  const [comes, isIn] = ["1,0", "1,1"].map((one) => seen.indexOf(one));
  assert.ok(comes >= 0 && isIn > comes && !seen.includes("0,1"), "the old one stays whole under it");
  assert.equal(seen.at(-1), "1");
  const { its } = one.strip.shown;
  one.draw("town", 310);
  one.fire();
  assert.equal(one.strip.shown.its, its, "an edge that's dragged a little shows more of the same");
});

test("with nobody at work the light still goes on: one draw of the sidebar for each step, none in between, and nothing fades", (t) => {
  let now = new Date(2026, 11, 22, 12).getTime();
  t.mock.method(Date, "now", () => now);
  const one = standing([]);
  let [asked, fades] = [0, 0];
  one.cx.notify = () => {
    asked++;
    one.draw();
    if (one.strip.under || !one.strip.isIn) fades++;
  };
  const asks = (hours, scrolls = false) => {
    asked = 0;
    for (const end = now + hours * 60 * MINUTE; now < end; now += 5000) {
      one.strip.tick(one.cx, { log: [], scrolled: scrolls ? now : 0 }, now);
      one.fire();
    }
    return asked;
  };
  assert.equal(asks(3), 0, "all of it is the day's");
  assert.equal(asks(4, true), 0, "none while you scroll");
  now -= 4 * 60 * MINUTE;
  one.strip.lookedAt = 0;
  const turns = asks(4);
  assert.ok(turns >= 60 && turns <= 66, `${turns} for the evening and the night`);
  assert.equal(fades, 0);
  assert.equal(one.strip.shown.its.light, "night");
  assert.equal(asks(3), 0);
  one.strip.leave();
  assert.equal(asks(12), 0, "none with the hills folded away");
});

test("while one hour goes over into the next both skies show, and never less than a whole one", (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const day = new Date(2026, 11, 22).getTime(),
    skies = (hour) => {
      now = day + hour * 60 * MINUTE;
      const one = standing([]);
      return findAll(one.strip.sky(300, 200), (n) => n.elementId?.startsWith("town-sky-")).map((n) => [
        n.elementId.slice(9),
        style(n, "opacity"),
      ]);
    };
  assert.deepEqual(skies(12), [["sky-day.png", 1]]);
  let mixed = 0;
  for (let hour = 15; hour < 19; hour += 0.05) {
    const all = skies(hour);
    assert.ok(all.length <= 2);
    if (all.length < 2) continue;
    mixed++;
    const [under, over] = all.map(([, part]) => part);
    assert.ok(1 - (1 - under) * (1 - over) > 0.94, `${under} ${over}`);
  }
  assert.ok(mixed > 20, `${mixed}`);
});

test("a layer that says it looks the same draws the same, whatever happens meanwhile, and at rest each says so", () => {
  const pets = [pet("a"), pet("b", "idle")],
    one = standing(pets),
    LAYERS = ["back", "fog", "front", "crew"],
    seen = new Map();
  let wide = 300;
  const look = () => {
    one.draw("town", wide);
    return LAYERS.map((layer) => one.strip.look(layer, wide));
  };
  const check = () => {
    one.draw("town", wide);
    LAYERS.forEach((layer) => {
      const said = `${layer} ${one.strip.look(layer, wide)}`,
        el = one.layer(layer, wide),
        its = JSON.stringify(whole(el));
      if (seen.has(said)) assert.equal(its, seen.get(said), said);
      seen.set(said, its);
    });
  };
  const rests = look();
  check();
  assert.deepEqual(look(), rests, "nothing happened");
  assert.equal(one.strip.look("people", wide), null);
  const crewOnly = (change) => {
    const was = look();
    change();
    const now = look();
    assert.deepEqual(
      LAYERS.filter((_layer, i) => was[i] !== now[i]),
      ["crew"],
    );
    check();
  };
  crewOnly(() => (pets[1].state = "blocked"));
  crewOnly(() => pets.push(pet("c")));
  one.told.shipped = 0;
  check();
  one.told.shipped = 3;
  for (let i = 0; i < 300; i++) {
    one.fire();
    check();
  }
  assert.notEqual(look()[0], rests[0], "another land");
  wide = 340;
  for (let i = 0; i < 300; i++) {
    one.fire();
    check();
  }
  assert.ok(seen.size > 8, `${seen.size}`);
});

test("each stays where it is as its work starts, stops and moves on, and two side by side work after one another", () => {
  const pets = [pet("a", "working", { steps: [{ id: "build", at: "now" }] }), pet("b")],
    one = standing(pets),
    spot = (i = 0) => one.strip.spot(pets[i], 320),
    was = spot();
  assert.notEqual(was.late, spot(1).late);
  for (const [state, id] of [
    ["working", "review"],
    ["blocked", "review"],
    ["done", "review"],
    ["idle", "build"],
  ]) {
    pets[0] = pet("a", state, { steps: [{ id, at: "now" }] });
    one.draw();
    assert.deepEqual([spot().left, spot().up, spot().x], [was.left, was.up, was.x], state);
  }
});

test("HQ stands at their head, and nobody there is moved by the others", () => {
  const all = [pet("a"), pet("hq", "idle", { hq: true }), pet("b"), pet("c")],
    has = placesOf(new Map(), all, 4);
  assert.equal(has.get("hq"), 0);
  assert.deepEqual([...has.values()].sort(), [0, 1, 2, 3]);
  assert.deepEqual(placesOf(has, all.toReversed(), 4), has);
  assert.deepEqual([...placesOf(new Map(), all, 2).keys()].sort(), ["a", "b"], "a narrow one is for who's at work");
});

test("how one at work stands still doesn't depend on when it stopped", () => {
  const one = standing([pet("a", "working", { wears: "horse" })]),
    crew = () => JSON.stringify(whole(find(one.layer("crew", 300), "town-crew-a"))),
    rests = crew();
  one.strip.moves.at = 11 * 140;
  assert.equal(crew(), rests);
  Object.assign(one.strip.moves, { goes: true });
  assert.notEqual(crew(), rests, "and on it goes");
});

test("HQ looks toward whoever reported last, and up at one that's out on the land", () => {
  const hq = pet("hq", "working", { hq: true, wears: HQ_WEARS }),
    looks = (...pets) => {
      const one = standing([hq, ...pets]);
      return [one, one.strip.spot(hq, 300).pose];
    };
  assert.equal(looks(pet("a", "working", { since: 5 }))[1], "stands", "nobody has reported");
  const [one, pose] = looks(
    pet("a", "done", { wears: "wolf", since: 9 }),
    pet("b", "blocked", { wears: "lion", since: 5 }),
    pet("c", "working", { wears: "bear", since: 20 }),
  );
  one.strip.roam.at.clear();
  assert.ok(["up", "right"].includes(pose));
  assert.equal(one.strip.spot(hq, 300).pose, "right");
  one.strip.roam.at.set("b", one.strip.roam.spots[0].id);
  assert.equal(one.strip.spot(hq, 300).pose, "right", "at the last one, wherever the others are");
  one.strip.roam.at.set("a", one.strip.roam.spots[0].id);
  assert.equal(one.strip.spot(hq, 300).pose, "up");
});

test("the dot of one that needs you is clear of HQ's dragon, the edge of the sidebar and who's before it", () => {
  for (const hq of [[], [pet("hq", "working", { hq: true, wears: HQ_WEARS })]])
    for (const wide of [240, 300, 368, 440, 576]) {
      const one = standing([...hq, ...[..."abcdefghijk"].map((id) => pet(id, "blocked", { wears: "cat" }))]);
      one.draw("town", wide);
      const spots = one.strip
        .inView()
        .map((its) => ({ ...one.strip.spot(its, wide), its }))
        .sort((a, b) => a.left - b.left);
      spots.forEach(({ left, its }, i) => {
        if (its.hq) return;
        const starts = left + signAt({ animal: its.wears }),
          before = spots[i - 1];
        assert.ok(
          starts >= (before ? before.left + (before.its.hq ? 42 : before.across) : 0),
          `${its.address} at ${wide}: ${starts}`,
        );
      });
      assert.ok(spots.at(-1).left + 30 <= wide - EDGE, `the last at ${wide}`);
    }
});

test("past the places at the front the rest are out on the land, so twelve are there at Tommy's width, and one of them comes to the front to ask", () => {
  const wears = ["dog", "cat", "wolf", "giraffe", "elephant", "gorilla", "whale", "bear", "lion", "panda", "zebra"],
    pets = [
      pet("hq", "working", { hq: true, wears: HQ_WEARS }),
      ...wears.map((one, i) => pet(`a${i}`, i > 7 ? "idle" : "working", { wears: one })),
    ],
    one = standing(pets);
  one.draw("town", 480);
  const spots = () => one.strip.inView().map((its) => ({ ...one.strip.spot(its, 480), address: its.address }));
  assert.equal(spots().length, 12);
  for (const { left, address } of spots()) assert.ok(left >= 0 && left + 30 <= 480, `${address} at ${left}`);
  assert.equal(new Set(spots().map(({ left, up }) => `${left} ${up}`)).size, 12, "nobody on somebody else");
  const [last] = [...one.strip.places].find(([, place]) => place >= 9),
    i = pets.findIndex(({ address }) => address === last);
  pets[i] = { ...pets[i], state: "blocked" };
  one.draw("town", 480);
  assert.ok(one.strip.places.get(last) < 9, "it has a place at the front now");
  assert.ok(spots().find(({ address }) => address === last).up < 40);
  one.draw("pets", 480);
  assert.equal(one.strip.places.size, 9, "with only the ground there's no land to be out on");
});

test("one out on the land whose work goes wrong comes to the front to say so", () => {
  const pets = [
      pet("hq", "working", { hq: true, wears: HQ_WEARS }),
      ...["dog", "cat", "wolf", "bear", "lion", "panda", "zebra"].map((wears, i) =>
        pet(`a${i}`, ["blocked", "waiting", "idle"][i] ?? "working", { wears }),
      ),
    ],
    one = standing(pets);
  one.draw("town", 300);
  const front = 5,
    [last] = [...one.strip.places].find(([, place]) => place >= front),
    i = pets.findIndex(({ address }) => address === last);
  pets[i] = { ...pets[i], state: "wrong" };
  one.draw("town", 300);
  assert.ok(one.strip.places.get(last) < front, "with one that's blocked there too");
  assert.ok(one.strip.places.get("a0") < front);
});

test("a press on one goes to its session, and only hills with something shipped open its list", () => {
  const one = standing([pet("a", "working"), pet("b", "idle", { app: { icon: "icons/opencode.svg", tint: true } })]);
  find(one.draw(), "town-pet-a").handlers.on_click(null, one.cx);
  find(one.draw(), "town-strip").handlers.on_click(null, one.cx);
  assert.deepEqual(one.went, ["a", "shipped"]);
  const none = standing([pet("a")], { shipped: 0 });
  assert.equal(find(none.draw(), "town-strip").handlers.on_click, undefined);
  assert.ok(find(one.draw("pets"), "town-pet-a"), "where it's too short they are there on their ground");
  assert.equal(find(one.draw(null), "town-pet-a"), null);
});

test("each keeps its place, and new ones start in the middle", () => {
  const two = placesOf(new Map(), [pet("a"), pet("b", "idle")], 5);
  assert.deepEqual(Object.fromEntries(two), { a: 2, b: 1 });
  const more = placesOf(two, [pet("c", "blocked"), pet("b", "done"), pet("a", "idle")], 5);
  assert.deepEqual(Object.fromEntries(more), { a: 2, b: 1, c: 3 });
  const one = placesOf(more, [pet("a", "idle"), pet("c", "blocked"), pet("b")], 1);
  assert.deepEqual([...one], [["c", 0]], "in a narrower sidebar");
  const three = placesOf(new Map(), [pet("a"), pet("b"), pet("c")], 3),
    still = placesOf(three, [pet("new"), pet("a"), pet("b"), pet("c")], 3);
  assert.deepEqual(Object.fromEntries(still), Object.fromEntries(three), "one just as urgent takes nobody's place");
});

test("one who speaks and loses the place leaves the others as they are", () => {
  const pets = [
      pet("a", "blocked"),
      pet("b", "blocked"),
      pet("c", "working", { steps: [{ id: "build", at: "now" }] }),
      pet("d", "working", { steps: [{ id: "plan", at: "now" }] }),
      pet("e", "idle"),
    ],
    one = standing(pets);
  one.strip.bubble = { who: "e", says: "done", name: "e" };
  one.draw();
  pets.push(...[..."fghi"].map((id) => pet(id, "blocked")));
  const drawn = one.draw();
  assert.equal(find(drawn, "town-pet-e"), null);
  assert.ok(style(find(drawn, "town-pet-a"), "h") > 0);
});

test("with more of them than places each that needs you has one, then there's one of each kind, and then the most urgent", () => {
  const asks = [..."abcdef"].map((id) => pet(id, "blocked")),
    others = [pet("works"), pet("works-too"), pet("rests", "idle"), pet("ended", "done")],
    who = (all, places, was = new Map()) => [...placesOf(was, all, places).keys()].sort();
  assert.deepEqual(who([...others, asks[0], asks[1]], 5), ["a", "b", "ended", "rests", "works"]);
  assert.deepEqual(
    who([...others, ...asks], 7),
    ["a", "b", "c", "d", "e", "ended", "f"],
    "all who need you, and one more",
  );
  assert.deepEqual(who([...others, ...asks, { ...pet("hq"), hq: true }], 7), [..."abcdef", "hq"]);
  assert.deepEqual(who([...others, ...asks], 2), ["a", "b"]);
  const was = placesOf(new Map(), others, 4);
  assert.ok(who([...others, asks[0]], 4, was).includes("a"), "also once all the places are taken");
});

test("what's most urgent is said first, each thing once a day, and what can wait leaves a long time between", () => {
  const told = {
      now: NOON,
      missed: 3,
      day: { count: 12, beats: true, most: false, more: 4 },
      pets: [pet("a", "wrong"), pet("b", "blocked", { yours: { id: 205 } }), pet("c", "blocked"), pet("d")],
    },
    said = new Set(),
    all = [];
  for (let next; (next = sayingOf(told, said, 30 * MINUTE)); said.add(next.key)) all.push([next.who, inFull(next)]);
  assert.deepEqual(all.slice(0, 4), [
    ["b", "I need you: 205"],
    ["c", "C here, I need you"],
    ["a", "A here, something went wrong"],
    [null, "3 shipped while you were away"],
  ]);
  assert.deepEqual(all.slice(4), [[null, "4 more shipped than yesterday"]]);
  assert.equal(
    sayingOf({ ...told, day: { ...told.day, most: true } }, said, 30 * MINUTE).says,
    "The most shipped in a week",
  );
  assert.equal(sayingOf(told, new Set(), 2 * MINUTE).says, "I need you: 205");
  assert.equal(sayingOf(told, new Set(), 20_000), null, "several who need you don't talk at once");
  assert.equal(sayingOf({ ...told, pets: [] }, new Set(), 2 * MINUTE).says, "3 shipped while you were away");
  assert.equal(sayingOf({ ...told, pets: [], missed: 0 }, new Set(), 2 * MINUTE), null);
  const again = { ...told, pets: [pet("b", "blocked", { yours: { id: 206 } })] };
  assert.equal(sayingOf(again, said, 30 * MINUTE).says, "I need you: 206", "another question is something new");
});

// The strip with a town's picture and these standing there, and time that goes by in ticks.
function standing(pets, { log = [], shipped = 1, day = null } = {}) {
  const told = { shipped };
  host.reset({ window: { visible: true } });
  localStorage.removeItem("town.said");
  let active = true,
    now = NOON;
  globalThis.window = { ...globalThis.window, is_window_active: () => active };
  const timers = [],
    cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after: (_ms, fn) => timers.push(fn) } },
    strip = new TownStrip(),
    motion = new Motion(),
    // Drawn as the list draws it, with what it started by then over.
    draw = (form = "town", wide = 300, colors = {}) => {
      const t = motion.on(new Proxy(theme(), { get: (its, name) => colors[name] ?? its[name] }), cx);
      strip.set(t, { form, wide, pets, shipped: told.shipped, day, cx });
      // As the sidebar has them, one over the other.
      return div()
        .w(wide)
        .h(placeOf(form))
        .children([
          strip.back(t, wide),
          strip.fog(t, wide),
          strip.front(t, wide, () => went.push("shipped")),
          strip.crew(t, wide),
          strip.people(t, { wide, open: (address) => went.push(address), answer: (one) => went.push(one) }),
        ]);
    },
    went = [],
    fire = () => {
      for (const fn of timers.splice(0)) fn(cx);
    };
  // Until the hills are made and all the way in.
  const settle = (...how) => {
    draw(...how);
    for (let i = 0; i < 400 && timers.length; i++) {
      fire();
      draw(...how);
    }
  };
  settle();
  return {
    settle,
    strip,
    told,
    draw,
    layer: (name, wide) => strip[name](motion.on(theme(), cx), wide, () => {}),
    went,
    fire,
    cx,
    // What it says `ms` later, with a tick every second or sooner, as the sidebar has them.
    after(ms, { scrolled = 0 } = {}) {
      for (const end = now + ms; now < end;) {
        now = Math.min(end, now + 1000);
        strip.tick(cx, { log, scrolled }, now);
        fire();
      }
      const says = find(draw(), "town-says");
      return says && text(says).replace("\u00a0", " ");
    },
    // The first thing it says in the next `ms`, or null.
    says(ms) {
      for (let left = ms; left > 0; left -= 1000) {
        const says = this.after(1000);
        if (says) return says;
      }
      return null;
    },
    now: (ms) => (now += ms),
    // Minimized, or asleep: nothing asks anything of it.
    gone(ms) {
      now += ms;
    },
    front(is) {
      active = is;
    },
  };
}

test("one of them says it for a few seconds and never again that day, not while you point there or scroll, and no longer once you're gone", () => {
  const pets = [pet("a", "blocked", { yours: { id: 205 } })],
    one = standing(pets);
  one.strip.over = true;
  assert.equal(one.says(MINUTE), null);
  one.strip.over = false;
  assert.equal(one.after(1000, { scrolled: NOON + MINUTE }), null);
  assert.equal(one.says(5000), "I need you: 205");
  assert.equal(one.after(6000), "I need you: 205");
  find(one.draw(), "town-says-in").handlers.on_click(null, one.cx);
  assert.equal(one.went[0].yours.id, 205, "a press goes to the question");
  one.strip.over = true;
  assert.equal(one.after(10_000), "I need you: 205", "one you point at stays");
  one.strip.over = false;
  assert.equal(one.after(2000), null);
  assert.equal(one.says(60 * MINUTE), null);
  pets.push(pet("b", "blocked"), pet("c", "blocked"));
  one.draw();
  assert.equal(one.says(3000), "B here, I need you");
  one.front(false);
  assert.equal(one.after(1000), null, "Herdr is behind another window");
  one.front(true);
  assert.equal(one.says(50_000), null, "two of them don't talk at once");
  assert.equal(one.says(15_000), "C here, I need you");
  find(one.draw(), "town-pet-b").handlers.on_hover(true, one.cx);
  assert.equal(one.strip.bubble.up, true, "it's another's");
  find(one.draw(), "town-pet-c").handlers.on_hover(true, one.cx);
  assert.equal(one.strip.bubble.up, false, "its tooltip takes its bubble's place");
});

test("what one says is gone once it isn't so, even with the pointer on it", () => {
  for (const goes of [(pets) => pets.splice(0, 1, pet("a")), (pets) => pets.splice(0, 1)]) {
    const pets = [pet("a", "blocked", { yours: { id: 205 } })],
      one = standing(pets);
    assert.equal(one.says(3000), "I need you: 205");
    one.strip.over = true;
    goes(pets);
    if (!pets.length) assert.equal(find(one.draw(), "town-says"), null, "it doesn't move to the town's middle first");
    one.draw();
    assert.equal(one.after(2000), null);
  }
});

test("what one says is over nobody's place to press, and says who it is on a rest", () => {
  const pets = [pet("a", "blocked"), pet("b"), pet("c", "idle"), pet("d", "done")],
    one = standing(pets),
    box = (drawn, id) => ["bottom", "h"].map((name) => style(find(drawn, id), name));
  assert.ok(box(one.draw(), "town-pet-b")[1] >= 30, "the whole of it, and nothing over it");
  assert.equal(one.says(3000), "A here, I need you");
  for (const form of ["town", "pets"])
    for (const wide of [200, 300, 485]) {
      const drawn = one.draw(form, wide),
        [from] = box(drawn, "town-says");
      for (const address of one.strip.places.keys()) {
        const [bottom, high] = box(drawn, `town-pet-${address}`);
        assert.ok(bottom + high <= from, `${address}: ${high} from ${bottom} up, and what's said starts at ${from}`);
        assert.ok(high >= 20, `${address} is still easy to press`);
      }
      assert.match(find(drawn, "town-says").tip ?? "none", /^A\nNeeds you/);
    }
});

test("a long name is cut, and what it says is whole", () => {
  const name = "Fix the sidebar so long names never get cut",
    one = standing([pet("a", "blocked", { name })]);
  assert.equal(one.says(3000), `${name} here, I need you`);
  const [says, its] = ["\u00a0here, I need you", name].map(
    (words) => findAll(find(one.draw(), "town-says"), (n) => text(n) === words)[0],
  );
  assert.equal(style(its, "min_w"), 0);
  assert.equal(style(says, "min_w"), undefined);
  const narrow = findAll(find(one.draw("town", 160), "town-says"), (n) => text(n) === "\u00a0here, I need you")[0];
  assert.equal(style(narrow, "min_w"), undefined);
  // In the narrowest sidebar the town's own words don't fit by themselves.
  one.strip.bubble = { key: "missed", who: null, says: "27 shipped while you were away", at: NOON, up: true };
  const words = (wide) => findAll(find(one.draw("town", wide), "town-says"), (n) => text(n).startsWith("27")).at(-1);
  assert.deepEqual(
    [300, 160].map((wide) => style(words(wide), "min_w")),
    [undefined, 0],
  );
});

const shipped = (at, i) => ({ kind: "shipped", repo: "shop", change: `fix: thing ${i}`, at });
test("back after a while, it says how many shipped meanwhile, past midnight too, and nothing after a moment away or with nothing new", () => {
  const log = [1, 20, 30].map((min) => shipped(NOON + min * MINUTE, min)).reverse(),
    one = standing([], { log });
  const behind = (ms) => {
    one.front(false);
    one.after(ms);
    one.front(true);
    return one.says(8000);
  };
  assert.equal(behind(2 * MINUTE), null);
  assert.equal(behind(40 * MINUTE), "2 shipped while you were away");
  one.after(20_000);
  log.unshift(shipped(NOON + 60 * MINUTE, 60));
  one.gone(30 * MINUTE);
  assert.equal(one.says(2000), null, "not before the window has settled");
  assert.equal(one.says(3000), "1 shipped while you were away");
  one.after(20_000);
  assert.equal(behind(9 * 60 * MINUTE), null);
  log.unshift(...[11, 12, 13].map((hour) => shipped(NOON + hour * 60 * MINUTE, hour)));
  assert.equal(behind(9 * 60 * MINUTE), "3 shipped while you were away");
});

test("only what shipped while you were away counts, not what did while there was no room for the town", () => {
  const log = [120, 30].map((min) => shipped(NOON + min * MINUTE, min)),
    one = standing([], { log }),
    tick = () => one.strip.tick(one.cx, { log, scrolled: 0 }, one.now(0));
  one.draw(null);
  one.gone(10 * MINUTE);
  for (const end = one.now(0) + 180 * MINUTE; one.now(0) < end; one.gone(4000)) tick();
  one.draw();
  assert.equal(one.says(MINUTE), null);
  // Back in the morning, before there's a picture of the new day.
  one.draw(null);
  log.unshift(shipped(one.now(0) + 60 * MINUTE, 300));
  one.gone(8 * 60 * MINUTE);
  tick();
  one.draw();
  // A look at another window before it was said.
  one.front(false);
  one.after(1000);
  one.front(true);
  assert.equal(one.says(8000), "1 shipped while you were away");
  one.after(20_000);
  // Back for a moment between two times away.
  log.unshift(shipped(one.now(0) + MINUTE, 301));
  one.gone(60 * MINUTE);
  one.after(1000);
  one.gone(6 * MINUTE);
  assert.equal(one.says(8000), "1 shipped while you were away");
});

test("a while away with nothing new doesn't bring on the next of what can wait", () => {
  const day = { count: 12, beats: true, most: false, more: 4 },
    one = standing([], { day });
  assert.equal(one.says(3000), "4 more shipped than yesterday");
  one.after(20_000);
  day.most = true;
  one.gone(6 * MINUTE);
  assert.equal(one.says(MINUTE), null);
  assert.equal(one.says(27 * MINUTE), "The most shipped in a week");
});

test("what one beside HQ says goes past HQ's hat and still points at who says it", () => {
  for (const wide of [260, 340, 480]) {
    const one = standing([pet("hq", "working", { hq: true, wears: HQ_WEARS }), pet("nav", "blocked")]);
    one.draw("town", wide);
    assert.equal(one.says(3000), "Nav here, I need you");
    const drawn = one.draw("town", wide),
      from = style(find(drawn, "town-says"), "left"),
      hq = style(find(drawn, "town-pet-hq"), "left"),
      says = one.strip.spot(
        one.strip.pets.find(({ address }) => address === "nav"),
        wide,
      );
    assert.ok(from >= hq + 36, `${from} is past ${hq + 36} at ${wide}`);
    assert.ok(from + 12 <= says.x, `its point is at ${says.x}, in from ${from}`);
  }
});

test("HQ and the hat of any day fit where there's only the ground", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const year = Array.from({ length: 366 }, (_, i) => new Date(2027, 0, 1 + i, 12));
  for (const { name, on } of [{ name: "any day", on: (d) => d.getMonth() === 5 }, ...HOLIDAYS]) {
    t.mock.timers.setTime(year.find(on).getTime());
    for (let wide = 184; wide < 500; wide += 8) {
      const hq = pet("hq", "working", { hq: true, wears: HQ_WEARS }),
        one = standing([hq, pet("a")]);
      one.draw("pets", wide);
      const { up } = one.strip.spot(hq, wide),
        top = up + 30 + reaches(hq, 36);
      assert.ok(top <= placeOf("pets"), `${name} at ${wide}: ${top} of ${placeOf("pets")}`);
    }
  }
  assert.ok(Number.isInteger(placeOf("pets")));
});

test("a walk draws whoever stands there and nothing else, holds still in a scroll or out of sight, and pointing finds one on its way", (t) => {
  let now = NOON;
  t.mock.method(Date, "now", () => now);
  const pets = ["wolf", "lion", "seal", "cat"].map((wears, i) => pet(`a${i}`, "working", { wears })),
    one = standing(pets),
    drawn = [];
  one.strip.moves.views.crew = { view: "crew", every: 1, there: () => true };
  one.cx.notify = (view) => drawn.push(view ?? "all");
  const tick = (more = {}) => one.strip.tick(one.cx, { log: [], scrolled: 0, ...more }, now),
    goes = () => one.strip.roam.goes;
  one.strip.said = () => new Set(["asks"]);
  while (!goes() || !one.strip.roam.walks.size) {
    now += 1000;
    tick();
    if (one.strip.roam.trick) one.strip.roam.trick = null;
    assert.ok(now < NOON + 60 * MINUTE);
  }
  const [address] = one.strip.roam.walks.keys(),
    at = () =>
      one.strip.spot(
        pets.find((one) => one.address === address),
        300,
      );
  one.strip.peopleView = "people";
  drawn.length = 0;
  let was = at();
  one.fire();
  one.fire();
  assert.notDeepEqual(at(), was);
  assert.ok(drawn.length >= 2 && drawn.every((view) => view === "crew"), drawn.join());
  one.strip.over = true;
  one.fire();
  assert.ok(drawn.includes("people"), "with the pointer there what it can point at goes along");
  one.strip.over = false;
  const face = find(one.draw(), `town-pet-${address}`);
  assert.equal(style(face, "left"), at().left);
  // Held up by a scroll, and on from there.
  one.strip.scrolled = now;
  was = at();
  drawn.length = 0;
  for (let i = 0; i < 5; i++) one.fire();
  assert.deepEqual(at(), was);
  assert.deepEqual(drawn, []);
  now += 5000;
  tick();
  one.fire();
  assert.notDeepEqual(at(), was);
  one.strip.leave();
  one.fire();
  assert.equal(goes(), false, "folded away");
});

test("an animal out on the land with nothing to do lies down there, one at work goes on with it, and the front is drawn last", () => {
  const pets = ["wolf", "lion", "seal", "cat"].map((wears, i) => pet(`a${i}`, i % 2 ? "done" : "working", { wears })),
    one = standing(pets),
    out = pets.filter(({ address }) => one.strip.roam.at.has(address)),
    poses = out.map((pet) => one.strip.spot(pet, 300).pose);
  assert.ok(out.length >= 2);
  assert.ok(
    poses.every((does, i) => does === (out[i].state === "done" ? "peek" : "works")),
    poses.join(),
  );
  const ups = one.strip.inView().map((pet) => one.strip.spot(pet, 300).up);
  assert.ok(ups.findLastIndex((up) => up > 30) < ups.findIndex((up) => up < 30));
});

// Some at work with one of them on its way, `walk` or `trick`, and what draws since.
function going(t, what, more = {}) {
  const clock = { now: NOON };
  t.mock.method(Date, "now", () => clock.now);
  const pets = ["wolf", "lion", "seal", "tiger"].map((wears, i) => pet(`a${i}`, "working", { wears })),
    one = standing(pets),
    { strip } = one,
    drawn = [];
  strip.said = () => new Set(["asks"]);
  strip.moves.views.crew = { view: "crew", every: 1, there: () => true };
  strip.peopleView = "people";
  one.cx.notify = (view) => drawn.push(view ?? "all");
  const tick = () => strip.tick(one.cx, { log: [], scrolled: 0, ...more }, clock.now);
  while (what === "walk" ? !strip.roam.walks.size : !strip.roam.trick) {
    clock.now += 1000;
    tick();
    if (strip.roam.trick && what === "walk") strip.roam.trick = null;
    if (strip.roam.walks.size && what === "trick") strip.roam.walks.clear();
    assert.ok(clock.now < NOON + 5 * 60 * MINUTE);
  }
  drawn.length = 0;
  return { one, strip, pets, drawn, clock, tick };
}

test("a draw of the sidebar in a scroll leaves one on its way where it is", (t) => {
  const { one, strip, clock } = going(t, "walk");
  one.fire();
  one.fire();
  const [address] = strip.roam.walks.keys(),
    was = strip.roam.where(address);
  strip.scrolled = clock.now;
  one.draw();
  assert.deepEqual(strip.roam.where(address), was);
});

test("once words of yours lie in a box, one on its way is where it goes to with one draw, and nobody starts", (t) => {
  const { one, strip, drawn, tick } = going(t, "walk");
  one.fire();
  drawn.length = 0;
  const boxes = globalThis[Symbol.for("tc.typing")];
  boxes.test = { box: { input: { value: () => "half a sentence" } } };
  t.after(() => delete boxes.test);
  one.fire();
  tick();
  assert.equal(strip.roam.goes, false);
  assert.equal(drawn.filter((view) => view === "all").length, 1);
  drawn.length = 0;
  for (let i = 0; i < 5; i++) one.fire();
  assert.equal(strip.roam.goes, false);
  assert.ok(!drawn.includes("all"));
});

test("in a window too short for the hills nobody is on the way, and nobody walks in or off as they're back", (t) => {
  const { one, strip, pets } = going(t, "walk");
  one.draw("pets");
  assert.equal(strip.roam.goes, false);
  pets.splice(0, 1, pet("new", "working", { wears: "cat" }));
  one.draw("pets");
  one.draw("town");
  assert.equal(strip.roam.goes, false);
});

test("what can be pointed at is where each stands as the pointer comes, also after a trick", (t) => {
  const { strip, drawn, one } = going(t, "trick");
  strip.roam.trick = null;
  strip.points(true, one.cx);
  assert.ok(drawn.includes("people"));
});

test("with the processor full one in the middle of its trick is back on the ground with one draw, and doesn't hang there till it's free", (t) => {
  const { one, strip, drawn, tick } = going(t, "trick");
  one.fire();
  one.fire();
  drawn.length = 0;
  tell(FULL, true);
  t.after(() => tell(FULL, false));
  one.fire();
  tick();
  assert.equal(strip.roam.goes, false);
  assert.equal(drawn.filter((view) => view === "all").length, 1);
});
