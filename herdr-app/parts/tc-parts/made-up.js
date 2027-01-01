// The words and facts the Kitchen sink draws the parts with. The hard cases are real ones: the longest name a session can have, one
// with no session, a doc with two questions, and a time as wide as they get. The clock stands still, so two runs look alike.

import { parseDoc } from "./docs/docs.js";
import { stepsOf } from "./shared/steps.js";

// 11:10pm today: the widest a time gets, and late enough that everything else today was before it.
export const NOW = new Date().setHours(23, 10, 0, 0);
export const ago = (minutes) => NOW - minutes * 60_000;
// What this computer is doing (tc-side/vitals.mjs), and how much of the Claude plan is used.
const GB = 2 ** 30;
export const VITALS = {
  cpu: 34,
  own: {
    cpu: 12,
    of: [
      { name: "node", cpu: 9 },
      { name: "git", cpu: 2 },
      { name: "claude", cpu: 1 },
    ],
  },
  programs: [
    { name: "Windows antivirus", file: "MsMpEng", cpu: 11 },
    { name: "Google Chrome", file: "chrome", cpu: 4 },
    { name: "Spotify", file: "Spotify", cpu: 3 },
  ],
  most: [{ name: "Google Chrome", bytes: 3.2 * GB }],
  ram: { used: 20 * GB, total: 32 * GB },
  disk: { free: 521 * GB, total: 1862 * GB, ours: 186 * GB, week: 12 * GB },
  network: { down: 1_240_000, up: 40_000 },
  gpu: { used: 9, memory: { used: 6.4 * GB, total: 32 * GB }, heat: 39.4, watts: 56.2 },
};
// Which parts it's made of (tc-side/parts.mjs), and ones with names as long as they get.
export const PARTS = { cpu: "Ryzen 7 7800X3D", gpu: "RTX 5090", ram: "32 GB", disk: "990 PRO 2TB" },
  LONG_PARTS = {
    cpu: "Ryzen Threadripper PRO 7995WX",
    gpu: "RTX 4070 Ti SUPER",
    ram: "128 GB",
    disk: "WD_BLACK SN850X HS 8000GB",
  };
// A minute of readings before it, with a build and a download in it. `high` has both take all there is by now.
export const pastAt = (now, high = false) =>
  Array.from({ length: 24 }, (_, i) => {
    const at = now - (23 - i) * 2500,
      hill = (middle, wide) => Math.exp(-(((i - middle) / wide) ** 2));
    return {
      from: at - 2500,
      at,
      cpu: Math.round(26 + 6 * Math.sin(i * 1.7) + 62 * hill(high ? 23 : 8, 3)),
      down: Math.round(14_000 + (high ? 118_000_000 : 8_400_000) * hill(high ? 23 : 14, 4)),
      up: Math.round(12_000 + 40_000 * (i % 3) + 900_000 * hill(high ? 23 : 6, 2)),
    };
  });
export const limitsAt = (now) => [
  { id: "5h", name: "5 hours", used: 41, resets: now + 2 * 3_600_000 },
  { id: "7d", name: "7 days", used: 78, resets: now + 80 * 3_600_000 },
];

export const LONG = "customer-email-verification-runs", // Herdr takes 32 letters.
  SENTENCE = "Which date goes on an invoice that was sent, came back, and went out again a week later?",
  TASK = "Stop the nav flicker on sign-in";
export const CLAUDE = { name: "Claude Code", icon: "icons/claude.svg", tint: false, agent: true },
  CODEX = { name: "Codex", icon: "icons/codex.svg", tint: false, agent: true },
  OPENCODE = { name: "OpenCode", icon: "icons/opencode.svg", tint: true, agent: true };

export const GIST = {
    title: "",
    says: ["The list keeps its place now"],
    points: [
      { lead: "Rows", words: "stay under the pointer while you read them, however many come in above" },
      { lead: "The count opens the list", words: "" },
    ],
    more: 0,
    state: null,
  },
  WRONG = {
    ...GIST,
    says: [],
    points: [{ lead: "Keep the list's place", words: "" }],
    more: 2,
    state: { words: "It hasn't passed since", good: false },
  };

