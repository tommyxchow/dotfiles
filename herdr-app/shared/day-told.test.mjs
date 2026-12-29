import assert from "node:assert/strict";
import { test } from "node:test";
import { asksOf, entriesOf, linesIn } from "./activity.js";
import {
  FULL,
  askSays,
  behindSays,
  builtIn,
  countsSay,
  dayText,
  dayTold,
  entrySays,
  foldOf,
  linesIn as many,
  tableIn,
} from "./day-told.js";
import { storiesWith } from "./stories.js";

const began = new Date(2026, 11, 22, 5).getTime(),
  at = (hour, minute = 0) => new Date(2026, 11, 22, hour, minute).toISOString();
const linesFrom = (some) => linesIn([some.map((one) => JSON.stringify(one)).join("\n")]);
// A day as the log has it, all the way through what reads the log.
function day(some, more = {}) {
  const lines = linesFrom(some),
    entries = entriesOf(lines);
  return dayTold({
    ...storiesWith({ entries, asks: asksOf(lines) }),
    built: builtIn(
      lines.filter(({ closed }) => closed),
      entries,
      began,
    ),
    began,
    ...more,
  });
}
const ask = (n, stands, title, more, extra = {}) => ({
  id: `ask-${n}`,
  asked: at(8, n),
  at: at(9, n),
  ask: stands,
  title,
  ...(more && { more }),
  ...extra,
});
const close = (id, title, extra = {}) => ({
  id,
  at: at(11),
  closed: true,
  session: `s-${id}`,
  by: id,
  repo: "shop",
  branch: `me/${id}`,
  sha: `${id}0000001`,
  ahead: 1,
  title,
  ...extra,
});
const all = ({ groups }) => groups.flatMap(({ lines }) => lines);
const titles = (told) => all(told).map(({ title }) => title);

test("each request a session finished has a line of its own, however many it had", () => {
  const told = day([
    ask(1, "live", "Orders say when a parcel left", "The order page says when a parcel left", { by: "orders" }),
    ask(2, "live", "Invoices export", "Every invoice exports now. The old button is gone.", { by: "orders" }),
    ask(3, "answered", "Can the cart hold 100 plants?", "Yes, up to 250 of one kind.", { by: "orders" }),
  ]);
  assert.deepEqual(
    new Set(titles(told)),
    new Set(["The order page says when a parcel left", "Every invoice exports now", "Yes, up to 250 of one kind"]),
  );
  assert.equal(all(told).find(({ title }) => title.startsWith("Every")).says, "The old button is gone.");
  assert.equal(all(told).find(({ kind }) => kind === "answered").asked, "Can the cart hold 100 plants?");
  assert.deepEqual(
    countsSay(told.counts).map(({ says }) => says),
    ["2 changes live", "1 answer"],
  );
});

test("words that only say how it got there give way to the request", () => {
  for (const more of [
    "Installed on Windows and pushed to `main`",
    "Live on `main` at 72b1c4fb4",
    "Windows CI passed",
    "All six review findings are fixed and installed",
  ])
    assert.equal(askSays({ title: "The menu stops jumping", more }).title, "The menu stops jumping");
  assert.equal(
    askSays({ title: "x", more: "All 27 plants can be told apart at a glance" }).title,
    "All 27 plants can be told apart at a glance",
  );
});

test("work nobody asked for says what its session said, and is marked where only a commit says it", () => {
  assert.deepEqual(
    entrySays({ title: "Skip a redraw", change: "fix(cart): skip a redraw", last: "The cart opens twice as fast" }),
    {
      title: "The cart opens twice as fast",
      says: "",
    },
  );
  const rough = entrySays({
    title: "Skip a redraw, and 2 more changes",
    change: "fix(cart): skip a redraw",
    last: "Both fixes are committed locally",
  });
  assert.deepEqual(rough, { title: "Skip a redraw", says: "", rough: true });
  assert.equal(entrySays({ title: "The coupon test is fixed on main" }).title, "The coupon test is fixed");
});

