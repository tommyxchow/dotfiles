// Drives the tc-context add-on with a stand-in for OpenCode's API, to check that a finished turn
// saves the docs in ~/docs. Run: node --test opencode/tc-context.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nodeAs } from "../herdr-app/test/node-as.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { PATIENCE } from "../herdr-app/test/patience.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const script = path.join(root, "bin", "docs-history.mjs");

// Runs in a process of its own, since the add-on reads the home folder from its environment.
const DRIVE = `
  const { default: plugin } = await import(process.argv[1]);
  const listeners = new Set();
  const stop = plugin.setup({
    ui: { router: { current: () => ({ type: "session", sessionID: "ses_shown" }) } },
    data: { listen: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, session: { get: () => undefined } },
  });
  const [type, sessionID] = process.argv.slice(2);
  for (const fn of listeners) fn({ details: { type, data: { sessionID } } });
  stop();
  if (listeners.size) throw new Error("still listening after dispose");
`;

// hc's stand-in in `programs`, which answers with `named` or, with none, fails as hc does for a terminal it doesn't know. Without it a test asks
// the person's own core, and on Linux asking starts one that stays. On Windows it has to be a program, so it's node, which runs a file
// named for what it's asked, or fails when there's none.
function standInHc(programs, named) {
  fs.mkdirSync(programs, { recursive: true });
  if (process.platform === "win32") nodeAs(path.join(programs, "hc"));
  else
    fs.writeFileSync(path.join(programs, "hc"), `#!/bin/sh\n${named ? `echo '${named}'` : "exit 1"}\n`, {
      mode: 0o755,
    });
  return `${programs}${path.delimiter}${process.env.PATH}`;
}

function turn(t, { type = "session.execution.succeeded", sessionID = "ses_shown", terminal }) {
  const home = tempFolder("tc-context-");
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.HC_TERMINAL_ID;
  if (terminal) Object.assign(env, { HC_TERMINAL_ID: terminal, PATH: standInHc(path.join(home, "programs")) });
  const plan = path.join(home, "docs", "nav", "plan.md");
  fs.mkdirSync(path.dirname(plan), { recursive: true });
  fs.writeFileSync(plan, "one\n");
  execFileSync(process.execPath, [script, "init"], { env });
  fs.writeFileSync(plan, "two\n");
  // The installer links this name to the script; an import stands in where links need a privilege.
  const bin = path.join(home, ".local", "bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(
    path.join(bin, "docs-history"),
    `import(${JSON.stringify(new URL("../bin/docs-history.mjs", import.meta.url).href)});`,
  );
  const add = new URL("./tc-context/tui.js", import.meta.url).href;
  const result = spawnSync(process.execPath, ["--input-type=module", "--eval", DRIVE, add, type, sessionID], {
    env,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return execFileSync("git", ["-C", path.join(home, "docs"), "log", "-1", "--format=%B"], { env, encoding: "utf8" });
}

test("the terminal keeps the top parent's id while viewing subagents and forgets it on exit", async (t) => {
  const { syncBuiltinESMExports } = await import("node:module"),
    { default: child } = await import("node:child_process"),
    labels = [];
  t.mock.method(child, "execFile", (command, args, _, done) => {
    if (command === "hc") labels.push(args.slice(2));
    if (args[1] === "session.get" && args.includes("sessionID=ses_middle"))
      return done(null, '{"data":{"parentID":"ses_shown"}}');
    done(null, '{"data":[]}');
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const { default: plugin } = await import("./tc-context/tui.js");
  const before = process.env.HC_TERMINAL_ID;
  let shown = "ses_shown",
    check;
  t.mock.method(globalThis, "setInterval", (fn) => {
    check = fn;
  });
  process.env.HC_TERMINAL_ID = "t1";
  const stop = plugin.setup({
    ui: { router: { current: () => ({ type: "session", sessionID: shown }) } },
    data: {
      listen: () => () => {},
      session: {
        get: (id) =>
          id === "ses_middle" ? undefined : { id, parentID: { ses_sub: "ses_shown", ses_nested: "ses_middle" }[id] },
      },
    },
  });
  if (before) process.env.HC_TERMINAL_ID = before;
  else delete process.env.HC_TERMINAL_ID;
  await new Promise(setImmediate);
  for (shown of ["ses_sub", "ses_nested", "ses_other"]) {
    check();
    await new Promise(setImmediate);
  }
  stop();
  await new Promise(setImmediate);
  assert.deepEqual(
    labels.map((all) => all.find((label) => label.startsWith("tc.session="))),
    ["tc.session=ses_shown", "tc.session=ses_shown", "tc.session=ses_shown", "tc.session=ses_other", "tc.session="],
  );
});

async function publishContext(t, { model, tokens, config = [], next, during }) {
  const { syncBuiltinESMExports } = await import("node:module"),
    { default: child } = await import("node:child_process"),
    labels = [],
    listeners = new Set();
  let sessionID = "ses_context",
    directory = root,
    checkRoute;
  t.mock.method(globalThis, "setInterval", (fn) => {
    checkRoute = fn;
  });
  t.mock.method(child, "execFile", (command, args, _, done) => {
    if (command === "hc") labels.push(args.slice(2));
    const catalog = next?.directory && args.includes(`location[directory]=${next.directory}`) ? next.model : model;
    const data =
      args[1] === "model.list" ? [catalog] : tokens ? [{ type: "assistant", model, tokens }] : [{ type: "user" }];
    done(null, JSON.stringify({ data }));
  });
  syncBuiltinESMExports();
  const before = process.env.HC_TERMINAL_ID;
  process.env.HC_TERMINAL_ID = "t1";
  const { default: plugin } = await import("./tc-context/tui.js");
  const stop = plugin.setup({
    client: {
      config: {
        get: async ({ location }) => {
          if (location.directory !== directory) throw Error("wrong project");
          if (config instanceof Error) throw config;
          if (typeof config === "function") return config();
          return config.map((compaction) => ({ type: "document", info: { compaction } }));
        },
      },
    },
    ui: { router: { current: () => ({ type: "session", sessionID }) } },
    data: {
      listen: (fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      session: { get: () => ({ model, location: { directory } }) },
    },
  });
  t.after(() => {
    if (before) process.env.HC_TERMINAL_ID = before;
    else delete process.env.HC_TERMINAL_ID;
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  await new Promise(setImmediate);
  if (during)
    await during(labels, (type, data = {}) => {
      for (const fn of listeners)
        fn({ details: { type: `session.${type}`, created: Date.now(), data: { sessionID, ...data } } });
    });
  if (next) {
    sessionID = "ses_next";
    directory = next.directory ?? root;
    tokens = next.tokens;
    checkRoute();
    await new Promise(setImmediate);
  }
  stop();
  await new Promise(setImmediate);
  assert.ok(labels.at(-1).includes("ctxleft="), "the next program starts without an estimate");
  if (next) return labels.slice(0, -1);
  return labels[0].filter((item) => item.startsWith("ctx"));
}

const astra = { providerID: "openai", id: "gpt-6.3-astra", limit: { context: 400_000, input: 272_000 } };

test("a busy first turn shares only its latest activity and token count with the full window", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 100_000 });
  const model = { ...astra, variant: "high" };
  await publishContext(t, {
    model,
    during: async (labels, emit) => {
      emit("step.started", { model });
      await new Promise(setImmediate);
      assert.ok(labels.at(-1).includes("model=gpt-6.3-astra"), "model before any reply");
      assert.ok(labels.at(-1).includes("effort=high"));
      for (let input = 1; input <= 80; input++) emit("step.ended", { tokens: { input: input * 1000 } });
      emit("tool.input.started", { name: "read" });
      emit("tool.input.started", { name: "shell" });
      emit("tool.called", { input: { command: "node --test /private/FAKE-TEST-SECRET" } });
      emit("tool.input.started", { name: "patch", sessionID: "other" });
      t.mock.timers.tick(10_000);
      await new Promise(setImmediate);
      assert.equal(labels.length, 3, "opening, model and one update for the whole burst");
      assert.ok(labels.at(-1).includes("ctx=20% 80K/400K"));
      assert.match(labels.at(-1).join(" "), /tc\.doing=ses_context:\d+:test\b/);
      assert.doesNotMatch(JSON.stringify(labels), /node --test|private|SECRET/);
      for (let i = 0; i < 3; i++) {
        t.mock.timers.tick(30_000);
        await new Promise(setImmediate);
        assert.ok(labels.at(-1).includes(`tc.doing=ses_context:${Date.now()}:test`), "long tests still show");
      }
      emit("tool.success");
      t.mock.timers.tick(10_000);
      await new Promise(setImmediate);
      assert.ok(labels.at(-1).includes(`tc.doing=ses_context:${Date.now()}:work`), "the test finished");
    },
  });
});

test("a tool finishing interrupts the longer refresh timer; stopping cancels it", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 100_000 });
  const { liveTurn } = await import("./tc-context/tui.js");
  const sent = [],
    turn = liveTurn("a", { model: astra }, null, (labels) => sent.push(labels.at(-1)));
  turn.update({ type: "session.tool.input.started", data: { name: "shell" } });
  await new Promise(setImmediate);
  turn.update({ type: "session.tool.failed", data: {} });
  t.mock.timers.tick(10_000);
  await new Promise(setImmediate);
  assert.deepEqual(sent, ["tc.doing=a:100000:shell", "tc.doing=a:110000:work"]);
  turn.stop();
  t.mock.timers.tick(60_000);
  await new Promise(setImmediate);
  assert.equal(sent.length, 2);
});

test("editing and fetching a page have their own descriptions in the row", async (t) => {
  const { withActivity } = await import("../herdr-app/shared/jobs.js");
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 100_000 });
  await publishContext(t, {
    model: astra,
    during: async (labels, emit) => {
      const words = [];
      for (const name of ["edit", "write", "webfetch"]) {
        emit("tool.input.started", { name });
        t.mock.timers.tick(10_000);
        await new Promise(setImmediate);
        const doing = labels.at(-1).find((label) => label.startsWith("tc.doing="));
        words.push(
          withActivity({
            state: "live",
            status: "working",
            report: { app: "opencode" },
            labels: { "tc.session": "ses_context", "tc.doing": doing.slice("tc.doing=".length) },
          }).report.msg,
        );
      }
      assert.deepEqual(words, ["Editing files", "Editing files", "Reading a web page"]);
    },
  });
});

