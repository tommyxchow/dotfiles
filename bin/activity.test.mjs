// Tests for activity.mjs and herdr-app/shared/activity.js. Run: node --test bin/activity.test.mjs
import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs, {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { format } from "node:util";
import { append, dayTimes, entriesOn, leaves, main, storyIn } from "./activity.mjs";
import {
  KEEP_DAYS,
  answersIn,
  askLine,
  asksOf,
  begunIn,
  mayWaitFor,
  heardIn,
  waitsFor,
  isSettledBy,
  uncarded,
  dayIn,
  dayOf,
  entriesIn,
  firstDay,
  linesIn,
  nowLive,
  pushesIn,
  summariesOf,
} from "../herdr-app/shared/activity.js";
import { clock } from "../herdr-app/shared/format.js";
import { AWAY, awayEdition, frontIn, linesUnder, withoutFront } from "../herdr-app/shared/today-front.js";
import { nodeAs } from "../herdr-app/test/node-as.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const SCRIPT = fileURLToPath(new URL("activity.mjs", import.meta.url));
// The log leaves out all of /tmp, which is where Linux makes temp folders. Another one there, as on a Mac, so the
// checkouts made here count as work.
if (process.platform === "linux") process.env.TMPDIR = "/var/tmp";
const temp = () => tempFolder("activity-");
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const line = (fields) =>
  JSON.stringify({ id: "a", at: new Date(at(19, 15)).toISOString(), kind: "shipped", title: "A title", ...fields });
const only = (...lines) => entriesIn([lines.join("\n")]);

// Every command runs on this clock, which starts at noon on 12/19, since a test that ran over midnight would find its first
// entries on the day before.
const realNow = Date.now.bind(Date);
let ahead = at(19, 12) - realNow();
mock.method(Date, "now", () => realNow() + ahead);
after(() => mock.restoreAll());
// The same clock for a program of its own.
const clocked = () => ({
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=data:text/javascript,const%20now=Date.now;Date.now=()=>now()+(${ahead})`,
});

// Each command has a home folder of its own, and is outside Herdr unless told otherwise.
const setting = (home, env) => ({ ...process.env, HOME: home, USERPROFILE: home, HC_TERMINAL_ID: "", ...env });
const logIn = (home) => join(home, ".local/state/activity");
function program(args, { home = temp(), input = "", env = {}, cwd } = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    input,
    cwd,
    env: { ...setting(home, env), ...clocked() },
  });
  return { ...r, home, log: logIn(home) };
}
// The same command without a program of its own, which takes a tenth of a second to start, and this file runs hundreds.
function cli(args, { home = temp(), input = "", env = {}, cwd } = {}) {
  const said = { stdout: "", stderr: "" },
    was = { env: { ...process.env }, cwd: process.cwd() },
    become = (env) => {
      for (const name of Object.keys(process.env)) if (!(name in env)) delete process.env[name];
      Object.assign(process.env, env);
    },
    { readFileSync: read } = fs;
  const stands = [
    mock.method(console, "log", (...words) => (said.stdout += `${format(...words)}\n`)),
    mock.method(console, "error", (...words) => (said.stderr += `${format(...words)}\n`)),
    mock.method(fs, "readFileSync", (file, ...how) => (file === 0 ? input : read(file, ...how))),
  ];
  ahead += 1; // Two commands are never in one millisecond, as two programs aren't.
  try {
    become(setting(home, env));
    if (cwd) process.chdir(cwd);
    return { status: main(args), ...said, home, log: logIn(home) };
  } finally {
    process.chdir(was.cwd);
    become(was.env);
    for (const stand of stands) stand.mock.restore();
  }
}

test("listing requests, ideas and their order leaves activity watchers quiet", async () => {
  const home = temp(),
    log = logIn(home),
    seen = [];
  mkdirSync(log, { recursive: true });
  const start = Promise.withResolvers(),
    end = Promise.withResolvers(),
    timeout = Promise.withResolvers();
  const watch = fs.watch(log, (_event, name) => {
    if (name === "start") start.resolve();
    else if (name === "end") end.resolve();
    else seen.push(name);
  });
  const timer = setTimeout(() => timeout.reject(new Error("the watcher missed the control write")), 5000);
  try {
    // A Mac can still report creation of the watched directory. Drain setup before measuring the reads.
    writeFileSync(join(log, "start"), "");
    await Promise.race([start.promise, timeout.promise]);
    seen.length = 0;
    for (const args of [["ask"], ["ask", "list"], ["idea"], ["ask", "order"]])
      assert.equal(cli(args, { home }).status, 0);
    writeFileSync(join(log, "end"), "");
    await Promise.race([end.promise, timeout.promise]);
    assert.deepEqual(seen, []);
  } finally {
    clearTimeout(timer);
    watch.close();
  }
});

test("skipped offers need a change, and an open request can't be offered again", () => {
  const home = temp(),
    run = (...args) => cli(["idea", ...args], { home }),
    offer = () => run("Sort the shelves", "It takes two trips");
  const id = offer().stdout.trim();
  assert.match(run().stdout, /open.*Sort the shelves.*It takes two trips/);
  assert.notEqual(offer().status, 0);
  assert.equal(run("skip", id).status, 0);
  assert.match(run().stdout, /skipped.*Sort the shelves/);
  assert.match(offer().stderr, /--changed/);
  const fresh = run("Sort the shelves", "One trip", "--changed", "The cart arrived");
  assert.equal(fresh.status, 0);
  assert.match(run().stdout, /open.*The cart arrived/);
  assert.notEqual(run("start", id).status, 0);
  run("skip", fresh.stdout.trim());
  assert.notEqual(run("Sort the shelves", "One trip", "--changed", "The cart arrived").status, 0);
  const again = run("Sort the shelves", "One trip", "--changed", "The aisle reopened");
  assert.equal(again.status, 0);
  cli(["ask", "Sort the shelves", "next"], { home });
  assert.notEqual(run("start", again.stdout.trim()).status, 0);
  assert.doesNotMatch(run().stdout, /open/);
  assert.match(offer().stderr, /request/);
});

test("a week gone by expires an offer without skipping it; a skip outlasts the log", () => {
  const home = temp(),
    offer = (...args) => cli(["idea", ...args], { home }),
    day = 86400_000;
  const old = ahead;
  try {
    offer("skip", offer("Sweep", "Dust").stdout.trim());
    offer("Sort", "One trip");
    ahead += 7 * day;
    assert.doesNotMatch(offer().stdout, /Sort/);
    assert.equal(offer("Sort", "One trip").status, 0);
    ahead += KEEP_DAYS * day;
    assert.equal(cli(["ask", "Move the cart", "next"], { home }).status, 0);
    assert.match(offer("Sweep", "Dust").stderr, /--changed/);
  } finally {
    ahead = old;
  }
});

test("Start with no HQ makes one ordinary waiting request with the idea's words and source", () => {
  const home = temp(),
    run = (...args) => cli(["idea", ...args], { home }),
    id = run("Sort the shelves", "It takes two trips").stdout.trim(),
    start = () => run("start", id, "--press=one");
  assert.equal(start().stdout.trim(), "1");
  assert.equal(start().stdout.trim(), "1");
  assert.equal(run().stdout, "");
  const log = readFileSync(join(logIn(home), "2026-12-19.jsonl"), "utf8");
  assert.deepEqual(
    asksOf(linesIn([log])).map(({ stands, title, more, offer }) => [stands, title, more, offer]),
    [["next", "Sort the shelves", "It takes two trips", id]],
  );
  assert.equal(cli(["ask", "order", "1", "first"], { home }).status, 0);
  assert.equal(linesIn([readFileSync(join(logIn(home), "2026-12-19.jsonl"), "utf8")]).at(-1).offer, id);
  cli(["ask", "1", "working", "Halfway"], { home });
  const [working] = asksOf(linesIn([readFileSync(join(logIn(home), "2026-12-19.jsonl"), "utf8")]));
  assert.deepEqual(
    [working.offer, working.said, working.more],
    [id, "Sort the shelves · It takes two trips", "Halfway"],
  );
  for (const flags of [[], ["--full"], ["--json"]])
    assert.match(cli(["find", "shelves", ...flags], { home }).stdout, /Started from Ideas/);
  assert.equal(cli(["ask", "1", "dropped", "--own"], { home }).status, 0);
  assert.match(cli(["ask"], { home }).stdout, /Sort the shelves.*Started from Ideas/);
});

test("a deadline in an idea's reason doesn't delay Start, but a later schedule does", () => {
  const home = temp(),
    run = (...args) => cli(args, { home });
  for (const [title, why] of [
    ["Renew the npm token", "It expires on January 9, and publishing stops after 1/9"],
    ["Check the route", "Starting January 20 the bridge closes"],
  ]) {
    const id = run("idea", title, why).stdout.trim(),
      n = run("idea", "start", id).stdout.trim();
    assert.ok(run("ask", "order").stdout.includes(why), title);
    assert.equal(run("ask", "order", n, "first").status, 0);
    assert.equal(run("ask", n, "next", "From tomorrow").status, 0);
    assert.equal(run("ask", "order").stdout, "");
  }
});

test("rewording a started idea keeps its deadline out of the schedule, even in the next day's copy", () => {
  const home = temp(),
    run = (...args) => cli(args, { home }),
    why = "It expires on January 9, and publishing stops after 1/9",
    old = ahead;
  try {
    for (const [flag, title] of [
      ["--words", "Renew the npm token"],
      ["--said", "Check the calendar"],
    ]) {
      const id = run("idea", title, why).stdout.trim(),
        n = run("idea", "start", id).stdout.trim();
      assert.equal(run("ask", n, flag, flag === "--words" ? "Renew npm's publish token" : "Check the dates").status, 0);
      assert.match(run("ask", "order").stdout, new RegExp(`^${n}  `, "m"));
      assert.equal(run("ask", "order", n, "first").status, 0);
    }
    ahead += 86_400_000;
    run("idea", "New day", "Sort the shelves");
    const copy = join(logIn(home), "2026-12-20.jsonl");
    assert.deepEqual(
      asksOf(linesIn([readFileSync(copy, "utf8")])).map((one) => one.reason),
      [why, why],
    );
    rmSync(join(logIn(home), "2026-12-19.jsonl"));
    assert.equal(run("ask", "order").stdout.trim().split("\n").length, 2);
    assert.equal(run("ask", "1", "next", "From tomorrow").status, 0);
    assert.doesNotMatch(run("ask", "order").stdout, /^1  /m);
  } finally {
    ahead = old;
  }
});

test("ask order checks the worker's project here and in the cloud before allowing a move", () => {
  const { home, env } = inHerdr({
    terminals: [
      { address: "t2", name: "nav", state: "live", agent: "claude" },
      { address: "t3", name: "labels", state: "live", agent: "claude" },
    ],
  });
  const folder = join(home, ".config/herdr-app");
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "shared.json"),
    JSON.stringify({
      "tc.projects": { active: ["dotfiles", "shop"], of: { t2: "shop", t3: "dotfiles" }, names: {} },
      "tc.home.work": {
        at: Date.now(),
        cloud: [
          { name: "Sort", stands: "working", repo: { repo: "dotfiles" } },
          { name: "pack", stands: "working", repo: { repo: "shop" } },
        ],
      },
    }),
  );
  const ask = (...args) => cli(["ask", ...args], { home, env, cwd: home });
  for (const name of ["nav", "labels", "sort", "pack"])
    assert.equal(ask(`Check ${name}`, "next", "--by", name, "--project", "dotfiles").status, 0);
  assert.equal(ask("order").stdout, "1  Check nav (nav)\n4  Check pack (pack)\n");
  for (const n of [1, 2, 3, 4]) assert.equal(ask("order", String(n), "first").status === 0, [1, 4].includes(n));
});

test("ask order leaves out a live worker's requests and names the rest", () => {
  const { home, env } = inHerdr({
    terminals: [
      { name: "Logo-worker", state: "live", program: { agent: "claude" }, created_ms: Date.now() },
      { labels: { "tc.agent": "nav" }, state: "live", program: { agent: "opencode" } },
      { name: "old-worker", state: "exited" },
      { name: "hq", state: "live", labels: { "tc.agent": "hq" } },
    ],
  });
  const ask = (...args) => cli(["ask", ...args], { home, env, cwd: home });
  for (const by of ["old-worker", "logo-worker", "nav", "hq"]) {
    const made = ask(`Move ${by}`, "next", "--by", by);
    assert.equal(made.status, 0, made.stderr);
  }
  assert.equal(ask("order").stdout, "1  Move old-worker (old-worker)\n4  Move hq (hq)\n");
  assert.notEqual(ask("order", "2", "first").status, 0);
  assert.equal(ask("order", "1", "first").status, 0);
});

test("ask order starts in the older log's order, the last of two moves leads, and a start or drop forgets its place", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    order = () =>
      ask("order")
        .stdout.trim()
        .split("\n")
        .map((row) => parseInt(row, 10));
  for (const title of ["Clean the shelves", "Sort the boxes", "Label the bins"])
    assert.equal(ask(title, "next").status, 0);
  assert.equal(ask("Send the order", "next", "--question", "41").status, 0);
  assert.equal(ask("Wrap the boxes", "next", "From tomorrow").status, 0);
  assert.notEqual(ask("order", "4", "first").status, 0);
  assert.notEqual(ask("order", "5", "first").status, 0);
  assert.deepEqual(order(), [1, 2, 3]);
  ask("order", "3", "first");
  ask("order", "2", "first");
  assert.deepEqual(order(), [2, 3, 1]);
  ask("order", "2", "reset");
  assert.deepEqual(order(), [3, 1, 2]);
  ask("3", "working");
  assert.notEqual(ask("order", "3", "first").status, 0);
  assert.deepEqual(order(), [1, 2]);
  ask("3", "next");
  assert.deepEqual(order(), [1, 2, 3]);
  ask("order", "3", "first");
  ask("3", "dropped", "--own");
  ask("3", "back");
  assert.deepEqual(order(), [1, 2, 3]);
});

test("an entry's later lines change only what they name, and move it to the top", () => {
  const [first, second, ...rest] = only(
    line({ more: "The story", by: "nav", links: ["https://a.test"] }),
    line({ id: "b", title: "Another", at: new Date(at(19, 16)).toISOString() }),
    line({ title: "A better title", at: new Date(at(19, 17)).toISOString() }),
  );
  assert.deepEqual(rest, []);
  assert.deepEqual(first, {
    id: "a",
    at: at(19, 17),
    kind: "shipped",
    title: "A better title",
    more: "The story",
    by: "nav",
    repo: "",
    links: ["https://a.test"],
    report: "",
  });
  assert.equal(second.title, "Another");
});

test("a line that can't be read costs only itself", () => {
  const good = line({ id: "good" });
  for (const bad of [
    good.slice(0, 40),
    "",
    "null",
    "[]",
    "3",
    line({ id: "" }),
    line({ id: 7 }),
    line({ at: "soon" }),
    line({ at: undefined }),
    line({ at: { toString: 1, valueOf: 1 } }),
    line({ at: 5 }),
    line({ id: "b", kind: "nope" }),
    line({ id: "b", title: " " }),
    line({ id: "b", title: { a: 1 } }),
  ]) {
    assert.deepEqual(
      only(bad, good, bad).map((entry) => entry.id),
      ["good"],
      bad,
    );
  }
});

test("a field that isn't what it should be is left out, and never takes away a good one", () => {
  const [entry] = only(
    line({ more: "Kept", links: ["https://a.test"] }),
    line({ more: 5, links: "https://b.test", by: ["x"], report: "../../secrets.md" }),
  );
  assert.deepEqual([entry.more, entry.links, entry.by, entry.report], ["Kept", ["https://a.test"], "", ""]);
  assert.deepEqual(only(line({ links: ["", 3, "https://a.test"] }))[0].links, ["https://a.test"]);
});

test("a report title drops leading emoji and checks when written and when an old day is read", () => {
  for (const prefix of ["❌ ", "✓", "✔️ ", "✅ ✓ ", "👩🏽‍💻 ", "🇨🇦 ", "1️⃣ ", "✗ ", "⚠️ "]) {
    const words = "Four issues reproduced in the fake host";
    assert.equal(storyIn(`**${prefix}${words}.** Next sentence.`).title, words, prefix);
    assert.equal(only(line({ title: `  ${prefix}${words}` }))[0].title, words, prefix);
  }
  for (const words of [
    "#954 keeps the ✓ and ❌",
    "4 rows 👩‍💻 remain",
    "Both remaining #954 cases are fixed",
    "© 2026 stays",
    "ℹ stays",
  ]) {
    assert.equal(storyIn(words).title, words);
    assert.equal(only(line({ title: words }))[0].title, words);
  }
  assert.equal(only(line({ title: "✅" }))[0].title, "✅", "a title with nothing else in it is still one");
  assert.equal(only(line({ title: "Before" }), line({ title: "✓ After" }))[0].title, "After");
});

test("a message that opens with an emoji on a line of its own is kept, under what it says next", () => {
  const home = temp(),
    { log } = ended(home, "✅\n\nThe search page works again. It reads the new index.\n\nChecks: ran.");
  assert.deepEqual(
    written(log).map(({ title, more }) => [title, more]),
    [["The search page works again", "It reads the new index."]],
  );
  assert.equal(storyIn("✅").title, "✅");
});

test("control characters never reach a screen, and emoji and other scripts do", () => {
  const [entry] = only(line({ title: "\u001b[2JRed\u202e  and\tblue\n家 👩‍💻", more: "One\r\nTwo\u0007" }));
  assert.equal(entry.title, "[2JRed and blue 家 👩‍💻");
  assert.equal(entry.more, "One\nTwo");
});

test("the day's first line deletes what is older than the log keeps, and nothing else", () => {
  const dir = temp(),
    now = at(19, 12),
    oldest = firstDay(now),
    gone = dayOf(new Date(2026, 11, 19 - KEEP_DAYS, 12));
  mkdirSync(join(dir, "reports"));
  for (const name of [
    `${gone}.jsonl`,
    `${oldest}.jsonl`,
    "notes.txt",
    `${gone}-my-notes.md`,
    `reports/${gone}.jsonl`,
    `reports/${gone}-a.md`,
    `reports/${oldest}-a.md`,
    "reports/mine.md",
  ])
    writeFileSync(join(dir, name), "x");
  append({ id: "a", kind: "shipped", title: "A" }, now, dir);
  assert.deepEqual(
    readdirSync(dir).sort(),
    [`${oldest}.jsonl`, "2026-12-19.jsonl", "notes.txt", `${gone}-my-notes.md`, "reports"].sort(),
  );
  assert.deepEqual(readdirSync(join(dir, "reports")).sort(), [`${gone}.jsonl`, `${oldest}-a.md`, "mine.md"].sort());
});

test("an entry is on the local day it last changed", () => {
  const dir = temp();
  append({ id: "a", kind: "shipped", title: "Late", more: "Story" }, at(19, 23, 59), dir);
  append({ id: "b", kind: "read", title: "Stays" }, at(19, 23, 59), dir);
  append({ id: "a", kind: "shipped", title: "Early" }, at(20, 0, 1), dir);
  assert.deepEqual(
    entriesOn("2026-12-19", dir).map((entry) => entry.title),
    ["Stays"],
  );
  assert.deepEqual(
    entriesOn("2026-12-20", dir).map((entry) => [entry.title, entry.more]),
    [["Early", "Story"]],
  );
  assert.deepEqual(entriesOn("2026-12-20", join(dir, "nowhere")), []);
});

test("a line a full disk cut off doesn't take the next one with it", () => {
  const dir = temp(),
    now = at(19, 12);
  append({ id: "a", kind: "shipped", title: "Before" }, now, dir);
  const file = join(dir, "2026-12-19.jsonl");
  writeFileSync(file, readFileSync(file, "utf8") + line({ id: "cut" }).slice(0, 30));
  append({ id: "b", kind: "shipped", title: "After" }, now, dir);
  assert.deepEqual(
    entriesOn("2026-12-19", dir)
      .map((entry) => entry.title)
      .sort(),
    ["After", "Before"],
  );
});

test("a folder with a day's name is no day, and a log that can't be read says so", () => {
  const { home, log } = cli(["add", "shipped", "A"]);
  mkdirSync(join(log, "2026-12-01.jsonl"));
  assert.equal(JSON.parse(cli(["--json"], { home }).stdout).title, "A");
  const broken = temp();
  mkdirSync(join(broken, ".local/state"), { recursive: true });
  writeFileSync(join(broken, ".local/state/activity"), "not a folder");
  const r = cli([], { home: broken });
  assert.deepEqual([r.status, r.stdout], [1, ""]);
  assert.match(r.stderr, /^activity: ENOTDIR/);
});

// Stands in for Herdr's hc, which on Windows has to be a real program: Node by that name, asked to run a
// file called "get" or "ls" in the folder it's run from.
function inHerdr(terminal, others = []) {
  const home = temp(),
    bin = join(home, "bin"),
    answer = JSON.stringify(terminal);
  mkdirSync(bin);
  nodeAs(join(bin, "hc"));
  const list = others.length ? { terminals: [terminal, ...others] } : terminal;
  writeFileSync(join(home, "ls"), `console.log(JSON.stringify(${JSON.stringify(list)}))`);
  writeFileSync(
    join(home, "get"),
    `console.log(JSON.stringify(process.argv[2] === "t1" ? ${answer} : ${JSON.stringify(others)}.find(t => t.address === process.argv[2]) ?? null))`,
  );
  return { home, env: { HC_TERMINAL_ID: "t1", PATH: `${bin}${delimiter}${process.env.PATH}` } };
}

test("changing an entry keeps who wrote it, and a new one with an id of its own gets its writer", () => {
  const { home, env } = inHerdr({ name: null, labels: { "tc.agent": "nav" } });
  cli(["add", "shipped", "Mine", "--id", "rules"], { home, env, cwd: home });
  cli(["add", "shipped", "Theirs", "--id", "menu", "--by", "formats"], { home, env, cwd: home });
  cli(["add", "shipped", "Theirs, better", "--id", "menu"], { home, env, cwd: home });
  assert.deepEqual(
    Object.fromEntries(
      cli(["--json"], { home })
        .stdout.trim()
        .split("\n")
        .map((l) => JSON.parse(l))
        .map((entry) => [entry.title, entry.by]),
    ),
    { Mine: "nav", "Theirs, better": "formats" },
  );
});

test("twelve writers at once lose nothing", async () => {
  const dir = temp(),
    WRITERS = 12,
    EACH = 200;
  // Long enough to cross a disk block, so a torn write would show.
  const code = `import { append } from ${JSON.stringify(pathToFileURL(SCRIPT).href)};
    const { WHO: who, DIR: dir } = process.env;
    process.stdin.once("data", () => {
      for (let i = 0; i < ${EACH}; i++) append({ id: who + "-" + i, kind: "shipped", title: "Entry " + i, more: who.repeat(3000) }, Date.now(), dir);
      process.exit();
    });
    console.log("ready");`;
  const writers = Array.from({ length: WRITERS }, (_, i) =>
    spawn(process.execPath, ["--input-type=module", "-e", code], {
      env: { ...process.env, WHO: String.fromCharCode(97 + i), DIR: dir },
      stdio: ["pipe", "pipe", "inherit"],
    }),
  );
  await Promise.all(
    writers.map(
      (w) =>
        new Promise((resolve, reject) => {
          w.stdout.once("data", resolve);
          w.once("exit", () => reject(new Error("a writer ended before it began")));
        }),
    ),
  );
  const done = writers.map((w) => new Promise((resolve) => w.once("exit", resolve)));
  for (const w of writers) w.stdin.write("go\n"); // All at once, with the folder not made yet.
  assert.deepEqual(
    await Promise.all(done),
    writers.map(() => 0),
  );
  const entries = entriesIn(
    readdirSync(dir)
      .filter(dayIn)
      .sort()
      .map((name) => readFileSync(join(dir, name), "utf8")),
  );
  assert.equal(entries.length, WRITERS * EACH);
  assert.ok(entries.every((entry) => entry.more.length === 3000));
});

test("the command adds an entry, changes it by its id, and lists the day", () => {
  const { home, stdout, status } = program([
    "add",
    "decided",
    "Times stay like 3:40pm",
    "--more",
    "ISO lost.",
    "--by",
    "formats",
    "--link",
    "https://a.test/x",
  ]);
  assert.equal(status, 0);
  const id = stdout.trim();
  assert.equal(cli(["add", "shipped", "Times read like 3:40pm", "--id", id], { home }).stdout.trim(), id);
  const [entry, ...rest] = cli(["--json"], { home })
    .stdout.trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.deepEqual(rest, []);
  assert.deepEqual(
    [entry.kind, entry.title, entry.more, entry.by, entry.links],
    ["shipped", "Times read like 3:40pm", "ISO lost.", "formats", ["https://a.test/x"]],
  );
  assert.match(cli([], { home }).stdout, /^ *\d+:\d\d[ap]m  Shipped     Times read like 3:40pm  \(formats\)\n$/);
  assert.match(cli(["2026-01-02"], { home }).stdout, /^Nothing in the log for 2026-01-02/);
});

test("text from stdin and a file's path arrive whole", () => {
  const home = temp(),
    doc = join(home, "a plan.md");
  writeFileSync(doc, "# Plan");
  program(["add", "read", "The plan is ready", "--more", "-", "--link", "~/a plan.md"], {
    home,
    input: 'Uses `code`, $HOME and "quotes".\nTwo lines.\n',
  });
  const entry = JSON.parse(cli(["--json"], { home }).stdout);
  assert.equal(entry.more, 'Uses `code`, $HOME and "quotes".\nTwo lines.');
  assert.deepEqual(entry.links, [doc.replaceAll("\\", "/")]);
});

test("what the command can't use is refused, with nothing written", () => {
  for (const [args, says, env] of [
    [["add"], /a kind is missing, use shipped, decided, wrong, read/],
    [["add", "done", "A"], /"done" isn't a kind/],
    [["add", "shipped"], /a title is missing/],
    [["add", "shipped", " "], /a title is missing/],
    [["add", "shipped", "Two", "words"], /one title, in quotes, not also "words"/],
    [["add", "shipped", "x".repeat(141)], /the title has 141 characters and 140 is the most/],
    [["add", "shipped", "A", "--link", "nowhere.md"], /neither a web address nor a file/],
    [["add", "shipped", "A", "--link", "javascript:alert(1)"], /neither a web address nor a file/],
    [["add", "shipped", "A", "--nope"], /--nope/],
    [["add", "shipped", "A", "--more", " "], /--more is empty/],
    [
      ["add", "shipped", "C:/Program Files/Git/usage works"],
      /which Git Bash makes of text that starts with a \//,
      { MSYSTEM: "MINGW64" },
    ],
    [["yesterday"], /"yesterday" isn't a day/],
    [["summary"], /what's different now is missing/],
    [["summary", "Two", "words"], /one pair of quotes, not also "words"/],
    [["summary", "A", "--next", "x".repeat(201)], /--next has 201 characters and 200 is the most/],
    [["summary", "A", "--day", "monday"], /"monday" isn't a day/],
    [["summary", "--theme", "x".repeat(91)], /--theme has 91 characters and 90 is the most/],
    [["summary", "--theme", "One thing. And another."], /--theme is one sentence/],
    [
      ["summary", "--theme", "A", "--happened", "One. Two. Three. Four."],
      /--happened has 4 sentences and 3 is the most/,
    ],
    [["summary", "A", "--happened", "B"], /--happened is part of a day's recap, which opens with its --theme/],
    [["summary", "--theme", "A", "--next", "B"], /what's different now is missing/],
    [["summary", "--theme", "A", "--day", "2999-01-01"], /2999-01-01 is still to come/],
  ]) {
    const r = cli(args, { env });
    assert.equal(r.status, 64, args.join(" "));
    assert.match(r.stderr, says);
    assert.equal(existsSync(r.log), false);
  }
  assert.equal(program(["add"]).status, 64);
});

test("ask list only lists and a new ask takes more than one word", () => {
  const { home } = cli(["ask", "Sort by date"]);
  const before = cli(["ask"], { home }).stdout;
  assert.equal(cli(["ask", "list"], { home }).stdout, before);
  assert.equal(cli(["ask", "  totals  "], { home }).status, 64);
  assert.equal(cli(["ask"], { home }).stdout, before);
});

test("late questions list in asked order and keep that time when the answer changes", () => {
  const { home, log } = cli(["ask", "Can it sort?", "--at", "2026-12-19 10:00am"]);
  cli(["ask", "Can it print?", "answered", "Yes", "--at", "2026-12-19 9:15am"], { home });
  const saved = () => asksOf(linesIn([readFileSync(join(log, "2026-12-19.jsonl"), "utf8")]));
  assert.deepEqual(
    saved().map(({ asked, went }) => [asked, went]),
    [
      [at(19, 10), at(19, 10)],
      [at(19, 9, 15), at(19, 9, 15)],
    ],
  );
  assert.match(cli(["ask"], { home }).stdout, /print.*sort/s);
  cli(["ask", "1", "answered", "Yes", "--at", "2026-12-19 11:00am"], { home });
  assert.equal(saved()[0].asked, at(19, 10));
  assert.equal(saved()[0].went, at(19, 11));
});

test("what the retro corrects the morning after stays on the day it was", () => {
  const { home, log } = cli(["add", "shipped", "Totals add up", "--by", "nav"]),
    id = cli(["--json"], { home }).stdout.match(/"id":"([^"]+)"/)[1],
    ask = cli(["ask", "Sort the list", "working", "--by", "nav"], { home }).stdout.trim(),
    noon = ahead;
  ahead = at(20, 8) - realNow();
  const on = (day) => entriesOn(day, log).map((entry) => [entry.title, clock(entry.at), entry.links.length]);
  cli(["add", "shipped", "Totals add up", "--id", id, "--link", "https://a.test/1", "--at", "same"], { home });
  assert.deepEqual(on("2026-12-19"), [["Totals add up", "12:00pm", 1]]);
  cli(["add", "shipped", "The menu closes", "--by", "nav", "--at", "2026-12-19 11:40pm"], { home });
  assert.deepEqual(on("2026-12-19")[0], ["The menu closes", "11:40pm", 0]);
  assert.match(readFileSync(join(log, "2026-12-19.jsonl"), "utf8"), /The menu closes/);
  cli(["ask", ask, "live", "It sorts by date", "--at", "2026-12-19 23:10"], { home });
  const lines = readdirSync(log)
      .filter(dayIn)
      .flatMap((name) => linesIn([readFileSync(join(log, name), "utf8")])),
    [sorted] = asksOf(lines);
  assert.deepEqual([sorted.stands, sorted.went], ["live", at(19, 23, 10)]);
  assert.equal(sorted.at, at(19, 23, 10), "which isn't news this morning");
  cli(["ask", ask, "--link", "https://a.test/2"], { home });
  const [linked] = asksOf(
    linesIn(
      readdirSync(log)
        .filter(dayIn)
        .map((name) => readFileSync(join(log, name), "utf8")),
    ),
  );
  assert.deepEqual([linked.links, linked.at], [["https://a.test/2"], at(19, 23, 10)], "nor is a link it lacked");
  const [menu] = entriesOn("2026-12-19", log);
  cli(["add", "shipped", "The menu closes on every page", "--id", menu.id], { home });
  assert.deepEqual(
    [entriesOn("2026-12-19", log).length, entriesOn("2026-12-20", log).map(({ title }) => title)],
    [1, ["The menu closes on every page"]],
    "and what's new of it later moves to its own day",
  );
  for (const [args, says] of [
    [["--at", "yesterday"], /--at takes a time like "2026-12-19 11:40pm", not "yesterday"/],
    [["--at", "2026-12-19 13:40pm"], /not "2026-12-19 13:40pm"/],
    [["--at", "2026-12-20 9:00am"], /is still to come/],
    [["--at", "2026-12-01 9:00am"], /is from before the log/],
    [["--at", "same"], /--at same is for a change/],
  ]) {
    const r = cli(["add", "shipped", "Late", ...args], { home });
    assert.equal(r.status, 64, args.join(" "));
    assert.match(r.stderr, says);
  }
  assert.match(cli(["ask", ask, "--at", "2026-12-19 11:00pm"], { home }).stderr, /--at says when it came to stand/);
  ahead = noon;
});

test("a day's recap goes to the retro's day, with highlights that each lead somewhere", () => {
  const { home, log } = cli([
      "add",
      "shipped",
      "Totals add up",
      "--by",
      "nav",
      "--link",
      "https://github.com/me/app/commit/a1b2c3d4e5f6",
    ]),
    ask = cli(["ask", "Let me sort the list", "live", "The list sorts by date", "--by", "nav"], { home }).stdout.trim(),
    doc = join(home, "plan.md"),
    recap = (...highlights) =>
      cli(
        [
          ...["summary", "--theme", "Invoices got their totals right.", "--happened", "Rounding was off. It's fixed."],
          ...highlights.flatMap((one) => ["--highlight", one]),
        ],
        { home },
      ),
    three = [`Sort by date => ${ask}`, "Every total is right => a1b2c3d", `The plan => ${doc}`],
    read = (day) =>
      summariesOf(
        linesIn(
          readdirSync(log)
            .filter(dayIn)
            .map((name) => readFileSync(join(log, name), "utf8")),
        ),
      ).get(day);
  writeFileSync(doc, "# Plan\n");
  for (const [highlights, says] of [
    [three.slice(1), /3 to 5 highlights, or none on a quiet day, and this has 2/],
    [["No link", ...three], /a highlight is "<a few words> => <what it's about>", not "No link"/],
    [[`${"x".repeat(61)} => ${ask}`, ...three], /a highlight has 61 characters and 60 is the most/],
    [["Gone => ask-99", ...three], /nothing in Activity around 2026-12-19 is ask-99/],
    [["Gone => ffffff1", ...three], /nothing in Activity around 2026-12-19 is ffffff1/],
    [["Gone => ~/no.md", ...three], /a highlight's ~\/no\.md is neither a web address nor a file/],
    [
      ["Gone => https://github.com/me/app/commit/deadbeef99", ...three],
      /the log has nothing with https:\/\/github\.com/,
    ],
    [["Unknown => https://elsewhere.test/a", ...three], /the log has nothing with https:\/\/elsewhere\.test\/a/],
    [["The list sorts by date => 1", ...three], /is that story's own title/],
  ]) {
    const r = recap(...highlights);
    assert.equal(r.status, 64, highlights[0]);
    assert.match(r.stderr, says);
  }
  const noon = ahead;
  ahead = at(20, 3) - realNow(); // Still that night.
  assert.equal(recap(...three).stdout, "On top of 2026-12-19 in Activity.\n");
  const [entry] = JSON.parse(`[${cli(["--json", "2026-12-19"], { home }).stdout.trim().split("\n").join(",")}]`),
    { at: _at, ...said } = read("2026-12-19").recap;
  assert.deepEqual(said, {
    theme: "Invoices got their totals right.",
    happened: "Rounding was off. It's fixed.",
    highlights: [
      { says: "Sort by date", link: "ask-1" },
      { says: "Every total is right", link: entry.id },
      { says: "The plan", link: doc.replaceAll("\\", "/") },
    ],
  });
  assert.deepEqual(readdirSync(log).filter(dayIn), ["2026-12-19.jsonl"], "in that day's own file");
  cli(["summary", "Sorting is next"], { home });
  assert.equal(read("2026-12-19").recap.theme, said.theme);
  ahead = noon;
});

test("a recap of a day the page reads no more is told of in today's file too", () => {
  const { home, log } = cli(["add", "shipped", "Totals add up"]),
    noon = ahead,
    recap = (day) => cli(["summary", "--day", day, "--theme", "Totals were off"], { home }),
    told = () => linesIn([readFileSync(join(log, "2026-12-29.jsonl"), "utf8")]).filter(({ summary }) => summary);
  ahead = at(27, 8) - realNow();
  cli(["add", "shipped", "The menu closes"], { home });
  ahead = at(29, 8) - realNow();
  cli(["add", "shipped", "The bar is calm"], { home });
  recap("2026-12-27");
  assert.equal(told().length, 0);
  recap("2026-12-19");
  assert.deepEqual(
    told().map(({ day }) => day),
    ["2026-12-19"],
  );
  assert.match(readFileSync(join(log, "2026-12-19.jsonl"), "utf8"), /Totals were off/);
  ahead = noon;
});

test("the command writes the day in a few words, which the last one of a day has", () => {
  const { home, status, log } = cli(["summary", "The bar was redone"]);
  assert.equal(status, 0);
  cli(["summary", "The card is live", "--next", "Docs", "--you", "Two questions"], { home });
  cli(["summary", "Quiet", "--day", "2026-12-01"], { home });
  const read = () =>
    summariesOf(
      linesIn(
        readdirSync(log)
          .filter(dayIn)
          .map((name) => readFileSync(join(log, name), "utf8")),
      ),
    );
  const { at: _at, ...said } = read().get(dayOf(Date.now()));
  assert.deepEqual(said, { now: "The card is live", next: "Docs", you: "Two questions" });
  assert.equal(read().get("2026-12-01").now, "Quiet");
  cli(["summary", "From a trial"], { home, env: { HC_SESSION: "try-1" } });
  assert.equal(read().get(dayOf(Date.now())).now, "The card is live", "a private window writes none");
});

test("an entry is added outside Herdr, and when Herdr doesn't answer", () => {
  for (const env of [{}, { HC_TERMINAL_ID: "t1", PATH: "" }]) {
    const { home, status } = cli(["add", "shipped", "A"], { env });
    assert.equal(status, 0);
    assert.equal(JSON.parse(cli(["--json"], { home }).stdout).by, "");
  }
});

// ---- what programs write

const iso = (hour, minute = 0) => new Date(at(19, hour, minute)).toISOString();
const closed = (id, hour, minute, more) =>
  line({
    id,
    at: iso(hour, minute),
    kind: undefined,
    closed: true,
    session: "s1",
    repo: "app",
    title: `Work ${id}`,
    ...more,
  });
const push = (sha, result, hour, minute, more) =>
  line({
    id: `push-${sha}`,
    at: iso(hour, minute),
    kind: undefined,
    push: result,
    since: iso(hour, minute - 5),
    session: "s1",
    branch: "main",
    repo: "app",
    title: `feat: ${sha}`,
    ...more,
  });
// Each entry by the message it has, which for what shipped is its last step.
const told = (...lines) => only(...lines).map((entry) => `${entry.kind}: ${entry.last ?? entry.title}`);

test("a closing message counts as shipped once a push of its session passed, whichever came first", () => {
  assert.deepEqual(told(closed("a", 9, 0)), [], "not live yet");
  assert.deepEqual(told(push("1", "passed", 9, 10), closed("a", 9, 20)), ["shipped: Work a"]);
  assert.deepEqual(told(closed("a", 9, 7), push("1", "passed", 9, 10)), ["shipped: Work a"], "it closed while CI ran");
  const [entry] = only(closed("a", 9, 7), push("1", "passed", 9, 10));
  assert.equal(entry.at, at(19, 9, 10), "its time is when it went live");
});

test("a push speaks for no other work", () => {
  const pass = push("1", "passed", 9, 10);
  assert.deepEqual(told(pass, closed("a", 9, 20), closed("b", 11, 0)), ["shipped: Work a"], "work it closes later");
  assert.deepEqual(told(closed("a", 8, 0), pass), [], "work it closed before it pushed");
  assert.deepEqual(told(pass, closed("a", 9, 20, { session: "s2" })), [], "another session's");
  assert.deepEqual(
    told(pass, closed("a", 9, 20, { session: "" }), push("2", "passed", 9, 12, { session: "" })),
    [],
    "two with no session",
  );
  assert.deepEqual(told(pass, closed("a", 9, 20, { repo: "docs" })), [], "another repo's");
  assert.deepEqual(told(push("1", "failed", 9, 10), closed("a", 9, 20)), ["wrong: CI failed on a push to main in app"]);
});

test("work that waits to be pushed is never shipped by another push", () => {
  const pass = push("1", "passed", 9, 10, { sha: "one" }),
    waits = { ahead: 1, sha: "two" };
  assert.deepEqual(told(closed("a", 9, 7, waits), pass), [], "closed while CI ran");
  assert.deepEqual(told(pass, closed("a", 9, 20, waits)), [], "closed after it");
  assert.deepEqual(
    told(pass, closed("a", 9, 20, waits), closed("b", 9, 30)),
    ["shipped: Work b"],
    "and it doesn't use the push up",
  );
  assert.deepEqual(
    told(pass, push("2", "failed", 9, 20), closed("a", 9, 25)),
    ["wrong: CI failed on a push to main in app"],
    "the later push is what it's about",
  );
});

test("a message that waited for a go ships when its own commit does, whoever pushed it", () => {
  const asks = closed("a", 8, 0, { ahead: 1, sha: "one" });
  assert.deepEqual(told(asks, push("1", "passed", 9, 10, { sha: "one" })), ["shipped: Work a"]);
  assert.deepEqual(told(asks, push("1", "passed", 9, 10, { sha: "one", session: "hq" })), ["shipped: Work a"]);
  assert.deepEqual(told(asks, push("1", "failed", 9, 10, { sha: "one" })), [
    "wrong: CI failed on a push to main in app",
  ]);
  assert.deepEqual(
    told(asks, push("1", "passed", 9, 10, { sha: "one" }), closed("b", 9, 12)),
    ["shipped: Work b"],
    "its session's next message says it better",
  );
});

test("work another session took to main ships too, once CI passes, by the last its own session said of it", () => {
  const waits = [
    closed("a", 8, 0, { ahead: 1, sha: "one", session: "s2" }),
    closed("b", 8, 40, { ahead: 2, sha: "two", session: "s2" }),
    closed("c", 8, 50, { ahead: 1, sha: "three", session: "s3" }),
  ];
  const lands = (result, hour, sha, more) => push(sha, result, hour, 10, { sha, ...more }),
    carries = ["one", "two"];
  assert.deepEqual(
    told(...waits, lands("passed", 9, "z", { carries })),
    ["shipped: Work b"],
    "and not the one it didn't take",
  );
  assert.deepEqual(told(...waits, lands("failed", 9, "z", { carries })), ["wrong: CI failed on a push to main in app"]);
  assert.deepEqual(
    told(...waits, lands("failed", 9, "z", { carries }), lands("passed", 10, "y", { carries })).filter((one) =>
      /^shipped/.test(one),
    ),
    ["shipped: Work b"],
    "with the push that fixed it",
  );
  assert.deepEqual(told(...waits, lands("passed", 9, "x"), lands("passed", 10, "z", { carries })), ["shipped: Work b"]);
  const entry = only(...waits, lands("passed", 9, "z", { carries, title: "fix: someone else's last commit" }))[0];
  assert.equal(entry.change, undefined, "the push is named for its last commit, which isn't this work's");
});

test("an old green push never marks newer text: what shipped stays until the new commit passes too", () => {
  const shippedA = [
    push("1", "passed", 9, 5, { sha: "A" }),
    closed("a", 9, 6, { sha: "A", title: "A is live", more: "Its story", report: "2026-12-19-a.md" }),
  ];
  const brokeB = [
    push("2", "failed", 9, 15, { sha: "B" }),
    closed("a", 9, 16, { sha: "B", title: "B failed CI", report: "2026-12-19-b.md" }),
  ];
  const [wrong, still] = only(...shippedA, ...brokeB).sort((x, y) => y.kind.localeCompare(x.kind));
  assert.deepEqual(
    [still.kind, still.title, still.more, still.report, still.at],
    ["shipped", "A is live", "Its story", "2026-12-19-a.md", at(19, 9, 6)],
  );
  assert.equal(wrong.kind, "wrong");
  assert.deepEqual(
    told(...shippedA, closed("a", 9, 16, { sha: "B", title: "B waits for CI" })),
    ["shipped: A is live"],
    "not known yet",
  );
  assert.deepEqual(told(...shippedA, closed("a", 9, 16, { repo: "docs", sha: "D", title: "Another repo" })), [
    "shipped: A is live",
  ]);
  assert.deepEqual(
    told(...shippedA, push("2", "passed", 9, 15, { sha: "B" }), closed("a", 9, 16, { sha: "B", title: "B is live" })),
    ["shipped: B is live"],
    "the same work, pushed again",
  );
  const [later] = only(...shippedA, closed("a", 9, 20, { sha: "A", title: "A is live and installed" }));
  assert.deepEqual(
    [later.title, later.more, later.at],
    ["A is live and installed", "", at(19, 9, 20)],
    "more said of the same commit",
  );
});

test("a push nobody named a session for ships the first message that ended on its commit", () => {
  const plain = push("1", "passed", 9, 10, { sha: "one", session: undefined });
  assert.deepEqual(told(closed("a", 9, 6, { sha: "one" }), plain, closed("b", 9, 30, { sha: "one", session: "s2" })), [
    "shipped: Work a",
  ]);
  assert.deepEqual(told(closed("a", 9, 6, { sha: "two" }), plain), []);
  assert.deepEqual(
    told(plain, push("1", "passed", 9, 11, { sha: "one" }), closed("a", 9, 12, { sha: "three" })),
    ["shipped: Work a"],
    "one that names it later counts",
  );
});

test("watching a commit again is the same push", () => {
  const failed = push("1", "failed", 9, 10);
  assert.equal(only(failed, push("1", "failed", 9, 40))[0].title, "CI failed on a push to main in app");
  assert.deepEqual(told(failed, closed("a", 9, 12), push("1", "passed", 9, 40)), [
    "shipped: Work a",
    "wrong: CI failed on a push to main in app",
  ]);
  const [entry] = only(push("1", "passed", 9, 10), closed("a", 9, 12), push("1", "passed", 15, 0));
  assert.equal(entry.at, at(19, 9, 12), "and doesn't move what it shipped");
});

test("a push watched twice at once began with the first watch, whichever wrote its line first", () => {
  const [early, late] = [
      [9, 0],
      [9, 8],
    ].map((since) => push("1", "passed", 9, 10, { since: iso(...since) })),
    close = closed("a", 9, 5);
  assert.deepEqual(told(close, early, late), ["shipped: Work a"]);
  assert.deepEqual(told(close, late, early), ["shipped: Work a"]);

  const newer = push("2", "passed", 9, 9, { since: iso(9, 4) }),
    failed = [
      [9, 8],
      [9, 0],
    ].map((since) => push("1", "failed", 9, 10, { since: iso(...since) }));
  assert.deepEqual(only(newer, ...failed), [], "a push made after it had passed already");
  assert.deepEqual(only(newer, ...failed.toReversed()), []);
});

test("a doc handed over is there to read, until its work ships, and a kind that was named always wins", () => {
  assert.deepEqual(told(closed("a", 9, 0, { doc: true })), ["read: Work a"]);
  assert.deepEqual(
    told(closed("a", 9, 0, { doc: true }), closed("a", 9, 10, { doc: false, title: "An aside" })),
    ["read: Work a"],
    "what is said after it has no doc to read",
  );
  assert.deepEqual(told(closed("a", 9, 0, { doc: true }), push("1", "passed", 9, 2)), ["shipped: Work a"]);
  assert.deepEqual(told(closed("a", 9, 0), line({ id: "a", kind: "decided", at: iso(9, 5) })), ["decided: A title"]);
});

test("failed pushes to main are one entry until it passes again", () => {
  const url = (n) => ({ links: [`https://ci.test/${n}`] }),
    first = push("1", "failed", 12, 4, url(1)),
    second = push("2", "failed", 12, 6, url(2));
  const [still] = only(first);
  assert.deepEqual(
    [still.title, still.more, still.links],
    ["CI failed on a push to main in app", "feat: 1\nIt hasn't passed since.", ["https://ci.test/1"]],
  );
  const [entry, ...rest] = only(first, second, push("3", "passed", 12, 9));
  assert.deepEqual(rest, []);
  assert.deepEqual(
    [entry.title, entry.more, entry.at, entry.links.length],
    ["CI failed on 2 pushes to main in app", "feat: 1\nfeat: 2\nPassed again at 12:09pm.", at(19, 12, 6), 2],
  );
  assert.equal(only(first, push("3", "passed", 12, 9), push("4", "failed", 13, 0)).length, 2, "a later one is its own");
  assert.equal(
    only(first, push("3", "passed", 12, 9, { repo: "docs" }))[0].more,
    "feat: 1\nIt hasn't passed since.",
    "another repo's pass says nothing",
  );
  assert.deepEqual(
    only(push("2", "passed", 12, 9), push("1", "failed", 12, 10, { since: iso(12, 1) })),
    [],
    "an older push whose CI ended later is fixed already",
  );
  const overnight = only(
    push("1", "failed", 23, 50),
    push("2", "passed", 0, 0, { at: new Date(at(20, 6, 5)).toISOString(), since: new Date(at(20, 6)).toISOString() }),
  )[0].more;
  assert.match(overnight, /Passed again on Sunday, December 20 at 6:05am\.$/, "with its day when that's another one");
  const older = push("0", "passed", 12, 20, { since: iso(11, 50) });
  assert.match(only(first, older)[0].more, /It hasn't passed since/, "an older push that passes later fixes nothing");
  assert.match(only(first, older, push("3", "passed", 12, 30))[0].more, /Passed again at 12:30pm/);
  assert.match(
    only(first, second, push("3", "passed", 12, 8, { since: first && iso(12, 0) }))[0].more,
    /It hasn't passed since/,
    "nor does one between two that failed",
  );
  assert.match(
    only(first, push("1", "passed", 12, 30, { since: iso(11, 59) }))[0].more,
    /Passed again/,
    "the same run, started again",
  );
});

test("a repo's newest push that ended says how its checks stand", () => {
  const of = (...lines) =>
    [...pushesIn(linesIn([lines.join("\n")])).values()].map(({ repo, passed, link }) => [repo, passed, link]);
  const failed = push("1", "failed", 12, 4, { links: ["https://ci.test/1"] });
  assert.deepEqual(of(failed), [["app", false, "https://ci.test/1"]]);
  assert.deepEqual(of(failed, push("2", "passed", 12, 9), push("3", "passed", 12, 9, { repo: "docs" })), [
    ["app", true, null],
    ["docs", true, null],
  ]);
  assert.deepEqual(
    of(failed, push("0", "passed", 12, 20, { since: iso(11, 50) })),
    [["app", false, "https://ci.test/1"]],
    "an older push that ends later says nothing of the newest",
  );
  assert.deepEqual(
    of(failed, push("1", "passed", 12, 30, { since: iso(11, 58) })),
    [["app", true, null]],
    "two watches of one push can write down its start apart",
  );
  assert.deepEqual(of(closed("a", 9, 7)), []);
});

test("a closing message becomes its first sentence, the rest of the story, and what it links", () => {
  const story = storyIn(
    "**The nav no longer flickers** on `sign-in`. It waits for [the session](https://a.test/1).\n\n```js\nChecks: no\n```\n\nSecond thing.\n\n- a list\n\nChecks: the local check ran.",
  );
  assert.deepEqual(story, {
    title: "The nav no longer flickers on sign-in",
    more: "It waits for the session.\nSecond thing.",
    links: ["https://a.test/1"],
  });
  assert.equal(
    storyIn("# Done\n\nIt's on v2.1, e.g. here ([run](https://a.test)). Next.").title,
    "It's on v2.1, e.g. here",
  );
  const long = storyIn(`${"word ".repeat(60)}end. After.`);
  assert.ok(long.title.length <= 140 && long.title.endsWith("word…"));
  assert.ok(long.more.startsWith("word word") && long.more.includes("end. After."), "what was cut is in the story");
  assert.deepEqual(storyIn("The doc is at `C:\\Users\\me\\docs\\x\\plan.md`.").links, ["C:/Users/me/docs/x/plan.md"]);
  assert.equal(storyIn("Checks: nothing else.").title, "");
  assert.equal(storyIn("The nav works now.\nChecks: ran.").title, "The nav works now");
  assert.deepEqual(storyIn("## Done\nThe nav works now. It waits.\n\nChecks: ran."), {
    title: "The nav works now",
    more: "It waits.",
    links: [],
  });
});

test("a link to a doc is the file it opens, however it was written", () => {
  const plan = `${homedir().replaceAll("\\", "/")}/docs/a b/plan.md`;
  for (const link of [
    "[it](<~/docs/a b/plan.md>)",
    "[it](~/docs/a%20b/plan.md#two)",
    "`~/docs/a b/plan.md`",
    `[it](<${plan}>)`,
    `[it](file://${plan.startsWith("/") ? "" : "/"}${plan.replace(" ", "%20")})`,
  ]) {
    assert.deepEqual(storyIn(`Read ${link}.`).links, [plan], link);
  }
  assert.deepEqual(storyIn("See [it](https://a.test/x%20y.md#two).").links, ["https://a.test/x%20y.md#two"]);
  assert.deepEqual(storyIn("See [it](~/docs/100%.md).").links, [`${homedir().replaceAll("\\", "/")}/docs/100%.md`]);
});

test("a session named as a trial, and a repo that's left out, aren't written down", () => {
  for (const [by, repo, out] of [
    ["test-nav", "app"],
    ["nav-probe", "app"],
    ["nav", "app", ["app"]],
  ])
    assert.equal(leaves("/code/app", by, repo, out), true, by);
  for (const by of ["", "nav", "latest-nav", "probes"]) assert.equal(leaves("/code/app", by, "app", []), false, by);
});

// A session's checkout. The log leaves out one in a temp folder, which this is and which the test's own can be too, so the command
// is given another temp folder, its home.
const REPO = join(temp(), "app");
mkdirSync(REPO);
for (const args of [
  ["init", "-q"],
  ["-c", "user.email=me@example.test", "-c", "user.name=x", "commit", "-q", "--allow-empty", "-m", "feat: start"],
]) {
  assert.equal(spawnSync("git", args, { cwd: REPO }).status, 0);
}
const tempIn = (folder) => ({ TMPDIR: folder, TEMP: folder, TMP: folder });
const DONE = "The nav no longer flickers. It waits for the session now.\n\nChecks: ran.";
// The end of a turn, as Claude Code tells its hook.
const ended = (home, message, more = {}, env = {}) =>
  cli(["close"], {
    home,
    env: { ...tempIn(home), ...env },
    input: JSON.stringify({
      hook_event_name: "Stop",
      session_id: "s1",
      cwd: REPO,
      last_assistant_message: message,
      ...more,
    }),
  });
const written = (log) =>
  existsSync(log)
    ? readdirSync(log)
        .filter((name) => name.endsWith(".jsonl"))
        .flatMap((name) =>
          readFileSync(join(log, name), "utf8")
            .split("\n")
            .filter(Boolean)
            .map((text) => JSON.parse(text)),
        )
    : [];

test("a finished task's last message is written down whole, and the next one within half an hour changes it", () => {
  const home = temp(),
    { status, stdout, stderr, log } = ended(home, DONE);
  assert.deepEqual([status, stdout, stderr], [0, "", ""]);
  const [first] = written(log);
  assert.deepEqual(
    [first.title, first.more, first.session, first.closed, first.doc],
    ["The nav no longer flickers", "It waits for the session now.", "s1", true, false],
  );
  assert.equal(first.repo, "app");
  assert.equal(readFileSync(join(log, "reports", first.report), "utf8"), DONE);
  ended(home, "It's live. Nothing is left.\n\n**Checks:** ran.");
  ended(home, DONE, { session_id: "s2" });
  const [, second, other] = written(log);
  assert.deepEqual([second.id, second.report, second.title], [first.id, first.report, "It's live"]);
  assert.notEqual(other.id, first.id);
  assert.equal(readdirSync(join(log, "reports")).length, 2);
});

test("after half an hour the same session's next message is new work", () => {
  for (const [minutes, entries] of [
    [29, 1],
    [31, 2],
  ]) {
    const { home, close, said, first } = project();
    append(
      { id: "old", closed: true, session: "s1", repo: "app", sha: first, title: "Earlier" },
      Date.now() - minutes * 60_000,
      join(home, ".local/state/activity"),
    );
    close(DONE);
    assert.equal(new Set(said().map((one) => one.id)).size, entries, `${minutes} minutes later`);
  }
});

test("a turn that finished nothing, a trial session, and what isn't a message write nothing", () => {
  for (const [why, run] of Object.entries({
    "no Checks line": (home) => ended(home, "Which one do you want?"),
    "Checks in passing": (home) => ended(home, "The Checks: line is missing from it."),
    "no message": (home) => ended(home, undefined),
    "a Checks line it only quotes": (home) => ended(home, "Should it end like this?\n\n```\nChecks: ran.\n```"),
    "only a Checks line": (home) => ended(home, "Checks: nothing."),
    "a trial's folder": (home) => ended(home, DONE, { cwd: home }),
    "an error": (home) => ended(home, DONE, { hook_event_name: "StopFailure", error: "overloaded" }),
  })) {
    const { status, log } = run(temp());
    assert.equal(status, 0, why);
    assert.deepEqual(written(log), [], why);
  }
  assert.equal(cli(["close"], { input: "not json" }).status, 1);
});

test("a usage limit is one entry a day, however many sessions it stops", () => {
  const home = temp(),
    stop = (session_id) =>
      ended(home, "You've hit your limit, it resets at 8:20pm", {
        hook_event_name: "StopFailure",
        error: "rate_limit",
        session_id,
      });
  stop("s1");
  stop("s2");
  const { stdout } = cli(["--json"], { home });
  const [entry, ...rest] = stdout
    .trim()
    .split("\n")
    .map((text) => JSON.parse(text));
  assert.deepEqual(
    [entry.kind, entry.title, entry.more, rest.length],
    ["wrong", "The usage limit stopped work", "You've hit your limit, it resets at 8:20pm", 0],
  );
});

// A repo of one commit that origin has. The command's own temp folder is somewhere else, so this one
// doesn't count as a trial. It's made once, and each test gets a copy.
let whole;
function project() {
  const home = temp(),
    folder = join(temp(), "app"),
    env = { OPENCODE_SESSION_ID: "", CLAUDE_CODE_SESSION_ID: "s1", TMPDIR: home, TEMP: home, TMP: home };
  if (whole) cpSync(whole.folder, folder, { recursive: true });
  else mkdirSync(folder);
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: folder, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const as = ["-c", "user.name=t", "-c", "user.email=t@t.test"];
  const commit = (title) => {
    writeFileSync(join(folder, title.replace(/\W+/g, "-")), title);
    git("add", ".");
    git(...as, "commit", "-q", "-m", title);
    return git("rev-parse", "HEAD");
  };
  // As GitHub does it, and the session's next look at main has it.
  const squash = (name) => {
    git("checkout", "-q", "main");
    git(...as, "merge", "-q", "--squash", name);
    git(...as, "commit", "-q", "-m", `${name} squashed`);
    push();
  };
  const push = () => git("update-ref", "refs/remotes/origin/main", "HEAD");
  if (!whole) {
    git("init", "-q", "-b", "main");
    const first = commit("feat(nav): wait");
    push();
    whole = { folder: join(temp(), "whole"), first };
    cpSync(folder, whole.folder, { recursive: true });
  }
  const { first } = whole;
  return {
    home,
    folder,
    env,
    git,
    commit,
    push,
    squash,
    first,
    merge: (name, number, when = Date.now()) =>
      cli(
        ["merged", `https://github.com/me/app/pull/${number}`, "--branch", name, "--title", name, "--at", String(when)],
        { home, env, cwd: folder },
      ),
    links: () =>
      cli(["--json"], { home })
        .stdout.split("\n")
        .filter(Boolean)
        .map((text) => JSON.parse(text))
        .map((entry) => [entry.last ?? entry.title, ...entry.links])
        .sort(),
    pushed: (...args) => cli(["pushed", ...args], { home, env, cwd: folder }),
    close: (message, cwd = folder) => ended(home, message, { cwd }, env),
    said: () => written(join(home, ".local/state/activity")),
    list: () =>
      cli(["--json"], { home })
        .stdout.split("\n")
        .filter(Boolean)
        .map((text) => JSON.parse(text))
        .map((entry) => `${entry.kind}: ${entry.last ?? entry.title}`),
  };
}

test("what CI said of a push is kept for a repo's main branch only, and joins the session's message", () => {
  const { home, folder, pushed, close, said, commit, first } = project();
  assert.equal(pushed("passed", "--branch", "nav").status, 0);
  assert.equal(cli(["pushed", "passed", "--branch", "main"], { home, cwd: folder }).status, 0, "a trial's folder");
  assert.deepEqual(said(), []);
  commit("feat: made while CI ran");
  const { status, stdout } = pushed(
    "passed",
    "--branch",
    "main",
    "--commit",
    first,
    "--since",
    String(Math.floor(Date.now() / 1000) - 60),
    "--link",
    "https://ci.test/1",
  );
  assert.deepEqual([status, stdout], [0, ""]);
  const [push] = said();
  assert.deepEqual(
    [push.push, push.repo, push.branch, push.session, push.title, push.sha, push.links],
    ["passed", "app", "main", "s1", "feat(nav): wait", first, ["https://ci.test/1"]],
  );
  for (const bad of [[], ["maybe", "--branch", "main"], ["passed"], ["passed", "--branch", "main", "--commit", "nope"]])
    assert.equal(pushed(...bad).status, 64);
  close(DONE);
  assert.equal(said().at(-1).ahead, 1);
});

test("the same session in another repo is other work, and one on a new commit keeps the last one's report", () => {
  const { home, folder, env, close, commit, push, pushed, said, list } = project(),
    other = join(temp(), "docs");
  mkdirSync(other);
  for (const args of [
    ["init", "-q", "-b", "main"],
    ["-c", "user.name=t", "-c", "user.email=t@t.test", "commit", "-q", "--allow-empty", "-m", "docs: one"],
  ])
    assert.equal(spawnSync("git", args, { cwd: other }).status, 0);
  commit("feat: nav");
  push();
  pushed("passed", "--branch", "main");
  close("The nav is live.\n\nChecks: ran.");
  close("Looked at the docs.\n\nChecks: ran.", other);
  commit("feat: search");
  push();
  pushed("failed", "--branch", "main");
  close("Search broke CI.\n\nChecks: ran.");
  const [nav, docs, search] = said().filter((one) => one.closed),
    log = join(home, ".local/state/activity");
  assert.notEqual(docs.id, nav.id);
  assert.deepEqual([nav.branch, search.id], ["main", nav.id], "back in the first repo it's still that work");
  assert.equal(readFileSync(join(log, "reports", nav.report), "utf8"), "The nav is live.\n\nChecks: ran.");
  assert.notEqual(search.report, nav.report);
  assert.deepEqual(list(), ["wrong: CI failed on a push to main in app", "shipped: The nav is live"]);
});

test("a push says which waiting work it took to main, by its own name and rebased, and never what was there before", () => {
  const { git, commit, push, pushed, close, said, first } = project(),
    minutes = (n) => String(Math.floor(Date.now() / 1000) - n * 60);
  const as = ["-c", "user.name=t", "-c", "user.email=t@t.test"],
    waiting = {};
  pushed("passed", "--branch", "main", "--since", minutes(30));
  for (const name of ["nav", "tabs", "later"]) {
    git("checkout", "-q", "-b", name, first);
    waiting[name] = commit(`feat: ${name}`);
    close(`The ${name} work is ready.\n\nChecks: ran.`);
  }
  git("checkout", "-q", "main");
  git(...as, "merge", "-q", "--ff-only", "nav");
  git(...as, "cherry-pick", "tabs");
  push();
  pushed("passed", "--branch", "main", "--since", minutes(20));
  git(...as, "cherry-pick", "later");
  push();
  pushed("failed", "--branch", "main", "--since", minutes(10));
  const [, landed, next] = said().filter((one) => one.push);
  assert.deepEqual(landed.carries.toSorted(), [waiting.nav, waiting.tabs].sort());
  assert.deepEqual(next.carries, [waiting.later]);
});

test("what another session says later on the commit that landed doesn't take the place of the work", () => {
  const carried = push("z", "passed", 9, 10, { sha: "z", carries: ["one"] }),
    waits = (id, hour) => closed(id, hour, 0, { ahead: 1, sha: "one", session: "s2" });
  assert.deepEqual(told(waits("nav", 8), carried, waits("question", 15)), ["shipped: Work nav"]);
});

test("a push says what waited is on main, and leaves out what was reverted on the way", () => {
  const as = ["-c", "user.name=t", "-c", "user.email=t@t.test"],
    ago = (n) => String(Math.floor(Date.now() / 1000) - n * 60);
  const shipped = (backIn, merge) => {
    const p = project(),
      land = (result, minutes) => {
        p.push();
        cli(["pushed", result, "--branch", "main", "--since", ago(minutes)], {
          env: { ...p.env, CLAUDE_CODE_SESSION_ID: "land" },
          home: p.home,
          cwd: p.folder,
        });
      };
    p.pushed("passed", "--branch", "main", "--since", ago(30));
    p.git("checkout", "-q", "-b", "nav", p.first);
    p.commit("feat: nav");
    p.close("The nav is ready.\n\nChecks: ran.");
    p.git("checkout", "-q", "main");
    p.commit("feat: other");
    p.git(...as, ...(merge ? ["merge", "-q", "--no-ff", "-m", "merge nav"] : ["cherry-pick"]), "nav");
    land("failed", 20);
    p.git(...as, "revert", "--no-edit", ...(merge ? ["-m", "1"] : []), "HEAD");
    if (backIn) {
      land("failed", 15);
      p.git(...as, "revert", "--no-edit", "HEAD");
    }
    land("passed", 10);
    return cli(["--json"], { home: p.home })
      .stdout.split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((entry) => entry.kind === "shipped")
      .map((entry) => entry.title);
  };
  assert.deepEqual(
    [shipped(false), shipped(true), shipped(false, true), shipped(true, true)],
    [[], ["The nav is ready"], [], ["The nav is ready"]],
  );
});

test("a day's numbers: the usual time, where it went, and a cost only from sessions that shipped one thing", () => {
  const projects = temp(),
    spent = (session, millions) => {
      mkdirSync(join(projects, "app"), { recursive: true });
      writeFileSync(
        join(projects, "app", `${session}.jsonl`),
        JSON.stringify({
          type: "assistant",
          timestamp: iso(9, 30),
          message: { id: `m-${session}`, model: "claude-opus-5-6", usage: { output_tokens: millions * 1e6 } },
        }),
      );
    };
  const work = (session, ready, pushed) => [
    closed(`c-${session}`, 9 + ready[0], ready[1], { session, ahead: 1, sha: `${session}-a`, began: iso(9, 0) }),
    push(session, "passed", 9 + pushed[0], pushed[1] + 5, { session, sha: `${session}-a` }),
  ];
  const lines = [
    ...work("s1", [0, 30], [1, 0]),
    ...work("s2", [1, 0], [2, 0]),
    ...work("s3", [1, 30], [3, 0]),
    push("more", "passed", 14, 5, { session: "s3" }),
    closed("c-more", 14, 10, { session: "s3" }),
  ];
  for (const [session, millions] of [
    ["s1", 1],
    ["s2", 3],
    ["s3", 100],
  ])
    spent(session, millions);
  const says = dayTimes(linesIn([lines.join("\n")]), "2026-12-19", projects, at(19, 23)).split("\n");
  assert.deepEqual(says, [
    "4 things shipped on 2026-12-19",
    "  Time: usually live in 2h, half of them in 1h 30m to 2h 30m (3 have a time)",
    "  Where the time went: building 50%, waiting to go live 50%",
    "  Cost: usually $40.00 each (2 sessions that shipped one thing)",
    "For the trend line: shipped 4 · usually live in 2h, half of them in 1h 30m to 2h 30m · building 50%, waiting to go live 50% · usually $40.00 each",
  ]);
  const later = {
    type: "assistant",
    timestamp: new Date(at(21, 9)).toISOString(),
    message: { id: "later", model: "claude-opus-5-6", usage: { output_tokens: 5e6 } },
  };
  writeFileSync(
    join(projects, "app", "s1.jsonl"),
    `${readFileSync(join(projects, "app", "s1.jsonl"), "utf8")}\n${JSON.stringify(later)}`,
  );
  assert.equal(
    dayTimes(linesIn([lines.join("\n")]), "2026-12-19", projects, at(21, 12)).split("\n")[3],
    says[3],
    "what a session spent on a later day isn't in it",
  );
  const twice = [
    closed("c-s2", 12, 0, { session: "s2", sha: "m" }),
    line({
      id: "c-s2",
      at: iso(12, 10),
      kind: "shipped",
      merged: "https://github.com/me/app/pull/12",
      title: "Wait",
      last: "Work",
      repo: "app",
      sha: "m",
    }),
    push("after", "passed", 13, 0, { session: "s2", sha: "n".repeat(40), commits: [commit("n", "fix: a name")] }),
    closed("c-s2", 13, 5, { session: "s2", sha: "n".repeat(40) }),
  ];
  assert.match(
    dayTimes(linesIn([twice.join("\n")]), "2026-12-19", projects, at(19, 23)),
    /^2 things[^]*no session shipped one thing alone/,
    "a merge and what was pushed after it are two",
  );
  assert.equal(dayTimes([], "2026-12-19", projects), "Nothing shipped on 2026-12-19.");
  assert.match(cli(["times", "2026-12-19"]).stdout, /^Nothing shipped/);
  for (const day of ["soon", "2026-13-45", "2026-02-30"]) assert.equal(cli(["times", day]).status, 64);
});

test("a closing message says when the one before it got its go, and when its first final review began", () => {
  const { home, folder, env, git, commit, push, said } = project(),
    file = join(home, "s1.jsonl"),
    at = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString();
  const message = (minutes, origin) =>
      JSON.stringify({ type: "user", timestamp: at(minutes), origin, message: { content: "go" } }),
    agent = (minutes, subagent_type) =>
      JSON.stringify({
        type: "assistant",
        timestamp: at(minutes),
        message: { content: [{ type: "tool_use", name: "Agent", input: { subagent_type } }] },
      });
  const lines = [
    message(-60, { kind: "human" }),
    agent(-30, "critic"),
    agent(-20, "tc:reviewer"),
    agent(-10, "reviewer"),
  ];
  const close = () => {
    writeFileSync(file, lines.join("\n"));
    ended(home, DONE, { cwd: folder, transcript_path: file }, env);
    const { resumed, reviewed } = said().at(-1);
    return { resumed, reviewed };
  };
  const reviewed = JSON.parse(lines[2]).timestamp;
  commit("feat: nav");
  assert.deepEqual(close(), { resumed: undefined, reviewed }, "nothing was held yet");
  lines.push(message(1, { kind: "peer", name: "tabs" }), message(2, { kind: "task-notification" }));
  assert.equal(close().resumed, undefined, "what another worker says is no go");
  lines.push(message(3, { kind: "peer", name: "hq" }), message(4, { kind: "human" }));
  push();
  assert.deepEqual(close(), { resumed: JSON.parse(lines[6]).timestamp, reviewed });
});

test("a closing message says when a person's first message for that work was", () => {
  const { home, folder, env, git, commit, push, pushed, said } = project(),
    file = join(home, "s1.jsonl"),
    ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  const message = (minutes, kind) =>
    JSON.stringify({ type: "user", timestamp: ago(minutes), origin: { kind }, message: { content: "go" } });
  const close = () => {
    ended(home, DONE, { cwd: folder, transcript_path: file }, env);
    return Date.parse(said().at(-1).began ?? "") || null;
  };
  assert.equal(close(), null, "no transcript");
  const lines = [message(60, "peer"), message(50, "human"), message(40, "human")];
  writeFileSync(file, lines.join("\n"));
  const began = Date.parse(JSON.parse(lines[1]).timestamp);
  assert.equal(close(), began);
  commit("feat: nav");
  push();
  pushed("passed", "--branch", "main", "--since", String(Math.floor(Date.now() / 1000) - 30 * 60));
  assert.equal(close(), began, "still about what went out");
  commit("feat: tabs");
  assert.equal(close(), null, "nobody has typed since that push");
  lines.push(message(20, "task-notification"), message(10, "human"), message(5, "human"));
  writeFileSync(file, lines.join("\n"));
  assert.equal(close(), Date.parse(JSON.parse(lines[4]).timestamp));
  // Its deploy failed, the sidebar saw GitHub's own runs of that same commit pass, and it's fixed forward.
  const since = (seconds) => String(Math.floor(Date.now() / 1000) - seconds),
    run = "https://github.com/me/app/actions/runs/1";
  push();
  pushed("failed", "--branch", "main", "--since", since(480), "--link", "https://dash.test/d");
  cli(
    [
      "pushed",
      "passed",
      "--branch",
      "main",
      "--since",
      since(473),
      "--commit",
      git("rev-parse", "HEAD"),
      "--link",
      run,
    ],
    { home, env: { ...env, CLAUDE_CODE_SESSION_ID: "" }, cwd: folder },
  );
  commit("fix: ci");
  push();
  pushed("passed", "--branch", "main", "--since", since(60), "--link", run);
  assert.equal(close(), Date.parse(JSON.parse(lines[4]).timestamp), "the failed commit's own pass isn't the fix");
});

test("a push has its commit's whole subject, since GitHub's title for a run is cut", () => {
  const { pushed, said, commit, push } = project(),
    title = "fix(nav): keep the menu open while a row in it is dragged to another list";
  const sha = commit(title),
    gone = "f".repeat(40);
  push();
  pushed("passed", "--branch", "main", "--commit", sha, "--by", "nav", "--title", `${title.slice(0, 60)}…`);
  pushed("passed", "--branch", "main", "--commit", gone, "--by", "nav", "--title", "feat: made elsewhere");
  assert.deepEqual(
    said().map((line) => line.title),
    [title, "feat: made elsewhere"],
    "one that isn't fetched here has only what GitHub calls it",
  );
});

test("the same commit in a source repo and in its fork is two pushes", () => {
  const source = push("1", "failed", 9, 10, { sha: "one", session: "s1" }),
    fork = push("1", "passed", 9, 12, { sha: "one", session: "s2", repo: "fork" });
  const work = closed("a", 9, 20, { sha: "one", session: "s2", repo: "fork" }),
    both = ["shipped: Work a", "wrong: CI failed on a push to main in app"];
  assert.deepEqual(told(source, fork, work).sort(), both);
  assert.deepEqual(told(fork, source, work).sort(), both, "whichever was told first");
  assert.match(only(source, fork)[0].more, /It hasn't passed since/);
  // The source's push began first, and says nothing of when the fork's did.
  const passed = push("0", "passed", 9, 0, { repo: "fork", since: iso(8, 50) });
  assert.deepEqual(
    told(
      push("1", "failed", 8, 40, { since: iso(8, 30) }),
      passed,
      push("1", "failed", 9, 12, { repo: "fork" }),
    ).sort(),
    ["wrong: CI failed on a push to main in app", "wrong: CI failed on a push to main in fork"],
  );
  const failed = only(source, push("1", "failed", 9, 12, { repo: "fork" }));
  assert.equal(new Set(failed.map((entry) => entry.id)).size, 2, "each opens on its own");
});

test("a doc to read stays in the log when its session says more without one, until that is live", () => {
  const doc = closed("a", 9, 0, { sha: "one", doc: true, title: "The plan is ready" }),
    more = closed("a", 9, 20, { sha: "two", title: "The last edit is shorter" });
  assert.deepEqual(told(doc, more), ["read: The plan is ready"]);
  assert.deepEqual(told(doc, push("2", "passed", 9, 15, { sha: "two" }), more), ["shipped: The last edit is shorter"]);
  assert.deepEqual(told(doc, closed("a", 9, 20, { sha: "one", doc: true, title: "The plan has two more questions" })), [
    "read: The plan has two more questions",
  ]);
  const live = push("1", "passed", 9, 2, { sha: "one" });
  assert.deepEqual(
    told(doc, live, closed("a", 9, 20, { sha: "one", title: "It's live" })),
    ["shipped: It's live"],
    "one that shipped isn't waiting to be read",
  );
});

// The sidebar hears of GitHub's own runs alone, and push-watch of a deploy beside them too.
test("a deploy that failed stands until a look that saw it says it passed", () => {
  const runs = "https://github.com/me/app/actions/runs/7",
    deploy = "https://dash.test/build/1",
    close = closed("a", 9, 5);
  const ci = (hour, minute, more) => push("1", "passed", hour, minute, { since: iso(9, 4), links: [runs], ...more }),
    failed = push("1", "failed", 9, 20, { since: iso(9, 4), links: [runs, deploy] });
  const wrong = ["wrong: CI failed on a push to main in app"],
    last = (...lines) =>
      only(...lines)
        .find((entry) => entry.kind === "wrong")
        .more.split("\n")
        .at(-1);
  for (const lines of [
    [close, ci(9, 10), failed],
    [close, failed, ci(9, 30)],
    [close, push("1", "passed", 9, 10, { since: iso(9, 4), links: [runs, deploy] }), failed],
  ]) {
    assert.deepEqual(told(...lines), wrong);
    assert.equal(last(...lines), "It hasn't passed since.");
  }
  const rebuilt = ci(9, 40, { links: [runs, "https://dash.test/build/2"] });
  assert.deepEqual(told(close, ci(9, 10), failed, rebuilt).sort(), ["shipped: Work a", ...wrong], "built again");
  assert.equal(last(close, ci(9, 10), failed, rebuilt), "Passed again at 9:40am.");
  assert.equal(last(close, ci(9, 10), failed, push("2", "passed", 9, 50)), "Passed again at 9:50am.", "a later push");
  assert.deepEqual(
    told(close, ci(9, 10), push("1", "failed", 9, 20, { since: iso(9, 4), links: [runs] })),
    ["shipped: Work a"],
    "CI alone, run again after it passed",
  );
});

test("watching a failed commit again doesn't undo the pass that followed it", () => {
  const again = push("1", "failed", 9, 30, { since: iso(9, 29) }),
    says = (...lines) => only(...lines).map((entry) => entry.more.split("\n").at(-1));
  assert.deepEqual(says(push("1", "failed", 9, 10), again, push("1", "passed", 9, 40, { since: iso(9, 5) })), [
    "Passed again at 9:40am.",
  ]);
  assert.deepEqual(says(push("1", "failed", 9, 10), push("2", "passed", 9, 20), again), ["Passed again at 9:20am."]);
  assert.deepEqual(told(push("1", "passed", 9, 10), again), [], "a commit that passed once isn't a failed push");
});

// push-watch ends before a Mac that hasn't started, so that run can fail once the push is down as passed.
test("a run that fails after its push passed without it is a failed push", () => {
  const run = (n) => `https://github.com/me/app/actions/runs/${n}`,
    of = (result, minute, ...runs) => push("1", result, 9, minute, { since: iso(9, 4), links: runs.map(run) });
  const says = (...lines) =>
      only(...lines)
        .filter((entry) => entry.kind === "wrong")
        .map((entry) => [entry.title, entry.more.split("\n").at(-1)]),
    title = "CI failed on a push to main in app";
  const passed = of("passed", 10, 1),
    late = of("failed", 30, 2);
  assert.deepEqual(says(passed, late), [[title, "It hasn't passed since."]]);
  assert.deepEqual(
    says(passed, late, of("failed", 31, 1, 2)),
    [[title, "It hasn't passed since."]],
    "told by the sidebar and by a watch, it's one",
  );
  assert.deepEqual(says(passed, late, of("passed", 40, 1, 2)), [[title, "Passed again at 9:40am."]]);
  assert.deepEqual(
    says(passed, late, push("2", "passed", 9, 50)),
    [[title, "Passed again at 9:50am."]],
    "a later push",
  );
  assert.deepEqual(says(of("passed", 10, 1, 2), late), [], "a run that pass had seen");
  assert.deepEqual(says(passed, push("2", "passed", 9, 20), late), [], "a later push passed already");
  const twice = only(of("failed", 6, 1), passed, late).filter((entry) => entry.kind === "wrong");
  assert.deepEqual(
    [twice.length, new Set(twice.map((entry) => entry.id)).size],
    [2, 2],
    "one that had failed before too, each a row of its own",
  );
  assert.ok(told(closed("a", 9, 5), passed, late).includes("shipped: Work a"), "what went live stays so");
});

test("two windows that tell of one merge at once make one entry", () => {
  const { home, folder, env } = project(),
    args = ["merged", "https://github.com/me/app/pull/12", "--branch", "x", "--title", "feat: search"];
  const ids = [0, 1].map(() => {
    const to = temp();
    cli(args, { home: to, env: { ...env, TMPDIR: to, TEMP: to, TMP: to }, cwd: folder });
    return JSON.parse(cli(["--json"], { home: to }).stdout).id;
  });
  assert.equal(ids[0], ids[1], "each wrote it without seeing the other's");
});

test("nothing run in a private test window is written down", () => {
  const { home, folder, env, said } = project(),
    trial = { home, env: { ...env, HC_SESSION: "try-1797794361-3519709" }, cwd: folder };
  ended(home, "It's live.\n\nChecks: ran.", { cwd: folder }, trial.env);
  for (const args of [
    ["pushed", "failed", "--branch", "main"],
    ["merged", "https://github.com/me/app/pull/1", "--branch", "x", "--title", "T"],
    ["add", "decided", "a"],
  ])
    assert.equal(cli(args, trial).status, 0);
  assert.deepEqual(said(), []);
});

test("a doc's entry keeps its own report when the session says more on the same commit", () => {
  const { home, close, said, list } = project(),
    doc = join(home, "docs/nav/plan.md");
  mkdirSync(join(home, "docs/nav"), { recursive: true });
  writeFileSync(doc, "# Nav\n");
  close(`[The plan](${doc.replaceAll("\\", "/")}) is ready.\n\nChecks: ran.`);
  close("The last edit is shorter.\n\nChecks: ran.");
  const [plan, edit] = said();
  assert.deepEqual([plan.doc, edit.doc, edit.id], [true, false, plan.id]);
  assert.notEqual(edit.report, plan.report);
  close(`[The plan](${doc.replaceAll("\\", "/")}) has two more questions.\n\nChecks: ran.`);
  assert.deepEqual(
    list(),
    ["read: The plan has two more questions"],
    "and the next word on the doc is still that entry",
  );
});

test("a new doc after one whose work shipped is there to read, beside what shipped", () => {
  const { home, close, commit, push, pushed, list } = project(),
    link = (name) => {
      mkdirSync(join(home, "docs/nav"), { recursive: true });
      const file = join(home, `docs/nav/${name}.md`);
      writeFileSync(file, "# Nav\n");
      return file.replaceAll("\\", "/");
    };
  pushed("passed", "--branch", "main");
  close(`It's live, and [the plan](${link("plan")}) is ticked off.\n\nChecks: ran.`);
  close("Nothing is outstanding.\n\nChecks: ran.");
  close(`[The research](${link("research")}) is ready to read.\n\nChecks: ran.`);
  assert.deepEqual(list(), ["read: The research is ready to read", "shipped: Nothing is outstanding"]);
});

test("a merged pull request ships the last message of its branch, once, at the time it merged", () => {
  const { home, folder, env, git, close, commit, list, said } = project(),
    now = Date.now(), // The times are only seconds ahead, since just before midnight a later one is tomorrow's and not in the list.
    url = "https://github.com/me/app/pull/12";
  const merged = (more = [], number = 12) =>
    cli(
      [
        "merged",
        url.replace("12", number),
        "--branch",
        "nav",
        "--title",
        "ABC-9 feat(nav): wait for the session",
        "--more",
        "It waits for it.",
        "--at",
        String(now + 5000),
        ...more,
      ],
      { home, env, cwd: folder },
    );
  git("checkout", "-q", "-b", "nav");
  commit("feat: nav");
  close("The nav is a draft.\n\nChecks: ran.");
  append(
    {
      id: "final",
      closed: true,
      session: "s9",
      repo: "app",
      branch: "nav",
      sha: "x",
      ahead: 2,
      title: "The nav no longer flickers",
      more: "It waits.",
      by: "nav-flicker",
      report: "2026-12-19-final.md",
      links: ["https://a.test"],
    },
    now + 1000,
    join(home, ".local/state/activity"),
  );
  append(
    { id: "other", closed: true, session: "s9", repo: "app", branch: "menu", ahead: 2, title: "Another branch" },
    now + 2000,
    join(home, ".local/state/activity"),
  );
  assert.deepEqual(list(), []);
  assert.deepEqual([merged().status, merged().status], [0, 0]);
  assert.deepEqual(list(), ["shipped: The nav no longer flickers"]);
  const [entry] = cli(["--json"], { home })
    .stdout.split("\n")
    .filter(Boolean)
    .map((text) => JSON.parse(text));
  assert.deepEqual(
    [entry.title, entry.id, entry.more, entry.by, entry.report, entry.links, entry.at],
    [
      "Wait for the session",
      "final",
      "It waits for it.",
      "nav-flicker",
      "2026-12-19-final.md",
      [url, "https://a.test"],
      now + 5000,
    ],
  );
  assert.equal(said().filter((one) => one.merged).length, 1);
  // The next one from a branch of the same name is other work, and has no message of its own.
  merged(["--by", "menu", "--at", String(now + 6000)], 13);
  assert.deepEqual(list(), ["shipped: Wait for the session", "shipped: The nav no longer flickers"]);
});

const PULL = "https://github.com/me/app/pull/";
// A session that closed on two branches, the second on top of the first when `stacked`, with nothing out yet.
function twoBranches(stacked = false) {
  const all = project(),
    { git, commit, close } = all;
  const sha = Object.fromEntries(
    ["nav", "search"].map((name) => {
      git("checkout", "-q", "-b", name, ...(stacked ? [] : ["main"]));
      const at = commit(`feat: ${name}`);
      close(`The ${name} is built.\n\nChecks: ran.`);
      return [name, at];
    }),
  );
  return { ...all, sha };
}

test("two branches pushed to main are two entries, in either order, whether the session says so or not", () => {
  const plain = twoBranches();
  for (const name of ["nav", "search"]) {
    plain.git("checkout", "-q", name);
    plain.push();
    plain.pushed("passed", "--branch", "main", "--commit", plain.sha[name], "--by", "");
  }
  assert.deepEqual(plain.list().sort(), ["shipped: The nav is built", "shipped: The search is built"]);
  for (const order of [
    ["nav", "search"],
    ["search", "nav"],
  ]) {
    const { squash, pushed, close, list } = twoBranches();
    for (const name of order) {
      squash(name);
      pushed("passed", "--branch", "main");
      close(`The ${name} is live.\n\nChecks: ran.`);
    }
    close("All clean.\n\nChecks: ran.");
    assert.deepEqual(
      list().sort(),
      ["shipped: The nav is live", "shipped: The search is live"]
        .map((one) => one.replace(`The ${order[1]} is live`, "All clean"))
        .sort(),
      order.join(),
    );
  }
});

test("a second pull request never takes the first one's entry, told of before or after its session speaks", () => {
  // The second is on top of the first, or the next from its branch, and began before the first merged, after, or before a fetch.
  for (const [next, began] of [
    ["search", "before"],
    ["search", "after"],
    ["nav", "after"],
    ["nav", "unfetched"],
  ]) {
    const { git, commit, close, squash, merge, pushed, links } = project(),
      first = () => {
        if (began !== "unfetched") squash("nav");
        merge("nav", 12);
      };
    git("checkout", "-q", "-b", "nav");
    commit("feat: nav");
    close("The nav is built.\n\nChecks: ran.");
    if (began !== "before") first();
    git("checkout", "-q", "nav");
    if (next !== "nav") git("checkout", "-q", "-b", next);
    commit("feat: search");
    close("The search is built.\n\nChecks: ran.");
    if (began === "before") first();
    squash(next);
    close("The search is merged.\n\nChecks: ran.");
    pushed("passed", "--branch", "main", "--by", "");
    const nav = ["The nav is built", `${PULL}12`];
    assert.deepEqual(links(), [nav, ["The search is merged"]], `${next}, ${began}`);
    merge(next, 13);
    assert.deepEqual(links(), [nav, ["The search is built", `${PULL}13`]], `${next}, ${began}`);
  }
});

test("a session still on its branch goes on with its entry, after another commit and after the merge", () => {
  const { git, commit, close, squash, merge, said, links } = project();
  git("checkout", "-q", "-b", "nav");
  commit("feat: nav");
  close("The nav is built.\n\nChecks: ran.");
  commit("feat: shorter nav");
  close("The nav is shorter.\n\nChecks: ran.");
  squash("nav");
  merge("nav", 12);
  git("checkout", "-q", "nav");
  close("It's merged.\n\nChecks: ran.");
  assert.equal(new Set(said().map((one) => one.id)).size, 1);
  assert.deepEqual(links(), [["It's merged", `${PULL}12`]]);
});

test("work that moves to another branch, like main, stays one entry", () => {
  const { git, close, commit, push, pushed, list } = project();
  git("checkout", "-q", "-b", "nav");
  commit("feat: nav");
  close("The nav is built.\n\nChecks: ran.");
  git("checkout", "-q", "-b", "renamed");
  close("The nav's branch has a better name.\n\nChecks: ran.");
  git("checkout", "-q", "main");
  git("merge", "-q", "--ff-only", "nav");
  close("The nav is on main. Push it?\n\nChecks: ran.");
  push();
  pushed("passed", "--branch", "main", "--by", "");
  assert.deepEqual(list(), ["shipped: The nav is on main"]);
});

test("the same words on the next day are a new entry, and the first day keeps its own", () => {
  const { home, folder, env, close, said } = project();
  ahead -= 86_400_000;
  ended(home, DONE, { cwd: folder }, env);
  ahead += 86_400_000;
  close(DONE);
  assert.equal(new Set(said().map((one) => dayOf(one.at))).size, 2);
  assert.equal(new Set(said().map((one) => one.id)).size, 2);
});

test("new work after a push keeps what shipped, and waits for its own", () => {
  const { pushed, close, commit, push, list } = project();
  commit("feat: nav");
  close("The nav is built. Want me to push it?\n\nChecks: ran.");
  assert.deepEqual(list(), []);
  push();
  pushed("passed", "--branch", "main");
  assert.deepEqual(list(), ["shipped: The nav is built"]);
  commit("feat: search");
  close("Search is built on a branch. It isn't pushed.\n\nChecks: ran.");
  assert.deepEqual(list(), ["shipped: The nav is built"]);
});

test("a doc is there to read when no commit waits, and work in a worktree is its repo's", () => {
  const { home, close, commit, list, said, git } = project(),
    message = `The plan is at \`${join(home, "docs", "nav", "plan.md")}\`.\n\nChecks: none.`;
  close(message);
  assert.equal(list().length, 1);
  assert.match(list()[0], /^read: The plan is at/);
  commit("feat: nav");
  close(message);
  assert.equal(said().at(-1).doc, false);
  const tree = join(temp(), "nav-tree");
  git("worktree", "add", "-q", tree);
  close(DONE, tree);
  assert.equal(said().at(-1).repo, "app");
});

test("OpenCode's add-on writes down a finished task, and not a question or a stopped turn", async () => {
  const { home, folder, env, said } = project(),
    bin = join(home, ".local/bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(
    join(bin, "activity"),
    `require("node:child_process").spawnSync(process.execPath, [${JSON.stringify(SCRIPT)}, ...process.argv.slice(2)], { stdio: "inherit" });`,
  );
  // The add-on asks its own program for a session's last reply with \`api\`, which here is Node and this file.
  const replies = { asks: "Which one?", stopped: "It was stopped.\n\nChecks: ran.", done: DONE, second: DONE };
  writeFileSync(
    join(folder, "api"),
    `const of = process.argv.find((arg) => arg.startsWith("sessionID="))?.slice(10);
    console.log(JSON.stringify({ data: process.argv[2] === "session.message.list" ? [{ type: "assistant", content: [{ type: "reasoning", text: "hidden" }, { type: "text", text: ${JSON.stringify(replies)}[of] ?? "" }] }] : [] }));`,
  );
  const drive = `const { default: plugin } = await import(${JSON.stringify(new URL("../opencode/tc-context/tui.js", import.meta.url).href)});
    let shown;
    const listeners = [], tell = (said) => listeners.forEach((fn) => fn(said));
    plugin.setup({ ui: { router: { current: () => ({ type: "session", sessionID: shown }) } }, data: { listen: (fn) => { listeners.push(fn); return () => {}; }, session: { get: () => undefined } } });
    for (const [sessionID, how] of [["asks", "succeeded"], ["stopped", "interrupted"], ["done", "succeeded"], ["second", "succeeded"]]) { shown = sessionID; tell({ details: { type: "session.execution." + how, data: { sessionID } } }); }`;
  // Without hc, so it can't reach a Herdr that runs on this machine.
  const PATH = process.env.PATH.split(delimiter)
    .filter((dir) => !["hc", "hc.exe", "hc.cmd"].some((name) => existsSync(join(dir, name))))
    .join(delimiter);
  const tui = spawn(process.execPath, ["--input-type=module", "-e", drive], {
    cwd: folder,
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...setting(home, env),
      ...clocked(),
      PATH,
      CLAUDE_CODE_SESSION_ID: "",
      HC_TERMINAL_ID: "t1",
    },
  });
  try {
    for (const until = Date.now() + 20_000; said().length < 2 && Date.now() < until;)
      await new Promise((resolve) => setTimeout(resolve, 50));
  } finally {
    tui.kill();
  }
  // Each session is its own, though both ran in one window, and its push is found by the id OpenCode gives its commands.
  assert.deepEqual(
    said()
      .map((one) => [one.title, one.session, one.repo])
      .sort(),
    [
      ["The nav no longer flickers", "done", "app"],
      ["The nav no longer flickers", "second", "app"],
    ],
  );
  assert.equal(new Set(said().map((one) => one.id)).size, 2);
  cli(["pushed", "passed", "--branch", "main"], {
    home,
    cwd: folder,
    env: { ...env, CLAUDE_CODE_SESSION_ID: "", HC_TERMINAL_ID: "", OPENCODE_SESSION_ID: "done" },
  });
  assert.equal(said().at(-1).session, "done");
});

// ---- answers typed in chat

const questionAt = (path, id, to = "t7", more = {}) => ({
  key: path,
  path,
  title: "Picks",
  needs: true,
  whole: true,
  to: { address: to, name: "nav" },
  questions: [
    {
      key: `k${id}`,
      id,
      title: `Question ${id}?`,
      options: [
        { letter: "a", label: "One" },
        { letter: "b", label: "Two" },
      ],
      ...more,
    },
  ],
});
// A home with these questions open, and an `hc` that says who runs the command.
function asked(docs, { board, me = { address: "t7", name: "nav" }, others } = {}) {
  const { home, env } = inHerdr(me, others);
  mkdirSync(join(home, ".config/herdr-app"), { recursive: true });
  writeFileSync(join(home, ".config/herdr-app/shared.json"), JSON.stringify({ "tc.docs.questions": docs }));
  if (board) {
    mkdirSync(join(home, ".local/state/hq"), { recursive: true });
    writeFileSync(join(home, ".local/state/hq/board.md"), board);
  }
  return { home, cwd: home, env: { ...env, HERDR_APP_HOME: "", HC_SESSION: "" } };
}
const answersOf = ({ home }) => {
  const dir = join(home, ".local/state/activity");
  return existsSync(dir)
    ? answersIn(
        readdirSync(dir)
          .filter((name) => name.endsWith(".jsonl"))
          .map((name) => readFileSync(join(dir, name), "utf8")),
      )
    : [];
};
const type = (where, prompt, more) => {
  const r = cli(["said"], {
    ...where,
    input: JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt, ...more }),
  });
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
};
const brief = (all) => all.map((one) => [one.id, one.pick, one.note, one.back, one.to, one.typed]);

