// What keeps a person's words, killed halfway: the activity log, the docs' older versions, their copy on GitHub and the list of cloud
// sessions. A computer that goes off, a closed terminal and a hook's time limit all do that. Whatever a program said it had kept is there
// whole afterwards, and the next one works. Run: bun test ./bin/killed.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { dayIn, entriesIn } from "../herdr-app/shared/activity.js";
import { at, computer, HISTORY, sent } from "./docs-backup.fixture.mjs";

const ACTIVITY = at("./activity.mjs"),
  CLOUD = at("./cloud-sessions.mjs");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs a script, and kills it after `ms` when it's still at it. Whether it got to its end, with what it printed.
function run(env, args, ms = 60_000) {
  const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let said = "";
  for (const each of [child.stdout, child.stderr]) each.on("data", (some) => (said += some));
  const late = setTimeout(() => child.kill("SIGKILL"), ms);
  return new Promise((resolve) =>
    child.on("close", (code) => {
      clearTimeout(late);
      resolve({ done: code === 0, code, said });
    }),
  );
}
// Kills `args(i)` at one moment after another, from its start to past its end, as long as a whole run takes here. Each is told of.
async function killedAt(env, args, times) {
  const began = performance.now();
  assert.equal((await run(env, args(0))).code, 0);
  const whole = performance.now() - began,
    ends = [true];
  for (let i = 1; i <= times; i++) ends.push((await run(env, args(i), (whole * 1.2 * i) / times)).done);
  assert.ok(ends.includes(false), "some were killed");
  return ends;
}
const logOf = (c) => {
  const dir = path.join(c.env.HOME, ".local", "state", "activity");
  return entriesIn(
    fs
      .readdirSync(dir)
      .filter(dayIn)
      .sort()
      .map((name) => fs.readFileSync(path.join(dir, name), "utf8")),
  );
};

test("what the log was given is in it the moment that's said, even when the program is killed right then", async (t) => {
  const c = computer(t);
  // Long enough to cross a disk block, so half a write would show.
  const code = `import { append } from ${JSON.stringify(pathToFileURL(ACTIVITY).href)};
    const { WHO: who, TIMES: times } = process.env;
    for (let i = 0; i < times; i++)
      append({ id: who + "-" + i, kind: "shipped", title: "Entry " + i, more: "x".repeat(30_000) });
    process.kill(process.pid, "SIGKILL");`;
  for (let times = 1; times <= 12; times++) {
    const who = `after-${times}`;
    assert.ok(!(await run({ ...c.env, WHO: who, TIMES: times }, ["--input-type=module", "-e", code])).done);
    const its = logOf(c).filter((entry) => entry.id.startsWith(`${who}-`));
    assert.equal(its.length, times);
    assert.ok(its.every((entry) => entry.more.length === 30_000));
  }
});

test("a command that adds to the log is whole or not there, and never takes another with it", async (t) => {
  const c = computer(t),
    story = "y".repeat(5000);
  const ends = await killedAt(c.env, (i) => [ACTIVITY, "add", "shipped", `Entry number ${i}`, "--more", story], 12);
  assert.ok((await run(c.env, [ACTIVITY, "add", "shipped", "The last one"])).done);
  const kept = logOf(c);
  for (const [i, done] of ends.entries()) {
    const its = kept.filter((entry) => entry.title === `Entry number ${i}`);
    assert.ok(done ? its.length === 1 : its.length <= 1, `${i}: ${its.length}`);
    assert.ok(its.every((entry) => entry.more === story));
  }
  assert.ok(kept.some((entry) => entry.title === "The last one"));
});

// The locks a killed one left are two days old, as when the computer was off. On a Mac or Linux its git command goes on for a moment without it.
async function later(folder) {
  await wait(500);
  const then = new Date(Date.now() - 48 * 3_600_000);
  for (const name of fs.readdirSync(folder, { recursive: true }))
    if (/(^|[./\\])lock$|\.clearing$/.test(name)) fs.utimesSync(path.join(folder, name), then, then); // A send's is just `lock`.
}

test("the docs' older versions stay readable through killed saves, and the next save has the newest", async (t) => {
  const c = computer(t),
    history = path.join(c.env.HOME, ".local", "state", "docs-history"),
    git = (...args) => execFileSync("git", ["-C", c.docs, ...args], { encoding: "utf8", env: c.env });
  const began = performance.now();
  c.doc("nav/plan.md", "version 0\n");
  assert.ok((await run(c.env, [HISTORY, "save"])).done);
  const whole = performance.now() - began,
    TIMES = 10,
    saved = [0];
  let killed = 0;
  for (let i = 1; i <= TIMES; i++) {
    c.doc("nav/plan.md", `version ${i}\n`);
    c.doc(`nav/new-${i}.md`, "x".repeat(20_000));
    if ((await run(c.env, [HISTORY, "save"], (whole * 1.2 * i) / TIMES)).done) saved.push(i);
    else killed++;
    await later(history);
  }
  assert.ok(killed > 0, "some were killed");
  c.doc("nav/plan.md", "the newest\n");
  const last = await run(c.env, [HISTORY, "save"]);
  assert.ok(last.done, last.said);
  assert.equal(git("show", "HEAD:nav/plan.md"), "the newest\n");
  for (let i = 1; i <= TIMES; i++) assert.equal(git("show", `HEAD:nav/new-${i}.md`).length, 20_000);
  const older = git("log", "--format=%H", "--", "nav/plan.md")
    .trim()
    .split("\n")
    .map((commit) => git("show", `${commit}:nav/plan.md`));
  assert.deepEqual(
    saved.filter((i) => !older.includes(`version ${i}\n`)),
    [],
  );
  git("fsck", "--full", "--no-dangling");
});

test("a copy on GitHub is made up for after killed sends, with nothing of the days before gone", async (t) => {
  const c = computer(t),
    began = performance.now();
  sent(c);
  const whole = performance.now() - began,
    TIMES = 6;
  let killed = 0;
  for (let i = 1; i <= TIMES; i++) {
    c.doc("nav/plan.md", `version ${i}\n`);
    c.note(`note-${i}.md`, "n".repeat(5000));
    if (!(await run(c.env, [at("./docs-backup.mjs"), "send"], (whole * 1.1 * i) / TIMES)).done) killed++;
    await later(c.state("."));
  }
  assert.ok(killed > 0, "some were killed");
  c.doc("nav/plan.md", "the newest\n");
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "the newest");
  assert.equal(c.files("memory").length, 1 + TIMES);
  const first = c.git("rev-list", "--max-parents=0", "docs");
  assert.equal(c.git("show", `${first}:nav/plan.md`), "one");
  c.git("fsck", "--full", "--no-dangling");
});

test("a cloud session is on the list whole or not at all, and the ones before it stay", async (t) => {
  const c = computer(t),
    dir = path.join(c.env.HOME, ".local", "state", "cloud-sessions", "noted"),
    goal = "g".repeat(5000);
  const ends = await killedAt(
    c.env,
    (i) => [CLOUD, "add", `session_${i}`, `name-${i}`, `Title ${i}`, goal, c.docs, `me/branch-${i}`],
    12,
  );
  const kept = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")));
  assert.ok(kept.every((one) => one.goal === goal));
  for (const [i, done] of ends.entries())
    if (done) assert.equal(kept.filter((one) => one.name === `name-${i}`).length, 1, String(i));
});
