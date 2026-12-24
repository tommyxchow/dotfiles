// The start of the sidebar's foot: a ring that fills with the Claude limit that's nearest its end, and how busy this computer
// and its memory are. The numbers are quiet until one runs high, and where there's no room for them only one that does has its
// words, or else a dot on the ring. A card says the rest: each limit and when it resets, the memory the system moved to disk, and the sessions that hold
// the most memory, each with a way to it and one to close it, since an old one is what you'd close to get room back.
//
// The limits are read off the sessions' own labels, so they cost nothing. The rest is machine.mjs's, every EVERY_MS while the
// window can be seen and not at all while it can't. Every window shares one reading. What the sessions hold is read only as the card opens.

import { div, svg, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, exec, hc, home, readTextFile, shared, terminals, window } from "herdr";
import { LINE_PX, goTo, line, nameOf } from "./parts.js";
import { warn } from "./tc.js";
import { appIcon } from "./shared/app-icon.js";
import { iconButton } from "./shared/buttons.js";
import { closeSession } from "./shared/close-tab.js";
import { figures, figuresPx } from "./shared/figures.js";
import { CELL } from "./shared/folded.js";
import { duration } from "./shared/format.js";
import { CARD_ROOM, HoverCards } from "./shared/hover-card.js";
import { textPx } from "./shared/lines.js";
import { ICON, RAIL_W, ROW, TEXT, lookOf } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { at } from "./shared/shapes.js";
import { BUDGET, NEARLY, SPENT, budgetLimit, limitsIn, paceOf, timeOf, until, whenSoon } from "./shared/usage.js";

// How often this computer is read, and how often it's checked whether that's due, so a window that comes back asks soon.
const EVERY_MS = 10_000,
  TICK_MS = 1000,
  READ_MS = 8000,
  CLOSER_MS = 20_000,
  OLD_MS = 60_000;
// From where each runs high. HQ starts nothing over the first. The system still has room to work in under the second.
const HIGH = { cpu: 80, memory: 85, limit: NEARLY };
const FILE = () => `${home().replace(/\\/g, "/")}/.local/state/herdr-machine.json`;
const KEPT = "limits",
  ID = "usage";
// The sessions the card lists: enough to find an old one, few enough to take in at once.
const MOST = 5;
const CLOSE = "mods/workspace-chrome/x.svg";

const GB = 2 ** 30;
export const gigabytes = (bytes) => {
  const n = bytes / GB;
  return n >= 10 ? String(Math.round(n)) : n.toFixed(1);
};
const sized = (bytes) => (bytes >= GB / 10 ? `${gigabytes(bytes)} GB` : `${Math.round(bytes / 2 ** 20)} MB`);

// What a session that isn't at rest is doing, since closing one of those ends work.
const STANDS = { working: "working", blocked: "needs you", error: "needs you" };

// ---- the ring

const RING = 16,
  THICK = 2.5;
// From the top, clockwise. An arc can't end where it starts, so a whole one is two halves.
const paths = new Map();
export function arc(size, thick, part) {
  const key = `${size} ${thick} ${part}`,
    r = (size - thick) / 2,
    c = size / 2;
  if (!paths.has(key)) {
    const at = (turn) => [c + r * Math.sin(turn * 2 * Math.PI), c - r * Math.cos(turn * 2 * Math.PI)],
      path = PathBuilder.stroke(thick).move_to(...at(0));
    paths.set(
      key,
      (part >= 1
        ? path.arc_to(r, r, 0, false, true, ...at(0.5)).arc_to(r, r, 0, false, true, ...at(0))
        : path.arc_to(r, r, 0, part > 0.5, true, ...at(part))
      ).build(),
    );
  }
  return paths.get(key);
}
// Any use at all shows, and only a limit that's used up closes the ring.
export const partOf = (used) => (used <= 0 ? 0 : used >= 100 ? 1 : Math.min(0.97, Math.max(0.04, used / 100)));
function ring(t, used) {
  const whole = div().relative().size(RING).flex_none(),
    drawn = (part, color) =>
      globalThis.window
        .paint_path(arc(RING, THICK, part), color)
        .absolute()
        .inset_0(),
    part = partOf(used);
  return whole
    .child(drawn(1, at(t.muted, 0.3)))
    .when(part > 0, (el) => el.child(drawn(part, used >= NEARLY ? t.nearly_full : t.muted)));
}

// ---- what it knows

