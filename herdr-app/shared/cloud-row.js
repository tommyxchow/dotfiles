// What's known of a session that runs in the cloud, in words, and the card that opens on it, the same in the sidebar's list (tc-side/cloud.js) and on Home's
// steps (tc-docs/home-cloud.js). bin/cloud-sessions.mjs has what a row is and where it's known from.

import { agentCard, goalOf } from "./agent-card.js";
import { clock, day, dayAt, duration } from "./format.js";
import { HARNESSES } from "./harness.js";
import { pageOf } from "./pages.js";
import { agentIcon, rowAnimal, rowFirst, workOver } from "./plays.js";
import { sinceSaid, stepsOf } from "./steps.js";
import { bare } from "./titles.js";
import { namesOf, withAnimal } from "./who.js";
import { stepState } from "./work-states.js";
import { spaced } from "./spaced.js";

export const inPlace = (row) => row?.place ?? "the cloud";
export const CLOUD_ICON = "mods/tc-side/cloud.svg";
export const isCloud = (row) => Boolean(row.cloud);
export const waitsOnYou = (row) => row.state === "needs";

const HEARD_MS = 25 * 60_000; // HQ looks every 20 minutes. Past this nobody knows, so nothing turns on a guess.

// Its own note (bin/cloud-sessions.mjs) where that's the newest word of how it stands, or null.
export const saidOf = ({ note, seen, state }) => (note && !state && note.at > (seen ?? 0) ? note : null);
// Its part is done, and what's left is to land it, which no session in the cloud does.
export const isDone = (note) => note?.step === "shipped" && !note.waits;
// What counts toward the Inbox's atWork names. Even without a reported state, a start or push counts.
const FRESH_MS = 30 * 60_000;
export function workingInCloud(row, now) {
  const { state, seen, push, started, note } = row,
    heard = Math.max((state === "running" && seen) || 0, push?.at || 0, started || 0, note?.at || 0);
  return !["needs", "idle"].includes(state) && !isDone(saidOf(row)) && now - heard < FRESH_MS;
}
const isFresh = (at, now) => now - at < HEARD_MS;
// How it stands, as the state an agent here has: "blocked", "working", "waiting", "done", "idle", or null where nobody knows, which has no mark at all.
export function standsNow(row, now = Date.now()) {
  const { state, seen, note } = row,
    said = saidOf(row);
  if (state === "needs") return "blocked";
  if (state === "idle") return "idle";
  if (isDone(said)) return "done";
  return isFresh(said?.at ?? (state ? seen : 0), now) ? (note?.waits ? "waiting" : "working") : null;
}
export const isIdle = (row) => row.state === "idle";
// What its marks go by, as an agent's (endOf in agents.js): the five steps where it says which it's at, with how it stands on that one.
export function endOf(row) {
  const state = standsNow(row),
    { note } = row;
  return {
    state,
    steps: note ? stepsOf({ now: note.step, done: note.done }) : null,
    now: stepState(state === "idle" && isDone(note) ? "done" : state),
  };
}

export const ago = (at, now) => (now - at < 60_000 ? "just now" : `${duration(now - at, { words: true })} ago`);
// In the short form its second line has room for, beside "Idle for 12m".
export const pushedSays = ({ at }, now = Date.now()) =>
  now - at < 60_000 ? "Pushed just now" : `Pushed ${duration(now - at)} ago`;
export const pushSays = ({ push }, now = Date.now()) => (push ? `Pushed ${ago(push.at, now)}` : null);
// Its second line, as { lead, says }, each null with nothing to say. `lead` is for how long it's been idle, which nothing cuts. The rest is what it
// says it's doing, as an agent's here, or pushed last where that's news since, or else what it's for.
export function underSays(row, now = Date.now()) {
  const { quiet, isTurned } = namesOf(row.name, row.id),
    { push, note } = row,
    own = note && (isFresh(note.at, now) || !(push?.at > note.at)) ? note.says : null,
    says = own ?? (push ? `${pushedSays(push, now)}: ${bare(push.title)}` : goalOf({ task: row.goal, name: row.name }));
  return {
    lead: isIdle(row) ? (row.since ? `Idle for ${duration(Math.max(60_000, now - row.since))}` : "Idle") : null,
    says: spaced(isTurned && quiet, says) || null,
  };
}
// Why the card of one that says nothing itself has no steps, as an agent's here does.
const sharesOf = (row) =>
  row.note
    ? null
    : row.other
      ? `This is all ${row.place ? `the list from ${row.place}` : "the cloud's list"} says of it.`
      : `This is all Claude shares from ${inPlace(row)}.`;

