// The sessions that hold the most memory, in the card at the sidebar's foot (usage-foot.js), each with what closing it would
// lose, and a × that ends it on a second press. Both are found out only as the card opens.
//
// A session at rest can still have work nobody has, so "Done" is what finish.mjs says of one, which looks at its report, its
// Git and what it left running, and never its status alone. What can't be told says that, and doesn't look safe.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { hc, panes, terminals } from "herdr";
import { LOOK_MS, ask, openFinished, plainly, shortWhy } from "./finished.js";
import { LINE_PX, goTo, line } from "./parts.js";
import { appIcon } from "./shared/app-icon.js";
import { iconButton } from "./shared/buttons.js";
import { closeSession, sessionAsks } from "./shared/close-tab.js";
import { figures, figuresPx } from "./shared/figures.js";
import { duration } from "./shared/format.js";
import { ICON, ROW, TEXT, lookOf } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { paneName } from "./shared/tab.js";
import { waitingOnly } from "./shared/waiting.js";

// The sessions it lists: enough to find an old one, few enough to take in at once.
const MOST = 5;
const CLOSER_MS = 20_000,
  LATE_MS = 7000;
// How long what was found out stands. A merge or a commit doesn't show in a terminal.
export const OLD_MS = 60_000;
// How long the × waits for its second press, and how soon that can come: the second half of a double click is one slip, not two.
const ARMED_MS = 4000,
  TWICE_MS = 300;
const CLOSE = "mods/workspace-chrome/x.svg",
  CHECK = "mods/tc-side/check-bold.svg";

const GB = 2 ** 30;
export const gigabytes = (bytes) => {
  const n = bytes / GB;
  return n >= 10 ? String(Math.round(n)) : n.toFixed(1);
};
const sized = (bytes) => (bytes >= GB / 10 ? `${gigabytes(bytes)} GB` : `${Math.round(bytes / 2 ** 20)} MB`);
const SIZE_PX = figuresPx("0.0 GB", TEXT); // So the words before it end on one line, whatever it holds.

// The one a session is in, if any, and what it's called there. A plain shell has no name of its own.
const paneOf = (address) => panes().find((one) => one.terminal === address);
const nameOf = (k) =>
  paneName({ pane: k.address, title: k.title, ...paneOf(k.address), terminal: k.address, program: k.program }, k);

export class HeavySessions {
  // `cards` has the card `id` this is in, and `run` starts machine.mjs.
  constructor(cards, id, run) {
    Object.assign(this, { cards, id, run });
    this.held = null;
    this.pids = new Map();
    this.said = new Map();
    this.armed = null;
    this.finding = false; // Whether it's being found out, and whether the card opened again meanwhile.
    this.again = false;
  }

  // The sessions on this computer. A terminal with no agent in it is one too, since a server left running holds the most of all.
  sessions() {
    return terminals().filter((k) => k.state === "live" && !k.address.includes("/"));
  }

  // As the card opens. It keeps the rows it opened with, so ones from a while ago would stand there as if they were now's, and
  // an old "Done" would be closed on.
  opened(cx, now) {
    this.armed = null;
    if (this.held && now - this.held.at > OLD_MS) this.held = null;
    for (const [address, { at }] of this.said) if (now - at > OLD_MS) this.said.delete(address);
    this.again = true;
    if (!cx || this.finding) return;
    this.finding = true;
    cx.spawn(async (cx) => {
      try {
        while (this.again) {
          this.again = false;
          await this.measure(cx);
          await this.judge(cx);
        }
      } finally {
        this.finding = false;
        cx.notify();
      }
    });
  }

