// The Activity page: one day of the activity log, all of it, with the way to any other over it (activity-dates.js). A day is its stories (shared/stories.js), what you
// asked, picked and got under one title, and a busy one has them by the part of the app they're about, under the day in a few words. One
// kind, or a search, is a plain list. A row opens in place to its story, report and links.
// The sidebar's section has the newest few, and opens one here. shared/activity.js holds what the log says.

import { div, svg } from "gpui-kit";
import { InputState, h_flex, v_flex } from "gpui-base";
import { loggedBy } from "./logged-in.js";
import { checking, home, readTextFile, settings, window } from "herdr";
import { pressPull } from "./shared/open-pull.js";
import { KEEP_DAYS, KINDS, dayOf, kindOf } from "./shared/activity.js";
import { doneColor } from "./shared/work-states.js";
import { textPx, wordLines } from "./shared/lines.js";
import {
  ActivityLog,
  ChatCopy,
  ENDED_MS,
  entryMenu,
  SCREENFUL,
  appOf,
  follow,
  joint,
  kindIcon,
  linkRow,
  linksOf,
  replyTo,
  reportPath,
  story,
  whose,
  sinceLine,
} from "./shared/activity-view.js";
import { STANDS, running } from "./shared/asked-now.js";
import { NAME_GAP, iconPx } from "./shared/session-line.js";
import {
  askIn,
  isHere,
  isMany,
  leftOut,
  namesKey,
  only,
  here,
  projectIn,
  showOnly,
  usualIn,
} from "./shared/projects.js";
import { oneRead } from "./shared/one-read.js";
import { harnessIcon } from "./shared/app-icon.js";
import { glance, ready, titleOf } from "./shared/gist.js";
import { Gists } from "./shared/gist-view.js";
import { codeFont } from "./shared/code-font.js";
import { figures, figuresPx } from "./shared/figures.js";
import { forTheme, imageCopier } from "./shared/doc-images.js";
import { drawn, finder, fitted, opens } from "./shared/saved-picture.js";
import { pageOf, plain } from "./shared/markdown.js";
import { TOOK_ROOM, tookLine } from "./shared/took-view.js";
import { BESIDE_WORDS, Counted, Glide, Pieces, drawPiece, pieceAt, scrollAnchor, topsOf } from "./shared/page.js";
import { readingBody } from "./shared/reading-font.js";
import { hung, textButton } from "./shared/buttons.js";
import {
  TEXT,
  ROW,
  ICON,
  WORDS_TALL,
  lookOf,
  typeSize,
  textStyle,
  headlineLine,
  seenOver,
  BODY_TALL,
  LEAD_TALL,
  buttonSide,
  distance,
} from "./shared/look.js";
import { at as alpha, box as rect, down as gradient, solid } from "./shared/shapes.js";
import { ROWS, bar, block, fainter } from "./shared/skeleton.js";
import { Waits } from "./shared/waits.js";
import { saysIn } from "./shared/link-says.js";
import { madeOn } from "./shared/made-for-you.js";
import { decisionFrom } from "./shared/decided-place.js";
import { foldedSmall, isSmall, smallSays } from "./shared/small.js";
import { divided, isNews, lineDay, look, newestOf, since } from "./shared/new-since.js";
import { quoted } from "./shared/notice.js";
import { NO_FILL, foldArrow, lit, more } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { dayWords } from "./search-docs.js";
import { lineOf } from "./shared/found-line.js";
import { withMarks, wrapMarked } from "./shared/found-marks.js";
import { MOST_OF_THEM, Words, hasAll, isSlipped, look as search, spotsIn, typedIn } from "./shared/words.js";
import { clock, count, daysAgo, longDay, momentTip } from "./shared/format.js";
import { FoldField } from "./shared/fold-field.js";
import { findKeys } from "./shared/shortcut.js";
import { failureIn, needsWhy, takerOf, wantWhy, whoHas, whyOf } from "./shared/failures.js";
import { failureFoot, failureStory } from "./shared/failure-view.js";
import { RowViews, onView } from "./shared/row-views.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { down } from "./shared/stays-down.js";
import { kindsOn } from "./shared/today.js";
import {
  FIRST,
  SUMS_UP,
  holds,
  placesOf,
  restSays,
  shippedAs,
  storiesBy,
  inSlices,
  under as underPlace,
  wordsOn,
} from "./shared/stories.js";
import { dayRecap } from "./day-recap.js";
import {
  EVENT_IN,
  UNDER,
  dayHeadline,
  markFound,
  placeHead,
  quietLine,
  storyEvents,
  storyKey,
  storyUnder,
} from "./story-rows.js";
import { keeps } from "./keeps.js";
import { headGap, Calendar, viewsPx, titleFits, isView } from "./activity-calendar.js";
import { dateWords } from "./activity-dates.js";
import { later, midnight } from "./activity-week.js";
import { chooses, pretty } from "./shared/pretty.js";

// What the page shows instead of a doc's key. Those are paths, so none can be this.
export const ACTIVITY = "activity";
// How many days are read at a time, and how many matches of a search are on one page.
const DAYS = 7,
  MOST = 400;
const MINUTE = 60_000;
// What a day has of each kind, where it's only named, and what one with none of it says.
// What came to read is in its day, with no button of its own, since Docs lists what's unread (Tommy, 12/28).
const PICKS = KINDS.filter(({ id }) => id !== "read"),
  pickable = (kind) => (PICKS.some(({ id }) => id === kind) ? kind : null);
const SAYS = {
  shipped: { some: (n) => `${n} shipped`, none: "Nothing shipped" },
  decided: { some: (n) => `${n} decided`, none: "Nothing was decided" },
  wrong: { some: (n) => `${n} went wrong`, none: "Nothing went wrong" },
};
// How many stories make a day busy enough to sort by place.
const BUSY = 10;
// How far the pointer goes with the button down, in the window's px, before that's a drag and no press.
const SWEEP = 4;
const LOADED = Date.now(); // In each row's id, as in a doc's page: Herdr doesn't say the size of one it knew before a reload.
const ENOUGH = 20, // How far into a draw it still measures more, as a row there waits (row-views.js).
  MEASURED = 24; // Rows measured out of sight in one draw. They're drawn after they're picked, so the time that takes can't stop it.
const BLOCK = 8,
  AHEAD = 0.25; // Rows to a view (`drawnIn`), and how much of a screen is drawn past each end of what shows.
const SHORT_STORY = 8; // Up to this many entries, measure the whole story in the first frame.
const STEP_MS = 8; // How long the rows' words are read before Herdr gets a turn.
// What a row says, a step under a doc's own text, as the list's rows have it.
const ROW_TEXT = typeSize.lead,
  LINE = 20;
const TITLE = 36, // How tall the line with the page's name is.
  TITLE_TIGHT = 29;
const HEAD_UNDER = distance.groups, // From what stands over a day to the day.
  FADED = 0.5; // A kind the day has nothing of, which can still be picked.
const PAD = 12,
  ROW_PAD = 6,
  GAP = 12,
  NAME_MAX = 220; // About 34 letters, since no column is as wide as the longest.
const timePx = () => figuresPx("12:59pm", TEXT);

// A row is an entry of the log or a story of a few, and only a story has decisions.
const isStory = (row) => Boolean(row?.decisions);
// A row as the searches know it (shared/words.js). Its text is only what can be quoted.
const wordsIn = (row, key) => ({
  key,
  title: row.title,
  named: [
    row.by,
    row.repo,
    (kindOf(row.kind) ?? DONE).says,
    dayWords(row.at, Date.now()),
    ...(row.decisions ?? []).map(({ id, pick }) => id && `${id}${pick}`),
  ]
    .filter(Boolean)
    .join("\n"),
  text: [
    row.more,
    row.last,
    ...(row.links ?? []),
    ...(row.asks ?? []).flatMap(({ title, more }) => [title, more]),
    ...(row.decisions ?? []).flatMap(({ says, over, why, note, title }) => [
      title,
      says,
      why,
      note,
      ...over.map((one) => one.says),
    ]),
  ]
    .filter(Boolean)
    .join("\n\n"), // Each is quoted by itself.
  at: row.at,
  item: row,
});

// What a story is made of, and which of those a row that's one thing by itself is.
const inIt = ({ entries, decisions }) => [...entries, ...decisions],
  thingOf = (row) => (isStory(row) ? (inIt(row)[0] ?? row) : row);

// What was asked and done with nothing of its own to go live, like a question that was looked into.
const DONE = { says: "Done", icon: "mods/tc-docs/check.svg" };
// A request that went live with another change, so Shipped doesn't count it. It has the check, or there'd be more rockets than that says.
const wentAlong = (row) =>
  row.kind === "shipped" && isStory(row) && !row.entries.some((entry) => entry.kind === "shipped");
const kindTip = (row) =>
  wentAlong(row)
    ? { title: STANDS.get("live").says, under: "Part of another change" }
    : (kindOf(row.kind) ?? DONE).says;
const PICTURE_HIGH = 480,
  TELLING_MOST = 8000;
const NOTHING_TOLD = { names: false, stories: [], single: [] };
const copyPicture = imageCopier("activity-images");
const wideOf = ({ day, place }) => `${day}/${place}`;
// Whether it says something you didn't do yourself.
const hasNews = (row) => (isStory(row) ? row.entries.some(isNews) || row.asks.length > 0 : isNews(row));
// The entry an open story shows in full: the one that was asked for, else what it shipped last.
const mainOf = ({ entries }, id) =>
  entries.find((entry) => entry.id === id) ?? entries.find(({ kind }) => kind !== "wrong") ?? entries[0] ?? null;
// A story of one entry says no more than that does.
const alone = ({ entries, asks, decisions }) =>
  !asks.length && entries.length + decisions.length === 1
    ? (entries[0] ??
      (decisions[0].id ||
      decisions[0].why ||
      decisions[0].back ||
      decisions[0].entries.length > 1 ||
      decisions[0].entries[0].answers?.length > 1
        ? null
        : decisions[0].entries[0]))
    : null;
const isPicture = (link) => /^(?!https?:).*\.(?:png|jpe?g|gif|webp|mp4|m4v|mov|webm|mkv)$/i.test(link);
// A story as an entry, for copying it to a chat and for where it goes on to.
const asEntry = (tale, main = mainOf(tale)) => ({
  ...(main ?? { kind: tale.kind, at: tale.at, by: tale.by, report: "" }),
  id: tale.id,
  title: tale.title,
  more: tale.says,
  links: [
    ...new Set([
      ...(main?.links ?? []),
      ...tale.asks.flatMap(({ links }) => links).filter((link) => !isPicture(link)),
      ...tale.decisions.flatMap(({ entries }) => entries.flatMap(({ links }) => links)),
    ]),
  ],
});
const rowPart = (row) => ({ key: `entry-${(isStory(row) && alone(row)?.id) || row.id}`, row, lined: true });
// A line under a day's heading: a story or an entry, a place's name, what it folds away, or the day's small things.
const isRow = (part) => Boolean(part?.row || part?.place || part?.folded || part?.small);

const smallsIn = (stories) => smallSays(stories); // One for each row it opens to.

// Half of 200 recent reports fit in twelve wrapped lines. For the rest leave enough of the list to pick the next row.
const BRIEF = 12,
  PREVIEW = 5;
