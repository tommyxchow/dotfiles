import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs, { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { append } from "./activity.mjs";
import { asksOf, heardIn, linesIn } from "../herdr-app/shared/activity.js";
import { AWAY, awayEdition, frontIn, linesUnder, withoutFront } from "../herdr-app/shared/today-front.js";
import { SCRIPT, temp, at, realNow, time, setting, logIn, cli, inHerdr, tempIn } from "./activity.fixture.mjs";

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

for (const before of [7, 8])
  test(`saving Today after an offer of ${before} candidates keeps unseen items for the next offer`, () => {
    const home = docsHome(),
      behind = () => cli(["today", "--behind"], { home }),
      ship = (i) => {
        const id = `s${i}`,
          result = cli(["add", "shipped", `Part ${i} of the cart`, "--by", id, "--id", id], { home });
        assert.equal(result.status, 0, result.stderr);
      };
    for (let i = 0; i < before; i++) ship(i);
    const first = behind();
    assert.equal(first.status, before === 7 ? 1 : 0, first.stderr);
    if (before === 8) assert.match(first.stdout, /--id s7 --at same/);
    if (before === 8) ship(8); // This one arrived after the offer.
    const saved = cli(["today", "-"], { home, input: "- Invoices add up.\n" });
    assert.equal(saved.status, 0, saved.stderr);
    if (before === 7) ship(7);
    else for (let i = 9; i < 16; i++) ship(i);
    const next = behind();
    assert.equal(next.status, 0, next.stderr);
    for (let i = 0; i < 8; i++) {
      const id = before === 7 ? i : i + 8;
      assert.ok(next.stdout.includes(`--id s${id} --at same`), next.stdout);
    }
    if (before === 8) assert.doesNotMatch(next.stdout, /--id s[0-7] /);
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
  cli(["today", "-"], { home, input: "## Better now\n\n- The new page.\n" });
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
  ship("A picture from outside is left out", "outside", `${docs}/../secret.png`);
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
      ["A picture from outside is left out", null],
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

test("what HQ and the retro write at night is on the morning's page, with when you were away", () => {
  const home = docsHome({ "docs/menu/plan.md": "# Menu\n" }),
    noon = time.ahead,
    went = (day, hour, minute = 0) => (time.ahead = at(day, hour, minute) - realNow());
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
    assert.equal(away.to, null);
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
    time.ahead = noon;
  }
});

test("a comparison whose photos are marked up is passed over for the next picture of its doc", () => {
  const panel = { cap: "After", box: [80, 300, 1000, 560] },
    sheet = (...marks) => {
      const plain = png(2240, 1000),
        note = Buffer.from(`iTXtherdr\0\0\0\0\0${JSON.stringify({ panels: [panel], marks })}`),
        size = Buffer.alloc(4);
      size.writeUInt32BE(note.length - 4);
      return Buffer.concat([plain.subarray(0, 33), size, note]);
    },
    first = (...marks) => {
      const home = docsHome({
          "docs/rows/plan.md": "# Even rows\n\n![Both](both.png)\n\n![The page](page.png)\n",
          "docs/rows/both.png": sheet(...marks),
          "docs/rows/page.png": png(1600, 900),
        }),
        doc = `${home.replaceAll("\\", "/")}/docs/rows/plan.md`;
      cli(["add", "shipped", "The rows are even", "--by", "rows", "--link", doc], { home });
      return frontIn(pageIn(home)).stories[0].picture.src;
    };
  assert.equal(first(), "../rows/both.png");
  assert.equal(first({ n: "", says: "52px", box: [900, 400, 16, 120] }), "../rows/page.png");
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
  time.ahead += day;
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
    time.ahead -= day;
  }
});

test("what HQ says of the day in the log alone leads the page too, unless the page has newer words", () => {
  const home = docsHome(),
    minute = 60_000,
    then = time.ahead,
    title = () => frontIn(pageIn(home)).says?.title;
  try {
    cli(["today", "-"], { home, input: "- The house stands. Its rooms get planned next.\n- The menu opens.\n" });
    time.ahead += minute;
    cli(["summary", "The rooms are planned, sea side first. You can walk through them"], { home });
    assert.equal(title(), "The rooms are planned, sea side first");
    assert.match(
      todayIn(home),
      /\*\*TL;DR\*\*\n\n- \*\*The rooms are planned, sea side first\.\*\* You can walk through them\n- The menu opens\.\n/,
    );
    time.ahead += minute;
    cli(["today", "-"], { home, input: "- The garden is next to the sea.\n" });
    cli(["ask", "Round the totals", "working", "--by", "invoices"], { home });
    assert.equal(title(), "The garden is next to the sea", "a later line of the log brings no older words back");
  } finally {
    time.ahead = then;
  }
});

test("a line that waited for your pick is over once you've given it, and other news of that doc isn't", () => {
  const home = docsHome({ "docs/house/plan.md": "# House\n\nVerdict: good, nothing for you\n" }),
    doc = `${home.replaceAll("\\", "/")}/docs/house/plan.md`,
    then = time.ahead,
    over = () => frontIn(pageIn(home)).away.over;
  try {
    cli(["today", "-"], {
      home,
      input:
        "## While you were away\n\n- [Three views](../house/plan.md) wait for your pick.\n- [The house](../house/plan.md) has a garden.\n- Nobody tried a Mac.\n",
    });
    assert.equal(over(), undefined);
    time.ahead += 60_000;
    append(
      {
        id: "d1",
        kind: "decided",
        title: "48b",
        answers: [{ id: "48", key: "k", title: "Which view?", pick: "b", says: "The sea", doc }],
      },
      realNow() + time.ahead,
      join(home, ".local/state/activity"),
    );
    cli(["today"], { home });
    assert.deepEqual(over(), [0]);
  } finally {
    time.ahead = then;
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
    then = time.ahead;
  try {
    time.ahead = at(21, 20) - realNow();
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
    time.ahead = at(22, 2) - realNow();
    cli(["ask", "1", "live", "Tax rounds once", "--link", join(home, "docs/shop/after.png")], { home });
    time.ahead = at(22, 8) - realNow();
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
    time.ahead = at(22, 12) - realNow();
    cli(["ask", "2", "live", "The second check passed"], { home });
    assert.deepEqual(
      plan().items.map((one) => one.stands),
      ["live", "live", "working"],
    );
    time.ahead = at(22, 22) - realNow();
    cli(["today"], { home });
    assert.equal(plan().items[2].says, "Send invoices after rounding.");
  } finally {
    time.ahead = then;
  }
});

test("Monday and a return after ten days remember Friday across empty pages, then keep only open work", () => {
  const home = docsHome(),
    then = time.ahead;
  try {
    time.ahead = at(18, 18) - realNow();
    cli(["ask", "Check receipts", "next"], { home });
    cli(["today", "-"], {
      home,
      input: "- Tax is ready.\n\n## What I'd do tomorrow\n\n- Request 1: Check receipts.\n- Try an order.\n",
    });
    for (const day of [19, 20, 21, 28, 39]) {
      time.ahead = at(day, 8) - realNow();
      cli(["today"], { home });
      const { before, plan } = frontIn(pageIn(home));
      assert.equal(before?.day, "2026-12-18");
      if (day === 39) assert.equal(before.title, undefined);
      assert.equal(plan.items[0].stands, "next");
      assert.equal(plan.items.length, day === 39 ? 1 : 2);
    }
  } finally {
    time.ahead = then;
  }
});

test("a request finished on Friday keeps its outcome through a busy weekend and ten days away", () => {
  const home = docsHome(),
    then = time.ahead;
  try {
    time.ahead = at(18, 18) - realNow();
    cli(["ask", "Check shipping", "working"], { home });
    cli(["today", "-"], { home, input: "## What I'd do tomorrow\n\n- Request 1: Check shipping." });
    cli(["ask", "1", "live", "Orders have a tracking link"], { home });
    for (const day of [19, 20, 21, 28]) {
      time.ahead = at(day, 9) - realNow();
      cli(["add", "shipped", `Background work ${day}`, "--by", "helper"], { home });
      cli(["today"], { home });
      const step = frontIn(pageIn(home)).plan?.items[0];
      assert.equal(step?.stands, "live", `day ${day}`);
      assert.equal(step.says, "Orders have a tracking link");
    }
  } finally {
    time.ahead = then;
  }
});

test("without requests or answers, the last day with work moves forward", () => {
  const home = docsHome(),
    then = time.ahead;
  try {
    for (const day of [18, 19, 21]) {
      time.ahead = at(day, 9) - realNow();
      cli(["add", "shipped", `Checkout is quicker since day ${day}`], { home });
      cli(["today"], { home });
    }
    assert.equal(frontIn(pageIn(home)).before?.day, "2026-12-19");
  } finally {
    time.ahead = then;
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

test("the cards of Today are the lines written for them, each with its picture, its light copy and its place in the day", () => {
  const home = docsHome({
    "docs/dates/page.png": png(1600, 900),
    "docs/dates/page-light.png": png(1600, 900),
    "docs/dates/plan.md": "# Dates\n\n![A date](page.png)\n",
  });
  cli(["ask", "Say when a parcel left", "working", "--by", "orders"], { home });
  cli(["ask", "1", "live", "Every order says when its parcel left the shop"], { home });
  const wrote = cli(["today", "-"], {
    home,
    input:
      "## Better now\n\n- Request 1: [Orders say when they left](../dates/plan.md). Open an old one to see it.\n- Search is calmer now.\n",
  });
  assert.equal(wrote.status, 0, wrote.stderr);
  const [first, second] = frontIn(pageIn(home)).better;
  assert.deepEqual([first.title, first.says], ["Orders say when they left", "Open an old one to see it."]);
  assert.equal(first.link, "../dates/plan.md");
  assert.equal(first.picture.light, "../dates/page-light.png");
  assert.deepEqual(first.picture.viewLight, [0, 0, 1600, 900]);
  assert.ok(first.id, "it's the request's own line, so the chart can number it");
  assert.deepEqual(second, { title: "Search is calmer now" });
});

test("a card without a picture of its own has the one of its doc that fits it, or none", () => {
  const home = docsHome({
      "docs/menu/table.png": png(1600, 900),
      "docs/menu/press.png": png(1600, 900),
      "docs/menu/plan.md":
        "# What a week says\n\n![The table on top](table.png)\n\n## One press back to the orders\n\n![The row over an order](press.png)\n",
    }),
    pictures = (input) => {
      const wrote = cli(["today", "-"], { home, input });
      assert.equal(wrote.status, 0, wrote.stderr);
      return frontIn(pageIn(home)).better.map(({ picture }) => picture?.src);
    };
  assert.deepEqual(
    pictures(
      "## Better now\n\n- [One press goes back to all orders](../menu/plan.md).\n- [Parcels say who sent them](../menu/plan.md).\n- [The table stands on top](../menu/plan.md).\n",
    ),
    ["../menu/press.png", undefined, "../menu/table.png"],
  );
});

// A made-up doc about three changes of a shop, of which one has no picture.
const SHOP = `# The shop in May

![The front of the shop](front.png)

## The cart

![Before: five steps](before.png)
![After: one page](after.png)

### Coupons

![Two of them on an order](coupons.png)

## The label printer

It prints again.

## Parcels

![The day it left, on an order](parcel.png)
`;
const shopHome = () =>
  docsHome({
    "docs/shop/plan.md": SHOP,
    ...Object.fromEntries(
      ["front", "before", "after", "coupons", "parcel"].map((name) => [`docs/shop/${name}.png`, png(1600, 900)]),
    ),
  });
const nameOf = (picture) => picture?.src.split("/").at(-1);
test("a card has the picture of the part its link goes to, or the nearest one that fits it, and else none", () => {
  const home = shopHome(),
    wrote = cli(["today", "-"], {
      home,
      input: `## Better now

- [Paying is one step](../shop/plan.md#the-cart).
- [Two go on one order](../shop/plan.md#coupons).
- [An order says which day it left](../shop/plan.md#the-label-printer).
- [Labels come out again](../shop/plan.md#the-label-printer).
- [Nobody waits at the counter](../shop/plan.md).
- [Nobody waits at the till](../shop/plan.md#a-part-that-is-gone).
`,
    });
  assert.equal(wrote.status, 0, wrote.stderr);
  const cards = frontIn(pageIn(home)).better;
  assert.deepEqual(
    cards.map(({ picture }) => nameOf(picture)),
    ["after.png", "coupons.png", "parcel.png", undefined, undefined, undefined],
  );
  assert.equal(cards[0].picture.was, "../shop/before.png");
});
test("a Before and its After are one picture on both sides of a heading, and one in a heading is of its part", () => {
  const home = docsHome({
      ...Object.fromEntries(["a", "b", "c", "d"].map((name) => [`docs/till/${name}.png`, png(1600, 900)])),
      "docs/till/plan.md":
        "# The till\n\n![The drawer](d.png)\n\n## Before\n\n![Before: gray](a.png)\n\n## After\n\n![After: green](b.png)\n\n## Keys ![Larger](c.png)\n",
    }),
    wrote = cli(["today", "-"], {
      home,
      input:
        "## Better now\n\n- [Paying stands out](../till/plan.md#after).\n- [Big thumbs get along](../till/plan.md#keys-larger).\n",
    });
  assert.equal(wrote.status, 0, wrote.stderr);
  const [pay, thumbs] = frontIn(pageIn(home)).better.map(({ picture }) => picture);
  assert.deepEqual([nameOf(pay), pay?.was], ["b.png", "../till/a.png"]);
  assert.equal(nameOf(thumbs), "c.png");
});
test("the day's own stories have the picture of their own change too, and none of another's", () => {
  const home = shopHome(),
    doc = `${join(home, "docs/shop/plan.md").replaceAll("\\", "/")}`,
    shows = (title, link, by) => {
      const added = cli(["add", "shipped", title, "--by", by, "--link", link], { home });
      assert.equal(added.status, 0, added.stderr);
      return nameOf(frontIn(pageIn(home)).stories.find((one) => one.title === title).picture);
    };
  assert.equal(shows("Discounts add up", `${doc}#coupons`, "a"), "coupons.png");
  assert.equal(shows("An order says which day it left", doc, "b"), "parcel.png");
  assert.equal(shows("Labels come out of the machine again", doc, "c"), undefined);
});

test("a card never has its doc's first picture by way of the day's own line, and an After has its Before", () => {
  const home = docsHome({
    "docs/menu/table.png": png(1600, 900),
    "docs/menu/before.png": png(1600, 900),
    "docs/menu/after.png": png(1600, 900),
    "docs/menu/plan.md":
      "# What a week says\n\n![The table on top](table.png)\n\n![Before: the list of orders](before.png)\n![After: the list of orders](after.png)\n",
  });
  cli(
    [
      "add",
      "shipped",
      "Parcels say who sent them on their label",
      "--id",
      "p",
      "--link",
      join(home, "docs/menu/plan.md"),
    ],
    {
      home,
    },
  );
  const wrote = cli(["today", "-"], {
    home,
    input:
      "## Better now\n\n- [Parcels say who sent them](../menu/plan.md).\n- [The list of orders is short](../menu/plan.md).\n",
  });
  assert.equal(wrote.status, 0, wrote.stderr);
  const [parcels, orders] = frontIn(pageIn(home)).better;
  assert.ok(parcels.id, "it's the day's own line");
  assert.equal(parcels.picture, undefined);
  assert.deepEqual([orders.picture.src, orders.picture.was], ["../menu/after.png", "../menu/before.png"]);
});

test("what HQ first says of an evening after midnight leads its page, while nothing bigger went live", () => {
  const home = docsHome(),
    then = time.ahead,
    evening = at(19, 22) - realNow(),
    says = () => frontIn(pageIn(home)).says?.title;
  try {
    time.ahead = evening;
    cli(["add", "shipped", "The menu opens much faster now", "--id", "m"], { home });
    assert.equal(says(), undefined);
    time.ahead = evening + 3 * 3_600_000;
    cli(["summary", "The menu is fast. Every page opens at once"], { home });
    assert.match(pageIn(home), /^# Today, Saturday, December 19\n/, "it's still the evening's page");
    assert.equal(says(), "The menu is fast");
  } finally {
    time.ahead = then;
  }
});

test("Today keeps the day's hours from midnight, so the night's work is there in the morning", () => {
  const home = docsHome();
  for (const [id, when] of [
    ["n", "2026-12-19 2:10am"],
    ["d", "2026-12-19 9:05am"],
    ["y", "2026-12-18 11:10pm"],
  ])
    cli(["add", "shipped", `The ${id} page opens much faster now`, "--id", id, "--at", when], { home });
  const { hours } = frontIn(pageIn(home));
  assert.deepEqual(
    hours.lanes.flatMap(({ its }) => its.map(([minute, , id]) => [id, minute])),
    [
      ["n", 130],
      ["d", 545],
    ],
  );
});

test("what went wrong is on Today at once, and what there is to read is counted", () => {
  const home = docsHome();
  assert.equal(cli(["add", "wrong", "The copy of the docs didn't go"], { home }).status, 0);
  assert.match(todayIn(home), /## The whole day\n\n- The copy of the docs didn\\'t go\n/);
  assert.equal(cli(["add", "read", "How three shops say when a parcel left"], { home }).status, 0);
  assert.match(todayIn(home), /\n1 more is in Activity\.\n/);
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
        time.ahead += days * day;
        const said = cli(args, { home, input });
        time.ahead -= days * day;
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
  // Each in words of its own, or it's told of the one that reads like it.
  for (const [words, ...more] of [
    ["Sort parcels", "--by", "hq", "--project", "dotfiles"],
    ["Water ferns", "--by", "hq", "--project", "everyday"],
    ["Paint fences", "--by", "hq", "--on", "home"],
    ["Fold laundry"], // A session's own is of the repo it's in.
  ])
    assert.equal(ask(words, ...more).stderr, "", words);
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

test("whoever writes a line that makes no sense alone hears it at once, with how to say it again", () => {
  const home = docsHome(),
    errors = (...args) => cli(args, { home }).stderr;
  assert.match(
    errors("ask", "Shorter coupon rules", "live", "In your rules since 9:25am"),
    /activity ask 1 live "<words>"/,
  );
  assert.equal(errors("ask", "1", "live", "The coupon rules fit on one page"), "");
  assert.match(
    errors("add", "shipped", "Two sheets, with every icon on its line"),
    /activity add shipped "<words>" --id/,
  );
  assert.equal(errors("add", "shipped", "The cart opens twice as fast"), "");
});
