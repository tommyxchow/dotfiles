// Agents in grouped or priority views; parents take their most urgent sub-agent's place.
//
// Modified by tc from Herdr's sheet-side (version in mod.json), under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). tc's changes:
// - A row is a name line and one line under it (Herdr's is one line). The name line ends with its mark, the
//   same six the whole setup uses (shared/work-states.js), in place of Herdr's dot, bang and words, and with how
//   full it is once that's worth acting on. On hover the pin takes that place, in a slot as wide, so the name
//   doesn't move. Resting on a row opens its card (shared/agent-card.js), which has the rest: the task, its
//   steps, who has it, its last words, how long and how full (Herdr prints the age, and has a tooltip).
// - The line under the name says what the agent reports it's doing, or last did, red when it waits on you and
//   orange when its work went wrong; "Reworking 20" while it reworks a question; with no report, where it runs (a
//   named tab, the space when no space header is above, or a paneless worker's branch and uncommitted lines,
//   since it has no space row of its own); and failing those, the model and effort, like "Fable · medium".
//   The six steps its work goes through sit at its end (shared/steps-view.js, work.js).
// - HQ (`tc.agent=hq`) leads the list with no pin, and by priority the sessions it started have rows of their own,
//   grouped by state like the rest (Herdr nests them under it). Its row is a card, on a surface of its own, with a
//   bar for how full it is and what shipped today; what makes it one is each `lead` in row(). By space they stay under it.
// - The state headings are quiet, with only the count of what needs you or went wrong in color (Herdr colors the
//   whole heading). Working folds like Idle, though it starts open, into its heading and one line naming its
//   agents. Its choice is kept as working.open, and the line's tooltip names everyone in it, helpers included.
// - A helper has the same row, its icon under its parent's name, one step in per level,
//   with no tree lines. One that is a plain program, like a shell, takes the name line alone.
// - Pinned agents lead the list with no heading.
// - On the folded sidebar each helper gets a smaller icon and mark under its parent's, a parent
//   with its helpers folded away shows their most urgent mark, and tooltips say what the row would.
// - Text, rows, corners and icons take the sizes our mods share (shared/look.js). Red and amber
//   words are the theme's brighter ones (ansi9, ansi11), which read better in light mode, and the
//   added-lines count takes the darker of its two greens (shared/status.js).
// - An agent with no pane whose parent has closed has a row of its own, since it's under nobody.
// - A helper that runs an ordinary program and reports nothing isn't counted as an agent.
// - The context percent, line counts, section counts and the helper fold's count draw
//   tabular digits (shared/figures.js), so a ticking number's digits hold still.
// - A forced-open helper fold keeps the button's box, so fold chevrons line up down the list (Herdr's
//   shift 5px on those rows).
// - A row leads with the agent's own name (its terminal name or `tc.agent` label),
//   else its own title, else a named tab, rather than the space (Herdr's priority
//   view leads with the space); two rows in one space that would read the same get
//   their tab number.
// - A sub-agent with a row of its own isn't repeated under its parent; the rest are
//   sorted needs you, went wrong, working, waiting, idle. The Idle heading counts helpers too, folded or not
//   (Herdr counts top-level agents); a space counts all of its own.
// - Idle draws no mark, in a slot of Herdr's width (Tommy's choice in 37d5f71), except a check on work that's live. While it's closed it still
//   shows the ones with work under way, like commits to push.
// - A session out of its turn that only waits on a background shell command, like HQ's
//   wait or a CI watch, or whose work waits on CI, a review or a merge, draws a still, dashed ring between Working and Idle,
//   and its line says what it waits on (shared/waiting.js).
//   Herdr spins it, since Claude Code still reports it working.
// - An OpenCode row's title drops OpenCode's leading "OC | ", since its icon says so.
// - A worker's branch cuts at the start, keeping the end that differs.
// The scroll-edge fades are in main.js.

import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, focused, spaces, machines, hc, run, shared, setAgentOrder, window, layoutOptions } from "herdr";
import { beingRedone } from "./answering.js";
import { GROUP_H, GROUP_TOP, isHq } from "./parts.js";
import { amberText } from "./tc.js";
import { ownTitle } from "./shared/titles.js";
import { greenText } from "./shared/status.js";
import { figures } from "./shared/figures.js";
import { textPx } from "./shared/lines.js";
import { TEXT, RADIUS, CARD_RADIUS, ICON } from "./shared/look.js";
import { NO_FILL, lights, more, swap } from "./shared/motion.js";
import { shownStatus, waitingOn, waitingOnly } from "./shared/waiting.js";
import { agentCard, fullBar } from "./shared/agent-card.js";
import { HoverCards } from "./shared/hover-card.js";
import { STEP_BAR_PX, isShipped, stepBar } from "./shared/steps-view.js";
import { stateColor, stateMark, urgency } from "./shared/work-states.js";
import { wordsOf } from "./pipeline.js";

