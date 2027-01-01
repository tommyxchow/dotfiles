// Home and Agents, two of the pages that take turns in one place (shared/pages.js). Home is what needs you, what your
// agents are on and how the day went, and Agents is every agent in a table. Both work with
// one session as they do under HQ. main.js makes one of these and draws with it in place of a doc.
//
// To change it: SECTIONS is what Home shows and in which order, and home-style.js
// every size. What the agents are doing comes from the sidebar (shared/home-data.js), so both say the same.

import { div } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { layout, notify, settings, shared, window } from "herdr";
import { Settled } from "./shared/asked-settled.js";
import { WayBack, midnight, timelineOf } from "./asked-timeline.js";
import { ByHand, LastLook, areSame, asked, noRequests } from "./home-asked.js";
import { atWorkIn, groupOf, placeIn } from "./asked-one.js";
import { BOARD, LIST, OTHER, TIMELINE, askedAs, askedHeading, board, choicesWith, keepAskedAs } from "./home-board.js";
import { OtherBoard } from "./board-source.js";
import { Board, ringSpots } from "./board-view.js";
import { Dates } from "./activity-dates.js";
import { AskedDays } from "./asked-dates.js";
import { REQUESTS } from "./asked-board.js";
import { HeldList, Resting } from "./shared/held-list.js";
import { agents, busy, crewOf } from "./home-crew.js";
import { cloudAgents, homeOf } from "./home-cloud.js";
import { background, cloudRows, ended, finished, hqRow, liveNames } from "./agents-extra.js";
import { bareLand, hasWords, stepOf } from "./home-agents.js";
import { landedOf } from "./asked-landed.js";
import { ideas } from "./home-ideas.js";
import { dayLine, today } from "./home-today.js";
import { HomeData } from "./home-facts.js";
import { Looks } from "./home-looks.js";
import { Pictures } from "./home-pictures.js";
import { QuestionPictures } from "./question-pictures.js";
import { HIGH, Parade, parade } from "./parade.js";
import { SETTLES, agentsLine, forgetNeeds, needs, headlineOf } from "./home-needs.js";
import {
  byProjectPx,
  heading,
  HIDDEN,
  START,
  START_PAD,
  agentProject,
  awayButton,
  onAgents,
  onHeadline,
  PROJECT_PAD,
  projectButton,
  section,
  startButton,
} from "./home-parts.js";
import { daysOf, repos } from "./home-repos.js";
import { reviews } from "./home-reviews.js";
import { FirstLand, HomeSkeleton, isLate } from "./home-skeleton.js";
import { loose } from "./home-loose.js";
import { table } from "./home-table.js";
import { activity, commits, hasCommits } from "./home-side.js";
import { wrong } from "./home-wrong.js";
import { HomeRings } from "./home-rings.js";
import { LEAD, SECTION, SECTION_SHORT, alone, layoutOf } from "./home-style.js";
import { hung } from "./shared/buttons.js";
import { CUSTOM } from "./shared/custom.js";
import { dayFacts } from "./shared/day-facts.js";
import { ASK_OPEN, KEEP_DAYS, dayOf, uncarded } from "./shared/activity.js";
import { dayStart } from "./shared/today.js";
import { HOME_ANSWERS, NEEDS, STALE_MS, WORK, homeData, sayingNow, saysNow } from "./shared/home-data.js";
import { isInBox } from "./shared/keep-typing.js";
import { quiets, tell, told, wake } from "./shared/tell.js";
import { leaveChanged } from "./shared/leave.js";
import { Pressed } from "./answer-rows.js";
import { HomeWords } from "./home-words.js";
import { RequestWords } from "./shared/request-words.js";
import { keeps } from "./keeps.js";
import { hasRoom } from "./shared/lists.js";
import { textPx } from "./shared/lines.js";
import { isPutAway } from "./shared/request-do.js";
import {
  buttonSide,
  distance,
  LINE_HIGH,
  LINE_TALL,
  ROW,
  TEXT,
  headlineLine,
  onLane,
  textStyle,
} from "./shared/look.js";
import { Waits, rowBars } from "./shared/waits.js";
import { NEXT, isStill } from "./shared/motion.js";
import { HoverCards } from "./shared/hover-card.js";
import { isHq } from "./shared/session-name.js";
import { terminals } from "./shared/one-read.js";
import { SIDEBAR, expanded, findNode } from "./shared/sidebar.js";
import {
  elsewhere,
  inOnly,
  isHere,
  isMany,
  here,
  namesKey,
  only,
  askIn,
  projectIn,
  projectOf,
  projectsKey,
  showOnly,
  usualIn,
} from "./shared/projects.js";
import { Round, RowViews } from "./shared/row-views.js";
import { changeKey } from "./shared/changed.js";
import { Clicks } from "./shared/work-rows.js";
import { homeSky } from "./home-sky.js";
import { scrollAnchor } from "./shared/page.js";
import { dragBar, scrollBar } from "./shared/scroll-bar.js";
import { HEAD as HEAD_TALL, MELTS } from "./shared/page-edge.js";
import { down, goesFree, standsAt, staysAt } from "./shared/stays-down.js";
import { pretty } from "./shared/pretty.js";
import { asksFor, laps, partOf } from "./shared/stalls.js";
import { topLine, topWords } from "./home-top-line.js";

export const HOME = "home",
  AGENTS = "agents";
// Home's sections, in order. Each is drawn with (theme, view, cx) and is null with nothing to show, but for the lists (`isList`). `main` is
// the wide column and `side` the one beside it, whose room it takes while that has none. On a narrower page that one comes after it, as two halves while both fit. One a copy of
// this repo hides is left out. Each says something no other place does: what's told elsewhere is a page away and not here too.
const kept = (parts) => parts.filter((part) => !CUSTOM.hide.home.includes((part === dayLine ? today : part).name)); // That line is what a narrow page has of Today.
export const SECTIONS = {
  main: kept([
    needs,
    wrong, // Here with something broken only, so it isn't missed under the rest.
    dayLine, // On a page with no side column.
    // Then what's going on, and what's left over.
    agents, // About as tall every day, so it's over the requests, which grow.
    asked,
    ideas,
    reviews,
    loose,
  ]),
  side: kept([today, activity, repos, commits]),
};
// Those with rings that turn, and all that stands over one of them, whose height says where it is.
const RINGED = new Set([needs, asked]),
  MEASURED = new Set(SECTIONS.main.slice(0, SECTIONS.main.findLastIndex((part) => RINGED.has(part)) + 1));
// What takes longest to draw, for its many squares, and seldom changes. It's a view of its own, drawn again only once what it's from is
// another reading of the commits, or its room or the hour changes.
const OWN = new Map([
  [commits, { from: (view) => JSON.stringify(view.commits), any: hasCommits }], // By what's in them, since they're read anew every few minutes.
]);
// The rest of what takes long, each a view of its own too, and drawn again with the page. Herdr stops a draw at 50ms and lays an error over
// the page, so no one draw may be most of it, and what the pointer lights up in one draws that one alone. Presses in them go
// through `onPage`, since a row's own `cx` draws only the row.
const requestHere = (ask) => isHere(askIn(ask));
function hasAsked(view) {
  if (view.hasHistory || (view.held.asks ?? view.requests).length || view.askedAs.other) return true;
  // A press in the Inbox can be all that's left here. Without a section, over() won't see it.
  const { settled } = view.list;
  settled.take();
  for (const { press, left } of settled.it.values())
    if (!left && settled.settling(press.number) && requestHere(press.ask)) return true;
  return landedOf(view).length > 0; // What went live unasked is under Finished, and nowhere else on Home.
}
const APART = new Map([
  [needs, () => true],
  [asked, hasAsked],
  [board, hasAsked], // In that one's place, for as long as they're a board.
  [agents, ({ work }) => work && !work.stale],
  // The Agents page's, one of the three.
  [table, (view) => view.crew.all.length > 0],
]);
// What each of the ones over the requests is made of, and they themselves, so a press in one of them doesn't draw the others until the page is quiet
// (`news` in row-views.js). One left out here comes a moment later than it could, and never not at all. While you're typing in a box, Enter
// can change either with the pointer anywhere, so neither waits.
const ids = new WeakMap();
let made = 0;
const idOf = (it) => {
  if (!it || typeof it !== "object") return String(it);
  if (!ids.has(it)) ids.set(it, ++made);
  return ids.get(it);
};
const PRESSES = new Set([needs, asked, board]);
function pressedOn({ asks, list, looked, allNeeds, askedAs, requests, held, board, dates }) {
  if (isInBox()) return null;
  return [
    ...[asks.open, allNeeds, askedAs.shown, list.copied, list.goes.size, list.settled.it.size, requests.length],
    ...[...list.settled.it.values()].map(({ press }) => press.id),
    ...[asks.picksOpen, list.open, list.whole].map((all) => [...all].join()),
    ...[list.way.day, list.way.more, list.aim?.number, looked.it?.since, dates?.open],
    ...[askedAs.other, held.asks, board.held.asks, looked.marked].map(idOf),
    idOf(told(HOME_ANSWERS)),
  ];
}
function newsOf(part, view, minute) {
  if (part !== agents && !PRESSES.has(part)) return null;
  const own =
    part === agents
      ? [view.hq?.address, view.isHeld, view.byProject, view.byProject && projectsKey(), JSON.stringify(view.firstLand)]
      : pressedOn(view);
  if (!own) return null;
  const said = [WORK, NEEDS].map((key) => homeData(key)?.at);
  return [...said, view.work?.stale, idOf(view.log.entries), idOf(view.log.asks), minute, view.scope, ...own].join("|");
}
// And the rest are lists. What each says is worked out with the page, by `part(view)`, so an empty one has no view. That gives what draws it, with (theme, { show, clicks }), or null with nothing to show.
const isList = (part) => !OWN.has(part) && !APART.has(part);
const TOP_LINE = "home-top"; // The view of the slim line (home-top-line.js).
// What a section is called where its usual name is taken: on Agents, and as wide as a page with nothing else for the side.
const ON_AGENTS = "loose-agents",
  wideName = (part) => `${part.name}-wide`;