test("a failed config read recovers the summary estimate on the next step of the same turn", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 100_000 });
  let attempts = 0;
  await publishContext(t, {
    model: astra,
    config: () => {
      if (++attempts === 1) throw Error("unavailable");
      return [];
    },
    during: async (labels, emit) => {
      for (const input of [100_000, 101_000, 102_000]) {
        emit("step.ended", { tokens: { input } });
        await new Promise(setImmediate);
        t.mock.timers.tick(10_000);
      }
      assert.deepEqual(
        labels.slice(1).map((line) => line.find((x) => x.startsWith("ctxleft="))),
        ["ctxleft=", "ctxleft=130K", "ctxleft=129K"],
      );
      assert.equal(attempts, 2);
    },
  });
});

test("leaving during a slow context read cancels its words and the pending update", async (t) => {
  const { liveTurn } = await import("./tc-context/tui.js");
  const read = Promise.withResolvers(),
    started = Promise.withResolvers();
  const client = {
    config: {
      get: () => {
        started.resolve();
        return read.promise;
      },
    },
  };
  const writes = [];
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 100_000 });
  await publishContext(t, {
    model: astra,
    during: async () => {
      const turn = liveTurn("a", { model: astra, location: { directory: root } }, client, (labels) =>
        writes.push(labels),
      );
      turn.update({ type: "session.step.ended", data: { tokens: { input: 5000 } } });
      await started.promise;
      turn.update({ type: "session.tool.input.started", data: { name: "shell" } });
      t.mock.timers.tick(20_000);
      await turn.stop();
      read.resolve([]);
      await new Promise(setImmediate);
      t.mock.timers.tick(10_000);
      assert.deepEqual(writes, []);
    },
  });
});

test("a new session with only a question clears the previous session's warning", async (t) => {
  const [first, second] = await publishContext(t, { model: astra, tokens: { input: 230_000 }, next: {} });
  assert.ok(first.includes("ctxleft=1K"));
  assert.deepEqual(second, [
    "tc.session=ses_next",
    "model=",
    "effort=",
    "ctx=",
    "ctxhigh=",
    "ctxleft=",
    "tc.doing=",
    "tc.tree=",
  ]);
});

test("each project supplies its own limits for the same model", async (t) => {
  const tokens = { input: 110_000 };
  const next = {
    directory: path.join(root, "smaller"),
    tokens,
    model: { ...astra, limit: { context: 400_000, input: 128_000 } },
  };
  const [first, second] = await publishContext(t, { model: astra, tokens, next });
  assert.ok(first.includes("ctxleft=121K"));
  assert.ok(second.includes("ctxleft=0K"));
  assert.ok(second.includes("ctxhigh=27% 110K/400K"));
});

