// The Activity page: everything in the activity log, a day at a time, the newest first, each day a line with
// its entries' icons on it. A row
// opens in place to its story, its links and the whole report. The sidebar's section has the newest
// few, and opens one here. shared/activity.js holds what the log says.

import { div } from "gpui-kit";
import { InputState, h_flex, v_flex } from "gpui-base";
import { home, readTextFile, settings } from "herdr";
import { KEEP_DAYS, KINDS, dayOf, kindOf } from "./shared/activity.js";
import { textPx } from "./shared/lines.js";
import {
  ActivityLog,
  ChatCopy,
  SCREENFUL,
  appOf,
  follow,
  joint,
  kindIcon,
  linkRow,
  linkTo,
  linksOf,
  reportPath,
  running,
  story,
  whose,
} from "./shared/activity-view.js";
import { NAME_GAP } from "./shared/session-line.js";
import {
  isElsewhere,
  isMany,
  isOurs,
  leftOut,
  namesKey,
  only,
  ours,
  projectIn,
  showOnly,
  unplaced,
  usualIn,
  withNone,
} from "./shared/projects.js";
import { harnessIcon } from "./shared/app-icon.js";
import { ready, titleOf } from "./shared/gist.js";
import { Gists } from "./shared/gist-view.js";
import { codeFont } from "./shared/code-font.js";
import { figures, figuresPx } from "./shared/figures.js";
import { imageCopier } from "./shared/doc-images.js";
import { drawn, finder, fitted, opens } from "./shared/saved-picture.js";
import { pageOf } from "./shared/markdown.js";
import { TOOK_ROOM, tookLine } from "./shared/took-view.js";
import { BESIDE_WORDS, Counted, Pieces, drawPiece, pieceAt, scrollAnchor, topsOf } from "./shared/page.js";
import { textButton } from "./shared/buttons.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { quoted } from "./shared/notice.js";
import { NO_FILL, lit, more } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { dayWords, has, searchWords } from "./docs.js";
import { clock, daysAgo, longDay, momentTip } from "./shared/format.js";
import { FoldField } from "./shared/fold-field.js";
import { findKeys } from "./shared/shortcut.js";
import { RowViews, onView } from "./shared/row-views.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { keeps } from "./keeps.js";

// What the page shows instead of a doc's key. Those are paths, so none can be this.
export const ACTIVITY = "activity";
// A week at a time, and fewer of its days once they come to this many entries.
const DAYS = 7,
  MOST = 400;
const LOADED = Date.now(); // In each row's id, as in a doc's page: Herdr doesn't say the size of one it knew before a reload.
const MEASURED = 24; // Rows measured out of sight in one draw. They're drawn after they're picked, so the time that takes can't stop it.
const BLOCK = 8,
  AHEAD = 0.25; // Rows to a view (`drawnIn`), and how much of a screen is drawn past each end of what shows.
const BATCH = 200; // Entries a search goes through at once.
// What a row says, a step under a doc's own text, as the list's rows have it.
const ROW_TEXT = 14,
  LINE = 20;
const PAD = 12,
  ROW_PAD = 6,
  GAP = 12,
  NAME_MAX = 150;
const TIME = figuresPx("12:59pm", TEXT);

const texts = new WeakMap(); // An entry -> all a search looks in, and the day that was, since "today" is in it.
function textOf(entry) {
  const day = dayOf(Date.now()),
    known = texts.get(entry);
  if (known?.day !== day)
    texts.set(entry, {
      day,
      text: [
        entry.title,
        entry.more,
        entry.last,
        entry.by,
        entry.repo,
        kindOf(entry.kind).says,
        dayWords(entry.at, Date.now()),
        ...entry.links,
      ]
        .filter(Boolean)
        .join("\n")
        .toLowerCase(),
    });
  return texts.get(entry).text;
}

const copyPicture = imageCopier("activity-images");

