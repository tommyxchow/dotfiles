import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { digestOf, isYoung, monthStart, monthWords, weeksIn, weeksNow, youngWords } =
  await loadMod("tc-docs/month-days.js");
const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
const NOW = at(24, 15);
const shipped = (by, when, title, more = {}) => ({
  id: `${by}-${when}`,
  kind: "shipped",
  by,
  at: when,
  title,
  areas: [],
  ...more,
});

test("a month has whole weeks from Monday, with the days around it marked", () => {
  const start = monthStart(NOW),
    weeks = weeksIn(start, NOW);
  assert.equal(monthWords(start), "December 2026");
  assert.deepEqual([weeks.length, weeks[0][0].day, weeks.at(-1)[6].day], [5, "2026-11-30", "2027-01-03"]);
  assert.deepEqual([weeks[0][0].out, weeks[0][1].out, weeks[0][1].number], [true, false, "Dec 1"]);
  assert.equal(weeks.flat().find(({ is }) => is === "today").day, "2026-12-24");
  assert.equal(monthStart(start, -12), new Date(2025, 11, 1).getTime());
});

test("a young month goes on with the one before it, so there are always four weeks to see", () => {
  const on = (year, month, day) => new Date(year, month, day, 15).getTime(),
    shown = (now) => {
      const weeks = weeksNow(now),
        days = weeks.flat();
      return [isYoung(now), weeks.length, days[0].day, days.at(-1).day, days.filter(({ out }) => out).length];
    };
  assert.deepEqual(shown(on(2027, 0, 1)), [true, 4, "2026-12-07", "2027-01-03", 0], "none of them steps back");
  assert.deepEqual(shown(on(2027, 0, 2)), [true, 4, "2026-12-07", "2027-01-03", 0]);
  assert.deepEqual(shown(on(2027, 0, 17)), [true, 4, "2026-12-21", "2027-01-17", 0]);
  // From its fourth week on it's the calendar's, as every older month is.
  assert.deepEqual(shown(on(2027, 0, 18)), [false, 5, "2026-12-28", "2027-01-31", 4]);
  assert.equal(youngWords(on(2027, 0, 1)), "December and January");
  assert.equal(youngWords(on(2027, 0, 1), true), "Dec and Jan");
  const names = weeksNow(on(2027, 0, 1)).flat();
  assert.deepEqual([names[0].number, names[1].number, names[25].number], ["Dec 7", "8", "Jan 1"]);
});

// One that was asked for has `title` as the request, and `says` as what came of it.
const story = (title, { says = "", asks = [], ...more } = {}) => ({
  ...{ kind: "shipped", title, came: says, asks: asks.map(() => ({ title })), entries: [], areas: [] },
  ...more,
});

test("a day keeps how much shipped, and is told by its biggest story, with what was only asked for last", () => {
  const entries = [
      shipped("small", at(23, 20), "A small fix", { areas: ["nav"] }),
      shipped("big", at(23, 12), "The page is new, and 3 more changes", { areas: ["home", "docs"] }),
      { kind: "wrong", at: at(23, 9), title: "CI failed" },
    ],
    stories = [
      story("A small fix", { entries: [entries[0]], areas: ["nav"] }),
      story("The page is new", { entries: [entries[1]], areas: ["home", "docs"] }),
      story("Tidy the tabs", { asks: [{}], areas: ["tabs"] }),
    ];
  assert.deepEqual(digestOf(entries, stories), {
    shipped: 2,
    wrong: 1,
    says: "The page is new",
    things: ["A small fix", "Tidy the tabs"],
  });
  assert.deepEqual(digestOf([]), { shipped: 0, wrong: 0, says: "", things: [] });
});

test("something asked for is told by what came of it, where that stands alone, and else by what was asked", () => {
  const says = (title, says) => digestOf([], [story(title, { says, asks: [{}] })]).says;
  assert.equal(
    says("Docs is laggy", "Long docs scroll at 7ms a frame. The rest follows."),
    "Long docs scroll at 7ms a frame",
  );
  assert.equal(says("Put the picture on top", "The rule now puts it above the choices"), "Put the picture on top");
  assert.equal(says("Name every HQ", "In place"), "Name every HQ");
  assert.equal(says("Better meters", "Three rings on the right, numbers in the card"), "Better meters", "no verb");
});

