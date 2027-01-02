// The meters at the sidebar's foot: a ring each for the Claude limit that's nearest its end, how busy this computer is, and how
// full its memory is. They're quiet until one runs high, and then it's amber. Where the row has room each has its number, and with
// more room its name too (`fit`). There are two cards. The limit's has only the plan: each limit, when it resets and where it ends. CPU's and RAM's
// is the computer's: what it's doing (vitals.mjs), the sessions that hold the most memory (heavy-sessions.js), and the programs that ended ones left
// running (leftover-rows.js), and CPU and RAM are one thing to point at.
//
// What goes up and down by the second, CPU and the network, is a graph of the last minute on the card, and what fills up is a bar. Each
// number that changes has a place of its own, up against an edge or as wide as it gets, so only digits change (usage-past.js).
//
// Beside each part is which one it is, "Ryzen 7 7800X3D" (parts.mjs), and under CPU what's at work: your sessions as one, then the other
// programs by what they are (program-names.mjs).
//
// The limits are read off the sessions' own labels, so they cost nothing. The rings' other two are machine.mjs's, every EVERY_MS
// while the window can be seen and not at all while it can't. Every window shares one reading. All the rest is read only while the
// computer's card is up: the vitals again and again, and the two lists as it opens.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, home, readTextFile, window } from "herdr";
import { shared, terminals } from "./shared/one-read.js";
import { soon } from "./shared/lists.js";
import { roomOf } from "./disk-room.js";
import { HeavySessions, OLD_MS, gigabytes } from "./heavy-sessions.js";
import { LeftoverRows } from "./leftover-rows.js";
import { DIAL, Easing, RING, dial, meter } from "./meters.js";
import { warn } from "./warn.js";
import { addNote } from "./shared/add-note.js";
import { FULL as NEARLY_FULL } from "./shared/day-notes.js";
import { figureWidth, figures, figuresPx } from "./shared/figures.js";
import { BETWEEN, CELL, PEEK_MS, dialsFit, stacked } from "./shared/folded.js";
import { CARD_ROOM, HoverCards } from "./shared/hover-card.js";
import { distance, RAIL_W, ROW, TEXT, lookOf, mix, plainOf, ringColor, textStyle, typeSize } from "./shared/look.js";
import { duration } from "./shared/format.js";
import { drawnPx, textPx } from "./shared/lines.js";
import { DRIFT, isStill, lights } from "./shared/motion.js";
import { at as faint, boxes } from "./shared/shapes.js";
import { SLOW, Wait, bar as wordBar } from "./shared/skeleton.js";
import { foldedTall, sidebarWidth } from "./shared/sidebar.js";
import { limitBars } from "./shared/limit-bars.js";
import { BUDGET, NEARLY, SPENT, budgetLimit, budgetOf, limitsIn, spentOf } from "./shared/usage.js";
import { hqAccount } from "./shared/account.js";
import { takeOver } from "./shared/carry-on.js";
import { machineIs } from "./shared/stalls.js";
import { tell, told } from "./shared/tell.js";
import { tipOn } from "./shared/tip.js";
import { helper, helperOnPc, linux } from "./shared/where.js";
import { HALF_OF_IT, WHOLE, columns, holdsMost, remember, seated, speedOf } from "./usage-past.js";

// How often this computer is read, and how often it's checked whether that's due, so a window that comes back asks soon.
const EVERY_MS = 10_000,
  TICK_MS = 1000,
  READ_MS = 8000;
// Whether the processor is nearly full, told to what's only nice to look at, which then waits: from where, and how far it comes down first.
export const FULL = "tc.cpu.full";
const FULL_AT = 95,
  EASED = 88;
// From where each runs high.
const HIGH = { ...NEARLY_FULL, limit: NEARLY };
export const FILE = () => `${home().replace(/\\/g, "/")}/.local/state/herdr-machine.json`;
const KEPT = "limits",
  NOTED = "limits-noted"; // What Analytics was told of them last, by any window.
// Each part of the computer has a color, the same in its ring, its icon, its bar and its graph, near the ones Windows' Task Manager has for
// them. They're the terminal's, or two of those mixed, as a doc's kinds are: none is the amber of what's nearly full, the red of what needs
// you, or the blue of a link and of what's new.
// In the order they stand in. The limit's is there only for a plan that has one, and is no part of the computer.
export const METERS = [
  { id: "limit", icon: "mods/tc-docs/claude-12.svg", name: "Claude", high: HIGH.limit },
  { id: "cpu", icon: "mods/tc-side/chip.svg", name: "CPU", high: HIGH.cpu, color: ["ansi4", "ansi6", 0.4] },
  { id: "memory", icon: "mods/tc-side/memory.svg", name: "RAM", high: HIGH.memory, color: ["ansi4", "ansi5", 0.5] },
];
// The rest only the card has. A graphics card or a network at full use is only doing its job, so neither turns amber. A disk does by how
// much room is left (disk-room.js), and red once there's hardly any.
const GPU = { id: "gpu", icon: "mods/tc-side/gpu.svg", name: "GPU", high: Infinity, color: ["ansi6"] },
  DISK = { id: "disk", icon: "mods/tc-side/disk.svg", name: "Disk", high: Infinity, color: ["ansi2", "ansi6", 0.4] },
  DOWN = {
    id: "down",
    icon: "mods/tc-docs/arrow-down.svg",
    name: "Down",
    high: Infinity,
    color: ["ansi5"],
  },
  UP = { ...DOWN, id: "up", icon: "mods/tc-side/arrow-up.svg", name: "Up" };
// On the hills' ground it's as strong as it can be there (`onGround`).
export function colorOf(t, { color }) {
  if (!color) return t.muted;
  const [one, other, part] = color,
    own = other ? mix(t[one], t[other], part) : t[one];
  return ringColor(t, own);
}
// How many programs CPU has under it. How tall a graph is across the card and across half of it, and the least its top
// stands for on the network, in bytes a second: what's always going on there stays at its foot.
const PROGRAMS = 3, // Under the sessions' own line.
  NAMED = 3, // How many of the sessions' programs that line names.
  TALL_GRAPH = 40,
  LOW_GRAPH = 28,
  QUIET = 100_000;
// How long the vitals rest between two readings, which take over a second each, and how old one can be to still be shown.
const REST_MS = 1500,
  STALE_MS = 15_000,
  VITALS_MS = 12_000;
