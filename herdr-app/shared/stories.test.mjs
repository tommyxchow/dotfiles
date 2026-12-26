import { test } from "node:test";
import assert from "node:assert/strict";
import { asksOf, entriesOf, linesIn, summariesOf } from "./activity.js";
import { decision, recorded } from "./decision.js";
import {
  headlineDue,
  headlineOf,
  stillSays,
  wordsOn,
  decisionsOf,
  eventsOf,
  holds,
  pickedOf,
  placesOf,
  restSays,
  storiesOf,
  storiesSoon,
} from "./stories.js";

// Lines as the log has them, so what reads them is the log's own reader.
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const logOf = (...lines) => {
  const read = linesIn([lines.map((line) => JSON.stringify(line)).join("\n")]);
  return { entries: entriesOf(read), asks: asksOf(read) };
};
const shipped = (id, when, title, more = {}) => ({ id, at: when, kind: "shipped", title, ...more });
const asked = (number, when, title, by, more = {}) => ({
  id: `ask-${number}`,
  at: when,
  asked: when,
  ask: "working",
  title,
  by,
  ...more,
});
const live = (number, first, when, more) => ({ id: `ask-${number}`, asked: first, at: when, ask: "live", more });
const decided = (id, when, by, ...answers) => ({ id, at: when, kind: "decided", title: `Answer ${id}`, by, answers });
const card = { id: "192", key: "c", title: "Which usage card?", who: "usage" };
const brief = ({ day, title, says, kind, place }) => ({ day, title, says, kind, place });

test("what was asked, picked and shipped by one session in a day is one story, titled with what came of it", () => {
  const log = logOf(
    asked(7, at(23, 23, 4), "Show my usage as one ring", "usage"),
    decided("d", at(23, 23, 30), "usage", { ...card, pick: "a", says: "one ring", why: "It reads at a glance." }),
    shipped("s", at(23, 23, 50), "The card counts the whole PC, and 3 more changes", { by: "usage" }),
    shipped("o", at(23, 9), "Tests run side by side", { by: "ci" }),
    live(7, at(23, 23, 4), at(24, 0, 20), "The ring fills as the week goes"),
  );
  const [one, other, ...rest] = storiesOf(log);
  assert.deepEqual(rest, []);
  assert.deepEqual(
    brief(one),
    {
      day: "2026-12-23",
      title: "The ring fills as the week goes",
      says: "",
      kind: "shipped",
      place: "Sidebar",
    },
    "marked live past midnight, it stays with the day its work was",
  );
  assert.deepEqual(
    eventsOf(one).map(({ what, words }) => [what, words]),
    [
      ["You asked", "Show my usage as one ring"],
      ["You decided", "Which usage card?"],
      ["Went live", "The card counts the whole PC"],
    ],
  );
  assert.equal(other.title, "Tests run side by side");
  assert.ok(holds(one, "s") && holds(one, "d") && !holds(one, "o"), "each of its entries leads to it");
});

test("an open row doesn't say its title twice, whatever case it starts in", () => {
  const [story] = storiesOf(
    logOf(
      asked(2, at(23, 9), "Shorter cards", "nav"),
      live(2, at(23, 9), at(23, 11), "tommychow.com stops cards at 720px. They scroll."),
    ),
  );
  assert.equal(story.title, "tommychow.com stops cards at 720px");
  assert.equal(eventsOf(story).find(({ ask }) => ask).left, "They scroll.");
});

test("what HQ did itself is a story for each thing, and one whose outcome only says it's live is what shipped", () => {
  const stories = storiesOf(
    logOf(
      shipped("a", at(23, 9), "One", { by: "hq" }),
      shipped("b", at(23, 10), "Two"),
      asked(8, at(23, 8), "Make tabs calmer", "tabs"),
      shipped("t", at(23, 11), "Tabs fade in", { by: "tabs" }),
      live(8, at(23, 8), at(23, 12), "On your screen now"),
    ),
  );
  assert.deepEqual(
    stories.map(({ title, says }) => [title, says]),
    [
      ["Tabs fade in", ""],
      ["Two", ""],
      ["One", ""],
    ],
  );
});