test("a typed answer uses the chat that submitted it, and a marked one the session on the terminal", () => {
  const where = asked([questionAt("/d/a.md", "20"), questionAt("/d/b.md", "21"), questionAt("/d/c.md", "22")], {
    me: { address: "t7", name: "nav", labels: { "tc.session": "after-clear" } },
  });
  type(where, "20a", { session_id: "before-clear" });
  assert.equal(cli(["answer", "21b"], where).status, 0);
  assert.equal(cli(["add", "decided", "22a: One"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["before-clear", "after-clear", "after-clear"],
  );
});

test("HQ's own unmarked board questions keep its chat for typed and marked answers", () => {
  const where = asked([], {
    board: "## Needs you\n- 30. hq: menu look (a, pick: one / b: two)\n- 31. hq: font (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "current" } },
  });
  type(where, "30b", { session_id: "typed" });
  assert.equal(cli(["answer", "31a"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["typed", "current"],
  );
});

test("a word in brackets leaves the answer with HQ or the worker whose address follows it", () => {
  const where = asked([], {
    board:
      "## Needs you\n- 30. hq (today): menu look (a, pick: one / b: two)\n- 31. nav (tomorrow) (vps/t3): font (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "boss" } },
    others: [{ address: "vps/t3", status: "idle", labels: { "tc.session": "worker" } }],
  });
  assert.equal(cli(["answer", "30a", "31b"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["boss", "worker"],
  );
});

test("a board answer can't give a closed worker's question to the only nav left", () => {
  const where = asked([], {
    board:
      "## Needs you\n- 30. nav: menu look (a, pick: one / b: two)\n- 31. nav (t2cv): font (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "boss" } },
    others: [{ name: "nav", address: "t8", status: "working", labels: { "tc.session": "new" } }],
  });
  type(where, "30b 31a", { session_id: "boss" });
  assert.deepEqual(
    answersOf(where).map((a) => [a.who, a.asker]),
    [
      ["nav", undefined],
      ["nav", undefined],
    ],
  );
});

test("a worker HQ picked up has its name only as a label, which can outlive the session", () => {
  const where = asked([], {
    board:
      "## Needs you\n- 30. nav (t9): menu look (a, pick: one / b: two)\n- 31. nav (t8): font (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "boss" } },
    others: [
      { address: "t8", status: null, labels: { "tc.agent": "nav", "tc.session": "gone" } },
      { address: "t9", status: "idle", labels: { "tc.agent": "nav", "tc.session": "worker" } },
    ],
  });
  assert.equal(cli(["answer", "30a", "31b"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["worker", undefined],
  );
});

test("a pick typed to the session that asked is written down once, with its question", () => {
  const where = asked([questionAt("/d/a.md", "20"), questionAt("/d/b.md", "21", "t9")]);
  type(where, "20b but smaller, 21a");
  type(where, "20b but smaller, 21a");
  assert.deepEqual(
    brief(answersOf(where)),
    [["20", "b", "but smaller, 21a", false, "t7", "t7"]],
    "21 is another session's",
  );
  const [entry] = entriesOn(dayOf(Date.now()), join(where.home, ".local/state/activity"));
  assert.deepEqual([entry.kind, entry.title, entry.by], ["decided", "20b: Two. Question 20?", "nav"]);
  type(where, "20: neither");
  assert.deepEqual(brief(answersOf(where)).at(-1), ["20", "", "neither", true, "t7", "t7"]);
});

// Claude Code hands its hook a session's first prompt from the command line as if a person had typed it (2026-12-25).
test("a brief a session was started with answers nothing, and what the person types there after it does", () => {
  const notes = `Build R1 and R3, each as its option a. Leave R2 alone: it's question 378 and waits on Tommy.

Notes per pick:
- R1: reword dispatch.md:9 and trim at least as many bytes from the same file.
- R3: inside the existing hq-wait.sh, 45 minutes, once per silence, no new script.`,
    asks = ["R1", "R2", "R3"].map((id) => questionAt(`/d/${id}.md`, id)),
    startedWith = (said, more = {}) =>
      asked(asks, { me: { address: "t7", name: "nav", argv: ["claude", "--name", "nav", said], ...more } });
  for (const said of [notes, `${notes}\n- R2: a`, "R2: a"]) {
    const where = startedWith(said);
    type(where, said);
    type(where, `${said.replaceAll("\n", "\r\n")}\n`);
    assert.deepEqual(answersOf(where), [], said);
    type(where, "R2: b");
    assert.deepEqual(brief(answersOf(where)), [["R2", "b", "", false, "t7", "t7"]]);
  }
  // One started in a shell, whose own command says nothing of it.
  const inShell = startedWith("-l", { foreground: { argv: ["claude", notes] } });
  type(inShell, notes);
  assert.deepEqual(answersOf(inShell), []);
});

test("what the transcript says no person typed answers nothing, and what one typed does, also when it isn't there yet", () => {
  const said = (text, more) => ({ type: "user", message: { role: "user", content: text }, ...more }),
    person = { origin: { kind: "human" }, promptSource: "typed" },
    told = (lines, prompt = "20a") => {
      const where = asked([questionAt("/d/a.md", "20")]),
        file = join(where.home, "transcript.jsonl");
      writeFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
      type(where, prompt, { transcript_path: file });
      return answersOf(where).map((one) => one.pick);
    };
  const reminder = said("20a", { isMeta: true, promptSource: "system" }),
    peer = said("20a", { isMeta: true, promptSource: "system", origin: { kind: "peer", name: "hq" } });
  assert.deepEqual(told([reminder]), [], "a reminder a session set for itself");
  assert.deepEqual(told([peer]), [], "another session's");
  assert.deepEqual(told([said("20a", person)]), ["a"]);
  assert.deepEqual(told([reminder, said("20a", person)]), ["a"], "the person says the same after it");
  assert.deepEqual(told([said([{ type: "text", text: "20a" }], person)]), ["a"], "with a picture beside it");
  assert.deepEqual(told([said("thanks", person)]), ["a"], "not written yet");
  assert.deepEqual(told([said("20a", { promptSource: "sdk" })]), [], "a `claude -p` that a session runs");
  // Real lines say when, and one typed while a turn runs is kept in another shape.
  const ago = (ms) => ({ timestamp: new Date(Date.now() - ms).toISOString() }),
    midTurn = (prompt, kind) => ({
      type: "attachment",
      attachment: { type: "queued_command", prompt, origin: { kind } },
    });
  assert.deepEqual(told([{ ...reminder, ...ago(3_600_000) }]), ["a"], "an old reminder's words, typed now");
  assert.deepEqual(told([{ ...reminder, ...ago(2000) }]), []);
  assert.deepEqual(
    told([
      { ...said("20a", person), ...ago(3_600_000) },
      { ...reminder, ...ago(0) },
    ]),
    [],
  );
  assert.deepEqual(told([{ ...reminder, ...ago(9000) }, midTurn("20a", "human")]), ["a"]);
  assert.deepEqual(told([midTurn([{ type: "text", text: "20a" }], "human")]), ["a"]);
  assert.deepEqual(told([midTurn("20a", "peer")]), []);
  assert.deepEqual(told([], '<cross-session-message from="x" from-name="hq">\n20a\n</cross-session-message>'), []);
  assert.deepEqual(
    told([], 'Another Claude session sent a message:\n<agent-message from="x">\n20a\n</agent-message>'),
    [],
  );
});

test("HQ hears an answer to any agent's question and to its board's, and a plain message writes nothing", () => {
  const where = asked([questionAt("/d/a.md", "20")], {
    board: "## Needs you\n\n- 30. nav (t7): menu look (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "boss" } },
    others: [{ address: "t7", name: "nav", status: "idle", labels: { "tc.session": "worker" } }],
  });
  type(where, "why is 20 still open?");
  assert.deepEqual(answersOf(where), []);
  type(where, "20a 30b", { session_id: "boss" });
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["worker", "worker"],
  );
  assert.deepEqual(brief(answersOf(where)), [
    ["20", "a", "", false, "t7", "t4"],
    ["30", "b", "", false, "", "t4"],
  ]);
  assert.deepEqual(
    answersOf(where).map((one) => one.who),
    [undefined, "nav"],
    "whose line it was, since HQ can give the number to another",
  );
});

test("a letter typed to HQ for a question a doc has too is the choice on HQ's board", () => {
  const HQ = { address: "t4", labels: { "tc.agent": "hq" } },
    docIn = ({ home }) => `${home.replaceAll("\\", "/")}/docs/a.md`;
  const ask = (more, me = HQ) => {
    const where = asked([], {
      board: `## Needs you\n\n- 20. nav: question 20 (${more} / b: Two). In ~/docs/a.md\n`,
      me,
    });
    writeFileSync(
      join(where.home, ".config/herdr-app/shared.json"),
      JSON.stringify({ "tc.docs.questions": [questionAt(docIn(where), "20")] }),
    );
    return where;
  };
  const told = (where) => answersOf(where).map((one) => [one.key, one.pick, one.says, one.doc === docIn(where)]),
    other = ask("a, pick: wait");
  type(other, "20a");
  assert.deepEqual(told(other), [["board-20", "a", "wait", true]], "its words, where the doc's a is another choice");
  // Their own words with the pick are the answer, whatever a session marks after it, but not another pick.
  const theirs = ask("a, pick: wait");
  type(theirs, "20b but blue");
  cli(["answer", "20b"], theirs);
  assert.deepEqual(
    answersOf(theirs).map((one) => [one.pick, one.marked ?? false]),
    [["b", false]],
  );
  cli(["answer", "20a"], theirs);
  assert.deepEqual(
    answersOf(theirs).map((one) => [one.pick, one.marked ?? false]),
    [
      ["b", false],
      ["a", true],
    ],
  );
  const marked = ask("a, pick: wait");
  assert.match(cli(["answer", "20a"], marked).stdout, /Marked 20/);
  assert.deepEqual(told(marked), [["board-20", "a", "wait", true]]);
  for (const words of ["a, pick: **One**", "a, pick"]) {
    const same = ask(words);
    type(same, "20a");
    assert.deepEqual(told(same), [["k20", "a", "One", true]], "the doc's own, where the board says nothing else");
  }

  const nobodys = ask("a, pick: wait", { address: "t7", name: "nav" }),
    file = join(nobodys.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8"));
  shared["tc.docs.questions"][0].to = { address: null, name: null };
  writeFileSync(file, JSON.stringify(shared));
  assert.match(
    cli(["answer", "20a"], nobodys).stdout,
    /Marked 20/,
    "a doc's whose session isn't known, by any session",
  );

  const own = ask("a, pick: wait", { address: "t7", name: "nav" });
  type(own, "20a");
  assert.deepEqual(told(own), [["k20", "a", "One", true]], "typed to the session that asked, it's the doc's");
});

test("a question that came back as it was can be answered in the same words again", () => {
  const where = asked([questionAt("/d/a.md", "20")]),
    file = join(where.home, ".config/herdr-app/shared.json");
  type(where, "20: show more");
  const state = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(
    file,
    JSON.stringify({
      ...state,
      "tc.docs.answers": { "/d/a.md": { said: { k20: { note: "show more", returned: true } } } },
    }),
  );
  type(where, "20: show more");
  assert.equal(answersOf(where).length, 2);
  // Asked afresh, with nothing kept, a while after.
  const day = join(
    where.home,
    ".local/state/activity",
    readdirSync(join(where.home, ".local/state/activity")).find((name) => name.endsWith(".jsonl")),
  );
  writeFileSync(
    day,
    readFileSync(day, "utf8").replace(
      /"at":"([^"]+)"/g,
      (_, at) => `"at":"${new Date(Date.parse(at) - 120_000).toISOString()}"`,
    ),
  );
  writeFileSync(file, JSON.stringify(state));
  type(where, "20: show more");
  assert.equal(answersOf(where).length, 3);
});

test("the same letter for a question that took over the number is an answer of its own", () => {
  const ask = (title, a) => `## Needs you\n\n- 20. nav: ${title} (a, pick: ${a} / b: no)\n`,
    where = asked([], { board: ask("the release", "wait"), me: { address: "t4", labels: { "tc.agent": "hq" } } });
  const now = (title, a) => writeFileSync(join(where.home, ".local/state/hq/board.md"), ask(title, a)),
    says = () => answersOf(where).map((one) => `${one.title}: ${one.says}`);
  type(where, "20a");
  type(where, "20a");
  assert.equal(says().length, 1, "the same one twice is one");
  now("the release", "deploy");
  type(where, "20a");
  assert.equal(says().length, 2, "its choices changed");
  now("the [menu](x.md)", "**deploy**");
  type(where, "20a");
  type(where, "20a");
  assert.equal(says().length, 3, "it asks something else");
});

test("a line on HQ's board with only letters is answered in its doc's words when it asks the same, and as itself when it asks something else or has a letter the doc lacks", () => {
  const typed = (line, said) => {
    const where = asked([], {
        board: `## Needs you\n\n- 20. nav: ${line}. In ~/docs/a.md\n`,
        me: { address: "t4", labels: { "tc.agent": "hq" } },
      }),
      doc = `${where.home.replaceAll("\\", "/")}/docs/a.md`;
    writeFileSync(
      join(where.home, ".config/herdr-app/shared.json"),
      JSON.stringify({ "tc.docs.questions": [questionAt(doc, "20")] }),
    );
    type(where, said);
    return answersOf(where).map((one) => [one.title, one.pick, one.says]);
  };
  assert.deepEqual(typed("question 20 (pick b)", "20b"), [["Question 20?", "b", "Two"]]);
  assert.deepEqual(
    typed("approve the merge (pick a)", "20a").map(([title, pick, says]) => [title, pick, says || ""]),
    [["Approve the merge", "a", ""]],
  );
  assert.deepEqual(
    typed("question 20 (a / b / c, pick c)", "20c").map(([, pick]) => pick),
    ["c"],
  );
});

test("a decision logged with the capital the app shows answers its question as the small letter does", () => {
  for (const tag of ["20b", "20B"]) {
    const where = asked([questionAt("/d/a.md", "20")]);
    cli(["add", "decided", `${tag}: Two`], where);
    assert.deepEqual(
      answersOf(where).map((one) => one.pick),
      ["b"],
      tag,
    );
  }
});

test("HQ's line that asks something else than its doc is answered as the line, and a line given to another worker again", () => {
  const board = (who, title) => `## Needs you\n\n- 20. ${who}: ${title} (a, pick: One / b: Two). In ~/docs/a.md\n`,
    where = asked([], { board: board("one", "enable sharing"), me: { address: "t4", labels: { "tc.agent": "hq" } } });
  const doc = `${where.home.replaceAll("\\", "/")}/docs/a.md`,
    open = {
      "tc.docs.questions": [
        { ...questionAt(doc, "20"), questions: [{ ...questionAt(doc, "20").questions[0], title: "Disable sharing?" }] },
      ],
    },
    file = join(where.home, ".config/herdr-app/shared.json");
  writeFileSync(file, JSON.stringify(open));
  type(where, "20a");
  type(where, "20a");
  assert.deepEqual(
    answersOf(where).map((one) => [one.key, one.title]),
    [["board-20", "Enable sharing"]],
  );
  writeFileSync(join(where.home, ".local/state/hq/board.md"), board("two", "enable sharing"));
  type(where, "20a");
  assert.deepEqual(
    answersOf(where).map((one) => one.who),
    ["one", "two"],
  );

  const own = asked([questionAt("/d/a.md", "20")]);
  writeFileSync(
    join(own.home, ".config/herdr-app/shared.json"),
    JSON.stringify({
      "tc.docs.questions": [questionAt("/d/a.md", "20")],
      "tc.docs.answers": { "/d/a.md": { said: { k20: { pick: null, note: "", corrects: { sent: 5, note: "" } } } } },
    }),
  );
  cli(["add", "decided", "20a: One"], own);
  assert.deepEqual(answersOf(own), [], "one being changed is still to be answered by hand");
});

test("a message read late doesn't undo what was answered after it was typed", () => {
  const where = asked([questionAt("/d/a.md", "20")]);
  type(where, "20b");
  type(where, "20a", { typed_at: Date.now() - 60_000 });
  assert.deepEqual(
    answersOf(where).map((one) => one.pick),
    ["b"],
  );
  type(where, "20a", { typed_at: Date.now() });
  assert.deepEqual(
    answersOf(where).map((one) => one.pick),
    ["b", "a"],
  );
});

test("a decision a session logs itself answers the open questions its title names, and no others", () => {
  const docs = () => [
      questionAt("/d/a.md", "20"),
      questionAt("/d/b.md", "21", "t9"),
      questionAt("/d/c.md", "22", null),
    ],
    decide = (where, title, more = []) => cli(["add", "decided", title, ...more], where);
  const picks = (where) => brief(answersOf(where)).map(([id, pick]) => id + pick);
  const own = asked(docs());
  assert.equal(decide(own, "20b, 21a and 22a: Two; One").status, 0);
  assert.deepEqual(
    brief(answersOf(own)),
    [
      ["20", "b", "", false, "t7", "t7"],
      ["22", "a", "", false, "", "t7"],
    ],
    "21 is another session's, and nobody is known to have asked 22",
  );
  assert.equal(entriesOn(dayOf(Date.now()), join(own.home, ".local/state/activity")).length, 1, "in the one entry");
  const other = asked(docs());
  decide(other, "22a: Something else entirely");
  assert.deepEqual(picks(other), [], "a doc nobody is known to have asked takes the choice's own words");
  const hq = asked(docs(), {
    board: "## Needs you\n\n- 30. nav: menu look (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq" } },
  });
  decide(hq, "21b: Two");
  decide(hq, "30a: One");
  assert.deepEqual(picks(hq), ["21b", "30a"]);
  for (const title of [
    "Usage rule goes in the global file (2 of 3 checks ran)",
    "20z: One",
    "20: One",
    "We kept 20b out of it",
    "Shipped (20a, maybe)",
    "Dropped the wide list (20b)",
    "20a and 20b: Both looks were weak",
    "20b: Dropped, it was two wide",
    "20b: Twofold wins",
    "20b: Not two",
  ])
    decide(hq, title);
  assert.equal(answersOf(hq).length, 2, "words that only mention one");
  assert.equal(
    decide({ ...own, env: { ...own.env, HC_TERMINAL_ID: "" } }, "20a: One").status,
    0,
    "and outside Herdr it's still logged",
  );
});

test("a decision's title never replaces an answer the person gave", () => {
  const where = asked([questionAt("/d/a.md", "20")]);
  type(where, "20b but blue");
  assert.equal(cli(["add", "decided", "20b: Two, in blue"], where).status, 0);
  assert.deepEqual(
    brief(answersOf(where)).map((one) => one.slice(0, 3)),
    [["20", "b", "but blue"]],
  );
  const sent = asked([questionAt("/d/a.md", "20")]),
    file = join(sent.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8"));
  const [doc] = shared["tc.docs.questions"];
  writeFileSync(
    file,
    JSON.stringify({
      ...shared,
      "tc.docs.answers": { [doc.key]: { said: { [doc.questions[0].key]: { pick: "b", note: "blue", sent: 5 } } } },
    }),
  );
  cli(["add", "decided", "20a: One"], sent);
  assert.deepEqual(answersOf(sent), []);
  writeFileSync(
    file,
    JSON.stringify({
      ...shared,
      "tc.docs.answers": { [doc.key]: { said: { [doc.questions[0].key]: { pick: null, note: "a long draft" } } } },
    }),
  );
  cli(["add", "decided", "20a: One"], sent);
  assert.deepEqual(answersOf(sent), [], "nor a note being written");
  for (const pick of ["b", "a"]) {
    writeFileSync(
      file,
      JSON.stringify({
        ...shared,
        "tc.docs.answers": { [doc.key]: { said: { [doc.questions[0].key]: { pick, note: "" } } } },
      }),
    );
    cli(["add", "decided", "20a: One"], sent);
    assert.deepEqual(answersOf(sent), [], `nor a pick still to send, ${pick}`);
  }
});

test("an answer a session marks itself says so, and one the person typed doesn't", () => {
  const marks = (where) => answersOf(where).map((one) => [one.pick, one.marked ?? false]);
  const byItself = asked([questionAt("/d/a.md", "20")]);
  cli(["answer", "20a"], byItself);
  assert.deepEqual(marks(byItself), [["a", true]]);
  const logged = asked([questionAt("/d/a.md", "20")]);
  cli(["add", "decided", "20a: One"], logged);
  assert.deepEqual(marks(logged), [["a", true]]);
  const typed = asked([questionAt("/d/a.md", "20")]);
  type(typed, "20a");
  assert.deepEqual(marks(typed), [["a", false]]);
  cli(["answer", "20a"], typed);
  assert.deepEqual(marks(typed), [["a", false]], "marking it again changes nothing");
  // The person's own word is written down even where the session had already said the same.
  type(byItself, "20a");
  assert.deepEqual(marks(byItself), [
    ["a", true],
    ["a", false],
  ]);
});

test("a session's own question comes before one with its number in a doc whose session has closed", () => {
  const where = asked([questionAt("/d/a.md", "20"), questionAt("/d/old.md", "20", null)]);
  assert.equal(cli(["answer", "20b"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((one) => one.doc),
    ["/d/a.md"],
  );
  // Its own is off the list once it's answered, and the number still means that one.
  const file = join(where.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(
    file,
    JSON.stringify({
      ...shared,
      "tc.docs.questions": shared["tc.docs.questions"].map((doc) => ({ ...doc, needs: doc.path === "/d/old.md" })),
    }),
  );
  assert.match(cli(["answer", "20b"], where).stderr, /question 20 was just answered in another doc, .* --doc <path>/);
  cli(["add", "decided", "20b: Two"], where);
  assert.equal(answersOf(where).length, 1);
  assert.equal(cli(["answer", "20b", "--doc", "/d/a.md"], where).status, 64, "that one isn't open");
  const old = questionAt(join(where.home, "old.md").replaceAll("\\", "/"), "20", null);
  writeFileSync(file, JSON.stringify({ ...shared, "tc.docs.questions": [old] }));
  assert.equal(cli(["answer", "20b", "--doc", old.path], where).stdout, "Marked 20 answered.\n");
});

test("HQ hears every agent's answers, so it says which doc when two questions share a number", () => {
  const me = { address: "t4", labels: { "tc.agent": "hq" } },
    docs = (to) => [questionAt("/d/a.md", "20", to), questionAt("/d/b.md", "20", null)];
  const where = asked(docs("t1"), { me });
  assert.match(cli(["answer", "20a"], where).stderr, /two open questions are number 20, so say which with --doc/);
  cli(["add", "decided", "20a: One"], where);
  assert.deepEqual(answersOf(where), []);
  assert.equal(
    cli(
      ["answer", "20a", "--doc", resolve("/d/b.md")],
      asked([questionAt(resolve("/d/b.md").replaceAll("\\", "/"), "20", null), questionAt("/d/a.md", "20", "t1")], {
        me,
      }),
    ).stdout,
    "Marked 20 answered.\n",
  );
  // Its own still comes before a doc's nobody is known to have asked.
  const own = asked(docs("t4"), { me });
  assert.equal(cli(["answer", "20a"], own).status, 0);
  assert.deepEqual(
    answersOf(own).map((one) => one.doc),
    ["/d/a.md"],
  );
  // The one it just heard is off the list, and the number still means that one.
  const heard = asked(docs("t1"), { me }),
    file = join(heard.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8")),
    show = (doc) => writeFileSync(file, JSON.stringify({ ...shared, "tc.docs.questions": [doc] }));
  show(shared["tc.docs.questions"][0]);
  type(heard, "20a");
  show(shared["tc.docs.questions"][1]);
  assert.match(cli(["answer", "20a"], heard).stderr, /question 20 was just answered in another doc/);
});

test("a second thought typed to HQ isn't taken for another agent's question with the same number", () => {
  const me = { address: "t4", labels: { "tc.agent": "hq" } },
    b = resolve("/d/b.md").replaceAll("\\", "/");
  const where = asked([questionAt("/d/a.md", "20", "t1"), questionAt(b, "20", "t2")], { me }),
    file = join(where.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8"));
  const show = (i) =>
      writeFileSync(file, JSON.stringify({ ...shared, "tc.docs.questions": [shared["tc.docs.questions"][i]] })),
    docs = () => answersOf(where).map((one) => `${one.doc} ${one.pick}`);
  show(0);
  type(where, "20a");
  show(1);
  type(where, "20b");
  assert.deepEqual(docs(), ["/d/a.md a"]);
  assert.match(cli(["answer", "20b"], where).stderr, /question 20 was just answered in another doc/);
  assert.equal(cli(["answer", "20b", "--doc", b], where).status, 0);
  type(where, "20a");
  assert.deepEqual(docs(), ["/d/a.md a", `${b} b`, `${b} a`], "once that one is answered, the number means it");
});

test("an answer typed to HQ is written down when the same number was answered elsewhere long before", () => {
  const me = { address: "t4", labels: { "tc.agent": "hq" } },
    heard = (doc, hours) => ({
      at: Date.now() - hours * 3_600_000,
      answer: { id: "20", key: "k", title: "Which?", pick: "a", doc, to: "t1", typed: "t4" },
    });
  for (const to of [null, "t2"])
    for (const earlier of [[heard("/d/a.md", 20)], [heard("/d/a.md", 0.7), heard("/d/b.md", 0.5)]]) {
      const where = asked([questionAt("/d/b.md", "20", to)], { me });
      for (const { at, answer } of earlier)
        append(
          { id: `e${at}`, kind: "decided", title: "20a: One", answers: [answer] },
          at,
          join(where.home, ".local/state/activity"),
        );
      type(where, "20b");
      assert.equal(answersOf(where).filter((one) => one.doc === "/d/b.md" && one.pick === "b").length, 1);
    }
});

test("a correction typed before the first answer was read still counts, and one read out of order doesn't", () => {
  const where = asked([questionAt("/d/a.md", "20")]),
    at = Date.now() - 60_000;
  type(where, "20a", { typed_at: at });
  type(where, "20b", { typed_at: at + 1000 });
  assert.deepEqual(
    answersOf(where).map((one) => one.pick),
    ["a", "b"],
  );
  type(where, "20a", { typed_at: at + 500 });
  assert.deepEqual(
    answersOf(where).map((one) => one.pick),
    ["a", "b"],
  );
});

test("a message typed while the open questions can't be read isn't taken as read, and what was decided is still logged", () => {
  const where = asked([questionAt("/d/a.md", "20")]),
    file = join(where.home, ".config/herdr-app/shared.json"),
    whole = readFileSync(file, "utf8"),
    input = JSON.stringify({ prompt: "20a", typed_at: Date.now() });
  writeFileSync(file, whole.slice(0, -20));
  const missed = cli(["said"], { ...where, input });
  assert.equal(missed.status, 1);
  assert.match(missed.stderr, /open questions couldn't be read/);
  assert.equal(cli(["add", "decided", "20a: One"], where).status, 0);
  assert.deepEqual(answersOf(where), []);
  assert.equal(entriesOn(dayOf(Date.now()), join(where.home, ".local/state/activity")).length, 1);
  writeFileSync(file, whole);
  type(where, "20a", { typed_at: JSON.parse(input).typed_at });
  assert.deepEqual(
    answersOf(where).map((one) => [one.id, one.pick]),
    [["20", "a"]],
    "told again, it's taken",
  );
  rmSync(file);
  type(where, "20a");
});

test("a message whose session can't be told isn't taken as read", () => {
  const where = asked([questionAt("/d/a.md", "20")]);
  writeFileSync(join(where.home, "get"), "process.exit(1)");
  const r = program(["said"], { ...where, input: JSON.stringify({ prompt: "20a" }) });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /hc didn't say which terminal/);
});

test("a session can mark what was answered in words, and is told when there's no such question", () => {
  const where = asked([questionAt("/d/a.md", "20")]);
  assert.equal(cli(["answer", "20", "--note", "the second one, but blue"], where).stdout, "Marked 20 answered.\n");
  assert.deepEqual(brief(answersOf(where)), [["20", "", "the second one, but blue", true, "t7", "t7"]]);
  for (const [args, says] of [
    [["answer", "22a"], /22a isn't an open question here, those are 20/],
    [["answer", "20z"], /20 has no choice z/],
    [["answer", "20"], /needs a letter/],
    [["answer"], /which question/],
  ]) {
    const r = cli(args, where);
    assert.equal(r.status, 64);
    assert.match(r.stderr, says);
  }
});

test("an ask can name the part of Herdr it changes, which stays with it as it goes live", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    now = () =>
      asksOf(
        linesIn(
          readdirSync(dir)
            .filter((name) => name.endsWith(".jsonl"))
            .map((name) => readFileSync(join(dir, name), "utf8")),
        ),
      )[0];
  const wrong = ask("Make Send instant", "working", "--on", "outbox");
  assert.equal(wrong.status, 64);
  assert.match(wrong.stderr, /"outbox" isn't a part.*inbox \(the Inbox\)/);
  ask("Make Send instant", "working", "--on", "inbox");
  const { asked, went } = now();
  ask("1", "live", "It goes at once");
  ask("1", "--link", "https://a.test/b.png");
  assert.equal(now().on, "inbox");
  assert.ok(
    now().went >= went && now().went <= now().at && now().asked === asked,
    "it went live when it was said to, not at a later change",
  );
  ask("1", "--on", "none");
  assert.equal(now().on, "none");
});

test("one with steps goes to its session once they did their part, and comes back with all of it when something's missing", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : "")),
    now = () => asksOf(linesIn(texts()))[0];
  assert.equal(ask("Allow the sites", "needs-you", "Add them", "--by", "nav", "--step", "Open Settings").status, 0);
  ask("1", "--copy", "a.test", "--link", "https://claude.ai", "--step", "Open Settings", "--step", "Paste under Sites");
  assert.deepEqual(now().steps, ["Open Settings", "Paste under Sites"]);
  assert.match(ask("1", "live", "--did").stderr, /goes with that one's number and `working`/);

  assert.equal(ask("1", "working", "--did", "--own").status, 0);
  const { stands, did, at, copy, steps, more, before } = now();
  assert.deepEqual([stands, did, copy, steps.length], ["working", at, "a.test", 2]);
  assert.equal(more, "You did your part, and nav checks it");
  assert.equal(before.stands, "needs-you", "so an Undo can take it back");
  assert.equal(asksOf(linesIn([`${JSON.stringify(askLine(now()))}\n`]))[0].did, did, "also on the next day");

  assert.equal(ask("1", "needs-you", "Two of the five sites are missing").status, 0);
  assert.deepEqual((({ copy, steps, missed, did, links }) => [copy, steps.length, missed, did, links])(now()), [
    "a.test",
    2,
    true,
    undefined,
    ["https://claude.ai"],
  ]);
  ask("1", "working", "--did", "--own");
  assert.equal(now().missed, undefined);
  ask("1", "live", "All five work");
  assert.deepEqual([now().copy, now().steps, now().did], [undefined, undefined, undefined]);
  assert.match(ask("1", "needs-you", "x", ...Array(9).fill(["--step", "a"]).flat()).stderr, /8 steps are the most/);
});

test("what they typed along with a press on a request stays with it word for word, and goes as that is taken back", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : "")),
    now = () => asksOf(linesIn(texts()), true)[0],
    words = 'I said "later".\n`all` of it\n- and a dash';
  ask("Allow the sites", "needs-you", "Do it", "--by", "nav", "--step", "Open Settings");
  assert.match(ask("1", "working", "--did", "--note", "x").stderr, /which writes it down itself/, "not a session's");
  const stood = now();

  assert.equal(ask("1", "dropped", "--own", `--note=${words}`).status, 0);
  assert.deepEqual([now().note.as, now().note.words], ["dropped", words]);
  ask("1", "back");
  assert.deepEqual(now(), stood);
  assert.match(
    ask("1", "--own", `--note=${words}`).stderr,
    /is for a press/,
    "what goes with Not now is only in Herdr",
  );
  assert.deepEqual(now(), stood);

  ask("1", "working", "--did", "--own", "--note=--two");
  const { note, did } = now();
  assert.deepEqual(note, { as: "did", words: "--two", at: did });
  assert.deepEqual(asksOf(linesIn([`${JSON.stringify(askLine(now()))}\n`]))[0].note, note, "also on the next day");
  ask("1", "live", "It works");
  assert.deepEqual(now().note, note, "it stays beside it once that's done");
  ask("1", "needs-you", "Once more", "--step", "Open Settings");
  ask("1", "working", "--did", "--own");
  ask("1", "back");
  ask("1", "dropped", "--own", "--note=Not mine");
  assert.deepEqual([now().stands, now().note.as, now().note.words], ["dropped", "dropped", "Not mine"]);
  ask("1", "back");
  assert.deepEqual(now().note, note);
});

test("a press that Herdr saves again is in the log once, also after a session has gone on with it", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : "")),
    did = () => ask("1", "working", "--did", "--own", "--note=All five", "--press=17-ab");
  ask("Allow the sites", "needs-you", "Do it", "--by", "nav");
  assert.match(ask("1", "working", "--did", "--press=17-ab").stderr, /which writes it down itself/, "not a session's");
  assert.equal(did().status, 0);
  const once = texts();
  assert.deepEqual([did().status, texts()], [0, once]);
  ask("1", "live", "It works");
  const after = texts();
  assert.deepEqual([did().status, texts()], [0, after], "nor does it undo what came after");
});

test("a press is only saved over the request as they saw it", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : "")),
    now = () => asksOf(linesIn(texts()), true)[0],
    press = (seen, id) => ask("1", "dropped", "--own", `--press=${id}`, `--seen=${seen}`);
  ask("Allow the sites", "needs-you", "Do it", "--by", "nav");
  const { at } = now();
  assert.match(ask("1", "dropped", `--seen=${at}`).stderr, /which writes it down itself/, "not a session's");
  ahead += 1000;
  ask("1", "needs-you", "Now paste the second key");
  const stood = now(),
    refused = press(at, "17-ab");
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /has changed since they pressed/);
  assert.deepEqual(now(), stood);
  ask("1", "--words", "Allow all the sites"); // Said in better words, it's the same one.
  assert.equal(press(stood.at, "17-cd").status, 0);
  assert.equal(now().stands, "dropped");
  assert.equal(press(at, "17-cd").status, 0, "one that's there already");
});