// A status's color as text: the brighter red and the darker amber, which read at this size.
const statusText = (t, status) => ({ blocked: t.ansi9, wrong: stateColor(t, "wrong"), working: amberText(t), done: greenText(t) })[status] ?? t[status];
const sections = { blocked: "Needs you", wrong: "Went wrong", done: "Finished", working: "Working", waiting: "Waiting", idle: "Idle" };
export const groupedBySpace = () => shared("agents.sort") === "grouped";

// Null for this computer.
const machineOf = address => address.includes("/") ? address.split("/")[0] : null;

// Every agent with a row of its own: Herdr's, then those with no pane that would otherwise be
// under nobody, since no agent above them has a row: the parent closed, or quit to a shell. One's `done` is idle, as a helper's is, since with no
// pane nothing marks it as seen; a click peeks at it.
export function listedAgents(all = terminals()) {
  // One that only just started has no state yet, which counts as idle.
  const list = agents().map(a => (a.status ? a : { ...a, status: "idle" })), listed = new Set(list.map(a => a.address));
  // A machine has no panes here until its layout is read, so all its workers would look left behind.
  const loading = new Set(machines().filter(m => m.layout === "loading").map(m => m.name));
  const live = new Map(all.filter(k => k.state === "live").map(k => [k.address, k])), shown = focused()?.agent;
  // An agent with a parent has a row itself or sits under one, so the look up stops there.
  // What HQ started is work of its own, so it sorts by its state like any other agent, rather than under HQ.
  // By space it stays there, having no space to sort by.
  const out = k => !groupedBySpace() && isHq(live.get(k.parent));
  const under = k => { const up = live.get(k.parent); return Boolean(up) && (listed.has(up.address) || Boolean(up.program?.agent && up.parent) || under(up)); };
  return [...list, ...[...live.values()].filter(k => k.program?.agent && k.parent && !listed.has(k.address) && !loading.has(machineOf(k.address)) && (out(k) || !under(k))).map(k => ({
    address: k.address, status: kidStatus(k) ?? "idle", pane: null, tab: null, space: null, space_name: null, tab_name: null, title: k.title,
    program: k.program, seq: 0, pinned: Boolean(k.labels?.["herdr.pinned"]), focused: k.address === shown,
  }))];
}

// A helper's status as its row draws it.
const kidStatus = k => { const s = shownStatus(k); return s === "error" ? "blocked" : s === "done" ? "idle" : s; };

// Each listed agent's helper rows, nested: { terminal, status, depth } per helper, where
// depth is how many helpers sit above it. A sub-agent with a pane has its own row, so
// it isn't repeated under its parent.
export function helperTrees(list, all, shownAs = (_k, status) => status) {
  const statusOf = k => shownAs(k, kidStatus(k));
  const listed = new Set(list.map(a => a.address));
  const families = new Map();
  for (const k of all) {
    if (!k.parent || k.state !== "live" || listed.has(k.address)) continue;
    if (!families.has(k.parent)) families.set(k.parent, []);
    families.get(k.parent).push(k);
  }
  // Needs you first, then working, waiting and idle, so a helper that needs you is on top.
  const tree = (parent, depth = 0) => [...(families.get(parent) ?? [])]
    .sort((x, y) => urgency(statusOf(y)) - urgency(statusOf(x)))
    .flatMap(k => [{ terminal: k, status: statusOf(k), depth }, ...tree(k.address, depth + 1)]);
  return new Map(list.map(a => [a.address, tree(a.address)]));
}

const STATUS_LINE_PX = 18;
// The name starts this far in, after the icon and its gap, and the status lines up with it.
const GAP = 8, INDENT_PX = ICON + GAP;
// How full it is shows from here on, when it's worth acting on. The card has it at any time.
const FULL_FROM = 75;
// Under this much room the words need the whole line, so the steps wait for the card.
const STEPS_FROM_PX = 130, STEPS_BESIDE_PX = 230;
// The pin that takes the context's place on hover: its icon and 2px around it.
const PIN_PX = ICON + 4;
// Each agent's detail: its own name (`ownName`), else its own title, else the tab
// someone named (one carrying only the program's name counts as unnamed), and an
// automatic tab number only where two rows in one space would otherwise read the
// same. Reads spaces() once.
function labelsFor(list, ownName) {
  const sps = spaces();
  const tabs = new Map();
  for (const s of sps) s.tabs.forEach((tab, i) => tabs.set(tab.id, { tab, at: i }));
  const namedTab = a => {
    const tab = tabs.get(a.tab)?.tab;
    return tab?.named && tab.name !== a.program?.name ? tab.name : null;
  };
  // An unnamed tab's name is its position label, like "2"; a tab someone named
  // after the program gets its position instead, so two of them still differ.
  const tabNumber = a => {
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
    if (entry.detail === null && seen.get(entry.key) > 1) entry.detail = tabNumber(entry.agent);
  }
  return labels;
}

