// When Herdr may say you can go: each case that would make it wrong takes it away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, text, theme } from "../test/fake-host.mjs";

const { leaveOf, leavePx, leaveWords, readFact } = await loadMod("../shared/leave.js");
const NOW = 1_800_000_000_000,
  S = NOW / 1000,
  claude = { name: "Claude Code", key: "claude", agent: true };
const agent = (address, more = {}) => ({
  address,
  name: address,
  state: "live",
  status: "working",
  turn: 0,
  program: claude,
  parent: "hq",
  labels: {},
  ...more,
});
const hq = (more = {}) => agent("hq", { parent: null, status: "done", turn: 9, labels: { "tc.agent": "hq" }, ...more });
const fact = (more = {}) => ({ at: S - 30, hq: "hq", after: null, busy: { nav: 0, menu: 2 }, sleeps: true, ...more });
const team = () => [hq(), agent("nav"), agent("menu", { turn: 2 })];
const can = (all = team(), said = {}, marks = {}) =>
  leaveOf({ fact: fact(), clear: true, stops: [], ...said }, all, marks, NOW);

const note = {
  at: S - 300,
  until: S + 1500,
  address: "nav",
  what: "quick reactions in Docs",
  when: "in half an hour or so",
  why: "Review is next.",
};
const noted = (more = {}) => readFact(JSON.stringify(fact({ next: { ...note, ...more } })));
test("the time alone goes away at HQ's cutoff, or without one", async (t) => {
  for (const until of [undefined, null, S - 1, S]) {
    const words = leaveWords(can(team(), { fact: noted({ until, when: "in ten minutes" }) }));
    assert.equal(words.rest, "Next to see: quick reactions in Docs.");
    assert.doesNotMatch(words.tip, /ten minutes/);
  }
  const { LEAVE, leaveFor, leaveChanged } = await loadMod("../shared/leave.js");
  const owner = {};
  let now = NOW;
  t.mock.method(Date, "now", () => now);
  host.reset({ terminals: team(), shared: { [LEAVE]: { fact: noted({ until: S + 1 }), clear: true } } });
  assert.match(leaveWords(leaveFor(owner)).rest, /half an hour/);
  now += 1000;
  assert.ok(leaveChanged(owner));
  assert.doesNotMatch(leaveWords(leaveFor(owner)).rest, /half an hour/);
  assert.equal(leaveChanged(owner), false);
});

test("a precise clock time or an oversized note never reaches the tooltip", () => {
  for (const more of [{ why: "a".repeat(500) }, { when: "at 3pm" }, { when: "at 3 PM" }])
    assert.deepEqual(can(team(), { fact: noted(more) }), can());
});

test("a narrow row keeps the original reason when HQ's note doesn't fit", () => {
  const room = leavePx({ lead: "You can go.", rest: "2 agents finish alone." }, 13);
  const short = leaveWords(can(team(), { fact: noted() }), room, 13);
  assert.equal(short.rest, "2 agents finish alone.");
  assert.match(short.tip, /quick reactions/);
});
test("the displayed advice expires with the wait even with no new note or minute change", async (t) => {
  const { LEAVE, leaveFor, leaveChanged } = await loadMod("../shared/leave.js");
  const owner = {};
  t.mock.method(Date, "now", () => NOW);
  host.reset({ terminals: team(), shared: { [LEAVE]: { fact: fact({ at: S - 300 }), clear: true } } });
  assert.ok(leaveFor(owner)?.go);
  assert.equal(leaveChanged(owner), false);
  Date.now.mock.mockImplementation(() => NOW + 1000);
  assert.ok(leaveChanged(owner));
  assert.equal(leaveFor(owner), null);
  assert.equal(leaveChanged(owner), false);
});

