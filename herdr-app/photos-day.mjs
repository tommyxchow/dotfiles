// A made-up day of the made-up shop, as the activity log and GitHub have one, for the photos and tests of Today. It goes through what the page's own program
// does with a real one (shared/day-told.js), so a photo shows what a day would really look like. Nothing in it is anyone's.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BRANCH, FILE, LINK, NAMES, REPO, boardQuestion, pictures, statements } from "./parts/tc-parts/worst-day.js";
import { asksOf, entriesOf, linesIn } from "./shared/activity.js";
import { hoursTold } from "./shared/day-hours.js";
import { builtIn, dayTold } from "./shared/day-told.js";
import { tookIn } from "./shared/plan-order.js";
import { aheadOf, comingOf, workOf } from "./shared/schedule.js";
import { storiesWith } from "./shared/stories.js";

// Both the photographer and presses have a shop and an HQ board. Use their own PNG makers.
export function addStatements(home, picture) {
  const folder = join(home, "docs/statements"),
    shop = join(home, "Developer/shop"),
    repo = join(home, "Developer", REPO),
    board = join(home, ".local/state/hq/board.md");
  mkdirSync(folder, { recursive: true });
  mkdirSync(repo, { recursive: true });
  writeFileSync(join(folder, "plan.md"), statements());
  const images = new Map();
  for (const { file, size } of pictures) {
    if (!size) continue;
    const key = size.join("x");
    if (!images.has(key)) images.set(key, picture(...size, images.size));
    writeFileSync(join(folder, file), images.get(key));
  }
  writeFileSync(board, readFileSync(board, "utf8").replace("## Needs you", `## Needs you\n\n${boardQuestion}`));
  for (const ext of ["js", "test.js"]) writeFileSync(join(shop, `${FILE}.${ext}`), `// ${FILE}\n`);
  // Ten times the 34 changed files in stress.mjs's day.
  const tree = ["lib", "components/invoices/customer-email-address-verification"].map((path) =>
    join(shop, "src", path),
  );
  for (const path of tree) mkdirSync(path, { recursive: true });
  for (let i = 1; i <= 340; i++)
    writeFileSync(
      join(tree[i % 3 ? 1 : 0], `step-${i}.js`),
      `export const link${i} = "${i % 7 ? i : LINK + LINK}";\n`.repeat(i % 9 ? 3 : 400),
    );
  execFileSync("git", ["init", "-q", "-b", BRANCH], { cwd: repo });
  for (const [i, days] of [365, -1].entries()) {
    const at = new Date(Date.now() - days * 86_400_000);
    const file = join(folder, `balance-${i}.md`);
    writeFileSync(file, `# ${NAMES[i]}\n\nOpening balance.\n`);
    utimesSync(file, at, at);
  }
}

const PICTURED = ["parcel", "help", "invoices", "menu"];
// [part of the shop, what came of it, its picture or a kind of its own]. The first of a part are its biggest.
// What the shop has planned, with one that waits on its owner, one after another job, and one that moved.
const plannedAt = (hour, minute = 0, day = 22) => new Date(2026, 11, day, hour, minute).getTime(),
  WORK = [
    ["today", "Gift cards can be sent on a day you choose", { on: "job", job: "mail", says: "the new mail template" }],
    ["today", "Plants that don't travel well say so before you pay"],
    ["today", "Which photo leads on the spring page?", { on: "you", says: "pick one of three" }],
    ["today", "A customer can change the address until the parcel is packed", null, "Two people asked this week"],
    ["today", "Refunds show up in the monthly totals"],
    ["today", "The search finds a plant by its old name"],
    ["tonight", "Every photo is made again at twice the size"],
    [
      "tonight",
      "Old orders move to the new table",
      { on: "else", says: "a full copy of the shop" },
      "It didn't fit last night",
    ],
    ...["The shop in French", "A page for each grower", "Subscriptions for soil"].map((says) => ["later", says]),
    ["later", "Old passwords are cleared out", { on: "you" }],
  ].map(([part, says, waits, why], i) => ({
    name: waits?.job === "mail" ? "gift-cards" : `plan-${i}`,
    part,
    says,
    start: { brief: "a.md", effort: i % 3 ? "high" : "medium", model: "opus" },
    ...(waits && { waits }),
    ...(why && { why }),
  })),
  TIMES = [
    { name: "carrier", says: "The carrier's prices change", at: plannedAt(18, 30) },
    { name: "copy", says: "The shop is copied", at: plannedAt(1, 15, 23), every: "day" },
    { name: "rent", says: "The greenhouse lease is up for renewal", at: new Date(2027, 0, 23, 11).getTime() },
  ],
  PLAN = { lines: [...WORK, ...TIMES], done: [] },
  QUIET_PLAN = { lines: [WORK[1], WORK[6], ...WORK.slice(-4), ...TIMES], done: [] },
  // As many as HQ has on its fullest day, the longest words and a chain of three among them, and one on a job that waits on you itself.
  FULL_PLAN = {
    lines: [
      ...WORK.slice(0, -4),
      ...[
        "The mail template says the shop's name once, also in a mail client that shows nothing but plain text",
        "A plant's page loads before its photos do",
        "Every price has its tax beside it",
        "The size guide opens at the right size",
        "Two people can pack one order",
        "The winter sale ends by itself",
        "A parcel that came back is counted once",
        "Old links to the blog still work",
        "The label printer says when it's out of paper",
        "Reviews with a photo come first",
        "The grower's own name is on each plant",
        "Search finds a plant by its color",
        "A customer sees what they bought before",
        "The shop's hours change with the season",
        "Coupons say when they end",
        "The cart remembers pots that go with a plant",
      ].map((says, i) => ({
        name: i ? `full-${i}` : "mail",
        part: i < 8 ? "today" : "tonight",
        says,
        start: { brief: "a.md", effort: i % 2 ? "high" : "medium", model: i % 5 ? "opus" : "sonnet" },
        ...([3, 4].includes(i) && { waits: { on: "job", job: `full-${i - 1}` } }),
        ...(i === 5 && { waits: { on: "job", job: "plan-2" } }),
      })),
      ...WORK.slice(-4),
      ...TIMES,
    ],
    done: [],
  },
  // How long 20 such jobs took, as HQ notes each down.
  TOOK = tookIn(
    [64, 41, 97, 38, 120, 72, 55, 88, 150, 47, 81, 66, 104, 59, 210, 35, 92, 76, 112, 69]
      .map((min, i) => JSON.stringify({ min, built: "claude-opus-5-6", effort: i % 2 ? "high" : "medium" }))
      .join("\n"),
  ),
  planFor = (scene) => (["begun", "two"].includes(scene) ? QUIET_PLAN : scene.startsWith("full") ? FULL_PLAN : PLAN);