export class ActivityPage {
  constructor(cx) {
    this.onPage = onView(cx);
    this.views = new RowViews();
    this.log = new ActivityLog(DAYS, (entries) => this.listing(entries));
    this.copy = new ChatCopy();
    this.kind = localStorage.getItem("activity.kind") || null;
    this.opened = localStorage.getItem("activity.opened") || null;
    this.gists = new Gists({ read: (entry) => readTextFile(reportPath(entry)), find: finder(copyPicture, home()) });
    this.reports = new Map(); // An entry's report file -> its pieces, or null for one that's gone.
    this.reading = null; // The entry whose report is open under it.
    this.wanted = null; // The entry to open once the log is read.
    this.before = null; // Midnight after the newest day shown, or null for the latest.
    this.query = "";
    this.hits = null;
    this.turn = 0;
    this.finding = false;
    // Only the rows near the view are drawn. How tall each came out, and as what; the place the page was sent to; and
    // where each row stood in the last draw.
    this.pieces = Object.assign(new Pieces(), { ahead: AHEAD, most: MEASURED });
    this.heights = new Counted();
    this.drawnAs = new Map();
    this.anchor = null;
    this.stood = null;
    this.list = null;
    this.aim = null;
    this.pieces.strayed = () => {
      this.aim = null;
    }; // The part an entry asked for starts at, till all over it are measured.
    this.box = InputState.new({ placeholder: "Search activity" });
    this.finder = new FoldField(this.box);
    const typing = () => keeps.on(this.box, () => ({ page: ACTIVITY, box: "activity" }));
    this.box.on("change", (_e, cx) => this.search(this.box.value(), cx));
    for (const [event, on] of [
      ["focus", true],
      ["blur", false],
    ])
      this.box.on(event, (_e, cx) => {
        this.finding = on;
        if (on) typing();
        else {
          this.finder.left(cx);
          keeps.off(this.box);
        }
        cx.notify();
      });
  }

  any() {
    return this.log.entries.length > 0;
  }

  // Opens one entry, or only the entries of one kind, or as "shipped/<id>" one among those, for a press in a list that has only them.
  ask(id, report, cx) {
    if (id === "all" || kindOf(id)) return this.showKind(kindOf(id) ? id : null, cx);
    const [, kind, one] = /^(\w+)\/(.+)$/.exec(id) ?? [];
    this.wanted = kindOf(kind) ? { id: one, report, kind } : { id, report };
    this.find(cx);
  }
  find(cx) {
    // The log has grown since the search on screen.
    if (this.looked !== this.log.entries && searchWords(this.query).length) cx.spawn((cx) => this.look(cx));
    // Its session has closed again since the report on screen.
    const reading = this.reading && this.log.entries.find((one) => one.id === this.reading);
    if (reading) this.fetch(reading, cx);
    if (!this.wanted || !this.log.ready) return;
    const { id, report, kind = this.kind } = this.wanted,
      entry = this.log.entries.find((one) => one.id === id);
    this.wanted = null;
    if (!entry) return;
    this.latest();
    if (isElsewhere(projectIn(entry))) showOnly(null); // The sidebar lists every project's.
    if (!isOurs(projectIn(entry))) this.looseIn = only();
    this.pick(kind === entry.kind ? kind : null);
    this.open(id);
    if (report) this.read(entry, cx);
    this.scrollTo = id;
    cx.notify();
  }
  showKind(kind, cx) {
    this.latest();
    this.pick(kind);
    this.open(null); // It was opened for something else, and would stand open among these.
    this.toTop = true;
    cx.notify();
  }
  latest() {
    this.before = null;
    this.query = "";
    this.hits = null;
    this.turn += 1;
    this.box.set_value("");
  }
  // What's open, for the page to take along when it moves.
  place() {
    return { id: this.opened, report: Boolean(this.opened) && this.reading === this.opened };
  }
  open(id) {
    this.opened = id;
    this.reading = null;
    localStorage.setItem("activity.opened", id ?? "");
    this.gists.want(this.log.entries.filter((entry) => entry.id === id)); // At the press, so its words are there as it opens.
  }
  pick(kind) {
    this.kind = kind;
    this.aim = null;
    localStorage.setItem("activity.kind", kind ?? "");
  }

  read(entry, cx) {
    if (this.reading === entry.id) {
      this.reading = null;
      return;
    }
    this.reading = this.lastRead = entry.id;
    this.fetch(entry, cx);
  }
  fetch(entry, cx) {
    if (!entry.report || this.reports.has(entry.report)) return;
    this.reports.set(entry.report, undefined); // On its way.
    cx.spawn(async (cx) => {
      const text = await readTextFile(reportPath(entry)).catch(() => null);
      this.reports.set(entry.report, text == null ? null : pageOf(text).blocks);
      cx.notify();
    });
  }