  // What each session holds. A session keeps its number for as long as it runs.
  async measure(cx) {
    const all = this.sessions(),
      here = new Map(all.map((k) => [k.address, k]));
    for (const address of this.pids.keys()) if (!here.has(address)) this.pids.delete(address);
    const asked = Promise.all(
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
    // `hc` has no limit of its own, and one that never answered would leave every later opening waiting on it.
    await Promise.race([asked, new Promise((resolve) => cx.timer.after(LATE_MS, resolve))]);
    const it = await this.run("closer", [...this.pids.values()].map(String), CLOSER_MS);
    this.held = {
      at: Date.now(),
      swap: it?.swap ?? null,
      failed: !it,
      by: [...this.pids]
        .flatMap(([address, pid]) => {
          const k = here.get(address);
          return it?.by[pid] ? [{ address, bytes: it.by[pid], name: nameOf(k), program: k.program }] : [];
        })
        .sort((a, b) => b.bytes - a.bytes),
    };
    cx.notify();
  }

  // ---- whether one can go

  // What says it can't, as far as that's plain from here.
  plain(k, all) {
    const state = k.told ?? k.status;
    if (state === "blocked" || state === "error") return "needs";
    if (![undefined, null, "idle", "done"].includes(state)) return waitingOnly(k) ? "running" : "working";
    if (all.some((one) => one.parent === k.address)) return "others";
    if (k.program && !k.program.agent && !k.program.shell) return "running";
    return plainly(k, { tab: paneOf(k.address)?.tab });
  }
  // How it stands, as { why, note }: `why` is null for one that's done with, else a key of WHY in finished.js.
  stands(k, all) {
    const why = this.plain(k, all),
      known = this.said.get(k.address);
    return why ? { why } : known?.turn === (k.turn ?? 0) ? known : { why: "unseen" };
  }
  // The ones it lists first, since a look at many takes a while.
  async judge(cx) {
    const top = new Set((this.held?.by ?? []).slice(0, MOST).map(({ address }) => address));
    for (const first of [true, false]) {
      const all = this.sessions(),
        due = all
          .filter((k) => top.has(k.address) === first && !this.plain(k, all))
          .filter(({ address, turn = 0 }) => {
            const known = this.said.get(address);
            return known?.turn !== turn || Date.now() - known.at > OLD_MS;
          })
          .map(({ address, turn = 0 }) => ({ address, turn }));
      if (!due.length) continue;
      const said = await ask("look", due, LOOK_MS);
      for (const { address, turn } of due)
        this.said.set(address, { ...(said?.[address] ?? { why: "unsure" }), turn, at: Date.now() });
      cx.notify();
    }
    const live = new Set(this.sessions().map(({ address }) => address));
    for (const address of this.said.keys()) if (!live.has(address)) this.said.delete(address);
  }

  // ---- closing one

  // One that asks first, as the × on its tab does, gets that question. Any other ends on a second press in the same spot, which
  // can still come to a question, and then the card is out of its way.
  press(address, cx, now = Date.now()) {
    const { armed } = this,
      asks = sessionAsks(address);
    if (armed?.address === address) {
      if (now - armed.at < TWICE_MS) return;
      this.armed = null;
      if (asks) this.cards.hide(cx);
      closeSession(address);
    } else if (asks === "now") {
      this.cards.hide(cx);
      closeSession(address);
    } else {
      const mine = (this.armed = { address, at: now });
      cx.timer.after(ARMED_MS, (cx) => {
        if (this.armed !== mine) return;
        this.armed = null;
        cx.notify();
      });
    }
    cx.notify();
  }

  // ---- what it draws

  // As long as it will be from the start, so nothing moves once the sessions have been measured, nor as one closes: its row
  // stays, or the next press would hit the one that took its place.
  draw(t, now) {
    const { held } = this,
      all = this.sessions(),
      live = new Map(all.map((k) => [k.address, k])),
      rows = this.cards.asOpened(
        this.id,
        held ? "rows" : "none",
        (held?.by ?? []).filter(({ address }) => live.has(address)).slice(0, MOST),
      ),
      waits = Math.min(MOST, live.size),
      none = !live.size
        ? "No sessions on this computer"
        : held
          ? "Couldn't measure the sessions"
          : "Measuring each session…";
    return v_flex()
      .child(
        h_flex()
          .h(20)
          .mb(3)
          .justify_between()
          .child(div().font_medium().text_color(t.muted).child("Using the most RAM"))
          .children(this.closeAll(t, all)),
      )
      .child(
        v_flex()
          .mx(-8)
          .min_h((held ? rows.length || 1 : Math.max(1, waits)) * ROW)
          .children(
            rows.length
              ? rows.map((one) => this.row(t, one, live.get(one.address), all, now))
              : [h_flex().h(ROW).px(8).items_center().text_color(t.dim).child(none)],
          ),
      );
  }

  // For two or more that are done with, the sidebar's own "Close finished", which lists them and looks at each again first.
  closeAll(t, all) {
    const done = all.map((k) => ({ k, ...this.stands(k, all) })).filter(({ why }) => !why);
    if (done.length < 2) return [];
    const id = "heavy-close-all";
    return [
      h_flex()
        .id(id)
        .h(20)
        .px(6)
        .mr(-6)
        .flex_none()
        .items_center()
        .rounded(6)
        .text_color(t.link)
        .cursor_pointer()
        .map(lights(t, id, { radius: 6 }))
        .on_mouse_down("left", (e) => {
          this.under = e.bounds;
        }) // Kept here, since a draw can come before the click.
        .on_click((e, cx) => {
          this.cards.hide(cx);
          openFinished(
            t,
            this.under,
            e,
            done.map(({ k, why, note }) => ({
              address: k.address,
              tab: paneOf(k.address)?.tab,
              name: nameOf(k),
              program: k.program,
              turn: k.turn ?? 0,
              why,
              note,
            })),
          );
        })
        .child(`Close ${done.length} done…`),
    ];
  }

  // `k` is the session as it is now, or undefined once it has closed.
  row(t, { address, bytes, name, program }, k, all, now) {
    const id = `usage-${address}`,
      armed = Boolean(k) && this.armed?.address === address,
      { why, note } = k ? this.stands(k, all) : {},
      done = Boolean(k) && !why,
      // Nothing looks at one that took a turn since the card opened.
      reason = why && (why === "unseen" && !this.finding ? "Not checked" : shortWhy({ why, note, program: k.program })),
      says = !k
        ? "Closed"
        : armed
          ? why
            ? `${why === "unseen" ? "Not checked" : reason}. Close anyway?`
            : "Press again to close"
          : why
            ? reason
            : `Done${k.status_ms ? ` ${duration(now - k.status_ms)} ago` : ""}`;
    const row = h_flex().id(id).h(ROW).pl(8).pr(2).gap(8).items_center().rounded(lookOf(t).corner);
    return (
      (
        k
          ? row
              .cursor_pointer()
              .map(lights(t, id))
              .on_click((_e, cx) => {
                this.cards.hide(cx);
                goTo(address);
              })
          : row.text_color(t.dim)
      )
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .gap(4)
            .children(
              [appIcon(program, ICON, t)].filter(Boolean).map((icon) =>
                div()
                  .flex_none()
                  .when(!k, (el) => el.opacity(0.65))
                  .child(icon),
              ),
            )
            .child(line(k ? nameOf(k) : name).min_w(0)),
        )
        .child(
          h_flex()
            .id(`${id}-stands`)
            .flex_none()
            .h(LINE_PX)
            .line_height(`${LINE_PX}px`)
            .gap(4)
            .items_center()
            .text_color(armed ? t.error_words : done ? t.finished_words : t.dim)
            .when(done && !armed, (el) => el.child(svg(CHECK).size(12).flex_none().text_color(t.finished)))
            .child(says),
        )
        // The question takes the size's room, so the name it's about isn't cut to make it.
        .children(
          armed
            ? []
            : [
                h_flex()
                  .flex_none()
                  .min_w(SIZE_PX)
                  .justify_end()
                  .h(LINE_PX)
                  .line_height(`${LINE_PX}px`)
                  .when(!k, (el) => el.opacity(0))
                  .child(figures(sized(bytes), TEXT)),
              ],
        )
        .child(
          k
            ? iconButton(
                `${id}-close`,
                CLOSE,
                true,
                t,
                (cx) => {
                  cx.stop_propagation?.();
                  this.press(address, cx);
                },
                "Close this session",
              )
                .text_color(armed ? t.error_words : done ? t.muted : t.dim)
                .when(armed, (el) => el.bg(t.selected).hover((s) => s.text_color(t.error_words)))
            : div().size(ROW).flex_none(),
        )
    );
  }
}