test("a check that failed comes back for one with only steps, and a close doesn't settle what they say they did", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    close = join(home, "close.md");
  ask("Allow the sites", "needs-you", "Do it", "--by", "hq", "--step", "Open the settings");
  ask("1", "working", "--did", "--own");
  assert.equal(ask("1", "needs-you", "It's still off").status, 0);
  assert.match(ask().stdout, /1 {2}needs-you .*It's still off/);
  ask("1", "working", "--did", "--own");
  writeFileSync(close, "It works.\n");
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.match(
    cli(["ended", "hq", "live", "--close", close], { home }).stdout,
    /ask 1 still says working, since they did their part/,
  );
});

test("an ask that needs them takes something to press, and one they let go stays gone until it's brought back as it stood", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    now = () =>
      asksOf(
        linesIn(readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : ""))),
      ),
    nothing = ask("Save my taste", "needs-you", "On your clipboard", "--by", "hq");
  assert.equal(nothing.status, 64);
  assert.match(nothing.stderr, /something they can press on Home: --link/);
  for (const [i, given] of [
    ["--link", "https://a.test"],
    ["--copy", "Plain words.\nNo filler."],
    ["--by", "nav"],
  ].entries())
    assert.equal(ask(`Ask ${i}`, "needs-you", "Look", ...given).stdout, `${i + 1}\n`);
  assert.equal(ask("1", "needs-you", "Look again").status, 0, "its link still stands");
  assert.equal(ask("2", "working").status, 0);
  assert.equal(ask("2", "needs-you", "Paste it").status, 64, "what there was to paste went with where it stood");
  assert.equal(ask("2", "needs-you", "Paste it", "--copy", "Plain words.").status, 0);

  const [, was] = now();
  assert.equal(was.copy, "Plain words.");
  assert.equal(ask("Pick a mood", "needs-you", "Pick 41", "--question", "41", "--question", "q2").stdout, "4\n");
  assert.deepEqual(now()[3].questions, ["41", "q2"]);
  assert.match(ask("4", "--question", "41 to 43").stderr, /a question's number, like 227, not "41 to 43"/);
  ask("4", "working");
  assert.equal(now()[3].questions, undefined, "it goes with where it stood");
  ask("4", "dropped");
  ask("2", "dropped", "--own");
  assert.deepEqual(
    now().map(({ number }) => number),
    [1, 3],
  );
  assert.match(ask().stdout, /They let these go on Home today, so leave them:\n +2 +Ask 1\n/);
  const again = ask("2", "needs-you", "Paste it now");
  assert.equal(again.status, 64);
  assert.match(again.stderr, /they let ask 2 go on Home/);
  assert.match(ask("Ask 1", "working").stderr, /they let ask 2 go on Home/, "nor by its words");
  assert.equal(ask("2", "back").stdout, "2\n");
  assert.deepEqual(now()[1], was);
  assert.equal(ask("2", "back").status, 64, "there's nothing more to take back");
  ask("2", "done", "--own");
  ask("2", "back");
  assert.deepEqual(now()[1], was);
  ask("3", "dropped");
  assert.equal(ask("3", "back").status, 64, "only what they did themselves");
});