function durationWords(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return h === 1 ? "1 hour" : `${h} hours`;
  const d = Math.floor(h / 24);
  return d === 1 ? "1 day" : `${d} days`;
}

// How a card's head puts it, before its age.
const STATE_SAYS = { blocked: "Needs you", wrong: "Went wrong", working: "Working", waiting: "Waiting", done: "Finished", idle: "Idle" };

const activity = k => (typeof k?.report === "string" ? k.report : k?.report?.msg) || null;

// "Fable · medium" from the model and effort labels the dotfiles status line
// publishes (the OpenCode plugin too); either part drops out when unknown.
function modelLine(k) {
  const raw = k?.labels?.model;
  // Claude names like "Fable 5.2" read as the family; anything else shows as given.
  const family = raw?.match(/fable|opus|sonnet|haiku/i)?.[0].toLowerCase();
  const model = family ? family[0].toUpperCase() + family.slice(1) : raw;
  return [model, k?.labels?.effort].filter(Boolean).join(" · ") || null;
}

// The context the dotfiles status line publishes, like "12% 126K/1M", as its percent once it's worth a look;
// amber past the soft ceiling, `ctxhigh`.
// HQ's card always has it, with a bar, since a full HQ is what stops everything else.
function contextMeter(t, k, always = false) {
  const l = k?.labels ?? {}, ctx = l.ctxhigh || l.ctx, [, pct] = /^(\d+)% \S+\/\S+$/.exec(ctx ?? "") ?? [];
  if (!ctx || (!always && !l.ctxhigh && !(Number(pct) >= FULL_FROM))) return null;
  return h_flex().id(`ctx-${k.address}`).gap(GAP).flex_none().items_center().text_color(l.ctxhigh ? amberText(t) : t.muted)
    .when(always && Boolean(pct), el => el.child(fullBar(t, { percent: Number(pct), high: Boolean(l.ctxhigh), width: 22 }))).child(pct ? figures(`${pct}%`, TEXT) : ctx);
}

// The states of its work whose CI run is worth looking into: one still going, and one that didn't pass.
const RUNS = new Set(["running", "failed", "stopped"]);

const open = a => a.pane ? run("pane.focus", { pane: a.pane }) : run("terminal.peek", { terminal: a.address });

const helperName = k => k.name || k.template || k.program?.name || k.address;

function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
    : image(program.icon).size(size).flex_none();
}

// Its state's mark (shared/work-states.js), in a slot as wide for all of them. Idle draws nothing in it, so the
// name doesn't move when it changes.
function mark(t, status) {
  return h_flex().w(14).h(18).flex_none().items_center().justify_center().children([stateMark(t, status === "done" ? "shipped" : status)].filter(Boolean));
}

