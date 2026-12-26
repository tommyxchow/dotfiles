// Tests for ship-times.js, through the log it reads. Run: node --test herdr-app/shared/ship-times.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { entriesIn } from "./activity.js";
import { landingOf, lengthOf, partsOf, slowOf, tookFrom, usualOf } from "./ship-times.js";

const at = (hour, minute = 0, day = 19) => new Date(2026, 11, day, hour, minute).getTime();
const rowsOf = (took) => tookFrom(took).rows.map(({ label, value }) => `${label} ${value}`);
const iso = (...when) => new Date(at(...when)).toISOString();
const text = (...lines) => lines.map((line) => JSON.stringify(line)).join("\n");
// A closing message of session s1, called nav, with `ahead` for one that waits for a go.
const closed = (sha, when, more) => ({
  id: sha,
  at: iso(...when),
  closed: true,
  session: "s1",
  by: "nav",
  repo: "app",
  sha,
  title: `Work ${sha}`,
  ...more,
});
const waits = (sha, when, more) => closed(sha, when, { ahead: 1, ...more });
// A push at `since`, whose CI took 20 minutes.
const push = (sha, since, more) => ({
  id: `push-${sha}`,
  at: new Date(at(...since) + 20 * 60_000).toISOString(),
  push: "passed",
  since: iso(...since),
  session: "s1",
  branch: "main",
  repo: "app",
  sha,
  title: `feat: ${sha}`,
  ...more,
});
const ask = (stands, when, more) => ({
  id: "ask-1",
  asked: iso(9, 0),
  at: iso(...when),
  ask: stands,
  title: "Fix the nav",
  by: "nav",
  ...more,
});
const took = (...lines) => entriesIn([text(...lines)]).find((entry) => entry.kind === "shipped")?.took;
const parts = (...lines) => Object.fromEntries(partsOf(took(...lines)).map(({ id, ms }) => [id, ms / 60_000]));

const WHOLE = [
  ask("next", [9, 0]),
  ask("working", [9, 25]),
  waits("a", [10, 0], { began: iso(9, 30) }),
  push("a", [11, 20]),
  closed("a", [11, 25]),
  ask("live", [11, 45]),
];

test("the time from an ask to its push, in its parts, whenever the ask was marked live", () => {
  assert.deepEqual(parts(...WHOLE), { start: 30, build: 30, land: 80 });
  assert.equal(lengthOf(took(...WHOLE)), 140 * 60_000);
  assert.equal(slowOf(took(...WHOLE)).id, "land");
  assert.equal(
    rowsOf(took(...WHOLE)).join(", "),
    "You asked 9:00am, First message 9:30am, Said it was ready 10:00am, Pushed 11:20am",
  );
});

test("waiting for a go isn't waiting to go live, and what another message asked for first doesn't end it", () => {
  const its = [
    waits("a", [10, 0], { began: iso(9, 0) }),
    waits("a", [10, 40], { began: iso(9, 0), resumed: iso(10, 30) }),
    push("a", [11, 20]),
    closed("a", [11, 25], { resumed: iso(11, 10) }),
  ];
  assert.deepEqual(parts(...its), { build: 60, held: 70, land: 10 });
  assert.equal(lengthOf(took(...its)), 140 * 60_000);
  assert.equal(slowOf(took(...its)).id, "held");
  assert.equal(
    rowsOf(took(...its)).join(", "),
    "First message 9:00am, Said it was ready 10:00am, Got its go 11:10am, Pushed 11:20am",
  );
  const later = [...its.slice(0, 1), push("a", [10, 5]), closed("a", [11, 25], { resumed: iso(11, 10) })];
  assert.deepEqual(parts(...later), { build: 60, land: 5 }, "one after the push is about something else");
});

test("landing runs from the first final review to the push, less what it was held for", () => {
  const review = { reviewed: iso(9, 40) };
  assert.equal(
    landingOf(took(push("a", [10, 10]), closed("a", [10, 15], { began: iso(9, 0), ...review }))),
    30 * 60_000,
  );
  assert.equal(
    landingOf(
      took(
        waits("a", [10, 0], { began: iso(9, 0), ...review }),
        push("a", [11, 20]),
        closed("a", [11, 25], { resumed: iso(11, 10) }),
      ),
    ),
    30 * 60_000,
  );
  assert.equal(landingOf(took(...WHOLE)), null, "no review is known");
  const twice = [
    waits("a", [10, 0], { began: iso(9, 0), ...review }),
    waits("b", [10, 50], { began: iso(9, 0), resumed: iso(10, 30), ...review }),
    push("b", [11, 5]),
    closed("b", [11, 10], { resumed: iso(11, 0) }),
  ];
  const { took: its } = entriesIn([text(...twice)]).find((entry) => entry.took);
  assert.equal(landingOf(its), 45 * 60_000, "each stop comes off");
  const after = [
    waits("a", [10, 0], { began: iso(9, 0) }),
    push("a", [11, 0]),
    closed("a", [11, 5], { resumed: iso(10, 30), reviewed: iso(10, 40) }),
  ];
  assert.equal(landingOf(took(...after)), 20 * 60_000, "a review after the go");
  const later = [
    waits("a", [10, 0], { began: iso(9, 0), ...review }),
    push("a", [12, 0]),
    closed("a", [12, 40], { resumed: iso(12, 30) }),
  ];
  assert.equal(landingOf(took(...later)), 140 * 60_000, "a message after the push was no go");
});