// The last reading is kept, so a card that opens again soon has its numbers at once, dimmed until the new ones are there. What
// programs, the network and the graphics card do changes with what's being done, so it's of use for a few minutes. A disk's room is for a day.
const LAST = "vitals-2", // One of before the sessions had a line of their own would leave that out.
  MINUTE = 60_000,
  LAST_MS = 5 * MINUTE,
  DISK_MS = 24 * 3_600_000;
// Which parts there are changes only with the computer open on a table, so that's asked again a day later, as the card opens.
const PARTS = "parts",
  PARTS_MS = 24 * 3_600_000,
  PARTS_LATE_MS = 20_000;
// As tall as the card gets: all of it, with three limits and a few leftover programs.
const TALL = 1000;
const [LIMIT, CPU, MEMORY] = METERS;
const ringOf = ({ id }) => `ring-${id}`;
// What you point at: the plan's ring, and CPU's and RAM's as one, with the room between them, since they open one card.
const PLAN = ringOf(LIMIT),
  COMPUTER = "ring-computer";
// Around a ring, as far from its highlight's ends as from its top.
const PAD = (ROW - RING) / 2;
// With numbers: from a ring to what's beside it, from a name to its number, from one meter to the next, and from the last number to
// the highlight's end. A number has the room two digits take and starts right after its name, so a third, at 100%, runs into the
// space after it and nothing moves. One digit stands where the second of two does, so the % holds still.
const BESIDE = 5,
  SPACE = 4,
  APART_BY = 16,
  END = 6, // Looks as wide as PAD does before a round ring, where 10 looked lopsided (Tommy, 12/29).
  GAP = APART_BY - PAD - END, // Between two highlights, so the rings stand that far apart.
  percentPx = () => figuresPx("88%", TEXT);
// The largest three digits that stay clear of a dial's ring.
const FULL_PX = 10;
const RINGS = 0,
  NUMBERS = 1,
  NAMES = 2;
// From the row's line to the meters, so their card stands clear of the line.
const ABOVE = 8,
  BESIDE_EDGE = 8; // And from the sidebar's own, inside which it stands.

// ---- what it knows

export class Usage {
  constructor(cx, persist) {
    this.cards = new HoverCards();
    this.openWait = this.cards.open; // Over the open sidebar. Folded it answers as soon as the rest of the strip.
    this.machine = null;
    this.read = 0;
    this.asked = 0;
    this.easing = new Easing();
    this.heavy = new HeavySessions(this.cards, COMPUTER, (...args) => this.run(...args));
    this.leftovers = new LeftoverRows(this.cards, COMPUTER, (what, args, timeout) =>
      this.run(what, args, timeout, "leftovers"),
    );
    this.vitals = null;
    this.watching = this.failed = this.late = false;
    this.rates = this.first = new Wait(); // For what takes two readings, and for what's in the quick one.
    this.waited = new Map();
    this.lacked = [];
    this.once = new Set();
    this.past = []; // The last minute's readings.
    this.units = {}; // What each speed was last said in.
    this.seats = { of: null, all: [], own: [] }; // Which program has which place, and by which reading.
    this.hog = null; // What was said to hold the most memory.
    try {
      this.last = JSON.parse(localStorage.getItem(LAST));
    } catch {
      this.last = null;
    }
    try {
      this.parts = JSON.parse(localStorage.getItem(PARTS)) ?? {};
    } catch {
      this.parts = {};
    }
    this.shows = RINGS;
    try {
      this.kept = {
        claude: JSON.parse(localStorage.getItem(KEPT)) ?? [],
        claude2: JSON.parse(localStorage.getItem(`${KEPT}-claude2`)) ?? [],
      };
    } catch {
      this.kept = { claude: [], claude2: [] };
    }
    if (persist && !checking()) {
      takeOver("meters", this, ["machine", "read", "tried", "vitals", "past"]);
      cx.timer.every(TICK_MS, (cx) => this.tick(cx));
      soon(cx, (cx) => this.tick(cx));
    }
  }

  tick(cx, now = Date.now()) {
    if (!window()?.visible) return;
    if (this.opened != null && this.isUp()) this.watch(cx); // It stops while the window can't be seen.
    this.tell(cx, now);
    this.leftovers.tick(cx, now);
    if (now - this.asked < EVERY_MS && now >= this.asked) return;
    this.asked = now;
    cx.spawn((cx) => this.look(cx));
  }

  // Whether the computer's card is up or about to be.
  isUp() {
    return this.cards.live(COMPUTER);
  }
  // As that card opens, once.
  opens(cx, now) {
    const { cards } = this,
      opening = cards.opening.id === COMPUTER ? cards.openingOf(COMPUTER) : null;
    if (opening === null || opening === this.opened) return;
    this.opened = opening;
    this.waits(cx, now);
    this.watch(cx);
    cx?.spawn((cx) => this.name(cx, now));
    this.heavy.opened(cx, now);
    this.leftovers.opened(cx, now);
  }

  // Draws the rings anew only when they'd say something else than they do.
  tell(cx, now = Date.now()) {
    if (this.said !== undefined && this.says(this.limits(now), now) !== this.said) cx.notify();
  }
  says(limits, now) {
    return JSON.stringify([limits, this.level(now), this.tried]);
  }

  limits(now = Date.now()) {
    const all = terminals(),
      account = hqAccount(all),
      { found, keep } = limitsIn(all, this.kept[account], now);
    if (keep) {
      this.kept[account] = found;
      localStorage.setItem(account === "claude" ? KEPT : `${KEPT}-claude2`, JSON.stringify(found));
    }
    // A plan with no limits has the budget you set, if you did.
    return found.length ? found : [budgetLimit(shared(BUDGET), shared(SPENT), now)].filter(Boolean);
  }

  // Each limit as it changes, for Analytics (day-notes.js).
  note(now = Date.now()) {
    const all = terminals(),
      account = hqAccount(all),
      key = account === "claude" ? NOTED : `${NOTED}-claude2`,
      found = limitsIn(all, this.kept[account], now).found.filter(({ resets }) => resets),
      said = JSON.stringify(found.map(({ id, used, resets }) => [id, used, resets]));
    if (!found.length || localStorage.getItem(key) === said) return;
    const before = new Set((JSON.parse(localStorage.getItem(key) ?? "[]") ?? []).map(String));
    localStorage.setItem(key, said);
    for (const { id, used, resets } of found)
      if (!before.has(String([id, used, resets])))
        addNote(
          "limits",
          {
            id: `${account === "claude" ? "" : "claude2-"}${id}-${resets}-${used}`,
            at: now,
            window: id,
            used,
            resets,
            account,
          },
          now,
        );
  }

