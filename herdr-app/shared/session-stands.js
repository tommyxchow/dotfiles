// Whether closing a session would lose anything, for each × that ends one (close-check.js), the usage card and "Close finished"
// (tc-side). finish.mjs in tc-side does the judging, since a panel can't read files or Git, and a session is only looked into once
// nothing that's plain from here says no. At rest is never enough: one can still have work nobody has.

import { focused } from "herdr";
import { DOC_QUESTIONS, NEEDS_DOCS, PLANS } from "./docs-page.js";
import { isHq } from "./session-name.js";
import { idleShells } from "./idle-shells.js";
import { read, spaces } from "./one-read.js";
import { toldKept } from "./tell.js";
import { isLimited, waitingOnly } from "./waiting.js";
import { helper, machineOf, onIts } from "./where.js";
import { YOURS, yoursOf } from "./work-states.js";

// Why one stays open, by what finish.mjs answers and by what's plain from here, with a short one for a narrow row and beside a ×.
// `note` in it is the pull request's number, or the program's name.
const WHY = {
  asks: ["Asks you something", "Asks you"],
  typed: ["Words typed, not sent", "Unsent words"],
  edits: ["Changes not committed", "Not committed"],
  unpushed: ["Commits not pushed", "Not pushed"],
  open: ["note in review", "note in review"],
  unmerged: ["Work not merged", "Not merged"],
  running: ["Something still running", "Still running"],
  working: ["Working again", "Working"],
  front: ["On screen now", "On screen"],
  pinned: ["Pinned", "Pinned"],
  hq: ["HQ isn't done with it", "With HQ"],
  unread: ["Its report isn't read yet", "Report not read"],
  cut: ["Stopped partway", "Stopped partway"],
  fresh: ["Not started yet", "Not started"],
  timer: ["Set to go on later", "Goes on later"],
  itsown: ["Its worktree goes with it", "Has a worktree"],
  stuck: ["Didn't quit", "Didn't quit"],
  gone: ["Its folder is gone", "Folder gone"],
  nogit: ["Folder not in Git", "Not in Git"],
  other: ["Can't check note", "Can't tell"],
  away: ["On another computer", "Elsewhere"],
  unsure: ["Couldn't tell", "Can't tell"],
  unseen: ["Not checked yet", "Checking…"],
  needs: ["Needs you", "Needs you"],
  others: ["Others run under it", "Others under it"],
};
export const whyWords = ({ why, note, program }, short = 0) =>
  (WHY[why === "hq" && note === "unread" ? note : why] ?? WHY.unsure)[short].replace(
    "note",
    why === "other" ? (program?.name ?? "it") : (note ?? "Pull request"),
  );
export const shortWhy = (one) => whyWords(one, 1);

// A look at 19 takes about 15 seconds on a busy computer, and closing them up to a minute more.
export const LOOK_MS = 120_000;

let warned = false;
// What finish.mjs answers for each of `sessions`, or null when it couldn't run. Those on another machine are asked about there, where
// their transcripts and checkouts are.
export async function ask(what, sessions, timeout) {
  const machines = [...new Set(sessions.map(({ address }) => machineOf(address)))],
    said = await Promise.all(
      machines.map((on) => {
        const its = sessions.filter(({ address }) => machineOf(address) === on);
        return askOn(on, what, its, timeout);
      }),
    );
  return said.some(Boolean) ? Object.assign({}, ...said) : null;
}
async function askOn(on, what, sessions, timeout) {
  let why;
  try {
    const { code, stdout, stderr } = await helper(
      "tc-side/finish.mjs",
      [what, JSON.stringify(sessions.map(({ address, turn }) => ({ address: onIts(address), turn })))],
      { timeout, on },
    );
    if (code === 0)
      return Object.fromEntries(
        Object.entries(JSON.parse(stdout)).map(([address, one]) => [on ? `${on}/${address}` : address, one]),
      );
    why =
      String(stderr)
        .trim()
        .split("\n")
        .find((line) => /Error/.test(line)) ?? `it ended with ${code}`;
  } catch (error) {
    why = String(error?.message ?? error);
  }
  if (!warned) console.log(`tc-side: close finished: ${why}`);
  warned = true;
  return null;
}

const onScreen = (address, tab) =>
  [focused()?.terminal, focused()?.shown].includes(address) ||
  (Boolean(tab) && spaces().some((space) => space.active && space.tabs.some((one) => one.active && one.id === tab)));
// What keeps one open that's plain from here, or null: a session is only looked into once none of it holds.
// `seen` is for a × you see it under: that it's on screen is no news then.
export function plainly(k, { tab = undefined, helpers = 0, seen = false }) {
  if (!k || k.address.includes("/")) return "away";
  if (isHq(k)) return "hq";
  if (k.labels?.["herdr.pinned"]) return "pinned";
  if (!seen && onScreen(k.address, tab)) return "front";
  if (yoursOf(toldKept(YOURS), k.address, k.status)) return "needs";
  if (k.program?.key !== "claude") return "other";
  // A doc of its own with a question still open, or a plan that needs you: what you say to it goes to the session.
  const plan = read(PLANS)?.find((one) => one.address === k.address)?.path;
  if (
    read(DOC_QUESTIONS)?.some((doc) => doc.needs && doc.to?.address === k.address) ||
    (plan && read(NEEDS_DOCS)?.some(({ path }) => path === plan))
  )
    return "asks";
  return !["idle", "done", undefined, null].includes(k.status)
    ? waitingOnly(k)
      ? "running"
      : "working"
    : helpers
      ? "running"
      : null; // One that watches CI is under Nothing new too.
}

// The same for one that needn't be at rest, among `all` of them: one that's at work, needs you or has others under it says that first.
export function keeps(k, all, given = {}) {
  const state = k.told ?? k.status;
  if (isLimited(k)) return "cut";
  if (state === "blocked" || state === "error") return "needs";
  if (![undefined, null, "idle", "done"].includes(state)) return waitingOnly(k) ? "running" : "working";
  if (all.some((one) => one.parent === k.address && (one.state ?? "live") === "live")) return "others";
  if (k.program && !k.program.agent && !k.program.shell) return "running";
  const why = plainly(k, given);
  return why === "other" && isShell(k) ? null : why;
}
export const isShell = (k) => Boolean(k.program?.shell) && !k.program.agent;

// How each of these stands, by address, as { why, note, turn }, for ones `keeps` has nothing on. A shell is done with when nothing
// goes on in it. Every look starts a program, so only a few are asked for at a time.
export async function lookAt(list, timer, timeout) {
  const said = {},
    agents = list.filter((k) => !isShell(k)).map(({ address, turn = 0 }) => ({ address, turn }));
  await Promise.all([
    (async () => {
      if (agents.length) Object.assign(said, await ask("look", agents, timeout));
    })(),
    ...list.filter(isShell).map(async ({ address }) => {
      said[address] = { why: (await idleShells([address], timer)) ? null : "other" };
    }),
  ]);
  return new Map(list.map(({ address, turn = 0 }) => [address, { ...(said[address] ?? { why: "unsure" }), turn }]));
}
