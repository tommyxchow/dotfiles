// Tests for cloud-sessions, each in a throwaway home folder. Run: node --test bin/cloud-sessions.test.mjs
import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { STEPS } from "../herdr-app/shared/steps.js";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import {
  LOOK_MS,
  NOTE_STEPS,
  QUIET_MS,
  answerFor,
  cloudOf,
  handOver,
  listNow,
  joined,
  lookIn,
  newsOf,
  nextNote,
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
// A home where the cloud is as `cloud` says, or as it is with no file.
const homeWith = (cloud) => {
  const home = tempFolder("cloud-home-");
  if (cloud === undefined) return home;
  mkdirSync(path.join(home, ".config"), { recursive: true });
  writeFileSync(
    path.join(home, ".config/cloud-sessions.json"),
    typeof cloud === "string" ? cloud : JSON.stringify(cloud),
  );
  return home;
};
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

test("an idle one stays under the rest until its last words are read, since it can wait for something", () => {
  const all = [noted("review", 300), noted("walks", 200), noted("lists", 100)],
    idle = look(NOW - MIN, ["review", "idle", NOW - 40 * MIN], ["walks", "idle", NOW - 12 * MIN], ["lists", "running"]),
    since = (by = {}, from = NOW - 250 * MIN) => ({ from, by });
  assert.deepEqual(states({ noted: all, look: idle, reads: since() }), ["lists running", "review idle", "walks idle"]);
  const [, first] = sessionsNow({ noted: all, look: idle, reads: since() }, NOW);
  assert.deepEqual(
    [first.since, first.seen],
    [NOW - 40 * MIN, NOW - MIN],
    "since when it's idle, not since it started",
  );
  const read = (by) => states({ noted: all, look: idle, reads: since(by) });
  assert.deepEqual(read({ session_review: NOW - 30 * MIN }), ["lists running", "walks idle"], "read");
  assert.deepEqual(read({ session_review: NOW - 50 * MIN }).length, 3, "read while it still ran");
  assert.deepEqual(states({ noted: all, look: idle, reads: since({}, NOW - 5 * MIN) }), ["lists running"], "long over");
  const github = (at) => ({ session_review: at });
  assert.equal(
    states({ noted: all, look: idle, reads: since(), github: github({ over: NOW - 20 * MIN }) }).length,
    2,
    "its pull request closed",
  );
  // It went on and stopped again with nobody looking between, so what was read was something else.
  const again = {
    noted: all,
    look: idle,
    reads: since({ session_review: NOW - 30 * MIN }),
    github: github({ push: { at: NOW - 10 * MIN } }),
  };
  assert.deepEqual(states(again), ["lists running", "review idle", "walks idle"]);
  assert.equal(sessionsNow(again, NOW).find(({ name }) => name === "review").since, NOW - 10 * MIN);
});

test("an idle one asks HQ for no look and holds its wait no longer", () => {
  const idle = { id: "session_a", name: "lists", state: "idle", since: NOW - 90 * MIN, started: NOW - 200 * MIN };
  assert.deepEqual(newsOf({ at: NOW - 60 * MIN, sessions: [idle] }, {}, true, NOW).lines, []);
  const home = withOne({ cloud: "claude" }),
    log = path.join(home, ".claude/projects/p/one.jsonl"),
    says = (status) => {
      mkdirSync(path.dirname(log), { recursive: true });
      appendFileSync(log, `${answer(Date.now() + 5 * MIN, [row("lists", status)])}\n`);
      return ran(home, ["wait"]).code;
    };
  assert.equal(says("running"), 3);
  assert.equal(says("idle"), 1);
  assert.equal(JSON.parse(ran(home, ["list"]).out).sessions[0].state, "idle");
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

test("one that needs you stays, marked, until it's answered or over", () => {
  const one = noted("lists", (3 * QUIET_MS) / MIN),
    since = NOW - 2 * QUIET_MS,
    asks = { noted: [one], look: look(since, ["lists", "requires_action"]) };
  assert.deepEqual(states(asks), ["lists needs"], "however long nobody looked");
  assert.deepEqual(states({ ...asks, noted: [] }), ["lists needs"], "also one nobody noted");
  assert.deepEqual(states({ ...asks, noted: [], look: look(since, ["lists", "running"]) }), []);
  assert.deepEqual(states({ ...asks, github: { [one.id]: { over: NOW - MIN } } }), [], "its pull request closed");
  assert.deepEqual(states({ ...asks, github: { [one.id]: { push: { at: NOW - MIN } } } }), ["lists null"], "answered");

  // One page of a longer list says nothing of the ones it leaves out.
  const page = (at, whole = false) => ({ at, whole, rows: [{ title: "types", ref: "types", status: "running" }] }),
    after = (...looks) => looks.reduce(joined, asks.look),
    named = (from) => sessionsNow({ noted: [one], look: from }, NOW).filter(({ name }) => name === "lists");
  const [left] = named(after(page(since + MIN), page(since + 2 * MIN)));
  assert.deepEqual([left?.state, left?.since, left?.seen], ["needs", since, since], "last seen when it was");
  assert.deepEqual(named(after(page(since + MIN, true))), []);
  const late = after(page(since + MIN), page(since + QUIET_MS + 60 * MIN));
  assert.equal(named(late)[0]?.state, "needs", "nor do two of them, half a day apart");
  const week = after(page(since + MIN), page(since + 8 * 24 * 60 * MIN));
  assert.ok(!week.rows.some(({ title }) => title === "lists"), "a week with no look that shows it");
  const renamed = { ...page(since + MIN), rows: [{ title: "lists, better", ref: "lists", status: "running" }] };
  assert.deepEqual(
    after(renamed).rows.map(({ title }) => title),
    ["lists, better"],
    "one with a new name isn't two",
  );
  assert.deepEqual(states({ ...asks, look: look(NOW - 8 * 24 * 60 * MIN, ["lists", "requires_action"]) }), []);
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
  const again = newsOf({ ...old, sessions: [waits] }, told, true, NOW);
  assert.match(again.lines.join(), /^look: nobody has looked at lists/, "only a look says whether it was answered");
  assert.deepEqual(newsOf({ ...old, sessions: [waits] }, again.told, true, NOW + MIN).lines, [], "asked just now");
});

test("HQ is asked less and less often to look at one that waits, when no look comes of it", () => {
  const waits = { id: "session_a", name: "lists", state: "needs", since: 5, started: NOW - 90 * MIN, url: "https://x" },
    asks = (sessions, days) => {
      let told = {},
        many = 0;
      for (let now = NOW; now < NOW + days * 24 * 60 * MIN; now += 5 * MIN) {
        const said = newsOf({ at: NOW - LOOK_MS, sessions }, told, true, now);
        told = said.told;
        many += said.lines.filter((line) => line.startsWith("look:")).length;
      }
      return { many, told };
    };
  const { many, told } = asks([waits], 3);
  assert.ok(many >= 5 && many <= 12, `${many} times in three days`);
  assert.equal(asks([{ ...waits, state: "running" }], 1).many, 72, "one that runs as often as ever");
  const looked = NOW + 5 * 24 * 60 * MIN;
  const next = newsOf({ at: looked, sessions: [waits] }, told, true, looked + LOOK_MS);
  assert.match(next.lines.join(), /look:/, "a look starts it anew");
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
  assert.deepEqual(fields.slice(5), ["o1=me", "r1=site", "q1=refs/heads/me/b", "b1=me/b", "n1=cloud-notes:me/b.json"]);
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
    note: null,
  });
  assert.equal(answerFor(said(NOW - 2 * MIN), { started: NOW - MIN }).push, null);
  const closed = answerFor(said(NOW, "2026-12-25T20:00:00Z"), { started: NOW - MIN });
  assert.deepEqual([closed.pr, closed.over], [null, NOW]);
  assert.deepEqual(answerFor({ ref: null, pullRequests: { nodes: [] } }, { started: 1 }), {
    push: null,
    pr: null,
    over: null,
    note: null,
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

// ---- the note a session leaves of how it stands

const noteAt = (at, more = {}) => ({ at, step: "build", since: at, done: [], waits: false, says: "Building", ...more });
test("a session's own note is read with its push, and only a whole one of its own time", () => {
  const read = (note, started = NOW - 60 * MIN) =>
    answerFor(
      { ref: null, note: note && { text: typeof note === "string" ? note : JSON.stringify(note) } },
      { started },
    ).note;
  const its = noteAt(NOW - MIN, { since: NOW - 9 * MIN, done: ["plan"], waits: true, says: "Runs the tests" });
  assert.deepEqual(read(its), its);
  assert.deepEqual(
    read({ at: NOW, step: "review" }),
    noteAt(NOW, { step: "review", says: null }),
    "what it leaves out",
  );
  const odd = read({ ...its, since: NOW + 5, done: ["shipped", "plan", 7], says: `a\u001b[2J${"b".repeat(300)}` });
  assert.deepEqual([odd.since, odd.done], [its.at, ["plan"]]);
  assert.ok(odd.says.length <= 90 && odd.says.startsWith("a [2J"), odd.says);
  for (const none of [
    null,
    "",
    "{",
    "[]",
    "null",
    { ...its, step: "dance" },
    { ...its, at: "now" },
    { ...its, at: String(its.at) },
    { ...its, at: [its.at] },
    { ...its, at: NOW - 61 * MIN },
    { ...its, at: Date.now() + 60 * MIN },
  ])
    assert.equal(read(none), null, JSON.stringify(none));
});

test("a note newer than the look takes its place, and one that says something is heard from", () => {
  const push = null,
    pr = null,
    over = null,
    of = (note, seen, ago = 90) =>
      sessionsNow(
        {
          noted: [noted("lists", ago)],
          look: seen,
          reads: { from: 0, by: {} },
          github: { session_lists: { push, pr, over, note } },
        },
        NOW,
      );
  const idle = look(NOW - 30 * MIN, ["lists", "idle"]),
    fresh = noteAt(NOW - 5 * MIN);
  assert.deepEqual(
    of(fresh, idle).map(({ state, note }) => [state, note]),
    [[null, fresh]],
    "it went on since",
  );
  const [stopped] = of(noteAt(NOW - 40 * MIN, { waits: true }), idle);
  assert.deepEqual([stopped.state, stopped.note.waits], ["idle", true], "it stopped since, and still says what for");
  assert.equal(of(noteAt(NOW - 11 * 60 * MIN), null, 14 * 60).length, 1, "quiet for less than twelve hours");
  assert.equal(of(null, null, 14 * 60).length, 0);
});

test("a note keeps since when its step began and which are behind it", () => {
  const first = nextNote(null, { step: "build", waits: false, says: "Builds" }, 100),
    same = nextNote(first, { step: "build", waits: true, says: "Waits for its tests" }, 200),
    on = nextNote(same, { step: "review", waits: false, says: "A review reads it" }, 300),
    back = nextNote(on, { step: "build", waits: false, says: "Fixes what it found" }, 400);
  assert.deepEqual(same, { at: 200, step: "build", since: 100, done: [], waits: true, says: "Waits for its tests" });
  assert.deepEqual([on.since, on.done], [300, ["build"]]);
  assert.deepEqual([back.since, back.done], [400, []], "what it goes back to isn't behind it, nor what comes after");
  assert.deepEqual(nextNote("nonsense", { step: "uat", waits: false, says: "Tries it" }, 5).done, []);
});

test("its steps are the sidebar's", () => {
  assert.deepEqual(
    NOTE_STEPS,
    STEPS.map(({ id }) => id),
  );
});

const git = (folder, ...words) =>
  execFileSync("git", ["-C", folder, ...words], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
// A repo on a server of its own, and `count` checkouts of it.
function checkouts(count) {
  const at = tempFolder("cloud-notes-"),
    server = path.join(at, "server");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", server]);
  return Array.from({ length: count }, (_, i) => {
    const folder = path.join(at, `c${i}`);
    execFileSync("git", ["clone", "-q", server, folder], { stdio: "ignore" });
    git(folder, "config", "user.name", "Someone");
    git(folder, "config", "user.email", "someone@users.noreply.github.com");
    writeFileSync(path.join(folder, "mine.txt"), "not committed");
    return { folder, server };
  });
}
const notes = (folder, words) =>
  new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, "note", ...words], { cwd: folder, encoding: "utf8" }, (error, out, err) =>
      resolve({ code: error?.code ?? 0, out, err }),
    );
  });

test("a session leaves its note on a branch of its own, and its checkout stays as it was", async () => {
  const [{ folder, server }] = checkouts(1);
  assert.equal((await notes(folder, ["me/lists", "plan", "Reads the list's code"])).code, 0);
  const { code, out, err } = await notes(folder, ["me/lists", "build", "--waits", "Waits", "for its tests"]);
  assert.deepEqual([code, err], [0, ""], out);
  const said = JSON.parse(git(server, "show", "cloud-notes:me/lists.json"));
  assert.deepEqual([said.step, said.done, said.waits, said.says], ["build", ["plan"], true, "Waits for its tests"]);
  assert.equal(git(server, "log", "--format=%s", "-1", "cloud-notes"), "note: me/lists is at build");
  assert.equal(git(folder, "status", "--short"), "?? mine.txt");
  assert.equal(git(server, "branch", "--format=%(refname:short)"), "cloud-notes");
});

test("an old notes branch from a different fetch remote is checked before it goes to the push destination", async () => {
  const [{ folder, server }] = checkouts(1);
  const destination = checkouts(1)[0].server;
  git(folder, "commit", "--allow-empty", "-qm", ["qwert", "9876"].join("-").toUpperCase());
  git(folder, "push", "origin", "HEAD:refs/heads/cloud-notes");
  git(folder, "remote", "set-url", "--push", "origin", destination);
  assert.equal((await notes(folder, ["me/lists", "plan", "Reads"])).code, 1);
  assert.equal(git(destination, "branch"), "");
  assert.ok(git(server, "branch"));
});

test("ordinary words get through, also on a branch the cloud named itself", async () => {
  const [{ folder }] = checkouts(1);
  for (const says of [
    "Fixes 2 of 5: the cart's list, 1.5 times as fast (v2.1)",
    "Waits for its tests, 12-minute run.",
  ]) {
    const { code, err } = await notes(folder, ["claude/cloud-session-status-tj50bz", "build", says]);
    assert.equal(code, 0, err);
  }
});

test("notes that go at the same moment all get there", async () => {
  const all = checkouts(4),
    done = await Promise.all(all.map(({ folder }, i) => notes(folder, [`me/job-${i}`, "build", `Job ${i}`])));
  assert.deepEqual(
    done.map(({ code }) => code),
    [0, 0, 0, 0],
    done.map(({ err }) => err).join(""),
  );
  assert.equal(git(all[0].server, "ls-tree", "-r", "--name-only", "cloud-notes").split("\n").length, 4);
});

test("a note that says too much, or that GitHub refuses, goes nowhere and stops nobody", async () => {
  const [{ folder, server }] = checkouts(1);
  for (const words of [
    ["me/lists", "build", "See session_01AbcDefGhi"],
    ["me/lists", "build", "Session 01AbcDefGhiJklMnoPqr"],
    ["me/lists", "build", "Key 7Hk2-9fQx-Lm3p-Zt8w"],
    ["me/lists", "build", "See 3f2b8c1e-1a2b-4c3d-9e8f-001122334455"],
    ["me/lists", "build", "Reads /home/someone/notes"],
    ["me/lists", "build", 'In "/Users/someone/notes"'],
    ["me/lists", "build", "Reads home/someone/notes"],
    ["me/lists", "build", "Reads C:\\Users\\someone"],
    ["me/lists", "build", "Reads ~someone"],
    ["me/lists", "build", "Reads $HOME"],
    ["me/lists", "build", "Reads %APPDATA%"],
    ["me/lists", "build", "See https://claude.ai/code"],
    ["me/lists", "build", "See example.com"],
    ["me/lists", "build", "Runs on 10.0.0.12"],
    ["me/session_01AbcDefGhi", "build", "Builds"],
    ["me/lists", "build", `Ask ${["someone", "corp-mail.io"].join("@")}`],
    ["me/lists", "build"],
    ["me/lists", "dance", "Dances"],
    ["../lists", "build", "Builds"],
    ["-f", "build", "Builds"],
  ]) {
    const { code, err } = await notes(folder, words);
    assert.equal(code, 1, words.join(" "));
    assert.match(err, /Go on with the work\.\n$/, words.join(" "));
  }
  assert.equal(git(server, "branch"), "");
  git(folder, "remote", "set-url", "origin", path.join(server, "gone"));
  const { code, err } = await notes(folder, ["me/lists", "build", "Builds"]);
  assert.equal(code, 1);
  assert.match(err, /Go on with the work\.\n$/);
  // Git names the address that asks for a password, and a cloud's can have its sign-in in it.
  const asksWho = createServer((_, res) => res.writeHead(401, { "www-authenticate": 'Basic realm="x"' }).end());
  await new Promise((done) => asksWho.listen(0, "127.0.0.1", done));
  git(folder, "remote", "set-url", "origin", `http://a-sign-in@127.0.0.1:${asksWho.address().port}/me/site`);
  git(folder, "config", "credential.helper", "");
  const refused = await notes(folder, ["me/lists", "build", "Builds"]);
  asksWho.close();
  assert.equal(refused.code, 1);
  assert.match(refused.err, /127\.0\.0\.1/);
  assert.doesNotMatch(refused.err, /a-sign-in/);
});

// The installer links it into ~/.local/bin, where a shell on macOS runs only an executable file.
test("git keeps the command executable", () => {
  const said = execFileSync("git", ["-C", import.meta.dirname, "ls-files", "-s", "cloud-sessions.mjs"], {
    encoding: "utf8",
  });
  assert.match(said, /^100755 /);
});

test("two that write at once both have their answer", async () => {
  const home = homeWith({ cloud: "claude" }),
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
  const home = homeWith({ cloud: "claude" });
  const { checked, ...found } = await listNow(home, { asks: true });
  assert.ok(checked);
  assert.deepEqual(found, { at: null, sessions: [], unread: [] });
});

// ---- which cloud this computer has

const SCRIPT = path.join(import.meta.dirname, "cloud-sessions.mjs");
// The command as a shell runs it, in that home, as { code, out, err }.
const ran = (home, words, input = "") => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, ...words], {
    env: { ...process.env, HOME: home, USERPROFILE: home },
    encoding: "utf8",
    input,
  });
  return { code: status, out: stdout, err: stderr };
};
// A made-up system's program in that home, as the words that run it.
const program = (home, name, code) => {
  const file = path.join(home, `${name}.mjs`);
  writeFileSync(file, code);
  return [process.execPath, file];
};
// One with a session of Claude's that runs, so what's quiet is so for the setting.
const withOne = (cloud) => {
  const home = homeWith(cloud);
  mkdirSync(path.join(home, ".local/state/cloud-sessions/noted"), { recursive: true });
  const one = { ...noted("lists", 0), started: Date.now() - MIN };
  writeFileSync(path.join(home, ".local/state/cloud-sessions/noted/session_lists.json"), JSON.stringify(one));
  return home;
};

