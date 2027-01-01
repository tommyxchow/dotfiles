// The made-up home photos.sh photographs, so two sets differ only by the code
// and nothing real is ever in one. Run: node photos-demo.mjs <empty folder>
//
// It holds docs of each kind, and a repo with a change of each kind in it. With
// `parts`, `heavy`, `board`, `few` or `range` and the same folder it adds what those sets of photos.sh need. With `reviews <set>`, `cloud <set>`, `pushes <set>` or `why` it prints a stand-in
// for tc-side's reviews.mjs, cloud.mjs, badge.mjs or failure.mjs, whose answer is made up, so your own pull requests are never asked for or in a photo. The sessions in it
// are stand-ins.mjs.

import { addRange } from "./photos-range.mjs";
import { DAY_SCENES, addStatements, shopDay } from "./photos-day.mjs";
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { dayFrom, filled, headOf, theDay, withWords } from "../bin/today.mjs";
import { withFront } from "./shared/today-front.js";
import { empty, heavy, modelReply, numbers, things } from "./parts/tc-parts/made-up-numbers.js";

const plan = `# Stop the nav flicker on sign-in

Verdict: needs you: 1

**TL;DR**

- **The nav shows the logged-out links for a moment** after someone signs in.
- **It should wait for the session** before it draws.

## 1. What shows while it waits?

- **a. The nav's own shape, in gray.** Recommended: nothing jumps when the links arrive; drops the empty bar.
- **b. An empty bar.** Simpler, and the links pop in.
- **c. The old links.** What it does now.

## Acceptance

1. Signing in never shows a logged-out link.
2. A slow session shows the gray shape for as long as it takes.
`;
const report = `# Which invoices fail to export

Verdict: needs you: question 41

**TL;DR**

- **6 of 1,204 failed,** all with no email on the customer.

## Where they fail

| Step | Failed | Time |
|---|---|---|
| Read | 0 | 80 ms |
| Check | 6 | 12 ms |
| Write | 0 | 1.4 s |

The check reads the email before it knows there is one:

\`\`\`js
const to = invoice.customer.email.trim();
\`\`\`

## 41. Which date goes on a resent invoice?

![Both invoices, side by side](dates.png)

- **41a. The day it was first sent** (recommended), so it matches the one they have.
- **41b. The day it was sent again.** Simpler, and two invoices then say two dates.
`;
const guide = `# How a release goes out, from the last commit to the note customers read\n\nVerdict: good, nothing for you\n\nEach step waits for the one before it.\n`;
// One that's worth a read with nothing to do (reads.js), so the Inbox has Reads.
const worth = `# How three shops say when a parcel comes

Verdict: good, nothing for you

**Why you have this:** you asked what other shops do before we put a delivery date in the cart.

**Worth knowing:** A day people can plan on beats a sooner one that moves. All three say the last day it can be, and none says the first.

## What each of them says

| Shop | In the cart | After it left |
|---|---|---|
| The bookshop | By Friday | The day, and then the hour |
| The bike shop | In 3 to 5 days | The day |
| The garden shop | Nothing | A link to the carrier |

The bookshop counts from the hour you order. After 3pm it adds a day, and it says so right beside the date, so nobody wonders why it changed while they shopped.

The bike shop keeps a range all the way to the door. People write to ask about it more than about anything else, and most of them only want to know which day to be home.

The garden shop leaves it to the carrier. That's the least work, and it's also the only one of the three where the cart says nothing at all.

## What fits ours

We know the hour an order comes in and how long each carrier takes, so we can do what the bookshop does. The date would come from the same place as the one on the order page, and the two could never say different days.
`;
// Today (bin/today.mjs) as HQ and the log write it, and the program its page asks for the days before, which here has the same page for each.
const TODAY_WORDS = `**TL;DR**

- Nobody has to ask where their parcel is. Orders say when they left, help opens beside the cart, and that was half of the mail we got.
- The invoice date holds up work, so answer that first.
- The menu stops jumping today: one review is left.

## Better now

- [Every order says when its parcel left](../parcel-dates/plan.md). Open an old one to see the day and the hour.
- Help opens beside the cart. Press it with a full cart, and nothing in it moves.

## When you have a few minutes

- [How three shops say when a parcel comes](../delivery-date/plan.md), before we pick ours.

## What I'd do tomorrow

- Put the delivery date in the cart, since the hour an order comes in is known now.

## While you were away

- [Every invoice exports](../invoice-export/plan.md), also one with no email. The six that failed went out again.
- [Help opens beside the cart](../parcel-dates/plan.md), and the cart stays as it was.
- The menu keeps still while you sign in.
- One question holds up the resent invoices, and it waits in the Inbox.
- Nobody tried the shop on a phone yet.

## For you

- You asked “is the export done, no”, and it was taken as a no.
- End it with “right?”.
- Then nobody has to guess, and the answer comes a round sooner.
`;
const SHOP = join(import.meta.dirname, "test/shop"); // Made-up pages of the made-up shop, drawn for this.
// What went live on Today's front page, by the minute of the day it did. The log's own day begins at midnight and is told on other pages.
const WENT = [40, 95, 200, 212, 260, 330, 345, 390, 475, 500, 505, 520, 535, 548, 560, 571, 640, 700];
function today(home, put, scene) {
  const page = (name) => `../${name}`,
    size = [1280, 720],
    picture = (name) => ({ src: page(`shop/${name}.webp`), size }),
    stories = [
      {
        id: "ask-7",
        title: "The order page says when a parcel left",
        says: "The day and the time, under the parcel's number.",
        link: page("parcel-dates/plan.md"),
        picture: picture("parcel"),
      },
      {
        id: "ask-8",
        title: "The help pages open in the shop",
        says: "They open beside the cart, which stays as it was.",
        picture: picture("help"),
      },
      {
        id: "invoices",
        title: "Every invoice exports, also one with no email",
        says: "The six that failed went out again.",
        link: page("invoice-export/plan.md"),
        picture: picture("invoices"),
      },
      { id: "ask-9", title: "The footer says this year", says: "It takes the year from the clock." },
    ],
    facts = {
      waits: [
        { title: "41. Which date goes on a resent invoice?", link: page("invoice-export/report-failed-invoices.md") },
        { title: "Let the shop send mail from its own address", link: "https://domains.example.com/dns" },
      ],
      working: [
        { title: "The menu stops jumping when you sign in", link: page("nav-flicker/plan.md"), by: "nav-flicker" },
        { title: "Mail goes out from the shop's own address", by: "invoice-export" },
      ],
      ...shopDay("midday", { began: dayFrom(Date.now()), picture, page }),
    },
    before = {
      day: theDay(Date.now() - 86_400_000),
      title: "The menu knows who you are before it's drawn",
      picture: picture("menu-after"),
      next: {
        says: "Read what the review of the menu found, since checkout waits for it.",
        link: page("nav-flicker/plan.md"),
      },
    },
    front = {
      stories,
      day: facts.day,
      hours: facts.hours,
      planned: facts.planned,
      went: WENT.map((minutes, i) => [minutes, stories[i % stories.length].title]),
      night: { from: 0, to: 0, shipped: 4, stories: stories.slice(1) },
      working: facts.working,
      under_way: 5,
      waits: 2,
    };
  const written = withWords(filled("", facts, Date.now()), TODAY_WORDS);
  const hours = (n) => Date.now() - n * 3_600_000,
    away = {
      from: hours(9),
      to: hours(0.1),
      pictures: { 0: picture("invoices"), 1: picture("help"), 2: picture("menu-after") },
    };
  let pageText = withFront(written, { ...front, says: headOf(written), before, away }),
    updated = Date.now();
  // The day's three steps, with this many of them done.
  const planWith = (finished) => ({
    goal: "Make every order easy to follow.",
    items: [
      "Show when each parcel left.",
      "Put Help beside the cart after review.",
      "Check the invoice date with the shop.",
    ].map((says, i) =>
      i < finished
        ? {
            says: i ? "Help opens beside the cart." : "Parcel dates are live on orders.",
            picture: stories[i].picture,
            stands: "live",
          }
        : { says, stands: i === finished ? "working" : "next" },
    ),
  });
  if (DAY_SCENES.includes(scene)) {
    // Whole days, each at the hour it's called after.
    const [hour, minute] = {
      workday: [17, 40],
      sixty: [20, 10],
      slow: [16, 5],
      begun: [9, 20],
      midday: [12, 15],
      evening: [22, 15],
      two: [17, 5],
      "full-morning": [9, 5],
      "full-day": [17, 5],
      "full-night": [23, 5],
    }[scene];
    updated = new Date(2026, 11, 22, hour, minute).getTime();
    const its = shopDay(scene, { began: new Date(2026, 11, 22, 5).getTime(), looked: updated, picture, page }),
      isHeaded = ["sixty", "midday", "evening"].includes(scene),
      working = scene === "slow" ? [] : facts.working.slice(0, scene === "begun" ? 1 : 2),
      text = filled("", { waits: scene === "workday" ? facts.waits : [], working, day: its.day }, updated),
      // Nobody was away in the middle of one.
      paper = isHeaded ? withWords(text, TODAY_WORDS.replace(/\n## While you were away\n[^]*?(?=\n## |$)/, "")) : text;
    return {
      pageText: withFront(paper, {
        ...its,
        ...(isHeaded && { says: headOf(paper) }),
        working,
        under_way: working.length,
        waits: scene === "workday" ? 2 : 0,
        here: true,
        ...(["midday", "evening"].includes(scene) && { plan: planWith(scene === "midday" ? 1 : 2) }),
        ...(scene === "begun" && { before: { ...before, day: "2026-12-21" } }),
      }),
      updated: new Date(updated),
    };
  }
  if (scene && scene !== "full") {
    const overnight = scene === "tuesday",
      finished = scene === "evening" ? 2 : overnight || scene === "midday" ? 1 : 0,
      planned = ["tuesday", "monday", "return", "midday", "evening"].includes(scene),
      single = scene === "one" || scene === "past",
      live = single ? [stories[3]] : stories.slice(0, finished),
      working = facts.working
        .slice(0, scene === "working" ? 2 : scene === "first-hour" ? 1 : 0)
        .map((one, i) => ({ ...one, app: { animal: i ? "panda" : "tiger" } })),
      day = !planned ? before.day : scene === "monday" || scene === "return" ? "2026-12-18" : "2026-12-21",
      now = !planned
        ? scene === "past"
          ? new Date(`${before.day}T12:00`).getTime()
          : Date.now()
        : new Date(
            `${scene === "monday" ? "2026-12-21" : scene === "return" ? "2026-12-28" : "2026-12-22"}T${scene === "evening" ? "22:15" : scene === "midday" ? "12:15" : "08:00"}`,
          ).getTime();
    updated = now;
    const told = {
      groups: live.length ? [{ name: "", lines: live.map((one) => ({ ...one, kind: "live", main: true })) }] : [],
      counts: live.length ? { live: live.length } : {},
    };
    pageText = withFront(filled("", { waits: [], working, day: told }, now), {
      day: told,
      stories: live,
      went: live.map(({ title }, i) => [overnight ? 75 : i ? 16 * 60 : 5 * 60 + 15, title]),
      ...(overnight && { night: { from: now - 9 * HOUR, to: now - 0.1 * HOUR, shipped: 1, stories: live } }),
      working,
      under_way: working.length,
      waits: 0,
      ...(scene !== "new" && scene !== "working" && { before: { ...before, day, next: undefined } }),
      ...(planned && { plan: planWith(finished) }),
    });
  }
  if (scene) return { pageText, updated: new Date(updated) };
  mkdirSync(join(home, "docs/shop"), { recursive: true });
  for (const name of readdirSync(SHOP)) copyFileSync(join(SHOP, name), join(home, "docs/shop", name));
  put(
    join(home, "docs/parcel-dates/plan.md"),
    "# An order says when its parcel left\n\nVerdict: good, nothing for you\n\n![An order with the day and the hour](../shop/parcel.webp)\n",
  );
  put(join(home, "docs/today/plan.md"), pageText);
  const days = Array.from({ length: 12 }, (_, i) => {
    const at = Date.now() - (i + 1) * 86_400_000;
    return {
      day: theDay(at),
      // The day it is until five in the morning, as its page is called.
      title: new Date(`${theDay(at)}T12:00`).toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      }),
    };
  });
  put(
    join(home, ".local/state/today", `${days[0].day}.md`),
    withFront(
      `# ${days[0].title}\n\nVerdict: no question or request waits for you.\n\n**TL;DR**\n\n- ${before.title}.\n`,
      {
        says: {
          title: before.title,
          rest: "It waits for the session, so the links are right the first time. Six reviews came back clean.",
        },
        stories: [
          {
            id: "menu",
            title: "The menu no longer jumps when you sign in",
            says: "Gray bars hold its place until it knows.",
            picture: {
              src: `${home.replaceAll("\\", "/")}/docs/shop/menu-after.webp`,
              size,
            },
          },
        ],
        went: WENT.slice(3, 11).map((minutes) => [minutes, "The menu no longer jumps when you sign in"]),
        working: [],
        under_way: 0,
        waits: 0,
      },
    ),
  );
  put(
    join(home, ".local/bin/activity"),
    // A recap is the real one's, of the made-up log.
    `const [, , part, way] = process.argv;\nif (part === "recap") process.exitCode = await (await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, "../bin/activity.mjs")).href)})).main(process.argv.slice(2));\nif (way === "--days") console.log(${JSON.stringify(JSON.stringify(days))});\nif (way === "--day") console.log(${JSON.stringify(`${home.replaceAll("\\", "/")}/.local/state/today/${days[0].day}.md`)});\n`,
  );
}
// The one doc of a session at work, as its worker started it and as it goes on.
const going = (title, stands, more = "") =>
  `# ${title}\n\nVerdict: good, nothing for you: with HQ\n\n**Why you have this:** you said "six invoices never went out".\n\n## Where it stands\n\n${stands}\n${more}\n## Details\n`;
