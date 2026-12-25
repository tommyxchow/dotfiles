// Tests for cloud-sessions, each in a throwaway home folder. Run: node --test bin/cloud-sessions.test.mjs
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import {
  LOOK_MS,
  QUIET_MS,
  answerFor,
  listNow,
  lookIn,
  newsOf,
  questionFor,
  repoOf,
  scan,
  sessionsNow,
  unreadOf,
} from "./cloud-sessions.mjs";

const MIN = 60_000,
  NOW = Date.parse("2026-12-25T20:00:00Z");
const row = (name, status, type = "cloud") => ({ name, ref: name.slice(0, 3), type, status });
const answer = (at, rows, total = rows.length) =>
  JSON.stringify({ timestamp: new Date(at).toISOString(), toolUseResult: { sections: [{ total, rows }], notes: [] } });
const look = (at, ...rows) => ({
  at,
  whole: true,
  rows: rows.map(([title, status, since = at]) => ({ title, ref: title, status, since })),
});
const noted = (name, ago, more = {}) => ({
  id: `session_${name}`,
  name,
  title: name,
  goal: "",
  started: NOW - ago * MIN,
  ...more,
});
const states = (from, now = NOW) => sessionsNow(from, now).map(({ name, state }) => `${name} ${state}`);

test("a look is a ListAgents answer that names a cloud session, and nothing that only talks of one", () => {
  const { rows, whole } = lookIn(
    answer(NOW, [row("lists\u001b[2J", "running"), row("hq", "busy", "interactive"), row("old", "idle")]),
  );
  assert.deepEqual(
    rows.map(({ title, status }) => `${title} ${status}`),
    ["lists [2J running", "old idle"],
  );
  assert.equal(whole, true);
  assert.equal(lookIn(answer(NOW, [row("lists", "running")], 40)).whole, false, "a page of a longer list");
  assert.equal(lookIn(answer(NOW, [row("hq", "busy", "interactive")])), null, "a session with no way to the cloud");
  assert.equal(
    lookIn(JSON.stringify({ timestamp: "2026-12-25T20:00:00Z", message: answer(NOW, [row("a", "running")]) })),
    null,
    "one that quotes an answer",
  );
  assert.equal(lookIn('{"type":"cloud","sections":'), null);
});

test("the logs are read on from where they were, the newest look wins, and how long one has stood so is kept", () => {
  const projects = tempFolder("cloud-"),
    log = path.join(projects, "p/one.jsonl"),
    other = path.join(projects, "p/two.jsonl"),
    now = Date.now();
  mkdirSync(path.dirname(log));
  writeFileSync(log, `{"a":1}\n${answer(now - 9000, [row("lists", "requires_action")])}\n`);
  const first = scan(projects, {}, now);
  assert.equal(first.look.rows[0].since, now - 9000);
  writeFileSync(other, `${answer(now - 5000, [row("lists", "requires_action")])}\n`);
  const half = answer(now - 1000, [row("lists", "running")]);
  appendFileSync(log, half.slice(0, 40));
  const second = scan(projects, first, now);
  assert.deepEqual([second.look.at, second.look.rows[0].since], [now - 5000, now - 9000]);
  appendFileSync(log, `${half.slice(40)}\n`);
  const third = scan(projects, second, now);
  assert.deepEqual([third.look.rows[0].status, third.look.rows[0].since], ["running", now - 1000]);
  assert.deepEqual(scan(projects, third, now), third, "nothing new");
});

test("one that waits on you leads, the rest stay in the order they started, and a finished one leaves", () => {
  const all = [noted("first", 90), noted("second", 60), noted("third", 30)];
  assert.deepEqual(states({ noted: all }), ["first null", "second null", "third null"], "nobody has looked");
  assert.deepEqual(
    states({
      noted: all,
      look: look(NOW - MIN, ["first", "running"], ["second", "idle"], ["third", "requires_action"]),
    }),
    ["third needs", "first running"],
  );
  assert.deepEqual(states({ noted: all, look: look(NOW - MIN, ["first", "running"]) }), ["first running"], "gone");
  const part = { ...look(NOW - MIN, ["first", "running"]), whole: false };
  assert.equal(states({ noted: all, look: part }).length, 3, "one page doesn't say the others are gone");
});

