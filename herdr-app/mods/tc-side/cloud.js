// The sessions that run in the cloud, under the agents of this computer (sections.js draws them). bin/cloud-sessions.mjs has
// where it's known from: how one stands is only what an open session last saw, so a row never says it stands so now, and its card
// says when that was. With none there's nothing to see. An idle one stays, dimmed and under the rest, until a session here has read its last
// words, since idle isn't over: it can wait for its tests or a review. One with `other` is of a system that isn't
// Claude's (docs/cloud.md), whose list says how it stands.

import { svg } from "gpui-kit";
import { window } from "herdr";
import { warn } from "./tc.js";
import { ago, endOf, inPlace, isDone, isIdle, saidOf, standsNow, underSays } from "./shared/cloud-row.js";
import { duration } from "./shared/format.js";
import { endPx, rowEnd, rowRing } from "./shared/steps-view.js";
import { tell, told } from "./shared/tell.js";
import { helper } from "./shared/where.js";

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
// The script reads only what was added to a few files, and asks GitHub at most every three minutes by itself.
const EVERY_MS = 60_000,
  TICK_MS = 5000,
  // Past what the script gives gh, which may be renewing your sign-in.
  LOOK_MS = 5 * 60_000,
  // A change waits while the pointer is on the rows, as in reviews.js.
  HOLD_MS = 30_000,
  KEPT = "cloud",
  ALONE = "tc.side.alone",
  HAD = "tc.side.had-terminal", // When each of those was last seen with a terminal.
  CLOSES_MS = 20_000,
  HAD_MS = 15 * 60_000, // Longer than alone.mjs counts what was written.
  // Who each one is, by its id, since it has no terminal here to have that on as a label, and what's shared is gone when Herdr starts again.
  ANIMALS = "cloud.animals",
  ANIMALS_KEPT = 40,
  MARK_PX = 12, // As wide as every mark at a row's end.
  FRESH_MS = 30 * 60_000; // HQ looks now and then, and one that runs goes on for about that long.

// How wide they are, of the `room` a row's have.
export const cloudPx = (row, room) => endPx(row.note, room);

// The same in a few words, for the heading while it's folded.
export const pushedSays = ({ at }, now = Date.now()) =>
  now - at < 60_000 ? "Pushed just now" : `Pushed ${duration(now - at)} ago`;
export const isUnder = (row) => Object.values(underSays(row)).some(Boolean);

// The right end of its name's line, as an agent's row has it (rowEnd). One that's idle has the plain ring an agent's step has at rest.
export const cloudEnd = (t, row, room, ring) =>
  isIdle(row) && cloudPx(row, room) === MARK_PX
    ? svg("mods/tc-side/circle.svg").size(MARK_PX).flex_none().text_color(t.muted)
    : rowEnd(t, row.id, endOf(row), { room, ring });
// The ring that turns in it, where the list draws that over the row, or null.
export const cloudRing = (t, row, room) => rowRing(t, row.id, endOf(row), { room });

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

// Those that work here with no terminal of their own (alone.mjs), as of the last look. One of them that has a terminal after all, by its folder or its
// name, is left out. So is one whose terminal has closed, until it writes on after that: what it wrote last was still from there. When each folder last
// had a terminal is kept for that, for as long as what was written in it can count.
const pathOf = (one) => (one ?? "").replaceAll("\\", "/").toLowerCase();
export const aloneNow = (terminals, now = Date.now()) => {
  const { at = 0, list = [] } = told(ALONE) ?? {},
    had = told(HAD) ?? {},
    names = new Set(terminals.map(({ name }) => name?.toLowerCase())),
    folders = new Set(terminals.map(({ folder }) => pathOf(folder)).filter(Boolean));
  for (const { name, folder } of list) if (names.has(name.toLowerCase())) folders.add(pathOf(folder));
  // This is asked at each look, and a few seconds more change nothing.
  if ([...folders].some((folder) => now - (had[folder] ?? 0) > CLOSES_MS / 4)) {
    const kept = Object.entries(had).filter(([, when]) => now - when < HAD_MS);
    tell(
      HAD,
      { ...Object.fromEntries(kept), ...Object.fromEntries([...folders].map((one) => [one, now])) },
      { quiet: true },
    );
  }
  if (now - at >= EVERY_MS * 3) return [];
  // Its last words can be written as its terminal closes, a moment after it was seen there.
  return list.filter(({ folder, grew }) => {
    const key = pathOf(folder);
    return !folders.has(key) && !(had[key] && grew < had[key] + CLOSES_MS);
  });
};

export class Cloud {
  // `isHeld` is whether the pointer is on the rows.
  constructor(cx, persist, isHeld = () => false) {
    this.isHeld = isHeld;
    this.at = 0;
    this.found = keptRows();
    if (!persist) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    this.tick(cx);
  }

  // One that needs you does so until a look, a push or its note says it goes on. Opening it is no answer.
  get rows() {
    return this.found.map((one) => ({ ...one, id: `cloud-${one.id ?? one.ref}`, cloud: true }));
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
      const { sessions, checked, alone = [] } = JSON.parse(r.stdout);
      tell(ALONE, { at: Date.now(), list: alone }, { quiet: true }); // The Inbox asks for it at each of its own looks.
      return Array.isArray(sessions) ? { said: sessions, checked } : null;
    } catch (err) {
      return warn("cloud.mjs output", err);
    }
  }
}
