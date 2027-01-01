// How long the line of an answered question stays, and what it says meanwhile.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";
import { linesIn } from "./activity.js";

const { askedBy, changeSays, namedIn, picksNow, reportedIn, standsAt, workSays } = await loadMod("../shared/picked.js");
const AT = 1_800_000_000_000,
  S = 1000,
  MIN = 60 * S,
  HOUR = 60 * MIN;
const pick = (id, more = {}) => ({
    row: `d#${id}`,
    id: String(id),
    title: `Q${id}?`,
    says: "Yes",
    at: AT,
    by: "nav",
    doc: null,
    ...more,
  }),
  ask = (stands, more = {}) => ({
    number: 1,
    stands,
    asked: AT - HOUR,
    went: AT,
    at: AT,
    more: "",
    by: "nav",
    questions: ["41"],
    links: [],
    ...more,
  });

// Looks at these picks as time goes on, `see({ ... })` with what holds at that moment. Gives what each line says of its work, by id.
function look(answers) {
  let kept = { from: AT - MIN, its: {} };
  return (after, { asks = [], named, run = null, place = "home", seen = false, pointed = false, read = [] } = {}) => {
    const said = picksNow(answers, kept, {
      asks,
      named,
      runOf: () => run,
      place,
      inSight: () => seen,
      pointed,
      read,
      now: AT + after,
    });
    kept = JSON.parse(JSON.stringify(said.kept)); // As a restart of Herdr has it.
    return Object.fromEntries(said.picks.map(({ one, state }) => [one.id, state]));
  };
}
const busy = { name: "nav", address: "t1", atWork: true },
  idle = { ...busy, atWork: false };

test("a pick stays while its session works on it, and once that's done until you've seen it", () => {
  const see = look([pick(41)]);
  assert.deepEqual(see(2 * S, { run: idle }), { 41: "sent" });
  assert.deepEqual(see(5 * S, { run: busy, place: "chat" }), { 41: "working" });
  assert.deepEqual(see(3 * HOUR, { run: busy, seen: true }), { 41: "working" }, "however long, and seen or not");
  assert.deepEqual(see(4 * HOUR, { run: idle }), { 41: "done" });
  assert.deepEqual(see(9 * HOUR, { run: null }), { 41: "done" }, "nobody was there");
  assert.deepEqual(see(9.5 * HOUR, { seen: true }), { 41: "done" }, "a window in front with nobody at it");
  assert.deepEqual(see(9.5 * HOUR + S, { seen: true, place: "chat" }), { 41: "done" });
  assert.deepEqual(
    see(9.5 * HOUR + 40 * S, { seen: true, pointed: true }),
    { 41: "done" },
    "not from under the pointer",
  );
  assert.deepEqual(see(9.5 * HOUR + 41 * S, { seen: true }), {});
  assert.deepEqual(see(9.5 * HOUR + 42 * S, { run: busy }), {}, "and it doesn't come back");
});

test("one that's done and never seen goes after a day", () => {
  const see = look([pick(41)]);
  see(S, { run: busy });
  assert.deepEqual(see(23 * HOUR), { 41: "done" });
  assert.deepEqual(see(25 * HOUR), {});
});

test("a pick that only settles something goes once you're somewhere else, ten seconds after it at the least", () => {
  const see = look([pick(41, { by: "hq" })]);
  assert.deepEqual(see(S), { 41: "none" });
  assert.deepEqual(see(4 * S, { place: "chat" }), { 41: "none" });
  assert.deepEqual(see(11 * S), {}, "back again counts too");
  assert.deepEqual(see(MIN, { asks: [ask("next", { at: AT + MIN })] }), {}, "it never had work to finish");
  const stays = look([pick(41, { by: "hq" })]);
  stays(S);
  assert.deepEqual(stays(HOUR), { 41: "none" }, "you're still where you picked it");
  const none = look([pick(41)]);
  assert.deepEqual(none(2 * S, { run: idle }), { 41: "sent" });
  assert.deepEqual(none(2 * MIN, { run: idle }), { 41: "none" }, "a session that never began on it");
});