  // Another window can have read it already, and then this one starts nothing.
  async look(cx) {
    this.note();
    let it = null;
    try {
      if (!linux()) it = JSON.parse(await readTextFile(FILE())); // That Linux's own file would only know of its share.
    } catch {
      /* Nobody has yet, or it's just being replaced. */
    }
    const age = Date.now() - (it?.at ?? 0);
    if (!it || age < 0 || age >= EVERY_MS - TICK_MS) it = await this.run("now", [String(EVERY_MS - TICK_MS)], READ_MS);
    this.tried = true;
    // One that failed says nothing new, so what's there stays for a while.
    if (!it && this.machine && Date.now() - this.read < OLD_MS) return;
    if (it && it.busy != null && it.at !== this.read)
      this.past = remember(this.past, { from: it.at - EVERY_MS, at: it.at, cpu: it.busy, rough: true }, Date.now());
    if (it) this.read = it.at;
    this.machine = it && { busy: it.busy, memory: it.memory };
    machineIs(it && { ...this.machine, at: it.at });
    tell(FULL, it?.busy >= (told(FULL) ? EASED : FULL_AT), { quiet: true });
    this.tell(cx);
  }

  // One reading after another for as long as the card is up. Each comes from a program of its own, so no draw waits for it, and
  // only one that changes a word or a bar draws anything.
  watch(cx) {
    if (!cx || this.watching) return;
    this.watching = true;
    const put = (it, cx, mute = this.mute) => {
      this.failed = !it;
      this.mute = mute;
      if (it) this.saw(it);
      if (JSON.stringify(this.shown(Date.now())) !== this.drew) cx.notify();
    };
    // What needs no list of the programs is there long before the rest, so it doesn't wait for that.
    if (!this.fresh(Date.now()))
      cx.spawn(async (cx) => {
        const it = await this.run("quick", [], VITALS_MS, "vitals");
        if (it && !this.fresh(Date.now())) put(it, cx);
      });
    cx.spawn(async (cx) => {
      try {
        for (let nth = 1; this.isUp() && window()?.visible; nth++) {
          const it = await this.run("now", [], VITALS_MS, "vitals");
          // The first in a while can't say how fast anything goes, so the next one comes right after it. One that still can't isn't going to.
          put(it, cx, Boolean(it) && !it.programs && nth > 1);
          if (it?.programs) this.keep(it);
          if (nth > 1 || !it || it.programs) await new Promise((resolve) => cx.timer.after(REST_MS, resolve));
        }
      } finally {
        this.watching = false;
      }
    });
  }

  // What's there stays until the new one is in, and so does a part that one didn't find.
  async name(cx, now) {
    if (this.naming || now - (this.parts.at ?? 0) < PARTS_MS) return;
    this.naming = true;
    const it = await this.run("now", [], PARTS_LATE_MS, "parts");
    this.naming = false;
    if (!it) return;
    this.parts = { ...this.parts, ...it, at: now };
    localStorage.setItem(PARTS, JSON.stringify(this.parts));
    cx.notify();
  }

  saw(it) {
    this.vitals = it;
    if (it.cpu == null && !it.network) return;
    const { at, from = at - REST_MS, cpu, network } = it;
    this.past = remember(this.past, { from: from ?? at - REST_MS, at, cpu, ...network }, Date.now());
    for (const way of network ? ["down", "up"] : []) this.units[way] = speedOf(network[way], this.units[way]).unit;
  }

  // What one reading lacks was there a moment ago, so its line is gone from the next opening only once two in a row lack it.
  keep(it) {
    const { last, lacked } = this,
      kept = ["gpu", "network", "disk"].filter((part) => !it[part] && last?.[part]);
    this.lacked = kept;
    this.last = {
      ...it,
      ...Object.fromEntries(kept.filter((part) => !lacked.includes(part)).map((part) => [part, last[part]])),
    };
    localStorage.setItem(LAST, JSON.stringify(this.last));
  }

  async run(what, args, timeout, script = "machine") {
    const name = `node ${script}.mjs`,
      start = what === "closer" ? helper : helperOnPc, // Whose numbers of processes are the sessions' own. All else is the whole PC's.
      r = await start(`tc-side/${script}.mjs`, [what, ...args], { timeout }).catch((err) => warn(name, err));
    if (r?.code !== 0) {
      if (r) warn(name, r.stderr);
      return null;
    }
    try {
      return JSON.parse(r.stdout);
    } catch (err) {
      warn(name, err);
      return null;
    }
  }

  // ---- what it draws

  // How full CPU and RAM are. The card's own reading is the newer one, so the rings go by it too while it's fresh.
  level(now) {
    const { machine } = this,
      it = this.fresh(now);
    return {
      busy: it?.cpu ?? machine?.busy ?? null,
      memory: it?.ram ? Math.round(percent(it.ram)) : (machine?.memory ?? null),
    };
  }
  fresh(now) {
    return this.vitals && now - this.vitals.at <= STALE_MS ? this.vitals : null;
  }
  // The last one there was, for what the new one doesn't have yet.
  older(now, most = LAST_MS) {
    return this.last && now >= this.last.at && now - this.last.at <= most ? this.last : null;
  }
  // As the card opens.
  waits(cx, now) {
    this.mute = this.late = false;
    this.once = new Set(); // The parts that could be read since it opened, or the last time.
    this.seats = { of: null, all: [], own: [] }; // It opens with the busiest first.
    this.hog = null;
    this.units = {};
    this.rates = new Wait();
    this.first = new Wait();
    this.waited = new Map(); // By part, the wait it was drawn under, so what comes fades in.
    if (!cx) return;
    this.rates.start(cx, () => this.shown(Date.now()).waits.rates);
    this.first.start(cx, () => this.shown(Date.now()).waits.first);
    if (!this.fresh(now) && this.older(now))
      cx.timer.after(SLOW, (cx) => {
        this.late = true;
        cx.notify();
      });
  }
  // Each meter with how much of it is used, null while that isn't known.
  meters(limits) {
    const { busy, memory } = this.level(Date.now()),
      used = { limit: limits.length ? Math.max(...limits.map((one) => one.used)) : null, cpu: busy, memory };
    return METERS.filter(({ id }) => id !== "limit" || limits.length).map((one) => ({ ...one, used: used[one.id] }));
  }
  // Says as much as fits: a name and a number each in `names` px, else the numbers in `numbers`, else the rings alone. All of them
  // say the same much, so they still compare. Returns how much of the row they take, and in `stands` where each ring and its words are in that.
  fit({ names, numbers }) {
    const all = this.meters(this.limits());
    this.shows = wide(all, NAMES) <= names ? NAMES : wide(all, NUMBERS) <= numbers ? NUMBERS : RINGS;
    return { wide: wide(all, this.shows), stands: standing(all, this.shows) };
  }

