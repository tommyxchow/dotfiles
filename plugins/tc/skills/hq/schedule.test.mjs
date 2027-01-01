// The command that keeps HQ's schedule, and what it starts. The list itself is tested in herdr-app/shared/schedule.test.mjs.
// Run: node --test plugins/tc/skills/hq/schedule.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";

const SCRIPT = fileURLToPath(new URL("schedule.mjs", import.meta.url)),
  home = tempFolder("schedule-"),
  state = join(home, ".local/state/hq"),
  FILE = join(state, "schedule.json"),
  ROADMAP = join(home, "docs/roadmap/plan.md"),
  // The script reads its folders as it loads, so this one is there first.
  was = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, HC_TERMINAL_ID: process.env.HC_TERMINAL_ID },
  env = { ...process.env, HOME: home, USERPROFILE: home, HC_TERMINAL_ID: "", PATH: process.env.PATH };
Object.assign(process.env, { HOME: home, USERPROFILE: home });
const { asked, listing, run, startArgs, timeIn } = await import("./schedule.mjs");
after(() => {
  for (const [name, value] of Object.entries(was))
    value === undefined ? delete process.env[name] : (process.env[name] = value);
});

before(() => {
  mkdirSync(join(state, "notes"), { recursive: true });
  mkdirSync(join(home, "docs/roadmap"), { recursive: true });
  writeFileSync(join(state, "notes/a.md"), "Do it.\n");
});
beforeEach(() => {
  writeFileSync(FILE, '{"lines":[],"done":[]}');
  writeFileSync(ROADMAP, "# Roadmap\n\n<!-- schedule work -->\n<!-- schedule end -->\n");
});
const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: "utf8" }),
  kept = () => JSON.parse(readFileSync(FILE, "utf8")),
  put = (...lines) => writeFileSync(FILE, JSON.stringify({ lines, done: [] })),
  start = { brief: "a.md", effort: "medium", model: "opus", options: ["--no-screen", "--repo", "/x"] },
  work = (name, fields) => ({ name, says: `Do ${name}`, part: "today", start, ...fields });

