// The programs that sessions left running when they ended, last in the card at the sidebar's foot (usage-foot.js), each with a ×
// that ends it on a second press, and a quiet line for what ended by itself today. What counts as one, and which end by
// themselves, is leftovers.mjs's to say. It looks as the card opens and just after a session ended, on the tick the meters have
// anyway, and looks again right before it ends one.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { terminals } from "./shared/one-read.js";
import { ENDS, SIZE_PX, barRows, sized } from "./heavy-sessions.js";
import { LINE_PX, line } from "./parts.js";
import { hung, iconButton, textButton } from "./shared/buttons.js";
import { Twice } from "./shared/close-twice.js";
import { figures } from "./shared/figures.js";
import { duration } from "./shared/format.js";
import { CARD_ROOM } from "./shared/hover-card.js";
import { textPx } from "./shared/lines.js";
import { ROW, TEXT } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { Wait } from "./shared/skeleton.js";

const LOOK_MS = 30_000;
// What it found stands this long, so opening the card twice in a row looks once.
const OLD_MS = 60_000;
// A session that just ended still puts its own programs away, and several often end together.
const AFTER_MS = 10_000;
const COUNT = "leftovers",
  ENDED = "leftovers-ended",
  ALL = "all";

const keyOf = ({ pid, at }) => `${pid}-${at}`;

// Why it's still there: somebody uses it, it may be a job that's at work, or its half hour isn't over. How old it is, when none of
// them could be told.
function stands({ ends, maybe, at }, now) {
  if (ends === null) return "in use";
  if (maybe) return "may be working";
  return ends === undefined ? duration(now - at) : `ends in ${Math.max(1, Math.ceil((ends - now) / 60_000))}m`;
}

export class LeftoverRows {
  // `cards` has the card `id` this is in, and `run` starts leftovers.mjs.
  constructor(cards, id, run) {
    this.cards = cards;
    this.id = id;
    this.run = run;
    this.found = null; // Null before the first look, or { at, all }, where `all` is null when it couldn't look.
    this.wait = new Wait();
    this.whole = false; // Whether all of them show, past the room the card opened with.
    this.looking = false;
    this.twice = new Twice();
    this.agents = null; // The sessions that were up at the last tick.
    this.due = null; // When to look, once one of them ended.
    try {
      this.ended = JSON.parse(localStorage.getItem(ENDED)) ?? [];
    } catch {
      this.ended = [];
    }
    this.went = new Map(); // How each one you ended stands: "ending", "ended" or "stays".
  }

  // The terminals that are up on this computer, with the folder each works in.
  live() {
    return JSON.stringify(
      terminals()
        .filter((k) => k.state === "live" && !k.address.includes("/"))
        .map((k) => [k.address, k.cwd ?? ""]),
    );
  }

  opened(cx, now) {
    this.twice.armed = null;
    this.whole = false;
    this.wait = new Wait();
    if (cx) this.wait.start(cx, () => !this.found);
    if (this.looking) {
      this.found = null; // What it finds would push rows from under the pointer.
      return;
    }
    // What you ended the last time the card was up is gone from it.
    if (this.found?.all) this.found.all = this.found.all.filter((one) => this.went.get(keyOf(one)) !== "ended");
    if (!cx || now - (this.found?.at ?? 0) < OLD_MS) return;
    this.found = null;
    this.look(cx);
  }
  look(cx) {
    this.due = null;
    this.went.clear();
    this.looking = true;
    cx.spawn(async (cx) => {
      const said = await this.run("sweep", [this.live()], LOOK_MS);
      this.looking = false;
      this.found = { at: Date.now(), all: said?.left ?? null };
      if (said) {
        this.ended = said.ended;
        localStorage.setItem(COUNT, String(said.left.length));
        localStorage.setItem(ENDED, JSON.stringify(said.ended));
      }
      cx.notify();
    });
  }
  // Each tick of the meters. With the card up it waits, or rows would move under the pointer.
  tick(cx, now) {
    const up = terminals();
    if (!up.length) return; // Herdr is only just connecting.
    const agents = new Set(
      up.filter((k) => k.state === "live" && k.program?.agent && !k.address.includes("/")).map((k) => k.address),
    );
    if ([...(this.agents ?? [])].some((address) => !agents.has(address))) this.due = now + AFTER_MS;
    this.agents = agents;
    if (this.due !== null && now >= this.due && !this.looking && !this.cards.live(this.id)) this.look(cx);
  }

  // The first press asks, and the second ends them. `key` is one's own, or ALL.
  press(key, which, cx, now = Date.now()) {
    if (this.twice.press(key, cx, now) === "second") this.end(which, cx);
    cx.notify();
  }
  end(which, cx) {
    for (const one of which) this.went.set(keyOf(one), "ending");
    cx.spawn(async (cx) => {
      const gone = await this.run(
          "end",
          [this.live(), JSON.stringify(which.map(({ pid, at }) => ({ pid, at })))],
          LOOK_MS,
        ),
        ended = new Set((gone ?? []).map(keyOf));
      for (const one of which) this.went.set(keyOf(one), ended.has(keyOf(one)) ? "ended" : "stays");
      cx.notify();
    });
  }

  // ---- what it draws

