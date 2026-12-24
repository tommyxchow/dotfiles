// What you asked for, with where each stands and what came of it, so nothing you asked is lost track of. HQ or the session
// you asked keeps it, with one command for each change (`activity ask`, bin/activity.mjs). With none kept the section isn't there.
// What changed since you last looked leads it, then what's still open, then what was finished lately.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { window } from "herdr";
import { ASK_LINKS_MOST } from "./shared/activity.js";
import { running } from "./shared/activity-view.js";
import { hung, textButton } from "./shared/buttons.js";
import { day, daysAgo } from "./shared/format.js";
import { called } from "./shared/hq.js";
import { wide } from "./shared/lines.js";
import { named, namedPx } from "./shared/session-line.js";
import { TEXT } from "./shared/look.js";
import { lit } from "./shared/motion.js";
import { stateMark } from "./shared/work-states.js";
import { inProject, leftOut, placeOf, projectOf, usualIn } from "./shared/projects.js";
import { tipOn } from "./shared/tip.js";
import { goTo, heading, icon, pressable, rows, section } from "./home-parts.js";
import { LEAD, REACH } from "./home-style.js";

// Where an ask can stand, the ones still open first and in the order they matter: its mark, as every session's
// (work-states.js), and what the row says.
const STANDS = new Map(
  Object.entries({
    "needs-you": { mark: "blocked", says: "Needs you", open: true },
    working: { mark: "working", says: "Being worked on", open: true },
    next: { mark: "next", says: "Up next", open: true },
    live: { mark: "shipped", says: "Live" },
    done: { mark: "done", says: "Done" },
    answered: { mark: "done", says: "Answered" },
    "not-doing": { says: "Not doing" },
  }),
);
const ORDER = [...STANDS.keys()];

// A look lasts while Home is on screen in the window you're using, and going to a session and back within this is still
// the same one. So what's new stays marked until you've been away.
const AWAY_MS = 10 * 60_000,
  SAVE_MS = 10_000,
  LOOKED = "home.looked";
export class LastLook {
  constructor() {
    try {
      this.it = JSON.parse(localStorage.getItem(LOOKED));
    } catch {
      this.it = null;
    }
    this.opened = new Set();
  }
  // Once a second while Home is the page.
  tick(now = Date.now()) {
    if (!window()?.visible || !window()?.active) return;
    // Never looked before, so nothing is news yet. A look later than now is from before the clock went back.
    if (!(this.it?.at <= now)) this.it = { since: Math.min(this.it?.since || now, now), at: now };
    else if (now - this.it.at > AWAY_MS) {
      this.it = { since: this.it.at, at: now };
      this.opened.clear();
    } else if (now - this.it.at < SAVE_MS) return;
    else this.it = { ...this.it, at: now };
    localStorage.setItem(LOOKED, JSON.stringify(this.it));
  }
  // One that was only added isn't news: you just asked it. One you open keeps its place and loses its dot, so no row moves
  // under your hand.
  isNews(ask) {
    return Number.isFinite(this.it?.since) && ask.at > this.it.since && ask.at > ask.asked;
  }
  isNew(ask) {
    return this.isNews(ask) && !this.opened.has(`${ask.id} ${ask.at}`);
  }
  open(ask) {
    this.opened.add(`${ask.id} ${ask.at}`);
  }
}

// Which asks show and in what order: what's new, the newest first, then the open ones, then what was finished today or
// yesterday. `all` is every one the log has, and `most` how many show without it.
const FINISHED_DAYS = 1;
export function askedIn(asks, isNews, most, all, now = Date.now()) {
  const news = asks.filter(isNews).sort((a, b) => b.at - a.at),
    rest = asks.filter((ask) => !news.includes(ask));
  const open = rest
    .filter((ask) => STANDS.get(ask.stands).open)
    .sort((a, b) => ORDER.indexOf(a.stands) - ORDER.indexOf(b.stands) || a.number - b.number);
  const over = rest.filter((ask) => !STANDS.get(ask.stands).open).sort((a, b) => b.at - a.at),
    lately = over.filter((ask) => daysAgo(ask.at, now) <= FINISHED_DAYS);
  const listed = [...news, ...open, ...lately],
    every = [...news, ...open, ...over];
  // A button takes about a row's room, so it never holds back just one.
  return {
    shown: all ? every : every.length - most <= 1 && listed.length === every.length ? listed : listed.slice(0, most),
    open: asks.filter((ask) => STANDS.get(ask.stands).open).length,
    every: every.length,
  };
}

