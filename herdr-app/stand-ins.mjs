// The kinds of session a normal week holds, as stand-ins for a private window (try.sh): what photos.sh photographs and stress.mjs
// times. Counted from a week of real ones (December 2026), so a screen is always seen with the kinds that come about and not only
// with a planned task. A kind you meet that isn't here is a line in KINDS.
//
//   node stand-ins.mjs start <window folder> <made-up home> <set>   starts them, and waits until each has said how it is.
//                                                                   Prints how many have a tab.
//   node stand-ins.mjs end <window folder>                          ends them, for a window with no session at all
//
// Each is a program that tells Herdr what the real one would, turn and all, since one that ends a turn counts as finished and one
// that never had one doesn't. Sets: `few` is a single session with no HQ, `parts` and `heavy` add the harder cases of a list.

import { execFile } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ACTIVITY_DIR, dayFile, dayOf } from "./shared/activity.js";
import { statementSessions } from "./parts/tc-parts/worst-day.js";

const here = fileURLToPath(import.meta.url),
  resetsIn = (hours) => Math.round(Date.now() / 1000 + hours * 3600),
  LIMITS = { limits: `7d:41:${resetsIn(70)}` },
  OPUS = { model: "Opus 5.6", effort: "high", ctx: "31% 124K", ...LIMITS };

// `says` is every state it reports, in order: its turn ends where "working" does. `under` is who started it: that one has no tab, as
// HQ's workers don't. `title` is for one nobody named, `runs` what it left running, `ships` what it put in the activity log, and
// `where` its folder in the made-up Developer.
export const KINDS = [
  // HQ sits in a folder that is no repo, and mostly waits on the others.
  {
    name: "hq",
    says: ["working", "done"],
    line: "Two sessions building, one waiting on you",
    where: "",
    runs: "Wait for news from any HQ worker",
    labels: { "tc.agent": "hq", ...OPUS, ctx: "58% 232K" },
  },
  // A planned task, with a tab and a worktree of its own and a commit to push.
  {
    name: "nav-flicker",
    says: ["working", "blocked"],
    line: "Push it to main?",
    where: "nav-flicker",
    labels: { "tc.step": "build", ...OPUS },
  },
  {
    name: "invoice-export",
    under: "hq",
    says: ["working"],
    line: "Running the tests",
    where: "invoice-export",
    labels: { "tc.step": "build,review", "tc.goal": "Every invoice exports, also one with no email", ...OPUS },
  },
  {
    name: "customer-email-verification-run",
    under: "hq",
    says: ["working", "done"],
    line: "The banner is live",
    where: "shop",
    ships: "The banner asks customers to check their email",
    labels: { "tc.step": "build,review,shipped", "tc.goal": "Customers check their email address", ...OPUS },
  },
  // Its turn is over and it only waits for its CI, as Claude Code says that.
  {
    name: "search-box",
    under: "hq",
    says: ["working"],
    line: "1 shell still running",
    where: "shop",
    runs: "Watch CI",
    labels: { "tc.step": "build,review", "tc.goal": "The search box finds a customer by their email", ...OPUS },
  },
  // A question with no change, in a session nobody named.
  {
    title: "✳ Git tags",
    says: ["working", "done"],
    line: "An annotated tag keeps who made it and when; a light one is only a name",
    where: "shop",
    labels: { ...OPUS, effort: "medium", ctx: "6% 24K" },
  },
  // A small fix with no plan, no name and no step, committed and not pushed.
  {
    title: "✳ Fix the year in the footer",
    says: ["working", "done"],
    line: "The footer shows this year",
    where: "footer-year",
    labels: { ...OPUS, effort: "medium", ctx: "9% 36K" },
  },
  // Yours, and its turn ended on a question in the chat.
  {
    title: "✳ Round the totals",
    says: ["working", "done"],
    line: "Every total rounds the same way now. Want me to push it to main?",
    where: "billing",
    labels: OPUS,
  },
  { app: "opencode", title: "OC | Rename the total", says: ["working"], line: "", where: "billing" },
  // Just opened, in a folder with no repo.
  { title: "✳ Claude Code", says: ["idle"], line: "", where: "notes", labels: { model: "Opus 5.6", ...LIMITS } },
  {
    title: "✳ Send the receipts again",
    says: ["working", "blocked"],
    line: "approve Bash: node scripts/send-receipts.mjs --since yesterday",
    where: "billing",
    labels: OPUS,
  },
  // Stopped by hand partway: its turn ended, and it says nothing of having finished.
  { title: "✳ Sort orders by date", says: ["working", "idle"], line: "", where: "shop", labels: OPUS },
  {
    name: "tax-rules",
    under: "hq",
    says: ["working", "error"],
    line: "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)",
    where: "shop",
    labels: { "tc.step": "plan", "tc.goal": "Each country's tax is rounded its own way", ...OPUS },
  },
];
const ONE = [{ ...KINDS.find((one) => one.title === "✳ Git tags") }];

