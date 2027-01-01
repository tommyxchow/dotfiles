// Agents in grouped or priority views; parents take their most urgent sub-agent's place.
//
// Modified by tc from Herdr's sheet-side (version in mod.json), under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). tc's changes:
// - A row is a name line and one line under it (Herdr's is one line). The name line ends with the five steps its work goes
//   through, and the one it's at has the mark of how it stands, one of the six the whole setup uses (shared/work-states.js), in
//   place of Herdr's dot, bang and words: it turns while it works, and so a row has one ring and no word beside it. With no steps known
//   that mark is alone at the same right end (rowEnd in shared/steps-view.js), so steps that turn up move no mark, and the name has the room.
//   On hover the pin comes in beside it, taking room from the end of a long name. Pointing at the marks says them in words. Resting on a row opens its card
//   (shared/agent-card.js), which has the rest: the task, its steps by name, which one it's at and since when (step-times.js), who has it, its
//   last words, how long and how full (Herdr prints the age, and has a tooltip).
// - The line under the name says what the agent reports it's doing, or last did, orange when its work went wrong;
//   "Reworking question 20" while it reworks a question; with no report, the goal it was started with (`tc.goal`); with none, where it
//   runs (a named tab, or the space when no space header is above); and failing those, what runs it, like "Claude Opus 5.6", "medium" and "Claude Code".
//   One that waits on you says nothing of what it asks, since the Inbox and its card do.
//   A paneless worker's uncommitted lines are at its right end, since it has no space row of its own, and its branch is on its card.
//   After those is the number of its pull request, or else of its ticket (shared/tickets.js), small and dim, and a press opens it.
//   One at work that gets nowhere says "Quiet 22m" there first (progress.js).
// - HQ (`tc.agent=hq`) leads the list with no pin, and by priority the sessions it started have rows of their own,
//   grouped by state like the rest (Herdr nests them under it). Its row is like any other, with what shipped today where
//   theirs have the five steps, and a line more while it holds new work back. It says whether you can
//   leave in place of its last words while that's known (shared/leave.js). By space they stay under it.
// - The state headings are quiet, with only the count of what needs you or went wrong in color (Herdr colors the
//   whole heading). Working folds like Idle, though it starts open, and its choice is kept as working.open. Every
//   group folds all its rows, whatever is in them, to its name, its count and the animals of those it counts at its right end, and its card
//   names everyone in it. How many in Nothing new left work partway is only on that card, which has those first.
// - A helper has the same row, its icon under its parent's name, one step in per level,
//   with no tree lines. One that is a plain program, like a shell, takes the name line alone.
// - Pinned agents lead the list, under a heading of their own.
// - The folded sidebar has one ring with how many are at work in place of Herdr's icon for each agent (rail.js), and this list in a card beside it.
// - Text, rows, corners and icons take the sizes our mods share (shared/look.js). Red and amber
//   words are the theme's brighter ones (ansi9, ansi11), which read better in light mode, and the
//   added-lines count takes the darker of its two greens (shared/status.js).
// - An agent with no pane whose parent has closed has a row of its own, since it's under nobody.
// - A helper that runs an ordinary program and reports nothing isn't counted as an agent.
// - Line counts, section counts and the helper fold's count draw
//   tabular digits (shared/figures.js), so a ticking number's digits hold still.
// - An agent's icon, which shows and hides its helpers, says so in a tooltip.
// - A forced-open helper fold keeps the button's box, so fold chevrons line up down the list (Herdr's
//   shift 5px on those rows).
// - A row leads with the agent's own name (its terminal name or `tc.agent` label),
//   else its own title, else a named tab, rather than the space (Herdr's priority
//   view leads with the space); two rows in one space that would read the same get
//   their tab number.
// - A sub-agent with a row of its own isn't repeated under its parent; the rest are
//   sorted needs you, went wrong, working, waiting, idle. The Nothing new heading counts helpers too, folded or not
//   (Herdr counts top-level agents); a space counts all of its own.
// - Idle draws no mark, in a slot of Herdr's width (Tommy's choice in 37d5f71), except a rocket on work that's live.
// - A session out of its turn that only waits on a background shell command, like HQ's
//   wait or a CI watch, or whose work waits on CI, a review, a merge or a push, draws a still, dashed ring,
//   and its line says what it waits on (shared/waiting.js). After five minutes it falls asleep and goes to
//   Waiting, a group of its own under Working (nods.js). So does one at its usage limit, which says when that resets, where Herdr says it's blocked.
//   Herdr spins it, since Claude Code still reports it working.
// - By priority a row holds its place (calm-order.js): those at work stand as they were started, and one moves only when it needs you or
//   has been finished for some seconds (Herdr sorts by who changed last).
// - No row moves, comes or goes while the pointer is on the list, for up to five seconds after its last move (sidebar.js).
// - The Nothing new heading has "Close finished" once a session under it is done with (finished.js).
// - An OpenCode row's title drops OpenCode's leading "OC | ", since its icon says so.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { machines, hc, run, setAgentOrder, settings, window } from "herdr";
import { unheard } from "./shared/lists.js";
import { focused, inDraw, isDrawing, onceADraw, read, shared, spaces, terminals, write } from "./shared/one-read.js";
import { NAME_WIDER, isLoud, nameRed, nameWeight, whoWords } from "./shared/names.js";
import { goalOf } from "./work.js";
import { animalAt, animalsNow, isNameFirst, namesOf, whoIs, withAnimal } from "./shared/who.js";
import { hasMark } from "./shared/program-mark.js";
import { LABEL, WAS_WORN, WHICH_ANIMAL, animalsFor, coatOf, labelOf } from "./shared/agent-animals.js";
import { beingRedone } from "./answering.js";
import { CalmOrder } from "./calm-order.js";
import { Nods } from "./nods.js";
import { Finished, closePx } from "./finished.js";
import { Progress } from "./progress.js";
import {
  HEADING_BOTTOM,
  underRows,
  rowsEnd,
  HELD,
  HOLDING,
  SHOW,
  SIDES_PX,
  headArrow,
  isHq,
  nameOf,
  nameWords,
  noArrow,
  spoken,
  loading,
  headRoom,
  GAP,
  INDENT_PX,
  iconFirst,
} from "./parts.js";
import { markFirst } from "./shared/program-mark.js";
import { foldedSays } from "./shared/folded-says.js";
import { fallbackName, ownTitle } from "./shared/titles.js";
import { figures, figuresPx, lineCounts, lineCountsPx } from "./shared/figures.js";
import { LEAVE, LEAVE_GAP, leaveControl, leaveFor, leaveWords } from "./shared/leave.js";
import { textPx } from "./shared/lines.js";
import { runsOn } from "./shared/model-name.js";
import { rolling } from "./shared/rolling.js";
import { runsLine } from "./shared/runs-line.js";
import { Finishes, bead } from "./shared/finish.js";
import {
  distance,
  TEXT,
  ICON,
  LINE_HIGH,
  ROW,
  lookOf,
  nested,
  shortCorner,
  textStyle,
  WORDS_TALL,
} from "./shared/look.js";
import { isMany, placeOf as placeSaid, projectOf, showOnly, usualIn } from "./shared/projects.js";
import { NAME_GAP } from "./shared/session-line.js";
import { capital } from "./shared/decision.js";
import { openChange } from "./shared/open-changes.js";
import { openPull } from "./shared/open-pull.js";
import { openPage } from "./shared/outward.js";
import { menuTall, openMenu } from "./shared/open-menu.js";
import { PIN, UNPIN, trade } from "./shared/row-end.js";
import { openSession } from "./shared/session-window.js";
import { Slides } from "./shared/slides.js";
import {
  panelKeys,
  NO_FILL,
  drawRow,
  foldArrow,
  isStill,
  lights,
  lightsWords,
  picked,
  windowTall,
} from "./shared/motion.js";
import {
  agentsNow,
  cutOff,
  isLimited,
  saidBy,
  shownStatus,
  waitingOn,
  waitingOnly,
  waitsFor,
} from "./shared/waiting.js";
import { failureFoot } from "./shared/failure-view.js";
import { COLUMN, agentCard, goalOf as leadOf, saysMore } from "./shared/agent-card.js";
import { called } from "./shared/session-name.js";
import { appIcon } from "./shared/app-icon.js";
import { agentIcon, rowAnimal, rowFirst, workOver } from "./shared/plays.js";
import { asleep } from "./shared/figure.js";
import {
  CARD_SIDE,
  CLEAR as CARD_CLEAR,
  CardParts,
  HoverCards,
  STEP,
  WIDTH as CARD_MOST,
} from "./shared/hover-card.js";
import { ROW_PX, STEPS_H, endPx, isShipped, markFrom, rowEnd, rowRing, whereIn } from "./shared/steps-view.js";
import { asksFor, partOf } from "./shared/stalls.js";
import { staysShut } from "./shared/stays-shut.js";
import { tipOn } from "./shared/tip.js";
import { tell, told, toldKept } from "./shared/tell.js";
import {
  COUNTS_ITS_OWN,
  GROUPS,
  YOURS,
  groupOf,
  headed,
  headColor,
  highest,
  rowMark,
  stateColor,
  stateMark,
  stateName,
  timeSaid,
  stepState,
  urgency,
  yoursOf,
} from "./shared/work-states.js";
import { holdsOf, isPending, spelled, wordsOf } from "./pipeline.js";
import { standsSince } from "./status-times.js";
import { addNote } from "./shared/add-note.js";
import { SHIPPED_WIDTH, WhatShipped, shippedCard } from "./shipped-card.js";
import { HillsStrip, placeOf } from "./hills-strip.js";
import { dayIn } from "./hills-day.js";
import { FACT_GAP, spaced } from "./shared/spaced.js";

// A status's color as text: the darker amber, which reads at this size, and none for what needs you, which has a dot: on
// its row, or in the group's heading while that's folded.
const statusText = (t, status) =>
  ({ blocked: t.foreground, wrong: stateColor(t, "wrong"), working: t.working_words, done: headColor(t, "done") })[
    status
  ] ?? t[status];
// With one space there's nothing to group by, so the sort button hides and the list is by priority, whichever was picked.
export const canGroup = () => spaces().length > 1;
export const groupedBySpace = () => canGroup() && shared("agents.sort") === "grouped";

// Null for this computer.
const machineOf = (address) => (address.includes("/") ? address.split("/")[0] : null);

// Every agent with a row of its own: Herdr's, then those with no pane that would otherwise be
// under nobody, since no agent above them has a row: the parent closed, or quit to a shell. One's `done` is idle, as a helper's is, since with no
// pane nothing marks it as seen; a click peeks at it.
export function listedAgents(all = terminals()) {
  // One that only just started has no state yet, which counts as idle.
  const list = agentsNow(all).map((a) => (known(a.status) === a.status ? a : { ...a, status: "idle" })),
    listed = new Set(list.map((a) => a.address));
  // A machine has no panes here until its layout is read, so all its workers would look left behind.
  const loading = new Set(
    machines()
      .filter((m) => m.layout === "loading")
      .map((m) => m.name),
  );
  const live = new Map(all.filter((k) => k.state === "live").map((k) => [k.address, k])),
    shown = focused()?.agent;
  // An agent with a parent has a row itself or sits under one, so the look up stops there.
  // What HQ started is work of its own, so it sorts by its state like any other agent, rather than under HQ.
  // By space it stays there, having no space to sort by.
  const out = (k) => !groupedBySpace() && isHq(live.get(k.parent));
  const under = (k) => {
    for (let up = live.get(k.parent); up; up = live.get(up.parent))
      if (listed.has(up.address) || (up.program?.agent && up.parent)) return true;
    return false;
  };
  return [
    ...list,
    ...[...live.values()]
      .filter(
        (k) =>
          k.program?.agent &&
          k.parent &&
          !listed.has(k.address) &&
          !loading.has(machineOf(k.address)) &&
          (out(k) || !under(k)),
      )
      .map((k) => ({
        address: k.address,
        status: kidStatus(k) ?? "idle",
        pane: null,
        tab: null,
        space: null,
        space_name: null,
        tab_name: null,
        title: k.title,
        program: k.program,
        seq: 0,
        pinned: Boolean(k.labels?.["herdr.pinned"]),
        focused: k.address === shown,
      })),
  ];
}

// A program can say any word for its state, and one we don't know counts as idle, as none does.
const known = (status) => (stateName(status) ? status : "idle");
// A helper's status as its row draws it.
export const kidStatus = (k) => {
  const s = shownStatus(k);
  return s === "error" ? "blocked" : s === "done" ? "idle" : s && known(s);
};

// Each listed agent's helper rows, nested: { terminal, status, depth } per helper, where
// depth is how many helpers sit above it. A sub-agent with a pane has its own row, so
// it isn't repeated under its parent.
export function helperTrees(list, all, shownAs = (_k, status) => status, order = null) {
  // Each one's once, since the sort asks again at every comparison, and each answer goes through all that's known of it.
  const states = new Map(),
    statusOf = (k) => {
      // One that hasn't said how it is yet is idle, as it is among the listed agents.
      if (!states.has(k)) states.set(k, shownAs(k, kidStatus(k) ?? (isPlain(k) ? null : "idle")));
      return states.get(k);
    };
  const families = familiesOf(list, all);
  // Needs you first, then working, waiting and idle, so a helper that needs you is on top. In the list they hold still as its rows do (`order`).
  const by = order ?? ((x, y) => urgency(statusOf(y)) - urgency(statusOf(x)));
  return new Map(list.map((a) => [a.address, treeUnder(a.address, families, statusOf, by)]));
}
// The helpers right under each terminal, by its address. One with a row of its own is nobody's.
function familiesOf(list, all) {
  const listed = new Set(list.map((a) => a.address)),
    families = new Map();
  for (const k of all) {
    const { parent } = k;
    if (!parent || k.state !== "live" || listed.has(k.address)) continue;
    if (!families.has(parent)) families.set(parent, []);
    families.get(parent).push(k);
  }
  return families;
}
// The addresses of those listed and of every helper under them.
function everyAddress(list, all) {
  const families = familiesOf(list, all),
    found = new Set(list.map((a) => a.address));
  // A set goes on through what's added to it meanwhile.
  for (const address of found) for (const kid of families.get(address) ?? []) found.add(kid.address);
  return found;
}
// On its own, since a function made in each draw that calls itself keeps all it reads in memory until the engine clears.
const treeUnder = (parent, families, statusOf, by, depth = 0) =>
  [...(families.get(parent) ?? [])]
    .sort(by)
    .flatMap((k) => [
      { terminal: k, status: statusOf(k), depth },
      ...treeUnder(k.address, families, statusOf, by, depth + 1),
    ]);

