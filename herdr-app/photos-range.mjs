// A made-up month of the made-up shop, its website and its till, for the photos of a recap of any days: `node photos-demo.mjs range <folder>` puts it in
// the log of a folder that's there already. Two to seven things went live a day, one or two were decided, a few are still open and two are still wrong.

import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LIVE = [
  [
    "shop",
    "An order says when its parcel left, with the day and the hour",
    "parcel.webp",
    "Open any order to see it under the address.",
  ],
  [
    "shop",
    "Every invoice goes out, also one with no email",
    "plan.md#invoices",
    "The six that failed in November were sent again.",
  ],
  [
    "website",
    "The menu no longer jumps when you sign in",
    "menu-after.webp",
    "Gray bars hold its place until it knows.",
  ],
  ["website", "Help is one press away on every page", "plan.md#help-on-every-page", "Press the question mark to ask."],
  ["shop", "Two coupons can be used on one order", "plan.md#coupons"],
  ["shop", "The cart keeps what you put in it for 30 days"],
  ["shop", "A plant that doesn't travel well says so before you pay"],
  ["shop", "The search finds a plant by its old name"],
  ["shop", "Totals round each line before they add it up"],
  ["shop", "Gift cards work in the till and in the shop"],
  ["shop", "You can change the address until the parcel leaves"],
  ["shop", "Out of stock shows when it comes back"],
  ["shop", "The receipt has the name you gave the order"],
  ["shop", "Paying with a saved card takes one press"],
  [
    "shop",
    "A returned plant gives the money back the same day, in the way it was paid, and the email about it says how long the bank takes",
  ],
  ["website", "The home page shows what's in season"],
  ["website", "Each plant says how much light it wants"],
  ["website", "The guide on repotting opens on a phone"],
  ["website", "Photos load in half the time"],
  ["website", "The footer has the opening hours"],
  ["website", "The map shows both shops"],
  ["website", "The newsletter asks for an email and no more"],
  ["till", "The till prints a receipt without being asked twice"],
  ["till", "A sale goes through while the line is down"],
  ["till", "The drawer opens only for cash"],
];
// The rest of a month is about one plant after another, so nothing is told twice.
const PLANTS = [
    "fern",
    "cactus",
    "orchid",
    "ivy",
    "palm",
    "olive tree",
    "lemon tree",
    "monstera",
    "aloe",
    "basil",
    "fig",
    "jade plant",
  ],
  ABOUT = [
    ["shop", (plant) => `The ${plant} comes in three sizes`],
    ["website", (plant) => `The page of the ${plant} says how often to water it`],
    ["shop", (plant) => `You can order a pot with the ${plant}`],
    ["website", (plant) => `The ${plant} has a photo of its leaves up close`],
    ["till", (plant) => `The till knows the ${plant} by its label`],
    ["shop", (plant) => `The ${plant} travels in a box of its own size`],
    ["website", (plant) => `The guide says what to do when the ${plant} turns yellow`],
    ["shop", (plant) => `A reminder goes out when the ${plant} needs food`],
    ["shop", (plant) => `The search finds the ${plant} by its Latin name`],
    ["website", (plant) => `The ${plant} shows which plants it likes to stand beside`],
    ["shop", (plant) => `Leaving the ${plant} in the cart no longer holds the last one`],
    ["website", (plant) => `The ${plant} says if it's safe for cats`],
  ],
  // The newest things are told by LIVE, which has the pictures, and those before by plants.
  liveAt = (n) => {
    if (n < LIVE.length) return LIVE[n];
    const i = n - LIVE.length,
      [repo, says] = ABOUT[i % ABOUT.length];
    return [repo, says(PLANTS[(i + Math.floor(i / ABOUT.length)) % PLANTS.length])];
  };