function reportPreview(blocks, width) {
  const { size } = readingBody();
  let lines = 0,
    end = 0;
  for (const block of blocks) {
    if (lines < PREVIEW + 1) end++;
    if (block.kind === "image") lines += BRIEF;
    else
      for (const line of block.text.split("\n")) {
        lines += Math.max(1, wordLines(plain(line), size, width, BRIEF + 1).length);
        if (lines > BRIEF) break;
      }
    if (lines > BRIEF) return blocks.slice(0, end);
  }
  return null;
}

// Keep the original, selectable Markdown for anything the summary would say again.
function underHeading(blocks, title, gist, width) {
  if (!blocks) return { gist, blocks, first: "", preview: null };
  const flat = (s) => s.trim().toLowerCase().replace(/\.$/, "");
  if (blocks[0]?.kind === "text" && flat(blocks[0].text) === flat(title)) blocks = blocks.slice(1);
  const preview = reportPreview(blocks, width);
  const first = (preview ?? blocks)
    .filter((b) => b.kind === "text")
    .map((b) => plain(b.text))
    .join("\n");
  const points = gist.points.filter(({ lead, words }) => !first.includes([lead, words].filter(Boolean).join(" ")));
  return { gist: { ...gist, points, unproven: preview ? gist.unproven : undefined }, first, blocks, preview };
}

export class ActivityPage {
  constructor(cx) {
    this.onPage = onView(cx);
    // For what a row starts that outlasts its own draw, like a picture being read. A row draws by itself after the page did, and the page's
    // own `cx` is over by then.
    this.cx = { spawn: (task) => this.onPage((cx) => cx.spawn(task), { quiet: true }) };
    this.waits = new Waits();
    this.views = new RowViews();
    this.log = new ActivityLog(
      DAYS,
      (entries) => this.listing(entries),
      (said, cx) => this.tell(said, cx),
      "the page",
    );
    this.words = new Words(); // Every row's, for the search (readWords).
    this.wasOpen = new Set(); // The stories that have been open, by their row.
    this.visit = null; // Where the line over what you've seen stands while the page is up (new-since.js).
    this.pointed = false; // Whether the pointer is over the list, even while scrolling.
    this.wide = new Set(); // The places that show all their stories, each by its day.
    this.copy = new ChatCopy();
    this.kind = pickable(localStorage.getItem("activity.kind"));
    this.opened = null; // The most recent one, for moving the page to another pane.
    this.reading = new Map(); // By entry, since a shipment or a filter can change which row contains it.
    this.glide = new Glide();
    this.gists = new Gists({
      read: (entry) => readTextFile(reportPath(entry)),
      find: finder(copyPicture, home()),
      parse: (text) => pageOf(text).blocks,
      visible: (entry) => this.reading.has(entry.id),
    });
    this.wanted = null; // The entry to open once the log is read.
    this.dayAt = null; // Midnight the day shown starts at, or null for today, whichever day that is by now.
    this.tried = null; // The day whose read failed, until a retry or a move elsewhere.
    this.preview = null;
    this.bringing = null;
    this.lead = null; // What the day before the one shown was about, and what that's from.
    this.before = null; // Midnight after the newest day of a search's matches, or null for the latest.
    this.query = "";
    this.hits = null; // What a search found, and `found` the same with nothing put together.
    this.found = null;
    this.turn = 0;
    this.finding = false;
    this.handBack = undefined; // The page's own, for the keyboard to go to.
    // And the way from a decision to where it's told whole, and from one made for you (main.js).
    this.toDecided = this.toMade = (_one) => null;
    // Only the rows near the view are drawn. How tall each came out, and as what; the place the page was sent to; and
    // where each row stood in the last draw.
    this.pieces = Object.assign(new Pieces(), { ahead: AHEAD, most: MEASURED });
    this.heights = new Counted();
    this.drawnAs = new Map();
    this.anchor = null;
    this.stood = null;
    this.list = null;
    this.aim = null;
    this.pinned = null;
    this.pieces.strayed = () => {
      this.aim = this.pinned = null;
    }; // The part an entry asked for starts at, till all over it are measured.
    this.calendar = new Calendar(this, cx);
    this.box = InputState.new({ placeholder: "Search activity" });
    this.finder = new FoldField(this.box);
    const typing = () => keeps.on(this.box, () => ({ page: ACTIVITY, box: "activity" }));
    this.box.on("change", (_e, cx) => this.search(this.box.value(), cx));
    for (const on of [true, false])
      this.box.on(on ? "focus" : "blur", (_e, cx) => {
        this.finding = on;
        if (on) typing();
        else {
          this.finder.left(cx);
          keeps.off(this.box);
        }
        cx.notify();
      });
  }

  // The log as stories, and as single things for a list or a search: each entry, but a decision once however often it was written down, and
  // what was done with no entry of its own.
  // All of it in the same slices, or the end of one job and the start of the next hold the window as one.
  tell(log, cx) {
    return inSlices(this.tellSteps(log), cx, !this.log.ready);
  }
  *tellSteps({ entries, asks, decisions, since, main: knownMain }) {
    const names = isMany() && namesKey(),
      { main, stories, decided } = yield* storiesBy({
        entries,
        asks,
        decisions,
        since,
        main: knownMain,
        projectOf: projectIn,
        askIn,
      });
    const single = [
      ...entries.filter(({ kind }) => kind !== "decided"),
      ...decided,
      ...stories.filter((one) => one.asks.length && !one.entries.length && !one.decisions.length),
    ].sort((a, b) => b.at - a.at);
    yield;
    const logged = yield* loggedBy(entries);
    return { main, names, stories, single, logged };
  }
  // The words that stand on a day, its recap or HQ's few, or null (wordsOn). A recap is of every project's work.
  saysOf(day, today = dayOf(Date.now()), log = this.log) {
    const { recap, ...few } = this.log.summaryOf(day, today, log.summaries) ?? {};
    return wordsOn(
      only() ? few : { ...few, recap },
      this.told(log).stories.filter((one) => one.day === day),
      day === today,
    );
  }
  // A recap as it's drawn over that day's `rows`. Each highlight says what it leads to, and the one that leads to the very first row is left out,
  // since that row is right under it.
  recapOf(recap, rows) {
    const { stories } = this.told(),
      storyOf = ({ link }) => stories.find((one) => holds(one, link)),
      isFirst = (story) => story === rows.find(({ row }) => row)?.row,
      highlights = (recap.highlights ?? []).flatMap((one) => {
        const story = storyOf(one);
        // Its icon is what it leads to: a failure keeps its own, though its story ended well.
        const kind = story?.entries.find(({ id }) => id === one.link)?.kind ?? story?.kind;
        if (story) return isFirst(story) ? [] : [{ ...one, story: story.id, kind }];
        return [/[/\\]/.test(one.link) ? one : { says: one.says }]; // One it doesn't know leads nowhere.
      });
    return { ...recap, highlights };
  }
  // The same as last worked out, and again soon when a session's project was learned since.
  told(log = this.visibleLog) {
    const made = log.made ?? NOTHING_TOLD;
    // The app can end one partway, on a busy PC, and then it never says it's done.
    const under = this.telling && Date.now() - this.telling < TELLING_MOST;
    if (log.made && made.names !== (isMany() && namesKey()) && !under) {
      this.telling = Date.now();
      this.onPage((cx) =>
        cx.spawn(async (cx) => {
          const now = await this.tell(log === this.log ? log : { ...log, main: this.log.made?.main }, cx).finally(
            () => {
              this.telling = null;
            },
          );
          if (log.made === made) log.made = now;
          cx.notify();
        }),
      );
    }
    return made;
  }

  any() {
    return this.log.entries.length > 0;
  }

  // Opens one entry, or only the entries of one kind, or the "week" or "month", or as "shipped/<id>" one among those, for a press in a list that has only them.
  // `day` is the one a page that moved was on, which can be before what a new page reads.
  ask(id, report, cx, day = null) {
    if (isView(id)) {
      this.calendar.show(id);
      return cx.notify();
    }
    if (id === "all" || kindOf(id)) return this.showKind(kindOf(id) ? id : null, cx);
    const [, kind, one] = /^(\w+)\/(.+)$/.exec(id) ?? [];
    this.wanted = kindOf(kind) ? { id: one, report, kind } : { id, report, day };
    if (day !== null) this.dayAt = this.asDay(day);
    this.find(cx);
  }
  find(cx) {
    // The log has grown since the search on screen.
    if ((this.looked !== this.log.entries || this.lookedIn !== only()) && typedIn(this.query).length)
      cx.spawn((cx) => this.look(cx));
    if (!this.wanted || !this.log.ready) return;
    if (this.wanted.newest) {
      const { newest } = this.wanted;
      this.wanted = null;
      this.toNewest(newest);
      return cx.notify();
    }
    const { id, report, kind = this.kind, day } = this.wanted;
    if (day != null && this.coming()) return; // It's looked for once that day is read.
    // What was open can be a story too, which goes by an id of its own once it has more than one entry.
    const findIn = (log) =>
      log.entries.find((one) => one.id === id) ?? this.told(log).stories.find((one) => one.id === id);
    let entry = findIn(this.visibleLog);
    if (!entry && this.visibleLog !== this.log) {
      entry = findIn(this.log);
      if (entry) this.stopDay();
    }
    if (!entry && (this.reaching || (this.log.more && !(this.log.shownDays >= KEEP_DAYS)))) return this.reachBack(cx);
    this.wanted = null;
    if (!entry) return;
    if (!isHere(projectIn(entry))) showOnly(null); // The sidebar lists every project's.
    // Its kind's list has each thing once, so one another session's row stands for, or a question sent back, is only among all of them.
    const among = !isStory(entry) && kind === entry.kind && this.isListed(entry) ? kind : null;
    const story = !among && this.told().stories.find((one) => holds(one, id));
    this.latest();
    if (story) {
      this.unfold(story);
    }
    this.dayAt = this.asDay((story || entry).at);
    this.pick(among);
    this.open(id, report);
    this.scrollTo = id;
    cx.notify();
  }
  // For one that's older than the days read. `find` runs again as the log comes in, with `wanted` as it is by then.
  reachBack(cx) {
    if (this.reaching) return;
    this.reaching = true;
    cx.spawn(async (cx) => {
      this.log.days = KEEP_DAYS;
      await this.log.load(cx).finally(() => (this.reaching = false));
      this.find(cx);
    });
  }
  isListed({ id, kind, at }) {
    const on = kindsOn(
      this.ours(this.visibleLog.entries),
      this.ours(this.told().single).filter((row) => row.kind === "decided"),
      at,
    );
    return on[kind].some((row) => (isStory(row) ? holds(row, id) : row.id === id));
  }
  // The newest day that has any of it, since a list elsewhere can show what's from before today.
  showKind(kind, cx) {
    this.latest();
    this.pick(kind);
    this.wanted = null;
    // A command can come before the log is read, and it's found then.
    if (kind && this.log.ready) this.toNewest(kind);
    else if (kind) this.wanted = { newest: kind };
    this.open(null); // It was opened for something else, and would stand open among these.
    this.toTop = true;
    cx.notify();
  }
  toNewest(kind) {
    this.dayAt = this.asDay(this.newestBefore(later(Date.now(), 1), kind) ?? Date.now());
  }
  latest() {
    this.calendar.show("day");
    this.dayAt = null;
    this.before = null;
    this.query = "";
    this.hits = null;
    this.turn += 1;
    this.box.set_value("");
  }
  // What's open, for the page to take along when it moves.
  place() {
    const { view, month, end } = this.calendar,
      isOther = view === "day" && this.dayAt !== null;
    // One left open on another day isn't on screen, so it's not what to go to.
    const shown = view === "day" && this.log.ready ? this.listed().parts : null;
    const opened = [...this.reading.values()];
    const reading = opened
      .filter(({ id }) => !shown || shown.some(({ row }) => (isStory(row) ? holds(row, id) : row?.id === id)))
      .map(({ id, all }) => ({ id, all }));
    const last = reading.at(-1);
    const id = last && last.id === opened.at(-1).id ? this.opened : (last?.id ?? null);
    return {
      id,
      report: Boolean(last?.all),
      ...(reading.length && { reading, kind: this.kind, wide: [...this.wide] }),
      ...(id && isOther && !this.hits && { day: this.dayAt }),
      ...((view !== "day" || (isOther && !id)) && {
        view,
        from: view === "month" ? month.start : view === "week" ? end : this.dayAt,
      }),
    };
  }
  take({ id, report, view, from, day, reading, kind, wide }, cx) {
    if (reading) {
      this.pick(kind);
      this.opened = id;
      for (const key of wide) this.wide.add(key);
      for (const row of reading) this.reading.set(row.id, { id: row.id, all: row.all });
    }
    if (view) this.calendar.goOn(view, from ?? null, cx);
    else if (id) this.ask(id, report, cx, day);
  }
  open(id, all = false) {
    this.pinned = null;
    this.glide.stop();
    this.opened = id;
    if (!id) return this.reading.clear();
    const story = this.told().stories.find((one) => holds(one, id));
    const main = story && !this.kind ? mainOf(story, id) : this.visibleLog.entries.find((entry) => entry.id === id);
    const chosen = main?.id ?? id;
    const selection = this.reading.get(chosen) ?? { id: chosen, all: false };
    if (all) selection.all = true;
    this.reading.delete(chosen);
    this.reading.set(chosen, selection);
    if (main) this.gists.want([main]);
  }
  // The summary and report come from one read. While it runs, show the log's words immediately.
  summaryOf(entry, selection) {
    this.gists.want([entry]);
    const current = this.gists.forShipped(entry);
    // Only a report already on screen can stand in while this entry is being updated.
    if (current) selection.last = current;
    const shown = current ?? selection.last;
    return {
      gist: shown?.gist ?? glance(entry),
      title: shown ? this.gists.title(entry) : titleOf(entry),
      picture: shown?.picture,
      blocks: shown?.blocks,
    };
  }
  pick(kind) {
    const next = pickable(kind);
    if (this.kind !== next) this.stopDay();
    this.kind = next;
    this.aim = null;
    localStorage.setItem("activity.kind", this.kind ?? "");
  }

