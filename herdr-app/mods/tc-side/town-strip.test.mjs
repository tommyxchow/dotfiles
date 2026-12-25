// Tests for town-strip.js. Run: node --test herdr-app/mods/tc-side/town-strip.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { find, findAll, host, loadMod, style, text, theme } from "../../test/fake-host.mjs";
import { BLOCK, DRAWING, WIDE, townOf } from "./town.js";

const { TownStrip, fitOf, placeOf, placesOf, sayingOf, scaleOf } = await loadMod("tc-side/town-strip.js");
const { Motion } = await import("../../shared/motion.js");
const NOON = new Date(2026, 11, 22, 12).getTime(),
  MINUTE = 60_000;
const pet = (address, state = "working", more = {}) => ({
  address,
  name: address,
  app: "claude",
  state,
  yours: null,
  since: NOON,
  ...more,
});
const inFull = ({ name = "", says }) => (name + says).replace("\u00a0", " ");
const picture = (more = {}) => ({
  key: "one",
  drawing: DRAWING,
  strip: "one-strip.webp",
  pets: "pets.webp",
  stripHigh: 60,
  stripSpans: 134,
  rows: [{ id: "a" }],
  now: NOON,
  ...more,
});

test("its place is as high whatever shipped, and only a busier hour than most makes it higher", () => {
  assert.equal(placeOf("town", 300), placeOf("town", 300, 60));
  assert.equal(placeOf("town", 300), 142);
  assert.ok(placeOf("town", 300, 93) > 142);
  assert.ok(placeOf("pets", 300) < 80, "about two rows");
  assert.equal(placeOf(null, 300), 0);
  assert.deepEqual([134, 268, 300, 388].map(scaleOf), [0.5, 1, 1, 1], "a narrow sidebar has all the houses, smaller");
  assert.ok(placeOf("town", 485) > 142 * 1.2, "and a wide one is filled, for which it's taller");
});

test("it's never a blank gap: with no session, nothing shipped or no picture yet there's still ground under a sky", () => {
  const empty = standing([], { small: picture({ rows: [] }) });
  for (const form of ["town", "pets"]) assert.ok(find(empty.draw(form), "town-sky-day"));
  assert.ok(find(empty.draw("town"), "town-strip-one"), "the empty town's trees and snow");
  assert.ok(find(find(empty.draw("pets"), "town-ground"), "town-strip-one"), "or only its ground");
  const wide = find(find(empty.draw("pets", 430), "town-ground"), "town-strip-one");
  assert.ok(style(wide, "left") <= 0 && style(wide, "left") + style(wide, "w") >= 430, "from edge to edge");
  const none = standing([pet("a")], { small: null });
  for (const form of ["town", "pets"]) {
    assert.ok(
      findAll(none.draw(form), (n) => /^town-sky-/.test(n.elementId ?? "")).length &&
        find(none.draw(form), "town-ground"),
    );
    assert.equal(find(none.draw(form), "town-pet-a"), null, "who stands there comes with the picture");
  }
  assert.equal(style(none.draw("town"), "h"), style(empty.draw("town"), "h"), "so a new day moves nothing");
});

test("all of the houses and what stands beside them is in sight however narrow the sidebar is, in a place that's as high", () => {
  const spread = (hours, month) => {
    const at = (hour) => new Date(2026, month, 22, hour, 5).getTime();
    return townOf({
      rows: hours.map((hour) => ({ id: `${hour}`, at: at(hour), app: "claude" })),
      now: at(23),
      isStrip: true,
    });
  };
  for (const month of [0, 3, 6, 9, 11])
    for (const hours of [
      [9],
      [8, 9, 12, 15, 19, 22],
      [9, 10, 11, 12, 13, 14, 15, 16, 17],
      Array.from({ length: 12 }, (_, i) => 10 + i),
    ]) {
      const { buildings, stands, spans } = spread(hours, month);
      for (const wide of [200, 268, 300, 340, 388]) {
        const its = fitOf(wide, { stripSpans: spans }),
          px = (block) => wide / 2 + (block - WIDE / 2) * BLOCK * its;
        for (const { x, wide: across } of [...buildings, ...stands])
          assert.ok(
            px(x) >= -0.5 && px(x + across) <= wide + 0.5,
            `${hours} in ${month} at ${wide}: ${px(x)} to ${px(x + across)}`,
          );
        assert.ok(WIDE * BLOCK * its >= wide - 0.5, "and the ground reaches both edges");
      }
    }
  const heights = [134, 194].map((stripSpans) => {
    const one = standing([], { small: picture({ stripSpans }) }),
      drawn = one.draw("town", 268);
    assert.equal(style(find(drawn, "town-strip-one"), "w"), stripSpans === 134 ? 388 : 268);
    return style(drawn, "h");
  });
  assert.equal(heights[0], heights[1]);
});