test("what failed and still stands marks its story, and what was asked and only looked into isn't marked as live", () => {
  const wrong = (id, when, by) => ({ id, at: when, kind: "wrong", title: "CI failed", by });
  const log = logOf(
    shipped("a", at(23, 9), "Tabs fade in", { by: "tabs" }),
    wrong("aw", at(23, 10), "tabs"),
    wrong("bw", at(23, 9), "docs"),
    shipped("b", at(23, 10, 30), "Docs open fast", { by: "docs" }),
    asked(9, at(23, 8), "Which font is newest?", "fonts"),
    { ...live(9, at(23, 8), at(23, 11), "Already the newest"), ask: "answered" },
    shipped("c", at(23, 12), "Newest", { by: "last" }),
  );
  const stories = storiesOf(log);
  assert.deepEqual(
    stories.map(({ title, kind }) => [title, kind]),
    [
      ["Newest", "shipped"],
      ["Which font is newest?", "done"],
      ["Docs open fast", "shipped"],
      ["Tabs fade in", "wrong"],
    ],
  );
});

test("a story stays marked while main is red, also when an older push's slower run passes after", () => {
  const push = (id, went, began, ended) => ({
      ...{ id: `push-${id}`, push: went, sha: `${id}`.repeat(10), title: `fix: ${id}`, session: "s", by: "nav" },
      ...{ repo: "shop", branch: "main", at: at(23, 9, ended), since: at(23, 9, began) },
      links: [`https://github.com/me/shop/actions/runs/${ended}`],
    }),
    close = { id: "c", at: at(23, 9, 2), closed: true, session: "s", by: "nav", repo: "shop", title: "Bills go out" },
    kindOf = (...lines) => storiesOf(logOf(...lines))[0].kind;
  const lines = [{ ...close, sha: "a".repeat(10) }, push("b", "failed", 5, 10), push("a", "passed", 1, 20)];
  assert.equal(kindOf(...lines), "wrong");
  assert.equal(kindOf(...lines, push("c", "passed", 25, 30)), "shipped", "a newer one puts it right");
});

test("a question answered again is as it stands now, and one sent back isn't decided until it's answered", () => {
  const ask = { id: "186", key: "c", title: "Which card?" },
    a = { ...ask, pick: "a", says: "one ring", why: "Less to read." },
    b = { ...ask, pick: "b", says: "bars" },
    back = { ...ask, note: "show me bigger", back: true };
  const now = (...answers) =>
    decisionsOf(logOf(...answers.map((one, i) => decided(`${i}`, at(21 + i, 9), "nav", one))).entries).map((one) => [
      pickedOf(one).won,
      one.why,
      new Date(one.at).getDate(),
      one.entries.length,
    ]);
  assert.deepEqual(now(a, b), [["Bars", "", 22, 2]]);
  assert.deepEqual(now(back), [["Sent back: \u201cshow me bigger\u201d", "", 21, 1]]);
  assert.deepEqual(now(back, a), [["One ring", "Less to read.", 22, 2]]);
  assert.deepEqual(now(a, back)[0][0], "Sent back: \u201cshow me bigger\u201d");
  assert.deepEqual(now(back, { ...back, note: "now too big" }), [["Sent back: \u201cnow too big\u201d", "", 22, 2]]);
  const own = (note) => ({ ...ask, note });
  assert.equal(now(own("yes ship it"), own("no, hold it"))[0][0], "\u201cno, hold it\u201d");
  assert.equal(now(a, own("no, hold it"))[0][0], "\u201cno, hold it\u201d");
  assert.deepEqual(
    now(own("yes ship it"), own("yes ship it"))[0],
    ["\u201cyes ship it\u201d", "", 21, 2],
    "written down again",
  );
  const asking = { ...a, note: "is this the best one?" },
    [relayed] = decisionsOf(
      logOf(
        decided("1", at(21, 9), "nav", asking),
        decided("2", at(22, 9), "hq", { ...back, note: "Picked a and asked if it's the best" }),
      ).entries,
    );
  assert.deepEqual([relayed.pick, relayed.note], ["a", "is this the best one?"], "HQ's words aren't theirs");
  assert.deepEqual(
    now(a, { ...back, note: "186a" }),
    [["One ring", "Less to read.", 21, 2]],
    "its letter typed is a pick",
  );
});

