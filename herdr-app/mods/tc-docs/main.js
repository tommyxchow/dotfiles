// One page in Herdr that changes in place: Home, Agents, Docs, Activity or Analytics (shared/pages.js), in a tab of its own or in a
// split beside a session. This file is what holds them, and Docs itself: the plans and reports agents write. The list opens with the docs that need you, each with what it asks, then what is
// unread, then the rest by day, each task a row that opens on its docs, or by kind (about.js). A doc opens as a page
// of its own, with a blue dot before each section that's new since you read it, blue behind what's new among older words,
// and a small one at the bottom that steps through those (changes.js).
//
// - `{ part: "sidebar" }` is the one in the sidebar. It draws the page buttons where the top row has no room for them (sidebar-pages.js), and does
//   what goes on with no page open: it sends your answers and keeps the docs that need you. Anything else is the page.
// - Home and Agents are home-page.js, and Activity, the log of what agents shipped and what was decided, activity-page.js.
//   Analytics, how the week or the month went in charts, is analytics-page.js. Each is drawn in place of a doc, so Back, Forward and a reload treat it as one.
// - It reads the folders in shared/docs-page.js and never edits a doc.
// - docs.js holds what a doc says and where it goes, tested in docs.test.mjs.
// - Herdr's markdown text can't draw images or jump to a heading, so a doc is drawn in
//   pieces, each a direct child of one scroll area (shared/markdown.js and shared/page.js).
// - Every doc opens with the same summary under its title: the result, a few points, what's new, what it asks of you, and why you have it.
//   It's drawn from what the doc says already (tldr.js, `topOf`), and a part with nothing to say isn't there.
// - A doc that needs you leads with the one thing it asks for, as a button (next.js). A step for a
//   session opens it with the words typed in and, for a doc's step, a bar to send them with (typing.js, `{ part: "send" }`).
// - The session a doc is from ends its row's line and leads its page as a link to it.
// - A block of code has a button that copies it, one that wraps it when a line is too long, and one
//   that types it into a session when the line above hands it to one.
// - The copy button by a doc's title, on its row, or by a heading copies where that is, its title and
//   path, to paste to a session. The one by words just selected copies those words and where they are, on one line,
//   and one beside it opens a comment on them.
// - The doc on screen and its section are kept in shared state (HERE in shared/open-page.js), where a
//   session looks up what "this doc" means.
// - Find marks every match in the open doc and scrolls to one, with the Changes panel's keys:
//   Ctrl+F, Enter, Shift+Enter and Escape.
// - A doc's lettered choices are cards to pick from while it needs you, and one message takes
//   every answer to the session that asked (answers.js, with what a question is in questions.js).
// - Any part of a doc takes a comment, from a button beside it or in an enlarged picture's bar, and all of it takes one from the bar over the page, which sends those too (comments.js, with where
//   each belongs once the doc is saved again in comment-store.js).
// - A doc that says it has nothing for you starts out read, so what's left unread is worth reading.
// - Commands for keys.json or `herdr-app do tc-docs.<command>`: home for the docs list, search=<words>, back, forward,
//   open=<file name or path>, press=soon=<ms> <key> for a doc's tab, whose doc is drawn that much later, folder=<name> to open or close one in the list, project=<a lane, a project, or all> for what the pages and the Inbox show, view=<day or kind>, unfold=<reading, day:Older, kind:plan or older:plan> to fold a section or open it, go=<the same> to go to one, only=<kind> for a search, close, close=<file name or path>, pin=<key> to pin a doc's tab or unpin it, place=<key>//<another key> to put its tab before that one's, or last with nothing after the //, bring-back for the tabs that closed at once, jump=<n>, top, done, unread and highlights, which all go either way, wide, find, find=<words>, find-next, find-prev, image and
//   image=<scale> for the first image enlarged, next-image and prev-image; picture=<over, menu, copy or path> for the pointer on the first image, a right click on it and what that offers; next-change and prev-change for what changed since you read it; next-question and prev-question for what the doc asks; next-ask for the next doc that needs you, next-ask-pin for the same with this one's tab pinned, next-ask=<path> for that one, and reading for the list at Worth reading; answer=<number and letter, like 20c>,
//   recommended and send for a doc's questions; tour to go through every question that needs you, then tour=skip, tour=aside, or tour=<letter> on one that's in no doc; comment=<over, open, add, edit, remove, undo, cancel or whole> <part, from 1, or 0 for the verdict> <words> for a comment on it; font=<allo or a value in serifs.js> for the reading font; ask=<path>#<question> for an open doc at that question; press=keys to give the page the keyboard back;
//   step for the doc's button when it types or copies, and copy=<n>, wrap=<n> and type=<n> for the nth block of code;
//   requests=<list, board, timeline or other> for your requests on Home, and request=<number> opens one there; move=<below, beside, left, above or tab> for where the page goes, this time only.
//   `to=<pane> <command>` is for the page in that pane. Any other goes to one of the pages on screen (`isFor`).
//   `page=<home, agents, docs, activity or analytics>` opens one of the pages, and `budget=<dollars>` sets the week's on a plan with no
//   windows, for the usage bars. `budget=300 month` is a month's, `budget=300 500 month` one with a limit past what you aim for, and `budget=0` takes it away.
//   `wait=<path> from <terminal>` is how a session says a doc is finished, and its answers go to that terminal's session.
//   It opens nothing: one that needs you joins those that do, and any other is unread in the list.
//   `read=<path>` opens a doc right away where pages open,
//   for a click elsewhere or when you ask a session to see it, and `read=<path>#<question or section>` at that place.
//   `link=<address>` does what a press on that link in a terminal does, for a program that takes its own clicks, as Claude Code
//   does (plugins/doc-links). Any file on this computer opens, or a line at the top says why not.
//   `pull=<address> from <terminal>` opens a pull request in Changes for a session that's done with it, as long as that session is in front:
//   over anything else it would take what you're reading away. It leaves one that's open as it is, and never goes to the browser.
//   `activity` opens Activity there, `activity=<id>` with that entry open, `activity=<kind>` with only those, like decided,
//   `activity=week` and `activity=month` those views of it,
//   `activity=<kind>/<id>` with one of those open, and `report=<id>` with its whole report.
//   `mark-read=<path>` and `mark-done=<path>` mark a doc without showing it, several at once with a |
//   between them; Herdr's log says which paths aren't docs, or fit more than one.
//   `reply=<comment> <words>` puts a session's answer under your comment, by the id the message it came in gives, and
//   `reply=<comment>@<terminal> <words>` says whose it is.
//   `wave-off=<path>` keeps one out of the Inbox's "Reads" for good, and `wave-back=<path>` lets it in again.
//   `read-worth=<path>` is a press there: `read`, and it won't be back.
// - Every icon is in the list all our panels share (herdr-app/icons.mjs), and this folder has any that more than one of them draws.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, InputState } from "gpui-base";
import {
  appHome,
  closeOverlay,
  spaces,
  theme,
  settings,
  shared,
  nextCommand,
  checking,
  props,
  notify,
  home,
  layout,
  panes,
  window,
} from "herdr";
import {
  groupDocs,
  unreadCount,
  byTask,
  taskName,
  byDay,
  needsYou,
  statusOf,
  brief,
  when,
  whenIn,
  docLink,
  findIn,
  readyToFind,
  readMore,
  sameMatch,
  shareAbove,
  gist,
  faceOf,
  tally,
  beside,
  handsTo,
  isReport,
  verdictIn,
  verdictLeads,
  isUnopened,
  looksOf,
} from "./docs.js";
import { forLooking } from "./looking.js";
import { asTable, chartPiece, tablePage } from "./doc-chart.js";
import { readAt } from "./store.js";
import { dayOf } from "./shared/activity.js";
import { clearOldSends } from "./shared/deliver.js";
import { searchDocs, standingFor } from "./search-docs.js";
import { linesFor } from "./shared/found-line.js";
import { withMarks } from "./shared/found-marks.js";
import { MOST_OF_THEM, spotsIn } from "./shared/words.js";
import { aboutOf, KINDS } from "./about.js";
import { turnCard } from "./turn-card.js";
import { Harnesses } from "./harness.js";
import {
  loadDocs,
  areWordsReady,
  areWordsStuck,
  lastDocs,
  readyWords,
  wordsOfDocs,
  holdDocs,
  lives,
  HEARD_MS,
  LET_GO,
  readAlone,
  readFresh,
  areReady,
  recallMarks,
  linesAbove,
  readVisitor,
  state,
  unread,
  watchUnread,
  reads,
  firstRun,
  setDone,
  setAllDone,
  followSends,
  askAgain,
  markRead,
  markUnread,
  setWaved,
  markSent,
  markOpened,
  forgetMarks,
  marks,
  marksReady,
  lastRead,
  copyImage,
  folderThere,
  openDocs,
  staleDocs,
  lookedAt,
  lookedTimes,
  picturesNew,
  saveNext,
  saveRead,
} from "./store.js";
import {
  IN_MENU,
  MANY,
  asStored,
  closedTimes,
  followKept,
  holdTabs,
  isFirstTidy,
  isHeldTab,
  isKeptTab,
  keepTab,
  pinnedFirst,
  keptTabs,
  sayClosed,
  sayOpened,
  sayTogether,
  spentTabs,
  wentTogether,
} from "./tidy-tabs.js";
import { nextOf } from "./next.js";
import { drawAnimal } from "./shared/animals.js";
import { animalAt, inLine, namesOf, putFirst } from "./shared/who.js";
import { NAME_GAP, named as naming, programAt } from "./shared/session-line.js";
import { unzoomed, windowRoom } from "./shared/place.js";
import { isDoing } from "./shared/doc-updates.js";
import { within as fitIn } from "./shared/page.js";
import { tendStarts } from "./shared/panel-start.js";
import { standsAlone } from "./shared/stands-alone.js";
import { agentOf, inPile, nextIn, pileOf, whyOf } from "./pile.js";
import { inboxAsks, knowsAsks, openInInbox, outsideDocs } from "./onward.js";
import { InOrder, listParts } from "./in-order.js";
import { SendBar, typeInto } from "./typing.js";
import { DOC_LIST, PLANS, TODAY, asksNow, isEarlierDay, isRange, isToday } from "./shared/docs-page.js";
import { TodayFront, columnOf, lineOf, liveOn } from "./today-front.js";
import { copyRange, openSays, rangeParts } from "./range-front.js";
import { TodayPage } from "./today-page.js";
import { TodayDays } from "./today-dates.js";
import { Dates } from "./activity-dates.js";
import { AWAY, partOfDay } from "./shared/today-front.js";
import { NAME_WIDER } from "./shared/names.js";
import { quietDot, unreadDot } from "./shared/news-dot.js";
import { sessionFinder, goToSession } from "./shared/doc-session.js";
import { ASKING, HOME_ANSWERS, NEEDS, TO_SEND, WORK, STALE_MS, heardOf, homeData } from "./shared/home-data.js";
import { SETTLED } from "./shared/asked-settled.js";
import { CLOSED, keepBoxes, ownClosed } from "./shared/one-box.js";
import { STARTED, TURNS } from "./shared/request-do.js";
import {
  isOpen,
  isSame,
  staysBehind,
  stillAsked,
  walkAlong,
  walkAt,
  walkBack,
  walkFrom,
  walkNow,
  walkOn,
  walkPast,
} from "./shared/tour.js";
import { Pressed } from "./answer-rows.js";
import { HomeWords } from "./home-words.js";
import { ASK_END, askPage } from "./ask-page.js";
import { SHOW, madeOn } from "./shared/made-for-you.js";
import { sameQuestion } from "./shared/answer-text.js";
import { decisionFrom, pieceWith } from "./shared/decided-place.js";
import { STAGES, stageSays } from "./shared/stages.js";
import { hear, holdStill, news, saveKept, tell, told, toldKept } from "./shared/tell.js";
import {
  elsewhere as saysElsewhere,
  here,
  inProject,
  isMany,
  noneHere,
  only as onlyProject,
  placeOf as placeSaid,
  usualIn,
  projectIn,
  projectOf,
  projectsKey,
  showOnly,
} from "./shared/projects.js";
import { findPlaces, isDue as isPlacingDue } from "./placing.js";
import { SERIFS } from "./shared/serifs.js";
import { ACTIVITY, ActivityPage } from "./activity-page.js";
import { ANALYTICS, AnalyticsPage } from "./analytics-page.js";
import { docPath, loggedIn } from "./logged-in.js";
import { RowViews, onView } from "./shared/row-views.js";
import { Unseen, asPage, outOfSight } from "./shared/unseen.js";
import { AGENTS, HOME, HomePage, unfold, unfoldedOn } from "./home-page.js";
import { headlineOf } from "./home-needs.js";
import { TALL } from "./home-style.js";
import { awayButton, signIcon, goTo as toSession } from "./home-parts.js";
import { setBudget } from "./home-facts.js";
import { budgetIn } from "./shared/usage.js";
import { copyWidth } from "./picture-size.js";
import { fitPages, sidebarPages } from "./sidebar-pages.js";
import { BACK, GROW, ImageView, UNDER_MS, pace, pictureShade } from "./image-view.js";
import { Said } from "./said.js";
import { STRANDED, forTheme, pictureIn, pictureKind, sameSize, waits } from "./shared/doc-images.js";
import {
  canReady,
  isReady,
  learnSizes,
  preparePicture,
  preparePictures,
  readyPicture,
  readyPictures,
  recallPictures,
  tidyPictures,
} from "./doc-pictures.js";
import {
  Answers,
  bringBack,
  COPY_OVER,
  SEND_OVER,
  choiceAt,
  choicesOf,
  askNow,
  isAtRest,
  holdsWords,
  askedBy,
  asker,
  follow,
  sendsTo,
  publishComments,
  publishPlans,
  publishQuestions,
  playing,
  settle,
  settleNamed,
  whereNow,
} from "./answers.js";
import { asName, capital, named, shownLetter } from "./shared/decision.js";
import { answerMark } from "./shared/decided-view.js";
import { MOVED, answersTo, askedAt, goingSince, isChanged, keyNow } from "./shared/doc-answers.js";
import { isUnsent } from "./shared/sent-back.js";
import { Widths, widthBeside } from "./shared/widths.js";
import { focused, oneRead, read, setShared, terminals, TIMER, writes } from "./shared/one-read.js";
import { hasRoom, lend, steady } from "./shared/lists.js";
import { isMissing, partsOf, openFile, isPassed, openLink, openPassed, openOutside } from "./shared/open-file.js";
import { isWeb, openOut } from "./shared/outward.js";
import { isInFront, isPullShown, openPull, pressPull } from "./shared/open-pull.js";
import { isInBox } from "./shared/keep-typing.js";
import { changesPull, pullOf } from "./shared/pull-address.js";
import { isResting } from "./shared/at-rest.js";
import { saysIn } from "./shared/link-says.js";
import { DeadLinks, deadLines } from "./shared/dead-links.js";
import { linkTips } from "./shared/link-spots.js";
import { SLIDES, hush, hushed } from "./shared/quiet.js";
import { pastes } from "./shared/paste.js";
import { pagesPlace } from "./shared/page-buttons.js";
import { askIn, besideAsk, cardsUnder, tipFor } from "./shared/red-card.js";
import {
  bigPicture,
  isUp,
  pairPage,
  pairSource,
  pictureGone,
  sayUnsent,
  showPair,
  shutForKey,
  shutForPaste,
  shutPicture,
  strayed,
  keepStand,
  standNow,
  takeWords,
  takesKeys,
} from "./shared/ask-picture.js";
import { askOf, questionsIn, splitAsk, isAnswered, startOf, startsIn, breaksIn } from "./questions.js";
import { BESIDE, BUTTON, Comments, WIDEST } from "./comments.js";
import { MARKS_WIDE, asksHere, quickMarks } from "./quick-marks.js";
import { VERDICT, WHOLE, anchorOf, placeOf } from "./comment-store.js";
import {
  commentsOn,
  forgetReplies,
  fromBefore,
  isBare,
  isOnSome,
  newReplies,
  openOn,
  unsentOn,
} from "./shared/doc-comments.js";
import { addReply, answersOn, markSeen, nameReplies, replyIn, signedBy } from "./shared/doc-threads.js";
import { setWords } from "./shared/caret-in-sight.js";
import { BUBBLE } from "./shared/comments.js";
import { INSET as CONTROLS_INSET, Clips, LIFT, atFoot } from "./clip.js";
import { Turns, isTurn } from "./turn.js";
import { Groups, groupAt, roomOf, seatOf } from "./groups.js";
import { partsReady, sameParts } from "./same-parts.js";
import { cutOf, inTop, leadEnd, topOrder } from "./tldr.js";
import { PER, Updates, noStop, updatesByDay, shortNews, whenOf } from "./updates.js";
import { Pairs, fitsOver, pairRoom } from "./shared/pairs.js";
import { isPhoto, photoOf } from "./doc-photo.js";
import { Pictures, cornerIn } from "./pictures.js";
import { PinCards, isTalk } from "./pin-cards.js";
import {
  DRAGGED,
  PIN_OFF,
  SMALL_PIN,
  areaFrom,
  areaMoved,
  areaOn,
  clearOf,
  pinFace,
  pinPlace,
  ringOf,
  riseOf,
  smallPinAt,
  spotOn,
  spotTo,
} from "./pins.js";
import { Frame, PageHand, glass } from "./page-hand.js";
import { inkArea, isBeside } from "./ink.js";
import { Pen, RED, marksOf } from "./pen.js";
import { RightMenu } from "./right-menu.js";
import { PageRow, barIn, isZoomed, keepsKeys, pastContents, rowKey, sayBar } from "./shared/page-bar.js";
import { PAGE_COUNTS, sayUnread } from "./shared/page-buttons.js";
import { STRIP_LISTS } from "./shared/strip-list.js";
import { scaledTo } from "./zoom.js";
import { folders, keyOf, slash } from "./shared/doc-paths.js";
import {
  HERE,
  PLACES,
  inDocs,
  dropHandles,
  finishWaiting,
  lies,
  movePage,
  waitsForHerdr,
  notePlaceOf,
  placeOf as placeAt,
  namePanes,
  nameTab,
  giveWay,
  openActivity,
  openDoc,
  openPage,
  openTabsBack,
  onHalf,
  tidyTwins,
  turnTo,
  setUsual,
  takeOverPlace,
} from "./shared/open-page.js";
import { docIn, docShown, leftIn, sayDoc } from "./shared/doc-tab.js";
import {
  MOD,
  PAGES,
  SHOWS,
  HANDOFF,
  request,
  keptPage,
  madeFor,
  pageIn,
  pageAt,
  pagesIn,
  noteOn,
  keepNote,
  isFor,
  aloneShown,
  askWho,
  stripOver,
  whoAsked,
  sayPage,
  sayUsed,
  tabOf,
  usedIn,
} from "./shared/pages.js";
import {
  isSource,
  listOf,
  codeOf,
  literal,
  plain,
  resolvePath,
  slugsOf,
  inShort,
  pageLink,
  pieceLines,
  quoteLink,
  sectionLink,
  sectionOf,
  isVideo,
} from "./shared/markdown.js";
import { readingBody, readingSection, setReadingFont, takeOverFont, textLayout } from "./shared/reading-font.js";
import { uiFont } from "./shared/interface-font.js";
import {
  TEXT_WIDTH,
  pageFont,
  reading,
  titleSize,
  imageBox,
  blockBox,
  freshFill,
  HANG,
  drawPiece,
  showsImage,
  listInset,
  sourceIn,
  spaceAround,
  copyable,
  markdown,
  withButton,
  besideTitle,
  copyButton,
  BUTTON as SMALL,
  titled,
  topsOf,
  pieceAt,
  blankHeadPx,
  Counted,
  Glide,
  Pieces,
  scrollAnchor,
  SectionLinks,
  CodeButtons,
} from "./shared/page.js";
import { actionButton, labelWidth } from "./shared/actions.js";
import { hung, iconButton, isTwice, shortButton, solidButton, textButton, toggleButton } from "./shared/buttons.js";
import { TESTING, WHY } from "./shared/failures.js";
import { field } from "./shared/field.js";
import { FoldField } from "./shared/fold-field.js";
import { findKeys, isKept, keepKey } from "./shared/shortcut.js";
import { BLANK, cheer, seeing } from "./shared/cheer.js";
import { PAGE, bindCopy, copiesExactly, curly, curlyHeading, exactly, neat } from "./shared/quotes.js";
import { withSign } from "./shared/notice.js";
import { selectable } from "./shared/select.js";
import { SPENT } from "./shared/spent.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { BESIDE as CARD_GAP, CARD_SIDE as CARD_IN, CardParts, HoverCards, tooLong } from "./shared/hover-card.js";
import { Resting } from "./shared/held-list.js";
import {
  panelKeys,
  ARRIVES,
  GOES_MS,
  NO_FILL,
  PICK,
  Motion,
  more,
  DRIFT,
  foldArrow,
  isStill,
  lit,
  lifted,
  pop,
  swap,
  checkOver,
} from "./shared/motion.js";
import { appIcon, harnessIcon } from "./shared/app-icon.js";
import { figures, figuresPx } from "./shared/figures.js";
import { called } from "./shared/session-name.js";
import { fewOf, clock, count, datesOf, day, daysAgo, momentTip, thousands } from "./shared/format.js";
import { ROUND } from "./shared/folded.js";
import { drawnPx, textPx, twoLines, wide, wordLines } from "./shared/lines.js";
import { SLOW, Wait } from "./shared/skeleton.js";
import { unlessCut } from "./shared/unless-cut.js";
import { Waits, pageBars } from "./shared/waits.js";
import { freshSink } from "./kitchen-sink.js";
import {
  cardsFrame,
  docsSkeleton,
  GROUPS_APART,
  headFrame,
  OVER_APART,
  rowFrame,
  saysFrame,
  shapeFrom,
  shorten,
  sideFrame,
} from "./docs-skeleton.js";
import { HEAD as HEAD_TALL, MELTS, PageEdge } from "./shared/page-edge.js";
import { LIGHT } from "./shared/window-light.js";
import { SIDEBAR, SIDEBAR_GOES, SIDEBAR_ROOM, findNode, sidebarWidth } from "./shared/sidebar.js";
import { SINCE as LOOKED } from "./shared/new-since.js";
import { quoted } from "./shared/notice.js";
import { glow } from "./glow.js";
import { newSections, outlineOf, readingAt, standsFor } from "./outline.js";
import { headingOver, sectionsLeft, ChangesBar, Stepper, counted, landing, landingEnd, placed } from "./changes.js";
import {
  Seen,
  cameFrom,
  gistOf,
  goneMarks,
  gonePart,
  headsIn,
  kindOf,
  labelOf,
  MIXED,
  marksIn,
  movedLine,
  noteRoom,
  notes,
  notesOf,
  overMarks,
  shownAs,
  wovenWords,
} from "./was-view.js";
import { live, liveCode } from "./woven.js";
import { marksLayer, softly } from "./shared/soft-marks.js";
import { goAlong, keeps } from "./keeps.js";
import { PLACES as STOOD, keepPlace, placeIn, minutesLeft } from "./places.js";
import {
  FLOAT_GAP,
  FLOAT_TALL,
  FLOAT_UP,
  TO_TOP,
  findSteps,
  floatBar,
  floatCorner,
  floatRow,
  floatRule,
  floatRuleToWords,
  heldBar,
} from "./shared/float-bar.js";
import {
  buttonSide,
  distance,
  TEXT as TEXT_PX,
  ROW,
  FLOAT_PAD,
  ICON as ICON_PX,
  WORDS_TALL,
  cardWidth,
  dress,
  noLouder,
  lookOf,
  nested,
  mix,
  raised,
  shortCorner,
  inkOn,
  LINE_HIGH,
  typeSize,
  textStyle,
  titleLine,
  subheadingLine,
  LINE_TALL,
  SMALL_TALL,
  BODY_TALL,
  LEAD_TALL,
  FADE,
} from "./shared/look.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { down, goesFree, isOnItsWay, standsAt, staysAt } from "./shared/stays-down.js";
import { asksFor, counts as inLog, job, laps, partOf } from "./shared/stalls.js";
import { earlier, lasting, lendTo, sizeAs, trying } from "./shared/carry-on.js";
import { chosenWords, forgetChosen, pretty } from "./shared/pretty.js";
import { watchFolder } from "./shared/where.js";

const TICK = 200,
  SENT_SEEN = 900, // How long a still says Sent before it goes: a word and a check, read once.
  SENT_HERE = 1000, // How long its box can take to go after a send that was over at once, as a copy is.
  READ = 30000,
  READ_SHORT = 10000,
  AT_END = 5000,
  IDLE = 5000,
  NEAR_END = 160; // Reading, in ms and px.
const DOWN = 8; // How far a page is scrolled, in px, for its edge to come and its light to go.

const RESTED = 1000; // How long a page holds still before other sessions are told where in it you are.
const HOUR = 3_600_000; // How often tabs that have grown old are looked for.
const DROPPED = 8000; // A first read that takes this long isn't coming. On a full PC a good one took 4.9 seconds.
const SCROLLED = 30; // How long reading the docs waits between two steps while the page is on its way, in ms.
const TAIL_GAP = 8; // Between the project and the pictures that end a second line.
const BETWEEN = 10, // The space before what ends a row's second line.
  NEAR_ICON = 4, // Between a picture's mark and how many, as in Reads.
  USUAL_OF = 60; // The newest docs, about what the list shows, which say what its usual project is.
const SHAPE = "docs.shape";
const PLACED = "docs.projects",
  LOOKED_UP = "docs.projects.looked-up", // What the background look found last.
  PLACED_MOST = 1000;
const ICON = "mods/tc-docs";
// What the arrows of the enlarged view go to, before and after: undefined at an end.
const stepNames = (srcAt) =>
  [-1, 1].map((by) => `${by < 0 ? "Previous" : "Next"} ${isVideo(srcAt(by)) ? "video" : "image"}`);
// Where a video's frame is in the window, edge and all, from where the buttons in its corner are.
const aroundButton = (t, { x, y, width }, wide, high) => {
  const zoom = settings().zoom ?? 1,
    off = cornerIn(t) + 2; // Its own edge, and the one of what the buttons are in.
  return {
    x: x + width + (off - wide - 2) * zoom,
    y: y - off * zoom,
    width: (wide + 2) * zoom,
    height: (high + 2) * zoom,
  };
};
// What of the page shows, in the window: all of its pane but the top, which has the page's buttons.
const shownIn = ({ x, y, width, height }) => {
  const top = HEAD_TALL * (settings().zoom ?? 1);
  return { x, y: y + top, width, height: height - top };
};
// The same place in the picture's own page, which has all of the window. `edge` is what of it isn't the picture.
const inWindow = ({ x, y, width, height }, edge = 0) => {
  const zoom = settings().zoom ?? 1;
  return { x: x / zoom + edge, y: y / zoom + edge, width: width / zoom - 2 * edge, height: height / zoom - 2 * edge };
};
const foundLast = () => {
  const text = localStorage.getItem(LOOKED_UP) ?? null;
  return { text, of: new Map(JSON.parse(text ?? "[]")) };
};
const LETS_GO = 10_000; // How long a new copy of a page holds on to the ones before it to find which it follows.
// How a session stands while it's on something.
const BUSY = new Set(["working", "waiting", "blocked"]);
const TWICE = 500; // A second press this soon is a double click, as Windows counts one, and doesn't take the first one back.
const breakInset = (doc, i) => {
  if (!breaksIn(doc).has(i)) return 0;
  return /^h\d$/.test(doc.blocks[i].kind) ? 12 : 36;
};
// Whether a question's heading comes close under its own picture, which would otherwise be as near to the line over the question. It has no
// room over its words, so a jump there stops a little short, or they'd be under the page's faded edge.
const isClose = (doc, i) =>
  /^h\d$/.test(doc.blocks[i]?.kind) &&
  doc.blocks[i - 1]?.kind === "image" &&
  !breaksIn(doc).has(i) &&
  questionsIn(doc).some((q) => q.at === i);
const TITLE = 0.4; // The most of its line a card's title takes beside what the button does.
const ASK = 260; // The least a card's words need beside its buttons.
// The list takes the whole column. A doc's text, verdict, tables and images share one narrower
// edge, where a full line holds about 80 characters, the most that reads comfortably.
const COLUMN = 720,
  TEXT = TEXT_WIDTH,
  OUTLINE = 220,
  OUTLINE_GAP = 44,
  LISTED_TALL = 36, // One of its rows, with the gap to the next.
  OUTLINE_AWAY = 240, // The most a wide picture gets before the list.
  LOOKED_AT = 1120, // As wide as our pictures are laid out for (uat's picture.mjs). In a doc to look at one is this wide even where it's then too tall to be seen whole.
  SPREAD = 1440; // The most a picture gets there, in a very wide pane.
const BAR = 12,
  EDGE = BESIDE + BUTTON + BAR + 2; // The scroll bar, and the least room beside a doc.
// Herdr lets a pane be dragged down to a sliver, so there's no least size to lay out for. Half of
// a 1280 by 662 window, the smallest I keep, is 455 wide or 270 tall, and these settle those two.
// TIGHT: margins and dates give their room to the words. SHORT is under the
// half of a 1080 window (480), so that one keeps its air: the page's top closes up and your answers keep to
// one row of the bar over the page. Under FLAT that bar would leave less than two lines to read, so it waits.
const TIGHT = 560,
  SHORT = 400,
  FLAT = 150,
  LEAST_TOP = 280; // The least a recap has before its words need the margin the way back to the top is in.
const TOP = 52,
  SHORT_TOP = 20; // Above a page's title.
// Text sizes: 13 for details, 14 for tables, code and what a row says, 16 for reading and a verdict, 18 for small
// headings, 20 for the list's asks (16 past three), 22 for sections, and 30 for a page's title, 24 in a narrow pane.
// A doc this short is seen whole, so an outline would only repeat it.
const OUTLINE_FROM = 3;
const LEAVES = 90; // How long the text waits, in ms, for the list to fade from where it goes.
const picturesIn = (blocks) => blocks.flatMap((block, index) => (block.kind === "image" ? [{ block, index }] : []));
const pictured = new WeakMap(),
  picturesOf = (blocks) => {
    if (!pictured.has(blocks))
      pictured.set(
        blocks,
        picturesIn(blocks).map((one) => one.index),
      );
    return pictured.get(blocks);
  };
// Where the picture at `index` is once its doc was saved: the same file, and which one of them it was when it's
// there more than once. For a file that's gone, the one now in its turn, and -1 with no pictures left.
function pictureAfter(before, after, index) {
  const was = picturesIn(before),
    at = was.findIndex((one) => one.index === index),
    now = picturesIn(after),
    src = was[at]?.block.src;
  const same = now.filter((one) => one.block.src === src),
    nth = was.slice(0, at).filter((one) => one.block.src === src).length;
  return (same[nth] ?? same.at(-1) ?? now[Math.min(at, now.length - 1)])?.index ?? -1;
}
const NOWHERE = { path: "/", blocks: [] }; // Where a link on Home is, whose files are named by their whole path.
// Each doc as it was read, by a number: one read again after a save is another.
const numbers = new WeakMap();
let numbered = 0;
// Whether a doc is where it was, with the words it had.
const isUnmoved = (was, now) => was.key === now?.key && was.hash === now.hash;
const numberOf = (doc) => numbers.get(doc) ?? (numbers.set(doc, ++numbered), numbered);
const h2s = new WeakMap(),
  headings = (blocks) => {
    if (!h2s.has(blocks)) h2s.set(blocks, blocks.filter((b) => b.kind === "h2").length);
    return h2s.get(blocks);
  };
// Herdr knows an element by its id through a reload of the mod, and doesn't say its size again. So a doc's page has
// this in its id, or no piece on screen would have a height until it had been off it.
const LOADED = Date.now();
const STEP = 8; // Between two slices of a doc being read, in ms.
const THIS_COPY = Symbol("copy"); // Which copy of this code a page is of: an update brings another.
const ANCHOR = 0; // The scroll area's first child, which is what it scrolls to.
const WIDENS = new Set(["image", "table"]); // The pieces that go past the text's edges.
const LOOKS = 8; // How many of those a draw looks at before it knows which are on screen.
const NOTHING = []; // What changed with the highlights off: one list, so nothing takes it for another reading.
const READING_LINE = 90;
const MARGIN = 40,
  BUTTON_ROOM = 18,
  SETTLES = 60; // A comment's button beside a part or over one, and how long a size takes to be known, in ms.
const OVER_BAR = 10; // Between the bar over the page and what's kept clear of it.
const FIND_TOP = 8;
// Center a comment on the first line or, for a picture, on its buttons.
const LINES = {
  get h2() {
    const { size, line } = readingSection();
    return size * line;
  },
  h3: typeSize.subheading * subheadingLine,
  get text() {
    const { size, line } = readingBody();
    return size * line;
  },
  image: 48,
};
const itemAt = ({ kind, text }, size) => (kind === "text" && listOf(text) ? listInset(size) : 0);
const CARD_SIDE = 18, // Left and right in the box of what a doc asks of you, and over and under its words.
  CARD_PAD = 14;
const ANIMAL = 48; // The one by a title.
const HEAD_FOOT = 36, // Under the summary, near what's over a heading, so the next words don't read as one more part of it.
  PART = 18, // Between two parts of the summary, twice what's inside one.
  LEAD = 8, // Between the result and the rest of its paragraph.
  REST = 3e-5, // Where those come among the words selected (HEAD), after the result and before what was taken out over the next piece.
  BOXED = 6; // More of it over and under a box, whose edge has no room of its own as a line of words has.
// The result, a step over the page's own text, and the lines under it that are about the doc and not what it says.
const TWO_LINES = 170, // Letters, about two lines. A longer result has the page's own weight, or it would be a wall of heavy words.
  FADED = 0.7, // Why you have it. Herdr's Markdown takes no color of its own.
  PAST = 0.85; // What a doc says is new once you've read it, whose links would be too dim at that.
const WITH_HQ = /^with HQ[.]?$/i; // Whose it is, which is no news on its page.
const RESULT = { size: typeSize.feature, line: 28 / typeSize.feature },
  LONG_RESULT = { size: typeSize.intro, line: 27 / typeSize.intro },
  QUIET = { size: typeSize.lead, line: 1.5 };
const AFTER = 96; // The space after a doc's last piece.
const SINCE = 440,
  TOLD = 7, // The card on what changed: its width and the most sections it names.
  LISTED = 4; // And how many the line at the top does.
const APART = 16,
  OWNER = 120,
  NAMED = 60; // Between two facts under a title, and what a session's name with its icon keeps before the length goes, and before the time does.
const factPx = (words) => textPx(words, typeSize.ui); // How wide a fact there draws.
// Comment in a picture's bar. On, it's blue like the area it draws, and Draw is red like its ink: the fill alone is too faint for what changes a drag.
const AREA = "mods/tc-docs/message-area.svg",
  AREA_FILLED = "mods/tc-docs/message-area-fill.svg";
// A text box takes undo before the page hears of it, so this takes it first, in a comment's box right after a stroke.
const INKED = "DocsInked";
const UNINK = "docs-take-back-stroke";
// The same while the box for the whole picture is empty, where the arrows have no words to go through and still go to the next picture.
const EMPTY = "DocsEmptyOver";
const STEPS = { left: "docs-image-before", right: "docs-image-after" };
const STROKES = 24; // The most in one comment, since every panel holds a copy of it.
const WHOLE_MS = 25_000; // As long as a picture on the page may take to be copied.
const AGAIN_MS = 3000; // Before a whole copy that failed is tried again.
const LIKELY_ROOM = 960; // How wide a page draws one in half of a 4K screen, for the row before any page was up.
const LIKELY_MS = 86_400_000; // A doc saved this lately is likely to be opened, so its pictures are made ahead.
const HOLD = 1000; // How long a resize's new heights have to come in.
const GUESSED = 40; // How tall a part counts as that Herdr never has the time to draw, until it's on screen.
const PICTURES_MS = 270; // Between two draws for pictures that come in.
// A handoff still waiting after this is from before a restart.
const STAYS = 15, // Looks for its pane, five a second.
  HANDOFF_MS = 10000,
  SOON = 1000; // How long what was asked for is waited for, and how long its tab takes to come to the front.
// A square icon button in each margin. Keep clear of the scroll bar and list of sections, and at least a button's padding off the words.
const TURN_GAP = 16,
  TURN_EDGE = 12;
const NEXT_MOST = 340; // The most the button after the last answer takes, with its doc's title in it.

const TINT = 0.11; // How much of a verdict's color is behind it. It's mixed into the page, since over the card's gray red turns brown.

// The editor's yellow behind a match (look.js).
const NO_WORDS = "\u00a0"; // What a row keeps its line with while that's still looked for.

// A kind's color, and the one its word is in: with a tenth of the text color, amber on its own tint reads
// at 4.5:1 in light. A quiet one is half gray, and still reads at that.
const hueOf = (/** @type {Theme} */ t, names) => {
  const [one, two] = [names].flat().map((name) => t[name]);
  return two ? mix(one, two, 0.5) : one;
};
const inkOf = (t, { ink }, quiet = false) =>
  quiet ? mix(t.dim, hueOf(t, ink), 0.5) : noLouder(t, mix(hueOf(t, ink), t.foreground, 0.1));
const RECENT = ["Today", "Yesterday"]; // The rest fold: they are most of the docs and rarely what someone came for.
// Which sections of the list start open. What's kept is where someone changed that, for these as `shut:<key>`.
const opensFirst = (key) =>
  /^(?:pinned|waiting|working|reading|kind:.+)$/.test(key) || RECENT.some((day) => key === `day:${day}`);
const GONE_AT = 0.6, // What was taken out comes between two pieces.
  isGonePiece = (piece) => piece > GONE_AT - 0.1 && piece % 1 !== 0;
// Which of the doc's pieces a part of what's selected is drawn with, or -1 for one of the header.
const seatedWith = (doc, piece) =>
  isGonePiece(piece) ? Math.min(doc.blocks.length - 1, Math.floor(piece)) : piece < 1 ? -1 : piece - 1;
// The words selected, from the top, without what isn't in the doc any more, unless that's all there is.
const NO_BLOCK = { kind: "none", text: "" };
const thereIn = ({ doc, parts, olds }) => {
    const all = [...parts].sort(([a], [b]) => drawnAt(doc, a) - drawnAt(doc, b)),
      there = all.filter(([piece]) => !olds.has(piece));
    return new Map(there.length ? there : all);
  },
  saidIn = (picked) => [...thereIn(picked).values()];
// Where each part of a doc's header comes among the words selected, before the first block, which is 1.
const HEAD = {
  title: -4,
  updated: -3,
  length: -2,
  label: -1,
  verdict: 0,
  tldr: (index) => (index + 1) / 1e4,
  says: 0.35, // Under all of that, then the sections that changed, and then why you have it.
  sections: 0.36,
  why: 0.4,
};
// Where a part is drawn among those: a verdict that doesn't lead is under the summary, before what's new unless it asks for something, and why you have it is last, wherever it's written.
const drawnAt = (doc, piece) => {
  const { top } = doc;
  if ((piece === HEAD.verdict || piece === HEAD.label) && !verdictLeads(doc))
    return doc.verdict?.kind === "needs"
      ? (HEAD.sections + HEAD.why) / 2 + piece / 100
      : HEAD.says - 0.005 + piece / 1000;
  if (piece === HEAD.sections && !marks(doc).news) return HEAD.says - 0.001; // Over what it says is new, when that isn't.
  const past = top?.why >= 0 ? piece - HEAD.tldr(top.why) : 1; // Its words taken out are a hair before it.
  return Math.abs(past) < 5e-5 ? HEAD.why + past : piece;
};
// How many rows a section shows before it folds the rest. Every row is built again on each draw, on the
// screen or not, and Herdr stops a draw of about 90 while the computer is busy with other work.
const IN_DAY = 20,
  IN_KIND = 8;
const newest = (rows, most) => (rows.length > most + 2 ? [rows.slice(0, most), rows.slice(most)] : [rows, []]); // Never a fold over one or two.
// What a row of the list takes at least, and about what one takes.
const TOOLS = 2 * SMALL - 4; // The room at a row's end for its two buttons, which stand 4 past it. Only the shortest dates take less.
const ROW_LOW = 40,
  ROW_TALL = 60,
  ROWS_MS = 8; // How far into a draw of the list it still draws rows that have no view yet.
const SEARCH = 210; // The search box beside the list's title.
const CARD = cardWidth.wide,
  POINTS = 3, // A row's card: wide enough for a point to take two lines or so, and what a glance takes in.
  PICTURE_REST = 200, // How long on a row before its picture is made, well before the card opens.
  SMALL_PICTURE = 150; // How much of its picture's top shows.

// The buttons by selected words, each its icon and words in a text button.
// The icon before a line that says how something came out, with its gap.
const SIGN_PX = ICON_PX + 6;
const COPY_WIDE = ICON_PX + 20;
const commentWide = () => Math.ceil(textPx("Comment", TEXT_PX)) + ICON_PX + 26;

// In "On this page" and at the heading. The answer stays until sent, when only the outline keeps a check.
const STANDS = 26;
const standingMark = (t, id, state, letter) =>
  state === "picked"
    ? answerMark(t, letter).id(id)
    : h_flex()
        .id(id)
        .flex_none()
        .items_center()
        .when(state === "open", (e) => e.child(div().size(8).mr(distance.set).flex_none().rounded_full().bg(t.needs)))
        .when(state === "sent", (e) => e.child(svg(`${ICON}/check.svg`).size(12).flex_none().text_color(t.dim)));
const tone = (t, kind) => (kind === "needs" ? t.needs : kind === "good" ? t.finished : t.muted);
const updatedAt = (doc) => `Updated ${whenIn(doc.at)}`;
const TO_READ = "Mark as read",
  TO_UNREAD = "Mark as unread";
const markTip = (status) =>
  status === "read"
    ? TO_UNREAD
    : {
        title: TO_READ,
        under: {
          new: "It's new",
          unopened: "You haven't opened it, and it needs nothing from you",
          changed: "Changed since you read it",
        }[status],
      };
const SENDS = "tc-docs-send", // Its key, also from a text box.
  HELD_MS = 2500; // A key held down comes again within this, on the slowest a Mac can be set to. Letting go of it ends that sooner.
const goesTo = (next) => next?.ask?.id ?? next?.doc.key ?? null;
// What isn't a doc or their list: a page of its own, which `active` names.
const isPage = (key) => [HOME, AGENTS, ACTIVITY, ANALYTICS].includes(key);
const VISIT_MS = 2000; // How often a file from outside the docs folders is looked at for a save while it's up. Nothing watches those.
const ASKS_MS = 5000; // How long what's told of the docs is left alone while nothing changes.
const ASK_MOST = 160; // The most letters of a question, or of what's recommended, that the list under its doc's tab has.
const TOUR = "tour"; // The walk through every question, as `keepTour` has it.
const WENT_LOOKS = 1500; // How long after the sidebar took an answer it's plain whether that went.
const TOUR_WAITS = 3000; // How long it waits for the sidebar to say what there is to ask.
const GOES_BY = 1000; // How long after a press on the sidebar's button its edge can still be about to move.
const TOUR_SETTLES = 1500; // How long a question that just came up can take to be told, and one you just answered to be told so.
const nowOf = (key) => (typeof key === "string" ? keyNow(key) : key); // Where a doc is by now. A page, or none, is where it was.
const asNow = (docs) => (docs?.some(({ key }) => keyNow(key) !== key) ? docs.map(whereNow) : docs); // A list can be from before one moved.
const LAST = "docs.last"; // The doc Docs showed last, for a tab that comes back to Docs after a reload, or "" for its list. Until then each copy knows its own.

// Herdr keeps this drawing while the picture above it moves. It takes the page's
// own scroll handle so closing the picture leaves the reader in the same place.
class Behind extends View {
  init({ page }) {
    this.page = page;
  }
  render(cx) {
    const page = this.page;
    page.backdropDrawn = page.behindKey;
    if (!page.zoomed || !page.behindKey) return div();
    return page.whole(() =>
      page.motion.drawing(cx, () => page.reader(dress(page.motion.on(theme(), cx)), page.doc(), cx)),
    );
  }
}

const DAY_LINE = "home.day-line";
// "row" is what the layout called it until 2026-12-31. An install writes the layout last, and one held back for an older Herdr keeps the old one,
// where this would draw a whole page in the sidebar. The old word can go in March 2027.
const SIDEBAR_PARTS = ["sidebar", "row"];

export default class Docs extends View {
  init(_props, cx) {
    this.inSidebar = SIDEBAR_PARTS.includes(props()?.part);
    this.onlyPicture = props()?.part === "picture" ? props() : null;
    if (!checking()) {
      tendStarts(cx); // The sidebar's panels can all have missed their start.
      if (!this.inSidebar) {
        void clearOldSends(cx);
        bindCopy(cx);
        cx.bind_keys(
          ["ctrl-enter", "cmd-enter"].flatMap((keystroke) =>
            [PAGE, `${PAGE} > Input`].map((context) => ({ keystroke, action: SENDS, context })),
          ),
        );
      }
      takeOverFont();
      takeOverPlace();
      let life = lives();
      const holds = (cx) => {
        const was = life;
        life = holdDocs();
        saveKept();
        if (life !== was && !this.sender) cx.spawn((cx) => this.load(cx));
      };
      cx.timer.after(0, (cx) => {
        holds(cx); // Once this has started, or a page whose new code fails would count as one that runs.
        cx.timer.every(HEARD_MS, holds);
      });
    }
    this.motion = new Motion();
    this.motion.shows = () => this.showsNow();
    this.unheard = null; // A command that waits for the first list of docs.
    this.wait = new Wait(); // For the first read of the docs.
    this.earlyWait = new Waits(); // A restored doc can arrive before the list.
    this.widening = new Widths(); // Its width, while an edge beside it is dragged.
    this.pieces = new Pieces();
    // Not one that has a place to get to, which it finds only once all of it is measured.
    this.pieces.waits = () => this.comingIn() && !this.held?.resuming && !this.arriving;
    this.pieces.strayed = (by) => {
      // A draw can spot the drag before the glide's next step. Don't send its old anchor again.
      if (this.comments.room?.turn === this.glide.turn) this.glide.stop();
      this.comments.room = null;
      if (this.glide.goal !== null) return;
      this.letGo(by);
      this.arriving = null; // They're somewhere by themselves, so a link that still waits takes them nowhere.
    };
    this.sizes = new Map();
    this.learnt = new Map(); // How tall each doc's parts came out where nobody sees them, until it's drawn with that (takeLearnt).
    // Where each doc's parts are on screen while a draw of it is under way, and after one that Herdr cut off, until one is whole. By then
    // their heights can be new ones that nobody saw yet, so whoever asks what's being read asks `topsSeen`.
    this.laid = new Map();
    this.stood = new Map(); // Where they were in the last draw that was whole, and where the page was.
    this.standsNow = null; // The same of the draw under way.
    this.sized = { pieces: new Set(), drawn: [] }; // Which pieces are measured, for each doc as it lay last, and for the one up.
    this.motion.scrolling = () => (this.here() === ACTIVITY ? this.activity.pieces : this.pieces).moving();
    if (props()?.part === "send") {
      if (!checking()) this.sender = new SendBar(cx);
      return;
    }
    this.docs = asNow(lastDocs());
    this.moves = read(MOVED); // Those that these docs have gone along with (`goesAlong`).
    this.visitors = new Map(); // Files from outside the docs folders, by their keys, for as long as the page is here.
    this.error = null;
    if (!this.inSidebar) {
      // Its doc's, for a question's picture, and an agent's own is in none.
      const alone = this.onlyPicture && nowOf(this.onlyPicture.doc?.key ?? null);
      this.open = this.onlyPicture ? [alone].filter(Boolean) : openDocs();
      // The pane it's in, and the tab that's in, once it can tell. Until then it's on what any page showed last.
      this.me = this.seems = null;
      this.wasIn = undefined; // The pane the page before an update was in, for its light (`goOnFrom`).
      this.stayedOn = this.stays = undefined; // The page it's on, and for how many draws.
      this.origins = undefined; // Each doc's project, as it's found.
      this.lastShape = undefined; // How the list was drawn last, for its bars.
      this.pen = undefined; // What draws wet ink, from the first time you draw.
      this.at = null;
      this.askedWho = 0; // How often it asked.
      const active = this.onlyPicture ? alone : localStorage.getItem("active");
      // What the tab in sight has. The one kept last can be another tab's, whose doc would be drawn here until the page knows its pane.
      this.copy = THIS_COPY;
      const [here, other] = this.onlyPicture ? [] : pagesIn(focused()?.tab),
        // A new pane hasn't said anything yet. Its opening note already names the page.
        first = nowOf(
          (here && !other ? (this.showed(here) ?? (keptPage(here) ? null : noteOn(here)?.page)) : null) ?? active,
        );
      this.active = isPage(first) || this.open.includes(first) ? first : null;
      this.picks = new Pressed(); // On a question's own page.
      this.writing = new HomeWords({
        pressed: this.picks,
        // As by the page's own key, or a second Enter would send what's picked on the next one before you've seen it.
        send: (_key, cx) => {
          if (!this.isHeld()) this.answers.turns((cx) => this.sendAlone(cx))(cx);
        },
        left: () => this.handle.focus(),
        redraw: (cx) => cx.notify(),
        page: () => this.here(),
      });
      this.askScroll = ScrollHandle.new();
      this.walkList = []; // What there is to ask, as `walkAsks` has it.
      this.wentAlone = new Map(); // The answers sent from there that aren't known to have gone: a question's id -> it, and when it was `taken`.
      this.walkAgain();
      this.activity = new ActivityPage(cx);
      this.activity.pieces.waits = () => this.comingIn() && !this.activity.aim;
      this.activity.handBack = () => this.handle.focus();
      this.activity.toDecided = (one) => this.toDecided(one, true);
      this.activity.toMade = (one) => this.toMade(one);
      this.activity.calendar.recapFailed = (cx) =>
        this.said.say("Couldn't make the recap. Try again in a moment.", this.pointer(), false, cx);
      this.analytics = new AnalyticsPage(this.onlyPicture ? null : cx);
      this.todayPage = new TodayPage();
      this.todayFront = new TodayFront();
      this.todayDays = new TodayDays(this.todayPage, (cx) => {
        this.show(TODAY, cx);
        cx.notify();
      });
      this.todayDates = new Dates(this.todayDays, cx);
      this.home = new HomePage(this.activity.log, this.activity.onPage, this.onlyPicture ? null : cx, () =>
        this.handle.focus(),
      );
      this.rowViews = new RowViews(); // The list's.
      const page = this;
      this.edge = cx.new(PageEdge, {
        own: {
          down: () => page.isDown(),
          crossing: () => page.crossing(),
          get width() {
            return page.width;
          },
        },
      });
      this.topRow = cx.new(PageRow, { own: this }); // For when it's alone in its tab, with no header over it.
      // Herdr makes scroll handles only outside a render, so each is made as its doc opens.
      this.scrolls = new Map(["list", ACTIVITY, ANALYTICS, ...this.open].map((key) => [key, ScrollHandle.new()]));
      this.spareScroll = ScrollHandle.new(); // A released handle can first be noticed in a draw.
      this.savedAt = new Map(); // Where docs saved while another was up go on from, by key.
      this.sideways = ScrollHandle.new();
      this.sideAt = null; // The block of code find last went to, which may scroll sideways.
      this.sections = [];
      this.listed = new Map();
      this.only = null;
      this.allFound = false; // The list's parts, how tall each is, and the one kind a search keeps.
      this.heights = new Counted();
      this.boxes = 0;
      this.names = new Map(); // What the box of each part of a doc is called, once a save moved some (keepHeights).
      this.images = new Counted();
      this.pictureJobs = new Map(); // By doc, the last reading of its pictures (readPictures).
      this.versions = new Updates();
      this.newsIn = new WeakMap(); // What came in each doc since you read it (`newsOf`).
      this.updatesOpen = null; // The doc whose updates are all open, and how many of them show.
      this.updatesMost = PER;
      this.covers = null; // Which picture is over the open doc's title (`coverOf`).
      this.wholes = new Map(); // The whole files of those that were enlarged, by the copy the page draws.
      this.placed = new WeakMap();
      this.spread = new Map(); // Which open docs are mostly to look at, by key.
      this.listTalls = new WeakMap(); // How tall each piece is, the pictures read so far, and what's worked out from them or from the headings.
      this.width = 0;
      this.height = 0;
      this.floated = { key: null, tall: 0, most: 0 };
      this.copies = new SectionLinks((words) => words);
      this.code = new CodeButtons(this.copies, () => this.holdPlace());
      const before = earlier("page", this, 60);
      const alike = before.filter((page) => page.active === this.active);
      // With two in the tab it doesn't know yet which of them it follows (lookUp).
      if (other) {
        // Held until then, or the engine frees them first, but not by one in a tab that nobody opens: each would hold the one before it.
        const both = pagesIn(focused()?.tab);
        this.before = before.filter(({ me }) => both.includes(me));
        cx.timer?.after(LETS_GO, () => {
          this.before = null;
        });
      } else trying(() => this.goOnFrom(alike.findLast((page) => page.me === here) ?? alike.at(-1)));
      // Where each page an update replaces was scrolled, by its pane, since another tab's Home has a place of its own.
      this.put = new Map(); // Each scroll that got a place, and how far down that is.
      trying(() => {
        const old = before.filter((page) => page.me && page.copy !== THIS_COPY);
        for (const page of old) {
          // Once for all of this copy's pages, or a pane that has its place again would leave it for the next page there.
          if (page.notedBy === THIS_COPY) continue;
          page.notedBy = THIS_COPY;
          const left = this.placeLeft.call(page); // By this code, since older code may have no such thing.
          if (left) lasting("places").set(page.me, left);
        }
        if (other && old.length) {
          // Beside another it asks which of them it is before its first draw, and hears it in that one. Asked for in it, both were blank for
          // up to 0.7 seconds after each update.
          this.sawAsked = whoAsked();
          askWho();
        }
        if (!here || other) return;
        this.takesPlace(here);
        // Each row of the list in a view from the first draw on, since one it has no time for only has about the room it takes, and those
        // over the ones in sight moved them by 17px.
        const was = old.findLast((page) => page.me === here);
        if (this.here() === null && was?.here() === null) {
          // A change to the parser starts a new cache. Keep the list while it reads, never seed the cache with old docs.
          if (!this.docs && was.docs) lendTo(this, { docs: asNow(was.docs) });
          this.rowViews.ahead(cx, null, was.rowViews);
        }
        if (was && this.active === was.active) {
          if (this.active === HOME || this.active === AGENTS) this.home.views.ahead(cx, null, was.home.views);
          if (this.active === ACTIVITY) this.activity.views.ahead(cx, null, was.activity.views);
          if (this.active === ANALYTICS) this.analytics.views.ahead(cx, null, was.analytics.views);
        }
      });
      this.arrivesUntil = 0; // When the page that's coming in is there.
      this.groups = new Groups();
      this.pairs = this.groups.pairs = new Pairs(onView(cx));
      this.pairs.scrolls = () => this.pieces.moving();
      this.unseen = null; // What the view that measures a doc's parts draws them with, from the page's last draw.
      this.aside = { of: null, parts: [] }; // What the view that measures drew last.
      this.measurer = this.spare = null;
      this.oldMeasurers = [];
      if (!checking()) {
        this.measurer = this.newMeasurer(cx);
        this.spare = this.newMeasurer(cx);
        this.pieces.apart = (cx) => {
          this.holdToMeasure();
          this.readyMeasurers(cx); // Herdr can drop the timer that does it.
          if (this.measurer) cx.notify(this.measurer);
        };
      }
      this.openMark = (id) =>
        this.pairs.onPage(() => {
          if (this.zoomed) this.openPin(id);
        });
      this.pairPage = { find: null, positions: this.pairs.at, notify: this.pairs.page.notify };
      this.clips = new Clips(() => this.pairs.onPage(() => {}));
      this.models = new Turns();
      this.zoomed = null;
      if (!this.onlyPicture) {
        this.behind = cx.new(Behind, { page: this });
        this.behindKey = this.backdropDrawn = null;
        this.pictureMotion = new Motion();
        this.motion.coveredByPicture = () => Boolean(this.zoomed);
      }
      this.marking = { on: false, shape: "box" };
      // What a hand on a picture does, enlarged or in the page.
      this.handMarks = {
        put: (spot, cx) => this.putSpot(spot, cx),
        none: () => this.writeOn(),
        draw: (area, shape, cx) => this.putSpot({ area, shape }, cx),
        ink: (stroke, area, px, cx) => this.putInk(stroke, area, px, cx),
      };
      this.pageHand = null; // What marks a picture in the page, from the first press on one until the tool is put away,
      this.glassAt = null; // where in the window the glass under the pointer is,
      this.loved = null; // and a “Love it” just put on the whole doc, which the next press can take to a spot.
      this.frame = cx.new(Frame, { of: () => this.pageHand?.drag && { t: this.pageHand.t, hand: this.pageHand } });
      this.leaving = null;
      this.pane = null;
      this.pressed = null;
      this.contents = false;
      this.contentsScroll = ScrollHandle.new();
      this.outlineScroll = ScrollHandle.new();
      this.startsOver = 0; // How often a doc was picked, since its list then starts over.
      this.listAway = null;
      this.laidOut = null;
      this.glide = new Glide();
      this.drawnIn = 0;
      this.taken = 0;
      this.last = null;
      this.settling = this.settled = false;
      this.noted = new Map();
      this.landing = null; // How far down a page that moved here was.
      this.query = "";
      this.unfolded = new Set(JSON.parse(localStorage.getItem("unfolded") ?? "[]")); // The task folders open in the list, and the older days and kinds.
      this.harnesses = new Harnesses();
      this.view = localStorage.getItem("view") === "kind" ? "kind" : "day"; // How the list's last part is grouped.
      this.passed = new Map(); // Each doc you went past with Next while it asked, and when it had asked.
      this.past = [];
      this.homeStops = new WeakMap(); // A request can open on the same page. Keep the place beside its history entry.
      this.future = []; // What Back and Forward go to: a doc's key, a page, or null for the list.
      // Crossing a picture's edge while dragging its divider isn't a new comment target.
      this.comments = new Comments(() => this.pieces.moving() || Boolean(this.pairs.drag?.moved));
      this.comments.grew = (cx) => {
        const doc = this.doc(),
          { box, room } = this.comments;
        if (!doc || !box || this.zoomed || this.pinCards.has(box)) return;
        if (box.on.kind === "doc")
          return this.keepClear(cx, (doc) => (this.comments.box === box ? this.comments.opensAt(doc) : null));
        const at = this.comments.opensAt(doc);
        if (room?.box !== box || at == null || at < 0 || this.inCard(doc, at)) return;
        room.piece = seatOf(doc, at) + 1;
        this.clearComment(cx);
      };
      this.comments.done = (cancelled = null) => {
        const inCard = this.pinCards.writes;
        if (!this.comments.box) this.pinCards.writes = null;
        if (!this.zoomed) {
          // A mark's own box goes with its card, so the next spot is free, and after a reply the card stays.
          if (inCard !== null && inCard === this.pinCards.of && !this.comments.box) this.pinCards.leave();
          if (inCard !== null) this.handle.focus(); // For Escape to close the card.
          else if (this.marking.shape === "box") this.marking.on = false; // That was about all of it.
          return;
        }
        if (cancelled && !cancelled.on.spot && !cancelled.on.re) this.marking.on = false; // It never got to a spot, so that was all of it.
        const writes = inCard ?? this.zoomed.writes;
        if (this.comments.removed.some((r) => r.comment.id === writes)) this.zoomed.undoes = writes;
        this.handle.focus();
      }; // Or Escape and the arrows would reach nothing.
      this.answers = new Answers((key, cx) => this.latest(key, cx), this.comments);
      this.dead = this.answers.dead = new DeadLinks();
      this.answers.pane = () => this.me;
      this.answers.wentBy = (doc, list, cx) => {
        if (!this.onlyPicture) this.toNext(doc, list.at(-1), cx);
      }; // A picture on its own has no page to move.
      // The bar says why too, once the doc is open.
      this.answers.cameBack = (doc, failed) => {
        if (this.active !== doc.key) this.comesBack(doc.key);
        this.walkBackTo(doc, failed.keys);
        if (!this.onScreen() || this.active !== doc.key) this.sayBack(doc, failed);
      };
      this.answers.leftOut = (doc, keys) => this.walkBackTo(doc, keys);
      this.answers.tellLost = (doc, says) => {
        if (this.active !== doc.key) this.comesBack(doc.key);
        this.sayLost(doc, says);
      };
      this.answers.grew = (cx) => this.keepClear(cx, (doc) => this.answers.typingAt(doc));
      this.answers.took = (at, cx) => this.keepClear(cx, () => at, true);
      this.answers.stands = this.comments.stands = () => this.stands();
      this.find = InputState.new({ placeholder: "Search docs" });
      this.finder = new FoldField(this.find);
      const finding = () => keeps.on(this.find, () => ({ page: null, box: "docs" }));
      this.find.on("change", (_e, cx) => {
        this.query = this.find.value();
        this.allFound = false;
        if (!this.query.trim()) this.only = null;
        this.cards.reset();
        cx.notify();
      });
      this.find.on("submit", (_e, cx) => {
        const [first] = this.foundDocs().shown;
        if (first) this.openFound(first, cx);
        cx.notify();
      });
      this.find.on("focus", (_e, cx) => {
        this.finding = true;
        finding();
        this.readySearch(cx);
        cx.notify();
      });
      this.find.on("blur", (_e, cx) => {
        this.finding = false;
        this.finder.left(cx);
        keeps.off(this.find);
        cx.notify();
      });
      this.links = new SectionLinks(({ doc, block }) => sectionLink(doc.title, block.text, doc.path));
      this.picked = this.quoted = null; // `picked` is the words selected in the doc, by piece.
      this.cards = new HoverCards();
      this.cards.still = this.cards.anew = true;
      this.pinCards = new PinCards(this.comments, {
        focus: () => this.handle.focus(),
        // How far the page is scrolled, how far down it the picture of comment `id` is, and what of the window the page has, for a card whose
        // pin went out of view.
        view: (id) => {
          const doc = !this.zoomed && this.doc(),
            scroll = doc && this.scrolls.get(doc.key);
          if (!scroll || !this.pane) return null;
          const zoom = settings().zoom ?? 1,
            bottom = this.pane.y / zoom + this.height,
            index = this.comments.pinnedTo(doc, id),
            piece = index === null ? Infinity : seatOf(doc, index) + 1,
            { tops, unknown } = this.standing(doc);
          return {
            y: scroll.offset().y,
            above: piece <= unknown ? tops[piece] : null,
            top: bottom - scroll.viewport_size().height,
            bottom,
          };
        },
        stands: (id) => this.hasPin(id),
        looking: () => (this.onlyPicture ? window()?.active !== false && window()?.visible !== false : this.looking()),
        // A stroke goes with the one before it, so a press on the glass leaves that one's box open.
        spares: () => this.onGlass(),
        keys: () => (this.canUnInk() ? INKED : null),
      });
      this.comments.reacts = () => this.putAway();
      this.comments.waits = () => Boolean(this.pageHand?.drag) || this.pinCards.isEarly(); // A slow drag takes the words along too.
      this.comments.loves = (id) => (this.loved = id);
      this.comments.hasPictures = (doc) => this.hasPictures(doc);
      this.comments.isUp = (id) => this.pinCards.shows(id);
      this.comments.isAside = (box) => this.pinCards.has(box);
      this.sideWidth = CARD; // What a card beside the list has, until a row says where the list is.
      this.marked = new Set();
      this.resting = new Resting();
      this.pins = new Set(); // The docs you pinned, by their keys,
      this.pinsUp = new Set(); // those that stand in Pinned now, which follows once the pointer has left the row,
      this.pinsDrawn = null; // and those it had in the last draw, or null where the list wasn't up.
      this.pinsLast = [];
      this.pinsHere = new Set(); // Those pinned or let go by a press in the list, which moves its row at once.
      this.resting.cards.add(this.cards);
      this.allNeeds = false;
      this.back = 0;
      this.cleared = null;
      this.changed = new ChangesBar();
      this.seen = new Seen();
      this.goneOpen = new Set(); // Where a long part that was taken out is open.
      this.askSteps = new Stepper();
      this.handle = cx.focus_handle();
      this.said = new Said();
      this.order = new InOrder();
      this.ownTab = null; // The doc whose tab came with it, so the arrows take that along.
      this.readied = null; // For which doc those beside it were made ready.
      this.opening = null;
      this.pictures = new Pictures(cx, () => this.handle.focus());
      this.rowMenu = new RightMenu("row-menu", cx, () => this.handle.focus());
      const input = InputState.new({ placeholder: "Find in this doc" });
      this.search = { input, open: false, focused: false, words: "", hits: [], at: 0 };
      const typing = () =>
        keeps.on(input, () => ({
          page: this.active,
          box: "doc",
          held: this.stands(),
          words: this.search.words,
          at: this.search.at,
          arrived: this.search.arrived,
        }));
      input.on("change", (_e, cx) => {
        this.look(input.value(), cx);
        cx.notify();
      });
      input.on("submit", (e, cx) => {
        this.step(e?.shift ? -1 : 1, cx);
        cx.notify();
      });
      input.on("focus", (_e, cx) => {
        this.search.focused = true;
        typing();
        cx.notify();
      });
      input.on("blur", (_e, cx) => {
        this.search.focused = false;
        keeps.off(input);
        cx.notify();
      });
    }
    // A check renders once and reports anything still waiting, so it loads nothing.
    if (checking()) return;
    if (this.inSidebar) lend(this.motion, cx);
    firstRun();
    fromBefore();
    if (this.inSidebar) {
      forgetReplies();
      nameReplies();
    }
    this.wasTyping = this.inSidebar ? null : keeps.back();
    // The window opens before its picture has loaded. The page behind it can have started first, and given the stand-in the keyboard.
    if (this.onlyPicture && !(this.wasTyping && keeps.has(this.wasTyping))) this.handle.focus();
    goAlong(); // A doc can have moved right before this copy of Docs, and nothing tells it of that.
    if (this.onlyPicture?.pair && this.onlyPicture.doc) {
      const doc = pairSource();
      if (doc) {
        // The window goes away with the picture. Undo belongs to the page that opened it.
        this.comments.undoKey = pairPage()?.undoKey ?? this.comments.undoKey;
        if (!this.doc(doc.key)) this.visitors.set(doc.key, doc);
        const { pictures, share } = this.onlyPicture.pair;
        const positions = pairPage()?.positions;
        if (positions) this.pairs.at = positions;
        else this.pairs.split(groupAt(doc, this.onlyPicture.index), share);
        // A pending read belongs to the page. The overlay must start its own if it has no copy.
        for (const one of pictures)
          if (one.path && one.size) {
            const { under, ...whole } = one;
            this.images.set(`${doc.key}|${one.src}`, { ...whole, ...under, reading: false });
            if (under) this.wholes.set(under.path, { path: one.path, light: one.light });
          }
      }
    }
    if (this.onlyPicture?.still) {
      this.stillScroll = ScrollHandle.new();
      this.docs = null; // The list has its doc from before this still.
      this.askedAt = Date.now();
      cx.spawn((cx) => this.openStill(cx));
      cx.timer.every(TICK, (cx) => this.aloneTick(cx));
      return;
    }
    if (this.onlyPicture && !this.onlyPicture.doc) {
      cx.spawn((cx) => this.openAlone(cx));
      cx.timer.every(TICK, (cx) => this.aloneTick(cx));
      return;
    }
    this.askedAt = Date.now(); // Herdr can drop the task before it even starts.
    cx.spawn((cx) => this.load(cx, true));
    if (!this.inSidebar && !this.docs) {
      this.wait.start(cx, () => !this.docs && !this.error);
      if (!this.onlyPicture) cx.spawn((cx) => this.readEarly(cx));
    }
    for (const dir of folders()) cx.spawn((cx) => this.watch(dir, cx));
    if (this.inSidebar) {
      hear(this, cx, [...PAGE_COUNTS, SHOWS, LIGHT, SIDEBAR_ROOM, STRIP_LISTS], (cx) => cx.notify()); // The buttons are its own while the sidebar is folded.
      this.keepUp(cx);
      cx.timer.every(1000, (cx) => {
        keeps.closed();
        this.loadAgain(cx);
        this.keepWords(cx);
        keeps.looks(); // Also with no page open to do it.
      });
      return;
    }
    if (this.onlyPicture) {
      if (this.onlyPicture.pair) cx.timer.after(0, (cx) => this.aloneTick(cx)); // It grows out of the press, so it's there at once.
      cx.timer.every(TICK, (cx) => this.aloneTick(cx));
      return;
    }
    if (this.docs) {
      this.tidyOpen(cx);
      this.takeHandoff(cx);
    } // The list of the part in the sidebar is here already, so no other doc flashes by.
    hear(this, cx, [WHY, TESTING, HANDOFF, SIDEBAR_GOES], (cx) => cx.notify());
    const hasClosed = ownClosed();
    hear(this, cx, [CLOSED], (cx) => hasClosed() && cx.notify());
    // Your answer in the Inbox can change where Next goes.
    hear(this, cx, [TO_SEND], (cx) => {
      const { doc, to } = this.upNext ?? {};
      if (doc && doc === this.doc() && goesTo(oneRead(() => this.nextUp(doc))) !== to) cx.notify();
    });
    hear(this, cx, [LOOKED], (cx) => this.here() === ACTIVITY && cx.notify());
    hear(this, cx, [SETTLED], (cx) => this.here() === HOME && asksFor("a question on Home that's settled", cx));
    hear(this, cx, [STARTED], (cx) => {
      if (this.here() !== HOME) return;
      asksFor("work begun on Home", cx);
      cx.timer.after(TURNS, (cx) => asksFor("work begun on Home", cx)); // Its button says something else by then.
    });
    hear(this, cx, [SPENT], (cx) => this.home?.cards.on && this.home.cards.tell(cx)); // On an agent's card there.
    hear(this, cx, [NEEDS], (cx) => this.asking && cx.notify()); // A pick there is kept by the sidebar.
    hear(this, cx, [STOOD], (cx) => !this.doc() && asksFor("how a session's doc stands", cx)); // A list says how much of each is left.
    cx.spawn((cx) => this.activity.log.watch(cx));
    this.home.skeleton.start(
      cx,
      () => this.activity.log.ready || this.activity.log.failed,
      () => [HOME, AGENTS].includes(this.here()),
    );
    cx.spawn((cx) => this.activity.gists.watch(cx));
    // Your answers are looked up for each question, and one step copies them once (one-read.js).
    cx.timer.every(TICK, (cx) => job("a page's tick", () => oneRead(() => this.tick(cx), TIMER)));
    cx.timer.every(1000, (cx) => {
      if (this.onScreen() && [HOME, AGENTS].includes(this.active))
        job("Home's tick", () => this.home.tick(cx, this.active, this.motion, this.looking()));
    });
    cx.timer.every(1000, (cx) => {
      job("Analytics' tick", () => this.analytics.tick(cx, this.onScreen() && this.here() === ANALYTICS));
    });
    cx.timer.every(VISIT_MS, (cx) => {
      if (this.doc()?.visits && this.onScreen()) cx.spawn((cx) => this.visitAgain(cx));
    });
    cx.timer.every(1000, (cx) => {
      job("a page's places", () => {
        this.keepWords(cx);
        this.keepPlaces();
        this.keepHome();
        this.keepShape();
        this.placeDocs(cx);
        if (this.docs?.length && this.looking()) {
          const { held } = this.todayFront;
          this.todayPage.keep(cx, Boolean(held), Boolean(held?.front.day?.late));
        }
        this.keepFront(cx);
        freshSink(this, this.looking() ? this.active : null);
      });
    });
    cx.timer.every(1000, (cx) => {
      if (this.cheers && this.looking() && seeing()) asksFor("the character that cheers", cx);
    });
    cx.timer.every(1000, (cx) => this.loadAgain(cx));
    cx.timer.every(TICK, (cx) => {
      if (!this.onScreen()) {
        this.forgetNeeds();
        this.home.away(this.motion, cx);
        this.rowViews.away(cx);
        if (focused()?.tab === this.at && this.newsDrawn !== news()) cx.notify(); // Behind another app it goes on, to be right as you're back.
        return;
      }
      const home = [HOME, AGENTS].includes(this.active);
      (home ? this.home.rest : this.resting).left(cx);
      // What the sidebar told it draws nothing by itself.
      if (home && this.newsDrawn !== news() && !hushed()) {
        if (hasRoom(this.motion)) asksFor("the sidebar's news", cx);
      }
      // Nor does the end of its wait for a sidebar that's hidden.
      else if (home && !this.home.skeleton.hasNeeds && this.home.knowsNeeds())
        asksFor("what needs you, known at last", cx);
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = String(await nextCommand()).replace(/^tc-docs\./, "");
        try {
          if (command === "listed") {
            this.firstList(lastDocs(), cx);
            continue;
          }
          if (replyIn(command)) continue; // The row's to hear (`hear`).
          const waits = !this.docs;
          if (waits) this.unheard = command; // One sent as the page opens waits for its docs, and `listIn` does it.
          while (!this.docs && !this.error) await cx.sleep(20);
          if (!this.docs) await this.load(cx); // They couldn't be read then, and may be now.
          const draws = !waits || this.unheard !== null ? this.obey(command, cx) : true;
          this.unheard = null;
          if (draws === false) continue;
        } catch (e) {
          console.log(`tc-docs: ${command} failed: ${e?.message ?? e}`);
        }
        cx.notify();
      }
    });
  }

  tick(cx) {
    finishWaiting();
    if (bigPicture()) this.clips.hold(true); // Only the one that's large over it plays.
    if (this.pairPage.find) {
      const key = this.pairPage.find;
      this.pairPage.find = null;
      if (this.doc()?.key === key) {
        this.openFind();
        cx.notify();
      }
    }
    if (playing()) {
      if (hushed()) this.takeHandoff(cx);
      return;
    }
    if (this.comingIn()) {
      this.arrive(cx); // To the part a link asked for.
      return;
    }
    saveNext();
    namePanes();
    dropHandles();
    this.findOwnPane(cx);
    if (this.soon && Date.now() > this.soon.due + TICK) this.opensNow(cx); // Its timer was lost.
    this.land(cx);
    this.activity.find(cx);
    this.comeBack();
    this.takeHandoff(cx);
    this.readToFind(cx);
    this.sayShown();
    this.seePlace();
    this.seePins(cx);
    this.seeClosed(cx);
    for (const menu of [...this.menus(), this.activity.calendar.dates, this.activity.calendar.recap, this.home.dates])
      menu?.closeIfLeft(cx);
    this.arrive(cx);
    if (this.starts) this.startTour(cx);
    this.sayAsking();
    this.seeWent(cx);
    this.passGone(cx);
    this.followScroll(cx);
    this.followEdge(cx);
    this.reading(cx);
    this.notePlace();
    this.lookOnceDrawn(cx);
    this.readyBeside(cx);
    this.sayWhere();
    this.answers.renew();
    if (this.docs) this.answers.resume(this.docs, cx);
    this.newDay(cx);
    if (this.wasTyping) this.typeOn(cx);
    if (keeps.looks()) cx.notify();
    const doc = this.doc();
    if (this.hasMoved) this.followMoved();
    this.answers.rest(doc);
    if (doc) {
      if (!areReady(doc)) this.recall(doc, cx); // As after it's marked unread again, when its marks go by another version.
      this.answers.tick(doc);
      this.seeReplies(doc, cx);
      if (this.pinCards.tick(doc, cx)) cx.notify();
      if (this.tickComments(doc)) asksFor("a comment's box in a doc", cx);
      else if (this.answers.heard(doc)) asksFor("a session that began on answers", cx);
    }
    this.freeKeys();
  }

  // The row finishes what a page was sending that isn't there anymore, or that's in a tab Herdr loads only once it's shown.
  bringBack(cx) {
    for (const { doc, kept, behind } of bringBack(this.docs)) {
      if (!this.finishes) {
        this.finishes = new Answers((key, cx) => this.latest(key, cx), new Comments(() => false));
        this.finishes.tellLost = (doc, says) => this.sayLost(doc, says);
        this.finishes.cameBack = (doc, failed) => this.sayBack(doc, failed);
      }
      cx.spawn((cx) => this.finishes.takeUp(doc, kept, behind, cx));
    }
  }
  // A doc as it's saved now, for what just went from it.
  async latest(key, cx) {
    const doc = (await this.load(cx)) && this.docs.find((d) => d.key === key);
    return doc && !doc.stale ? doc : null;
  }
  sayBack(doc, { to, why }) {
    const gone = this.docs && !this.doc(doc.key);
    notify({
      title: `Couldn't send to ${to}`,
      body: `${capital(why)}. ${gone ? `“${doc.title}” was deleted meanwhile.` : `What you wrote is still on “${doc.title}”.`}`,
      level: "error",
      ...(!gone && { action: { name: `tc-docs.read=${doc.path}` } }),
    });
  }
  // A page that has the doc up says it itself.
  sayLost(doc, says) {
    const up = pagesIn(focused()?.tab).map((pane) => docShown(pane)?.path);
    if (!up.includes(doc.path))
      notify({
        title: "Docs closed while it was sending",
        body: `${says} It's on “${doc.title}”.`,
        level: "error",
        action: { name: `tc-docs.read=${doc.path}` },
      });
  }
  // What's told of the docs goes by the docs, what's shared and the sessions, so it's worked out again once one of those changed. The
  // rest is time passing, and for that it's done every few seconds. Following your answers isn't in it: a send may be waiting on that.
  hasNews(now = Date.now()) {
    const { docs, wrote, live, at } = this.wentBy ?? {},
      next = { docs: this.docs, wrote: writes(), live: steady(), at: now };
    return docs !== next.docs || wrote !== next.wrote || live !== next.live || now - at >= ASKS_MS ? next : null;
  }
  // The row is always on screen, so it does what no page may be there for.
  keepUp(cx) {
    cx.timer.every(1000, (cx) => {
      this.finishes?.renew();
      if (playing()) return;
      const began = Date.now();
      saveNext();
      job("saving what docs say", saveRead);
      tidyTwins();
      if (this.width) fitPages();
      if (this.docs)
        job("asks in docs", () =>
          oneRead(
            () => {
              follow(this.docs);
              settleNamed(this.docs);
              const news = this.hasNews();
              if (news)
                job("telling what docs ask", () => {
                  const sessions = sessionFinder();
                  publishQuestions(this.docs, sessions);
                  publishPlans(this.docs, sessions);
                  publishComments(this.docs, sessions);
                  this.wentBy = news; // Only now, since one that's cut off has to be done again.
                });
              followSends();
              this.bringBack(cx);
            },
            TIMER - (Date.now() - began),
          ),
        );
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = String(await nextCommand()).replace(/^tc-docs\./, "");
        // Nothing else starts this again before Herdr does, so one that fails ends only itself.
        const heard = async (cx) => {
          try {
            await this.hear(command, cx);
          } catch (e) {
            console.log(`tc-docs: ${command} failed: ${e?.message ?? e}`);
          }
        };
        // Those that come together share a read of the list, so none waits for the one before it.
        if (command.startsWith("wait=")) cx.spawn(heard);
        else await heard(cx);
      }
    });
  }
  // A read of the list that starts after this, shared by all who ask before it does. Each lists every file, which takes
  // half a second on Windows.
  readAgain(cx) {
    return (this.nextRead ??= (this.lastRead ?? Promise.resolve()).then(() => {
      this.nextRead = null;
      return (this.lastRead = this.load(cx));
    }));
  }
  async hear(command, cx) {
    if (command === "listed") {
      this.firstList(lastDocs(), cx);
      return;
    }
    // A session's reply to a comment. The pages leave it to this, or each would add it.
    const reply = replyIn(command);
    if (reply) {
      addReply(reply.id, reply);
      if (!isOnSome(reply.id)) console.log(`tc-docs: no comment is called ${reply.id}, so its reply shows nowhere`);
      return;
    }
    if (command.startsWith("read=")) {
      const [, path, question] = /^(.+\.md)#(.+)$/i.exec(command.slice(5)) ?? [null, command.slice(5)];
      openDoc(path, question);
      return;
    }
    if (command.startsWith("link=")) {
      const link = command.slice(5);
      return pullOf(link) || changesPull(link) ? openOut(link, cx) : openLink(link);
    }
    if (isPassed(command)) return openPassed(command);
    const [, pull, asker] = /^pull=(\S+)(?: from (\S+))?$/.exec(command) ?? [];
    if (pull) {
      // It would take the box you're typing in away. The session's row still has it.
      if (!isPullShown(pull) && (!asker || (isInFront(asker) && !isInBox()))) openPull(pull, { target: asker ?? null });
      return;
    }
    if (command === "bring-back") return openTabsBack();
    const [, view, entry] = /^(activity|report)(?:=(.+))?$/.exec(command) ?? [];
    if (view) {
      openActivity(entry, view === "report");
      return;
    }
    if (/^names=(first|task)$/.test(command)) return putFirst(command === "names=first"); // Which of its two names a session leads with (who.js).
    const [, page] = /^page=(.+)$/.exec(command) ?? [],
      [, typed] = /^budget=(.*)$/.exec(command) ?? [];
    if (PAGES.some(({ id }) => id === page)) {
      openPage(page);
      return;
    }
    if (typed !== undefined) {
      const budget = budgetIn(typed);
      if (budget !== null) setBudget(budget);
      else
        console.log(
          `tc-docs: a budget is dollars for a week or a month, like budget=250 or budget=300 500 month, and not "${typed}"`,
        );
      return;
    }
    // The sidebar sent answers to a doc's questions.
    if (command.startsWith("answered=")) {
      const path = command.slice(9);
      cx.spawn((cx) => this.settleLater(path, cx));
      return;
    }
    // An answer that went was changed in the sidebar, or the change was taken back.
    if (command.startsWith("changed=")) {
      const path = command.slice(8);
      cx.spawn((cx) => this.settleLater(path, cx, true));
      return;
    }
    // The typing bar pressed Enter on what a doc asked for. One saved since may ask for something else.
    if (command.startsWith("step-sent=")) {
      const { path, hash } = JSON.parse(command.slice(10));
      await this.load(cx);
      const doc = this.named(path);
      if (doc?.hash === hash && needsYou(doc, state())) {
        setDone(doc, true);
        cx.notify();
      } else console.log(`tc-docs: ${path} has changed since it was typed, so it still asks`);
      return;
    }
    const mark = /^mark-(read|done)=(.+)$/.exec(command);
    if (mark) {
      await this.load(cx);
      this.markAll(mark[2].split("|"), mark[1] === "done");
      cx.notify();
      return;
    }
    // A press in the Inbox's "Reads". The page counts one as opened only once something moves over it, and a press is enough here.
    if (command.startsWith("read-worth=")) {
      const path = command.slice(11),
        doc = this.named(path);
      if (doc) markOpened(doc);
      openDoc(path);
      return;
    }
    // And one it waved off, or took back.
    const waved = /^wave-(off|back)=(.+)$/.exec(command);
    if (waved) {
      const doc = this.named(waved[2]);
      if (doc) setWaved(doc, waved[1] === "off");
      return;
    }
    const words = /^wait=(.+)$/.exec(command)?.[1];
    if (!words) return;
    const { path, from } = splitAsk(words);
    await this.readAgain(cx); // It was likely saved a moment ago.
    const doc = this.named(path);
    if (!doc) {
      console.log(`tc-docs: ${this.notNamed(path)}. Nothing says it's finished`);
      return;
    }
    if (from) askedBy(doc, from);
    askNow(doc);
    if (!needsYou(doc, state())) markSent(doc); // Unread in the list.
    cx.notify();
  }

  // Marks a doc done once every question in it is answered, or lets it ask again when an answer that
  // went was changed, from a fresh read: a copy from before a save could miss a question added since.
  // A list that can't be read now is tried a few more times.
  async settleLater(path, cx, changed = false) {
    for (const wait of [0, 2000, 10000, 60000]) {
      if (wait) await cx.sleep(wait);
      if (!(await this.load(cx))) continue;
      const doc = this.named(path);
      if (doc?.stale) continue;
      if (doc && changed && Object.values(answersTo(doc).said).some(isChanged)) askAgain(doc);
      else if (doc && needsYou(doc, state())) settle(doc);
      cx.notify();
      return;
    }
  }

  // For a session that read the docs for someone. One that still needs them stays so when it's only read.
  markAll(paths, done) {
    const docs = paths.map((path) => this.named(path.trim())),
      missing = paths.filter((_path, i) => !docs[i]);
    for (const doc of docs.filter(Boolean))
      if (done && needsYou(doc, state())) setDone(doc, true);
      else this.markRead(doc);
    console.log(
      `tc-docs: marked ${paths.length - missing.length} ${done ? "done" : "read"}${missing.length ? `. ${missing.map((path) => this.notNamed(path.trim())).join(". ")}` : ""}`,
    );
  }

  // Herdr can drop what a mod had just begun when it's reloaded twice in a row, and the page would stay empty. One that ended in an error has
  // another go as well.
  loadAgain(cx) {
    this.picturesLate(cx);
    if ((!this.docs || !this.readList) && Date.now() - this.askedAt >= DROPPED) {
      this.askedAt = Date.now();
      cx.spawn((cx) => this.load(cx));
    }
  }

  // The doc its tab was left on, before the list is here, which takes seconds after Herdr starts. It waits to know its tab,
  // since another tab's page could have been the last one up.
  async readEarly(cx) {
    await Promise.all([recallPictures(cx), this.versions?.recall()]); // As in `load`.
    const key = this.active;
    // Nor in a page opened for something else, which waits for the list.
    const asked = () => {
      const want = request();
      return want?.at > this.taken && Date.now() - want.at <= HANDOFF_MS && this.isMine(want) !== false;
    };
    if (!key || isPage(key) || asked()) return;
    const doc = await readAlone(key, () => cx.sleep(1));
    while (doc && !this.docs && !this.at) await cx.sleep(20);
    if (!doc || this.docs || this.active !== key || asked() || (keptPage(this.me) ?? "docs") !== "docs") return;
    this.early = [whereNow(doc)];
    this.resume(doc);
    cx.notify();
  }

  // What was asked for while the first list was read, done before that's drawn: the draw would be the whole list, the slowest there
  // is, for one frame before a doc takes its place.
  listIn(cx) {
    if (this.wasTyping) this.typeOn(cx); // First, or the page goes back to the box typed in before a reload, away from the doc asked for.
    this.takeHandoff(cx);
    const command = this.unheard;
    this.unheard = null;
    if (command === null) return;
    try {
      this.obey(command, cx);
    } catch (e) {
      console.log(`tc-docs: ${command} failed: ${e?.message ?? e}`);
    }
  }

  // The first list, when another panel read it.
  firstList(docs, cx) {
    if (this.docs || !docs) return;
    this.docs = asNow(docs);
    this.error = null;
    reads(docs); // The first look goes through every doc's words, which is too long for a draw.
    if (!this.inSidebar && !this.onlyPicture) {
      this.tidyOpen(cx);
      this.listIn(cx);
    }
    cx.notify();
  }

  // Whether the list was read, and not only the one from before.
  async load(cx, opens = false) {
    let read = false;
    this.askedAt = Date.now();
    // A save in the middle of an answer closing up waits for it, since the page it brings would cut that short.
    try {
      const pictures = Promise.all([recallPictures(cx), this.versions?.recall()]); // Before anything is drawn, or its first draw wouldn't have them. The sidebar's row has no updates.
      if (playing()) await cx.sleep(playing());
      const wait = (ms = 1) => {
        this.askedAt = Date.now(); // One that still waits its turn is coming, and trying again beside it would pile them up.
        return cx.sleep(this.motion.scrolling() ? SCROLLED : ms);
      };
      // What changed in the open doc is worked out here, or the draw that brings it would do it. So is what finds your place in it.
      const ready = async (docs) => {
        await pictures;
        const open = this.inSidebar ? null : docs.find(({ key }) => key === this.active);
        if (open) {
          this.recall(open, cx); // Not waited for: the list is worth more than the words that were there before.
          await marksReady(open, wait);
          await partsReady(this.doc(open.key), open, wait);
        }
        return docs;
      };
      let docs = await loadDocs(wait, {
        opens,
        meanwhile: async (docs) => this.firstList(await ready(docs), cx),
      }).then(ready);
      // A step of its own from here, or the half second Herdr gives one could end while what this read is still kept, and a press after that
      // would write over an answer from the Inbox.
      await cx.sleep(Math.max(1, playing()));
      docs = lastDocs() ?? docs; // Two loads can wait for the same moment, and the older one can come out last.
      job("docs coming in", () =>
        oneRead(() => {
          if (!this.inSidebar) {
            this.holdOver(docs);
            this.keepHeights(docs); // After that, which goes by how it was.
          }
          // The bar that's up in the open doc stays up through the save, even one that rewrites the doc after it was read.
          const open = this.inSidebar ? null : this.doc(),
            up = open && this.changed.now && this.changed.on === marks(open).pieces,
            first = !this.docs;
          this.docs = asNow(docs);
          // A stroke can end before the picture window's next tick. Move its targets with the doc.
          if (this.onlyPicture?.pair && this.zoomed?.set && !isUnmoved(this.zoomed.set.doc, this.doc()))
            this.readImage(this.zoomed, cx);
          if (!this.inSidebar && !this.onlyPicture) this.followMoved(); // Before what's typed is looked after, which is by the open doc.
          // A box being typed in goes over to its question as it is now before the next draw, which would leave it out and take its keyboard.
          if (open && this.answers.typingAt(open) >= 0 && this.doc()) this.answers.tick(this.doc());
          if (up && this.doc()) this.keepShown(this.doc());
          this.error = null;
          read = true;
          this.readList = true; // A list from the last copy doesn't end retries.
          if (this.inSidebar) follow(this.docs); // Here too, so an answered doc its session edits doesn't ask for a second first.
          if (!this.inSidebar && !this.onlyPicture) {
            this.tidyOpen(cx);
            if (this.doc() && !this.order.all.length) this.putInOrder(this.doc());
            if (first) this.listIn(cx);
            this.typeOn(cx);
          }
        }, TIMER),
      );
      this.readWords(cx);
      if (!this.onlyPicture) this.picturesAhead(cx);
      if (!this.inSidebar)
        cx.spawn(async (cx) => {
          const sessions = sessionFinder();
          await this.harnesses.learn(this.docs, (doc) => sessions.of(doc, taskName(doc)));
          cx.notify();
        });
      if (!this.inSidebar) for (const [id, known] of this.images) if (!known.path) this.lookAgain(id);
    } catch (e) {
      if (e === LET_GO) return false; // Still on after all, it reads them again (holdDocs).
      this.error = String(e?.message ?? e);
    }
    cx.notify();
    return read;
  }

  // What was being typed as Docs was reloaded goes on in its box, once the docs are here.
  typeOn(cx) {
    const typed = this.wasTyping;
    // With another page beside it, only the one it was typed in goes on, so each waits until it knows its pane.
    if (typed && !keeps.mine(typed) && pagesIn(focused()?.tab).length > 1 && this.me !== typed.left.pane) {
      if (this.me) this.wasTyping = null;
      if (this.me || !keeps.overdue(typed)) return; // With no strip to tell it, the words still go somewhere.
    }
    if (typed && !keeps.mine(typed) && this.drew && !keeps.claim(typed)) {
      this.wasTyping = null;
      cx.notify();
      return;
    } // It was in another tab.
    if (!typed || !keeps.mine(typed) || typed.to) return;
    const { box, held } = typed.was,
      page = keyNow(typed.was.page), // Its doc can have gone to another folder since.
      overdue = keeps.overdue(typed),
      words =
        box === "request" ? this.home.notes : box !== "own" ? null : page === HOME ? this.home.typing : this.writing;
    // These boxes need none of the docs, and with docs that couldn't be read what's typed there would be let go.
    if (!this.docs && !words) {
      if (overdue) {
        keeps.give(typed);
        cx.notify();
      }
      return;
    }
    if (box === "note" || box === "comment") {
      const isThere = Boolean(this.doc(page)),
        here = this.here(),
        isIts = !this.me || this.me === typed.left.pane, // What another tab shows is another page from the start.
        // You opened another page while this waited, or the list, which also shows by itself while the doc is gone.
        isElsewhere =
          (here === null && isThere && typed.shown) ||
          ![null, page, (typed.from ??= (isIts && here) || page)].includes(here);
      if (isElsewhere || (!isThere && overdue)) {
        keeps.give(typed);
        return cx.notify();
      }
      if (!isThere) return; // It can be gone for just a moment, so its page isn't turned to or from until it's back.
    }
    if (!typed.shown) {
      typed.shown = true;
      // It's in the tab in front, so it needn't find that out, nor turn to the page it had.
      if (focused()?.pane === typed.left.pane && !this.me) this.isIn(typed.left.pane);
      if (this.me === typed.left.pane) this.settled = true;
      if (this.here() !== page && keeps.has(typed)) this.show(page, cx, true); // Without the keyboard, someone went there since.
    }
    const there = this.here() === page,
      doc = this.doc(page);
    if (page === ACTIVITY && there && !this.activity.any() && !overdue) return; // Its box comes with the log.
    if (there && held && held.hash === doc?.hash) this.held = held; // The box stays where it was in the view.
    if (box === "note") {
      this.answers.typeOn(doc, typed, overdue);
      if (!typed.to) return; // The doc can ask nothing for just a moment too.
    } else if (box === "comment") this.comments.typeOn(doc, typed);
    else if (words) {
      // Its card opens first, and the box is there from the draw after.
      if (there && box === "request") this.home.list.turn(typed.was.request, true);
      else if (there && page === HOME)
        this.home.asks.open = this.home.typing.found(typed.was)?.id ?? this.home.asks.open;
      if (!words.typeOn(typed, overdue || !there, cx)) return cx.notify(); // You went to another page meanwhile, so they're kept right away.
    } else if (box === "doc" && doc && there) {
      this.search.open = true;
      keeps.give(typed, this.search.input, (words) => {
        const same = words === typed.was.words;
        Object.assign(this.search, {
          words,
          arrived: !same || typed.was.arrived,
          waits: false,
          goesOn: same && this.search.lookedFor !== words ? typed.was.at : null,
        });
      });
    } else if (box === "docs" && there) {
      this.finder.goOn(keeps, typed, (words) => {
        this.query = words;
      });
    } else if (box === "activity" && there && this.activity.any())
      this.activity.finder.goOn(keeps, typed, (words) => this.activity.search(words, cx));
    else keeps.give(typed);
    cx.notify();
  }

  // Watching starts again before the reload, so a save during one isn't missed.
  async watch(dir, cx) {
    const mine = {};
    for (let again = false; ; again = true) {
      try {
        let next = watchFolder(dir, mine);
        next.catch(() => {});
        // What was saved while nothing watched, like the first doc in a new folder.
        if (again && (await folderThere(dir))) await this.load(cx);
        for (;;) {
          await next;
          next = watchFolder(dir, mine);
          next.catch(() => {});
          await cx.sleep(150); // A save is often a few writes.
          await this.load(cx);
        }
      } catch {
        await cx.sleep(60000);
      } // No such folder yet, or too many watches.
    }
  }

  // Gives false for what the page isn't drawn for, which would stop the row's move.
  obey(command, cx) {
    const mine = this.heard(command);
    if (!mine) return;
    const font = /^(?:press=)?font=(.*)$/.exec(mine);
    if (font) {
      if (this.pickFont(font[1])) cx.notify();
      return; // A window-wide preference doesn't change the last pane used in this tab.
    }
    const [, ms, key] = /^press=soon=(\d+) (.+)$/s.exec(mine) ?? [];
    if (key) {
      this.openSoon(key, Number(ms), cx);
      return false;
    }
    this.opensNow(cx); // So what comes next is about the doc its row shows, and not the one before.
    cx.notify(); // First, since it ends a copy that was replaced, which would do it too.
    if (mine !== command) sayUsed(this.me); // Pressed on its own row. Others can be from no press at all.
    this.runCommand(mine, cx);
  }
  // A press on a doc's tab. Drawing the doc holds the whole window, so that waits until the row has moved (tab-ahead.js), and the page draws nothing
  // for it till then.
  openSoon(key, ms, cx) {
    this.todayPage.someone();
    this.handle.focus();
    sayUsed(this.me);
    const soon = (this.soon = { key, due: Date.now() + ms });
    cx.timer.after(ms, (cx) => this.soon === soon && this.opensNow(cx));
  }
  opensNow(cx) {
    const { key } = this.soon ?? {};
    this.soon = null;
    if (!key || key === this.active || !this.doc(key)) return;
    cx.notify();
    this.show(key, cx);
  }
  // What a command asks of this page, or null when it's for another one. Every page on screen hears each, so the row over a
  // page names it, and with none named it's for the page that can do it, or the one you used last.
  heard(command) {
    const [, pane, asks] = /^to=(\S+) (.+)$/s.exec(command) ?? [];
    if (pane) return (this.me ?? (pagesIn(focused()?.tab).length === 1 ? pane : null)) === pane ? asks : null;
    const tab = this.at,
      [, page] = /^page=(.+)$/.exec(command) ?? [],
      any = /^(?:back|forward|close|press=.+|move=.+)$/.test(command);
    if (!this.me || pagesIn(tab).length < 2) return command;
    const its = any ? null : (page ?? (/^requests?=/.test(command) ? HOME : "docs"));
    return ((its && pageAt(its, tab)) ?? usedIn(tab)) === this.me ? command : null;
  }

  // `press=<command>` is the row over the page, whose clicks slide the page as any other's do.
  runCommand(command, cx, clicked = false) {
    if (command === "asked") this.takeHandoff(cx); // What `ask` in open-page.js just told.
    else if (command === "press=keys") this.handle.focus(); // From a list in the row that closed with nothing picked.
    else if (command.startsWith("press=")) {
      this.todayPage.someone();
      // The header the press was on has the keyboard. Find's box takes it by itself, and the list of fonts keeps it.
      if (keepsKeys(command.slice(6))) this.handle.focus();
      this.runCommand(command.slice(6), cx, true);
    } else if (command === "home") {
      if (clicked) this.turn(-1, null, cx);
      else this.show(null, cx);
    } else if (PAGES.some(({ id }) => command === `page=${id}`)) {
      const id = command.slice(5);
      if (id !== this.pageId()) this.turn(1, id === "docs" ? null : id, cx);
      else if (id === "docs") this.turn(-1, null, cx);
    } // From the menu in the row over the page.
    else if (command === "front") this.toFront(cx, clicked);
    else if (command === "back" || command === "forward") this.go(command, cx, clicked);
    else if (command === "close" && isPage(this.active)) this.show(null, cx);
    else if (/^requests=(list|board|timeline|other)$/.test(command)) this.home.showAs(command.slice(9), cx);
    else if (/^request=\d+$/.test(command)) {
      this.openAsk(Number(command.slice(8)), cx);
    } else if (command === "close" && this.active) this.closeByHand(this.active, cx);
    else if (command.startsWith("pin=")) {
      const key = command.slice(4);
      if (this.open.includes(key) || this.doc(key)) this.pin(key, !isKeptTab(key));
    } else if (command.startsWith("place=")) this.placeTab(...command.slice(6).split(/(?<=.)\/\/(.*)/s));
    else if (command === "bring-back") this.reopen(wentTogether());
    else if (command === "done" && this.doc()) setDone(this.doc(), needsYou(this.doc(), state()));
    else if (command === "unread" && this.doc()) this.toggleRead(this.doc());
    else if (command === "plain-text" && this.doc()?.front) {
      this.todayFront.asText(this.frontOn(this.doc()), cx);
      this.toTop(this.doc(), cx, true);
    } else if (command === "highlights" && this.doc()) this.showChanges(this.doc(), !this.highlighted(this.doc()), cx);
    else if (command.startsWith("project=")) showOnly(command === "project=all" ? null : command.slice(8));
    else if (command.startsWith("move=") && command.slice(5) in PLACES) {
      if (clicked) this.moveTo(command.slice(5));
      else this.move(command.slice(5));
    } else if (command === "wide" && this.doc()) this.setWide(this.doc(), !this.isWide(this.doc()));
    // For looking at a state with no pointer, as in a test window.
    else if ((command === "next-question" || command === "prev-question") && this.doc())
      this.stepAsk(this.doc(), command === "next-question", cx);
    else if ((command === "next-change" || command === "prev-change") && this.doc())
      this.stepChange(this.doc(), command === "next-change", cx);
    else if ((command === "next-ask" || command === "next-ask-pin") && this.doc()) {
      const next = this.nextUp(this.doc());
      if (command === "next-ask-pin") keepTab(this.doc().key);
      if (next) this.answers.turns((cx) => this.goUp(this.doc(), next, cx, clicked))(cx);
    } else if (command.startsWith("ask=") && command.includes("#")) {
      const at = command.lastIndexOf("#"),
        doc = this.named(command.slice(4, at));
      if (doc) {
        if (doc !== this.doc()) this.show(doc.key, cx);
        this.arriving = { question: command.slice(at + 1), own: true, until: Date.now() + HANDOFF_MS };
      }
    } else if (command.startsWith("next-ask=") && this.doc()) {
      const to = this.named(command.slice(9));
      if (to && to !== this.doc()) this.goNext(this.doc(), to, cx, clicked);
    }
    // The list, at Unread, which has to have been drawn to go to.
    else if (command === "reading") {
      this.clearSearch();
      this.runCommand("home", cx, clicked);
      cx.spawn(async (cx) => {
        await cx.sleep(60);
        this.goTo("reading", cx);
      });
    } else if (command === "tour") this.startTour(cx);
    else if ((command === "tour=skip" || command === "tour=aside") && this.touring())
      this.goTour(cx, { [command.slice(5)]: true });
    else if (/^tour=[a-z]$/.test(command) && this.asking) this.pickAsked(command.slice(5), cx);
    else if (command === "top" && this.doc()) this.toTop(this.doc(), cx);
    else if (command === "contents") {
      this.contents = !this.contents;
      if (this.contents) this.contentsScroll = ScrollHandle.new(); // It opens at its top.
    } else if ((command === "next-image" || command === "prev-image") && this.zoomed?.set)
      this.stepImage(command === "next-image" ? 1 : -1, cx);
    else if (command === "image" || command.startsWith("image=")) this.enlarge(this.doc(), Number(command.slice(6)));
    else if (/^picture=(?:over|menu|copy|path)$/.test(command) && this.doc())
      this.onPicture(this.doc(), command.slice(8), cx);
    else if (command === "view=day" || command === "view=kind") this.group(command.slice(5));
    else if (command.startsWith("unfold=")) this.fold(command.slice(7), cx);
    else if (command.startsWith("go=")) this.goTo(command.slice(3), cx);
    else if (command.startsWith("only=")) this.only = command.slice(5) || null;
    else if (command.startsWith("folder=")) {
      const path = byTask(this.docs).find((row) => row.name === command.slice(7))?.folder;
      if (path) this.fold(path);
    } else if (command.startsWith("search=")) {
      this.show(null, cx);
      this.find.set_value(command.slice(7));
      this.query = command.slice(7);
      this.readySearch(cx);
    } else if (command === "find" && this.doc()) {
      this.openFind();
    } else if (command.startsWith("close=")) {
      const doc = this.doc(command.slice(6)) ?? this.named(command.slice(6));
      if (doc) this.closeByHand(doc.key, cx);
    } else if (command.startsWith("find=") && this.doc()) {
      this.openFind();
      this.search.input.set_value(command.slice(5));
      this.look(command.slice(5), cx);
    } else if (command === "find-next" || command === "find-prev") this.step(command === "find-next" ? 1 : -1, cx);
    else if (command.startsWith("answer=") && this.doc()) {
      const [, id, letter] = /^answer=(.*?)([a-z])$/i.exec(command)?.map((part) => part.toLowerCase()) ?? [],
        q = questionsIn(this.doc()).find(
          (q) => q.id?.toLowerCase() === id && q.options.some((o) => o.letter === letter),
        );
      if (q) this.answers.pick(this.doc(), q, letter);
    } else if (command === "recommended" && this.doc()) this.answers.recommend(this.doc());
    else if (command === "step" && this.doc()) {
      this.sessions = sessionFinder();
      const next = this.nextOf(this.doc());
      if (next?.words) this.doNext(this.doc(), next, cx);
    } else if (/^(?:copy|wrap|type)=\d+$/.test(command) && this.doc()) {
      const [act, n] = command.split("="),
        doc = this.doc(),
        at = doc.blocks.map((b, i) => (b.kind === "code" ? i : -1)).filter((i) => i >= 0)[n - 1],
        code = at >= 0 && this.codeAt(doc, at);
      if (code) (act === "type" ? code.act : code[act])?.click(cx);
    } else if (command === "send" && this.doc()) this.sendOn(this.doc(), cx);
    // `comment=<act> <part, counted from 1, or the verdict at 0> <words>`, or `comment=whole <words>`, for what the pointer does to a comment.
    else if (command.startsWith("comment=") && this.doc()) {
      const [, act, part, words] = /^comment=(\w+)(?: (\d+))?(?: (.*))?$/s.exec(command) ?? [];
      this.onComment(this.doc(), act, Number(part) - 1, words, cx);
    }
    // Today as it is at another part of the day, for a photo of it, until `today=now`.
    else if (/^today=(now|morning|day|night|past)$/.test(command))
      this.todayFront.at = command === "today=now" ? null : command.slice(6);
    else if (command.startsWith("jump=")) this.jump(this.doc(), Number(command.slice(5)), cx);
    else if (command.startsWith("open=")) {
      const doc = this.doc(command.slice(5)) ?? this.named(command.slice(5));
      if (doc) this.show(doc.key, cx);
    }
  }

  // Whether a request is this page's, or null while it can't tell. It names the pane it's for, or the key of one about to be made.
  isMine(want) {
    if (!want.key && !want.pane) return false;
    return this.me ? isFor(want, this.me) : null;
  }

  // A doc asked for before the list has loaded waits for it.
  takeHandoff(cx) {
    const want = request();
    if (!want || want.at <= this.taken) return;
    const mine = this.isMine(want);
    if (mine === null) return;
    if (!mine) {
      this.taken = want.at;
      return;
    }
    const turns = Boolean(want.pane) && !want.path && !want.stays; // A press on a page's button, whose page comes in.
    if (turns) hush(SLIDES);
    // The first list can take longer than a request stays good for, and one you made in that time is still what you want.
    const fresh = Date.now() - want.at <= HANDOFF_MS || this.waitsFor === want.at;
    if (want.path && !this.docs) {
      if (fresh) this.waitsFor = want.at;
      if (this.error && fresh) this.readSince(want.at, cx); // They may be readable now.
      return;
    }
    // One saved after this list was read, like a doc the sidebar has just heard of, isn't in it yet, so
    // the list is read again before the doc counts as gone.
    if (want.path && !inDocs(want.path)) {
      if ((fresh || this.visiting?.at === want.at) && !this.visit(want, cx)) return; // A long one can take a while to read.
    } else if (
      want.path &&
      fresh &&
      !docLink(
        want.path,
        want.path,
        this.docs.map((d) => d.path),
      ) &&
      !this.readSince(want.at, cx)
    )
      return;
    this.taken = want.at;
    if (!fresh) return;
    if (want.key) sayUsed(this.me); // One just made is the one used last.
    this.told = this.taking = true;
    this.turning = turns;
    try {
      this.takes(want, cx);
      this.takeAlong(want);
    } finally {
      this.taking = this.turning = false;
    }
  }
  // Whether a file outside the docs folders has been read, to be shown here without joining the list. It starts to if it hasn't.
  visit({ path, at }, cx) {
    if (this.visiting?.at === at) return this.visiting.over;
    const visiting = (this.visiting = { at, over: false });
    cx.spawn(async (cx) => {
      const doc = await readVisitor(slash(path), () => cx.sleep(1)).catch(() => null);
      if (doc) this.visitors.set(doc.key, doc);
      else notify({ title: `Couldn't open ${path.split(/[\\/]/).at(-1)}`, level: "info" });
      visiting.over = true;
      this.takeHandoff(cx);
    });
    return false;
  }
  // The one on screen, read again once its file says something else.
  async visitAgain(cx) {
    const was = this.doc();
    if (!was?.visits || this.lookingAgain) return;
    this.lookingAgain = true;
    const now = await readVisitor(was.path, () => cx.sleep(1), was).catch(() => null);
    this.lookingAgain = false;
    if (!now || now === was || !this.visitors.has(was.key)) return; // Gone or out of reach, it stays as it was.
    this.visitors.set(was.key, now);
    cx.notify();
  }
  // Shows what was asked for.
  takes(want, cx) {
    if (want.picture) {
      if (!want.stays) this.showPage(want.page, cx);
      this.openFile(want.picture.replace(/[%#]/g, encodeURIComponent), null, cx); // It's a path, and that reads a link.
      cx.notify();
      return;
    }
    if (want.page) {
      if (want.request) this.openAsk(want.request.number, cx, want.request.asked);
      else this.showPage(want.page, cx);
      cx.notify();
      return;
    }
    if (want.back) {
      this.reopen(wentTogether());
      if (this.pageId() !== "docs") this.show(null, cx);
      cx.notify();
      return;
    }
    if (want.tour) {
      this.startTour(cx);
      cx.notify();
      return;
    }
    if (want.activity) {
      this.show(ACTIVITY, cx);
      this.activity.take(want.activity, cx);
      cx.notify();
      return;
    }
    const path = want.path
        ? docLink(
            want.path,
            want.path,
            this.docs.map((d) => d.path),
          )
        : null,
      doc = path ? this.docs.find((d) => d.path === path) : want.path && this.visitors.get(keyOf(slash(want.path)));
    if (doc) this.fromOutside = true;
    try {
      this.show(doc ? doc.key : null, cx);
    } finally {
      this.fromOutside = false;
    }
    // A page that moved goes on from the line it was at, once the doc is drawn.
    if (want.place && want.place.hash === this.doc()?.hash)
      this.held = { ...want.place, down: null, moved: false, anchor: null, until: Date.now() + HOLD };
    // One of the lists of what was decided can ask for a question its doc no longer has.
    const isGone =
        Boolean(doc && want.question) &&
        !questionsIn(doc).some((q) => q.id === want.question || q.key === want.question),
      told = isGone ? this.answeredIn(doc.path, want.question) : null,
      at = isGone ? this.decidedAt(doc, told ?? { id: want.question }) : null;
    if (told && !at) this.toDecided(told)?.go(cx);
    else if (want.question || want.line)
      this.arriving = { ...(at ?? { question: want.question, line: want.line }), until: Date.now() + HANDOFF_MS };
    this.glance = null; // One that couldn't tell its tab took this too, on screen or not.
    cx.notify();
  }

  // What a page that moved brings: how far down it was, and where Back and Forward go, unless it goes on in one that has its own.
  takeAlong({ key, past, future, down }) {
    if (key && past) Object.assign(this, { past, future });
    if (down) this.landing = { ...down, here: this.here(), until: Date.now() + HANDOFF_MS };
  }
  // Goes there once the page is drawn. It's as far down for its height, since it's as wide as its new place now.
  land(cx) {
    if (!this.landing) return;
    const { y, of, here, until } = this.landing,
      scroll = this.scrollOf(here),
      tall = scroll?.content_size().height ?? 0;
    if (here !== this.here() || Date.now() > until) this.landing = null;
    if (!this.landing || !this.docs || !this.drew || tall <= (scroll?.viewport_size().height || Infinity)) return;
    this.landing = null;
    const top = Math.round((y * tall) / of);
    if (here === ACTIVITY) this.activity.goTop(scroll, top, this.height);
    else {
      const item = here === null ? this.sections.length + 1 : 0;
      cx.spawn((cx) => this.glide.to(scroll, () => ({ item, tops: [top], at: 0 }), cx, { atOnce: true }));
    }
    cx.notify();
  }
  // How far down `here` is, for any of the pages and the list.
  scrollOf(here) {
    return [HOME, AGENTS].includes(here) ? this.home.scrolls.get(here) : this.scrolls.get(here ?? "list");
  }

  // Whether a press on a page's button can be done in the draw it brings, so the window is drawn once for it and not twice.
  // Only while nothing it does on the way is what no draw may: leaving a doc, Find or a menu writes or
  // moves the keyboard, a doc opened in another space has no handle for its place yet, and `docs` can turn back to a doc.
  turnsNow(want) {
    return Boolean(
      want.pane &&
      this.docs &&
      this.me === want.pane &&
      !want.path &&
      !want.picture &&
      want.page !== "docs" &&
      !want.request &&
      !want.tour &&
      !want.back &&
      !want.activity?.id &&
      !this.doc() &&
      !this.zoomed &&
      !this.search.open &&
      !this.rowMenu.open &&
      openDocs().every((key) => this.scrolls.has(key)),
    );
  }

  // Whether the list has been read since `at`, starting to if it hasn't.
  readSince(at, cx) {
    if (this.reread?.at === at) return this.reread.over;
    const reread = (this.reread = { at, over: false });
    cx.spawn(async (cx) => {
      await this.load(cx);
      reread.over = true;
      this.takeHandoff(cx);
    });
    return false;
  }

  // Goes to the question or the section it was opened at, once the doc has been drawn and where that is is known.
  arrive(cx) {
    if (!this.arriving) return;
    const doc = this.doc(),
      { question, section, line, own, until } = this.arriving;
    if (!doc || Date.now() > until) {
      this.arriving = null;
      return;
    }
    if (!this.scrolls.get(doc.key).viewport_size().height) return;
    if (doc.front) this.todayFront.linkTo(doc); // Where its parts are is known only as text.
    // A long one takes its time on a busy computer, and giving up would leave you at its top without a word. A section only needs what's over it.
    const at = section ? sectionOf(doc, section) : null,
      isReady = at !== null && !this.frontOn(doc) && this.standing(doc).unknown > at + 1;
    if (!isReady && !this.measured(doc)) {
      this.arriving.until = Date.now() + HANDOFF_MS;
      return;
    }
    this.arriving = null;
    if (section) {
      this.followSection(doc, section, cx);
      return;
    }
    if (line && !question) {
      const starts = pieceLines({ blocks: doc.blocks, body: doc.body, above: linesAbove(doc) }),
        at = starts.findLastIndex((start) => start <= line);
      // The title and the summary are at the top.
      if (at > 0 && !inTop(doc, at)) this.jump(doc, at, cx);
      else this.toTop(doc, cx);
      return;
    }
    const all = questionsIn(doc),
      asked = all.find((q) => q.id === question || q.key === question);
    // Picked from the list under its tab, each has its own place, as with the arrows. From outside, a picture it shares comes first.
    if (asked) this.jump(doc, asked.at, cx, own ? startsIn(doc)[all.indexOf(asked)] : startOf(doc, asked));
    else this.toSection(doc, `#${question}`, cx);
  }

  // The way to where something decided is told whole, as { isDoc, go }: its doc at that question, or its entry in Activity where the doc no longer says it.
  // Null with neither. `one` is as decisionFrom gives it. With `isThere` you're at that entry already, so its doc opens either way.
  toDecided(one, isThere = false) {
    const doc = one.path && this.docs?.find(({ path }) => path === slash(one.path));
    if (!doc && !one.entry) return null;
    return {
      isDoc: Boolean(doc),
      go: (cx) => {
        const at = doc ? this.decidedAt(doc, one) : null;
        if (doc && (at || isThere || !one.entry)) {
          this.turn(1, doc.key, cx);
          this.arriving = at && { ...at, until: Date.now() + HANDOFF_MS };
        } else {
          this.show(ACTIVITY, cx);
          this.activity.ask(`decided/${one.entry}`, null, cx);
        }
        cx.notify();
      },
    };
  }
  // The same for what was decided for you (made-for-you.js), which has no entry yet. With no doc it's in the Inbox, with its choices.
  toMade({ board, gone, inDoc, title, path, id }) {
    return (
      this.toDecided({ path, id, title: inDoc ?? title }) ??
      (board && !gone ? { isDoc: false, go: () => tell(SHOW, { question: board, at: Date.now() }) } : null)
    );
  }
  // What takes you to it in its doc, as `arriving` has it, or null where the doc doesn't say it any more.
  decidedAt(doc, { id, key = "", title = "", pick = "" }) {
    const asked = questionsIn(doc).find(
      (q) => (key && q.key === key) || (q.id === id && (!title || sameQuestion(q.title, title))),
    );
    if (asked) return { question: asked.key };
    const at = pieceWith(doc.blocks, { id, title, pick });
    return at === -1 ? null : { line: pieceLines({ blocks: doc.blocks, body: doc.body, above: linesAbove(doc) })[at] };
  }
  decidedIn(id, asked) {
    const entry = this.activity.log.entries.find((one) => one.id === id);
    return entry ? decisionFrom(entry, asked) : { entry: id };
  }
  // The newest answer in the log to a question of a doc, for one the doc itself doesn't have any more.
  answeredIn(path, question) {
    for (const entry of this.activity.log.entries) {
      const one =
          entry.kind === "decided" &&
          entry.answers?.find(({ id, key }) => question && (id === question || key === question)),
        told = one && decisionFrom(entry, one.title);
      if (told?.path && slash(told.path) === path) return told;
    }
    return null;
  }

  // The doc at a path, written whole or from any folder down. A short one that fits several, like `plan.md`, is none
  // of them, since taking the first would tie the wrong doc to the session that asked.
  named(path) {
    const want = slash(path),
      exact = this.docs?.find((d) => d.path === want || d.key === want),
      fits = exact ? [exact] : this.fitting(want);
    return fits.length === 1 ? fits[0] : undefined;
  }
  fitting(path) {
    return this.docs?.filter((d) => d.path.endsWith(`/${slash(path)}`)) ?? [];
  }
  // Why `named` found none, for Herdr's log.
  notNamed(path) {
    const many = this.fitting(path).length;
    return many > 1 ? `${path} fits ${many} docs, so it needs its full path` : `${path} isn't one of the docs`;
  }

  // Another page can see a doc move first. What this one has of it goes along then and there, before anything more is done to it by the path it
  // left, which another doc can take right after. A draw asks for it, which Herdr can cut off anywhere and which can run in another panel's turn.
  // So this only renames what's in memory, each step can be done again, and what's kept follows at the tick (`followMoved`).
  goesAlong() {
    const moves = read(MOVED);
    if (this.moves === moves) return;
    // It's a new copy now and then with nothing moved, and then nothing is to be kept: that would bring back a tab another page closed.
    const isElsewhere = (key) => nowOf(key) !== key;
    if ([this.active, this.last, ...[this.open, this.past, this.future].flatMap((all) => all ?? [])].some(isElsewhere))
      this.hasMoved = true;
    this.docs = asNow(this.docs);
    this.early = asNow(this.early);
    this.answers?.move();
    this.comments?.goesAlong();
    goAlong();
    for (const [key, scroll] of this.scrolls ?? []) {
      const to = keyNow(key);
      if (to === key) continue;
      // Another file can take the old path. Closing its tab must never release this doc's scroll, nor may it take the place this one goes on from.
      this.scrolls.set(to, scroll);
      if (this.savedAt.has(key)) this.savedAt.set(to, this.savedAt.get(key));
      this.scrolls.delete(key);
      this.savedAt.delete(key);
    }
    // History entries have Home positions indexed by their stack and place in it.
    for (const stack of [this.open, this.past, this.future])
      for (const [i, key] of stack?.entries() ?? []) stack[i] = nowOf(key);
    if (this.open) this.open = [...new Set(this.open)];
    this.active = nowOf(this.active);
    this.last = nowOf(this.last);
    this.moves = moves;
  }

  // An open doc that moved on disk keeps its tab, its place and its turn in Back.
  followMoved() {
    this.goesAlong();
    followKept();
    this.order.set(this.order.parts);
    if (!this.hasMoved) return;
    this.sync();
    this.save();
    this.hasMoved = false;
  }
  // Docs read and left alone since are closed.
  tidyOpen(cx) {
    this.followMoved();
    if (this.doc()) this.resume(this.doc());
    this.closeStale(cx);
  }

  // Closes the tabs you're through with, never the one on screen or one with words in it that haven't gone. The doc stays
  // in the list, which says when you read it.
  closeStale(cx) {
    this.tidied = Date.now();
    const s = state(),
      finished = (d) => d.key !== this.active && statusOf(d, s) === "read" && this.isDone(d, s);
    for (const key of staleDocs(this.docs, finished)) this.close(key, cx);
  }

  // Whether nothing in it waits for you or is still to go, and you don't keep its tab.
  isDone(doc, s) {
    return !needsYou(doc, s) && !holdsWords(doc) && !isHeldTab(doc.key);
  }
  // Closes the tabs that have nothing left to say (tidy-tabs.js), as another doc has opened. One that's up in another tab of Herdr's stays.
  tidy(cx) {
    const s = state(),
      up = new Set(
        panes()
          .filter((p) => p.mod === MOD && p.pane !== this.me)
          .map((p) => docShown(p.pane)?.path),
      );
    const spent = spentTabs(this.open, this.active, (key) => {
      const doc = this.doc(key);
      return Boolean(doc) && this.isDone(doc, s) && !up.has(doc.path);
    });
    const looked = lookedTimes(); // The one you had last closes last, so it's on top of those closed.
    for (const key of spent.toSorted((a, b) => (looked[a] ?? 0) - (looked[b] ?? 0))) this.close(key, cx);
    if (spent.length < MANY) return;
    sayTogether(spent);
    notify({
      title: `Closed ${spent.length} docs that don’t need you`,
      body: "Press to bring them back",
      action: { name: "tc-docs.bring-back" },
      timeout: 12000, // It's said once, and you may be reading the doc you just opened.
    });
  }
  // Puts tabs back where the row begins, and keeps them, since the next doc you open would close them again.
  reopen(keys) {
    this.sync();
    const back = keys.filter((key) => this.doc(key) && !this.open.includes(key));
    this.open.unshift(...back);
    this.save();
    for (const key of back) sayOpened(key);
    holdTabs(back);
    this.sync();
  }
  // Puts back the tab of a doc you went on from as it was sent, once that didn't go: beside the one you're on, and asking again.
  comesBack(asked) {
    const key = nowOf(asked);
    this.passed.delete(asked);
    this.passed.delete(key);
    this.sync();
    if (!this.doc(key) || this.open.includes(key)) return;
    this.open.splice(Math.max(this.open.indexOf(this.active), 0), 0, key);
    this.save();
    sayOpened(key);
    this.sync();
  }
  // What every press that closes a doc comes to. A pinned one stays until you unpin it, so no slip closes it, but for one whose file is gone.
  // Says so when what you wrote in it hasn't gone, since a tab that closes over it looks as if it took it along.
  closeByHand(asked, cx) {
    const key = nowOf(asked);
    if ((key === TODAY || isKeptTab(key)) && (this.doc(key) || !this.docs)) return;
    this.close(key, cx);
    const doc = this.doc(key),
      says = doc && this.keptIn(doc);
    if (says)
      notify({
        title: says,
        body: `It’s on “${doc.title}”, in Docs`,
        level: "success",
        action: { name: `tc-docs.read=${doc.path}` },
      });
  }
  keptIn(doc) {
    const comments = unsentOn(doc).length + openOn(doc).length,
      { said, went, next } = answersTo(doc),
      // As it was when it went. The sidebar keeps that for itself, so one of its sends is taken to have what's here.
      goes = (key, { pick, note }) => {
        const as = next?.went?.[key] ?? went?.[key] ?? { pick, note };
        return (
          goingSince(doc, key) && (as.pick ?? null) === (pick ?? null) && (as.note ?? "").trim() === (note ?? "").trim()
        );
      },
      answers = Object.entries(said).flatMap(([key, one]) => (isUnsent(one) && !goes(key, one) ? [one] : [])), // Not one on its way as it is.
      asks = needsYou(doc, state()),
      notes = answers.filter((answer) => answer.note?.trim()),
      picks = asks ? answers.length - notes.length : 0;
    if (comments && !notes.length && !picks) return comments > 1 ? "Your comments are kept" : "Your comment is kept";
    if (notes.length && !comments && !picks) return notes.length > 1 ? "Your notes are kept" : "Your note is kept";
    if (picks && !comments && !notes.length) return picks > 1 ? "Your answers are kept" : "Your answer is kept";
    return comments || notes.length || picks ? "What you wrote is kept" : null;
  }

  doc(asked) {
    this.goesAlong();
    const key = asked === undefined ? this.active : nowOf(asked);
    return (key && ((this.docs ?? this.early)?.find((d) => d.key === key) ?? this.visitors.get(key))) || null;
  }

  // Pages in two spaces share one set of open docs, so each change starts from the stored one.
  sync() {
    const was = this.open ?? [];
    this.open = openDocs();
    // A file from outside the docs is only this page's, so it isn't in what's stored. It stays after the tab it was after.
    was.forEach((key, i) => {
      if (this.visitors.has(key) && !this.open.includes(key))
        this.open.splice(this.open.indexOf(was.slice(0, i).findLast((one) => this.open.includes(one))) + 1, 0, key);
    });
    // Another page may have closed the doc this one shows; here it stays until it's closed too.
    // It can have moved too, which that page read first.
    if (
      this.active &&
      !isPage(this.active) &&
      !this.open.includes(this.active) &&
      !this.open.includes(keyNow(this.active))
    )
      this.open.push(this.active);
    this.open = pinnedFirst(this.open);
    for (const key of this.open) if (!this.scrolls.has(key)) this.scrolls.set(key, ScrollHandle.new());
  }

  save() {
    // One that only visits is gone after a reload, and from the other pages.
    localStorage.setItem("open", JSON.stringify(this.open.filter((key) => !this.visitors.has(key))));
    localStorage.setItem("active", this.visitors.has(this.active) ? "" : (this.active ?? ""));
  }

  // Pins a doc or lets it go: its tab in the row, open or not, and its place at the top of the list.
  pin(key, pins) {
    keepTab(key, pins);
    this.pins = new Set(keptTabs());
    this.sync();
    this.save();
  }
  // One pinned in another page's row, or in another tab's list, shows in this one too.
  seePins(cx) {
    const kept = localStorage.getItem("tabs.kept") ?? null;
    if (this.here() === null && kept !== this.keptSeen) cx.notify();
    this.keptSeen = kept;
  }
  // The menu over this page has the docs that closed, also those of a page beside it.
  seeClosed(cx) {
    const closed = localStorage.getItem("tabs.closed") ?? null;
    if (this.closedSeen !== undefined && closed !== this.closedSeen) this.sayBarSoon(cx);
    this.closedSeen = closed;
  }

  // Puts a doc's tab before that of `next`, or last with none.
  placeTab(key, next) {
    if (key === TODAY) return;
    this.sync();
    const all = isKeptTab(key) ? this.withPins(this.open) : this.open,
      others = all.filter((one) => one !== key),
      at = others.indexOf(next);
    if (others.length === all.length) return;
    others.splice(at < 0 ? others.length : at, 0, key);
    this.open = pinnedFirst(others);
    this.save();
  }

  // Whether another page in the tab shows what `key` is on, so it's the one that goes there and this one stays.
  isBeside(key) {
    const page = isPage(key) ? key : "docs";
    if (!this.me || page === this.pageId()) return false;
    const up = pageAt(page, this.at);
    return up !== null && up !== this.me;
  }
  goesBeside(key) {
    if (!this.isBeside(key)) return false;
    const doc = this.doc(key);
    if (doc) openDoc(doc.path);
    else openPage(isPage(key) ? key : "docs");
    return true;
  }
  // What a doc said before is mostly here as it's opened (`readyOld` in store.js). When it only comes now, the page is drawn again with it.
  recall(doc, cx) {
    cx.spawn(async (cx) => {
      const wait = () => cx.sleep(this.motion.scrolling() ? SCROLLED : 1);
      if ((await recallMarks(doc, wait)) && this.doc()?.key === doc.key) cx.notify();
    });
  }
  // Shows a doc, opening it if it isn't, another page, or the list for null. Opening one fades in. A tab or a
  // key is just there, since going between open docs that way happens too often to animate.
  show(asked, cx, moving = false) {
    this.soon = null; // Whatever else comes up after a press wins.
    const key = nowOf(asked); // It can be from before the doc moved, as in the ones below.
    if (!moving && !this.taking && this.goesBeside(key)) return;
    // Gone on before the tick was there, so it's about the page still here. On the way to another doc that one is told in its place, and Home has none.
    if (this.owes && !this.turning) this.comeBack(!isPage(key));
    const doc = this.doc(key),
      to = doc || isPage(key) ? key : null;
    // Pressing Today can accept a new section before the reader's idle timeout.
    if (doc && isToday(doc) && this.todayPage.news(doc).news) this.todayFront.leave();
    if (!moving && this.here() !== to) {
      this.past.push(this.here());
      this.future = [];
      // The list and a question's own page are both null there, so Back is told which it was.
      const nth = this.past.length - 1;
      if (this.asking) this.leftAsk = { places: this.past, nth, id: this.asking };
      else if (this.leftAsk?.nth === nth) this.leftAsk = null;
    }
    if (this.here() !== to) {
      this.keptUnread = false;
      this.answers.lacks = this.comments.lacks = this.lacksAlone = null;
    }
    if (this.asking) {
      this.writing.leave();
      this.asking = null;
      this.keepTour(this.tour, this.tour?.on); // A reload opens what's up now.
    }
    if (to && to !== this.here() && to === this.tour?.on) {
      if (this.isGone()) this.keepTour(this.tour); // Dealt with since you left, and you opened this one yourself.
      else if (!knowsAsks()) this.byHand = to; // It's told soon.
    }
    if (this.active && !isPage(this.active)) lookedAt(this.active);
    if (to !== this.active) this.goOn();
    if (!isPage(to) || (!isPage(this.active) && !this.settling)) {
      this.last = (isPage(to) ? this.active : to) ?? "";
      localStorage.setItem(LAST, this.last);
    }
    if (to !== this.active) {
      this.home.leave(this.motion, cx);
      this.home.headFirst = this.turning && to === HOME;
      if (!this.active) {
        this.rowViews.putOut(true);
        this.rowViews.away(cx);
      }
      if (this.active === ACTIVITY) this.activity.left(cx);
      if (this.active === ANALYTICS) this.analytics.leave(cx);
      if (to === ANALYTICS) this.analytics.tick(cx, true); // At the next second it would stand empty till then.
    }
    if (this.doc()) this.answers.keepNotes(this.doc());
    if (cx) this.endOnPage(cx); // What you were drawing as another doc came up is kept.
    this.comments.leave();
    this.pinCards.leave();
    this.putAway();
    this.wantsReply = null;
    this.answers.dropped = [];
    if (key !== this.active) this.answers.told = null;
    this.sync();
    if (doc) this.recall(doc, cx);
    this.over = this.copies.over = null;
    this.resting.here.clear();
    this.cards.reset();
    this.pictures.leave(cx);
    this.clips.leave();
    this.models.leave();
    if (this.rowMenu.open) this.rowMenu.setOpen(false, cx); // What it was on goes with the page, and Herdr doesn't say the pointer left it.
    this.unrolled = null; // Its list is as it is from the start.
    this.startsOver++;
    this.pieces.of = null; // Another place on it isn't someone scrolling there.
    if (doc && to !== this.active) this.spread.delete(key);
    if (to !== this.active) this.picked = null; // On the one that's up, what's selected stays selected.
    // Before it's opened, or what you read now would no longer be under Unread.
    if (doc && !doc.visits && to !== this.active) {
      const fresh = this.fromOutside || !(this.doc() || this.fromClosed);
      if (fresh || !this.order.has(key)) this.putInOrder(doc, fresh);
    }
    const isBack = doc && to !== this.active && this.todayFront.unlink(doc);
    if (to !== this.active) this.cameIn = Boolean(doc) && inPile(doc); // Whether Next took you here, or could have.
    this.active = to;
    this.jumpedTo = null;
    this.held = null;
    this.glide.stop();
    this.arriving = null;
    if (isBack && this.frontOn(doc)) this.toTop(doc, cx, true); // It was down at the part the link was to.
    this.contents = false;
    this.said.leave();
    this.opening = null;
    this.closeImage();
    const opens = doc && !this.open.includes(key);
    if (!this.goesOn) this.comments.covered = false; // Nor when the whole page went.
    if (doc && this.ownTab !== key) this.ownTab = opens ? key : null;
    if (opens) {
      this.open.push(key);
      if (!this.scrolls.has(key)) this.scrolls.set(key, ScrollHandle.new());
      if (state().seen[key] === doc.hash) forgetMarks(doc);
      localStorage.removeItem(`highlights:${key}`);
      if (!this.comingIn()) this.enter(0);
    }
    if (!doc) this.closeFind(); // The list has a filter of its own.
    this.search.arrived = true;
    this.search.waits = false;
    if (doc) {
      lookedAt(key);
      this.resume(doc, true);
      this.glance = { id: `${key}|${doc.hash}`, spent: 0, atEnd: 0, idle: 0, y: this.scrolls.get(key).offset().y };
      this.answers.ready(doc);
      this.comments.ready(doc);
      for (const id of this.images.keys()) if (id.startsWith(`${key}|`)) this.lookAgain(id);
    }
    this.save();
    if (opens) {
      sayOpened(key);
      if (!this.goesOn) this.tidy(cx);
    }
    // For a press on a page's button the row has it already (`turnBar`), and the rest is the tick's, once the fill has slid over.
    if (this.turning) {
      this.owes = true;
      this.sayBarSoon(cx);
      return;
    }
    if (!this.goesOn) this.sayBar(); // Said once the tab it takes over is gone, or the row would slide it in beside that one.
    // Every mod is drawn each time shared state changes, so a page that comes in does it once it's there, or the press would wait for all of them.
    if (this.comingIn()) this.owes = true;
    else this.comeBack(); // With the press, or the page is drawn twice for it.
  }

  // The same from a link, a row or Back, which comes in from the side it's on: `way` is 1 further on and -1 back.
  turn(way, key, cx, moving = false) {
    const was = this.here(),
      { box } = this.motion;
    this.enter(way);
    this.show(key, cx, moving);
    if (this.here() !== was) return;
    this.motion.box = box; // It went nowhere, or to a page beside this one.
    this.arrivesUntil = 0;
  }
  enter(way) {
    this.motion.arrives(way);
    this.arrivesUntil = Date.now() + ARRIVES;
    holdStill(ARRIVES);
  }
  // While a page comes in, whatever would draw it again or write waits, since it's still in under a quarter of a second.
  comingIn() {
    const left = this.arrivesUntil - Date.now();
    return left > 0 && left <= ARRIVES; // A clock set back meanwhile doesn't make it longer.
  }
  // The page on screen, by a name of its own.
  comes(el) {
    return el.id(`page-${this.here() ?? "list"}`);
  }

  // One of the five pages. For Docs that's the doc it was left on, which only a tab that comes back after a reload wants: a
  // press on Docs goes to its list.
  pageId() {
    return isPage(this.active) ? this.active : "docs";
  }
  // One of your requests, unfolded on Home, with the page at it at once: a slide would pass hundreds of others.
  openAsk(number, cx, asked = null) {
    if (this.here() === HOME) {
      this.closeImage();
      this.rememberHome(this.past);
      this.future = [];
    } else this.showPage(HOME, cx);
    this.home.openAsk(number, cx, {
      asked,
      visible: () => this.onScreen() && this.here() === HOME,
      stop: () => this.glide.stop(),
      goes: (scroll, top, cx) => this.glide.to(scroll, () => ({ item: 0, tops: [top], at: 0 }), cx, { atOnce: true }),
    });
  }
  rememberHome(stack) {
    const { home, homeStops } = this;
    if (!homeStops.has(stack)) homeStops.set(stack, new Map());
    homeStops.get(stack).set(stack.length, {
      y: this.scrollOf(HOME).offset().y,
      scope: onlyProject(),
      open: unfoldedOn(home),
      jumped: home.list.jumped,
      groups: new Map(home.list.hand.it),
      way: { ...home.list.way },
      lent: home.lent,
      first: home.board.strip.first,
    });
    stack.push(HOME);
  }
  restoreHome(place, cx) {
    const { home } = this;
    home.releaseRequest();
    if (place.scope !== onlyProject()) showOnly(place.scope);
    home.lent = place.lent;
    Object.assign(home.list.way, place.way);
    home.list.hand.it = place.groups;
    home.list.hand.shuts.clear();
    home.list.hand.keep();
    home.held.drop();
    unfold(home, place.open);
    home.list.jumped = place.jumped;
    home.board.strip.first = place.first;
    home.board.glide.stop();
    for (const [id, at] of place.open.columns) {
      if (!at) continue;
      const scroll = home.board.scrollOf(id);
      // An anchor from the jump would override the restored position on the next draw.
      home.board.glide.at.delete(scroll);
      staysAt(scroll, ...at);
      if (isOnItsWay(scroll) && home.board.views?.has(`board-column-${id}`)) {
        home.board.redraw(id, cx);
        home.board.column(id).looks?.(cx);
      }
    }
    cx.spawn((cx) =>
      this.glide.to(this.scrollOf(HOME), () => ({ item: 0, tops: [place.y], at: 0 }), cx, { atOnce: true }),
    );
  }
  showPage(id, cx) {
    if (id === this.pageId()) return;
    const said = this.last === null && this.me ? docShown(this.me) : null,
      last = this.last ?? (said ? (said.path && keyOf(said.path)) || "" : localStorage.getItem(LAST));
    this.show(id === "docs" ? last || null : id, cx);
  }

  // A pane too narrow for more than about one doc's tab.
  tight() {
    return this.width < TIGHT;
  }
  short() {
    return this.height > 0 && this.height < SHORT;
  }
  top() {
    return this.short() ? SHORT_TOP : TOP;
  }
  // A list row's padding and the gap after its mark, and where they put the text.
  // The marks start on the edge of the page's title, and all the words beside them on one edge.
  rowEdge() {
    const [pad, gap] = this.tight() ? [6, 8] : [14, 14];
    return { pad, gap, text: pad + 8 + gap };
  }
  // How wide a row's words can be, beside its mark.
  wordsRoom() {
    const { pad, text } = this.rowEdge();
    return this.across().column - (text - pad);
  }
  // A tight row gives the clock's room to the title.
  // Under the list's own "Yesterday" the word would only repeat down every row. A folder there can hold older docs.
  dated(at, under = null) {
    return under === "Yesterday" && daysAgo(at, Date.now()) === 1 ? clock(at) : this.tight() ? day(at) : when(at);
  }
  // The open docs and the pinned ones that were never open, or whose tab is gone, so the row has what leads the list. They count as open only once you open or
  // drag one, or the list would treat them as such too.
  withPins(open) {
    return [...open, ...keptTabs().filter((key) => !open.includes(key) && this.doc(key) && !this.doc(key).visits)];
  }
  // The docs with a tab. After a reload the first draw comes before any other doc is read, which takes seconds on a busy PC, so one
  // that isn't yet goes by the title Herdr kept of it, as { key, title }. Once they're read, one that isn't there is gone.
  tabbed() {
    const kept = this.docs ? [] : (toldKept(DOC_LIST) ?? []);
    return asStored(this.withPins(this.open))
      .filter((key) => key !== TODAY)
      .map((key) => this.doc(key) ?? kept.find((one) => keyOf(one.path) === key))
      .filter(Boolean)
      .map((doc) => (doc.key ? doc : { key: keyOf(doc.path), title: doc.title }));
  }

  // What is on screen: the list too when the open doc was deleted.
  here() {
    return this.doc() || isPage(this.active) ? this.active : null;
  }
  // Where Back or Forward would land, passing over a doc that's gone, and what another page beside this one is on.
  ahead(way) {
    const stack = way === "back" ? this.past : this.future;
    return stack.findLastIndex(
      (key, i) =>
        (key === HOME && this.homeStops.get(stack)?.has(i)) ||
        (key !== this.here() && (key === null || isPage(key) || this.doc(key)) && !this.isBeside(key)),
    );
  }
  go(way, cx, clicked = false) {
    if (way === "back" && this.zoomed) {
      this.backOut(cx);
      return;
    }
    const [from, to] = way === "back" ? [this.past, this.future] : [this.future, this.past],
      at = this.ahead(way);
    if (at < 0 && !(way === "back" && this.doc())) return; // From a doc with nowhere behind it, Back goes to all of them.
    const alone = this.asking,
      { places, nth, id } = this.leftAsk ?? {},
      asks = places === from && nth === at && this.tour?.left[0] === id && this.tour.on === null;
    const [key] = at < 0 ? [null] : from.splice(at);
    const stops = this.homeStops.get(from),
      place = stops?.get(at);
    if (stops) for (const i of stops.keys()) if (i >= at) stops.delete(i);
    if (place && this.here() === HOME) {
      this.rememberHome(to);
      this.restoreHome(place, cx);
      return;
    }
    to.push(this.here());
    if (clicked) this.turn(way === "back" ? -1 : 1, key, cx, true);
    else this.show(key, cx, true);
    if (place) this.restoreHome(place, cx);
    if (alone) this.leftAsk = { places: to, nth: to.length - 1, id: alone };
    if (asks) this.landTour(cx);
  }

  // Notes a doc you go on from while it asks, by closing it too, which its tab goes by (doc-tab.js).
  goOn() {
    const doc = this.doc();
    if (doc && needsYou(doc, state())) this.wentOn = { path: doc.path, asked: askedAt(doc) };
  }

  // What was typed a moment ago in any box, before this page goes. Behind another app Herdr doesn't say that a box lost the keyboard, which
  // would keep it too.
  keepTyped() {
    this.answers.keepsNow(); // Each by its own doc, since the one on screen can't always be read.
    this.comments.keep();
    for (const { own } of [this.home.typing, this.home.notes, this.writing]) own.keep();
  }
  // Back opens a closed doc again.
  close(asked, cx) {
    const key = nowOf(asked);
    // Herdr calls this too, as a view goes, and then what's only told is saved. Not for a doc's own tab, which each turn of the page closes:
    // that wrote it all in the middle of the slide, and every write draws every panel.
    if (typeof key !== "string") {
      keepBoxes(); // Every panel's, since Herdr may end before the others hear of it.
      saveKept(true);
    }
    // The Send bar, the part in the sidebar and a question's picture have no docs open.
    if (this.onlyPicture) {
      this.comments.shut();
      pictureGone(props()?.overlay);
    }
    if (this.sender || this.inSidebar || this.onlyPicture) return;
    this.keepTyped();
    this.sync();
    const at = this.open.indexOf(key),
      next = this.open[at + 1] ?? this.open[at - 1] ?? null;
    if (at >= 0) {
      this.open.splice(at, 1);
      sayClosed(key);
    }
    this.save();
    if (this.active === key) {
      if (this.owes) this.comeBack(true); // What the press before this one left to say is about the page before it.
      this.goOn();
      this.past.push(key);
      this.future = [];
      this.active = null;
      this.fromClosed = true; // The doc beside it isn't one you picked from the list, so the order stays.
      try {
        this.show(next, cx, true);
      } finally {
        this.fromClosed = false;
      }
    }
    this.scrolls.get(key)?.release();
    this.scrolls.delete(key);
    this.noted.delete(key);
    this.savedAt.delete(key);
    if (this.laidOut === key) this.laidOut = null; // Opened again, it's laid out from nothing.
  }

  // What's kept of the docs, as it shows: one whose last answers are on their way asks for nothing any more.
  kept() {
    return this.answers.stateOf(this.docs ?? []);
  }
  // The docs that need you, in the order Next goes through them (pile.js), and where it goes from this one.
  pile() {
    return this.docs ? oneRead(() => pileOf(this.docs, this.sessions, this.kept())) : [];
  }
  // Another doc that needs you, or null.
  nextDoc(doc, pile = this.pile(), asks = inboxAsks()) {
    // One whose answers are all on their way needs nothing more, though it's kept as sent only once they're there.
    const left = pile.filter((one) => one.doc === doc || !this.answers.allGone(one.doc));
    return nextIn(left, doc.key, this.passed, this.open, (one) => this.answers.carried(one, asks));
  }
  // `ask` is a question that no doc has, which opens in the Inbox, after the docs you haven't been to and before one you skipped.
  nextUp(doc, pile = this.pile()) {
    const after = this.touring(doc)?.next;
    if (after) return { ask: after, fresh: true, tour: true }; // It skips the one you're at.
    const asks = inboxAsks(),
      next = this.nextDoc(doc, pile, asks);
    if (next?.fresh) return next;
    const ask = outsideDocs(asks, pile).find(({ id, title }) => this.passed.get(id) !== title);
    return ask ? { ask, fresh: true } : next;
  }
  goUp(doc, next, cx, clicked = false) {
    if (next.tour) this.goTour(cx, { skip: true });
    else if (next.doc) this.goNext(doc, next.doc, cx, clicked);
    else {
      this.passed.set(next.ask.id, next.ask.title);
      openInInbox(next.ask);
      cx.notify();
    }
  }
  // The tab of a doc you're through with goes on to the next one, so answering ten of them leaves one tab. That's one with nothing left to
  // answer, though its picks are still to send, since the Inbox has those too. Back returns to it. One that still asks keeps its tab, and so
  // does one with words in it that haven't gone, and one that wasn't in the pile when you opened it.
  isThrough(doc) {
    return (
      (this.cameIn || inPile(doc)) &&
      (!this.answers.asking(doc) || this.answers.carried(doc)) &&
      !this.answers.failedOn(doc)
    );
  }
  holdsMore(doc) {
    const { said } = answersTo(doc),
      picked = this.answers.asking(doc) && this.answers.carried(doc);
    return holdsWords(
      doc,
      (key) => this.answers.since(doc, key) || (picked && said[key]?.pick && !said[key].note?.trim()),
    );
  }
  goNext(doc, to, cx, clicked = false) {
    const at = this.open.indexOf(doc.key),
      known = this.open.includes(to.key),
      through = this.isThrough(doc);
    this.placeNow();
    if (needsYou(doc, state())) this.passed.set(doc.key, askedAt(doc));
    this.goesOn = true; // The row is tidied once this doc's own tab is settled.
    try {
      if (clicked) this.turn(1, to.key, cx);
      else this.show(to.key, cx);
    } finally {
      this.goesOn = false;
    }
    const first = questionsIn(to).find(({ key }) => !isAnswered(answersTo(to).said[key]));
    if (first) this.arriving = { question: first.key, until: Date.now() + HANDOFF_MS };
    if (through) this.handTab(doc, to, { at, known }, cx);
    if (!known) this.tidy(cx);
    if (!this.turning) this.sayBar();
  }
  // Gives a doc's tab to the one you went on to, at the same place in the row, unless you pinned it or it has words that haven't gone. That's
  // looked at now, since what was in an open box is kept as you leave.
  handTab(doc, to, { at, known }, cx) {
    if (this.holdsMore(doc) || isHeldTab(doc.key)) return;
    this.close(doc.key, cx);
    if (known || at < 0) return;
    this.open.splice(this.open.indexOf(to.key), 1);
    this.open.splice(at, 0, to.key);
    this.save();
  }

  // ---- the doc before and the one after, in the order of the Docs page (in-order.js)

  // Makes the order for a doc that's opened. With one project picked, a doc of another isn't in it: one you came to from a doc leaves the order
  // you were going through, and one opened from the Inbox or Home has its place among the docs of all of them.
  putInOrder(doc = null, fresh = true) {
    if (!this.docs) return;
    const parts = this.partsNow(),
      has = !doc || parts.some(([, keys]) => keys.includes(doc.key));
    if (has || fresh) this.order.make(has ? parts : this.partsNow(true));
  }
  partsNow(all = false) {
    const kept = this.kept(),
      of = (doc) => this.projectOf(doc),
      { needs, updated } = groupDocs(this.docs, kept),
      mine = (docs) => (all ? docs : here(docs, of)),
      asking = mine(needs),
      listed = mine(this.docs).filter((doc) => !isToday(doc)),
      isRecent = (doc) => asksNow(askedAt(doc)),
      pinned = mine(
        keptTabs()
          .map((key) => this.doc(key))
          .filter((doc) => doc && !doc.visits),
      );
    return listParts({
      needs: asking.filter(isRecent),
      pinned,
      older: asking.filter((doc) => !isRecent(doc)),
      working: this.inProgress([...new Set([...listed, ...pinned])]),
      unread: mine(updated),
      rest: listed,
      by: this.view,
    });
  }
  around(doc) {
    return this.order.around(doc.key, (key) => this.docs?.find((one) => one.key === key));
  }
  // Goes there in the same tab, so going through ten docs leaves one. A tab that was there before you came keeps its doc.
  turnTo(way, cx, clicked = false) {
    const doc = this.doc(),
      next = doc && this.around(doc)?.[way < 0 ? "back" : "on"];
    if (!next) return;
    const to = next.doc,
      at = this.open.indexOf(doc.key),
      known = this.open.includes(to.key),
      own = this.ownTab === doc.key && !this.answers.failedOn(doc);
    this.placeNow();
    this.goesOn = true; // The row is tidied once this doc's own tab is settled.
    try {
      if (clicked) this.turn(way, to.key, cx);
      else this.show(to.key, cx);
    } finally {
      this.goesOn = false;
    }
    if (own) this.handTab(doc, to, { at, known }, cx);
    if (!known) this.tidy(cx);
    if (!this.turning) this.sayBar();
    // Over the bar, so the section name moves nothing. Only for a key: the card on an arrow has just said it, and over the new doc it covered words.
    this.said.leave();
    if (next.part && !clicked)
      this.said.say(
        `Section: ${next.part}`,
        { over: () => (this.doc() ? this.barTop(this.doc()) : this.height) },
        false,
        cx,
      );
    this.handle.focus(); // The box you typed in goes with its doc, and the keyboard with it.
  }
  // Makes the docs on both sides ready while you read this one, so a press only has to draw: what changed in them, and their first pictures.
  readyBeside(cx) {
    const doc = this.doc(),
      beside = doc && !this.motion.scrolling() && this.around(doc),
      id = beside && [doc, beside.on?.doc, beside.back?.doc].map((one) => one?.hash).join();
    if (!id || this.readied === id) return;
    this.readied = id;
    cx.spawn(async (cx) => {
      for (const next of [beside.on, beside.back]) {
        if (!next) continue;
        await recallMarks(next.doc, () => cx.sleep(this.motion.scrolling() ? SCROLLED : 1));
        if (this.readied !== id) return;
        const picture = next.doc.blocks.find(({ kind }) => kind === "image"); // It brings the others along.
        if (picture) this.imageOf(picture, next.doc, cx, () => this.doc()?.key !== next.doc.key);
      }
    });
  }
  // The margin a recap of any days keeps at its right, so the way back to the top never covers a word. A sliver has none to give, and there it's
  // only on the keys.
  topRoom(doc) {
    return doc && isRange(doc) && this.width >= LEAST_TOP ? TO_TOP : 0;
  }
  // Where a doc's bar and the arrows beside it are: the bar in the middle of the text's column, and the arrows in the margins, as far from the
  // words on both sides, so they never cover any. In a pane with no margins to speak of there are none, and the keys and `nextRow` go on.
  foot(across, doc) {
    const { left, column, outlined, list } = across,
      end = left + column,
      room = Math.min(left, (outlined && this.isListLow(doc) ? list : this.width) - end) - TURN_EDGE,
      gap = Math.min(TURN_GAP, room - ROW),
      taken = Math.min(TEXT, column);
    return {
      left: left + Math.round((column - taken) / 2),
      column: taken,
      turns: gap < FLOAT_PAD ? null : { back: left - gap - ROW, on: end + gap },
    };
  }
  // Whether the list of sections can come down to where the arrows are, with all of its parts open.
  isListLow(doc) {
    const rows = doc.blocks.filter(({ kind }) => kind === "h2" || kind === "h3").length;
    return this.top() + (rows + 1) * LISTED_TALL > this.height - FLOAT_UP - FLOAT_TALL - LISTED_TALL;
  }
  // The card opens just above the button, toward the text, clear of the bar even when it has two rows.
  turnPreview(t, id, trigger, next, past = 0) {
    return this.cards.card(
      id,
      t,
      trigger,
      () => {
        const { doc } = next,
          project = isMany() ? this.projectOf(doc) : this.findProject(doc),
          first = this.firstPicture(doc),
          held = first < 0 ? null : this.heldImage(doc, first),
          ready = held?.hash === doc.hash && !held.reading && held.path ? held : null,
          picture = this.cards.asOpened(id, doc.key, ready);
        return turnCard(t, id, next, project, forTheme(picture, t));
      },
      { width: Math.min(CARD, this.width - 2 * TURN_EDGE), end: id === "turn-on", past },
    );
  }
  // Level with the buttons in the bar, without a second frame around each arrow.
  turns(t, doc) {
    const { turns } = this.foot(this.across(doc), doc),
      around = turns && this.around(doc);
    if (!around?.[this.overTurn]) this.comments.covered = false; // Herdr doesn't say the pointer left one that went.
    if (!around) return [];
    const bottom = FLOAT_UP + FLOAT_PAD + 1,
      past = this.height - this.barTop(doc) - bottom - ROW;
    const one = (way, next) => {
      if (!next) return null;
      const back = way < 0,
        id = back ? "turn-back" : "turn-on",
        name = back ? "Previous" : "Next";
      const button = iconButton(id, `mods/tc-docs/chevron-${back ? "left" : "right"}.svg`, true, t, (cx) =>
        this.turnTo(way, cx, true),
      )
        .bg(t.popover)
        .accessibility_label(`${name} doc: ${next.doc.title}`);
      return floatBar(t, id + "-bar", [this.turnPreview(t, id, button, next, past)], {
        left: back ? turns.back : turns.on,
        width: ROW,
        shift: this.shift,
        bare: true,
      })
        .bottom(bottom)
        .on_hover((on) => {
          this.overTurn = on ? (back ? "back" : "on") : null;
          this.comments.covered = on;
        });
    };
    return [one(-1, around.back), one(1, around.on)].filter(Boolean);
  }
  // The same destination after the last line, even where there's no margin for an arrow.
  nextRow(t, doc, column) {
    const next = this.around(doc)?.on;
    if (!next) return [];
    return [
      h_flex()
        .w(column)
        .pt(distance.page)
        .child(
          lit(t, "next-doc", h_flex(), more(t))
            .min_w(0)
            .max_w(column + 16)
            .mx(-distance.side)
            .px(distance.side)
            .py(distance.ends)
            .gap(distance.next)
            .items_center()
            .cursor_pointer()
            .text_size(TEXT_PX)
            .on_click((_e, cx) => this.turnTo(1, cx, true))
            .child(
              div()
                .flex_none()
                .text_color(t.dim)
                .child(needsYou(doc, this.kept()) ? "Next in Docs" : "Next"),
            )
            .child(div().min_w(0).truncate().map(textStyle.name).text_color(t.foreground).child(next.doc.title))
            .child(svg("mods/tc-docs/chevron-right.svg").size(ICON_PX).flex_none().text_color(t.dim))
            .map((el) => this.turnPreview(t, "next-doc", el, next)),
        ),
    ];
  }
  // Beside what was just sent, where your hand is by then: the way on, saying where it goes in the room there is. Null with
  // nowhere to go, and `last` once no doc at all is left that needs you.
  wayOn(t, doc, room) {
    const next = this.nextUp(doc),
      to = next?.doc ?? next?.ask,
      kept = this.kept();
    if (!to) return { last: Boolean(this.docs) && !this.docs.some((d) => d.key !== doc.key && needsYou(d, kept)) };
    const px = (words) => Math.ceil(textPx(words, TEXT_PX) * 1.04) + 26 + 6 + ICON_PX,
      whole = `Next: ${next.ask?.number ? `${to.number}. ` : ""}${to.title}`,
      most = Math.min(room, NEXT_MOST),
      label = most < 140 ? "Next" : whole,
      wide = Math.min(px(label), Math.max(most, px("Next")));
    const el = solidButton(
      "next-after",
      h_flex()
        .min_w(0)
        .gap(distance.icon)
        .items_center()
        .child(div().min_w(0).truncate().child(label))
        .child(svg("mods/tc-docs/arrow-right.svg").size(ICON_PX).flex_none()),
      t,
      this.answers.turns((cx, e) => {
        if (isKept(e)) keepTab(doc.key);
        this.goUp(doc, next, cx, true);
      }),
    )
      .max_w(wide)
      .when(wide < px(whole), (e) => e.map(tipOn(t, "next-after", whole)));
    return { el, wide };
  }

  // Where nothing is left to go on to: closes the doc, and goes back to where you came from. Null while it still asks for something. What you
  // haven't sent is kept, and `closeByHand` says so. `quiet` is for a doc that never asked, which has it all along, so the bar stays as it is.
  // A pinned doc stays open, so there it only goes back, and only once you've answered: Back is in the row over the page as you read.
  wayOut(t, doc, quiet = false, afterWords = false) {
    const stays = isToday(doc) || isKeptTab(doc.key);
    if (needsYou(doc, this.kept()) || (stays && quiet)) return null;
    // It can come up right where Send was, so the second press of a double click there isn't one on it.
    const press = this.answers.turns((cx) => this.closeToBack(doc, cx)),
      label = stays ? "Back" : "Close doc",
      px = Math.ceil(textPx(label, TEXT_PX) * 1.04);
    // There for as long as you read, it's as quiet as Comment at the bar's other end, with a line before it.
    return quiet
      ? {
          el: floatRow()
            .child(afterWords ? floatRule(t) : floatRuleToWords(t))
            .child(
              textButton(
                "close-doc",
                label,
                t,
                (cx, e) => isTwice(e) || press(cx, e),
                null,
                true,
                false,
                floatCorner(t),
              ),
            ),
          wide: 9 + FLOAT_GAP + px + 20,
        }
      : { el: solidButton("close-doc", label, t, press), wide: Math.max(72, px + 26) };
  }
  closeToBack(doc, cx) {
    const to = this.past.findLast(
      (key) =>
        key === null ||
        (key !== doc.key && !this.isBeside(key) && (isPage(key) || (this.open.includes(key) && this.doc(key)))),
    );
    this.turn(-1, to ?? null, cx);
    this.closeByHand(doc.key, cx);
  }
  // Where the bar's Send goes on to once nothing in the doc is left to answer: another that needs you, also one you went past, or null on the
  // last. Not from one that never asked, like a doc you comment on as you read it, since you aren't through with that.
  sendsOnTo(doc) {
    return this.cameIn || needsYou(doc, state()) ? this.nextDoc(doc) : null;
  }
  // The same for its tooltip.
  onward(doc) {
    const tour = this.touring(doc);
    if (tour) {
      const next = this.afterSend(doc);
      return next && { title: next.title, under: null };
    }
    const next = this.sendsOnTo(doc),
      closes = (this.cameIn || inPile(doc)) && this.answers.settles(doc) && !isHeldTab(doc.key);
    return (
      next && {
        title: next.doc.title,
        under: closes ? `Closes this one. ${keepKey()} pins it.` : null,
      }
    );
  }
  // The keys of the only answers that may go from a doc, or null for all of them. On the walk one you skipped or set aside keeps its pick
  // and doesn't go along (`staysBehind`). Any other you answered does, whichever the walk is at.
  mayGo(doc) {
    if (!this.touring(doc)) return null;
    const asks = this.walkAsks().filter((ask) => ask.doc === doc.key),
      stays = ({ key }) =>
        staysBehind(this.tour, asks.find((ask) => ask.key === key) ?? { doc: doc.key, key }, this.saysIn(doc, key));
    return questionsIn(doc).flatMap((q) => (this.isSetAside(doc, q) || stays(q) ? [] : [q.key]));
  }
  // While Herdr starts the sidebar hasn't told its questions yet, and what it kept says it.
  isSetAside(doc, { key, id }) {
    const ask = this.walkAsks().find((ask) => ask.doc === doc.key && ask.key === key);
    return ask ? Boolean(ask.aside) : isResting(doc.path, { key, id });
  }
  // An answer in a doc as it is now, to tell later whether it's still the same, or null for none.
  saysIn(doc, key) {
    const { pick, note } = this.answers.seen(doc)[key] ?? {};
    return pick || note?.trim() ? JSON.stringify([pick ?? null, note?.trim() ?? ""]) : null;
  }
  // Whether the one the walk is at has an answer, so a Send goes on from it.
  isAtAnswered(doc) {
    const { ask } = this.touring(doc);
    return !ask || isAnswered(this.answers.seen(doc)[ask.key]);
  }
  // The question the walk is at once what's answered in this doc has gone.
  afterSend(doc) {
    const may = this.mayGo(doc),
      goes = this.answers.waiting(doc).flatMap(({ key }) => (may.includes(key) ? [key] : [])),
      asks = this.asksWithout(doc, goes),
      [id] = walkOn(this.tour, asks).left;
    return asks.find((ask) => ask.id === id) ?? null;
  }
  // The walk's questions with those of a doc that go, or just went, as sent: the sidebar says so a moment later.
  asksWithout(doc, went) {
    return this.walkAsks().map((ask) =>
      doc && ask.doc === doc.key && went.includes(ask.key) ? { ...ask, sent: true } : ask,
    );
  }
  // The same for what goes with a comment on an enlarged picture, where no question is in view, so what's set aside never does. One opened from
  // the Inbox has no walk of its own, only the place a Docs page kept.
  mayGoAlong(doc) {
    const only = this.onlyPicture?.pair
        ? (this.onlyPicture.pair.just ?? [])
        : this.onlyPicture
          ? null
          : this.mayGo(doc),
      asked = questionsIn(doc),
      aside = new Set(asked.flatMap((q) => (this.isSetAside(doc, q) ? [q.key] : [])));
    return aside.size ? (only ?? asked.map(({ key }) => key)).filter((key) => !aside.has(key)) : only;
  }
  // What a press on it does, and its key: sends what's here, and opens the next doc at once. One that doesn't go comes back (`comesBack`).
  // Where it goes is worked out now, since you can have typed, or answered another elsewhere, since it was drawn.
  // Gives false for a press that came too soon to be about what's there now, which its button says. One where an answer changed elsewhere since
  // it was drawn sends nothing and says so too.
  sendOn(doc, cx, keeps = false, field = null) {
    if (!this.answers.meant()) return false;
    this.answers.keepNotes(doc); // What's typed and not kept yet is something to send too.
    const just = this.mayGo(doc),
      open = this.answers.openWith(doc, just, this.touring(doc)?.ask?.key);
    if (open) return this.goToOpen(doc, open, cx);
    if (!this.answers.isAsShown(doc, just)) return this.answers.turnDown(doc, cx);
    cx.spawn((cx) =>
      this.answers.send(doc, cx, {
        just,
        field,
        then: (went) => {
          if (this.active === doc.key && this.touring(doc)) {
            this.answers.turnedAt = Date.now();
            if (keeps) keepTab(doc.key);
            this.goTour(cx, { went });
            this.handle.focus();
            return;
          }
          const next =
            this.active === doc.key && this.answers.allAnswered(doc) ? oneRead(() => this.sendsOnTo(doc)) : null;
          if (!next) return;
          this.answers.turnedAt = Date.now();
          if (keeps) keepTab(doc.key);
          this.goNext(doc, next.doc, cx, true);
          this.handle.focus(); // The box you typed in goes with its doc, and the keyboard with it.
          cx.notify();
        },
      }),
    );
  }

  // ---- the walk through every question that needs you (shared/tour.js)

  // Goes to the first, from the Inbox's button. With nothing left to ask it's the list, which says so.
  startTour(cx) {
    const waits = this.starts;
    this.starts = 0;
    if (waits && (this.doc() || this.pageId() !== "docs")) return; // You went on meanwhile.
    if (!(this.docs && knowsAsks()) && Date.now() < (waits || Infinity)) {
      if (!waits) this.show(null, cx); // The sidebar tells it to a Docs that's on screen.
      this.starts = waits || Date.now() + TOUR_WAITS;
      return;
    }
    Object.assign(this, { walkList: [], heardAsks: null });
    this.keepTour(walkFrom(this.walkAsks()));
    if (this.tour) this.landTour(cx);
    else this.show(null, cx);
  }
  // Kept, so a reload is still at "4 of 13". `on` is the doc it's at, or null on a question's own page.
  keepTour(walk, on = null) {
    this.tour = walk && walkAt(walk).at ? { ...walk, on } : null;
    if (this.tour) localStorage.setItem(TOUR, JSON.stringify({ ...this.tour, asking: Boolean(this.asking) }));
    else localStorage.removeItem(TOUR);
  }
  walkAgain() {
    try {
      const { asking, ...walk } = JSON.parse(localStorage.getItem(TOUR));
      this.tour = walkAt(walk).at ? walk : null;
      this.byHand = this.tour?.on ?? null; // A reload moves no page either.
      if (this.tour && asking && !this.active) this.askAlone(walkAt(walk).at);
    } catch {
      this.tour = null; // None, or one of another version.
    }
  }
  // Where the walk is, as { nth, of, last, ask, next }, or null off it: you can go anywhere else meanwhile, and it's there as you come back.
  touring(doc = this.doc()) {
    if (!this.tour || !(this.asking ? this.asking === this.tour.left[0] : doc && doc.key === this.tour.on)) return null;
    const asks = this.walkAsks(),
      walk = walkNow(this.tour, asks),
      { at, nth, of } = walkAt(walk),
      find = (id) => asks.find((ask) => ask.id === id) ?? null;
    return { nth, of, last: walk.left.length < 2, ask: find(at), next: find(walk.left[1]) };
  }
  // On from the one that's up, which was answered, or is skipped or set aside. `went` has the keys of all that went from its doc.
  goTour(cx, { skip = false, aside = false, went = [] } = {}) {
    const doc = this.doc(),
      asks = this.asksWithout(doc, went),
      [at] = this.tour.left,
      its = doc && asks.find(({ id }) => id === at);
    // Herdr just started and the sidebar hasn't told what else there is. What went is passed once it has (`passGone`), as you're on the walk.
    if (!asks.length && !knowsAsks()) {
      this.byHand = null;
      return;
    }
    if (aside) tell(HOME_ANSWERS, [...(told(HOME_ANSWERS) ?? []), { id: at, aside: true, at: Date.now() }]);
    if (its && !skip && !aside && !isAnswered(this.answers.seen(doc)[its.key])) {
      if (went.length) this.keepTour(walkNow(this.tour, asks), doc.key);
      return; // Only others or a comment went, and it still waits.
    }
    this.keepTour(walkOn(this.tour, asks, { skip, aside, says: its ? this.saysIn(doc, its.key) : null }), doc?.key);
    if (this.tour) this.landTour(cx);
    else if (!doc || skip || aside) this.turn(1, null, cx); // Answered in its doc, the last one stays, and its bar says it went.
    cx.notify();
  }
  // Shows the one the walk is at: in its doc, or on a page of its own.
  landTour(cx) {
    this.closeImage(); // Started from the Inbox with a picture up, it would go on unseen.
    const { at } = walkAt(this.tour),
      ask = this.walkAsks().find(({ id }) => id === at),
      from = this.doc(),
      its = ask?.doc && this.docs?.find(({ key }) => key === ask.doc),
      doc = its && this.asksIn(its, ask) ? its : null;
    if (doc) {
      if (from && from !== doc) this.goNext(from, doc, cx, true);
      else if (!from) this.turn(1, doc.key, cx);
      this.arriving = { question: ask.key, until: Date.now() + HANDOFF_MS };
    } else {
      const through = from && this.isThrough(from) && !this.holdsMore(from) && !isHeldTab(from.key);
      this.turn(1, null, cx);
      if (through) this.close(from.key, cx);
      this.askAlone(at);
    }
    this.cameAt = Date.now();
    this.byHand = this.strays = null;
    this.keepTour(this.tour, doc?.key);
    this.sayAsking();
    cx.notify();
  }
  askAlone(id) {
    this.asking = id;
    this.cameAt = Date.now();
    this.askScroll = ScrollHandle.new();
  }
  // Today and a question on its own page both need the sidebar's current list (tc-side/home.js).
  sayAsking() {
    if (!this.me) return;
    const { [this.me]: said, ...others } = told(ASKING) ?? {},
      wants = this.asking || this.active === TODAY;
    if (wants ? Date.now() - (said ?? 0) < 60_000 : !said) return;
    tell(ASKING, { ...others, ...(wants && { [this.me]: Date.now() }) }, { quiet: true });
  }
  // Every question there is, for the walk. While the sidebar can't tell, they're the last it told. One that goes by another id now is
  // followed in the walk, and a press just then is no answer to it.
  walkAsks() {
    const has = told(TO_SEND);
    if (!knowsAsks() || has === this.heardAsks) return this.walkList;
    const was = this.walkList;
    this.heardAsks = has;
    this.walkList = stillAsked(was, has);
    const walk = this.tour && walkAlong(this.tour, was, this.walkList);
    if (walk !== this.tour) {
      if (this.asking === this.tour.left[0]) this.asking = walk.left[0];
      if (walk.left[0] !== this.tour.left[0]) this.answers.turnedAt = Date.now();
      this.tour = walk;
    }
    return this.walkList;
  }
  // The page has gone on from an answer sent on it, so one that the sidebar didn't take, or that didn't arrive, is said and asked again.
  seeWent(cx) {
    for (const [id, one] of this.wentAlone) {
      if ((told(HOME_ANSWERS) ?? []).some((press) => press.id === id && press.send)) continue; // It hasn't looked yet.
      one.taken ??= Date.now();
      if (Date.now() - one.taken < WENT_LOOKS || !knowsAsks()) continue;
      const asks = this.walkAsks(),
        ask = asks.find((ask) => ask.id === id) ?? asks.find((ask) => isSame(one, ask));
      if (ask?.busy) continue;
      this.wentAlone.delete(id);
      if (!ask || !isOpen(ask)) continue;
      if (this.tour?.done.includes(id)) this.keepTour(walkBack(this.tour, id, ask.id), this.tour.on);
      notify({
        title: `Your answer${one.number ? ` to ${one.number}` : ""} didn’t go`,
        body: "It’s still in the Inbox.",
        level: "error",
      });
      cx.notify();
    }
  }
  // Whether a doc can take the answer. One marked done, or saved without the question, can't while HQ still asks it, so it's asked on a page
  // of its own then. A save is told in a moment, which `strays` allows for.
  asksIn(doc, ask) {
    return this.answers.asking(doc) && questionsIn(doc).some(({ key }) => key === ask.key);
  }
  // Whether the one the walk is at was dealt with anywhere else.
  isGone() {
    const ask = this.walkAsks().find(({ id }) => id === this.tour.left[0]);
    return knowsAsks() && !(ask && isOpen(ask));
  }
  covered() {
    return Boolean(this.zoomed) || pairPage() === this.pairPage;
  }
  // One that has gone while it's up, answered in the Inbox or by its session, gives way to the next.
  passGone(cx) {
    const doc = this.doc();
    if (!this.tour || !(this.asking || doc?.key === this.tour.on) || this.cameAt > Date.now() - TOUR_SETTLES) return;
    if (this.covered() || (doc && this.answers.goes(doc))) return;
    const asks = this.walkAsks();
    if (!this.isGone()) {
      const ask = asks.find(({ id }) => id === this.tour.left[0]);
      if (knowsAsks()) this.byHand = null;
      if (!doc || !ask || this.asksIn(doc, ask)) this.strays = null;
      else if (Date.now() - (this.strays ??= Date.now()) > TOUR_WAITS) this.landTour(cx);
      return;
    }
    if (doc && this.byHand === doc.key) {
      this.byHand = null;
      this.keepTour(this.tour);
      cx.notify();
      return;
    }
    this.answers.turnedAt = Date.now(); // A press meant for that one is no answer to the next.
    this.keepTour(walkPast(this.tour, asks, doc?.key), doc?.key);
    if (this.tour) this.landTour(cx);
    else if (!doc) this.turn(1, null, cx);
    cx.notify();
  }
  // Those of a doc's answers that didn't go are asked again too.
  walkBackTo(doc, keys) {
    for (const { id } of this.walkAsks().filter((ask) => ask.doc === doc.key && keys.includes(ask.key)))
      if (this.tour?.done.includes(id)) this.keepTour(walkBack(this.tour, id), this.tour.on);
  }
  // The question on its own page, as the sidebar tells it, and what's picked for it.
  askedAlone() {
    const its = ({ id }) => id === this.asking,
      needing = homeData(NEEDS),
      now = needing?.items?.find(its),
      was = this.asked;
    // In other words it goes on with its key, and so with what's being typed.
    if (now) {
      const goesOn = was && (was.id === now.id || (was.thread && was.thread === now.thread));
      this.asked = { ...now, key: goesOn ? was.key : now.id, heard: heardOf(needing, now.id) };
    }
    const item = [this.asked].find((one) => one && its(one)) ?? null; // Or as it was, with HQ closed.
    return {
      item,
      answer: item?.answer ? this.writing.answer(item, this.picks.on(item.id, item.answer)) : null,
    };
  }
  pickAsked(letter, cx) {
    const { item, answer } = this.askedAlone();
    if (answer) this.writing.press(item, letter, false, cx);
  }
  // Sends what's picked on a question's own page, and goes on.
  sendAlone(cx) {
    const { item, answer } = this.askedAlone();
    if (!answer || answer.busy || answer.sending) return;
    if (!(answer.picked || answer.note)) return this.lacksHere(item, cx);
    if (!this.writing.sendShown(item, answer, cx)) return;
    const ask = this.walkAsks().find(({ id }) => id === item.id);
    this.wentAlone.set(item.id, { ...ask, number: item.number, taken: null });
    this.goTour(cx);
  }
  // Its page can be longer than the pane, and its field is the last thing on it.
  lacksHere(item, cx) {
    this.lacksAlone = item.key;
    this.askScroll.scroll_to_item(ASK_END);
    cx.notify();
  }
  askPage(t, cx) {
    const tour = this.touring(),
      { item, answer } = this.askedAlone(),
      turns = (press) => this.answers.turns((cx) => press(cx)),
      send = turns((cx) => this.sendAlone(cx));
    this.writing.look(item ? [item] : [], item?.key ?? null, cx, () => item.heard);
    const box = item && this.writing.boxFor(item.key),
      drawn = answer && this.writing.drew(item, answer, Boolean(box));
    const open = item?.there
      ? { label: "Open its session", go: () => toSession(item.address) }
      : item?.path
        ? { label: "Open its doc", go: (cx) => this.show(keyOf(slash(item.path)), cx) }
        : {
            label: "Answer in the Inbox",
            go: () => openInInbox({ id: this.asking }),
          };
    return askPage(
      t,
      item,
      answer,
      tour ?? { nth: 1, of: 1, last: true },
      {
        width: this.width,
        height: this.height,
        top: this.top(),
        scroll: this.askScroll,
        after: Math.max(AFTER, FLOAT_UP + (this.askBarHeight ?? 0) + 2 * OVER_BAR),
        onSize: (size, cx) => {
          const tall = size.height / (settings().zoom ?? 1);
          if (tall === this.askBarHeight) return;
          this.askBarHeight = tall;
          cx.notify();
        },
        box,
      },
      {
        pick: (letter, _send, cx) => this.writing.press(item, letter, false, cx),
        send: (cx) => {
          if (!drawn || item.id !== this.asking || this.writing.shown.get(item.key) !== drawn) return false;
          return send(cx);
        },
        missing: (cx) => {
          if (this.answers.meant()) this.lacksHere(item, cx);
        },
        lacks: this.lacksAlone === item?.key,
        skip: turns((cx) => this.goTour(cx, { skip: true })),
        aside: turns((cx) => this.goTour(cx, { aside: true })),
        open: item && (item.path || !answer) && open, // With a box here, the Inbox has nothing more to offer.
      },
    );
  }

  // Held down, it would go on through docs you haven't looked at. With the box for a comment on the whole doc open there's no Send to see.
  isHeld() {
    const held = Date.now() - (this.keyedAt ?? 0) < HELD_MS;
    this.keyedAt = Date.now();
    return held;
  }
  sendByKey(cx) {
    this.opensNow(cx);
    const held = this.isHeld();
    if (this.asking && !this.zoomed) {
      if (!held) this.answers.turns((cx) => this.sendAlone(cx))(cx);
    } else if (!this.doc() || this.zoomed || this.comments.onAll(this.doc())) cx.propagate();
    else if (!held) this.sendOn(this.doc(), cx);
  }

  // Whether it's at Full width, where the text fills the pane too: the doc asks for it, or the menu says so.
  isWide(doc) {
    const set = localStorage.getItem(`wide:${doc.key}`);
    return set == null ? doc.wide : set === "1";
  }
  // Whether its pictures and tables have the pane by themselves, around text that stays where any doc has it, since it's mostly
  // those. Full width still goes over it. Without the list of its sections, which holds them back, they have all the room they need
  // already. It's settled as the doc opens, so a save while it's open moves nothing.
  spreads(doc) {
    if (!this.spread.has(doc.key))
      this.spread.set(doc.key, !doc.wide && headings(doc.blocks) >= OUTLINE_FROM && forLooking(doc.blocks));
    return this.spread.get(doc.key);
  }
  setWide(doc, wide) {
    this.holdPlace();
    localStorage.setItem(`wide:${doc.key}`, wide ? "1" : "0");
  }

  // Whether what changed is showing: tinted, with the bar that steps through it. It is unless most of the doc
  // changed. The words in the bar over the page's foot are its switch, and it holds until the doc is closed.
  // Once it has shown for what's new since one reading, a save that rewrites the doc doesn't hide it either.
  highlighted(doc) {
    const set = localStorage.getItem(`highlights:${doc.key}`);
    return set === "1" || (set !== "0" && (!marks(doc).rewritten || set === `since ${lastRead(doc)}`));
  }
  keepShown(doc) {
    const id = `highlights:${doc.key}`,
      set = localStorage.getItem(id),
      shown = `since ${lastRead(doc)}`;
    if (set !== "0" && set !== "1" && set !== shown) localStorage.setItem(id, shown);
  }
  setHighlighted(doc, on) {
    localStorage.setItem(`highlights:${doc.key}`, on ? "1" : "0");
  }

  // What was taken out is there only while this shows, so the line being read is held where it is.
  showChanges(doc, on, cx) {
    this.holdPlace();
    this.setHighlighted(doc, on);
    cx.notify();
  }

  // How many changes there are to go to, showing or not.
  changesIn(doc) {
    return this.stopsIn(doc).length;
  }
  placesOf(doc, pieces) {
    return this.changed.stops(
      doc,
      pieces,
      this.laidOut === doc.key && this.measured(doc) ? this.tops(doc) : null,
      (i) => this.inCard(doc, i),
      (i) => seatOf(doc, i),
    );
  }
  stopsIn(doc) {
    const { parts, pieces } = marks(doc);
    return parts ? this.placesOf(doc, pieces) : NOTHING;
  }
  // The changes to step through and what the bar for it says now, or null when there's none to show.
  tintedIn(doc) {
    return this.highlighted(doc) ? marks(doc).pieces : NOTHING;
  }
  // How much of the page's foot the bar over it takes, one row of it at least, whether or not it's there now, so nothing
  // that's kept clear of it moves as it comes. And how tall the view is over that.
  underBar(doc) {
    return FLOAT_UP + Math.max(FLOAT_TALL, this.floated.key === doc.key ? this.floated.tall : 0) + OVER_BAR;
  }
  barTop(doc) {
    return this.height - this.underBar(doc) + OVER_BAR;
  }
  overBar(doc) {
    return this.scrolls.get(doc.key).viewport_size().height - this.underBar(doc);
  }
  changesAt(doc) {
    if (this.tooFlat(doc)) return null;
    return this.changed.look(doc, this.tintedIn(doc), this.viewOf(doc), this.going(doc));
  }
  // The places of the changed pieces on screen, null while nobody's at it, and false once another page is up.
  changesInView(doc) {
    if (this.doc() !== doc) return false;
    const view = this.viewOf(doc);
    if (!view || this.going(doc) || !(this.glance?.idle < IDLE)) return null;
    const { tops, y, tall } = view,
      out = [];
    this.tinted.forEach((piece, i) => {
      if (!piece) return;
      const card = this.inCard(doc, i),
        top = card ? card.top : tops[i + 1],
        bottom = card ? card.top + card.tall : tops[i + 2];
      if (Math.min(bottom, y + tall) - Math.max(top, y) >= Math.min(26, bottom - top)) out.push(i);
    });
    return out;
  }
  // The answers come first in a pane with room for one row.
  tooFlat(doc) {
    return this.height > 0 && this.height < FLAT + (this.answers.shows(doc) ? ROW : 0);
  }
  // What a bar's arrows go by: where the doc's pieces are and what shows over the bar, or null before it's measured.
  viewOf(doc) {
    const scroll = this.scrolls.get(doc.key),
      there = this.laidOut === doc.key && scroll.viewport_size().height > 0 && this.measured(doc);
    return there
      ? {
          tops: this.tops(doc),
          card: (i) => this.inCard(doc, i),
          seat: (i) => seatOf(doc, i),
          hidden: ({ at, end }) => {
            const group = groupAt(doc, at),
              shown = group && this.groups.shown(doc, group);
            return Boolean(group) && (shown < at || shown > end);
          },
          y: scroll.offset().y,
          tall: this.overBar(doc),
        }
      : null;
  }
  going(doc) {
    return this.glide.moving(this.scrolls.get(doc.key)) || Boolean(this.holding());
  }
  // The questions to step through while the doc asks them, answered ones too, so a pick can be looked at again before it goes.
  asksAt(doc) {
    const questions = questionsIn(doc);
    if (!questions.length || !this.answers.asking(doc)) return null;
    const view = this.viewOf(doc),
      starts = startsIn(doc),
      stops = questions.map((q, i) => ({ at: starts[i], lead: starts[i], end: q.options.at(-1).at, head: q.at }));
    return this.askSteps.among(questions, view ? placed(stops, view.tops, view.card) : stops, view, this.going(doc));
  }
  stepAsk(doc, on, cx) {
    const now = this.asksAt(doc);
    if (now) this.askSteps.step(now.stops, on ? now.next : now.back, (stop) => this.goToChange(doc, stop, cx));
  }
  // Send with nothing picked sends nothing: it goes to the question, whose own field then says what it waits for.
  goToOpen(doc, q, cx) {
    this.answers.lacks = this.answers.noteKey(doc, q);
    const i = questionsIn(doc).findIndex(({ key }) => key === q.key),
      now = this.asksAt(doc);
    if (now?.stops[i]) this.askSteps.step(now.stops, i, (stop) => this.goToChange(doc, stop, cx, landingEnd));
    cx.notify();
  }
  // Or to a question, whose heading (`head`) is what the list of sections marks.
  goToChange(doc, stop, cx, lands = landing) {
    const down = lands(stop, this.overBar(doc));
    if (stop.head === undefined) this.seen.light(this.tinted, stop); // So it's plain which one this is. A question's step has a `head`.
    this.jump(doc, stop.head ?? stop.at, cx, this.inCard(doc, stop.at) ? -1 : stop.lead, down); // In the card, it's part of the header.
  }
  stepChange(doc, on, cx) {
    const now = this.changesAt(doc);
    if (now) this.changed.step(now.stops, on ? now.next : now.back, (stop) => this.goToChange(doc, stop, cx));
  }

  // Where things go across the page, for the list or a doc.
  across(doc = null) {
    const width = this.width,
      pad = this.tight() ? 24 : width < 700 ? 36 : 40,
      keep = this.topRoom(doc),
      gap = Math.max(OUTLINE_GAP, keep),
      beside = OUTLINE + gap;
    // On both sides of a doc's text, and of what is wider than that, there's always room for a comment's button and the
    // scrollbar, or the button would be under the bar. In a narrow pane the button is slim enough for the usual margin.
    const edge = doc && !this.tight() ? EDGE : pad,
      right = Math.max(edge, keep),
      widens = width - 2 * edge > TEXT,
      sections = doc && !this.frontOn(doc) ? headings(doc.blocks) >= OUTLINE_FROM : false;
    if (doc && this.isWide(doc)) {
      // The text fills the pane up to the list, and a wide picture or table takes the list's place too, which steps aside.
      const outlined = sections && width >= 1000,
        column = width - (outlined ? pad + beside : right) - edge;
      return {
        left: edge,
        column,
        bleed: width - edge - column,
        reach: 0,
        past: width - 2 * edge - column,
        covers: true,
        clear: column,
        list: edge + column + gap,
        sections,
        outlined,
        widens,
      };
    }
    const full = Math.min(COLUMN, width - edge - right),
      column = doc ? Math.min(TEXT, full) : full;
    const outlined = sections && width >= COLUMN + beside + 2 * pad;
    // Beside its outline a doc starts where the list does. With no outline it's in the middle.
    const left = outlined
      ? Math.min(Math.round((width - full) / 2), width - pad - beside - column)
      : Math.min(Math.round((width - column) / 2), width - right - column);
    // A wide picture or table grows as far on both sides, so it stays centered on the text. The list is at the far side of
    // the pane, so there's room for that before it, and the two never meet. In a very wide pane it stays within reach.
    const past = outlined ? Math.min(OUTLINE_AWAY, width - pad - beside - left - column) : width - edge - left - column;
    const reach = outlined ? Math.min(left - edge, past) : left - edge;
    // In a doc to look at they have the pane from edge to edge, the list's place too, and the text and the list stay as they are.
    const spare = Math.min(left - edge, (SPREAD - column) / 2);
    const looks = doc &&
      this.spreads(doc) && {
        reach: spare,
        past: Math.min(width - edge - left - column, SPREAD - column - spare),
        bleed: width - left - column,
        least: LOOKED_AT,
        covers: true,
        clear: column + past,
      };
    return {
      left,
      column,
      bleed: outlined ? past : past + edge,
      reach,
      past,
      ...looks,
      list: left + column + past + gap,
      sections,
      outlined,
      widens,
    };
  }

  // What the same page had measured before an update. Without it a long doc is drawn from start to end again, 20 ms at a time.
  // `same` is whether that was on what this one is on. Else only its size is of use, and that only until Herdr has said this one's.
  goOnFrom(page, same = true) {
    if (!page?.width) return;
    const { width, height } = page;
    if (!this.width) sizeAs(this, { width, height });
    if (!same || this.heights.size) return;
    const sizes = new Map();
    for (const [key, { as, varies, height, pieces }] of page.sizes) {
      // What it learned and wasn't drawn with is measured again.
      const learnt = page.learnt?.get(key);
      sizes.set(key, { as, varies, height, pieces: new Set([...pieces].filter((i) => !learnt?.has(i))), drawn: [] });
    }
    sizeAs(this, { heights: new Counted(page.heights) });
    lendTo(this, { images: new Counted(page.images), sizes });
    sizeAs(this.activity, { heights: new Counted(page.activity.heights) });
    lendTo(this.activity, { drawnAs: new Map(page.activity.drawnAs) });
    // Herdr goes on from how strong it drew what had the same name, which is this page's box in the last copy. In any other the page would
    // come in from nothing: for 80 ms after each update there was only its bar (2026-12-25).
    lendTo(this.motion, { box: page.motion.box });
    lendTo(this.code.colors, { before: page.code.colors.kept });
    sizeAs(this.code, { letter: page.code.letter });
    // How tall and wide the bar over its foot is.
    if (page.floated.key === this.active) lendTo(this, { floated: { ...page.floated, at: null, eases: null } });
    lendTo(this, { wasIn: page.me ?? page.wasIn }); // For its light, which went out until the page knew its pane again.
  }

  // Unlike an ordinary update, replacing the script engine loses every scroll handle. Only keep numbers and switches
  // for Home. The page, project, request view and group choices already have settings of their own.
  keepHome() {
    if (!this.me || this.active !== HOME || !this.activity.log.ready || !this.onScreen()) return;
    const home = this.home,
      scroll = standsAt(home.scrolls.get(HOME));
    if (!scroll?.[1].height || isOnItsWay(home.scrolls.get(HOME))) return;
    const place = {
      home: [[HOME, scroll]],
      summary: standsAt(home.summaryScroll),
      open: {
        byProject: home.byProject,
        allNeeds: home.allNeeds,
        requests: [...home.list.open].filter(Number.isInteger),
        whole: [...home.list.whole].filter(Number.isInteger),
      },
    };
    const text = JSON.stringify(place);
    if (text === this.savedHome) return;
    const places = this.homePlaces();
    places.delete(this.me);
    places.set(this.me, place);
    localStorage.setItem("home.places", JSON.stringify([...places].slice(-60)));
    this.savedHome = text;
  }
  homePlaces() {
    try {
      const valid = (at) =>
        Array.isArray(at) && at.length === 3 && [at[0]?.y, at[1]?.height, at[2]?.height].every(Number.isFinite);
      return new Map(
        JSON.parse(localStorage.getItem("home.places") ?? "[]").filter(
          ([, place]) =>
            valid(place.home[0][1]) &&
            (!place.summary || valid(place.summary)) &&
            place.open.requests.every(Number.isInteger) &&
            place.open.whole.every(Number.isInteger),
        ),
      );
    } catch {
      return new Map();
    }
  }

  // Where it's scrolled, for the copy an update brings.
  placeLeft() {
    const doc = this.doc(),
      at = doc && standsAt(this.scrolls.get(doc.key)),
      // A search starts over, and how far down it was in one says nothing about the day under it.
      pages = ["list", ANALYTICS, ...(this.activity.before === null ? [ACTIVITY] : [])];
    // Null for a page from before the last copy, whose scrolls Herdr let go of.
    if (!standsAt(this.scrolls.get("list"))) return null;
    return {
      pages: pages.map((key) => [key, standsAt(this.scrolls.get(key))]),
      day: this.activity.dayAt,
      home: [...this.home.scrolls].map(([key, scroll]) => [key, standsAt(scroll)]),
      summary: standsAt(this.home.summaryScroll),
      open: unfoldedOn(this.home),
      doc: at && { key: doc.key, hash: doc.hash, at },
    };
  }
  // Takes the place the page in `pane` had. Until it's sure of its pane it can only take itself for the one page in sight, and as soon as
  // that's another, what it was given goes for that one's, or for the top where that has none.
  takesPlace(pane) {
    const place = lasting("places").get(pane) ?? (this.active === HOME ? this.homePlaces().get(pane) : null);
    if (!place && !this.standsAs) return;
    this.standsAs = place ? pane : null;
    unfold(this.home, place?.open);
    this.puts(this.home.summaryScroll, place?.summary);
    this.activity.dayAt = place?.day ? this.activity.asDay(place.day) : null;
    const doc = this.doc();
    for (const [scrolls, places] of [
      [this.scrolls, new Map(place?.pages)],
      [this.home.scrolls, new Map(place?.home)],
      [this.home.board.scrolls, new Map(place?.open?.columns)],
    ])
      for (const [key, scroll] of scrolls) if (key !== doc?.key) this.puts(scroll, places.get(key));
    // The open doc's holds only while it says the same, which is known once it's read again (resume).
    this.comesFrom = place?.doc ? { ...place.doc } : null;
    if (!doc?.hash) return;
    const scroll = this.scrolls.get(doc.key),
      had = this.put.has(scroll);
    this.goesOnAt(doc);
    if (!had || this.comesFrom?.key === doc.key) return;
    this.puts(scroll, null);
    this.resume(doc, false, true);
  }
  // `at` as standsAt says it, or null for the top.
  puts(scroll, at) {
    const put = this.put.get(scroll);
    if (!at && put === undefined) return;
    const { y } = scroll.offset(); // Asked first, since that's when it finds that it's there.
    if (!isOnItsWay(scroll) && Math.abs(y - (put ?? 0)) >= 1) return; // You've scrolled it since.
    goesFree(scroll);
    const [place, room, all] = at ?? [{ x: 0, y: 0 }, scroll.viewport_size(), scroll.content_size()];
    staysAt(scroll, place, room, all);
    this.put.set(scroll, place.y);
  }
  findsPlace() {
    if (this.me || this.unsure()) return;
    const [here, other] = pagesIn(focused()?.tab),
      pane = this.seems ?? (other ? null : here);
    if (pane && pane !== this.standsAs) this.takesPlace(pane);
  }
  // Whether `doc` says what it did, and then it's where it was. Otherwise its place is found by its words.
  goesOnAt(doc) {
    const { comesFrom: was } = this;
    if (was?.key !== doc.key) return;
    const scroll = this.scrolls.get(doc.key);
    if (was.hash !== doc.hash) {
      goesFree(scroll);
      this.comesFrom = null;
    } else if (was.at) {
      this.puts(scroll, was.at);
      was.at = null;
    }
  }

  // Whether every piece has been drawn once, which is when it's known where each one is.
  measured(doc) {
    return !this.frontOn(doc) && this.standing(doc).whole; // A front page isn't made of the doc's parts, so where those would be says nothing on it.
  }

  // Whether something wide is where the list is now, which steps aside until it's past. Only where they may cover it (`covers`):
  // anywhere else all of it stops before the list.
  passing(doc) {
    const across = this.across(doc),
      scroll = this.scrolls.get(doc.key);
    if (!scroll || !across.outlined || !across.covers) return false;
    // Until the page has been laid out, a picture that isn't read yet and a piece that isn't drawn can turn out to be
    // wide, so the list waits for those beside it. What a save adds later doesn't take away a list that's up.
    const unsure = this.laidOut !== doc.key,
      // Going somewhere, like back to where it was left, it's judged from there.
      held = this.holding(),
      y = this.glide.goal ?? (held?.resuming ? this.heldAt(doc, held).top : scroll.offset().y),
      { tops, heights } = this.standing(doc),
      { height } = scroll.viewport_size();
    // It's taken as tall as its longest section makes it. By how tall it is now, one that opened its sub-headings would
    // grow into the picture and go again at once.
    const over = this.top() + 60,
      tall = Math.min(over + this.listTall(doc, height - over), height);
    if (unsure) {
      // Those with no height yet all start where the next one with one does, also the ones above a place it was left at, which are
      // measured last. So it goes from that place, as Pieces does, or else from the first of them.
      const last = pieceAt(tops, y + 1);
      let at = last;
      while (at > 0 && heights[at - 1] === undefined && tops[at - 1] === tops[last]) at--;
      if (held && held.piece >= at && held.piece <= last) at = held.piece;
      for (; at <= doc.blocks.length && tops[at] < y + tall; at++)
        if (heights[at] === undefined) return this.mayReach(doc, across);
    }
    // Only what's beside the list is looked at: with all of a doc's pictures and tables, one with 165 pictures took longer than a draw has
    // (2026-12-27). One with no height isn't drawn, like a picture between the choices of an answered question. A page rests on
    // whole pixels and a piece may not end on one, so one that ends within a pixel of the top is past.
    for (let at = Math.max(1, pieceAt(tops, y + 1)); at <= doc.blocks.length && tops[at] < y + tall; at++)
      if (
        tops[at + 1] !== tops[at] &&
        (this.reachesList(doc, at - 1, across) || (unsure && this.stillToRead(doc, at - 1)))
      )
        return true;
    return false;
  }
  // Once out of the way it stays so until the page holds still, so going back and forth past a picture doesn't make it blink.
  outlineAway(doc) {
    const { outlined, covers } = this.across(doc);
    return this.passing(doc) || (this.listAway === doc.key && outlined && covers && this.pieces.moving());
  }
  // Whether a doc's piece goes past its text to where the list is. A group of pictures counts as its first.
  reachesList(doc, i, across) {
    if (!WIDENS.has(doc.blocks[i].kind) || seatOf(doc, i) !== i) return false;
    const { wide, out, full } =
      doc.blocks[i].kind === "image" ? this.pictureBox(doc, i, across) : blockBox(this.drawnBlock(doc, i), across);
    return full || wide - out - across.clear > OUTLINE_GAP / 2;
  }
  // Whether its picture, or one of its group's, isn't read yet and has no size.
  stillToRead(doc, i) {
    if (doc.blocks[i].kind !== "image" || seatOf(doc, i) !== i) return false;
    return (groupAt(doc, i)?.all ?? [i]).some((at) => {
      const image = this.images.get(`${doc.key}|${doc.blocks[at].src}`);
      return !image || (image.loading && !image.size);
    });
  }
  // Whether anything in a doc could turn out to reach the list, before what's beside it is drawn. It looks at a few, and past those the
  // list waits, for a draw or two: this comes before a doc's first part is drawn, so it can't take longer for a longer doc.
  mayReach(doc, across) {
    let looked = 0;
    for (const [i, { kind }] of doc.blocks.entries()) {
      if (!WIDENS.has(kind) || seatOf(doc, i) !== i) continue;
      if (looked++ >= LOOKS || this.stillToRead(doc, i) || this.reachesList(doc, i, across)) return true;
    }
    return false;
  }
  // How tall the list's rows are with its longest section open, or `most` where that's less.
  listTall(doc, most) {
    if (most <= 0) return 0;
    const known = this.listTalls.get(doc);
    if (known?.most === most) return known.tall;
    // As sectionLinks draws them: a heading takes as many lines as it wraps to, and a little more is counted for the words
    // that don't fill theirs.
    const high = ({ at, sub, asks, branches }) => {
      const room = OUTLINE - (sub ? 28 : 16) - (asks ? 10 + STANDS : 10) - (branches ? 26 : 0) - 8,
        px = textPx(curlyHeading(doc.blocks[at]), typeSize.ui);
      // Leave room for an answer below the words so a pick never pushes the last row out of reach.
      return 18 * (px > room ? Math.ceil(px / (room - 24)) : 1) + (asks ? 18 : 0) + (sub ? 8 : 12);
    };
    const sum = (some) => {
        let all = 0;
        for (const one of some) if (all < most) all += high(one);
        return all;
      },
      rows = outlineOf(doc.blocks, () => true, { questions: questionsIn(doc), over: doc.top?.at }),
      heads = sum(rows.filter(({ sub }) => !sub));
    let under = 0;
    for (const some of Map.groupBy(
      rows.filter(({ sub }) => sub),
      (one) => one.under,
    ).values())
      if (heads + under < most) under = Math.max(under, sum(some));
    const tall = Math.min(most, heads + under);
    this.listTalls.set(doc, { most, tall });
    return tall;
  }

  // Where each of a doc's pieces starts in its scroll area; piece 0 is the header. It's asked for many times with each
  // step of a scroll, so it's added up again only once a height has changed.
  tops(doc) {
    return this.standing(doc).tops;
  }
  standing(doc) {
    const known = this.placed.get(doc),
      { turn } = this.heights;
    if (known?.turn === turn) return known;
    const heights = [
      this.heights.get(`${doc.key}|0`),
      ...doc.blocks.map((_block, i) => this.heights.get(`${doc.key}|${i + 1}`)),
    ];
    // The first piece with no height yet, or past the last.
    const none = heights.indexOf(undefined),
      now = { turn, heights, tops: topsOf(heights), whole: none < 0, unknown: none < 0 ? Infinity : none };
    this.placed.set(doc, now);
    return now;
  }

  // `from` is where it scrolls to, for a section best read from a little above it, and `down` how far
  // down the view that lands. It stays there while pictures above come in, which make the page longer.
  jump(doc, index, cx, from = index, down = isClose(doc, from) ? MELTS : 0) {
    if (from >= doc.blocks.length) return;
    this.comments.room = null;
    this.arriving = null;
    this.groups.show(doc, index);
    const { kind, text } = doc.blocks[from] ?? {}; // The header, at -1, is always there.
    from = seatOf(doc, from);
    this.changed.at = this.askSteps.at = -1;
    const card = from < 0 ? index : -1; // Asked where it is each time, as the header wraps again at another width.
    const held = {
      hash: doc.hash,
      piece: from + 1,
      card,
      share: 0,
      down,
      moved: down > 0 && isStill(),
      anchor: null,
      jumped: true,
      until: Date.now() + HOLD,
    };
    this.jumpedTo = index;
    this.held = held;
    // A save on the way there can move the section, or take it out, and then it stops where it is.
    const place = () => {
      const now = this.doc(doc.key),
        at =
          from < 0 || now?.hash === doc.hash
            ? from
            : now
              ? seatOf(
                  now,
                  now.blocks.findIndex((b) => b.kind === kind && b.text === text),
                )
              : -1;
      return (
        now && {
          item: ANCHOR,
          tops: this.tops(now),
          at: at < 0 && from >= 0 ? null : at + 1,
          down: down - (this.inCard(now, card)?.top ?? 0),
        }
      );
    };
    if (held.moved) {
      this.glide.stop();
      cx.notify();
      return;
    }
    cx.spawn(async (cx) => {
      await this.glide.to(this.scrolls.get(doc.key), place, cx);
      // A draw that was cut off can leave it short of there.
      if (down && this.held === held) {
        held.moved = true;
        cx.notify();
      }
    });
  }

  // A new width gives wide pictures, dense tables and wrapped text new heights, which would move the
  // text being read. So what's a third of the way down the view, about where the eyes are, is noted
  // first, and the page scrolls to keep it there as the new heights come in. A drag keeps the place
  // it started from, and it ends a second after that or after the doc's last picture is in, or at once with a scroll.
  holdPlace() {
    if (!this.holding()) {
      const place = this.readAt();
      this.held = place && { ...place, moved: false, anchor: null };
      if (!place) return; // A doc at its top stays there.
    }
    // Under an enlarged image the doc isn't drawn, so its heights wait until that closes.
    this.held.until = this.zoomed ? Infinity : Date.now() + HOLD;
  }
  // The piece a third of the way down the view and how far into it that is, or null at the top.
  readAt(doc = this.doc()) {
    const scroll = doc && this.scrolls.get(doc.key);
    if (!doc || scroll.offset().y <= 0) return null;
    const down = scroll.viewport_size().height / 3,
      y = scroll.offset().y + down,
      tops = this.topsSeen(doc);
    const piece = Math.min(
      doc.blocks.length,
      tops.findLastIndex((top) => top <= y),
    );
    return { hash: doc.hash, piece, down, share: (y - tops[piece]) / (tops[piece + 1] - tops[piece] || 1) };
  }
  topsSeen(doc) {
    const laid = this.laid.get(doc.key);
    return laid?.hash === doc.hash ? laid.tops : this.tops(doc);
  }
  // A save can add or take out text above, so before its docs take the old ones' place, where someone is gets found
  // in what was saved and held where it is in the view: the box they're typing in, or what they're reading. At its top
  // with nothing being typed, a doc stays there. It's held until it's drawn, since the page may be out of sight, and
  // one saved while another doc is up keeps its place for the way back.
  holdOver(docs) {
    for (const [key, scroll] of this.scrolls) {
      const was = this.doc(key),
        now = was && docs.find((d) => d.key === key),
        up = was === this.doc();
      if (!now || now.hash === was.hash || !scroll.viewport_size().height) continue;
      if (up && was.blocks[this.jumpedTo]) {
        const at = placeOf(now, anchorOf(was, this.jumpedTo));
        this.jumpedTo = at.changed ? null : at.index;
      } // The heading the outline marks.
      if (up && this.glide.moving(scroll)) continue; // On its way somewhere, it finds that itself.
      if (up && this.pieces.of === key) this.pieces.moves(scroll.offset().y); // Or a scroll no draw has seen yet would count again after this.
      const kept = up ? this.holding() : this.savedAt.get(key),
        // Scrolled while the rest was being measured, nothing is held, and it's still where it was drawn last.
        known = this.measured(was) || this.stood.get(key)?.hash === was.hash,
        place = kept?.hash === was.hash ? kept : known ? (up && this.typedAt(was)) || this.readAt(was) : null;
      const next = place && this.placeAfter(was, now, { ...place, hit: null, share: this.shareOf(was, place) }),
        held = next && { ...next, hash: now.hash, moved: true, anchor: null, until: Infinity, resuming: true };
      if (!up) {
        if (held) this.savedAt.set(key, held);
        else this.savedAt.delete(key);
      } else if (held) this.held = held;
    }
  }
  // Each part a save left as it was keeps its height wherever it is now, so only what changed is measured, and only the pictures drawn
  // from here on are read again. One that was reworded has its old height until it's drawn, and a new one has none.
  // Herdr says how tall a box is only when that's news, so its box goes with it: a new part in the box of one as tall was never measured.
  keepHeights(docs) {
    for (const [key, sized] of this.sizes) {
      const was = this.doc(key),
        now = was && docs.find((d) => d.key === key);
      if (!now) {
        this.names.delete(key); // It can come back another length.
        this.learnt.delete(key);
        this.stood.delete(key);
        this.laid.delete(key);
      }
      if (!now || now === was) continue;
      this.takeLearnt(was);
      const id = (i) => `${key}|${i + 1}`,
        tall = was.blocks.map((_b, i) => this.heights.get(id(i))),
        pieces = new Set(),
        varies = new Map(),
        names = this.names.get(key),
        taken = new Set(),
        // A picture whose file isn't read yet is asked for by its draw.
        waits = (i) =>
          (groupAt(now, i)?.all ?? [i])
            .map((at) => now.blocks[at])
            .some(({ kind, src }) => kind === "image" && !this.images.get(`${key}|${src}`)?.path);
      const parts = sameParts(was, now),
        named = parts.map(({ at }) => {
          const old = at < 0 ? null : (names?.[at + 1] ?? at + 1),
            name = old === null || taken.has(old) ? `new-${++this.boxes}` : old;
          taken.add(name);
          return name;
        });
      this.names.set(key, [0, ...named]);
      parts.forEach(({ at, same }, i) => {
        if (tall[at] === undefined) this.heights.delete(id(i));
        else this.heights.set(id(i), tall[at]);
        if (!same || !sized.pieces.has(at + 1) || waits(i)) return;
        pieces.add(i + 1);
        if (sized.varies.has(at + 1)) varies.set(i + 1, sized.varies.get(at + 1));
      });
      for (let i = now.blocks.length; i < was.blocks.length; i++) this.heights.delete(id(i));
      this.sizes.set(key, {
        as: sized.as.replace(was.hash, now.hash),
        height: sized.height,
        varies,
        pieces,
        drawn: [],
      });
    }
  }
  // What a piece's box is called: by its number, until a save moves it.
  boxOf(doc, i) {
    return `piece-${doc.key}|${this.names.get(doc.key)?.[i] ?? i}`;
  }
  // How far into its piece a held place is, which for a match is where its line is.
  shareOf(doc, { hit, piece, card, share }) {
    return !hit || card >= 0
      ? share
      : (this.place(doc, hit) - this.tops(doc)[piece]) / (this.heights.get(`${doc.key}|${piece}`) || 1);
  }
  // The box being typed in and how far down the view it is, while it's in view. `card` is its line in the top card. One on
  // the whole doc is in the bar, and holds nothing.
  typedAt(doc) {
    const scroll = this.scrolls.get(doc.key),
      y = scroll.offset().y,
      written = this.comments.onAll(doc) ? -1 : (this.comments.typingAt(doc) ?? -1),
      comment = Math.max(-1, seatOf(doc, written)),
      at = Math.max(this.answers.typingAt(doc), comment);
    if (at < 0) return null;
    const line = this.inCard(doc, at),
      tops = this.topsSeen(doc),
      top = line?.top ?? tops[at + 1],
      bottom = line ? line.top + line.tall : (tops[at + 2] ?? top + (this.heights.get(`${doc.key}|whole`) ?? 0));
    return bottom > y && top < y + scroll.viewport_size().height
      ? { piece: line ? 0 : at + 1, card: line ? at : -1, share: 0, down: top - y, box: comment >= 0 && written }
      : null;
  }
  // A reply makes the page longer where its thread is, and what you're typing or reading stays where it is in the view. The box you type in is
  // held by its end where the reply went in over it (`foot`).
  holdForReply(doc) {
    const { came } = this.comments,
      scroll = this.scrolls.get(doc.key),
      y = scroll.offset().y;
    if (!came.size || this.holding() || this.glide.moving(scroll) || !this.measured(doc)) return;
    const written = this.comments.onAll(doc) ? null : this.comments.typingAt(doc),
      noted = this.answers.typingAt(doc),
      at = written ?? (noted < 0 ? null : noted),
      tops = this.tops(doc);
    const line = at === null ? null : this.inCard(doc, at),
      foot = written !== null && this.comments.isPushed(doc),
      piece =
        at === null
          ? this.readAt(doc)?.piece
          : at === WHOLE
            ? doc.blocks.length + 1
            : line || at === VERDICT
              ? 0
              : seatOf(doc, at) + 1;
    if (piece === undefined) return;
    const down = tops[piece] + (line?.top ?? 0) + (foot ? (line?.tall ?? this.tall(doc, piece)) : 0) - y;
    this.held = {
      hash: doc.hash,
      piece,
      card: line ? at : -1,
      foot,
      share: 0,
      down,
      moved: false,
      anchor: null,
      until: Date.now() + HOLD,
    };
  }
  // How tall a piece is, or all that's after the last one.
  tall(doc, piece) {
    return this.heights.get(`${doc.key}|${piece > doc.blocks.length ? "whole" : piece}`) ?? 0;
  }
  // A reply is seen once it was in view for two looks in a row, all of it over the bar.
  seeReplies(doc, cx) {
    if (this.covered()) {
      this.sawNew = null;
      return;
    }
    if (this.wantsReply === doc.key && this.measured(doc)) this.toReply(doc, cx);
    const up = !this.looking() || !this.measured(doc) ? [] : this.newOn(doc).filter((one) => one.isUp),
      seen = up.filter(({ index }) => this.sawNew?.has(index));
    this.sawNew = new Set(up.map(({ index }) => index));
    if (seen.length) this.comments.sawReplies(seen);
    if (seen.length || this.toldNew !== this.newAway(doc)) cx.notify(); // The bar was drawn before this was measured.
  }
  // How many you haven't seen that aren't in view, which is what the bar tells: one that's in view says it by itself.
  newAway(doc) {
    if (this.frontOn(doc)) return this.comments.newAt().reduce((sum, one) => sum + one.count, 0); // It has no place for them.
    if (!this.comments.newAt().length || !this.measured(doc)) return 0;
    return this.newOn(doc).reduce((sum, one) => sum + (one.isUp ? 0 : one.count), 0);
  }
  // The parts with a reply you haven't seen, each with where its end is from the view's top.
  newOn(doc) {
    const y = this.scrolls.get(doc.key).offset().y,
      tops = this.tops(doc);
    return this.comments.newAt().map((one) => {
      const line = this.inCard(doc, one.index),
        piece =
          one.index === WHOLE ? doc.blocks.length + 1 : line || one.index === VERDICT ? 0 : seatOf(doc, one.index) + 1,
        end = line ? line.top + line.tall : tops[piece] + this.tall(doc, piece);
      return { ...one, piece, end, isUp: end > y && end <= y + this.overBar(doc) + 2 };
    });
  }
  // Goes to the next one, so all of its part is over the bar, or its end where it's taller than the view.
  toReply(doc, cx) {
    // A front page has its parts first, and it goes there once they're measured.
    if (this.frontOn(doc)) {
      this.comments.asParts = true;
      this.wantsReply = doc.key;
      return cx.notify();
    }
    this.wantsReply = null;
    const y = this.scrolls.get(doc.key).offset().y,
      all = this.newOn(doc),
      next = all.find((one) => !one.isUp && one.end > y) ?? all.find((one) => !one.isUp) ?? all[0];
    if (!next) return;
    if (next.index >= 0) this.groups.show(doc, next.index);
    this.comments.room = null;
    this.jumpedTo = null;
    this.held = null;
    const place = () => {
      const now = this.doc(doc.key);
      if (now?.hash !== doc.hash) return null;
      const one = this.newOn(now).find(({ index }) => index === next.index) ?? next;
      return { item: ANCHOR, tops: this.tops(now), at: 0, down: -(one.end - this.overBar(now)) };
    };
    cx.spawn((cx) => this.glide.to(this.scrolls.get(doc.key), place, cx));
  }
  // The same as the page is reloaded, or where someone is in the doc.
  stands() {
    const doc = this.doc(),
      place = doc && this.measured(doc) ? this.typedAt(doc) || this.readAt(doc) : null;
    return place && { ...place, hash: doc.hash, moved: false, anchor: null, until: Infinity, resuming: true };
  }
  // `place` in what was saved, or null when there's no such place. A comment's box goes where its part went, and
  // anything else is held by the nearest part that still says the same, which keeps still what was reworded beside it.
  placeAfter(was, now, place) {
    const find = (i) => placeOf(now, anchorOf(was, i));
    if (place.card >= 0) {
      const { index } = find(place.card);
      return this.inCard(now, index) ? { ...place, card: index } : null;
    }
    if (!place.piece) return null; // The header is always first.
    const at = place.piece - 1,
      group = groupAt(was, at),
      own = group ? this.groups.shown(was, group) : at,
      seat = (i) => seatOf(now, find(i).index) + 1; // Of what's written on, or read, which in a group is any of its pictures.
    if (Number.isInteger(place.box)) {
      if (at === was.blocks.length) return { ...place, piece: now.blocks.length + 1 };
      // Where the box itself goes, since that comes back with a part that was taken out and put in again.
      const box = this.comments.typingAt(now) ?? find(place.box).index;
      return { ...place, piece: seatOf(now, box) + 1, box };
    }
    // A divider or a fence says nothing about where it is.
    const same = (i) => /[\p{L}\p{N}]/u.test(was.blocks[i]?.text ?? "") && !find(i).changed;
    // Above it first, up to its heading: text is mostly added under what someone reads, and a part below would go with it.
    const all = was.blocks.map((_b, i) => i),
      top = Math.max(
        0,
        was.blocks.findLastIndex((b, i) => i <= at && /^h\d$/.test(b.kind)),
      );
    const beside = [own, ...(group?.all ?? [])],
      near = [...beside, ...all.slice(top, at).reverse(), ...all.slice(at + 1), ...all.slice(0, top).reverse()].find(
        same,
      );
    if (near === undefined) return null;
    if (beside.includes(near)) return { ...place, piece: seat(near) };
    const tops = this.tops(was),
      tall = this.scrolls.get(was.key).viewport_size().height,
      share = place.share * (this.heights.get(`${was.key}|${place.piece}`) ?? 0);
    return {
      ...place,
      piece: seat(near),
      share: 0,
      down: (place.down ?? tall / 3) - (tops[place.piece] + share - tops[seatOf(was, near) + 1]),
    };
  }
  // Herdr may have let go of it while the page was away. Leave other drawing errors visible.
  hasScroll(doc) {
    const scroll = this.scrolls.get(doc.key);
    if (!scroll) return false;
    try {
      scroll.offset();
      return true;
    } catch (error) {
      if (!String(error).includes("scroll handle has been released")) throw error;
      return false;
    }
  }
  // Start at the top, including when a jump was in flight.
  resetScroll(doc, fresh) {
    this.put.delete(this.scrolls.get(doc.key));
    this.scrolls.set(doc.key, fresh);
    this.glide.stop();
    this.jumpedTo = this.held = this.comesFrom = null;
    this.savedAt.delete(doc.key);
    this.noted.delete(doc.key);
  }
  // Every page shares one place for each doc, so a page only takes it as it opens the doc: one it hasn't
  // drawn yet, or one it has at its top that was read further in another tab. `opening` is a click on it,
  // not a reload, which would move the page under someone reading. `again` is for one that was in another page's place.
  resume(doc, opening = false, again = false) {
    if (!this.hasScroll(doc)) return this.resetScroll(doc, ScrollHandle.new());
    const scroll = this.scrolls.get(doc.key);
    this.goesOnAt(doc);
    const drawn = scroll.viewport_size().height > 0;
    const saved = this.savedAt.get(doc.key);
    if (opening) this.savedAt.delete(doc.key);
    if (opening && saved?.hash === doc.hash) {
      this.held = saved;
      return;
    }
    if ((this.holding() && !this.held.resuming) || (drawn && !again && !(opening && scroll.offset().y <= 0))) return;
    const place = placeIn(doc);
    this.held = place && {
      ...place,
      down: null,
      moved: drawn && this.measured(doc),
      anchor: null,
      until: Infinity,
      resuming: true,
    };
  }
  // Alone in its tab it has its own row over it, and beside something Herdr's header has that.
  withRow(page, cx) {
    if (checking() || onHalf(this.at ?? focused()?.tab)) return page;
    const key = this.me ? rowKey(this.me) : JSON.stringify([aloneShown()]);
    if (key !== this.rowKey) {
      this.rowKey = key;
      cx.timer.after(0, (cx) => cx.notify(this.topRow));
    }
    return v_flex()
      .size_full()
      .child(div().h(HEAD_TALL).w_full().flex_none().child(this.topRow))
      .child(div().flex_1().min_h(0).w_full().child(page));
  }
  // Which pane it's in, by the strip over it (shared/pages.js): it asks in its first draw and hears it in the next. Alone in its tab
  // it's in that one, once the same tab was shown at both: it can be drawn a moment before its own is, and then it asks again.
  lookUp(cx) {
    if (this.me) this.at = tabOf(this.me) ?? this.at; // It can have been moved (shared/beside.js).
    if (this.me || this.onlyPicture || checking()) return;
    const asked = whoAsked(),
      tab = focused()?.tab,
      heard = this.sawAsked !== undefined && asked !== this.sawAsked,
      pane = heard ? (stripOver() ?? (tab === this.askedIn ? aloneShown() : null)) : null;
    this.sawAsked = asked;
    const moved = tab !== this.askedIn;
    this.askedIn = tab;
    // A new tab can become visible between init and the first sized draw. Its strip may answer later still.
    if (!this.told && !this.past.length && !this.seems) {
      const alone = aloneShown();
      const page = pane && pane !== alone ? (keptPage(pane) ?? noteOn(pane)?.page) : alone && pageIn(alone);
      if (isPage(page)) this.active = page;
    }
    if (pane) {
      this.seems = pane;
      const was = this.showed(pane),
        its = this.before?.findLast((page) => page.me === pane),
        on = this.active,
        // The list, which is "", and a doc that's open, but only from the page before it: any other opens it, for its place and its comment.
        goesOn = its && (its.active ?? "") === was && (was === "" || (this.docs && this.open.includes(was)));
      if ((isPage(was) || goesOn) && !this.told && !this.past.length) this.active = was || null;
      if (its) trying(() => this.goOnFrom(its, its.active === this.active));
      this.before = null;
      cx.timer.after(0, (cx) => {
        if (!this.me && this.active !== on) this.comments.leave(); // While its tab was hidden it took up the other doc's.
        this.foundPane(pane, cx);
      });
    } else if (!this.askedWho || (heard && moved && this.askedWho < 3)) {
      this.askedWho++;
      cx.timer.after(0, askWho);
    }
  }
  foundPane(pane, cx) {
    if (this.me) return;
    this.isIn(pane);
    keepNote(pane);
    this.takeHandoff(cx);
    const was = this.showed();
    // Before the list is here, what it had shows at once.
    if (!this.docs && !this.told && !this.past.length && was !== null && was !== (this.active ?? "")) {
      this.active = isPage(was) || this.open.includes(was) ? was : null;
      cx.spawn((cx) => this.readEarly(cx));
    }
    this.findOwnPane(cx);
    this.sayBarSoon(cx); // Its row waited for this.
    cx.notify();
  }
  // Whether another page beside it could be the one that showed what this one is on, so neither shows it yet.
  unsure() {
    if (this.me || this.askedWho >= 3 || pagesIn(focused()?.tab).length < 2) return false;
    return !this.seems || (this.showed(this.seems) ?? "") !== (this.active ?? "");
  }
  // With no strip of ours over it, a page that's alone in its tab still finds its pane, since Herdr only draws those on screen: it's
  // in the shown tab once it was drawn before each of two ticks that found the same one shown. One draw isn't enough: a page is
  // drawn a moment before its tab counts as shown, or on the way past it. With another there it asks again.
  findOwnPane(cx) {
    const tab = focused()?.tab;
    if (!this.me) {
      const all = pagesIn(tab),
        came = tab !== this.seenIn;
      this.drawnIn = all.length && !came && this.drew ? this.drawnIn + 1 : 0;
      if (this.drawnIn >= 2 && all.length === 1) {
        this.foundPane(all[0], cx);
        return;
      }
      if (this.drawnIn >= 2 && this.askedWho < 3) {
        this.askedWho++;
        askWho();
      }
      // Nothing else may draw it again, and asked for more often a page out of sight would never stop.
      if (all.length && (came || this.drawnIn === 1)) cx.notify();
    }
    this.seenIn = tab;
    this.drew = false;
    if (!this.me) return;
    // Its pane it learns without the list, so a press still works where the docs can't be read.
    if (this.docs && !this.settled && tab === this.at) {
      this.settled = true;
      this.settleIn(!onHalf(tab), cx);
    }
    if (focused()?.pane === this.me) sayUsed(this.me);
    // Herdr draws every panel for a tab's new name, right after the press that turned the page. Nobody sees it, since the row of tabs goes by
    // the page itself, so it waits until you stay there.
    const page = this.pageId();
    if (page !== this.stayedOn) [this.stayedOn, this.stays] = [page, this.stayedOn ? 0 : STAYS];
    if (this.docs && ++this.stays > STAYS) nameTab(this.me, page);
  }
  isIn(pane) {
    const first = !this.me;
    this.me = pane;
    this.at = tabOf(pane);
    if (!first) return;
    this.before = null;
    if (this.standsAs !== pane) this.takesPlace(pane);
    lasting("places").delete(pane); // It's this page's own from here on.
  }
  // What it showed last: a page, a doc's key, or "" for the list. Null when it never said.
  showed(pane = this.me) {
    const page = pane && keptPage(pane);
    if (page !== "docs") return page || null;
    const said = docShown(pane);
    return said ? (said.path ? keyOf(said.path) : "") : null;
  }
  // Nobody said what to show here: after a reload it's what this pane had, and in a tab the command palette made, the page
  // that names it, Docs on its list. Nothing takes someone away from one they went to meanwhile.
  settleIn(alone, cx) {
    const kept = keptPage(this.me),
      had = kept === "docs" ? this.showed() : null, // Its own doc, since each Docs is on one.
      made = alone && !noteOn(this.me)?.page ? madeFor(this.at) : null;
    if (this.told || this.past.length) return;
    if (kept || made) {
      this.settling = this.taking = true;
      if (had !== null && (!had || this.open.includes(had))) {
        if ((had || null) !== this.here()) this.show(had || null, cx);
      } else if (kept || made !== "docs") this.showPage(kept ?? made, cx);
      else this.show(null, cx);
      this.settling = this.taking = false;
      cx.notify();
    } // The doc it leaves was another tab's.
    if (!kept && made) giveWay(made);
  }
  // Only a doc seen going shows its check and folds away.
  forgetNeeds() {
    for (const name of ["needs", "older", "section", "pinned", "pinned-part"]) this.motion.forget(name);
    this.pinsDrawn = null;
    this.pinsHere.clear();
  }
  onScreen() {
    return Boolean(this.at) && window()?.visible !== false && focused()?.tab === this.at;
  }
  // The tab goes by the doc in it, or by one that began to ask while the tab was behind another (doc-tab.js), and then that's
  // what's here once the tab is opened again. What you were reading is a press on Back away.
  // `quiet` is for a page you're already going on from.
  comeBack(quiet = false) {
    this.owes = false;
    if (!this.settled || !this.docs) return;
    // On another page the tab has been opened since, so the doc you go to from there is the one you asked for.
    if (this.pageId() !== "docs") {
      const said = docShown(this.me);
      if (said?.away) sayDoc(this.me, { ...said, away: false });
      return;
    }
    const tab = spaces()
        .flatMap((space) => space.tabs)
        .find((one) => one.id === this.at),
      want = request();
    if (!tab || want?.at > this.taken) return;
    // One asked for while its tab was behind is about to be in front.
    if (!tab.active && want && this.isMine(want) && Date.now() - want.at < SOON) return;
    const turns = tab.active && docShown(this.me)?.away ? docIn(this.me, tab, !onHalf(this.at)).turns : null;
    if (turns) turnTo(this.me, turns);
    else this.sayDoc(!tab.active, quiet);
  }
  sayDoc(away, quiet = false) {
    const doc = this.doc(),
      gone = this.wentOn;
    this.wentOn = null;
    sayDoc(
      this.me,
      { path: doc?.path ?? null, title: doc?.title ?? null, away, left: leftIn(this.me, gone) },
      { quiet },
    );
  }
  // One still asked for something has yet to turn to it.
  sayShown() {
    if (this.settled && this.onScreen() && !((request()?.at ?? 0) > this.taken)) {
      sayPage(this.me, this.pageId());
    }
  }

  // Kept whenever the scrolling rests, since a window can close without a word, and only when it was this
  // page that scrolled: one out of sight or going to its place says nothing about where someone is.
  // One at the top or the end has been left or finished.
  notePlace() {
    const doc = this.doc(),
      scroll = doc && this.scrolls.get(doc.key),
      tall = scroll?.viewport_size().height;
    if (!tall || this.covered() || !this.measured(doc)) return;
    if (this.held?.resuming && this.drawn && this.holding())
      Object.assign(this.held, { resuming: false, until: Date.now() + HOLD });
    const y = scroll.offset().y,
      at = `${doc.key}|${y}`,
      rests = at === this.stoodAt,
      was = this.noted.get(doc.key) ?? 0;
    this.stoodAt = at;
    const held = this.holding();
    // Waiting on a slow picture nothing else moves the page, so it was dragged by its scrollbar, which lets go.
    if (held && Date.now() >= held.until && !held.moved && held.rested !== undefined && held.rested !== y) {
      this.held = null;
      this.jumpedTo = null;
    }
    // Where a jump went is where someone is, so that is kept once it ends.
    else if (held) {
      held.rested = y;
      if (!held.jumped) this.noted.set(doc.key, y);
      return;
    }
    if (rests && y !== was) this.keepAt(doc, scroll);
  }
  keepAt(doc, scroll) {
    const { y } = scroll.offset();
    this.noted.set(doc.key, y);
    const isEnd = y + scroll.viewport_size().height >= scroll.content_size().height - NEAR_END;
    keepPlace(doc, isEnd ? null : this.readAt());
  }
  // Before you go on from a doc whose tab goes with you, since the scrolling may not have rested yet.
  placeNow() {
    const doc = this.doc(),
      scroll = doc && this.scrolls.get(doc.key);
    if (!scroll?.viewport_size().height || this.covered() || !this.measured(doc) || this.holding()) return;
    if (scroll.offset().y !== (this.noted.get(doc.key) ?? 0)) this.keepAt(doc, scroll);
  }
  // An element with a time in it, which resting on says in full. Drawing it again as the pointer comes
  // keeps how long ago it was right. In a list `within` is its row's id, and the tooltip is drawn only with the pointer on that row: those of
  // every row took a third of each draw, so of each letter you type to find a doc.
  timed(t, el, id, at, within) {
    return el
      .id(id)
      .on_hover((over, cx) => {
        if (over) cx.notify();
      })
      .map(tipOn(t, id, momentTip(at), { within }));
  }
  // How long a doc is, or how much of it is left once it's begun.
  lasts(doc) {
    const left = minutesLeft(doc);
    return left ? `${left} min left` : `${doc.minutes} min read`;
  }

  // How it lies in a split, by its size. With one pane over all of them it's as it was.
  shape() {
    if (!isZoomed(this.at)) this.lying = lies(this.me, this.width, this.height);
    return this.lying ?? "beside";
  }
  // Follows a drag of a pane, once two ticks found the page in the same place: its order comes with the drop, and its new size a draw later.
  // Picks where pages open too, but only for a drag seen between the same two panes, never for one of three that closed.
  seePlace() {
    if (!this.settled || !this.onScreen() || isZoomed(this.at)) return;
    const own = panes().filter((p) => p.tab === this.at),
      among = own
        .map((p) => p.pane)
        .toSorted()
        .join(),
      place = own.length === 2 ? placeAt(this.me) : null,
      { among: before = null, place: last, sure = null } = this.sideSeen ?? {};
    const rests = place && among === before && place === last;
    if (rests && place !== sure) notePlaceOf(this.me, sure !== null);
    this.sideSeen = { among, place, sure: rests ? place : among === before ? sure : null };
  }
  move(place) {
    // Closing this page would stop its script before it hears that they went, so they'd be sent again,
    // or before it marks the doc done.
    if (this.answers.busy) {
      notify({ title: "Docs is still sending", body: "Move it once that's done.", level: "info" });
      return;
    }
    if (waitsForHerdr(this.me, () => this.move(place))) return;
    this.keepTyped();
    const doc = this.doc(),
      here = this.here(),
      scroll = this.scrollOf(here),
      y = scroll?.offset().y ?? 0,
      { past, future } = this,
      by = panes().find((p) => p.pane === focused()?.pane && p.tab === this.at && p.pane !== this.me);
    const shows =
      here === ACTIVITY
        ? { activity: this.activity.place() }
        : isPage(here)
          ? { page: here }
          : { path: doc?.path ?? null, place: this.readAt() };
    movePage(
      this.me,
      place,
      { ...shows, past, future, ...(!doc && y > 0 && { down: { y, of: scroll.content_size().height } }) },
      this.shape(),
      by, // A right click on its button puts it by the pane you're in.
    );
    this.taken = request()?.at ?? this.taken; // For the page that takes over, and this one can run once more before it closes.
  }
  // From the menu, which also makes it where a page opens from then on. Kept first, since moving ends this script.
  moveTo(place) {
    if (!this.answers.busy) setUsual(place);
    this.move(place);
  }
  // Sans, or one of the serifs, which is also what Serif means from then on.
  pickFont(value) {
    if (value === "allo") return setReadingFont({ font: "allo" });
    if (SERIFS.some((one) => one.value === value)) return setReadingFont({ font: "libron", serif: value });
    return false;
  }

  // A saved doc may have other pieces, so the place is for one version of it.
  holding() {
    const doc = this.doc();
    return this.held && this.held.hash === doc?.hash && (Date.now() < this.held.until || this.loading(doc))
      ? this.held
      : null;
  }
  // The person scrolls, so nothing is held any more, and what's still to be measured above moves the page along with it
  // (inTime). Only one still on its way gets there first, since what's on screen isn't where they are yet: at the top
  // with more to come above, or nearer to where it was than to where it was sent.
  letGo(by = 0) {
    const held = this.holding(),
      doc = this.doc(),
      to = this.laid.has(doc?.key) ? undefined : held?.anchor?.top; // A draw that was cut off never got to send it there.
    if (held?.resuming && to === undefined) {
      // What it's held for isn't on screen yet, so it still gets there, on by as much as they scrolled meanwhile.
      held.down = (held.down ?? this.thirdOf(doc)) - by;
      return;
    }
    if (to === 0 && this.standing(doc).unknown < held.piece) return;
    const y = this.scrolls.get(doc?.key)?.offset().y;
    if (to !== undefined && Math.abs(y - to) > Math.abs(y - held.from)) return;
    this.jumpedTo = null;
    this.held = null;
  }
  loading(doc) {
    return [...this.images].some(([id, image]) => image.loading && id.startsWith(`${doc.key}|`));
  }

  // The empty child to scroll to, if any: where the held place is now.
  // A draw of a doc, and then the scroll it wants. Asked for in a draw that's cut off, Herdr did that in the page it still showed, which went to
  // its top.
  whole(draw) {
    this.sends = null;
    const el = draw();
    this.sends?.();
    this.sends = null;
    return el;
  }
  anchors(doc) {
    const scroll = this.scrolls.get(doc.key),
      gliding = this.glide.anchor(scroll);
    if (gliding && this.glide.moving(scroll)) {
      this.sends = () => {
        this.pieces.goes(gliding.top);
        scroll.scroll_to_item(ANCHOR);
      };
      return [gliding];
    }
    const held = this.holding();
    if (held?.moved) {
      held.anchor = this.heldAt(doc, held);
      held.from = scroll.offset().y;
      this.sends = () => {
        held.moved = false;
        this.pieces.goes(held.anchor.top);
        scroll.scroll_to_item(ANCHOR);
      };
    }
    return held?.anchor ? [held.anchor] : gliding ? [gliding] : [];
  }
  // The space after a doc's last piece, which has the room for that to scroll clear of the bar whether or not it's there, so
  // the page's last lines hold still as it comes and goes. One that grew more rows keeps their room until the doc is left.
  after(doc) {
    const { most, tall } = this.floated.key === doc.key ? this.floated : { most: 0, tall: 0 }; // The box to write in takes its room only while it's up.
    return Math.max(AFTER, FLOAT_UP + Math.max(most, tall) + 2 * OVER_BAR);
  }
  // As tall as the view, it lands exactly. One past the end would stretch the page.
  heldAt(doc, held) {
    const tall = this.scrolls.get(doc.key).viewport_size().height,
      tops = this.tops(doc);
    const top = held.hit
      ? this.place(doc, held.hit) - held.down
      : tops[held.piece] +
        this.tall(doc, held.piece) * (held.foot && !this.inCard(doc, held.card) ? 1 : held.share) +
        (this.inCard(doc, held.card)?.top ?? 0) +
        (held.foot ? (this.inCard(doc, held.card)?.tall ?? 0) : 0) -
        (held.down ?? this.thirdOf(doc));
    return {
      top: Math.max(
        0,
        Math.min(Math.round(top), tops.at(-1) + (this.heights.get(`${doc.key}|whole`) ?? 0) + this.after(doc) - tall),
      ),
      tall,
    };
  }

  // How far down the view a place goes that nothing else says that of.
  thirdOf(doc) {
    return this.scrolls.get(doc.key).viewport_size().height / 3;
  }

  // The headings being read: the last ones above the reading line, or the one just clicked, since a
  // section near the end can't reach the top.
  section(doc) {
    if (this.jumpedTo != null) return readingAt(doc.blocks, this.jumpedTo);
    const scroll = this.scrolls.get(doc.key),
      { y } = scroll.offset();
    const { tops, unknown, whole } = this.standing(doc);
    // A short last section can't reach the reading line. A doc that fits hasn't scrolled. One still being measured ends too early, and
    // one just opened again has no height yet.
    const { height } = scroll.content_size();
    if (whole && height && y > 0 && y + scroll.viewport_size().height >= height - 1)
      return readingAt(doc.blocks, doc.blocks.length - 1);
    // One that just opened doesn't know where its pieces are, but it does know which one it's going to.
    const at = pieceAt(tops, y + READING_LINE),
      held = unknown <= at ? this.holding() : null;
    if (held) return readingAt(doc.blocks, held.piece - 1);
    return readingAt(doc.blocks, Math.min(at, unknown, doc.blocks.length) - 1); // The header is the first piece.
  }

  // Opening a doc isn't reading it, so a glance keeps its dot. Half a minute with it clears it, or
  // ten seconds with five of them at its end. Time counts only while the page or the pointer has moved lately.
  reading(cx) {
    const doc = this.doc(),
      seen = doc && state().seen[doc.key];
    if (!doc || doc.visits) return;
    const id = `${doc.key}|${doc.hash}`;
    if (this.glance?.id === id && this.glance.idle < IDLE) markOpened(doc);
    // Marked unread by hand while it's open, here or in another page, it stays so until it's left.
    if (seen !== null) this.keptUnread = true;
    else if (this.keptUnread) return;
    const scroll = this.scrolls.get(doc.key),
      y = scroll.offset().y,
      whole = scroll.content_size().height;
    if (this.glance?.id !== id) this.glance = { id, spent: 0, atEnd: 0, idle: IDLE, y }; // Saved again, or back after a reload.
    if (seen === doc.hash) return;
    const glance = this.glance;
    if (glance.y !== y) Object.assign(glance, { y, idle: 0 });
    if (glance.idle >= IDLE) return;
    glance.idle += TICK;
    glance.spent += TICK;
    const atEnd = whole > 0 && y + scroll.viewport_size().height >= whole - NEAR_END;
    glance.atEnd = atEnd ? glance.atEnd + TICK : 0;
    if (glance.spent >= READ || (glance.spent >= READ_SHORT && glance.atEnd >= AT_END)) {
      markRead(doc);
      cx.notify();
    }
  }

  // With what was answered in it, which would leave it unread.
  markRead(doc) {
    if (newReplies()[doc.key])
      markSeen(Object.fromEntries(commentsOn(doc).list.map(({ id }) => [id, answersOn(id).replies.length])));
    markRead(doc);
  }
  toggleRead(doc) {
    if (doc.visits || isToday(doc)) return;
    if (looksOf(doc, state()) !== "read") {
      this.markRead(doc);
      return;
    }
    markUnread(doc);
    if (doc.key === this.active) this.keptUnread = true;
  }

  // Only the page on screen is drawn, so a drawing is what says this one is. The section waits until the page has rested
  // a while, since every mod in the window is drawn again each time shared state changes.
  sayWhere() {
    const doc = this.drawn && this.doc();
    const front = doc && this.frontOn(doc);
    if (!doc || !(front || this.measured(doc))) return;
    const y = this.scrolls.get(doc.key).offset().y,
      rested =
        this.rested?.y === y && this.rested.key === doc.key
          ? this.rested
          : (this.rested = { key: doc.key, y, since: 0 });
    if ((rested.since += TICK) <= RESTED) return;
    this.drawn = false;
    const section = (front ? null : doc.blocks[this.section(doc).section]?.text) ?? null,
      was = shared(HERE);
    if (was?.path === doc.path && was.section === section && was.title === doc.title) return;
    setShared(HERE, { path: doc.path, title: doc.title, section, at: new Date().toISOString() });
  }

  // Whether the list is there to see and press beside the text.
  outlineShows(doc) {
    return this.across(doc).outlined && !this.outlineAway(doc);
  }

  followScroll(cx) {
    const doc = this.doc();
    // Don't measure the rest of the page during a picture's flight or while it's open.
    if (!doc || this.covered() || this.leaving) return;
    if (this.frontOn(doc)) {
      const scroll = this.scrolls.get(doc.key);
      if (this.todayFront.near(scroll.offset().y, this.height)) asksFor("the front page's pictures", cx);
      return;
    }
    // Each has its name in the minute's line. One a draw doesn't settle asks again at every tick, five times a second.
    const why = {
      "a comment's place": () => this.comments.pointsElsewhere(),
      "parts near the view": () => this.pieces.near(this.scrolls.get(doc.key).offset().y),
      "the section": () => this.moved(this.section(doc)),
      "the changes' arrows": () => this.changed.moved(this.changesAt(doc)),
      "the questions' arrows": () => this.askSteps.moved(this.asksAt(doc)),
      "the list of sections": () => (this.listAway === doc.key) !== this.outlineAway(doc),
    };
    const first = Object.keys(why).find((name) => why[name]());
    if (first) asksFor(`${first} in a doc`, cx);
  }

  // ---- finding in a doc

  openFind() {
    this.closeImage();
    this.search.open = true;
    this.search.input.focus();
  }

  closeFind() {
    if (!this.search.open) return;
    Object.assign(this.search, { open: false, words: "", hits: [], at: 0, doc: null });
    this.search.input.set_value("");
    this.search.input.blur();
    this.handle.focus();
  }

  // The matches in this version of the doc. New words start at the first match from the top of
  // the view; a save keeps the match being looked at.
  hits(doc) {
    const s = this.search;
    if (s.doc === doc && s.lookedFor === s.words) return s.hits;
    if (!readyToFind(doc)) return NOTHING;
    const was = s.doc?.key === doc.key && s.lookedFor === s.words && s.hits.length ? s.hits : null;
    const shows = { verdict: this.verdictAs(doc) !== null };
    s.hits = findIn(doc, s.words).filter(({ in: at }) => shows[at] ?? true);
    s.doc = doc;
    s.lookedFor = s.words;
    s.byPiece = Map.groupBy(
      s.hits.map((h, i) => ({ ...h, i })),
      (h) => h.piece,
    );
    if (was) {
      s.at = sameMatch(s.hits, was, s.at);
      return s.hits;
    }
    // They're in the page's order, so halving finds the first one without placing thousands.
    const top = this.scrolls.get(doc.key).offset().y;
    let from = 0,
      to = s.hits.length;
    while (from < to) {
      const half = (from + to) >> 1;
      if (this.place(doc, s.hits[half], true) < top) from = half + 1;
      else to = half;
    }
    s.at = s.goesOn != null && s.goesOn < s.hits.length ? s.goesOn : from < s.hits.length ? from : 0; // After a reload, the match it was on.
    s.goesOn = null;
    return s.hits;
  }

  look(words, cx) {
    this.search.words = words;
    this.search.arrived = false;
    this.search.waits = false;
    const doc = this.doc();
    this.search.looks = Boolean(doc && !readyToFind(doc)); // It looks once the doc is read.
    if (this.search.looks) this.readToFind(cx);
    else if (doc) this.reveal(doc, this.hits(doc)[this.search.at], cx);
  }
  // Reads a very long doc for Find, a slice at a time, so nothing waits on it.
  readToFind(cx) {
    const s = this.search,
      doc = s.open && this.doc();
    if (!doc || s.reading === doc || readyToFind(doc)) return;
    s.reading = doc;
    cx.spawn(async (cx) => {
      while (this.doc() === doc && !readMore(doc)) await cx.sleep(STEP);
      if (s.reading === doc) s.reading = null;
      if (this.doc() !== doc || !s.open) return;
      if (s.looks) this.look(s.words, cx);
      cx.notify();
    });
  }

  step(by, cx) {
    const doc = this.doc(),
      hits = doc && this.search.open ? this.hits(doc) : [];
    if (!hits.length) return;
    // Words carried over from another doc: its first match may be off screen, so that one is first.
    const arrived = this.search.arrived;
    this.search.arrived = false;
    if (arrived && this.reveal(doc, hits[this.search.at], cx)) return;
    this.search.at = (this.search.at + by + hits.length) % hits.length;
    this.reveal(doc, hits[this.search.at], cx);
  }
  // Where a block of the summary is on the page, which ends the header, or null for any other.
  inCard(doc, at) {
    if (!inTop(doc, at)) return null;
    const tall = (i) => this.heights.get(`${doc.key}|tldr|${i}`) ?? 0,
      order = topOrder(doc.top),
      from = Math.max(0, order.indexOf(at)), // The heading over it isn't drawn.
      parts = order.slice(from).concat(at === doc.top.why ? [] : "news", "why"),
      below = parts.reduce((sum, part) => sum + tall(part), 0);
    // Never above the page: a doc that just opened isn't measured yet, and Find would skip a match in it.
    return {
      top: Math.max(0, (this.heights.get(`${doc.key}|0`) ?? 0) - HEAD_FOOT - below),
      tall: tall(order[from]),
    };
  }

  // About how far down the page a match is drawn. Herdr says how tall a piece is, not where
  // its lines are.
  place(doc, hit, starting = false) {
    const card = this.inCard(doc, hit.piece - 1);
    if (card) return card.top + card.tall * shareAbove(doc.blocks[hit.piece - 1], hit.from);
    const height = this.heights.get(`${doc.key}|${hit.piece}`) ?? 0,
      block = doc.blocks[hit.piece - 1];
    if (block?.chart) {
      // When choosing the first match, count earlier and later pages above and below the visible rows.
      // Once chosen, measure the page that holds it, with deleted rows in the same places as on screen.
      const { range, woven } = this.chartAt(doc, hit.piece - 1, starting ? null : hit);
      if (range) {
        const at = range.offset(woven ? woven.to(hit.from) : hit.from);
        const share = at < 0 ? 0 : at >= range.block.text.length ? 1 : shareAbove(range.block, at);
        return this.tops(doc)[hit.piece] + height * share;
      }
    }
    const share = !block
      ? hit.in === "title"
        ? 0.4
        : 0.7
      : block.kind === "h2" || block.kind === "h3"
        ? 0.6
        : shareAbove(block, hit.from);
    return this.tops(doc)[hit.piece] + height * share;
  }

  // Keep the usual jump if it clears both bars. Otherwise center the heading, or just the matched line if it won't fit.
  findDown(doc, hit, down) {
    const bottom = Math.max(0, this.overBar(doc) + OVER_BAR),
      // If the bars overlap, aim above the editor, where Find may leave room to its left.
      top = bottom > FIND_TOP + FLOAT_TALL ? FIND_TOP + FLOAT_TALL : 0,
      block = doc.blocks[hit.piece - 1];
    let offset = 0,
      height = LINES.text;
    if (block?.kind === "h2" || block?.kind === "h3") {
      const heading = this.tall(doc, hit.piece),
        above = this.place(doc, hit) - this.tops(doc)[hit.piece];
      if (heading && heading <= bottom - top) {
        height = heading;
        offset = height / 2 - above;
      } else {
        // place() uses one spot for the whole heading. Estimate which line holds the match.
        const index = hit.piece - 1,
          [space, after] = spaceAround(doc.blocks, index),
          before = space + breakInset(doc, index);
        height = LINES[block.kind];
        const rows = Math.round((heading - before - after) / height);
        if (rows > 0) {
          const size = block.kind === "h2" ? readingSection().size : typeSize.subheading,
            through = wordLines(block.text.slice(0, hit.to), size, this.across(doc).column, rows);
          offset = before + (through.length - 0.5) * height - above;
        }
      }
    }
    const center = down + offset;
    if (center - height / 2 >= top && center + height / 2 <= bottom) return down;
    return (top + bottom) / 2 - offset;
  }

  // Holds the match in the view, as a jump holds its section, so it's still there once what's above it is
  // measured. True when it had to scroll.
  reveal(doc, hit, cx) {
    if (!hit) return false;
    const scroll = this.scrolls.get(doc.key),
      view = scroll.viewport_size().height,
      from = scroll.offset().y,
      y = this.place(doc, hit);
    this.jumpedTo = null;
    this.held = null;
    this.glide.stop();
    if (doc.blocks[hit.piece - 1]?.kind === "code") {
      this.sideAt = { id: `${doc.key}|${hit.piece}`, handle: this.sideways, from: hit.from, to: hit.to };
      this.sideways.scroll_to_item(1);
    }
    // A part between with no height yet leaves nobody knowing how far off it is.
    const first = Math.min(hit.piece, pieceAt(this.tops(doc), from)),
      sure = Array.from({ length: hit.piece - first + 1 }, (_, i) => `${doc.key}|${first + i}`).every((id) =>
        this.heights.has(id),
      );
    // Which line a match is on is worked out from its letters, so it can be two lines off. One that near the top could be half out of sight.
    const least = from > 0 ? 70 + 2 * LINES.text : 0,
      clear = sure && y >= from + least && y <= from + this.overBar(doc) - 2 * LINES.text,
      editor = this.comments.onAll(doc) ? this.comments.box.id : null;
    if (clear && !editor) return false;
    const down = clear ? y - from : view / 2,
      landing = editor ? this.findDown(doc, hit, down) : down,
      moved = !clear || landing !== down;
    const card = this.inCard(doc, hit.piece - 1) ? hit.piece - 1 : -1,
      piece = card < 0 ? hit.piece : 0;
    this.held = {
      hash: doc.hash,
      piece,
      card,
      hit,
      share: 0,
      down: landing,
      editor,
      moved,
      anchor: null,
      jumped: moved,
      until: Date.now() + HOLD,
    };
    cx.notify();
    return moved;
  }

  // A piece's matches as [from, to, color], for the text in it named by `where`.
  found(t, doc, piece, where = "block", range = null, woven = null) {
    if (!this.search.open || !readyToFind(doc)) return []; // Until then what was found is another version's.
    this.hits(doc);
    const hits = this.search.byPiece.get(piece) ?? [];
    return (range ? range.matches(hits, woven) : hits)
      .filter((h) => h.in === where)
      .map((h) => {
        const look = lookOf(t).marks[h.i === this.search.at ? "now" : "found"];
        return [h.from, h.to, look.fill, { ...look, found: true }];
      });
  }

  findBar(t, doc) {
    const { input, focused, words, at } = this.search,
      hits = this.hits(doc),
      some = hits.length > 0;
    const button = (id, glyph, on, onClick, tip) =>
      iconButton(
        id,
        `${ICON}/${glyph}.svg`,
        on,
        t,
        (cx) => {
          cx.stop_propagation();
          onClick(cx);
          cx.notify();
        },
        tip,
      );
    return h_flex()
      .id("find-bar")
      .map(tipRoom(t, "find-bar", FLOAT_PAD))
      .absolute()
      .top(FIND_TOP)
      .right(8)
      .w(Math.min(380, this.width - 16))
      .h(FLOAT_TALL)
      .px(FLOAT_PAD)
      .gap(distance.near)
      .items_center()
      .line_height(WORDS_TALL)
      .rounded(lookOf(t).box)
      .border_1()
      .border_color(lookOf(t).rim)
      .bg(t.popover)
      .map(raised.menu)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => cx.stop_propagation())
      .child(
        div()
          .flex_1()
          .min_w(0)
          .child(field(t, "find-text", input, focused)),
      )
      .child(
        findSteps(
          t,
          { typed: Boolean(words.trim()), ready: !doc || readyToFind(doc), at, count: hits.length, state: this.search },
          button("find-prev", "chevron-up", some, (cx) => this.step(-1, cx), {
            title: "Previous match",
            keys: ["⇧", "Enter"],
          }),
          button("find-next", "chevron-down", some, (cx) => this.step(1, cx), { title: "Next match", keys: ["Enter"] }),
          button("find-close", "x", true, () => this.closeFind(), { title: "Close", keys: ["Esc"] }),
        ),
      );
  }

  // A question's picture covers the chat, so it closes, as Escape does, for the words to land in sight.
  pastes(e, cx) {
    if (!pastes(e, cx)) return false;
    if (this.onlyPicture) this.closeImage(cx, shutForPaste);
    return true;
  }
  // Space held is a hand that moves the enlarged picture. In a comment's box it's a space, as anywhere, until the picture is taken hold of: then
  // it was for that, so it's taken out again, with the marker's undo as it was. Says whether nothing else is to hear the key.
  handHeld(e, cx) {
    const view = this.zoomed,
      writes = this.writesOn(view) && !this.handle.is_focused();
    if (e.keystroke !== "space" || !view?.size || (!writes && !this.handle.is_focused())) return false;
    if (e.is_held && view.hand) {
      view.hand.tapped = false;
      if (!view.hand.seen) {
        view.hand.seen = true;
        cx.notify();
      }
      return true;
    }
    // Herdr tells a box that it has the keyboard only while the window is in front, so one that wasn't told counts as having it still.
    const untold = writes && !this.comments.focused,
      here = () => untold || this.handle.is_focused() || this.comments.focused;
    if (!writes) {
      view.holds({ here });
      view.hauled = false;
      view.hand.tapped = true;
      cx.notify();
      return true;
    }
    // The pointer says so only once it's held, or it would turn into a hand at every space you type.
    view.holds({ here, seen: false, takes: this.comments.unspace() });
    return false;
  }
  // A change of app can swallow the release. A held key repeats well before 1.2 seconds.
  holdEscape(cx, released = false) {
    const last = this.escapeClose,
      id = last?.id ?? props()?.overlay,
      until = released ? Math.min(last.until, Date.now() + BACK) : Date.now() + 1200;
    last?.timer?.cancel?.();
    const hold = (this.escapeClose = { id, until, watch: last?.watch, timer: null });
    hold.watch ??= cx.timer.every(32, (cx) => {
      if (window()?.active === false) this.finishEscape(cx);
    });
    hold.timer = cx.timer.after(Math.max(0, until - Date.now()), (cx) => {
      if (this.escapeClose === hold) this.finishEscape(cx);
    });
  }
  finishEscape(cx, shut = shutPicture) {
    const hold = this.escapeClose;
    if (!hold) return;
    hold.watch?.cancel?.();
    hold.timer?.cancel?.();
    this.escapeClose = null;
    if (!isUp(hold.id)) return;
    if (this.zoomed) this.closeImage(cx, shut);
    else shut();
  }
  pictureKey(e, cx) {
    if (e.key === "escape") {
      cx.stop_propagation();
      if (this.escapeClose) return this.holdEscape(cx);
      if (!this.zoomed) this.holdEscape(cx);
      else if (!e.is_held)
        this.backOut(cx, () => {
          const flies = this.fliesHome(cx, (cx) => cx.notify());
          this.holdEscape(cx);
          // The page can wait for the release to redraw unless its divider moved.
          if (!flies && this.zoomed.pair?.share !== this.onlyPicture.pair?.share) pairPage()?.notify();
        });
      cx.notify();
    } else if (this.escapeClose && !this.answers.busy) this.finishEscape(cx, () => shutForKey(e.keystroke, cx));
    else if (this.zoomed?.phase === "back") {
      this.zoomed.trip = null;
      this.closeImage(cx, () => shutForKey(e.keystroke, cx)); // It's for what's under it.
    } else if (this.zoomed?.size) this.key(e, cx);
    else this.pastes(e, cx);
  }
  keyUp(e, cx) {
    if (e.key === "escape" && this.onlyPicture) {
      cx.stop_propagation();
      if (this.escapeClose) this.holdEscape(cx, true);
      return;
    }
    if (e.key === "enter") this.keyedAt = 0;
    const view = this.zoomed;
    if (e.key !== "space" || !view?.hand) return;
    const { seen, tapped } = view.hand;
    view.hand = null;
    if (tapped && !view.hauled) view.player?.toggle();
    if (seen) cx.notify();
  }
  key(e, cx) {
    this.opensNow(cx);
    if (e.key === "escape" && (this.leaving || (e.is_held && this.zoomed))) return cx.stop_propagation();
    this.home.releaseRequest();
    if (this.pastes(e, cx)) return;
    if (this.handHeld(e, cx)) return cx.stop_propagation();
    if (this.glide.goal !== null) {
      this.jumpedTo = null;
      this.held = null;
      this.glide.stop();
    }
    if (e.keystroke === "ctrl-f" || e.keystroke === "cmd-f") {
      if (this.onlyPicture && (!this.doc() || this.onlyPicture.still)) return; // There's nothing under it to search.
      if (this.onlyPicture?.pair) {
        const page = pairPage(),
          id = this.onlyPicture.overlay;
        if (page && isUp(id))
          this.closeImage(cx, () => {
            if (!isUp(id)) return;
            page.find = this.onlyPicture.doc.key;
            shutPicture(false); // Find takes the keys. A separate pane.focus can take them back.
          });
      } else if (this.doc()) this.openFind();
      else if (this.here() === null && this.docs?.length) this.openSearch(cx);
      else if (this.here() === ACTIVITY && this.activity.any()) {
        this.closeImage();
        this.activity.openSearch(cx);
      } else return;
    } else if (e.key === "escape" && this.zoomed) this.backOut(cx);
    else if (e.key === "escape" && this.pageHand?.letGo(cx)) this.writeOn();
    else if ((e.keystroke === "ctrl-z" || e.keystroke === "cmd-z") && this.markedOn && this.unInk(cx)) {
      /* a stroke went */
    }
    // What's typed in the box over a picture is only words: no key there moves it or goes to the next. Asked of Herdr here,
    // since it says that the box has the keyboard only while its window is in front.
    else if (
      (this.writesOn(this.zoomed) || (this.zoomed && this.pinCards.has(this.comments.box))) &&
      !this.handle.is_focused()
    )
      return;
    else if (e.key === "escape" && this.pinCards.escape(cx)) {
      /* only the card at a pin went */
    } else if (e.key === "escape" && this.comments.focused && this.comments.onAll(this.doc())) this.shutBox(); // Its words wait as a draft.
    else if (e.key === "escape" && this.contents) {
      this.contents = false;
      this.motion.asides.delete("contents");
    } // A key is at once.
    else if (e.key === "escape" && this.search.open) this.closeFind();
    else if (e.key === "escape" && this.comments.onAll(this.doc()) && this.answers.typingAt(this.doc()) < 0)
      this.shutBox();
    else if (e.key === "escape" && this.pageTool()) this.putAway();
    else if (e.key === "escape" && this.here() === null && this.finder.isOpen(this.finding, this.query))
      this.clearSearch();
    else if (
      e.key === "escape" &&
      this.here() === ACTIVITY &&
      this.activity.finder.isOpen(this.activity.finding, this.activity.query)
    )
      this.activity.clear(cx);
    else if (
      !this.zoomed &&
      this.here() === ACTIVITY &&
      this.handle.is_focused() &&
      this.activity.calendar.key(e, cx)
    ) {
      /* it went to another day, or opened one */
    } else if (
      !this.zoomed &&
      this.here() === HOME &&
      ["left", "right"].includes(e.keystroke) &&
      this.handle.is_focused()
    ) {
      const { strip, lies } = this.home.board,
        left = e.key === "left";
      if (!lies || !strip.of || (left ? strip.atStart : strip.atEnd)) return;
      strip.step(left ? -1 : 1, cx);
    }
    // A press, not a key held down, which would go through the whole list.
    else if (!this.zoomed && ["left", "right"].includes(e.keystroke) && this.doc() && this.handle.is_focused()) {
      if (e.is_held) return;
      this.turnTo(e.key === "left" ? -1 : 1, cx);
    }
    // Zoomed in, they move the picture instead.
    else if (this.zoomed && ["left", "right"].includes(e.keystroke ?? e.key)) this.arrowOver(e.key, cx);
    else if (this.zoomed?.key(e, cx)) {
      /* it moved */
    } else return;
    cx.stop_propagation();
    cx.notify();
  }

  // Left or right on the enlarged picture: the one before or after it, or zoomed in, more of this one.
  arrowOver(key, cx) {
    const { zoomed } = this;
    if (!zoomed) return;
    if (zoomed.set && !zoomed.pans()) this.stepImage(key === "left" ? -1 : 1, cx);
    else zoomed.key({ key, keystroke: key }, cx);
    cx.notify();
  }

  toTop(doc, cx, atOnce = false) {
    this.comments.room = null;
    this.arriving = null;
    this.jumpedTo = null;
    this.held = null;
    const place = () => {
      const now = this.doc(doc.key);
      return now && { item: ANCHOR, tops: this.tops(now), at: 0 };
    };
    cx.spawn((cx) => this.glide.to(this.scrolls.get(doc.key), place, cx, { atOnce }));
  }

  // The page's own front: all docs from a doc, and the top of the page as it opens. What that is in a few words, or null when it's up.
  frontSays() {
    const here = this.here();
    if (here && !isPage(here)) return "All docs";
    if (this.asking || (!here && this.query)) return "All docs";
    const isDown = (scroll) => (scroll?.offset().y ?? 0) > DOWN;
    if (here === ACTIVITY) return this.activity.frontSays(this.scrolls.get(ACTIVITY), isDown);
    return this.isDown() ? "Back to the top" : null;
  }
  toFront(cx, clicked = false) {
    const here = this.here();
    if (this.doc() || this.asking) return this.runCommand("home", cx, clicked); // The list, where you left it.
    this.closeImage();
    this.glide.stop();
    if (here === null) this.clearSearch();
    if (here === ACTIVITY) return this.activity.toFront(cx);
    const scroll = this.scrollOf(here);
    goesFree(scroll);
    scroll?.scroll_to_item(0);
  }

  // Goes to the section a link names, and stays put when there's none by that name.
  toSection(doc, link, cx) {
    const at = sectionOf(doc, link);
    if (at === -1) this.toTop(doc, cx);
    else if (at !== null) this.jump(doc, at, cx);
    return at !== null;
  }

  // The same for a link you pressed, which says so when it goes nowhere.
  followSection(doc, link, cx) {
    if (doc.front) this.todayFront.linkTo(doc);
    if (!this.toSection(doc, link, cx)) this.said.say("Couldn't find that section", this.pointer(), false, cx);
  }

  // One inside a text. A row that is a link goes where it always did.
  pressLink(link, doc, cx) {
    if (!pressPull(link)) this.openLink(link, doc)(cx);
  }
  openLink(link, doc) {
    if (!link) return () => {}; // One by a name Herdr knows and the page doesn't.
    const url = link.replace(/^~(?=[\\/])/, home());
    if (url.startsWith("#"))
      return (cx) => {
        this.followSection(doc, url, cx);
        cx.notify();
      };
    const path = docLink(
        url,
        doc.path,
        (this.docs ?? []).map((d) => d.path),
      ),
      { line, section } = partsOf(url);
    return (cx) => {
      if (path) {
        this.turn(1, this.docs.find((d) => d.path === path).key, cx);
        if (line || section)
          this.arriving = { line, section: section && `#${section}`, until: Date.now() + HANDOFF_MS };
      } else if (isWeb(url)) {
        try {
          openOut(url, cx);
        } catch {
          this.said.say("Couldn't open that address", this.pointer(), false, cx);
        }
      } else this.openFile(url, doc.path, cx);
      cx.notify();
    };
  }
  // Where the last press was, in the page.
  pointer() {
    const zoom = settings().zoom ?? 1;
    return this.press && this.pane
      ? { x: (this.press.x - this.pane.x) / zoom, y: (this.press.y - this.pane.y) / zoom }
      : null;
  }
  // What a link that is no doc of the list and no web page does: a picture shows enlarged, as one on the page would, and any other file
  // opens where it can be read (shared/open-file.js). `from` is the file the link is in, or null when
  // nobody knows, as for a report: a session's last message, which could name a file by where it worked.
  openFile(url, from, cx) {
    const { path: whole, line, section } = partsOf(url),
      file = whole.replace(/^file:\/\/(?![/\\]|[a-z]:)/i, "//"),
      path = resolvePath(file, from ?? ""),
      name = path?.replace(/\/+$/, "").split("/").at(-1);
    const at = this.pointer(),
      turn = (this.opening = {}),
      here = this.here();
    const copied = (words, says, cx) => {
      cx.write_to_clipboard(words);
      this.said.say(says, at, true, cx);
    };
    if (!path) {
      copied(url.replace(/^mailto:/i, ""), "Copied the address", cx);
      return;
    }
    if (!from && !/^(?:[a-z]:|file:|[\\/])/i.test(file)) {
      copied(file, `Copied the path to ${name}`, cx);
      return;
    }
    if (path.startsWith("//")) {
      copied(path, `Copied the path to ${name}`, cx);
      return;
    } // Looking for `//host/share` would sign in to that host.
    cx.spawn(async (cx) => {
      let picture = null;
      try {
        picture = (pictureKind(path) || isVideo(path)) && (await copyImage(file, from, (ms) => cx.sleep(ms)));
      } catch {
        /* it's missing, or somewhere Herdr doesn't let a mod read */
      }
      // One Herdr can't draw, or that a mod may not read, goes to the system's own viewer.
      const viewer = !picture && pictureKind(path) && !(await isMissing(path));
      if (this.opening !== turn || this.here() !== here) return; // Pressed again since, or gone elsewhere.
      if (picture) {
        this.pressed = null;
        this.said.leave();
        this.openImage({ ...picture, alt: name }, cx);
        this.zoomed.file = path;
        this.zoomed.plays = true;
        this.readyClip(this.zoomed, cx);
      } else {
        const says = await (viewer ? openOutside(path) : openFile(path, { line, section }));
        if (says && this.opening === turn) this.said.say(says, at, false, cx);
      }
      cx.notify();
    });
  }

  // The file may be there now, or redrawn. What is drawn stays until the answer.
  lookAgain(id) {
    this.images.set(id, { ...this.images.get(id), hash: null, reading: false });
  }

  // What's known of an image, and has the doc's pictures read once for each version of it; the render after one arrives
  // draws it. Until then the last copy stays, so a save doesn't shrink the page and lose
  // the reading place.
  // `ahead` is for one read before its doc is up, and says whether that's still so: what comes then draws nothing.
  imageOf(block, doc, cx, ahead = () => false) {
    const id = `${doc.key}|${block.src}`,
      known = this.images.get(id);
    // One that's shown in part can need a wider copy than the page's.
    if (known?.hash === doc.hash && (!block.scale || known.scale >= block.scale)) return known;
    this.readPictures(doc, block, cx, ahead);
    return this.askedFor(block, doc);
  }
  askedFor(block, doc) {
    const id = `${doc.key}|${block.src}`,
      known = this.images.get(id),
      had = known?.path
        ? known
        : (readyPicture(resolvePath(block.src, doc.path)) ?? known ?? waits(block.src, doc.path)),
      scale = Math.max(block.scale ?? 0, known?.scale ?? 0),
      stays = known?.stays ?? (known?.path && known.hash === doc.hash ? known : null),
      waiting = { ...had, hash: doc.hash, reading: true, ...(scale && { scale }), ...(stays && { stays }) };
    this.images.set(id, waiting);
    return waiting;
  }
  // All of a doc's pictures at once, the ones nearest to what you read first, in a program of their own (doc-pictures.js). One by one, and whole,
  // each arrived with a new height for what's under it, and those over 8 MB never did.
  readPictures(doc, asked, cx, ahead) {
    const under = this.pictureJobs.get(doc.key);
    if (under?.hash === doc.hash && !under.taken) return void under.asked.push(asked); // Its first step takes all that are asked for by then.
    const job = { hash: doc.hash, taken: false, asked: [asked], at: Date.now(), over: false, room: 0, wider: 0 };
    this.pictureJobs.set(doc.key, job);
    cx.spawn(async (cx) => {
      const sleep = (ms) => {
        job.at = Date.now();
        return cx.sleep(ms);
      };
      await sleep(0);
      job.taken = true;
      const here = doc.key === this.doc()?.key ? (this.readAt()?.piece ?? 1) - 1 : 0,
        far = (i) => (i < here ? 2 * (here - i) : i - here),
        inDoc = [...doc.blocks.entries()]
          .filter(([, { kind }]) => kind === "image")
          .sort(([a], [b]) => far(a) - far(b)),
        by = new Map(); // By file, whichever blocks have it.
      for (const block of [...inDoc.map(([, block]) => block), ...job.asked]) {
        const now = this.images.get(`${doc.key}|${block.src}`);
        if (now?.hash === doc.hash && !now.reading) continue;
        if (now?.hash !== doc.hash) this.askedFor(block, doc); // One no draw has asked for.
        const path = resolvePath(block.src, doc.path);
        by.set(path, [...(by.get(path) ?? []), block]);
      }
      const all = [...by.keys()],
        its = (paths) => paths.flatMap((path) => by.get(path) ?? []),
        come = (blocks, known) => this.picturesCome(doc, blocks, known, cx, ahead),
        scales = new Map(
          all.map((path) => [
            path,
            Math.max(...by.get(path).map(({ src }) => this.images.get(`${doc.key}|${src}`)?.scale ?? 0)),
          ]),
        );
      job.room = this.pictureRoom(doc);
      cx.timer.after(SLOW, () => come(its(all), () => ({ slow: true })));
      const { gone, failed } = await readyPictures(
        all.filter(canReady),
        job.room,
        sleep,
        (paths) => come(its(paths), readyPicture),
        () => (this.doc(doc.key)?.hash ?? doc.hash) === doc.hash,
        scales,
      );
      come(its([...gone, ...all.filter((path) => !canReady(path))]), () => null); // Drawn as missing.
      // With nothing here to make smaller ones, each is copied whole and one at a time, since a file is whole in memory while it's copied.
      for (const block of its(failed)) {
        if (!this.stillWaits(doc, block)) continue;
        job.at = Date.now() + 50_000; // As long as its two tries take at most.
        const copy = await pictureIn(copyImage, block.src, doc.path, cx, (more) => come([block], () => more));
        come([block], () => copy);
      }
      job.over = true;
    });
  }
  // The pictures of what you're likely to open next: open and pinned docs, and those saved in the last day, the newest first. The part in the sidebar
  // does it too, since there can be no page up for days. It doesn't know how wide one is, so it goes by the last one there was.
  picturesAhead(cx) {
    const { docs } = this; // As they are now, since there can be none by the time this goes on.
    cx.spawn(async (cx) => {
      await recallPictures(cx);
      const rest = () => cx.sleep(this.motion.scrolling() ? SCROLLED : 20),
        wanted = new Set([...keptTabs(), ...openDocs()]),
        likely = ({ key, at }) => Date.now() - at < LIKELY_MS || wanted.has(key);
      await learnSizes(docs, rest);
      await preparePictures(
        docs.filter(likely).sort((a, b) => b.at - a.at),
        (doc) => (this.inSidebar ? LIKELY_ROOM : this.pictureRoom(doc)),
        rest,
      );
      await tidyPictures((ms) => cx.sleep(ms));
    });
  }
  // The widest a picture in the doc can be, in the window's own pixels.
  pictureRoom(doc) {
    const { reach, column, past } = this.across(doc);
    return Math.round((reach + column + past) * (settings().zoom ?? 1));
  }
  // Not once it was saved again.
  stillWaits(doc, { src }) {
    const now = this.images.get(`${doc.key}|${src}`);
    return now?.hash === doc.hash && now.reading;
  }
  // `known(path)` is what each of these is now, or null for one that's missing. Those that come together share a draw.
  picturesCome(doc, blocks, known, cx, ahead) {
    const held = this.holding(),
      changed = new Set();
    let news = false;
    for (const block of blocks) {
      if (!this.stillWaits(doc, block)) continue;
      const id = `${doc.key}|${block.src}`,
        was = this.images.get(id),
        now = known(resolvePath(block.src, doc.path)) ?? was.stays ?? null; // One that was up stays when only another copy of it was asked for.
      if (now && !now.path) {
        // More of one that's still on its way. What it had stays up.
        if (was.path) continue;
        this.images.set(id, { ...was, ...now, slow: now.slow || was.slow });
        news = true;
      } else {
        this.images.set(id, { hash: doc.hash, ...now, slow: was.slow, ...(was.scale && { scale: was.scale }) });
        // As it was, so nothing changes.
        if (was.path && now && [was.path, was.light].join() === [now.path, now.light].join()) continue;
        news = true;
        if (was.loading && now && !ahead()) this.motion.comes(`picture-${id}`);
      }
      if (!sameSize(was.size, this.images.get(id).size) || !now) changed.add(block.src);
    }
    if (!news) return;
    // How tall its piece is changes with its size, and whether the page can wait with it, since nothing on it changes.
    let later = false;
    if (changed.size) {
      const now = this.doc()?.key === doc.key ? this.doc() : doc,
        its = now.blocks.flatMap((b, i) =>
          [...changed].some((src) => showsImage(this, b, src)) ? [seatOf(now, i) + 1] : [],
        );
      for (const i of its) this.sizes.get(doc.key)?.pieces.delete(i);
      later = now === this.doc() && !this.covered() && !this.leaving && this.pieces.later(its);
      if (held && !later) held.until = Math.max(held.until, Date.now() + HOLD); // Its height comes with the next draw.
    }
    if (!ahead() && !later) this.pictureNews(cx);
  }
  // The first is drawn at once and what follows shares a draw, since a doc of many pictures drew itself again for each one's size, for the
  // picture and as it came in: 45 times in three seconds (2026-12-25).
  pictureNews(cx) {
    const now = Date.now();
    if (now < this.pictureDraw) return;
    this.pictureDraw = now + 5 * PICTURES_MS; // Later than that its timer went with whoever asked.
    cx.timer.after(Math.max(0, (this.picturesAt ?? 0) + PICTURES_MS - now), (cx) => {
      this.pictureDraw = 0;
      this.picturesAt = Date.now();
      this.motion.came(cx);
    });
  }

  // A picture nobody has said is there stays unseen, so one whose timer was lost is asked for again. So are a doc's pictures when Herdr ended
  // their reading midway, as it can on a busy computer without a word.
  // And those of a page that got wider, once it has stayed so for two looks: what's there stays up until the wider one comes.
  picturesLate(cx) {
    const doc = this.doc(),
      { key } = doc ?? {},
      job = this.pictureJobs?.get(key); // The row over the pages has none.
    const again = (which) => {
      this.pictureJobs.delete(key);
      for (const [id, one] of this.images) if (which(one) && id.startsWith(`${key}|`)) this.lookAgain(id);
      cx.notify();
    };
    if (job && !job.over && Date.now() - job.at > STRANDED) again(({ reading }) => reading);
    else if (job?.over) {
      const wide = copyWidth(this.pictureRoom(doc));
      if (wide > copyWidth(job.room) && job.wider === wide) {
        again(() => false);
        for (const [id, one] of this.images)
          if (one.path && id.startsWith(`${key}|`))
            this.images.set(id, { ...one, hash: null, reading: false, stays: one });
      } else job.wider = wide;
    }
    if (this.motion.waits && Date.now() - (this.picturesAt ?? 0) > PICTURES_MS) this.pictureNews(cx);
  }

  // Where a picture starts and how wide it is, or its group.
  pictureBox(doc, index, across) {
    const group = groupAt(doc, index),
      within = { ...across, height: this.height };
    return group
      ? this.groupRoom(doc, group, within)
      : imageBox(this.images.get(`${doc.key}|${doc.blocks[index].src}`)?.size, within);
  }
  // Where a picture is from stands on that picture's edge.
  sourceBox(doc, index, across) {
    return isSource(doc.blocks, index) ? sourceIn(this.pictureBox(doc, index - 1, across), across.column) : null;
  }
  groupRoom(doc, group, across) {
    const sizes = group.all.map((i) => this.heldImage(doc, i).size);
    return this.isPair(doc, group) ? pairRoom(sizes, across) : roomOf(sizes.filter(Boolean), across);
  }
  isPair(doc, group) {
    return fitsOver(group, (i) => this.heldImage(doc, i));
  }
  // What's known of a picture without asking for it.
  heldImage(doc, index) {
    const { src } = doc.blocks[index];
    return this.images.get(`${doc.key}|${src}`) ?? readyPicture(resolvePath(src, doc.path)) ?? waits(src, doc.path);
  }
  // What drawPiece needs to draw a group's picture. The ones that don't show are asked for too.
  grouped(t, doc, group, index, across, cx) {
    for (const i of group.all) this.imageOf(doc.blocks[i], doc, cx);
    if (this.isPair(doc, group)) return this.paired(t, doc, group, across);
    return this.groups.parts(
      t,
      {
        doc,
        group,
        index,
        covered: Boolean(this.zoomed),
        room: this.groupRoom(doc, group, across),
        column: across.column,
        picture: (i) => {
          const its = forTheme(this.heldImage(doc, i), t);
          return its.clip ? { ...its, still: this.clips.stillOf(its.clip.file) } : its;
        },
        marks: (i) => ({
          comment: this.comments.now.get(i)?.some(({ removed }) => !removed),
          fresh: i !== index && this.tinted[i] !== undefined,
        }),
      },
      cx,
    );
  }
  // What plays a video in one of those, or null with none in it.
  pairPlayer(sides) {
    const its = !this.zoomed && this.playedIn({ clip: null, path: null, pair: { shown: sides } });
    if (!its) return null;
    const draws = (t, wide) => {
      const up = this.clips.pair(t, its.file, its.tracks, wide - 2 * CONTROLS_INSET);
      return { ...up, lift: LIFT, bar: atFoot(up.bar) };
    };
    return Object.assign(draws, { up: this.clips.now?.file === its.file });
  }
  // The same for a before and an after, one over the other.
  paired(t, doc, group, across) {
    const { blocks } = doc,
      picture = (i, by = t) => forTheme(this.heldImage(doc, i), by),
      its = (i) => ({
        id: `${doc.key}|${i + 1}`,
        path: picture(i).path,
        file: resolvePath(blocks[i].src, doc.path),
      });
    return this.pairs.parts(t, {
      doc,
      group,
      room: this.groupRoom(doc, group, across),
      picture,
      player: this.pairPlayer(group.all.map((i) => ({ ...this.heldImage(doc, i), file: its(i).file }))),
      came: (i) => this.motion.arrived(`picture-${doc.key}|${blocks[i].src}`),
      away: group.all.some((i) => this.away() === `${doc.key}|${i + 1}`),
      framed: Object.assign(
        (t, el, i, more) =>
          this.pictures.frame(t, el, its(i), {
            ...more,
            from: (at) => more.from(at && aroundButton(t, at, more.wide, more.high)),
            marking: Boolean(this.pageTool(doc)),
          }),
        {
          ask: (i, e, cx) => this.pictures.ask({ ...its(i), name: blocks[i].side }, e, cx),
        },
      ),
      pinned: (t, el, i, wide, high, from) =>
        this.pinnedIn(
          t,
          el,
          { ...its(i), wide, high },
          { doc, blocks, index: i },
          {
            onPage: this.pairs.onPage,
            from,
          },
        ),
      words: (i) => ({ onSelect: this.selects(doc, i + 1), fresh: this.isBlue(i) }),
      rest: (i) => this.groups.saw(doc, i),
      open: (i) => this.openPair(doc, group, i),
    });
  }
  // The summary draws its own old words. A choice drops them as soon as it starts folding away.
  showsOld(doc, at) {
    return this.tinted[at] && !inTop(doc, at) && !this.shutIn(doc, at);
  }
  // A piece in its place, under what was taken out right over it and what it said itself, where that stands whole.
  seated(t, doc, at, across, cx) {
    if (!this.showsOld(doc, at)) return this.inPlace(t, doc, at, across, cx);
    const over = this.goneAt(doc, at),
      last = at === doc.blocks.length - 1,
      under = last ? this.goneAt(doc, at + 1) : null,
      block = doc.blocks[at],
      id = `${doc.key}|${at + 1}`,
      { isOver } = this.shownAs(doc, at),
      el = this.inPlace(t, doc, at, isOver ? { ...across, afterOld: true } : across, cx),
      moved = this.marginBy(doc, at, across).room ? null : movedLine(t, id, this.was, at, block, across.column);
    if (!over && !under && !isOver && !moved) return el;
    const part = (gone, name, around, label) =>
      gonePart(
        t,
        `${id}-${name}`,
        gone,
        { ...across, height: this.height },
        {
          wet: this.isWet(at),
          margin: this.noteRoom,
          label,
          around,
          fold: this.goneFold(`${id}-${name}`),
          onSelect: this.selectsGone(doc, at + Number(name === "under"), name === "was"),
        },
      );
    const was = isOver ? (this.was.whole[at] ?? this.was.before[at]) : null;
    return v_flex()
      .children(over ? [part(over, "over", [doc.blocks[at - 1], was?.[0] ?? block])] : [])
      .children(was ? [part(was, "was", [over?.at(-1) ?? doc.blocks[at - 1], block], "Before")] : [])
      .children(moved ? [moved] : [])
      .child(el)
      .children(under ? [part(under, "under", [block, null])] : []);
  }
  // How a piece says what it said (was-view.js).
  shownAs(doc, i) {
    return shownAs(this.was, i, doc.blocks[i], Boolean(this.answers.at(doc, i, this.asks)));
  }
  // Measure the same rows we draw. Find opens the page with the matching cell.
  chartAt(doc, i, hit = this.search.open && this.search.doc === doc && this.search.hits[this.search.at]) {
    const block = doc.blocks[i],
      { chart } = block;
    if (!chart) return null;
    const find = this.search.open,
      table = find || asTable(chart, Boolean(this.tinted[i]?.length));
    if (!table) return { table, range: null };
    const woven = this.tinted[i] && this.shownAs(doc, i).woven;
    const from = hit && hit.piece === i + 1 ? (woven ? woven.to(hit.from) : hit.from) : null;
    return { table, woven, range: tablePage(woven?.block ?? block, chart, from) };
  }
  // The piece as the page draws it, so with what it said in it where that's shown there.
  drawnBlock(doc, i) {
    const view = this.chartAt(doc, i);
    if (view && !view.table) return NO_BLOCK;
    if (view?.range) return view.range.block;
    return (this.tinted[i] && this.shownAs(doc, i).woven?.block) || doc.blocks[i];
  }
  // Whether a piece is among a question's choices that have folded away, and what was said there with them.
  shutIn(doc, i) {
    const q = this.asks.find(({ options }) => i > options[0].at && i <= options.at(-1).at);
    return Boolean(q) && !this.search.open && this.answers.folded(doc, q);
  }
  // What was taken out at a place is folded where it's long, until you open it.
  goneFold(id) {
    const open = this.goneOpen.has(id);
    return {
      open,
      press: (cx) => {
        if (open) this.goneOpen.delete(id);
        else this.goneOpen.add(id);
        this.motion.fold(`${id}-fold`, !open, cx);
        cx.notify();
      },
    };
  }
  // What's selected in what was taken out before the piece at `at`. It comes between the two pieces it stands between.
  selectsGone(doc, at, isOwn = false) {
    return (i, found, cx) => this.selectsOld(doc, at + GONE_AT + (isOwn ? 0.2 : 0) + i / 1e4)(found, cx);
  }
  // Words that aren't there any more, which a copy only has with none beside them that are.
  selectsOld(doc, piece) {
    const hears = this.selects(doc, piece);
    return (found, cx) => hears(found && { ...found, isOld: true }, cx);
  }
  // A group's others are nothing there.
  inPlace(t, doc, at, across, cx) {
    const group = groupAt(doc, at);
    if (!group) return this.commented(t, doc, at, across, this.piece(t, doc, doc.blocks[at], at, across, cx));
    if (at !== group.first) return div();
    const index = this.groups.shown(doc, group);
    return this.commented(
      t,
      doc,
      index,
      across,
      this.piece(t, doc, doc.blocks[index], index, across, cx, group),
      group,
    );
  }

  // The first one there is to see, or -1.
  firstPicture(doc) {
    const first = doc.blocks.findIndex((b) => b.kind === "image"),
      group = first < 0 ? null : groupAt(doc, first);
    return group ? this.groups.shown(doc, group) : first;
  }
  // The doc's first image, as a click on it would, or at a scale.
  enlarge(doc, scale) {
    const index = doc ? this.firstPicture(doc) : -1,
      block = doc?.blocks[index],
      copy = block && this.images.get(`${doc.key}|${block.src}`);
    if (!copy?.path) return;
    const group = groupAt(doc, index);
    if (!this.onlyPicture && group && this.isPair(doc, group)) return this.openPair(doc, group, index, { scale });
    this.openImage({ ...copy, alt: block.alt, id: `${doc.key}|${index + 1}` }, null, {
      doc,
      blocks: doc.blocks,
      index,
    });
    if (copy.size && scale) {
      this.zoomed.room = { width: this.width, height: this.height };
      this.zoomed.jump(scaledTo(this.zoomed.fit(), scale, this.zoomed.middle(), copy.size, this.zoomed.room));
    }
  }

  // ---- the part in the sidebar

  sidebarPart(t, cx) {
    // The buttons have 50ms to draw. Count once afterwards, even when several draws came before the timer.
    watchUnread();
    this.saying ??= cx.timer.after(0, () => {
      this.saying = null;
      fitPages(); // macOS's own buttons come and go with full screen, which changes no size here.
      oneRead(() => {
        this.goesAlong();
        sayUnread(this.docs ? unread(this.docs) : 0);
      }, TIMER);
    });
    this.motion.tipsWithin = this.width;
    return div()
      .id("pages-part")
      .size_full()
      .on_size_change((size, cx) => {
        const was = this.width;
        this.width = size.width / (settings().zoom ?? 1);
        fitPages();
        if (!was || pagesPlace() !== "top") cx.notify();
      })
      .when(this.width > 0, (e) => e.child(sidebarPages(t)));
  }

  // ---- the list

  // `asks` is for a row under Still waiting, whose dot turns into a check once it's marked done there.
  mark(t, doc, status, id = doc.key, asks = this.answers.asking(doc)) {
    // The colors mean the same down the list: red needs you, blue is unread, gray is read.
    // It's never news, so it has no mark, and its words keep the same edge.
    if (isToday(doc) && !asks) return div().size(24).m(-8).flex_none(); // 24 around a dot of 8, so a press near it counts.
    // Larger than the dot, so it's easy to hit, without moving the row.
    const spot = (
      asks
        ? div().id(`mark-${id}`)
        : lit(t, `mark-${id}`, div(), { radius: shortCorner(t, 24), color: t.selected, press: t.selected })
    )
      .size(24)
      .m(-8) // The same.
      .flex_none()
      .flex()
      .items_center()
      .justify_center();
    // One that needs you stays red until then, so its mark isn't a button, and a click on it opens the doc.
    if (asks)
      return spot.child(
        checkOver(t, `mark-${id}`, unreadDot(t, t.needs), !this.answers.asking(doc), `${ICON}/check.svg`),
      );
    const read = status === "read";
    return spot
      .cursor_pointer()
      .map(tipOn(t, `mark-${id}`, markTip(status), { within: `doc-${id}` }))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.activity.onPage(() => {
          this.toggleRead(doc);
        });
      })
      .child(status === "unopened" ? quietDot(t, t.unread) : unreadDot(t, read ? `${t.dim}80` : t.unread));
  }
  // The same for a row whose card shows a doc's first picture: a rest on it has that one made where nobody opened the doc here before.
  hoveringDoc(key, doc) {
    const on = this.hovering(key);
    return (over, cx) => {
      on(over, cx);
      const block = over && doc.blocks[this.firstPicture(doc)],
        path = block && resolvePath(block.src, doc.path);
      if (!path || !canReady(path)) return;
      cx.spawn(async (cx) => {
        await cx.sleep(PICTURE_REST);
        if (this.over !== key) return;
        await recallPictures(cx);
        await preparePicture(path, this.pictureRoom(doc), (ms = 20) => cx.sleep(ms));
      });
    };
  }
  hovering(key) {
    return (over, cx) => {
      if (over) this.over = key;
      else if (this.over === key) this.over = null;
      cx.notify();
    };
  }

  button(t, id, label, onClick, glyph = null, quiet = false) {
    return textButton(id, label, t, onClick, glyph && `${ICON}/${glyph}.svg`, quiet);
  }

  // A doc that needs you is a card, so it reads as something to press and not as more of the title above.
  // It leads with what it asks, over the doc's title. Its session is on the title's tooltip.
  // One that was just dealt with is `done`: its dot turns into a check, and then it folds away.
  needsCard(t, doc, done = false, recap = null, isFirst = true) {
    const tight = this.tight(),
      { pad, gap } = this.rowEdge(),
      { name, place } = this.whose(doc),
      { left } = this.across(),
      column = this.wordsRoom(),
      from = [name, place].filter(Boolean).join(" ");
    const open = (cx) => {
        this.turn(1, doc.key, cx);
        if (recap) this.toTop(doc, cx, true);
        cx.notify();
      },
      red = (part) => mix(t.background, t.needs, part),
      { box } = lookOf(t);
    /** @type {ReturnType<Docs["actionOf"]>} */
    // Only the first that needs you has the solid button, as on Home, and news beside it isn't one more thing to answer.
    const action = recap
      ? { kind: "open", ask: AWAY, press: open, quiet: true }
      : { ...this.actionOf(doc), quiet: !isFirst && !done };
    const go = this.mainButton(t, doc, action, done);
    // Marked done, it has nothing left to press while it folds away.
    const acts = (row) =>
      row
        .id(`acts-${doc.key}`)
        .opacity(done ? 0 : 1)
        .transition("opacity", PICK);
    // Under the words in a narrow pane, where beside them they'd wrap every word or two.
    const wide = labelWidth({ label: action.label }),
      under = tight || column - wide - gap < ASK;
    const room = column - gap - (under ? 2 : wide),
      { lines, tip } = askIn(t, recap ? AWAY : plain(askOf(doc)) || "Open it to see what it asks.", room);
    return lifted(
      t,
      `card-${doc.key}`,
      lit(t, `doc-${doc.key}`, h_flex().bg(t.background), {
        radius: box - 1,
        color: done ? NO_FILL : recap ? t.hover : red(0.06),
        press: recap ? t.selected : red(0.1),
        layer: `card-${doc.key}`,
      })
        .py(this.short() ? 6 : 10)
        .gap(gap)
        .items_start()
        .rounded(box)
        .cursor_pointer()
        .border_1()
        .border_color(NO_FILL)
        .map(cardsFrame({ left, pad, tight }).card)
        .on_click((_e, cx) => open(cx))
        .when(!done, (e) => e.on_mouse_down("right", (e, cx) => this.askRow(doc, e, cx)))
        .children(glow(t, `card-${doc.key}`, box, done || Boolean(recap)))
        .child(
          h_flex()
            .h(22)
            .flex_none()
            .items_center()
            .child(
              checkOver(
                t,
                `mark-${doc.key}`,
                recap ? unreadDot(t) : div().size(8).rounded(4).bg(t.needs),
                done,
                `${ICON}/check.svg`,
              )
                .mx(-3) // The check is 14, in the place of a dot of 8.
                .id(`mark-${doc.key}`),
            ),
        )
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .children(lines.map((line, i) => line.map(tipOn(t, `doc-${doc.key}-ask-${i}`, tip))))
            .child(
              recap
                ? div().h(20).line_height(LINE_TALL).text_size(typeSize.ui).text_color(t.muted).truncate().child(recap)
                : h_flex()
                    .h(20)
                    .gap(distance.next)
                    .items_center()
                    .child(
                      div()
                        .id(`title-${doc.key}`)
                        .map((e) => (action.does ? e.flex_none().max_w(Math.round(room * TITLE)) : e.min_w(0)))
                        .truncate()
                        .text_size(typeSize.ui)
                        .text_color(t.muted)
                        .when(Boolean(from), (e) => e.map(tipOn(t, `title-${doc.key}`, `From ${from}`)))
                        .child(doc.title),
                    )
                    // Its row in Pinned is gone while it asks, so this says that it still is.
                    .when(this.pins.has(doc.key), (e) =>
                      e.child(
                        svg(`${ICON}/pin-fill.svg`)
                          .id(`pinned-${doc.key}`)
                          .size(12)
                          .flex_none()
                          .ml(-4) // Nearer the mark before it, as they say one thing.
                          .text_color(t.dim),
                      ),
                    )
                    .when(Boolean(place) && !(under && action.does), (e) =>
                      e.child(div().flex_none().text_size(typeSize.ui).text_color(t.dim).child(place)),
                    )
                    .when(!(action.does && (under || place)), (e) =>
                      e.child(
                        this.timed(t, div(), `when-${doc.key}`, doc.at)
                          .flex_none()
                          .text_size(typeSize.ui)
                          .text_color(t.dim)
                          .child(this.dated(doc.at)),
                      ),
                    )
                    // What the button acts on, since its own words never say. In a narrow pane it has the time's room.
                    .when(Boolean(action.does), (e) =>
                      e.child(
                        h_flex()
                          .min_w(0)
                          .text_size(typeSize.ui)
                          .text_color(t.muted)
                          .children(naming(t, action.does, action.who ?? [])),
                      ),
                    ),
            )
            .when(under, (e) => e.child(acts(h_flex()).pt(distance.next).child(go))),
        )
        .when(!under, (e) => e.child(besideAsk(acts(h_flex()).flex_none()).child(go))),
      open,
    );
  }

  // ---- the one thing a doc asks for

  nextOf(doc) {
    return nextOf(doc, state(), {
      sessions: this.sessions,
      own: this.ownOf(doc),
      to: sendsTo(doc, this.sessions),
      left: this.answers.leftToRecommend(doc),
      isDone: (q) => isAnswered(this.answers.seen(doc)[q.key]),
      comments: unsentOn(doc).length,
    });
  }
  // What a doc's main button does, here and on Home: { kind, label, does, now, press }, for actionButton. With no next step it opens
  // the doc. `ask`, `asks` and `pick` are the doc's words, its first question's key and what that recommends, for a card drawn from an older list.
  /** @returns {{ kind: string, press: (cx) => void, label?: string, does?: string, who?: object[], now?: string | null, quiet?: boolean, ask: string, asks?: string, pick?: string }} */
  actionOf(doc) {
    const next = this.nextOf(doc),
      of = {
        ask: askOf(doc).replaceAll("`", ""),
        asks: questionsIn(doc)[0]?.key,
        pick: named(questionsIn(doc)[0]?.options.find((option) => option.recommended)),
      };
    // First, since the answer is picked as it goes out, and then there's no next step.
    if (this.answers.pressing.has(doc.key) || this.answers.allGone(doc))
      return { ...of, kind: "send", now: "Sent", press: () => {} };
    if (!next)
      return { ...of, kind: questionsIn(doc).length ? "answer" : "open", press: (cx) => this.turn(1, doc.key, cx) };
    const copied = next.kind === "copy" && this.copies.at(`next-${doc.key}`, next.words).done;
    return {
      ...of,
      kind: next.kind,
      label: next.label,
      does: tipFor(next.does),
      who: next.to ? [{ name: called(next.to.name, next.to.address), app: programAt(next.to.address) }] : [],
      now: copied ? "Copied" : null,
      press: (cx) => this.doNext(doc, next, cx),
    };
  }
  mainButton(
    t,
    doc,
    /** @type {ReturnType<Docs["actionOf"]>} */ { kind, label, does, now, press, who, quiet },
    off = false,
  ) {
    return actionButton(
      t,
      `act-${doc.key}`,
      kind,
      (cx) => {
        if (!off) press(cx);
        cx.notify();
      },
      { does, now, who, label, quiet },
    );
  }
  doNext(doc, next, cx) {
    if (next.kind === "copy") this.copies.at(`next-${doc.key}`, next.words).click(cx);
    else if (next.kind === "type")
      cx.spawn((cx) =>
        typeInto(next.to, next.words, questionsIn(doc).length ? null : { path: doc.path, hash: doc.hash }, cx),
      );
    else if (next.kind === "fill") {
      this.answers.recommend(doc);
      if (this.active !== doc.key) this.show(doc.key, cx);
    } else
      cx.spawn(async (cx) => {
        // Another page, or the doc's session, can have changed something since the button was drawn. It sends what it says or
        // nothing, and then the doc opens, which shows what there is now.
        this.sessions = sessionFinder();
        const now = this.doc(doc.key);
        if (now) follow([now]); // A note can still be under the doc's older words.
        const still = now && this.nextOf(now),
          same =
            still?.kind === "send" &&
            still.does === next.does &&
            still.to.address === next.to.address &&
            questionsIn(now)[0].key === questionsIn(doc)[0].key;
        if (same) this.answers.recommend(now);
        if (!same) {
          this.show(doc.key, cx);
          cx.notify();
          return;
        }
        const went = await this.answers.send(now, cx, { only: true });
        // Its card has gone from the list, so a note says where the answer went. One that didn't go is back in it (`cameBack`).
        if (went && this.active !== doc.key)
          notify({
            title: `Sent to ${called(went.to.name, went.to.address)}`,
            body: `${went.said.map(({ letter, words }) => [shownLetter(letter), words].filter(Boolean).join(": ")).join(", ")}, on “${doc.title}”`,
            level: "success",
          });
        cx.notify();
      });
  }

  // ---- a block of code

  // What its strip's buttons do. A block stays as it was set, wrapped or not, while its code does.
  codeAt(doc, index) {
    const { code } = codeOf(doc.blocks[index]);
    const before = doc.blocks[index - 1],
      hands = before?.kind === "text" ? handsTo(before.text) : null;
    const to = hands && (hands.session === null ? this.ownOf(doc) : this.sessions.named(hands.session));
    const own = doc.step?.at === index ? doc.step : null,
      file = !hands?.sure && !to && /[\\/]|^[.~]|\.\w+$/.test(hands?.session ?? "");
    return {
      ...this.code.at(doc.key, doc.blocks[index]),
      // Keep the switch under the pointer. Holding a fraction of the piece instead
      // moves its top when a short preview gives way to a long source.
      hold: () => {
        const piece = index + 1,
          down = this.topsSeen(doc)[piece] - this.scrolls.get(doc.key).offset().y;
        this.held = {
          hash: doc.hash,
          piece,
          share: 0,
          down: Math.max(0, down),
          moved: false,
          anchor: null,
          until: Date.now() + HOLD,
        };
      },
      step: Boolean(hands || own),
      command: own?.kind === "run" || file,
      side: this.sideAt?.id === `${doc.key}|${index + 1}` ? this.sideAt : null,
      act:
        to?.address && code.trim()
          ? {
              label: `Type into ${called(to.name, to.address)}`,
              tip: {
                title: "Types this in there",
                lesson: { name: "type-into", under: "You read it over and send it yourself" },
              },
              click: (cx) => cx.spawn((cx) => typeInto(to, code.trimEnd(), null, cx)),
            }
          : null,
    };
  }

  // The docs of the lane or project shown.
  docsHere() {
    return here(this.docs ?? [], (doc) => this.projectOf(doc));
  }
  readWords(cx) {
    cx.spawn((cx) => readyWords(this.docs, (ms = 1) => cx.sleep(ms)));
  }
  // Once a second. A search that's up takes in what changed.
  keepWords(cx) {
    if (this.docs && areWordsStuck()) this.readWords(cx);
    if (this.query?.trim() && this.wordsAt !== wordsOfDocs().version) cx.notify();
  }
  // Gets every doc ready to be searched, a little at a time, before the first letter is typed. A thousand are too many for one draw.
  readySearch(cx) {
    if (this.readying) return;
    this.readying = true;
    cx.spawn(async (cx) => {
      while (!areWordsReady()) {
        await cx.sleep(200);
        if (this.query.trim()) cx.notify();
      }
      this.readying = false;
      cx.notify();
    });
  }
  // What the search found, how many of each kind, and what's left once only one kind is asked for.
  foundDocs() {
    // The list draws again and again for the same words.
    const words = wordsOfDocs(),
      docs = this.query.trim() ? this.docsHere() : [],
      kept = state(),
      by = [this.query, standingFor(this.query, docs, kept), words.version, dayOf(Date.now()), ...docs];
    if (this.searched?.by.length !== by.length || by.some((one, i) => one !== this.searched.by[i]))
      this.searched = { by, found: searchDocs(docs, this.query, kept, words) };
    this.wordsAt = words.version;
    const { hits: all, isWhole, said } = this.searched.found,
      of = Map.groupBy(all, ({ doc }) => aboutOf(doc).kind),
      kinds = KINDS.filter((kind) => of.has(kind)).map((kind) => ({ kind, many: of.get(kind).length }));
    const only = kinds.find(({ kind }) => kind.id === this.only)?.kind ?? null;
    this.foundBy = said;
    return { all, isWhole, kinds, only: only?.id ?? null, shown: only ? of.get(only) : all };
  }
  // From a key, so it can be far down the list, and the box is at its top.
  openSearch(cx) {
    this.closeImage();
    this.finder.open(cx);
    const scroll = this.scrollOf(null);
    if (!(scroll?.offset().y > 0)) return;
    const place = () => ({ item: this.sections.length + 1, tops: [0], at: 0 });
    cx.spawn((cx) => this.glide.to(scroll, place, cx, { atOnce: true }));
  }
  // Clears it, which folds it back to its icon, so the page takes the keyboard.
  clearSearch() {
    this.find.set_value("");
    this.finder.shut();
    this.handle.focus();
    this.query = "";
    this.only = null;
    this.allFound = false;
    this.cards.reset();
  }

  // A doc found by words that stand together in its text opens with them found.
  openFound({ doc, inText, place, text }, cx, clicked = false) {
    this.find.blur();
    this.handle.focus(); // The search box goes with the list.
    if (clicked) this.turn(1, doc.key, cx);
    else this.show(doc.key, cx);
    const words = this.query.trim();
    if (!inText) return;
    // In another form, or apart from each other, Find has none of them, so it goes to the line the row had.
    if (readyToFind(doc) ? !findIn(doc, words).length : !text.toLowerCase().includes(words.toLowerCase())) {
      const line = place()?.line;
      if (line) this.arriving = { line, until: Date.now() + HANDOFF_MS };
      return;
    } // One not read yet goes to its match once it is.
    this.openFind();
    this.search.input.set_value(words);
    this.search.words = words;
    this.search.waits = true;
    this.lookOnceDrawn(cx);
  }

  // Where a match is isn't known until the page has a size.
  lookOnceDrawn(cx) {
    const doc = this.search.waits && this.doc();
    if (!doc || !this.scrolls.get(doc.key).viewport_size().height) return;
    this.look(this.search.words, cx);
  }

  fold(path, cx = null) {
    this.unfolded = new Set(JSON.parse(localStorage.getItem("unfolded") ?? "[]")); // Another page may have opened one since.
    const kept = opensFirst(path) ? `shut:${path}` : path;
    if (!this.unfolded.delete(kept)) this.unfolded.add(kept);
    localStorage.setItem("unfolded", JSON.stringify([...this.unfolded]));
    this.motion.fold(path, this.isOpen(path), cx);
    this.cards.reset(); // An open row has no card, so nothing says the pointer left it.
  }

  group(view) {
    this.view = view;
    localStorage.setItem("view", view);
    this.sayBar(); // Its menu has a check on it.
  }

  // The line under an all clear, the same on Home and here. `cheers` is whether it's on the page as drawn.
  // Until the tab knows itself there's only its room, or the page would drop a line as it comes.
  cheer() {
    this.cheers = true;
    return !this.at ? BLANK : cheer(() => this.home.facts(this.here() === HOME), { looking: this.looking() });
  }
  looking() {
    return this.onScreen() && window()?.active !== false;
  }

  // Replies light the tab until they're in view, without bringing back a catch-up card.
  todayDot(page) {
    return this.todayPage.news(page).news || Boolean(newReplies()[TODAY]);
  }
  // A list left open overnight still has yesterday's docs under Today, and its tabs grow old.
  newDay(cx) {
    const today = new Date().toDateString(),
      turned = this.today && this.today !== today;
    this.today = today;
    const page = this.doc(TODAY);
    if (page?.hash && this.pageId() === "docs") {
      const phase = partOfDay(Date.now()),
        news = this.todayDot(page);
      if (this.phase !== phase || this.hadNews !== news) {
        this.phase = phase;
        this.hadNews = news;
        this.sayBarSoon(cx);
        if (!this.doc()) cx.notify();
      }
    }
    if (turned && !this.doc()) cx.notify();
    // Once, for what was open before the row tidied itself, and in sight, so you see what the line about it says.
    if (!this.tidiedFirst && this.docs && this.onScreen() && this.pageId() === "docs") {
      this.tidiedFirst = true;
      if (isFirstTidy()) this.tidy(cx);
      cx.notify();
    }
    if (this.docs && Date.now() - this.tidied > HOUR) {
      const many = this.open.length;
      this.closeStale(cx);
      if (this.open.length < many) cx.notify();
    } // For a day nothing is saved on.
  }

  // What a row says under its title, right under the title's first letter in every row, so a list reads straight down. Whose doc it is
  // comes before that edge (`gutter`), and what only some rows have after it, at the row's right end (`tail`). A row with
  // a card keeps to one line, since the card has the rest, and the others take two and have the rest on
  // hover. A pane too short for a list of tall rows has none, but for a search's hit, which says why
  // it's there on one.
  under(
    t,
    id,
    words,
    color,
    {
      less = 0,
      hit = false,
      found = false,
      carded = false,
      first: lead = [],
      sign = null,
      place = "",
      pictures = 0,
      row = `doc-${id}`, // What its row lights up as.
    } = {},
  ) {
    const tail = this.tail(t, id, { place, pictures, row });
    if ((!words && !tail && !lead.length) || (this.short() && !hit)) return [];
    const tight = this.tight(),
      width = this.wordsRoom() - less,
      signed = sign ? SIGN_PX : 0,
      ends = tight ? 0 : this.tailPx({ place, pictures });
    const { first, rest, cut } = twoLines(words, typeSize.lead, width - ends, signed),
      one = this.short() || carded,
      lines = (one ? [words] : [first, rest]).filter((line, i) => line || (!i && ends));
    // A tight pane gives what kind of doc it is and what ends its line a line of their own, so its words keep theirs.
    const own =
      tight && (tail || lead.length)
        ? [
            h_flex()
              .h(22)
              .line_height(LINE_TALL)
              .items_center()
              .children(lead)
              .children(tail ? [div().ml_auto().child(tail)] : []),
          ]
        : [];
    return [
      v_flex()
        .id(`says-${id}`)
        .text_size(typeSize.lead)
        .text_color(color)
        .when(!carded && (this.short() ? Boolean(rest) : cut), (e) =>
          e.map(tipOn(t, `says-${id}`, words, { within: row })),
        )
        .children(own)
        .children(
          lines.map((line, i) =>
            h_flex()
              .h(20)
              .line_height(LINE_TALL)
              .when(!i, (e) => e.children(signIcon(t, sign).map((el) => el.mr(SIGN_PX - ICON_PX))))
              .child(this.lit(t, line, typeSize.lead, width - ends - (i ? 0 : signed), found).flex_1())
              .when(ends > 0 && !i, (e) => e.child(div().flex_none().pl(BETWEEN).child(tail))),
          ),
        ),
    ];
  }
  // What only some rows say, at the end of their second line, or null: the project, where it isn't the list's usual one, and how many
  // pictures you haven't seen, as Reads in the sidebar shows a doc that has some.
  tail(t, id, { place = "", pictures = 0, row = `doc-${id}` }) {
    if (!place && !pictures) return null;
    return h_flex()
      .flex_none()
      .gap(TAIL_GAP)
      .items_center()
      .text_size(typeSize.ui)
      .text_color(t.dim)
      .children(place ? [div().flex_none().child(place)] : [])
      .children(
        pictures
          ? [
              h_flex()
                .id(`pictures-${id}`)
                .flex_none()
                .gap(NEAR_ICON)
                .items_center()
                .map(tipOn(t, `pictures-${id}`, count(pictures, "new picture", "new pictures"), { within: row }))
                .child(svg(`${ICON}/image.svg`).size(ICON_PX).flex_none())
                .child(figures(thousands(pictures), typeSize.ui)),
            ]
          : [],
      );
  }
  // How much of the line that takes, with the space before it.
  tailPx({ place = "", pictures = 0 }) {
    const parts = [
      place && Math.ceil(wide(place, typeSize.ui) * 1.03),
      pictures && ICON_PX + NEAR_ICON + figuresPx(thousands(pictures), typeSize.ui),
    ].filter(Boolean);
    return parts.length ? BETWEEN + parts.reduce((sum, px) => sum + px, TAIL_GAP * (parts.length - 1)) : 0;
  }
  // The column before a row's words: its mark, and under that the animal of its session, which says its name and is the way to it while
  // it runs. A doc with none has nothing there, and its words start on the same edge.
  gutter(t, id, mark, { app = null, address = null, session = null } = {}, row = `doc-${id}`) {
    const icon = this.short() ? null : appIcon(app, ICON_PX, t),
      says = address ? `Go to ${session ?? "its session"}` : session || `${app?.name}, closed`;
    return v_flex()
      .w(8)
      .flex_none()
      .items_center()
      .child(div().h(22).flex_none().flex().items_center().child(mark))
      .when(Boolean(icon), (e) =>
        e.child(
          h_flex()
            .id(`from-${id}`)
            .h(20)
            .flex_none()
            .map(tipOn(t, `from-${id}`, says, address ? {} : { within: row })) // One to press has its name also before the pointer comes.
            .child(
              div()
                .flex_none()
                .opacity(address ? 1 : FADE.rests)
                .child(icon),
            )
            .when(Boolean(address), (el) =>
              el
                .cursor_pointer()
                .hover((h) => h.opacity(FADE.pressed))
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  goToSession(address);
                }),
            ),
        ),
      );
  }
  // What a row's line has for its words, before what ends it.
  lineRoom(tail, less = 0) {
    return this.wordsRoom() - less - (this.tight() ? 0 : this.tailPx(tail));
  }
  // What a wide row has for its title, past the time and what else sits beside it.
  titleRoom(doc, facts, { less = 0, kind = true, many = 0 } = {}) {
    const says = this.tagOf(doc, kind);
    return (
      this.wordsRoom() -
      less -
      distance.blocks -
      Math.max(TOOLS, textPx(facts, typeSize.ui)) -
      (says ? textPx(says, typeSize.ui) + distance.blocks : 0) -
      (many ? figuresPx(many, typeSize.ui) + distance.next : 0)
    );
  }
  // A row's title with what's beside it: its word, how many docs, the time. A tight pane cuts most titles
  // at one line, so there it takes two. `taken` is what the time and a button take of the first.
  // The word is set as the time is, so the two end on the title's line. Set another way, it was a pixel off.
  headed(t, title, { color, tag = null, many = null, right, taken, less = 0, found = false }) {
    const tight = this.tight(),
      room = this.wordsRoom() - less,
      words = (line, wide) =>
        this.lit(t, line, typeSize.body, wide, found).text_size(typeSize.body).map(textStyle.name).text_color(color);
    const { first, rest } = tight
      ? twoLines(title, typeSize.body, room / NAME_WIDER, taken)
      : { first: title, rest: "" };
    return [
      h_flex()
        .h(22)
        .gap(distance.blocks)
        .items_center()
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .gap(distance.next)
            .items_center()
            .child(words(first, room - taken - (tag ? tag.px + distance.blocks : 0)))
            .children(many ? [many] : []),
        )
        .children(tag && !tight ? [this.facts(t).child(tag.el)] : [])
        .children(right),
      ...(rest ? [h_flex().h(22).child(words(rest, room))] : []),
    ];
  }

  // A line of a search's result with the searched words marked, or just the line.
  lit(t, text, size, room, on) {
    return on
      ? withMarks(t, text, spotsIn(text, this.foundBy), { size, room, px: wide })
      : div().min_w(0).truncate().child(text);
  }

  // The project a doc is from, worked out once and again only when the docs, sessions, projects or log change. Home asks for each
  // doc's several times a draw, and with 270 docs that alone took longer than Herdr lets a draw go on.
  projectOf(doc) {
    const { entries } = this.activity.log;
    if (!this.projects || this.projects.sessions !== this.sessions || this.projects.entries !== entries) {
      const key = isMany() ? `${this.sessions.key()}${projectsKey()}` : null,
        kept = this.projects?.key === key && this.projects.entries === entries;
      this.projects = { sessions: this.sessions, entries, key, of: kept ? this.projects.of : new WeakMap() };
    }
    const { key, of } = this.projects;
    if (key === null) return null;
    if (!of.has(doc)) of.set(doc, this.findProject(doc));
    return of.get(doc);
  }
  // Its session's, else the one the log had it under, which this keeps, since the page reads only the log's last days. For the
  // rest placeDocs looks further, and one it finds nothing certain for has none.
  findProject(doc) {
    const { entries, made } = this.activity.log;
    const asKnown = (repo) => projectIn({ repo }); // The log can have it in another letter case.
    const own = this.sessionOf(doc),
      path = docPath(doc.path),
      found = (own && projectOf(own)) ?? asKnown(loggedIn(entries, made?.logged).get(path));
    this.origins ??= this.places();
    this.lookedUp ??= foundLast(); // From the first draw on, or its docs would move as the first second is up.
    if (found && this.origins.get(path) !== found) {
      this.origins.set(path, found);
      this.placing = true;
    }
    return found ?? asKnown(this.origins.get(path) ?? this.lookedUp.of.get(path));
  }
  // The docs none of that tells of are looked up in the background, by one page for all of them. What's known already stays.
  placeDocs(cx) {
    if (!this.docs?.length || !this.onScreen()) return;
    const found = localStorage.getItem(LOOKED_UP) ?? null;
    if (this.lookedUp?.text !== found) {
      this.lookedUp = foundLast();
      this.projects = null;
      cx.notify();
    }
    const hasPlace = ({ path }) => Boolean(this.origins?.has(docPath(path)) || this.lookedUp.of.has(docPath(path)));
    if (isPlacingDue(this.docs, hasPlace))
      cx.spawn(async () => {
        const places = await findPlaces();
        if (places) localStorage.setItem(LOOKED_UP, JSON.stringify(places)); // Whole, so a surer answer takes the place of an older one.
      }); // Every page reads it on its next second, this one too.
  }
  places() {
    return new Map(JSON.parse(localStorage.getItem(PLACED) ?? "[]"));
  }
  // Not in a draw, which would write it once for each doc, and with what another page has kept since.
  keepPlaces() {
    if (this.placing)
      localStorage.setItem(
        PLACED,
        JSON.stringify([...new Map([...this.places(), ...this.origins])].slice(-PLACED_MOST)),
      );
    this.placing = false;
  }
  // The sizes of what the list showed last, for its skeleton at the next start. Worked out after the draw, and only for what
  // shows before it has faded away.
  keepShape() {
    const it = this.lastList;
    this.lastList = null;
    if (!it) return;
    const { pinned, waiting, working, reading, sections } = it,
      docsOf = (docs) => docs.map((doc) => ({ docs: [doc] })),
      counted = (name, many, size) => drawnPx(name, size) + (many ? 8 + figuresPx(many, size) : 0),
      opened = (key, rows) => (this.isOpen(key) ? rows : []);
    /** @type {(Omit<ReturnType<Docs["byDays"]>[number], "body"> & { over?: object | null })[]} */
    const parts = [
      {
        key: "pinned",
        name: "Pinned",
        many: pinned.length,
        first: pinned.map(({ doc, asks, works }) => ({ docs: [doc], asks, works })),
        top: true,
      },
      { key: "waiting", name: "Still waiting", many: waiting.length, first: docsOf(waiting), asks: true, top: true },
      { key: "working", name: "In progress", many: working.length, first: docsOf(working), works: true, top: true },
      { key: "reading", name: "Unread", many: reading.length, first: docsOf(reading), top: true },
      ...sections.map((one, i) => ({
        ...one,
        over: i
          ? null
          : {
              name: drawnPx(it.over, typeSize.lead),
              chips:
                sections.length > 2
                  ? sections.map(({ name, many }) => 26 + drawnPx(name, TEXT_PX) + figuresPx(many, TEXT_PX))
                  : [],
            },
      })),
    ].filter(({ many }) => many);
    const shape = shorten({
      title: drawnPx(it.title, 100) / 100,
      says: it.says ? drawnPx(it.says, typeSize.body) : 0,
      counts: it.counts,
      cards: it.cards,
      under: it.under.map((says) => drawnPx(says, TEXT_PX)),
      parts: parts.map(
        ({ key, name, many, first, more = 0, older = 0, asks = false, works = false, top = false, over = null }) => ({
          head: counted(name, many, typeSize.lead),
          more: more && this.isOpen(key) ? counted("More", more, TEXT_PX) : 0,
          older: older && this.isOpen(key) ? counted("Older", older, TEXT_PX) : 0,
          top,
          over,
          rows: opened(key, first).map((row) => ({
            asks,
            works,
            ...row,
            day: key === `day:${name}` ? name : null,
            kind: !key.startsWith("kind:"),
          })),
        }),
      ),
    });
    const kept = JSON.stringify({
      ...shape,
      cards: shape.cards.map((doc) => this.cardShape(doc, isToday(doc) && it.recap)),
      parts: shape.parts.map((part) => ({ ...part, rows: part.rows.map((row) => this.rowShape(row)) })),
    });
    if (kept !== this.shaped) localStorage.setItem(SHAPE, (this.shaped = kept));
  }
  cardShape(doc, recap) {
    if (recap)
      return {
        ask: drawnPx(AWAY, typeSize.body),
        line: drawnPx(recap, typeSize.ui),
        button: { wide: labelWidth({}), least: ASK },
      };
    const { does, who, label } = this.actionOf(doc),
      place = inProject(this.projectOf(doc));
    const line = [doc.title, place, !(does && place) && this.dated(doc.at)]
      .filter(Boolean)
      .map((words) => drawnPx(words, typeSize.ui));
    return {
      ask: drawnPx(plain(askOf(doc)) || "Open it to see what it asks.", typeSize.body),
      line: line.reduce(
        (sum, px) => sum + px + distance.next,
        does ? drawnPx(does, typeSize.ui) + (who?.length ? ICON_PX + distance.icon : 0) : -distance.next,
      ),
      button: { wide: labelWidth({ label }), least: ASK },
    };
  }
  rowShape({ docs, folder = null, at = docs[0].at, asks, works, day, kind }) {
    const doc = folder ? faceOf(docs, state()) : docs[0],
      { line, sign } = aboutOf(doc),
      says = this.tagOf(doc, kind),
      tail = this.tailPx({ place: this.whose(doc).place, pictures: this.picturesOf(doc, works) });
    return {
      title: drawnPx(this.titled(doc, kind), typeSize.body),
      says:
        drawnPx(
          asks ? gist(doc) : works ? aboutOf(doc).stands || line : (!folder && this.newFirst(doc)) || line,
          typeSize.lead,
        ) + (sign && !asks ? SIGN_PX : 0),
      date: drawnPx(this.dated(at, day), typeSize.ui),
      dateRoom: TOOLS,
      tag: says ? drawnPx(says, typeSize.ui) : 0,
      tail: Math.max(0, tail - BETWEEN),
    };
  }
  // Whose a doc is: its session's `name`, unless the title says it, its harness and address, and `place`, the project where a row says it.
  // Most rows are of one project, which goes without saying (`usual`). One that needs you says it either way.
  whose(doc) {
    const own = this.sessionOf(doc),
      session = own ? called(own.name, own.address) : null,
      project = this.projectOf(doc);
    return {
      name: (own && beside(doc, own.name) && beside(doc, session)) || null,
      session,
      place: this.keptNow && needsYou(doc, this.keptNow) ? placeSaid(project) : inProject(project, false, this.usual),
      app: this.harnesses.of(doc, own),
      address: own?.address ?? null,
    };
  }
  // How many pictures a row says are new: none on one you've read, and all of them on one you never opened.
  picturesOf(doc, works = false) {
    return works || looksOf(doc, this.keptNow ?? state()) !== "read" ? picturesNew(doc) : 0;
  }

  // The rows of Pinned, as `leaving` in motion.js has them: the docs you pinned, in the order you did, less those whose card is up. Under a
  // pointer it's as it was, since each one that comes or goes moves all the rows under it. One of no known project shows with any picked.
  pinned(of, carded, cx) {
    const all = new Map(this.pins.size ? (this.docs ?? []).map((doc) => [doc.key, doc]) : []),
      now = here([...this.pins].map((key) => all.get(key)).filter(Boolean), of).filter((d) => !carded.has(d.key)),
      drawn = this.pinsDrawn,
      project = onlyProject(),
      changed = drawn && (drawn.size !== now.length || now.some((d, i) => d.key !== this.pinsLast[i].key)),
      stood = changed && this.pinsProject === project && this.resting.held(),
      // Only what was pressed here moves under the pointer. Changes from other pages still wait.
      { pinsHere } = this,
      docs = stood
        ? this.pinsLast.filter((d) => !carded.has(d.key) && !pinsHere.has(d.key)).map((doc) => all.get(doc.key) ?? doc)
        : now;
    this.pinsProject = project;
    if (stood) docs.push(...now.filter((d) => pinsHere.has(d.key)));
    this.pinsLast = docs;
    this.pinsHere = new Set();
    // What comes in while the list is up eases in: the first one with its heading, and any other by itself.
    if (drawn && docs.length && !drawn.size) this.motion.fold("pinned-part-pinned", true, cx);
    else if (drawn) for (const { key } of docs) if (!drawn.has(key)) this.motion.fold(`pinned-${key}`, true, cx);
    this.pinsDrawn = this.docs && new Set(docs.map((d) => d.key));
    return this.motion.leaving("pinned", docs, cx, { done: () => false });
  }

  // The docs of the agents that run now, the last saved first. One at rest since before yesterday isn't on its doc any more.
  inProgress(docs) {
    const live = new Map(terminals().map((k) => [k.address, k])),
      on = new Set(
        (toldKept(PLANS) ?? [])
          .filter(({ address, at }) => live.has(address) && (asksNow(at) || BUSY.has(live.get(address).status)))
          .map(({ path }) => path),
      );
    return docs
      .filter((doc) => on.has(doc.path) && !["Applied", "Paused"].includes(doc.verdict?.label))
      .sort((a, b) => b.at - a.at);
  }
  // Where a doc's work stands, in a word, which the sidebar tells (shared/stages.js), or null.
  stageOf(doc) {
    return stageSays(toldKept(STAGES)?.[doc.path]);
  }
  // The one word a row has before its time, or null (Tommy, 12/31: the colored chips were too much in the middle). While its work is under way
  // that's the stage. Else it's what the doc is, but most are plans, so a plan says nothing, and nothing says it under a heading that does,
  // where `kind` is false.
  tagOf(doc, kind = true) {
    const stage = this.stageOf(doc);
    if (stage && stage !== stageSays("merged")) return stage;
    const { id, one } = aboutOf(doc).kind;
    return kind && id !== "plan" ? one : null;
  }
  // That word as { el, px }, as quiet as the time, or null.
  tag(/** @type {Drawn} */ t, doc, quiet = false, kind = true) {
    const says = this.tagOf(doc, kind);
    if (!says) return null;
    const el = div()
      .flex_none()
      .text_size(typeSize.ui)
      .text_color(quiet ? lookOf(t).faint : t.dim)
      .child(says);
    return { el, px: textPx(says, typeSize.ui) };
  }

  // A worker's report is titled "Report: nav", and beside that word, or under its kind's heading, it would be said twice.
  titled(doc, kind = true) {
    if (isToday(doc)) return "Today"; // The day it's about is in its own heading.
    const isSaid = !kind || this.tagOf(doc) === aboutOf(doc).kind.one;
    return isSaid && isReport(doc) ? doc.title.slice("Report: ".length) : doc.title;
  }

  // Resting on a row shows only what the row couldn't: who works on it, all of a line that was cut, what came since you read it or else its first
  // points, and how long it is. The time is in the row, and so is its kind or its stage. `room` is what the line had for its words. It stands
  // beside the list, so it covers no row and no heading, and each waits for the pointer to rest, so going down the list opens none.
  carded(t, id, doc, row, says, { at = doc.at, kind = true, room, titleRoom }) {
    const beside = this.cardBeside(),
      width = beside ?? Math.min(CARD, this.across().column);
    const card = () => {
      const { points, about } = aboutOf(doc),
        tight = this.tight(),
        title = this.titled(doc, kind),
        cutTitle = tight
          ? twoLines(title, typeSize.body, this.wordsRoom() / NAME_WIDER, 90).cut
          : wide(title, typeSize.body) > titleRoom;
      // The row has the first words of a long line, so the card has all of it.
      const full =
          [gist(doc), ...(this.newsOf(doc)?.rows ?? []), ...points, about].find(
            (words) => words && brief(words).toLowerCase() === says.toLowerCase(),
          ) ?? says,
        isCut = this.short() || full.length > says.length || wide(says, typeSize.lead) > room,
        { app, address, session } = this.whose(doc),
        place = inProject(this.projectOf(doc), true),
        who = session ? [session, place].filter(Boolean).join(" ") : "",
        icon = appIcon(app, ICON_PX, t),
        { verdict } = doc,
        // A finished ask's own words are over, and whose it is, is in the line over this.
        stands = verdict?.kind === "needs" || WITH_HQ.test(gist(doc)) ? "" : gist(doc),
        whole = isCut ? full : "";
      const over = `${says} ${whole}`.toLowerCase(),
        isSaid = (words) => over.includes(brief(words).toLowerCase());
      const news = this.newsOf(doc),
        isNews = Boolean(news) && says === this.newFirst(doc),
        summary = isNews && !isSaid(aboutOf(doc).line) ? aboutOf(doc).line : "",
        listed = news ? news.rows : points.length > 1 ? points : [about],
        words = listed.filter((point) => point && !isSaid(point)).slice(0, POINTS),
        dotted = news || points.length > 1;
      const picture = this.smallPicture(t, id, doc, width),
        round = lookOf(t).corner;
      const read = readAt(doc),
        ends = [
          [this.lasts(doc), !who && place].filter(Boolean).join(", "),
          ...(tight ? datesOf(at, read) : read ? datesOf(at, read).slice(1) : []),
        ];
      return new CardParts({
        long: cutTitle && tooLong(title, TEXT, width),
        top:
          cutTitle || who
            ? v_flex()
                .gap(distance.near)
                .when(cutTitle, (e) =>
                  e.child(
                    div()
                      .map(textStyle.title)
                      .child(selectable(`${id}-title`, title)),
                  ),
                )
                .when(Boolean(who), (e) =>
                  e.child(
                    h_flex()
                      .gap(NAME_GAP)
                      .items_center()
                      .text_color(t.muted)
                      .children(
                        icon
                          ? [
                              div()
                                .flex_none()
                                .when(!address, (e) => e.opacity(FADE.rests))
                                .child(icon),
                            ]
                          : [],
                      )
                      .child(div().min_w(0).truncate().child(who)),
                  ),
                )
            : null,
        body: [
          stands &&
            !isSaid(stands) &&
            div()
              .map(textStyle.name)
              .child(selectable(`${id}-stands`, stands)),
          whole && div().child(selectable(`${id}-whole`, whole)),
          summary && div().child(selectable(`${id}-summary`, summary)),
          news && words.length > 0 && div().text_color(t.unread).child(news.label),
          ...words.map((point, i) =>
            h_flex()
              .items_start()
              .gap(distance.next)
              .when(Boolean(dotted), (e) => e.child(div().size(4).mt(8).flex_none().rounded(2).bg(t.dim))) // In the middle of a line of 20.
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .child(selectable(`${id}-point-${i}`, dotted ? brief(point) : point)),
              ),
          ),
          picture &&
            div()
              .flex_none()
              .w(picture.wide)
              .h(picture.shows)
              .relative()
              .overflow_hidden()
              .child(image(picture.path).w(picture.wide).h(picture.high))
              // Herdr cuts a picture off along straight lines, so the card's color is drawn over its corners.
              .child(
                div()
                  .absolute()
                  .left(-round)
                  .top(-round)
                  .w(picture.wide + 2 * round)
                  .h(picture.shows + 2 * round)
                  .rounded(2 * round)
                  .border(round)
                  .border_color(t.popover),
              ),
        ],
        foot: v_flex().text_color(t.dim).children(ends),
      });
    };
    // A row that slid under a still pointer opens nothing: the pointer has to come to it.
    if (this.hushed) return div().id(`row-${id}`).flex_none().child(row);
    return this.cards.card(id, t, row, card, { width, beside: beside !== null });
  }
  // A doc's first picture for its card, as wide as the card and cut to its top `shows` pixels, since a tall one drawn whole is a strip
  // nobody can read. As { path, wide, high, shows }, or null with none or while it's read. One that comes late is in the
  // next card, since this one would grow under the pointer.
  smallPicture(t, id, doc, width) {
    const first = this.firstPicture(doc),
      held = first < 0 ? null : this.heldImage(doc, first),
      ready = held && !held.reading && held.path && held.size ? held : null,
      its = forTheme(this.cards.asOpened(id, doc.key, ready), t);
    if (!its?.path) return null;
    const { wide, high } = fitIn(its.size, width - 2 * CARD_IN, Infinity);
    return { path: its.path, wide, high, shows: Math.min(high, SMALL_PICTURE) };
  }
  // How wide a card beside the list can be: the widest there's room for at its right, or else at its left, over whatever is there, or null
  // in a window with room at neither, where it opens over its row. The row the pointer was on last says where the list is.
  cardBeside() {
    const box = unzoomed(this.cards.near?.box);
    if (box) {
      const room = windowRoom(),
        fits = (px) => Object.values(cardWidth).findLast((width) => width + CARD_GAP <= px);
      this.sideWidth = fits(room.right - box.x - box.width) ?? fits(box.x - room.left) ?? null;
    }
    return this.sideWidth;
  }
  // What came in a doc since you read it, the newest first, as { label, rows }, or null.
  newsOf(doc) {
    const read = lastRead(doc);
    if (!read || statusOf(doc, state()) !== "changed") return null;
    // Every draw of the list asks, and telling a doc's updates apart takes longer than a row has.
    const { lines } = this.versions,
      known = this.newsIn.get(doc);
    let rows = known?.read === read && known.lines === lines ? known.rows : null;
    if (!rows) {
      const { all } = this.versions.make(doc, { result: "", read, isNews: false });
      rows = all.filter(({ at, words }) => at > read && !isDoing(words)).map(({ words }) => plain(words));
      this.newsIn.set(doc, { read, lines, rows });
    }
    return rows.length ? { label: `New since you read it ${whenIn(read).replace(/^(?=\d)/, "at ")}`, rows } : null;
  }

  // The newest of those that makes sense by itself, which its row says in place of the summary you've read, or "".
  newFirst(doc) {
    const says = this.newsOf(doc)?.rows.find(standsAlone);
    return says ? brief(says) : "";
  }

  // A task's docs as one row, named for the doc that says what it's about, with all of them under it once it's open.
  folder(t, { folder, docs, at }, day) {
    const open = this.unfolded.has(folder),
      { pad, text } = this.rowEdge(),
      id = `folder-${folder}`,
      face = faceOf(docs, state());
    return v_flex()
      .child(
        this.rowViews.row(t, id, (t) => this.folderRow(t, { folder, docs, at, face }, day, open), {
          look: this.lookOfRow(id, [face, ...docs], at, day, open, this.isQuiet(docs)),
          tall: ROW_TALL,
        }),
      )
      .children(
        this.motion.folded(
          folder,
          open,
          () => [
            v_flex()
              .pl(text - pad)
              .pb(distance.next)
              .gap(distance.set)
              .children(docs.map((d) => this.line(t, d, { inside: true, day }))),
          ],
          2,
        ),
      );
  }
  // Nobody has had one of these on screen yet, so their folder's row doesn't look read either.
  isQuiet(docs) {
    return !docs.some((doc) => isUnopened(doc, this.keptNow));
  }
  folderRow(t, { folder, docs, at, face }, day, open) {
    const { pad, gap } = this.rowEdge(),
      quiet = this.isQuiet(docs),
      { line: says, sign } = aboutOf(face);
    const who = this.whose(face),
      ends = { place: who.place, pictures: this.picturesOf(face) },
      facts = this.dated(at, day),
      tag = this.tag(t, face, quiet),
      over = `folder-${folder}`;
    const row = rowFrame(lit(t, `folder-${folder}`, h_flex()), { pad, gap })
      .on_hover(this.hoveringDoc(over, face))
      .cursor_pointer()
      .on_click(() => this.activity.onPage((cx) => this.fold(folder, cx)))
      .child(this.gutter(t, folder, this.arrow(t, `arrow-${folder}`, open, 22), who, over))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .children(
            this.headed(t, this.titled(face), {
              color: quiet ? t.muted : t.foreground,
              tag,
              taken: 90,
              // How many docs, as the headings say it, since the word would repeat down the list.
              many: this.facts(t)
                .id(`many-${folder}`)
                .child(figures(thousands(docs.length), typeSize.ui)),
              right: [this.dateOrTools(t, face, over, this.facts(t).child(facts), { main: true })],
            }),
          )
          .children(
            this.under(t, folder, says, quiet ? lookOf(t).faint : t.muted, {
              ...ends,
              carded: true,
              sign,
              row: `folder-${folder}`,
              first: tag && this.tight() ? [tag.el] : [],
            }),
          ),
      );
    return open
      ? row
      : this.carded(t, `folder-${folder}`, face, row, says, {
          at,
          room: this.lineRoom(ends) - (sign ? SIGN_PX : 0),
          titleRoom: this.titleRoom(face, facts, { many: docs.length }),
        });
  }

  // From its row, which moves at the press, as a mark on it shows at once. In a search, or a folder with more in it, it stays.
  pinHere({ key }) {
    this.pin(key, !this.pins.has(key));
    this.pinsHere.add(key);
    this.cards.startsOver();
  }

  // The end of a row: when it changed, and in its place under the pointer a button that pins the doc and one that copies its link. Their
  // tooltips open under them, over the row's own second line and not what's above it. One pinned on another page has its pin
  // until it moves to Pinned, once the pointer has left the list.
  dateOrTools(t, doc, row, date, { main = false, moves = true } = {}) {
    const over = this.over === row || this.copies.copied === `row-${row}`,
      waits = moves && this.pins.has(doc.key) && !this.pinsUp.has(doc.key),
      tip = main ? "Copy a link to its main doc" : undefined;
    return h_flex()
      .flex_none()
      .relative()
      .min_w(TOOLS)
      .justify_end()
      .child(date.opacity(over || waits ? 0 : 1))
      .when(over || waits, (e) =>
        e.child(
          h_flex()
            .absolute()
            .top(1)
            .right(-4)
            .when(!isToday(doc), (e) => e.child(this.pinButton(t, doc, row, main)))
            .when(over, (e) => e.child(this.copyDoc(t, doc, "row", { tip, id: row, below: true }))),
        ),
      );
  }
  pinButton(t, doc, row, main) {
    const id = `pin-row-${row}`,
      kept = this.pins.has(doc.key),
      says = kept ? "Unpin" : "Pin";
    return shortButton(t, id, SMALL, { color: kept ? t.muted : t.dim })
      .accessibility_label(main ? `${says} its main doc` : says)
      .map(tipOn(t, id, main ? `${says} its main doc` : says, { below: true }))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.activity.onPage(() => this.pinHere(doc));
      })
      .child(swap(t, `${id}-icon`, kept, `${ICON}/pin.svg`, `${ICON}/pin-fill.svg`, ICON_PX));
  }

  // From a doc's menu in the list. The row stays until the pointer is off it, so the next one doesn't slide under it.
  markHere(doc, done) {
    if (done) this.marked.add(doc.key);
    else this.marked.delete(doc.key);
    setDone(doc, done);
  }

  // What a right click on a doc in the list offers, so nothing it does is only under a moving pointer.
  menus() {
    return [this.pictures.menu, this.rowMenu];
  }
  askRow(doc, e, cx) {
    const asking = needsYou(doc, state()),
      done = doc.verdict?.kind === "needs";
    this.cards.reset();
    this.rowMenu.ask(
      [
        asking || done
          ? {
              id: "row-done",
              label: asking ? "Mark as done" : "Mark as not done",
              action: () => {
                this.markHere(doc, asking);
                this.resting.here.add("lists");
              },
            } // The pointer is back on the list, and Herdr only says so once it moves.
          : !isToday(doc) && {
              id: "row-read",
              label: looksOf(doc, state()) === "read" ? "Mark as unread" : "Mark as read",
              action: () => {
                this.toggleRead(doc);
                this.resting.here.add("lists");
              },
            },
        !isToday(doc) && {
          id: "row-pin",
          label: this.pins.has(doc.key) ? "Unpin" : "Pin",
          action: () => {
            this.pinHere(doc);
            this.resting.here.add("lists");
          },
        },
        this.linkRow(doc),
      ].filter(Boolean),
      e,
      cx,
    );
  }
  linkRow(doc) {
    const link = pageLink(doc.title, doc.path);
    return { id: "row-link", label: "Copy link", action: (cx) => cx.write_to_clipboard(link) };
  }

  // The small words at the end of a row's title, down onto its baseline.
  facts(t) {
    return div().flex_none().pt(1).text_size(typeSize.ui).text_color(t.dim); // Measured in the window: at 4 it stood 2px under.
  }

  // The arrow of a row that opens in place, in the column the marks hang in.
  arrow(t, id, open, tall) {
    return div()
      .w(8)
      .h(tall)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .text_color(t.dim)
      .child(foldArrow(t, id, open, { size: ICON_PX }));
  }

  // Old ones pile up, and clearing them one by one is the chore. They fold away into one line that says so, with Undo
  // right after its words, far from where the button was. `rows` are what the section showed, to draw as it folds.
  markWaiting(rows, cx) {
    const docs = rows.filter((doc) => needsYou(doc, state()));
    setAllDone(docs, true);
    this.cleared = { asks: new Map(docs.map((doc) => [doc.key, doc.verdict.text])), rows };
    this.marked.clear();
    this.motion.forget("older");
    this.motion.forget("section");
    this.motion.fold("waiting", false, cx);
  }
  unmarkWaiting(cx) {
    // One saved with another ask since, or settled again, isn't this press's any more.
    const { asks } = this.cleared,
      { done } = state();
    setAllDone(
      [...asks]
        .filter(([key, ask]) => done[key] === ask && this.doc(key)?.verdict?.text === ask)
        .map(([key]) => this.doc(key)),
      false,
    );
    this.cleared = null;
    this.back = Date.now();
    this.motion.fold("waiting", true, cx);
  }
  clearedLine(t) {
    const { pad, gap } = this.rowEdge(),
      check = svg(`${ICON}/check.svg`).size(ICON_PX).flex_none().text_color(t.finished);
    return h_flex()
      .id("waiting-cleared")
      .py(distance.ends)
      .gap(gap)
      .px(pad)
      .items_center()
      .child(div().w(8).h(20).flex_none().flex().items_center().justify_center().child(check))
      .child(
        h_flex()
          .h(20)
          .gap(distance.near)
          .items_center()
          .text_size(typeSize.lead)
          .map(textStyle.label)
          .text_color(t.muted)
          .child(`${count(this.cleared.asks.size, "doc", "docs")} marked as done`)
          .child(
            div()
              .relative()
              .top(1)
              .child(
                this.button(t, "waiting-undo", "Undo", (cx) => this.unmarkWaiting(cx), null, true).text_color(
                  t.foreground,
                ),
              ),
          ),
      );
  }

  // A heading that folds what's under it, with how many that is. `tint` colors its name and `lit` its count, and
  // `tool` is a button for all of them, at its far end while they show. `dot` is a red one, for rows folded away that need you.
  foldable(
    t,
    key,
    name,
    many,
    rows,
    { strong = true, tint = t.foreground, count = t.dim, tool = null, dot = false } = {},
  ) {
    const open = this.isOpen(key),
      size = strong ? typeSize.lead : typeSize.ui,
      { pad, gap } = this.rowEdge();
    return [
      v_flex()
        .child(
          lit(t, `more-${key}`, h_flex())
            .py(distance.ends)
            .gap(gap)
            .px(pad)
            .items_center()
            .cursor_pointer()
            // The second press of a double click on Undo lands here, once the heading is back under it.
            .on_click((_e, cx) => {
              if (Date.now() - this.back > TWICE) this.fold(key, cx);
              cx.notify();
            })
            .child(this.arrow(t, `arrow-${key}`, open, 20))
            .child(
              h_flex()
                .h(20)
                .gap(distance.next)
                .items_center()
                .text_size(size)
                .when(strong, textStyle.section)
                .when(!strong, textStyle.group)
                .text_color(tint)
                .child(div().child(name))
                .children(dot && !open ? [div().size(8).flex_none().rounded_full().bg(t.needs)] : [])
                .children(many ? [div().text_color(count).child(figures(many, size))] : []),
            )
            .children(tool && open ? [div().ml_auto().mt(-3).mb(-5).mr(-9).child(tool)] : []), // 28 in a line of 20, a pixel up by eye, with its icon ending on the line.
        )
        .children(this.motion.folded(key, open, rows, 2)),
    ];
  }
  // The rest of a long section, folded, quieter than a section's own heading.
  rest(t, key, name, many, rows) {
    return many ? this.foldable(t, key, name, many, rows, { strong: false, tint: t.dim }) : [];
  }
  isOpen(key) {
    return opensFirst(key) ? !this.unfolded.has(`shut:${key}`) : this.unfolded.has(key);
  }

  // Everything that isn't already above, as { key, name, many, body }: a day at a time with each task as one
  // row, or by what kind of doc it is. Either way recent docs show and older ones are folded with their count.
  // None of those needs anyone or is unread, since such a doc leads the page however old it is.
  /** @returns {{ key: string, name: string, many: number, first: { docs: any[], at?: number }[], body: import("gpui-kit").NativeElement[], asks?: boolean, works?: boolean, top?: boolean, over?: unknown, kind?: object, more?: number, older?: number }[]} */
  byDays(t, days) {
    return days.map(([name, rows]) => {
      const key = `day:${name}`,
        docsIn = (rows) => rows.reduce((sum, row) => sum + row.docs.length, 0),
        many = docsIn(rows),
        [first, rest] = newest(rows, IN_DAY),
        draw = (row) => (row.folder ? this.folder(t, row, name) : this.line(t, row.docs[0], { day: name }));
      return {
        key,
        name,
        many,
        first,
        body: this.foldable(t, key, name, many, () => [
          ...first.map(draw),
          ...this.rest(t, `rest:${name}`, "Earlier", docsIn(rest), () => rest.map(draw)),
        ]),
      };
    });
  }
  dayHead(t, name, many) {
    return h_flex()
      .pl(this.rowEdge().text)
      .pb(distance.near)
      .gap(distance.next)
      .text_size(typeSize.ui)
      .map(textStyle.label)
      .text_color(t.dim)
      .child(div().child(name))
      .child(div().child(figures(many, typeSize.ui)));
  }
  /** @returns {ReturnType<Docs["byDays"]>} */
  byKinds(t, docs) {
    const sorted = [...docs].sort((a, b) => b.at - a.at),
      line = (d) => this.line(t, d, { kind: false });
    return KINDS.map((kind) => [kind, sorted.filter((d) => aboutOf(d).kind === kind)])
      .filter(([, of]) => of.length)
      .map(([kind, of]) => {
        const recent = byDay(of)
            .filter(([name]) => RECENT.includes(name))
            .flatMap(([, some]) => some),
          [first] = newest(recent.length ? recent : of, IN_KIND),
          more = recent.slice(first.length),
          older = of.slice(first.length + more.length),
          key = `kind:${kind.id}`;
        return {
          key,
          name: kind.many,
          many: of.length,
          kind,
          first: first.map((doc) => ({ docs: [doc] })),
          more: more.length,
          older: older.length,
          body: this.foldable(
            t,
            key,
            kind.many,
            of.length,
            () => [
              ...first.map(line),
              ...this.rest(t, `rest:${key}`, "More", more.length, () => more.map(line)),
              ...this.rest(t, `older:${kind.id}`, "Older", older.length, () =>
                byDay(older).flatMap(([name, some]) => [
                  v_flex()
                    .pt(distance.next)
                    .child(this.dayHead(t, name, some.length)),
                  ...some.map(line),
                ]),
              ),
            ],
            { tint: inkOf(t, kind) },
          ),
        };
      });
  }

  // One quiet line of names with their counts, each a button: the sections below, to go to one, or the
  // kinds a search found, to keep only one. A kind has its color, and an unpicked one steps back.
  chips(t, name, all, onPick, picked = null) {
    return h_flex()
      .id(name)
      .flex_wrap()
      .gap(distance.icon)
      .children(
        all.map(({ id, label, many, kind }) => {
          const on = picked === id,
            back = picked !== null && !on,
            hue = kind && hueOf(t, kind.color);
          return lit(t, `${name}-${id}`, h_flex(), on ? { color: NO_FILL } : kind ? { color: `${hue}24` } : more(t))
            .h(ROW)
            .px(buttonSide.words)
            .gap(distance.icon)
            .flex_none()
            .items_center()
            .cursor_pointer()
            .text_size(TEXT_PX)
            .map(textStyle.button)
            .bg(kind ? `${hue}${on ? "38" : "14"}` : on ? t.selected : t.hover)
            .text_color(kind ? inkOf(t, kind, back) : t.foreground)
            .on_click((_e, cx) => {
              onPick(id, cx);
              cx.notify();
            })
            .child(label)
            .child(
              div()
                .text_color(on ? t.muted : t.dim)
                .child(figures(many, TEXT_PX)),
            );
        }),
      );
  }
  // Goes to a section of the list, open, in one step: each step of a slide draws every row again, too slowly to look smooth.
  // It opens at once, since one still growing couldn't reach the top.
  goTo(key, cx) {
    const at = this.sections.indexOf(key),
      scroll = this.scrolls.get("list"),
      opened = at > 0 && !this.isOpen(key);
    if (opened) {
      this.fold(key);
      cx.notify();
    }
    if (at >= 0)
      cx.spawn(async (cx) => {
        if (opened) await cx.sleep(60);
        if (this.here() === null)
          await this.glide.to(
            scroll,
            () => ({
              item: this.sections.length + 1,
              tops: topsOf(this.sections.map((_key, i) => this.listed.get(i))),
              at,
            }),
            cx,
            { atOnce: true },
          );
      });
  }

  // How many rows of the list are on screen at most, or all of them where it isn't at its top, since any of them can be then.
  // On a busy computer all of them at once would take longer than Herdr lets a draw go on. Keep search hits in sight even when
  // they're new and don't have views yet.
  rowsInSight() {
    const at = this.scrolls.get("list")?.offset().y ?? 0;
    if (at !== 0 || !(this.height > 0)) return this.query.trim() ? { full: () => false } : {}; // Nothing it found goes away.
    return { most: Math.ceil(this.height / ROW_LOW), full: () => !this.query.trim() && this.motion.spent >= ROWS_MS };
  }
  // A doc's row, in a view of its own, so the pointer over it draws that row and not the list. What a press on it does is the
  // page's, through `onPage`, as the row's `cx` redraws the row alone.
  line(t, doc, how = {}) {
    // A hit keeps its view between letters, but its highlighted words can change on every key.
    /** @type {{ asks?: boolean, hit?: object | null, day?: string, works?: boolean }} */
    const { asks = false, hit = null, ...rest } = how,
      id = `doc-${doc.key}`,
      kept = this.keptNow;
    if (hit) this.rowViews.prepare(id);
    const look = hit
      ? null
      : this.lookOfRow(
          id,
          [doc],
          doc.at,
          rest.day,
          asks,
          rest,
          looksOf(doc, kept),
          this.picturesOf(doc, rest.works),
          needsYou(doc, kept),
          this.answers.asking(doc),
          this.repliedOn(doc),
          this.newFirst(doc),
        );
    return this.rowViews.row(t, id, (t) => this.lineIn(t, doc, how), { look, tall: ROW_TALL });
  }
  // All that a row's looks come from but its colors, so one that didn't change isn't drawn again with the list. None for one with
  // its card up, whose words can change meanwhile. `docs` starts with the one it's named for.
  lookOfRow(id, docs, at, day, ...more) {
    if (this.cards.holds(id)) return null;
    return JSON.stringify([
      docs.map(numberOf),
      this.stageOf(docs[0]),
      this.whose(docs[0]),
      this.dated(at, day),
      this.across().column,
      this.tight(),
      this.short(),
      Boolean(this.hushed),
      this.copies.copied === `row-${id}`,
      this.pins.has(docs[0].key) && [this.pinsUp.has(docs[0].key)],
      more,
    ]);
  }
  // The last thing answered under your comments there, till you've seen it.
  repliedOn(doc) {
    const last = newReplies()[doc.key]?.at(-1);
    return last && `New reply: ${neat(plain(last.text.split("\n")[0]))}`;
  }
  // `inside` is for one under its own folder, which is indented, and `day` is the heading it's under.
  // `works` is for one an agent is still on, which says where that stands. One nobody has opened never looks read.
  lineIn(t, doc, { asks = false, hit = null, inside = false, day = null, kind = true, works = false } = {}) {
    const kept = this.keptNow,
      asking = needsYou(doc, kept),
      done = asks && !asking,
      status = looksOf(doc, kept),
      id = doc.key,
      quiet = done || (status === "read" && !asks && !works && !isToday(doc)),
      { pad, gap, text } = this.rowEdge();
    const carded = !hit && !asks,
      who = inside ? {} : this.whose(doc),
      found = hit?.place(this.linesNow),
      place = found === undefined && hit ? NO_WORDS : found?.says,
      says =
        place ||
        this.repliedOn(doc) ||
        (asking || asks
          ? gist(doc)
          : works
            ? aboutOf(doc).stands || aboutOf(doc).line
            : this.newFirst(doc) || aboutOf(doc).line),
      less = inside ? text - pad : 0,
      ends = { place: inside ? "" : who.place, pictures: this.picturesOf(doc, works) },
      sign = says && says === aboutOf(doc).line ? aboutOf(doc).sign : null;
    const facts = this.dated(doc.at, day),
      tag = this.tag(t, doc, quiet, kind);
    const row = rowFrame(lit(t, `doc-${id}`, h_flex()), { pad, gap })
      .on_hover(this.hoveringDoc(`doc-${id}`, doc))
      .cursor_pointer()
      .on_click(() =>
        this.activity.onPage((cx) => {
          if (hit) this.openFound(hit, cx, true);
          else this.turn(1, doc.key, cx);
        }),
      )
      .on_mouse_down("right", (e) => this.activity.onPage((cx) => this.askRow(doc, e, cx)))
      .child(this.gutter(t, id, this.mark(t, doc, status, id, asks || asking), who))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .children(
            this.headed(t, this.titled(doc, kind), {
              color: quiet ? t.muted : t.foreground,
              tag,
              less,
              found: hit,
              taken: 66,
              right: [
                this.dateOrTools(
                  t,
                  doc,
                  `doc-${id}`,
                  (carded ? this.facts(t) : this.timed(t, this.facts(t), `when-${id}`, doc.at, `doc-${id}`)).child(
                    facts,
                  ),
                  { moves: !hit },
                ),
              ],
            }),
          )
          .children(
            this.under(t, id, says, quiet || hit ? lookOf(t).faint : t.muted, {
              less,
              hit: Boolean(place),
              found: hit,
              ...ends,
              carded,
              sign,
              first: tag && this.tight() ? [tag.el] : [],
            }),
          ),
      );
    return carded
      ? this.carded(t, `doc-${id}`, doc, row, says, {
          room: this.lineRoom(ends, less) - (sign ? SIGN_PX : 0),
          kind,
          titleRoom: this.titleRoom(doc, facts, { less, kind }),
        })
      : row;
  }

  // Where things stand, as one bar the search box's width, in the colors of the rows' dots: what
  // needs you and what is unread. Each part is as long as its share, and never too short to see.
  // The title has the first one's number, so the words under the bar have the other.
  dayBar(t, { needs, unread }, width) {
    const parts = [
      ["needs", needs, t.needs],
      ["unread", unread, t.unread],
    ];
    // Set in pixels, since a share of the room can't slide to its new length.
    const all = needs + unread,
      spare = width - 2 * (parts.length - 1) - 6 * parts.length;
    let left = 0;
    const spots = parts.map(([, n]) => {
      const spot = { left, wide: 6 + spare * (n / all) };
      left += spot.wide + 2;
      return spot;
    });
    return v_flex()
      .id("day")
      .pt(5) // UNDER_COUNTS counts it.
      .child(
        div()
          .relative()
          .w(width)
          .h(16)
          .children(
            parts.map(([is, , color], i) =>
              div()
                .id(`day-${is}`)
                .absolute()
                .top(0)
                .h(16)
                .flex()
                .items_center()
                .left(spots[i].left)
                .w(spots[i].wide)
                .when(!isStill(), (e) => e.transition("left", DRIFT).transition("width", DRIFT))
                .child(div().w_full().h(6).rounded(3).bg(color)),
            ),
          ),
      )
      .child(
        h_flex()
          .gap(distance.near)
          .text_size(typeSize.small)
          .line_height(SMALL_TALL)
          .text_color(t.muted)
          .child(div().map(textStyle.emphasis).text_color(t.unread).child(String(unread)))
          .child("unread"),
      );
  }
  list(t, cx) {
    this.pins = new Set(keptTabs());
    this.keptSeen = localStorage.getItem("tabs.kept") ?? null;
    // Its rows go by this one too, since working it out goes through every doc.
    // A hit can need another draw after the list's own cx has expired.
    this.linesNow = linesFor(() => this.activity.onPage(() => {}), this.linesNow);
    // The next letter can find a whole new first page, including the two extra rows `newest` leaves unfolded.
    this.rowViews.reserve = Math.min(this.docs?.length ?? 0, IN_DAY + 2);
    const kept = (this.keptNow = this.kept()),
      now = groupDocs(this.docs ?? [], kept),
      searching = Boolean(this.query.trim()),
      of = (doc) => this.projectOf(doc),
      ours = (docs) => here(docs, of),
      asking = ours(now.needs),
      unread = ours(now.updated),
      away = searching ? null : saysElsewhere(now.needs, of),
      needs = searching ? [] : asking,
      updated = searching ? [] : unread,
      listed = searching ? [] : this.docsHere().filter((doc) => !isToday(doc));
    if (!searching)
      this.usual = usualIn(
        this,
        "docs",
        [...listed]
          .sort((a, b) => b.at - a.at)
          .slice(0, USUAL_OF)
          .map(of),
      );
    // One dealt with shows its check, then folds away once the pointer is off the list, or a click on a row under it could open the next one.
    // One that only moved on, like an ask that grew old or gave its place to a new one, goes at once.
    const settled = {
      done: (doc) => (this.docs ?? []).some((d) => d.key === doc.key && !needsYou(d, kept) && !isAtRest(d)),
      held: (doc) => (now.needs.some((d) => d.key === doc.key) ? 0 : this.resting.held()),
      all: true,
    };
    // What was asked today or yesterday is large; older asks take a line each, so today's work stays
    // in view, and the title counts them only when nothing newer asks, as Home does. Until the last card has folded away the page still counts it, so the all clear comes after it, but not
    // for as long as the pointer keeps that card there.
    const recent = asking.filter((d) => asksNow(askedAt(d))),
      olds = asking.length - recent.length,
      hidden = now.needs.length > asking.length,
      fresh = searching ? [] : recent,
      { shown: first, more: folds } = cardsUnder(
        this.resting,
        this.motion,
        "needs",
        fresh,
        { short: this.short(), tall: this.height >= TALL },
        this.allNeeds,
      ),
      cards = searching ? [] : this.motion.leaving("needs", first, cx, settled),
      solid = cards.find(({ done }) => !done)?.item, // The one whose button leads.
      page = !searching && this.doc(TODAY),
      recap =
        page &&
        !needsYou(page, kept) &&
        !cards.some(({ item }) => isToday(item)) &&
        this.resting.keep("today-away", this.todayPage.news(page).preview),
      all = {
        ...now,
        updated: unread, // Of the picked project, even during a search.
        needs: recent.length || !cards.length || cards.every(({ waited }) => waited) ? recent : [cards.at(-1).item],
      };
    const { left, column } = this.across(),
      { pad, gap } = this.rowEdge(),
      short = this.short();
    const title = this.error
      ? "Couldn't read your docs"
      : !this.docs
        ? ""
        : !this.docs.length
          ? "No docs yet"
          : all.needs.length
            ? count(all.needs.length, "doc needs you", "docs need you")
            : olds
              ? count(olds, "older doc is waiting", "older docs are waiting")
              : hidden
                ? noneHere()
                : "Nothing needs you";
    const says =
      this.error ??
      (!this.docs
        ? ""
        : !this.docs.length
          ? "Plans and reports your agents write show up here."
          : all.needs.length || olds || hidden || cards.length || recap
            ? ""
            : this.cheer() || (all.updated.length ? "" : "You're all caught up.")); // The bar or Unread's heading has the count.
    // Green once nothing needs you. While something does, its card has the red, and that's enough.
    const asked = all.needs.length + olds || hidden,
      known = !this.error && this.docs?.length > 0,
      big = column < 560 || short ? typeSize.shortTitle : typeSize.title,
      { clear } = lookOf(dress(t)),
      tick = Math.round(big * clear.of);
    // The search is an icon at the end of the title's line. Its box opens beside the title while both fit, and over it in a pane too narrow for that.
    // The longest title and line there are about 210 wide, but for the one about older docs, whose weight is a little wider than textPx says. The bar hangs under it only where it
    // has its full width and the pane the height. Under a pointer all of that stays where it is, and so does the line under the title, whatever they say.
    const some = Boolean(this.docs?.length),
      room = Math.min(SEARCH, column - 24 - Math.max(210, olds || hidden ? Math.ceil(textPx(title, big) * 1.06) : 0)),
      by = [column, short, searching, some, this.error].join(),
      sums = tally({ ...all, needs: all.needs.length ? all.needs : cards.map(({ item }) => item) }),
      beside = this.resting.keep("beside", room >= 130, by),
      barred = this.resting.keep("counts", some && !this.error && room === SEARCH && !short && Boolean(sums), by),
      counts = barred ? (this.tallied = sums ?? this.tallied) : null;
    const saying = this.resting.keep("says", Boolean(says), by),
      wide = Math.max(room, 72);
    // Each doc shows once, so one whose card is still folding away waits to join another section.
    const folding = new Set(
        cards
          .filter(({ going }) => going)
          .map(({ item }) => item.key)
          .concat(this.motion.folds.has("waiting") ? (this.cleared?.rows.map((d) => d.key) ?? []) : []),
      ),
      still = (d) => !folding.has(d.key);
    // One with a card has that for now, being higher up still.
    const pins = searching ? [] : this.pinned(of, new Set(cards.map(({ item }) => item.key)), cx),
      pinned = pins.filter(({ going }) => !going).map(({ item }) => item);
    this.pinsUp = new Set(pinned.map((d) => d.key));
    for (const { item, going } of pins) if (going) folding.add(item.key);
    const older = needs.filter((d) => !asksNow(askedAt(d)) && still(d) && !this.pinsUp.has(d.key));
    // A row under Still waiting leaves the same way, and keeps its Undo until then. The last takes the heading with it.
    const rows = (searching ? [] : this.motion.leaving("older", older, cx, settled)).filter(
        ({ item }) => !this.pinsUp.has(item.key),
      ),
      waiting = rows.map(({ item }) => item);
    const [section] = searching
        ? []
        : this.motion.leaving("section", rows.some(({ open }) => open) ? [{ key: "waiting" }] : [], cx, {
            done: () => false,
          }),
      emptied = this.cleared && !waiting.length;
    const closing = cards.concat(rows, pins).some(({ open }) => !open) || this.motion.folds.has("waiting");
    for (const { item, going } of rows) if (going) folding.add(item.key);
    // One read or deleted elsewhere keeps its place under a pointer too. One that needs you now has gone to the cards.
    const elsewhere = new Set(needs.concat(pinned).map((d) => d.key)),
      stays = (name, docs) =>
        searching
          ? []
          : this.resting.keepAll(name, docs, (d) => d.key).filter((d) => !elsewhere.has(d.key) && still(d)),
      busy = searching ? [] : this.inProgress(listed.concat(pinned.filter((d) => !listed.includes(d)))),
      working = stays(
        "working",
        busy.filter((d) => still(d) && !this.pinsUp.has(d.key)),
      );
    for (const { key } of working) elsewhere.add(key);
    const reading = stays(
      "reading",
      updated.filter((d) => still(d) && !this.pinsUp.has(d.key)),
    );
    for (const { key } of reading) elsewhere.add(key);
    if (closing && !this.hushed) {
      this.hushed = true;
      this.cards.reset();
    }
    const holds = new Set([...needs, ...pinned, ...working, ...updated]),
      rest = stays(
        "rest",
        listed.filter((d) => !holds.has(d) && !elsewhere.has(d.key) && still(d)),
      ),
      days = this.view === "day";
    const space = short ? 22 : 32;
    const byDays = days ? byDay(byTask(rest)) : [];
    const lines = (docs, asks) => docs.map((d) => this.line(t, d, { asks })),
      { all: matched, isWhole, shown: found, kinds, only } = this.foundDocs();
    const [best, others] = newest(found, IN_DAY),
      hits = this.allFound ? found : best;
    const search = (wide) =>
      this.finder.draw(t, "find", {
        wide,
        focused: this.finding,
        words: this.query,
        tip: { title: "Search docs", keys: findKeys() },
        note: searching && found.length ? String(found.length) : "",
        clear: this.query ? () => this.clearSearch() : undefined,
      });
    const above = (key, name, docs, draw, count, many = docs.length, tool = null, dot = false) =>
      v_flex()
        .pt(GROUPS_APART)
        .children(
          this.foldable(
            t,
            key,
            name,
            many,
            () => {
              const [first, more] = newest(docs, IN_DAY);
              return [...draw(first), ...this.rest(t, `rest:${key}`, "More", more.length, () => draw(more))];
            },
            { count, tool, dot },
          ),
        );
    // The space between two folds with the one under it, so nothing is left to jump by.
    const leaves = (docs) => {
      const shown = new Set(docs);
      return [
        v_flex()
          .mt(-2) // Each row has the 2 over it, so the first does too.
          .children(
            rows
              .filter(({ item }) => shown.has(item))
              .flatMap(({ item, open }) => this.motion.folded(`older-${item.key}`, open, () => lines([item], true), 2)),
          ),
      ];
    };
    // All of them just marked done at once, until the list is left or another one has waited too long.
    const gone = () => [
      {
        key: "waiting",
        body: v_flex()
          .pt(GROUPS_APART)
          .child(this.clearedLine(t))
          .children(this.motion.folded("waiting", false, () => lines(newest(this.cleared.rows, IN_DAY)[0], true), 2)),
      },
    ];
    // From two up, since one alone has its own check.
    const clearAll =
      older.length > 1
        ? this.button(
            t,
            "waiting-all",
            "Mark all as done",
            (cx) => this.markWaiting(waiting, cx),
            null,
            true,
          ).text_color(t.dim)
        : null;
    // With one section under it, that one's count is the whole of it, so it isn't said twice.
    const sections = days ? this.byDays(t, byDays) : this.byKinds(t, rest),
      under = (el) => v_flex().px(pad).child(el),
      titled = (name) =>
        h_flex()
          .h(ROW)
          .gap(distance.next)
          .items_center()
          .text_size(typeSize.lead)
          .map(textStyle.section)
          .child(div().text_color(t.foreground).child(name[0]))
          .children(name[1] ? [div().text_color(t.dim).child(String(name[1]))] : []);
    const over = holds.size || folding.size ? "Everything else" : "All docs",
      named = [over, sections.length > 1 ? rest.length : null];
    const everything = rest.length
      ? [
          {
            key: "everything",
            body: under(
              v_flex()
                .pt(OVER_APART)
                .pb(distance.ends)
                .gap(distance.next)
                .child(titled(named))
                .when(sections.length > 2, (e) =>
                  e.child(
                    this.chips(
                      t,
                      "to",
                      sections.map(({ key, name, many, kind }) => ({ id: key, label: name, many, kind })),
                      (key, cx) => this.goTo(key, cx),
                    ),
                  ),
                ),
            ),
          },
          ...sections.map(({ key, body }, i) => ({
            key,
            body: v_flex()
              .pt(i ? GROUPS_APART : 8)
              .children(body),
          })),
        ]
      : [];
    const results = matched.length
      ? [
          {
            key: "found",
            body: v_flex()
              .pt(space)
              .child(
                under(
                  v_flex()
                    .pb(distance.blocks)
                    .gap(distance.next)
                    .child(
                      kinds.length > 1
                        ? this.chips(
                            t,
                            "only",
                            [
                              { id: "", label: "All", many: matched.length },
                              ...kinds.map(({ kind, many }) => ({ id: kind.id, label: kind.many, many, kind })),
                            ],
                            (id) => {
                              this.only = only === id ? null : id || null;
                              this.allFound = false;
                            },
                            only ?? "",
                          )
                        : titled(["Found", matched.length]),
                    )
                    .children(
                      isWhole ? [] : [div().text_size(typeSize.lead).text_color(t.muted).child(pretty(MOST_OF_THEM))],
                    ),
                ),
              )
              .child(
                v_flex()
                  .gap(distance.set)
                  .children(
                    hits.map((hit) =>
                      this.line(t, hit.doc, {
                        asks: needsYou(hit.doc, kept) || this.marked.has(hit.doc.key),
                        hit,
                        kind: !only,
                      }),
                    ),
                  ),
              )
              .when(!this.allFound && others.length > 0, (e) =>
                e.child(
                  h_flex()
                    .pl(pad)
                    .pt(distance.next)
                    .child(
                      hung(
                        this.button(
                          t,
                          "all-found",
                          `Show ${others.length} more`,
                          () => {
                            this.allFound = true;
                          },
                          null,
                          true,
                        ),
                      ),
                    ),
                ),
              ),
          },
        ]
      : [];
    const pinnedPart = searching
      ? []
      : this.motion.leaving("pinned-part", pinned.length ? [{ key: "pinned" }] : [], cx, { done: () => false });
    const howOf = (doc) => ({ asks: needsYou(doc, kept) || this.marked.has(doc.key), works: busy.includes(doc) });
    const parts = [
      ...pinnedPart.map(({ open }) => ({
        key: "pinned",
        body: v_flex().children(
          this.motion.folded("pinned-part-pinned", open, () => [
            v_flex()
              .pt(GROUPS_APART)
              .children(
                this.foldable(
                  t,
                  "pinned",
                  "Pinned",
                  pinned.length,
                  () => [
                    v_flex()
                      .mt(-2) // The same.
                      .children(
                        pins.flatMap(({ item, open }) =>
                          this.motion.folded(`pinned-${item.key}`, open, () => [this.line(t, item, howOf(item))], 2),
                        ),
                      ),
                  ],
                  { dot: pinned.some((d) => needsYou(d, kept)) },
                ),
              ),
          ]),
        ),
      })),
      ...(emptied && !searching
        ? gone()
        : section
          ? [
              {
                key: "waiting",
                body: v_flex().children(
                  this.motion.folded("section-waiting", section.open, () => [
                    above("waiting", "Still waiting", waiting, leaves, t.foreground, older.length, clearAll, true),
                  ]),
                ),
              },
            ]
          : []),
      ...(working.length
        ? [
            {
              key: "working",
              body: above("working", "In progress", working, (docs) =>
                docs.map((d) => this.line(t, d, { works: true })),
              ),
            },
          ]
        : []),
      ...(reading.length
        ? [
            {
              key: "reading",
              body: above(
                "reading",
                "Unread",
                reading,
                (docs) => lines(docs, false),
                t.unread,
                updated.filter((d) => still(d) && !working.includes(d) && !this.pinsUp.has(d.key)).length,
              ),
            },
          ]
        : []),
      ...everything,
      ...results,
    ];
    // Each is a child of its own in the scroll area, which is what it takes to go to one.
    const part = (i, el) =>
      div()
        .id(`list-${i}`)
        .w_full()
        .flex_none()
        .relative()
        .pl(left - pad)
        .on_size_change((size) => {
          this.listed.set(i, size.height / (settings().zoom ?? 1));
        })
        .child(
          v_flex()
            .w(column + 2 * pad)
            .child(el),
        );
    this.sections = ["top", ...parts.map(({ key }) => key)];
    if (some && !searching && !this.error)
      this.lastList = {
        title,
        says: saying && says,
        counts: Boolean(counts),
        recap,
        cards: cards
          .filter(({ open }) => open)
          .map(({ item }) => item)
          .concat(recap ? [page] : []),
        under: folds !== null || away ? [folds || "", away || ""].filter((says, i) => says || !i) : [],
        pinned: pinned.map((doc) => ({ doc, ...howOf(doc) })),
        waiting,
        working,
        reading,
        over,
        sections,
      };
    return div()
      .relative()
      .size_full()
      .child(
        this.resting
          .on(v_flex().id("docs-list"), (cx) => {
            if (this.hushed && !closing) {
              this.hushed = false;
              cx.notify();
            }
          })
          .size_full()
          .map((e) => this.wait.real(e))
          .overflow_y_scroll()
          .track_scroll(this.scrolls.get("list"))
          .relative()
          .on_scroll_wheel(() => this.glide.stop())
          .children(this.docs ? down(this.scrolls.get("list")) : []) // Before they're read there's nothing to stand on.
          // The title starts at the column's edge, like a doc's, and so does each mark under it.
          .child(
            part(
              0,
              v_flex()
                .pt(this.top())
                .child(
                  headFrame(
                    { pad },
                    h_flex()
                      .relative()
                      .when(!beside && this.finder.isOpen(this.finding, this.query), (e) => e.opacity(0))
                      .min_h(title ? 0 : 35)
                      .text_size(big)
                      .line_height(titleLine)
                      .map(textStyle.title)
                      .text_color(t.foreground)
                      .child(pretty(title))
                      .when(known, (e) =>
                        e.child(
                          div()
                            .ml(distance.blocks)
                            .flex_none()
                            .child(checkOver(t, "all-clear", null, !asked, clear.icon, tick)),
                        ),
                      ),
                    some && sideFrame(big, search(beside ? wide : column), counts && this.dayBar(t, counts, wide)),
                  ),
                )
                // It has the whole column, so a line about the day isn't cut short by the search box.
                .when(saying, (e) =>
                  e.child(
                    saysFrame(div(), { pad })
                      .text_color(t.muted)
                      .child(pretty(says || BLANK)),
                  ),
                )
                .when(Boolean(this.error), (e) =>
                  e.child(
                    h_flex()
                      .pl(pad)
                      .pt(distance.groups)
                      .child(this.button(t, "retry", "Try again", (cx) => cx.spawn((cx) => this.load(cx)))),
                  ),
                )
                // The day's card has the room under the headline by itself too, where nothing else asks.
                .when(!searching, (e) =>
                  e.child(recap ? div().id("needs-room").flex_none().h(12) : this.motion.room("needs", 12)),
                )
                .when(cards.length > 0 || Boolean(recap), (e) =>
                  e.child(
                    v_flex()
                      .map(cardsFrame({ left, pad, tight: this.tight() }).cards)
                      .children(
                        cards.flatMap(({ item, open, done }) =>
                          this.motion.folded(
                            `needs-${item.key}`,
                            open,
                            () => [this.needsCard(t, item, done, null, item === solid)],
                            8,
                          ),
                        ),
                      )
                      .when(Boolean(recap), (row) =>
                        row.child(this.needsCard(t, page, false, recap).mt(distance.next)),
                      ),
                  ),
                )
                .when(!searching && (folds !== null || Boolean(away)), (e) =>
                  e.child(
                    h_flex()
                      .ml(pad - 10)
                      .pt(distance.next)
                      .when(folds !== null, (row) =>
                        row.child(
                          div()
                            .opacity(folds ? 1 : 0)
                            .child(
                              this.button(
                                t,
                                "needs-more",
                                folds || "Show more",
                                () => {
                                  if (!folds) return;
                                  this.allNeeds = !this.allNeeds;
                                  this.motion.forget("needs");
                                },
                                null,
                                true,
                              ),
                            ),
                        ),
                      )
                      .when(Boolean(away), (row) => row.child(awayButton(t, "needs-elsewhere", away))),
                  ),
                )
                .when(searching && !matched.length, (e) =>
                  e.child(
                    div()
                      .pl(pad)
                      .pt(distance.sections)
                      .child(
                        div()
                          .text_size(typeSize.body)
                          .text_color(t.muted)
                          .child(
                            pretty(`No docs match ${quoted(this.query)}${onlyProject() ? ` in ${onlyProject()}` : ""}`),
                          ),
                      )
                      .child(
                        h_flex()
                          .pt(distance.blocks)
                          .child(this.button(t, "none-found", "Clear", () => this.clearSearch())),
                      ),
                  ),
                )
                // The first group stands this much further under the headline and its cards than the next does under it.
                .when(!searching && parts.length > 0, (e) =>
                  e.child(
                    div()
                      .h(space - GROUPS_APART)
                      .flex_none(),
                  ),
                ),
            ),
          )
          .children(parts.map(({ body }, i) => part(i + 1, body)))
          .child(div().h(64).flex_none())
          .children([this.glide.anchor(this.scrolls.get("list"))].filter(Boolean).map(scrollAnchor)),
      )
      .children(
        this.wait.layer("docs-loading", () =>
          docsSkeleton(t, (this.lastShape ??= shapeFrom(localStorage.getItem(SHAPE))), {
            left,
            column,
            pad,
            gap,
            big,
            short,
            space,
            tight: this.tight(),
            top: this.top(),
            search: SEARCH,
          }),
        ),
      )
      .children(scrollBar(t, "docs-list", this.scrolls.get("list")));
  }

  logPage(t, cx) {
    return this.activity.render(
      t,
      this.scrolls.get(ACTIVITY),
      {
        ...this.across(),
        tight: this.tight() || this.short(),
        top: this.top(),
        width: this.width,
        height: this.height,
      },
      {
        picture: (block, doc) => this.imageOf(block, doc, this.activity.cx),
        openPicture: (image, cx, set) => this.openImage(image, cx, set),
        openFile: (url, cx) => this.openFile(url, null, cx),
        pressPicture: (bounds) => {
          this.pressOn(bounds);
        },
        away: this.away(),
        shows: () => this.here() === ACTIVITY,
        framed: (t, el, picture, doc) => this.framed(t, el, picture, doc),
      },
      cx,
    );
  }

  numbersPage(t, cx) {
    const scroll = this.scrolls.get(ANALYTICS);
    return div()
      .relative()
      .size_full()
      .child(
        v_flex()
          .id("analytics")
          .size_full()
          .overflow_y_scroll()
          .track_scroll(scroll)
          .children(down(scroll))
          .child(
            this.analytics.render(t, { width: this.width, top: this.top(), tight: this.tight() || this.short() }, cx),
          ),
      )
      .children(scrollBar(t, "analytics", scroll));
  }

  // ---- a doc

  // What the row over the page holds, which the pane's header draws (shared/page-bar.js).
  bar() {
    const doc = this.doc(),
      today = this.doc(TODAY),
      open = this.tabbed(),
      s = this.kept(),
      keeps = keptTabs(),
      all = doc ? this.pile() : [],
      pile = this.touring(doc) ? [] : all, // The walk's own bar says how many there are, and goes on.
      next = pile.length ? this.nextUp(doc, pile) : null,
      { sections, widens } = this.across(doc);
    this.upNext = { doc, to: goesTo(next) };
    if (all.some((one) => one.doc === doc)) this.cameIn = true; // It can ask while it's open, and a reload opens it with no `show`.
    // A report's tab leaves out the word its title starts with, which would be all a short tab shows. Not when another has that name.
    const short = ({ title }) => title.replace(/^report:\s*(?=\S)/i, ""),
      nameOf = (doc) => (open.some((other) => other !== doc && short(other) === short(doc)) ? doc.title : short(doc));
    return {
      page: this.pageId(),
      split: this.shape(),
      reading: !this.docs && !this.error, // What's pressed meanwhile waits for them.
      back: this.ahead("back") >= 0 || Boolean(doc),
      toList: Boolean(doc) && !this.zoomed && (this.past[this.ahead("back")] ?? null) === null,
      forward: this.ahead("forward") >= 0,
      front: this.frontSays(),
      groups: !doc && this.docs?.length && this.pageId() === "docs" ? this.view : null, // How the list is grouped, for the ⋯.
      closed: this.closed(),
      together: wentTogether().length,
      today: today && {
        on: this.active === TODAY,
        phase: this.todayFront.at ?? partOfDay(Date.now()),
        news: Boolean(today.hash && this.todayDot(today)),
      },
      docs: open.map((one) => ({
        key: one.key,
        title: one.title,
        name: nameOf(one),
        on: one === doc,
        kept: keeps.includes(one.key),
        unsent: one.hash ? unsentOn(one).length + openOn(one).length : 0,
        // For its picture (shared/pin-tile.js) and the dot on that.
        ...(one.hash && { photo: photoOf(one), news: one !== doc && statusOf(one, s) !== "read" }),
        ...(one.hash && needsYou(one, s) ? { asks: true, ...this.toAnswer(one) } : { asks: false }),
      })),
      // Each tool is there or not, on or not. The list of sections is off while it's beside the text.
      tools: !doc
        ? null
        : {
            contents: sections ? this.contents && !this.outlineShows(doc) : null,
            beside: sections && this.outlineShows(doc),
            wide: widens ? this.isWide(doc) : null,
            font: pageFont(),
            read: doc.visits || isToday(doc) ? null : looksOf(doc, s) === "read",
            done: doc.verdict?.kind === "needs" ? !needsYou(doc, s) : null, // Null for one that asked nothing.
            plain: doc.front && (isToday(doc) || isEarlierDay(doc)) ? !this.frontOn(doc) : null, // Whether a page of a day is its text.
          },
      pile: !pile.length
        ? null
        : {
            rows: pile.map((one) => ({
              key: one.doc.key,
              title: one.doc.title,
              name: one.name,
              why: whyOf(one),
              stopped: one.is === "stopped",
              on: one.doc === doc,
            })),
            unread: unreadCount(this.docs ?? [], s),
            next: next && {
              title: (next.doc ?? next.ask).title,
              back: next.back,
              answered: next.answered,
              inbox: Boolean(next.ask),
            },
          },
    };
  }
  // The docs whose tab closed last, for the menu of pages, each with when, and how much is left of one you were partway through.
  closed() {
    const docs = [];
    for (const { key, at } of closedTimes()) {
      const doc = this.open.includes(key) ? null : this.doc(key),
        left = doc && minutesLeft(doc);
      if (doc) docs.push({ key, title: doc.title, left: left ? `${left} min left` : null, at });
      if (docs.length === IN_MENU) break;
    }
    return docs;
  }
  // What's left to answer in a doc that needs you, for the list under its tab: its questions with no answer picked yet, or its own words where it has none.
  toAnswer(doc) {
    const all = questionsIn(doc),
      said = this.answers.seen(doc),
      left = all.filter((q) => said[q.key]?.returned || !(said[q.key]?.sent || isAnswered(said[q.key]))),
      line = (words) => {
        const letters = [...plain(words)];
        return letters.length > ASK_MOST ? `${letters.slice(0, ASK_MOST).join("").trimEnd()}…` : letters.join("");
      };
    if (!left.length)
      return {
        questions: [],
        ask: this.answers.waiting(doc).length ? "Your answers haven't been sent yet" : line(askOf(doc)),
      };
    return {
      questions: left.map(({ key, id, title, options }) => {
        const pick = options.find((o) => o.recommended);
        return {
          key,
          id,
          title: line(title),
          pick: pick && {
            letter: pick.letter,
            label: asName(line(pick.label.text || pick.body.text)),
            recommended: true,
          },
        };
      }),
    };
  }
  // Said once a draw is over, since every page is drawn again when it changes, and not in the middle of an answer closing up.
  sayBarSoon(cx) {
    if (this.me)
      this.saying ??= cx.timer.after(playing(), () => {
        this.saying = null;
        this.sayBar();
      });
  }
  sayBar() {
    if (!this.me || !this.width) return;
    const bar = oneRead(() => this.bar());
    if (this.docs) {
      sayBar(this.me, bar);
      return;
    }
    // Until the docs are read the row keeps what it had of each tab, like its dot, and of the one that's up, like its tools, or they'd
    // go and come back. A doc opened since, from another page, has its tab too.
    const had = barIn(this.me),
      docs = bar.docs.map((one) => ({
        ...one,
        ...had.docs?.find((was) => was.key === one.key),
        on: one.key === this.active,
      })),
      up = this.active && !isPage(this.active) && had.tools;
    sayBar(this.me, {
      ...bar,
      ...(up && had),
      page: bar.page,
      reading: bar.reading,
      today: had.today ?? bar.today,
      docs,
    });
  }

  header(t, doc, width, cx) {
    const narrow = width < 560,
      short = this.short(),
      v = doc.verdict,
      asks = this.answers.asking(doc),
      done = v?.kind === "needs" && !asks,
      color = done ? t.muted : tone(t, v?.kind);
    const { parts } = marks(doc),
      stops = this.changesIn(doc),
      line = this.saysOf(doc),
      as = this.verdictAs(doc),
      size = titleSize(width, short);
    const read = v && verdictIn(v),
      dead = this.dead.of(doc);
    // The theme's stronger green, since the plain one is hard to read on its own tint.
    const ink = asks ? t.foreground : v?.kind === "good" ? t.verdict_words : color;
    const picked = done ? this.answers.pickedIn(doc) : null,
      hits = done ? this.found(t, doc, 0, "verdict") : [],
      called = picked?.label ?? (done ? "Done" : read?.label);
    // One size for the label and its sentence, so they read as one line. Color and weight tell them apart.
    const label = () =>
      h_flex()
        .gap(distance.next)
        .flex_none()
        .items_center()
        .text_size(typeSize.body)
        .line_height(BODY_TALL)
        .map(textStyle.emphasis)
        .when(asks, (e) => e.child(div().size(8).flex_none().rounded_full().bg(t.needs)))
        .child(copyable(`label-${doc.key}`, called, ink, this.selects(doc, HEAD.label)));
    const says = () =>
      markdown(
        `verdict-${doc.key}`,
        neat(read.text),
        this.found(t, doc, 0, "verdict"),
        exactly(this.selects(doc, HEAD.verdict), read.text, neat(read.text)),
      )
        .selectable(true)
        .on_link_click((url, cx) => this.pressLink(url, doc, cx));
    const text = () =>
      div()
        .min_w(0)
        .text_size(typeSize.body)
        .line_height(BODY_TALL)
        .map(textStyle.name)
        .text_color(done ? t.muted : t.foreground)
        // What was asked is back where a search found something in it.
        .when(Boolean(picked?.text) && !hits.length, (e) =>
          e.child(copyable(`picked-${doc.key}`, picked.text, t.muted, this.selects(doc, HEAD.verdict))),
        )
        .when(Boolean(read.text) && (!picked || hits.length > 0), (e) =>
          e
            .child(says())
            .map(
              deadLines(t, `verdict-${doc.key}`, neat(read.text), dead, {
                size: typeSize.body,
                line: 1.5,
                font: (el) => el.map(textStyle.name),
              }),
            )
            .map(linkTips(t, `verdict-${doc.key}`, neat(read.text), saysIn(t, doc, { dead }))),
        );
    // A doc clears itself, by its answers, its step or its agent. One with no session left to do that is marked done from its menu,
    // in the row over the page or in the list, since a button for it here was more to read than what the card asks.
    const agent = asks ? agentOf(doc, this.sessions) : {},
      next = asks ? this.nextOf(doc) : null,
      does = done ? "Undo" : null;
    const act = () =>
      this.button(t, "undo-done", does, () => setDone(doc, false), null, true)
        .mr(-buttonSide.words)
        .my(-2); // No taller than the words, so nothing under them moves as it comes.
    const gone = next?.closed // Why there's a step to copy, or nobody to clear it.
      ? `${next.closed} has closed.`
      : agent.is === "closed" && next?.kind !== "type"
        ? `${agent.name} has closed.`
        : null;
    // Only what it asks of you is a box, and stays one once that's done, with its Undo.
    const asked = () => {
      const own = div()
        .px(CARD_SIDE)
        .py(CARD_PAD)
        .rounded(lookOf(t).box)
        .bg(mix(t.background, color, TINT));
      // The step sits under what it asks, with the rest quieter beside it. Answers have the bar below the page.
      if (next?.words)
        return own.child(
          v_flex()
            .gap(narrow ? 6 : 8)
            .child(
              narrow
                ? v_flex().gap(distance.set).child(label()).child(text())
                : h_flex().gap(distance.next).items_start().child(label()).child(text().flex_1()),
            )
            .child(
              h_flex()
                .flex_wrap()
                .pt(distance.near)
                .gap_x(distance.icon)
                .gap_y(distance.icon)
                .items_center()
                .child(this.mainButton(t, doc, this.actionOf(doc)))
                .when(next.kind === "type" && doc.step.at === undefined, (e) => {
                  const copy = this.copies.at(`words-${doc.key}`, next.words);
                  return e.child(
                    this.button(t, "copy-words", copy.done ? "Copied" : "Copy", (cx) => copy.click(cx), null, true),
                  );
                })
                .when(does !== null, (e) => e.child(act().mr(0).my(0)))
                .when(Boolean(gone), (e) =>
                  e.child(div().px(distance.near).text_size(typeSize.ui).text_color(t.muted).child(gone)),
                ),
            ),
        );
      // Words that don't fit on the button's line have the whole width under it, or it would hold a column beside them all.
      const beside = width - 2 * CARD_SIDE - textPx(called, typeSize.body) - textPx(does ?? "", TEXT_PX) - 60;
      const whole = (el, inset = 0) =>
        own.child(
          v_flex()
            .gap(distance.near)
            .child(el)
            .when(Boolean(gone), (e) =>
              e.child(div().pl(inset).text_size(typeSize.ui).line_height(LINE_TALL).text_color(t.muted).child(gone)),
            ),
        );
      if (does && (narrow || textPx(picked && !hits.length ? picked.text : plain(read.text), typeSize.body) > beside))
        return whole(
          v_flex()
            .gap(distance.next)
            .child(h_flex().items_center().justify_between().gap(distance.next).child(label()).child(act()))
            .child(text()),
        );
      if (narrow) return whole(v_flex().gap(distance.set).child(label()).child(text()));
      return whole(
        h_flex()
          .gap(distance.next)
          .items_start()
          .child(label())
          .child(text().flex_1())
          .when(does !== null, (e) => e.child(act())),
        16,
      ); // Under the words, past the dot.
    };
    // The line under the verdict says since when, where there is one.
    const news =
      !parts || (line?.rest && !stops)
        ? null
        : line?.rest || line?.isNews
          ? counted(stops)
          : `${stops ? counted(stops) : "Changed"} since you read it`;
    const about = this.about(t, doc, width, news, stops);
    // Under the title in a doc with nothing else left to be on.
    const bare = !as && !doc.blocks.length;
    const measured = (name, el) =>
      el.on_size_change((size) => {
        this.heights.set(`${doc.key}|tldr|${name}`, size.height / (settings().zoom ?? 1));
      });
    const verdict = () => {
      if (as === "asks")
        return this.comments.part(t, doc, VERDICT, asked(), {
          right: width,
          top: CARD_PAD,
          line: 24,
          edge: MARGIN,
          beside: this.besideParts(this.across(doc), width),
          inset: CARD_SIDE,
          width,
          tint: false,
        });
      // Any other is a plain line: the result, in a doc that opens with nothing that says it, or what there is to add to that.
      const isShort = as === "result" && plain(read.text).length <= TWO_LINES,
        look = as === "result" ? (isShort ? RESULT : LONG_RESULT) : QUIET,
        names = read.label !== "Nothing needs you" || !read.text;
      return this.comments.part(
        t,
        doc,
        VERDICT,
        h_flex()
          .gap(distance.next)
          .items_start()
          .text_size(look.size)
          .line_height(look.line)
          .when(names, (e) =>
            e.child(
              div()
                .flex_none()
                .map(textStyle.emphasis)
                .child(copyable(`label-${doc.key}`, called, ink, this.selects(doc, HEAD.label))),
            ),
          )
          .when(Boolean(read.text), (e) =>
            e.child(
              div()
                .flex_1()
                .min_w(0)
                .map(reading)
                .when(isShort, textStyle.name)
                .text_color(as === "result" ? t.foreground : t.muted)
                .child(says())
                .map(
                  deadLines(t, `verdict-${doc.key}`, neat(read.text), dead, {
                    ...look,
                    font: (el) => el.map(reading).when(isShort, textStyle.name),
                  }),
                )
                .map(linkTips(t, `verdict-${doc.key}`, neat(read.text), saysIn(t, doc, { dead }))),
            ),
          ),
        {
          right: width,
          top: 0,
          line: look.size * look.line,
          beside: this.besideParts(this.across(doc), width),
          width,
          tint: false,
        },
      );
    };
    const result = as === "result" ? verdict() : null,
      why = !doc.whyInPage && doc.why ? { of: "why", label: "Why you have this:", words: doc.why } : null,
      // What it asks is the last thing, in its box. A note belongs to the result, and after the updates it read as one with no date.
      tail = (
        as === "asks"
          ? [this.updates(t, doc, line), verdict()]
          : [as && !result && verdict(), this.updates(t, doc, line)]
      ).filter(Boolean);
    const summed = Boolean(result || doc.top || tail.length || why);
    // Where a point is on the page is told from what's under it (`inCard`).
    if (!tail.length) this.heights.set(`${doc.key}|tldr|news`, 0);
    if (!why) this.heights.set(`${doc.key}|tldr|why`, 0);
    // Its copy button shows while the pointer is on its line, as a section's does, and keeps its place meanwhile.
    const copy = this.copies.at(`title-${doc.key}`),
      title = doc.titled ?? curly(doc.title);
    const cover = this.coverOf(doc),
      creature = this.animalOf(doc, width),
      titleRoom = width - (creature ? ANIMAL + APART : 0);
    return v_flex()
      .children(cover < 0 ? [] : [this.cover(t, doc, cover, width, short, cx)].filter(Boolean))
      .gap(short ? 10 : 14)
      .pb(HEAD_FOOT)
      .children(isToday(doc) || isEarlierDay(doc) ? [h_flex().child(this.dayControl(t, doc, width, cx))] : [])
      .child(
        div()
          .id(`title-row-${doc.key}`)
          .relative()
          .when(creature !== null, (e) =>
            e.child(
              div()
                .absolute()
                .right(0)
                .top(-6)
                .w(48)
                .h(48)
                .child(drawAnimal(creature, "stands", ANIMAL)),
            ),
          )
          .on_hover(copy.over)
          .on_mouse_down("right", (e, cx) => this.rowMenu.ask([this.linkRow(doc)], e, cx))
          .child(
            div()
              .text_size(size)
              .line_height(titleLine)
              .map(textStyle.title)
              .text_color(t.foreground)
              .map(titled(size))
              .child(
                withButton(
                  `title-${doc.key}`,
                  title,
                  this.found(t, doc, 0, "title"),
                  {
                    width: titleRoom,
                    size,
                    onSelect: exactly(this.selects(doc, HEAD.title), doc.title, title, literal(title)),
                    box: besideTitle(size).box,
                  },
                  this.copyDoc(t, doc, "title", { on: copy.on, ...besideTitle(size) }),
                ),
              ),
          ),
      )
      .child(about)
      .when(bare, (e) =>
        e.child(this.comments.part(t, doc, 0, div(), { right: width, top: 0, width, button: false, tint: false })),
      )
      .when(summed, (e) =>
        e.child(
          v_flex()
            .id("top-card")
            .pt(short ? 0 : 6)
            .children(result ? [result] : [])
            .children(
              doc.top
                ? this.tldr(
                    t,
                    doc,
                    width,
                    topOrder(doc.top).filter((i) => i !== doc.top.why),
                  )
                : [],
            )
            .when(tail.length > 0, (e) =>
              e.child(
                measured(
                  "news",
                  v_flex().children(
                    tail.map((el, n) => {
                      const boxed = as === "asks" && n === tail.length - 1,
                        isNote = as === "note" && n === 0;
                      return div()
                        .pt(boxed ? PART + BOXED : isNote ? LEAD : PART)
                        .when(boxed, (e) => e.pb(BOXED))
                        .child(el);
                    }),
                  ),
                ),
              ),
            )
            .children(doc.top?.why >= 0 ? this.tldr(t, doc, width, [doc.top.why]) : [])
            .when(why !== null, (e) =>
              e.child(
                measured(
                  "why",
                  div()
                    .pt(PART)
                    .child(this.says(t, doc, why)),
                ),
              ),
            ),
        ),
      );
  }
  // Which of its pictures goes over its title, or -1. The doc can name one, and by itself it's only ever its first photo: a low
  // strip of a screenshot is cut words. With a picture right under the summary there's one at the top already, and one over the first heading
  // would be on the screen twice, so it's one from further down. It's settled as the doc opens
  // or changes and not as its pictures come in, so the words never move for it.
  coverOf(doc) {
    if (this.covers?.of === doc.hash && this.covers.key === doc.key) return this.covers.at;
    const at = (src) => doc.blocks.findIndex((block) => block.kind === "image" && block.src === src),
      // Its room is there from the first draw, before anyone has looked at it.
      isWide = (src) => {
        const its = readyPicture(resolvePath(src, doc.path));
        return isPhoto(doc, src) && (!its?.size || its.size.width >= 1.2 * its.size.height);
      },
      pick = () => {
        if (doc.cover) return at(doc.cover);
        const from = doc.top?.to ?? 0,
          isFirst = doc.blocks[from]?.kind === "image",
          head = doc.blocks.findIndex(({ kind }, i) => i >= from && /^h[2-6]$/.test(kind));
        return isToday(doc) || doc.visits || isFirst || head < 0
          ? -1
          : doc.blocks.findIndex(({ kind, src }, i) => i > head && kind === "image" && isWide(src));
      };
    this.covers = { key: doc.key, of: doc.hash, at: pick() };
    return this.covers.at;
  }
  // The animal of the session that's on it now, by its title in a doc with no cover, or null. One that has closed is nobody's animal any more.
  animalOf(doc, width) {
    return doc.visits || width < 360 || this.coverOf(doc) >= 0 ? null : animalAt(this.sessionOf(doc)?.address);
  }
  // The middle of it, low enough that the result still shows without a scroll. A press shows all of it. Null once its file is known to be missing.
  cover(t, doc, index, width, short, cx) {
    const known = this.imageOf(doc.blocks[index], doc, cx);
    if (!known?.path && !known?.reading && !known?.slow) return null;
    const round = lookOf(t).box,
      its = forTheme(known, t),
      tall = short ? 88 : Math.round(Math.max(120, Math.min(200, width * 0.22))),
      { width: w = 0, height: h = 0 } = its?.size ?? {},
      high = w ? Math.max(tall, (width * h) / w) : tall,
      wide = w ? (high * w) / h : width;
    return (
      div()
        .id("cover")
        .relative()
        .w(width)
        .h(tall)
        .mb(short ? 4 : 10)
        .overflow_hidden()
        .rounded(round)
        .bg(t.hover)
        .cursor_pointer()
        .on_click((_e, cx) => {
          this.openImage({ ...its, alt: doc.blocks[index].alt, id: `${doc.key}|${index + 1}` }, cx, {
            doc,
            blocks: doc.blocks,
            index,
          });
          cx.notify();
        })
        .when(Boolean(its?.path), (e) =>
          e.child(
            image(its.path)
              .absolute()
              .left((width - wide) / 2)
              .top((tall - high) / 2)
              .w(wide)
              .h(high),
          ),
        )
        // Herdr cuts a picture off along straight lines, so the page's own color goes over its corners: a frame around it with a round hole.
        .child(
          div()
            .absolute()
            .left(-round)
            .top(-round)
            .w(width + 2 * round)
            .h(tall + 2 * round)
            .rounded(2 * round)
            .border(round)
            .border_color(t.background),
        )
    );
  }
  // How a doc's verdict is drawn: "asks" in a box, for what's to do and once it's done, the "result" where the doc opens with nothing that
  // says it, a "note" where it adds something, or null. That nothing needs you is said by there being no box.
  verdictAs(doc) {
    const { verdict: v } = doc;
    if (!v) return null;
    if (v.kind === "needs") return "asks";
    const { label, text } = verdictIn(v),
      adds = label !== "Nothing needs you" || (text && !WITH_HQ.test(text));
    if (adds && text && !doc.top) return "result";
    return adds || this.comments.now.has(VERDICT) ? "note" : null; // One with your words on it stays.
  }
  // What changed in a doc since you read it, or null: { label, isNews, rest }. `isNews` is whether what it says is new came since, and `rest` the
  // sections that changed, as a sentence that links to them.
  saysOf(doc) {
    const { parts, news, rewritten, pieces, was } = marks(doc),
      read = lastRead(doc);
    if (!parts && !news) return null;
    const at = read && whenIn(read),
      since = `since you read it${at ? ` ${/^\d/.test(at) ? "at " : ""}${at}` : ""}`,
      stops = parts ? this.changed.stops(doc, pieces) : [],
      over = doc.top && doc.top.first > doc.top.at ? doc.top.at : -1; // The heading over the summary, which isn't on the page.
    if (rewritten && stops.length)
      return {
        label: `Mostly rewritten ${since}`,
        isNews: news,
        rest: !news && was ? headsIn(doc.blocks, was, (i) => this.linkTo(doc, i), over) : "",
      };
    const says = { label: `New ${since}`, isNews: news, rest: "" };
    if (!(doc.why || doc.news)) return says; // The marks on the page and the count over it say it in a doc with no such top.
    const left = sectionsLeft(doc.blocks, stops, news ? doc.news : "").filter((i) => i !== over),
      few = fewOf(left, LISTED),
      names = few.map((i) => this.linkTo(doc, i));
    if (left.length > few.length) names.push(`${left.length - few.length} more`);
    const rest = names.length
      ? `${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ` : ""}${names.at(-1)} ${news ? "also " : ""}changed.`
      : news
        ? ""
        : !stops.length
          ? "Some of it was taken out."
          : stops.some(({ at }) => inTop(doc, at))
            ? "The summary changed."
            : "The start of it changed.";
    return { ...says, rest };
  }
  // What was new in it, under its result: up to three rows, each when and what, and all there are a press away. Null with none of them.
  updates(t, doc, line) {
    const { rows, all } = this.versions.of(doc, {
        result: doc.top ? doc.blocks[doc.top.first].text : "",
        read: line ? lastRead(doc) : 0,
        isNews: Boolean(line?.isNews),
      }),
      isNews = rows.some(({ isNew }) => isNew),
      // With no update since, the sections that changed are the news. Else they're under what's new, as where it is.
      sections = line?.rest ? [{ at: doc.at, words: line.rest, own: false, isNew: true, isSections: true }] : [],
      split = isNews ? rows.findLastIndex(({ isNew }) => isNew) + 1 : 0,
      shows = [...rows.slice(0, split), ...sections, ...rows.slice(split)];
    if (!shows.length) return null;
    const open = this.updatesOpen === doc.key,
      isCut = rows.some(({ own, words }) => own && shortNews(words) !== words),
      total = all.length > rows.length ? `All ${count(all.length, "update")}` : "Show more",
      label = line && (isNews || sections.length) ? line.label : "Latest updates",
      hasNew = shows.some(({ isNew }) => isNew),
      times = shows.map((_, i) => (isNews && shows[i].isSections ? "" : whenOf(shows, i))),
      column = Math.ceil(Math.max(...[...times, "12:00am"].map((time) => textPx(time, typeSize.ui))));
    const found = this.found(t, doc, 0, "news").length > 0; // A match in what's cut off a long one shows all of it.
    const row = ({ at, words, own, isNew, isSections = false }, i, time, whole) => {
      const id = `update-${i}`,
        isBright = isNew || (!hasNew && i === 0);
      return h_flex()
        .id(id)
        .items_start()
        .gap(APART)
        .child(
          (time ? this.timed(t, div(), `${id}-at`, at) : div())
            .flex_none()
            .w(column)
            .text_size(typeSize.ui)
            .line_height(LEAD_TALL)
            .text_color(t.dim)
            .child(time),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .when(own && !isBright, (e) => e.opacity(PAST))
            .child(
              own || isSections
                ? this.says(t, doc, {
                    of: own ? "news" : "sections",
                    label: "",
                    words: own ? capital(found ? words : noStop(whole ? words : shortNews(words))) : words,
                  })
                : div()
                    .map(reading)
                    .text_size(QUIET.size)
                    .line_height(QUIET.line)
                    .text_color(isBright ? t.foreground : t.muted)
                    .child(pretty(curly(words))),
            ),
        );
    };
    const most = this.updatesMost,
      rest = all.filter((one) => !rows.some(({ at, words }) => at === one.at && words === one.words)),
      isToday = (list) => updatesByDay(list)[0]?.name === "Today",
      goesOn = isToday(rest) && isToday(rows.slice(-1)); // More of today, under today's.
    let n = shows.length;
    return (
      v_flex()
        .id("updates")
        .child(
          h_flex()
            .items_center()
            .justify_between()
            .text_size(typeSize.ui)
            .line_height(LINE_TALL)
            .text_color(t.dim)
            .child(div().id("updates-label").map(textStyle.label).child(label))
            .when(all.length > rows.length || isCut, (e) =>
              e.child(
                textButton(
                  "all-updates",
                  open ? "Show fewer" : total,
                  t,
                  (cx) => {
                    this.updatesOpen = open ? null : doc.key;
                    this.updatesMost = PER;
                    this.motion.fold("updates-rest", !open, cx);
                  },
                  foldArrow(t, "all-updates-arrow", open),
                  true,
                )
                  .mr(-buttonSide.words)
                  .my(-4), // 28 tall in a line of 20.
              ),
            ),
        )
        .child(
          v_flex()
            .pt(distance.next)
            .gap(distance.ends)
            .children(shows.map((one, i) => row(one, i, times[i], open))),
        )
        // The others come under those, which stay where they are.
        .children(
          this.motion.folded("updates-rest", open, () => [
            ...updatesByDay(rest.slice(0, most)).map(({ name, rows }, i) =>
              v_flex()
                .pt(goesOn && !i ? distance.ends : PART)
                .gap(distance.ends)
                .when(!goesOn || i > 0, (e) =>
                  e.child(div().text_size(typeSize.ui).line_height(LINE_TALL).map(textStyle.label).child(name)),
                )
                .children(rows.map((one) => row(one, n++, one.time, true))),
            ),
            ...(rest.length > most
              ? [
                  h_flex()
                    .pt(distance.next)
                    .child(
                      this.button(
                        t,
                        "more-updates",
                        `Show ${Math.min(PER, rest.length - most)} more`,
                        () => (this.updatesMost = most + PER),
                        null,
                        true,
                      ).ml(-buttonSide.words),
                    ),
                ]
              : []),
          ]),
        )
    );
  }
  // A link to a section, with its heading's words.
  linkTo(doc, i) {
    const { text, written } = doc.blocks[i],
      words = literal(text.replace(/^\d+\.\s+/, ""));
    // Its quote marks need no backslash, and with one they'd stay straight, as those in code do.
    return `[${written ? words : words.replace(/\\(["'])/g, "$1")}](#${slugsOf(doc.blocks)[i]})`;
  }
  says(t, doc, { of, label, words }) {
    const lead = label && `**${label}** `,
      name = `${{ why: "why", sections: "sections" }[of] ?? "says"}-${doc.key}`, // Its links and what's selected go by it, so no two share one.
      line = lead + words,
      hits = of !== "sections" ? this.found(t, doc, 0, of) : [],
      dead = this.dead.of(doc);
    return div()
      .id(of === "why" ? "top-why" : "top-line")
      .text_size(QUIET.size)
      .line_height(QUIET.line)
      .text_color(t.foreground)
      .when(of === "why", (e) => e.opacity(FADED))
      .child(
        div()
          .min_w(0)
          .map(reading)
          .child(
            markdown(
              name,
              neat(line),
              hits.map(([from, to, color]) => [from + lead.length, to + lead.length, color]),
              exactly(this.selects(doc, { why: HEAD.why, sections: HEAD.sections }[of] ?? HEAD.says), line, neat(line)),
            )
              .selectable(true)
              .on_link_click((url, cx) => this.pressLink(url, doc, cx)),
          )
          .map(deadLines(t, name, neat(line), dead, { ...QUIET, font: reading }))
          .map(linkTips(t, name, neat(line), saysIn(t, doc, { dead }))),
      );
  }
  // The doc's own words that sum it up (tldr.js, `topOf`), each its own piece, with the blue of what's new: the result a step larger, the
  // points as the page has them, and why you have it quieter. `rows` are the pieces, top to bottom.
  tldr(t, doc, width, rows) {
    const dead = this.dead.of(doc);
    const { at, first, why, lead: open } = doc.top;
    const beside = this.besideParts(this.across(doc), width);
    // What was taken out where the heading was, which isn't drawn, goes over the first.
    const goneOver = (i) =>
      i === first && at < first
        ? [...(this.goneAt(doc, at, true) ?? []), ...(this.goneAt(doc, i, true) ?? [])]
        : (this.goneAt(doc, i, true) ?? []);
    const row = (i, n) => {
      const id = `${doc.key}|${i + 1}`,
        cut = cutOf(doc, i),
        as = this.tinted[i] ? this.shownAs(doc, i) : undefined,
        // Its label isn't drawn, so nothing can be put in before that.
        woven = as?.woven && (!cut || as.woven.toEnd(cut) === cut) ? as.woven : null,
        source = (woven?.block ?? doc.blocks[i]).text,
        words = source.slice(cut);
      if (!words.trim()) return [];
      const isResult = i === first,
        // Its first sentence as it says it now, since an old one woven in can end in the middle of what's crossed out.
        now = doc.blocks[i].text.slice(cut),
        ends = isResult ? leadEnd((i === at ? open : "") + now) - (i === at ? open.length : 0) : now.length,
        isShort = isResult && plain(now.slice(0, ends)).length <= TWO_LINES,
        style = isResult ? (isShort ? RESULT : LONG_RESULT) : i === why ? QUIET : { size: typeSize.body, line: 1.5 },
        font = (el) => el.map(reading).when(isShort, textStyle.name),
        listed = !isResult && itemAt(doc.blocks[i], style.size) > 0,
        above = n === 0 && i !== why ? 0 : i === why ? PART : listed ? (isResult || rows[n - 1] === first ? 8 : 4) : 8;
      // On its label's line it starts small, and it gets back the stars its label opened.
      const lead = i === at ? open : "",
        text = lead + (i === at ? words.replace(/^[a-z](?=[a-z']*(?:\s|$))/, (c) => c.toUpperCase()) : words),
        moved = cut - lead.length;
      const fresh = this.isNew(i)
        ? {
            above: n > 0 && this.isNew(rows[n - 1]),
            below: n + 1 < rows.length && this.isNew(rows[n + 1]),
            lit: this.comments.marks(t, i),
          }
        : null;
      const hits = this.found(t, doc, i + 1);
      const marks = [
        ...this.marksOf(t, i, as && { woven, isOver: !woven }),
        ...(woven ? hits.map(([from, to, ...how]) => [woven.to(from), woven.toEnd(to), ...how]) : hits),
      ]
        .map(([from, to, ...how]) => [Math.max(lead.length, from - moved), Math.max(lead.length, to - moved), ...how])
        .filter(([from, to, , look]) => from < to || look?.was);
      // Its first sentence is the result, and the rest of a longer paragraph is under it as the page has its words.
      const splits = ends === now.length ? text.length : (woven ? woven.toEnd(cut + ends) : cut + ends) - moved,
        said = (from, to, style, font) => {
          const own = from ? `${id}-rest` : id,
            part = neat(text).slice(from, to),
            mine = marks
              .filter(([a, b]) => (b > from && a < to) || (a === b && a >= from && a < to))
              .map(([a, b, ...how]) => [Math.max(a, from) - from, Math.min(b, to) - from, ...how]),
            hears = this.selects(doc, HEAD.tldr(i) + (from ? REST : 0), (at) => at + from + moved);
          return div()
            .map(font)
            .text_size(style.size)
            .line_height(style.line)
            .child(
              softly(
                t,
                `tldr-${own}`,
                part,
                mine,
                { ...style, font },
                (left, clear) =>
                  markdown(
                    own,
                    part,
                    left,
                    exactly(
                      woven ? (found, cx) => hears(found && { ...found, ...live(found, part) }, cx) : hears,
                      text.slice(from, to),
                      part,
                    ),
                    clear,
                  )
                    .selectable(true)
                    .on_link_click((url, cx) => this.pressLink(url, doc, cx)),
                this.noteOn(t, doc, i, `tldr-${own}`, 0, t.background, this.noteRoom, !from),
              )
                .map(deadLines(t, `tldr-${own}`, part, dead, { ...style, font }))
                .map(linkTips(t, `tldr-${own}`, part, saysIn(t, doc, { dead }))),
            );
        };
      const row = div()
        .id(`tldr-${id}`)
        .text_color(t.foreground)
        .when(i === why, (e) => e.opacity(FADED))
        .pt(above)
        .when(Boolean(fresh), (e) => freshFill(t, fresh, above, 0, { column: width })(e))
        .child(said(0, splits, style, font))
        .when(splits < text.length, (e) =>
          e.child(
            div()
              .pt(LEAD)
              .child(said(splits, text.length, { size: typeSize.body, line: 1.5 }, reading)),
          ),
        );
      const gone = goneOver(i),
        was = as?.isOver || (as?.woven && !woven) ? (this.was.whole[i] ?? this.was.before[i]) : null;
      const over = (gone, name, label) =>
        gonePart(
          t,
          `tldr-${id}-${name}`,
          gone,
          { column: width },
          {
            wet: this.isWet(i),
            margin: this.noteRoom,
            label,
            fold: this.goneFold(`tldr-${id}-${name}`),
            draws: (piece, id, k) =>
              div()
                .map(font)
                .text_size(style.size)
                .line_height(style.line)
                .py(distance.near)
                .child(
                  softly(
                    t,
                    id,
                    neat(piece.text),
                    piece.marks ?? [],
                    { ...style, font },
                    (left, clear) =>
                      markdown(
                        id,
                        neat(piece.text),
                        left,
                        exactly(
                          this.selectsOld(doc, HEAD.tldr(i) - (name === "was" ? 2e-5 : 4e-5) + k / 1e6),
                          piece.text,
                          neat(piece.text),
                        ),
                        clear,
                      ).selectable(true),
                    Object.assign(() => [], { over: overMarks(t.background) }),
                  ),
                ),
          },
        );
      return [
        ...(gone.length ? [over(gone, "over")] : []),
        ...(was ? [over(was, "was", "Before")] : []),
        div()
          .on_size_change((size) => {
            this.heights.set(`${doc.key}|tldr|${i}`, size.height / (settings().zoom ?? 1));
          })
          .child(
            this.comments.part(t, doc, i, row, {
              right: width,
              top: above,
              bottom: 0,
              line: style.size * style.line,
              beside,
              width,
              indent: listed ? itemAt(doc.blocks[i], style.size) : 0,
            }),
          ),
      ];
    };
    return rows.length
      ? [
          v_flex()
            .id(rows[0] === why ? "tldr-why" : "tldr")
            .children(rows.flatMap(row)),
        ]
      : [];
  }
  sessionOf(doc) {
    return this.sessions.of(doc, taskName(doc));
  }
  // The session "this session" means in it, for words typed there: the one that asked, even once it has
  // closed, since one that only looks like it is good enough to link to, not to type into.
  ownOf(doc) {
    return answersTo(doc).from ? asker(doc, this.sessions) : this.sessionOf(doc);
  }
  // What's known about the doc, as one line under its title: whose it is, when it was saved, how long it is,
  // and what changed since you read it. It marks itself read, and by hand that's in the doc's menu. Room for what changed is kept in
  // a doc with no changes too, so nothing moves as they come. As the line narrows the length goes first, then the word "Updated", then the end of the
  // session's name, and "since you read it", which the card on those words says as well. The time goes last, for a doc saved
  // on another day. Resting on the day says it in full.
  about(t, doc, width, says, stops) {
    // One from outside the docs folders is nobody's, so where it is says the most.
    if (doc.visits)
      return div()
        .text_size(typeSize.ui)
        .map(textStyle.label)
        .text_color(t.dim)
        .truncate()
        .text_ellipsis_middle()
        .child(
          isRange(doc) ? "A recap from Activity" : isEarlierDay(doc) ? "As Today was at the end of that day" : doc.key,
        );
    const own = this.sessionOf(doc),
      px = factPx,
      length = `${doc.minutes} min read`,
      named = own ? px(own.name) + 20 : 0;
    const rest = width - px("88 changes") - APART;
    const fits = (words, name) => rest - px(words) - APART >= Math.min(named, name);
    const said = fits(updatedAt(doc), OWNER) ? updatedAt(doc) : fits(when(doc.at), NAMED) ? when(doc.at) : day(doc.at),
      saved = px(said) + (own ? APART : 0),
      // A doc with nothing under its title has nothing to time.
      long =
        doc.blocks.length > 0 && rest - saved - px(length) - APART >= Math.min(named, OWNER) && said === updatedAt(doc);
    const room = rest - saved - (long ? px(length) + APART : 0),
      left = Math.min(named, room) + saved + (long ? px(length) + APART : 0);
    const brief = says && left + APART + px(says) > width ? says.replace(/ since you read it$/, "") : says;
    return h_flex()
      .flex_wrap()
      .items_center()
      .gap_x(APART / 2)
      .gap_y(distance.next)
      .text_size(typeSize.ui)
      .map(textStyle.label)
      .text_color(t.dim)
      .child(
        h_flex()
          .gap(APART)
          .items_center()
          .mr(APART / 2)
          .when(Boolean(own), (e) => e.child(this.sessionLink(t, doc, room, this.animalOf(doc, width) !== null)))
          .child(
            this.timed(t, div().flex_none(), "updated", doc.at).child(
              copyable(`updated-${doc.key}`, said, t.dim, this.selects(doc, HEAD.updated)),
            ),
          )
          .when(long, (e) => e.child(copyable(`length-${doc.key}`, length, t.dim, this.selects(doc, HEAD.length)))),
      )
      .when(Boolean(says), (e) =>
        e.child(
          div()
            .id("since-read")
            .child(
              stops
                ? this.changes(t, doc, brief)
                : copyable(`changed-${doc.key}`, brief, t.dim, this.selects(doc, HEAD.updated)),
            ),
        ),
      );
  }
  // Whose doc this is: a link while that session runs, in the ink of what can be pressed, and only its name once it has closed.
  sessionLink(t, doc, room, hasAnimal) {
    const own = this.sessionOf(doc),
      { address } = own,
      { lead: name, quiet, isTurned } = namesOf(own.name, address),
      app = this.harnesses.of(doc, own),
      row = (address ? lit(t, "session", h_flex()) : h_flex().id("session"))
        .flex_none()
        .gap(distance.icon)
        .items_center()
        .line_height(LINE_TALL)
        .text_color(address ? t.foreground : t.dim);
    const icon = hasAnimal ? [] : harnessIcon(t, "header", app, Boolean(address)),
      most = Math.max(40, room - (icon.length ? 20 : 0)),
      // Its animal's name is only on a card, and with those first the task's name is beside it.
      beside = isTurned && quiet && factPx(name) + 6 + factPx(quiet) <= most ? quiet : null,
      cut = factPx(name) > most;
    const named = row
      .children(icon)
      .child(div().max_w(most).truncate().child(name))
      .when(Boolean(beside), (e) => e.child(div().flex_none().text_color(t.dim).child(beside)))
      .map(tipOn(t, "session", (cut || quiet !== beside) && inLine(name, quiet)));
    if (!address) return named;
    return named
      .px(distance.side)
      .py(distance.near)
      .mx(-distance.side)
      .my(-distance.near)
      .cursor_pointer()
      .on_click(() => goToSession(address));
  }
  // How much changed since it was read, only as words: the bar over the page's foot has the switch for showing it.
  changes(t, doc, says) {
    const words = div().id("changed-words").flex_none().whitespace_nowrap().child(says);
    return this.cards.card(`since-${doc.key}`, t, words, () => this.sinceRead(t, doc), {
      width: Math.min(SINCE, this.across(doc).column),
    });
  }
  // What resting on those words opens: when it was read, and the sections that changed since, each a way to go there.
  // When it was saved and whose doc it is are on the page right above. Who made each change isn't known: most saves in the
  // history of ~/docs (bin/docs-history.mjs) only name a session that finished a turn around then.
  sinceRead(t, doc) {
    const { pieces, was } = marks(doc),
      read = lastRead(doc);
    const stops = this.placesOf(doc, pieces);
    const go = (i) => (_e, cx) => {
      this.cards.hide(cx);
      this.setHighlighted(doc, true);
      this.changed.on = pieces;
      this.changed.step(stops, i, (stop) => this.goToChange(doc, stop, cx));
      cx.notify();
    };
    // A section with a few changes is there once, and goes to its first. Two may share a name, so where each is counts.
    const sections = [
      ...Map.groupBy(
        stops.map((stop, i) => ({ stop, i })),
        ({ stop }) => `${headingOver(doc.blocks, stop.end)}|${stop.name}`,
      ).values(),
    ].map(([first, ...rest]) => ({ ...first, others: rest.length }));
    // What it was and what it is, where a few words say it, and else what kind of change it is.
    const gist = (stop) => {
      const said = gistOf(stop, doc.blocks, was),
        row = h_flex().flex_none().gap(distance.icon).text_color(t.dim);
      return said
        ? row
            .children(said.of ? [div().child(said.of)] : [])
            .children(said.was ? [div().line_through().child(said.was)] : [])
            .children(said.now ? [div().text_color(t.foreground).child(said.now)] : [])
        : row.child(kindOf(stop, pieces, was));
    };
    return new CardParts({
      top: div()
        .map(textStyle.section)
        .child(pretty(`Changed since ${read ? `${whenIn(read)}, when you read it` : "you read it"}`)),
      body: [
        sections.length > 0 &&
          v_flex()
            .mx(-distance.side)
            .my(-distance.near) // The room its rows have of their own.
            .children(
              fewOf(sections, TOLD).map(({ stop, i, others }) =>
                lit(t, `since-${i}`, h_flex())
                  .px(distance.side)
                  .py(distance.near)
                  .cursor_pointer()
                  .on_click(go(i))
                  .gap(distance.blocks)
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .truncate()
                      .text_color(t.muted)
                      .child(stop.name ?? "The start"),
                  )
                  .child(gist(stop).when(others > 0, (e) => e.child(`and ${others} more`))),
              ),
            )
            .when(sections.length > TOLD + 1, (e) =>
              e.child(
                div()
                  .px(distance.side)
                  .py(distance.near)
                  .text_color(t.dim)
                  .child(`and ${sections.length - TOLD} more`),
              ),
            ),
      ],
    });
  }

  copyDoc(t, doc, at, { on = true, tip = "Copy a link to this doc", id = doc.key, below = undefined, ...sized } = {}) {
    return copyButton(
      t,
      `copy-${at}-${id}`,
      { ...this.copies.at(`${at}-${id}`, pageLink(doc.title, doc.path)), on, ...sized },
      tip,
      { below },
    );
  }

  // A piece with its comments under it, and the button for one in the margin. The choices of a question have a note
  // of their own under them, so they get no button.
  commented(t, doc, index, across, el, group = null) {
    if (inTop(doc, index)) return el; // At the top, with its comments.
    const { column } = across,
      block = this.drawnBlock(doc, index),
      [top, bottom] = spaceAround(doc.blocks, index, across.afterOld),
      button = !this.answers.at(doc, index, this.asks);
    const source = this.sourceBox(doc, index, across),
      { wide, out, full } =
        source ?? (block.kind === "image" ? this.pictureBox(doc, index, across) : blockBox(block, across));
    // A table that scrolls runs to the pane's edges and leaves no margin, so the button sits over it.
    if (full)
      return this.comments.part(t, doc, index, div().pt(BUTTON_ROOM).child(el), {
        right: column,
        top: 4,
        bottom: 14,
        beside: this.besideParts(across, column),
        width: column,
        tint: false,
        covers: true,
        button,
      });
    return this.comments.part(t, doc, index, el, {
      left: -out,
      right: wide - out,
      top,
      bottom,
      line: source ? LINE_HIGH : LINES[block.kind],
      beside: this.besideParts(across, wide - out),
      width: column,
      indent: itemAt(block, readingBody().size),
      button,
      group: group && { ...group, label: (entry) => this.groups.label(t, doc, group, entry) },
      tint: block.kind === "text" || /^h\d$/.test(block.kind),
    });
  }
  // How far a comment's button is from its part, which ends at `right`: less where the margin is short, so it stays clear
  // of the pane's edge and its scrollbar. A narrow pane's margin is only as wide as the button.
  besideParts({ left }, right) {
    return this.tight() ? 0 : Math.max(0, Math.min(BESIDE, this.width - left - right - BUTTON - BAR - 2));
  }
  // The field can open before its paragraph has grown, or before a long doc has all its heights.
  // Keep one check for that opening. Only a new measurement can ask again, never the scroll itself.
  clearComment(cx) {
    const { room } = this.comments;
    if (!room?.piece || room.pending || room.box !== this.comments.box || this.zoomed || this.pinCards.has(room.box))
      return;
    room.pending = true;
    this.keepClear(cx, (doc) => this.comments.typingAt(doc), false, room);
  }
  // The bar over the page can lie on the row of a pin you pressed, which is lit with it. Then the page moves up by what it takes to see that row, and
  // never so far that the pin goes. A row that's further down stays there: its card says the same.
  clearRow(id, cx) {
    const doc = this.doc(),
      scroll = doc && this.scrolls.get(doc.key),
      { from } = this.pinCards,
      row = doc && this.comments.rowOf(doc, id);
    if (!row || !from || this.zoomed || !this.measured(doc)) return;
    const c = this.comments.all(doc).find((one) => one.id === id),
      piece = seatOf(doc, placeOf(doc, c.on).index) + 1,
      tops = this.tops(doc),
      y = scroll.offset().y,
      top = tops[piece] + this.tall(doc, piece) - row.over - y,
      over = this.overBar(doc);
    if (top >= scroll.viewport_size().height || top + Math.min(row.high, ROW) <= over) return;
    const by = Math.min(top + row.high - over, from.y - this.pinCards.view(id).top - ROW);
    if (by <= 0) return;
    this.jumpedTo = this.held = null;
    const place = () => {
      const now = this.doc(doc.key);
      return now?.hash === doc.hash
        ? { item: ANCHOR, tops: this.tops(now), at: piece, down: tops[piece] - y - by }
        : null;
    };
    cx.spawn((cx) => this.glide.to(scroll, place, cx));
  }
  // Scrolls just enough for all of a part to be over the bar: the box being typed in, or a choice as it's picked. `find(doc)`
  // says which part it is, and `whole` leaves one taller than the view at its top.
  keepClear(cx, find, whole = false, room = null) {
    if (this.zoomed) return; // Over a picture, it's in view already.
    cx.timer.after(Math.max(SETTLES, this.comments.opensFor(this.motion, this.doc())), (cx) => {
      // Once it has opened.
      const doc = this.doc(),
        scroll = doc && this.scrolls.get(doc.key),
        found = doc && find(doc),
        index = found == null ? found : found === WHOLE ? doc.blocks.length : seatOf(doc, found);
      if (room) {
        room.pending = false;
        room.waiting = false;
        if (room !== this.comments.room || room.box !== this.comments.box || this.zoomed) return;
        if (index == null || index + 1 !== room.piece) return;
        this.pieces.moves(scroll.offset().y);
        if (room !== this.comments.room) return;
        room.waiting = !this.measured(doc);
      }
      if (index == null || index < 0 || this.inCard(doc, index) || !this.measured(doc)) return;
      const y = scroll.offset().y,
        tops = this.tops(doc),
        past = tops[index + 1] + this.tall(doc, index + 1) - (y + this.overBar(doc)),
        under = whole ? Math.min(past, tops[index + 1] - y) : past;
      if (under <= 0) return;
      this.jumpedTo = null;
      this.held = null;
      const place = () => {
        if (room) {
          // A scrollbar drag can arrive between two steps, before the next draw notices it.
          this.pieces.moves(scroll.offset().y);
          if (room !== this.comments.room || room.box !== this.comments.box || this.zoomed) return null;
          room.turn = this.glide.turn;
        }
        const now = this.doc(doc.key);
        return now?.hash === doc.hash
          ? { item: ANCHOR, tops: this.tops(now), at: index + 1, down: tops[index + 1] - y - under }
          : null;
      };
      cx.spawn((cx) => this.glide.to(scroll, place, cx));
    });
  }

  // Once some answers went, brings the next question still open into view, unless it's there already or they're off somewhere.
  toNext(doc, sent, cx) {
    const now = this.doc(),
      scroll = this.scrolls.get(doc.key),
      said = this.answers.seen(doc);
    // Or once they changed what they just sent, or write something.
    if (
      now?.key !== doc.key ||
      !this.answers.asking(now) ||
      !said[sent.key]?.sent ||
      this.comments.typingAt(now) !== null ||
      this.search.open ||
      this.glide.moving(scroll) ||
      Date.now() - this.pieces.movedAt < 2 * GOES_MS ||
      this.answers.typingAt(now) >= 0 ||
      !this.measured(now)
    )
      return;
    const open = questionsIn(now).filter((q) => !said[q.key]?.sent),
      next = open.find((q) => q.at > sent.at) ?? open[0],
      tops = this.tops(now),
      y = scroll.offset().y;
    if (!next || (tops[next.at + 1] >= y && tops[next.options.at(-1).at + 2] <= y + this.overBar(now))) return;
    this.jump(now, next.at, cx, startsIn(now)[questionsIn(now).indexOf(next)]);
  }

  foldAnswers(doc, cx) {
    const { y, tall } = {
        y: this.scrolls.get(doc.key).offset().y,
        tall: this.scrolls.get(doc.key).viewport_size().height || this.height,
      },
      tops = this.tops(doc);
    this.answers.foldChanged(
      doc,
      this.asks,
      this.motion,
      (at) => !this.search.open && tops[at + 2] > y && tops[at + 1] < y + tall,
      cx,
    ); // Find keeps them all open.
  }
  // Whether all of a piece is new, and not only words among old ones.
  isNew(index) {
    return this.tinted[index]?.length === 0;
  }
  // Whether a piece has the blue of what's new behind it. In a section that's all new the dots before its headings say so, and with
  // blue there too a doc that changed a lot was blue all over, and no longer showed what's new among the old.
  isBlue(index) {
    return this.isNew(index) && !this.newIn.inside.has(index);
  }
  // What resting on the dot before a heading says, or null for one with none.
  newSince(doc, index) {
    if (!this.newIn.heads.has(index)) return null;
    const read = lastRead(doc);
    return `New since ${read ? whenIn(read) : "you read it"}`;
  }
  // Whether a new choice says so: only among old ones, since a question that's all new needs no word on each.
  newInOld(doc, q) {
    return !marks(doc).rewritten && q.options.some(({ at }) => !this.isNew(at));
  }
  // A previous version or a deletion interrupts the blue between two changes. So does the answer over a question's
  // choices or in place of them once they have shut. While they shut for the first time the blue closes up with them.
  lineBetween(doc, index) {
    if (this.showsOld(doc, index) && (this.shownAs(doc, index).isOver || this.goneAt(doc, index))) return true;
    const q = this.asks.find(({ options }) => index >= options[0].at && index <= options.at(-1).at + 1);
    if (!q || !this.answers.asDrawn(doc)[q.key]?.sent) return false;
    const moving = this.motion.folds.has(choicesOf(doc, q));
    return (
      (index === q.options[0].at && !(moving && this.answers.justSent.has(q.key))) ||
      (!moving && !this.search.open && this.answers.folded(doc, q))
    );
  }
  // What a question's own heading says of it. Its answer says the rest once that has gone.
  standsAt(t, doc, index) {
    const { state, letter } = standsFor(this.standings.filter(({ at }) => at === index));
    if (!state || state === "sent") return null;
    const el = standingMark(t, `asks-${index}`, state, letter);
    return { el, picked: state === "picked" };
  }
  // Whether what changed in a piece is still to be read: it hasn't been on screen for a moment.
  isWet(i) {
    return Boolean(this.tinted[i]) && this.seen.wet(this.tinted, i);
  }
  // A quote outlives the selection. Keep its place only for this editor and this version of the doc.
  quotedIn(i) {
    const quote = this.quotedOld;
    return quote && quote.id === this.comments.box?.id && quote.index === i && quote.hash === this.doc()?.hash
      ? quote.range
      : null;
  }
  // A piece's changes as marks behind its words, where they are in it as it's drawn. What stands whole over it isn't said again.
  marksOf(t, i, { woven, isOver } = { woven: null, isOver: false }) {
    const parts = woven?.parts ?? this.was?.marks[i];
    return [
      ...goneMarks(woven?.olds, this.quotedIn(i)),
      ...marksIn(
        t,
        isOver ? parts?.map((part) => (part.advice ? part : { ...part, was: "" })) : parts,
        this.tinted[i],
        this.isWet(i),
        this.doc()?.blocks[i]?.kind === "table",
      ),
    ];
  }
  // What was taken out over a piece, or null. In the summary it's what was in there.
  goneAt(doc, i, card = false) {
    const gone = this.was?.gone.get(i);
    return gone && card === inTop(doc, i) ? gone : null;
  }
  // What the margin says of a piece, `inset` further out than its text. Called with where its marks are it gives the notes, its `over` is for
  // softMarks, on a `page` of that color, and its `weave` for the words of a choice.
  // `isFirst` is false for the rest of a paragraph drawn in two, whose first part says it.
  noteOn(t, doc, i, id, inset = 0, page = t.background, room = this.noteRoom, isFirst = true) {
    const wet = this.isWet(i);
    const note = (boxes, tall) => {
      if (!room || !this.tinted[i]) return [];
      const block = doc.blocks[i],
        // The first of a run of new ones speaks for all of them.
        leads = this.isBlue(i) && !(this.isBlue(i - 1) && !this.was?.whole[i - 1]?.length),
        isNew = block.kind === "image" ? "New picture" : this.was ? "New" : MIXED,
        label = isFirst ? (labelOf(this.was, i, block) ?? (leads ? isNew : null)) : null;
      return notes(
        t,
        id,
        [
          ...(label ? [{ y: 0, tall, label, tip: cameFrom(this.was, i) }] : []),
          ...(this.isNew(i) ? [] : notesOf(boxes)),
        ],
        room,
        { inset, wet },
      );
    };
    return Object.assign(note, { over: overMarks(page), weave: wovenWords });
  }
  // Where the margin beside a piece starts and how much of it is free: a wide picture or table reaches into it, and nothing stands on one. With no
  // room left the blue behind it says it's new, and one that moved has that on a line over it, as in a narrow pane.
  marginBy(doc, index, across) {
    const block = doc.blocks[index],
      { out } = !WIDENS.has(block.kind)
        ? (this.sourceBox(doc, index, across) ?? { out: 0 })
        : block.kind === "image"
          ? this.pictureBox(doc, index, across)
          : blockBox(this.drawnBlock(doc, index), across);
    return { inset: out, room: out ? noteRoom(this.marginLeft - out) : this.noteRoom };
  }
  // What codeBox takes for a block with the lines that went in it.
  wovenCode(t, doc, index, code, woven, hits, selects) {
    const { side } = code;
    return {
      ...code,
      step: false, // What was there has to be read, so it's a block.
      colors: (columns) => this.code.colors.at(woven.block, columns),
      side: side && { ...side, from: woven.to(side.from), to: woven.toEnd(side.to) },
      gone: {
        lines: woven.lines,
        quote: this.quotedIn(index),
        without: { block: doc.blocks[index], code, marks: [...this.marksOf(t, index), ...hits], onSelect: selects },
      },
    };
  }
  piece(t, doc, block, index, across, cx, group = null) {
    const inCard = (i) => inTop(doc, i);
    if (inCard(index)) return div(); // It's drawn there.
    const id = `${doc.key}|${index + 1}`,
      width = across.column;
    const blue = (i) => {
      const its = groupAt(doc, i);
      return this.isBlue(its ? this.groups.shown(doc, its) : i);
    };
    const runs = (i) =>
        blue(i - 1) && !inCard(i - 1) && blue(i) && !inCard(i) && !breaksIn(doc).has(i) && !this.lineBetween(doc, i),
      fresh = this.isBlue(index)
        ? {
            above: runs(group?.first ?? index),
            below: runs((group?.all.at(-1) ?? index) + 1),
            lit: this.comments.marks(t, index, group?.first),
          }
        : null;
    const as = this.tinted[index] ? this.shownAs(doc, index) : undefined,
      woven = as?.woven,
      changed = this.marksOf(t, index, as);
    if (block.chart && this.search.open) this.hits(doc);
    const view = this.chartAt(doc, index),
      range = view?.range,
      hits = this.found(t, doc, index + 1, "block", range, woven),
      found = woven ? hits.map(([from, to, ...how]) => [woven.to(from), woven.toEnd(to), ...how]) : hits,
      onLink = (url, cx) => this.pressLink(url, doc, cx);
    const asked = this.answers.at(doc, index, this.asks),
      within = asked ? null : this.asks.find((q) => index > q.options[0].at && index < q.options.at(-1).at);
    const question = asked?.question ?? within,
      open = !question || this.search.open || !this.answers.folded(doc, question);
    // What hangs out past the text, like a wide picture or the blue of what's new, isn't cut as it folds.
    const { wide, out } = (within &&
      (block.kind === "image" ? this.pictureBox(doc, index, across) : this.sourceBox(doc, index, across))) || {
      wide: width,
      out: 0,
    };
    const folds = (rows) =>
      this.motion.folded(choiceAt(doc, index), open, rows, 0, {
        left: Math.max(out, HANG),
        right: Math.max(HANG, wide - out - width),
        width,
      });
    if (asked)
      return this.choice(t, doc, asked, {
        id,
        index,
        open,
        width,
        fresh,
        marks: [...changed, ...found],
        onLink,
      });
    const code = block.kind === "code" ? this.codeAt(doc, index) : null,
      selects = this.selects(doc, index + 1, range?.source);
    // One with old words in it is drawn between the same two, so the space around it stays.
    const [blocks, at] =
      woven || range
        ? [[doc.blocks[index - 1] ?? NO_BLOCK, range?.block ?? woven.block, doc.blocks[index + 1] ?? NO_BLOCK], 1]
        : [doc.blocks, index];
    const dead = this.dead.of(doc);
    const drawn = () =>
      drawPiece(
        t,
        range ? `${id}-rows-${range.first}` : id,
        blocks,
        at,
        { ...across, height: this.height },
        {
          owner: this,
          key: doc.key,
          originals: doc.blocks,
          onLink,
          linkSays: saysIn(t, doc, { dead }),
          dead,
          onSelect: woven
            ? (found, cx) =>
                selects(found && { ...found, ...(block.kind === "code" ? liveCode : live)(found, blocks[at].text) }, cx)
            : selects,
          fresh,
          marks: range ? range.marks(changed) : changed,
          found: range ? range.marks(found) : found,
          was: this.tinted[index] ? this.noteOn(t, doc, index, id) : null,
          copy: this.links.at(id, { doc, block }),
          under: this.sourceBox(doc, index, across),
          newSince: this.newSince(doc, index),
          says: this.standsAt(t, doc, index),
          code: woven && code ? this.wovenCode(t, doc, index, code, woven, hits, selects) : code,
          measuring: this.groups.measures,
          picture: (b) => ({ ...this.imageOf(b, doc, cx), came: this.motion.arrived(`picture-${doc.key}|${b.src}`) }),
          openPicture: (image, cx) => this.openImage(image, cx, { doc, blocks: doc.blocks, index }),
          pressPicture: (bounds) => {
            this.pressOn(bounds);
          },
          away: this.away() === id,
          filled: across.filled ?? ((span) => this.fills.set(group?.first ?? index, span)),
          group: group && this.grouped(t, doc, group, index, { ...across, height: this.height }, cx),
          framed: (el, picture) =>
            this.pinnedIn(t, this.framed(t, el, picture, doc), picture, { doc, blocks: doc.blocks, index }),
        },
      );
    // What drawPiece has no line of text to put a note beside gets it at its top.
    const noted = (el) => {
      if (!WIDENS.has(block.kind)) return el;
      const { inset, room } = this.marginBy(doc, index, across),
        note = this.noteOn(t, doc, index, id, inset, t.background, room);
      return div()
        .relative()
        .child(el)
        .child(
          div()
            .absolute()
            .top(12)
            .left(0)
            .children(note(null, block.kind === "table" ? 32 : 24)),
        );
    };
    const body = () =>
      view
        ? chartPiece(
            t,
            id,
            block.chart,
            width,
            this.pairs,
            doc.hash,
            view.table,
            drawn,
            () => {
              if (this.search.open) this.closeFind();
            },
            range,
          )
        : drawn();
    return within
      ? div()
          .w_full()
          .children(folds(() => [body()]))
      : noted(body()); // A picture or code between two choices goes with them.
  }

  // A choice of a question, the first with the line over it once it's answered. All of them move as one.
  choice(t, doc, { question: q, nth }, { id, index, open, width, fresh, marks, onLink }) {
    const { motion, answers } = this,
      all = choicesOf(doc, q),
      answer = answers.asDrawn(doc)[q.key] ?? {},
      last = nth === q.options.length - 1,
      moving = motion.folds.has(all),
      just = answers.justSent.has(q.key);
    const picked = answer.pick === q.options[nth].letter,
      part = motion.part(all, choiceAt(doc, index), open, picked ? answers.lineTall(t, doc, q, width) : 0);
    const bar = moving && Boolean(answer.pick) ? motion.part(all, `bar-${all}`, open) : null,
      line = !nth && Boolean(answer.sent) && !(bar && just);
    // An answer in your own words picked nothing that could close up to the line, so the line opens as the choices close. A note that went
    // back to its session (`out`) leaves them open.
    const own = !nth && moving && just && !answer.pick && !answer.out ? motion.part(all, `own-${all}`, open) : null;
    const top = nth ? 4 : 8,
      bottom = last ? 12 : 4,
      note = last && (!answer.sent || (moving && just)) ? motion.part(all, `note-${all}`, open) : null;
    return div()
      .w(width)
      .text_size(typeSize.body)
      .when(Boolean(own), (e) =>
        e.child(
          own
            .opens(own.comes(div()), 8 + answers.lineTall(t, doc, q, width))
            .id(`own-${all}`)
            .child(
              div()
                .pt(distance.next)
                .child(answers.line(t, doc, q, width)),
            ),
        ),
      )
      .when(line && !own, (e) =>
        e
          .pt(distance.next)
          .child((bar ? bar.fades(div()) : div()).id(`line-${all}`).child(answers.line(t, doc, q, width, bar))),
      )
      .when(!part && last, (e) => e.child(div().h(bottom)))
      .when(Boolean(part), (e) =>
        e.child(
          div()
            .w_full()
            .when(Boolean(fresh?.above || fresh?.below), (e) => freshFill(t, fresh, top, bottom, { column: width })(e))
            // The space over the first and under the last is there when they're shut too.
            .child(!nth && !line && !own ? div().h(top) : part.gap(top))
            .child(
              answers.card(
                t,
                doc,
                {
                  question: q,
                  nth,
                  fresh: Boolean(fresh),
                  isNew: Boolean(fresh) && this.newInOld(doc, q),
                  isWet: this.isWet(index),
                },
                id,
                marks,
                onLink,
                part,
                width,
                (name, inset, page) =>
                  marks.some(([, , , look]) => look?.was)
                    ? this.noteOn(t, doc, index, `${id}-${name}`, inset, page)
                    : null,
              ),
            )
            .when(Boolean(note), (e) =>
              e.child(
                note.fades(note.box(div().id(`note-in-${all}`).w_full())).child(
                  note
                    .inside(div().w_full().flex_none())
                    .pt(distance.next)
                    .child(
                      answers.note(
                        t,
                        doc,
                        q,
                        () => this.doc() === doc && (this.mayGo(doc)?.includes(q.key) ?? true),
                        (cx, e, field) => this.sendOn(doc, cx, isKept(e), field),
                        () =>
                          (this.touring(doc) ? this.isAtAnswered(doc) : answers.allAnswered(doc)) && this.onward(doc),
                      ),
                    ),
                ),
              ),
            )
            .child(last ? div().h(bottom) : part.gap(bottom, 1)),
        ),
      )
      .when(last && Boolean(answer.sent) && !note, (e) =>
        e.children(answers.leftUnder(t, doc, q).map((el) => div().pb(bottom).child(el))),
      );
  }

  // What's selected in one piece of the doc. A sweep over several is one selection in each.
  selects(doc, piece, source = (at) => at) {
    return (found, cx) => {
      const was = this.picked?.hash === doc.hash && !(this.picked.gone && found) ? this.picked : null,
        parts = new Map(was?.parts),
        olds = new Map(was?.olds); // Only pieces where all the selected words were taken out.
      // A press on the button clears the selection first, and the button has to be there for the release.
      if (!found && was?.over) {
        was.gone = true;
        cx.notify();
        return;
      }
      if (found) parts.set(piece, found.text);
      else parts.delete(piece);
      if (found?.isOld) {
        const range = found.range;
        olds.set(piece, range && { start: source(range.start), end: source(range.end) });
      } else olds.delete(piece);
      // The pointer can be on the button already, as it is for a select all, and then nothing says so again.
      this.picked = parts.size
        ? {
            doc,
            hash: doc.hash,
            parts,
            olds,
            over: this.picked?.hash === doc.hash && this.picked.over,
            at: found?.position ?? was?.at,
            y: found?.position ? this.scrolls.get(doc.key).offset().y : was?.y,
          }
        : null;
      cx.notify();
    };
  }
  // What Ctrl+C copies on a page: what's selected in the doc's own marks and spaces, one line for each piece, as Herdr has it. Null with
  // nothing selected, or where a save changed it. A save elsewhere in the doc doesn't end it.
  copied() {
    const { doc: from, parts, gone } = this.picked ?? {},
      doc = this.doc();
    if (gone || !parts?.size || from.key !== doc?.key) return null;
    // A piece under 1 is in the summary or the title (HEAD).
    const top = ({ title, verdict, why, news, top, blocks }) =>
        JSON.stringify([title, verdict?.text, why, news, top && blocks.slice(top.at, top.to).map((b) => b.text)]),
      stays = (piece) =>
        piece >= 1 ? from.blocks[piece - 1]?.text === doc.blocks[piece - 1]?.text : top(from) === top(doc);
    if (from.hash !== doc.hash && ![...parts.keys()].every(stays)) return null;
    return saidIn(this.picked)
      .map((words) => words.trim())
      .filter(Boolean)
      .join("\n");
  }
  // Where the button for what's selected goes and what it copies, or null with nothing selected on the page.
  quoteAt(doc) {
    const picked = this.picked,
      { hash, at, y } = picked ?? {};
    if (hash !== doc.hash || !at || !this.pane) return null;
    const zoom = settings().zoom ?? 1,
      parts = thereIn(picked),
      words = saidIn(picked).join(" "),
      copy = this.copies.at(
        `quote-${doc.key}`,
        quoteLink(words, doc.key, this.sectionOf(doc, seatedWith(doc, Math.min(...parts.keys())))),
      );
    const done = copy.done && picked.copied; // Not when what was copied is the selection before this one.
    if (picked.gone && !(picked.copied ? done : picked.over)) return null;
    const on = doc.visits ? null : this.takesComment(doc, parts),
      marks = on !== null && ![...parts.keys()].some((piece) => asksHere(doc, seatedWith(doc, piece))),
      wide = COPY_WIDE + (on === null ? 0 : 2 + commentWide()) + (marks ? MARKS_WIDE : 0) + 2 * FLOAT_PAD + 2,
      left = (at.x - this.pane.x) / zoom + 6,
      top = (at.y - this.pane.y) / zoom + 14 - (this.scrolls.get(doc.key).offset().y - y);
    return top < 0 || top > this.height - FLOAT_TALL
      ? null
      : { picked, copy, done, on, words, marks, top, left: Math.max(8, Math.min(left, this.width - wide - 8)) };
  }
  // The part a comment on what's selected goes on: the last one it reaches, so the box opens near the words' end. A choice
  // has a note of its own, and the title and the dates take none, so with only those it's null.
  takesComment(doc, parts) {
    const at = (piece) =>
      isGonePiece(piece)
        ? null
        : piece >= 1
          ? piece - 1
          : piece === HEAD.verdict || piece === HEAD.label
            ? VERDICT
            : piece > 0 && piece < HEAD.says
              ? Math.round(piece * 1e4) - 1
              : null;
    return (
      [...parts.keys()]
        .sort((a, b) => drawnAt(doc, b) - drawnAt(doc, a))
        .map(at)
        .find((index) => index !== null && !this.answers.at(doc, index, this.asks)) ?? null
    );
  }
  // By the end of a selection, a bar that copies it with where it's from or comments on it. It scrolls with the words, and
  // fades out where it was with what it said.
  quoteButton(t, doc) {
    const now = this.quoteAt(doc),
      put = this.motion.aside("quote", Boolean(now), doc.key, (el, up) => pop(el, up, { top: 4 }));
    if (now) this.quoted = now;
    // Gone from under the pointer, which Herdr doesn't say, so the next one would count as pointed at and stay without its words.
    else if (this.picked) this.picked.over = false;
    if (!put) return [];
    const { picked, copy, done, on, words, top, left } = this.quoted;
    return [
      div()
        .id("quote")
        .absolute()
        .top(top)
        .left(left)
        .when(Boolean(now), (e) =>
          e
            .on_hover((over, cx) => {
              picked.over = over;
              cx.notify();
            })
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation()),
        )
        .child(
          put(h_flex())
            .id("quote-in")
            .gap(distance.set)
            .p(FLOAT_PAD)
            .rounded(lookOf(t).box)
            .border_1()
            .border_color(lookOf(t).rim)
            .bg(t.popover)
            .map(raised.menu)
            .child(
              copyButton(
                t,
                "copy-quote",
                {
                  done,
                  click: (cx) => {
                    if (now) {
                      picked.copied = true;
                      copy.click(cx);
                    }
                  },
                  box: ROW,
                  among: true,
                },
                "Copy with path",
              ).w(COPY_WIDE), // As much room at its sides as the button beside it has.
            )
            .when(on !== null, (e) =>
              e.child(
                textButton(
                  "comment-quote",
                  "Comment",
                  t,
                  () => {
                    if (now) {
                      this.comments.quote(doc, on, inShort(words));
                      const range = [on + 1, HEAD.tldr(on), HEAD.tldr(on) + REST]
                        .map((at) => picked.olds.get(at))
                        .find(Boolean);
                      if (range && picked.olds.size === picked.parts.size)
                        this.quotedOld = { id: this.comments.box.id, index: on, hash: doc.hash, range };
                      this.picked = null;
                    }
                  },
                  BUBBLE,
                  true,
                ),
              ),
            )
            .when(Boolean(now?.marks), (e) =>
              e.children(
                quickMarks(t, this.comments, doc, "quote", {
                  index: on,
                  words,
                  current: () => this.picked === picked,
                  edit: (id) => {
                    this.comments.edit(doc, id);
                    this.picked = null;
                  },
                }),
              ),
            ),
        ),
    ];
  }
  // The heading a block is under, or nothing above the first.
  sectionOf(doc, index) {
    return (
      doc.blocks.slice(0, Math.max(0, index + 1)).findLast((b) => b.kind === "h2" || b.kind === "h3")?.text ?? null
    );
  }

  moved({ section, sub }) {
    return section !== this.drawnSection?.section || sub !== this.drawnSection?.sub;
  }

  // With no `onPick` they are only words, for a list on its way out.
  // Which heading shows those under it: the one of the section you're in, unless you opened or closed one there.
  opensUnder(doc, section) {
    const was = this.unrolled;
    return was?.key === doc.key && was.hash === doc.hash && was.section === section ? was.open : section;
  }
  sectionLinks(t, doc, onPick, { section, sub: reading } = this.drawnSection) {
    // The sub-headings of the section being read open under it as the ones before fold away.
    const was = this.unrolled,
      name = (at) => `under-${doc.key}|${at}`,
      same = was?.key === doc.key && was.hash === doc.hash,
      open = this.opensUnder(doc, section),
      show = (next, cx) => {
        const old = this.unrolled ? this.unrolled.open : section; // None since the doc was picked again, which leaves what's drawn.
        if (old !== next) {
          if (old >= 0) t.motion.fold(name(old), false, cx);
          if (next >= 0) t.motion.fold(name(next), true, cx);
        }
        this.unrolled = { key: doc.key, hash: doc.hash, section, open: next };
      };
    if (!same) this.unrolled = { key: doc.key, hash: doc.hash, section, open };
    else show(open, t.motion.cx);
    const rows = outlineOf(doc.blocks, (at) => at === open || t.motion.folds.has(name(at)), {
      changed: (i) => Boolean(this.tinted[i]),
      questions: this.answers.standings(doc),
      over: doc.top?.at,
    });
    const wet = new Set(
      outlineOf(doc.blocks, () => true, { changed: (i) => this.isWet(i) }).flatMap(({ at, fresh }) =>
        fresh ? [at] : [],
      ),
    );
    // A dot for a change hangs before the name, so the changed ones can be counted down the left edge.
    const row = ({ at, sub, under, branches, fresh, asks, state, letter }) => {
      const here = !sub && at === section,
        now = here || at === reading;
      return (
        (
          onPick
            ? lit(t, `to-${at}`, h_flex(), { color: here ? NO_FILL : t.hover })
                .cursor_pointer()
                .hover((s) => s.text_color(t.foreground))
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  show(under, cx);
                  onPick(at, cx);
                  cx.notify();
                })
            : h_flex().id(`to-${at}`).rounded(lookOf(t).corner)
        )
          .relative()
          .pl(sub ? 28 : 16)
          .pr(asks ? 6 : 10)
          .py(sub ? 3 : 5)
          .gap(asks ? 4 : 8)
          .items_start()
          .text_size(typeSize.ui)
          .line_height(WORDS_TALL)
          .when(!sub, textStyle.group)
          .text_color(now || state === "open" || (fresh && !sub) ? t.foreground : t.muted)
          // It fades from one to the next as the page scrolls.
          .when(!sub, (e) =>
            e.child(
              div()
                .id(`here-${at}`)
                .absolute()
                .inset_0()
                .rounded(lookOf(t).corner)
                .bg(t.selected)
                .opacity(here ? 1 : 0)
                .transition("opacity", PICK),
            ),
          )
          .when(fresh, (e) =>
            e.child(
              div()
                .id(`fresh-${at}`)
                .absolute()
                .left(sub ? 16 : 4)
                .top(sub ? 3 : 5)
                .w(8)
                .h(18)
                .flex()
                .items_center()
                .justify_center()
                .map(tipOn(t, `fresh-${at}`, wet.has(at) ? "Changed since you read it" : "Changed, and you've seen it"))
                // Only its ring is left once all of it has been on screen.
                .child(wet.has(at) ? unreadDot(t) : quietDot(t)),
            ),
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(div().child(curlyHeading(doc.blocks[at])))
              .when(state === "picked", (el) => el.child(standingMark(t, `stands-${at}`, state, letter))),
          )
          .when(asks && state !== "picked", (e) =>
            e.child(standingMark(t, `stands-${at}`, state, letter).w(STANDS).h(18).justify_end()),
          )
          .when(branches, (e) => {
            const id = `expand-${at}`,
              expanded = open === at;
            return e.child(
              lit(t, id, h_flex())
                .size(18)
                .flex_none()
                .justify_center()
                .text_color(t.dim)
                .child(foldArrow(t, id, expanded, { size: 14 }))
                .when(Boolean(onPick), (el) =>
                  el
                    .cursor_pointer()
                    .map(tipOn(t, id, expanded ? "Hide subsections" : "Show subsections"))
                    .on_click((_event, cx) => {
                      cx.stop_propagation();
                      show(expanded ? -1 : at, cx);
                      cx.notify();
                    }),
                ),
            );
          })
      );
    };
    const under = Map.groupBy(
      rows.filter(({ sub }) => sub),
      (one) => one.under,
    );
    // What folds brings its own space, so none is between them here.
    return [
      v_flex().children(
        rows
          .filter(({ sub }) => !sub)
          .flatMap((head, i) => [
            row(head).when(i > 0, (e) => e.mt(distance.set)),
            ...(under.has(head.at)
              ? t.motion.folded(name(head.at), head.at === open, () => under.get(head.at).map(row), 2)
              : []),
          ]),
      ),
    ];
  }

  // It fades as something wide needs its room or the pane gets too narrow for it. It's behind the page, so what is wide
  // passes over it while it goes. `shows` is whether it can be pressed. It's in a view of its own: the page draws at each step of a scroll,
  // and drawing this too took 7ms of the 19 that took (2026-12-31), though it says the same until you're in another section.
  outline(t, doc, left, shows) {
    const at = this.listAs,
      changes = [...this.tinted.keys()].filter((i) => this.tinted[i]),
      look = JSON.stringify([
        ...[doc.hash, shows, at, this.top(), uiFont(), this.opensUnder(doc, at.section), this.startsOver],
        ...[changes, changes.filter((i) => this.isWet(i)), this.standings],
      ]);
    return this.pairs.views.part(
      t,
      `outline-${doc.key}`,
      (t) => this.outlineIn(t, doc, shows, at),
      v_flex().absolute().top(0).bottom(0).left(left).w(OUTLINE),
      { look },
    );
  }
  outlineIn(t, doc, shows, at) {
    // A press there goes on in the page.
    const goes = (i) => this.pairs.onPage((cx) => this.jump(doc, i, cx));
    return v_flex()
      .relative()
      .size_full()
      .child(
        v_flex()
          .id("outline")
          .min_h(0)
          .pr(distance.side)
          .track_scroll(this.outlineScroll)
          .overflow_y_scroll()
          // Its own in each doc, or one as tall as the last doc's would never say how tall it is.
          .child(
            v_flex()
              .id(`outline-in-${doc.key}`)
              .flex_none()
              .pt(this.top() + 4)
              .pb(distance.sections)
              .gap(distance.set)
              .child(
                div()
                  .pb(distance.ends)
                  .px(distance.groups)
                  .text_size(typeSize.ui)
                  .map(textStyle.group)
                  .text_color(t.dim)
                  .child("On this page"),
              )
              .children(this.sectionLinks(t, doc, shows ? goes : null, at)),
          ),
      )
      .children(scrollBar(t, "outline", this.outlineScroll));
  }

  // A layer over the page. Herdr gives a click or a scroll to everything under the pointer,
  // front to back, until something stops it.
  layer(id, onClick) {
    return div()
      .id(id)
      .absolute()
      .top(0)
      .left(0)
      .size_full()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_scroll_wheel((_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
        cx.notify();
      });
  }

  // The same sections from a button, in a pane too narrow to keep them beside the text.
  contentsMenu(t, doc) {
    const open = this.contents && !this.outlineShows(doc),
      put = this.motion.aside("contents", open, doc.key, (el, up) => pop(el, up, { top: -4 }));
    if (!put) return [];
    const after = pastContents(this.bar(), onHalf(this.at), this.width, isZoomed(this.at));
    // On its way out it holds nothing up.
    return [
      (open
        ? this.layer("contents-back", () => {
            this.contents = false;
          })
        : div().id("contents-back").absolute().top(0).left(0).size_full()
      ).child(
        div()
          .id("contents-at")
          .absolute()
          .top(4)
          .right(Math.max(12, Math.min(after, this.width - 292)))
          .w(Math.min(280, this.width - 24))
          .child(
            put(v_flex())
              .id("contents-menu")
              .relative()
              .w_full()
              .max_h(Math.max(60, this.height - 72))
              .rounded(lookOf(t).box)
              .border_1()
              .border_color(lookOf(t).rim)
              .bg(t.popover)
              .map(raised.menu)
              .child(
                v_flex()
                  .id("contents-rows")
                  .min_h(0)
                  .p(FLOAT_PAD)
                  .pr(FLOAT_PAD + 8)
                  .gap(distance.set)
                  .overflow_y_scroll()
                  .track_scroll(this.contentsScroll)
                  .children(
                    this.sectionLinks(
                      t,
                      doc,
                      open
                        ? (i, cx) => {
                            this.contents = false;
                            this.jump(doc, i, cx);
                          }
                        : null,
                    ),
                  ),
              )
              .children(scrollBar(t, "contents-rows", this.contentsScroll, { ends: FLOAT_PAD, fades: t.popover })),
          ),
      ),
    ];
  }

  // What decides how tall all of a doc's pieces are. A new one means none is known until it's drawn again.
  lies(doc) {
    const { left, column, reach, past } = this.across(doc);
    return [
      doc.key,
      doc.hash,
      left,
      column,
      reach,
      past,
      this.isWide(doc),
      pageFont(),
      textLayout(),
      this.code.char.toFixed(2),
      blankHeadPx().toFixed(1),
      this.tight(),
      settings().zoom,
    ].join("|");
  }
  // And the few pieces something else changes too, each with what it is now: the choices of a question fold and Find opens them, and a
  // comment sits under its part, or in the header.
  varies(doc) {
    const now = new Map(),
      add = (i, what) => now.set(i, `${now.get(i) ?? ""}|${what}`);
    for (const i of doc.chartIndices ?? []) {
      const { table, range } = this.chartAt(doc, i);
      add(i + 1, range?.first ?? table);
    }
    for (const q of this.asks)
      for (let i = q.options[0].at; i <= q.options.at(-1).at; i++)
        add(i + 1, !this.search.open && this.answers.folded(doc, q));
    const comments = this.comments.shape(doc);
    for (const at of this.comments.now.keys())
      if (at !== WHOLE) add(at === VERDICT || inTop(doc, at) ? 0 : seatOf(doc, at) + 1, comments);
    return now;
  }

  // The header and the pieces under it that are near the view, and an empty space as tall as the rest.
  inTime(t, doc, cx, make) {
    const scroll = this.scrolls.get(doc.key),
      y = scroll.offset().y,
      stood = this.stood.get(doc.key);
    // Before anything is held, or a scroll this draw is the first to see would let go of that again.
    if (this.pieces.of === doc.key) this.pieces.moves(y);
    let held = this.holding();
    // One above the view that came out another height moves what's being read, so with nothing held the page goes along.
    if (!held && y > 0 && stood?.hash === doc.hash && !this.glide.moving(scroll)) {
      // Someone who scrolled since then sees what's drawn, where each part already is as tall as it came out.
      const was = stood.y === y && stood.tops.at(-1) > y ? stood.tops : this.topsSeen(doc),
        at = Math.min(pieceAt(was, y), doc.blocks.length),
        tops = this.tops(doc);
      if (Math.abs(tops[at] - was[at]) >= 1)
        held = this.held = {
          hash: doc.hash,
          piece: at,
          share: (y - was[at]) / (was[at + 1] - was[at] || 1),
          down: 0,
          moved: true,
          anchor: null,
          until: Date.now() + HOLD,
        };
    }
    this.standsNow = { hash: doc.hash, y, tops: this.tops(doc) };
    const id = (i) => `${doc.key}|${i}`,
      all = doc.blocks.length + 1;
    const as = this.lies(doc),
      varies = this.varies(doc);
    this.sized = this.sizes.get(doc.key);
    if (this.sized?.as !== as) this.sizes.set(doc.key, (this.sized = { as, varies, pieces: new Set(), drawn: [] }));
    const { pieces, varies: was } = this.sized;
    // A picture has to fit the pane's height too. There can be hundreds, and a step of a scroll changes nothing of that.
    if (this.sized.height !== this.height) {
      if (this.sized.height !== undefined) for (const i of picturesOf(doc.blocks)) pieces.delete(seatOf(doc, i) + 1);
      this.sized.height = this.height;
    }
    if (was)
      for (const i of new Set([...was.keys(), ...varies.keys()])) if (was.get(i) !== varies.get(i)) pieces.delete(i);
    this.sized.varies = varies;
    // What was never drawn has no height yet, so measuring one above the view would push what's being read down.
    const known = (i) => pieces.has(i) && this.heights.has(id(i)),
      rest = pieces.size < all || !this.measured(doc);
    if (rest && y > 0 && !held?.resuming && !this.pieces.moving() && !this.glide.moving(scroll))
      for (let i = pieceAt(this.tops(doc), y) - 1; i >= 0; i--)
        if (!known(i)) {
          this.holdPlace();
          break;
        }
    // Until all of it is measured a held place can still move, however long that takes.
    if (rest && held && held.until !== Infinity) held.until = Math.max(held.until, Date.now() + HOLD);
    // The editor and the heading can report their heights after Find has already jumped.
    if (held?.editor && held.editor === this.comments.box?.id && held.hit === this.search.hits[this.search.at]) {
      const down = this.findDown(doc, held.hit, held.down);
      if (held.down !== down) {
        held.down = down;
        held.jumped = true;
        held.moved = true;
      }
    }
    const goals = [this.glide.moving(scroll) ? this.glide.goal : null, held ? this.heldAt(doc, held).top : null];
    // A selection goes with the text it's in, and typing with its box, so those stay drawn wherever they are. So does
    // all that was drawn since a press, which a sweep over it may be selecting.
    const noted = this.answers.typingAt(doc),
      written = this.comments.typingAt(doc),
      typing = [
        ...(noted < 0 ? [] : [noted + 1]),
        ...(written === null || written === WHOLE
          ? []
          : [written === VERDICT || this.inCard(doc, written) ? 0 : seatOf(doc, written) + 1]),
      ];
    // Neither does a question that's folding go, or one of its choices could stay a gap as tall as it was.
    const folding = this.asks
      .filter((q) => this.motion.folds.has(choicesOf(doc, q)))
      .flatMap((q) =>
        Array.from({ length: q.options.at(-1).at - q.options[0].at + 1 }, (_, i) => q.options[0].at + i + 1),
      );
    const picked =
      this.picked?.doc.key === doc.key
        ? [...this.picked.parts.keys()].map((piece) => {
            const at = seatedWith(doc, piece);
            return at < 0 ? 0 : seatOf(doc, at) + 1;
          })
        : [];
    const sweeping = this.sweeping?.hash === doc.hash ? this.sweeping.pieces : null;
    const { rows, unseen } = this.pieces.draw(
      cx,
      this.motion,
      {
        now: () => this.tops(doc),
        known,
        rest,
        covered: this.covered() || Boolean(this.leaving),
        views: [y, ...goals.filter((top) => top != null)],
        aim: [...(this.glide.moving(scroll) ? [this.glide.piece] : []), ...(held ? [held.piece] : [])],
        tall: scroll.viewport_size().height || this.height,
        of: doc.key,
        bottom: () => scroll.content_size().height - scroll.viewport_size().height,
        keep: [...(held ? [held.piece] : []), ...typing, ...folding, ...picked, ...(sweeping ?? [])],
        where: () => (this.doc()?.key === doc.key && !this.covered() && !this.leaving ? scroll.offset().y : null),
      },
      (i, unseen = false) => {
        this.sized.drawn.push(i);
        return unseen ? this.onlyTall(() => make(i, { t, cx })) : make(i);
      },
    );
    this.unseen = { doc, sized: this.sized, make };
    // What it drew last stays in it until it draws again, and a question's field in two places at once would have the keyboard in the wrong one.
    const { of, parts } = this.aside;
    if (parts.length && (of !== this.sized || rows.some(({ i }) => parts.includes(i)))) this.swapMeasurer(cx);
    const tops = this.tops(doc);
    if (sweeping) for (const { i } of rows) if (i !== undefined) sweeping.add(i);
    return [
      ...rows.map(
        ({ el, from, to }) =>
          el ??
          div()
            .id(`gap-${id(from)}`)
            .w_full()
            .flex_none()
            .h(tops[to] - tops[from]),
      ),
      ...(this.measurer && rest
        ? [outOfSight(this.measurer)]
        : unseen.length
          ? [outOfSight(v_flex().w_full().children(unseen))]
          : []),
    ];
  }
  newMeasurer(cx) {
    return cx.new(Unseen, {
      draw: (t, cx, motion) => this.measureParts(t, cx, motion),
      shows: () => this.showsNow(this.aside.parts),
    });
  }
  // One with nothing in it yet. Herdr makes no view during a draw, so there's always one ready, and the next is made after it. Without one the
  // page goes without for this draw, and is drawn again once there is.
  swapMeasurer(cx) {
    if (this.measurer) this.oldMeasurers.push(this.measurer);
    this.aside = { of: null, parts: [] };
    this.measurer = this.spare;
    this.spare = null;
    const after = (cx) => {
      if (!this.readyMeasurers(cx)) cx.timer.after(SETTLES, after);
    };
    cx.timer.after(0, after);
  }
  // Whether it could: until a draw was whole, the page on screen still has the old one.
  readyMeasurers(cx) {
    if (!this.motion.whole) return false;
    for (const old of this.oldMeasurers.splice(0)) old.release();
    const none = !this.measurer;
    this.measurer ??= this.newMeasurer(cx);
    this.spare ??= this.newMeasurer(cx);
    if (none) cx.notify();
    return true;
  }
  // Someone who reads further down stays where they are while what's above them is measured, also over a save or a while in another doc.
  holdToMeasure() {
    const doc = this.doc(),
      scroll = this.scrolls.get(doc?.key);
    if (!scroll || scroll.offset().y <= 0 || this.glide.moving(scroll)) return;
    const held = this.holding();
    if (held) held.until = Math.max(held.until, Date.now() + HOLD);
    else if (this.pieces.span?.up >= 0 || this.learnt.has(doc.key)) this.holdPlace();
  }
  // What was learned out of sight counts only from the doc's next draw, or a save: with a new height for something above and the old place on
  // screen, whoever asks what's in view meanwhile would be told of other parts.
  takeLearnt(doc) {
    const { heights } = this,
      held = doc === this.doc() && this.holding();
    for (const [i, tall] of this.learnt.get(doc.key) ?? []) {
      const id = `${doc.key}|${i}`;
      if (held && heights.get(id) !== tall) held.moved = true;
      heights.set(id, tall);
    }
    this.learnt.delete(doc.key);
  }
  learns(doc, i, tall) {
    if (!this.learnt.has(doc.key)) this.learnt.set(doc.key, new Map());
    this.learnt.get(doc.key).set(i, tall);
  }
  // Draws a part only for how tall it is, with nothing in it that takes long and changes that by nothing.
  onlyTall(draw) {
    this.groups.measures = this.pairs.measures = true;
    const el = draw();
    this.groups.measures = this.pairs.measures = false;
    return el;
  }
  // The next few parts of the doc that nobody has seen yet, for the view that measures them. What they ask for, like a picture's size, is the
  // page's to do and to draw, since that view is gone before some of it comes.
  measureParts(t, cx, motion) {
    this.groups.measures = this.pairs.measures = false; // A draw that was cut off never got to say so.
    const { unseen } = this;
    if (!unseen || unseen.doc !== this.doc() || unseen.sized !== this.sized || this.covered() || this.leaving)
      return [];
    const { sized, make, doc } = unseen,
      drawn = [],
      its = asPage(this.pairs.onPage);
    this.aside = { of: sized, parts: drawn };
    const els = this.pieces.measure(
      motion,
      (i) => {
        drawn.push(i);
        return this.onlyTall(() => make(i, { t, cx: its }));
      },
      (i) => {
        if (!this.heights.has(`${doc.key}|${i}`)) this.learns(doc, i, GUESSED);
        sized.pieces.add(i);
      },
    );
    for (const i of drawn) sized.pieces.add(i);
    return els;
  }
  page(t, doc, cx) {
    this.laid.set(doc.key, { hash: doc.hash, tops: this.topsSeen(doc) });
    this.standsNow = null;
    this.takeLearnt(doc);
    this.seesToday(doc);
    const lap = laps("tc-docs"); // Each piece of a doc's draw has a name in the log.
    this.dead.look(doc, cx);
    // Aa here or on another page changes it, and the text above would push what's being read away.
    if (this.font && this.font !== pageFont()) this.holdPlace();
    this.font = pageFont();
    const across = this.across(doc),
      { left, column, outlined } = across,
      zoom = settings().zoom ?? 1;
    // Before anything that asks how wide a part is, as a table with its old column in it is wider (`outlineAway`).
    this.tinted = this.tintedIn(doc);
    this.was = this.tinted === NOTHING ? undefined : marks(doc).was;
    this.asks = this.answers.shown(doc);
    this.drawnSection = this.section(doc);
    this.listAway = this.outlineAway(doc) ? doc.key : null;
    this.drawn = true;
    const now = (this.changed.now = this.changesAt(doc));
    this.askSteps.now = this.asksAt(doc);
    this.seen.here = now?.stops[now.at] ?? null;
    if (now) this.keepShown(doc);
    if (this.measured(doc) && !this.loading(doc) && this.scrolls.get(doc.key).viewport_size().height > 0)
      this.laidOut = doc.key;
    const shows = outlined && !this.listAway;
    if (shows) this.contents = false; // The menu isn't needed, and shouldn't be back when this one goes.
    const put = this.motion.aside("outline", shows, doc.key);
    if (shows) {
      this.listAs = this.drawnSection;
      this.listAt = across.list;
    } // It keeps its rows and its place on its way out.
    if (!put && !this.contents) this.unrolled = null;
    this.newIn = newSections(doc.blocks, (i) => this.isNew(i)); // Once a draw, not for every piece.
    this.marginLeft = left;
    // As the list comes or goes the text has another place, and what floats at its foot goes along. The list fades from there first.
    this.shift = this.motion.reshaped("text", left, outlined, `${doc.key}|${across.sections}`, outlined ? 0 : LEAVES);
    const { shift } = this;
    this.noteRoom = noteRoom(left);
    this.seen.watch(this.tinted, () => this.changesInView(doc), cx);
    this.foldAnswers(doc, cx);
    this.comments.look(doc, this.tight(), this.motion, this.zoomed);
    if (this.comments.room?.waiting && this.measured(doc)) this.clearComment(cx);
    this.holdForReply(doc);
    // An ask marked done has nothing left to say, so its color goes, slowly: both are there, and one fades as the other comes.
    const needs = this.answers.asking(doc);
    this.standings = this.answers.standings(doc, needs);
    const child = (i, el, unseen = null) =>
      div()
        .id(this.boxOf(doc, i))
        .pl(left)
        .w_full()
        .flex_none()
        .on_size_change((size, cx) => {
          const key = `${doc.key}|${i}`,
            tall = size.height / zoom;
          // The page is drawn with it a moment later, for a few at once (`learned` in shared/page.js).
          if (unseen) {
            if (this.doc(doc.key)?.hash === doc.hash) this.learns(doc, i, tall); // Since a save it's another part's place.
            return;
          }
          const grew = this.comments.room?.piece === i && this.tall(doc, i) !== tall;
          this.heights.set(key, tall);
          if (grew) this.clearComment(cx);
          if (this.holding()) {
            this.held.moved = true;
            if (!this.covered()) cx.notify();
          } else if (i && i - 1 === this.answers.typingAt(doc)) this.answers.grew(cx);
        })
        .child(el);
    // A line and a wide gap between two questions. The line goes with what's above it, so a jump to a
    // question lands on the question.
    const breaks = breaksIn(doc);
    const under = new Set(
      questionsIn(doc)
        .map((q) => q.at)
        .filter((i) => isClose(doc, i)),
    );
    const apart = (i, el) => {
      const inset = breakInset(doc, i);
      return !inset && !breaks.has(i + 1) && !under.has(i)
        ? el
        : v_flex()
            .when(Boolean(inset), (e) => e.pt(inset))
            .child(under.has(i) ? div().mt(-20).child(el) : el) // A question under its own picture comes this much nearer to it (`isClose`).
            .when(breaks.has(i + 1), (e) =>
              e.child(div().w(column).pt(distance.page).border_b(1).border_color(t.border)),
            );
    };
    const header = (unseen) =>
      child(
        0,
        div()
          .w(column)
          .pt(this.top())
          .child(this.header(unseen?.t ?? t, doc, column, unseen?.cx ?? cx)),
        unseen,
      );
    lap("a doc, getting ready");
    // With `unseen` it's only for how tall it is, drawn by whoever's `t` and `cx` that has.
    const pieces = this.inTime(t, doc, cx, (i, unseen = null) =>
        i
          ? child(i, apart(i - 1, this.seated(unseen?.t ?? t, doc, i - 1, across, unseen?.cx ?? cx)), unseen)
          : partOf("tc-docs", "a doc's header", () => header(unseen)),
      ),
      [anchor] = this.anchors(doc);
    lap("a doc's parts");
    const page = v_flex()
      .id(`page-${doc.key}|${LOADED}`)
      .flex_1()
      .min_h(0)
      .w_full()
      .when(Boolean(put), (e) => e.child(put(this.outline(t, doc, this.listAt ?? across.list, shows))))
      .child(
        div()
          .relative()
          .w_full()
          .flex_1()
          .min_h(0)
          .child(
            v_flex()
              .id(`scroll-${doc.key}`)
              .when(Boolean(shift), (e) => e.relative().left(shift.by))
              .when(Boolean(shift?.moves), (e) => e.transition("left", shift.moves))
              .size_full()
              .overflow_y_scroll()
              .track_scroll(this.scrolls.get(doc.key))
              .font_family(uiFont())
              .on_scroll_wheel((_e, cx) => {
                this.comments.room = null;
                this.letGo();
                this.arriving = null;
                this.glide.stop();
                this.pieces.wheeled();
                this.pinCards.scrolled(cx);
                this.followScroll(cx);
              })
              .children(down(this.scrolls.get(doc.key), anchor && scrollAnchor(anchor)))
              .children(anchor ? [] : [div().absolute().size(0)])
              .children(pieces)
              .child(
                div()
                  .id(`end-${doc.key}`)
                  .pl(left)
                  .w_full()
                  .flex_none()
                  .on_size_change((size, cx) => {
                    this.heights.set(`${doc.key}|whole`, size.height / zoom);
                    if (this.holding()?.piece > doc.blocks.length) {
                      this.held.moved = true;
                      cx.notify();
                    }
                  })
                  .child(this.comments.atEnd(t, doc, column, this.marksAtEnd(doc)))
                  .children(this.frontTurn(t, doc))
                  .children(this.nextRow(t, doc, column)),
              )
              .child(div().h(this.after(doc)).flex_none()),
          )
          .children(scrollBar(t, `scroll-${doc.key}`, this.scrolls.get(doc.key))),
      )
      .children(
        this.floats(
          t,
          doc,
          now,
          across,
          isRange(doc)
            ? { left: left + column, column: (across.outlined ? across.list : this.width) - left - column }
            : null,
        ),
      )
      .children(this.quoteButton(t, doc));
    lap("a doc, what's around its parts");
    return page;
  }

  // Under the text of Today and the days before it, the way back to its front page. The way there is in the ⋯ menu.
  frontTurn(t, doc) {
    if (!doc.front || !(isToday(doc) || isEarlierDay(doc))) return [];
    return [!this.frontOn(doc) && this.todayFront.back(t, doc, (cx) => this.toTop(doc, cx, true))]
      .filter(Boolean)
      .map((el) => v_flex().items_start().pt(distance.sections).child(el));
  }
  // The date over those, which goes from day to day. Over a recap of any days it's their name, to pick others.
  dayControl(t, doc, room, cx) {
    if (isRange(doc))
      return h_flex()
        .ml(-distance.side)
        .child(this.activity.calendar.recap.control(t, doc.title, "left", cx));
    this.todayDays.shown = isEarlierDay(doc) ? /([^/]+)\.md$/.exec(doc.key)[1] : null;
    this.todayDays.title = doc.title;
    return this.todayDates.draw(t, room, cx);
  }
  // Where what happened while you were away goes on it, or nowhere on another day's.
  awayOn(doc) {
    return isToday(doc) ? this.todayPage.away(doc) : "gone";
  }
  // Whether a doc is drawn as a front page. Finding, a question, a comment on a part and a link to one all go by the doc's own parts, so those bring them back.
  frontOn(doc) {
    if (!doc.front || !(isToday(doc) || isEarlierDay(doc)) || this.todayFront.isText(doc)) return false;
    if (this.search.open || this.arriving || this.comments.asParts) return false;
    const { box } = this.comments,
      // One that was sent is done with, and stays in the list for days. The box counts from when it opens, with nothing in it yet.
      notes = [...this.comments.waiting(doc), ...(box?.key === doc.key ? [box] : [])];
    return !this.answers.asking(doc) && notes.every(({ on }) => on.kind === "doc");
  }
  // What Today is headed with, for Home, null with nothing to say. It's worked out again only once the page or the
  // part of the day is another one. Until the docs are read it's the last one there was, so Home opens as it was and nothing on it moves.
  dayLine() {
    if (!this.dayLined) this.dayLined = { key: "", line: JSON.parse(localStorage.getItem(DAY_LINE) ?? "null") };
    if (!this.docs) return this.dayLined.line;
    const doc = this.docs.find(isToday);
    if (!doc) return null;
    const isBack = this.todayPage.away(doc) === "leads",
      phase = this.todayFront.at ?? partOfDay(Date.now()),
      key = `${doc.hash}/${phase}/${isBack}`;
    if (this.dayLined.key !== key) {
      const first = isBack && this.todayPage.edition(doc).first;
      this.dayLined = { key, line: lineOf(doc, phase, first) };
      localStorage.setItem(DAY_LINE, JSON.stringify(this.dayLined.line));
    }
    return this.dayLined.line;
  }
  // What Today has is seen once it's drawn in the window you're at, and says whether that's news.
  seesToday(doc) {
    const isShown = isToday(doc) && this.looking() && (!this.frontOn(doc) || this.todayFront.held?.hash === doc.hash);
    return isShown && this.todayPage.seen(doc);
  }
  // Its news is held back while you read it, so once a second: whether it's out of sight, or has rested long enough.
  keepFront(cx) {
    const up = this.doc();
    // You can come back to a page that was drawn while you were away.
    if (up && this.seesToday(up)) asksFor("Today's dot, now that you saw it", cx);
    if (!up || !this.onScreen() || !this.frontOn(up)) return this.todayFront.leave();
    if (
      this.todayFront.isOld(up, isEarlierDay(up), this.awayOn(up)) ||
      this.todayFront.live !== JSON.stringify(this.liveToday(this.todayFront.held))
    )
      asksFor("Today at another hour, or with news", cx);
  }
  waitsOnHome(needs = homeData(NEEDS)) {
    return needs?.items && !needs.stale && Date.now() - needs.at < STALE_MS
      ? Number(headlineOf(needs).lead ?? 0)
      : null;
  }
  liveToday(held) {
    if (held.phase === "past") return {};
    const work = homeData(WORK),
      needs = homeData(NEEDS),
      waiting = this.waitsOnHome(needs);
    return liveOn(
      held,
      work && !work.stale && Date.now() - work.at < STALE_MS ? work : null,
      waiting === null ? [] : needs.items,
      waiting,
    );
  }
  frontPage(t, doc, cx) {
    const across = this.across(doc),
      zoom = settings().zoom ?? 1,
      scroll = this.scrolls.get(doc.key),
      held = this.todayFront.of(doc, isEarlierDay(doc), this.awayOn(doc));
    this.pieces.span = null; // Those of its text, or a picture here would wait for a draw of that.
    this.seesToday(doc);
    this.font = pageFont();
    this.drawn = true;
    this.listAway = null;
    this.shift = null;
    this.contents = false;
    this.comments.look(doc, this.tight(), this.motion);
    // What a part of the doc is drawn by (`seated`), as nothing in it is marked here.
    this.tinted = NOTHING;
    this.was = undefined;
    this.newIn = newSections(doc.blocks, () => false);
    this.noteRoom = noteRoom(across.left);
    this.asks = this.answers.shown(doc);
    this.standings = this.answers.standings(doc, false);
    const keep = this.topRoom(doc),
      { left, room } = columnOf(this.width, keep),
      [anchor] = this.anchors(doc);
    const live = this.liveToday(held);
    this.todayFront.live = JSON.stringify(live);
    const front = this.todayFront.draw(t, doc, held, {
      ...live,
      inbox: openInInbox,
      cx,
      zoom,
      width: this.width,
      height: this.height,
      top: this.top(),
      y: scroll.offset().y,
      goes: (top, cx) =>
        cx.spawn((cx) => this.glide.to(scroll, () => ({ item: 0, tops: [this.top() + top], at: 0 }), cx)),
      checked: isToday(doc) ? this.todayPage.checked : null,
      again: (cx) => this.todayPage.again(cx),
      dates: this.dayControl(t, doc, room, cx),
      ...(held.front.range && {
        parts: rangeParts,
        ends: openSays,
        keep,
        ...(held.front.range.of + held.front.range.many > 0 && {
          corner: copyRange(this.copies.at(`range-${doc.key}`, held.front.range.copy)),
        }),
      }),
      picture: (src, doc, cx, shows) =>
        this.imageOf(
          { src, ...(shows && { scale: copyWidth(shows.wide * (settings().zoom ?? 1)) / shows.of }) },
          doc,
          cx,
        ),
      arrived: (src) => this.motion.arrived(`picture-${doc.key}|${src}`),
      copy: (path, size, wide, high, cx) =>
        size ? this.groups.smallOf(path, size, cx, { wide, high, name: `front-${wide}` }) : path,
      // One to a part of it is in its text, which has the whole lists (`arrive`).
      follow: (link, doc) =>
        link.startsWith("#")
          ? (cx) => {
              this.arriving = { section: link, until: Date.now() + HANDOFF_MS };
              cx.notify();
            }
          : this.openLink(link, doc),
      story: (id, cx) => {
        const its = this.activity
          .told()
          .stories.find((one) => one.id === id || [...one.entries, ...one.asks].some((its) => its.id === id));
        this.show(ACTIVITY, cx);
        if (its) this.activity.toStory(its, cx);
        cx.notify();
      },
      home: (cx) => {
        this.show(HOME, cx);
        cx.notify();
      },
      activity: (cx) => {
        this.show(ACTIVITY, cx);
        cx.notify();
      },
      openDay: (day, cx) => this.todayPage.open(day, cx),
      decided: (since) => madeOn(Date.now(), since),
      decisions: (cx) => {
        this.show(ACTIVITY, cx);
        this.activity.showKind("decided", cx);
      },
      // In the Inbox, with its choices open, or in its doc where HQ's list doesn't have it.
      change: (one, cx) => {
        if (one.board && !one.gone) tell(SHOW, { question: one.board, at: Date.now() });
        else this.toMade(one)?.go(cx);
      },
      whole: (one) => (one.entry ? this.toDecided(this.decidedIn(one.entry, one.asks)) : this.toMade(one)),
    });
    return v_flex()
      .id(`page-${doc.key}|front|${LOADED}`)
      .flex_1()
      .min_h(0)
      .w_full()
      .on_mouse_down("left", () => this.todayFront.touch())
      .child(
        div()
          .relative()
          .w_full()
          .flex_1()
          .min_h(0)
          .child(
            v_flex()
              .id(`scroll-${doc.key}`)
              .size_full()
              .overflow_y_scroll()
              .track_scroll(scroll)
              .font_family(uiFont())
              .on_scroll_wheel((_e, cx) => {
                this.glide.stop();
                this.followScroll(cx);
              })
              .children(down(scroll, anchor && scrollAnchor(anchor)))
              .children(anchor ? [] : [div().absolute().size(0)])
              .child(front)
              .child(
                div()
                  .pl(left)
                  .w_full()
                  .flex_none()
                  .child(this.comments.atEnd(t, doc, room, this.marksAtEnd(doc)))
                  .children(this.frontTurn(t, doc)),
              )
              .child(div().h(this.after(doc)).flex_none()),
          )
          .children(scrollBar(t, `scroll-${doc.key}`, scroll)),
      )
      .children(this.floats(t, doc, null, across, { left: left + room, column: this.width - left - room }));
  }

  // Leave the full bar to the counts and arrows for questions and changes.
  marksAtEnd(doc) {
    return this.short() || questionsIn(doc).length > 0 || Boolean(marks(doc).parts);
  }

  // The one bar of a doc, at the page's foot on every doc, short or long, so it's always on the same spot. It's there as
  // long as the doc is, and changes with what they're at: reading, it's only its two tools, a comment on the whole doc and back to the top. Then the way through what changed (`now`) and
  // your answers come after those, on one row where they fit and else one over the other. While that comment is written, the box for it is all of the bar.
  // It's in the middle of the text, between the two arrows. On a page with rows right across, like Today, it's in the `margin` right of them where it fits.
  floats(t, doc, now, across, margin = null) {
    const writes = this.comments.onAll(doc);
    if (this.height > 0 && this.height < FLAT && !writes) return [];
    const drawWide = this.hasPictures(doc) ? ROW + 2 : 0;
    const takes = doc.visits
        ? TO_TOP
        : commentWide() + ROW + (this.marksAtEnd(doc) ? 0 : MARKS_WIDE) + drawWide + 4 * FLOAT_PAD + 2 * FLOAT_UP,
      fits = Boolean(margin) && !writes && margin.column >= takes,
      { left, column } = fits ? margin : this.foot(across, doc),
      room = column - 2 * FLOAT_PAD - 2,
      was =
        this.floated.key === doc.key
          ? this.floated
          : (this.floated = { key: doc.key, tall: 0, most: 0, wide: 0, at: null, eases: null, column });
    if (was.column !== column) Object.assign(was, { column, at: null, eases: null });
    const put = this.motion.aside("float", true, doc.key, (el, up) => pop(el, up));
    const bar = (rows, bare = false) => [
      floatBar(t, `float-${doc.key}`, rows, {
        left,
        width: column,
        shift: this.shift,
        put,
        bare,
        held: bare ? null : was, // Sending your answers takes Send away, and nothing moves back under your hand.
        onHover: (on, cx) => heldBar(was, column, on, cx),
        onSize: (size, cx) => {
          const zoom = settings().zoom ?? 1,
            tall = size.height / zoom;
          if (!bare) was.wide = size.width / zoom;
          if (tall !== was.tall) {
            was.tall = tall;
            was.most = Math.max(was.most, bare ? 0 : tall);
            this.clearComment(cx);
            cx.notify();
          }
        },
      }).when(this.covered(), (el) => el.invisible()), // A picture that's large over it has a bar of its own in the same place.
    ];
    if (writes) {
      const wide = Math.min(WIDEST, column),
        { id } = this.comments.box;
      return bar(
        [
          div()
            .w(wide)
            .child(
              this.comments.writer(t, doc, {}, wide, false, true, () => {
                this.comments.remove(doc, id);
              }),
            ),
        ],
        true,
      );
    }
    const short = this.short(),
      inBar = !this.marksAtEnd(doc),
      rule = 9 + 2 * FLOAT_GAP,
      corner = floatCorner(t),
      commenting = this.pageTool(doc) === "box" && this.marking.on, // Only once it went to a picture: until then its box is all of the bar.
      comment = (cx) => {
        this.putAway();
        if (!commenting) this.comments.open(doc, WHOLE);
        cx.notify();
      },
      says = drawWide
        ? { title: "Comment on the whole doc", under: "Or press a spot on a picture, or drag a box there" }
        : "Comment on the whole doc",
      lit = (wide) =>
        this.toolButton(t, "comment-whole", BUBBLE, "Comment", {
          on: true,
          tint: t.focus,
          tip: { title: "Stop commenting", keys: ["Esc"] },
          wide,
          press: comment,
          corner,
        });
    // Gray on a doc that's all in view, so the bar's buttons are on one spot whatever doc is open.
    const top = () =>
      iconButton(
        "to-top",
        "mods/tc-docs/arrow-up-to-line.svg",
        this.isDown(),
        t,
        (cx) => this.toTop(doc, cx),
        "Back to the top",
        corner,
      );
    // On a page that's only here to be read it's alone, and there only once there's a way back.
    if (isRange(doc) && !fits) return [];
    if (doc.visits) return this.isDown() ? bar([floatRow().child(top())]) : [];
    const hidden = !now && !this.tooFlat(doc) && !this.highlighted(doc) ? this.stopsIn(doc) : NOTHING,
      told = now ?? (hidden.length ? { stops: hidden, at: -1, next: -1, back: -1 } : null); // What the switch in it is about, showing or not.
    const news = (this.toldNew = this.newAway(doc)), // With the way to it.
      newWords = count(news, "new reply", "new replies"),
      newWide = news ? textPx(newWords, TEXT_PX) + 8 + 28 + 2 : 0,
      toNew = () =>
        textButton(
          "new-replies",
          newWords,
          t,
          (cx) => this.toReply(doc, cx),
          unreadDot(t),
          true,
          false,
          corner,
        ).text_color(t.unread);
    const tools = (el, ownRow = false, named = 0) =>
        h_flex()
          .gap(distance.set)
          .flex_none()
          .when(ownRow, (e) => e.w_full())
          .items_center()
          .child(el)
          .children(inBar ? quickMarks(t, this.comments, doc, "whole", { corner }) : [])
          // In a pane too narrow for it, it's only on the enlarged picture.
          .children(drawWide && (!ownRow || both.wide - rule + named <= room) ? [this.drawButton(t, corner)] : [])
          .children(news ? [toNew()] : [])
          .child(top().when(ownRow, (e) => e.ml_auto())),
      named = () =>
        commenting
          ? lit(commentWide())
          : textButton("comment-whole", "Comment", t, comment, BUBBLE, true, false, corner)
              .pl((ROW - ICON_PX) / 2) // Its icon as far from the bar's end as the icon at the other end is.
              .map(tipOn(t, "comment-whole", says)),
      icon = () => (commenting ? lit(0) : iconButton("comment-whole", BUBBLE, true, t, comment, says, corner)),
      alone = (compact = false) => (compact ? tools(icon(), true) : tools(named(), true, commentWide() - ROW)),
      el = tools(icon()),
      both = { el, wide: 2 * ROW + 2 + (inBar ? MARKS_WIDE : 0) + drawWide + newWide + rule };
    const steps = (room, end = false) =>
      this.changed.row(t, told, {
        shows: Boolean(now),
        turn: (on, cx) => this.showChanges(doc, on, cx),
        read: lastRead(doc),
        room,
        end,
        go: (stop, cx) => this.goToChange(doc, stop, cx),
        kind: (stop) => kindOf(stop, this.tinted, this.was),
        seen: (stop) => this.seen.all(this.tinted, stop),
      });
    const tour = this.touring(doc),
      asks = this.askSteps.now,
      arrows =
        asks && this.askSteps.arrows(t, "answers", asks, "question", (stop, cx) => this.goToChange(doc, stop, cx));
    // Keep a whole-doc mark on the same row even after the pointer leaves it.
    const keepRow =
      inBar && commentsOn(doc).list.some((c) => !c.sent && c.on.kind === "doc" && c.id.startsWith("mark-"));
    const answers = this.answers.bar(
      t,
      doc,
      {
        room,
        short,
        tools: told || keepRow ? null : both,
        arrows: tour ? null : arrows,
        missing: (q, cx) => this.answers.meant() && this.goToOpen(doc, q, cx),
        tour: tour && {
          ...tour,
          may: this.mayGo(doc),
          skip: this.answers.turns((cx) => this.goTour(cx, { skip: true })),
          aside: this.answers.turns((cx) => this.goTour(cx, { aside: true })),
        },
        next: (room) => this.wayOn(t, doc, room),
        leave: (answered) => this.wayOut(t, doc, !answered),
        onward: () => this.onward(doc),
        send: (cx, e) => this.sendOn(doc, cx, isKept(e)),
        closed: this.whose(doc).app,
      },
      (id, label, onClick) => this.button(t, id, label, onClick),
    );
    // Close ends the bar's last row. A send that the bar has forgotten can still come back with your answers, so not while one is out.
    const out = answers || (questionsIn(doc).length > 0 && this.answers.goes(doc)) ? null : this.wayOut(t, doc, true),
      ending = (after) => (out ? [this.wayOut(t, doc, true, after.endsInWords).el] : []),
      endsPx = out ? FLOAT_GAP + out.wide : 0;
    // Reserve the same label space as before the first mark replaced Close with Send.
    const closePx = keepRow ? this.wayOut(t, doc, true)?.wide : 0;
    const compact = both.wide - rule + (closePx ? closePx + FLOAT_GAP : endsPx) + commentWide() - ROW > room;
    const closing = () => {
      if (!out) return alone(compact);
      if (both.wide - rule + endsPx > room) return v_flex().child(out.el.ml_auto()).child(alone(true));
      return floatRow()
        .w_full()
        .justify_between()
        .child(compact ? el : tools(named()))
        .child(out.el);
    };
    if (!told) {
      if (!answers) return bar([closing()]);
      const below = answers.led || short ? [] : [floatRule(t, true), alone(compact)];
      return bar([...answers.rows, ...below]);
    }
    // All of it on one row where that fits, the words for the changes giving way first. Without room for their arrows the changes get their own
    // row, but in a short pane, which has one.
    const one = answers?.one && !answers.steps,
      ends = one ? rule + answers.wide : endsPx,
      beside = steps(room - both.wide - ends),
      whole = one || short || beside.steps;
    if ((one || !answers) && whole && both.wide + beside.wide + ends <= room)
      return bar([
        ...(answers ? answers.rows.slice(0, -1) : []),
        floatRow()
          .w_full()
          .child(el)
          .child(beside.rule)
          .child(answers ? beside.el : beside.el.flex_1())
          .children(answers ? [floatRule(t), answers.rows.at(-1).flex_1()] : ending(beside)),
      ]);
    // Else the changes are over your answers, or with none over the buttons and Close. A short pane has no second row for those, and only Close where it fits.
    const over = steps(room - both.wide, true),
      led = Boolean(answers) && over.wide + both.wide <= room,
      ended = !answers && short && steps(room - endsPx).wide + endsPx <= room,
      changes = led ? over : steps(room - (ended ? endsPx : 0), !ended);
    return bar([
      led
        ? floatRow().w_full().child(el).child(changes.rule).child(changes.el.flex_1())
        : floatRow()
            .w_full()
            .child(changes.el.flex_1())
            .children(ended ? ending(changes) : []),
      ...(answers ? [floatRule(t, true), ...answers.rows] : []),
      ...(led || short ? [] : [floatRule(t, true), answers ? alone() : closing()]),
    ]);
  }

  // ---- a picture by itself, a question's from the Inbox or one an agent saved (shared/ask-picture.js): only the picture view, with no page under it

  pairPictures(doc, group) {
    return group.all.map((i) => {
      const { src, alt, side: name } = doc.blocks[i];
      return { ...this.asWhole(this.heldImage(doc, i)), index: i, src, name, alt, file: resolvePath(src, doc.path) };
    });
  }
  openPair(doc, group, index, { pin = null, scale = null, isStep = false } = {}) {
    const pair = {
      pictures: this.pairPictures(doc, group),
      share: this.pairs.share(group),
      tool: this.marking.on && this.marking.shape,
      scale,
      isStep,
      from: this.pairs.takePressed(),
      within: this.pane && shownIn(this.pane),
    };
    // The large one is another page, with a player of its own. It goes on from here, and this one stops.
    const its = this.playedIn({ clip: null, path: null, pair: { shown: pair.pictures } });
    pair.place = its && this.clips.placeIn(its.tracks);
    this.clips.leave();
    this.closeImage();
    this.pictures.over = this.pressed = null;
    // The other window has no walk. Even off the walk, only questions here now may go.
    const just = this.mayGoAlong(doc) ?? questionsIn(doc).map(({ key }) => key);
    this.pairPage.undoKey = this.comments.undoKey;
    showPair({ ...pair, just }, doc, index, pin, this.pairPage);
  }

  // One that's in no doc. Its file can be gone, and then there's the smaller one its card had.
  async openAlone(cx) {
    const { pair } = this.onlyPicture;
    if (pair) {
      this.openImage(pair.pictures[1]);
      const view = this.zoomed;
      view.compare(pair.pictures, pair.share);
      this.growsFrom(view, pair);
      cx.notify();
      const originals = await Promise.all(
        pair.pictures.map(async (one) => {
          const full = one.file && (await copyImage(one.file, null, (ms) => cx.sleep(ms)).catch(() => null));
          // The page's own copy stays under it, or it would be blank on its way while Herdr opens the whole one.
          const under = { path: one.path, light: one.light };
          return full?.size && full.path ? { ...one, ...full, light: full.light, under } : null;
        }),
      );
      if (
        view === this.zoomed &&
        originals.every(Boolean) &&
        fitsOver({ sides: true, all: [0, 1] }, (i) => originals[i])
      ) {
        view.compare(originals, view.pair.share);
        view.plays = true; // Only its first frames were there to press.
        this.readyClip(view, cx);
        cx.notify();
      }
      return;
    }
    const { file, drawn, alt } = this.onlyPicture,
      found = file && (await copyImage(file, null, (ms) => cx.sleep(ms)).catch(() => null));
    this.openImage({ ...(found ?? drawn), alt });
    this.zoomed.plays = true; // It was pressed on its play sign.
    this.readyClip(this.zoomed, cx);
    this.zoomed.file = found ? file : `${appHome().replace(/\\/g, "/")}/${drawn.path}`;
    cx.notify();
  }
  // A still of the window, whose doc is only read as it is now. Where that never comes, the list is read as for any picture (`loadAgain`).
  async openStill(cx) {
    const doc = await readFresh(this.onlyPicture.doc.key, () => cx.sleep(1)).catch(() => null);
    if (!doc || this.docs) return;
    // What took it made this copy too, as large as the file, so there's nothing to wait for.
    const { src, copy, size } = this.onlyPicture.still;
    this.images.set(`${doc.key}|${src}`, { hash: doc.hash, path: copy, size, reading: false });
    this.wholes.set(copy, {});
    this.docs = [doc];
    this.readList = true;
    this.aloneTick(cx);
  }
  // Herdr ends this copy without a word, so what plays in it is ended first, or it's still being made for nobody.
  shutAlone() {
    this.clips.leave();
    shutPicture();
  }
  // A still opens to be commented on, so it goes once the Send pressed in it is there and has said so. Whatever you went on to do in it
  // meanwhile keeps it: an older one, another comment, a mark with no word yet, one you're drawing. So no word ever goes with it.
  sentStill(to) {
    if (this.onlyPicture?.still && to.address && this.isNewStill()) this.sentAt = Date.now();
  }
  isNewStill() {
    const { doc, index } = this.zoomed?.set ?? {};
    return doc?.blocks[index]?.src === this.onlyPicture.still.src;
  }
  closesSent(doc, menu) {
    if (!this.sentAt || this.answers.busy || Date.now() - this.sentAt < SENT_SEEN) return false;
    this.sentAt = 0;
    const { drag, wet } = this.zoomed;
    if (!this.isNewStill() || drag || wet || menu || this.pinCards.held !== null || this.comments.box) return false;
    if (this.comments.waiting(doc).length || openOn(doc).length || this.answers.failedOn(doc)) return false;
    this.shutAlone();
    return true;
  }
  // Where you are in a still, said at each tick, so an update that loads this again goes on in the same place.
  sayStand() {
    const { set } = this.zoomed,
      { src } = set.doc.blocks[set.index] ?? {},
      { box } = this.comments,
      open = this.writesOn(this.zoomed) ? { id: box.id, spot: box.on.spot, wasSent: this.isSent(box.id) } : null;
    if (src) keepStand({ src, shape: this.marking.on ? this.marking.shape : null, open });
  }
  isSent(id) {
    return this.comments.asShown(this.doc()).some((c) => c.id === id && c.sent);
  }
  standAgain({ src, shape, open }, doc, cx) {
    const at = this.commentedAt(this.zoomed),
      { comments } = this,
      typed = this.wasTyping,
      its = typed?.was.comment;
    if (shape) this.holdTool(shape, cx);
    if (!open || !at || doc.blocks[at.index].src !== src) return; // Its picture can have gone.
    const { id, spot, wasSent } = open,
      { list, drafts } = commentsOn(doc);
    if (this.isSent(id) && !wasSent) return; // It went as this loaded, and words typed now aren't a change to it.
    if (its?.id === id) {
      this.writeOver(this.zoomed, at, () => comments.typeOn(doc, typed));
      if (typed.to?.input || comments.box?.id === id) return;
    } // Another window can have added it since, and then it opens with what that says.
    if ([...list, ...drafts].some((c) => c.id === id)) this.openPin(id);
    // With no word in it yet it's kept nowhere else.
    else
      this.writeOver(this.zoomed, at, () => (spot ? comments.pin(doc, at.index, spot) : comments.open(doc, at.index)));
  }
  // What was typed on a picture as this was loaded again goes on in its box. That one is drawn only with the picture, which a question's has to be read
  // for, and a box that isn't drawn gets no letters. A still has its picture from the start, and its box is back by now (`standAgain`) or doesn't come.
  typeOnPicture(cx) {
    const typed = this.wasTyping,
      view = this.zoomed,
      doc = this.doc(),
      { still } = this.onlyPicture;
    if (!typed || typed.to || !view?.set || !doc || !(still || view.size || keeps.overdue(typed))) return;
    const at = !still && typed.was.comment && keyNow(typed.was.page) === doc.key && this.commentedAt(view);
    if (at && view.size) this.writeOver(view, at, () => this.comments.typeOn(doc, typed));
    // Its box didn't open, so what's typed waits as a draft, and Escape closes this again.
    if (!typed.to) {
      const typing = keeps.has(typed);
      keeps.give(typed);
      if (typing) this.handle.focus();
    }
    cx.notify();
  }
  aloneTick(cx) {
    if (!isUp(props()?.overlay)) {
      closeOverlay(props()?.overlay);
      return;
    } // This mod was started over with it up.
    if (!this.onlyPicture.doc) {
      for (const menu of [...this.menus(), this.activity.calendar.dates, this.activity.calendar.recap, this.home.dates])
        menu?.closeIfLeft(cx);
      if (strayed()) this.shutAlone();
      return;
    }
    this.loadAgain(cx);
    this.answers?.renew();
    if (strayed()) {
      if (this.writesOn(this.zoomed)) this.comments.shut();
      this.shutAlone();
      return;
    }
    const doc = this.doc(),
      menu = this.menus().find((one) => one.open);
    menu?.closeIfLeft(cx);
    if (!doc) return;
    if (!this.zoomed) {
      const typed = this.wasTyping;
      // Its box gets letters only once it's drawn, which takes a size. Until then the stand-in has them.
      if (typed && !this.width && !keeps.overdue(typed)) return;
      if (typed && !keeps.mine(typed) && !keeps.claim(typed)) this.wasTyping = null;
      const { pair, pin, still } = this.onlyPicture,
        left = still && standNow(), // It was loaded again, with an update.
        placeIn = (src) => doc.blocks.findIndex((block) => block.src === src),
        its = !pair && typed?.was.comment && placeOf(doc, typed.was.comment.on).index, // You can have gone to the next picture.
        index = !still
          ? doc.blocks[its]?.kind === "image"
            ? its
            : this.onlyPicture.index
          : left && placeIn(left.src) >= 0
            ? placeIn(left.src)
            : placeIn(still.src);
      if (doc.blocks[index]?.kind !== "image") {
        this.shutAlone();
        return;
      }
      this.openImage({ path: null, size: null, alt: doc.blocks[index].alt }, null, { doc, blocks: doc.blocks, index });
      this.zoomed.plays = !pair; // A question's video was pressed to see it play.
      if (pair) {
        const view = this.zoomed;
        this.readImage(view, cx);
        this.growsFrom(view, pair);
        if (pair.scale && view.size) {
          view.room = { width: this.width, height: this.height };
          view.jump(scaledTo(view.fit(), pair.scale, view.middle(), view.size, view.room));
        }
        const its = this.playedIn(view);
        if (its && pair.place) this.clips.goTo(its.file, pair.place.second, pair.place.plays);
        if (pin) this.openPin(pin);
        else if (pair.tool) this.pickTool(pair.tool, cx);
      }
      if (still) {
        if (left) this.standAgain(left, doc, cx);
        else this.pickTool("box", cx);
      }
      this.typeOnPicture(cx);
      if (still) {
        const words = takeWords();
        if (words && this.writesOn(this.zoomed) && !this.comments.input.value()) {
          this.comments.typed(words);
          setWords(this.comments.input, words);
        }
      }
      cx.notify();
    }
    this.typeOnPicture(cx);
    if (this.pinCards.tick(doc, cx)) cx.notify();
    if (this.tickComments(doc)) cx.notify();
    if (this.onlyPicture.still) {
      this.sayStand();
      this.seeStillReplies(this.zoomed, menu);
    }
    sayUnsent(
      this.comments.waiting(doc).some(({ on, text }) => on.kind === "image" && text.trim()) ||
        (this.writesOn(this.zoomed) && this.comments.input.value().trim() !== "") ||
        Boolean(this.answers.busy),
    ); // Closing it would end a send that's still out.
    if (this.closes && !this.answers.busy) {
      const shut = this.closes;
      this.closes = null;
      if (!this.answers.failedOn(doc)) {
        shut();
        return;
      }
    }
    if (this.closesSent(doc, menu)) return;
    if (takesKeys()) {
      if (this.writesOn(this.zoomed)) this.comments.input.focus();
      else this.handle.focus();
    }
    this.freeKeys();
  }
  alonePicture(t, cx) {
    this.shownThreads = null;
    // Herdr sizes the window to its content. Keep the keyboard but leave no area to catch a click.
    if (this.escapeClose && !this.answers.busy && !this.zoomed?.trip)
      return div()
        .id("docs-picture")
        .w(0)
        .h(0)
        .track_focus(this.handle)
        .on_mouse_down_out((_e, cx) => this.finishEscape(cx, () => shutPicture(false)))
        .map(panelKeys(t, (e, cx) => this.pictureKey(e, cx)))
        .on_key_up((e, cx) => this.keyUp(e, cx));
    const view = this.zoomed,
      room = { width: this.width, height: this.height },
      menu = this.menus().find((one) => one.open),
      zoom = settings().zoom ?? 1,
      { card = 0 } = this.onlyPicture;
    // On a comparison, only a press or the doc watcher starts a file read. A draw can pick up its result.
    if (
      view?.set &&
      (!this.onlyPicture.pair || (view.imageTurn !== this.images.turn && this.doc()?.hash === view.set.doc.hash))
    )
      this.readImage(view, cx);
    if (this.wasTyping && !this.wasTyping.to && view?.size) cx.timer.after(0, (cx) => this.typeOnPicture(cx));
    view?.wear(t);
    if (this.width > 0) this.takeOff(view, cx);
    if (view) view.uncaptioned = Boolean(this.onlyPicture.still); // What a still's says is for the session. You were just there.
    // All of the page is its ground, and the folded sidebar's card stands on that. It has no line of its own, which would show the page behind its corners.
    return div()
      .w(this.onlyPicture.width)
      .h(this.onlyPicture.height)
      .relative()
      .rounded(ROUND)
      .when(!this.onlyPicture.pair, (el) => el.bg(this.onlyPicture.still ? t.background : pictureShade(t))) // The window behind a still is the same picture, and would show double.
      .children(
        this.onlyPicture.pair
          ? [
              div()
                .id("docs-picture-shade")
                .absolute()
                .inset_0()
                .rounded(ROUND)
                .bg(pictureShade(t))
                .opacity(view && view.phase !== "placed" && view.phase !== "back" ? 1 : 0)
                .transition("opacity", pace(view?.phase ?? "placed")),
            ]
          : [],
      )
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        if (view?.phase === "back") this.turnsBack(e, cx);
      })
      .child(
        v_flex()
          .id("docs-picture")
          .map(tipRoom(t, "docs-picture", 8))
          .absolute()
          .left(card)
          .right(0)
          .top(0)
          .bottom(0)
          .overflow_hidden()
          .track_focus(this.handle)
          .on_action(UNINK, (_e, cx) => this.unInk(cx))
          .on_action(STEPS.left, (_e, cx) => this.arrowOver("left", cx))
          .on_action(STEPS.right, (_e, cx) => this.arrowOver("right", cx))
          .map(panelKeys(t, (e, cx) => this.pictureKey(e, cx)))
          .on_key_up((e, cx) => this.keyUp(e, cx))
          // A press that got as far as Herdr would drag all of it.
          .on_mouse_down("left", (e, cx) => {
            this.pane = e.bounds ?? null;
            if (view?.phase !== "back") cx.stop_propagation();
          })
          .on_mouse_down("right", (e, cx) => {
            this.pane = e.bounds ?? this.pane;
            cx.stop_propagation();
          })
          .on_size_change((size, cx) => {
            this.width = size.width / zoom;
            this.height = size.height / zoom;
            cx.notify();
          })
          .children(
            this.wasTyping
              ? [
                  keeps.stand(this.wasTyping, cx, () => {
                    this.wasTyping = null;
                  }),
                ]
              : [],
          )
          .when(Boolean(view) && this.width > 0, (e) =>
            e.child(view.draw(t, room, ICON, (cx) => this.closeImage(cx), this.enlarged(t, view))),
          )
          .when(Boolean(this.said.now) && this.width > 0, (e) => e.child(this.said.draw(t, room)))
          .when(Boolean(menu && this.pane), (e) => {
            const shut = (cx) => menu.setOpen(false, cx);
            return e
              .child(
                this.layer(`${menu.id}-back`, shut).on_mouse_down("right", (_e, cx) => {
                  cx.stop_propagation();
                  shut(cx);
                }),
              )
              .child(menu.place(t, this.pane, room, zoom));
          }),
      );
  }

  pressOn(bounds) {
    this.pressed = bounds;
  }
  // With `cx`, from a click, it flies out of its place in the doc. A command just shows it.
  // `set` is { doc, blocks, index }: the page the picture is from and its place there.
  openImage(found, cx = null, set = null) {
    if (cx && set && !this.onlyPicture && set.blocks[set.index]?.side) {
      const group = groupAt(set.doc, set.index);
      if (group && this.isPair(set.doc, group)) return this.openPair(set.doc, group, set.index);
    }
    const flies = Boolean(cx && found.size);
    if (!this.zoomed) this.putAway();
    this.closeImage();
    this.pictures.over = null; // Herdr doesn't say the pointer left it.
    this.comments.over = this.copies.over = null;
    this.motion.away();
    this.motion.tips?.away();
    this.home.views.putOut(true);
    this.home.cards.reset();
    this.cards.reset();
    this.pinCards.leave();
    if (this.here() === null) {
      this.over = null;
      this.resting.here.clear();
      this.rowViews.putOut(true);
    } else if (this.here() === ACTIVITY) {
      this.activity.hovering = null;
      this.activity.pointed = false;
      this.activity.views.putOut(true);
    } else if (this.here() === ANALYTICS) {
      this.analytics.cards.reset();
      this.analytics.pointed.at = this.analytics.pointed.over = this.analytics.near = null;
      this.analytics.views.putOut(true);
    }
    this.zoomed = new ImageView(
      {
        ...found,
        from: flies ? this.placeOf(this.pressed) : null,
        phase: flies ? "placed" : "open",
      },
      () => this.handle.focus(),
    );
    this.zoomed.opened = `${this.width}x${this.height} ${this.doc()?.hash}`;
    if (set) {
      const { doc, index } = set,
        room = groupAt(doc, index) && this.pictureBox(doc, index, this.across(doc));
      this.zoomed.set = { ...set, first: { index, room, id: this.zoomed.id, from: this.zoomed.from } };
    }
    this.pressed = null;
    // A picture that loads again while you type on it leaves the keyboard with what takes the letters meanwhile.
    if (!this.onlyPicture || !this.wasTyping || !keeps.has(this.wasTyping)) this.handle.focus();
  }
  // The page's pictures and which one is enlarged, as { at, all }.
  among({ doc, blocks, index }) {
    // Keep the list through every move of the pointer. A size arriving can split a stop in two.
    if (this.stops?.blocks !== blocks || this.stops.turn !== this.images.turn) {
      const all = [],
        positions = new Map();
      for (const i of picturesOf(blocks)) {
        const block = blocks[i];
        const still = this.onlyPicture?.still;
        if (still?.history && block.src !== still.src && !still.history.includes(block.src)) {
          const heading = this.sectionOf(doc, i);
          if (!heading || !still.history.includes(heading) || !this.wordsOnStill(doc, i).length) continue;
        }
        const group = block.side && doc.blocks === blocks && groupAt(doc, i);
        if (!group || i === group.first || !this.isPair(doc, group)) all.push({ index: i, block });
        positions.set(i, all.length - 1);
      }
      this.stops = { blocks, turn: this.images.turn, all, positions };
    }
    return { all: this.stops.all, at: this.stops.positions.get(index) ?? -1 };
  }
  // A picture's box in a doc or a report, with its copy button and right-click menu.
  framed(t, el, { id, path, src, wide, high, opens, clip }, doc) {
    if (this.zoomed) return el; // No copy button or hover redraw on the page behind it.
    if (clip) {
      if (this.leaving?.clip) return el; // On its way back it still plays over the page.
      const set = { doc, blocks: doc.blocks, index: doc.blocks.findIndex((_, i) => `${doc.key}|${i + 1}` === id) },
        known = this.images.get(`${doc.key}|${src}`);
      const opens = (cx) => {
        this.openImage({ ...known, path, clip, alt: doc.blocks[set.index].alt, id }, cx, set);
        cx.notify();
      };
      return this.pictures.frame(
        t,
        this.clips.frame(t, el, { id, path, wide, high, clip }),
        { id, path: "", file: clip.file },
        {
          wide,
          high,
          opens: set.index >= 0 && known?.size && opens,
          from: (at) => this.pressOn(aroundButton(t, at, wide, high)),
        },
      );
    }
    const marking = Boolean(this.pageTool(doc)),
      file = resolvePath(src, doc.path);
    // With a marking tool on, a drag draws on its first picture.
    if (isTurn(src) && path && high && !marking)
      el = this.models.frame(t, el, { id, path, wide, high, file, room: () => this.pictureRoom(doc) });
    return this.pictures.frame(t, el, { id, path, file }, { wide, high, opens, marking });
  }
  // The same for the enlarged one, whose button is in its bar.
  enlargedOf(view, x = undefined) {
    const { set, path, file, clip, src = set?.blocks[set.index]?.src } = view;
    if (clip && !view.pair) return { id: `zoomed-${path}`, path: "", file: clip.file }; // There's no picture of it to copy.
    if (view.pair) {
      const one = view.pair.shown[view.sideAt(x)];
      return { ...one, id: `zoomed-${one.path}` };
    }
    return path && file
      ? { id: `zoomed-${path}`, path, file }
      : path && src
        ? { id: `zoomed-${path}`, path, file: resolvePath(src, set.doc.path) }
        : null;
  }
  // What plays in an enlarged one, as { file, tracks }: a video, or a pair with one in it. Null for a picture.
  playedIn({ clip, path, pair }) {
    const sides = pair ? pair.shown : [{ path, clip }],
      isPlayed = sides.some(({ clip }) => clip);
    // Named by both sides of a pair, or one video by itself would be taken for the pair it's in too. And by the files themselves: which copy of a
    // picture shows changes with the theme, and as the whole one comes.
    return isPlayed
      ? {
          file: sides.map(({ path, clip, file }) => clip?.file ?? file ?? path).join("|"),
          tracks: sides.map(({ path, clip }) => ({ path, clip })),
        }
      : null;
  }
  // Which second of a video a mark is on, or null on a picture, which has none, also beside a video.
  secondOf(view, { index, spot }) {
    const { clip } = view.pair?.shown.find((one) => one.index === index) ?? view;
    return clip ? (spot.second ?? 0) : null;
  }
  readyClip(view, cx) {
    const its = this.playedIn(view);
    if (!its || its.tracks.some(({ path }) => !path)) return; // How long one is can be known before its first frame is here.
    this.clips.ready(its.file, its.tracks, cx, { plays: view.plays, written: Boolean(this.writesOn(view)) });
    view.plays = false;
  }
  playerOf(view, over) {
    const its = view.size && this.playedIn(view);
    if (!its) return null;
    const { clips } = this,
      marks = (over?.all ?? []).flatMap(({ id, spot, sent, words }) =>
        spot.second && words.trim() ? [{ id, second: spot.second, sent }] : [],
      );
    return {
      toggle: () => clips.toggle(),
      press: () => clips.pointed(),
      parts: (room) => clips.parts(its.file, { room, marks, openMark: this.openMark }),
    };
  }
  enlarged(t, view) {
    const picture = this.enlargedOf(view),
      at = this.commentedAt(view),
      over = at && this.pinsOver(t, view, at);
    return {
      shaded: Boolean(this.onlyPicture),
      player: this.playerOf(view, over),
      ...over,
      back: (cx) => this.backOut(cx),
      comment: this.commentButtons(t, view),
      box: this.writesOn(view) ? this.boxOver(t) : null,
      ...(picture && {
        copy: this.pictures.button(t, picture, 7, picture.name),
        ask: view.phase === "back" ? null : (e, cx) => this.pictures.ask(this.enlargedOf(view, view.at(e)?.x), e, cx),
      }),
    };
  }

  // Where a comment on an enlarged picture goes, as { doc, index }. It's null for one that takes none: from a link or a
  // report, in a file that's only here to be read, or in a question's choices, which have a note of their own.
  commentedAt(view, side = undefined) {
    const { set, pair } = view;
    const doc = this.doc(),
      index = pair ? pair.shown[side ?? view.sideAt()].index : set?.index;
    return doc &&
      !doc.visits &&
      set?.doc.key === doc.key &&
      set.doc.hash === doc.hash &&
      doc.blocks[index]?.kind === "image" &&
      !this.answers.at(doc, index)
      ? { doc, index }
      : null;
  }
  // Whether the open box is over the picture, as `view.writes` says. One opened in the page stays there, under it.
  // With the doc's file gone there's nothing to write on, and the words wait.
  writesOn(view) {
    const { box } = this.comments;
    return Boolean(view?.writes) && view.writes === box?.opened && this.doc()?.key === box.key;
  }
  // Whether the box over it is for the whole image and not a pin's.
  writesOnAll(view) {
    return this.writesOn(view) && !this.comments.box.on.spot;
  }
  // One of the two in the enlarged picture's bar that turn something on. `label` is beside the icon where the bar has room for it. On, both keep
  // their color under the pointer too, or it would look off right after the press.
  toolButton(t, id, icon, label, { on, tint, tip, wide, press, corner = 7 }) {
    const ink = inkOn(t, tint, t.selected, t.popover);
    return toggleButton(
      id,
      on && typeof icon === "string" ? svg(icon).size(ICON_PX).text_color(ink) : icon,
      on,
      tip,
      t,
      (cx) => {
        cx.stop_propagation();
        press(cx);
        cx.notify();
      },
      false,
      corner,
    ).when(Boolean(wide), (e) =>
      e
        .w(wide)
        .gap(distance.icon)
        .map(textStyle.button)
        .accessibility_label(on ? tip.title : label)
        .child(
          div()
            .when(on, (words) => words.text_color(ink))
            .child(label),
        ),
    );
  }
  // What wet ink is drawn by, and its undo, from the first time the marker is picked.
  penOut(cx) {
    cx.bind_keys(["ctrl-z", "cmd-z"].map((keystroke) => ({ keystroke, action: UNINK, context: `${INKED} > Input` })));
    return cx.new(Pen, { of: () => this.markedOn?.wet ?? null });
  }
  // The two in the bar, each on with one press and off with the next, and never both: Comment, for words on all of the picture or on the spot or box
  // you mark first, and Draw, whose red ink has its words after it. Comment's icon is filled once all of the picture has one, and bright until
  // that was sent. Gives { label, draw(wide) } of each, for the bar to say whether its label fits.
  commentButtons(t, view) {
    const at = this.commentedAt(view);
    if (!at) return null;
    // Not one that's being written for the first time, or the icon would fill as you type.
    const last =
        this.writesOnAll(view) && this.comments.isLoose(at.doc) ? null : this.comments.lastOn(at.doc, at.index),
      { on, shape } = this.marking,
      comments = on && shape === "box",
      draws = on && shape === "ink",
      what = isVideo(at.doc.blocks[at.index].src) ? "video" : "image",
      // With its name on the button, a tooltip has only what that doesn't say.
      named = (title, wide, says, lesson) => (wide ? { title: says, lesson } : { title, under: says, lesson }),
      inked = (icon) =>
        comments || (last && !last.sent)
          ? svg(icon)
              .size(ICON_PX)
              .text_color(comments ? inkOn(t, t.focus, t.selected, t.popover) : t.foreground)
          : icon;
    return [
      {
        label: "Comment",
        draw: (wide) =>
          this.toolButton(
            t,
            "zoomed-comment",
            swap(t, `zoomed-bubble-${at.index}`, last, inked(AREA), inked(AREA_FILLED)),
            "Comment",
            {
              on: comments,
              tint: t.focus,
              wide,
              tip: comments
                ? { title: "Stop commenting", keys: ["Esc"] }
                : named(
                    "Comment",
                    wide,
                    last && `Opens yours on the whole ${what}${last.sent ? "" : ", not sent yet"}`,
                    {
                      name: "picture-comment",
                      under: [
                        "Type, click a spot, or drag a box",
                        `Words alone are about the whole ${what}. Hold the middle mouse button to move it.`,
                      ],
                      picture: DRAGGED,
                    },
                  ),
              press: (cx) => this.pickTool("box", cx),
            },
          ),
      },
      ...(asksHere(at.doc, at.index)
        ? []
        : quickMarks(t, this.comments, at.doc, "zoomed", {
            index: at.index,
            corner: 7,
            current: () => this.zoomed === view && this.commentedAt(view)?.index === at.index,
            edit: (id) => {
              this.marking.on = false;
              this.writeOver(view, at, () => this.comments.edit(at.doc, id));
            },
          }).map((button) => ({ label: null, draw: () => button }))),
      {
        label: "Draw",
        draw: (wide) =>
          this.toolButton(t, "zoomed-draw", `${ICON}/pencil.svg`, "Draw", {
            on: draws,
            tint: RED,
            wide,
            tip: draws
              ? { title: "Stop drawing", keys: ["Esc"] }
              : named("Draw", wide, null, {
                  name: "picture-draw",
                  under: [
                    "Draw in red, then say what it means",
                    `${window()?.platform === "macos" ? "Cmd" : "Ctrl"}+Z undoes a stroke`,
                  ],
                }),
            press: (cx) => this.pickTool("ink", cx),
          }),
      },
    ];
  }
  // A press on one of them. It ends the other, whose words wait as a draft. `goesOn` is the comment to open, in place of one on all of it.
  pickTool(shape, cx) {
    const view = this.zoomed,
      at = view && this.commentedAt(view);
    if (!at) return; // It can be pressed as it fades out.
    const { on, shape: was } = this.marking;
    if (on && was === shape) {
      this.stopMarking();
      return;
    }
    if (this.writesOn(view)) this.shutBox();
    this.holdTool(shape, cx);
    if (shape !== "ink") this.writeAll(view, at, cx);
  }
  holdTool(shape, cx) {
    this.marking = { on: true, shape };
    if (this.zoomed) this.clips.hold(true);
    if (shape === "ink") this.pen ??= this.penOut(cx);
  }
  // It stays on after a comment and on the next picture, until its button, Escape, or the picture closing ends it. The words in an open box wait as a draft.
  stopMarking() {
    this.marking.on = false;
    if (this.writesOn(this.zoomed)) this.shutBox();
  }
  // The pins and areas on the enlarged picture, what puts one there, moves it or opens it, and what sends them.
  pinsOver(t, view, { doc, index }) {
    const { comments } = this,
      open = this.writesOn(view) ? comments.box.id : null,
      gone =
        view.undoes && !comments.all(doc).some((c) => c.id === view.undoes) && comments.undoRow(view.undoes)?.comment,
      failed = this.answers.failedOn(doc),
      news = comments.unread(doc),
      all = view.size
        ? (view.pair?.shown ?? [{ index }]).flatMap(({ index }, side) =>
            comments.pinsOn(doc, index).map(({ id, on, text, sent }) => ({
              id,
              index,
              side,
              spot: on.spot,
              open: id === open,
              sent: Boolean(sent),
              words: text,
              fresh: id === view.fresh,
              lit: comments.isLit(id),
              number: comments.numbers(doc, index).get(id) ?? null,
              news: news.has(id),
              points: (on, cx) => comments.pointsAt(on, id, cx),
            })),
          )
        : [],
      // One on a video is on one frame of it, so it's there while that shows.
      pins = all.filter((pin) => {
        const second = this.secondOf(view, pin);
        return pin.open || second === null || this.clips.shows(second);
      }),
      lineAt = this.onlyPicture?.still && !gone && !failed && pins.length === 1 ? pins[0].spot : null,
      carded = !lineAt;
    return {
      all,
      pins,
      marks: {
        shape: this.marking.on ? this.marking.shape : null,
        pen: this.pen ?? null,
        ...this.handMarks,
        reshape: (id, area, went = null, was = null) => {
          const pin = pins.find((c) => c.id === id);
          if (!pin) return;
          // Moved or made larger it's still on the frame it was put on, whatever shows by now.
          const to = this.seenOn(view, { doc, index: pin.index }, { area }, pin.spot);
          // It goes from where it was taken: Herdr can stop a release halfway, and the next one does it again.
          if (went && String(was.of) === String(to.of)) {
            const [width, height] = to.of,
              box = view.boxOf?.(view.pair ? view.sideOf(was, pin.index) : null) ?? view.size;
            to.area = areaMoved(was.area, (went[0] * width) / box.width, (went[1] * height) / box.height, {
              width,
              height,
            });
          }
          comments.reshape(doc, id, { ...spotTo(pin.spot, to.area), ...to });
        },
      },
      openPin: (id, cx) => {
        if (id === open) this.shutBox();
        else if (carded && pins.some((one) => one.id === id && isTalk(one))) this.pinCards.press(`pin-${id}`, id, cx);
        else this.openPin(id);
      },
      // The pin with its conversation on it, which a still has in view already where it's about one spot.
      cardOn: (one, face, where) =>
        carded && !one.open
          ? this.pinCards.on(t, `pin-${one.id}`, doc, one.id, face, {
              ...where,
              edits: (cx) => {
                this.openPin(one.id);
                cx.notify();
              },
            })
          : face,
      send: this.answers.sendOver(
        t,
        doc,
        Boolean(open),
        () => this.mayGoAlong(doc),
        (to) => this.sentStill(to),
      ),
      sendWide: sendsTo(doc).address ? SEND_OVER : COPY_OVER,
      lineAt,
      line: gone
        ? comments.gone(t, doc, gone, true)
        : failed
          ? div()
              .id("zoomed-failed")
              .px(distance.box)
              .py(distance.next)
              .text_size(TEXT_PX)
              .text_color(t.foreground)
              .child(withSign(t, div().child(failed)))
          : this.stillComments(t, view, doc, index),
    };
  }
  // Each capture has its own section. Two taken a second apart can share a
  // heading, so use the comment's actual place for words beside the picture.
  wordsOnStill(doc, index) {
    const { blocks } = doc,
      src = blocks[index].src;
    let start = index,
      end = index + 1;
    while (start > 0 && blocks[start].kind !== "h2") start--;
    while (end < blocks.length && blocks[end].kind !== "h2") end++;
    return this.comments.all(doc).filter(({ on, text }) => {
      if (!text.trim()) return false;
      if (on.spot?.src) return on.spot.src === src;
      const at = placeOf(doc, on).index;
      if (on.kind === "image") return at === index && on.text.includes(`(${src})`);
      return blocks[start].kind === "h2" && at >= start && at < end;
    });
  }
  // Like seeReplies, count the end of a thread only after two looks in view.
  // A new answer between looks needs two looks of its own.
  seeStillReplies(view, menu) {
    const shown = this.shownThreads,
      up = new Map(),
      seen = [];
    if (shown?.view === view && view && !menu && window()?.active !== false && window()?.visible !== false) {
      const y = this.stillScroll.offset().y,
        bottom = y + this.stillScroll.viewport_size().height;
      let end = 0;
      for (const { id, replies } of shown.rows) {
        const height = view.threadHeights.get(id);
        if (!height) break;
        end += height;
        if (end > bottom) break;
        if (end <= y || replies.length <= answersOn(id).seen) continue;
        up.set(id, replies.length);
        if (view.sawThreads?.get(id) === replies.length) seen.push({ had: { [id]: replies.length } });
      }
    }
    if (view) view.sawThreads = up;
    if (seen.length) this.comments.sawReplies(seen);
  }
  // In the still viewer there's no page below the picture to read the thread on.
  // Leave its editor, undo and send errors the space first.
  stillComments(t, view, doc, index) {
    if (!this.onlyPicture?.still || this.writesOn(view)) return null;
    const here = this.wordsOnStill(doc, index);
    if (!here.length) return null;
    const rows = here.map(({ id, text }) => ({ id, text, replies: this.comments.repliesTo(id) }));
    this.shownThreads = { view, rows };
    view.threadHeights ??= new Map();
    return v_flex()
      .id(`still-comments-${index}`)
      .max_h(this.height / 3)
      .overflow_y_scroll()
      .track_scroll(this.stillScroll)
      .on_scroll_wheel((_e, cx) => cx.stop_propagation())
      .text_size(TEXT_PX)
      .text_color(t.foreground)
      .children(
        rows.map(({ id, text, replies }) =>
          v_flex()
            .id(`still-thread-${id}`)
            .on_size_change(({ height }) => view.threadHeights.set(id, height / (settings().zoom ?? 1)))
            .flex_none()
            .px(distance.box)
            .py(distance.next)
            .gap(distance.ends)
            .child(div().child(text))
            .children(
              replies.map(({ by, text }) =>
                v_flex()
                  .gap(distance.set)
                  .child(div().text_color(t.muted).child(signedBy(by)))
                  .child(div().child(text)),
              ),
            ),
        ),
      );
  }
  // The picture a spot is on, as it's on screen.
  seenOn(view, { doc, index }, spot, was = null) {
    // Both pictures move in their frame's pixels. A saved mark belongs to its own original.
    const side = view.pair?.shown.findIndex((one) => one.index === index) ?? -1,
      { size, path, clip } = view.pair?.shown[side] ?? view,
      { x: left, y: top, width, height } = view.boxOf?.(side) ?? { x: 0, y: 0, ...view.size },
      by = size.width / width,
      down = size.height / height;
    // Ink's area ends where its own picture does, also under a taller one.
    if (by !== 1 || down !== 1 || left || top || height !== view.size.height) {
      if (spot.ink) {
        const ink = spot.ink.map((stroke) => stroke.map((v, i) => (v - [left, top, 0][i % 3]) * by));
        spot = { ...spot, ink, area: inkArea(ink, size) };
      } else if (spot.area) {
        const [x, y, right, bottom] = spot.area;
        spot = {
          ...spot,
          area: areaFrom(
            { x: (x - left) * by, y: (y - top) * down },
            { x: (right - left) * by, y: (bottom - top) * down },
            size,
          ),
        };
      } else {
        const inside = (at, most) => Math.max(0, Math.min(most - 1, Math.floor(at)));
        spot = { x: inside((spot.x - left) * by, size.width), y: inside((spot.y - top) * down, size.height) };
      }
    }
    const { second, copy } = clip ? this.clips.frameOf(clip.file) : {},
      put = {
        ...spot,
        of: [size.width, size.height],
        src: doc.blocks[index].src,
        file: (copy ?? path).split("/").at(-1),
      };
    if (!clip) return put;
    if (!was) return { ...put, second };
    const isThere = this.clips.shows(was.second ?? 0); // Moved on its own frame, it's on the version that shows.
    return { ...put, second: was.second ?? 0, file: isThere ? put.file : (was.file ?? put.file) };
  }
  // `spot` is { x, y }, or { area, shape } (pins.js).
  putSpot(spot, cx = null) {
    const view = this.markedOn,
      at = view && this.commentedAt(view, view.markSide),
      { comments, loved } = this;
    if (at && this.zoomed) this.clips.hold(true);
    if (at)
      this.writeOver(
        view,
        at,
        () => {
          const to = this.seenOn(view, at, spot);
          if (!this.zoomed && this.lovedIn(at.doc)) comments.sets(at.doc, loved, at.index, to);
          else if (!this.takesAlong(view) || !comments.goesTo(at.doc, at.index, to)) comments.pin(at.doc, at.index, to);
          view.fresh = comments.box.id;
        },
        cx,
      );
  }
  // Whether the open box goes along to a spot that's marked now: the one over the enlarged picture, or the one in the doc's bar.
  takesAlong(view) {
    return this.writesOn(view) || (!this.zoomed && this.comments.onAll(this.doc()));
  }
  // The open comment's own ink, while more can be added to it or taken back.
  inkOpen(view = this.markedOn) {
    const { box } = this.comments,
      doc = this.doc();
    // One on its way to the session is as good as sent.
    return this.writesOn(view) && box.on.spot?.ink && !this.comments.asShown(doc).find((c) => c.id === box.id)?.sent
      ? box
      : null;
  }
  // A stroke with the marker. An arrow and its head, or two loops, are one comment: a stroke goes with the open one until you've typed something, and
  // after that only where it's on what's drawn there or right beside it.
  putInk(stroke, area, px, cx = null) {
    const view = this.markedOn,
      at = view && this.commentedAt(view, view.markSide),
      box = at && this.inkOpen(view),
      { spot } = box?.on ?? {};
    if (!at) return;
    const to = this.seenOn(view, at, { shape: "ink", ink: [stroke], area });
    const key = `${to.ink[0]}`;
    if (view.wet) view.wet.kept = key;
    // Herdr can stop a release halfway, and the next one does it again. Then the stroke can be there by now.
    const { comments } = this,
      state = commentsOn(at.doc),
      had = [comments.box, ...state.drafts, ...state.list].find(
        (c) =>
          c && !c.sent && c.on.spot?.ink?.some((one) => `${one}` === key) && placeOf(at.doc, c.on).index === at.index,
      );
    if (had) {
      if (had === comments.box && ![...state.drafts, ...state.list].some((c) => c.id === had.id))
        comments.keepsBox(at.doc);
      this.writeOver(
        view,
        at,
        () => (had.id === comments.box?.id ? comments.goOn() : comments.edit(at.doc, had.id)),
        cx,
      );
      if (comments.strokes?.id !== had.id) comments.strokes = { id: had.id, count: 1 };
      return;
    }
    const joins =
      spot &&
      spot.ink.length < STROKES &&
      placeOf(at.doc, box.on).index === at.index &&
      String(spot.of) === String(to.of) &&
      (to.second === undefined || ((spot.second ?? 0) === to.second && spot.file === to.file)) &&
      (!this.comments.input.value().trim() ||
        isBeside(spot.area, to.area, (px * to.of[0]) / (view.boxOf?.(view.markSide) ?? view.size).width));
    const { strokes } = this.comments;
    if (joins) {
      const ink = [...spot.ink, to.ink[0]];
      this.writeOver(
        view,
        at,
        () => {
          this.comments.reshape(at.doc, box.id, { ink, area: inkArea(ink, { width: to.of[0], height: to.of[1] }) });
          this.comments.goOn();
        },
        cx,
      );
    } else this.putSpot({ shape: "ink", ink: [stroke], area }, cx);
    const { id } = this.comments.box ?? {};
    this.comments.strokes = { id, count: joins && strokes?.id === id ? strokes.count + 1 : 1 };
  }
  // Whether undo is for the last stroke. After a word is typed it's for the words, as anywhere.
  canUnInk() {
    const { strokes } = this.comments;
    return Boolean(strokes?.count) && this.inkOpen()?.id === strokes.id;
  }
  // Takes the last stroke back, and with the only one its comment.
  unInk(cx) {
    const view = this.markedOn,
      { wet } = view ?? {};
    if (wet && !wet.dries) {
      view.letGo(cx);
      return true;
    }
    if (!this.canUnInk()) return false;
    const box = this.inkOpen();
    const ink = box.on.spot.ink.slice(0, -1);
    view.unwet(cx);
    const [width, height] = box.on.spot.of;
    if (ink.length) this.comments.reshape(this.doc(), box.id, { ink, area: inkArea(ink, { width, height }) });
    else {
      this.comments.cancel(this.doc());
      if (!this.zoomed) this.pinCards.leave();
      this.handle.focus();
    }
    this.comments.strokes.count -= 1;
    cx.notify();
    return true;
  }
  openPin(id) {
    const view = this.zoomed,
      at = view && this.commentedAt(view),
      its = at && this.playedIn(view),
      sides = its ? (view.pair?.shown ?? [at]) : [];
    for (const { index } of sides) {
      const pin = this.comments.pinsOn(at.doc, index).find((c) => c.id === id),
        second = pin && this.secondOf(view, { index, spot: pin.on.spot });
      if (Number.isFinite(second)) this.clips.goTo(its.file, second);
    }
    if (at)
      this.writeOver(view, at, () => {
        if (id === this.comments.box?.id) this.comments.goOn();
        else this.comments.edit(at.doc, id);
      });
  }
  // Whether a comment still has its pin in view, on the enlarged picture or the one in the page.
  hasPin(id) {
    const doc = this.doc(),
      index = doc ? this.comments.pinnedTo(doc, id) : null,
      view = this.zoomed;
    if (index === null) return false;
    if (!view) return true; // How far the page is scrolled is the card's own to follow.
    const { spot } = this.comments.all(doc).find((c) => c.id === id).on,
      second = this.secondOf(view, { index, spot });
    return !view.isAway(spot, index) && (second === null || this.clips.shows(second));
  }
  // ---- marking a picture in the page

  // The picture that's being marked: the enlarged one, or the one in the page.
  get markedOn() {
    return this.zoomed ?? this.pageHand;
  }
  // Whether a doc has a picture that can be marked in the page.
  hasPictures(doc) {
    return (
      !doc.visits &&
      doc.blocks.some((block, i) => block.kind === "image" && !isVideo(block.src) && !this.answers.at(doc, i))
    );
  }
  // What a drag on a picture in the page draws, or null for a page where a press opens it large. Comment is on from its press, when its box is for the
  // whole doc, and stays on from the first spot. A reaction is for one spot only.
  pageTool(doc = this.doc()) {
    if (this.zoomed || this.onlyPicture || !doc || doc.visits) return null;
    if (this.pageHand?.drag) return this.pageHand.drag.shape;
    if (this.marking.on) return this.marking.shape;
    return this.comments.onAll(doc) || this.lovedIn(doc) ? "box" : null;
  }
  lovedIn(doc) {
    return (
      this.loved !== null &&
      !this.comments.onAll(doc) && // You're saying something else by now.
      commentsOn(doc).list.some(
        (c) => c.id === this.loved && !c.sent && c.on.kind === "doc" && !this.comments.since?.(doc, c),
      )
    );
  }
  drawButton(t, corner) {
    const on = this.pageTool() === "ink";
    return this.toolButton(t, "page-draw", `${ICON}/pencil.svg`, "Draw", {
      on,
      tint: RED,
      tip: on
        ? { title: "Stop drawing", keys: ["Esc"] }
        : { title: "Draw on a picture", under: "In red, then say what it means" },
      wide: 0,
      press: (cx) => {
        this.putAway();
        if (!on) this.holdTool("ink", cx);
      },
      corner,
    });
  }
  // The words in an open box wait as a draft.
  putAway() {
    if (this.zoomed) return;
    if (this.pinCards.has(this.comments.box)) this.pinCards.leave();
    if (this.pageHand) this.pageHand.closed = true;
    this.marking.on = false;
    this.pageHand = this.glassAt = this.loved = null;
  }
  takeHand(set, picture) {
    const was = this.pageHand;
    if (was) was.closed = true;
    this.pageHand = new PageHand({ ...set }, picture, { pen: this.pen ?? null, frame: this.frame });
    this.pageHand.writes = this.comments.box?.opened ?? null;
    return this.pageHand;
  }
  // The hand, if it's on this picture, which can be drawn at another size by now.
  handIn(set, { wide, high }, t) {
    const hand = this.pageHand;
    if (!hand || !this.keepsUp(hand) || hand.set.index !== set.index) return null;
    return Object.assign(hand, { wide, high, t });
  }
  // A save can move the picture a hand is on. Says whether it's still there.
  keepsUp({ set }) {
    const now = this.doc();
    if (now?.key !== set.doc.key) return false;
    if (now !== set.doc) {
      const { src } = set.blocks[set.index],
        index = pictureAfter(set.blocks, now.blocks, set.index);
      if (now.blocks[index]?.src !== src) return false;
      Object.assign(set, { doc: now, blocks: now.blocks, index });
    }
    return true;
  }
  onGlass() {
    const at = globalThis.window?.mouse_position?.(),
      box = this.glassAt;
    return Boolean(
      this.pageTool() &&
      at &&
      box &&
      at.x >= box.x &&
      at.x < box.x + box.width &&
      at.y >= box.y &&
      at.y < box.y + box.height,
    );
  }
  pressOnPage(e, set, picture, shape, cx) {
    this.endOnPage(cx); // One whose release never came, as it was outside the window.
    // A reaction is over once it's on its spot.
    if (!this.marking.on && !this.lovedIn(set.doc) && !this.comments.isMark()) this.marking = { on: true, shape };
    const { writes = null } = this.pageHand ?? {},
      hand = this.takeHand(set, picture);
    hand.writes = writes;
    hand.press(e, shape, cx);
    // The second press of a double click comes after the first put a pin there, whose box keeps the keyboard.
    if (!hand.isSecond) this.handle.focus();
  }
  endOnPage(cx) {
    const hand = this.pageHand;
    if (!hand?.drag) return;
    if (this.keepsUp(hand)) hand.ends(this.handMarks, cx);
    else {
      hand.letGo(cx);
      this.writeOn();
    }
    cx.notify();
  }
  // The small ones on the picture in the page. A press on one opens the picture with its comment.
  // Where the page isn't what draws them, `onPage` runs that as if it were. Only those right of `from` are there.
  pinnedIn(t, el, { id, path, wide, high }, set, { onPage = null, from = 0 } = {}) {
    if (this.groups.measures) return el; // Drawn only for how tall it is, and a card on it would be there twice.
    const { size, clip } = this.images.get(`${set.doc.key}|${set.blocks[set.index].src}`) ?? {},
      // The page has a video's first frame, so what's on a later one is only in the enlarged view, and these are away while it plays.
      pins =
        size && high && (!clip || this.clips.isFirst(clip.file))
          ? // Ink with no word yet is there too, or what you drew would be gone with its card, and so is the one whose box is in its card.
            this.comments
              .pinsOn(set.doc, set.index)
              .filter((c) => !c.on.spot.second && (c.text.trim() || isBare(c) || this.pinCards.has(c)))
          : [];
    const numbers = pins.length ? this.comments.numbers(set.doc, set.index) : new Map(),
      news = pins.length ? this.comments.unread(set.doc) : new Set(),
      inPage = (cx, does) => (onPage ? onPage(does) : does(cx)),
      // A reaction on a picture of a question would be one more way to answer it, as its bar says when it's enlarged.
      takes = !this.answers.at(set.doc, set.index) && (this.marking.on || !asksHere(set.doc, set.index)),
      tool = size && high && !clip && takes ? this.pageTool(set.doc) : null,
      picture = { path, size, wide, high },
      hand = tool && this.handIn(set, picture, t);
    // Only for a picture with ink, whose size is known then. One drawn again at another height can leave ink past its end.
    const inked = pins
        .filter((c) => c.on.spot.ink)
        .map(({ on: { spot } }) => ({
          ink: spot.ink.filter((stroke) => `${stroke}` !== hand?.wet?.kept),
          scale: wide / spot.of[0],
        })),
      ink = marksOf("small-ink", inked, { x: 0, y: 0 }),
      wet = hand && this.pen && tool === "ink" ? [this.pen] : [],
      inks =
        inked.length || wet.length
          ? [
              div()
                .absolute()
                .left(0)
                .top(0)
                .w(wide)
                .h(high)
                .overflow_hidden()
                .children([ink.edge, ...wet, ink.red]),
            ]
          : [];
    const areas = pins
      .filter((c) => c.on.spot.area && !c.on.spot.ink)
      .map((c) => {
        const at = areaOn(c.on.spot, size),
          across = wide / size.width,
          down = high / size.height;
        return ringOf(
          t,
          `small-area-${c.id}`,
          { x: at.x * across, y: at.y * down, wide: at.wide * across, high: at.high * down },
          { shape: c.on.spot.shape, sent: Boolean(c.sent), open: this.comments.isLit(c.id) },
        );
      });
    const glasses = tool
      ? [
          ...(hand?.drag && tool === "box" ? [this.frame] : []),
          glass(t, `draw-on-${set.index}`, {
            wide,
            high,
            corner: nested(lookOf(t).corner, 1),
            tint: tool === "ink" ? RED : t.focus,
            // At once, since the page hears a pair's own view only a moment later, and a quick hand is up by then.
            press: (e, cx) => {
              // Left of a pair's line the other picture shows, or the ground beside it, and this one only lies under that.
              if (e.local_position?.x / (settings().zoom ?? 1) < from) return;
              this.pressOnPage(e, set, picture, tool, cx);
              inPage(cx, (cx) => cx.notify());
            },
            move: hand?.drag
              ? (e, cx) => (e.pressed_button === "left" ? hand.move(e, cx) : inPage(cx, (cx) => this.endOnPage(cx)))
              : null,
            over: (bounds) => (this.glassAt = bounds ?? null),
          }),
        ]
      : [];
    return el.children([...inks, ...areas, ...glasses]).children(
      pins
        .filter((c) => {
          const { x, left } = spotOn(c.on.spot, size);
          // One whose box is in its card stays, or the box would be nowhere.
          return (
            !from || this.pinCards.shows(c.id) || (x * wide) / size.width - (left ? SMALL_PIN + PIN_OFF : 0) > from
          );
        })
        .map((c) => {
          const at = smallPinAt(c.on.spot, size, wide, high),
            pin = `small-pin-${c.id}`;
          // With a tool on you're marking this one, so its box opens here.
          const here = tool && (() => this.takeHand(set, picture));
          const opens = (cx) =>
            inPage(cx, (cx) => {
              const group = onPage && groupAt(set.doc, set.index);
              if (group && this.isPair(set.doc, group)) return this.openPair(set.doc, group, set.index, { pin: c.id });
              this.openImage(
                { path, size, clip, alt: set.blocks[set.index].alt, id, src: set.blocks[set.index].src },
                null,
                set,
              );
              this.openPin(c.id);
              cx.notify();
            });
          const face = pinFace(
            t,
            pin,
            {
              left: at.left,
              sent: Boolean(c.sent),
              open: this.comments.isLit(c.id),
              number: numbers.get(c.id) ?? null,
              news: news.has(c.id),
            },
            SMALL_PIN,
          )
            .accessibility_label(`Your comment: ${c.text}`)
            .on_hover((on, cx) => inPage(cx, (cx) => this.comments.pointsAt(on, c.id, cx)))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => {
              cx.stop_propagation();
              if (!isTalk(c) && !here) return opens(cx); // Its box is over the large picture.
              const isShut = this.pinCards.held !== pin;
              this.pinCards.press(pin, c.id, cx);
              if (!isTalk(c) && isShut) {
                this.pinCards.opens(() => this.comments.edit(set.doc, c.id), cx);
                here();
                inPage(cx, (cx) => cx.notify()); // The bar and the list under it.
              }
              if (this.pinCards.held) this.clearRow(c.id, cx);
            });
          return pinPlace(at, SMALL_PIN).child(
            this.pinCards.on(t, pin, set.doc, c.id, face, {
              edits: opens,
              here,
              onPage,
              left: at.left,
              clear: clearOf(c.on.spot, size, high),
              rise: riseOf(c.on.spot, size, high, SMALL_PIN),
            }),
          );
        }),
    );
  }
  // Opens the comment on all of the enlarged picture, or a new one, which goes to the spot that's picked next (`putSpot`).
  writeAll(view, at, cx) {
    const { comments } = this,
      last = comments.lastOn(at.doc, at.index);
    if (!this.steps) {
      const bind = (key) => ({ keystroke: key, action: STEPS[key], context: `${EMPTY} > Input` });
      cx.bind_keys(Object.keys(STEPS).map(bind));
      this.steps = true;
    }
    this.writeOver(view, at, () => {
      if (!last) comments.open(at.doc, at.index);
      else if (last.id === comments.box?.id) comments.goOn();
      else comments.edit(at.doc, last.id);
    });
  }
  // `write` opens a box, which is over the picture from here, or in the card of its pin for one in the page.
  writeOver(view, at, write, cx = null) {
    if (view === this.pageHand) {
      write();
      const { box } = this.comments;
      view.writes = box?.opened ?? null;
      if (box) this.pinCards.writesAt(`small-pin-${box.id}`, box.id, view.pinBox(box.on.spot), cx);
      return;
    }
    this.clips.hold(); // What's written is about the frame that shows.
    const { comments } = this,
      { first } = view.set;
    const { index = at.index } = comments.box ? placeOf(at.doc, comments.box.on) : {},
      top = index === WHOLE ? at.index : Math.min(at.index, index); // A box open in the page closes too.
    write();
    view.undoes = null;
    view.writes = comments.box?.opened;
    view.phase = "open"; // The page is drawn while it grows, and has the box too.
    if (top < first.index) first.from = view.from = null; // What's written above it moves the place it would fly back to.
    if (this.onlyPicture?.still) this.sayStand(); // An update can come before the next tick.
  }
  boxOver(t) {
    const doc = this.doc(),
      { comments } = this,
      { id, on } = comments.box,
      { changed, index } = placeOf(doc, on);
    return {
      id: `over-${id}`,
      at: on.spot,
      index,
      keys: this.canUnInk() ? INKED : on.spot || comments.input.value() ? null : EMPTY,
      draw: (wide) =>
        comments.writer(
          t,
          doc,
          { changed, side: this.zoomed.pair && doc.blocks[index]?.side },
          wide,
          false,
          true,
          on.spot &&
            (() => {
              comments.remove(doc, id);
            }),
        ),
    };
  }
  // A box whose comment was sent from elsewhere ends in here, and forgets that it had the keyboard, which is then nobody's. Without it then, you've
  // gone on somewhere else, and it stays there.
  tickComments(doc) {
    const wrote = this.writesOn(this.zoomed),
      inCard = this.pinCards.has(this.comments.box),
      hadKeys = this.comments.focused,
      changed = this.comments.tick(doc);
    if ((wrote || inCard) && !this.comments.box) {
      if (hadKeys) this.handle.focus();
      if (wrote) this.zoomed.writes = null;
    }
    return changed;
  }
  // The box over a picture can go with no press here: sent from another page, or its doc gone. The page takes the keyboard
  // back then, unless someone has gone on somewhere else with it.
  freeKeys() {
    const view = this.zoomed;
    if (view && this.pinCards.has(this.comments.box)) view.writes = null; // That one is the card's now, whatever was open over the picture.
    if (!view?.writes || this.writesOn(view)) return;
    // A send pressed here blurs its box a moment after, and then nothing has the keyboard, so Escape went nowhere.
    const { busy, told } = this.answers;
    if (this.comments.focused || busy || Date.now() - told?.at < SENT_HERE) this.handle.focus();
    view.writes = null;
  }
  // A drag that came to nothing took the keyboard from the box that's open, so it goes back there.
  writeOn() {
    if (this.takesAlong(this.markedOn)) this.comments.input.focus();
  }
  shutBox() {
    this.comments.shut(true);
    if (this.zoomed) this.zoomed.writes = null;
    if (this.zoomed && this.onlyPicture?.still) this.sayStand(); // An update can come before the next tick.
    this.handle.focus();
  }
  // Escape, Back and a press beside the picture end what's on top: an area being drawn, then a pin's box, whose words wait as a draft, then
  // commenting, with the box it opened, then the picture.
  backOut(cx, close = () => this.closeImage(cx)) {
    if (this.pinCards.escape(cx)) return;
    if (this.zoomed.letGo(cx)) {
      this.writeOn();
      return;
    }
    // A still opens with its tool on, so with nothing typed there's nothing to end before it.
    const rests = this.writesOn(this.zoomed) ? this.writesOnAll(this.zoomed) && !this.comments.box.text.trim() : true;
    if (rests && this.onlyPicture?.still && this.marking.on && this.marking.shape !== "ink") {
      this.stopMarking();
      close();
      return;
    }
    if (this.writesOn(this.zoomed) && !this.writesOnAll(this.zoomed)) this.shutBox();
    else if (this.writesOnAll(this.zoomed)) this.stopMarking();
    else if (this.marking.on && this.commentedAt(this.zoomed)) this.marking.on = false;
    else close();
  }
  // What a pointer would do to the enlarged picture, or the doc's first.
  onPicture(doc, act, cx) {
    const index = this.firstPicture(doc),
      src = doc.blocks[index]?.src,
      path = this.images.get(`${doc.key}|${src}`)?.path;
    const one = this.zoomed
      ? this.enlargedOf(this.zoomed)
      : path && { id: `${doc.key}|${index + 1}`, path, file: resolvePath(src, doc.path) };
    if (!one) return;
    if (act === "over") this.pictures.over = this.pictures.over ? null : one.id;
    else if (act === "copy") this.pictures.copy(one, cx);
    else if (act === "path") this.pictures.copyPath(one, cx);
    else {
      this.pane ??= { x: 0, y: 0 };
      this.pictures.ask(one, { position: { x: this.pane.x + this.width / 2, y: this.pane.y + this.height * 0.8 } }, cx);
    }
  }
  // What a pointer would do to a part of the doc, or to its last comment.
  onComment(doc, act, index, words, cx) {
    if (act === "open" && this.zoomed && !this.writesOnAll(this.zoomed)) {
      this.marking.on = false; // It's still on after the last one was added, and a press would end it.
      this.pickTool("box", cx); // On the enlarged picture.
    }
    const { comments } = this,
      last = commentsOn(doc).list.findLast((c) => Number.isNaN(index) || placeOf(doc, c.on).index === index);
    if (act === "whole" && !this.zoomed) comments.open(doc, WHOLE);
    else if (act === "over") comments.point(true, seatOf(doc, index), cx);
    else if (
      act === "open" &&
      !this.zoomed &&
      (index === WHOLE || (index === VERDICT ? doc.verdict : doc.blocks[index]))
    )
      comments.open(doc, index);
    else if (act === "add") comments.add(doc);
    else if (act === "cancel") comments.cancel(doc);
    else if (act === "undo" && comments.removed.length) comments.undo(doc, comments.removed.at(-1).comment.id);
    else if (last && (act === "edit" || act === "remove")) comments[act](doc, last.id);
    if (words && comments.box) {
      comments.input.set_value(words);
      comments.typed(words);
    }
  }
  // The next picture is just there, with no motion, since the arrow keys are pressed over and over.
  stepImage(by, cx) {
    const view = this.zoomed;
    if (!view?.set) return; // It can be pressed as it fades out.
    const { set } = view,
      { all, at } = this.among(set),
      next = at >= 0 && all[at + by];
    if (!next) return;
    const group = groupAt(set.doc, next.index);
    if (!this.onlyPicture && set.blocks === set.doc.blocks && group && this.isPair(set.doc, group))
      return this.openPair(set.doc, group, next.index, { isStep: true });
    const typed = this.writesOnAll(view) && this.comments.focused;
    if (this.writesOn(view)) this.comments.shut(true); // Each picture keeps its own.
    this.pinCards.leave();
    view.closed = true;
    this.clips.leave();
    const back = next.index === set.first.index;
    if (!group || !this.isPair(set.doc, group)) this.groups.show(set.doc, next.index);
    const beside = groupAt(set.doc, next.index)?.all.includes(set.first.index),
      size = this.images.get(`${set.doc.key}|${next.block.src}`)?.size;
    this.zoomed = new ImageView(
      {
        path: null,
        size: null,
        alt: next.block.alt,
        id: back ? set.first.id : beside ? `${set.doc.key}|${next.index + 1}` : null,
        from: back ? set.first.from : beside && set.first.from && size ? this.groups.placeIn(set.first, size) : null,
      },
      () => this.handle.focus(),
    );
    Object.assign(this.zoomed, { opened: view.opened, set: { ...set, index: next.index } });
    this.readImage(this.zoomed, cx);
    this.handle.focus();
    // Commenting goes on there as it began here, with the box ready, unless one was already added there.
    const to = this.marking.on && this.marking.shape === "box" && this.commentedAt(this.zoomed);
    const last = to && this.comments.lastOn(to.doc, to.index);
    if (!to || (last && this.comments.isAdded(to.doc, last))) return;
    if (
      this.onlyPicture?.still &&
      !last &&
      (this.comments.pinsOn(to.doc, to.index).length || this.wordsOnStill(to.doc, to.index).length)
    )
      return;
    this.writeAll(this.zoomed, to, cx);
    if (typed) this.comments.focused = true; // It's the same text box, which never lost the keyboard, so Herdr doesn't say that it has it.
  }
  // Its file as it is now: it can still be loading, or be drawn again while it's enlarged. A save can move it too.
  readImage(view, cx) {
    this.readFor(view, cx);
    this.readyClip(view, cx);
  }
  readFor(view, cx) {
    const { set } = view,
      now = this.doc(set.doc.key);
    if (now && !isUnmoved(set.doc, now)) {
      Object.assign(set, {
        doc: now,
        blocks: now.blocks,
        index: pictureAfter(set.blocks, now.blocks, set.index),
        first: { ...set.first, index: pictureAfter(set.blocks, now.blocks, set.first.index) },
      });
      // A pin needs the new block positions as soon as the doc changes, even while both files are being read.
      if (view.pair) {
        const group = groupAt(now, set.index);
        if (group?.sides && view.pair.pictures.every((one, i) => now.blocks[group.all[i]]?.src === one.src)) {
          for (const pictures of [view.pair.pictures, view.pair.shown])
            pictures.forEach((one, i) => (one.index = group.all[i]));
        } else {
          view.pair = null;
          view.size = view.dark = view.light = null;
        }
      }
    }
    const { doc, blocks, index } = set,
      block = blocks[index],
      group = block?.side && doc.blocks === blocks && groupAt(doc, index),
      both = group?.sides && group.all.map((i) => this.wholeOf(this.imageOf(blocks[i], doc, cx), blocks[i], doc, cx)),
      { all, at } = this.among(set);
    if (both && this.isPair(doc, group)) {
      // Neither side changes until both are ready, including after the file is saved again.
      if (both.every((one) => one.path && one.size && !one.reading)) {
        view.compare(this.pairPictures(doc, group), this.pairs.share(group), (share) => this.pairs.split(group, share));
      } else if (!view.pair) {
        view.loading = true;
        view.size = view.dark = view.light = null;
        view.waits = both.some((one) => one.slow) && both.find((one) => one.size)?.size;
      }
    } else if (at >= 0) {
      view.pair = null;
      const {
          path = null,
          light = null,
          under = null,
          size: its = null,
          loading = false,
          slow = false,
          clip = null,
        } = this.wholeOf(this.imageOf(block, set.doc, cx), block, set.doc, cx),
        size = path && its;
      if (view.src !== block.src) view.hadSize = null;
      if (size) {
        if (view.hadSize) view.carry({ x: 0, y: 0, ...view.hadSize }, { x: 0, y: 0, ...size });
        view.hadSize = size; // Kept while a newer file is being read.
      }
      Object.assign(
        view,
        { dark: path, light, under, size, loading, clip, waits: slow && its, src: block.src, alt: block.alt },
        !size && { goal: null, view: null },
      );
    }
    view.among =
      at >= 0 && all.length > 1
        ? {
            at: at + 1,
            of: all.length,
            names: stepNames((by) => all[at + by]?.block.src),
            step: (by, cx) => this.stepImage(by, cx),
          }
        : null;
    view.imageTurn = this.images.turn;
  }
  // An enlarged picture is the whole file, over the copy the page draws, `under`, until Herdr has opened it.
  asWhole(one) {
    const whole = this.wholes.get(one.path);
    if (!whole?.path) return one;
    const { path, light } = one;
    return { ...one, path: whole.path, light: whole.light, under: { path, light } };
  }
  wholeOf(one, block, doc, cx) {
    const { path } = one;
    const had = this.wholes.get(path);
    if (isReady(path) && !one.clip && (!had || Date.now() > had.again)) {
      this.wholes.set(path, {});
      cx.spawn(async (cx) => {
        const copy = await unlessCut(
          cx,
          copyImage(block.src, doc.path, (ms) => cx.sleep(ms)),
          WHOLE_MS,
        ).catch((e) => console.log(`tc-docs: can't copy ${block.src} whole: ${e?.message ?? e}`));
        if (!copy) {
          // The page's own copy stays up, and as long as it's enlarged this is tried again, since a file can be in the middle of a save.
          this.wholes.set(path, { again: Date.now() + AGAIN_MS });
          cx.timer.after(AGAIN_MS + 50, (cx) => {
            this.images.turn++;
            cx.notify();
          });
          return;
        }
        // Saved again since at another size, so the page's own is looked at again first, or a mark would be on a spot of the older one.
        if (copy.size && !sameSize(copy.size, one.size)) {
          this.wholes.set(path, { again: Date.now() + AGAIN_MS });
          this.lookAgain(`${doc.key}|${block.src}`);
          this.images.turn++;
          cx.notify();
          return;
        }
        this.wholes.set(path, copy);
        this.images.turn++; // For whoever reads it only after news.
        cx.notify();
        cx.timer.after(UNDER_MS + 50, (cx) => cx.notify());
      });
    }
    return this.asWhole(one);
  }
  // Leaves the page at the picture last looked at, unless it's in view already.
  showPicture({ doc, index: shown, first }) {
    const here = this.doc(),
      index = seatOf(doc, shown);
    if (index === seatOf(doc, first.index) || here?.key !== doc.key || here.hash !== doc.hash) return;
    const scroll = this.scrolls.get(doc.key),
      tall = scroll.viewport_size().height,
      tops = this.tops(here),
      high = tops[index + 2] - tops[index + 1],
      top = tops[index + 1] - scroll.offset().y;
    if (top >= 0 && top + high <= tall) return;
    this.jumpedTo = null;
    this.glide.stop();
    this.held = {
      hash: here.hash,
      piece: index + 1,
      share: 0,
      down: Math.max(0, (tall - high) / 2),
      moved: true,
      anchor: null,
      jumped: true,
      until: Date.now() + HOLD,
    };
  }
  // With `cx` it flies back. Without, the page is going elsewhere too, so it's gone at once.
  closeImage(cx = null, by = shutPicture) {
    const view = this.zoomed;
    this.leaving = null;
    if (!view) return;
    this.pinCards.leave();
    if (this.writesOn(view)) this.shutBox();
    // What was just sent goes first, since closing ends that too. A second press doesn't wait.
    if (this.onlyPicture && cx) {
      const shut = () => {
        this.clips.leave();
        by();
      };
      if (this.answers.busy && !this.closes) this.closes = shut;
      else if (by !== shutPicture || !this.fliesHome(cx, shut)) shut();
      return;
    }
    view.closed = true;
    this.zoomed = null;
    this.clips.home();
    this.pictureMotion?.used?.clear();
    this.marking.on = false;
    view.writes = null; // On its way back it shows no box, since the page can have it again.
    if (this.held?.until === Infinity) this.held.until = Date.now() + HOLD;
    if (cx && view.set) this.showPicture(view.set);
    if (!cx || !view.size) return;
    if (view.opened !== `${this.width}x${this.height} ${this.doc()?.hash}`) view.from = null; // Its place has moved.
    view.phase = "back";
    this.leaving = view;
    cx.timer.after(BACK, (cx) => {
      if (this.leaving === view) {
        this.leaving = null;
        cx.notify();
      }
    });
  }
  // Starts it growing once it has been drawn in its place, since Herdr animates a change and not a start.
  takeOff(view, cx) {
    if (view?.phase !== "placed") return;
    cx.timer.after(0, (cx) => {
      if (view.phase !== "placed") return;
      this.grow(view, cx);
    });
  }
  grow(view, cx) {
    const trip = (view.trip = {});
    view.phase = "growing";
    cx.notify();
    cx.timer.after(GROW, (cx) => {
      if (view.trip !== trip) return;
      view.trip = null;
      view.phase = "open";
      cx.notify();
    });
  }
  // A pair's page is made for it, over the whole window, so it's told where the pair was pressed. With reduced motion, or no place, it fades.
  growsFrom(view, { from, within, isStep }) {
    if (!view.size || isStep) return; // The next of several is just there.
    view.phase = "placed";
    if (!from || isStill()) return;
    view.from = inWindow(from, 1);
    view.within = within ? inWindow(within) : null;
    if (view.set) view.set.first.from = view.from;
  }
  // Its way back, and then `done`. Says whether it goes: one that's on its way already doesn't again.
  fliesHome(cx, done) {
    const view = this.zoomed;
    if (!this.onlyPicture?.pair || !view?.size || view.phase === "back" || this.answers?.busy) return false;
    if (this.writesOn(view)) this.shutBox();
    this.marking.on = false;
    view.goal = null;
    const trip = (view.trip = {});
    view.phase = "back";
    // It lands on the page's own, whose line is where this one's is by then. A page that isn't told of it keeps its line, so this one's goes there.
    if (!pairPage()) view.pair.share = this.onlyPicture.pair.share;
    else if (view.pair?.share !== this.onlyPicture.pair.share) pairPage().notify();
    cx.timer.after(BACK, (cx) => {
      if (view.trip !== trip) return;
      view.trip = null;
      done(cx);
    });
    cx.notify();
    return true;
  }
  // A press on it as it goes back has it grow again from where it is. One beside it was for the page, so it's gone at once.
  turnsBack(e, cx) {
    const view = this.zoomed,
      at = view.at(e),
      { from } = view;
    if (!from || !at || at.x < from.x || at.y < from.y || at.x > from.x + from.width || at.y > from.y + from.height) {
      view.trip = null;
      return this.escapeClose ? this.finishEscape(cx) : this.closeImage(cx);
    }
    const hold = this.escapeClose;
    hold?.watch?.cancel?.();
    hold?.timer?.cancel?.();
    this.escapeClose = null;
    this.grow(view, cx);
  }
  // Where a pressed picture is in the pane, inside its 1px edge. A press says where it is in the window.
  placeOf(at) {
    if (!at || !this.pane) return null;
    const zoom = settings().zoom ?? 1;
    return {
      x: (at.x - this.pane.x) / zoom + 1,
      y: (at.y - this.pane.y) / zoom + 1,
      width: at.width / zoom - 2,
      height: at.height / zoom - 2,
    };
  }
  // A small picture in the page would peek out behind the same one centered over it.
  away() {
    return this.leaving?.from ? this.leaving.id : (this.zoomed?.id ?? null);
  }

  isDown() {
    const scroll = this.scrollOf(this.here());
    return (scroll?.offset().y ?? 0) > DOWN;
  }
  // Reuse the boxes drawn on the page. A turn of the wheel only looks up the
  // piece at the edge. Captions, gaps and plain rows still melt.
  crossing() {
    const doc = this.doc();
    if (!doc || this.zoomed || !this.fills?.size) return null;
    const y = this.scrolls.get(doc.key).offset().y;
    const tops = this.tops(doc),
      piece = pieceAt(tops, y),
      i = piece - 1,
      span = this.fills.get(i);
    if (!span) return null;
    const top = tops[piece] + breakInset(doc, i) + span.top,
      bottom = span.high == null ? tops[piece + 1] - 12 : top + span.high;
    return y > top && y < bottom ? span : null;
  }
  // Drawn again only as the page leaves its top or is back there, or gets another width or theme.
  followEdge(cx) {
    if (this.here() === HOME) cx.timer.after(0, (cx) => this.home.followTop(cx));
    const key = JSON.stringify([this.isDown(), this.width, theme(), this.frontSays()]);
    if (key === this.edgeKey) return;
    this.edgeKey = key;
    cx.timer.after(0, (cx) => {
      cx.notify(this.edge);
      if (this.doc()) cx.notify(); // Its "Back to the top" comes and goes at the same place.
      else this.sayBarSoon(cx); // As does the way there on the page's name.
    });
  }

  render(cx) {
    const doc = !this.inSidebar && !this.sender && !this.onlyPicture && this.doc();
    if (doc && !this.hasScroll(doc)) {
      if (!this.spareScroll) return div(); // The next frame already waits on the refill.
      this.resetScroll(doc, this.spareScroll);
      this.spareScroll = null;
      cx.timer.after(0, (cx) => {
        this.spareScroll = ScrollHandle.new();
        cx.notify();
      });
    }
    // A draw that Herdr cuts off gets no further, and nothing it drew was measured, so what it noted counts from here.
    const motion = this.zoomed && this.pictureMotion ? this.pictureMotion : this.motion;
    motion.wasCut();
    this.sized.drawn = [];
    const el = this.whole(() => motion.drawing(cx, () => this.draw(cx, motion)));
    for (const i of this.sized.drawn.splice(0)) this.sized.pieces.add(i);
    if (this.standsNow) {
      const { key } = this.doc() ?? {};
      this.stood.set(key, this.standsNow);
      this.laid.delete(key);
      this.standsNow = null;
    }
    if (!this.inSidebar && !this.sender && !this.onlyPicture) {
      this.home.skeleton.drawn(cx);
      this.sayBarSoon(cx);
      this.sayDrawn();
    }
    return el;
  }
  // Which page drew and what was new on it, for the minute's line (stalls.js), since a page drawn whole at each frame of a scroll or a slide
  // is what lags.
  sayDrawn() {
    const at = this.here(),
      here = {
        "another page": at,
        "another width": this.width,
        scrolled: Math.round(this.scrollOf(at)?.offset().y ?? 0),
        "the window": JSON.stringify(window()),
        "something shared": writes(),
        "the sidebar's news": news(),
        "a part of it": this.activity.onPage.ran, // What was pressed in one, or a job or a timer that began there.
      },
      was = this.drawnFor ?? here,
      why = Object.keys(here).filter((name) => here[name] !== was[name]);
    this.drawnFor = here;
    if (!checking())
      inLog(`Docs, ${at === null ? "the list" : isPage(at) ? at : "a doc"}, for ${why.join(" and ") || "its own"}`);
  }
  // Which page is open, and of a doc how much there is and how far the draw came, but not which doc: its name can be about anything.
  showsNow(drawn = this.sized.drawn) {
    if (this.inSidebar) return `sidebar page buttons, ${this.docs?.length ?? 0} docs`;
    const at = this.here(),
      doc = this.doc();
    if (!doc)
      return at === null
        ? `the list of docs, ${this.docs?.length ?? 0} of them`
        : isPage(at)
          ? at
          : "a doc not read yet";
    const last = drawn.at(-1);
    return [
      `a doc of ${doc.blocks.length} parts, ${doc.blocks.filter(({ kind }) => kind === "image").length} of them pictures`,
      `${drawn.length} drawn`,
      ...(last === undefined ? [] : [`the last one part ${last}, ${last ? doc.blocks[last - 1]?.kind : "the title"}`]),
      ...(this.measured(doc) ? [] : ["not all measured yet"]),
    ].join(", ");
  }
  reader(t, doc, cx) {
    const pending = Boolean(!doc && !this.docs && !this.error && this.active && !isPage(this.active) && !this.asking);
    if (pending || this.earlyWait.wait) this.earlyWait.look(pending, cx);
    if (pending || (doc && this.earlyWait.wait)) {
      const column = Math.max(0, Math.min(TEXT, this.width - 2 * (this.tight() ? 24 : EDGE)));
      const words = pending ? div().flex_1() : this.readPage(t, doc, cx);
      return this.earlyWait
        .over("doc-wait", words, () => pageBars(t, { column, left: Math.round((this.width - column) / 2) }))
        .when(pending, (el) => el.id("doc-wait")) // One that's here before any bars is the page, with its own.
        .w_full();
    }
    return this.readPage(t, doc, cx);
  }
  readPage(t, doc, cx) {
    if (doc) {
      this.fills = new Map();
      return this.pairs.views.drawing(cx, () =>
        this.frontOn(doc) ? this.frontPage(t, doc, cx) : this.page(t, doc, cx),
      );
    }
    const page = this.comes(div()).flex_1().min_h(0).w_full();
    if ([HOME, AGENTS].includes(this.here()))
      return page.child(
        this.home.draw(
          t,
          this.here(),
          {
            width: this.width,
            height: this.height,
            top: this.top(),
            motion: this.motion,
            docs: this.docs,
            show: (id, cx) => this.show(id, cx),
            actionOn: (path) => {
              const doc = this.docs?.find((doc) => doc.path === path);
              return doc && this.actionOf(doc);
            },
            follow: (link, cx) => this.openLink(link, NOWHERE)(cx),
            menu: (rows, e, cx) => this.rowMenu.ask(rows, e, cx),
            cheer: () => this.cheer(),
            dayLine: this.dayLine(),
            looking: this.looking(),
            anchor: this.glide.anchor(this.scrollOf(this.here())),
          },
          cx,
        ),
      );
    if (this.asking) return page.child(this.askPage(t, cx));
    if (this.here() === ACTIVITY) return page.child(this.logPage(t, cx));
    if (this.here() === ANALYTICS) return page.child(this.numbersPage(t, cx));
    return page.child(this.rowViews.drawing(cx, () => this.list(t, cx), this.rowsInSight()));
  }
  // As a press folds or opens the sidebar, its width is in the layout before Herdr has said this page's. In a drag of its edge it can be the other way
  // around, and there Herdr's own word is enough: counted from the edge too, a few px were taken off twice, until the next resize.
  followsSidebar() {
    const sidebar = findNode(layout(), SIDEBAR.id),
      now = !sidebar || sidebar.hidden ? 0 : sidebarWidth(sidebar),
      was = this.sideWas,
      whole = (globalThis.window?.viewport_size?.().width ?? 0) / (settings().zoom ?? 1),
      pressed = told(SIDEBAR_GOES),
      // Until the edge has moved, since a busy computer can draw the press before the layout has it.
      waits = pressed !== this.sidePressed && Date.now() - pressed < GOES_BY,
      width = waits ? widthBeside(this.width, { was, now, window: whole }) : this.width;
    this.sideWas = now;
    if (now !== was) this.sidePressed = pressed;
    if (width === this.width) return;
    this.holdPlace();
    this.width = width;
  }
  draw(cx, motion = this.motion) {
    this.drew = true;
    this.cheers = false;
    this.widening.now();
    const t = dress(motion.on(theme(), cx));
    if (this.sender) return this.sender.render(t);
    if (this.inSidebar) return this.sidebarPart(t, cx);
    if (this.onlyPicture) return this.alonePicture(t, cx);
    this.followsSidebar();
    this.groups.measures = this.pairs.measures = false; // A draw that was cut off never got to say so.
    this.lookUp(cx);
    this.findsPlace();
    // Whichever page is up, so neither shows its skeleton once it's no longer waiting.
    this.wait.look(Boolean(this.docs || this.error), cx);
    this.activity.log.hear();
    this.activity.log.awake(cx);
    this.home.skeleton.look(this.activity.log.ready, cx, this.home.knowsNeeds(), this.activity.log.failed);
    const want = request();
    if (want?.at > this.taken && this.isMine(want) !== false) {
      if (this.turnsNow(want)) this.takeHandoff({ notify() {}, timer: cx.timer, spawn: (task) => cx.spawn(task) });
      else cx.timer.after(0, (cx) => this.takeHandoff(cx));
    } // At once, and not up to a tick later.
    else if (docShown(this.me)?.away)
      cx.timer.after(0, (cx) => {
        this.comeBack();
        this.takeHandoff(cx);
      });
    if (this.wasTyping && !keeps.mine(this.wasTyping)) cx.timer.after(0, (cx) => this.typeOn(cx));
    this.newsDrawn = news();
    this.sessions = sessionFinder();
    this.harnesses.look();
    const shown = this.zoomed ?? this.leaving,
      covered = Boolean(this.zoomed);
    this.takeOff(this.zoomed, cx);
    if (this.zoomed?.set) this.readImage(this.zoomed, cx);
    this.zoomed?.wear(t);
    if (this.here() !== null || this.query.trim()) this.forgetNeeds();
    if (this.here() !== null) {
      this.marked.clear();
      this.cleared = null;
    }
    this.resting.waits = false;
    const doc = this.doc();
    const menu = () => this.menus().find((one) => one.open);
    // Keep this drawing through zoom and pan. A new mount can already have drawn by
    // the time the timer runs. On close let go of the old page before the next open.
    const behind = covered
      ? JSON.stringify([this.here(), this.width, this.height, theme(), this.zoomed.writes, this.pinCards.writes])
      : null;
    if (this.behindKey !== behind) {
      cx.timer.after(0, (cx) => {
        if (this.behindKey !== this.backdropDrawn) cx.notify(this.behind);
      });
      this.behindKey = behind;
    }
    const shows =
      this.width <= 0 || this.unsure()
        ? null
        : behind
          ? v_flex().flex_1().min_h(0).w_full().child(this.behind)
          : this.reader(t, doc, cx);
    if (shows) this.followEdge(cx);
    if (this.pairs.views.views.size && !doc) this.pairs.views.leave(cx);
    // A pair scrolled off the page won't hear the release.
    if (this.pairs.drag && !this.pairs.views.draws.has(this.pairs.drag.row)) this.pairs.drag = null;
    return this.withRow(
      v_flex()
        .id("docs")
        .map(tipRoom(t, "docs", 8))
        .size_full()
        .relative()
        .overflow_hidden()
        .bg(t.background)
        .track_focus(this.handle)
        .map(copiesExactly(() => (this.picked ? this.copied() : chosenWords()))) // On a page that is no doc, like Activity.
        .map(
          panelKeys(t, (e, cx) => {
            this.todayPage.someone();
            this.key(e, cx);
          }),
        )
        .on_key_up((e, cx) => this.keyUp(e, cx))
        .on_action(SENDS, (_e, cx) => this.sendByKey(cx))
        .on_action(UNINK, (_e, cx) => this.unInk(cx))
        .on_action(STEPS.left, (_e, cx) => this.arrowOver("left", cx))
        .on_action(STEPS.right, (_e, cx) => this.arrowOver("right", cx))
        .on_mouse_down("left", (e, cx) => {
          this.home.releaseRequest();
          if (this.loved) {
            this.loved = null; // That press wasn't on a picture, so it's about the whole doc.
            cx.notify();
          }
          // A press that gets here isn't on the button by a selection. Herdr doesn't say so when that scrolled away from under the pointer.
          if (this.picked) this.picked.over = false;
          forgetChosen();
          this.sweeping = this.doc() ? { hash: this.doc().hash, pieces: new Set() } : null;
          this.pane = e.bounds ?? null;
          this.press = e.bounds && e.position;
        })
        .on_size_change((size, cx) => {
          const zoom = settings().zoom ?? 1;
          const take = () => {
              this.holdPlace();
              this.width = size.width / zoom;
              this.height = size.height / zoom;
            },
            draw = (cx, drawn) => {
              this.clearComment(cx);
              if (!drawn) cx.notify();
            };
          if (this.width > 0 && size.height / zoom === this.height) this.widening.change(cx, take, draw);
          else {
            // A glide's anchor is as tall as the old view. Only restart the one making room for this box.
            if (this.comments.room?.turn === this.glide.turn) this.glide.stop();
            this.widening.next = null;
            take();
            draw(cx);
          }
        })
        // On a picture or a row it opened a menu, which is put where the press was, and Herdr has nothing to add.
        .on_mouse_down("right", (e, cx) => {
          this.home.releaseRequest();
          if (menu()) {
            this.pane = e.bounds ?? this.pane;
            cx.stop_propagation();
          }
        })
        // A mouse's side buttons.
        .on_mouse_down("back", (_e, cx) => {
          cx.stop_propagation();
          this.opensNow(cx);
          this.go("back", cx, true);
          cx.notify();
        })
        .on_mouse_down("forward", (_e, cx) => {
          cx.stop_propagation();
          this.opensNow(cx);
          this.go("forward", cx, true);
          cx.notify();
        })
        // At once and not at the next tick, or the edge is missing over words already going under the row. The page has moved a moment later.
        .on_scroll_wheel((_e, cx) => {
          this.todayPage.someone();
          this.glassAt = null; // The picture goes from under the pointer, and the next move says what came there.
          cx.timer.after(0, (cx) => this.followEdge(cx));
        })
        .on_mouse_move((e) => {
          this.todayPage.someone();
          this.pane = e?.bounds ?? this.pane; // A press on a picture or a pin never gets here, and its card goes by where the page is.
          if (this.glance) this.glance.idle = 0;
        })
        // Heard wherever it's let go of, over another pane too.
        .child(
          div()
            .id("press")
            .absolute()
            .size(0)
            .on_window_mouse_up("left", (_e, cx) => {
              this.sweeping = null;
              this.endOnPage(cx);
            }),
        )
        .children(
          this.wasTyping
            ? [
                keeps.stand(this.wasTyping, cx, () => {
                  this.wasTyping = null;
                }),
              ]
            : [],
        )
        .children(shows ? [...motion.arriving(shows), this.edge] : [])
        // Keep the last list and its scroll until the first successful read, but say when that read failed.
        .when(
          this.activity.log.ready &&
            this.activity.log.failed &&
            !this.activity.log.shown &&
            [HOME, ACTIVITY].includes(this.here()),
          (e) =>
            e.child(
              div()
                .id("activity-stale")
                .absolute()
                .bottom(12)
                .left(12)
                .max_w(Math.max(0, this.width - 24))
                .rounded(lookOf(t).box)
                .bg(t.popover)
                .px(distance.box)
                .py(distance.next)
                .text_size(typeSize.ui)
                .text_color(t.foreground)
                .child("Couldn't read the activity log. Showing the last list while we retry."),
            ),
        )
        // Not in the page, which moves a little as it comes in, and these stay under your pointer.
        .children(doc && !covered && !(this.height < FLAT) ? this.turns(t, doc) : [])
        .child(this.code.ruler(cx))
        .children(marksLayer(t, cx))
        // Over the edge, which would fade its top.
        .when(Boolean(doc && !covered && this.search.open), (e) => e.child(this.findBar(t, doc)))
        .children(doc ? this.contentsMenu(t, doc) : [])
        .when(Boolean(shown), (e) =>
          e.child(
            shown.draw(
              t,
              { width: this.width, height: this.height },
              ICON,
              (cx) => this.closeImage(cx),
              this.enlarged(t, shown),
            ),
          ),
        )
        .when(Boolean(this.said.now) && this.width > 0, (e) =>
          e.child(this.said.draw(t, { width: this.width, height: this.height })),
        )
        .when(Boolean(menu() && this.pane), (e) => {
          const on = menu(),
            shut = (cx) => on.setOpen(false, cx);
          return e.child(
            this.layer(`${on.id}-back`, shut)
              .on_mouse_down("right", (_e, cx) => {
                cx.stop_propagation();
                shut(cx);
              })
              .child(on.place(t, this.pane, { width: this.width, height: this.height }, settings().zoom ?? 1)),
          );
        }),
      cx,
    );
  }
}
