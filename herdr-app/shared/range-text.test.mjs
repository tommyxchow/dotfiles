import assert from "node:assert/strict";
import { test } from "node:test";
import { spaced } from "./spaced.js";
import { literal } from "./markdown.js";
import { slugsOf, splitBlocks } from "./markdown.js";
import { firstIn, placesIn, rangeDoc, rangeText } from "./range-text.js";

// All of it is made up.
const live = (title, extra = {}) => ({ kind: "live", title, ...extra }),
  shop = {
    name: "Shop",
    changed: [
      live("Two coupons can be used on one order", {
        says: "Both show on the receipt.",
        link: "/docs/coupons/plan.md",
      }),
      live("The cart opens twice as fast now", {
        web: "https://git.example.com/acme/shop/pull/7",
        note: spaced("Merged", "ABC-12"),
      }),
    ],
    decided: [{ kind: "decided", asked: "Which button on the cart?", title: "The green one" }],
    open: [
      { kind: "asked", title: "Send the invoices", note: "Needs you", says: "Say which address" },
      { kind: "built", title: "Gift cards", note: spaced("In review", "ABC-14") },
    ],
    reviewed: [],
  },
  website = {
    name: "Website",
    changed: [live("The footer says *this* year")],
    decided: [],
    open: [],
    reviewed: [{ kind: "reviewed", title: "A page on care", note: "Approved for Sam" }],
  },
  told = (...projects) => ({
    name: "December 22 to 28",
    says: { title: "The cart got quicker", rest: "3 things went live." },
    projects,
  });

test("one project's recap is plain words, with no marks and no links", () => {
  assert.equal(
    rangeText(told(shop)),
    `December 22 to 28

The cart got quicker.
3 things went live.

Went live
- Two coupons can be used on one order
- The cart opens twice as fast now (ABC-12)

Decided
- Which button on the cart? The green one

Still open
- Send the invoices (Needs you)
- Gift cards (In review, ABC-14)
`,
  );
});

test("several projects each have their name over their own lists", () => {
  const text = rangeText(told(shop, website));
  assert.match(text, /\n\nSHOP\n\nWent live\n/);
  assert.match(
    text,
    /\n\nWEBSITE\n\nWent live\n- The footer says \*this\* year\n\nReviewed\n- A page on care \(Approved for Sam\)\n$/,
  );
});

test("a long list says how many more there are, and all of them on request", () => {
  const many = { ...website, changed: Array.from({ length: 40 }, (_, n) => live(`Plant number ${n} has a page`)) };
  assert.match(rangeText(told(many)), /- Plant number 6 has a page\n- And 33 more\n\nReviewed/);
  assert.match(rangeText(told(many), { most: Infinity }), /- Plant number 39 has a page\n\nReviewed/);
});

test("an empty range is two lines", () => {
  const says = { title: "Nothing was logged on these days", rest: "" };
  assert.equal(rangeText({ ...told(), says }), "December 22 to 28\n\nNothing was logged on these days.\n");
});

test("the page has every line as Markdown, with its words as they are and the way to each", () => {
  const text = rangeDoc(told(shop, website), { literal, address: (web) => `<${web}>` });
  assert.match(
    text,
    /^# December 22 to 28\n\n\*\*The cart got quicker\\\.\*\* 3 things went live\\\.\n\n## Shop\n\n### Went live\n/,
  );
  assert.match(
    text,
    /- \[Two coupons can be used on one order\]\(\/docs\/coupons\/plan\.md\)\. Both show on the receipt\\\./,
  );
  assert.match(text, /\(<https:\/\/git\.example\.com\/acme\/shop\/pull\/7>\) \(ABC\\-12\)\n/);
  assert.match(text, /The footer says \\\*this\\\* year/);
  assert.match(rangeDoc(told(shop), { literal, address: String }), /\n\n## Went live\n/);
  // The outline beside the page shows a heading as it's written.
  for (const name of ["shop.example", "Web_ui_kit", "R&D"]) {
    const text = rangeDoc(told(shop, { ...website, name }), { literal, address: String });
    assert.ok(text.includes(`\n\n## ${name}\n`), text);
  }
  assert.ok(
    rangeDoc(told(shop, { ...website, name: "_a_ &lt;" }), { literal, address: String }).includes("## \\_a\\_ \\&lt;"),
  );
});

test("the page says how many more there were with no words of their own", () => {
  const doc = (unsaid) => rangeDoc({ ...told(shop), unsaid }, { literal: (words) => words, address: (path) => path });
  assert.match(doc(3), /\n3 more went live, with no words that make sense alone. Activity has them.\n$/);
  assert.match(doc(1), /\n1 more went live, with no words that make sense alone. Activity has it.\n$/);
  assert.doesNotMatch(doc(0), /more went live/);
});

test("the way to all that went live is at the first heading that has any", () => {
  const empty = { ...shop, changed: [] };
  assert.equal(firstIn(told(shop)), "went-live");
  assert.equal(firstIn(told(empty, website)), "website");
  assert.equal(firstIn(told(empty)), "", "with only decisions there's no such place");
});

test("each list's place is the one its heading has on the page, also where several have the same", () => {
  const all = told(shop, { ...website, decided: shop.decided, open: shop.open }),
    places = placesIn(all),
    text = rangeDoc(all, { literal: (words) => words, address: (path) => path }),
    slugs = slugsOf(splitBlocks(text)).filter(Boolean);
  assert.deepEqual(places, [
    { "Went live": "went-live", Decided: "decided", "Still open": "still-open" },
    { "Went live": "went-live-1", Decided: "decided-1", "Still open": "still-open-1", Reviewed: "reviewed" },
  ]);
  for (const one of places.flatMap((its) => Object.values(its))) assert.ok(slugs.includes(one), one);
});

test("the words to paste add up too: they end with how many more there are with no words", () => {
  const text = rangeText({ ...told(shop), unsaid: 1200 });
  assert.match(text, /\n\n1,200 more went live, with no words that make sense alone\.\n$/);
  assert.doesNotMatch(rangeText(told(shop)), /more went live/);
});