  // `narrow` is the folded sidebar, with a cell for each, its number inside. A short window has room for one: the one furthest over where
  // something runs high, else the first. That one has its icon inside, since with nothing beside it only the icon says which it is. They're one
  // thing to point at, whose card has both parts.
  draw(t, { narrow }) {
    this.cards.open = narrow ? PEEK_MS : this.openWait;
    const now = Date.now(),
      plain = plainOf(t), // For the cards, where these stand right on the hills' ground.
      limits = this.limits(now),
      all = this.meters(limits),
      [most] = all.filter(({ used, high }) => used >= high).sort((a, b) => b.used - b.high - (a.used - a.high));
    this.said = this.says(limits, now);
    this.opens(t.motion?.cx, now);
    const shows = narrow ? RINGS : this.shows,
      round = lookOf(t).corner;
    const ring = (one) =>
      // With the card up a ring is simply at its reading, as the bars are: each frame of a glide would draw the whole card anew. Folded it always
      // is, since nothing moves at the edge of your sight while you work in the page.
      meter(
        t,
        { ...one, color: colorOf(t, one) },
        one.used,
        narrow || this.cards.live(this.cards.on) ? one.used : this.easing.at(one.id, one.used, t.motion?.cx),
      );
    // No tooltip: the card is there first, and it names each.
    const fits = dialsFit(foldedTall());
    const cell = (one) =>
      v_flex()
        .w(RAIL_W)
        .h(CELL)
        .items_center()
        .justify_center()
        .child(fits ? dial(t, { ...one, color: colorOf(t, one) }, one.used, inDial(t, one, this.tried)) : ring(one));
    // What's pointed at and pressed as one, with the rings in it: `id`, and what its card has.
    const control = ([id, ones, inside]) => {
      const rings = ones.map((one) => {
          const el = narrow ? cell(one) : shows ? this.beside(t, one, ring(one), shows) : h_flex().child(ring(one));
          return id === COMPUTER ? el.id(ringOf(one)) : el;
        }),
        el = (
          narrow
            ? v_flex().h(stacked(ones.length)).gap(BETWEEN)
            : h_flex()
                .h(ROW)
                .pl(PAD)
                .pr(shows ? END : PAD)
                .gap(shows ? APART_BY : 2 * PAD)
        )
          .id(id)
          .flex_none()
          .items_center()
          .rounded(round)
          .cursor_pointer()
          .accessibility_label(
            ones.map(({ name, used }) => (used === null ? `${name} not known` : `${name} ${used}%`)).join(", "),
          )
          .map(lights(t, id, { on: this.cards.lit(id), radius: round }))
          .on_click((_e, cx) => this.cards.now(id, cx))
          .children(rings);
      return this.cards.card(id, plain, el, inside, {
        ...(id === COMPUTER && { tall: TALL }),
        ...(narrow
          ? { beside: true }
          : { amid: { left: BESIDE_EDGE, right: sidebarWidth() - BESIDE_EDGE }, past: ABOVE }),
      });
    };
    const plan = () => this.plan(plain, limits, now),
      computer = () => this.card(plain, now),
      both = () =>
        v_flex()
          .gap(distance.groups)
          .children([limits.length && plan(), computer()].filter(Boolean)),
      controls = (
        narrow
          ? [[COMPUTER, fits ? all : [most ?? all[0]], both]]
          : [
              [PLAN, all.filter(({ id }) => id === LIMIT.id), plan],
              [COMPUTER, all.filter(({ id }) => id !== LIMIT.id), computer],
            ]
      ).filter(([, ones]) => ones.length);
    return (
      narrow
        ? v_flex().w(RAIL_W).gap(BETWEEN)
        : h_flex()
            .h(ROW)
            .gap(shows ? GAP : 0)
    )
      .id("usage")
      .flex_none()
      .children(controls.map(control));
  }

  // A ring with its number, and its name where that shows. The number is there at once: only the ring glides to it.
  beside(t, one, ring, shows) {
    const { name } = one;
    return h_flex()
      .h(ROW)
      .items_center()
      .gap(BESIDE)
      .text_size(TEXT)
      .child(ring)
      .child(
        h_flex()
          .flex_none()
          .gap(SPACE)
          .children(shows === NAMES ? [div().flex_none().text_color(t.dim).child(name)] : [])
          .child(
            this.number(t, one, TEXT)
              .w(percentPx())
              .when(one.used !== null && one.used < 10, (el) => el.pl(Math.round(figureWidth(TEXT)))),
          ),
      );
  }
  number(t, { id, used, high }, px) {
    // The foot is always on screen. A still bar needs no timer or redraw while the computer is busy.
    if (used === null && !this.tried)
      return wordBar(plainOf(t) === t ? t : { selected: t.dim }, figuresPx("88%", px), px, WORDS)
        .id(`usage-${id}-bar`)
        .flex_none();
    return div()
      .flex_none()
      .text_size(px)
      .whitespace_nowrap()
      .when(used >= high, textStyle.label)
      .text_color(used === null ? t.dim : used >= high ? t.nearly_full_words : t.muted)
      .child(figures(used !== null ? `${used}%` : "–", px));
  }