  // A search covers every day kept, which are read as the first one starts.
  search(query, cx) {
    this.stopDay();
    this.query = query;
    this.before = null;
    const isAsked = typedIn(query).length > 0;
    if (isAsked) this.calendar.view = "day"; // What it finds is a list.
    if (isAsked) cx.spawn((cx) => this.look(cx));
    else {
      this.hits = null;
      this.turn += 1;
    }
    cx.notify();
  }
  // Folds the search back to its icon. The page is at the day it was on.
  clear(cx) {
    this.finder.shut();
    this.handBack?.();
    if (!this.query) return cx.notify();
    this.box.set_value("");
    this.search("", cx);
  }
  // From a key, so it can be far down the page, and the box is at its top.
  openSearch(cx) {
    this.toTop = true;
    this.finder.open(cx);
  }
  // The words of every row, read a little at a time and never as the page draws, since the log can be thousands long and Herdr stops a slow
  // draw. Only what's new since the last time is read again. False once `isOver`.
  async readWords(cx, isOver) {
    const { single, stories } = this.told(this.log),
      day = dayOf(Date.now()); // "today" is among a row's words.
    if (this.worded?.stories === stories && this.worded.day === day) return true;
    const keys = new Set(),
      { words } = this,
      told = new Set(stories);
    let began = Date.now();
    for (const row of [...single, ...stories]) {
      let key = `${told.has(row) ? "story" : "row"} ${row.id}`; // A decision by itself has the shape of a story too.
      while (keys.has(key)) key += "+"; // An old line's id can be there twice.
      keys.add(key);
      for (const _step of words.adding(wordsIn(row, key))) {
        if (Date.now() - began < STEP_MS) continue;
        await cx.sleep(0);
        if (isOver()) return false;
        began = Date.now();
      }
      if (Date.now() - began < STEP_MS) continue;
      await cx.sleep(0);
      if (isOver()) return false;
      began = Date.now();
    }
    words.keepOnly(keys);
    this.worded = { stories, day };
    return true;
  }
  // What the last search found stays up until this one is done.
  async look(cx) {
    const turn = (this.turn += 1),
      { query } = this;
    if (this.log.days < KEEP_DAYS || (this.log.more && this.log.shownDays < KEEP_DAYS)) {
      this.log.days = Math.max(this.log.days, KEEP_DAYS);
      await this.log.load(cx);
    }
    if (this.turn !== turn) return;
    this.looked = this.log.entries;
    this.lookedIn = only();
    if (!(await this.readWords(cx, () => this.turn !== turn))) return;
    const { words } = this,
      isHere = this.lookedIn && new Set(this.ours([...words.things.values()].map(({ item }) => item))),
      said = search(
        query,
        [words],
        isHere && {
          among: { has: (key) => isHere.has(words.things.get(key).item) },
          might: () => false,
          has: () => false,
        },
      ),
      all = said.by[0],
      sure = all.filter((hit) => !isSlipped(hit)), // A list by day can't have the slips after the rest.
      hits = new Map((sure.length ? sure : all).map(({ thing }) => [thing.item, thing]));
    // Keep a story when no single entry matches, even without a request: the words can span a change and a decision.
    // A matching request title stands for its entries too, unless it's also the session's name.
    const isTale = (row) => hits.get(row).key.startsWith("story "),
      things = [...hits.keys()].filter((row) => !isTale(row)),
      its = new Set(things.map(thingOf)),
      isTitled = ({ asks, by }) => asks.some(({ title }) => hasAll(title, said)) && !hasAll(by, said),
      hasAny = (one) => inIt(one).some((thing) => its.has(thing)),
      tales = [...hits.keys()].filter((one) => isTale(one) && (isTitled(one) || !hasAny(one)));
    const told = new Set(tales.flatMap(inIt)),
      newest = (a, b) => b.at - a.at,
      found = [...things, ...tales.filter((one) => !hasAny(one))].sort(newest);
    await ready(found.filter((row) => !isStory(row)).slice(0, SCREENFUL), cx); // Its words are there from its first draw.
    if (this.turn !== turn) return;
    // By its kind each thing is there by itself, as with no search.
    this.found = found;
    this.said = { ...said, query, hits };
    this.hits = [...things.filter((row) => !told.has(thingOf(row))), ...tales].sort(newest);
    cx.notify();
  }

  // What a search found of the row: where it is in some words, and the line that has it, for a row that shows none of it.
  foundIn(row) {
    const { said } = this,
      thing = said.hits.get(row);
    return { spotsOf: (text) => spotsIn(text, said), line: () => thing && lineOf(thing, said) };
  }
  // Those of the lane or project shown.
  ours(entries) {
    return here(entries, projectIn);
  }
  // What of the log the page lists, from its top.
  listing(entries) {
    const [from, to] = this.hits ? [0, this.before ?? Infinity] : this.span();
    return this.ours(entries).filter(({ at, kind }) => at >= from && at < to && (!this.kind || kind === this.kind));
  }
  // Matches of a search as whole days, as many as fit on a page, and whether any are older.
  matches() {
    const all = this.ours(this.found),
      first = this.before ? all.findIndex((entry) => entry.at < this.before) : 0,
      from = first < 0 ? all.length : first,
      shown = [];
    let day = null,
      whole = 0;
    for (let i = from; i < all.length; i++) {
      if (dayOf(all[i].at) !== day) {
        day = dayOf(all[i].at);
        whole = shown.length;
      }
      shown.push(all[i]);
      if (whole && shown.length > MOST) {
        shown.length = whole;
        break;
      }
    }
    return { all: shown, more: this.log.more || from + shown.length < all.length };
  }

  // ---- the day shown