const DOCS = {
  "nav-flicker/plan.md": plan,
  "invoice-export/plan.md": going(
    "Every invoice exports, also one with no email",
    "The six that failed go out now, and the tests run. Next, a review by someone who hasn't seen it.",
  ),
  "tax-rules/plan.md": going("How each country rounds its tax", "Just started, reading what you asked for."),
  "invoice-export/report-failed-invoices.md": report,
  "releases/guide.md": guide,
  "delivery-date/plan.md": worth,
};

const lines = (n, of) => Array.from({ length: n }, (_, i) => of(i + 1)).join("\n") + "\n";
const invoice = (total) => lines(60, (i) => (i === 30 ? `  return ${total};` : `  // line ${i} of the invoice total`));
const LONG = "src/components/invoices/customer-email-address-verification-banner.test.tsx";
// One file of each other kind, so a photo of Files shows its icons.
const KINDS = {
  ".gitignore": "dist\n",
  "index.html": "<main></main>\n",
  "package.json": "{}\n",
  "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
  "release.sh": "git push\n",
  "src/logo.svg": "<svg/>\n",
  "src/seed.sql": "select 1;\n",
  "src/shop.css": "main {}\n",
  "src/totals.py": "print(1)\n",
  "src/worker.go": "package main\n",
};
const COMMITTED = {
  "src/nav.js": "export const links = [];\n",
  "src/invoice.js": invoice("sum(rows)"),
  "src/old-export.js": lines(8, (i) => `export const step${i} = ${i};`),
  [LONG]: "test.todo('shows the banner');\n",
  "README.md": "# Shop\n",
  ...KINDS,
};
const CHANGED = {
  "src/nav.js": "export const links = null; // until the session loads\nexport const waiting = () => links === null;\n",
  "src/invoice.js": invoice("sum(rows) - discount"),
  [LONG]: lines(12, (i) => `test('shows the banner for case ${i}', () => {});`),
  "src/skeleton.js": lines(5, (i) => `export const bar${i} = "gray";`),
};

