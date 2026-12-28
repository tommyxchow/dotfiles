// When Herdr may say you can go: each case that would make it wrong takes it away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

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
  assert.equal(says(go([])), "You can go. No agent is working, and this PC sleeps by itself.");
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