// A list's harder cases: a long line, a bar nearly full, work of its own.
const PARTS = [
  // One in OpenCode, which never says what it's doing.
  {
    app: "opencode",
    name: "receipt-reminders",
    under: "hq",
    says: ["working"],
    line: "",
    where: "nav-flicker",
    labels: {
      "tc.step": "build",
      "tc.goal": "Customers get one reminder for a receipt they never opened, and no more",
      model: "gpt-6.3-astra",
      effort: "high",
      ctxhigh: "57% 230K/400K",
      ctxleft: "1K",
    },
  },
  {
    name: "export-retry",
    says: ["working"],
    line: "Trying the export again with a longer limit, and writing down which invoices it skips",
    where: "billing",
    labels: {
      "tc.step": "plan,build,review",
      ctx: "62% 124K",
      model: "Opus 5.6",
      effort: "high",
      limits: `5h:82:${resetsIn(2)} 7d:40:${resetsIn(70)}`,
    },
  },
  {
    name: "checkout-copy",
    says: ["working", "done"],
    line: "Waiting for a word on the button",
    where: "shop",
    labels: { "tc.step": "plan", ctxhigh: "91% 182K", model: "Sonnet 5.6" },
  },
];
// And a crowd. Herdr takes a name of 32 letters at most.
const HEAVY = [
  ...statementSessions,
  {
    name: "move-saved-cards-to-new-checkout",
    says: ["working", "blocked"],
    line: "Run node scripts/backfill.mjs --from=2024-01-01 --to=2026-12-31 --tables=customers,addresses,cards,invoices --write against the shared database, or stop here so you can look at the 1,204 rows it would change first?",
    where: "shop",
    labels: { "tc.step": "plan,build" },
  },
  {
    name: "invoice-links",
    says: ["working"],
    line: "請求書の書き出し https://example.com/shop/actions/runs/20418834417/attempts/3/checks?check_suite_focus=true#step:14:1204",
    where: "shop",
    labels: { "tc.step": "build" },
  },
  { name: "x", says: ["working", "done"], line: "Ok", where: "shop", labels: { "tc.step": "plan" } },
  ...[1, 2, 3].flatMap((n) => [
    {
      name: `banner-copy-${n}`,
      says: ["working", "blocked"],
      line: "Which words go on the banner?",
      where: "shop",
      labels: { "tc.step": "plan" },
    },
    {
      name: `tax-rules-${n}`,
      says: ["working"],
      line: "Reading how each country rounds a line",
      where: "shop",
      labels: { "tc.step": "build" },
    },
    {
      name: `old-export-${n}`,
      says: ["working", "done"],
      line: "Done, and pushed",
      where: "shop",
      labels: { "tc.step": "shipped" },
    },
  ]),
];
export const setOf = (set) =>
  set === "few"
    ? ONE
    : [...KINDS, ...(["parts", "heavy"].includes(set) ? PARTS : []), ...(set === "heavy" ? HEAVY : [])];

const b64 = (words) => Buffer.from(words).toString("base64");
// What the program of one writes, in the order it does: its title and its last line on its screen, then each state as an OSC 7501 report.
export function written({ says, line, title, name, app = "claude-code", runs }) {
  const left = runs ? `\x1b]7501;id=b1:state=working:app=${app}:title=${b64(runs)}\x1b\\` : "";
  return [
    `\x1b]0;${title ?? name}\x07\x1b[2J\x1b[H\x1b[?25l${line ? `● ${line}\n` : "> "}${left}`,
    ...says.map(
      (state, i) =>
        `\x1b]7501;state=${state}:app=${app}${line && i === says.length - 1 ? `:msg=${b64(line)}` : ""}\x1b\\`,
    ),
  ];
}

