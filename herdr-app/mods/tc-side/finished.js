// "Close finished", on the Nothing new heading: which of the sessions under it are done with, and the card its press opens, which
// lists them and closes them all on a second press. finish.mjs beside this one does the judging, since a panel can't read
// files or Git, and judges each again right before it's closed. Whatever it can't be sure of stays open, and the card says why.

import { panelKeys } from "./shared/motion.js";
import { div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { closeOverlay, props, settings } from "herdr";
import { terminals } from "./shared/one-read.js";
import { accountOf } from "./shared/account.js";
import { appIcon } from "./shared/app-icon.js";
import { BUSY, shortButton, solidButton, textButton } from "./shared/buttons.js";
import { count } from "./shared/format.js";
import { called } from "./shared/session-name.js";
import { textPx } from "./shared/lines.js";
import { distance, ICON, ROW, TEXT, cardWidth, lookOf, textStyle, FADE } from "./shared/look.js";
import { openMenu, shaded } from "./shared/open-menu.js";
import { pastes } from "./shared/paste.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { LOOK_MS, ask, plainly, whyWords } from "./shared/session-stands.js";
import { tipOn } from "./shared/tip.js";
import { withAnimal } from "./shared/who.js";

const CLOSE = "Close finished",
  SHORT = "Close"; // The short one where the heading has no room for both.
const BUTTON_PAD = 6;
// How much of the heading its button takes, from the column the rows end on, with the space before its word.
export const closePx = (short = false) => textPx(short ? SHORT : CLOSE, TEXT) + BUTTON_PAD + 8;

// How long an answer that keeps one open stands while nothing about it changes: a merge or a commit doesn't show in its terminal.
const AGAIN_MS = 4 * 60_000;
const CLOSE_MS = 300_000;

// What's known of the sessions under the Nothing new heading, kept by the sidebar.
export class Finished {
  constructor() {
    this.known = new Map();
    this.busy = false;
    this.idle = [];
    this.over = false;
  }

  // `idle` is who's under the heading, as { address, tab, name, program, helpers }. It looks into those that changed since, a batch at a time.
  look(cx, idle, byAddr, stateOf) {
    this.idle = idle.map((one) => {
      const k = byAddr.get(one.address),
        why = plainly(k, one),
        key = [k?.turn, k?.status_ms, stateOf(k)].join("|"),
        known = this.known.get(one.address);
      return {
        ...one,
        turn: k?.turn ?? 0,
        key,
        ...(why ? { why } : known?.turn === (k?.turn ?? 0) ? { why: known.why, note: known.note } : { why: "unseen" }),
      };
    });
    for (const address of this.known.keys()) if (!byAddr.has(address)) this.known.delete(address);
    if (!cx || this.busy) return;
    const due = this.idle
      .filter((one) => !plainly(byAddr.get(one.address), one))
      .filter(({ address, key }) => {
        const known = this.known.get(address);
        return known?.key !== key || (known.why && Date.now() - known.at > AGAIN_MS);
      });
    if (!due.length) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const said = await ask("look", due, LOOK_MS);
        for (const { address, key, turn } of due)
          this.known.set(address, { ...(said?.[address] ?? { why: "unsure" }), key, turn, at: Date.now() });
      } finally {
        this.busy = false;
      }
      cx.notify();
    });
  }

  // The heading's button, there once at least one can be closed. `reset` puts away the card the heading had open, and
  // `hide` the one the whole list is in, beside the folded sidebar, where there's no `tip`.
  button(t, { tip, short, reset, hide }) {
    const n = this.idle.filter(({ why }) => !why).length;
    if (!n) {
      this.over = false;
      return [];
    } // Herdr never says the pointer left one that went.
    return [
      shortButton(t, "close-finished", 20, { pad: BUTTON_PAD, color: lookOf(t).faint })
        .mr(-BUTTON_PAD) // Its word ends where the rows' marks do.
        .when(tip, (el) => el.map(tipOn(t, "close-finished", `Close ${count(n, "finished session")}`)))
        .on_hover((over, cx) => {
          this.over = over;
          if (over) reset();
          cx.notify();
        }) // The heading around it neither lights nor opens its card then.
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          this.under = e.bounds;
        }) // Kept here, since a draw can come before the click.
        .on_click((e, cx) => {
          cx.stop_propagation();
          hide(cx);
          this.over = false;
          reset();
          t.motion?.away?.();
          cx.notify();
          openFinished(
            t,
            this.under,
            e,
            this.idle.map(({ key, helpers, ...one }) => one),
          );
        })
        .child(short ? SHORT : CLOSE),
    ];
  }
}

