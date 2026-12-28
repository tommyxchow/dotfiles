import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, host, kids, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { div } = await import("gpui-kit"),
  { Plays, agentIcon, rowIcon, rowAnimal } = await loadMod("../shared/plays.js"),
  { MOVES, stillOf } = await loadMod("../shared/animal-moves.js"),
  { SIZES } = await import("./town-sizes.js"),
  { HoverCards } = await loadMod("../shared/hover-card.js"),
  { setStill } = await import("./motion.js"),
  { hush } = await import("./quiet.js");
const DIGS = { ms: 140, goes: ["digs", "scoops", "digs", "digs"] },
  t = { border: "#333333", popover: "#111111", foreground: "#ffffff", muted: "#888888", dim: "#777777" };

const screenOf = (el) =>
  findAll(el, (n) => n.arg)
    .map((n) => n.arg)
    .join();

// Rows whose animals can move, a pointer and a clock. `drew` is what each row showed, draw by draw.
function rows(moves = { a: DIGS, b: DIGS, c: DIGS }) {
  const cards = new HoverCards(),
    waits = [],
    drew = { a: [], b: [], c: [] },
    reads = [];
  let now = 0;
  const draws = { count: 0 };
  const cx = {
    notify() {
      draws.count++;
      for (const id of Object.keys(moves)) {
        const frame = cards.plays.frame(id, moves[id]);
        drew[id].push(frame?.as ?? null);
        if (frame?.next.length) reads.push(id);
      }
    },
    timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) },
  };
  const row = (id) => {
    cards.plays.frame(id, moves[id]);
    return cards.card(id, t, "row", () => `about ${id}`);
  };
  return {
    cards,
    cx,
    draws,
    reads,
    waits,
    on: (id) => cards.plays.frame(id, moves[id])?.as ?? null,
    drew,
    to: (id, from = null) => {
      row(id).handlers.on_hover(true, cx);
      if (from) row(from).handlers.on_hover(false, cx);
    },
    off: (id) => row(id).handlers.on_hover(false, cx),
    pass: (ms) => {
      const until = now + ms;
      for (;;) {
        const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        waits.splice(waits.indexOf(due), 1);
        now = due.at;
        due.fn(cx);
      }
      now = until;
    },
  };
}

test("an animal does its move once as the card comes up, and then nothing runs any more", () => {
  const r = rows();
  r.to("a");
  r.pass(599);
  assert.equal(r.on("a"), null, "not before the card");
  r.pass(100);
  assert.equal(r.on("a"), null, "nor before its drawings are read");
  r.pass(140);
  assert.equal(r.on("a"), "digs");
  r.pass(140);
  assert.equal(r.on("a"), "scoops");
  r.pass(140);
  assert.equal(r.on("a"), "digs");
  r.pass(280);
  assert.equal(r.on("a"), null, "and it's as it was");
  assert.equal(r.waits.length, 0, "with no timer left");
  const { count } = r.draws;
  r.pass(60_000);
  assert.equal(r.draws.count, count, "nor a draw");
  assert.equal(r.on("a"), null, "however long the pointer stays");
  assert.ok(
    r.drew.b.every((as) => as === null),
    "and the others stay still",
  );
});

test("only one visible worker or short wait takes a turn, and a new state or hidden window stops it", (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  host.reset();
  const r = rows({ a: MOVES.dog, b: MOVES.cat, c: MOVES.fox }),
    plays = r.cards.plays,
    tick = () => plays.tick(r.cx, (cx) => cx.notify()),
    later = (ms) => {
      test.mock.timers.tick(ms);
      r.pass(ms);
    };
  plays.listed = new Set(["a", "b"]);
  for (const [id, animal, pose] of [
    ["a", "dog", "works"],
    ["b", "cat", "looks"],
    ["c", "fox", "works"],
  ])
    plays.offer(id, animal, pose);
  tick();
  later(12_000);
  plays.tick(
    r.cx,
    (cx) => cx.notify(),
    () => false,
  );
  assert.equal(plays.on.size, 0);
  tick();
  tick();
  assert.deepEqual([...plays.on.keys()], ["a"]);
  later(150);
  assert.equal(r.on("a"), "scoops");
  plays.offer("a", "dog", "nap");
  assert.equal(r.on("a"), null);
  later(12_000);
  host.state.window.active = false;
  tick();
  assert.equal(plays.on.size, 0);
  host.state.window.active = true;
  setStill(true);
  tick();
  setStill(false);
  assert.equal(plays.on.size, 0);
  tick();
  later(150);
  assert.equal(r.on("b"), "stands");
  host.state.window.visible = false;
  later(800);
  assert.equal(plays.on.size, 0);
  assert.equal(r.waits.length, 0);
  host.reset();
});

