// The sessions that run in the cloud, under the agents of this computer (sections.js draws them). bin/cloud-sessions.mjs has
// where it's known from: how one stands is only what an open session last saw, so a row never says it stands so now, and its card
// says when that was. With none there's nothing to see. An idle one stays, dimmed and under the rest, until a session here has read its last
// words, since idle isn't over: it can wait for its tests or a review. One with `other` is of a system that isn't
// Claude's (docs/cloud.md), whose list says how it stands.

import { svg } from "gpui-kit";
import { window } from "herdr";
import { warn } from "./tc.js";
import { agentCard, goalOf } from "./shared/agent-card.js";
import { asleep } from "./shared/figure.js";
import { clock, day, dayAt, duration } from "./shared/format.js";
import { HARNESSES } from "./shared/harness.js";
import { ICON } from "./shared/look.js";
import { cardFigure, rowIcon } from "./shared/plays.js";
import { programMark } from "./shared/program-mark.js";
import { stepsOf } from "./shared/steps.js";
import { endPx, rowEnd, rowRing } from "./shared/steps-view.js";
import { bare } from "./shared/titles.js";
import { helper } from "./shared/where.js";
import { dressedAs, namesOf } from "./shared/who.js";
import { stepState } from "./shared/work-states.js";
import { howLong } from "./step-times.js";

export const CLOUD = { id: "cloud" };
// The cloud can have a name of its own on a computer (docs/cloud.md), which each of its sessions then has as `place`. Every word on
// screen for it is from here or `inPlace`, so none can still say "Cloud".
const groupOf = (rows, tip) => ({
  ...CLOUD,
  name: rows[0]?.place ?? "Cloud",
  says: `Sessions that run in ${inPlace(rows[0])}`,
  tip,
  rows,
});
const inPlace = (row) => row?.place ?? "the cloud";
export const CLOUD_ICON = "mods/tc-side/cloud.svg";
// The script reads only what was added to a few files, and asks GitHub at most every three minutes by itself.
const EVERY_MS = 60_000,
  TICK_MS = 5000,
  // Past what the script gives gh, which may be renewing your sign-in.
  LOOK_MS = 5 * 60_000,
  // A change waits while the pointer is on the rows, as in reviews.js.
  HOLD_MS = 30_000,
  KEPT = "cloud",
  // Who each one is, by its id, since it has no terminal here to have that on as a label, and what's shared is gone when Herdr starts again.
  ANIMALS = "cloud.animals",
  ANIMALS_KEPT = 40,
  MARK_PX = 12, // As wide as every mark at a row's end.
  FRESH_MS = 30 * 60_000, // HQ looks now and then, and one that runs goes on for about that long.
  HEARD_MS = 25 * 60_000; // HQ looks every 20 minutes. Past this nobody knows, so nothing turns on a guess.

export const isCloud = (row) => Boolean(row.cloud);
export const waitsOnYou = (row) => row.state === "needs";

// Its own note (bin/cloud-sessions.mjs) where that's the newest word of how it stands, or null.
const saidOf = ({ note, seen, state }) => (note && !state && note.at > (seen ?? 0) ? note : null);
// Its part is done, and what's left is to land it, which no session in the cloud does.
const isDone = (note) => note?.step === "shipped" && !note.waits;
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
const isIdle = (row) => row.state === "idle";
// What its marks go by, as an agent's (endOf in agents.js): the five steps where it says which it's at, with how it stands on that one.
function endOf(row) {
  const state = standsNow(row),
    { note } = row;
  return {
    state,
    steps: note ? stepsOf({ now: note.step, done: note.done }) : null,
    now: stepState(state === "idle" && isDone(note) ? "done" : state),
  };
}
// How wide they are, of the `room` a row's have.
export const cloudPx = (row, room) => endPx(row.note, room);

const ago = (at, now) => (now - at < 60_000 ? "just now" : `${duration(now - at, { words: true })} ago`);
export const pushSays = ({ push }, now = Date.now()) => (push ? `Pushed ${ago(push.at, now)}` : null);
// The same in a few words, for the heading while it's folded.
export const pushedSays = ({ at }, now = Date.now()) =>
  now - at < 60_000 ? "Pushed just now" : `Pushed ${duration(now - at)} ago`;