// Agent address -> helpers folded (true) or shown (false), as the person last chose. Read fresh
// each time: several copies of this mod share the store, and none may write over another's click.
function helperChoices() {
  try {
    const value = JSON.parse(localStorage.getItem("helpers.folded") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const saveHelperChoices = choices => localStorage.setItem("helpers.folded", JSON.stringify(choices));

// Until the person chooses, the layout's option decides; a helper that needs you always shows.
function helpersFolded(address, kids, choices) {
  const forced = kids.some(k => k.status === "blocked");
  return { forced, folded: (choices[address] ?? layoutOptions().helpers === "folded") && !forced };
}

// A helper that runs an ordinary program, like a shell, and reports nothing: not an agent.
const isPlain = k => Boolean(k.program) && !k.program.agent && !k.status;

// The Agents heading's count: every agent, helpers included whether or not they're folded,
// the same in both views. A folded parent's fold chip still counts its helpers, and a status
// section counts them, so the heading never reads fewer than a section under it.
export function agentCount(list, all) {
  let count = list.length;
  for (const kids of helperTrees(list, all).values()) count += kids.filter(({ terminal: k }) => !isPlain(k)).length;
  return count;
}

// The addresses of the agents that need you, helpers included: one for each Needs you mark. A helper
// that needs you is never folded away, so each of these shows its mark.
export function needingYou(list, all) {
  const helpers = [...helperTrees(list, all).values()].flat().filter(k => k.status === "blocked").map(k => k.terminal.address);
  return [...list.filter(a => a.status === "blocked").map(a => a.address), ...helpers];
}
export const needsYouCount = (list, all) => needingYou(list, all).length;

export class AgentList {
  constructor(cx, persist) {
    this.persist = persist;
    this.workingOpen = localStorage.getItem("working.open") !== "false";
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    this.folded = new Set();
    this.pendingPins = new Map();
    this.writingPins = new Set();
    this.restoringPins = new Set();
    try { this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}"); }
    catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    this.cards = new HoverCards();
    this.work = null; // whose work is whose (work.js), set by the view before each draw
    this.git = {}; // folder -> { branch, added, removed }, the pipeline's (pipeline.js), set by the view before each draw
    this.width = Infinity; // the sidebar's, set by the view before each draw

    if (persist) cx.timer.every(30000, cx => { if (window()?.visible && listedAgents().length) cx.notify(); });
  }

  restorePins(all) {
    const stored = localStorage.getItem("agents.pendingPins");
    if (!stored) return;
    let pins;
    try { pins = JSON.parse(stored); } catch { return; }
    if (!Array.isArray(pins) || !pins.length) return;

    const live = new Map(all.filter(terminal => terminal.state === "live").map(terminal => [terminal.address, terminal]));
    // The core's label is the confirmation, even if the write was sent earlier.
    const pending = pins.filter(address => {
      if (typeof address !== "string" || !address) return false;
      const terminal = live.get(address);
      if (!terminal || terminal.labels?.["herdr.pinned"]) {
        this.restoringPins.delete(address);
        return !terminal;
      }
      if (!this.restoringPins.has(address)) {
        this.restoringPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length !== pins.length) localStorage.setItem("agents.pendingPins", JSON.stringify(pending));
  }

  togglePin(agent, cx) {
    const request = this.pendingPins.get(agent.address);
    this.writePin(agent.address, !(request?.visible ? request.pinned : agent.pinned), cx);
  }

  writePin(address, pinned, cx) {
    const request = { pinned, accepted: false, visible: true };
    this.pendingPins.set(address, request);
    this.hovered = null;
    cx.notify();
    // The feedback can expire while an older request still holds up this one.
    cx.timer.after(4000, cx => {
      if (this.pendingPins.get(address) !== request) return;
      request.visible = false;
      if (request.accepted) this.pendingPins.delete(address);
      cx.notify();
    });

    // Use the same core label as terminal.pin, with a result we can check.
    // Serialize clicks on one row so a slow pin cannot overwrite a newer unpin.
    if (this.writingPins.has(address)) return;
    this.writingPins.add(address);
    cx.spawn(async cx => {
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
          cx.notify();
          break;
        }
      } finally {
        this.writingPins.delete(address);
      }
    });
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const status = a.status === "done" ? "idle" : a.status;
      const previous = this.changed[a.address];
      if ((previous?.s ?? previous?.status) === status) continue;
      this.changed[a.address] = { s: status, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const addresses = new Set(list.map(a => a.address));
    for (const [address, entry] of Object.entries(this.changed)) {
      if (!addresses.has(address) && now - entry.at > 30 * 86400000) {
        delete this.changed[address];
      }
    }
    // A fold outlives its agent only as long as the agent's age record does.
    if (this.persist) {
      const choices = helperChoices();
      const stale = Object.keys(choices).filter(a => !addresses.has(a) && !(a in this.changed));
      if (stale.length) { for (const a of stale) delete choices[a]; saveHelperChoices(choices); }
    }
    if (this.persist) localStorage.setItem("agents.changed", JSON.stringify(this.changed));
  }

  isHq(a) { return isHq(this.byAddr.get(a.address)); }

  // One that stopped with its work in trouble, like a failed CI run, isn't finished, and one whose CI or review is
  // still going, or that's approved and not merged, waits.
  shownAs(k, status) {
    if (!this.work || (status !== "done" && status !== "idle")) return status;
    const { row, wrong } = this.work.of(k);
    return wrong ? "wrong" : ["running", "open", "approved"].includes(row?.state) ? "waiting" : status;
  }
  // Its mark: work that's live keeps its check once the session rests.
  marked(k, status) { const steps = status === "idle" && this.work?.of(k).steps; return steps && isShipped(steps) ? "shipped" : status; }

  // Work it stopped partway through, like commits to push: nothing to act on, and nothing to hide.
  underWay(k) { const row = this.work?.of(k).row; return Boolean(row) && !(row.state === "passed" && row.main); }

  // What it says it's doing, after the question you sent back to it, while it's on that.
  says(k, status) {
    // At rest, where its work stands is newer than what it said last.
    const row = status === "wrong" || (status === "waiting" && !waitingOnly(k)) ? this.work?.of(k).row : null;
    if (row) return row.state === "running" ? "Waiting on CI" : wordsOf(row);
    const says = (status === "waiting" && waitingOn(k)) || activity(k), ids = status !== "blocked" && (this.redone?.get(k?.address) ?? this.redone?.get(k?.name || k?.labels?.["tc.agent"]));
    return ids ? [["Reworking", ids.length ? ids.join(", ") : "your question"].join(" "), says].filter(Boolean).join(" · ") : says;
  }

  // The line under the name: what the agent says it's doing, or last said, or what went wrong; failing that
  // where it runs, and failing both, its model and effort. The six steps sit at its end, while its work is known.
  // Null with nothing to say, so the row is its name line alone. `room`: how wide it is.
  status(t, k, status, { room, where = null, focused = false }) {
    const g = (k?.parent && this.git[k.cwd]) || {}, id = k?.address ?? "none", work = this.work?.of(k) ?? {};
    const counts = [g.added && div().flex_none().text_color(greenText(t)).child(figures(g.added, TEXT)), g.removed && div().flex_none().text_color(t.ansi1).child(figures(g.removed, TEXT))].filter(Boolean);
    // The line counts follow the branch as they do on a space row; a tab or space after them takes a dot.
    // A branch cuts at the start: they share a long prefix like tommyxchow/ and differ at the end.
    const git = [g.branch && div().min_w(0).truncate().text_ellipsis_start().child(g.branch), counts.length && h_flex().id(`lines-${id}`).flex_none().gap(4).children(counts)].filter(Boolean);
    const place = [...git, where && git.length && div().flex_none().child("·"), where && div().min_w(0).truncate().child(where)].filter(Boolean);
    const says = this.says(k, status), model = !says && !place.length ? modelLine(k) : null;
    // On a narrow sidebar what needs you or went wrong is said whole before its steps are drawn.
    const tight = room < STEPS_BESIDE_PX && (status === "blocked" || status === "wrong") && says && textPx(says, TEXT) > room - STEP_BAR_PX - GAP;
    const steps = work.steps && room >= STEPS_FROM_PX && !tight ? stepBar(t, id, work.steps, this.work.color(t, status, work)) : null;
    if (!says && !model && !place.length && !steps) return null;
    const words = says || model;
    return h_flex().id(`status-${id}`).flex_none().h(STATUS_LINE_PX).line_height(`${STATUS_LINE_PX}px`).gap(GAP).items_center()
      .text_color(status === "blocked" && says ? t.ansi9 : status === "wrong" ? stateColor(t, "wrong") : says || focused ? t.muted : t.dim)
      .child(h_flex().flex_1().min_w(0).gap(5).items_center().children(words ? [div().min_w(0).truncate().child(words)] : place))
      .when(Boolean(steps), el => el.child(steps));
  }

  // A row with the card that resting on it opens.
  carded(t, k, row, { name, status, since = null }) {
    if (!k || !this.work) return row;
    const facts = () => this.work.facts(t, k, { name, status, model: modelLine(k), says: STATE_SAYS[status], age: since == null ? null : durationWords(since), icon: appIcon(k.program, ICON, t), opened: this.cards.openingOf(`agent-${k.address}`) }, this.cx);
    return this.cards.card(`agent-${k.address}`, t, row, () => agentCard(t, facts()), { beside: true });
  }

  // The end of a name line: how full it is, which gives its place to `over` (the pin) on hover, in a slot
  // that keeps the pin's room either way, so the name doesn't move.
  contextSlot(t, k, over = null, always = false) {
    return h_flex().id(`context-slot-${k?.address ?? "none"}`).min_w(PIN_PX).flex_none().justify_end().items_center().children([over ?? contextMeter(t, k, always)].filter(Boolean));
  }

  row(t, a, { detail, tab }, members, now, byPriority, folded, forced) {
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      saveHelperChoices({ ...helperChoices(), [a.address]: !folded });
      cx.notify();
    };
    const since = now - this.changed[a.address].at;
    const machine = machineOf(a.address);
    const pic = appIcon(a.program, ICON, t);
    const lead = this.isHq(a), full = byPriority || a.pinned || lead;
    const k = this.byAddr.get(a.address);
    const title = detail || a.program?.name || a.tab_name;
    // Without a space header above (priority, pinned), the space goes on the second
    // line, after a named tab so a narrow sidebar cuts the space first.
    const where = [tab !== title && tab, full && a.space_name !== title && a.space_name].filter(Boolean).join(" · ");
    const helperStatus = members.reduce((top, kid) => urgency(kid.status) > urgency(top) ? kid.status : top, null);
    const hovered = this.hovered === a.address;
    const indent = pic ? INDENT_PX : 0;
    // 32: the row's padding and the list's, 8 on each side.
    const status = this.status(t, k, a.status, { room: this.width - 32 - indent, where, focused: a.focused });
    const pin = () => div().id(`pin-${a.address}`).p(2).rounded(4).flex_none().text_color(t.dim).cursor_pointer()
      .map(lights(t, `pin-${a.address}`, { radius: 4 })).hover(s => s.text_color(t.foreground))
      .tooltip(a.pinned ? "Unpin" : "Pin to the top")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.togglePin(a, cx);
      })
      .child(svg(`mods/workspace-chrome/${a.pinned ? "pin-off" : "pin"}.svg`).size(ICON));
    const row = v_flex().id(`agent-${a.address}`).px(8).pt(7).pb(8).gap(1).rounded(RADIUS).flex_none()
      .when(lead, el => el.bg(t.hover).py(10).mb(4).rounded(CARD_RADIUS))
      .when(a.focused, el => el.bg(t.selected))
      .map(lights(t, `agent-${a.address}`, { radius: lead ? CARD_RADIUS : RADIUS, ...(a.focused ? { color: NO_FILL } : lead ? more(t) : {}) })).cursor_pointer()
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => open(a))
      .child(h_flex().h(20).gap(GAP).items_center()
        .when(Boolean(pic), el => el.child(div().id(`agent-icon-${a.address}`).flex_none().child(pic)
          .when(members.length > 0 && !forced, icon => icon.on_click(toggle))))
        .child(div().min_w(0).truncate().when(!members.length, el => el.flex_1()).when(lead, el => el.font_semibold()).text_color(a.status === "idle" && !a.focused && !lead ? t.muted : t.foreground).child(title))
        .when(Boolean(machine), el => el.child(div().id(`machine-${a.address}`).max_w(Math.round(this.width / 5)).flex_none().truncate().text_color(t.dim).child(machine)))
        .when(members.length > 0, el => el.child(h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
          .text_color(folded ? statusText(t, helperStatus) ?? t.dim : t.dim)
          // A forced-open fold keeps the button's box, so its chevron lines up with the others.
          .h(18).px(3).rounded(4)
          .when(!forced, btn => btn.cursor_pointer()
            .map(lights(t, `helper-fold-${a.address}`, { radius: 4 })).hover(s => s.text_color(t.foreground))
            .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
          .child(swap(`helper-arrow-${a.address}`, !folded, `mods/workspace-chrome/chevron-right.svg`, `mods/workspace-chrome/chevron-down.svg`))
          .when(folded, btn => btn.child(figures(members.length, TEXT)))))
        // The fold sits beside the name, so the free width comes after it.
        .when(members.length > 0, el => el.child(div().flex_1()))
        .child(this.contextSlot(t, k, hovered && !lead ? pin() : null, lead))
        .child(mark(t, this.marked(k, a.status)).id(`mark-${a.address}`)))
      .when(Boolean(status), el => el.child(div().pl(indent).child(status)))
      .when(lead && this.work?.shipped > 0, el => el.child(h_flex().id("hq-shipped").h(STATUS_LINE_PX).mt(6).pl(indent).gap(6).items_center().text_color(t.muted)
        .child(stateMark(t, "shipped")).child(figures(`${this.work.shipped} shipped today`, TEXT))));
    return this.carded(t, k, row, { name: title, status: a.status, since });
  }

  // A helper row: its icon sits under its parent's name, one step in per level. Past two
  // steps it goes no further, so a deep one still has room for words.
  subRow(t, parent, { terminal: k, status, depth }, shown, listed, byPriority) {
    const pic = appIcon(k.program, ICON, t);
    const on = k.address === shown;
    const left = 8 + INDENT_PX * (1 + Math.min(depth, 2)), indent = pic ? INDENT_PX : 0;
    // 24: the row's 8 on the right, and the list's 8 on each side.
    const room = this.width - 24 - left - indent;
    const plain = isPlain(k), says = plain ? null : this.status(t, k, status, { room, focused: on });
    const row = v_flex().id(`helper-${parent}-${k.address}`).pl(left).pr(8).pt(7).pb(8).gap(1).rounded(RADIUS).flex_none()
      .when(on, el => el.bg(t.selected)).map(lights(t, `helper-${parent}-${k.address}`, { color: on ? NO_FILL : t.hover })).cursor_pointer()
      .on_click(() => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }))
      .child(h_flex().h(20).gap(GAP).items_center()
        .when(Boolean(pic), el => el.child(div().w(ICON).flex_none().child(pic)))
        .child(div().flex_1().min_w(0).truncate().text_color((status === "idle" || plain) && !on ? t.muted : t.foreground).child(helperName(k)))
        // With no context or mark to come, the name has the whole line.
        .when(!plain, el => el.child(this.contextSlot(t, k)).child(mark(t, this.marked(k, status)))))
      .when(Boolean(says), el => el.child(div().pl(indent).child(says)));
    return plain ? row : this.carded(t, k, row, { name: helperName(k), status });
  }

  // One agent on the folded sidebar: its icon and mark, in a fixed cell centered in the rail,
  // which is wider where window buttons sit above it. The tooltip says what its row would.
  // `shows` is its mark, which can be a helper's it has folded away.
  railCell(t, id, pic, status, shows, on, title, k, open, height = 26) {
    const says = this.says(k, status);
    return h_flex().flex_none().justify_center().child(h_flex().id(id).w(36).h(height).px(1).gap(3)
      .rounded(6).flex_none().items_center().cursor_pointer().when(on, el => el.bg(t.selected)).map(lights(t, id, { radius: 6, color: on ? NO_FILL : t.hover }))
      .tooltip(says ? `${title}: ${says}` : title).on_click(open)
      .child(h_flex().flex_1().min_w(0).justify_end().child(pic))
      .child(mark(t, shows)));
  }

  // Every agent with a row as it's shown now, and the helpers of each.
  current(all) {
    this.redone = beingRedone();
    this.byAddr = new Map(all.map(k => [k.address, k]));
    const found = listedAgents(all);
    this.work?.look(new Set([...helperTrees(found, all)].flatMap(([address, kids]) => [address, ...kids.map(kid => kid.terminal.address)])));
    const list = found.map(agent => {
      // Herdr counts a background command as work; a session out of its turn only waits.
      if (agent.status === "working" && waitingOnly(this.byAddr.get(agent.address))) agent = { ...agent, status: "waiting" };
      agent = { ...agent, status: this.shownAs(this.byAddr.get(agent.address), agent.status) };
      const request = this.pendingPins.get(agent.address);
      if (!request?.visible) return agent;
      if (request.accepted && agent.pinned === request.pinned) {
        this.pendingPins.delete(agent.address);
        return agent;
      }
      return { ...agent, pinned: request.pinned };
    });
    return { list, helpers: helperTrees(list, all, (k, state) => this.shownAs(k, state)) };
  }

  // What the Home page shows of them (shared/home-data.js), worst first. What HQ started counts in either view,
  // and any other helper is on its parent's work.
  forHome() {
    const { list, helpers } = this.current(terminals()), titles = labelsFor(list, a => this.ownName(a));
    const own = list.filter(a => !this.isHq(a)).map(a => ({ address: a.address, status: a.status, name: titles.get(a.address).detail || a.program?.name || a.tab_name }));
    const hqs = list.filter(a => this.isHq(a)).flatMap(a => helpers.get(a.address)).filter(({ terminal: k, depth }) => !depth && !isPlain(k)).map(({ terminal: k, status }) => ({ address: k.address, status, name: helperName(k) }));
    return [...own, ...hqs].map(({ address, status, name }) => {
      const k = this.byAddr.get(address), work = this.work?.of(k) ?? {}, state = this.marked(k, status), { icon, tint } = k?.program ?? {};
      return { address, name, app: icon ? { icon, tint: Boolean(tint) } : null, state: state === "done" && work.steps && isShipped(work.steps) ? "shipped" : state, since: this.changed[address]?.at ?? null, says: this.says(k, status)?.replace(/\s+/g, " ") ?? null,
        task: this.work?.task(work) ?? null, steps: work.steps ?? null, wrong: Boolean(work.wrong),
        folder: k?.cwd ?? null, born: k?.created_ms ?? 0, plan: work.plan?.path ?? null, run: work.row?.url && RUNS.has(work.row.state) ? work.row.url : null, going: work.row?.state === "running",
        model: modelLine(k), ...(k && this.work ? this.work.more(k, work) : { work: [], context: null, did: [] }) };
    }).sort((a, b) => urgency(b.state) - urgency(a.state) || (b.since ?? 0) - (a.since ?? 0));
  }

  // For the tab bar (home.js): the marks it can't work out from what Herdr knows.
  tabMarks() {
    const { list } = this.current(terminals());
    return Object.fromEntries(list.filter(a => a.pane).map(a => [a.address, this.marked(this.byAddr.get(a.address), a.status)]).filter(([, state]) => ["wrong", "waiting", "shipped"].includes(state)));
  }

  // The agent's own name wins over its tab's: two sessions sharing a tab would otherwise read the same.
  ownName(a) { const k = this.byAddr.get(a.address); return k?.name || k?.labels?.["tc.agent"] || null; }

  rows(t, rail, cx = null) {
    const all = terminals();
    this.cx = cx;
    if (this.persist) this.restorePins(all);
    const { list, helpers } = this.current(all), listed = new Map(list.map(a => [a.address, a.status]));
    const status = a => [a.status, ...helpers.get(a.address).map(k => k.status)]
      .reduce((top, next) => urgency(next) > urgency(top) ? next : top, null);
    const now = Date.now();
    this.track(list, now);
    const top = list.map(a => ({ agent: a, state: status(a) }));
    const byPriority = !groupedBySpace();
    if (byPriority) top.sort((a, b) => urgency(b.state) - urgency(a.state)
      || this.changed[b.agent.address].at - this.changed[a.agent.address].at
      || b.agent.seq - a.agent.seq);
    // HQ leads without being pinned, since everything else is what it's running.
    const hq = top.filter(item => this.isHq(item.agent)), others = top.filter(item => !this.isHq(item.agent));
    const leads = [...hq, ...others.filter(item => item.agent.pinned)], rest = others.filter(item => !item.agent.pinned);

    const ordered = [...leads, ...rest];
    // Keys move between panes, so one without a pane isn't in the order.
    setAgentOrder(ordered.filter(({ agent }) => agent.pane).map(({ agent }) => agent.address));
    const titles = labelsFor(ordered.map(({ agent }) => agent), a => this.ownName(a));
    const shown = focused()?.agent;
    // HQ and pinned agents lead with no heading over them: their place says it, and so does the pin on hover.
    const choices = helperChoices();
    const foldedOf = a => helpersFolded(a.address, helpers.get(a.address), choices);
    if (rail) return ordered.flatMap(({ agent: a, state }, i) => {
      const kids = helpers.get(a.address), { folded } = foldedOf(a);
      const title = titles.get(a.address).detail || a.program?.name || a.tab_name;
      return [
        // Helpers folded away are still in its mark, the most urgent of them all.
        this.railCell(t, `agent-${a.address}`, appIcon(a.program, ICON, t) ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1)), a.status, folded && state !== a.status ? state : this.marked(this.byAddr.get(a.address), a.status), a.focused,
          title, this.byAddr.get(a.address), () => open(a)),
        // A shell's icon with no mark would say nothing here.
        ...(folded ? [] : kids.filter(({ terminal: k }) => k.program?.icon && !isPlain(k)).map(({ terminal: k, status }) =>
          this.railCell(t, `helper-${a.address}-${k.address}`, h_flex().w(ICON).justify_center().child(appIcon(k.program, 11, t)), status, this.marked(k, status), k.address === shown,
            helperName(k), k, () => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }), 24))),
      ];
    });

    const groups = leads.length ? [{ id: "leads", members: leads }] : [];
    for (const item of rest) {
      const { agent, state } = item;
      const section = state ?? "idle";
      const id = byPriority ? `status-${section}` : `space-${agent.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
      else groups.push({ id, label: byPriority ? sections[section] : agent.space_name ?? "No space", members: [item], state: byPriority ? section : null });
    }
    return groups.flatMap(({ id, label, members, state }) => {
      const idle = state === "idle", working = state === "working";
      const rowsOf = ({ agent: a }) => {
        const kids = helpers.get(a.address);
        const { forced, folded } = foldedOf(a);
        return [this.row(t, a, titles.get(a.address), kids, now, byPriority, folded, forced),
          ...(folded ? [] : kids.map(k => this.subRow(t, a.address, k, shown, listed, byPriority)))];
      };
      if (id === "leads") return members.flatMap(rowsOf);
      const open = idle ? this.idleOpen : working ? this.workingOpen : !this.folded.has(id);
      const toggle = (_e, cx) => {
        if (idle) {
          this.idleOpen = !open;
          if (this.persist) localStorage.setItem("idle.open", String(this.idleOpen));
        } else if (working) {
          this.workingOpen = !open;
          if (this.persist) localStorage.setItem("working.open", String(this.workingOpen));
        } else if (open) this.folded.add(id);
        else this.folded.delete(id);
        cx.notify();
      };
      const top = members.reduce((top, { agent }) => urgency(agent.status) > urgency(top) ? agent.status : top, null);
      // A status section counts the agents in its state, helpers included, folded or not, so
      // "Needs you 2" means two Needs you marks; a space counts every agent in it.
      const inState = a => (a.status === state ? 1 : 0) + helpers.get(a.address).filter(k => k.status === state).length;
      const count = members.reduce((n, { agent: a }) => n + (state ? inState(a) : 1 + helpers.get(a.address).filter(k => !isPlain(k.terminal)).length), 0);
      const header = h_flex().id(`agent-section-${id}`).mt(GROUP_TOP).h(GROUP_H).px(8).gap(6).flex_none().items_center().rounded(RADIUS).map(lights(t, `agent-section-${id}`))
        .text_color(t.dim).child(div().font_medium().truncate().child(label))
        // Quiet, since the rows' marks have the color. Only a count of what's yours to act on takes it.
        .when(byPriority || !open, el => el.child(div().text_color(state === "blocked" || state === "wrong" ? statusText(t, state) : t.dim).child(figures(count, TEXT))))
        .cursor_pointer()
        .on_click(toggle)
        .child(div().flex_1())
        .when(!open && (working || (!byPriority && top && top !== "idle")), el => el.child(mark(t, working ? "working" : top)))
        .when(!open || idle, el => el.child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(ICON).text_color(t.dim)));
      if (working && !open) {
        // A row's padding, icon and gap, so the names start where theirs do.
        const nameOf = a => titles.get(a.address).detail || a.program?.name || a.tab_name;
        const names = members.map(({ agent: a }) => nameOf(a)).join(", ");
        // The line is cut short and leaves helpers out, so its tooltip names everyone in the section.
        const everyone = members.flatMap(({ agent: a }) => [nameOf(a), ...helpers.get(a.address).map(({ terminal: k }) => helperName(k))]);
        return [header, h_flex().id("agent-section-working-names").h(20).pl(8 + INDENT_PX).pr(8).flex_none().items_center()
          .text_color(t.muted).rounded(RADIUS).map(lights(t, "agent-section-working-names")).cursor_pointer()
          .tooltip(`Show the working agents: ${everyone.join(", ")}`).on_click(toggle)
          .child(div().min_w(0).truncate().child(names))];
      }
      // Closed, Idle still shows the ones with work under way, so none of it is out of sight.
      const kept = idle && !open ? members.filter(({ agent: a }) => [this.byAddr.get(a.address), ...helpers.get(a.address).map(kid => kid.terminal)].some(k => this.underWay(k))) : [];
      return [header, ...(open ? members : kept).flatMap(rowsOf)];
    });
  }
}