  // A search covers every day kept, which are read as the first one starts.
  search(query, cx) {
    this.query = query;
    this.before = null;
    if (searchWords(query).length) cx.spawn((cx) => this.look(cx));
    else {
      this.hits = null;
      this.turn += 1;
    }
    cx.notify();
  }
  // Folds the search back to its icon. One with nothing typed leaves the page at the week it's on.
  clear(cx) {
    this.finder.shut();
    this.handBack?.(); // The page's own, for the keyboard to go to.
    if (!this.query) return cx.notify();
    this.box.set_value("");
    this.search("", cx);
  }
  // From a key, so it can be far down the page, and the box is at its top.
  openSearch(cx) {
    this.toTop = true;
    this.finder.open(cx);
  }
  // Goes through the log a little at a time and never as the page draws, since it can be thousands
  // long and Herdr stops a slow draw. What the last search found stays up until this one is done.
  async look(cx) {
    const turn = (this.turn += 1),
      words = searchWords(this.query),
      found = [];
    if (this.log.days < KEEP_DAYS) {
      this.log.days = KEEP_DAYS;
      await this.log.load(cx);
    }
    if (this.turn !== turn) return;
    const { entries } = this.log;
    this.looked = entries;
    for (let i = 0; i < entries.length; i += BATCH) {
      found.push(
        ...entries.slice(i, i + BATCH).filter((entry) => {
          const text = textOf(entry);
          return words.every((word) => has(text, word));
        }),
      );
      await cx.sleep(0);
      if (this.turn !== turn) return; // A newer search has started.
    }
    await ready(found.slice(0, SCREENFUL), cx); // Its words are there from its first draw.
    if (this.turn !== turn) return;
    this.hits = found;
    cx.notify();
  }

  // The project shown's, and what none is known for once its line was pressed, until another is picked.
  ours(entries) {
    return ours(entries, projectIn, this.looseIn === only());
  }
  // What of the log the page lists, from its top.
  listing(entries, before = this.before) {
    return this.ours(entries).filter(
      (entry) => (before === null || entry.at < before) && (!this.kind || entry.kind === this.kind),
    );
  }
  // The entries on this page, as whole days, and whether any are older. What a search finds takes as
  // many days as fit.
  week() {
    const all = this.ours(this.hits ?? this.log.entries),
      first = this.before ? all.findIndex((entry) => entry.at < this.before) : 0,
      from = first < 0 ? all.length : first,
      shown = [];
    let day = null,
      days = 0,
      whole = 0;
    for (let i = from; i < all.length; i++) {
      if (dayOf(all[i].at) !== day) {
        if (!this.hits && days === DAYS) break;
        day = dayOf(all[i].at);
        days += 1;
        whole = shown.length;
      }
      shown.push(all[i]);
      if (whole && shown.length > MOST) {
        shown.length = whole;
        break;
      }
    }
    return { shown, more: this.log.more || from + shown.length < all.length };
  }
  // Goes past days with nothing to show, which can hold only messages that never went out.
  earlier(cx) {
    const last = this.week().shown.at(-1),
      before = last ? new Date(last.at).setHours(0, 0, 0, 0) : this.before;
    const older = () => this.ours(this.log.entries).some((entry) => before === null || entry.at < before);
    cx.spawn(async (cx) => {
      do {
        this.log.days += DAYS;
        await this.log.load(cx);
      } while (this.log.more && !older());
      await ready(this.listing(this.log.entries, before).slice(0, SCREENFUL), cx);
      if (older()) this.goTo(before, cx);
      else cx.notify();
    });
  }
  goTo(before, cx) {
    this.before = before;
    this.toTop = true;
    cx.notify();
  }

  // ---- drawing

