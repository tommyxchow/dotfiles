// The sidebar's Inbox, under the page buttons: the questions waiting on the person, each answered in
// place, by a choice or in your own words (own-words.js), and the docs that need them otherwise. It's always there, and says when nothing needs you.
// Under that is Decided, right under what waits: what was decided for you and can still be changed, and then the last few questions you
// answered. It starts closed. Then, while nothing
// waits, up to two docs worth a read (reads-row.js).
// HQ isn't needed: with none running the questions are those in the docs live sessions wrote, and
// older docs are left to the Docs page.

import { div, svg } from "gpui-kit";
import { Waits, rowBars } from "./shared/waits.js";
import { h_flex, v_flex, Popover, ScrollHandle } from "gpui-base";
import { layout, machines, readTextFile, run, setWindowTitle, settings, window } from "herdr";
import { agents, focused, terminals } from "./shared/one-read.js";
import { onceADraw, oneRead, read as shared, TIMER, write as setShared } from "./shared/one-read.js"; // Herdr copies a value whole at each look.
import { AskPictures } from "./ask-picture.js";
import { heldOn, questionsOn, unreadable } from "./asks.js";
import { Answering, boardKeyOf, briefly, holdsUp, idOf, isAskedOn, wordsFor } from "./answering.js";
import { Confetti } from "./confetti.js";
import { Rings } from "./rings.js";
import { RowViews, onView } from "./shared/row-views.js";
import { SlowFiles } from "./shared/slow-files.js";
import { atMost } from "./shared/at-most.js";
import { canGroup, kidStatus, listedAgents, needingYou } from "./agents.js";
import { OwnWords, keeps, opens } from "./own-words.js";
import { SECTION_ICONS } from "./section-icons.js";
import {
  CARD_PAD,
  DOT_PX,
  FIRST_TOP,
  GAP,
  HEADING_BOTTOM,
  underRows,
  rowsEnd,
  SECTION_END,
  HELD,
  HOLDING,
  INDENT_PX,
  LINE_PX,
  RETRY_MS,
  SIDES_PX,
  TICK_MS,
  SHOW,
  CardRows,
  dayHeading,
  firstFew,
  goTo,
  grown,
  cardAs,
  cardWide,
  grownCard,
  heading,
  hqDir,
  isHq,
  line,
  loading,
  nameOf,
  needsDot,
  railCell,
  sayOf,
  userHome,
  headRoom,
  LINES_GAP,
  ROW_PAD,
  TWO_LINES,
} from "./parts.js";
import { firstIcon, inkFirst, inkLast } from "./shared/ink.js";
import { foldedSays } from "./shared/folded-says.js";
import {
  answeredCard,
  columnOf,
  cutReason,
  docCard,
  givesUp,
  pickWords,
  questionCard,
  reasonOf,
} from "./shared/inbox-cards.js";
import { wordsBox } from "./shared/own-words.js";
import { READS_FOLD, ReadsRow } from "./reads-row.js";
import { foldOf, requestKey, requestRow } from "./request-rows.js";
import { Picks } from "./picks.js";
import { Checks } from "./did.js";
import { OUT_PX, openOut, outArrow, outLast } from "./shared/outward.js";
import { cloudCard, cloudMark, inPlace, programOf } from "./shared/cloud-row.js";
import { Clicks } from "./shared/work-rows.js";
import { TURNS, isPutAway, start } from "./shared/request-do.js";
import { RequestWords } from "./shared/request-words.js";
import { NAME_WIDER, nameWeight, taskWords } from "./shared/names.js";
import { withSign } from "./shared/notice.js";
import { CHANGE, manyRow, opensLine, pickItems, pickRow } from "./shared/pick-rows.js";
import { namedIn, reportedIn } from "./shared/picked.js";
import { SIDEBAR, findNode } from "./shared/sidebar.js";
import { Split, grownRoom, toggleSidebar } from "./sidebar.js";
import { CELL, GLYPH, PEEK_MS, UNDER_INBOX } from "./shared/folded.js";
import { FACE, FACE_CELL, MORE_TALL, askersOf, facesIn, inboxTall } from "./shared/askers.js";
import { slash } from "./shared/doc-paths.js";
import { openList, openTour } from "./shared/open-page.js";
import { CARD_ROOM, HoverCards, ROWS_OVER, ROWS_UNDER } from "./shared/hover-card.js";
import { asksStill, isDealtWith, taskOf, DOC_LIST, DOC_QUESTIONS, NEEDS_DOCS } from "./shared/docs-page.js";
import { agentCard, cardFacts } from "./shared/agent-card.js";
import { LogReader } from "./shared/activity-view.js";
import { NAME_GAP, goingTo, namedLines, namedPx, programAt, tipNaming } from "./shared/session-line.js";
import {
  askIn,
  elsewhere,
  here,
  inProject,
  isHere,
  isMany,
  only,
  projectIn,
  projectOf,
  only as projectShown,
  showOnly,
  usualIn,
} from "./shared/projects.js";
import { Heard, answersOf, isAbout, isSettledBy, uncarded } from "./shared/activity.js";
import {
  DONE,
  NO_CHOICES,
  OWN_ANSWER,
  isAnswered,
  ownAnswers,
  sameChoice,
  isSaidIn,
  sameQuestion,
  useWays,
  wordless,
} from "./shared/answer-text.js";
import { selectable } from "./shared/select.js";
import { onHeading, railChange } from "./shared/changed.js";
import { count, day, duration } from "./shared/format.js";
import { apart, sectionLine } from "./shared/gaps.js";
import {
  HOME_ANSWERS,
  PRESS_LASTS,
  SEND_LASTS,
  STOPPED,
  cardOf,
  homeCards,
  homePicks,
  homePick,
} from "./shared/home-data.js";
import { MARKS } from "./shared/work-states.js";
import { isAway, isByItself, sayAway } from "./shared/tell-outside.js";
import { tell, told, toldKept } from "./shared/tell.js";
import { TOUR_FROM } from "./shared/tour.js";
import { STARTS } from "./shared/start-agent.js";
import { isHeldUp, isLimited, shownStatus } from "./shared/waiting.js";
import { appIcon, harnessIcon } from "./shared/app-icon.js";
import { hasMark } from "./shared/program-mark.js";
import { REASON_LINES, asName, capital, listOf, named, pickSays, shownLetter } from "./shared/decision.js";
import { SMALL_LETTER, letterAt, letterBox, optionRow } from "./shared/choice-letter.js";
import { choiceRows, idBesideIcons } from "./shared/decided-view.js";
import {
  bothPx,
  LATE_MS,
  bothButton,
  bothFailed,
  heldTip,
  isHeld,
  isLate,
  chatAt,
  clearOldSends,
  knownSoon,
  onItsWay,
  waitsIn,
} from "./shared/deliver.js";
import { Settled } from "./shared/asked-settled.js";
import { keepMade } from "./shared/made-for-you.js";
import { isAside, newsIn, sayAtRest, setAside, takeBack } from "./shared/at-rest.js";
import { answersTo, stillAsked } from "./shared/doc-answers.js";
import { commentsOn, countOf, wayOf } from "./shared/doc-comments.js";
import { docShown } from "./shared/doc-tab.js";
import { figures } from "./shared/figures.js";
import {
  bigPicture,
  cardClosed,
  giveKeys,
  goesOnAs,
  hasUnsent,
  showPicture,
  shutPicture,
  wentForPaste,
} from "./shared/ask-picture.js";
import { faced, iconButton, isTwice, lowButton, sendIcon, textButton } from "./shared/buttons.js";
import { pressOf, pressedOn, stands, turnedDown } from "./shared/meant.js";
import { isSameWords } from "./shared/read-words.js";
import { forChat } from "./shared/for-chat.js";
import { menuTall, offersCopy, openMenu } from "./shared/open-menu.js";
import { COPY_PX, copyMark } from "./shared/select.js";
import { sidebarWidth } from "./shared/page-buttons.js";
import { keptPage, pagesIn } from "./shared/pages.js";
import { appsIn } from "./shared/harness.js";
import { called, toldAs } from "./shared/session-name.js";
import { FACT, LEAVE, readFact } from "./shared/leave.js";
import { closeBoxes, nameOfAsked, namesOfAsked } from "./shared/one-box.js";
import { PICKS_WAIT } from "./shared/lessons.js";
import { textPx, twoLines, wordLines } from "./shared/lines.js";
import { ownerOf } from "./shared/owner.js";
import { pastes } from "./shared/paste.js";
import { goalOf } from "./work.js";
import {
  distance,
  TEXT,
  ROW,
  RAIL_W,
  ICON,
  lookOf,
  nested,
  shortCorner,
  typeSize,
  textStyle,
  FADE as GOES_BACK,
  stepsBack,
  inboxCountFill,
} from "./shared/look.js";
import {
  panelKeys,
  Motion,
  NEXT,
  PICK,
  SEEN_IN_A_ROW,
  checkOver,
  foldArrow,
  lights,
  pop,
  putOut,
} from "./shared/motion.js";
import { staysShut } from "./shared/stays-shut.js";
import { tipOn } from "./shared/tip.js";
import { decidedOn } from "./shared/today.js";
import { YOURS } from "./shared/work-states.js";
import { stillDown, writtenDown } from "./shared/written-down.js";
import { lightNow, onLight, sayLight } from "./shared/window-light.js";
import { metal } from "./shared/metal.js";
import { REVISIT, keyStop, trade } from "./shared/row-end.js";
import { LINGERS } from "./shared/finish.js";
import { END_LINE, FADE, scrollBar } from "./shared/scroll-bar.js";
import { down, staysDown } from "./shared/stays-down.js";
import { job } from "./shared/stalls.js";
import { keepLast, lastKnown, reads, takeOver } from "./shared/carry-on.js";
import { copiesPlainly, pretty } from "./shared/pretty.js";
import { unlessCut } from "./shared/unless-cut.js";
import { checkFolder, watchFolder } from "./shared/where.js";
import { namesOf, withAnimal, withPastAnimal } from "./shared/who.js";
import { FACT_GAP, spaced } from "./shared/spaced.js";

const TITLE = "Inbox",
  KEEP = "Keep it as it is",
  UNDO_ALL = "Undo",
  FOLDED = "answer.folded",
  HAD = "answer.had"; // What needed you when you folded it.
// What you answered lately, as Activity calls it: how many it lists, and from how many days, as Activity's page looks back.
const PICKS_MS = 1000,
  OPEN = "inbox.decided", // localStorage: whether Decided is open.
  LAST = "inbox.last", // localStorage: what the log last had to say here.
  DAY_MS = 86_400_000;
const DECIDED = "Decided",
  MADE = "Decided for you", // On a row of one that was.
  LATELY = 7,
  LATELY_DAYS = 7;
// What a harness's icon takes of a line, before the name.
const APP_PX = ICON + NAME_GAP;
// How long the list holds still for a card you only read.
const READ_MS = 60_000;
// From this much room on, a line has room for a time at its end.
const TIME_FROM = 200;
// A step that asks for the questions: Herdr copies each shared list once in it, not again for each question and doc. It begins as Herdr
// calls us or after a wait, or what it copied could outlast the half second a step gets (one-read.js).
const step = (name, work) => job(name, () => oneRead(work, TIMER));
// As the Docs homepage says it.
const NOTICED = 400; // How soon a picture is read, and one that is up goes once its question was answered.
const CLEAR = "Nothing needs you";
// The heading and the room under the last row, or under the heading alone, each with the pixel at the part's end.
const HEAD_PX = 1 + FIRST_TOP + ROW + HEADING_BOTTOM,
  END_PX = SECTION_END + 1;
// How tall an Inbox with nothing in it is.
const LEAST_PX = HEAD_PX + END_PX;
// Decided closed: the same heading and room, without the pixels at the part's ends.
const PAST_PX = ROW + HEADING_BOTTOM + SECTION_END;
// Bolder than the icons around it, since it's the one that says you're done.
const CHECK = "mods/tc-side/check-bold.svg",
  PENCIL = "mods/tc-side/pencil.svg",
  CLOCK = "mods/tc-side/clock.svg";
// A choice's letter, in a column as wide as an icon so its words start where a row's would, and
// "Recommended" at the end of one, with a gap. Where the choice's name would wrap beside the tag,
// the tag leads its reason instead, so it never takes a line of its own.
// What a question's row and the parts of it are named after.
const nameOfAsk = (group, ask) => (ask.boardKey ? ask.id : `${group.id}-${ask.key}`);
// A Send in the box of what it sends: how tall it is, and how far from the box's edge, the same over it, under it and at its end.
// The choices and the box under them are as tall as that makes them (BOX_Y), with a Send or without. sendRoom() is what it takes of its line with the gap before it.
// Beside a Send whose press sent nothing: one that landed on it by a double click, and one whose answer or question changed under it.
const EARLY = "That counted as a double click. Press Send again.",
  CHANGED = "This changed just now, so nothing was sent. Look again, then press Send.",
  SOME_CHANGED = "An answer changed just now, so nothing was sent. Look again, then press Send.",
  REST_CHANGED = "What changed just now wasn't sent. Look again, then press Send.", // Where the others went.
  GOING = "Another answer to this doc is still going out, so this one wasn't sent. Press Send again in a moment.",
  UNHEEDED_MS = 10_000;
const LOAD_MS = 10_000, // Longer than a read of the board takes on a busy computer.
  CUT_MS = 2000; // And how soon it's read again once Herdr cut one off.
const SAVING_MS = 90, // How long a file can be half written, and how often one that goes on changing is looked at again.
  SAVES = 5;
const SEND = "Send",
  SEND_PX = 22,
  SEND_X = 9,
  SEND_GAP = 4,
  SEND_UNDER = SEND_GAP + (SEND_PX - LINE_PX) / 2,
  BOX_X = 7,
  BOX_Y = SEND_UNDER - 1;
const SEND_OUT = SEND_GAP - BOX_X - 1; // From the end of the words out to there.
// How far past the words' end a heading's last button goes, of the 8 its highlight does. With gaps the heading is in the middle of its sheet, so the
// button ends where everything under it does. With none it's in the sidebar's own corner, and lies as evenly in it as it's round.
const headPast = () => (apart() ? 0 : 8 - (ROW - SEND_PX) / 2);
// The button in a question's second line is a little less tall than others, so it's clear of the ones over it and ends where they do.
const ROW_SEND_PX = 20;
// Whether a question of HQ's is something to do, like "Paste tonight's note", so there's nothing to say of it but that it's done. The board's reader
// says so (`toDo` in asks.js). What waits in its own session isn't, and one that names a doc is dealt with there, where it can have choices.
const isToDo = (ask) => Boolean(ask.toDo) && !(ask.options.length || ask.live || ask.path || ask.doc);
// Whether words or a press for it from another box are still to be kept, which its answer doesn't show.
const isStillToKeep = (ask) => {
  const names = namesOfAsked(ask);
  return [...stillDown(), ...(told(HOME_ANSWERS) ?? [])].some(({ id }) => names.includes(id));
};
const sendRoom = () => Math.ceil(textPx(SEND, TEXT)) + 2 * SEND_X + GAP;
const SAID_LEAST = 72; // A word or two.
const LETTER_PX = ICON;
// How far a choice's fill reaches past the words of the card it's on.
const CARD_REACH = 8;
// How tall a pick's row is from the line its ring is in, and the line of several (pick-rows.js).
const PICK_PX = 2 * LINE_PX + LINES_GAP + ROW_PAD,
  SCROLLED_MS = 200; // A list that hasn't moved for this long has stopped.
// Over an answer that's still on its way, whose button would read as the last question's.
const APART = 6;
// The rows of the open sidebar and of the folded one's card, for what leaves each (motion.js).
const LIST = "inbox",
  CARD_LIST = "inbox-card",
  PEEK = "answer-peek"; // The folded sidebar's cell, to its card.
// The folds of all that waits, under the Inbox's own heading, and of what Decided opens.
const ALL = "answer",
  PAST = "decided",
  FEW = 3, // How many of what a line opens come in sight at least.
  FOLDS = [ALL, PAST, READS_FOLD]; // What moves all that's under the Inbox.

// Less than Herdr lets a draw go on.
const DRAW_MS = 40;

// A doc's row for the comments on it that haven't gone, named apart from the one for what it asks.
const talkOf = ({ path }) => `comments ${path}`;
// Whether what a question asks is what was on screen: HQ's words, and its doc's where both are known or HQ has none.
const isAsShown = (was, now) =>
  was.log || now.log
    ? isSameWords(was.log, now.log)
    : (was.hq || now.hq ? isSameWords(was.hq, now.hq) : true) &&
      (isSameWords(was.doc, now.doc) || Boolean(was.hq && !(was.doc && now.doc)));
// `saysOf` as a row is told apart by it. The words in the box are on screen as they are, so they don't count.
const wordsOf = ({ talks, asks }) =>
  JSON.stringify([talks, asks.map(({ id, to, pick, note, live }) => [id, to, pick, live ? null : note])]);
// Whether there's more to send than one row's own Send has.
const isMore = (n, along, alone) => n + alone.length > 1 || (n > 0 && along.length > 0);
const withThem = (docs) => (docs.length ? `With your ${count(countOf(docs), "comment")} on its doc` : undefined);
const andOf = (n) => (n ? ` and ${count(n, "comment")}` : "");
// How many answers there are in what `takes` gives.
const manyOf = (parts) => parts.reduce((sum, [, asks]) => sum + asks.length, 0);
const isRemote = (k) => k.address.includes("/");
const hqTerminal = () => terminals().find((k) => isHq(k) && !isRemote(k));

// What a question recommends, for Home's card of it: the choice's letter and own words, and why.
const recommends = ({ options = [] }) => {
  const best = options.find((option) => option.recommended);
  return {
    letter: best?.letter ?? null,
    pick: named(best) || null,
    why: best?.label ? best.why || null : null,
  };
};

// A question for a chat: what it asks, its choices, and what you've picked or written so far.
export const questionForChat = (ask, answer, owner) =>
  forChat(
    [
      `${ask.id ? `Question ${ask.id}: ` : ""}${ask.title}`,
      ...(ask.options ?? []).map(
        (option) => `${shownLetter(option.letter)}. ${named(option)}${option.recommended ? " (recommended)" : ""}`,
      ),
      ...(answer.pick ? [`My pick so far: ${shownLetter(answer.pick)}`] : []),
      ...(answer.note?.trim() ? [`My ${answer.pick ? "note" : "answer"} so far: ${answer.note.trim()}`] : []),
    ].join("\n"),
    `the Inbox${owner.name ? `, asked by ${toldAs(owner.name, owner.address)}` : ""}${ask.path ? `, in ${ask.path}` : ""}`,
  );

const BEHIND = "inbox.behind";
const COPIED_MS = 1500; // Long enough to see that it was.
const LEFT = {
  gone: () => "No longer asked, never sent",
  maybe: ({ to, at, slow }) =>
    `No longer asked. ${called(to, at)} may have this already: ${slow || "the sidebar reloaded while it was sending"}.`,
  hq: () => "Not sent. It waits for HQ to run again.",
  doc: () => "Not sent. Only its doc still asks this.",
  other: () => "Not sent. Its question has another answer now.",
};
const leftOver = (one) => `${capital(one.title)} (${LEFT[one.why](one).replace(/\.$/, "")}): ${one.note.trim()}`;

// A title's two lines, the first shorter by what ends it. One that starts with a word too long for that line, like a path,
// would leave it empty, so both are the shorter width then. A name's weight is wider than what words are measured in, or a word that only just
// fits ends in "…" while the sentence goes on under it (Tommy, 12/31). `last` is the second as a closed row has it, which ends in "…" after a whole
// word where there's more.
const titleLines = (title, across, ends) => {
  const room = across / NAME_WIDER,
    all = twoLines(title, TEXT, room, ends),
    two = all.first ? all : twoLines(title, TEXT, room - ends);
  return { ...two, last: two.cut ? wordLines(two.rest, TEXT, room, 1)[0] : two.rest };
};

// Whether two of what waits ask the same in two places, like in a doc and on HQ's board.
const asksSame = ({ ask }, one) => Boolean(ask && one.ask) && isAskedOn(ask, one.ask);

// The questions with words that still wait to be kept, each with the moment before the first of them.
const beforeWaiting = () =>
  Object.fromEntries(
    [...writtenDown(), ...(told(HOME_ANSWERS) ?? []).filter(({ words }) => words !== undefined)]
      .sort((a, b) => b.at - a.at)
      .map(({ id, at }) => [id, at - 1]),
  );

// A pixel over the row's middle, which is the middle of the word's capital. An arrow is even and looks right in the row's own, but a check
// has its weight at its foot and reads as sunk there.
// A heading's words stand in its middle already, so one there goes `up` by none.
const check = (t, icon = CHECK, up = 1) => svg(icon).size(ICON).flex_none().relative().top(-up).text_color(t.finished);

const needsAny = (answers) => answers.open + answers.requests.length > 0 || answers.missed.length > 0;

// Before the first status Herdr can leave a session out of agents() altogether. Silence means nothing for a tab
// opened without a task. Only HQ's goal or a report requested for this launch says it had one.
function beforeFirstTurn(k) {
  if (k.state !== "live" || k.turn !== 0 || k.program?.shell || !STARTS.includes(k.program?.key)) return false;
  if (k.status !== "blocked" && (!isHeldUp(k) || !k.created_ms || k.report || k.status_ms > k.created_ms)) return false;
  // The list of terminals can be a frame behind a session already at work.
  if (agents().some((a) => a.address === k.address)) return false;
  if (k.status === "blocked" || k.labels?.["tc.goal"]?.trim()) return true;
  // A report can stay on file after its terminal is gone. Match the launch window in start-agent.js, too.
  return Object.values(shared("tc.changes.reports") ?? {}).some(
    ({ at, to, why }) => !why && to === k.address && at <= k.created_ms && k.created_ms - at <= 30_000,
  );
}

const LIT = 120; // How far down the Inbox the light can be seen (window-light.js).

export class Inbox {
  constructor(cx, persist, split = new Split(), told = (_cx) => {}) {
    this.inboxWait = new Waits();
    this.persist = persist;
    this.confetti = new Confetti();
    this.wasRed = false; // For the green as the last of it is settled, and since when that's on.
    this.settledAt = null;
    this.parts = new RowViews(); // Its rows too, so what the pointer does to one draws that one.
    if (persist) this.parts.ahead(cx, "inbox");
    this.onList = onView(cx);
    this.inParts = false; // Whether this draw's rows can be views of their own.
    this.told = told; // Says that how they share it changed.
    this.split = split; // What it, Spaces and Agents share (sidebar.js).
    this.cards = new HoverCards();
    this.cloudClicks = new Clicks();
    this.cards.redraw = () => this.onList(() => {});
    // The folded sidebar's list, for as long as the pointer is on its cell, next to those under it (rail.js).
    this.peeks = new HoverCards(undefined, PEEK_MS);
    this.peeks.redraw = this.cards.redraw;
    this.peeks.nextTo(split.strip);
    this.pictures = new AskPictures();
    this.questions = [];
    this.today = null; // Each answer of the last day, null until the log was read, and every request there is, for what became of a pick (picks.js).
    this.every = [];
    this.knows = false; // Whether this copy read those itself.
    this.lately = []; // The last few answered (shared/decision.js).
    this.asks = []; // Your requests that need you, which Home lists (`activity ask`).
    this.tools = [];
    this.requested = new Heard();
    this.settled = new Settled(); // Those you settled just now, here or on Home.
    this.dealt = new Set(); // The numbers of all that are finished.
    this.todo = null; // The number of the one that's open.
    this.askers = []; // Who waits on you, as they stand under the folded sidebar's number (askers.js).
    this.faces = { shown: 0, more: 0, tall: 0 }; // And how many of them it had room for.
    this.facing = null; // The one the pointer is on there,
    this.faced = null; // and once it has rested, the one whose rows the list beside it lights.
    this.turnsToFace = false; // Until that list has scrolled to them.
    this.given = []; // Every answer in the same days of the log, to tell which of those you've answered.
    this.answered = []; // Every one of the last days.
    this.allDecided = []; // What was decided in them, with a question or none, for the count of today's (today.js).
    this.named = new Map(); // The picks a push named, with when (picked.js).
    this.reported = new Map(); // When each session last handed in its report (picked.js).
    this.news = new Map(); // When each session last said what it did, by its name.
    this.titled = null; // How many the window's title says. Not known at first, since it stays as the copy before a reload had it.
    this.asides = false; // Whether the ones you set aside are in the list, under the line that counts them.
    this.opensPast = localStorage.getItem(OPEN) === "true"; // And Decided, as you left it.
    this.pastPressed = false; // From the press that opens it to the draw that has its rows.
    // What the last draw had under Decided: none while it's closed, and null for `rows` with nothing in it at all. `made` is how many were
    // decided for you, and `lives` their rows, to draw.
    this.past = { rows: [], laid: [], made: 0, lives: [], scroll: ScrollHandle.new() };
    this.reads = new ReadsRow(this);
    this.apps = appsIn([]);
    this.said = JSON.stringify([[], [], [], [], 0, null, []]);
    this.goals = new Map(); // What each session a row names is for, by its name.
    this.leaves = []; // What the last draw had on its way out.
    this.notShown = new Set(); // The rows that couldn't be drawn, each said once in the log.
    this.inSight = new Set(); // And every row it had, by key.
    this.onScreen = new Map(); // What each question's row last said of its answer (`saysOf`), by `idOf`, null where it said none. Open, it's drawn with the list.
    this.tookAll = []; // The picks "Use recommended" made, as [id, letter], until one goes or its Undo is pressed.
    this.asOf = null; // What `answers` gives while this draws, as { at, answers }.
    this.laid = []; // What the last draw put in the list, in order: { id, margin }.
    this.spins = []; // Where the rings of picks turn, which the view this is in draws over it: { key, y }.
    this.pickItems = []; // The picks the last draw had, and the lines of several.
    this.spinsAt = 0; // How far the list was scrolled when that was worked out.
    this.heights = this.sizes = new Map(); // A row's id -> how tall it was laid out.
    this.scroll = ScrollHandle.new();
    this.turned = () => {}; // Told once what needs you has changed, which main.js sets.
    this.sharesAhead = () => {}; // Tells Docs every question before it's there, so the walk's first is up at once. main.js sets it too.
    this.on = new Set(); // What of this the pointer is on: its list, or the card you answer in over it.
    this.cardAt = 0; // When it came onto that card.
    void clearOldSends(cx);
    this.answering = new Answering(() => this.answers().groups);
    this.picks = new Picks(persist);
    this.checks = new Checks(persist);
    this.picks.hq = hqTerminal;
    this.answering.hq = () => {
      const hq = hqTerminal();
      return hq ? { address: hq.address, name: nameOf(hq) } : null;
    };
    this.slow = new SlowFiles(); // The docs that didn't open, and when each may be tried again.
    this.copied = null; // The words just copied off a row whose question is gone, for the check on its button.
    // All it knew before an update, so nothing under it moves while the board and the log are read again.
    if (
      persist &&
      takeOver(
        "inbox",
        this,
        [
          "questions",
          "board",
          "held",
          "fact",
          "heard",
          "news",
          "lately",
          "asks",
          "todo",
          "given",
          "answered",
          "allDecided",
          "apps",
          "goals",
          "today",
          "every",
          "dealt",
          "asides",
          "opensPast",
        ],
        ["sizes"],
        (was) => {
          staysDown(this.scroll, was.scroll);
          staysDown(this.past.scroll, was.past?.scroll);
        },
      )
    ) {
      this.heights = this.sizes;
      this.said = null; // Or a log that says the same as an empty one would leave the last copy's there.
    } else if (persist && lastKnown(LAST, this)) this.said = null;
    this.answering.went = (group, ask) => this.confetti.sent(rowOf(group, ask));
    this.own = new OwnWords(this.answering, {
      groups: () => this.answers().groups,
      send: (id, cx) => this.send(id, cx),
      where: () => ({ card: this.card.open }),
      left: () => {
        if (this.card.open && !this.card.peek) this.card.handle.focus();
      },
    });
    // The same box under an open request's buttons.
    this.notes = new RequestWords({
      send: (ask, cx) => this.settleRequest(ask, "did", cx),
      left: () => this.own.gaveUp(),
      redraw: (cx) => cx.notify(),
      keeps,
      where: () => ({ card: this.card.open }),
    });
    this.saysIt = new Map(); // What Enter in the box was drawn for (`saysOf`), by its question.
    this.unheeded = null; // A press on Send that sent nothing, as { of, says }, `of` being its question, or null for all of them.
    this.asking = null; // The card over a row you're answering in, once you've pressed something in it: { name, from }, `from` being where you were.
    this.cards.keeps = () => this.keepsCard();
    this.peeks.keeps = () =>
      this.card.peek && (this.own.focused || this.notes.own.focused || this.keepsCard() || this.beside)
        ? "keys"
        : false;
    this.split.still.cards.add(this.cards);
    // The card the folded sidebar's count opens, to answer from: whether it's open, whether it has come all the way in, and its keyboard.
    // `peek` is while the pointer alone has it open. The keyboard stays where it was then, until you press in a box to type.
    this.card = {
      open: false,
      peek: false,
      up: true,
      handle: cx.focus_handle(),
      rows: new CardRows(),
      heights: new Map(),
    };
    // When the last words typed on Home that are kept by now were handed over (tc-docs/home-words.js). The one before a reload kept what
    // isn't waiting still, and may not have said so.
    this.keptUpTo = Date.now() - 1;
    this.answering.heard = (at) => (this.keptUpTo = Math.max(this.keptUpTo, at));
    this.wasTyping = persist ? keeps.back() : null; // What was being typed as the sidebar was started over.
    if (this.wasTyping?.was.box === "request") this.todo ??= this.wasTyping.was.request; // Its box is only in an open one.
    if (!persist) return;
    this.rings = new Rings();
    cx.timer.every(TICK_MS, (cx) =>
      step("the Inbox's questions", () => {
        this.answering.renew(cx);
        if (hqTerminal() && this.answering.waitsToHear()) this.hear();
        const { groups, only, stopped } = this.answers();
        // A silent start crossing the wait in isHeldUp changes no terminal and wouldn't wake the Inbox.
        if (this.stands && (only || stopped.length)) {
          const shown = this.stands.split("|");
          if ((only ? [only] : stopped).some((k) => !shown.includes(`stopped ${k.address}`))) cx.notify();
        }
        this.answering.link(groups);
        this.answering.follow(groups);
        this.answering.bringBack(groups);
        this.holds();
        if (!loading() && this.board !== undefined) {
          const answers = this.answers();
          this.ring(answers);
          this.titles(answers);
          this.sayRests();
          if (findNode(layout(), SIDEBAR.id)?.hidden) this.lightsAlone(cx);
        }
      }),
    );
    cx.timer.every(TICK_MS, (cx) => this.answering.resume(cx));
    cx.timer.every(TICK_MS, (cx) => this.settled.save(cx));
    cx.timer.every(PICKS_MS, (cx) => step("your picks", () => this.lookAtPicks(cx)));
    cx.timer.every(NOTICED, (cx) =>
      step("the Inbox's pictures", () => {
        this.readPictures(cx);
        this.besidePicture(cx);
      }),
    );
    cx.spawn((cx) => this.watch(cx));
    checkFolder(cx, (cx) => this.load(cx));
    // Today's answers and, after midnight, yesterday's last ones.
    this.typed = new LogReader(1);
    cx.spawn((cx) =>
      this.typed.watch(cx, async (cx) => {
        const lines = await this.typed.lines(cx),
          heard = answersOf(lines);
        await cx.sleep(1); // Reading the log can take most of a step.
        this.heard = heard;
        this.news = newsIn(lines);
        this.named = namedIn(lines); // A pick is only in the list for a day.
        this.reported = reportedIn(lines);
        this.hear();
      }),
    );
    const log = (this.reader = new LogReader(LATELY_DAYS));
    cx.spawn((cx) =>
      log.watch(cx, async (cx) => {
        // All from one read, so an answer never shows before or after the request it's for goes.
        const {
            decisions,
            apps,
            latest: all,
            answers: given,
            asks: every,
          } = await log.said(cx, !this.allDecided.length),
          count = new Map(),
          rows = all.map(({ at, row }) => [at, row]);
        // As many from each session, since the switch can leave only one project's.
        const lately = all.filter(({ by }) => {
          const n = count.get(by) ?? 0;
          count.set(by, n + 1);
          return n < LATELY;
        });
        // A doc that's gone since leaves the entry in Activity to open.
        // By the session that asked, also where several sessions' answers went in one message.
        const today = all
          .filter(({ at }) => Date.now() - at < DAY_MS)
          .map((one) => ({ ...one, by: one.who || one.by }));
        // All at once, so many that don't open cost one wait and not one each.
        const look = this.docReads(cx);
        await Promise.all(
          [...new Set([...lately, ...today])].map(async (one) => {
            if (one.doc && !(await this.onDocsPage(slash(one.doc), look)))
              Object.assign(one, { gone: slash(one.doc), doc: null });
          }),
        );
        const news = job("the Inbox's asks", () => {
          const asks = every.filter(({ stands }) => stands === "needs-you"),
            // One sent back is in no row, and can be all that's new.
            said = JSON.stringify([
              lately,
              [...apps.names],
              rows,
              asks,
              given.length,
              given.at(-1),
              decidedOn(decisions).map(({ id, key, by }) => [id, key, by]),
            ]);
          const dealt = new Set(
            every.filter(({ stands }) => ["live", "done", "answered"].includes(stands)).map(({ number }) => number),
          );
          return said === this.said ? null : { apps, asks, dealt, given, said };
        });
        // Before the rest, since a request that's done now changes no row but its pick's. With a day missing, a pick would forget what it's been
        // through, and a session would hear twice that you did your part.
        if (!log.goesAgain) {
          Object.assign(this, { today, every, knows: true });
          this.checks.hasAll = this.picks.hasAll = !log.isShort;
          reads(this, "today", "every");
          this.lookAtPicks(cx);
        } else if (this.today || this.said === null) return; // There's something to show till then.
        if (!news) return;
        Object.assign(this, { ...news, lately, answered: all, allDecided: decisions });
        reads(this, "apps", "asks", "given", "lately", "answered", "allDecided", "dealt");
        if (persist) {
          // With the answers they've had, or one you've dealt with would need you again.
          const about = new Set(news.asks.flatMap(({ questions }) => questions ?? []).map((id) => id.toLowerCase()));
          keepLast(LAST, {
            asks: news.asks,
            given: given.filter(({ id }) => about.has(String(id ?? "").toLowerCase())),
            lately,
            allDecided: decidedOn(decisions),
          });
        }
        cx.notify();
      }),
    );
  }