// The five steps at each point: begun, partway, stuck, shipped with some skipped, and shipped with each thing CI can come to.
const ci = (state, says) => ({ state, says, url: null });
export const STEPS = [
  ["Plan", stepsOf({ now: "plan" }), "working"],
  ["Build", stepsOf({ now: "build", done: ["plan"], expected: ["review", "uat"] }), "working"],
  ["To ship, at work", stepsOf({ now: "shipped", done: ["plan", "build", "review", "uat"] }), "working"],
  ["A one-off", stepsOf({ now: "build" }), "working"],
  ["UAT, waits on a run", stepsOf({ now: "uat", done: ["plan", "build", "review"] }), "waiting"],
  ["Review, needs you", stepsOf({ now: "review", done: ["build"] }), "blocked"],
  ["UAT, went wrong", stepsOf({ now: "uat", done: ["plan", "build", "review"] }), "idle", true],
  [
    "To ship, waits on CI",
    stepsOf({ now: "shipped", done: ["plan", "build", "review"], ci: ci("running", "Waiting on GitHub for CI") }),
    "idle",
  ],
  [
    "Review, CI failed",
    stepsOf({ now: "review", done: ["plan", "build"], ci: ci("failed", "CI failed on Windows") }),
    "idle",
    true,
  ],
  ["Shipped, some skipped", stepsOf({ now: null, done: ["build"] }), "idle"],
  ...[
    ["passed", "CI passed"],
    ["running", "CI running"],
    ["failed", "CI failed on Windows"],
    ["unrun", "GitHub had no Mac for CI"],
  ].map(([state, says]) => [
    says,
    stepsOf({ now: null, done: ["plan", "build", "review", "uat"], ci: ci(state, says) }),
    "idle",
    state === "failed",
  ]),
];
// The right end of an agent's row, with steps and with none: what it says, its state's name and its steps.
export const ROW_ENDS = [
  ["At Build", "working", STEPS[1][1]],
  ["Waits on a run", "waiting", STEPS[4][1]],
  ["Needs you", "blocked", STEPS[5][1]],
  ["Went wrong", "wrong", STEPS[6][1]],
  ["Finished, to ship", "done", STEPS[2][1]],
  ["Live", "shipped", STEPS[9][1]],
  ["No steps, at work", "working", null],
  ["No steps, needs you", "blocked", null],
  ["No steps, finished", "done", null],
];

export const AGENT = {
  id: "full",
  name: LONG,
  icon: null,
  state: "blocked",
  now: "blocked",
  when: "Needs you since 11:10pm",
  task: TASK,
  steps: STEPS[2][1],
  doing: "Push it to main?",
  said: SENTENCE,
  context: { percent: 91, says: "Context 91% full", high: true },
  model: { model: "Claude Opus 5.6", effort: "high", program: "Claude Code" },
  work: [
    { icon: "mods/tc-docs/check.svg", color: "#66800b", says: "3 commits to push" },
    {
      icon: "mods/tc-docs/square-pen.svg",
      color: "#878580",
      says: "not committed",
      counts: { added: "+1,204", removed: "−40" },
    },
    {
      icon: "mods/tc-side/git-pull-request.svg",
      color: "#878580",
      says: "#231 Show every old invoice that a customer has",
    },
  ],
  did: [{ id: 1, kind: "shipped", title: "The banner asks customers to check their email", at: "3:40pm" }],
};
export const REVIEW = {
  id: "review",
  title: "feat(orders): show tax on the order page",
  name: "Show tax on the order page",
  number: 228,
  repo: "shop",
  by: "Ada Lovelace",
  added: 1204,
  removed: 41,
  files: 12,
  mine: true,
  team: null,
  asked: Date.now() - 50 * 3_600_000, // The card counts back from the real clock.
  ci: { icon: "mods/tc-side/circle-x.svg", hue: "wrong", says: "CI failed" },
};

const options = [
  {
    letter: "a",
    label: "The day it was first sent",
    why: "It matches the customer's copy; drops the later date.",
    recommended: true,
  },
  { letter: "b", label: "The day it was sent again", why: "Reports then count it in the wrong month." },
];
export const ASK = { id: "7", title: SENTENCE, options },
  SHORT = { id: "165", title: "What do old ones show?", options: options.map((one) => ({ ...one, why: "" })) },
  OPEN = { id: null, title: "What should the banner say?", options: [] };
export const DECIDED = {
  title: TASK,
  more: "20. What shows while it waits? Picked a, the nav's own shape. Over b, an empty bar; c, the old links.",
  answers: [
    { id: "20", key: "20", title: "What shows while it waits?", pick: "a", says: "the nav's own shape", note: "" },
  ],
};

// ---- Home: what the sidebar shares with it, and the docs its cards are for.

const doc = (name, text) => ({
  ...parseDoc(`~/docs/${name}/plan.md`, text, 2026),
  key: `~/docs/${name}/plan.md`,
  path: `/docs/${name}/plan.md`,
  at: ago(30),
});
// One of each kind a doc can be, which its folder, its name and its title say.
export const KIND_DOCS = [
  ["docs/research/nav", "Which date goes on an invoice"],
  ["docs/shop/nav", "Review of the nav"],
  ["docs/shop/nav", "Plan for the nav"],
  ["docs/shop/nav", "Report on the nav"],
  ["docs/shop/nav", "Reply to Sam about the nav"],
  ["Developer/dotfiles/docs/nav", "How the nav works"],
  ["docs/shop/nav", "The nav"],
].map(([at, title]) => ({ ...doc("shop", `# ${title}\n`), key: `~/${at}.md`, task: null }));
const question = (n, title) =>
  `## ${n}. ${title}\n\n- **a. Keep it.** It stays as it is.\n- **b. The day it was first sent, on every copy.** Recommended: customers already have that one.\n`;
