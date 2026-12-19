// Agents in grouped or priority views; parents take their most urgent sub-agent's place.
//
// Modified by tc from Herdr's sheet-side (version in mod.json), under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). tc's changes:
// - A row is a name line and up to two status lines, as tall as its words (Herdr's is one line).
//   The name line ends with the agent's context as a fill bar and percent, amber past the
//   soft ceiling, and its mark; how long it has been in that state is the mark's tooltip
//   (Herdr prints the age). On hover the pin takes the context's
//   place, in a slot as wide, so the name doesn't move.
// - The status sits under the name, in the same size: a paneless worker's PR badge (a passing
//   default-branch CI badge is left off, since it says nothing about the worker), then what
//   the agent reports it's doing, or last did, red when it waits on you; with no report,
//   where it runs (a named tab, the space when no space header is above, or a paneless
//   worker's branch and uncommitted lines, since it has no space row of its own); and failing
//   those, the model and effort, like "Fable · medium".
// - A helper has the same row, its icon under its parent's name, one step in per level,
//   with no tree lines. One that is a plain program, like a shell, takes the name line alone.
// - Pinned agents lead the list with no heading.
// - On the folded sidebar each helper gets a smaller icon and mark under its parent's, a parent
//   with its helpers folded away shows their most urgent mark, and tooltips say what the row would.
// - Text, rows, corners and icons take the sizes our mods share (shared/look.js). Red and amber
//   words are the theme's brighter ones (ansi9, ansi11), which read better in light mode.
// - An agent with no pane whose parent has closed has a row of its own, since it's under nobody.
// - A helper that runs an ordinary program and reports nothing isn't counted as an agent.
// - The context percent, line counts, section counts and the helper fold's count draw
//   tabular digits (shared/figures.js), so a ticking number's digits hold still.
// - The compact "!" chip takes the other marks' 14px and a forced-open helper fold keeps
//   the button's box, so contexts and fold chevrons line up down the list (Herdr's shift
//   2 and 5px on those rows).
// - A row leads with the agent's own name (its terminal name or `tc.agent` label),
//   else its own title, else a named tab, rather than the space (Herdr's priority
//   view leads with the space); two rows in one space that would read the same get
//   their tab number.
// - A sub-agent with a row of its own isn't repeated under its parent; the rest are
//   sorted needs you, working, waiting, idle. A status section counts the agents in its state,
//   helpers included whether or not they're folded (Herdr counts top-level agents), so
//   "Needs you 2" means two Needs you marks; a space counts all of its own.
// - Idle draws no mark, in a slot of Herdr's width (Tommy's choice in 37d5f71).
// - A session out of its turn that only waits on a background shell command, like HQ's
//   wait or a CI watch, draws a still, muted clock under Waiting, between
//   Working and Idle, and its status says what it waits on (shared/waiting.js).
//   Herdr spins it, since Claude Code still reports it working.
// - In the priority view, Working folds like Idle, though it starts open, into its header (the
//   working mark and a chevron) plus one line naming its agents, lined up with the
//   row names, so busy agents cost two lines instead of a row each. Its choice is
//   kept in storage as working.open, and the line's tooltip names everyone in it,
//   helpers included.
// - An OpenCode row's title drops OpenCode's leading "OC | ", since its icon says so.
// - Tooltips in plain words for the context, the age, the badge, the line counts,
//   and a status cut short.
// - Workers' git answers are kept in storage, so a new copy of the list draws the
//   badge on its first frame and looks again at once.
// - A worker's branch cuts at the start, keeping the end that differs.
// The scroll-edge fades are in main.js.

import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, focused, spaces, machines, hc, run, shared, setAgentOrder, window, layoutOptions, exec } from "herdr";
import { amberText, badgeScript, badgeColor, badgeTip, warn } from "./tc.js";
import { ownTitle } from "./shared/titles.js";
import { figures } from "./shared/figures.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { twoLines } from "./lines.js";
import { shownStatus, waitingMark, waitingOn, waitingOnly } from "./shared/waiting.js";