  lacksAny(board) {
    if (board === undefined || !this.questions.length) return false;
    // Not by its doc, which is taken off one the Docs page doesn't have.
    const line = (q) => boardKeyOf({ ...q, doc: null }),
      has = new Set(questionsOn(board, userHome()).map(line));
    return this.questions.some((q) => !has.has(line(q)));
  }
  async load(cx) {
    // The watcher and a retry can each be reading. A read that began before another one has
    // nothing newer to say, so it's dropped rather than undoing the newer one and its picks.
    const turn = (this.loads = (this.loads ?? 0) + 1),
      stale = () => turn !== this.loads;
    // Before the board, so a question that came with it is quiet too. One that can't be read changes nothing.
    const autopilot = await readTextFile(`${hqDir()}/autopilot`).catch(() => undefined);
    if (stale()) return;
    const byItself = /^by itself$/m.test(autopilot ?? ""), // hq-wait.sh writes that.
      modeChanged = autopilot !== undefined && ((autopilot !== null) !== isAway() || byItself !== isByItself());
    if (modeChanged) sayAway(autopilot !== null, Date.now(), byItself);
    // Null is no board at all, which is fine without HQ. One that can't be read says nothing new, so
    // the questions stay as they were until it can.
    const read = () => readTextFile(`${hqDir()}/board.md`).catch(() => undefined);
    let board = await read();
    // One read halfway through a save is empty or cut short, and a question it lacks would lose what was picked for it. So one that lacks any
    // is read until it says the same twice.
    for (let tries = 0; tries < SAVES && this.lacksAny(board); tries++) {
      await cx.sleep(SAVING_MS);
      const again = await read();
      if (stale()) return;
      if (again === board) break;
      board = again;
    }
    if (stale()) return;
    this.retryLoad?.cancel?.();
    this.retryLoad = null;
    if (board === undefined || autopilot === undefined)
      this.retryLoad = cx.timer.after(TICK_MS, (cx) => {
        this.retryLoad = null;
        cx.spawn((cx) => this.load(cx));
      });
    if (board === undefined) {
      this.fact = null;
      this.board = null;
      this.turned();
      return cx.notify();
    }
    const questions = questionsOn(board, userHome());
    const tools = await readTextFile(`${hqDir()}/tool-health.json`)
      .then((s) => {
        const health = s && JSON.parse(s);
        // Keep confirmed warnings through a quiet HQ, for at most a day without a check.
        return health && Date.now() - health.checkedAt < 24 * 3600000
          ? health.alerts.filter((line) => typeof line === "string")
          : [];
      })
      .catch(() => []);
    const holding = heldFor(await readTextFile(`${hqDir()}/holding`).catch(() => null)),
      fact = readFact(await readTextFile(`${hqDir()}/${FACT}`).catch(() => null));
    if (stale()) return;
    if (holding !== (shared(HOLDING) ?? null)) setShared(HOLDING, holding); // HQ's row says it (agents.js).
    // A question opens its doc only when the Docs page has it.
    const look = this.docReads(cx);
    await Promise.all(
      questions.map(async (q) => {
        if (q.doc && !(await this.onDocsPage(q.doc, look))) q.doc = null;
      }),
    );
    if (stale()) return;
    const before = this.fact;
    if (JSON.stringify(tools) !== JSON.stringify(this.tools)) {
      this.tools = tools;
      this.asOf = null;
      cx.notify();
    }
    this.fact = autopilot === undefined ? null : fact;
    this.held = heldOn(board); // With its questions, since `forYou` goes by both.
    const says = { found: board != null, unreadable: unreadable(board) };
    const isLent = reads(this, "questions", "board");
    if (!isLent && !this.isHalf && JSON.stringify([questions, says]) === JSON.stringify([this.questions, this.board])) {
      // The wait and autopilot change independently of the board. Publish them together on this read.
      if (modeChanged || JSON.stringify(before) !== JSON.stringify(this.fact)) this.turned();
      return;
    }
    this.isHalf = true; // Until all of it is done, or the next read would find nothing new and leave the rest undone.
    this.questions = questions;
    this.board = says;
    step("HQ's board coming in", () => {
      if (board != null) this.answering.forget(questions);
      this.asOf = null;
      this.answering.bringBack(this.answers().groups);
      this.asOf = null;
      this.hear();
    });
    this.isHalf = false;
    // Only rush the first count if there's leave advice to show or withdraw.
    if (this.fact || toldKept(LEAVE)?.fact) this.turned();
    cx.notify();
  }

  // What HQ holds each session's push for, which its row says in place of "Ready to push" (agents.js). Without HQ nothing is held.
  holds() {
    const held = hqTerminal()
      ? Object.fromEntries([...(this.held ?? [])].filter(([, { you }]) => !you).map(([name, { says }]) => [name, says]))
      : {};
    if (JSON.stringify(held) !== JSON.stringify(shared(HELD) ?? {})) setShared(HELD, held);
  }

