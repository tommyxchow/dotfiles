import assert from "node:assert/strict";
import { test } from "node:test";
import { asksOf, entriesOf, linesIn } from "./activity.js";
import { askSays, behindSays, builtIn, dayText, dayTold, entrySays, knownIn, linesIn as many } from "./day-told.js";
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
    new Set(["The order page says when a parcel left", "Every invoice exports now"]),
  );
  assert.equal(all(told).find(({ title }) => title.startsWith("Every")).says, "The old button is gone.");
  assert.deepEqual(
    [told.counts, told.more],
    [{ live: 2, answered: 1 }, 1],
    "an answer changed nothing, so it's counted",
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

test("no scrap gets on: not a commit's words, a closing message's, a request's own, or half a sentence", () => {
  const commit = { change: "fix(cart): wait for the holder's note", title: "fix(cart): wait for the holder's note" },
    told = day([
      shipped("commit", "Wait for the holder's note", commit),
      { ...close("report", "I've finished reading, so this is the report"), ahead: 0 },
      close("built", "The cart opens twice as fast"),
      ask(1, "live", "Make the coupon rules shorter", "In your rules since 9:25am."),
      ask(2, "live", "Can the cart open faster?", "Committed as 3e20d91d2 on main."),
      ask(3, "live", "Coupons", "Two coupons can be used on one order."),
      ask(4, "live", "Coupons again", "Two coupons can be used on one order, on old carts too."),
    ]);
  assert.deepEqual(titles(told), ["Two coupons can be used on one order, on old carts too"], "and one thing once");
  assert.equal(told.more, 5);
  assert.deepEqual(new Set(told.unsaid.map(({ id }) => id)), new Set(["ask-1", "ask-2", "commit"]));
});

test("words written over an entry are its line, whatever its session closes with after that", () => {
  const its = { session: "s", by: "cart", repo: "shop", branch: "main", sha: "a1", ahead: 0 },
    told = day([
      { ...close("e1", "Both fixes are done"), ...its, id: "e1" },
      { id: "e1", at: at(11, 5), kind: "shipped", title: "The cart opens twice as fast" },
      { ...close("e1", "Nothing is left to do"), ...its, id: "e1", at: at(11, 20) },
    ]);
  assert.deepEqual(titles(told), ["The cart opens twice as fast"]);
});

test("work nobody asked for is shown to HQ in its session's words, or else its commit's", () => {
  assert.deepEqual(
    entrySays({ title: "Skip a redraw", change: "fix(cart): skip a redraw", last: "The cart opens twice as fast" }),
    {
      title: "The cart opens twice as fast",
      says: "",
    },
  );
  const found = entrySays({
    title: "Skip a redraw, and 2 more changes",
    change: "fix(cart): skip a redraw",
    last: "Both fixes are committed locally",
  });
  assert.deepEqual(found, { title: "Skip a redraw", says: "" });
  assert.equal(entrySays({ title: "The coupon test is fixed on main" }).title, "The coupon test is fixed");
});

test("work on a branch is counted before it merges, once for a session, and never while its request is still open", () => {
  const some = [
      close("coupons", "A coupon stays on the cart after a refresh"),
      { ...close("coupons", "Committed locally as 3e20d91d2 on me/coupons"), id: "coupons-2", at: at(12) },
      close("menu", "The menu knows who you are before it's drawn"),
    ],
    told = day(some, { working: ["menu"] });
  assert.deepEqual([titles(told), told.counts, told.more], [[], { built: 1 }, 1]);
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
  assert.equal(by[1].title, "Pull 1 does this", "what it's called on GitHub");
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
      push(4, "failed", 13),
    ]);
  const decided = all(told).find(({ kind }) => kind === "decided");
  assert.deepEqual([decided.title, decided.asked], ["The green one", "Cart: which button?"]);
  const failed = (it) =>
    all(it)
      .filter(({ title }) => title.startsWith("Checks failed"))
      .map(({ kind, title, says = "" }) => [kind, title, says]);
  assert.deepEqual(
    failed(told),
    [["wrong", "Checks failed on the last 2 pushes in shop", "Earlier ones pass now."]],
    "only what's still wrong is counted as that",
  );
  assert.deepEqual(failed(day([push(1, "passed", 10), push(2, "failed", 11)])), [
    ["wrong", "Checks failed on the last push in shop", ""],
  ]);
  assert.deepEqual(
    failed(day([push(1, "failed", 10), push(2, "failed", 11), push(3, "passed", 12)])),
    [],
    "once it all passes that's no news",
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
  assert.equal(day(some).counts.built, 1);
  some.push(shipped("b", "Two coupons work together", { by: "cart", at: at(13) }));
  assert.equal(day(some).counts.built, undefined, "and no more once something of it went live");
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

test("HQ is asked once for words on what went live and has none that make sense, with the command for each", () => {
  const eight = Array.from({ length: 8 }, (_, i) => shipped(`s${i}`, `Part ${i} of the cart`, { by: `s${i}` })),
    told = day([
      ...eight,
      ask(7, "live", "Coupons", "In your rules since 9:25am"),
      close("z", "Both fixes are committed locally"),
    ]),
    offer = behindSays(told, null, () => "9am"),
    says = offer.says.join("\n");
  assert.match(says, /^Today has 9 things and no words of yours yet/);
  for (const text of [behindSays(day(eight), null, () => "9am").says.join("\n"), says])
    for (let i = 0; i < 8; i++) assert.ok(text.includes(`--id s${i} --at same`), `missing command for s${i}`);
  assert.match(says, /activity ask 7 live/);
  assert.doesNotMatch(says, /--id z /);
  assert.equal(offer.offered.length, 9);
  const known = knownIn(told, new Set(offer.offered));
  assert.equal(
    behindSays(told, { at: 0, known }, () => "9am"),
    null,
  );
});

test("what's still wrong comes before what went live", () => {
  const told = day([
    shipped("a", "Pots come in four colors", { by: "a", areas: ["stock"], change: "feat(stock): colors" }),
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
  assert.deepEqual(
    all(told).map(({ kind }) => kind),
    ["wrong", "live"],
  );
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