const BOARD =
  "# Board\n\n## Needs you\n\n- 41. invoice-export: which date goes on a resent invoice? (a, pick: the day it was first sent / b: the day it was sent again). See ~/docs/invoice-export/report-failed-invoices.md.\n";
// Writes a day of the activity log, the day its last entry is from. Just after midnight there can be none yet.
function logged(home, entries) {
  if (!entries.length) return;
  const day = new Date(entries.at(-1).at),
    two = (n) => String(n).padStart(2, "0"),
    file = join(
      home,
      `.local/state/activity/${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}.jsonl`,
    );
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
}
// What the person asked for (`activity ask`), some in each place one can stand. Those that finished did at midnight today, so that two sets say the same.
function requested(home, when) {
  const today = new Date(when);
  today.setDate(today.getDate() + 1);
  today.setHours(0, 0, 0, 0);
  const docs = `${home.replaceAll("\\", "/")}/docs`,
    ask = (n, stands, title, more = "", rest = {}) => ({
      id: `ask-${n}`,
      at: (stands === "live" || stands === "answered" ? today : new Date(when.getTime() + n * 60_000)).toISOString(),
      ask: stands,
      asked: new Date(when.getTime() - 3 * 3_600_000 + n * 60_000).toISOString(),
      title,
      more,
      ...rest,
    });
  writeFileSync(join(home, "docs/nav-flicker/before-after.png"), swatch(1200, 800));
  writeFileSync(join(home, "docs/invoice-export/dates.png"), swatch(2240, 930)); // The shape picture.mjs gives a question's choices.
  logged(home, [
    ask(1, "needs-you", "Pick the date a resent invoice shows", "Say which date, question 41", {
      links: [`${docs}/invoice-export/report-failed-invoices.md`],
    }),
    ask(
      2,
      "working",
      "Can the menu stop jumping when I sign in? It's the first thing people see",
      "It waits for the session now; the gray bars are left",
      {
        said: "When I sign in the menu shows up twice, like it jumps from the logged out links to the real ones. Can we stop that? It's the first thing people see, so it makes the whole shop feel broken.",
        by: "nav-flicker",
        links: [`${docs}/nav-flicker/plan.md`],
      },
    ),
    ask(3, "working", "Why do some invoices not export?", "", {
      said: "how come some invoices never make it into the export? i only noticed because a customer asked",
      by: "invoice-export",
    }),
    ask(
      40,
      "needs-you",
      "Let the shop send mail from its own address",
      "Paste the record in your domain's DNS settings. Then save it.",
      {
        said: "can our mails come from the shop's own address? some customers think they're spam",
        by: "invoice-export",
        copy: "v=spf1 include:mail.example.com ~all",
        links: ["https://domains.example.com/dns"],
        steps: [
          "Open Domains, then the shop's name, then DNS records",
          "Press Add record and choose TXT",
          "Paste the words into Value and press Save",
        ],
      },
    ),
    ask(4, "next", "Let people check out without an account"),
    ask(5, "next", "Remember the last address someone typed"),
    ask(6, "next", "Show the delivery date in the cart"),
  ]);
  logged(home, [
    ask(7, "live", "Say when a parcel left on the order page", "The day and the time, under the parcel's number.", {
      said: "people keep writing in to ask if their parcel left yet. can the order page just say it?",
      by: "parcel-dates",
      links: [`${docs}/nav-flicker/before-after.png`, `${docs}/releases/guide.md`],
    }),
    // A short question with a short answer, and one whose answer is longer than what shows at once.
    ask(10, "answered", "Do we charge tax on gift cards?", "No. The tax comes when someone pays with the card.", {
      said: "do we charge tax when someone buys a gift card? a customer says the shop down the road does",
      by: "tax-rules",
    }),
    ask(
      11,
      "answered",
      "How do other shops say when a parcel comes?",
      "Pick one day people can plan on, not a range. Of the three shops I looked at, the bookshop does it best: it says the last day the parcel can come, and the hour once it has left. The bike shop shows a range of days, and most of its mail is people asking which day to be home. The garden shop says nothing in the cart, so people find out at the carrier. We already know the hour an order comes in and how long each carrier takes. So the cart can show one day, from the same place as the order page.",
      {
        said: "before we put a delivery date in the cart, how do other shops do it? do they say a day, or like a range?",
        by: "delivery-date",
        links: [`${docs}/delivery-date/plan.md`],
      },
    ),
    ask(8, "live", "Make the help pages open in the shop", "They open beside the cart, which stays as it was."),
    ask(9, "live", "The footer still says last year", "It takes the year from the clock."),
  ]);
}
// A plain picture of a few blocks, since none is in the repo.
function swatch(w, h) {
  const row = (y) =>
      Buffer.concat([
        Buffer.from([0]),
        Buffer.from(
          Array.from({ length: w }, (_, x) =>
            y < h / 6 ? 200 : x % (w / 3) > w / 30 && y % (h / 3) > h / 30 ? 90 + Math.floor(x / (w / 3)) * 40 : 30,
          ),
        ),
      ]),
    part = (name, data) => {
      const body = Buffer.concat([Buffer.from(name), data]),
        ends = Buffer.alloc(8);
      ends.writeUInt32BE(data.length, 0);
      ends.writeUInt32BE(crc32(body), 4);
      return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
    },
    head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8; // Eight bits a pixel, and all of them gray.
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    part("IHDR", head),
    part("IDAT", deflateSync(Buffer.concat(Array.from({ length: h }, (_, y) => row(y))))),
    part("IEND", Buffer.alloc(0)),
  ]);
}