test("a row scrolled out of view takes no turn ahead of one still on screen, and hover takes over", (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: 1_900_000_000_000 });
  host.reset();
  const r = rows({ a: MOVES.cat, b: MOVES.dog }),
    plays = r.cards.plays;
  plays.listed = new Set(["a", "b"]);
  plays.offer("a", "cat", "works");
  plays.offer("b", "dog", "works");
  test.mock.timers.tick(11_000);
  plays.tick(
    r.cx,
    (cx) => cx.notify(),
    (id) => id === "b",
  );
  r.pass(150);
  assert.equal(r.on("b"), "scoops");
  assert.equal(r.on("a"), null);
  plays.begins("b", r.cx, (cx) => cx.notify());
  r.pass(150);
  assert.equal(r.on("b"), "digs");
  r.pass(2500);
  assert.equal(r.on("b"), null);
});

test("a row shows what its animal is doing before any hover, with zs only when asleep", () => {
  const draw = (state, sleeps = false, wears = "dog") =>
    rowAnimal(t, { icon: "icons/claude.svg", wears }, { state, sleeps });
  for (const [state, pose] of [
    ["working", "digs"],
    ["waiting", "looks"],
    ["done", "peeks"],
  ])
    assert.match(screenOf(draw(state)), new RegExp(`dog-${pose}`));
  for (const [state, pose] of [
    ["wrong", "sits"],
    ["blocked", "faces"],
  ]) {
    const [sheet] = findAll(draw(state), (el) => el.arg === "mods/tc-side/town-dog.svg"),
      {
        across,
        near: { heads, wide, past },
      } = SIZES.dog,
      box = ((wide + 2 * past) * style(sheet, "w")) / across;
    assert.equal(Object.keys(heads)[-style(sheet, "left") / box], pose);
  }
  assert.match(screenOf(draw("waiting", true)), /dog-naps/);
  assert.equal(text(draw("waiting", true)), "z");
  assert.equal(text(draw("done")), "");
  assert.match(screenOf(draw("waiting", true, "dragon")), /dragon-14/);
  assert.match(screenOf(draw("working", false, null)), /claude/);
});

test("the sidebar's faster tick leaves a turn for Home when both have work", (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: 2_000_000_000_000 });
  host.reset();
  const side = rows({ a: MOVES.cat, b: MOVES.dog }),
    home = rows({ c: MOVES.fox });
  for (const [r, id, animal] of [
    [side, "a", "cat"],
    [side, "b", "dog"],
    [home, "c", "fox"],
  ]) {
    r.cards.plays.listed.add(id);
    r.cards.plays.offer(id, animal, "works");
  }
  const tick = (r) => r.cards.plays.tick(r.cx, (cx) => cx.notify());
  test.mock.timers.tick(10_000);
  tick(side);
  tick(home);
  assert.deepEqual(side.reads, ["a"]);
  assert.deepEqual(home.reads, []);
  side.pass(1500);
  test.mock.timers.tick(1500);
  tick(side);
  test.mock.timers.tick(500);
  tick(home);
  assert.deepEqual(home.reads, ["c"]);
  assert.deepEqual(side.reads, ["a"]);
});

test("two drawings that are the same are one draw", () => {
  const r = rows();
  r.to("a");
  r.pass(840);
  const { count } = r.draws;
  r.pass(1000);
  assert.equal(r.draws.count - count, 3, "scoops, digs for twice as long, and rest");
});

test("one the pointer leaves goes on to its end, and does it again at the next visit", () => {
  const r = rows();
  r.to("a");
  r.pass(840);
  r.off("a");
  r.pass(140);
  assert.equal(r.on("a"), "scoops");
  r.pass(1000);
  assert.equal(r.on("a"), null);
  assert.equal(r.waits.length, 0);
  r.to("a");
  r.pass(840);
  assert.equal(r.on("a"), "digs");
});

test("with a card up already the next row's animal waits as long as a first card does, so moving down the list starts none", () => {
  const r = rows();
  r.to("a");
  r.pass(2000);
  r.to("b", "a");
  r.pass(300);
  r.to("c", "b");
  r.pass(599);
  assert.equal(r.on("b"), null);
  assert.equal(r.on("c"), null);
  r.pass(141);
  assert.equal(r.on("b"), null, "it was only crossed");
  assert.equal(r.on("c"), "digs");
  assert.equal(r.reads.join(), "a,c", "drawn as it's read, or its first drawings would be blank");
  r.pass(5000);
  assert.ok(r.drew.b.every((as) => as === null));
});

