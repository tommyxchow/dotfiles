// Your requests: what you asked for, with where each stands and what came of it, so nothing you asked is lost track of. HQ or the session
// you asked keeps it, with one command for each change (`activity ask`, bin/activity.mjs). With none kept the section isn't there.
// What waits for you leads it, then what changed since you last looked, what's still open, and what was finished today. Every row does the
// same when it's pressed: it unfolds, with all that came of it, when you asked, and a button for each place it can take you.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { window } from "herdr";
import { ASK_LINKS_MOST } from "./shared/activity.js";
import { fileOf, linkName, running } from "./shared/activity-view.js";
import { hung, textButton } from "./shared/buttons.js";
import { clock, dayAt, daysAgo } from "./shared/format.js";
import { called, isHq } from "./shared/hq.js";
import { drawnPx, textPx, twoLines, wide, wordLines } from "./shared/lines.js";
import { named, namedPx } from "./shared/session-line.js";
import { ICON, TEXT } from "./shared/look.js";
import { foldArrow } from "./shared/motion.js";
import { stateMark } from "./shared/work-states.js";
import { inProject, placeOf, projectOf } from "./shared/projects.js";
import { tipOn } from "./shared/tip.js";
import { docLink } from "./docs.js";
import { NEW, goTo, heading, icon, pressable, rows, section, unreadDot } from "./home-parts.js";
import { LEAD } from "./home-style.js";