test("work on a branch is told before it merges, once for a session, and never while its request is still open", () => {
  const some = [
      close("coupons", "A coupon stays on the cart after a refresh"),
      { ...close("coupons", "Committed locally as 3e20d91d2 on me/coupons"), id: "coupons-2", at: at(12) },
      close("menu", "The menu knows who you are before it's drawn"),
    ],
    told = day(some, { working: ["menu"] });
  assert.deepEqual(titles(told), ["A coupon stays on the cart after a refresh"]);
  assert.equal(all(told)[0].kind, "built");
  assert.equal(all(told)[0].at, Date.parse(at(12)), "with where it ended up");
});

test("a pull request, its branch's work and its merge are one line, and a review is told", () => {
  const pull = (n, extra) => ({
      number: n,
      url: `https://git.example.com/acme/shop/pull/${n}`,
      title: `feat(cart): pull ${n} does this`,
      repo: "shop",
      state: "open",
      at: Date.parse(at(13)),
      opened: Date.parse(at(12)),
      ...extra,
    }),
    told = day([close("coupons", "A coupon stays on the cart after a refresh")], {
      pulls: [
        pull(1, { mine: true, branch: "me/coupons", stands: "approved" }),
        pull(2, { mine: true, state: "merged", merged: Date.parse(at(14)) }),
        pull(3, { by: "Sam", reviewed: { at: Date.parse(at(10)), state: "CHANGES_REQUESTED" } }),
        pull(4, { mine: true, opened: began - 9e8, at: began - 9e8 }),
      ],
    });
  const by = Object.fromEntries(all(told).map((one) => [one.number, one]));
  assert.deepEqual(Object.keys(by), ["1", "2", "3"], "one nobody touched today is no news");
  assert.equal(by[1].title, "A coupon stays on the cart after a refresh");
  assert.deepEqual(
    [by[1].kind, by[1].note, by[2].kind, by[3].kind, by[3].note],
    ["built", "Approved", "live", "reviewed", "Asked for changes for Sam"],
  );
  assert.equal(by[2].title, "Pull 2 does this");
});

test("a merge the log has already isn't told again from GitHub", () => {
  const url = "https://github.com/me/shop/pull/7",
    merged = { id: "m1", at: at(12), kind: "shipped", merged: url, title: "Every invoice exports now", repo: "shop" },
    told = day([merged], {
      pulls: [
        {
          url,
          number: 7,
          title: "Every invoice exports now",
          repo: "shop",
          mine: true,
          state: "merged",
          merged: Date.parse(at(12)),
        },
      ],
    });
  assert.equal(many(told), 1);
});

test("a decision has its question, and failed checks are one line however many", () => {
  const push = (n, how, when) => ({
      id: `push-${n}`,
      at: at(when),
      push: how,
      repo: "shop",
      branch: "main",
      sha: `${n}abcdef0`,
      since: at(when),
      commits: [{ sha: `${n}abcdef0`, title: "fix(cart): one" }],
    }),
    told = day([
      {
        id: "d1",
        at: at(10),
        kind: "decided",
        title: "4b",
        answers: [
          {
            id: "4",
            key: "4",
            title: "Cart: which button?",
            pick: "b",
            says: "The green one",
            over: [{ says: "The grey one" }],
          },
        ],
      },
      push(1, "failed", 10),
      push(2, "passed", 11),
      push(3, "failed", 12),
      push(4, "passed", 13),
    ]);
  const decided = all(told).find(({ kind }) => kind === "decided");
  assert.deepEqual([decided.title, decided.asked], ["The green one", "Cart: which button?"]);
  const wrong = all(told).filter(({ title }) => title.startsWith("Checks failed"));
  assert.deepEqual(
    wrong.map(({ kind, title }) => [kind, title]),
    [["fixed", "Checks failed on 2 pushes in shop"]],
  );
});

test("another repo's rules aren't HQ's, and a lone small line says where it was", () => {
  const shipped = (id, repo, change, extra = {}) => ({
      id,
      at: at(12),
      kind: "shipped",
      title: `${id} is easier to find now`,
      by: id,
      repo,
      areas: [],
      ...extra,
      change,
    }),
    told = day([shipped("Checkout rules", "shop"), shipped("Cart menu", "shop"), shipped("Billing help", "billing")]);
  assert.ok(!told.groups.some(({ name }) => /HQ|Look and feel/.test(name)), told.groups.map(({ name }) => name).join());
});

