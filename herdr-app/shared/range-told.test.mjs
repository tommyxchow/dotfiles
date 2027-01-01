import assert from "node:assert/strict";
import { test } from "node:test";
import { asksOf, dayOf, entriesOf, linesIn, summariesOf } from "./activity.js";
import { dayTold } from "./day-told.js";
import { rangeTold } from "./range-told.js";
import { storiesWith } from "./stories.js";

// All of it is made up: a shop and its website, in December 2026.
const when = (day, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute),
  at = (...its) => when(...its).toISOString(),
  NOW = when(31, 18).getTime(),
  dec = (day) => dayOf(when(day));
function range(some, from, to, more = {}) {
  const lines = linesIn([some.map((one) => JSON.stringify(one)).join("\n")]);
  return rangeTold({
    from: dec(from),
    to: dec(to),
    // The parts of the app a push names come from its commits, which these don't have.
    entries: entriesOf(lines).map((one) => ({ ...one, areas: some.find(({ id }) => id === one.id)?.areas ?? [] })),
    asks: asksOf(lines),
    closes: lines.filter(({ closed }) => closed),
    summaries: summariesOf(lines, NOW),
    now: NOW,
    ...more,
  });
}

test("a range with nothing in it says so, and has no project", () => {
  const told = range([], 22, 28);
  assert.equal(told.name, "December 22 to 28");
  assert.deepEqual(told.says, { title: "Nothing was logged on these days", rest: "" });
  assert.deepEqual([told.projects, told.top], [[], []]);
  assert.equal(range([], 22, 22).says.title, "A quiet day");
});

const ask = (n, stands, title, more, [day, hour = 11], extra = {}) => ({
    id: `ask-${n}`,
    asked: at(day, 9, n),
    at: at(day, hour, n),
    ask: stands,
    title,
    ...(more && { more }),
    ...extra,
  }),
  shipped = (id, title, day, extra = {}) => ({
    id,
    at: at(day, 10),
    kind: "shipped",
    title,
    repo: "shop",
    by: id,
    ...extra,
  }),
  decided = (id, question, says, day, extra = {}) => ({
    id,
    at: at(day, 15),
    kind: "decided",
    title: id,
    repo: "shop",
    answers: [{ id, key: id, title: question, pick: "a", says, over: [{ says: "The other one" }] }],
    ...extra,
  }),
  recap = (day, theme, highlights = [], happened = "") => ({
    id: `summary-${day}`,
    at: at(day, 23),
    day: dec(day),
    summary: { theme, ...(happened && { happened }), ...(highlights.length && { highlights }) },
  });
const titles = (some) => some.map(({ title }) => title);

test("one day is told in the day's own words, with its decisions and what's still open", () => {
  const some = [
      ask(1, "live", "Show when parcels leave", "The order page says when a parcel left", [22], { by: "orders" }),
      shipped("orders", "The order page says when a parcel left", 22),
      decided("4", "Which button on the cart?", "The green one", 22),
      ask(2, "working", "Coupons on the cart", "", [22], { by: "orders" }),
      ask(3, "needs-you", "Send the invoices", "Say which address", [22], { by: "orders" }),
      recap(22, "Nobody has to ask where a parcel is", [], "An order now says when it left."),
      shipped("later", "The footer says this year", 23),
    ],
    told = range(some, 22, 22);
  assert.equal(told.name, "Tuesday, December 22");
  assert.deepEqual(told.says, {
    title: "Nobody has to ask where a parcel is",
    rest: "An order now says when it left.",
  });
  const [shop, ...others] = told.projects;
  assert.deepEqual([shop.name, others], ["Shop", []]);
  assert.deepEqual(titles(shop.changed), ["The order page says when a parcel left"]);
  assert.deepEqual(
    shop.decided.map(({ asked, title }) => [asked, title]),
    [["Which button on the cart?", "The green one"]],
  );
  assert.deepEqual(
    shop.open.map(({ title, note, says }) => [title, note, says]),
    [
      ["Send the invoices", "Needs you", "Say which address"],
      ["Coupons on the cart", "Being worked on", undefined],
    ],
  );
});