// The log as the project that's shown has it, the same one until either is another, since what's drawn goes by that.
let scoped = null;
const asksYou = ({ stands }) => stands === "needs-you";
// What you asked for, without what a card at the top already asks you, so it's there once. While the sidebar hasn't said, it's all there, and
// so is one whose card is another project's than the one shown, which the headline then counts too.
function withoutCards(asks, needs, jumped) {
  if (!needs?.carded?.length || needs.stale) return { requests: asks, needs };
  const project = only(),
    carded = asks.filter((ask) => asksYou(ask) && needs.carded.includes(ask.number)),
    those = project && here(needs.items, (item) => item.project),
    // One no card is about at all was just answered.
    gone = those && new Set(uncarded(carded, needs.items)),
    away = those ? uncarded(carded, those).filter((ask) => !gone.has(ask)) : [];
  return {
    // An explicit jump opens the request itself, even if a question about it has a card.
    requests: asks.filter((ask) => jumped === ask.number || !carded.includes(ask) || away.includes(ask)),
    needs: away.length ? { ...needs, requests: [...(needs.requests ?? []), ...away.map(() => ({ project }))] } : needs,
  };
}
// A pull request's repo is in its address. Other work is where the sessions it could be from are.
const workIn = ({ url, address, by }) => {
  const repo = /github[^/]*\/[^/]+\/([^/]+)\/pull\//.exec(url ?? "")?.[1];
  return projectIn({ repo }) ?? projectOf({ address, name: by?.[0] });
};
// What needs you, with the sessions in the cloud that do, which the Inbox has no card for.
function withCloud(needs, work) {
  const cloud = (work?.cloud ?? []).filter(({ stands }) => stands === "blocked");
  return needs && !needs.stale && cloud.length
    ? { ...needs, cloud: cloud.map((row) => ({ row, project: homeOf({ row }) })) }
    : needs;
}
function logHere(log) {
  const name = only();
  if (!name) return log;
  const names = namesKey(); // Who's in it can change with neither.
  if (scoped?.name !== name || scoped.names !== names || scoped.entries !== log.entries || scoped.asks !== log.asks)
    scoped = {
      name,
      names,
      entries: log.entries,
      asks: log.asks,
      log: Object.create(log, {
        entries: { value: here(log.entries, projectIn) },
        all: { value: log.entries },
        asks: { value: here(log.asks, askIn) },
        decisions: { value: here(log.decisions, projectIn) },
      }),
    };
  return scoped.log;
}
// How long the sidebar gets to share after the page comes on screen, which it does within a second, before what it
// last said counts as old.
const AWAKE_MS = 3000;
// For a request opened from elsewhere: how often to check the log, how many times, and how many rows its group may have over it.
const READ_MS = 100,
  READ_TRIES = 300,
  DEEP = 80, // Rows.
  DAY_MS = 86_400_000,
  WEEK_DAYS = 7; // Of the log, at a time.
// How old what the sidebar shared can be for a line to count its agents. It shares again each minute.
const SAID_MS = 70_000;
// The longest the reviews stay as they were under a pointer that keeps moving. The sidebar's rows have the same limit.
const HOLD_MOST = 30_000;

// How long to wait for the sidebar's first word depends on whether it's open.
const sidebarOpen = () => {
  const it = findNode(layout(), SIDEBAR.id);
  return Boolean(it) && !it.hidden && expanded(it.size?.px);
};

// What you have open on a Home, for the copy of it an update brings (main.js), and that opened there. The one it's asked of can be of older code.
export const unfoldedOn = ({ asks, list, board, allNeeds, byProject }) => ({
  card: asks.openId ?? null,
  picks: [...(asks.picksOpen ?? [])],
  requests: [...list.open],
  whole: [...list.whole],
  small: [...(list.small ?? [])],
  columns: [...(board?.scrolls ?? board?.whole ?? [])].map(([id, scroll]) => [id, standsAt(scroll)]),
  allNeeds,
  byProject,
});
export function unfold(
  home,
  {
    card = null,
    picks = [],
    requests = [],
    whole = [],
    small = [],
    columns = [],
    allNeeds = false,
    byProject = false,
  } = {},
) {
  const { asks, list, board } = home;
  if (columns.length) board.opens = false; // An update isn't you coming here.
  for (const [id] of columns) board.scrollOf(id); // Where each was is put to it by the page (`takesPlace` in main.js).
  home.allNeeds = allNeeds;
  home.byProject = byProject;
  asks.open = card;
  asks.picksOpen = new Set(picks);
  for (const [open, those] of [
    [list.open, requests],
    [list.whole, whole],
    [list.small, small],
  ]) {
    open.clear();
    for (const number of those) open.add(number);
  }
}

export class HomePage {
  // `log` is the activity log, which the Activity page reads too, `onPage` runs a press as if on the page (row-views.js), and `cx` can
  // make views, as in the page's `init`. `gaveUp` is told as the box for your own words lets the keyboard go.
  constructor(log, onPage = (_run, _how) => {}, cx = null, gaveUp = () => {}) {
    this.headlineEnds = Infinity; // How far down the page, and whether that was scrolled by at the last look.
    this.wasPast = false;
    this.log = log;
    /** @type {{ had: number, now?: number } | null} */
    this.lentDays = null; // How many days of it there were before Home asked for more, and how many it asked for.
    this.onPage = onPage;
    // For what a section starts that outlasts its own view, like a picture being read.
    this.cx = {
      notify: () => onPage(() => {}),
      spawn: (task) => onPage((cx) => cx.spawn(task), { quiet: true }),
      timer: { after: (ms, then) => this.onPage((cx) => cx.timer.after(ms, then), { quiet: true }) },
    };
    this.dayFacts = undefined; // Made with the first draw that has them (home-facts.js).
    this.data = new HomeData();
    this.looks = new Looks();
    this.pictures = new Pictures();
    this.cards = new HoverCards();
    this.cards.quiet = true; // Herdr lights its rows, and a card asks for a draw as it comes up.
    this.views = new RowViews(
      [...new Set([...OWN.keys(), ...APART.keys(), ...Object.values(SECTIONS).flat()])]
        .map((part) => part.name)
        .concat(SECTIONS.side.map(wideName), ON_AGENTS, hqRow.name, background.name, cloudRows.name, finished.name)
        .concat(
          TIMELINE,
          [HOME, AGENTS].map((id) => `bar-${id}`),
          "agents-head",
        ),
    );
    this.views.reserve = 1; // The next project's requests need a fresh view even when the page has no time left.
    if (cx) this.views.ahead(cx); // So each part has a draw of its own from the first one on.
    this.rings = new HomeRings((then) => this.onPage(then));
    this.turns = new HomeRings((then) => this.onPage(then)); // The Agents page's.
    this.animals = new Map(); // Each drawing's top and bottom, counted up from the landscape's bottom.
    this.round = new Round();
    this.parts = new Map();
    this.had = new Map(); // By a part's id: whether the last draw of it had anything, whether what it's made of had been read.
    this.clicks = new Clicks();
    this.looked = new LastLook();
    this.held = new HeldList();
    this.requestView = "";
    this.requestLayout = null;
    this.heldRows = new HeldList();
    this.finishedFold = {};
    this.byProject = false; // Shared by Home and Agents in this pane only, independent of the project picker.
    this.stands = { drawn: null, isLate: false }; // Which projects had a line in Where things stand as last drawn (home-repos.js).
    this.rest = new Resting();
    this.rest.cards.add(this.cards);
    this.cardsOf = null; // The lane or project the cards and picks at the top were last drawn for.
    this.asks = {
      were: new Map(),
      open: null,
      picksOpen: new Set(), // The lines of several picks that are open (shared/pick-rows.js).
      openedAt: 0,
      pressed: new Pressed(),
      pictures: new QuestionPictures(),
    };
    // What's typed on the open card draws that section alone, never the page.
    this.typing = new HomeWords({
      pressed: this.asks.pressed,
      send: (key, cx) => this.sendOwn(key, cx),
      left: gaveUp,
      redraw: (cx) => cx.notify(this.views.views.get(needs.name)?.entity),
      page: () => HOME,
    });
    // The same under an open request's buttons. `sends` has what Enter does for each of those, from the last draw.
    this.notes = new RequestWords({
      send: (ask, cx) => this.list.sends.get(ask.number)?.(cx),
      left: gaveUp,
      redraw: (cx) => {
        for (const { name } of [asked, board]) cx.notify(this.views.views.get(this.viewId(name))?.entity);
      },
      keeps,
      where: () => ({ page: HOME }),
    });
    this.allNeeds = false;
    // Your requests: the groups you opened or closed yourself, the numbers of the requests unfolded, and of those whose long answer shows whole.
    // `copied` is the one whose words were just copied, and `settled` those you let go or marked as done here.
    this.list = {
      settled: new Settled(requestHere),
      way: new WayBack(),
      copied: null,
      goes: new Set(),
      sends: new Map(),
      hand: new ByHand(),
      aim: null, // Follow this request through layout changes until the reader takes over.
      jumped: null, // Keep just this request beside its question until closed.
      marked: (number, t) => {
        if (!this.mark || this.mark.number !== number) return false;
        this.mark.row = t.motion.own;
        return true;
      },
      release: () => this.releaseRequest(),
      open: new Set(),
      whole: new Set(),
      small: new Set(), // The days whose small things are open.
      turn: (number, on) => {
        if (!on && this.list.aim?.number === number) this.releaseRequest();
        if (!on && this.list.jumped === number) this.list.jumped = null;
        return this.list.open[on ? "add" : "delete"](number);
      },
      all: (number) => this.list.whole.add(number),
    };
    this.reached = null;
    this.lent = null; // The view one request is shown in while you look at it, whatever you left it in, as { as, at }.
    this.dates = cx && new Dates(new AskedDays(this, () => logHere(this.log).asks), cx); // Over the timeline.
    this.board = new Board();
    this.board.strip.moves = (cx) => this.rings.moved(cx);
    this.other = new OtherBoard();
    this.scrolls = new Map([HOME, AGENTS].map((id) => [id, ScrollHandle.new()]));
    this.summaryScroll = ScrollHandle.new();
    this.made = this.awake = this.ticked = Date.now();
    this.parade = new Parade();
    this.skeleton = new HomeSkeleton();
    this.workWait = new Waits(); // For the page called Agents. Home has its land instead.
    this.firstLand = new FirstLand();
  }