test("a request they've answered stays answered once the day of the answer is read no more", () => {
  const dir = join(temp(), "activity"),
    at = Date.parse("2026-12-01T18:00:00Z"),
    asked = new Date(at).toISOString(),
    write = (line, when) => append({ id: `w${when}`, ...line }, when, dir),
    last = () =>
      asksOf(
        linesIn([
          readFileSync(
            join(
              dir,
              readdirSync(dir)
                .filter((name) => name.endsWith(".jsonl"))
                .sort()
                .at(-1),
            ),
            "utf8",
          ),
        ]),
      );
  write({ id: "ask-1", asked, ask: "needs-you", title: "Pick a mood", more: "Pick 41", questions: ["41"] }, at);
  write({ kind: "shipped", title: "Nothing to do with it" }, at + 86_400_000);
  assert.equal(last()[0].stands, "needs-you");
  assert.deepEqual(last()[0].questions, ["41"]);
  write({ kind: "decided", title: "41a", answers: [{ id: "41", title: "Which?", pick: "a" }] }, at + 90_000_000);
  write({ kind: "shipped", title: "Nor has this" }, at + 2 * 86_400_000);
  assert.equal(last()[0].stands, "working");
});

test("a request that only links a doc is carried to a new day as answered once that doc asks no more", () => {
  const dir = temp(),
    home = temp(),
    at = Date.parse("2026-12-01T12:00:00"),
    doc = "C:/docs/nav/plan.md",
    needs = (...paths) =>
      writeFileSync(join(home, "shared.json"), JSON.stringify({ "tc.docs.needs": paths.map((path) => ({ path })) })),
    was = process.env.HERDR_APP_HOME;
  process.env.HERDR_APP_HOME = home;
  try {
    const last = () => {
      const day = readdirSync(dir)
        .filter((name) => name.endsWith(".jsonl"))
        .sort()
        .at(-1);
      return asksOf(linesIn([readFileSync(join(dir, day), "utf8")]))[0].stands;
    };
    needs(doc);
    const asked = new Date(at).toISOString();
    append({ id: "ask-1", asked, ask: "needs-you", title: "Read the nav plan", links: [doc] }, at, dir);
    append(
      { id: "d1", kind: "decided", title: "1a", answers: [{ id: "1", title: "Which?", pick: "a", doc }] },
      at + 60_000,
      dir,
    );
    append({ kind: "shipped", title: "x" }, at + 86_400_000, dir);
    assert.equal(last(), "needs-you", "it asks more");
    needs();
    append({ kind: "shipped", title: "y" }, at + 2 * 86_400_000, dir);
    assert.equal(last(), "working");
  } finally {
    if (was === undefined) delete process.env.HERDR_APP_HOME;
    else process.env.HERDR_APP_HOME = was;
  }
});