// What Analytics opens with, and in place of the program that works it out one that has nothing left to do.
function analytics(home, make) {
  const now = Date.now();
  for (const [file, text] of [
    [".local/state/analytics/week.json", JSON.stringify(make(now, 7))],
    [".local/state/analytics/month.json", JSON.stringify(make(now, 28))],
    [".local/state/analytics/week-things.json", JSON.stringify(things(make(now, 7)))],
    [".local/state/analytics/month-things.json", JSON.stringify(things(make(now, 28)))],
    [".local/bin/token-spend", `console.log(${JSON.stringify(JSON.stringify(modelReply(now, make)))});\n`],
  ]) {
    mkdirSync(dirname(join(home, file)), { recursive: true });
    writeFileSync(join(home, file), text);
  }
}

function build(home) {
  // PowerShell looks under USERPROFILE and otherwise writes its module cache in the checkout.
  if (process.platform === "win32") mkdirSync(join(home, "AppData/Local"), { recursive: true });
  analytics(home, numbers);
  const put = (file, text) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  // Noon yesterday, since a time of day would differ between two sets.
  const when = new Date();
  when.setDate(when.getDate() - 1);
  when.setHours(12, 0, 0, 0);
  for (const [name, text] of Object.entries(DOCS)) {
    put(join(home, "docs", name), text);
    utimesSync(join(home, "docs", name), when, when);
  }
  today(home, put);
  // A question on HQ's board, and a new day: things happened and got decided yesterday, and nothing has yet today.
  put(join(home, ".local/state/hq/board.md"), BOARD);
  logged(home, [
    {
      id: "y1",
      at: when.toISOString(),
      kind: "shipped",
      title: "The order page says when a parcel left",
      more: "It used to say only that it had.",
      by: "parcel-dates",
      repo: "shop",
      links: ["https://example.com/shop/commit/50ab30c7f417ed"],
    },
    {
      id: "y3",
      at: when.toISOString(),
      kind: "shipped",
      title: "Every invoice exports now",
      by: "export-check",
      repo: "shop",
      report: `${when.toISOString().slice(0, 10)}-y3.md`, // Alone in its story, or its report doesn't show. With what has corners of its own in it.
    },
    {
      id: "y2",
      at: when.toISOString(),
      kind: "decided",
      title: "38a: The day and the hour. What does the order page say once a parcel left?",
      more: "38. What does the order page say once a parcel left? Picked a, the day and the hour. Over b, the day alone.",
      by: "parcel-dates",
      repo: "shop",
      answers: [
        {
          id: "38",
          key: "38",
          title: "What does the order page say once a parcel left?",
          pick: "a",
          says: "the day and the hour",
        },
      ],
    },
  ]);
  put(
    join(home, `.local/state/activity/reports/${when.toISOString().slice(0, 10)}-y3.md`),
    "Every invoice exports now.\n\n```\nbun test\n12 pass\n```\n\n| Invoices | Sent |\n|-|-|\n| Paid | 6 |\n| Open | 2 |\n",
  );
  requested(home, when);
  const repo = join(home, "Developer/shop");
  const git = (...args) =>
    execFileSync(
      "git",
      ["-C", repo, "-c", "user.name=Demo", "-c", "user.email=demo@example.com", "-c", "commit.gpgsign=false", ...args],
      { stdio: "ignore", windowsHide: true },
    );
  for (const [name, text] of Object.entries(COMMITTED)) put(join(repo, name), text);
  git("init", "-b", "main");
  git("add", ".");
  git("commit", "-m", "feat(shop): add the nav and the invoice total", "--date", when.toISOString());
  // nav-flicker has a worktree of its own with a commit nobody has pushed, so what it asks about is there to count.
  git("remote", "add", "origin", "https://example.com/shop.git");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  const own = join(home, "Developer/nav-flicker");
  git("worktree", "add", "-b", "nav-flicker", own);
  for (const name of ["src/nav.js", "src/skeleton.js"]) put(join(own, name), CHANGED[name]);
  git("-C", own, "add", ".");
  git("-C", own, "commit", "-m", "fix(nav): wait for the session");
  // Where the other stand-in sessions are at work (stand-ins.mjs): a worker's worktree with changes in it, a small fix that's
  // committed and not pushed, a second repo, and a folder that is no repo.
  const exports = join(home, "Developer/invoice-export");
  git("worktree", "add", "-b", "invoice-export", exports);
  put(join(exports, "src/invoice.js"), CHANGED["src/invoice.js"]);
  const footer = join(home, "Developer/footer-year");
  git("worktree", "add", "-b", "footer-year", footer);
  put(join(footer, "index.html"), "<main></main>\n<footer>2026</footer>\n");
  git("-C", footer, "commit", "-am", "fix(footer): show this year");
  mkdirSync(join(home, "Developer/notes"));
  const billing = join(home, "Developer/billing");
  put(join(billing, "export.js"), invoice("rows.length"));
  git("-C", billing, "init", "-b", "main");
  git("-C", billing, "add", ".");
  git("-C", billing, "commit", "-m", "feat(export): write every invoice to one file");
  for (const [name, text] of Object.entries(CHANGED)) put(join(repo, name), text);
  rmSync(join(repo, "src/old-export.js"));
}