export class Usage {
  constructor(cx, persist) {
    this.cards = new HoverCards();
    this.machine = null;
    this.read = 0;
    this.held = null;
    this.pids = new Map();
    this.asked = 0;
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

  // The sessions on this computer. A terminal with no agent in it is one too, since a server left running holds the most of all.
  sessions() {
    return terminals().filter((k) => k.state === "live" && !k.address.includes("/"));
  }

  // What each session holds, for the card. A session keeps its number for as long as it runs.
  async measure(cx) {
    const all = this.sessions(),
      here = new Set(all.map((k) => k.address));
    for (const address of this.pids.keys()) if (!here.has(address)) this.pids.delete(address);
    await Promise.all(
      all
        .filter((k) => !this.pids.has(k.address))
        .map(async (k) => {
          try {
            const { pid } = JSON.parse((await hc(["get", k.address, "--json"])).stdout);
            if (Number.isInteger(pid)) this.pids.set(k.address, pid);
          } catch {
            /* It ended meanwhile. */
          }
        }),
    );
    const it = await this.run("closer", [...this.pids.values()].map(String), CLOSER_MS);
    this.held = {
      at: Date.now(),
      swap: it?.swap ?? null,
      failed: !it,
      by: [...this.pids]
        .flatMap(([address, pid]) => (it?.by[pid] ? [{ address, bytes: it.by[pid] }] : []))
        .sort((a, b) => b.bytes - a.bytes),
    };
    cx.notify();
  }

  // ---- what it draws

  // What can stand beside the ring, as [id, its name, percent]. The ring's own number is first and needs no name.
  numbers(used) {
    const { busy = null, memory = null } = this.machine ?? {};
    return [
      ["limit", "", used],
      ["cpu", "CPU", busy],
      ["memory", "RAM", memory],
    ].filter(([, , value]) => value !== null);
  }
  // Those that fit in `room` px: all, or only what runs high, or the one of those that's furthest over.
  words(all, room) {
    const high = all.filter(isHigh),
      over = ([id, , value]) => value - HIGH[id],
      most = high.toSorted((a, b) => over(b) - over(a)).slice(0, 1);
    return [all, high, most].find((list) => list.reduce((sum, one) => sum + wordPx(one), 0) <= room) ?? [];
  }

  // `room` is what the row has for it, and `narrow` the folded sidebar, where it's a cell. A dot says that something runs high which
  // has no words there.
  draw(t, { narrow, room = 0 }) {
    const now = Date.now(),
      limits = this.limits(now),
      used = limits.length ? Math.max(...limits.map((one) => one.used)) : null,
      all = this.numbers(used),
      words = narrow ? [] : this.words(all, room - RING - 2 * PAD);
    if (this.cards.openingOf(ID) !== this.opened) {
      this.opened = this.cards.openingOf(ID);
      // The card keeps the rows it opened with, so ones from a while ago would stand there as if they were now's.
      if (this.held && now - this.held.at > OLD_MS) this.held = null;
      if (this.opened !== null && t.motion?.cx) t.motion.cx.spawn((cx) => this.measure(cx));
    }
    const face =
      used === null ? svg("mods/tc-side/gauge.svg").size(RING).flex_none().text_color(t.muted) : ring(t, used);
    // The ring says its own by its color.
    const unsaid = all.some((one) => one[0] !== "limit" && isHigh(one) && !words.includes(one));
    const marked = div()
      .relative()
      .flex_none()
      .child(face)
      .when(unsaid, (e) =>
        e.child(div().id("usage-dot").absolute().top(-4).right(-4).size(5).rounded_full().bg(t.nearly_full)),
      );
    const el = h_flex()
      .id(ID)
      .flex_none()
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, ID, { on: this.cards.live(ID) }))
      .on_click((_e, cx) => this.cards.now(ID, cx));
    const drawn = narrow
      ? el.relative().w(RAIL_W).h(CELL).justify_center().child(marked)
      : el
          .h(ROW)
          .px(PAD)
          .text_size(TEXT)
          .child(marked)
          .children(
            words.map((one, i) =>
              h_flex()
                .id(`usage-${one[0]}`)
                .flex_none()
                .ml(before(one))
                .gap(NEAR)
                .text_color(isHigh(one) ? t.nearly_full_words : t.dim)
                .when(Boolean(one[1]), (el) => el.child(one[1]))
                .child(
                  div()
                    .min_w(i < words.length - 1 ? SLOT : 0)
                    .child(figures(`${one[2]}%`, TEXT)),
                ),
            ),
          );
    return this.cards.card(ID, t, drawn, () => this.card(t, limits, now), { beside: narrow });
  }

  card(t, limits, now) {
    const { busy = null, memory = null } = this.machine ?? {},
      { swap = null, failed = false } = this.held ?? {};
    const machine = [
      busy !== null && bar(t, "cpu", "CPU", busy, HIGH.cpu),
      memory !== null &&
        bar(
          t,
          "memory",
          "RAM",
          memory,
          HIGH.memory,
          // Said from the start, so the card doesn't grow a line once it's known.
          swap
            ? `${gigabytes(swap.used)} of ${gigabytes(swap.total)} GB of swap used`
            : this.held
              ? failed
                ? "Couldn't measure swap"
                : "No swap in use"
              : "Measuring swap…",
        ),
    ].filter(Boolean);
    return v_flex()
      .gap(16)
      .when(limits.length > 0, (el) =>
        el.child(
          v_flex()
            .gap(10)
            .child(title(t, limits[0].says ? "Claude budget" : "Claude limits"))
            .children(
              limits.map((one) =>
                bar(t, one.id, one.name, one.used, NEARLY, resets(one, now), warns(one, now), "used"),
              ),
            ),
        ),
      )
      .when(machine.length > 0, (el) => el.child(v_flex().gap(10).child(title(t, "This computer")).children(machine)))
      .child(this.list(t, now));
  }

  // As long as it will be from the start, so nothing moves once the sessions have been measured.
  list(t, now) {
    const { held } = this,
      live = new Map(this.sessions().map((k) => [k.address, k])),
      rows = this.cards
        .asOpened(ID, held ? "rows" : "none", (held?.by ?? []).slice(0, MOST))
        .filter(({ address }) => live.has(address)),
      waits = Math.min(MOST, live.size),
      none = !live.size
        ? "No sessions on this computer"
        : held
          ? "Couldn't measure the sessions"
          : "Measuring each session…";
    return v_flex()
      .child(title(t, "Using the most RAM").mb(4))
      .child(
        v_flex()
          .mx(-8)
          .min_h((held ? rows.length || 1 : Math.max(1, waits)) * ROW)
          .children(
            rows.length
              ? rows.map(({ address, bytes }) => this.row(t, live.get(address), bytes, now))
              : [h_flex().h(ROW).px(8).items_center().text_color(t.dim).child(none)],
          ),
      );
  }

  row(t, k, bytes, now) {
    const id = `usage-${k.address}`,
      stands =
        STANDS[k.status] ??
        (["idle", "done"].includes(k.status) && k.status_ms ? `idle ${duration(now - k.status_ms)}` : "");
    return h_flex()
      .id(id)
      .h(ROW)
      .pl(8)
      .pr(2)
      .gap(8)
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => {
        this.cards.hide(cx);
        goTo(k.address);
      })
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(4)
          .children(
            k.program?.icon
              ? [
                  div()
                    .flex_none()
                    .child(appIcon(k.program, ICON, t)),
                ]
              : [],
          )
          .child(line(nameOf(k)).min_w(0)),
      )
      .when(Boolean(stands), (el) => el.child(div().flex_none().text_color(t.dim).child(stands)))
      .child(
        div()
          .flex_none()
          .h(LINE_PX)
          .line_height(`${LINE_PX}px`)
          .child(figures(sized(bytes), TEXT)),
      )
      .child(
        iconButton(
          `${id}-close`,
          CLOSE,
          true,
          t,
          (cx) => {
            cx.stop_propagation?.();
            this.cards.hide(cx);
            closeSession(k.address);
          },
          "Close this session",
        ),
      );
  }
}