test("a week opens with the recap of its biggest day, and how much all of it came to", () => {
  const told = range(
    [
      shipped("a", "The order page says when a parcel left", 22),
      shipped("b", "Two coupons can be used on one order", 24, { areas: ["cart"] }),
      shipped("c", "The cart opens twice as fast now", 24, { areas: ["cart"] }),
      decided("4", "Which button on the cart?", "The green one", 24),
      recap(22, "Nobody has to ask where a parcel is"),
      recap(24, "The cart got quicker and takes two coupons", [], "Both were asked for in June."),
      shipped("out", "The footer says this year", 29),
    ],
    22,
    28,
  );
  assert.deepEqual(told.says, {
    title: "The cart got quicker and takes two coupons",
    rest: "3 things went live, most of them in Cart, and one decision was made.",
  });
  assert.ok(!titles(told.projects[0].changed).includes("The footer says this year"));
});

test("with no recap a week opens with where most changed, and a lone place isn't said to be the most of anything", () => {
  const some = [
    shipped("a", "The order page says when a parcel left", 22),
    shipped("b", "The home page shows the newest plants", 23, { repo: "website" }),
    shipped("c", "The footer says this year", 24, { repo: "website" }),
  ];
  assert.equal(range(some, 22, 28).says.title, "Website changed most");
  assert.equal(range(some.slice(1), 22, 28).says.title, "2 things went live");
  assert.equal(range(some.slice(0, 1), 22, 22).says.title, "One thing went live");
});

test("two projects each have their own, the one where more changed first", () => {
  const told = range(
    [
      shipped("a", "The order page says when a parcel left", 22),
      decided("4", "Which button on the cart?", "The green one", 22),
      shipped("b", "The home page shows the newest plants", 23, { repo: "website" }),
      shipped("c", "The footer says this year", 24, { repo: "website" }),
      ask(1, "next", "Add a page on care", "", [24], { project: "website" }),
    ],
    22,
    28,
  );
  assert.deepEqual(
    told.projects.map(({ name, changed, decided, open }) => [name, changed.length, decided.length, open.length]),
    [
      ["Website", 2, 0, 1],
      ["Shop", 1, 1, 0],
    ],
  );
});

test("what went wrong and was fixed since is over, and what still is stands with what's open", () => {
  const wrong = (id, title, day, extra = {}) => ({ id, at: at(day, 14), kind: "wrong", title, repo: "shop", ...extra }),
    told = range(
      [
        wrong("w1", "The invoices lost their totals", 22, { by: "invoices" }),
        shipped("x", "Invoices have their totals again", 22, { by: "invoices", at: at(22, 16) }),
        wrong("w2", "The search finds no cactus", 23, { by: "search" }),
        wrong("limit-1", "The usage limit stopped work", 24),
      ],
      22,
      28,
    );
  assert.deepEqual(
    told.projects[0].open.map(({ title, note }) => [title, note]),
    [["The search finds no cactus", "Still wrong"]],
  );
});

test("a request from before the days that nobody touched in them isn't theirs, and one asked after isn't either", () => {
  const some = [
    ask(1, "next", "Add a wish list", "", [3]),
    ask(2, "next", "Gift cards", "", [24]),
    ask(3, "next", "A page on care", "", [30]),
  ];
  assert.deepEqual(titles(range(some, 22, 28).projects[0].open), ["Gift cards"]);
});

test("a highlight of a day's recap comes before bigger things, and gives words to one the day had none for", () => {
  const told = range(
    [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
        ask(n, "live", `Thing ${n}`, `Plant number ${n} has a page of its own now. It has a picture too.`, [22], {
          by: `p${n}`,
        }),
      ),
      shipped("small", "The cart opens twice as fast now", 23),
      ask(9, "live", "Coupons", "Committed as 3e20d91d2 on main.", [23], { by: "coupons", project: "shop" }),
      recap(23, "A quicker cart", [
        { says: "A quicker cart", link: "small" },
        { says: "Two coupons can be used on one order", link: "ask-9" },
        { says: "A page on care", link: "https://example.com/care" },
      ]),
    ],
    22,
    28,
  );
  assert.deepEqual(titles(told.top).slice(0, 2).toSorted(), [
    "The cart opens twice as fast now",
    "Two coupons can be used on one order",
  ]);
});

