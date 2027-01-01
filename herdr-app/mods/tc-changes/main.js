// A repo's changes beside the terminals, per session, with line comments sent to that session.
//
// Modified by tc from Herdr's shipped `changes` mod (version in mod.json), under
// the Apache License 2.0 (herdr-app/LICENSE in the dotfiles repo). Changes:
// - One header row, the same in both panels: the session picker, the compare choices, the
//   counts, the plan, View and the tab button. The picker's menu has "Follow the active pane" first and
//   then every live agent whose folder is a git checkout, in the order they started, labelled by
//   its name, else its tc.agent label, else its title (an OpenCode one without its "OC | "), else
//   its folder, as tc-side's agents list names a row, with Herdr's agent status mark (tc's still
//   clock for a session that only waits on a background command), its folder and its pending
//   comments. The button names the session on screen, with a pin while it's picked rather than
//   followed. What gives way as the panel narrows is GIVE_WAY, below. The picker, the menu and the
//   switch are shared/sessions.js, menu.js and buttons.js, which the dotfiles installer copies in.
// - Reader, the view it opens in, and List, the shipped one (reader-view.js draws Reader, reader.js
//   works out what it shows): a summary taken from the pull request, the commit messages or what the
//   session last said, then a line for each file, then each file's changes to read on one page. A
//   doc shows as its page with blue behind what's new and the old words struck above, code only
//   its changed parts. A line per file has its counts at the right, under the totals that add them up. Past 22
//   files it shows the 20 with the biggest changes, biggest first, until it's opened. Both views
//   keep the place in the other, and a session keeps the view last used for it. Comments, find, wrapping and side by side are List's, so a comment opens there.
// - Diff base: from where the branch left the default branch (origin/HEAD when its
//   target exists, else origin/main, origin/master, main, master) to the working
//   tree, plus untracked files, so a worker's committed slices show too; the header,
//   Branch's tooltip or its row in View names that base and the commit count when it isn't HEAD.
// - Big changes: the file list is a virtual list of up to 5,000 files with a
//   "Filter files" box past 8, its match count inside at the right
//   as in tc-files' boxes; lockfiles, minified, map and snapshot files, deleted
//   files, and diffs over 4,000 changed lines start hidden, as one line with a
//   "Show" beside it; a shown diff
//   draws up to 20,000 lines and says when it stops.
// - Speed: a refresh asks git for the names and counts at once, and one due only to the timer stops after git
//   status when it says the same and the folder watch is live, for up to a minute. A file's diff is kept until
//   something changes, and the next one is read ahead (readDiff). A line's colors are worked out as it's drawn
//   (tokensOf in diff.js), and what's slow is done before a draw, since Herdr cuts one off at about 50ms.
// - Reading: a file header with the file's name, then its folder, dim, which goes first when the row
//   is tight, as a file list row's does; previous/next file buttons with the open file's place as a
//   short "3 of 27" between them while the list sits over the diff; a + or − beside each changed line's
//   numbers; syntax colors
//   in Files' palette; changed words marked in paired removed/added lines. The
//   diff rows, tokenizer and the other pure helpers moved to diff.js (tested in
//   diff.test.mjs), the wide-glyph regex and untab among them, untab returning a
//   tabless line at once. An untracked file's lines drop their \r.
// - From 780px, which a side panel at its usual width has: the Filter box and file list sit in a
//   column beside the diff, as tc-files' tree does beside a file, 280px wide at 830 (shared/look.js).
//   The diff gets the full height and the list scrolls to the open file. The Filter box sits in a
//   37px band level with the file header, so the line under both runs straight across and their
//   text shares a baseline. A new copy starts from the last one's width, so it draws no frame of
//   the stack first.
// - Narrower, the list sits over the diff, and while a file is open it shrinks to five rows and
//   half of the next, and scrolls to keep that file in view. A click on the open file's row does
//   nothing, where Herdr's closes the diff.
// - A list row reads name first, then its folder, dim. Two files of one name show the part of
//   their folders that differs. A viewed file has a check in place of its letter.
// - Reloads: a reload whose git answer, base and options are unchanged skips recoloring
//   the open file, and rereading it unless it is untracked.
// - Comments: press and drag across diff lines to select them, Shift-click to
//   extend; Copy puts the selected lines on the clipboard, as does Ctrl/Cmd+C
//   while the panel has the keyboard. On release the comment box opens right under the
//   selected lines, as GitHub's does, with a copy icon, Cancel and Add comment, and Escape
//   closes it, leaving any words with Undo as a removed comment's are. Its field takes several lines: Enter starts a new one, Ctrl/Cmd+Enter
//   adds, and it grows to 10 lines before it scrolls. Each pending comment then shows as a card
//   under the last of its lines (under its own side's half side by side), with Edit and remove
//   buttons, and a commented line's number is bold blue. A picked line is filled blue. Edit opens the comment's text in the box in
//   place of its card, with Cancel and Save; a comment being written meanwhile is set aside and
//   comes back after. An open box stays on its lines through a switch to side by side and back, and
//   through a save. What's half-written is kept in Herdr's shared state too (<comments key>#drafts, or one for each pull request), so it outlasts a
//   reload and a closed tab. List rows can't hold handlers or a text field, so the cards are
//   extra height on their line's row with the buttons found by where they sit, and the box
//   floats over its place there, moved with each scroll and measured as it grows. Removing a
//   comment, on its card or in the list at the foot, leaves its words with Undo in its
//   place until a send, another session picked or, on a card, another file picked. Pending
//   comments are listed per repo folder, kept in Herdr's shared state so the side panel
//   and a Changes tab list the same ones, open their line
//   when clicked, follow their lines when the agent edits around them (the bar shows only
//   where a line still reads as quoted), and go as one `hc send` message to the shown session's agent
//   (the pinned one, or the focused pane's agent when following focus). A send under way is noted there as well
//   (tc.changes.sending), so no copy sends the same ones again. What's sent leaves the list at once, and is back with the
//   reason if it doesn't arrive. In the shown
//   folder only that session's row in the picker carries the count; Send's tooltip has its full
//   name, and each comment's remove button is a 28px target. The list starts folded to its
//   header row ("3 comments", Send) and opens on a click, so it doesn't take the diff's height;
//   with the cards in the diff it is the Send bar and the way to comments on other files.
// - View options, kept in localStorage: compare against the branch base (the
//   default), uncommitted changes (HEAD) or the last commit (HEAD~1). The View menu's switches
//   hold the rest: side by side, wrapping, the whole file around the changes, and whitespace
//   changes (`git diff -w` while off), off unless saved on, since formatters own whitespace.
// - Review: previous/next change buttons in the file header, wrapping within
//   the file, drawn as double chevrons so they don't read as the find bar's
//   arrows one row below; a Viewed checkbox per file, remembered per repo and compare option (or commit, or pull request)
//   until the file's diff changes (its counts, or an untracked file's blob hash),
//   with viewed files dimmed and "n of N viewed" in the header. Ticking Viewed opens the
//   next file not viewed yet, wrapping to the top; unticking stays put.
// - Find in the open diff: Ctrl/Cmd+F, the file header's search button or the
//   find command opens a find box with a match count and previous/next (Enter,
//   Shift+Enter); matches are tinted, the current one stronger; Escape closes it.
// - Renames: the file list and the diffs keep git's rename detection (no
//   --no-renames), so a moved file says "from" its old path beside its name, with its real changes. A file
//   renamed while open stays open under its new name, and its comments mark and open it.
// - Side by side: once the diff itself is past 900px wide (about 1,270px for a panel with the
//   file list beside it) it shows the old lines on the left and the new on the right, paired
//   like the changed-word marks, with a switch in View that overrides the width until reload; a
//   selection and its comment stay on one side, and a before-side comment is labelled in
//   the old numbering. Each half is half the diff's width and cuts its long lines; a
//   sideways swipe, shift with the wheel, or the thumb under the diff scrolls both halves'
//   code together while the line numbers stay, and find and the change arrows scroll to
//   what they land on.
// - Wrap lines: a switch in View, on unless turned off, wraps a line too long for
//   the diff's width (each half's side by side) onto more lines of the same row, breaking after
//   a space, comma, semicolon or closing bracket where one leaves the line half full, else at the
//   edge; later lines keep the line's indent, its numbers stay on the first line, and nothing
//   scrolls sideways. One setting for this panel, tc-files' preview and every
//   copy of each, kept in Herdr's shared state. The rows are broken in the panel (wrapBreaks in
//   diff.js) rather than by the text layout, so selection, comments, find and the change arrows
//   keep counting rows; a wrapped row is that many terminal rows tall, and the row at the top of
//   the view stays there when wrapping or the width changes. A find match or change deep in a
//   line taller than the view scrolls to the line's start, since the list scrolls by whole rows.
// - A small square of it stands before each color the code names (shared/color-spots.js).
// - Width: a switch in the header, in View where the header has no room, takes a view between a readable width and the
//   whole panel, and is there only where the two differ (shared/width-switch.js). Reader starts readable, at
//   Docs' reading width. List starts at the full width; readable, its lines wrap at about 100 characters, one
//   column unless side by side is asked for in View, while the rows and their colors still run to the panel's
//   edge. Each view's choice is kept in Herdr's shared state, for the panel and a tab alike.
// - Open in tab: a header button opens the same panel as a tab of its own, on
//   the shown session and file (handed over through shared state, since a copy
//   with props would get its own localStorage); in a tab holding only this
//   panel it closes that tab. While a mod pane has focus, following focus keeps
//   the folder of the terminal focused before it.
// - Diff rows are as tall as a terminal row, following terminal_line_height,
//   instead of 1.8 times the font size. Each line-number column is as wide as the
//   file's longest number, not at least four digits, so short files don't push
//   their numbers right. In one column a line shows its old and new numbers in two
//   columns, as GitHub's unified diff does, so a removed line's old number doesn't
//   repeat a nearby new one; side by side, each side shows its own. A new file has no
//   old numbers and a deleted one no new numbers, so those draw one column, an empty
//   one too.
// - Hunk headers drop git's "@@ -12,7 +12,9 @@" numbers for an inset band whose text starts
//   where the code starts: "Show 23 lines" in the accent color, with the chevrons
//   (pointing in once open) in the number margin, then the function git names, in code. A file's
//   first lines have none when nothing is hidden over them. Clicking one shows
//   the unchanged lines between it and the hunk above,
//   read from the working tree file every compare option diffs against, right
//   under the header so a second click there hides them; a row after the last hunk
//   does the same for the file's end. The band lifts on hover and darkens while pressed, and
//   the lines show on the release over it. Open gaps stay open across a reload while
//   their hunk is still there, and reset when another file opens.
// - Small green text, like the counts, takes the theme's deeper green in light (shared/status.js).
// - Changed lines are tinted (added a step more, since the green reads darker), their changed
//   words stronger; a selected or hovered line keeps its tint under a neutral layer.
// - Plan button: the header's "Plan 7 of 12" opens the shown session's plan in Docs, with how many
//   of its checklist items are done, counted again when the file changes. The plan is the one the
//   session names with a `tc.plan=<path>` terminal label, else plan.md in the ~/docs folder named
//   for its branch, else the newest in ~/.claude/plans that names its checkout or branch (plan.js,
//   tested in plan.test.mjs). One that Docs doesn't list, in
//   another folder or on another machine, opens as a page in Files. No plan, no button.
// - Holding still: while a newly picked session loads, its sections keep the last
//   one's sizes; a reload of the open file keeps the line at the top of the view
//   in place when lines above it changed; session status marks sit in a fixed slot;
//   the file header's "3 of 27" and the find count keep the width of their longest
//   value, and the header's file count a width set by its length, so nothing beside
//   them shifts as digits tick; every count, total and "3 of 27" draws tabular
//   digits (shared/figures.js), so a ticking number's digits don't shift either.
// - Code draws in the terminal's font and weight (shared/code-font.js).
// - Look: the approved one, as Files has it, which is all in shared/look.js; the rows, text boxes, switches,
//   buttons and menus are the shared pieces that read it (shared/row.js, field.js, buttons.js, menu.js). The
//   open file's row has a clearly stronger fill than one under the pointer, and its name keeps its weight. The comment
//   box is a text box, sunk into the page, and a comment is a card. Bare in the layout's sheet (no border, corners
//   or fill); as a tab of its own, a filled background without
//   the old card's border. One text size, so a name and its details differ by color; empty,
//   loading and error lines sit in the slot of the first row of the list they stand in for, so
//   each starts and centers where that row would (shared/notice.js). Every icon and box has an
//   even size and every bar an even height inside its bottom line, since an odd one centers
//   half a pixel up and left; the prev and next file buttons are chevrons, which center where
//   the ‹ › glyphs sat 1px left. The header, the file header, the find bar and the comment box
//   are padded 6px, not Herdr's 14 or 10, so their chips, buttons and boxes share the edges
//   of the rows below; a file row's counts sit in right-aligned columns as wide as the
//   list's longest, so they line up down the list;
//   a pressed control takes the selected color, a press response that moves nothing.
//   A diff line's numbers sit 10px from the code, as in Herdr's changes mod, and
//   10px in from the edge; two number columns sit 10px apart.
// - debug-delay=<ms> (a command, below) is a test tool: it holds each file list, diff and
//   plan read that long so the loading state can be shot; debug-delay=0 ends it. Send
//   it while the panel shows: a hidden one drops it.
// - Commands for keys.json or `herdr-app do tc-changes.<command>`: next-session,
//   prev-session, next-file, prev-file, next-change, prev-change, toggle-viewed,
//   find, find=<text>, send, compare-branch, compare-uncommitted, compare-last,
//   toggle-whitespace, toggle-whole-file, toggle-split, toggle-wrap, toggle-wide, open-tab,
//   open-plan, open-files, toggle-gap=<n> (the nth row that
//   shows or hides lines, counting the end row; the click's keyboard path).
//   Every icon is in the list all our panels share (herdr-app/icons.mjs).
// - What isn't on GitHub yet: Unpushed among the compare choices is the commits no remote has, and nothing that's not in one.
// - Opened by a press on a row elsewhere, like one under Unpushed, the side's copy shows that folder and that change until its ×, the
//   same press again, or another session picked (shared/open-changes.js, `visit`). Such a press can be for one commit by itself, as
//   from the card of a line in Files, and then none of the compare choices is picked.
// - Open in Files: a file header button shows the file in tc-files, on the same
//   session, at the first line on screen (handed over through shared state); its
//   "Back to changes" hands the session and file back the same way. From a Changes
//   tab, Back focuses the tab again and puts the side panel back as it was.
// - An empty panel hides its "0 files" and "+0 −0".
// - An untracked file's lines count in the header's totals before it's opened, so they
//   match the sidebar's: up to 200 such files a refresh, each read once a visit and again
//   only when the folder watch reports it changed.
// - As the diff narrows, Open in Files and Find fold into a "More" menu, then the previous and next
//   file buttons go, then the word Viewed, so the file header's name keeps about 12 characters
//   (FILE_GIVE_WAY).
// - No commit box: agents make every commit, and the box's `git add -A` would have
//   swept another session's half-done work into it. The panel only shows changes.
// - A long name and the `name:lines` labels cut in the middle, and a folder at its start, so
//   siblings that differ only at the end read apart.
// - `herdr-app check` renders the first load only: its 500ms timer and command loop start
//   in a live window, so the check has no task left waiting to report as stranded.

import { View, div, svg } from "gpui-kit";
import {
  v_flex,
  h_flex,
  InputState,
  TextareaState,
  Textarea,
  ScrollHandle,
  v_virtual_list,
  VirtualListScrollHandle,
} from "gpui-base";
import {
  spaces,
  panes,
  exec,
  home,
  readTextFile,
  theme,
  settings,
  window,
  nextCommand,
  run,
  shared,
  props,
  layout,
  notify,
  checking,
} from "herdr";
import { focused, setShared, terminals } from "./shared/one-read.js";
import { soon } from "./shared/lists.js";
import {
  LIMITS,
  COMPARE,
  displayColumns,
  diffRows,
  changeOf,
  mark,
  colorRows,
  syntaxFor,
  hiddenReason,
  filterFiles,
  itemOf,
  rowSpans,
  rowsPerItem,
  rowBreaks,
  readWrap,
  WRAP_KEY,
  wrapText,
  cutLines,
  lineLabel,
  quoteRows,
  readOptions,
  OPTIONS_VERSION,
  diffFlags,
  changeStarts,
  stepChange,
  nextUnviewed,
  applyViewed,
  viewedSig,
  parseNameStatus,
  parseNumstat,
  splitRaw,
  changedFiles,
  defaultBranch,
  DEFAULT_BRANCH_REFS,
  DEFAULT_BRANCH_FORMAT,
  findMatches,
  drawnOffset,
  oldNumber,
  splitRows,
  splitSelection,
  splitSide,
  rowPitch,
  charWidth,
  lineNumberDigits,
  gutterWidth,
  numberColumns,
  withGaps,
  hunkLabel,
  closeRange,
  capLine,
  splitLines,
  lineView,
  followMarks,
  readsAs,
  gitSays,
} from "./diff.js";
import { Reader } from "./reader-view.js";
import { DIFF_FORMAT, isLink, shortNames, splitDiff } from "./reader.js";
import { rowText } from "./row-text.js";
import { CODE_LINE, lineShape } from "./shared/soft-marks.js";
import { isCss } from "./shared/color-spots.js";
import { GUESS_FILES, namesCheckout, planProgress, planCount } from "./plan.js";
import { earlier, giveBack, lendTo, reads, trying } from "./shared/carry-on.js";
import { caretInSight, setWords } from "./shared/caret-in-sight.js";
import { figures, figuresPx, lineCounts, lineCountsPx } from "./shared/figures.js";
import { called } from "./shared/session-name.js";
import { closeTab } from "./shared/close-tab.js";
import { compact, count, thousands } from "./shared/format.js";
import { codeBeside, codeFont, codeWords, codeWordsPx } from "./shared/code-font.js";
import { drawnPx, folderIn, forFont, textEm, textPx } from "./shared/lines.js";
import { failed, notice, quoted, trouble, withSign } from "./shared/notice.js";
import { pretty } from "./shared/pretty.js";
import { goingTo, iconPx, namedLines, programAt, tipNaming } from "./shared/session-line.js";
import {
  hung,
  iconButton,
  lowButton,
  sendWords,
  textButton,
  solidButton,
  switcher,
  switchPx,
  tickBox,
  iconSwitchPx,
} from "./shared/buttons.js";
import { pressed } from "./shared/counted.js";
import { Menu, MENU_BUTTON_PX } from "./shared/menu.js";
import { statusColor } from "./shared/status.js";
import {
  TEXT,
  ROW,
  BAR,
  BESIDE_AT,
  SIDE_WIDTH,
  SIDES_AT,
  listColumn,
  layoutAt,
  ICON,
  WORDS_TALL,
  dress,
  lookOf,
  nested,
  shortCorner,
  typeSize,
  textStyle,
  onSelected,
  buttonSide,
  distance,
  EDGE,
} from "./shared/look.js";
import { PANE_STRIP } from "./shared/folded.js";
import { row as listRow } from "./shared/row.js";
import { panelInSight } from "./shared/sidebar.js";
import { field } from "./shared/field.js";
import { findSteps } from "./shared/float-bar.js";
import { joinBoxes, keepBoxes } from "./shared/one-box.js";
import { offeredUndo } from "./shared/undo-time.js";
import { freeSecondOf, standing } from "./shared/two-versions.js";
import { isIn, lets, looksAtAll } from "./shared/word-net.js";
import { KeepTyping, OVERDUE_MS } from "./shared/keep-typing.js";
import { isDue, typesOn } from "./shared/typing-rest.js";
import { isWide, setWide, widens, widthRow } from "./shared/width-switch.js";
import { panelKeys, Motion, foldArrow, gapArrow, lights, swap } from "./shared/motion.js";
import { forChat } from "./shared/for-chat.js";
import { offersCopy } from "./shared/open-menu.js";
import { carryMarks, isOld, keptText, lineMover, linesNow, moverIn, readsLike, textOf } from "./line-now.js";
import { pullBase } from "./shared/pull-commits.js";
import { pullOf, samePull } from "./shared/pull-address.js";
import { reviewMessage } from "./review-message.js";
import {
  BUBBLE,
  CLOSE,
  LINE,
  MARK_IN,
  PAD,
  PENCIL,
  SIDE,
  TUCK,
  WORDS,
  WORDS_AT,
  commentBox,
  commentId,
  commentRow,
  markCorner,
  removedWords,
  tuckCorner,
} from "./shared/comments.js";
import {
  bothButton,
  bothFailed,
  chatAt,
  clearOldSends,
  deliver,
  heldTip,
  isHeld,
  isLate,
  onItsWay,
  waitsIn,
} from "./shared/deliver.js";
import { SEND_LIMIT } from "./shared/doc-answers.js";
import { PLAN_LABEL, labelPath } from "./shared/plan-file.js";
import { slash } from "./shared/doc-paths.js";
import { inDocs, openDoc } from "./shared/open-page.js";
import {
  machineOf,
  basename,
  isAgent,
  rootKey,
  savedRoots,
  resolveRoots,
  sessionList,
  SessionPicker,
  PICKER_FLOOR,
} from "./shared/sessions.js";
import { closeChange, leaveChange, openChange, shownChange } from "./shared/open-changes.js";
import { CHANGES_SENDING as SENDING, changesSending, nameTabPane, openedOn } from "./shared/panel-tab.js";
import { pastes } from "./shared/paste.js";
import { findKey, findKeys } from "./shared/shortcut.js";
import { copyButton } from "./shared/page.js";
import { pathTip } from "./shared/tip-face.js";
import { Tips, tipOn, tipRoom } from "./shared/tip.js";
import { HeldList } from "./shared/held-list.js";
import { watchedPath } from "./shared/watched-path.js";
import { Widths } from "./shared/widths.js";
import { BAR_ROOM, scrollBar, sideThumb } from "./shared/scroll-bar.js";
import { ROWS, bar } from "./shared/skeleton.js";
import { Waits, codeBars, rowBars } from "./shared/waits.js";
import { watchFolder } from "./shared/where.js";
import { factsLine } from "./shared/facts-line.js";
import { FACT_SPACE, FACT_GAP, spaced } from "./shared/spaced.js";

// No gap open, in a file's diff (or none yet).
const closedGaps = (path = null) => ({ path, base: null, old: [], keys: new Set() });

// A path under a root, without doubling the slash a root like "C:/" or "/" already ends in.
const under = (root, path) => `${root.endsWith("/") ? root : root + "/"}${path}`;
// The plan each session's branch had when a copy of this panel last looked, by `planWant`'s key.
const plansFound = (globalThis.tcPlansFound ??= new Map()),
  PLANS_KEPT = 100;
// A test tool: `herdr-app do tc-changes.debug-delay=3000` holds each file list, diff and plan
// read that long, so a screenshot can catch the loading state; `debug-delay=0` ends it.
const debugDelay = () => Number(localStorage.getItem("tc.debug.delay")) || 0;
const PLAN_MISSING = "Couldn't read the plan";
const PLAN_CHECK = 12;
// The file header's Viewed checkbox: 7px padding each side, the 14px box, a 5px gap, the word.
const viewedWidth = () => 2 * buttonSide.short + ICON + distance.icon + textPx("Viewed", TEXT);
// The room the file header's name keeps, about "main.test.js", before its buttons take any: they go
// in FILE_GIVE_WAY's order.
const NAME_KEEPS = 80;
// Opening the file and finding in it fold into one menu, then the steps to the next file go, since
// the list is right above them, and last the word Viewed, whose box alone reads as a stray control.
const FILE_GIVE_WAY = ["tools", "steps", "word"];
// Keeps the file header's path clear of the buttons beside it, which stand 2px apart.
const PATH_PAD = buttonSide.short;
// The least room a folder too long to fit whole gets after a name before it's dropped, about six
// characters: any less is a stub that says nothing.
const FOLDER_MIN = 40;
// The gap between a name and its folder.
const FOLDER_GAP = distance.next;
// A file's added and removed lines as its row in the list has them.
const rowCounts = ({ add, del }) => ({
  added: add > 0 ? `+${compact(add)}` : "",
  removed: del > 0 ? `−${compact(del)}` : "",
});
// Under this much room the file header's name cuts at the start, not the middle.
const NAME_TIGHT = 100;

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = (globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map());
// Every shown copy gets each command, so one that opens something acts only on the first in a
// second, which takes care of a double click too. The times are shared by every copy.
const tabToggle = (globalThis[Symbol.for("tc-changes.tabToggle")] ??= {});
const planCommand = (globalThis[Symbol.for("tc-changes.planCommand")] ??= {}),
  widthCommand = (globalThis[Symbol.for("tc-changes.widthCommand")] ??= {});
// One that flips a setting every copy shares only has to outlast the copies' turns, so a second press still counts.
const wrapCommand = (globalThis[Symbol.for("tc-changes.wrapCommand")] ??= {}),
  FLIP = 100;
function firstCopy(last, within = 1000) {
  if (Date.now() - (last.at ?? 0) < within) return false;
  last.at = Date.now();
  return true;
}