test("a look from before it started or last pushed says nothing of it", () => {
  const one = noted("lists", 10),
    from = { noted: [one], look: look(NOW - 5 * MIN, ["lists", "requires_action"]) };
  assert.deepEqual(states({ ...from, look: look(NOW - 20 * MIN, ["lists", "idle"]) }), ["lists null"]);
  assert.deepEqual(states(from), ["lists needs"]);
  const github = { [one.id]: { push: { at: NOW - MIN } } };
  assert.deepEqual(states({ ...from, github }), ["lists null"], "it pushed since, so somebody answered it");
});

test("one whose pull request closed is over, and so is one nobody has heard of for half a day", () => {
  const one = noted("lists", 10);
  assert.deepEqual(states({ noted: [one], github: { [one.id]: { over: NOW - MIN } } }), []);
  assert.deepEqual(
    states({ noted: [one], github: { [one.id]: { over: one.started - MIN } } }),
    ["lists null"],
    "an old one of the same branch",
  );
  assert.deepEqual(states({ noted: [noted("lists", QUIET_MS / MIN + 1)] }), []);
});

test("one that goes on after its pull request closed is back, by a look from after that", () => {
  const one = noted("lists", 100),
    github = { [one.id]: { over: NOW - 50 * MIN } };
  const after = (at, status) => states({ noted: [one], github, look: look(at, ["lists", status]) });
  assert.deepEqual(after(NOW - MIN, "requires_action"), ["lists needs"]);
  assert.deepEqual(after(NOW - 60 * MIN, "requires_action"), []);
  assert.deepEqual(after(NOW - MIN, "idle"), []);
});

test("a look from right after its start says what it saw, once, but not that it's over", () => {
  const one = noted("lists", 1);
  const soon = (...rows) => states({ noted: [one], look: look(one.started + 5000, ...rows) });
  assert.deepEqual(soon(["lists", "requires_action"]), ["lists needs"]);
  assert.deepEqual(soon(["lists", "idle"]), ["lists null"]);
  assert.deepEqual(soon(["other", "idle"]), ["lists null"]);
});

test("only an idle one is over, whatever else the cloud calls one", () => {
  const one = noted("lists", 10);
  assert.deepEqual(states({ noted: [one], look: look(NOW - MIN, ["lists", "pending"]) }), ["lists running"]);
});

test("one nobody noted is listed while it runs or waits, with the page of them all", () => {
  const found = sessionsNow(
    {
      noted: [noted("lists", 10)],
      look: look(NOW - MIN, ["lists", "running"], ["Panels trial", "requires_action"], ["Old", "idle"]),
    },
    NOW,
  );
  assert.deepEqual(
    found.map(({ id, name, url }) => [id, name, url]),
    [
      [null, "Panels trial", "https://claude.ai/code/"],
      ["session_lists", "lists", "https://claude.ai/code/session_lists"],
    ],
  );
});

test("of two with one title the later one has the row that runs", () => {
  assert.deepEqual(
    sessionsNow(
      {
        noted: [noted("lists", 300, { id: "session_old" }), noted("lists", 10, { id: "session_new" })],
        look: look(NOW - MIN, ["lists", "idle"], ["lists", "running"]),
      },
      NOW,
    ).map(({ id }) => id),
    ["session_new"],
  );
});

