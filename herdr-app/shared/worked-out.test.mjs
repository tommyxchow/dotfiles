// What the log says has to be the same however it was come by: from all of its lines, or going on from the look before.

import { test } from "node:test";
import assert from "node:assert/strict";
import { random } from "../random.mjs";
import { linesIn } from "./activity.js";
import { workedOut } from "./worked-out.js";
import { byDay } from "./by-day.js";

const DAY = 86_400_000,
  START = Date.parse("2026-03-02T08:00:00Z"),
  WINDOW = 4;
const done = (steps) => {
  for (;;) {
    const { done: isDone, value } = steps.next();
    if (isDone) return value;
  }
};
const look = (days, since, last) => done(workedOut(days, { since, more: Boolean(since) }, last));

// A log somebody makes up as it goes: few names, commits and questions, so lines often are about one that's already there, on any day.
function maker(chance) {
  const upTo = (n) => Math.floor(chance() * n),
    one = (list) => list[upTo(list.length)],
    iso = (at) => new Date(at).toISOString(),
    shas = Array.from({ length: 14 }, (_, i) => `${i.toString(16)}`.repeat(12)),
    sessions = ["ses_a", "ses_b", "12345678-1234-1234-1234-123456789abc", "ses_d"],
    names = ["tidy", "fonts", "HQ", "maps"],
    commit = (sha) => `https://github.com/me/app/commit/${sha}`;
  const kinds = {
    entry: (at) => ({
      id: `e${upTo(9)}`,
      kind: one(["shipped", "read", "note"]),
      title: `Named ${upTo(5)}`,
      by: one(names),
    }),
    decided: () => {
      const id = `${upTo(4) + 1}`,
        pick = one(["a", "b"]);
      return chance() < 0.3
        ? { id: `d${upTo(9)}`, kind: "decided", title: `${id}${pick}: One list`, by: one(names) }
        : {
            id: `d${upTo(9)}`,
            kind: "decided",
            title: `${id}${pick}: Menu look`,
            more: `${id}. Menu look. Picked ${pick}, one list.`,
            by: one(names),
            answers: [
              {
                id,
                title: "Menu look",
                pick,
                says: "one list",
                who: one(["", ...names]),
                doc: `docs/${one(names)}/plan.md`,
              },
            ],
          };
    },
    ask: (at) => {
      const n = upTo(7) + 1,
        line = { id: `ask-${n}`, asked: iso(START + n * 1000), by: one(names) };
      return one([
        { ...line, ask: one(["working", "needs-you", "live", "done", "dropped"]), title: `Asked ${n}` },
        { ...line, title: `Asked ${n}, in other words` },
        { ...line, back: true },
        { ...line, ask: "live", went: iso(at - upTo(3) * DAY), own: true },
        { ...line, did: true },
      ]);
    },
    push: (at) => {
      const i = upTo(3),
        sha = one(shas),
        session = one(["", ...sessions]);
      return {
        id: sha,
        push: one(["passed", "passed", "failed", "unknown"]),
        title: `feat: work ${sha[0]}`,
        repo: "app",
        branch: "main",
        since: iso(at - upTo(5) * 60_000),
        links: one([[commit(sha)], [commit(sha), `https://github.com/me/app/actions/runs/${upTo(9)}`]]),
        ...(session && { session }),
        ...(chance() < 0.7 && {
          commits: shas
            .slice(i, i + 1 + upTo(4))
            .map((own) => ({ sha: own, title: `feat: work ${own[0]}`, session: one(sessions) })),
        }),
        ...(chance() < 0.2 && { carries: [one(sessions)] }),
      };
    },
    close: (at) => {
      const session = one(sessions);
      return {
        id: `${session}-${upTo(2)}`,
        closed: true,
        session,
        by: one(names),
        repo: "app",
        branch: "main",
        sha: one(shas),
        title: one(["CI passed, so nothing is left to do", `Closed with ${upTo(6)}`]),
        ...(chance() < 0.3 && { ahead: 1 }),
        ...(chance() < 0.4 && { began: iso(at - (1 + upTo(90)) * 60_000) }),
        ...(chance() < 0.2 && { doc: true }),
      };
    },
    merged: () => {
      const session = one(sessions),
        n = upTo(3) + 1;
      return {
        ...{ id: `${session}-${upTo(2)}`, kind: "shipped", session, repo: "app", sha: one(shas), title: `Merge ${n}` },
        merged: `https://github.com/me/app/pull/${n}`,
      };
    },
    summary: () => ({ id: "summary", summary: { now: `Did ${upTo(9)}`, next: "More", you: "Answer 1" } }),
  };
  return (at) => {
    const [kind] = [
      one(["entry", "decided", "ask", "ask", "ask", "push", "push", "close", "close", "merged", "summary"]),
    ];
    return linesIn([JSON.stringify({ at: iso(at), ...kinds[kind](at) })])[0];
  };
}