// One doc about several of them, so each card has to find the picture of its own part, and the coupons have none.
const DOC = `# The shop this month

![An order with its parcel](parcel.webp)

## Help on every page

![The question mark beside the cart](help.webp)

## Coupons

Both are taken off before the postage.

## Invoices

![The list with each one sent](invoices.webp)
`;
const PICKS = [
  ["shop", "How long does a cart stay?", "30 days"],
  ["shop", "Which coupon goes first?", "The one that runs out first"],
  ["shop", "What does a late parcel get?", "An email the same morning"],
  ["website", "What leads the home page?", "What's in season"],
  ["website", "How is the light of a plant said?", "In a word, with a small sun beside it"],
  [
    "shop",
    "Who can change an order that was packed already?",
    "Nobody: it goes back on the shelf and a new one is made",
  ],
  ["till", "What does the till do with no line?", "It sells, and sends it on later"],
  ["website", "Where do the opening hours go?", "In the footer"],
  ["shop", "Do gift cards run out?", "Never"],
];
const OPEN = [
  ["shop", "Send plants to the islands", "needs-you", "Say what it may cost at most."],
  ["shop", "A wish list you can share", "working"],
  ["shop", "Statements for the whole year in one file", "next"],
  ["website", "A page for each shop, with who works there", "next"],
  ["website", "Show a plant in your own room", "needs-you", "Pick one of the three drawings."],
];
// What nobody has put right yet.
const WRONG = [
  ["till", "The till in the second shop prints every receipt twice", "Throw the second one away until it's fixed."],
  ["website", "The map shows the old opening hours", "They're right in the footer."],
];
const THEMES = {
  3: ["Nobody has to ask where a parcel is", "An order says when it left, and a late one writes by itself."],
  11: [
    "Coupons and carts stopped getting in the way",
    "Two coupons go on one order, and a cart waits for you for a month.",
  ],
  19: ["The website opens in half the time", "Photos are smaller, and the menu holds still."],
};

const two = (n) => String(n).padStart(2, "0"),
  dayOf = (at) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
export function addRange(home) {
  const shop = join(home, "docs/shop"),
    log = join(home, ".local/state/activity"),
    now = Date.now();
  mkdirSync(shop, { recursive: true });
  mkdirSync(log, { recursive: true });
  const SHOP = join(import.meta.dirname, "test/shop");
  for (const name of readdirSync(SHOP)) copyFileSync(join(SHOP, name), join(shop, name));
  writeFileSync(join(shop, "plan.md"), DOC);
  let n = 0,
    picked = 0;
  for (let ago = 1; ago <= 60; ago++) {
    const day = new Date(new Date(now - ago * 86_400_000).setHours(9, 0, 0, 0)),
      at = (minutes) => new Date(day.getTime() + minutes * 60_000).toISOString(),
      lines = [],
      rest = [0, 6].includes(day.getDay());
    for (let i = 0; i < (rest ? 1 : 2 + (ago % 6)); i++, n++) {
      const [repo, title, picture, more] = liveAt(n),
        by = `${title.split(" ").slice(1, 3).join("-").toLowerCase()}-${ago}`;
      lines.push({
        id: `range-${n}`,
        at: at(i * 70),
        kind: "shipped",
        title,
        ...(more && { more }),
        repo,
        by,
        ...(picture && { links: [join(shop, picture).replaceAll("\\", "/")] }),
      });
    }
    for (let i = 0; i < (rest ? 0 : 1 + (ago % 2)); i++, picked++) {
      const [repo, title, says] = PICKS[picked % PICKS.length],
        id = `range-pick-${picked}`;
      lines.push({
        id,
        at: at(200 + i * 45),
        kind: "decided",
        title: says,
        repo,
        by: `picks-${ago}-${i}`,
        answers: [{ id: String(picked), key: id, title, pick: "a", says, over: [{ says: "The other one" }] }],
      });
    }
    if (ago % 5 === 2 && OPEN.length > (ago - 2) / 5) {
      const [project, title, ask, more] = OPEN[(ago - 2) / 5];
      lines.push({ id: `ask-${900 + ago}`, asked: at(30), at: at(30), ask, title, project, ...(more && { more }) });
    }
    if (ago % 9 === 4 && WRONG.length > (ago - 4) / 9) {
      const [repo, title, more] = WRONG[(ago - 4) / 9];
      lines.push({ id: `range-wrong-${ago}`, at: at(260), kind: "wrong", title, more, repo, by: `wrong-${ago}` });
    }
    const [theme, happened] = THEMES[day.getDate()] ?? [];
    if (theme) lines.push({ id: `range-sum-${ago}`, at: at(700), day: dayOf(day), summary: { theme, happened } });
    writeFileSync(join(log, `${dayOf(day)}.jsonl`), `${lines.map((one) => JSON.stringify(one)).join("\n")}\n`);
  }
}