// What `photos.sh parts` adds, so every list has its hard cases: a day of activity with one of each kind, a doc nobody has read, and a second repo whose changes are one session's own.
function addParts(home) {
  const put = (name, text) => {
    mkdirSync(dirname(join(home, name)), { recursive: true });
    writeFileSync(join(home, name), text);
  };
  put(
    "docs/checkout/plan-one-page-checkout-with-saved-cards-and-a-guest-path.md",
    `# One page checkout, with saved cards and a guest path that remembers the email address\n\nVerdict: good, nothing for you\n\n**TL;DR**\n\n- **Checkout is one page.** It was three.\n\n## What changes\n\nThe card form moves under the address.\n`,
  );
  const now = Date.now(),
    at = (minutes) => new Date(now - minutes * 60_000).toISOString(),
    doc = `${home.replaceAll("\\", "/")}/docs/invoice-export/report-failed-invoices.md`;
  const lines = [
    {
      id: "p1",
      at: at(9),
      kind: "shipped",
      title: "The help pages open in the shop, and not in a new tab",
      more: "The cart stays as it was. It used to come back empty.",
      by: "help-pages",
      repo: "shop",
      links: ["https://example.com/shop/commit/0ab30c7f417ed5"],
    },
    {
      id: "p2",
      at: at(16),
      kind: "decided",
      title: "20a: Keep the nav's own shape. What shows while it waits?",
      more: "20. What shows while it waits? Picked a, the nav's own shape. Over b, an empty bar; c, the old links.",
      by: "nav-flicker",
      repo: "shop",
      links: [doc],
      answers: [
        { id: "20", key: "20", title: "What shows while it waits?", pick: "a", says: "the nav's own shape", doc },
      ],
    },
    {
      id: "p3",
      at: at(24),
      kind: "wrong",
      title: "The export job timed out twice",
      more: "Both runs stopped at 1,204 invoices.",
      by: "invoice-export",
      repo: "billing",
      links: [],
    },
    {
      id: "p4",
      at: at(31),
      kind: "read",
      title: "Which invoices fail to export",
      by: "invoice-export",
      repo: "billing",
      links: [doc],
    },
  ];
  logged(home, lines.reverse());
  put("Developer/billing/export.js", invoice("rows.filter(ready).length"));
}

// What `photos.sh heavy` adds: far more of everything than fits, and every word as long as a real one gets.
function addHeavy(home) {
  addParts(home);
  analytics(home, heavy);
  const put = (name, text) => {
    mkdirSync(dirname(join(home, name)), { recursive: true });
    writeFileSync(join(home, name), text);
  };
  const wordy =
    "Should the export stop at the first invoice it can't read, or skip it, write down its number and the customer it belongs to, and go on to the next one until it has been through all 1,204 of them?";
  const link =
    "https://example.com/shop/billing/invoices/export?from=2024-01-01&to=2026-12-31&status=unpaid,overdue,refunded&columns=number,customer,address,total";
  const path = "~/docs/invoice-export/report-failed-invoices.md",
    asks = Array.from(
      { length: 9 },
      (_, i) =>
        `- ${50 + i}. banner-copy-${(i % 3) + 1}: which words go on banner ${i + 1}? (a, pick: Check your email / b: Confirm it's you). See ${path}.`,
    );
  put(
    ".local/state/hq/board.md",
    `# Board\n\n## Needs you\n\n- 41. invoice-export: ${wordy[0].toLowerCase()}${wordy.slice(1, -1)}? (a, pick: skip it and write its number, its customer and its total to a list you can work through afterward / b: stop at once / c: ${link} / d: ask each time / e: leave it as it is). See ${path}.\n${asks.join("\n")}\n`,
  );
  const words =
    "Move every saved card and billing address to the new checkout tables, one country at a time, and keep the old ones readable until the last";
  for (let i = 1; i <= 24; i++)
    put(
      `docs/${i % 5 ? "checkout" : `customer-email-address-verification-and-reminders-${i}`}/plan-${i}.md`,
      `# ${i % 4 ? `Checkout, part ${i}` : `${words} (${i})`}\n\nVerdict: ${i % 6 ? "good, nothing for you" : `needs you: ${wordy}`}\n\n**TL;DR**\n\n- **${words}.** ${wordy}\n`,
    );
  const options = ["a", "b", "c", "d", "e"]
    .map((letter, i) => `- **${letter}. ${i ? words : "Skip it"}.** ${i ? "" : "Recommended: "}${wordy} ${wordy}`)
    .join("\n");
  put(
    "docs/nav-flicker/plan.md",
    `# ${words}\n\nVerdict: needs you: ${wordy}\n\n**TL;DR**\n\n${Array.from({ length: 12 }, () => `- **${words}.** ${wordy}`).join("\n")}\n\n## 1. ${wordy}\n\n${options}\n\n## The numbers\n\n| ${Array.from({ length: 12 }, (_, i) => `Column ${i + 1}`).join(" | ")} |\n|${"---|".repeat(12)}\n${Array.from({ length: 30 }, (_, row) => `| ${Array.from({ length: 12 }, (_, i) => (i ? 1204 * (row + i) : words)).join(" | ")} |`).join("\n")}\n\n\`\`\`js\nconst to = "${link}${link}";\n\`\`\`\n\n${Array.from({ length: 40 }, (_, i) => `## Part ${i + 1}, ${words}\n\n${wordy}`).join("\n\n")}\n`,
  );
  const now = Date.now(),
    kinds = ["shipped", "decided", "wrong", "read"];
  const entries = Array.from({ length: 70 }, (_, i) => ({
    id: `h${i}`,
    at: new Date(now - (70 - i) * 7 * 60_000).toISOString(),
    kind: kinds[i % 4],
    title: i % 3 ? `${words} ${i}` : `Banner ${i}`,
    more: `${wordy} ${link} ${wordy}`,
    by: i % 2 ? "move-saved-cards-to-new-checkout" : "nav-flicker",
    repo: "shop",
    links: [],
  })).filter((one) => new Date(one.at).getDate() === new Date(now).getDate());
  logged(home, entries);
  const stands = ["needs-you", "working", "next", "live", "answered", "not-doing"];
  logged(
    home,
    Array.from({ length: 80 }, (_, i) => ({
      id: `ask-${100 + i}`,
      at: new Date(now - i * 1000).toISOString(),
      ask: stands[i % 6],
      asked: new Date(now - (i + 1) * 3_600_000).toISOString(),
      title: i % 4 ? words : `Banner ${i}`,
      more: i % 5 ? `${wordy} ${link} ${wordy} ${wordy}` : "",
      by: i % 2 ? "move-saved-cards-to-new-checkout" : "nav-flicker",
      links:
        i % 3
          ? Array.from({ length: 5 }, (_, n) => `${home.replaceAll("\\", "/")}/docs/checkout/plan-${n + 1}.md`)
          : [],
    })),
  );
  addStatements(home, swatch);
}