  shownDay() {
    return this.dayAt ?? midnight(Date.now());
  }
  span(at = this.shownDay()) {
    return [at, later(at, 1)];
  }
  // A time as the day it's on, or null for today.
  asDay(at) {
    return daysAgo(at, Date.now()) <= 0 ? null : midnight(at);
  }
  // A correction can regroup the day. Keep the rows under the pointer and any open report until they're left.
  get visibleLog() {
    const { log, preview } = this;
    return preview &&
      preview.since === this.dayAt &&
      ((this.tried !== this.dayAt && log.more && log.since > this.dayAt) || this.pointed || this.reading.size) &&
      this.calendar.view === "day" &&
      !this.hits
      ? preview
      : log;
  }
  isIn(at) {
    return !this.log.more || this.log.since <= at || (this.visibleLog !== this.log && this.dayAt === midnight(at));
  }
  // Whether the day shown is still to come, or couldn't be read.
  coming() {
    return this.log.ready && !this.hits && !this.isIn(this.shownDay()) && !this.isMissing();
  }
  isMissing() {
    const at = this.shownDay();
    return !this.bringing && this.visibleLog === this.log && (this.tried === at || this.log.lost.has(dayOf(at)));
  }
  // The days the log has read anything of, for what can be picked in the small month.
  daysKnown() {
    const { single, stories } = this.told(this.log);
    return new Set([...this.ours(single).map(({ at }) => dayOf(at)), ...this.ours(stories).map(({ day }) => day)]);
  }
  // When the last thing before `at` was, or the last of one kind, as far as the log has been read.
  newestBefore(at, kind = null) {
    const { single, stories } = this.told(this.log),
      // The newest is first, so it stops at the one it's after instead of going through months of them.
      last = (rows) =>
        rows.find((row) => row.at < at && (!kind || (row.kind === kind && !row.back)) && this.ours([row]).length)?.at ??
        0;
    return oneRead(() => Math.max(last(single), kind ? 0 : last(stories))) || null;
  }
  // Whether the arrows have somewhere to go. Every draw asks.
  steps() {
    if (this.hits || !this.log.ready) return { before: false, after: false };
    return { before: this.log.more || !this.listed().isFirst, after: this.dayAt !== null };
  }
  // Goes to the day `at` is on, with what's picked still picked.
  goDay(at, cx) {
    this.stopDay();
    this.wanted = null; // What was still looked for on another day.
    this.dayAt = this.asDay(at);
    this.open(null);
    this.toTop = true;
    this.bring(cx);
    cx.notify();
  }
  stopDay() {
    this.bringing = this.preview = this.tried = null;
  }
  // A draw asks again in case Herdr stopped the task partway.
  bring(cx) {
    const at = this.shownDay(),
      { log } = this;
    if (this.preview && this.visibleLog !== this.preview) this.preview = null;
    if (!log.ready || this.isIn(at)) return;
    this.readDay(at, false, cx);
  }
  // Once the day has drawn, read far enough to name the previous day and cover the next few presses.
  finishDay(cx) {
    const at = this.shownDay();
    if (!this.log.more || this.log.since < at || !this.isIn(at)) return;
    this.readDay(at, true, cx);
  }
  readDay(at, wider, cx) {
    if (this.calendar.view !== "day" || this.hits || typedIn(this.query).length) return;
    if (this.tried === at || (this.bringing?.at === at && Date.now() - this.bringing.began < ENDED_MS)) return;
    const request = (this.bringing = { at, began: Date.now() }),
      current = () => this.bringing === request && this.shownDay() === at && this.calendar.view === "day",
      checkDay = () => {
        if (!current()) throw new Error("Left the day");
      };
    const start = (host) => {
      if (!current()) return;
      host.spawn(async (cx) => {
        // A native file read can't be recalled. Stop as soon as it returns, or at the next break in the work.
        const reading = {
          requestedDay: dayOf(at),
          checkDay,
          sleep: async (ms) => {
            await cx.sleep(ms);
            checkDay();
          },
          notify: () => cx.notify(),
          spawn: (task) => cx.spawn(task),
        };
        try {
          if (wider) await this.calendar.reach(later(at, -DAYS), reading);
          else {
            const day = await this.log.day(at, reading);
            if (current()) this.preview = day;
          }
        } catch {
          if (current()) this.tried = at;
        } finally {
          if (current()) {
            this.bringing = null;
            this.find(cx);
            cx.notify();
          }
        }
      });
    };
    if (wider) cx.timer.after(0, start);
    else start(cx);
  }
  // Tries a day that couldn't be read once more. Where only its own file wouldn't open, the log has been read past it already.
  again(cx) {
    this.tried = null;
    if (!this.isIn(this.shownDay())) return this.bring(cx);
    cx.spawn(async (cx) => {
      await this.log.load(cx);
      cx.notify();
    });
  }
  // What the day that starts at `at` was about, in a few words. Worked out in a timer, since a draw has no time for it.
  leadOf(at, cx) {
    const from = [at, this.log.entries, this.log.summaries, this.told(), only()],
      isNow = this.lead?.from.every((one, i) => one === from[i]);
    if (!isNow && !this.leading) {
      this.leading = true;
      cx.timer.after(0, (cx) => {
        this.leading = false;
        this.lead = { from, says: this.calendar.month.digest(dayOf(at))?.says ?? "" };
        cx.notify();
      });
    }
    return this.lead?.from[0] === at ? this.lead.says : "";
  }
  // Today is another day once midnight has passed, with nothing else to draw the page then. It looks each minute, since a timer stands still
  // while the computer sleeps.
  overnight(shows, cx) {
    if (this.watchesDay || checking()) return;
    this.watchesDay = true;
    const day = dayOf(Date.now()),
      left = later(Date.now(), 1) - Date.now();
    cx.timer.after(Math.min(MINUTE, left + 50), (cx) => {
      this.watchesDay = false;
      if (!shows()) return;
      if (dayOf(Date.now()) === day) this.overnight(shows, cx);
      else cx.notify();
    });
  }
  // Older matches of a search, or the last day before this one that has something of what's picked, which can be further back than was read.
  earlier(cx) {
    if (this.hits) {
      const last = this.matches().all.at(-1);
      return this.goTo(last ? midnight(last.at) : this.before, cx);
    }
    const at = this.shownDay(),
      { kind, turn } = this,
      older = () => this.newestBefore(at, kind),
      // You went on to another day meanwhile, or to another list.
      isLeft = () => this.shownDay() !== at || this.kind !== kind || this.turn !== turn || this.calendar.view !== "day";
    if (older() !== null) return this.goDay(older(), cx);
    cx.spawn(async (cx) => {
      do {
        this.log.days += DAYS;
        await this.log.load(cx);
      } while (!isLeft() && this.log.more && older() === null);
      if (isLeft()) return cx.notify();
      if (older() !== null) this.goDay(older(), cx);
      else cx.notify();
    });
  }
  // From the week or the month: a day at the top of the page, or one of its stories, open.
  toDay(at, cx) {
    this.latest();
    this.pick(null);
    this.goDay(at, cx);
  }
  // From a highlight of the day's recap: its story in the list, or the doc or page it's of.
  toHighlight({ link, story }, docs, cx) {
    const its = story && this.told().stories.find((one) => holds(one, link));
    if (its) this.toStory(its, cx);
    else this.follow(link, docs, cx);
  }
  // So its row is there: what its place folds away, or its day's small things.
  unfold(story) {
    const those = this.ours(this.told().stories).filter(({ day }) => day === story.day),
      place = placesOf(those).find(({ stories }) => stories.includes(story))?.name;
    if (place) this.wide.add(wideOf({ day: story.day, place }));
    if (this.isSmall(story)) this.wide.add(`small-${story.day}`);
  }
  // A story that's only small things you asked for, with nothing that came of them but the answer.
  isSmall(row) {
    return (
      isStory(row) &&
      row.asks.length > 0 &&
      !row.entries.length &&
      !row.decisions.length &&
      row.asks.every((ask) => isSmall(ask, this.visibleLog.entries))
    );
  }
  toStory(story, cx) {
    this.latest();
    this.dayAt = this.asDay(story.at);
    this.unfold(story);
    this.pick(null);
    this.open(story.id);
    this.scrollTo = story.id;
    cx.notify();
  }
  // What a press on the page's name goes to, for the row over it: what's newest in the view you're in, at its top. Null when that's up.
  // `isDown` says whether a scroll has left the top.
  frontSays(scroll, isDown) {
    const { view, end, month } = this.calendar;
    if (this.query) return "All activity";
    if (view === "day" ? this.dayAt !== null : (view === "week" ? end : month.start) !== null)
      return { day: "Back to today", week: "Back to this week", month: "Back to this month" }[view];
    return isDown(view === "day" ? scroll : this.calendar.scroll) ? "Back to the top" : null;
  }
  toFront(cx) {
    this.clear(cx);
    this.calendar.scroll.scroll_to_item(0);
    this.calendar.home(cx);
  }
  goTo(before, cx) {
    this.before = before;
    this.toTop = true;
    cx.notify();
  }

  // Where the line stands. It's settled as the page opens and moves only once you've been away, and then not under the pointer: it waits until
  // that's off the list or scrolls it.
  lineAt() {
    if (!this.visit && this.log.ready && window()?.active) look(Date.now(), newestOf(this.log.entries));
    const { visit = null, line = null } = since() ?? {};
    if (this.visit?.visit !== visit && !(this.visit && this.pointed && this.visit.line !== line))
      this.visit = { visit, line };
    return this.visit.line;
  }
  points(on, cx) {
    this.pointed = on;
    if (!on && (this.preview || (this.visit && this.visit.visit !== since()?.visit))) cx.notify();
  }
  left(cx) {
    this.stopDay();
    this.hovering = null;
    this.open(null);
    this.wasOpen.clear();
    this.wanted = this.scrollTo = this.aim = this.anchor = null;
    this.visit = null;
    this.pointed = false;
    for (const menu of [this.calendar.dates, this.calendar.recap]) if (menu.open) menu.setOpen(false, cx);
    this.views.leave(cx);
  }

  // ---- drawing

  // What the page lists, worked out again only once something it's from has changed, since a page being scrolled is drawn often.
  listed() {
    const today = dayOf(Date.now());
    const from = [
      today,
      this.log.entries,
      this.log.more,
      this.hits,
      this.before,
      this.kind,
      isMany() && namesKey(),
      only(),
      this.log.summaries,
      [...this.wide].join(),
      this.told(),
      !this.hits && !this.kind ? this.lineAt() : null,
      this.dayAt,
      this.coming(),
      this.isMissing(),
    ];
    if (this.list?.from.every((one, i) => one === from[i])) return this.list;
    const searching = Boolean(this.hits),
      [starts, ends] = this.span(),
      on = dayOf(starts),
      within = ({ at }) => at >= starts && at < ends;
    const { all, more } = searching
        ? this.matches()
        : { all: this.ours(this.told().single.filter(within)), more: this.log.more },
      days = searching ? new Set(all.map((row) => dayOf(row.at))) : new Set([on]),
      found = this.kindsBy(all),
      told = searching ? [] : this.ours(this.told().stories.filter(({ day }) => day === on)),
      // A decision goes by its session's project and its story by where that shipped to, so a day can have only the decision in this one.
      alone = searching || told.length ? [] : KINDS.flatMap(({ id }) => found.flatMap((kinds) => kinds[id])),
      // What All shows: a day's stories, and in a search what it found, where a request stands for what's in it.
      whole = searching
        ? this.ours(this.hits).filter((row) => days.has(dayOf(row.at)))
        : told.length
          ? told
          : alone.sort((a, b) => b.at - a.at),
      // Each number is how many rows its press shows, and one kind's are single entries.
      many = whole.length,
      // A day has every kind over it, also those it has nothing of, so they stand still as you go from day to day.
      kinds = PICKS.filter(({ id }) =>
        searching ? found.some((kinds) => kinds[id].length) : this.log.entries.length > 0,
      ).map((kind) => [kind, found.reduce((sum, kinds) => sum + kinds[kind.id].length, 0)]);
    const kind = kinds.some(([one]) => one.id === this.kind) ? this.kind : null,
      byStory = !kind && !searching;
    const shown = kind ? found.flatMap((kinds) => kinds[kind]) : whole;
    // The last day before it that has any of what's picked, for the way on.
    const older = searching ? null : this.newestBefore(starts, kind),
      isFirst = !searching && !more && (kind ? this.newestBefore(starts) : older) === null;
    // What's new comes first, over the line, and what you've seen is sorted as it always is.
    const line = byStory ? this.lineAt() : null,
      lined =
        line && shown.some((row) => row.at > line && hasNews(row))
          ? lineDay([on, ...(older === null ? [] : [dayOf(older)])], line)
          : null;
    const rows = [...Map.groupBy(shown, (row) => dayOf(row.at)).entries()].flatMap(([day, those]) => {
      const { fresh, seen: some } = divided(those, day === lined ? line : null);
      return [
        ...(searching ? [{ key: `day-${day}`, day: those[0].at, many: kind ? those.length : 0 }] : []),
        ...(day === lined ? [...fresh.map(rowPart), { key: `since-${line}`, since: line }] : []),
        ...(byStory ? this.quieted(day, some) : some.map(rowPart)),
      ];
    });
    const words = byStory ? this.saysOf(on, today, this.visibleLog) : null,
      summary = words?.recap
        ? { recap: this.recapOf(words.recap, rows), day: on }
        : shown.length >= SUMS_UP
          ? words
          : null;
    if (summary) rows.unshift({ key: `summary-${on}`, summary });
    this.usual = usualIn(this, "activity", shown.map(projectIn));
    // Its parts from the top: the page's head, each day's heading, each entry, and its foot. The entries under a day go in
    // blocks, counted from its end so a new entry leaves the full ones as they are.
    const isNone = !searching && !rows.length && this.log.entries.length > 0 && !this.coming(),
      // Those have no entry of their own until you change one.
      forYou = kind === "decided" && !searching && !this.isMissing() ? (madeOn(starts)?.made ?? []) : [],
      made =
        forYou.length > 0 &&
        `${isNone ? count(forYou.length, "was", "were") : count(forYou.length, "more was", "more were")} decided for you`,
      none = isNone && !made && this.noneSays(kind);
    const parts = [
      { key: "head" },
      ...(none ? [{ key: `none-${none}`, none }] : []),
      ...(made ? [{ key: `made-${made}-${forYou.map(({ key }) => key).join()}`, made, forYou }] : []),
      ...rows.map((part, i) => (part.row ? { ...part, last: !part.lined || !rows[i + 1]?.lined } : part)),
      { key: "foot" },
    ];
    for (let i = parts.length - 1, block = null; i > 0; i--) {
      if (!isRow(parts[i])) {
        block = null;
        continue;
      }
      if (!block || block.length === BLOCK) block = [];
      block.unshift(i);
      parts[i].block = block;
    }
    const keys = parts.map((part) => part.key),
      way = older === null ? null : { at: midnight(older), says: kind ? this.kindSays(kind, older) : null };
    return (this.list = { from, all, many, more, kinds, kind, parts, keys, way, isFirst });
  }
  // How much of one kind the day `at` is on has.
  kindSays(kind, at) {
    const [from, to] = this.span(midnight(at)),
      [kinds] = this.kindsBy(this.ours(this.told(this.log).single.filter((row) => row.at >= from && row.at < to)));
    return SAYS[kind].some(kinds[kind].length);
  }
  // A day with nothing on it, or nothing of what's picked.
  noneSays(kind) {
    if (this.isMissing()) return "Couldn't read that day.";
    const at = this.shownDay(),
      days = daysAgo(at, Date.now()),
      on = ["today", "yesterday"][days] ?? `on ${longDay(at)}`,
      from = only() ? ` in ${only()}` : "";
    return kind ? `${SAYS[kind].none}${from} ${on}.` : `Nothing${days ? "" : " yet"}${from} ${on}.`;
  }