  // What the page lists, worked out again only once something it's from has changed, since a page being scrolled is drawn often.
  listed() {
    const from = [
      this.log.entries,
      this.log.more,
      this.hits,
      this.before,
      this.kind,
      isMany() && namesKey(),
      only(),
      this.looseIn,
    ];
    if (this.list?.from.every((one, i) => one === from[i])) return this.list;
    const { shown: all, more } = this.week(),
      kinds = KINDS.map((kind) => [kind, all.filter((entry) => entry.kind === kind.id).length]).filter(
        ([, count]) => count,
      );
    const kind = kinds.some(([one]) => one.id === this.kind) ? this.kind : null,
      shown = kind ? all.filter((entry) => entry.kind === kind) : all;
    const rows = [...Map.groupBy(shown, (entry) => dayOf(entry.at)).values()].flatMap((entries) => [
      { day: entries[0].at },
      ...entries,
    ]);
    this.usual = usualIn(this, "activity", shown.map(projectIn));
    // As wide as the longest name on the page, so the icons before them are one column.
    const namesPx = Math.min(
      NAME_MAX,
      Math.max(0, ...shown.map((entry) => textPx(whose(entry, this.usual), TEXT) + 2)),
    );
    // Its parts from the top: the page's head, each day's heading, each entry, and its foot. The entries under a day go in
    // blocks, counted from its end so a new entry leaves the full ones as they are.
    const parts = [
      { key: "head" },
      ...rows.map((row, i) =>
        row.day
          ? { key: `day-${dayOf(row.day)}`, day: row.day }
          : { key: `entry-${row.id}`, entry: row, last: !rows[i + 1] || Boolean(rows[i + 1].day) },
      ),
      { key: "foot" },
    ];
    for (let i = parts.length - 1, block = null; i > 0; i--) {
      if (!parts[i].entry) {
        block = null;
        continue;
      }
      if (!block || block.length === BLOCK) block = [];
      block.unshift(i);
      parts[i].block = block;
    }
    // Of the same days, and of the kind that's picked.
    const first = all.length && more ? new Date(all.at(-1).at).setHours(0, 0, 0, 0) : 0,
      loose = unplaced(this.hits ?? this.log.entries, projectIn).filter(
        (entry) =>
          entry.at >= first && (this.before === null || entry.at < this.before) && (!kind || entry.kind === kind),
      ).length;
    const keys = parts.map((part) => part.key);
    return (this.list = { from, all, more, kinds, kind, rows, namesPx, parts, loose, keys });
  }