  // Enter in the box: the open card's answer goes as its Send has it, and with nothing picked or written there's none.
  sendOwn(key, cx) {
    const item = this.asks.items?.find((one) => one.key === key);
    if (!item?.answer || Date.now() - this.asks.openedAt < SETTLES) return; // As for a press on it.
    const answer = this.typing.answer(item, this.asks.pressed.on(item.id, item.answer, item.key));
    if ((answer.picked || answer.note) && !answer.busy && !answer.sending)
      this.typing.press(item, answer.picked, true, cx);
  }

  // Once a second while `id` is the page on screen. `looking` is whether the window is in front too.
  tick(cx, id, motion, looking = false) {
    this.look();
    if (id === HOME) this.lookOn();
    if (id === HOME && this.parade.waits && this.atTop(looking)) asksFor("Home's animals", cx);
    if (id === HOME) this.other.tick(cx);
    const { asks: questions } = this.held;
    if (this.held.tick() && !areSame(questions, this.requests ?? []))
      asksFor("Home's questions, held until the pointer rests", cx);
    if (this.board.held.tick()) asksFor("Home's board, held until the pointer rests", cx);
    const { asks } = this.heldRows;
    if (this.heldRows.tick()) this.freeRows(cx, id, asks);
    this.followCard(cx, id);
    if (id === HOME && looking && !this.cards.live(this.cards.on) && this.had.get(agents.name)?.any) {
      const end = this.rings.endOf(agents.name);
      if (end !== null)
        this.cards.plays.tick(
          cx,
          (cx, id) => this.cards.tell(cx, id),
          (id) => {
            const { top, bottom } = this.animals.get(id);
            return end - top >= this.rings.at.top / 2 && end - bottom <= this.rings.at.height;
          },
        );
    }
    this.data.tick(cx);
    this.skeleton.tick();
    this.looks.tick(cx);
    this.pictures.tick(cx);
    if (id === HOME) {
      const headline = this.views.views.get(needs.name);
      if (headline && leaveChanged(this.asks)) {
        cx.notify(headline.entity);
        if (!this.atTop(true)) cx.notify(); // The line at the top says it too.
      }
      this.rings.look(cx); // The page's bar moves it too, and says nothing.
      this.followFold(cx);
    }
    if (id === AGENTS) this.turns.look(cx);
    // Times to go and the day's strip move on by the minute. Nobody pressed anything, so it waits its turn, and its parts come a few at a time.
    const minute = Math.floor(Date.now() / 60_000);
    if ((minute !== this.minute || this.isStale() !== this.staleDrawn) && hasRoom(motion)) {
      this.minute = minute;
      asksFor("Home's minute", cx);
    }
  }
  // What the agents at work say, and all that an open card of one has, goes on being what's true now, which the page isn't drawn for (`onHome`).
  // Only the part that has them is.
  followCard(cx, id = HOME) {
    if (id !== HOME) return; // Agents is drawn for all of it.
    const { on, heard } = this.cards,
      part = this.had.get(agents.name)?.any && this.views.views.get(agents.name)?.entity,
      isOld = /^(home|crew)-/.test(on ?? "") && heard !== quiets();
    if (part && (isOld || (this.saysDrawn && this.saysDrawn !== saysNow(homeData(WORK))))) cx.notify(part);
  }
  // Whether the headline is scrolled by, and then one slim line says it at the top. Only that line is drawn again as it comes or goes.
  isPast() {
    return this.scrolls.get(HOME).offset().y > this.headlineEnds;
  }
  followTop(cx) {
    const line = this.views.views.get(TOP_LINE);
    if (!line || this.isPast() === this.wasPast) return;
    this.wasPast = this.isPast();
    cx.notify(line.entity);
  }
  // Whether someone sees the room over Home's headline.
  atTop(looking) {
    return looking && this.scrolls.get(HOME).offset().y < HIGH / 2;
  }
  // As you go to another page, or while the tab is behind another.
  away(motion, cx) {
    if (this.list.aim?.seen) this.releaseRequest();
    this.cards.plays.listed.clear();
    this.fold = null;
    this.requestRoom = null;
    this.beforeRequests = null;
    this.list.layout = null;
    this.typing.away();
    this.notes.away();
    this.day = null; // Nothing says that the pointer left a page that went.
    this.forgetLeaving(motion); // What's dealt with meanwhile isn't there as you come back, not even to show its check.
    this.views.away(cx);
  }
  leave(motion, cx) {
    this.releaseRequest();
    this.away(motion, cx);
    this.views.putOut();
    this.held.drop();
    this.board.leave();
    this.heldRows.drop();
    this.rest.here.clear();
    this.cards.reset();
  }
  // A new review moves every row under it, and an agent that starts, closes or changes state every card after it, so while the pointer
  // moves over the page they stay as they were, as the sidebar's agents do. Never from old or missing facts, which would then stay up.
  holdRows(cx, id, now = Date.now()) {
    const work = this.fresh(WORK, now),
      held = this.heldRows;
    if (id !== AGENTS && (!work || work.stale || now - this.awake < AWAKE_MS)) return;
    if (!held.asks) {
      const needs = this.fresh(NEEDS, now),
        { ready, closes, entries } = this.log;
      this.holdFrom = now;
      held.hold(
        {
          reviews: work?.reviews ?? [],
          githubNotice: work?.githubNotice,
          signOut: work?.signOut,
          agents: work && !work.stale ? work.agents : null,
          projects: new Map((work?.agents ?? []).map((agent) => [agent.address, projectOf(agent)])),
          cloud: work?.cloud,
          spoke: new Set(
            [...(work?.agents ?? []), ...cloudAgents(work?.cloud)].filter(hasWords).map(({ address }) => address),
          ),
          loose: work?.loose,
          needs: needs?.items,
          alone: needs?.alone ?? [],
          hq: terminals().find(isHq),
          // Activity is independent of the sidebar. Keep the facts, so a different project can filter them again.
          activity: id === AGENTS ? { ready, closes, entries, now, terminalNames: liveNames() } : null,
        },
        now,
      );
    } else if (now - this.holdFrom < HOLD_MOST) held.hold(held.asks, now);
    else this.freeRows(cx, id);
  }
  freeRows(cx, id, held = this.heldRows.asks) {
    if (!held) return;
    this.heldRows.drop();
    // Drawn again only for what changed meanwhile, since the pointer goes on and off the page all through a drag of its edge.
    const work = this.fresh(WORK),
      { activity } = held,
      // Agents can be sorted by anything an agent has.
      places = (agents = []) =>
        id === AGENTS
          ? agents
          : agents.map((agent) => [
              agent.address,
              busy(agent),
              stepOf(agent),
              agent.name,
              agent.group,
              hasWords(agent),
            ]),
      turns = (needs = []) => needs.map(({ address }) => address);
    if (
      this.stands.isLate ||
      held.agents?.some((agent) => held.projects.get(agent.address) !== projectOf(agent)) ||
      (activity &&
        (this.log.ready !== activity.ready ||
          this.log.closes !== activity.closes ||
          this.log.entries !== activity.entries ||
          JSON.stringify(activity.terminalNames) !== JSON.stringify(liveNames()) ||
          dayOf(Date.now()) !== dayOf(activity.now))) ||
      JSON.stringify([
        held.reviews,
        held.githubNotice,
        held.signOut,
        places(held.agents ?? []),
        held.cloud,
        held.alone,
        held.hq?.address,
        held.loose,
        turns(held.needs),
      ]) !==
        JSON.stringify([
          work?.reviews ?? [],
          work?.githubNotice,
          work?.signOut,
          places(work?.agents),
          work?.cloud,
          this.fresh(NEEDS)?.alone ?? [],
          terminals().find(isHq)?.address,
          work?.loose,
          turns(this.fresh(NEEDS)?.items),
        ])
    )
      asksFor("Home's rows, held under the pointer", cx);
  }
  // Your requests as a list, as a board, or the other list of work in their place.
  viewAs() {
    return this.lent?.as ?? askedAs(this.other.source());
  }
  showAs(id, cx) {
    if (id === askedAs(this.other.source()) && !this.lent) return;
    this.releaseRequest();
    this.lent = null;
    keepAskedAs(id);
    this.held.drop();
    this.board.leave();
    // The returning view last drew a different set of requests. Give it the new ones before its first frame.
    const part = id === LIST ? asked.name : id === TIMELINE ? TIMELINE : board.name;
    this.views.away(cx, [part + this.requestView]);
    cx.notify();
  }