// Your requests as they are after a few busy days, about 90 in every place one can stand, with 40 not started.
const REQUESTS = {
  "needs-you": [
    "Pick the plan for new accounts|The first sign-in asks for it, and waits on you.",
    "Try the parcel page on your phone|Open two orders and swipe between them.",
    "Say if the old export page can go|Nobody has opened it for 40 days.",
  ],
  working: [
    "Search finds an order by its street|Typing half a street finds it too; the speed is left|search-speed",
    "Every country rounds its own tax|Twelve of 27 countries are done|tax-rules",
    "Receipts say who paid||receipts",
    "Make the refund page twice as fast|It took 2.1 seconds and takes 1.4 now|refund-speed",
    "Move the help pages beside the cart||help-pages",
    "Say which parcel is late before the customer asks us about it|It reads the carrier's times every ten minutes|late-parcels",
    "One color for a warning everywhere||warning-color",
  ],
  next: [
    "Sort orders by when they leave",
    "A dark theme for the invoice PDF",
    "Remember the last filter on Orders",
    "Show the week's returns as a chart",
    "Tell me when a card is about to expire",
    "Print two labels on one page",
    "Undo for a deleted note",
    "A shortcut for the next order",
    "Shorter words on the empty cart",
    "Copy a whole address with one press",
    "Group the parcels by carrier",
    "Keep my place when I go back to a long list of orders, and mark the one I was reading",
    "Warn before two people edit one order",
    "Bigger buttons on the packing screen",
    "Show who changed a price",
    "Import last year's customers",
    "A page for a carrier's own times",
    "Let a customer change their address after paying",
    "Say how long a refund takes",
    "One search for orders and customers",
  ],
  later: [
    "Look at the new tax rules|From DAY on",
    "Renew the shop's certificate|From DAY on",
    "Count the stock again|After the sale, on DAY",
  ],
  live: [
    "The date and time under a parcel's number",
    "The banner asks customers to check their email",
    "Orders load twice as fast",
    "Round the totals in billing",
    "A check before the receipts go out again",
    "Empty rows are gone from the export",
    "The cart keeps its things after a restart",
    "The size chart opens in place",
    "A price with no cents has no dot",
    "The search box keeps the last words",
    "Late parcels are at the top",
    "Two taps less to refund",
    "The phone number is a link",
  ],
  answered: [
    "How many orders came in this week?|412, which is 38 more than last week.",
    "Which carrier is the slowest?|The one for the islands, by two days.",
    "Why was the shop slow on Monday?|A backup ran at noon.",
    "Can a customer pay in two parts?|Not yet. The card form takes one payment.",
  ],
};
function addBoard(home) {
  const now = Date.now(),
    docs = `${home.replaceAll("\\", "/")}/docs`;
  const dayIn = (days) => {
    const day = new Date(now + days * 86_400_000);
    return `${day.getMonth() + 1}/${day.getDate()}`;
  };
  let n = 200;
  const all = Object.entries(REQUESTS).flatMap(([stands, titles]) => {
    const some = stands === "next" ? [...titles, ...titles.map((title) => `${title}, on a phone too`)] : titles;
    return some.map((it, i) => {
      const [title, more = "", by = ""] = it.split("|");
      n++;
      return {
        id: `ask-${n}`,
        at: new Date(now - (i + 1) * 23 * 60_000).toISOString(),
        ask: stands === "later" ? "next" : stands,
        asked: new Date(now - (i + 5) * 5 * 3_600_000).toISOString(),
        title,
        more: more.replace("DAY", dayIn(i + 9)),
        by,
        links: i % 3 ? [] : [`${docs}/${i % 2 ? "nav-flicker/before-after.png" : "nav-flicker/plan.md"}`],
      };
    });
  });
  // And what went live that nobody asked for: one session's by itself, and HQ's own.
  const shipped = (id, minutes, by, title) => ({
    id,
    at: new Date(now - minutes * 60_000).toISOString(),
    kind: "shipped",
    title,
    by,
    repo: "shop",
    links: [],
  });
  logged(home, [
    ...all,
    shipped("b1", 31, "Faster tests", "The tests take half as long"),
    shipped("b2", 58, "hq", "A newer list of countries"),
  ]);
  // And a second list of work beside them, as docs/mods.md has it.
  const at = (hours) => new Date(now - hours * 3_600_000).toISOString(),
    ticket = (id, state, title, rest = {}) => ({ id, number: `ABC-${id}`, state, title, ...rest }),
    tickets = {
      columns: [
        { id: "todo", name: "To do", mark: "next" },
        { id: "doing", name: "In progress", mark: "working" },
        { id: "review", name: "In review", mark: "waiting" },
        { id: "done", name: "Done", mark: "done" },
      ],
      cards: [
        ticket("41", "todo", "Search finds nothing after a space at the end", {
          priority: "Urgent",
          kind: "Bug",
          note: "Two customers wrote about it this week.",
          when: at(2),
          link: "https://tickets.example.com/41",
        }),
        ticket("44", "todo", "Offer a second address at checkout", {
          kind: "Feature",
          priority: "Medium",
          when: at(50),
          link: "https://tickets.example.com/44",
        }),
        ticket("47", "todo", "Let a shop hide a carrier", { priority: "Low", when: at(75) }),
        ticket("48", "todo", "Labels in the customer's own language", {
          person: "Robin",
          priority: "Someday",
          when: at(98),
          link: "https://tickets.example.com/48",
        }),
        // One with no number, as from a list that has none.
        ticket("49", "todo", "Ask what the export is used for", { number: null, when: at(120) }),
        ticket("38", "doing", "Totals differ by a cent between the cart and the receipt", {
          person: "Sam",
          priority: "High",
          note: "The cart rounds each line and the receipt rounds the sum.",
          when: at(1),
          link: "https://tickets.example.com/38",
        }),
        ticket("35", "review", "Show the carrier's own times", {
          person: "Robin",
          priority: "High",
          when: at(5),
          link: "https://tickets.example.com/35",
        }),
        ticket("30", "done", "The export takes every country", { person: "Sam", priority: "High", when: at(26) }),
      ],
    };
  mkdirSync(join(home, ".config/tc"), { recursive: true });
  writeFileSync(join(home, "tickets.mjs"), `console.log(${JSON.stringify(JSON.stringify(tickets))});\n`);
  writeFileSync(
    join(home, ".config/tc/board.json"),
    JSON.stringify({ name: "Tickets", command: ["node", `${home.replaceAll("\\", "/")}/tickets.mjs`] }),
  );
}

