// What comes under the agents: sessions that run in the cloud (cloud.js), teammates' pull requests that wait for your review (reviews.js), work on its way out that
// is no agent's here (pipeline.js, work.js), like your own open pull requests, and Activity, with today's of what
// shipped, went wrong or is ready to read. None needs HQ: any session's closing message is in the activity
// log (shared/activity.js), and the Docs page has all of it. A section isn't drawn with nothing in it.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, readTextFile, run, window } from "herdr";
import {
  DOT_PX,
  GAP,
  HEADING_BOTTOM,
  HEADING_TOP,
  underRows,
  lineOver,
  rowsEnd,
  SECTION_END,
  INDENT_PX,
  iconFirst,
  SIDES_PX,
  dayHeading,
  goTo,
  heading,
  line,
  nameOf,
  nameWords,
  sized,
  headRoom,
} from "./parts.js";
import {
  cloudCard,
  cloudMark,
  isCloud,
  programOf,
  pushedSays,
  standsNow,
  underSays,
  waitsOnYou,
} from "./shared/cloud-row.js";
import { foldedSays } from "./shared/folded-says.js";
import { COLUMN, answeredCard, cardIcon, cardTop } from "./shared/inbox-cards.js";
import { Pipeline, countsOf, isPending, spelled, stateOf, stepsFor, wordsOf } from "./pipeline.js";
import { Reviews } from "./reviews.js";
import { CLOUD, Cloud, cloudEnd, cloudPx, cloudRing, isUnder } from "./cloud.js";
import { SECTION_ICONS } from "./section-icons.js";
import { AGENT_ROW, stepsPx } from "./agents.js";
import { isOnlyHere, onHome, saysOf, whyOf } from "./only-here.js";
import { Work, hueName, hueOf, isYours, kindOf, linesOf, markOf, ofToday } from "./work.js";
import { dayOf } from "./shared/activity.js";
import { allSays, dayRows, moreSays, tellDay, titleIn } from "./day-rows.js";
import { pretty } from "./shared/pretty.js";
import { asksFor } from "./shared/stalls.js";
import { shippedAs } from "./shared/stories.js";
import { CUSTOM } from "./shared/custom.js";
import { toldIn } from "./shared/decision.js";
import { agoShort, count as howMany, day, pullAge, pullDates } from "./shared/format.js";
import { shortDay } from "./shared/usage.js";
import { sectionLine } from "./shared/gaps.js";
import {
  ActivityLog,
  ChatCopy,
  entryMenu,
  LINK_PAD,
  appOf,
  credit,
  joint,
  kindIcon,
  linkRow,
  linkTo,
  linksOf,
  reportPath,
  sinceLine,
  story,
} from "./shared/activity-view.js";
import { running } from "./shared/asked-now.js";
import { keyOf, shortTitleOf } from "./shared/gist.js";
import { Gists } from "./shared/gist-view.js";
import { SINCE, divided, isNews, isThere, keepSince, look, newestOf, since } from "./shared/new-since.js";
import { shownPages } from "./shared/pages.js";
import { CARD_SIDE, CardParts, HoverCards, tooLong } from "./shared/hover-card.js";
import { agentCard } from "./shared/agent-card.js";
import { imageCopier } from "./shared/doc-images.js";
import { finder } from "./shared/saved-picture.js";
import { THUMB, THUMB_GAP, Thumbs, asItIs, thumbnail } from "./shared/thumbs.js";
import { stateColor, stepState } from "./shared/work-states.js";
import { NAME_WIDER, nameWeight, rowWeight, whoWords } from "./shared/names.js";
import { isNameFirst, namesOf, whoIs } from "./shared/who.js";
import { STEPS_H } from "./shared/steps-view.js";
import { tookLine } from "./shared/took-view.js";
import { figures, figuresPx } from "./shared/figures.js";
import { LINKS, linkKey } from "./shared/links.js";
import { OUT_ARROW, OUT_PX } from "./shared/outward.js";
import { tell, wake } from "./shared/tell.js";
import { NOTICE_ICON, REVIEWS, dismissSignOut, reviewCard, waitSays } from "./shared/review-card.js";
import { drawnPx, textPx } from "./shared/lines.js";
import { TEXT, ROW, ICON, cardWidth, lookOf } from "./shared/look.js";
import { ROWS } from "./shared/skeleton.js";
import { Waits, rowBars } from "./shared/waits.js";
import { HELD, NEXT, PICK, drawRow, isStill, lights, putOut } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { called } from "./shared/hq.js";
import { changeIn } from "./shared/titles.js";
import {
  TO_SESSION,
  Clicks,
  byline,
  changeMenu,
  grouped,
  isShown,
  openHidden,
  pullMenu,
  pageArrow,
  showsCode,
} from "./shared/work-rows.js";
import { keyStop, trade } from "./shared/row-end.js";
import { whoAre } from "./shared/session-line.js";
import { TOP } from "./top-heading.js";
import { leastTall, shares } from "./room.js";
import { beingHandled, failureIn, whoHas } from "./shared/failures.js";
import { hiddenRepos } from "./shared/hidden-repos.js";
import {
  dismissMark,
  failureCard,
  failureFoot,
  failureLine,
  failureMenu,
  failureStory,
  rowButton,
} from "./shared/failure-view.js";
import { askIn, inRepo, projectIn, usualIn } from "./shared/projects.js";
import { takeOver } from "./shared/carry-on.js";

// From an Activity row's title to how much more its session did: about a space, so it reads as the title's.
const COUNT_GAP = 5;
// The mark a row has. Where that's the one its heading has right over it, it's the commits the work is, so no row says its heading's again.
const HEADINGS = new Set([SECTION_ICONS.folder, SECTION_ICONS.pushes]);
const rowMark = (row) => (HEADINGS.has(markOf(row)) ? "mods/tc-side/git-commit.svg" : markOf(row));
const ACTIVITY = "Activity";
const isFolded = (id) => localStorage.getItem(`${id}.folded`) === "true";
const hides = (id) => CUSTOM.hide.sidebar.includes(id);
// How long the sidebar holds still before a section takes its room or gives it back.
const SETTLE_MS = 150;
// What the town under the list can be, the highest first: all of it with its sky, or nothing where the list would have fewer rows left than LEAST_ROWS.
const FORMS = ["town", null],
  LEAST_ROWS = 6,
  SHUT = ["shut", null]; // And folded away, as its heading alone.
const HILLS = "hills";
// How many more rows there has to be room for before the sections have more again, or the town is higher again: more than a session takes with the
// heading of a group it's alone in, so one that ends and one that starts change neither.
const SPARE = 4;
const isSame = (one, other) => JSON.stringify(one) === JSON.stringify(other);
// Less than that is taken too once it has been free this long, or a gap would stay over the town.
const FREE_MS = 2 * 60_000;
const OPENS_MS = 2000; // By then every row has said how tall it is, also on a busy computer.
// How many from before today a day with nothing yet shows, and how many of a session's earlier ones its card lists.
const BEFORE = 3,
  EARLIER = 6;
// Leave a title the same room from "now" to "23h", even when the number gains a digit.
const agePx = () => Math.max(figuresPx("59m", TEXT), figuresPx("now", TEXT));
const activityTime = (at, now) => (now - at < 86_400_000 ? agoShort(at, now) : shortDay(at));
// Fifty recent rows took 37ms together in Herdr. Give about half a frame to a group on the sidebar's existing tick.
const TIMES_TOGETHER = 8;
// A section's rows say how they stand while the longest of that leaves a name this much, about a dozen letters.
const NAME_LEAST = 90;
// Its card is a wide one: its sentences are what it's opened for, and a picture beside the title leaves that its room.
const CARD = cardWidth.wide;
// How many rows of a section show in a short window before the rest are a press away: enough to see what kind of work it is, with the ones
// under it still in sight, and what Activity had since you last looked. What's left of a taller one they share (room.js), and what needs
// you is in sight whatever these say.
const MOST = { [CLOUD.id]: 5, [REVIEWS.id]: 5, prs: 5, pushes: 5, folder: 5, activity: 7 };
// And in the folded sidebar's card, which has the whole height of the window.
const CARD_MOST = 12;
// The ones that say how many they are on the folded sidebar's strip.
const COUNTED = new Set([CLOUD.id, REVIEWS.id]);
// How many rows of a longer one in sight are enough for Home to leave it to this list.
const FEW = 3;
// What `<section>.all` holds while a section shows all of its rows. Activity's is the day, so each one starts short.
const allOf = (id) => (id === "activity" ? String(dayOf(Date.now())) : "true");
// A push or run that failed has a second line, and room under it.
const FAILED_TALL = ROW + 20 + 6;
// How much of its picture an idle one in the cloud keeps.
const IDLE = 0.55;
// Between a cloud session's name and what stands beside it, and how tall the line is that its arrow is the end of: with that its middle is where an
// agent's last step has its own.
const BESIDE_NAME = 4,
  OUT_LINE = 16,
  REST_MS = 100;