test("the town before one of another size fades as that comes in, and one of the same size stays under it", () => {
  for (const [stripSpans, left] of [
    [134, 1],
    [160, 0],
  ]) {
    const small = picture(),
      one = standing([], { small }),
      old = () => style(find(one.draw("town", 268), "town-strip-one"), "opacity");
    assert.equal(old(), 1);
    one.strip.town.small = () => ({ ...small, key: "two", strip: "two-strip.webp", stripSpans });
    assert.equal(old(), 1);
    one.fire();
    assert.equal(old(), left);
  }
});

test("in another hour's light the sessions come in with their town, over how they were", () => {
  const small = picture({ pets: "pets-day.webp" }),
    one = standing([pet("a")], { small }),
    sheets = () =>
      findAll(find(one.draw(), "town-pet-a"), (n) => n.kind === "image").map((n) => [
        n.elementId.slice(11),
        style(n, "opacity"),
      ]);
  assert.deepEqual(sheets(), [["pets-day.webp", 1]]);
  one.strip.town.small = () => ({ ...small, key: "two", pets: "pets-night.webp" });
  assert.deepEqual(sheets(), [
    ["pets-day.webp", 1],
    ["pets-night.webp", 0],
  ]);
  one.fire();
  assert.deepEqual(sheets()[1], ["pets-night.webp", 1]);
  one.fire();
  assert.deepEqual(sheets(), [["pets-night.webp", 1]]);
});