  // What each of the days in these rows has of each kind, the newest day first, as what counts today everywhere has it.
  kindsBy(rows) {
    return [...Map.groupBy(rows, (row) => dayOf(row.at)).values()].map((some) =>
      kindsOn(
        some.filter((row) => !isStory(row)),
        some.filter(({ kind }) => kind === "decided"),
        some[0].at,
      ),
    );
  }
  // A day's stories, with its small things as one line at their end.
  quieted(day, stories) {
    const rows = foldedSmall(day, stories, (row) => this.isSmall(row)),
      fold = rows.at(-1)?.small ? rows.pop() : null;
    return [
      ...(rows.length >= BUSY ? this.placed(day, rows) : rows.map(rowPart)),
      ...(fold ? [{ key: fold.id, small: fold.small }] : []),
      ...(fold && this.wide.has(fold.id) ? fold.small.map(rowPart) : []),
    ];
  }
  // A busy day's stories under their places, each with its first few until the rest are asked for.
  placed(day, stories) {
    return placesOf(stories).flatMap(({ name, stories: some }) => {
      const key = wideOf({ day, place: name }),
        few = some.length <= FIRST + 1, // A button for one row would take its room.
        shown = few || this.wide.has(key) ? some : some.slice(0, FIRST);
      return [
        { key: `place-${key}`, place: { name, many: some.length } },
        ...shown.map((row, i) => ({ ...rowPart(row), lined: false, heading: name, slim: i > 0 })),
        ...(few
          ? []
          : [{ key: `more-${key}`, folded: { key, says: restSays(some.slice(shown.length)), all: !shown[FIRST] } }]),
      ];
    });
  }