const pull = (n, kind, day, extra = {}) => ({
    id: `https://git.example.com/acme/shop/pull/${n}`,
    web: `https://git.example.com/acme/shop/pull/${n}`,
    number: n,
    at: when(day, 13).getTime(),
    kind,
    title: `Pull ${n} does this`,
    main: true,
    ...extra,
  }),
  pageOf = (lines, more = {}) => ({ day: { groups: [{ name: "Shop", lines }] }, ...more });

test("a pull request is there once, as it stood last, and a review has a list of its own", () => {
  const told = range(
    [shipped("m", "A parcel shows its map now", 24, { links: ["https://git.example.com/acme/shop/pull/3"] })],
    22,
    28,
    {
      pages: new Map([
        [
          dec(22),
          pageOf([
            pull(1, "built", 22, { note: "In review" }),
            pull(2, "built", 22, { note: "Draft" }),
            pull(3, "built", 22),
          ]),
        ],
        [
          dec(23),
          pageOf([
            pull(1, "live", 23, { note: "Merged" }),
            pull(2, "built", 23, { note: "Approved" }),
            pull(4, "reviewed", 23, { note: "Approved for Sam" }),
          ]),
        ],
      ]),
    },
  );
  const [shop, ...others] = told.projects;
  assert.deepEqual(others, []);
  assert.deepEqual(new Set(titles(shop.changed)), new Set(["Pull 1 does this", "A parcel shows its map now"]));
  assert.deepEqual(
    shop.open.map(({ title, note }) => [title, note]),
    [["Pull 2 does this", "Approved"]],
  );
  assert.deepEqual(titles(shop.reviewed), ["Pull 4 does this"]);
  assert.match(told.says.title + told.says.rest, /2 things went live/);
});

test("a pull request that was merged after the days isn't open any more, nor one of theirs", () => {
  const some = [[dec(23), pageOf([pull(1, "built", 23, { note: "In review" })])]],
    openIn = (pages) => range([ask(1, "next", "Gift cards", "", [24])], 22, 28, { pages: new Map(pages) }).projects;
  assert.deepEqual(
    openIn(some).flatMap(({ open }) => titles(open)),
    ["Pull 1 does this", "Gift cards"],
  );
  const since = openIn([...some, [dec(30), pageOf([pull(1, "live", 30)])]]);
  assert.deepEqual(
    since.flatMap(({ open, changed }) => titles([...open, ...changed])),
    ["Gift cards"],
  );
});

test("a card somebody wrote for a day's page tells its line, with its picture", () => {
  const picture = { src: "/docs/orders/parcel.png", size: [1280, 720] },
    told = range([shipped("a", "The order page says when a parcel left", 22)], 22, 28, {
      pages: new Map([
        [
          dec(22),
          pageOf([], {
            better: [
              { id: "a", title: "See when your parcel left", says: "Open any order.", picture },
              { title: "Help is one press away", says: "Press the question mark." },
            ],
          }),
        ],
      ]),
    });
  assert.deepEqual(titles(told.top).toSorted(), ["Help is one press away", "See when your parcel left"]);
  assert.deepEqual(told.top.find(({ id }) => id === "a").picture, picture);
});

test("words that lean on their commit or session get no card, what you can do takes their place, and the count stays", () => {
  const url = (n) => pull(n, "live", 23).web,
    told = range(
      [
        ask(1, "live", "Coupons", "Two coupons can be used on one order.", [22], { by: "coupons", project: "shop" }),
        ask(2, "live", "Receipts", "Committed as 3e20d91d2 on main.", [23], { by: "receipts", project: "shop" }),
        shipped("fast", "The cart opens twice as fast now", 24),
        recap(23, "A calm day", [
          { says: "Also on paper", link: "ask-2" },
          { says: "It's quicker", link: "fast" },
        ]),
      ],
      22,
      28,
      {
        pages: new Map([
          [
            dec(22),
            pageOf(
              [
                pull(1, "live", 22, { title: "The fix for the footer" }),
                pull(2, "live", 22, { title: "1a2b3c4d" }),
                pull(3, "live", 22, { title: "Show a map of both shops" }),
              ],
              {
                better: [
                  { id: "ask-1", title: "It takes two", says: "Both show on it." },
                  { id: url(2), title: "The fix is in", says: "Open any order to see when its parcel left." },
                  { title: "And the hours too", says: "Press the map to see the opening hours." },
                  { title: "Also in the till", says: "It works there too." },
                ],
              },
            ),
          ],
        ]),
      },
    ),
    shown = [
      "Open any order to see when its parcel left",
      "Press the map to see the opening hours",
      "Show a map of both shops",
      "The cart opens twice as fast now",
      "Two coupons can be used on one order",
    ];
  assert.deepEqual(titles(told.top).toSorted(), shown);
  assert.deepEqual(told.projects.flatMap(({ changed }) => titles(changed)).toSorted(), shown, "nor a line");
  // The receipts, the pull request with only "The fix", and the till.
  assert.equal(told.unsaid, 3);
  assert.match(told.says.rest, /^8 things went live/, "as many as before");
});

