// Tests for `activity find` (activity-find.mjs) and for --help. Run: node --test bin/activity-find.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nodeAs } from "../herdr-app/test/node-as.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { dayFile, dayOf } from "../herdr-app/shared/activity.js";
import { decision, recorded } from "../herdr-app/shared/decision.js";

const SCRIPT = fileURLToPath(new URL("activity.mjs", import.meta.url));
const at = (day, hour = 12) => new Date(2026, 10, day, hour).toISOString();

function program(home, args, env = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      HC_TERMINAL_ID: "",
      HERDR_APP_HOME: join(home, "app"),
      ...env,
    },
  });
  return { ...r, rows: r.stdout.split("\n").filter(Boolean) };
}
const find = (home, ...args) => program(home, ["find", ...args]);
const found = (home, ...args) => find(home, "--json", ...args).rows.map((row) => JSON.parse(row));

function write(home, file, text, when) {
  const path = join(home, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  if (when) utimesSync(path, new Date(when), new Date(when));
}
// The days as they're written: each line goes to the file of its own day.
function log(home, lines) {
  for (const [day, its] of Map.groupBy(lines, (line) => dayOf(line.at)))
    write(home, `.local/state/activity/${dayFile(day)}`, `${its.map((line) => JSON.stringify(line)).join("\n")}\n`);
}
// What Docs writes down once a question is answered there.
function answered(home, { day, by, path, number, title, options, pick, note = "" }) {
  const ask = { id: number, key: `k${number}`, title, options, path: join(home, path).replaceAll("\\", "/") },
    said = { [ask.key]: { pick, note } };
  return {
    id: `answer-${number}`,
    kind: "decided",
    at: at(day),
    by,
    ...decision([ask], said),
    answers: recorded([ask], said, {}),
  };
}

// A shop that sells lamps, with a few of each kind of thing.
function shop() {
  const home = tempFolder("activity-find-");
  log(home, [
    {
      id: "ask-7",
      at: at(3, 9),
      asked: at(3, 9),
      ask: "next",
      title: "Can the basket keep my lamps overnight?",
      said: "i close the tab and its all gone, so annoying",
    },
    {
      id: "ask-7",
      at: at(4, 9),
      asked: at(3, 9),
      ask: "live",
      more: "The basket stays for 30 days",
      links: ["https://example.com/basket"],
    },
    { id: "ask-8", at: at(5, 9), asked: at(5, 9), ask: "next", title: "A dark header on the checkout" },
    { id: "ask-8", at: at(6, 9), asked: at(5, 9), ask: "not-doing", more: "It made the total hard to read" },
    { id: "ask-9", at: at(6, 10), asked: at(6, 10), ask: "dropped", title: "Confetti after paying" },
    answered(home, {
      day: 7,
      by: "receipts",
      path: "docs/receipts/plan.md",
      number: "20",
      title: "How long do we keep a receipt?",
      pick: "b",
      options: [
        { letter: "a", label: "One year", why: "Less to store" },
        { letter: "b", label: "Seven years", why: "The tax office asks for it" },
      ],
    }),
    answered(home, {
      day: 8,
      by: "receipts",
      path: "docs/receipts/plan.md",
      number: "21",
      title: "Which paper size?",
      pick: null,
      note: "show me both printed first",
      options: [
        { letter: "a", label: "A4" },
        { letter: "b", label: "Letter" },
      ],
    }),
    {
      id: "d1",
      at: at(9),
      kind: "decided",
      title: "Parcels go out with the green courier",
      more: "It beat the blue one, which lost two parcels in October.",
      by: "hq",
    },
    {
      id: "w1",
      at: at(10),
      kind: "wrong",
      title: "The invoice job sent every email twice",
      more: "It ran on two servers.",
    },
    {
      id: "s1",
      at: at(11),
      kind: "shipped",
      title: "Lamps can be sorted by price",
      links: ["https://example.com/commit/abc"],
    },
  ]);
  write(
    home,
    "docs/receipts/plan.md",
    "# Printing receipts\n\nVerdict: good, nothing for you\n\n## Where it stands\n\nDone.\n\n```sh\n# not a heading: marmalade\n```\n\n## Margins on thermal paper\n\nWide.\n\n## Settled\n\n- **3b.** Fold the logo away, since the ink ran out.\n",
    at(12),
  );
  write(
    home,
    "docs/shelves.md",
    "# New shelves\n\nVerdict: needs you: pick a wood\n\n## 1. Which wood?\n\n- **a. Walnut.** Recommended: it hides scratches.\n- **b. Birch.** It costs less.\n",
    at(13),
  );
  return home;
}

test("one search goes over requests, answers, the days and the docs", () => {
  const home = shop();
  for (const [words, kind, number, ended] of [
    ["basket overnight", "request", 7, /^live: The basket stays for 30 days/],
    ["annoying tab", "request", 7, /^live/], // Their own words.
    ["dark header", "request", 8, /^not-doing: It made the total hard/],
    ["confetti", "request", 9, /^dropped/],
    ["keep receipt", "answer", "20b", /^Seven years, over a, One year/],
    ["tax office", "answer", "20b", /^Seven years/], // Why it was offered.
    ["paper size", "answer", "21", /^sent back: show me both printed first/],
    ["green courier", "decided", undefined, /^It beat the blue one/],
    ["invoice twice", "wrong", undefined, /^It ran on two servers/],
    ["sorted price", "shipped", undefined, /^$/],
    ["thermal margins", "doc", undefined, /^good, nothing for you/],
    ["ink logo", "doc", undefined, /^3b\. Fold the logo away/], // A pick that's settled in the doc.
    ["walnut scratches", "doc", undefined, /^needs you: pick a wood/],
  ]) {
    const [first] = found(home, words);
    assert.equal(first?.kind, kind, words);
    assert.equal(first.number, number, words);
    assert.match(first.ended, ended, words);
  }
});

test("a line has what it is with its number, when, how it ended and its link", () => {
  const home = shop(),
    docs = join(home, "docs").replaceAll("\\", "/");
  assert.deepEqual(find(home, "basket").rows, [
    "request 7 | 2026-11-04 | Can the basket keep my lamps overnight? | live: The basket stays for 30 days | https://example.com/basket",
  ]);
  assert.deepEqual(find(home, "seven years").rows, [
    `answer 20b | 2026-11-07 | How long do we keep a receipt? | Seven years, over a, One year | ${docs}/receipts/plan.md`,
  ]);
  // A doc's link goes to the part that matched, as Docs opens it.
  assert.deepEqual(find(home, "thermal").rows, [
    `doc | 2026-11-12 | Printing receipts: Margins on thermal paper | good, nothing for you | ${docs}/receipts/plan.md#margins-on-thermal-paper`,
  ]);
  assert.match(find(home, "courier").rows[0], /^decided d1 \| 2026-11-09 \| Parcels go out/);
});

test("words match in any order, in another form, and with a slip", () => {
  const home = shop();
  for (const words of [
    "courier green parcels",
    "parcel couriers",
    "COURIER",
    "curier",
    "green couirer",
    "what did we decide about the courier",
  ])
    assert.equal(found(home, words)[0]?.id, "d1", words);
  // The forms are those the window's own search goes by.
  const forms = tempFolder("activity-find-");
  log(forms, [
    { id: "s", at: at(3), kind: "shipped", title: "Two stories a day" },
    { id: "w", at: at(4), kind: "shipped", title: "The news of the week" },
  ]);
  assert.equal(found(forms, "story")[0]?.id, "s");
  assert.notEqual(found(forms, "new story")[0]?.id, "w", "which is no form of new");
  // Most of the words are enough, and then it says that it's only near.
  const near = find(home, "green courier drone parcels");
  assert.match(near.rows[0], /^decided d1/);
  assert.match(near.stderr, /closest/);
  assert.equal(near.status, 0);
  assert.equal(find(home, "green courier").stderr, "");
});

test("the best match is first: in its name before in its story, and the newer of two as good", () => {
  const home = tempFolder("activity-find-");
  log(home, [
    { id: "story", at: at(9), kind: "shipped", title: "Something else", more: "The lantern is lit." },
    { id: "old", at: at(3), kind: "shipped", title: "The lantern is lit" },
    { id: "new", at: at(5), kind: "shipped", title: "The lantern is lit" },
    { id: "form", at: at(6), kind: "shipped", title: "Lanterns are lit" },
    { id: "inside", at: at(8), kind: "shipped", title: "Lanternfish swim by" },
  ]);
  write(home, "docs/lantern.md", "# The lantern is lit\n", at(4));
  assert.deepEqual(
    found(home, "lantern").map(({ id, kind }) => id ?? kind),
    ["form", "new", "doc", "old", "inside", "story"],
  );
});

test("a question sent back and answered since is found once, as answered", () => {
  const home = tempFolder("activity-find-"),
    said = (day, pick, note) =>
      answered(home, {
        day,
        by: "receipts",
        path: "docs/receipts/plan.md",
        number: "21",
        title: "Which paper size?",
        pick,
        note,
        options: [{ letter: "a", label: "A4" }],
      });
  log(home, [
    { ...said(8, null, "show me first"), id: "one" },
    { ...said(9, "a"), id: "two" },
  ]);
  const paper = () => found(home, "paper size").map(({ number, ended }) => [number, ended]);
  assert.deepEqual(paper(), [["21a", "A4"]]);
  // Answered in chat, only an entry's title says so.
  log(home, [{ ...said(8, null, "show me first"), id: "one" }]);
  write(home, `.local/state/activity/${dayFile(dayOf(at(9)))}`, "");
  log(home, [{ id: "chat", at: at(9), kind: "decided", title: "21a: A4", by: "receipts" }]);
  assert.deepEqual(paper(), [["21a", "A4"]]);
});

test("a number finds what has it, and not what only holds its digits", () => {
  const home = shop();
  assert.equal(found(home, "20")[0].number, "20b");
  assert.equal(found(home, "20b")[0].number, "20b");
  assert.equal(found(home, "request 7")[0].number, 7);
  assert.equal(found(home, "ask 7")[0].number, 7);
  assert.equal(found(home, "ask #7")[0].number, 7);
  assert.deepEqual(found(home, "Asks 7 basket"), found(home, "request 7 basket"));
  assert.equal(found(home, "7", "--kind", "request").length, 1);
  assert.equal(find(home, "2").status, 1);
});

test("--kind and --since narrow it, and a pick is a decision", () => {
  const home = shop();
  const kinds = (...args) => [...new Set(found(home, ...args).map(({ kind }) => kind))].sort();
  assert.deepEqual(kinds("receipt"), ["answer", "doc"]);
  assert.deepEqual(kinds("receipt", "--kind", "doc"), ["doc"]);
  assert.deepEqual(kinds("receipt", "--kind", "decided"), ["answer"]);
  assert.deepEqual(kinds("receipt", "--since", "2026-11-12"), ["doc"]);
  assert.equal(found(home, "seven years", "--since", "2026-11-07").length, 1);
  assert.equal(find(home, "seven years", "--since", "2026-11-08").status, 1);
  for (const bad of [["receipt", "--kind", "nope"], ["receipt", "--since", "soon"], ["receipt", "--most", "0"], []]) {
    const r = find(home, ...bad);
    assert.equal(r.status, 64, bad.join(" "));
    assert.match(r.stderr, /usage/);
  }
});

test("nothing found is said and exits 1, which no error does", () => {
  const home = shop();
  for (const args of [["zeppelin"], ["zeppelin", "--json"], ["marmalade"], ["confetti", "--kind", "doc"]]) {
    const r = find(home, ...args);
    assert.equal(r.status, 1, args.join(" "));
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /Nothing found/);
  }
  assert.equal(find(tempFolder("activity-find-"), "lamp").status, 1); // No log and no docs yet.
  const broken = tempFolder("activity-find-");
  write(broken, ".local/state/activity", "a file where the folder goes");
  assert.equal(find(broken, "lamp").status, 2);
});