test("two questions that got the same number are two decisions, and one HQ wrote down in its own words is one", () => {
  const one = { id: "12", key: "x", title: "Which card?", pick: "a", says: "one ring" },
    other = { id: "12", key: "y", title: "Where does Send go?", pick: "b", says: "below" };
  const titles = (...lines) => decisionsOf(logOf(...lines).entries).map(({ title }) => title);
  assert.deepEqual(titles(decided("1", at(22, 9), "alpha", one), decided("2", at(22, 10), "beta", other)), [
    "Where does Send go?",
    "Which card?",
  ]);
  const relayed = { ...one, key: "z", title: "Which of the cards?" };
  assert.equal(titles(decided("1", at(22, 9), "alpha", one), decided("2", at(22, 10), "hq", relayed)).length, 1);
  assert.equal(titles(decided("1", at(20, 9), "alpha", one), decided("2", at(22, 10), "hq", other)).length, 2);
  const plain = (id, by, title, more = "") => ({ id, at: at(22, 11), kind: "decided", by, title, more });
  assert.equal(titles(plain("1", "alpha", "1a: Keep the bar"), plain("2", "beta", "1b: Drop the tests")).length, 2);
  const [again] = decisionsOf(
    logOf(decided("1", at(22, 9), "hq", one), plain("2", "hq", "12a: One ring", "It reads fast.\nAnd it fits."))
      .entries,
  );
  assert.deepEqual([again.why, again.entries.map(({ id }) => id)], ["It reads fast. And it fits.", ["1", "2"]]);
});

test("a pick changed in chat and written down by its title is the pick, from the day it changed", () => {
  const ask = { id: "186", key: "c", title: "Which card?" },
    docs = decided("1", at(21, 9), "hq", { ...ask, pick: "a", says: "one ring", why: "Less to read." }),
    typed = (id, day, title, more = "") => ({ id, at: at(day, 9), kind: "decided", by: "hq", title, more });
  const now = (...lines) =>
    decisionsOf(logOf(...lines).entries).map((one) => [
      ...[one.title, pickedOf(one).won, one.why],
      ...[new Date(one.at).getDate(), one.entries.length],
    ]);
  assert.deepEqual(now(docs, typed("2", 22, "186b: Bars", "They show both.")), [
    ["Which card?", "Bars", "They show both.", 22, 2],
  ]);
  assert.deepEqual(now(docs, typed("2", 22, "186A: One ring")), [["Which card?", "One ring", "Less to read.", 21, 2]]);
  assert.deepEqual(
    now(docs, typed("2", 22, "186b: Bars"), typed("3", 23, "186a: One ring after all")),
    [["Which card?", "One ring after all", "", 23, 3]],
    "and changed back",
  );
  assert.deepEqual(
    now(typed("1", 21, "186a: One ring", "Less to read."), typed("2", 22, "186b: Bars")),
    [["Bars", "", "", 22, 2]],
    "with no question known, its words are the title",
  );
  assert.deepEqual(
    now(typed("0", 21, "186b: Bars", "They show both."), { ...docs, at: at(22, 9) }),
    [["Which card?", "One ring", "Less to read.", 22, 2]],
    "or first by its title and then in Docs",
  );
  const own = decided("1", at(21, 9), "hq", { ...ask, note: "something in between" });
  assert.deepEqual(now(own, typed("2", 22, "186b: Bars"))[0], ["Which card?", "Bars", "", 21, 2], "in your own words");
  const other = decided("0", at(21, 8), "hq", { id: "187", key: "d", title: "Which color?", pick: "a", says: "red" });
  assert.deepEqual(
    now(docs, other, typed("2", 22, "186b and 187b: Bars; Blue"))
      .map(([title, won]) => [title, won])
      .sort(),
    [
      ["Which card?", "Bars"],
      ["Which color?", "Blue"],
    ],
    "two at once",
  );
  // A session can write down one HQ asked. A doc's own numbers start over, so an old question 1 is another.
  const by = (line, name) => ({ ...line, by: name });
  assert.equal(now(docs, by(typed("2", 22, "186b: Bars"), "nav"))[0][1], "Bars");
  const twenty = (id) => decided("1", at(21, 9), "hq", { ...ask, id, pick: "a", says: "one ring" });
  assert.equal(now(twenty("20"), by(typed("2", 22, "20b: Bars"), "nav")).length, 2, "a doc can have a 20 too");
  const one = by(twenty("1"), "nav");
  assert.equal(now(one, by(typed("2", 23, "1b: Serif headings"), "nav")).length, 2);
  assert.deepEqual(now(one, { ...by(typed("2", 21, "1b: Bars"), "nav"), at: at(21, 10) })[0][1], "Bars");
  const back = decided("1", at(21, 9), "hq", { ...ask, note: "show me bigger", back: true });
  assert.deepEqual(now(back, typed("2", 22, "186a: One ring")), [["Which card?", "One ring", "", 22, 2]]);
});