test("the request tied to its question says where the work stands before the session does", () => {
  const working = ask("working", { at: AT + MIN, more: "Closing the threads, 40 of 114" });
  assert.deepEqual(standsAt(pick(41), { asks: [working], run: idle }), {
    state: "working",
    says: "Closing the threads, 40 of 114",
    by: "nav",
  });
  assert.equal(standsAt(pick(41), { asks: [ask("live")], run: busy }).state, "done");
  assert.equal(standsAt(pick(41, { by: "hq" }), { asks: [ask("working")] }).state, "working");
  assert.equal(standsAt(pick(41), { asks: [ask("not-doing")], run: null }).state, "none");
  const later = ask("live", { questions: undefined, came: ["41", "57"], asked: AT - 30 * HOUR });
  assert.equal(
    standsAt(pick(41), { asks: [later], run: busy }).state,
    "done",
    "asked long before, and no more waiting on it",
  );
  const waited = ask("needs-you", { asked: AT - 40 * HOUR, went: AT - 30 * HOUR, at: AT - 30 * HOUR });
  assert.equal(standsAt(pick(41, { by: "hq" }), { asks: [waited] }).state, "sent", "it waited more than a day for you");
  const hqs = ask("working", { by: "hq", links: ["/other.md"] }),
    sent = pick(41, { doc: "/nav.md", by: "nav", who: "nav", key: "41|nav|x" });
  assert.equal(standsAt(sent, { asks: [{ ...hqs, links: [] }], run: null }).state, "working", "HQ's own request on it");
  const webs = ask("live", { by: "web", questions: ["1"], links: ["/web.md"] });
  assert.equal(
    standsAt(pick(1, { doc: "/nav.md" }), { asks: [webs], run: busy }).state,
    "working",
    "another doc's question 1",
  );
  assert.equal(standsAt(pick(1), { asks: [{ ...webs, links: [] }], run: busy }).state, "working", "another session's");
  const old = ask("live", { asked: AT - 90 * HOUR, went: AT - 80 * HOUR, at: AT - 80 * HOUR });
  assert.equal(
    standsAt(pick(41), { asks: [old], run: busy }).state,
    "working",
    "another question had that number before",
  );
});

test("one that waits says what for, or that it hasn't started, and never that it was sent hours ago", () => {
  const next = (more, at = AT + MIN) => ask("next", { at, more }),
    of = (asks, after) => {
      const { picks } = picksNow(
        [pick(41, { by: "hq" })],
        { from: AT - 1, its: {} },
        { asks, runOf: () => busy, place: "", inSight: () => false, now: AT + after },
      );
      return workSays(picks[0], "HQ");
    };
  assert.equal(
    of([next("Built, goes live after the new Home.")], HOUR),
    "Parked. Built, goes live after the new Home.",
  );
  assert.equal(of([next("")], 2 * MIN), "Sent to HQ");
  assert.equal(of([next("")], HOUR), "Not started yet");
  assert.equal(of([ask("working", { at: AT + MIN })], HOUR), "Not started yet", "nobody was ever on it");
  // Said to be next since the pick, so its session is busy with something else. Said before, the pick may be just what it's on.
  assert.equal(standsAt(pick(41), { asks: [next("")], run: busy }).state, "sent");
  assert.equal(standsAt(pick(41), { asks: [next("", AT - MIN)], run: busy }).state, "working");
});

test("a pick of what's live already has nothing to do, however busy its session is, unless you asked for more", () => {
  const kept = { live: true };
  assert.equal(standsAt(pick(41, kept), { asks: [], run: busy }).state, "none");
  assert.equal(standsAt(pick(41, { ...kept, note: "but bigger" }), { asks: [], run: busy }).state, "working");
  assert.equal(standsAt(pick(41, kept), { asks: [ask("working")], run: idle }).state, "working");
});

test("an open doc keeps its line, which goes as you leave the doc", () => {
  const see = look([pick(41, { doc: "/d" })]);
  see(S, { run: busy });
  assert.deepEqual(see(MIN, { read: ["/d"] }), { 41: "done" });
  assert.deepEqual(see(HOUR, { read: ["/d"], seen: true }), { 41: "done" });
  assert.deepEqual(see(HOUR + S), {});
});

test("what you answered before this was ever here has no line", () => {
  const { picks, kept } = picksNow([pick(41)], null, {
    asks: [],
    runOf: () => busy,
    place: "",
    inSight: () => false,
    now: AT + S,
  });
  assert.deepEqual([picks, kept], [[], { from: AT + S, its: {} }]);
});