test("a request is answered once all it asks of them is, and a question's card stands for the request that names it", () => {
  const ask = (title, ...links) => ({ id: "ask-1", at: 10, stands: "needs-you", title, more: "", by: "hq", links }),
    gave = (id, doc = null) => ({ id, doc, at: 20 }),
    isHeard = (one, answers, needing) => heardIn([one], answers, needing)[0].stands === "working";
  const on = (one, ...questions) => ({ ...one, questions });
  assert.ok(isHeard(on(ask("Pick a mood"), "227"), [gave("227")]));
  assert.ok(!isHeard(on(ask("Pick a mood"), "227", "228"), [gave("227")]));
  assert.ok(isHeard(on(ask("Pick a mood"), "227", "228"), [gave("228"), gave("227")]));
  assert.ok(!isHeard(ask("Pick 227"), [gave("227")]), "a number in words can be a count");
  assert.ok(!isHeard({ ...on(ask("Pick a mood"), "227"), at: 30 }, [gave("227")]), "it was asked after that");

  const [nav, cards] = ["C:/docs/nav/plan.md", "C:/docs/cards/plan.md"];
  // Reworded or given a link after that, it still asks the same. One that needs you anew counts from then.
  const edited = { ...on(ask("Pick a mood, by Friday"), "227"), at: 30, went: 10 };
  assert.ok(isHeard(edited, [gave("227")]));
  assert.ok(!isHeard({ ...edited, went: 30 }, [gave("227")]));
  assert.ok(!isHeard({ ...edited, questions: ["228"] }, [gave("227")]), "or asks something else");
  const said = (...lines) => asksOf(lines.map((line, i) => ({ id: "ask-1", asked: 1, at: 10 * (i + 1), ...line })))[0];
  const first = { ask: "needs-you", title: "Pick a mood", questions: ["227"] };
  assert.ok(isHeard(said(first, {}, { title: "Pick a mood, by Friday" }), [gave("227")]));
  assert.ok(!isHeard(said(first, {}, { ask: "needs-you", more: "Round two is in" }), [gave("227")]), "put back to you");
  // One you sent back has no answer yet: it's off your list only while its session has it, and nothing is done with it.
  const back = (id, doc = null, at = 20) => ({ ...gave(id, doc), at, back: true }),
    pick = on(ask("Pick a mood"), "227"),
    isWith = (one, answers, needing, items) => heardIn([one], answers, needing, { items })[0].stands === "working";
  assert.ok(!isHeard(pick, [back("227")]), "for the log");
  assert.ok(!isHeard(pick, [gave("227"), back("227", null, 25)]), "nor once it was answered before");
  assert.ok(isHeard(pick, [back("227"), { ...gave("227"), at: 25 }]), "but it does after");
  assert.ok(isWith(pick, [back("227")], [], []), "on screen it's with its session");
  assert.ok(
    !isWith(pick, [back("227")], [], [{ kind: "question", number: "227", onBoard: true }]),
    "until it's asked again",
  );
  const two = on(ask("Pick a menu", nav), "2");
  assert.ok(isWith(two, [back("2", nav)], [{ path: cards }], []));
  assert.ok(!isWith(two, [back("2", nav)], [{ path: nav }], []), "in its doc too");
  const linked = ask("Pick what you like in the nav plan", nav);
  assert.ok(!isHeard(linked, [gave("1", nav), back("2", nav)], []), "one of a doc's is enough");
  assert.ok(isWith(linked, [gave("1", nav), back("2", nav)], [], []));
  assert.ok(isHeard(linked, [back("2", nav), { ...gave("3", nav), at: 30 }], []), "asked again under another number");
  assert.ok(!isHeard(on(ask("Pick a menu", nav), "2"), [gave("2", cards)]), "each doc counts its own from 1");
  assert.ok(isHeard(on(ask("Pick a menu", nav), "2"), [gave("2", nav)]));
  // One that links no doc says whose it is only by who asked, which the log has with each answer.
  const logged = (by) =>
      answersIn([
        JSON.stringify({ id: "d", at: new Date(20).toISOString(), by, answers: [{ id: "4", pick: "a", doc: cards }] }),
      ]),
    four = on({ ...ask("Pick a mood"), by: "nav" }, "4");
  assert.ok(!isHeard(four, logged("cards")), "question 4 of another session's doc");
  assert.ok(isHeard(four, logged("nav")));
  assert.ok(!isHeard(on(ask("Pick a mood"), "4"), logged("cards")), "nor HQ's own 4");
  // A line on HQ's board has HQ's own number, whoever asked for it and whatever doc it names.
  const onBoard = (who) =>
    answersIn([
      JSON.stringify({ id: "d", at: new Date(20).toISOString(), answers: [{ id: "41", pick: "a", doc: cards, who }] }),
    ]);
  for (const by of ["", "nav"])
    assert.ok(isHeard({ ...on(ask("Push it"), "41"), by }, onBoard("cards")), `HQ's 41, for "${by}"`);
  assert.ok(!isHeard(on(ask("Pick a menu", nav), "41"), onBoard("cards")), "but not where it links another doc");
  const read = ask("Pick what you like in the nav plan", `${nav}#2`);
  assert.ok(!isHeard(read, [gave("1", nav)], [{ path: nav }]), "it asks more");
  assert.ok(!isHeard(read, [gave("1", nav)]), "or may, before that's known");
  assert.ok(isHeard(read, [gave("1", nav)], [{ path: cards }]));
  assert.ok(!isHeard(read, [], []), "with no answer at all it's something else it needs");
  assert.ok(!isHeard({ ...read, copy: "Plain words." }, [gave("1", nav)], []), "it still has to be pasted");
  assert.ok(!isHeard({ ...read, links: [nav, "https://a.test"] }, [gave("1", nav)], []), "nor is the page opened");
  assert.ok(isHeard(ask("Audit the setup, 140 picks", nav), [gave("1", nav)], []));

  const card = (number, path = null) => ({ kind: "question", number, path }),
    counts = (one, ...cards) => uncarded([one], cards).length;
  assert.equal(counts(on(ask("Pick a mood"), "227"), card("227")), 0);
  assert.equal(counts(on(ask("Pick a mood"), "228"), card("227")), 1);
  for (const words of [
    "Pick 227",
    "227: stop a service",
    "Questions 226, 227 & 228",
    "Question #227a",
    "Say yes to 227.",
  ])
    assert.equal(counts(ask(words), card("227")), 0, words);
  for (const words of ["Pick 228", "The 227px card", "Ready at 2:27pm", "Use 2.227"])
    assert.equal(counts(ask(words), card("227")), 1, words);
  assert.equal(counts(ask("Pick 227", nav), { kind: "doc", path: nav }), 0, "a doc's card has no number");
  assert.equal(counts(ask("Audit the setup, 140 picks", nav), { kind: "doc", path: nav }), 0);
  assert.equal(counts(ask("Answer question 2", nav), card("2", cards)), 1);
  assert.equal(counts(ask("Answer question 2", nav), card("2", nav)), 0);
  assert.equal(counts(four, { ...card("4", cards), from: "cards" }), 1, "another session's card doesn't stand for it");
  assert.equal(counts(four, { ...card("4", cards), from: "nav" }), 0);
});

test("a request that only links docs is settled by the answers on their way once none of its docs asks anything else", () => {
  const [one, two] = ["C:/docs/one/plan.md", "C:/docs/two/plan.md"],
    ask = (more) => ({
      title: "Pick both",
      more: "",
      links: [one, two],
      copy: "",
      by: "nav",
      stands: "needs-you",
      at: 10,
      ...more,
    }),
    going = (path, number = "1") => ({ number, path, from: "nav" }),
    settled = (it, items, needing = [], answers = []) => isSettledBy(it, items, { answers, needing });
  assert.equal(settled(ask(), [going(one)], [{ path: one }, { path: two }]), false, "the other still asks");
  assert.equal(settled(ask(), [going(one), going(two)], [{ path: one }, { path: two }]), true);
  assert.equal(settled(ask(), [going(one)], [{ path: one }]), true, "the other asks nothing any more");
  assert.equal(settled(ask({ links: [one, "https://a.test"] }), [going(one)]), false);
  assert.equal(settled(ask({ links: [] }), [going(one)]), false);
  assert.equal(settled(ask({ questions: ["1", "2"] }), [going(one)]), false);
  assert.equal(settled(ask({ questions: ["1", "2"] }), [going(one), going(one, "2")]), true);
});

test("what was asked for is kept with where it stands, and a change names only what's new", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    list = () =>
      ask()
        .stdout.trim()
        .split("\n")
        .map((row) => row.trim());
  writeFileSync(join(home, "a.png"), "");
  writeFileSync(join(home, "b.md"), "");
  assert.equal(ask().stdout.trim(), "Nothing asked is kept.");
  assert.equal(ask("One bar everywhere", "working", "Two looks in a picture", "--by", "bar").stdout, "1\n");
  assert.equal(ask("one bar everywhere", "live").stdout, "1\n", "the same words are the same ask");
  assert.deepEqual(
    list(),
    ["1  live       One bar everywhere (bar)"],
    "what was said of it before it was live is gone",
  );
  ask("1", "live", "There's one bar now", "--link", join(home, "a.png"), "--link", join(home, "b.md"));
  ask("1", "--words", "One bar in every panel");
  assert.deepEqual(list(), [
    `1  live       One bar in every panel (bar) | There's one bar now | ${join(home, "a.png").replaceAll("\\", "/")} | ${join(home, "b.md").replaceAll("\\", "/")}`,
  ]);
  ask("1", "--link", "https://a.test/c");
  assert.match(list()[0], / now \| https:\/\/a\.test\/c$/, "new links take the place of the ones before");
  assert.deepEqual(
    entriesIn([
      readFileSync(
        join(
          home,
          ".local/state/activity",
          readdirSync(join(home, ".local/state/activity")).find((name) => name.endsWith(".jsonl")),
        ),
        "utf8",
      ),
    ]),
    [],
    "and none of it is an entry of the day",
  );
});

test("an ask keeps their own words beside its line, as they said them, from its first day to the next", () => {
  const home = temp(),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir)
        .filter((name) => name.endsWith(".jsonl"))
        .sort()
        .map((name) => readFileSync(join(dir, name), "utf8")),
    asks = () => asksOf(linesIn(texts())),
    long = `${"It's the " + '"blue" one, not $HOME or `that`. '.repeat(40)}`.trim();
  assert.equal(
    cli(["ask", "Make the button blue?", "--said", "could it be blue, i keep missing it"], { home }).stdout,
    "1\n",
  );
  assert.equal(asks()[0].said, "could it be blue, i keep missing it");
  const { at } = asks()[0];
  cli(["ask", "1", "working", "It's being painted", "--by", "paint"], { home });
  const begun = asks()[0];
  assert.ok(begun.at >= at);
  assert.equal(cli(["ask", "1", "--said", "-"], { home, input: `${long}\r\nAnd a second line.\n` }).status, 0);
  assert.equal(asks()[0].said, `${long}\nAnd a second line.`, "from stdin nothing of it is lost");
  cli(["ask", "1", "--words", "Can the button be blue? I keep missing it"], { home });
  const now = asks()[0];
  assert.deepEqual(
    [now.title, now.more, now.stands, now.at, now.went],
    ["Can the button be blue? I keep missing it", "It's being painted", "working", begun.at, begun.went],
    "better words for it aren't news",
  );
  assert.equal(asksOf(linesIn([JSON.stringify(askLine(now))]))[0].said, now.said, "and a new day has them");
  assert.ok(
    !(
      "said" in
      asksOf(
        linesIn([
          JSON.stringify({
            id: "ask-2",
            at: "2026-12-20T10:00:00Z",
            asked: "2026-12-20T10:00:00Z",
            ask: "next",
            title: "An older one",
          }),
        ]),
      )[0]
    ),
  );
  const before = texts().join("");
  for (const [args, why] of [
    [["ask", "1", "--said", " "], /--said is empty/],
    [["ask", "1", "--said", "x".repeat(4001)], /4000 is the most/],
  ]) {
    const r = cli(args, { home });
    assert.equal(r.status, 64);
    assert.match(r.stderr, why);
  }
  assert.equal(texts().join(""), before, "and nothing is written");
});