test("Astra warns before the summary and keeps the full window on the terminal", async (t) => {
  const tokens = { input: 1200, output: 500, reasoning: 300, cache: { read: 227000, write: 1000 } };
  assert.deepEqual(await publishContext(t, { model: astra, tokens }), ["ctxhigh=57% 230K/400K", "ctx=", "ctxleft=1K"]);
});

test("Sol uses the project's percentage buffer over the global buffer", async (t) => {
  const model = { providerID: "openai", id: "gpt-6.2-sol", limit: { context: 628_000, input: 500_000 } };
  assert.deepEqual(
    await publishContext(t, { model, tokens: { input: 320_000 }, config: [{ buffer: 3000 }, { buffer: "20%" }] }),
    ["ctxhigh=50% 320K/628K", "ctx=", "ctxleft=80K"],
  );
});

for (const [reason, config] of [
  ["disabled", [{ auto: false }, { buffer: "20%" }]],
  ["unavailable", new Error("config offline")],
]) {
  test(`when automatic summaries are ${reason}, only the total remains`, async (t) => {
    assert.deepEqual(await publishContext(t, { model: astra, tokens: { input: 230_000 }, config }), [
      "ctx=57% 230K/400K",
      "ctxhigh=",
      "ctxleft=",
    ]);
  });
}

for (const [id, limit, used, buffer, expected] of [
  ["before-warning", astra.limit, 184_959, undefined, ["ctx=46% 185K/400K", "ctxhigh=", "ctxleft=46K"]],
  ["at-warning", astra.limit, 184_960, undefined, ["ctxhigh=46% 185K/400K", "ctx=", "ctxleft=46K"]],
  ["just-before-summary", astra.limit, 231_100, undefined, ["ctxhigh=57% 231K/400K", "ctx=", "ctxleft=<1K"]],
  ["at-summary", astra.limit, 231_200, undefined, ["ctxhigh=57% 231K/400K", "ctx=", "ctxleft=0K"]],
  ["missing-input", { context: 64_000 }, 30_000, undefined, ["ctx=46% 30K/64K", "ctxhigh=", "ctxleft=18K"]],
  ["smaller-context", { context: 64_000, input: 90_000 }, 61_000, 4000, ["ctxhigh=95% 61K/64K", "ctx=", "ctxleft=0K"]],
  ["oversized-buffer", { context: 20_000 }, 12_000, 20_000, ["ctx=60% 12K/20K", "ctxhigh=", "ctxleft=5K"]],
  ["whole-million", { context: 1_000_000 }, 500_000, undefined, ["ctxhigh=50% 500K/1M", "ctx=", "ctxleft=350K"]],
  ["unknown-window", {}, 1000, undefined, ["ctx=", "ctxhigh=", "ctxleft="]],
]) {
  test(`terminal context: ${id}`, async (t) => {
    const model = { providerID: "local", id, limit };
    assert.deepEqual(await publishContext(t, { model, tokens: { input: used }, config: [{ buffer }] }), expected);
  });
}

