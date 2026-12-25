// What comes under the agents: sessions that run in the cloud (cloud.js), teammates' pull requests that wait for your review (reviews.js), work on its way out that
// is no agent's here (pipeline.js, work.js), like your own open pull requests, and Activity, with today's of what
// shipped, got decided, went wrong or is ready to read. None needs HQ: any session's closing message is in the activity
// log (shared/activity.js), and the Docs page has all of it. A section isn't drawn with nothing in it.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, readTextFile, run, window } from "herdr";
import {
  DOT_PX,
  GAP,
  HEADING_BOTTOM,
  HEADING_TOP,
  SECTION_END,
  INDENT_PX,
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
import { foldedSays } from "./shared/folded-says.js";
import { COLUMN, answeredCard, cardIcon, cardTop } from "./shared/inbox-cards.js";
import { Pipeline, countsOf, isPending, spelled, stateOf, stepsFor, wordsOf } from "./pipeline.js";
import { Reviews } from "./reviews.js";
import { CLOUD, Cloud, cloudCard, cloudMark, cloudSays, isCloud, pushedSays, underSays, waitsOnYou } from "./cloud.js";
import { SECTION_ICONS } from "./section-icons.js";
import { AGENT_ROW } from "./agents.js";
import { isOnlyHere, onHome, saysOf, whyOf } from "./only-here.js";
import { Work, hueName, hueOf, linesOf, ofToday } from "./work.js";
import { dayOf } from "./shared/activity.js";
import { allSays, dayRows, moreSays, tellDay, titleIn } from "./day-rows.js";
import { pretty } from "./shared/pretty.js";
import { kindsOn, manyIn } from "./shared/today.js";
import { asksFor } from "./shared/stalls.js";
import { pickedOf, shippedAs } from "./shared/stories.js";
import { CUSTOM } from "./shared/custom.js";
import { capital, toldIn } from "./shared/decision.js";
import { day } from "./shared/format.js";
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
  running,
  sinceLine,
  story,
} from "./shared/activity-view.js";
import { keyOf, shortTitleOf } from "./shared/gist.js";
import { Gists } from "./shared/gist-view.js";
import { SINCE, divided, isNews, isThere, keepSince, look, newestOf, since } from "./shared/new-since.js";
import { shownPages } from "./shared/pages.js";
import { CARD_SIDE, CardParts, HoverCards, tooLong } from "./shared/hover-card.js";
import { agentCard } from "./shared/agent-card.js";
import { imageCopier } from "./shared/doc-images.js";
import { finder } from "./shared/saved-picture.js";
import { THUMB, THUMB_GAP, Thumbs, asItIs, thumbnail } from "./shared/thumbs.js";
import { stateColor, stateMark, stepState } from "./shared/work-states.js";
import { tookLine } from "./shared/took-view.js";
import { figures, figuresPx } from "./shared/figures.js";
import { LINKS, linkKey } from "./shared/links.js";
import { OUT_PX, outArrow } from "./shared/outward.js";
import { tell, wake } from "./shared/tell.js";
import { REVIEWS, REVIEW_ICON, reviewCard, waitSays } from "./shared/review-card.js";
import { HARNESSES } from "./shared/harness.js";
import { drawnPx, textPx, wordLines } from "./shared/lines.js";
import { TEXT, ROW, ICON, lookOf } from "./shared/look.js";
import { ROWS } from "./shared/skeleton.js";
import { Waits, rowBars } from "./shared/waits.js";
import { NEXT, lights, putOut } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { called } from "./shared/hq.js";
import { TO_SESSION, Clicks, byline, changeMenu, grouped, isShown, showsCode } from "./shared/work-rows.js";
import { trade } from "./shared/row-end.js";
import { whoAre } from "./shared/session-line.js";
import { TOP } from "./top-heading.js";
import { failureIn, whoHas } from "./shared/failures.js";
import {
  dismissMark,
  failureCard,
  failureFoot,
  failureLine,
  failureMenu,
  failureStory,
  rowButton,
} from "./shared/failure-view.js";
import { inRepo, projectIn, usualIn } from "./shared/projects.js";
import { takeOver } from "./shared/carry-on.js";

// From an Activity row's title to how much more its session did: about a space, so it reads as the title's.
const COUNT_GAP = 5;
// As tall as the line is, among the rows, whose list starts 8px in.
const lineOver = (id, line) => div().id(`rule-${id}`).relative().flex_none().h(1).mx(-8).mt(SECTION_END).child(line);
const ACTIVITY = "Activity";
const isFolded = (id) => localStorage.getItem(`${id}.folded`) === "true";
const hides = (id) => CUSTOM.hide.sidebar.includes(id);
// How long the sidebar holds still before Activity takes its room or gives it back.
const SETTLE_MS = 150;
// What the town under the list can be, the highest first.
const FORMS = ["town", "pets", null],
  SHUT = ["shut", null]; // And folded away, as its heading alone.
const HILLS = "hills";
// How many more rows there has to be room for before Activity has more again, or the town is higher again: more than a session takes with the
// heading of a group it's alone in, so one that ends and one that starts change neither.
const SPARE = 4;
// Less than that is taken too once it has been free this long, or a gap would stay over the town.
const FREE_MS = 2 * 60_000;
const OPENS_MS = 2000; // By then every row has said how tall it is, also on a busy computer.
// How many from before today a day with nothing yet shows, and how many of a session's earlier ones its card lists.
const BEFORE = 3,
  EARLIER = 6;