// A checkout nothing has been reported to change in is still compared in full this often.
const FULL_AGAIN = 60_000;
// How many files' diffs are kept until something changes, and the longest one worth keeping.
const DIFFS_KEPT = 40,
  DIFF_KEPT_MOST = 1_000_000;

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]),
    now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable =
      scan?.status?.code === 0 &&
      Date.now() < scan.pollAt &&
      (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async (cx) => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec(
            "git",
            [
              "--no-optional-locks",
              "-c",
              "core.fsmonitor=false",
              "status",
              "--porcelain=v1",
              "-z",
              "--no-renames",
              "--untracked-files=all",
            ],
            { cwd: root, on },
          );
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(),
            duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

// Herdr cuts a draw off after about this many milliseconds.
const DRAW_MOST = 50;

// A diff of more rows than this is measured for wrapping a few milliseconds at a time (`SLICE`), and at another width a moment
// after that settles, both in ms: all at once it takes longer than a draw may, and in the longest than Herdr lets anything run.
const WRAP_NOW = 700,
  WRAP_WAITS = 120,
  SLICE = 8;
const UNBROKEN = [];
// Where a row's line breaks, kept on the row.
function breaksOf(row, columns) {
  if (row.wraps?.columns !== columns)
    row.wraps = {
      columns,
      at: !columns || row.number === undefined ? UNBROKEN : rowBreaks(row, columns),
    };
  return row.wraps.at;
}
async function measured(rows, columns, cx) {
  let since = Date.now();
  for (const row of rows) {
    breaksOf(row, columns);
    if (Date.now() - since < SLICE) continue;
    await cx.sleep(1);
    since = Date.now();
  }
}

// Over the diff, the list shrinks to five rows while a file is open, so the diff gets the height. A
// longer list shows half of the next row, since one that ends between two looks like all there is.
const LIST_ROWS = 10,
  OPEN_LIST_ROWS = 5,
  FILTER_AFTER = 8;
// The room its parts took the last time, for the first draw after a start, before the files are known.
const LAYOUT_KEPT = "layout";
const lastLayout = () => {
  try {
    const kept = JSON.parse(localStorage.getItem(LAYOUT_KEPT));
    return Number.isFinite(kept?.listHeight) ? kept : null;
  } catch {
    return null;
  }
};
// What a look at a folder answers.
const asks = ({ compare, commit = null, pull = null, hideWhitespace }) =>
  `${compare} ${{ commit, pull }[compare] ?? ""} ${Boolean(hideWhitespace)}`;
const listHeight = (count, most) => (count <= most ? Math.max(count, 1) * ROW + 2 * EDGE : EDGE + (most + 0.5) * ROW);

// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie):
// the folder watch would see it, and every refresh would start the next one.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
// How the reload anchor compares rows: a hunk header by kind alone, since its numbers shift.
const rowKey = (row) => (row.kind === "@" ? "@" : row.kind + row.text);
const countLines = (text) => (text ? text.split("\n").length - Number(text.endsWith("\n")) : 0);
// How many untracked files a refresh counts the lines of; past these, a file's count arrives
// when it's opened. Each read stops at readTextFile's 1 MiB, about the sidebar's own bound.
const UNTRACKED_COUNTED = 200;
const TEXT_MOST = 1 << 20; // Where readTextFile stops too.

const BAR_IN = (BAR - 1 - ROW) / 2; // From Send to the edges of the row at the foot.
// Diff rows sit as close as the terminal's; characters were measured at 7px for 11px text.
const rowHeight = (size) => rowPitch(size, Number(settings().terminal_line_height) || 1);
// Kept clear at a wrapped line's right end, so its last characters don't sit under the scrollbar.
const WRAP_MARGIN = 10;
const ALONE = { above: false, below: false };
// How wide a diff is at its readable width: about 100 characters of code after its numbers, past which a
// line is hard to follow back to its start. It goes by the font alone, so it's the same for every file.
const codeCap = (size) => Math.round(116 * charWidth(size));
// Inline comments, in written px: each is the strip shared/comments.js draws, 5px under its line and 5px over the next, and
// shows up to CARD_LINES of its text. The comment box's field grows with its text from one line to BOX_ROWS, then
// scrolls. Its height is measured once drawn; BOX_HEIGHT is the empty box's, for the frame before that: a line, and a
// row of buttons 6px under it, or two of them (see boxNarrow).
const CARD_LINES = 12,
  INLINE_GAP = 10,
  INLINE_TOP = INLINE_GAP / 2,
  BOX_HEIGHT = PAD + LINE + 6 + ROW + TUCK,
  BOX_ROWS = 10,
  INLINE_MAX = 720;
// The least width that fits the box's lines label beside the copy icon.
const BOX_MIN_WIDTH = 300;
// A card's two buttons, side by side at the end of its line, the last one this far from its edge, as on a doc.
const CARD_BUTTON = 24,
  CARD_END = MARK_IN;
// How wide a card's words can be, `width` being its own: beside its lines and buttons, and with those on a line under them. They
// go there once the words are more than one line, since a column beside those would be empty but for its first line.
const cardRoom = (label, width) => {
  const whole = width - WORDS_AT - SIDE;
  return {
    whole,
    beside: whole - distance.groups - Math.ceil(textPx(label, TEXT)) - 8 - 2 * CARD_BUTTON - CARD_END + SIDE,
  };
};
const SEND_MOST = 174; // The most room the comments' Send gives who they go to.
// What the box's first line of buttons takes, a quiet button being 10px wider than its words on each side.
const COPY = "Copy lines", // Its icon's tooltip.
  KEPT = "Your new comment is kept",
  // What the box says in place of its lines once Add or Save is pressed with nothing in it.
  LACKS = { added: "Write a comment first", edited: "It's empty" },
  px = (words) => Math.ceil(textPx(words, TEXT)),
  copiedWords = (n) => `Copied ${count(n, "line", "lines")}`;
const boxButtons = () => px("Cancel") + 20 + 2 + 72;
// A removed comment's strip: which one it was, then a 24px Undo button 8px after it.
const REMOVED_HEIGHT = 2 * PAD + LINE,
  UNDO_GAP = distance.next,
  undoPx = () => Math.ceil(textPx("Undo", TEXT)) + 20;
// How wide those words draw in a place `width` wide, cut to leave Undo its room and keep it left of
// where the x was. Set rather than left to the layout, since a press finds Undo by where it sits.
const removedPx = (c, width) =>
  Math.max(
    0,
    Math.min(
      Math.ceil(textPx(removedWords(c.text), WORDS)) + 4,
      width - WORDS_AT - UNDO_GAP - undoPx() - CARD_BUTTON - CARD_END,
    ),
  );
// The line under a comment too long to show whole, as on a doc.
const wholeWords = (whole) => (whole ? "Show less" : "Show more");
// Whether that button needs a line of its own: in a narrow card it would push Edit and Remove past the card's edge.
const ownLine = (label, width) =>
  px(wholeWords(false)) + 8 + textPx(label, TEXT) + 8 + 2 * CARD_BUTTON > width - WORDS_AT - CARD_END;
const cardHeight = ({ lines, stacked, own }) =>
  INLINE_GAP + 2 * PAD + (lines.length + (own ? 1 : 0) + (stacked ? 1 : 0)) * LINE;
// What a card and the box call their lines: "Line 41", "Lines 41–43", "Old lines 3–5". The label
// sent to the agent keeps its own wording; this is only how the panel shows it.
const linesText = (label) => {
  const [, span, note] = /^(\S+)\s*(?:\((.*)\))?$/.exec(label) ?? [null, label, ""];
  const many = span.includes("-"),
    old = /old numbering/.test(note ?? "");
  const words = `${old ? "Old l" : "L"}ine${many ? "s" : ""} ${span.replace("-", "–")}`;
  return /removed/.test(note ?? "") ? `${words}, removed` : words;
};
// `items` with a removed comment back in, right after the last of those that were ahead of it.
const putBack = (items, { c, before }) => {
  const at = items.reduce((at, item, i) => (before.includes(item.c.id) ? i + 1 : at), 0);
  return [...items.slice(0, at), { c, removed: true }, ...items.slice(at)];
};
// Which file and lines a comment is about, in the list at the foot: "cart.js", then "line 4".
const commentPlace = (c) => spaced(basename(c.path), linesText(c.lines).toLowerCase());
// A Changes tab's last width, which a new tab starts from, so it draws its layout from the
// first frame instead of one frame of the one-column stack before its size is known.
const TAB_WIDTH = "tc-changes.tabWidth";
// What "Open in tab" hands the new tab's copy: it reads this once when it starts.
const HANDOFF = "tc-changes.handoff";
// What "Open in Files" leaves for tc-files, which reads it once.
const FILES_HANDOFF = "tc-files.open";
// What tc-files' "Back to changes" leaves: the session and file to show again.
const BACK_HANDOFF = "tc-changes.back";

// Where the diff starts: where HEAD (the commit `head`) left the default branch, or HEAD itself.
// `memo` holds the last answer, reused while HEAD and that branch's commit stay put, so a
// reload that only saw files change runs one git call here instead of three.
async function branchBase(git, head, memo) {
  const listed = await git(["for-each-ref", `--format=${DEFAULT_BRANCH_FORMAT}`, ...DEFAULT_BRANCH_REFS]);
  const branch = listed.code === 0 ? defaultBranch(listed.stdout) : null;
  if (!branch) return { sha: head, ahead: 0 };
  const key = `${head} ${branch.name} ${branch.sha}`;
  if (memo.key === key) return memo.base;
  const merged = await git(["merge-base", head, branch.sha]);
  const sha = merged.code === 0 ? merged.stdout.trim() : head;
  let base = { sha, ahead: 0 };
  if (sha !== head) {
    const count = await git(["rev-list", "--count", `${sha}..${head}`]);
    base = { sha, ref: branch.name, ahead: Number(count.stdout.trim()) || 0 };
  }
  if (merged.code === 0) Object.assign(memo, { key, base });
  return base;
}

// Git's empty tree, for the last-commit view of a repo's first commit (SHA-1 repos).
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

// The commits no remote has: { sha, to, ahead }, from where they start `to` the commit they end at, so what's not in a commit isn't in it.
// The sidebar counts them the same way (toPush in herdr-app/badge.mjs). They start at several after a merge, and a diff from any one of
// those would show work that's on GitHub already, so it's from the tree those make together.
async function unpushedBase(git, head, memo) {
  const [listed, tracks] = await Promise.all([
    git(["rev-list", "--boundary", "HEAD", "--not", "--remotes"]),
    git(["for-each-ref", "--format=%(HEAD)%(upstream:track)", "refs/heads"]),
  ]);
  if (listed.code !== 0) throw new Error(gitSays(listed.stderr));
  const found = listed.stdout.split(/\r?\n/).filter(Boolean),
    starts = found.filter((sha) => sha.startsWith("-")).map((sha) => sha.slice(1)),
    ahead = found.length - starts.length;
  if (!ahead) return { sha: head, to: head, ahead };
  if (tracks.stdout.split(/\r?\n/).includes("*[gone]")) return { sha: head, to: head, ahead: 0, why: "gone" };
  if (starts.length === 1) return { sha: starts[0], to: head, ahead };
  if (!starts.length) {
    // Nothing of it is on a remote, or there is none to be on.
    const remotes = await git(["remote"]);
    return remotes.stdout.trim()
      ? { sha: EMPTY_TREE, to: head, ahead }
      : { sha: head, to: head, ahead: 0, why: "alone" };
  }
  const key = `${head} ${starts}`;
  if (memo.startsKey !== key) {
    const own = await git(["merge-base", "--independent", ...starts]),
      tips = own.stdout.trim().split(/\s+/);
    memo.start = tips.length === 1 ? tips[0] : ((await treeOf(git, tips)) ?? (await branchBase(git, head, memo)).sha);
    memo.startsKey = key;
  }
  return { sha: memo.start, to: head, ahead };
}
// The tree several commits make together, or null from a Git before 2.38. Each but the last is written as a commit no branch has, since
// only commits can be merged, and Git clears those away by itself. One with a conflict still gives the tree, with both sides of it.
async function treeOf(git, [first, ...rest]) {
  let from = first,
    tree = null;
  for (const [i, tip] of rest.entries()) {
    const made = await git(["merge-tree", "--write-tree", from, tip]);
    tree = /^[0-9a-f]{40,}/.exec(made.stdout)?.[0] ?? null;
    if (!tree || i === rest.length - 1) break;
    const joined = await git([
      ...["-c", "user.name=herdr", "-c", "user.email=herdr", "commit-tree", tree],
      ...["-p", from, "-p", tip, "-m", "joined"],
    ]);
    if (joined.code !== 0) return null;
    from = joined.stdout.trim();
  }
  return tree;
}

// What the diff runs against, by the Compare option.
// GitHub is asked again this often while a pull request is up, so a push to it shows within a few minutes.
const PULL_AGAIN = 2 * 60000,
  FETCH_MOST = 3 * 60000, // A big repo on a slow line.
  GH_MOST = 4 * 60000; // Long enough to renew your sign-in, since one stopped halfway signs you out.
async function pullOn(git, gh, link, memo) {
  const known = memo.pull?.link === link ? memo.pull : null;
  if (known && Date.now() - known.at < PULL_AGAIN) return known.base;
  let base;
  try {
    base = await pullBase(git, gh, pullOf(link), known?.base);
  } catch (error) {
    if (!known) throw error;
    base = known.base; // Offline for a while: what's here still stands.
  }
  memo.pull = { link, at: Date.now(), base };
  return base;
}
async function compareBase({ git, fetching, gh }, { compare, commit = null, pull = null }, head, memo) {
  if (compare === "pull") return pullOn(fetching, gh, pull, memo);
  if (compare === "branch") return branchBase(git, head, memo);
  if (compare === "unpushed") return unpushedBase(git, head, memo);
  if (compare === "uncommitted") return { sha: "HEAD" };
  const one = compare === "commit" ? commit : "HEAD",
    parent = await git(["rev-parse", "--verify", "--quiet", `${one}~1^{commit}`]);
  return { sha: parent.code === 0 ? `${one}~1` : EMPTY_TREE, ...(compare === "commit" && { to: commit }) };
}

const COMPARE_LABELS = { branch: "Branch", unpushed: "Unpushed", uncommitted: "Uncommitted", last: "Last commit" };
// One commit by its name, which only a press elsewhere asks for, like the card of a line in Files. None of those choices is it.
// Nor is a pull request, which is compared as it is on GitHub whatever is checked out here.
const PRESSED = { commit: "One commit", pull: "Pull request" };
const canShow = ({ compare = null, commit = null, pull = null }) =>
  COMPARE.includes(compare) ||
  (compare === "commit" && /^[0-9a-f]{7,64}$/.test(commit ?? "")) ||
  (compare === "pull" && pullOf(pull) !== null);
const COMPARE_TIPS = { unpushed: "Commits that aren't on GitHub yet" };
const readTicks = (key) => {
  try {
    return JSON.parse((key && localStorage.getItem(key)) ?? "{}") ?? {};
  } catch {
    return {};
  }
};
const withDraft = (list, id, draft) => [...list.filter((d) => d.id !== id), ...(draft ? [draft] : [])];
const staysOn = ({ cwd, on, target = undefined }) => ({ folder: cwd, on, target });
// The file and line a press asked for, as the next load opens it, or null.
const wantedBy = (from) => (from?.path ? { path: from.path, line: from.line ?? null, revealed: true } : null);
// What a diff goes between: from `sha` to the files as they are, or to the commit it ends at.
const between = (base) => (base ? [base.sha, ...(base.to ? [base.to] : [])] : []);
// The two ways to see a change: to read what it is, or go through its lines. A session keeps the one
// last used for it, in Herdr's shared state. Only List is stored, since Reader is what Changes opens in.
const VIEWS = [
  { id: "reader", label: "Reader", icon: "mods/tc-changes/book-open.svg" },
  { id: "list", label: "List", icon: "mods/tc-changes/list.svg" },
];
const VIEW_KEY = "tc-changes.lists";
// The gap between the header's parts.
const HEADER_GAP = distance.next;
// What Branch shows, from the header's "vs main" and "2 commits".
const sinceTip = (baseLabel) => `Everything since ${baseLabel.slice(3).replace(FACT_SPACE, ", ")}`;
// Fits "Whitespace changes" beside its switch, and with the compare choices in it, "Branch" beside
// "origin/main, 12 commits".
const VIEW_WIDTH = 220,
  MERGED_WIDTH = 264;
// Fits "Find in changes" beside "Ctrl+F", and no more: it opens leftward from a button 194px in at the
// panel's narrowest, and a wider one ran off the edge.
const FILE_MENU_WIDTH = 180;
// What leaves the header as the panel narrows, first to last. The base and the totals only repeat
// what Branch's tooltip and the rows say. Then the compare choices move into the View menu, whose
// button names the picked one, so it's always in sight; the plan's count goes, and last its button,
// to a row of the same menu. Reader and List turn into icons first, and go there last of all. The
// readouts go as soon as the session's name would cut.
const GIVE_WAY = ["base", "totals", "count", "compare", "planCount", "viewWords", "plan", "view"],
  READOUTS = ["base", "totals", "count", "planCount"];
// Why nothing counts as unpushed, where it isn't that all of it is there.
const UNPUSHED_NONE = {
  alone: "This repo isn't on GitHub",
  gone: "This branch is gone from GitHub, as it is once it's merged",
};
const EMPTY_TEXT = {
  branch: "No changes on this branch",
  unpushed: "Every commit here is on GitHub",
  uncommitted: "No uncommitted changes",
  last: "The last commit changed no files",
  commit: "This commit changed no files",
  pull: "This pull request changes no files",
};
// Where else to look when there's nothing in the picked one.
const EMPTY_WAY = {
  branch: ["last", "See the last commit"],
  unpushed: ["uncommitted", "See uncommitted changes"],
  uncommitted: ["last", "See the last commit"],
  last: ["branch", "See the whole branch"],
};
const NO_REPO = "no repository"; // Not an error: what's said of it is in `noRepoText`.

// Where plans live on this computer, and a file's folder.
const planDir = () => `${home().replace(/[\\/]+$/, "")}/.claude/plans`;
const dirname = (path) => path.replace(/[\\/][^\\/]*$/, "");

// The plan files on a machine, newest first, with a checksum of each from sh. Mods can list a folder but not read its
// files' times, so a shell sorts them: cmd here on Windows (a drive-letter home, since
// os.platform() doesn't say win32 here), sh on Unix and remote machines.
async function planFiles(on) {
  if (!on && /^[a-z]:[\\/]/i.test(home())) {
    const dir = planDir().replace(/\//g, "\\");
    const r = await exec("cmd", ["/d", "/c", "dir", "/b", "/o-d", "/a-d", `${dir}\\*.md`]);
    return r.code === 0
      ? r.stdout
          .split(/\r?\n/)
          .filter(Boolean)
          .map((name) => ({ path: `${dir}\\${name}` }))
      : [];
  }
  const r = await exec(
    "sh",
    [
      "-c",
      'cd "$HOME/.claude/plans" 2>/dev/null && pwd && ls -t -- *.md 2>/dev/null && echo / && cksum -- *.md 2>/dev/null',
    ],
    { on },
  );
  const [dir, ...rest] = r.stdout.split("\n").filter(Boolean),
    end = rest.indexOf("/"),
    sums = new Map();
  for (const line of end < 0 ? [] : rest.slice(end + 1)) {
    const m = /^(\d+ \d+) (.*)$/.exec(line);
    if (m) sums.set(m[2], m[1]);
  }
  return dir
    ? rest.slice(0, end < 0 ? rest.length : end).map((name) => ({ path: `${dir}/${name}`, sum: sums.get(name) }))
    : [];
}

// The plan in a task's own folder, which is named for the last part of its branch, with its
// full path, or null. Another machine's home is only known to its shell.
async function taskPlan(path, on) {
  if (!on) {
    const file = labelPath(path, home()),
      text = await readTextFile(file).catch(() => null);
    return text == null ? null : { path: file, text };
  }
  const r = await exec(
    "sh",
    ["-c", '[ -f "$HOME/$1" ] && printf "%s\\n" "$HOME/$1" && cat -- "$HOME/$1"', "plan", path.slice(2)],
    { on },
  ).catch(() => null);
  if (r?.code !== 0) return null;
  const end = r.stdout.indexOf("\n");
  return { path: r.stdout.slice(0, end), text: r.stdout.slice(end + 1) };
}

const GUESS_TIP = "A guess from its branch or folder, since this session didn't say which plan it has";

const HIDDEN_TEXT = { lockfile: "Lockfile changes are hidden", generated: "Generated file changes are hidden" };

// What the stepping commands do in Reader.
const READER_STEPS = {
  "next-file": (reader) => reader.stepFile(1),
  "prev-file": (reader) => reader.stepFile(-1),
  "next-change": (reader) => reader.stepChange(1),
  "prev-change": (reader) => reader.stepChange(-1),
  "toggle-viewed": (reader, cx) => reader.viewedNext(cx),
};

// The side a selection's lines are on, kept through a look at one column too, where they still have that side's numbers.
const sideOf = (sel) => sel.side ?? sel.whole?.side;

// What's typed stays through a reload. In the net under it (word-net.js) each goes by the id of its draft, which its comment has too, or of the comment
// it's an edit of (`edit`), and a second version's begins with that one's.
const isOf = (its) => (one) => Boolean(one?.id?.startsWith(its));
export const keeps = new KeepTyping("tc-changes", {
  net: {
    has: ({ drafts }) => Boolean(drafts),
    kept: ({ drafts, pending, id, edit }) => {
      const all = shared(drafts) ?? [],
        comments = shared(pending) ?? [],
        ids = [id, edit].filter(Boolean),
        isIts = (one) => ids.some((id) => isOf(id)(one));
      return [
        ...all.filter(isIts).map(({ words }) => words),
        ...all.filter((one) => isIts(one) || isIts(one.edit)).map((one) => one.edit?.text ?? ""),
        ...comments.filter(isIts).map(({ text }) => text),
      ];
    },
    puts: ({ drafts, pending, id, edit, on }, words) => {
      const list = shared(drafts) ?? [],
        its = edit ?? id,
        had = list.find((one) => one.id === its && !one.edit && one.words.trim() && isIn([words], one.words)), // Yours went on from there.
        isFree = (id) => ![...list, ...(shared(pending) ?? [])].some((one) => one.id === id),
        as = had || isFree(its) ? its : freeSecondOf(its, isFree);
      setShared(drafts, withDraft(list, as, { id: as, words, on: had?.on ?? on, edit: null }));
    },
  },
});
const DRAFT_RESTS = 500; // How long typing rests before it's kept as a draft too, in ms, as in Docs.

const CODE = {}; // Tells a copy made by this code from one before an update.
const GOES_ON_MS = 10_000; // How long the copies before an update are held for one with no folder yet.

// The comments with `id` saying `text`, and what it says from then on. `had` is what it said as the edit began: where another copy has put other
// words there since, both stay, and yours are a comment of their own beside it.
function reworded(list, id, had, text) {
  const there = list.find((c) => c.id === id),
    stands = standing(had ?? there.text, text, there.text),
    { goes: _goes, went: _went, ...its } = there,
    own =
      stands === null
        ? { ...its, id: freeSecondOf(id, (id) => !list.some((c) => c.id === id)), text }
        : { ...there, text: stands };
  return { own, list: list.flatMap((c) => (c !== there ? [c] : stands === null ? [c, own] : [own])) };
}

export default class Changes extends View {
  init(_props, cx) {
    void clearOldSends(cx);
    this.motion = new Motion();
    this.waits = { page: new Waits(), list: new Waits(), diff: new Waits() };
    this.lacks = null; // The comment or the lines whose button was pressed with nothing written.
    this.noSession = null; // The comments Send was pressed for with no session to go to, as their key.
    this.reads = null; // The file whose changes are being read since it was picked, as { path, context }.
    this.still = new HeldList();
    this.codeFont = codeFont();
    this.files = [];
    this.rows = [];
    this.numberColumns = numberColumns([]);
    this.longest = 0;
    this.longestCode = 0;
    this.gutterChars = 1;
    this.handle = cx.focus_handle();
    this.roots = savedRoots();
    this.picker = new SessionPicker(cx);
    this.viewMenu = new Menu("view-menu", cx);
    this.fileMenu = new Menu("file-menu", cx);
    this.pinned = null;
    this.sel = null;
    this.draft = "";
    this.base = null;
    this.head = ""; // The last commit here, as of the last look.
    this.oldAt = ""; // The commit it starts from, by a name that stays that one's.
    // The id of the pending comment open in the box for editing, and the selection and draft the box
    // held before, which come back once the edit is saved or cancelled.
    this.editing = null;
    this.stash = null;
    this.boxHeight = null;
    // What's typed here is kept as a draft beside the finished comments (keepDraft): its id there, when it was last typed in
    // since it was kept (and first, `typedSince`), the lines it's on, and whether it still has to be put back on them.
    this.typedId = null;
    this.nextId = null;
    this.typedAt = this.typedSince = 0;
    this.wordsOn = null;
    this.comesBack = false;
    this.kept = null;
    this.mine = false;
    this.restored = false;
    this.outgoing = new Set(); // The sends this copy waits on, by their comments' key.
    this.drawn = 0;
    this.quiet = false;
    this.behind = new Map(); // What the next one from the same place goes right behind.
    this.filter = "";
    this.narrowed = new Map();
    this.revealed = new Set();
    this.whole = new Set();
    this.commentLines = new Map();
    this.gaps = closedGaps();
    this.diffScroll = VirtualListScrollHandle.new();
    this.acrossDiff = ScrollHandle.new();
    this.commentsScroll = ScrollHandle.new();
    this.fileScroll = VirtualListScrollHandle.new();
    const visit = this.visit();
    this.visitAt = visit?.at ?? null;
    this.options = this.optionsOf(visit);
    this.lent = false; // Whether a tab compares as what it was opened from did, which isn't saved until you pick one there.
    this.staysOn = null; // The folder a press opened a tab on, as { folder, on, target }, which it stays on until you pick another there.
    this.wantOpen = wantedBy(visit); // A press can be what makes this copy.
    this.layout = lastLayout();
    this.plan = null;
    this.reader = new Reader(this);
    this.code = CODE;
    this.isSide = props()?.bare === true;
    this.began = Date.now();
    this.goesOn = checking() ? [] : earlier("changes", this).filter(({ code }) => code !== CODE); // Those an update puts this one in the place of.
    this.wantLine = null;
    this.width = shared(this.widthKey()) ?? 0;
    this.widening = new Widths();
    this.wasColumned = this.columned();
    this.frameWidth = 0;
    this.splitOverride = null;
    this.split = false;
    this.diffX = 0;
    this.diffXPath = null;
    this.thumbDrag = null;
    this.cells = [];
    this.cellAt = [];
    // A tab copy shares the sidebar's storage only with null props, so the session and file come through shared state.
    const handoff = shared(HANDOFF);
    if (handoff && Date.now() - handoff.at < 10000) {
      setShared(HANDOFF, null);
      this.pinned = handoff.pinned ?? null;
      this.lastFocus = handoff.location ?? null;
      this.wantOpen = handoff.open ? { path: handoff.open, line: handoff.line, revealed: handoff.revealed } : null;
      if (handoff.view) this.looseView = handoff.view;
      this.borrow(handoff);
      if (handoff.compare) this.staysOn = staysOn(handoff.location);
    } else if (props()?.bare !== true) {
      const from = openedOn("tc-changes");
      this.lastFocus = from && { cwd: from.cwd, on: from.on, target: from.target };
      this.wantOpen = wantedBy(from);
      this.borrow(from ?? {});
      if (from?.compare) this.staysOn = staysOn(from);
    }
    // Pending comments start folded to their header row, so the list doesn't take the diff's height.
    this.commentsOpen = false;
    // Where the diff's rows sit with the inline comments and the comment box under their lines,
    // from the last draw, so a press between draws finds the row the pointer is on.
    this.inline = { cards: new Map(), box: null, spans: rowSpans(0, 1), rows: null };
    this.pathsKept = new WeakMap();
    // Each comment's marks as this panel last placed or saw them, by id. Stored marks that differ
    // were moved by another panel on the same list, against a diff this panel never drew.
    this.placedMarks = new Map();
    this.unkept = []; // Drafts that couldn't be written, as { key, id, draft }.
    joinBoxes(this); // Not before those: with this stopped halfway it's asked all the same.
    this.viewedTo = null; // The commit the diff on screen ends at, which its lines count in. Null is the files as they are.
    this.viewedText = null; // The words of the open file, where those are the files as they are and the panel read them.
    // Where each comment is on the diff on screen, as { marks, lines }, by its id. One written on a commit's lines keeps those numbers
    // for good, and each copy finds it from them, since another copy can show another commit.
    this.places = new Map();
    this.sought = new Set(); // Those looked for since, and not found.
    this.moves = null; // Where lines counted in another commit went, for that diff (movesTo).
    this.pullAt = undefined; // The pull request `root` was read for.
    // Comments removed here that Undo can still bring back, oldest first, as { c, before, key, from }:
    // `before` is the ids of the comments ahead of it, which place it again whatever else was removed
    // or brought back, and `from` is "card" or "list", since Undo shows where it was removed.
    this.removed = [];
    this.comment = TextareaState.new({ placeholder: "Comment on these lines" });
    this.comment.set_auto_grow(1, BOX_ROWS);
    this.comment.on("change", (_e, cx) => {
      keeps.hears(this.comment, this.inNet);
      caretInSight(this.comment, cx);
      const hadDraft = Boolean(this.draft.trim()),
        words = this.comment.value();
      if (words === this.draft) return;
      this.draft = words;
      ({ typed: this.typedAt, since: this.typedSince } = typesOn({ typed: this.typedAt, since: this.typedSince }));
      if (hadDraft !== Boolean(this.draft.trim())) cx.notify();
    });
    // The field sends submit on every Enter, after putting in the new line; only Ctrl/Cmd+Enter
    // (secondary) adds or saves.
    this.comment.on("submit", (e, cx) => {
      if (e?.secondary) this.submitBox(cx);
    });
    const isOpen = () => Boolean(this.root),
      place = () =>
        isOpen() && {
          drafts: this.draftsKey(),
          pending: this.commentsKey(),
          on: this.wordsOn ?? this.linesPicked(),
          id: this.idNow(),
          edit: this.editing,
        };
    this.inNet = {
      place,
      isOpen,
      isDone: () => false,
      had: () => this.draft,
      keeps: () => {
        this.draft = this.comment.value();
        this.settleDraft();
      },
    };
    keeps.watches(this.comment, this.inNet);
    const typing = (input, box) =>
      keeps.on(
        input,
        () => ({
          box,
          pinned: this.pinned,
          lastFocus: this.lastFocus,
          path: this.open,
          revealed: this.revealed.has(this.open),
          gaps: this.gaps,
          lent: this.lent ? this.options : null,
          staysOn: this.staysOn,
          viewedTo: this.viewedTo,
          lines: this.linesOf(this.sel),
          editing: this.editing,
          editedWas: this.editedWas,
          stash: this.stash && { lines: this.linesOf(this.stash.sel), draft: this.stash.draft },
          draft: this.draft,
          typedId: this.typedId,
          kept: this.kept,
          on: this.typedNow()?.on ?? null,
          query: this.query,
          findAt: this.findAt,
          root: this.root,
          machine: this.on,
          pullAt: this.pullAt,
          ...(box === "comment" && place()),
        }),
        box === "comment" ? this.inNet : null,
      );
    this.comment.on("focus", (_e, cx) => {
      caretInSight(this.comment, cx);
      this.commenting = true;
      typing(this.comment, "comment");
      cx.notify();
    });
    this.comment.on("blur", (_e, cx) => {
      this.commenting = false;
      keeps.off(this.comment);
      this.keepDraft();
      cx.notify();
    });
    this.query = "";
    this.matches = [];
    this.matchesByRow = new Map();
    this.findAt = -1;
    this.findInput = InputState.new({ placeholder: "Find in changes" });
    this.findInput.on("change", (_e, cx) => {
      this.setQuery(this.findInput.value());
      cx.notify();
    });
    this.findInput.on("submit", (e, cx) => {
      this.stepFind(e?.shift ? -1 : 1);
      cx.notify();
    });
    this.findInput.on("focus", (_e, cx) => {
      this.finding = true;
      typing(this.findInput, "find");
      cx.notify();
    });
    this.findInput.on("blur", (_e, cx) => {
      this.finding = false;
      keeps.off(this.findInput);
      cx.notify();
    });
    this.filterInput = InputState.new({ placeholder: "Filter files" });
    this.filterInput.on("change", (_e, cx) => {
      this.filter = this.filterInput.value();
      cx.notify();
    });
    this.filterInput.on("focus", (_e, cx) => {
      this.filtering = true;
      typing(this.filterInput, "filter");
      cx.notify();
    });
    this.filterInput.on("blur", (_e, cx) => {
      this.filtering = false;
      keeps.off(this.filterInput);
      cx.notify();
    });
    this.isLooking = false;
    this.focusInput = InputState.new({ placeholder: "Find, like “reconnect”" });
    this.focusInput.on("change", (_e, cx) => this.reader.look(this.focusInput.value(), cx));
    this.focusInput.on("focus", (_e, cx) => {
      keeps.on(this.focusInput, () => false);
      this.isLooking = true;
      cx.notify();
    });
    this.focusInput.on("blur", (_e, cx) => {
      keeps.off(this.focusInput);
      this.isLooking = false;
      cx.notify();
    });
    this.wasTyping = checking() ? null : keeps.back();
    if (this.wasTyping && keeps.mine(this.wasTyping)) this.comeBack(this.wasTyping.was);
    if (this.wasTyping) cx.timer.after(OVERDUE_MS + 100, (cx) => this.typeOn(cx)); // Nothing draws it while a load hangs.
    soon(cx, (cx) => this.refresh(cx));
    // herdr-app check tears the view down after its first render and reports a timer or
    // command loop still waiting as stranded, so a check renders the first load only.
    if (checking()) return;
    cx.timer.every(500, (cx) => {
      resolveRoots(this, cx);
      this.refreshIfDue(cx);
      this.pollPlan(cx);
      this.nameTabPane();
      this.picker.menu.closeIfLeft(cx);
      this.viewMenu.closeIfLeft(cx);
      this.fileMenu.closeIfLeft(cx);
      if (this.followDraft()) cx.notify();
      if (keeps.looks()) cx.notify();
      if (this.view() === "reader") this.reader.report.look(cx);
      this.renewSends();
      if (this.bringBack()) cx.notify();
      if (
        this.boxMoved() ||
        this.sending !== this.drawnSending ||
        this.lateComments().length !== this.drawnLate ||
        (this.view() === "reader" && this.reader.moved())
      )
        cx.notify();
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = String(await nextCommand()).replace(/^tc-changes\./, "");
        // One that fails ends only itself, or the panel would hear no other until it's opened again.
        try {
          this.hear(command, cx);
        } catch (e) {
          console.log(`tc-changes: ${command} failed: ${e?.message ?? e}`);
        }
        cx.notify();
      }
    });
  }
  hear(command, cx) {
    if (command === "next-session") this.step(1, cx);
    else if (command === "prev-session") this.step(-1, cx);
    else if (command === "view-reader") this.toReader(cx);
    else if (command === "view-list") this.showView("list", cx);
    else if (this.view() === "reader" && READER_STEPS[command]) READER_STEPS[command](this.reader, cx);
    else if (command === "next-file") this.stepFile(1, cx);
    else if (command === "prev-file") this.stepFile(-1, cx);
    else if (command === "next-change") this.stepChange(1);
    else if (command === "prev-change") this.stepChange(-1);
    else if (command === "toggle-viewed") this.toggleViewed(cx);
    else if (command === "find") this.openFind(undefined, cx);
    else if (command.startsWith("find=")) this.openFind(command.slice(5), cx);
    else if (command === "send") this.send(cx);
    else if (command.startsWith("compare-") && COMPARE.includes(command.slice(8)))
      this.setOption("compare", command.slice(8), cx);
    else if (command === "toggle-whitespace") this.setOption("hideWhitespace", !this.options.hideWhitespace, cx);
    else if (command === "toggle-whole-file") this.setOption("wholeFile", !this.options.wholeFile, cx);
    else if (command === "toggle-split") this.toggleSplit();
    else if (command === "toggle-wrap") {
      if (firstCopy(wrapCommand, FLIP)) this.toggleWrap();
    } else if (command === "toggle-wide") {
      if (this.canWiden() && firstCopy(widthCommand, FLIP)) this.pickWide(!this.wide());
    } else if (command === "open-tab") this.toggleTab();
    // A copy with no plan to open leaves the turn to one that has it.
    else if (command === "open-plan") {
      if (this.plan?.path && !this.plan.error && firstCopy(planCommand)) this.openPlan();
    } else if (command === "open-files") {
      if (this.view() === "list") this.openInFiles(cx);
    } else if (command.startsWith("toggle-gap="))
      this.toggleGap(this.rows.filter((row) => row.gap)[Number(command.slice(11)) - 1]?.gap);
    else if (command.startsWith("debug-delay="))
      localStorage.setItem("tc.debug.delay", String(Number(command.slice(12)) || 0));
  }

  // What a press on a row elsewhere opened here (shared/open-changes.js), or null while this follows the session you're in. Only the
  // side's copy, since that's the one it opened.
  visit() {
    return props()?.bare === true ? shownChange() : null;
  }
  // As saved, but comparing as that press asked, which is never saved.
  optionsOf(visit) {
    const saved = readOptions(localStorage.getItem("options"));
    return visit && canShow(visit)
      ? { ...saved, compare: visit.compare, commit: visit.commit, pull: visit.pull }
      : saved;
  }
  borrow({ compare = undefined, commit = undefined, pull = undefined }) {
    if (!canShow({ compare, commit, pull })) return;
    this.lent = true;
    this.options = { ...this.options, compare, commit, pull };
  }
  // Another press, or the end of one. The folder it's in is `location`'s, so this is about what of it shows.
  followVisit(cx) {
    const visit = this.visit(),
      at = visit?.at ?? null;
    if (at === this.visitAt) return;
    this.visitAt = at;
    this.giveWhole();
    const options = this.optionsOf(visit),
      sameFolder = this.key() === this.context?.key,
      changed = asks(options) !== asks(this.options);
    if (changed) this.options = options;
    if (visit?.path) this.wantOpen = wantedBy(visit);
    // The same change again, which opens in Reader whatever this was left in.
    if (this.key() === this.context?.key && this.view() === "reader") {
      if (this.typedAt) this.settleDraft();
      this.leaveLines();
    }
    // A new folder's load starts in this same draw.
    if (sameFolder && (changed || this.wantOpen)) this.refresh(cx, true);
  }

  widthKey() {
    return props()?.bare === true ? SIDE_WIDTH : TAB_WIDTH;
  }

  // The folder shown: the pinned session's, else the focused pane's.
  // Herdr copies every space, pane and terminal each time it's asked for them, and a draw wants this a dozen times, so
  // one draw asks once (`asked`). A draw Herdr cuts off never clears it, so it's only good for as long as a draw may take.
  location() {
    const asked = this.asked;
    if (!asked || Date.now() - asked.at > DRAW_MOST) return this.findLocation();
    if (!asked.here || asked.pinned !== this.pinned) {
      asked.here = this.findLocation();
      asked.pinned = this.pinned;
    }
    return asked.here;
  }
  findLocation() {
    const visit = this.visit() ?? this.staysOn;
    if (visit) {
      const { folder, on, target } = visit;
      return {
        cwd: folder,
        on: on ?? null,
        target: isAgent(terminals().find((t) => t.address === target)) ? target : null,
      };
    }
    if (this.pinned) {
      const t = terminals().find((t) => t.address === this.pinned);
      if (isAgent(t) && t.cwd) return { cwd: t.cwd, on: machineOf(t.address), target: t.address };
      this.pinned = null; // It ended: fall back to following focus.
    }
    const space = spaces().find((s) => s.active),
      f = focused();
    if (f?.isComing && this.lastFocus) return this.lastFocus; // A window just opened over the page, and what's in it is known in a frame.
    const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
    // A mod pane, like this panel's own tab, has no folder: keep showing the terminal focused before it.
    if (pane?.mod && this.lastFocus) {
      const alive = isAgent(terminals().find((t) => t.address === this.lastFocus.target));
      return alive ? this.lastFocus : { ...this.lastFocus, target: null };
    }
    const on = f?.pane === null ? machineOf(f.terminal) : (space?.machine ?? null);
    const target = isAgent(terminals().find((t) => t.address === f?.terminal)) ? f.terminal : null;
    this.lastFocus = { cwd: pane?.cwd || f?.cwd || space?.folder, on, target };
    return this.lastFocus;
  }

  // Reader or List, as last picked for this session. A folder with no session keeps it while the panel is open.
  view() {
    const visit = this.visit();
    if (visit?.compare === "pull") return this.listedAt === visit.at ? "list" : "reader"; // It opens on what to read first.
    const { target } = this.location();
    return target ? ((shared(VIEW_KEY) ?? []).includes(target) ? "list" : "reader") : (this.looseView ?? "reader");
  }
  setView(view, target = this.location().target, isPull = this.visit()?.compare === "pull") {
    this.shownView = view;
    if (isPull) {
      this.listedAt = view === "list" ? this.visit().at : null;
      return;
    }
    if (!target) {
      this.looseView = view;
      return;
    }
    // Ones that ended are dropped here, so the list holds no more than the sessions there are.
    const live = new Set(terminals().map((t) => t.address)),
      others = (shared(VIEW_KEY) ?? []).filter((address) => address !== target && live.has(address));
    setShared(VIEW_KEY, view === "list" ? [...others, target] : others);
  }
  showView(view, cx) {
    if (view === this.view()) return;
    if (view === "reader") {
      this.toReader(cx);
      return;
    }
    const place = this.reader.place();
    this.toList(place?.path ?? null, place?.line ?? null, cx);
  }

  // The open file's diff in List, where it was left. One read before Reader last refreshed is read
  // again in place, with its opened gaps.
  showOpen(cx) {
    if (!this.drawnFrom) {
      this.pick(this.open, cx);
      return;
    }
    if (!this.stale) {
      this.jumpToMark();
      this.goToLine();
      return;
    }
    const { context, open: path } = this,
      shows = () => this.current(context) && this.open === path;
    if (this.rereading?.path === path && this.rereading.context === context) return; // It goes to whatever was asked for last.
    const reading = (this.rereading = { path, context });
    cx.spawn(async (cx) => {
      try {
        await this.load(path, context, cx);
        if (shows() && this.view() === "list") {
          this.stale = false;
          this.jumpToMark();
          this.goToLine();
        }
      } catch (e) {
        if (shows()) this.note = failed("Couldn't show these changes", e);
      }
      if (this.rereading === reading) this.rereading = null;
      cx.notify();
    });
  }
  // Focus moved to another session in this folder, whose view has nothing loaded or an old diff, or
  // whose own words Reader's summary has yet to quote.
  followView(cx) {
    this.shownView = this.view();
    cx.spawn(async (cx) => {
      await cx.sleep(0); // It's noticed while drawing, when a redraw can't be asked for.
      if (this.view() === "reader") this.loadReader(this.context, cx);
      else if (this.open) this.showOpen(cx);
    });
  }

  // The box in Focus, emptied.
  clearLooking(cx) {
    this.focusInput.set_value("");
    this.reader.look("", cx);
  }
  // Another pull request of the same stack, in the same place.
  stepPull(number, cx) {
    const pull =
        this.options.pull?.replace(/\d+$/, String(number)) ??
        this.reader.page?.summary?.url?.replace(/\d+$/, String(number)),
      visit = this.visit();
    if (!pullOf(pull)) return;
    if (visit || props()?.bare === true) {
      const { cwd, on, target } = this.location();
      openChange({ id: visit?.id ?? `pull-${pull}`, folder: cwd, on, target, compare: "pull", pull });
    } else {
      this.staysOn ??= staysOn(this.location());
      this.borrow({ compare: "pull", pull });
      this.refresh(cx, true);
    }
    cx.notify();
  }
  // All of a file, in List, at a line of it. Reader has it back where you were.
  wholeFile(path, line, cx) {
    if (!this.options.wholeFile) {
      // Only for this look, so it isn't saved.
      this.lentWhole = { key: this.key(), target: this.location().target, isPull: this.visit()?.compare === "pull" };
      this.options = { ...this.options, wholeFile: true };
    }
    this.toList(path, line, cx);
  }

  // The end of that look, also when it ends by going to another change.
  giveWhole() {
    if (!this.lentWhole) return;
    const { target, isPull } = this.lentWhole;
    this.lentWhole = null;
    this.options = { ...this.options, wholeFile: false };
    this.setView("reader", target, isPull);
  }

  // Or by going to another session or folder, which is in a view of its own.
  leaveWhole(cx) {
    if (!this.lentWhole) return;
    const { key, target } = this.lentWhole,
      stays = key === this.key();
    if (stays && target === this.location().target) return;
    this.giveWhole();
    if (stays) this.refresh(cx, true); // Its files are here with all their lines, and another folder's are read anyway.
  }

  // List, at a file and a line of it as it is now, or as List was left.
  toList(path, line, cx) {
    this.setView("list");
    this.reader.want = null;
    const file =
      this.files.find((f) => f.path === path) ?? this.files.find((f) => f.path === this.open) ?? this.files[0];
    if (file) {
      this.wantLine = line && file.path === path ? { path, line } : null;
      // Reader leaves the open file's diff unread, or as old as List's last showing.
      if (file.path !== this.open) this.pick(file.path, cx);
      else this.showOpen(cx);
    }
    cx.notify();
  }
  goToLine() {
    const want = this.wantLine;
    if (!want || want.path !== this.open || !this.rows.length) return;
    this.wantLine = null;
    const at = this.rows.findIndex((row) => (row.kind === "+" || row.kind === " " ? row.number >= want.line : false));
    if (at >= 0) this.scrollToRow(at, "center");
  }

  // Reader, at the lines List shows. At the top of the first file that's the page's own top, unless what was
  // being read in that file shows there too, as it does after only a look at List.
  toReader(cx) {
    if (this.lentWhole) {
      this.giveWhole();
      this.leaveLines();
      this.loadReader(this.context, cx);
      cx.notify();
      return;
    }
    if (this.view() === "reader") return;
    const [first, last] = this.visibleRows(),
      line =
        first > 0 ? (this.rows.slice(first).find((row) => row.kind === "+" || row.kind === " ")?.number ?? null) : null;
    const read = this.reader.place(),
      at = read?.line ? this.rows.findIndex((row) => row.kind !== "-" && row.number >= read.line) : -1;
    this.setView("reader");
    if (this.open && (line !== null || this.open !== this.files[0]?.path)) this.reader.goTo(this.open, line);
    else if (read?.path !== this.open || at > last) this.reader.goToTop();
    this.leaveLines();
    this.loadReader(this.context, cx);
    cx.notify();
  }
  // Reader has no box, and the words typed for a comment stay.
  leaveLines() {
    this.sel = null;
    this.dropStashedSelection();
    this.comment.blur();
  }
  loadReader(context, cx) {
    if (!this.root) return;
    cx.spawn(async (cx) => {
      try {
        await this.reader.load(context, cx);
        if (this.reader.missed) context.seen = null;
      } catch (e) {
        context.seen = null;
        if (this.current(context)) this.error = String(e);
      }
      cx.notify();
    });
  }

  // A pull request is a place of its own, like another folder: nothing of one may stay up under another's name, not even while that one
  // is asked for or can't be had, and what's typed on its lines waits there.
  key() {
    const { cwd, on } = this.location();
    return JSON.stringify({ cwd, on, pull: this.pullOf() });
  }
  pullOf() {
    const { compare, pull } = this.options;
    return (compare === "pull" && pull && samePull(pull)) || undefined;
  }

  sessions() {
    return sessionList(this.roots);
  }

  // Who a send goes to: the agent in the folder the panel shows.
  target() {
    const { target } = this.location();
    if (!target || !this.root) return null;
    const t = terminals().find((t) => t.address === target);
    const label = t?.name || this.sessions().find((s) => s.address === target)?.label || target;
    return { address: target, label };
  }

  /** @returns {`comments:${string}`} */
  commentsKey(root = this.root, on = this.on) {
    return `comments:${on ?? ""}:${root}`;
  }

  // Pending comments live in Herdr's shared state, not localStorage, which Herdr keeps per mod
  // and props: the side panel's copy and a Changes tab's would each see only their own. Ones
  // a copy still has in its localStorage move over the first time it reads that folder.
  pending(root = this.root, on = this.on) {
    if (!root) return [];
    const key = this.commentsKey(root, on);
    let kept = [];
    try {
      kept = JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch {
      /* unreadable: nothing to move */
    }
    const list = shared(key) ?? [];
    if (localStorage.getItem(key) == null) return list;
    localStorage.removeItem(key);
    const merged = [...list, ...kept.filter((c) => !list.some((d) => d.id === c.id))];
    if (merged.length) setShared(key, merged);
    return merged;
  }

  // The ones to show. One you sent looks gone from the press, and it's kept, with `goes` saying what went and when, until it has
  // arrived. A copy that opens meanwhile goes by that too, and shows it again once nobody waits on that send any more.
  shownComments(root = this.root, on = this.on) {
    return this.pending(root, on)
      .filter((c) => c.id === this.editing || !this.onWay(c, root, on))
      .map((c) => this.hereOf(c) ?? c);
  }
  onWay(c, root = this.root, on = this.on) {
    return c.goes?.text === c.text && this.isSending(this.commentsKey(root, on));
  }
  // Those that should have arrived by now, for the session that has the first of them: a send to another one starts only after that.
  lateComments() {
    const late = this.pending()
      .filter((c) => this.onWay(c) && isLate(c.goes.at))
      .sort((a, b) => a.goes.at - b.goes.at);
    return late.filter((c) => c.goes.to?.address === late[0].goes.to?.address);
  }

  setPending(list, root = this.root, on = this.on) {
    looksAtAll(); // What's there now was kept, also if it's sent or removed right after.
    setShared(this.commentsKey(root, on), list.length ? list : null);
  }

  // The filter applies only while its box shows: text left over from a longer list would
  // otherwise empty a short one with no box to clear it in.
  shownFiles() {
    return this.files.length > FILTER_AFTER ? filterFiles(this.files, this.filter) : this.files;
  }

  selectedRows() {
    if (!this.sel || this.sel.path !== this.open) return [];
    return this.rowsIn(this.sel);
  }
  rowsIn(sel) {
    if (sel.side) return splitSelection(this.rows, this.cells, sel.a, sel.b, sel.side);
    const lo = Math.min(sel.a, sel.b),
      hi = Math.max(sel.a, sel.b);
    return this.rows.slice(lo, hi + 1).filter((row) => this.holds(sel, row));
  }
  // Whether a line between a selection's ends is in it: one made on one side leaves out the other's, in one column too.
  holds(sel, row) {
    return row?.number !== undefined && (!sel.whole?.side || sel.whole.marks.has(mark(row)));
  }

  // The lines a selection in the open file is on, whichever way they're shown, and the selection on such lines, or null.
  linesOf(sel) {
    return sel?.path === this.open
      ? (sel.whole ?? { marks: new Set(this.rowsIn(sel).map(mark)), side: sel.side })
      : null;
  }
  selectionOn(whole) {
    const at = whole ? [...this.rows.keys()].filter((i) => whole.marks.has(mark(this.rows[i]))) : [];
    if (!at.length) return null;
    const side = whole.side ?? (this.rows[at.at(-1)].kind === "-" ? "before" : "after"),
      other = side === "before" ? "+" : "-";
    const kept = at.filter((i) => !this.split || this.rows[i].kind !== other),
      [a, b] = [kept[0], kept.at(-1)];
    return this.split
      ? { path: this.open, a: this.cellAt[a], b: this.cellAt[b], side, whole }
      : { path: this.open, a, b, side: undefined, whole };
  }

  // The lines a selection is on, with their words, to find them again in the diff a reload draws.
  quotedLines(sel) {
    if (!sel) return null;
    const { marks, side } = sel.whole ?? { marks: new Set(this.rowsIn(sel).map(mark)), side: sel.side };
    const rows = this.rows.filter((row) => row.number !== undefined && marks.has(mark(row)));
    return {
      ...{ marks: rows.map(mark), quote: quoteRows(rows), side, up: sel.a > sel.b, on: sel.whole?.on },
      isNear: sel.whole?.isNear,
      lines: rows.length ? lineLabel(rows, sideOf(sel)) : "",
    };
  }
  // The selection, and one set aside for an edit, on the same lines once the agent saves the file, so the box stays open and
  // a drag goes on. `held` are their quotedLines from `before`. A line that was rewritten keeps its place, as a comment does. Lines of
  // a commit stay what the words are on (`on`) whatever is shown next, and where they aren't in that the box only stands near (`isNear`).
  followSelection(held, before) {
    const after = lineView(this.diffLines, this.viewLines),
      beforeView = before.view();
    const find = (lines) => {
      if (!lines) return null;
      const was = lines.on ?? this.countedIn(before, before.path, lines),
        isHere = this.countsHere(was),
        direct = this.exactly(was, after, isHere && lines.on),
        exact =
          !direct?.found && lines.on && !lines.isNear
            ? this.exactly(this.countedIn(before, before.path, lines), after)
            : direct,
        { marks } = exact?.found
          ? exact
          : followMarks(lines.marks, lines.quote, after, beforeView, before.base === this.diffBase),
        on = (isHere && !lines.on) || (exact?.found && this.isHeldHere(was)) ? undefined : was,
        whole = { marks: new Set(marks), side: lines.side, on, isNear: Boolean(on) && !exact?.found };
      // Put back as it was, a line is between the changes now, where a fold would hide it and the box with it.
      let found = this.selectionOn(whole);
      if (!found && this.openGapAt(marks[0])) found = this.selectionOn(whole);
      // Its box may have the keyboard, and a box that's gone takes no letters.
      if (!found && on) found = this.selectionOn({ ...whole, marks: this.markBy(marks[0]), isNear: true });
      // A drag upward goes on from its lower end, and picks its lines anew.
      return (
        found && { ...found, ...(lines.up && { a: found.b, b: found.a }), ...(this.dragging && { whole: undefined }) }
      );
    };
    // One after the other, since a gap opened for the second renumbers the first.
    if (this.stash) this.stash.sel = find(held[1]);
    this.sel = find(held[0]);
  }

  // Where lines counted in `was` are now, for sure, or not found or null. `byWords` takes the ones that read the same instead of null.
  exactly(was, after, byWords = false) {
    if (!this.countsHere(was)) return this.carried(was, after);
    return this.movedHere(was, after) ?? (byWords ? followMarks(was.marks, was.quote, after) : null);
  }
  // Whether what's on lines `was` names, found on screen, goes by what's on screen from there on: it does unless they're a commit's,
  // or taken out of another one, which say where they are for good.
  isHeldHere(was) {
    return this.countsHere(was) || (!was.at && !isOld(was.marks));
  }

  // The marks of the row nearest one that isn't there.
  markBy(gone) {
    const far = (row) => Math.abs(row.number - Number(gone.slice(1))),
      near = this.rows
        .filter((row) => row.number !== undefined)
        .reduce((best, row) => (best && far(best) <= far(row) ? best : row), null);
    return new Set(near ? [mark(near)] : []);
  }

  // Switches between one column and side by side, with the selection, and one set aside for an edit, still on
  // their lines. Side by side has room for one side of them, the new one unless the last line is one taken out. All of
  // them are kept as `whole`, so a switch there and back loses none.
  setSplit(split) {
    const held = [this.sel, this.stash?.sel].map((sel) => this.linesOf(sel));
    this.split = split;
    const [sel, stashed] = held.map((whole) => this.selectionOn(whole));
    this.sel = sel;
    if (this.stash) this.stash.sel = stashed;
  }

  // Diff rows can't hold their own handlers, so the list's frame turns pointer positions into rows.
  // `below` is how far into the comments under that row's line the pointer is, or null on the line.
  pointAt(event) {
    if (!event.local_position) return { index: -1, below: null };
    return this.spans().at(event.local_position.y / (settings().zoom ?? 1) + this.diffScroll.offset().y);
  }

  rowUnder(event) {
    return this.pointAt(event).index;
  }

  // Whether a window mouse-up landed on the diff itself: its local position runs past the frame's
  // edges when it didn't, and a row lookup there would clamp to the first or last row.
  releasedInside(event) {
    const { x, y } = event.local_position ?? { x: -1, y: -1 };
    const height = this.diffScroll.viewport_size().height * (settings().zoom ?? 1);
    return x >= 0 && y >= 0 && (!this.frameWidth || x < this.frameWidth) && (!height || y < height);
  }

  // The diff list's rows: one per diff line, or one per side-by-side cell.
  listCount() {
    return this.split ? this.cells.length : this.rows.length;
  }

  // Scrolls to a diff line, wherever the current view shows it.
  scrollToRow(index, strategy) {
    this.scrollFloating(this.split ? (this.cellAt[index] ?? index) : index, strategy);
  }

  // Scrolls to one of listCount()'s rows. In a very long diff a list item holds a few of them, so the items are cut anew for this
  // row to be the middle of one, or its last, or its first where the row is at the top of what shows or above it. Otherwise the
  // line you read would move by up to an item each time the diff changed.
  scrollList(index, strategy) {
    const count = this.listCount(),
      each = rowsPerItem(count);
    if (each > 1) {
      const spans = this.spans(),
        down = spans.top(Math.max(0, index - each + 1)) >= this.diffScroll.offset().y,
        first = strategy === "center" ? index - (each >> 1) : down ? index + 1 : index;
      this.shorter = (each - (((first % each) + each) % each)) % each;
    }
    this.diffScroll.scroll_to_item(itemOf(index, count, this.short()), strategy);
  }
  // How many rows the list's first item is short of the others.
  short() {
    return (this.shorter ?? 0) % rowsPerItem(this.listCount());
  }

  // A scroll asked for in code shows in offset() only once it has run, after the draw that
  // follows, so while the comment box floats over the list one more draw puts it back in place.
  scrollFloating(item, strategy) {
    this.scrollList(item, strategy);
    if (this.inline.box !== null) this.redrawSoon = true;
  }

  // Shows or hides the unchanged lines a hunk header (or the row after the last hunk) stands
  // for. They go after that row, so it stays under the pointer for the click that hides them.
  toggleGap(gap) {
    if (!gap) return;
    // buildRows left this.gaps naming the open file and the diff on screen.
    const gaps = this.gaps;
    if (gap.open) {
      gaps.old = closeRange(gaps.old, gap.old);
      gaps.keys.delete(gap.key);
    } else {
      gaps.old = [...gaps.old, gap.old];
      gaps.keys.add(gap.key);
    }
    // Row indices move, so a selection stays by its lines, unless they're the ones hidden, and find keeps
    // its current match by line too, rather than by its place in the list. The view stays where it is.
    const held = [this.sel, this.stash?.sel].map((sel) => this.linesOf(sel));
    this.changeAt = undefined;
    const current = this.matches?.[this.findAt],
      at = current && { key: mark(this.rows[current.row]), from: current.from };
    this.buildRows(false);
    const [sel, stashed] = held.map((whole) => this.selectionOn(whole));
    this.sel = sel;
    if (this.stash) this.stash.sel = stashed;
    if (at) {
      const kept = this.matches.findIndex((m) => mark(this.rows[m.row]) === at.key && m.from === at.from);
      if (kept >= 0) this.findAt = kept;
    }
    this.wrapped(settings().font_size, true); // Here, since thousands of lines take longer than a draw may.
    this.placeRows();
  }

  pressRow(event, cx) {
    const { index, below } = this.pointAt(event);
    if (index < 0 || !this.open) return;
    if (below !== null) {
      this.pressInline(index, below, event);
      return;
    }
    const hunk = this.split ? this.cells[index].hunk : index;
    // A gap row lights while pressed and shows or hides its lines on the release over it.
    if (this.rows[hunk]?.gap) {
      this.pressedHunk = index;
      cx.notify();
      return;
    }
    // Side by side, a selection stays on the side it started on.
    const side = this.split ? splitSide(event.local_position.x, this.frameWidth) : undefined;
    const row = this.split ? this.cells[index][side === "before" ? "left" : "right"] : index;
    if (row === undefined || row === null || this.rows[row].number === undefined) return;
    // Selecting lines ends an open edit and the box follows the selection. Until the release, the edit keeps its place, empty, and its card stays hidden,
    // so nothing moves under the pointer.
    this.heldEdit = this.editing;
    this.heldHeight = this.boxHeight;
    this.heldBox = this.editing ? null : (this.inline.box ?? this.inline.held ?? null);
    // Only Cancel and Escape throw an edit away; a press elsewhere keeps its text, unless it's empty.
    if (this.editing) {
      this.keepEdit();
      this.endEdit();
    }
    if (event.modifiers.shift && this.sel?.path === this.open && this.sel.side === side)
      this.sel = { ...this.sel, b: index, whole: undefined };
    else this.sel = { path: this.open, a: index, b: index, side };
    this.dragging = true;
    this.sent = null;
    this.sendError = null;
    this.copied = null;
    cx.notify();
  }

  dragRow(event, cx) {
    // The comment box floats over the list, so a scroll by its bar has to move it too.
    if (this.inline.box !== null && this.diffScroll.offset().y !== this.inline.drawnAt) cx.notify();
    if (this.thumbDrag) {
      if (event.pressed_button !== "left") {
        this.releaseRow(cx);
        return;
      }
      const { track, thumb } = this.thumbBox(),
        zoom = settings().zoom ?? 1;
      this.scrollSideways(
        this.thumbDrag.from +
          (((event.position.x - this.thumbDrag.x) / zoom) * this.maxDiffX()) / Math.max(1, track - thumb),
        cx,
      );
      return;
    }
    // A release outside the window sends no mouse-up, so a gap row's press ends on the next move without it.
    if (this.pressedHunk !== undefined && event.pressed_button !== "left") {
      this.pressedHunk = undefined;
      cx.notify();
      return;
    }
    if (this.pressedButton && event.pressed_button !== "left") {
      this.pressedButton = null;
      return;
    }
    if (!this.dragging) return;
    // A release outside the window sends no mouse-up: the next move without the button ends the drag.
    // And with the lines it began on gone from the diff, there's nothing left to drag.
    if (event.pressed_button !== "left" || !this.sel) {
      this.releaseRow(cx);
      return;
    }
    const index = this.rowUnder(event);
    if (index < 0 || index === this.sel.b) return;
    this.sel.b = index;
    // Keep the moving end on screen while dragging past the edge.
    const top = this.diffScroll.offset().y,
      height = this.diffScroll.viewport_size().height,
      spans = this.spans();
    // A wrapped row taller than the view can't fit, so it scrolls only once it is out of sight;
    // otherwise each move into it would snap the view to its edge under the pointer.
    const at = spans.top(index),
      line = spans.line(index),
      seen = at < top + height && at + line > top;
    if (line >= height ? !seen : at < top || at + line > top + height) this.scrollList(index);
    cx.notify();
  }

  // Shows the whole of a long comment, or folds it. Folding one whose line is off the top goes back to that line, or
  // the lines it takes away would leave you far down the file.
  foldComment(id, index, cx) {
    if (!this.whole.delete(id)) this.whole.add(id);
    else if (this.inline.spans.top(index) < this.diffScroll.offset().y) this.scrollList(index, "top");
    this.layoutInline();
    cx.notify();
  }

  releaseRow(cx, event) {
    if (this.pressedButton) {
      const down = this.pressedButton,
        { index, below } = event && this.releasedInside(event) ? this.pointAt(event) : { index: -1, below: null };
      const at = index >= 0 && below !== null ? this.cardButtonAt(index, below, event) : null;
      this.pressedButton = null;
      if (at?.id !== down.id || at.action !== down.action) return;
      pressed(`card-${at.action}-${at.id}`, cx);
      if (at.action === "edit") this.editComment(at.id, cx);
      else if (at.action === "whole") this.foldComment(at.id, index, cx);
      else if (at.action === "undo") this.undoRemove(at.id, cx);
      else this.removeComment(at.id, "card", cx);
      return;
    }
    if (this.pressedHunk !== undefined) {
      const index = this.pressedHunk,
        hunk = this.split ? this.cells[index]?.hunk : index;
      this.pressedHunk = undefined;
      if (event && this.releasedInside(event) && this.rowUnder(event) === index && this.rows[hunk]?.gap) {
        pressed("gap-lines", cx);
        this.toggleGap(this.rows[hunk].gap);
      }
      cx.notify();
      return;
    }
    if (this.thumbDrag) {
      this.thumbDrag = null;
      cx.notify();
      return;
    }
    if (!this.dragging) return;
    this.dragging = false;
    this.heldBox = null;
    this.heldEdit = null;
    if (this.selectedRows().length) {
      if (this.kept) this.mine = true; // Its words are on these lines now.
      this.comment.focus();
      // A selection ending at the view's bottom edge would open the box below it, out of sight.
      // The row's item now holds the box, so bringing the item into view shows it whole.
      const { box } = this.layoutInline();
      if (box !== null) this.scrollFloating(box);
    } else this.sel = null;
    cx.notify();
  }

  // Side by side, each half is the diff's own width and cuts its code, and both halves scroll
  // sideways by this one shared amount, so a long line can't push the new side off-screen and
  // the two sides stay level. The panel keeps the amount itself: a native scroll area can't be
  // set from here, and shifting rows after it moved would leave the numbers a frame behind.
  codeWidth() {
    return (this.frameWidth / (settings().zoom ?? 1) - 1) / 2 - this.codeInset(1, settings().font_size);
  }

  maxDiffX() {
    if (!this.frameWidth || this.wrapping()) return 0;
    return Math.max(
      0,
      Math.ceil(this.longestCode * charWidth(settings().font_size)) + 10 - Math.floor(this.codeWidth()),
    );
  }

  scrollSideways(x, cx) {
    const next = Math.min(this.maxDiffX(), Math.max(0, Math.round(x)));
    if (next === this.diffX) return;
    this.diffX = next;
    cx.notify();
  }

  // A trackpad's sideways swipe, or shift with a wheel as in most editors. A plain wheel goes on
  // to the list, which scrolls down.
  wheelSideways(event, cx) {
    if (!this.split || !this.maxDiffX()) return;
    const delta = event.delta.x || (event.modifiers.shift ? event.delta.y : 0);
    if (!delta) return;
    this.scrollSideways(this.diffX - delta / (settings().zoom ?? 1), cx);
    cx.stop_propagation();
  }

  // The sideways thumb's track, its width and its place along it, in written px.
  thumbBox() {
    const track = this.frameWidth / (settings().zoom ?? 1) - 12,
      view = Math.max(1, this.codeWidth()),
      max = this.maxDiffX();
    const thumb = Math.min(track, Math.max(24, Math.round((track * view) / (view + max))));
    return { track, thumb, left: max ? Math.round(((track - thumb) * this.diffX) / max) : 0 };
  }

  // Shown whenever a line runs past its half, since the cut alone can read as the line's end.
  // It sits under the last row of a diff shorter than the panel, near the lines it scrolls, and
  // at the panel's foot otherwise.
  sideScrollbar(t) {
    const { thumb, left } = this.thumbBox();
    const below = this.inline.spans.total,
      short = below <= this.diffScroll.viewport_size().height;
    return div()
      .id("changes-diff-track")
      .absolute()
      .left(6)
      .right(6)
      .h(BAR_ROOM)
      .when(short, (e) => e.top(below))
      .when(!short, (e) => e.bottom(0))
      .child(
        sideThumb(t, "changes-diff-thumb", left, thumb, Boolean(this.thumbDrag), (event, cx) => {
          this.thumbDrag = { x: event.position.x, from: this.diffX };
          cx.notify();
        }),
      );
  }

  copySelection(cx) {
    const rows = this.selectedRows();
    if (!rows.length) return;
    cx.write_to_clipboard(
      forChat(
        quoteRows(rows).join("\n"),
        `${this.sel.path}:${lineLabel(rows, sideOf(this.sel))} in ${basename(this.root)}${this.base?.to ? ` at commit ${this.base.to.slice(0, 7)}` : ""}`,
      ),
    );
    this.copied = copiedWords(rows.length);
    cx.notify();
  }

  clearSelection(cx) {
    this.sel = null;
    this.copied = null;
    this.editing = null;
    this.stash = null;
    this.setDraft("");
    this.comment.blur();
    // The next box opens empty, so it starts at the empty box's height rather than the last one's.
    this.boxHeight = null;
    cx.notify();
  }

  // The box's text and the field's, with the cursor at its end.
  setDraft(text) {
    this.draft = text;
    setWords(this.comment, text);
    this.comment.set_selected_range({ start: text.length, end: text.length });
  }

  // Cancel and Escape: an edit goes back to its card unchanged, a new comment's box closes.
  cancelBox(cx) {
    if (this.editing || this.written()) lets(this.comment);
    if (!this.editing) {
      const c = this.written(); // Its words leave Undo in its place, as a removed comment's do.
      if (!c && this.draft.trim()) {
        this.comment.blur();
        cx.notify();
        return;
      } // Its lines went, so the words wait for the next box.
      if (c) {
        offeredUndo();
        this.removed.push({
          c,
          before: this.withRemoved(this.pending()).map((item) => item.c.id),
          key: this.commentsKey(),
          from: "card",
        });
      }
      this.clearSelection(cx);
      this.settleDraft();
      return;
    }
    this.endEdit();
    this.settleDraft();
    cx.notify();
  }

  // Add comment, Save, and Ctrl/Cmd+Enter in the field.
  // What the box still needs before its button can do anything, said where its lines are named. Typing, or other lines, takes that away.
  lacksWords() {
    return this.lacks !== null && this.lacks === (this.editing ?? this.sel) && !this.draft.trim();
  }
  sayLacks(cx) {
    this.lacks = this.editing ?? this.sel;
    this.comment.focus();
    cx.notify();
  }
  submitBox(cx) {
    if (this.editing) this.saveEdit(cx);
    else this.addComment(cx);
  }

  // Opens a pending comment in the box in place of its card, as GitHub's Edit does. A comment
  // being written meanwhile is set aside and comes back when the edit ends; another comment's
  // edit, if it still has text, is saved first rather than lost.
  editComment(id, cx) {
    const c = this.pending().find((c) => c.id === id);
    if (!c || id === this.editing) return;
    if (this.editing) {
      if (this.keepEdit()) this.typedAt = 1;
    } else this.stash = { sel: this.sel, draft: this.draft };
    this.editing = id;
    this.editedWas = c.text;
    this.sel = null;
    this.copied = null;
    this.setDraft(c.text);
    this.comment.focus();
    const { box } = this.layoutInline();
    if (box !== null) this.scrollFloating(box);
    cx.notify();
  }

  saveEdit(cx) {
    this.followEdit(); // Its comment can have been sent or removed since the last look, and then the words wait as a new one's.
    if (this.editing) {
      if (!this.keepEdit()) return;
      this.endEdit();
    }
    this.settleDraft();
    cx.notify();
  }

  // The panel was reloaded while one of its boxes was typed in, so it goes back to that session and file.
  comeBack({ pinned, lastFocus, path, revealed, gaps, lent, staysOn }) {
    Object.assign(this, { pinned, lastFocus, staysOn });
    if (lent) this.borrow(lent);
    this.setView("list"); // The only view with a box.
    if (path) this.wantOpen = { path, revealed, gaps };
  }
  // And once its lines are there the typing goes on, on the same ones. With those gone, the next box opens with the words.
  typeOn(cx) {
    const typed = this.wasTyping;
    if (!typed) return;
    if (!keeps.mine(typed)) {
      if (keeps.claim(typed)) {
        this.comeBack(typed.was);
        this.refresh(cx, true);
      } else this.wasTyping = null; // It was in another tab.
      return;
    }
    if (typed.to || (this.loading && !keeps.overdue(typed))) return;
    const { box, path, lines, editing, stash, query, findAt, root, machine, pullAt, typedId, on, viewedTo } = typed.was;
    // Another checkout was gone to while it loaded, so the words wait in theirs, as `keepTyped` leaves them.
    if (root !== this.root || machine !== this.on || pullAt !== this.pullAt) {
      const words = box === "comment" ? typed.input.value() : typed.was.draft,
        list = this.pending(root, machine),
        edits = words.trim() && list.some((c) => c.id === editing);
      if (edits) this.setPending(reworded(list, editing, typed.was.editedWas, words.trim()).list, root, machine);
      const rest = [stash?.draft, edits ? "" : words].filter((part) => part?.trim()).join("\n\n"),
        id = typedId ?? typed.was.id ?? commentId();
      if (root) this.setDraftOf(id, rest ? { id, words: rest, on, edit: null } : null, root, machine, pullAt);
      keeps.give(typed);
      cx.notify();
      return;
    }
    // All of it is newer than the draft kept of it, which this copy may have taken already.
    Object.assign(this, {
      editing: null,
      stash: null,
      typedId,
      nextId: typed.was.id, // Typed just before the reload, that's all its words had.
      kept: typed.was.kept ?? null,
      wordsOn: on,
      comesBack: false,
      typedAt: 1,
    });
    const here = this.open === path,
      edits = editing && this.pending().some((c) => c.id === editing);
    let words = box === "comment" ? typed.input.value() : typed.was.draft;
    if (edits) Object.assign(this, { editing, editedWas: typed.was.editedWas });
    // The lines may count in another commit by now. `on` are the ones the new comment is on.
    const lineOf = (kept) => (viewedTo === this.viewedTo ? this.selectionOn(kept) : on && this.selectionFor(on));
    if (edits && here) this.stash = { sel: lineOf(stash?.lines), draft: stash?.draft ?? "" };
    else {
      // With its file gone, an edit goes on its comment. With the comment gone too, its words wait with those set aside.
      if (edits) {
        this.draft = words;
        this.keepEdit();
        this.editing = null;
        words = stash?.draft ?? "";
      } else if (editing) {
        words = [stash?.draft, words].filter(Boolean).join("\n\n");
        if (box === "comment") {
          setWords(typed.input, words);
          typed.input.set_selected_range({ start: words.length, end: words.length });
        }
      }
      this.sel = here ? lineOf(editing ? stash?.lines : lines) : null;
    }
    this.setDraft(words);
    if (box === "filter")
      keeps.give(typed, this.filterInput, (words) => {
        this.filter = words;
      });
    else if (box === "find") {
      this.findOpen = true;
      keeps.give(typed, this.findInput, (words) => {
        if (words !== this.query) this.setQuery(words);
      });
      const match = this.query === query ? this.matches[findAt] : null;
      if (match) {
        this.findAt = findAt;
        this.scrollToRow(match.row, "center");
      }
    } else {
      keeps.give(typed, this.editing || this.sel ? this.comment : null, (words) => {
        this.draft = words;
        this.typedAt = Date.now();
      });
      const { box } = this.layoutInline();
      if (box !== null) this.scrollFloating(box);
    }
    cx.notify();
  }

  // Stores the open edit's text on its comment, unless it's empty. Says whether it did.
  keepEdit() {
    const text = this.draft.trim(),
      now = this.pending();
    if (!text || !now.some((c) => c.id === this.editing)) return false;
    const { list, own } = reworded(now, this.editing, this.editedWas, text);
    this.setPending(list);
    // With both kept, yours is a comment of its own, and it's the one that's open from here on.
    Object.assign(this, { editing: own.id, editedWas: own.text });
    return true;
  }

  // What's being typed, kept as the panel leaves this checkout: an edit goes on its comment, and a
  // new comment's words come back in the box on the way back.
  keepTyped() {
    if (this.root) {
      this.followDraft(); // Another copy may have gone on with it, or added it, since the last tick.
      this.followEdit();
      // One only shown here goes on in the copy it's typed in.
      if (this.editing && (this.typedAt || this.mine) && this.keepEdit()) this.typedAt = 1;
      if (this.typedAt) this.settleDraft();
    }
    this.typedAt = 0;
    this.hasNone();
  }

  // The drafts of a checkout, { id, words, on, edit }, one for each panel something is typed in. They're in Herdr's shared state,
  // so they outlast a reload and a closed tab.
  drafts(root = this.root, on = this.on, pull = this.pullAt) {
    const key = this.draftsKey(root, on, pull);
    return this.unkept.reduce(
      (list, one) => (one.key === key ? withDraft(list, one.id, one.draft) : list),
      shared(key) ?? [],
    );
  }
  // Keeps one, or drops it with null. What can't be written now is still the draft here, and each tick tries again.
  setDraftOf(id, draft, root = this.root, on = this.on, pull = this.pullAt) {
    const key = this.draftsKey(root, on, pull);
    this.unkept = [...this.unkept.filter((one) => one.key !== key || one.id !== id), { key, id, draft }];
    this.keepAgain();
  }
  keepAgain() {
    this.unkept = this.unkept.filter(({ key, id, draft }) => {
      const list = shared(key) ?? [];
      if (!draft && !list.some((d) => d.id === id)) return false;
      try {
        const next = withDraft(list, id, draft);
        setShared(key, next.length ? next : null);
        return false;
      } catch (e) {
        console.log(`tc-changes: couldn't keep what's typed yet: ${e?.message ?? e}`);
        return true;
      }
    });
  }
  // A pull request's are its own, since the same words can stand on another line in the next one.
  /** @returns {`comments:${string}`} */
  draftsKey(root, on, pull) {
    return `${this.commentsKey(root, on)}${pull ? `#${pull}` : ""}#drafts`;
  }
  // What's typed here and nowhere else yet: a new comment's words with the lines they're on, and an open edit's. Or null.
  typedNow() {
    const { sel, draft: words } = this.editing ? (this.stash ?? { sel: null, draft: "" }) : this,
      text = this.draft.trim(),
      on = this.draftLines(sel);
    const edit =
      this.editing && text && text !== this.pending().find((c) => c.id === this.editing)?.text
        ? { id: this.editing, text: this.draft, was: this.editedWas }
        : null;
    if (!words.trim() && !edit) return null;
    if (on) Object.assign(this, { wordsOn: on, comesBack: false });
    return { id: (this.typedId ??= this.idNow()), words, on: words.trim() ? this.wordsOn : null, edit };
  }
  // What the draft in the box is known by, also before there is one.
  idNow() {
    return this.typedId ?? (this.nextId ??= commentId());
  }
  // The picked lines of the open file as a draft keeps them, or null.
  draftLines(sel) {
    const lines = sel?.path === this.open ? this.quotedLines(sel) : null;
    if (!lines?.marks.length) return null;
    if (lines.on) return lines.on;
    return this.countedIn({ to: this.viewedTo, base: this.diffBase, text: this.viewedText }, sel.path, lines);
  }
  // Those of the selection, asked for with each letter, which in a long diff took 2 ms.
  linesPicked() {
    const { sel, rows, open, viewedTo, viewedText, diffBase } = this,
      from = [sel, sel?.a, sel?.b, sel?.whole, rows, open, viewedTo, viewedText, diffBase];
    if (!this.picked || from.some((one, i) => one !== this.picked.from[i]))
      this.picked = { from, on: this.draftLines(sel) };
    return this.picked.on;
  }
  // Lines with what they're numbered in: the commit `to`, or the file as it is, whose words are `text`, and for lines taken out the file at `base`.
  countedIn({ to, base, text }, path, { marks, quote, side, up, lines }) {
    const its = isOld(marks) ? { from: base } : !to && text ? { textId: keptText(text) } : null;
    return { path, at: to, marks, quote, side, up, lines, ...its };
  }
  // Whether that's what is on screen now, so their numbers name the same lines.
  countsHere({ at = null, from = undefined, marks }) {
    return isOld(marks) && from !== undefined ? from === this.diffBase : at === this.viewedTo;
  }
  // Every mod draws again when shared state changes, so it's kept once the typing has rested for `rested` ms.
  keepDraft(rested = 0) {
    if (!this.root || !isDue({ typed: this.typedAt, since: this.typedSince || this.typedAt }, rested)) return;
    this.typedAt = 0;
    let typed = this.typedNow();
    if (typed) {
      const side = this.beside(typed);
      if (side === "theirs") {
        this.takeDraft(this.drafts().find(({ id }) => id === typed.id));
        return;
      }
      // Theirs stays as it is, and these are a draft of their own from here on.
      if (side === null) {
        const isFree = (id) => ![...this.drafts(), ...this.pending()].some((one) => one.id === id);
        typed = { ...typed, id: (this.typedId = freeSecondOf(typed.id, isFree)) };
      }
    }
    const { typedId } = this;
    // One that's done here stays where another tab has gone on in it since.
    if (typedId && (typed || !this.hasGoneOn())) this.setDraftOf(typedId, typed);
    if (typed) {
      Object.assign(this, { kept: typed, mine: true });
      if (this.wasTyping) Object.assign(this.wasTyping.was, { kept: typed, typedId: typed.id }); // For whoever goes on with it after another reload.
    } else this.hasNone();
  }
  // Nothing is being written, and the next one has a name of its own.
  hasNone() {
    Object.assign(this, { typedId: null, nextId: null, wordsOn: null, comesBack: false, kept: null, mine: false });
  }
  // Which of two stands where another copy of the panel has typed in the same draft since this one last had it: "ours", "theirs", or null for both.
  beside(typed) {
    const kept = this.drafts().find(({ id }) => id === typed.id),
      says = (draft) => [draft?.words ?? "", draft?.edit?.text ?? ""],
      [had, ours, theirs] = [this.kept?.id === typed.id ? this.kept : null, typed, kept].map(says);
    if (!kept || !had.some((words, i) => words !== theirs[i])) return "ours";
    const stands = ours.map((words, i) => standing(had[i], words, theirs[i]));
    if (stands.every((words, i) => words === ours[i])) return "ours";
    return stands.every((words, i) => words === theirs[i]) ? "theirs" : null;
  }
  // Whether another copy has kept other words in this draft than the ones this copy knows of.
  hasGoneOn() {
    const there = this.drafts().find(({ id }) => id === this.typedId);
    return Boolean(there) && (there.words !== this.kept?.words || there.edit?.text !== this.kept?.edit?.text);
  }
  // As Herdr closes (`keepBoxes` in one-box.js).
  get input() {
    return this.comment;
  }
  keepsNow() {
    this.keepDraft();
    if (this.unkept.length) this.keepAgain();
    return this.unkept.length === 0;
  }
  close() {
    keepBoxes();
  }
  settleDraft() {
    this.typedAt = 1;
    this.keepDraft();
  }
  // Another copy of the panel can show the same draft. Only the one it was last typed in writes it (`mine`), and the others go
  // by what's kept (`kept`, as this copy last wrote or took it). One that came back (`restored`) has no such copy yet, so its
  // lines are kept from here too. Says whether this one took something new.
  followDraft() {
    if (this.unkept.length) this.keepAgain();
    this.keepDraft(DRAFT_RESTS);
    if (!this.root || this.typedAt || !this.kept) return false;
    const kept = this.drafts().find((d) => d.id === this.typedId);
    if (JSON.stringify(kept) !== JSON.stringify(this.kept)) {
      // An edit opened here stays open when only the lines of the words set aside for it moved.
      if (this.editing && kept && !kept.edit && !this.kept.edit && kept.words === this.kept.words) {
        Object.assign(this, { kept, wordsOn: kept.on, mine: false, restored: false });
        return false;
      }
      this.takeDraft(kept);
      return true;
    }
    // On other lines now: picked, or moved by a save.
    const { mine } = this,
      { on: was } = this.kept,
      // Shown in another commit, it has other numbers, which is no news to the copy it's typed in.
      isTheirs = !mine && was?.at !== undefined && was.at !== this.viewedTo,
      on =
        (mine || this.restored) &&
        !isTheirs &&
        !this.dragging &&
        this.draftLines(this.editing ? this.stash?.sel : this.sel);
    if (on && this.kept.words.trim() && JSON.stringify(on) !== JSON.stringify(this.kept.on)) {
      this.settleDraft();
      this.mine = mine;
    }
    return false;
  }
  // Whether an edit says anything its comment doesn't.
  rewords({ id, text }) {
    return text.trim() !== this.pending().find((c) => c.id === id)?.text;
  }

  restoreTyped() {
    if (this.editing || this.draft || this.typedId || this.sel || this.dragging) return; // Lines just picked keep their box.
    const kept = this.drafts().at(-1);
    if (kept) {
      this.takeDraft(kept);
      this.restored = true;
    }
  }
  takeDraft(kept) {
    const { id = null, words = "", on = null, edit = null } = kept ?? {},
      // Only its words are news, so its box stays where it is.
      stays = on && !edit && !this.editing && this.sel && JSON.stringify(on) === JSON.stringify(this.wordsOn);
    // With its comment sent or removed meanwhile, an edit's words wait with the new ones. One its comment says already is done.
    const there = this.pending().find((c) => c.id === edit?.id),
      edits = there && this.rewords(edit);
    Object.assign(this, {
      kept: kept ?? null,
      mine: false,
      restored: false,
      editedWas: edit?.was ?? there?.text, // Another tab can have changed the comment since you began.
      typedId: id,
      wordsOn: on,
      comesBack: Boolean(on) && !stays,
      sel: stays ? this.sel : null,
      editing: edits ? edit.id : null,
      stash: edits ? { sel: null, draft: words } : null,
    });
    this.setDraft(edits ? edit.text : [words, !there && edit?.text].filter(Boolean).join("\n\n"));
    if (edit && !edits) this.typedAt = 1; // Kept that way from here on.
    this.placeDraft();
  }
  // Opens the box on the lines its words are on, once, when their file is on screen. With none of those there, the words
  // wait in the next box, or for a load that has them.
  placeDraft() {
    const on = this.wordsOn;
    if (!this.comesBack || !this.rows.length || this.commentFile(on) !== this.open) return;
    const sel = this.selectionFor(on);
    if (sel) this.comesBack = false;
    if (this.editing) this.stash.sel ??= sel;
    else this.sel ??= sel;
  }

  // The lines a draft was on, in the diff that's shown now, or null with none of them there.
  selectionFor(on) {
    const after = lineView(this.diffLines, this.viewLines),
      was = on.at === undefined ? { ...on, at: this.viewedTo } : on, // One kept by an older build doesn't say.
      { marks, lines } = this.exactly(was, after, true),
      found = marks.filter((_, i) => lines[i]),
      put = () => this.selectionOn({ marks: new Set(found), side: on.side, on: this.isHeldHere(was) ? undefined : on });
    return put() ?? (this.openGapAt(found[0]) ? put() : null);
  }

  // A set-aside selection is row indices, so it goes wherever the live one does when the rows
  // are renumbered: a reload that changed the diff, or an opened gap.
  dropStashedSelection() {
    if (this.stash) this.stash.sel = null;
  }

  // Another copy can reword, send or remove the comment being edited. A box nothing was changed in shows the new words, and
  // with the comment gone, what the edit said anew waits with the comment set aside.
  followEdit() {
    const find = () => this.pending().find((c) => c.id === this.editing);
    if (this.editing && !find()) this.followDraft(); // It may have been this edit that ended.
    if (!this.editing) return;
    const c = find(),
      same = this.draft.trim() === this.editedWas;
    if (c) {
      if (!same) return; // `keepEdit` tells theirs from yours by what it said as you began.
      if (c.text !== this.editedWas) this.setDraft(c.text);
      this.editedWas = c.text;
      return;
    }
    const { sel = null, draft = "" } = this.stash ?? {};
    this.stash = { sel, draft: [draft, same ? "" : this.draft].filter((part) => part.trim()).join("\n\n") };
    this.endEdit();
  }

  endEdit() {
    const { sel = null, draft = "" } = this.stash ?? {};
    if (this.pending().some((c) => c.id === this.editing && c.went === c.text))
      this.setPending(this.pending().filter((c) => c.id !== this.editing));
    this.editing = null;
    this.stash = null;
    this.sel = sel;
    this.setDraft(draft);
    this.typedAt = 1; // The next tick keeps it as it is now.
    this.comment.blur();
    // One that comes back as tall as the edit was isn't measured again, so it keeps that height.
    if (!draft) this.boxHeight = null;
  }

  // The comment in the box, on the lines picked, or null with no words or no lines.
  written() {
    const rows = this.selectedRows(),
      text = this.draft.trim();
    if (!rows.length || !text || !this.root) return null;
    const now = this.idNow(),
      id = this.pending().some((c) => c.id === now) ? commentId() : now, // Another copy of the panel can have added it.
      own = this.sel.whole?.on,
      { at, from, textId, quote, marks, lines, path } = own ?? this.draftLines(this.sel);
    this.placedMarks.set(id, marks.join(","));
    if (own && !this.sel.whole.isNear)
      this.places.set(id, { marks: rows.map(mark), lines: lineLabel(rows, sideOf(this.sel)) });
    return {
      id,
      path,
      side: sideOf(this.sel),
      lines,
      ...(this.pullAt && { pull: this.pullAt }), // Its lines are looked for there only.
      ...(at && { at }), // The commit those are counted in, or none for the file as it is.
      ...(from !== undefined && { from }),
      ...(textId && { textId }),
      quote,
      marks,
      text,
    };
  }

  addComment(cx) {
    const c = this.written();
    if (!c) return;
    this.setPending([...this.pending(), c]);
    this.clearSelection(cx);
    this.settleDraft();
  }

  // Removes a comment at once. It stays here, not in the shared list, until Undo, a send, another
  // session picked or, for one removed on its card, another file picked, so a restart or the other
  // copy never brings back a removed one.
  removeComment(id, from, cx) {
    // With its edit open, what was typed goes with it, so Undo brings that back too.
    if (this.editing === id) {
      this.keepEdit();
      this.endEdit();
      this.settleDraft();
    }
    const list = this.pending(),
      c = list.find((c) => c.id === id);
    if (!c) return;
    const order = this.withRemoved(list).map((item) => item.c.id);
    offeredUndo();
    this.removed.push({ c, before: order.slice(0, order.indexOf(id)), key: this.commentsKey(), from });
    this.setPending(list.filter((c) => c.id !== id));
    cx.notify();
  }

  undoRemove(id, cx) {
    const back = this.removed.find((r) => r.c.id === id);
    if (!back) return;
    this.removed = this.removed.filter((r) => r !== back);
    this.setPending(
      putBack(
        this.pending().map((c) => ({ c })),
        back,
      ).map((item) => item.c),
    );
    cx.notify();
  }

  // The comments as { c }, with the removed ones back in their places as { c, removed: true }: those
  // removed from `from`, or all of them.
  withRemoved(comments, from = null) {
    const key = this.commentsKey();
    return this.removed
      .filter((r) => r.key === key && (!from || r.from === from))
      .reduce(
        putBack,
        comments.map((c) => ({ c })),
      );
  }

  openComment(c, cx) {
    this.setView("list"); // Where its card is.
    const path = this.commentFile(c);
    this.revealed.add(path);
    // The comment, not its first mark: a reload before the jump can move its marks.
    this.jump = c.id;
    // A folded file has no lines to jump to until it loads, even when it is already open.
    if (this.open === path && !this.hidden) this.showOpen(cx);
    else this.pick(path, cx);
    cx.notify();
  }

  // Opens the closed gap an unchanged line is in. Says whether there was one.
  openGapAt(target) {
    const line = target?.startsWith(" ") ? Number(target.slice(1)) : NaN;
    const gap = this.rows.find(
      (row) => row.gap && !row.gap.open && line >= row.gap.first && line < row.gap.first + row.gap.count,
    )?.gap;
    if (gap) this.toggleGap(gap);
    return Boolean(gap);
  }

  jumpToMark() {
    if (!this.jump) return;
    const c = this.pending().find((c) => c.id === this.jump),
      target = c && this.hereOf(c)?.marks[0];
    let index = target ? this.rows.findIndex((row) => row.number !== undefined && mark(row) === target) : -1;
    // A comment on a shown line whose gap is closed: open that gap first.
    if (index < 0 && this.openGapAt(target))
      index = this.rows.findIndex((row) => row.number !== undefined && mark(row) === target);
    if (index >= 0) this.scrollToRow(index, "center");
    if (this.jump === this.editing) this.comment.focus(); // It was sent here to be finished.
    this.jump = null;
  }

  send(cx) {
    // The comments belong to the folder on screen; a send before a refresh caught up would reach another repo's agent.
    if (this.context?.key !== this.key()) return;
    // An open edit goes out as typed, so it's saved first; an emptied one holds the send back.
    if (this.editing) {
      if (!this.keepEdit()) return;
      this.settleDraft();
    }
    const target = this.target(),
      root = this.root,
      on = this.on;
    if (!target) return;
    const to = { address: target.address, chat: chatAt(target.address) };
    // One whose words went while it was being edited, and that says them again, has nothing left to send.
    const due = this.pending().filter((c) => !this.onWay(c)),
      key = this.commentsKey(),
      at = Date.now(),
      git = this.gitIn(),
      base = this.oldAt,
      nameOf = this.namesNow();
    let list = due.filter((c) => c.went !== c.text);
    if (list.length < due.length) {
      this.setPending(this.pending().filter((c) => c.went !== c.text));
      cx.notify();
    }
    if (!list.length) return;
    // It looks sent from here on, and only comes back if it doesn't arrive.
    const ids = new Set(list.map((c) => c.id)),
      waits = this.sending,
      before = this.behind.get(key),
      /** @type {PromiseWithResolvers<void>} */
      turned = Promise.withResolvers(),
      gone = this.removed.filter((r) => r.key === key);
    this.setPending(
      this.pending().map((c) =>
        ids.has(c.id) ? { ...c, goes: { text: c.text, at, to: { label: target.label, address: target.address } } } : c,
      ),
    );
    if (!waits) this.noteSend(key, at);
    this.behind.set(key, turned.promise);
    this.removed = this.removed.filter((r) => r.key !== key);
    this.sentTo = target;
    this.sent = `Sent ${count(list.length, "comment", "comments")} to ${called(target.label, target.address)}`;
    this.sendError = null;
    const here = () => this.root === root && this.on === on; // What came of it is said only where it was sent from.
    cx.spawn(async (cx) => {
      if (waits) {
        await before;
        while (this.isSending(key)) await cx.sleep(100); // Another copy's.
        const now = new Map(this.pending(root, on).map((c) => [c.id, c.text]));
        list = list.filter((c) => now.get(c.id) === c.text);
      }
      this.outgoing.add(key);
      this.noteSend(key, Date.now());
      try {
        if (list.length) await deliver(to, reviewMessage(await linesNow(list, git, { base, nameOf }), root), cx);
        // Comments added, removed or reworded while the send was out are left as they are. One being reworded now has gone too, unless it says something else once that edit ends.
        const sent = new Map(list.map((c) => [c.id, c.text]));
        this.setPending(
          this.pending(root, on).flatMap((c) =>
            sent.get(c.id) !== c.text
              ? [c]
              : c.id === this.editing && this.draft.trim() !== c.text
                ? [{ ...c, went: c.text }]
                : [],
          ),
          root,
          on,
        );
      } catch (e) {
        const failed = `Couldn't send to ${called(target.label, target.address)}`;
        this.setPending(
          this.pending(root, on).map(({ goes, ...c }) => (goes && goes.at !== at ? { ...c, goes } : c)),
          root,
          on,
        );
        if (here()) {
          if (gone.length) offeredUndo();
          this.removed.push(...gone);
          this.sentTo = target;
          this.sent = null;
          this.sendError = `${failed}: ${e?.message ?? e}. Your comments are still here.`;
        }
        const drawn = this.drawn,
          tell = () =>
            notify({ title: failed, body: `${e?.message ?? e}. Your comments are still in Changes.`, level: "error" });
        if (!here()) tell();
        else
          cx.spawn(async (cx) => {
            await cx.sleep(400);
            if (this.drawn === drawn) tell();
          }); // One behind another tab isn't drawn, so its own words would go unseen.
      } finally {
        this.outgoing.delete(key);
        this.noteSend(key, null);
        if (this.behind.get(key) === turned.promise) this.behind.delete(key);
        turned.resolve();
        cx.notify();
      }
    });
    cx.notify();
  }

  // Comments on their way when the copy that sent them closed or reloaded. Nothing can tell whether they arrived, so they come back
  // and say so. It has to be quiet twice, since a computer that wakes can run this before the copy that's still sending says so.
  bringBack() {
    const key = this.commentsKey(),
      lost =
        this.outgoing.has(key) || this.behind.has(key) || this.isSending(key)
          ? []
          : this.pending().filter((c) => c.goes?.to && c.goes.text === c.text);
    if (!lost.length || !this.quiet) {
      this.quiet = lost.length > 0;
      return false;
    }
    const { to } = lost[0].goes,
      it = lost.length === 1;
    this.quiet = false;
    this.setPending(this.pending().map(({ goes, ...c }) => c));
    this.sentTo = to;
    this.sent = null;
    this.sendError = `${called(to.label, to.address)} may have ${it ? "this" : "these"} already: Changes closed while ${it ? "it was" : "they were"} sending. Look there before you send again.`;
    return true;
  }
  get sending() {
    return this.isSending(this.commentsKey());
  }
  isSending(key) {
    return Date.now() - (shared(SENDING)?.[key] ?? 0) < SEND_LIMIT;
  }
  // A send can wait minutes for a session's box to be free, so the copy it's in says again now and then that it's still out.
  noteSend(key, at) {
    const { [key]: _was, ...others } = shared(SENDING) ?? {},
      now = Object.fromEntries(
        Object.entries({ ...others, ...(at && { [key]: at }) }).filter(([, at]) => Date.now() - at < SEND_LIMIT),
      );
    setShared(SENDING, Object.keys(now).length ? now : null);
  }
  renewSends() {
    for (const key of this.outgoing)
      if (Date.now() - (shared(SENDING)?.[key] ?? 0) > SEND_LIMIT / 3) this.noteSend(key, Date.now());
  }

  pin(address, cx) {
    if (this.visit()) leaveChange();
    this.staysOn = null;
    this.giveWhole();
    if (this.lent) this.options = this.optionsOf(null);
    this.lent = false;
    this.pinned = address;
    this.sent = null;
    this.sendError = null;
    this.removed = [];
    this.keepTyped();
    this.clearSelection(cx);
    this.refresh(cx);
    if (this.root) this.restoreTyped(); // The same checkout, which no load brings back.
  }

  // Moves through "Follow the active pane" and then each session, wrapping.
  step(by, cx) {
    const order = [null, ...this.sessions().map((s) => s.address)];
    const at = Math.max(0, order.indexOf(this.pinned));
    this.pin(order[(at + by + order.length) % order.length], cx);
  }

  stepFile(by, cx) {
    const shown = this.shownFiles();
    if (!shown.length) return;
    const at = shown.findIndex((f) => f.path === this.open);
    const next = at < 0 ? (by > 0 ? 0 : shown.length - 1) : Math.max(0, Math.min(shown.length - 1, at + by));
    if (shown[next].path !== this.open) this.pick(shown[next].path, cx, by);
    else this.fileScroll.scroll_to_item(next);
  }

  // The first and last diff lines on screen, from a scroll offset (the current one by default),
  // against the rows' places as placed now unless given others.
  visibleRows(top = this.diffScroll.offset().y, spans = this.spans()) {
    const height = this.diffScroll.viewport_size().height;
    const first = spans.at(top).index,
      last = spans.at(top + height - 1).index;
    if (!this.split || !this.cells.length) return [first, last];
    const lines = (k) => {
      const cell = this.cells[Math.max(0, Math.min(this.cells.length - 1, k))];
      return [cell.hunk, cell.note, cell.left, cell.right].filter((i) => i !== undefined && i !== null);
    };
    return [Math.min(...lines(first)), Math.max(...lines(last))];
  }

  // From the change last jumped to while it's on screen, else from the top row shown.
  stepChange(by) {
    if (!this.changes?.length) return;
    const [first, last] = this.visibleRows();
    const anchor = this.changeAt >= first && this.changeAt <= last ? this.changeAt : first;
    this.changeAt = stepChange(this.changes, anchor, by);
    this.scrollToRow(this.changeAt, "center");
    // A changed word past the half's edge, or the line's start when the whole line changed.
    const [from, to] = this.rows[this.changeAt] ? (changeOf(this.rows[this.changeAt]) ?? [0, 0]) : [0, 0];
    this.revealSpan(this.changeAt, from, to);
  }

  openFind(text, cx) {
    if (this.view() === "reader" && cx) this.showView("list", cx);
    this.findOpen = true;
    if (text !== undefined) {
      this.findInput.set_value(text);
      this.setQuery(text);
    }
    this.findInput.focus();
  }

  closeFind(cx) {
    this.findOpen = false;
    this.findInput.set_value("");
    this.setQuery("");
    this.findInput.blur();
    this.handle.focus();
    cx.notify();
  }

  setQuery(text) {
    this.query = text;
    this.findMatchesNow();
    this.findFrom(this.visibleRows());
  }

  // Starts at the first match from the top row shown, like an editor's find, and
  // scrolls to it only when it's off screen, so a reload doesn't jump the view. A reload
  // leaves the sideways scroll alone too: only a new query reveals the match across.
  findFrom(/** @type {number[]} */ [top, bottom], reveal = true) {
    if (!this.matches.length) return;
    this.findAt = Math.max(
      0,
      this.matches.findIndex((m) => m.row >= top),
    );
    const match = this.matches[this.findAt];
    if (match.row < top || match.row > bottom) this.scrollToRow(match.row, "center");
    if (reveal) this.revealMatch(match);
  }

  // Side by side, scrolls both halves sideways just enough to show these characters of a row,
  // with some of the line around them; render clamps it to the longest line.
  revealSpan(index, from, to) {
    const row = this.rows[index];
    if (!this.split || !row || this.wrapping()) return;
    const cw = charWidth(settings().font_size),
      view = this.codeWidth(),
      margin = 40;
    const start = displayColumns(row.text.slice(0, from)) * cw,
      end = displayColumns(row.text.slice(0, to)) * cw;
    if (start < this.diffX) this.diffX = Math.max(0, Math.floor(start - margin));
    else if (end > this.diffX + view) this.diffX = Math.ceil(Math.min(start - margin, end - view + margin));
  }

  findMatchesNow() {
    this.matches = findMatches(this.rows, this.query);
    this.matchesByRow = new Map();
    this.matches.forEach((m, index) => {
      if (!this.matchesByRow.has(m.row)) this.matchesByRow.set(m.row, []);
      this.matchesByRow.get(m.row).push({ ...m, index });
    });
    this.findAt = this.matches.length ? Math.min(Math.max(this.findAt, 0), this.matches.length - 1) : -1;
  }

  stepFind(by) {
    const count = this.matches.length;
    if (!count) return;
    this.findAt = (this.findAt + by + count) % count;
    const match = this.matches[this.findAt];
    this.scrollToRow(match.row, "center");
    this.revealMatch(match);
  }

  // A match's offsets are in the file's own text, where a tab is one character.
  revealMatch(match) {
    const row = this.rows[match.row];
    if (row) this.revealSpan(match.row, drawnOffset(row, match.from), drawnOffset(row, match.to));
  }

  // A commit has a list of its own, as a pull request does, and the last one is another commit after the next.
  viewedKey(root = this.root, on = this.on, { compare, pull, commit, head = this.head } = this.options) {
    const one = { pull, commit: `commit:${commit}`, last: `last:${head}` }[compare] ?? compare;
    return `viewed:${on ?? ""}:${root}:${one}`;
  }
  // The list all commits shared before that. The last one opened left only files of its own in it, so it's that one's, and only a
  // commit that has every tick in it, as it was ticked, takes it.
  sharedKey(root, on, { compare }) {
    return compare === "commit" || compare === "last" ? `viewed:${on ?? ""}:${root}:${compare}` : null;
  }
  takeShared(files, hashes, root, on, options) {
    const key = this.sharedKey(root, on, options),
      shared = readTicks(key),
      isIts = ([path, sig]) =>
        files.some((f) => f.path === path && sig === (f.fresh ? `blob:${hashes[path]}` : viewedSig(f)));
    if (!Object.keys(shared).length || !Object.entries(shared).every(isIts)) return;
    this.setViewedStore({ ...shared, ...this.viewedStore(root, on, options) }, root, on, options);
    localStorage.removeItem(key);
  }

  viewedStore(root = this.root, on = this.on, options = this.options) {
    return readTicks(this.viewedKey(root, on, options));
  }

  setViewedStore(store, root = this.root, on = this.on, options = this.options) {
    const key = this.viewedKey(root, on, options);
    if (Object.keys(store).length) localStorage.setItem(key, JSON.stringify(store));
    else localStorage.removeItem(key);
  }

  // `next` runs once it's ticked, for a view with its own way on.
  toggleViewed(cx, file = this.files.find((f) => f.path === this.open), next = null) {
    const root = this.root,
      on = this.on,
      context = this.context,
      options = { ...this.options, head: this.head };
    if (!file || !root) return;
    if (file.viewed) {
      const store = this.viewedStore(root, on);
      delete store[file.path];
      this.setViewedStore(store, root, on);
      file.viewed = false;
      cx.notify();
      return;
    }
    const mark = (sig, cx) => {
      const store = this.viewedStore(root, on, options);
      store[file.path] = sig;
      this.setViewedStore(store, root, on, options);
      if (this.viewedKey(root, on) !== this.viewedKey(root, on, options)) return; // The file is another change there, with a tick of its own.
      // The list can have been read again since the page was, and the file changed: what you haven't seen isn't ticked.
      const listed = this.files.find((f) => f.path === file.path && f.fresh === file.fresh && (f.sig ?? sig) === sig);
      for (const one of [file, listed]) if (one) Object.assign(one, { sig, viewed: true });
      if (next) {
        next(cx);
        return;
      }
      // Ticking Viewed moves on to the next file not viewed yet, unless another file opened meanwhile.
      if (this.open !== file.path) return;
      const shown = this.shownFiles(),
        at = nextUnviewed(
          shown,
          shown.findIndex((f) => f.path === file.path),
        );
      if (at >= 0) this.pick(shown[at].path, cx);
    };
    if (!file.fresh) {
      mark(file.sig, cx);
      cx.notify();
      return;
    }
    // An untracked file is remembered by its blob hash, so its text changing counts as a new diff.
    cx.spawn(async (cx) => {
      const r = await exec("git", [...READ, "hash-object", "--", file.path], { cwd: root, on });
      if (r.code !== 0 || !this.current(context)) return;
      mark(`blob:${r.stdout.trim()}`, cx);
      cx.notify();
    });
  }

  // Whether the filter box and file list sit in a column beside the diff, or over it in a panel too
  // narrow for both.
  columned() {
    return this.width >= BESIDE_AT;
  }
  listWidth() {
    return this.columned() ? listColumn(this.width) : this.width;
  }
  diffWidth() {
    return this.columned() ? this.width - this.listWidth() : this.width;
  }

  wrapping() {
    return readWrap(shared(WRAP_KEY));
  }

  // Whether each view takes the whole width: Reader is a page to read unless you say so, and List's
  // diff fills the panel unless you say so.
  wide(view = this.view()) {
    return isWide(`changes.${view}`, view === "list");
  }
  // Whether the two differ here. In List that's also where only the full width goes side by side. Lines that
  // don't wrap would run past a readable width, so there it changes nothing.
  canWiden(view = this.view()) {
    return view === "reader"
      ? widens(this.reader.room())
      : this.wrapping() && (this.diffWidth() >= SIDES_AT || widens(this.diffWidth(), codeCap(settings().font_size)));
  }
  // Side by side is most of what List's full width gives, so picking its width also lets go of one picked by hand.
  pickWide(wide) {
    if (this.view() === "list") this.splitOverride = null;
    setWide(`changes.${this.view()}`, wide);
  }
  autoSplit() {
    return this.diffWidth() >= SIDES_AT && (this.wide("list") || !this.wrapping());
  }

  // How many columns of code fit beside the numbers while wrapping, each half's side by side, with
  // WRAP_MARGIN clear at the right under the scrollbar; 0, so nothing wraps, while off or before
  // the panel is measured.
  // `rows` are those of a diff that isn't shown yet, whose numbers can take another width.
  wrapColumns(size, rows = null) {
    if (!this.wrapping() || !this.width) return 0;
    // At the readable width only the words stop short: the rows and their colors still run to the panel's edge, so
    // the space past the words reads as room left over rather than as a diff cut off.
    const room = this.split ? (this.diffWidth() - 1) / 2 : this.diffWidth();
    const code =
      (this.wide("list") ? room : Math.min(room, codeCap(settings().font_size))) -
      this.codeInset(
        this.split ? 1 : (rows ? numberColumns(rows) : this.numberColumns).length,
        size,
        rows ? lineNumberDigits(rows) : undefined,
      );
    return Math.max(8, Math.floor((code - WRAP_MARGIN) / charWidth(size)));
  }

  // Where each long line breaks, by row, and how many lines each list row draws (a side-by-side
  // cell as many as its taller half). Kept until the rows, the view or the width change, since a
  // long diff takes a while to measure: longer than a draw may, so at another width one keeps the breaks it has
  // until `wrapSoon`, which measures it `now`, outside a draw, as a load does.
  wrapped(size, now = false) {
    const wanted = this.wrapColumns(size),
      kept = this.wraps,
      same = kept?.rows === this.rows;
    if (same && kept.split === this.split && kept.columns === wanted) return kept;
    const waits = same && !now && Boolean(wanted) && this.rows.length > WRAP_NOW,
      columns = waits ? kept.columns : wanted;
    if (waits && kept.split === this.split) return kept;
    const breaks = waits ? kept.breaks : new Map(),
      lines = new Map(),
      { rows, split, cellAt } = this;
    for (let i = 0; columns && i < rows.length; i++) {
      const at = waits ? breaks.get(i) : breaksOf(rows[i], columns);
      if (!at?.length) continue;
      if (!waits) breaks.set(i, at);
      const k = split ? (cellAt[i] ?? i) : i;
      lines.set(k, split ? Math.max(lines.get(k) ?? 1, at.length + 1) : at.length + 1);
    }
    this.wraps = { rows: this.rows, split: this.split, columns, breaks, lines };
    return this.wraps;
  }
  // Asked for by a draw at another width than its long diff is wrapped for, and done once the width has stopped changing.
  wrapSoon(cx) {
    const columns = this.wrapColumns(settings().font_size);
    if (this.wrapsTo === columns || columns === this.wraps.columns) return;
    this.wrapsTo = columns;
    cx.timer.after(WRAP_WAITS, (cx) => {
      if (this.wrapsTo !== columns) return; // Another one waits.
      cx.spawn(async (cx) => {
        const { rows } = this;
        await measured(rows, columns, cx);
        if (this.wrapsTo !== columns) return;
        this.wrapsTo = null; // For other rows the next draw asks again.
        if (this.rows === rows) {
          this.wrapped(settings().font_size, true);
          this.placeRows();
        }
        cx.notify();
      });
    });
  }
  // Where each row goes, outside a draw too.
  placeRows() {
    const size = settings().font_size;
    this.plainSpans(this.listCount(), rowHeight(size), this.wrapped(size).lines);
  }

  // The same for drawing a row, which asks several times a row on every frame: what the draw worked out, while the rows
  // are still the ones it was for.
  drawnWraps(size) {
    const kept = this.wraps;
    return kept && kept.rows === this.rows && kept.split === this.split ? kept : this.wrapped(size);
  }

  // Flips the view from what the width picked; once the width would pick the same, it follows the width again.
  toggleSplit() {
    const next = !this.split;
    this.splitOverride = next === this.autoSplit() ? null : next;
  }

  // One setting for this panel, Files and every copy of each: setShared redraws them all.
  toggleWrap() {
    setShared(WRAP_KEY, !this.wrapping());
  }

  // The tab on screen when it holds only copies of this panel, so closing it ends no terminal.
  reviewTab() {
    const tab = spaces()
      .find((s) => s.active)
      ?.tabs.find((t) => t.active);
    const inTab = tab ? panes().filter((p) => p.tab === tab.id) : [];
    return inTab.length && inTab.every((p) => p.mod === "tc-changes") ? tab : null;
  }

  // A Changes tab's pane says which checkout it shows.
  nameTabPane() {
    if (!props()?.bare && this.root) nameTabPane("tc-changes", basename(this.root));
  }

  // Opens the panel as a tab, or closes the Changes tab on screen.
  toggleTab() {
    if (!firstCopy(tabToggle)) return;
    const tab = this.reviewTab();
    if (tab && changesSending()) {
      notify({ title: "Changes is still sending", body: "Close it once that's done.", level: "info" });
      return;
    }
    if (tab) {
      closeTab(tab.id);
      return;
    }
    // Following focus, the new tab's own pane takes focus, so it starts from what's on screen now.
    const view = this.view(),
      place = view === "reader" ? this.reader.place() : null,
      open = view === "reader" ? (place?.path ?? null) : this.open;
    const visit = this.visit();
    setShared(HANDOFF, {
      pinned: visit ? null : this.pinned,
      location: this.location(),
      compare: visit ? this.options.compare : null,
      commit: visit ? this.options.commit : null,
      pull: visit ? this.options.pull : null,
      view,
      open,
      line: place?.line ?? null,
      revealed: Boolean(open && this.revealed.has(open)),
      at: Date.now(),
    });
    if (visit) closeChange(); // Else the side has the same code beside it.
    run("tab.new", { name: "Changes", mod: "tc-changes" });
  }

  // Shows the open file in the Files panel, on the same session, at the first line on
  // screen that the working tree has (a removed line's number is the old file's).
  openInFiles(cx) {
    const file = this.files.find((f) => f.path === this.open);
    if (!file || (file.status === "D" && !file.onDisk) || !this.root) return;
    const [first] = this.visibleRows();
    const line = this.rows.slice(first).find((row) => row.kind === "+" || row.kind === " ")?.number ?? null;
    this.showFileAt(file.path, line, cx, this.revealed.has(file.path));
  }
  // At a line as this counts it, which a commit's own version can count another way than the file does by now.
  showFileAt(path, line, cx, revealed = false) {
    const { root, base } = this,
      show = (line) => this.showInFiles(root, path, line, revealed);
    if (!line || !base?.to) return show(line);
    const git = this.gitIn();
    cx.spawn(async () => {
      const [at] = await linesNow([{ at: base.to, path, lines: `${line}` }], git);
      if (this.root === root) show(Number.parseInt(at.lines)); // Where the line went, or where it was once it's gone.
    });
  }
  // Runs git in the folder that's shown now, whichever one is by the time it answers.
  gitIn() {
    const { root, on } = this;
    return (args) =>
      exec("git", [...READ, ...args], { cwd: root, on }).catch((e) => ({ code: 1, stdout: "", stderr: `${e}` }));
  }

  showInFiles(root, path, line = null, revealed = false, section = null) {
    // With its agent, which Files' header names while a Changes tab has the focus.
    const { cwd, on, target } = this.location();
    setShared(FILES_HANDOFF, {
      press: this.visit()?.at ?? null, // Files stays in that folder too, for as long as this does.
      pinned: this.pinned,
      location: { cwd, on, target },
      root,
      path,
      line,
      section,
      from: "changes",
      tab: this.tabReturn(),
      revealed,
      at: Date.now(),
    });
    run("layout.select", { stack: "panel-body", child: "files" });
    run("layout.show", { id: "panel" });
  }

  // From a Changes tab, where Files' Back returns: this tab's pane, and the side panel as it
  // was before Files opened in it. The side panel's own copy returns to itself, so null.
  tabReturn() {
    if (props()?.bare === true) return null;
    const tab = this.reviewTab();
    const pane = tab && panes().find((p) => p.tab === tab.id && p.mod === "tc-changes");
    if (!pane) return null;
    const node = (n, id) => (n?.id === id ? n : ((n?.children ?? []).map((c) => node(c, id)).find(Boolean) ?? null));
    const root = layout();
    return {
      pane: pane.pane,
      panel: { hidden: Boolean(node(root, "panel")?.hidden), active: node(root, "panel-body")?.active ?? "changes" },
    };
  }

  // tc-files' "Back to changes": show its session and file again. Only the copy in the side
  // panel takes it, since that's the one the button switches to; a Changes tab stays as it was.
  takeBack(cx) {
    const back = shared(BACK_HANDOFF);
    if (!back || props()?.bare !== true) return;
    setShared(BACK_HANDOFF, null);
    if (Date.now() - back.at > 10000) return;
    this.pinned = back.pinned ?? null;
    if (back.location && !this.visit()) this.lastFocus = back.location;
    if (back.revealed) this.revealed.add(back.path);
    // Already showing that folder with the file listed: open it now, else once refresh lists it.
    if (this.view() === "reader") this.reader.goTo(back.path);
    else if (this.context?.key === this.key() && this.files.some((f) => f.path === back.path)) this.pick(back.path, cx);
    else this.wantOpen = { path: back.path, revealed: back.revealed };
  }

  // What the Plan button looks for: the shown session's tc.plan label, else a plan naming its checkout.
  planWant() {
    const { cwd, on, target } = this.location();
    const label = target ? (terminals().find((t) => t.address === target)?.labels?.[PLAN_LABEL] ?? null) : null;
    if (label) return { key: JSON.stringify([on, target, label]), on, target, label, root: null };
    // A guess needs the checkout, which the changes refresh finds: until it has, keep looking.
    const caughtUp = this.context?.key === this.key() && !(this.loading && !this.root);
    if (!caughtUp) return { key: JSON.stringify([on, cwd, target, "waiting"]), on, target, waiting: true };
    return { key: JSON.stringify([on, cwd, target, this.root, this.branch]), on, target, label: null, root: this.root };
  }

  // Reads the plan again when what it looks for changed, or always when forced (its folder changed).
  loadPlan(cx, force = false) {
    const want = this.planWant(),
      last = this.plan;
    if (!force && last?.key === want.key) return;
    if (last?.loading && last.key === want.key) {
      last.again = true;
      return;
    }
    // A reload of the same plan keeps its button as it was until the new count arrives.
    // So does one found before for this session and branch, since the button comes into the header beside others.
    const same = last?.key === want.key ? last : (plansFound.get(want.key) ?? null);
    const state = {
      key: want.key,
      on: want.on,
      loading: true,
      path: same?.path ?? null,
      guessed: same?.guessed ?? false,
      progress: same?.progress ?? null,
      error: null,
    };
    this.plan = state;
    if (want.on) this.stopPlanWatch();
    if (want.waiting) return;
    cx.spawn(async (cx) => {
      try {
        if (debugDelay()) await cx.sleep(debugDelay());
        // With nowhere to look this would end inside the draw that started it, where no redraw can be asked for.
        if (!want.root && !want.label && !checking()) await cx.sleep(0);
        let path = labelPath(want.label, home(), Boolean(want.on)),
          text = null,
          guessed = false,
          named = Boolean(path);
        if (path) text = await readTextFile(path, { on: want.on }).catch(() => null);
        else if (want.root) {
          const head = await exec("git", [...READ, "rev-parse", "--abbrev-ref", "HEAD"], {
            cwd: want.root,
            on: want.on,
          }).catch(() => null);
          const checkout = {
            root: want.root,
            home: want.on ? null : home(),
            branch: head?.code === 0 ? head.stdout.trim() : null,
          };
          const own = checkout.branch && `~/docs/${checkout.branch.split("/").at(-1)}/plan.md`,
            mine = own ? await taskPlan(own, want.on) : null;
          if (this.plan !== state) return;
          state.awaits = own && !mine ? own : null;
          if (mine) {
            ({ path, text } = mine);
            guessed = named = true;
          }
          // The plans that don't name this checkout are kept, so a saved plan costs one read rather
          // than all of them. What's kept holds while the plans folder is watched, or on another
          // machine, which can't be, while the plan's checksum is the same.
          const key = JSON.stringify([want.on, checkout]);
          if (this.planNames?.key !== key) this.planNames = { key, on: want.on, others: new Map() };
          const { others } = this.planNames;
          if (!mine)
            for (const { path: file, sum = "" } of (await planFiles(want.on).catch(() => [])).slice(0, GUESS_FILES)) {
              if (others.get(file) === sum && (sum || !want.on)) continue;
              const body = await readTextFile(file, { on: want.on }).catch(() => null);
              if (this.plan !== state) return;
              if (body === null) continue;
              if (namesCheckout(body, checkout)) {
                path = file;
                text = body;
                guessed = true;
                break;
              }
              others.set(file, sum);
            }
        }
        if (this.plan !== state) return;
        Object.assign(state, {
          path,
          guessed,
          progress: text === null ? null : planProgress(text),
          error: path && text === null ? `Couldn't read ${path}` : null,
        });
        plansFound.delete(want.key);
        if (path && text !== null) plansFound.set(want.key, { path, guessed, progress: state.progress });
        if (plansFound.size > PLANS_KEPT) plansFound.delete(plansFound.keys().next().value);
        // Only this computer's folders can be watched; another machine's plan is polled. A labelled
        // plan's folder can be busy, so its watch reacts to the plan file alone; a guess watches the
        // whole plans folder.
        if (!want.on && !checking()) this.watchPlan(named ? dirname(path) : planDir(), named ? path : null, cx);
      } catch (e) {
        if (this.plan === state) state.error = String(e?.message ?? e);
      } finally {
        if (this.plan === state) {
          state.loading = false;
          state.loadedAt = Date.now();
          // The next read compares against this count, so show it before handing over.
          if (
            !same ||
            state.path !== same.path ||
            state.guessed !== same.guessed ||
            state.error !== same.error ||
            JSON.stringify(state.progress) !== JSON.stringify(same.progress)
          )
            cx.notify();
          if (state.again) this.loadPlan(cx, true);
        }
      }
    });
  }

  // Reloads the plan when its folder changes: for `file`, only when that file (or the whole folder) changed.
  watchPlan(dir, file, cx) {
    const id = `${dir}|${file ?? ""}`;
    if (this.planWatch?.id === id) return;
    this.stopPlanWatch();
    const watch = { id, file };
    this.planWatch = watch;
    const same = (a, b) => watchedPath(a).toLowerCase() === watchedPath(b).toLowerCase();
    cx.spawn(async (cx) => {
      try {
        while (this.planWatch === watch) {
          watch.pending = watchFolder(dir, watch);
          const paths = await watch.pending;
          const relevant = file ? paths.some((p) => same(p, file) || same(p, dir)) : paths.length > 0;
          for (const plan of [...(this.planNames?.others.keys() ?? [])])
            if (paths.some((p) => same(p, plan) || same(p, dir))) this.planNames.others.delete(plan);
          if (relevant && this.planWatch === watch) this.loadPlan(cx, true);
        }
      } catch {
        if (this.planWatch === watch) this.stopPlanWatch();
      }
    });
  }

  stopPlanWatch() {
    if (this.planWatch && !this.planNames?.on) this.planNames = null; // Nothing says when those change now.
    this.planWatch?.pending?.cancel();
    this.planWatch = null;
  }

  // A watch can miss a save too. A count of what's done is no use by the second, so once a minute does.
  // A task's own folder that isn't there yet can't be either, and looking there is one quick read.
  pollPlan(cx) {
    const plan = this.plan;
    if (!plan || plan.loading || window()?.visible === false) return;
    const now = Date.now(),
      loaded = now - (plan.loadedAt ?? 0);
    if (loaded >= 60000) {
      if (this.planWatch && !this.planWatch.file) this.planNames = null;
      this.loadPlan(cx, true);
      return;
    }
    if (plan.on || !plan.awaits || Math.min(loaded, now - (plan.lookedAt ?? 0)) < 10000) return;
    plan.lookedAt = now;
    cx.spawn(async (cx) => {
      if ((await taskPlan(plan.awaits)) && this.plan === plan) this.loadPlan(cx, true);
    });
  }

  // In Docs, or as a page in Files when Docs doesn't list it.
  openPlan() {
    const { path, on, error } = this.plan ?? {};
    if (!path || error) return;
    const file = slash(path),
      at = file.lastIndexOf("/");
    if (!on && inDocs(file)) openDoc(file);
    else this.showInFiles(file.slice(0, at), file.slice(at + 1));
  }

  reveal(cx) {
    if (!this.open) return;
    this.revealed.add(this.open);
    this.pick(this.open, cx);
  }

  // Forced, so it runs while the window is in the background too. A load already
  // out under the old options throws its result away and starts this one when it ends.
  setOption(name, value, cx) {
    if (this.options[name] === value) return;
    if (name === "compare") {
      this.giveWhole();
      this.lent = false;
    }
    this.options = { ...this.options, [name]: value };
    if (name === "wholeFile") this.lentWhole = null;
    const { compare } = this.visit() || this.lent ? readOptions(localStorage.getItem("options")) : this.options,
      wholeFile = this.options.wholeFile && !this.lentWhole;
    localStorage.setItem("options", JSON.stringify({ ...this.options, compare, wholeFile, v: OPTIONS_VERSION }));
    this.refresh(cx, true);
    cx.notify();
  }

  refreshIfDue(cx) {
    const active = window()?.active !== false,
      context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading) return;
    const now = Date.now(),
      due = context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt;
    // A session's commit would move the rows as you go to press one.
    if (!this.still.waits(due) && due) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async (cx) => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root, watch);
          const paths = await watch.pending;
          this.noteChanged(context, root, paths);
          if (paths.length && context.watch === watch && this.current(context)) {
            context.dirtyAt = Date.now() + 1;
            this.refreshIfDue(cx);
          }
        }
      } catch {
        if (context.watch === watch) context.watch = null;
      }
    });
  }

  // Untracked files the folder watch saw change, by their path under `root`, so the next
  // refresh counts their lines again. The watch's paths are absolute, with either slash; a
  // batch naming the root itself means anything may have changed, so every count goes.
  noteChanged(context, root, paths) {
    const base = watchedPath(root).toLowerCase(),
      prefix = base + "/";
    context.touched ??= new Set();
    for (const raw of paths) {
      const path = watchedPath(raw);
      if (path.toLowerCase() === base) context.touchedAll = true;
      else if (path.toLowerCase().startsWith(prefix)) context.touched.add(path.slice(prefix.length));
    }
  }

  // The untracked counts already read this visit, put on `files` now; returns the files still
  // to read, at most UNTRACKED_COUNTED. A count from opening a file past that cap is kept too.
  applyUntracked(files, context) {
    const counts = (context.untracked ??= new Map());
    if (context.touchedAll) counts.clear();
    for (const path of context.touched ?? []) counts.delete(path);
    context.touched = new Set();
    context.touchedAll = false;
    const fresh = files.filter((f) => f.fresh);
    for (const f of fresh) if (counts.has(f.path)) f.add = counts.get(f.path);
    return fresh.filter((f) => !counts.has(f.path)).slice(0, UNTRACKED_COUNTED);
  }

  // Each untracked file's line count, so the header's totals match the sidebar's before the
  // file is opened. A count is kept for the visit and read again only once the watch reports
  // the file changed (with no watch, as on another machine, opening it updates it). A file
  // too big to read or binary counts 0, as the sidebar leaves one over 1 MB out.
  // Returns how many files it read.
  async countUntracked(files, context, root) {
    const counts = (context.untracked ??= new Map());
    const unread = this.applyUntracked(files, context);
    // A few at a time: each is a read off the UI thread, and a new checkout can have hundreds.
    for (let i = 0; i < unread.length; i += 8) {
      await Promise.all(
        unread.slice(i, i + 8).map(async (f) => {
          const text = await readTextFile(under(root, f.path), { on: context.on }).catch(() => null);
          counts.set(f.path, text === null || text.includes("\0") ? 0 : countLines(text));
          f.add = counts.get(f.path);
        }),
      );
    }
    return unread.length;
  }

  // A refresh lists its files first and counts their untracked lines after, so a checkout with
  // hundreds of new files (or reads that go to another machine) doesn't hold the list back.
  showUntracked(files, context, root, cx) {
    cx.spawn(async (cx) => {
      const read = await this.countUntracked(files, context, root);
      if (!read || !this.current(context) || this.files !== files) return;
      this.reader.holdPlace();
      this.reader.compose(); // Its list goes by these counts.
      cx.notify();
    });
  }

  // One visit to a folder: results from an earlier visit to the same folder are stale too.
  current(context) {
    return this.context === context && this.key() === context.key;
  }

  refresh(cx, force = false) {
    const { cwd, on } = this.location(),
      next = this.key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      this.context?.watch?.pending?.cancel();
      this.keepTyped();
      // What each folder's list was narrowed to, so closing what a press opened puts that back too.
      if (this.context) this.narrowed.set(this.context.key, this.filter);
      const words = this.narrowed.get(next) ?? "";
      this.context = { key: next, on, dirtyAt: 0 };
      this.root = null;
      this.files = [];
      this.open = null;
      this.base = null;
      this.hidden = null;
      this.truncated = false;
      this.setLines([]);
      this.error = null;
      this.note = null;
      this.limited = false;
      this.sent = null;
      this.sendError = null;
      this.sel = null;
      this.editing = null;
      this.stash = null;
      this.draft = "";
      setWords(this.comment, "");
      this.filter = words;
      this.filterInput.set_value(words);
      this.revealed = new Set();
      this.gaps = closedGaps();
      this.jump = null;
      this.loading = false;
      this.focusInput.set_value("");
      this.reader.clear();
      this.wantLine = null;
      this.loose = 0;
    }
    // A load left behind in another folder (a slow git, a read that never ends) must not hold this one.
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      if (now - this.began > GOES_ON_MS) this.goesOn = [];
      return;
    }
    if (visiting) this.goOn();
    if (this.loading) return;
    if (force || (context.catchUp && !context.dirtyAt)) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: force || visiting || context.catchUp,
      allowInactive: force || visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    const options = this.options,
      wanting = this.wantOpen;
    let same = false,
      told = false; // Whether the panel now shows what this look found.
    // A folder's checkout is looked up once per visit, so a repo made inside the folder shows on
    // the next visit. A failed reload on the kept root looks it up again at once, so a repo that
    // went away reads as no repo, not git's own error.
    const keptTop = context.top;
    let lookAgain = false;
    cx.spawn(async (cx) => {
      try {
        if (debugDelay()) await cx.sleep(debugDelay());
        const top = keptTop ?? (await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }));
        if (!this.current(context)) return;
        if (top.code !== 0) {
          this.root = null;
          this.base = null;
          this.files = [];
          this.setLines([]);
          this.open = null;
          this.error = NO_REPO;
          return;
        }
        context.top = top;
        const root = top.stdout.trim(),
          git = (args) => exec("git", [...READ, ...args], { cwd: root, on }),
          fetching = (args) => exec("git", [...READ, ...args], { cwd: root, on, timeout: FETCH_MOST }),
          gh = (args) => exec("gh", args, { cwd: root, on, timeout: GH_MOST }).catch(() => ({ code: 1 }));
        this.watch(root, context, cx);
        const dirtyFrom = context.dirtyAt; // What changes from here on may be missing from the branch and base.
        const asked = git(["rev-parse", "HEAD", "--abbrev-ref", "HEAD"]).then(async (head) => {
          const [commit, branch] = head.stdout.trim().split(/\r?\n/),
            hasHead = head.code === 0;
          return {
            hasHead,
            commit,
            branch,
            base: hasHead
              ? await compareBase({ git, fetching, gh }, options, commit, (context.branchBase ??= {}))
              : null,
          };
        });
        asked.catch(() => {}); // Thrown where it's awaited, if this look gets that far.
        const scan = await repoStatus(root, on, request, cx, () => this.context === context);
        if (!scan || !this.current(context)) return;
        const { status, started, pollAt, watchAt } = scan;
        context.lastStatus = started;
        context.pollAt = pollAt;
        context.watchAt = watchAt;
        // Only the timer asked, and nothing on disk was reported to change, up to this scan too.
        const quiet = !visiting && !force && !context.dirtyAt && Boolean(context.watch);
        // A failed scan still answers the edit that asked for it: retrying at once would spin.
        if (context.dirtyAt <= Math.min(dirtyFrom, started)) context.dirtyAt = 0;
        if (scan.error) throw scan.error;
        if (status.code !== 0) throw new Error(gitSays(status.stderr));
        if (request.urgent && request.after > started) context.catchUp = true;
        const entries = status.stdout.split("\0").filter(Boolean),
          { hasHead, commit, branch, base } = await asked;
        // Git says what it said last time, and so do the marks and options: the files and their changes still stand.
        // Asked in full at least once a minute, in case the watch missed something.
        const marks = { ...options, head: commit },
          viewedKey = this.viewedKey(root, on, marks),
          says = () => JSON.stringify([status.stdout, commit, branch, base, localStorage.getItem(viewedKey)]);
        same =
          quiet &&
          context.seen?.said === says() &&
          context.seen.options === options &&
          context.seen.view === this.view() &&
          started - context.seen.at < FULL_AGAIN &&
          !this.wantOpen;
        if (same) {
          told = true;
          if (this.view() === "reader") await this.reader.load(context, cx, true);
          return;
        }
        context.seen = null;
        const flags = diffFlags(options);
        // Tracked changes: from the base to the working tree, or with no commit yet, what's staged and not.
        const tracked = [],
          stats = {};
        if (base) {
          const listed = await git(["diff", ...between(base), "--raw", "--numstat", "-z", ...flags]);
          if (listed.code !== 0) throw new Error(gitSays(listed.stderr));
          const { names, counts } = splitRaw(listed.stdout);
          tracked.push(...parseNameStatus(names));
          parseNumstat(counts, stats);
        } else if (options.compare !== "unpushed") {
          for (const entry of entries)
            if (!entry.startsWith("??"))
              tracked.push({ letter: entry.slice(0, 2).includes("D") ? "D" : "A", path: entry.slice(3) });
          for (const side of tracked.length ? [["--cached"], []] : []) {
            const result = await git(["diff", ...side, "--numstat", "-z", "--no-renames", ...flags]);
            if (result.code !== 0) throw new Error(gitSays(result.stderr));
            parseNumstat(result.stdout, stats);
          }
        }
        // Git before 2.52 keeps files whose only changes are the hidden whitespace in the names, though not in the counts.
        const spaceOnly = ({ path, status, fresh }) =>
          options.hideWhitespace && base && status === "M" && !fresh && !stats[path];
        const all = changedFiles(tracked, base?.to || options.compare === "unpushed" ? [] : entries).filter(
          (file) => !spaceOnly(file),
        );
        const files = all.slice(0, LIMITS.maxFiles).map((f) => ({ ...f, ...(stats[f.path] ?? { add: 0, del: 0 }) }));
        this.applyUntracked(files, context);
        // Untracked files are hashed only when they carry a viewed mark to check.
        const stored = this.viewedStore(root, on, marks),
          hashes = {};
        const hashMarked = async (stored) => {
          const marked = files
            .filter((f) => f.fresh && stored[f.path] !== undefined && !hashes[f.path])
            .map((f) => f.path);
          for (let i = 0; i < marked.length; i += 100) {
            const chunk = marked.slice(i, i + 100),
              r = await git(["hash-object", "--", ...chunk]);
            if (r.code === 0)
              r.stdout
                .trim()
                .split("\n")
                .forEach((sha, k) => {
                  hashes[chunk[k]] = sha;
                });
          }
        };
        await hashMarked({ ...readTicks(this.sharedKey(root, on, marks)), ...stored });
        // -w leaves out files whose only changes are whitespace, so their marks are pruned against
        // the list git gives without it, and kept for when whitespace shows again. With no marks, that list is only
        // needed to tell whether whitespace is all that changed.
        const unhidden =
          options.hideWhitespace && base && all.length <= LIMITS.maxFiles && (Object.keys(stored).length || !all.length)
            ? await git(["diff", ...between(base), "--name-only", "-z"])
            : null;
        // The pointer may have come to the list since this look began.
        const wanted = () => this.current(context) && this.options === options;
        if (!visiting && !force) await this.still.settles(cx, wanted);
        if (!wanted()) return;
        await hashMarked(this.viewedStore(root, on, marks)); // One ticked during that wait.
        if (!wanted()) return;
        // Read again: a Viewed click during the hashing above wrote a newer copy.
        this.takeShared(files, hashes, root, on, marks);
        const latest = this.viewedStore(root, on, marks),
          kept = applyViewed(files, latest, hashes);
        if (unhidden?.code === 0)
          for (const path of unhidden.stdout.split("\0").filter(Boolean))
            if (latest[path] !== undefined) kept[path] ??= latest[path];
        // Marks for unlisted files are dropped only from a full list: one past the cap isn't gone,
        // and with whitespace hidden, only once the list without -w has answered.
        if (all.length <= LIMITS.maxFiles && (!options.hideWhitespace || unhidden?.code === 0))
          this.setViewedStore(kept, root, on, marks);
        // Whether whitespace is all that changed, which an empty list has to say.
        this.onlySpace = !files.length && unhidden?.code === 0 && Boolean(unhidden.stdout);
        reads(this);
        this.root = root;
        this.on = on;
        this.pullAt = this.pullOf();
        this.branch = branch;
        this.hasHead = hasHead;
        this.head = commit;
        this.base = base;
        this.oldAt = (base?.sha ?? "").replace(/^HEAD/, commit); // HEAD is another commit after the next one.
        this.files = files;
        told = true;
        this.loose = entries.length;
        this.limited = all.length > LIMITS.maxFiles;
        this.error = null;
        context.seen = { said: says(), options, view: this.view(), at: started };
        this.restoreTyped();
        this.showUntracked(files, context, root, cx);
        const openBefore = this.open;
        // The file the sidebar showed when it opened this tab.
        if (this.wantOpen) {
          if (files.some((f) => f.path === this.wantOpen.path)) {
            this.open = this.wantOpen.path;
            if (this.wantOpen.revealed) this.revealed.add(this.open);
            if (this.wantOpen.gaps) this.gaps = this.wantOpen.gaps;
          }
          const { path, line = null } = this.wantOpen;
          if (this.view() === "reader") this.reader.goTo(path, line);
          else if (line && this.open === path) this.wantLine = { path, line };
          this.wantOpen = null;
        }
        this.followOpenFile(files);
        // The first file's diff shows until you pick another.
        if (!this.open && files.length) this.open = files[0].path;
        // Only when this load opened another file, so a background reload leaves a scrolled list alone.
        if (this.open !== openBefore) this.revealOpen();
        this.shownView = this.view();
        this.stale = this.shownView === "reader";
        if (this.stale) {
          await this.reader.load(context, cx);
          if (this.reader.missed) context.seen = null;
        } else if (this.open) {
          try {
            await this.load(this.open, context, cx);
          } catch {
            if (this.current(context)) this.setLines(["Couldn't show these changes. They may be too large."]);
          }
        }
      } catch (e) {
        context.top = context.seen = null;
        if (keptTop && this.current(context)) lookAgain = true;
        else if (this.current(context)) this.error = String(e);
      } finally {
        if (this.context === context) this.loading = false;
        // An error shows where there's no page, and the one the last copy lent would hide that nothing was read since.
        if (this.error && this.reader.lent && this.context === context) giveBack(this, this.reader);
        if ((told || this.error) && !lookAgain && this.options === options) context.answers = asks(options);
        if (lookAgain) this.refresh(cx, true);
        // An option changed at any point in this load (setOption's own refresh found it busy): run again under the new one.
        // The same for a file asked for meanwhile, though not one this load failed to get to.
        if ((this.options !== options || (this.wantOpen && this.wantOpen !== wanting)) && this.current(context))
          this.refresh(cx, true);
        if (!same) cx.notify();
      }
    });
  }

  // An update starts this over, and it was empty for a second and then back at its top (2026-12-25). Now it has up what the copy before it
  // had of the same folder, until git has said what's there.
  goOn() {
    const { goesOn } = this;
    this.goesOn = [];
    const fits = ({ context, options, reader, root, goneOn, isSide }) =>
      !goneOn &&
      root &&
      reader.page &&
      isSide === this.isSide &&
      context.key === this.context.key &&
      asks(options) === asks(this.options);
    trying(() => {
      const was = this.view() === "reader" && goesOn.findLast(fits);
      if (!was) return;
      was.goneOn = true; // Two tabs may have had the same folder up, each at its own place.
      const { root, on, pullAt, branch, hasHead, head, base, open, loose, limited, onlySpace } = was,
        files = was.files.map((file) => ({ ...file }));
      lendTo(this, {
        root,
        on,
        pullAt,
        branch,
        hasHead,
        head,
        base,
        open,
        loose,
        limited,
        onlySpace,
        files,
        stale: true,
      });
      this.reader.goOnFrom(was.reader, files);
    });
  }

  // After a reload lists `files`: the open file stays open while listed, and when it was renamed
  // it stays open under its new name, with the gaps you opened, which count lines in the same
  // old file. Otherwise nothing is open.
  followOpenFile(files) {
    if (!this.open || files.some((f) => f.path === this.open)) return;
    const renamed = files.find((f) => f.oldPath === this.open);
    if (!renamed) {
      this.open = null;
      this.hidden = null;
      this.setLines([]);
      return;
    }
    if (this.gaps.path === this.open) this.gaps.path = renamed.path;
    if (this.revealed.has(this.open)) this.revealed.add(renamed.path);
    this.open = renamed.path;
  }

  // The listed file a comment is on: its own path, or once that's gone from the list, the file
  // it was renamed to. The comment itself, and what Send says, keep the path you commented on.
  commentFile(c) {
    return this.namesNow()(c.path);
  }
  // Gives the name a file goes by in what's shown now, also once another folder's is.
  namesNow() {
    const { files } = this;
    return (path) =>
      files.some((f) => f.path === path) ? path : (files.find((f) => f.oldPath === path)?.path ?? path);
  }

  // A file's words at the end of what's compared: as it is now, or as it was in the commit that ends it. Null for one that can't be read.
  async textOf(path) {
    const { root, on, base } = this;
    if (!base?.to) return readTextFile(under(root, path), { on }).catch(() => null);
    const said = await exec("git", [...READ, "show", `${base.to}:${path}`], { cwd: root, on }).catch(() => null);
    return said?.code === 0 && said.stdout.length <= TEXT_MOST ? said.stdout : null;
  }

  // Git's diff of one file, kept until the files are read again, so going back to one is at once. Only while the
  // folder is watched and nothing in it has changed. It's the promise that's kept, so a file picked while it's still
  // being read ahead waits for that one.
  readDiff(file, context, options) {
    const { files, root, on, base } = this;
    if (this.diffsKept?.files !== files || this.diffsKept.options !== options)
      this.diffsKept = { files, options, by: new Map() };
    const { by } = this.diffsKept,
      { path, oldPath } = file;
    if (by.has(path) && context.watch && !context.dirtyAt) return by.get(path);
    const asked = exec(
      "git",
      [
        ...READ,
        "-c",
        "core.quotePath=false",
        "--literal-pathspecs",
        "diff",
        ...between(base),
        ...diffFlags(options, { file: true }),
        ...DIFF_FORMAT,
        "--",
        ...(oldPath ? [oldPath, path] : [path]),
      ],
      { cwd: root, on, timeout: 120000 },
    );
    by.set(path, asked);
    if (by.size > DIFFS_KEPT) by.delete(by.keys().next().value);
    const drop = () => by.get(path) === asked && by.delete(path);
    asked.then((r) => (r.code !== 0 || r.stdout.length > DIFF_KEPT_MOST) && drop(), drop);
    return asked;
  }
  // The file after the one just picked, going the way you're going, so stepping through them doesn't wait for git.
  readAhead(path, by, context) {
    const shown = this.shownFiles(),
      next = shown[shown.findIndex((f) => f.path === path) + by];
    if (!next || next.fresh || !this.hasHead || !context.watch || context.dirtyAt) return;
    if (!hiddenReason(next)) this.readDiff(next, context, this.options).catch(() => {});
  }

  async load(path, context, cx = null, isAgain = false) {
    const file = this.files.find((f) => f.path === path),
      root = this.root,
      on = this.on,
      options = this.options,
      turn = (this.loads = (this.loads ?? 0) + 1);
    if (!file) return;
    if (this.open === path) this.note = null; // What went wrong last time.
    const shown = this.revealed.has(path);
    // Known-heavy diffs wait for "Show" before any git work.
    const reason = shown ? null : hiddenReason(file);
    if (reason) {
      if (this.current(context) && this.open === path) {
        this.hidden = reason;
        this.truncated = false;
        this.setLines([]);
      }
      return;
    }
    let lines,
      words = null,
      fileLines = null,
      textLines = null,
      answer = null;
    if (file.fresh || (!this.hasHead && file.status === "A")) {
      const text = await readTextFile(under(root, path), { on }).catch(() => null);
      if (text === null) {
        context.seen = null; // Maybe only locked while it's written, so the next look tries again.
        lines = ["Couldn't show this file. It may be binary or too large."];
      } else if (text.includes("\0")) lines = ["Binary file, no text to show"];
      else {
        file.add = countLines(text);
        context.untracked?.set(path, file.add);
        // An untracked file's size is only known once read.
        if (!shown && hiddenReason(file)) {
          if (this.current(context) && this.open === path) {
            this.hidden = hiddenReason(file);
            this.setLines([]);
          }
          return;
        }
        answer = { path, options, output: text };
        if (this.showsAnswer(answer)) return;
        // Not fileLines, which would add an end gap: only the comment re-find reads these.
        textLines = splitLines(text);
        words = text;
        lines = [`@@ -0,0 +1,${file.add} @@`, ...textLines.slice(0, LIMITS.maxRows).map((l) => `+${l}`)];
      }
    } else {
      const r = await this.readDiff(file, context, options).catch((e) => ({ stderr: e?.message ?? e }));
      if (r.code !== 0) {
        context.seen = null; // So the next look tries again.
        throw new Error(r.stderr);
      }
      answer = { path, oldPath: file.oldPath, base: between(this.base).join(), options, output: r.stdout };
      if (this.showsAnswer(answer)) return;
      // Only this file's part: where a folder took a file's name, git answers with what's in the folder too.
      const versions = new Map(),
        own = splitDiff(r.stdout, [file], versions).get(path) ?? [];
      lines = own.length
        ? own
        : [
            file.binary
              ? "Binary file changed"
              : file.oldPath
                ? `Moved from ${file.oldPath} with no changes`
                : "No text changed",
          ];
      // The lines between hunks are unchanged, so the working tree file, which every compare
      // option diffs against, has them. A deleted file has no new side, a conflict's diff
      // isn't two-sided, a cut-off diff's end isn't the file's, the whole file has no gaps, and a link reads as another file.
      if (
        own.length &&
        !isLink(versions.get(path)) &&
        file.status !== "D" &&
        file.status !== "U" &&
        !(options.wholeFile && this.base?.to) &&
        lines.length <= LIMITS.maxRows
      ) {
        const text = await this.textOf(path);
        if (text !== null && !text.includes("\0") && !options.wholeFile) fileLines = splitLines(text);
        words = text;
      }
    }
    lines = lines.slice(0, LIMITS.maxRows + 1).map(capLine);
    const cut = lines.length > LIMITS.maxRows;
    if (cut) lines.pop();
    const rows = diffRows(lines);
    // The file was saved since git was asked, as for one read ahead. Its lines are followed by the file's words, so both have to be of now.
    if (!isAgain && answer?.base !== undefined && words !== null && !this.base?.to && !readsLike(rows, words)) {
      this.diffsKept?.by.delete(path);
      if (turn === this.loads) await this.load(path, context, cx, true);
      return;
    }
    if (cx && rows.length > WRAP_NOW) {
      await measured(rows, this.wrapColumns(settings().font_size, rows), cx);
      if (turn !== this.loads) return; // A later look at it, or another file, began meanwhile.
    }
    const diffBase = `${this.oldAt}:${file.oldPath ?? path}`,
      moves = this.current(context) && this.open === path ? await this.movesTo(path, diffBase, words) : null;
    if (turn !== this.loads) return;
    if (this.current(context) && this.open === path && this.options === options) {
      this.hidden = null;
      this.truncated = cut;
      const anchor = this.topLine();
      // The view this file's comments were last placed in, when its diff, or its diff before a rename, is on screen.
      const { diffLines, viewLines } = this;
      const before =
        this.drawnFrom && (this.drawnFrom.path === path || this.drawnFrom.path === file.oldPath)
          ? {
              view: () => lineView(diffLines, viewLines),
              base: this.diffBase,
              path: this.drawnFrom.path,
              to: this.viewedTo,
              text: this.viewedText,
            }
          : null;
      this.moves = moves;
      this.viewedTo = this.base?.to ?? null;
      // Read after the diff, so a save between the two leaves words the lines on screen aren't numbered in.
      this.viewedText = words !== null && !this.viewedTo && readsLike(rows, words) ? words : null;
      // The old file this diff starts from, which old-side line numbers count in.
      this.diffBase = diffBase;
      const held = before && [this.sel, this.stash?.sel].map((sel) => this.quotedLines(sel));
      this.setLines(lines, syntaxFor(path), fileLines, rows);
      this.wrapped(settings().font_size, true);
      this.placeRows();
      this.drawnFrom = answer;
      this.viewLines = textLines ?? fileLines;
      this.followComments(path, before);
      if (held?.some(Boolean)) this.followSelection(held, before);
      this.placeDraft();
      this.keepTopLine(anchor);
      this.jumpToMark();
      this.goToLine();
    }
  }

  // The marks of the open file's comments whose number turns blue: only where the row still reads as the
  // line quoted, so a comment whose line was rewritten never marks another line in its place.
  commentedMarks(comments) {
    const marked = new Set(),
      mine = comments.filter((c) => this.commentFile(c) === this.open).flatMap((c) => this.hereOf(c) ?? []);
    if (!mine.length) return marked;
    if (this.rowsByMark?.rows !== this.rows)
      this.rowsByMark = {
        rows: this.rows,
        map: new Map(this.rows.filter((row) => row.number !== undefined).map((row) => [mark(row), row])),
      };
    for (const c of mine) {
      c.marks.forEach((m, i) => {
        const row = this.rowsByMark.map.get(m);
        if (row && readsAs(row.raw ?? row.text, c.quote[i])) marked.add(m);
      });
    }
    return marked;
  }

  // Where the lines of what's written on this file went, for each commit they were counted in that isn't the one on screen now.
  // `shown` is the file's words as the rows have them, or null for a commit's or with those unknown.
  async movesTo(path, base, shown) {
    const to = this.base?.to ?? null,
      git = this.gitIn(),
      /** @type {Map<string, () => ReturnType<typeof lineMover>>} */
      by = new Map(),
      want = (at, from) => {
        if (at === undefined || at === to) return;
        const key = `${at ?? ""}:${from}`;
        if (!by.has(key)) by.set(key, () => lineMover(git, { at, from }, { to, path }));
      },
      // Lines taken out are numbered in the file as it was, which is another one once the change starts from another commit.
      wantOld = (from) => {
        const [was, now] = [from, base].map((one) => ({
          sha: one.slice(0, one.indexOf(":")),
          path: one.slice(one.indexOf(":") + 1),
        }));
        if (from === base || by.has(`old ${from}`) || !was.sha || !now.sha) return;
        by.set(`old ${from}`, () => lineMover(git, { at: was.sha, from: was.path }, { to: now.sha, path: now.path }));
      },
      wantFor = (on) => {
        if (on.from !== undefined && isOld(on.marks)) wantOld(on.from);
        else want(on.at, on.path);
      };
    for (const c of [...this.pending(), ...this.removed.map((r) => r.c)])
      if (this.commentFile(c) === path && c.pull === this.pullAt) wantFor({ ...c, at: c.at ?? null });
    for (const on of [this.wordsOn, this.wasTyping?.was.on, ...this.drafts().map((d) => d.on)])
      if (on && this.commentFile(on) === path) wantFor(on);
    for (const sel of [this.sel, this.stash?.sel]) if (sel?.whole?.on) wantFor(sel.whole.on);
    // And from what's on screen, for what's found on that.
    if (by.size || this.sel || this.stash?.sel || this.places.size) {
      want(this.viewedTo, this.drawnFrom?.path ?? path);
      if (this.diffBase) wantOld(this.diffBase);
    }
    if (!by.size) return null;
    // Git goes by the file as it is, so its words are read before that and again after. With a save between the two, lines that go from that
    // file or to it stay unplaced till the next load, since the wrong commit's number would stay.
    const isOfFile = [...by.keys()].some((key) => (to ? key.startsWith(":") : !key.startsWith("old "))),
      words = isOfFile ? await this.wordsNow(path) : null,
      moves = new Map();
    await Promise.all([...by].map(async ([key, ask]) => moves.set(key, await ask().catch(() => null))));
    const text = isOfFile && words === (await this.wordsNow(path)) ? words : null;
    // Rows from before a save have a commit's lines where they were then.
    if (!to && isOfFile && shown !== null && text !== shown) {
      const back = text === null ? () => null : moverIn(text, shown);
      for (const [key, move] of moves)
        if (move && !key.startsWith("old "))
          moves.set(key, (n) => {
            const now = move(n);
            return now === null ? null : back(now);
          });
    }
    return { to, base, text, by: moves };
  }
  wordsNow(path) {
    return readTextFile(under(this.root, path), { on: this.on }).catch(() => null);
  }
  // Where lines that don't count here are now, or none of them found.
  carried(was, after) {
    const { at = null, from, path, marks, quote } = was,
      { moves } = this,
      seen = textOf(was.textId);
    if (isOld(marks)) {
      if (from === undefined) return followMarks(marks, quote, after);
      return carryMarks(marks, quote, after, moves?.base === this.diffBase ? moves.by.get(`old ${from}`) : null);
    }
    const move = moves?.to === this.viewedTo ? moves.by.get(`${at ?? ""}:${path}`) : null;
    if (at !== null || !move) return carryMarks(marks, quote, after, move);
    if (!seen || !moves.text) return carryMarks(marks, quote, after, null);
    const sinceSeen = moverIn(seen, moves.text);
    return carryMarks(marks, quote, after, (n) => {
      const now = sinceSeen(n);
      return now === null ? null : move(now);
    });
  }
  // The same for lines of the files as they are, once those were saved again, or null when there's no telling exactly.
  movedHere(was, after) {
    const { marks, quote } = was,
      seen = textOf(was.textId);
    if (this.viewedTo && !isOld(marks)) return carryMarks(marks, quote, after, (n) => n); // A commit's lines go nowhere.
    if (!seen || !this.viewedText || isOld(marks)) return null;
    return carryMarks(marks, quote, after, moverIn(seen, this.viewedText));
  }

  // Moves the marks of each pending comment on this file onto the same lines in the diff just
  // drawn (followMarks), so its bar and its click follow lines the agent added or removed
  // above. When every line was found, its label (sent with it) names where they are now; one
  // with a line the agent rewrote keeps the label you commented on. Between two commits git says where a line went, since many
  // can read alike. Stored only when it changed, and only for one that's numbered in the files as they are: from the first commit
  // it's found in, that one's numbers are what it keeps, and where it is on another diff is known here alone (`places`).
  followComments(path, before) {
    const list = this.pending(),
      key = this.commentsKey(),
      gone = this.removed.filter((r) => r.key === key),
      were = this.places;
    this.places = new Map();
    this.sought = new Set();
    if (![...list, ...gone.map((r) => r.c)].some((c) => this.commentFile(c) === path)) return;
    const after = lineView(this.diffLines, this.viewLines),
      beforeView = before?.view();
    const follow = (c) => {
      if (this.commentFile(c) !== path || c.pull !== this.pullAt) return c;
      // Followed from this panel's last view only when that's where its marks were placed.
      const placedHere = this.placedMarks.get(c.id) === c.marks.join(",");
      const isHere = this.countsHere(c),
        isFollowed = placedHere && before?.to === this.viewedTo;
      const direct = this.exactly(c, after),
        was = were.get(c.id),
        exact =
          !direct?.found && was && before
            ? this.exactly(this.countedIn(before, before.path, { ...c, ...was }), after)
            : direct;
      if (exact?.found) this.places.set(c.id, { marks: exact.marks, lines: lineLabel(exact.lines, c.side) });
      // Its marks still count in what it names.
      if (exact?.found ? !this.isHeldHere(c) || (isHere && c.at) : !isHere) return c;
      const { marks, lines, found } = exact?.found
        ? exact
        : followMarks(c.marks, c.quote, after, isFollowed ? beforeView : null, before?.base === this.diffBase);
      // One that's found by its words alone may be another line that reads the same, so from there on nothing says where it is exactly.
      const isSure = found && (exact?.found || textOf(c.textId) === undefined),
        textId = isSure && this.viewedText && !isOld(marks) ? keptText(this.viewedText) : undefined,
        // Rewritten since, it can be on the line as it was, which is numbered in the file the change starts from.
        from = !isOld(marks) ? undefined : found ? this.diffBase : c.from;
      this.placedMarks.set(c.id, marks.join(","));
      if (found) this.places.set(c.id, { marks, lines: lineLabel(lines, c.side) });
      if (c.at) return c;
      const placed = found && lines.length,
        label = placed ? lineLabel(lines, c.side) : c.lines,
        at = placed ? this.base?.to : c.at; // Another comparison counts its lines in another commit, or in none.
      const isSame = label === c.lines && at === c.at && textId === c.textId && from === c.from;
      if (isSame && marks.every((m, i) => m === c.marks[i])) return c;
      const { textId: _text, from: _from, ...rest } = c;
      return {
        ...rest,
        ...(at && { path }),
        ...(from !== undefined && { from }),
        ...(textId && { textId }),
        ...{ marks, lines: label, at },
      };
    };
    const next = list.map(follow);
    if (next.some((c, i) => c !== list[i])) this.setPending(next);
    // A removed one follows its lines too, so Undo puts it back on them.
    for (const r of gone) {
      r.c = follow(r.c);
      // With its lines rewritten there's no place in the diff for its Undo, so that moves to the list.
      if (
        r.from === "card" &&
        this.commentFile(r.c) === path &&
        !this.hereOf(r.c)?.marks.some((m, i) => readsAs(after.at(m)?.text, r.c.quote[i]))
      ) {
        r.from = "list";
        this.commentsOpen = true;
      }
    }
  }

  // The comment as it's numbered in the diff on screen, or null for one that isn't there.
  hereOf(c) {
    const place = this.places.get(c.id);
    if (this.commentFile(c) !== this.open) return this.countsHere(c) ? c : null;
    if (place) return { ...c, ...place };
    return this.countsHere(c) && !this.isOfOther(c) ? c : null;
  }
  // Whether another copy counted it in the file as it was before or after a save, while the one here isn't read again yet.
  isOfOther(c) {
    const seen = textOf(c.textId);
    return seen !== undefined && this.viewedText !== null && seen !== this.viewedText;
  }
  // Another copy can add a comment, or go on with a draft, on lines of another commit than the one here. Nothing here loads for that, so
  // they're looked for once.
  seekLines(cx) {
    const { open: path, diffLines, diffBase } = this;
    if (!path || !this.rows.length || this.isSeeking || this.loading) return;
    const mine = this.pending().filter((c) => this.commentFile(c) === path && c.pull === this.pullAt);
    // One another copy just added is known here from now on, so a save moves it by its line and not by its words.
    for (const c of mine) {
      if (this.places.has(c.id) || this.sought.has(c.id) || !this.countsHere(c)) continue;
      const exact = this.exactly(c, lineView(this.diffLines, this.viewLines)); // As this one marks it, new or not.
      if (exact?.found) this.places.set(c.id, { marks: exact.marks, lines: lineLabel(exact.lines, c.side) });
      else if (this.isOfOther(c)) this.sought.add(c.id);
      else this.places.set(c.id, { marks: c.marks, lines: c.lines });
    }
    const away = mine.filter((c) => !this.places.has(c.id) && !this.sought.has(c.id)),
      on = this.comesBack && this.commentFile(this.wordsOn) === path ? JSON.stringify(this.wordsOn) : null;
    if (!away.length && (!on || this.sought.has(on))) return;
    for (const one of [...away.map(({ id }) => id), on]) this.sought.add(one);
    this.isSeeking = true;
    cx.spawn(async (cx) => {
      const moves = await this.movesTo(path, diffBase, this.viewedText).finally(() => {
        this.isSeeking = false;
      });
      if (this.open !== path || this.diffLines !== diffLines || this.diffBase !== diffBase) return;
      this.moves = moves;
      const after = lineView(this.diffLines, this.viewLines);
      for (const c of away) {
        const { marks, lines, found } = this.carried(c, after);
        if (found) this.places.set(c.id, { marks, lines: lineLabel(lines, c.side) });
      }
      this.placeDraft();
      cx.notify();
    });
  }

  // Every 10-second poll and every folder event reloads the open file. When git's answer, the
  // base and the options are what the diff on screen came from, the working tree file it read
  // for the gaps can't differ either, so the reload stops before that read and the re-color.
  // An untracked file's text is its answer, so that one is still read, then not recolored.
  showsAnswer(answer) {
    const drawn = this.drawnFrom;
    return (
      Boolean(drawn) &&
      !this.hidden &&
      this.open === answer.path &&
      drawn.path === answer.path &&
      drawn.oldPath === answer.oldPath &&
      drawn.base === answer.base &&
      drawn.options === answer.options &&
      drawn.output === answer.output
    );
  }

  // `fileLines` is the new side's text by line, which the gaps between hunks show; null means no gaps.
  setLines(lines, family = null, fileLines = null, rows = diffRows(lines)) {
    // A selection points at row numbers, so it only survives a reload that changed nothing. load() puts it back on its lines.
    // The file's length counts, since it sets how many lines the end row shows.
    const text = lines.join("\n") + (fileLines ? `\0${fileLines.length}` : "");
    const changed = text !== this.linesText;
    // Whatever drew the diff before, load() names the answer this one came from after this call.
    this.drawnFrom = null;
    this.diffLines = rows;
    this.fileLines = fileLines;
    this.family = family;
    this.buildRows(changed);
    if (lines.length) this.newFile = false;
    this.linesText = text;
  }

  // The rows drawn: the diff's, plus the lines of each open gap between hunks.
  buildRows(changed) {
    if (changed) {
      this.sel = null;
      this.changeAt = undefined;
      this.dropStashedSelection();
    }
    // Gaps you opened are kept as the old-side lines they cover, which an edit to the working
    // tree never moves, so a hunk added above can't take an open gap's place. Another compare
    // option or a commit in the Uncommitted view changes the old file itself: for that one
    // build, gaps match by key, and what's open after it becomes the new ranges.
    const kept = this.gaps.path === this.open ? this.gaps : closedGaps(this.open);
    const sameOld = kept.base === this.diffBase;
    this.rows = withGaps(this.diffLines, this.fileLines, sameOld ? { old: kept.old } : kept.keys);
    const shown = this.rows.filter((row) => row.gap?.open).map((row) => row.gap);
    // A diff with no gaps, like one still loading, leaves what you opened as it was.
    if (this.rows.some((row) => row.gap))
      this.gaps = {
        path: this.open,
        base: this.diffBase,
        old: sameOld ? kept.old : shown.map((g) => g.old),
        keys: new Set(shown.map((g) => g.key)),
      };
    ({ cells: this.cells, at: this.cellAt } = splitRows(this.rows));
    this.changes = changeStarts(this.rows);
    if (this.query) {
      this.findMatchesNow();
      // A newly opened file starts at its top; scroll_to_item(0) from pick() hasn't run yet.
      if (changed) this.findFrom(this.visibleRows(this.newFile ? 0 : undefined), false);
    }
    const family = this.family;
    if (family) colorRows(this.rows, family, isCss(this.open ?? ""));
    // A loop, not Math.max(...rows): an open gap can hold more rows than a call takes arguments.
    // Side by side shifts only code, not hunk headers or notes, so its sideways range counts
    // numbered lines alone.
    this.longest = 0;
    this.longestCode = 0;
    for (const row of this.rows) {
      const columns = (row.columns ??= displayColumns(row.text));
      this.longest = Math.max(this.longest, columns);
      if (row.number !== undefined) this.longestCode = Math.max(this.longestCode, columns);
    }
    // As wide as this file's longest line number, so short files don't push the numbers
    // right (Herdr's own sizes for four digits whatever the file).
    this.gutterChars = lineNumberDigits(this.rows);
    this.numberColumns = numberColumns(this.rows);
  }

  // The lines at the top of a file's diff on screen, so a reload can put them back there.
  topLine() {
    if (this.newFile || !this.rows.length) return null;
    // The offset belongs to the rows as drawn, before a width change since rewrapped them.
    const spans = this.drawnSpans(),
      [first] = this.visibleRows(undefined, spans);
    const index = this.rows.findIndex((row, i) => i >= first && row.number !== undefined);
    if (index < 0) return null;
    // A run of lines, since one blank line or "}" matches too many places. A hunk header
    // counts by kind alone, since its line numbers change when lines are added above.
    const run = this.rows.slice(index, index + 5).map(rowKey);
    const listIndex = (row) => (this.split ? (this.cellAt[row] ?? row) : row);
    return { index, run, offset: this.diffScroll.offset().y, at: listIndex(index), y: spans.top(listIndex(index)) };
  }

  // A worker editing above the lines you're reading changes how many rows come before
  // them: scroll by that much, to the same lines nearest their old place, so the text holds still.
  keepTopLine(anchor) {
    if (!anchor) return;
    // The longest run that still matches, in case the edit reached the lines on screen too.
    let best = -1;
    for (const length of [5, 3, 1]) {
      const run = anchor.run.slice(0, length);
      for (let i = 0; i < this.rows.length; i++) {
        const matches = run.every((key, k) => this.rows[i + k] && rowKey(this.rows[i + k]) === key);
        if (matches && (best < 0 || Math.abs(i - anchor.index) < Math.abs(best - anchor.index))) best = i;
      }
      if (best >= 0) break;
    }
    if (best < 0) return;
    // Worked in list rows, which are side-by-side cells in that view.
    const shift = (this.split ? (this.cellAt[best] ?? best) : best) - anchor.at;
    // Placed against the new rows, with their comments under them, before the next draw does it.
    const spans = this.layoutInline().spans,
      row = rowHeight(settings().font_size),
      height = this.diffScroll.viewport_size().height;
    const want = Math.max(0, anchor.offset + spans.top(anchor.at + shift) - anchor.y);
    // A comment above that came or went moves the lines with no change in rows, so it's px that count.
    if (want === anchor.offset) return;
    // scroll_to_item only brings a row to the nearer edge. Moving down, pick the row whose
    // bottom edge alignment lands closest to the wanted offset; moving up, the one whose top does.
    if (want > anchor.offset) this.scrollList(Math.min(this.listCount() - 1, spans.at(want + height - row / 2).index));
    else this.scrollList(spans.at(want + row / 2).index);
  }

  // The list is only five rows while a file is open, so it scrolls to keep that file in view.
  revealOpen() {
    const at = this.shownFiles().findIndex((f) => f.path === this.open);
    if (at >= 0) this.fileScroll.scroll_to_item(at);
  }

  pick(path, cx, by = 1) {
    // The list at the foot covers every file, so only a card's Undo goes with its file.
    if (path !== this.open) this.removed = this.removed.filter((r) => r.from === "list");
    this.open = path;
    this.hidden = null;
    this.truncated = false;
    this.setLines([]);
    this.note = null;
    this.newFile = true;
    const { context } = this,
      reads = (this.reads = { path, context });
    this.stale = false;
    this.gaps = closedGaps(path);
    this.diffScroll.scroll_to_item(0);
    this.revealOpen();
    cx.spawn(async (cx) => {
      try {
        if (debugDelay()) await cx.sleep(debugDelay());
        await this.load(path, context, cx);
        if (this.current(context) && this.open === path) this.readAhead(path, by, context);
      } catch (e) {
        if (this.current(context) && this.open === path) this.note = failed("Couldn't show these changes", e);
      }
      if (this.reads === reads) this.reads = null;
      cx.notify();
    });
    cx.notify();
  }

  emptyText() {
    const compare = this.options.compare;
    return !this.hasHead
      ? compare === "unpushed"
        ? "No commits here yet"
        : "No changes yet. Files show here as they change."
      : compare === "unpushed" && this.base?.why
        ? UNPUSHED_NONE[this.base.why]
        : this.onlySpace
          ? "Only whitespace changed, which is hidden"
          : compare === "unpushed" && this.base?.ahead
            ? `${count(this.base.ahead, "commit", "commits")} to push, with no changes of ${this.base.ahead > 1 ? "their" : "its"} own` // Like a merge.
            : EMPTY_TEXT[compare];
  }
  // Like the folder that holds all projects. The menu over this has each session that's in a repository, so that's the way on.
  noRepoText() {
    return `${basename(this.location().cwd)} isn't a Git repository, so it has no changes of its own. ${
      this.sessions().length
        ? "To see a project's changes, pick one of its sessions in the menu above."
        : "Open a session in a project to see what changed there."
    }`;
  }
  // Whether it's reading what it knows nothing of yet. A later look at the same leaves up what the last one found.
  isFirst() {
    return Boolean(this.loading && this.context?.answers !== asks(this.options));
  }
  // What the list says with no rows: loading, an error, no folder, or nothing changed, with the one way on from it.
  stateLine(t) {
    if (this.error)
      return this.error === NO_REPO
        ? notice(this.noRepoText(), t.muted)
        : trouble(
            t,
            failed("Couldn't load the changes", this.error),
            textButton("state-way", "Try again", t, (cx) => this.refresh(cx, true)),
          );
    if (this.isFirst()) return div().id("changes-wait"); // Its bars are drawn over it (Waits).
    if (!this.root) return notice("No folder to show changes for", t.muted);
    const [to, label] = this.onlySpace
      ? [null, "Show whitespace changes"]
      : this.hasHead
        ? (EMPTY_WAY[this.options.compare] ?? [])
        : [];
    return notice(
      this.emptyText(),
      t.muted,
      label &&
        hung(
          textButton(
            "state-way",
            label,
            t,
            (cx) => (to ? this.setOption("compare", to, cx) : this.setOption("hideWhitespace", false, cx)),
            null,
            true,
          ),
        ),
    );
  }

  gutter(size, digits = this.gutterChars) {
    return gutterWidth(digits, size);
  }

  // A row's code, with the find matches in it.
  rowText(row, index, t, size, breaks = null, picked = false) {
    const marks =
      this.matchesByRow.get(index)?.map((m) => ({
        from: drawnOffset(row, m.from),
        to: drawnOffset(row, m.to),
        current: m.index === this.findAt,
      })) ?? [];
    return rowText(row, t, rowHeight(size), {
      breaks,
      columns: this.wraps?.columns ?? 0,
      marks,
      picked,
    });
  }

  // Whether list row `listIndex` is selected; side by side, only on the selection's own side.
  inSelection(listIndex, side) {
    const sel = this.sel;
    return Boolean(
      sel &&
      sel.path === this.open &&
      sel.side === side &&
      listIndex >= Math.min(sel.a, sel.b) &&
      listIndex <= Math.max(sel.a, sel.b) &&
      (side || !sel.whole || this.holds(sel, this.rows[listIndex])),
    );
  }

  // Where a line's code starts: after 10px, each number column with the
  // 10px that follows it, and the column of + and − signs.
  codeInset(columns, size, digits) {
    return 10 + columns * (this.gutter(size, digits) + 10) + Math.ceil(charWidth(size));
  }

  // A hunk header, or the row after the last hunk, as a band inset from the rows around it: a
  // button for the lines hidden there ("Show 23 lines", with chevrons in the number margin)
  // and the function git names, in place of git's "@@ -12,7 +12,9 @@" numbers. Its text starts
  // where the code does. A press lights it and the release over it shows or hides the lines.
  hunkRow(row, t, size, inset, index) {
    const height = rowHeight(size);
    const { action, context: named, open } = hunkLabel(row),
      pressed = this.pressedHunk === index;
    // Git names the function a hunk is in. In prose it's some sentence from above, cut off.
    const context = action && !syntaxFor(this.open ?? "") ? "" : named;
    // Nothing is hidden over a file's first lines, so their band would only repeat their numbers.
    if (!action && index === 0 && /^Lines? /.test(named)) return div().w_full().h(height).flex_none();
    // 4px in and 1px off each neighbor; the label keeps the code's start, inside it.
    const band = h_flex()
      .relative()
      .h_full()
      .w(Math.max(0, this.diffWidth() - 10))
      .rounded(shortCorner(t, height - 2))
      .pl(inset - 4)
      .pr(distance.side)
      .gap(distance.next)
      .items_center()
      .line_height(`${height - 2}px`);
    const tinted = action
      ? // A gray fill, since a line filled blue is a picked one. Hover and press show in the fill alone: Herdr draws no hover text color on these rows.
        band
          .cursor_pointer()
          .text_color(t.link)
          .bg(pressed ? t.selected : t.hover)
          .hover((s) => s.bg(t.selected))
          // The icon's right edge sits on the numbers' right edge, 10px before the code.
          // Chevrons, since this opens one gap.
          .child(
            div()
              .absolute()
              .left(inset - 4 - 10 - ICON)
              .top((height - 2 - ICON) / 2)
              .child(gapArrow(t, `gap-${row.gap.key}`, open)),
          )
          .text_size(typeSize.codeNote(size))
          .child(action)
      : band.bg(t.hover);
    return div()
      .w_full()
      .h(height)
      .flex_none()
      .py(1)
      .pl(CODE_LINE.side)
      .child(
        tinted.when(Boolean(context), (e) =>
          e.child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .map(this.codeFont)
              .text_size(typeSize.codeMark(size))
              .text_color(t.muted)
              .child(context),
          ),
        ),
      );
  }

  // One diff line: its line numbers (one column side by side, where the before side shows the old
  // one; old and new in one column) and code. A picked line is blue in place of its green or red, which its
  // sign still tells; one with a comment has only its number in bold blue, over the comment's card. `run` is which of the lines around it are
  // tinted too, so they're one shape.
  // `lines` is how many lines the row draws while wrapping: its numbers stay on the first.
  lineCell(row, index, /** @type {Drawn} */ t, size, marked, selected, numbers, run = ALONE, shift = null, lines = 1) {
    const { kind } = row,
      numbered = row.number !== undefined,
      commented = numbered && marked.size > 0 && marked.has(mark(row));
    const breaks = this.drawnWraps(size).breaks.get(index) ?? null,
      { lines: tints } = lookOf(t).marks,
      tint = selected ? tints.picked : tints[kind],
      code = this.rowText(row, index, t, size, breaks, selected),
      sign = kind === "+" ? "+" : kind === "-" ? "−" : null,
      signed = div()
        .w(Math.ceil(charWidth(size)))
        .ml(-4) // Herdr's own distance from a number to its sign, and from that to the code.
        .mr(-3) // The same.
        .flex_none();
    return (
      h_flex()
        .relative()
        .h(rowHeight(size) * lines)
        .flex_none()
        .pl(10) // As in Herdr's own diff, like all of a line of code.
        .gap(7) // The same.
        .when(lines > 1, (e) => e.items_start())
        .map(this.codeFont)
        .when(numbered, (e) => e.cursor_pointer())
        .when(numbered || Boolean(tint), (e) =>
          e.child(
            div()
              .absolute()
              .top(0)
              .bottom(0)
              .left(CODE_LINE.side)
              .right(CODE_LINE.side)
              .map((e) => lineShape(e, tint ? run : ALONE))
              .when(Boolean(tint), (e) => e.bg(tint.fill))
              .hover((s) => s.bg(tint ? tint.over : `${t.foreground}14`)),
          ),
        )
        // mr(3) with the row's gap of 7: Herdr's 10px from the numbers to the code.
        .children(
          numbers.map((number) => {
            const e = div().w(this.gutter(size)).mr(3).flex_none(); // With the gap of 7, Herdr's 10 from the numbers to the code.
            if (number === undefined) return e;
            return (commented ? e.map(textStyle.mark) : e)
              .text_right()
              .text_color(selected ? t.foreground : commented ? t.picked : t.dim)
              .child(String(number));
          }),
        )
        // Without a sign of its own, a list's "- " in a line that didn't change reads as one taken out. It
        // sits midway between the numbers and the code.
        .child(sign === null ? signed : signed.text_color(kind === "+" ? t.added_words : t.removed).child(sign))
        .child(shift === null ? code : h_flex().flex_1().min_w(0).overflow_hidden().child(code.ml(-shift)))
    );
  }

  // A comment's words in lines `width` em wide, kept until either changes, since every draw asks and a pasted log is long.
  wrappedComment({ id, text }, width) {
    const had = this.commentLines.get(id);
    if (had?.text === text && had.width === width) return had.lines;
    const lines = wrapText(text, width, Infinity, textEm);
    this.commentLines.set(id, { text, width, lines });
    return lines;
  }

  // The rows' places with nothing between them, kept while they and their height are the same.
  plainSpans(count, height, lines) {
    const kept = this.spansKept,
      short = this.short();
    if (kept?.count === count && kept.height === height && kept.lines === lines && kept.spans.short === short)
      return kept.spans;
    const spans = rowSpans(
      count,
      height,
      undefined,
      lines,
      kept?.count === count && kept.lines === lines ? kept.spans : null,
      short,
    );
    this.spansKept = { count, height, lines, spans };
    return spans;
  }

  // Where the open file's pending comments go: each under the last of its lines that still reads
  // as quoted (one with no such line left shows only in the list at the panel's foot), stacked in
  // the order they were added, and the comment box under the selection's last row, after them,
  // or in place of the card it edits. Side by side, each goes under its own side's half. Also
  // places the rows around them. The box is a { box: true } entry among its row's cards.
  layoutInline(comments = this.shownComments(), selRows = this.selectedRows()) {
    const size = settings().font_size,
      cards = new Map(),
      extras = new Map();
    const add = (index, height) => extras.set(index, (extras.get(index) ?? 0) + height);
    let box = null,
      boxSide = null;
    const mine = this.open
      ? this.withRemoved(comments, "card").flatMap(({ c, ...more }) => {
          // One that isn't on this diff would stand under another line. The one in the box stays, or that would go.
          const here = this.commentFile(c) === this.open ? (this.hereOf(c) ?? (c.id === this.editing && c)) : null;
          return here ? [{ ...more, c: here }] : [];
        })
      : [];
    if (mine.length && this.indexByMark?.rows !== this.rows) {
      this.indexByMark = {
        rows: this.rows,
        map: new Map(this.rows.flatMap((row, i) => (row.number === undefined ? [] : [[mark(row), i]]))),
      };
    }
    for (const { c, removed } of mine) {
      const found = c.marks
        .map((m) => this.indexByMark.map.get(m))
        // The one open in the box stays on a line rewritten under it, or the box would go while it's typed in.
        .filter(
          (index, i) =>
            index !== undefined &&
            (c.id === this.editing || readsAs(this.rows[index].raw ?? this.rows[index].text, c.quote[i])),
        );
      if (!found.length && c.id === this.editing) {
        const [near] = this.markBy(c.marks[0]);
        if (near) found.push(this.indexByMark.map.get(near));
      }
      if (!found.length) continue;
      const last = Math.max(...found);
      // A comment made in one column has no side: a removed line's goes under the before half.
      const side = this.split ? (c.side ?? (this.rows[last].kind === "-" ? "before" : "after")) : null;
      const index = this.split ? (this.cellAt[last] ?? last) : last;
      if (removed) {
        cards.set(index, [...(cards.get(index) ?? []), { c, side, removed }]);
        add(index, INLINE_GAP + REMOVED_HEIGHT);
        continue;
      }
      if (c.id === this.editing) {
        cards.set(index, [...(cards.get(index) ?? []), { box: true }]);
        this.boxHeight ??= this.emptyBox(size, side, selRows, c);
        add(index, INLINE_GAP + this.boxHeight);
        box = index;
        boxSide = side;
        continue;
      }
      if (this.dragging && c.id === this.heldEdit) {
        cards.set(index, [...(cards.get(index) ?? []), { space: true }]);
        add(index, INLINE_GAP + this.heldHeight);
        continue;
      }
      // Measured letter by letter, in em, since a line that ran past its card would lose its last words.
      const wide = this.inlineBox(side, size).width;
      const { whole: room, beside } = cardRoom(linesText(c.lines), wide),
        every = this.wrappedComment(c, room / WORDS),
        stacked = every.length > 1 || textEm(every[0]) * WORDS > beside;
      // A line or two more just shows, since the button takes a line itself.
      const long = every.length > CARD_LINES + 2,
        whole = long && this.whole.has(c.id),
        entry = {
          c,
          side,
          stacked,
          long,
          whole,
          own: long && ownLine(linesText(c.lines), wide),
          lines: long && !whole ? cutLines(every, room / WORDS, CARD_LINES, textEm) : every,
        };
      cards.set(index, [...(cards.get(index) ?? []), entry]);
      add(index, cardHeight(entry));
    }
    // While a press drags out a new selection, the box that was open keeps its space, empty, so no
    // line moves under the pointer; the box opens under the new selection on release.
    if (!this.editing && selRows.length && !this.dragging) {
      box = Math.max(this.sel.a, this.sel.b);
      boxSide = this.split ? (this.sel.side ?? null) : null;
      cards.set(box, [...(cards.get(box) ?? []), { box: true }]);
      this.boxHeight ??= this.emptyBox(size, boxSide, selRows);
      add(box, INLINE_GAP + this.boxHeight);
    }
    const held = this.dragging ? (this.heldBox ?? null) : null;
    if (box === null && held !== null && held < this.listCount()) add(held, INLINE_GAP + this.boxHeight);
    const { lines, columns } = this.wrapped(size),
      plain = this.plainSpans(this.listCount(), rowHeight(size), lines);
    this.inline = {
      cards,
      box,
      held,
      side: boxSide,
      spans: extras.size ? rowSpans(this.listCount(), rowHeight(size), extras, lines, plain, this.short()) : plain,
      drawnAt: this.inline.drawnAt,
      rows: this.rows,
      split: this.split,
      size,
      columns,
    };
    return this.inline;
  }

  // Whether the comment box was drawn before a scroll from code had run (see scrollFloating).
  // Kept asking until the scroll has run, since a tick can land before it does.
  boxMoved() {
    if (!this.redrawSoon) return false;
    if (this.inline.box === null) {
      this.redrawSoon = false;
      return false;
    }
    if (this.diffScroll.offset().y === this.inline.drawnAt) return false;
    this.redrawSoon = false;
    return true;
  }

  // The rows' places as drawn on screen, which the scroll offset belongs to, even when a new width
  // has changed how they wrap since; placed again only for other rows, view or font.
  drawnSpans() {
    const { rows, split, size, spans } = this.inline;
    return rows === this.rows && split === this.split && size === settings().font_size ? spans : this.spans();
  }

  // The rows' places as last drawn, or placed again when the rows, the view, the font or the wrap
  // width changed since, as after a reload that hasn't been drawn yet.
  spans() {
    const { rows, split, size, spans, columns } = this.inline;
    return rows === this.rows &&
      split === this.split &&
      size === settings().font_size &&
      columns === this.wrapped(size).columns
      ? spans
      : this.layoutInline().spans;
  }

  // An inline card's or the comment box's left edge and width in the diff's frame: from where the
  // code starts to the panel's 6px right column, or its side's half side by side, so it
  // reads as part of those lines; at most INLINE_MAX, since a long line of prose is hard to read.
  inlineBox(side, size) {
    // Where that leaves under 160px, it starts over the numbers instead of running off the panel.
    const fit = (left, right) =>
      right - left >= 160
        ? { left, width: Math.min(INLINE_MAX, right - left) }
        : { left: Math.max(6, right - 160), width: 160 };
    if (side) {
      const frame = this.frameWidth ? this.frameWidth / (settings().zoom ?? 1) : this.diffWidth() || 960;
      const half = (frame - 1) / 2,
        inset = this.codeInset(1, size);
      const start = side === "after" ? half + 1 : 0;
      return fit(start + inset, start + half - 6);
    }
    return fit(this.codeInset(this.numberColumns.length, size), (this.diffWidth() || 480) - 6);
  }

  // The comment box's left edge and width: under its side's half, unless that half is too narrow
  // for its buttons, as side by side in the side panel, where it spans both halves instead. Where
  // even the whole diff past its numbers is too narrow, it starts over the numbers.
  boxRect(size, side = this.inline.side) {
    const rect = this.inlineBox(side, size),
      room = this.diffWidth() || 480,
      inset = this.codeInset(1, size);
    if (rect.width >= BOX_MIN_WIDTH) return rect;
    if (side && room - inset - 6 >= BOX_MIN_WIDTH)
      return { left: inset, width: Math.min(INLINE_MAX, room - inset - 6) };
    const width = Math.min(BOX_MIN_WIDTH, room - 12);
    return { left: room - 6 - width, width };
  }

  // Whether Cancel and Add go under what the box is on, for want of room beside it. `edited` is the comment it edits.
  // It goes by the longest thing it can come to say there, so a press never cuts that off or makes the box taller.
  boxNarrow(width, selRows, edited) {
    const left = edited
      ? Math.max(px(linesText(edited.lines)), px(LACKS.edited)) + (this.stash?.draft?.trim() ? 8 + px(KEPT) : 0)
      : Math.max(
          Math.max(px(linesText(lineLabel(selRows, sideOf(this.sel)))), px(copiedWords(selRows.length))) +
            4 +
            CARD_BUTTON,
          px(LACKS.added),
        );
    return left + 12 + boxButtons() > width - WORDS_AT - TUCK;
  }
  emptyBox(size, side, selRows, edited) {
    return BOX_HEIGHT + (this.boxNarrow(this.boxRect(size, side).width, selRows, edited) ? ROW : 0);
  }

  // How tall a card, or the comment box's place, is in its line's row.
  entryHeight(entry) {
    if (entry.space) return INLINE_GAP + this.heldHeight;
    if (entry.removed) return INLINE_GAP + REMOVED_HEIGHT;
    return entry.box ? INLINE_GAP + this.boxHeight : cardHeight(entry);
  }

  // A press in the space under a line. Diff rows can't hold handlers, so a card's Edit and remove
  // buttons are found by where they sit, and act on the release over the same button, as a button
  // does; Edit's box can only take the keyboard once the press is over. The rest of a card, and
  // the comment box's place (the box floats over it with handlers of its own), only keep the press
  // from starting a selection.
  pressInline(index, below, event) {
    this.pressedButton = this.cardButtonAt(index, below, event);
  }

  // The card button under the pointer, as { id, action }, or null.
  cardButtonAt(index, below, event) {
    const x = event.local_position.x / (settings().zoom ?? 1);
    let y = below;
    for (const entry of this.inline.cards.get(index) ?? []) {
      const height = this.entryHeight(entry);
      if (y < height) {
        // The buttons are centered on the card's first line, or on the one under its words, as withInline draws them.
        const top =
          INLINE_TOP +
          PAD -
          (CARD_BUTTON - LINE) / 2 +
          (entry.stacked ? (entry.lines.length + (entry.own ? 1 : 0)) * LINE : 0);
        if (entry.long) {
          const under = INLINE_TOP + PAD + entry.lines.length * LINE,
            from = this.inlineBox(entry.side, settings().font_size).left + WORDS_AT;
          if (y >= under && y < under + LINE && x >= from && x < from + px(wholeWords(entry.whole)))
            return { id: entry.c.id, action: "whole" };
        }
        if (entry.box || entry.space || y < top || y >= top + CARD_BUTTON) return null;
        const { left, width } = this.inlineBox(entry.side, settings().font_size),
          end = left + width - CARD_END;
        if (entry.removed) {
          const undo = left + WORDS_AT + removedPx(entry.c, width) + UNDO_GAP;
          return x >= undo && x < undo + undoPx() ? { id: entry.c.id, action: "undo" } : null;
        }
        if (x >= end - CARD_BUTTON && x < end) return { id: entry.c.id, action: "remove" };
        if (x >= end - 2 * CARD_BUTTON && x < end - CARD_BUTTON) return { id: entry.c.id, action: "edit" };
        return null;
      }
      y -= height;
    }
    return null;
  }

  // A line's row, then the comments under it and the comment box's place, in one list item.
  withInline(line, index, t, size) {
    const entries = this.inline.cards.get(index) ?? [],
      held = this.inline.held === index && this.inline.box === null;
    if (!entries.length && !held) return line;
    return v_flex()
      .w_full()
      .flex_none()
      .child(line)
      .children(
        entries.map((entry) =>
          entry.box
            ? this.boxPlace(t, size)
            : entry.space
              ? div()
                  .w_full()
                  .h(INLINE_GAP + this.heldHeight)
                  .flex_none()
              : entry.removed
                ? this.removedCard(entry, t, size)
                : this.commentCard(entry, t, size),
        ),
      )
      .when(held, (e) =>
        e.child(
          div()
            .w_full()
            .h(INLINE_GAP + this.boxHeight)
            .flex_none(),
        ),
      );
  }

  // A pending comment under its lines, as one on a doc is drawn: its words first, and at the end of their line which lines
  // it's on, Edit and remove, or those on a line under more words than that. Every card is unsent, so none says so. Drawn inside the
  // list, so it holds no handlers: pressInline finds the buttons by where they sit.
  commentCard(entry, t, size) {
    const { c, side, lines, long, whole, stacked, own } = entry,
      { left, width } = this.inlineBox(side, size),
      { over, box } = lookOf(t);
    const button = (action, icon, tip) =>
      div()
        .id(`card-${action}-${c.id}`)
        .tooltip(tip)
        .size(CARD_BUTTON)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(markCorner(t))
        .cursor_pointer()
        .text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .child(svg(icon).size(ICON));
    const more =
      long &&
      div()
        .id(`card-whole-${c.id}`)
        .flex_none()
        .text_size(TEXT)
        .map(textStyle.label)
        .text_color(t.muted)
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .child(wholeWords(whole));
    const ends = h_flex()
      .h(LINE)
      .flex_none()
      .gap(distance.next)
      .items_center()
      .mr(CARD_END - SIDE)
      .text_size(TEXT)
      .text_color(t.muted)
      .when(long && !own, (e) => e.child(more))
      .child(
        div()
          .when(stacked, (e) => e.flex_1().min_w(0).truncate().text_right())
          .child(linesText(c.lines)),
      )
      .child(
        h_flex()
          .flex_none()
          .child(button("edit", PENCIL, "Edit this comment"))
          .child(button("remove", CLOSE, "Remove this comment")),
      );
    const words = v_flex()
      .flex_1()
      .min_w(0)
      .child(
        div()
          .h(lines.length * LINE)
          .flex_none()
          .overflow_hidden()
          .whitespace_nowrap()
          .text_color(t.foreground)
          .child(lines.join("\n")),
      )
      .when(own, (e) => e.child(h_flex().h(LINE).flex_none().child(more)));
    return div()
      .w_full()
      .h(cardHeight(entry))
      .flex_none()
      .pt(INLINE_TOP)
      .pl(left)
      .child(
        commentRow(h_flex().id(`comment-card-${c.id}`), BUBBLE, t.foreground)
          .w(width)
          .h(cardHeight(entry) - INLINE_GAP)
          .rounded(box)
          .bg(over)
          .child(
            stacked
              ? words.child(ends)
              : h_flex().flex_1().min_w(0).gap(distance.groups).items_start().child(words).child(ends),
          ),
      );
  }

  // What a card turns into once removed: its words, where the card's were, and Undo right after them.
  // Undo isn't where the x was, so a double click on that can't bring the comment straight back.
  removedCard({ c, side }, t, size) {
    const { left, width } = this.inlineBox(side, size),
      { corner, box, over } = lookOf(t);
    return div()
      .w_full()
      .h(INLINE_GAP + REMOVED_HEIGHT)
      .flex_none()
      .pt(INLINE_TOP)
      .pl(left)
      .child(
        commentRow(h_flex(), BUBBLE, t.dim)
          .w(width)
          .h(REMOVED_HEIGHT)
          .rounded(box)
          .bg(over)
          .child(
            h_flex()
              .h(LINE)
              .gap(UNDO_GAP)
              .items_center()
              .child(
                div().w(removedPx(c, width)).flex_none().truncate().text_color(t.muted).child(removedWords(c.text)),
              )
              .child(
                div()
                  .id(`card-undo-${c.id}`)
                  .w(undoPx())
                  .h(CARD_BUTTON)
                  .flex_none()
                  .flex()
                  .items_center()
                  .justify_center()
                  .text_size(TEXT)
                  .map(textStyle.label)
                  .rounded(corner)
                  .cursor_pointer()
                  .text_color(t.muted)
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .child("Undo"),
              ),
          ),
      );
  }

  // The comment box's place in the list, drawn like the box, so a frame where the box lags a
  // scroll still shows it there.
  boxPlace(t, size) {
    const { left, width } = this.boxRect(size);
    return div()
      .w_full()
      .h(INLINE_GAP + this.boxHeight)
      .flex_none()
      .pt(INLINE_TOP)
      .pl(left)
      .child(commentBox(div().w(width).h(this.boxHeight), t, this.commenting, false));
  }

  // A removed comment's row in the list at the foot, as tall as it was so the rows under it stay put.
  removedRow(c, t) {
    return (
      v_flex()
        .id(`removed-${c.id}`)
        .h(2 * ROW - 8)
        .flex_none()
        .px(distance.side)
        .pt(distance.near)
        .text_size(TEXT)
        .text_color(t.muted)
        .child(factsLine(t, commentPlace(c), { lead: t.muted, rest: t.dim }).flex_none())
        // 2px up, so its words sit where the comment's were.
        .child(
          h_flex()
            .h(24)
            .mt(-distance.set)
            .flex_none()
            .gap(UNDO_GAP)
            .items_center()
            .line_height(WORDS_TALL)
            .child(div().min_w(0).truncate().child(removedWords(c.text)))
            .child(lowButton(`comment-undo-${c.id}`, "Undo", t, (cx) => this.undoRemove(c.id, cx), true)),
        )
    );
  }

  // The comment box, right under the selected lines or in place of the card it edits. A text
  // field can't sit inside a list row, so it floats over its place there, moved with the list's
  // scroll. Its field grows with the text, so its height is measured and its place follows.
  commentBox(t, size, selRows, canAdd) {
    const { left, width } = this.boxRect(size),
      offset = this.diffScroll.offset().y;
    this.inline.drawnAt = offset;
    const entries = this.inline.cards.get(this.inline.box) ?? [],
      at = entries.findIndex((entry) => entry.box);
    const above = entries.slice(0, at).reduce((sum, entry) => sum + this.entryHeight(entry), 0);
    const top =
      this.inline.spans.top(this.inline.box) + this.inline.spans.line(this.inline.box) + above + INLINE_TOP - offset;
    const edited = this.editing ? this.pending().find((c) => c.id === this.editing) : null,
      narrow = this.boxNarrow(width, selRows, edited),
      half = (el) => (narrow ? el.flex_1().px(0).justify_center() : el);
    const lacks = this.lacksWords();
    const label = lacks
      ? edited
        ? LACKS.edited
        : LACKS.added
      : edited
        ? linesText(edited.lines)
        : (this.copied ?? linesText(lineLabel(selRows, sideOf(this.sel))));
    return (
      commentRow(
        commentBox(
          h_flex().id("comment-box").absolute().top(top).left(left).w(width).cursor_text(),
          t,
          this.commenting,
        ),
        BUBBLE,
        t.foreground,
        1,
      )
        .on_click(() => this.comment.focus())
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_size_change((box, cx) => {
          const height = Math.round(box.height / (settings().zoom ?? 1));
          if (height === this.boxHeight) return;
          const grew = height > this.boxHeight;
          this.boxHeight = height;
          // A box growing near the diff's foot would run under it; its row's item holds the box, so
          // bringing the item into view keeps the box whole.
          if (grew && this.inline.box !== null) this.scrollFloating(this.inline.box);
          cx.notify();
        })
        // Laid out as a card is, so its words stay where they are as it turns into the box. What it's on and its buttons are
        // under them, in two parts. Where it's narrow the buttons have a line of their own, and share all of it.
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(
              div()
                .id("comment-text")
                .flex_none()
                .child(Textarea.new(this.comment).w_full().text_size(WORDS).text_color(t.foreground)),
            )
            .child(
              (narrow ? v_flex().ml(TUCK - WORDS_AT) : h_flex().gap(distance.blocks).justify_between().items_center())
                .mt(distance.ends)
                .mb(TUCK - PAD)
                .mr(TUCK - SIDE)
                .child(
                  h_flex()
                    .h(ROW)
                    .min_w(0)
                    .when(narrow, (e) => e.pl(WORDS_AT - TUCK))
                    .gap(distance.near)
                    .items_center()
                    .child(
                      div()
                        .min_w(0)
                        .truncate()
                        .text_size(TEXT)
                        .text_color(lacks ? t.foreground : !edited && this.copied ? t.finished_words : t.muted)
                        .child(label),
                    )
                    .when(!edited && !lacks, (e) =>
                      e.child(
                        copyButton(
                          t,
                          "selection-copy",
                          {
                            done: Boolean(this.copied),
                            click: (cx) => this.copySelection(cx),
                            box: CARD_BUTTON,
                            among: true,
                          },
                          COPY,
                        ),
                      ),
                    )
                    // A new comment set aside for this edit comes back when it ends; say so, or it reads as lost.
                    .when(Boolean(edited && this.stash?.draft?.trim()), (e) =>
                      e.child(
                        div()
                          .id("draft-kept")
                          .flex_none()
                          .pl(distance.near)
                          .text_size(TEXT)
                          .text_color(t.dim)
                          .map(tipOn(t, "draft-kept", "It comes back when you save or cancel this edit"))
                          .child(KEPT),
                      ),
                    ),
                )
                .child(
                  h_flex()
                    .h(ROW)
                    .flex_none()
                    .gap(narrow ? TUCK : distance.set)
                    .items_center()
                    .child(
                      half(
                        textButton(
                          "comment-cancel",
                          "Cancel",
                          t,
                          (cx) => this.cancelBox(cx),
                          null,
                          !narrow,
                          false,
                          tuckCorner(t),
                        ),
                      ),
                    )
                    .child(
                      half(
                        solidButton(
                          "comment-add",
                          edited ? "Save" : "Add",
                          t,
                          (cx) => this.submitBox(cx),
                          canAdd ? false : (cx) => this.sayLacks(cx),
                          false,
                          tuckCorner(t),
                        ),
                      ),
                    ),
                ),
            ),
        )
    );
  }

  // Whether list row `k` has a fill, side by side on that side, where a blank half has one too.
  isTinted(k, side) {
    const cell = side ? this.cells[k] : null,
      index = side ? cell?.[side === "before" ? "left" : "right"] : k;
    if (index === null) return true;
    const kind = this.rows[index]?.kind;
    return kind === "+" || kind === "-" || (kind !== undefined && kind !== "@" && this.inSelection(k, side));
  }
  // Which of the rows around it are one shape with it. A comment under a row parts them.
  runAt(k, side) {
    const { cards } = this.inline;
    return {
      above: !cards.has(k - 1) && this.isTinted(k - 1, side),
      below: !cards.has(k) && this.isTinted(k + 1, side),
    };
  }

  diffRow(row, index, t, size, marked) {
    if (row.kind === "@") return this.hunkRow(row, t, size, this.codeInset(this.numberColumns.length, size), index);
    const numbers = this.numberColumns.map((column) =>
      column === "old" ? (row.kind === "+" ? undefined : oldNumber(row)) : row.kind === "-" ? undefined : row.number,
    );
    return this.lineCell(
      row,
      index,
      t,
      size,
      marked,
      this.inSelection(index, undefined),
      numbers,
      this.runAt(index),
      null,
      this.drawnWraps(size).lines.get(index) ?? 1,
    ).w_full();
  }

  // A side-by-side row: the old line on the left, the new on the right, a blank side tinted.
  splitRow(cell, k, /** @type {Drawn} */ t, size, marked) {
    const lines = this.drawnWraps(size).lines.get(k) ?? 1,
      height = rowHeight(size) * lines;
    if (cell.hunk !== undefined) return this.hunkRow(this.rows[cell.hunk], t, size, this.codeInset(1, size), k);
    if (cell.note !== undefined)
      return div()
        .w_full()
        .px(distance.box)
        .h(height)
        .flex_none()
        .truncate()
        .map(this.codeFont)
        .text_color(t.dim)
        .child(this.rows[cell.note].text);
    const half = (index, side) => {
      if (index === null)
        return div()
          .flex_1()
          .min_w(0)
          .relative()
          .h_full()
          .pl(10) // As lineCell's, so each half is as wide as the other.
          .child(
            lineShape(
              div().absolute().top(0).bottom(0).left(CODE_LINE.side).right(CODE_LINE.side).bg(`${t.raised}80`),
              this.runAt(k, side),
            ),
          );
      const row = this.rows[index];
      return this.lineCell(
        row,
        index,
        t,
        size,
        marked,
        this.inSelection(k, side),
        [side === "before" ? oldNumber(row) : row.number],
        this.runAt(k, side),
        this.diffX,
        lines,
      )
        .flex_1()
        .min_w(0);
    };
    return h_flex()
      .w_full()
      .h(height)
      .flex_none()
      .child(half(cell.left, "before"))
      .child(div().w(1).h_full().flex_none().bg(t.border))
      .child(half(cell.right, "after"));
  }

  // The least of a file's folder that tells it from others here with its name, "" for a name of its own.
  // Its first part is the one that differs.
  folderApart(f) {
    if (this.names?.files !== this.files) {
      const names = shortNames(this.files.map((file) => file.path));
      this.names = {
        files: this.files,
        apart: new Map(this.files.map((file, i) => [file.path, names[i].slice(0, -basename(file.path).length - 1)])),
      };
    }
    return this.names.apart.get(f.path) ?? "";
  }
  // A file's name in `room`, then, dim and where there's some left, where it was before a rename or
  // its folder. Over the diff (`tight`) it's in the terminal's font, and in the list in the app's. A folder cuts at its start, since its end says the most. One that tells two files of
  // the same name apart always shows in the list: the name stays whole while that folder still has
  // FOLDER_MIN, else both cut at their ends. The whole path is a hover away.
  // What a file's name and folder come to in `room`. The list draws its rows again on each frame that anything in the
  // panel scrolls, so each file's last answer is kept.
  pathWords(f, room, tight) {
    const kept = this.pathsKept.get(f),
      { width, files } = this;
    if (kept && kept.room === room && kept.tight === tight && kept.width === width && kept.files === files)
      return kept.words;
    const words = this.fitPath(f, room, tight);
    this.pathsKept.set(f, { room, tight, width, files, words });
    return words;
  }
  fitPath(f, room, tight) {
    const px = tight ? codeWordsPx : (text) => textPx(text, TEXT),
      name = basename(f.path),
      folder = f.path.slice(0, -name.length - 1);
    const left = room - px(name) - FOLDER_GAP,
      apart = !f.oldPath && (!this.width || px(folder) <= left) ? "" : this.folderApart(f);
    const after =
      apart ||
      (f.oldPath
        ? `from ${folderIn(f.oldPath, this.width ? left - px("from ") : 0, TEXT, px)}`
        : folderIn(folder, this.width ? left : 0, TEXT, px));
    const shown =
      Boolean(after) && (!this.width || (Boolean(apart) && !tight) || left >= Math.min(FOLDER_MIN, px(after)));
    const cut = tight && !shown && room < Math.min(NAME_TIGHT, px(name)),
      beside = left >= FOLDER_MIN ? left : Math.max(left, Math.min(px(after), Math.floor(room * 0.45)));
    return { name, apart, after, shown, cut, beside };
  }
  pathParts(f, room, t, tight = false, dim = t.dim) {
    const { name, apart, after, shown, cut, beside } = this.pathWords(f, room, tight);
    // A name that fits takes no part in the squeeze: losing a fraction of a pixel would cut it by letters.
    return [
      div()
        .min_w(0)
        .when(Boolean(shown && !apart) && this.width > 0, (e) => e.flex_none())
        .truncate()
        .when(cut, (e) => e.text_ellipsis_start())
        .when(!cut && !apart, (e) => e.text_ellipsis_middle())
        .child(name),
      shown &&
        div()
          .ml(FOLDER_GAP)
          .truncate()
          .text_color(dim)
          .when(Boolean(apart), (e) => e.flex_none().when(this.width > 0, (e) => e.max_w(beside)))
          .when(!apart, (e) => e.min_w(0).flex_shrink(1000).text_ellipsis_start())
          .child(after),
    ].filter(Boolean);
  }

  // The room a file row has for its path: the list's width (the panel's, or its column's) less
  // the list's and row's padding, the status letter, its counts and the gaps between them.
  pathRoom(f) {
    const counts = lineCountsPx(rowCounts(f), TEXT),
      besides = 12 + 16 + 14 + 8 + (counts && counts + 8);
    return this.listWidth() - besides - Number(this.columned()); // The column's own line.
  }

  // What a file's row leaves out: its path where that isn't all there, and lines too many to write in full.
  rowTip(f, room) {
    const name = basename(f.path),
      folder = f.path.slice(0, -name.length - 1),
      whole = !f.oldPath && (!this.width || textPx(name, TEXT) + (folder && FOLDER_GAP + textPx(folder, TEXT)) <= room);
    return [
      !whole && f.path,
      f.oldPath && `Was ${f.oldPath}`,
      f.onDisk && "Removed from Git, still on disk",
      Math.max(f.add, f.del) >= 1000 && `+${thousands(f.add)} −${thousands(f.del)}`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  // Virtual rows can't take handlers. Listen on the list and hang the preview
  // behind it so the row still gets its click.
  filePreviews(t, shown) {
    const tips = (t.motion.tips ??= new Tips());
    this.still.tips = tips;
    const leave = (cx) => {
      if (this.previewFile && tips.over.has(this.previewFile.id)) tips.leave(this.previewFile.id, cx);
    };
    const move = ({ position, bounds, local_position, pressed_button }, cx) => {
      if (!local_position || !bounds || pressed_button) return;
      const zoom = settings().zoom ?? 1,
        offset = this.fileScroll.offset().y,
        index = Math.floor((local_position.y / zoom + offset - 6) / ROW),
        file = shown[index];
      if (
        file &&
        file.path === this.previewFile?.file.path &&
        offset === this.previewFile.offset &&
        tips.over.has(this.previewFile.id)
      )
        return;
      leave(cx);
      const words = file && this.rowTip(file, this.pathRoom(file));
      if (!words) return;
      const id = `preview-${file.path}`,
        top = 6 + index * ROW - offset;
      this.previewFile = { file, index, offset, id, words };
      tips.drawn.add(id);
      tips.move(id, { position, bounds: { ...bounds, y: bounds.y + top * zoom, height: ROW * zoom } }, cx, {
        copy: file.path,
      });
    };
    const p = this.previewFile;
    let index = -1;
    if (p && (tips.over.has(p.id) || tips.on === p.id)) {
      index = shown[p.index]?.path === p.file.path ? p.index : shown.findIndex((f) => f.path === p.file.path);
      if (index >= 0) p.index = index;
    }
    return (el) =>
      el
        .on_mouse_down("left", (_e, cx) => tips.hide(cx))
        .on_mouse_down("right", (_e, cx) => tips.hide(cx))
        .on_mouse_move(move)
        .on_hover((on, cx) => {
          if (!on) leave(cx);
        })
        .on_scroll_wheel((_e, cx) => leave(cx))
        .when(index >= 0 && p.offset === this.fileScroll.offset().y, (e) =>
          e.child(
            div()
              .id("file-preview")
              .absolute()
              .left(0)
              .right(0)
              .top(6 + index * ROW - p.offset)
              .h(ROW)
              .map(tipOn(t, p.id, { title: p.words, copy: p.file.path }, { aside: true })),
          ),
        );
  }

  // One already viewed steps back, with a check in place of its letter.
  fileRow(f, t) {
    const open = this.open === f.path,
      viewed = Boolean(f.viewed),
      dim = open ? lookOf(t).faint : t.dim,
      room = this.pathRoom(f);
    return (
      listRow(t, open)
        .id(`file-${f.path}`)
        .gap(distance.next)
        .text_size(TEXT)
        // The open row's stronger fill leaves the plain amber too faint in light, so its M takes the deeper one.
        .child(
          h_flex()
            .w(ICON)
            .flex_none()
            .text_color(viewed ? dim : statusColor(f.status, open ? onSelected(t) : t))
            .child(swap(t, `seen-${f.path}`, viewed, div().child(f.status), svg("mods/tc-docs/check.svg").size(ICON))),
        )
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .overflow_hidden()
            .text_color(!viewed ? t.foreground : open ? t.muted : t.dim)
            .children(this.pathParts(f, room, t, false, dim)),
        )
        .when(f.add > 0 || f.del > 0, (e) =>
          e.child(lineCounts(viewed ? { added_words: dim, removed: dim } : t, rowCounts(f), TEXT)),
        )
    );
  }

  // A session's comment count in the picker's menu. In the folder on screen it goes only on the session a
  // send would reach, since the others in that folder wouldn't get the comments. With no
  // receiver yet, or in another folder, it shows on each session: picking any one makes it
  // the receiver.
  chipCount(s, comments, target) {
    if (target && s.root === this.root && s.on === this.on) return target?.address === s.address ? comments.length : 0;
    return this.shownComments(s.root, s.on).length;
  }

  // Which of the header's parts fit at this width, given how wide each draws, and the room left for
  // the session's button. The readouts give way to its whole name, and the controls only until it has
  // PICKER_FLOOR. The View and expand buttons, `fixed` wide given what shows, always stay.
  headerFit(px, pickerPx, fixed) {
    const shown = Object.fromEntries(GIVE_WAY.map((part) => [part, px[part] > 0]));
    const besides = () =>
      12 +
      [
        ...fixed(shown),
        ...["base", "totals", "count", "compare"].filter((part) => shown[part]).map((part) => px[part]),
        ...(shown.view ? [px.view - (shown.viewWords ? 0 : px.viewWords)] : []),
        ...(shown.plan ? [px.plan - (shown.planCount ? 0 : px.planCount)] : []),
      ].reduce((sum, w) => sum + w + HEADER_GAP, 0);
    const over = (part) =>
      besides() + (READOUTS.includes(part) ? pickerPx : Math.min(pickerPx, PICKER_FLOOR)) > this.width;
    if (!this.width) return { shown, room: undefined };
    for (const part of GIVE_WAY) if (over(part)) shown[part] = false;
    // A wide part leaving can make room again for a small one that left before it.
    for (const part of GIVE_WAY.toReversed()) {
      if (shown[part] || !px[part]) continue;
      shown[part] = true;
      if (over(part)) shown[part] = false;
    }
    return { shown, room: this.width - besides() };
  }

  // The branch a comparison goes by and how far ahead of it this one is. The branch gives way when there's no room for all of it.
  baseWords(lead = "") {
    const { ref, ahead } = this.base;
    return h_flex()
      .min_w(0)
      .items_baseline()
      .when(Boolean(lead), (e) => e.child(div().flex_none().child(`${lead}\u00a0`)))
      .child(div().min_w(0).truncate().text_ellipsis_middle().map(codeWords(1)).child(ref))
      .child(
        div()
          .flex_none()
          .ml(FACT_GAP)
          .child(count(ahead, "commit", "commits")),
      );
  }

  // Everything that changes how a diff is drawn. While the header has no room for the compare
  // choices they head this menu, as the plan ends it once its button goes.
  viewRows(shown, canCompare, baseLabel, canWiden) {
    const o = this.options;
    const flip = (id, label, on, action) => ({ id, label, on, action }),
      list = this.view() === "list";
    return [
      ...(shown.view
        ? []
        : VIEWS.map(({ id, label }, i) => ({
            id: `view-${id}`,
            label,
            checked: this.view() === id,
            title: i ? undefined : "Show as",
            line: i === VIEWS.length - 1,
            action: (cx) => this.showView(id, cx),
          }))),
      ...(canCompare && !shown.compare
        ? COMPARE.map((value, i) => ({
            id: `compare-${value}`,
            label: COMPARE_LABELS[value],
            checked: o.compare === value,
            ...(value === "branch" && baseLabel
              ? { note: this.baseWords(), tip: sinceTip(baseLabel) }
              : { tip: COMPARE_TIPS[value] }),
            title: i ? undefined : "Compare",
            line: i === COMPARE.length - 1,
            action: (cx) => this.setOption("compare", value, cx),
          }))
        : []),
      ...(canWiden ? [widthRow(this.wide(), (wide) => this.pickWide(wide))] : []),
      // Reader always wraps and shows only what changed.
      ...(list
        ? [
            flip("split-view", "Side by side", this.split, () => this.toggleSplit()),
            flip("wrap-lines", "Wrap long lines", this.wrapping(), () => this.toggleWrap()),
            flip("whole-file", "Whole file", o.wholeFile, (cx) => this.setOption("wholeFile", !o.wholeFile, cx)),
          ]
        : []),
      flip("show-whitespace", "Whitespace changes", !o.hideWhitespace, (cx) =>
        this.setOption("hideWhitespace", !o.hideWhitespace, cx),
      ),
      ...(!this.plan?.path || shown.plan
        ? []
        : this.plan.error
          ? [{ id: "plan-missing", label: PLAN_MISSING, tip: this.planTip() }]
          : [{ id: "open-plan", label: "Open plan", tip: this.planTip(), action: () => this.openPlan() }]),
    ];
  }

  // GitHub's per-file Viewed checkbox.
  viewedToggle(file, t, labeled, id = "file-viewed", radius = lookOf(t).corner) {
    return h_flex()
      .id(id)
      .h(ROW)
      .px(buttonSide.short)
      .gap(distance.icon)
      .flex_none()
      .items_center()
      .rounded(radius)
      .cursor_pointer()
      .map(lights(t, id, { radius }))
      .text_size(TEXT)
      .text_color(file.viewed ? t.foreground : t.muted)
      .on_click((_e, cx) => (id === "file-viewed" ? this.toggleViewed(cx) : this.toggleViewed(cx, file, () => {})))
      .child(tickBox(t, `${id}-tick-${file.path}`, file.viewed)) // The next file has its own, so it opens as it is.
      .when(labeled, (e) => e.child("Viewed"))
      .when(!labeled, (e) => e.map(tipOn(t, id, file.viewed ? "Viewed" : "Mark as viewed")));
  }

  // Over the diff: which file it is, then the steps through its changes, what opens or searches it,
  // and Viewed. With the list beside it, files are picked there, so the steps between them go.
  fileHeader(shown, t) {
    const at = shown.findIndex((f) => f.path === this.open),
      file = this.files.find((f) => f.path === this.open);
    if (!file) return null;
    const gone = file.status === "D" && !file.onDisk,
      hasChanges = !this.hidden && this.changes?.length > 0;
    // "3 of 27" keeps the width of its longest value, so the arrow and path beside it don't shift as it ticks.
    const counter = `${thousands(shown.length)} of ${thousands(shown.length)}`,
      counted = at >= 0 && shown.length > 1;
    const px = {
      tools: ROW + 2,
      steps: this.columned() ? 0 : 2 * ROW + 2 + (counted ? figuresPx(counter, TEXT) + 2 : 0) + 2,
      word: viewedWidth() - ROW,
    };
    const parts = { tools: true, steps: px.steps > 0, word: true };
    // The row's padding, the name's, the two change arrows, the first of the tools, Viewed's box and the gaps between them.
    const room = () =>
      this.diffWidth() -
      2 * EDGE -
      2 * (parts.steps ? PATH_PAD : distance.side) -
      4 * ROW -
      4 * 2 -
      FILE_GIVE_WAY.reduce((sum, part) => sum + (parts[part] ? px[part] : 0), 0);
    const keeps = Math.min(NAME_KEEPS, codeWordsPx(basename(file.path)));
    if (this.width) for (const part of FILE_GIVE_WAY) if (room() < keeps) parts[part] = false;
    // Over the whole path a tooltip would only repeat it. Of a moved file it shows where that was, and not where it is.
    const whole =
      !this.width ||
      codeWordsPx(basename(file.path)) + (file.path.includes("/") ? FOLDER_GAP + codeWordsPx(dirname(file.path)) : 0) <=
        room();
    const openTip = gone ? "This file was deleted" : "Open in Files";
    return h_flex()
      .h(BAR)
      .flex_none()
      .px(EDGE)
      .gap(distance.set)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .when(parts.steps, (e) =>
        e.child(
          h_flex()
            .id("file-steps")
            .flex_none()
            .gap(distance.set)
            .items_center()
            .child(
              iconButton(
                "file-prev",
                "mods/tc-docs/chevron-left.svg",
                at > 0,
                t,
                (cx) => this.stepFile(-1, cx),
                "Previous file",
              ),
            )
            .when(counted, (e) =>
              e.child(
                h_flex()
                  .flex_none()
                  .min_w(figuresPx(counter, TEXT))
                  .justify_center()
                  .text_color(t.dim)
                  .child(figures(`${thousands(at + 1)} of ${thousands(shown.length)}`, TEXT)),
              ),
            )
            .child(
              iconButton(
                "file-next",
                "mods/tc-docs/chevron-right.svg",
                at >= 0 && at < shown.length - 1,
                t,
                (cx) => this.stepFile(1, cx),
                "Next file",
              ),
            ),
        ),
      )
      .child(
        h_flex()
          .id("file-path")
          .flex_1()
          .min_w(0)
          .px(parts.steps ? PATH_PAD : distance.side)
          .overflow_hidden()
          .map(codeBeside())
          .map(textStyle.label)
          .map(tipOn(t, "file-path", (file.oldPath || !whole) && pathTip(file.path, file.oldPath)))
          .map(offersCopy("Copy path", file.path))
          .children(this.pathParts(file, room(), t, true)),
      )
      .when(parts.tools, (e) =>
        e
          .child(
            iconButton("open-files", "mods/tc-docs/file-text.svg", !gone, t, (cx) => this.openInFiles(cx), openTip),
          )
          .child(
            iconButton("find-open", "mods/tc-docs/search.svg", true, t, () => this.openFind(), {
              title: "Find in changes",
              keys: findKeys(),
            }),
          ),
      )
      .child(
        iconButton(
          "change-prev",
          "mods/tc-changes/chevrons-up.svg",
          hasChanges,
          t,
          () => this.stepChange(-1),
          "Previous change",
        ),
      )
      .child(
        iconButton(
          "change-next",
          "mods/tc-changes/chevrons-down.svg",
          hasChanges,
          t,
          () => this.stepChange(1),
          "Next change",
        ),
      )
      .when(!parts.tools, (e) =>
        e.child(
          this.fileMenu.render(
            t,
            svg("mods/tc-changes/ellipsis.svg").size(ICON),
            [
              gone
                ? { id: "menu-open-files", label: openTip }
                : { id: "menu-open-files", label: openTip, action: (cx) => this.openInFiles(cx) },
              { id: "menu-find", label: "Find in changes", note: findKey(), action: () => this.openFind() },
            ],
            { width: FILE_MENU_WIDTH, align: "right", tip: "More", icon: true },
          ),
        ),
      )
      .child(this.viewedToggle(file, t, parts.word));
  }

  findBar(t) {
    const count = this.matches.length,
      limited = count >= 10000;
    // A press beside the box, like on the count, leaves the keyboard in it.
    return h_flex()
      .h(BAR)
      .flex_none()
      .px(EDGE)
      .gap(distance.set)
      .items_center()
      .line_height(WORDS_TALL)
      .border_b(1)
      .border_color(t.border)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(field(t, "find-text", this.findInput, this.finding).flex_1().min_w(0))
      .child(
        findSteps(
          t,
          { typed: Boolean(this.query), at: this.findAt, count, more: limited ? "+" : "", state: this },
          iconButton(
            "find-prev",
            "mods/tc-changes/chevron-up.svg",
            count > 0,
            t,
            (cx) => {
              this.stepFind(-1);
              cx.notify();
            },
            { title: "Previous match", keys: ["⇧", "Enter"] },
          ),
          iconButton(
            "find-next",
            "mods/tc-docs/chevron-down.svg",
            count > 0,
            t,
            (cx) => {
              this.stepFind(1);
              cx.notify();
            },
            { title: "Next match", keys: ["Enter"] },
          ),
          iconButton("find-close", "mods/tc-docs/x.svg", true, t, (cx) => this.closeFind(cx), {
            title: "Close",
            keys: ["Esc"],
          }),
        ),
      );
  }

  clearFilter(cx) {
    this.filter = "";
    this.filterInput.set_value("");
    cx.notify();
  }

  hiddenNotice(t) {
    const file = this.files.find((f) => f.path === this.open);
    const text =
      this.hidden === "deleted"
        ? `${file?.onDisk ? "Removed from Git" : "Deleted"}, ${count(file?.del ?? 0, "line")}`
        : (HIDDEN_TEXT[this.hidden] ??
          `Large change hidden: +${thousands(file?.add ?? 0)} −${thousands(file?.del ?? 0)}`);
    return h_flex()
      .flex_1()
      .min_h(0)
      .pr(EDGE)
      .items_start()
      .child(notice(text, t.muted).min_w(0).flex_shrink(1))
      .child(
        div()
          .flex_none()
          .py(distance.ends)
          .child(textButton("show-diff", "Show", t, (cx) => this.reveal(cx), null, true)),
      );
  }

  planTip() {
    const { path, error, guessed } = this.plan;
    return error
      ? { title: `Can't open ${basename(path)}`, under: `${error}. This session named it as its plan.` }
      : { title: `Open ${basename(path)}`, under: guessed && GUESS_TIP };
  }
  // "Plan 7 of 12", with a green check once all of it is done, or "Plan" for one with no checklist. A label whose file can't be read says so.
  planButton(t, counted = true) {
    const { path, error, progress } = this.plan ?? {};
    if (!path) return null;
    if (error)
      return div()
        .id("plan-missing")
        .flex_none()
        .text_color(t.dim)
        .map(tipOn(t, "plan-missing", this.planTip()))
        .child(PLAN_MISSING);
    const count = counted && planCount(progress);
    return textButton(
      "open-plan",
      h_flex()
        .gap(distance.icon)
        .child("Plan")
        .when(Boolean(count), (e) =>
          e
            .when(count.finished, (e) =>
              e.child(svg("mods/tc-docs/check.svg").size(PLAN_CHECK).flex_none().text_color(t.finished_words)),
            )
            .child(div().text_color(t.muted).child(figures(count.text, TEXT))),
        ),
      t,
      () => this.openPlan(),
      null,
      true,
    ).map(tipOn(t, "plan-missing", this.planTip()));
  }
  planPx() {
    const { path, error, progress } = this.plan ?? {},
      count = planCount(progress);
    if (!path) return { plan: 0, planCount: 0 };
    const planCountPx = !error && count ? 5 + figuresPx(count.text, TEXT) + (count.finished ? PLAN_CHECK + 5 : 0) : 0;
    return {
      plan: error ? textPx(PLAN_MISSING, TEXT) : 20 + textPx("Plan", TEXT) + planCountPx,
      planCount: planCountPx,
    };
  }

  render(cx) {
    this.asked = { at: Date.now() };
    try {
      return this.motion.drawing(cx, () => this.draw(cx));
    } finally {
      this.asked = null;
    }
  }
  draw(cx) {
    this.drawn++;
    this.widening.now();
    if (shared(BACK_HANDOFF)) this.takeBack(cx);
    this.followVisit(cx);
    this.leaveWhole(cx);
    if (this.wasTyping) cx.timer.after(0, (cx) => this.typeOn(cx));
    if (this.key() !== this.context?.key) this.refresh(cx);
    else if (
      this.shownView &&
      !this.loading &&
      this.files.length &&
      (this.view() !== this.shownView || (this.shownView === "reader" && this.reader.outdated()))
    )
      this.followView(cx);
    else this.refreshIfDue(cx);
    // A switch between one column and side by side renumbers the list's rows: keep the top line in view.
    const split = this.splitOverride ?? this.autoSplit();
    if (split !== this.split) {
      const [top] = this.visibleRows(undefined, this.drawnSpans());
      this.setSplit(split);
      this.dragging = false;
      if (this.rows.length) this.scrollToRow(top, "top");
    }
    if (!split || this.diffXPath !== this.open) {
      this.diffX = 0;
      this.diffXPath = this.open;
    } else this.diffX = Math.min(this.diffX, this.maxDiffX());
    this.loadPlan(cx);
    this.seekLines(cx);
    const reviewTab = this.reviewTab();
    const reading = this.view() === "reader",
      t = dress(this.motion.on(theme(), cx)),
      size = settings().font_size,
      add = this.files.reduce((n, f) => n + f.add, 0),
      del = this.files.reduce((n, f) => n + f.del, 0);
    const sessions = this.sessions(),
      comments = this.shownComments(),
      target = this.target(),
      who = target && called(target.label, target.address),
      sendsTo = target && `Send to ${who}`,
      shown = this.shownFiles();
    const marked = this.commentedMarks(comments);
    this.followEdit();
    const selRows = this.selectedRows(),
      viewedCount = this.files.filter((f) => f.viewed).length;
    this.codeFont = codeFont();
    // Wrapping turned on or off, here or in another copy, or a new width while wrapping, changes
    // how tall the rows above the view are: keep the row at the view's top there, as a switch to
    // side by side does. Only for the rows last drawn, since a new file starts at its own top.
    const { rows: drawnRows, split: drawnSplit, spans: drawnSpans, columns: drawnColumns } = this.inline;
    if (
      drawnRows === this.rows &&
      drawnSplit === this.split &&
      drawnColumns !== this.wrapped(size).columns &&
      this.rows.length
    ) {
      const top = drawnSpans.at(this.diffScroll.offset().y).index;
      if (top > 0) this.scrollFloating(top, "top");
    }
    this.layoutInline(comments, selRows);
    this.wrapSoon(cx);
    const each = rowsPerItem(this.listCount()),
      short = this.short();
    const canAdd = Boolean((this.editing || selRows.length) && this.draft.trim());
    this.drawnSending = this.sending;
    const late = this.lateComments();
    this.drawnLate = late.length;
    const canSend = Boolean(comments.length && target && !(this.editing && !this.draft.trim()));
    // Until its files are there, the base is still the one of what was compared before.
    const branchDiff = this.options.compare === "branch" && Boolean(this.base?.ref) && this.base.ahead > 0;
    // While a newly picked session loads, the sections keep the last one's sizes, so the
    // panel changes once when the files arrive instead of collapsing and springing back.
    const settling = Boolean(this.loading && !this.root && this.layout);
    // Until a newly picked folder's first load lands, its counts are unknown: the count chip
    // and totals keep their places but stay hidden, rather than reading "0 files" and "+0 −0".
    const counting = Boolean(this.loading && !this.root);
    // With no files, "0 files" and "+0 −0" say nothing the empty line below doesn't. They keep
    // their places, hidden, so the header doesn't shift when the first file arrives.
    const empty = !counting && !this.files.length;
    // A folder it found a checkout for before will get the compare row, so the row is drawn
    // from the first frame, even when the last folder's sizes (or a fresh copy) had none.
    // Roots are saved under terminals' folders, which use forward slashes; a Windows pane's
    // folder uses backslashes.
    const { cwd, on } = this.location();
    // Herdr says itself which branch a terminal's folder is on, for one it never looked in.
    const at = cwd?.replace(/\\/g, "/"),
      onBranch = () =>
        panes().some((pane) => pane.branch && pane.cwd?.replace(/\\/g, "/") === at && machineOf(pane.terminal) === on);
    const knownCheckout = counting && Boolean(at && (this.roots.get(rootKey(on, at))?.root || onBranch()));
    const layout = settling
      ? { ...this.layout, options: this.layout.options || knownCheckout }
      : {
          options: this.root ? Boolean(this.hasHead) : knownCheckout,
          filter: this.files.length > FILTER_AFTER,
          listHeight: listHeight(shown.length, this.open ? OPEN_LIST_ROWS : LIST_ROWS),
          header: Boolean(this.open),
        };
    if (!settling) {
      const kept = JSON.stringify(layout);
      if (kept !== this.layoutKept && !this.loading) localStorage.setItem(LAYOUT_KEPT, (this.layoutKept = kept));
      this.layout = layout;
    }
    // Bare in the layout's sheet, as Herdr's own panels are; as a tab of its own, on a filled background.
    const bare = props()?.bare === true;
    // The file count's digits are tabular and its width follows its length, so the base beside
    // it holds still while digits tick ("12 files" to "13 files").
    const countLabel = viewedCount
      ? `${thousands(viewedCount)} of ${thousands(this.files.length)} viewed`
      : count(this.files.length, "file", "files");
    const addLabel = `+${thousands(add)}`,
      delLabel = `−${thousands(del)}`;
    const baseLabel = branchDiff ? spaced(`vs ${this.base.ref}`, count(this.base.ahead, "commit", "commits")) : "";
    const here = this.location(),
      visit = this.visit(),
      pinned = visit ? null : this.pinned,
      following = { target: here.target, folder: this.root ?? here.cwd };
    const picked = COMPARE_LABELS[this.options.compare] ?? PRESSED[this.options.compare],
      pickerPx = this.picker.px(sessions, pinned, following);
    // The usual ones, and the one that's shown when that's none of them, like a pull request.
    const compares = Object.entries(COMPARE_LABELS);
    if (PRESSED[this.options.compare]) compares.unshift([this.options.compare, PRESSED[this.options.compare]]);
    // A part with nothing to say, like the base on a branch with nothing ahead, is 0 wide.
    const viewPx = switchPx(VIEWS.map(({ label }) => label));
    const widening = layout.options && !empty && this.canWiden();
    const { shown: parts, room } = this.headerFit(
      {
        base:
          baseLabel && layout.options
            ? textPx(baseLabel.replace(this.base.ref, ""), TEXT) + codeWordsPx(this.base.ref)
            : 0,
        // Reader's page has both.
        totals: reading ? 0 : lineCountsPx({ added: addLabel, removed: delLabel }, TEXT),
        count: reading ? 0 : figuresPx(countLabel, TEXT),
        view: layout.options ? viewPx : 0,
        viewWords: layout.options ? viewPx - iconSwitchPx(VIEWS.length) : 0,
        compare: layout.options ? switchPx(compares.map(([, label]) => label)) : 0,
        ...this.planPx(),
      },
      pickerPx,
      (parts) => [
        MENU_BUTTON_PX + textPx(layout.options && !parts.compare ? picked : "View", TEXT),
        ROW,
        ...(visit ? [ROW] : []), // Its ×.
      ],
    );
    const merged = layout.options && !parts.compare,
      plan = parts.plan && this.planButton(t, parts.planCount);
    const quiet = counting || empty;
    const panel = v_flex()
      .id("changes")
      .map(tipRoom(t, "changes", 6))
      .size_full()
      .when(bare && panelInSight(), (e) => e.max_w(panelInSight()))
      .min_h(0)
      .overflow_hidden()
      .when(!bare, (e) => e.bg(t.background))
      .text_color(t.foreground)
      .text_size(TEXT)
      .track_focus(this.handle)
      .children(
        this.wasTyping
          ? [
              keeps.stand(this.wasTyping, cx, () => {
                this.wasTyping = null;
              }),
            ]
          : [],
      )
      .on_size_change((size, cx) => {
        const width = size.width / (settings().zoom ?? 1);
        if (width === this.width && !this.widening.next) return;
        this.widening.change(
          cx,
          () => {
            this.width = width;
          },
          (cx, drawn) => {
            // Over the diff the list is five rows again, so the open file can be past its end.
            const revealed = this.columned() !== this.wasColumned && this.open;
            this.wasColumned = this.columned();
            if (revealed) this.revealOpen();
            // Shared state is saved to disk, so a window drag writes it only when the layout changes.
            if (layoutAt(this.width) !== layoutAt(shared(this.widthKey()) ?? 0)) setShared(this.widthKey(), this.width);
            if (!drawn || revealed) cx.notify();
          },
        );
      })
      .map(
        panelKeys(t, (e, cx) => {
          if (pastes(e, cx)) return;
          if (
            (e.keystroke === "ctrl-c" || e.keystroke === "cmd-c") &&
            !this.commenting &&
            !this.filtering &&
            !this.finding &&
            selRows.length
          ) {
            this.copySelection(cx);
            cx.stop_propagation();
            return;
          }
          if ((e.keystroke === "ctrl-f" || e.keystroke === "cmd-f") && this.open) {
            this.openFind(undefined, cx);
            cx.stop_propagation();
            cx.notify();
            return;
          }
          if (e.key !== "escape") return;
          if (this.finding) {
            this.closeFind(cx);
            cx.stop_propagation();
            return;
          }
          if (this.commenting || this.sel || this.editing) {
            this.cancelBox(cx);
            this.handle.focus();
            cx.stop_propagation();
          } else if (this.filtering) {
            this.clearFilter(cx);
            this.filterInput.blur();
            this.handle.focus();
            cx.stop_propagation();
          } else if (this.isLooking) {
            this.clearLooking(cx);
            this.focusInput.blur();
            this.handle.focus();
            cx.stop_propagation();
          } else if (reading && this.reader.inReport) {
            this.reader.openReport(false, cx);
            cx.stop_propagation();
          } else if (reading && this.reader.deeper.isUp) {
            this.reader.deeper.close(cx);
            cx.stop_propagation();
          } else if (this.lentWhole) {
            this.toReader(cx);
            cx.stop_propagation();
          } else if (visit) {
            closeChange();
            cx.stop_propagation();
          }
        }),
      )
      // The one row over the change, padded 6px like the rows under it so its buttons line up with theirs.
      .child(
        h_flex()
          .id("changes-header")
          .h(PANE_STRIP + 1) // Its line. The row is on one line with the bars over the panes beside it.
          .flex_none()
          .px(EDGE)
          .gap(HEADER_GAP)
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .text_size(TEXT)
          .line_height(WORDS_TALL)
          // Should a guess at text widths run short, this half clips; the buttons after it never do.
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .overflow_hidden()
              .gap(HEADER_GAP)
              .items_center()
              .child(
                this.picker.render(t, sessions, pinned, following, {
                  room,
                  width: this.width,
                  onPin: (address, cx) => this.pin(address, cx),
                  countOf: (s) => this.chipCount(s, comments, target),
                }),
              )
              .when(parts.compare, (e) =>
                e.child(
                  switcher(
                    "compare",
                    compares.map(([value, label]) => ({
                      id: value,
                      label,
                      tip: value === "branch" && baseLabel ? sinceTip(baseLabel) : COMPARE_TIPS[value],
                    })),
                    this.options.compare,
                    t,
                    (value, cx) => this.setOption("compare", value, cx),
                  ),
                ),
              )
              .when(parts.base, (e) =>
                e.child(
                  div().id("branch-base").min_w(0).overflow_hidden().text_color(t.dim).child(this.baseWords("vs")),
                ),
              ),
          )
          .when(parts.count, (e) =>
            e.child(
              h_flex()
                .id("file-count")
                .flex_none()
                .text_color(t.dim)
                .when(quiet, (e) => e.opacity(0))
                .child(figures(countLabel, TEXT)),
            ),
          )
          .when(parts.totals, (e) =>
            e.child(
              h_flex()
                .id("changes-totals")
                .flex_none()
                .when(quiet, (e) => e.opacity(0))
                .child(lineCounts(t, { added: addLabel, removed: delLabel }, TEXT)),
            ),
          )
          .when(Boolean(plan), (e) => e.child(plan))
          .when(parts.view, (e) =>
            e.child(
              switcher(
                "view",
                VIEWS.map(({ icon, ...choice }) => (parts.viewWords ? choice : { ...choice, tip: choice.label, icon })),
                reading ? "reader" : "list",
                t,
                (view, cx) => this.showView(view, cx),
              ),
            ),
          )
          .child(
            this.viewMenu.render(
              t,
              div()
                .flex_none()
                .child(merged ? picked : "View"),
              this.viewRows(parts, layout.options, baseLabel, widening),
              {
                // Its right edge is the button's, so this much keeps its left edge inside the panel.
                width: merged
                  ? Math.max(VIEW_WIDTH, Math.min(MERGED_WIDTH, this.width - ROW - HEADER_GAP - 2 * EDGE))
                  : VIEW_WIDTH,
                align: "right",
                tip: merged ? "Compare and view options" : undefined,
              },
            ),
          )
          .child(
            reviewTab
              ? iconButton(
                  "close-tab",
                  "mods/tc-changes/minimize-2.svg",
                  true,
                  t,
                  () => this.toggleTab(),
                  "Close the Changes tab",
                )
              : iconButton(
                  "open-tab",
                  "mods/tc-changes/maximize-2.svg",
                  true,
                  t,
                  () => this.toggleTab(),
                  "Open in a tab",
                ),
          )
          .when(Boolean(visit), (e) =>
            e.child(iconButton("close-change", "mods/tc-docs/x.svg", true, t, () => closeChange(), "Close")),
          ),
      );
    // What the list says when it has no rows: empty, loading, an error or no folder. Beside the
    // column it sits over the diff, which would otherwise stand blank, rather than wrapping in
    // the column.
    // A filter that leaves none of them out says so under its box instead.
    const filtered = this.filter.trim(),
      stateLine = !this.files.length && this.stateLine(t);
    // Past BESIDE_AT the Filter box and file list become a column beside the diff, which gets the
    // full height; in a narrower panel they stack above it and the list shrinks while a file is open.
    const columned = this.columned() && !reading,
      names = target && !columned && textPx(sendsTo, TEXT) + iconPx(programAt(target.address)) <= SEND_MOST;
    // Removing the last comment keeps the header row while it can be undone, folded or not, so Undo stays where it was.
    const got = this.sentTo,
      whoGot = got ? [goingTo("comments-sent", got.label, got.address)] : [],
      waits = late[0]?.goes,
      byDraft = Boolean(waits?.to) && isHeld(waits.to.address, waits.at),
      lateTo = waits?.to
        ? goingTo("comments-late", waits.to.label, waits.to.address)
        : { name: "the session", app: null };
    const kept = this.withRemoved(comments, "list"),
      drawer = this.motion.part("comments", "comments-drawer", this.commentsOpen, 6),
      listed = drawer ? kept : [],
      listing = kept.length > 0;
    const sendBar = [
      (listing || Boolean(late.length || this.sent || this.sendError)) &&
        v_flex()
          .flex_none()
          .px(EDGE)
          .pt(EDGE)
          .gap(distance.set)
          .border_t(1)
          .border_color(t.border)
          .when(listing, (e) =>
            e
              // Send is as far from the row's end as from its top, so it sits evenly in the fill under the pointer.
              // pl(5): the chevron's glyph sits 3px inside its box, so its ink starts 14px in, on
              // the file letters' column.
              .child(
                h_flex()
                  .id("comments-toggle")
                  .h(BAR - 1)
                  .pl(5) // Its icon has 3px of its own inside its box.
                  .pr(BAR_IN)
                  .gap(distance.next)
                  .items_center()
                  .line_height(WORDS_TALL)
                  .rounded(lookOf(t).corner)
                  .cursor_pointer()
                  .map(lights(t, "comments-toggle"))
                  .on_click((_e, cx) => {
                    this.commentsOpen = !this.commentsOpen;
                    this.motion.fold("comments", this.commentsOpen, cx);
                    cx.notify();
                  })
                  .child(
                    div()
                      .flex_none()
                      .text_color(t.dim)
                      .child(foldArrow(t, "comments-arrow", this.commentsOpen)),
                  )
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .truncate()
                      .text_size(TEXT)
                      .map(textStyle.label)
                      .child(comments.length ? count(comments.length, "comment", "comments") : "No comments"),
                  )
                  .child(
                    solidButton(
                      "comments-send",
                      names ? sendWords(t, who, comments.length > 0, programAt(target.address)) : "Send",
                      t,
                      (cx) => this.send(cx),
                      canSend || !comments.length
                        ? !canSend // With no comment there's nothing left to send.
                        : (cx) => {
                            if (target) {
                              // The emptied comment can be in another file, or under the other view.
                              const empty = comments.find(({ id }) => id === this.editing);
                              if (empty) this.openComment(empty, cx);
                              return this.sayLacks(cx);
                            }
                            this.noSession = this.commentsKey();
                            cx.notify();
                          },
                      false,
                      nested(lookOf(t).corner, BAR_IN),
                    )
                      // A long session name, and any in the narrow column, is left to the tooltip.
                      .map(
                        tipOn(
                          t,
                          "comments-send",
                          target && !names && sendsTo,
                          tipNaming(t, target ? [{ name: who, app: programAt(target.address) }] : []),
                        ),
                      ),
                  ),
              ),
          )
          // Bottom padding inside the scroll, so the last comment meets the border when scrolled.
          // Folded, the 6px under the row stays, so it grows from there.
          .when(listing && !drawer, (e) => e.child(div().h(EDGE)))
          .when(listed.length > 0, (e) =>
            e.child(
              drawer.box(div().id("comments-drawer").flex_none()).child(
                drawer
                  .inside(drawer.fades(v_flex().id("comments-drawn")))
                  .relative()
                  .children(scrollBar(t, "comments-list", this.commentsScroll))
                  .child(
                    v_flex()
                      .id("comments-list")
                      .track_scroll(this.commentsScroll)
                      .pr(distance.side)
                      .max_h(140)
                      .overflow_y_scroll()
                      .pb(distance.ends)
                      .gap(distance.set)
                      .children(
                        listed.map(({ c, removed }) =>
                          removed
                            ? this.removedRow(c, t)
                            : h_flex()
                                .id(`comment-${c.id}`)
                                .h(2 * ROW - 8)
                                .flex_none()
                                .pl(distance.side)
                                .pr((ROW - 8) / 2)
                                .gap(distance.next)
                                .items_center()
                                .rounded(lookOf(t).corner)
                                .cursor_pointer()
                                .map(lights(t, `comment-${c.id}`))
                                .text_size(TEXT)
                                .on_click((_e, cx) => this.openComment(c, cx))
                                // The words go under the lines they're about, as one row would cut both.
                                .child(
                                  v_flex()
                                    .flex_1()
                                    .min_w(0)
                                    .child(factsLine(t, commentPlace(c), { lead: t.muted, rest: t.dim }))
                                    .child(
                                      div()
                                        .truncate()
                                        .child(c.text.replace(/\s*\n\s*/g, " ")),
                                    ),
                                )
                                .child(
                                  div()
                                    .id(`comment-remove-${c.id}`)
                                    .size(ROW)
                                    .flex_none()
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .rounded(lookOf(t).corner)
                                    .cursor_pointer()
                                    .text_color(t.dim)
                                    .map(tipOn(t, `comment-remove-${c.id}`, "Remove this comment"))
                                    .map(lights(t, `comment-remove-${c.id}`, { color: t.selected }))
                                    .hover((s) => s.text_color(t.foreground))
                                    .on_click((_e, cx) => {
                                      cx.stop_propagation();
                                      this.removeComment(c.id, "list", cx);
                                    })
                                    .child(svg("mods/tc-docs/x.svg").size(ICON)),
                                ),
                        ),
                      ),
                  ),
              ),
            ),
          )
          .when(listing && !target, (e) =>
            e.child(
              div()
                .px(distance.side)
                .pb(distance.ends)
                .text_size(TEXT)
                .text_color(this.noSession === this.commentsKey() ? t.foreground : t.dim) // Lit by a press on Send, which it answers.
                .child(
                  sessions.some((s) => s.root === this.root && s.on === this.on)
                    ? comments.length
                      ? `Pick a session above to send ${comments.length === 1 ? "this" : "these"} to.`
                      : "Pick a session above."
                    : `No agent is running in this folder.${comments.length ? ` Your ${comments.length === 1 ? "comment stays" : "comments stay"} here.` : ""}`,
                ),
            ),
          )
          .when(late.length > 0, (e) =>
            e.child(
              h_flex()
                .id("comments-late")
                .pl(distance.side)
                .pr(BAR_IN)
                .pb(distance.ends)
                .gap(distance.icon)
                .items_center()
                .text_size(TEXT)
                .text_color(t.muted)
                .when(byDraft, (e) => e.map(tipOn(t, "comments-late", heldTip(late.length === 1))))
                .child(
                  h_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(distance.icon)
                    .items_start()
                    .child(
                      h_flex().h(WORDS_TALL).flex_none().items_center().child(svg("mods/tc-side/clock.svg").size(ICON)),
                    )
                    .child(
                      div()
                        .flex_1()
                        .min_w(0)
                        .child(
                          namedLines(
                            t,
                            byDraft
                              ? (bothFailed(waits.to.address, waits.at, lateTo.name) ??
                                  waitsIn(lateTo.name, count(late.length, "comment", "comments"), late.length === 1))
                              : onItsWay(lateTo.name),
                            [lateTo],
                          ),
                        ),
                    ),
                )
                .children(byDraft ? [bothButton(t, "comments-both", waits.to.address, waits.at)] : []),
            ),
          )
          .when(Boolean(this.sent) && !late.length, (e) =>
            e.child(
              div()
                .px(distance.side)
                .pb(distance.ends)
                .text_size(TEXT)
                .text_color(t.finished_words)
                .child(namedLines(t, this.sent, whoGot)),
            ),
          )
          .when(Boolean(this.sendError), (e) =>
            e.child(
              div()
                .px(distance.side)
                .pb(distance.ends)
                .text_size(TEXT)
                .text_color(t.foreground)
                .child(withSign(t, namedLines(t, this.sendError, whoGot))),
            ),
          ),
    ].filter(Boolean);
    const paged = Boolean(this.reader.page?.items.length && this.files.length);
    if (reading)
      return panel.children([
        this.waits.page.look(!paged && !this.error && (!stateLine || this.isFirst()), cx).over(
          "changes-page-wait",
          paged
            ? this.reader.render(t, cx)
            : div()
                .flex_1()
                .min_h(0)
                .children(stateLine ? [stateLine] : this.error ? [this.stateLine(t)] : []),
          (come) => this.reader.bars(t, come),
        ),
        ...sendBar,
      ]);
    // Before anything below asks how much of its bars and words show.
    this.waits.list.look(this.isFirst() && !this.files.length && !this.error, cx);
    this.waits.diff.look(
      !this.error &&
        !this.note &&
        !this.hidden &&
        !this.rows.length &&
        (this.reads?.context === this.context ? this.reads.path === this.open : this.isFirst()),
      cx,
    );
    // With no files it's as tall as what it says about that.
    const listBox = layout.listHeight + 1,
      said = this.waits.list.tall("changes-room"),
      listGoes = said > 0 && !shown.length ? Math.max(listBox, said + (this.files.length > 0 ? 1 : 0)) : listBox,
      says = (line) =>
        this.waits.list
          .fade(this.waits.list.measured("changes-room", div().id("changes-said").w_full().flex_none()))
          .child(line);
    const listSide = [
      // Like Files' Go to file and search boxes: the count inside at the right,
      // its icon and count 14px in, on the rows' inset.
      // In the column it sits in a band level with the file header, so the line under both runs
      // straight across, 4px above and below the box, which puts its text on the file name's baseline.
      layout.filter &&
        div()
          .flex_none()
          .px(EDGE)
          .pt(distance.near)
          .h(columned ? BAR : BAR - 1)
          .when(columned, (e) => e.border_b(1).border_color(t.border))
          .child(
            field(t, "file-filter", this.filterInput, this.filtering, {
              note: filtered && shown.length ? count(shown.length, "match", "matches") : "",
              clear: this.filter ? (cx) => this.clearFilter(cx) : undefined,
            }),
          ),
      // +1: the bottom line is inside the box, and the rows need all of listHeight, or one row
      // scrolls a pixel. A state line holds the same height, growing only
      // when a long error wraps. Once git says there are no files nothing sits under the box,
      // so no line; while a folder loads the line stays, so it doesn't blink on a switch.
      div()
        .id("changes-room")
        .relative()
        .when(columned, (e) => e.flex_1().min_h(0))
        .when(!columned, (e) =>
          e
            .flex_none()
            .map((e) => (shown.length ? e.h(listBox) : e.min_h(listBox)))
            .map((e) => this.waits.list.box("changes-room", e, listGoes))
            .when(this.files.length > 0 || this.loading, (e) => e.border_b(1).border_color(t.border)),
        )
        .when(shown.length > 0, (e) =>
          e
            .map(this.filePreviews(t, shown))
            // The padding sits on the list, inside its scroll, so rows run to the border at both ends.
            .child(
              div()
                .id("changes-rows")
                .absolute()
                .inset_0()
                .map((el) => this.still.on(this.waits.list.fade(el)))
                .child(
                  v_virtual_list(
                    "changes-list",
                    shown.length,
                    ROW,
                    (i) => shown[i].path,
                    (range) => shown.slice(range.start, range.end).map((f) => this.fileRow(f, t)),
                  )
                    .size_full()
                    .p(EDGE)
                    .track_scroll(this.fileScroll)
                    // A click on the open file's row does nothing; nothing in the panel closes by a second click.
                    .on_item_click((path, cx) => {
                      pressed("changes-list", cx);
                      if (path !== this.open) this.pick(path, cx);
                    }),
                ),
            )
            .children(scrollBar(t, "changes-list", this.fileScroll, { right: -1 })),
        )
        .when(!columned && stateLine, (e) => e.child(says(stateLine)))
        .when(this.files.length > 0 && !shown.length, (e) =>
          e.child(
            says(
              notice(
                `No files match ${quoted(filtered)}`,
                t.muted,
                textButton("filter-none", "Clear", t, (cx) => this.clearFilter(cx)),
              ),
            ),
          ),
        )
        .children(
          this.waits.list.bars("changes-list", (come) =>
            rowBars(t, {
              real: come
                ? shown.slice(0, ROWS).map((f) => ({
                    name: drawnPx(basename(f.path), TEXT),
                    end: lineCountsPx(rowCounts(f), TEXT),
                  }))
                : [],
              gap: 8,
              end: 44,
              rows: columned ? ROWS : Math.max(1, Math.floor((layout.listHeight - 2 * EDGE) / ROW)),
            }),
          ),
        ),
      // At the column's foot it gets the line the list's own bottom border draws in the stack.
      this.limited &&
        div()
          .px(distance.box)
          .py(distance.ends)
          .text_size(TEXT)
          .text_color(t.dim)
          .when(columned, (e) => e.border_t(1).border_color(t.border))
          .child(pretty(`Showing the first ${thousands(LIMITS.maxFiles)} changed files`)),
    ].filter(Boolean);
    const lineWidth =
        this.split || this.wrapping()
          ? 0
          : this.longest * charWidth(size) + this.codeInset(this.numberColumns.length, size) + 20,
      across = this.split ? this.maxDiffX() > 0 : lineWidth > this.diffWidth();
    const diffSide = [
      this.open && this.fileHeader(shown, t),
      settling &&
        layout.header &&
        !this.open &&
        h_flex()
          .relative()
          .h(BAR)
          .flex_none()
          .border_b(1)
          .border_color(t.border)
          .children(
            // Its name comes after the two arrows and "3 of 27", and Viewed ends the row.
            this.waits.diff.bars("changes-file", () =>
              h_flex()
                .h(BAR)
                .pl(columned ? 14 : 106)
                .pr(distance.box)
                .items_center()
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .child(bar(t, 180, TEXT, BAR)),
                )
                .child(bar(t, viewedWidth() - 20, TEXT, BAR).flex_none()),
            ),
          ),
      this.open && this.findOpen && this.findBar(t),
      this.hidden && this.open && this.hiddenNotice(t),
      // The code font goes on each line's row, so the inline comments and the hint keep the panel's.
      !(this.hidden && this.open) &&
        div()
          .flex_1()
          .min_h(0)
          .relative()
          .overflow_hidden()
          .when(across, (el) => el.pb(BAR_ROOM))
          .child(
            div()
              .id("changes-diff-x")
              .map((el) => this.waits.diff.fade(el))
              .size_full()
              .overflow_x_scroll()
              .track_scroll(this.acrossDiff)
              .text_size(size)
              .line_height(`${rowHeight(size)}px`)
              .child(
                div()
                  .id("changes-diff-frame")
                  .relative()
                  .w_full()
                  .min_w(lineWidth)
                  .h_full()
                  .on_size_change((size, cx) => {
                    if (this.frameWidth === size.width) return;
                    const was = this.maxDiffX() > 0;
                    this.frameWidth = size.width;
                    // Even when both layouts overflow, the split thumb needs the new frame's width.
                    if (this.split && (was || this.maxDiffX() > 0)) cx.notify();
                  })
                  .on_scroll_wheel((e, cx) => {
                    this.wheelSideways(e, cx);
                    // The comment box floats over the list, so it moves with each scroll.
                    if (this.inline.box !== null) cx.notify();
                  })
                  .on_mouse_down("left", (e, cx) => this.pressRow(e, cx))
                  .on_window_mouse_move((e, cx) => this.dragRow(e, cx))
                  .on_window_mouse_up("left", (e, cx) => this.releaseRow(cx, e))
                  .child(
                    v_virtual_list(
                      "changes-diff",
                      Math.ceil((this.listCount() + short) / each),
                      this.inline.spans.sizes,
                      (i) => `${this.split ? "s" : "u"}${i}`,
                      ({ start, end }) => {
                        const from = (item) => Math.max(0, item * each - short),
                          drawn = (this.split ? this.cells : this.rows).slice(from(start), from(end)).map((it, k) => {
                            const i = from(start) + k;
                            return this.withInline(
                              this.split ? this.splitRow(it, i, t, size, marked) : this.diffRow(it, i, t, size, marked),
                              i,
                              t,
                              size,
                            );
                          });
                        if (each === 1) return drawn;
                        return Array.from({ length: end - start }, (_, k) =>
                          v_flex()
                            .w_full()
                            .children(drawn.slice(from(start + k) - from(start), from(start + k + 1) - from(start))),
                        );
                      },
                    )
                      .size_full()
                      .track_scroll(this.diffScroll),
                  )
                  .when(this.inline.box !== null, (e) => e.child(this.commentBox(t, size, selRows, canAdd))),
              ),
          )
          .child(
            div()
              .absolute()
              .inset_0()
              .bottom(across ? BAR_ROOM : 0)
              .children(scrollBar(t, "changes-diff", this.diffScroll)),
          )
          .when(!this.split && across, (el) =>
            el.children(scrollBar(t, "changes-diff-x", this.acrossDiff, { sideways: true })),
          )
          .when(this.split && across, (e) => e.child(this.sideScrollbar(t)))
          .when(!this.open && this.files.length > 0, (e) =>
            e.child(div().absolute().top(0).left(0).right(0).child(notice("Select a file to view its changes", t.dim))),
          )
          .when(columned && stateLine, (e) => e.child(div().absolute().top(0).left(0).right(0).child(stateLine)))
          .children(
            this.waits.diff.bars("changes-diff", (come) =>
              codeBars(t, {
                real: come && !this.split ? this.rows.slice(1, ROWS + 1).map((row) => row.text ?? "") : null,
                wraps: this.wrapColumns(size) || undefined,
                // As most files are, with hundreds of lines.
                left: this.codeInset(this.split ? 1 : 2, size, 3),
                numbers: this.codeInset(this.split ? 1 : 2, size, 3) - Math.ceil(charWidth(size)) - 10,
                line: rowHeight(size),
                size,
                top: rowHeight(size), // Under the line that says where the change is.
              }),
            ),
          ),
      this.truncated &&
        div()
          .px(distance.box)
          .py(distance.ends)
          .text_size(TEXT)
          .text_color(t.dim)
          .border_t(1)
          .border_color(t.border)
          .child(pretty(`Showing the first ${thousands(LIMITS.maxRows)} lines of these changes`)),
      this.note &&
        trouble(
          t,
          this.note,
          textButton("diff-again", "Try again", t, (cx) => this.pick(this.open, cx)),
        ),
    ].filter(Boolean);
    if (!columned) return panel.children(listSide).children(diffSide).children(sendBar);
    // h_flex centers its children, so each side takes the full height itself.
    return panel.child(
      h_flex()
        .flex_1()
        .min_h(0)
        .child(
          v_flex()
            .id("list-column")
            .w(this.listWidth())
            .h_full()
            .flex_none()
            .border_r(1)
            .border_color(t.border)
            .children(listSide)
            .children(sendBar),
        )
        .child(v_flex().flex_1().min_w(0).h_full().children(diffSide)),
    );
  }
}