test("what the log says is the same worked out from the look before as from all of it", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const chance = random(seed),
      make = maker(chance);
    let log = [[]],
      last = null,
      closed = null;
    for (let step = 0; step < 90; step++) {
      // Midnight: a day begins, and past a few of them the oldest is let go.
      if (chance() < 0.08) log = [...log, []];
      const rare = chance(),
        tidied = Math.floor(chance() * log.length);
      if (rare < 0.12 && closed) {
        // A merge is told of by itself, of what a session had just said of that commit.
        const { id, at, session, repo, sha } = closed.line,
          merged = "https://github.com/me/app/pull/9";
        const said = { id, at: at + 60_000, kind: "shipped", session, repo, sha, title: "Merged", merged };
        log = log.with(closed.day, [...log[closed.day], said]);
      } else if (rare < 0.3 && log[tidied].length) {
        // A day's file can be put right, which leaves it as long as it was.
        const i = Math.floor(chance() * log[tidied].length);
        log = log.with(tidied, log[tidied].with(i, { ...log[tidied][i], title: `Put right ${step}` }));
      } else
        for (let more = 1 + Math.floor(chance() * 2); more--;) {
          // Mostly today, at times a day back, and at times any of them, as one written for an old day is.
          const back = chance() < 0.7 ? 0 : chance() < 0.6 ? 1 : Math.floor(chance() * log.length),
            day = Math.max(0, log.length - 1 - back),
            at = START + day * DAY + Math.floor(chance() * 12 * 3_600_000),
            line = make(at);
          // One that's late is put wherever it belongs, and any other goes last.
          const before = chance() < 0.15 ? Math.floor(chance() * (log[day].length + 1)) : log[day].length;
          log = log.with(day, log[day].toSpliced(before, 0, line));
          if (line.closed) closed = { line, day };
        }
      const isLong = log.length > WINDOW,
        days = log.slice(-WINDOW - 1),
        since = isLong ? new Date(START + (log.length - WINDOW) * DAY - 8 * 3_600_000) : null;
      last = look(days, since, last);
      const { said } = look(days, since, null),
        where = `seed ${seed}, step ${step}`;
      assert.ok(
        !since || last.said.latest.every(({ at }) => at >= +since),
        `an answer of the days asked for, ${where}`,
      );
      for (const name of Object.keys(said)) {
        assert.deepEqual(last.said[name], said[name], `${name}, ${where}`);
        // Which comes first counts too, and two maps are equal in any order.
        if (said[name] instanceof Map)
          assert.deepEqual([...last.said[name].keys()], [...said[name].keys()], `the order of ${name}, ${where}`);
      }
    }
  }
});