  // `layout` is { left, column, tight, top, height } and `docs` has what the page does for a doc's
  // pictures: { picture(block, doc), openPicture(image), framed(t, el, picture, doc) }.
  render(t, scroll, layout, docs, cx) {
    return this.views.drawing(cx, () => this.draw(t, scroll, layout, docs, cx));
  }
  // Whether there's anything to go through. An empty log can still be on its week, which a command opened, and that needs its way back.
  hasDays() {
    return this.log.entries.length > 0 || this.waiting() || this.calendar.view !== "day";
  }
  // The page's name, its search and the switch between its views, the same in each so that nothing moves under the pointer.
  title(t, { column, tight }) {
    const any = this.hasDays(),
      gap = tight ? 8 : 16,
      under = any && tight && !titleFits(column),
      row = h_flex()
        .gap(headGap(tight))
        .items_center()
        .justify_between()
        .child(
          div()
            .text_size(tight ? typeSize.shortTitle : typeSize.title)
            .line_height(headlineLine)
            .map(textStyle.title)
            .text_color(t.foreground)
            // The box opens over it where there's no room beside it.
            .when(tight && this.finder.isOpen(this.finding, this.query), (el) => el.opacity(0))
            .child("Activity"),
        )
        .when(any, (el) =>
          el.child(
            h_flex()
              .gap(gap)
              .flex_none()
              .child(
                this.finder.draw(t, "activity-find", {
                  wide: tight ? column - (under ? 0 : viewsPx() + gap) : 210,
                  focused: this.finding,
                  words: this.query,
                  tip: { title: "Search activity", keys: findKeys() },
                  note: this.hits ? String(this.ours(this.hits).length || "") : "",
                  clear: this.query ? (cx) => this.clear(cx) : undefined,
                }),
              )
              .when(!under, (el) => el.child(this.calendar.switch(t))),
          ),
        );
    return under ? v_flex().gap(distance.next).items_start().child(row.w(column)).child(this.calendar.switch(t)) : row;
  }
  // Whether the log is still being read for the first time.
  waiting() {
    return !this.log.ready && !this.log.failed;
  }
  // The page before it's read: its row of kinds, and entries over two lines each, in their places. A day that's still to come has its kinds,
  // so it's the entries alone, under all that stands over them.
  bars(t, { left, column, tight, top }) {
    const under = tight && !titleFits(column),
      small = Math.min(1, column / 700),
      gap = headGap(tight);
    if (this.waiting() || this.coming()) this.startsUp = this.waiting();
    return div()
      .absolute()
      .top(
        this.startsUp
          ? top + (under ? TITLE_TIGHT + distance.next + ROW : tight ? ROW : TITLE) + 2 * gap + ROW
          : (this.heights.get("head") ?? 0),
      )
      .left(left)
      .w(column)
      .h(2 * ROW + 56 + ROWS * (LINE + UNDER + 2 * ROW_PAD))
      .children(
        this.waits.bars("activity-wait", () =>
          v_flex()
            .when(this.startsUp && localStorage.getItem("activity.kinds") !== "none", (el) =>
              el.child(
                h_flex()
                  .flex_wrap()
                  .gap(distance.next)
                  .pb(HEAD_UNDER)
                  .children([44, 104, 92, 114].map((wide) => block(t, wide, ROW, lookOf(t).corner))),
              ),
            )
            .children(
              Array.from({ length: ROWS }, (_, i) =>
                fainter(h_flex(), i)
                  .py(ROW_PAD)
                  .gap(GAP)
                  .items_start()
                  .child(
                    h_flex()
                      .h(LINE)
                      .flex_none()
                      .items_center()
                      .child(block(t, ICON, ICON, 4)),
                  )
                  .child(
                    v_flex()
                      .flex_1()
                      .min_w(0)
                      .child(bar(t, [380, 300, 430, 260, 350, 410, 290][i] * small, ROW_TEXT, LINE))
                      .child(bar(t, [120, 160, 96, 140, 110, 150, 130][i], TEXT, UNDER)),
                  )
                  .child(bar(t, 48, TEXT, LINE).flex_none()),
              ),
            ),
        ),
      );
  }
  draw(t, scroll, layout, docs, cx) {
    this.scroll = scroll;
    this.motion = t.motion;
    this.calendar.size(layout);
    this.overnight(docs.shows, cx);
    this.bring(cx);
    this.finishDay(cx);
    this.waits.look(this.waiting() || this.coming(), cx);
    if (this.calendar.view !== "day" && this.log.ready) {
      this.pointed = false; // Nothing says it's off a list that's gone.
      return this.calendar.draw(t, layout, docs, cx);
    }
    const { left, column, tight, top, height } = layout,
      { all, many, more, kinds, kind, parts, way } = this.listed(),
      searching = Boolean(this.hits);
    this.live = running();
    // For the bars of the next start: whether the kinds are over the days.
    if (this.log.ready && !searching) {
      const has = kinds.length ? "some" : "none";
      if (has !== this.hadKinds) localStorage.setItem("activity.kinds", (this.hadKinds = has));
    }
    const head = () =>
      v_flex()
        .w(column)
        .pt(top)
        .gap(headGap(tight))
        .when(!searching, (el) => el.pb(HEAD_UNDER))
        .child(this.title(t, layout))
        .when(this.hasDays(), (el) => el.child(this.calendar.bar(t, layout, cx)))
        .when(this.log.failed && !this.log.ready, (el) =>
          el.child(
            v_flex()
              .gap(distance.blocks)
              .items_start()
              .child(
                div()
                  .text_size(typeSize.body)
                  .line_height(BODY_TALL)
                  .text_color(t.muted)
                  .child(pretty("Couldn't read the activity log.")),
              )
              .child(
                textButton("activity-again", "Try again", t, () =>
                  this.onPage((cx) => cx.spawn((cx) => this.log.watch(cx))),
                ),
              ),
          ),
        )
        .when(this.log.ready && !this.log.entries.length && !this.told().single.length, (el) =>
          el.child(
            div()
              .text_size(typeSize.body)
              .line_height(BODY_TALL)
              .text_color(t.muted)
              .child(pretty("What your agents ship, what you decide and what goes wrong shows up here.")),
          ),
        )
        .when(kinds.length > (searching ? 1 : 0), (el) =>
          el.child(
            h_flex()
              .flex_wrap()
              .gap(distance.next)
              .child(this.chip(t, null, "All", many, !kind))
              .children(kinds.map(([one, count]) => this.chip(t, one.id, one.says, count, one.id === kind))),
          ),
        )
        .when(searching && !all.length, (el) =>
          el.child(
            div()
              .pt(tight ? distance.near : distance.blocks)
              .child(
                div()
                  .text_size(ROW_TEXT)
                  .text_color(t.muted)
                  .child(pretty(`Nothing matches ${quoted(this.query)}${only() ? ` in ${only()}` : ""}`)),
              )
              .child(
                h_flex()
                  .pt(distance.blocks)
                  .child(textButton("activity-none", "Clear", t, (cx) => this.clear(cx))),
              ),
          ),
        )
        .when(searching && all.length > 0 && !this.said.isWhole, (el) =>
          el.child(div().text_size(ROW_TEXT).line_height(`${LINE}px`).text_color(t.muted).child(pretty(MOST_OF_THEM))),
        )
        .when(searching && this.before !== null, (el) =>
          el.child(
            h_flex().child(
              hung(textButton("activity-latest", "Latest", t, (cx) => this.goTo(null, cx), null, true)).map(
                tipOn(t, "activity-latest", "Back to the newest matches"),
              ),
            ),
          ),
        );
    const foot = () =>
      v_flex()
        .w(column)
        .pt(distance.groups)
        .pb(distance.page)
        .gap(distance.blocks)
        .items_start()
        .when(more && !way && !this.coming(), (el) =>
          el.child(
            hung(textButton("activity-earlier", "Earlier", t, (cx) => this.earlier(cx), null, true)).map(
              tipOn(t, "activity-earlier", searching ? "Show older matches" : "Find the last day before this one"),
            ),
          ),
        );
    const end = () => foot().when(Boolean(way) && !this.coming(), (el) => el.child(this.way(t, way, layout, cx)));
    const make = (t, part) =>
      part.row
        ? this.row(t, part, layout, docs)
        : part.place
          ? placeHead(t, part.place, column)
          : part.folded
            ? this.folded(t, part.folded, column)
            : part.small
              ? this.smalls(t, part, column)
              : part.day
                ? this.day(t, part, column)
                : part.made
                  ? this.forYou(t, part, layout, cx)
                  : part.none
                    ? this.none(t, part.none, cx)
                    : part.since
                      ? sinceLine(t, part.since, { size: ROW_TEXT, gap: GAP })
                          .w(column)
                          .h(LINE + 2 * ROW_PAD)
                      : part.summary
                        ? part.summary.recap
                          ? dayRecap(
                              t,
                              part.summary.recap,
                              { column, time: tight ? 0 : timePx(), day: part.summary.day },
                              (one, cx) => this.toHighlight(one, docs, cx),
                            )
                          : dayHeadline(t, part.summary, column)
                        : part.key === "head"
                          ? head()
                          : end();
    const list = this.near(
      t,
      scroll,
      make,
      left,
      docs.shows,
      [left, column, tight, height, settings().zoom, codeFont()].join("|"),
      height,
      cx,
    );
    if (this.scrollTo) {
      const id = this.scrollTo,
        at = parts.findIndex(({ key, row }) => key === `entry-${id}` || (isStory(row) && holds(row, id)));
      this.scrollTo = null;
      // Twice: a request made as the page is first drawn has no layout to go by yet. The day's heading
      // comes along where the entry is its first.
      const top = parts[at - 1]?.day || parts[at - 1]?.place ? at - 1 : at;
      if (at >= 0) this.aim = parts[top].key;
      if (at >= 0)
        for (const ms of [0, 60])
          cx.timer.after(ms, (cx) => {
            if (this.pinned) return;
            this.goTop(scroll, this.stood.tops[top], height);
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
    const anchor = this.glide.anchor(scroll) ?? this.anchor;
    return div()
      .relative()
      .size_full()
      .child(
        v_flex()
          .id("activity-list")
          .size_full()
          .overflow_y_scroll()
          .track_scroll(scroll)
          .on_hover((on, cx) => this.points(on, cx))
          .on_scroll_wheel((_e, cx) => {
            // Scrolling lets the "New since" line move, but the pointer hasn't left the rows.
            if (this.visit && this.visit.visit !== since()?.visit) {
              this.visit = since();
              cx.notify();
            }
            this.glide.stop();
            this.anchor = this.aim = this.pinned = null;
            this.pieces.wheeled();
            if (this.pieces.near(scroll.offset().y)) cx.notify();
          })
          .children(this.log.ready || anchor ? down(scroll, anchor && scrollAnchor(anchor)) : [])
          .children(anchor ? [] : [div().absolute().size(0)])
          .children(
            this.waits.wait ? [list[0], this.waits.fade(v_flex().id("activity-came").children(list.slice(1)))] : list,
          ),
      )
      .child(this.bars(t, layout))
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
    const tall = (part) => heights.get(part.key) ?? (part.key.startsWith("entry-") ? LINE + UNDER + 2 * ROW_PAD : 0);
    let tops = null,
      turn = null,
      isDrawing = true;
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
    const looks = ({ key, row, summary, heading, slim }) => {
        if (summary) return JSON.stringify(summary);
        if (!row) return key;
        const open = this.selection(row),
          entry = isStory(row) ? mainOf(row, open?.id) : row,
          whom = [whose(row, this.usual), Boolean(appOf(this.visibleLog.apps, row, this.live))], // Whether it has a line for them, and where that breaks.
          said = [
            this.hits && this.said.query,
            heading,
            slim,
            ...whom,
            isStory(row) ? storyKey(row) : `${row.change}|${titleOf(row)}|${row.more}`,
          ].join("|");
        return open ? `${open.id}|${entry && this.gists.ready(entry)}|${open.all}|${said}|${this.failing(row)}` : said;
      },
      // One draw asks for each about four times, 97 in all, which took 3.5 of its 21 ms (2026-12-31). After it, each is looked at afresh.
      once = new Map(),
      as = (part) => {
        if (!isDrawing) return looks(part);
        if (!once.has(part)) once.set(part, looks(part));
        return once.get(part);
      },
      known = (i) => drawnAs.get(parts[i].key) === as(parts[i]) && heights.has(parts[i].key);
    // One above the view that came out another height would move what's being read, so the page goes along with it.
    const at = was && y > 0 ? pieceAt(was.tops, y) : 0,
      first = was?.keys[at];
    // Leave enough room under the pressed heading even when the last row gets shorter.
    const before = this.pinned && was ? was.keys.indexOf(this.pinned) : -1;
    if (before >= 0 && was.keys !== keys) {
      const chosen = this.selection(was.parts[before].row);
      this.pinned = chosen ? (parts.find(({ row }) => row && this.selection(row) === chosen)?.key ?? null) : null;
    }
    const pinned = this.pinned && was ? keys.indexOf(this.pinned) : -1;
    const aim = this.aim && this.anchor ? parts.findIndex(({ key }) => key === this.aim) : -1;
    if (pinned >= 0 && before >= 0) {
      const top = Math.max(0, (this.anchor?.top ?? y) + now()[pinned] - was.tops[before]);
      if (this.anchor?.top !== top) this.goTop(scroll, top, height);
    } else if (aim >= 0) {
      const top = Math.max(
        0,
        Math.min(Math.round(now()[aim]), now().at(-1) - (scroll.viewport_size().height || height)),
      );
      if (Math.abs(top - this.anchor.top) >= 1) this.goTop(scroll, top, height);
      if (parts.every((_part, i) => known(i))) this.aim = null;
    } else if (at > 0 && first === parts[at]?.key && Math.abs(now()[at] - was.tops[at]) >= 1)
      this.goTop(scroll, now()[at] + y - was.tops[at], height);
    this.stood = { keys, parts, tops: now() };
    // A shorter list than the one it was sent into would keep room for the old place.
    if (pinned < 0 && this.anchor)
      this.anchor.top = Math.max(0, Math.min(this.anchor.top, now().at(-1) - this.anchor.tall));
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
    const list = this.drawnIn(t, wanted, line, now, size),
      measured = [];
    // One at least, or a computer that's slower still would never have them all.
    for (const i of unseen) {
      if (measured.length && t.motion.spent >= ENOUGH) break;
      measured.push([i, line(t, i)]);
    }
    for (const i of [...wanted, ...measured.map(([i]) => i)]) drawnAs.set(parts[i].key, as(parts[i]));
    isDrawing = false;
    return [
      ...list,
      ...(measured.length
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
                  .children(measured.map(([, row]) => row)),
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
    const look = ({ key, row, last, place, folded, small, heading, slim }) =>
      !row
        ? [key, place?.many, folded?.all && folded.says, small && [this.wide.has(key), smallsIn(small).names]].join("|")
        : this.isOpen(row)
          ? null
          : [
              key,
              this.hits && this.said.query,
              row.kind,
              row.at,
              isStory(row) ? storyKey(row) : titleOf(row),
              whose(row, this.usual),
              appOf(this.visibleLog.apps, row, this.live)?.name,
              appOf(this.visibleLog.apps, row, this.live)?.animal,
              this.live.has(row.by),
              last,
              heading,
              slim,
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
      // Pictures, selection and the fold need the page's view even while a row closes.
      if (
        rows?.some((j) => {
          const { row, key } = parts[j];
          return this.wasOpen.has(key) || (row && (isStory(row) || row.report) && this.isOpen(row));
        })
      ) {
        list.push(...rows.map((j) => line(t, j)));
        i = rows.at(-1);
      } else if (rows) {
        list.push(
          this.views.row(
            t,
            `block-${rows.map((j) => parts[j].key)}`,
            (t) =>
              v_flex()
                .w_full()
                .flex_none()
                .children(rows.map((j) => line(t, j))),
            {
              look: looks.includes(null) ? null : [size, ...looks].join("\n"),
              tall: now()[rows.at(-1) + 1] - now()[rows[0]], // Or a page that got shorter would move what's read.
            },
          ),
        );
        i = rows.at(-1);
      } else list.push(line(t, i));
      from = i + 1;
    }
    return list;
  }

  // Where a day with nothing on it would have its rows.
  none(t, says, cx) {
    return v_flex()
      .gap(distance.blocks)
      .items_start()
      .pt(ROW_PAD)
      .child(div().text_size(ROW_TEXT).line_height(`${LINE}px`).text_color(t.muted).child(pretty(says)))
      .when(this.isMissing(), (el) =>
        el.child(textButton("activity-again", "Try again", t, () => this.onPage((cx) => this.again(cx)))),
      );
  }
  // What was decided for you, each with the way to where you can read it or pick another.
  forYou(t, { made, forYou }, { column }, cx) {
    return v_flex()
      .pb(distance.blocks)
      .child(this.none(t, made, cx).pb(ROW_PAD))
      .children(
        forYou.map((one, i) => {
          const id = `made-${i}`,
            to = this.toMade(one),
            line = to
              ? lit(t, id, h_flex(), { color: t.hover, press: t.selected })
                  .cursor_pointer()
                  .map(tipOn(t, id, to.isDoc ? "Open its doc at this question" : "Open it in the Inbox"))
                  .on_click(() => this.onPage(to.go))
              : h_flex().id(id);
          return line
            .w(column + 2 * PAD)
            .ml(-PAD)
            .px(PAD)
            .py(ROW_PAD)
            .gap(GAP)
            .items_start()
            .line_height(`${LINE}px`)
            .child(h_flex().h(LINE).flex_none().items_center().child(kindIcon(t, "decided")))
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .child(div().text_size(ROW_TEXT).text_color(t.foreground).child(pretty(one.title)))
                .child(
                  div()
                    .text_size(TEXT)
                    .text_color(t.muted)
                    .child(pretty(one.says || "Done")),
                ),
            )
            .children(
              to
                ? [
                    h_flex()
                      .h(LINE)
                      .flex_none()
                      .items_center()
                      .text_color(t.dim)
                      .child(svg(`mods/tc-docs/${to.isDoc ? "file-text" : "chevron-right"}.svg`).size(ICON)),
                  ]
                : [],
            );
        }),
      );
  }
  // The way on at the end of a day: the one before it, and what that was about or how much of the picked kind it has. Its arrow stands in the
  // icons' column and is the one over the page that goes the same way.
  way(t, { at, says }, { column, tight }, cx) {
    const words = says ?? this.leadOf(at, cx),
      name = dateWords(at, Date.now(), tight),
      room = column - ICON - GAP - textPx(name, ROW_TEXT) - GAP;
    return lit(t, "activity-earlier", h_flex(), { color: t.hover, press: t.selected })
      .w(column + 2 * PAD)
      .ml(-PAD)
      .px(PAD)
      .h(LINE + 2 * ROW_PAD)
      .gap(GAP)
      .items_center()
      .cursor_pointer()
      .text_size(ROW_TEXT)
      .on_click(() => this.onPage((cx) => this.goDay(at, cx)))
      .when(textPx(words, ROW_TEXT) > room, (el) => el.map(tipOn(t, "activity-earlier", words)))
      .child(svg("mods/tc-docs/arrow-left.svg").size(ICON).flex_none().text_color(t.muted))
      .child(div().flex_none().map(textStyle.label).text_color(t.muted).child(name))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(words));
  }

  chip(t, kind, label, count, on) {
    return lit(t, `activity-kind-${kind ?? "all"}`, h_flex(), on ? { color: NO_FILL } : more(t))
      .h(ROW)
      .px(buttonSide.words)
      .gap(distance.icon)
      .flex_none()
      .items_center()
      .cursor_pointer()
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .map(textStyle.button)
      .bg(on ? t.selected : t.hover)
      .text_color(on ? t.foreground : t.muted)
      .hover((s) => s.text_color(t.foreground)) // Filled, as Docs' are, and the picked one more.
      .on_click((_e, cx) => {
        this.pick(on ? null : kind);
        cx.notify();
      })
      .when(Boolean(kind) && !count && !on && !this.coming(), (el) => el.opacity(FADED))
      .when(Boolean(kind), (el) => el.child(kindIcon(t, kind)))
      .child(label)
      .when(count > 0, (el) =>
        el.child(
          div()
            .text_color(on ? t.muted : t.dim)
            .child(figures(count, TEXT)),
        ),
      );
  }

  // Over a day of what a search found. `many` is how many rows a list of one kind has under it.
  day(t, { day: at, many }, column) {
    const near = ["Today", "Yesterday"][daysAgo(at, Date.now())],
      [name, date] = near ? [near, longDay(at)] : longDay(at).split(", ");
    return h_flex()
      .w(column)
      .pt(distance.sections)
      .pb(distance.next)
      .gap(distance.next)
      .items_baseline()
      .text_size(typeSize.subheading)
      .child(div().map(textStyle.section).text_color(t.foreground).child(name))
      .child(div().text_size(typeSize.lead).text_color(t.dim).child(date))
      .when(many > 0, (el) => el.child(div().text_size(typeSize.lead).text_color(t.dim).child(figures(many, TEXT))));
  }

  folded(t, { key, says, all }, column) {
    return h_flex()
      .w(column)
      .pl(ICON + GAP)
      .child(
        hung(
          textButton(
            `activity-more-${key}`,
            all ? `Show ${says}` : "Show fewer",
            t,
            () =>
              this.onPage((cx) => {
                if (all) this.wide.add(key);
                else this.wide.delete(key);
                cx.notify();
              }),
            null,
            true,
          ),
        ),
      );
  }
  smalls(t, { key, small }, column) {
    const isOpen = this.wide.has(key),
      id = `activity-${key}`,
      { title, names } = smallsIn(small);
    return lit(t, id, h_flex(), { press: t.selected })
      .w(column + 2 * PAD)
      .ml(-PAD)
      .px(PAD)
      .h(LINE + 2 * ROW_PAD)
      .gap(GAP)
      .items_center()
      .cursor_pointer()
      .on_click(() =>
        this.onPage((cx) => {
          if (isOpen) this.wide.delete(key);
          else this.wide.add(key);
          cx.notify();
        }),
      )
      .child(
        div()
          .w(ICON)
          .flex_none()
          .text_color(t.dim)
          .child(foldArrow(t, id, isOpen)),
      )
      .child(div().flex_none().text_size(ROW_TEXT).text_color(t.muted).child(title))
      .children(isOpen ? [] : [div().min_w(0).truncate().text_size(TEXT).text_color(t.dim).child(names)]);
  }
  selection(row) {
    if (!isStory(row)) return this.reading.get(row.id);
    // Two open shipments can share one story. Show the most recently chosen one.
    let chosen;
    for (const selection of this.reading.values()) if (holds(row, selection.id)) chosen = selection;
    return chosen;
  }
  isOpen(row) {
    return Boolean(this.selection(row));
  }
  press(id, entry, open, cx) {
    this.hovering = null;
    this.motion.eases(`${id}-details`, cx, { opens: !open, folds: true });
    if (open) {
      this.glide.stop();
      for (const key of this.reading.keys())
        if (isStory(entry) ? holds(entry, key) : entry.id === key) this.reading.delete(key);
      this.opened = [...this.reading.values()].at(-1)?.id ?? null;
    } else this.open(entry.id);
    this.aim = this.anchor = null;
    this.pinned = id;
  }
  row(t, { row, last, heading, slim }, layout, docs) {
    if (!isStory(row)) return this.entry(t, row, last, layout, docs, { found: row });
    const entry = alone(row);
    return this.entry(t, entry ?? row, last, layout, docs, {
      tale: entry ? null : row,
      brief: Boolean(entry),
      heading,
      slim,
      found: row,
    });
  }
  // Its hover and its open fill reach past the column, so the text inside keeps the page's edge. `tale` is the story of a row that's one, `brief` is for one among them,
  // whose title leaves out how many more changes it has, `heading` the place it stands under, and `slim` one after the place's first, which is
  // its title and its time until it's opened. `found` is what a search has it as. Whose it is starts the line under the title, never a column of its own.
  entry(
    t,
    entry,
    last,
    layout,
    docs,
    { tale = null, brief = false, heading = null, slim = false, found = entry } = {},
  ) {
    const { column, tight } = layout,
      selection = this.selection(entry),
      open = Boolean(selection),
      name = whose(entry, this.usual),
      hidden = leftOut(projectIn(entry), false, this.usual),
      id = `entry-${entry.id}`,
      text = ICON + GAP;
    const small = (el) => el.h(LINE).line_height(`${LINE}px`).flex_none().text_size(TEXT).text_color(t.dim),
      app = appOf(this.visibleLog.apps, entry, this.live),
      icon = harnessIcon(t, id, app, this.live.has(entry.by), id);
    // A tight page has the time after the name, on the same line, which it never pushes off.
    const room = column - text,
      whoPx = iconPx(icon.length ? app : null),
      // With no words after it on its line, the name has all of it.
      isAlone = !tale || open || !(tale.says || tale.asks.length > 1 || tale.decisions.length),
      nameMax = tight ? Math.min(NAME_MAX, room - timePx() - GAP - whoPx) : isAlone ? room - whoPx : NAME_MAX;
    const by = () =>
      h_flex()
        .flex_none()
        .gap(NAME_GAP)
        .items_center()
        .text_color(t.dim)
        .children(icon)
        .child(
          div()
            .id(`${id}-by`)
            .max_w(nameMax)
            .truncate()
            .map(
              hidden
                ? tipOn(t, `${id}-by`, { title: name, under: hidden }, { within: id })
                : tipOn(t, `${id}-by`, name, { within: id, cut: TEXT }),
            )
            .child(marks?.line(name, nameMax) ?? name),
        );
    const moment = momentTip(entry.at); // One with no session has no name to say its project on.
    const time = () =>
      small(figures(clock(entry.at), TEXT))
        .id(`${id}-time`)
        .map(tipOn(t, `${id}-time`, name || !hidden ? moment : { title: moment, under: hidden }, { within: id }));
    // Where the log cut its title short, an open one has the rest of it, from its report.
    const main = tale ? mainOf(tale, open ? selection.id : entry.id) : entry,
      summary = open && main ? this.summaryOf(main, selection) : null,
      said = underPlace(
        heading,
        tale ? tale.title : summary ? summary.title : brief ? shippedAs({ title: titleOf(entry) }) : titleOf(entry),
      );
    const searched = this.hits && !open ? this.foundIn(found) : null,
      spots = searched?.spotsOf(said) ?? [],
      marks = searched ? markFound(t, searched.spotsOf) : undefined;
    // What the title has, past the time. The button's room is kept while it's closed, and it never turns
    // bold, so its lines break at the same words as it opens.
    const toDoc = this.docAt(
      tale ? (tale.decisions.length === 1 && !tale.entries.length ? tale.decisions[0] : null) : entry,
    );
    const titlePx = column - text - (tight ? 0 : timePx() + GAP) - (toDoc ? ICON + GAP : 0);
    // Herdr lays out every box of every row on each frame, so a row has no box that only holds another.
    const title = () =>
      div()
        .text_size(ROW_TEXT)
        .line_height(`${LINE}px`)
        .text_color(t.foreground)
        .when(!open, (el) => el.pr(BESIDE_WORDS))
        .child(
          open
            ? this.copy.titled(t, `${id}-copy`, tale ? asEntry(tale) : entry, said, {
                width: titlePx,
                size: ROW_TEXT,
              })
            : spots.length
              ? wrapMarked(t, said, spots)
              : said,
        );
    const row = lit(t, id, h_flex(), { color: open ? NO_FILL : t.hover, press: t.selected })
      .w(column + 2 * PAD)
      .px(PAD)
      .py(ROW_PAD)
      .gap(GAP)
      .items_start()
      .cursor_pointer()
      .when(!open && Boolean(main?.report), (el) =>
        el.on_hover((on, cx) => {
          if (!on) {
            if (this.hovering?.entry === main) this.hovering = null;
            return;
          }
          const hover = { entry: main };
          this.hovering = hover;
          cx.timer.after(90, () => {
            if (this.hovering !== hover || this.pieces.moving() || this.glide.moving(this.scroll)) return;
            if (!this.reading.has(main.id) && this.visibleLog.entries.includes(main)) this.gists.want([main]);
          });
        }),
      )
      // An open one's title can be selected, and a drag over it doesn't close the entry.
      .when(open, (el) =>
        el
          .on_mouse_down("left", (e) => {
            this.pressed = { at: e.position, swept: false };
          })
          .on_mouse_move((e) => {
            const { at } = this.pressed ?? {};
            if (at && e.pressed_button && Math.hypot(e.position.x - at.x, e.position.y - at.y) > SWEEP)
              this.pressed.swept = true;
          }),
      )
      .on_click(() => {
        if (open && this.pressed?.swept) return;
        this.onPage((cx) => this.press(id, entry, open, cx));
      })
      .map(entryMenu(tale ? asEntry(tale) : entry))
      .child(
        h_flex()
          .id(`${id}-kind`)
          .h(LINE)
          .flex_none()
          .items_center()
          .map(tipOn(t, `${id}-kind`, kindTip(entry), { within: id }))
          .child(
            kindOf(entry.kind) && !wentAlong(entry)
              ? kindIcon(t, entry.kind)
              : svg(DONE.icon).size(ICON).flex_none().text_color(doneColor(t)),
          ),
      )
      .child(title().flex_1().min_w(0))
      .children(toDoc ? [this.docOf(t, `${id}-doc`, toDoc)] : [])
      .when(!tight, (el) => el.child(time().w(timePx()).justify_end())); // At the end, so every row starts at the page's edge.
    // An open one's own lines come after these.
    const who = name ? { el: by(), px: whoPx + Math.min(textPx(name, TEXT), nameMax) } : null,
      closed = tale && !open ? { heading, room, slim, marks } : null,
      lines = tight
        ? [
            h_flex()
              .gap(GAP)
              .text_size(TEXT)
              .children(who && (open || !slim) ? [who.el] : [])
              .child(time()),
            ...(closed ? storyUnder(t, tale, closed) : []),
          ]
        : closed
          ? storyUnder(t, tale, { ...closed, who: slim ? null : who })
          : quietLine(t, slim && !open ? null : who, "", room);
    const why = searched && !spots.length && !marks.any && searched.line();
    if (why)
      lines.push(
        withMarks(t, why.says, why.spots, { size: TEXT, room })
          .h(LINE)
          .line_height(`${LINE}px`)
          .text_size(TEXT)
          .text_color(t.muted),
      );
    if (lines.length)
      row
        .flex_wrap()
        .gap_y(0)
        .child(
          v_flex()
            .w_full()
            .pl(ICON + GAP)
            .children(lines),
        );
    // The line goes on past a title that wraps, and past an open one's story.
    const box = v_flex()
      .id(`${id}-box`)
      .relative()
      .ml(-PAD)
      .w(column + 2 * PAD)
      .rounded(lookOf(t).corner)
      .children(joint(t, { last, top: ROW_PAD + (LINE - ICON) / 2, left: PAD }));
    const below = (inside) =>
      v_flex()
        .pl(PAD + text)
        .pr(PAD)
        .pb(distance.next)
        .gap(distance.next)
        .text_size(ROW_TEXT)
        .line_height(LEAD_TALL)
        .children(inside);
    const details = `${id}-details`;
    box.child(row);
    if (!open) {
      if (this.wasOpen.has(id)) box.child(this.motion.eased(details, div().h(0)));
      return box;
    }
    if (tale || entry.report) this.wasOpen.add(id);
    // On the zero-height frame only the heading can show. Let the next step measure a long
    // history, unless the fold turned around with some of the story still in sight.
    const fold = this.motion.folds.get(details);
    if (tale && tale.entries.length > SHORT_STORY && fold?.open && !fold.up && !fold.from)
      return box.bg(t.hover).child(this.motion.eased(details, div().h(0)));
    const { blocks, first, preview, gist } = underHeading(summary?.blocks, said, summary?.gist, room);
    const inside = [];
    const failure = !tale && this.failureOf(entry);
    if (tale)
      inside.push(
        ...this.tale(t, id, tale, { width: room, main, gist, first, picture: summary?.picture }, layout, docs),
      );
    else {
      inside.push(
        ...(failure
          ? failureStory(t, id, failure, entry)
          : story(t, id, entry, gist, { size: ROW_TEXT, high: ROW_TEXT * 1.5, room, past: `${said}\n${first}` })),
      );
      const picture = fitted(t, summary.picture, room);
      if (picture) inside.push(this.saved(t, id, entry, picture));
      inside.push(...tookLine(t, id, entry, Math.min(TOOK_ROOM, room)));
    }
    const about = tale ? asEntry(tale, main) : entry;
    if (preview && selection.all) {
      const reply = replyTo(t, `${id}-top`, about);
      if (reply) inside.push(h_flex().child(reply));
    }
    const toggle =
      main?.report && this.report(t, id, main, selection, blocks, preview, room, layout.height, docs, inside);
    const links = linksOf(t, id, about, this.live.get(about.by)?.address);
    inside.push(...linkRow(toggle, links).map((el) => el.text_size(TEXT)));
    if (failure) inside.push(failureFoot(t, id, failure, { reads: false }));
    return box.bg(t.hover).child(this.motion.eased(details, inside.length ? below(inside) : div().h(0)));
  }

  // The way from something decided to its doc, or null for anything else. `one` is an entry of the log, or a story's decision, which has those it's from.
  docAt(one) {
    const entry = one?.entries ? one.entries.find(({ answers, links }) => answers?.length || links?.length) : one;
    if (entry?.kind !== "decided") return null;
    const to = this.toDecided(decisionFrom(entry, one.entries ? one.title : null));
    return to?.isDoc ? to : null;
  }
  docOf(t, id, { go }) {
    return lit(t, id, h_flex(), { press: t.selected })
      .h(LINE)
      .px(distance.near)
      .mx(-distance.near)
      .flex_none()
      .items_center()
      .cursor_pointer()
      .text_color(t.dim)
      .hover((s) => s.text_color(t.foreground))
      .map(tipOn(t, id, "Open its doc"))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.onPage(go);
      })
      .child(svg("mods/tc-docs/file-text.svg").size(ICON));
  }
  // What an open story has under its row.
  tale(t, id, tale, { width, main, gist, first, picture }, layout, docs) {
    const asked = tale.asks.flatMap(({ links }) => links).find(isPicture),
      saved = !asked && main && fitted(t, picture, width),
      room = width - EVENT_IN;
    const under = ({ entry, ask }) => {
      // Whichever entry is the main one, since it's what's left to do.
      const failure = entry && this.failureOf(entry),
        own = failure && `${id}-${entry.id}`;
      if (failure)
        return [
          v_flex()
            .gap(distance.next)
            .children([
              ...failureStory(t, own, failure, entry),
              failureFoot(t, own, failure, { reads: entry !== main }),
            ]),
        ];
      if (ask) return asked && ask.links.includes(asked) ? [this.picture(t, tale, asked, room, layout, docs)] : [];
      return entry === main && gist
        ? story(t, id, main, gist, { size: ROW_TEXT, high: ROW_TEXT * 1.5, room, past: `${titleOf(main)}\n${first}` })
        : [];
    };
    return [
      storyEvents(t, id, tale, main, under, (entry) =>
        this.onPage((cx) => {
          this.motion.eases(`${id}-details`, cx);
          this.open(entry.id);
        }),
      ),
      ...(saved ? [this.saved(t, id, main, saved)] : []),
    ];
  }

  report(t, id, entry, selection, blocks, preview, width, height, docs, inside) {
    if (!blocks) {
      if (!this.gists.ready(entry)) return null;
      inside.push(
        div()
          .text_color(t.muted)
          .child(this.gists.forShipped(entry) ? "Couldn't read the report." : "Still reading the report."),
      );
      return hung(textButton(`${id}-report`, "Try again", t, () => this.gists.retry(entry), null, true));
    }
    if (!blocks.length) return null;
    const doc = { key: `report-${entry.id}`, path: reportPath(entry), hash: entry.report, blocks };
    const short = preview && !selection.all;
    const body = v_flex()
      .id(`${id}-body`)
      .w(width)
      .relative()
      .flex_none()
      .children(this.blocks(t, doc, short ? preview : blocks, width, height, docs, id));
    if (short) {
      const { size, line } = readingBody(),
        color = seenOver(t.background, t.hover),
        fade = Math.ceil(size * line * 1.5);
      body
        .h(Math.round(PREVIEW * size * line))
        .overflow_hidden()
        .child(
          div()
            .absolute()
            .bottom(0)
            .left(0)
            .w(width)
            .h(fade)
            .child(solid(rect(0, 0, width, fade, 0), gradient(alpha(color, 0), color, 0, 0.96))),
        );
    }
    inside.push(body);
    if (!preview) return null;
    return hung(
      textButton(
        `${id}-report`,
        short ? "Show all" : "Show less",
        t,
        (cx) => this.toggleReport(id, selection, cx),
        `mods/tc-docs/chevron-${short ? "down" : "up"}.svg`,
        true,
      ),
    );
  }

  toggleReport(id, selection, cx) {
    const { scroll, stood } = this;
    const toggle = (cx) => {
      this.motion.eases(`${id}-details`, cx, { opens: !selection.all, folds: true });
      selection.all = !selection.all;
      this.aim = this.anchor = null;
      this.pinned = id;
      cx.notify();
    };
    const at = stood.keys.indexOf(id);
    if (!selection.all || at < 0 || scroll.offset().y <= stood.tops[at]) return toggle(cx);
    // Bring the heading into view before shortening a long report, so the bottom can't snap up.
    this.anchor = this.pinned = this.aim = null;
    cx.spawn(async (cx) => {
      const heading = () => {
        const at = this.stood.keys.indexOf(id);
        return at < 0 ? null : { item: 0, tops: this.stood.tops, at };
      };
      await this.glide.to(scroll, heading, cx);
      // A wheel or another press can interrupt the return. Never fold under a reader who's still below the heading.
      const now = heading();
      if (
        now &&
        scroll.offset().y <= now.tops[now.at] + 1 &&
        this.reading.get(selection.id) === selection &&
        selection.all
      )
        toggle(cx);
    });
  }
  // The picture an entry's session saved, which a press opens big.
  saved(t, id, entry, picture) {
    return opens(
      t,
      `opened-${id}`,
      this.gists.picture(entry),
      drawn(picture).rounded(lookOf(t).corner).border_1().border_color(t.border),
    ).w(picture.width);
  }
  // The before and after an ask came back with, as a doc draws one, so a press makes it big. A tall one is narrower, so the story around it stays in view.
  picture(t, tale, path, width, { height }, docs) {
    const { blocks } = pageOf(`![Picture](<${path}>)`),
      doc = { key: `picture-${tale.id}`, path, hash: `${path}|${tale.at}`, blocks };
    const { size } = forTheme(docs.picture(blocks[0], doc), t),
      wide = size ? Math.min(width, Math.round((PICTURE_HIGH * size.width) / size.height)) : width;
    return v_flex()
      .w(wide)
      .children(this.blocks(t, doc, blocks, wide, height, docs));
  }
  // An entry's push that CI failed and none has passed since (shared/failures.js), once it's open, so why is asked.
  failureOf(entry) {
    const failure = failureIn(entry, this.live.get(entry.by)?.address);
    if (failure && needsWhy(failure)) this.onPage((cx) => wantWhy([failure], cx));
    return failure;
  }
  // What an open row says of those in it, for its look.
  failing(row) {
    const all = (isStory(row) ? row.entries : [row])
      .map((entry) => failureIn(entry, this.live.get(entry.by)?.address))
      .filter(Boolean);
    return all.length
      ? JSON.stringify(all.map((failure) => [whoHas(failure), takerOf(failure), whyOf(failure)?.at]))
      : "";
  }

  // Files named in a session's words can be relative to any checkout, so don't resolve them beside the log.
  follow(link, docs, cx) {
    if (!link.startsWith("#")) follow(link, cx, () => docs.openFile(link.replace(/^~(?=[\\/])/, home()), cx));
  }

  blocks(t, doc, blocks, width, height, docs, entry = null) {
    return blocks.map((_block, i) =>
      drawPiece(
        t,
        `${doc.key}|${i}`,
        blocks,
        i,
        { column: width, left: 0, height },
        {
          owner: this,
          key: doc.key,
          originals: doc.blocks,
          onLink: (url, cx) => pressPull(url) || this.follow(url, docs, cx),
          code: {
            hold: () => {
              this.aim = this.anchor = null;
              this.pinned = entry;
            },
          },
          picks: chooses(`${doc.key}|${i}`, true),
          linkSays: saysIn(t, { path: null }), // Where a session worked isn't known.
          picture: (b) => docs.picture(b, doc),
          openPicture: (image, cx) => docs.openPicture(image, cx, { doc, blocks, index: i }),
          pressPicture: docs.pressPicture,
          away: docs.away === `${doc.key}|${i}`,
          framed: (el, picture) => docs.framed(t, el, picture, doc),
          ground: seenOver(t.background, t.hover), // An open entry's own fill.
        },
      ),
    );
  }
}
