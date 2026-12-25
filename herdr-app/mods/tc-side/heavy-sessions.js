// The sessions that hold the most memory, in the card at the sidebar's foot (usage-foot.js), each with what closing it would
// lose, and a × that ends it on a second press. Both are found out only as the card opens.
//
// A session at rest can still have work nobody has, so "Finished" is what finish.mjs says of one, which looks at its report, its
// Git and what it left running, and never its status alone. What can't be told says that, and doesn't look safe.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { hc, panes } from "herdr";
import { terminals } from "./shared/one-read.js";
import { openFinished } from "./finished.js";
import { LINE_PX, goTo, line } from "./parts.js";
import { appIcon } from "./shared/app-icon.js";
import { iconButton } from "./shared/buttons.js";
import { closeSession, sessionAsks } from "./shared/close-tab.js";
import { Twice, againWords } from "./shared/close-twice.js";
import { figures, figuresPx } from "./shared/figures.js";
import { duration } from "./shared/format.js";
import { drawnPx } from "./shared/lines.js";
import { ICON, ROW, TEXT, lookOf } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { LOOK_MS, isShell, keeps, lookAt, shortWhy } from "./shared/session-stands.js";
import { Wait, bar, block, fainter } from "./shared/skeleton.js";
import { paneName } from "./shared/tab.js";
import { called } from "./shared/hq.js";
import { dressedAs } from "./shared/who.js";

// The sessions it lists: enough to find an old one, few enough to take in at once.
const MOST = 5;
const CLOSER_MS = 20_000,
  LATE_MS = 7000;
// How long what was found out stands. A merge or a commit doesn't show in a terminal.
export const OLD_MS = 60_000;
// The last ones stand there dimmed for this long, until they've been measured again. What a session holds changes slowly.
const LAST_MS = 10 * 60_000;
export const ENDS = "mods/tc-docs/x.svg";
const CHECK = "mods/tc-side/check-bold.svg";

const GB = 2 ** 30;
export const gigabytes = (bytes) => {
  const n = bytes / GB;
  return n >= 10 ? String(Math.round(n)) : n.toFixed(1);
};
export const sized = (bytes) => {
  const mb = bytes / 2 ** 20;
  return mb >= 999.5 ? `${gigabytes(Math.max(bytes, GB))} GB` : `${mb < 1 ? mb.toFixed(1) : Math.round(mb)} MB`;
};
export const SIZE_PX = figuresPx("000 MB", TEXT); // So the words before it end on one line, whatever it holds.

// The one a session is in, if any, and what it's called there. A plain shell has no name of its own.
const paneOf = (address) => panes().find((one) => one.terminal === address);
const nameOf = (k) =>
  paneName({ pane: k.address, title: k.title, ...paneOf(k.address), terminal: k.address, program: k.program }, k);

// A row of either list before it's known, sized like one that is: its icon, its name, a short word and its size.
const STANDS = 92,
  NAMES = [132, 104, 148, 92, 118];
// `real` is what came: { name, says } for each, as words.
export const barRows = (t, n, icon = true, real = []) =>
  v_flex().children(
    Array.from({ length: n }, (_, i) =>
      fainter(h_flex(), i)
        .h(ROW)
        .pl(8)
        .pr(2 + ROW + 8)
        .gap(8)
        .items_center()
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .gap(4)
            .children(icon ? [block(t, ICON, ICON, 4)] : [])
            .child(bar(t, real[i] ? drawnPx(real[i].name, TEXT) : NAMES[i % NAMES.length], TEXT, LINE_PX)),
        )
        .child(bar(t, real[i]?.says ? drawnPx(real[i].says, TEXT) : icon ? STANDS : 40, TEXT, LINE_PX).flex_none())
        .child(
          h_flex()
            .w(SIZE_PX)
            .flex_none()
            .justify_end()
            .child(bar(t, 44, TEXT, LINE_PX)),
        ),
    ),
  );