const rank = { blocked: 4, done: 3, working: 2, waiting: 1.5, idle: 1 };
const urgency = status => rank[status] ?? 0;
// A status's color as text: the brighter red and the darker amber, which read at this size.
const statusText = (t, status) => ({ blocked: t.ansi9, working: amberText(t) })[status] ?? t[status];
const sections = { blocked: "Needs you", done: "Done", working: "Working", waiting: "Waiting", idle: "Idle" };
export const groupedBySpace = () => shared("agents.sort") === "grouped";

// Null for this computer.
const machineOf = address => address.includes("/") ? address.split("/")[0] : null;

// Every agent with a row of its own: Herdr's, then those with no pane that would otherwise be
// under nobody, since no agent above them has a row: the parent closed, or quit to a shell. One's `done` is idle, as a helper's is, since with no
// pane nothing marks it as seen; a click peeks at it.
export function listedAgents(all = terminals()) {
  const list = agents(), listed = new Set(list.map(a => a.address));
  // A machine has no panes here until its layout is read, so all its workers would look left behind.
  const loading = new Set(machines().filter(m => m.layout === "loading").map(m => m.name));
  const live = new Map(all.filter(k => k.state === "live").map(k => [k.address, k])), shown = focused()?.agent;
  // An agent with a parent has a row itself or sits under one, so the look up stops there.
  const under = k => { const up = live.get(k.parent); return Boolean(up) && (listed.has(up.address) || Boolean(up.program?.agent && up.parent) || under(up)); };
  return [...list, ...[...live.values()].filter(k => k.program?.agent && k.parent && !listed.has(k.address) && !loading.has(machineOf(k.address)) && !under(k)).map(k => ({
    address: k.address, status: kidStatus(k), pane: null, tab: null, space: null, space_name: null, tab_name: null, title: k.title,
    program: k.program, seq: 0, pinned: Boolean(k.labels?.["herdr.pinned"]), focused: k.address === shown,
  }))];
}

// A helper's status as its row draws it.
const kidStatus = k => { const s = shownStatus(k); return s === "error" ? "blocked" : s === "done" ? "idle" : s; };

// Each listed agent's helper rows, nested: { terminal, status, depth } per helper, where
// depth is how many helpers sit above it. A sub-agent with a pane has its own row, so
// it isn't repeated under its parent.
export function helperTrees(list, all) {
  const listed = new Set(list.map(a => a.address));
  const families = new Map();
  for (const k of all) {
    if (!k.parent || k.state !== "live" || listed.has(k.address)) continue;
    if (!families.has(k.parent)) families.set(k.parent, []);
    families.get(k.parent).push(k);
  }
  // Needs you first, then working, waiting and idle, so a helper that needs you is on top.
  const tree = (parent, depth = 0) => [...(families.get(parent) ?? [])]
    .sort((x, y) => urgency(kidStatus(y)) - urgency(kidStatus(x)))
    .flatMap(k => [{ terminal: k, status: kidStatus(k), depth }, ...tree(k.address, depth + 1)]);
  return new Map(list.map(a => [a.address, tree(a.address)]));
}

// Up to two of these under the name: at the sidebar's usual width they hold about a hundred
// letters, which fits most of what agents report, and a longer one is whole in the tooltip.
const STATUS_LINE_PX = 18;
// The name starts this far in, after the icon and its gap, and the status lines up with it.
const GAP = 8, INDENT_PX = ICON + GAP;
// The context's fill bar, and the slot its percent sits in, wide enough for "100%".
const CTX_BAR_PX = 18;
const CTX_PCT_PX = 37;
// Under this sidebar width the bar goes and the percent stays: with both, a helper's name
// would have room for about six letters.
const CTX_BAR_FROM_PX = 240;
// There the percent's slot fits two digits, so a name keeps the room; "100%" runs a little over.
const CTX_TIGHT_PX = 28;
// Under this one the percent goes too, until it's past the soft ceiling: the name would have
// room for about one letter.
const CTX_FROM_PX = 200;
// The pin that takes the context's place on hover: its icon and 2px around it.
const PIN_PX = ICON + 4;
// The workers' git is looked at this often, and whenever one settles.
const GIT_EVERY_MS = 90_000;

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