// ---- the card

const WIDE = cardWidth.wide,
  PAD = 14,
  LINE = 19,
  EDGE = 8;
const MOST = 12.5; // Rows before the list scrolls. Half of the next one shows, which says there's more.
// How many rows of the list show with `n` to close and `stay` that stay. The half one is never the heading between them.
const shows = (n, stay) => {
  const rows = n + stay + (n && stay ? 1 : 0);
  return rows <= MOST ? rows : n === Math.floor(MOST) ? MOST - 1 : MOST;
};
const NOTE = 150; // The most of a row a note takes where the name needs the rest, so a long branch name leaves the session's its room.
const listed = (sessions) => {
  const stay = sessions.filter(({ why }) => why).length;
  return shows(sessions.length - stay, stay) * ROW;
};
const tall = (sessions) => 2 * (PAD + 1) + LINE + 8 + listed(sessions) + 10 + 3 * LINE + PAD + ROW;

// Opens it for `sessions` from the button whose box is `under`. Its right edge is on the button's, so it stays over the sidebar
// where that's wide enough, and not over a terminal.
export function openFinished(t, under, e, sessions) {
  const zoom = settings()?.zoom ?? 1,
    at = under
      ? { x: Math.max(EDGE, under.x + under.width - WIDE * zoom), y: under.y, height: under.height }
      : e?.position;
  openMenu(at, { width: WIDE, height: tall(sessions) }, { finished: sessions }, "tc-side", {
    gap: under ? lookOf(t).drop : 0,
  });
}

export class FinishedCard {
  constructor(sessions, cx) {
    // Keep the resume command even after a terminal disappears during closing.
    const accounts = new Map(terminals().map((k) => [k.address, accountOf(k)]));
    this.sessions = sessions.map((one) => ({ ...one, account: accounts.get(one.address) }));
    this.phase = "ask";
    this.scroll = ScrollHandle.new();
    this.focus = cx.focus_handle();
    this.focus.focus();
  }
  put() {
    closeOverlay(props().overlay);
  }

  // Each as it stands now, since one can start working, or go, while the card is open.
  now() {
    const live = new Map(
      terminals()
        .filter((k) => k.state === "live")
        .map((k) => [k.address, k]),
    );
    return this.sessions.map((one) => {
      const k = live.get(one.address);
      if (!k) return { ...one, why: null, closed: true };
      const why = k.turn !== one.turn ? "working" : (plainly(k, one) ?? one.why);
      return { ...one, why, note: why === one.why ? one.note : null };
    });
  }

  close(cx) {
    const going = this.now().filter(({ why, closed }) => !why && !closed);
    if (this.phase !== "ask" || !going.length) return;
    this.phase = "closing";
    this.going = going.map(({ address }) => address);
    cx.notify();
    // finish.mjs goes on by itself if the card is put away, and one it leaves open is still in the list.
    cx.spawn(async (cx) => {
      const said = await ask("close", going, CLOSE_MS),
        live = new Set(
          terminals()
            .filter((k) => k.state === "live")
            .map((k) => k.address),
        );
      const ended = going.map((one) => {
        const { why = "unsure", note } = said?.[one.address] ?? {},
          closed = said?.[one.address] ? !why : !live.has(one.address);
        return { ...one, closed, why: closed ? null : why, note };
      });
      if (ended.every(({ closed }) => closed)) return this.put();
      this.sessions = [...ended.filter(({ closed }) => !closed), ...ended.filter(({ closed }) => closed)];
      this.phase = "done";
      cx.notify();
    });
  }

  row(t, one) {
    const name = called(one.name, one.address),
      says = one.closed ? "Closed" : one.why ? whyWords(one) : one.note,
      id = `finished-${one.address}`,
      wide = textPx(says ?? "", TEXT),
      both = WIDE - 2 * PAD - ICON - 8 - 12,
      most = Math.max(NOTE, both - Math.ceil(textPx(name, TEXT)) - 4),
      room = both - Math.min(most, wide);
    const whole = (part, words, px, most) => (el) =>
      el
        .id(`${id}-${part}`)
        .when(px > most, (cut) => cut.map(tipOn(t, `${id}-${part}`, words)))
        .child(words);
    return h_flex()
      .id(id)
      .h(ROW)
      .flex_none()
      .gap(distance.next)
      .items_center()
      .child(
        h_flex()
          .size(ICON)
          .flex_none()
          .when(Boolean(one.why), (el) => el.opacity(FADE.rests))
          .children([appIcon(withAnimal(one.program, one.address), ICON, t)].filter(Boolean)),
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(one.why || one.closed ? t.muted : t.foreground)
          .map(whole("name", name, textPx(name, TEXT), room)),
      )
      .when(Boolean(says), (el) =>
        el.child(
          div()
            .flex_none()
            .max_w(most + 4)
            .truncate()
            .pl(distance.near)
            .text_color(lookOf(t).faint)
            .map(whole("note", says, wide, most)),
        ),
      );
  }