  // What each session at rest waits on you for (`YOURS` in shared/work-states.js), until it's answered or HQ takes it off.
  // A name on HQ's board counts when one session here has it, and a doc only where it's known whose it is. HQ itself is never
  // one, since what it waits on is all of the Inbox: its questions are on its board, and each worker that wakes it would clear one from its chat
  // or ask it again (218 of a week's turns). One at its usage limit can't go on with an answer yet, so its question is only its own row in the Inbox.
  // Null while that can't be told.
  forYou() {
    return onceADraw(this.yoursNow, () => this.yoursNow()); // Not by `YOURS`, which is what was told last.
  }
  yoursNow() {
    if (loading() || (hqTerminal() && !this.held)) return null; // Only a board that was read, or that isn't there, says what is held.
    const { groups, waiting, docs, live, aside } = this.answersOnce(),
      running = workers(),
      out = {};
    const add = (address, it) => {
      const k = running.find((one) => one.address === address);
      if (k && !out[address] && (it.alone || !isLimited(k))) out[address] = it;
    };
    const whose = ({ group, ask }) => (ask.boardKey ? oneNamed(ask.who) : group.to?.address);
    // What it's told to type goes in the session itself, which its row opens.
    const its = (ask) =>
      doesOf(ask)
        ? { says: doesOf(ask), path: null, question: null }
        : {
            says: `Answer${ask.id ? ` ${ask.id}` : ""}: ${ask.title}`,
            id: ask.id ?? null,
            path: ask.path ?? null,
            question: ask.path ? String(ask.id ?? ask.again?.key ?? ask.key) : (ask.boardKey ?? null),
          };
    const all = groups.flatMap((group) => group.asks.map((ask) => ({ group, ask }))),
      asks = all.filter(({ ask }) => waiting.includes(ask));
    for (const one of asks) add(whose(one), its(one.ask));
    const from = new Map((toldKept(DOC_QUESTIONS) ?? []).map((doc) => [doc.path, doc.to]));
    for (const doc of docs) {
      const to = from.get(doc.path);
      if (to && !to.guessed) add(to.address, { says: doc.ask.replaceAll("`", ""), path: doc.path, question: null });
    }
    if (hqTerminal()) {
      // Read each time, since another window's sidebar keeps it too.
      const was = localStorage.getItem(BEHIND) ?? "{}",
        behind = behindNow(
          JSON.parse(was),
          this.held ?? new Map(),
          all.map((one) => ({
            id: idOf(one.group, one.ask),
            of: whose(one),
            open: asks.includes(one) || live.has(one.ask) || aside.has(one.ask),
          })),
        );
      if (JSON.stringify(behind) !== was) localStorage.setItem(BEHIND, JSON.stringify(behind));
      for (const [name, { you, what, on, line }] of this.held ?? []) {
        const about = on && asks.find(({ ask }) => ask.boardKey && String(ask.id) === on);
        // Once the question it waited on is answered, or one of its own, HQ's line is behind.
        if (you && (about || (!on && behind[name]?.line !== line)))
          add(
            oneNamed(name),
            about ? its(about.ask) : { says: what ?? "Waits on you", path: null, question: null, alone: true },
          );
      }
    }
    // Last, what it asked in its chat, unless something of its own is in the Inbox or was just answered there, so nothing counts twice. HQ
    // reads what its own sessions end with.
    const has = new Set([...all.map(whose), ...docs.map((doc) => from.get(doc.path)?.address)]),
      was = toldKept(YOURS) ?? {},
      asked = [];
    for (const k of running) {
      if (out[k.address] || has.has(k.address) || isLimited(k) || !RESTS.has(shownStatus(k))) continue;
      const turn = k.turn ?? 0;
      let says = this.split.asks(k);
      // Not read yet, as just after a reload, so what was known of this turn holds.
      if (says === undefined && was[k.address]?.turn === turn) ({ says } = was[k.address]);
      if (says) asked.push([k, { says, path: null, question: null, alone: true, turn }]);
    }
    const byAddress = asked.length ? new Map(terminals().map((one) => [one.address, one])) : null;
    for (const [k, it] of asked) if (!isUnderHq(k, byAddress)) add(k.address, it);
    return out;
  }
  // Opens the question that one of the hills' figures was pressed for.
  shows() {
    const asked = told(SHOW);
    if (!asked || asked.at === this.showed) return;
    this.showed = asked.at;
    const found =
      Date.now() - asked.at < 5000 &&
      this.answers()
        .groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })))
        .find(({ ask }) => ask.boardKey === asked.question);
    return found || null;
  }

  // Answers typed in chat. One to a question on HQ's board can only be taken once that has been read, and while HQ
  // runs, since its questions are asked only then.
  // What is taken goes in the shared state, which draws this again.
  hear() {
    if (!this.heard || this.board === undefined) return;
    step("answers typed in chat", () =>
      this.answering.hear(this.heard, this.answers().groups, Boolean(hqTerminal() && this.board?.found)),
    );
  }

  // Whether the Docs page has a doc. One that doesn't open counts as there (shared/slow-files.js). Those asked for together are one
  // `look`, which reads each file once and gives them all up after one wait.
  docReads(cx) {
    const load = this.slow.load((ms) => cx.sleep(ms)),
      each = atMost(),
      asked = new Map();
    return (path) => {
      if (!asked.has(path)) asked.set(path, load.wait(load.ask(path, each)));
      return asked.get(path);
    };
  }
  async onDocsPage(path, look) {
    if (taskOf(path, userHome()) === null) return false;
    return (await look(path).catch(() => null)) != null;
  }

  // Watching starts again before each load, so a save during one isn't missed.
  async watch(cx) {
    const mine = {};
    for (;;) {
      try {
        let next = watchFolder(hqDir(), mine);
        next.catch(() => {});
        // What was there already, or was saved while nothing watched, like a first HQ's board.
        await unlessCut(cx, this.load(cx), LOAD_MS);
        for (;;) {
          await next;
          next = watchFolder(hqDir(), mine);
          next.catch(() => {});
          await cx.sleep(150); // A save is often a few writes.
          await unlessCut(cx, this.load(cx), LOAD_MS);
        }
      } catch (e) {
        await cx.sleep(e?.isCut ? CUT_MS : RETRY_MS);
      }
    }
  }

  // Herdr cuts a draw off at about 50ms, before its `finally`, and a click after it has to get what's so now.
  isDrawing() {
    return Boolean(this.asOf) && Date.now() - this.asOf.at < DRAW_MS;
  }

  // For what the others are told (main.js), which is several things that all start from this, one right after the other.
  answersOnce() {
    return onceADraw(this, () => this.answers());
  }

  // Whether something else in the list asks what a doc's own first line does, which has no number to tie the two by: a question in the same words, like
  // HQ's, or a request that says what to do about that doc, one step at a time. A doc with questions of its own asks more than either. Only what still
  // waits (`waiting`) counts, and only in the same project, or a doc would be nowhere once the other is settled, set aside or out of the switch.
  isAskedBeside(doc, waiting) {
    if ((toldKept(DOC_QUESTIONS) ?? []).some(({ path }) => path === doc.path)) return false;
    // Whose a doc is isn't known before the first look at the sessions.
    const isWith = (item) => Boolean(this.sessions) && this.projectOf(item) === this.projectOf({ doc });
    return (
      waiting.some(
        (ask) => (!ask.path || ask.path === doc.path) && isSaidIn(doc.ask, [ask.title]) && isWith({ ask }),
      ) ||
      this.asks.some(
        (request) =>
          request.stands === "needs-you" &&
          (request.steps || request.copy) &&
          !isPutAway(request) &&
          !this.settled.settling(request.number) &&
          isAbout(request, { doc: doc.path }) &&
          isSaidIn(doc.ask, [request.title, request.more, ...(request.steps ?? [])]) &&
          isWith({ request }),
      )
    );
  }

  // What waits on the person: the agents stopped on a prompt, the questions, in groups that each go to
  // one session, and the docs that ask something no question here does. `open` is how many of them
  // still wait, and `older` how many more docs do that asked before yesterday. `only` is the
  // one agent when nothing else is open, which the heading has room for. `shown` are the groups with what the list has of each, and
  // `late` the answers held up by a draft, and `going` those that are only slow to arrive.
  answers() {
    if (this.isDrawing()) return this.asOf.answers;
    const hq = hqTerminal(),
      questions = hq ? this.questions : [];
    const groups = this.answering.groups(questions, hq && { address: hq.address, name: nameOf(hq) });
    // One opened again to change it has left its doc, so that isn't asked here.
    const asked = new Set(groups.filter(({ again }) => !again).flatMap((group) => group.asks.map((ask) => ask.path)));
    const needs = toldKept(NEEDS_DOCS) ?? []; // With when each was saved last.
    const older = needs.filter(
      (doc) => !asksStill(doc) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups)),
    ).length;
    const sent = new Set(groups.flatMap((group) => group.asks.filter((ask) => this.answering.shown(group, ask).sent)));
    // Neither what you set aside nor what's live already needs you (shared/at-rest.js).
    const left = groups.flatMap((group) => group.asks.filter((ask) => !sent.has(ask))),
      aside = new Set(left.filter((ask) => isAside(namesOfAsked(ask), this.news))),
      live = new Set(left.filter((ask) => ask.live && !aside.has(ask))),
      // Nor what you answered and may change, since until that goes your answer stands.
      changing = new Set(groups.flatMap((group) => group.asks.filter((ask) => this.answering.stands(group, ask)))),
      waiting = left.filter((ask) => !aside.has(ask) && !live.has(ask) && !changing.has(ask)),
      docs = needs.filter(
        (doc) =>
          asksStill(doc) &&
          (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups)) &&
          !this.isAskedBeside(doc, waiting),
      );
    const all = loading() ? [] : terminals(),
      needing = new Set(needingYou(listedAgents(all), all));
    const stopped = all
      .filter((k) => needing.has(k.address) || beforeFirstTurn(k))
      .map((k) => {
        // Only an unlisted launch can still have its first prompt for a title.
        const early = !needing.has(k.address),
          own = early ? k.name || k.labels?.["tc.agent"] || k.address : nameOf(k);
        // Decode the blocked tool report before the display label loses spaces.
        const report = typeof k.report === "string" ? k.report : k.report?.msg;
        const command = !early && kidStatus(k) === "blocked" && /^approve Bash: (.+)$/s.exec(report)?.[1];
        return {
          address: k.address,
          app: withAnimal(k.program, k.address),
          ...(command && { command }),
          own: own || "An agent",
          name: called(own, k.address) || "An agent",
          says: early
            ? null
            : (kidStatus(k) !== "blocked" && toldKept(YOURS)?.[k.address]?.says) || sayOf(k)?.replace(/\s+/g, " "),
        };
      });
    const unsent = loading()
      ? []
      : this.answering.left(groups, {
          hq: Boolean(hq),
          board: this.board !== undefined,
          docs: toldKept(DOC_QUESTIONS) !== undefined,
        });
    // Cloud sessions have their own links, never a terminal or an answer here. Home gets them separately with the agents.
    const cloud = this.split.cloud().map((row) => ({ address: row.id, name: namesOf(row.name, row.id).lead, row })),
      open = stopped.length + cloud.length + waiting.length + docs.length,
      missed = [...this.tools, ...this.answering.missed(groups).map(({ says }) => says), ...unsent.map(leftOver)],
      // What needs you in Your requests that nothing here is about. Home counts it too, so both say one number.
      asks = this.settled
        .over(this.asks, this.asks, () => false)
        // One you did your part of has a row here too, till it's checked.
        .filter(({ stands, settled, did }) => stands === "needs-you" || (settled && did)),
      wanted = this.requested.in(
        this.settled.it.size ? asks.filter(({ settled }) => !settled) : this.asks,
        this.given,
        shared(NEEDS_DOCS),
      ),
      asItem = (ask) => ({ number: ask.id, path: ask.path, from: ask.who, onBoard: Boolean(ask.boardKey) }),
      going = [...new Set([...sent, ...changing])].map(asItem),
      resting = [...aside, ...live].map(asItem),
      asking = [...stopped.map(({ own }) => ({ kind: "agent", from: own })), ...waiting.map(asItem), ...docs],
      listed = uncarded(wanted, asking).filter(
        // Another of its questions can be one you set aside, which stays in the list.
        (ask) => !isSettledBy(ask, going, { answers: this.given, needing: needs }) || !uncarded([ask], resting).length,
      ),
      // One about what you set aside or what's live already is still in Home's list, but doesn't count, as that question doesn't.
      needed = uncarded(listed, resting),
      requests = needed.filter((ask) => !isPutAway(ask)),
      // Those you settled just now, where they had a row here.
      gone = asks.filter((ask) => ask.settled && (ask.did || uncarded([ask], [...asking, ...resting]).length)),
      // The numbers of those a card on Home asks already, or that you've just answered, which its list of requests leaves out.
      carded = wanted.filter((ask) => ask.stands === "needs-you" && !listed.includes(ask)).map(({ number }) => number),
      only = open === 1 && !missed.length && !requests.length ? stopped[0] : undefined;
    // One that's answered has left the list, unless it's opened again to change what was sent.
    const shown = groups
      .map((group) => ({
        ...group,
        whole: group,
        asks: group.asks.filter(
          (ask) =>
            this.answering.opened === idOf(group, ask) ||
            (!sent.has(ask) &&
              (this.isOut("aside", this.asides) || !aside.has(ask)) &&
              // An answer that still waits for its Send is never folded away.
              (this.pastOpen() || !live.has(ask) || this.answering.waiting(group).includes(ask))),
        ),
      }))
      .filter((group) => group.asks.length);
    const late = this.answering.late(groups, asked),
      waitsForDraft = ({ group, since }) => isHeld(group.to.address, since);
    // One you're still writing is no news in the doc you're writing it in.
    const { docs: up } = this.inTab(),
      comments = this.answering.commented().filter(({ path, list }) => list.length || !up.includes(path));
    return {
      comments,
      local: stopped,
      cloud,
      stopped: only ? [] : [...stopped, ...cloud],
      only,
      groups,
      shown,
      docs,
      older,
      waiting,
      live,
      aside,
      open,
      wanted,
      requests,
      away: needed.filter(isPutAway),
      // You did your part of these, and whoever asked is checking it.
      checked: this.checks.list
        .filter(({ ask }) => !this.settled.settling(ask.number))
        .map((check) => ({ ...check.ask, check })),
      settled: gone,
      carded,
      missed,
      left: unsent,
      late: late.filter(waitsForDraft),
      going: late.filter((one) => !waitsForDraft(one)),
    };
  }

  // Its doc can have gone since the log was read. One asked in no doc that's still asked opens in the list again, where what
  // was sent can be changed, as a doc has it for one of its own.
  revisit(one, cx) {
    const asked =
      !one.doc &&
      this.answers()
        .groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })))
        .find(({ ask }) => opens(ask) && isAsk(one, ask));
    if (asked) return this.openAsk(asked, cx);
    this.leave(cx, () =>
      cx.spawn(async (cx) =>
        one.doc && (await this.onDocsPage(slash(one.doc), this.docReads(cx)))
          ? openDoc(slash(one.doc), one)
          : run(`tc-docs.activity=decided/${one.entry}`),
      ),
    );
  }

  openAsk({ group, ask }, cx) {
    this.sessions = this.agents(); // A row can be pressed before this has drawn.
    if (!isHere(this.projectOf({ ask }))) showOnly(null); // The switch kept it out of the list.
    if ([...this.answers().live].some((one) => nameOfAsked(one) === nameOfAsked(ask))) this.opensDecided(true);
    if (!this.folded()) this.turnsTo(group, ask, cx);
    this.answering.opened = idOf(group, ask);
    this.reveal = rowOf(group, ask);
    localStorage.setItem(FOLDED, "false");
    this.cards.reset();
    this.changes(group, ask, cx);
    cx.notify();
  }
  // Whether what one of the list's own lines opens is in it: also while it still closes.
  isOut(line, open) {
    return open || Boolean(this.moves?.folds.has(this.under(line)));
  }
  under(line, list = this.list) {
    return `${list}-under-${line}`;
  }
  // As a press opens or closes what's under one of them. The line stays where it is: they get the room there is under it, and only with next to
  // none does the list go up, by the first few of them.
  foldsUnder(line, open, cx, first = line) {
    const under = this.under(line),
      isList = this.list === LIST,
      scroll = isList ? this.scroll : this.card.rows.scroll,
      room = isList ? this.most().own - HEAD_PX : (scroll.viewport_size()?.height ?? 0),
      ends = this.tall(this.laid.slice(0, this.laid.findIndex(({ id }) => id === first) + 1)) - scroll.offset().y;
    this.moves?.rooms.set(under, Math.max(room - ends, Math.min(FEW * TWO_LINES, room - LINE_PX - 2 * 6)));
    this.moves?.fold(under, open, cx, open ? null : this.tall(this.laid.filter((row) => row.under === under)));
    if (open) this.reveal = { first, under };
  }
  opensDecided(open) {
    this.pastPressed ||= open && !this.looking();
    if (this.narrow) return Object.assign(this.card, { look: open, folds: true }); // Folded by hand, it isn't done with.
    this.opensPast = open;
    localStorage.setItem(OPEN, String(open));
  }
  // One whose answer stands was opened to be changed: the keyboard is in its box, for your words and for Escape.
  changes(group, ask, cx) {
    if (!this.answering.stands(group, ask)) return;
    this.types(idOf(group, ask), cx);
  }
  // Back to how it was before you pressed Change. Nothing had gone.
  keepAsItIs(group, ask, cx) {
    const was = this.answering.opened;
    closeBoxes(namesOfAsked(ask));
    this.fromHome(cx); // What a box on Home just handed over is dropped as well, or it'd be back with the next look.
    if (!this.answering.since(group, ask)) this.takesNow(ask);
    this.answering.keepAsItIs(group, ask);
    this.answering.closeAgain();
    if (was && this.answering.opened !== was) this.shuts(cx);
    this.asOf = null;
    this.changed(cx);
  }

  // Before `answering.opened` changes by a press: this one's choices open, and those of the one that was open shut as they do.
  turnsTo(group, ask, cx) {
    if (this.answering.opened === idOf(group, ask)) return;
    this.opens(`choices-question-${nameOfAsk(group, ask)}`, this.drawnFolds, this.drawnRow, cx);
  }
  // `row` is that of the one that shuts, as the list knows it.
  opens(name, shut, row, cx) {
    this.opening = { name, shut, row, moves: this.moves };
    if (shut) this.moves?.fold(shut, false, cx);
    this.moves?.fold(name, true, cx);
  }
  shuts(cx) {
    if (this.drawnFolds) this.moves?.fold(this.drawnFolds, false, cx);
  }

  // And what of it is only written down till another answer has gone, so all there is of it is in one place.
  takesNow(ask) {
    const { answering } = this,
      names = namesOfAsked(ask),
      { groups } = this.answers();
    for (const one of stillDown())
      if (names.includes(one.id) || answering.heir(one.ask, groups) === ask) answering.takeDown(ask, one);
  }

  // What you picked while its work runs (picks.js), at a tick and as the log changes.
  lookAtPicks(cx) {
    if (loading()) return;
    this.answering.closeAgain();
    if (!this.today) return;
    this.opensAgain(cx);
    const { docs } = this.inTab(),
      onHome = pagesIn(focused()?.tab).some((pane) => keptPage(pane) === "home");
    const isNew = this.picks.look(this.today, this.every, {
      place: place(),
      isSeen: window()?.active !== false && (onHome || (!this.narrow && !this.folded())),
      pointed: this.over || Boolean(this.split.still.of("inbox")),
      read: docs,
      named: this.named,
      reported: this.reported,
      board: this.questions,
      heard: this.heard,
    });
    // What the copy before had read can be older than what you did since, and telling a session that you did your part can't be taken back.
    const isChecked = this.knows && this.checks.look(this.every, this.hqAt(), cx);
    if (isChecked || isNew) cx.notify();
  }
  // Those with a row of their own now: the question's own, which still shows its check or is open to be changed, comes first.
  pickRows(shown) {
    const project = projectShown(),
      asks = [...shown.flatMap((group) => group.asks), ...this.leaves.map(({ ask }) => ask).filter(Boolean)];
    return this.picks.shown.filter(({ row, path }) => {
      const one = this.picks.of(row);
      // The session that asked, as when you reopen it, even when another session took on the work.
      if (project && !isHere(this.owner(path, one?.by).project, project)) return false;
      return !asks.some((ask) => one && isAsk(one, ask) && !isAnothers(one, ask));
    });
  }
  changePick(row, cx) {
    const one = this.picks.of(row);
    if (!one) return;
    if (this.narrow && !this.card.open) this.showCard(true, cx);
    const found = this.answers()
      .groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })))
      .find(({ ask }) => opens(ask) && isAsk(one, ask) && !isAnothers(one, ask));
    if (found) return this.openAsk(found, cx);
    // One its doc still has is changed there, or the doc would go on saying the old pick.
    const path = one.doc && slash(one.doc),
      inDoc = (toldKept(DOC_QUESTIONS) ?? []).find((doc) => doc.path === path)?.questions;
    if (inDoc?.some((q) => isInDoc(one, q))) return this.leave(cx, () => openDoc(path, one));
    this.answering.reopen(one);
    this.asOf = null;
    const again = this.answers()
      .groups.filter((group) => group.again)
      .map((group) => ({ group, ask: group.asks[0] }))
      .find(({ ask }) => ask.again.row === row);
    if (again) this.openAsk(again, cx);
  }

  // The questions you answered lately, whatever else waits. One that's still in the list, on its way out or open to be
  // changed, isn't here yet.
  decided({ shown }) {
    if (loading()) return [];
    const asks = [...shown.flatMap((group) => group.asks), ...this.leaves.map(({ ask }) => ask).filter(Boolean)];
    return here(this.lately, projectIn)
      .slice(0, LATELY)
      .filter((one) => !asks.some((ask) => isAsk(one, ask)) && !this.picks.shown.some(({ row }) => row === one.row));
  }

  // What Inbox says beside its name instead of a count: { kind, says, or, go }, where `or` has shorter
  // words for a narrow sidebar.
  //   agent     one agent stopped on a prompt, with what it asks, and nothing else open
  //   clear     nothing is asked of you anywhere, not even by an older doc
  //   wrong     nothing is, but an agent's work went wrong
  //   unknown   a board this sidebar can't read may be asking, so it isn't called clear
  // Null while Herdr starts, and with older docs or an answer that waits for a draft, which have a line of their own. A machine that's
  // offline doesn't count, or one that stays off would hide the answer for good.
  quiet({ open, requests, older, only, missed = [], late = [], comments = [] }) {
    if (only)
      return {
        kind: "agent",
        app: only.app,
        says: only.says ? `${only.name}: ${only.says}` : `${only.name} needs you`,
        or: [`${only.name} needs you`, "1 needs you"],
        go: only.address,
      };
    if (open > 0 || requests.length || missed.length || late.length || comments.length || loading()) return null;
    const all = terminals();
    if (older > 0 || this.board === undefined || machines().some((m) => m.layout === "loading")) return null;
    const hq = hqTerminal(),
      asked = this.questions.length;
    if (!hq && this.board && asked > 0)
      return { kind: "unknown", isClosed: true, says: `HQ closed with ${count(asked, "question")} open` };
    if (
      !this.board ||
      this.board.unreadable ||
      (hq && !this.board.found) ||
      all.some((k) => isHq(k) && k.address !== hq?.address)
    )
      return { kind: "unknown", says: "Couldn't read HQ's questions" };
    // It asks nothing, but a check beside it would say that all is well.
    const wrong = Object.values(toldKept(MARKS) ?? {}).filter((state) => state === "wrong").length;
    if (wrong) return { kind: "wrong", says: `${count(wrong, "agent")} went wrong`, or: [`${wrong} went wrong`] };
    return { kind: "clear", says: CLEAR, or: ["All clear"] };
  }

  // The same for the Home page (shared/home-data.js), which has a card for each. Null until HQ's board was read.
  forHome() {
    if (loading() || this.board === undefined) return null;
    this.sessions = this.agents(); // Home can ask before this has drawn.
    const answers = this.answersOnce(),
      { local, waiting, docs, requests, carded, older, shown } = answers,
      titles = new Map(
        [...(toldKept(DOC_QUESTIONS) ?? []), ...(shared(NEEDS_DOCS) ?? [])].map((doc) => [doc.path, doc.title]),
      );
    // What was dealt with, so Home can tell one of those from one that was taken back.
    const { groups, live, aside } = answers,
      needing = new Set(local.map(({ address }) => address)),
      went = [
        ...this.sessions.filter(({ address }) => !needing.has(address)).map(({ address }) => `agent ${address}`),
        ...groups
          .flatMap((group) => group.asks)
          .filter((ask) => !waiting.includes(ask) && !live.has(ask) && !aside.has(ask))
          .map(nameOfAsked),
      ];
    const threads = this.threadsOf(waiting);
    // One that's open here to be changed has that row alone.
    // Home can switch projects before the next snapshot. Give it every pick with the project that asked.
    const picks = this.picks.shown
      .filter(({ row }) => !shown.some((group) => group.asks.some((ask) => ask.again?.row === row)))
      .map((pick) => ({ ...pick, project: this.owner(pick.path, this.picks.of(pick.row)?.by).project }));
    const items = [
      ...local.map(({ address, name, says, app, command }) => ({
        id: `agent ${address}`,
        kind: "agent",
        title: says || `${name} needs you`,
        ...(command && { command }),
        from: name,
        address,
        project: projectOf({ address }),
        ...this.ran({ app, address }),
      })),
      ...waiting.map((ask) => ({
        id: nameOfAsked(ask),
        thread: threads.get(nameOfAsked(ask)).thread,
        kind: "question",
        number: ask.id ?? null,
        title: ask.title,
        from: called(ask.who) || null,
        project: this.owner(ask.path, ask.who).project,
        ...this.ran(this.owner(ask.path, ask.who)),
        doc: titles.get(ask.path) ?? null,
        path: ask.path ?? null,
        question: ask.path ? String(ask.id ?? ask.again?.key ?? ask.key) : null,
        onBoard: Boolean(ask.boardKey),
        asks: ask.key ?? null,
        ...recommends(ask),
        ...(ask.picture && ask.doc && { picture: ask.picture, pictures: ask.pictures ?? [] }),
        ...this.forCard(groups, ask),
        ...this.answeredAt(ask), // Last, since it can say the pick another way.
      })),
      ...docs.map((doc) => ({
        id: `doc ${doc.path}`,
        kind: "doc",
        title: doc.ask.replaceAll("`", ""),
        from: null,
        project: this.owner(doc.path).project,
        doc: doc.title,
        at: doc.at,
        path: doc.path,
      })),
    ];
    // Home adds the cloud from WORK and has no line for missed sends, drafts or comments.
    const quiet = this.quiet({ ...answers, open: items.length, missed: [], late: [], comments: [] });
    // A sidebar can still have the old board. Only retire questions it knows have gone.
    for (const id of went) homePicks.delete(id);
    for (const { id, answer } of items) if (answer) homePick(id).picked = answer.picked;
    return {
      open: items.length,
      requests: requests.map((ask) => ({ project: askIn(ask) })),
      carded,
      older,
      went,
      ...(picks.length > 0 && { picks }),
      atWork: this.picks.atWork, // For your requests, which Home sorts by it.
      alone: this.picks.alone(), // For its count of the agents, since none of these is in its list of them.
      // Who checks what you did your part of, by its number.
      ...(this.checks.list.length > 0 && {
        checks: Object.fromEntries(
          this.checks.list
            .filter(({ ask, unsure }) => !unsure || ask.id !== unsure) // A note's, which has no row there.
            .map(({ ask, who, has, unsure }) => [ask.number, { who, has, unsure }]),
        ),
      }),
      quiet: quiet && quiet.kind !== "agent" ? { kind: quiet.kind, says: quiet.says, isClosed: quiet.isClosed } : null,
      heard: this.keptUpTo,
      held: beforeWaiting(), // As it is right then, since a list can get shorter by a press as well, or by one that was stopped after it.
      items,
    };
  }

  // Every question here with its answer, for going on from a doc (TO_SEND), or null while the board isn't read.
  forDocs() {
    if (loading() || this.board === undefined) return null;
    const { answering } = this,
      { groups, live, aside } = this.answersOnce(),
      resting = new Set(
        workers()
          .filter((k) => !["working", "waiting"].includes(shownStatus(k)))
          .map((k) => k.address),
      );
    return {
      hq: Boolean(hqTerminal()), // Without it none of its questions are here.
      asks: groups.flatMap((group) =>
        group.asks.map((ask) => {
          const { address, name } = group.to,
            answer = answering.answer(ask);
          return {
            id: nameOfAsked(ask),
            // For the walk through them all (shared/tour.js): why it doesn't need you, and what puts it first.
            live: live.has(ask),
            aside: aside.has(ask),
            onBoard: Boolean(ask.boardKey),
            picture: Boolean(ask.picture),
            stopped: resting.has(ask.boardKey ? oneNamed(ask.who) : address),
            doc: ask.doc?.key ?? null,
            key: ask.key,
            path: ask.path ?? null,
            number: ask.id ?? null,
            title: ask.title,
            to: { name: called(name, address), address, app: programAt(address) },
            pick: answer.pick ?? null,
            note: answer.note?.trim() ?? "",
            answered: isAnswered(answer),
            sent: Boolean(answer.sent),
            busy: answering.holds(group, ask),
          };
        }),
      ),
    };
  }

  // Where Home's button for what's to be typed in a session goes: there (`there`). Any other is answered on its card, in its doc, or here.
  answeredAt(ask) {
    const its = ask.boardKey && doesOf(ask) && oneNamed(ask.who);
    return its ? { address: its, there: true, pick: doesOf(ask) } : {};
  }
  // What its card on Home is answered with, where it has choices.
  // Which question each is from one look to the next, by its id for Home: { thread, ask }. The id has its words in it, so a reworded one has
  // another, and its `thread` stays only where an answer would go along with it. Its number says too little, since HQ uses those again.
  threadsOf(asks) {
    const was = this.threads ?? new Map(),
      now = new Map(asks.map((ask) => [nameOfAsked(ask), { thread: was.get(nameOfAsked(ask))?.thread, ask }])),
      gone = [...was].filter(([id]) => !now.has(id)).map(([, one]) => one),
      taken = new Set([...now.values()].map(({ thread }) => thread));
    for (const [id, one] of now) {
      if (one.thread) continue;
      const at = gone.findIndex(({ ask }) => this.answering.heir(ask, [{ asks: [one.ask] }]));
      one.thread = at < 0 ? id : gone.splice(at, 1)[0].thread;
      for (let n = 2; taken.has(one.thread); n++) one.thread = `${id} (${n})`;
      taken.add(one.thread);
    }
    return (this.threads = now);
  }
  forCard(groups, ask) {
    const group = groups.find(({ asks }) => asks.includes(ask));
    // One that's typed in a session is answered there, so it has no choices to press and no box.
    if (!group || this.answeredAt(ask).there) return {};
    const { answering } = this,
      { address, name } = group.to,
      { pick, note } = answering.answer(ask),
      along = answering.commentsWith([ask]);
    return {
      answer: {
        options: ask.options.map((option) => {
          // One with no name goes by its first sentence, and has the rest under it.
          const whole = option.more ?? option.why ?? "",
            { why, drops } = reasonOf(option.label ? whole : whole.slice(option.why?.length).trim());
          return {
            letter: option.letter,
            name: capital(named(option)),
            why,
            gives: drops && givesUp(drops),
            recommended: Boolean(option.recommended),
          };
        }),
        picked: pick ?? null,
        note: note?.trim() ?? "",
        draft: note ?? "", // The same as it was typed, for the box there.
        ask: briefly(ask),
        read: answering.reading(ask),
        busy: answering.holds(group, ask),
        to: called(name, address) || "An agent",
        at: address,
        app: programAt(address),
        failed: answering.failure(group, ask),
        comments: countOf(along),
        ways: along.flatMap(({ list }) => list.map(wayOf)),
      },
    };
  }
  // Takes what was pressed there. A pick is kept as one made here is, and Send sends just what its card said, so one whose choices or
  // words have changed since waits for another press. `show` opens it here, for one that's in no doc, and with `picture` also that one of its
  // pictures big beside it, so its choices are there to press while you look. `words` are what was typed in its box, which are kept however
  // late, whatever became of their question: with the one it is by now, or else over the list, as those of a box here. Those are written down
  // (shared/written-down.js), as what a box here had while it waited is, and stay so until they're kept.
  fromHome(cx) {
    const { answering } = this,
      isDown = writtenDown().length > 0,
      presses = told(HOME_ANSWERS) ?? [];
    if ((!presses.length && !isDown) || loading() || this.board === undefined) return; // Kept until there's something to find them in.
    const typed = isDown ? stillDown().filter(({ box }) => box !== answering.box && !keeps.waitsWith(box)) : [],
      pressed = typed.length ? [...typed, ...presses].sort((a, b) => a.at - b.at) : presses;
    if (!pressed.length) return;
    const { groups } = this.answers();
    const has = (ask) => groups.find(({ asks }) => asks.includes(ask)),
      asked = (id) => groups.flatMap(({ asks }) => asks).find((one) => nameOfAsked(one) === id),
      its = ({ id, ask }) => asked(id) ?? answering.heir(ask, groups);
    // Look across the whole queue before splitting it at Send. A stale Send between two
    // picks mustn't let the first pick stand, even for one frame.
    const picks = new Map();
    for (const press of presses) {
      const drawn = homeCards.get(press);
      if (press.send || !drawn) continue;
      const ask = asked(press.id);
      if (!ask || answering.isBehind(ask)) continue;
      const { answer } = this.forCard(groups, ask);
      if (answer && drawn.card === cardOf(answer) && (drawn.over === answer.picked || drawn.since === answer.picked))
        picks.set(press.id, press);
    }
    // Leave presses and words for a newer board to a window that has read it.
    const waits = new Set(),
      later = [];
    for (const { asks } of groups)
      for (const ask of asks)
        if (ask.boardKey && answering.isBehind(ask))
          waits.add(nameOfAsked({ boardKey: answering.keysOf(ask.boardKey)[0] }));
    // Words typed while an answer is on its way wait for the next look, along with
    // what came after them. A superseded Send takes nothing and holds nothing up.
    const now = pressed.filter((press) => {
      const ask = press.words !== undefined && !waits.has(press.id) && its(press);
      if (ask && answering.holds(has(ask), ask)) waits.add(press.id);
      if (waits.has(press.id)) {
        later.push(press);
        return false;
      }
      if (press.send) {
        const last = picks.get(press.id);
        if (last && (last.at > press.at || last.letter !== press.letter)) return false;
        waits.add(press.id);
      }
      return true;
    });
    if (!now.length) return;
    const fresh = (press) => press.late || Date.now() - press.at <= (press.send ? SEND_LASTS : PRESS_LASTS);
    if (presses.length)
      tell(
        HOME_ANSWERS,
        later.filter(({ box }) => !box),
      );
    for (const press of now) {
      const { id, name, letter, note, send, show, picture, aside, at, words: typed } = press;
      if (typed !== undefined) {
        const ask = its(press) ?? press.ask;
        if (press.box) answering.takeDown(ask, press);
        else {
          answering.take(ask, typed, press.had, press.read);
          answering.heard(at);
        }
        continue;
      }
      if (aside !== undefined) {
        const one = asked(id);
        // With HQ closed none of its are here, and one can still be up in Docs.
        if (aside) setAside(one ? namesOfAsked(one) : id, one?.who);
        else takeBack(one ? namesOfAsked(one) : id);
        this.asOf = null;
        this.sayRests();
        continue;
      }
      const group = groups.find(({ asks }) => asks.some((ask) => nameOfAsked(ask) === id)),
        ask = group?.asks.find((one) => nameOfAsked(one) === id),
        option = ask?.options.find((one) => one.letter === letter);
      if (!ask || (letter && (!option || capital(named(option)) !== name))) continue;
      const drawn = homeCards.get(press),
        last = picks.get(id);
      if (drawn && !send && last !== press) continue;
      if (!fresh(press) && !(drawn?.confirmed && fresh(drawn.confirmed))) continue;
      if (show) {
        this.openAsk({ group, ask }, cx);
        if (this.narrow && !this.card.open) this.showCard(true, cx);
        const its = [ask.picture, ...(ask.pictures ?? [])].find((one) => one && one.index === picture);
        if (its) this.showBig(idOf(group, ask), ask, its, cx);
        continue;
      }
      // Picks arrive in order, including one pressed just before Send. Send itself can only confirm.
      if (!send) {
        if (answering.isBehind(ask)) continue;
        const { pick } = answering.answer(ask);
        if ((pick ?? null) !== letter && (!drawn || drawn.over === (pick ?? null) || drawn.since === (pick ?? null))) {
          answering.pick(group, ask, letter ?? pick);
          homePick(id).picked = answering.answer(ask).pick ?? null;
        }
        continue;
      }
      const matches = (group, ask) => {
        if (answering.isBehind(ask)) return false;
        const { answer } = this.forCard([group], ask);
        return answer && answer.picked === letter && answer.note === note && (!drawn || drawn.card === cardOf(answer));
      };
      // Where only something else on its doc is going, it's pressed all the same, which says so on its card. Home can't show that sooner.
      if (matches(group, ask) && !answering.since(group, ask) && answering.waiting(group).includes(ask))
        this.letGo([[group, [ask]]], cx, {
          chat: press.chat && knownSoon(press.chat, cx),
          confirmed: { matches, ways: press.ways ?? [] },
        });
    }
    this.asOf = null;
    cx.notify();
    this.turned();
  }

  // What says whether you can leave (shared/leave.js). A question only stops its session once that has nothing else to do.
  forLeave() {
    if (loading() || this.board === undefined) return null;
    const answers = this.answersOnce(),
      { local, waiting } = answers,
      clear = this.quiet({ ...answers, comments: [] })?.kind === "clear"; // They're kept, and stop no session.
    this.sessions = this.agents();
    const stops = [
      ...local.map(({ own, address }) => {
        const k = terminals().find((one) => one.address === address);
        const since =
          (k?.status === "blocked" && k.status_ms) || told(STOPPED)?.find((one) => one.address === address)?.since;
        return { name: own, number: null, since };
      }),
      ...waiting.flatMap((ask) => {
        const owner = this.owner(ask.path, ask.who),
          k = owner?.address && terminals().find((one) => one.address === owner.address);
        return k && !isHq(k) && ["idle", "done"].includes(k.status)
          ? [{ name: nameOf(k), number: ask.id ?? null }]
          : [];
      }),
    ];
    // One that waits on a question of HQ's own is stuck on it too.
    const also = Object.entries(this.forYou() ?? {})
      .filter(([, { path }]) => !path)
      .map(([address]) => terminals().find((k) => k.address === address))
      .filter((k) => ["idle", "done"].includes(k?.status) && !stops.some(({ name }) => name === nameOf(k)));
    stops.push(...also.map((k) => ({ name: nameOf(k), number: null })));
    // One that asks more than one thing goes on after the last answer, so no number is the one.
    const names = [...new Set(stops.map(({ name }) => name))],
      stopOf = (name) => {
        const all = stops.filter((one) => one.name === name);
        if (all.length !== 1) return { name, number: null };
        const [{ number, since }] = all;
        return { name, number, ...(since && { since }) };
      };
    return {
      fact: this.fact ?? null,
      clear,
      ...(isAway() && { away: true }),
      stops: names.map(stopOf),
    };
  }

  // The harness a session runs in, as another mod can draw its icon.
  ran({ app, address }) {
    return {
      app: hasMark(app)
        ? { name: app.name, icon: app.icon, tint: Boolean(app.tint), ...(app.animal && { animal: app.animal }) }
        : null,
      runs: Boolean(address),
    };
  }

  // ---- how tall it is

  // What its rows need, up to half of what it and the agents list share, so neither ever pushes the
  // other out: past that its rows scroll.
  // Decided's heading comes out of that half, open or not, so it holds still as it's pressed. What it opens has the rest of
  // two thirds, since you asked to see it and it closes by itself.
  // The most each takes: { own, past, reads }, what waits, Decided and what's worth a read.
  most() {
    const reads = this.reads.docs.length ? this.reads.least() : 0,
      past = this.pastLeast(),
      waits = HEAD_PX + this.tall() + (past || reads ? 1 : END_PX),
      both = this.split.below(),
      half = Math.floor(both / 2);
    // Until the column has a size, only the heading is sure to fit.
    const own = Math.max(HEAD_PX + 1, half - past - reads),
      // Open Reads can use the same extra room as open Decided without moving either heading.
      room = Math.floor(this.pastOpen() || this.reads.laid.length ? (both * 2) / 3 : half) - Math.min(waits, own);
    // What's worth a read is at most two rows, so it takes what it needs of the room under what waits, and Decided scrolls in the
    // rest. Open, Decided keeps half of that room if it needs it, since it's the one you just asked to see.
    const kept = this.pastOpen() ? Math.min(past + this.tall(this.past.laid), Math.floor(room / 2)) : 0,
      most = Math.max(reads, Math.min(this.reads.tall(), room - Math.max(past, kept)));
    return { own, past: Math.max(past, room - most), reads: most };
  }
  // Decided closed. The room under it is the last part's, so it has none with one under it.
  pastLeast() {
    return this.past.rows ? PAST_PX - (this.reads.docs.length ? END_PX - 1 : 0) : 0;
  }
  // It has that room, and its rows, until it has closed.
  pastOpen() {
    return this.looking() || Boolean(this.motion?.folds.has(PAST));
  }
  // The folded count already knows these rows. Give each a view before the first wide draw runs out of time.
  openingRows(cx) {
    const answers = this.rowsOf?.answers;
    if (!answers || this.folded(answers)) return;
    const ids = [
      ...answers.stopped.map(({ address }) => `stopped-${address}`),
      ...answers.shown.flatMap((group) => group.asks.map((ask) => `question-${nameOfAsk(group, ask)}`)),
      ...answers.requests.map(({ number }) => `request-${number}`),
      ...answers.comments.map(({ path }) => `comments-${path}`),
      ...answers.docs.map(({ path }) => `needs-${path}`),
    ];
    for (const id of ids) if (!this.parts.views.has(id)) this.parts.make(cx, id, {});
  }
  // The rail's last count is the best estimate until the open list has been measured once.
  openingHeight() {
    const answers = this.rowsOf?.answers;
    if (!answers) return LEAST_PX;
    // A single stopped agent is named in the heading itself.
    const rows = answers.only || this.folded(answers) ? 0 : answers.open + answers.requests.length;
    const decided = this.lately.length || answers.live.size || answers.going.length;
    const after = decided || this.reads.docs.length;
    return (
      HEAD_PX +
      rows * TWO_LINES +
      (rows ? underRows(after ? "heading" : "line") : 0) +
      (after ? 1 : END_PX) +
      (decided ? PAST_PX : 0) +
      this.reads.tall()
    );
  }
  // Folded, what its cell has under it.
  underCell() {
    return UNDER_INBOX;
  }
  // How tall it is folded, with who waits on you under its number.
  foldedNeed() {
    return inboxTall(this.faces) + this.underCell();
  }
  // How tall it ends up, which Spaces makes way for.
  need() {
    return this.narrow
      ? this.railed
        ? this.foldedNeed()
        : 0
      : Math.ceil(
          HEAD_PX +
            this.tall() +
            (this.past.rows || this.reads.docs.length ? 1 : END_PX) +
            (this.past.rows ? this.pastLeast() + this.tall(this.past.laid) : 0) +
            this.reads.tall(),
        );
  }
  // Only once what folds has, or Spaces would jump under it. The draw a fold ends with asks again.
  needs(cx) {
    if (this.persist && !this.folding() && this.split.inbox !== this.need()) this.fitSoon(cx);
  }
  folding() {
    const { folds } = this.motion ?? {};
    return (
      Boolean(folds?.size) && [...folds.keys()].some((id) => FOLDS.includes(id) || id.startsWith(`${LIST}-under-`))
    );
  }
  // After rows changed size, once for all that did in one draw. Only what that divides is drawn again.
  fitSoon(cx) {
    if (this.fitting) return;
    this.fitting = true;
    cx.timer.after(0, (cx) => {
      this.fitting = false;
      this.spinsSoon(cx);
      const spaces = this.split.spacesMost(),
        { inbox, light } = this.split,
        was = this.fits;
      if (!this.folding()) this.split.inbox = this.need();
      this.fits = JSON.stringify(this.most());
      // Folded, the letters under it have their gap by whether it's there. Where the light reaches past it, the lists under it fade by where they are.
      if (
        this.split.spacesMost() !== spaces ||
        (this.narrow && Boolean(this.split.inbox) !== Boolean(inbox)) ||
        Math.max(0, light - inbox) !== Math.max(0, light - this.split.inbox)
      )
        this.told(cx);
      else if (this.fits !== was) cx.notify();
    });
  }
  // The ring of a pick being worked on turns only over this view, in the one it's in, or Herdr would lay out the whole sidebar at each step
  // (docs/mods.md, "What a drawing costs"). So its row leaves the place empty, and this says where that is. While rows fold or the list
  // scrolls there's none, and the row has a ring of its own that holds still.
  turning() {
    const from = this.scroll.offset().y,
      moves = from !== this.spinsAt;
    this.spinsAt = from;
    if (moves || this.narrow || this.motion?.folds.size || !this.laid.length) return [];
    const room = this.most().own - 1,
      picks = new Map(this.pickItems.map((item) => [item.key, item])),
      rings = [];
    let y = HEAD_PX - from;
    for (const { id, margin, end } of this.laid) {
      const high = this.heights.get(id),
        { pick } = picks.get(id) ?? {},
        at = y + margin + high - end - PICK_PX; // From its end, since what's over the first one is in its height, as is the room under the last.
      if (high === undefined) return [];
      if (pick?.turns && at >= HEAD_PX && at + LINE_PX <= room) rings.push({ key: id, y: at });
      y += margin + high;
    }
    return rings;
  }
  // How many of what the heading counts have their name under the list's end, where it fades, and the row a press goes on to: as far as leaves
  // the first of them in sight. In a short window seven could look like six. None while the end of the one that's open is there, as its words
  // are typed there.
  hidden() {
    const room = this.scroll.viewport_size().height,
      edge = this.scroll.offset().y + room,
      end = edge - END_LINE - FADE / 2;
    let y = 0,
      many = 0,
      from = null,
      to = null,
      reaches = 0;
    for (const [i, { id, margin }] of this.laid.entries()) {
      const next = y + margin + (this.heights.get(id) ?? ROW);
      if (id === this.openRow && y < edge && next > edge - END_LINE - FADE) return { many: 0, to: null };
      if (this.counted?.has(id) && y + ROW > end) {
        many++;
        from ??= y;
      }
      // One that's in the list already wouldn't move it.
      if (from !== null && (reaches <= edge || next - from <= room)) [to, reaches] = [i, next];
      y = next;
    }
    return y <= edge ? { many: 0, to: null } : { many, to };
  }
  moreLine(t) {
    const { many } = this.hidden();
    return many
      ? h_flex()
          .id("inbox-more")
          .size_full()
          .pl(SIDES_PX / 2 + INDENT_PX)
          .text_size(TEXT)
          .text_color(t.muted)
          .cursor_pointer()
          .hover((s) => s.text_color(t.foreground))
          .child(`${many} more`)
      : null;
  }
  spinsSoon(cx, after = 0) {
    if (!this.persist || this.spinning) return;
    this.spinning = true;
    cx.timer.after(after, (cx) => {
      this.spinning = false;
      const from = this.spinsAt,
        rings = this.turning();
      if (from !== this.spinsAt) this.spinsSoon(cx, SCROLLED_MS);
      if (JSON.stringify(rings) === JSON.stringify(this.spins)) return;
      this.spins = rings;
      this.told(cx);
      cx.notify();
    });
  }
  // Each row is drawn through here, which notes what it is and how tall it comes out. Herdr says a size
  // only when it changes, by the element's own id, so `id` has to change exactly when that one does: a
  // question HQ reworded, noted under its words, had no height and was cut off after its first line.
  lay(id, el, { margin = 0, past = false, rests = false, under = null, end = 0 } = {}) {
    this.laid.push({ id, margin, past, rests, under, end });
    const { heights } = this;
    return el.on_size_change((size, cx) => {
      const high = size.height / (settings().zoom ?? 1),
        grew = high > (heights.get(id) ?? high);
      heights.set(id, high);
      if (grew) this.keepUp(id);
      this.fitSoon(cx);
    });
  }
  // The line being typed stays in sight as its box grows past the end of the list.
  keepUp(id) {
    const { own, past } = this;
    if (!own.focused || !own.at || rowOf(own.at.group, own.at.ask) !== id) return;
    const here = (row) => row.id === id,
      at = this.laid.findIndex(here);
    if (at >= 0) (this.narrow ? this.card.rows.scroll : this.scroll).scroll_to_item(at);
    else if (past.laid.some(here)) past.scroll.scroll_to_item(past.laid.findIndex(here)); // Decided has a list of its own.
  }

  tall(laid = this.laid) {
    if (laid === this.laid && this.inboxWait.wait && !this.inboxWait.wait.over) return TWO_LINES;
    return laid.reduce((sum, row) => sum + row.margin + (this.heights.get(row.id) ?? ROW), 0);
  }

  // Scrolls to the question just opened: to its end and then back to its start, so one taller than
  // the list starts at its top. One whose choices wouldn't fit under it as they open has them at once, since the list has to scroll by all of them.
  // The one that shuts over it does so at once too then, and where it would pull this one out over the list's top.
  scrollTo(cx, scroll = this.scroll) {
    const isPast = scroll === this.scroll && this.past.laid.some(({ id }) => id === this.reveal), // One of Decided's, which has a list of its own.
      { laid } = isPast ? this.past : this,
      { opening } = this,
      find = (id) => laid.findIndex((row) => row.id === id),
      { under } = this.reveal ?? {},
      at = find(under ? this.reveal.first : this.reveal),
      starts = this.tall(laid.slice(0, at)),
      ends = this.tall(laid.slice(0, at + 1)),
      shutsOver = laid.slice(0, Math.max(0, at)).some(({ id }) => id === opening?.row);
    this.reveal = this.opening = null;
    if (at < 0) return;
    if (isPast) ({ scroll } = this.past);
    if (opening && scroll === this.scroll) {
      this.growing = opening.shut ? null : { name: opening.name, from: scroll.viewport_size().height };
    }
    // What a line opens has it stay where it is, and the list only follows their end where there's no room under it, as they come.
    if (under) {
      const { moves } = this,
        follow = (cx) => {
          const box = this.laid.findIndex((row) => row.under === under);
          if (box < 0) return;
          scroll.scroll_to_item(moves?.folds.has(under) ? box : at);
          if (moves?.lasts(under)) cx.timer.after(NEXT, follow);
        };
      cx.timer.after(NEXT, follow);
      return;
    }
    scroll.scroll_to_item(at);
    // A request runs after layout, and only the last one made before it.
    cx.timer.after(50, (cx) => {
      if (opening?.moves) {
        const { folds, sizes } = opening.moves,
          room = isPast
            ? this.most().past - this.pastLeast()
            : scroll === this.scroll
              ? this.most().own - HEAD_PX
              : scroll.viewport_size().height,
          goes = shutsOver ? (sizes.get(opening.shut) ?? 0) : 0,
          top = scroll.offset().y,
          fits = ends + (sizes.get(opening.name) ?? room) - goes - top <= room;
        if (!fits) folds.delete(opening.name);
        if (shutsOver && (!fits || starts - goes < top)) folds.delete(opening.shut);
      }
      scroll.scroll_to_item(at);
      cx.notify();
    });
  }

  // The pointer came onto it, or went.
  pointed(over, cx, part = "list") {
    if (over) this.on.add(part);
    else this.on.delete(part);
    if (over && part === "card") this.cardAt = Date.now();
    if (over && part === "folded") this.on.delete("list"); // Its cell isn't told.
    if (part === "folded") this.split.still.rests(part, over, cx);
    if (this.over) this.split.still.moves("inbox");
    else this.split.still.leaves("inbox", cx);
  }
  get over() {
    return this.on.size > 0;
  }
  // The rows as they were when the pointer came on, each saying what's so now. A new one waits, unless you opened it, what you set aside or
  // what was decided for you, which come and go with their line, and one that went without being dealt with stays, as `gone`. What was dealt with goes its own way, with its check (motion.js).
  asHeld(items) {
    const held = this.split.still.of("inbox");
    if (!held) return items;
    const now = new Map(items.map((item) => [item.key, item])),
      here = new Set(held.map(({ key }) => key));
    const kept = held
        .map(
          (item) =>
            now.get(item.key) ??
            // One you were changing and kept has its quiet row back.
            (this.isSettled(item) ||
            item.rests === "aside" ||
            item.rests === "pick" ||
            (item.rests === "live" && !this.looking()) ||
            item.ask?.again
              ? null
              : { ...item, gone: true }),
        )
        .filter(Boolean),
      opened = items.filter(
        ({ key, group, ask, request, rests }) =>
          (ask || (request && rests)) &&
          !here.has(key) &&
          (rests === "aside" || (rests === "live" && this.pastPressed) || this.answering.opened === idOf(group, ask)),
      ),
      // They stay as they are under the pointer by a rule of their own, so all that comes or goes meanwhile is by your press.
      picks = items.filter(({ rests }) => rests === "pick");
    const own = kept.filter(({ rests }) => !rests),
      isAgain = ({ group }) => Boolean(group?.again); // It opens where its quiet row was.
    return [
      ...own.filter((item) => !item.doc && !isAgain(item)),
      ...opened.filter((item) => !item.rests && !isAgain(item)),
      ...own.filter(({ doc }) => doc),
      ...[...own, ...opened.filter(({ rests }) => !rests)].filter(isAgain),
      ...picks,
      ...[...kept, ...opened].filter(({ rests }) => rests && rests !== "pick"),
    ];
  }

  // ---- drawing

  // What waits is worked out once for all of a draw, since that was half the time one took.
  render(t, narrow, width, cx) {
    this.asOf = null; // A draw Herdr cut off left its own.
    this.asOf = { at: Date.now(), answers: this.answers() };
    this.split.still.waits = false;
    try {
      return this.part(t, narrow, width, cx);
    } finally {
      this.rowsOf = this.asOf;
      this.asOf = null;
    }
  }
  // A row in a view of its own, but not in the folded sidebar's card. Herdr cuts a draw off at about 50ms, which all the rows of a
  // full Inbox in one go took on a busy PC. It can be drawn long after the list, so it looks up what waits again, once for all of
  // those that come right after one another.
  // `looks` are all that it's drawn from but the colors, so one that says the same isn't drawn again with the list. One with its card
  // up always is, since the card says more.
  apart(t, id, draw, looks) {
    if (!this.inParts) return draw(t);
    const { cards } = this,
      look = cards.holds(id) ? null : JSON.stringify([this.lead, this.usual, isMany(), only(), looks]);
    const row = (t) => {
      if (this.isDrawing()) return draw(t);
      if (!(Date.now() - this.rowsOf?.at < DRAW_MS)) this.rowsOf = { at: Date.now(), answers: this.answers() };
      this.asOf = this.rowsOf;
      try {
        return draw(t);
      } finally {
        this.asOf = null;
      }
    };
    return this.parts.row(t, id, row, { look, tall: this.standing ?? TWO_LINES });
  }
  // What a press in a row does to the list is the list's, since a row's own `cx` draws that row alone.
  pressed(t, cx, press) {
    if (motionOf(t)?.own) this.onList(press);
    else press(cx);
  }
  part(t, narrow, width, cx) {
    if (narrow) return this.drawn(t, narrow, width, cx);
    return this.parts.drawing(cx, () => {
      this.inParts = true;
      try {
        return this.drawn(t, narrow, width, cx);
      } finally {
        this.inParts = false;
      }
    });
  }
  drawn(t, narrow, width, cx) {
    if (this.narrow === !narrow) {
      this.on.clear();
      this.split.still.here.clear();
      if (!narrow) this.cards.sweeps();
      if (narrow) this.spins = []; // The view over the open list can't draw a ring over the card.
    } // Herdr never says the pointer left what a fold took away.
    this.narrow = narrow;
    this.motion = motionOf(t);
    this.settled.look(cx, () => () => this.onList(() => {}));
    if (this.answering.settle(this.answers().groups)) {
      this.asOf = null; // What's open changed with it.
      this.asOf = { at: Date.now(), answers: this.answers() };
    }
    this.cardLeft(narrow, cx);
    if (!narrow && this.card.open) this.shut();
    if (!narrow && this.peeks.on) this.peeks.reset();
    if (!narrow) this.cards.standIn(null);
    const isIn = narrow ? this.card.open : !this.folded();
    this.notes.last = this.todo;
    this.notes.look(isIn ? this.answers().requests.filter(({ number }) => number === this.todo) : [], cx);
    if (this.wasTyping || this.own.strays(this.answers().groups) || this.answering.owes(this.answers().groups))
      cx?.timer.after(0, (cx) => this.write(cx));
    const part = v_flex()
      .id("sheet-inbox-part")
      .w_full()
      .text_size(TEXT)
      .on_hover((over, cx) => this.pointed(over, cx))
      .on_mouse_move(() => this.split.still.moves("inbox"))
      .children(
        this.wasTyping
          ? [
              keeps.stand(this.wasTyping, cx, () => {
                this.wasTyping = null;
              }),
            ]
          : [],
      );
    if (narrow) {
      const cell = this.rail(t, cx);
      this.celebrate(cx);
      if (this.parts.views.size) this.parts.leave(cx);
      this.split.light = 0;
      this.railed = Boolean(cell);
      this.needs(cx);
      return part.when(this.railed, (el) => el.items_center().pb(this.underCell()).child(cell));
    }
    motionOf(t)?.forget(CARD_LIST);
    // First, since what's under the last row goes by whether it's there. It goes by the sessions and lays rows of its own.
    Object.assign(this, { sessions: this.agents(), heights: this.sizes });
    this.reads.look(t, this.answers());
    const rows = this.rows(t, width, false, cx);
    const waiting = this.inboxWait;
    if (!rows.length || waiting.wait)
      waiting.look(!rows.length && !this.top.length && (loading() || this.board === undefined) && !this.folded(), cx);
    const past = this.pastRows(t, width),
      reads = this.reads.docs.length > 0;
    if (this.reveal) this.scrollTo(cx);
    this.celebrate(cx);
    const most = this.most(); // How the two divide it.
    this.needs(cx);
    this.spinsSoon(cx);
    this.fits = JSON.stringify(most);
    const limit = most.own - HEAD_PX - 1,
      own = Math.min(most.own, HEAD_PX + this.tall()), // How tall what's over Decided is, and what's over Reads.
      over = own + (this.past.rows ? Math.min(most.past, this.pastLeast() + this.tall(this.past.laid)) : 0);
    // With more rows than there's room for, it opens to that room and no further, or what's under it is there in one step.
    if (this.pastOpen()) this.motion?.rooms.set(PAST, Math.max(1, most.past - this.pastLeast()));
    // With no gaps the line over it goes on from the top edge of the pane beside it.
    return part
      .min_h(LEAST_PX)
      .relative()
      .py(1)
      .when(!apart(), (el) => el.child(sectionLine(t).top(0)))
      .child(sectionLine(t).bottom(0))
      .children(this.thrown(t, width))
      .child(this.heading(t, width))
      .child(
        v_flex()
          .id("inbox-room")
          .w_full()
          .min_h(0)
          .max_h(limit)
          .map((el) => {
            // The choices need their whole height, but the list can hit its limit in their first frame.
            // Let the list grow over the same fold, from its last height to just the room it has.
            const { name, from } = this.growing ?? {};
            const fold = this.motion?.folds.get(name);
            if (!fold?.open || !from || from >= limit || (fold.tall && from + fold.tall <= limit)) return el;
            this.motion.sizes.set("inbox-room", fold.tall ? limit : from);
            return this.motion.part(name, "inbox-room", true, from).box(el);
          })
          .child(
            v_flex()
              .relative()
              .w_full()
              .min_h(0)
              .child(
                waiting.fade(
                  v_flex()
                    .id("inbox-list")
                    .w_full()
                    .min_h(0)
                    .px(distance.side)
                    .pb(past || reads ? 0 : END_PX - 1)
                    .overflow_y_scroll()
                    .track_scroll(this.scroll)
                    .on_scroll_wheel((_e, cx) => this.spinsSoon(cx, NEXT))
                    .children([
                      ...down(this.scroll),
                      ...this.top,
                      ...(motionOf(t)?.spread(ALL, !this.folded(), () => rows) ?? rows),
                    ]),
                ),
              )
              .when(Boolean(waiting.wait), (el) =>
                el
                  .when(!waiting.wait.over, (el) =>
                    el
                      .id("inbox-loading")
                      .h(TWO_LINES)
                      .mb(past || reads ? 0 : SECTION_END),
                  )
                  .children(
                    waiting.bars("inbox-loading", () =>
                      rowBars(t, { pad: 0, left: 16, gap: GAP, rows: 2, tall: LINE_PX + LINES_GAP }),
                    ),
                  ),
              )
              .children(
                scrollBar(t, "inbox-list", this.scroll, {
                  fades: t.chrome,
                  lit: () => this.split.lit(HEAD_PX, 0),
                  goesOn: {
                    says: () => this.moreLine(t),
                    press: (cx) => {
                      const { to } = this.hidden(),
                        go = (cx) => {
                          this.scroll.scroll_to_item(to);
                          cx.notify();
                        };
                      go(cx);
                      cx.timer.after(50, go); // To its end and back to its start, as in `scrollTo`, for one taller than the list.
                    },
                  },
                }),
              ),
          ),
      )
      .when(Boolean(past), (el) =>
        el.child(
          v_flex()
            .id("decided-part")
            .w_full()
            .max_h(most.past)
            .when(!this.split.own, (e) => e.flex_none())
            .min_h(this.pastLeast())
            .overflow_hidden()
            .child(this.pastHeading(t, width).mx(distance.side).mb(HEADING_BOTTOM))
            .child(
              v_flex()
                .relative()
                .w_full()
                .min_h(0)
                .child(
                  v_flex()
                    .id("decided-list")
                    .w_full()
                    .min_h(0)
                    .px(distance.side)
                    .pb(reads ? 0 : END_PX - 1)
                    .overflow_y_scroll()
                    .track_scroll(this.past.scroll)
                    .children(down(this.past.scroll))
                    .children(this.past.split ? this.aroundDrafts(past) : past),
                )
                .children(
                  this.pastOpen()
                    ? scrollBar(t, "decided-list", this.past.scroll, {
                        fades: t.chrome,
                        lit: () => this.split.lit(own + HEAD_PX, 0),
                      })
                    : [],
                ),
            ),
        ),
      )
      .children(this.reads.draw(t, width, most.reads, () => this.split.lit(over + HEAD_PX, 0)));
  }
  // What the box for your own words does between draws: it keeps what was typed, follows the question that's open, and
  // after a reload goes on where it was, once its question is there.
  write(cx) {
    const { groups } = this.answers(),
      { own, answering, wasTyping } = this,
      isElsewhere = Boolean(wasTyping) && keeps.isElsewhere(wasTyping),
      back = isElsewhere ? null : wasTyping;
    if (answering.owes(groups)) {
      answering.bringBack(groups);
      cx.notify();
    }
    if (isElsewhere && wasTyping.left.isOver) {
      this.wasTyping = null; // Another window's sidebar went on with it.
      cx.notify();
    }
    if (back && !back.to && back.was.box === "request") {
      if (back.was.card && this.narrow && !this.card.open) this.showCard(true, cx);
      if (this.notes.typeOn(back, keeps.overdue(back), cx)) {
        const shows = (cx) => {
          this.reveal = `request ask-${back.was.request}`;
          cx.notify();
        };
        shows(cx);
        cx.timer.after(400, shows); // Its row only has its whole height a few draws later.
      }
      cx.notify();
    } else if (back && !back.to) {
      const { id: had, ask: was, card } = back.was,
        all = groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })));
      // HQ or its doc can have written it another way as the sidebar was started over.
      const heir = was && !all.some(({ group, ask }) => idOf(group, ask) === had) ? answering.heir(was, groups) : null,
        now = all.find(({ group, ask }) => (heir ? ask === heir : idOf(group, ask) === had)),
        id = now ? idOf(now.group, now.ask) : had;
      own.resumes = id ?? null;
      const found = id && now && own.opens(id, now.ask) ? now : null;
      if (found) {
        answering.opened = id; // Both before the card opens, since that goes by them.
        this.reveal = rowOf(now.group, now.ask);
        if (card && this.narrow && !this.card.open) this.showCard(true, cx);
        answering.opened = id;
        this.reveal = rowOf(found.group, found.ask);
        own.follow(groups);
        own.comeBack(back);
        cx.notify();
      } else if (keeps.overdue(back)) {
        keeps.give(back); // What it took is written down, and `fromHome` takes it from there.
        own.resumes = null;
        cx.notify();
      }
    }
    if (own.rest(groups)) cx.notify();
  }
  // Between draws only words that are due to be kept need it. Everything else that moves the box comes with a draw.
  tick(cx) {
    if (this.scroll.offset().y !== this.spinsAt) this.spinsSoon(cx); // Its bar moves it too, and says nothing.
    if (this.settledAt || this.wasRed) this.lights(cx); // The green goes by itself, and comes once you can see it.
    if (this.wasTyping || this.own.rested) this.write(cx);
    if (keeps.looks()) this.fromHome(cx);
    const asked = this.shows();
    if (asked) this.openAsk(asked, cx);
    const change = told(CHANGE);
    if (change && change.at !== this.changedAt) {
      this.changedAt = change.at;
      if (Date.now() - change.at < 5000) this.changePick(change.row, cx);
    }
  }
  // Decided's rows, none while it's closed, or null with nothing in it. What was decided for you is first, since it can still be changed, and
  // one with an answer that waits for its Send stays as the rest folds.
  pastRows(t, width) {
    const { laid } = this,
      { lately, made, lives, going } = this.past,
      open = this.looking(),
      motion = motionOf(t),
      split = motion?.folds.has(PAST) && lives.some(({ under }) => !under),
      all = [
        ...lives,
        {
          under: PAST,
          open,
          draw: () => this.decisions(t, lately, width, underRows(this.reads.docs.length ? "heading" : "line")),
        },
      ];
    this.laid = [];
    let rows = null;
    if (made || lately.length || going?.length) {
      if (split) rows = all.flatMap(({ draw }) => draw());
      else rows = motion?.underLines(all) ?? all.flatMap(({ under, open, draw }) => (under && !open ? [] : draw()));
    }
    Object.assign(this.past, { rows, laid: this.laid, split });
    this.laid = laid;
    return rows;
  }
  // A draft stays in the list on both trips. Fold the rows on either side on the same clock, each from
  // its own measured height. A single fold would take the whole list's height before the first draft.
  aroundDrafts(rows) {
    const { laid } = this.past,
      out = [];
    let room = this.motion.tallest(PAST);
    for (let i = 0; i < rows.length;) {
      const start = i;
      while (i < rows.length && (laid[i].under || laid[i].past)) i++;
      if (i > start) {
        const id = `${PAST}-part-${out.length}`,
          part = this.motion.part(PAST, id, true),
          tall = Math.min(room, this.tall(laid.slice(start, i)));
        this.motion.sizes.set(id, tall);
        const inside = v_flex()
          .id(`${id}-rows`)
          .w_full()
          .flex_none()
          .map(part.inside)
          .map(part.fades)
          .children(rows.slice(start, i));
        out.push(v_flex().id(id).w_full().flex_none().map(part.box).child(inside));
        room -= tall;
      }
      if (i < rows.length) {
        room = Math.max(0, room - this.tall([laid[i]]));
        out.push(rows[i++]);
      }
    }
    return out;
  }
  // How many: today's, yours and those decided for you, with what of an earlier day can still be changed.
  pastHeading(t, width, inCard = false) {
    const open = this.looking(),
      { made, both = 0 } = this.past;
    const flip = (cx) => {
      this.opensDecided(!open);
      if (!inCard) {
        this.past.scroll = ScrollHandle.new();
        // After opening around a draft (or restoring an open list), no single box measured the whole list.
        const { laid } = this.past,
          from = laid.length && laid.every(({ id }) => this.heights.has(id)) ? this.tall(laid) : null;
        // A full Decided list pushes Agents down nearly 200px. Start slowly so a late first frame
        // doesn't move it half that distance in one step.
        motionOf(t)?.fold(PAST, !open, cx, from, false, true);
      }
      // One of those that's open closes with them.
      const { groups, live } = this.answers();
      if (
        open &&
        groups.some((group) => group.asks.some((ask) => live.has(ask) && this.answering.opened === idOf(group, ask)))
      ) {
        this.shuts(cx);
        this.answering.opened = null;
      }
      this.cards.reset();
      cx.notify();
    };
    return dayHeading(t, "decided", DECIDED, {
      count: here(decidedOn(this.allDecided), projectIn).length + made - both,
      tells: (many) => made > 0 && `${made < many ? `${made} ` : many > 1 ? "all " : ""}for you`,
      note: this.goingSays(),
      width,
      closed: !open,
      onClick: flip,
      icon: SECTION_ICONS.decided,
      all: (cx) => this.leave(cx, () => run("tc-docs.activity=decided")),
    });
  }

  // What's slow to arrive, in place of today's count, longest words first. It needs nothing from you, so it's said among what you
  // decided and "Nothing needs you" stays.
  goingSays() {
    const { going = [] } = this.past,
      [{ group, asks } = {}] = going,
      said = going.reduce((sum, { comments = 0 }) => sum + comments, 0),
      many = said + going.reduce((sum, { asks }) => sum + asks.length, 0),
      things = !said ? "answer" : said === many ? "comment" : null,
      short = `${many} on the way`;
    if (!many) return [];
    if (going.length > 1) return [`${things ? count(many, things) : many} are on their way`, short];
    const which = (!said && this.answering.tagsOf(asks)) || (many === 1 ? `Your ${things}` : count(many, things));
    return [
      `${which} ${many === 1 ? "is on its" : "are on their"} way to ${called(group.to.name, group.to.address)}`,
      short,
    ];
  }

  // What waits on you, by name, in the list's order. `calls` is what to say of a session that stopped for you.
  waitingIn(answers, calls = (name) => name) {
    return [
      ...answers.missed,
      ...[answers.only, ...answers.stopped].filter(Boolean).map((k) => calls(k.name)),
      ...answers.waiting.map((ask) => ask.title),
      ...answers.docs.map((doc) => doc.title),
      ...answers.requests.map((ask) => ask.title),
    ];
  }

  // With a project selected, quiet rows outside it have no "elsewhere" line. Leave the check free to unfold.
  listedHere(answers) {
    if (!listed(answers)) return false;
    const project = projectShown();
    if (!project || answers.older || answers.comments.length) return true;
    const belongs = (item) => isHere(this.projectOf(item), project);
    return (
      [...answers.live, ...answers.aside].some((ask) => belongs({ ask })) ||
      answers.shown.some(({ asks }) => asks.some((ask) => belongs({ ask }))) ||
      [...answers.away, ...answers.settled, ...answers.checked].some((request) => belongs({ request }))
    );
  }

  // Each thing that waits on you, by its row in the list and whose it is. Its project doesn't matter, as it doesn't to the number over them.
  waitRows(answers) {
    const groupOf = new Map(answers.groups.flatMap((group) => group.asks.map((ask) => [ask, group]))),
      asked = toldKept(DOC_QUESTIONS) ?? [],
      whose = (path, name, address) => {
        const its = this.owner(path, name, address);
        return {
          key: its.address ?? its.name.toLowerCase(),
          name: called(its.name, its.address),
          app: hasMark(its.app) ? its.app : null,
        };
      };
    return [
      ...[answers.only, ...answers.stopped].filter(Boolean).map(({ address, name, app = null, row }) => ({
        row: `stopped ${address}`,
        who: { key: address, name, app: row ? withAnimal(programOf(row), address) : hasMark(app) ? app : null },
      })),
      ...answers.waiting.map((ask) => {
        const group = groupOf.get(ask);
        return { row: rowOf(group, ask), who: whose(ask.path, ask.who, ask.boardKey ? null : group.to.address) };
      }),
      ...answers.requests.map((ask) => ({ row: requestKey(ask), who: whose(null, ask.by || "HQ") })),
      ...answers.docs.map((doc) => {
        const to = asked.find(({ path }) => path === doc.path)?.to;
        return { row: `doc ${doc.path}`, who: whose(doc.path, to?.name, to?.address) };
      }),
    ];
  }
  // Those with room under the number, one under the other. Resting on one has the list beside it light what it asks, and a press opens that.
  facesUnder(t, answers) {
    this.askers = askersOf(this.waitRows(answers), this.askers, this.over);
    this.faces = facesIn(this.askers.length, this.split.facesRoom());
    const { shown, more, tall } = this.faces;
    const face = (who) => {
      const id = `inbox-face-${who.key}`;
      return h_flex()
        .id(id)
        .w(RAIL_W)
        .h(FACE_CELL)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(lookOf(t).corner)
        .cursor_pointer()
        .accessibility_label(`${who.name} waits on you`)
        .map(lights(t, id))
        .on_hover((on, cx) => this.faceTo(on ? who.key : null, who.key, cx))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.openFace(who, cx);
        })
        .child(appIcon(who.app, FACE, t));
    };
    return {
      tall,
      kids: [
        ...this.askers.slice(0, shown).map(face),
        ...(more
          ? [
              h_flex()
                .h(MORE_TALL)
                .flex_none()
                .items_center()
                .map(textStyle.label)
                .text_size(typeSize.small)
                .text_color(t.needs_words)
                .child(figures(`+${more}`, typeSize.small)),
            ]
          : []),
      ],
    };
  }
  // A pointer on its way to the list crosses others, so one counts only once it has rested. Its rows stay lit as long again after it has gone.
  faceTo(key, from, cx) {
    if (!key && this.facing !== from) return;
    this.facing = key;
    cx.timer.after(PEEK_MS, (cx) => {
      if (this.facing !== key || this.faced === key || !this.card.open) return;
      Object.assign(this, { faced: key, turnsToFace: key !== null });
      cx.notify();
    });
  }
  // Does what a press on its first row does: goes to one that stopped, and opens what one asks. The rest it shows, lit.
  openFace({ key, rows: [first] }, cx) {
    if (!first) return this.showCard(true, cx);
    const answers = this.answers(),
      stopped = [answers.only, ...answers.stopped].find((one) => one && `stopped ${one.address}` === first);
    if (stopped) {
      const { row, address } = stopped;
      this.peeks.sweeps(); // Or the list would come back over where you went, as the pointer hasn't moved.
      return this.leave(cx, () => (row ? this.cloudClicks.press(row, cx, goTo) : goTo(address)));
    }
    this.showCard(true, cx);
    this.faced = key;
    const found = answers.groups
      .flatMap((group) => group.asks.map((ask) => ({ group, ask })))
      .find(({ group, ask }) => rowOf(group, ask) === first);
    if (found && opens(found.ask)) this.openAsk(found, cx);
    else {
      this.card.first = this.answering.opened = null; // It had opened the first question, which is somebody else's.
      this.reveal = first;
    }
  }
  // The rows of the one that's rested on, for the list to light.
  facedRows() {
    return this.card.open ? (this.askers.find(({ key }) => key === this.faced)?.rows ?? []) : [];
  }

  // The folded sidebar's: how many wait on you, as its heading and Home count them, or the heading's dot when only an answer that
  // was never sent is left. Pointing at it opens them beside it, and a press does with the keyboard in there, to stay. Once nothing waits
  // the same heading tells whether it's clear. Even with no count the list can have rows.
  rail(t, cx) {
    this.sessions = this.agents(); // The first draw can need a row's project before the list has ever opened.
    const answers = this.answers(),
      names = this.waitingIn(answers, (name) => `${name} needs you`),
      many = answers.open + answers.requests.length;
    this.reads.look(t, answers);
    const { card, peeks } = this,
      quiet = this.quiet(answers),
      clear = quiet?.kind === "clear",
      // The count leaves out quiet rows like Set aside, picks and older docs. They still open the same list.
      hasRows =
        names.length > 0 ||
        this.listedHere(answers) ||
        this.reads.docs.length > 0 ||
        (this.picks.shown.length > 0 && this.pickRows(answers.shown).length > 0) ||
        this.decided(answers).length > 0,
      count = many
        ? div()
            .text_size(typeSize.body)
            .map(textStyle.emphasis)
            .text_color(t.needs_count)
            .child(figures(many, typeSize.body))
        : needsDot(t);
    motionOf(t)?.forget(LIST);
    // It stays until the last one has shown its check and gone, and while the pointer holds one that was taken back.
    if (card.peek && !peeks.shows(PEEK) && peeks.hand.last?.id !== PEEK) this.shut();
    const comes = !card.open && peeks.shows(PEEK);
    if (comes)
      Object.assign(card, {
        open: true,
        peek: true,
        up: true,
        held: false,
        without: 0,
        look: !answers.open,
        folds: false,
      });
    this.cards.standIn(card.peek ? peeks : null);
    const more = names.length ? this.facesUnder(t, answers) : null;
    if (!more) Object.assign(this, { askers: [], faces: facesIn(0, 0) });
    if (!card.open) this.faced = null;
    else if (comes) Object.assign(this, { faced: this.facing, turnsToFace: this.facing !== null }); // In the list's first draw, with no second one.
    if (this.turnsToFace && this.facedRows().length) this.reveal = this.facedRows()[0];
    this.turnsToFace = false;
    let rows = card.open ? this.rows(t, cardAs(), true, cx) : null;
    if (
      card.open &&
      !names.length &&
      !answers.settled.length && // With its Undo.
      !((card.look || card.folds) && rows.length) &&
      !this.leaves.length &&
      !this.split.still.of("inbox")?.length
    )
      this.shut();
    if (!card.open) {
      this.reveal = rows = null;
      this.leaves = [];
      motionOf(t)?.forget(CARD_LIST);
      this.split.still.drew("inbox", null);
    }
    const countFill = inboxCountFill(t),
      change = railChange(t, "inbox", peeks, card.open ? t.popover : names.length ? countFill : t.chrome);
    let cell;
    if (names.length) {
      cell = railCell(t, "answer-count", "", count, card.open && grown(t), more)
        .accessibility_label(`${TITLE}: ${firstFew(names)}`)
        .when(!card.open, (el) => el.bg(countFill));
    } else if (answers.late.length && !card.open) {
      const says = answers.late
        .map((one) => this.lateSays(called(one.group.to.name, one.group.to.address), one))
        .join(" ");
      cell = railCell(t, "answer-late", says, svg(CLOCK).size(GLYPH).text_color(t.muted));
      if (!hasRows) return cell.on_click(() => goTo(answers.late[0].group.to.address)).map(change);
    } else {
      if (!quiet && !hasRows && !card.open) return null; // Still being read.
      const label = clear ? "Inbox: nothing needs you" : (quiet?.says ?? TITLE),
        mark = clear ? CHECK : quiet ? "mods/tc-side/triangle-alert.svg" : SECTION_ICONS.inbox,
        color = clear ? t.finished : quiet ? t.wrong : t.muted;
      cell = railCell(
        t,
        clear ? "answer-clear" : "rail-inbox",
        card.open || hasRows ? "" : label,
        svg(mark).size(GLYPH).text_color(color),
        card.open && grown(t),
      ).accessibility_label(label);
      if (!card.open && !hasRows) return cell.on_click(() => unfold()).map(change);
    }
    if (!card.open || card.peek)
      return peeks
        .list(
          PEEK,
          cell.on_click((_e, cx) => this.showCard(true, cx)),
          "top_left",
          (over, up) => (rows ? this.answerCard(t, rows, cx, { over, up }) : div()),
          { beside: RAIL_W, motion: t.motion },
        )
        .map(change);
    // Its cell takes no press while it's open: that's one beside the card, which shuts it.
    const hung = Popover.new("answer-card")
      .anchor("top_left")
      .open(true)
      .track_focus(card.handle)
      .on_open_change((open, cx) => {
        // A press on what's beside it, the picture or the card of one of its rows, isn't one that leaves it.
        if (open || this.beside) return;
        const tips = this.motion?.tips,
          preview = tips?.activePreview;
        if (preview) {
          preview.closeRequested(cx, tips);
          return;
        }
        if (!this.cards.occupied) this.showCard(false, cx);
      })
      .trigger(div().size_full())
      .content(this.answerCard(t, rows, cx));
    return div()
      .relative()
      .flex_none()
      .child(cell)
      .child(div().absolute().top(0).left(RAIL_W).w(0).h(0).child(hung))
      .map(change);
  }

  showCard(open, cx) {
    const { card, answering } = this,
      was = card.peek;
    this.peeks.reset();
    if (!open) this.shut();
    else {
      const now = this.answers(),
        // One that was decided for you is in Decided, so that's open with it.
        // One left open from before gives way to what waits.
        isMade = now.groups.some((group) =>
          group.asks.some(
            (ask) =>
              now.live.has(ask) &&
              answering.opened === idOf(group, ask) &&
              (!now.waiting.length || this.reveal === rowOf(group, ask)),
          ),
        );
      // What you decided is what it's opened for with nothing waiting.
      Object.assign(card, {
        open,
        peek: false,
        up: was,
        held: false,
        without: 0,
        look: isMade || (was ? card.look : !now.open),
        folds: was && card.folds,
      });
      cx.timer.after(NEXT, (cx) => {
        card.up = true;
        if (!this.own.focused) card.handle.focus();
        cx.notify();
      });
      // The first question left is open from the start, since answering it is what the card is for.
      const { groups, live } = this.answers(),
        left = new Map(
          groups.flatMap((group) =>
            here(group.asks, (ask) => this.projectOf({ ask }))
              .filter((ask) => opens(ask) && !answering.shown(group, ask).sent && !live.has(ask))
              .map((ask) => [idOf(group, ask), rowOf(group, ask)]),
          ),
        );
      if (left.size && !isMade && !left.has(answering.opened)) card.first = answering.opened = [...left.keys()][0];
      if (!isMade) this.reveal = left.get(answering.opened) ?? null; // The list is where it was scrolled to last time.
    }
    cx.notify();
  }
  // The question it opened by itself closes with it, or the open sidebar would show one you never opened.
  shut() {
    const { card, answering } = this;
    if (card.first && answering.opened === card.first) answering.opened = null;
    Object.assign(card, { open: false, peek: false, up: true, first: null });
    this.cards.reset();
    this.on.delete("folded");
    this.split.still.here.delete("folded"); // Nor what a card that closes takes with it.
  }
  // From the part's timer, as an open menu is (shared/menu.js): one that lost the keyboard was left behind, like by a
  // switch to another tab.
  closeIfLeft(cx) {
    // The card takes the pointer from the list, which holds still all the same: the card is beside its row and would move with it.
    // For a pointer only lying there it lets go after a while.
    if (this.on.has("card") && window()?.active && (this.asking || Date.now() - this.cardAt < READ_MS))
      this.split.still.moves("inbox");
    if (this.asking && (this.asking.from !== tabNow() || this.cards.unused)) this.cardDone(cx);
    const { card } = this;
    if (card.peek && this.peeks.unused) this.peeks.hide(cx);
    if (!card.open || card.peek || this.beside) return;
    // Nor is one in the card of a row, which takes the keyboard from it. It's back once for each press, or nothing else could have it.
    if (this.cards.takePress(this.motion?.tips?.activePreview)) {
      if (!this.own.focused) card.handle.focus();
      return;
    }
    // Going to another window takes the keyboard from it too, and that's no reason to close what you're writing in. Herdr says
    // it's gone just before the window is behind, and back just after it's in front, so one look without it isn't enough.
    if (card.handle.is_focused() || this.own.focused || this.notes.own.focused) {
      card.held = true;
      card.without = 0;
    } else if (window()?.active === false) card.without = 0;
    else if (card.held && ++card.without > 1) this.showCard(false, cx);
  }
  // Goes to what a row is about, which its card or the folded sidebar's would cover.
  leave(cx, go) {
    this.cards.hide(cx);
    go();
    if (this.card.open) this.showCard(false, cx);
  }
  // Nor does a menu show over either.
  clears(t, cx) {
    this.leave(cx, () => {});
    putOut(t, cx);
  }

  // `over` hears the pointer on it while that alone has it open, and `up` is whether it's all the way in.
  answerCard(t, rows, cx, { over = null, up = this.card.up } = {}) {
    const { card, split } = this,
      most = grownRoom(Math.min(split.spaces, split.spacesMost())) - ROW - 2 * CARD_PAD,
      high = inboxTall(this.faces);
    if (this.reveal) this.scrollTo(cx, card.rows.scroll);
    return grownCard(
      t,
      pop(v_flex(), up, { left: -6 })
        .id("answer-card-inside")
        .min_h(high)
        // A press takes the keyboard to what tracks it, and while it's only pointed at that stays in the terminal.
        .when(!card.peek, (el) => el.track_focus(card.handle))
        .on_hover((on, cx) => {
          over?.(on, cx);
          this.pointed(on, cx, "folded");
        })
        .on_mouse_move((_e, cx) => {
          this.split.still.moves("inbox");
          this.split.still.rests("folded", true, cx);
        })
        // A dictation is for the chat, unless a box in here took it.
        .map(
          panelKeys(t, (e, cx) => {
            if (pastes(e, cx)) this.showCard(false, cx);
          }),
        ),
      high,
    )
      .child(this.heading(t, cardAs(), true))
      .child(card.rows.draw(t, "answer-card-list", most, rows));
  }

  folded(answers = this.answers()) {
    return listed(answers) && localStorage.getItem(FOLDED) === "true";
  }

  // Folded, it opens again for what wasn't in it by then (stays-shut.js), though not under the pointer. While HQ is closed nothing says whether a
  // question of its is still asked, so those are no news once it's back.
  opensAgain(cx) {
    const hq = hqTerminal();
    if (
      loading() ||
      (hq && this.board === undefined) ||
      this.split.still.over.size ||
      localStorage.getItem(FOLDED) !== "true"
    )
      return;
    // Cloud ids stay in this window. Remember a departure too, since the same session can ask again.
    const answers = this.answers(),
      ids = answers.cloud.map(({ address }) => address),
      newCloud = this.foldedCloud && ids.some((id) => !this.foldedCloud.includes(id));
    this.foldedCloud = ids;
    if (!listed(answers)) return;
    const needs = needsIn(answers);
    let had = null;
    try {
      had = JSON.parse(localStorage.getItem(HAD));
    } catch {}
    const isKnown = (names) => names.some((name) => had.includes(name)),
      left = Array.isArray(had)
        ? staysShut(
            [...new Set([...had, ...needs.filter(isKnown).flat()])], // Under every name it has by now.
            needs.flat(),
            (key) => (hq ? !/^request /.test(key) : /^(?:agent|doc) /.test(key)),
          )
        : needs.flat();
    if (left && !newCloud) {
      if (JSON.stringify(left) !== JSON.stringify(had)) localStorage.setItem(HAD, JSON.stringify(left));
      return;
    }
    localStorage.setItem(FOLDED, "false");
    this.motion?.fold(ALL, true, cx, this.tall());
    cx.notify();
  }

  // `all` is for the card, which has no folding.
  rows(t, width, all = false, cx = null) {
    this.laid = [];
    this.heights = all ? this.card.heights : this.sizes; // The card's rows wrap at its own width.
    // This computer's first, then the newest, so a name two sessions share goes to the likelier one.
    this.sessions = this.agents();
    const list = (this.list = all ? CARD_LIST : LIST),
      motion = motionOf(t);
    this.moves = motion; // For a press, which moves what was drawn last.
    const answers = this.answers();
    this.lead = this.widest(answers);
    const missed = [...this.missed(t), ...this.leftOvers(t)];
    this.top = missed; // The list has them over its fold, so they show while that's closed.
    // Folded to its heading, all it still has is what Decided under it lists. What changed meanwhile is just there as it opens.
    const isShut = !all && this.folded() && !motion?.folds.has(ALL);
    const isPressed = isShut !== this.wasShut;
    if (isPressed) motion?.forget(list);
    this.wasShut = isShut;
    const { stopped: many, only, shown, docs, requests, settled, checked, away: later } = answers,
      { older, comments, live, aside } = answers,
      stopped = all && only ? [only] : many,
      place = (item) => this.projectOf(item),
      away = elsewhere(this.waits(answers), place); // The card's heading has no words of its own to press.
    this.usual = usualIn(this, "inbox", this.waits(answers).map(place));
    const asks = shown.flatMap((group) =>
        group.asks.map((ask) => {
          const rests = live.has(ask) ? "live" : aside.has(ask) ? "aside" : null;
          return { key: rowOf(group, ask), group, ask, ...(rests && { rests }) };
        }),
      ),
      are = (what) => asks.filter(({ rests = null }) => rests === what);
    const { open: opened } = this.picks,
      underLine = ({ rests, under }) => (rests === "pick" ? (under ?? null) : (rests ?? null)),
      isOpen = { live: this.looking(), aside: this.asides };
    this.pickItems = pickItems(this.pickRows(shown), { has: (key) => this.isOut(key, opened.has(key)) });
    const lives = here(
        are("live")
          .toSorted((a, b) => (Number(b.ask.id) || 0) - (Number(a.ask.id) || 0)) // The newest first, since the numbers go up.
          .map((item) => ({ ...item, rests: "live" })),
        place,
      ),
      items = (isPressed ? (all) => all : (all) => this.asHeld(all))(
        // Your own press shows or hides all at once.
        isShut
          ? lives
          : [
              ...here(
                [
                  ...stopped.map((agent) => ({ key: `stopped ${agent.address}`, agent })),
                  ...are(null).filter(({ group }) => !group.again),
                  ...[...requests, ...settled, ...checked]
                    .sort((a, b) => a.number - b.number) // One you settle stays where it was.
                    .map((request) => ({ key: requestKey(request), request })),
                  ...comments.map((talk) => ({ key: talkOf(talk), talk })),
                  ...docs.map((doc) => ({ key: `doc ${doc.path}`, doc })),
                  // A pick opened to be changed takes the place of its quiet row.
                  ...are(null).filter(({ group }) => group.again),
                ],
                place,
              ),
              // pickRows filtered these before grouping. A line of several has no project of its own.
              ...this.pickItems.map((item) => ({ ...item, rests: "pick" })),
              ...here(
                [
                  // What waits on nobody, under a line of its own.
                  ...are("aside"),
                  ...(this.isOut("aside", this.asides) ? later : []).map((request) => ({
                    key: requestKey(request),
                    request,
                    rests: "aside",
                  })),
                ],
                place,
              ),
              ...lives,
            ],
      );
    this.pastPressed = false;
    // One that's no longer asked, or that was set aside, only keeps its place.
    this.inSight = new Set(items.flatMap(({ key, gone }) => (gone || this.notShown.has(key) ? [] : [key])));
    // What you answered shows its check until the pointer is off the sidebar's lists and their cards, however long it rests. Leaving moves
    // everything under it, and a click on the next one's A landed on its B. Anything else that was dealt with waits until the list lets go.
    const { still } = this.split,
      held = (item) => {
        const { ask, rests: its } = item;
        if (its === "aside" && !this.asides) return 0; // You closed them.
        if (its === "live" && !isOpen.live && !this.isSettled(item)) return 0;
        if (its === "pick") return 0; // Those hold by themselves (picks.js).
        const rests = ask && still.resting;
        if (rests) still.waits = true;
        return rests || still.of("inbox") ? Infinity : 0;
      },
      isSame = this.shownOf === projectShown(),
      drawn = motion
        ? motion.leaving(list, items, cx, {
            done: (item) => this.isSettled(item),
            held,
            seen: SEEN_IN_A_ROW,
            // Closed with their line, they've gone with it.
            stays: (item) => {
              const line = underLine(item);
              return Boolean(line) && !(isOpen[line] ?? opened.has(line)) && !this.isSettled(item);
            },
            // What you press for is just there, like what's under a line you open and another project's.
            comes: !loading() && isSame && (({ rests }) => !rests),
            // HQ or its doc wrote it another way, and it stays where it is.
            goesOn: (was, now) =>
              Boolean(was.ask && now.ask) && this.answering.heir(was.ask, [{ asks: [now.ask] }]) === now.ask,
          })
        : items.map((item) => ({ item, open: true, done: false }));
    this.shownOf = projectShown();
    // With what still shows its check, so one that didn't go takes its own row back while the list holds still.
    still.drew(
      "inbox",
      drawn.filter(({ open }) => open).map(({ item }) => item),
    );
    if (!all) {
      const needs = new Set(this.waits({ ...answers, comments: [] }).flatMap(Object.values)); // What the heading's number counts.
      this.openRow = drawn.find(({ item: { group, ask, request } }) =>
        ask ? this.answering.opened === idOf(group, ask) : request && this.todo === request.number,
      )?.item.key;
      this.counted = new Set(
        drawn
          .filter(
            ({ item, open, done }) => open && !done && needs.has(item.agent ?? item.ask ?? item.request ?? item.doc),
          )
          .map(({ item }) => item.key),
      );
    }
    const before = new Set(this.leaves.map(({ key }) => key));
    this.leaves = drawn.filter(({ going }) => going).map(({ item }) => item);
    for (const item of this.leaves) if (!before.has(item.key)) this.left(item, motion, cx);
    // One on its way out keeps its room till it's gone.
    this.lead = Math.max(
      this.lead,
      ...drawn.map(({ item }) => idBesideIcons(item.ask?.id ?? (item.doc && idsOf(item.doc)[0]))),
    );
    Object.assign(this.past, { lately: this.decided(answers), going: answers.going });
    // One whose row is still here says it there.
    const inRows = new Set(drawn.map(({ item }) => item.key)),
      late = answers.late
        .map((one) => ({ ...one, asks: one.asks.filter((ask) => !inRows.has(rowOf(one.group, ask))) }))
        .filter(({ asks, comments }) => asks.length || comments);
    const { lately } = this.past;
    const now = Date.now(),
      room = width - SIDES_PX - INDENT_PX;
    const row = (id, el, more) => el && this.lay(id, el, more);
    // In a fold of its own, so it's one thing from before it leaves until it has. Its measured height has the space above it then.
    const folds = (id, open, draw, more = {}) =>
      motion
        ? motion.folded(`${list}-${id}`, open, () => [draw()]).map((el) => this.lay(id, el, { ...more, margin: 0 }))
        : [row(id, draw(), more)];
    const firstLive = drawn.findIndex(({ item }) => item.rests === "live"),
      firstAside = drawn.findIndex(({ item }) => item.rests === "aside"),
      put = here([...[...aside].map((ask) => ({ ask })), ...later.map((request) => ({ request }))], place).length,
      // One you answered there is still in sight for a moment, with its check.
      isAside = new Set([
        ...answers.groups.flatMap((group) =>
          group.asks.filter((ask) => aside.has(ask)).map((ask) => rowOf(group, ask)),
        ),
        ...later.map(requestKey),
      ]),
      goes = drawn.filter(({ item }) => item.rests === "aside" && !isAside.has(item.key)).length,
      asideLine = () => row("set-aside", this.setAsideLine(t, put + goes), { rests: true, margin: HEADING_BOTTOM }),
      // How many were decided for you, with those you answered just now while they still show their check. The first and the last come and
      // go as a row does, not under the pointer.
      isLive = new Set(
        answers.groups.flatMap((group) => group.asks.filter((ask) => live.has(ask)).map((ask) => rowOf(group, ask))),
      ),
      decided =
        here(
          [...live].map((ask) => ({ ask })),
          place,
        ).length + drawn.filter(({ item }) => item.rests === "live" && !isLive.has(item.key)).length,
      hasMade = firstLive >= 0 || (still.of("inbox") ? this.past.made : decided) > 0,
      pastLine = () =>
        this.lay("decided-heading", this.pastHeading(t, width, true).mb(HEADING_BOTTOM), {
          margin: HEADING_BOTTOM,
          past: true,
        });
    if (!hasMade !== !decided) still.waits = true;
    // One you changed is in the log as yours while its row still shows its check, and counts once.
    this.past.both = drawn.filter(
      ({ item: { rests, key, ask } }) =>
        rests === "live" &&
        !isLive.has(key) &&
        decidedOn(this.allDecided).some((one) => isAsk(one, ask) && !isAnothers(one, ask)),
    ).length;
    this.past.made = hasMade ? decided || this.past.made : 0;
    // The last row of each run has the room under it (`underRows` in parts.js), so it folds, and goes, with that row. One on its way out has it
    // only where they all are, so what's under them moves once.
    const ends = new Map(),
      shutAside = put > 0 && firstAside < 0, // Its heading comes right after what waits.
      reads = this.reads.docs.length > 0,
      // What's under the last of what waits, and under the last in Decided. A card has no line at its end.
      end = all ? null : "line",
      afterLast = hasMade || lately.length || this.past.going.length || reads ? "heading" : end,
      afterRun = away || older ? "heading" : afterLast;
    let run = [],
      its = null;
    const endRun = (next = "heading") => {
      const last = run.findLast(({ open }) => open) ?? run.at(-1);
      if (last) ends.set(last.item.key, underRows(next));
      run = [];
    };
    for (const [i, one] of drawn.entries()) {
      const line = underLine(one.item);
      if (one.item.many || line !== its || i === firstAside) endRun();
      its = line;
      if (!one.item.many) run.push(one);
    }
    // What you decided goes on under those decided for you, and a late answer under what waits. A card ends with its last row.
    if (its === "live") {
      if (!lately.length) endRun(reads ? "heading" : end);
    } else if (its || shutAside || !late.length) endRun(shutAside || late.length ? "heading" : afterRun);
    // What went wrong has it too, whether what's next is open or not.
    const first = drawn.find(({ item }) => item.rests !== "live")?.item,
      isOver = !all && this.folded(),
      overHeading = first ? first.many || first.rests === "aside" : shutAside;
    if (missed.length && (isOver || overHeading || (!first && !late.length))) {
      const next = isOver ? afterLast : overHeading ? "heading" : afterRun; // Closed, it has none of what comes before Decided.
      this.heights.set("top-end", underRows(next));
      missed.push(this.lay("top-end", rowsEnd("top", next)));
    }
    let drafts;
    const lit = all ? this.facedRows() : [];
    const waits = (ask) => (drafts ??= new Set(answers.groups.flatMap((one) => this.answering.waiting(one)))).has(ask);
    const lines = (draw) => ({ under: null, open: true, draw: () => [draw()] }),
      listed = drawn.flatMap(({ item, open, done }, i) => {
        const { agent, group, ask, request, talk, doc } = item,
          rests = Boolean(item.rests);
        const over = i === firstAside ? [lines(asideLine)] : [];
        // An answer that waits for its Send, and one that shows its check, stay as their line closes.
        const line = underLine(item),
          shut = Boolean(line) && !(isOpen[line] ?? opened.has(line)),
          isKept = (shut || (line === "live" && motion?.folds.has(PAST))) && (done || (ask && waits(ask))),
          under = line && !isKept ? (line === "live" ? PAST : this.under(line, list)) : null;
        const its = () =>
          folds(
            item.key,
            open,
            () => {
              // What one that waits for its draw keeps free, so what's under it stays put. An open question's height has its choices too.
              const tall = this.heights.get(item.key);
              const isOpen = ask ? this.answering.opened === idOf(group, ask) : request && this.todo === request.number;
              this.standing = tall && !isOpen ? tall - (ends.get(item.key) ?? 0) : null;
              const its = () =>
                item.rests === "pick"
                  ? this.pickedRow(t, item, room)
                  : agent
                    ? this.stoppedRow(t, agent, done)
                    : ask
                      ? this.question(
                          t,
                          group,
                          ask,
                          room,
                          done && item.answer,
                          item.gone,
                          item.rests === "aside" && !done,
                        )
                      : request
                        ? requestRow(this, t, request, room - this.lead + ICON, {
                            done,
                            gone: item.gone,
                            leaves: !open,
                            check: request.check,
                            away: item.rests === "aside" && !done,
                          })
                        : talk
                          ? this.comments(t, talk, room, done)
                          : this.doc(t, doc, now, room - this.lead + ICON, done);
              try {
                const el = its().when(all && lit.includes(item.key), (row) =>
                  row.rounded(lookOf(t).corner).bg(t.hover),
                );
                this.notShown.delete(item.key);
                return el.when(ends.has(item.key), (row) => row.mb(ends.get(item.key)));
              } catch (e) {
                return this.cantShow(t, item, e);
              }
            },
            {
              margin: (ends.get(item.key) ?? 0) + (item.many ? HEADING_BOTTOM : 0),
              rests,
              under,
              end: ends.get(item.key) ?? 0,
            },
          );
        return [...over, { under, open: !shut, draw: its, isMade: item.rests === "live" }];
      }),
      waiting = listed.filter(({ isMade }) => !isMade);
    this.past.lives = listed.filter(({ isMade }) => isMade);
    if (isShut) return [];
    const ending = (id, el, isLast = true) =>
      row(id, isLast ? el.mb(underRows(afterLast)) : el, { margin: isLast ? underRows(afterLast) : 0 });
    return [
      ...(all ? missed : []),
      ...(motion ? motion.underLines(waiting) : waiting.flatMap(({ draw }) => draw())),
      ...(shutAside ? [asideLine()] : []),
      ...late.map((one, i) =>
        row(
          `late-${one.group.id}`,
          this.lateRow(
            t,
            one,
            room,
            !late.slice(0, i).some(({ group }) => group.to.address === one.group.to.address),
          ).when(i === late.length - 1, (el) => el.mb(underRows(afterRun))),
          { margin: (i || !drawn.length ? 0 : APART) + (i === late.length - 1 ? underRows(afterRun) : 0) },
        ),
      ),
      ...(away ? [ending("elsewhere", this.away(t, away), !older)] : []),
      ...(older ? [ending("older", this.older(t, older))] : []),
      // In the card it goes on under what waits, in one list.
      ...(all && (hasMade || lately.length || this.past.going.length) ? [pastLine()] : []),
      ...(all ? this.past.lives.filter(({ under }) => !under || isOpen.live).flatMap(({ draw }) => draw()) : []),
      ...(all && isOpen.live ? this.decisions(t, lately, width, underRows(reads ? "heading" : null)) : []),
      ...(all ? this.reads.inCard(t) : []),
    ];
  }
  // In place of a row that a bug keeps from being drawn, so the others still are (2026-12-25: one took the whole Inbox down).
  cantShow(t, { key, ask }, e) {
    if (!this.notShown.has(key)) console.error(`a row of the Inbox couldn't be drawn, ${key}: ${e?.message ?? e}`);
    this.notShown.add(key);
    this.inSight.delete(key); // So Send for all doesn't take it along.
    return div()
      .id(`cant-show-${ask?.id ?? key}`)
      .px(distance.side)
      .py(ROW_PAD)
      .text_color(t.muted)
      .child(`${ask?.id ? `Question ${ask.id}` : "Something"} couldn't be shown here. It still waits for you.`);
  }
  // What waits, and whose project each is.
  waits({ only, stopped, waiting, requests, docs, comments }) {
    return [
      ...[only, ...stopped].filter(Boolean).map((agent) => ({ agent })),
      ...waiting.map((ask) => ({ ask })),
      ...requests.map((request) => ({ request })),
      ...comments.map((talk) => ({ talk })),
      ...docs.map((doc) => ({ doc })),
    ];
  }
  /** @param {{ agent?: { address?: string, row?: { repo?: { repo: string } } }, ask?: { path?: string, who?: string }, talk?: { path: string }, doc?: { path: string }, request?: { by: string } }} of */
  projectOf({ agent, ask, talk, doc, request }) {
    if (request) return askIn(request);
    if (agent?.row) return projectIn({ repo: agent.row.repo?.repo });
    return agent
      ? projectOf(agent)
      : ask
        ? this.owner(ask.path, ask.who).project
        : this.owner((talk ?? doc).path).project;
  }
  // What needs you in the projects that aren't shown, a press from being so.
  away(t, says) {
    return h_flex()
      .id("inbox-elsewhere")
      .h(ROW)
      .px(distance.side)
      .flex_none()
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .text_color(t.muted)
      .gap(distance.icon)
      .map(lights(t, "inbox-elsewhere"))
      .hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => {
        this.split.still.free(cx);
        showOnly(null);
        cx.notify();
      })
      .child(this.start(t, "elsewhere", needsDot(t), false))
      .child(line(says));
  }
  // Where every row's words start, past the widest number there is: also one under a closed line, or one you answered lately, so nothing
  // moves sideways as a line opens or an answer goes.
  widest({ groups, docs }) {
    const ids = [
      ...groups.flatMap(({ asks }) => asks.map(({ id }) => id)),
      ...docs.map((doc) => idsOf(doc)[0]),
      ...this.lately.map(({ id }) => id),
      ...(this.split.still.of("inbox") ?? []).map(({ ask }) => ask?.id), // One taken back keeps its row under the pointer.
    ];
    return Math.max(ICON, ...ids.map((id) => idBesideIcons(id)));
  }
  // `under` is the room under its last row.
  decisions(t, lately, width, under) {
    const now = Date.now(),
      room = width - SIDES_PX - INDENT_PX - (this.lead - ICON);
    return lately.map((one, i) => {
      const above = lately[i - 1],
        along = Boolean(above) && one.entry === above.entry && one.doc === above.doc,
        margin = i === lately.length - 1 ? under : 0;
      return this.lay(`decided ${one.row}`, this.decision(t, one, now, room, along).mb(margin), {
        margin,
        past: true,
      });
    });
  }
  // Whether something that left the list was dealt with, rather than taken back or put elsewhere in it.
  isSettled({ agent, group, ask, request, talk, doc, rests }) {
    if (rests === "pick") return false; // It has its check already.
    if (request) {
      const press = this.settled.settling(request.number);
      return press?.as ? press.as !== "dropped" : !press && this.dealt.has(request.number);
    }
    if (ask?.again && !this.answering.answer(ask).sent) return false; // Kept as it was, and its quiet row is back already.
    // One removed or being edited again wasn't sent.
    if (talk) {
      const { list, drafts } = commentsOn(talk),
        left = this.answering.commented().find(({ key }) => key === talk.key)?.list ?? [],
        its = (all) => all.filter(({ id }) => talk.list.some((one) => one.id === id));
      return its(list).length > 0 && !its(left).length && !its(drafts).length;
    }
    if (agent?.row) return false; // Its state changed. We don't know whether it was answered.
    if (agent)
      return (
        this.sessions.some(({ address }) => address === agent.address) &&
        !needingYou(listedAgents(terminals()), terminals()).includes(agent.address)
      );
    return ask
      ? Boolean(this.answering.shown(group, ask).sent)
      : isDealtWith(doc.path, shared(NEEDS_DOCS), shared(DOC_LIST));
  }
  // As a row starts to leave: what was sent is kept with it, since the board can drop the question while it's still in sight,
  // and its choices close with it.
  left(item, motion, cx) {
    if (item.rests === "pick") return;
    const { group, ask } = item,
      name = item.agent
        ? `stopped-${item.agent.address}`
        : ask
          ? `question-${nameOfAsk(group, ask)}`
          : item.request
            ? `request-${item.request.number}`
            : item.talk
              ? `comments-${item.talk.path}`
              : `needs-${item.doc.path}`;
    if (this.cards.on === name && !this.cards.ending) this.cards.reset(); // Its card would say it still waits. One you answered in fades.
    if (!ask) return;
    item.answer = { ...this.answering.shown(group, ask) };
    if (this.drawnOpen === idOf(group, ask)) motion.fold(`choices-${name}`, false, cx);
  }
  // All it shows that goes by the tab you're in: the docs that are up there, and whether there are spaces to sort agents by. The sidebar
  // draws it at a switch only when this changed, so whatever else in here comes to go by the tab or its panes belongs in it.
  inTab() {
    const paths = pagesIn(focused()?.tab).map((pane) => docShown(pane)?.path);
    return { docs: paths.filter(Boolean), sorts: canGroup() };
  }
  // The docs it leaves out for being up, with only a comment you're still writing in them. A page tells which doc it's on without a write, so
  // the Inbox draws for a turned page only when these are others than it last drew for (main.js).
  leavesOut() {
    const { docs } = this.inTab();
    return this.answering
      .commented()
      .filter(({ path, list }) => !list.length && docs.includes(path))
      .map(({ path }) => path)
      .join("\n");
  }
  // Whether Decided is open: here as you left it, and in the folded sidebar's card by what waits.
  looking() {
    return this.narrow ? this.card.look : this.opensPast;
  }

  // Nothing asks for you, and the last that did has left the list.
  allGone(answers) {
    return (
      this.quiet(answers)?.kind === "clear" &&
      !this.leaves.length &&
      (this.narrow || this.laid.every(({ rests }) => rests))
    );
  }
  // Tells Docs which of the docs' questions wait on nobody, so none of those docs counts as one that needs you.
  sayRests() {
    const { live, aside } = this.answers(),
      now = [...live, ...aside];
    sayAtRest(now.map(({ path, doc, key, id }) => ({ path, key: doc ? key : null, id })));
    // One that's back, or that HQ just marked, moves in the list, which nothing else draws again.
    const said = JSON.stringify([live.size, [...aside].map(nameOfAsked)]);
    if (this.restsSaid !== undefined && said !== this.restsSaid) this.onList(() => {});
    this.restsSaid = said;
    this.sayMade(live);
  }
  // And what was decided for you, for Today and Activity. Not before the log and the board were read, or all of it would be gone and come again.
  sayMade(live) {
    if (!this.knows || !this.sessions || this.board === undefined) return;
    const mine = decidedOn(this.allDecided).length,
      // With HQ away none of its questions are here, and the docs' come a moment after the start.
      isWhole = Boolean(hqTerminal()) === Boolean(this.board?.found) && toldKept(DOC_QUESTIONS) !== undefined,
      sentBack = this.allDecided.filter(({ back }) => back).length,
      said = JSON.stringify([
        [...live].map((ask) => [nameOfAsked(ask), ask.path, this.projectOf({ ask })]),
        mine,
        this.allDecided.length,
        sentBack,
        isWhole,
        new Date().getDate(),
      ]);
    if (said === this.madeSaid) return;
    this.madeSaid = said;
    keepMade(
      [...live].map((ask) => {
        const pick = ask.options.find(({ recommended }) => recommended);
        return {
          id: ask.id,
          title: ask.title,
          says: pick ? pickSays(pick.letter, pick) : "",
          over: ask.options.filter((one) => one !== pick).map((one) => pickSays(one.letter, one)),
          path: ask.path ?? null,
          board: ask.boardKey ?? null,
          project: this.projectOf({ ask }) ?? null,
          ask: ask.key,
          inDoc: ask.inDoc,
          apart: ask.apart || undefined,
        };
      }),
      {
        // One that was sent back is asked again, so it isn't yours yet.
        isYours: ({ board, ask, ...one }) =>
          this.allDecided.some((answer) => !answer.back && isAsk(answer, { ...one, boardKey: board, key: ask })),
        yours: mine,
        isWhole,
      },
    );
  }
  isSameAsk = asksSame;
  // The questions, requests and docs that wait on you, for what tells when one is new (`News` in rings.js). A request that's put back to you is new.
  comes({ groups, waiting, wanted, requests, docs }) {
    return [
      ...groups.flatMap((group) =>
        group.asks
          .filter((ask) => waiting.includes(ask))
          .map((ask) => ({
            key: nameOfAsked(ask),
            title: ask.title,
            who: ask.who,
            address: group.to.address,
            ask,
            path: ask.path,
          })),
      ),
      // One a row here stands for is known too, so it isn't new once that row is answered.
      ...wanted.map((one) => ({
        key: `${requestKey(one)} ${one.went}`,
        title: one.title,
        who: one.by,
        address: /^hq$/i.test(one.by) ? hqTerminal()?.address : oneNamed(one.by),
        request: one,
        // Whether a question or a doc is what this asks for, so it's no news when it comes after.
        isAbout: ({ ask, path }) =>
          Boolean(ask || path) &&
          !uncarded([one], [{ number: ask?.id, path, from: ask?.who, onBoard: Boolean(ask?.boardKey) }]).length,
        isQuiet: !requests.includes(one),
      })),
      // One doc can ask one thing and later another.
      ...docs.map((doc) => ({
        key: `doc ${doc.path} ${doc.ask}`,
        title: doc.ask.replaceAll("`", ""),
        path: doc.path,
      })),
    ];
  }
  // What came in since the last look, which is also taken while the window is out of sight.
  ring(answers) {
    this.rings.look(this.comes(answers), asksSame);
  }
  // The window's title, for the taskbar and Alt+Tab: the number at the heading, or Herdr's own name with none. It's also right behind another
  // app, where you'd read it.
  titles(answers) {
    if (loading() || this.board === undefined) return; // Nothing is known to wait yet.
    const { open, requests } = answers,
      many = open + requests.length;
    if (many === this.titled) return;
    this.titled = many;
    setWindowTitle(many ? count(many, "needs you", "need you") : null);
  }
  // Confetti as the last of several things that need you has left the list and its answer has really gone (confetti.js).
  celebrate(cx) {
    if (!this.persist) return;
    const answers = this.answers(),
      needs = needsAny(answers);
    const items = [
      ...[answers.only, ...answers.stopped]
        .filter(Boolean)
        .map((agent) => ({ key: `stopped ${agent.address}`, agent })),
      ...answers.groups.flatMap((group) =>
        group.asks
          .filter((ask) => answers.waiting.includes(ask))
          .map((ask) => ({ key: rowOf(group, ask), path: ask.path, group, ask })),
      ),
      ...answers.requests.map((request) => ({ key: requestKey(request), request })),
      ...answers.docs.map((doc) => ({ key: `doc ${doc.path}`, path: doc.path, doc })),
    ];
    this.confetti.look({
      items,
      isDealtWith: (item) => this.isSettled(item),
      isSame: asksSame,
      going: this.answering.onWay(),
      needs,
      clear: this.allGone(answers),
      shows: !this.narrow,
    });
    this.known = !loading() && this.board !== undefined;
    this.red = needs;
    this.lights(cx);
    // Home, Docs and the line that says who's stuck until you answer hear of it at once, so none still says what this no longer does.
    const stands = [needs, ...items.map(({ key }) => key)].join("|");
    if (stands === this.stands) return;
    this.stands = stands;
    cx.timer.after(0, () => {
      this.titles(answers);
      this.turned();
    });
  }
  // With the whole sidebar hidden nothing here is drawn, and the row of tabs still has the light.
  lightsAlone(cx) {
    this.known = !loading() && this.board !== undefined;
    this.red = needsAny(this.answers());
    this.lights(cx);
  }
  // The light behind the window: red while something needs you, green for a moment as you settle the last of it, then calm. The moment starts
  // once the window is in sight, or it'd be over before you're back.
  lights(cx) {
    if (!this.known) return; // Or it'd say all is clear while the agents are still being read.
    if (this.red) Object.assign(this, { wasRed: true, settledAt: null });
    else if (this.wasRed && window()?.visible !== false) Object.assign(this, { wasRed: false, settledAt: Date.now() });
    if (this.settledAt && Date.now() - this.settledAt >= LINGERS.light) this.settledAt = null;
    const stands = this.red ? "needs" : this.wasRed || this.settledAt ? "settled" : "calm";
    if (stands !== lightNow()) cx.timer.after(0, () => sayLight(stands));
  }
  // In views of their own, there also before anything plays, so what the pointer pushes draws the confetti and not the Inbox. The
  // glow hangs from the top and the confetti lies at the bottom, with Decided and what's worth a read closed under the heading.
  thrown(t, width) {
    const reads = this.reads.docs.length > 0;
    const box = {
      width,
      high: HEAD_PX + (this.past.rows || reads ? this.pastLeast() + (reads ? this.reads.least() : 0) : END_PX - 1),
      x: SIDES_PX / 2 + ICON / 2, // The middle of the heading's icon, so it has the whole width to fly over.
      y: 1 + FIRST_TOP + ROW / 2,
    };
    this.split.light = LIT;
    const wide = () => div().absolute().left(0).right(0),
      part = (id, at, look, draw) =>
        this.parts.part(t, id, (t, cx) => div().relative().size_full().children(draw(t, cx)), at, { look });
    return [
      part("confetti", wide().bottom(1).h(box.high), this.confetti.looks(box), (t, cx) =>
        this.confetti.draw(t, box, Date.now(), cx),
      ),
    ];
  }

  // A heading like Agents' and Activity's: its icon, its name and a count, and its rows under it. With nothing that needs you it has a check at its
  // end, where an agent that's done has one, and no words: with them it read as one more row, hanging over the others (Tommy, 12/27).
  // In the folded sidebar's list it's the same, but doesn't fold, and it has the words.
  heading(t, width, inCard = false) {
    const answers = this.answers(),
      { groups, open, requests } = answers,
      quiet = inCard && answers.only ? null : this.quiet(answers),
      closed = !inCard && this.folded(),
      clear = !inCard && quiet?.kind === "clear";
    const dot = quiet ? quiet.kind === "agent" : open + requests.length > 0 || answers.missed.length > 0,
      room = width - SIDES_PX - (dot ? DOT_PX : 0);
    const fold = listed(answers)
      ? (cx, e) => {
          // Pressed twice, "Use all recommended" has gone by the second one, which lands here.
          if (this.took && isTwice(e)) return;
          this.took = false;
          localStorage.setItem(FOLDED, String(!closed));
          if (!closed) {
            this.foldedCloud = answers.cloud.map(({ address }) => address);
            localStorage.setItem(HAD, JSON.stringify(needsIn(answers).flat()));
          }
          motionOf(t)?.fold(ALL, closed, cx, this.tall());
          cx.notify();
        }
      : null;
    // The tint and the one dot say that something needs you, so the rows under it are in ordinary colors.
    const el = heading(t, "answer", TITLE, {
      label: t.foreground,
      count: quiet ? 0 : open + requests.length,
      color: t.foreground,
      dot,
      closed: fold && !inCard ? closed : null,
      icon: SECTION_ICONS.inbox,
      onClick: inCard ? null : (fold ?? (quiet?.go ? () => goTo(quiet.go) : null)),
      extra: quiet && !clear && this.quietLine(t, quiet, room),
      end: clear
        ? [
            h_flex()
              .id("inbox-clear")
              .flex_none()
              .child(check(t, CHECK, 0)),
          ]
        : closed
          ? []
          : this.headingEnd(t, groups, open, room),
      says:
        fold && !inCard && !quiet
          ? foldedSays(t, "answer", () => this.waitingIn(answers).map((says) => ({ says, needs: true })), {
              open: !closed,
              fold: ALL,
              room: headRoom(width, TITLE, open + requests.length, dot ? DOT_PX : 0),
              dot: false, // It's by the count.
              gives: true, // Its buttons are there.
            })
          : null,
    });
    if (inCard) return el;
    return el
      .children([onHeading(t, "inbox")].filter(Boolean))
      .mx(distance.side)
      .mt(FIRST_TOP)
      .mb(HEADING_BOTTOM)
      .map(tipOn(t, "section-answer", clear ? CLEAR : null));
  }

  // In the count's place, shorter on a narrow sidebar.
  quietLine(t, { kind, says, or = [], go = undefined, app = undefined }, wide) {
    const clear = kind === "clear",
      room = wide - GAP - (clear ? ICON + 4 : hasMark(app) ? APP_PX : 0);
    const words = [says, ...or].find((some) => !twoLines(`${TITLE} ${some}`, TEXT, room).rest) ?? or.at(-1) ?? says,
      fits = words === says;
    return (
      h_flex()
        .id("inbox-quiet")
        .min_w(0)
        .gap(distance.near)
        .items_center()
        .map(textStyle.detail)
        .when(!fits, (el) => el.map(tipOn(t, "inbox-quiet", says)))
        // It goes to the agent even where a click on the rest of the heading folds the rows.
        .when(Boolean(go), (el) =>
          el.cursor_pointer().on_click((_e, cx) => {
            cx.stop_propagation();
            goTo(go);
          }),
        )
        .when(clear, (el) => el.child(check(t, CHECK, 0)))
        .children(harnessIcon(t, "inbox-quiet", app, true))
        .child(div().min_w(0).truncate().text_color(onLight(t)).child(words))
    );
  }

  // One you answered: its question, then its choices, what you picked behind a check. A click opens its doc at that
  // question, or its entry in Activity when it was asked in no doc. Resting on it shows all of it.
  // `along` is one sent together with the one above, which has said when and from where for both.
  decision(t, one, now, room, along) {
    const { row: key, id, title, doc } = one,
      timed = room >= TIME_FROM && !along,
      time = day(one.at, { now }),
      faint = lookOf(t).faint,
      at = { wide: this.lead, high: LINE_PX, gap: 6 };
    // Its doc's button comes in the time's place, so the title has room beside the wider of the two.
    const ends = Math.max(doc ? ICON : 0, timed ? textPx(time, TEXT) : 0),
      { first, last } = titleLines(title, room, ends && ends + GAP);
    const row = v_flex()
      .id(`decided-${key}`)
      .px(distance.side)
      .py(ROW_PAD)
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, `decided-${key}`))
      .on_click((_e, cx) => this.revisit(one, cx))
      .when(Boolean(doc), (el) =>
        el.on_mouse_down("right", (e, cx) => {
          cx.stop_propagation();
          this.clears(t, cx);
          openMenu(
            e.position,
            { width: 222, height: menuTall(1) },
            { tab: "decided", target: { path: slash(doc), id: one.id ?? one.key, entry: one.entry } },
          );
        }),
      )
      .child(
        h_flex()
          .mb(LINES_GAP)
          .gap(distance.icon)
          .items_start()
          .child(
            div()
              .w(this.lead)
              .flex_none()
              .child(number(t, id ?? "?", faint)),
          )
          // The button and the time end the first line, and the second has their room too.
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .text_color(t.muted)
              .child(
                h_flex()
                  .gap(distance.next)
                  .child(nameWeight(line(first)).flex_1().min_w(0))
                  .children(
                    doc
                      ? [
                          trade(t, `decided-${key}`, timed ? line(time).text_color(faint) : null, {
                            id: `decided-open-${key}`,
                            icon: "mods/tc-docs/file-text.svg",
                            tip: REVISIT,
                            line: LINE_PX,
                            does: (cx) => this.leave(cx, () => this.revisit(one, cx)),
                          }),
                        ]
                      : timed
                        ? [line(time).flex_none().text_color(faint)]
                        : [],
                  ),
              )
              .when(Boolean(last), (el) => el.child(line(last))),
          ),
      )
      .children(choiceRows(t, one, at, line));
    const owner = this.owner(doc && slash(doc), one.by, null),
      card = () =>
        answeredCard(t, one, {
          owner,
          doc: this.docTitle(doc && slash(doc)),
          when: `Answered ${day(one.at, { now, within: true })}`,
        });
    return div()
      .id(`decided-row-${key}`)
      .flex_none()
      .child(this.cards.card(`decided-${key}`, t, row, card, { beside: true }));
  }

  // What the heading offers for all of them at once, where its right side is free. Both stay clear of its name and count. Where the last
  // ends is `headPast`.
  headingEnd(t, groups, open, wide) {
    const room = wide + headPast();
    const all = this.sendAll(
        t,
        (label) => !twoLines(`${TITLE} ${open} ${label}`, TEXT, room - INDENT_PX - 2 * GAP - 2 * SEND_X).rest,
      ),
      free = room - 2 * GAP - INDENT_PX - (all ? all.px + GAP : 0),
      tour = this.tour(t, groups, open, free),
      left = free - (tour ? tour.px + GAP : 0) - 2 * SEND_X;
    // The one that comes as you pick is first, so the others stay where they are.
    return [all?.el, tour?.el, this.recommendAll(t, groups, open, left, Boolean(all || tour))]
      .filter(Boolean)
      .map((el, i, some) => (i === some.length - 1 ? el.mr(-headPast()) : el));
  }
  // The way through a long list: one press, and each question comes up by itself in Docs (shared/tour.js).
  tour(t, groups, open, room) {
    const { waiting } = this.answers(),
      asks = groups.flatMap((group) =>
        group.asks.filter((ask) => waiting.includes(ask) && !this.answering.holds(group, ask)),
      ),
      n = asks.length; // One with a pick you didn't send comes up too.
    if (asks.filter((ask) => !isAnswered(this.answering.answer(ask))).length < TOUR_FROM) return null;
    const label = [`Go through ${n}`, "Go through"].find(
      (words) => !twoLines(`${TITLE} ${open} ${words}`, TEXT, room).rest,
    );
    if (!label) return null;
    // As wide as its words with any digits, so one more or less moves nothing until it has another digit. Room kept for one it doesn't have was a gap.
    const px = Math.ceil(textPx(label.replace(/\d/g, "0"), TEXT)) + 2 * SEND_X;
    return {
      px,
      el: this.headButton(t, "go-through", label, () => {
        this.sharesAhead();
        openTour();
      })
        .w(px)
        .justify_center()
        .map(
          tipOn(t, "go-through", {
            title: "One question at a time",
            lesson: { name: "go-through", under: "Quick ones first" },
          }),
        ),
    };
  }
  // A press in the heading that doesn't fold it. It has a button's fill, since as words alone it read as a label, and is as tall as Send there.
  headButton(t, id, label, press) {
    return lowButton(id, label, t, (cx, e) => !isTwice(e) && press(cx, e), false, SEND_PX).px(SEND_X);
  }
  // Once two or more wait to go, one press sends them all, each session its own, with the comments on their docs. Dimmed while they're on their way.
  sendAll(t, fits = (_label) => true) {
    const waits = this.takes(null, true),
      ready = this.takes(null),
      { along, alone } = this.talks(ready),
      isReady = ready.length + alone.length > 0,
      n = manyOf(ready) || (isReady ? 0 : manyOf(waits)),
      said = countOf([...along, ...alone]);
    if (!isMore(n, along, alone)) return null;
    const long = n ? `${SEND} ${n}${andOf(said)}` : `${SEND} ${count(said, "comment")}`,
      label = fits(long) ? long : `${SEND} ${n + said}`;
    // Who gets what, once for each session.
    const goes = new Map(),
      add = (to, tags) => goes.set(to.address, { to, tags: [...(goes.get(to.address)?.tags ?? []), ...tags] });
    for (const [group, asks] of ready.length ? ready : waits)
      add(group.to, [
        ...asks.map((ask) => `${ask.id ?? ""}${shownLetter(this.answering.answer(ask).pick)}`),
        ...(ready.length ? this.talks([[group, asks]]).along : []).map(({ list }) => count(list.length, "comment")),
      ]);
    for (const { to, list } of alone) add(to, [count(list.length, "comment")]);
    const rows = [...goes.values()].map(({ to, tags }) => ({
      label: called(to.name, to.address),
      mark: appIcon(programAt(to.address), ICON, t),
      value: tags.join(", "),
    }));
    // To one session it's a line, and to more a list of who gets what.
    const tip =
      rows.length > 1
        ? { title: `Sends ${n ? `${count(n, "answer")}${andOf(said)}` : count(said, "comment")}`, rows }
        : `Sends ${rows[0].value} to ${rows[0].label}`;
    return {
      px: textPx(label, TEXT) + 2 * SEND_X,
      el: this.sendButton(t, "send-all", null, { label, sending: !isReady, tip }),
    };
  }
  // The docs' comments that a Send of `parts` takes, as `commented` has them (answering.js): `along` go with an answer to their doc, and
  // `alone` are the others in sight, which only Send for all of them takes, or the one of their own row (`of`).
  talks(parts, of = null) {
    const paths = new Set(parts.flatMap(([, asks]) => asks.map((ask) => ask.path && slash(ask.path)))),
      all = this.answering.commented().filter(({ list }) => list.length);
    return {
      along: all.filter(({ path }) => paths.has(slash(path))),
      alone: all.filter(
        (one) => one.to && !paths.has(slash(one.path)) && (of ? talkOf(one) === of : this.inSight.has(talkOf(one))),
      ),
    };
  }
  // Why it's what's left once the button has taken every recommended choice it takes, or there was none for it. One with nothing to
  // pick says so only beside picks that wait for their Send, since many never have choices. Null for any other.
  leftWhy(ask) {
    const own = ask.alone && ask.options.some((o) => o.recommended);
    if (ask.live || (ask.options.length && !own)) return null; // First, since each row asks this in each draw.
    const { groups, aside } = this.answers();
    if (groups.some((group) => this.answering.leftToRecommend(group).some((one) => !aside.has(one)))) return null;
    if (own) return OWN_ANSWER;
    if (isToDo(ask)) return null; // It has its Done.
    const waits = (one) => this.answering.answer(one)?.pick && !this.answering.answer(one).sent;
    return groups.some((group) => group.asks.some(waits)) ? NO_CHOICES : null;
  }
  // What "g" is in chat: it picks the recommended choice wherever there's no answer yet, and each then has its Send.
  // Not for one that can't be undone, nor for one that waits out of sight until the pointer goes, which would be answered unread.
  recommendAll(t, groups, open, room, beside) {
    const left = groups
        .map((group) => [
          group,
          this.answering.leftToRecommend(group).filter((ask) => this.inSight.has(rowOf(group, ask))),
        ])
        .filter(([, asks]) => asks.length),
      asks = left.flatMap(([, some]) => some);
    const undo = this.untakeAll(t, groups);
    if (!asks.length) return undo;
    const fits = (label, left = room) => !twoLines(`${TITLE} ${open} ${label}`, TEXT, left).rest;
    const n = asks.length,
      { aside } = this.answers(),
      asked = (some) => groups.flatMap(some).filter((ask) => !aside.has(ask)),
      own = asked((group) => this.answering.leftOut(group)),
      bare = asked((group) => this.answering.wordless(group)),
      worded = bare.filter((ask) => !isToDo(ask)),
      skips = own.length + bare.length > 0,
      named = (some) => some.map(({ id, title }) => id ?? `“${title}”`),
      label = useWays(n, skips).find((words, i, all) => fits(words) || (!beside && i === all.length - 1));
    if (!label) return null; // On a narrow sidebar what's picked goes first.
    const picks = asks
      .map((ask) => `${ask.id ?? ""}${shownLetter(ask.options.find((o) => o.recommended).letter)}`)
      .join(", ");
    const button = this.headButton(t, "recommend-all", label, (cx, e) => {
      this.took = true;
      this.tookAll = [
        ...this.stillTook(groups).map(({ group, ask, letter }) => [idOf(group, ask), letter]),
        ...left.flatMap(([group, some]) =>
          some.map((ask) => [idOf(group, ask), ask.options.find((o) => o.recommended).letter]),
        ),
      ];
      pressedOn(e, "send-all"); // Which comes up right here.
      this.answering.recommend(left, cx);
    }).map(
      tipOn(t, "recommend-all", {
        title: `Pick ${picks}`,
        copy: picks,
        under: [own.length && ownAnswers(named(own)), worded.length && wordless(named(worded))]
          .filter(Boolean)
          .join(". "),
        lesson: PICKS_WAIT,
      }),
    );
    return undo && fits(`${label}${UNDO_ALL}`, room - 2 * SEND_X - GAP)
      ? h_flex().gap(GAP).child(undo).child(button)
      : button;
  }

  // Every pick those presses made that you haven't changed since, until one of them goes.
  stillTook(groups) {
    const { answering, tookAll } = this,
      made = new Map(tookAll),
      picks = groups.flatMap((group) =>
        group.asks
          .filter((ask) => made.has(idOf(group, ask)))
          .map((ask) => ({ group, ask, letter: made.get(idOf(group, ask)), answer: answering.shown(group, ask) })),
      );
    if (picks.length < made.size || picks.some(({ group, ask, answer }) => answer.sent || answering.holds(group, ask)))
      this.tookAll = [];
    return this.tookAll.length ? picks.filter(({ answer, letter }) => answer.pick === letter) : [];
  }
  // In its place, or beside it while there's more to recommend.
  untakeAll(t, groups) {
    const back = this.stillTook(groups);
    if (!back.length) return null;
    return this.headButton(t, "untake-all", UNDO_ALL, (cx) => {
      this.tookAll = [];
      this.answering.press(back, cx);
    }).map(tipOn(t, "untake-all", { title: `Take back ${count(back.length, "pick")}`, under: "Nothing has gone out" }));
  }

  // Opens in place to its choices, one question at a time. One whose choices can't be read opens
  // its doc, or goes to HQ, where the answer is typed.
  // What a row starts with: its number or an icon, in one column, which gives way to a check once it's dealt with.
  start(t, name, el, done) {
    return h_flex()
      .relative()
      .w(this.lead)
      .h(LINE_PX)
      .flex_none()
      .items_center()
      .child(
        div()
          .id(`start-${name}`)
          .opacity(done ? 0 : 1)
          .transition("opacity", PICK)
          .child(el),
      )
      .child(
        h_flex()
          .absolute()
          .top(0)
          .left(0)
          .h(LINE_PX)
          .items_center()
          .child(checkOver(t, `went-${name}`, null, done)),
      );
  }
  // An agent stopped on a prompt. Its answer goes in its own terminal or on its page in the cloud.
  stoppedRow(t, agent, done = false) {
    if (agent.row) return this.stoppedIn(t, agent, null, this.projectOf({ agent }), false);
    const { address, name, says, app } = agent,
      goal = goalOf(this.sessions.find((k) => k.address === address)),
      project = projectOf({ address });
    return this.apart(t, `stopped-${address}`, (t) => this.stoppedIn(t, agent, goal, project, done), [
      name,
      says,
      app,
      goal,
      project,
      done,
    ]);
  }
  stoppedIn(t, { address, name, says, app, row: cloud }, goal, project, done) {
    const go = (cx) => this.leave(cx, () => (cloud ? this.cloudClicks.press(cloud, cx, goTo) : goTo(address)));
    const age = cloud?.seen && Date.now() - cloud.seen,
      seen = cloud?.seen ? `Seen ${age < 60_000 ? "just now" : `${duration(age)} ago`}` : "",
      opening = cloud && this.cloudClicks.says(address);
    const row = h_flex()
      .id(`stopped-${address}`)
      .px(distance.side)
      .py(ROW_PAD)
      .gap(distance.icon)
      .flex_none()
      .items_start()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, `stopped-${address}`))
      .on_click((_e, cx) => go(cx))
      .child(
        this.start(
          t,
          `stopped-${address}`,
          // Whose it is, before both lines as in the agents list. Beside the name it would push that off their edge.
          cloud
            ? cloudMark(t, cloud, this.cards.moving(`stopped-${address}`))
            : (harnessIcon(t, `stopped-${address}`, app, true)[0] ??
                svg("mods/tc-docs/message-square.svg").size(ICON).text_color(t.muted)),
          done,
        ),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            h_flex()
              .gap(NAME_GAP)
              .items_center()
              .child(nameWeight(line(name)).id(`stopped-name-${address}`).min_w(0))
              .children(this.place(t, project).map((el) => el.ml(-NAME_GAP)))
              .when(Boolean(goal), (el) =>
                el.child(
                  line(goal)
                    .flex_1()
                    .min_w(0)
                    .ml(FACT_GAP - NAME_GAP)
                    .text_color(lookOf(t).faint),
                ),
              ),
          )
          .child(
            // Where both don't fit, when it was seen wraps out of the line whole, or it would be cut to a letter.
            (cloud && !opening
              ? div()
                  .flex()
                  .flex_wrap()
                  .gap_x(FACT_GAP)
                  .h(LINE_PX)
                  .overflow_hidden()
                  .child(line(`Needs you in ${inPlace(cloud)}`).max_w_full())
                  .child(line(seen).flex_none().text_color(lookOf(t).faint))
              : line(opening ?? says ?? "Needs you")
            )
              .id(`stopped-says-${address}`)
              .mt(LINES_GAP)
              .text_color(t.muted),
          ),
      );
    if (cloud) {
      const id = `stopped-${address}`,
        tip = `${name}, needs you, opens in the browser`;
      row
        .role("link")
        .accessibility_label(tip)
        .child(
          h_flex()
            .relative()
            .h(LINE_PX)
            .items_center()
            .child(outLast(outArrow(t)))
            .child(keyStop(t, { id: `${id}-out`, icon: null, tip, does: go, line: LINE_PX, px: OUT_PX, bare: true })),
        );
      return this.cards.card(id, t, row, () => cloudCard(t, cloud, Date.now(), this.cards.moving(id)), {
        beside: true,
      });
    }
    // The agents list knows its work (home.js), and until it has said so its card has what Herdr says of it.
    const facts = () => ({
      address,
      app,
      state: "blocked",
      ...told(STOPPED)?.find((one) => one.address === address),
      name,
      says,
    });
    return this.cards.card(
      `stopped-${address}`,
      t,
      row,
      () => {
        const it = cardFacts(t, facts(), undefined, this.cards.moving(`stopped-${address}`));
        return agentCard(t, {
          ...it,
          doc: this.cards.asOpened(`stopped-${address}`, "doc", it.doc),
          leaving: (cx) => this.leave(cx, () => {}),
        });
      },
      { beside: true },
    );
  }

  agents() {
    return terminals()
      .filter((k) => k.state === "live" && k.program?.agent)
      .sort((a, b) => isRemote(a) - isRemote(b) || (b.created_ms ?? 0) - (a.created_ms ?? 0));
  }
  // What every row asks again in a draw is worked out once for it, since with many of them that was most of what the draw took.
  once(key, make) {
    const of = this.isDrawing() && (this.asOf.once ??= new Map());
    if (!of) return make();
    if (!of.has(key)) of.set(key, make());
    return of.get(key);
  }
  waiting(group) {
    return this.once(group.whole ?? group, () => this.answering.waiting(group));
  }
  // Whose a row is, as { name, address, app }, so it carries the name that chat and the agents list use: the
  // session that asked, else a live one that calls the doc its plan, else the doc's own task folder.
  // Only a live session has an address to go to, and `app` is its harness, which the activity log knows of a closed one.
  owner(path, who, address) {
    return this.once(`owner ${path} ${who} ${address}`, () => this.ownerNow(path, who, address));
  }
  ownerNow(path, who, address) {
    const its = ownerOf(path, who, address, this.sessions, userHome());
    // One that has closed was still for what it was for, and its rows would get shorter as it went.
    if (its.address) this.goals.set(its.name, goalOf(this.sessions.find((k) => k.address === its.address)));
    return {
      ...its,
      app:
        withAnimal(its.app, its.address) ??
        withPastAnimal(this.apps.names.get(its.name.toLowerCase()), its.name) ??
        null,
      goal: this.goals.get(its.name) ?? "",
      project: projectOf(its),
    };
  }

  // The one line under a row's title: whose it is, then what it says. A click on the name goes to the session. `color` is the
  // words', and the name is always quieter or the same, and takes no more than half where the words need the rest. `ends` is the
  // room `end` takes, for words that can go: they do where all that's left of them is a letter or two.
  says(t, id, { name: own, address, app, project }, words, room, { color = t.muted, end = null, ends = 0 } = {}) {
    const name = called(own, address),
      icon = name ? harnessIcon(t, `owner-${id}`, app, Boolean(address)) : [],
      place = this.place(t, project, Boolean(name));
    if (ends && words) {
      const whose =
        textPx(`${name ?? ""}${place.length ? `\u00a0${inProject(project)}` : ""}`, TEXT) +
        FACT_GAP +
        (icon.length ? ICON + NAME_GAP : 0);
      if (room - ends - GAP - whose < Math.min(SAID_LEAST, textPx(words, TEXT))) words = "";
    }
    const most = Math.round(
      Math.max(
        room / 2,
        room -
          (place.length ? textPx(`\u00a0${inProject(project)}`, TEXT) : 0) -
          (icon.length ? ICON + NAME_GAP : 0) -
          textPx(words ?? "", TEXT) -
          FACT_GAP -
          4,
      ),
    );
    const label =
      name &&
      div()
        .id(`owner-${id}`)
        .min_w(0)
        .truncate()
        .when(Boolean(words), (el) => el.max_w(most))
        .map((el) => taskWords(t, el, { under: true }))
        .child(name)
        .map(tipOn(t, `owner-${id}`, name, { cut: TEXT }))
        .when(Boolean(address), (el) =>
          el
            .cursor_pointer()
            .hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              this.leave(cx, () => goTo(address));
            }),
        );
    return h_flex()
      .id(`says-${id}`)
      .mt(LINES_GAP)
      .h(LINE_PX)
      .line_height(`${LINE_PX}px`)
      .text_color(color)
      .children(icon.map((el) => el.mr(NAME_GAP)))
      .when(Boolean(label), (el) => el.child(label))
      .children(place)
      .when(Boolean((label || place.length) && words), (el) => el.child(div().w(FACT_GAP).flex_none()))
      .when(Boolean(words), (el) => el.child(div().id(`said-${id}`).flex_1().min_w(0).truncate().child(words)))
      .when(Boolean(end), (el) => el.child(words ? div().w(GAP).flex_none() : div().flex_1().min_w(GAP)).child(end));
  }
  // The project it's from, after the session's name, once there's more than one and it isn't the usual one of the rows (shared/projects.js).
  place(t, project, after = true) {
    const says = inProject(project, false, this.usual);
    return says
      ? [
          line(after ? `\u00a0${says}` : says)
            .flex_none()
            .max_w("40%")
            .text_color(t.muted), // It can stand in the light, where a fainter gray is lost.
        ]
      : [];
  }

  // `went` is the answer of one on its way out. One that's `gone` was taken back and only keeps its place, so nothing in it answers.
  question(t, group, ask, wide, went = null, gone = false, aside = false) {
    const room = wide - (this.lead - ICON); // What a third digit leaves its words.
    const { answering } = this,
      id = idOf(group, ask),
      name = nameOfAsk(group, ask),
      shown = went || answering.shown(group, ask),
      // Kept as it was, on its way out: what stands is all there is of it.
      isKept = ask.again?.pick && !shown.sent && !shown.was && !shown.pick && !shown.note,
      answer = isKept ? { ...shown, pick: ask.again.pick, sent: 1, kept: true } : shown,
      can = this.own.opens(id, ask),
      open = can && answering.opened === id;
    if (open)
      Object.assign(this, { drawnOpen: id, drawnFolds: `choices-question-${name}`, drawnRow: rowOf(group, ask) });
    else if (this.drawnOpen === id) this.drawnOpen = this.drawnFolds = this.drawnRow = null;
    const { first, rest, last } = titleLines(ask.title, room, (can ? ICON + GAP : 0) + (ask.path ? ICON + GAP : 0)),
      chosen = answer.pick ?? ask.options.find((o) => o.recommended)?.letter,
      option = ask.options.find((o) => o.letter === chosen);
    // Its choices as they go with a send: they fade, then close up under it, as a doc's do, while the check draws over its number.
    const folds = `choices-question-${name}`,
      moves = motionOf(t);
    const waits = !went && !gone && this.waiting(group).includes(ask),
      sending = waits && answering.holds(group, ask),
      pressed = !went && answering.pressing.has(id);
    // Looked at again where it's on its way out, since it may have arrived meanwhile.
    const late = isHeld(group.to.address, answer.going && answering.shown(group, ask).going && answer.sent);
    if (open && sending && (pressed || !answer.going)) moves?.ready(folds);
    else if (open && !moves?.folds.get(folds)?.open) moves?.folds.delete(folds); // Opened again on its way, or it didn't go.
    else moves?.stays(folds); // Closed before it went.
    const owner = this.owner(ask.path, ask.who, ask.boardKey ? null : group.to.address);
    const task = owner.goal || this.titleOf(ask.path) || "";
    const picks = pickSays(chosen, option, ask.id ?? ""),
      note = answer.note?.trim().replace(/\s+/g, " ");
    // With choices to pick from, words alone can also be a question back.
    const wrote = ask.options.length ? "note" : "answer",
      changes = !went && !answer.sent && answering.stands(group, ask, answer); // With a change that hasn't gone.
    const words = answer.pick ? picks : answer.words || note,
      done = Boolean(words) && !answer.sent && !answer.returned;
    const again = !answer.pick && !note && !answer.was && this.before(ask);
    // Shorter on a sidebar where the lead would leave the choice no room on its line.
    const [picked, advised] = twoLines(`Recommended ${ask.id ?? ""}${shownLetter(chosen)}: abcdef`, TEXT, room).rest
      ? ["Pick", "Rec"]
      : ["Your pick", "Recommended"];
    // One line, always as tall: what you said or what became of it, else what the task is for, and what's recommended only
    // where nothing says that. Its choices and its card have the reasons.
    const state = late
      ? (bothFailed(
          group.to.address,
          answer.sent,
          owner.address === group.to.address ? null : called(group.to.name, group.to.address), // The line starts with its own.
        ) ?? waitsIn(called(group.to.name, group.to.address)))
      : answer.sent
        ? open && !pressed
          ? `Sent ${day(answer.sent, { within: true })}${!answer.pick && answer.words ? `: ${answer.words}` : ""}`
          : `Sent ${answer.pick || answer.words ? `${words}${note ? `. ${note}` : ""}` : `your ${wrote}: ${note}`}`
        : changes && open
          ? `${answer.was.pick ? shownLetter(answer.was.pick) : "Your answer"} ${twoLines(`${owner.name ?? ""} A stands until you send this abc`, TEXT, room).rest ? "stands" : "stands until you send this"}`
          : open
            ? ""
            : answer.returned
              ? "Still asked after your answer"
              : again
                ? `Asked again after you picked ${again.id}${shownLetter(again.pick)}${again.says ? `: ${again.says}` : ""}`
                : answer.pick
                  ? `${picked} ${picks}${note ? `. ${note}` : ""}`
                  : note
                    ? `Your ${wrote}: ${note}`
                    : (this.leftWhy(ask) ?? "");
    // One that was decided for you says so, and what it was, where another says whose it is. Whoever asked is on its card.
    const isMade = Boolean(ask.live) && !aside && !state && !gone,
      chose = pickSays(chosen, option);
    const says = gone
      ? "No longer asked"
      : isMade
        ? chose
        : state || task || (open || !chosen ? "" : `${advised} ${picks}`);
    const click = (cx) => {
      if (gone && can && !open) return;
      if (can) {
        answering.carded = this.asking = null;
        if (open && answering.stands(group, ask)) return this.keepAsItIs(group, ask, cx);
        if (open) this.shuts(cx);
        else this.turnsTo(group, ask, cx);
        answering.opened = open ? null : id;
        if (!open) this.changes(group, ask, cx);
        this.cards.reset();
        if (!open) this.reveal = rowOf(group, ask);
        cx.notify();
        return;
      }
      this.leave(cx, () => openDoc(ask.path, ask));
    };
    const lone = waits && wordsOf(this.saysOf([[group, [ask]]])),
      seen = waits ? this.saysOf([[group, [ask]]], id) : null; // For its Send, since the row can be drawn again with these words.
    const canBeDone = isToDo(ask) && !(open || aside || gone || went || late || words || answer.sent || answer.was);
    const copies = open && !gone && !answer.sent && !changes; // Copy, at the end of its quiet line.
    const forCopy = () => questionForChat(ask, answering.shown(group, ask), owner); // As it is once pressed, with what you've typed.
    const head = (t) => {
      if (open) this.onScreen.delete(id);
      else this.onScreen.set(id, seen);
      const row = h_flex()
        .id(`question-row-${name}`)
        .px(distance.side)
        .pt(ROW_PAD)
        .pb(open ? 4 : ROW_PAD)
        .gap(distance.icon)
        .items_start()
        .rounded(lookOf(t).corner)
        .cursor_pointer()
        .map(lights(t, `question-row-${name}`))
        // The second click of a double one, on Change too, would close what the first one opened.
        .on_click((e, cx) => {
          if (!isTwice(e)) this.pressed(t, cx, click);
        })
        .map(
          offersCopy("Copy question", forCopy, {
            leaving: (cx) => this.clears(t, cx),
          }),
        )
        .child(
          this.start(
            t,
            name,
            number(t, ask.id ?? "?", done || gone ? lookOf(t).faint : t.muted),
            (Boolean(answer.sent) || changes) && !late,
          ),
        )
        // Once answered its question is quiet, so what's left to answer stands out.
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .when(Boolean(answer.sent) || changes || (done && !open) || gone, (el) => el.text_color(t.muted))
            .child(
              h_flex()
                .items_start()
                .gap(GAP)
                .child(nameWeight(line(first)).flex_1().min_w(0))
                // What every row has is at the edge, and what only some have goes before it, so none leaves a blank.
                .when(Boolean(ask.path), (el) =>
                  el.child(
                    this.docButton(t, `question-open-${name}`, "Open its doc at this question", () =>
                      openDoc(ask.path, ask),
                    ),
                  ),
                )
                .when(can, (el) =>
                  el.child(
                    h_flex()
                      .h(LINE_PX)
                      .flex_none()
                      .items_center()
                      .opacity(gone && !open ? 0 : 1)
                      .text_color(lookOf(t).faint)
                      .map(inkLast("chevron-down.svg"))
                      .child(foldArrow(t, `question-arrow-${name}`, open)),
                  ),
                ),
            )
            .when(Boolean(rest), (el) =>
              el.child(nameWeight(open ? div().line_height(`${LINE_PX}px`).child(pretty(rest)) : line(last))),
            ) // All of it on the one you're answering.
            .child(
              this.says(t, name, isMade ? { name: MADE, project: owner.project } : owner, says, room, {
                color: state && !gone && !late && (done || answer.sent) ? t.foreground : t.muted,
                ends: copies ? COPY_PX : 0,
                // Not while its card has it, on the one you picked, or there'd be two of them side by side.
                end:
                  late && !open
                    ? bothButton(t, `both-${name}`, group.to.address, answer.sent)
                        .h(ROW_SEND_PX)
                        .my((LINE_PX - ROW_SEND_PX) / 2)
                    : waits && !open && !(answering.carded === id && answer.pick)
                      ? this.sendButton(t, `send-${name}`, id, { sending, tall: ROW_SEND_PX, seen })
                      : aside && !open
                        ? this.backButton(t, name, ask)
                        : canBeDone
                          ? this.doneButton(t, `done-${name}`, group, ask)
                          : copies
                            ? copyMark(t, `question-${name}-copy`, forCopy)[0]
                            : null,
              }),
            ),
        );
      const about = {
        ask,
        answer,
        owner,
        task: owner.goal,
        doc: this.docTitle(ask.path),
        last: this.lastNote(ask, answer) ?? "",
      };
      const card = () =>
        ask.options.length
          ? this.askCard(t, group, about, name, gone || Boolean(went), row)
          : this.cards.card(`question-${name}`, t, row, () => questionCard(t, about), {
              beside: true,
              lights: `question-row-${name}`,
            });
      return open ? row : card();
    };
    // What a change means by now, where its work has begun or can't be undone.
    const warns = open ? this.picks.warns((one) => isAsk(one, ask) && !isAnothers(one, ask)) : "";
    const body = () => [
      ...(warns
        ? [
            div()
              .id(`warns-${name}`)
              .pl(8 + this.lead + 6)
              .pr(distance.side)
              .pb(distance.ends)
              .line_height(`${LINE_PX}px`)
              .text_color(t.muted)
              .child(warns),
          ]
        : []),
      this.choices(t, group, ask, name, answer, room, gone),
    ];
    // Its Send goes by the words it was drawn for (`send`), so it's drawn again where one was turned down too.
    const looks = [
      ask,
      group.to,
      answer,
      owner,
      says,
      state,
      room,
      can,
      open,
      gone,
      done,
      late,
      sending,
      answering.carded === id,
    ];
    if (lone) looks.push(lone, this.turnedDown, this.isOneOfMany());
    return v_flex()
      .id(`question-${name}`)
      .flex_none()
      .child(this.apart(t, `question-${name}`, head, looks))
      .children(moves?.folded(folds, open, body) ?? (open ? body() : []))
      .children(
        answering.carded === id || (open && this.saysHigh(group, ask, answer))
          ? []
          : this.whyNot(t, group, ask, name).map((el) =>
              el
                .pl(8 + this.lead + 6)
                .pr(distance.side)
                .pb(distance.next),
            ),
      );
  }

  // The card over a question's row, where it can be answered as in the open row: the same choices, and the same Send on the one
  // you pick. It only shows them until you press one. In a card that scrolls, Send is at its foot instead, with the pick's name,
  // so it's never out of sight. Either way the card stays as tall as it was.
  askCard(t, group, about, name, off, row) {
    const { ask } = about,
      answer = off ? about.answer : this.answering.shown(group, ask), // A press here draws this again before the list.
      ink = off && !answer.sent ? stepsBack(t) : t, // Nothing here can be picked any more.
      id = `question-${name}`,
      column = columnOf(ask.id),
      pick = off ? null : ask.options.find(({ letter }) => letter === answer.pick),
      seen = pick ? this.saysOf([[group, [ask]]], idOf(group, ask)) : null,
      // Loaded before the card opens. The rest is made only once it does, since four long questions' choices were most of a draw.
      picture = this.picture(t, group, ask, `${name}-card`, CARD_ROOM - column).map((el) => el.ml(column));
    const choices = (footed) => [
      ...this.docAsks(t, ask, name),
      ...picture,
      v_flex()
        .mx(-CARD_REACH)
        .mt(-ROWS_OVER)
        .mb(footed ? 0 : -ROWS_UNDER) // Send has no room of its own, as words do.
        .gap(distance.set)
        .children(
          ask.options.map((option) =>
            this.choice(ink, group, ask, option, name, answer.pick === option.letter, CARD_ROOM - column, answer, off, {
              column,
              name: id,
              footed,
              seen,
            }),
          ),
        )
        .children(!off && this.own.opens(idOf(group, ask), ask) ? [this.wordsIn(t, group, ask, name, answer)] : []),
    ];
    const sends = () =>
      h_flex()
        .gap(GAP)
        .items_center()
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_color(t.muted)
            .child(`Your pick ${shownLetter(pick.letter)}: ${named(pick)}`),
        )
        .child(
          this.sendButton(t, `send-${name}-card`, idOf(group, ask), {
            sending: this.answering.holds(group, ask) || Boolean(answer.sent),
            card: id,
            seen,
          }),
        );
    const card = ({ scrolls }) => {
      const footed = Boolean(pick) && scrolls,
        ends = [...(off ? [] : this.whyNot(t, group, ask, `${name}-card`)), ...(footed ? [sends()] : [])];
      return questionCard(t, {
        ...about,
        answer,
        choices: choices(footed),
        foot: ends.length > 0 && v_flex().gap(distance.next).children(ends),
      });
    };
    return this.cards.card(id, t, row, card, {
      beside: true,
      lights: `question-row-${name}`,
      hovers: (on, cx) => this.pointed(on, cx, "card"),
      outside: (cx) => this.pressed(t, cx, (cx) => this.cardDone(cx)),
    });
  }
  // The same box as under the open row's choices. There's one to type in, so a press opens the row, with the keyboard in it.
  wordsIn(t, group, ask, name, answer) {
    return wordsBox(t, `${name}-card`, null, {
      answer,
      hasChoices: ask.options.length > 0,
      padX: BOX_X,
      padY: BOX_Y,
      gap: GAP,
      line: LINE_PX,
      mark: LETTER_PX,
    })
      .cursor_text()
      .hover((s) => s.border_color(lookOf(t).fieldLineOver))
      .on_click((_e, cx) => this.pressed(t, cx, (cx) => this.writeIn(group, ask, cx)));
  }
  writeIn(group, ask, cx) {
    const id = idOf(group, ask);
    this.turnsTo(group, ask, cx);
    this.answering.opened = id;
    this.reveal = rowOf(group, ask);
    this.cardDone(cx);
    this.types(id, cx);
  }
  // Puts the keyboard in the box of the one that's open. Herdr takes words for a box only between draws, and the keyboard only for one that was drawn.
  types(id, cx) {
    cx.timer.after(NEXT, (cx) => {
      this.write(cx);
      cx.notify();
      cx.timer.after(NEXT, () => this.own.at?.id === id && this.own.input.focus());
    });
  }
  // The first press on something to answer with: from here the card stays until you're done with it.
  answersIn(id, name, cx) {
    this.answering.carded = id;
    this.asking = { name, from: tabNow() };
    cx.notify();
  }
  // Whether the card you're answering in stays though the pointer has left it (hover-card.js): while its pick hasn't gone.
  keepsCard() {
    const { answering, asking, cards } = this,
      id = answering.carded;
    return (
      Boolean(id) &&
      cards.on === asking?.name &&
      this.answers().groups.some((group) => answering.waiting(group).some((ask) => idOf(group, ask) === id))
    );
  }
  // You're done with it. What you picked is kept, which its row says.
  cardDone(cx) {
    this.cardOff();
    this.cards.finish(cx);
    cx.notify();
  }
  cardOff() {
    this.answering.carded = this.asking = null;
  }
  // Whether the card's number is another question's by now.
  cardChanged() {
    const {
      answering: { carded },
      asking,
    } = this;
    const its = carded
      ? this.answers().groups.flatMap((group) =>
          group.asks
            .filter((ask) => `question-${nameOfAsk(group, ask)}` === asking.name)
            .map((ask) => idOf(group, ask)),
        )
      : [];
    return its.length > 0 && !its.includes(carded); // A board can have one number twice.
  }
  // Before each draw: a card that went, like for another row's, isn't answered in any more, and one whose answer went fades.
  cardLeft(narrow, cx) {
    const { answering, asking, cards } = this;
    if (narrow && !this.card.open && cards.on) cards.reset();
    if (this.on.has("card") && !cards.warm) cx?.timer.after(0, (cx) => this.pointed(false, cx, "card")); // Herdr never says the pointer left it.
    if (!asking) return;
    if (this.cardChanged()) {
      this.cardOff();
      cards.reset();
      return;
    } // At once, since a press there would be for the other one.
    if (answering.carded && cards.shows(asking.name)) return;
    if (!answering.carded && cx && cards.shows(asking.name)) cards.finish(cx);
    this.cardOff();
  }

  // The choices are its doc's, which can ask it the other way around, as "disable" for "enable".
  docAsks(t, ask, name) {
    return ask.inDoc && !sameQuestion(ask.title, ask.inDoc)
      ? [
          div()
            .id(`in-doc-${name}`)
            .line_height(`${LINE_PX}px`)
            .child(pretty(`Its doc asks: ${ask.inDoc}`)),
        ]
      : [];
  }

  // Its picture, which a press shows big beside this, with the question open here to answer while you look. A second press closes it.
  picture(t, group, ask, name, room) {
    const id = idOf(group, ask);
    const show = (cx) => {
      if (bigPicture() === id) {
        shutPicture();
        return;
      }
      this.turnsTo(group, ask, cx);
      this.answering.opened = id;
      if (this.answering.carded) this.cardDone(cx);
      else this.cards.hide(cx);
      this.showBig(id, ask, ask.picture, cx);
    };
    return this.pictures.draw(t, name, id, ask, room, (cx) => this.pressed(t, cx, show));
  }
  showBig(id, ask, { file, index }, cx) {
    showPicture(
      id,
      { left: sidebarWidth(), card: this.card.open ? cardWide() + 2 * CARD_PAD : 0 },
      { doc: { key: ask.doc.key }, index },
    );
    this.beside = { id, tab: focused()?.tab, file };
    cx.notify();
  }
  // It goes once its question was answered, or is closed, unless a comment on it waits to be sent. Then the folded sidebar's card has
  // the keyboard again, if you're still where it was opened.
  besidePicture(cx) {
    if (!this.beside) return;
    const { opened } = this.answering,
      { id, tab, file } = this.beside;
    if (!this.card.open || this.card.peek) cardClosed(); // One that's only pointed at has no keyboard to give back to.
    if (bigPicture() === id) {
      const open =
        opened &&
        this.answers()
          .groups.flatMap((group) => group.asks.map((ask) => [idOf(group, ask), ask]))
          .find(([now]) => now === opened);
      if (open && opened === id) return;
      // HQ or its doc put it another way, and it's still the one that's open.
      const again = [open?.[1].picture, ...(open?.[1].pictures ?? [])].some((one) => one?.file === file);
      if (again) {
        goesOnAs(opened);
        this.beside.id = opened;
        return;
      }
      if (hasUnsent()) {
        if (!this.beside.stays) giveKeys();
        this.beside.stays = true;
        return;
      }
      if (this.own.focused) shutPicture(false);
      else shutPicture();
    }
    this.beside = null;
    if (this.card.open && !this.card.peek) {
      if (focused()?.tab === tab && !wentForPaste()) this.card.handle.focus();
      else this.showCard(false, cx);
    }
  }
  // Which pictures to have at hand, looked at again when something is asked or a question opens, and now and then for one drawn since.
  readPictures(cx) {
    const { opened } = this.answering,
      now = [opened, Math.floor(Date.now() / TICK_MS), ...(toldKept(DOC_QUESTIONS) ?? []).map((doc) => doc.at)].join();
    if (now === this.readFor || window()?.visible === false) return;
    const open = opened !== this.readOpen;
    this.readFor = now;
    this.readOpen = opened;
    const asks = this.answers().groups.flatMap((group) =>
      group.asks.map((ask) => ({ ...ask, again: open && idOf(group, ask) === opened })),
    );
    this.pictures.ready(asks, cx);
  }

  // What an open question has under it: its picture, its choices, what you said to its last round, and the box for your own words.
  choices(theme, group, ask, name, answer, room, gone) {
    const last = this.lastNote(ask, answer),
      t = gone ? stepsBack(theme) : theme;
    return v_flex()
      .id(`choices-${name}`)
      .pl(this.lead + 6)
      .pb(distance.ends)
      .gap(distance.set)
      .children(this.docAsks(t, ask, name).map((el) => el.px(distance.side).pb(distance.set)))
      .children(this.picture(t, group, ask, name, room - 16).map((el) => el.ml(distance.side)))
      .children(
        ask.options.map((option) =>
          this.choice(
            t,
            group,
            ask,
            option,
            name,
            answer.pick === option.letter,
            room - LETTER_PX - GAP - 8,
            answer,
            gone,
          ),
        ),
      )
      .when(Boolean(last), (box) =>
        box.child(
          div()
            .id(`told-${name}`)
            .px(distance.side)
            .pt(distance.set)
            .line_height(`${LINE_PX}px`)
            .text_color(t.muted)
            .child(pretty(last)),
        ),
      )
      .children(
        this.saysHigh(group, ask, answer)
          ? this.whyNot(t, group, ask, name).map((el) => el.px(distance.side).py(distance.near))
          : [],
      )
      .child(this.words(t, group, ask, name, answer, gone))
      .children(this.keepsIt(t, group, ask, name, gone));
  }
  // Whether an open one says why it didn't go right under its choices, since what's under the box can be scrolled out of sight. With no
  // pick the Send is in the box, which would move from under the pointer.
  saysHigh(group, ask, answer) {
    return Boolean(answer.pick) && this.answering.carded !== idOf(group, ask);
  }
  // Under one whose answer stands, as it opens, so nothing moves as you pick another or write.
  keepsIt(t, group, ask, name, gone) {
    const { answering } = this;
    if (gone || answering.opened !== idOf(group, ask) || !answering.stands(group, ask)) return [];
    const button = (id, label, does) =>
      textButton(
        id,
        label,
        t,
        (cx, e) => {
          if (!isTwice(e)) this.pressed(t, cx, does);
        },
        null,
        true,
      ).px(distance.side); // Its words start where the choices' do.
    const words = answering.canUnshelve(ask);
    return [
      h_flex()
        .pt(distance.near)
        .flex_wrap()
        .child(
          button(`keep-${name}`, KEEP, (cx) => this.keepAsItIs(group, ask, cx)).map(
            tipOn(t, `keep-${name}`, { title: "Nothing is sent", under: "Escape does the same" }),
          ),
        )
        .children(
          words
            ? [
                button(`words-back-${name}`, "Put my note back", (cx) => {
                  answering.unshelve(ask);
                  this.changed(cx);
                  this.changes(group, ask, cx);
                }).map(tipOn(t, `words-back-${name}`, { title: "What you typed last time", under: words })),
              ]
            : [],
        ),
    ];
  }

  // The last of them: a box for an answer that isn't one of these, or for a note on the one you picked. It starts as one
  // line, in the choices' own columns, and grows as you write. Words alone are sent from here, and a note goes with its pick.
  words(t, group, ask, name, answer, gone) {
    const { own, answering } = this,
      id = idOf(group, ask),
      sending = answering.holds(group, ask);
    // It's a box only where what's typed goes to this question. On its way out or until then it's its words, in the same place. `behind` is no reason to
    // leave it out: that takes the keyboard from it.
    const live = own.at?.id === id && answering.opened === id && !gone && !answering.goes(group, ask);
    const closing = Boolean(answer.sent) && !answer.kept && (answering.opened !== id || answering.pressing.has(id)); // Its Send stays, dimmed, until all of it has closed.
    if (live) this.saysIt.set(id, this.saysOf([[group, [ask]]])); // Enter sends it, where no Send is drawn too.
    return wordsBox(t, name, live ? own : null, {
      answer,
      hasChoices: ask.options.length > 0,
      padX: BOX_X,
      padY: BOX_Y,
      gap: GAP,
      line: LINE_PX,
      mark: LETTER_PX,
      redraw: (cx) => cx.notify(),
      escapes:
        live && !own.behind && answering.stands(group, ask)
          ? (cx) => this.pressed(t, cx, (cx) => this.keepAsItIs(group, ask, cx))
          : null,
      // Its room is there from the start, so Send moves no words as it comes.
      end: answer.pick
        ? null
        : h_flex()
            .w(SEND_PX)
            .mr(SEND_OUT)
            .flex_none()
            .self_end()
            .justify_end()
            .when(!gone && (answer.sent ? closing : answering.waiting(group).includes(ask)), (end) =>
              end.child(this.sendButton(t, `send-${name}`, id, { sending: sending || closing, arrow: true })),
            ),
    }).mt(distance.set);
  }

  // The way to its doc, on every row that has one, whatever a click on the row itself does.
  docButton(t, id, tip, go) {
    const radius = nested(lookOf(t).corner, 4); // It's 4 in from its row's top, and from the end where it's last. It looks the same everywhere.
    return h_flex()
      .id(id)
      .h(LINE_PX + 4)
      .my(-distance.set)
      .px(distance.near)
      .mx(-distance.near)
      .flex_none()
      .items_center()
      .rounded(radius)
      .cursor_pointer()
      .text_color(t.muted)
      .map(tipOn(t, id, tip))
      .map(lights(t, id, { radius, color: t.selected }))
      .hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.leave(cx, () => go(cx));
      })
      .map(inkLast("file-text.svg"))
      .child(svg("mods/tc-docs/file-text.svg").size(ICON));
  }

  // What was picked the last time this was asked, for one that's back with no answer, so it doesn't look like one that never went.
  before(ask) {
    return this.answered.find((one) => one.pick && ask.id && isAsk(one, ask)) ?? null;
  }

  // What was said to the round before this one, which went, so it's no answer to this one.
  lastNote(ask, answer) {
    const told = !answer.sent && this.answering.told(ask);
    return told ? `Your last note, sent ${day(told.at, { within: true })}: ${told.text}` : null;
  }

  // What the Docs page calls it, or its folder and file for one it hasn't told us of.
  titleOf(path) {
    return path
      ? [...(toldKept(DOC_QUESTIONS) ?? []), ...(shared(NEEDS_DOCS) ?? [])].find((doc) => doc.path === path)?.title
      : null;
  }
  docTitle(path) {
    return this.titleOf(path) ?? path?.split("/").slice(-2).join("/") ?? "";
  }

  // One of an open question's choices, saying what its card says (inbox-cards.js), with as much of its reason as REASON_LINES hold,
  // since this is where you choose. Only one that's longer has a tooltip, beside the list, so it covers nothing you weigh it against.
  // Only your pick has a fill and an outline, as in Docs: with a fill of its own the recommended one passes for picked.
  // `inCard` is for one in the card over its row, { column, name }, whose words start `column` in.
  choice(t, group, ask, option, name, picked, room, answer, gone, inCard = null) {
    // As it was sent while it closes, since the check is on the question's number by then.
    const its = idOf(group, ask),
      sent =
        Boolean(answer.kept) ||
        (Boolean(answer.sent) && this.answering.opened === its && !this.answering.pressing.has(its)),
      sending = this.answering.holds(group, ask),
      locked = gone || sending,
      changes = !gone && !answer.kept && this.answering.opened === its && this.answering.stands(group, ask, answer),
      id = `choice-${name}-${option.letter}`,
      most = inCard ? Infinity : REASON_LINES, // Its card has all of it.
      cut = cutReason(option, { room, ends: sendRoom(), most });
    return (
      optionRow(t, id, { on: picked, open: !locked, bare: true })
        .px(BOX_X + 1)
        .py(BOX_Y + 1)
        .gap(GAP)
        .when(Boolean(cut), (el) =>
          el.map(
            tipOn(
              t,
              `${id}-picked`,
              typeof cut === "string"
                ? { title: cut, copy: cut }
                : { ...cut, copy: cut.under.filter(Boolean).join(" ") },
              { aside: true, below: true },
            ),
          ),
        )
        .when(!locked, (el) =>
          el.on_click((e, cx) => {
            if (isTwice(e)) return; // The first click can have opened the question, with this under the pointer.
            const send = `send-${name}${inCard ? "-card" : ""}`,
              picks = [{ group, ask, letter: option.letter }];
            pressedOn(e, send); // Its Send comes up right here.
            if (this.unheeded?.of === its) this.unheeded = null;
            if (inCard) this.answersIn(its, inCard.name, cx);
            if (!motionOf(t)?.own) {
              this.answering.press(picks, cx);
              if (!inCard) this.changes(group, ask, cx); // The press took the keyboard out of its box.
              return;
            }
            // The row and its card are drawn first, by themselves, since the list and what keeps a pick can take a busy computer a while.
            this.answering.marks(picks);
            cx.notify();
            this.onList(
              (cx) => {
                if (!inCard) this.changes(group, ask, cx);
                cx.timer.after(NEXT, () => this.answering.keepAll());
              },
              { quiet: true },
            );
          }),
        )
        // A pixel past its column on both sides, so the words still start where a row's do, or its card's title does.
        .child(
          letterAt(LINE_PX, letterBox(t, id, option.letter, picked, SMALL_LETTER)).map((el) =>
            inCard ? el.w(inCard.column - GAP) : el.mx((LETTER_PX - SMALL_LETTER.box) / 2),
          ),
        )
        .child(
          pickWords(t, option, {
            most,
            on: picked,
            picked,
            sent: sent && !changes, // Or those you opened it to pick from would look switched off.
            stands: changes && (answer.was ?? answer).pick === option.letter,
            note: inCard ? answer.note : "",
            room,
            high: LINE_PX,
            // It stays, dimmed, while the choices close up behind what it sent.
            ends: sendRoom(),
            end:
              picked && !sent && !gone && !inCard?.footed
                ? this.sendButton(t, `send-${name}${inCard ? "-card" : ""}`, its, {
                    sending: sending || Boolean(answer.sent),
                    card: inCard?.name,
                    seen: inCard?.seen,
                  }).mr(SEND_OUT)
                : null,
          })
            .id(`${id}-words`)
            .line_height(`${LINE_PX}px`),
        )
    );
  }

  // What a Send sends, as [group, its questions]: the one it's on, or with none all of them in sight. `held` counts those that
  // can't go now too, like while Docs sends for the same session. One whose question has other words than you answered waits for its own
  // Send (`isUnseen`), since a press for all of them is no look at each.
  takes(of = null, held = false) {
    return this.answers()
      .groups.map((group) => [
        group,
        this.answering
          .waiting(group)
          .filter(
            (ask) =>
              (held ? !this.answering.shown(group, ask).sent : !this.answering.holds(group, ask)) &&
              (of ? idOf(group, ask) === of : this.inSight.has(rowOf(group, ask)) && !this.answering.isUnseen(ask)),
          ),
      ])
      .filter(([, asks]) => asks.length);
  }
  // What that is as it's drawn, for a press on it to be held against: each question with its pick, that choice's words, since a doc can put
  // others by a letter, and its note. `live` is one whose box is on screen, where the words are what's in it.
  saysOf(parts, of = null) {
    const { answering, own } = this,
      typed = this.typedIn(),
      { along, alone } = this.talks(parts, of);
    return {
      seen: true,
      talks: [...along, ...alone].map(({ path, list }) => [path, ...list.map(wayOf)]),
      asks: parts.flatMap(([group, asks]) =>
        asks.map((ask) => {
          const id = idOf(group, ask);
          return {
            id,
            ask,
            to: group.to.address,
            title: ask.title,
            reads: wordsFor(ask),
            pick: answering.meant(ask, true),
            note: answering.answer(ask).note?.trim() ?? "",
            live: typed(id) && !own.behind,
            isBehind: typed(id) && own.behind, // Its box still shows what it said before.
          };
        }),
      ),
    };
  }
  // The same for all of them, by what each row says by now. It's drawn a moment after the list, which had this.
  asOnScreen(said) {
    const asks = said?.asks.map((ask) => {
      const row = this.onScreen.get(ask.id);
      return row === undefined ? ask : row?.asks[0];
    });
    return asks && { ...said, asks: asks.filter(Boolean), seen: said.seen && asks.every(Boolean) };
  }
  typedIn() {
    const { own, answering } = this;
    return (id) => own.at?.id === id && answering.opened === id;
  }
  // Only what's on screen goes: `said` is what its button, or its box, said as it was drawn. Where that's still what would go, it goes, however
  // much was read or drawn meanwhile. An answer picked in another window, or a question worded anew, is shown first, with the reason, and the
  // next press sends it. One that has just gone is left alone. `card` is the question's card it was pressed in. False where it stopped.
  send(of, cx, card = null, said = this.saysIt.get(of)) {
    const { own, answering } = this,
      { groups } = this.answers();
    this.unheeded = null;
    own.renew(groups);
    const now = said?.asks.map((was) => ({ was, ...this.goesOnAs(was, groups) })) ?? [],
      left = now.filter(({ went }) => !went);
    if (!left.length && (now.length || said?.talks.length) && !this.talks([], of).alone.length) return;
    const id = of && now.length ? now[0].id : of,
      parts = id === null && of !== null ? [] : this.takes(id),
      { alone } = this.talks(parts, id);
    if (!(parts.length || alone.length) || !this.isStill(said, left, this.saysOf(parts, id))) {
      own.follow(groups);
      if (said) said.seen = false; // What it says now isn't on screen yet, so another press before that is no yes to it.
      this.saysIt.delete(of);
      this.turnDown(id, left.some(({ isHeld }) => isHeld) ? GOING : of === null ? SOME_CHANGED : CHANGED, cx);
      return false;
    }
    if (card) this.answersIn(id, card, cx);
    if (of === null) this.settled.sendAll(cx, () => (cx) => cx.notify()); // What you just pressed on a request goes along.
    // Words its doc or another box had for it as well can turn up only now, and you haven't seen those, so it stays.
    const went = this.letGo(parts, cx, { docs: alone });
    if (went === manyOf(parts)) return;
    this.turnDown(id, went || alone.length ? REST_CHANGED : of === null ? SOME_CHANGED : CHANGED, cx);
    return false;
  }
  // One of `saysOf` as it is by now: its `id`, which goes with its words, or null once nobody asks it, and whether it has its answer already.
  goesOnAs({ ask, id }, groups) {
    const { answering } = this,
      next =
        groups.flatMap((group) => group.asks.filter((one) => idOf(group, one) === id))[0] ??
        answering.heir(ask, groups),
      group = next && groups.find(({ asks }) => asks.includes(next));
    return {
      id: next ? idOf(group, next) : null,
      went: Boolean((next ? answering.shown(group, next) : answering.kept(ask)).sent), // What's typed since on one that went is still to go.
      isHeld: Boolean(next && answering.holds(group, next)), // By another of its doc's on its way from Docs, where it isn't sent itself.
    };
  }
  // Whether `now`, of `saysOf`, is all that `said` was and no more, `left` being those of its questions still to send, with where each is by now.
  isStill(said, left, now) {
    const { own, answering } = this;
    if (!said?.seen || JSON.stringify(said.talks) !== JSON.stringify(now.talks) || left.length !== now.asks.length)
      return false;
    return left.every(({ was, id }) => {
      const one = now.asks.find((one) => one.id === id);
      if (!one || was.isBehind || one.to !== was.to || one.pick !== was.pick) return false;
      // Its words are what you saw, whatever was typed or read since.
      if (!isAsShown(was.reads, one.reads)) return false;
      // What you typed since is on screen without a draw.
      return one.note === was.note || (one.live && (was.live || own.draft(one.id) !== null));
    });
  }
  // Says beside a Send why its press sent nothing.
  turnDown(of, says, cx) {
    const one = (this.unheeded = { of, says });
    this.turnedDown = (this.turnedDown ?? 0) + 1; // So its button is drawn for what's so now.
    cx.notify();
    cx.timer.after(UNHEEDED_MS, (cx) => {
      if (this.unheeded !== one) return;
      this.unheeded = null;
      cx.notify();
    });
  }
  unsentBy(t, of, name) {
    return this.unheeded?.of === of
      ? [
          div()
            .id(`unheeded-${name}`)
            .text_color(t.foreground)
            .line_height(`${LINE_PX}px`)
            .child(pretty(this.unheeded.says)),
        ]
      : [];
  }
  // `docs` are those whose comments go on their own. The others go with the answers to their doc.
  // `confirmed` is what a card on Home said, which stands through the next frame and a wait behind another answer.
  letGo(parts, cx, { docs = [], chat = undefined, confirmed = null } = {}) {
    // It looks sent first, since all that a send keeps draws every mod in the window again.
    const held = this.answering.hold(parts, docs, chat),
      // Who's there now, as for an answer.
      talks = docs.map((doc) => ({ ...doc, chat: chatAt(doc.to.address) }));
    if (confirmed) for (const one of held.flatMap(([, next]) => next)) Object.assign(one, confirmed);
    cx.notify();
    const press = this.answering.presses(held, docs);
    cx.timer.after(NEXT, (cx) =>
      cx.spawn(async (cx) => {
        if (!this.answering.begins(press)) return;
        await Promise.all([
          this.answering.release(held, cx),
          ...talks.map((doc) => this.answering.sendComments(doc, cx)),
        ]);
      }),
    );
    cx.timer.after(LATE_MS + NEXT, (cx) => cx.notify());
    return manyOf(held);
  }
  // Whether two or more wait to be sent, with one that was only just sent, so nothing changes under the pointer as that goes.
  isOneOfMany() {
    return this.once("many", () => this.manyWait());
  }
  manyWait() {
    const waits = this.answers()
        .groups.map((group) => [
          group,
          this.answering.waiting(group).filter((ask) => {
            const since = this.answering.since(group, ask);
            return since ? !isLate(since) : this.inSight.has(rowOf(group, ask)) && !this.answering.isUnseen(ask);
          }),
        ])
        .filter(([, asks]) => asks.length),
      { along, alone } = this.talks(waits);
    return isMore(manyOf(waits), along, alone);
  }
  // Send, right beside what it sends: the question `of`, or all of them. It's dim while that can't go, and as it closes with
  // what went, and as wide, so nothing moves. A board's question goes to HQ whoever asked it, which its tooltip says. A row's is
  // flat while two or more wait, since the heading's sends them all.
  // `seen` is what's said beside it (`saysOf`), where that was worked out before this is drawn.
  // `arrow` is the one in the box you type in, with no word on it.
  sendButton(
    t,
    id,
    of,
    {
      label = /** @type {any} */ (SEND),
      sending = false,
      card = null,
      tip = null,
      tall = SEND_PX,
      seen = null,
      arrow = false,
    } = {},
  ) {
    const radius = shortCorner(t, tall),
      parts = this.takes(of),
      { along, alone } = this.talks(parts, of),
      to = parts[0]?.[0].to ?? alone[0]?.to;
    const said = to ? (seen ?? this.saysOf(parts, of)) : null;
    if (to && !sending) stands(id, wordsOf(said));
    const el = h_flex()
      .id(id)
      .h(tall)
      .my((LINE_PX - tall) / 2)
      .px(SEND_X)
      .flex_none()
      .items_center()
      .line_height(`${LINE_PX}px`)
      .map(textStyle.button)
      .when(arrow, (el) => el.w(tall).px(0).justify_center());
    // Down until it closes with what went.
    const isQuiet = Boolean(of) && !card && this.isOneOfMany();
    if (arrow) label = sendIcon(isQuiet ? t.foreground : t.solid_foreground);
    return (
      isQuiet
        ? faced(t, id, el, { face: lookOf(t).key, over: lookOf(t).keyOver, press: lookOf(t).keyPress }, radius)
            .text_color(t.foreground)
            .child(label)
        : metal(t, id, el, label, { color: t.solid, words: t.solid_foreground, tall, radius, held: sending })
    )
      .when(sending, (el) => el.opacity(GOES_BACK.rests).on_click((_e, cx) => cx.stop_propagation()))
      .when(!sending, (el) =>
        el
          .map(
            tipOn(
              t,
              id,
              tip ??
                (to
                  ? { title: `${arrow ? "Send to" : "To"} ${called(to.name, to.address)}`, under: withThem(along) }
                  : null),
              tipNaming(
                t,
                (tip ? [...parts.map(([group]) => group), ...alone] : to ? [{ to }] : []).map(({ to }) => ({
                  name: called(to.name, to.address),
                  app: programAt(to.address),
                })),
              ),
            ),
          )
          .on_click((e, cx) => {
            cx.stop_propagation();
            // Pressed again on one that didn't go, it still goes, and on one that did it's left alone (`send`).
            const isEarly = pressOf(e, id) === "early";
            this.pressed(t, cx, (cx) => {
              if (isEarly) this.turnDown(of, EARLY, cx);
              else if (this.send(of, cx, card, of === null ? this.asOnScreen(said) : said) === false) turnedDown(id);
            });
          }),
      );
  }
  // A session as the line `id` names it, with a press on the name going there.
  linked(id, { name, address }) {
    return goingTo(id, name, address, (cx) => this.leave(cx, () => goTo(address)));
  }
  // Why one didn't go, under the question it was for.
  whyNot(t, group, ask, name) {
    return [...this.failure(t, group, ask, name), ...this.unsentBy(t, idOf(group, ask), name)];
  }
  failure(t, group, ask, name) {
    const why = this.answering.failure(group, ask);
    return why
      ? [
          div()
            .id(`send-failed-${name}`)
            .text_color(t.foreground)
            .line_height(`${LINE_PX}px`)
            .child(withSign(t, namedLines(t, why, [this.linked(`send-failed-${name}`, group.to)]), LINE_PX)),
        ]
      : [];
  }
  // One whose question is gone or changed has no row to say it on, so it's over them all until it's dismissed.
  missed(t) {
    return [
      ...this.tools.map((line, i) =>
        this.lay(
          `tool-${i}`,
          div()
            .px(distance.side)
            .py(distance.ends)
            .text_color(t.foreground)
            .line_height(`${LINE_PX}px`)
            .child(withSign(t, line, LINE_PX)),
        ),
      ),
      ...this.missedOnes(t),
      ...this.unsentBy(t, null, "all").map((el) => this.lay("unheeded-all", el.px(distance.side).py(distance.ends))),
    ];
  }
  missedOnes(t) {
    return this.answering.missed(this.answers().groups).map(({ ask, says, to, at }, i) =>
      this.lay(
        `missed-${i}`,
        h_flex()
          .id(`send-missed-${i}`)
          .pl(distance.side)
          .py(distance.ends)
          .gap(GAP)
          .flex_none()
          .items_start()
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_color(t.foreground)
              .line_height(`${LINE_PX}px`)
              .child(
                withSign(t, namedLines(t, says, [this.linked(`send-missed-${i}`, { name: to, address: at })]), LINE_PX),
              ),
          )
          .child(
            h_flex()
              .h(LINE_PX)
              .flex_none()
              .items_center()
              .child(
                iconButton(
                  `dismiss-${i}`,
                  "mods/tc-docs/x.svg",
                  true,
                  t,
                  (cx, e) => {
                    if (isTwice(e)) return;
                    this.answering.unfail([ask]);
                    cx.notify();
                  },
                  "Dismiss",
                ),
              ),
          ),
      ),
    );
  }

  // What you wrote for a line HQ took away before it went, with those (`left` in answering.js).
  leftOvers(t) {
    return this.answers().left.map((one, i) => this.leftOver(t, one, i));
  }
  // An × alone would throw your words away, so they can be sent or copied from here too. One that may have arrived, or that
  // something still asks, is only copied.
  leftOver(t, one, i) {
    const to = one.why === "gone" ? this.answering.takes(one) : null,
      sent = this.answering.leavingOf(one),
      name = to && called(to.name, to.address),
      isGoing = Boolean(sent?.at);
    const says = isGoing
        ? isHeld(sent.to.address, sent.at)
          ? (bothFailed(sent.to.address, sent.at, called(sent.to.name, sent.to.address)) ??
            waitsIn(called(sent.to.name, sent.to.address)))
          : onItsWay(called(sent.to.name, sent.to.address))
        : sent?.why
          ? `Couldn't send to ${called(sent.to.name, sent.to.address)}: ${sent.why}.`
          : LEFT[one.why](one),
      who = sent ? this.linked(`left-over-${i}`, sent.to) : null;
    const isCopied = this.copied === one.note.trim();
    const copy = textButton(
      `copy-left-${i}`,
      isCopied ? "Copied" : "Copy",
      t,
      (cx) => this.copyOut(one.note.trim(), cx),
      null,
      true,
    );
    const actions = isGoing
      ? isHeld(sent.to.address, sent.at)
        ? [bothButton(t, `both-left-${i}`, sent.to.address, sent.at)]
        : []
      : [
          ...(to
            ? [
                textButton(`send-left-${i}`, `Send to ${name}`, t, (cx) =>
                  cx.spawn((cx) => this.answering.sendLeft(one, to, cx)),
                ),
              ]
            : []),
          copy,
        ];
    return this.lay(
      `left-${i}`,
      h_flex()
        .id(`left-over-${i}`)
        .map(copiesPlainly)
        .px(distance.side)
        .py(distance.ends)
        .gap(distance.icon)
        .flex_none()
        .items_start()
        .line_height(`${LINE_PX}px`)
        .child(
          h_flex()
            .w(this.lead || ICON)
            .h(LINE_PX)
            .flex_none()
            .items_center()
            .child(firstIcon(PENCIL).text_color(t.muted)),
        )
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(
              div()
                .text_color(t.muted)
                .child(pretty(capital(one.title))),
            )
            .child(
              div()
                .text_color(lookOf(t).faint)
                .child(
                  namedLines(t, says, [
                    who ?? { name: one.why === "hq" ? "HQ" : called(one.to, one.at), app: programAt(one.at) },
                  ]),
                ),
            )
            .child(selectable(`left-over-${i}-says`, one.note.trim(), t.foreground, true))
            .when(actions.length > 0, (el) =>
              el.child(h_flex().mt(distance.ends).gap(distance.icon).children(actions)),
            ),
        )
        .child(
          h_flex()
            .h(LINE_PX)
            .flex_none()
            .items_center()
            .when(isGoing, (el) => el.invisible())
            .child(
              iconButton(
                `put-away-${i}`,
                "mods/tc-docs/x.svg",
                true,
                t,
                (cx, e) => {
                  if (isTwice(e)) return;
                  this.answering.putAway(one);
                  cx.notify();
                },
                "Dismiss",
              ),
            ),
        ),
    );
  }

  // Its button says Copied for a moment.
  copyOut(words, cx) {
    cx.write_to_clipboard(words);
    this.copied = words;
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(COPIED_MS);
      if (this.copied === words) this.copied = null;
      cx.notify();
    });
  }

  // ---- your requests that need you (request-rows.js)
  openRequest({ number }, cx) {
    const was = this.todo,
      shut = was && foldOf(was);
    this.todo = was === number ? null : number;
    if (this.todo) this.opens(foldOf(number), shut, was && `request ask-${was}`, cx);
    else this.moves?.fold(shut, false, cx);
    this.cards.reset();
    this.notes.own.keep();
    if (this.todo) this.reveal = `request ask-${number}`;
    cx.notify();
  }
  settleRequest(ask, as, cx) {
    if (this.todo) this.moves?.fold(foldOf(this.todo), false, cx);
    this.todo = null;
    this.settled.settle(ask, as, cx, (cx) => cx.notify(), this.notes);
    this.changed(cx);
  }
  // One press for its words and its page. Its steps are in sight for when you're there, and its button says "I've done it" a moment later.
  startRequest(ask, page, cx) {
    start(ask);
    if (this.todo !== ask.number) this.openRequest(ask, cx);
    if (ask.copy) this.copyOut(ask.copy, cx);
    if (page) openOut(page, cx);
    this.changed(cx);
    cx.timer.after(TURNS, (cx) => this.changed(cx));
  }
  sendsAgain(key, cx) {
    this.checks.sendAgain(key);
    this.changed(cx);
  }
  isThere(key, cx) {
    this.checks.isThere(key);
    this.changed(cx);
  }
  bringBack(ask, cx) {
    this.settled.bringBack(ask);
    this.changed(cx);
  }
  undoRequest(ask, cx) {
    this.settled.undo(ask, cx);
    this.changed(cx);
  }
  // Home hears of it at once too.
  changed(cx) {
    this.asOf = null;
    this.turned();
    cx.notify();
  }
  hqAt() {
    return hqTerminal()?.address ?? null;
  }
  // As tall as a question's.
  noteBox(t, name, ask) {
    const sizes = { padX: BOX_X, padY: BOX_Y, gap: GAP, line: LINE_PX, mark: LETTER_PX };
    return this.notes.box(t, name, ask, (press) => press, sizes);
  }
  goTo(address, cx) {
    this.leave(cx, () => goTo(address));
  }
  linesOf(title, room, ends) {
    return titleLines(title, room, ends);
  }
  oneLine(words) {
    return line(words);
  }
  // What opens under a row, moving where the theme has motion.
  unfolds(t, id, open, inside) {
    return motionOf(t)?.folded(id, open, inside) ?? (open ? inside() : []);
  }

  doc(t, doc, now, room, done = false) {
    // One sent back and asked again says so, since the doc's own line is from before the answers.
    const asked = (toldKept(DOC_QUESTIONS) ?? []).find((one) => one.path === doc.path),
      asker = asked?.to,
      owner = this.owner(doc.path, asker?.name, asker?.address);
    const ids = idsOf(doc);
    const back = asked
      ? asked.questions.filter((q) => q.id && answersTo(asked).said[q.key]?.returned).map((q) => q.id)
      : [];
    const ask = back.length
      ? `Still asks ${listOf(back)} after your answer`
      : doc.ask
          .replaceAll("`", "")
          .slice(ids.length === 1 && doc.ask.startsWith(`${ids[0]}. `) ? ids[0].length + 2 : 0);
    // Choices here would go to a session that's only a guess, so it says why there are none. Its card still has what it asks.
    const unsure = asker?.guessed && !back.length;
    // Its first question's number leads it, as a question's own does, so it can be found from the number HQ said. All of
    // them go in the line under the title, or this title would start further in than the others, except where its own words have them.
    const words = unsure
      ? "Answer in the doc, since it may not be theirs"
      : ids.length > 1 && !back.length && !doc.ask.startsWith(`${ids[0]}. `)
        ? `${numbersOf(ids)}: ${ask}`
        : ask;
    const saved = day(doc.at, { now });
    const draw = (t) => {
      const row = h_flex()
        .id(`needs-${doc.path}`)
        .px(distance.side)
        .py(distance.ends)
        .gap(distance.icon)
        .flex_none()
        .items_start()
        .rounded(lookOf(t).corner)
        .cursor_pointer()
        .map(lights(t, `needs-${doc.path}`))
        .on_click((_e, cx) => this.leave(cx, () => openDoc(doc.path)))
        .child(this.start(t, doc.path, ids.length ? number(t, ids[0]) : docMark(t), done))
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .when(done, (el) => el.text_color(t.muted))
            .child(
              h_flex()
                .gap(GAP)
                .child(nameWeight(line(doc.title)).id(`doc-title-${doc.path}`).flex_1().min_w(0))
                .child(line(saved).id(`saved-${doc.path}`).flex_none().text_color(lookOf(t).faint))
                .child(this.docButton(t, `needs-open-${doc.path}`, "Open it", () => openDoc(doc.path))),
            )
            .child(this.says(t, doc.path, owner, words, room)),
        );
      return this.cards.card(
        `needs-${doc.path}`,
        t,
        row,
        () =>
          docCard(t, {
            title: doc.title,
            owner,
            task: owner.goal,
            when: `Updated ${day(doc.at, { now, within: true, time: true })}`,
            why: doc.why,
            ask,
            questions: stillAsked(asked),
            points: doc.points,
          }),
        { beside: true },
      );
    };
    const looks = [doc.title, saved, ids, words, owner, room, done];
    return this.apart(t, `needs-${doc.path}`, draw, looks);
  }

  // A doc with comments you made and haven't sent. They ask nothing of you, so the red count leaves them out.
  comments(t, talk, room, done = false) {
    const { path, title, to, list, writing } = talk,
      name = `comments-${path}`,
      owner = this.owner(path, to?.name, to?.address),
      why = this.answering.commentsFailed(talk),
      n = list.length,
      goes = this.talks(this.takes()).along.some(({ key }) => key === talk.key), // With an answer that's ready.
      unsaved = writing ? `${n ? writing : count(writing, "comment")} not saved yet` : "";
    const all = done
      ? `Sent ${count(n, "comment")}`
      : !n
        ? unsaved
        : to || goes
          ? [`${count(n, "comment")} not sent`, unsaved].filter(Boolean).join(", ")
          : `${count(n, "comment")} to send from its doc`;
    // With no room for all of it, the project goes first, and then what the Send beside it says anyway.
    const sends = Boolean(to) && n > 0 && !done,
      free = room - (sends ? textPx(SEND, TEXT) + 2 * SEND_X + GAP : 0) - ICON - NAME_GAP - 4,
      fits = (words, place) =>
        textPx(spaced([called(owner.name, owner.address), place].filter(Boolean).join(" "), words), TEXT) <= free,
      whose = fits(all, inProject(owner.project, false, this.usual)) ? owner : { ...owner, project: null },
      words = sends && !fits(all) ? count(n, "comment") : all,
      seen = sends ? this.saysOf([], talkOf(talk)) : null,
      saying = seen && wordsOf(seen);
    const draw = (t) =>
      h_flex()
        .id(name)
        .px(distance.side)
        .pt(distance.ends)
        .pb(ROW_PAD)
        .gap(distance.icon)
        .flex_none()
        .items_start()
        .rounded(lookOf(t).corner)
        .cursor_pointer()
        .map(lights(t, name))
        .on_click((_e, cx) => this.leave(cx, () => openDoc(path)))
        .child(this.start(t, name, firstIcon("mods/tc-docs/message-square.svg").text_color(t.muted), done))
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .when(done, (el) => el.text_color(t.muted))
            .child(
              h_flex()
                .gap(GAP)
                .child(
                  nameWeight(line(title))
                    .id(`${name}-title`)
                    .map(tipOn(t, `${name}-title`, title, { cut: TEXT }))
                    .flex_1()
                    .min_w(0),
                )
                .child(this.docButton(t, `${name}-open`, "Open it", () => openDoc(path))),
            )
            .child(
              this.says(t, name, whose, words, sends ? free + ICON + NAME_GAP : room, {
                end: sends ? this.sendButton(t, `send-${name}`, talkOf(talk), { tall: ROW_SEND_PX, seen }) : null,
              }),
            )
            .when(Boolean(why) && !done, (el) =>
              el.child(
                div()
                  .id(`${name}-failed`)
                  .text_color(t.foreground)
                  .line_height(`${LINE_PX}px`)
                  .child(withSign(t, namedLines(t, why, to ? [this.linked(`${name}-failed`, to)] : []), LINE_PX)),
              ),
            )
            .children(done ? [] : this.unsentBy(t, talkOf(talk), name)),
        );
    const looks = [title, to, words, owner, room, done, why];
    if (sends)
      looks.push(saying, this.turnedDown, this.isOneOfMany(), this.unheeded?.of === talkOf(talk) && this.unheeded.says);
    return this.apart(t, name, draw, looks);
  }

  // Answers that look sent and haven't arrived, in one quiet line for each session, which a click goes to. Nothing is wrong yet
  // and there's nothing you have to do, so it isn't red and the count leaves it out. Its button ends the line, or goes under words
  // too long for that. One press sends all that waits for a session, so only the `first` line for it has one.
  lateRow(t, one, room, first) {
    const { group, asks, comments, since } = one,
      { to } = group,
      name = called(to.name, to.address),
      id = `late-${group.id}`,
      it = asks.length + (comments ?? 0) === 1,
      who = [{ name, app: programAt(to.address) }],
      says = bothFailed(to.address, since, name) ?? this.lateSays(name, one);
    const beside = !first || namedPx(says, who) + GAP + bothPx() <= room,
      both = bothButton(t, `${id}-both`, to.address, since);
    return h_flex()
      .id(id)
      .px(distance.side)
      .py(distance.ends)
      .gap(distance.icon)
      .flex_none()
      .items_start()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .text_color(t.muted)
      .map(lights(t, id))
      .map(tipOn(t, id, heldTip(it)))
      .on_click((_e, cx) => this.leave(cx, () => goTo(to.address)))
      .child(
        h_flex()
          .w(this.lead)
          .h(LINE_PX)
          .flex_none()
          .items_center()
          .child(firstIcon(CLOCK).text_color(lookOf(t).faint)),
      )
      .child(
        (beside ? h_flex().items_center() : v_flex().items_start())
          .flex_1()
          .min_w(0)
          .gap(beside ? GAP : 6)
          .child(
            div()
              .map((el) => (beside ? el.flex_1().min_w(0) : el.w_full()))
              .line_height(`${LINE_PX}px`)
              .child(namedLines(t, says, who)),
          )
          .children(first ? [beside ? both.my((LINE_PX - ROW) / 2) : both] : []),
      );
  }
  lateSays(name, { asks, comments }) {
    if (comments) return waitsIn(name, comments > 1 ? `${comments} comments` : "Your comment", comments === 1);
    return waitsIn(
      name,
      this.answering.tagsOf(asks) ??
        (asks.length > 1 ? `${asks.length} answers` : `Your answer${asks[0].id ? ` to ${asks[0].id}` : ""}`),
      asks.length === 1,
    );
  }

  // Docs that asked before yesterday, in one quiet line the red count leaves out: a reminder, and
  // the way to them.
  older(t, count) {
    return this.quietRow(t, "older-docs", [`${count} older waiting`], () => openList());
  }
  // Over the choices that are live already, which are last, since nothing waits on them.
  pickedRow(t, { pick, many }, room) {
    // A pick has no number, so its words start where the lines' around it do, however wide the numbers of the questions are.
    const at = { lead: ICON, high: LINE_PX, over: this.spins.map(({ key }) => key) };
    if (many)
      return manyRow(
        t,
        many,
        this.picks.open.has(many.key),
        { ...at, heading: true, pad: (ROW - LINE_PX) / 2 },
        (cx) => {
          this.foldsUnder(many.key, opensLine(this.picks.open, many.key), cx);
          this.picks.keep();
          cx.notify();
        },
      )
        .mb(HEADING_BOTTOM)
        .map(textStyle.detail);
    return pickRow(
      t,
      pick,
      { ...at, room },
      {
        doc: (cx) => this.leave(cx, () => openDoc(pick.path, this.picks.of(pick.row) ?? {})),
        change: (cx) => this.changePick(pick.row, cx),
      },
    );
  }
  // How many you set aside, which opens them right under it.
  setAsideLine(t, many) {
    return this.quietRow(
      t,
      "set-aside",
      ["Set aside", String(many)],
      null,
      div()
        .flex_none()
        .map(inkFirst("chevron-down.svg"))
        .child(foldArrow(t, "set-aside-arrow", this.asides)),
    ).on_click((_e, cx) => {
      this.asides = !this.asides;
      this.foldsUnder("aside", this.asides, cx, "set-aside");
      cx.notify();
    });
  }
  // Answers one that has nothing to pick with "Done", and sends that at once: where it doesn't go, it's there with its Send.
  doneButton(t, id, group, ask) {
    const { answering } = this,
      of = idOf(group, ask),
      to = group.to.address,
      reads = JSON.stringify(wordsFor(ask));
    // The row can be older than what it stands for, and words of yours can be in a box on Home or in another window. So every box for it closes
    // first, which keeps what's in it, and only a question that still reads the same, with nothing said to it, gets the word. That's looked at
    // again right before it goes (`confirmed`), and nothing else goes along.
    const isSame = (group, ask) =>
      group.to.address === to && isToDo(ask) && !answering.isBehind(ask) && JSON.stringify(wordsFor(ask)) === reads;
    const done = (cx) => {
      const { own } = this,
        typed = own.draft(of)?.trim();
      closeBoxes(namesOfAsked(ask));
      this.fromHome(cx);
      answering.catchUp();
      this.asOf = null;
      const { groups } = this.answers(),
        its = groups.find(({ asks }) => asks.some((one) => nameOfAsked(one) === nameOfAsked(ask))),
        now = its?.asks.find((one) => nameOfAsked(one) === nameOfAsked(ask)),
        has = now && answering.shown(its, now);
      if (
        !now ||
        loading() ||
        typed ||
        isStillToKeep(now) ||
        isAside(namesOfAsked(now), this.news) ||
        !isSame(its, now) ||
        has.note?.trim() ||
        has.pick ||
        has.sent ||
        has.was ||
        answering.holds(its, now)
      )
        return this.changed(cx); // Its row says what's so by now.
      answering.note(now, DONE);
      const matches = (group, ask) => isSame(group, ask) && answering.answer(ask).note === DONE;
      this.letGo([[its, [now]]], cx, { confirmed: { ways: [], matches } });
    };
    return lowButton(
      id,
      DONE,
      t,
      (cx, e) => {
        if (!isTwice(e)) this.pressed(t, cx, done);
      },
      false,
      ROW_SEND_PX,
    ).my((LINE_PX - ROW_SEND_PX) / 2);
  }

  // Ends a row there.
  backButton(t, name, ask) {
    const back = (cx) => {
      takeBack(namesOfAsked(ask));
      this.asOf = null;
      this.sayRests();
      this.turned();
      cx.notify();
    };
    return lowButton(`aside-back-${name}`, "Bring back", t, back, false, ROW_SEND_PX).my((LINE_PX - ROW_SEND_PX) / 2);
  }
  // A way on under the rows, its words in line with theirs, or a line that folds: a heading like Decided's under it, as heavy, and its words
  // where every heading's start however wide the numbers of the rows are.
  quietRow(t, id, [words, many = null], go, arrow = null) {
    return h_flex()
      .id(id)
      .h(ROW)
      .when(Boolean(arrow), (el) => el.mb(HEADING_BOTTOM)) // One that folds is a heading, like the lines of picks it stands under.
      .px(distance.side)
      .gap(distance.icon)
      .flex_none()
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .text_color(lookOf(t).faint)
      .map(lights(t, id))
      .when(Boolean(go), (el) => el.on_click((_e, cx) => this.leave(cx, go)))
      .when(Boolean(arrow), textStyle.detail)
      .child(
        div()
          .w(arrow ? ICON : this.lead)
          .flex_none()
          .children([arrow].filter(Boolean)),
      )
      .child(arrow ? div().map(textStyle.section).child(words) : words)
      .when(Boolean(many), (el) => el.child(div().child(many)));
  }
}

