// A made-up computer in a normal week, for drawing a whole page of ours: its sessions are the ones the private windows have
// (stand-ins.mjs), and round them is what each page reads, its files and what Git and GitHub answer. `week()` is the plain object
// sink-world.js makes a world of.

import { setOf } from "./sink-sessions.js";
import { LONG, SENTENCE } from "./made-up.js";
import { stepsOf } from "./shared/steps.js";
import { withFront } from "./shared/today-front.js";
import { BRANCH, COUNTS, FILE, NAMES, REPO as SETTLEMENTS, boardQuestion, statements } from "./worst-day.js";

export const HOME = "C:/home",
  BOARD_FILE = `${HOME}/.local/state/hq/board.md`,
  CAN_GO = `${HOME}/.local/state/hq/can-go.json`,
  AT = `${HOME}/Developer`;
const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;
const now = () => Date.now();
const two = (n) => String(n).padStart(2, "0"),
  dayOf = (at) => {
    const d = new Date(at);
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  };

// ---- sessions

const CLAUDE = { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, agent: true, shell: false },
  OPENCODE = { key: "opencode", name: "OpenCode", icon: "icons/opencode.svg", tint: true, agent: true, shell: false },
  SHELL = { key: "shell", name: "bash", icon: null, tint: true, agent: false, shell: true };
const PLACES = { billing: "billing", notes: "notes", [SETTLEMENTS]: SETTLEMENTS, "": "shop" };
const spaceFor = (where) => PLACES[where] ?? "shop";
// How long ago each last changed, so there's one of each length a time can have.
const AGO = [2, 12, 95, 34, 180, 7, 26, 1, 300, 41, 610, 55, 1500, 4000];

// This one is with most of the others. With three in billing, shop had too few to be sure of being the project a list leaves out
// (shared/projects.js), and Home named it in one drawing and not in the next.
const MOVED = { "✳ Send the receipts again": "shop" };

export function sessions(set = "after") {
  const kinds = setOf(set).map((kind) => ({ ...kind, where: MOVED[kind.title] ?? kind.where })),
    started = now(),
    address = new Map(kinds.map(({ name, title }, i) => [name ?? title, `k${i + 1}`]));
  return kinds.map(({ name = null, title, app, says, line, where, under, labels = {}, runs }, i) => {
    const last = says.at(-1),
      program = app === "opencode" ? OPENCODE : CLAUDE;
    return {
      address: `k${i + 1}`,
      state: "live",
      name,
      title: title ?? name,
      program,
      status: runs ? "working" : last,
      report: { app: app ?? "claude-code", state: last, msg: line || undefined },
      records: runs ? { b1: { app: "claude-code", state: "working", title: runs } } : {},
      labels,
      parent: under ? address.get(under) : null,
      cwd: where ? `${AT}/${where}` : AT,
      turn: says.includes("working") && last !== "working" ? 1 : 0,
      created_ms: started - 5 * HOUR - i,
      at: started - (AGO[i % AGO.length] + Math.trunc(i / AGO.length)) * MIN, // No two the same, or their order would be up to chance.
      space: spaceFor(where),
    };
  });
}

// Every tab: a session's, two of our pages', and a shell's.
function tabsOf(live) {
  const own = live.filter(({ parent }) => !parent);
  return [
    { id: "t-docs", name: "Docs", space: "shop", pane: "p-docs", mod: "tc-docs" },
    ...own.map((k) => ({ id: `t-${k.address}`, name: k.title, space: k.space, pane: `p-${k.address}`, k })),
    {
      id: "t-shell",
      name: "shop",
      space: "shop",
      pane: "p-shell",
      k: { address: "sh", program: SHELL, title: "bash", cwd: `${AT}/shop` },
    },
  ];
}

// ---- what Git and GitHub say