test("where the time went keeps the wait for a go, though only one of them had one", () => {
  const ready = (from, go) => ({
    started: { at: at(9, 0) },
    ready: { at: at(10, 0) },
    ...(go && { go: { at: at(...go) } }),
    live: { at: at(...from) },
  });
  const says = (...them) => usualOf(them).parts.map(({ says }) => says);
  assert.deepEqual(says(ready([10, 20]), ready([10, 20]), ready([13, 20], [13, 0])), [
    "building",
    "waiting for a go",
    "waiting to go live",
  ]);
  assert.deepEqual(says(ready([10, 20])), ["building", "waiting to go live"], "none is left out");
});

test("a session on its own, with no ask, has what its first message and its push say", () => {
  assert.equal(lengthOf(took(closed("a", [10, 10], { began: iso(9, 0) }), push("a", [10, 5]))), 65 * 60_000);
  assert.deepEqual(parts(waits("a", [9, 40], { began: iso(9, 0) }), push("a", [10, 5])), { build: 40, land: 25 });
});

test("with no start there's no total, and nothing says 0m", () => {
  assert.equal(took(waits("a", [9, 40]), push("a", [10, 5])), undefined);
  assert.equal(took(closed("a", [10, 10]), push("a", [10, 5])), undefined);
  assert.equal(took(closed("a", [10, 10], { began: iso(10, 5) }), push("a", [10, 5])), undefined);
});

test("work another session took to main, rebased on the way, was live with that push", () => {
  const carried = push("z", [10, 0], { session: "s9", carries: ["a"] });
  assert.deepEqual(parts(waits("a", [9, 40], { began: iso(9, 0) }), carried), { build: 40, land: 20 });
});

test("work was live with the push that first had it, though CI only passed on the next", () => {
  assert.deepEqual(
    parts(
      waits("a", [9, 40], { began: iso(9, 0) }),
      push("a", [10, 0], { push: "failed" }),
      push("b", [11, 0]),
      closed("b", [11, 5]),
    ),
    { build: 40, land: 20 },
  );
});

test("work its session pushed itself and fixed forward was live with the first push, though that one failed CI", () => {
  assert.equal(
    lengthOf(
      took(push("a", [9, 0], { push: "failed" }), push("b", [12, 0]), closed("b", [12, 5], { began: iso(8, 0) })),
    ),
    60 * 60_000,
  );
});

test("a failed push that someone else's fixed is over, so what its session ships later has times of its own", () => {
  const all = entriesIn([
    text(
      push("a", [9, 0], { push: "failed" }),
      push("z", [10, 0], { session: "s9" }),
      waits("b", [14, 40], { began: iso(14, 0) }),
      push("b", [15, 0]),
      waits("c", [16, 0], { began: iso(8, 0) }),
    ),
  ]);
  const timed = all.filter((entry) => entry.took);
  assert.deepEqual(
    timed.map((entry) => lengthOf(entry.took)),
    [60 * 60_000],
  );
  assert.equal(slowOf(timed[0].took).id, "land");
  assert.equal(slowOf(timed[0].took).ms, 20 * 60_000);
});

test("a failed deploy the sidebar saw pass, or a merge in between, doesn't count as the fix", () => {
  const run = "https://github.com/me/app/actions/runs/1",
    deploy = "https://dash.test/d",
    fixed = [push("b", [10, 0], { links: [run, deploy] }), closed("b", [10, 5], { began: iso(8, 0) })];
  const failed = push("a", [9, 0], { push: "failed", links: [deploy] }),
    seen = push("a", [9, 0], { session: undefined, links: [run] });
  const merged = {
    id: "merged-9",
    kind: "shipped",
    merged: "https://github.com/me/app/pull/9",
    title: "Other",
    by: "other",
    repo: "app",
    branch: "z",
    sha: "p",
    session: "s5",
    at: iso(9, 30),
  };
  for (const between of [
    [failed, seen],
    [seen, failed],
    [failed, waits("p", [9, 20], { session: "s5", branch: "z", began: iso(9, 10) }), merged],
  ]) {
    const entry = entriesIn([text(...between, ...fixed)]).find((one) => one.took?.live.at === at(9, 0));
    assert.equal(entry && lengthOf(entry.took), 60 * 60_000);
  }
});