test("a story that stands open stays the same one once its session ships", () => {
  const pick = decided("d", at(23, 9), "nav", { ...card, pick: "a", says: "one ring" }),
    shop = shipped("a", at(23, 10), "Shop work", { by: "nav", repo: "shop" }),
    billing = shipped("b", at(23, 12), "Billing work", { by: "nav", repo: "billing" });
  const [{ id }] = storiesOf(logOf(pick));
  for (const lines of [
    [pick, shop],
    [pick, shop, billing],
  ])
    assert.deepEqual(
      storiesOf(logOf(...lines))
        .filter((story) => holds(story, id))
        .map(({ repo }) => repo),
      ["shop"],
    );
});

test("a session that worked in two repos has a story in each, and a day older than the log goes has none", () => {
  const log = logOf(
    shipped("old", at(20, 9), "Before", { by: "nav", repo: "shop" }),
    shipped("a", at(23, 9), "Shop work", { by: "nav", repo: "shop" }),
    decided("d", at(23, 9, 5), "nav", { ...card, pick: "a", says: "one ring" }),
    shipped("b", at(23, 12), "Billing work", { by: "nav", repo: "billing" }),
    asked(7, at(23, 11), "Send the bills", "nav"),
    live(7, at(23, 11), at(23, 12, 5), "They go out"),
  );
  assert.deepEqual(
    storiesOf({ ...log, since: Date.parse(at(21, 0)) }).map(({ id, repo, title, decisions }) => [
      ...[id, repo, title],
      decisions.length,
    ]),
    [
      ["2026-12-23/nav@billing", "billing", "Billing work", 0],
      ["2026-12-23/nav@shop", "shop", "Shop work", 1],
    ],
  );
});

test("a request goes in a story of the project it says it's for, whatever else its session did that day", () => {
  const log = logOf(
    shipped("a", at(23, 9), "Shop work", { by: "nav", repo: "shop" }),
    asked(7, at(23, 11), "Sort the recipes", "nav", { project: "recipes" }),
    { id: "ask-7", asked: at(23, 11), at: at(23, 12), ask: "answered", more: "They sort by name" },
  );
  assert.deepEqual(
    storiesOf(log).map(({ repo, asks }) => [repo, asks.length]),
    [
      ["recipes", 1],
      ["shop", 0],
    ],
  );
});

test("where a request only links somewhere, its session's own story comes first", () => {
  const askIn = ({ project, links }) => project ?? (links?.length ? "bun" : null),
    bug = { links: ["https://github.com/oven-sh/bun/issues/123"] },
    log = (...more) => ({
      ...logOf(
        asked(7, at(23, 11), "Work around the bug", "nav", bug),
        { id: "ask-7", asked: at(23, 11), at: at(23, 12), ask: "answered", more: "It's worked around", ...bug },
        ...more,
      ),
      askIn,
    }),
    told = (log) => storiesOf(log).map(({ project, repo, asks }) => [project, repo, asks.length]);
  assert.deepEqual(told(log(shipped("a", at(23, 9), "Pages open", { by: "nav", repo: "dotfiles" }))), [
    ["dotfiles", "dotfiles", 1],
  ]);
  assert.deepEqual(told(log()), [["bun", "bun", 1]], "with nothing of its session's it's where the links go");
});

test("a question is one decision however often its answer was written down, and keeps the reason", () => {
  // As Docs writes one down.
  const rings = {
      ...card,
      options: [
        { letter: "a", label: "one ring", why: "Recommended: it reads at a glance." },
        { letter: "b", label: "Two bars", why: "More to read." },
      ],
    },
    said = { c: { pick: "a" } };
  const { entries } = logOf(
    { ...decided("1", at(23, 9), "hq", ...recorded([rings], said, {})), ...decision([rings], said) },
    decided("2", at(23, 10), "usage", { ...card, note: "192a, and make it blue" }),
    decided("3", at(23, 11), "nav", { id: "1", key: "x", title: "Which nav?", pick: "a", says: "short" }),
    decided("4", at(23, 12), "docs", { id: "1", key: "y", title: "Which doc?", pick: "b", says: "long" }),
  );
  const decisions = decisionsOf(entries, new Set(["usage", "nav", "docs"]));
  assert.deepEqual(
    decisions.map(({ title, by }) => [title, by]),
    [
      ["Which doc?", "docs"],
      ["Which nav?", "nav"],
      ["Which usage card?", "usage"],
    ],
    "a doc that counts from 1 has a question of its own",
  );
  assert.deepEqual(pickedOf(decisions[2]), { won: "One ring", over: "over two bars", why: "It reads at a glance." });
  assert.equal(decisions[2].note, "and make it blue");
});