test("one that can't be undone never says that it can", () => {
  const final = pick(41, { title: "Close these 114? The emails can't be undone" });
  assert.match(changeSays({ one: final, state: "working" }, "nav"), /can't be undone/);
  assert.match(changeSays({ one: pick(41), state: "done" }, "nav"), /undoes what it can/);
  // HQ hears of it, and nav by way of HQ.
  assert.equal(changeSays({ one: pick(41), state: "working" }, "nav"), "nav has started. HQ passes your change on.");
  assert.equal(
    changeSays({ one: pick(41), state: "working" }, "HQ"),
    "HQ has started, and hears of a change once you send it.",
  );
});

// Tommy's pick 412 (12/25): the look was live 75 seconds before he picked it, and the request was tied to the question after that, so the
// pick turned as "Working on it" for as long as its session had other work.
test("a request said to be live after the pick settles it, whenever it went live and however busy its session is", () => {
  const live = ask("live", { went: AT - 75 * S, at: AT + 3 * MIN, more: "It shows the pane you'd get" });
  assert.equal(standsAt(pick(41), { asks: [live], run: busy, now: AT + HOUR }).state, "done");
  const before = { ...live, at: AT - 75 * S };
  assert.equal(
    standsAt(pick(41), { asks: [before], run: busy, now: AT + HOUR }).state,
    "working",
    "nobody said so since",
  );
});

// Question 48 on 12/31: the view he picked was built on, and its line still said so hours after he had picked the house that goes there. Another
// session reported that it stopped halfway, and a report alone had its pick finished.
test("a pick nobody marked is over once he has answered what its doc asked after its session's report, and not by the report", () => {
  const doc = "/house.md",
    working = ask("working", { by: "house-plans", at: AT + MIN, links: [doc] }),
    report = (by, after, title = "Three houses are drawn") =>
      JSON.stringify({ id: by, closed: true, by, title, at: new Date(AT + after).toISOString() }),
    reported = (...lines) => reportedIn(linesIn([lines.join("\n")])),
    first = pick(41, { by: "hq", doc }),
    next = (more = {}) => pick(43, { by: "hq", doc, at: AT + 80 * MIN, ...more }),
    of = (reports, since = [], { isThere = false, isOn = () => false, beside = [] } = {}) => {
      const at = {
          asks: [working],
          runOf: ({ by }) => (isThere || by === "hq" ? idle : null),
          runs: isOn,
          reported: reports,
          inSight: () => false,
        },
        { kept } = picksNow([first], { from: AT - MIN, its: {} }, { ...at, askedIn: () => beside, now: AT + S }),
        { picks } = picksNow([first, ...since], kept, { ...at, now: AT + 2 * HOUR });
      return [picks[0].state, workSays(picks[0], "House plans")];
    };
  const drawn = reported(report("House-plans", 40 * MIN)),
    rests = ["working", "Not finished yet"],
    over = ["done", "Went on to your next pick"];
  assert.deepEqual(of(drawn, [next()]), over);
  assert.deepEqual(of(drawn), rests);
  assert.deepEqual(
    of(reported(report("house-plans", 40 * MIN, "Stopped halfway: two of the three parts aren't built"))),
    rests,
  );
  assert.deepEqual(
    of(drawn, [next()], { beside: [43] }),
    rests,
    "it was asked beside the pick, so it can't have come of it",
  );
  assert.deepEqual(of(drawn, [next({ doc: "/other.md" })]), rests);
  assert.deepEqual(of(drawn, [next({ back: true })]), rests, "sent back, so nothing is picked yet");
  assert.deepEqual(of(drawn, [next({ at: AT + 30 * MIN })]), rests, "its session was still to report");
  assert.deepEqual(of(drawn, [next()], { isThere: true }), rests, "it can go on");
  assert.equal(of(drawn, [next()], { isOn: () => true })[0], "working", "in the cloud");
  assert.deepEqual(of(drawn, [next()], { beside: null }), rests, "nobody knows what its doc asked by then");
  const waits = ["working", "Not started yet"];
  assert.deepEqual(of(reported(report("house-plans", 0)), [next()]), waits, "that report was of something before it");
  assert.deepEqual(of(reported(report("other", 40 * MIN)), [next()]), waits);
});

test("a pick that left because its work went on comes back once another session has that work", () => {
  const doc = "/house.md",
    stopped = ask("working", { by: "house-plans", at: AT + MIN, links: [doc] }),
    first = pick(41, { by: "hq", doc }),
    next = pick(43, { by: "hq", doc, at: AT + 50 * MIN });
  let kept = { from: AT - MIN, its: {} };
  const see = (after, asks, place = "home") => {
    const said = picksNow(after > 50 * MIN ? [first, next] : [first], kept, {
      asks,
      runOf: ({ by }) => (by === "hq" ? idle : null),
      reported: new Map([["house-plans", AT + 40 * MIN]]),
      askedIn: () => [41],
      inSight: () => true,
      place,
      now: AT + after,
    });
    kept = JSON.parse(JSON.stringify(said.kept));
    return said.picks.find(({ one }) => one.id === "41")?.state;
  };
  assert.equal(see(S, [stopped]), "working");
  assert.equal(see(51 * MIN, [stopped]), "done");
  assert.equal(see(51 * MIN + S, [stopped], "chat"), "done");
  assert.equal(see(52 * MIN, [stopped], "chat"), undefined, "seen, so it's gone");
  const goesOn = { ...stopped, by: "house-rooms", at: AT + 60 * MIN };
  assert.equal(see(61 * MIN, [goesOn]), "working");
  assert.equal(see(62 * MIN, [{ ...goesOn, stands: "live", at: AT + 62 * MIN }]), "done");
});

test("changing an answer from before a pick doesn't end it, and a doc nobody has read yet ends nothing", () => {
  const doc = "/house.md",
    first = pick(41, { by: "hq", doc }),
    from = (id, after, more = {}) => pick(id, { by: "hq", doc, at: AT + after, ...more }),
    of = (sources, since) => {
      const at = {
          asks: [ask("working", { by: "house-plans", at: AT + MIN, links: [doc] })],
          runOf: ({ by }) => (by === "hq" ? idle : null),
          reported: new Map([["house-plans", AT + 40 * MIN]]),
          inSight: () => false,
        },
        { kept } = picksNow(
          [first],
          { from: AT - HOUR, its: {} },
          {
            ...at,
            askedIn: (one) => askedBy(one, sources),
            now: AT + S,
          },
        );
      return picksNow([first, since], kept, { ...at, now: AT + HOUR }).picks.find(({ one }) => one.id === "41").state;
    },
    docs = [{ path: doc, questions: [{ id: "44" }] }],
    later = from(40, 50 * MIN);
  assert.equal(of({ docs, heard: [first, from(39, -MIN)] }, later), "done", "one it hadn't asked yet");
  assert.equal(of({ docs, heard: [first, from(40, -MIN)] }, later), "working");
  assert.equal(of({ docs, heard: [first, from(40, -MIN, { back: true, pick: undefined })] }, later), "working");
  assert.equal(of({ docs, heard: [first] }, from(44, 50 * MIN)), "working", "open beside it in the doc");
  assert.equal(of({ docs, heard: [first], board: [{ number: "45", doc }] }, from(45, 50 * MIN)), "working");
  assert.equal(of({ docs: undefined, heard: [first] }, later), "working");
  assert.equal(of({ docs, heard: undefined }, later), "working");
});

test("a request HQ has isn't begun by HQ's own report", () => {
  const { picks } = picksNow(
    [pick(41, { by: "hq" })],
    { from: AT - MIN, its: {} },
    {
      asks: [ask("working", { by: "hq" })],
      runOf: () => idle,
      reported: new Map([["hq", AT + MIN]]),
      inSight: () => false,
      now: AT + HOUR,
    },
  );
  assert.equal(workSays(picks[0], "HQ"), "Not started yet");
});

test("a pick with more than one request goes by the one that's worked on, then by one still to do", () => {
  const questions = ["393"],
    over = ask("live", { questions, number: 3, at: AT + 9 * MIN }),
    hqs = ask("working", { questions, number: 1, by: "hq", at: AT + 8 * MIN }),
    its = ask("working", { questions, number: 2, by: "linux", at: AT + 2 * MIN }),
    byOf = (asks, isOn) => standsAt(pick(393), { asks, isOn, now: AT + HOUR }).by;
  assert.equal(
    byOf([over, hqs, its], ({ by }) => by === "linux"),
    "linux",
  );
  assert.equal(byOf([over, hqs, its]), "hq", "the newest of two nobody is on");
  assert.equal(standsAt(pick(393), { asks: [over, its], now: AT + HOUR }).state, "working");
  assert.equal(standsAt(pick(393), { asks: [over], now: AT + HOUR }).state, "done");
  // Numbers are used again: an old one that never began is about another question with that number.
  const old = [ask("next", { questions, at: AT - HOUR }), ask("needs-you", { questions, at: AT - 200 * HOUR })];
  assert.equal(standsAt(pick(393), { asks: [over, ...old], run: busy, now: AT + HOUR }).state, "done");
});

// It's asked each second for each pick, and went through all 817 requests of a week twice each time: 16ms a second, all day (2026-12-25).
test("a pick looks for its requests once, however often it's asked, and again with a new list", () => {
  let looks = 0;
  const seen = (one) =>
      Object.defineProperty({ ...one }, "questions", {
        enumerable: true,
        get() {
          looks++;
          return one.questions;
        },
      }),
    asks = [
      seen(ask("working")),
      seen(ask("next", { number: 2, questions: ["7"] })),
      seen(ask("live", { questions: [] })),
    ],
    see = look([pick(41), pick(7)]);
  see(0, { asks });
  const first = looks;
  assert.ok(first > 0);
  const said = see(S, { asks });
  assert.equal(looks, first);
  assert.deepEqual(see(2 * S, { asks: [...asks] }), said);
  assert.ok(looks > first, "a new list is looked through");
  assert.notDeepEqual(see(3 * S, { asks: [ask("live"), asks[1]] }), said, "and what it says counts at once");
});

// Four picks as they stood in the log on 12/26, when all four were said to wait their turn, and two were over.
const pushed = (at, more, rest = {}) => ({
  push: "passed",
  branch: "main",
  at,
  commits: [{ sha: "0cb9365", title: "feat(home): a Today heading over the side column", more }],
  ...rest,
});
test("a pick that's over leaves the line of those that wait, whatever its request's mark says", () => {
  const of = (id, state, more, rest = {}) => ({
      ...ask(state, { at: AT + 2 * MIN, more, questions: undefined, came: [id], ...rest }),
    }),
    chosen = (id) => pick(id, { pick: "a", by: "hq" }),
    asks = [
      of("456", "needs-you", "Pick the corner in question 456", { at: AT - HOUR, questions: ["456"], came: undefined }),
      of("442", "working", "The drive is empty and ready. Next you copy your clips onto it, then plug it back in here"),
      of("407", "next", "One style, the floating one. The switch goes once the open work is in"),
      of("393", "working", "Docs from Linux aren't live: a check found a gap. That's being fixed first"),
    ],
    named = namedIn([
      pushed(AT + HOUR, "The link stays alone in a narrow window. Tommy picked 456a over a link alone"),
    ]),
    picks = ["456", "442", "407", "393"].map(chosen),
    see = (more) =>
      picksNow(
        picks,
        { from: AT - MIN, its: {} },
        { asks, runOf: () => null, inSight: () => false, now: AT + 2 * HOUR, named, ...more },
      ).picks,
    says = Object.fromEntries(see().map((one) => [one.one.id, [one.state, workSays(one)]]));
  assert.deepEqual(says, {
    456: ["done", "Its session has finished"],
    442: ["done", "The drive is empty and ready."],
    407: ["sent", "Parked. The switch goes once the open work is in"],
    393: ["working", "Docs from Linux aren't live: a check found a gap."],
  });
  assert.equal(see().filter(({ state }) => state !== "done").length, 2, "two are really left");
  // Some go out in steps, so a session that's still on it wins.
  const still = standsAt(chosen("456"), {
    asks: [of("456", "working", "Half of it is live")],
    isOn: () => true,
    named,
    now: AT + 2 * HOUR,
  });
  assert.equal(still.state, "working");
  const owed = [of("442", "working", "Next you'll get two drawings to pick from")];
  assert.equal(
    standsAt(chosen("442"), { asks: owed, now: AT + 2 * HOUR }).state,
    "working",
    "its session still owes that",
  );
  const dated = [of("407", "next", "The plan is in its doc. It starts on 1/20.")];
  assert.equal(standsAt(chosen("407"), { asks: dated, now: AT + 2 * HOUR }).says, "Parked. It starts on 1/20.");
  const plain = standsAt(chosen("407"), { asks: [of("407", "next", "")], now: AT + 2 * HOUR });
  assert.equal(workSays({ ...plain, isSent: false }), "Not started yet", "no reason, no guess");
});

const afterPushes = (id, ...pushes) => {
  const lines = linesIn(
    pushes.map((line) => JSON.stringify({ id: "push-0cb9365", repo: "app", ...line, at: new Date(line.at) })),
  );
  return standsAt(pick(id, { pick: "a", by: "hq" }), {
    asks: [ask("next", { questions: [id] })],
    named: namedIn(lines),
    now: AT + HOUR,
  }).state;
};

test("a request marked next after a push keeps the pick open until a later push", () => {
  const one = pick("456", { pick: "a", by: "hq" }),
    asks = [ask("next", { questions: ["456"], at: AT + 2 * MIN })],
    state = (...lines) => standsAt(one, { asks, named: namedIn(lines), now: AT + HOUR }).state;
  for (const more of ["the rest of 456a comes next", "First part of 456a"]) {
    const partial = pushed(AT + MIN, more);
    assert.equal(state(partial), "sent");
    assert.equal(state(partial, pushed(AT + 3 * MIN, "Finished 456a")), "done");
  }
});

for (const seconds of [10, 21]) {
  test(`a pick seen for ${seconds}s after a partial push gets its full time again after the last push`, () => {
    const see = look([pick(456, { pick: "a", by: "hq" })]),
      partial = pushed(AT + MIN, "First part of 456a"),
      named = namedIn([partial]),
      next = (at) => [ask("next", { questions: ["456"], at: AT + at })],
      asks = next(2 * MIN),
      last = namedIn([partial, pushed(AT + 3 * MIN, "Finished 456a")]);
    assert.deepEqual(see(MIN, { named, seen: true, pointed: true }), { 456: "done" });
    assert.deepEqual(see(MIN + seconds * S, { named }), seconds > 20 ? {} : { 456: "done" });
    if (seconds > 20) assert.deepEqual(see(MIN + 22 * S, { named, asks: next(MIN) }), {}, "no newer request");
    assert.deepEqual(see(2 * MIN, { named, asks }), { 456: "sent" });
    const finished = { named: last, asks, place: "chat", seen: true };
    assert.deepEqual(see(3 * MIN, finished), { 456: "done" });
    assert.deepEqual(see(4 * MIN, { ...finished, pointed: true }), { 456: "done" });
    assert.deepEqual(see(4 * MIN + 19 * S, finished), { 456: "done" });
    assert.deepEqual(see(4 * MIN + 20 * S, finished), {});
    assert.deepEqual(see(4 * MIN + 21 * S, finished), {}, "the same request can't bring it back twice");
  });
}

test("a GitHub pass alone doesn't finish a pick whose deployment failed", () => {
  const run = "https://github.com/me/app/actions/runs/7",
    deploy = "https://deploy.test/build/1",
    passed = pushed(AT + MIN, "picked 456a", { links: [run] }),
    failed = { ...passed, at: AT + 2 * MIN, push: "failed", links: [run, deploy] };
  assert.equal(afterPushes("456", passed, failed), "sent");
  assert.equal(afterPushes("456", failed, { ...passed, at: AT + 3 * MIN }), "sent");
  assert.equal(afterPushes("456", failed, { ...passed, repo: "fork" }), "done");
  assert.equal(afterPushes("456", passed, failed, { ...failed, at: AT + 4 * MIN, push: "passed" }), "done");
});

test("a push with no local history finishes the pick in its recorded title", () => {
  const push = pushed(AT + MIN, "", { title: "feat(home): show the heading (456a)", commits: [] });
  assert.equal(afterPushes("456", push), "done");
  assert.equal(afterPushes("731", { ...push, title: "fix: picked 731A", commits: undefined }), "done");
  assert.equal(afterPushes("456", { ...push, title: `Revert "${push.title}"` }), "sent");
  assert.equal(afterPushes("456", { ...push, push: "failed" }), "sent");
});

test("only a push after the pick says it's done, and only by its own number and letter", () => {
  const stands = (line, one = pick("456", { pick: "a", by: "hq" })) =>
    standsAt(one, { named: namedIn([line]), now: AT + HOUR }).state;
  assert.equal(stands(pushed(AT + MIN, "his pick (456a)")), "done");
  assert.equal(stands(pushed(AT - MIN, "his pick (456a)")), "none", "one from before");
  assert.equal(stands(pushed(AT + MIN, "his pick (456b)")), "none", "another letter");
  assert.equal(stands(pushed(AT + MIN, "question 456")), "none", "no letter");
  assert.equal(stands({ ...pushed(AT + MIN, "his pick (456a)"), push: undefined }), "none", "not on main");
  assert.equal(stands({ ...pushed(AT + MIN, "his pick (456a)"), push: "failed" }), "none", "its checks failed");
  const back = pushed(AT + MIN, "", { commits: [{ title: 'Revert "feat(home): his pick (456a)"' }] });
  assert.equal(stands(back), "none", "taken back");
  assert.equal(
    stands(pushed(AT + MIN, "9a"), pick("9", { pick: "a", by: "hq" })),
    "none",
    "a doc's own number can be any doc's",
  );
});
