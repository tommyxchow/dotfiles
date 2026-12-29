// A made-up day of the made-up shop, as the activity log and GitHub have one, for the photos and tests of Today. It goes through what the page's own program
// does with a real one (shared/day-told.js), so a photo shows what a day would really look like. Nothing in it is anyone's.

import { asksOf, entriesOf, linesIn } from "./shared/activity.js";
import { builtIn, dayTold, tableIn } from "./shared/day-told.js";
import { storiesWith } from "./shared/stories.js";

const PICTURED = ["parcel", "help", "invoices", "menu"];
const SPEED = "| | Before | Now |\n|---|---|---|\n| Opens in | 5.7 s | 1.8 s |\n| With 100 plants | 14.2 s | 4.1 s |\n";
// [part of the shop, what came of it, its picture or a kind of its own]. The first of a part are its biggest.
const LIVE = [
  ["orders", "The order page says when a parcel left. The day and the time, under the parcel's number.", "parcel"],
  ["cart", "The menu stops jumping when you sign in. It waits until it knows who you are.", "menu"],
  ["cart", "The cart opens three times as fast. Also with 100 plants in it.", "speed"],
  ["help", "The help pages open in the shop. They open beside the cart, which stays as it was.", "help"],
  ["invoices", "Every invoice exports, also one with no email. The six that failed went out again.", "invoices"],
  ["orders", "A late parcel says why. In the carrier's own words."],
  ["cart", "The remove button is as tall as the rest"],
  ["help", "Search finds a page by its old name"],
  ["invoices", "The export says how far along it is"],
  ["orders", "Old orders open again on a phone"],
  ["cart", "One plant reads “1 item” and not “1 items”"],
  ["help", "Six dead links in the help pages are gone"],
  ["stock", "A plant that sold out says when it's back. The date comes from the grower."],
  ["stock", "Stock counts itself again after a return"],
  ["mail", "Receipts go out in the customer's own language"],
  ["mail", "The welcome mail has one button and not three"],
  ["search", "Search forgives a typo. “Montsera” finds the monstera."],
  ["search", "Results stay put while you type"],
  ["checkout", "Paying takes one page and not three. The address is filled in from the last order."],
  ["checkout", "A card that's refused says why"],
];
const FIXES = [
  ["cart", "keep the total right after a coupon"],
  ["orders", "show the year on orders from before this one"],
  ["checkout", "stop the postcode losing its first zero"],
  ["mail", "send the shop's mail from one address"],
  ["stock", "count a plant in two baskets once"],
  ["search", "find plants by their Latin name"],
  ["help", "open the size guide at the right size"],
  ["invoices", "round each line before adding them up"],
  ["orders", "print a label for a parcel with no phone number"],
  ["checkout", "keep the cart when a payment is refused"],
];
const PICKS = [
  ["cart", "Which button leads to paying?", "The green one", "The grey one"],
  ["help", "What happens to links to the old help pages?", "They work for a year", "They stop now"],
  ["orders", "How is a late parcel shown?", "In amber, with the new day", "In red"],
  ["stock", "Does a sold out plant stay in the list?", "Yes, at the end", "No"],
  ["mail", "How many reminders for a full cart?", "One, after a day", "Three"],
  ["search", "Do pots show up in a search for plants?", "Under their own heading", "Mixed in"],
];
const REVIEWED = [
  ["The plant finder reads a photo", "Sam", "APPROVED"],
  ["Gift cards by mail", "Alex", "CHANGES_REQUESTED"],
  ["Prices in two currencies", "Kim", "APPROVED"],
  ["A calendar for watering", "Sam", "COMMENTED"],
];
const MINE = [
  ["ABC-212 feat(cart): two coupons on one order", "Two coupons can be used on one order", "open"],
  ["ABC-198 feat(orders): send an order in two parcels", "Orders can be sent in two parcels", "changes"],
  ["ABC-230 feat(stock): say what a plant needs before you buy it", "", "draft"],
];