// Where an ask can stand, the ones still open first and in the order they matter: its mark, as every session's
// (work-states.js), what the row says, and `came`, how it says when it came to stand there.
const STANDS = new Map(
  Object.entries({
    "needs-you": { mark: "blocked", says: "Needs you", came: "waiting for you since", open: true },
    working: { mark: "working", says: "Being worked on", came: "being worked on since", open: true },
    next: { mark: "next", says: "Up next", came: "up next since", open: true },
    live: { mark: "shipped", says: "Live", came: "live since" },
    done: { mark: "done", says: "Done", came: "done at" },
    answered: { mark: "done", says: "Answered", came: "answered at" },
    "not-doing": { says: "Not doing", came: "turned down at" },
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

// Which asks show and in what order: what needs you, then what's new, the newest first, then the other open ones, then what was
// finished today, which make `listed`, and then the rest. `most` is how many show at first, and `more` how many past those. `next` is
// how many a press adds, a few at a time, since a list of hundreds takes too long to draw while the pointer moves over it.
const STEP = 20;
export function askedIn(asks, isNews, most, more = 0, now = Date.now()) {
  const isOpen = (ask) => STANDS.get(ask.stands).open,
    isYours = (ask) => ask.stands === "needs-you",
    late = (a, b) => b.at - a.at,
    news = asks.filter((ask) => isNews(ask) && !isYours(ask)).sort(late),
    rest = asks.filter((ask) => !news.includes(ask)),
    open = rest.filter(isOpen).sort((a, b) => ORDER.indexOf(a.stands) - ORDER.indexOf(b.stands) || a.number - b.number),
    over = rest.filter((ask) => !isOpen(ask)).sort(late),
    isToday = (ask) => daysAgo(ask.went, now) <= 0,
    listed = [...open.filter(isYours), ...news, ...open.filter((ask) => !isYours(ask)), ...over.filter(isToday)],
    every = [...listed, ...over.filter((ask) => !isToday(ask))];
  // A button takes about a row's room, so it never holds back just one.
  const upTo = (n, all) => (all - n <= 1 ? all : n),
    first = upTo(Math.min(most, listed.length), listed.length),
    shown = every.slice(0, first + more),
    isOlder = shown.length >= listed.length, // Only those from before today are left.
    left = (isOlder ? every.length : listed.length) - shown.length;
  return { shown, next: upTo(Math.min(STEP, left), left), isOlder, folds: shown.length > first };
}
// How it all stands, in the list's own order: "1 needs you, 21 being worked on, 48 up next, 28 finished today".
export function standing(asks, now = Date.now()) {
  const many = (is) => asks.filter(is).length,
    at = (stands) => many((ask) => ask.stands === stands),
    yours = at("needs-you");
  return (
    [
      [yours, yours === 1 ? "needs you" : "need you"],
      [at("working"), "being worked on"],
      [at("next"), "up next"],
      [many(({ stands, went }) => !STANDS.get(stands).open && daysAgo(went, now) <= 0), "finished today"],
    ]
      .filter(([n]) => n)
      .map(([n, words]) => `${n} ${words}`)
      .join(", ") || "all done"
  );
}

// What each link's button says: "Doc", or of several docs each one's title, and "Picture 1" and "Picture 2" for any that would say the same.
const PICTURE = /\.(?:png|jpe?g|gif|webp|svg)$/i,
  DOC = /\.md(?:#.*)?$/i,
  CHANGE = /\/(?:commit|pull)\//;
const kindOf = (link) =>
  PICTURE.test(link) ? "Picture" : DOC.test(link) ? "Doc" : CHANGE.test(link) ? "What changed" : linkName(link);
export function linkLabels(links, names) {
  const kinds = links.map(kindOf),
    many = kinds.filter((kind) => kind === "Doc").length > 1,
    says = kinds.map((kind, i) => (many && kind === "Doc" ? names[i] : kind)),
    same = (label, upTo) => says.slice(0, upTo).filter((one) => one === label).length;
  return says.map((label, i) => (same(label) > 1 ? `${label} ${same(label, i + 1)}` : label));
}

// "Asked yesterday at 9:12pm, live since 1:52am".
function datesOf({ stands, asked: from, went }) {
  const says = `Asked ${dayAt(from)}`,
    { came } = STANDS.get(stands);
  if (!(went - from > 60_000)) return says;
  return `${says}, ${daysAgo(went, Date.now()) <= 0 ? `${came} ${clock(went)}` : `${came.replace(/ at$/, "")} ${dayAt(went)}`}`;
}

const NAME = "Your requests",
  SAYS = "What you asked for in chat, where it stands, and what came of it";
const MARK = 14,
  GAP = 10,
  LINE = 20,
  WHOLE = Infinity, // As many lines as it takes.
  BUTTON_MOST = 220,
  MEDIUM = 1.06; // How much wider a new one's title is than the weight the lines are measured in.
export function asked(t, view) {
  const asks = view.held.asks ?? view.log.asks;
  if (!asks.length) return null;
  const { looked, list, at } = view,
    words = at.main - MARK - GAP,
    sessions = running(),
    { shown, next, isOlder, folds } = askedIn(asks, (ask) => looked.isNews(ask), at.rows.asked, list.more);
  const isOn = (ask) => ask.stands === "working" && ask.by; // The only ones that say who.
  // What a link is called, and whether a press opens it, by the page's own rule for docs. What Herdr can't open has its path copied (main.js,
  // openFile). Only the docs whose paths are as long are compared, since each unfolded row asks again in every draw.
  const known = (link) => {
    if (/^https?:/i.test(link)) return { name: linkName(link), opens: true };
    const file = fileOf(link),
      near = view.docs?.filter(({ path }) => path.length === file.length) ?? [],
      path = docLink(
        file,
        file,
        near.map((doc) => doc.path),
      ),
      doc = path && near.find((one) => one.path === path);
    return { name: doc?.title ?? linkName(file), opens: Boolean(doc) || PICTURE.test(file) };
  };
  const sizes = [];
  const row = (ask) => {
    const id = `asked-${ask.number}`,
      { mark, says } = STANDS.get(ask.stands),
      open = list.open.has(ask.number),
      isNew = looked.isNew(ask),
      its = sessions.get(ask.by),
      project = projectOf({ name: ask.by }),
      whom = called(ask.by, its?.address),
      who = isOn(ask) ? [{ name: whom, app: its?.program ?? view.log.apps?.names.get(ask.by.toLowerCase()) }] : [];
    const stands = isOn(ask)
        ? `${says} by ${whom}`
        : ask.stands === "needs-you" && !project && placeOf(null)
          ? `${says}, ${placeOf(null)}`
          : says,
      lead = ask.more ? `${stands}: ` : stands,
      leadPx = namedPx(lead, who),
      // Unfolded, the same line goes on under itself, so nothing you were reading moves.
      { first, rest } =
        open || t.motion.folds.has(id) ? twoLines(ask.more, TEXT, words, leadPx) : { first: ask.more, rest: "" };
    const press = (cx) => {
      if (!open) looked.open(ask);
      list.turn(ask.number, !open);
      t.motion.fold(id, !open, cx);
    };
    const ways = () => {
      const links = ask.links.slice(0, ASK_LINKS_MOST),
        found = links.map(known),
        labels = linkLabels(
          links,
          found.map(({ name }) => name),
        );
      return [
        ...links.map((link, i) => {
          const name = `${id}-link-${i}`,
            says = found[i].opens ? found[i].name : `Copy the path of ${found[i].name}`,
            repeats = labels[i].startsWith(says),
            px = textPx(labels[i], TEXT) * MEDIUM + 22; // With the button's own room at both ends.
          // Where one that needs you is settled is its first link, so the others stand back.
          const quiet = i > 0 && ask.stands === "needs-you";
          return textButton(
            name,
            div().min_w(0).truncate().text_ellipsis_middle().child(labels[i]),
            t,
            (cx) => view.follow(link, cx),
            null,
            quiet,
          )
            .max_w(Math.min(words, BUTTON_MOST))
            .map(tipOn(t, name, repeats ? labels[i] : says, repeats ? { cut: TEXT, px } : {}));
        }),
        ...(its && !isHq(its) // HQ keeps this list, and has nothing more to say about it.
          ? [
              textButton(
                `${id}-session`,
                "Session",
                t,
                () => goTo(its.address),
                null,
                links.length > 0 && ask.stands === "needs-you",
              ).map(tipOn(t, `${id}-session`, `Go to ${whom}`)),
            ]
          : []),
      ];
    };
    const inside = () => {
      const all = ways();
      return [
        ...wordLines(rest, TEXT, words, WHOLE).map((line) => div().h(LINE).text_color(t.muted).child(line)),
        div()
          .line_height(`${LINE}px`)
          .text_color(t.muted)
          .child(
            // A name the line above had no room for is said here.
            [datesOf(ask), isOn(ask) && [leadPx > words && `by ${whom}`, inProject(project)].filter(Boolean).join(" ")]
              .filter(Boolean)
              .join(", "),
          ),
        ...(all.length ? [h_flex().flex_wrap().gap(8).pt(8).pb(6).children(all)] : []),
      ];
    };
    // One you open still has a new one's room, so its lines stay as they are.
    const isNews = looked.isNews(ask),
      own = isNews ? (words - ICON - 10 - NEW - 8) / MEDIUM : words - ICON - 10;
    const titled = wordLines(ask.title, LEAD, own, WHOLE);
    sizes.push({
      mark: Boolean(mark),
      lines: [
        ...titled.map((line) => drawnPx(line, LEAD) * (isNew ? MEDIUM : 1)),
        Math.min(words, namedPx(`${lead}${ask.more}`, who)),
      ],
      titles: titled.length,
      up: 6,
      size: LEAD,
    });
    const title = titled.map((line) =>
      div()
        .h(LINE)
        .line_height(`${LINE}px`)
        .whitespace_nowrap()
        .text_size(LEAD)
        .when(isNew, (e) => e.font_medium())
        .text_color(t.foreground)
        .child(line),
    );
    return pressable(t, id, h_flex().py(6).gap(GAP).items_start(), press)
      .child(
        h_flex()
          .size(MARK)
          .h(LINE)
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
              .items_start()
              .gap(10)
              .child(v_flex().flex_1().min_w(0).children(title))
              .child(
                h_flex()
                  .h(LINE)
                  .flex_none()
                  .gap(8)
                  .items_center()
                  .children(isNew ? [unreadDot(t, id)] : [])
                  .child(foldArrow(t, id, open)),
              ),
          )
          .child(
            h_flex()
              .h(LINE)
              .items_center()
              .text_color(ask.stands === "needs-you" ? t.foreground : t.muted)
              .children(named(t, `${lead}${open ? first : ask.more}`, who)),
          )
          .children(t.motion.folded(id, open, inside)),
      );
  };
  const button = (id, label, more) => hung(textButton(id, label, t, () => list.show(more), null, true)).mb(-4);
  const buttons = [
    next > 0 && button("asked-more", isOlder ? "Show older ones" : `Show ${next} more`, list.more + next),
    folds && button("asked-fewer", "Show fewer", 0),
  ].filter(Boolean);
  const many = standing(asks),
    fits = wide(`${NAME} ${many}`, LEAD) + 20 < at.main;
  if (!list.open.size) view.lists?.("asked", () => sizes, null, fits ? 0 : LINE);
  return section(
    "asked",
    // Where they don't fit on one line, the counts go under the name.
    v_flex()
      .id("asked-heading")
      .self_start()
      .max_w_full()
      .map(tipOn(t, "asked-heading", SAYS))
      .child(heading(t, "asked", NAME, fits ? many : null))
      .when(!fits, (e) => e.child(div().w(at.main).line_height(`${LINE}px`).text_color(t.dim).child(many))),
    rows(6, ...shown.map(row)),
  )
    .when(buttons.length > 0, (e) => e.child(h_flex().gap(16).children(buttons)))
    .on_mouse_move(() => view.held.hold(asks))
    .on_hover((over, cx) => {
      if (over) view.held.hold(asks);
      else {
        view.held.drop();
        cx.notify();
      }
    });
}