const isTurning = (row) => standsNow(row) === "working";
const opensOut = (row) => [row.name, waitsOnYou(row) && "needs you", "opens in the browser"].filter(Boolean).join(", ");
// A cloud session's is an agent's row, with its second line where there's one.
const cloudTall = (t, row) => {
  const { top, line, apart, status, under } = AGENT_ROW;
  return top + line + (isUnder(row) ? apart + status : 0) + under + lookOf(t).apart;
};
const tallOf = (t, row) => (row.failure ? FAILED_TALL : isCloud(row) ? cloudTall(t, row) : ROW);
// How much of the list its headings take at most, the one over it and the ones under it together, since the rows matter more.
const KEPT_SHARE = 1 / 3;
// How much of the list `count` headings at its bottom take, with the same space over the first and under the last as a
// heading has under a line. The room the list is told of leaves out the space under its last row, which they cover too.
const KEPT_ROW = ROW + HEADING_BOTTOM;
const keptTall = (count) => (count ? count * KEPT_ROW + HEADING_TOP - HEADING_BOTTOM : 0);
const keptLimit = (room) =>
  Math.max(1, Math.floor(((room + TOP) * KEPT_SHARE - TOP - keptTall(1) + KEPT_ROW) / KEPT_ROW));
// When you last had Activity in sight (new-since.js), looked at this often, and kept for the next start a little less.
const LOOK_MS = 2000,
  KEEP_MS = 60_000;
const ROWS_KEPT = "activity.rows"; // localStorage: how many rows it had, so it's as tall from the start of the next one.
// This many of its rows in sight are a look at it.
const SEEN = 2;
// A week, so Monday still has Friday's.
const DAYS = 7;

// Where work with no agent stands, as one of the states an agent has.
const isOn = ({ failure }) => Boolean(failure) && beingHandled(failure);
const standing = ({ state }, on) => {
  if (on) return "waiting";
  return stateOf(state).loud ? "wrong" : isPending(state) ? "waiting" : "idle";
};

// How it stands at its step, for the mark there in its card.
const nowOf = ({ state }) => stepState(isPending(state) ? "waiting" : null, stateOf(state).loud);

// A pull request's number is in its card. One that waits for you says for how long.
const isReview = (row) => Boolean(row.asked);
const isDraft = (row) => Boolean(row.number) && row.state === "draft";
const aged = (row) => row.number && !isReview(row) && row.at;
function differentParts(rows) {
  let first;
  for (const row of rows) {
    if (!isDraft(row)) continue;
    const part = changeIn(row.title)?.part ?? "";
    if (first !== undefined && part !== first) return true;
    first = part;
  }
  return false;
}
// A draft has the part it's of at its end where that leaves its name whole or enough of it to be
// told from the next: about 22 letters, and more than a state does, since the state is worth more than a part.
const BESIDE_PART = 160;
const partOf = (row, width) => {
  const part = changeIn(row.title)?.part,
    name = Math.min(BESIDE_PART, textPx(row.name, TEXT));
  return part && beside(row, width) - textPx(part, TEXT) >= name ? part : null;
};
const needsYou = (row) => (isCloud(row) ? waitsOnYou(row) : !isReview(row) && isYours(row));
const standsOf = (row) =>
  isCloud(row) ? "" : isReview(row) ? waitSays(row) : row.number ? stateOf(row.state).says : wordsOf(row);
const beside = (row, width) =>
  width - SIDES_PX - INDENT_PX - 2 * GAP - ICON - (aged(row) ? textPx(pullAge(row.at), TEXT) + GAP : 0);
const roomFor = (rows, width) => rows.every((row) => beside(row, width) - textPx(standsOf(row), TEXT) >= NAME_LEAST);
// What a row says at its end, or null. `fits` is whether the longest of its list has room there.
function endsWith(row, fits, width, parts) {
  if (isReview(row) && !fits) return pullAge(row.asked);
  if (isDraft(row)) return parts && partOf(row, width);
  if (row.parked) {
    const reason = `parked: ${row.parked}`;
    return beside(row, width) - textPx(reason, TEXT) >= Math.min(NAME_LEAST, textPx(row.name, TEXT))
      ? reason
      : "parked";
  }
  return fits ? standsOf(row) : null;
}
// What one that's only on this computer says, in the most words that fit whole, or null for any other row.
const plainly = (row, width) => {
  if (!isOnlyHere(row)) return null;
  const says = saysOf(row);
  return says.find((words) => textPx(words, TEXT) <= width - SIDES_PX - INDENT_PX - GAP - ICON) ?? says.at(-1);
};

const copyPicture = imageCopier("side-images");

export class Sections {
  constructor(cx, persist) {
    this.log = new ActivityLog(
      DAYS,
      undefined,
      (said, cx) => tellDay(said, { projectOf: projectIn, askIn }, cx, !this.log.ready),
      "the sidebar",
    );
    this.activityWaits = new Waits();
    this.times = new WeakMap(); // A row's view -> the time it actually drew.
    this.dueTimes = [];
    this.copy = new ChatCopy();
    this.thumbs = new Thumbs();
    this.gists = new Gists({
      read: (entry) => readTextFile(reportPath(entry)),
      find: finder(copyPicture, home()),
      found: (picture, cx) => this.thumbs.cut(picture, cx),
    });
    this.cards = new HoverCards();
    this.clicks = new Clicks();
    this.laid = []; // What the last draw put in the list, in order: { id, section, margin, heading }.
    this.heights = new Map(); // A row's id -> how tall it was laid out.
    this.within = null; // As the agents' (agents.js).
    this.outAt = this.restsOn = null; // The cloud session whose arrow is there, and the one the pointer came to last.
    this.views = null; // The same.
    this.kept = ""; // What the last draw kept at the bottom edge, to tell when that changes.
    this.faces = new Map(); // A section's id -> how its heading is drawn over the list (top-heading.js).
    this.top = null; // That strip, set by the view.
    this.listed = new Map(); // A section's id -> its rows as room.js takes them, while it's open.
    this.fits = null; // A section's id -> how many of them there's room for, once that's known.
    this.givesWay = false; // Whether they went or came for the rows' room by themselves, with no heading left or coming.
    this.form = isFolded(HILLS) ? "shut" : "town"; // What the town under the list is, one of FORMS, and how high as that, which the view knows.
    this.townHigh = (_form) => 0;
    this.airIn = (_whole) => 0; // How much of a list so high the sections leave the sky over the town, which the view knows as well.
    this.skyIn = (_form, _whole, _free) => null; // How high that is with so much free under the list, or null where there's none.
    this.sky = null; // The same as it is now.
    this.cameAt = -Infinity; // When the sidebar last unfolded. As it does, all the room there is is given out at once.
    this.freeAt = null; // Since when there's room nobody has taken.
    this.whole = null; // How high the list is with the town under it, which the view measures: a room measured without it can be one draw old.
    this.pipeline = new Pipeline(
      cx,
      persist,
      nameOf,
      () => this.cloud?.found ?? [],
      () => this.reviews.own,
    );
    this.work = new Work(this.pipeline, this.log, persist);
    this.reviews = new Reviews(
      cx,
      persist,
      () =>
        this.motion?.has("reviews-more") ||
        this.motion?.has("prs-more") ||
        [this.cards, this.within].some((cards) => cards?.over.size > 0),
    );
    this.cloud = new Cloud(
      cx,
      persist,
      () => this.motion?.has("cloud-more") || [this.cards, this.within].some((cards) => cards?.over.size > 0),
    );
    if (!persist) return;
    takeOver("sections", this, ["kept", "form", "fits", "sky"], ["heights", "whole"]);
    this.looked = { at: 0, kept: 0 };
    if (!since()) keepSince(JSON.parse(localStorage.getItem(SINCE) ?? "null"));
    cx.spawn((cx) => this.log.watch(cx));
    cx.spawn((cx) => this.gists.watch(cx));
  }

  // The work none of the agents Home shows has, as Home shows it (shared/home-data.js): what's no agent's, and what's
  // a helper's, which has no card there. `agents` is what the agents' own forHome gave, which also says whose is whose.
  forHome(agents) {
    return this.work.besides(new Set(agents.map(({ address }) => address))).map(({ row, by }) => {
      const on = isOn(row);
      return {
        id: row.id,
        name: row.name,
        number: row.number ?? null,
        ...(aged(row) && { at: row.at, opened: row.opened }),
        ...(row.parked && { parked: row.parked }),
        repo: (row.number && row.repo) || null,
        icon: markOf(row),
        kind: kindOf(row),
        hue: on ? "muted" : hueName(row),
        state: standing(row, on),
        says: spelled(row),
        counts: row.state === "lines" ? countsOf(row) : null,
        url: row.url ?? null,
        address: row.address ?? null,
        ...(showsCode(row) && { folder: row.folder, whose: row.whose, code: row.state, opens: row.opens ?? null }),
        by,
        ...(isOnlyHere(row) && onHome(row)),
        ...(row.failure && { failure: row.failure }),
      };
    });
  }

  // What's known of links to GitHub, told again when any of it changes (shared/links.js). What GitHub said last wins over the log.
  tellLinks() {
    const from = [this.log.links, this.pipeline.found, this.reviews.found];
    if (from.every((one, i) => one === this.linksFrom?.[i])) return;
    this.linksFrom = from;
    const known = new Map(this.log.links);
    for (const row of [...this.pipeline.rows(), ...this.reviews.rows]) {
      const key = linkKey(row.url);
      if (!key || (known.has(key) && !row.number)) continue;
      known.set(key, {
        what: row.number ? `Pull request #${row.number} on GitHub` : "CI run on GitHub",
        kind: kindOf(row),
        title: row.title ?? row.name,
        icon: markOf(row),
        color: isReview(row) ? "muted" : hueName(row),
        says: isReview(row) ? "waiting for your review" : stateOf(row.state).says,
      });
    }
    tell(LINKS, known);
  }