// SLOT is the widest number, so one that grows moves nothing after it. The last has none, or its highlight would end in empty space.
const PAD = 8,
  APART = 8,
  NEAR = 4,
  SLOT = Math.ceil(figuresPx("100%", TEXT));
const isHigh = ([id, , value]) => value !== null && value !== undefined && value >= HIGH[id];
const before = ([, name]) => (name ? APART : NEAR + 1);
const wordPx = (one) => before(one) + (one[1] ? textPx(one[1], TEXT) + NEAR : 0) + SLOT;

const title = (t, words) => div().font_medium().text_color(t.muted).child(words);
const resets = ({ resets, says = "" }, now) => (resets ? `Resets in ${until(resets, now)}` : says);
// Only a pace that won't last is worth a line: "On pace to run out 3:40pm".
function warns(one, now) {
  const time = one.resets && timeOf(one),
    out = time && paceOf({ used: one.used, ...time }, now)?.out;
  return out ? `On pace to run out ${whenSoon(out)}` : "";
}
// A name and its number, the bar, and a quiet line under it, with what's wrong at its end.
function bar(t, id, name, used, high, says = "", warning = "", unit = "") {
  const over = used >= high;
  return v_flex()
    .id(`usage-bar-${id}`)
    .gap(5)
    .child(
      h_flex()
        .justify_between()
        .child(name)
        .child(
          div()
            .font_medium()
            .text_color(over ? t.nearly_full_words : t.foreground)
            .child(
              h_flex()
                .gap(NEAR)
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
            .rounded(2)
            .bg(over ? t.nearly_full : t.muted),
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