test("a doc that counts from 1 again keeps what its first question 1 came to", () => {
  const home = tempFolder("activity-find-"),
    asked = (day, title, pick, options) => ({
      ...answered(home, { day, by: "x", path: "docs/x/plan.md", number: "1", title, pick, options }),
      id: `on-${day}`,
    });
  log(home, [
    asked(3, "Which courier for parcels?", "a", [
      { letter: "a", label: "The green bikes" },
      { letter: "b", label: "The blue vans" },
    ]),
    asked(12, "Which paper for receipts?", "b", [
      { letter: "a", label: "Plain" },
      { letter: "b", label: "Thermal" },
    ]),
  ]);
  for (const [words, ended, opens] of [
    ["green bikes", /^The green bikes, over b, The blue vans/, "on-3"],
    ["which courier", /^The green bikes/, "on-3"],
    ["receipts paper", /^Thermal/, "on-12"],
  ]) {
    const all = found(home, words);
    assert.equal(all.length, 1, words);
    assert.match(all[0].ended, ended);
    assert.equal(all[0].opens, `tc-docs.activity=${opens}`);
    assert.match(all[0].link, /docs\/x\/plan\.md$/);
  }
});

test("a number beside a hyphen is found, and one inside a date isn't", () => {
  const home = tempFolder("activity-find-");
  log(home, [
    { id: "a", at: at(3), kind: "shipped", title: "ABC-123 is live" },
    { id: "b", at: at(4), kind: "shipped", title: "Baskets stay for a 30-day period" },
    { id: "c", at: at(5), kind: "shipped", title: "Labels are in utf-8" },
    { id: "d", at: at(6), kind: "shipped", title: "The sale began on 2026-11-07" },
  ]);
  for (const [words, id] of [
    ["ABC-123", "a"],
    ["30-day", "b"],
    ["30 day", "b"],
    ["utf-8", "c"],
    ["2026-11-07", "d"],
  ])
    assert.deepEqual(
      found(home, words).map((one) => one.id),
      [id],
      words,
    );
  assert.equal(find(home, "7").status, 1);
  assert.equal(find(home, "11").status, 1);
  assert.equal(find(home, "2026").status, 1);
  assert.equal(find(home, "07").status, 1);
});