  // The lists of one line each, in order: the cloud's sessions, since they're agents too, the reviews, then the work, without what a
  // copy of this repo hides.
  groups() {
    const { rows, notice } = this.reviews,
      cloud = this.cloud.group();
    return [
      ...(cloud ? [cloud] : []),
      ...(rows.length || notice ? [{ ...REVIEWS, tip: rows.length ? this.reviews.tip() : null, rows }] : []),
      ...grouped(this.work.loose),
    ].filter(({ id }) => !hides(id));
  }
  // Each section's rows are drawn through here, which notes what they are and how tall they come
  // out, so `bottom` knows which headings are below the edge and the list can scroll to one.
  // `tall` is for what's always as tall.
  lay(section, id, el, { margin = 0, heading = false, tall = null } = {}) {
    this.laid.push({ section, id, margin, heading, tall });
    return tall === null
      ? el.map(
          sized(id.replace(" ", "-"), (tall, cx) => {
            this.heights.set(id, tall);
            this.moved(cx);
          }),
        )
      : el;
  }

  // Work with no agent of its own here, like a pull request whose session has closed: a section for each kind, since
  // under the agents it read as more of them. Drawn once they are, since that's what says whose work is whose.
  inWork(t, width) {
    const all = this.groups();
    if (isFolded(CLOUD.id) || !all.some(({ id }) => id === CLOUD.id)) this.outAt = null; // As under the rows, below.
    const had = ({ id, rows }) => (id === CLOUD.id && !this.cut(id, rows).more ? lookOf(t).apart : 0);
    return all.flatMap(({ id, rows }) =>
      this.section(
        t,
        id,
        true,
        rows.length,
        () => {
          const fits = roomFor(rows, width),
            parts = id === "prs" && differentParts(rows),
            { shown, more } = this.cut(id, rows),
            needs = rows.filter(needsYou),
            first = [...needs, ...rows.filter((row) => !needs.includes(row))];
          // Herdr never says that the pointer left a row that went.
          if (id === CLOUD.id && !shown.some((row) => this.isOut(row))) this.outAt = null;
          this.listed.set(id, {
            id,
            least: Math.max(MOST[id], needs.length),
            rows: first.map((row) => tallOf(t, row)),
            under: underRows("line", had({ id, rows })) + (this.noticeFor(id) ? ROW : 0),
          });
          return [
            ...this.githubNotice(t, id),
            ...shown.map((row) =>
              this.own(t, `work-${row.id}`, (its) => this.loosely(its, row, fits, width, its === t, parts), {
                tall: tallOf(t, row),
                // One that failed says who's on it, which changes with no word of it in the row.
                look: row.failure
                  ? null
                  : this.lookOfRow(`work-${row.id}`, [
                      row,
                      plainly(row, width) ?? endsWith(row, fits, width, parts),
                      aged(row) && pullAge(row.at),
                      this.clicks.says(row.id),
                      isShown(row),
                      isCloud(row) && [
                        standsNow(row),
                        underSays(row),
                        this.cloudIn(row),
                        width,
                        whoIs(row.id),
                        isNameFirst(),
                        this.isOut(row),
                      ],
                    ]),
                over: isCloud(row) ? this.cloudOver(t, row, width) : null,
              }),
            ),
            ...(more ? [this.moreRow(t, id, more)] : []),
          ];
        },
        had({ id, rows }),
      ),
    );
  }
  noticeFor(id) {
    return id === REVIEWS.id && this.reviews.notice;
  }
  githubNotice(t, id) {
    const notice = this.noticeFor(id);
    return notice
      ? [
          h_flex()
            .id("github-notice")
            .h(ROW)
            .flex_none()
            .px(8)
            .gap(GAP)
            .items_center()
            .text_color(t.muted)
            .child(iconFirst(svg(NOTICE_ICON).size(ICON)))
            .child(
              line(notice)
                .min_w(0)
                .flex_1()
                .map(rowWeight)
                .map(tipOn(t, "github-notice", notice, { cut: TEXT })),
            )
            .children(dismissSignOut(t, notice, this.reviews.signOut)),
        ]
      : [];
  }
  // One section as the folded sidebar's card has it, which is all of that card, so nothing in it folds.
  inCard(t, id, width) {
    this.motion = t.motion;
    this.width = width;
    const top = (count) => this.heading(t, id, count, null, null).mb(HEADING_BOTTOM);
    if (id === "activity") return { top: top(0), rows: this.inActivity(t, width, true) };
    const rows = this.saying(id).rows ?? [],
      { shown, more } = this.cut(id, rows),
      fits = roomFor(rows, width),
      parts = id === "prs" && differentParts(rows);
    return {
      top: top(rows.length),
      rows: [
        ...this.githubNotice(t, id),
        ...shown.map((row) => this.loosely(t, row, fits, width, true, parts)),
        ...(more ? [this.moreRow(t, id, more)] : []),
      ],
    };
  }

  // Which of them the folded sidebar has a cell for, in the same order, each with its icon. A number stands there only where it's worth a
  // glance: `count` is of those that failed, red with their icon, or that need you, or how many wait for your review or run in the cloud.
  cells() {
    const cells = this.groups().map(({ id, name, rows }) => {
      const wrong = rows.filter(
          (row) => !isCloud(row) && !isReview(row) && stateOf(row.state).loud && !isOn(row),
        ).length,
        needs = rows.filter((row) => isCloud(row) && waitsOnYou(row)).length;
      return {
        id,
        name,
        icon: SECTION_ICONS[id],
        tone: wrong ? "wrong" : needs ? "needs" : null,
        count: wrong || needs || (COUNTED.has(id) ? rows.length : 0),
      };
    });
    return this.hasActivity() || this.keptRows(0)
      ? [...cells, { id: "activity", name: ACTIVITY, icon: SECTION_ICONS.activity, tone: null, count: 0 }]
      : cells;
  }
  // What you decided alone gives it no row, so then it isn't there.
  hasActivity() {
    return this.log.entries.some(isNews) && !hides("activity");
  }
  // Leave one row on the first start. A measured zero is a real empty list.
  isReading() {
    return !this.log.ready && !this.log.failed && !this.log.entries.length;
  }
  keptRows(first = 1) {
    return this.isReading() && !hides("activity") ? Number(localStorage.getItem(ROWS_KEPT) ?? first) : 0;
  }
  // Unfolds the sidebar at one of them, open.
  opensAt(id) {
    localStorage.setItem(`${id}.folded`, "false");
    this.reveal = id;
  }

  // A team can be asked for more than there's room for, a long list of drafts would bury the rest, and so would a busy day's Activity. It
  // never folds just one, since the button takes its room, nor what needs you. `less` is how many rows' room something else takes.
  cut(id, rows, less = 0) {
    const needs = id === "activity" ? 0 : rows.filter(needsYou).length,
      most = Math.max((this.within ? CARD_MOST : (this.fits?.[id] ?? MOST[id])) - less, needs);
    if (rows.length <= most + 1) return { shown: rows, more: null };
    const all = localStorage.getItem(`${id}.all`) === allOf(id);
    let others = most - needs;
    return {
      shown: all ? rows : rows.filter((row) => (needs && needsYou(row)) || others-- > 0),
      more: all ? "Show fewer" : `Show ${rows.length - most} more`,
    };
  }
  moreRow(t, section, says) {
    const id = `${section}-more`,
      key = `${section}.all`;
    this.motion = t.motion; // It knows when the pointer is on this.
    return this.quietRow(t, id, says).on_click((_e, cx) => {
      localStorage.setItem(key, localStorage.getItem(key) === allOf(section) ? "" : allOf(section));
      asksFor("all of a section", cx);
    });
  }
  // A line of words under a section's rows, which does something.
  quietRow(t, id, says) {
    return h_flex()
      .id(id)
      .h(ROW)
      .flex_none()
      .px(8)
      .pl(8 + INDENT_PX)
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .text_color(t.muted)
      .map(lights(t, id))
      .hover((s) => s.text_color(t.foreground))
      .child(says);
  }

  // A row as a view of its own, where the view has set that up (shared/row-views.js).
  own(t, id, draw, { tall = ROW, look = null, over = null } = {}) {
    return this.views ? this.views.row(t, id, draw, { tall, look, over }) : draw(t);
  }
  // What the row called `id` is drawn from, as one string, or null while its card is up, which is drawn with it. The list draws two or
  // three times a second while sessions work, and without this each row did too: 3 seconds of every minute (2026-12-24).
  lookOfRow(id, from) {
    return this.cards.holds(id) ? null : JSON.stringify(from);
  }