// How much of each a day has.
const DAYS = {
  workday: { live: 6, fixes: 3, picks: 3, reviewed: 4, mine: 3, wrong: 1, fixed: 1, read: 2, answered: 1, hq: false },
  sixty: {
    live: 20,
    fixes: 10,
    picks: 6,
    reviewed: 4,
    mine: 3,
    wrong: 1,
    fixed: 3,
    read: 4,
    answered: 3,
    more: 6,
    hq: true,
  },
  slow: { live: 2, fixes: 1, hq: true },
  begun: { live: 1, hq: false },
  midday: { live: 5, fixes: 2, picks: 2, reviewed: 1, mine: 1, fixed: 1, read: 1, hq: true },
  evening: { live: 12, fixes: 4, picks: 4, reviewed: 2, mine: 2, wrong: 1, fixed: 1, read: 2, answered: 1, hq: true },
};
export const DAY_SCENES = Object.keys(DAYS);

// { day, stories, went }: the day as the page keeps it. `at(minutes)` is a time of it, and `picture(name)` one of the shop's.
export function shopDay(scene, { began, picture, page }) {
  const many = {
      fixes: 0,
      picks: 0,
      reviewed: 0,
      mine: 0,
      wrong: 0,
      fixed: 0,
      read: 0,
      answered: 0,
      more: 0,
      ...DAYS[scene],
    },
    lines = [];
  let minutes = 150;
  const at = () => new Date(began + (minutes += scene === "sixty" ? 13 : 24) * 60_000).toISOString(),
    add = (line) => lines.push({ at: at(), ...line });
  for (const [i, [area, more, shows]] of LIVE.slice(0, many.live).toReversed().entries()) {
    const by = area,
      [title] = more.split(". ");
    // One that nobody asked for is known by what its session said.
    if (many.hq) add({ id: `ask-${i + 1}`, asked: at(), ask: "live", title, more, by, went: at() });
    add({
      id: `live-${i}`,
      kind: "shipped",
      title,
      more: more.split(". ")[1] ?? "",
      by,
      repo: "shop",
      areas: [area],
      change: `feat(${area}): ${title}`,
      last: more,
    });
  }
  for (const [i, [area, words]] of FIXES.slice(0, many.fixes).entries())
    add({
      id: `fix-${i}`,
      kind: "shipped",
      title: words,
      repo: "shop",
      areas: [area],
      change: `fix(${area}): ${words}`,
      by: `fix-${i}`,
    });
  for (let i = 0; i < many.more; i++)
    add({
      id: `more-${i}`,
      kind: "shipped",
      title: `Page ${i + 1} of the billing guide is easier to follow`,
      repo: "billing",
      areas: [],
      by: `billing-${i}`,
      last: `Page ${i + 1} of the billing guide is easier to follow`,
    });
  for (const [i, [area, question, says, other]] of PICKS.slice(0, many.picks).entries())
    add({
      id: `pick-${i}`,
      kind: "decided",
      title: `${i}a`,
      by: area,
      repo: "shop",
      areas: [area],
      answers: [{ id: `${i}`, key: `${i}`, title: question, pick: "a", says, over: [{ says: other }] }],
    });
  if (many.wrong)
    add({
      id: "wrong-1",
      kind: "wrong",
      title: "Two orders were charged twice",
      more: "Both have their money back. Nobody knows why yet.",
      repo: "shop",
      areas: ["checkout"],
      by: "payments",
    });
  for (let i = 0; i < many.fixed; i++)
    for (const [push, of] of [
      ["failed", 1],
      ["passed", 2],
    ]) {
      const when = at();
      lines.push({
        id: `push-${i}-${of}`,
        at: when,
        since: when,
        push,
        repo: "shop",
        branch: "main",
        sha: `${i}${of}abcde`,
        commits: [{ sha: `${i}${of}abcde`, title: "fix(cart): one" }],
      });
    }
  for (let i = 0; i < many.read; i++)
    add({
      id: `read-${i}`,
      kind: "read",
      title: [
        "Why three parcels had no number",
        "How other shops say when a parcel comes",
        "What a second warehouse would cost",
        "Which plants come back most",
      ][i],
      more: ["The carrier was down on Sunday.", "", "", ""][i],
      repo: "shop",
      areas: [["orders", "orders", "stock", "stock"][i]],
      by: `read-${i}`,
    });
  for (let i = 0; i < many.answered; i++)
    add({
      id: `ask-${90 + i}`,
      asked: at(),
      ask: "answered",
      title: ["Can the cart hold 100 plants?", "Do old coupons still work?", "Who sees a customer's address?"][i],
      more: ["Yes, up to 250 of one kind.", "Until the end of the year.", "The shop and the carrier, nobody else."][i],
      went: at(),
    });
  const all = linesIn([lines.map((line) => JSON.stringify(line)).join("\n")]),
    // A real entry has the parts its commits name.
    of = new Map(lines.map(({ id, areas = [], change, last }) => [id, { areas, change, last }])),
    entries = entriesOf(all).map((entry) => ({ ...entry, ...of.get(entry.id) })),
    web = (n) => `https://git.example.com/acme/shop/pull/${n}`,
    moment = began + minutes * 60_000,
    pulls = [
      ...REVIEWED.slice(0, many.reviewed).map(([title, by, state], i) => ({
        url: web(60 + i),
        number: 60 + i,
        title,
        by,
        repo: "shop",
        at: moment,
        reviewed: { at: moment - i * 60_000, state },
      })),
      ...MINE.slice(0, many.mine).map(([title, , stands], i) => ({
        url: web(80 + i),
        number: 80 + i,
        title,
        repo: "shop",
        branch: `me/${80 + i}`,
        state: "open",
        stands,
        mine: true,
        opened: moment,
        at: moment,
      })),
    ],
    built = MINE.slice(0, many.mine).flatMap(([, title], i) =>
      title
        ? [
            {
              id: `built-${i}`,
              at: moment,
              title,
              more: "",
              branch: `me/${80 + i}`,
              repo: "shop",
              session: `b${i}`,
              by: `built-${i}`,
              ahead: 1,
            },
          ]
        : [],
    ),
    { stories, main } = storiesWith({ entries, asks: asksOf(all) });
  const shown = ({ entries, asks }) => {
    const words = [...entries, ...asks].map(({ title }) => title).join(" "),
      name = PICTURED.find((one) =>
        LIVE.some(([, more, shows]) => shows === one && words.includes(more.split(". ")[0])),
      );
    return !name
      ? null
      : name === "menu"
        ? { ...picture("menu-after"), was: picture("menu-before").src }
        : picture(name);
  };
  const day = dayTold({
    stories,
    main,
    built: builtIn(built, entries, began),
    pulls,
    began,
    pictureOf: shown,
    proofOf: ({ entries }) => (entries.some(({ title }) => title.startsWith("The cart opens")) ? tableIn(SPEED) : null),
    linkOf: ({ asks, entries }) =>
      [...asks, ...entries].some(({ title }) => title.includes("parcel left")) ? page("parcel-dates/plan.md") : null,
  });
  const live = stories.filter(({ kind }) => kind === "shipped");
  return {
    day,
    stories: live
      .map((story) => ({ story, picture: shown(story) }))
      .toSorted((a, b) => Boolean(b.picture) - Boolean(a.picture) || b.story.at - a.story.at)
      .slice(0, 4)
      .map(({ story: { id, at, title, says }, picture }) => ({
        id,
        at,
        title,
        ...(says && { says }),
        ...(picture && { picture }),
      })),
    went: live.map(({ at, title }) => [Math.floor((at - began) / 60_000), title]).toSorted(([a], [b]) => a - b),
  };
}