  // Since when the timeline has all you asked: from the first day that's read, while there are more to read.
  get canReach() {
    return this.log.more && this.reached !== this.log.since;
  }
  get knownFrom() {
    return this.canReach ? (this.log.since ?? -Infinity) : -Infinity;
  }
  // Reads the log back to the day `at`, or to where it ends.
  async readsTo(at, cx) {
    const { log } = this;
    // A week more than that, so the next few presses have it, and as many as are being read already where that's enough.
    let days = Math.ceil((Date.now() - at) / DAY_MS) + WEEK_DAYS;
    while (this.canReach && this.knownFrom > at) {
      await this.readsMore(Math.max(days, log.days), cx);
      days = log.days + WEEK_DAYS;
    }
    cx.notify();
  }
  // `reached` is since when it had all once every day it keeps was read, and not as they're asked for.
  async readsMore(days, cx) {
    const { log } = this;
    this.reads(days);
    await log.load(cx);
    if (log.days >= KEEP_DAYS) this.reached = log.since;
  }
  // Reads a week more of the log at a time till the timeline lists more below.
  reachBack(cx) {
    if (this.reaching) return;
    this.reaching = true;
    const { log, list } = this,
      look = this.looked.it?.since,
      line = () => timelineOf(logHere(log).asks, list.way, look, Date.now(), this.knownFrom),
      listed = () => line().days.reduce((sum, { asks }) => sum + asks.length, line().left),
      had = listed();
    cx.spawn(async (cx) => {
      try {
        while (this.canReach && listed() <= had) {
          await this.readsMore(log.days + WEEK_DAYS, cx);
        }
        list.way.more += line().next;
      } finally {
        this.reaching = false;
        cx.notify();
      }
    });
  }
  // The activity page reads the same log and may have asked for more days itself, so Home gives back only its own.
  reads(days) {
    const { log } = this;
    this.lentDays = { had: this.lentDays?.now === log.days ? this.lentDays.had : log.days };
    this.lentDays.now = log.days = Math.min(KEEP_DAYS, days);
  }
  // One second more of looking at Home. After a while away it's a new look, which starts with as few days as before, since more of them take time
  // at each new line.
  lookOn() {
    const { looked, log, lentDays } = this,
      was = looked.it?.since;
    looked.tick();
    if (looked.it?.since === was || !lentDays) return;
    if (log.days === lentDays.now) log.days = lentDays.had;
    this.lentDays = null;
  }

  clearMark() {
    const row = this.mark?.row;
    this.mark = null;
    if (row)
      this.onPage(
        (cx) => {
          if (!row.gone && row.entity) cx.notify(row.entity);
        },
        { quiet: true },
      );
  }
  releaseRequest() {
    if (!this.list.aim) return;
    this.clearMark();
    this.list.aim = null;
    this.rings.follow = null;
    this.board.glide.stop();
    this.stopRequest?.();
    this.stopRequest = null;
  }
  // Opens one of your requests where it stands, as a press on it does, with as much of what it's in as brings it in sight, and goes there. `asked`
  // is when you asked it, for one from before the days that are read, and `goes` takes the page to a place (`Glide`).
  openAsk(number, cx, { asked = null, goes = null, stop = null, visible = null } = {}) {
    this.releaseRequest();
    this.stopRequest = stop;
    this.lookOn(); // Where it stands goes by the look that starts now, and not by the one before you were away.
    this.lent = null;
    const aim = (this.list.aim = { number, visible, seen: false }),
      find = () => {
        const ask = this.log.asks.find((one) => one.number === number);
        return ask && (this.viewFor(ask) !== TIMELINE || ask.asked >= this.knownFrom) ? ask : null;
      };
    if (find()) return this.unfold(find(), aim, cx, goes);
    cx.spawn(async (cx) => {
      const { log, list } = this;
      for (let tries = 0; !log.ready && tries < READ_TRIES && list.aim === aim; tries++) await cx.sleep(READ_MS);
      const since = asked ?? log.asks.find((one) => one.number === number)?.asked,
        needs = since ? Math.ceil((Date.now() - since) / DAY_MS) + 1 : 0;
      while (list.aim === aim && !find() && log.ready && log.more && log.days < KEEP_DAYS) {
        this.reads(Math.max(needs, log.days + WEEK_DAYS));
        await log.load(cx).catch(() => {});
      }
      if (list.aim !== aim) return; // Another was asked for since.
      if (find()) return this.unfold(find(), aim, cx, goes);
      list.aim = null;
      if (asked)
        notify({ title: "Couldn't open that request", body: "The activity log no longer has it.", level: "error" });
    });
  }
  unfold(ask, aim, cx, goes) {
    // The project you look at may not be the one it's of.
    if (!requestHere(ask)) showOnly(null);
    const as = this.viewFor(ask);
    this.lent = as === this.viewAs() ? null : { as, at: Date.now() };
    // What was held under the pointer may not have it.
    this.held.drop();
    this.board.leave();
    if (this.viewAs() === TIMELINE) {
      const day = midnight(ask.asked),
        over = this.log.asks.filter(({ asked }) => asked > ask.asked && midnight(asked) === day).length;
      this.list.way.go(day, this.looked.it?.since, over);
    }
    this.looked.open(ask);
    this.list.open.delete(ask.number); // Board follows the last opened card, even when it was already open.
    this.list.turn(ask.number, true);
    this.list.jumped = ask.number;
    this.mark = { number: aim.number };
    cx.notify();
    // Sizes already wake the rings, even for a section that arrives seconds later.
    // Move only the scroll whose destination changed, and only until the reader takes over.
    const scroll = this.scrolls.get(HOME);
    let previous = null,
      landed = null,
      inColumn = false;
    // A bar drag sends no event. Check both handles, but only once each has reached its jump.
    const moved = () => {
      if (!previous) return false;
      const y = scroll.offset().y;
      if (landed === null && Math.abs(y - previous.top) <= 1) landed = y;
      if (landed !== null && Math.abs(y - landed) > 1) return true;
      if (!previous.column) return false;
      const column = this.board.scrollOf(`${REQUESTS}-${previous.column}`),
        inner = column.offset().y;
      if (Math.abs(inner - previous.inner) <= 1) inColumn = true;
      // When an expanded card grows the viewport, Herdr can keep the bottom edge still.
      else if (inColumn && Math.abs(inner + column.viewport_size().height - previous.inner - previous.room) > 1)
        return true;
      return false;
    };
    const follow = (this.rings.follow = () => {
      if (aim.visible && !aim.visible()) return;
      if (moved()) return this.releaseRequest();
      const column = this.viewAs() === BOARD && groupOf(placeIn(ask, this.requestWork(), Date.now())),
        place = this.placeOf(aim, column);
      if (!place) return;
      const page = place.top !== previous?.top,
        inside =
          column && (column !== previous?.column || place.inner !== previous?.inner || place.room !== previous?.room);
      if (!page && !inside) return;
      if (inside) inColumn = false;
      const target = (previous = { ...place, column });
      // Once measurements settle, ordinary Home anchoring owns the scroll again.
      this.cx.timer.after(1400, () => {
        if (this.list.aim === aim && previous === target) this.releaseRequest();
      });
      this.onPage(
        (cx) =>
          cx.spawn(async (cx) => {
            if (this.list.aim !== aim) return;
            if (moved()) return this.releaseRequest();
            if (inside) this.board.brings(`${REQUESTS}-${column}`, String(ask.number), cx, place.inner);
            if (page) {
              landed = null;
              await goes?.(scroll, place.top, cx);
              if (previous.top === place.top) landed = scroll.offset().y;
            }
          }),
        { quiet: true },
      );
    });
    // A repeat visit can already have all its sizes, so no new measurement is due.
    cx.spawn(async (cx) => {
      await cx.sleep(NEXT);
      if (this.rings.follow !== follow || previous || (aim.visible && !aim.visible())) return;
      if (this.viewAs() === BOARD) this.board.strip.bringsIn(groupOf(placeIn(ask, this.requestWork(), Date.now())), cx);
      this.rings.places();
      follow();
    });
  }
  // How one opened from elsewhere is shown: as you have your requests, or as the list while the other list of work is in their place. Herdr
  // cuts off a draw of hundreds of rows, so one that has that many over it in the list shows on its day, among what you asked with it.
  viewFor(ask) {
    const as = askedAs(this.other.source());
    if (as === TIMELINE || as === BOARD) return as;
    return this.isDeep(ask) ? TIMELINE : LIST;
  }
  requestWork() {
    const work = this.fresh(WORK);
    return atWorkIn({
      needs: this.fresh(NEEDS),
      work,
      rest: this.rest,
      scope: only() ?? "",
    });
  }
  isDeep(ask) {
    const now = Date.now(),
      work = this.requestWork(),
      its = groupOf(placeIn(ask, work, now));
    return this.log.asks.filter((one) => one.at > ask.at && groupOf(placeIn(one, work, now)) === its).length > DEEP;
  }
  // Put the request a third down the page. Never borrow a previous request's measurement.
  placeOf({ number }, column) {
    const { rings } = this;
    if (!rings.at) return null;
    const { height, top: bar } = rings.at,
      down = (tall = 0) =>
        Math.max(Math.max(bar, HEAD_TALL) + MELTS + 4, Math.min(Math.round(height / 3), height - tall - 4));
    if (this.viewAs() === BOARD) {
      const top = this.requestsTop(),
        card = this.board.place(`${REQUESTS}-${column}`, String(number));
      if (top === null || card === null) return null;
      return {
        top: Math.max(0, top + card.top - down(card.height)),
        inner: card.inner,
        room: card.room,
      };
    }
    return rings.aimAt === null || (rings.aimFor != null && rings.aimFor !== number)
      ? null
      : { top: Math.max(0, rings.aimAt - down(rings.aimHeight)) };
  }