// From this much room on, each entry says when.
const TIMES_FROM = 200;
// A section's rows say how they stand while the longest of that leaves a name this much, about a dozen letters.
const NAME_LEAST = 90;
// Room for the report, a commit and a doc on one line beside the copy button.
const CARD = 360;
// With a picture it's a little wider, so the picture doesn't take all of its room from the title.
const PICTURED = 400;
// How many rows of a section show before the rest are a press away: a morning's worth of reviews, with your own work still
// in sight under them, and what Activity had since you last looked.
// A tall window has room for more of Activity (`fits`), and never shows fewer than this.
const MOST = { [CLOUD.id]: 5, [REVIEWS.id]: 5, activity: 7 };
// And of Activity in the folded sidebar's card, which has the whole height of the window.
const CARD_MOST = 12;
// The ones that say how many they are on the folded sidebar's strip.
const COUNTED = new Set([CLOUD.id, REVIEWS.id]);
// How many rows of a longer one in sight are enough for Home to leave it to this list.
const FEW = 3;
// What `<section>.all` holds while a section shows all of its rows. Activity's is the day, so each one starts short.
const allOf = (id) => (id === "activity" ? String(dayOf(Date.now())) : "true");
// A push or run that failed has a second line, and room under it.
const FAILED_TALL = ROW + 20 + 6;
// A cloud session's is an agent's row, with its second line where there's one.
const cloudTall = (t, row) => {
  const { top, line, apart, status, under } = AGENT_ROW;
  return top + line + (underSays(row) ? apart + status : 0) + under + lookOf(t).apart;
};
const tallOf = (t, row) => (row.failure ? FAILED_TALL : isCloud(row) ? cloudTall(t, row) : ROW);
// How much of the list its headings take at most, the one over it and the ones under it together, since the rows matter more.
const KEPT_SHARE = 1 / 3;
// How much of the list `count` headings at its bottom take, with the same space over the first and under the last as a
// heading has under a line. The room the list is told of leaves out the space under its last row, which they cover too.
const keptTall = (count) => (count ? count * ROW + HEADING_TOP : 0);
// When you last had Activity in sight (new-since.js), looked at this often, and kept for the next start a little less.
const LOOK_MS = 2000,
  KEEP_MS = 60_000;
const ROWS_KEPT = "activity.rows"; // localStorage: how many rows it had, so it's as tall from the start of the next one.
// This many of its rows in sight are a look at it.
const SEEN = 2;
// A week, so Monday still has Friday's.
const DAYS = 7;

// Where work with no agent stands, as one of the states an agent has.
const isOn = ({ failure }) => Boolean(failure) && whoHas(failure).on;
const standing = (row) => {
  const { state } = row;
  if (isOn(row)) return "waiting";
  return stateOf(state).loud ? "wrong" : isPending(state) ? "waiting" : "idle";
};

// How it stands at its step, for the mark there in its card.
const nowOf = ({ state }) => stepState(isPending(state) ? "waiting" : null, stateOf(state).loud);

// A pull request's number is in its card. One that waits for you says for how long.
const isReview = (row) => Boolean(row.asked);
const standsOf = (row) =>
  isCloud(row) ? cloudSays(row) : isReview(row) ? waitSays(row) : row.number ? stateOf(row.state).says : wordsOf(row);