test("a link finds what has it, whole or by its number", () => {
  const home = tempFolder("activity-find-"),
    link = "https://example.com/shop/pull/4321";
  log(home, [
    { id: "a", at: at(3), kind: "shipped", title: "Lamps glow", links: [link] },
    {
      id: "b",
      at: at(4),
      kind: "shipped",
      title: "Lamps hum",
      links: ["https://example.com/", "https://example.com/shop/pull/4322"],
    },
    { id: "ask-5", at: at(5), asked: at(5), ask: "live", title: "Brighter lamps", links: [`${link}5`] },
  ]);
  write(home, "docs/x/plan.md", "# Shelves\n");
  write(home, "docs/x/plan-two.md", "# Shelves\n");
  const doc = join(home, "docs/x/plan.md").replaceAll("\\", "/");
  assert.deepEqual(
    found(home, doc).map((one) => one.link),
    [doc],
  );
  assert.deepEqual(
    found(home, "https://example.com/shop/pull/4322").map((one) => one.id),
    ["b"],
  );
  assert.deepEqual(
    found(home, "https://example.com/").map((one) => one.id),
    ["b"],
  );
  for (const words of ["4321", "pull/4321", link])
    assert.deepEqual(
      found(home, words).map((one) => one.id),
      ["a"],
      words,
    );
  assert.equal(found(home, "43215")[0].number, 5);
  assert.equal(find(home, "https").status, 1, "what every link has says nothing");
});