// Which tab you're in, wherever in it the keyboard is.
const tabNow = () => {
  const { space, tab } = focused() ?? {};
  return JSON.stringify([space, tab]);
};
// Where you are, to tell once you've gone elsewhere.
const place = () => {
  const { space, tab, pane, terminal } = focused() ?? {};
  return JSON.stringify([space, tab, pane, terminal]);
};

// The sessions but HQ, and the address of the one with this name, or null when none or two have it.
const workers = () =>
  onceADraw(workers, () => terminals().filter((k) => k.state === "live" && k.program?.agent && !isHq(k)));
// Each one's address by its name, and null for a name two of them have.
const byName = () =>
  onceADraw(byName, () => {
    const all = new Map();
    for (const k of workers()) {
      const name = nameOf(k)?.toLowerCase();
      if (name) all.set(name, all.has(name) ? null : k.address);
    }
    return all;
  });
const RESTS = new Set(["done", "idle", "waiting"]);
// Started by HQ, or by a session HQ started.
const isUnderHq = (k, byAddress) => {
  for (let up = byAddress.get(k.parent); up; up = byAddress.get(up.parent)) if (isHq(up)) return true;
  return false;
};
const oneNamed = (name) => (name && byName().get(name.toLowerCase())) || null;
// HQ's lines that end in "me" and are older than your answer, as { name: { line, asks } }: the one there when a question of that session
// (`of`, in `all`) was first seen answered, until HQ changes it. `asks` is the ones seen, so none marks a line HQ writes after it. It's
// kept past a question leaving the board and a reload, since HQ can take that off before it writes the line.
const behindNow = (was, held, all) =>
  Object.fromEntries(
    [...new Set([...held.keys(), ...Object.keys(was)])]
      .map((name) => {
        const line = held.get(name)?.line ?? null,
          its = all.filter(({ of }) => of && of === oneNamed(name)),
          seen = (was[name]?.asks ?? []).filter((id) => !its.some((one) => one.id === id && one.open)),
          news = its.filter(({ id, open }) => !open && !seen.includes(id)).map(({ id }) => id);
        return [name, { line: news.length || was[name]?.line === line ? line : null, asks: [...seen, ...news] }];
      })
      .filter(([, { line, asks }]) => line || asks.some((id) => all.some((one) => one.id === id))),
  );