  // The plan's: each limit, or the budget, and nothing of the computer.
  plan(t, limits, now) {
    const windows = limits.filter(({ says }) => !says), // What has words of its own is the budget.
      budget = budgetOf(shared(BUDGET)),
      bars = limitBars(t, CARD_ROOM, { windows, budget, spent: budget && spentOf(budget, shared(SPENT), now) }, now);
    return v_flex()
      .gap(distance.blocks)
      .child(title(t, windows.length ? "Claude limits" : "Claude budget"))
      .children(bars);
  }
  // The computer's.
  card(t, now) {
    const shown = this.shown(now);
    this.drew = JSON.stringify(shown);
    return v_flex()
      .gap(distance.groups)
      .child(
        v_flex()
          .gap(distance.blocks)
          .child(
            h_flex()
              .justify_between()
              .text_color(t.dim)
              .child("This computer")
              .children(
                shown.failed
                  ? ["Couldn't measure all of it"]
                  : this.late && shown.from
                    ? [`${duration(now - shown.from)} ago`]
                    : [],
              ),
          )
          .children(this.computer(t, shown)),
      )
      .child(this.heavy.draw(t, now))
      .child(this.leftovers.draw(t, now));
  }

  // The four that fill up, and what has no end to fill to, each as it's drawn: { used, says, old, on }. `says` is null while it isn't
  // known, and `on` is then what it waits for. `old` is for what the last reading said. What this computer couldn't say the last time isn't
  // there, and before any reading it's taken to be able to. The lines a card opened with stay, so nothing comes in or goes under the pointer.
  shown(now) {
    const it = this.fresh(now),
      whole = it?.programs ? it : null, // One that can say how fast, too.
      last = this.older(now),
      { busy, memory } = this.level(now),
      { held } = this.heavy;
    // `of` picks its part of a reading: the new one's, else the last one's, else what it waits `on`.
    const part = (name, on, fresh, old, of, words, used = (_it) => null) => {
      const could = Boolean(this.last && of(this.last)),
        now_ = fresh && of(fresh),
        it = now_ || (old && of(old));
      if (could || it) this.once.add(name);
      // The rings always have RAM, whatever the last reading lacked.
      if (name !== "ram" && !this.cards.asOpened(COMPUTER, `line-${name}`, !this.last || could)) return null;
      if (it) return { used: used(it), says: words(it), old: !now_, failed: Boolean(fresh && !now_) };
      if (fresh) return { used: null, says: NONE, failed: this.once.has(name) }; // Never could: then only this once.
      return this.failed || this.mute ? { used: null, says: NONE, failed: true } : { used: null, says: null, on };
    };
    // These two have their number from the rings' own reading.
    const ringed = (used, says) => ({
        ...says,
        used,
        old: false,
        ...(used === null && !this.tried && { on: "first" }),
      }),
      total = this.last?.ram?.total,
      ram = it ?? (total && memory !== null ? { ram: { used: (total * memory) / 100, total } } : null);
    const listed = it?.most ? it : null; // One with a list of the programs in it.
    const parts = {
      cpu: ringed(busy, { says: busy === null && this.tried ? NONE : null }),
      programs: part(
        "programs",
        "rates",
        whole,
        last,
        (r) => r.programs && r.own && r,
        (r) => this.places(r),
      ),
      most: part(
        "most",
        "rates",
        listed,
        last,
        (r) => r.most?.length && r.most,
        (all) => (this.hog = holdsMost(this.hog, all)),
      ),
      network: part(
        "network",
        "rates",
        whole,
        last,
        (r) => r.network,
        ({ down, up }) => ({ down: speedOf(down, this.units.down), up: speedOf(up, this.units.up) }),
      ),
      ram: ringed(
        memory,
        part(
          "ram",
          "first",
          ram,
          null,
          (r) => r.ram,
          // How much there is is in its name, once that's known.
          ({ used, total }) => ofAll({ used, total: this.parts.ram ? null : total }),
        ),
      ),
      swap: held ? { says: swapOf(held), old: this.heavy.isOld, failed: held.failed } : { says: null, on: "sessions" },
      gpu: part(
        "gpu",
        "first",
        it,
        last,
        (r) => r.gpu,
        (g) => (g.memory ? ofAll(g.memory) : ""),
        (g) => g.used,
      ),
      heat: part("heat", "first", it, last, heatOf, (says) => says),
      disk: part(
        "disk",
        "first",
        it,
        this.older(now, DISK_MS),
        (r) => r.disk,
        (d) => `${gigabytes(d.free)} GB`,
        filled,
      ),
      // Not counted yet, or not on this computer, is no line at all.
      ours:
        it && !it.disk?.ours
          ? null
          : part(
              "ours",
              "first",
              it,
              this.older(now, DISK_MS),
              (r) => r.disk?.ours && r.disk,
              (d) => d,
            ),
    };
    const all = Object.values(parts).filter(Boolean),
      waits = (on) => all.some((one) => one.on === on);
    const disk = (it ?? last)?.disk;
    return {
      ...parts,
      room: disk ? roomOf(disk.free) : null,
      graphs: this.graphs(now),
      names: this.parts,
      waits: { first: waits("first"), rates: waits("rates") },
      // With numbers of a moment ago it's too soon to say so.
      failed: all.some((one) => one.failed) || (this.mute && !whole) || (!it && this.failed),
      from: whole || !last || now - last.at < MINUTE ? null : last.at, // Sooner than that they're as good as new.
    };
  }
  // The last minute up to the newest reading, so nothing moves in between two. Each way of the network goes up to its own most, which is
  // said under it: on one scale a download hid all that an upload did.
  graphs(now) {
    const newest = (all) => Math.max(0, ...all.map(({ at }) => at)),
      own = newest(this.past.filter(({ rough }) => !rough)),
      last = now - own < STALE_MS ? own : newest(this.past), // The rings' reading in between would leave a hole in the other two.
      until = now - last < STALE_MS ? last : now,
      of = (what, n) => columns(this.past, what, n, until),
      [down, up] = [of("down", HALF_OF_IT), of("up", HALF_OF_IT)],
      tops = { down: Math.max(...down), up: Math.max(...up) },
      peak = (way, all) => (all.some((one) => one !== null) ? speedOf(tops[way], this.units[way]) : null);
    return { cpu: of("cpu", WHOLE), down, up, tops, peaks: { down: peak("down", down), up: peak("up", up) } };
  }
  // Worked out once for each reading, since each draw asks.
  places(it) {
    const { of, all, own } = this.seats;
    if (of !== it) this.seats = { of: it, all: seated(all, it.programs, PROGRAMS), own: seated(own, it.own.of, NAMED) };
    const shown = this.seats.all.reduce((sum, one) => sum + (one?.cpu ?? 0), it.own.cpu);
    return {
      own: it.own.cpu,
      ours: this.seats.own.filter(Boolean).map(({ name }) => name),
      all: this.seats.all,
      rest: Math.max(0, (it.cpu ?? shown) - shown),
    };
  }
  // CPU with its graph and who uses it, then the network's two, then what fills up, two by two.
  computer(t, { cpu, programs, network, ram, most, swap, gpu, heat, disk, ours, room, graphs, names, waits }) {
    const cx = t.motion?.cx,
      on = { first: this.first, rates: this.rates, sessions: this.heavy.wait };
    if (cx) for (const name of ["first", "rates"]) on[name].look(!waits[name], cx);
    // What waited long enough for a bar fades in, and everything else is simply there. `bars` draws those of more than one word.
    const over = (id, part, el, wide, end, bars = null) => {
      if (part.on) this.waited.set(id, on[part.on]);
      else if (this.waited.get(id)?.bars === null) this.waited.delete(id);
      const wait = this.waited.get(id);
      return wait
        ? wait.around(`usage-wait-${id}`, el, (come) =>
            bars
              ? bars(come)
              : h_flex()
                  .size_full()
                  .when(end, (e) => e.justify_end())
                  .child(
                    wordBar(
                      t,
                      come && part.says && part.says !== NONE ? drawnPx(plain(part.says), TEXT) : wide,
                      TEXT,
                      WORDS,
                    ),
                  ),
          )
        : el;
    };
    const number = (id, part) => (el) =>
      over(`${id}-number`, part.used === null ? part : { says: `${Math.round(part.used)}%` }, el, 28, true);
    const words = (id, part, wide, end, said = (says) => says) =>
      over(
        id,
        part,
        div()
          .min_w(part.says === null ? wide : 0)
          .child(figures(part.says === null || (!end && part.says === NONE) ? BLANK : said(part.says), TEXT)),
        wide,
        end,
      );
    // What fills up, each with its lines: a word at one edge and what changes at the other.
    const fills = [
      [
        MEMORY,
        ram,
        "In use",
        [...(most ? [this.most(t, most, over)] : []), pair("Swap", words("swap", swap, 76, true))],
      ],
      [GPU, gpu, "Memory", heat ? [this.heat(heat, over)] : []],
      [
        room ? { ...DISK, high: 0, over: LOW_LOOKS[room].bar(t), overWords: LOW_LOOKS[room].words(t) } : DISK,
        disk,
        "Free",
        !ours
          ? []
          : ours.says && ours.says !== NONE
            ? oursLines(ours.says).map(([word, says], i) => pair(word, words(`ours-${i}`, { ...ours, says }, 60, true)))
            : [pair("Agents' files", words("ours-0", ours, 60, true))],
      ],
    ].filter(([, part]) => part);
    const fill = ([one, part, label, more], whole) => {
      // One with a row to itself says it beside its name.
      const id = `${one.id}-says`,
        // Before the first look the graphics card's line is kept free, so its name pushes nothing down.
        name = names[one.id === "memory" ? "ram" : one.id] ?? (one === GPU && !names.at ? BLANK : null),
        // A long one has a line of its own under the bar, since what tells two of them apart is at its end.
        fits = !name || (name !== BLANK && textPx(name, TEXT) <= besideRoom(one, HALF));
      return bar(t, one, part.used, {
        old: part.old,
        missing: part.says === NONE,
        width: whole ? CARD_ROOM : HALF,
        number: number(one.id, part),
        ...(whole
          ? {
              beside: h_flex()
                .gap(APART_BY / 2)
                .children(
                  name ? [cutLine(t, `usage-name-${one.id}`, `${name},`, besideRoom(one, CARD_ROOM) - freePx())] : [],
                )
                // Little room is what the bar warns of, so its words are in that color too.
                .child(
                  div()
                    .text_color(one.overWords && !part.old ? one.overWords : t.dim)
                    .child(words(id, part, 92, false, (says) => `${says} ${label.toLowerCase()}`)),
                ),
              lines: more,
            }
          : {
              beside: fits ? name : null,
              lines: [
                ...(fits ? [] : [cutLine(t, `usage-name-${one.id}`, name, HALF)]),
                ...(part.says === "" ? [] : [pair(label, words(id, part, 76, true))]),
                ...more,
              ],
            }),
      });
    };
    const pairs = (fills) =>
      h_flex()
        .flex_wrap()
        .items_start()
        .gap_x(APART)
        .gap_y(distance.blocks)
        .children(fills.map((one, i) => fill(one, i === fills.length - 1 && i % 2 === 0)));
    return [
      v_flex()
        .gap(distance.near)
        .child(
          named(t, CPU, {
            beside: names.cpu,
            number: percentOf(t, CPU, cpu, number("cpu", cpu)),
          }),
        )
        .child(graph(t, CPU, graphs.cpu, { width: CARD_ROOM, tall: TALL_GRAPH, top: 100 }))
        .children(programs ? [this.programs(t, programs, over)] : []),
      ...(network
        ? [
            h_flex()
              .gap(APART)
              .children([DOWN, UP].map((one) => this.speed(t, one, network, graphs, over))),
          ]
        : []),
      pairs(fills),
    ];
  }
  // What's at work: your sessions with all they run, and then the other programs, each with a place it keeps. Quiet beside a name is its
  // file, as Task Manager has it, and beside the sessions the programs that is. The last line is what's left of the number over the graph, so they add up to it, and the
  // one that uses the most is brighter, since none may change its place for it.
  programs(t, part, over) {
    const { says, old } = part,
      known = Boolean(says) && says !== NONE,
      { own = 0, ours = [], all = [], rest = 0 } = known ? says : {},
      most = Math.max(own, ...all.map((one) => one?.cpu ?? 0)),
      none = known && !all.some(Boolean);
    const named = known ? ["Your sessions", ...all.map((one) => one?.name), "Everything else"] : [];
    // `quiets` are the most to the least it can say beside the name, of which it says the first that fits.
    const row = (id, name, quiets, cpu = null) => {
      const room = CARD_ROOM - NAME_GAP - figuresPx("100%", TEXT),
        quiet = quiets.find((one) => one && textPx(name, TEXT) + NAME_GAP + textPx(one, TEXT) <= room);
      return h_flex()
        .id(`usage-program-${id}`)
        .w(CARD_ROOM)
        .h(WORDS)
        .gap(NAME_GAP)
        .justify_between()
        .when(!old && cpu >= STANDS_OUT && cpu === most && id !== "rest", (el) => el.text_color(t.foreground))
        .child(
          h_flex()
            .min_w(0)
            .gap(NAME_GAP)
            .child(
              div()
                .min_w(0)
                .truncate()
                .child(name)
                .map(tipOn(t, `usage-program-${id}`, name, { cut: TEXT })),
            )
            .children(quiet ? [div().flex_none().text_color(t.dim).child(quiet)] : []),
        )
        .child(figures(cpu === null ? "" : `${cpu}%`, TEXT));
    };
    const rows = [
      row(
        "own",
        known ? "Your sessions" : says === NONE ? NONE : BLANK,
        ours.map((_, i) => ours.slice(0, ours.length - i).join(", ")),
        known ? own : null,
      ),
      ...Array.from({ length: PROGRAMS }, (_, i) => {
        const one = all[i];
        return one
          ? row(i, one.name, saysMore(one) ? [one.file] : [], one.cpu)
          : row(i, i === 0 && none ? "Nothing else over 1%" : BLANK, []);
      }),
      row("rest", known ? "Everything else" : BLANK, [], known ? rest : null),
    ];
    return over(
      "programs",
      part,
      v_flex()
        .children(rows)
        .text_color(old ? t.dim : t.muted),
      0,
      false,
      (come) =>
        v_flex().children(
          PROGRAM_BARS.map((wide, i) =>
            h_flex()
              .w(CARD_ROOM)
              .justify_between()
              .child(wordBar(t, come && named[i] ? drawnPx(named[i], TEXT) : wide, TEXT, WORDS))
              .child(wordBar(t, 22, TEXT, WORDS)),
          ),
        ),
    );
  }
  // The program that holds the most memory. The sessions have a list of their own further down, so they aren't in it.
  most(t, part, over) {
    const { says } = part,
      known = says && says !== NONE,
      size = known ? `${gigabytes(says.bytes)} GB` : "";
    return over(
      "most",
      { ...part, says: known ? says.name : says },
      known
        ? h_flex()
            .h(WORDS)
            .gap(NAME_GAP)
            .justify_between()
            // Brighter than the words around it, or it reads as one more kind of memory.
            .child(cutLine(t, "usage-most", says.name, HALF - NAME_GAP - figuresPx(size, TEXT)).text_color(t.muted))
            .child(figures(size, TEXT))
        : pair(says ?? BLANK, null),
      96,
    );
  }
  // One way of the network: how fast it goes, the last minute, and the most in it.
  speed(t, one, part, graphs, over) {
    const { id } = one,
      its = { ...part, says: part.says === NONE ? NONE : (part.says?.[id] ?? null) },
      peak = graphs.peaks[id],
      top = Math.max(QUIET, graphs.tops[id]);
    return v_flex()
      .id(`usage-${id}`)
      .w(HALF)
      .gap(distance.near)
      .child(
        named(t, one, {
          number: div()
            .id(`usage-${id}-number`)
            .map(textStyle.label)
            .text_color(part.old ? t.dim : t.foreground)
            .child(over(`${id}-number`, its, speedAt(t, its.says), 52, true)),
        }),
      )
      .child(graph(t, one, graphs[id], { width: HALF, tall: LOW_GRAPH, top }))
      .child(
        pair(
          "Peak in 1m",
          over(`${id}-peak`, peak === null && part.on ? part : { says: peak }, speedAt(t, peak), 52, true),
        ).text_color(t.dim),
      );
  }
  // Its heat goes on from its word and its power is at the other edge, so neither moves the other.
  heat(part, over) {
    const { says } = part;
    if (says === NONE) return pair("Heat", NONE);
    const [heat, watts] = says ?? [];
    return over(
      "heat",
      part,
      pair(
        h_flex()
          .gap(distance.near)
          .children(heat ? ["Heat", figures(heat, TEXT)] : [BLANK]),
        watts ? figures(watts, TEXT) : null,
      ),
      72,
    );
  }
}