test("closing a session marks only its own asks that still said working, and not one changed since its close", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    close = join(home, "close.md");
  ask("Fix the menu", "working", "Looking into it", "--by", "nav");
  ask("Fix the tabs", "working", "--by", "tabs");
  ask("Fix the bar", "next", "--by", "nav");
  ask("Which font?", "answered", "Inter", "--by", "nav");
  writeFileSync(close, "The menu stays open now. It closed too early.\n\nChecks: all ran.\n");
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.equal(
    cli(["ended", "nav", "live", "--close", close], { home }).stdout,
    "ask 1 is live now: Fix the menu\nask 3 still says next, since nav had more than one: say where it stands: Fix the bar\n",
  );
  assert.deepEqual(
    ask()
      .stdout.trim()
      .split("\n")
      .map((row) => row.trim()),
    [
      "1  live       Fix the menu (nav) | The menu stays open now",
      "2  working    Fix the tabs (tabs)",
      "3  next       Fix the bar (nav)",
      "4  answered   Which font? (nav) | Inter",
    ],
  );
  utimesSync(close, new Date(), new Date(Date.now() - 60_000));
  assert.match(
    cli(["ended", "tabs", "live", "--close", close], { home }).stdout,
    /^ask 2 still says working, since it changed after that close/,
  );
  assert.match(ask().stdout, /2 {2}working/);
  assert.equal(cli(["ended", "tabs", "done", "--close", close], { home }).status, 64, "no program can tell that");
  assert.equal(cli(["ended", "tabs", "next", "--close", close], { home }).status, 64);

  // Nobody marked it as begun, and it's all the session was for.
  ask("Fix the clock", "next", "--by", "clock");
  assert.match(
    cli(["ended", "clock", "live", "--close", close], { home }).stdout,
    /^ask 5 still says next, since it changed/,
  );
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.equal(
    cli(["ended", "clock", "live", "--close", close], { home }).stdout,
    "ask 5 is live now: Fix the clock\n",
  );
});

test("a session that made no commit marks none of its asks, and names each one to look at", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    close = join(home, "close.md");
  ask("Fix the menu", "working", "--by", "nav");
  ask("Fix the bar", "next", "--by", "nav");
  ask("Which font?", "answered", "Inter", "--by", "nav");
  ask("Fix the tabs", "working", "--by", "tabs");
  const before = ask().stdout;
  writeFileSync(close, "The menu still closes too early. The next session takes it from here.\n\nChecks: all ran.\n");
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.equal(
    cli(["ended", "nav", "unsure", "--close", close], { home }).stdout,
    "ask 1 still says working, since nav made no commit: say where this stands: Fix the menu\nask 2 still says next, since nav made no commit: say where this stands: Fix the bar\n",
  );
  assert.equal(ask().stdout, before);
});

test("a request left open by a session with no commit says what it really waits for, and only what's stuck is to settle", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args, "--by", "nav"], { home }),
    close = join(home, "close.md"),
    says = (stands, ...more) =>
      cli(["ended", "nav", stands, "--close", close, ...more], { home })
        .stdout.trim()
        .split("\n"),
    soon = new Date(Date.now() + 7 * 86_400_000);
  ask("Fix the menu", "working");
  ask("Count the clicks", "next", `On ${soon.getMonth() + 1}/${soon.getDate()}`);
  ask("Paint the bar", "next", "--question", "141");
  ask("Paint the tabs", "working", "--question", "142");
  ask("Show next week too", "working");
  ask("Try it again next week", "next");
  ask("Fix the clock", "next");
  writeFileSync(close, "The report is saved.\n\nChecks: all ran.\n");
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  const waits = [
    "ask 2 still says next, since it waits for a day: Count the clicks",
    "ask 3 still says next, since it waits for their answer to 141: Paint the bar",
  ];
  assert.deepEqual(says("unsure"), [
    "ask 1 still says working, since nav made no commit: say where this stands: Fix the menu",
    ...waits,
    "ask 4 still says working, since it waits for their answer to 142: Paint the tabs",
    "ask 5 still says working, since nav made no commit: say where this stands: Show next week too",
    "ask 6 still says next, since it waits for a day: say where it stands: Try it again next week",
    "ask 7 still says next, since nav made no commit: say where this stands: Fix the clock",
  ]);
  const old = says("unsure", "--since", String(Date.now() + 5 * 86_400_000));
  assert.deepEqual(old.slice(1, 3), waits);
  assert.equal(old[6], "ask 7 still says next, since it's older than this nav: say where it stands: Fix the clock");

  utimesSync(close, new Date(), new Date(Date.now() - 60_000));
  const changed = says("unsure");
  assert.equal(changed[0], "ask 1 still says working, since it changed after that close: Fix the menu");
  assert.deepEqual(changed.slice(1, 3), waits);
  assert.equal(changed[6], "ask 7 still says next, since it changed after that close: Fix the clock");
  // And as one whose work landed ends.
  assert.deepEqual(
    says("live").filter((row) => /^ask [23] /.test(row)),
    waits,
  );
});

test("a close says when the day has no headline, until HQ writes one", () => {
  const home = temp(),
    close = join(home, "close.md");
  writeFileSync(close, "The menu stays open now.\n");
  for (const n of [1, 2, 3, 4]) cli(["add", "shipped", `Fix number ${n}`, "--by", `s${n}`], { home });
  const ended = () => cli(["ended", "nav", "live", "--close", close], { home }).stdout;
  assert.equal(ended(), "", "a quiet day needs none");
  cli(["add", "shipped", "Fix number 5", "--by", "s5"], { home });
  assert.match(
    ended(),
    /^Today has no headline in Activity yet\. Write Today with activity today -, which gives it one\.\n$/,
  );
  // Before 5am what HQ writes is still for the day before.
  const noon = ahead;
  ahead = at(20, 1) - realNow();
  for (const n of [6, 7, 8, 9, 10]) cli(["add", "shipped", `Fix number ${n}`, "--by", `s${n}`], { home });
  assert.equal(ended(), "");
  ahead = noon;
  cli(["summary", "The menus are calm."], { home });
  assert.equal(ended(), "");
});

test("a request the session may not have been about keeps where it stands as that closes", () => {
  const left = (asks, more = []) => {
    const home = temp(),
      close = join(home, "close.md");
    for (const [title, ...rest] of asks) cli(["ask", title, ...rest, "--by", "nav"], { home });
    writeFileSync(close, "The menu stays open now.\n\nChecks: all ran.\n");
    utimesSync(close, new Date(), new Date(Date.now() + 5000));
    return cli(["ended", "nav", "live", "--close", close, ...more], { home }).stdout;
  };
  const day = new Date(Date.now() + 7 * 86_400_000),
    soon = `${day.getMonth() + 1}/${day.getDate()}`;
  assert.match(
    left([["Count clicks", "next", `After a week of counting, on ${soon}`]]),
    /still says next, since it waits for a day/,
  );
  const year = day.getFullYear(),
    iso = `${year}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`,
    month = day.toLocaleDateString("en-US", { month: "long", day: "numeric" });
  for (const when of [
    `on ${soon}/${year}`,
    `on ${iso}`,
    `(${soon})`,
    `on ${month}`,
    "on Friday",
    "tomorrow",
    `not before ${soon}`,
    `after ${month}th`,
    `after ${soon}/${String(year).slice(2)}`,
    "next week",
    "after a week of counting",
  ])
    assert.match(left([[`Count the clicks again ${when}`, "next"]]), /since it waits for a day/, when);
  assert.match(left([[`Count the clicks by ${soon}`, "next"]]), /^ask 1 is live now/, "a day it has to be done by");
  const more = /^ask 2 still says next, since nav had more than one/;
  assert.match(
    left([
      ["Fix it", "live"],
      ["Then redo it", "next"],
    ]),
    more,
    "the one that's done was it",
  );
  assert.match(
    left([
      ["Look at it", "needs-you", "Is it right?"],
      ["Then redo it", "next"],
    ]),
    more,
  );
  assert.match(
    left([["Fix it", "next", "--question", "41"]]),
    /^ask 1 still says next, since it waits for their answer to 41/,
    "whatever else the session did",
  );
  assert.match(left([["Fix it on 2/3 of the screens", "next"]]), /^ask 1 is live now/);
  const later = ["--since", String(Date.now() + 5 * 86_400_000)];
  assert.match(left([["Fix it", "next"]], later), /^ask 1 still says next, since it's older than this nav/);
  assert.match(left([["Fix it", "next"]], ["--since", String(Date.now())]), /^ask 1 is live now/);
  assert.match(
    left([
      ["Which font?", "answered", "Inter"],
      ["Fix it", "next"],
    ]),
    /^ask 2 is live now/,
    "a question isn't work",
  );
});

test("a request is being worked on while the session it's for runs, and one that waits for a day says so till then", () => {
  const at = new Date(2026, 11, 24, 12).getTime(),
    ask = (more, by = "Nav", stands = "next") => ({
      id: "ask-1",
      at,
      went: at,
      stands,
      title: "Fix it",
      more,
      by,
      links: [],
    }),
    runs = (...names) => new Map(names.map((name) => [name, at + 5])),
    stands = (one, ...names) => begunIn([one], runs(...names))[0].stands;
  assert.equal(stands(ask(""), "nav"), "working");
  assert.equal(begunIn([ask("")], runs("nav"))[0].went, at + 5);
  assert.equal(stands(ask(""), "tabs"), "next");
  assert.equal(stands(ask("", "")), "next", "nobody has it");
  assert.equal(begunIn([ask("On 12/31")], runs("nav"), [], at)[0].stands, "next", "it waits for its day");
  const days = 86_400_000;
  assert.equal(begunIn([{ ...ask(""), at: at - 5 * days }], runs("nav"), [], at)[0].stands, "next", "another nav's");
  for (const other of ["live", "needs-you", "not-doing"]) assert.equal(stands(ask("", "nav", other), "nav"), other);
  // One that comes after a question waits until that has its answer, and one you only sent back has none.
  const after = { ...ask(""), questions: ["41"] },
    gave = { id: "41", doc: null, at: at + 1 },
    given = (...answers) => begunIn([after], runs("nav"), answers, at)[0].stands;
  assert.deepEqual(
    [given(), given({ ...gave, id: "42" }), given({ ...gave, back: true }), given(gave)],
    ["next", "next", "next", "working"],
  );
  assert.equal(given(gave, { ...gave, at: at + 2, back: true }), "next", "it was asked again");

  const day = (m, d, y = 2026) => new Date(y, m - 1, d).getTime();
  assert.equal(waitsFor(ask("After a week of counting, on 12/31"), at), day(12, 31));
  assert.equal(waitsFor(ask("After 1/3"), at), day(1, 3, 2027));
  assert.equal(waitsFor(ask("On 12/31"), day(12, 31)), null, "that day it can be begun");
  assert.equal(waitsFor(ask("You asked on 12/20"), at), null);
  assert.equal(waitsFor(ask("Due by 12/31"), at), null);
  assert.equal(waitsFor(ask("You asked for it on 6/20"), at), null, "that was this year's");
  assert.equal(waitsFor(ask("Down from 3/4 to 1/2"), at), null);
  assert.equal(waitsFor(ask("After 20/30 runs"), at), null);
  // In January, December is the one that was, unless the words can only be about one to come.
  const january = (more) => waitsFor({ ...ask(more), at: day(1, 5, 2027) }, day(1, 5, 2027));
  assert.deepEqual(["The flicker you saw on 12/20", "From 11/30"].map(january), [null, null]);
  assert.deepEqual(["Wait until 12/20", "Wait until after 12/20", "On 3/1", "On 7/1"].map(january), [
    day(12, 20, 2027),
    day(12, 20, 2027),
    day(3, 1, 2027),
    day(7, 1, 2027),
  ]);
  const mayWait = (more) => mayWaitFor({ ...ask(more), at: day(1, 5, 2027) }, day(1, 5, 2027));
  assert.deepEqual(
    ["Wait until 12/20", "Ship it 12/20", "Fix it"].map(mayWait),
    [true, true, false],
    "rather one too many",
  );
  for (const words of ["It draws on 2/3 of the screens", "On 2/3rds of them", "It fails on 9/10 times"])
    assert.equal(waitsFor(ask(words), at), null, words);
  assert.equal(waitsFor({ ...ask(""), title: "Count again on Dec 31" }, at), day(12, 31), "said in its title");
  assert.equal(waitsFor(ask("After 1/5/2027"), at), day(1, 5, 2027));
  assert.equal(waitsFor(ask("Starts 2026-12-31"), at), day(12, 31));
  assert.equal(waitsFor(ask("After 4/1"), at), day(4, 1, 2027));
  assert.equal(waitsFor(ask("On 12/31", "nav", "working"), at), null);

  // A weekday can as well be the one before, so it takes a word that only what's to come has. This is a Thursday.
  for (const words of [
    "the flicker I saw on Monday",
    "The one from Monday",
    "It broke after Friday's push",
    "Show tomorrow's docs",
  ])
    assert.equal(waitsFor({ ...ask(""), title: words }, at), null, words);
  assert.equal(stands({ ...ask(""), title: "Fix the flicker I saw on Monday" }, "nav"), "working");
  for (const words of [
    "Wait for Monday",
    "Not before Monday",
    "Starts on Monday",
    "Begin on Monday",
    "It waits until after Monday",
  ])
    assert.equal(waitsFor(ask(words), at), day(12, 28), words);
  assert.equal(waitsFor(ask("Do it tomorrow"), at), day(12, 25));
  assert.equal(waitsFor(ask("After tomorrow's reset"), at), day(12, 25));
});

test("closing a session marks what they've answered since, which Home has as being worked on, and leaves what still waits", () => {
  const home = temp(),
    app = join(home, "app"),
    env = { HERDR_APP_HOME: app },
    close = join(home, "close.md"),
    [mood, menu] = ["mood", "menu"].map((name) => join(home, `docs/${name}/plan.md`).replaceAll("\\", "/"));
  for (const doc of [mood, menu]) {
    mkdirSync(dirname(doc), { recursive: true });
    writeFileSync(doc, "# Plan\n");
  }
  mkdirSync(app);
  writeFileSync(join(app, "shared.json"), JSON.stringify({ "tc.docs.needs": [{ path: menu }] }));
  const run = (...args) => cli(args, { home, env });
  run("ask", "Pick a font", "needs-you", "Answer 227", "--by", "nav", "--question", "227");
  run("ask", "Pick a color", "needs-you", "Answer 228", "--by", "nav", "--question", "228");
  run("ask", "Read the mood plan", "needs-you", "Answer it there", "--by", "nav", "--link", mood);
  run("ask", "Read the menu plan", "needs-you", "Answer it there", "--by", "nav", "--link", menu);
  const answers = [
    { id: "227", title: "Which font?", pick: "a" },
    ...[mood, menu].map((doc) => ({ id: "1", title: "Which?", pick: "a", doc })),
  ];
  assert.equal(run("add", "decided", "227a", "--by", "nav", "--answers", JSON.stringify(answers)).status, 0);
  // The list says so before anything is closed.
  assert.deepEqual(
    run("ask")
      .stdout.trim()
      .split("\n")
      .map((row) => /^ *(\d) +(\S+)/.exec(row).slice(1).join(" "))
      .sort(),
    ["1 working", "2 needs-you", "3 working", "4 needs-you"],
  );
  writeFileSync(close, "The font is in.\n\nChecks: all ran.\n");
  utimesSync(close, new Date(), new Date(Date.now() - 60_000));
  assert.match(
    run("ended", "nav", "live", "--close", close).stdout,
    /^ask 1 still says working/,
    "answered after that close",
  );
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.equal(
    run("ended", "nav", "live", "--close", close).stdout,
    "ask 1 is live now: Pick a font\nask 3 is live now: Read the mood plan\n",
  );
});

test("an ask a session writes down is its own, HQ says whose it is, and a change by another keeps that", () => {
  const inIt = (it) => ({ ...it, cwd: it.home }),
    nav = inIt(inHerdr({ name: "nav", address: "t1" })),
    hq = inIt(inHerdr({ name: "hq", address: "t1", labels: { "tc.agent": "hq" } })),
    list = (home) => cli(["ask"], { home }).stdout.trim();
  cli(["ask", "Fix the menu", "working"], nav);
  assert.match(list(nav.home), /Fix the menu \(nav\)$/);
  cli(["ask", "1", "live"], { ...hq, home: nav.home });
  assert.match(list(nav.home), /live +Fix the menu \(nav\)$/);
  cli(["ask", "Fix the menu"], hq);
  assert.match(list(hq.home), /Fix the menu$/);
  cli(["ask", "1", "working", "--by", "nav"], hq);
  assert.match(list(hq.home), /Fix the menu \(nav\)$/);
});

test("a newer ask takes an older one's place, and a number is never used again", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home, cwd: home }),
    list = () =>
      ask()
        .stdout.trim()
        .split("\n")
        .map((row) => row.trim());
  ask("Fix the tabs");
  ask("A second thing");
  assert.equal(ask("Tabs that never hang", "working", "--replaces", "1").stdout, "3\n");
  ask("3", "dropped");
  assert.equal(ask("A fourth").stdout, "4\n");
  assert.deepEqual(list(), ["2  next       A second thing", "4  next       A fourth"]);
});

test("an ask can say it's an old one back, which is no news of it, and can take that back", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    log = join(home, ".local/state/activity"),
    all = () =>
      asksOf(
        linesIn([
          readFileSync(
            join(
              log,
              readdirSync(log).find((name) => name.endsWith(".jsonl")),
            ),
            "utf8",
          ),
        ]),
      );
  ask("The menu stays open");
  ask("1", "live");
  assert.equal(ask("The menu closes by itself again", "working", "--again", "1").stdout, "2\n");
  assert.equal(all()[1].again, 1);
  assert.equal(all()[0].stands, "live", "the old one is as it was");
  assert.equal(asksOf(linesIn([JSON.stringify(askLine(all()[1]))]))[0].again, 1, "also on the next day");
  ask("A third thing");
  ask("3", "live");
  const { at, went } = all()[2];
  ask("3", "--again", "1");
  assert.deepEqual([all()[2].again, all()[2].at, all()[2].went], [1, at, went]);
  ask("3", "--again", "none");
  assert.equal(all()[2].again, undefined);
});

test("an ask that can't be told apart, or says too little, is refused and nothing is written", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    log = join(home, ".local/state/activity");
  ask("Fix the tabs");
  const [file] = readdirSync(log).filter((name) => name.endsWith(".jsonl")),
    before = readFileSync(join(log, file), "utf8");
  for (const [args, says] of [
    [["9", "live"], "no ask is number 9"],
    [["1", "shipped"], "isn't where an ask can stand"],
    [["1", "needs-you"], "what they have to do"],
    [["1", "answered"], "the answer"],
    [["1", "not-doing"], "why not"],
    [["Fix the tabs"], "that is ask 1 already"],
    [["1"], "that is ask 1 already"],
    [["1", "live", "a", "b"], "one pair of quotes"],
    [["1", "--replaces", "1"], "can't replace itself"],
    [["New", "--replaces", "7"], "no ask is number 7"],
    [["1", "--again", "1"], "comes after the one it brings back"],
    [["New", "--again", "7"], "no ask is number 7"],
    [["  "], "is empty"],
    [["1", "--words", " "], "is empty"],
    [["New", "--words", "Newer"], "takes the number"],
    [["--by", "nav"], "which ask?"],
    [["x".repeat(141)], "141 characters"],
    [["1", "live", "--link", "no-such.png"], "neither a web address nor a file"],
    [["1", "live", ...[1, 2, 3, 4, 5].flatMap((n) => ["--link", `https://a.test/${n}`])], "4 links are the most"],
  ]) {
    const r = ask(...args);
    assert.equal(r.status, 64, args.join(" "));
    assert.ok(r.stderr.includes(says), `${args.join(" ")}: ${r.stderr.split("\n")[0]}`);
  }
  assert.equal(readFileSync(join(log, file), "utf8"), before);
});

test("an open ask comes along to each new day as it was, and a finished one stays where it is", () => {
  const dir = temp(),
    ask = (number, stands, day, title = `Ask ${number}`) =>
      append(
        {
          id: `ask-${number}`,
          ask: stands,
          asked: new Date(at(10, 9, number)).toISOString(),
          title,
          by: "nav",
          links: ["https://a.test"],
        },
        at(day, 10),
        dir,
      ),
    on = (day) => asksOf(linesIn([readFileSync(join(dir, `2026-12-${day}.jsonl`), "utf8")]));
  mkdirSync(dir, { recursive: true });
  ask(1, "working", 10);
  ask(2, "live", 10);
  ask(3, "next", 10);
  const [first] = on(10);
  append({ id: "a", kind: "shipped", title: "A" }, at(12, 9), dir);
  assert.deepEqual(
    on(12).map((one) => one.number),
    [1, 3],
  );
  assert.deepEqual(on(12)[0], first, "with its own time, so it isn't news");
  ask(1, "done", 12);
  append({ id: "b", kind: "shipped", title: "B" }, at(13, 9), dir);
  assert.deepEqual(
    on(13).map((one) => one.number),
    [3],
  );
});

test("two asks that took one number at once both stay, and a clock that goes back hides no change", () => {
  const line = (title, asked, when, ask = "working") => ({ id: "ask-1", ask, title, asked, at: when });
  assert.deepEqual(
    asksOf([line("Mine", 1, 1), line("Theirs", 2, 2)]).map((one) => one.title),
    ["Mine"],
  );
  assert.deepEqual(
    asksOf([line("Mine", 1, 9), line("Mine", 1, 5, "live")]).map((one) => one.stands),
    ["live"],
  );
  assert.deepEqual(
    asksOf([line("Mine", 1, 9), line("Mine", 1, 9, "live"), { ...line("Mine", 1, 9), kept: true }]).map(
      (one) => one.stands,
    ),
    ["live"],
    "one written into a new day changes nothing that's known",
  );
});

test("a finished ask brought up again weeks later is there for a reader of the last days only", () => {
  const home = temp(),
    log = join(home, ".local/state/activity"),
    ask = (...args) => cli(["ask", ...args], { home }),
    DAY = 86_400_000,
    name = (ago) => join(log, `${dayOf(Date.now() - ago * DAY)}.jsonl`);
  mkdirSync(log, { recursive: true });
  const asked = new Date(Date.now() - 20 * DAY).toISOString();
  writeFileSync(
    name(20),
    `${JSON.stringify({ id: "ask-1", ask: "live", asked, title: "Fix the menu", more: "Out", by: "nav", links: ["https://a.test"], at: asked })}\n`,
  );
  const lately = () =>
    asksOf(linesIn([readFileSync(name(0), "utf8")])).map(({ stands, title, more, by, links }) => [
      stands,
      title,
      more,
      by,
      links.length,
    ]);
  ask("1", "live", "Now on the Mac too");
  assert.deepEqual(lately(), [["live", "Fix the menu", "Now on the Mac too", "nav", 1]]);
  ask("Fix the menu", "working", "It broke again");
  assert.deepEqual(lately(), [["working", "Fix the menu", "It broke again", "nav", 1]]);
  assert.match(ask().stdout, /1 {2}working +Fix the menu \(nav\) \| It broke again/);
});

test("a request waiting for words on stdin leaves other requests free to save", async (t) => {
  const home = temp(),
    words = "Keep the menu open.\nEven after a resize.";
  // Signal the exact point the command starts waiting for the pipe.
  const signal = `
    import fs from "node:fs";
    const { readFileSync } = fs;
    fs.readFileSync = (file, ...args) => {
      if (file === 0) fs.writeSync(1, "reading");
      return readFileSync(file, ...args);
    };`;
  const child = spawn(
    process.execPath,
    ["--import", `data:text/javascript,${encodeURIComponent(signal)}`, SCRIPT, "ask", "Fix the menu", "--said", "-"],
    { env: { ...setting(home), ...clocked() }, cwd: home, timeout: 30_000 },
  );
  t.after(() => child.kill());
  const closed = once(child, "close");
  const [ready] = await Promise.race([once(child.stdout, "data"), closed]);
  assert.equal(String(ready), "reading");
  const other = program(["ask", "Fix the button"], { home, cwd: home });
  child.stdin.end(words);
  assert.equal((await closed)[0], 0);
  assert.equal(other.status, 0, other.stderr);
  const asks = asksOf(written(logIn(home)));
  assert.deepEqual(
    asks.map(({ title, said }) => [title, said]),
    [
      ["Fix the button", undefined],
      ["Fix the menu", words],
    ],
  );
});

test("two changes to one ask at the same moment both count", async () => {
  const home = temp(),
    run = (...args) =>
      new Promise((done) =>
        spawn(process.execPath, [SCRIPT, "ask", ...args], {
          env: { ...setting(home), ...clocked() },
        }).on("close", done),
      );
  cli(["ask", "Fix the menu", "working"], { home, cwd: home });
  for (let n = 1; n <= 6; n++) {
    await Promise.all([
      run("1", "live", `Out ${n}`),
      run("1", "--link", `https://a.test/${n}`),
      run("1", "--words", `Fix the menu ${n}`),
    ]);
    assert.equal(
      cli(["ask"], { home }).stdout.trim(),
      `1  live       Fix the menu ${n} | Out ${n} | https://a.test/${n}`,
    );
  }
});

test("many asks written at once each get their own number", async () => {
  const home = temp(),
    all = await Promise.all(
      Array.from(
        { length: 8 },
        (_, i) =>
          new Promise((done) => {
            const child = spawn(process.execPath, [SCRIPT, "ask", `Ask ${"abcdefgh"[i]}`], {
              env: { ...setting(home), ...clocked() },
            });
            let out = "",
              error = "";
            child.stdout.on("data", (data) => (out += data));
            child.stderr.on("data", (data) => (error += data));
            child.on("close", (code) => done(code === 0 ? out.trim() : error.trim()));
          }),
      ),
    );
  assert.deepEqual(all.sort(), ["1", "2", "3", "4", "5", "6", "7", "8"]);
  assert.equal(cli(["ask"], { home }).stdout.trim().split("\n").length, 8);
});

// ---- what shipped is told by the whole of the work

const commit = (sha, title, more = "") => ({ sha, title, more });

test("a push is told by its newest feature, with the rest by name and the closing message as the last step", () => {
  const commits = [
    commit("c", "docs: how it waits"),
    commit("b", "feat(nav): wait for the session", "It no longer flickers on sign-in."),
    commit("a", "fix: a test"),
  ];
  const [entry] = only(
    push("1", "passed", 9, 5, { commits }),
    closed("a", 9, 6, { title: "Pushed and live", more: "The rest is in the report", report: "2026-12-19-a.md" }),
  );
  assert.deepEqual(
    [entry.title, entry.more, entry.last, entry.report],
    [
      "Wait for the session, and 2 more changes",
      "It no longer flickers on sign-in.\nAlso: How it waits; A test.",
      "Pushed and live",
      "2026-12-19-a.md",
    ],
  );
  assert.equal(
    only(push("1", "passed", 9, 5, { title: "docs: how it waits", commits }), closed("a", 9, 6))[0].change,
    "feat(nav): wait for the session",
    "its change is the one its title is from, for a list that says only that",
  );
  const alone = only(push("1", "passed", 9, 5, { commits: commits.slice(0, 1) }), closed("a", 9, 6))[0];
  assert.deepEqual(
    [alone.title, alone.more],
    ["How it waits", ""],
    "with no feature it's the newest, and one alone has no others to name",
  );
  const many = only(
    push("1", "passed", 9, 5, { commits: "abcdefgh".split("").map((sha) => commit(sha, `fix: ${sha}`)) }),
    closed("a", 9, 6),
  )[0];
  assert.deepEqual([many.title, many.more], ["A, and 7 more changes", "Also: B; C; D; E; F; G; 1 more."]);
});

test("each push since the session's last live message counts, one that failed CI too, and none twice", () => {
  const [a, b, c] = ["a", "b", "c"].map((sha) => commit(sha, `fix: ${sha}`)),
    titles = (...lines) =>
      only(...lines)
        .filter((one) => one.kind === "shipped")
        .map((one) => `${one.title} | ${one.more}`);
  const first = push("1", "passed", 9, 5, { sha: "A", commits: [a] }),
    second = push("2", "passed", 9, 15, { sha: "B", commits: [b] });
  assert.deepEqual(
    titles(first, second, closed("a", 9, 20)),
    ["B, and 1 more change | Also: A."],
    "two before it said anything",
  );
  assert.deepEqual(
    titles(
      push("1", "failed", 9, 5, { sha: "A", commits: [a] }),
      closed("a", 9, 6, { sha: "A" }),
      second,
      closed("a", 9, 20, { sha: "B" }),
    ),
    ["B, and 1 more change | Also: A."],
    "a fix for one that failed",
  );
  assert.deepEqual(
    titles(
      push("1", "failed", 9, 5, { commits: [commit("nav", "feat: add a menu"), a] }),
      push("2", "passed", 9, 15, { commits: [b, commit("undo", 'Revert "feat: add a menu"')] }),
      closed("a", 9, 20),
    ),
    ['B, and 2 more changes | Also: Revert "feat: add a menu"; A.'],
    "the failed feature was reverted by the same session",
  );
  assert.deepEqual(
    titles(first, closed("a", 9, 6, { sha: "A" }), second, closed("a", 9, 20, { sha: "B" })),
    ["B, and 1 more change | Also: A."],
    "the same work, pushed again",
  );
  assert.deepEqual(
    titles(first, closed("a", 9, 6, { sha: "A" }), second, closed("x", 11, 0, { sha: "B" })),
    ["B | ", "A | "],
    "other work has only its own",
  );
  assert.deepEqual(
    titles(first, push("2", "passed", 9, 15, { sha: "B", session: "s2", commits: [c] }), closed("a", 9, 20)),
    ["A | "],
    "another session's push isn't in it",
  );
  // CI ended on the second push first.
  assert.deepEqual(
    titles(
      closed("a", 9, 6, { sha: "A" }),
      closed("x", 9, 20, { sha: "B" }),
      push("2", "passed", 9, 25, { sha: "B", since: iso(9, 15), commits: [b] }),
      push("1", "passed", 9, 30, { sha: "A", since: iso(9, 5), commits: [a] }),
    ).sort(),
    ["A | ", "B | "],
    "each once, whichever passed first",
  );
});