// What the recommended choice has you do in the session itself, like "Type yes here", or null for one that's only an answer.
const DO = /^(?:type|say|paste)\b.*\bhere\b/i;
const doesOf = (ask) => {
  const label = ask.options.find((o) => o.recommended)?.label;
  // Its row isn't the only place that says this, and on Home "here" would be nowhere.
  return label && DO.test(label) ? label.replace(/\bhere\b(?!.*\bhere\b)/i, "in the session") : null;
};
// What HQ says in its `holding` file while it starts nothing new, like "until 3:40pm". Null without one.
export const heldFor = (file) => file?.split("\n")[0].trim().slice(0, 80) || null;
// Opens the folded sidebar with the Inbox open.
const unfold = () => {
  localStorage.setItem(FOLDED, "false");
  toggleSidebar();
};
// What each thing that needs you is known by. One of HQ's goes without its words, which HQ can change, and one that a doc asks too has the doc's
// key as well, so it's no news as HQ takes it up. A doc's own can have no number, or one its last round had.
const needsIn = ({ local, waiting, docs, requests }) => [
  ...local.map(({ address }) => [`agent ${address}`]),
  ...waiting.map(({ boardKey, id, who, path, doc, key }) => [
    ...(!boardKey || doc ? [`doc ${path} ${key}`] : []),
    ...(boardKey ? [`question ${id} ${who ?? ""} ${path ?? ""}`] : []),
  ]),
  ...docs.map(({ path }) => [`doc ${path}`]),
  ...requests.map(({ number, went }) => [`request ${number} ${went}`]),
];
// Whether it has rows to fold.
const listed = ({ stopped, shown, docs, requests, settled, checked, away, older, comments, aside, live }) =>
  [stopped, shown, docs, requests, settled, checked, away, comments].some((some) => some.length) ||
  older + aside.size + live.size > 0;