const besideWide = ({ name }, shows) => BESIDE + (shows === NAMES ? textPx(name, TEXT) + SPACE : 0) + percentPx();
const wide = (all, shows) =>
  all.length * RING +
  (shows
    ? all.reduce((sum, one) => sum + besideWide(one, shows), 0) + (all.length - 1) * APART_BY + PAD + END
    : 2 * PAD * all.length); // Two of them are 2 * PAD apart, in one highlight or in two.
// Where each ring and the words beside it stand in that, in px from its start, for the ground they're on (hills-ground.js).
const standing = (all, shows) => {
  let x = PAD;
  return all.flatMap((one) => {
    const ring = { x, wide: RING, tall: RING, round: true },
      words = { x: x + RING + BESIDE, wide: besideWide(one, shows) - BESIDE, tall: WORDS_TALL };
    x += RING + (shows ? besideWide(one, shows) + APART_BY : 2 * PAD);
    return shows ? [ring, words] : [ring];
  });
};
const WORDS_TALL = 12; // From a letter's top to its foot, and a little.

const APART = 20,
  HALF = (CARD_ROOM - APART) / 2;
const NONE = "–", // What couldn't be measured. The heading says so, once for all of them.
  BLANK = "\u00a0", // Holds the line of what isn't known yet.
  WORDS = 20; // How tall a line of words is here.