  // `layout` is { left, column, tight, top, height } and `docs` has what the page does for a doc's
  // pictures: { picture(block, doc, cx), openPicture(image), framed(t, el, picture, doc) }.
  render(t, scroll, layout, docs, cx) {
    return this.views.drawing(cx, () => this.draw(t, scroll, layout, docs, cx));
  }
  draw(t, scroll, layout, docs, cx) {
    const { left, column, tight, top, height } = layout,
      { all, more, kinds, kind, rows, namesPx, parts, loose } = this.listed(),
      searching = Boolean(this.hits);
    this.live = running();
    this.namesPx = namesPx;
    const head = () =>
      v_flex()
        .w(column)
        .pt(top)
        .gap(tight ? 12 : 18)
        .child(
          h_flex()
            .flex_wrap()
            .gap(tight ? 12 : 24)
            .items_center()
            .justify_between()
            .child(
              div()
                .text_size(tight ? 24 : 30)
                .line_height(1.15)
                .font_semibold()
                .text_color(t.foreground)
                // The box opens over it where there's no room beside it.
                .when(tight && this.finder.isOpen(this.finding, this.query), (el) => el.opacity(0))
                .child("Activity"),
            )
            .when(this.log.entries.length > 0, (el) =>
              el.child(
                this.finder.draw(t, "activity-find", {
                  wide: tight ? column : 210,
                  focused: this.finding,
                  words: this.query,
                  tip: { title: "Search activity", keys: findKeys() },
                  note: searching ? String(this.ours(this.hits).length || "") : "",
                  clear: this.query ? (cx) => this.clear(cx) : undefined,
                }),
              ),
            ),
        )
        .when(this.log.ready && !searching && Boolean(only()) && !all.length && this.before === null, (el) =>
          el.child(
            div().text_size(16).line_height(1.45).text_color(t.muted).child(`Nothing from ${only()} this week.`),
          ),
        )
        .when(this.log.ready && !this.log.entries.length, (el) =>
          el.child(
            div()
              .text_size(16)
              .line_height(1.45)
              .text_color(t.muted)
              .child("What your agents ship, what you decide and what goes wrong shows up here."),
          ),
        )
        .when(kinds.length > 1, (el) =>
          el.child(
            h_flex()
              .flex_wrap()
              .gap(6)
              .child(this.chip(t, null, "All", all.length, !kind))
              .children(kinds.map(([one, count]) => this.chip(t, one.id, one.says, count, one.id === kind))),
          ),
        )
        .when(searching && !all.length, (el) =>
          el.child(
            div()
              .pt(tight ? 4 : 12)
              .child(
                div()
                  .text_size(ROW_TEXT)
                  .text_color(t.muted)
                  .child(`Nothing matches ${quoted(this.query)}${only() ? ` in ${only()}` : ""}`),
              )
              .child(
                h_flex()
                  .pt(12)
                  .child(textButton("activity-none", "Clear", t, (cx) => this.clear(cx))),
              ),
          ),
        )
        .when(this.before !== null, (el) =>
          el.child(
            h_flex().child(
              textButton("activity-latest", "Latest", t, (cx) => this.goTo(null, cx)).map(
                tipOn(t, "activity-latest", "Back to the newest day"),
              ),
            ),
          ),
        );
    const foot = () =>
      h_flex()
        .w(column)
        .pt(20)
        .pb(64)
        .gap(12)
        .when(loose > 0, (el) => {
          const shown = this.looseIn === only();
          return el.child(
            textButton(
              "activity-unplaced",
              shown ? `Hide the ${withNone(loose)}` : withNone(loose),
              t,
              (cx) => {
                this.looseIn = shown ? null : only();
                cx.notify();
              },
              null,
              true,
            ),
          );
        })
        .when(more, (el) =>
          el.child(
            textButton("activity-earlier", "Earlier", t, (cx) => this.earlier(cx)).map(
              tipOn(t, "activity-earlier", searching ? "Show older matches" : "Show the week before"),
            ),
          ),
        );
    const make = (t, part) =>
      part.entry
        ? this.entry(t, part.entry, part.last, layout, docs, cx)
        : part.day
          ? this.day(t, part.day, column)
          : part.key === "head"
            ? head()
            : foot();
    const list = this.near(
      t,
      scroll,
      make,
      left,
      docs.shows,
      [left, column, tight, this.namesPx, height, settings().zoom, codeFont()].join("|"),
      height,
      cx,
    );
    if (this.scrollTo) {
      const at = parts.findIndex((part) => part.key === `entry-${this.scrollTo}`);
      this.scrollTo = null;
      // Twice: a request made as the page is first drawn has no layout to go by yet. The day's heading
      // comes along where the entry is its first.
      if (at >= 0) this.aim = parts[rows[at - 2].day ? at - 1 : at].key;
      if (at >= 0)
        for (const ms of [0, 60])
          cx.timer.after(ms, (cx) => {
            this.goTop(scroll, this.stood.tops[rows[at - 2].day ? at - 1 : at], height);
            cx.notify();
          });
    }
    if (this.toTop) {
      this.toTop = false;
      this.aim = null;
      cx.timer.after(0, (cx) => {
        this.goTop(scroll, 0, height);
        cx.notify();
      });
    }
    return div()
      .relative()
      .size_full()
      .child(
        v_flex()
          .id("activity-list")
          .size_full()
          .overflow_y_scroll()
          .track_scroll(scroll)
          .on_scroll_wheel((_e, cx) => {
            this.anchor = this.aim = null;
            this.pieces.movedAt = Date.now();
            if (this.pieces.near(scroll.offset().y)) cx.notify();
          })
          .child(this.anchor ? scrollAnchor(this.anchor) : div().absolute().size(0)) // What the page scrolls to.
          .children(list),
      )
      .children(scrollBar(t, "activity-list", scroll));
  }
  goTop(scroll, top, height) {
    this.anchor = { top: Math.round(top), tall: scroll.viewport_size().height || height };
    this.pieces.goes(this.anchor.top);
    scroll.scroll_to_item(0);
  }
  // The parts near the view, and a space as tall as the rest. One nobody has drawn yet counts as a row of one line, and
  // is measured while the page holds still. `size` is what decides how tall all of them are.
  near(t, scroll, make, left, shows, size, height, cx) {
    const { heights, drawnAs } = this,
      { parts, keys } = this.listed(),
      zoom = settings().zoom ?? 1,
      y = scroll.offset().y,
      was = this.stood;
    const tall = (part) => heights.get(part.key) ?? (part.key.startsWith("entry-") ? LINE + 2 * ROW_PAD : 0);
    let tops = null,
      turn = null;
    const now = () => {
      if (turn !== heights.turn) {
        tops = topsOf(parts.map(tall));
        turn = heights.turn;
      }
      return tops;
    };
    if (this.sizedAs !== size) {
      this.sizedAs = size;
      drawnAs.clear();
    }
    const as = ({ key, entry }) =>
        !entry
          ? key
          : entry.id !== this.opened
            ? `${entry.change}|${titleOf(entry)}|${entry.more}`
            : `${this.reading === entry.id}|${this.gists.ready(entry)}|open|${entry.title}`,
      known = (i) => drawnAs.get(parts[i].key) === as(parts[i]) && heights.has(parts[i].key);
    // One above the view that came out another height would move what's being read, so the page goes along with it.
    const at = was && y > 0 ? pieceAt(was.tops, y) : 0,
      first = was?.keys[at];
    const aim = this.aim && this.anchor ? parts.findIndex(({ key }) => key === this.aim) : -1;
    if (aim >= 0) {
      const top = Math.max(
        0,
        Math.min(Math.round(now()[aim]), now().at(-1) - (scroll.viewport_size().height || height)),
      );
      if (Math.abs(top - this.anchor.top) >= 1) this.goTop(scroll, top, height);
      if (parts.every((_part, i) => known(i))) this.aim = null;
    } else if (at > 0 && first === parts[at]?.key && Math.abs(now()[at] - was.tops[at]) >= 1)
      this.goTop(scroll, now()[at] + y - was.tops[at], height);
    this.stood = { keys, tops: now() };
    // A shorter list than the one it was sent into would keep room for the old place.
    if (this.anchor) this.anchor.top = Math.max(0, Math.min(this.anchor.top, now().at(-1) - this.anchor.tall));
    const wanted = new Set(),
      { unseen } = this.pieces.draw(
        cx,
        t.motion,
        {
          now,
          known,
          rest: parts.some((_part, i) => !known(i)),
          views: [y, ...(this.anchor ? [this.anchor.top] : [])],
          keep: this.finder.isOpen(this.finding, "") ? [0] : [],
          tall: scroll.viewport_size().height || height,
          where: () => (shows() ? scroll.offset().y : null),
          bottom: () => scroll.content_size().height - scroll.viewport_size().height,
        },
        (i) => {
          wanted.add(i);
          return i;
        },
      );
    for (const i of unseen) wanted.delete(i);
    const line = (t, i) =>
      div()
        .id(`line-${LOADED}-${parts[i].key}`)
        .pl(left)
        .w_full()
        .flex_none()
        .on_size_change((size) => {
          heights.set(parts[i].key, size.height / zoom);
        })
        .child(make(t, parts[i]));
    const list = this.drawnIn(t, wanted, line, now, size);
    for (const i of [...wanted, ...unseen]) drawnAs.set(parts[i].key, as(parts[i]));
    return [
      ...list,
      ...(unseen.length
        ? [
            div()
              .id("unseen")
              .absolute()
              .top(0)
              .left(0)
              .w_full()
              .h(0)
              .overflow_hidden()
              .child(
                v_flex()
                  .absolute()
                  .top(0)
                  .left(0)
                  .w_full()
                  .children(unseen.map((i) => line(t, i))),
              ),
          ]
        : []),
    ];
  }
  // The parts asked for in order, with a space for each run left out. The rows go in as whole blocks, each a view of its own
  // that's drawn again only once something it shows has changed (row-views.js): a scroll draws the blocks it brings, and a hover
  // the one it's in. Its id is its rows, so other ones are never drawn as it was. A view for each row would cost Herdr more on every frame than it saves here. Adds what a block brings along to `wanted`.
  drawnIn(t, wanted, line, now, size) {
    const { parts } = this.listed(),
      list = [];
    // What a row's looks come from, or null for the open one, whose copy button changes by itself.
    const look = ({ entry, last }) =>
      entry.id === this.opened
        ? null
        : [
            entry.id,
            entry.kind,
            entry.at,
            titleOf(entry),
            whose(entry, this.usual),
            appOf(this.log.apps, entry, this.live)?.name,
            this.live.has(entry.by),
            last,
          ].join("|");
    for (const i of [...wanted]) for (const j of parts[i].block ?? []) wanted.add(j);
    for (let i = 0, from = 0; i <= parts.length; i++) {
      if (i < parts.length && !wanted.has(i)) continue;
      if (i > from)
        list.push(
          div()
            .id(`gap-${parts[from].key}`)
            .w_full()
            .flex_none()
            .h(now()[i] - now()[from]),
        );
      if (i === parts.length) break;
      const rows = parts[i].block,
        looks = rows?.map((j) => look(parts[j]));
      // A report draws pictures, menus and notices over the page, so its block is the page's own, and stays so once it's closed.
      if (rows?.some((j) => parts[j].entry.id === this.lastRead)) {
        list.push(...rows.map((j) => line(t, j)));
        i = rows.at(-1);
      } else if (rows) {
        list.push(
          this.views.row(
            t,
            `block-${rows.map((j) => parts[j].entry.id)}`,
            (t) =>
              v_flex()
                .w_full()
                .flex_none()
                .children(rows.map((j) => line(t, j))),
            { look: looks.includes(null) ? null : [size, ...looks].join("\n") },
          ),
        );
        i = rows.at(-1);
      } else list.push(line(t, i));
      from = i + 1;
    }
    return list;
  }

