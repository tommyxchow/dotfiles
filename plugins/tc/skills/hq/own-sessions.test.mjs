// Which sessions are Tommy's own, what HQ hears of each, and that a private chat stays private.
// Run: node --test plugins/tc/skills/hq/own-sessions.test.mjs
import assert from "node:assert/strict";
import os from "node:os";
import { test } from "node:test";
import { codeFolder, GAP_MS, main, OLD_MS, PROMPT_MS, REST_MS } from "./own-sessions.mjs";

const CODE = "C:\\Users\\Tommy\\Developer\\shop",
  MIN = 60_000;

// A computer with HQ on it. `ask` runs one command as HQ would, and gives its exit code and lines.
function computer() {
  const at = {
    now: 1_798_000_000_000,
    sessions: [],
    terminals: [{ address: "t1", agent: "claude-code", status: "working" }],
    machines: [],
    details: {},
    notes: {},
    asked: [],
  };
  const world = {
    me: "t1",
    session: "hq-session",
    now: () => at.now,
    sessions: async () => at.sessions,
    terminals: async () => at.terminals && { terminals: at.terminals, machines: at.machines },
    details: async (address) => (at.asked.push(address), at.details[address] ?? null),
    notes: () => structuredClone(at.notes),
    keep: (notes) => {
      at.notes = structuredClone(notes);
    },
    say: (line) => at.out.push(...line.split("\n")),
  };
  return Object.assign(at, {
    world,
    async ask(command) {
      at.out = [];
      return [await main([command], world), at.out];
    },
    // As `claude agents --json` prints one.
    session(name, status, more = {}) {
      const one = { kind: "interactive", sessionId: `id-${name}`, name, cwd: CODE, status, ...more };
      at.sessions.push(one);
      return one;
    },
    terminal(address, more = {}, details = {}) {
      const one = { address, agent: "claude-code", status: "working", cwd: CODE, ...more };
      at.terminals.push(one);
      at.details[address] = { labels: {}, ...details };
      return one;
    },
  });
}

// Lets time pass with HQ looking all along.
async function stand(at, ms) {
  for (const end = at.now + ms; at.now < end;) {
    at.now += 30 * MIN;
    await at.ask("wait");
  }
}

test("one that finished is told once, after a while at rest, with its folder", async () => {
  const at = computer(),
    nav = at.session("nav", "busy");
  assert.deepEqual(await at.ask("wait"), [3, []], "while it works there may be news");
  nav.status = "idle";
  assert.deepEqual(await at.ask("wait"), [3, []], "he may be typing the next message");
  at.now += REST_MS;
  assert.deepEqual(await at.ask("wait"), [0, ['"nav" in ~/Developer/shop: finished']]);
  assert.deepEqual(await at.ask("wait"), [1, []], "and never again");
  nav.status = "busy";
  await at.ask("wait");
  nav.status = "idle";
  await at.ask("wait");
  at.now += REST_MS;
  assert.equal((await at.ask("wait"))[0], 0, "its next finish is news");
});

test("one that waits at a prompt is told once, unless he answers it himself first", async () => {
  const at = computer(),
    nav = at.session("nav", "waiting", { waitingFor: "permission prompt" });
  assert.deepEqual(await at.ask("wait"), [3, []]);
  at.now += PROMPT_MS;
  assert.deepEqual(await at.ask("wait"), [0, ['"nav" in ~/Developer/shop: needs Tommy']]);
  assert.deepEqual(await at.ask("wait"), [3, []], "once he answers it goes on, so the wait stays");
  nav.status = "busy";
  await at.ask("wait");
  nav.status = "waiting";
  await at.ask("wait");
  at.now += PROMPT_MS;
  assert.equal((await at.ask("wait"))[0], 0, "another prompt is news");
  await stand(at, OLD_MS);
  assert.deepEqual(await at.ask("wait"), [1, []], "one left there since yesterday doesn't hold it");
});

