// The meters at the sidebar's foot: a ring each for the Claude limit that's nearest its end, how busy this computer is, and how
// full its memory is. They're quiet until one runs high, and then it's amber. Where the row has room each has its number, and with
// more room its name too (`fit`). The card has each limit and when it resets, what else this computer is doing (vitals.mjs), the
// sessions that hold the most memory (heavy-sessions.js), and the programs that ended ones left running (leftover-rows.js).
//
// The limits are read off the sessions' own labels, so they cost nothing. The rings' other two are machine.mjs's, every EVERY_MS
// while the window can be seen and not at all while it can't. Every window shares one reading. All the rest is read only while the
// card is up: the vitals again and again, and the two lists as it opens.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, exec, home, readTextFile, shared, window } from "herdr";
import { terminals } from "./shared/one-read.js";
import { soon } from "./shared/lists.js";
import { HeavySessions, OLD_MS, gigabytes } from "./heavy-sessions.js";
import { LeftoverRows } from "./leftover-rows.js";
import { Easing, RING, meter } from "./meters.js";
import { warn } from "./tc.js";
import { figures, figuresPx } from "./shared/figures.js";
import { BETWEEN, CELL, RING_CELL, ringsFit } from "./shared/folded.js";
import { CARD_ROOM, HoverCards } from "./shared/hover-card.js";
import { RAIL_W, ROW, TEXT, lookOf } from "./shared/look.js";
import { count } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import { DRIFT, isStill, lights } from "./shared/motion.js";
import { foldedTall } from "./shared/sidebar.js";
import { BUDGET, NEARLY, SPENT, budgetLimit, limitsIn, paceOf, timeOf, until, whenSoon } from "./shared/usage.js";

// How often this computer is read, and how often it's checked whether that's due, so a window that comes back asks soon.
const EVERY_MS = 10_000,
  TICK_MS = 1000,
  READ_MS = 8000;
// From where each runs high. HQ starts nothing over the first. The system still has room to work in under the second.
const HIGH = { cpu: 80, memory: 85, limit: NEARLY };
const FILE = () => `${home().replace(/\\/g, "/")}/.local/state/herdr-machine.json`;
const KEPT = "limits",
  ID = "usage";
// In the order they stand in. The limit's is there only for a plan that has one.
const METERS = [
  { id: "limit", icon: "mods/tc-docs/claude-12.svg", name: "Claude", high: HIGH.limit },
  { id: "cpu", icon: "mods/tc-side/chip.svg", name: "CPU", high: HIGH.cpu },
  { id: "memory", icon: "mods/tc-side/memory.svg", name: "RAM", high: HIGH.memory },
];
// Two more that only the card has. A graphics card at full use is only doing its job, so it never turns amber.
const GPU = { id: "gpu", icon: "mods/tc-side/gpu.svg", name: "GPU", high: Infinity },
  DISK = { id: "disk", icon: "mods/tc-side/disk.svg", name: "Disk", high: 90 };
// How long the vitals rest between two readings, which take over a second each, and how old one can be to still be shown.
const REST_MS = 1500,
  STALE_MS = 15_000,
  VITALS_MS = 12_000;
const HAS = "has-gpu";
// As tall as the card gets: all of it, with three limits and a few leftover programs.
const TALL = 900;
const [LIMIT, CPU, MEMORY] = METERS;
// Between two of them, and around them all, as far from the highlight's ends as from its top.
const GAP = 6,
  PAD = (ROW - RING) / 2;
// With numbers: from a ring to what's beside it, from a name to its number, from one meter to the next, and from the last number to
// the highlight's end. A number has the room two digits take and starts right after its name, so a third, at 100%, runs into the
// space after it and nothing moves.
const BESIDE = 5,
  SPACE = 4,
  APART_BY = 16,
  END = 10,
  NUMBER = figuresPx("88%", TEXT);
const RINGS = 0,
  NUMBERS = 1,
  NAMES = 2;
// Folded, a number is under its ring, smaller than a row's words, or 100% would fill the strip from edge to edge.
const UNDER = 11,
  UNDER_LINE = 13;