const RUNS = "https://github.com/example/shop/actions/runs";
const checkout = (repo, folder, branch, more = {}) => ({
  repo: `github.com/example/${repo}`,
  checkout: `${AT}/${folder}`,
  main: `${AT}/${repo}`,
  branch,
  ...more,
});
export const pipeline = () => ({
  folders: {
    [`${AT}/nav-flicker`]: checkout("shop", "nav-flicker", "nav-flicker", {
      push: 3,
      added: "+1.2k",
      removed: "−40",
      lines: [1204, 40],
    }),
    [`${AT}/invoice-export`]: checkout("shop", "invoice-export", "invoice-export", {
      added: "+84",
      removed: "−12",
      lines: [84, 12],
    }),
    [`${AT}/shop`]: checkout("shop", "shop", "main"),
    [`${AT}/billing`]: checkout("billing", "billing", "main"),
  },
  repos: {
    "github.com/example/shop": {
      pushes: [
        {
          sha: "5b1c",
          branch: "main",
          title: "fix(totals): round each line before adding them up",
          state: "failed",
          where: ["Windows"],
          main: true,
          from: "github.com/example/shop",
          url: `${RUNS}/11`,
          pushed: now() - 48 * MIN,
          at: now() - 41 * MIN,
        },
      ],
      prs: [
        {
          number: 231,
          title: "feat(orders): show who placed an order",
          branch: "order-owner",
          review: "open",
          ci: "running",
          run: `${RUNS}/13`,
          url: "https://github.com/example/shop/pull/231",
          at: now() - 130 * MIN,
        },
      ],
      merged: [],
    },
  },
});
// Far more of them than the sidebar has room for, of a few kinds.
export function manyPrs() {
  const { folders, repos } = pipeline(),
    kinds = ["feat(orders)", "fix(totals)", "test(nav)", "docs(help)"];
  const prs = Array.from({ length: 24 }, (_, i) => ({
    number: 240 + i,
    title: `${kinds[i % 4]}: ${["show who placed an order", "round each line once", "open the menu twice"][i % 3]}`,
    branch: `job-${i}`,
    review: "draft",
    ci: "passed",
    run: `${RUNS}/${20 + i}`,
    url: `https://github.com/example/shop/pull/${240 + i}`,
    at: now() - (50 + i * 37) * MIN,
  }));
  return { folders, repos: { "github.com/example/shop": { ...repos["github.com/example/shop"], pushes: [], prs } } };
}
// Agents whose work has a number: a pull request with uncommitted lines before it, one that failed, one that needs you, a ticket the board
// knows, and one it doesn't, each with a goal longer than its row.
export function numbered() {
  const { folders, repos } = pipeline(),
    all = sessions(),
    [one] = all.filter(({ name }) => name === "invoice-export"),
    goal = "Every invoice exports, also one with no email, and says which ones it left out",
    agent = (name, address, more = {}) => ({
      ...{ ...one, name, address, cwd: `${AT}/${name}`, said: null, report: null, ...more },
      labels: { ...one.labels, "tc.agent": name, "tc.goal": goal },
    }),
    pull = (number, branch, more) => ({
      ...repos["github.com/example/shop"].prs[0],
      ...{ number, branch, title: "feat(orders): show who placed an order", ci: "passed", ...more },
      url: `https://github.com/example/shop/pull/${number}`,
    });
  return {
    set: [
      ...all.filter(({ labels }) => labels["tc.agent"] === "hq"),
      agent("invoice-export", "n1"),
      agent("order-owner", "n2", { status: "idle" }),
      agent("nav-flicker", "n3", { status: "blocked" }),
      agent("abc-1042", "n4"),
      agent("tax-table", "n5"),
    ],
    work: {
      folders: {
        ...folders,
        [`${AT}/order-owner`]: checkout("shop", "order-owner", "order-owner"),
        [`${AT}/tax-table`]: checkout("shop", "tax-table", "ada/ABC-977-tax"),
      },
      repos: {
        "github.com/example/shop": {
          ...{ pushes: [], merged: [] },
          prs: [
            pull(12345, "invoice-export"),
            pull(231, "order-owner", { review: "changes" }),
            pull(228, "nav-flicker"),
          ],
        },
      },
    },
    shared: { "tc.tickets": { "ABC-1042": "https://tickets.example.com/ABC-1042" } },
  };
}
// Rows for each section under the agents, with the ones that could have only their heading's icon: a session of another system's, a pull request
// that doesn't say its kind, commits to push, and a push that failed. `set` has a second session in one folder, so its commits are nobody's.
export function everySection() {
  const { folders, repos } = pipeline(),
    [one] = sessions().filter(({ name }) => name === "invoice-export"),
    cloud = (name, more) => ({
      ...{ id: `session_${name}`, name, title: name, goal: "Each country's tax rule is in one table", branch: null },
      ...{
        started: now() - 50 * MIN,
        repo: { host: "github.com", owner: "example", repo: "shop" },
        push: null,
        pr: null,
      },
      ...{ url: "https://example.com/code", state: "running", since: now() - 50 * MIN, seen: now() - 6 * MIN, ...more },
    });
  return {
    set: [one, { ...one, name: "receipt-total", address: "t88" }],
    work: {
      folders: {
        [`${AT}/invoice-export`]: {
          ...folders[`${AT}/invoice-export`],
          ...{ added: "", removed: "", lines: [0, 0], ahead: 3 },
        },
      },
      repos,
    },
    waits: {
      asked: now(),
      hosts: {
        "github.com": {
          total: 2,
          reviews: [
            review(228, "feat(orders): show tax on the order page", "Ada Lovelace", 50),
            review(229, "Rename the billing address fields", "Lin Chen", 27),
          ],
        },
      },
    },
    clouds: [cloud("country-taxes"), cloud("photo-upload", { id: "box-7", other: true, state: "idle" })],
  };
}
const review = (number, title, by, hours, more = {}) => ({
  number,
  title,
  url: `https://github.com/example/shop/pull/${number}`,
  repo: "shop",
  by,
  added: 310,
  removed: 41,
  files: 12,
  ci: "passed",
  mine: true,
  team: null,
  asked: now() - hours * HOUR,
  ...more,
});
export const reviews = () => ({
  asked: now(),
  hosts: {
    "github.com": {
      total: 2,
      reviews: [
        review(228, "feat(orders): show tax on the order page", "Ada Lovelace", 50),
        review(1204, "refactor(billing): rename the billing address fields", "Lin Chen", 27, {
          ci: "failed",
          mine: false,
          team: "Payments",
        }),
      ],
    },
  },
});

// ---- files: docs, HQ's board, and the activity log