test("the sky behind it is of the hour its picture was drawn for, comes in with that picture, and has stars only on a dark page at night", () => {
  const drawn = (hour, minute = 0) => picture({ key: `${hour}`, now: new Date(2026, 11, 22, hour, minute).getTime() }),
    one = standing([], { small: drawn(12) }),
    skies = () =>
      findAll(one.draw(), (n) => /^town-sky-/.test(n.elementId ?? "")).map((n) => [
        n.elementId.slice(9),
        style(n, "opacity"),
      ]);
  one.draw();
  one.fire();
  one.fire();
  assert.deepEqual(skies(), [["day", 1]]);
  one.strip.town.small = () => drawn(20);
  assert.deepEqual(skies(), [
    ["day", 1],
    ["night", 0],
  ]);
  one.fire();
  assert.deepEqual(skies(), [
    ["day", 0],
    ["night", 1],
  ]);
  one.fire();
  assert.deepEqual(skies(), [["night", 1]]);
  const DARK = { background: "#100f0f", foreground: "#e6e4d9" },
    stars = (colors) => findAll(one.draw("town", 300, colors), (n) => style(n, "bg") === "#ffffff").length;
  assert.deepEqual([stars(DARK) > 5, stars({ background: "#f0f0ed", foreground: "#100f0f" })], [true, 0]);
  one.strip.town.small = () => drawn(16, 30);
  assert.ok(stars(DARK), "they go with the night's sky");
  one.fire();
  one.fire();
  assert.equal(stars(DARK), 0);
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

test("with more of them than places there's one of each kind, and then the most urgent", () => {
  const asks = [..."abcdef"].map((id) => pet(id, "blocked")),
    all = [pet("works"), pet("works-too"), ...asks, pet("rests", "idle"), pet("ended", "done")];
  assert.deepEqual([...placesOf(new Map(), all, 5).keys()].sort(), ["a", "b", "ended", "rests", "works"]);
  assert.deepEqual([...placesOf(new Map(), all, 2).keys()].sort(), ["a", "ended"], "the most urgent kinds");
  assert.deepEqual([...placesOf(new Map(), asks, 5).keys()], [..."abcde"]);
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
    ["c", "c here, I need you"],
    ["a", "a here, something went wrong"],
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
function standing(pets, { log = [], small = picture(), day = null } = {}) {
  host.reset({ window: { visible: true } });
  localStorage.removeItem("town.said");
  let active = true,
    now = NOON;
  globalThis.window = { ...globalThis.window, is_window_active: () => active };
  const timers = [],
    cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after: (_ms, fn) => timers.push(fn) } },
    strip = new TownStrip({ small: () => small, asked: { day }, wants: { at: 0 } }),
    motion = new Motion(),
    // Drawn as the list draws it, with what it started by then over.
    draw = (form = "town", wide = 300, colors = {}) => {
      const t = motion.on(new Proxy(theme(), { get: (its, name) => colors[name] ?? its[name] }), cx);
      strip.set(t, { form, wide, pets, cx });
      const how = { wide, card: (el) => el, open: (address) => went.push(address), answer: (one) => went.push(one) };
      return strip.draw(t, { ...how, shipped: () => went.push("shipped") });
    },
    went = [],
    fire = () => {
      for (const fn of timers.splice(0)) fn(cx);
    };
  draw();
  fire();
  fire();
  return {
    strip,
    draw,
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
  assert.equal(one.says(3000), "b here, I need you");
  one.front(false);
  assert.equal(one.after(1000), null, "Herdr is behind another window");
  one.front(true);
  assert.equal(one.says(50_000), null, "two of them don't talk at once");
  assert.equal(one.says(15_000), "c here, I need you");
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
  assert.ok(box(one.draw(), "town-pet-b")[1] > 36, "the whole of a stall, with nothing over it");
  assert.equal(one.says(3000), "a here, I need you");
  for (const form of ["town", "pets"])
    for (const wide of [200, 300, 485]) {
      const drawn = one.draw(form, wide),
        [from] = box(drawn, "town-says");
      for (const address of one.strip.places.keys()) {
        const [bottom, high] = box(drawn, `town-pet-${address}`);
        assert.ok(bottom + high <= from, `${address}: ${high} from ${bottom} up, and what's said starts at ${from}`);
        assert.ok(high >= 20, `${address} is still easy to press`);
      }
      assert.match(find(drawn, "town-says").tip ?? "none", /^a\nNeeds you/);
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

test("a press on one goes to its session, and only a town with something shipped opens its list", () => {
  const one = standing([pet("a", "working"), pet("b", "idle", { app: "opencode" })]);
  find(one.draw(), "town-pet-a").handlers.on_click(null, one.cx);
  find(one.draw(), "town-strip").handlers.on_click(null, one.cx);
  assert.deepEqual(one.went, ["a", "shipped"]);
  const shows = (id) => style(findAll(find(one.draw(), `town-pet-${id}`), (n) => n.kind === "image")[0], "left");
  assert.notEqual(shows("a"), shows("b"));
  const none = standing([pet("a")], { small: picture({ rows: [] }) });
  assert.equal(find(none.draw(), "town-strip").handlers.on_click, undefined);
  assert.equal(find(one.draw("pets"), "town-strip"), null, "where it's too short only they are there");
  assert.ok(find(one.draw("pets"), "town-pet-a"));
  assert.equal(find(one.draw(null), "town-pet-a"), null);
});

test("a new picture comes in over the one before, which then goes", () => {
  const small = picture(),
    one = standing([], { small });
  assert.equal(style(find(one.draw(), "town-strip-one"), "opacity"), 1);
  Object.assign(small, { key: "two", strip: "two-strip.webp", stripHigh: 70 });
  // The one that stands there is what it was.
  one.strip.shown = picture();
  const both = one.draw();
  assert.deepEqual(
    ["one", "two"].map((key) => style(find(both, `town-strip-${key}`), "opacity")),
    [1, 0],
  );
  one.fire();
  assert.equal(style(find(one.draw(), "town-strip-two"), "opacity"), 1);
  one.fire();
  assert.equal(find(one.draw(), "town-strip-one"), null);
});

test("the first picture comes in over the plain ground, which stays until it's all there", () => {
  const strip = { now: null },
    one = standing([], { small: null });
  assert.ok(find(one.draw(), "town-ground"));
  one.strip.town.small = () => strip.now ?? (strip.now = picture());
  assert.ok(find(one.draw(), "town-ground"), "before it's in");
  one.fire();
  assert.ok(find(one.draw(), "town-ground"), "while it comes in");
  one.fire();
  assert.equal(find(one.draw(), "town-ground"), null);
  // Past midnight, with none of the new day yet.
  one.strip.town.small = () => null;
  one.draw();
  one.fire();
  one.fire();
  assert.ok(find(one.draw(), "town-ground"));
  one.draw(null);
  assert.ok(find(one.draw(), "town-ground"), "and as the sidebar is opened again");
});