test("a quick pass over the rows starts no animal", () => {
  const r = rows();
  r.to("a");
  r.pass(100);
  r.to("b", "a");
  r.pass(100);
  r.off("b");
  r.pass(5000);
  assert.ok(Object.values(r.drew).every((all) => all.every((as) => as === null)));
});

test("nothing plays with less motion asked for, nor on a row with no animal, and a page that slides in ends it", () => {
  setStill(true);
  const still = rows();
  still.to("a");
  still.pass(700);
  assert.equal(still.on("a"), null);
  setStill(false);
  const plain = rows({ a: null });
  plain.to("a");
  plain.pass(700);
  assert.equal(plain.waits.length, 0);
  const slid = rows();
  slid.to("a");
  slid.pass(840);
  assert.equal(slid.on("a"), "digs");
  hush(500);
  slid.pass(140);
  assert.equal(slid.on("a"), null);
  assert.equal(slid.waits.length, 0);
  hush(0);
});

test("one that begins as its move plays goes on, and doesn't start over", () => {
  const plays = new Plays(),
    waits = [],
    cx = { timer: { after: (_ms, fn) => waits.push(fn) } };
  plays.frame("a", DIGS);
  plays.begins("a", cx, () => {});
  waits.shift()(cx);
  waits.shift()(cx);
  plays.begins("a", cx, () => {});
  assert.equal(plays.frame("a", DIGS).as, "scoops");
  assert.equal(waits.length, 1);
});

test("a view that goes takes its timers with it, and its animal is at rest and can move again", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const plays = new Plays();
  let waits = [];
  const cx = { timer: { after: (_ms, fn) => waits.push(fn) } };
  plays.frame("a", DIGS);
  plays.begins("a", cx, () => {});
  waits.shift()(cx);
  const [late] = waits;
  waits = [];
  t.mock.timers.setTime(1_000_600);
  assert.equal(plays.frame("a", DIGS).as, "digs", "a busy computer only makes it late");
  t.mock.timers.setTime(1_002_000);
  assert.equal(plays.frame("a", DIGS), null);
  plays.begins("a", cx, () => {});
  assert.equal(waits.length, 1);
  late(cx);
  assert.equal(waits.length, 1, "and the one that was lost moves nothing if it comes after all");
  plays.ends("a");
  assert.equal(plays.frame("a", DIGS), null, "as it is at once where the row says so");
});

test("its drawings are all read, out of sight, before the first of them shows", () => {
  const plays = new Plays(),
    waits = [],
    cx = { timer: { after: (_ms, fn) => waits.push(fn) } },
    moving = (move) => plays.frame("a", move),
    icon = div().size(14),
    unseen = (el) =>
      findAll(el, (n) => style(n, "opacity") === 0)
        .flatMap((n) => findAll(n, (one) => one.arg?.includes("animal-")))
        .map((n) => n.arg);
  rowIcon(icon, "horse", false, moving);
  plays.begins("a", cx, () => {});
  const all = [...new Set(MOVES.horse.goes.map((one) => [one].flat()[0]))].map(
    (as) => `mods/tc-docs/animal-horse-${as}.svg`,
  );
  const row = rowIcon(icon, "horse", false, moving);
  assert.deepEqual(unseen(row).sort(), all.toSorted());
  assert.ok(findAll(row, (n) => n === icon).length, "while its icon stays");
  waits.shift()(cx);
  assert.deepEqual(unseen(rowIcon(icon, "horse", false, moving)), []);
});

test("a card that gave way to a button's words and is back starts no second move, and the next visit does", () => {
  const r = rows();
  r.to("a");
  r.pass(5000);
  const { cards } = r;
  cards.warm = cards.up = false; // As `rest` leaves it over such a button, with the pointer still on the row.
  r.drew.a.length = 0;
  cards.rest(r.cx);
  r.pass(5000);
  assert.ok(cards.warm, "the card is back");
  assert.ok(
    r.drew.a.every((as) => as === null),
    "and the animal stays still",
  );
  r.off("a");
  r.pass(5000);
  r.to("a");
  r.pass(840);
  assert.equal(r.on("a"), "digs");
});

test("one whose page went under the pointer, which never says it left, does its move again at the next visit", () => {
  const r = rows();
  r.to("a");
  r.pass(5000);
  r.cards.goes(r.cx);
  r.pass(5000);
  r.to("a");
  r.pass(840);
  assert.equal(r.on("a"), "digs");
});