// How long a program's name usually is, for the bar that stands for it.
const PROGRAM_BARS = [84, 112, 72, 96, 88];
// From how many percent the busiest one is worth noticing.
const STANDS_OUT = 10;
// Whether a program's file says anything its name doesn't: MsMpEng does, chrome and herdr-app don't.
const saysMore = ({ name, file }) =>
  Boolean(file) &&
  !name.toLowerCase().includes(file.toLowerCase()) &&
  !file.toLowerCase().startsWith(name.toLowerCase().split(" ")[0]);
const NAME_GAP = 8;
const percent = ({ used, total }) => (100 * used) / total;
const LOW_LOOKS = {
  low: { bar: (t) => t.nearly_full, words: (t) => t.nearly_full_words },
  full: { bar: (t) => t.error, words: (t) => t.error_words },
};
const filled = ({ free, total }) => Math.floor(percent({ used: total - free, total }));
const heatOf = ({ gpu }) => {
  const heat = (gpu?.heat ?? null) === null ? null : `${Math.round(gpu.heat)}°C`,
    watts = (gpu?.watts ?? null) === null ? null : `${Math.round(gpu.watts)} W`;
  return heat || watts ? [heat, watts] : null;
};
const swapOf = ({ swap, failed }) => (swap ? ofAll(swap) : failed ? NONE : "None in use");
const ofAll = ({ used, total }) => `${gigabytes(used)} ${total ? `of ${gigabytes(total)} ` : ""}GB`;
// All that a part says as one string, to know how wide it is.
const plain = (says) =>
  typeof says === "string" ? says : Array.isArray(says) ? says.filter(Boolean).join(" ") : `${says.n} ${says.unit}`;