// The mark on a doc to read, which is quiet, since the heading's red dot says these need you, and its button says it's a doc.
const docMark = (t) => div().size(6).rounded(3).bg(t.muted);
// Whether an answer in the log is to a question here. Numbers are used again, by HQ each session and by a doc in its next
// round, so it takes the same words too. One on HQ's board can say a doc's question another way, so there the number is
// enough until the doc's own words are known. `gone` is the doc of one whose file isn't there anymore. The words come last,
// since they cost the most and this runs for every answer of the week on every draw.
const isAsk = (one, ask) => {
  if (ask.again) return ask.again.row === one.row; // It's that very answer, opened again.
  if (one.id ? String(ask.id) !== String(one.id) : ask.key !== one.key) return false;
  const path = one.doc ? slash(one.doc) : one.gone;
  if (path && ask.path) {
    if (path !== ask.path) return false;
    if (ask.boardKey && !ask.inDoc && !ask.apart) return true;
  }
  return [ask.title, ask.inDoc].some((title) => sameQuestion(one.title, title));
};
// Whether a doc still has the question an answer was for. HQ words some its own way, so then it goes by the same choice under the same number.
function isInDoc({ id, key, title, pick, says, over = [] }, q) {
  if (id ? String(q.id) !== String(id) : q.key !== key) return false;
  if (sameQuestion(q.title, title)) return true;
  const was = [
    { letter: pick, label: says ?? "" },
    ...over.map((one) => ({ letter: one.letter, label: one.says ?? "" })),
  ];
  return Boolean(id && pick) && sameChoice(pick, was, q.options ?? []) && holdsUp(pick, was, title, q.title);
}
// Two sessions can each have asked the same under one number, and with a doc gone only who asked tells them apart.
const isAnothers = (one, ask) =>
  !(one.doc && ask.path) &&
  Boolean(ask.who && one.by) &&
  ![ask.who, one.by].some((name) => /^hq$/i.test(name)) &&
  ask.who.toLowerCase() !== one.by.toLowerCase();
