// Agents in grouped or priority views; parents take their most urgent sub-agent's place.
//
// Modified by tc from Herdr's shipped `agents` mod (version in mod.json), under
// the Apache License 2.0 (herdr-app/LICENSE in the dotfiles repo). Changes:
// every row is two lines of fixed height, the name with its status, then one
// line that never comes and goes; that line leads with the worker's PR badge
// (a passing default-branch CI badge is left off, since it says nothing about
// the worker), then says what the agent reports it's doing while it works or
// waits on you, and otherwise where it runs (its tab and space, or a paneless
// hq worker's branch and uncommitted lines, since it has no space row of its
// own), and when it has neither, the model and effort the agent runs on, like
// "Fable · medium"; its right end keeps the agent's context as a fill bar and
// percent, and the time label, which drops first in a narrow sidebar; the
// focused row's second line a step brighter; a row leading with the agent's
// own title; a sub-agent with its own row not repeated under its parent, the
// rest sorted needs you, working, idle, and counted in their status section;
// idle shown as no mark at all; a row without a space header leading with the
// agent's own name; hover tooltips in plain words for the context, the time
// label, the badge, the line counts, and a status sentence likely cut short;
// the list's scroll edges fading into the panel; and text sizes on the tc
// panels' scale (rows 13px, headers and chips 12px, notes 11px). Not taken from
// upstream: a kept sub-agent keeping its own done (kidStatus and kidRank), since
// a sub-agent with a row of its own is never in the tree here.

import { View, div, image, svg, Background, PathBuilder } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { agents, terminals, focused, spaces, run, theme, shared, setShared, setAgentOrder, openOverlay, closeOverlay, props, window, layout, exec, appHome } from "herdr";

// The context the dotfiles status line publishes, like "12% 126K/1M", at the end
// of the line under a row's name as a small fill bar and the percent, with the
// token counts in its tooltip; orange once it's `ctxhigh` past the soft ceiling.
const CTX_BAR_PX = 18;
function ctxLabel(t, k) {
  const l = k?.labels ?? {};
  const ctx = l.ctxhigh || l.ctx;
  if (!ctx) return null;
  const color = l.ctxhigh ? t.ansi3 : t.dim;
  const [, pct, used, size] = ctx.match(/^(\d+)% (\S+)\/(\S+)$/) ?? [];
  if (!pct) return div().flex_none().text_size(11).text_color(color).child(ctx);
  const fill = Math.round((CTX_BAR_PX * Math.min(Number(pct), 100)) / 100);
  return h_flex().id(`ctx-${k.address}`).flex_none().gap(4).items_center().text_size(11).text_color(color)
    .tooltip(`Context ${pct}% full, ${used} of ${size} tokens`)
    .child(div().w(CTX_BAR_PX).h(4).rounded(2).bg(t.input).child(div().w(fill).h_full().rounded(2).bg(color)))
    .child(`${pct}%`);
}

const activity = (k) => (typeof k?.report === "string" ? k.report : k?.report?.msg) || null;

// "Fable · medium" from the model and effort labels the dotfiles status line
// publishes (the OpenCode plugin too); either part drops out when unknown.
function modelLine(k) {
  const raw = k?.labels?.model;
  // Claude names like "Fable 5.2" read as the family; anything else shows as given.
  const family = raw?.match(/fable|opus|sonnet|haiku/i)?.[0].toLowerCase();
  const model = family ? family[0].toUpperCase() + family.slice(1) : raw;
  return [model, k?.labels?.effort].filter(Boolean).join(" · ") || null;
}

// Folders of live paneless workers on this computer: the only rows that show
// git, since an agent with a pane has its space's row for that. Another
// machine's would need `on`.
const gitFolders = (all = terminals()) => [...new Set(all
  .filter((k) => k.state === "live" && k.cwd && k.parent && !k.address.includes("/"))
  .map((k) => k.cwd))];

const GIT_EVERY_MS = 90_000;

// The dotfiles badge script, linked into this folder by the dotfiles installer,
// so this mod and the spaces mod compute the same badge.
const badgeScript = () => `${appHome()}/mods/tc-agents/badge.mjs`;