// What a link opens, by its icon at the row's end, so a row that opens something says so. Of several, the row opens the
// first, and each opens from its own icon.
const PICTURE = /\.(?:png|jpe?g|gif|webp|svg)$/i,
  DOC = /\.md(?:#.*)?$/i;
const opens = (link) => (PICTURE.test(link) ? "image" : DOC.test(link) ? "file-text" : "arrow-up-right");
const nameOf = (link) =>
  /^https?:/i.test(link) ? link.replace(/^https?:\/\/(?:www\.)?/i, "") : link.split("/").at(-1);

const MARK = 14,
  NEW = 8,
  END = 20;
export function asked(t, view) {
  const asks = view.held.asks ?? view.log.asks,
    {
      rows: { asked: most },
    } = view.at,
    room = view.at.main;
  const sessions = running(),
    keeper = [...sessions.values()].find((k) => k.labels?.["tc.agent"] === "hq");
  const { shown, open, every } = askedIn(asks, (ask) => view.looked.isNews(ask), most, view.allAsked),
    news = asks.filter((ask) => view.looked.isNew(ask)).length;
  if (!every) return null;
  const isOn = (ask) => ask.stands === "working" && ask.by, // The only ones that say it.
    usual = usualIn(
      view.rest,
      "asked",
      shown.filter(isOn).map((ask) => projectOf({ name: ask.by })),
    );
  const row = (ask) => {
    const id = `asked-${ask.number}`,
      { mark, says } = STANDS.get(ask.stands),
      isNew = view.looked.isNew(ask),
      links = ask.links.slice(0, ASK_LINKS_MOST);
    // An open one with nothing to show yet opens the session that has it, or HQ, which keeps the list, to ask about it there.
    const session = !links.length && STANDS.get(ask.stands).open && (sessions.get(ask.by) ?? keeper)?.address,
      follow = (go) => (cx) => {
        view.looked.open(ask);
        go(cx);
      };
    const go = links.length ? follow((cx) => view.follow(links[0], cx)) : session ? follow(() => goTo(session)) : null,
      ends = links.length ? links.map(opens) : session ? ["arrow-right"] : [];
    const place = ask.by ? inProject(projectOf({ name: ask.by }), false, usual) : "",
      whom = called(ask.by, sessions.get(ask.by)?.address),
      hidden = isOn(ask) ? leftOut(projectOf({ name: ask.by }), false, usual) : "";
    const stands =
        ask.stands === "working" && ask.by
          ? place || hidden
            ? [says, "by", whom, place].filter(Boolean).join(" ") // The same word on every row of the list.
            : `${says} in ${whom}`
          : ask.stands === "needs-you" && !projectOf({ name: ask.by }) && placeOf(null)
            ? `${says}, ${placeOf(null)}`
            : says,
      who =
        ask.stands === "working" && ask.by
          ? [
              {
                name: called(ask.by, sessions.get(ask.by)?.address),
                app: sessions.get(ask.by)?.program ?? view.log.apps?.names.get(ask.by.toLowerCase()),
              },
            ]
          : [],
      at = day(ask.at),
      words = room - MARK - 10,
      cut =
        wide(ask.title, LEAD) > words - wide(at, TEXT) - 10 ||
        namedPx(stands, who) > words / 2 ||
        namedPx(stands, who) + 12 + wide(ask.more, TEXT) > words - ends.length * END;
    const el = h_flex().py(6).gap(10).items_start(),
      own = go ? pressable(t, id, el, go) : el.id(id).mx(-REACH).px(REACH);
    const end = (name, i) => {
      const face = h_flex()
        .size(END)
        .flex_none()
        .items_center()
        .justify_center()
        .child(icon(`mods/tc-docs/${name}.svg`, t.dim));
      return links.length < 2
        ? face
        : lit(t, `${id}-link-${i}`, face, {})
            .cursor_pointer()
            .map(tipOn(t, `${id}-link-${i}`, `Open ${nameOf(links[i])}`))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              follow((cx) => view.follow(links[i], cx))(cx);
              cx.notify();
            });
    };
    return (
      own
        .relative()
        .map(
          tipOn(
            t,
            id,
            (cut || hidden) && { title: ask.title, under: [[stands, hidden].filter(Boolean).join(", "), ask.more] },
          ),
        )
        // In the margin, as a doc's in Docs is, so every mark starts at the heading's own edge.
        .when(isNew, (e) =>
          e.child(
            div()
              .absolute()
              .left(REACH - NEW - 6)
              .top(12)
              .size(NEW)
              .rounded_full()
              .bg(t.unread),
          ),
        )
        .child(
          h_flex()
            .size(MARK)
            .h(20)
            .flex_none()
            .items_center()
            .justify_center()
            .child(mark ? stateMark(t, mark) : icon("mods/tc-docs/minus.svg", t.dim, 12)),
        )
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(
              h_flex()
                .h(20)
                .gap(10)
                .items_center()
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_size(LEAD)
                    .when(isNew, (e) => e.font_medium())
                    .text_color(t.foreground)
                    .child(ask.title),
                )
                .child(div().flex_none().text_color(t.dim).child(at)),
            )
            .child(
              h_flex()
                .h(20)
                .gap(12)
                .items_center()
                .child(
                  h_flex()
                    .flex_none()
                    .max_w("50%")
                    .text_color(ask.stands === "needs-you" ? t.foreground : t.dim)
                    .children(named(t, stands, who)),
                )
                .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(ask.more))
                // The icon ends where the time above it does.
                .when(ends.length > 0, (e) => e.child(h_flex().flex_none().mr(-3).children(ends.map(end)))),
            ),
        )
    );
  };
  const many = [news && `${news} new`, open ? `${open} open` : "all done"].filter(Boolean).join(", ");
  const more = view.allAsked ? "Show fewer" : every > shown.length ? `Show ${every - shown.length} more` : null;
  return section("asked", heading(t, "asked", "What you asked", many), rows(6, ...shown.map(row)))
    .when(Boolean(more), (e) =>
      e.child(
        h_flex().child(
          hung(textButton("asked-more", more, t, () => view.showAsked(!view.allAsked), null, true)).mb(-4),
        ),
      ),
    )
    .on_mouse_move(() => view.held.hold(asks))
    .on_hover((over, cx) => {
      if (over) view.held.hold(asks);
      else {
        view.held.drop();
        cx.notify();
      }
    });
}