// Its second line, as { lead, says }, each null with nothing to say. `lead` is for how long it's been idle, which nothing cuts. The rest is what it
// says it's doing, as an agent's here, or pushed last where that's news since, or else what it's for.
export function underSays(row, now = Date.now()) {
  const { quiet, isTurned } = namesOf(row.name, row.id),
    { push, note } = row,
    own = note && (isFresh(note.at, now) || !(push?.at > note.at)) ? note.says : null,
    says = own ?? (push ? `${pushSays(row, now)}: ${bare(push.title)}` : goalOf({ task: row.goal, name: row.name }));
  return {
    lead: isIdle(row) ? (row.since ? `Idle for ${duration(Math.max(60_000, now - row.since))}` : "Idle") : null,
    says: [isTurned && quiet, says].filter(Boolean).join(" · ") || null,
  };
}
export const isUnder = (row) => Object.values(underSays(row)).some(Boolean);
// Why the card of one that says nothing itself has no steps, as an agent's here does.
const sharesOf = (row) =>
  row.note
    ? null
    : row.other
      ? `This is all ${row.place ? `the list from ${row.place}` : "the cloud's list"} says of it.`
      : `This is all Claude shares from ${inPlace(row)}.`;

// The animal it is, as an agent of this computer has, or for another system's, whose program nobody knows, the group's icon.
// `moving` is where in its move it is (plays.js).
export const cloudMark = (t, row, moving = (_move) => null) => {
  if (row.other) return svg(CLOUD_ICON).size(ICON).flex_none().text_color(t.muted);
  const its = dressedAs(HARNESSES.claude, row.id);
  return rowIcon(programMark(its, ICON), its.wears, asleep(restOf(row)), moving);
};
// `since` is of what was last seen, so it's only how long it rests where that's still so: one nobody knows of isn't asleep.
const restOf = (row) => {
  const state = standsNow(row) ?? "idle";
  return { state, since: isIdle(row) ? (row.since ?? null) : null, finished: null };
};

// The right end of its name's line, as an agent's row has it (rowEnd). One that's idle has the plain ring an agent's step has at rest.
export const cloudEnd = (t, row, room, ring) =>
  isIdle(row) && cloudPx(row, room) === MARK_PX
    ? svg("mods/tc-side/circle.svg").size(MARK_PX).flex_none().text_color(t.muted)
    : rowEnd(t, row.id, endOf(row), { room, ring });
// The ring that turns in it, where the list draws that over the row, or null.
export const cloudRing = (t, row, room) => rowRing(t, row.id, endOf(row), { room });

// How it stands and who says so, itself or an open session that looked, as the line under the card's title.
const CLOCK_MS = 12 * 3_600_000,
  since = (at, now) => at && ` since ${now - at < CLOCK_MS ? clock(at) : day(at, { now, within: true })}`;
const sawOf = (row, now) => {
  const { state, seen, opened, note } = row,
    said = saidOf(row),
    stands = standsNow(row, now),
    last = `last seen at ${clock(seen)}`;
  if (opened) return "You opened it since it asked for you";
  if (said) {
    const how = { working: "Working", waiting: "Waiting", done: "Done with its part" }[stands];
    return how ? `${how}, as it said at ${clock(note.at)}` : `Last heard from at ${clock(note.at)}`;
  }
  if (state === "idle") return `Idle${since(row.since, now) ?? ""}, ${last}`;
  if (state === "needs") return `Needs you${since(row.since, now) ?? ""}, ${last}`;
  if (state) return `${{ working: "Working", waiting: "Waiting" }[stands] ?? "Was working"} when ${last}`;
  return seen ? "It pushed since a session last looked" : "Nobody has looked at how it stands yet";
};