test("work in another repo starts after what the session shipped before it, wherever that was", () => {
  const site = { repo: "site" },
    all = entriesIn([
      text(
        closed("a", [9, 10], { began: iso(8, 0) }),
        push("a", [9, 0]),
        waits("b", [10, 0], { began: iso(8, 0), ...site }),
        push("b", [11, 0], site),
      ),
    ]);
  assert.deepEqual(all.map((entry) => [entry.repo, entry.took && lengthOf(entry.took)]).sort(), [
    ["app", 60 * 60_000],
    ["site", undefined],
  ]);
});

test("many asks written down at once say nothing of when they were asked, wherever the clock stood", () => {
  const many = (minute) =>
    [...Array(9)].map((_, i) =>
      ask("next", [9, minute], {
        id: `ask-${i + 2}`,
        asked: new Date(at(9, minute) + i * 20_000).toISOString(),
        by: "other",
      }),
    );
  for (const minute of [0, 3])
    assert.equal(
      took(
        ...many(minute),
        ask("working", [9, minute], { asked: iso(9, minute) }),
        waits("a", [10, 0], { began: iso(9, 30) }),
        push("a", [10, 30]),
        ask("live", [10, 40], { asked: iso(9, minute) }),
      )?.asked,
      undefined,
      `from 9:0${minute}`,
    );
});

test("work already on main before the push the log has isn't timed by that push", () => {
  const ready = waits("a", [9, 40], { began: iso(9, 0) });
  assert.equal(
    took(ready, closed("b", [9, 50], { ahead: 0 }), push("z", [10, 10], { session: "s9", carries: ["a", "b"] })),
    undefined,
  );
  assert.deepEqual(
    parts(closed("b", [9, 30], { ahead: 0 }), ready, push("a", [10, 10])),
    { build: 40, land: 30 },
    "before it was ready there was nothing to wait yet",
  );
});

test("work was ready at the first message about the commit that went, not at an older version's or a repeat", () => {
  assert.deepEqual(
    parts(
      waits("old", [9, 20], { began: iso(9, 0) }),
      waits("a", [9, 40], { began: iso(9, 0) }),
      waits("a", [9, 55], { began: iso(9, 0) }),
      push("a", [10, 0], { carries: ["old", "a"] }),
    ),
    { build: 40, land: 20 },
  );
});

test("an ask counts only for the work it became: its own session's, marked live after that push and before the next", () => {
  const work = [waits("a", [10, 0], { began: iso(9, 30) }), push("a", [11, 0])];
  assert.equal(took(...work, ask("next", [9, 0]), ask("live", [11, 10])).asked.at, at(9, 0));
  for (const [why, ...lines] of [
    ["another session's", ask("next", [9, 0], { by: "tabs" }), ask("live", [11, 10], { by: "tabs" })],
    ["still open", ask("working", [9, 0])],
    ["live before the push", ask("next", [9, 0]), ask("live", [10, 30])],
    [
      "asked after work began",
      ask("next", [9, 45], { asked: iso(9, 45) }),
      ask("live", [11, 10], { asked: iso(9, 45) }),
    ],
  ])
    assert.equal(took(...work, ...lines).asked, undefined, why);
  const later = [...work, push("b", [12, 0]), closed("b", [12, 5]), ask("next", [9, 0]), ask("live", [12, 10])];
  assert.equal(
    entriesIn([text(...later)]).find((entry) => entry.title === "Work a").took.asked,
    undefined,
    "live with a later push",
  );
});

test("with no message to tell, work began when its ask was marked as being worked on", () => {
  assert.deepEqual(
    parts(ask("next", [9, 0]), ask("working", [9, 30]), waits("a", [10, 0]), push("a", [11, 0]), ask("live", [11, 5])),
    { start: 30, build: 30, land: 60 },
  );
});

test("a merged pull request took until it merged", () => {
  const merged = {
    id: "a",
    at: iso(11, 0),
    kind: "shipped",
    merged: "https://github.com/me/app/pull/7",
    title: "Work a",
    by: "nav",
    repo: "app",
    session: "s1",
    sha: "a",
  };
  assert.deepEqual(parts(waits("a", [9, 40], { began: iso(9, 0) }), merged), { build: 40, land: 80 });
  assert.equal(rowsOf(took(waits("a", [9, 40], { began: iso(9, 0) }), merged)).at(-1), "Merged 11:00am");
});
