// Tests for schedule.js. Run: node --test herdr-app/shared/schedule.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY,
  PARTS,
  added,
  aheadOf,
  begun,
  changed,
  comingOf,
  dropped,
  finished,
  nextUp,
  roadmapWith,
  scheduleIn,
  timeOf,
  waitSays,
  workOf,
} from "./schedule.js";

const at = (hour, minute = 0, day = 22) => new Date(2026, 11, day, hour, minute).getTime();
const work = (name, fields = {}) => ({ name, says: `Do ${name}`, part: "today", ...fields });
const list = (...lines) => ({ lines, done: [] });
const names = ({ lines }) => lines.map(({ name }) => name);
const NOBODY = new Set();
const start = { brief: "a.md" };

test("a line takes the place it's given, and an unfinished file is nothing", () => {
  let its = [work("cart"), work("mail"), work("tax", { part: "later" })].reduce((its, one) => added(its, one), EMPTY);
  its = added(its, work("menu"), { before: "mail" });
  assert.deepEqual(names(its), ["cart", "menu", "mail", "tax"]);
  its = changed(its, "tax", { part: "today", why: "Taxes are due" }, { first: true });
  assert.deepEqual(names(its), ["tax", "cart", "menu", "mail"]);
  assert.deepEqual(names(changed(its, "cart", { says: "New words" })), names(its), "a new word moves nothing");
  assert.throws(() => added(its, work("cart")), /already/);
  assert.throws(() => changed(its, "gone", {}), /no line named gone/);
  assert.throws(() => added(its, work("x", { part: "later" }), { before: "cart" }), /isn't in later/);
  assert.deepEqual(scheduleIn(JSON.stringify(its)), its);
  for (const text of [
    "",
    '{"lines":[',
    '{"lines":[{"name":"a"}]}',
    '{"lines":[{"name":"a","says":"b","part":"soon"}]}',
  ])
    assert.equal(scheduleIn(text), null);
});

test("what starts next goes by the order, the hour and what each waits for", () => {
  const its = list(
      work("place", { start, waits: { on: "you", says: "pick one" } }),
      work("pins", { start, waits: { on: "job", job: "comments" } }),
      work("by-hand"),
      work("night", { part: "tonight", start }),
      work("someday", { part: "later", start }),
    ),
    next = (its, fields) => nextUp(its, { night: false, live: NOBODY, ...fields }).line?.name;
  assert.equal(next(its), "pins");
  assert.equal(next(its, { live: new Set(["comments"]) }), undefined, "its session still runs");
  assert.equal(next(its, { live: null }), undefined, "nobody could say");
  assert.equal(next(its, { live: null, night: true }), "night");
  assert.equal(next(added(its, work("comments"))), undefined, "that job hasn't begun");
  assert.equal(next(its, { live: new Set(["pins"]) }), undefined, "a session has that name already");
  assert.equal(
    nextUp(list(work("pins", { start })), { night: false, live: new Set(["pins"]) }).waiting,
    true,
    "a follow-up starts once that one ends, so it's worth staying for",
  );
  const rest = begun(its, "pins", at(15));
  assert.equal(next(rest), undefined);
  assert.equal(nextUp(rest, { night: false, live: NOBODY }).waiting, true, "tonight's can still start by itself");
  assert.equal(
    nextUp(begun(rest, "night", at(19)), { night: true, live: NOBODY }).waiting,
    false,
    "the rest needs somebody",
  );
});

test("what goes ahead starts first, also with every place taken, and still waits for its own job", () => {
  const ahead = (name, fields) => work(name, { start, ahead: true, ...fields }),
    next = (isFull, ...lines) => nextUp(list(...lines), { night: false, live: NOBODY, isFull }).line?.name;
  assert.equal(next(false, work("nav", { start }), ahead("fix")), "fix");
  assert.equal(next(true, work("nav", { start }), ahead("fix")), "fix");
  assert.equal(next(true, work("nav", { start })), undefined);
  assert.equal(next(true, work("nav", { start }), ahead("fix", { waits: { on: "job", job: "nav" } })), undefined);
  assert.equal(next(true, ahead("fix", { part: "tonight" })), undefined, "tonight's still waits for the evening");
  assert.equal(nextUp(list(work("nav", { start })), { night: false, live: NOBODY, isFull: true }).waiting, true);
  const on = { start: { options: ["--repo", "/shop", "--screen"] } };
  assert.equal(next(true, work("solo", { ...on, alone: true, started: 5 }), ahead("fix", on)), undefined);
});

test("one that runs alone has its screen to itself, and keeps its turn", () => {
  const on = (repo, screen = "--screen") => ({ start: { options: ["--repo", repo, screen] } }),
    next = (...lines) => nextUp(list(...lines), { night: false, live: NOBODY }),
    going = work("going", { ...on("/shop"), started: 5 }),
    alone = work("alone", { ...on("/shop"), alone: true });
  assert.equal(next(going, alone).line, null);
  assert.equal(next(going, alone).waiting, true);
  assert.equal(next(going, alone, work("later", on("/shop"))).line, null, "or it would wait for ever");
  assert.equal(next(going, alone, work("mail", on("/mail"))).line.name, "mail");
  assert.equal(next(going, alone, work("rules", on("/shop", "--no-screen"))).line.name, "rules");
  assert.equal(next({ ...alone, started: 5 }, work("later", on("/shop"))).line, null);
  assert.equal(next(alone, work("later", on("/shop"))).line.name, "alone");
  // One in a worktree is on the same screens, and it's the same folder however its path is written.
  const tree = { start: { options: ["--repo", "/trees/shop-nav", "--screen"], main: "C:/code/Shop" } },
    into = { start: { options: ["--repo", "/trees/shop-tax", "--screen"], main: "c:\\code\\shop\\" } };
  assert.equal(next(work("nav", { ...tree, alone: true, started: 5 }), work("tax", into)).line, null);
  // HQ starts this one itself, so nothing takes the screen before it.
  const hand = next(work("hand", { alone: true }), work("later", on("/shop")));
  assert.deepEqual([hand.line, hand.hand], [null, "hand"]);
  // One it starts itself is on every screen, unless HQ said where it works: a house in 3D held Herdr's own screens back (12/31).
  const house = (where) => work("house", { started: 5, ...where }),
    after = (where) => next(house(where), alone).line?.name ?? null;
  assert.deepEqual(
    [after(), after({ main: "/house" }), after({ main: "/shop" }), after({ main: "" })],
    [null, "alone", null, "alone"],
  );
  // A session that's up before its line says it began has the screen already.
  const up = (...lines) => nextUp(list(...lines), { night: false, live: new Set(["going"]) }).line;
  assert.equal(up(work("going", { ...on("/shop"), alone: true }), work("later", on("/shop"))), null);
  assert.equal(up(work("going", on("/shop")), alone), null);
  // One that isn't due, or an appointment named like a session, holds nothing.
  assert.equal(
    up(work("going", { ...on("/shop"), alone: true, part: "later" }), work("later", on("/shop"))).name,
    "later",
  );
  assert.equal(up({ name: "going", says: "Look at it", at: 5 }, alone).name, "alone");
  // What waits for a session still does once an appointment of that name is over.
  const over = finished(
    list(
      { name: "going", says: "Look at it", at: 5 },
      work("tax", { ...on("/shop"), waits: { on: "job", job: "going" } }),
    ),
    "going",
    6,
  );
  assert.equal(nextUp(over, { night: false, live: new Set(["going"]) }).line, null);
});

// A made-up few days: sessions start, end and pause, HQ moves lines and adds a follow-up under a name that still runs.
test("over random days each line starts once, and none is lost", () => {
  for (let seed = 1; seed <= 200; seed++) {
    let n = seed;
    const random = (most) => (n = (n * 48_271) % 2_147_483_647) % most,
      live = new Set(),
      begins = new Map();
    let its = EMPTY,
      made = 0;
    const make = (name, isAlone) => {
      const other = its.lines[random(its.lines.length || 1)]?.name;
      its = added(
        its,
        work(name, {
          start: { id: made++ },
          part: random(3) ? "today" : "tonight",
          ...(!isAlone && other && !random(3) && { waits: { on: "job", job: other } }),
        }),
        {
          first: !random(4),
        },
      );
    };
    for (let i = 0; i < 8; i++) make(`job-${"abcdefgh"[i]}`);
    for (let step = 0; step < 400; step++) {
      const { line, waiting } = nextUp(its, { night: step % 40 > 20, live }),
        going = its.lines.filter(({ started }) => started);
      if (line && live.size < 3) {
        assert.ok(!live.has(line.name) && !line.started);
        begins.set(line.start.id, (begins.get(line.start.id) ?? 0) + 1);
        its = begun(its, line.name, step + 1);
        live.add(line.name);
      } else if (going.length && !random(2)) {
        const { name } = going[random(going.length)];
        live.delete(name);
        its = finished(its, name, step);
        if (made < 14) {
          // Its session is up for a moment longer.
          live.add(name);
          make(name, true); // Waits for nothing, or two could wait for each other for good.
          assert.equal(nextUp(list(its.lines.find((one) => one.name === name)), { night: true, live }).line, null);
          live.delete(name);
        }
      } else if (its.lines.length) {
        const { name, part } = its.lines[random(its.lines.length)];
        its = changed(its, name, { part: random(4) ? part : "today" }, { first: !random(2) });
      }
      if (!its.lines.length) break;
      assert.ok(waiting || going.length || line, `seed ${seed}: it would stop with ${names(its)} left`);
    }
    assert.deepEqual([its.lines.length, begins.size], [0, made], `seed ${seed}`);
    assert.ok(
      [...begins.values()].every((times) => times === 1),
      `seed ${seed}`,
    );
  }
});

test("Today has what waits on you first, five lines of each part, and counts the rest", () => {
  const many = Array.from({ length: 7 }, (_, i) => work(`job-${i}`)),
    its = list(
      ...many,
      work("place", { waits: { on: "you", says: "pick one" } }),
      work("pins", { part: "tonight", waits: { on: "job", job: "job-0" }, why: "Comments come first" }),
      work("someday", { part: "later" }),
      { name: "check", says: "The Mac checks run", at: at(17) },
    ),
    told = comingOf(its, { now: at(15) });
  assert.deepEqual(told.today[0], { id: "place", says: "Do place", under: "Waits on you: pick one", yours: true });
  const under = (on, says) => waitSays({ waits: { on, says } }, []);
  assert.equal(under("else", "The backup fix to land"), "Waits for the backup fix to land");
  assert.equal(under("else", "Everything else tonight"), "Waits for everything else tonight");
  assert.equal(under("job", "Your last look"), "After your last look");
  for (const name of ["Chrome's next release", "Today's final polish", "CI on main", "A/B numbers"])
    assert.equal(under("job", name), `After ${name}`, "a name keeps its capital");
  assert.equal(told.today.length, 5);
  assert.deepEqual(told.tonight, [{ id: "pins", says: "Do pins", under: "After “Do job-0”. Comments come first." }]);
  assert.equal(told.more, 4);
  assert.equal(comingOf(begun(its, "place", at(15)), { now: at(15) }).today[0].id, "job-0", "begun is under way");
  assert.equal(comingOf(EMPTY, { now: at(15) }), null);
});

test("an appointment stands at its time until then, and a daily one at its next", () => {
  const its = list(
      { name: "sweep", says: "Old files clear", at: at(1, 18), every: "day" },
      { name: "mac", says: "The Mac checks run", at: at(17) },
      { name: "pace", says: "Note the week", at: at(23), own: true },
      { name: "noon", says: "Over", at: at(12) },
    ),
    ahead = (now) => aheadOf(its, { now, midnight: at(0) }).map(({ id, at }) => [id, at]);
  const night = ["sweep", 25 * 60 + 18];
  assert.deepEqual(ahead(at(15)), [["mac", 17 * 60], night], "the night that ends the day is on its chart too");
  assert.deepEqual(ahead(at(17)), [night], "it has begun");
  assert.equal(timeOf(its.lines[0], at(1, 18)), at(1, 18, 23));
  assert.equal(timeOf(its.lines[3], at(15)), at(12), "a single one that's over stays, so it can be seen as missed");
});

test("the Roadmap's lists are written between their comments and nothing else is touched", () => {
  const its = list(
      work("cart", { says: "A | B" }),
      work("tax", { part: "later", waits: { on: "you" } }),
      { name: "mac", says: "The Mac checks run", at: at(17) },
      { name: "plans", says: "Both plans end", at: at(11, 7, 30) },
    ),
    page =
      "# Roadmap\n\nMine.\n\n<!-- schedule work -->\nold\n<!-- schedule end -->\n\nAlso mine.\n\n<!-- schedule times -->\n<!-- schedule end -->\n",
    once = roadmapWith(page, its, at(15));
  assert.equal(
    once,
    "# Roadmap\n\nMine.\n\n<!-- schedule work -->\n\n**Rest of today**\n\n1. A \\| B\n\n**Later**\n\n1. Do tax. *Waits on you*\n\n<!-- schedule end -->\n\nAlso mine.\n\n" +
      "<!-- schedule times -->\n\n| Time | What |\n|---|---|\n| **5pm** | The Mac checks run |\n| **Wednesday, December 30, 11:07am** | Both plans end |\n\n<!-- schedule end -->\n",
  );
  assert.equal(roadmapWith(once, its, at(15)), once);
  assert.equal(roadmapWith("# No list\n", its, at(15)), "# No list\n");
  // Only a whole pair, each on a line of its own, is ours: an end that's gone would take what HQ wrote with it.
  for (const text of [
    "<!-- schedule work -->\nMine.\n\n<!-- schedule times -->\n<!-- schedule end -->\n",
    "The list is between `<!-- schedule work -->` and its end.\n\nMine.\n\n<!-- schedule times -->\n<!-- schedule end -->\n",
  ])
    assert.match(roadmapWith(text, its, at(15)), /Mine\.\n\n<!-- schedule times -->\n\n\| Time/);
  assert.equal(finished(its, "cart", at(16)).done[0].says, "A | B");
});

// Anyone can read a page, and a line's end or a wait on it once let a name out.
test("over random changes, what only HQ has to know of never reaches a page", () => {
  const roadmap = ["work", "times"].map((what) => `<!-- schedule ${what} -->\n<!-- schedule end -->`).join("\n\n"),
    now = at(12);
  assert.match(roadmapWith(roadmap, list(work("cart")), now), /Do cart/, "the blocks are the Roadmap's own");
  let waited = 0;
  for (let seed = 1; seed <= 100; seed++) {
    let n = seed,
      its = EMPTY;
    const random = (most) => (n = (n * 48_271) % 2_147_483_647) % most;
    for (let step = 0; step < 80; step++) {
      const other = its.lines[random(its.lines.length || 1)]?.name,
        when = { at: now + (random(9) - 2) * 600_000, ...(!random(3) && { every: "day" }) },
        waits = { on: "job", job: other },
        what = random(8);
      if (what < 3 || !other)
        its = random(3)
          ? added(its, work(`job-${step}`, { part: PARTS[random(3)], ...(other && random(3) && { waits }) }), {
              first: !random(3),
            })
          : added(its, { name: `secret-${step}`, says: `PRIVATE ${step}`, ...when, own: true });
      else if (what === 3) its = finished(its, other, now);
      else if (what === 4) its = dropped(its, other);
      else if (what === 5) its = begun(its, other, now);
      else its = changed(its, other, other.startsWith("job") ? { waits } : { says: `PRIVATE again ${step}`, ...when });
      waited += its.lines.filter(({ waits }) => waits?.job.startsWith("secret")).length;
      const told = [
        workOf(its, { took: {} }),
        comingOf(its, { now }),
        aheadOf(its, { now, midnight: at(0, 0, 23) }),
        roadmapWith(roadmap, its, now),
      ];
      assert.doesNotMatch(JSON.stringify(told), /secret|PRIVATE/, `seed ${seed}, step ${step}`);
    }
  }
  assert.ok(waited > 1000, "some wait on a private one, or this looks at nothing");
});