test("a story goes under the part its commits name, else the one its words do, and another project under its own name", () => {
  const { entries } = logOf(
    shipped("a", at(23, 9), "Faster", { by: "a", repo: "dots" }),
    shipped("b", at(23, 10), "The Inbox answers in one press", { by: "b", repo: "dots" }),
    shipped("c", at(23, 11), "Sign in with a code", { by: "c", repo: "shop" }),
    shipped("d", at(23, 12), "Pay by card", { by: "d", repo: "shop" }),
    shipped("e", at(23, 13), "Something", { by: "e", repo: "dots" }),
    shipped("f", at(23, 14), "One more", { by: "f", repo: "blog" }),
  );
  entries.find(({ id }) => id === "a").areas = ["home", "home", "docs"];
  assert.deepEqual(
    placesOf(storiesOf({ entries })).map(({ name, stories }) => [name, stories.map(({ title }) => title)]),
    [
      ["Home", ["Faster"]],
      ["Inbox", ["The Inbox answers in one press"]],
      ["shop", ["Pay by card", "Sign in with a code"]],
      ["Everything else", ["One more", "Something"]],
    ],
  );
});

test("worked out with rests in between, the stories are the same", async () => {
  const log = logOf(
    ...[...Array(300)].map((_, i) => shipped(`s${i}`, at(1 + (i % 28), 9, i % 60), `Work ${i}`, { by: `b${i % 40}` })),
    decided("d", at(9, 9), "b1", { ...card, pick: "a", says: "one ring" }),
  );
  const real = Date.now;
  let now = 0,
    rests = 0;
  Date.now = () => (now += 5);
  try {
    const { stories, decided } = await storiesSoon(log, { sleep: async () => void rests++ });
    assert.ok(rests > 10, `${rests} rests`);
    assert.deepEqual(stories, storiesOf(log));
    assert.deepEqual(
      decided.map(({ title }) => title),
      ["Which usage card?"],
    );
  } finally {
    Date.now = real;
  }
});

test("a day has its last summary, without what an answer or midnight made untrue", () => {
  const sum = (when, day, summary) => ({ id: `summary-${when}`, at: when, day, summary });
  const said = [
    sum(at(23, 20), "2026-12-23", { now: "Old", next: "x", you: "y" }),
    sum(at(24, 1), "2026-12-23", { now: "The bar was redone", next: "Docs", you: "Two questions" }),
    sum(at(24, 9), "2026-12-24", { now: "The card is live", next: "Docs", you: "Two questions" }),
    sum(at(24, 10), "2026-12-24", { next: "No first line" }),
  ];
  const read = (lines, now = at(24, 12)) =>
    [...summariesOf(linesIn([lines.map((line) => JSON.stringify(line)).join("\n")]), Date.parse(now))].map(
      ([day, { at: _at, ...words }]) => [day, words],
    );
  assert.deepEqual(read(said), [
    ["2026-12-23", { now: "The bar was redone" }],
    ["2026-12-24", { now: "The card is live", next: "Docs", you: "Two questions" }],
  ]);
  assert.deepEqual(read([...said, decided("d", at(24, 11), "usage", { ...card, pick: "a" })])[1], [
    "2026-12-24",
    { now: "The card is live", next: "Docs" },
  ]);
  assert.deepEqual(read(said, at(25, 0, 1))[1], ["2026-12-24", { now: "The card is live" }]);
  assert.deepEqual(logOf(...said).entries, [], "and it's no entry of the day");
});