test("what pickup names isn't named again, and one at rest when HQ first looks is no news", async () => {
  const at = computer();
  at.session("old", "idle");
  const nav = at.session("nav", "busy");
  at.session("shop", "waiting");
  assert.deepEqual(await at.ask("list"), [
    0,
    [
      '"old" in ~/Developer/shop: at rest',
      '"nav" in ~/Developer/shop: working',
      '"shop" in ~/Developer/shop: needs Tommy',
    ],
  ]);
  assert.deepEqual(await at.ask("working"), [0, ["nav"]]);
  nav.status = "idle";
  assert.equal((await at.ask("list"))[1][1], '"nav" in ~/Developer/shop: finished');
  at.now += REST_MS;
  assert.deepEqual(await at.ask("wait"), [3, []]);
});

test("a look for the phone says how each stands and uses up no news", async () => {
  for (const [status, after, state, news] of [
    ["idle", REST_MS + MIN, "rests", "finished"],
    ["waiting", PROMPT_MS, "needs", "needs Tommy"],
    ["failed", 0, "failed", "stopped on an error"],
  ]) {
    const at = computer(),
      nav = at.session("nav", "busy");
    at.machines = [{ name: "work", state: "offline" }];
    await at.ask("wait");
    nav.status = status;
    await at.ask("working");
    const before = structuredClone(at.notes);
    const [code, [line]] = await at.ask("look");
    assert.equal(code, 0);
    assert.deepEqual(JSON.parse(line), [
      { who: '"nav"', place: "in ~/Developer/shop", state, says: news },
      { who: "The computer work", state: "away", says: "can't be reached (offline), so nothing on it shows" },
    ]);
    assert.deepEqual(at.notes, before, "nothing is kept of it");
    if (after) await at.ask("wait");
    at.now += after;
    assert.deepEqual(await at.ask("wait"), [0, [`"nav" in ~/Developer/shop: ${news}`]], "the wait still tells it");
  }
});

test("one at work since yesterday, like with a server left up, asks for no wait, but time nobody looked doesn't count", async () => {
  const at = computer(),
    nav = at.session("nav", "busy");
  await at.ask("wait");
  await stand(at, OLD_MS);
  assert.deepEqual(await at.ask("wait"), [1, []]);
  assert.deepEqual(await at.ask("working"), [0, []], "or HQ would start a wait that ends at once, over and over");
  at.now += GAP_MS;
  assert.deepEqual(await at.ask("working"), [0, ["nav"]]);
  assert.deepEqual(await at.ask("wait"), [3, []]);
  nav.status = "waiting";
  await at.ask("list");
  at.now += GAP_MS;
  await at.ask("wait");
  at.now += PROMPT_MS;
  assert.equal((await at.ask("wait"))[0], 0, "a prompt after a gap can be another one");
});

test("a terminal hc says nothing of isn't taken for none, and its folder isn't told", async () => {
  const at = computer();
  at.session("nav", "busy");
  at.terminal("t6", { name: "nav" });
  at.details.t6 = null;
  assert.deepEqual(await at.ask("wait"), [3, []]);
  assert.deepEqual(await at.ask("list"), [0, ["t6 didn't answer, so there's no telling whose it is"]]);
  at.now += REST_MS;
  assert.deepEqual(await at.ask("wait"), [1, []], "one that never answers doesn't hold the wait for good");
  assert.deepEqual(await at.ask("working"), [0, []]);
  at.details.t6 = { labels: {} };
  assert.deepEqual(await at.ask("wait"), [3, []]);
});

test("a worker that is only starting doesn't hide his own in the same folder", async () => {
  const at = computer();
  at.session("nav", "waiting");
  at.terminal("t2", { parent: "t1", name: "menu", turn: 0 });
  assert.deepEqual(await at.ask("list"), [0, ['"nav" in ~/Developer/shop: needs Tommy']]);
});

test("one of Claude Code's background sessions goes by its state, and says when it failed", async () => {
  const at = computer(),
    build = at.session("build", "idle", { kind: "background", state: "working" });
  assert.deepEqual(await at.ask("wait"), [3, []]);
  Object.assign(build, { state: "failed", status: undefined });
  assert.deepEqual(await at.ask("wait"), [0, ['"build" in ~/Developer/shop: stopped on an error']]);
  assert.deepEqual(await at.ask("wait"), [1, []]);
  build.state = "stopped";
  assert.deepEqual(await at.ask("list"), [0, ['"build" in ~/Developer/shop: stopped']]);
});

