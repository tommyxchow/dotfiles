import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { frontIn, withFront, withoutFront } from "../herdr-app/shared/today-front.js";
import { at, cli, logIn, temp } from "./activity.fixture.mjs";

// A made-up shop, on a clock that says noon on December 19, 2026.
function homeWith(days, files = {}) {
  const home = temp(),
    write = (name, text) => {
      mkdirSync(dirname(join(home, name)), { recursive: true });
      writeFileSync(join(home, name), text);
    };
  mkdirSync(join(home, "docs"), { recursive: true });
  for (const [day, lines] of Object.entries(days))
    write(
      `.local/state/activity/2026-12-${day}.jsonl`,
      lines.map((one) => JSON.stringify({ at: new Date(at(Number(day), 10)).toISOString(), ...one })).join("\n"),
    );
  for (const [name, text] of Object.entries(files)) write(name, text);
  return home;
}
const ship = (id, title, more = {}) => ({ id, kind: "shipped", title, repo: "shop", by: id, ...more }),
  live = (n, title, more = {}) => ({
    id: `ask-${n}`,
    asked: new Date(at(1, 9)).toISOString(),
    ask: "live",
    title: `Ask ${n}`,
    more: title,
    project: "shop",
    ...more,
  });
// The start of a picture of 1280 by 720, which is all that's read of one.
const PNG = Buffer.alloc(64);
PNG.write("\x89PNG\r\n\x1a\n", "latin1");
PNG.write("IHDR", 12, "latin1");
PNG.writeUInt32BE(1280, 16);
PNG.writeUInt32BE(720, 20);
const DAYS = {
  "07": [ship("old", "The footer says this year")],
  15: [live(1, "Two coupons can be used on one order.")],
  17: [
    ship("cart", "The cart opens twice as fast now"),
    { id: "summary-17", day: "2026-12-17", summary: { theme: "A quicker cart" } },
    { id: "ask-2", asked: new Date(at(17, 9)).toISOString(), ask: "next", title: "Gift cards", project: "shop" },
  ],
};

test("recap tells the last seven days as plain text, and any others that are asked for", () => {
  const home = homeWith(DAYS),
    week = cli(["recap"], { home });
  assert.equal(week.status, 0, week.stderr);
  assert.equal(
    week.stdout,
    `December 13 to 19

A quicker cart.
2 things went live.

Went live
- The cart opens twice as fast now
- Two coupons can be used on one order

Still open
- Gift cards (Not started)
`,
  );
  assert.match(
    cli(["recap", "2026-12-07"], { home }).stdout,
    /^Monday, December 7\n\n[^]*- The footer says this year\n$/,
  );
  assert.match(cli(["recap", "2026-12-19", "2026-12-16"], { home }).stdout, /^December 16 to 19\n/);
  assert.match(cli(["recap", "month"], { home }).stdout, /this year/);
  const empty = cli(["recap", "2026-12-10"], { home });
  assert.equal(empty.stdout, "Thursday, December 10\n\nA quiet day.\n");
  assert.ok(!existsSync(join(home, ".local/state/today")), "text writes no file");
});