test("a day is told in words that say what changed, not in a commit's number, how CI goes, or that work is done", () => {
  const entries = [
      shipped("glow", at(20, 11), "The rule is on main as 327ed38, and its CI run is still going"),
      shipped("glow", at(20, 10), "The glow is softer. It also fades."),
    ],
    done = shipped("done", at(20, 12), "Both rules are live"),
    { says, things } = digestOf(
      [...entries, done],
      [story(entries[0].title, { entries }), story(done.title, { entries: [done] })],
    );
  assert.deepEqual([says, things], ["The glow is softer", []]);
  assert.equal(digestOf([done], [story(done.title, { entries: [done] })]).says, "Both rules are live", "or it's empty");
});

test("what came of an ask tells the day, and what was asked for only where nothing else does", () => {
  const ask = [{}],
    told = [
      story("Keep the helper from messaging an old one", {
        says: "Every one and its worker has its own name.",
        asks: [{}, {}, {}],
      }),
      story("Go through the whole app", { asks: [{}, {}] }),
      story("Answered things shouldn't sit under red", {
        says: "An answered row shows its check, then leaves the red",
        asks: ask,
      }),
    ];
  assert.deepEqual(
    [digestOf([], told).says, ...digestOf([], told).things],
    [
      "Every one and its worker has its own name", // No full stop: some have one and some don't.
      "An answered row shows its check, then leaves the red",
      "Go through the whole app",
    ],
  );
  const later = story("Tonight's look back will cover all four of your points", { asks: ask });
  assert.equal(digestOf([], [later, story("The menu holds still", { asks: ask })]).says, "The menu holds still");
});

test("what shipped before something went wrong still tells the day", () => {
  const entry = shipped("glow", at(20, 12), "The menu holds still"),
    broke = { kind: "wrong", at: at(20, 13), title: "CI failed" };
  assert.equal(
    digestOf([entry, broke], [story("CI failed", { kind: "wrong", entries: [broke, entry] })]).says,
    entry.title,
  );
});

test("a plan, or how much of a list is done, doesn't lead a day that has something new", () => {
  const ships = [
      "The empty bar is on the plan",
      "Nine of the eleven things on your list are live",
      "Cold sessions start fresh",
    ],
    stories = ships.map((title, i) => story(title, { entries: [shipped(`s${i}`, at(20, 10), title)] }));
  assert.equal(digestOf([], stories).says, "Cold sessions start fresh");
});

test("HQ's own words on a day come first, and nothing is said twice", () => {
  const one = (title) => story(title, { asks: [{}] }),
    { says, things } = digestOf(
      [],
      [one("Hold the menu still"), one("Hold the menu still"), one("Keep an invoice's first date")],
      { now: "The menus were redone. And more." },
    );
  assert.equal(says, "The menus were redone");
  assert.deepEqual(things, ["Hold the menu still", "Keep an invoice's first date"]);
  const recap = { theme: "A day of menus.", highlights: ["One", "Two", "Three", "Four"].map((says) => ({ says })) },
    told = digestOf([], [one("Hold the menu still")], { recap });
  assert.deepEqual([told.says, told.things], ["A day of menus", ["One", "Two", "Three"]], "a recap says all of it");
});

test("a busy day's words are read only until it has what it shows", () => {
  let reads = 0;
  const stories = Array.from({ length: 200 }, (_, i) => {
    const one = story(`Thing ${i}`, { asks: [{}], areas: i < 50 ? ["home"] : [] });
    return Object.defineProperty(one, "came", {
      get: () => (reads++, `The menu number ${i} now holds still as you read`),
    });
  });
  const { says, things } = digestOf([], stories);
  assert.equal(says, "The menu number 0 now holds still as you read");
  assert.equal(things.length, 3);
  assert.ok(reads < 10, `${reads} of 200`);
});