  // A row's room is there from the start, and as many as there were last time, so the card holds still when they come. When there turn out
  // to be more, the last row says how many and shows them on a press, since the card grows upward and would move all that's in it.
  draw(t, now) {
    const all = this.found?.all ?? [],
      last = Number(localStorage.getItem(COUNT) ?? 0),
      rows = Math.max(1, this.cards.asOpened(this.id, "leftover-room", this.found ? all.length : last)),
      shows = this.whole || all.length <= rows ? all : all.slice(0, rows - 1),
      // Those that would be a loss are only ended one by one, and none is ended with the rest while it doesn't show.
      left =
        shows.length < all.length
          ? []
          : all.filter((one) => one.ends !== null && !one.maybe && !this.went.has(keyOf(one)));
    if (t.motion?.cx) this.wait.look(Boolean(this.found), t.motion.cx);
    return v_flex()
      .child(
        h_flex()
          .h(20)
          .mb(3)
          .justify_between()
          .child(div().text_color(t.dim).child("Leftover programs"))
          .children(left.length > 1 ? [this.endAll(t, left)] : []),
      )
      .child(
        v_flex()
          .mx(-8)
          .child(
            this.wait.around(
              "leftovers",
              v_flex()
                .min_h(rows * ROW)
                .children(
                  all.length
                    ? shows.map((one) => this.row(t, one, now))
                    : [
                        h_flex()
                          .h(ROW)
                          .px(8)
                          .items_center()
                          .text_color(t.dim)
                          .child(!this.found ? "" : this.found.all ? "None" : "Couldn't look for any"),
                      ],
                )
                .children(
                  shows.length < all.length
                    ? [
                        h_flex()
                          .h(ROW)
                          .px(8)
                          .items_center()
                          .child(
                            hung(
                              textButton(
                                "leftovers-more",
                                shows.length ? `Show ${all.length - shows.length} more` : `Show ${all.length}`,
                                t,
                                (cx) => {
                                  this.whole = true;
                                  cx.notify();
                                },
                                null,
                                true,
                              ),
                            ),
                          ),
                      ]
                    : [],
                ),
              (come) =>
                barRows(
                  t,
                  rows,
                  false,
                  come ? shows.map((one) => ({ name: `${one.what} ${one.folder ?? ""}`, says: stands(one, now) })) : [],
                ),
            ),
          ),
      )
      .children(this.endedToday(t, now));
  }
  // "3 ended by themselves today", and under it which, as many as fit whole.
  endedToday(t, now) {
    const from = new Date(now).setHours(0, 0, 0, 0),
      times = new Map();
    // One that ended just now is said the next time it opens, since a line that comes in would move the rest.
    const ended = this.cards.asOpened(this.id, "ended", this.ended);
    for (const { at, what, folder } of ended) if (at >= from) times.set(what, [...(times.get(what) ?? []), folder]);
    if (!times.size) return [];
    const total = [...times.values()].flat().length,
      names = [...times].map(
        ([what, folders]) =>
          what +
          (folders[0] && new Set(folders).size === 1 ? ` in ${folders[0]}` : "") +
          (folders.length > 1 ? ` ×${folders.length}` : ""),
      ),
      says = (n) => names.slice(0, n).join(", ") + (n < names.length ? ` and ${names.length - n} more` : "");
    let n = names.length;
    while (n > 1 && textPx(says(n), TEXT) > CARD_ROOM) n--;
    return [
      v_flex()
        .id("leftovers-ended")
        .mt(6)
        .text_color(t.dim)
        .child(line(`${total} ended by ${total === 1 ? "itself" : "themselves"} today`).text_color(t.muted))
        .child(line(says(n)).min_w(0)),
    ];
  }

  endAll(t, left) {
    const id = "leftover-all",
      armed = this.twice.on(ALL);
    return h_flex()
      .id(id)
      .h(20)
      .px(6)
      .mr(-6)
      .flex_none()
      .items_center()
      .rounded(6)
      .text_color(armed ? t.error_words : t.link)
      .cursor_pointer()
      .map(lights(t, id, { radius: 6 }))
      .on_click((_e, cx) => this.press(ALL, left, cx))
      .child(armed ? `Press again to end ${left.length}` : `End all ${left.length}`);
  }

  row(t, one, now) {
    const key = keyOf(one),
      id = `leftover-${key}`,
      went = this.went.get(key),
      armed = !went && this.twice.on(key),
      says = { ending: "Ending…", ended: "Ended", stays: "Still running" }[went];
    return h_flex()
      .id(id)
      .h(ROW)
      .pl(8)
      .pr(2)
      .gap(8)
      .items_center()
      .when(Boolean(went), (el) => el.text_color(t.dim))
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(6)
          .child(line(one.what).min_w(0))
          // Only what the name leaves.
          .child(line(one.folder).flex_1().min_w(0).text_color(t.dim)),
      )
      .child(
        h_flex()
          .flex_none()
          .h(LINE_PX)
          .line_height(`${LINE_PX}px`)
          .text_color(armed ? t.error_words : t.dim)
          .child(says ?? (armed ? "Press again to end" : stands(one, now))),
      )
      .children([
        h_flex()
          .flex_none()
          .min_w(SIZE_PX)
          .justify_end()
          .h(LINE_PX)
          .line_height(`${LINE_PX}px`)
          .when(went === "ended", (el) => el.opacity(0))
          .child(figures(sized(one.bytes), TEXT)),
      ])
      .child(
        went
          ? div().size(ROW).flex_none()
          : iconButton(`${id}-end`, ENDS, true, t, (cx) => this.press(key, [one], cx), "End this program")
              .text_color(armed ? t.error_words : t.dim)
              .when(armed, (el) => el.bg(t.selected).hover((s) => s.text_color(t.error_words))),
      );
  }
}