// The window's own core, and never another: `hc` with no session named would start these among the person's.
export function coreOf(dir) {
  const env = { ...process.env, HC_SESSION: readFileSync(join(dir, "core"), "utf8").trim() };
  for (const name of ["HC_SOCKET", "HC_TERMINAL_SOCKET", "HC_TERMINAL_ID", "HC_SCOPE"]) delete env[name];
  if (!/^try-\d+-\d+$/.test(env.HC_SESSION)) throw new Error("the window has no core of its own");
  return (...args) =>
    new Promise((done, fail) =>
      execFile("hc", args, { env, encoding: "utf8", timeout: 60_000 }, (error, out, err) =>
        error ? fail(new Error(`hc ${args[0]}: ${err || error.message}`)) : done(out),
      ),
    );
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
// Starts each of `list`, the ones under another after that one, and waits until every one has said its last word. `place` gives the
// Herdr labels of the nth. `atOnce` is how many start together: one at a time they're in the same order in every photo. `program`
// is what a session runs.
const itself = (kind) => [process.execPath, here, "be", b64(JSON.stringify(kind))];
export async function start(
  hc,
  home,
  list,
  { place = () => ({ "herdr.space": "try" }), atOnce = 1, program = itself } = {},
) {
  const at = {};
  const one = async (kind, i) => {
    const labels = { ...kind.labels, ...(kind.under ? {} : place(i)) },
      out = await hc(
        "run",
        "--bg",
        "--json",
        "--no-notify",
        ...(kind.under ? ["--parent", at[kind.under], "--outlive-parent"] : ["--no-parent"]),
        ...(kind.name ? ["--name", kind.name] : []),
        "--cwd",
        join(home, "Developer", kind.where),
        ...Object.entries(labels).flatMap(([key, value]) => ["--label", `${key}=${value}`]),
        "--",
        ...program(kind),
      );
    at[kind.name ?? kind.title] = JSON.parse(out).address;
  };
  for (const wave of [list.filter((kind) => !kind.under), list.filter((kind) => kind.under)])
    for (let i = 0; i < wave.length; i += atOnce)
      await Promise.all(wave.slice(i, i + atOnce).map((kind, k) => one(kind, i + k)));
  const last = Object.fromEntries(list.map((kind) => [at[kind.name ?? kind.title], kind.says.at(-1)]));
  for (const until = Date.now() + 30_000; ; await sleep(100)) {
    const { terminals } = JSON.parse(await hc("ls", "--json")),
      said = new Map(terminals.map((one) => [one.address, one.status]));
    // One that ends on screen counts as looked at, and Herdr calls that idle.
    const there = ([address, state]) =>
      said.get(address) === state || (state === "done" && said.get(address) === "idle");
    if (Object.entries(last).every(there)) break;
    if (Date.now() > until) throw new Error("the stand-in sessions never said how they are");
  }
  // Only now, since the log counts for a session from when it started.
  const now = new Date(),
    log = join(home, ACTIVITY_DIR);
  mkdirSync(log, { recursive: true });
  for (const { ships, name: by, where: repo } of list.filter((kind) => kind.ships))
    appendFileSync(
      join(log, dayFile(dayOf(now))),
      `${JSON.stringify({ id: `ships-${by}`, at: now.toISOString(), kind: "shipped", title: ships, by, repo, links: [`https://example.com/${repo}/commit/7f417ed50ab30c`] })}\n`,
    );
  return at;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(here)) {
  const [what, dir, home, set] = process.argv.slice(2);
  if (what === "be") {
    // A turn that's over before the window has seen it begin counts as one you watched end, and most end while you're elsewhere.
    for (const [i, words] of written(JSON.parse(Buffer.from(dir, "base64").toString())).entries()) {
      if (i > 1) await sleep(1200);
      process.stdout.write(words);
    }
    setInterval(() => {}, 1e6);
  } else if (what === "start") {
    const list = setOf(set);
    const at = await start(coreOf(dir), home, list);
    writeFileSync(join(home, "made-up.json"), JSON.stringify(Object.values(at))); // For the judge of an unused window (try-safe/idle.mjs).
    const tabs = list.filter((kind) => !kind.under),
      shop = tabs.find((kind) => kind.where === "shop");
    // How many the window shows a tab of, and the one in the repo with changes to look at.
    console.log(`${tabs.length} ${at[shop.name ?? shop.title]}`);
  } else if (what === "end") {
    const hc = coreOf(dir),
      { terminals } = JSON.parse(await hc("ls", "--json"));
    for (const one of terminals.filter((one) => one.status)) await hc("kill", one.address);
  } else {
    console.error("usage: node stand-ins.mjs start <window folder> <made-up home> <set> | end <window folder>");
    process.exitCode = 2;
  }
}