test("a day's headline that only makes sense on its day doesn't head a week", () => {
  const some = (theme) => [
    shipped("a", "The order page says when a parcel left", 22),
    shipped("b", "Two coupons can be used on one order", 24),
    shipped("c", "The cart opens twice as fast now", 24),
    recap(22, "Nobody has to ask where a parcel is"),
    recap(24, theme),
  ];
  assert.equal(range(some("The cart got quicker"), 22, 28).says.title, "The cart got quicker");
  assert.equal(range(some("It got quicker"), 22, 28).says.title, "Nobody has to ask where a parcel is");
});

test("a whole month with many things is told in a few, of each project, with each picture once", () => {
  const plants = "cactus fern orchid palm moss ivy tulip rose lily iris".split(" "),
    did = "opens prints sorts shrinks links waits folds turns hides saves".split(" "),
    some = Array.from({ length: 30 }, (_, i) => i + 1).flatMap((day) =>
      plants.flatMap((plant, n) => [
        shipped(`${day}-${n}`, `The ${plant} page ${did[n]} after visit ${day}`, day, {
          repo: ["shop", "website", "till"][n % 3],
          at: at(day, 9, n),
        }),
        ...(n === 0 ? [decided(`d${day}-${n}`, `How tall is the ${plant} of day ${day}?`, "As it grows", day)] : []),
      ]),
    ),
    shot = (n) => ({ src: `/docs/plants/${n}.png`, size: [1280, 720] }),
    told = range(some, 1, 30, { pictureOf: ({ by }) => shot(Number(by.split("-")[1]) % 4) });
  assert.deepEqual(
    told.projects.map(({ name, changed }) => [name, changed.length]),
    [
      ["Shop", 120],
      ["Till", 90],
      ["Website", 90],
    ],
  );
  assert.equal(told.projects[0].decided.length, 30);
  assert.deepEqual(told.says, { title: "300 things went live", rest: "30 decisions were made." });
  const pictures = told.top.flatMap(({ picture }) => (picture ? [picture.src] : []));
  assert.equal(told.top.length, 9);
  assert.equal(new Set(pictures).size, pictures.length, "no picture twice");
  assert.equal(pictures.length, 4);
  assert.equal(new Set(told.top.map(({ project }) => project)).size, 3, "something of each");
});

// The newest of many good cards were all from a month's last days.
test("a month's cards are from across it, and the work that took the most days and asks goes first", () => {
  const plants = "cactus fern orchid palm moss ivy tulip rose lily iris".split(" "),
    at = (n) => 1 + 3 * n,
    shot = (by) => ({ src: `/docs/${by}/now.png`, size: [1280, 720] }),
    some = [
      ...plants.map((plant, n) => shipped(plant, `The ${plant} has a page of its own`, at(n), { by: plant })),
      // The last day alone has as many, each as good.
      ...plants.map((plant, n) =>
        shipped(`late-${plant}`, `The ${plant} has a photo of its own`, 28, { by: `late-${plant}`, areas: [`a${n}`] }),
      ),
      ...[2, 5, 8].map((day, n) =>
        ask(n + 1, "live", "The pond", `The pond has ${["fish", "a bridge", "lights"][n]} now.`, [day], {
          by: "pond",
          project: "shop",
          links: ["/docs/pond/plan.md"],
        }),
      ),
      ask(9, "live", "The gate", "The gate no longer squeaks.", [9], {
        by: "pond",
        project: "shop",
        links: ["/docs/pond/plan.md"],
      }),
    ],
    told = range(some, 1, 30, {
      pictureOf: ({ by, asks }) => shot(by || asks[0]?.by),
      linkOf: ({ asks }) => asks.flatMap(({ links = [] }) => links)[0] ?? null,
    }),
    days = told.top.map(({ at }) => new Date(at).getDate());
  assert.match(told.top[0].title, /^The pond has/);
  assert.equal(told.top.filter(({ title }) => /pond|gate/.test(title)).length, 1, "one card of one piece of work");
  assert.ok(days.filter((day) => day === 28).length <= 3, `${days}`);
  assert.ok(new Set(days).size >= 6, `${days}`);
});