test("a day that fits folds nothing, and a full one says how many of what it folds", () => {
  const line = (n, main, kind = "live") => ({ id: `${n}`, title: `Line ${n}`, kind, ...(main && { main }) }),
    group = {
      lines: [line(1, true), line(2, true), line(3), line(4), line(5, false, "decided"), line(6, false, "fixed")],
    };
  assert.equal(foldOf(group, false).folded.length, 0);
  const { shown, folded, says } = foldOf(group, true);
  assert.equal(shown.length + folded.length, group.lines.length, "nothing is left out");
  assert.equal(says, "4 more: 2 changes, 1 decision, 1 problem fixed");
  const small = { lines: [line(1), line(2), line(3), line(4), line(5)] };
  assert.equal(foldOf(small, true).shown.length, 3, "a heading never stands over nothing");
  assert.equal(foldOf({ lines: small.lines.slice(1) }, true).folded.length, 0, "and hides no lone line");
  assert.equal(foldOf({ lines: [line(1, true), line(2)] }, true).folded.length, 0, "one small line isn't worth a fold");
  assert.ok(FULL > 20);
});

test("in Markdown every line is there, with its picture and nothing marked by accident", () => {
  const text = dayText(
    {
      groups: [
        {
          name: "Cart",
          lines: [
            {
              title: "It [works]",
              says: "All of it.",
              picture: { src: "../a.png", was: "../b.png" },
              link: "../cart/plan.md",
            },
            { title: "Green", asked: "Which button?", kind: "decided" },
          ],
        },
      ],
    },
    { literal: (words) => words.replace(/[[\]]/g, "\\$&"), address: (to) => to },
  );
  assert.equal(
    text,
    "### Cart\n\n- [It \\[works\\]](../cart/plan.md). All of it.\n- Which button? Green\n\n![Before](../b.png) ![After](../a.png)",
  );
});

test("a report's small table of numbers can stand for a picture, and one of commits can't", () => {
  assert.deepEqual(tableIn("Words\n\n| | Before | Now |\n|---|---:|---|\n| **Opens in** | 5.7 s | 1.8 s |\n"), {
    rows: [
      ["", "Before", "Now"],
      ["Opens in", "5.7 s", "1.8 s"],
    ],
  });
  assert.equal(tableIn("| Fix | Commit |\n|---|---|\n| Menu | `1039feb68` |\n"), null);
  assert.equal(tableIn("| a | b |\n|---|---|\n| yes | no |\n"), null);
});

test("a usage limit is over once something went live after it", () => {
  const limit = { id: "limit-2026-12-22", at: at(9), kind: "wrong", title: "The usage limit stopped work" },
    after = { id: "z", at: at(12), kind: "shipped", title: "The cart opens twice as fast", by: "z", repo: "shop" };
  assert.equal(all(day([limit]))[0].kind, "wrong");
  assert.equal(all(day([limit, after])).find(({ id }) => id === limit.id).kind, "fixed");
});

const shipped = (id, title, extra = {}) => ({ id, at: at(10), kind: "shipped", title, repo: "shop", ...extra });
const before = (hour) => new Date(2026, 11, 21, hour).toISOString();

test("a request finished today counts, also when its session last shipped something yesterday", () => {
  const told = day([
    shipped("old", "Old work is live", { by: "orders", at: before(16) }),
    ask(1, "live", "Orders say when a parcel left", "The order page says when a parcel left", { by: "orders" }),
  ]);
  assert.deepEqual(titles(told), ["The order page says when a parcel left"]);
});

test("what a session shipped beside its request has a line too", () => {
  const told = day([
    shipped("a", "The cart opens twice as fast", { by: "cart", at: at(9, 1) }),
    shipped("b", "Pots come in four colors", { by: "cart", at: at(15) }),
    ask(1, "live", "Make the cart faster", "The cart opens in half the time now", { by: "cart" }),
  ]);
  assert.deepEqual(new Set(titles(told)), new Set(["The cart opens in half the time now", "Pots come in four colors"]));
});

