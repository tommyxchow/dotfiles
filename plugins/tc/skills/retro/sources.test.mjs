import assert from "node:assert/strict";
import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { SOURCES, raisedIn, sourceRows } from "./sources.mjs";
import { check } from "../hq/tool-health.mjs";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";

const HOUR = 3600e3,
  since = new Date(2026, 11, 6, 5).getTime(),
  window = { since, until: since + 24 * HOUR },
  at = (hour) => since + hour * HOUR,
  iso = (hour) => new Date(at(hour)).toISOString();
const homes = [];
after(() => homes.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
function home(files = {}) {
  const dir = tempFolder("retro-sources-");
  homes.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}
const lines = (...all) => all.map((one) => JSON.stringify(one)).join("\n") + "\n";
const nothing = { jobs: [], crons: [], comments: 0, clouds: 0, refused: 0, replies: [], stretches: [] };
const rows = async (more) => {
  const found = await sourceRows({ window, now: at(20), repos: [], data: nothing, home: home(), ...more });
  return Object.fromEntries(found.map(({ name, says }) => [name, says]));
};

test("a source nobody can read says so, and the others still count", async () => {
  const says = await rows({
    repos: ["o/app"],
    gh: async () => {
      throw new Error("offline");
    },
  });
  assert.match(says["GitHub runs"], /^couldn't read/);
  assert.match(says["Herdr's drawing errors"], /^couldn't read/);
  assert.match((await rows())["GitHub runs"], /^couldn't read: .*no GitHub repo/);
  assert.equal(says["Background jobs"], "none");
  assert.equal(Object.keys(says).length, SOURCES.length);
});

test("failed runs are counted by workflow over every repo, with the first one's time", async () => {
  const runs = {
    "o/app": [
      { conclusion: "failure", workflowName: "check", createdAt: iso(3) },
      { conclusion: "failure", workflowName: "check", createdAt: iso(2) },
      { conclusion: "success", workflowName: "check", createdAt: iso(1) },
    ],
    "o/site": [{ conclusion: "timed_out", workflowName: "deploy", createdAt: iso(4) }],
  };
  const asked = { repos: ["o/app", "o/site"], gh: async (repo) => runs[repo] };
  assert.equal((await rows(asked))["GitHub runs"], "3 of 4 failed, first 7:00am: app check 2, site deploy 1");
  assert.equal(
    (await rows({ ...asked, gone: 2, gh: async () => [] }))["GitHub runs"],
    "none; 2 folders are gone or have no GitHub repo, so one may be missing",
  );
});

test("a full page of runs says there may be more", async () => {
  const says = await rows({
    repos: ["o/app"],
    gh: async () =>
      Array.from({ length: 1000 }, () => ({ conclusion: "success", workflowName: "a", createdAt: iso(1) })),
  });
  assert.equal(says["GitHub runs"], "0 of 1000 failed, and there may be more");
});

test("tools that failed come from HQ's check and that day's closes, even after a recovery", async () => {
  const folder = home(),
    state = join(folder, ".local/state/hq"),
    failed = async () => (await rows({ home: folder }))["Tools that failed"];
  assert.equal(await failed(), "none");
  mkdirSync(state, { recursive: true });
  const ask = async (name) => (name === "claude" ? "atlas: private-address - ✗ Failed to connect" : "");
  await check(state, ask, at(1));
  await check(state, ask, at(1.1));
  assert.equal(await failed(), "atlas (HQ check)");
  for (const [dir, hour] of [
    ["closes", 0],
    ["closes/seen", 4],
    ["closes-archive", 6],
    ["closes", 24],
    ["closes", -1],
  ]) {
    mkdirSync(join(state, dir), { recursive: true });
    const file = join(state, dir, `${hour}.md`);
    writeFileSync(file, "atlas was unavailable. atlas was offline. WebFetch was missing.");
    utimesSync(file, new Date(at(hour)), new Date(at(hour)));
  }
  assert.equal(await failed(), "atlas (HQ check, 3 closes), WebFetch (3 closes)");
  await check(state, ask, at(25));
  assert.equal(await failed(), "atlas (3 closes), WebFetch (3 closes)");
});

test("Herdr's own records are read for that day only, and one that began late says since when", async () => {
  const says = await rows({
    home: home({
      ".local/state/herdr-errors.jsonl": lines(
        { panel: "tc-docs", says: "out of memory", first: iso(-9), last: iso(-8), count: 9 },
        { panel: "tc-tabs", says: "no room", first: iso(-9), last: iso(6), count: 900 },
        {
          ...{ panel: "tc-files", says: "null", first: iso(-9), last: iso(6), count: 70 },
          ...{ counted: iso(-9), days: { "2026-12-05": 65, "2026-12-06": 5 } },
        },
        {
          ...{ panel: "tc-home", says: "null", first: iso(-9), last: iso(6), count: 80 },
          ...{ counted: iso(5), days: { "2026-12-06": 6 } },
        },
        { panel: "tc-side", says: "draw cut off", first: iso(2), last: iso(6), count: 4 },
      ),
      ".local/state/herdr-freezes.jsonl": lines({
        ...{ day: "2026-12-06", since: iso(7), count: 12, seconds: 1, longest: 2400 },
        hours: { 12: 3, 20: 9 },
      }),
      ".local/state/herdr-leftovers.jsonl": lines(
        { at: at(3), what: "stuck hc label", programs: 2 },
        { at: at(-3), what: "old", programs: 1 },
      ),
    }),
  });
  assert.equal(
    says["Herdr's drawing errors"],
    "4 kinds, 1 new that day, first 7:00am: tc-home, null (6 since 10:00am), tc-files, null (5), tc-side, draw cut off (4), and 1 more",
  );
  assert.equal(
    says["Window freezes"],
    "12 over 100ms, 1 over a second, longest 2.4s, most of them 8pm to 9pm (9); counted from 12:00pm",
  );
  assert.equal(says["Programs left running"], "1 ended: stuck hc label");
});

test("jobs, scheduled ones, comments, the cloud and a full computer come from the sessions", async () => {
  const says = await rows({
    data: {
      ...nothing,
      jobs: ["completed", "failed", "killed", "low memory", "low memory", "stopped"],
      crons: [
        { ran: true, due: true },
        { ran: false, due: true },
        { ran: false, due: false },
      ],
      comments: 3,
      clouds: 2,
      refused: 4,
      replies: [{ took: 200e3 }, { took: 30e3 }, { took: null }],
      stretches: [
        { from: at(1), to: at(3), started: 5 },
        { from: at(4), to: at(4.1), started: 0 },
      ],
    },
  });
  assert.equal(says["Background jobs"], "6 ended, 1 failed, 2 stopped for low memory, 2 stopped otherwise");
  assert.equal(says["Scheduled jobs"], "3 set, 1 never seen to run");
  assert.equal(says["Comments in Docs"], "3");
  assert.equal(says["Cloud sessions"], "2 started");
  assert.equal(says["This computer"], "2 jobs stopped for low memory, 4 starts put off as too busy");
  assert.equal(says["HQ's replies"], "3 messages, 1 with no words back yet, usually 3m, 1 over a minute");
  assert.match(
    (
      await rows({
        data: {
          ...nothing,
          stretches: [{ from: at(1), to: at(3), started: 5 }],
          openCode: { missed: "database couldn't be read" },
        },
      })
    )["Autopilot"],
    /5 workers started, OpenCode's not counted$/,
  );
  assert.equal(says["Autopilot"], "1 stretch of 15 minutes or more, 2h 0m in all, 5 workers started");
});

test("a doc written that day and never opened in Herdr is named", async () => {
  const dir = home({
    ".config/herdr-app/docs-read.json": JSON.stringify({ "~/docs/seen/plan.md": {} }),
    "docs/seen/plan.md": "a",
    "docs/dark-mode/plan.md": "b",
  });
  const says = await rows({ home: dir, window: { since: Date.now() - HOUR, until: Date.now() + HOUR } });
  assert.equal(says["Docs never opened"], "1 of 2 written: dark-mode");
  const before = await rows({ home: dir, now: Date.now(), window: { since: 0, until: Date.now() - HOUR } });
  assert.equal(before["Docs never opened"], "none; 2 changed since then and not counted");
});

test("what the user had to point out is found when it's asked as a question too", () => {
  const raised = [
    "why haven't you fixed the footer?",
    "How come the other fonts didn't get one?",
    "There's no skeletons anywhere. Did you forget about those?",
    "It seems like responses still take a while to respond.",
    "Why do I keep getting notifications about a run that failed?",
    "It doesn't look right. Is it just me?",
    "why is it not using our mockup system?",
    "let's review the docs for bugs like this",
    "I thought we fixed that way back.",
    "this check mark looks weird",
  ];
  for (const text of raised) assert.ok(raisedIn(text), text);
  for (const text of ["what font is this?", "nice, push it when ready", "a", "How does the reset work?", "505a 506a"])
    assert.equal(raisedIn(text), "", text);
  assert.equal(raisedIn("Nice. The top is fine. How come the foot isn't? Thanks."), "How come the foot isn't?");
});