// What changes is up against the right edge, so as it gets longer it only takes empty room.
const pair = (left, right) =>
  h_flex()
    .h(WORDS)
    .justify_between()
    .child(left)
    .children(right === null ? [] : [right]);
// A speed, with its unit quiet and up against the edge.
const speedAt = (t, says) =>
  h_flex()
    .flex_none()
    .gap(distance.near)
    .children(
      says === NONE || !says
        ? [says ?? BLANK]
        : [figures(says.n, TEXT), div().map(textStyle.detail).text_color(t.dim).child(says.unit)],
    );

// A column for each moment, up to `top`. Those from where it ran high are amber, as a full bar is, and only the newest is in its full color, or
// what's over by now would look like it's still so.
const BETWEEN_COLUMNS = 2,
  PAST = 0.72;
function graph(t, one, all, { width, tall, top }) {
  const color = colorOf(t, one),
    pitch = (width + BETWEEN_COLUMNS) / all.length,
    drawn = all.flatMap((value, i) => {
      const h = value === null ? 0 : Math.max(1, Math.round((tall * Math.min(value, top)) / top));
      return h ? [{ x: i * pitch, y: tall - h, w: pitch - BETWEEN_COLUMNS, h, r: Math.min(1.5, h / 2), value, i }] : [];
    }),
    colorAt = ({ value, i }) => {
      const its = value >= one.high ? t.nearly_full : color;
      return i === all.length - 1 ? its : faint(its, PAST);
    };
  return div()
    .id(`usage-graph-${one.id}`)
    .relative()
    .w(width)
    .h(tall + 1)
    .border_b_1()
    .border_color(lookOf(t).rule)
    .children([...Map.groupBy(drawn, colorAt)].map(([fill, its]) => boxes(its, fill)));
}

// What our own setup takes of the disk, and how that changed in a week once there is a week to compare with.
const oursLines = ({ ours, week }) => [
  ["Agents' files", `${gigabytes(ours)} GB`],
  ...((week ?? null) === null ? [] : [["Past week", `${week < 0 ? "−" : "+"}${gigabytes(Math.abs(week))} GB`]]),
];

// What a folded dial has inside, nothing until the first try to read it. Three digits are smaller, so 100 is clear of its ring.
export function inDial(t, { used, high }, tried) {
  return div()
    .relative()
    .map(textStyle.label)
    .line_height(`${DIAL}px`)
    .text_color(used === null ? t.dim : used >= high ? t.nearly_full_words : t.muted)
    .child(figures(used ?? (tried ? NONE : ""), used >= 100 ? FULL_PX : typeSize.small));
}

// What's left for which part it is, between its word and a full number, and what a disk's free room takes of that.
const freePx = () => APART_BY / 2 + figuresPx("8888 GB", TEXT) + textPx(" free", TEXT);
const besideRoom = ({ name }, width) => width - 12 - 6 - textPx(name, TEXT) - 8 - 6 - figuresPx("100%", TEXT);
const cutLine = (t, id, words, room) =>
  div()
    .id(id)
    .h(WORDS)
    .max_w(room)
    .min_w(0)
    .truncate()
    .child(words)
    .map(tipOn(t, id, words, { cut: TEXT }));
// A part's name with its icon, in its color, as in the row, so the card says what each ring is. Then what's quietly beside it, and its number.
const named = (t, one, { beside = null, number }) =>
  h_flex()
    .justify_between()
    .child(
      h_flex()
        .gap(distance.icon)
        .items_center()
        .children(one.icon ? [svg(one.icon).size(12).flex_none().text_color(colorOf(t, one))] : [])
        .child(one.name)
        .children(beside ? [div().ml(distance.set).text_color(t.dim).child(beside)] : []),
    )
    .child(number);
const title = (t, words) => div().text_color(t.dim).child(words);
const asItIs = (el) => el;
// How much of it is used. `around` goes around the number.
function percentOf(t, { id, high, overWords = t.nearly_full_words }, { used, old = false, says }, around = asItIs) {
  return div()
    .id(`usage-bar-${id}-number`)
    .map(textStyle.label)
    .text_color(!old && used >= high ? overWords : old ? t.dim : t.foreground)
    .child(
      around(
        h_flex()
          .gap(distance.near)
          .justify_end()
          .min_w(used === null ? 28 : 0)
          .child(figures(used !== null ? `${used}%` : says === NONE ? NONE : BLANK, TEXT)),
      ),
    );
}
// A name and its number, the bar, and quiet `lines` under it. `used` is null while it isn't known, `missing` when it can't be, and
// `old` when it's from the reading before. `number` goes around its number, and `beside` is next to its name.
function bar(
  t,
  one,
  used,
  { beside = null, lines = [], width = CARD_ROOM, old = false, missing = false, number = asItIs } = {},
) {
  const over = !old && used >= one.high;
  return v_flex()
    .id(`usage-bar-${one.id}`)
    .w(width)
    .gap(distance.near)
    .child(named(t, one, { beside, number: percentOf(t, one, { used, old, says: missing ? NONE : null }, number) }))
    .child(
      div()
        .h(4)
        .w(width)
        .rounded(2)
        .bg(lookOf(t).rule)
        .child(
          div()
            .h(4)
            .w(used > 0 ? Math.max(4, Math.round((width * Math.min(used, 100)) / 100)) : 0)
            .id(`usage-fill-${one.id}`)
            .rounded(2)
            .bg(over ? (one.over ?? t.nearly_full) : old ? t.dim : colorOf(t, one))
            .when(!isStill(), (el) => el.transition("width", DRIFT)),
        ),
    )
    .when(lines.length > 0, (el) => el.child(v_flex().text_color(t.dim).children(lines)));
}