  // A pull request with a checkout shows its code beside you. Its arrow goes to GitHub.
  // A run or a pull request without a checkout goes to the browser from anywhere on the row.
  loosely(t, row, fits, width, inList = true, parts = false) {
    const at = row.asked || aged(row),
      time = at && pullAge(at);
    if (time && t.motion.own) this.times.set(t.motion.own, { at, time, pull: true });
    const age = time && !isReview(row) ? [line(time).flex_none().text_color(lookOf(t).faint)] : [];
    if (row.failure) return this.failed(t, row, age);
    if (isCloud(row)) return this.cloudRow(t, row, width, inList);
    const loud = !isReview(row) && stateOf(row.state).loud,
      clicked = this.clicks.says(row.id),
      plain = plainly(row, width),
      says = clicked ?? (plain ? null : endsWith(row, fits, width, parts)),
      code = showsCode(row),
      leaving = (cx) => this.cards.goes(cx);
    const el = h_flex()
      .id(`work-${row.id}`)
      .h(ROW)
      .px(8)
      .gap(GAP)
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, `work-${row.id}`))
      .when(isShown(row), (e) => e.bg(t.selected))
      .when(code, (e) => e.map(changeMenu(row, leaving)))
      .when(Boolean(row.number && row.repo && !isReview(row)), (e) => e.map(pullMenu(row, leaving)))
      .on_click((_e, cx) => {
        this.cards.hide(cx);
        this.clicks.press(row, cx, goTo);
        this.cards.redraw(cx);
        if (!row.url && !this.clicks.says(row.id)) this.within?.hide(cx);
      })
      .child(
        iconFirst(
          svg(rowMark(row))
            .size(ICON)
            .text_color(isReview(row) ? t.muted : hueOf(t, row)),
        ),
      )
      .child(nameWords(t, (!clicked && plain) || row.name, loud, row.id, true).flex_1())
      // Where there's no room for it, the mark's color and the card say it, and only what a click did takes the name's.
      .when(Boolean(says), (e) =>
        e.child(
          line(says)
            .flex_none()
            .text_color(loud && !clicked ? stateColor(t, "wrong") : lookOf(t).faint),
        ),
      )
      .children(age)
      .child(
        h_flex()
          .w(ICON)
          .flex_none()
          .justify_center()
          .children(
            !code
              ? [row.url ? pageArrow(t, row) : svg("mods/tc-docs/arrow-right.svg").size(OUT_PX).text_color(t.dim)]
              : row.address
                ? [
                    trade(t, `work-${row.id}`, null, {
                      id: `work-${row.id}-session`,
                      icon: TO_SESSION.icon,
                      tip: row.opens ? `Go to ${called(row.opens)}` : TO_SESSION.label,
                      line: ICON,
                      keeps: isShown(row),
                      does: (cx) => {
                        leaving(cx);
                        this.clicks.go(row, cx, goTo);
                        if (!this.clicks.says(row.id)) this.within?.hide(cx);
                      },
                    }),
                  ]
                : [],
          ),
      );
    return div()
      .id(`work-row-${row.id}`)
      .flex_none()
      .child(
        this.cards.card(
          `work-${row.id}`,
          t,
          el,
          () => (isReview(row) ? reviewCard(t, row) : this.workCard(t, row, stepsFor(row))),
          { beside: true },
        ),
      );
  }

  // The project a cloud session is in, where its list's rows don't all share it.
  cloudIn(row) {
    const { rows } = this.cloud,
      usual = usualIn(
        this,
        CLOUD.id,
        rows.map(({ repo }) => projectIn({ repo: repo?.repo })),
      );
    return row.repo ? inRepo({ repo: row.repo.repo }, true, usual) : "";
  }

  // The ring that turns in its row, which the list draws over it where the row is a view of its own (docs/mods.md, "What a drawing costs"), and
  // the keyboard's arrow over that. Under the row's own arrow it's gone: Herdr draws what turns over all else, and changes its color for no pointer.
  cloudOver(t, row, width) {
    if (!isTurning(row)) return null;
    const { x, top, line } = AGENT_ROW,
      room = stepsPx(width),
      ring = this.isOut(row) ? null : cloudRing(t, row, room),
      box = (tall) =>
        div()
          .absolute()
          .top(top + (line - tall) / 2)
          .right(x)
          .w(cloudPx(row, room))
          .h(tall);
    return [ring && box(STEPS_H).child(ring), box(OUT_LINE).child(keyStop(t, this.outOf(row)))];
  }
  // Whether the pointer has rested on it, so its arrow is there. One that only crosses the rows changes none of them, and has none drawn.
  isOut(row) {
    return this.outAt === row.id;
  }
  rests(row, over, cx) {
    if (over) this.restsOn = row.id;
    else {
      if (this.restsOn === row.id) this.restsOn = null; // Herdr can say it came to the next one before it says it left this one.
      if (this.isOut(row)) {
        this.outAt = null;
        this.cards.redraw(cx);
      }
      return;
    }
    cx.timer.after(REST_MS, (cx) => {
      if (this.restsOn !== row.id || waitsOnYou(row)) return;
      this.outAt = row.id;
      this.cards.redraw(cx);
    });
  }
  // The arrow at its right end, where its steps or its one mark are, while the pointer or the keyboard is on it (row-end.js).
  outOf(row) {
    return {
      id: `work-${row.id}-out`,
      icon: OUT_ARROW,
      tip: opensOut(row),
      line: OUT_LINE,
      px: OUT_PX,
      sign: true,
      keeps: this.isOut(row),
      does: (cx) => this.pressOf(row, cx),
    };
  }
  pressOf(row, cx) {
    this.cards.hide(cx);
    this.clicks.press(row, cx, goTo);
    this.cards.redraw(cx);
  }

  // A session in the cloud, on an agent's two lines with an agent's marks at the same places, and under its name what's known of its work. A press
  // opens it in the browser, which the heading says of all of them, so only the one you're on has its arrow. What needs you keeps its red mark even
  // then. An idle one is dimmed, so what's at work reads first.
  // `inList` is off in a view of its own, where the list draws what turns.
  cloudRow(t, row, width, inList) {
    const id = `work-${row.id}`,
      { faint, apart: between, corner } = lookOf(t),
      { x, top, under, apart, line: high, status } = AGENT_ROW,
      clicked = this.clicks.says(row.id),
      { lead, says } = underSays(row),
      isIdle = standsNow(row) === "idle",
      { lead: name } = namesOf(row.name, row.id),
      // What's beside its name, as an agent's row has it (besideName in agents.js): the project it's in, which never cuts the name.
      free =
        width -
        SIDES_PX -
        INDENT_PX -
        GAP -
        cloudPx(row, stepsPx(width)) -
        BESIDE_NAME -
        textPx(name, TEXT) * NAME_WIDER,
      fits = (words) => Boolean(words) && textPx(words, TEXT) <= free,
      place = this.cloudIn(row),
      beside = fits(place) ? place : "",
      end = cloudEnd(t, row, stepsPx(width), inList);
    const el = v_flex()
      .id(id)
      .role("link")
      .accessibility_label(opensOut(row))
      .px(x)
      .pt(top)
      .pb(under)
      .mb(between)
      .gap(apart)
      .rounded(corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_hover((over, cx) => this.rests(row, over, cx))
      .on_click((_e, cx) => this.pressOf(row, cx))
      .child(
        h_flex()
          .h(high)
          .gap(GAP)
          .items_center()
          .child(iconFirst(cloudMark(t, row, this.cards.moving(id))).when(isIdle, (e) => e.opacity(IDLE)))
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .gap(BESIDE_NAME)
              .items_center()
              .child(
                isIdle
                  ? nameWeight(div().h(high).line_height(`${high}px`).min_w(0).truncate())
                      .text_color(t.muted)
                      .child(name)
                  : nameWords(t, name, waitsOnYou(row), row.id),
              )
              .when(Boolean(beside) && !clicked, (e) => e.child(whoWords(t, line(beside).flex_none()))),
          )
          .when(Boolean(clicked), (e) => e.child(line(clicked).flex_none().text_color(faint)))
          .child(
            waitsOnYou(row)
              ? h_flex()
                  .relative()
                  .h(OUT_LINE)
                  .flex_none()
                  .items_center()
                  .child(end)
                  .child(keyStop(t, { ...this.outOf(row), bare: true }))
              : trade(t, null, h_flex().h(OUT_LINE).items_center().child(end), {
                  ...this.outOf(row),
                  stops: inList || !isTurning(row),
                }),
          ),
      )
      .when(Boolean(lead || says), (e) =>
        e.child(
          h_flex()
            .h(status)
            .pl(ICON + GAP)
            .gap(5)
            .text_color(isIdle ? faint : t.muted)
            .children(
              [
                lead && line(lead).flex_none().text_color(t.muted),
                lead && says && line("·").flex_none(),
                says && line(says).min_w(0),
              ].filter(Boolean),
            ),
        ),
      );
    return div()
      .id(`work-row-${row.id}`)
      .flex_none()
      .child(this.cards.card(id, t, el, () => cloudCard(t, row, Date.now(), this.cards.moving(id)), { beside: true }));
  }

  // Every failure there's a card for, to know why before one is opened: the rows', and today's in the log.
  failures() {
    const now = Date.now(),
      today = ofToday(this.log.entries, now);
    return [...this.work.failures(), ...today.flatMap((entry) => failureIn(entry) ?? [])];
  }

  // One that CI failed, over two lines: what it is with Fix it at its end, and under it who has it and what failed.
  failed(t, row, age) {
    const id = `work-${row.id}`,
      { failure } = row,
      has = whoHas(failure),
      leaving = (cx) => this.cards.hide(cx),
      goes = has.on && has.to?.address;
    const does = [this.within && dismissMark(t, id, failure), rowButton(t, id, failure, leaving)].filter(Boolean),
      arrowBelow = does.length && !goes,
      arrow = h_flex()
        .w(ICON)
        .flex_none()
        .justify_center()
        .child(goes ? svg("mods/tc-docs/arrow-right.svg").size(OUT_PX).text_color(t.dim) : pageArrow(t, row));
    const el = v_flex()
      .id(id)
      .px(8)
      .pb(6)
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => {
        this.cards.hide(cx);
        this.clicks.press(row, cx, goTo);
        this.cards.redraw(cx);
        if (goes) this.within?.hide(cx);
      })
      .map(failureMenu(t, failure, (cx) => this.cards.goes(cx), row.number ? row.repo : null))
      .child(
        h_flex()
          .h(ROW + 2)
          .gap(GAP)
          .items_center()
          .child(
            iconFirst(
              svg(rowMark(row))
                .size(ICON)
                .text_color(has.on ? t.muted : hueOf(t, row)),
            ),
          )
          .child(nameWords(t, row.name, !has.on, id).flex_1())
          .children(does)
          .children(arrowBelow ? [] : age)
          .children(arrowBelow ? [] : [arrow]),
      )
      .child(
        h_flex()
          .h(18)
          .line_height("18px")
          .pl(ICON + GAP)
          .gap(GAP)
          .items_center()
          .text_color(t.muted)
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .children(this.clicks.says(row.id) ? [line(this.clicks.says(row.id))] : failureLine(t, failure, has)),
          )
          // The button has the end of the line above, so the arrow is under it, in the column the other rows have theirs.
          .children(arrowBelow ? [...age, arrow] : []),
      );
    return div()
      .id(`work-row-${row.id}`)
      .flex_none()
      .child(
        this.cards.card(
          id,
          t,
          el,
          () =>
            failureCard(
              t,
              {
                id: row.id,
                icon: markOf(row),
                kind: kindOf(row),
                title: row.name,
                failure,
                rest: [...row.also.flatMap((one) => linesOf(t, { ...one, also: [] }, null)), ...this.dates(t, row)],
              },
              (cx) => this.cards.goes(cx),
            ),
          { beside: true },
        ),
      );
  }

  dates(t, row) {
    return aged(row) ? [{ icon: "mods/tc-docs/history.svg", color: t.muted, says: pullDates(row) }] : [];
  }
  workCard(t, row, steps) {
    return agentCard(t, {
      id: row.id,
      name: row.name,
      leaving: (cx) => this.cards.goes(cx),
      icon: svg(markOf(row)).size(ICON).flex_none().text_color(hueOf(t, row)),
      who: whoAre(row.by),
      note:
        [kindOf(row), byline(row.by), !row.url && !showsCode(row) && row.opens && `opens ${called(row.opens)}`]
          .filter(Boolean)
          .join(", ") || null,
      steps,
      now: nowOf(row),
      work: [...linesOf(t, row, steps), ...this.dates(t, row)],
      ...(isOnlyHere(row) && {
        task: saysOf(row)[1],
        shows: div()
          .text_color(t.muted)
          .child(
            whyOf(
              row,
              row.by.map((name) => called(name)),
              row.opens && called(row.opens),
            ),
          ),
      }),
    });
  }

  openingRows() {
    const ids = [];
    for (const { id, rows } of this.groups()) {
      if (!isFolded(id)) for (const row of this.cut(id, rows).shown) ids.push(`work-${row.id}`);
    }
    if (this.hasActivity() && !isFolded("activity"))
      for (const row of this.cut("activity", this.dayRows()).shown) ids.push(`activity-${row.key}`);
    return ids;
  }

  rows(t, width) {
    this.laid = [];
    this.listed.clear();
    this.motion = t.motion;
    this.faces.clear();
    this.width = width;
    return [...this.inWork(t, width), ...this.inActivity(t, width)];
  }

  // Today, a row for each piece of work, as the Activity page has it, so one that did ten things is one row that says so. The newest few show,
  // and the rest are a press away. Before today has anything, the last few from before it.
  inActivity(t, width, inCard = false) {
    // The card has its own fixed heading and scroll. Only the open list measures the section.
    const section = (rows, count, draw) =>
      inCard
        ? draw()
        : this.section(t, "activity", count === null || this.hasActivity(), count, () => {
            this.listDay(rows);
            return draw();
          });
    if (this.activityWaits.look(this.isReading(), t.motion.cx).waiting) {
      const rows = this.keptRows();
      if (!rows) return [];
      return section(rows, null, () => {
        return [
          this.activityWaits
            .box(
              "activity-room",
              div()
                .id("activity-room")
                .relative()
                .h(rows * ROW)
                .flex_none(),
              rows * ROW,
            )
            .children(this.activityBars(t, rows)),
        ];
      });
    }
    const { shown, tall, whole, lines, bars } = this.dayLines(t, width);
    if (!inCard && tall !== this.activityTall) localStorage.setItem(ROWS_KEPT, String((this.activityTall = tall)));
    return section(whole, 0, () => {
      return !this.activityWaits.wait
        ? lines()
        : [
            this.activityWaits
              .box("activity-room", v_flex().id("activity-room").relative().flex_none(), tall * ROW || undefined)
              .child(this.activityWaits.fade(v_flex().id("activity-rows")).flex_none().children(lines()))
              .children(this.activityBars(t, shown.length, bars)),
          ];
    });
  }
  listDay(rows) {
    this.listed.set("activity", {
      id: "activity",
      least: MOST.activity,
      rows: Array(rows).fill(ROW),
      under: underRows("line"),
    });
  }
  // Its rows, how many lines they take, how many all of them would, and how wide their words are for the bars that stand in for them.
  dayLines(t, width) {
    const now = Date.now(),
      room = width - SIDES_PX - INDENT_PX,
      rows = this.dayRows(now);
    const live = running();
    // The first older entry and the line above it have to fit together.
    const fresh = rows.length && divided(rows, since()?.line, undefined, isNews).fresh.length,
      split = fresh > 0 && fresh < rows.length,
      plain = this.cut("activity", rows),
      { shown, more: rest } = split && fresh < plain.shown.length ? this.cut("activity", rows, 1) : plain,
      under = split && fresh < shown.length ? fresh - 1 : -1;
    this.gists.want(shown.map(({ entry }) => entry));
    const tall = shown.length + (under >= 0) + (rest !== null);
    const today = dayOf(now);
    const usual = usualIn(
      this,
      "activity",
      rows.map(({ entry }) => projectIn(entry)),
    );
    const beside = ({ entry, more }) => ({ room, place: inRepo(entry, true, usual), count: allSays([entry, ...more]) });
    const lines = () => [
      ...shown.flatMap((row, i) => {
        const { entry } = row,
          id = `activity-${row.key}`,
          has = {
            ...beside(row),
            address: live.get(entry.by)?.address,
            app: appOf(this.log.apps, entry, live),
            last: i === shown.length - 1 || i === under,
          };
        return [
          this.own(t, id, (t) => this.entry(t, row, has), {
            look: this.lookOfRow(id, [today, row.kind, row.at, row.title, keyOf(entry), has]),
          }),
          ...(i === under ? [sinceLine(t, since().line, { now }).h(ROW).px(8)] : []),
        ];
      }),
      ...(rest ? [this.moreRow(t, "activity", rest)] : []),
    ];
    const bars = () =>
      shown.map((row) => {
        const time = activityTime(row.at, now);
        return {
          name: drawnPx(this.entrySays(row, beside(row), time).title, TEXT),
          end: drawnPx(time, TEXT),
        };
      });
    return { shown, tall, whole: rows.length + Number(split), lines, bars };
  }
  activityBars(t, rows, real) {
    return this.activityWaits.bars("activity-wait", (come) =>
      rowBars(t, { pad: 0, gap: GAP, end: 44, rows: Math.min(rows, ROWS), real: come ? real?.() : [] }),
    );
  }
  // What they're from is the same until the log has more, and a draw asks for them more than once.
  dayRows(now = Date.now()) {
    const { made } = this.log,
      day = dayOf(now),
      was = this.rowsOf;
    if (was?.made === made && was.day === day) return was.rows;
    const rows = dayRows(made ?? [], { now, before: BEFORE });
    this.rowsOf = { made, day, rows };
    return rows;
  }

  // The visible window already checks for a visit every quarter second. Once a minute, wake just the rows whose time changed.
  refreshTimes(cx, now) {
    const minute = Math.floor(now / 60_000);
    if (this.minute !== minute && this.views) {
      this.minute = minute;
      this.dueTimes = [];
      for (const own of this.views.views.values()) {
        const was = this.times.get(own);
        if (was && was.time !== (was.pull ? pullAge : activityTime)(was.at, now)) this.dueTimes.push(own);
      }
    }
    if (!this.dueTimes.length) return;
    for (const own of this.dueTimes.splice(0, TIMES_TOGETHER)) drawRow(cx, own);
  }

  // Notes that you're looking at Activity, here or on its page, and draws both once the line in it moves. `open` is whether
  // the sidebar is.
  lookAgain(cx, open, now = Date.now()) {
    this.refreshTimes(cx, now);
    const { looked } = this;
    // Something new is looked at right away, or its button would say so for a moment under your eyes.
    const newest = newestOf(this.log.entries);
    if (!looked || (now - looked.at < LOOK_MS && newest === looked.newest)) return;
    Object.assign(looked, { at: now, newest });
    const active = window()?.active;
    if (!isThere({ active, spot: globalThis.window?.mouse_position?.() }, now) || !this.log.ready) return;
    if (!(open ? this.inView() : this.within?.shows("rail-activity")) && !shownPages().includes("activity")) return;
    const moved = look(now, newest, this.cards.over.size > 0);
    if (moved || now - looked.kept >= KEEP_MS) {
      looked.kept = now;
      localStorage.setItem(SINCE, JSON.stringify(since()));
    }
    if (!moved) return;
    wake(SINCE);
    asksFor("what's new in Activity", cx);
  }
  // Whether something came to Activity since you last looked at it, here or on its page.
  hasNews() {
    return newestOf(this.log.entries) > (since()?.seen ?? Infinity);
  }
  // Whether its first rows are on screen in the list, however far that is scrolled.
  inView() {
    const { above, room, scroll } = this.look ?? {};
    if (above === undefined || !room) return false;
    const placed = this.placed(above),
      rows = placed.find(({ id }) => id === "rows activity"),
      start = placed.find((row) => row.heading && row.section === "activity")?.end,
      top = scroll.offset().y;
    return Boolean(rows) && start + SEEN * ROW <= top + room && rows.end - SEEN * ROW >= top;
  }

  // Folds the hills under the list away to a heading, or brings them back, at once and not once the list has held still.
  foldTown(cx) {
    const opens = isFolded(HILLS);
    localStorage.setItem(`${HILLS}.folded`, String(!opens));
    if (!opens && this.form) this.wasTown = this.form; // On their way out for the rows' room, it's what they were.
    this.cameAt = Date.now();
    this.form = this.gives()?.form ?? null;
    this.givesWay = !this.form; // With no room for their heading either, they go as those do.
    if (opens) this.sky = this.skyNow(); // With them, and not once the list has held still.
    this.motion.fold(HILLS, opens, cx);
    asksFor("the hills folded", cx);
  }
  // A heading that folds its rows.
  // `had` is the room its last row has under it by itself.
  section(t, id, any, count, rows, had = 0) {
    if (!any) return [];
    const key = `${id}.folded`,
      folded = isFolded(id);
    const press = (cx) => {
      localStorage.setItem(key, String(!folded));
      t.motion.fold(`rows-${id}`, folded, cx);
      asksFor("a section folded", cx);
    };
    // Folded from over the list, its heading stays where it was pressed, with what's under the section right below it.
    // Drawn between two draws too, so what it says is settled here: its rows can all have gone since.
    const says = this.saying(id);
    this.faces.set(id, {
      press: (cx) => {
        if (!folded) this.top.goes(this.spots().find((spot) => spot.id === id).at, cx);
        press(cx);
      },
      draw: (live, t) =>
        this.heading(t, id, count, folded, live ? (cx) => this.top.press(id, cx) : null, "-top", live, says),
    });
    return [
      this.lay(id, `rule ${id}`, lineOver(id, t), { margin: SECTION_END, tall: 1 }),
      this.lay(id, `heading ${id}`, this.heading(t, id, count, folded, press).mt(HEADING_TOP).mb(HEADING_BOTTOM), {
        margin: HEADING_TOP + HEADING_BOTTOM,
        heading: true,
        tall: ROW,
      }),
      // One thing to the list, so it's one to scroll to.
      ...t.motion
        .folded(`rows-${id}`, !folded, () => [...rows(), rowsEnd(id, "line", had)])
        .map((el) => this.lay(id, `rows ${id}`, el)),
    ];
  }

  /** @returns {{ name?: string, says?: string, tip?: string, rows?: { failure: object | null, name?: string, review?: string, push?: any, asked?: number, at?: number, parked?: string }[] }} */
  saying(id) {
    return this.groups().find((group) => group.id === id) ?? {};
  }
  // What `id`'s rows come to while they're folded away (shared/folded-says.js).
  worth(id, { rows = [] }) {
    // Only today's, and its rows are the last ones from before it while it has none.
    const day = dayOf(Date.now());
    if (id === "activity")
      return this.dayRows()
        .filter(({ at }) => dayOf(at) === day)
        .map(({ kind, title, entry, at }) => {
          const wrong = kind === "wrong" && !entry.fixed;
          return { says: title || this.gists.title(entry), at, wrong, icon: wrong ? "failed" : null };
        });
    // Its count is only of those that wait on you while any does.
    if (id === CLOUD.id)
      return (rows.some(waitsOnYou) ? rows.filter(waitsOnYou) : rows).map((row) => ({
        says: waitsOnYou(row) ? called(row.name) : row.push && pushedSays(row.push),
        needs: waitsOnYou(row),
        who: { program: programOf(row), address: row.id },
        at: row.push?.at,
      }));
    return rows.map((row) => {
      const on = isOn(row);
      return {
        says: isOnlyHere(row) ? [saysOf(row)[0], row.name] : row.name,
        wrong: !isReview(row) && standing(row, on) === "wrong",
        icon: isReview(row) ? null : row.state,
        left: Boolean(row.failure) && !on,
        at: isReview(row) ? 0 : row.at, // They're in the order to do them in, so it's the first.
      };
    });
  }
  // `marked` is whether the heading has the mark of a failure nobody has, which is then the one to name, with no mark of its own.
  endOf(t, id, says, count, { open, copy, more = 0, marked = false, live = true, gives = false }) {
    const iconOf = ({ wrong, icon }) => (wrong && !marked ? { path: stateOf(icon).icon, color: t.wrong } : null);
    return foldedSays(
      t,
      `${id}${copy}`,
      () => this.worth(id, says).map((row) => ({ ...row, wrong: marked ? row.left : row.wrong, icon: iconOf(row) })),
      {
        open,
        fold: `rows-${id}`,
        room: headRoom(this.width, says.name, count, more),
        dot: false,
        tip: live,
        gives,
        all: id === CLOUD.id,
      },
    );
  }
  // `live` is false for its look alone, where nothing can be pressed.
  // One at the list's bottom is `closed`, since its rows are out of sight, and has the arrow at rest only if it's `folded` too.
  heading(
    t,
    id,
    count,
    closed,
    onClick,
    copy = "",
    live = true,
    { name, says, tip, rows = [] } = this.saying(id),
    folded = closed,
  ) {
    if (id !== "activity") {
      // One nobody has is still told while its row is out of sight.
      const isLeft = (closed || copy) && this.saying(id).rows?.some((row) => row.failure && !isOn(row)),
        icon = SECTION_ICONS[id],
        // Failed has the same icon of its own, which takes the color while it's there.
        own = isLeft && !folded && icon === stateOf("failed").icon,
        mark = isLeft && !own ? svg(stateOf("failed").icon).size(ICON).flex_none().text_color(t.wrong) : null,
        // Out of sight it counts only those that need you, as the Inbox's red number does.
        needs =
          closed || copy ? (this.saying(id).rows ?? []).filter((row) => isCloud(row) && waitsOnYou(row)).length : 0,
        // A draft still counts when its row shows CI instead. The tooltip gives the breakdown.
        drafts = id === "prs" ? rows.filter((row) => row.review === "draft").length : 0,
        counts = needs
          ? { count: needs, color: t.foreground, dot: true }
          : { count: id === "prs" ? count - rows.filter((row) => row.parked).length : count },
        under = drafts ? howMany(drafts, "draft") : tip;
      return heading(t, id, name, {
        label: t.foreground,
        ...counts,
        closed,
        folded,
        onClick,
        copy,
        mark,
        icon,
        iconColor: own ? t.wrong : null,
        says: this.endOf(t, id, { name, rows }, counts.count, {
          open: !folded,
          copy,
          more: (counts.dot ? DOT_PX : 0) + (mark ? ICON + 6 : 0),
          marked: Boolean(mark),
          live,
        }),
      })
        .when(live && id === "prs" && hiddenRepos().length > 0, (el) =>
          el.on_mouse_down("right", (e, cx) => {
            cx.stop_propagation();
            this.cards.goes(cx);
            openHidden(e.position);
          }),
        )
        .map(tipOn(t, `section-${id}${copy}`, live && (under ? { title: says, under } : says))); // It can be in the list too.
    }
    return dayHeading(t, id, ACTIVITY, {
      width: this.width,
      label: t.foreground,
      closed,
      folded,
      onClick,
      copy,
      icon: SECTION_ICONS.activity,
      all: live
        ? (cx) => {
            this.cards.goes(cx);
            run("tc-docs.activity=all");
          }
        : null,
      says: this.endOf(t, id, { name: ACTIVITY }, 0, { open: !folded, copy, live, gives: true }), // "See all" is there.
    });
  }

  // ---- a long list, or a short window

  // Each row the last draw put in the list, with where it ends. `above` is how tall the agents are.
  placed(above) {
    let at = above;
    return this.laid.map((row) => ({
      ...row,
      end: (at += (row.tall ?? this.heights.get(row.id) ?? ROW) + row.margin),
    }));
  }

  // Where each section's rows start in the list, for the heading over it. Agents is first, and starts at its top.
  spots() {
    const { above } = this.look ?? {};
    return [
      { id: "agents", at: 0 },
      ...(above === undefined
        ? []
        : this.placed(above)
            .filter((row) => row.heading)
            .map((row) => ({ id: row.section, at: row.end }))),
    ];
  }

  // The ids of the rows a section has in sight, which Home leaves out while this is open beside it. As the list is at its
  // top, or each turn of the wheel here would move what's on Home. A section with its first few in sight counts whole,
  // since its count is over them and the rest are right under, and Home would say those few again. One that folds is told once it's done.
  inSight() {
    const { above, room } = this.look ?? {};
    if (above === undefined || !room) return [];
    if (this.motion?.folds.size) return this.sighted ?? [];
    const placed = this.placed(above),
      end = room + 1 - keptTall(this.below({ offset: () => ({ y: 0 }) }, above, room).length);
    const shows = (row) => Boolean(row) && row.end - Math.max(0, (this.heights.get(row.id) ?? ROW) - FEW * ROW) <= end;
    return (this.sighted = this.groups()
      .filter(({ id }) => shows(placed.find((row) => row.id === `rows ${id}`)))
      .flatMap(({ id, rows }) => [...(this.noticeFor(id) ? ["github-notice"] : []), ...rows.map(({ id }) => id)]));
  }

  limit(room) {
    return this.holding && keptTall(this.holding) + ROW < room ? this.holding : keptLimit(room);
  }
  // What stays at the list's bottom edge: each heading that is below it, so a section never goes
  // unseen. `above` is how tall the agents are and `room` the list with what is kept under it, so
  // what's kept never changes the answer.
  below(scroll, above, room) {
    if (above === undefined || !room) return [];
    // The measured height trails the moving rows by a draw. Keep headings before those rows push them out of sight.
    const agents = this.motion?.folds.get("agents");
    if (agents?.open && above > 0) above = Math.max(above, agents.tall);
    // A pixel of give, since sizes come back rounded at a zoom like 110%.
    const end = scroll.offset().y + room + 1,
      headings = [],
      all = this.placed(above).filter((one) => one.heading);
    for (const row of [...all].reverse()) {
      if (row.end <= end - keptTall(headings.length)) break;
      headings.unshift(row.section);
    }
    // In a list too short for them all, the ones that come next, and never fewer than one.
    const most = this.limit(room);
    return headings.length <= most
      ? headings
      : all
          .filter((row) => row.end > end - keptTall(most))
          .slice(0, most)
          .map((row) => row.section);
  }

  // Draws it, and takes room from the list rather than covering its last rows.
  bottom(t, scroll, above, room) {
    const headings = this.below(scroll, above, room);
    this.look = { scroll, above, room };
    this.kept = this.edge();
    if (!headings.length) return null;
    const counts = {
      activity: 0, // It says no number: HQ's row has what shipped today, and the page the rest.
      ...Object.fromEntries(this.groups().map(({ id, rows }) => [id, rows.length])),
    };
    // As Decided grows, losing one slot would drop every remaining heading by a whole row at once.
    // Follow changes in the room for headings, so scrolling through them still takes effect at once.
    return v_flex()
      .id("sections-below")
      .flex_none()
      .h(keptTall(headings.length) + HEADING_TOP + 1)
      .overflow_hidden()
      .transition("height", isStill() ? HELD : t.motion.walks("sections-below", this.limit(room), PICK))
      .px(8)
      .relative()
      .pt(HEADING_TOP + 1)
      .pb(HEADING_TOP - HEADING_BOTTOM)
      .child(sectionLine(t).top(0))
      .children(
        headings.map((id) =>
          this.heading(
            t,
            id,
            counts[id],
            true,
            (cx) => {
              localStorage.setItem(`${id}.folded`, "false");
              t.motion.fold(`rows-${id}`, true, cx);
              this.reveal = id;
              asksFor("a section folded", cx);
            },
            "-kept",
            true,
            undefined,
            isFolded(id),
          ).mb(HEADING_BOTTOM),
        ),
      );
  }

  // What's at the list's bottom: the headings kept there.
  edge() {
    const { scroll, above, room } = this.look;
    return this.below(scroll, above, room).join("|");
  }

  // How the room is given out: what the town under the list is (`placeOf` in town-strip.js), and how many rows each section has of what that
  // leaves (room.js). The town is whole however long the lists are, which scroll over it, and gone only where they'd have too few rows to be of use.
  // Folded, its heading is there for as long, since a press on that is what brings them back. One that shows all of its rows counts as if it
  // didn't, so a press for the rest moves nothing but what's under them. Null before anything was measured. Room that comes free is only taken
  // at once when it's more than SPARE, and else when it has been free for a while.
  gives(now = Date.now()) {
    const { above } = this.look ?? {},
      { whole } = this;
    if (above === undefined || !whole) return null;
    const placed = this.placed(above),
      lists = [...this.listed.values()],
      others = placed.reduce(
        (tall, { id, section }) => (id === `rows ${section}` ? tall - (this.heights.get(id) ?? ROW) : tall),
        lists.reduce((tall, { under = 0 }) => tall + under, placed.at(-1)?.end ?? above),
      ),
      least = Math.min(
        LEAST_ROWS * ROW,
        lists.reduce((tall, list) => tall + leastTall(list), others),
      );
    const forms = isFolded(HILLS) ? SHUT : FORMS;
    const given = (spare) => {
      const form = forms.find((form) => {
          if (!form) return true;
          const more = forms.indexOf(form) < forms.indexOf(this.form) ? spare * ROW : 0;
          return whole - this.townHigh(form) >= least + more;
        }),
        fits = shares(lists, whole - this.townHigh(form) - (form === "shut" ? 0 : this.airIn(whole)) - others),
        // One that had none yet takes its own at once.
        grown = lists.filter(({ id }) => this.shows(id) !== null && this.shows(id, fits) > this.shows(id)),
        by = grown.reduce((all, { id }) => all + this.shows(id, fits) - this.shows(id), 0);
      if (by <= spare) for (const { id } of grown) fits[id] = this.fits[id];
      return { form, fits };
    };
    const calm = given(SPARE),
      all = given(0);
    this.freeAt = isSame(calm, all) ? null : (this.freeAt ?? now);
    return (this.freeAt !== null && now - this.freeAt >= FREE_MS) || now - this.cameAt < OPENS_MS ? all : calm;
  }
  // How many rows of a section are in sight by `fits`, all of them being one more than it can hold back, or null before that's known.
  shows(id, fits = this.fits) {
    const most = fits?.[id];
    return most === undefined ? null : Math.min(most, Math.max(0, this.listed.get(id).rows.length - 1));
  }
  has({ form, fits }) {
    return form === this.form && Object.keys(fits).every((id) => this.shows(id) === this.shows(id, fits));
  }
  take({ form, fits }, cx = null) {
    // Hills that the agents need the room of close from under the list, and open as there's room again, which nobody pressed.
    if (
      cx &&
      !isFolded(HILLS) &&
      !form !== !this.form &&
      this.form !== undefined &&
      this.motion &&
      !this.motion.catchingUp()
    ) {
      if (!form) this.wasTown = this.form;
      this.givesWay = true;
      this.motion.fold(HILLS, Boolean(form), cx, null, false, Boolean(form));
    }
    this.form = form;
    this.fits = { ...this.fits, ...fits }; // One that's folded keeps what it had, for when it opens.
  }
  // Takes that on once it has held for a moment, so a fold or a drag over it adds no rows on the way, and never while the
  // pointer is on a section's rows or on the button for the rest of them.
  get isPointedAt() {
    return this.cards.over.size > 0 || Object.keys(MOST).some((id) => this.motion?.has(`${id}-more`));
  }
  settle(cx) {
    const start = this.gives();
    if (!start) return;
    // One that just came has its share at once, and the others make way for it, since its coming moved them already.
    if ([...this.listed.keys()].some((id) => this.shows(id) === null)) {
      const isNew =
        start.form !== this.form ||
        Object.keys(start.fits).some((id) => start.fits[id] !== (this.fits?.[id] ?? MOST[id]));
      this.take(start, cx);
      if (isNew) asksFor("how many rows fit", cx);
      return;
    }
    if (this.settling) return;
    if (this.has(start)) return this.take(start); // With what there's room for beyond the rows there are, for one that comes.
    this.settling = true;
    const look = (cx, last) =>
      cx.timer.after(SETTLE_MS, (cx) => {
        // Each look goes on from its own `cx`, since the one before is over.
        const now = this.gives(),
          isNew = Boolean(now) && !this.has(now);
        if (isNew && (!isSame(now, last) || this.isPointedAt)) return look(cx, now);
        this.settling = false;
        if (!isNew) return;
        this.take(now, cx);
        asksFor("how many rows fit", cx);
      });
    look(cx, start);
  }

  // How high the sky over the town is, from what's free under the rows as they're drawn now. So it waits until those are the ones there's room
  // for: worked out with the rows still to come, it would set off the wrong way. No row moves for it, so the pointer on them holds nothing.
  skyNow() {
    const { above } = this.look ?? {},
      { whole, form } = this;
    if (above === undefined || !whole) return this.sky;
    return this.skyIn(
      form,
      whole,
      Math.max(0, Math.round(whole - this.townHigh(form) - (this.placed(above).at(-1)?.end ?? above))),
    );
  }
  settleSky(cx) {
    if (this.skyWaits || this.skyNow() === this.sky) return;
    this.skyWaits = true;
    // The rows too, since new ones are measured only once they're drawn.
    const stands = () => JSON.stringify([this.skyNow(), this.form, this.fits]),
      look = (cx, last) =>
        cx.timer.after(SETTLE_MS, (cx) => {
          if (stands() !== last || (this.settling && !this.isPointedAt)) return look(cx, stands());
          this.skyWaits = false;
          if (this.skyNow() === this.sky) return;
          this.sky = this.skyNow();
          asksFor("how high the sky is", cx);
        });
    look(cx, stands());
  }

  // Redraws only when what's there changes, not on every wheel step.
  // `now` is what changed since: the height above them or the room for them all.
  moved(cx, now = {}) {
    // A second press on Decided can give the slot straight back. Don't drop it for just a few frames.
    if (now.room && this.look?.room && this.kept && !isStill() && cx.timer && !this.holding) {
      const was = keptLimit(this.look.room);
      if (keptLimit(now.room) < was) {
        this.holding = was;
        cx.timer.after(SETTLE_MS, (cx) => {
          this.holding = null;
          this.moved(cx);
        });
      }
    }
    Object.assign(this.look ?? {}, now);
    if (cx.timer) {
      this.settle(cx);
      this.settleSky(cx);
    }
    if (this.look && this.edge() !== this.kept) asksFor("where the lists end", cx);
  }

  // Scrolls to the section asked for by `reveal`: to its end, and then back to its start where that went past its heading.
  // `first` is how many of the list's children come before the sections.
  scrollTo(scroll, first, cx) {
    const want = this.reveal;
    this.reveal = null;
    if (!want) return;
    const end = this.laid.findLastIndex((row) => row.section === want);
    if (end < 0) return;
    scroll.scroll_to_item(end + first);
    // A request runs after layout, and only the last one made before it. While the rows fold in, it follows their end.
    const follow = (cx) => {
      if (this.motion?.lasts(`rows-${want}`)) {
        scroll.scroll_to_item(this.laid.findLastIndex((row) => row.section === want) + first);
        cx.timer.after(NEXT, follow);
        return;
      }
      const start = this.spots().find((spot) => spot.id === want)?.at;
      if (start < scroll.offset().y + TOP) this.top.goes(start, cx);
      else asksFor("the list at a section", cx);
    };
    cx.timer.after(50, follow);
  }

  // The words of one of Activity's rows with this much room, which its look goes by too.
  entrySays({ entry, title }, { room, place, count }, time) {
    // A project and a count are in the card too. Keep them here while there's enough title to tell the rows apart.
    let wide = room - GAP - Math.max(agePx(), figuresPx(time, TEXT));
    if (count) {
      const px = COUNT_GAP + figuresPx(count, TEXT) + GAP;
      if (wide - px >= NAME_LEAST) wide -= px;
      else count = "";
    }
    if (place) {
      const px = COUNT_GAP + textPx(place, TEXT);
      if (wide - px >= NAME_LEAST) wide -= px;
      else place = "";
    }
    return { place, count, title: title ? titleIn(entry, title, wide) : shortTitleOf(entry, wide) };
  }
  entryLine(t, id, { entry, kind }, { says: { place, count, title: short }, time, last }) {
    return (
      h_flex()
        .id(id)
        .h(ROW)
        .px(8)
        .gap(GAP)
        .items_center()
        .rounded(lookOf(t).corner)
        .cursor_pointer()
        .map(lights(t, id))
        .on_click((_e, cx) => {
          this.cards.goes(cx);
          run(`tc-docs.activity=${entry.id}`);
        })
        .map(
          entryMenu(entry, (cx) => {
            this.cards.goes(cx);
            putOut(t, cx);
          }),
        )
        .child(
          iconFirst(
            h_flex()
              .relative()
              .h_full()
              .w(ICON)
              .items_center()
              .children(joint(t, { last, top: (ROW - ICON) / 2 }))
              .child(kindIcon(t, kind)),
          ).h_full(),
        )
        // The count goes with the title, whose it is, and stands off from the time: a title that's cut fills its place, so only
        // the two gaps say which of them it belongs to. The time is only as wide as it is, so a cut title ends right before it.
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .gap(COUNT_GAP)
            .items_center()
            .child(line(short).min_w(0))
            .when(Boolean(place), (el) => el.child(line(place).flex_none().text_color(lookOf(t).faint)))
            .when(Boolean(count), (el) =>
              el.child(line(figures(count, TEXT)).id(`${id}-more`).flex_none().text_color(lookOf(t).faint)),
            ),
        )
        .child(
          line(figures(time, TEXT))
            .when(Boolean(count), (one) => one.ml(GAP))
            .flex_none()
            .text_color(lookOf(t).faint),
        )
    );
  }
  // One line: what kind, what came of a piece of work in as many words as fit whole (short-title.js), how much it all comes to, and when. It starts at the heading's edge and
  // has its time at the end, as every other list here does. The icons sit on a line that joins the day, so it
  // reads down as one. Whose it was is in the card. A click opens it on the Docs page.
  entry(t, row, has) {
    const { entry, more } = row,
      id = `activity-${row.key}`,
      { address, app } = has,
      now = Date.now(),
      time = activityTime(row.at, now),
      says = this.entrySays(row, has, time);
    if (t.motion.own) this.times.set(t.motion.own, { at: row.at, time });
    // What's read while its card is up waits for the next one, since a card that grew would move what's under the pointer.
    const gist = this.cards.asOpened(id, "gist", this.gists.of(entry)),
      title = this.cards.asOpened(id, "title", row.title || this.gists.title(entry));
    const saved = this.cards.asOpened(id, "picture", asItIs(this.gists.picture(entry)));
    return div()
      .id(`activity-row-${entry.id}`)
      .flex_none()
      .child(
        this.cards.card(
          id,
          t,
          this.entryLine(t, id, row, { ...has, says, time }),
          ({ scrolls }) =>
            this.entryCard(t, entry, more, {
              now,
              address,
              app,
              gist,
              title,
              own: row.title && shippedAs(entry),
              saved,
              scrolls,
            }),
          { beside: true, width: CARD },
        ),
      );
  }

  // The line that says whose it was goes to that session while it's live.
  entryCard(t, entry, more, { now, address, app, gist, title, own = "", saved, scrolls }) {
    const id = `card-${entry.id}`,
      leave = (go) => (_e, cx) => {
        this.cards.goes(cx);
        go();
      };
    const report =
      entry.report &&
      linkTo(t, `${id}-report`, "Open in Activity", "Read the report in Activity", (cx) => {
        this.cards.goes(cx);
        run(`tc-docs.activity=${entry.id}`);
      }).flex_none();
    // One answer alone has its choices as the Inbox's card does, under its kind's icon as every card here.
    const [one, another] = toldIn(entry) ?? [],
      alone = one && !another && !one.back,
      by = div()
        .id(`${id}-by`)
        .text_color(t.dim)
        .when(Boolean(address), (el) =>
          el
            .cursor_pointer()
            .hover((s) => s.text_color(t.foreground))
            .on_click(leave(() => goTo(address))),
        )
        .child(credit(t, entry, now, app, Boolean(address)));
    // Its words and links start where its title does.
    const inset = (el) => el.pl(COLUMN),
      titled = (words) =>
        this.copy.titled(t, `${id}-copy`, entry, words, {
          width: beside,
          size: TEXT,
        }),
      room = CARD - 2 * CARD_SIDE - COLUMN;
    // Its picture is beside its title and never over it, since the words say what it's of.
    const picture = thumbnail(t, `opened-activity-${entry.id}`, saved, (cx) => this.cards.goes(cx)),
      beside = room - (picture ? THUMB.wide + THUMB_GAP : 0);
    const failure = failureIn(entry, address),
      does = failure && inset(failureFoot(t, id, failure, { leaving: (cx) => this.cards.goes(cx), reads: false }));
    const answered = alone && answeredCard(t, one, { under: by, mark: kindIcon(t, entry.kind), titled }),
      links = linkRow(
        report,
        linksOf(t, id, entry, address, (cx) => this.cards.goes(cx)),
      ).map(
        (row) => inset(row).my(-LINK_PAD), // As far off what's around them as words are.
      ),
      // At the foot, but with others under it they'd pass for theirs, so there they stay with it unless they'd scroll away.
      last = scrolls || !more.length;
    return new CardParts({
      long: answered ? answered.long : tooLong(title, TEXT, beside),
      top: answered ? answered.top : cardTop(t, cardIcon(kindIcon(t, entry.kind)), titled(title), by, COLUMN, picture),
      foot:
        last &&
        (links.length > 0 || failure) &&
        v_flex()
          .when(Boolean(does), (el) => el.gap(12))
          .children(links.length ? [v_flex().children(links)] : [])
          .children(does ? [does] : []),
      body: [
        ...(answered
          ? answered.body
          : [
              ...(failure
                ? failureStory(t, id, failure, entry)
                : [
                    // What went live, where the title is what came of what was asked for.
                    ...(own && own !== title ? [div().text_color(t.foreground).child(pretty(own))] : []),
                    ...story(t, id, entry, gist, { room, past: `${title}\n${own}`, column: COLUMN }),
                  ]),
              ...tookLine(t, id, entry, room),
            ].map((el) => inset(div().child(el)))),
        ...(last ? [] : [...links, does].filter(Boolean)),
        more.length > 0 &&
          v_flex()
            .pt(8)
            .border_t(1)
            .border_color(t.border)
            .child(div().text_color(t.dim).child(moreSays(more)))
            .children(
              more.slice(0, EARLIER).map((one) =>
                h_flex()
                  .id(`${id}-${one.id}`)
                  .gap(GAP)
                  .items_center()
                  .cursor_pointer()
                  .text_color(t.muted)
                  .hover((s) => s.text_color(t.foreground))
                  .on_click(leave(() => run(`tc-docs.activity=${one.id}`)))
                  .child(kindIcon(t, one.kind))
                  .child(line(this.gists.title(one)).flex_1().min_w(0))
                  .child(line(day(one.at, { now })).flex_none().text_color(t.dim)),
              ),
            )
            .when(more.length > EARLIER, (list) =>
              list.child(
                div()
                  .pl(INDENT_PX)
                  .text_color(t.dim)
                  .child(`${more.length - EARLIER} more in Activity`),
              ),
            ),
      ],
    });
  }
}
