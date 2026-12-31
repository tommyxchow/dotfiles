import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";

// The check reads Claude's own files in the home folder, so no test reads the real ones.
const noHome = tempFolder("health-nohome-");
process.env.HOME = process.env.USERPROFILE = noHome;
process.on("exit", () => rmSync(noHome, { recursive: true, force: true }));

test("GitHub and MCP sign-in renewals run detached without a kill timer", async (t) => {
  const spawn = childProcess.spawn;
  const detached = [];
  const stub = t.mock.method(childProcess, "spawn", (_program, args, options) => {
    if (options.detached) detached.push(...args.filter((arg) => arg === "auth" || arg === "mcp"));
    return spawn(process.execPath, ["-e", "process.exit(0)"], options);
  });
  // mock.method forwards the real execFile's custom promisifier. Replace the function itself.
  const original = childProcess.execFile;
  const path = process.env.PATH;
  process.env.PATH = "";
  childProcess.execFile = (_name, _args, _options, callback) => {
    callback(null, { stdout: "" });
  };
  syncBuiltinESMExports();
  t.after(() => {
    stub.mock.restore();
    childProcess.execFile = original;
    process.env.PATH = path;
    syncBuiltinESMExports();
  });
  const state = tempFolder("health-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const { check } = await import("./tool-health.mjs?fake");
  await check(state);
  assert.deepEqual(detached.sort(), ["auth", "mcp"]);
});

test("GitHub sign-in renewal holds off the next look", async (t) => {
  const state = tempFolder("health-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const lock = join(state, "tool-health.json.lock");
  writeFileSync(lock, "");
  const { check } = await import("./tool-health.mjs");
  const calls = [];
  await check(
    state,
    async (name) => {
      calls.push(name);
      return "";
    },
    Date.now() + 4 * 60000,
  );
  assert.deepEqual(calls, []);
});

test("a failed list gets a retry, and an idle HQ does not need OpenCode", async (t) => {
  const state = tempFolder("health-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const { check } = await import("./tool-health.mjs");
  const calls = [];
  const run = async (name) => {
    calls.push(name);
    if (name === "hc") return '{"terminals":[]}';
    if (name === "claude") throw Error("timeout");
    return "";
  };
  const now = Date.now();
  await check(state, run, now);
  assert.equal(calls.filter((name) => name === "claude").length, 1);
  await check(state, run, now + 5 * 60000);
  assert.equal(calls.filter((name) => name === "claude").length, 2);
  assert.ok(!calls.includes("opencode"));
  assert.ok(!calls.includes("rg"));
  const { alerts } = JSON.parse(readFileSync(join(state, "tool-health.json"), "utf8"));
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /Claude/);
});

test("HQ hears about the tool even in Checks, once per close in the last day", async (t) => {
  const state = tempFolder("tools-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  for (const dir of ["closes/seen", "closes-archive"]) mkdirSync(join(state, dir), { recursive: true });
  const { check } = await import("./tool-health.mjs");
  await check(state, async (name) => (name === "claude" ? "Atlas: example - ✓ Connected" : ""));
  writeFileSync(join(state, "closes/a.md"), "Checks: skipped Atlas (needs a sign-in). Atlas was unavailable.");
  writeFileSync(join(state, "closes/seen/b.md"), "Atlas isn't signed in. WebSearch was unavailable.");
  writeFileSync(join(state, "closes-archive/c.md"), "Atlas needs you to sign in.");
  writeFileSync(
    join(state, "closes/d.md"),
    "GitHub's unavailable timestamp. Missing tests. Status unavailable. Found Undo missing. Time missing.",
  );
  const old = join(state, "closes-archive/e.md");
  writeFileSync(old, "Atlas was unavailable.");
  utimesSync(old, 1, 1);
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./tool-health.mjs", import.meta.url)), "closes", state],
    { encoding: "utf8" },
  );
  assert.deepEqual(result.stdout.trim().split(/\r?\n/), [
    "Atlas: 3 closes reported trouble in the last day. Tell the user now.",
    "WebSearch: 1 close reported trouble in the last day. Tell the user now.",
  ]);
});

test("only known tools and listed connections count, including past-tense reports", async (t) => {
  const state = tempFolder("health-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const { check, closeCounts } = await import("./tool-health.mjs");
  await check(state, async (name) => (name === "claude" ? "notes.plus: example - ✓ Connected" : ""));
  mkdirSync(join(state, "closes"));
  const cases = [
    "wasn't connected",
    "wasn’t available",
    "wasn't signed in",
    "needed a sign-in",
    "couldn't be reached",
    ", which needs a sign-in",
  ];
  for (const [i, phrase] of cases.entries())
    writeFileSync(join(state, `closes/${i}.md`), `WebFetch${phrase.startsWith(",") ? "" : " "}${phrase}.`);
  writeFileSync(
    join(state, "closes/other.md"),
    "notes.plus was unavailable. notesXplus was unavailable. Checkout needs a sign-in before you can pay. It was unavailable. Docker is missing. HQ is offline. What is missing? Copy was unavailable.",
  );
  assert.deepEqual(closeCounts(state, Date.now() + 1000), [
    { name: "notes.plus", count: 1, current: true },
    { name: "WebFetch", count: 6, current: true },
  ]);
});

test("two bad looks put one line per outage in the Inbox and a good one clears it", async (t) => {
  const state = tempFolder("health-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const { check } = await import("./tool-health.mjs");
  let active = true,
    looks = 0,
    healthy = false;
  const run = async (name) => {
    if (name === "hc")
      return JSON.stringify({ terminals: active ? [{ parent: process.env.HC_TERMINAL_ID, agent: "opencode" }] : [] });
    if (name === "claude") {
      looks++;
      const status = healthy ? "✓ Connected" : "! Needs authentication";
      return `atlas: https://example.org/private - ${status}\nparallel: example - ${healthy ? "√ Connected" : "× Failed to connect"}\nother: example - ${looks === 1 ? "× Failed to connect" : "✓ Connected"}`;
    }
    if (name === "opencode")
      return JSON.stringify([{ id: "openai", connections: healthy ? [{ type: "credential" }] : [] }]);
    if (name === "gh" && !healthy) throw Error("private");
    return "";
  };
  const alerts = () => JSON.parse(readFileSync(join(state, "tool-health.json"), "utf8")).alerts;
  const now = Date.now();
  writeFileSync(join(state, "builders.md"), "Astra, from `openai`");
  await check(state, run, now);
  assert.equal(looks, 1);
  assert.deepEqual(alerts(), []);
  await check(state, run, now + 5 * 60000);
  assert.equal(looks, 2);
  assert.equal(alerts().length, 4);
  assert.match(alerts().join(" "), /atlas.*\/mcp/i);
  assert.match(alerts().join(" "), /GitHub/);
  assert.match(alerts().join(" "), /Astra/);
  assert.match(alerts().join(" "), /search/i);
  assert.doesNotMatch(alerts().join(" "), /private|other/);
  await check(state, run, now + 6 * 60000);
  assert.equal(looks, 2);
  healthy = true;
  await check(state, run, now + 10 * 60000);
  assert.deepEqual(alerts(), []);
  assert.equal(looks, 3);
  await check(state, run, now + 30 * 60000);
  assert.equal(looks, 3);
  active = false;
  healthy = false;
  await check(state, run, Date.now() + 7400000);
  assert.doesNotMatch(alerts().join(" "), /Astra/);
});

test("an OpenCode worker calls for no OpenAI sign-in unless builders.md names it, also after an older warning", async (t) => {
  const state = tempFolder("health-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const { check } = await import("./tool-health.mjs");
  let listed = true;
  const run = async (name) => {
    if (name === "hc" && !listed) throw Error("timeout");
    if (name === "hc")
      return JSON.stringify({ terminals: [{ parent: process.env.HC_TERMINAL_ID, agent: "opencode" }] });
    if (name === "claude") return "atlas: example - ✓ Connected";
    return name === "opencode" ? "[]" : "";
  };
  const alerts = () => JSON.parse(readFileSync(join(state, "tool-health.json"), "utf8")).alerts;
  const now = Date.now();
  const look = async (minutes) => {
    await check(state, run, now + minutes * 60000);
    return alerts();
  };
  const own = join(state, "builders.md");
  writeFileSync(own, "Astra, from `openai`");
  await look(0);
  assert.match((await look(5)).join(" "), /OpenAI/);
  listed = false;
  rmSync(own);
  assert.deepEqual(await look(10), []);
  listed = true;
  writeFileSync(own, "The OpenAI plan is over. Sonnet is on trial.");
  await look(80);
  assert.deepEqual(await look(85), []);
  // A row counts through its last day, and no longer.
  const row = (days) =>
    writeFileSync(
      own,
      `| Tests | Astra from \`openai\` | ${new Date(now + days * 86400000).toLocaleDateString("sv")} |\n`,
    );
  row(-1);
  await look(150);
  assert.deepEqual(await look(155), []);
  row(1);
  await look(220);
  assert.match((await look(225)).join(" "), /OpenAI/);
});

test("a failed MCP list cannot clear a confirmed connection warning", async (t) => {
  const state = tempFolder("health-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const { check } = await import("./tool-health.mjs");
  const now = Date.now();
  const at = async (minutes, status) => {
    await check(
      state,
      async (name) => {
        if (name !== "claude") return '{"terminals":[]}';
        if (!status) throw Error("timeout");
        return `atlas: example - ${status}`;
      },
      now + minutes * 60000,
    );
    return JSON.parse(readFileSync(join(state, "tool-health.json"), "utf8")).alerts;
  };
  await at(0, "Disconnected");
  const warning = await at(6, "Disconnected");
  assert.equal(warning.length, 1);
  assert.deepEqual(await at(40), warning);
  assert.deepEqual(await at(46, "Disconnected"), warning);
  assert.deepEqual(await at(52, "Connected"), []);
});

test("only explicit MCP failures count, and only an authentication request calls for sign-in", async (t) => {
  const state = tempFolder("health-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const { check } = await import("./tool-health.mjs");
  const ask = async (name) =>
    name === "claude"
      ? [
          "one: example - ⊘ Disabled",
          "two: example - Pending approval",
          "three: example - Ready",
          "four: example - Checking authentication",
          "five: example - Disconnected",
          "six: example - ! Needs authentication",
        ].join("\n")
      : "";
  const now = Date.now();
  await check(state, ask, now);
  await check(state, ask, now + 5 * 60000);
  const { alerts } = JSON.parse(readFileSync(join(state, "tool-health.json"), "utf8"));
  assert.equal(alerts.length, 2);
  assert.match(alerts[0], /^five is disconnected/);
  assert.match(alerts[1], /^six needs you to sign in/);
});

for (const [reason, expected] of [
  ["The token in example is invalid.\ndial tcp: connection refused", /Check your connection/],
  ["Refresh token for example was rejected", /gh auth login/],
]) {
  test(`GitHub explains ${reason.split("\n").at(-1)}`, async (t) => {
    const state = tempFolder("health-");
    t.after(() => rmSync(state, { recursive: true, force: true }));
    const { check } = await import("./tool-health.mjs");
    const ask = async (name) => {
      if (name === "gh") throw Object.assign(Error("failed"), { stderr: reason });
      return name === "hc" ? '{"terminals":[]}' : "atlas: example - ✓ Connected";
    };
    const now = Date.now();
    await check(state, ask, now);
    await check(state, ask, now + 5 * 60000);
    const { alerts } = JSON.parse(readFileSync(join(state, "tool-health.json"), "utf8"));
    assert.match(alerts[0], expected);
  });
}

test("a short outage clears before confirmation and a network error never asks for a login", async (t) => {
  const state = tempFolder("health-");
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const { check } = await import("./tool-health.mjs");
  const now = Date.now();
  let network = true,
    auth = false,
    looks = 0;
  const ask = async (name) => {
    if (name === "hc") return '{"terminals":[]}';
    if (name === "gh") {
      looks++;
      if (auth) throw Error("You are not logged into any GitHub hosts.");
      if (network) throw Error("proxy: connection refused");
    }
    return `atlas: example - ${network ? "× Failed to connect" : "✓ Connected"}`;
  };
  const at = async (minutes, start = false) => {
    await check(state, ask, now + minutes * 60000, start);
    return JSON.parse(readFileSync(join(state, "tool-health.json"), "utf8")).alerts;
  };
  assert.deepEqual(await at(0), []);
  assert.deepEqual(await at(1, true), []);
  assert.equal(looks, 1);
  network = false;
  assert.deepEqual(await at(5), []);
  network = true;
  assert.deepEqual(await at(65), []);
  const down = await at(70);
  assert.equal(down.length, 2);
  assert.doesNotMatch(down.join(" "), /login|sign.in|proxy/i);
  network = false;
  auth = true;
  assert.deepEqual(
    await at(75),
    down.filter((message) => message.startsWith("GitHub")),
    "the first change of cause isn't a recovery",
  );
  const confirmed = await at(80);
  assert.match(confirmed.join(" "), /gh auth login/);
  assert.deepEqual(await at(140, true), confirmed, "a confirmed outage survives a gap between waits");
  assert.deepEqual(await at(140 + 24 * 60, true), [], "after a day without checks it needs confirmation again");
  assert.deepEqual(await at(146 + 24 * 60), confirmed);
  auth = false;
  assert.deepEqual(await at(190 + 24 * 60), []);
});

test("full screen that Claude turned off is named, with the way back", async (t) => {
  const state = tempFolder("health-");
  const home = tempFolder("health-home-");
  t.after(() => [state, home].forEach((folder) => rmSync(folder, { recursive: true, force: true })));
  mkdirSync(join(home, ".claude2"));
  writeFileSync(join(home, ".claude.json"), "{}");
  const { check } = await import("./tool-health.mjs");
  let version = "2.1.358";
  const run = async (name, flag) =>
    name !== "claude" ? "" : flag === "--version" ? `${version} (Claude Code)` : "No MCP servers configured";
  const now = Date.now();
  const alerts = async (at) => {
    await check(state, run, at, false, home);
    return JSON.parse(readFileSync(join(state, "tool-health.json"), "utf8")).alerts;
  };
  assert.deepEqual(await alerts(now), []);
  writeFileSync(join(home, ".claude2", ".claude.json"), '{"fullscreenAutoDisabled":{"version":"2.1.358"}}');
  await alerts(now + 2 * 3600000);
  assert.deepEqual(await alerts(now + 2 * 3600000 + 6 * 60000), [
    "Claude turned full screen off on the second account after starts that didn't finish. Type /tui fullscreen in a claude2 session.",
  ]);
  // Claude Code counts failed starts for each version, so a mark from an older one holds nothing back.
  version = "2.1.359";
  assert.deepEqual(await alerts(now + 4 * 3600000), []);
  // Fixing the first account must not leave its notice standing in the second's place.
  const mark = `{"fullscreenAutoDisabled":{"version":"${version}"}}`;
  writeFileSync(join(home, ".claude.json"), mark);
  writeFileSync(join(home, ".claude2", ".claude.json"), mark);
  await alerts(now + 6 * 3600000);
  assert.equal((await alerts(now + 6 * 3600000 + 6 * 60000)).length, 2);
  writeFileSync(join(home, ".claude.json"), "{}");
  assert.deepEqual(await alerts(now + 8 * 3600000), [
    "Claude turned full screen off on the second account after starts that didn't finish. Type /tui fullscreen in a claude2 session.",
  ]);
});