  render(t) {
    const over = this.phase === "done",
      going = this.phase === "closing",
      all = over
        ? this.sessions
        : this.now().filter(({ address, closed }) => !closed || (going && this.going.includes(address)));
    const leaving = over
        ? []
        : all
            .filter((one) => (going ? this.going.includes(one.address) : !one.why))
            .map((one) => ({ ...one, why: null })),
      staying = all.filter((one) => !leaving.some(({ address }) => address === one.address));
    const { box, rim, faint } = lookOf(t),
      n = leaving.length,
      stay = staying.length,
      closed = all.filter((one) => one.closed && (over || this.going?.includes(one.address))).length;
    const title = over
      ? `${count(stay - closed, "session")} couldn't be closed`
      : going
        ? closed
          ? `Closed ${closed} of ${n}…`
          : `Closing ${count(n, "session")}…`
        : n
          ? `Close ${count(n, "finished session")}?`
          : "Nothing to close now";
    const stays = `${stay} ${stay === 1 ? "stays" : "stay"} open`,
      rows = shows(n, stay),
      cut = rows % 1 > 0,
      many = over ? closed > 1 : n > 1,
      accounts = new Set((over ? all.filter((one) => one.closed) : leaving).map((one) => one.account)),
      resume =
        accounts.size > 1
          ? "“claude --resume” or “claude2 --resume”"
          : `“${accounts.has("claude2") ? "claude2" : "claude"} --resume”`;
    return shaded(
      v_flex()
        .id("close-finished-card")
        .track_focus(this.focus)
        .w_full()
        .p(PAD)
        .rounded(box)
        .border_1()
        .border_color(rim)
        .bg(t.popover)
        .text_size(TEXT)
        .line_height(`${LINE}px`)
        .text_color(t.foreground)
        .map(
          panelKeys(t, (e, cx) => {
            if (pastes(e, cx)) return this.put(); // A dictation is for the chat.
            if (e.key === "escape") this.put();
            else if (e.key === "enter") {
              if (over || !n) this.put();
              else this.close(cx);
            } else return;
            cx.stop_propagation();
          }),
        )
        // Cut, the list hides that some stay, so it's said up here.
        .child(
          h_flex()
            .flex_none()
            .justify_between()
            .child(div().map(textStyle.title).child(title))
            .when(cut && n > 0 && stay > 0, (el) => el.child(div().text_color(faint).child(stays))),
        )
        .child(
          div()
            .relative()
            .mt(distance.next)
            .h(rows * ROW)
            .flex_none()
            .child(
              v_flex()
                .id("close-finished-list")
                .size_full()
                .overflow_y_scroll()
                .track_scroll(this.scroll)
                .children(leaving.map((one) => this.row(t, one)))
                .when(n > 0 && stay > 0, (el) =>
                  el.child(
                    h_flex()
                      .h(ROW)
                      .flex_none()
                      .items_end()
                      .pb(distance.near)
                      .text_color(t.muted)
                      .map(textStyle.label)
                      .child(stays),
                  ),
                )
                .children(staying.map((one) => this.row(t, one))),
            )
            .children(cut ? scrollBar(t, "close-finished-list", this.scroll, { right: -PAD, fades: t.popover }) : []),
        )
        .when(over ? closed > 0 : n > 0, (el) =>
          el.child(
            div()
              .flex_none()
              .mt(distance.next)
              .text_color(faint)
              .child(
                `${many ? "Only the sessions end. Their folders, branches and files stay." : "Only the session ends. Its folder, branch and files stay."} To get one back, run ${resume} in its folder and pick its name.`,
              ),
          ),
        )
        .child(
          h_flex()
            .mt(PAD)
            .flex_none()
            .gap(distance.next)
            .justify_end()
            .children(
              over || !n
                ? [solidButton("finished-done", "Done", t, () => this.put())]
                : [
                    textButton("finished-cancel", going ? "Hide" : "Cancel", t, () => this.put()),
                    solidButton(
                      "finished-close",
                      going ? "Closing…" : `Close ${n}`,
                      t,
                      (cx) => this.close(cx),
                      going ? BUSY : false,
                    ),
                  ],
            ),
        ),
      () => this.put(),
      t,
    );
  }
}