test("a finished turn outside the desktop app saves the docs", (t) => {
  const message = turn(t, {});
  assert.match(message, /^nav\/plan\.md changed, saved when /);
  assert.match(message, /Session: ses_shown \(OpenCode/);
});

test("an interrupted turn inside the desktop app saves them too", (t) => {
  assert.match(
    turn(t, { type: "session.execution.interrupted", terminal: "t-none" }),
    /^nav\/plan\.md changed, saved when /,
  );
});

// What the add-on hands to `activity said`, over rounds of [a session's messages newest first, steps, broken]. A
// step is a page read or a message handed over, and the next round starts once that many were taken. In a round with
// "log" broken it takes nothing, and with "api" no page can be read. Times count from when the window opened.
function told(t, rounds, terminal = "t-none") {
  const home = tempFolder("tc-context-"),
    bin = path.join(home, ".local", "bin");
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(
    path.join(bin, "activity"),
    `const fs = require("node:fs"), off = fs.existsSync("log"); fs.appendFileSync("steps.txt", "."); if (off) process.exit(1); fs.appendFileSync("said.txt", JSON.parse(fs.readFileSync(0, "utf8")).prompt + "\\n");`,
  );
  // The add-on asks its own program for the messages, which here is node, so a file named "api" answers.
  fs.writeFileSync(
    path.join(home, "api"),
    `
    const params = Object.fromEntries(process.argv.filter((arg) => arg.includes("=")).map((arg) => arg.split("=")));
    if (params.order && params.cursor) process.exit(1); // As the server refuses the two together.
    const all = params.type === "user" ? JSON.parse(require("node:fs").readFileSync("messages.json", "utf8")) : [];
    const from = Number(params.cursor ?? 0), data = all.slice(from, from + Number(params.limit));
    const off = require("node:fs").existsSync("api-off");
    if (params.type === "user") require("node:fs").appendFileSync("steps.txt", ".");
    if (off) process.exit(1);
    console.log(JSON.stringify({ data, cursor: { next: data.length ? String(from + data.length) : undefined } }));`,
  );
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.HC_TERMINAL_ID;
  if (terminal) Object.assign(env, { HC_TERMINAL_ID: terminal, PATH: standInHc(path.join(home, "programs")) });
  const drive = `
    const fs = await import("node:fs"), { default: plugin } = await import(process.argv[1]);
    const listeners = new Set();
    const stop = plugin.setup({ ui: { router: { current: () => ({ type: "session", sessionID: "ses_shown" }) } }, data: { listen: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, session: { get: () => undefined } } });
    const opened = Date.now(), at = (m) => ({ ...m, time: { created: opened + m.time.created } });
    const steps = () => (fs.existsSync("steps.txt") ? fs.statSync("steps.txt").size : 0);
    let all = 0;
    for (const [messages, wanted, broken] of ${JSON.stringify(rounds)}) {
      fs.writeFileSync("messages.json", JSON.stringify(messages.map(at)));
      for (const [file, on] of [["log", broken === "log"], ["api-off", broken === "api"]]) if (on) fs.writeFileSync(file, ""); else fs.rmSync(file, { force: true });
      for (const fn of listeners) fn({ details: { type: "session.execution.started", data: { sessionID: "ses_shown" } } });
      all += wanted;
      for (const until = Date.now() + ${PATIENCE}; steps() < all;) {
        if (Date.now() > until) throw new Error("took " + steps() + " steps and not " + all);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
    stop();`;
  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "--eval", drive, new URL("./tc-context/tui.js", import.meta.url).href],
    { cwd: home, env, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  const said = path.join(home, "said.txt");
  return fs.existsSync(said) ? fs.readFileSync(said, "utf8").split("\n").filter(Boolean) : [];
}
const typed = (...texts) => texts.map((text, i) => ({ id: `m${i}`, type: "user", text, time: { created: 1 + i } }));
const older = (...texts) => typed(...texts).map((one, i) => ({ ...one, id: `old${i}`, time: { created: i - 60_000 } }));

test("a message that starts a turn in the desktop app is read for answers once, with any typed since the last one", (t) => {
  const [old] = older("9a"),
    [first, steered, next] = typed("20c please", "21b", "thanks, no 4");
  assert.deepEqual(
    told(t, [
      [[first, old], 2],
      [[first, old], 1],
      [[next, steered, first, old], 3],
    ]),
    ["20c please", "21b", "thanks, no 4"],
  );
  assert.deepEqual(told(t, [[[first], 0]], null), [], "outside the app there is no Inbox to clear");
});

test("every message since the last one is read, however many came in", (t) => {
  const all = typed("1a", "2a", "3a", "4a", "5a", "6a", "7a", "thanks");
  assert.deepEqual(
    told(t, [
      [[all[0]], 3],
      [[...all].reverse(), 8],
    ]),
    ["1a", "2a", "3a", "4a", "5a", "6a", "7a"],
  );
});

test("a message the log didn't take is read again at the next turn, the first one too", (t) => {
  const [old] = older("9a"),
    [first, second, third] = typed("20a", "21a", "22a");
  assert.deepEqual(
    told(t, [
      [[first, old], 2, "log"],
      [[second, first, old], 2, "log"],
      [[third, second, first, old], 4],
    ]),
    ["20a", "21a", "22a"],
  );
});

test("after the last message read was undone, only newer ones are", (t) => {
  const before = older("1a", "2a", "3a", "4a", "5a", "6a").reverse(),
    [undone, next] = typed("7a", "8a");
  assert.deepEqual(
    told(t, [
      [[undone, ...before], 2],
      [[next, ...before], 2],
    ]),
    ["7a", "8a"],
  );
});

test("the first look at a session takes every message typed since the window opened, after one that failed too", (t) => {
  const [old] = older("9a"),
    [first, second] = typed("20a", "21b");
  assert.deepEqual(told(t, [[[second, first, old], 3]]), ["20a", "21b"]);
  assert.deepEqual(
    told(t, [
      [[first, old], 1, "api"],
      [[second, first, old], 3],
    ]),
    ["20a", "21b"],
  );
});

test("a turn still going, or one in a session this window doesn't show, saves nothing", (t) => {
  for (const event of [{ type: "session.execution.started" }, { sessionID: "ses_other" }]) {
    assert.match(turn(t, event), /^The docs as they were/);
  }
});

// What one window records over steps of [the session on screen, what happened, to which session], in a terminal named
// "nav", started with `args`. Each session was moved to a folder of its own name, "sub" is a subagent of "a", and "note"
// ends on a message with no Checks: line. An object first in `args` holds
// closes that are there already, and its `seen` takes every close there at the end.
function records(t, steps, ...args) {
  const home = tempFolder("tc-context-"),
    bin = path.join(home, ".local", "bin"),
    programs = path.join(home, "programs");
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  for (const dir of [bin, programs, path.join(home, ".local", "state", "hq")]) fs.mkdirSync(dir, { recursive: true });
  const closes = path.join(home, ".local/state/hq/closes"),
    { seen, terminals, blocked, ...there } = typeof args[0] === "object" ? args.shift() : {};
  for (const [file, text] of Object.entries(there)) {
    fs.mkdirSync(path.dirname(path.join(closes, file)), { recursive: true });
    fs.writeFileSync(path.join(closes, file), text);
  }
  for (const name of ["activity", "docs-history"])
    fs.writeFileSync(
      path.join(bin, name),
      `const fs = require("node:fs"); const { session_id, cwd } = JSON.parse(fs.readFileSync(0, "utf8"));
       fs.appendFileSync(${JSON.stringify(`${name}.txt`)}, session_id + " in " + cwd + "\\n");
       fs.appendFileSync("speakers.txt", [process.argv[2], process.env.HC_TERMINAL_ID, process.env.HC_SESSION || "default"].join(" ") + "\\n");`,
    );
  // Node stands in for OpenCode's own program too, and runs the file named for what it's asked.
  fs.writeFileSync(
    path.join(home, "api"),
    `
    const id = process.argv.find((arg) => arg.startsWith("sessionID="))?.slice(10), list = process.argv[2] === "session.message.list";
    if (process.argv[2] === "model.list") { console.log(JSON.stringify({ data: [{providerID:"test", id:"example", limit:{context:1000000}}] })); process.exit(0); }
    if (process.argv[2] === "config.get") { console.log(JSON.stringify([{ type:"document", info:{ compaction:{ buffer:"20%" } } }])); process.exit(0); }
    const reply = process.argv.includes("type=assistant") ? [{ type: "assistant", content: [{ type: "text", text: id === "note" ? "CI passed." : id + " is done.\\n\\nChecks: ran." }] }] :
      ${Boolean(terminals)} && process.argv.includes("type=user") ? [{ id:"m1", text:"2a", time:{created:Date.now()} }] :
      process.argv.includes("limit=2") ? [{ type:"assistant", model:{providerID:"test",id:"example",variant:"high"}, tokens:{input:300000,cache:{read:200000}} }] : [];
    console.log(JSON.stringify({ data: list ? reply : { title: id, location: { directory: "/moved/" + id }, parentID: id === "sub" ? "a" : undefined } }));`,
  );
  const named = JSON.stringify({ name: "nav" });
  fs.writeFileSync(path.join(home, "get"), `console.log(${JSON.stringify(named)})`);
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    HC_TERMINAL_ID: "t1",
    HC_SESSION: terminals ? "try-launcher" : "",
    PATH: standInHc(programs, named),
  };
  const drive = `
    const blocked = ${JSON.stringify(blocked)};
    if (blocked) {
      const { default: files } = await import("node:fs/promises");
      const { syncBuiltinESMExports } = await import("node:module");
      const rename = files.rename;
      let first = true;
      files.rename = async (from, to) => {
        if (!to.endsWith("nav.md") || (!first && blocked !== "always")) return rename(from, to);
        first = false;
        if (blocked === "another") {
          const { finishTurn } = await import(process.argv[1]);
          void finishTurn({ type: "session.execution.succeeded", data: { sessionID: "b" } },
            { location: { directory: "/moved/b" } }, { saveHistory: false });
        }
        if (blocked === "changed") await files.writeFile(to, "Newer reply.");
        if (blocked === "read" || blocked === "race") await rename(to, ${JSON.stringify(path.join(closes, "seen/nav.md"))});
        throw Object.assign(Error("busy"), { code: "EBUSY" });
      };
      const link = files.link;
      files.link = async (from, to) => {
        if (blocked === "race" && to.endsWith("nav.md")) await files.writeFile(to, "Newer reply.");
        return link(from, to);
      };
      syncBuiltinESMExports();
    }
    const { default: plugin } = await import(process.argv[1]);
    let shown;
    const listeners = new Set();
    const stop = plugin.setup({ ui: { router: { current: () => (shown ? { type: "session", sessionID: shown } : { type: "home" }) } }, data: { listen: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, session: { get: (id) => (shown ? { id, parentID: id === "sub" ? "a" : undefined } : undefined) } } }); // It knows none until one is on screen.
    for (const [on, how, sessionID, more] of ${JSON.stringify(steps)}) { shown = on; for (const fn of listeners) fn({ details: { type: "session." + how, data: { sessionID, ...more } } }); }
    stop();`;
  const mini = `
    const { default: child } = await import("node:child_process");
    const { syncBuiltinESMExports } = await import("node:module");
    const fs = await import("node:fs");
    const real = child.execFile;
    let terminals;
    child.execFile = (cmd, args, options, done) => {
      if (cmd !== "hc") return real(cmd, args, options, done);
      const env = options.env ?? process.env;
      if (env.HC_SESSION || (args[0] !== "connect" && env.HC_TERMINAL_ID !== args[1]))
        fs.appendFileSync("speakers.txt", "wrong hc: " + args[0] + "\\n");
      if (args[0] === "connect") return { stdin: { on() {}, end(request) {
        if (JSON.parse(request).method !== "terminal.list") throw Error("expected terminal.list");
        done(null, JSON.stringify({ result: { terminals } }));
      } } };
      if (args[0] === "label") fs.appendFileSync("labels.txt", args.slice(1).join(" ") + "\\n");
      done(null, JSON.stringify(terminals.find(t => t.address === args[1])));
    };
    syncBuiltinESMExports();
    const { default: plugin } = await import(process.argv[1]);
    const snapshots = ${JSON.stringify(terminals)};
    const event = { async *subscribe({ types }) {
      for (const [at, how, sessionID, more, created = Date.now()] of ${JSON.stringify(steps)}) {
        terminals = snapshots[at];
        const type = "session." + how;
        if (types.includes(type)) yield { type, created, data: { sessionID, ...more } };
      }
    }};
    const location = { directory: "/moved/a" };
    const session = { get: async ({ sessionID }) => ({ id: sessionID, location: sessionID === "other" ? { directory: "/else" } : sessionID === "copy" ? { ...location, workspaceID: "w2" } : location, parentID: sessionID === "sub" ? "a" : undefined }) };
    const stop = plugin.setup({ location, event, session });
    process.once("beforeExit", stop);`;
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      terminals ? mini : drive,
      new URL(terminals ? "./tc-mini/server.js" : "./tc-context/tui.js", import.meta.url).href,
      ...args,
    ],
    { cwd: home, env, encoding: "utf8", timeout: 2 * PATIENCE },
  );
  assert.equal(result.status, 0, result.stderr);
  if (blocked || there["../closes-archive"] || Object.keys(there).some((file) => file.startsWith(".nav.lock/")))
    seen.pending = fs
      .readdirSync(closes)
      .filter((file) => file.endsWith(".md") && !file.startsWith(".") && file !== "nav.md")
      .map((file) => {
        assert.match(file, /^nav-pending-\d{13}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.md$/);
        return fs.readFileSync(path.join(closes, file), "utf8");
      });
  if (seen)
    for (const file of ["nav.md", "second.md", "reports/nav-t1.md", "reports/nav-t2.md"])
      if (fs.existsSync(path.join(closes, file))) seen[file] = fs.readFileSync(path.join(closes, file), "utf8");
  const archive = path.join(closes, "../closes-archive");
  if (seen && fs.statSync(archive, { throwIfNoEntry: false })?.isDirectory())
    seen.kept = fs
      .readdirSync(archive)
      .map((file) => [file.replace(/\d/g, "0"), fs.readFileSync(path.join(archive, file), "utf8")]);
  const lines = (file) =>
    fs.existsSync(path.join(home, file))
      ? fs.readFileSync(path.join(home, file), "utf8").split("\n").filter(Boolean)
      : [];
  if (terminals) {
    seen.labels = lines("labels.txt");
    seen.speakers = lines("speakers.txt").sort();
  }
  return {
    docs: lines("docs-history.txt").sort(),
    log: lines("activity.txt").sort(),
    close: lines(".local/state/hq/closes/nav.md")[0],
  };
}
const [started, succeeded, text] = ["execution.started", "execution.succeeded", "text.delta"];