  // Notes that the page is on screen, and since when: nothing asks for it while it isn't, and it can be drawn meanwhile.
  look(now = Date.now()) {
    if (now - this.ticked > AWAKE_MS) {
      this.awake = now;
      this.held.drop();
      this.heldRows.drop();
      this.board.leave();
      this.cards.reset();
      if (this.lent?.at < this.ticked) this.lent = null;
    } // The pointer left while it was away.
    this.ticked = now;
  }
  // What needed you before Herdr started can have been settled since, and only shared state still has that. So none of it is drawn while the
  // sidebar is still to look, and its room is held meanwhile (home-skeleton.js), so nothing moves as it comes. One that's hidden may never.
  said(key, now = Date.now()) {
    const waits = key === NEEDS && (sidebarOpen() || now - this.made < AWAKE_MS);
    return waits ? (told(NEEDS) ?? null) : homeData(key);
  }
  // What the sidebar shared, or { stale } when it plainly stopped. Just back on screen, the last of it stays up until the
  // sidebar has had its moment to say it again, which for an open one as Herdr starts lasts until the skeleton gives up. One that never said
  // what needs you has had it.
  fresh(key, now = Date.now()) {
    const it = this.said(key, now),
      { over, hasNeeds } = this.skeleton,
      isBack = now - this.awake < AWAKE_MS && (it || key !== NEEDS || !(over || hasNeeds));
    return (it && now - it.at < STALE_MS) || isBack || (!over && sidebarOpen())
      ? it
      : { stale: true, neverReported: !it, items: [], agents: [], loose: [], reviews: [] };
  }
  // What the line under an all clear can be about (shared/day-facts.js), or null while a page that just came up reads the rest
  // of it. Only here is anything read, so `reads` is false on the other pages, which go by what there is.
  facts(reads, now = Date.now()) {
    const commits = this.data.counted(now),
      work = homeData(WORK),
      agents = work && now - work.at < SAID_MS ? work.agents : null;
    if (!this.log.ready || (reads && !(commits && agents) && now - this.awake < AWAKE_MS)) return null;
    // Of the project that's shown, as every count on the page is.
    const name = only(),
      { entries, decisions, asks } = logHere(this.log);
    const key = `${name} ${namesKey()}`; // A project can go to another lane too.
    if (commits && (this.counts?.from !== commits.days || this.counts.key !== key))
      this.counts = { from: commits.days, key, days: daysOf({ commits }) };
    return (this.dayFacts ??= dayFacts())(
      {
        commits: commits && { ...commits, days: this.counts.days },
        agents: agents && here(agents, projectOf),
        elsewhere: Boolean(name),
        ...{ entries, decisions, asks, windows: this.data.windows(now) },
      },
      now,
    );
  }
  // Whether the sidebar has said what needs you, or is hidden and can't. An open one may only be slow, so that waits until the skeleton gives up.
  knowsNeeds() {
    return Boolean(this.said(NEEDS)) || (!sidebarOpen() && Boolean(this.fresh(NEEDS)));
  }
  isStale() {
    return [NEEDS, WORK].some((key) => this.fresh(key)?.stale);
  }

  // List and Timeline share a section but need their own drawings, or the first frame measures the other one's height.
  viewId(id) {
    if (id === asked.name && this.requestLayout === TIMELINE) return TIMELINE + this.requestView;
    return id === asked.name || id === board.name ? id + this.requestView : id;
  }
  // `id` is its view's name. One out of the activity log has a skeleton over it until that's read.
  part(t, view, part, cx, id = part.name) {
    if (part === agents && !this.firstLand.done) {
      const all = view.workKnown ? this.drawn(t, view, part, cx, id) : null;
      this.had.set(id, { any: Boolean(all), knew: Boolean(all) });
      return this.firstLand.draw(() => {
        const { tall, el } = bareLand(t, view, view.at.main, this.skeleton.kept.land);
        return { tall: ROW + 8 + tall, el: section("land", heading(t, "land", "Agents"), el) };
      }, all);
    }
    if (part === today && !view.at.two && !view.log.ready) return null;
    if (part === dayLine && view.at.two) return null; // Or a draw that ran out of time leaves a box for it.
    // A different project's drawing can't stand in for this one. The empty request heading is drawn
    // directly on the page, so there's no view to keep on the following frames either.
    if (!this.round.has(id, view.motion)) {
      const key = this.viewId(id),
        requests = (part === asked || part === board) && view.log.ready,
        fresh = view.switched || this.views.isOld(key) || (requests && !this.views.draws.has(key));
      if (!fresh || this.round.skips === id) return this.asItWas(t, view, part, id);
    }
    const el = partOf("tc-docs", `Home's ${id}`, () => this.drawn(t, view, part, cx, id));
    this.had.set(id, {
      any: Boolean(el),
      knew: !isLate(part.name) || this.skeleton.knows(part.name, view.log.ready),
    });
    return this.lateIn(t, view, part, el);
  }
  // One this draw has no time for. One never drawn has only the room it had the last time Herdr ran.
  asItWas(t, view, part, id) {
    const { any = true, knew = true } = this.had.get(id) ?? {};
    // It had nothing while what it's made of was read, which can be there by now. Its bars stay until its turn comes.
    const waits = () => this.skeleton.part(t, part.name, null, { ready: view.log.ready, holds: true });
    if (!any && !knew) return waits();
    if (!any) return this.lateIn(t, view, part, null);
    const el = this.views.still(this.viewId(id));
    if (el) return this.lateIn(t, view, part, el);
    if (isLate(part.name)) return waits() ?? div();
    const px = this.skeleton.tall(part.name);
    return px ? div().h(px).flex_none() : div(); // It still counts, as which columns there are goes by what has something.
  }
  lateIn(t, view, part, el) {
    if (!isLate(part.name)) return el;
    if (part === board && view.askedAs.shown === OTHER) return el; // It doesn't come out of the log.
    // What needs you draws an empty headline until it knows, which would read as an answer.
    const { hasNeeds, over } = this.skeleton,
      knows = part !== needs || hasNeeds || over;
    return this.skeleton.part(t, part.name, knows ? el : null, {
      ready: view.log.ready,
      whole: () =>
        part === needs
          ? !view.allNeeds
          : part === asked
            ? !view.list.open.size
            : part !== board || !view.list.open.size,
    });
  }
  drawn(t, view, part, cx, id) {
    if (isList(part)) return this.listed(t, view, part, id);
    // The same empty state in all three views, without asking an empty board to lay out columns.
    if ((part === asked || part === board) && view.log.ready) {
      const empty = hasAsked(view) ? null : view.log.asks.length ? `No other requests${inOnly()}` : noRequests(),
        words = view.rest.keep("empty-asked", empty, `${view.scope}/${view.askedAs.shown}`) ?? empty;
      if (words) {
        this.board.lies = null; // No column headings left for rings to turn on.
        this.rings.parts.delete(asked.name);
        return section("asked", askedHeading(t, view, {}), div().text_color(t.dim).child(words));
      }
    }
    if (part === asked || part === board) this.views.prepare(this.viewId(id));
    const own = OWN.get(part);
    if (!own)
      return APART.get(part)(view)
        ? this.views.row(t, this.viewId(id), (t) => this.apart(onLane(t), view, part, cx), {
            news: newsOf(part, view, this.minute),
          })
        : null;
    const look = [
      view.at.side,
      dayOf(Date.now()),
      new Date().getHours(),
      changeKey(`home-${part.name}`),
      own.from(view),
      isMany() && namesKey(),
      only(),
    ].join(" ");
    if (this.parts.get(id)?.look !== look) this.parts.set(id, { look, any: own.any(view) });
    return this.parts.get(id).any
      ? this.views.row(t, id, (t) => part(onLane(t), this.within(t, view), cx), { look })
      : null;
  }

  listed(t, view, part, id) {
    const draw = part(view);
    return draw && this.views.row(t, id, (t) => draw(onLane(t), this.within(t, view)));
  }

