import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs, { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { append, entriesOn, leaves, storyIn } from "./activity.mjs";
import {
  KEEP_DAYS,
  asksOf,
  dayIn,
  dayOf,
  entriesIn,
  firstDay,
  linesIn,
  pushesIn,
  summariesOf,
} from "../herdr-app/shared/activity.js";
import { clock } from "../herdr-app/shared/format.js";
import {
  SCRIPT,
  temp,
  at,
  line,
  only,
  realNow,
  time,
  logIn,
  program,
  cli,
  inHerdr,
  iso,
  closed,
  push,
  told,
  DONE,
  ended,
  written,
  project,
} from "./activity.fixture.mjs";
import { PATIENCE } from "../herdr-app/test/patience.mjs";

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
  const timer = setTimeout(() => timeout.reject(new Error("the watcher missed the control write")), PATIENCE);
  let again;
  try {
    // A Mac starts watching a moment after fs.watch returns and never reports an earlier write, so repeat this one until it's seen.
    // It can also still report creation of the watched directory. Drain setup before measuring the reads.
    writeFileSync(join(log, "start"), "");
    again = setInterval(() => writeFileSync(join(log, "start"), ""), 100);
    await Promise.race([start.promise, timeout.promise]);
    clearInterval(again);
    seen.length = 0;
    for (const args of [["ask"], ["ask", "list"], ["idea"], ["ask", "order"]])
      assert.equal(cli(args, { home }).status, 0);
    writeFileSync(join(log, "end"), "");
    await Promise.race([end.promise, timeout.promise]);
    assert.deepEqual(seen, []);
  } finally {
    clearTimeout(timer);
    clearInterval(again);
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
  const old = time.ahead;
  try {
    offer("skip", offer("Sweep", "Dust").stdout.trim());
    offer("Sort", "One trip");
    time.ahead += 7 * day;
    assert.doesNotMatch(offer().stdout, /Sort/);
    assert.equal(offer("Sort", "One trip").status, 0);
    time.ahead += KEEP_DAYS * day;
    assert.equal(cli(["ask", "Move the cart", "next"], { home }).status, 0);
    assert.match(offer("Sweep", "Dust").stderr, /--changed/);
  } finally {
    time.ahead = old;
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
    old = time.ahead;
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
    time.ahead += 86_400_000;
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
    time.ahead = old;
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
    written: { title: "A better title", more: "The story", isPull: false },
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

test("a future event cannot age out today's history or reports", () => {
  const dir = temp(),
    now = Date.now(),
    day = dayOf(now);
  mkdirSync(join(dir, "reports"));
  writeFileSync(join(dir, `${day}.jsonl`), "today");
  writeFileSync(join(dir, "reports", `${day}-a.md`), "report");
  append({ id: "late", title: "From the future" }, now + 100 * 864e5, dir);
  assert.ok(readFileSync(join(dir, `${day}.jsonl`), "utf8").includes("today"));
  assert.equal(readFileSync(join(dir, "reports", `${day}-a.md`), "utf8"), "report");
});

test("future pushes and merges leave today's close and its report intact", () => {
  const { home, folder, env, close, first, merge } = project();
  close(DONE);
  const log = logIn(home),
    before = written(log),
    future = Date.now() + 100 * 864e5;
  for (const result of [
    cli(["pushed", "passed", "--commit", first, "--branch", "main", "--at", String(future)], {
      home,
      env,
      cwd: folder,
    }),
    merge("main", 1, future),
  ])
    assert.notEqual(result.status, 0);
  assert.deepEqual(written(log), before);
  assert.equal(readFileSync(join(log, "reports", before[0].report), "utf8"), DONE);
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
    noon = time.ahead;
  time.ahead = at(20, 8) - realNow();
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
  time.ahead = noon;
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
  const noon = time.ahead;
  time.ahead = at(20, 3) - realNow(); // Still that night.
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
  time.ahead = noon;
});

test("a recap of a day the page reads no more is told of in today's file too", () => {
  const { home, log } = cli(["add", "shipped", "Totals add up"]),
    noon = time.ahead,
    recap = (day) => cli(["summary", "--day", day, "--theme", "Totals were off"], { home }),
    told = () => linesIn([readFileSync(join(log, "2026-12-29.jsonl"), "utf8")]).filter(({ summary }) => summary);
  time.ahead = at(27, 8) - realNow();
  cli(["add", "shipped", "The menu closes"], { home });
  time.ahead = at(29, 8) - realNow();
  cli(["add", "shipped", "The bar is calm"], { home });
  recap("2026-12-27");
  assert.equal(told().length, 0);
  recap("2026-12-19");
  assert.deepEqual(
    told().map(({ day }) => day),
    ["2026-12-19"],
  );
  assert.match(readFileSync(join(log, "2026-12-19.jsonl"), "utf8"), /Totals were off/);
  time.ahead = noon;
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
  assert.deepEqual([second.id, second.title], [first.id, "It's live"]);
  assert.notEqual(second.report, first.report);
  assert.equal(readFileSync(join(log, "reports", first.report), "utf8"), DONE);
  assert.notEqual(other.id, first.id);
  assert.equal(readdirSync(join(log, "reports")).length, 3);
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

test("a new ask is told of the earlier one that says it in other words, and of none that shares only common words", () => {
  const { home } = cli(["ask", "Keep the confetti after a big pile is cleared"]);
  const add = (words) => cli(["ask", words], { home });
  for (const thing of ["sidebar", "docs", "inbox", "tabs", "search", "home", "cards", "files", "changes", "timeline"])
    add(`Make the ${thing} page load quickly`);
  cli(["ask", "1", "live"], { home });
  const again = add("Should confetti come each time I clear a pile?");
  assert.match(again.stderr, /ask 1 \(live\): Keep the confetti after a big pile is cleared/);
  assert.equal(again.stdout, "12\n", "stdout stays the new ask's number");
  assert.equal(add("Can the page make less noise when I load it?").stderr, "");
});