// A badge's colors: red for a failed check or requested
// changes, orange while checks run, green once approved.
export function badgeColor(t, text) {
  if (/✗|changes/.test(text)) return t.ansi1;
  if (text.includes("◌")) return t.ansi3;
  if (text.includes("approved")) return t.ansi2;
  // Merged and closed are history, so they fade; an open PR or a CI result reads
  // a step brighter.
  if (/merged|closed/.test(text)) return t.dim;
  return t.muted;
}

// The badge in words for its tooltip: "#12 approved ✓" reads "Pull request #12:
// approved, CI passed", and "CI ✗" reads "Default branch: CI failed".
function badgeTip(text) {
  const ci = { "✓": "CI passed", "✗": "CI failed", "◌": "CI running" }[text.match(/[✓✗◌]/u)?.[0]];
  if (text.startsWith("CI")) return `Default branch: ${ci ?? "no CI"}`;
  const [, number, state] = text.match(/^#(\d+) (\w+)/) ?? [];
  if (!number) return text;
  const words = state === "changes" ? "changes requested" : state;
  return `Pull request #${number}: ${[words, ci].filter(Boolean).join(", ")}`;
}

// The list's scroll edges fade into the panel while more of it sits past them.
// `window` from "herdr" shadows the global one that paints.
const FADE_PX = 16;
const FADE_RECT = PathBuilder.fill().move_to(0, 0).line_to("100%", 0).line_to("100%", "100%").line_to(0, "100%").close().build();
// A stop's position is a fraction from 0 to 1, though the kit's types call it a percentage.
function fade(t, edge) {
  const toward = Background.linear_gradient(edge === "top" ? 180 : 0, Background.stop(t.chrome, 0), Background.stop(`${t.chrome}00`, 1));
  return div().absolute().left(0).right(0).h(FADE_PX).when(edge === "top", (el) => el.top(0)).when(edge === "bottom", (el) => el.bottom(0))
    .child(globalThis.window.paint_path(FADE_RECT, toward).size_full());
}
// Which edges have more past them, like "top bottom". The sizes are the last
// layout's, so a render after rows or height change reads them a frame late;
// a timer compares this against what was drawn and redraws on a change.
function fadeEdges(scroll) {
  const y = scroll.offset().y;
  const atEnd = y + scroll.viewport_size().height >= scroll.content_size().height - 1;
  return [y > 0 && "top", !atEnd && "bottom"].filter(Boolean).join(" ");
}
const FADE_CHECK_MS = 250;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// About how wide a line of UI text draws: 0.55em a character is the UI font's
// average, close enough to tell whether a line likely got cut.
const textPx = (text, size) => text.length * size * 0.55;

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
// layout() copies the whole window layout, so a render reads the width once (this.width).
const sidebarWidth = () => find(layout(), "sidebar")?.size?.px ?? Infinity;
const RAIL_MAX_PX = 160;
const narrow = () => sidebarWidth() < RAIL_MAX_PX;
// Below this width a row drops its time label, so the line under the name keeps room.
const TIME_MIN_PX = 190;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// Stops at an opening bracket or quote, so a title that starts with one ("[web] login") keeps it,
// and at an emoji ("🔴 login", "❤️ deploy"), except for known status marks.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

// The terminal's title when it names the work, like Claude Code's own session
// title; null when it only repeats the program, its terminal's address, a path,
// or user@host.
function ownTitle(raw, program, address) {
  const live = clean(raw);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((raw ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== address && live !== program?.name && !path && !live.includes("@") && live.toLowerCase() !== program?.key;
  return telling ? live : null;
}
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
const kidStatus = (k, listed) => {
  const s = listed.get(k.address) ?? k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};
const SORTS = [
  { id: "priority", label: "Priority", icon: "clock" },
  { id: "grouped", label: "Grouped by space", icon: "layers" },
];
const sortOf = () => SORTS.find((s) => s.id === shared("agents.sort")) ?? SORTS[0];
const SECTION = { 4: "Needs you", 3: "Done", 2: "Working", 1: "Idle" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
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

// The time label's tooltip, like "Working for 3 min" or "Finished 2 hours ago".
function timeTip(status, ms) {
  const span = durationWords(ms);
  if (status === "done") return `Finished ${span} ago`;
  const state = { working: "Working", blocked: "Waiting on you", idle: "Idle" }[status] ?? "Like this";
  return `${state} for ${span}`;
}

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

export default class Agents extends View {
  init(_props, cx) {
    if (props()?.sortMenu) return;
    this.folded = new Set();
    this.scroll = ScrollHandle.new();
    cx.timer.every(FADE_CHECK_MS, (cx) => { if (fadeEdges(this.scroll) !== this.fadesDrawn) cx.notify(); });
    // Each agent's last state and when it changed (ms), kept across restarts.
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    try { this.pendingPins = JSON.parse(localStorage.getItem("pins") ?? "[]"); } catch { this.pendingPins = []; }
    if (!Array.isArray(this.pendingPins)) this.pendingPins = [];
    if (!this.pendingPins.length) localStorage.removeItem("pins");
    this.migratingPins = new Set();
    this.git = {};
    cx.timer.every(30000, (cx) => cx.notify());
    cx.timer.every(GIT_EVERY_MS, (cx) => this.refreshGit(cx));
    this.refreshGit(cx);
  }

  // Each worker folder's branch, badge, and uncommitted lines.
  // A folder outside git, or a branch with no PR, simply shows less.
  refreshGit(cx) {
    // Asked again mid-run (a worker settled): run once more after, rather than drop it.
    if (this.refreshing) {
      this.again = true;
      return;
    }
    this.refreshing = true;
    this.again = false;
    const folders = gitFolders();
    // Pending until its lookup lands, so renders meanwhile don't see it as new and ask again.
    for (const cwd of folders) this.git[cwd] ??= {};
    cx.spawn(async (cx) => {
      // finally: one bad folder must not leave refreshing stuck and stop every later refresh.
      try {
        // In parallel, so one folder whose gh call hangs (offline) doesn't hold up the rest.
        await Promise.all(folders.map(async (cwd) => {
          this.git[cwd] = await this.lookup(cwd);
        }));
      } finally {
        this.refreshing = false;
        if (this.again) this.refreshGit(cx);
        cx.notify();
      }
    });
  }

  // { branch, pr, added, removed } from the badge script, or {} when it can't
  // run. Its `error` (gh signed out, offline) still leaves the counts.
  async lookup(cwd) {
    const r = await exec("node", [badgeScript(), cwd]).catch((err) => this.warn("node badge.mjs", err));
    if (!r) return {};
    if (r.code !== 0) {
      this.warn(`badge.mjs in ${cwd}`, r.stderr.trim());
      return {};
    }
    try {
      const values = JSON.parse(r.stdout);
      if (values.error) this.warn(`PR badge in ${cwd}`, values.error);
      return values;
    } catch (err) {
      this.warn(`badge.mjs output in ${cwd}`, err);
      return {};
    }
  }

  // Each distinct problem is logged once, not on every 90 s refresh.
  warn(what, err) {
    const line = `tc-agents: ${what}: ${err}`;
    this.warned ??= new Set();
    if (!this.warned.has(line)) console.log(line);
    this.warned.add(line);
    return null;
  }

  // The one line under a name. Its left end says what the agent is doing while
  // it works or waits on you, and otherwise where it runs: a worker's branch
  // and uncommitted lines, or a row's tab and space, and failing both, its
  // model and effort, which also fills a working report with no sentence yet.
  // Its right end keeps the worker's PR badge, the context and the age. Every row has exactly this
  // line, even when it has nothing to say, so a row never changes height and nothing below it moves when an
  // agent starts or stops. `rail` draws tree lines in front of a sub-agent's.
  extras(t, k, status, indent, rail = [], tail = {}) {
    const g = (k?.parent && this.git[k.cwd]) || {};
    const id = k?.address ?? "none";
    const counts = [g.added && div().flex_none().text_color(t.ansi2).child(g.added), g.removed && div().flex_none().text_color(t.ansi1).child(g.removed)].filter(Boolean);
    const changed = [g.added && `${g.added.slice(1)} added`, g.removed && `${g.removed.slice(1)} removed`].filter(Boolean).join(", ");
    const where = [];
    if (g.branch) where.push(div().min_w(0).truncate().child(g.branch));
    if (counts.length) where.push(h_flex().id(`lines-${id}`).flex_none().gap(4).tooltip(`Not committed yet: ${changed} lines`).children(counts));
    // A sub-agent with a row of its own has both a branch and a tab.
    if (tail.where) where.push(div().min_w(0).truncate().child(tail.where));
    const doing = status === "working" || status === "blocked" ? activity(k) : null;
    const model = !doing && !where.length ? modelLine(k) : null;
    // A passing default branch says nothing about this worker; a red or running one still shows.
    const pr = g.pr && g.pr !== "CI ✓" ? g.pr : null;
    // The PR leads the line and keeps its width, so only the sentence truncates.
    const badge = pr ? div().id(`badge-${id}`).flex_none().text_color(badgeColor(t, pr)).tooltip(badgeTip(pr)).child(pr) : null;
    const ctx = ctxLabel(t, k);
    // What's left for the sentence after the row's padding (a top-level row's
    // and the list's, unless the row says otherwise), indent, tree lines and the other parts.
    const room = this.width - (tail.pad ?? 32) - indent - rail.length * 13 - (pr ? textPx(pr, 11) + 5 : 0) - (ctx ? 56 : 0) - (tail.when ? 34 : 0);
    const sentence = doing
      ? [div().id(`doing-${id}`).min_w(0).truncate().text_color(status === "blocked" ? t.blocked : t.muted)
        .when(textPx(doing, 11) > room, (el) => el.tooltip(doing)).child(doing)]
      : model
        ? [div().min_w(0).truncate().child(model)]
        : where.flatMap((b, i) => (i ? [div().flex_none().child("·"), b] : [b]));
    const left = [badge, ...sentence].filter(Boolean);
    const right = [ctx, tail.when].filter(Boolean);
    return [h_flex().h(16).items_center().text_size(11).text_color(tail.focused ? t.muted : t.dim)
      .children(rail.map((l) => div().w(9).mr(4).h_full().flex_none().when(l === "│" || l === "├", (el) => el.border_l(1.5).border_color(t.input))))
      .child(div().w(indent).flex_none())
      .child(h_flex().flex_1().min_w(0).gap(8).items_center()
        .child(h_flex().flex_1().min_w(60).gap(5).items_center().children(left))
        .children(right))];
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  // Keep offline pins until their terminal returns, and keep each pending until
  // core echoes the label so a failed write doesn't erase the old pin.
  migratePins(all) {
    const listed = new Map(all.filter((t) => t.state === "live").map((t) => [t.address, t]));
    const pending = this.pendingPins.filter((address) => {
      const terminal = listed.get(address);
      if (!terminal) return true;
      if (terminal.labels?.["herdr.pinned"]) return false;
      if (!this.migratingPins.has(address)) {
        this.migratingPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length === this.pendingPins.length) return;
    this.pendingPins = pending;
    if (pending.length) localStorage.setItem("pins", JSON.stringify(pending));
    else localStorage.removeItem("pins");
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  rank(a) {
    return RANK[a.status] ?? 0;
  }

  sortMenu(t) {
    const on = sortOf().id;
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(13)
      .child(div().px(8).pt(4).pb(6).text_size(12).text_color(t.dim).child("Sort agents"))
      .children(SORTS.map((s) => h_flex()
        .id(`sort-${s.id}`)
        .h(31)
        .px(8)
        .gap(9)
        .rounded(7)
        .items_center()
        .text_color(t.foreground)
        .hover((el) => el.bg(t.hover))
        .on_click(() => {
          setShared("agents.sort", s.id);
          closeOverlay(props().overlay);
        })
        .child(svg(`mods/workspace-chrome/${s.icon}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().child(s.label))
        .when(s.id === on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.foreground)))));
  }

  peek(addr) {
    run("terminal.peek", { terminal: addr });
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it,
  // from `kidsOf` (each parent's sub-agents, grouped once a render).
  tree(kidsOf, addr, lead = []) {
    // Blocked first, then working, then idle, so a sub-agent that needs you is on top.
    const kids = (kidsOf.get(addr) ?? [])
      .sort((x, y) => (RANK[kidStatus(y, this.listed)] ?? 0) - (RANK[kidStatus(x, this.listed)] ?? 0));
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(kidsOf, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  subRow(t, s, shown, compact) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const pic = icon(k.program, 14, t.foreground);
    const on = k.address === shown;
    // 63: the row's pl(39) and pr(8), and the list's 8 on each side.
    const extra = this.extras(t, k, st, pic ? 22 : 0, s.lines, { focused: on, pad: 63 });
    return v_flex()
      .id(`sub-${k.address}`)
      .pl(39)
      .pr(8)
      // The name row is tight, so the gaps above, between and below even out.
      .pt(2)
      .pb(5)
      .rounded(8)
      .flex_none()
      .when(on, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => this.peek(k.address))
      .child(h_flex()
        .h(22)
        .gap(0)
        .items_center()
        .text_size(13)
        .children(s.lines.map(l => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
          .when(Boolean(l), el => el.border_l(1.5).border_color(t.input))
          .when(l === "└" || l === "├", el => el.border_b(1.5).rounded_bl(6))))
        .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
        .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(k.name || k.template || k.program?.name || k.address))
        .child(this.status(t, { status: st }, compact)))
      .children(extra);
  }

  // compact: a ! for blocked where a header already says "Needs you".
  status(t, a, compact = false) {
    const color = t[a.status] ?? t.dim;
    if (a.status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(t.working).spin(900);
    if (a.status === "blocked" && compact) return div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
    if (a.status === "blocked") return div().flex_none().px(6).h(18).rounded(5).bg(t.blocked + "26").text_size(12).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
    // Done: a dot. Idle draws nothing in the same slot, so the name doesn't move.
    return div().size(7).mx(3).flex_none().rounded(4).bg(a.status === "done" ? color : t.dim + "00");
  }

  render(cx) {
    const t = theme();
    if (props()?.sortMenu) return this.sortMenu(t);
    this.width = sidebarWidth();
    const collapsed = this.width < RAIL_MAX_PX;
    const sort = sortOf();
    let list = agents();
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    const all = terminals();
    this.migratePins(all);
    this.byAddr = new Map(all.map((k) => [k.address, k]));
    // A worker that just started, or just finished a turn (a commit, a pushed
    // PR), shouldn't wait for the next timer.
    const settled = all.some((k) => k.parent && this.kidWas?.[k.address] === "working" && k.status !== "working");
    this.kidWas = Object.fromEntries(all.filter((k) => k.parent).map((k) => [k.address, k.status]));
    if (settled || gitFolders(all).some((cwd) => !(cwd in this.git))) this.refreshGit(cx);
    const shown = focused()?.agent;
    const now = Date.now();
    this.track(list, now);
    const byPriority = sort.id === "priority";
    // Each row's sub-agents, built once here: the urgency, the rows and the counts all read them.
    // One with a pane already has its own row, so it isn't repeated under its parent.
    const kidsOf = new Map();
    for (const k of all) {
      if (!k.parent || k.state !== "live" || this.listed.has(k.address)) continue;
      if (!kidsOf.has(k.parent)) kidsOf.set(k.parent, []);
      kidsOf.get(k.parent).push(k);
    }
    const subsOf = new Map(list.map((a) => [a.address, this.tree(kidsOf, a.address)]));
    const urgency = new Map(list.map((a) => [a.address, Math.max(this.rank(a), ...subsOf.get(a.address).map((s) => RANK[kidStatus(s.t, this.listed)] ?? 0))]));
    const rankOf = (a) => urgency.get(a.address);
    if (byPriority) list = [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
    const pinned = list.filter((a) => a.pinned);
    const rest = list.filter((a) => !a.pinned);
    list = [...pinned, ...rest];
    setAgentOrder(list.map((a) => a.address));

    const withKids = (a, i) => {
      const subs = collapsed ? [] : subsOf.get(a.address);
      const r = row(a, i, subs);
      if (this.folded.has(a.address)) return [r];
      return [r, ...subs.map((s) => this.subRow(t, s, shown, byPriority))];
    };

    // The fold chevron; folded, the count too, colored by the most urgent one.
    const fold = (a, subs) => {
      const sts = subs.map((s) => kidStatus(s.t, this.listed));
      const top = sts.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
      const open = !this.folded.has(a.address);
      return div()
        .id(`fold-${a.address}`)
        .h(18)
        .px(3)
        .gap(3)
        .flex()
        .items_center()
        .rounded(4)
        .text_size(12)
        .text_color(open ? t.dim : (t[top] ?? t.dim))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          open ? this.folded.add(a.address) : this.folded.delete(a.address);
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none())
        .when(!open, (el) => el.child(String(subs.length)));
    };

    // A row leads with the agent's own title, or the tab someone named when the
    // harness sets none, and puts that named tab on the line below a title. A tab carrying
    // only the program's name ("Claude Code") counts as unnamed, and an
    // automatic tab number shows only when two rows would otherwise read the same.
    const sps = spaces();
    const tabs = sps.flatMap(s => s.tabs);
    // An unnamed tab's name is its position label, like "2"; a tab someone named
    // after the program gets its position instead, so two of them still differ.
    const tabNumber = (a) => {
      const own = sps.find(s => s.tabs.some(tab => tab.id === a.tab))?.tabs ?? [];
      const at = own.findIndex(tab => tab.id === a.tab);
      if (at === -1) return null;
      return own[at].named ? String(at + 1) : own[at].name;
    };
    const namedTab = (a) => {
      const tab = tabs.find(tab => tab.id === a.tab);
      return tab?.named && tab.name !== a.program?.name ? tab.name : null;
    };
    const detail = new Map(list.map(a => [a.address, ownTitle(a.title, a.program, a.address) ?? namedTab(a)]));
    const seen = {};
    for (const a of list) { const k = `${a.space_name}\u0000${detail.get(a.address) ?? ""}`; seen[k] = (seen[k] ?? 0) + 1; }
    for (const a of list) {
      if (detail.get(a.address) == null && seen[`${a.space_name}\u0000`] > 1) detail.set(a.address, tabNumber(a));
    }

    const row = (a, i, subs = []) => {
      const pic = icon(a.program, 16, t.foreground);
      // The agent's own name wins over its tab's:
      // two sessions sharing a tab would otherwise read the same.
      const term = this.byAddr.get(a.address);
      const more = term?.name || term?.labels?.["tc.agent"] || detail.get(a.address);
      // An agent on another machine (`vps/t7`) says which.
      const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
      if (collapsed) {
        return h_flex()
          .id(`ag-${a.address}`)
          .h(26)
          .mx(6)
          .px(2)
          .rounded(6)
          .flex_none()
          .items_center()
          .gap(4)
          .when(a.focused, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click(() => run("pane.focus", { pane: a.pane }))
          .child(div().flex_1().min_w(0).whitespace_nowrap().text_right().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1)))
          .child(h_flex().w(14).flex_none().items_center().justify_center().child(this.status(t, a, true)));
      }
      const when = this.since(a);
      const idle = a.status === "idle" && !a.focused;
      const isPinned = a.pinned;
      const pin = div()
        .id(`pin-${a.address}`)
        .flex_none()
        .p(2)
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(isPinned ? "Unpin" : "Pin to the top")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          run("terminal.pin", { terminal: a.address, pinned: !isPinned });
          // The row moves away from under the pointer, and no hover-out comes.
          this.hovered = null;
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/${isPinned ? "pin-off" : "pin"}.svg`).size(13));
      // Under a space header the space goes without saying; an automatic tab number says nothing.
      // Without a space header above (priority, pinned) the row adds its space
      // to the line below, after the tab so a narrow sidebar cuts the space first.
      const full = byPriority || isPinned;
      const name = more ?? (a.program?.name || a.tab_name);
      const where = full && a.space_name && a.space_name !== name ? a.space_name : null;
      const tab = namedTab(a) !== name ? namedTab(a) : null;
      // The tab before the space, so a narrow sidebar cuts the space first.
      const after = [tab, where].filter(Boolean).join(" · ");
      const age = Boolean(when) && this.width >= TIME_MIN_PX
        ? div().id(`when-${a.address}`).flex_none().tooltip(timeTip(a.status, now - when)).child(duration(now - when))
        : null;
      // Under the name, past the 16px icon and its 9px gap.
      const extra = this.extras(t, this.byAddr.get(a.address), a.status, pic ? 25 : 0, [], { where: after, when: age, focused: a.focused });
      return v_flex()
        .id(`ag-${a.address}`)
        .px(8)
        .pt(3)
        .pb(7)
        .flex_none()
        .rounded(8)
        .when(a.focused, (el) => el.bg(t.selected))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_hover((on, cx) => {
          if (on) this.hovered = a.address;
          else if (this.hovered === a.address) this.hovered = null;
          cx.notify();
        })
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .child(h_flex()
          .h(24)
          .items_center()
          .gap(9)
          .when(Boolean(pic), el => el.child(div().id(`agent-fold-${a.address}`)
            .when(subs.length > 0, el => el.on_click((_e, cx) => {
              cx.stop_propagation();
              this.folded.has(a.address) ? this.folded.delete(a.address) : this.folded.add(a.address);
              cx.notify();
            })).child(pic)))
          .child(div().flex_1().min_w(36).truncate().text_color(idle ? t.muted : t.foreground).child(name))
          .when(Boolean(machine), el => el.child(div().text_size(11).text_color(t.dim).child(machine)))
          .when(subs.length > 0, el => el.child(fold(a, subs)))
          // The pin's slot is always there, so the name doesn't re-truncate on hover.
          .child(this.hovered === a.address ? pin : div().size(17).flex_none())
          .child(this.status(t, a, byPriority && !isPinned)))
        .children(extra);
    };

    // Groups in list order: spaces (grouped) or priority sections. Agents of a
    // space are next to each other in agents(), so neighbours make a group.
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", status: null, members: pinned }] : [];
    for (const a of rest) {
      const r = rankOf(a) || RANK.idle;
      const id = byPriority ? `sec-${r}` : `sp-${a.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(a);
      else groups.push({ id, label: byPriority ? SECTION[r] : a.space_name || "", status: byPriority ? SECTION_STATUS[r] : null, members: [a] });
    }

    // A status section counts the sub-agent rows it shows too; a folded parent's are hidden, so they don't count.
    const shownKids = (a) => (this.folded.has(a.address) ? 0 : subsOf.get(a.address).length);
    const count = (g) => (byPriority ? g.members.reduce((n, a) => n + 1 + shownKids(a), 0) : g.members.length);
    // A group's header; it folds the group. Folded, it says how many and the most urgent state.
    const header = (g) => {
      const open = !this.folded.has(g.id);
      const top = g.members.reduce((m, a) => ((RANK[a.status] ?? 0) > (RANK[m] ?? 0) ? a.status : m), null);
      return h_flex()
        .id(g.id)
        .px(8)
        .pt(8)
        .h(30)
        .flex_none()
        .gap(6)
        .items_center()
        .text_size(12)
        .font_medium()
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => {
          open ? this.folded.add(g.id) : this.folded.delete(g.id);
          cx.notify();
        })
        .child(div().truncate().text_color(t[g.status] ?? t.dim).child(g.label))
        .when(byPriority || !open, (el) => el.child(div().text_color(t.dim).child(String(count(g)))))
        .child(div().flex_1())
        .when(!open, (el) => el
          .when(!byPriority && top && top !== "idle", (el) => el.child(this.status(t, { status: top }, true)))
          .child(svg("mods/workspace-chrome/chevron-right.svg").size(11).flex_none().text_color(t.dim)));
    };
    this.fadesDrawn = fadeEdges(this.scroll);
    const rows = collapsed
      ? list.flatMap(withKids)
      : groups.flatMap((g) => [header(g), ...(this.folded.has(g.id) ? [] : g.members.flatMap(withKids))]);

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(13)
      .when(!collapsed, (el) =>
        el.child(
          h_flex()
            .px(16)
            .h(41)
            .pt(14)
            .pb(5)
            .flex_none()
            .items_center()
            .justify_between()
            .child(div().text_size(12).font_medium().text_color(t.dim).child("Agents"))
            .child(
              div()
                .id("ag-sort")
                .text_size(11)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(() => openOverlay({ mod: "tc-agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }))
                .tooltip(`Sort agents: ${sort.label}`)
                .child(svg(`mods/workspace-chrome/${sort.icon}.svg`).size(14)),
            ),
        ),
      )
      .when(list.length === 0 && !collapsed, (el) =>
        el.child(div().px(12).text_size(12).text_color(t.dim).child("No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.")),
      )
      .child(div().relative().flex_1().min_h(0)
        .child(v_flex().id("ag-list").size_full().px(collapsed ? 0 : 8).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
          // Redraw only when an edge's fade comes or goes, not on every wheel step; the timer catches the rest.
          .on_scroll_wheel((_e, cx) => { if (fadeEdges(this.scroll) !== this.fadesDrawn) cx.notify(); })
          .children(rows))
        .children(this.fadesDrawn.split(" ").filter(Boolean).map((edge) => fade(t, edge))))
      .when(collapsed, (el) =>
        el.child(
          h_flex()
            .h(28)
            .items_center()
            .justify_center()
            .child(
              div()
                .id("collapse")
                .text_size(13)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(toggleSidebar)
                .child("»"),
            ),
        ),
      );
  }
}