test("a day's recap and its few words each stand by themselves, whichever was written last", () => {
  const recap = {
      theme: "Invoices got their totals right",
      happened: "Rounding was the cause. It's fixed.",
      highlights: [{ says: "Totals add up", link: "ask-4" }],
    },
    sum = (when, summary) => ({ id: `summary-${when}`, at: when, day: "2026-12-23", summary }),
    read = (...said) =>
      summariesOf(linesIn([said.map((line) => JSON.stringify(line)).join("\n")]), Date.parse(at(24, 12))).get(
        "2026-12-23",
      );
  const few = { now: "The bar was redone", at: Date.parse(at(24, 1)) },
    whole = { ...recap, at: Date.parse(at(23, 23)) };
  assert.deepEqual(read(sum(at(23, 23), recap), sum(at(24, 1), { now: few.now, next: "Docs" })), {
    ...few,
    recap: whole,
  });
  assert.deepEqual(read(sum(at(23, 23), recap)), { recap: whole });
  assert.deepEqual(read(sum(at(23, 23), recap), sum(at(24, 2), { theme: "A new pass" })).recap, {
    theme: "A new pass",
    at: Date.parse(at(24, 2)),
  });
  assert.equal(read(sum(at(23, 23), { happened: "With no theme over it." })), undefined);
});

test("a day that's over keeps its recap, and today's steps aside for the few words once big things went live after it", () => {
  const story = (when) => ({
      ...{ at: when, kind: "shipped", day: "2026-12-24", entries: [] },
      asks: Array(3).fill({ stands: "live", went: when }),
    }),
    recap = { theme: "The bar was redone", at: 100 },
    few = { now: "The card is live", at: 200 },
    later = [story(120), story(130)];
  assert.deepEqual(wordsOn({ ...few, recap }, later, false), { recap });
  assert.deepEqual(wordsOn({ ...few, recap }, later.slice(1), true), { recap });
  assert.deepEqual(wordsOn({ ...few, recap }, later, true), few);
  assert.equal(wordsOn({ recap }, later, true), null);
  assert.equal(wordsOn(undefined, later, true), null);
  const many = [...later, story(90), story(91), story(92)];
  assert.equal(headlineDue({ recap: { ...recap, at: 140 } }, many, "2026-12-24"), "", "a recap is a headline too");
  assert.match(headlineDue({ recap }, many, "2026-12-24"), /is hidden/);
});

