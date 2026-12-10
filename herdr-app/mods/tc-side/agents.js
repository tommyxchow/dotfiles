// Agents in grouped or priority views; parents take their most urgent sub-agent's place.
//
// Modified by tc from Herdr's sheet-side (version in mod.json), under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). The first line of a row is
// Herdr's (icon, name, helper fold, age or pin on hover, mark); tc's changes:
// - The age, the helper fold's count and the status section headers are 11px, not
//   Herdr's 11.5, which draws 1px above the 13px name; a row has 1px of bottom
//   padding, so its lines start on a whole pixel and the age lands on the name's baseline.
// - Every row is two lines of fixed height (48px, a helper's 44px, Herdr's 4px step
//   between them), so a row never changes height and nothing below it moves when an
//   agent starts, stops or its data lands late. The second line starts under the
//   name and leads with a paneless worker's PR badge (a passing default-branch CI
//   badge is left off, since it says nothing about the worker), then says what the
//   agent reports it's doing while it works or waits on you, otherwise where it runs
//   (a named tab, the space when no space header is above, or a paneless worker's
//   branch and uncommitted lines, since it has no space row of its own), and failing
//   all of those, the model and effort, like "Fable · medium". Its right end is the
//   agent's context as a fill bar and percent, orange past the soft ceiling. It is
//   11px, the panels' note size, which shares the 13px name's baseline (Herdr's 11.5 sits
//   1px high); a step brighter on the focused row.
// - The age and the pin share one right-aligned slot of fixed width, so the name
//   doesn't re-truncate on hover or when "9m" turns "10m" (Herdr's swap changes width).
//   The age, context percent, line counts, section counts and the helper fold's count
//   draw tabular digits (shared/figures.js), so a ticking number's digits hold still.
// - The compact "!" chip takes the other marks' 14px and a forced-open helper fold keeps
//   the button's box, so ages and fold chevrons line up down the list (Herdr's shift
//   2 and 5px on those rows).
// - A row leads with the agent's own name (its terminal name or `tc.agent` label),
//   else its own title, else a named tab, rather than the space (Herdr's priority
//   view leads with the space); two rows in one space that would read the same get
//   their tab number.
// - A sub-agent with a row of its own isn't repeated under its parent; the rest are
//   sorted needs you, working, waiting, idle. A status section counts the agents in its state,
//   helpers included whether or not they're folded (Herdr counts top-level agents), so
//   "Needs you 2" means two Needs you marks; Pinned and a space count all of theirs.
// - Idle draws no mark, in a slot of Herdr's width (Tommy's choice in 37d5f71).
// - A session out of its turn that only waits on a background shell command, like HQ's
//   wait or a CI watch, draws a still, muted clock under Waiting, between
//   Working and Idle, and its second line says what it waits on (shared/waiting.js).
//   Herdr spins it, since Claude Code still reports it working.
// - In the priority view, Working folds like Idle, by default, into its header (the
//   working mark and a chevron) plus one line naming its agents, lined up with the
//   row names, so busy agents cost two lines instead of a row each. Its choice is
//   kept in storage as working.open, and the line's tooltip names everyone in it,
//   helpers included.
// - An OpenCode row's title drops OpenCode's leading "OC | ", since its icon says so.
// - Tooltips in plain words for the context, the age, the badge, the line counts,
//   and a status sentence likely cut short.
// - Workers' git answers are kept in storage, so a new copy of the list draws the
//   badge on its first frame and looks again at once.
// - A worker's branch cuts at the start, keeping the end that differs.
// The scroll-edge fades are in main.js.

import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, focused, spaces, hc, run, shared, setAgentOrder, window, layoutOptions, exec } from "herdr";
import { badgeScript, badgeColor, badgeTip, warn } from "./tc.js";
import { ownTitle } from "./shared/titles.js";
import { figures } from "./shared/figures.js";
import { shownStatus, waitingMark, waitingOn, waitingOnly } from "./shared/waiting.js";