test("what a day's recap picked is on top also with no picture, next to a month of things that have one", () => {
  const plants = "cactus fern orchid palm moss ivy tulip rose lily iris".split(" "),
    some = [
      ...plants.flatMap((plant, n) =>
        [0, 1, 2].map((more) =>
          shipped(
            `${plant}-${more}`,
            `The ${plant} has ${["a page", "a photo", "a name"][more]} of its own`,
            1 + 2 * n + more,
            {
              by: plant,
            },
          ),
        ),
      ),
      shipped("quiet", "Two orders can go in one parcel", 12),
      recap(12, "A calm day", [{ says: "Two orders can go in one parcel", link: "quiet" }]),
    ],
    told = range(some, 1, 30, {
      pictureOf: ({ by }) => by !== "quiet" && { src: `/docs/${by}/now.png`, size: [1280, 720] },
      linkOf: ({ by }) => `/docs/${by}/plan.md`,
    });
  assert.ok(titles(told.top).includes("Two orders can go in one parcel"), titles(told.top).join());
});

test("what went live with no words that make sense alone is only counted", () => {
  const told = range(
    [shipped("a", "The order page says when a parcel left", 22), shipped("b", "fix: typo", 23, { by: "b" })],
    22,
    28,
  );
  assert.deepEqual([titles(told.projects[0].changed), told.unsaid], [["The order page says when a parcel left"], 1]);
  assert.equal(told.says.title, "2 things went live");
  // Where most of it was is said of those too.
  const wordless = range(
    [
      shipped("a", "The order page says when a parcel left", 22),
      ...["b", "c", "d"].map((id) => shipped(id, `fix: typo ${id}`, 23, { by: id, repo: "web" })),
    ],
    22,
    28,
  );
  assert.deepEqual(wordless.says, { title: "Web changed most", rest: "4 things went live." });
});

test("a day alone is in the words the day itself has", () => {
  const some = [
      shipped("a", "The order page says when a parcel left", 22),
      shipped("b", "Two coupons can be used on one order", 22, { by: "b" }),
      decided("4", "Which button on the cart?", "The green one", 22),
    ],
    lines = linesIn([some.map((one) => JSON.stringify(one)).join("\n")]),
    { groups } = dayTold({ ...storiesWith({ entries: entriesOf(lines), asks: [] }), began: when(22, 0).getTime() }),
    [shop] = range(some, 22, 22).projects;
  assert.deepEqual(
    titles([...shop.changed, ...shop.decided]).toSorted(),
    titles(groups.flatMap(({ lines }) => lines)).toSorted(),
  );
});
test("one thing told on two days isn't one with no words", () => {
  const told = range(
    [
      shipped("a", "The order page says when a parcel left", 22, { by: "a" }),
      shipped("b", "The order page says when a parcel left", 24, { by: "b" }),
    ],
    22,
    28,
  );
  assert.deepEqual([told.projects[0].changed.length, told.unsaid], [1, 0]);
  assert.match(told.says.title + told.says.rest, /One thing went live/, "the count is the list's");
});

test("days where all that went live has no words of its own aren't called empty", () => {
  const some = [shipped("a", "Fix it", 22, { by: "a" }), shipped("b", "wip cleanup", 22, { by: "b" })];
  for (const to of [22, 28]) {
    const told = range(some, 22, to);
    assert.deepEqual([told.says.title, told.unsaid], ["2 things went live", 2]);
  }
});