test("HQ hears once of each that waits, and is asked to look when the last look is old", () => {
  const waits = { id: "session_a", name: "lists", state: "needs", since: 5, started: NOW - 90 * MIN, url: "https://x" },
    first = newsOf({ at: NOW - MIN, sessions: [waits] }, {}, true, NOW);
  assert.deepEqual(first.lines, ["lists: waits on the person, who can only answer it at https://x"]);
  assert.deepEqual(newsOf({ at: NOW - MIN, sessions: [waits] }, first.told, true, NOW).lines, []);
  assert.equal(newsOf({ at: NOW, sessions: [{ ...waits, since: 6 }] }, first.told, true, NOW).lines.length, 1, "again");

  const runs = { ...waits, state: "running" },
    old = { at: NOW - LOOK_MS, sessions: [runs] },
    asked = newsOf(old, {}, true, NOW);
  assert.match(asked.lines[0], /^look: nobody has looked at lists for 20 minutes/);
  assert.deepEqual(newsOf(old, asked.told, true, NOW + MIN).lines, [], "asked just now");
  assert.equal(newsOf(old, asked.told, true, NOW + LOOK_MS).lines.length, 1);
  assert.deepEqual(newsOf(old, {}, false, NOW).lines, [], "no tool to look with");
  const fresh = { at: NOW - 300 * MIN, sessions: [{ ...runs, started: NOW - MIN }] };
  assert.deepEqual(newsOf(fresh, {}, true, NOW).lines, [], "it only just started");
  assert.deepEqual(newsOf({ at: null, sessions: [] }, {}, true, NOW).lines, []);
  const told = { waits: ["session_a 5"] };
  assert.deepEqual(newsOf({ ...old, sessions: [waits] }, told, true, NOW).lines, [], "it only waits on the person");
  const both = { at: NOW - 30 * MIN, sessions: [waits, { ...runs, name: "new", started: NOW - 5000 }] };
  assert.deepEqual(newsOf(both, told, true, NOW).lines, [], "the one that runs only just started");
});

test("one that ended an hour ago is unread until a session here asks for its words", () => {
  const ended = (ago) => look(NOW - MIN, ["lists", "idle", NOW - ago * MIN]),
    names = (from) => unreadOf({ noted: [noted("lists", 300)], ...from }, NOW).map(({ name }) => name),
    since = (by = {}) => ({ from: NOW - 200 * MIN, by });
  assert.deepEqual(names({ look: ended(70), reads: since() }), ["lists"]);
  assert.deepEqual(names({ look: ended(50), reads: since() }), [], "too soon");
  assert.deepEqual(names({ look: ended(70), reads: since({ session_lists: NOW - 60 * MIN }) }), [], "read");
  assert.deepEqual(
    names({ look: ended(70), reads: since({ session_lists: NOW - 71 * MIN }) }),
    [],
    "read right before",
  );
  assert.deepEqual(names({ look: ended(70), reads: since({ session_lists: NOW - 100 * MIN }) }), ["lists"], "halfway");
  assert.deepEqual(names({ look: ended(250), reads: since() }), [], "from before reads were kept");
  assert.deepEqual(names({ look: look(NOW - MIN, ["lists", "running"]), reads: since() }), [], "it still runs");
  assert.deepEqual(names({ look: null, reads: since() }), []);
});

test("the logs say when each session's words were last asked for", () => {
  const { projects, log } = (() => {
    const home = tempFolder("cloud-reads-"),
      folder = path.join(home, "projects/one");
    mkdirSync(folder, { recursive: true });
    return { projects: path.join(home, "projects"), log: path.join(folder, "a.jsonl") };
  })();
  const asks = (at, id, type = "tool_use") =>
    `${JSON.stringify({ timestamp: new Date(at).toISOString(), message: { content: [{ type, name: "mcp__claude-code-remote__list_events", input: { session_id: id } }] } })}\n`;
  writeFileSync(log, asks(NOW - 9 * MIN, "session_a") + asks(NOW - 5 * MIN, "session_a") + asks(NOW, "../x"));
  const first = scan(projects, {}, NOW);
  assert.deepEqual(first.reads, { from: NOW, by: { session_a: NOW - 5 * MIN } });
  appendFileSync(log, asks(NOW, "session_b") + asks(NOW, "session_a", "text"));
  const next = scan(projects, first, NOW + MIN);
  assert.deepEqual(next.reads, { from: NOW, by: { session_a: NOW - 5 * MIN, session_b: NOW } }, "read on from there");
});

