// "Close finished", on the Idle heading: which of the sessions under it are done with, and the card its press opens, which
// lists them and closes them all on a second press. finish.mjs beside this one does the judging, since a panel can't read
// files or Git, and judges each again right before it's closed. Whatever it can't be sure of stays open, and the card says why.

import { div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { appHome, closeOverlay, exec, focused, props, settings, shared, spaces, terminals } from "herdr";
import { isHq } from "./parts.js";
import { appIcon } from "./shared/app-icon.js";
import { solidButton, textButton } from "./shared/buttons.js";
import { DOC_QUESTIONS, NEEDS_DOCS, PLANS } from "./shared/docs-page.js";
import { count } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import { ICON, ROW, TEXT, lookOf } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { openMenu, shaded } from "./shared/open-menu.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { tipOn } from "./shared/tip.js";
import { waitingOnly } from "./shared/waiting.js";

const CLOSE = "Close finished",
  SHORT = "Close"; // The short one where the heading has no room for both.
// How much of the heading its button takes, with the space on both sides.
export const closePx = (short = false) => textPx(short ? SHORT : CLOSE, TEXT) + (short ? 18 : 24);

// Why one stays open, by what finish.mjs answers and by what's plain from here, with a short one for a narrower row (heavy-sessions.js).
// `note` in it is the pull request's number, or the program's name.
const WHY = {
  asks: ["Asks you something", "Asks you"],
  typed: ["Words typed, not sent", "Unsent words"],
  edits: ["Changes not committed", "Not committed"],
  unpushed: ["Commits not pushed", "Not pushed"],
  open: ["note in review", "note in review"],
  unmerged: ["Work not merged", "Not merged"],
  running: ["Something still running", "Still running"],
  working: ["Working again", "Working"],
  front: ["On screen now", "On screen"],
  pinned: ["Pinned", "Pinned"],
  hq: ["HQ isn't done with it", "With HQ"],
  unread: ["Its report isn't read yet", "Report not read"],
  cut: ["Stopped partway", "Stopped partway"],
  fresh: ["Not started yet", "Not started"],
  timer: ["Set to go on later", "Goes on later"],
  itsown: ["Its worktree goes with it", "Has a worktree"],
  stuck: ["Didn't quit", "Didn't quit"],
  gone: ["Its folder is gone", "Folder gone"],
  nogit: ["Folder not in Git", "Not in Git"],
  other: ["Can't check note", "Can't tell"],
  away: ["On another computer", "Elsewhere"],
  unsure: ["Couldn't tell", "Can't tell"],
  unseen: ["Not checked yet", "Checking…"],
  needs: ["Needs you", "Needs you"],
  others: ["Others run under it", "Others under it"],
};
const whyWords = ({ why, note, program }, short = 0) =>
  (WHY[why === "hq" && note === "unread" ? note : why] ?? WHY.unsure)[short].replace(
    "note",
    why === "other" ? (program?.name ?? "it") : (note ?? "Pull request"),
  );
export const shortWhy = (one) => whyWords(one, 1);

// How long an answer that keeps one open stands while nothing about it changes: a merge or a commit doesn't show in its terminal.
const AGAIN_MS = 4 * 60_000;
// A look at 19 takes about 15 seconds on a busy computer, and closing them up to a minute more.
export const LOOK_MS = 120_000;
const CLOSE_MS = 300_000;

let warned = false;
// What finish.mjs answers for each of `sessions`, or null when it couldn't run.
export async function ask(what, sessions, timeout) {
  let why;
  try {
    const { code, stdout, stderr } = await exec(
      "node",
      [
        `${appHome()}/mods/tc-side/finish.mjs`,
        what,
        JSON.stringify(sessions.map(({ address, turn }) => ({ address, turn }))),
      ],
      { timeout },
    );
    if (code === 0) return JSON.parse(stdout);
    why =
      String(stderr)
        .trim()
        .split("\n")
        .find((line) => /Error/.test(line)) ?? `it ended with ${code}`;
  } catch (error) {
    why = String(error?.message ?? error);
  }
  if (!warned) console.log(`tc-side: close finished: ${why}`);
  warned = true;
  return null;
}

const onScreen = (address, tab) =>
  [focused()?.terminal, focused()?.shown].includes(address) ||
  (Boolean(tab) && spaces().some((space) => space.active && space.tabs.some((one) => one.active && one.id === tab)));
// What keeps one open that's plain from here, or null: a session is only looked into once none of it holds.
export function plainly(k, { tab, helpers = 0 }) {
  if (!k || k.address.includes("/")) return "away";
  if (isHq(k)) return "hq";
  if (k.labels?.["herdr.pinned"]) return "pinned";
  if (onScreen(k.address, tab)) return "front";
  if (k.program?.key !== "claude") return "other";
  // A doc of its own with a question still open, or a plan that needs you: what you say to it goes to the session.
  const plan = shared(PLANS)?.find((one) => one.address === k.address)?.path;
  if (
    shared(DOC_QUESTIONS)?.some((doc) => doc.needs && doc.to?.address === k.address) ||
    (plan && shared(NEEDS_DOCS)?.some(({ path }) => path === plan))
  )
    return "asks";
  return !["idle", "done", undefined, null].includes(k.status)
    ? waitingOnly(k)
      ? "running"
      : "working"
    : helpers
      ? "running"
      : null; // One that watches CI is under Idle too.
}

// What's known of the sessions under the Idle heading, kept by the sidebar.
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
  button(t, { arrow, tip, short, reset, hide }) {
    const n = this.idle.filter(({ why }) => !why).length;
    if (!n) {
      this.over = false;
      return [];
    } // Herdr never says the pointer left one that went.
    // Apart from the arrow the heading ends with, which is the heading's own.
    return [
      h_flex()
        .id("close-finished")
        .h(20)
        .px(6)
        .mr(!arrow ? -6 : short ? 0 : 6)
        .flex_none()
        .items_center()
        .rounded(6)
        .text_color(lookOf(t).faint)
        .cursor_pointer()
        .map(lights(t, "close-finished", { radius: 6 }))
        .hover((s) => s.text_color(t.foreground))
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

const WIDE = 380,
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
    this.sessions = sessions;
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
    const says = one.closed ? "Closed" : one.why ? whyWords(one) : one.note,
      id = `finished-${one.address}`,
      wide = textPx(says ?? "", TEXT),
      both = WIDE - 2 * PAD - ICON - 8 - 12,
      most = Math.max(NOTE, both - Math.ceil(textPx(one.name, TEXT)) - 4),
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
      .gap(8)
      .items_center()
      .child(
        h_flex()
          .size(ICON)
          .flex_none()
          .when(Boolean(one.why), (el) => el.opacity(0.6))
          .children([appIcon(one.program, ICON, t)].filter(Boolean)),
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(one.why || one.closed ? t.muted : t.foreground)
          .map(whole("name", one.name, textPx(one.name, TEXT), room)),
      )
      .when(Boolean(says), (el) =>
        el.child(
          div()
            .flex_none()
            .max_w(most + 4)
            .truncate()
            .pl(4)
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
    const { box, line, faint } = lookOf(t),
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
      many = over ? closed > 1 : n > 1;
    return shaded(
      v_flex()
        .id("close-finished-card")
        .track_focus(this.focus)
        .w_full()
        .p(PAD)
        .rounded(box)
        .border_1()
        .border_color(line)
        .bg(t.popover)
        .text_size(TEXT)
        .line_height(`${LINE}px`)
        .text_color(t.foreground)
        .on_key_down((e, cx) => {
          if (e.key === "escape") this.put();
          else if (e.key === "enter") {
            if (over || !n) this.put();
            else this.close(cx);
          } else return;
          cx.stop_propagation();
        })
        // Cut, the list hides that some stay, so it's said up here.
        .child(
          h_flex()
            .flex_none()
            .justify_between()
            .child(div().font_semibold().child(title))
            .when(cut && n > 0 && stay > 0, (el) => el.child(div().text_color(faint).child(stays))),
        )
        .child(
          div()
            .relative()
            .mt(8)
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
                    h_flex().h(ROW).flex_none().items_end().pb(4).text_color(t.muted).font_medium().child(stays),
                  ),
                )
                .children(staying.map((one) => this.row(t, one))),
            )
            .children(cut ? scrollBar(t, "close-finished-list", this.scroll, { right: -PAD }) : []),
        )
        .when(over ? closed > 0 : n > 0, (el) =>
          el.child(
            div()
              .flex_none()
              .mt(10)
              .text_color(faint)
              .child(
                `${many ? "Only the sessions end. Their folders, branches and files stay." : "Only the session ends. Its folder, branch and files stay."} To get one back, run “claude --resume” in its folder and pick its name.`,
              ),
          ),
        )
        .child(
          h_flex()
            .mt(PAD)
            .flex_none()
            .gap(8)
            .justify_end()
            .children(
              over || !n
                ? [solidButton("finished-done", "Done", t, () => this.put())]
                : [
                    textButton("finished-cancel", going ? "Hide" : "Cancel", t, () => this.put()),
                    solidButton("finished-close", going ? "Closing…" : `Close ${n}`, t, (cx) => this.close(cx), going),
                  ],
            ),
        ),
      () => this.put(),
      t,
    );
  }
}