test("HQ's forecast adds detail only while both the session and the leave advice still hold", () => {
  const said = { fact: noted() },
    leave = can(team(), said);
  const words = leaveWords(leave);
  assert.equal(words.rest, "Next to see: quick reactions in Docs, in half an hour or so.");
  assert.match(words.tip, /Review is next\./);
  assert.match(words.tip, /HQ.*5 minutes ago/);
  assert.equal(
    leaveWords(leave, leavePx({ lead: words.lead, rest: "Next to see: quick reactions in Docs." }, 13), 13).rest,
    "Next to see: quick reactions in Docs.",
  );
  assert.equal(leaveWords(leave, 0).rest, "");
  for (const next of [{ at: S - 3601 }, { at: S + 10 }, { address: "gone" }, { when: "at 11:32am" }, { why: null }])
    assert.deepEqual(can(team(), { fact: noted(next) }), can());
  assert.deepEqual(can(team(), said, { nav: "shipped" }), can());
  host.reset({
    shared: {
      "tc.home.work": { agents: [{ address: "nav", state: "working", steps: [{ id: "shipped", at: "done" }] }] },
    },
  });
  assert.deepEqual(can(team(), said), can(), "a worker is still running after the change went live");
  host.reset();
  assert.equal(can(team().slice(1), said), null);
  assert.equal(can([hq({ status: "working" }), ...team().slice(1)], said), null);
  assert.equal(can(team(), { ...said, clear: false }), null);
  const stop = can(team(), { ...said, stops: [{ name: "nav", since: NOW - 420000 }] });
  assert.equal(leaveWords(stop).lead, "Stay a minute.");
  assert.match(leaveWords(stop).rest, /7 minutes/);
});

test("only confirmed autopilot changes the words, and a completed wait says what to see first", async () => {
  const { sayAway } = await loadMod("../shared/tell-outside.js");
  assert.equal(
    leaveWords(can(team(), { away: true })).lead,
    "You can go.",
    "a saved copy of yesterday's mode cannot confirm it",
  );
  sayAway(true);
  const away = can();
  assert.equal(leaveWords(away).lead, "Working without you.");
  assert.equal(leaveWords(away).rest, "Questions wait for you here.");
  const short = leaveWords(away, 90, 13);
  assert.ok(leavePx(short, 13) <= 90);
  assert.match(short.tip, /Working without you\./);
  assert.equal(
    leaveWords(can(team(), { fact: noted({ what: "San Francisco on Home", when: "around noon" }) })).rest,
    "Next to see: San Francisco on Home, around noon.",
  );
  sayAway(false);
  const done = can([hq(), agent("nav", { status: "done" })], { fact: fact({ after: 8, busy: {}, next: note }) });
  assert.equal(leaveWords(done).lead, "All done.");
  assert.equal(leaveWords(done).rest, "See Activity for what changed.");
  assert.doesNotMatch(leaveWords(done).tip ?? "", /quick reactions|Review is next/);
  const listening = can([hq()], { fact: fact({ busy: {} }) });
  assert.notEqual(leaveWords(listening).lead, "All done.", "HQ is still listening");
});

test("HQ turns busy during delivery: both views keep the request and can retry", async () => {
  const { leaveControl, leaveFor, LEAVE } = await loadMod("../shared/leave.js");
  const { div } = await import("gpui-kit");
  const calls = [],
    jobs = [],
    owner = {},
    home = {};
  const cx = { notify() {}, stop_propagation() {}, sleep: async () => {}, spawn: (fn) => jobs.push(fn(cx)) };
  host.reset({
    terminals: team(),
    shared: { [LEAVE]: { fact: fact({ at: Date.now() / 1000 }), clear: true } },
    hc: async (args) => {
      calls.push(args);
      return { code: 0, stdout: "" };
    },
  });
  const draw = (view) => {
    const leave = leaveFor(view);
    if (!leave) return div();
    const can = leaveWords(leave);
    return leaveControl(theme(), "pilot", can, div().id("pilot").child(can.lead).child(can.rest), view);
  };
  find(draw(owner), "pilot-menu").handlers.on_open_change(true, cx);
  find(draw(owner), "pilot-send").handlers.on_click({}, cx);
  host.state.terminals[0].status = "working";
  for (const view of [owner, home]) assert.match(text(draw(view)), /Sending/);
  await Promise.all(jobs);
  for (const view of [owner, home]) assert.match(text(draw(view)), /Not sent/);
  assert.equal(calls.length, 0);
  host.state.terminals[0].status = "done";
  find(draw(home), "pilot-menu").handlers.on_open_change(true, cx);
  find(draw(home), "pilot-send").handlers.on_click({}, cx);
  await Promise.all(jobs);
  assert.equal(calls.length, 1);
  assert.match(text(draw(owner)), /Waiting for HQ/);
  (await loadMod("../shared/tell.js")).tell("tc.leave.request", null);
});