  // One of APART, in the page until its own view is made and in that from then on, with what moves in it kept there.
  apart(t, view, part, cx) {
    if ((part === asked || part === board) && !view.currentRequests()) return div();
    const { motion } = t;
    if (motion === view.motion) return part(t, view, cx);
    if (part === needs) {
      this.needsMotion = motion;
      forgetNeeds(view.motion); // From before it had a view.
    }
    this.looks.cx = this.cx;
    const its = this.within(t, view);
    if (part !== agents) return part(t, its, motion.cx);
    // The page's copy of them is from its own last draw.
    const work = homeData(WORK);
    this.saysDrawn = saysNow(work);
    const saying = sayingNow(work),
      crew = Object.entries(view.crew).map(([name, them]) => [name, Array.isArray(them) ? them.map(saying) : them]);
    // Held or not is as it is now, since the page isn't drawn as the pointer comes onto it.
    return part(t, { ...its, crew: { ...Object.fromEntries(crew), spoke: this.heldRows.asks?.spoke } }, motion.cx);
  }
  // The page's `view` for what `t` draws, whose presses go through `onPage` where that has a view of its own.
  within({ motion }, view) {
    if (motion === view.motion) return view;
    const { clicks } = view,
      onPage = (press, how) =>
        this.onPage((cx) => {
          if (motion.own) this.views.pressed.add(motion.own.id); // What it changed is most likely there.
          press(cx);
        }, how),
      action = (its) => its && { ...its, press: () => onPage((cx) => its.press(cx)) };
    return {
      ...view,
      motion,
      onPage,
      toggleProjects: () => onPage(view.toggleProjects),
      show: (id) => onPage((cx) => view.show(id, cx)),
      follow: (link) => onPage((cx) => view.follow(link, cx)),
      menu: (rows, e) => onPage((cx) => view.menu(rows, e, cx)),
      actionOn: (path) => action(view.actionOn(path)),
      // What a click says goes from the row clicked before, which can be in another section.
      clicks: {
        says: (id) => clicks.says(id),
        press: (row, _cx, goTo) => onPage((cx) => clicks.press(row, cx, goTo)),
        go: (row, _cx, goTo) => onPage((cx) => clicks.go(row, cx, goTo)),
      },
    };
  }
  forgetLeaving(motion) {
    forgetNeeds(motion);
    if (this.needsMotion) forgetNeeds(this.needsMotion);
  }

  // The page already measures everything above the requests for its rings.
  requestsTop() {
    const { at, tall } = this.rings;
    if (!at) return null;
    let y = at.top;
    for (const part of at.parts) {
      if (part === asked.name) return y;
      if (!tall.has(part)) break;
      y += tall.get(part) + at.gap;
    }
    return null;
  }
  // What puts the smaller sections where this width has them: beside the rest, in two columns under it, or in one. In another place they fade
  // in there. The page draws a moment before its sections know their new width, and they'd be drawn over each other until then. A page that opens
  // has them there, and so has one with less motion.
  comes(t, at) {
    const now = at.two ? "beside" : at.abreast ? "abreast" : "under",
      { draws } = t.motion;
    if (!(this.cameIn >= draws - 1)) this.opened = draws;
    this.cameIn = draws;
    const put = ["beside", "abreast", "under"]
      .map((one) => [one, t.motion.aside(`home-${one}`, one === now, this.opened)])
      .find(([one]) => one === now)[1];
    return isStill() ? (el) => el : put;
  }
  home(t, view, cx, anchor) {
    const { at } = view,
      comes = this.comes(t, at),
      isBoard = view.askedAs.shown === BOARD || view.askedAs.shown === OTHER,
      drawn = [],
      draw = (sections) =>
        sections
          .map((part) => {
            const el = this.part(t, view, part === asked && isBoard ? board : part, cx);
            if (!el || !MEASURED.has(part)) return el;
            drawn.push(part);
            const over = this.rings.over(t, part.name, el, this.skeleton.lifts(part.name));
            return part === asked && this.requestRoom
              ? v_flex().id("requests-room").flex_none().min_h(this.requestRoom.high).child(over)
              : over;
          })
          .filter(Boolean);
    const column = (parts, width, id = "home-main") =>
      v_flex()
        .id(id)
        .w(width)
        .flex_none()
        .gap(at.short ? SECTION_SHORT : SECTION)
        .children(parts);
    // A shorter first draw would clamp either scroll. Bring a saved position back all at once.
    if (this.headFirst) {
      this.headFirst = false;
      if (
        SECTIONS.main[0] === needs &&
        !anchor &&
        !this.scrolls.get(HOME).offset().y &&
        !this.summaryScroll.offset().y
      ) {
        cx.timer.after(0, (cx) => cx.notify());
        return { main: column(draw([needs]), at.main) };
      }
    }
    const main = draw(SECTIONS.main);
    // A session can add or remove a whole section above the reader. Lay that part out from its bottom
    // while it's off screen. Its new height and the corresponding scroll take effect together.
    const index = drawn.includes(agents) ? drawn.indexOf(agents) : drawn.indexOf(asked);
    if (index > 0) {
      const was = this.beforeRequests,
        same = was && was.width === at.main && was.scope === view.scope && was.first === drawn[index],
        high = same && was.height,
        hold = high && view.shift && !this.list.aim && this.scrolls.get(HOME).offset().y >= view.top + high,
        above = column(main.splice(0, index), at.main, "above-requests").on_size_change(({ height }) => {
          if (!view.currentRequests()) return;
          const tall = height / (settings().zoom ?? 1),
            last = this.beforeRequests?.height ?? high;
          this.beforeRequests = { width: at.main, scope: view.scope, first: drawn[index], height: tall };
          if (hold && tall !== last) view.shift(tall - last);
        });
      main.unshift(hold ? v_flex().flex_none().justify_end().h(high).child(above) : above);
    }
    // As a board it says where they are by its columns, and not line by line.
    if (isBoard) {
      this.rings.parts.delete(asked.name);
      this.rings.spots.set(asked.name, (down) => ringSpots(this.board, down));
    } else this.rings.spots.delete(asked.name);
    this.rings.at = {
      top: view.top,
      gap: at.short ? SECTION_SHORT : SECTION,
      height: view.height,
      from: () => this.scrolls.get(HOME).offset().y,
      parts: drawn.map(({ name }) => name),
    };
    const all = draw(SECTIONS.side),
      half = at.abreast ? Math.ceil(all.length / 2) : all.length,
      sides = [all.slice(0, half), all.slice(half)].filter((parts) => parts.length);
    // With one alone it takes both, so no half stands empty beside cut words.
    if (at.abreast && all.length === 1) {
      return {
        main: column(
          [
            ...main,
            ...SECTIONS.side
              .map((part) => this.part(t, { ...view, at: { ...at, side: at.main } }, part, cx, wideName(part)))
              .filter(Boolean),
          ],
          at.main,
        ),
      };
    }
    const side = sides.map((parts, i) => comes(column(parts, at.side, `home-side-${i}`)));
    if (at.two) {
      // Split the gap so hovers can extend past the words and no wheel event reaches both columns.
      const halfGap = at.gap / 2,
        split = at.left + at.main + halfGap;
      return {
        main: column(main, at.main),
        split,
        summary: this.rest
          .on(div().id("home-summary"))
          .absolute()
          .top(0)
          .bottom(0)
          .left(split)
          .right(0)
          .overflow_y_scroll()
          .track_scroll(this.summaryScroll)
          .children(down(this.summaryScroll))
          .child(
            div()
              .pl(halfGap)
              .pt(view.top + 4)
              .pb(64)
              .children(side),
          ),
      };
    }
    return {
      main: column([...main, ...(side.length ? [h_flex().items_start().gap(at.gap).children(side)] : [])], at.main),
    };
  }

  // Only local workers are in the table. Leave their count out until the sidebar has answered.
  agents(t, view, cx) {
    const { at, work, crew } = view,
      room = at.two ? at.main + at.gap + at.side : at.main,
      any = crew.all.length > 0,
      under = {
        ...view,
        at: { ...at, main: room },
        usual: usualIn(this, AGENTS, crew.all.map(agentProject)),
      };
    const waiting = this.workWait;
    const stands = !work
      ? ""
      : work.stale
        ? HIDDEN
        : agentsLine(view.running, true) ||
          (view.hq || view.inCloud.length || !view.needs || view.needs.stale
            ? ""
            : `No agents are running${inOnly()}.${only() ? "" : " Each one you start shows here."}`);
    // One that waits on you is never out of sight without a word, whichever lane is shown.
    const stuck = view.team.filter(({ state }) => state === "blocked"),
      away = elsewhere(stuck, agentProject);
    const head = (t) => {
      const mine = this.within(t, view); // Its presses draw the page, where its own `cx` would draw the heading alone.
      const both =
          textPx("Agents", at.headline) +
          distance.groups +
          (any ? byProjectPx() : textPx(START, TEXT) + 2 * buttonSide.words),
        fits = both + distance.groups + textPx(stands, LEAD) <= room,
        beside = this.rest.keep("agents-beside", fits, room),
        line =
          stands &&
          div()
            .id("agents-stand")
            .min_w(0)
            .when(beside, (e) => e.truncate())
            .text_size(LEAD)
            .text_color(t.muted)
            .child(pretty(stands));
      const name = div()
          .flex_none()
          .text_size(at.headline)
          .line_height(headlineLine)
          .map(textStyle.title)
          .text_color(t.foreground)
          .child("Agents"),
        pick = h_flex()
          .items_center()
          .flex_none()
          .child(any ? projectButton(t, mine).mr(-PROJECT_PAD) : startButton(t)),
        says = line ? [line] : [],
        across = () => h_flex().gap(distance.groups).items_center().justify_between();
      // Where the three don't fit on one line the words go under the other two, as wide as the page, and in a pane too narrow for those the switch is last.
      return beside
        ? across()
            .child(
              h_flex()
                .items_baseline()
                .gap(distance.groups)
                .min_w(0)
                .child(name)
                .children(says.map((el) => onHeadline(el, at.headline))),
            )
            .child(pick)
        : both <= room
          ? v_flex().gap(distance.near).child(across().child(name).child(pick)).children(says)
          : v_flex()
              .gap(distance.blocks)
              .items_start()
              .child(v_flex().gap(distance.near).min_w(0).child(name).children(says))
              .child(
                pick
                  .flex_wrap()
                  .max_w(room)
                  .ml(any ? -PROJECT_PAD : -START_PAD),
              );
    };
    const draw = (part) => {
      const el = this.part(t, under, part, cx);
      // The agents have their rings turned over them, by the box that's as wide as they are.
      return el && part === table ? this.turns.over(t, part.name, el) : el;
    };
    const apart = at.short ? distance.blocks : distance.groups,
      named = [hqRow, table, background, cloudRows, finished],
      // What's over the agents is measured as one, which says where they start.
      [hq, drawn, ...rest] = named.map(draw),
      below = [...rest, this.part(t, under, loose, cx, ON_AGENTS)].filter(Boolean),
      // The heading has a view of its own: its switch fades under the pointer, and beside a ring that turns, that has Herdr lay out the whole page.
      top = [
        this.views.part(t, "agents-head", head, div().w_full().flex_none()),
        ...(away
          ? [
              h_flex().child(
                hung(
                  awayButton(
                    t,
                    "agents-elsewhere",
                    `${away} ${here(stuck, agentProject).length === stuck.length - 1 ? "needs" : "need"} you`,
                  ),
                ),
              ),
            ]
          : []),
      ];
    this.turns.at = {
      top: view.top,
      gap: 0,
      height: view.height,
      from: () => this.scrolls.get(AGENTS).offset().y,
      parts: ["agents-over", table.name],
    };
    const column = (...children) => v_flex().w(room).flex_none().children(children.filter(Boolean)),
      // While the bars are up they stand for HQ's row too.
      waits = Boolean(waiting.wait && !waiting.wait.over),
      over = column(v_flex().gap(apart).pb(apart).children(top), !waits && hq && v_flex().pb(apart).child(hq)),
      lower = column(waits && hq, drawn, ...below).gap(distance.sections);
    return v_flex()
      .w(room)
      .flex_none()
      .child(this.turns.over(t, "agents-over", over))
      .child(
        waiting.wait
          ? waiting.wait
              .around("work-loading", lower, () => rowBars(t, { pad: 0, rows: 3, tall: 2 * LINE_HIGH }))
              .when(!waiting.wait.over, (rows) => rows.h(6 * LINE_HIGH))
          : lower,
      );
  }

