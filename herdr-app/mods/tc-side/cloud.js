// The sessions that run in the cloud, under the agents of this computer (sections.js draws them). bin/cloud-sessions.mjs has
// where it's known from: how one stands is only what an open session last saw, so a row never says it stands so now, and its card
// says when that was. With none there's nothing to see, and one that finished leaves by itself. One with `other` is of a system that isn't
// Claude's (docs/cloud.md), whose list says how it stands.

import { svg } from "gpui-kit";
import { window } from "herdr";
import { warn } from "./tc.js";
import { agentCard, goalOf } from "./shared/agent-card.js";
import { clock, dayAt, duration } from "./shared/format.js";
import { HARNESSES } from "./shared/harness.js";
import { ICON } from "./shared/look.js";
import { programMark } from "./shared/program-mark.js";
import { bare } from "./shared/titles.js";
import { helper } from "./shared/where.js";

export const CLOUD = { id: "cloud" };
// The cloud can have a name of its own on a computer (docs/cloud.md), which each of its sessions then has as `place`. Every word on
// screen for it is from here or `inPlace`, so none can still say "Cloud".
export const cloudGroup = (rows) => ({
  ...CLOUD,
  name: rows[0]?.place ?? "Cloud",
  says: `Sessions that run in ${inPlace(rows[0])}`,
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
  FRESH_MS = 30 * 60_000; // HQ looks now and then, and one that runs goes on for about that long.

export const isCloud = (row) => Boolean(row.cloud);
export const waitsOnYou = (row) => row.state === "needs";

const ago = (at, now) => (now - at < 60_000 ? "just now" : `${duration(now - at, { words: true })} ago`);
// At a row's end: that it needs you, else how long it has run, short so it reads as that. Nothing for one that wasn't started from here.
export const cloudSays = (row, now = Date.now()) =>
  waitsOnYou(row) ? "Needs you" : row.started ? duration(now - row.started) : "";
export const pushSays = ({ push }, now = Date.now()) => (push ? `Pushed ${ago(push.at, now)}` : null);
// The same in a few words, for the heading while it's folded.
export const pushedSays = ({ at }, now = Date.now()) =>
  now - at < 60_000 ? "Pushed just now" : `Pushed ${duration(now - at)} ago`;
// Its second line, where an agent of this computer says what it's doing, which nobody can say of this one: what it pushed last, else what
// it's for. Null with neither.
export const underSays = (row, now = Date.now()) =>
  row.push ? `${pushSays(row, now)}: ${bare(row.push.title)}` : goalOf({ task: row.goal, name: row.name });
// Why its card has no steps, last words or context, as an agent's here does.
const sharesOf = (row) =>
  row.other
    ? `This is all ${row.place ? `the list from ${row.place}` : "the cloud's list"} says of it.`
    : `This is all Claude shares from ${inPlace(row)}.`;

// Its session's own icon, as an agent of this computer has, or for another system's, whose program nobody knows, the group's.
export const cloudMark = (t, row) =>
  row.other ? svg(CLOUD_ICON).size(ICON).flex_none().text_color(t.muted) : programMark(HARNESSES.claude, ICON);

// How it stood when an open session last looked, as the line under the card's title.
const sawOf = ({ state, seen, opened }) => {
  if (opened) return "You opened it since it asked for you";
  if (state) return `${state === "needs" ? "Needed you" : "Was running"} when last seen at ${clock(seen)}`;
  return seen ? "It pushed since a session last looked" : "Nobody has looked at how it stands yet";
};

export function cloudCard(t, row, now = Date.now()) {
  const { id, name, goal, repo, branch, started, push, pr } = row,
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
    state: waitsOnYou(row) ? "blocked" : "idle",
    when: sawOf(row),
    task: goal || null,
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

const keptRows = () => {
  try {
    const rows = JSON.parse(localStorage.getItem(KEPT));
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
};
// The names of those that ran a while ago, in lowercase, for the Inbox. That's only known as of when a session last looked, when it was started or
// when it pushed, whichever is newest, so one with none of those for a while counts as not running. A push since the look takes its state away,
// and is the best sign there is that it runs.
export const namesInCloud = (now = Date.now()) =>
  keptRows()
    .filter(
      ({ state, seen, push, started }) =>
        !waitsOnYou({ state }) &&
        now - Math.max((state === "running" && seen) || 0, push?.at || 0, started || 0) < FRESH_MS,
    )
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
        this.next = { at: Date.now(), said };
        if (!this.isHeld()) this.take(cx);
      } finally {
        this.asking = false;
      }
    });
  }
  // Draws again only for what a row or its card says.
  take(cx) {
    const { said } = this.next,
      same = JSON.stringify(said) === JSON.stringify(this.found);
    this.next = null;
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
      const { sessions } = JSON.parse(r.stdout);
      return Array.isArray(sessions) ? sessions : null;
    } catch (err) {
      return warn("cloud.mjs output", err);
    }
  }
}
