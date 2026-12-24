// The meters at the sidebar's foot: a ring each for the Claude limit that's nearest its end, how busy this computer is, and how
// full its memory is. They're quiet until one runs high, and then it's amber. The numbers are in the card, with each limit and
// when it resets, the memory the system moved to disk, and the sessions that hold the most (heavy-sessions.js).
//
// The limits are read off the sessions' own labels, so they cost nothing. The rest is machine.mjs's, every EVERY_MS while the
// window can be seen and not at all while it can't. Every window shares one reading. What the sessions hold is read only as the card opens.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, exec, home, readTextFile, shared, terminals, window } from "herdr";
import { HeavySessions, OLD_MS, gigabytes } from "./heavy-sessions.js";
import { Easing, RING, meter } from "./meters.js";
import { warn } from "./tc.js";
import { figures } from "./shared/figures.js";
import { CELL } from "./shared/folded.js";
import { CARD_ROOM, HoverCards } from "./shared/hover-card.js";
import { RAIL_W, ROW, TEXT, lookOf } from "./shared/look.js";
import { DRIFT, isStill, lights } from "./shared/motion.js";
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
  { id: "limit", icon: "icons/claude.svg", name: "Claude", high: HIGH.limit },
  { id: "cpu", icon: "mods/tc-side/chip.svg", name: "CPU", high: HIGH.cpu },
  { id: "memory", icon: "mods/tc-side/memory.svg", name: "RAM", high: HIGH.memory },
];
const [LIMIT, CPU, MEMORY] = METERS;
// Between two of them, and around them all, as far from the highlight's ends as from its top.
const GAP = 6,
  PAD = (ROW - RING) / 2;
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
    try {
      this.kept = JSON.parse(localStorage.getItem(KEPT)) ?? [];
    } catch {
      this.kept = [];
    }
    if (persist && !checking()) {
      cx.timer.every(TICK_MS, (cx) => this.tick(cx));
      this.tick(cx);
    }
  }

  tick(cx, now = Date.now()) {
    if (!window()?.visible) return;
    const says = JSON.stringify(this.limits(now));
    if (says !== this.said) {
      if (this.said !== undefined) cx.notify();
      this.said = says;
    }
    if (now - this.asked < EVERY_MS && now >= this.asked) return;
    this.asked = now;
    cx.spawn((cx) => this.look(cx));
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
    const machine = it && { busy: it.busy, memory: it.memory },
      changed = JSON.stringify(machine) !== JSON.stringify(this.machine);
    this.machine = machine;
    if (changed) cx.notify();
  }

  async run(what, args, timeout) {
    const r = await exec("node", [`${appHome()}/mods/tc-side/machine.mjs`, what, ...args], { timeout }).catch((err) =>
      warn("node machine.mjs", err),
    );
    if (r?.code !== 0) {
      if (r) warn("node machine.mjs", r.stderr);
      return null;
    }
    try {
      return JSON.parse(r.stdout);
    } catch (err) {
      warn("node machine.mjs", err);
      return null;
    }
  }

  // ---- what it draws

  // Each meter with how much of it is used, null while that isn't known.
  meters(limits) {
    const { busy = null, memory = null } = this.machine ?? {},
      used = { limit: limits.length ? Math.max(...limits.map((one) => one.used)) : null, cpu: busy, memory };
    return METERS.filter(({ id }) => id !== "limit" || limits.length).map((one) => ({ ...one, used: used[one.id] }));
  }
  // How much of the row they take.
  wide() {
    const n = this.meters(this.limits()).length;
    return n * RING + (n - 1) * GAP + 2 * PAD;
  }

  // `narrow` is the folded sidebar, where there's a cell for one: the one furthest over where it runs high, else the first.
  draw(t, { narrow }) {
    const now = Date.now(),
      limits = this.limits(now),
      all = this.meters(limits),
      [most] = all.filter(({ used, high }) => used >= high).sort((a, b) => b.used - b.high - (a.used - a.high));
    if (this.cards.openingOf(ID) !== this.opened) {
      this.opened = this.cards.openingOf(ID);
      if (this.opened !== null) this.heavy.opened(t.motion?.cx, now);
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
    const drawn = (narrow ? el.relative().w(RAIL_W).h(CELL).justify_center() : el.h(ROW).px(PAD).gap(GAP)).children(
      (narrow ? [most ?? all[0]] : all).map((one) =>
        meter(t, one, one.used, this.easing.at(one.id, one.used, t.motion?.cx)),
      ),
    );
    return this.cards.card(
      ID,
      t,
      drawn,
      () => this.card(t, limits, now),
      narrow ? { beside: true } : { end: true, past: ABOVE },
    );
  }

  card(t, limits, now) {
    const { busy = null, memory = null } = this.machine ?? {},
      { held } = this.heavy,
      { swap = null, failed = false } = held ?? {};
    const machine = [
      busy !== null && bar(t, CPU, busy),
      memory !== null &&
        bar(
          t,
          MEMORY,
          memory,
          // Said from the start, so the card doesn't grow a line once it's known.
          swap
            ? `${gigabytes(swap.used)} of ${gigabytes(swap.total)} GB of swap used`
            : held
              ? failed
                ? "Couldn't measure swap"
                : "No swap in use"
              : "Measuring swap…",
        ),
    ].filter(Boolean);
    return v_flex()
      .gap(14)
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
      .child(
        v_flex()
          .gap(10)
          .child(title(t, "This computer"))
          .children(
            machine.length
              ? machine
              : [
                  div()
                    .text_color(t.dim)
                    .child(this.tried ? "Couldn't read CPU and RAM" : "Reading CPU and RAM…"),
                ],
          ),
      )
      .child(this.heavy.draw(t, now));
  }
}

// The same icon as in the row, so the card says what each ring is.
const named = (words, icon) =>
  h_flex()
    .gap(6)
    .items_center()
    .children(icon ? [svg(icon).size(12).flex_none()] : [])
    .child(words);
const title = (t, words, icon) => div().font_medium().text_color(t.muted).child(named(words, icon));
const resets = ({ resets, says = "" }, now) => (resets ? `Resets in ${until(resets, now)}` : says);
// Only a pace that won't last is worth a line: "On pace to run out 3:40pm".
function warns(one, now) {
  const time = one.resets && timeOf(one),
    out = time && paceOf({ used: one.used, ...time }, now)?.out;
  return out ? `On pace to run out ${whenSoon(out)}` : "";
}
// A name and its number, the bar, and a quiet line under it, with what's wrong at its end.
function bar(t, { id, name, icon, high }, used, says = "", warning = "", unit = "") {
  const over = used >= high;
  return v_flex()
    .id(`usage-bar-${id}`)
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
                .child(figures(`${used}%`, TEXT))
                .children(unit ? [unit] : []),
            ),
        ),
    )
    .child(
      div()
        .h(4)
        .w(CARD_ROOM)
        .rounded(2)
        .bg(lookOf(t).rule)
        .child(
          div()
            .h(4)
            .w(used > 0 ? Math.max(4, Math.round((CARD_ROOM * Math.min(used, 100)) / 100)) : 0)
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