const page = (title, verdict, questions) =>
  `# ${title}\n\nVerdict: ${verdict}\n\n**Why you have this:** you asked on 12/23.\n\n${questions.map(([n, says]) => question(n, says)).join("\n")}`;
export const DOCS = [
  doc(
    "invoice-dates",
    page("Which date goes on an invoice", "needs you: two choices about dates", [
      [7, SENTENCE],
      [8, "What do old invoices show?"],
    ]),
  ),
  doc("nav-flicker", page(TASK, "needs you: pick what shows while it waits", [[20, "What shows while it waits?"]])),
  doc("banner", page("Words for the banner", "needs you: read the draft and say if it's right", [])),
];
const item = (kind, id, title, more) => ({
  id,
  kind,
  title,
  from: null,
  doc: null,
  at: NOW,
  path: null,
  question: null,
  pick: null,
  why: null,
  address: null,
  ...more,
});
export const ITEMS = [
  item("agent", "agent full", "Push it to main?", { from: LONG, address: "k1" }),
  item("doc", "doc 1", "Answer 7 and 8", { doc: DOCS[0].title, path: DOCS[0].path, from: LONG, address: "k1" }),
  item("doc", "doc 2", "Answer 20", { doc: DOCS[1].title, path: DOCS[1].path, from: "nav-flicker", address: "k2" }),
  item("doc", "doc 3", "Read the draft and say if it's right", { doc: DOCS[2].title, path: DOCS[2].path }),
  item("question", "q 165", "Which red goes on a card that needs you?", {
    number: "165",
    question: "165",
    from: "hq",
    address: "hq",
    pick: "a. The one the Inbox has",
    why: "One red means one thing.",
  }),
];
const agent = (address, name, state, at, more = {}) => ({
  address,
  name,
  app: { icon: CLAUDE.icon, tint: false },
  state,
  since: ago(at),
  says: null,
  task: TASK,
  said: null,
  steps: STEPS[1][1],
  wrong: state === "wrong",
  holds: [],
  work: [],
  did: [],
  finished: null,
  ...more,
});
export const AGENTS = [
  agent("k1", LONG, "blocked", 12, {
    says: "Push it to main?",
    task: "Ask new customers to check their email before their first order",
    steps: STEPS[2][1],
    holds: ["+1,204 −40 in 3 commits to push"],
  }),
  agent("k2", "nav-flicker", "working", 95, {
    says: "Running the tests",
    finished: { title: "The nav waits for the session", at: ago(140), kind: "shipped" },
  }),
  agent("k3", "tax", "wrong", 30, {
    says: "CI failed on Windows",
    steps: STEPS[5][1],
    app: { icon: CODEX.icon, tint: false },
  }),
  agent("k4", "x", "idle", 300, { task: null, steps: null }),
];

export const DOC = `## A heading in a doc

Body text with **bold words**, \`code\` in a line and [a link](https://example.com).

### A smaller heading

- A point in a list.
- A second one, long enough to go on to another line, so the space between its lines shows beside the space between points.

1. A numbered one.

> A quote from somewhere else.

| Step | Failed | Time |
|---|---|---|
| Read | 0 | 80 ms |
| Check | 1,204 | 1.4 s |

\`\`\`md
## Receipt

- [x] Payment received
- [ ] Send the **invoice**
\`\`\`

\`\`\`js
const to = invoice.customer.email.trim();
\`\`\`

\`\`\`js title="src/customers/invoices/verification/email-banner-with-a-retry-and-a-very-long-name.test.js"
await sendTheInvoiceAgain({ to: invoice.customer.email.trim(), from: "billing@example.com", subject: "Your invoice for December" });
\`\`\`

\`\`\`diff
-  const to = invoice.email;
+  const to = invoice.customer.email.trim();
\`\`\`

\`\`\`
A note with no language, long enough to wrap, whose lines run to the box's edge under its buttons and not only beside them.

1. Read the invoices.
2. Check each one.
3. Send the ones that failed.

https://example.com/shop/actions/runs/20418834417/attempts/3/checks/check_suite_focus/20418834417/20418834417/step

Then say how many went out.
Then say how many didn't.
Then stop.
\`\`\`

![A picture that is gone](gone.png)
`;