test("work on a branch waits, also when its session had something else go live before it", () => {
  const some = [
    shipped("a", "The cart opens twice as fast", { by: "cart", at: at(9) }),
    close("cart", "Two coupons can be used on one order", { at: at(12) }),
  ];
  assert.equal(all(day(some)).find(({ kind }) => kind === "built")?.title, "Two coupons can be used on one order");
  some.push(shipped("b", "Two coupons work", { by: "cart", at: at(13) }));
  assert.equal(
    all(day(some)).filter(({ kind }) => kind === "built").length,
    0,
    "and no more once something of it went live",
  );
});

const pull = (repo, number, extra = {}) => ({
  url: `https://git.example.com/acme/${repo}/pull/${number}`,
  number,
  title: "chore(deps): bump lodash from 4 to 5",
  repo,
  branch: "me/lodash",
  state: "merged",
  mine: true,
  opened: Date.parse(at(9)),
  at: Date.parse(at(10)),
  merged: Date.parse(at(10)),
  ...extra,
});

test("the same title in three repos is three pull requests, and one that a request links is told by that", () => {
  const told = day([], { pulls: [pull("shop", 1), pull("billing", 2), pull("mail", 3)] });
  assert.equal(told.counts.live, 3);
  const linked = day([ask(1, "live", "Bump lodash", "Lodash is on 5", { by: "deps", links: [pull("shop", 1).url] })], {
    pulls: [pull("shop", 1)],
  });
  assert.deepEqual(titles(linked), ["Lodash is on 5"]);
});

test("two sessions on one branch are its one pull request", () => {
  const told = day(
    [
      close("one", "Two coupons can be used on one order", { branch: "me/x" }),
      close("two", "Coupons add up in the cart", { branch: "me/x" }),
    ],
    { pulls: [pull("shop", 1, { branch: "me/x", state: "open", merged: undefined })] },
  );
  assert.equal(all(told).length, 1);
});

test("HQ is only asked to reword what it can: a line of its own in the log", () => {
  const told = day([
    ...Array.from({ length: 8 }, (_, i) =>
      shipped(`s${i}`, `feat(cart): add part ${i}`, { by: `s${i}`, change: `feat(cart): add part ${i}` }),
    ),
    close("z", "Both fixes are committed locally"),
  ]);
  const says = behindSays(told, null, () => "9am").join("\n");
  assert.match(says, /^Today has 9 things and no words of yours yet/);
  assert.match(says, /--id s\d --at same/);
  assert.doesNotMatch(says, /--id z /);
});

test("what's still wrong comes near the top, what went live before what waits, and leftovers last", () => {
  const told = day([
    shipped("a", "Pots come in four colors", { by: "a", areas: ["stock"], change: "feat(stock): colors" }),
    close("b", "Two coupons can be used on one order", { at: at(16) }),
    {
      id: "w",
      at: at(9),
      kind: "wrong",
      title: "Two orders were charged twice",
      repo: "shop",
      by: "pay",
      areas: ["checkout"],
    },
  ]);
  const lines = all(told);
  assert.ok(lines.findIndex(({ kind }) => kind === "live") < lines.findIndex(({ kind }) => kind === "built"));
  assert.equal(lines[0].kind, "wrong");
});

test("a file the backup keeps to this computer isn't named in the day, which the backup sends", () => {
  const note = {
    id: "kept",
    at: at(9),
    kind: "wrong",
    title: "1 file stays out of the copy on GitHub",
    more: "docs/keys/a.md",
    by: "docs-backup",
  };
  assert.deepEqual(titles(day([note])), []);
  assert.equal(day([note]).counts.wrong ?? 0, 0);
  assert.deepEqual(
    titles(day([note, { ...note, id: "own", title: "The backup lost a file", report: "2026-12-22-own.md" }])),
    ["The backup lost a file"],
  );
});