for (const result of ["sent", "yes", "no", "unknown"]) {
  test(`an unconfirmed request can be retried safely after three minutes: ${result}`, async (t) => {
    const { leaveControl, leaveFor, leaveChanged, LEAVE } = await loadMod("../shared/leave.js");
    const { tell } = await loadMod("../shared/tell.js");
    const { div } = await import("gpui-kit");
    let now = NOW,
      calls = 0,
      checks = 0;
    t.mock.method(Date, "now", () => now);
    t.after(() => tell("tc.leave.request", null));
    host.reset({
      terminals: team(),
      shared: { [LEAVE]: { fact: fact(), clear: true } },
      arrived(address, since, words) {
        checks++;
        assert.deepEqual([address, Number(since), words], ["hq", NOW, "Work without me until I'm back."]);
        return result;
      },
      hc: async () => {
        calls++;
        return { code: 0, stdout: "" };
      },
    });
    const jobs = [],
      cx = { notify() {}, stop_propagation() {}, sleep: async () => {}, spawn: (fn) => jobs.push(fn) };
    const draw = (owner) => leaveControl(theme(), "retry", leaveWords(leaveFor(owner)), div().id("retry"), owner);
    const press = (owner) => find(draw(owner), "retry-send").handlers.on_click({}, cx);
    press({ leaveOpen: "hq" });
    const first = jobs.shift();
    if (result === "sent") await first(cx);
    // Otherwise the panel vanished before it could report back.
    const owner = { leaveOpen: "hq" };
    assert.match(text(draw(owner)), /Sending|Waiting/);
    now += 181000;
    assert.ok(leaveChanged(owner));
    assert.match(text(draw(owner)), /again|check/i);
    press(owner);
    await jobs.shift()(cx);
    assert.equal(checks, result === "sent" ? 0 : 1);
    assert.equal(calls, result === "sent" ? 2 : result === "no" ? 1 : 0);
    assert.match(text(draw(owner)), result === "unknown" ? /couldn't tell|couldn't check/i : /Waiting for HQ/);
  });
}