const STATUS_LINE_PX = 18;
// The name starts this far in, after the icon and its gap, and the status lines up with it.
// Under this much room the name needs the line, so its state's mark stands alone and the steps wait for the card.
const STEPS_FROM_PX = 190;
// On a narrow sidebar what went wrong is said whole before anything is drawn beside it.
const BESIDE_PX = 230;
// The number of its pull request or ticket there: a step under the words, and as wide as ten letters and digits at most.
const NUMBER_TEXT = TEXT - 1,
  NUMBER_MOST_PX = 80;
// From this much how many shipped is there at all, beside "Stay a minute."
const SHIPPED_FROM_PX = 184;
// Its id, and how far its press area reaches past its words: as near the row's edge as its bottom, short of HQ's own mark over it.
const SHIPPED = "hq-shipped",
  PRESS_X = 4,
  PRESS_Y = 4;
// The pin at the end of a name: its icon and 2px around it.
const PIN_PX = ICON + 4;
// The arrow that folds an agent's helpers, with how many there are.
const FOLD_PX = 40;
// Leave this much after a helper fold so a single mark can appear without moving the arrow.
const FOLD_CLEAR = STEPS_H + GAP;
// The least a name gets, seven letters or so, before its machine's goes. Its project never takes any of it: what the work is comes first.
const NAME_LEAST_PX = 56;
// Each agent's detail: its own name (`ownName`), else its own title, else the tab
// someone named (one carrying only the program's name counts as unnamed), and an
// automatic tab number only where two rows in one space would otherwise read the
// same. Reads spaces() once.
function labelsFor(list, ownName) {
  const sps = spaces();
  const tabs = new Map();
  for (const s of sps) s.tabs.forEach((tab, i) => tabs.set(tab.id, { tab, at: i }));
  const namedTab = (a) => {
    const tab = tabs.get(a.tab)?.tab;
    return tab?.named && tab.name !== a.program?.name ? tab.name : null;
  };
  // An unnamed tab's name is its position label, like "2"; a tab someone named
  // after the program gets its position instead, so two of them still differ.
  const tabNumber = (a) => {
    const entry = tabs.get(a.tab);
    if (!entry) return null;
    return entry.tab.named ? String(entry.at + 1) : entry.tab.name;
  };
  const labels = new Map();
  const seen = new Map();
  for (const a of list) {
    const tab = namedTab(a);
    const detail = ownName(a) || ownTitle(a.title, a.program, a.address) || tab;
    const key = JSON.stringify([a.space_name, detail]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    labels.set(a.address, { agent: a, detail, tab, key });
  }
  for (const entry of labels.values()) {
    if (entry.detail === null && seen.get(entry.key) > 1) {
      const number = tabNumber(entry.agent);
      if (number) entry.detail = entry.agent.program?.agent ? `${fallbackName(entry.agent.program)} ${number}` : number;
    }
    entry.name = entry.detail || fallbackName(entry.agent.program) || entry.agent.tab_name;
  }
  return labels;
}

// How many of a folded Nothing new have work left, on its card, and how many under Working wait there still awake.
// `CLEAR` is what keeps the words before a button off it, or the two read as one phrase.
const UNFINISHED = "unfinished",
  WAITING = "waiting",
  CLEAR = 8,
  leftOver = (t, n, words) =>
    h_flex().flex_none().gap(distance.near).text_color(t.dim).child(figures(n, TEXT)).child(words);
const endOf = (group) => `end ${group}`; // What the room under a group's rows is called among them.
const SCROLLS = 150; // How long after a turn of the wheel the list may still be on its way.
const CARD_LEAST = 200, // How narrow the card gets, so it's about as wide from one group to the next.
  CARD_TOP = 60, // What a card has over and under its rows, its heading too.
  CARD_APART = 20, // Between the longest name and the marks, near enough that the eye goes straight across.
  ROWS_CLOSE = 2; // How near the rows get where the window is short.

// What a session starts, before it has done anything.
const isNew = (k) => Boolean(k?.parent) && !k.status && !k.turn;
const LABEL_AGAIN_MS = 5 * 60_000; // How long till a label that didn't take is tried again.
const activity = (k) => (typeof k?.report === "string" ? k.report : (saidBy(k) ?? waitsFor(k))) || null;

// "Claude Opus 5.6", "medium" and "Claude Code", as its card says it too (runsLine). Its picture is its animal, so the program is only here, in words.
const runsOf = (k) => runsOn({ ...k?.labels, program: k?.program?.name });

// The states of its work whose CI run is worth looking into: one still going, and one that didn't pass.
const RUNS = new Set(["running", "checking", "failed", "stopped"]);

const open = (a) => (a.pane ? run("pane.focus", { pane: a.pane }) : openSession(a.address));

const helperName = (k) =>
  k.name || k.template || (k.program?.agent && nameOf(k)) || fallbackName(k.program) || k.address;

// Its state's mark (shared/work-states.js), in a slot as wide for all of them. Idle draws nothing in it, so the
// name doesn't move when it changes.
const MARK_PX = 14,
  LINE_PX = 20,
  ROW_X = 8,
  ROW_Y = 7,
  ROW_UNDER = 8,
  LINES_APART = 1,
  TWO_LINES = ROW_Y + LINE_PX + LINES_APART + STATUS_LINE_PX + ROW_UNDER; // One that says something, before Herdr has said how tall it is.
// How far down the list those that need you end, up to SEES of them, or null with none and with the group folded. The hills under the list give way
// to them (`gives` in sections.js), first with less sky and then altogether. Each row is as tall as `tallOf` says.
const SEES = 3;
export function waitingTall(groups, { isOpen, tallOf, endOf }) {
  let tall = 0;
  for (const group of groups) {
    const leads = group.id === "leads",
      waits = group.state === "blocked",
      open = leads || isOpen(group),
      rows = group.members.map(({ agent }) => tallOf(agent));
    if (!leads) tall += ROW + HEADING_BOTTOM;
    if (waits) return open ? rows.slice(0, SEES).reduce((sum, high) => sum + high, tall) : null;
    if (open) tall += rows.reduce((sum, high) => sum + high, endOf(group));
  }
  return null;
}
// The same for a session in the cloud (sections.js), which is an agent too.
export const AGENT_ROW = {
  x: ROW_X,
  top: ROW_Y,
  under: ROW_UNDER,
  apart: LINES_APART,
  line: LINE_PX,
  status: STATUS_LINE_PX,
};
// What the steps at the end of a name's line have, or no more than one mark's room where the list is too narrow for five. It goes by the list and not by
// the row, so each step is in line down all of them, and what else is in a row (a fold, a machine's name) takes from its name.
export const stepsPx = (width) => (width - 32 - INDENT_PX >= STEPS_FROM_PX ? ROW_PX : STEPS_H);
// Idle has no mark of its own. Keep the space for a working ring even when the list draws it over the row.
function endWidth({ state, steps }, room) {
  const width = endPx(steps, room);
  return state === "idle" && width === STEPS_H ? 0 : width;
}
function mark(t, status) {
  return h_flex()
    .w(MARK_PX)
    .h(18)
    .flex_none()
    .items_center()
    .justify_center()
    .children([stateMark(t, status)].filter(Boolean));
}

// Agent address -> helpers folded (true) or shown (false), as the person last chose. Read fresh
// each time: several copies of this mod share the store, and none may write over another's click.
function helperChoices() {
  try {
    const value = JSON.parse(localStorage.getItem("helpers.folded") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}
// The other groups folded, as Idle and Working are kept: each one's id, with who in it needed you or went wrong by then (stays-shut.js), or null
// until that's known. One kept before 2026-12-25 is its id alone.
const foldedGroups = () => {
  /** @type {Map<string, string[] | null>} */
  const folded = new Map();
  try {
    const kept = JSON.parse(localStorage.getItem("groups.folded") ?? "[]");
    for (const one of Array.isArray(kept) ? kept : [])
      Array.isArray(one) ? folded.set(one[0], one[1]) : folded.set(one, null);
  } catch {}
  return folded;
};
// The two not to miss, which open their group again.
const MATTERS = new Set(["blocked", "wrong"]);
const saveHelperChoices = (choices) => localStorage.setItem("helpers.folded", JSON.stringify(choices));

// They show until the person folds them, and a helper that needs you always shows.
function helpersFolded(address, kids, choices) {
  const forced = kids.some((k) => k.status === "blocked");
  return { forced, folded: Boolean(choices[address]) && !forced };
}

// A helper that runs an ordinary program, like a shell, and reports nothing: not an agent.
const isPlain = (k) => Boolean(k.program) && !k.program.agent && !k.status;

// The Agents heading's count: every agent, helpers included whether or not they're folded,
// the same in both views. A folded parent's fold chip still counts its helpers, and a status
// section counts them, so the heading never reads fewer than a section under it.
export function agentCount(list, all) {
  let count = list.length;
  for (const kids of helperTrees(list, all).values()) count += kids.filter(({ terminal: k }) => !isPlain(k)).length;
  return count;
}

const byAddress = (all) => new Map(all.map((k) => [k.address, k]));
// A saved chat question can outlive its session. A new one at that address hasn't had a turn to ask it in.
const askedNow = (byAddr) =>
  Object.fromEntries(
    Object.entries(toldKept(YOURS) ?? {}).filter(([address, ask]) => !ask.turn || byAddr.get(address)?.turn !== 0),
  );

// The addresses of the agents that need you, helpers included: one for each Needs you mark. A helper
// that needs you is never folded away, so each of these shows its mark. One that waits on you with no question or doc of
// its own, like one that ended its turn by asking in its chat (`alone` in YOURS), is one of them, since nothing else in the Inbox would say so.
export const needingYou = (list, all) =>
  statusesOf(list, all)
    .filter(({ status, yours }) => status === "blocked" || yours?.alone)
    .map(({ address }) => address);
// With those that something open is asked for (YOURS), as the list marks them. The Inbox counts the question itself, so it goes by the
// ones above, and never counts one twice.
export const needsYouCount = (list, all) =>
  statusesOf(list, all).filter(({ status, yours }) => status === "blocked" || yours).length;
// The spaces of those, a helper's being the one of the agent it's under.
export const spacesNeeding = (list, all) =>
  new Set(
    statusesOf(list, all)
      .filter(({ status, yours }) => status === "blocked" || yours)
      .map(({ space }) => space),
  );
// Every listed agent and helper with its status as its row draws it, so one that only has a command running is at rest, and
// what it has for you there.
function statusesOf(list, all) {
  const byAddr = byAddress(all),
    asked = askedNow(byAddr),
    spaceOf = new Map(list.map(({ address, space }) => [address, space]));
  return [
    ...list.map(({ address, status, space }) => ({
      address,
      space,
      status: status === "working" && waitingOnly(byAddr.get(address)) ? "waiting" : status,
    })),
    ...[...helperTrees(list, all)].flatMap(([under, kids]) =>
      kids.map((k) => ({ address: k.terminal.address, space: spaceOf.get(under), status: k.status })),
    ),
  ].map((one) => ({ ...one, yours: yoursOf(asked, one.address, one.status) }));
}

// When the statuses were last looked at, for the next copy of the sidebar, and how long a gap leaves the start of one unknown.
const LOOKED = "agents.looked",
  NODS = "tc.side.nods",
  PLACES = "agents.places", // Where each stands in the list (calm-order.js), for that copy too.
  UNSEEN_MS = 60_000,
  STOOD_LEAST = 10_000; // Any shorter, and it was let through by itself or you were right there.
export class AgentList {
  constructor(cx, persist) {
    this.persist = persist;
    this.progress = new Progress();
    this.workingOpen = localStorage.getItem("working.open") !== "false";
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    // With nothing but idle ones Idle starts open, since closed it would be all there is, like for one plain session between turns.
    this.onlyIdleOpen = true;
    this.folded = foldedGroups();
    this.pendingPins = new Map();
    this.writingPins = new Set();
    this.labelled = new Map(); // When each was last given its character's label.
    try {
      this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}");
    } catch {
      this.changed = {};
    }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    let places = [];
    try {
      places = JSON.parse(localStorage.getItem(PLACES) ?? "[]");
    } catch {}
    this.order = new CalmOrder(Array.isArray(places) ? places : []);
    // Who only waits, and since when. The next copy of the panel goes on with it, or each update would put all who wait to sleep.
    if (persist && !told(NODS)) tell(NODS, new Map(), { quiet: true });
    this.nods = new Nods(persist ? told(NODS) : undefined);
    this.wakesAt = null; // When the list is drawn next for a row that moves or falls asleep then.
    this.lined = new Set(); // Rows that have said something under their name.
    this.cards = new HoverCards();
    this.cards.covered = () => Boolean(this.leaveOpen);
    this.finished = new Finished();
    this.strip = new HillsStrip((pets) => {
      const latest = byAddress(terminals());
      return pets.map(({ address }) => {
        const k = latest.get(address);
        return { address, line: k && this.says(k, "working") };
      });
    });
    this.day = null; // What today's count is beside the days' before, as { key, is } (countDay).
    this.shipped = new WhatShipped(); // What the card on today's count says.
    this.views = null; // each row's own (shared/row-views.js), set by the view
    this.finishes = new Finishes(); // which just finished
    this.slides = new Slides(); // which are on their way to another group
    this.pointed = false; // whether the pointer is on them, also once it has rested there so long that the list goes on
    this.scrolled = -Infinity; // when the sidebar last scrolled
    this.redraw = (cx) => asksFor("what a row changed in the list", cx); // for what a row changes in the list, set by the view
    this.onList = (press) => press(cx);
    this.still = null; // what holds the list still under the pointer (sidebar.js), set by the view
    this.seen = undefined; // When each was last looked at, by its address, from the first look on (`track`).
    this.work = null; // whose work is whose (work.js), set by the view before each draw
    this.elsewhere = null; // the sessions in the cloud (cloud.js), each an animal too, set by the view
    this.git = {}; // folder -> { branch, added, removed }, the pipeline's (pipeline.js), set by the view before each draw
    this.width = Infinity; // the sidebar's, set by the view before each draw
    this.times = new WeakMap(); // Only rows showing a quiet time or resting long enough to fall asleep.
    this.helpersShown = new Map();
    this.within = null; // the card it's drawn in (rail.js), with a `hide` for a click that goes to an agent
  }

  // The same look that measures progress moves its minutes on. A helper is drawn in the list itself.
  refreshTimes(cx, now = Date.now()) {
    if (!window()?.visible || !this.views) return;
    for (const [address, quiet] of this.helpersShown)
      if (quiet !== this.progress.says(address, now)) return asksFor("a helper's quiet time", cx);
    const minute = Math.floor(now / 60_000);
    const card = this.cards.on && this.cards.live(this.cards.on) && this.minute !== minute;
    this.minute = minute;
    const showing = card && this.cards.homeOf(this.cards.on);
    for (const [id, own] of this.views.views) {
      if (!id.startsWith("agent-") || !own.drawn || own.old || own.gone || own === showing) continue;
      const was = this.times.get(own);
      if (was?.looks) {
        if (asleep(was.looks, now) !== asleep(was.looks, was.at)) drawRow(cx, own);
      } else if ((was?.quiet ?? "") !== this.progress.says(id.slice("agent-".length), now)) drawRow(cx, own);
    }
    if (card) this.cards.tell(cx);
  }

  togglePin(agent, cx) {
    this.still?.free(cx);
    const request = this.pendingPins.get(agent.address);
    this.writePin(agent.address, !(request?.visible ? request.pinned : agent.pinned), cx);
  }

  writePin(address, pinned, cx) {
    const request = { pinned, accepted: false, visible: true };
    this.pendingPins.set(address, request);
    this.hovered = null;
    this.redraw(cx);
    // The feedback can expire while an older request still holds up this one.
    cx.timer.after(4000, (cx) => {
      if (this.pendingPins.get(address) !== request) return;
      request.visible = false;
      if (request.accepted) this.pendingPins.delete(address);
      this.redraw(cx);
    });

    // Use the same core label as terminal.pin, with a result we can check.
    // Serialize clicks on one row so a slow pin cannot overwrite a newer unpin.
    if (this.writingPins.has(address)) return;
    this.writingPins.add(address);
    cx.spawn(async (cx) => {
      try {
        for (let next = this.pendingPins.get(address); next; next = this.pendingPins.get(address)) {
          let accepted = false;
          try {
            const result = await hc(["label", address, `herdr.pinned=${next.pinned ? "1" : ""}`]);
            accepted = result.code === 0;
          } catch {}
          if (this.pendingPins.get(address) !== next) continue;
          if (accepted && next.visible) next.accepted = true;
          else this.pendingPins.delete(address);
          this.redraw(cx);
          break;
        }
      } finally {
        this.writingPins.delete(address);
      }
    });
  }

  // Every few seconds, also while the window is hidden and nothing is drawn, so a status is known from when it began.
  watch(cx, now = Date.now()) {
    if (loading()) return;
    inDraw(() => {
      this.trackAll(this.current(terminals()), now);
      this.nameAll(cx, now);
    });
  }
  // When it began to stand as it does, or null where nobody was looking then.
  began(address) {
    const its = this.changed[address];
    return its && !its.late ? its.at : null;
  }
  // `list` has how each stands, as `standsSince` takes it.
  track(list, now) {
    let dirty = false;
    const looked = this.lookedAt ?? (Number(localStorage.getItem(LOOKED)) || 0);
    this.lookedAt = now;
    if (this.persist && !(now - (this.keptAt ?? 0) < UNSEEN_MS / 2)) {
      this.keptAt = now;
      localStorage.setItem(LOOKED, String(now));
    }
    const isFirst = !this.seen;
    this.seen ??= new Map();
    for (const one of list) {
      const { address } = one,
        was = this.changed[address],
        // One can have been away on its own, like with a computer that disconnected, which every one there has been when it's new here.
        away = was ? !isFirst : address.includes("/"),
        last = this.seen.get(address) ?? (away ? 0 : looked),
        next = standsSince(was, one, now, now - last > UNSEEN_MS);
      this.seen.set(address, now);
      if (!next) continue;
      // One that wasn't there at the last look can be another session by now, whose wait it never was.
      const isSame = last === looked && now - last <= UNSEEN_MS && !(one.born > was?.at);
      if (this.persist && isSame) this.noteStood(address, was, next, now);
      this.changed[address] = next;
      dirty = true;
    }
    if (!dirty) return;
    const addresses = new Set(list.map((a) => a.address));
    for (const [address, entry] of Object.entries(this.changed)) {
      if (!addresses.has(address) && now - entry.at > 30 * 86400000) {
        delete this.changed[address];
      }
    }
    // A fold outlives its agent only as long as the agent's age record does.
    if (this.persist) {
      const choices = helperChoices();
      const stale = Object.keys(choices).filter((a) => !addresses.has(a) && !(a in this.changed));
      if (stale.length) {
        for (const a of stale) delete choices[a];
        saveHelperChoices(choices);
      }
    }
    if (this.persist) localStorage.setItem("agents.changed", JSON.stringify(this.changed));
  }

  // How long one stood waiting for you, for Analytics (day-notes.js), once it no longer does. With either end unknown it's left out.
  noteStood(address, was, next, now) {
    if (was?.s !== "blocked" || was.late || next.late || next.at - was.at < STOOD_LEAST) return;
    const k = this.byAddr?.get(address);
    addNote(
      "stood",
      { id: `${address}-${was.at}`, address, name: k ? nameOf(k) : address, from: was.at, to: next.at },
      now,
    );
  }

  isHq(a) {
    return isHq(this.byAddr.get(a.address));
  }

  // One that stopped with its work in trouble, like a failed CI run, isn't finished, and one whose CI or review is
  // still going, or that's approved and not merged, or whose commits only wait to be pushed, waits.
  // How long it has waited is kept as it's looked at, for when it falls asleep (nods.js).
  // One at rest that something open is asked for needs you, whatever its commits are.
  shownAs(k, status) {
    const is = this.standsAs(k, status);
    if (!k) return is;
    // Its own turn ended when Herdr says. One that Herdr has at work waits from when we first saw that, so what waited before anyone looked has waited long,
    // and one at its limit has no turn it could soon go on with.
    const from = isLimited(k) ? 0 : k.status === "working" ? (this.seen ? null : 0) : (k.status_ms ?? 0);
    this.nods.look(k.address, is === "waiting", from);
    return is;
  }
  // Which group it belongs in: one that waits stays among those at work until it sleeps.
  groupFor(address, status) {
    return groupOf(status === "waiting" && !this.nods.sleeps(address) ? "working" : status);
  }
  standsAs(k, status) {
    if (yoursOf(this.yours, k?.address, status)) return "blocked";
    if (isLimited(k)) return status; // It stopped partway, so where its work stood is no news.
    if (!this.work || !["done", "idle", "waiting"].includes(status)) return status;
    const { row, steps, wrong, seenTo, ready } = this.work.of(k);
    // Work that's live is at rest, also with a command of its own still running, like a server it left on.
    if (status === "waiting" && !wrong && steps && isShipped(steps)) return "idle";
    return wrong ? "wrong" : ready || seenTo || isPending(row?.state) ? "waiting" : status;
  }
  // What it stopped for, where that isn't a prompt of its own: { says, path, question }, or null.
  waitsOnYou(k, status) {
    return status === "blocked" && k && kidStatus(k) !== "blocked" ? (this.yours?.[k.address] ?? null) : null;
  }
  // Its mark: work that's live keeps its check once the session rests.
  // One that just ended has it too until you've opened it, for the bead to leave.
  marked(k, status) {
    if (status !== "idle") return status;
    const steps = this.work?.of(k).steps;
    return steps && isShipped(steps) ? "shipped" : k && this.finishes.checks(k.address) ? "done" : status;
  }
  // How it stands for its bead and its check. One with no tab, like what HQ runs, is listed as idle once it's done, since Herdr never
  // hears that you've seen it. So it's done until you open it.
  ended(a) {
    return !a.tab &&
      focused()?.terminal !== a.address &&
      a.status === "idle" &&
      shownStatus(this.byAddr.get(a.address)) === "done" &&
      !cutOff(this.byAddr.get(a.address))
      ? "done"
      : a.status;
  }

  // Work it stopped partway through, in words, like "3 commits to push", or null: anything short of live.
  unfinished(k) {
    const row = this.work?.of(k).row;
    if (!row || row.main) return null; // On main it's live, since one that failed there isn't at rest.
    if ([row, ...row.also].some((one) => one.state === "lines")) return "Not committed"; // Before its commits, since they can't go yet.
    const says = row.state === "passed" ? "not merged" : spelled(row);
    return says[0].toUpperCase() + says.slice(1);
  }

  // What it says it's doing, after the question you sent back to it, while it's on that.
  says(k, status) {
    const yours = this.waitsOnYou(k, status);
    if (yours) return yours.says;
    // At rest, where its work stands is newer than what it said last.
    if (this.work && (status === "wrong" || (status === "waiting" && !waitingOnly(k) && !isLimited(k)))) {
      const { row, ready, waitingFor } = this.work.of(k);
      // HQ can be holding it, and only then is there more to say than that it's ready.
      if (ready) return shared(HELD)?.[nameOf(k)] || "Ready to push";
      if (waitingFor) return waitingFor;
      if (row) return row.state === "running" ? "Waiting for CI" : wordsOf(row);
    }
    const says = spoken((status === "waiting" && waitingOn(k)) || activity(k)),
      ids =
        status !== "blocked" && (this.redone?.get(k?.address) ?? this.redone?.get(k?.name || k?.labels?.["tc.agent"]));
    return ids
      ? [
          `Reworking ${ids.length ? `${ids.length > 1 ? "questions" : "question"} ${ids.join(", ")}` : "your question"}`,
          says,
        ]
          .filter(Boolean)
          .join(": ")
      : says;
  }

  // The same in a list. What one that needs you asks is in the Inbox and on its card, so its row has the red mark and its step alone.
  // Nor does it say the number that ends its line again: "#41 changes requested" is "Changes requested" there.
  rowSays(k, status) {
    if (status === "blocked") return null;
    const says = this.says(k, status),
      number = this.work?.numberOf?.(k)?.says,
      row = number && this.work.of(k).row; // What it said itself stays as it is.
    return row && says === wordsOf(row) && says.startsWith(`${number} `)
      ? capital(says.slice(number.length + 1))
      : says;
  }

  // How it stands, at the end of its name's line: its five steps, with its state as the mark of the one it's at, or that mark alone (rowEnd).
  // `row` is the id of the row's highlight, and `over` whether the pointer is on it.
  stands(t, k, status, end, { ring = true, row = `agent-${k?.address}`, over = this.hovered === k?.address } = {}) {
    const id = k?.address ?? "none",
      tip = `stands-${id}`;
    // Made only under the pointer and until it has faded, since a long list has one in each row.
    const says = k && (over || t.motion.tips?.lives(tip, row)) ? this.standing(k, status) : null;
    return rowEnd(t, id, end, { room: this.stepsPx(), ring }).map(tipOn(t, tip, says));
  }
  // That mark in words: how it stands and since when, "Waiting for its tests since 7:40am", and under it the step that's at and since when.
  // Null for one at rest with no steps, which has no mark.
  standing(k, status) {
    const { state, steps } = this.endOf(k, status);
    if (!steps && state === "idle") return null;
    const name = stateName(state) ?? "",
      when = timeSaid(state, { since: this.began(k?.address), shippedAt: this.work?.shippedAt?.(k) ?? null }),
      step = whereIn(steps, state)?.name,
      at = steps && ((state !== "shipped" && this.work.timeOn?.(k, steps)) || (step !== name && step)),
      why = state === "waiting" ? waitsFor(k) || this.says(k, status) : null;
    const said = (title, ...under) => ({ title, under: under.filter(Boolean) });
    if (!why) return said(when || name, at);
    // A command began as its turn ended. What else it waits for can be newer than its wait, so then each says its own.
    return waitingOnly(k)
      ? said([why, when?.slice(name.length).trim()].filter(Boolean).join(" "), at)
      : said(why[0].toUpperCase() + why.slice(1), when, at);
  }
  endOf(k, status) {
    const { steps = null, wrong } = this.work?.of(k) ?? {};
    const state = this.marked(k, status);
    return { state, steps, now: stepState(state === "done" ? state : status, wrong) }; // Herdr lists one with no tab as idle once it's done.
  }
  // "Quiet 22m" for one at work that gets nowhere (progress.js).
  quiet(k, state) {
    return k && state === "working" ? this.progress.says(k.address) : "";
  }
  // The ring that turns in a row that's a view of its own, where `stands` leaves its place empty, or null for one with none.
  ringOver(t, a, held = false) {
    const end = this.endOf(this.byAddr.get(a.address), a.status),
      ring = rowRing(t, a.address, end, { room: this.stepsPx(), held });
    return (
      ring &&
      div()
        .absolute()
        .top(ROW_Y + (LINE_PX - STEPS_H) / 2)
        .right(ROW_X)
        .w(endPx(end.steps, this.stepsPx()))
        .h(STEPS_H)
        .child(ring)
    );
  }
  // What its animal goes on with while it works, over the drawing of it in the same row, or null.
  animalOver(a, held = false, t = null) {
    return workOver(withAnimal(a.program, a.address), this.looksOf(this.byAddr.get(a.address), a.status), a.address, {
      left: ROW_X,
      top: ROW_Y + (LINE_PX - ICON) / 2,
      held,
      t,
    });
  }
  // The bead over the same mark, as it finishes in front of you (finish.js).
  finishOver(t, a) {
    const phase = this.finishes.at(a.address);
    if (!phase) return [];
    const { steps, now } = this.endOf(this.byAddr.get(a.address), a.status);
    return [
      div()
        .id(`finish-${a.address}`)
        .absolute()
        .top(ROW_Y + (LINE_PX - MARK_PX) / 2)
        .right(ROW_X + markFrom(steps, now, this.stepsPx()) - MARK_PX / 2)
        .size(MARK_PX)
        .child(bead(t, a.address, phase, MARK_PX / 2, MARK_PX / 2)),
    ];
  }
  // The room a row's words have.
  roomIn(a) {
    const indent = hasMark(withAnimal(a.program, a.address)) ? INDENT_PX : 0;
    // The row's padding and the list's 8 on each side.
    return { machine: machineOf(a.address), indent, room: this.width - 32 - indent };
  }
  stepsPx() {
    return stepsPx(this.width);
  }

  // What has room on a name's line beside the name: the machine first, which the row's card doesn't say, then the project,
  // which it does, where none of its task's words go for it. Which animal it is only the card says, since you seldom need that.
  besideName(title, { room, machine, project, folds, lead, state, steps = null }) {
    const width = endWidth({ state, steps }, this.stepsPx()),
      marks = width ? width + GAP : folds ? FOLD_CLEAR : 0,
      taken = marks + (lead ? 0 : GAP + PIN_PX) + (folds ? FOLD_PX + 2 * GAP : 0),
      px = Math.ceil(textPx(title, TEXT)),
      free = room - taken - Math.min(NAME_LEAST_PX, px),
      machinePx = machine ? Math.min(Math.ceil(textPx(machine, TEXT)), Math.round(this.width / 5)) + GAP : 0,
      // Keep the machine on the same line when the steps arrive beside a longer name.
      far = Boolean(machine) && machinePx + this.stepsPx() + GAP - marks <= free;
    const left = free - (far ? machinePx : 0) - Math.max(0, px - NAME_LEAST_PX),
      near = Boolean(project) && NAME_GAP + textPx(project, TEXT) <= left;
    return { far, beside: near ? project : "" };
  }

  // The line under the name: what the agent says it's doing, or last said, or what went wrong; failing that
  // what it's for, then where it runs, and failing all, its model and effort, but for one that needs you.
  // Null with nothing to say, so the row is its name line alone. `room`: how wide it is, and `end`, as { el, px }, what HQ's has at its end,
  // where another's has its uncommitted lines.
  // `machine` is the one it's on, where the name's line has no room for it.
  // `task` is what it's called, where its character has the line over this (shared/who.js).
  // `leave` is whether you can go (shared/leave.js), which HQ's row says in place of its last words, as those are on its card too.
  status(t, k, status, { room, machine = null, where = null, task = null, end = null, leave = null, quiet = "" }) {
    const g = (k?.parent && this.git[k.cwd]) || {},
      id = k?.address ?? "none";
    if (g.added || g.removed)
      end ??= {
        px: lineCountsPx(g, TEXT),
        el: h_flex()
          .id(`lines-${id}`)
          .flex_none()
          .map(lightsWords(t, `lines-${id}`, { x: 2, inside: true })) // As on a space's row, so it stays clear of what's beside it.
          .on_click((_e, cx) => {
            cx.stop_propagation(); // The rest of the row goes to the session.
            this.cards.goes(cx);
            openChange({ id: `lines-${id}`, folder: k.cwd, target: k.address, compare: "uncommitted" });
            asksFor("the changes of an agent, opened", cx);
          })
          .child(lineCounts(t, g, TEXT)),
      };
    const number = this.numberOf(t, k),
      endPx = (end ? end.px + GAP : 0) + (number ? number.px + GAP : 0);
    where = spaced(machine, where);
    const can = leave && leaveWords(leave, room - endPx, TEXT),
      left = status === "idle" ? this.unfinished(k) : null, // Why it's still here.
      news = [left, this.rowSays(k, status)].filter(Boolean),
      own = news.length ? news : [goalOf(k)].filter(Boolean),
      isWrong = status === "wrong", // Then the machine's name is what's cut.
      says = can
        ? `${can.lead} ${can.rest}`
        : (own.length || task) && (isWrong ? spaced(task, ...own, machine) : spaced(task, machine, ...own)),
      // The program alone belongs on the card. Show it here only with a model or effort.
      model = !says && !where && status !== "blocked" && (k?.labels?.model || k?.labels?.effort) ? runsOf(k) : null;
    const beside =
      end && (room >= BESIDE_PX || !isWrong || !says || textPx(says, TEXT) <= room - endPx) ? end.el : null;
    if (!quiet && !says && !model && !where && !beside && !number) return null;
    const words = says || where;
    return h_flex()
      .id(`status-${id}`)
      .flex_none()
      .h(STATUS_LINE_PX)
      .line_height(`${STATUS_LINE_PX}px`)
      .gap(GAP)
      .items_center()
      .text_color(status === "wrong" ? stateColor(t, "wrong") : t.muted)
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(FACT_GAP)
          .items_center()
          .children(
            can
              ? [
                  leaveControl(
                    t,
                    "hq-leave",
                    can,
                    h_flex()
                      .id("hq-leave")
                      .min_w(0)
                      .gap(LEAVE_GAP)
                      .child(div().flex_none().map(textStyle.label).text_color(t.foreground).child(can.lead))
                      .child(div().min_w(0).truncate().child(can.rest)),
                    this,
                  ),
                ]
              : [
                  quiet && div().flex_none().text_color(t.foreground).child(quiet),
                  words && div().id(`says-${id}`).min_w(0).truncate().child(words),
                  !words && model && runsLine(t, `says-${id}`, model),
                ].filter(Boolean),
          ),
      )
      .when(Boolean(beside), (el) => el.child(beside))
      .when(Boolean(number), (el) => el.child(number.el));
  }

  // The number its pull request or ticket goes by, as { el, px }, or null. It's last on the line, where neither the words nor the
  // lines before it move it as they change, and dim, since you look for it only when you need it. A press opens it.
  numberOf(t, k) {
    const it = this.work?.numberOf?.(k);
    if (!it) return null;
    const id = `number-${k.address}`,
      px = Math.min(Math.ceil(textPx(it.says, NUMBER_TEXT)), NUMBER_MOST_PX),
      words = div()
        .id(id)
        .flex_none()
        .max_w(NUMBER_MOST_PX)
        .truncate()
        .text_size(NUMBER_TEXT)
        .text_color(lookOf(t).faint)
        .child(it.says);
    if (!it.url) return { px, el: words };
    return {
      px,
      el: words
        .map(lightsWords(t, id, { x: 2, inside: true }))
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => {
          cx.stop_propagation(); // The rest of the row goes to the session.
          this.cards.goes(cx);
          if (!openPull(it.url, { target: k.address })) openPage(it.url, cx);
          asksFor("an agent's pull request or ticket, opened", cx);
        })
        .accessibility_label(`Open ${it.says}`), // No tooltip: the row's card is up by then.
    };
  }

  // A right click on an agent's row: its session, and its doc.
  menuOf(t, k, e, cx) {
    if (!k) return;
    // Null for one that can't be pinned: HQ, and a helper, which has no row of its own.
    const row = isHq(k) ? null : this.current(terminals()).list.find(({ address }) => address === k.address),
      pins = row ? Boolean(row.pinned) : null;
    cx.stop_propagation();
    t.motion.away();
    this.hovered = null;
    this.cards.goes(cx);
    asksFor("the pointer that left the agents", cx);
    openMenu(
      e.position,
      { width: 190, height: menuTall(pins === null ? 2 : 3) },
      { tab: "agent", target: { address: k.address, doc: this.work?.of(k).plan?.path ?? null, pinned: pins } },
    );
  }

  // Whether a row has less room than its name takes, with its mark beside it.
  isCut(name, room, end) {
    const mark = end ? endWidth(end, this.stepsPx()) : 0;
    return textPx(name, TEXT) * NAME_WIDER > room - (mark && mark + GAP);
  }

  // A row with the card that resting on it opens.
  // `id` is for one that isn't the agent's row, with `how` its card is placed. `cut` is for a name its row can't say whole: any other
  // card that would only say the name and state again doesn't open.
  carded(t, k, row, { name, status, quiet, cut = true, id = `agent-${k?.address}`, how = {} }) {
    if (!k || !this.work) return row;
    const facts = () =>
      this.work.facts(
        t,
        k,
        {
          name,
          status,
          model: runsOf(k),
          asks: this.waitsOnYou(k, status)?.says,
          since: this.began(k.address),
          worked: this.changed[k.address]?.worked ?? null,
          quiet,
          icon: agentIcon(t, withAnimal(k.program, k.address), this.looksOf(k, status), this.cards.moving(id)),
          opened: this.cards.openingOf(id),
        },
        t.motion.cx,
      );
    const card = () => {
      const it = facts(),
        { failure } = this.work.of(k).row ?? {};
      if (!cut && !failure && !saysMore(it)) return null;
      const asOpened = (name) => this.cards.asOpened(id, name, it[name]);
      const parts = agentCard(t, {
        ...it,
        said: asOpened("said"),
        doc: asOpened("doc"),
        leaving: (cx) => this.cards.goes(cx),
      });
      // At rest with its push still failing, who has that. At work it does itself.
      if (failure && ["wrong", "waiting"].includes(status))
        parts.foot = v_flex()
          .gap(distance.next)
          .children(
            [
              div()
                .pl(COLUMN)
                .child(
                  failureFoot(t, `agent-${k.address}`, failure, { leaving: (cx) => this.cards.goes(cx), reads: false }),
                ),
              parts.foot,
            ].filter(Boolean),
          );
      return parts;
    };
    return this.cards.card(id, t, row, card, { beside: true, ...how });
  }

  // What a folded group holds: everyone in it, by name, with how each stands in one column beside them, and what one that stopped partway left.
  // A name is red and has its project beside it as its row does. It's as wide as the longest name needs, and says all of them (Tommy, 12/28): in a short window the rows get closer first, and then it scrolls.
  // `count` is the heading's own, and `waits` how many of them only wait, which that leaves out.
  groupCard(t, label, everyone, { count = everyone.length, waits = 0 } = {}) {
    const left = everyone.filter((one) => one.left).length,
      beside = left ? { n: left, does: UNFINISHED } : waits ? { n: waits, does: WAITING } : null,
      number = count ?? (waits ? null : everyone.length), // Where they all wait, that's the only count.
      ends = everyone.map(({ k, status }) => this.endOf(k, status)),
      lines = everyone.length + left,
      room = windowTall() - 2 * CARD_CLEAR - CARD_TOP - lines * LINE_HIGH,
      gap = Math.max(ROWS_CLOSE, Math.min(STEP, Math.floor(room / Math.max(1, everyone.length - 1)))),
      px = (words) => textPx(words, TEXT) * 1.04,
      widest = Math.max(0, ...ends.map((end) => endWidth(end, ROW_PX))),
      marks = widest ? CARD_APART + widest : 0,
      // As its row has it, the project comes only where it fits beside the whole name.
      placed = everyone.map(({ name, address, place }) => {
        const wide = place ? px(called(name, address)) + NAME_GAP + px(place) : 0;
        return wide && ICON + GAP + wide + marks + 2 * CARD_SIDE <= CARD_MOST
          ? { place, wide }
          : { place: "", wide: 0 };
      }),
      names = Math.max(
        ...everyone.flatMap(({ name, address, left }) => [called(name, address), left].filter(Boolean).map(px)),
        ...placed.map(({ wide }) => wide),
      ),
      top =
        px(label) +
        (number === null ? 0 : 6 + figuresPx(number, TEXT)) +
        (beside ? CARD_APART + px(`${beside.n} ${beside.does}`) : 0),
      inner = Math.max(top, ICON + GAP + names + marks);
    const content = () =>
      new CardParts({
        gap,
        top: h_flex()
          .gap(distance.icon)
          .child(div().map(textStyle.title).child(label))
          .when(number !== null, (el) => el.child(div().text_color(t.dim).child(figures(number, TEXT))))
          .child(div().flex_1())
          .when(Boolean(beside), (el) => el.child(leftOver(t, beside.n, beside.does))),
        body: everyone.map(({ address, program, name, left, k, status }, i) =>
          h_flex()
            .id(`group-${address}`)
            .gap(GAP)
            .items_start()
            .child(
              h_flex()
                .w(ICON)
                .h(LINE_HIGH)
                .flex_none()
                .items_center()
                .children([rowAnimal(t, withAnimal(program, address), this.looksOf(k, status))].filter(Boolean)),
            )
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .child(
                  h_flex()
                    .gap(NAME_GAP)
                    .child(
                      div()
                        .min_w(0)
                        .truncate()
                        .map(nameWeight)
                        .when(isLoud({ state: status }), (el) => el.text_color(nameRed(t)))
                        .child(called(name, address)),
                    )
                    .when(Boolean(placed[i].place), (el) =>
                      el.child(whoWords(t, div().flex_none()).child(placed[i].place)),
                    ),
                )
                .when(Boolean(left), (el) => el.child(div().truncate().text_color(t.muted).child(left))),
            )
            .when(endWidth(ends[i], ROW_PX) > 0, (el) =>
              el.child(
                h_flex()
                  .h(LINE_HIGH)
                  .flex_none()
                  .items_center()
                  .child(rowEnd(t, `group-${address}`, ends[i])),
              ),
            ),
        ),
      });
    return {
      content,
      width: Math.ceil(Math.min(CARD_MOST, Math.max(CARD_LEAST, inner + 2 * CARD_SIDE))),
      tall: CARD_TOP + lines * LINE_HIGH + (everyone.length - 1) * gap,
    };
  }

  // Goes to where the question a session waits on is answered: its doc, or the Inbox over this list.
  answer(cx, { path, question }) {
    this.go(cx, () => {
      if (path) run(`tc-docs.read=${path}${question ? `#${question}` : ""}`);
      else tell(SHOW, { question, at: Date.now() });
    });
  }
  // Shows an agent, and closes its row's card, or the one the row is in, which would cover it.
  go(cx, show) {
    this.cards.goes(cx);
    show();
    if (this.within) this.hovered = null;
  } // Herdr won't say the pointer left a row that went.

  // What HQ shipped today, at the end of its status line, where the rows under it have their steps. The rocket is last, under
  // HQ's own mark, so it holds still as the number grows. Resting on it opens what those are, in place of
  // HQ's own card, and a press goes to them in Activity. `lead` is HQ's address.
  shippedToday(t, room, lead) {
    const rows = this.cards.asOpened(SHIPPED, "rows", this.work?.shipped ?? []),
      shipped = rows.length;
    if (!shipped || room < SHIPPED_FROM_PX) return null;
    // Taller than its line by what the row has free around it, with the words where they were.
    const el = h_flex()
      .id(SHIPPED)
      .h(STATUS_LINE_PX + 2 * PRESS_Y)
      .px(PRESS_X)
      .gap(distance.icon)
      .flex_none()
      .items_center()
      .rounded(nested(lookOf(t).corner, PRESS_X))
      .cursor_pointer()
      .map(lights(t, SHIPPED, { radius: nested(lookOf(t).corner, PRESS_X) }))
      .hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => this.openShipped(cx))
      .role("button")
      .tab_index(0)
      .focus((s) => s.bg(t.selected))
      .map(
        panelKeys(t, (e, cx) => {
          if (e.is_held) return;
          if (e.key === "enter" || e.key === "space") return this.openShipped(cx);
          if (e.key === "down") this.cards.now(SHIPPED, cx);
          else if (e.key === "escape" && this.cards.on === SHIPPED) this.cards.hide(cx);
          else return;
          cx.stop_propagation();
        }),
      )
      .accessibility_label(`${shipped} shipped today`)
      .child(rolling(t, SHIPPED, shipped, TEXT, STATUS_LINE_PX))
      .child(stateMark(t, "shipped"));
    return {
      px: figuresPx(shipped, TEXT) + distance.icon + ICON,
      el: this.shippedOver(t, SHIPPED, el, { inside: `agent-${lead}`, past: ROW_X - PRESS_X })
        .mx(-PRESS_X)
        .my(-PRESS_Y),
    };
  }
  openShipped(cx) {
    cx.stop_propagation();
    showOnly(null); // The count is of every project's.
    this.go(cx, () => run("tc-docs.activity=shipped"));
  }
  // The card on what shipped today, over `el`.
  shippedOver(t, id, el, how = {}) {
    const { cards, shipped } = this,
      viewport = globalThis.window?.viewport_size?.().width,
      width = viewport ? Math.min(SHIPPED_WIDTH, Math.floor(viewport / (settings().zoom ?? 1)) - 32) : SHIPPED_WIDTH,
      nth = cards.openingOf(id),
      kept = (name, value) => cards.asOpened(id, name, value);
    const content = () => {
      // Keep both the choices and the work of picking them to the opening draw.
      const snapshot = kept("shipped", {}),
        it = (snapshot.card ??= shipped.opened(t, this.work.log, nth, width));
      return shippedCard(t, it, {
        width,
        thumb: (picture) => shipped.copyOf(picture, t),
        drawn: shipped.copyOf(it.picture, t),
        pair: shipped.pairOf(it.sides, t),
        day: kept("day", this.day?.is ?? null),
        rocket: {
          isUp: shipped.launched(nth, t.motion.cx, this.redraw),
          again: (cx) => {
            shipped.launch(nth, cx, this.redraw);
            this.redraw(cx);
          },
        },
        go: (cx, does) => {
          cx.stop_propagation();
          if (does?.all) showOnly(null);
          this.go(cx, () => (does?.command ? run(does.command) : does?.open(cx)));
        },
      });
    };
    return cards.card(id, t, el, content, { beside: true, width, ...how });
  }
  // What today is beside the days before it, by the timer and never in a draw, since it goes through a week of the log. Again only once
  // something shipped, the log was read or it's another day.
  countDay(cx) {
    const { shipped, log } = this.work ?? {};
    if (!log?.ready || !shipped) return;
    if (shipped.length)
      this.shipped.tick(log, this.cards.on === SHIPPED && this.cards.warm ? this.cards.openingOf(SHIPPED) : null, cx);
    const key = `${new Date().toDateString()} ${shipped.length}`;
    if (this.day?.key === key) return;
    const from = log.from?.() ?? Math.min(Date.now(), ...log.entries.map(({ at }) => at));
    this.day = { key, is: dayIn({ entries: log.entries, from }, shipped.length) };
    this.redraw(cx);
  }
  // The hills under the list (hills-strip.js) as this `form`, as { high, points } and what's drawn in them from the back to the front, or null with none.
  hillsAt(t, form, wide) {
    const { strip } = this,
      shipped = this.work?.shipped;
    strip.set(t, {
      form,
      wide,
      pets: this.pets(),
      shipped: this.work?.log.ready ? shipped.length : null,
      day: this.day?.is ?? null,
      cx: t.motion.cx,
    });
    if (!form) return null;
    let who = null; // The crew and the fliers come from the same, so one draw works it out once.
    return {
      high: placeOf(form),
      foot: strip.ground,
      sky: (tall) => strip.sky(wide, tall),
      falls: (t, tall) => strip.falls(t, wide, tall),
      lives: (where, tall) => strip.lives(where, wide, tall),
      points: (over, cx) => strip.points(over, cx),
      look: (layer) =>
        layer === "crew" || layer === "fliers" ? (who ??= strip.look(layer, wide)) : strip.look(layer, wide),
      back: (t) => strip.back(t, wide),
      fog: (t) => strip.fog(t, wide),
      front: (t) => strip.front(t, wide, (cx) => this.openShipped(cx)),
      more: (t) => strip.more(t, wide),
      crew: (t) => strip.crew(t, wide),
      fliers: (t) => strip.fliers(t, wide),
      people: (t) =>
        strip.people(t, {
          wide,
          open: (address, cx) => this.go(cx, () => this.openAt(address)),
          answer: ({ address, yours }, cx) =>
            this.go(cx, () => (yours?.path || yours?.question ? this.answer(cx, yours) : this.openAt(address))),
          menu: ({ address }, e, cx) => this.menuOf(t, this.byAddr.get(address), e, cx),
        }),
    };
  }
  // Who stands in it: HQ, and everyone on Home, as they are there (`looksOf`).
  pets() {
    const hq = this.current(terminals()).list.find((a) => this.isHq(a)),
      as = ({ address, status, name }) => {
        const k = this.byAddr.get(address);
        return {
          address,
          name,
          status,
          ...this.looksOf(k, status),
          yours: this.waitsOnYou(k, status),
          // Only the bubble uses a working agent's words. Reading them here wakes the entire list on each message.
          line: status === "blocked" || status === "working" ? null : (this.says(k, status) ?? null),
          asks: status === "blocked" ? this.says(k, status) : null,
          making: k && this.work ? leadOf({ task: this.work.task(this.work.of(k)), name }) : null,
        };
      };
    return [
      ...(hq ? [{ ...as({ ...hq, name: "HQ" }), hq: true, animal: animalAt(hq.address) }] : []),
      ...this.dressed(this.everyone().map(as)),
    ];
  }
  // All its figure goes by, in its row and card, on Home and in the hills (shared/figure.js), so it sleeps in all of them or in none.
  looksOf(k, status) {
    const work = this.work?.of(k) ?? {},
      state = this.marked(k, status),
      { icon, tint } = k?.program ?? {};
    return {
      app: icon ? { icon, tint: Boolean(tint) } : null,
      state: state === "done" && work.steps && isShipped(work.steps) ? "shipped" : state,
      steps: work.steps ?? null,
      since: this.began(k?.address),
      sleeps: this.nods.sleeps(k?.address) || (state === "idle" && cutOff(k)),
      finished: (k && this.work?.finishedBy(k)) ?? null,
      born: k?.created_ms ?? 0,
    };
  }
  // Each of `all` as the character it is, one animal each (agent-animals.js) whatever program that runs. Who's new is written down by a timer and never in a draw, and till then
  // each asks for the same list and so has the same answer.
  dressed(all) {
    const animals = this.animalsFor(all);
    return all.map((agent) => ({ ...agent, animal: coatOf(animals[agent.address], agent.address) }));
  }
  // The sessions in the cloud are among them (`elsewhere`, set in main.js), so no agent here is ever the same one as any of those.
  animalsFor(all) {
    return animalsFor(
      [
        ...all.map((one) => ({ ...one, label: this.byAddr.get(one.address)?.labels?.[LABEL] })),
        ...(this.elsewhere?.crew() ?? []),
      ],
      this.animalsKept(),
    );
  }
  // What's written down, without HQ: it runs like any other for a moment before it says who it is, and what it had is free again from then on.
  animalsKept() {
    const animals = animalsNow() ?? {},
      some = Object.entries(animals).filter(([address]) => !isHq(this.byAddr.get(address)));
    return some.length < Object.keys(animals).length ? Object.fromEntries(some) : animals;
  }
  // Writes that down for every panel, and on each one's terminal, where `hc ls --label` finds it. Both only when somebody is new.
  nameAll(cx, now = Date.now()) {
    const all = this.everyone().map(({ address, name }) => {
      const k = this.byAddr.get(address);
      return { address, name, app: k?.program, born: k?.created_ms ?? 0, label: k?.labels?.[LABEL] ?? "" };
    });
    const animals = this.animalsFor(all);
    if (animals !== read(WHICH_ANIMAL) && Object.keys(animals).length) write(WHICH_ANIMAL, animals);
    if (read(WHICH_ANIMAL) && read(WAS_WORN)) write(WAS_WORN, null);
    this.elsewhere?.keeps(animals);
    const hqs = [...this.byAddr.values()].filter((k) => isHq(k) && k.labels[LABEL]);
    for (const { address, label } of [...all, ...hqs.map((k) => ({ address: k.address, label: k.labels[LABEL] }))]) {
      const its = labelOf(animals[address]) ?? "";
      if (label === its || now - (this.labelled.get(address) ?? -Infinity) < LABEL_AGAIN_MS) continue;
      this.labelled.set(address, now);
      cx.spawn(async () => {
        try {
          await hc(["label", address, `${LABEL}=${its}`]);
        } catch {} // Asked again in a while.
      });
    }
  }
  openAt(address) {
    const a = this.current(terminals()).list.find((one) => one.address === address);
    a ? open(a) : openSession(address);
  }
  // A line of its own while HQ starts nothing new, shortened before it's cut.
  holding(t, room) {
    const until = shared(HOLDING);
    if (!until) return null;
    const says =
      [`Holding new work ${until}`, `Holding ${until}`].find((words) => ICON + 6 + textPx(words, TEXT) <= room) ??
      until;
    return h_flex()
      .id("hq-holding")
      .h(STATUS_LINE_PX)
      .gap(distance.icon)
      .items_center()
      .child(svg("mods/tc-side/circle-pause.svg").size(ICON).flex_none().text_color(t.muted))
      .child(div().min_w(0).truncate().text_color(t.foreground).child(says));
  }

  // All that `row` draws one with no helpers from but the colors, so the others aren't drawn again each time one of them says something.
  // None for one that's drawn each time: HQ, whose line has the whole setup's news, one under the pointer or with its card up, and
  // one whose bead is on its way.
  lookOfRow(a, { detail, tab }, byPriority) {
    const id = `agent-${a.address}`,
      { cards } = this;
    if (this.isHq(a) || this.hovered === a.address || this.finishes.at(a.address)) return null;
    if (cards.holds(id)) return null;
    const k = this.byAddr.get(a.address),
      { state, steps, now } = this.endOf(k, a.status);
    return JSON.stringify([
      [a.status, a.focused, a.pinned, a.pane, a.program, a.space_name, a.tab_name, detail, tab, byPriority],
      [
        this.width,
        machineOf(a.address),
        projectOf(a),
        this.usual,
        isMany(),
        whoIs(a.address),
        isNameFirst(),
        isStill(),
      ],
      [state, steps, now, this.quiet(k, state), state !== "working" && asleep(this.looksOf(k, a.status))],
      [k?.parent && this.git[k.cwd], this.rowSays(k, a.status), goalOf(k), runsOf(k)],
      this.work?.numberOf?.(k),
      a.status === "idle" && this.unfinished(k),
    ]);
  }
  row(t, a, { name, detail, tab }, members, now, byPriority, folded, forced, list = t, isLive = false) {
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      saveHelperChoices({ ...helperChoices(), [a.address]: !folded });
      // The button is in the parent's view. Its helpers and the fold around them belong to the list.
      this.onList((cx) => list.motion.fold(`helpers-${a.address}`, folded, cx));
    };
    const { machine, indent, room } = this.roomIn(a);
    const lead = this.isHq(a),
      look = lookOf(t);
    const k = this.byAddr.get(a.address),
      its = withAnimal(a.program, a.address),
      looks = this.looksOf(k, a.status),
      pic = rowAnimal(t, its, looks, this.cards, `agent-${a.address}`, isLive);
    const full = byPriority || a.pinned || lead;
    const quiet = this.quiet(k, a.status),
      own = t.motion.own;
    if (own) {
      if (quiet) this.times.set(own, { quiet });
      else if (looks.state === "idle" || looks.state === "shipped") this.times.set(own, { looks, at: Date.now() });
      else this.times.delete(own);
    }
    const {
      lead: title,
      quiet: otherName,
      isTurned,
    } = detail ? namesOf(name, a.address) : { lead: name, quiet: whoIs(a.address) };
    // Without a space header above (priority, pinned), the space goes on the second
    // line, after a named tab so a narrow sidebar cuts the space first.
    // One in the project most of them share has neither that nor its space, so its words get the room.
    const says = full && !lead ? placeSaid(projectOf(a), true, this.usual) : "",
      where = spaced(tab !== name && tab, full && !(isMany() && !lead) && a.space_name !== name && a.space_name);
    const end = this.endOf(k, a.status);
    const marked = endWidth(end, this.stepsPx()) > 0;
    const { far, beside } = this.besideName(title, {
      room,
      machine,
      project: says,
      folds: members.length > 0,
      lead,
      ...end,
    });
    const helperStatus = members.reduce((top, kid) => (urgency(kid.status) > urgency(top) ? kid.status : top), null);
    const showPin = a.pinned || t.motion.has?.(`agent-${a.address}`);
    const leave = lead ? leaveFor(this) : null;
    if (lead && !leave) this.leaveOpen = null;
    const status = this.status(t, k, a.status, {
      room,
      machine: far ? null : machine,
      where,
      task: isTurned ? otherName : null,
      quiet,
      end: lead ? this.shippedToday(t, room, a.address) : null,
      leave,
    });
    // By space rows are as tall as what they say.
    const lined = byPriority && !["idle", "blocked"].includes(a.status) && this.lined.has(a.address);
    if (this.rowSays(k, a.status)) this.lined.add(a.address); // Where it is, till its name is known, isn't words it comes back to.
    const under = lead ? this.holding(t, room) : null;
    // Whether it's pinned shows at rest, and pinning it comes under the pointer in the same spot.
    const pin = () =>
      trade(
        t,
        `agent-${a.address}`,
        a.pinned
          ? h_flex()
              .w(ICON)
              .h(LINE_PX)
              .items_center()
              .justify_center()
              .child(svg("mods/tc-docs/pin-fill.svg").size(12).text_color(look.faint))
          : null,
        {
          id: `pin-${a.address}`,
          icon: `mods/tc-docs/${a.pinned ? "pin-off" : "pin"}.svg`,
          tip: a.pinned ? UNPIN : PIN,
          line: LINE_PX,
          does: (cx) => {
            t.motion.away();
            this.togglePin(a, cx);
          },
        },
      );
    const row = v_flex()
      .id(`agent-${a.address}`)
      .px(ROW_X)
      .pt(ROW_Y)
      .pb(ROW_UNDER)
      .mb(look.apart)
      .gap(LINES_APART)
      .rounded(look.corner)
      .flex_none()
      .when(a.focused, (el) => el.bg(t.selected))
      .map(lights(t, `agent-${a.address}`, a.focused ? picked(t) : {}))
      .cursor_pointer()
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        asksFor("the agent under the pointer", cx);
      })
      .on_click((_e, cx) => this.go(cx, () => open(a)))
      .on_mouse_down("right", (e, cx) => this.menuOf(t, k, e, cx))
      .relative()
      .child(
        h_flex()
          .h(LINE_PX)
          .line_height(WORDS_TALL) // As its name has it, or the words beside it sit a pixel off.
          .gap(GAP)
          .items_center()
          .when(Boolean(pic), (el) =>
            el.child(
              iconFirst(pic.map(rowFirst(its, looks)))
                .id(`agent-icon-${a.address}`)
                .when(members.length > 0 && !forced, (icon) => icon.on_click(toggle)),
            ),
          )
          .child(
            ((name) =>
              (beside
                ? h_flex().min_w(0).gap(NAME_GAP).child(name).child(whoWords(t, div().flex_none()).child(beside))
                : name
              ).when(!members.length, (el) => el.flex_1()))(
              nameWords(t, title, isLoud({ state: a.status }), a.address),
            ),
          )
          .when(far, (el) =>
            el.child(
              div()
                .id(`machine-${a.address}`)
                .max_w(Math.round(this.width / 5))
                .flex_none()
                .truncate()
                .text_color(look.faint)
                .child(machine),
            ),
          )
          .when(members.length > 0, (el) =>
            el.child(
              h_flex()
                .id(`helper-fold-${a.address}`)
                .gap(distance.set)
                .flex_none()
                .items_center()
                .text_color(folded ? (statusText(t, helperStatus) ?? look.faint) : look.faint)
                // A forced-open fold keeps the button's box, so its chevron lines up with the others.
                .h(18)
                .px(distance.near)
                .rounded(shortCorner(t, 18))
                .when(!forced, (btn) =>
                  btn
                    .cursor_pointer()
                    .map(lights(t, `helper-fold-${a.address}`, { radius: shortCorner(t, 18) }))
                    .hover((s) => s.text_color(t.foreground))
                    .on_click(toggle)
                    .accessibility_label(folded ? "Show helpers" : "Hide helpers")
                    .map(tipOn(t, `helper-fold-${a.address}`, folded ? "Show helpers" : "Hide helpers")),
                )
                .child(foldArrow(t, `helper-arrow-${a.address}`, !folded))
                .when(folded, (btn) => btn.child(figures(members.length, TEXT))),
            ),
          )
          // The fold sits beside the name, so the free width comes after it.
          .when(members.length > 0, (el) =>
            el.child(
              div()
                .flex_1()
                .when(!marked, (space) => space.min_w(FOLD_CLEAR)),
            ),
          )
          // Keep the keyboard stop in place. Only a visible pin needs room between the name and the steps.
          .when(!lead, (el) =>
            el.child(
              h_flex()
                .id(`pin-slot-${a.address}`)
                .w(PIN_PX)
                .when(!marked, (slot) => slot.justify_end())
                .when(!showPin, (slot) => slot.ml(-PIN_PX - GAP))
                .flex_none()
                .child(pin()),
            ),
          )
          .when(marked, (el) => el.child(this.stands(t, k, a.status, end, { ring: t === list }))),
      )
      // One with nothing to say for a moment keeps the line, so what's under it stays where it is.
      .when(Boolean(status) || lined, (el) =>
        el.child(status ? div().pl(indent).child(status) : div().h(STATUS_LINE_PX)),
      )
      .when(Boolean(under), (el) => el.child(div().pl(indent).child(under)))
      .children(this.finishOver(t, a));
    const cut = this.isCut(title, room, end);
    return this.carded(t, k, row, { name, status: a.status, quiet, cut });
  }

  // A helper row: its icon sits under its parent's name, one step in per level. Past two
  // steps it goes no further, so a deep one still has room for words.
  subRow(t, parent, { terminal: k, status, depth }, shown, listed) {
    const on = k.address === shown,
      plain = isPlain(k);
    const pic = appIcon(k.program, ICON, t, t.foreground);
    const left = 8 + INDENT_PX * (1 + Math.min(depth, 2)),
      indent = pic ? INDENT_PX : 0;
    // 24: the row's 8 on the right, and the list's 8 on each side.
    const room = this.width - 24 - left - indent;
    const quiet = plain ? "" : this.quiet(k, status);
    const says = plain ? null : this.status(t, k, status, { room, quiet });
    if (!plain && status === "working") this.helpersShown.set(k.address, quiet);
    const end = plain ? null : this.endOf(k, status);
    const row = v_flex()
      .id(`helper-${parent}-${k.address}`)
      .pl(left)
      .pr(distance.side)
      .pt(ROW_Y)
      .pb(ROW_UNDER)
      .mb(lookOf(t).apart)
      .gap(1)
      .rounded(lookOf(t).corner)
      .flex_none()
      .when(on, (el) => el.bg(t.selected))
      .map(lights(t, `helper-${parent}-${k.address}`, on ? picked(t) : {}))
      .cursor_pointer()
      .on_click((_e, cx) =>
        this.go(cx, () =>
          listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : openSession(k.address),
        ),
      )
      .on_mouse_down("right", (e, cx) => this.menuOf(t, k, e, cx))
      .child(
        h_flex()
          .h(20)
          .gap(GAP)
          .items_center()
          .when(Boolean(pic), (el) => el.child(iconFirst(pic.map(markFirst(k.program)))))
          .child(nameWords(t, called(helperName(k), k.address), isLoud({ state: status }), k.address).flex_1())
          // With no mark to come, the name has the whole line.
          .when(end && endWidth(end, this.stepsPx()) > 0, (el) =>
            el.child(
              this.stands(t, k, status, end, {
                row: `helper-${parent}-${k.address}`,
                over: t.motion.has?.(`helper-${parent}-${k.address}`),
              }),
            ),
          ),
      )
      .when(Boolean(says), (el) => el.child(div().pl(indent).child(says)));
    return plain
      ? row
      : this.carded(t, k, row, {
          name: helperName(k),
          status,
          quiet,
          cut: this.isCut(called(helperName(k), k.address), room, end),
        });
  }

  // Every terminal by its address. A draw asks for its own, since a row that's drawn alone has to be heard asking (shared/lists.js), and what
  // a timer looked up says nothing of that.
  get byAddr() {
    return isDrawing() ? onceADraw(byAddress, () => byAddress(terminals())) : this.looked;
  }
  // Every agent with a row as it's shown now, and the helpers of each. The list, the tabs' marks and Home each ask.
  current(all) {
    return onceADraw(this, () => this.currentNow(all));
  }
  currentNow(all) {
    return this.nods.round(() => this.lookOver(all), loading());
  }
  lookOver(all) {
    const part = (name, work) => partOf("who there is, in tc-side lists", name, work);
    this.redone = beingRedone();
    this.looked = byAddress(all);
    this.yours = part("what each asks", () => askedNow(this.looked));
    const found = part("who is listed", () => listedAgents(all));
    if (this.leaveDrawn && !found.some((a) => this.isHq(a))) this.leaveDrawn = null;
    if (this.leaveOpen && !found.some((a) => a.address === this.leaveOpen && this.isHq(a))) this.leaveOpen = null;
    part("whose work is whose", () => this.work?.look(everyAddress(found, all)));
    const stand = (agent) => {
      // Herdr counts a background command as work; a session out of its turn only waits.
      if (agent.status === "working" && waitingOnly(this.byAddr.get(agent.address)))
        agent = { ...agent, status: "waiting" };
      agent = { ...agent, status: this.shownAs(this.byAddr.get(agent.address), agent.status) };
      const request = this.pendingPins.get(agent.address);
      if (!request?.visible) return agent;
      if (request.accepted && agent.pinned === request.pinned) {
        this.pendingPins.delete(agent.address);
        return agent;
      }
      return { ...agent, pinned: request.pinned };
    };
    const list = part("how each stands", () => found.map(stand));
    return { list, helpers: part("their helpers", () => this.trees(list, all)) };
  }

  trees(list, all) {
    // One whose terminal isn't listed yet has only just started, so it's the last.
    const born = ({ address, created_ms }) => ({ address, born: created_ms ?? Number.MAX_SAFE_INTEGER }),
      order = groupedBySpace() ? null : (x, y) => this.order.sort(born(x), born(y));
    return helperTrees(list, all, (k, state) => this.shownAs(k, state), order);
  }

  // What HQ started, as entries of `helpers`. It counts as an agent of its own in either view, and any other helper is on
  // its parent's work.
  hqs({ list, helpers }) {
    return list
      .filter((a) => this.isHq(a))
      .flatMap((a) => helpers.get(a.address))
      .filter(({ terminal: k, depth }) => !depth && !isPlain(k));
  }

  // Under which heading each goes on the pages, { address: group }: where the sidebar has it, so both say the same, or where it stands when that
  // hasn't been drawn. One whose helper needs you is with those that do, and `helpers` have those under each right after it.
  groups({ list, helpers }) {
    const groups = new Map(),
      of = (all) =>
        highest(all.map(({ address, terminal, status }) => this.groupFor(address ?? terminal.address, status)));
    for (const a of list) {
      const kids = helpers.get(a.address) ?? [];
      groups.set(a.address, this.order.shown(a.address) ?? of([a, ...kids]));
      for (const [i, { terminal, depth }] of kids.entries()) {
        const next = kids.findIndex((kid, at) => at > i && kid.depth <= depth);
        groups.set(terminal.address, of(kids.slice(i, next < 0 ? undefined : next)));
      }
    }
    return groups;
  }

  // Every agent but HQ and each of HQ's, by the name its row has. With `helpers` it has every agent's.
  everyone({ helpers = false } = {}) {
    const now = this.current(terminals()),
      { list } = now,
      titles = labelsFor(list, (a) => this.ownName(a));
    const groups = this.groups(now);
    const own = list
      .filter((a) => !this.isHq(a))
      .map((a) => ({
        address: a.address,
        status: a.status,
        group: groups.get(a.address),
        name: titles.get(a.address).name,
      }));
    const under = helpers ? [...now.helpers.values()].flat() : this.hqs(now);
    const hqs = under.map(({ terminal: k, status }) => ({
      address: k.address,
      status,
      group: groups.get(k.address),
      name: helperName(k),
    }));
    return [...own, ...hqs];
  }
  // What the Home page shows of them (shared/home-data.js), in the order the sidebar's list has them, or the worst first where it holds no places.
  // With `helpers` it has every agent's, which only a window opened on one asks for.
  forHome(some = (_agent) => true, how = {}) {
    const holds = !groupedBySpace() && this.order.isFresh();
    return this.everyone(how)
      .filter(some)
      .map(({ address, status, group, name }) => {
        const k = this.byAddr.get(address),
          work = this.work?.of(k) ?? {};
        return {
          address,
          name,
          group,
          ...(status === "idle" && isNew(k) && { isNew: true }),
          ...this.looksOf(k, status),
          worked: this.changed[address]?.worked ?? null,
          quiet: this.progress.says(address),
          shippedAt: (k && this.work?.shippedAt(k)) ?? null,
          says: this.says(k, status)?.replace(/\s+/g, " ") ?? null,
          task: this.work?.task(work) ?? null,
          time: (k && this.work?.timeOn(k, work.steps)) ?? null,
          stepBegan: this.work?.stepBegan(k, work.steps) ?? null,
          wrong: Boolean(work.wrong),
          holds: holdsOf(work.row),
          folder: k?.cwd ?? null,
          plan: work.plan?.path ?? null,
          doc: this.work?.docOf(work) ?? null,
          run: work.row?.url && RUNS.has(work.row.state) ? work.row.url : null,
          going: ["running", "checking"].includes(work.row?.state),
          said: (k && this.work?.said(k)) || null,
          model: runsOf(k),
          ...(k && this.work ? this.work.more(k, work) : { finished: null, work: [], context: null, did: [] }),
        };
      })
      .sort(
        (a, b) =>
          GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) ||
          (holds ? this.order.sort(a, b) : 0) ||
          urgency(b.state) - urgency(a.state) ||
          (b.since ?? 0) - (a.since ?? 0) ||
          b.born - a.born,
      );
  }

  // Those the Inbox has a card for: stopped on a prompt, or waiting on you with nothing else there to say so.
  stopped() {
    return this.forHome(({ address, status }) => {
      const yours = this.waitsOnYou(this.byAddr.get(address), status);
      return status === "blocked" && (!yours || Boolean(yours.alone));
    });
  }

  // For the tab bar (home.js): the marks it can't work out from what Herdr knows. One with no tab, as HQ's workers have
  // none, is there when it went wrong or when HQ's note needs to know it shipped, even with Home closed.
  tabMarks() {
    const now = this.current(terminals()),
      marked = (address, status) => [address, this.marked(this.byAddr.get(address), status)];
    const tabbed = now.list
      .filter((a) => a.pane)
      .map((a) => marked(a.address, a.status))
      .filter(
        ([address, state]) =>
          ["wrong", "waiting", "shipped"].includes(state) ||
          (state === "working" && this.byAddr.get(address)?.status !== "working") || // It only just stopped, and waits.
          this.waitsOnYou(this.byAddr.get(address), state),
      );
    const others = [
      ...now.list.filter((a) => !a.pane),
      ...this.hqs(now).map(({ terminal: k, status }) => ({ address: k.address, status })),
    ]
      .map((a) => marked(a.address, a.status))
      .filter(([, state]) => state === "wrong");
    const marks = Object.fromEntries([...others, ...tabbed]);
    const next = toldKept(LEAVE)?.fact?.next,
      k = this.byAddr.get(next?.address);
    if (k && marks[k.address] !== "wrong" && this.work) {
      const { steps } = this.work.of(k);
      if ((steps && isShipped(steps)) || this.work.shippedAt(k) >= next.at * 1000) marks[k.address] = "shipped";
    }
    return marks;
  }

  // How each agent stands, and what one that stopped asks, as one string, which is another as soon as one comes, goes or changes.
  states() {
    const now = this.current(terminals()),
      groups = this.groups(now),
      theirs = this.hqs(now).map(({ terminal: k, status }) => ({ address: k.address, status }));
    return [...now.list, ...theirs]
      .map(({ address, status }) => {
        const k = this.byAddr.get(address);
        return `${address} ${groups.get(address)} ${this.marked(k, status)} ${status === "blocked" ? this.says(k, status) : ""}`;
      })
      .join("|");
  }

  // Who the heading over the whole list has the animals of while it's folded (shared/folded-says.js): those its count has, so helpers and what HQ
  // started too, and HQ itself only when it needs you.
  worth({ ordered, helpers }) {
    const all = ordered.map(({ agent }) => agent).filter((a) => !this.isHq(a) || a.status === "blocked"),
      kids = ordered.flatMap(({ agent }) => helpers.get(agent.address) ?? []).filter(({ terminal: k }) => !isPlain(k));
    return [...all, ...kids.map(({ terminal }) => terminal)].map(({ address, program }) => ({
      who: { address, program },
    }));
  }

  // The agent's own name wins over its tab's: two sessions sharing a tab would otherwise read the same.
  ownName(a) {
    const k = this.byAddr.get(a.address);
    return k?.name || k?.labels?.["tc.agent"] || null;
  }

  // Each helper's row says since when, and so does Home of HQ's workers. One that hasn't said its status yet is idle, as in the
  // list, or each draw would read as a change.
  trackAll({ list, helpers }, now) {
    const listed = new Set(list.map(({ address }) => address)),
      stands = (address, status, k) => {
        const shown = shownStatus(k),
          rests = (state) => state === "done" || state === "idle",
          // Herdr has one that only waits for a command of its own at work.
          isOwn = (shown === status || (rests(shown) && rests(status))) && !waitingOnly(k),
          waits = status === "waiting" ? this.nods.since(address) : null;
        return {
          address,
          status,
          own: (isOwn && k?.status_ms) || waits,
          stopped: (k?.status !== "working" && k?.status_ms) || waits,
          turn: k?.turn ?? 0,
          born: k?.created_ms ?? 0,
          // Where its work stands is Git's and GitHub's to say, and nobody asks them while the window is hidden.
          unsure: !isOwn && Boolean(this.work?.lapsed),
        };
      };
    this.track(
      [
        ...list.map(({ address, status }) => stands(address, status, this.byAddr.get(address))),
        ...[...helpers.values()]
          .flat()
          .filter(({ terminal: k }) => !listed.has(k.address) && !isPlain(k))
          .map(({ terminal: k, status }) => stands(k.address, status ?? "idle", k)),
      ],
      now,
    );
  }
  // Settles where each one stands (calm-order.js), helpers too. Gives whether any moved.
  settle(cx, top, helpers, now, opens) {
    const at = (address, status) => ({
      address,
      status,
      at: this.changed[address]?.at,
      // One that goes on with something else while your answer is still open.
      stays: this.order.in(address) === "blocked" && Boolean(this.yours?.[address]),
    });
    // It begins to work within moments, so it's among those at work from its first draw.
    const moved = this.order.look(
      [
        ...top.map(({ agent: a, state }) => {
          const k = this.byAddr.get(a.address);
          return at(a.address, isNew(k) && state === "idle" ? "working" : state);
        }),
        ...[...helpers.values()]
          .flat()
          .filter(({ terminal: k }) => !isPlain(k))
          .map(({ terminal: k, status }) => at(k.address, this.groupFor(k.address, status ?? "idle"))),
      ],
      now,
      { opens },
    );
    if (moved && this.persist)
      localStorage.setItem(
        PLACES,
        JSON.stringify(this.order.keeps((address) => !(address in this.changed) && !loading())),
      );
    this.wake(cx, now);
    return moved;
  }
  // When the next one moves or falls asleep, or null. By space none moves.
  get due() {
    const all = [groupedBySpace() ? null : this.order.due, this.nods.due].filter((at) => at !== null);
    return all.length ? Math.min(...all) : null;
  }
  // Has the list drawn then. One that has gone on meanwhile draws nothing.
  wake(cx, now = Date.now()) {
    const { due } = this;
    if (due === null || !cx || (this.wakesAt !== null && this.wakesAt <= due)) return;
    this.wakesAt = due;
    cx.timer.after(Math.max(0, due - now), (cx) => {
      if (this.wakesAt !== due) return;
      this.wakesAt = null;
      if (this.due !== null && this.due <= Date.now()) this.redraw(cx);
      else this.wake(cx);
    });
  }
  // Who's where in the list, what needs you first, with what keeps it told: pins, ages and the order the keys go in. Once a
  // draw, whether or not the rows are drawn after it.
  // `opens` is for the draw that brings the folded sidebar's list up, which stands right beside its counts.
  arrange(cx = null, opens = false) {
    const all = terminals(),
      named = (name, work) => partOf("their order, in tc-side lists", name, work);
    this.cx = cx;
    const { list, helpers } = named("who there is", () => this.current(all)),
      listed = new Map(list.map((a) => [a.address, a.status]));
    const byPriority = !groupedBySpace(),
      worst = (all) => all.reduce((top, next) => (urgency(next) > urgency(top) ? next : top), null),
      inGroup = ({ address, status }) => status && this.groupFor(address, status);
    const now = Date.now();
    named("what each did", () => this.trackAll({ list, helpers }, now));
    const stands = list.map((a) => ({
        agent: a,
        state: highest(
          [a, ...helpers.get(a.address).map(({ terminal, status }) => ({ ...terminal, status }))].map(inGroup),
        ),
      })),
      top = byPriority
        ? stands
        : list.map((a) => ({ agent: a, state: worst([a.status, ...helpers.get(a.address).map((k) => k.status)]) }));
    const rests = new Set(top.filter(({ state }) => (state ?? "idle") === "idle").map(({ agent }) => agent.address));
    // By space too, where none of it shows, so nothing is left to settle once the list is by priority again.
    const moved = named("their places", () => this.settle(cx, stands, helpers, now, opens));
    if (byPriority) {
      if (moved) for (const [address, kids] of this.trees(list, all)) helpers.set(address, kids);
      for (const item of top) {
        item.state = this.order.in(item.agent.address);
        item.address = item.agent.address;
        item.born = this.byAddr.get(item.address)?.created_ms ?? Number.MAX_SAFE_INTEGER;
      }
      top.sort((a, b) => this.order.sort(a, b) || a.agent.seq - b.agent.seq);
    }
    // HQ leads without being pinned, since everything else is what it's running.
    const hq = top.filter((item) => this.isHq(item.agent)),
      others = top.filter((item) => !this.isHq(item.agent));
    const live = {
      byPriority,
      leads: [...hq, ...others.filter((item) => item.agent.pinned)],
      rest: others.filter((item) => !item.agent.pinned),
    };
    if (byPriority)
      named("which are done with", () =>
        this.lookFinished(
          cx,
          // One that has just gone back to work can still stand among them.
          live.rest
            .filter(({ agent, state }) => state === "idle" && rests.has(agent.address))
            .map((item) => item.agent),
          helpers,
        ),
      );
    const counted = new Map(helpers); // As they are now, whatever is held.
    const { leads, rest } = this.asHeld(live, helpers, now),
      ordered = [...leads, ...rest];
    this.still?.drew("agents", { byPriority, leads, rest, helpers });
    // Keys move between panes, so one without a pane isn't in the order.
    setAgentOrder(ordered.filter(({ agent, gone }) => agent.pane && !gone).map(({ agent }) => agent.address));
    return { list, helpers, counted, listed, now, byPriority, leads, rest, ordered };
  }

  // The same rows in the same places as when the pointer came onto the list, each saying what's so now. A new one waits, and
  // one that went stays until the list lets go.
  asHeld(live, helpers, now) {
    const held = this.still?.of("agents");
    // An empty list has no row to keep under the pointer. Its heading already counts the first arrival.
    if (!held || held.byPriority !== live.byPriority || (!held.leads.length && !held.rest.length)) return live;
    const here = new Map([...live.leads, ...live.rest].map((item) => [item.agent.address, item]));
    const place = ({ agent, state }) => {
      const { address } = agent,
        item = here.get(address),
        kids = new Map((helpers.get(address) ?? []).map((kid) => [kid.terminal.address, kid]));
      helpers.set(
        address,
        (held.helpers.get(address) ?? []).map((kid) => kids.get(kid.terminal.address) ?? kid),
      );
      if (item) return { ...item, state };
      this.changed[address] ??= { s: agent.status, at: now };
      return { agent: { ...agent, focused: false }, state, gone: true };
    };
    return { leads: held.leads.map(place), rest: held.rest.map(place) };
  }

  // Which of those under Nothing new are done with, for the heading's button. By space there's no such heading.
  lookFinished(cx, idle, helpers) {
    const titles = labelsFor(idle, (a) => this.ownName(a));
    this.finished.look(
      this.persist ? cx : null,
      idle.map(({ address, tab, program }) => ({
        address,
        tab,
        name: titles.get(address).name,
        program,
        helpers: helpers.get(address).length,
      })),
      this.byAddr,
      (k) => this.work?.of(k).row?.state,
    );
  }

  // How many agents are in each state, helpers too, for the folded sidebar, by the mark each has in the list, so one
  // whose work is live counts among what's done. HQ isn't one: everything else is what it's running.
  counts({ list, counted: helpers }) {
    const counts = {};
    for (const status of [
      ...list.filter((a) => !this.isHq(a)).map((a) => this.marked(this.byAddr.get(a.address), a.status)),
      ...[...helpers.values()]
        .flat()
        .filter(({ terminal: k }) => !isPlain(k))
        .map((kid) => this.marked(kid.terminal, kid.status)),
    ])
      counts[status] = (counts[status] ?? 0) + 1;
    return counts;
  }

  keepFolded() {
    if (this.persist) localStorage.setItem("groups.folded", JSON.stringify([...this.folded]));
  }
  // One that needs you or went wrong opens the group it lands in, and so does one that did, was put right and is back.
  opensAgain(t, groups, mattersIn) {
    let isOther = false;
    for (const group of groups) {
      const had = this.folded.get(group.id);
      if (had === undefined) continue;
      const matters = mattersIn(group),
        left = had ? staysShut(had, matters, () => true) : matters;
      if (left === had) continue;
      isOther = true;
      if (left) this.folded.set(group.id, left);
      else {
        this.folded.delete(group.id);
        t.motion.fold(`rows-${group.id}`, true, t.motion.cx);
      }
    }
    // The last one in it has gone, and the group with it.
    for (const [id, had] of this.folded)
      if (had?.length && !groups.some((group) => group.id === id)) {
        isOther = true;
        this.folded.set(id, []);
      }
    if (isOther) this.keepFolded();
  }

  // Folded, no row is drawn to say which of them you've opened.
  folds({ ordered }) {
    this.pointed = false;
    this.slides.forget();
    this.finishes.folds(new Map(ordered.map(({ agent: a }) => [a.address, this.ended(a)])));
  }

  rows(t, { helpers, listed, now, byPriority, leads, rest, ordered } = this.arrange()) {
    this.helpersShown.clear();
    const titles = labelsFor(
      ordered.map(({ agent }) => agent),
      (a) => this.ownName(a),
    );
    this.usual = usualIn(
      this,
      "agents",
      ordered // Those with a space's heading over them say none.
        .filter(({ agent: a }) => byPriority || a.pinned || this.isHq(a))
        .map(({ agent }) => projectOf(agent)),
    );
    const shown = focused()?.agent;
    this.finishes.keep(new Set(ordered.map(({ agent }) => agent.address)));
    const missed = window()?.active === false || t.motion.catchingUp();
    for (const { agent: a } of ordered) this.finishes.see(a.address, this.ended(a), t.motion.cx, missed);
    // HQ leads with no heading over it, since everything else is what it's running. Every agent has one.
    const choices = helperChoices();
    const foldedOf = (a) => helpersFolded(a.address, helpers.get(a.address), choices);
    const hq = leads.filter(({ agent }) => this.isHq(agent)),
      pinned = leads.filter(({ agent }) => !this.isHq(agent));
    const groups = [
      ...(hq.length ? [{ id: "leads", members: hq }] : []),
      ...(pinned.length ? [{ id: "pinned", label: "Pinned", members: pinned, state: null }] : []),
    ];
    for (const item of rest) {
      const { agent, state } = item;
      const section = state ?? "idle";
      const id = byPriority ? `status-${section}` : `space-${agent.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
      else
        groups.push({
          id,
          label: byPriority ? null : (agent.space_name ?? "No space"),
          members: [item],
          state: byPriority ? section : null,
        });
    }
    const isOpen = ({ id, state = null }) =>
      Boolean(this.within) || // The card is the whole list, so nothing in it is folded.
      (state === "idle"
        ? groups.length === 1
          ? this.onlyIdleOpen
          : this.idleOpen
        : state === "working"
          ? this.workingOpen
          : !this.folded.has(id));
    const mattersIn = ({ members }) =>
      members.flatMap(({ agent: a }) =>
        [
          { address: a.address, status: a.status },
          ...helpers.get(a.address).map(({ terminal, status }) => ({ ...terminal, status })),
        ]
          .filter(({ address, status }) => status && MATTERS.has(this.groupFor(address, status)))
          .map(({ address, status }) => `${address} ${this.groupFor(address, status)}`),
      );
    // Not under the pointer, where rows would move as you press one.
    if (!this.within && !loading() && !this.still?.over.size) this.opensAgain(t, groups, mattersIn);
    // Under the last group is the line over what comes next, or the sidebar's end.
    const nextOf = (group) => (group === groups.at(-1) ? "line" : "heading");
    // Only the sidebar's own list has rows that slide.
    const slides = this.views && !this.within ? this.slides : null;
    if (!this.within)
      this.waitingTall = waitingTall(groups, {
        isOpen,
        tallOf: ({ address }) => this.slides?.tall.get(address) ?? TWO_LINES,
        endOf: (group) => underRows(nextOf(group), lookOf(t).apart),
      });
    if (slides) {
      const order = [],
        heads = new Set(),
        ends = new Map(),
        inside = new Map();
      for (const group of groups) {
        const leads = group.id === "leads";
        if (!leads) {
          order.push(group.id);
          heads.add(group.id);
        }
        for (const { agent: a } of group.members)
          if (leads || isOpen(group)) order.push(a.address);
          else inside.set(a.address, group.id);
        // The room under them comes, goes and slides as one more of them, and how tall it is needs no draw to be known.
        if (leads || isOpen(group)) {
          order.push(endOf(group.id));
          ends.set(endOf(group.id), underRows(nextOf(group), lookOf(t).apart));
        }
      }
      const busy = this.pointed || Date.now() - this.scrolled < SCROLLS;
      // A new one has no height yet to slide by, so it opens up, with its heading where that's new too.
      if (slides.order && !missed && !busy) {
        const isNew = (id) => !slides.order.includes(id) && !t.motion.folds.has(`comes-${id}`),
          comes = order.filter((id) => !heads.has(id) && !ends.has(id) && isNew(id) && !slides.tall.has(id));
        if (comes.length)
          for (const id of [...comes, ...order.filter((id) => (heads.has(id) || ends.has(id)) && isNew(id))])
            t.motion.opensItself(`comes-${id}`, t.motion.cx);
      }
      const { folds } = t.motion,
        folding =
          folds.has("agents") ||
          groups.some(({ id }) => folds.has(`rows-${id}`)) ||
          order.some((id) => folds.has(`comes-${id}`));
      slides.look(order, inside, heads, t.motion.cx, missed || folding || busy, missed, ends);
    }
    const byAddress = new Map(ordered.map((item) => [item.agent.address, item]));
    return groups.flatMap((group) => {
      const { id, members, state } = group,
        idle = state === "idle",
        working = state === "working",
        only = idle && groups.length === 1;
      const fills = { page: t.chrome, lit: lookOf(t).over, corner: lookOf(t).corner };
      // `again` is `rowsOf`, handed on: two that name each other stay in memory, with the whole list, until the engine clears.
      const placed = (one, what, again) => {
        if (!slides) return what;
        return [
          slides.place(
            one,
            t.motion.spread(`comes-${one}`, true, () => what),
            fills,
            (gone) => again(byAddress.get(gone), null),
          ),
        ];
      };
      const rowsOf = ({ agent: a }, again) => {
        const kids = helpers.get(a.address);
        const { forced, folded } = foldedOf(a);
        const list = t,
          draw = (t, isLive = false) =>
            this.row(t, a, titles.get(a.address), kids, now, byPriority, folded, forced, list, isLive);
        // One on its way into a folded group is drawn again there, so it's no view.
        if (!again) return [draw(t)];
        const row = !this.views
          ? draw(t)
          : this.views.row(t, `agent-${a.address}`, (own) => draw(own, own !== t), {
              // What turns shows through whatever covers it, so it holds still for as long as rows pass each other.
              over: [this.ringOver(t, a, slides?.moves), this.animalOver(a, slides?.moves, t)],
              // Its helper count, urgency and fold button follow the list, even when the parent hasn't changed.
              look: kids.length ? null : unheard(() => this.lookOfRow(a, titles.get(a.address), byPriority)),
              tall: kids.length ? TWO_LINES : (slides?.tall.get(a.address) ?? TWO_LINES),
            });
        return placed(
          a.address,
          [
            slides ? slides.holds(a.address, [row]) : row,
            ...t.motion.folded(`helpers-${a.address}`, !folded, () =>
              kids.map((k) => this.subRow(t, a.address, k, shown, listed)),
            ),
          ],
          again,
        );
      };
      const its = () => [
        ...members.flatMap((item) => rowsOf(item, rowsOf)),
        ...(this.within && group === groups.at(-1)
          ? []
          : placed(endOf(id), [rowsEnd(id, nextOf(group), lookOf(t).apart)], rowsOf)),
      ];
      if (id === "leads") return its();
      const all = Boolean(this.within),
        open = isOpen(group);
      const toggle = (_e, cx) => {
        this.cards.reset(); // Open, it has no card, and Herdr never says the pointer left the one it had.
        if (only) this.onlyIdleOpen = !open;
        else if (idle) {
          this.idleOpen = !open;
          if (this.persist) localStorage.setItem("idle.open", String(this.idleOpen));
        } else if (working) {
          this.workingOpen = !open;
          if (this.persist) localStorage.setItem("working.open", String(this.workingOpen));
        } else {
          if (open) this.folded.set(id, mattersIn(group));
          else this.folded.delete(id);
          this.keepFolded();
        }
        t.motion.fold(`rows-${id}`, !open, cx);
        asksFor("a group of agents folded", cx);
      };
      const top = members.reduce((top, { state: worst }) => (urgency(worst) > urgency(top) ? worst : top), null);
      // A status section counts the agents in its state, helpers included, folded or not, so
      // "Needs you 2" means two Needs you marks; a space counts every agent in it. One that's about to move is still one of its rows.
      const counts = members.flatMap(({ agent: a }) => {
        const own = { a, status: a.status },
          all = [own, ...helpers.get(a.address).filter(({ terminal: k }) => !isPlain(k))],
          its = state
            ? all.filter(({ a, terminal: k, status }) => status && this.groupFor((a ?? k).address, status) === state)
            : all;
        return its.length ? its : [own];
      });
      const { count, waits } = headed(
          state,
          counts.map(({ a, terminal: k, status }) =>
            status === "idle" && isNew(k ?? this.byAddr.get(a.address)) ? "new" : status,
          ),
        ),
        label = state ? stateName(state) : group.label;
      // Folded, the ones it counts are named on hover, helpers too.
      const named = () =>
          counts
            .map(({ a, terminal: k, status }) =>
              a
                ? {
                    k: this.byAddr.get(a.address),
                    address: a.address,
                    program: a.program,
                    status,
                    name: titles.get(a.address).name,
                    place: byPriority || a.pinned ? placeSaid(projectOf(a), true, this.usual) : "",
                  }
                : { k, address: k.address, program: k.program, status, name: helperName(k) },
            )
            .map((one) => ({ ...one, left: idle ? this.unfinished(one.k) : null })),
        whole = waits > 0 && count === null, // They all wait, so that's the count by its name.
        // Those its number has: Working's and Waiting's leave out one that's there for the moment in another state.
        counted = () =>
          named().filter(({ status }) =>
            whole ? status === "waiting" : count === null || !COUNTS_ITS_OWN.has(state) || status === state,
          ),
        everyone = open ? [] : named();
      everyone.sort((a, b) => Number(!a.left) - Number(!b.left));
      // How wide the heading is with `words` in it, and what it has.
      const needs = (words) => figuresPx(words, TEXT) + ICON + 18,
        room = this.width - SIDES_PX,
        short = needs(`${label} ${count ?? ""}`) > room - closePx() - CLEAR;
      const close = idle
        ? this.finished.button(t, {
            tip: !this.within,
            short,
            reset: () => this.cards.reset(),
            hide: (cx) => this.within?.hide(cx),
          })
        : [];
      // Two counts never stand side by side, or they're read as one (Tommy, 12/27). A second one is at the row's end while the group is open.
      const says = waits > 0 && (whole || (open && needs(`${label} ${count} ${waits} ${WAITING}`) <= room)),
        // A space's name doesn't say how its agents are, as a state's does, and neither does Pinned.
        marked = !open && !state && top && top !== "idle",
        after = (marked ? ICON + 6 : 0) + (close.length ? closePx(short) : 0);
      // Every folded group reads the same: its name, its count and who's in it, before the way to close them or its sign where it has one.
      const ends = all
        ? null
        : foldedSays(
            t,
            `agents-${id}`,
            () => counted().map(({ address, program }) => ({ who: { address, program } })),
            {
              open,
              fold: `rows-${id}`,
              high: ROW,
              right: 8 + after,
              room: headRoom(
                this.width,
                label,
                whole ? waits : (count ?? 0),
                (whole ? textPx(` ${WAITING}`, TEXT) + 4 : 0) + (state === "blocked" ? ICON + 6 : 0) + after,
              ),
              all: true,
              gives: says && !whole, // Its second count comes there.
              color: t.dim,
              tip: false, // And its card has them all.
            },
          );
      const header = h_flex()
        .id(`agent-section-${id}`)
        .map(textStyle.detail)
        .h(ROW)
        .px(distance.side)
        .gap(distance.icon)
        .flex_none()
        .items_center()
        .rounded(lookOf(t).corner)
        .relative()
        .text_color(t.dim)
        .child(all ? noArrow() : headArrow(t, `agent-section-arrow-${id}`, open))
        .child(
          div()
            .map(textStyle.section)
            .truncate()
            .text_color(state ? headColor(t, state) : t.dim)
            .child(label),
        )
        // Open too, though its rows have their own by then: without it the count would move over.
        .when(state === "blocked", (el) => el.child(rowMark(t, state)))
        .when((byPriority || !open) && count !== null, (el) => el.child(div().child(figures(count, TEXT))))
        .when(whole, (el) => el.child(leftOver(t, waits, WAITING)))
        .when(!all, (el) =>
          el
            .cursor_pointer()
            .map(lights(t, `agent-section-${id}`, idle && this.finished.over ? { color: NO_FILL } : {}))
            .on_click(toggle),
        )
        .child(div().flex_1())
        .when(says && !whole, (el) => el.child(leftOver(t, waits, WAITING)))
        .children(close)
        .when(marked, (el) => el.child(mark(t, top)))
        .children(ends ? [ends] : []);
      // Its size takes measuring each name, so only while it's up.
      const card =
        everyone.length && this.cards.holds(`agent-section-${id}`)
          ? this.groupCard(t, label, everyone, { count, waits })
          : null;
      return [
        ...placed(
          id,
          [
            (everyone.length
              ? this.cards.card(
                  `agent-section-${id}`,
                  t,
                  header,
                  idle && this.finished.over ? null : (card?.content ?? (() => null)),
                  { beside: true, ...(card && { width: card.width, tall: card.tall }) },
                )
              : header
            ).mb(HEADING_BOTTOM),
          ],
          rowsOf,
        ),
        ...t.motion.folded(`rows-${id}`, open, its),
      ];
    });
  }
}