// The age's tooltip, like "Working for 3 min" or "Finished 2 hours ago". Done and
// idle share one age (see track), so a done agent's reads from when it stopped.
function ageTip(status, ms) {
  const span = durationWords(ms);
  if (status === "done") return `Finished ${span} ago`;
  const state = { working: "Working", waiting: "Waiting in the background", blocked: "Waiting on you", idle: "Idle" }[status] ?? "Like this";
  return `${state} for ${span}`;
}

// About how wide UI text draws: 0.55em a character is the UI font's average.
const textPx = text => text.length * TEXT * 0.55;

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

// The context the dotfiles status line publishes, like "12% 126K/1M", as a small
// fill bar and the percent, with the token counts in its tooltip; amber once it's
// `ctxhigh`, past the soft ceiling.
function contextMeter(t, k, bar, on) {
  const l = k?.labels ?? {};
  const ctx = l.ctxhigh || l.ctx;
  if (!ctx) return null;
  const color = l.ctxhigh ? amberText(t) : on ? t.muted : t.dim; // Dim is hard to read on the selected row.
  const [, pct, used, size] = ctx.match(/^(\d+)% (\S+)\/(\S+)$/) ?? [];
  if (!pct) return div().flex_none().text_color(color).child(ctx);
  const fill = Math.round((CTX_BAR_PX * Math.min(Number(pct), 100)) / 100);
  return h_flex().id(`ctx-${k.address}`).flex_none().gap(4).items_center().text_color(color)
    .tooltip(`Context ${pct}% full, ${used} of ${size} tokens`)
    .when(bar, el => el.child(div().w(CTX_BAR_PX).h(4).rounded(2).bg(t.input).child(div().w(fill).h_full().rounded(2).bg(l.ctxhigh ? t.ansi3 : color))))
    .child(h_flex().when(bar, el => el.w(CTX_PCT_PX)).when(!bar, el => el.min_w(CTX_TIGHT_PX)).flex_none().justify_end().child(figures(`${pct}%`, TEXT)));
}

// Folders of live paneless workers on this computer: the only rows that show git,
// since an agent with a pane has its space's row for that. Another machine's would need `on`.
const gitFolders = (all = terminals()) => [...new Set(all
  .filter(k => k.state === "live" && k.cwd && k.parent && !k.address.includes("/"))
  .map(k => k.cwd))];