const plan = `# Stop the nav flicker on sign-in

Verdict: needs you: 20 and 21

**Why you have this:** you asked on 9/23 why the menu jumps.

- **The nav shows the logged-out links for a moment** after someone signs in.
- **It should wait for the session** before it draws.

## 20. What shows while it waits?

- **a. The nav's own shape, in gray.** Recommended: nothing jumps when the links arrive; drops the empty bar.
- **b. An empty bar.** Simpler, and the links pop in.
- **c. The old links.** What it does now.

## 21. How long may it wait?

- **a. Two seconds, then the logged-out links.** Recommended: a dead server still shows a page.
- **b. For as long as it takes.** Simpler, and blank with no network.

## Acceptance

1. Signing in never shows a logged-out link.
2. A slow session shows the gray shape for as long as it takes.
`;
const report = `# Which invoices fail to export

Verdict: good, nothing for you

- **6 of 1,204 failed,** all with no email on the customer.

## Where they fail

| Step | Failed | Time |
|---|---|---|
| Read | 0 | 80 ms |
| Check | 6 | 12 ms |

The check reads the email before it knows there is one:

\`\`\`js
const to = invoice.customer.email.trim();
\`\`\`
`;
// { path under docs: [text, minutes ago] }
export const docs = () => ({
  "nav-flicker/plan.md": [plan, 34],
  "invoice-export/report-failed-invoices.md": [report, 95],
  "banner/plan.md": [
    "# Words for the banner\n\nVerdict: needs you: read the draft and say if it's right\n\nThe banner asks customers to check their email.\n",
    300,
  ],
  "releases/guide.md": [
    "# How a release goes out, from the last commit to the note customers read\n\nVerdict: good, nothing for you\n\nEach step waits for the one before it.\n",
    1500,
  ],
  "x/plan.md": ["# X\n\nVerdict: good, nothing for you\n\nOne letter.\n", 9000],
  "tax/plan.md": ["# Round each country's tax its own way\n\nVerdict: with HQ\n\nHQ reads this first.\n", 60],
});
// Plans at each stage of their work, one whose title is far longer than its line, and a post with none.
export const staged = () => {
  const good = "\n\nVerdict: good, nothing for you\n\nThe order page says when a parcel left.\n",
    all = {
      "order-dates/plan.md": ["# The order page says when a parcel left", 5, "building"],
      "gift/plan.md": ["# An order can be sent as a gift, with a card inside and no price on the slip", 34, "testing"],
      "coupon/plan.md": ["# The total stays right after a coupon", 60, "review"],
      "footer/plan.md": ["# The footer says this year", 90, "merged"],
      "gift/post.md": ["# Orders can be gifts now", 95, null],
    };
  return {
    pages: Object.fromEntries(Object.entries(all).map(([path, [title, ago]]) => [path, [`${title}${good}`, ago]])),
    shared: {
      "tc.stages": Object.fromEntries(
        Object.entries(all).flatMap(([path, [, , stage]]) => (stage ? [[`${HOME}/docs/${path}`, stage]] : [])),
      ),
    },
  };
};
// Far more of them than a page has room for, over weeks.
export const manyDocs = () => ({
  ...docs(),
  "statements/plan.md": [statements(), 1],
  "statements/opening.md": ["Opening balance, carried forward from the previous statement.", 365 * 1440],
  "statements/closing.md": [`# ${NAMES[1]}\n\nClosing balance.`, -1440],
  ...Object.fromEntries(
    Array.from({ length: 60 }, (_, i) => [
      `job-${i + 1}/plan.md`,
      [
        `# ${["Send the receipts again, also to customers who changed their address since", "Tax", "Move saved cards to the new checkout"][i % 3]} ${i + 1}\n\nVerdict: good, nothing for you\n\nIt works.\n`,
        700 * (i + 1),
      ],
    ]),
  ),
});
// The doc called Today, as bin/today.mjs keeps it: a busy day, or one nothing went live on. Its pictures would be read from a folder, so it has none.
export function dayPage(isQuiet = false) {
  const before = {
      day: "2026-12-24",
      title: "The menu knows who you are before it's drawn",
      next: { says: "Read what the review of the menu found.", link: null },
    },
    story = (id, title, says) => ({ id, title, says, link: null }),
    stories = [
      story("a", "The order page says when a parcel left", "The day and the time, under the parcel's number."),
      story("b", "The help pages open in the shop", "They open beside the cart, which stays as it was."),
      story("c", LONG, SENTENCE),
      story("d", "The footer says this year", "It takes the year from the clock."),
    ];
  // The whole day as the page's writer gathers it, by what each thing was about.
  const line = (kind, title, at, more) => ({ kind, title, at: Date.parse(`2026-12-25T${at}:00`), ...more }),
    lines = [
      ...stories.map(({ id, title, says }, i) => line("live", title, `0${i + 6}:40`, { id, says, main: true })),
      line("live", "The total stays right after a coupon", "10:10"),
      line("live", "An order can be sent as a gift", "11:30"),
      line("decided", "The green one", "12:20", { asked: "Which button leads to paying?" }),
      line("read", "Why three parcels had no number", "13:05"),
      line("live", "A refund says which day it lands", "14:15"),
    ],
    day = {
      groups: [
        { name: "Orders", lines: lines.slice(0, 5) },
        { name: "Cart", lines: lines.slice(5) },
      ],
      counts: Object.fromEntries(
        ["live", "decided", "read"].map((kind) => [kind, lines.filter((one) => one.kind === kind).length]),
      ),
    };
  const front = isQuiet
    ? { stories: [], went: [], working: [], under_way: 0, waits: 0, before }
    : {
        says: {
          title: "Nobody has to ask where their parcel is",
          rest: "Orders say when they left, and help opens beside the cart.",
        },
        stories,
        went: [400, 505, 510, 700, 790, 800, 815, 900].map((minute, i) => [minute, stories[i % 4].title]),
        night: { shipped: 3, stories: [stories[1]] },
        working: [{ title: "The menu stops jumping when you sign in", by: "nav-flicker", link: null }],
        under_way: 4,
        day,
        waits: 2,
        before,
        planned: {
          lines: [
            { id: "gift", says: "An order can be sent on a day you choose", part: "today" },
            {
              id: "long",
              says: SENTENCE,
              part: "tonight",
              waits: { on: "job", job: "gift" },
              under: "After the gifts",
            },
            {
              id: "photo",
              says: "Which photo leads?",
              part: "today",
              waits: { on: "you" },
              under: "Waits on you: pick one",
            },
          ],
          later: 4,
          took: { all: [40, 55, 60, 75, 90], kinds: {}, miss: 30 },
        },
      };
  const words = isQuiet
    ? "Nothing went live."
    : "Nobody has to ask where their parcel is.\n\n## Better now\n\n- [Every order says when its parcel left](../nav-flicker/plan.md). Open an old one to see it.\n\n## What I'd do tomorrow\n\n- Put the delivery date in the cart.";
  return {
    "today/plan.md": [
      withFront(`# Today, Friday, December 25\n\nVerdict: good, nothing for you\n\n${words}\n`, front),
      5,
    ],
  };
}
// The first `many` of those at work on that day, at every step, one with none known and one with too long a name.
export const atWork = (many) =>
  [
    ["nav-flicker", "The menu stops jumping when you sign in", { now: "review", done: ["plan", "build"] }],
    ["totals", "Totals are rounded once", { now: "build", done: ["plan"] }],
    ["label", "The label printer says when it's out of paper", null],
    ["long-name", SENTENCE, { now: "shipped", done: ["plan", "build", "review"] }],
    ["tax", "Every price has its tax beside it", { now: "plan" }],
    ["photos", "A plant's page loads before its photos do", { now: "uat", done: ["build"] }],
    ["coupons", "Coupons say when they end", { now: "build" }],
    ["reviews", "Reviews with a photo come first", { now: "review", done: ["plan", "build"] }],
    ["growers", "The grower's own name is on each plant", { now: "build", done: ["plan"] }],
    ["colors", "Search finds a plant by its color", { now: "build", done: ["plan"] }],
    ["cart", "The cart remembers pots that go with a plant", { now: "plan" }],
    ["hours", "The shop's hours change with the season", { now: "build" }],
  ]
    .slice(0, many)
    .map(([name, task, steps], i) => ({
      name,
      task,
      state: "working",
      born: now() - (12 + i * 9) * MIN,
      steps: steps && stepsOf(steps),
    }));