// The numbers of the questions a doc still asks.
const idsOf = (doc) =>
  stillAsked((toldKept(DOC_QUESTIONS) ?? []).find((one) => one.path === doc.path))
    .map(({ id }) => id)
    .filter(Boolean);
// Them as they're said, like "84 to 91" or "84, 86". Past two of those the rest are a count, so the title keeps its room.
export function numbersOf(ids) {
  const runs = [];
  for (const id of ids) {
    const run = runs.at(-1);
    if (run && Number(id) === Number(run.at(-1)) + 1) run.push(id);
    else runs.push([id]);
  }
  const said = runs.flatMap((run) =>
      run.length > 2
        ? [{ says: `${run[0]}–${run.at(-1)}`, of: run.length }]
        : run.map((id) => ({ says: String(id), of: 1 })),
    ),
    rest = said.slice(2).reduce((sum, { of }) => sum + of, 0);
  return (
    said
      .slice(0, 2)
      .map(({ says }) => says)
      .join(", ") + (rest ? ` +${rest}` : "")
  );
}
// What its rows move with, which a test's bare theme has none of.
const motionOf = (t) => (t.motion instanceof Motion ? t.motion : null);
// Its row in the list, named as the row's element is, which its words aren't in.
const rowOf = (group, ask) => `question ${nameOfAsk(group, ask)}`;
// A question's number, or how many wait. On a question it takes an icon's place, where two digits
// fit, so every question's words start on one column; a third widens it. The widest two run a
// pixel over, into the gap, so they're kept on one line. It starts where the icons do.
const number = (t, n, color = t.muted) =>
  div()
    .flex_none()
    .whitespace_nowrap()
    .h(LINE_PX)
    .line_height(`${LINE_PX}px`)
    .map(textStyle.emphasis)
    .text_color(color)
    .child(String(n));
// The Docs part in the sidebar opens it, where the person has the page set to open.
// At one question, for a row that has one.
const openDoc = (path, ask = null) =>
  run(`tc-docs.read=${path}${ask ? `#${ask.id ?? ask.again?.key ?? ask.key}` : ""}`);