// What `photos.sh few` has: one session with no HQ and then none, an empty board, one doc with a line in it and one worth a read, and a repo with
// nothing changed.
function addFew(home) {
  analytics(home, empty);
  for (const name of ["docs/invoice-export", "docs/releases"]) rmSync(join(home, name), { recursive: true });
  writeFileSync(join(home, "docs/nav-flicker/plan.md"), "# Nav\n\nOk.\n");
  mkdirSync(join(home, ".local/state/hq"), { recursive: true });
  writeFileSync(join(home, ".local/state/hq/board.md"), "# Board\n\n## Needs you\n\nNothing.\n");
  // One request, and nothing finished today.
  const log = join(home, ".local/state/activity");
  for (const name of readdirSync(log)) {
    if (name === "reports") continue; // The folder of them.
    const kept = readFileSync(join(log, name), "utf8")
      .split("\n")
      .filter((line) => !line.includes('"ask-') || line.includes('"ask-6"'));
    if (kept.join("")) writeFileSync(join(log, name), kept.join("\n"));
    else rmSync(join(log, name));
  }
  // Git for Windows' cache of a folder doesn't have a file it wrote a moment ago, and calls that an error (12/27).
  const back = ["-C", join(home, "Developer/shop"), "-c", "core.fscache=false", "checkout", "--", "."];
  execFileSync("git", back, { stdio: "ignore", windowsHide: true });
  rmSync(join(home, "Developer/shop/src/skeleton.js"));
}

const HOUR = 3_600_000,
  review = (number, title, by, hours, more = {}) => ({
    number,
    title,
    url: `https://example.com/shop/pull/${number}`,
    repo: "shop",
    by,
    added: 310,
    removed: 41,
    files: 12,
    ci: "passed",
    mine: true,
    team: null,
    asked: Date.now() - hours * HOUR - 60_000,
    ...more,
  });
function reviews(set) {
  const few = [
    review(228, "feat(orders): show tax on the order page", "Ada Lovelace", 50),
    review(233, "fix(uploads): cap retries on the upload queue", "Sam Rivera", 3, {
      added: 84,
      removed: 12,
      files: 6,
      ci: "running",
    }),
    review(230, "refactor(billing): rename the billing address fields", "Lin Chen", 27, {
      added: 22,
      removed: 22,
      files: 9,
      ci: "failed",
      mine: false,
      team: "Payments",
    }),
  ];
  const heavy = Array.from({ length: 50 }, (_, i) =>
    review(
      1204 + i,
      i % 3
        ? `feat(checkout): move saved card ${i} to the new checkout tables`
        : "fix(customer-email-address-verification): keep the banner's place in the list when a customer changes their email address twice before the first message has arrived",
      i % 4 ? "Aleksandra Wiśniewska-Kowalczyk" : null,
      1 + i * 31,
      {
        added: i % 5 ? 12_345 : 0,
        removed: i % 5 ? 1_204 : 0,
        files: i % 7 ? 318 : 1,
        ci: [null, "failed", "running", "passed"][i % 4],
        mine: i < 7,
        team: i % 2 ? "Customer Communications and Notifications Platform" : null,
      },
    ),
  );
  const list = { few: [], heavy }[set] ?? few;
  console.log(
    `console.log(${JSON.stringify(JSON.stringify({ hosts: { "github.com": { total: set === "heavy" ? 74 : list.length, reviews: list } } }))});`,
  );
}