// From the row's line to the meters, so their card stands clear of the line.
const ABOVE = 8;

// ---- what it knows

export class Usage {
  constructor(cx, persist) {
    this.cards = new HoverCards();
    this.machine = null;
    this.read = 0;
    this.asked = 0;
    this.easing = new Easing();
    this.heavy = new HeavySessions(this.cards, ID, (...args) => this.run(...args));
    this.leftovers = new LeftoverRows(this.cards, ID, (what, args, timeout) =>
      this.run(what, args, timeout, "leftovers"),
    );
    this.vitals = null;
    this.watching = this.failed = false;
    this.shows = RINGS;
    try {
      this.kept = JSON.parse(localStorage.getItem(KEPT)) ?? [];
    } catch {
      this.kept = [];
    }
    if (persist && !checking()) {
      cx.timer.every(TICK_MS, (cx) => this.tick(cx));
      soon(cx, (cx) => this.tick(cx));
    }
  }

  tick(cx, now = Date.now()) {
    if (!window()?.visible) return;
    if (this.opened != null && this.cards.live(ID)) this.watch(cx); // It stops while the window can't be seen.
    this.tell(cx, now);
    this.leftovers.tick(cx, now);
    if (now - this.asked < EVERY_MS && now >= this.asked) return;
    this.asked = now;
    cx.spawn((cx) => this.look(cx));
  }

  // Draws the rings anew only when they'd say something else than they do.
  tell(cx, now = Date.now()) {
    if (this.said !== undefined && this.says(this.limits(now), now) !== this.said) cx.notify();
  }
  says(limits, now) {
    return JSON.stringify([limits, this.level(now), this.tried]);
  }

  limits(now = Date.now()) {
    const { found, keep } = limitsIn(terminals(), this.kept, now);
    if (keep) {
      this.kept = found;
      localStorage.setItem(KEPT, JSON.stringify(found));
    }
    // A plan with no limits has the budget you set, if you did.
    return found.length ? found : [budgetLimit(shared(BUDGET), shared(SPENT), now)].filter(Boolean);
  }

  // Another window can have read it already, and then this one starts nothing.
  async look(cx) {
    let it = null;
    try {
      it = JSON.parse(await readTextFile(FILE()));
    } catch {
      /* Nobody has yet, or it's just being replaced. */
    }
    const age = Date.now() - (it?.at ?? 0);
    if (!it || age < 0 || age >= EVERY_MS - TICK_MS) it = await this.run("now", [String(EVERY_MS - TICK_MS)], READ_MS);
    this.tried = true;
    // One that failed says nothing new, so what's there stays for a while.
    if (!it && this.machine && Date.now() - this.read < OLD_MS) return;
    if (it) this.read = it.at;
    this.machine = it && { busy: it.busy, memory: it.memory };
    this.tell(cx);
  }

  // One reading after another for as long as the card is up. Each comes from a program of its own, so no draw waits for it, and
  // only one that changes a word or a bar draws anything.
  watch(cx) {
    if (!cx || this.watching) return;
    this.watching = true;
    cx.spawn(async (cx) => {
      try {
        for (let first = true; this.cards.live(ID) && window()?.visible; first = false) {
          const it = await this.run("now", [], VITALS_MS, "vitals");
          const was = JSON.stringify(this.shown(Date.now()));
          this.failed = !it;
          if (it) {
            // The first in a while can't say how fast anything goes, so the next one comes right after it.
            this.vitals = it;
            localStorage.setItem(HAS, it.gpu ? "yes" : "no");
          }
          if (JSON.stringify(this.shown(Date.now())) !== was) cx.notify();
          if (!first || !it || it.programs) await new Promise((resolve) => cx.timer.after(REST_MS, resolve));
        }
      } finally {
        this.watching = false;
      }
    });
  }