const BOARD = `# Board

## Needs you

- 41. invoice-export: which date goes on an invoice that was sent, came back, and went out again a week later? (a, pick: the day it was first sent / b: the day it was sent again).
- 42. hq: save the rule? (a, pick: yes / b: no).
- 43. nav-flicker (live now): how fast does the menu open? (a, pick: as built, in 150ms / b: at once).

## Workers

- nav-flicker: ready to push.
`;
// Enough of them to be gone through one by one.
export const manyAsked = () =>
  BOARD.replace("## Needs you", `## Needs you\n\n${boardQuestion}`).replace(
    "\n## Workers",
    ["does the footer say the year?", "do saved cards show their bank?", "does Help open beside the cart?"]
      .map((asks, i) => `- ${51 + i}. hq: ${asks} (a, pick: yes / b: no).\n`)
      .join("") + "\n## Workers",
  );
// Things to do with nothing to pick, a short one and one longer than its line, over a question that wants words.
export const toDo = () => ({
  ...nothingWaits(),
  set: sessions().filter((k) => k.labels["tc.agent"] === "hq"),
  board: `# Board

## Needs you

- 54. note (to do): paste tonight's note in the work chat.
- 55. card (to do): renew the card the shop's hosting is paid with, before it runs out on Friday.
- 56. banner: which words go on the banner?

## Workers
`,
});
const JOBS = ["nav-flicker", "invoice-export", "tax", LONG, "saved-cards", "help-pages", "x"];
export const entries = () => {
  const at = (minutes) => new Date(now() - minutes * MIN).toISOString(),
    doc = `${HOME}/docs/invoice-export/report-failed-invoices.md`;
  return [
    {
      id: "y1",
      at: at(1700),
      kind: "shipped",
      title: "The order page says when a parcel left",
      more: "It used to say only that it had.",
      by: "parcel-dates",
      repo: "shop",
      links: ["https://github.com/example/shop/commit/50ab30c7f417ed"],
    },
    {
      id: "p4",
      at: at(95),
      kind: "read",
      title: "Which invoices fail to export",
      by: "invoice-export",
      repo: "billing",
      links: [doc],
    },
    {
      id: "p3",
      at: at(60),
      kind: "wrong",
      title: "The export job timed out twice",
      more: "Both runs stopped at 1,204 invoices.",
      by: "invoice-export",
      repo: "billing",
      links: [],
    },
    {
      id: "p2",
      at: at(34),
      kind: "decided",
      title: "19b: Keep the nav's own shape. What shows while it waits?",
      more: `19. ${SENTENCE} Picked b, the day it was sent again. Over a, the day it was first sent.`,
      by: "nav-flicker",
      repo: "shop",
      links: [doc],
      answers: [{ id: "19", key: "19", title: SENTENCE, pick: "b", says: "the day it was sent again", doc }],
    },
    {
      id: "p1",
      at: at(9),
      kind: "shipped",
      title: "The help pages open in the shop, and not in a new tab",
      more: "The cart stays as it was. It used to come back empty.",
      by: LONG,
      repo: "shop",
      links: ["https://github.com/example/shop/commit/0ab30c7f417ed5"],
    },
  ];
};
// A day with a few of each kind in it, and what you asked for, with a few lines of what came of it.
export const busy = () => {
  const at = (minutes) => new Date(now() - minutes * MIN).toISOString(),
    many = (kind, n, first) =>
      Array.from({ length: n }, (_, i) => ({
        id: `${kind}-${i}`,
        at: at(first + i * 47),
        kind,
        title: ["The menu holds still while a page loads", "An invoice keeps its first date", "Totals round once"][
          i % 3
        ],
        by: JOBS[i % JOBS.length],
        repo: "shop",
        links: [`https://github.com/example/shop/commit/${i}ab30c7f417ed`],
      })),
    ask = (n, stands, title, more, minutes) => ({
      id: `ask-${n}`,
      kind: "ask",
      ask: stands,
      title,
      more,
      by: "nav-flicker",
      repo: "shop",
      links: [],
      asked: at(minutes + 200),
      at: at(minutes),
    });
  return [
    ...entries(),
    ...many("shipped", 8, 20),
    ...many("decided", 3, 31),
    ask(
      4,
      "working",
      "Stop the menu from jumping when I sign in",
      "The nav keeps its own shape, in gray, until the sign-in check has answered, so nothing jumps any more. It waits two seconds at most. The test that opens it twice is next.",
      50,
    ),
    ask(5, "next", "Say when a parcel left on the order page", "", 90),
    ask(
      6,
      "live",
      "Find out why some invoices don't export",
      "Six of them had no email address, and the check read it before it knew there was one. They went out at 3pm. The export says now which ones it left out, and why.",
      40,
    ),
    ask(7, "done", "Make the help pages open in the shop", "They open in the same tab.", 120),
  ];
};
// Nothing needs you: HQ says you can go while one session finishes, with three ideas and what starts next.
export const calmDay = () => {
  const at = (minutes) => new Date(now() - minutes * MIN).toISOString(),
    ask = (n, title) => ({ id: `ask-${n}`, kind: "ask", ask: "next", title, more: "", by: "", links: [] }),
    idea = (n, title, more, changed) => ({ id: `idea-${n}`, idea: "open", title, more, changed, at: at(n) }),
    set = sessions()
      .filter(({ name, labels }) => labels["tc.agent"] === "hq" || name === "invoice-export")
      .map((k) =>
        k.labels["tc.agent"] === "hq" ? { ...k, status: "done", turn: 4 } : { ...k, status: "working", turn: 1 },
      ),
    [hq, busy] = [set.find(({ name }) => name !== "invoice-export"), set.find(({ name }) => name === "invoice-export")];
  return {
    ...{ ...NOTHING, set, pages: {}, board: "# Board\n" },
    log: [
      ...worked(6, 7).filter(({ kind }) => kind !== "wrong"),
      { ...ask(1, "Let people check out without an account"), asked: at(400), at: at(400) },
      { ...ask(2, "Remember the last address someone typed"), asked: at(300), at: at(300) },
      { id: "ask-2", forAsk: Date.parse(at(300)), position: -1, press: "p1", at: at(5) },
      idea(1, "Show stock beside the size picker", "Six people asked if a size was left"),
      idea(
        2,
        "Send the export at night",
        "It takes four minutes, and the shop is slow for everyone while it runs",
        "It ran nine times this week, and seven of those were in the afternoon",
      ),
      idea(3, "Remember the filters on the orders page", "You set the same three every morning"),
    ],
    files: {
      [CAN_GO]: JSON.stringify({
        ...{ at: now() / 1000, hq: hq.address, after: null, busy: { [busy.address]: 1 }, sleeps: true },
      }),
    },
  };
};
// What you asked for days ago and got since, at times as wide as they come.
export const newAsks = () => {
  const days = (n) => new Date(now() - n * 24 * HOUR).toISOString();
  return ["Stop the menu from jumping", "Say when a parcel left", "Find why some invoices don't export"].map(
    (title, i) => ({
      ...{
        id: `ask-${i + 1}`,
        kind: "ask",
        ask: "live",
        title,
        more: "It's in the shop now.",
        by: "nav-flicker",
        repo: "shop",
      },
      ...{ links: [], asked: days(9), at: days([0.05, 1, 3][i]) },
    }),
  );
};
// The same with sessions at work on each of the last days, `many` a day, for the week and the month: some short, some for hours, and one over midnight.
export const worked = (many = 8, days = 12) => [
  ...entries(),
  ...Array.from({ length: days * many }, (_, i) => {
    const day = Math.floor(i / many),
      nth = i % many,
      end = now() - (day * 24 * 60 + 40 + ((nth * 397) % 1380)) * MIN,
      by = `${JOBS[(day + nth) % JOBS.length]}${nth >= JOBS.length ? `-${nth}` : ""}`;
    return {
      id: `w${i}`,
      at: new Date(end).toISOString(),
      began: new Date(end - (nth % 5 === 1 ? 4 : 35 + ((nth * 53) % 190)) * MIN).toISOString(),
      closed: true,
      ...(nth % 3 && { kind: nth % 7 === 4 ? "wrong" : "shipped" }),
      title: ["The menu holds still while a page loads", "An invoice keeps its first date", "CI passed"][nth % 3],
      by,
      session: `s-${by}-${day}`,
      repo: "shop",
      areas: ["nav", "invoices"].slice(0, 1 + (nth % 2)),
    };
  }),
];
// Those with a recap of yesterday, at its longest, as the retro writes one: highlights that lead to a story, a doc and the web.
export const recapped = () => {
  const lines = worked(),
    day = dayOf(now() - 24 * 60 * MIN),
    its = lines.filter(({ at, kind }) => kind && dayOf(at) === day);
  return [
    ...lines,
    {
      id: "recap",
      at: new Date(now() - 30 * MIN).toISOString(),
      day,
      summary: {
        theme: "Checkout became one page, and paying broke for eleven minutes on the way",
        happened:
          "Checkout went from three pages to one, with the cart in sight the whole time. The new card form asked for a field the bank doesn't send, so nobody could pay for eleven minutes. It's fixed, and a test now sends exactly what the bank sends.",
        highlights: [
          { says: "The menu holds still on every page", link: its[0].id },
          {
            says: "Why paying broke, and what tests it now",
            link: (its.find(({ kind }) => kind === "wrong") ?? its[1]).id,
          },
          { says: "Which invoices still fail to export", link: `${HOME}/docs/invoice-export/report.md` },
          { says: "Release 2.4 is out", link: "https://example.com/shop/releases/2.4" },
        ],
      },
    },
  ];
};
// One that shipped yesterday, with a report that has what's square in a round box in it.
export const withReport = () => {
  const at = now() - 24 * 60 * MIN,
    report = `${dayOf(at)}-r1.md`;
  return {
    log: [
      {
        id: "r1",
        at: new Date(at).toISOString(),
        kind: "shipped",
        title: "Every invoice exports now",
        by: "invoice-export",
        repo: "shop",
        report,
      },
    ],
    files: {
      [`${HOME}/.local/state/activity/reports/${report}`]:
        "Every invoice exports now.\n\n```\nbun test\n12 pass\n```\n\n| Invoices | Sent |\n|-|-|\n| Paid | 6 |\n| Open | 2 |\n",
    },
  };
};
const logged = (lines) =>
  Object.entries(Object.groupBy(lines, ({ at }) => dayOf(at))).map(([day, some]) => [
    `${HOME}/.local/state/activity/${day}.jsonl`,
    `${some.map((one) => JSON.stringify(one)).join("\n")}\n`,
  ]);

