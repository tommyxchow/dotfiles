// When the town behind "48 shipped today" is drawn (draw-town.mjs, with Node), and which picture the card shows (shipped-card.js). It's
// drawn in the background once something has shipped, so the card never waits for one: until then it has the last one of today, and with
// none yet it's a plain list. What shipped since you last had the card open is dark in a second picture, and lights up as it opens.

import { appHome, exec, readTextFile } from "herdr";
import { warn } from "./tc.js";
import { columnsOf, halfOf } from "./town-wheels.js";
import { dayOf } from "./shared/activity.js";
import { appOf } from "./shared/activity-view.js";
import { isTyping } from "./shared/keep-typing.js";
import { isDark } from "./shared/look.js";
import { NEXT, isStill } from "./shared/motion.js";
import { shippedOn } from "./shared/shipped.js";
import {
  BLOCK,
  DRAWING,
  SAYS,
  WIDE,
  floorsOf,
  happens,
  hoursOf,
  keyOf,
  launchOf,
  saysOf,
  stripsOf,
  townOf,
} from "./town.js";

const FOLDER = "shipped-town",
  LIST = `${FOLDER}/town.json`;
// Things often ship a few at a time, so it waits this long after the last one.
const SETTLED_MS = 12_000;
// With nothing new it looks again this often, since the sky changes with the hour.
const LOOKS_MS = 60_000;
const LIMIT_MS = 100_000; // Past the script's own.
const SHOWN_MS = 2 * 60_000; // HQ's row is drawn at least twice a minute, while there's one with a card.
// How long until it asks again: once another window's drawing is likely done, when memory or the battery stood in the way, after
// something went wrong, and on a computer that can't draw it at all.
const SOON_MS = 15_000,
  LATER_MS = 3 * 60_000,
  FAILED_MS = 30 * 60_000,
  NEVER_MS = 24 * 3600_000;
// When half of what falls in the card is gone, and when all of it is. The card is round for this many blocks.
const FALLS_UNTIL = [
    [6500, 1],
    [7000, 0],
  ],
  CORNER = 7;
// The windows are dark until the card has come in.
const LIGHTS_MS = 240;
const LEFT_MS = 1000; // From then until the rocket has left its pad, however many windows were new.
// What moves in the sidebar's town by itself asks for the battery no more often than this, and a drawing tells it for free.
const PLUGGED_MS = 10 * 60_000;
const SEEN = "town.seen";
// Passing yesterday launches a rocket, and the most in a week one more, each shown going up once.
const launchIn = ({ beats, most }) => (most ? 2 : beats ? 1 : 0);
// Whether it's the window you're in. Nothing here moves behind another.
export const inFront = () => globalThis.window?.is_window_active?.() !== false;
const NOBODY = new Map(); // The log knows them all, so none that runs is asked.

// How many shipped on each of the six days before `now`'s, the newest first, as far back as the log has whole days.
function countsBefore(entries, from, now) {
  const d = new Date(now),
    counts = [];
  for (let i = 1; i <= 6; i++) {
    const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i, 12).getTime();
    if (noon - 12 * 3600_000 < from) break;
    counts.push(shippedOn(entries, noon).length);
  }
  return counts;
}

export class TownPicture {
  constructor() {
    this.pictures = []; // What's drawn, the newest first.
    this.read = false;
    this.wants = null; // What the row under the pointer's card would show, set as HQ's row is drawn.
    this.asked = null; // What a picture of now would show, and what the words over it say.
    this.lookAt = this.after = 0;
    this.began = -Infinity; // When what runs now did.
    this.power = null; // Whether it ran on its battery, as { battery, at }.
    this.asksPower = false;
    this.nth = null;
    this.falls = null;
    this.night = null;
    this.scenes = new WeakMap();
    this.redraw = (cx) => cx.notify();
  }

  // As HQ's row is drawn, or the small town at the sidebar's bottom (town-strip.js), which is also there on a day with nothing yet. `log` is
  // the sidebar's, which has the week and which program each session ran.
  today(t, rows, log) {
    if (this.wants?.rows !== rows || this.wants.dark !== isDark(t)) this.lookAt = 0;
    this.wants = { rows, log, dark: isDark(t), at: Date.now() };
  }

  // What's going on in today's town, for the words over it too. Worked out by the timer, since it counts a week.
  look(now) {
    const { rows, log, dark } = this.wants,
      from = log.from?.() ?? Math.min(now, ...log.entries.map(({ at }) => at)),
      day = happens(rows.length, countsBefore(log.entries, from, now)),
      app = (entry) => (appOf(log.apps, entry, NOBODY)?.name === "OpenCode" ? "opencode" : "claude"),
      sessions = new Map(rows.toReversed().map(({ entry }) => [entry.by ?? entry.id, app(entry)]));
    const asked = {
      theme: dark ? "dark" : "light",
      now,
      beats: day.beats,
      most: day.most,
      rows: rows.map(({ entry }) => ({ id: entry.id, at: entry.at, app: app(entry) })),
      crew: [...sessions.values()].reverse(),
    };
    return { ...asked, key: keyOf(asked), day };
  }