// The sessions in the cloud: one that waits on you, one that builds, one in review, one that waits for its tests, and an idle one that says nothing of itself.
// With `heavy` they're more than are shown.
function cloudOf(set) {
  const now = Date.now(),
    MIN = 60_000;
  const one = (name, goal, minutes, more = {}) => ({
    id: `session_${name}`,
    name,
    title: name,
    goal,
    started: now - minutes * MIN,
    repo: { host: "example.com", owner: "example", repo: "shop" },
    branch: `claude/${name}`,
    url: "https://example.com/code",
    state: "running",
    since: now - minutes * MIN,
    seen: now - 6 * MIN,
    push: null,
    pr: null,
    ...more,
  });
  const push = { at: now - 12 * MIN, title: "feat(search): rank exact names first", url: "https://example.com/c" };
  // What one says of itself, `at` and `began` minutes ago. The look is six old, and what's newer than that has the last word.
  const says = (step, words, at, began, more = {}) => ({
    ...(at < 6 && { state: null, since: null }),
    note: { at: now - at * MIN, step, since: now - began * MIN, done: ["plan"], waits: false, says: words, ...more },
  });
  const few = [
    one("refund-email", "A refund sends its email once", 38, {
      state: "needs",
      since: now - 9 * MIN,
      ...says("build", "Asks which address a refund goes to", 9, 26),
    }),
    one("type-check", "The type check runs in half the time", 22, {
      repo: { host: "example.com", owner: "example", repo: "billing" },
      ...says("build", "Splitting the check by package", 4, 17),
    }),
    one("search-order", "The search finds an exact name first", 95, {
      push,
      pr: { number: 236, title: "feat(search): rank exact names first", url: "https://example.com/p", draft: true },
      ...says("review", "A second reader goes over the ranking", 3, 11, { done: ["plan", "build"] }),
    }),
    one("country-taxes", "Each country's tax rule is in one table", 70, {
      push: { ...push, at: now - 8 * MIN, title: "feat(tax): one table for every country" },
      ...says("review", "Waiting for its tests", 7, 20, { done: ["build"], waits: true }),
    }),
    one("photo-upload", "A photo uploads again by itself after a lost connection", 1560, {
      state: "idle",
      since: now - 12 * MIN,
      push: { ...push, at: now - 14 * MIN, title: "fix(photos): try a lost upload again" },
    }),
  ];
  const heavy = Array.from({ length: 12 }, (_, i) =>
    one(
      `cloud-session-${i}`,
      "The customer's email address keeps its place in every list it's shown in",
      900 - i * 60,
      {
        ...(i < 2 && { state: "needs" }),
        ...(i > 9 && { state: "idle", since: now - i * 200 * MIN }),
        ...(i % 3 === 0 && { push }),
        ...(i % 4 === 1 &&
          says("uat", "Tries the banner in every browser the shop's customers still come with", 2, 30)),
        ...(i % 4 === 2 && { seen: now - 64 * MIN }),
        ...(i === 3 && {
          id: null,
          ref: "a1",
          name: "Investigate why the customer email address verification banner flickers",
          goal: null,
          started: null,
          repo: null,
          branch: null,
        }),
      },
    ),
  );
  return { at: now, checked: now - 2 * MIN, sessions: { few: [], heavy }[set] ?? few };
}
const cloud = (set) => console.log(`console.log(${JSON.stringify(JSON.stringify(cloudOf(set)))});`);

// Stand-ins for tc-side/badge.mjs and failure.mjs, since GitHub is never asked here: the real one's answer, with a push to main and a
// pull request that failed, and why.
const RUNS = "https://github.com/example/shop/actions/runs",
  LONGEST = "feat(customer-email-address-verification): ask again when a customer changes their email address twice";
function pushes(set) {
  const at = (minutes) => `Date.now() - ${minutes} * 60_000`,
    title = set === "heavy" ? LONGEST : "fix(totals): round each line before adding them up";
  console.log(`import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const args = process.argv.slice(2),
  said = execFileSync(process.execPath, [fileURLToPath(new URL("./badge-real.mjs", import.meta.url)), ...args], { encoding: "utf8", windowsHide: true });
if (args[0] !== "--pipeline") process.stdout.write(said);
else {
  const all = JSON.parse(said);
  if (all.repos["example.com/shop"])
    all.repos["example.com/shop"] = {
      pushes: [
        { sha: "5b1c", branch: "main", title: ${JSON.stringify(title)}, state: "failed", where: ["Windows"], main: true, from: "github.com/example/shop", url: "${RUNS}/11", pushed: ${at(48)}, at: ${at(41)} },
        { sha: "77aa", branch: "timing-try", title: "test: time the export", state: "failed", main: false, away: true, from: "github.com/example/shop", url: "${RUNS}/12", pushed: ${at(95)}, at: ${at(90)} },
      ],
      prs: [
        { number: 231, title: "feat(orders): show who placed an order", branch: "order-owner", review: "open", ci: "failed", run: "${RUNS}/13", url: "https://example.com/shop/pull/231", at: ${at(130)} },
      ],
      merged: [],
    };
  console.log(JSON.stringify(all));
}`);
}
const whyFailed = () =>
  console.log(
    `console.log(${JSON.stringify(
      JSON.stringify({
        job: "test (windows)",
        step: "Run pnpm test",
        others: 1,
        lines: ["src/total.test.js: a total of three lines", "Expected: 24.99", "Received: 25"],
        more: 0,
      }),
    )});`,
  );

const [first, state] = process.argv.slice(2);
if (first === "reviews") reviews(state);
else if (first === "cloud") cloud(state);
else if (first === "pushes") pushes(state);
else if (first === "why") whyFailed();
else if (first === "parts") addParts(state);
else if (first === "heavy") addHeavy(state);
else if (first === "few") addFew(state);
else if (first === "board") addBoard(state);
else if (first === "range") addRange(state);
else if (first.startsWith("today-")) {
  const { pageText, updated } = today(null, null, first.slice(6));
  if (state) {
    const file = join(state, "docs/today/plan.md");
    writeFileSync(file, pageText);
    utimesSync(file, updated, updated);
    if (DAY_SCENES.includes(first.slice(6))) {
      mkdirSync(join(state, "docs/roadmap"), { recursive: true });
      writeFileSync(
        join(state, "docs/roadmap/plan.md"),
        `# What comes next in the shop\n\nVerdict: good, nothing for you\n\n## Where it stands\n\n${"The shop gets its spring look first, and every page after it.\n\n".repeat(12)}## The rest of today and tonight\n\n1. Plants that don't travel well say so before you pay\n2. The search finds a plant by its old name\n`,
      );
    }
  } else process.stdout.write(pageText);
} else {
  build(first);
  // The same for a window of win.mjs, which runs the panel's own cloud.mjs in this home.
  mkdirSync(join(first, ".local/bin"), { recursive: true });
  writeFileSync(
    join(first, ".local/bin/cloud-sessions"),
    `export const listNow = async () => (${JSON.stringify(cloudOf())});\n`,
  );
}