test("days that aren't any are said so, and days from before the log too", () => {
  const home = homeWith(DAYS),
    wrong = cli(["recap", "someday"], { home });
  assert.equal(wrong.status, 64);
  assert.match(wrong.stderr, /"someday" isn't a week, a month or days up to today/);
  assert.equal(cli(["recap", "2026-12-25"], { home }).status, 64, "no day is ahead");
  assert.match(cli(["recap", "2026-08"], { home }).stderr, /The log goes back to 2026-09-21, so/);
  assert.match(cli(["recap", "--help"], { home }).stdout, /^usage: activity recap \[week \| last-week/);
});

test("the page has a picture with its whole path, the words to copy, and all of it as text", () => {
  const home = join(homeWith({}), "Sam Reed"); // A space in it mustn't end a link.
  for (const [name, text] of [
    ["docs/coupons/receipt.png", PNG],
    ["docs/coupons/plan.md", "# Coupons\n\n![Two on one order](receipt.png)\n"],
  ]) {
    mkdirSync(dirname(join(home, name)), { recursive: true });
    writeFileSync(join(home, name), text);
  }
  mkdirSync(logIn(home), { recursive: true });
  writeFileSync(
    join(logIn(home), "2026-12-15.jsonl"),
    JSON.stringify({
      at: new Date(at(15, 10)).toISOString(),
      ...live(1, "Two coupons can be used on one order.", { links: [join(home, "docs/coupons/plan.md")] }),
    }),
  );
  const made = cli(["recap", "week", "--page"], { home }),
    file = made.stdout.trim();
  assert.match(file, /\/\.local\/state\/today\/2026-12-13--2026-12-19\.md$/);
  const text = readFileSync(file, "utf8"),
    front = frontIn(text),
    slashed = home.replaceAll("\\", "/");
  assert.equal(front.better[0].picture.src, `${slashed}/docs/coupons/receipt.png`);
  const link = `${slashed.replace(" ", "%20")}/docs/coupons/plan.md`;
  assert.equal(front.better[0].link, link);
  assert.equal(`${front.range.copy.trimEnd()}\n`, cli(["recap", "week"], { home }).stdout);
  assert.match(
    withoutFront(text),
    /^# December 13 to 19\n\n[^]*## Went live\n\n- \[Two coupons can be used on one order\]\(/,
  );
  assert.ok(text.includes(`(${link})`));
});

test("a card has a picture of its doc only where that's about the same thing", () => {
  const more = ["Two coupons can be used on one order.", "The label printer works again."],
    home = homeWith(
      { 15: more.map((words, n) => live(n + 1, words, { by: `b${n}`, links: [`HOME/docs/d${n}/plan.md`] })) },
      {
        ...Object.fromEntries(
          more.flatMap((_, n) => [
            [`docs/d${n}/plan.md`, "# The shop\n\n![Two coupons on an order](now.png)\n\n![The cart](cart.png)\n"],
            ...["now", "cart"].map((name) => [`docs/d${n}/${name}.png`, PNG]),
          ]),
        ),
      },
    ),
    log = join(logIn(home), "2026-12-15.jsonl");
  writeFileSync(log, readFileSync(log, "utf8").replaceAll("HOME", home.replaceAll("\\", "/")));
  const { better } = frontIn(readFileSync(cli(["recap", "week", "--page"], { home }).stdout.trim(), "utf8"));
  assert.deepEqual(
    better.map(({ title, picture }) => [title, picture?.src.split("/").at(-1)]),
    [
      ["Two coupons can be used on one order", "now.png"],
      ["The label printer works again", undefined],
    ],
  );
});

test("a card has the picture of the part of the doc its link goes to", () => {
  const home = homeWith(
      {
        15: [
          live(1, "Discounts add up.", { by: "a", links: ["HOME/docs/shop/plan.md#coupons"] }),
          live(2, "Labels come out again.", { by: "b", links: ["HOME/docs/shop/plan.md#labels"] }),
        ],
      },
      {
        "docs/shop/plan.md":
          "# The shop\n\n![The front](front.png)\n\n## Labels\n\nThey print.\n\n## Coupons\n\n![Two on an order](two.png)\n",
        "docs/shop/front.png": PNG,
        "docs/shop/two.png": PNG,
      },
    ),
    log = join(logIn(home), "2026-12-15.jsonl");
  writeFileSync(log, readFileSync(log, "utf8").replaceAll("HOME", home.replaceAll("\\", "/")));
  const { better } = frontIn(readFileSync(cli(["recap", "week", "--page"], { home }).stdout.trim(), "utf8"));
  assert.deepEqual(
    better.map(({ title, picture }) => [title, picture?.src.split("/").at(-1)]),
    [
      ["Discounts add up", "two.png"],
      ["Labels come out again", undefined],
    ],
  );
});

test("of a picture saved once dark and once light a card has both, whichever is linked first", () => {
  const home = homeWith(
      {
        15: ["light", "dark"].map((theme, n) =>
          live(n + 1, n ? "The label printer works again." : "Two coupons can be used on one order.", {
            by: theme,
            links: [`HOME/docs/${theme}/cart-${theme}.png`],
          }),
        ),
      },
      Object.fromEntries(
        ["light", "dark"].flatMap((folder) =>
          ["light", "dark"].map((theme) => [`docs/${folder}/cart-${theme}.png`, PNG]),
        ),
      ),
    ),
    log = join(logIn(home), "2026-12-15.jsonl");
  writeFileSync(log, readFileSync(log, "utf8").replaceAll("HOME", home.replaceAll("\\", "/")));
  const { better } = frontIn(readFileSync(cli(["recap", "week", "--page"], { home }).stdout.trim(), "utf8"));
  assert.equal(better.length, 2);
  for (const { picture } of better) {
    assert.match(picture.src, /cart-dark\.png$/);
    assert.match(picture.light, /cart-light\.png$/);
  }
});

test("what only a day's own page knows is in it, and a page of a week ago goes with the next", () => {
  const pull = {
      id: "p7",
      web: "https://git.example.com/acme/shop/pull/7",
      at: at(16, 11),
      kind: "built",
      title: "Gift cards",
      note: "In review",
    },
    page = (lines, title) =>
      withFront(`# ${title}\n`, { stories: [], went: [], day: { groups: [{ name: "Shop", lines }] } }),
    home = homeWith(DAYS, {
      ".local/state/today/kept/2026-12-16.md": page([pull], "Today, Wednesday, December 16"),
      ".local/state/today/2026-11-01--2026-11-30.md": "# November 2026\n",
      ".local/state/today/2026-12-16.md": "# Wednesday, December 16\n",
      "docs/today/plan.md": page([], "Today, Saturday, December 19"),
    }),
    folder = join(home, ".local/state/today"),
    before = new Date(at(9, 12));
  for (const name of ["2026-11-01--2026-11-30.md", "2026-12-16.md"]) utimesSync(join(folder, name), before, before);
  assert.match(cli(["recap"], { home }).stdout, /- Gift cards \(In review\)/);
  cli(["recap", "--page"], { home });
  assert.deepEqual(readdirSync(folder).toSorted(), ["2026-12-13--2026-12-19.md", "2026-12-16.md", "kept"]);
  // It was merged since, which is on a later page.
  writeFileSync(
    join(home, "docs/today/plan.md"),
    page([{ ...pull, at: at(19, 9), kind: "live", note: "Merged" }], "Today, Saturday, December 19"),
  );
  assert.doesNotMatch(cli(["recap", "2026-12-15", "2026-12-17"], { home }).stdout, /In review/);
});

test("the page knows how many requests are open and what's still wrong, and the words to copy have both where they were", () => {
  const home = homeWith({
      ...DAYS,
      18: [
        {
          id: "pay",
          kind: "wrong",
          title: "Paying by card fails on old phones",
          more: "Nobody can pay there.",
          repo: "shop",
          by: "pay",
        },
        { id: "ask-3", asked: new Date(at(18, 9)).toISOString(), ask: "working", title: "Refunds", project: "web" },
      ],
    }),
    page = cli(["recap", "week", "--page"], { home }),
    { range } = frontIn(readFileSync(page.stdout.trim(), "utf8"));
  assert.equal(range.asked, 2);
  assert.deepEqual(
    range.wrong.lines.map(({ title, project }) => [title, project]),
    [["Paying by card fails on old phones", "Shop"]],
  );
  assert.equal(range.wrong.many, 1);
  const rows = range.projects.flatMap(({ open }) => open);
  assert.ok(rows.length === 2 && rows.every(({ kind }) => kind === "asked"), "what's wrong has its own place");
  assert.equal(
    range.projects.reduce((sum, { counts }) => sum + counts.open, 0),
    2,
  );
  assert.match(range.copy, /Still open\n- Paying by card fails on old phones \(Still wrong\)\n- Gift cards/);
});

test("more that's still wrong than the page shows leads to the project that has the rest", () => {
  const wrong = (n, repo) => ({
      id: `w${n}`,
      kind: "wrong",
      title: `The ${["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "last"][n]} printer is slow`,
      repo,
      by: "print",
    }),
    home = homeWith({
      18: [
        live(9, "The till prints in color", { repo: "shop" }),
        wrong(0, "shop"),
        ...[1, 2, 3, 4, 5, 6, 7].map((n) => wrong(n, "web")),
      ],
    }),
    file = cli(["recap", "week", "--page"], { home }).stdout.trim(),
    { range } = frontIn(readFileSync(file, "utf8"));
  assert.deepEqual([range.wrong.lines.length, range.wrong.many], [6, 8]);
  const names = [...readFileSync(file, "utf8").matchAll(/^## (.+)$/gm)].map(([, name]) => name),
    last = range.wrong.lines.at(-1).project;
  assert.equal(last, names[1], "the rest is in the second of them");
  assert.equal(range.wrong.place, "still-open-1");
});