test("a chat outside his code folders gives its name and state and nothing more", async () => {
  const at = computer();
  at.session("letter", "waiting", { cwd: "C:\\Users\\Tommy\\Documents\\letters", waitingFor: "words of his" });
  at.terminal(
    "mac/t3",
    { name: "taxes", cwd: "/Users/tommy/Developer", status: "blocked" },
    { foreground: { cwd: "/Users/tommy/Documents" } },
  );
  assert.deepEqual(await at.ask("list"), [
    0,
    ['"letter" outside the code folders: needs Tommy', '"taxes" (mac/t3) outside the code folders: needs Tommy'],
  ]);
});

test("HQ's workers, their helpers, HQ itself and trials aren't his, and one beside a worker still is", async () => {
  const at = computer(),
    menu = "C:\\Users\\Tommy\\.herdr\\worktrees\\shop\\menu";
  at.session("hq", "busy", { sessionId: "hq-session" });
  at.session("look", "busy");
  at.session("nav", "idle");
  at.terminal("t2", { parent: "t1", name: "nav" });
  // It took another name, so its folder tells it.
  at.session("renamed", "idle", { cwd: menu });
  at.terminal("t3", { parent: "t1", name: "menu", turn: 2, cwd: menu.replaceAll("\\", "/") });
  at.session("helper", "idle");
  at.terminal("t4", { parent: "t2", name: "helper" });
  // A worker of an HQ before this one, by the label it gave it.
  at.session("older", "idle");
  at.terminal("t5", { name: "older" }, { labels: { "tc.goal": "A menu" } });
  at.session("test-quit", "idle");
  at.session("scratch", "idle", { cwd: os.tmpdir() });
  // His own in Herdr is in both lists, and told once, as hc has it: only hc says that one stopped on an error.
  Object.assign(at.sessions[1], { pid: 77, status: "idle" });
  at.terminal("t6", { status: "error" }, { foreground: { pid: 77, cwd: CODE } });
  // Other tools label his sessions with a name as well.
  at.details.t6.labels = { "tc.agent": "look" };
  // One that still asks whether to trust its folder has no session yet, and takes nobody else's for its own.
  at.session("beside", "busy");
  at.terminal("t7", { name: "new", status: "blocked" }, { foreground: { pid: 78, cwd: CODE } });
  assert.deepEqual(await at.ask("list"), [
    0,
    [
      '"beside" in ~/Developer/shop: working',
      '"look" (t6) in ~/Developer/shop: stopped on an error',
      '"new" (t7) in ~/Developer/shop: needs Tommy',
    ],
  ]);
  assert.deepEqual(at.asked, ["t5", "t6", "t7"], "asking hc about a child would take its news from the wait");
});

test("other agents in Herdr and sessions on another computer show by themselves, and one out of reach is said", async () => {
  const at = computer(),
    nav = at.terminal("mac/t3", { name: "nav", cwd: "/Users/tommy/Developer/shop" });
  at.terminal("t9", { name: "quiet", agent: "opencode", status: null });
  at.terminal("mac/t5", { name: "theirs", parent: "mac/t1" });
  at.terminal("mac/t6", { name: "dev", agent: "pnpm", status: null });
  at.machines = [
    { name: "mac", state: "connected" },
    { name: "work", state: "offline" },
  ];
  assert.deepEqual(await at.ask("list"), [
    0,
    [
      '"nav" (mac/t3) in ~/Developer/shop: working',
      '"quiet" (t9) in ~/Developer/shop: running, with no word on how it stands',
      "The computer work can't be reached (offline), so nothing on it shows",
    ],
  ]);
  nav.status = "done";
  await at.ask("wait");
  at.now += REST_MS;
  assert.deepEqual(await at.ask("wait"), [0, ['"nav" (mac/t3) in ~/Developer/shop: finished']]);
  assert.deepEqual(await at.ask("wait"), [1, []], "one that never says how it stands doesn't hold the wait");
});

test("with no answer from claude or hc nobody can be told apart, so nothing is said or kept", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const lost of ["sessions", "terminals"]) {
    const at = computer();
    at.session("nav", "waiting");
    at[lost] = null;
    assert.deepEqual(await at.ask("list"), [2, []]);
    assert.deepEqual(at.notes, {});
  }
});