// ---- the whole of it

const said = (stdout) => ({ stdout });
const listing = (all) =>
  Object.entries(all)
    .map(([name, [text, ago]]) => {
      const [day, time] = new Date(now() - ago * MIN).toISOString().slice(0, 19).split("T");
      return `\t${text.length} ${day.replaceAll("-", "/")} ${time}\t${`${HOME}/docs/${name}`.replaceAll("/", "\\")}`;
    })
    .join("\n");

// No HQ, and nothing done or waiting.
export const NOTHING = { board: null, log: [], work: { folders: {}, repos: {} }, waits: { hosts: {} } };
// Nothing waits for you, with two picks being worked on and one from before those.
export const nothingWaits = () => ({
  set: sessions().filter(({ name }) => name === "invoice-export"), // Only who has the picks: more would sway what the other pages' icons are judged by.
  board: "# Board\n",
  waits: { hosts: {} },
  log: entries().flatMap((one) =>
    one.kind === "decided"
      ? ["19", "18", "17"].map((id, i) => ({
          ...one,
          id: `p-${id}`,
          at: new Date(now() - (20 + i * 30) * MIN).toISOString(),
          by: "invoice-export",
          answers: [{ ...one.answers[0], id, key: id }],
        }))
      : [one],
  ),
});
// `set` is how many sessions there are (stand-ins.mjs), or [] for none.
export function week({
  set = "after",
  board = BOARD,
  log = entries(),
  pages = docs(),
  work = pipeline(),
  waits = reviews(),
  git = gitSays,
  ...more
} = {}) {
  const live = Array.isArray(set) ? set : sessions(set),
    tabs = tabsOf(live),
    names = [...new Set(["shop", ...tabs.map(({ space }) => space)])];
  const files = {
    ...Object.fromEntries(Object.entries(pages).map(([name, [text]]) => [`${HOME}/docs/${name}`, text])),
    ...Object.fromEntries(logged(log)),
    ...(board && { [BOARD_FILE]: board }),
    ...more.files,
  };
  return {
    home: HOME,
    terminals: [...live, tabs.at(-1).k].map(({ at, space, ...k }) => ({ state: "live", labels: {}, ...k })),
    agents: tabs
      .filter(({ k }) => k?.program.agent)
      .map(({ id, name, space, pane, k }, i) => ({
        address: k.address,
        status: k.status,
        since: k.at,
        pane,
        tab: id,
        tab_index: i,
        tab_name: name,
        space,
        space_name: space,
        app: k.report.app,
        program: k.program,
        title: k.title,
        pane_name: null,
        seq: i,
        pinned: false,
        focused: false,
      })),
    spaces: names.map((name, index) => ({
      id: name,
      index,
      name,
      named: true,
      folder: `${AT}/${name}`,
      machine: null,
      branch: name === SETTLEMENTS ? BRANCH : "main",
      active: !index,
      status: null,
      tabs: tabs
        .filter(({ space }) => space === name)
        .map(({ id, name, k }, i) => ({ id, name, named: !k?.program.agent, active: !i, focused: !index && !i })),
    })),
    panes: tabs.map(({ id, pane, mod, k, name }) => ({
      pane,
      tab: id,
      mod,
      terminal: k?.address ?? null,
      title: name,
      name: null,
      cwd: k?.cwd ?? null,
      branch: k ? "main" : null,
      program: k?.program,
      status: k?.status ?? null,
      focused: id === "t-docs",
      zoomed: false,
    })),
    focused: { space: "shop", tab: "t-docs", pane: "p-docs", terminal: null, shown: null, agent: null },
    machines: [{ name: null, layout: "ready" }],
    exec: (program, args = []) =>
      program === "robocopy"
        ? said(args[0] === `${HOME}/docs`.replaceAll("/", "\\") ? listing(pages) : "")
        : program === "node" && args.includes("--pipeline")
          ? said(JSON.stringify(work))
          : program === "node" && /[\\/]machine\.mjs$/.test(args[0]) && args[1] === "now"
            ? said(JSON.stringify({ at: now(), busy: 93, memory: 62 }))
            : program === "git"
              ? git(program, args)
              : undefined,
    ...more,
    files: more.files === null ? null : files, // Null is a computer that hasn't answered yet.
    window: { platform: "windows", ...more.window },
    localStorage: {
      "agents.changed": JSON.stringify(
        Object.fromEntries(live.map((k) => [k.address, { s: k.status === "done" ? "idle" : k.status, at: k.at }])),
      ),
      pipeline: JSON.stringify(work),
      reviews: JSON.stringify(waits),
      cheer: JSON.stringify({ id: "checkpoint", says: "Checkpoint reached.", seen: now() }), // Or it's one by chance.
      ...more.localStorage,
    },
  };
}