  chip(t, kind, label, count, on) {
    return lit(t, `activity-kind-${kind ?? "all"}`, h_flex(), on ? { color: NO_FILL } : more(t))
      .h(ROW)
      .px(10)
      .gap(6)
      .flex_none()
      .items_center()
      .cursor_pointer()
      .text_size(TEXT)
      .font_medium()
      .bg(on ? t.selected : t.hover)
      .text_color(on ? t.foreground : t.muted)
      .hover((s) => s.text_color(t.foreground)) // Filled, as Docs' are, and the picked one more.
      .on_click((_e, cx) => {
        this.pick(on ? null : kind);
        cx.notify();
      })
      .when(Boolean(kind), (el) => el.child(kindIcon(t, kind)))
      .child(label)
      .child(
        div()
          .text_color(on ? t.muted : t.dim)
          .child(figures(count, TEXT)),
      );
  }

  day(t, at, column) {
    const near = ["Today", "Yesterday"][daysAgo(at, Date.now())],
      [name, date] = near ? [near, longDay(at)] : longDay(at).split(", ");
    return h_flex()
      .w(column)
      .pt(26)
      .pb(8)
      .gap(8)
      .items_baseline()
      .text_size(14)
      .child(div().font_semibold().text_color(t.foreground).child(name))
      .child(div().text_color(t.dim).child(date));
  }

