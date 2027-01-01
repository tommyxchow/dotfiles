// Counts what you use in Herdr, on this computer only, to see what to make faster, move or drop. The row of tabs loads it for every
// panel (tc-tabs), and `node herdr-app/used.mjs` prints it.
//
// What's saved is a number beside a name from part-names.js, by day, in ~/.local/state/herdr-used/<day>.json, and nothing else.
// An id can have a doc's path in it, so it's never saved: it's looked up, and one that isn't in the list counts as "unnamed".
// A page is told from the one before by its doc or its session, which stays in memory.
//
// Only what a person does counts. A press is counted in the handler Herdr runs for a real one, which a command from an agent
// never runs, and a page counts once you've pressed your way there or moved the pointer on it. So a shortcut isn't counted,
// since Herdr tells it from an agent's command in no way. A private window counts nothing.
//
// A press only adds a number in memory. The file is written about once a minute, and when you leave the window.

import { div } from "gpui-kit";
import { appHome, checking, home, layout, panes, readTextFile, shared, window as frame, writeTextFile } from "herdr";
import { focused, setShared } from "./one-read.js";
import { counting } from "./counted.js";
import { dayFrom } from "./format.js";
import { BAR, MOD, pageIn } from "./pages.js";
import { DOWN, PARTS, PLACES, TOGGLES, partOf } from "./part-names.js";
import { findNode } from "./sidebar.js";
import { toldKept } from "./tell.js";

// "off" is the switch. "try" counts in a private window too, for a check of this.
const SWITCH = "tc.count";
export const COUNT = "count="; // The command that sets it: tc-tabs.count=off
export const setCounting = (to) => setShared(SWITCH, ["off", "try"].includes(to) ? to : "on");

export const LOOK_MS = 2000;
const SOON = 300, // After a press, by when Herdr has gone where it leads.
  LED_MS = 2500, // A page that comes this soon after a press came from it.
  BACK_MS = 7000, // Left before this, it wasn't what you came for.
  AWAY_MS = 3 * 60_000, // With no sign of you for this long, you aren't reading.
  SAVE_MS = 60_000,
  LEAVE_MS = 5000,
  DEAD_MS = 10_000, // A reload strands a write, so one this old never ends.
  ONE_MS = 30; // A press on a button in a row is heard by both.

const all = Object.assign(counting(), { ...fresh(), ...counting() });
function fresh() {
  return {
    was: null, // Herdr's own, before ours took their place.
    days: {},
    changed: false,
    saving: null,
    since: 0,
    wrote: null, // The write under way: { day, path, text }.
    saved: Date.now(),
    last: null, // The last press: { at, panel, id, part }.
    // What's on screen, by its key: { id, at, before, by, ms, sure }. `before` is what was there when it came, `by` the press
    // that brought it, `ms` the time not counted yet, and `sure` whether a person has been on it.
    visits: new Map(),
    looked: 0,
    sign: 0, // When there was last a sign of you.
    spot: null,
  };
}

const slashed = (path) => path.replace(/\\/g, "/");
const own = () => slashed(appHome()) === `${slashed(home())}/.config/herdr-app`;
const folder = () => (own() ? `${slashed(home())}/.local/state` : slashed(appHome())) + "/herdr-used";
export const isCounting = () => !checking() && (own() ? shared(SWITCH) !== "off" : shared(SWITCH) === "try");

// The day starts at 5am, as the retro's does.
export const dayOf = (now) => {
  const at = new Date(dayFrom(now)),
    two = (n) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
};
function add(group, name, by = 1, now = Date.now()) {
  const day = (all.days[dayOf(now)] ??= {}),
    names = (day[group] ??= {});
  names[name] = (names[name] ?? 0) + by;
  all.changed = true;
}

// ---- presses