  // Four times a second while the sidebar can be seen and nothing slides, so nearly every one of these ends at once.
  tick(cx, now = Date.now()) {
    if (!this.wants || now < this.lookAt) return;
    const { rows, at } = this.wants;
    // With the sidebar folded there's nothing to draw for. Right past midnight the rows are still yesterday's.
    if (now - at > SHOWN_MS || (rows.length && dayOf(rows[0].entry.at) !== dayOf(now))) return;
    const asked = this.look(now),
      was = this.asked;
    this.asked = asked;
    if (asked.key !== was?.key) Object.assign(this, { changedAt: now, read: false });
    if (saysOf(asked.day) !== (was ? saysOf(was.day) : "")) this.redraw(cx);
    if (this.has(asked.key)) {
      this.lookAt = now + LOOKS_MS;
      return;
    }
    // A task Herdr stopped midway never says it's over, so it counts as that once the script must be.
    if (now - this.began < LIMIT_MS) {
      this.lookAt = now + 1000;
      return;
    }
    // Another window may have drawn it meanwhile, so the list is read all the same.
    if (this.read && now < this.after) {
      this.lookAt = Math.min(this.after, now + LOOKS_MS);
      return;
    }
    // Only our own boxes say you're typing. For words to a session there's the script's place behind every other program.
    if (this.read && (now - this.changedAt < SETTLED_MS || isTyping())) {
      this.lookAt = now + 1000;
      return;
    }
    this.began = now;
    cx.spawn(async (cx) => {
      try {
        // Another window, or this one before a reload, may have drawn it, and taken away the ones known here.
        await this.load(cx);
        if (!this.read) {
          this.read = true;
          return;
        }
        if (this.has(asked.key)) return;
        const said = await this.ask(asked);
        this.after = Date.now() + this.waits(said);
        if (said.drawn || said.waits === "on battery") this.power = { battery: !said.drawn, at: Date.now() };
        if (said.fails ?? said.lacks) warn("town", said.fails ?? said.lacks);
        if (!said.drawn) return;
        await this.load(cx);
        // While the script on disk is of another version than this code, what it draws is no use here.
        if (!this.has(asked.key)) this.after = Date.now() + FAILED_MS;
      } finally {
        this.began = -Infinity;
      }
    });
  }
  has(key) {
    return this.pictures.some((one) => one.key === key);
  }
  waits({ drawn, waits, soon, never }) {
    if (drawn) return 0;
    if (waits) return soon ? SOON_MS : LATER_MS;
    return never ? NEVER_MS : FAILED_MS;
  }
  // One from before the drawing changed isn't what's laid over it any more. HQ's row has the newest from its next draw on, which is now.
  async load(cx) {
    const [newest] = this.pictures;
    const text = await readTextFile(`${appHome()}/${LIST}`).catch(() => null);
    try {
      this.pictures = JSON.parse(text).pictures.filter((one) => one.drawing === DRAWING);
    } catch {
      this.pictures = []; // None yet.
    }
    if (this.pictures[0]?.key !== newest?.key) this.redraw(cx);
  }
  // Whether it's plugged in, for what moves with nobody asking for it, or null until that's known. What can't be told is no. One known for a while is asked
  // again, and holds until then.
  isPlugged(cx) {
    if (!this.power || Date.now() - this.power.at > PLUGGED_MS) this.askPower(cx);
    return this.power && !this.power.battery;
  }
  askPower(cx) {
    if (this.asksPower) return;
    this.asksPower = true;
    cx.spawn(async (cx) => {
      try {
        const said = await this.script("battery", LIMIT_MS);
        this.power = { battery: said.battery ?? true, at: Date.now() };
      } finally {
        this.asksPower = false;
      }
    });
  }
  // Only ids, times and programs go to the script, since a command's words can be read by anything on this computer.
  ask({ day: _day, ...asked }) {
    const seen = this.seen(asked.now),
      fresh = asked.rows.map(({ id }) => id).filter((id) => !seen.ids.has(id)),
      launches = !isStill() && launchIn(asked) > seen.launch,
      told = JSON.stringify({ ...asked, fresh, launches, folder: `${appHome().replace(/\\/g, "/")}/${FOLDER}` });
    return this.script(told, LIMIT_MS);
  }
  async script(what, timeout) {
    const r = await exec("node", [`${appHome()}/mods/tc-side/draw-town.mjs`, what], { timeout }).catch((err) => ({
      stderr: String(err?.message ?? err),
    }));
    try {
      return JSON.parse(r.stdout);
    } catch {
      return { fails: r.stderr?.trim().slice(0, 300) || "it said nothing" };
    }
  }