  // Its hover and its open fill reach past the column, so the text inside keeps the page's edge.
  entry(t, entry, last, layout, docs, cx) {
    const { column, tight } = layout,
      open = this.opened === entry.id,
      name = whose(entry, this.usual),
      hidden = leftOut(projectIn(entry), false, this.usual),
      id = `entry-${entry.id}`,
      text = ICON + GAP;
    const small = (el) => el.h(LINE).line_height(`${LINE}px`).flex_none().text_size(TEXT).text_color(t.dim),
      icon = harnessIcon(t, id, appOf(this.log.apps, entry, this.live), this.live.has(entry.by), id);
    const by = () =>
      small(h_flex())
        .gap(NAME_GAP)
        .items_center()
        .children(icon.length || tight ? icon : [div().w(ICON).flex_none()])
        .child(
          div()
            .id(`${id}-by`)
            .max_w(NAME_MAX)
            .when(!tight, (el) => el.w(this.namesPx))
            .truncate()
            .text_ellipsis_middle()
            .when(Boolean(hidden) || textPx(name, TEXT) + 2 > NAME_MAX, (el) =>
              el.map(tipOn(t, `${id}-by`, hidden ? { title: name, under: hidden } : name, { within: id })),
            )
            .child(name),
        ); // Cut in the middle, since names from one job start alike.
    const moment = momentTip(entry.at); // One with no session has no name to say its project on.
    const time = () =>
      small(figures(clock(entry.at), TEXT))
        .id(`${id}-time`)
        .map(tipOn(t, `${id}-time`, name || !hidden ? moment : { title: moment, under: hidden }, { within: id }));
    // Where the log cut its title short, an open one has the rest of it, from its report.
    const gist = open && this.gists.ready(entry) ? this.gists.of(entry) : null,
      said = gist ? this.gists.title(entry) : titleOf(entry);
    // What the title has, past the session and the time. The button's room is kept while it's closed, and it never turns
    // bold, so its lines break at the same words as it opens.
    const titlePx = column - text - (tight ? 0 : TIME + GAP + (name ? ICON + NAME_GAP + this.namesPx + GAP : 0));
    // Herdr lays out every box of every row on each frame, so a row has no box that only holds another.
    const title = () =>
      div()
        .text_size(ROW_TEXT)
        .line_height(`${LINE}px`)
        .text_color(t.foreground)
        .when(!open, (el) => el.pr(BESIDE_WORDS))
        .child(open ? this.copy.titled(t, `${id}-copy`, entry, said, { width: titlePx, size: ROW_TEXT }) : said);
    const row = lit(t, id, h_flex(), { color: open ? NO_FILL : t.hover, press: t.selected })
      .w(column + 2 * PAD)
      .px(PAD)
      .py(ROW_PAD)
      .gap(GAP)
      .items_start()
      .cursor_pointer()
      .on_click(() => this.onPage(() => this.open(open ? null : entry.id)))
      .child(
        h_flex()
          .id(`${id}-kind`)
          .h(LINE)
          .flex_none()
          .items_center()
          .map(tipOn(t, `${id}-kind`, kindOf(entry.kind).says, { within: id }))
          .child(kindIcon(t, entry.kind)),
      )
      .child(
        tight
          ? v_flex()
              .flex_1()
              .min_w(0)
              .child(title())
              .child(
                h_flex()
                  .gap(8)
                  .child(time())
                  .when(Boolean(name), (line) => line.child(by())),
              )
          : title().flex_1().min_w(0),
      )
      .when(!tight && Boolean(name), (el) => el.child(by()))
      .when(!tight, (el) => el.child(time().w(TIME).justify_end())); // At the end, so every row starts at the page's edge.
    // The line goes on past a title that wraps, and past an open one's story.
    const box = v_flex()
      .id(`${id}-box`)
      .relative()
      .ml(-PAD)
      .w(column + 2 * PAD)
      .rounded(RADIUS + 2)
      .children(joint(t, { last, top: ROW_PAD + (LINE - ICON) / 2, left: PAD }));
    if (!open) return box.child(row);
    this.gists.want([entry]); // One that was open before a reload.
    if (!this.gists.ready(entry)) return box.bg(t.hover).child(row); // A few ms, for its report.
    const width = column - text,
      report =
        entry.report &&
        linkTo(t, `${id}-report`, this.reading === entry.id ? "Hide report" : "Report", reportPath(entry), () =>
          this.onPage((cx) => this.read(entry, cx)),
        ).flex_none();
    // The report says the same at length, so it takes the story's place, but not how long it took.
    const reading = this.reading === entry.id;
    const took = tookLine(t, id, entry, Math.min(TOOK_ROOM, width));
    const says = reading
      ? []
      : story(t, id, entry, gist, { size: ROW_TEXT, high: ROW_TEXT * 1.5, room: width, past: said });
    const picture = !reading && fitted(t, this.gists.picture(entry), width);
    if (picture)
      says.push(
        opens(
          t,
          `opened-${id}`,
          this.gists.picture(entry),
          drawn(picture).rounded(RADIUS).border_1().border_color(t.border),
        ).w(picture.width),
      );
    const links = linkRow([report, ...linksOf(t, id, entry, this.live.get(entry.by)?.address)].filter(Boolean)).map(
      (el) => el.text_size(TEXT),
    );
    const inside = [...says, ...took, ...links, ...(reading ? [this.report(t, entry, width, layout, docs, cx)] : [])];
    return box
      .bg(t.hover)
      .child(row)
      .when(inside.length > 0, (el) =>
        el.child(
          v_flex()
            .pl(PAD + text)
            .pr(PAD)
            .pb(10)
            .gap(8)
            .text_size(ROW_TEXT)
            .line_height(1.5)
            .children(inside),
        ),
      );
  }