  // The wheel moves the page after its handler runs. The tick catches a drag of the bar too.
  followFold(cx) {
    const room = this.requestRoom;
    if (room && (this.scrolls.get(HOME).offset().y !== room.y || this.roomFilled(room))) cx.notify();
    const fold = this.fold;
    if (!fold) return;
    const scroll = this.scrolls.get(HOME);
    if (scroll.offset().y !== fold.y || this.filled(fold, scroll, fold.y)) cx.notify();
  }
  // Measure the rows inside the minimum, so growing back to exactly that height releases it too.
  filled(fold, scroll, y) {
    return !this.list.hand.shuts.size && fold.natural >= y + scroll.viewport_size().height;
  }
  roomFilled(room) {
    const natural = this.rings.tall.get(asked.name);
    // The first draw still has the previous view's measurement.
    if (natural !== room.was) room.was = null;
    return room.was === null && natural >= room.high;
  }

  // `id` is which of the two, and `page` what the whole page has: { width, height, top, motion, docs, show(id), actionOn(path), follow(link) }, where `top` is
  // how far under the bar a page starts and `docs` every doc, or null until they've been read, `cheer()` the line under an all clear, `dayLine` what the doc called Today is headed with, and `looking` whether the page is on screen in the window in front.
  draw(t, id, page, cx) {
    const { aim } = this.list;
    if (id === HOME && aim && !aim.seen && (!aim.visible || aim.visible())) {
      aim.seen = true;
      this.rings.soon(cx);
    }
    return this.views.drawing(cx, () => this.round.draw(cx, () => this.whole(t, id, page, cx)), {
      // Only switches that change the whole page need all its parts to draw together.
      as: [
        id,
        page.width,
        page.height,
        settings().zoom,
        id === AGENTS && this.byProject, // On Home only the agents section changes. Its own news covers that.
        only(),
      ].join(" "),
      together: (id === HOME ? this.rings : this.turns).changed().map((part) => this.viewId(part)),
    });
  }
  whole(
    t,
    id,
    {
      width,
      height,
      top,
      motion,
      docs,
      show,
      actionOn,
      follow,
      menu,
      cheer,
      dayLine = null,
      looking = false,
      anchor = null,
    },
    cx,
  ) {
    const lap = laps("tc-docs");
    if (window()?.visible) this.look();
    this.staleDrawn = this.isStale();
    this.minute = Math.floor(Date.now() / 60_000);
    const { goesOn } = this.round; // Then what the parts before it asked for still counts.
    if (!goesOn) this.rest.waits = false;
    const other = this.other.source(),
      shown = this.viewAs(),
      lies = layoutOf(width, height),
      at = id === HOME && !SECTIONS.side.length ? alone(lies) : lies,
      now = Date.now(),
      { data } = this,
      scroll = this.scrolls.get(id);
    this.skeleton.lies(at);
    motion.back = Math.max(motion.back, this.awake); // A step that changed while the page was away isn't walked to.
    if (!goesOn) {
      // For this draw only.
      this.looks.want([]);
      this.pictures.want([]);
    }
    this.looks.cx = cx;
    lap("getting ready");
    const work = this.fresh(WORK, now),
      held = this.heldRows.asks,
      kept = work && !work.stale && held?.agents ? held : null,
      crew = crewOf(work, kept, kept ? kept.needs : this.fresh(NEEDS, now)?.items),
      ours = (agents) => here(agents, homeOf),
      reviews = here(kept?.reviews ?? work?.reviews ?? [], workIn),
      unowned = kept?.loose ?? work?.loose ?? [],
      log = logHere(this.log),
      needs = this.fresh(NEEDS, now),
      jobs = kept?.alone ?? needs?.alone ?? [],
      cloud = (kept ?? work)?.cloud ?? [];
    if (id === HOME) this.firstLand.look(Boolean(work), cx);
    lap("who works and what needs you");
    const uncard = withoutCards(log.asks, withCloud(needs, work), this.list.jumped),
      today = dayStart(now),
      // Only the default views roll over. Keep today's updates, news and anything still open, including a search result.
      requests =
        shown === TIMELINE
          ? log.asks
          : uncard.requests.filter(
              (ask) =>
                ask.at >= today ||
                ASK_OPEN.includes(ask.stands) ||
                this.list.open.has(ask.number) ||
                this.looked.keeps(ask),
            ),
      told = {
        ...uncard,
        requests,
        hasHistory: requests.length < uncard.requests.length,
        further: uncard.requests.filter(
          (ask) => asksYou(ask) && !isPutAway(ask) && !this.list.settled.settling(ask.number),
        ),
      };
    this.requests = told.requests; // As they are now, whatever is held under the pointer.
    const scope = only() ?? "",
      switched = this.cardsOf !== null && this.cardsOf !== scope;
    // Late pointer events, including leaving Undo, belong to the previous project or layout.
    if (switched || (this.requestLayout !== null && this.requestLayout !== shown)) this.held = new HeldList();
    this.requestLayout = shown;
    if (switched) {
      // A reused view would show its previous drawing (including any note) until its turn to redraw.
      this.requestView = ` ${idOf(this.held)}`;
      if (shown === BOARD) this.board.leave();
      // An empty project has no request section to retire the old editor and its Enter action.
      this.list.sends.clear();
      this.notes.look([], cx);
    }
    lap("your requests");
    const heldRequests = this.held;
    const view = {
      at,
      motion,
      looks: this.looks,
      pictures: this.pictures,
      height,
      top,
      rings: id === HOME ? this.rings : null,
      turns: id === AGENTS ? this.turns : null,
      animals: this.animals,
      ...told,
      work,
      // Those of what's shown, for the line that counts them.
      running: work && {
        ...work,
        agents: ours(crew.all),
        alone: here(jobs, ({ project }) => project),
      },
      reviews,
      githubNotice: (kept ?? work)?.githubNotice,
      signOut: (kept ?? work)?.signOut,
      toReview: reviews.length,
      reviewsIn: (kept?.reviews ?? work?.reviews ?? []).map(workIn), // Of all of them, for what's said of the lanes that aren't shown.
      crew: {
        all: id === AGENTS ? ours(crew.all).map(onAgents) : ours(crew.all),
        was: id === AGENTS ? ours(crew.was).map(onAgents) : ours(crew.was),
        at: kept ? this.holdFrom : now, // When they were like that.
        busy: ours(crew.busy),
        line: ours(crew.line),
        lineWas: ours(crew.lineWas),
        asked: crew.asked,
        spoke: kept?.spoke,
      },
      inCloud: ours(cloud.map((row) => ({ row }))).map(({ row }) => row),
      cloud,
      jobs,
      terminalNames: id === AGENTS ? (held?.activity?.terminalNames ?? liveNames()) : null,
      team: crew.all,
      stands: this.stands,
      isHeld: Boolean(kept),
      scope,
      switched,
      byProject: this.byProject,
      toggleProjects: (cx) => {
        this.byProject = !this.byProject;
        this.cards.reset();
        cx.notify();
      },
      hq: held ? held.hq : terminals().find(isHq),
      ended: id === AGENTS ? ended(held?.activity ?? this.log, held?.activity?.now ?? now) : null,
      fold: this.finishedFold,
      drawsAgents: SECTIONS.main.includes(agents),
      ours,
      loose: here(unowned, workIn),
      log,
      docs,
      commits: data.commits,
      cx: this.cx,
      cards: this.cards,
      clicks: this.clicks,
      day: () => this.day,
      point: (day, cx) => {
        this.day = day;
        cx.notify();
      },
      show,
      actionOn,
      follow,
      menu,
      cheer,
      dayLine,
      looked: this.looked,
      lists: (...its) => this.skeleton.lists(...its),
      keepsLand: (land) => this.skeleton.keepLand(land),
      workKnown: Boolean(work),
      firstLand: this.firstLand.done ? null : { steps: this.firstLand.steps, crew: this.firstLand.crew },
      dates: this.dates,
      held: heldRequests,
      undoOwner: idOf(heldRequests), // The hover can outlive the view. Keep only its number, not its rows.
      // An old section can draw or hear a press before the page has drawn the new project.
      currentRequests: () => heldRequests === this.held && scope === (only() ?? "") && shown === this.viewAs(),
      board: this.board,
      reach: {
        can: this.canReach,
        from: this.knownFrom,
        on: (cx) => this.reachBack(cx),
      },
      askedAs: {
        shown,
        other,
        retry: (cx) => this.other.runDue(cx, Date.now(), true),
        choices: choicesWith(other),
        pick: (id, cx) => {
          // Keep the space in sight, including under a shorter view.
          const heading = this.requestsTop(),
            { y } = scroll.offset(),
            bottom = y + scroll.viewport_size().height;
          if (id !== shown && heading !== null && heading >= y && heading < bottom) {
            const was = this.rings.tall.get(asked.name) ?? 0,
              high = Math.max(this.requestRoom?.high ?? 0, was);
            this.requestRoom = { y, width, height, was, high: Math.min(high, bottom - heading) };
          }
          this.showAs(id, cx);
        },
      },
      // How far the page is past the start of the board.
      down: () => scroll.offset().y - (this.requestsTop() ?? top),
      past: (part) => this.rings.past(part),
      shift:
        !anchor &&
        !this.fold &&
        ((delta) => {
          if (this.list.aim) return;
          // Another draw can use the new height before a row's message reaches the page.
          const at = standsAt(scroll);
          if (!at || !view.currentRequests()) return;
          const [place, room, all] = at;
          if (place.y > 0 && Number.isFinite(delta))
            staysAt(scroll, { ...place, y: Math.max(0, place.y + delta) }, room, all);
          this.onPage((cx) => {
            const row = this.views.views.get(this.viewId(asked.name));
            if (row) cx.notify(row.entity);
          });
        }),
      rest: this.rest,
      asks: this.asks,
      typing: this.typing,
      notes: this.notes,
      list: this.list,
      keepHeading: (asks, tall = Infinity) => {
        const { y } = scroll.offset(),
          below = scroll.content_size().height - scroll.viewport_size().height - y;
        // Another group on its way shut can still take up what looks like room below this one.
        if (!y || (!this.fold && !this.list.hand.shuts.size && below >= tall)) return;
        this.fold = { asks, y, width, height, scope: view.scope, natural: 0 };
        this.cx.notify();
      },
      allNeeds: this.allNeeds,
      showAll: (on) => {
        this.allNeeds = on;
        this.forgetLeaving(motion);
        this.onPage(() => {});
      },
    };
    lap("what its sections go by");
    if (id !== HOME && (!work || this.workWait.wait)) this.workWait.look(!work, cx);
    const said = headlineOf(view.needs);
    // Folding cards and picks only makes sense where they were seen.
    // Another lane or project has only its own at once: the pointer would hold the last one's rows there.
    if (id !== HOME || !view.needs || view.needs.stale || this.cardsOf !== view.scope) this.forgetLeaving(motion);
    this.cardsOf = view.scope;
    // In the room over the headline, which a short page doesn't have. A view of its own, since what turns there would redraw the page.
    const marching = id === HOME && top >= HIGH ? this.parade.look(this.log, cx, this.atTop(looking), now) : null;
    this.parade.across(marching, width, cx);
    lap("the animals over it");
    // A collapse can shorten the page past its current scroll position. Keep only the screen already
    // in sight, taking back each pixel as it scrolls away, so there's no extra page to scroll to.
    const room = this.requestRoom;
    if (room) {
      const { y } = scroll.offset();
      room.high -= room.y - y;
      if (y !== room.y) room.was = null;
      if (
        anchor ||
        switched ||
        room.width !== width ||
        room.height !== height ||
        y > room.y ||
        room.high <= 0 ||
        this.roomFilled(room)
      )
        this.requestRoom = null;
      else room.y = y;
    }
    const fold = this.fold;
    if (fold) {
      const { y } = scroll.offset(),
        same =
          id === HOME && shown === LIST && fold.width === width && fold.height === height && fold.scope === view.scope;
      if (
        !same ||
        anchor ||
        !y ||
        y > fold.y ||
        this.filled(fold, scroll, y) ||
        !areSame(fold.asks, view.held.asks ?? requests)
      )
        this.fold = null;
      else fold.y = y;
    }
    const slim = id === HOME ? topWords(view.needs, at.main) : null;
    if (id === HOME) this.headlineEnds = top + Math.ceil(at.headline * headlineLine);
    const { main, summary, split } = id === HOME ? this.home(t, view, cx, anchor) : { main: this.agents(t, view, cx) };
    const el = div()
      .relative()
      .size_full()
      .text_size(TEXT)
      .line_height(LINE_TALL)
      .text_color(t.foreground)
      .children(
        id === HOME
          ? [
              homeSky(t, {
                width,
                split,
                words: [
                  [at.left, at.left + at.main],
                  ...(split ? [[split + at.gap / 2, split + at.gap / 2 + at.side]] : []),
                ],
                foot: () => this.rings.foot(),
                isLined: () => Boolean(slim) && this.isPast(),
                now,
              }),
            ]
          : [],
      )
      .child(
        this.rest
          .on(div().id(`page-${id}`))
          .map((e) => (summary ? e.w(split).h_full() : e.size_full()))
          .overflow_y_scroll()
          .track_scroll(scroll)
          .on_mouse_down("left", () => this.releaseRequest())
          .on_scroll_wheel((_e, cx) => {
            if (id === AGENTS) return this.turns.soon(cx);
            if (id !== HOME) return;
            this.releaseRequest();
            if (this.fold || this.requestRoom) cx.timer.after(NEXT, (cx) => this.followFold(cx));
            this.rings.soon(cx);
            this.board.turned(cx);
          })
          // A new engine has only the skeleton at first. Scrolling it would clamp the saved position to its end.
          .children(
            id === HOME &&
              !anchor &&
              !this.log.failed &&
              (!this.log.ready || this.skeleton.wait.bars !== null || this.skeleton.needsWait.bars !== null)
              ? []
              : down(scroll, anchor && scrollAnchor(anchor)),
          )
          .child(
            div()
              .id("page-content")
              .relative()
              .w_full()
              .flex_none()
              .when(Boolean(this.fold), (e) => e.min_h(this.fold.y + scroll.viewport_size().height))
              .children(
                marching
                  ? [
                      this.views.part(
                        t,
                        "parade",
                        (t) => parade(t, marching, { width, left: at.left }),
                        div()
                          .absolute()
                          .top(top - HIGH - 2)
                          .left(0)
                          .right(0)
                          .h(HIGH)
                          .overflow_hidden(),
                      ),
                    ]
                  : [],
              )
              .child(
                div()
                  .id("page-rows")
                  .when(Boolean(this.fold), (e) =>
                    e.on_size_change((size, cx) => {
                      if (this.fold !== fold) return;
                      fold.natural = size.height / (settings().zoom ?? 1);
                      this.followFold(cx);
                    }),
                  )
                  .pl(at.left)
                  .pt(top)
                  .pb(64)
                  .on_mouse_move((_e, cx) => this.holdRows(cx, id))
                  .on_hover((over, cx) => (over ? this.holdRows(cx, id) : this.freeRows(cx, id)))
                  .child(main),
              ),
          ),
      )
      .children(summary ? [summary] : [])
      .children(
        slim
          ? [
              this.views.part(
                t,
                TOP_LINE,
                (t) =>
                  this.isPast()
                    ? topLine(t, slim, {
                        left: at.left,
                        width: split ?? width,
                        up: () => {
                          goesFree(scroll);
                          scroll.scroll_to_item(0);
                        },
                      })
                    : div(),
                div().absolute().top(0).left(0),
                { look: JSON.stringify([slim, at.left, split ?? width, this.isPast()]) },
              ),
            ]
          : [],
      )
      .child(
        div()
          .absolute()
          .top(0)
          .bottom(0)
          .left(0)
          .map((el) => (split ? el.w(split) : el.right(0)))
          .child(dragBar(`page-${id}`, scroll)),
      )
      .children(
        split
          ? [div().absolute().top(0).bottom(0).left(split).right(0).child(dragBar("home-summary", this.summaryScroll))]
          : [],
      )
      .child(
        this.views.part(
          t,
          `bar-${id}`,
          (t) => {
            const main = scrollBar(t, `page-${id}`, scroll, { drags: false });
            if (!split) return div().size_full().children(main);
            return div()
              .size_full()
              .child(div().absolute().top(0).bottom(0).left(0).w(split).children(main))
              .child(
                div()
                  .absolute()
                  .top(0)
                  .bottom(0)
                  .left(split)
                  .right(0)
                  .children(scrollBar(t, "home-summary", this.summaryScroll, { drags: false })),
              );
          },
          div().absolute().inset_0(),
          // Each thumb follows its handle every frame. Only moving the columns changes the view around it.
          { look: String(split) },
        ),
      );
    lap("its sections");
    return el;
  }
}