// ---- one checkout with a change of each kind in it, as Git says it

const HEAD = "5b1cd3f0a1b2c3d4e5f60718293a4b5c6d7e8f90",
  MAIN = "50ab30c7f417ed0123456789abcdef0123456789";
export const lines = (n, of) => Array.from({ length: n }, (_, i) => of(i + 1));
// { path: { patch, text } }: `patch` is what Git prints under a file's own lines, or null for one Git has never seen.
export const CHANGED = {
  "README.md": {
    patch: ["@@ -1,3 +1,4 @@", " # Shop", " ", "-Run `npm start`.", "+Run `pnpm dev`.", "+It opens at port 3000."],
  },
  "src/components/invoices/customer-email-address-verification-banner.test.tsx": {
    patch: [
      "@@ -1 +1,12 @@",
      "-test.todo('shows the banner');",
      ...lines(12, (i) => `+test('shows the banner for case ${i}', () => {});`),
    ],
  },
  "src/invoice.js": {
    patch: [
      "@@ -26,9 +26,11 @@ export function total(rows) {",
      ...lines(4, (i) => `   // line ${i} of the invoice total`),
      "-  return sum(rows);",
      "+  const discount = rows.find((row) => row.kind === 'discount')?.amount ?? 0; // A customer has one at most, and it's in the currency of the invoice",
      "+  return sum(rows) - discount;",
      ...lines(4, (i) => `   // line ${i + 5} of the invoice total`),
      "@@ -52,3 +54,3 @@ export function rounded(amount) {",
      " export function rounded(amount) {",
      "-  return Math.round(amount);",
      "+  return Math.round(amount * 100) / 100;",
      " }",
    ],
  },
  "src/old-export.js": { gone: true, patch: ["@@ -1,8 +0,0 @@", ...lines(8, (i) => `-export const step${i} = ${i};`)] },
  "src/skeleton.js": { patch: null, text: lines(5, (i) => `export const bar${i} = "gray";`).join("\n") + "\n" },
};
const REPO = `${AT}/shop`;
const counted = (patch, sign) => patch.filter((line) => line.startsWith(sign)).length;
export function gitOf(changed, { commits = 2, branch = "invoice-discount", failed } = {}) {
  const tracked = Object.entries(changed).filter(([, { patch }]) => patch),
    fresh = Object.keys(changed).filter((path) => !changed[path].patch);
  return (_program, args) => {
    const has = (word) => args.includes(word);
    if (failed) return { code: 128, stderr: failed };
    if (has("--show-toplevel")) return said(`${REPO}\n${has("--show-prefix") ? "\n" : ""}`);
    if (has("--git-common-dir")) return said(`${REPO}/.git\n${REPO}/.git\n`);
    if (has("symbolic-ref")) return said(`refs/heads/${branch}\n`);
    if (has("--left-right")) return said("0\t0\n");
    if (has("for-each-ref")) return said(`${MAIN} commit refs/remotes/origin/main \n`);
    if (has("merge-base")) return said(`${commits ? MAIN : HEAD}\n`);
    if (has("--count") && has("rev-list")) return said(`${commits}\n`);
    if (has("rev-parse"))
      return said(
        has("@{upstream}")
          ? "origin/main\n"
          : has("HEAD") && args.at(-2) !== "--abbrev-ref"
            ? `${HEAD}\n`
            : args.filter((one) => one === "HEAD").length > 1
              ? `${HEAD}\n${branch}\n`
              : `${branch}\n`,
      );
    if (has("status"))
      return said(
        [
          ...tracked.map(([path, { gone }]) => ` ${gone ? "D" : "M"} ${path}\0`),
          ...fresh.map((path) => `?? ${path}\0`),
        ].join(""),
      );
    if (has("log"))
      return said(
        lines(
          commits,
          (i) =>
            `${HEAD}\0${Math.round(now() / 1000) - i * 3600}\0${["fix(totals): take the discount off once", "feat(invoice): round to the cent"][i - 1] ?? "chore: tidy"}\0${i === 1 ? "A customer with two lines got it twice.\n" : ""}\0\x01`,
        ).join("\n"),
      );
    if (has("ls-files"))
      return said(
        has("-co")
          ? Object.keys(FILES)
              .map((path) => `${path}\0`)
              .join("")
          : "",
      );
    if (has("grep")) return grep(args);
    if (has("diff") && has("--raw"))
      return said(
        tracked
          .map(
            ([path, { gone }]) =>
              `:100644 ${gone ? "000000" : "100644"} aaaaaaa bbbbbbb ${gone ? "D" : "M"}\0${path}\0`,
          )
          .join("") +
          tracked.map(([path, { patch }]) => `${counted(patch, "+")}\t${counted(patch, "-")}\t${path}\0`).join(""),
      );
    if (has("diff"))
      return said(
        tracked
          .filter(([path]) => !has("--") || args.slice(args.indexOf("--")).includes(path))
          .map(([path, { gone, patch }]) =>
            [
              `diff --git a/${path} b/${path}`,
              ...(gone ? ["deleted file mode 100644"] : []),
              "index aaaaaaa..bbbbbbb 100644",
              `--- a/${path}`,
              gone ? "+++ /dev/null" : `+++ b/${path}`,
              ...patch,
              "",
            ].join("\n"),
          )
          .join(""),
      );
    return { code: 1 };
  };
}
// Far more of them than fits.
export const CHANGED_A_LOT = {
  ...CHANGED,
  ...Object.fromEntries(
    COUNTS.map((n, i) => [
      `${FILE}.${["js", "test.js", "css", "json"][i]}`,
      { patch: null, text: lines(n, (line) => `// Statement ${line}`).join("\n") },
    ]),
  ),
  ...Object.fromEntries(
    lines(80, (i) => [
      `src/pages/${["orders", "invoices", "customers"][i % 3]}/part-${i}.js`,
      { patch: ["@@ -1 +1 @@", `-export const at = ${i};`, `+export const at = ${i * 1000};`] },
    ]),
  ),
};
// What's in that checkout, for Files.
const after = (patch) =>
  patch
    .filter((line) => /^[ +]/.test(line))
    .map((line) => line.slice(1))
    .join("\n") + "\n";