const rank = { blocked: 4, done: 3, working: 2, waiting: 1.5, idle: 1 };
const urgency = status => rank[status] ?? 0;
const sections = { blocked: "Needs you", done: "Done", working: "Working", waiting: "Waiting", idle: "Idle" };
export const groupedBySpace = () => shared("agents.sort") === "grouped";

// Each listed agent's helper rows, nested: { terminal, status, lines } per helper, where
// lines are the tree marks drawn before it. A sub-agent with a pane has its own row, so
// it isn't repeated under its parent.
export function helperTrees(list, all) {
  const listed = new Set(list.map(a => a.address));
  const families = new Map();
  for (const k of all) {
    if (!k.parent || k.state !== "live" || listed.has(k.address)) continue;
    if (!families.has(k.parent)) families.set(k.parent, []);
    families.get(k.parent).push(k);
  }
  const kidStatus = k => { const s = shownStatus(k); return s === "error" ? "blocked" : s === "done" ? "idle" : s; };
  const tree = (parent, lead = []) => {
    // Needs you first, then working, waiting and idle, so a helper that needs you is on top.
    const members = [...(families.get(parent) ?? [])].sort((x, y) => urgency(kidStatus(y)) - urgency(kidStatus(x)));
    return members.flatMap((k, i) => {
      const last = i === members.length - 1;
      return [{ terminal: k, status: kidStatus(k), lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"])];
    });
  };
  return new Map(list.map(a => [a.address, tree(a.address)]));
}

// Fixed heights: a row's two lines, and a helper's, Herdr's 4px shorter.
const ROW_PX = 48;
const HELPER_PX = 44;
// The right-aligned slot the age and the pin share: wide enough for "59m" at 11px.
const AGE_SLOT_PX = 26;
// The context's fill bar, and the slot its percent sits in, wide enough for "100%".
const CTX_BAR_PX = 18;
const CTX_PCT_PX = 30;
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

function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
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

// About how wide a line of UI text draws: 0.55em a character is the UI font's
// average, close enough to tell whether a line likely got cut.
const textPx = (text, size) => text.length * size * 0.55;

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
// fill bar and the percent, with the token counts in its tooltip; orange once it's
// `ctxhigh`, past the soft ceiling.
function contextMeter(t, k) {
  const l = k?.labels ?? {};
  const ctx = l.ctxhigh || l.ctx;
  if (!ctx) return null;
  const color = l.ctxhigh ? t.ansi3 : t.dim;
  const [, pct, used, size] = ctx.match(/^(\d+)% (\S+)\/(\S+)$/) ?? [];
  if (!pct) return div().flex_none().text_color(color).child(ctx);
  const fill = Math.round((CTX_BAR_PX * Math.min(Number(pct), 100)) / 100);
  return h_flex().id(`ctx-${k.address}`).flex_none().gap(4).items_center().text_color(color)
    .tooltip(`Context ${pct}% full, ${used} of ${size} tokens`)
    .child(div().w(CTX_BAR_PX).h(4).rounded(2).bg(t.input).child(div().w(fill).h_full().rounded(2).bg(color)))
    .child(h_flex().w(CTX_PCT_PX).flex_none().justify_end().child(figures(`${pct}%`, 11)));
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
    .bg(t.blocked + "26").text_color(t.blocked).text_size(10.5).font_semibold().child(compact ? "!" : "Needs you");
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

// The Agents heading's count: every agent, helpers included whether or not they're folded,
// the same in both views. A folded parent's fold chip still counts its helpers, and a status
// section counts them, so the heading never reads fewer than a section under it.
export function agentCount(list, all) {
  let count = list.length;
  for (const kids of helperTrees(list, all).values()) count += kids.length;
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
    this.workingOpen = localStorage.getItem("working.open") === "true";
    this.folded = new Set();
    this.pendingPins = new Map();
    this.writingPins = new Set();
    this.restoringPins = new Set();
    try { this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}"); }
    catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    this.git = remembered(); // worker folder -> { branch, pr, added, removed }
    this.width = Infinity; // the sidebar's, set by the view before each draw

    if (persist) cx.timer.every(30000, cx => { if (window()?.visible && agents().length) cx.notify(); });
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

  // The second line, under the name. Its left end leads with a worker's PR badge, then
  // says what the agent is doing while it works or waits on you, otherwise where it
  // runs, and failing both, its model and effort. Its right end is the context. Every
  // row has this line even when it says nothing, so no row changes height.
  // `indent`: where the name starts; `room`: the line's width, for the cut tooltip.
  second(t, k, status, { indent, room, where = null, focused = false }) {
    const g = (k?.parent && this.git[k.cwd]) || {};
    const id = k?.address ?? "none";
    const counts = [g.added && div().flex_none().text_color(t.ansi2).child(figures(g.added, 11)), g.removed && div().flex_none().text_color(t.ansi1).child(figures(g.removed, 11))].filter(Boolean);
    const changed = [g.added && `${g.added.slice(1)} added`, g.removed && `${g.removed.slice(1)} removed`].filter(Boolean).join(", ");
    // The line counts follow the branch as they do on a space row; a tab or space after them takes a dot.
    // A branch cuts at the start: they share a long prefix like tommyxchow/ and differ at the end.
    const git = [g.branch && div().min_w(0).truncate().text_ellipsis_start().child(g.branch),
      counts.length && h_flex().id(`lines-${id}`).flex_none().gap(4).tooltip(`Not committed yet: ${changed} lines`).children(counts)].filter(Boolean);
    const place = [...git, where && git.length && div().flex_none().child("·"), where && div().min_w(0).truncate().child(where)].filter(Boolean);
    const doing = status === "working" || status === "blocked" ? activity(k) : status === "waiting" ? waitingOn(k) : null;
    const model = !doing && !place.length ? modelLine(k) : null;
    // A passing default branch says nothing about this worker; a red or running one still shows.
    const pr = g.pr && g.pr !== "CI ✓" ? g.pr : null;
    // The badge leads the line and keeps its width, so only the sentence truncates.
    const badge = pr ? div().id(`badge-${id}`).flex_none().text_color(badgeColor(t, pr)).tooltip(badgeTip(pr)).child(pr) : null;
    const ctx = contextMeter(t, k);
    const left = room - indent - (pr ? textPx(pr, 11) + 5 : 0) - (ctx ? CTX_BAR_PX + 4 + CTX_PCT_PX + 8 : 0);
    const sentence = doing
      ? [div().id(`doing-${id}`).min_w(0).truncate().text_color(status === "blocked" ? t.blocked : t.muted)
        .when(textPx(doing, 11) > left, el => el.tooltip(doing)).child(doing)]
      : model
        ? [div().min_w(0).truncate().child(model)]
        : place;
    return h_flex().id(`second-${id}`).h(16).pl(indent).gap(8).items_center().text_size(11).text_color(focused ? t.muted : t.dim)
      .child(h_flex().flex_1().min_w(0).gap(5).items_center().children([badge, ...sentence].filter(Boolean)))
      .when(Boolean(ctx), el => el.child(ctx));
  }

  row(t, a, { detail, tab }, members, now, byPriority, folded, forced) {
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      saveHelperChoices({ ...helperChoices(), [a.address]: !folded });
      cx.notify();
    };
    const since = now - this.changed[a.address].at;
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const pic = appIcon(a.program, 15, t);
    const full = byPriority || a.pinned;
    const k = this.byAddr.get(a.address);
    const title = detail || a.program?.name || a.tab_name;
    // Without a space header above (priority, pinned), the space goes on the second
    // line, after a named tab so a narrow sidebar cuts the space first.
    const where = [tab !== title && tab, full && a.space_name !== title && a.space_name].filter(Boolean).join(" · ");
    const helperStatus = members.reduce((top, kid) => urgency(kid.status) > urgency(top) ? kid.status : top, null);
    const hovered = this.hovered === a.address;
    // 32: the row's padding and the list's, 8 on each side.
    const second = this.second(t, k, a.status, { indent: pic ? 22 : 0, room: this.width - 32, where, focused: a.focused });
    // pb(1): the lines' 37px would start half a pixel down in 48, where the 11px age
    // rounds a pixel above the 13px name; a whole-pixel start puts both on one baseline.
    return v_flex().id(`agent-${a.address}`).h(ROW_PX).px(8).pb(1).gap(1).rounded(7).flex_none().justify_center()
      .when(a.focused, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip([a.space_name, detail, machine].filter(Boolean).join(" · "))
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .child(h_flex().h(20).gap(7).items_center()
        .when(Boolean(pic), el => el.child(div().id(`agent-icon-${a.address}`).flex_none().child(pic)
          .when(members.length > 0 && !forced, icon => icon.on_click(toggle))))
        .child(div().flex_1().min_w(0).truncate().text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).child(title))
        .when(Boolean(machine), el => el.child(div().text_size(10.5).text_color(t.dim).child(machine)))
        .when(members.length > 0, el => el.child(h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
          .text_size(11).text_color(folded ? t[helperStatus] ?? t.dim : t.dim)
          // A forced-open fold keeps the button's box, so its chevron lines up with the others.
          .h(18).px(3).rounded(4)
          .when(!forced, btn => btn.cursor_pointer()
            .hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11))
          .when(folded, btn => btn.child(figures(members.length, 11)))))
        // One slot for the age and, on hover, the pin, so neither moves the name.
        .child(h_flex().id(`age-${a.address}`).w(AGE_SLOT_PX).flex_none().justify_end().items_center()
          .when(hovered, el => el.child(
            div().id(`pin-${a.address}`).p(2).rounded(4).flex_none().text_color(t.dim).cursor_pointer()
              .hover(s => s.bg(t.hover).text_color(t.foreground))
              .tooltip(a.pinned ? "Unpin" : "Pin to the top")
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.togglePin(a, cx);
              })
              .child(svg(`mods/workspace-chrome/${a.pinned ? "pin-off" : "pin"}.svg`).size(13))))
          .when(!hovered, el => el.text_size(11).text_color(t.dim).tooltip(ageTip(a.status, since)).child(figures(age(since), 11))))
        .child(mark(t, a.status, byPriority && !a.pinned)))
      .child(second);
  }

  // A helper row: its tree lines run the row's full height, so they join the next row's.
  subRow(t, parent, { terminal: k, status, lines }, shown, listed, byPriority) {
    const pic = appIcon(k.program, 14, t);
    const on = k.address === shown;
    // 52: the row's pl(28) and pr(8), and the list's 8 on each side; each tree line takes 13.
    const room = this.width - 52 - lines.length * 13;
    // The elbow meets the middle of the name line: 4px of padding, then half of 20.
    const elbow = (HELPER_PX - 36) / 2 + 10;
    return h_flex().id(`helper-${parent}-${k.address}`).h(HELPER_PX).pl(28).pr(8).rounded(7).flex_none()
      .when(on, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }))
      .children(lines.map(line => div().relative().w(9).mr(4).h_full().flex_none()
        .when(line === "│" || line === "├", el => el.child(div().absolute().top(0).bottom(0).left(0).border_l(1.5).border_color(t.input)))
        .when(line === "└" || line === "├", el => el.child(div().absolute().top(-4).left(0).w(9).h(elbow + 4)
          .border_l(1.5).border_b(1.5).rounded_bl(6).border_color(t.input)))))
      .child(v_flex().flex_1().min_w(0).gap(0).justify_center()
        .child(h_flex().h(20).items_center()
          .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
          .child(div().flex_1().min_w(0).truncate().text_color(on ? t.foreground : t.muted).child(helperName(k)))
          .child(mark(t, status, byPriority)))
        .child(this.second(t, k, status, { indent: pic ? 22 : 0, room, focused: on })));
  }

  // cx: the view's, so a worker that settled starts its git lookup from the draw.
  rows(t, rail, cx) {
    const all = terminals();
    if (this.persist) this.restorePins(all);
    this.byAddr = new Map(all.map(k => [k.address, k]));
    const list = agents().map(agent => {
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
    setAgentOrder(ordered.map(({ agent }) => agent.address));
    // A fixed cell centered in the rail: the rail is wider where window buttons sit above it.
    if (rail) return ordered.map(({ agent: a }, i) => h_flex().flex_none().justify_center().child(h_flex().id(`agent-${a.address}`).w(36).h(26).px(1).gap(3)
      .rounded(6).flex_none().items_center().when(a.focused, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
      .tooltip(`${a.space_name} · ${a.tab_name}`).on_click(() => run("pane.focus", { pane: a.pane }))
      .child(h_flex().flex_1().min_w(0).justify_end().child(appIcon(a.program, 15, t) ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1))))
      .child(mark(t, a.status, true))));

    // The agent's own name wins over its tab's: two sessions sharing a tab would otherwise read the same.
    const ownName = a => { const k = this.byAddr.get(a.address); return k?.name || k?.labels?.["tc.agent"] || null; };
    const titles = labelsFor(ordered.map(({ agent }) => agent), ownName);
    const shown = focused()?.agent;
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", members: pinned }] : [];
    for (const item of rest) {
      const { agent, state } = item;
      const section = state ?? "idle";
      const id = byPriority ? `status-${section}` : `space-${agent.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
      else groups.push({ id, label: byPriority ? sections[section] : agent.space_name, members: [item], state: byPriority ? section : null });
    }
    const choices = helperChoices();
    const foldedOf = a => helpersFolded(a.address, helpers.get(a.address), choices);
    return groups.flatMap(({ id, label, members, state }) => {
      const idle = state === "idle";
      // state is set only in the priority view, where Working folds like Idle.
      const working = state === "working";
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
      // "Needs you 2" means two Needs you marks; Pinned and a space count every agent in them.
      const inState = a => (a.status === state ? 1 : 0) + helpers.get(a.address).filter(k => k.status === state).length;
      const count = members.reduce((n, { agent: a }) => n + (state ? inState(a) : 1 + helpers.get(a.address).length), 0);
      const header = h_flex().id(`agent-section-${id}`).mt(4).h(26).px(8).gap(7).flex_none().items_center().text_size(11)
        .text_color(idle ? t.muted : t[state] ?? t.dim).child(div().font_medium().truncate().child(label))
        .when(byPriority || !open, el => el.child(div().text_color(t.dim).child(figures(count, 11))))
        .rounded(7).hover(s => s.bg(t.hover)).cursor_pointer()
        .on_click(toggle)
        .child(div().flex_1())
        .when(!open && (working || (!byPriority && top && top !== "idle")), el => el.child(mark(t, working ? "working" : top, true)))
        .when(!open || idle || working, el => el.child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(13).text_color(t.dim)));
      if (working && !open) {
        // 30: a row's padding (8), icon (15) and gap (7), so the names start where theirs do.
        const nameOf = a => titles.get(a.address).detail || a.program?.name || a.tab_name;
        const names = members.map(({ agent: a }) => nameOf(a)).join(", ");
        // The line is cut short and leaves helpers out, so its tooltip names everyone in the section.
        const everyone = members.flatMap(({ agent: a }) => [nameOf(a), ...helpers.get(a.address).map(({ terminal: k }) => helperName(k))]);
        return [header, h_flex().id("agent-section-working-names").h(20).pl(30).pr(8).flex_none().items_center()
          .text_size(11).text_color(t.muted).rounded(7).hover(s => s.bg(t.hover)).cursor_pointer()
          .tooltip(`Show the working agents: ${everyone.join(", ")}`).on_click(toggle)
          .child(div().min_w(0).truncate().child(names))];
      }
      return [header, ...(open ? members.flatMap(({ agent: a }) => {
        const kids = helpers.get(a.address);
        const { forced, folded } = foldedOf(a);
        return [this.row(t, a, titles.get(a.address), kids, now, byPriority, folded, forced),
          ...(folded ? [] : kids.map(k => this.subRow(t, a.address, k, shown, listed, byPriority)))];
      }) : [])];
    });
  }
}