test("a slip is found in a story and in a doc's part, too", () => {
  const home = tempFolder("activity-find-");
  log(home, [{ id: "a", at: at(3), kind: "shipped", title: "Plain thing", more: "The courier lost two parcels." }]);
  write(
    home,
    "docs/x/plan.md",
    "# Printing\n\n## Settled\n\n- **1a.** Walnut shelves.\n\n## Margins on thermal paper\n\nWide.\n",
  );
  assert.equal(found(home, "couirer")[0]?.id, "a");
  assert.match(found(home, "wallnut")[0]?.ended ?? "", /Walnut shelves/);
  assert.match(found(home, "thermall")[0]?.link ?? "", /#margins-on-thermal-paper$/);
});

test("a doc's comments aren't searched, and its lists only where they hold picks", () => {
  const home = tempFolder("activity-find-");
  write(
    home,
    "docs/x/plan.md",
    "# Printing\n\n<!-- ## Tulips -->\n\n## Steps\n\n- **Walnut** first.\n\n## Settled\n\n- **1a.** Birch.\n",
  );
  assert.equal(find(home, "birch").status, 0);
  assert.equal(find(home, "walnut").status, 1);
  assert.equal(find(home, "tulips").status, 1);
  write(home, "docs/x/plan.md", "# Printing\n\n<!--\n## Tulips\n-->\n");
  assert.equal(find(home, "tulips").status, 1);
});

test("a word of a language that has no spaces is found inside a sentence", () => {
  const home = tempFolder("activity-find-");
  log(home, [{ id: "a", at: at(3), kind: "shipped", title: "カートの全文検索ページを追加" }]);
  assert.equal(found(home, "検索")[0]?.id, "a");
});

test("docs that can't be read are named, and nothing found there is no answer", () => {
  const home = tempFolder("activity-find-");
  log(home, [{ id: "a", at: at(3), kind: "shipped", title: "Lamps glow" }]);
  write(home, "docs", "a file where the folder goes");
  const none = find(home, "walnut");
  assert.equal(none.status, 2);
  assert.match(none.stderr, /couldn't read .*docs/i);
  const some = find(home, "lamps");
  assert.equal(some.status, 0);
  assert.match(some.stderr, /couldn't read .*docs/i);
  assert.equal(find(home, "walnut", "--kind", "shipped").status, 1);
});

test("--most says how many, and what's left out is said", () => {
  const home = tempFolder("activity-find-");
  log(
    home,
    Array.from({ length: 30 }, (_, i) => ({ id: `e${i}`, at: at(3), kind: "shipped", title: `Lamp ${i + 100}` })),
  );
  const r = find(home, "lamp", "--most", "7");
  assert.equal(r.rows.length, 7);
  assert.match(r.stderr, /23 more/);
});

test("--full has all of one, its report too", () => {
  const home = shop();
  write(home, ".local/state/activity/reports/2026-11-14-x.md", "The whole report about tulips.\n\nChecks: all ran.");
  log(home, [
    {
      id: "c1",
      at: at(14),
      closed: true,
      session: "s",
      sha: "a1",
      branch: "main",
      repo: "shop",
      title: "Tulips bloom",
      more: "They're red.",
      by: "garden",
      report: "2026-11-14-x.md",
    },
    {
      id: "push-a1",
      at: at(14, 13),
      push: "passed",
      session: "s",
      sha: "a1",
      branch: "main",
      repo: "shop",
      title: "feat: tulips",
      since: at(14, 11),
    },
  ]);
  const { stdout } = find(home, "tulips", "--full");
  assert.match(stdout, /They're red\./);
  assert.match(stdout, /The whole report about tulips\./);
  assert.match(stdout, /By garden/);
  // Its id finds just that one.
  assert.deepEqual(
    found(home, "c1").map(({ id }) => id),
    ["c1"],
  );
});

test("--full has each part once of what was pushed with a message for each commit", () => {
  const home = tempFolder("activity-find-"),
    its = { session: "s", sha: "a1", branch: "main", repo: "shop" };
  log(home, [
    { id: "c1", at: at(14), closed: true, ...its, title: "CI passed on the tulips, nothing left" },
    {
      ...{ id: "push-a1", at: at(14, 13), push: "passed", ...its, title: "feat: tulips", since: at(14, 11) },
      commits: [
        { sha: "a1", title: "feat: tulips", more: "Because the bulbs were cold.\nThey glow." },
        { sha: "a2", title: "feat: pots", more: "Clay." },
      ],
    },
  ]);
  const { stdout } = find(home, "tulips", "--full");
  assert.equal(stdout.split("Because the bulbs were cold.").length, 2);
  assert.match(stdout, /^They glow\.$/m);
  assert.match(stdout, /^Said last: CI passed on the tulips, nothing left$/m);
});

test("--open shows the best match in Herdr", () => {
  const home = shop(),
    bin = join(home, "bin"),
    told = join(home, "told");
  mkdirSync(bin);
  nodeAs(join(bin, "herdr-app"));
  // Node stands in for Herdr, and `do` is the script it runs.
  write(home, "do", `require("fs").appendFileSync(${JSON.stringify(told)}, process.argv[2] + "\\n")`);
  for (const words of ["courier", "thermal", "basket", "seven years", "receipt"]) {
    const r = spawnSync(process.execPath, [SCRIPT, "find", words, "--open"], {
      cwd: home,
      encoding: "utf8",
      env: { ...process.env, HOME: home, USERPROFILE: home, PATH: bin + delimiter + process.env.PATH },
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim().split("\n").length, 1, "and prints only that one");
  }
  const docs = join(home, "docs").replaceAll("\\", "/");
  assert.deepEqual(readFileSync(told, "utf8").trim().split("\n"), [
    "tc-docs.activity=d1",
    `tc-docs.read=${docs}/receipts/plan.md#margins-on-thermal-paper`,
    "tc-docs.page=home",
    "tc-docs.activity=answer-20",
    `tc-docs.read=${docs}/receipts/plan.md`,
  ]);
});

test("--help prints how each part is used, and does nothing else", () => {
  const home = tempFolder("activity-find-");
  for (const part of [
    "",
    "find",
    "times",
    "add",
    "answer",
    "ask",
    "summary",
    "ended",
    "said",
    "close",
    "pushed",
    "merged",
  ])
    for (const flag of ["--help", "-h"]) {
      const r = program(home, [part, flag].filter(Boolean));
      assert.equal(r.status, 0, `${part} ${r.stderr}`);
      assert.equal(r.stderr, "");
      assert.match(r.stdout, new RegExp(`^usage: activity ${part}`));
    }
  // After -- it's only words.
  assert.equal(program(home, ["add", "decided", "--", "--help"]).status, 0);
  assert.equal(found(home, "help")[0].title, "--help");
});