export const FILES = {
  ".gitignore": "dist\n",
  "index.html": "<main></main>\n",
  "package.json": '{ "name": "shop", "private": true }\n',
  "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
  "release.sh": "git push\n",
  "src/nav.js": "export const links = [];\n",
  "src/logo.svg": "<svg/>\n",
  "src/seed.sql": "select 1;\n",
  "src/shop.css": "main {}\n",
  "src/totals.py": "print(1)\n",
  "src/worker.go": "package main\n",
  ...Object.fromEntries(
    Object.entries(CHANGED)
      .filter(([, { gone }]) => !gone)
      .map(([path, { patch, text }]) => [path, text ?? after(patch)]),
  ),
};
export const checkedOut = (files = FILES) =>
  Object.fromEntries([["", ""], ...Object.entries(files)].map(([path, text]) => [`${REPO}/${path}`, text]));
function grep(args) {
  const query = args[args.indexOf("-e") + 1].toLowerCase(),
    hits = Object.entries(FILES).flatMap(([path, text]) => {
      const found = text.split("\n").flatMap((line, i) => (line.toLowerCase().includes(query) ? [[i + 1, line]] : []));
      return found.length ? [[path, found]] : [];
    });
  if (!hits.length) return { code: 1 };
  return said(
    args.includes("--count")
      ? hits.map(([path, found]) => `${path}\0${found.length}\n`).join("")
      : hits.flatMap(([path, found]) => found.map(([n, line]) => `${path}\0${n}\0${line}\n`)).join(""),
  );
}
const gitSays = gitOf({}, { commits: 0, branch: "main" });