test("with no file the cloud is off, and so it is with one that says nothing clear", () => {
  assert.match(cloudOf(homeWith()).off, /isn't there/);
  assert.match(cloudOf(homeWith({ cloud: "off" })).off, /says so/);
  for (const wrong of [
    "claude",
    "null",
    "[]",
    "",
    {},
    { cloud: true },
    { cloud: "Claude" },
    { cloud: {} },
    { cloud: { start: "my-start" } },
    { cloud: { start: [] } },
    { cloud: { start: ["", "x"] } },
    { cloud: { start: ["my-start", 2] } },
    { cloud: { start: ["my-start"], list: "my-list" } },
    { cloud: { list: ["my-list"] } },
  ])
    assert.match(cloudOf(homeWith(wrong)).off ?? "on", /can't be read/, JSON.stringify(wrong));
});

test("a file that turns it on says which, also as Windows PowerShell saves one", () => {
  assert.deepEqual(cloudOf(homeWith({ cloud: "claude" })), { claude: true });
  assert.deepEqual(cloudOf(homeWith('\uFEFF{"cloud": "claude"}\r\n')), { claude: true });
  assert.deepEqual(cloudOf(homeWith({ cloud: { start: ["a", "b"] } })), { start: ["a", "b"], list: null });
});

test("the cloud's own name is what everyone reads, short and in one line whatever it was", async () => {
  const named = (name, cloud = "claude") => cloudOf(homeWith({ cloud, name })).name;
  assert.equal(named("Boxes"), "Boxes");
  assert.equal(named(' The "$(touch x)"\n `box`\u001b '), 'The "$(touch x)" `box`');
  assert.equal(named("Bo🙂".repeat(30)), `${"Bo🙂".repeat(13)}…`);
  assert.equal(named("👨‍👩‍👧 Bo\u202exes"), "👨‍👩‍👧 Bo xes", "a joined emoji stays whole");
  assert.equal(named("👨‍👩‍👧".repeat(50)), `${"👨‍👩‍👧".repeat(39)}…`);
  for (const none of [undefined, "", "  ", "\u200d", 7, {}, null])
    assert.ok(!("name" in cloudOf(homeWith({ cloud: "claude", name: none }))));

  assert.deepEqual(ran(homeWith({ cloud: "claude", name: "Boxes" }), ["which"]).out, "claude\nBoxes\n");
  assert.match(
    ran(homeWith({ cloud: "off", name: "Boxes" }), ["which"]).err,
    /^Boxes is off on this computer, .* turns Boxes on\.\n$/,
  );
  assert.equal((await listNow(withOne({ cloud: "claude", name: "Boxes" }))).sessions[0].place, "Boxes");

  const home = homeWith(),
    one = { id: "1", name: "nav", url: "https://box.example/1", state: "needs" },
    list = program(home, "list", `console.log(${JSON.stringify(JSON.stringify({ sessions: [one] }))})`);
  mkdirSync(path.join(home, ".config"));
  writeFileSync(
    path.join(home, ".config/cloud-sessions.json"),
    JSON.stringify({ name: "Boxes", cloud: { start: ["a"], list } }),
  );
  assert.match(ran(home, ["wait"]).out, /^nav: waits in Boxes on the person, who can only answer it at /);

  const over = withOne({ cloud: "claude", name: "Boxes" }),
    kept = path.join(over, ".local/state/cloud-sessions"),
    now = Date.now();
  writeFileSync(
    path.join(kept, "noted/session_lists.json"),
    JSON.stringify({ ...noted("lists", 0), started: now - 300 * MIN }),
  );
  writeFileSync(
    path.join(kept, "look.json"),
    JSON.stringify({
      files: {},
      look: look(now - MIN, ["lists", "idle", now - 70 * MIN]),
      reads: { from: now - 200 * MIN, by: {} },
    }),
  );
  assert.match(ran(over, ["unread"]).out, /last words of lists, which ended in Boxes over an hour ago: /);
});

test("`which` names the cloud, or says in one line why there's none and what to do", () => {
  assert.deepEqual(ran(homeWith({ cloud: "claude" }), ["which"]), { code: 0, out: "claude\n", err: "" });
  assert.deepEqual(ran(homeWith({ cloud: { start: ["a"] } }), ["which"]), { code: 0, out: "another\n", err: "" });
  const { code, out, err } = ran(homeWith(), ["which"]);
  assert.deepEqual([code, out], [1, ""]);
  assert.match(
    err,
    /^The cloud is off on this computer, .*\. Nothing was started, so start the task on this computer.*\n$/,
  );
});

test("the list says when GitHub last answered, or now where there's nothing to ask it", async () => {
  const home = withOne({ cloud: "claude" }),
    kept = path.join(home, ".local/state/cloud-sessions"),
    now = Date.now();
  assert.equal((await listNow(home, {}, now)).checked, now);
  const repo = { host: "github.com", owner: "me", repo: "app" };
  writeFileSync(
    path.join(kept, "noted/session_lists.json"),
    JSON.stringify({ ...noted("lists", 0), started: now - 30 * MIN, repo, branch: "me/lists" }),
  );
  assert.equal((await listNow(home, {}, now)).checked, null, "nobody has asked yet");
  // It was asked a minute ago, and gave no answer.
  writeFileSync(path.join(kept, "github.json"), JSON.stringify({ at: now - MIN, answered: now - 9 * MIN, by: {} }));
  assert.equal((await listNow(home, { asks: true }, now)).checked, now - 9 * MIN);
});

test("where the cloud is off the list and the wait are quiet, whatever ran before", async () => {
  assert.equal((await listNow(withOne({ cloud: "claude" }))).sessions.length, 1);
  assert.equal(ran(withOne({ cloud: "claude" }), ["wait", "--looks"]).code, 3);
  for (const cloud of [undefined, { cloud: "off" }, "{", { cloud: { start: ["a"] } }]) {
    const home = withOne(cloud);
    assert.deepEqual(await listNow(home, { asks: true }), { at: null, sessions: [], unread: [] });
    assert.deepEqual(ran(home, ["wait", "--looks"]), { code: 1, out: "", err: "" });
    assert.deepEqual(ran(home, ["unread"]), { code: 0, out: "", err: "" });
  }
});

test("another system's own list is what's shown, with nothing in it that could break a row", async () => {
  const home = homeWith(),
    url = "https://box.example/s/1",
    long = Date.now() - 60 * MIN,
    note = { at: long, step: "build", done: ["plan", "x"], waits: true, says: "Asks\n" };
  const list = {
    sessions: [
      { id: "1", name: "lists", url, started: long, goal: "It keeps\nits place", branch: "me/lists", more: 1 },
      {
        id: 2,
        name: "nav\u001b[2J",
        url,
        state: "needs",
        since: long,
        push: { title: 3 },
        pr: "x",
        repo: "shop",
        note,
      },
      {
        id: "3",
        name: "feed",
        url,
        state: "odd",
        started: long + MIN,
        repo: { host: "h", owner: "me", repo: "app" },
        push: { at: long, title: "fix: it", url },
        pr: { number: 4, title: "fix: it", url, draft: true },
      },
      { id: "4", name: "no page" },
      { id: "5", name: "a page that runs", url: "javascript:alert(1)" },
      { name: "no id", url },
      null,
    ],
  };
  const words = program(home, "list", `console.log(${JSON.stringify(JSON.stringify(list))})`);
  mkdirSync(path.join(home, ".config"));
  const setting = path.join(home, ".config/cloud-sessions.json");
  writeFileSync(setting, JSON.stringify({ cloud: { start: ["a"], list: words } }));
  const { sessions, unread, at } = await listNow(home, {}, NOW);
  assert.deepEqual([unread, at], [[], NOW]);
  assert.deepEqual(
    sessions.map(({ id, name, state }) => [id, name, state]),
    [
      ["2", "nav [2J", "needs"],
      ["1", "lists", "running"],
      ["3", "feed", "running"],
    ],
  );
  assert.deepEqual(sessions[0].note, {
    at: long,
    step: "build",
    since: long,
    done: ["plan"],
    waits: true,
    says: "Asks",
  });
  const none = { goal: null, repo: null, branch: null, push: null, pr: null, note: null },
    empty = { ...none, other: true, seen: NOW, title: "lists" };
  assert.deepEqual(sessions[1], {
    ...empty,
    ...{ id: "1", name: "lists", url, state: "running", started: long, since: long },
    ...{ goal: "It keeps its place", branch: "me/lists" },
  });
  assert.deepEqual([sessions[0].push, sessions[0].pr, sessions[0].repo, sessions[0].started], [null, null, null, null]);
  assert.deepEqual(sessions[2].pr, { number: 4, title: "fix: it", url, draft: true });
  assert.deepEqual(sessions[2].push, { at: long, title: "fix: it", url });
  assert.deepEqual(sessions[2].repo, { host: "h", owner: "me", repo: "app" });

  // HQ hears once that one waits, and is never sent to look with a tool that can't see them.
  const first = ran(home, ["wait", "--looks"]);
  assert.deepEqual([first.code, first.out], [0, `nav [2J: waits on the person, who can only answer it at ${url}\n`]);
  assert.deepEqual(ran(home, ["wait", "--looks"]), { code: 3, out: "", err: "" });
});

test("whoever can't wait long for a list isn't held up by a slow one", () => {
  const home = homeWith();
  mkdirSync(path.join(home, ".config"));
  const list = program(
    home,
    "list",
    "process.on('SIGTERM', () => {}); setTimeout(() => console.log('{\"sessions\": []}'), 20_000)",
  );
  writeFileSync(path.join(home, ".config/cloud-sessions.json"), JSON.stringify({ cloud: { start: ["a"], list } }));
  const began = Date.now();
  assert.equal(ran(home, ["list", "--soon"]).code, 2);
  assert.ok(Date.now() - began < 10_000);
});

test("a list that fails says so, and nothing is taken for none", async () => {
  const home = homeWith();
  mkdirSync(path.join(home, ".config"));
  const setting = path.join(home, ".config/cloud-sessions.json");
  const lists = (list) => writeFileSync(setting, JSON.stringify({ cloud: { start: ["a"], list } }));
  for (const [code, why] of [
    ["console.error('no way\\nin'); process.exit(1)", /list command failed: .*in$/m],
    ["console.log('hello')", /didn't print its sessions/],
    ["console.log('{}')", /didn't print its sessions/],
  ]) {
    lists(program(home, "list", code));
    const { code: end, err } = ran(home, ["wait"]);
    assert.equal(end, 2);
    assert.match(err, why);
  }
  lists([path.join(home, "none")]);
  assert.equal(ran(home, ["wait"]).code, 2);
});

test("a direct cloud handover can name only its own unlisted personal origin", () => {
  const home = homeWith();
  const start = program(home, "start", "console.log('box-1\\nhttps://box.example/s/1')");
  const repo = path.join(home, "checkout");
  const project = "tommyxchow/" + "imaginary-lilac";
  execFileSync("git", ["init", "-q", repo]);
  execFileSync("git", ["-C", repo, "remote", "add", "origin", `https://github.com/${project}.git`]);
  const brief = `See git@github.com:${project}.git`;
  assert.equal(handOver(home, start, { repo, brief }).id, "box-1");
  for (const tail of [` https://github.com/${project}-other`, " ticket " + "qfp-123"]) {
    assert.throws(() => handOver(home, start, { repo, brief: brief + tail }), {
      code: 1,
      message: /nothing was started/,
    });
  }
  execFileSync("git", ["-C", repo, "remote", "set-url", "origin", `https://example.com/${project}.git`]);
  assert.throws(() => handOver(home, start, { repo, brief }), { code: 1 });
});

test("another system's start is handed every word as it is, and its answer is the id and the page", () => {
  const home = homeWith(),
    got = path.join(home, "got.json"),
    setting = path.join(home, ".config/cloud-sessions.json");
  mkdirSync(path.join(home, ".config"));
  const starts = (code) => {
    const words = program(home, "start", code);
    writeFileSync(setting, JSON.stringify({ cloud: { start: [...words, "--size", "a b"] } }));
  };
  const hand = (...more) => ran(home, ["hand-over", ...more], brief);
  const brief = "- fix \"it\"; $(touch x) `y` 'z' %PATH% \\ /model\nsecond — é 🙂\n",
    goal = '/model lists "every" $HOME';
  starts(`import { readFileSync, writeFileSync } from "node:fs";
    writeFileSync(${JSON.stringify(got)}, JSON.stringify({ words: process.argv.slice(2), ...JSON.parse(readFileSync(0, "utf8")) }));
    console.log("box-1\\r\\nhttps://box.example/s/1\\r");`);
  const marker = ["TST", "7342"].join("-");
  for (const field of [0, 1, 2, 3, 4, 5]) {
    const args = ["lists", goal, "/a repo", "me/lists", "opus", "high"];
    args[field] = `folder/${marker}`;
    const blocked = hand(...args);
    assert.equal(blocked.code, 1);
    assert.ok(!blocked.err.includes(marker));
    assert.equal(existsSync(got), false);
  }
  assert.deepEqual(hand("lists", goal, "/a repo", "me/lists", "opus", "high"), {
    code: 0,
    out: "box-1\nhttps://box.example/s/1\n",
    err: "",
  });
  assert.deepEqual(JSON.parse(readFileSync(got, "utf8")), {
    ...{ words: ["--size", "a b"], name: "lists", goal, brief },
    ...{ repo: "/a repo", branch: "me/lists", model: "opus", effort: "high" },
  });

  const all = ["lists", goal, "/a", "me/lists", "opus", "high"];
  starts("console.log('box-1'); console.error('full\\nno room'); process.exit(7)");
  const failed = hand(...all);
  assert.deepEqual([failed.code, failed.out], [1, ""]);
  assert.match(failed.err, /nothing was started.*no room/s);
  // One that was stopped can have started it before, by its time or by too much to say, so nobody starts the task a second time.
  starts("process.on('SIGTERM', () => process.exit(1)); setInterval(() => {}, 1000)");
  const start = cloudOf(home).start;
  assert.throws(() => handOver(home, start, {}, 1000 / MIN), { code: 4, message: /may be running/ });
  starts("process.stderr.write('x'.repeat(40 << 20))");
  assert.equal(hand(...all).code, 4);
  // It ended well with no id or page, so one may be running.
  for (const said of ["", "box-1", "box-1\\nsoon", "a b\\nhttps://box.example/s/1", "box-1\\njavascript:alert(1)"]) {
    starts(`console.log("${said}")`);
    const { code, out, err } = hand(...all);
    assert.deepEqual([code, out], [4, ""], said);
    assert.match(err, /may be running/);
  }
  writeFileSync(setting, JSON.stringify({ cloud: { start: [path.join(home, "none")] } }));
  assert.equal(hand(...all).code, 1);
  // Nothing is handed over where the cloud is Claude's or off.
  for (const cloud of ["claude", "off"]) {
    writeFileSync(setting, JSON.stringify({ cloud }));
    assert.equal(hand(...all).code, 1);
  }
});