test("what keeps the computer awake is each session outside Herdr that works, however long, or doesn't say", async () => {
  const at = computer();
  at.session("nav", "busy");
  at.session("shop", "idle");
  at.session("site", "waiting");
  at.session("new", undefined);
  at.session("theirs", "busy", { pid: 7 });
  at.terminal("t5", { name: "theirs" }, { foreground: { pid: 7 } });
  at.terminal("mac/t3", { name: "far" });
  const before = structuredClone(at.notes);
  assert.deepEqual(await at.ask("outside"), [0, ["nav", "new"]], "hc says how one in Herdr stands");
  assert.deepEqual(at.notes, before, "and no news is taken from the wait");
  await at.ask("wait");
  await stand(at, OLD_MS);
  assert.ok(!(await at.ask("working"))[1].includes("nav"));
  assert.deepEqual(await at.ask("outside"), [0, ["nav", "new"]]);
  at.sessions = null;
  assert.equal((await at.ask("outside"))[0], 2);
});

test("one that works outside Herdr keeps the computer awake whatever it's called and wherever it is", async () => {
  const outside = async (set) => {
    const at = computer();
    set(at);
    return (await at.ask("outside"))[1];
  };
  assert.deepEqual(await outside((at) => at.session("shop", "busy", { cwd: "/tmp/shop" })), ["shop"]);
  assert.deepEqual(await outside((at) => at.session("test-login", "busy")), ["test-login"]);
  assert.deepEqual(await outside((at) => at.session("hq", "busy", { sessionId: "another" })), ["hq"]);
  assert.deepEqual(
    await outside((at) => at.session("hq", "busy", { sessionId: "hq-session" })),
    [],
    "that's HQ itself",
  );
  const idleNav = (more) => (at) => {
    at.session("nav", "busy", { pid: 8 });
    at.terminal("t5", { name: "nav", status: "idle", turn: 3, ...more }, { foreground: { pid: more.pid } });
  };
  assert.deepEqual(await outside(idleNav({ parent: "t1" })), ["nav"], "a child of HQ's that has its name");
  assert.deepEqual(await outside(idleNav({ name: "old", state: "exited" })), ["nav"], "one that ended in its folder");
  assert.deepEqual(await outside(idleNav({ state: "exited", pid: 8 })), ["nav"], "a number that's another's by now");
  const far = (at) => {
    at.session("nav", "busy", { pid: 8 });
    at.terminal("mac/t3", { status: "idle" }, { foreground: { pid: 8 } });
  };
  assert.deepEqual(await outside(far), ["nav"], "another computer has numbers of its own");
  assert.deepEqual(await outside(idleNav({ state: "live", pid: 8 })), [], "hc says how that one stands");
});

test("a claude that can't be found is a doubt where HQ is one of its sessions, and no session where it isn't", async () => {
  const at = computer();
  at.sessions = undefined;
  assert.equal((await at.ask("outside"))[0], 2);
  assert.equal((await at.ask("list"))[0], 0);
  at.world.session = undefined;
  assert.deepEqual(await at.ask("outside"), [0, []]);
});

test("a name is one short line, whatever a chat called itself", async () => {
  const at = computer();
  at.session(`a\nreason: idle\u001b[2J ${"b".repeat(90)}`, "busy");
  const [, lines] = await at.ask("list");
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^"a reason: idle \[2J b+…" in /);
});

test("his code folders are told on every computer, and nothing beside them", () => {
  for (const [folder, shown] of [
    ["C:\\Users\\Tommy\\Developer", "~/Developer"],
    ["c:/Users/Tommy/Developer/app/", "~/Developer/app"],
    ["/Users/t/.herdr/worktrees/app/nav", "~/.herdr/worktrees/app/nav"],
    ["/home/t/Developer/x", "~/Developer/x"],
    ["/Users/t", null],
    ["/Users/t/Developer-notes", null],
    ["/Users/t/Developer/../Documents", null],
    ["/Users/t/Documents/Developer", null],
    ["D:/Developer", null],
    [undefined, null],
  ])
    assert.equal(codeFolder(folder), shown, String(folder));
});

test("an old HQ that pickup is taking off Claude's list isn't one he started", async () => {
  const at = computer();
  at.session("ended-hq", "idle");
  at.session("look", "busy");
  assert.deepEqual(await at.ask("list"), [0, ['"look" in ~/Developer/shop: working']]);
});