const LIVE = [
  ["orders", "The order page says when a parcel left. The day and the time, under the parcel's number.", "parcel"],
  ["cart", "The menu stops jumping when you sign in. It waits until it knows who you are.", "menu"],
  ["cart", "The cart opens three times as fast. Also with 100 plants in it."],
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
  two: { live: 4, fixes: 1, hq: true },
  "full-morning": { live: 4, fixes: 2, hq: true },
  "full-day": { live: 9, fixes: 3, picks: 3, wrong: 1, hq: true },
  "full-night": { live: 14, fixes: 5, picks: 4, hq: true },
  evening: { live: 12, fixes: 4, picks: 4, reviewed: 2, mine: 2, wrong: 1, fixed: 1, read: 2, answered: 1, hq: true },
};
export const DAY_SCENES = Object.keys(DAYS);

// { day, stories, went }: the day as the page keeps it. `at(minutes)` is a time of it, and `picture(name)` one of the shop's.
export function shopDay(scene, { began, looked, picture, page }) {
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
  // From two in the night, as close together as brings it to the hour the scene is at.
  const step =
    {
      sixty: 10,
      evening: 20,
      midday: 27,
      workday: 70,
      slow: 88,
      two: 45,
      "full-morning": 18,
      "full-day": 18,
      "full-night": 18,
    }[scene] ?? 24;
  let minutes = -170;
  const at = () => new Date(began + (minutes += step) * 60_000).toISOString(),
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
    linkOf: ({ asks, entries }) =>
      [...asks, ...entries].some(({ title }) => title.includes("parcel left")) ? page("parcel-dates/plan.md") : null,
  });
  const live = stories.filter(({ kind }) => kind === "shipped");
  // The shop's owner was there in the morning, over lunch and since a while ago, and the print server fell over in the night.
  const midnight = new Date(began).setHours(0, 0, 0, 0),
    acts = [8, 8.4, 9.1, 9.6, 12, 12.5, 15.2, 15.8, 16.3].map((hour) => midnight + hour * 3_600_000),
    now = Math.max(moment, midnight),
    hours = hoursTold({
      stories,
      main,
      shipped: entries.filter(({ kind }) => kind === "shipped"),
      acts: acts.filter((at) => at <= now),
      began: midnight,
      now,
    });
  if (scene !== "slow")
    hours.wrong.unshift({ at: 4 * 60 + 17, says: "The label printer lost its connection", id: "wrong-0" });
  hours.ahead = aheadOf(planFor(scene), { now: looked, midnight });
  return {
    day,
    hours,
    coming: scene === "slow" ? null : comingOf(planFor(scene), { now: looked, midnight }),
    planned: scene === "slow" ? null : workOf(planFor(scene), { took: scene === "begun" ? null : TOOK }),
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