test("a merged pull request keeps its title and text whatever its session says after, until someone names it", () => {
  const merge = line({
    id: "a",
    at: iso(9, 10),
    kind: "shipped",
    merged: "https://github.com/me/app/pull/12",
    title: "Wait for the session",
    more: "It no longer flickers.",
    last: "Work a",
    repo: "app",
    sha: "one",
    report: "2026-12-19-a.md",
  });
  const says = (...lines) => {
    const [one] = only(closed("a", 9, 0, { sha: "one", ahead: 1, more: "Its story" }), merge, ...lines);
    return [one.title, one.more, one.last, one.report];
  };
  assert.deepEqual(says(), ["Wait for the session", "It no longer flickers.", "Work a", "2026-12-19-a.md"]);
  assert.deepEqual(
    says(closed("a", 9, 15, { sha: "one", title: "It's merged", more: "All done", report: "2026-12-19-b.md" })),
    ["Wait for the session", "It no longer flickers.", "It's merged", "2026-12-19-b.md"],
  );
  assert.deepEqual(says(closed("a", 9, 15, { sha: "two", title: "Another commit" })), [
    "Wait for the session",
    "It no longer flickers.",
    "Work a",
    "2026-12-19-a.md",
  ]);
  assert.equal(says(line({ id: "a", at: iso(9, 20), title: "A better title" }))[0], "A better title");
  const old = JSON.stringify({ ...JSON.parse(merge), last: undefined });
  assert.deepEqual(
    only(
      closed("a", 9, 0, { sha: "one", ahead: 1 }),
      old,
      closed("a", 9, 15, { sha: "one", title: "It's merged" }),
    ).map((one) => [one.title, one.last]),
    [["It's merged", undefined]],
    "a line from before merges kept their own title reads as it did",
  );
  const [bare] = only(
    closed("a", 9, 0, { sha: "one", ahead: 1, more: "Its story" }),
    line({
      id: "a",
      at: iso(9, 10),
      kind: "shipped",
      merged: "https://github.com/me/app/pull/12",
      title: "Wait",
      repo: "app",
      sha: "one",
    }),
  );
  // Pushed straight to main after it merged, while the merge's own push has no commits here.
  const later = closed("a", 9, 25, { sha: "two", title: "The export is live" }),
    after = (commits) =>
      only(
        closed("a", 9, 0, { sha: "one", ahead: 1 }),
        merge,
        push("2", "passed", 9, 20, { sha: "two", commits }),
        later,
        closed("a", 9, 28, { sha: "two", title: "Checked it" }),
      ).map((one) => [one.title, one.last, one.links.length]);
  assert.deepEqual(
    after([commit("two", "feat: add an export")]),
    [
      ["Add an export", "Checked it", 0],
      ["Wait for the session", "Work a", 1],
    ],
    "later work is its own",
  );
  assert.deepEqual(after([]), [["Wait for the session", "Checked it", 1]]);
  // The merge told of after that, as when the window was hidden, and then a second push.
  const all = [
      closed("a", 9, 0, { sha: "one", ahead: 1 }),
      merge,
      push("2", "passed", 9, 20, { sha: "two", commits: [commit("two", "feat: add an export")] }),
      later,
    ],
    more = [
      push("3", "passed", 9, 28, { sha: "three", since: iso(9, 27), commits: [commit("three", "fix: its name")] }),
      closed("a", 9, 29, { sha: "three", title: "Named" }),
    ];
  const [first, told, ...rest] = all;
  for (const order of [all, [first, ...rest, told]]) {
    assert.deepEqual(
      only(...order).map((one) => [one.title, one.last]),
      [
        ["Add an export", "The export is live"],
        ["Wait for the session", "Work a"],
      ],
    );
    assert.deepEqual(
      only(...order, ...more).map((one) => [one.title, one.more, one.last]),
      [
        ["Add an export, and 1 more change", "Also: Its name.", "Named"],
        ["Wait for the session", "It no longer flickers.", "Work a"],
      ],
    );
    assert.deepEqual(
      only(...order, closed("a", 9, 30, { sha: "one", title: "Tidied" }))
        .map((one) => [one.title, one.last])
        .sort(),
      [
        ["Add an export", "The export is live"],
        ["Wait for the session", "Tidied"],
      ],
      "said of the merge itself",
    );
  }
  assert.equal(bare.more, "", "one with no description doesn't borrow the message's words");
});

test("a push keeps the commits it took to main, by what each says first, and one fetched from elsewhere has none", () => {
  const { folder, git, commit, pushed, close, said, home } = project(),
    server = join(temp(), "app.git"),
    as = ["-c", "user.name=t", "-c", "user.email=t@t.test"];
  assert.equal(spawnSync("git", ["init", "-q", "--bare", "-b", "main", server]).status, 0);
  git("remote", "add", "origin", server);
  git("push", "-q", "origin", "main");
  git(
    ...as,
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "feat(nav): wait for `session`",
    "-m",
    "It no longer flickers\non sign-in.",
    "-m",
    "Checked: tests\nUpstream: yes",
    "-m",
    "Co-Authored-By: A <a@a.test>",
  );
  git(...as, "commit", "-q", "--allow-empty", "-m", "test: the wait", "-m", "Co-Authored-By: A <a@a.test>");
  git("push", "-q", "origin", "main");
  pushed("passed", "--branch", "main");
  close("Pushed and live.\n\nChecks: ran.");
  assert.deepEqual(
    said()[0].commits.map(({ title, more }) => [title, more]),
    [
      ["test: the wait", ""],
      ["feat(nav): wait for session", "It no longer flickers on sign-in."],
    ],
  );
  const [entry] = cli(["--json"], { home })
    .stdout.split("\n")
    .filter(Boolean)
    .map((text) => JSON.parse(text));
  assert.deepEqual(
    [entry.title, entry.more, entry.last],
    ["Wait for session, and 1 more change", "It no longer flickers on sign-in.\nAlso: The wait.", "Pushed and live"],
  );
  const other = join(temp(), "other");
  assert.equal(spawnSync("git", ["clone", "-q", server, other]).status, 0);
  for (const args of [
    [...as, "commit", "-q", "--allow-empty", "-m", "feat: theirs"],
    ["push", "-q", "origin", "main"],
  ])
    assert.equal(spawnSync("git", args, { cwd: other }).status, 0);
  git("fetch", "-q");
  pushed("passed", "--branch", "main", "--commit", git("rev-parse", "origin/main"), "--by", "");
  assert.deepEqual(said().at(-1).commits, []);
  assert.ok(existsSync(folder));
});

test("sharing a checkout with the author gives neither a review nor a follow-up a rocket", () => {
  const message = (id, minute, title) =>
      closed(id, 8, minute, {
        session: id,
        by: id,
        sha: "tip",
        branch: "pick-scope",
        ahead: 1,
        title,
        report: `2026-12-19-${id}.md`,
      }),
    reports = [
      message("author", 0, "Fixed locally"),
      message("review", 20, "❌ Four issues reproduced in the fake host"),
      message("again", 40, "Both introduced #954 issues are fixed"),
      message("again", 45, "Both remaining #954 cases are fixed"),
    ];
  assert.deepEqual(only(...reports), [], "a local commit alone isn't live");
  const own = push("tip", "passed", 9, 10, {
    sha: "tip",
    session: "author",
    commits: [commit("tip", "fix: filter picks by project")],
  });
  assert.deepEqual(
    told(...reports, own),
    [
      "shipped: Fixed locally",
      "read: Both remaining #954 cases are fixed",
      "read: Four issues reproduced in the fake host",
    ],
    "untagged commits belong to the session that pushed them",
  );
  const unknown = push("unknown", "passed", 9, 10, { sha: "other", carries: ["tip"] });
  const kinds = (...lines) => only(...lines).map(({ id, kind }) => [id, kind]);
  assert.deepEqual(
    kinds(...reports, unknown),
    [
      ["author", "shipped"],
      ["again", "read"],
      ["review", "read"],
    ],
    "where nobody is credited, it's who closed there first",
  );
  // A later message on a commit that hasn't landed doesn't take away what was there to read.
  const landed = push("tip", "passed", 9, 10, {
      sha: "tip",
      session: "author",
      commits: [commit("tip", "fix: filter picks by project")],
    }),
    later = closed("again", 9, 20, {
      session: "again",
      by: "again",
      sha: "newer",
      ahead: 1,
      report: "2026-12-19-again.md",
    });
  assert.deepEqual(new Map(kinds(...reports, landed, later)).get("again"), "read");
  for (const sha of ["rebased", "tip"]) {
    const landed = push(sha, "passed", 9, 10, {
      sha,
      carries: ["tip"],
      commits: [{ ...commit(sha, "fix: filter picks by project"), session: "author" }],
    });
    const rows = only(...reports, landed);
    assert.deepEqual(
      rows.map(({ id, kind, live, title }) => [id, kind, live, title]),
      [
        ["author", "shipped", "passed", "Filter picks by project"],
        ["again", "read", undefined, "Both remaining #954 cases are fixed"],
        ["review", "read", undefined, "Four issues reproduced in the fake host"],
      ],
    );
    for (const row of rows.slice(1)) {
      assert.equal(row.report, `2026-12-19-${row.id}.md`);
      assert.equal(row.took, undefined);
    }
  }
});

test("work another session landed is told by its own commits, and the one that landed it only by its own", () => {
  const waits = closed("b", 8, 40, { ahead: 2, sha: "two", session: "s2" }),
    theirs = [
      { ...commit("y", "feat: tabs", "They keep their place."), session: "s2" },
      { ...commit("x", "test: tabs"), session: "s2" },
    ];
  const lands = (...commits) => push("z", "passed", 9, 10, { sha: "z", carries: ["two"], title: "fix: mine", commits }),
    says = (...lines) =>
      only(...lines)
        .map((one) => [one.title, one.more, one.last])
        .sort();
  assert.deepEqual(says(waits, lands(commit("z", "fix: mine"), ...theirs), closed("a", 9, 12)), [
    ["Mine", "", "Work a"],
    ["Tabs, and 1 more change", "They keep their place.\nAlso: Tabs.", "Work b"],
  ]);
  assert.deepEqual(
    says(waits, lands(...theirs), closed("a", 9, 12, { title: "Landed the tabs" })),
    [
      ["Landed the tabs", "", undefined],
      ["Tabs, and 1 more change", "They keep their place.\nAlso: Tabs.", "Work b"],
    ],
    "with none of its own its message says it",
  );
  assert.deepEqual(
    says(waits, lands()),
    [["Work b", "", undefined]],
    "and one whose commits aren't known keeps its message",
  );
});

test("a one-commit repair of a failed batch names each session's own work, even for plain pushes", () => {
  // December 26: four waiting tips from three workers, 25 commits, then only the upgrade test.
  const carries = ["fa46186", "f402a91", "bfe87bc", "5d73491"],
    waits = carries.map((sha, i) =>
      closed(`job${i}`, 13 - i, 0, { sha, ahead: [2, 1, 1, 2][i], session: ["ci", "ci", "setup", "sidebar"][i] }),
    ),
    owners = { 1: "ci", 19: "sidebar", 20: "sidebar", 22: "ci", 23: "setup" },
    commits = Array.from({ length: 25 }, (_, i) => ({
      ...commit(`change${i}`, `fix: ${owners[i] ?? "docs"} ${i}`),
      session: owners[i],
    })),
    batch = (sha, result, minute, changes, more) =>
      push(sha, result, 17, minute, { session: undefined, sha, carries, commits: changes, ...more }),
    failed = batch("9d6d7b59f", "failed", -3, commits),
    repair = (changes) => batch("eb74dfd23", "passed", 34, changes, { since: iso(17, 0) }),
    close = closed("all", 17, 8, { sha: "eb74dfd23" }),
    shipped = (...lines) =>
      only(...waits, ...lines, close)
        .filter((one) => one.kind === "shipped")
        .map((one) => one.title)
        .sort(),
    titles = (...lines) =>
      shipped(...lines, repair([commit("eb74dfd23", "test: the upgrade test finds Git wherever it is")]));
  assert.deepEqual(titles(failed), [
    "Ci 1, and 1 more change",
    "Docs 0, and 20 more changes",
    "Setup 23",
    "Sidebar 19, and 1 more change",
  ]);
  const separate = ["The upgrade test finds Git wherever it is", "Work job0", "Work job2", "Work job3"];
  for (const other of [{ repo: "other" }, { branch: "other" }, { carries: ["unrelated"] }])
    assert.deepEqual(titles(batch("other", "failed", -3, commits, other)), separate);
  assert.deepEqual(titles(failed, push("between", "passed", 16, 59, { since: iso(16, 55) })), separate);
  const undo = [
    commit("undo", 'Revert "fix: sidebar 19"'),
    commit("undo2", 'Revert "fix: docs 0"'),
    commit("undo3", 'Revert "fix: setup 23"'),
  ];
  assert.deepEqual(shipped(failed, repair(undo)), [
    "Ci 1, and 1 more change",
    "Docs 2, and 21 more changes",
    "Sidebar 20",
  ]);
  const reverted = batch("undo", "failed", -2, [commit("undo", 'Revert "fix: sidebar 19"')]);
  const redo = repair([commit("redo", 'Revert "Revert "fix: sidebar 19""')]);
  assert.ok(shipped(failed, reverted, redo).includes("Sidebar 19, and 1 more change"));
});

test("a push that landed a rebased branch says which commits were its session's", () => {
  const { git, commit, close, said, first, folder, env, home } = project(),
    server = join(temp(), "app.git"),
    as = ["-c", "user.name=t", "-c", "user.email=t@t.test"],
    ago = (n) => String(Math.floor(Date.now() / 1000) - n * 60);
  assert.equal(spawnSync("git", ["init", "-q", "--bare", "-b", "main", server]).status, 0);
  git("remote", "add", "origin", server);
  git("push", "-q", "origin", "main");
  const land = (minutes) =>
    cli(["pushed", "passed", "--branch", "main", "--since", ago(minutes)], {
      env: { ...env, CLAUDE_CODE_SESSION_ID: "land" },
      home,
      cwd: folder,
    });
  land(30);
  git("checkout", "-q", "-b", "tabs", first);
  commit("feat: tabs");
  commit("test: the tabs");
  close("The tabs are ready.\n\nChecks: ran.");
  git("checkout", "-q", "main");
  commit("fix: the landing's own");
  git(...as, "cherry-pick", "--allow-empty", "tabs~1", "tabs");
  git("push", "-q", "origin", "main");
  land(10);
  const session = said().find((one) => one.closed).session;
  assert.deepEqual(
    said()
      .at(-1)
      .commits.map((one) => [one.title, one.session]),
    [
      ["test: the tabs", session],
      ["feat: tabs", session],
      ["fix: the landing's own", undefined],
    ],
  );
});

test("a push of more than thirty commits still tells the oldest session's work by its own commit", () => {
  const { git, commit, close, said, first, folder, env, home } = project(),
    server = join(temp(), "app.git"),
    as = ["-c", "user.name=t", "-c", "user.email=t@t.test"];
  assert.equal(spawnSync("git", ["init", "-q", "--bare", "-b", "main", server]).status, 0);
  git("remote", "add", "origin", server);
  git("push", "-q", "origin", "main");
  const land = (minutes) =>
    cli(["pushed", "passed", "--branch", "main", "--since", String(Math.floor(Date.now() / 1000) - minutes * 60)], {
      env: { ...env, CLAUDE_CODE_SESSION_ID: "land" },
      home,
      cwd: folder,
    });
  land(30);
  git("checkout", "-q", "-b", "tabs", first);
  commit("feat: tabs");
  close("The tabs are fixed in separate local commit abc1234.\n\nChecks: ran.");
  git("checkout", "-q", "main");
  git(...as, "merge", "-q", "--ff-only", "tabs");
  for (let i = 0; i < 31; i++) git(...as, "commit", "-q", "--allow-empty", "-m", `fix: the landing's ${i}`);
  git("push", "-q", "origin", "main");
  land(10);
  const shown = JSON.parse(cli(["--json"], { home }).stdout.split("\n")[0]);
  assert.deepEqual([shown.kind, shown.title], ["shipped", "Tabs"]);
  assert.equal(said().at(-1).commits.length, 32);
});

test("work that's live no longer says it's in a local commit", () => {
  for (const [title, says] of [
    [
      "Both type errors are fixed in separate local commit a42c740b1, directly on top of 8e6295238",
      "Both type errors are fixed",
    ],
    ["Completed the private trial for #994–996 in local commit 5b50e00ed", "Completed the private trial for #994–996"],
    [
      "Fixed the Day fixture in separate local commit bf7494ec1, directly on top of the unchanged sky commit ef2b3d77e",
      "Fixed the Day fixture",
    ],
    ["All six Opus findings are fixed in separate local commits", "All six Opus findings are fixed"],
    ["Implemented #967 locally and committed it as ef3f20b48", "Implemented #967"],
    [
      "Fixed all three display issues in local commit 763bb4d9e and sent the results to HQ",
      "Fixed all three display issues and sent the results to HQ",
    ],
    ["The list says which are in local commits", "The list says which are in local commits"],
    ["The fix is in local commit abc1234", "The fix is live"],
    ["Both fixes are in separate local commits", "Both fixes are live"],
    [
      "Home now counts work in local commits, grouped by repo",
      "Home now counts work in local commits, grouped by repo",
    ],
    [
      "Fixed the picker in local commit abc1234, preserving the drafts, and the log keeps every word",
      "Fixed the picker, preserving the drafts, and the log keeps every word",
    ],
  ])
    assert.equal(nowLive(title), says);
});

test("text written over a session's entry shows in place of its report, and a new title alone keeps it", () => {
  const home = temp(),
    dir = join(home, ".local/state/activity"),
    day = dayOf(Date.now()),
    entry = () => entriesOn(day, dir).find(({ id }) => id === "retro");
  append(
    { id: "retro", closed: true, kind: "read", title: "The retro is written", report: `${day}-retro.md`, doc: true },
    Date.now() - 1000,
    dir,
  );
  cli(["add", "read", "Retro for 12/21: found 7 things", "--id", "retro"], { home });
  assert.equal(entry().report, `${day}-retro.md`);
  cli(
    [
      "add",
      "read",
      "Retro for 12/21: agents learned 4 things",
      "--id",
      "retro",
      "--more",
      "One script starts every worker.",
    ],
    { home },
  );
  assert.deepEqual(
    [entry().title, entry().more, entry().report],
    ["Retro for 12/21: agents learned 4 things", "One script starts every worker.", ""],
  );
});

// ---- Today

const pageIn = (home) => readFileSync(join(home, "docs/today/plan.md"), "utf8"),
  todayIn = (home) => withoutFront(pageIn(home)); // Its words alone.
function docsHome(files = {}) {
  const home = temp();
  mkdirSync(join(home, "docs"), { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(home, name)), { recursive: true });
    writeFileSync(join(home, name), text);
  }
  return home;
}