// What of a cloud session fits at its name's right: the words at the row's end, and the project it's in. Each row has its own room, since a
// short name leaves some in a narrow sidebar. How long one has run takes `times`, the room of the longest.
function cloudFits(row, place, width, times) {
  const name = textPx(called(row.name), TEXT),
    words = waitsOnYou(row) ? textPx(cloudSays(row), TEXT) : cloudSays(row) ? times : 0,
    room = width - SIDES_PX - INDENT_PX - 2 * GAP - ICON - (waitsOnYou(row) ? DOT_PX + 2 : 0),
    // They never cut a name.
    says = words > 0 && room - words >= name;
  return { says, place: Boolean(place) && room - (says ? words : 0) - textPx(place, TEXT) - GAP >= name };
}
const roomFor = (rows, width) =>
  width - SIDES_PX - INDENT_PX - 2 * GAP - ICON - Math.max(...rows.map((row) => textPx(standsOf(row), TEXT))) >=
  NAME_LEAST;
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
      (said, cx) => tellDay(said, projectIn, cx, !this.log.ready),
      "the sidebar",
    );
    this.activityWaits = new Waits();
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
    this.views = null; // The same.
    this.kept = ""; // What the last draw kept at the bottom edge, to tell when that changes.
    this.faces = new Map(); // A section's id -> how its heading is drawn over the list (top-heading.js).
    this.top = null; // That strip, set by the view.
    this.shippedOver = (_t, _id, el, _how) => el; // The card on what shipped today, where HQ's row doesn't have it, set by the view.
    this.form = isFolded(HILLS) ? "shut" : "town"; // What the town under the list is, one of FORMS, and how high as that, which the view knows.
    this.townHigh = (_form) => 0;
    this.airIn = (_whole) => 0; // How much of a list so high Activity leaves the sky over the town, which the view knows as well.
    this.skyIn = (_form, _whole, _free) => null; // How high that is with so much free under the list, or null where there's none.
    this.sky = null; // The same as it is now.
    this.cameAt = -Infinity; // When the sidebar last unfolded. As it does, all the room there is is given out at once.
    this.freeAt = null; // Since when there's room nobody has taken.
    this.whole = null; // How high the list is with the town under it, which the view measures: a room measured without it can be one draw old.
    this.pipeline = new Pipeline(cx, persist, nameOf);
    this.work = new Work(this.pipeline, this.log, persist);
    this.reviews = new Reviews(
      cx,
      persist,
      () => this.motion?.has("reviews-more") || [this.cards, this.within].some((cards) => cards?.over.size > 0),
    );
    this.cloud = new Cloud(
      cx,
      persist,
      () => this.motion?.has("cloud-more") || [this.cards, this.within].some((cards) => cards?.over.size > 0),
    );
    if (!persist) return;
    takeOver("sections", this, ["kept", "form", "fit", "sky"], ["heights", "whole"]);
    this.looked = { at: 0, kept: 0 };
    if (!since()) keepSince(JSON.parse(localStorage.getItem(SINCE) ?? "null"));
    cx.spawn((cx) => this.log.watch(cx));
    cx.spawn((cx) => this.gists.watch(cx));
  }

  // The work none of the agents Home shows has, as Home shows it (shared/home-data.js): what's no agent's, and what's
  // a helper's, which has no card there. `agents` is what the agents' own forHome gave, which also says whose is whose.
  forHome(agents) {
    return this.work.besides(new Set(agents.map(({ address }) => address))).map(({ row, by }) => {
      return {
        id: row.id,
        name: row.name,
        number: row.number ?? null,
        icon: stateOf(row.state).icon,
        hue: isOn(row) ? "muted" : hueName(row),
        state: standing(row),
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
        title: row.title ?? row.name,
        icon: isReview(row) ? REVIEW_ICON : stateOf(row.state).icon,
        color: isReview(row) ? "muted" : hueName(row),
        says: isReview(row) ? "waiting for your review" : stateOf(row.state).says,
      });
    }
    tell(LINKS, known);
  }

  // The lists of one line each, in order: the cloud's sessions, since they're agents too, the reviews, then the work, without what a
  // copy of this repo hides.
  groups() {
    const { rows } = this.reviews,
      cloud = this.cloud.rows;
    return [
      ...(cloud.length ? [{ ...CLOUD, rows: cloud }] : []),
      ...(rows.length ? [{ ...REVIEWS, tip: this.reviews.tip(), rows }] : []),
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
    return this.groups().flatMap(({ id, rows }) =>
      this.section(t, id, true, rows.length, () => {
        const fits = roomFor(rows, width),
          { shown, more } = this.cut(id, rows);
        return [
          ...shown.map((row) =>
            this.own(t, `work-${row.id}`, (t) => this.loosely(t, row, fits, width), {
              tall: tallOf(t, row),
              // One that failed says who's on it, which changes with no word of it in the row.
              look: row.failure
                ? null
                : this.lookOfRow(`work-${row.id}`, [
                    row,
                    plainly(row, width) ?? standsOf(row),
                    this.clicks.says(row.id),
                    fits,
                    isShown(row),
                    isCloud(row) && [underSays(row), this.cloudIn(row), this.cloudTimes(), width],
                  ]),
            }),
          ),
          ...(more ? [this.moreRow(t, id, more)] : []),
        ];
      }),
    );
  }
  // One section as the folded sidebar's card has it, which is all of that card, so nothing in it folds.
  inCard(t, id, width) {
    this.motion = t.motion;
    this.width = width;
    const top = (count) => this.heading(t, id, count, null, null).mb(HEADING_BOTTOM);
    if (id === "activity") return { top: top(this.today()), rows: this.dayLines(t, width).lines() };
    const rows = this.saying(id).rows ?? [],
      { shown, more } = this.cut(id, rows),
      fits = roomFor(rows, width);
    return {
      top: top(rows.length),
      rows: [...shown.map((row) => this.loosely(t, row, fits, width)), ...(more ? [this.moreRow(t, id, more)] : [])],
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
    return this.log.entries.length && !hides("activity")
      ? [...cells, { id: "activity", name: ACTIVITY, icon: SECTION_ICONS.activity, tone: null, count: 0 }]
      : cells;
  }
  // Unfolds the sidebar at one of them, open.
  opensAt(id) {
    localStorage.setItem(`${id}.folded`, "false");
    this.reveal = id;
  }

  // A team can be asked for more than there's room for, and a busy day's Activity would bury the rest. It never folds
  // just one, since the button takes its room. `many` is how many things a row stands for, as the heading counts them.
  // `less` is how many rows' room something else takes.
  cut(id, rows, many = (_row) => 1, less = 0) {
    const day = this.within ? CARD_MOST : (this.fit ?? MOST.activity),
      most = (id === "activity" ? day : (MOST[id] ?? Infinity)) - less;
    if (rows.length <= most + 1) return { shown: rows, more: null };
    const all = localStorage.getItem(`${id}.all`) === allOf(id);
    return {
      shown: all ? rows : rows.slice(0, most),
      more: all ? "Show fewer" : `Show ${rows.slice(most).reduce((sum, row) => sum + many(row), 0)} more`,
    };
  }
  moreRow(t, section, says) {
    const id = `${section}-more`,
      key = `${section}.all`;
    this.motion = t.motion; // It knows when the pointer is on this.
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
      .on_click((_e, cx) => {
        localStorage.setItem(key, localStorage.getItem(key) === allOf(section) ? "" : allOf(section));
        cx.notify();
      })
      .child(says);
  }

  // A row as a view of its own, where the view has set that up (shared/row-views.js).
  own(t, id, draw, { tall = ROW, look = null } = {}) {
    return this.views ? this.views.row(t, id, draw, { tall, look }) : draw(t);
  }
  // What the row called `id` is drawn from, as one string, or null while its card is up, which is drawn with it. The list draws two or
  // three times a second while sessions work, and without this each row did too: 3 seconds of every minute (2026-12-24).
  lookOfRow(id, from) {
    return this.cards.holds(id) ? null : JSON.stringify(from);
  }

  // One line, as Activity's rows are and an agent's isn't: its mark, what it is, and how it stands. A click goes out to the browser
  // for a run or a pull request, which its arrow says, and shows the code beside you while it's only here, with the way to the
  // session at the row's end. The rest is in its card.
  loosely(t, row, fits, width) {
    if (row.failure) return this.failed(t, row);
    if (isCloud(row)) return this.cloudRow(t, row, width);
    const { icon, loud } = isReview(row) ? { icon: REVIEW_ICON } : stateOf(row.state),
      clicked = this.clicks.says(row.id),
      plain = plainly(row, width),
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
      .on_click((_e, cx) => {
        this.cards.hide(cx);
        this.clicks.press(row, cx, goTo);
        this.cards.redraw(cx);
        if (!row.url && !this.clicks.says(row.id)) this.within?.hide(cx);
      })
      .child(
        svg(icon)
          .size(ICON)
          .flex_none()
          .text_color(isReview(row) ? t.muted : hueOf(t, row)),
      )
      .child(nameWords(t, (!clicked && plain) || row.name, loud).flex_1())
      // Where there's no room for it, the mark's color and the card say it, and only what a click did takes the name's.
      .when((fits && !plain) || clicked, (e) =>
        e.child(
          line(clicked ?? standsOf(row))
            .flex_none()
            .text_color(loud && !clicked ? stateColor(t, "wrong") : lookOf(t).faint),
        ),
      )
      .child(
        h_flex()
          .w(ICON)
          .flex_none()
          .justify_center()
          .children(
            !code
              ? [row.url ? outArrow(t) : svg("mods/tc-docs/arrow-right.svg").size(OUT_PX).text_color(t.dim)]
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

  // How wide the longest of how long they've run is, so every name beside one ends on one line.
  cloudTimes() {
    const times = this.cloud.rows.filter((row) => !waitsOnYou(row)).map((row) => figuresPx(cloudSays(row), TEXT));
    return Math.max(0, ...times);
  }

  // A session in the cloud, on an agent's two lines: its name and how long it has run, and under that what's known of its work. A press
  // opens it in the browser. One that waits on you has the dot an agent has for it, which says so too where the words have no room.
  cloudRow(t, row, width) {
    const id = `work-${row.id}`,
      needs = waitsOnYou(row),
      clicked = this.clicks.says(row.id),
      says = underSays(row),
      place = this.cloudIn(row),
      times = this.cloudTimes(),
      fits = cloudFits(row, place, width, times),
      { x, top, under, apart, line: high, status } = AGENT_ROW;
    const el = v_flex()
      .id(id)
      .px(x)
      .pt(top)
      .pb(under)
      .mb(lookOf(t).apart)
      .gap(apart)
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => {
        this.cards.hide(cx);
        this.cloud.opens(row);
        this.clicks.press(row, cx, goTo);
        this.cards.redraw(cx);
      })
      .child(
        h_flex()
          .h(high)
          .gap(GAP)
          .items_center()
          .child(cloudMark())
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .gap(4)
              .child(nameWords(t, called(row.name), needs, { holds: fits.place }))
              .when(fits.place && !clicked, (e) => e.child(line(place).flex_none().text_color(lookOf(t).faint))),
          )
          .when((needs || fits.says) && !clicked, (e) =>
            e.child(
              h_flex()
                .flex_none()
                .gap(6)
                .items_center()
                .children(needs ? [stateMark(t, "blocked")] : [])
                .children(
                  fits.says
                    ? [
                        line(needs ? cloudSays(row) : figures(cloudSays(row), TEXT))
                          .id(`cloud-says-${row.id}`)
                          .when(!needs, (one) => one.min_w(times).flex().justify_end())
                          .text_color(needs ? t.foreground : lookOf(t).faint),
                      ]
                    : [],
                ),
            ),
          )
          .when(Boolean(clicked), (e) => e.child(line(clicked).flex_none().text_color(lookOf(t).faint)))
          .child(h_flex().w(ICON).flex_none().justify_center().child(outArrow(t))),
      )
      .when(Boolean(says), (e) =>
        e.child(
          line(says)
            .h(status)
            .pl(ICON + GAP)
            .text_color(t.muted),
        ),
      );
    return div()
      .id(`work-row-${row.id}`)
      .flex_none()
      .child(this.cards.card(id, t, el, () => cloudCard(t, row), { beside: true }));
  }

  // Every failure there's a card for, to know why before one is opened: the rows', and today's in the log.
  failures() {
    const now = Date.now(),
      today = ofToday(this.log.entries, now);
    return [...this.work.failures(), ...today.flatMap((entry) => failureIn(entry) ?? [])];
  }

  // One that CI failed, over two lines: what it is with Fix it at its end, and under it who has it and what failed.
  failed(t, row) {
    const id = `work-${row.id}`,
      { failure } = row,
      has = whoHas(failure),
      leaving = (cx) => this.cards.hide(cx),
      goes = has.on && has.to?.address;
    const does = [this.within && dismissMark(t, id, failure), rowButton(t, id, failure, leaving)].filter(Boolean);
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
      .map(failureMenu(t, failure, (cx) => this.cards.goes(cx)))
      .child(
        h_flex()
          .h(ROW + 2)
          .gap(GAP)
          .items_center()
          .child(
            svg(stateOf(row.state).icon)
              .size(ICON)
              .flex_none()
              .text_color(has.on ? t.muted : hueOf(t, row)),
          )
          .child(nameWords(t, row.name, !has.on).flex_1())
          .children(does)
          .children(
            does.length && !goes
              ? []
              : [
                  h_flex()
                    .w(ICON)
                    .flex_none()
                    .justify_center()
                    .child(goes ? svg("mods/tc-docs/arrow-right.svg").size(OUT_PX).text_color(t.dim) : outArrow(t)),
                ],
          ),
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
          .children(does.length && !goes ? [h_flex().w(ICON).flex_none().justify_center().child(outArrow(t))] : []),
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
                icon: stateOf(row.state).icon,
                title: row.name,
                failure,
                rest: row.also.flatMap((one) => linesOf(t, { ...one, also: [] }, null)),
              },
              (cx) => this.cards.goes(cx),
            ),
          { beside: true },
        ),
      );
  }

  workCard(t, row, steps) {
    return agentCard(t, {
      id: row.id,
      name: row.name,
      leaving: (cx) => this.cards.goes(cx),
      icon: svg(stateOf(row.state).icon).size(ICON).flex_none().text_color(hueOf(t, row)),
      who: whoAre(row.by),
      note:
        [byline(row.by), !row.url && !showsCode(row) && row.opens && `opens ${called(row.opens)}`]
          .filter(Boolean)
          .join(", ") || null,
      steps,
      now: nowOf(row),
      work: linesOf(t, row, steps),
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

  rows(t, width) {
    this.laid = [];
    this.motion = t.motion;
    this.faces.clear();
    this.width = width;
    return [...this.inWork(t, width), ...this.inActivity(t, width)];
  }

  // Today, a row for each piece of work, as the Activity page has it, so one that did ten things is one row that says so. The newest few show,
  // and the rest are a press away. Before today has anything, the last few from before it.
  inActivity(t, width) {
    if (this.activityWaits.look(!this.log.ready && !this.log.failed && !this.log.entries.length, t.motion.cx).waiting) {
      // As many as the last start ended with, or nothing says there are any.
      const rows = Number(localStorage.getItem(ROWS_KEPT) ?? 0);
      if (!rows || hides("activity")) return [];
      return this.section(t, "activity", true, null, () => [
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
      ]);
    }
    const { entries } = this.log,
      { shown, tall, lines, bars } = this.dayLines(t, width);
    if (tall !== this.activityTall) localStorage.setItem(ROWS_KEPT, String((this.activityTall = tall)));
    return this.section(t, "activity", entries.length > 0 && !hides("activity"), this.today(), () =>
      !this.activityWaits.wait
        ? lines()
        : [
            this.activityWaits
              .box("activity-room", v_flex().id("activity-room").relative().flex_none(), tall * ROW || undefined)
              .child(this.activityWaits.fade(v_flex().id("activity-rows")).flex_none().children(lines()))
              .children(this.activityBars(t, shown.length, bars)),
          ],
    );
  }
  // Its rows, how many lines they take, and how wide their words are for the bars that stand in for them.
  dayLines(t, width) {
    const now = Date.now(),
      room = width - SIDES_PX - INDENT_PX,
      rows = this.dayRows(now);
    const live = running();
    // A row says its time unless the one over it has the same, as many do that went live with one push, and a narrow sidebar has no room for any.
    const timeOf = (row) => row && day(row.at, { now });
    // What's new stands over a line, which takes one row's place. With all of it new, the line is under the last one in sight.
    const line = rows.length && divided(rows, since()?.line, undefined, isNews).fresh.length,
      { shown, more: rest } = this.cut("activity", rows, ({ many }) => many, line ? 1 : 0),
      under = Math.min(line, shown.length) - 1;
    this.gists.want(shown.flatMap(({ entry }) => entry ?? []));
    const tall = shown.length + (under >= 0) + (rest !== null);
    const usual = usualIn(
      this,
      "activity",
      rows.flatMap(({ entry }) => (entry ? projectIn(entry) : [])),
    );
    const lines = () => [
      ...shown.flatMap((row, i) => {
        const { entry } = row,
          id = `activity-${row.key}`,
          time = room >= TIMES_FROM && timeOf(shown[i]) !== timeOf(shown[i - 1]) ? timeOf(shown[i]) : null,
          has = {
            says: this.entrySays(row, { room, time, usual }),
            time,
            address: live.get(entry?.by)?.address,
            app: entry && appOf(this.log.apps, entry, live),
            last: i === shown.length - 1 || i === under,
          };
        return [
          this.own(t, id, (t) => this.entry(t, row, { now, ...has }), {
            look: this.lookOfRow(id, [row.kind, entry && keyOf(entry), has]),
          }),
          ...(i === under ? [sinceLine(t, since().line, { now }).h(ROW).px(8)] : []),
        ];
      }),
      ...(rest ? [this.moreRow(t, "activity", rest)] : []),
    ];
    const bars = () =>
      shown.map((row, i) => {
        const time = room >= TIMES_FROM && timeOf(shown[i]) !== timeOf(shown[i - 1]) ? timeOf(shown[i]) : null;
        return {
          name: drawnPx(this.entrySays(row, { room, time, usual }).title, TEXT),
          end: time ? drawnPx(time, TEXT) : 0,
        };
      });
    return { shown, tall, lines, bars };
  }
  activityBars(t, rows, real) {
    return this.activityWaits.bars("activity-wait", (come) =>
      rowBars(t, { pad: 0, gap: GAP, end: 44, rows: Math.min(rows, ROWS), real: come ? real?.() : [] }),
    );
  }
  // What they're from is the same until the log has more, and a draw asks for them more than once.
  dayRows(now = Date.now()) {
    const { made, decisions } = this.log,
      day = dayOf(now),
      was = this.rowsOf;
    if (was?.made === made && was.decisions === decisions && was.day === day) return was.rows;
    const rows = dayRows(made ?? [], decisions, { now, before: BEFORE });
    this.rowsOf = { made, decisions, day, rows };
    return rows;
  }
  // How many things today has, as the Activity page counts them.
  today(now = Date.now()) {
    const { entries, decisions } = this.log,
      day = dayOf(now),
      was = this.counted;
    if (was?.entries !== entries || was.day !== day)
      this.counted = { entries, day, many: manyIn(kindsOn(ofToday(entries, now), decisions, now)) };
    return this.counted.many;
  }

  // Notes that you're looking at Activity, here or on its page, and draws both once the line in it moves. `open` is whether
  // the sidebar is.
  lookAgain(cx, open, now = Date.now()) {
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
    if (!opens) this.wasTown = this.form;
    this.cameAt = Date.now();
    this.form = this.gives()?.form ?? null;
    if (opens) this.sky = this.skyNow(); // With them, and not once the list has held still.
    this.motion.fold(HILLS, opens, cx);
    cx.notify();
  }
  // A heading that folds its rows.
  section(t, id, any, count, rows) {
    if (!any) return [];
    const key = `${id}.folded`,
      folded = isFolded(id);
    const press = (cx) => {
      localStorage.setItem(key, String(!folded));
      t.motion.fold(`rows-${id}`, folded, cx);
      cx.notify();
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
      this.lay(id, `rule ${id}`, lineOver(id, sectionLine(t)), { margin: SECTION_END, tall: 1 }),
      this.lay(id, `heading ${id}`, this.heading(t, id, count, folded, press).mt(HEADING_TOP).mb(HEADING_BOTTOM), {
        margin: HEADING_TOP + HEADING_BOTTOM,
        heading: true,
        tall: ROW,
      }),
      // One thing to the list, so it's one to scroll to.
      ...t.motion.folded(`rows-${id}`, !folded, rows).map((el) => this.lay(id, `rows ${id}`, el)),
    ];
  }

  /** @returns {{ name?: string, says?: string, tip?: string, rows?: { failure: object | null, name?: string, push?: any, asked?: number, at?: number }[] }} */
  saying(id) {
    return this.groups().find((group) => group.id === id) ?? {};
  }
  // What `id`'s rows come to while they're folded away (shared/folded-says.js).
  worth(id, { rows = [] }) {
    // Only today's, as it counts, and none of what you decided yourself.
    if (id === "activity")
      return (this.today() ? this.dayRows() : [])
        .filter(({ kind }) => kind !== "decided")
        .map(({ kind, title, entry, at }) => {
          const wrong = kind === "wrong" && !entry.fixed;
          return { says: title || this.gists.title(entry), at, wrong, icon: wrong ? "failed" : null };
        });
    if (id === CLOUD.id)
      return rows.map((row) => ({
        says: waitsOnYou(row) ? called(row.name) : row.push && pushedSays(row.push),
        needs: waitsOnYou(row),
        who: waitsOnYou(row) ? { program: HARNESSES.claude } : null,
        at: row.push?.at,
      }));
    return rows.map((row) => ({
      says: isOnlyHere(row) ? [saysOf(row)[0], row.name] : row.name,
      wrong: !isReview(row) && standing(row) === "wrong",
      icon: isReview(row) ? null : row.state,
      left: Boolean(row.failure) && !isOn(row),
      at: isReview(row) ? 0 : row.at, // They're in the order to do them in, so it's the first.
    }));
  }
  // `marked` is whether the heading has the mark of a failure nobody has, which is then the one to name, with no mark of its own.
  endOf(t, id, says, count, { open, copy, more = 0, marked = false, live = true, gives = false }) {
    const iconOf = ({ wrong, icon }) => (wrong && !marked ? { path: stateOf(icon).icon, color: t.wrong } : null),
      words = id === "activity" ? `${ACTIVITY} ${count} today` : says.name;
    return foldedSays(
      t,
      `${id}${copy}`,
      () => this.worth(id, says).map((row) => ({ ...row, wrong: marked ? row.left : row.wrong, icon: iconOf(row) })),
      {
        open,
        fold: `rows-${id}`,
        room: headRoom(this.width, words, id === "activity" ? 0 : count, more),
        dot: false,
        tip: live,
        gives,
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
    { name, says, tip, rows } = this.saying(id),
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
        counts = needs ? { count: needs, color: t.foreground, dot: true } : { count };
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
      }).map(tipOn(t, `section-${id}${copy}`, live && (tip ? { title: says, under: tip } : says))); // It can be in the list too.
    }
    return dayHeading(t, id, ACTIVITY, {
      today: count,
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
      says: this.endOf(t, id, {}, count, { open: !folded, copy, live, gives: true }), // "See all" is there.
      over: live ? (el, past) => this.shippedOver(t, `shipped-today${copy}`, el, { past }) : undefined,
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
      .flatMap(({ rows }) => rows.map(({ id }) => id)));
  }

  // What stays at the list's bottom edge: each heading that is below it, so a section never goes
  // unseen. `above` is how tall the agents are and `room` the list with what is kept under it, so
  // what's kept never changes the answer.
  below(scroll, above, room) {
    if (above === undefined || !room) return [];
    // A pixel of give, since sizes come back rounded at a zoom like 110%.
    const end = scroll.offset().y + room + 1,
      headings = [],
      all = this.placed(above).filter((one) => one.heading);
    for (const row of [...all].reverse()) {
      if (row.end <= end - keptTall(headings.length)) break;
      headings.unshift(row.section);
    }
    // In a list too short for them all, the ones that come next, and never fewer than one.
    const most = Math.max(1, Math.floor(((room + TOP) * KEPT_SHARE - TOP - keptTall(1) + ROW) / ROW));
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
      activity: this.today(),
      ...Object.fromEntries(this.groups().map(({ id, rows }) => [id, rows.length])),
    };
    return v_flex()
      .id("sections-below")
      .flex_none()
      .px(8)
      .relative()
      .pt(HEADING_TOP + 1)
      .pb(HEADING_TOP)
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
              cx.notify();
            },
            "-kept",
            true,
            undefined,
            isFolded(id),
          ),
        ),
      );
  }

  // What's at the list's bottom: the headings kept there.
  edge() {
    const { scroll, above, room } = this.look;
    return this.below(scroll, above, room).join("|");
  }

  // How the room is given out: what the town under the list is (`placeOf` in town-strip.js), and how many rows of Activity fill what that
  // leaves under everything over them, less the one that shows the rest. The town is whole while Activity keeps the rows it has at least,
  // and small while every agent is in sight, over the headings kept for the rest. Null before anything was measured, as `fit` is with no
  // Activity. Room that comes free is only taken at once when it's more than SPARE, and else when it has been free for a while.
  gives(now = Date.now()) {
    const { above } = this.look ?? {},
      { whole } = this;
    if (above === undefined || !whole) return null;
    const placed = this.placed(above),
      tall = placed.some(({ id }) => id === "rows activity") ? (this.heights.get("rows activity") ?? 0) : 0,
      others = (placed.at(-1)?.end ?? above) - tall,
      start = placed.find((row) => row.heading && row.section === "activity")?.end,
      takes = {
        town: others + Math.min(tall, (MOST.activity + 1) * ROW),
        pets: Math.min(others, above + keptTall(placed.filter((row) => row.heading).length)),
      };
    takes.shut = takes.pets;
    const forms = isFolded(HILLS) ? SHUT : FORMS;
    const given = (spare) => {
      const form = forms.find((form) => {
          if (!form) return true;
          const more = forms.indexOf(form) < forms.indexOf(this.form) ? spare * ROW : 0;
          return whole - this.townHigh(form) >= takes[form] + more;
        }),
        room = whole - this.townHigh(form),
        fit = start
          ? Math.max(MOST.activity, Math.floor((room - (form === "shut" ? 0 : this.airIn(whole)) - start) / ROW) - 1)
          : null;
      return { form, fit: fit > this.fit && fit <= this.fit + spare ? this.fit : fit };
    };
    const calm = given(SPARE),
      all = given(0);
    this.freeAt = calm.form === all.form && calm.fit === all.fit ? null : (this.freeAt ?? now);
    return (this.freeAt !== null && now - this.freeAt >= FREE_MS) || now - this.cameAt < OPENS_MS ? all : calm;
  }
  has({ form, fit }) {
    return form === this.form && (fit === null || fit === this.fit);
  }
  // Takes that on once it has held for a moment, so a fold or a drag over it adds no rows on the way, and never while the
  // pointer is on Activity.
  get isPointedAt() {
    return this.motion?.has("activity-more") || this.cards.over.size > 0;
  }
  settle(cx) {
    const start = this.gives();
    if (!start || this.has(start) || this.settling) return;
    if (this.fit === undefined && start.fit !== null) {
      const isNew = start.fit !== MOST.activity || start.form !== this.form;
      Object.assign(this, start);
      if (isNew) asksFor("how many rows fit", cx);
      return;
    }
    this.settling = true;
    const look = (cx, last) =>
      cx.timer.after(SETTLE_MS, (cx) => {
        // Each look goes on from its own `cx`, since the one before is over.
        const now = this.gives(),
          isNew = Boolean(now) && !this.has(now);
        if (isNew && (now.form !== last.form || now.fit !== last.fit || this.isPointedAt)) return look(cx, now);
        this.settling = false;
        if (!isNew) return;
        this.form = now.form;
        this.fit = now.fit ?? this.fit;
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
    const stands = () => [this.skyNow(), this.form, this.fit].join(),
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
      else cx.notify();
    };
    cx.timer.after(50, follow);
  }

  // The words of one of Activity's rows with this much room, which its look goes by too.
  entrySays({ entry, title, more }, { room, time, usual }) {
    if (!entry) return { place: "", count: "", title };
    const place = inRepo(entry, true, usual);
    // What its title has beside the rest of the line.
    const count = allSays([entry, ...more]),
      left = [place, count].filter(Boolean).reduce((left, says) => left - COUNT_GAP - textPx(says, TEXT), room),
      wide = time ? left - GAP * (count ? 2 : 1) - textPx(time, TEXT) : left;
    return { place, count, title: title ? titleIn(entry, title, wide) : shortTitleOf(entry, wide) };
  }
  // One line: what kind, what came of a piece of work in as many words as fit whole (short-title.js), how much it all comes to, and when. It starts at the heading's edge and
  // has its time at the end, as every other list here does. The icons sit on a line that joins the day, so it
  // reads down as one. Whose it was is in the card. A click opens it on the Docs page.
  entry(t, row, has) {
    const { entry, decided } = row,
      id = `activity-${row.key}`;
    if (!entry)
      return div()
        .id(`activity-row-${row.key}`)
        .flex_none()
        .child(
          this.cards.card(id, t, this.entryLine(t, id, row, has), () => this.decidedCard(t, decided, has.now), {
            beside: true,
            width: CARD,
          }),
        );
    return this.entryRow(t, id, row, has);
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
          run(`tc-docs.activity=${entry ? entry.id : "decided"}`);
        })
        .when(Boolean(entry), (el) =>
          el.map(
            entryMenu(entry, (cx) => {
              this.cards.goes(cx);
              putOut(t, cx);
            }),
          ),
        )
        .child(
          h_flex()
            .relative()
            .h_full()
            .w(ICON)
            .flex_none()
            .items_center()
            .children(joint(t, { last, top: (ROW - ICON) / 2 }))
            .child(kindIcon(t, kind)),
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
        .when(Boolean(time), (el) =>
          el.child(
            line(figures(time, TEXT))
              .when(Boolean(count), (one) => one.ml(GAP))
              .flex_none()
              .text_color(lookOf(t).faint),
          ),
        )
    );
  }
  entryRow(t, id, row, has) {
    const { entry, more } = row,
      { now, address, app } = has;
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
          this.entryLine(t, id, row, has),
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
          { beside: true, width: saved ? PICTURED : CARD },
        ),
      );
  }

  // The last few things you decided, each as the question and what you picked.
  decidedCard(t, decided, now) {
    const open = (what) => (_e, cx) => {
      this.cards.goes(cx);
      run(`tc-docs.activity=${what}`);
    };
    return new CardParts({
      top: cardTop(t, cardIcon(kindIcon(t, "decided")), `You decided ${decided.length} things`),
      body: [
        v_flex()
          .gap(8)
          .children(
            decided.slice(0, EARLIER).map((one, i) => {
              const { won } = pickedOf(one);
              return h_flex()
                .id(`decided-${i}`)
                .pl(COLUMN)
                .gap(GAP)
                .items_start()
                .cursor_pointer()
                .hover((s) => s.text_color(t.foreground))
                .on_click(open(`decided/${one.entries.at(-1).id}`))
                .child(
                  v_flex()
                    .flex_1()
                    .min_w(0)
                    .children(
                      wordLines(capital(one.title), TEXT, CARD - 2 * CARD_SIDE - COLUMN - GAP - 60, 2).map((words) =>
                        line(words).text_color(won ? t.dim : t.foreground),
                      ),
                    )
                    .children(won ? [line(won).text_color(t.foreground)] : []),
                )
                .child(line(day(one.at, { now })).flex_none().text_color(t.dim));
            }),
          )
          .when(decided.length > EARLIER, (list) =>
            list.child(
              div()
                .pl(COLUMN)
                .text_color(t.dim)
                .child(`${decided.length - EARLIER} more in Activity`),
            ),
          ),
      ],
    });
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
      linkTo(t, `${id}-report`, "Report", "Open it in Docs", (cx) => {
        this.cards.goes(cx);
        run(`tc-docs.report=${entry.id}`);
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
      room = (saved ? PICTURED : CARD) - 2 * CARD_SIDE - COLUMN;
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