// `how` is null for a click, or the button that went down.
export function press(panel, id, how = null, clicks = 1, now = Date.now()) {
  all.sign = now;
  const { last } = all;
  if (last && Math.abs(now - last.at) < ONE_MS) return;
  const part = partOf(panel, id, how ? DOWN : PARTS);
  if (!part) {
    if (how) return;
    add("unnamed", PARTS[panel] ? panel : "other", 1, now);
    all.last = { at: now, panel, id: null, part: null };
    return;
  }
  // Pressing a tab twice renames it, which isn't using it twice.
  if (clicks > 1 && last?.panel === panel && last.id === id && how) return;
  add(how && how !== "left" ? how : "pressed", part, 1, now);
  const undone = last?.panel === panel && last.id === id && clicks < 2 && now - last.at < BACK_MS && TOGGLES.test(part);
  if (undone) add("undone", part, 1, now);
  all.last = { at: now, panel, id: undone ? null : id, part };
}
export function rest(panel, id, now = Date.now()) {
  const part = partOf(panel, id) ?? partOf(panel, id, DOWN);
  if (part) add("rested", part, 1, now);
}

// Herdr's elements share one prototype in every panel, which is where a button of any of them is heard: a new one is counted
// with nobody having to remember it. Counting never gets in the way of what a press does.
function listen() {
  const proto = Object.getPrototypeOf(div());
  all.was ??= {
    id: proto.id,
    on_click: proto.on_click,
    on_mouse_down: proto.on_mouse_down,
    on_scroll_wheel: proto.on_scroll_wheel,
  };
  const { was } = all,
    heard = (panel, id, how, clicks, cx) => {
      try {
        press(panel, id, how, clicks);
        cx?.timer?.after?.(SOON, () => look());
      } catch (error) {
        console.log(`A press couldn't be counted: ${error?.message ?? error}`);
      }
    };
  // Only that the wheel turned, as a sign that you're reading.
  proto.on_scroll_wheel = function (then) {
    return was.on_scroll_wheel.call(this, (e, cx) => {
      all.sign = Date.now();
      return then(e, cx);
    });
  };
  proto.id = function (id) {
    this.tcId = id;
    return was.id.call(this, id);
  };
  proto.on_click = function (then) {
    const { panel } = all;
    if (!panel) return was.on_click.call(this, then);
    this.tcClicks = true;
    return was.on_click.call(this, (e, cx) => {
      all.press?.(panel, this.tcId, null, e?.click_count, cx);
      return then(e, cx);
    });
  };
  proto.on_mouse_down = function (button, then) {
    const { panel } = all;
    if (!panel || !(button in HEARD)) return was.on_mouse_down.call(this, button, then);
    return was.on_mouse_down.call(this, button, (e, cx) => {
      if (button !== "left" || !this.tcClicks) all.press?.(panel, this.tcId, button, e?.click_count, cx);
      return then(e, cx);
    });
  };
  all.press = heard;
  all.rest = rest;
}
const HEARD = { left: 1, right: 1, middle: 1 };
function quiet() {
  if (all.was) Object.assign(Object.getPrototypeOf(div()), all.was);
  all.was = all.press = all.rest = null;
  all.visits.clear();
}

// ---- pages