test("each new line of the log goes into Today, and HQ's words in it stay", () => {
  const home = docsHome();
  cli(["ask", "Round the totals", "working", "--by", "invoices"], { home });
  assert.match(todayIn(home), /^# Today, Saturday, December 19\n[^]*## Being worked on\n\n- Round the totals\n$/);
  const wrote = cli(["today", "-"], { home, input: "**TL;DR**\n\n- The totals are nearly right.\n" });
  assert.equal(wrote.status, 0, wrote.stderr);
  assert.match(wrote.stdout, /\/docs\/today\/plan\.md\n$/);
  cli(["ask", "1", "live", "Totals add up"], { home });
  cli(["ask", "2 cents or 3?", "needs-you", "Pick one", "--link", "https://a.test/x"], { home });
  const text = todayIn(home);
  assert.match(text, /- The totals are nearly right\./);
  assert.match(text, /## Waits for you\n\n- \[2 cents or 3\\\?\]\(https:\/\/a\.test\/x\)/);
  assert.match(text, /## The whole day\n\n- Totals add up\n/);
  assert.doesNotMatch(text, /Being worked on/);
});

test("the first line of Today is the day's in Activity too, and one said again holds again", () => {
  const home = docsHome(),
    summaries = () =>
      readFileSync(join(logIn(home), "2026-12-19.jsonl"), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((one) => JSON.parse(one).summary)
        .filter(Boolean);
  const words = "- Invoices add up.\n- Two wait.\n\n## What I'd do tomorrow\n\n- Send one.\n";
  cli(["today", "-"], { home, input: words });
  assert.deepEqual(summaries(), [{ now: "Invoices add up.", next: "Send one." }]);
  cli(["today", "-"], { home, input: "## Worth trying now\n\n- The new page.\n" });
  assert.equal(summaries().length, 1, "other words of it aren't the day's");
  cli(["today", "-"], { home, input: words });
  assert.equal(summaries().length, 2);
});

// The start of a PNG, which is all that's read of one.
const png = (wide, high) => {
  const head = Buffer.alloc(33);
  head.write("\x89PNG", 0, "latin1");
  head.writeUInt32BE(wide, 16);
  head.writeUInt32BE(high, 20);
  return head;
};
test("the front page has the biggest story first, with the picture that's its own", () => {
  const home = docsHome({
      "docs/dates/shots/after.png": png(1600, 900),
      "docs/dates/shots/before.png": png(1600, 900),
      "docs/dates/plan.md": "# Dates\n\n![Before: no date](shots/before.png)\n![After: a date](shots/after.png)\n",
      "docs/help/open.png": png(800, 600),
      "docs/totals/card/dark-big.png": png(796, 448),
      "docs/totals/card/light-big.png": png(796, 448),
      "secret.png": png(9, 9),
    }),
    docs = `${home.replaceAll("\\", "/")}/docs`,
    ship = (title, by, ...links) =>
      cli(["add", "shipped", title, "--by", by, ...links.flatMap((link) => ["--link", link])], { home });
  const cardAt = Date.now();
  writeFileSync(
    join(home, "docs/totals/card/card.json"),
    JSON.stringify({ at: cardAt, light: true, big: [796, 448], small: [344, 152], of: "gone.png" }),
  );
  ship("Help opens beside the cart", "help", "https://a.test/b.png", `${docs}/help/open.png`);
  ship("Totals add up", "totals");
  ship("A picture from outside the docs", "outside", `${docs}/../secret.png`);
  for (const title of ["Say when a parcel left", "Say it on old orders too"])
    cli(
      [
        "ask",
        title,
        "live",
        "An order says when its parcel left. The day and the hour, --> old and new.",
        "--by",
        "dates",
        "--link",
        `${docs}/dates/plan.md`,
      ],
      { home },
    );
  const { stories, went, night } = frontIn(pageIn(home));
  assert.deepEqual(
    stories.map(({ title, picture }) => [title, picture?.src ?? null]),
    [
      ["An order says when its parcel left", "../dates/shots/after.png"],
      ["Totals add up", "../totals/card/dark-big.png"],
      ["Help opens beside the cart", "../help/open.png"],
      ["A picture from outside the docs", null],
    ],
  );
  const [lead, card] = stories;
  assert.equal(lead.says, "The day and the hour, --> old and new.");
  assert.equal(lead.link, "../dates/plan.md");
  assert.deepEqual(lead.picture, {
    src: "../dates/shots/after.png",
    size: [1600, 900],
    was: "../dates/shots/before.png",
  });
  assert.equal(card.picture.small.light, "../totals/card/light-big.png");
  assert.deepEqual([went.length, night], [3, undefined]);
  assert.match(
    todayIn(home),
    /## The whole day\n\n- \[An order[^]*!\[Before\]\(\.\.\/dates\/shots\/before\.png\) !\[After\]\(\.\.\/dates\/shots\/after\.png\)\n\n!\[Totals add up\]/,
  );
});

test("a picture's name is the same on the front page as in the text, and an example in a doc's code is none", () => {
  const home = docsHome({
      "docs/menu/af ter 100%.png": png(1600, 900),
      "docs/code/plan.md": "# Code\n\n```md\n![An example](../menu/x.png)\n```\n",
      "docs/menu/x.png": png(1600, 900),
    }),
    docs = `${home.replaceAll("\\", "/")}/docs`,
    ship = (title, by, link) => cli(["add", "shipped", title, "--by", by, "--link", link], { home });
  for (let i = 0; i < 6; i++) ship(`Part ${i} is done`, `part-${i}`, `${docs}/menu/x.png`);
  ship("The code page is up", "code", `${docs}/code/plan.md`);
  ship("The menu's row is well-made, now", "menu", `${docs}/menu/af ter 100%.png`);
  const { stories } = frontIn(pageIn(home)),
    page = todayIn(home).replace(/<!-- today.*/, "");
  assert.equal(stories[0].picture.src, "../menu/af%20ter%20100%25.png");
  assert.ok(page.includes("![The menu's row is well-made, now](../menu/af%20ter%20100%25.png)"), page);
  assert.equal(page.match(/!\[/g).length, 2, page);
  assert.ok(!JSON.stringify(stories).includes("An example"));
});

test("what HQ and the retro write at night is on the morning's page, with when you were away and its pictures", () => {
  const home = docsHome({ "docs/menu/plan.md": "# Menu\n\n![It](a.png)\n", "docs/menu/a.png": png(1600, 900) }),
    noon = ahead,
    went = (day, hour, minute = 0) => (ahead = at(day, hour, minute) - realNow());
  try {
    went(20, 0, 40);
    cli(["ask", "Keep the menu still", "working", "--by", "menu"], { home });
    went(20, 3);
    const input =
      "## While you were away\n\n- [The menu](../menu/plan.md) stays put.\n- Nobody tried a Mac.\n\n## For you\n\n- End it with “right?”.\n";
    cli(["today", "-"], { home, input });
    assert.match(todayIn(home), /^# Today, Saturday, December 19\n/);
    went(20, 8);
    cli(["today"], { home });
    const page = pageIn(home),
      { away } = frontIn(page);
    assert.match(page, /^# Today, Sunday, December 20\n[^]*## While you were away\n[^]*## For you\n/);
    assert.ok(Math.abs(away.from - at(20, 0, 40)) < 60_000);
    assert.deepEqual([away.to, away.pictures], [null, { 0: { src: "../menu/a.png", size: [1600, 900] } }]);
    went(21, 8);
    cli(["today"], { home });
    assert.match(todayIn(home), /While you were away/);
    assert.doesNotMatch(todayIn(home), /For you/);
    went(22, 2);
    const more = "## While you were away\n\n- The receipts are ready.\n- Nobody tried a Mac.\n";
    cli(["today", "-"], { home, input: "## While you were away\n\n- First draft.\n" });
    went(22, 6);
    cli(["today", "-"], { home, input: "## While you were away\n\n- Second draft.\n" });
    went(22, 8);
    cli(["today", "-"], { home, input: more });
    went(24, 8);
    cli(["today"], { home });
    assert.doesNotMatch(todayIn(home), /draft\./);
    assert.deepEqual(todayIn(home).match(/While you were away|receipts|The menu|Nobody tried a Mac/g), [
      "While you were away",
      "receipts",
      "Nobody tried a Mac",
      "The menu",
    ]);
    went(24, 10);
    cli(["today", "-"], { home, input: "## While you were away\n\n- The last one is ready too.\n" });
    // HQ can send the whole list back with one more item, too.
    const again = todayIn(home).split("## Being worked on")[0].split("## While you were away")[1];
    cli(["today", "-"], { home, input: `## While you were away\n\n- The total is right.${again}` });
    went(25, 8);
    cli(["today"], { home });
    const seen = linesUnder(pageIn(home), AWAY);
    assert.deepEqual(
      seen.map(({ says }) => says),
      [
        "The total is right.",
        "The last one is ready too.",
        "The receipts are ready.",
        "Nobody tried a Mac.",
        "The menu stays put.",
      ],
    );
    const shared = join(home, ".config/herdr-app/shared.json");
    mkdirSync(dirname(shared), { recursive: true });
    writeFileSync(shared, JSON.stringify({ "tc.docs.away": { is: awayEdition(seen), at: at(25, 9) } }));
    went(26, 8);
    cli(["today"], { home });
    assert.doesNotMatch(todayIn(home), /While you were away/);
    went(27, 2);
    cli(["today", "-"], { home, input });
    went(27, 8);
    cli(["today"], { home });
    assert.match(todayIn(home), /While you were away/);
    cli(["today", "-"], { home, input: "## While you were away\n\n## For you\n" });
    assert.doesNotMatch(todayIn(home), /While you were away|For you/, "HQ can still clear an outdated note");
  } finally {
    ahead = noon;
  }
});

test("a picture shown only as code in a doc is nobody's", () => {
  const home = docsHome({
      "docs/code/plan.md": "# Code\n\n```md\n![An example](../menu/x.png)\n```\n",
      "docs/menu/x.png": png(1600, 900),
    }),
    docs = `${home.replaceAll("\\", "/")}/docs`;
  cli(["add", "shipped", "The code page is up", "--by", "code", "--link", `${docs}/code/plan.md`], { home });
  assert.equal(frontIn(pageIn(home)).stories[0].picture, undefined);
});

test("HQ's first line heads the front page while it holds, and yesterday leaves its own for the foot", () => {
  const home = docsHome(),
    day = 24 * 60 * 60_000;
  cli(["ask", "Round the totals", "working", "--by", "invoices"], { home });
  cli(["today", "-"], {
    home,
    input:
      "- The shop answers first. Nobody has to write in.\n- Two wait.\n\n## What I'd do tomorrow\n\n- [Turn on](../tax/plan.md) the tax rules.\n",
  });
  const front = frontIn(pageIn(home));
  assert.deepEqual(front.says, { title: "The shop answers first", rest: "Nobody has to write in." });
  assert.deepEqual(front.working, [{ title: "Round the totals", by: "invoices", number: 1 }]);
  ahead += day;
  try {
    cli(["today"], { home });
    const next = frontIn(pageIn(home));
    assert.equal(next.says, undefined);
    assert.deepEqual(next.before, {
      day: "2026-12-19",
      title: "The shop answers first",
      next: { says: "Turn on the tax rules.", link: "../tax/plan.md" },
    });
    cli(["summary", "--theme", "Nobody writes in any more", "--day", "2026-12-19"], { home });
    assert.equal(frontIn(pageIn(home)).before.title, "Nobody writes in any more");
    const old = frontIn(openedIn(home, "2026-12-19"));
    assert.equal(old.says.title, "Nobody writes in any more");
  } finally {
    ahead -= day;
  }
});

test("without HQ, Today starts with open requests, and removes a dropped one", () => {
  const home = docsHome();
  cli(["ask", "Fix receipts", "working", "--by", "billing"], { home });
  cli(["ask", "Check delivery", "next"], { home });
  const items = () => frontIn(pageIn(home)).plan?.items.map((step) => step.says);
  assert.deepEqual(items(), ["Fix receipts", "Check delivery"]);
  const { working, plan } = frontIn(pageIn(home));
  assert.deepEqual([working[0].number, plan.items[0].number], [1, 1]);
  cli(["ask", "2", "dropped"], { home });
  assert.deepEqual(items(), ["Fix receipts"]);
});

test("Tuesday starts with Monday's plan, including what went live overnight and at midday", () => {
  const home = docsHome({ "docs/shop/after.png": png(800, 500) }),
    then = ahead;
  try {
    ahead = at(21, 20) - realNow();
    for (const title of ["Round totals", "Round totals again", "Send invoices"])
      cli(["ask", title, "working", "--by", "invoices"], { home });
    cli(["today", "-"], {
      home,
      input: `- Invoices export.\n\n## What I'd do tomorrow

Goal: Get the invoices out.

1. Request 1: Round totals.
2. Request 2: Round totals again after review.
3. Request 3: Send invoices after rounding.`,
    });
    ahead = at(22, 2) - realNow();
    cli(["ask", "1", "live", "Tax rounds once", "--link", join(home, "docs/shop/after.png")], { home });
    ahead = at(22, 8) - realNow();
    cli(["today"], { home });
    const plan = () => frontIn(pageIn(home)).plan;
    assert.equal(plan()?.goal, "Get the invoices out.");
    assert.deepEqual(
      plan().items.map(({ number }) => number),
      [1, 2, 3],
    );
    assert.deepEqual(
      plan().items.map((one) => one.stands),
      ["live", "working", "working"],
    );
    assert.equal(plan().items[0].picture.src, "../shop/after.png");
    assert.match(plan().items[0].says, /Tax rounds once/);
    ahead = at(22, 12) - realNow();
    cli(["ask", "2", "live", "The second check passed"], { home });
    assert.deepEqual(
      plan().items.map((one) => one.stands),
      ["live", "live", "working"],
    );
    ahead = at(22, 22) - realNow();
    cli(["today"], { home });
    assert.equal(plan().items[2].says, "Send invoices after rounding.");
  } finally {
    ahead = then;
  }
});

test("Monday and a return after ten days remember Friday across empty pages, then keep only open work", () => {
  const home = docsHome(),
    then = ahead;
  try {
    ahead = at(18, 18) - realNow();
    cli(["ask", "Check receipts", "next"], { home });
    cli(["today", "-"], {
      home,
      input: "- Tax is ready.\n\n## What I'd do tomorrow\n\n- Request 1: Check receipts.\n- Try an order.\n",
    });
    for (const day of [19, 20, 21, 28, 39]) {
      ahead = at(day, 8) - realNow();
      cli(["today"], { home });
      const { before, plan } = frontIn(pageIn(home));
      assert.equal(before?.day, "2026-12-18");
      if (day === 39) assert.equal(before.title, undefined);
      assert.equal(plan.items[0].stands, "next");
      assert.equal(plan.items.length, day === 39 ? 1 : 2);
    }
  } finally {
    ahead = then;
  }
});

test("a request finished on Friday keeps its outcome through a busy weekend and ten days away", () => {
  const home = docsHome(),
    then = ahead;
  try {
    ahead = at(18, 18) - realNow();
    cli(["ask", "Check shipping", "working"], { home });
    cli(["today", "-"], { home, input: "## What I'd do tomorrow\n\n- Request 1: Check shipping." });
    cli(["ask", "1", "live", "Orders have a tracking link"], { home });
    for (const day of [19, 20, 21, 28]) {
      ahead = at(day, 9) - realNow();
      cli(["add", "shipped", `Background work ${day}`, "--by", "helper"], { home });
      cli(["today"], { home });
      const step = frontIn(pageIn(home)).plan?.items[0];
      assert.equal(step?.stands, "live", `day ${day}`);
      assert.equal(step.says, "Orders have a tracking link");
    }
  } finally {
    ahead = then;
  }
});

test("without requests or answers, the last day with work moves forward", () => {
  const home = docsHome(),
    then = ahead;
  try {
    for (const day of [18, 19, 21]) {
      ahead = at(day, 9) - realNow();
      cli(["add", "shipped", `Checkout improved on day ${day}`], { home });
      cli(["today"], { home });
    }
    assert.equal(frontIn(pageIn(home)).before?.day, "2026-12-19");
  } finally {
    ahead = then;
  }
});

test("a question that waits is on Today until it's answered, and once", () => {
  const home = docsHome(),
    doc = `${home.replaceAll("\\", "/")}/docs/nav/plan.md`,
    asked = (kept) =>
      JSON.stringify({
        "tc.docs.needs": [
          { path: doc, title: "Nav" },
          { path: `${home.replaceAll("\\", "/")}/docs/tax/plan.md`, title: "Tax rules" },
        ],
        "tc.docs.questions": [
          {
            key: "nav",
            path: doc,
            needs: true,
            questions: [{ id: "41", key: "q41", title: "Which *side*?", options: [] }],
          },
        ],
        ...(kept && { "tc.docs.answers": { nav: { said: { q41: { note: "Left", sent: true } } } } }),
      });
  const shared = join(home, ".config/herdr-app/shared.json");
  mkdirSync(dirname(shared), { recursive: true });
  writeFileSync(shared, asked());
  cli(["ask", "Move the nav", "needs-you", "Which side", "--question", "41"], { home });
  assert.match(
    (cli(["today"], { home }), todayIn(home)),
    /## Waits for you\n\n- \[41\\\. Which side\\\?\]\(\.\.\/nav\/plan\.md\)\n[^#]*- \[Tax rules\]\(\.\.\/tax\/plan\.md\)/,
  );
  writeFileSync(shared, asked(true));
  cli(["today"], { home });
  assert.doesNotMatch(todayIn(home), /Which side/);
});

test("words that don't fit Today are refused and it stays as it was", () => {
  const home = docsHome();
  cli(["today", "-"], { home, input: "- One.\n" });
  const before = todayIn(home),
    r = cli(["today", "-"], { home, input: "- 1\n- 2\n- 3\n- 4\n- 5\n" });
  assert.equal(r.status, 64);
  assert.match(r.stderr, /TL;DR has 5 lines and 4 is the most/);
  assert.equal(todayIn(home), before);
  assert.equal(cli(["today", "words"], { home }).status, 64);
});

test("a log line is written whatever becomes of Today, and with no docs folder there is none", () => {
  const home = temp();
  assert.equal(cli(["ask", "Round the totals", "working"], { home }).status, 0);
  assert.ok(!existsSync(join(home, "docs")));
  writeFileSync(join(home, "docs"), ""); // Not a folder.
  const r = cli(["ask", "Another change", "working"], { home });
  assert.equal(r.status, 0);
  assert.match(r.stderr, /^Today wasn't brought up to date: /);
});

test("what went wrong and what there is to read are on Today at once, as all of the day is", () => {
  const home = docsHome();
  assert.equal(cli(["add", "wrong", "The copy of the docs didn't go"], { home }).status, 0);
  assert.match(todayIn(home), /## The whole day\n\n- The copy of the docs didn\\'t go\n/);
  assert.equal(cli(["add", "read", "How three shops say when a parcel left"], { home }).status, 0);
  assert.match(todayIn(home), /- How three shops say when a parcel left\n/);
});

test("finished work on a branch, and the day's pull requests, are on Today before anything is live", () => {
  const home = docsHome(),
    day = "2026-12-19",
    pull = {
      url: "https://git.example.com/acme/shop/pull/4",
      number: 4,
      title: "feat(cart): keep a coupon",
      repo: "shop",
      by: "Sam",
      state: "open",
      at: Date.now(),
      reviewed: { at: Date.now(), state: "APPROVED" },
    };
  mkdirSync(join(home, ".local/state/today"), { recursive: true });
  writeFileSync(
    join(home, ".local/state/today/pulls.json"),
    JSON.stringify({ day, at: Date.now(), hosts: { "git.example.com": [pull] } }),
  );
  cli(["today"], { home });
  assert.match(
    todayIn(home),
    /- \[Keep a coupon\]\(https:\/\/git\.example\.com\/acme\/shop\/pull\/4\)\. Approved for Sam\./,
  );
});

test("a private window leaves Today alone", () => {
  const home = docsHome();
  assert.equal(cli(["today", "-"], { home, input: "- One.\n", env: { HC_SESSION: "try-1" } }).status, 0);
  assert.ok(!existsSync(join(home, "docs/today")));
});

const historyIn = (home, command) =>
  spawnSync(process.execPath, [fileURLToPath(new URL("docs-history.mjs", import.meta.url)), command], {
    encoding: "utf8",
    env: setting(home, {}),
  });
const openedIn = (home, day) => readFileSync(cli(["today", "--day", day], { home }).stdout.trim(), "utf8");

test("the day before is there with no history to keep it, or one that can't just now, and opens the same", () => {
  const last = "# Today, December 18\n\n- Its last words.\n",
    none = docsHome({ "docs/today/plan.md": last });
  assert.equal(cli(["today"], { home: none }).status, 0);
  assert.doesNotMatch(todayIn(none), /last words/);
  assert.deepEqual(JSON.parse(cli(["today", "--days"], { home: none }).stdout), [
    { day: "2026-12-18", title: "Friday, December 18" },
  ]);
  assert.match(openedIn(none, "2026-12-18"), /^# Friday, December 18\n\n- Its last words\.\n/);
  // One whose saves fail has the words from before those.
  const stuck = docsHome({ "docs/today/plan.md": "# Today, December 18\n\n- Its first words.\n" });
  assert.equal(historyIn(stuck, "init").status, 0);
  writeFileSync(join(stuck, "docs/today/plan.md"), last);
  writeFileSync(join(stuck, ".local/state/docs-history/config"), "[");
  cli(["today"], { home: stuck });
  assert.match(openedIn(stuck, "2026-12-18"), /last words/);
});

test("the day before is told by its recap, on Today and on its own page", () => {
  const home = docsHome({ "docs/today/plan.md": "# Today, December 18\n\n- What HQ said by noon.\n" });
  cli(["today"], { home });
  assert.doesNotMatch(todayIn(home), /Yesterday/, "none yet");
  const said = cli(
    [
      ...["summary", "--theme", "Checkout became one page", "--happened", "Paying broke once. It works again."],
      ...["--day", "2026-12-18"],
    ],
    { home },
  );
  assert.equal(said.status, 0, said.stderr);
  assert.match(
    todayIn(home),
    /## Yesterday\n\n\*\*Checkout became one page\*\*\n\nPaying broke once\\. It works again\\.\n$/,
  );
  const page = openedIn(home, "2026-12-18");
  assert.match(page, /^# Friday, December 18\n\n\*\*TL;DR\*\*\n\n\*\*Checkout became one page\*\*\n\nPaying broke/);
  assert.doesNotMatch(page, /by noon/, "one text and not two");
});

test("a day whose page was deleted since, or was called only Today, is among the earlier ones", () => {
  const page = "docs/today/plan.md",
    home = docsHome({ [page]: "# Today, December 18\n\n- Its words.\n" });
  assert.equal(historyIn(home, "init").status, 0);
  rmSync(join(home, page));
  historyIn(home, "save");
  writeFileSync(join(home, ".gitconfig"), "[color]\n\tui = always\n");
  assert.deepEqual(
    JSON.parse(cli(["today", "--days"], { home }).stdout).map(({ day }) => day),
    ["2026-12-18"],
  );
  assert.match(openedIn(home, "2026-12-18"), /Its words/);
});

test("a day that comes back, like after a flight west, has its words again and keeps them", () => {
  for (const withHistory of [false, true]) {
    const home = docsHome(),
      day = 24 * 60 * 60_000,
      on = (days, args, input) => {
        ahead += days * day;
        const said = cli(args, { home, input });
        ahead -= days * day;
        assert.equal(said.status, 0, said.stderr);
        return said.stdout;
      };
    if (withHistory) assert.equal(historyIn(home, "init").status, 0);
    on(0, ["today", "-"], "- The words of the day.\n");
    const its = todayIn(home).split("\n")[0];
    on(-1, ["today"]);
    assert.doesNotMatch(todayIn(home), /words of the day/);
    on(0, ["today"]);
    assert.equal(todayIn(home).split("\n")[0], its);
    assert.match(todayIn(home), /words of the day/);
    // What's added now is what the day is known by, not the copy from before.
    on(0, ["today", "-"], "- The later words.\n");
    on(1, ["today"]);
    const [{ day: last }] = JSON.parse(on(1, ["today", "--days"]));
    assert.match(readFileSync(on(1, ["today", "--day", last]).trim(), "utf8"), /The later words/);
  }
});

test("a copy of a day is never written over by another, and one folder that can't be read hides no day", () => {
  const home = docsHome({ "docs/today/plan.md": "# Today, December 18\n\n- The second words.\n" }),
    copies = join(home, ".local/state/today/kept"),
    first = "# Today, December 18\n\n- The first words.\n";
  mkdirSync(copies, { recursive: true });
  writeFileSync(join(copies, "2026-12-18.md"), first);
  cli(["today"], { home });
  assert.match(openedIn(home, "2026-12-18"), /second words/);
  assert.ok(readdirSync(copies).some((name) => readFileSync(join(copies, name), "utf8") === first));

  const odd = docsHome({ "docs/today/plan.md": "# Today, December 18\n\n- Its words.\n" });
  assert.equal(historyIn(odd, "init").status, 0);
  mkdirSync(join(odd, ".local/state/today"), { recursive: true });
  writeFileSync(join(odd, ".local/state/today/kept"), "");
  assert.equal(cli(["today"], { home: odd }).status, 0);
  assert.match(openedIn(odd, "2026-12-18"), /Its words/);
});

test("the day before is kept as it was last, and opens from the history", () => {
  const home = docsHome({ "docs/today/plan.md": "# Today, December 18\n\n- Yesterday's words.\n" }),
    history = (command) =>
      spawnSync(process.execPath, [fileURLToPath(new URL("docs-history.mjs", import.meta.url)), command], {
        encoding: "utf8",
        env: setting(home, {}),
      });
  assert.equal(history("init").status, 0);
  writeFileSync(join(home, "docs/today/plan.md"), "# Today, December 18\n\n- Its last words.\n");
  cli(["today"], { home });
  history("save");
  assert.doesNotMatch(todayIn(home), /last words/);
  const days = cli(["today", "--days"], { home });
  assert.deepEqual(JSON.parse(days.stdout), [{ day: "2026-12-18", title: "Friday, December 18" }]);
  const one = cli(["today", "--day", "2026-12-18"], { home });
  assert.match(readFileSync(one.stdout.trim(), "utf8"), /^# Friday, December 18\n\n- Its last words\.\n/);
  assert.equal(cli(["today", "--day", "2026-12-01"], { home }).status, 1);
});

// A checkout of its own, by its folder's name, and the requests of a home folder as they are now.
function checkout(name) {
  const folder = join(temp(), name);
  mkdirSync(folder);
  spawnSync("git", ["init", "-q", folder]);
  return folder;
}
const asksIn = (home) =>
  asksOf(
    linesIn(
      readdirSync(logIn(home))
        .filter((name) => name.endsWith(".jsonl"))
        .sort()
        .map((name) => readFileSync(join(logIn(home), name), "utf8")),
    ),
  );

test("a request keeps the project of the session that wrote it down, and one said by HQ has the one HQ names", () => {
  const home = temp(),
    shop = checkout("shop"),
    ask = (args, cwd = shop) => cli(["ask", ...args], { home, cwd });
  ask(["Sort the list by date"]);
  ask(["Can oat milk be frozen?", "answered", "Yes, for six months"], temp());
  ask(["Move the hills", "--by", "hills"]);
  ask(["Bigger prices", "--by", "prices", "--project", "SHOP"]);
  assert.deepEqual(
    asksIn(home).map(({ project }) => project),
    ["shop", undefined, undefined, "shop"],
  );
  assert.match(cli(["ask"], { home }).stdout, /Sort the list by date \| in shop/);
});

test("a new request HQ notes down that says no project tells how to give it one", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home, cwd: checkout("shop") });
  const said = ask("Move the hills", "--by", "hq");
  assert.equal(said.stdout, "1\n", "what reads its number still does");
  assert.match(said.stderr, /^activity: ask 1 is in Everyday, .*activity ask 1 --project <repo>\n$/);
  cli(["add", "shipped", "Totals add up", "--by", "totals"], { home });
  for (const more of [
    ["--by", "hq", "--project", "dotfiles"],
    ["--by", "hq", "--project", "everyday"],
    ["--by", "hq", "--on", "home"],
    [], // A session's own is of the repo it's in.
  ])
    assert.equal(ask(`Sort it ${more.join(" ")}`, ...more).stderr, "", more.join(" "));
  assert.equal(ask("1", "working", "--by", "hq").stderr, "", "only as it's new");
});

test("a new request for a worker that runs but closed nothing yet isn't said to be in Everyday, as the sidebar has it", async () => {
  const { loadMod } = await import("../herdr-app/test/fake-host.mjs"),
    { projectsIn } = await loadMod("tc-side/projects.js"),
    shop = checkout("shop"),
    worker = (more) => ({
      address: "t2",
      state: "live",
      name: "Hills",
      cwd: shop,
      program: { agent: "claude" },
      ...more,
    }),
    // What the command says, with `runs` in Herdr and `told` in what the sidebar shares.
    says = (runs, told, by = "hills") => {
      const { home, env } = inHerdr({ terminals: runs });
      if (told) {
        mkdirSync(join(home, ".config/herdr-app"), { recursive: true });
        writeFileSync(join(home, ".config/herdr-app/shared.json"), JSON.stringify({ "tc.projects": told }));
      }
      return cli(["ask", "Move the hills", "--by", by], { home, env, cwd: home }).stderr;
    },
    sidebar = (more) =>
      projectsIn({
        agents: [{ address: "t2", name: "Hills", folder: shop, isHq: false }],
        folders: { [shop]: { main: shop, checkout: shop } },
        entries: [],
        spaces: [],
        panes: [],
        ...more,
      });
  assert.equal(sidebar().names.hills, "shop");
  assert.equal(says([worker()]), "", "also before the sidebar has looked");
  const cloud = sidebar({ agents: [], clouds: [{ name: "Hills", repo: { repo: "shop" } }] });
  assert.equal(says([], cloud), "", "one in the cloud runs in no terminal here");
  const its = inHerdr({ terminals: [worker()] }),
    ask = (...args) => cli(["ask", ...args], { ...its, cwd: its.home });
  cli(["add", "read", "A doc"], its);
  append({ id: "b", kind: "shipped", title: "A feed", by: "rss", repo: "blog" }, Date.now(), logIn(its.home));
  ask("Move the hills", "--by", "hills", "--link", "https://github.com/me/blog/pull/1");
  ask("1", "--link", "https://a.test");
  assert.equal(asksIn(its.home)[0].project, undefined, "nor does the link that went say it over the worker");
  ask("1", "live", "They move", "--link", "https://github.com/me/blog/pull/1");
  ask("1", "--link", "https://a.test");
  assert.equal(asksIn(its.home)[0].project, "shop", "once it's done the worker goes, so it has that itself");

  const isIn = /is in Everyday/;
  assert.match(says([]), isIn);
  assert.match(says([worker()], sidebar(), "constructor"), isIn);
  assert.match(says([worker({ state: "exited" })]), isIn);
  assert.match(says([worker({ cwd: temp() })]), isIn, "its folder is in no repo");
  assert.match(says([worker({ name: "hq" })], null, "hq"), isIn, "HQ is over all of them");
});

test("one word puts a request in another lane, and that's no news of it", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home, cwd: checkout("shop") });
  ask("Make the drive work in the car", "done", "It's FAT32 now");
  const [was] = asksIn(home);
  assert.equal(ask("1", "--project", "everyday").status, 0);
  const [now] = asksIn(home);
  assert.deepEqual([now.project, now.at, now.stands, now.more], ["Everyday", was.at, "done", was.more]);
  ask("1", "live", "--project", "setup");
  assert.equal(asksIn(home)[0].project, "Setup");
});

test("a picture comes beside the links a request has, in the place of the one before it", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    links = () => asksIn(home)[0].links,
    to = (n) => `https://github.com/me/shop/pull/${n}`,
    [before, after, doc] = ["before.png", "after.PNG", "plan.md"].map((name) => {
      writeFileSync(join(home, name), "");
      return join(home, name).replaceAll("\\", "/");
    });
  ask("Sort the list", "working", "--link", to(1), "--link", doc);
  assert.equal(ask("1", "live", "It sorts by date", "--link", before).status, 0);
  assert.deepEqual(links(), [to(1), doc, before]);
  ask("1", "--link", after);
  assert.deepEqual(links(), [to(1), doc, after], "they don't pile up");

  ask("1", "--link", to(2), "--link", after);
  assert.deepEqual(links(), [to(2), after], "with any other link named, those named are all it has");
  ask("1", "--link", "none", "--link", before);
  assert.deepEqual(links(), [before]);
  ask("1", "--link", "none");
  assert.deepEqual(links(), []);

  ask("1", ...[1, 2, 3, 4].flatMap((n) => ["--link", to(n)]));
  const full = ask("1", "live", "--link", after);
  assert.equal(full.status, 64);
  assert.match(full.stderr, /4 links are the most.*ask 1 keeps 4 beside a picture/);
  assert.equal(links().length, 4);
});

test("a request with a picture that waits on a question hears its answer, though it linked to another doc before", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home });
  for (const name of ["plan.md", "picks.md", "a.png"]) writeFileSync(join(home, name), "");
  ask("Pick a font", "working", "--by", "hq", "--link", join(home, "plan.md"));
  assert.equal(ask("1", "needs-you", "Pick one", "--question", "41", "--link", join(home, "a.png")).status, 0);
  const answers = [{ id: "41", at: Date.now() + 1000, doc: join(home, "picks.md"), by: "nav", onBoard: true }];
  assert.equal(heardIn(asksIn(home), answers)[0].stands, "working");
});

test("a request whose project was known only by its links keeps it when they change", () => {
  const project = (was, now, { by = "hq", on = [] } = {}) => {
    const home = temp(),
      ask = (...args) => cli(["ask", ...args], { home, cwd: home });
    writeFileSync(join(home, "plan.md"), "");
    cli(["add", "shipped", "Totals add up", "--by", "totals"], { home });
    append({ id: "s", kind: "shipped", title: "Prices", by: "prices", repo: "Shop" }, Date.now(), logIn(home));
    append({ id: "b", kind: "shipped", title: "A feed", by: "rss", repo: "blog" }, Date.now(), logIn(home));
    ask("Sort the list", "working", "--by", by, ...on, "--link", was);
    assert.equal(ask("1", ...now.flatMap((link) => ["--link", link.replace("~", home)])).status, 0);
    return asksIn(home)[0].project;
  };
  const shop = "https://github.com/me/shop/pull/1",
    blog = "https://github.com/me/blog/pull/1";
  assert.equal(project(shop, ["~/plan.md"]), "Shop", "as the log has its name");
  assert.equal(project(shop, [shop, blog]), "Shop", "links to two say nothing");
  assert.equal(project(shop, [blog]), undefined, "the new link says it");
  assert.equal(project(shop, ["none"]), undefined, "a wrong one says nothing");
  assert.equal(project(shop, ["none", "~/plan.md"]), undefined, "nor beside the right ones");
  assert.equal(project("https://github.com/them/their-app/pull/1", ["~/plan.md"]), undefined, "it's nobody's here");
  assert.equal(project(shop, ["~/plan.md"], { by: "rss" }), undefined, "its session says it");
  assert.equal(project(shop, ["~/plan.md"], { on: ["--project", "everyday"] }), "Everyday");
});

test("a project nobody has heard of is refused with those there are, and the folder of a new one is taken", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home, cwd: temp() });
  ask("Sort the list", "--project", checkout("shop"));
  assert.equal(asksIn(home)[0].project, "shop");
  const wrong = ask("Sort it again", "--project", "shpo");
  assert.equal(wrong.status, 64);
  assert.match(wrong.stderr, /"shpo".*shop.*Setup, Projects, Work or Everyday/);
  assert.equal(asksIn(home).length, 1);
});

test("a request that's over keeps the project its session worked in, once the log no longer has that session", () => {
  const home = temp(),
    shop = checkout("shop"),
    ask = (...args) => cli(["ask", ...args], { home, cwd: temp() });
  ask("Sort the list", "working", "--by", "sorting");
  assert.equal(asksIn(home)[0].project, undefined, "another session can still take it");
  cli(["close"], {
    home,
    cwd: shop,
    env: tempIn(home),
    input: JSON.stringify({
      session_id: "s1",
      cwd: shop,
      name: "sorting",
      last_assistant_message: "The list sorts by date.\n\nChecks: the tests ran.",
    }),
  });
  ask("1", "live", "It sorts by date");
  assert.equal(asksIn(home)[0].project, "shop");
});

test("a project goes to another lane with one word, in a file of this computer's own", () => {
  const home = temp(),
    lane = (...args) => cli(["lane", ...args], { home }),
    file = join(logIn(home), "lanes.json");
  cli(["ask", "Sort the list", "--project", checkout("shop")], { home });
  assert.equal(lane().stdout, "Setup     dotfiles\nProjects  shop\nWork\nEveryday\n");
  assert.equal(lane("Shop", "work").stdout, "shop is in Work now\n");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { Work: ["shop"] });
  assert.match(lane().stdout, /^Work {6}shop$/m);
  assert.equal(lane("shop", "wrok").status, 64);
  assert.equal(lane("shpo", "work").status, 64);
  writeFileSync(file, "{ oops");
  const broken = lane("shop", "setup");
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /lanes\.json can't be read/);
  assert.equal(readFileSync(file, "utf8"), "{ oops", "what's in it isn't written over");
  for (const odd of ['{ "Work": ["shop"], "Work": ["b"] }', Buffer.from('{ "Work": ["caf\xe9"] }', "latin1")]) {
    writeFileSync(file, odd);
    assert.match(lane("shop", "setup").stderr, /stays as it is/);
    assert.deepEqual(readFileSync(file), Buffer.from(odd), "nor what a reading of it would drop");
  }
  writeFileSync(file, '\ufeff{ "Work": ["billing"] }');
  assert.equal(lane("shop", "work").status, 0, "Windows PowerShell saves a file with a mark at its start");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { Work: ["billing", "shop"] });
  writeFileSync(file, '{\n  "Client": ["a \\"b\\" c", 3],\n  "Work": [ "café" ]\n}\n');
  assert.equal(lane("shop", "work").status, 0);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { Client: ['a "b" c', 3], Work: ["café", "shop"] });
});

test("a lane move waits for a reader and reports the last refusal if the file stays busy", (t) => {
  const home = temp(),
    file = join(logIn(home), "lanes.json"),
    lane = (to) => cli(["lane", "shop", to], { home }),
    rename = fs.renameSync;
  cli(["ask", "Sort the list", "--project", checkout("shop")], { home });
  assert.equal(lane("setup").status, 0);
  const refuses = ["EPERM", "EACCES"];
  let busy = false,
    attempts = 0;
  t.mock.method(fs, "renameSync", (from, to) => {
    if (to !== file) return rename(from, to);
    const code = busy ? "EBUSY" : refuses.shift();
    if (code) throw Object.assign(new Error(`refused ${++attempts}: ${code}`), { code });
    return rename(from, to);
  });
  const moved = lane("work");
  assert.equal(moved.status, 0, moved.stderr);
  assert.equal(attempts, 2);
  const saved = readFileSync(file, "utf8");
  assert.deepEqual(JSON.parse(saved).Work, ["shop"]);
  busy = true;
  attempts = 0;
  const failed = lane("setup");
  assert.equal(failed.status, 1);
  assert.ok(attempts > 1);
  assert.equal(failed.stderr.trim(), `activity: refused ${attempts}: EBUSY`);
  assert.equal(readFileSync(file, "utf8"), saved);
});

test("projects moved at the same moment are all moved", async () => {
  const home = temp(),
    many = ["a", "b", "c", "d", "e"].map((one) => `repo-${one}`);
  for (const name of many) {
    const ask = cli(["ask", `Sort ${name}`, "--project", checkout(name)], { home });
    assert.equal(ask.status, 0, ask.stderr);
  }
  const moves = await Promise.all(
    many.map(
      (name) =>
        new Promise((done, reject) => {
          const child = spawn(process.execPath, [SCRIPT, "lane", name, "work"], { env: setting(home) });
          let stderr = "";
          child.stderr.setEncoding("utf8").on("data", (s) => (stderr += s));
          child.on("error", reject);
          child.on("close", (code, signal) => done({ name, code, signal, stderr }));
        }),
    ),
  );
  assert.deepEqual(
    moves.filter(({ code }) => code !== 0),
    [],
  );
  assert.deepEqual(JSON.parse(readFileSync(join(logIn(home), "lanes.json"), "utf8")).Work.sort(), many);
});