// What the badge script last said per worker folder, kept so a new copy of the list
// draws it on its first frame. The last hundred folders, so old ones don't pile up.
function remembered() {
  try {
    const value = JSON.parse(localStorage.getItem("agents.git") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const recent = answers => Object.fromEntries(Object.entries(answers).slice(-100));

const open = a => a.pane ? run("pane.focus", { pane: a.pane }) : run("terminal.peek", { terminal: a.address });

const helperName = k => k.name || k.template || k.program?.name || k.address;

function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
    : image(program.icon).size(size).flex_none();
}

function mark(t, status, compact = false) {
  // The compact chip takes the slot's 14px, so the age beside it ends where every other row's does.
  if (status === "blocked") return h_flex().h(18).when(compact, el => el.w(14)).when(!compact, el => el.px(6)).flex_none().items_center().justify_center().rounded(5)
    .bg(t.blocked + "26").text_color(t.ansi9).text_size(TEXT).font_semibold().child(compact ? "!" : "Needs you");
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900));
  if (status === "waiting") return slot.child(waitingMark(t));
  // Idle draws nothing in the same slot, so the name doesn't move when it changes.
  return status === "done" ? slot.child(div().size(7).rounded_full().bg(t.done)) : slot;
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

// How many agents need you, helpers included: one for each Needs you mark. A helper that
// needs you is never folded away, so each of these shows its mark.
export function needsYouCount(list, all) {
  let count = list.filter(a => a.status === "blocked").length;
  for (const kids of helperTrees(list, all).values()) count += kids.filter(k => k.status === "blocked").length;
  return count;
}

export class AgentList {
  constructor(cx, persist) {
    this.persist = persist;
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    this.workingOpen = localStorage.getItem("working.open") !== "false";
    this.folded = new Set();
    this.pendingPins = new Map();
    this.writingPins = new Set();
    this.restoringPins = new Set();
    try { this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}"); }
    catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    this.git = remembered(); // worker folder -> { branch, pr, added, removed }
    this.width = Infinity; // the sidebar's, set by the view before each draw

    if (persist) cx.timer.every(30000, cx => { if (window()?.visible && listedAgents().length) cx.notify(); });
    if (persist) cx.timer.every(GIT_EVERY_MS, cx => { if (window()?.visible) this.refreshGit(cx); });
    // Remembered answers draw at once, and are looked at again right away.
    if (persist) this.refreshGit(cx);
  }

  // Each worker folder's branch, badge and uncommitted lines. A folder outside git,
  // or a branch with no PR, simply shows less.
  refreshGit(cx) {
    // Asked again mid-run (a worker settled): run once more after, rather than drop it.
    if (this.refreshing) {
      this.again = true;
      return;
    }
    this.refreshing = true;
    this.again = false;
    const folders = gitFolders();
    // Known until its lookup lands, so draws meanwhile don't see it as new and ask again.
    for (const cwd of folders) this.git[cwd] ??= {};
    cx.spawn(async cx => {
      // finally: one bad folder must not leave refreshing stuck and stop every later refresh.
      try {
        // In parallel, so one folder whose gh call hangs (offline) doesn't hold up the rest.
        await Promise.all(folders.map(async cwd => {
          const values = await this.lookup(cwd);
          // gh signed out or offline: keep the last badge, but take the new counts.
          if (values) this.git[cwd] = { ...values, pr: values.error ? this.git[cwd]?.pr ?? null : values.pr };
        }));
        if (this.persist) localStorage.setItem("agents.git", JSON.stringify(recent(this.git)));
      } finally {
        this.refreshing = false;
        if (this.again) this.refreshGit(cx);
        cx.notify();
      }
    });
  }

  // { branch, pr, added, removed, error? } from the badge script, or null when it can't run.
  async lookup(cwd) {
    const r = await exec("node", [badgeScript(), cwd]).catch(err => warn("node badge.mjs", err));
    if (!r) return null;
    if (r.code !== 0) return warn(`badge.mjs in ${cwd}`, r.stderr.trim());
    try {
      const values = JSON.parse(r.stdout);
      if (values.error) warn(`PR badge in ${cwd}`, values.error);
      return values;
    } catch (err) {
      return warn(`badge.mjs output in ${cwd}`, err);
    }
  }

  // A worker that just started, or just finished a turn (a commit, a pushed PR),
  // or a folder not looked at yet, shouldn't wait for the next timer.
  gitDue(all, cx) {
    if (!this.persist) return;
    // A worker settles when its turn ends, and again when the wait after it, like a CI watch, ends.
    const busy = s => s === "working" || s === "waiting";
    const settled = all.some(k => {
      const was = this.kidWas?.[k.address], now = shownStatus(k);
      return k.parent && ((was === "working" && now !== "working") || (was === "waiting" && !busy(now)));
    });
    this.kidWas = Object.fromEntries(all.filter(k => k.parent).map(k => [k.address, shownStatus(k)]));
    if (settled || gitFolders(all).some(cwd => !(cwd in this.git))) this.refreshGit(cx);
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

  // The line or two under the name: what the agent says it's doing, or last said, after a
  // worker's PR badge; failing that where it runs, and failing both, its model and effort.
  // Null with nothing to say, so the row is its name line alone. `room`: how wide they are.
  status(t, k, status, { room, where = null, focused = false }) {
    const g = (k?.parent && this.git[k.cwd]) || {};
    const id = k?.address ?? "none";
    const counts = [g.added && div().flex_none().text_color(t.ansi2).child(figures(g.added, TEXT)), g.removed && div().flex_none().text_color(t.ansi1).child(figures(g.removed, TEXT))].filter(Boolean);
    const changed = [g.added && `${g.added.slice(1)} added`, g.removed && `${g.removed.slice(1)} removed`].filter(Boolean).join(", ");
    // The line counts follow the branch as they do on a space row; a tab or space after them takes a dot.
    // A branch cuts at the start: they share a long prefix like tommyxchow/ and differ at the end.
    const git = [g.branch && div().min_w(0).truncate().text_ellipsis_start().child(g.branch),
      counts.length && h_flex().id(`lines-${id}`).flex_none().gap(4).tooltip(`Not committed yet: ${changed} lines`).children(counts)].filter(Boolean);
    const place = [...git, where && git.length && div().flex_none().child("·"), where && div().min_w(0).truncate().child(where)].filter(Boolean);
    const says = status === "waiting" ? waitingOn(k) : activity(k);
    // A passing default branch says nothing about this worker; a red or running one still shows.
    const pr = g.pr && g.pr !== "CI ✓" ? g.pr : null;
    // The badge leads the first line and keeps its width, so only the sentence gives way.
    const badge = pr ? div().id(`badge-${id}`).flex_none().text_color(badgeColor(t, pr)).tooltip(badgeTip(pr)).child(pr) : null;
    const model = !says && !place.length ? modelLine(k) : null;
    const said = says && twoLines(says, TEXT, room, badge ? textPx(pr) + 5 : 0);
    const leads = said ? [badge, said.first] : [badge, model, ...place];
    if (!leads.some(Boolean)) return null;
    const line = children => h_flex().h(STATUS_LINE_PX).gap(5).items_center().children(children.filter(Boolean));
    const text = words => Boolean(words) && div().min_w(0).truncate().child(words);
    return v_flex().id(`status-${id}`).flex_none().line_height(`${STATUS_LINE_PX}px`)
      .text_color(says && status === "blocked" ? t.ansi9 : says || focused ? t.muted : t.dim)
      .when(Boolean(said?.cut), el => el.tooltip(says))
      .child(line(said ? [badge, text(said.first)] : [badge, ...(model ? [text(model)] : place)]))
      .when(Boolean(said?.rest), el => el.child(line([text(said.rest)])));
  }

  // The end of a name line: the context, which gives its place to `over` (the pin) on hover,
  // in a slot as wide either way, so the name doesn't move.
  // `pins`: a pin can take the place, so a slot with no percent still keeps its room.
  contextSlot(t, k, { over = null, pins = false, on = false }) {
    const high = k?.labels?.ctxhigh, bar = this.width >= CTX_BAR_FROM_PX, quiet = this.width < CTX_FROM_PX && !high;
    const percent = /^\d{3}/.test(high || k?.labels?.ctx) ? CTX_PCT_PX : CTX_TIGHT_PX;
    return h_flex().id(`context-slot-${k?.address ?? "none"}`).min_w(bar ? CTX_PCT_PX + CTX_BAR_PX + 4 : quiet ? (pins ? PIN_PX : 0) : percent).flex_none().justify_end().items_center()
      .children([over ?? (!quiet && contextMeter(t, k, bar, on))].filter(Boolean));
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
    const full = byPriority || a.pinned;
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
      .hover(s => s.bg(t.hover).text_color(t.foreground))
      .tooltip(a.pinned ? "Unpin" : "Pin to the top")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.togglePin(a, cx);
      })
      .child(svg(`mods/workspace-chrome/${a.pinned ? "pin-off" : "pin"}.svg`).size(ICON));
    return v_flex().id(`agent-${a.address}`).px(8).pt(7).pb(8).gap(1).rounded(RADIUS).flex_none()
      .when(a.focused, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip([a.space_name, detail, machine].filter(Boolean).join(" · "))
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => open(a))
      .child(h_flex().h(20).gap(GAP).items_center()
        .when(Boolean(pic), el => el.child(div().id(`agent-icon-${a.address}`).flex_none().child(pic)
          .when(members.length > 0 && !forced, icon => icon.on_click(toggle))))
        .child(div().min_w(0).truncate().when(!members.length, el => el.flex_1()).text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).child(title))
        .when(Boolean(machine), el => el.child(div().id(`machine-${a.address}`).max_w(Math.round(this.width / 5)).flex_none().truncate().text_color(t.dim).child(machine)))
        .when(members.length > 0, el => el.child(h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
          .text_color(folded ? statusText(t, helperStatus) ?? t.dim : t.dim)
          // A forced-open fold keeps the button's box, so its chevron lines up with the others.
          .h(18).px(3).rounded(4)
          .when(!forced, btn => btn.cursor_pointer()
            .hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(ICON))
          .when(folded, btn => btn.child(figures(members.length, TEXT)))))
        // The fold sits beside the name, so the free width comes after it.
        .when(members.length > 0, el => el.child(div().flex_1()))
        .child(this.contextSlot(t, k, { over: hovered ? pin() : null, pins: true, on: a.focused }))
        .child(mark(t, a.status, byPriority && !a.pinned).id(`mark-${a.address}`).tooltip(ageTip(a.status, since))))
      .when(Boolean(status), el => el.child(div().pl(indent).child(status)));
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
    return v_flex().id(`helper-${parent}-${k.address}`).pl(left).pr(8).pt(7).pb(8).gap(1).rounded(RADIUS).flex_none()
      .when(on, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }))
      .child(h_flex().h(20).gap(GAP).items_center()
        .when(Boolean(pic), el => el.child(div().w(ICON).flex_none().child(pic)))
        .child(div().flex_1().min_w(0).truncate().text_color((status === "idle" || plain) && !on ? t.muted : t.foreground).child(helperName(k)))
        // With no context or mark to come, the name has the whole line.
        .when(!plain, el => el.child(this.contextSlot(t, k, { on })).child(mark(t, status, byPriority))))
      .when(Boolean(says), el => el.child(div().pl(indent).child(says)));
  }

  // One agent on the folded sidebar: its icon and mark, in a fixed cell centered in the rail,
  // which is wider where window buttons sit above it. The tooltip says what its row would.
  railCell(t, id, pic, status, on, title, k, open, height = 26) {
    const says = status === "waiting" ? waitingOn(k) : activity(k);
    return h_flex().flex_none().justify_center().child(h_flex().id(id).w(36).h(height).px(1).gap(3)
      .rounded(6).flex_none().items_center().cursor_pointer().when(on, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
      .tooltip(says ? `${title}: ${says}` : title).on_click(open)
      .child(h_flex().flex_1().min_w(0).justify_end().child(pic))
      .child(mark(t, status, true)));
  }

  // cx: the view's, so a worker that settled starts its git lookup from the draw.
  rows(t, rail, cx) {
    const all = terminals();
    if (this.persist) this.restorePins(all);
    this.byAddr = new Map(all.map(k => [k.address, k]));
    const list = listedAgents(all).map(agent => {
      // Herdr counts a background command as work; a session out of its turn only waits.
      if (agent.status === "working" && waitingOnly(this.byAddr.get(agent.address))) agent = { ...agent, status: "waiting" };
      const request = this.pendingPins.get(agent.address);
      if (!request?.visible) return agent;
      if (request.accepted && agent.pinned === request.pinned) {
        this.pendingPins.delete(agent.address);
        return agent;
      }
      return { ...agent, pinned: request.pinned };
    });
    const listed = new Map(list.map(a => [a.address, a.status]));
    if (cx) this.gitDue(all, cx);
    const helpers = helperTrees(list, all);
    const status = a => [a.status, ...helpers.get(a.address).map(k => k.status)]
      .reduce((top, next) => urgency(next) > urgency(top) ? next : top, null);
    const now = Date.now();
    this.track(list, now);
    const top = list.map(a => ({ agent: a, state: status(a) }));
    const byPriority = !groupedBySpace();
    if (byPriority) top.sort((a, b) => urgency(b.state) - urgency(a.state)
      || this.changed[b.agent.address].at - this.changed[a.agent.address].at
      || b.agent.seq - a.agent.seq);
    const pinned = top.filter(item => item.agent.pinned);
    const rest = top.filter(item => !item.agent.pinned);

    const ordered = [...pinned, ...rest];
    // Keys move between panes, so one without a pane isn't in the order.
    setAgentOrder(ordered.filter(({ agent }) => agent.pane).map(({ agent }) => agent.address));
    // The agent's own name wins over its tab's: two sessions sharing a tab would otherwise read the same.
    const ownName = a => { const k = this.byAddr.get(a.address); return k?.name || k?.labels?.["tc.agent"] || null; };
    const titles = labelsFor(ordered.map(({ agent }) => agent), ownName);
    const shown = focused()?.agent;
    // Pinned agents lead with no heading over them: their place says it, and so does the pin on hover.
    const choices = helperChoices();
    const foldedOf = a => helpersFolded(a.address, helpers.get(a.address), choices);
    if (rail) return ordered.flatMap(({ agent: a, state }, i) => {
      const kids = helpers.get(a.address), { folded } = foldedOf(a);
      const title = titles.get(a.address).detail || a.program?.name || a.tab_name;
      return [
        // Helpers folded away are still in its mark, the most urgent of them all.
        this.railCell(t, `agent-${a.address}`, appIcon(a.program, ICON, t) ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1)), folded ? state : a.status, a.focused,
          title, this.byAddr.get(a.address), () => open(a)),
        // A shell's icon with no mark would say nothing here.
        ...(folded ? [] : kids.filter(({ terminal: k }) => k.program?.icon && !isPlain(k)).map(({ terminal: k, status }) =>
          this.railCell(t, `helper-${a.address}-${k.address}`, h_flex().w(ICON).justify_center().child(appIcon(k.program, 11, t)), status, k.address === shown,
            helperName(k), k, () => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }), 24))),
      ];
    });

    const groups = pinned.length ? [{ id: "pinned", members: pinned }] : [];
    for (const item of rest) {
      const { agent, state } = item;
      const section = state ?? "idle";
      const id = byPriority ? `status-${section}` : `space-${agent.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
      else groups.push({ id, label: byPriority ? sections[section] : agent.space_name ?? "No space", members: [item], state: byPriority ? section : null });
    }
    return groups.flatMap(({ id, label, members, state }) => {
      const idle = state === "idle";
      // state is set only in the priority view, where Working folds like Idle.
      const working = state === "working";
      const rowsOf = ({ agent: a }) => {
        const kids = helpers.get(a.address);
        const { forced, folded } = foldedOf(a);
        return [this.row(t, a, titles.get(a.address), kids, now, byPriority, folded, forced),
          ...(folded ? [] : kids.map(k => this.subRow(t, a.address, k, shown, listed, byPriority)))];
      };
      if (id === "pinned") return members.flatMap(rowsOf);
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
      const header = h_flex().id(`agent-section-${id}`).mt(4).h(ROW).px(8).gap(GAP).flex_none().items_center()
        .text_color(idle ? t.muted : statusText(t, state) ?? t.dim).child(div().font_medium().truncate().child(label))
        .when(byPriority || !open, el => el.child(div().text_color(t.dim).child(figures(count, TEXT))))
        .rounded(RADIUS).hover(s => s.bg(t.hover)).cursor_pointer()
        .on_click(toggle)
        .child(div().flex_1())
        .when(!open && (working || (!byPriority && top && top !== "idle")), el => el.child(mark(t, working ? "working" : top, true)))
        .when(!open || idle || working, el => el.child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(ICON).text_color(t.dim)));
      if (working && !open) {
        // A row's padding, icon and gap, so the names start where theirs do.
        const nameOf = a => titles.get(a.address).detail || a.program?.name || a.tab_name;
        const names = members.map(({ agent: a }) => nameOf(a)).join(", ");
        // The line is cut short and leaves helpers out, so its tooltip names everyone in the section.
        const everyone = members.flatMap(({ agent: a }) => [nameOf(a), ...helpers.get(a.address).map(({ terminal: k }) => helperName(k))]);
        return [header, h_flex().id("agent-section-working-names").h(20).pl(8 + INDENT_PX).pr(8).flex_none().items_center()
          .text_color(t.muted).rounded(RADIUS).hover(s => s.bg(t.hover)).cursor_pointer()
          .tooltip(`Show the working agents: ${everyone.join(", ")}`).on_click(toggle)
          .child(div().min_w(0).truncate().child(names))];
      }
      return [header, ...(open ? members.flatMap(rowsOf) : [])];
    });
  }
}