test("the day's few words step aside once two big things went live after them, and HQ hears it", () => {
  const story = (when, many, kind = "shipped", day = "2026-12-24") => ({
      at: when,
      kind,
      day,
      asks: Array(many).fill({ stands: kind === "shipped" ? "live" : "done", went: when }),
      entries: [],
    }),
    said = { now: "Frosty reaches your iPhone. The town has seasons.", at: 100 },
    small = [1, 2, 3, 4].map((n) => story(100 + n, 2));
  assert.ok(stillSays(said, [story(90, 9), story(95, 9), ...small]), "big ones it could know of, and small ones");
  assert.ok(stillSays(said, [story(120, 3), ...small]), "one more leaves it true");
  assert.ok(stillSays(said, [story(120, 3), story(130, 5, "wrong")]));
  const answered = [story(90, 3), story(95, 4)].map((one) => ({ ...one, at: 140 }));
  assert.ok(stillSays(said, [...answered, ...small]), "an answer or a small fix after it isn't big");
  const marked = [story(110, 3), story(120, 4)].map((one) => ({ ...one, entries: [{ kind: "shipped", at: 95 }] }));
  assert.ok(stillSays(said, marked), "nor is one that was live before it and only marked so after");
  const later = [story(120, 3), story(130, 5), ...small];
  assert.ok(!stillSays(said, later));
  assert.deepEqual(headlineOf(said.now), { title: "Frosty reaches your iPhone", rest: "The town has seasons." });
  assert.deepEqual(headlineOf("One thing."), { title: "One thing", rest: "" });

  const due = (summary, stories) => headlineDue(summary, stories, "2026-12-24");
  assert.match(due(said, later), /^Today's headline in Activity is hidden/);
  assert.match(due(undefined, later), /^Today has no headline/);
  assert.equal(due(said, [story(120, 3), ...small]), "");
  assert.equal(due(undefined, small), "", "a quiet day needs none");
  assert.equal(
    due(
      undefined,
      later.map((one) => ({ ...one, day: "2026-12-23" })),
    ),
    "",
  );
});

test("a place opens with what went wrong, then with the most of what you asked for, and shows the rest in one order", () => {
  const log = logOf(
    shipped("small", at(23, 20), "The Inbox's dot is round", { by: "dot" }),
    asked(1, at(23, 8), "A calmer Inbox", "calm"),
    asked(2, at(23, 8), "Fewer lines in the Inbox", "calm"),
    asked(3, at(23, 8), "Skip a question in the Inbox", "skip"),
    shipped("big", at(23, 10), "The Inbox is calm", { by: "calm" }),
    shipped("skip", at(23, 12), "Skip is there", { by: "skip" }),
    live(1, at(23, 8), at(23, 10), "The Inbox is calm"),
    live(2, at(23, 8), at(23, 10), "The Inbox has half the lines"),
    live(3, at(23, 8), at(23, 12), "Skip is in the Inbox"),
    { id: "bad", at: at(23, 9), kind: "wrong", title: "The Inbox test failed", by: "bad" },
  );
  const [{ name, stories }] = placesOf(storiesOf(log));
  assert.equal(name, "Inbox");
  assert.deepEqual(
    stories.map(({ by }) => by),
    ["bad", "calm", "dot", "skip"],
  );
});

test("a big place's first few are its most asked for, by their time after the first", () => {
  const story = (id, at, asks = 0) => ({ id, at, place: "Inbox", kind: "shipped", asks: Array(asks).fill({}) }),
    [{ stories }] = placesOf([
      ...[story("fix1", 90), story("big", 10, 3), story("one", 20, 1), story("two", 80, 1), story("fix2", 70)],
      story("three", 5, 1),
    ]);
  assert.deepEqual(
    stories.map(({ id }) => id),
    ["big", "two", "one", "fix1", "fix2", "three"],
  );
});

test("an old and a new number stay in one sentence", () => {
  assert.equal(
    headlineOf("A doc opens in 40 ms vs. 120 ms before. The rest waits.").title,
    "A doc opens in 40 ms vs. 120 ms before",
  );
});

test("a question that was only answered stands with the others at the end, not under what it's about", () => {
  const done = (number, first, when, more) => ({ ...live(number, first, when, more), ask: "done" }),
    log = logOf(
      asked(1, at(23, 8), "What is the Inbox for?"),
      asked(2, at(23, 8), "Can the Inbox talk?"),
      done(1, at(23, 8), at(23, 9), "What needs you"),
      { ...done(2, at(23, 8), at(23, 10), "Not yet"), ask: "answered" },
      shipped("a", at(23, 11), "The Inbox is calm", { by: "calm" }),
      shipped("b", at(23, 12), "Something", { by: "some" }),
    );
  assert.deepEqual(
    placesOf(storiesOf(log)).map(({ name, stories }) => [name, stories.map(({ title }) => title)]),
    [
      ["Inbox", ["The Inbox is calm"]],
      ["Everything else", ["Something"]],
      ["You asked", ["Can the Inbox talk?", "What is the Inbox for?"]],
    ],
  );
});

test("a story that went live is about what did, and not about a question answered on the way", () => {
  const log = logOf(
      asked(1, at(23, 8), "Is the lint setup the best?", "nav"),
      asked(2, at(23, 9), "Shorter cards", "nav"),
      {
        ...live(1, at(23, 8), at(23, 10), "Biome would be faster, but ESLint has the rules you use."),
        ask: "answered",
      },
      live(2, at(23, 9), at(23, 11), "tommychow.com stops cards at 720px. They scroll."),
    ),
    [story] = storiesOf(log);
  assert.equal(story.came, "tommychow.com stops cards at 720px. They scroll.");
});

test("what a place folds away says what it is only where that's known", () => {
  const story = (kind, change) => ({ kind, asks: [], decisions: [], entries: change ? [{ change }] : [] }),
    fix = story("shipped", "fix(inbox): the dot is round"),
    made = story("shipped", "feat(inbox): a dot"),
    pick = { ...story("decided"), decisions: [{}] };
  assert.equal(restSays([fix, fix]), "2 more fixes");
  assert.equal(restSays([fix, fix, made]), "3 more, mostly small fixes");
  assert.equal(restSays([fix, made]), "2 more");
  assert.equal(restSays([pick, pick]), "2 more picks");
  const ended = (stands) => ({ ...story("done"), asks: [{ stands }] });
  assert.equal(restSays([ended("answered"), ended("answered")]), "2 more answers");
  assert.equal(restSays([ended("answered"), ended("done")]), "2 more", "a job done is no answer");
});