  async run(what, args, timeout, script = "machine") {
    const name = `node ${script}.mjs`,
      r = await exec("node", [`${appHome()}/mods/tc-side/${script}.mjs`, what, ...args], { timeout }).catch((err) =>
        warn(name, err),
      );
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
  // Each meter with how much of it is used, null while that isn't known.
  meters(limits) {
    const { busy, memory } = this.level(Date.now()),
      used = { limit: limits.length ? Math.max(...limits.map((one) => one.used)) : null, cpu: busy, memory };
    return METERS.filter(({ id }) => id !== "limit" || limits.length).map((one) => ({ ...one, used: used[one.id] }));
  }
  // Says as much as fits: a name and a number each in `names` px, else the numbers in `numbers`, else the rings alone. All of them
  // say the same much, so they still compare. Returns how much of the row they take.
  fit({ names, numbers }) {
    const all = this.meters(this.limits());
    this.shows = wide(all, NAMES) <= names ? NAMES : wide(all, NUMBERS) <= numbers ? NUMBERS : RINGS;
    return wide(all, this.shows);
  }

  // `narrow` is the folded sidebar, where they're one under the other, each with its number. In a
  // short window there's a cell for one: the one furthest over where it runs high, else the first.
  draw(t, { narrow }) {
    const now = Date.now(),
      limits = this.limits(now),
      all = this.meters(limits),
      [most] = all.filter(({ used, high }) => used >= high).sort((a, b) => b.used - b.high - (a.used - a.high));
    this.said = this.says(limits, now);
    if (this.cards.openingOf(ID) !== this.opened) {
      this.opened = this.cards.openingOf(ID);
      if (this.opened !== null) {
        this.watch(t.motion?.cx);
        this.heavy.opened(t.motion?.cx, now);
        this.leftovers.opened(t.motion?.cx, now);
      }
    }
    const el = h_flex()
      .id(ID)
      .flex_none()
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .accessibility_label(
        all.map(({ name, used }) => (used === null ? `${name} not known` : `${name} ${used}%`)).join(", "),
      )
      .map(lights(t, ID, { on: this.cards.live(ID) }))
      .on_click((_e, cx) => this.cards.now(ID, cx));
    const shows = narrow ? RINGS : this.shows;
    const ring = (one) =>
      // With the card up a ring is simply at its reading, as the bars are: each frame of a glide would draw the whole card anew.
      meter(t, one, one.used, this.cards.live(ID) ? one.used : this.easing.at(one.id, one.used, t.motion?.cx));
    const fits = ringsFit(foldedTall());
    // No tooltip: the card is there first, and it names each.
    const cell = (one) =>
      v_flex()
        .id(`ring-${one.id}`)
        .w(RAIL_W)
        .h(fits ? RING_CELL : CELL)
        .items_center()
        .justify_center()
        .gap(1)
        .child(ring(one))
        .children(fits ? [this.number(t, one, UNDER).h(UNDER_LINE).line_height(`${UNDER_LINE}px`)] : []);
    const drawn = (
      narrow
        ? el.relative().w(RAIL_W).flex_col().gap(BETWEEN)
        : shows
          ? el.h(ROW).pl(PAD).pr(END).gap(APART_BY)
          : el.h(ROW).px(PAD).gap(GAP)
    ).children(
      (narrow && !fits ? [most ?? all[0]] : all).map((one) =>
        narrow ? cell(one) : shows ? this.beside(t, one, ring(one), shows) : ring(one),
      ),
    );
    return this.cards.card(ID, t, drawn, () => this.card(t, limits, now), {
      tall: TALL,
      ...(narrow ? { beside: true } : { end: true, past: ABOVE }),
    });
  }

  // A ring with its number, and its name where that shows. The number is there at once: only the ring glides to it.
  beside(t, one, ring, shows) {
    const { id, name } = one;
    return h_flex()
      .id(`says-${id}`)
      .flex_none()
      .items_center()
      .gap(BESIDE)
      .text_size(TEXT)
      .child(ring)
      .child(
        h_flex()
          .flex_none()
          .gap(SPACE)
          .children(shows === NAMES ? [div().flex_none().text_color(t.dim).child(name)] : [])
          .child(this.number(t, one, TEXT).w(NUMBER)),
      );
  }
  number(t, { used, high }, px) {
    return (
      div()
        .flex_none()
        .text_size(px)
        .whitespace_nowrap()
        .when(used >= high, (el) => el.font_medium())
        .text_color(used === null ? t.dim : used >= high ? t.nearly_full_words : t.muted)
        // Until the first try is back there's nothing to say yet.
        .child(figures(used !== null ? `${used}%` : this.tried ? "–" : "", px))
    );
  }

  card(t, limits, now) {
    return v_flex()
      .gap(20)
      .when(limits.length > 0, (el) =>
        el.child(
          v_flex()
            .gap(10)
            .child(title(t, limits[0].says ? "Claude budget" : "Claude limits", LIMIT.icon))
            .children(
              limits.map((one) =>
                bar(t, { ...one, high: NEARLY }, one.used, resets(one, now), warns(one, now), "used"),
              ),
            ),
        ),
      )
      .child(v_flex().gap(10).child(title(t, "This computer")).children(this.computer(t, now)))
      .child(this.heavy.draw(t, now))
      .child(this.leftovers.draw(t, now));
  }

  // The four that fill up, and what has no end to fill to, each as it's drawn. What isn't known yet has its room, and what this
  // computer can't say has none. Null with nothing at all to say.
  shown(now) {
    const it = this.fresh(now),
      waits = !it && !this.failed,
      { busy, memory } = this.level(now),
      { gpu = null, disk = null } = it ?? {};
    if (busy === null && memory === null && !it) return null;
    const tiles = [
      busy !== null && [CPU, busy, it?.count ? count(it.count, "process", "processes") : WAITS],
      memory !== null && [MEMORY, memory, it?.ram ? ofAll(it.ram) : WAITS],
      gpu
        ? [GPU, gpu.used, gpu.memory ? `${ofAll(gpu.memory)} memory` : ""]
        : waits && localStorage.getItem(HAS) === "yes" && [GPU, null, WAITS],
      disk
        ? [
            DISK,
            Math.floor(percent({ used: disk.total - disk.free, total: disk.total })),
            `${gigabytes(disk.free)} GB free`,
          ]
        : waits && [DISK, null, WAITS],
    ].filter(Boolean);
    const { held } = this.heavy,
      swap = held?.swap;
    // The room each has for what it says, past its name.
    const room = (name) => CARD_ROOM - figuresPx(name, TEXT) - 12;
    const facts = [
      it?.programs
        ? ["Most CPU", topOf(it.programs, room("Most CPU"))]
        : (waits || (it && !it.programs)) && ["Most CPU", WAITS],
      gpu
        ? (gpu.heat ?? gpu.watts) !== null && [
            "GPU heat and power",
            [gpu.heat !== null && `${Math.round(gpu.heat)}°C`, gpu.watts !== null && `${Math.round(gpu.watts)} W`]
              .filter(Boolean)
              .join("  "),
          ]
        : waits && localStorage.getItem(HAS) === "yes" && ["GPU heat and power", WAITS],
      it?.network
        ? ["Network", `↓ ${speed(it.network.down)}  ↑ ${speed(it.network.up)}`]
        : (waits || (it && !it.programs)) && ["Network", WAITS],
      [
        "Swap",
        swap
          ? `${gigabytes(swap.used)} of ${gigabytes(swap.total)} GB`
          : held
            ? held.failed
              ? "Couldn't measure it"
              : "None in use"
            : WAITS,
      ],
    ].filter(Boolean);
    return { tiles, facts };
  }
  // The bars two by two, and the rest under them.
  computer(t, now) {
    const shown = this.shown(now);
    if (!shown)
      return [
        div()
          .text_color(t.dim)
          .child(this.tried ? "Couldn't read CPU and RAM" : "Reading CPU and RAM…"),
      ];
    const { tiles, facts } = shown;
    return [
      h_flex()
        .flex_wrap()
        .gap_x(APART)
        .gap_y(12)
        .children(
          tiles.map(([one, used, says], i) =>
            bar(t, one, used, says, "", "", i === tiles.length - 1 && i % 2 === 0 ? CARD_ROOM : HALF),
          ),
        ),
      v_flex().children(facts.map(([name, says]) => fact(t, name, says))),
    ];
  }
}

const besideWide = ({ name }, shows) => BESIDE + (shows === NAMES ? textPx(name, TEXT) + SPACE : 0) + NUMBER;
const wide = (all, shows) =>
  all.length * RING +
  (shows
    ? all.reduce((sum, one) => sum + besideWide(one, shows), 0) + (all.length - 1) * APART_BY + PAD + END
    : (all.length - 1) * GAP + 2 * PAD);

const APART = 20,
  HALF = (CARD_ROOM - APART) / 2;
const WAITS = "…";
const percent = ({ used, total }) => (100 * used) / total;
const ofAll = ({ used, total }) => `${gigabytes(used)}${total ? ` of ${gigabytes(total)}` : ""} GB`;
const speed = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB/s` : `${Math.round(bytes / 1000)} KB/s`);
// As many of the busiest as fit on the line, whole, and the first of them cut short before its number is.
function topOf(programs, room) {
  if (!programs.length) return "Nothing over 1%";
  let says = "",
    [{ name: first, cpu: most }] = programs;
  while (first.length > 1 && figuresPx(`${first} ${most}%`, TEXT) > room)
    first = `${first.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
  for (const { name, cpu } of [{ name: first, cpu: most }, ...programs.slice(1)]) {
    const more = `${says}${says && "  "}${name} ${cpu}%`;
    if (says && figuresPx(more, TEXT) > room) break;
    says = more;
  }
  return says;
}
const fact = (t, name, says) =>
  h_flex()
    .h(20)
    .gap(12)
    .justify_between()
    .child(div().flex_none().text_color(t.dim).child(name))
    .child(
      div()
        .min_w(0)
        .truncate()
        .when(says === WAITS, (el) => el.text_color(t.dim))
        .child(figures(says, TEXT)),
    );

// The same icon as in the row, so the card says what each ring is.
const named = (words, icon) =>
  h_flex()
    .gap(6)
    .items_center()
    .children(icon ? [svg(icon).size(12).flex_none()] : [])
    .child(words);
const title = (t, words, icon) => div().text_color(t.dim).child(named(words, icon));
const resets = ({ resets, says = "" }, now) => (resets ? `Resets in ${until(resets, now)}` : says);
// Only a pace that won't last is worth a line: "On pace to run out 3:40pm".
function warns(one, now) {
  const time = one.resets && timeOf(one),
    out = time && paceOf({ used: one.used, ...time }, now)?.out;
  return out ? `On pace to run out ${whenSoon(out)}` : "";
}
// A name and its number, the bar, and a quiet line under it, with what's wrong at its end. `used` is null while it isn't known.
function bar(t, { id, name, icon, high }, used, says = "", warning = "", unit = "", width = CARD_ROOM) {
  const over = used >= high;
  return v_flex()
    .id(`usage-bar-${id}`)
    .w(width)
    .gap(5)
    .child(
      h_flex()
        .justify_between()
        .child(named(name, icon))
        .child(
          div()
            .font_medium()
            .text_color(over ? t.nearly_full_words : t.foreground)
            .child(
              h_flex()
                .gap(4)
                .child(figures(used === null ? "" : `${used}%`, TEXT))
                .children(unit ? [unit] : []),
            ),
        ),
    )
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
            .id(`usage-fill-${id}`)
            .rounded(2)
            .bg(over ? t.nearly_full : t.muted)
            .when(!isStill(), (el) => el.transition("width", DRIFT)),
        ),
    )
    .when(Boolean(says || warning), (el) =>
      el.child(
        h_flex()
          .justify_between()
          .gap(8)
          .text_color(t.dim)
          .child(says)
          .when(Boolean(warning), (e) => e.child(div().text_color(t.nearly_full_words).child(warning))),
      ),
    );
}
