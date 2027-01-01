// Tests for today.mjs. Run: node --test bin/today.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs, { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  UNWRITTEN,
  alone,
  keepNight,
  daysKept,
  filled,
  isWritten,
  pageDay,
  dayFrom,
  theDay,
  withWords,
  writeDay,
  wroteIn,
} from "./today.mjs";
import { AWAY, awayEdition, linesUnder, withFront } from "../herdr-app/shared/today-front.js";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const at = (day, hour, minute = 0, month = 11) => new Date(2026, month, day, hour, minute).getTime();
const NOON = at(25, 12);
const NOTHING = { waits: [], working: [] };
const things = (n, name = "Thing") => Array.from({ length: n }, (_, i) => ({ title: `${name} ${i + 1}` }));
const dayOfThings = (n, name) => ({ groups: [{ name: "Shop", lines: things(n, name) }] });
const headings = (text) => [...text.matchAll(/^## (.+)$/gm)].map(([, name]) => name);
const WORDS = `**TL;DR**

- The shop exports every invoice now.
- Two questions wait.

## Better now

- Send yourself a receipt.

## What I'd do tomorrow

- Turn on the new tax rules.
`;

test("a While you were away part leads the day through rewrites, until cleared", () => {
  const page = withWords(filled("", NOTHING, NOON), WORDS),
    away = "## While you were away",
    next = withWords(page, `${away}\n\n- Tax is ready.`);
  assert.equal(headings(filled(next, NOTHING, NOON))[0], "While you were away");
  assert.equal(withWords(next, away), page);
});

test("only unread overnight news stays beyond the morning it was written for", () => {
  const night = at(26, 2), // Still the 25th's page.
    gave = "## While you were away\n\n- Tax is ready.\n\n## For you\n\n- End it with “right?”.\n",
    old = withWords(withWords(filled("", NOTHING, NOON), WORDS), gave),
    was = withFront(old, { stories: [], went: [], wrote: wroteIn(old, "", night) }),
    // The page as the log has it written again, which is no new writing of theirs.
    next = (page, now) =>
      headings(keepNight(filled("", NOTHING, now), page, { now, saved: now - 60_000 })).filter((name) =>
        /away|For you/.test(name),
      );
  assert.deepEqual(wroteIn(was, was, NOON), { "While you were away": night, "For you": night }, "kept as it was");
  const both = ["While you were away", "For you"];
  assert.deepEqual(next(was, at(26, 5, 1)), both);
  assert.deepEqual(next(was, at(26, 9)), both);
  assert.deepEqual(next(was, at(27, 5, 1)), [both[0]], "the tip expires, the unread news stays");
  const late = withFront(old, { stories: [], went: [], wrote: wroteIn(old, "", at(25, 23, 2)) });
  assert.deepEqual(next(late, at(26, 5, 5)), both, "whatever is logged after it, since that can be late");
  const noon = withFront(old, { stories: [], went: [], wrote: wroteIn(old, "", NOON) });
  assert.deepEqual(next(noon, at(26, 5, 1)), [], "nor is what was written for the day itself");
  assert.doesNotMatch(keepNight(filled("", NOTHING, at(26, 6)), was, { now: at(26, 6), saved: night }), /tax rules/);
});

// As in activity today: each write, even just a change of date, starts from the saved page.
function rewrite(was, now, words = null) {
  const page = filled(was, NOTHING, now),
    next = keepNight(words ? withWords(page, words) : page, was, { now, saved: now, words });
  return withFront(next, { stories: [], went: [], wrote: wroteIn(next, was, now) });
}

for (const prior of [false, true]) {
  test(`the 8am list replaces 2am and 6am${prior ? " but keeps the earlier unread night once" : ""}`, () => {
    const news = (words) => `## ${AWAY}\n\n- ${words}`,
      earlier = prior ? rewrite("", at(25, 2), news("Older.\n- Shared.")) : "",
      two = rewrite(earlier, at(26, 2), news("First draft.")),
      six = rewrite(two, at(26, 6), news("Second draft.\n- Shared.")),
      eight = rewrite(rewrite(six, at(26, 7)), at(26, 8), news("Ready.\n- Try it.")),
      expected = ["Ready.", "Try it.", ...(prior ? ["Older.", "Shared."] : [])];
    for (const page of [eight, rewrite(eight, at(27, 8))])
      assert.deepEqual(
        linesUnder(page, AWAY).map(({ says }) => says),
        expected,
      );
  });
}

test("a new night starts at 5pm, even before the page changes date", () => {
  const news = (day, hour, minute, item, was = "") => rewrite(was, at(day, hour, minute), `## ${AWAY}\n\n- ${item}`),
    morning = news(25, 2, 0, "Morning."),
    afternoon = news(25, 16, 59, "Earlier.", morning),
    evening = news(25, 17, 0, "Tonight.", afternoon),
    other = rewrite(evening, at(25, 18), "## For you\n\n- A tip."),
    latest = news(26, 8, 0, "Newest.", other);
  assert.deepEqual(
    linesUnder(other, AWAY).map(({ says }) => says),
    ["Tonight.", "Earlier."],
  );
  assert.deepEqual(
    linesUnder(latest, AWAY).map(({ says }) => says),
    ["Newest.", "Earlier."],
  );
});

// Words are lost in orders nobody thinks of, so this makes up a few hundred of them.
test("no words of HQ's are lost, whatever they quote and whenever they were written", () => {
  let seed = 7;
  const roll = (n) => (seed = (seed * 48271) % 2147483647) % n,
    pick = (some) => some[roll(some.length)],
    word = () => `w${roll(1e9)}`,
    lines = [
      () => `- ${word()} \`<!-- today {\` ${word()}`,
      () => `- ${word()}\n  <!-- today {${word()}\n- ${word()}`,
      () => `- ${word()}\n\n\`\`\`\n<!-- today {\n${word()}\n\`\`\``,
      () => `- ${word()}`,
    ],
    part = (name) => `## ${name}\n\n${pick(lines)()}\n`;
  for (let i = 0; i < 400; i++) {
    const wrote = at(25, 20) + roll(9 * 60) * 60_000,
      began = at(26, 5),
      gave = [part("While you were away"), part("For you")].join("\n"),
      words = gave.match(/w\d+/g),
      kept = (text, some = words) => some.filter((one) => !text.includes(one)),
      say = `round ${i}, seed ${seed}`;
    let page = withWords(filled("", NOTHING, wrote), gave);
    assert.deepEqual(kept(page), [], `written: ${say}\n${gave}`);
    page = withFront(page, { stories: [], went: [], wrote: wroteIn(page, "", wrote) });
    if (i % 3 === 0) {
      const updated = part(AWAY),
        next = rewrite(page, at(26, 6), updated),
        later = rewrite(next, at(27, 8));
      assert.deepEqual(later.match(/w\d+/g), updated.match(/w\d+/g), `rewritten: ${say}`);
    }
    let last = page;
    const is = awayEdition(linesUnder(page, AWAY));
    for (let day = 26; day <= 29; day++) {
      const now = at(day, 5 + roll(12)),
        fresh = filled("", NOTHING, now),
        next = keepNight(fresh, last, { now, saved: wrote, opened: { is, at: wrote - 1 } }),
        read = keepNight(fresh, last, { now, saved: wrote, opened: { is, at: Math.max(wrote, now - 3600000) } });
      assert.ok(!headings(read).includes(AWAY), `read before day ${day}: ${say}`);
      assert.deepEqual(
        next.match(/w\d+/g),
        day === 26 ? words : gave.split("## For you")[0].match(/w\d+/g),
        `day ${day}: ${say}`,
      );
      assert.equal(keepNight(next, last, { now, saved: wrote }), next, `a second pass: ${say}`);
      last = withFront(next, { stories: [], went: [], wrote: wroteIn(next, last, now, wrote) });
    }
    if (roll(2)) page = page.replace(/\} -->\n$/, ""); // Cut off, with nothing in it that says when they were written.
    else {
      const next = keepNight(filled("", NOTHING, began + 60_000), page, { now: began + 60_000, saved: wrote });
      assert.deepEqual(kept(next), [], `in the morning: ${say}\n${gave}`);
    }
    for (let n = 0; n < 2; n++) page = filled(page, NOTHING, wrote + n);
    assert.deepEqual(kept(page), [], `written again: ${say}\n${gave}`);
    assert.doesNotMatch(page, /"stories"/, say);
  }
});

test("a comment that was cut off is no part of the tip above it, and is gone at the next writing", () => {
  const tip = "## For you\n\n- End it with “right?”.\n",
    page = `${withWords(filled("", NOTHING, NOON), tip).trimEnd()}\n\n<!-- today {"stories":[{"title":"Half`;
  assert.doesNotMatch(filled(page, NOTHING, NOON), /stories/);
  assert.match(filled(page, NOTHING, NOON), /right\?/);
});

test("the tip is last, a picture is no line, and a part can have as many lines as the day needs", () => {
  const page = filled("", { ...NOTHING, day: dayOfThings(2), before: { theme: "A calm day" } }, NOON),
    lines = (n, name) =>
      `## ${name}\n\n${Array.from({ length: n }, (_, i) => `- Line ${i}.\n\n  ![It](../a/${i}.png)`).join("\n")}`;
  assert.equal(headings(withWords(page, lines(3, "For you"))).at(-1), "For you");
  const tomorrow = "What I'd do tomorrow";
  assert.ok(withWords(page, lines(3, tomorrow).replace(`## ${tomorrow}`, `## ${tomorrow}\n\nGoal: Ship orders.`)));
  assert.ok(withWords(page, lines(9, "Better now")));
});

test("a day nobody wrote about is whole from what a program knows", () => {
  const text = filled(
    "",
    {
      waits: [{ title: "41. Which date goes on a resent invoice?", link: "../invoice-export/plan.md" }],
      working: [{ title: "Round the totals" }],
      day: { groups: [{ name: "Shop", lines: [{ title: "Receipts go out again" }] }] },
    },
    NOON,
  );
  assert.equal(
    text,
    `# Today, Friday, December 25

Verdict: a question or a request waits for you.

${UNWRITTEN}

## Waits for you

- [41\\. Which date goes on a resent invoice\\?](../invoice-export/plan.md)

## Being worked on

- Round the totals

## The whole day

### Shop

- Receipts go out again
`,
  );
});

test("nothing is left out by a number", () => {
  const text = filled("", { waits: things(9, "Ask"), working: things(9, "Work"), day: dayOfThings(60, "Ship") }, NOON);
  assert.deepEqual(text.match(/^- (?:Ask|Work|Ship)/gm).length, 78);
});
test("a page from before it told the whole day loses its old list and its old words", () => {
  const old = `# Today, Friday, December 25\n\nVerdict: no question or request waits for you.\n\nNobody has written the rest of today yet. What's here fills itself in.\n\n## Went live\n\n- One\n- The rest are in Activity\n`,
    text = filled(old, { ...NOTHING, day: dayOfThings(1) }, NOON);
  assert.deepEqual(headings(text), ["The whole day"]);
  assert.ok(text.includes(UNWRITTEN));
  assert.doesNotMatch(text, /Nobody|The rest/);
});

test("HQ's words stand between them, what to try before what was done", () => {
  const text = withWords(filled("", { waits: things(1), working: things(1), day: dayOfThings(1) }, NOON), WORDS);
  assert.deepEqual(headings(text), [
    "Better now",
    "Waits for you",
    "Being worked on",
    "What I'd do tomorrow",
    "The whole day",
  ]);
  assert.ok(!text.includes(UNWRITTEN));
  assert.match(text, /\*\*TL;DR\*\*\n\n- The shop exports every invoice now\./);
});

test("filling it again leaves HQ's words alone, and what's over goes", () => {
  const before = withWords(filled("", { ...NOTHING, waits: things(2) }, NOON), WORDS),
    text = filled(before, NOTHING, at(25, 18));
  assert.deepEqual(headings(text), ["Better now", "What I'd do tomorrow"]);
  assert.match(text, /^Verdict: no question or request waits for you\.$/m);
  assert.equal(filled(text, NOTHING, at(25, 19)), text, "and with nothing new it's the same file");
});

test("words for one part leave the others, and an empty part takes it out", () => {
  const before = withWords(filled("", NOTHING, NOON), WORDS),
    text = withWords(before, "## Better now\n\n## When you have a few minutes\n\n- Read how three shops do it.\n");
  assert.deepEqual(headings(text), ["When you have a few minutes", "What I'd do tomorrow"]);
  assert.match(text, /- The shop exports every invoice now\./);
});

test("a page HQ wrote by hand keeps its words, and gets the lists", () => {
  const hand = `# Today, December 25\n\nVerdict: needs you: two picks\n\n**TL;DR**\n\n- A big day.\n\n## Better now\n\nThe new page.\n\n## Being worked on\n\nThe old list.\n\n## Something of its own\n\nKept.\n`,
    text = filled(hand, { ...NOTHING, working: things(1, "Work") }, NOON);
  assert.match(text, /- A big day\./);
  assert.match(text, /The new page\./);
  assert.match(text, /## Something of its own\n\nKept\./);
  assert.doesNotMatch(text, /The old list|two picks/);
  assert.match(text, /## Being worked on\n\n- Work 1\n/);
});

test("Today starts at local five even on a short or long night", (t) => {
  const was = process.env.TZ;
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  t.after(() => {
    // On Windows deleting TZ alone leaves Node on the last test zone.
    process.env.TZ = was ?? local;
    if (was === undefined) delete process.env.TZ;
  });
  for (const zone of ["America/Los_Angeles", "Asia/Tokyo"]) {
    process.env.TZ = zone;
    for (const [before, day] of [
      ["2026-03-07", "2026-03-08"],
      ["2026-10-31", "2026-11-01"],
    ]) {
      const start = Date.parse(`${day}T05:00`);
      for (const minutes of [-30, -1, 0, 30]) {
        const now = start + minutes * 60_000,
          expected = minutes < 0 ? before : day;
        assert.equal(theDay(now), expected, `${zone} ${new Date(now)}`);
        assert.equal(dayFrom(now), Date.parse(`${expected}T05:00`));
        assert.notEqual(theDay(dayFrom(now) - 1), expected);
        assert.equal(theDay(dayFrom(now) - 1), theDay(dayFrom(now, -1)));
      }
    }
  }
});

test("the next day starts over, at five in the morning", () => {
  const friday = withWords(filled("", NOTHING, NOON), WORDS);
  assert.equal(theDay(at(26, 4, 59)), "2026-12-25");
  assert.equal(theDay(at(26, 5)), "2026-12-26");
  assert.match(filled(friday, NOTHING, at(26, 1)), /The shop exports/, "you're still up");
  const saturday = filled(friday, NOTHING, at(26, 8));
  assert.match(saturday, /^# Today, Saturday, December 26\n/);
  assert.doesNotMatch(saturday, /The shop exports/);
  assert.ok(saturday.includes(UNWRITTEN));
});
test("which day a page is about is read from any way of writing it", () => {
  for (const title of [
    "Today, Friday, December 25",
    "Today, December 25",
    "Today, 12/25",
    "Today, Dec 25",
    "Today, 2026-12-25",
  ])
    assert.equal(pageDay(`# ${title}\n`, NOON), "2026-12-25", title);
  assert.equal(pageDay("# Today, Thursday, December 24\n", NOON), "2026-12-24");
  assert.equal(pageDay("# Today, December 2\n", NOON), "2026-12-02");
  assert.equal(pageDay("# Today, December 31\n", at(1, 12, 0, 0)), "2025-12-31", "the nearest one");
});

test("the day in short stays short and no line runs on, and what's refused is named", () => {
  const page = filled("", NOTHING, NOON),
    list = (n) =>
      things(n)
        .map(({ title }) => `- ${title}`)
        .join("\n");
  assert.throws(() => withWords(page, `**TL;DR**\n\n${list(5)}`), /TL;DR has 5 lines and 4 is the most/);
  assert.throws(() => withWords(page, `## Better now\n\n- ${"word ".repeat(60)}`), /300 characters|2\d\d characters/);
  assert.throws(() => withWords(page, "## Shipped\n\n- One\n"), /"Shipped" isn't one of them/);
  assert.throws(() => withWords(page, "## Went live\n\n- One\n"), /fills itself in/);
  assert.throws(() => withWords(page, "  \n"), /no words/);
});
test("a link's address isn't counted, and a list with no label still is the TL;DR", () => {
  const text = withWords(filled("", NOTHING, NOON), `- Look at [the page](${"a".repeat(300)}).`);
  assert.match(text, /\*\*TL;DR\*\*\n\n- Look at/);
});
test("a wrapped line is one line, and code can have a heading in it", () => {
  const text = withWords(filled("", NOTHING, NOON), "## Better now\n\n- One that\n  goes on.\n- Two.\n- Three.\n");
  assert.match(text, /goes on\.\n- Two/);
  const fenced = filled("# Today, December 25\n\n## Better now\n\n```\n## Went live\n```\n", NOTHING, NOON);
  assert.match(fenced, /```\n## Went live\n```/);
});

// A program of its own that takes the lock and then stays, or works on a number in a file beside the others.
function other(t, lock, work) {
  const program = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import fs from "node:fs"; const { alone } = await import(process.argv[1]); ${work}`,
      new URL("./today.mjs", import.meta.url).href,
      lock,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  t.after(() => program.kill("SIGKILL"));
  return program;
}

test("one that's writing is waited for however long it takes, and one that was killed stops nobody", async (t) => {
  const lock = join(tempFolder("today-lock-"), "state/turn");
  const holder = other(
    t,
    lock,
    `alone(process.argv[2], () => { fs.writeSync(1, "has it"); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); });`,
  );
  await once(holder.stdout, "data");
  // How old its file looks says nothing of whether it's still at it.
  fs.utimesSync(lock, 1, 1);
  assert.throws(() => alone(lock, () => assert.fail("two writers"), { waits: 50 }), /still writing Today/);
  assert.throws(() => alone(lock, () => assert.fail("two writers"), { waits: 50, what: "the list" }), /the list/);
  holder.kill("SIGKILL");
  await once(holder, "exit");
  assert.equal(
    alone(lock, () => "written", { waits: 50 }),
    "written",
  );
});

test("a turn ends with its work, also when that fails, and leaves nothing written", () => {
  const lock = join(tempFolder("today-lock-"), "turn");
  assert.throws(
    () =>
      alone(lock, () => {
        assert.throws(() => alone(lock, () => assert.fail("two writers"), { waits: 0 }), /still writing/);
        throw new Error("its own");
      }),
    /its own/,
  );
  assert.equal(
    alone(lock, () => 7, { waits: 0 }),
    7,
  );
  assert.deepEqual(fs.readdirSync(dirname(lock)), ["turn"]);
  assert.equal(fs.statSync(lock).size, 0);
});

// SQLite opens a file it can't write for reading only, and then its lock keeps nobody out. Root can write any file.
test("nothing is written where the lock's file can't be", { skip: process.getuid?.() === 0 }, (t) => {
  const lock = join(tempFolder("today-lock-"), "turn");
  writeFileSync(lock, "");
  fs.chmodSync(lock, 0o444);
  t.after(() => fs.chmodSync(lock, 0o666));
  assert.throws(() => alone(lock, () => assert.fail("nobody was kept out"), { waits: 50 }), /can't be written/);
  fs.chmodSync(lock, 0o666);
  assert.equal(
    alone(lock, () => "written", { waits: 50 }),
    "written",
  );
});

test("many that write at once lose nothing, though some are killed", async (t) => {
  const lock = join(tempFolder("today-lock-"), "turn"),
    file = `${lock}.lines`;
  writeFileSync(file, "");
  // Each reads all there is, and puts back a whole file with a line of its own.
  const work = `const [, , lock] = process.argv, file = lock + ".lines";
    for (let i = 0; i < 20; i++) {
      alone(lock, () => {
        fs.writeFileSync(file + ".new", fs.readFileSync(file, "utf8") + process.pid + ";");
        fs.renameSync(file + ".new", file);
      }, { waits: 60000 });
      fs.writeSync(1, "+");
    }`;
  const said = [];
  await Promise.all(
    Array.from({ length: 8 }, async (_, n) => {
      const one = other(t, lock, work);
      let its = "";
      one.stdout.on("data", (text) => {
        its += text;
        if (n < 2 && its.length > 4) one.kill("SIGKILL");
      });
      const [code] = await once(one, "close");
      if (n >= 2) assert.equal(code, 0);
      said.push([one.pid, its.length]);
    }),
  );
  const lines = readFileSync(file, "utf8").split(";");
  // One can be killed between a write and saying so, so the file may hold one more.
  for (const [pid, count] of said) assert.ok(lines.filter((line) => line === String(pid)).length >= count, `${pid}`);
});

// A history as docs-history keeps it, with these versions of the page.
function history(t, versions) {
  const home = tempFolder("today-"),
    dir = join(home, ".local/state/docs-history"),
    page = join(home, "docs/today/plan.md");
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  mkdirSync(dir, { recursive: true });
  mkdirSync(dirname(page), { recursive: true });
  const git = (args, when = NOON) =>
    execFileSync("git", [`--git-dir=${dir}`, `--work-tree=${join(home, "docs")}`, ...args], {
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: `${Math.floor(when / 1000)} +0000`,
        GIT_COMMITTER_DATE: `${Math.floor(when / 1000)} +0000`,
      },
      stdio: "pipe",
    });
  git(["init", "-q"]);
  for (const [when, text] of versions) {
    writeFileSync(page, text);
    git(["add", "-A"], when);
    git(["-c", "user.name=a", "-c", "user.email=a@a", "-c", "commit.gpgsign=false", "commit", "-qm", "x"], when);
  }
  return { home, dir };
}
const page = (title, says) => `# Today, ${title}\n\n- ${says}, see [it](../nav/plan.md).\n`;

test("an earlier day is as it was last, and today isn't one", (t) => {
  const { home, dir } = history(t, [
    [at(31, 9), page("Thursday, December 31", "Morning")],
    [at(31, 22), page("Thursday, December 31", "Evening")],
    [new Date(2027, 0, 1, 9).getTime(), page("Friday, January 1", "New")],
    [new Date(2027, 0, 2, 9).getTime(), page("Saturday, January 2", "Now")],
  ]);
  const now = new Date(2027, 0, 2, 12).getTime(),
    days = daysKept(dir, now);
  assert.deepEqual(
    days.map(({ day, title }) => [day, title]),
    [
      ["2027-01-01", "Friday, January 1"],
      ["2026-12-31", "Thursday, December 31"],
    ],
  );
  const file = writeDay(dir, days[1], join(home, "earlier"), `${home}/docs/today`);
  const text = readFileSync(file, "utf8");
  assert.match(file, /2026-12-31\.md$/);
  assert.match(text, /^# Thursday, December 31\n/);
  assert.match(text, /Evening/);
  assert.ok(text.includes(`](${home.replaceAll("\\", "/")}/docs/nav/plan.md)`), "its links still open");
});
test("with no history there are no earlier days", (t) => {
  const { dir } = history(t, []);
  assert.deepEqual(daysKept(dir, NOON), []);
  assert.deepEqual(daysKept(join(dir, "none"), NOON), []);
});

test("a list right under the verdict stays, and only what wraps from it goes", () => {
  const text = filled("# Today, December 25\n\nVerdict: good,\nall is well\n- A big day.\n- Two.\n", NOTHING, NOON);
  assert.match(text, /- A big day\.\n- Two\./);
  assert.doesNotMatch(text, /all is well/);
});

test("a title with no date is of the day its file was saved", () => {
  const text = "# Today\n\n**TL;DR**\n\n- By hand.\n";
  assert.match(filled(text, NOTHING, NOON, NOON - 3_600_000), /By hand/);
  assert.doesNotMatch(filled(text, NOTHING, NOON, at(24, 12)), /By hand/);
});

test("a code block with no end is refused, and one in a page written by hand never makes it grow", () => {
  assert.throws(() => withWords(filled("", NOTHING, NOON), "## Better now\n\n```sh\nls\n"), /has no end/);
  const facts = { ...NOTHING, working: things(2) },
    fill = (text) => filled(text, facts, NOON);
  const once = fill("# Today, December 25\n\n## Better now\n\n```sh\nls\n");
  assert.equal(fill(fill(once)), once);
  assert.deepEqual(headings(once), ["Better now", "Being worked on"]);
  // Three marks in a sentence start none, and the other kind of fence ends none.
  const both = fill("# Today, December 25\n\n## Better now\n\n```ls``` lists.\n\n```\n~~~\n## Not a part\n```\n");
  assert.equal(fill(both), both);
  assert.deepEqual(headings(both), ["Better now", "Not a part", "Being worked on"]);
  assert.match(both, /~~~\n## Not a part\n```\n\n## Being/);
});

test("a long title is cut, and a link keeps its own signs", () => {
  const link = (link) => /\]\((.*)\)$/m.exec(filled("", { ...NOTHING, waits: [{ title: "It", link }] }, NOON))[1];
  const text = filled("", { ...NOTHING, working: [{ title: "word ".repeat(80) }] }, NOON);
  assert.ok(/^- (.*)$/m.exec(text)[1].length <= 200);
  assert.equal(link("https://a.test/x%20y?q=a%2Fb&c=(d) e#f"), "https://a.test/x%20y?q=a%2Fb&c=%28d%29%20e#f");
  assert.equal(link("../a #1/50%.md"), "../a%20%231/50%25.md");
});

test("what the page said on a day nobody wrote, before it filled itself in, never counts as written", () => {
  assert.equal(isWritten("# Today\n\nNobody has written the rest of today yet. What's here fills itself in.\n"), false);
  assert.equal(isWritten("# Today\n\n**TL;DR**\n\n- Every invoice exports now.\n"), true);
});