test("a line that's added, moved and done is right in the file, on the Roadmap and on Today", () => {
  const add = cli(
    "add",
    "pins",
    "Tabs can be pinned",
    "--waits-job",
    "nav",
    "the menu",
    "--start",
    "a.md",
    "medium",
    "opus",
    "--",
    "--screen",
    "--repo",
    "/x",
  );
  assert.equal(add.status, 0, add.stderr);
  assert.deepEqual(kept().lines[0].start.options, ["--screen", "--repo", resolve("/x").replaceAll("\\", "/")]);
  assert.match(readFileSync(ROADMAP, "utf8"), /\*\*Rest of today\*\*\n\n1\. Tabs can be pinned\. \*After the menu\*/);
  assert.match(readFileSync(join(home, "docs/today/plan.md"), "utf8"), /## Rest of today\n\n- Tabs can be pinned/);
  assert.equal(cli("change", "pins", "--tonight", "--free", "--why", "The menu took longer").status, 0);
  assert.match(readFileSync(ROADMAP, "utf8"), /\*\*Tonight\*\*\n\n1\. Tabs can be pinned\. \*The menu took longer\*/);
  assert.equal(cli("done", "pins").status, 0);
  assert.deepEqual([kept().lines.length, kept().done[0].name], [0, "pins"]);
  assert.doesNotMatch(readFileSync(join(home, "docs/today/plan.md"), "utf8"), /Tabs can be pinned/);
});

test("what can't start later is refused as it's typed, and changes nothing", () => {
  const flags = ["--start", "a.md", "medium", "opus", "--", "--screen", "--repo", "/x"];
  for (const [args, says] of [
    [["add", "Pins", "Words"], /lowercase/],
    [["add", "pins", "Words", ...flags.with(1, "gone.md")], /no brief gone\.md/],
    [["add", "pins", "Words", ...flags.slice(0, 5), "--repo", "/x"], /--screen or --no-screen/],
    [["add", "pins", "Words", ...flags.slice(0, 6)], /where it works/],
    [["add", "pins", "Words", ...flags, "--size", "large"], /--size/],
    [["add", "pins", "Words", ...flags, "--guess", "30-10"], /--guess/],
    [["add", "nav-2", "Words", ...flags], /number at the end/],
    [["add", "test-nav", "Words", ...flags], /what changes/],
    [["add", "one-two-three-four-five", "Words", ...flags], /four words/],
    [["add", "pins", "Words", "--at", "5pm", "--tonight"], /no place in the order/],
    [["add", "pins", "Words", "--at", "17:00"], /isn't a time/],
    [["done", "pins"], /no line named pins/],
  ]) {
    const { status, stderr } = cli(...args);
    assert.notEqual(status, 0);
    assert.match(stderr, says);
  }
  assert.deepEqual(kept().lines, []);
  assert.equal(cli("done", "pins", "--if-there").status, 0, "most workers have no line");
  // A changed line is held to what a new one is.
  put(work("nav"), { name: "mac", says: "Checks run", at: 1, cron: "3f2a" });
  const was = readFileSync(FILE, "utf8");
  for (const args of [
    ["change", "nav", "--says", ""],
    ["change", "nav", "--own"],
    ["change", "nav", "--waits-job", ""],
    ["change", "mac", "--tonight"],
    ["change", "mac", "--waits-you"],
    ["add", "blank", "   "],
  ])
    assert.notEqual(cli(...args).status, 0, args.join(" "));
  assert.equal(readFileSync(FILE, "utf8"), was);
  writeFileSync(FILE, '{"lines":[');
  assert.match(cli("add", "pins", "Words").stderr, /can't be read as a list/);
  assert.equal(readFileSync(FILE, "utf8"), '{"lines":[');
});

test("a line says by itself that it runs alone, and HQ hears when that keeps the rest waiting", () => {
  assert.equal(cli("add", "pages", "The panel gets its name", "--alone").status, 0);
  assert.equal(kept().lines[0].alone, true);
  put(...kept().lines, work("menu", { start: { ...start, options: ["--screen", "--repo", "/x"] } }));
  const now = new Date(2026, 11, 31, 15, 20).getTime(),
    told = () => listing(kept(), { now, running: { live: new Set() }, away: false });
  assert.match(
    told(),
    /1\. pages: The panel gets its name \(by hand; alone\)[\s\S]*Start pages by hand: it runs alone.*\nNothing can start by itself now\./,
  );
  assert.equal(cli("change", "pages", "--not-alone").status, 0);
  assert.equal("alone" in kept().lines[0], false);
  assert.match(told(), /Starts next: menu/);
  assert.equal(cli("add", "rent", "The rent is due", "--at", "5pm", "--alone").status, 2);
});

test("one flag lets a line go ahead, and another takes that back", () => {
  put(work("nav"));
  assert.equal(cli("add", "fix", "The list opens again", "--ahead").status, 0);
  assert.equal(kept().lines[1].ahead, true);
  const told = () =>
    listing(kept(), { now: new Date(2026, 11, 31, 15, 20).getTime(), running: { live: new Set() }, away: false });
  assert.match(told(), /2\. fix: The list opens again \(by hand; goes ahead\)/);
  assert.equal(cli("change", "fix", "--not-ahead").status, 0);
  assert.equal("ahead" in kept().lines[1], false);
  assert.equal(cli("add", "rent", "The rent is due", "--at", "5pm", "--ahead").status, 2);
});

test("HQ can say where a job works that it starts itself, so it holds back only what's on those screens", () => {
  assert.equal(cli("add", "house", "The house in 3D", "--works-in", home).status, 0);
  assert.equal(kept().lines[0].main, home.replaceAll("\\", "/"));
  assert.equal(cli("change", "house", "--works-in", "nothing").status, 0);
  assert.equal(kept().lines[0].main, "", "on no screens");
  assert.notEqual(cli("change", "house", "--works-in", join(home, "nowhere")).status, 0);
  assert.notEqual(cli("add", "rent", "The rent is due", "--at", "5pm", "--works-in", home).status, 0);
});

test("a worktree counts as the repo it's from", () => {
  const repo = join(home, "shop"),
    tree = join(home, "trees/shop-nav"),
    git = (...args) =>
      execFileSync("git", ["-C", repo, "-c", "user.name=a", "-c", "user.email=a@example.com", ...args]);
  mkdirSync(repo, { recursive: true });
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "a");
  git("worktree", "add", "-q", tree);
  const add = (name, ...where) =>
    assert.equal(
      cli("add", name, `Do ${name}`, "--start", "a.md", "medium", "opus", "--", "--screen", ...where).status,
      0,
    );
  add("nav", "--repo", tree);
  add("menu", "--repo", repo);
  add("tax", "--in", tree);
  cli("change", "nav", "--alone");
  cli("started", "nav");
  assert.equal(new Set(kept().lines.map(({ start }) => start.main)).size, 1);
  assert.match(
    listing(kept(), { now: Date.now(), running: { live: new Set(["nav"]) }, away: true }),
    /Nothing can start by itself now/,
  );
});

test("what only HQ has to know of is told nowhere else", () => {
  const told = () => {
    const pages = [join(home, "docs/today/plan.md"), ROADMAP].map((file) => readFileSync(file, "utf8"));
    for (const text of pages) {
      assert.match(text, /The notes are sorted/);
      assert.doesNotMatch(text, /PRIVATE|secret-gift/);
    }
    return pages;
  };
  for (const end of ["done", "drop"]) {
    cli("add", "secret-gift", "PRIVATE REMINDER", "--at", "11:59pm", "--own");
    assert.equal(cli("add", "notes", "The notes are sorted", "--tonight", "--waits-job", "secret-gift").status, 0);
    for (const text of told()) assert.match(text, /After something else/);
    assert.match(cli().stdout, /notes: .*After “PRIVATE REMINDER”/, "HQ's own list still says what");
    cli(end, "secret-gift");
    told(); // Also once it's over, while what waited for it hasn't begun.
    cli("drop", "notes");
  }
});

test("commands at the same time all count", async () => {
  put(...["a", "b", "c", "d"].map((name) => work(name, { started: 1 })));
  const all = ["a", "b", "c", "d"].map((name) =>
    spawn(process.execPath, [SCRIPT, "done", name, "--if-there"], { env }),
  );
  assert.deepEqual(
    (await Promise.all(all.map((one) => once(one, "exit")))).map(([code]) => code),
    [0, 0, 0, 0],
  );
  assert.deepEqual([kept().lines.length, kept().done.length], [0, 4]);
  assert.match(readFileSync(ROADMAP, "utf8"), /Nothing is waiting to start/, "the last one's list is what stays");
});

test("a worker that ends takes only the line it began", () => {
  // A follow-up under the same name still has to start, and an appointment is nobody's work.
  for (const line of [work("nav"), { name: "nav", says: "Look at it", at: 1, cron: "3f2a" }]) {
    put(line);
    assert.equal(cli("done", "nav", "--if-there").status, 0);
    assert.deepEqual(kept().lines, [line]);
  }
  assert.equal(cli("started", "nav", "--if-there").status, 0);
  assert.equal(kept().lines[0].started, undefined);
});

test("a line that has begun stays so wherever it's moved, until it's told to start again", () => {
  put(work("nav", { started: 5 }), work("menu"));
  cli("change", "nav", "--tonight", "--why", "Later");
  assert.deepEqual([kept().lines[1].name, kept().lines[1].started], ["nav", 5]);
  cli("change", "nav", "--again");
  assert.equal(kept().lines[1].started, undefined);
});

test("a session starts with what its line has, from any folder", () => {
  const { fields } = asked(
    ["--start", "a.md", "high", "maker/model-x", "--", "--no-screen", "--repo", ".", "--opencode", "maker/model-x"],
    0,
  );
  assert.equal(fields.start.options[2], process.cwd().replaceAll("\\", "/"));
  const args = startArgs({ name: "nav", says: "Words; $(no)", start: fields.start });
  assert.ok(!args.includes("--model"), "an OpenCode worker takes none");
  assert.deepEqual(args.slice(-4), ["nav", fields.start.brief, "high", "Words; $(no)"]);
  assert.deepEqual(startArgs(work("nav")).slice(1, 3), ["--model", "opus"]);
});

test("times are the next there is, in words or with a day", () => {
  const now = new Date(2026, 11, 31, 15, 20).getTime(),
    is = (words, ...date) => assert.equal(timeIn(words, now), new Date(...date).getTime(), words);
  is("5pm", 2026, 11, 31, 17);
  is("1:18am", 2027, 0, 1, 1, 18);
  is("12am", 2027, 0, 1, 0);
  is("tomorrow 12:30pm", 2027, 0, 1, 12, 30);
  is("2027-01-23 11:07am", 2027, 0, 23, 11, 7);
  assert.equal(asked(["--waits-you", "--tonight"], now).fields.part, "tonight");
});

// Runs with sessions of its own: `turns` are what each look finds, and `starts` how each start ends.
async function runs({ turns = [], codes = [], between = () => {} }) {
  const started = [];
  let looks = 0;
  const code = await run({
    running: async () => turns[Math.min(looks++, turns.length - 1)] ?? { live: new Set(), busy: 0 },
    start: ({ name }) => (started.push(name), { code: codes.shift() ?? 0, said: "t9" }),
    rest: async () => {
      assert.ok(looks < 50, "it goes on for ever");
      between(looks, started);
    },
    toToday: async () => {},
  });
  return { code, started };
}
test("work starts in its order, once each, and again only when there was no room", async () => {
  mkdirSync(state, { recursive: true });
  put(
    work("place", { waits: { on: "you" } }),
    work("nav"),
    work("pins", { waits: { on: "job", job: "nav" } }),
    work("tax", { part: "later" }),
  );
  const nobody = { live: new Set(), busy: 0 },
    its = await runs({
      turns: [null, { live: new Set(), busy: 7 }, nobody, nobody, { live: new Set(["nav"]), busy: 1 }, nobody],
      codes: [3, 0, 0],
      between: (looks, started) => {
        if (looks < 7 || started.length > 2) return;
        assert.ok(kept().lines.find(({ name }) => name === "nav").started, "it's under way until its session is ended");
        cli("done", "nav", "--if-there");
      },
    });
  assert.deepEqual(its, { code: 0, started: ["nav", "nav", "pins"] });
  assert.deepEqual(
    kept().lines.map(({ name, started }) => [name, Boolean(started)]),
    [
      ["place", false],
      ["pins", true],
      ["tax", false],
    ],
  );
});
test("four at once is full, but for what goes ahead, which waits only for room", async () => {
  put(work("nav"), work("fix", { ahead: true }));
  const full = { live: new Set(), busy: 4 },
    its = await runs({
      turns: [full, full, full, full, { live: new Set(), busy: 3 }],
      codes: [3, 0, 0],
      between: (looks, started) => looks === 4 && assert.deepEqual(started, ["fix", "fix"]),
    });
  assert.deepEqual(its, { code: 0, started: ["fix", "fix", "nav"] });
});
test("a start goes through start-worker.sh, which refuses this one", async () => {
  put(work("nav", { start: { ...start, brief: join(state, "notes/gone.md") } }));
  const said = [],
    was = console.log;
  console.log = (line) => said.push(line);
  try {
    assert.equal(await run({ running: async () => ({ live: new Set(), busy: 0 }), toToday: async () => {} }), 1);
  } finally {
    console.log = was;
  }
  assert.match(said.join("\n"), /nav exit 1: .*gone\.md is empty or can't be read/);
  assert.equal(kept().lines[0].started, undefined);
});
test("nothing starts while new work is held back for a limit", async () => {
  put(work("nav"));
  const holding = join(state, "holding");
  writeFileSync(holding, "until 3:40pm");
  const its = await runs({
    between: (looks, started) => {
      assert.deepEqual(started, []);
      if (looks === 3) rmSync(holding);
    },
  });
  assert.deepEqual(its, { code: 0, started: ["nav"] });
});
test("a start that fails stops the queue with its line still there", async () => {
  put(work("nav"), work("menu"));
  assert.deepEqual(await runs({ codes: [4] }), { code: 4, started: ["nav"] });
  assert.equal(kept().lines[0].started, undefined);
});

test("HQ sees what nobody has and what is past its time", () => {
  const now = new Date(2026, 11, 31, 15, 20).getTime(),
    lines = [
      work("nav", { started: now - 60_000 }),
      work("pins", { waits: { on: "job", job: "nav" } }),
      { name: "mac", says: "The Mac checks run", at: now - 1, cron: "3f2a", note: "all four on one commit" },
    ],
    says = listing({ lines, done: [] }, { now, away: false, running: { live: new Set(), busy: 0 } });
  assert.match(says, /nav: Do nav, since 3:19pm\. NO SESSION HAS IT/);
  assert.match(says, /1\. pins: Do pins \(After “Do nav”\)/);
  assert.match(says, /mac, The Mac checks run \(PAST: done, or a new time\?; cron 3f2a; all four on one commit\)/);
  assert.match(says, /Nothing can start by itself now/);
  assert.ok(execFileSync(process.execPath, [SCRIPT], { env, encoding: "utf8" }).includes("Nothing is planned."));
});