test("one with no card moves once the pointer has rested on it as long, and not when it only passes", () => {
  const plays = new Plays(),
    waits = [],
    cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ ms, fn }) } },
    over = plays.rests("hq", (cx) => cx.notify());
  plays.frame("hq", DIGS);
  over(true, cx);
  over(false, cx);
  assert.equal(waits[0].ms, 600);
  waits.shift().fn(cx);
  assert.equal(plays.frame("hq", DIGS), null);
  over(true, cx);
  waits.shift().fn(cx);
  waits.shift().fn(cx);
  assert.equal(plays.frame("hq", DIGS).as, "digs");
});

test("in a row the animal is as large beside its name as it was, and asleep it lies there as on the hills", () => {
  const icon = div().size(14),
    at = (as) => () => ({ as, on: 5, up: 1 });
  assert.equal(
    rowIcon(icon, "horse", false, () => null),
    icon,
  );
  const lies = rowIcon(icon, "horse", true, () => null);
  assert.match(screenOf(lies), /animal-horse-naps/);
  assert.equal(style(lies, "size"), 14, "in the same room");
  assert.match(screenOf(rowIcon(icon, "horse", true, at("peeks"))), /animal-horse-peeks/);
  assert.equal(
    rowIcon(icon, null, true, () => null),
    icon,
    "a program's own icon has no way to lie",
  );
  const el = rowIcon(icon, "horse", false, at(stillOf("horse")));
  assert.equal(style(el, "size"), 14);
  assert.match(screenOf(el), new RegExp(`animal-horse-${stillOf("horse")}`));
  // HQ's dragon keeps its face there, and nods and blinks.
  const face = (as) => findAll(rowIcon(div().id("face"), "dragon", false, at(as)), (n) => n.elementId || n.arg);
  assert.equal(face("right")[0].elementId, "face");
  assert.deepEqual(
    face("right-c").map((n) => n.arg),
    ["mods/tc-docs/animal-dragon-14-blinks.svg"],
  );
  assert.equal(style(rowIcon(div(), "dragon", false, at("right")), "size"), 14);
});

test("the same icon leads an agent's row and its card, with its move in it, and HQ never sleeps", () => {
  const claude = { icon: "icons/claude.svg", name: "Claude Code" },
    asked = [],
    moving = (move) => {
      asked.push(move);
      return null;
    },
    icon = (wears, is) => agentIcon(t, { ...claude, wears }, is, moving),
    hours = Date.now() - 3_600_000;
  assert.match(screenOf(icon("dog", { state: "working", since: hours })), /animal-dog-14/);
  assert.deepEqual(asked.at(-1), MOVES.dog);
  icon("dog", { state: "idle", since: hours });
  assert.deepEqual(new Set(asked.at(-1).goes), new Set(["peeks"]), "one asleep only opens an eye");
  icon("dog", { state: "shipped", since: hours, finished: { at: Date.now() - 1000 } });
  assert.deepEqual(asked.at(-1), MOVES.dog, "it went live only now");
  icon("dragon", { state: "idle", since: hours });
  assert.deepEqual(asked.at(-1), MOVES.dragon);
  assert.match(screenOf(icon(null, { state: "working" })), /claude/);
  assert.equal(asked.at(-1), null);
  assert.equal(
    agentIcon(t, null, { state: "working" }, () => null),
    null,
  );
});

// Tommy, 12/26: "New animal on the tooltip now looks kind of too big ... I did like that gutter we had before".
test("on a card the animal is the small icon on its name's line, and every line under that starts where the name does", async () => {
  const { COLUMN, cardFacts, cardHead } = await loadMod("../shared/agent-card.js"),
    { ICON } = await loadMod("../shared/look.js"),
    app = { icon: "icons/claude.svg", name: "Claude Code", agent: true };
  for (const [wears, state] of [
    ["dog", "working"],
    ["dog", "blocked"],
    ["dragon", "done"],
  ])
    for (const as of [null, stillOf(wears)]) {
      host.reset({
        shared: { "tc.side.worn": wears === "dragon" ? {} : { t9: wears } },
        terminals:
          wears === "dragon" ? [{ address: "t9", state: "live", labels: { "tc.agent": "hq" }, program: app }] : [],
      });
      const facts = cardFacts(
          t,
          { address: "t9", name: "nav-flicker", app, state, since: 1, task: "One, two\nand three lines" },
          null,
          () => as && { as, on: 0, up: 0, next: [] },
        ),
        [name, ...under] = kids(cardHead(theme(), { ...facts, note: "in shop" }));
      assert.equal(style(facts.icon, "size"), ICON, wears);
      assert.match(screenOf(facts.icon), new RegExp(`animal-${wears}`));
      assert.equal(kids(kids(name)[0])[0], facts.icon);
      assert.deepEqual(
        under.map((line) => style(line, "pl")),
        [COLUMN, COLUMN, COLUMN],
      );
    }
});