export function cloudCard(t, row, now = Date.now(), moving = (_move) => null) {
  const { id, name, goal, repo, branch, started, push, pr, note } = row,
    { steps, now: at } = endOf(row),
    title = push && bare(push.title),
    asks = pr && bare(pr.title),
    // Each title is said once: what it's for leads the card, and a pull request of one commit has its title.
    isSaid = (title, ...said) => said.some((one) => one && one.trim().toLowerCase() === title.trim().toLowerCase()),
    // One started from here is on a branch with its name, unless it was told another.
    isOwn = branch?.split("/").at(-1) === name;
  return agentCard(t, {
    id,
    name,
    icon: cloudMark(t, row),
    figure: row.other
      ? null
      : cardFigure(t, { ...restOf(row), wears: dressedAs(HARNESSES.claude, row.id).wears }, moving),
    state: standsNow(row, now) ?? "idle",
    when: sawOf(row, now),
    task: goal || null,
    steps,
    now: at,
    time: note && howLong(note.step, null, [], note.since, now),
    doing: note?.says,
    note: repo ? `in ${repo.repo}` : started || row.other ? null : "Not started from here, so it opens the full list",
    work: [
      started && {
        icon: "mods/tc-docs/history.svg",
        color: t.muted,
        says: `Started ${dayAt(started, { now })}, ${ago(started, now)}`,
      },
      branch && !isOwn && { icon: "mods/tc-docs/git-branch.svg", color: t.muted, says: branch, code: branch },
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

const keptAnimals = () => {
  try {
    return JSON.parse(localStorage.getItem(ANIMALS)) ?? {};
  } catch {
    return {};
  }
};
const keptRows = () => {
  try {
    const rows = JSON.parse(localStorage.getItem(KEPT));
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
};
// The names of those that ran a while ago, in lowercase, for the Inbox. That's only known as of when a session last looked, when it was started or
// when it pushed, whichever is newest, so one with none of those for a while counts as not running, and so does an idle one. A push since the look takes its state away,
// and is the best sign there is that it runs.
export const namesInCloud = (now = Date.now()) =>
  keptRows()
    .filter((row) => {
      const { state, seen, push, started, note } = row,
        heard = Math.max((state === "running" && seen) || 0, push?.at || 0, started || 0, note?.at || 0);
      return !["needs", "idle"].includes(state) && !isDone(saidOf(row)) && now - heard < FRESH_MS;
    })
    .map(({ name }) => name?.toLowerCase())
    .filter(Boolean);

export class Cloud {
  // `isHeld` is whether the pointer is on the rows.
  constructor(cx, persist, isHeld = () => false) {
    this.isHeld = isHeld;
    this.at = 0;
    this.opened = new Map(); // When you last opened each from here.
    this.found = keptRows();
    if (!persist) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    this.tick(cx);
  }

  // One you've opened since the look that says it needs you may have its answer, so it's quiet until the next look says.
  get rows() {
    return this.found.map((one) => {
      const id = `cloud-${one.id ?? one.ref}`,
        opened = one.state === "needs" && this.opened.get(id) > one.seen;
      return { ...one, id, cloud: true, state: opened ? null : one.state, opened };
    });
  }
  // The section, or null with none. Its tooltip says when it was last checked, since it's asked again by itself and has no button for that.
  group(now = Date.now()) {
    const { rows } = this;
    return rows.length ? groupOf(rows, this.checked ? `Checked ${ago(this.checked, now)}` : null) : null;
  }
  // Each of Claude's as one to be an animal (worn.js), with the one it was, and `keeps` writes down who each is now.
  crew() {
    this.animals ??= keptAnimals();
    return this.rows
      .filter((row) => !row.other)
      .map(({ id, name, started }) => ({ address: id, name, born: started ?? 0, label: this.animals[id] }));
  }
  keeps(worn) {
    const came = this.crew().filter(({ address, label }) => worn[address] && worn[address] !== label);
    if (!came.length) return;
    const all = { ...this.animals, ...Object.fromEntries(came.map(({ address }) => [address, worn[address]])) };
    this.animals = Object.fromEntries(Object.entries(all).slice(-ANIMALS_KEPT));
    localStorage.setItem(ANIMALS, JSON.stringify(this.animals));
  }
  opens({ id }, now = Date.now()) {
    this.opened.set(id, now);
  }

  tick(cx, now = Date.now()) {
    if (this.next && (!this.isHeld() || now - this.next.at > HOLD_MS)) this.take(cx);
    if (this.asking || !window()?.visible || (now >= this.at && now - this.at < EVERY_MS)) return;
    this.asking = true;
    this.at = now;
    cx.spawn(async (cx) => {
      try {
        const said = await this.look();
        if (!said) return;
        this.next = { at: Date.now(), ...said };
        if (!this.isHeld()) this.take(cx);
      } finally {
        this.asking = false;
      }
    });
  }
  // Draws again only for what a row or its card says.
  take(cx) {
    const { said, checked } = this.next,
      same = JSON.stringify(said) === JSON.stringify(this.found);
    this.next = null;
    this.checked = checked ?? null; // No reason to draw by itself.
    if (same) return;
    this.found = said;
    localStorage.setItem(KEPT, JSON.stringify(said));
    cx.notify();
  }

  async look() {
    const r = await helper("tc-side/cloud.mjs", [], { timeout: LOOK_MS }).catch((err) => warn("node cloud.mjs", err));
    if (!r) return null;
    if (r.code !== 0) return warn("cloud.mjs", r.stderr.trim().split("\n")[0]);
    try {
      const { sessions, checked } = JSON.parse(r.stdout);
      return Array.isArray(sessions) ? { said: sessions, checked } : null;
    } catch (err) {
      return warn("cloud.mjs output", err);
    }
  }
}