test("GitHub is asked for all of them in one question, with no name inside it", () => {
  const { query, fields } = questionFor([
    { repo: { owner: "me", repo: "app" }, branch: "me/a" },
    { repo: { owner: "me", repo: "site" }, branch: "me/b" },
  ]);
  assert.match(query, /s0: repository.*s1: repository/s);
  assert.doesNotMatch(query, /me\/a|app|site/);
  assert.deepEqual(fields.slice(4), ["o1=me", "r1=site", "q1=refs/heads/me/b", "b1=me/b"]);
});

test("a commit from before the session started isn't its push", () => {
  const said = (at, closedAt = null) => ({
    ref: { target: { committedDate: new Date(at).toISOString(), messageHeadline: "fix: it", url: "https://c" } },
    pullRequests: { nodes: [{ number: 7, title: "Fix it", url: "https://p", isDraft: true, closedAt }] },
  });
  assert.deepEqual(answerFor(said(NOW), { started: NOW - MIN }), {
    push: { at: NOW, title: "fix: it", url: "https://c" },
    pr: { number: 7, title: "Fix it", url: "https://p", draft: true },
    over: null,
  });
  assert.equal(answerFor(said(NOW - 2 * MIN), { started: NOW - MIN }).push, null);
  const closed = answerFor(said(NOW, "2026-12-25T20:00:00Z"), { started: NOW - MIN });
  assert.deepEqual([closed.pr, closed.over], [null, NOW]);
  assert.deepEqual(answerFor({ ref: null, pullRequests: { nodes: [] } }, { started: 1 }), {
    push: null,
    pr: null,
    over: null,
  });
});

test("a remote's address names its server and repo, without a sign-in that's in it", () => {
  const app = { host: "github.com", owner: "me", repo: "my.app" };
  for (const remote of [
    "https://github.com/me/my.app.git",
    "git@github.com:me/my.app.git",
    "ssh://git@github.com:22/me/my.app.git\n",
  ])
    assert.deepEqual(repoOf(remote), app, remote);
  assert.equal(repoOf("https://me:secret@example.com/me/my.app").host, "example.com");
  assert.equal(repoOf("/home/me/app"), null);
  assert.equal(repoOf(""), null);
});

// The installer links it into ~/.local/bin, where a shell on macOS runs only an executable file.
test("git keeps the command executable", () => {
  const said = execFileSync("git", ["-C", import.meta.dirname, "ls-files", "-s", "cloud-sessions.mjs"], {
    encoding: "utf8",
  });
  assert.match(said, /^100755 /);
});

test("two that write at once both have their answer", async () => {
  const home = tempFolder("cloud-home-"),
    dir = path.join(home, ".claude/projects/p");
  mkdirSync(dir, { recursive: true });
  const script = path.join(import.meta.dirname, "cloud-sessions.mjs");
  const run = `import { listNow } from ${JSON.stringify(pathToFileURL(script).href)};
    import { writeFileSync } from "node:fs";
    for (let i = 0; i < 150; i++) {
      writeFileSync(${JSON.stringify(path.join(dir, "PID.jsonl"))}.replace("PID", process.pid), "x".repeat(i) + "\\n");
      await listNow(${JSON.stringify(home)});
    }`;
  const ends = await Promise.all(
    [1, 2].map(
      () =>
        new Promise((resolve) =>
          execFile(process.execPath, ["--input-type=module", "-e", run], (error, _out, said) => resolve(error && said)),
        ),
    ),
  );
  assert.deepEqual(ends, [null, null]);
});

test("a home with nothing in it has none", async () => {
  assert.deepEqual(await listNow(tempFolder("cloud-home-"), { asks: true }), { at: null, sessions: [], unread: [] });
});