test("a card about a merged pull request leaves it in its project", () => {
  const told = range([], 22, 28, {
    pages: new Map([
      [
        dec(22),
        pageOf([pull(1, "live", 22, { note: "Merged" })], {
          better: [
            { id: pull(1, "live", 22).web, title: "Pull 1 is seen", says: "" },
            { title: "By hand", says: "" },
          ],
        }),
      ],
    ]),
  });
  assert.deepEqual(
    told.projects.map(({ name, changed }) => [name, titles(changed)]),
    [
      ["Shop", ["Pull 1 is seen"]],
      ["Everything else", ["By hand"]],
    ],
  );
  assert.equal(told.top.find(({ title }) => title === "By hand").id, undefined, "nothing in the log to open");
});

test("a pull request that's still open stays so when it was touched after the days", () => {
  const told = range([], 22, 23, {
    pages: new Map([
      [dec(22), pageOf([pull(1, "built", 22, { note: "In review" })])],
      [dec(28), pageOf([pull(1, "built", 28, { note: "Approved" }), pull(2, "built", 28)])],
    ]),
  });
  assert.deepEqual(
    told.projects.flatMap(({ open }) => open.map(({ title, note }) => [title, note])),
    [["Pull 1 does this", "Approved"]],
  );
});

test("the same words in two projects are two things", () => {
  const words = "The cart page opens twice as fast now",
    told = range([shipped("a", words, 22, { by: "a" }), shipped("b", words, 23, { by: "b", repo: "blog" })], 22, 28);
  assert.deepEqual(new Set(told.projects.map(({ name }) => name)), new Set(["Shop", "Blog"]));
});

test("a question with no repo is of the project its session worked in, or its doc is about, and what was sent back is no decision", () => {
  const doc = "/docs/house/plan.md",
    answer = (n, by, more = {}) => ({
      id: `pick-${n}`,
      at: at(23, 14, n),
      kind: "decided",
      title: `${n}a: Yes`,
      by,
      answers: [
        { id: String(n), key: `k${n}`, title: `Should it have ${n} windows?`, pick: "a", says: "Yes", ...more },
      ],
    }),
    told = range(
      [
        { ...shipped("a", "The roof keeps the rain out", 22), by: "hq" },
        { ...shipped("b", "The till prints a receipt", 22), repo: "till", by: "receipts" },
        ask(1, "working", "Build the house", "", [22], { project: "house", links: [`${doc}#windows`] }),
        answer(31, "receipts"),
        answer(32, "hq", { doc }),
        answer(33, "hq"),
        answer(34, "hq", { doc, pick: undefined, says: undefined, note: "Draw it again", back: true }),
      ],
      22,
      28,
    );
  const of = (name) => told.projects.find((one) => one.name === name)?.decided.map(({ asked }) => asked);
  assert.deepEqual(of("Till"), ["Should it have 31 windows?"]);
  assert.deepEqual(of("House"), ["Should it have 32 windows?"]);
  assert.deepEqual(of("Everything else"), ["Should it have 33 windows?"], "HQ works in every project");
  assert.match(told.says.rest, /\b3 decisions\b/);
});

test("a question answered on two days is one decision, in the count as in the list", () => {
  const chose = (id, day, says) => ({
      id,
      at: at(day, 12),
      kind: "decided",
      title: says,
      repo: "shop",
      by: id,
      answers: [{ id, key: id, title: "How long does a cart stay?", pick: "a", says }],
    }),
    told = range([chose("p", 22, "A week"), chose("q", 24, "30 days")], 22, 28);
  assert.deepEqual(titles(told.projects[0].decided), ["30 days"]);
  assert.match(told.says.title + told.says.rest, /one decision was/i);
});

test("what HQ asked itself isn't of the repo it pushed to last, and two things with one name are one card", () => {
  const told = range(
    [
      { ...shipped("a", "The cart opens at once", 22), by: "hq" },
      { ...shipped("b", "The cart opens at once", 24), repo: "web", by: "b" },
      ask(1, "working", "Book the flight", "", [23], { by: "hq" }),
    ],
    22,
    28,
  );
  const [open] = told.projects.find(({ name }) => name === "Everything else")?.open ?? [];
  assert.equal(open?.title, "Book the flight");
  assert.equal(told.says.title, "2 things went live");
  assert.equal(told.top.length, 1, "the page draws one, and says there's one more");
});