// What's on screen, as { id, key }: `id` is one of PLACES, and `key` tells two docs or two sessions apart. Not where the keyboard
// is, since a page opened beside a session leaves it there.
function shownNow() {
  const tab = focused()?.tab;
  if (!tab) return [];
  const here = panes().filter((one) => one.tab === tab),
    whole = here.filter((one) => one.zoomed),
    side = findNode(layout(), "panel"),
    panel = side && !side.hidden && findNode(side, "panel-body")?.active;
  const at = (whole.length ? whole : here).map(({ pane, terminal, mod }) => {
    if (terminal) return { id: "session", key: `session ${tab}` };
    if (mod !== MOD) return { id: mod?.slice(3), key: mod };
    const page = pageIn(pane),
      doc = page === "docs" && toldKept(BAR)?.[pane]?.docs?.find((one) => one.on);
    return doc ? { id: "doc", key: `doc ${doc.key}` } : { id: page, key: page };
  });
  if (panel) at.push({ id: panel, key: `tc-${panel}` });
  return at.filter(({ id }, i) => PLACES[id] && at.findIndex((one) => one.key === at[i].key) === i);
}
export function look(now = Date.now()) {
  if (!all.press) return;
  const since = now - all.looked;
  all.looked = now;
  const spot = globalThis.window?.mouse_position?.() ?? null;
  if (!frame()?.active) return; // Another window for a moment isn't leaving the page.
  if (spot && all.spot && (spot.x !== all.spot.x || spot.y !== all.spot.y)) all.sign = now;
  all.spot = spot;
  const shown = shownNow();
  if (!shown.length) return;
  const { visits } = all,
    keys = shown.map(({ key }) => key),
    before = [...visits.keys()],
    led = all.last && now - all.last.at < LED_MS ? all.last.part : null;
  for (const [key, visit] of visits)
    if (!keys.includes(key)) {
      visits.delete(key);
      if (!visit.sure || now - visit.at >= BACK_MS) continue;
      add("left", visit.id, 1, now);
      if (visit.by && same(keys, visit.before)) add("back", visit.by, 1, now);
    }
  for (const { id, key } of shown) {
    if (!visits.has(key)) visits.set(key, { id, at: now, before, by: led, ms: 0, sure: false });
    else if (now - all.sign < AWAY_MS && since < AWAY_MS) visits.get(key).ms += since;
    const visit = visits.get(key);
    if (!visit.sure && (visit.by || all.sign >= visit.at)) {
      visit.sure = true;
      add("opened", id, 1, now);
      if (visit.by) add("way", `${id} < ${visit.by}`, 1, now);
    }
    if (visit.sure && visit.ms >= 1000) {
      const seconds = Math.floor(visit.ms / 1000);
      add("seconds", id, seconds, now);
      visit.ms -= seconds * 1000;
    }
  }
}
const same = (one, other) => one.length === other.length && one.every((key) => other.includes(key));

// ---- the file

function put(to, from) {
  for (const [group, names] of Object.entries(from))
    for (const [name, by] of Object.entries(names)) {
      const was = (to[group] ??= {});
      was[name] = (was[name] ?? 0) + by;
    }
  return to;
}
const giveBack = () => {
  for (const [day, groups] of Object.entries(all.saving ?? {})) put((all.days[day] ??= {}), groups);
  if (all.saving) all.changed = true;
  all.saving = null;
};
// A write cut off by Herdr closing can leave a file with nothing or half of it, and that day starts over.
function readable(text) {
  try {
    return JSON.parse(text) ?? {};
  } catch {
    return {};
  }
}
// Adds what's new to what the file has, which another window may have written to meanwhile.
export async function save(now = Date.now()) {
  if (all.saving && now - all.since > DEAD_MS) {
    all.since = now;
    // It can have landed and only the word of it been lost, and then it isn't added again.
    const { day, path, text } = all.wrote ?? {};
    if (path && (await readTextFile(path).catch(() => null)) === text) delete all.saving?.[day];
    giveBack();
  }
  if (!all.changed || all.saving) return;
  const mine = (all.saving = all.days);
  all.days = {};
  all.changed = false;
  all.since = all.saved = now;
  try {
    for (const [day, groups] of Object.entries(mine)) {
      const path = `${folder()}/${day}.json`,
        was = await readTextFile(path),
        text = `${JSON.stringify(put(readable(was), groups), null, 1)}\n`;
      all.wrote = { day, path, text };
      await writeTextFile(path, text, was);
      delete mine[day];
      all.wrote = null;
    }
    if (all.saving === mine) all.saving = null;
  } catch (e) {
    if (all.saving === mine) giveBack();
    console.log(`What you used couldn't be saved: ${e?.message ?? e}`);
  }
}

// Every other second, from the row of tabs. It draws nothing.
export function tend(now = Date.now()) {
  if (now - all.looked < LOOK_MS / 2 && all.press) return; // A second row of tabs, or a press just now.
  const on = isCounting();
  if (on !== Boolean(all.press)) (on ? listen : quiet)();
  if (on) look(now);
  const late = now - all.saved;
  if (all.changed || all.saving) if (late > SAVE_MS || (late > LEAVE_MS && !frame()?.active)) save(now);
}
// As the row of tabs starts, so what's drawn after it is heard. An older copy's listeners give way to this one's.
export function startCounting(cx) {
  if (checking()) return;
  if (isCounting()) listen();
  cx.timer.every?.(LOOK_MS, () => tend());
}