test("a long log keeps short comparison keys and notices a change in the middle", () => {
  const day = Array.from({ length: 1274 }, (_, i) => ({
    id: `ask-${i + 1}`,
    asked: START + i * 600000,
    at: START + i * 600000,
    ask: "live",
    title: `A request ${i}`,
    went: START + i * 600000 + 10,
  }));
  const first = look([day], null, null);
  for (const key of [first.said.told, first.log.askedAs]) assert.ok(key.length <= 64, `${key.length} characters kept`);
  const changed = day.with(613, { ...day[613], title: "A different request", went: day[613].went + 10000 });
  const next = look([changed], null, first);
  assert.notEqual(next.said.told, first.said.told);
  assert.notEqual(next.log.askedAs, first.log.askedAs);
  assert.equal(next.said.told, look([changed], null, null).said.told);
});

test("a week doesn't keep a growing copy of the log per day, and today's next line still takes one step", () => {
  let copies = 0,
    visits = 0;
  const rules = {
    none: () => [],
    copy: (was) => {
      copies++;
      return [...was];
    },
    step: (list, line) => {
      visits++;
      list.push(line);
    },
  };
  const days = Array.from({ length: 30 }, (_, i) => [i]);
  const first = done(byDay(days, null, rules));
  assert.ok(copies <= 2, `${copies} copies`);
  visits = 0;
  const more = days.with(-1, [29, 30]);
  const last = done(byDay(more, first, rules));
  assert.equal(visits, 1);
  assert.deepEqual(last.now, more.flat());
  assert.deepEqual(first.now, days.flat());
  const edit = more.with(5, [-1]);
  assert.deepEqual(done(byDay(edit, last, rules)).now, edit.flat());
  assert.deepEqual(done(byDay(edit.slice(0, 5), last, rules)).now, edit.slice(0, 5).flat());
});

test("working out older days gives the window a turn within a long run of requests", () => {
  let visits = 0;
  const days = Array.from({ length: 10 }, (_, day) =>
      Array.from({ length: 1000 }, (_, i) => ({
        get id() {
          visits++;
          return `ask-${day * 1000 + i + 1}`;
        },
        asked: START + day * DAY + i,
        at: START + day * DAY + i,
        title: "One request",
        ask: "live",
      })),
    ),
    work = workedOut(days, { since: null, more: false });
  for (;;) {
    visits = 0;
    const step = work.next();
    assert.ok(visits <= 300, `${visits} request lookups without yielding`);
    if (step.done) {
      assert.equal(step.value.said.asks.length, 10000);
      break;
    }
  }
});

test("a line about one thing leaves all the others the very same", () => {
  const chance = random(7),
    make = maker(chance),
    days = [0, 1, 2].map((day) => Array.from({ length: 60 }, (_, i) => make(START + day * DAY + i * 60_000))),
    was = look(days, null, null),
    ask = linesIn([
      JSON.stringify({
        id: "ask-90",
        at: "2026-03-04T20:00:00Z",
        asked: "2026-03-04T20:00:00Z",
        ask: "working",
        title: "New",
      }),
    ]),
    now = look(days.with(2, [...days[2], ...ask]), null, was);
  for (const name of ["entries", "pushes", "decisions", "links", "latest", "apps"])
    assert.equal(now.said[name], was.said[name], name);
  assert.equal(now.said.asks.length, was.said.asks.length + 1);
});

test("a line with no title is left out, and the others still show", () => {
  const at = "2026-03-04T20:00:00Z",
    [good, close, push, merge] = linesIn(
      [
        { id: "good", kind: "shipped", title: "Fine" },
        { id: "ses_a", closed: true, session: "ses_a", repo: "app", branch: "main", sha: "abc" },
        { id: "abc", push: "passed", session: "ses_a", repo: "app", branch: "main" },
        { id: "m", kind: "shipped", merged: "https://github.com/me/app/pull/1" },
      ].map((line) => JSON.stringify({ at, ...line })),
    );
  for (const lines of [
    [good, close, push],
    [good, merge],
  ])
    assert.deepEqual(
      look([lines], null, null).said.entries.map(({ id }) => id),
      ["good"],
    );
});