  // Which of today's things you've seen lit, and which launch.
  seen(now) {
    try {
      const { day, ids, launch = 0 } = JSON.parse(localStorage.getItem(SEEN));
      if (day === dayOf(now)) return { ids: new Set(ids), launch };
    } catch {}
    return { ids: new Set(), launch: 0 };
  }

  // The picture for a card that's opening: this theme's newest of today, else the other's, or null.
  of(t, now = Date.now()) {
    const today = this.pictures.filter((one) => one.file && dayOf(one.now) === dayOf(now)),
      theme = isDark(t) ? "dark" : "light";
    return today.find((one) => one.theme === theme) ?? today[0] ?? null;
  }
  // The small one's, the same way. Yesterday's houses never stand there, since a new day starts with an empty town: until today's is drawn it's
  // the last empty one, whatever its day.
  small(dark = this.wants?.dark, now = Date.now()) {
    const strips = this.pictures.filter((one) => one.strip),
      today = strips.some((one) => dayOf(one.now) === dayOf(now))
        ? strips.filter((one) => dayOf(one.now) === dayOf(now))
        : strips.filter((one) => !one.rows.length);
    return today.find((one) => one.theme === (dark ? "dark" : "light")) ?? today[0] ?? null;
  }
  // What it shows, for what lies over it, worked out once: its `floors`, its `hours`, and `strips`, one for each building with whether
  // anything in it was new. `launch` says how the rocket goes up.
  scene(picture) {
    if (!this.scenes.has(picture)) {
      const town = townOf(picture);
      this.scenes.set(picture, {
        floors: floorsOf(town),
        hours: hoursOf(town),
        strips: stripsOf(town, new Set(picture.fresh)),
        launch: launchOf(town),
        town,
      });
    }
    return this.scenes.get(picture);
  }
  // How its new windows come on in the card's `nth` opening: whether they're still dark, with how the rocket goes up when you haven't seen
  // that yet. Null when nothing was new. One with a launch has no rocket in its dark picture, so once that's been seen it's only shown.
  unlit(picture, nth, isUp, cx, now = Date.now()) {
    if (nth === this.nth || nth === null) return this.night;
    this.nth = nth;
    const seen = this.seen(now),
      its = launchIn(picture),
      isDrawn = Boolean(picture.before) && !isStill(),
      launch = isDrawn && picture.ready && its > seen.launch ? this.scene(picture).launch : null,
      isNew = isDrawn && !picture.ready && picture.fresh.some((id) => !seen.ids.has(id));
    this.night = launch || isNew ? { isDark: true, launch } : null;
    this.saw(now, picture, launch ? 0 : its);
    if (this.night)
      cx.timer.after(LIGHTS_MS, (cx) => {
        if (this.nth !== nth) return;
        this.night = { isDark: false, launch };
        this.redraw(cx);
        // A pointer that only passed over HQ's row leaves the launch for the next time.
        if (launch) cx.timer.after(LEFT_MS, () => this.nth === nth && isUp() && this.saw(now, picture, its));
      });
    return this.night;
  }
  // What comes down in the card's `nth` opening (town-wheels.js, `columnsOf`), for a few seconds: never over the words or past the card's round
  // corner. The long photo of the best day has none.
  falling(picture, nth, isUp, cx) {
    if (nth !== null && nth !== this.falls?.nth) {
      const { high, ground, most } = this.scene(picture).town,
        top = (left, right) =>
          left * BLOCK < SAYS.left + SAYS.wide
            ? high - (SAYS.top + SAYS.high) / BLOCK
            : high - (right < WIDE ? 0 : CORNER);
      const falls = (this.falls = {
        nth,
        halves: isStill() || most ? 0 : 2,
        all: columnsOf(picture.now, { nth, ground, top }),
      });
      if (falls.halves && falls.all.length)
        for (const [ms, halves] of FALLS_UNTIL)
          cx.timer.after(ms, (cx) => {
            falls.halves = halves;
            if (this.falls === falls && isUp()) this.redraw(cx);
          });
    }
    return this.falls ? halfOf(this.falls.all, this.falls.halves) : [];
  }
  saw(now, picture, launch) {
    const seen = this.seen(now),
      ids = [...new Set([...seen.ids, ...picture.rows.map(({ id }) => id)])];
    if (ids.length > seen.ids.size || launch > seen.launch)
      localStorage.setItem(SEEN, JSON.stringify({ day: dayOf(now), ids, launch: Math.max(seen.launch, launch) }));
  }
}