test("a Mini worker leaves HQ its reply even when its first turn started before the window opened", (t) => {
  const seen = {};
  const worker = {
    address: "t2",
    name: "nav",
    state: "live",
    status: { app: "opencode" },
    foreground: {
      argv: [
        "C:/Git/usr/bin/env.EXE",
        'OPENCODE_CLI_CONFIG_CONTENT={"mini":{"tools":"show"}}',
        "opencode",
        "mini",
        "-s",
        "a",
      ],
    },
  };
  const result = records(
    t,
    [
      [0, started, "a"],
      [1, succeeded, "a"],
    ],
    { seen, terminals: [[], [worker]] },
  );
  assert.equal(seen["nav.md"], "a is done.\n\nChecks: ran.");
  assert.equal(seen["reports/nav-t2.md"], seen["nav.md"]);
  assert.deepEqual(result.docs, ["a in /moved/a"]);
  assert.deepEqual(result.log, ["a in /moved/a"]);
});

const miniWorker = {
  address: "t2",
  name: "nav",
  state: "live",
  status: { app: "opencode" },
  foreground: { argv: ["opencode", "mini"] },
};
const working = (id) => ({ ...miniWorker, records: { [id]: { app: "opencode", state: "working" } } });

test("Mini recovers mid-turn after a reload and stops updating a terminal that moved on", async (t) => {
  const { syncBuiltinESMExports } = await import("node:module"),
    { PassThrough } = await import("node:stream"),
    { default: child } = await import("node:child_process"),
    labels = [],
    location = { directory: "/test/mini" },
    model = { ...astra, variant: "high" };
  let starts = 0,
    shown = "a",
    doing;
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
  t.mock.method(child, "execFile", (cmd, args, _, done) => {
    starts++;
    if (cmd === "hc" && args[0] === "connect") {
      const stdout = new PassThrough();
      const terminal = { ...working(shown), labels: { "tc.session": shown, "tc.doing": doing } };
      const response = JSON.stringify({ id: 1, result: { terminals: [terminal] } }) + "\n";
      return {
        stdout,
        stdin: {
          on() {},
          write(line) {
            assert.equal(JSON.parse(line).method, "terminal.list");
            stdout.write(response.slice(0, 20));
            stdout.write(response.slice(20));
          },
          end(line) {
            if (line && JSON.parse(line).method === "terminal.label") {
              const { terminal, labels: updates } = JSON.parse(line).params;
              labels.push(
                `label ${terminal} ` +
                  Object.entries(updates)
                    .map(([k, v]) => `${k}=${v}`)
                    .join(" "),
              );
              doing = updates["tc.doing"] ?? doing;
            }
            stdout.end();
            done(null, response);
          },
        },
      };
    }
    if (cmd === "hc") {
      labels.push(args.join(" "));
      doing = args.find((arg) => arg.startsWith("tc.doing="))?.slice("tc.doing=".length) ?? doing;
    }
    done(null, JSON.stringify(args[1] === "model.list" ? { data: [model] } : []));
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const { default: plugin } = await import("./tc-mini/server.js");
  let push;
  const event = {
    async *subscribe({ types, signal }) {
      while (!signal.aborted) {
        const next = await new Promise((resolve) => {
          push = resolve;
        });
        if (next && types.includes(next.type)) yield next;
      }
    },
  };
  const stop = plugin.setup({ event, location, session: { get: async () => ({ model, location }) } });
  const emit = async (type, data = {}) => {
    push({ type: `session.${type}`, created: Date.now(), data: { sessionID: "a", ...data } });
    await new Promise(setImmediate);
  };
  await emit("step.started", { model });
  await emit("step.ended", { tokens: { input: 40_000 } });
  await emit("retry.scheduled", { error: { message: "FAKE-SECRET" } });
  t.mock.timers.tick(10_000);
  await new Promise(setImmediate);
  assert.match(labels.at(-1) ?? "", /label t2 .*ctx=10% 40K\/400K .*tc\.doing=a:\d+:retry/);
  assert.doesNotMatch(labels.join(" "), /SECRET/);
  await emit("tool.input.started", { name: "shell" });
  await emit("tool.called", { input: { command: "node --test" } });
  t.mock.timers.tick(10_000);
  await new Promise(setImmediate);
  assert.match(doing, /:test$/);
  starts = 0;
  const before = labels.length;
  for (let i = 0; i < 6; i++) {
    await emit("step.ended", { tokens: { input: 40_001 + i } });
    t.mock.timers.tick(10_000);
    await new Promise(setImmediate);
  }
  assert.deepEqual(
    [starts, labels.length - before],
    [2, 2],
    "only two hc starts and two refreshes per unchanged minute",
  );
  await emit("tool.success");
  t.mock.timers.tick(10_000);
  await new Promise(setImmediate);
  assert.match(doing, /:work$/);
  const sent = labels.length;
  shown = "b";
  await emit("tool.input.started", { name: "patch" });
  t.mock.timers.tick(10_000);
  await new Promise(setImmediate);
  assert.equal(labels.length, sent);
  shown = "a";
  await stop();
  push();
  assert.equal(doing, "", "a plugin reload retires the last update even if the session is still working");
});

test("Mini attributes docs and activity to the worker, never replays answers or inherits the server's private core", (t) => {
  const seen = {};
  records(
    t,
    [
      [0, started, "a"],
      [0, succeeded, "a"],
    ],
    { seen, terminals: [[{ ...working("a"), name: undefined, address: "t3" }, working("a")]] },
  );
  assert.deepEqual(seen.speakers, ["close t2 default", "hook t2 default"], "not to an unnamed window beside it");
  assert.equal(seen["nav.md"], "a is done.\n\nChecks: ran.");
});

test("Mini ignores turns from before the server or the matching terminal started", (t) => {
  const seen = {};
  const old = { ...working("a"), created_ms: 0 };
  const newer = { ...working("a"), created_ms: Date.now() + 60_000 };
  const result = records(
    t,
    [
      [0, started, "a", {}, 1],
      [0, succeeded, "a", {}, 2],
      [1, succeeded, "a"],
    ],
    {
      seen,
      terminals: [[old], [newer]],
    },
  );
  assert.deepEqual(result, { docs: [], log: [], close: undefined });
  assert.deepEqual(seen.labels, []);
});

test("Mini without -s publishes the active id for Docs and keeps the model and context when the id disappears at idle", (t) => {
  const seen = {};
  records(
    t,
    [
      [0, started, "a"],
      [1, succeeded, "a"],
    ],
    { seen, terminals: [[working("a")], [miniWorker]] },
  );
  assert.match(seen.labels[0] ?? "", /^t2 tc\.session=a\b/);
  assert.equal(seen.labels.at(-1), "t2 tc.session=a model=example effort=high ctxhigh=50% 500K/1M ctx= ctxleft=300K");
  assert.equal(seen["nav.md"], "a is done.\n\nChecks: ran.");
});

test("a new Mini session clears the previous model and context only on the tab that changed", (t) => {
  const seen = {};
  const changed = { ...working("a"), labels: { "tc.session": "b", model: "old", ctx: "30%" } };
  const same = { ...working("a"), address: "t3", labels: { "tc.session": "a", model: "current" } };
  records(t, [[0, started, "a"]], { seen, terminals: [[changed, same]] });
  assert.deepEqual(seen.labels.sort(), ["t2 tc.session=a model= effort= ctx= ctxhigh= ctxleft=", "t3 tc.session=a"]);
});

test("a full window watching a Mini worker handles docs and activity while the worker still gets its close", (t) => {
  const seen = {};
  const mini = { ...miniWorker, foreground: { argv: ["opencode", "mini", "-s", "a"] } };
  const full = {
    ...miniWorker,
    name: undefined,
    address: "t3",
    foreground: { argv: ["opencode"] },
    labels: { "tc.session": "a" },
  };
  const result = records(
    t,
    [
      [0, started, "a"],
      [0, succeeded, "a"],
    ],
    { seen, terminals: [[mini, full]] },
  );
  assert.deepEqual(result, { docs: [], log: [], close: "a is done." });
  assert.equal(seen["nav.md"], "a is done.\n\nChecks: ran.");
  assert.match(seen.labels.at(-1), /^t2 tc\.session=a model=example /);
});

test("a full window that was closed before the turn ended leaves its docs and activity to the worker", (t) => {
  const mini = working("a"),
    full = {
      ...miniWorker,
      name: undefined,
      address: "t3",
      foreground: { argv: ["opencode"] },
      labels: { "tc.session": "a" },
    };
  const shell = { ...full, status: null, foreground: { argv: ["pwsh.exe"] } };
  for (const after of [[mini], [mini, shell], [mini, { ...full, state: "finished" }]]) {
    const seen = {};
    const result = records(
      t,
      [
        [0, started, "a"],
        [1, succeeded, "a"],
      ],
      { seen, terminals: [[mini, full], after] },
    );
    assert.deepEqual(result, { docs: ["a in /moved/a"], log: ["a in /moved/a"], close: "a is done." });
  }
});

test("a turn Herdr first hears of at its first step is still recorded once its Mini rests", (t) => {
  const seen = {};
  const result = records(
    t,
    [
      [0, started, "a"],
      [1, "step.started", "a"],
      [0, succeeded, "a"],
    ],
    { seen, terminals: [[miniWorker], [working("a")]] },
  );
  assert.equal(result.close, "a is done.");
  assert.deepEqual(seen.speakers, ["close t2 default", "hook t2 default"]);
});

test("a Mini that left a session gets nothing of its later turns, and a turn's steps don't ask Herdr again", (t) => {
  const seen = {};
  records(
    t,
    [
      [0, started, "a"],
      [1, "step.started", "a"],
      [1, "step.started", "a"],
      [1, succeeded, "a"],
      [2, started, "a"],
      [2, succeeded, "a"],
    ],
    { seen, terminals: [[working("a")], [working("a")], [working("b")]] },
  );
  assert.deepEqual(
    seen.labels.map((line) => line.split(" ").slice(0, 2).join(" ")),
    ["t2 tc.session=a", "t2 tc.session=a"],
  );
  assert.deepEqual(seen.speakers, ["close t2 default", "hook t2 default"]);
});

test("a Mini that moved on before the turn ended gets its close, and keeps the labels of what's there now", (t) => {
  const labels = { "tc.session": "b" };
  for (const now of [
    { ...working("b"), labels },
    { ...working("b"), labels: { "tc.session": "a" } }, // Its own label is a moment behind.
    { ...miniWorker, labels },
    { ...miniWorker, status: { app: "claude-code" }, labels: { "tc.session": "a" } },
  ]) {
    const seen = {};
    records(
      t,
      [
        [0, started, "a"],
        [1, succeeded, "a"],
      ],
      { seen, terminals: [[working("a")], [now]] },
    );
    assert.equal(seen["nav.md"], "a is done.\n\nChecks: ran.");
    assert.deepEqual(
      seen.labels.map((line) => line.split(" ").slice(0, 2).join(" ")),
      ["t2 tc.session=a"],
      "only as its turn began",
    );
  }
});

test("all Mini windows keep their closes and labels when another program comes to the front", (t) => {
  const seen = {};
  const second = { ...working("a"), name: "second", address: "t3" };
  const obscured = { ...miniWorker, foreground: { argv: ["less"] }, status: null };
  records(
    t,
    [
      [0, started, "a"],
      [1, succeeded, "a"],
    ],
    {
      seen,
      terminals: [
        [working("a"), second],
        [obscured, second],
      ],
    },
  );
  assert.equal(seen["nav.md"], "a is done.\n\nChecks: ran.");
  assert.equal(seen["second.md"], seen["nav.md"]);
  assert.deepEqual(
    seen.labels
      .filter((line) => line.includes("model=example"))
      .map((line) => line.split(" ")[0])
      .sort(),
    ["t2", "t3"],
  );
  assert.deepEqual(seen.speakers, ["close t2 default", "hook t2 default"]);
});

test("an id first reported after the turn starts still gets its own stop notice", (t) => {
  const seen = {};
  records(
    t,
    [
      [0, started, "a"],
      [1, "step.started", "a"],
      [2, "execution.interrupted", "a", { reason: "user" }],
    ],
    {
      seen,
      terminals: [[miniWorker], [working("a")], [miniWorker]],
    },
  );
  assert.equal(seen["nav.md"], "Turn interrupted (user, stop), with no close.");
});

test("Mini ignores another location's or workspace's event, subagents, remote or finished terminals and stale launch ids", (t) => {
  const seen = {};
  const views = [
    [working("other")],
    [working("sub")],
    [working("copy")],
    [{ ...working("a"), address: "other/t2" }],
    [{ ...working("a"), state: "finished" }],
    [{ ...working("b"), foreground: { argv: ["opencode", "mini", "-s", "a"] } }],
    [{ ...miniWorker, labels: { "tc.session": "b" }, foreground: { argv: ["opencode", "mini", "-s", "a"] } }],
  ];
  const result = records(
    t,
    views.map((_, i) => [i, succeeded, ["other", "sub", "copy"][i] ?? "a"]),
    { seen, terminals: views },
  );
  assert.deepEqual(result, { docs: [], log: [], close: undefined });
  assert.deepEqual(seen.labels, []);
});

test("a turn that ends after you switched to another session is recorded like one on screen, in its session's folder", (t) => {
  assert.deepEqual(
    records(t, [
      ["a", started, "a"],
      ["b", succeeded, "a"],
    ]),
    { docs: ["a in /moved/a"], log: ["a in /moved/a"], close: "a is done." },
  );
  assert.deepEqual(
    records(t, [
      ["a", started, "a"],
      [undefined, succeeded, "a"],
    ]).log,
    ["a in /moved/a"],
    "or went to the home screen",
  );
});

test("a session this window was started for, or that a subagent wakes for one more turn, is recorded off screen too", (t) => {
  for (const args of [["-s", "a"], ["--session=a"], ["--continue"]])
    assert.deepEqual(
      records(
        t,
        [
          [undefined, text, "a"],
          ["a", text, "a"],
          ["b", succeeded, "a"],
        ],
        ...args,
      ).log,
      ["a in /moved/a"],
      "HQ starts a worker's turn before its window opens",
    );
  assert.deepEqual(
    records(t, [
      ["b", started, "b"],
      ["a", started, "a"],
      ["a", succeeded, "a"],
      ["b", started, "a"],
      ["b", succeeded, "a"],
    ]).log,
    ["a in /moved/a", "a in /moved/a"],
  );
});

test("a session this window was started for is recorded when its turn ends before it's on screen", (t) => {
  for (const args of [["-s", "a"], ["--session", "a"], ["--session=a"]])
    assert.deepEqual(records(t, [[undefined, succeeded, "a"]], ...args), {
      docs: ["a in /moved/a"],
      log: ["a in /moved/a"],
      close: "a is done.",
    });
  assert.deepEqual(
    records(t, [[undefined, succeeded, "b"]], "-s", "a"),
    { docs: [], log: [], close: undefined },
    "another window's isn't",
  );
  assert.deepEqual(
    records(t, [[undefined, succeeded, "sub"]], "-s", "sub"),
    { docs: ["sub in /moved/sub"], log: [], close: undefined },
    "a subagent's reply is still no close",
  );
});

test("another window's session, looked at here for a moment, isn't recorded, and neither is a subagent", (t) => {
  assert.deepEqual(
    records(t, [
      ["a", text, "a"],
      [undefined, succeeded, "a"],
    ]),
    { docs: [], log: [], close: undefined },
  );
  assert.deepEqual(
    records(
      t,
      [
        ["b", text, "b"],
        ["a", text, "a"],
        ["b", succeeded, "a"],
      ],
      "-s",
      "b",
    ).log,
    [],
  );
  assert.deepEqual(
    records(t, [
      ["a", started, "a"],
      ["sub", started, "sub"],
      ["a", succeeded, "sub"],
      ["a", succeeded, "a"],
    ]),
    { docs: ["a in /moved/a"], log: ["a in /moved/a"], close: "a is done." },
  );
  assert.deepEqual(
    records(t, [
      ["a", started, "a"],
      ["a", succeeded, "a"],
      ["sub", started, "sub"],
      ["sub", succeeded, "sub"],
    ]),
    { docs: ["a in /moved/a", "sub in /moved/sub"], log: ["a in /moved/a"], close: "a is done." },
    "opened on screen, its docs still count",
  );
});

test("a message after a close HQ hasn't read goes below it, and one after a read close stands alone", (t) => {
  const note = [
      ["note", started, "note"],
      ["note", succeeded, "note"],
    ],
    full = "It works.\n\nPick a color?\n\nChecks: ran.";
  const saved = (there) => {
    const seen = {};
    records(t, note, { ...there, seen });
    return seen;
  };
  const unread = `${full}\n\n## After that\n\nCI passed.`;
  assert.equal(saved({ "nav.md": full })["nav.md"], unread);
  assert.equal(
    saved({ "nav.md": unread })["nav.md"],
    `${unread}\n\n## After that\n\nCI passed.`,
    "and an earlier note stays",
  );
  assert.equal(
    saved({ "nav.md": "Red or blue?" })["nav.md"],
    "Red or blue?\n\n## After that\n\nCI passed.",
    "also when that one had no Checks: line",
  );
  const { kept, ...now } = saved({ "seen/nav.md": full, "reports/nav-t1.md": full });
  assert.equal(now["nav.md"], "CI passed.");
  assert.deepEqual(
    kept,
    [["nav-0000-00-00-000000_earlier.md", full]],
    "and the read one is kept, since the next takes its place",
  );
  assert.equal(saved({ "nav.md": "Red or blue?", "seen/nav.md": full }).kept, undefined, "once, not at each message");
  const failed = saved({ "../closes-archive": "busy", "seen/nav.md": full });
  assert.equal(failed["nav.md"], undefined, "a failed archive cannot precede a replacement");
  assert.deepEqual(failed.pending, ["CI passed."]);
  const seen = {};
  records(
    t,
    [
      ["a", started, "a"],
      ["a", succeeded, "a"],
    ],
    { seen },
  );
  assert.equal(seen["reports/nav-t1.md"], "a is done.\n\nChecks: ran.", "a full one is kept for the report");
});

test("a dead close writer releases the name and an unknown one leaves a readable pending reply", (t) => {
  for (const owner of ["2147483646-1-01234567-89ab-4cde-8123-456789abcdef", "unknown"]) {
    const seen = {};
    records(
      t,
      [
        ["note", started, "note"],
        ["note", succeeded, "note"],
      ],
      { seen, [`.nav.lock/${owner}`]: "" },
    );
    assert.deepEqual(seen, owner === "unknown" ? { pending: ["CI passed."] } : { "nav.md": "CI passed.", pending: [] });
  }
});

test("a busy save retries only over the same unread reply and leaves other replies visible to HQ", (t) => {
  const saved = (blocked, how = [succeeded, "note"]) => {
    const seen = {};
    records(
      t,
      [
        ["note", started, "note"],
        ["note", ...how],
      ],
      { blocked, seen, "nav.md": "Earlier." },
    );
    return seen;
  };
  assert.deepEqual(saved("once"), { "nav.md": "Earlier.\n\n## After that\n\nCI passed.", pending: [] });
  assert.equal(
    saved("another")["nav.md"],
    "Earlier.\n\n## After that\n\nCI passed.\n\n## After that\n\nb is done.\n\nChecks: ran.",
  );
  assert.deepEqual(saved("changed"), { "nav.md": "Newer reply.", pending: ["CI passed."] });
  const kept = [["nav-0000-00-00-000000_earlier.md", "Earlier."]];
  assert.deepEqual(saved("read"), { "nav.md": "CI passed.", pending: [], kept });
  assert.deepEqual(saved("race"), { "nav.md": "Newer reply.", pending: ["CI passed."], kept });
  assert.deepEqual(saved("always", ["execution.interrupted", "note", { reason: "user" }]), {
    "nav.md": "Earlier.",
    pending: ["Turn interrupted (user, stop), with no close."],
  });
});

test("a turn that failed or was stopped leaves HQ a notice over what it hasn't read, which comes off once the worker carries on", (t) => {
  const saved = (step, there = {}) => {
    const seen = {};
    records(
      t,
      [
        ["note", started, "note"],
        ["note", ...step],
      ],
      { ...there, seen },
    );
    return seen["nav.md"];
  };
  const failed = ["execution.failed", "note", { error: { type: "rate_limit", message: "Slow\n down" } }],
    notice = "Turn stopped on rate_limit, with no close: Slow down";
  assert.equal(saved(failed, { "seen/nav.md": "Pushed." }), notice, "though it has read the close before it");
  const both = `${notice}\n\nThe close before it, still unread:\nPushed.`;
  assert.equal(saved(failed, { "nav.md": "Pushed." }), both);
  assert.equal(saved(failed, { "nav.md": both }), both, "one notice at a time");
  assert.equal(saved([succeeded, "note"], { "nav.md": both }), "Pushed.\n\n## After that\n\nCI passed.");
  assert.equal(saved([succeeded, "note"], { "nav.md": notice }), "CI passed.");
  assert.equal(
    saved(["execution.failed", "note", { error: { type: "Provider.Error" } }]),
    "Turn stopped on unknown, with no close: no error text",
  );
  assert.equal(
    saved(["execution.interrupted", "note", { reason: "user" }]),
    "Turn interrupted (user, stop), with no close.",
  );
  for (const reason of ["superseded", "shutdown"])
    assert.equal(saved(["execution.interrupted", "note", { reason }]), undefined, reason);
});