// Its program. Nobody knows another system's, so till it's an animal, a moment after it's first seen, it has the sign every agent page has: the
// cloud's own is its heading's, which no row says again.
const UNKNOWN = { icon: pageOf("agents").icon, tint: true };
export const programOf = (row) => (row.other ? UNKNOWN : HARNESSES.claude);
// The animal it is, as an agent of this computer has. `moving` is where in its move it is (plays.js).
export const cloudMark = (t, row, moving = (_move) => null) =>
  agentIcon(t, withAnimal(programOf(row), row.id), restOf(row), moving);
// The same in the agents list, as an agent of this computer is there: it goes on with its work where the row is a view of its own (`isLive`), by the bits that
// `cloudWork` lays over that row.
export const cloudAnimal = (t, row, cards, id, isLive) => {
  const program = withAnimal(programOf(row), row.id);
  return rowAnimal(t, program, restOf(row), cards, id, isLive).map(rowFirst(program, restOf(row)));
};
export const cloudWork = (row, where) => workOver(withAnimal(programOf(row), row.id), restOf(row), row.id, where);
// `since` is of what was last seen, so it's only how long it rests where that's still so: one nobody knows of isn't asleep.
const restOf = (row) => {
  const state = standsNow(row) ?? "idle";
  return { state, since: isIdle(row) ? (row.since ?? null) : null };
};

// How it stands and who says so, itself or an open session that looked, as the line under the card's title.
const CLOCK_MS = 12 * 3_600_000,
  since = (at, now) => at && ` since ${now - at < CLOCK_MS ? clock(at) : day(at, { now, within: true })}`;
const sawOf = (row, now) => {
  const { state, seen, note } = row,
    said = saidOf(row),
    stands = standsNow(row, now),
    last = () =>
      `last seen ${now - seen < CLOCK_MS ? `at ${clock(seen)}` : day(seen, { now, time: true, within: true })}`;
  if (said) {
    const how = { working: "Working", waiting: "Waiting", done: "Done with its part" }[stands];
    return how ? `${how}, as it said at ${clock(note.at)}` : `Last heard from at ${clock(note.at)}`;
  }
  if (state === "idle") return `Idle${since(row.since, now) ?? ""}, ${last()}`;
  if (state === "needs") return `Needs you${since(row.since, now) ?? ""}, ${last()}`;
  if (state) return `${{ working: "Working", waiting: "Waiting" }[stands] ?? "Was working"} when ${last()}`;
  return seen ? "It pushed since a session last looked" : "Nobody has looked at how it stands yet";
};

export function cloudCard(t, row, now = Date.now(), moving = (_move) => null) {
  const { id, name, goal, repo, branch, started, push, pr, note } = row,
    { steps, now: at } = endOf(row),
    title = push && bare(push.title),
    asks = pr && bare(pr.title),
    // Each title is said once: what it's for leads the card, and a pull request of one commit has its title.
    isSaid = (title, ...said) => said.some((one) => one && one.trim().toLowerCase() === title.trim().toLowerCase());
  return agentCard(t, {
    id,
    name,
    icon: cloudMark(t, row, moving),
    state: standsNow(row, now) ?? "idle",
    when: sawOf(row, now),
    task: goal || null,
    steps,
    now: at,
    time: note && sinceSaid(note.step, note.since, now),
    doing: note?.says,
    note: repo ? `in ${repo.repo}` : started || row.other ? null : "Not started from here, so it opens the full list",
    work: [
      started && {
        icon: "mods/tc-docs/history.svg",
        color: t.muted,
        says: `Started ${dayAt(started, { now })}, ${ago(started, now)}`,
      },
      branch && { icon: "mods/tc-docs/git-branch.svg", color: t.muted, says: branch, code: branch },
      push && {
        icon: "mods/tc-side/git-commit.svg",
        color: t.muted,
        says: `${pushSays(row, now)}${isSaid(title, goal, asks) ? "" : `: ${title}`}`,
        url: push.url,
      },
      pr && {
        icon: `mods/tc-side/git-pull-request${pr.draft ? "-draft" : ""}.svg`,
        color: t.muted,
        says: `#${pr.number}${isSaid(asks, goal) ? "" : ` ${asks}`}`,
        url: pr.url,
      },
    ].filter(Boolean),
    footnote: sharesOf(row),
  });
}