  // A report is kept without the sections a link to one needs. A file that's no doc does what it does in one.
  follow(link, docs, cx) {
    if (!link.startsWith("#")) follow(link, cx, () => docs.openFile(link.replace(/^~(?=[\\/])/, home()), cx));
  }

  report(t, entry, width, { height }, docs, cx) {
    const blocks = this.reports.get(entry.report),
      says = (words) => div().text_color(t.muted).child(words);
    const doc = { key: `report-${entry.id}`, path: reportPath(entry), hash: entry.report };
    return v_flex()
      .w(width)
      .mt(4)
      .pt(6)
      .border_t(1)
      .border_color(t.border)
      .when(blocks === null, (el) => el.child(says("The report isn't there any more.")))
      .children(
        (blocks ?? []).map((block, i) =>
          drawPiece(
            t,
            `${doc.key}|${i}`,
            blocks,
            i,
            { column: width, left: 0, height },
            {
              onLink: (url, cx) => this.follow(url, docs, cx),
              picture: (b) => docs.picture(b, doc, cx),
              openPicture: (image, cx) => docs.openPicture(image, cx, { doc, blocks, index: i }),
              pressPicture: docs.pressPicture,
              away: docs.away === `${doc.key}|${i}`,
              framed: (el, picture) => docs.framed(t, el, picture, doc),
            },
          ),
        ),
      );
  }
}