export class HeavySessions {
  // `cards` has the card `id` this is in, and `run` starts machine.mjs.
  constructor(cards, id, run) {
    this.cards = cards;
    this.id = id;
    this.run = run;
    this.held = null;
    this.pids = new Map();
    this.said = new Map();
    this.twice = new Twice();
    this.wait = new Wait();
    this.seen = new Map(); // By address, the wait for how it stands.
    this.at = 0; // When the card opened.
    this.order = null; // The ones it lists, from the first it knew until it opens again, so no row changes place under the pointer.
    this.finding = false; // Whether it's being found out, and whether the card opened again meanwhile.
    this.again = false;
  }

  // The sessions on this computer. A terminal with no agent in it is one too, since a server left running holds the most of all.
  sessions() {
    return terminals().filter((k) => k.state === "live" && !k.address.includes("/"));
  }

  // Whether what's there is from before the card opened, and too long ago to stand as if it were now's, or couldn't be measured again.
  get isOld() {
    return Boolean(this.held) && (this.held.failed || this.at - this.held.at > OLD_MS);
  }

  // As the card opens. An old "Finished" would be closed on, so that's never shown again.
  opened(cx, now) {
    this.twice.armed = null;
    this.at = now;
    this.order = null;
    if (this.held && now - this.held.at > LAST_MS) this.held = null;
    for (const [address, { at }] of this.said) if (now - at > OLD_MS) this.said.delete(address);
    this.again = true;
    this.wait = new Wait();
    this.seen.clear();
    if (cx) this.wait.start(cx, () => !this.held);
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

  keeps(k, all) {
    return keeps(k, all, { tab: paneOf(k.address)?.tab });
  }
  // How it stands, as { why, note }: `why` is null for one that's done with, else a key of WHY in session-stands.js.
  stands(k, all) {
    const why = this.keeps(k, all),
      known = this.said.get(k.address);
    return why ? { why } : known?.turn === (k.turn ?? 0) ? known : { why: "unseen" };
  }
  // The ones it lists first, since a look at many takes a while, and its agents before its shells, which take longest. A shell it
  // doesn't list is never looked at: "Close finished" is for agents.
  async judge(cx) {
    const top = new Set((this.held?.by ?? []).slice(0, MOST).map(({ address }) => address));
    for (const [listed, shell] of [
      [true, false],
      [true, true],
      [false, false],
    ]) {
      const all = this.sessions(),
        due = all
          .filter((k) => top.has(k.address) === listed && isShell(k) === shell && !this.keeps(k, all))
          .filter(({ address, turn = 0 }) => {
            const known = this.said.get(address);
            return known?.turn !== turn || Date.now() - known.at > OLD_MS;
          });
      if (!due.length) continue;
      for (const [address, stand] of await lookAt(due, cx.timer, LOOK_MS))
        this.said.set(address, { ...stand, at: Date.now() });
      cx.notify();
    }
    const live = new Set(this.sessions().map(({ address }) => address));
    for (const address of this.said.keys()) if (!live.has(address)) this.said.delete(address);
  }

  // ---- closing one

  // As every × that ends a session (close-twice.js). Where it comes to a question, the card is out of its way.
  press(address, cx, now = Date.now()) {
    const asks = sessionAsks(address);
    if (asks === "now" || this.twice.press(address, cx, now) === "second") {
      this.twice.armed = null;
      if (asks) this.cards.hide(cx);
      closeSession(address, asks !== "now");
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
      room = this.cards.asOpened(this.id, "room", Math.max(1, Math.min(MOST, live.size))),
      none = !live.size ? "No sessions on this computer" : held ? "Couldn't measure the sessions" : "";
    // One that started since goes under them, where it moves none.
    if (held && (!this.order?.length || held.at >= this.at)) {
      const listed = new Set(this.order?.map(({ address }) => address));
      this.order = [
        ...(this.order ?? []),
        ...held.by.filter(({ address }) => live.has(address) && !listed.has(address)),
      ].slice(0, room);
    }
    const sizes = new Map(held?.by.map((one) => [one.address, one])),
      rows = (this.order ?? []).map((one) => sizes.get(one.address) ?? one);
    if (t.motion?.cx) this.wait.look(Boolean(held), t.motion.cx);
    return v_flex()
      .child(
        h_flex()
          .h(20)
          .mb(3)
          .justify_between()
          .child(div().text_color(t.dim).child("Sessions using the most RAM"))
          .children(this.closeAll(t, all)),
      )
      .child(
        v_flex()
          .mx(-8)
          .child(
            this.wait.around(
              "heavy",
              v_flex()
                .min_h(room * ROW)
                .children(
                  rows.length
                    ? rows.map((one) => this.row(t, one, live.get(one.address), all, now))
                    : [h_flex().h(ROW).px(8).items_center().text_color(t.dim).child(none)],
                ),
              (come) =>
                barRows(
                  t,
                  live.size ? room : 0,
                  true,
                  come
                    ? rows.map((one) => ({ name: live.has(one.address) ? nameOf(live.get(one.address)) : one.name }))
                    : [],
                ),
            ),
          ),
      );
  }
  // How one stands, which takes longer to find out than what it holds, and until then a bar where that will be.
  standing(t, address, waits, el) {
    const cx = t.motion?.cx;
    let wait = this.seen.get(address);
    if (waits && !wait && cx) {
      this.seen.set(address, (wait = new Wait()));
      wait.start(cx, () => {
        const all = this.sessions(),
          k = all.find((one) => one.address === address);
        return this.finding && Boolean(k) && this.stands(k, all).why === "unseen";
      });
    }
    if (!wait) return el;
    if (cx) wait.look(!waits, cx);
    if (!waits && wait.bars === null) {
      this.seen.delete(address);
      return el;
    }
    return wait.around(`usage-${address}-seen`, el, () =>
      h_flex()
        .size_full()
        .justify_end()
        .child(bar(t, STANDS, TEXT, LINE_PX)),
    );
  }

  // For two or more that are done with, the sidebar's own "Close finished", which lists them and looks at each again first.
  closeAll(t, all) {
    const done = all
      .filter((k) => !isShell(k))
      .map((k) => ({ k, ...this.stands(k, all) }))
      .filter(({ why }) => !why);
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
        .child(`Close ${done.length} finished…`),
    ];
  }

  // `k` is the session as it is now, or undefined once it has closed.
  row(t, { address, bytes, name, program }, k, all, now) {
    const id = `usage-${address}`,
      armed = Boolean(k) && this.twice.on(address),
      { why, note } = k ? this.stands(k, all) : {},
      done = Boolean(k) && !why,
      // Nothing looks at one that took a turn since the card opened.
      unseen = why === "unseen",
      looks = unseen && this.finding && !armed,
      reason = why && (unseen && !this.finding ? "Not checked" : shortWhy({ why, note, program: k.program })),
      says = !k
        ? "Closed"
        : armed
          ? againWords({ why, note, program: k.program }, this.finding)
          : why
            ? reason
            : isShell(k)
              ? "Nothing running"
              : `Finished${k.status_ms ? ` ${duration(now - k.status_ms)} ago` : ""}`;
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
              [appIcon(dressedAs(program, address), ICON, t)].filter(Boolean).map((icon) =>
                div()
                  .flex_none()
                  .when(!k, (el) => el.opacity(0.65))
                  .child(icon),
              ),
            )
            .child(line(called(k ? nameOf(k) : name, address)).min_w(0)),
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
            .child(this.standing(t, address, looks, looks ? div().w(STANDS).child("\u00a0") : says)),
        )
        // The question takes the size's room, so the name it's about isn't cut to make it.
        .children(
          armed
            ? []
            : [
                h_flex()
                  .id(`${id}-held`)
                  .flex_none()
                  .min_w(SIZE_PX)
                  .justify_end()
                  .h(LINE_PX)
                  .line_height(`${LINE_PX}px`)
                  .when(!k, (el) => el.opacity(0))
                  .when(this.isOld, (el) => el.text_color(t.dim))
                  .child(figures(sized(bytes), TEXT)),
              ],
        )
        .child(
          k
            ? iconButton(
                `${id}-close`,
                ENDS,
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