test("a request that failed or was never confirmed goes after an hour, and a press then still checks the one before", async (t) => {
  const { leaveControl, leaveFor, leaveChanged, LEAVE } = await loadMod("../shared/leave.js");
  const { tell } = await loadMod("../shared/tell.js");
  const { div } = await import("gpui-kit");
  let now = NOW,
    checks = 0;
  t.mock.method(Date, "now", () => now);
  t.after(() => tell("tc.leave.request", null));
  const advice = () => ({ [LEAVE]: { fact: fact({ at: now / 1000 - 30 }), clear: true } });
  host.reset({
    terminals: team(),
    shared: advice(),
    arrived: () => (checks++, "unknown"),
    hc: async () => ({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }),
  });
  const jobs = [],
    cx = { notify() {}, stop_propagation() {}, sleep: async () => {}, spawn: (fn) => jobs.push(fn) },
    owner = { leaveOpen: "hq" },
    draw = () => leaveControl(theme(), "late", leaveWords(leaveFor(owner)), div().id("late"), owner),
    press = () => find(draw(), "late-send").handlers.on_click({}, cx),
    later = (ms) => {
      now += ms;
      host.state.shared[LEAVE] = advice()[LEAVE];
    };
  press();
  await jobs.shift()(cx);
  assert.equal(leaveWords(leaveFor(owner)).lead, "Not sent.");
  later(59 * 60_000);
  assert.equal(leaveWords(leaveFor(owner)).lead, "Not sent.", "still there if you come back to it");
  now += 60_000;
  assert.ok(leaveChanged(owner), "and it's drawn again by itself");
  later(0);
  assert.ok(leaveFor(owner).go);
  assert.doesNotMatch(text(draw()), /Couldn't send/);
  press(); // The panel goes before this one could say how it went.
  jobs.shift();
  later(61 * 60_000);
  assert.ok(leaveFor(owner).go);
  press();
  await jobs.shift()(cx);
  assert.equal(checks, 1, "so HQ never gets it twice");
  assert.equal(leaveWords(leaveFor(owner)).lead, "Unconfirmed.");
});

test("the card sends once to local HQ, waits for its file, and reports a failed send", async () => {
  const { leaveControl } = await loadMod("../shared/leave.js");
  const calls = [],
    jobs = [],
    cx = {
      notify() {},
      stop_propagation() {},
      sleep: async () => {},
      spawn(fn) {
        jobs.push(fn(cx));
      },
    };
  host.reset({
    terminals: team(),
    shared: { "tc.side.leave": { fact: fact({ at: Date.now() / 1000 }), clear: true, stops: [] } },
    hc: async (args) => {
      calls.push(args);
      return { code: calls.length === 1 ? 1 : 0, stdout: "", stderr: '{"error":{"kind":"blocked"}}' };
    },
  });
  const { div } = await import("gpui-kit");
  const t = theme(),
    owner = {},
    draw = () => leaveControl(t, "test", leaveWords(can()), div().id("test").child("You can go."), owner);
  find(draw(), "test").handlers.on_key_down({ key: "enter" }, cx);
  assert.ok(find(draw(), "test-send"));
  find(draw(), "test").handlers.on_key_down({ key: "escape" }, cx);
  assert.equal(owner.leaveOpen, null);
  find(draw(), "test-menu").handlers.on_open_change(true, cx);
  assert.deepEqual(calls, []);
  const old = find(draw(), "test-send");
  host.state.shared["tc.side.leave"].clear = false;
  old.handlers.on_click({}, cx);
  await Promise.all(jobs);
  assert.deepEqual(calls, [], "a question arrived before the press");
  assert.match(text(draw()), /Couldn't send to HQ/, "the advice lapsed under the press");
  host.state.shared["tc.side.leave"].clear = true;
  const press = async () => {
    const button = find(draw(), "test-send");
    button.handlers.on_click({}, cx);
    button.handlers.on_click({}, cx);
    await Promise.all(jobs);
  };
  find(draw(), "test-send").handlers.on_key_down({ key: "space" }, cx);
  await Promise.all(jobs);
  assert.match(text(draw()), /Couldn't send to HQ/);
  await press();
  assert.match(text(draw()), /Waiting for HQ/);
  assert.doesNotMatch(text(draw()), /I'm back/);
  const { sayAway } = await loadMod("../shared/tell-outside.js");
  sayAway(true);
  assert.match(text(draw()), /I'm back/);
  sayAway(false);
  assert.doesNotMatch(text(draw()), /Waiting for HQ/, "a return from chat clears the last request too");
  sayAway(true);
  await press();
  sayAway(false);
  assert.match(text(draw()), /Work without me/);
  assert.deepEqual(
    calls,
    ["Work without me until I'm back.", "Work without me until I'm back.", "I'm back."].map((words) => [
      "send",
      "hq",
      words,
    ]),
  );
  await press();
  sayAway(true);
  assert.doesNotMatch(text(draw()), /Waiting for HQ/, "the last time away cannot keep this one waiting");
  const button = find(draw(), "test-send");
  host.state.terminals = [hq({ address: "other" })];
  button.handlers.on_click({}, cx);
  await Promise.all(jobs);
  assert.equal(calls.length, 4, "a different HQ doesn't get the press");
  sayAway(false);
});

test("you can go while HQ listens for exactly the sessions at work", () => {
  assert.deepEqual(can(), { go: true, names: ["Nav", "Menu"], sleeps: true });
  const other = team();
  other[0].labels["tc.account"] = "claude2";
  other[1].labels.limits = `5h:100:${S + 900}`;
  assert.equal(can(other), null, "a busy session on the other account can still be cut off");
  const resting = agent("resting", {
    status: "idle",
    turn: 1,
    labels: { limits: other[1].labels.limits, "herdr.seen": "1" },
  });
  assert.equal(can([other[0], ...team().slice(1), resting])?.go, true, "the other account's resting session can wait");
  other[1].labels["tc.account"] = "claude2";
  assert.equal(can(other), null);
  const shells = hq({
    status: "working",
    report: { app: "claude-code", state: "done" },
    records: { b1: { app: "claude-code", state: "working" } },
  });
  assert.equal(can([shells, ...team().slice(1)])?.go, true, "HQ's own wait isn't HQ at work");
  assert.equal(can([...team(), agent("helper", { parent: "nav" })])?.go, true, "a session's own helper is on its work");
  assert.equal(
    can([...team(), agent("old", { status: "done", turn: 3 })])?.go,
    true,
    "one of HQ's that ended was told to HQ",
  );
  assert.equal(can([...team(), agent("server", { status: null, program: { agent: false } })])?.go, true);
});

test("anything it can't vouch for takes it away", () => {
  const [lead, nav, menu] = team(),
    out = (more) => agent("mine", { parent: null, ...more });
  const gone = {
    "no HQ": [nav, menu],
    "two HQs": [lead, hq({ address: "hq2", labels: { "tc.agent": "hq", "herdr.seen": "9" } }), nav, menu],
    "HQ at work": [hq({ status: "working" }), nav, menu],
    "HQ blocked": [hq({ status: "blocked" }), nav, menu],
    "HQ at its usage limit": [
      hq({
        status: "error",
        report: { state: "error", msg: "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)" },
      }),
      nav,
      menu,
    ],
    "one blocked": [lead, { ...nav, status: "blocked" }, menu],
    "one failed": [lead, { ...nav, status: "error" }, menu],
    "one ended": [lead, { ...nav, status: "done", turn: 1 }, menu],
    "one that went quiet with no turn ended": [lead, { ...nav, status: "idle" }, menu],
    "one closed": [lead, menu],
    "one on a later turn": [lead, nav, { ...menu, turn: 3 }],
    "one started since": [lead, nav, menu, agent("new")],
    "one of yours at work": [lead, nav, menu, out()],
    "one of yours that ended unread": [
      lead,
      nav,
      menu,
      out({ status: "done", turn: 2, labels: { "herdr.seen": "1" } }),
    ],
    "one of yours in OpenCode that ended unread": [
      lead,
      nav,
      menu,
      out({ status: "idle", turn: 3, labels: { "herdr.seen": "1" } }),
    ],
    "one of yours only just started": [lead, nav, menu, out({ status: null })],
    "one that ended its turn with a server left running": [
      lead,
      {
        ...nav,
        report: { app: "claude-code", state: "done" },
        records: { b1: { app: "claude-code", state: "working" } },
      },
      menu,
    ],
    "a helper blocked": [lead, nav, menu, agent("helper", { parent: "nav", status: "blocked" })],
    "a plan about to run out": [lead, { ...nav, labels: { limits: `5h:12: 7d:99:${S + 900}` } }, menu],
  };
  for (const [why, all] of Object.entries(gone)) assert.equal(can(all), null, why);
  assert.equal(
    can([lead, nav, menu, out({ status: "done", turn: 2, labels: { "herdr.seen": "2" } })])?.go,
    true,
    "one you've read is fine",
  );
  assert.equal(
    can([lead, { ...nav, labels: { limits: `7d:99:${S - 1}` } }, menu])?.go,
    true,
    "a limit that has reset is no limit",
  );
  assert.equal(can(team(), { clear: false }), null, "something waits for you");
  assert.equal(can(team(), {}, { nav: "wrong" }), null, "its work went wrong");
  assert.equal(leaveOf(undefined, team(), {}, NOW), null);
});

test("an old fact, another HQ's, or one HQ hasn't acted on yet says nothing", () => {
  for (const [why, more] of Object.entries({
    old: { at: S - 301 },
    "from the future": { at: S + 61 },
    "another HQ's": { hq: "t2" },
    "its news not read yet": { after: 9 },
  }))
    assert.equal(can(team(), { fact: fact(more) }), null, why);
  assert.equal(can(team(), { fact: null }), null);
  assert.equal(can(team(), { fact: fact({ after: 8 }) })?.go, true, "HQ's turn after it is over");
  const idle = { busy: {}, after: 8 };
  assert.deepEqual(
    can([hq()], { fact: fact({ ...idle, at: S - 6 * 3600 }) }),
    { go: true, names: [], sleeps: true },
    "with nothing at work it holds for hours",
  );
  assert.equal(can([hq()], { fact: fact({ ...idle, at: S - 13 * 3600 }) }), null);
  assert.equal(
    can([hq()], { fact: fact({ busy: {}, at: S - 600 }) }),
    null,
    "a wait that stopped without ending vouches for nothing",
  );
  assert.equal(can(team(), { fact: fact({ sleeps: "early" }) }), null, "it can sleep in the middle of the work");
  assert.equal(
    can([hq()], { fact: fact({ ...idle, sleeps: "early" }) })?.sleeps,
    true,
    "with nothing at work any sleep is fine",
  );
  for (const text of [null, "", "{", "null", '{"at":1}', '{"at":"1","hq":"hq","busy":{}}'])
    assert.equal(readFact(text), null, String(text));
  assert.deepEqual(readFact('{"at":5,"hq":"hq","busy":{"nav":0}}'), {
    at: 5,
    hq: "hq",
    after: null,
    busy: { nav: 0 },
    sleeps: null,
  });
});

test("who stops comes before anything else, with the question's number when it's one", () => {
  const stay = (...stops) => can(team(), { clear: false, fact: null, stops });
  assert.deepEqual(stay({ name: "nav", number: "7" }), { go: false, names: ["Nav"], number: "7" });
  assert.deepEqual(stay({ name: "nav", number: "7" }, { name: "menu", number: null }), {
    go: false,
    names: ["Nav", "Menu"],
    number: null,
  });
});

test("it says the most that fits whole, and the rest is on hover", () => {
  host.reset({ window: { platform: "windows" } });
  const go = (names, sleeps = true) => ({ go: true, names, sleeps }),
    says = (leave, room, reviews) => {
      const { lead, rest } = leaveWords(leave, room, 13, reviews);
      return `${lead} ${rest}`.trim();
    };
  assert.equal(says(go(["nav", "menu"])), "You can go. 2 agents finish alone, then this PC sleeps.");
  assert.equal(says(go(["nav"], false)), "You can go. nav finishes alone, and this PC stays on.");
  assert.equal(says(go([])), "All done. See Activity for what changed.");
  assert.equal(says(go(["nav", "menu"], null), Infinity, 3), "You can go. 2 agents finish alone. 3 to review.");
  assert.equal(says({ go: false, names: ["nav"], number: "7" }), "Stay a minute. nav is stuck until you answer 7.");
  assert.equal(
    says({ go: false, names: ["nav", "menu", "docs"], number: null }),
    "Stay a minute. nav and 2 more are stuck until you answer.",
  );
  // A narrow sidebar said only "Stay a minute.", and not why.
  const stuck = { go: false, names: ["nav", "menu", "docs"], number: null };
  assert.equal(says(stuck, 170), "Stay a minute. 3 are stuck.");
  assert.equal(leaveWords(stuck, 170, 13).why, false, "Home has a line under its headline for all of it");
  assert.equal(
    says({ go: false, names: ["a-worker-with-a-long-name"], number: null }, 160),
    "Stay a minute. 1 is stuck.",
  );
  for (const leave of [
    go(["nav", "menu"]),
    go(["a-worker-with-a-rather-long-name"]),
    { go: false, names: ["a-worker-with-a-rather-long-name", "menu", "docs"], number: null },
  ]) {
    for (let room = 90; room < 700; room += 7) {
      const said = leaveWords(leave, room, 13),
        least = leaveWords(leave, 0, 13);
      assert.ok(leavePx(said, 13) <= room || said.rest === least.rest, `${room}: ${said.rest}`);
    }
    assert.ok(leaveWords(leave, 0, 13).tip.includes(leave.names.at(-1)), "names it had no room for are on hover");
  }
});

test("the card's button stays where it was pressed, however little the card has to say", async () => {
  const { leaveCard } = await loadMod("../shared/leave.js"),
    tall = (away, request) => {
      const says = find(
        leaveCard(theme(), "pilot", away, request, () => {}),
        "pilot-says",
      );
      return says.calls.find(([name]) => name === "min_h")?.[1][0];
    };
  assert.ok(tall(false, null) > 0);
  assert.equal(tall(false, { busy: true }), tall(false, null));
  assert.equal(tall(true, null), tall(false, null));
  assert.match(text(leaveCard(theme(), "pilot", true, null, () => {})), /HQ keeps working/, "on, it says that it is");
});
