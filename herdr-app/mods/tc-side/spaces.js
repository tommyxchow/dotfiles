// Workspace spaces adapted from Herdr's shipped spaces mod. Worktrees sit under their checkout,
// grouped by machine when more than one is known. After a space's name, the repo
// its first terminal is in now, only where unusual: branch, ahead/behind. Agent state lives in the agents list, not here. Click to
// switch, right-click for its menu, drag to reorder.
//
// Modified by tc from Herdr's sheet-side (version in mod.json), under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). Changes: after ahead/behind,
// a local repo's PR or default-branch CI badge and its uncommitted lines added and
// removed, from the dotfiles badge script, so this and the agents list show the
// same values; the name as wide as its letters, with no SIDE_MIN floor, and the repo and
// branch as their own part that truncates first, then the name, while the marks
// keep their width (one block holding both would never shrink below a long branch
// and would squeeze the name out, and the floor would push the badge out of a
// narrow row); a narrow row dropping the line counts at 230px and then ahead/behind
// at 195px, never the badge, and past those widths ahead/behind and then the counts
// giving way when the name would get under a 40px floor, which the name also holds; hover
// tooltips in plain words for ahead/behind, the
// badge and the line counts; git's and the badge's last answers kept in storage, so a
// new copy of the list draws its rows as they were instead of flat and bare for a
// moment; the tail (repo and branch, and the marks) is the name's size, not Herdr's 11.5, so it
// sits on the name's baseline, and its numbers draw tabular digits (shared/figures.js), the added
// lines in the darker of the theme's two greens (shared/status.js);
// the repo and branch cut at the start, so branches with a long shared prefix like tommyxchow/ keep their ends;
// a space's menu opens 4px under its row from the pointer's x and stays inside the Spaces
// part, flipping above the row near its bottom and opening beside the rail, not at the
// pointer, where it lay across the terminals.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, machines, panes, run, openOverlay, exec, hc, window, checking, settings } from "herdr";
import { setShared, shared } from "./shared/one-read.js";
import { helper, watchFolder } from "./shared/where.js";
import { BADGE, badgeColor, badgeTip } from "./badge-words.js";
import { warn } from "./warn.js";
import { centered } from "./shared/centered.js";
import { codeWords, codeWordsPx } from "./shared/code-font.js";
import { figures, figuresPx } from "./shared/figures.js";
import { foldedSays } from "./shared/folded-says.js";
import { count, thousands } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import { TEXT, ROW, ICON, RAIL_W, lookOf, typeSize, textStyle, FADE } from "./shared/look.js";
import { openChange } from "./shared/open-changes.js";
import { menuTall, openMenu } from "./shared/open-menu.js";
import { foldArrow, lights, lightsWords, picked, putOut } from "./shared/motion.js";
import { shortButton } from "./shared/buttons.js";
import { ringedDot } from "./shared/ringed.js";
import { keysFor } from "./shared/shortcut.js";
import { DEFAULT_COLOR, PALETTE, markFill } from "./shared/space-colors.js";
import { watchedPath } from "./shared/watched-path.js";
import { Waits, rowBars } from "./shared/waits.js";
import { DRAWN, tipOn } from "./shared/tip.js";
import { BETWEEN, CELL } from "./shared/folded.js";
import { countsOf } from "./pipeline.js";
import { HEADING_BOTTOM, headRoom, underRows } from "./parts.js";
import { firstIcon, inkLast } from "./shared/ink.js";
import { GAP, INDENT_PX, iconFirst } from "./shared/row.js";
import { rowWeight } from "./shared/names.js";
import { CHECKOUTS } from "./shared/open-pull.js";
import { checkoutsIn, placesOf } from "./shared/pull-address.js";
import { tellKept } from "./shared/tell.js";
import { popupSpot } from "./popup-spot.js";
import { takeOver } from "./shared/carry-on.js";
import { FACT_GAP } from "./shared/spaced.js";
import { capital } from "./shared/decision.js";

// The space menu's height (tc-menu), so a flipped menu ends 4px above its row: its rows, the
// line over Close (11px), and the padding and border on each side. Its
// worktree rows follow git as this list's do: none outside a repo, New and Open in one,
// Copy branch name as well in a checkout, and Remove in a linked worktree; before git has answered (`undefined`), the tallest.
const menuHeight = (g, moves) => menuTall(moves + (g === null ? 3 : g === undefined || g.linked ? 7 : 6));

// Between a row's icon, its name and what follows, as an agent row's.

// Bursts (an agent settling as a commit lands) make one badge run, since each asks GitHub.
const BADGE_THROTTLE_MS = 10000;
const PLACES_LAST = 10 * 60_000; // How long the remotes of a repo are taken to be as they were.
// Below these sidebar widths a space row drops its extras, least useful first, so the
// name keeps room; the badge always stays.
const LINES_MIN_PX = 230;
const AHEAD_BEHIND_MIN_PX = 195;
// The least a name gets beside its marks (or its own width, if less): below it a name reads as nothing.
const NAME_FLOOR_PX = 40;

// What a row's counts are, and in full where the row has them short, like "+12K".
function notCommitted(t, b) {
  const { added, removed } = countsOf(b),
    short = added === b.added && removed === b.removed;
  return {
    title: "Not committed yet",
    ends: short
      ? []
      : [
          { text: added, color: t.added_words },
          { text: removed, color: t.removed },
        ].filter(({ text }) => text),
  };
}

// The repo and branch of a space, each only where its name doesn't say it already.
function placeOf(g, tree, name) {
  const raw = g.branch ?? "detached";
  const fullName = name.toLowerCase();
  const emoji = EMOJI.exec(name)?.[0];
  const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
  const same = (a) => {
    const text = a.toLowerCase();
    return text === fullName || text === label;
  };
  return {
    branch: same(raw) || raw === "master" || raw === "main" ? "" : raw,
    repo: tree || same(g.name) ? "" : g.name,
  };
}

// What a space's row shows after its name, as facts: the folded sidebar has them in its letter's tooltip.
function factsOf({ w, g, b, tree }, t) {
  if (!g) return {};
  const { repo, branch } = placeOf(g, tree, w.name),
    said = b?.pr ? badgeTip(t, b.pr) : null,
    { title = "", rows = [] } = typeof said === "string" ? { title: said } : (said ?? {}),
    review = rows.find(({ label }) => label === "Review"),
    pull = /#\d+.*$/.exec(title)?.[0],
    lines = [b?.added, b?.removed].filter(Boolean).join(" ");
  return {
    code: branch,
    under: repo,
    rows: [
      g.ahead > 0 && { label: "To push", value: count(g.ahead, "commit") },
      g.behind > 0 && { label: "To pull", value: count(g.behind, "commit") },
      lines && { label: "Not committed", value: lines },
      pull && { ...review, label: "Pull request", value: [pull, review?.value].filter(Boolean).join(" ") },
      ...rows.filter((row) => row !== review),
    ].filter(Boolean),
  };
}

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
export function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

function spaceLocations(sp, ps) {
  const spaceByTab = new Map();
  const cwdBySpace = new Map();
  for (const s of sp) for (const tab of s.tabs ?? []) spaceByTab.set(tab.id, s.id);
  // Pane order decides the first live folder, even for a space with multiple tabs.
  for (const pane of ps) {
    const id = spaceByTab.get(pane.tab);
    if (id && pane.cwd && !cwdBySpace.has(id)) cwdBySpace.set(id, pane.cwd);
  }
  const locations = sp.map((s) => {
    const machine = s.machine ?? null;
    const cwd = cwdBySpace.get(s.id) ?? s.folder;
    return { machine, cwd, key: JSON.stringify([machine, cwd]) };
  });
  return { spaceByTab, locations };
}
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// A checkout's own folder in the repo's, for a worktree, and the repo's own for the main one. Asked for along with the repo's,
// one a line, and the second starts with the first, which tells them apart where a folder's name has a line break in it.
const gitDirs = (said) => {
  const at = /^([\s\S]+)\n(\1[\s\S]*)$/.exec(said);
  return at ? { repo: at[1], own: at[2] } : { repo: said, own: null };
};

// Which of a repo's places `paths` could have changed, as a test of one's answer from git: a commit in one worktree writes to
// that worktree's own folder and its branch, and says nothing about the others. What isn't known for sure is all of them.
export function touches(repo, paths) {
  const own = new Set(),
    branches = new Set(),
    base = watchedPath(repo),
    fold = (path) => path.toLowerCase();
  for (const path of paths.map(watchedPath)) {
    // Git writes a file beside it first, by the same name with .lock on it.
    const rel = path.slice(base.length + 1).replace(/\.lock$/, "");
    if (!fold(path).startsWith(`${fold(base)}/`) || !rel) return () => true;
    if (/^(objects|logs)(\/|$)/.test(rel) || rel === "worktrees" || rel === "refs" || rel === "refs/heads") continue;
    const [, worktree] = /^worktrees\/([^/]+)/.exec(rel) ?? [],
      [, branch] = /^refs\/heads\/(.+)$/.exec(rel) ?? [];
    if (worktree) own.add(fold(`${base}/worktrees/${worktree}`));
    else if (branch) branches.add(fold(branch));
    else if (/^(index|HEAD|[A-Z_]+_(HEAD|MSG|EDITMSG)|AUTO_MERGE)$/.test(rel)) own.add(fold(base));
    else return () => true;
  }
  return (git) => !git.own || own.has(fold(watchedPath(git.own))) || branches.has(fold(git.branch));
}

// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;
// Badge scripts running at once. Each is a Node program with Git and gh under it, about 100 MB
// together, and a commit wants one from every space on its repo. For twelve spaces, all at once
// took 920 MB, and three at once take 300 and are done in 3 seconds instead of 1.3.
const BADGES_AT_ONCE = 3;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(...asked) {
  const done = await Promise.allSettled(asked);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => ("value" in d ? d.value : undefined));
}

// A colored square with the space's first letter.
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const letterMark = (name, fill) =>
  div()
    .relative()
    .size(18)
    .flex_none()
    .rounded(5)
    .bg(fill)
    .map(textStyle.mark)
    // Whichever of white or near-black reads better on it.
    .text_color(/^#[0-9a-f]{6}$/i.test(fill) && luminance(fill) > 0.18 ? "#1b1b1b" : "#ffffff")
    .child(centered([...name][0]?.toUpperCase() ?? "?", 18, typeSize.initial));

// The whole leading emoji, which stands in for the mark (same rule in the picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
const EMOJI =
  /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

export async function coreMachines() {
  const result = await hc(["machine", "ls", "--json"]);
  return result.code === 0 ? (JSON.parse(result.stdout).machines ?? []).filter((m) => !m.temporary) : null;
}

// What git and the badge script last said, so a new copy of the list (app start, a
// layout switch) draws worktrees under their repos and each row's tail on its first
// frame instead of a moment later. Each is still looked at again right away (see `due`).
const remembered = (key) => {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
};
// The last hundred places, so folders long gone don't pile up in storage.
const recent = (answers) => Object.fromEntries(Object.entries(answers).slice(-100));

export class SpaceList {
  constructor(cx, persist) {
    this.persist = persist;
    this.git = remembered("git"); // location key -> { name, places, branch, ahead, behind, repo, linked }, null: not a repo
    this.places = new Map(); // repo -> { at, places }: where it was fetched from at the last look
    this.checked = {}; // location key -> when it was last looked at
    this.unsure = new Set(); // locations git couldn't answer for (a machine away)
    this.pending = new Set(); // locations to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.waits = new Map(); // machine -> its row's bars while its spaces are read
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its location key at the last look
    this.watching = new Map(); // local repos' pending folder watches
    this.badge = remembered("badge"); // location key -> { pr, added, removed } from the badge script
    this.badgeAt = {}; // location key -> when the badge script last started there
    this.badgeTrailing = new Set(); // location keys with a run waiting for the throttle window to end
    this.badgeQueue = new Set(); // location keys waiting for one of the BADGES_AT_ONCE to finish
    this.badgesRunning = 0;
    this.width = Infinity; // the sidebar's, set by the view before each draw
    this.asking = () => new Set(); // The spaces with a session that needs you, which the view knows.
    this.agents = () => []; // And the agents, each with its space.
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.outside = false; // Whether a dragged one is off the list, where no row hears the pointer.
    this.listed = []; // The rows as last listed.
    this.area = undefined; // Where the part is, from a move over it, for a space's menu to stay inside.
    this.alone = false; // Whether there's only one, on this computer: `rows` says so.
    this.activeAt = -1; // the active space's place among the list's children (headers and rows), -1 when not drawn
    this.machines = [];
    this.machinesLoaded = false;
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting))
        this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch {
      this.reconnecting = {};
    }
    if (persist) takeOver("spaces", this, ["machines", "machinesLoaded", "ready", "at", "busy"]);
    this.heightOf = (_key) => ROW; // How tall a child of the list is, by its key, from the part that measures them.
    this.keys = []; // Of the children `rows` gave last, in order: what each one is, however many come before it.
    try {
      this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]"));
    } catch {
      this.folded = new Set();
    }
    if (checking()) return;
    this.refreshMachines(cx);
    cx.timer.every(15000, (cx) => {
      if (window()?.visible) this.refreshMachines(cx);
    });
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => {
      if (window()?.visible) this.checkNew(cx);
    });
  }

  save(key, value) {
    if (this.persist) localStorage.setItem(key, JSON.stringify(value));
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces(),
      ms = machines();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes(), ms);
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now, ms)) cx.notify();
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps, ms) {
    // Moved there: what it knew of that place may be old.
    const { spaceByTab, locations } = spaceLocations(sp, ps);
    const at = Object.fromEntries(sp.map((s, i) => [s.id, locations[i].key]));
    const placeByKey = new Map();
    for (const loc of locations) if (loc.cwd) placeByKey.set(loc.key, loc.machine);
    const keys = new Set(placeByKey.keys());
    for (const k of Object.keys(this.git))
      if (!keys.has(k)) {
        delete this.git[k];
        delete this.checked[k];
        this.unsure.delete(k);
      }
    const repos = new Set(
      Object.values(this.git)
        .filter(Boolean)
        .map((g) => g.repo),
    );
    for (const [repo, pending] of this.watching)
      if (!repos.has(JSON.stringify([null, repo]))) {
        this.watching.delete(repo);
        pending.cancel();
      }
    // A place this copy hasn't looked at yet, even one it remembers, is looked at now.
    const due = new Set([...keys].filter((k) => !(k in this.checked)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const busy = {};
    for (const p of ps) {
      const space = spaceByTab.get(p.tab);
      if (!p.terminal || !space) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[space], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    const returned = new Set();
    for (const m of ms) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) returned.add(m.name);
      this.ready[m.name] = ready;
    }
    const active = window()?.active;
    for (const [key, machine] of placeByKey) {
      if (returned.has(machine)) due.add(key);
      if (
        active &&
        (this.git[key] || this.unsure.has(key)) &&
        !this.folded.has(machine) &&
        now - (this.checked[key] ?? 0) > FALLBACK
      )
        due.add(key);
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    const says = () => JSON.stringify([this.machinesLoaded, this.machines, this.reconnecting]),
      was = says();
    cx.spawn(async (cx) => {
      try {
        const known = await coreMachines();
        if (known) {
          this.machines = known;
          this.machinesLoaded = true;
          // Another version may have re-paired the machine while this store was inactive.
          let repaired = false;
          for (const machine of known) {
            if (machine.state !== "connected" || !Object.hasOwn(this.reconnecting, machine.name)) continue;
            if (this.reconnecting[machine.name].busy) continue;
            delete this.reconnecting[machine.name];
            repaired = true;
          }
          if (repaired) this.save("machines.reconnecting", this.reconnecting);
        }
      } catch {}
      if (says() !== was) cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = (this.reconnecting[name] ??= { machine, removed: false });
    state.busy = true;
    state.error = null;
    this.save("machines.reconnecting", this.reconnecting);
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const ask = async (args) => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try {
              error = JSON.parse(r.stdout || r.stderr).error?.message;
            } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          this.save("machines.reconnecting", this.reconnecting);
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        this.save("machines.folded", [...this.folded]);
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      this.save("machines.reconnecting", this.reconnecting);
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    const was = JSON.stringify(this.git);
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(
          Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
            while (next < keys.length) await this.check(keys[next++], cx);
          }),
        );
      }
      this.refreshing = false;
      if (JSON.stringify(this.git) === was) return;
      this.save("git", recent(this.git));
      this.tellCheckouts();
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--git-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""),
        { repo, own } = gitDirs(common.stdout.replace(/\n$/, ""));
      const [branch, counts, unpushed] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
        exec("git", ["rev-list", "--count", "HEAD", "--not", "--remotes"], { cwd, on }),
      );
      const name = repoName(repo);
      // To push is what no remote has, as Changes shows it: a merge brings in commits this branch's own remote lacks and another has.
      // With no remote at all that's every commit, so it's never more than what the branch it follows lacks.
      const [mine, theirs] = counts.stdout.trim().split(/\s+/).map(Number);
      const [ahead, behind] =
        counts.code === 0 ? [Math.min(mine, Number(unpushed.stdout.trim()) || 0), theirs] : [0, 0];
      const info = {
        name,
        places: await this.placesOf(repo, on, cwd),
        branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)",
        ahead,
        behind,
        repo: JSON.stringify([on, repo]),
        top,
        linked: repo !== `${top}/.git`,
        own,
      };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
      this.refreshBadge(key, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  // Which repos have a folder here, for a press on a pull request (shared/open-pull.js).
  tellCheckouts() {
    if (this.persist) tellKept(CHECKOUTS, checkoutsIn(Object.values(this.git).filter(Boolean)));
  }
  // Where a repo is fetched from, by which a pull request that's pressed is known to be of it. It seldom changes, so it's asked now and then.
  async placesOf(repo, on, cwd) {
    const key = JSON.stringify([on, repo]),
      had = this.places.get(key);
    if (had && Date.now() - had.at < PLACES_LAST) return had.places;
    const said = await exec("git", ["remote", "-v"], { cwd, on });
    const places = said.code === 0 ? placesOf(said.stdout ?? "") : (had?.places ?? []);
    this.places.set(key, { at: Date.now(), places });
    return places;
  }

  // The badge runs whenever git was looked at here (a turn ended, a commit, the
  // fallback), at most once per throttle window and a few at a time, in the background
  // so a slow gh call never holds up the branch and ahead/behind.
  refreshBadge(key, cx) {
    const wait = (this.badgeAt[key] ?? 0) + BADGE_THROTTLE_MS - Date.now();
    if (wait > 0) {
      // One run at the window's end, so the last change of a burst (a commit right
      // after an add) still shows instead of waiting for the fallback.
      if (!this.badgeTrailing.has(key)) {
        this.badgeTrailing.add(key);
        cx.timer.after(wait, (cx) => {
          this.badgeTrailing.delete(key);
          this.refreshBadge(key, cx);
        });
      }
      return;
    }
    this.badgeQueue.add(key);
    if (this.badgesRunning < BADGES_AT_ONCE) this.runBadges(cx);
  }

  // One of the few runners: takes the place that has waited longest until none is left.
  runBadges(cx) {
    this.badgesRunning++;
    cx.spawn(async (cx) => {
      try {
        for (const key of this.badgeQueue) {
          this.badgeQueue.delete(key);
          this.badgeAt[key] = Date.now();
          const was = JSON.stringify(this.badge[key]);
          await this.runBadge(key);
          if (JSON.stringify(this.badge[key]) !== was) cx.notify();
        }
      } finally {
        this.badgesRunning--;
      }
    });
  }

  async runBadge(key) {
    const [on, cwd] = JSON.parse(key);
    const r = await helper(BADGE, [cwd], { on: on ?? undefined }).catch((err) => warn("node badge.mjs", err));
    if (r && r.code !== 0) warn(`badge.mjs in ${cwd}`, r.stderr.trim());
    if (r?.code !== 0) return;
    try {
      const values = JSON.parse(r.stdout);
      // gh signed out or offline: keep the last badge, but take the new counts.
      if (values.error) warn(`PR badge in ${cwd}`, values.error);
      this.badge[key] = { ...values, pr: values.error ? (this.badge[key]?.pr ?? null) : values.pr };
      this.save("badge", recent(this.badge));
    } catch (err) {
      warn(`badge.mjs output in ${cwd}`, err);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const mine = {},
      pending = watchFolder(repo, mine);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          const paths = await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          const touched = touches(repo, paths);
          this.refreshGit(
            keys.filter((k) => touched(this.git[k])),
            cx,
          );
          current = watchFolder(repo, mine);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  // Under the row it was opened on, from the pointer's x, kept inside the Spaces part (less
  // the rows' 8px inset): at the pointer itself, Herdr's spot, it lay across the terminals
  // and hid the name of the space it acts on. Above the row when it would run into the
  // Agents part below; beside the rail, which is too narrow for it. `area` is the part's
  // box, which main.js keeps.
  menu(w, press, g) {
    const width = 216,
      sides = this.sidesOf(w.id),
      tall = menuHeight(g, sides.filter(Boolean).length);
    const zoom = settings().zoom ?? 1;
    const row = press?.bounds;
    const at =
      row &&
      this.area &&
      popupSpot(
        { x: press.position.x, y: row.y, width: 0, height: row.height },
        this.area,
        { width: width * zoom, height: tall * zoom },
        { gap: 4 * zoom, inset: 8 * zoom },
      );
    // Tall enough for the colors, which open inside it.
    openMenu(
      at,
      { width, height: tall + ROW + 4 },
      { tab: "space", target: { id: w.id, git: g && (g.linked ? "linked" : "main"), back: sides[0], on: sides[1] } },
      undefined,
      { spot: Boolean(at) },
    );
  }

  // Whether one is being dragged, and not only pressed.
  holds() {
    return this.pressed !== null && (this.outside || this.over !== this.pressed);
  }
  // Every move in the window while one is pressed: whether the pointer is off the list's box.
  dragged({ local_position: at, bounds }, cx) {
    if (this.pressed === null || !at || !bounds) return;
    const outside = at.x < 0 || at.y < 0 || at.x > bounds.width || at.y > bounds.height;
    if (outside === this.outside) return;
    this.outside = outside;
    cx.notify();
  }
  // The spaces it can trade places with, one before it and one after it: on its own computer, and a worktree only among its repo's.
  sidesOf(id) {
    const own = this.listed.find((r) => r.w.id === id),
      like = this.listed.filter(
        (r) =>
          (r.w.machine ?? null) === (own?.w.machine ?? null) &&
          r.tree === own?.tree &&
          (!r.tree || r.g.repo === own.g.repo),
      ),
      at = like.indexOf(own);
    return own ? [like[at - 1]?.w.id ?? null, like[at + 1]?.w.id ?? null] : [null, null];
  }

  orderingDue(now, ms) {
    return (
      this.ordering &&
      now - this.ordering.at >= 1000 &&
      this.ordering.machines.every((name) => ms.some((m) => m.name === name && m.layout === "ready"))
    );
  }

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered(sp, ms) {
    const { locations } = spaceLocations(sp, panes());
    const now = Date.now();
    const list = sp.map((w, i) => {
      const key = locations[i].key;
      if (!this.shown.has(w.id) && (key in this.git || now - (this.born[w.id] ??= now) > 1500)) this.shown.add(w.id);
      // `known`: git has answered for this place, so a null `g` means it isn't a repo.
      return {
        w,
        i,
        g: this.git[key] ?? null,
        known: key in this.git,
        b: this.badge[key] ?? null,
        cwd: locations[i].cwd,
        on: locations[i].machine,
      };
    });
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const worktrees = new Map();
    for (const r of list) {
      if (!nested(r)) continue;
      if (!worktrees.has(r.g.repo)) worktrees.set(r.g.repo, []);
      worktrees.get(r.g.repo).push({ ...r, tree: true });
    }
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: false });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      for (const k of worktrees.get(r.g.repo) ?? []) out.push(k);
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map((w) => w.id);
    const target = out.map((r) => r.w.id);
    const key = JSON.stringify([order, target, ms]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (this.ordering?.key !== key || this.orderingDue(now, ms)) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return (this.listed = out.filter((r) => this.shown.has(r.w.id)));
  }

  // What spaces come to while they're folded away (shared/folded-says.js): the agents in them, as a folded group of agents has them. With none it's
  // the one with a session that needs you, else the one you're in.
  worth(spaces) {
    const ids = new Set(spaces.map(({ id }) => id)),
      crew = this.agents().filter(({ space }) => ids.has(space));
    if (crew.length) return crew.map(({ address, program }) => ({ who: { address, program } }));
    const asks = this.asking();
    return spaces
      .filter(({ id, active }) => active || asks.has(id))
      .map(({ id, name }) => ({ says: name, needs: asks.has(id) }));
  }

  // The rows, under a header per machine once one isn't this computer.
  grouped(t, collapsed, sp, ms, colors) {
    const rows = this.ordered(sp, ms);
    const fromIndex = this.pressed === null ? -1 : sp.findIndex((s) => s.id === this.pressed);
    const draw = (r) => {
      const fill = markFill(t, colors[r.w.id]);
      return collapsed ? this.compact(r, t, fill) : this.row(r, t, fill, fromIndex, sp);
    };
    // Where the active space's row lands among the children this returns: the list scrolls by its direct
    // children, and machine headers, login notes and loading rows count too.
    this.activeAt = -1;
    this.keys = [];
    let before = 0;
    const remote = [
      ...new Set([
        ...rows.map((r) => r.w.machine).filter(Boolean),
        ...this.machines.map((m) => m.name),
        ...Object.keys(this.reconnecting),
      ]),
    ].sort();
    const loading = (m) => {
      const layout = ms.find((k) => k.name === m)?.layout;
      return (
        layout === "loading" ||
        (!layout && this.machines.some((k) => k.name === m && k.state === "connected")) ||
        sp.some((s) => (s.machine ?? null) === m && !this.shown.has(s.id))
      );
    };
    for (const [m, waits] of this.waits) if (!loading(m)) waits.look(false, t.motion?.cx);
    const waitsFor = (m) => {
      if (!this.waits.has(m)) this.waits.set(m, new Waits());
      return this.waits.get(m).look(true, t.motion?.cx);
    };
    const loadingRow = (m) =>
      h_flex()
        .id(`machine-loading-${m ?? "local"}`)
        .relative()
        .h(ROW)
        .flex_none()
        .px(collapsed ? 0 : 8)
        .items_center()
        .when(collapsed, (el) => el.justify_center())
        .text_color(t.dim)
        .children(
          collapsed
            ? ["…"]
            : waitsFor(m).bars(`machine-${m ?? "local"}`, () => rowBars(t, { pad: 0, gap: 8, rows: 1 })),
        );
    // The room under the last row of an open list (parts.js). Folded, they're letters with a gap of their own.
    const ended = (rows, next = "line") =>
      collapsed
        ? rows
        : rows.map((row, i) =>
            i < rows.length - 1 ? row : v_flex().w_full().flex_none().pb(underRows(next)).child(row),
          );
    if (!remote.length) {
      // The only one has no other to go to, so it isn't there, folded or not. Counted before Git has said where each is, or the part would come late.
      this.alone = sp.length < 2;
      if (this.alone || (collapsed && rows.length < 2)) return [];
      if (loading(null) && !rows.length) {
        this.keys = ["loading"];
        return ended([loadingRow(null)]);
      }
      this.keys = rows.map((r) => `space-${r.w.id}`);
      this.activeAt = rows.findIndex((r) => r.w.active);
      return ended(rows.map(draw));
    }
    this.alone = false;
    const machineNames = [null, ...remote];
    return machineNames.flatMap((m) => {
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      const repair = this.reconnecting[m];
      const machine = this.machines.find((k) => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const folded = this.folded.has(m),
        under = `machine-under-${m ?? "local"}`;
      const icon = svg(`mods/tc-docs/${m ? "server" : "monitor"}.svg`)
        .size(ICON)
        .flex_none();
      const badge = ringedDot(div().absolute().right(-3).bottom(-2), 6, {
        width: 1,
        line: t.chrome,
        fill: connected ? t.finished : t.dim,
      });
      const stops = machine?.keeps_running_after_logout === false,
        stopsSign = () =>
          shortButton(t, `machine-logout-${m}`, ICON + 8, { color: t.needs, over: t.needs })
            .mx(-4)
            .map(
              tipOn(t, `machine-logout-${m}`, {
                title: "Agents stop when you disconnect",
                under: "Click to see how to fix that",
              }),
            )
            .on_click((_e, cx) => {
              cx.stop_propagation();
              openOverlay({ mod: "machine-add", kind: "dialog", width: 560 });
            })
            .child(svg("mods/tc-side/triangle-alert.svg").size(ICON));
      const head = h_flex()
        .id(`machine-${m ?? "local"}`)
        .h(ROW)
        .flex_none()
        .px(collapsed ? 0 : 8)
        .gap(GAP)
        .items_center()
        .text_color(t.dim)
        .when(collapsed, (el) =>
          el
            .mt(4)
            .w(RAIL_W)
            .justify_center()
            .map(
              tipOn(
                t,
                `machine-${m ?? "local"}`,
                login
                  ? { title: `${m} needs a login`, code: login, under: "Click to open its settings" }
                  : m
                    ? {
                        title: m,
                        under: connected ? "Connected" : capital((machine?.state ?? "asleep").replace(/_/g, " ")),
                      }
                    : "This computer",
              ),
            ),
        )
        .cursor_pointer()
        .map(lights(t, `machine-${m ?? "local"}`, { radius: lookOf(t).corner }))
        .on_click((_e, cx) => {
          if (collapsed && login) {
            run("app.settings", { section: "machines" });
            return;
          }
          folded ? this.folded.delete(m) : this.folded.add(m);
          this.save("machines.folded", [...this.folded]);
          t.motion.fold(under, folded, cx, tallUnder());
          cx.notify();
        })
        .when(collapsed && stops, (el) => el.child(stopsSign()))
        .when(!collapsed, (el) => el.mb(HEADING_BOTTOM).child(icon))
        .when(collapsed, (el) =>
          el.child(
            div()
              .relative()
              .flex_none()
              .child(icon)
              .when(Boolean(m), (el) => el.child(badge)),
          ),
        )
        .when(!collapsed, (el) =>
          el
            .child(
              div()
                .flex_1()
                .truncate()
                .child(m ?? "This computer"),
            )
            .when(!connected && !rebuilt && !login, (el) =>
              el.child(
                div()
                  .flex_none()
                  .child((machine?.state ?? "asleep").replace(/_/g, " ")),
              ),
            )
            .when(rebuilt, (el) =>
              el.child(
                h_flex()
                  .flex_none()
                  .gap(FACT_GAP)
                  .items_center()
                  .child(
                    div()
                      .max_w(140)
                      .truncate()
                      .child(repair?.error || "rebuilt"),
                  )
                  .child(
                    div()
                      .id(`machine-connect-${m}`)
                      .text_color(repair?.error ? t.error : t.muted)
                      .hover((s) => s.text_color(t.foreground))
                      .map(
                        tipOn(
                          t,
                          `machine-connect-${m}`,
                          repair?.error || {
                            title: "Connect to the new machine",
                            under: "The one that was here was rebuilt or replaced",
                          },
                        ),
                      )
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        this.reconnect(machine, cx);
                      })
                      .child(repair?.busy ? "Connecting…" : "Connect"),
                  ),
              ),
            )
            .when(stops, (el) => el.child(stopsSign()))
            .when(connected, (el) =>
              el.child(
                shortButton(t, `machine-add-${m ?? "local"}`, ICON + 8)
                  .map(tipOn(t, `machine-add-${m ?? "local"}`, `New space on ${m ?? "this computer"}`))
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    run("space.new", { machine: m ?? "" });
                  })
                  .child(svg("mods/tc-docs/plus.svg").size(ICON)),
              ),
            )
            .child(
              div()
                .size(6)
                .rounded(3)
                .flex_none()
                .bg(connected ? t.finished : t.dim),
            )
            .child(inkLast("chevron-down.svg")(div()).child(foldArrow(t, `machine-arrow-${m ?? "local"}`, !folded))),
        );
      // One that has more to say of itself says that.
      if (!collapsed && connected && !rebuilt && !login && !stops) {
        const name = m ?? "This computer",
          after = ICON + 8 + 6 + ICON + 3 * GAP;
        head.relative().children(
          [
            foldedSays(t, `machine-${m ?? "local"}`, () => this.worth(mine.map(({ w }) => w)), {
              open: !folded,
              fold: under,
              all: true,
              right: 8 + after,
              room: headRoom(this.width, name, 0, after),
            }),
          ].filter(Boolean),
        );
      }
      const empty = h_flex()
        .id(`machine-new-${m ?? "local"}`)
        .h(ROW)
        .flex_none()
        .px(collapsed ? 0 : 8)
        .gap(GAP)
        .items_center()
        .rounded(lookOf(t).corner)
        .cursor_pointer()
        .text_color(t.dim)
        .map(lights(t, `machine-new-${m ?? "local"}`, { radius: lookOf(t).corner }))
        .hover((s) => s.text_color(t.foreground))
        .on_click(() => run("space.new", { machine: m ?? "" }))
        .when(collapsed, (el) =>
          el
            .w(RAIL_W)
            .justify_center()
            .map(tipOn(t, `machine-new-${m ?? "local"}`, `New space on ${m ?? "this computer"}`))
            .child(
              h_flex()
                .size(18)
                .rounded(5)
                .border_1()
                .border_color(t.dim)
                .items_center()
                .justify_center()
                .child(svg("mods/tc-docs/plus.svg").size(10)),
            ),
        )
        .when(!collapsed, (el) => el.child(svg("mods/tc-docs/plus.svg").size(ICON)).child("New space there"));
      this.keys.push(`machine-${m ?? "local"}`);
      if (!collapsed && rebuilt) {
        before += 1;
        return [head];
      }
      const cell = collapsed ? railCell : (el) => el;
      const guidance =
        !collapsed && login
          ? [
              v_flex()
                .px(8)
                .pb(6)
                .gap(3)
                .flex_none()
                .child(div().text_color(t.needs_words).child("needs a login: run"))
                .child(
                  h_flex()
                    .gap(5)
                    .items_center()
                    .child(
                      div()
                        .flex_1()
                        .min_w(0)
                        .truncate()
                        .id(`machine-login-${m}`)
                        .map(tipOn(t, `machine-login-${m}`, login, { cut: TEXT, px: codeWordsPx(login) }))
                        .map(codeWords())
                        .text_color(t.muted)
                        .child(login),
                    )
                    .child(
                      shortButton(t, `machine-login-copy-${m}`, ICON + 8, { pad: 6, color: t.foreground })
                        .bg(lookOf(t).key)
                        .on_click((_e, cx) => {
                          cx.stop_propagation();
                          cx.write_to_clipboard(login);
                          this.copiedLogin = login;
                          cx.notify();
                        })
                        .child(this.copiedLogin === login ? "Copied" : "Copy"),
                    ),
                ),
            ]
          : [];
      const start = before + 1 + guidance.length,
        its = mine.length ? mine.map((r) => `space-${r.w.id}`) : [`empty-${m ?? "local"}`];
      const tallUnder = () => its.reduce((sum, key) => sum + this.heightOf(key), 0);
      this.keys.push(...guidance.map(() => `login-${m}`), ...(t.motion.folds.has(under) ? [under] : folded ? [] : its));
      const items = [
        cell(head),
        ...guidance,
        ...t.motion.spread(under, !folded, () =>
          ended(
            mine.length ? mine.map(draw) : [loading(m) ? loadingRow(m) : cell(empty)],
            m === machineNames.at(-1) ? "line" : "heading",
          ),
        ),
      ];
      const first = folded ? -1 : mine.findIndex((r) => r.w.active);
      if (first >= 0) this.activeAt = start + first;
      before += items.length;
      return items;
    });
  }

  // Only what's unusual, after the name: "herdr  spike \u21912 \u21931". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one.
  // `lead`: what sits before the name, its icon and the gap after it; `shown`: the name as drawn.
  gitTail(id, g, tree, name, t, b, lead, shown, at) {
    // A press on a count shows what it counts, and one on the rest of the row goes to the space.
    const opens = (part, compare) => (el) =>
      el
        .map(lightsWords(t, `${part}-${id}`, { x: 2, inside: true })) // Half of what's between two counts, so no two lights meet.
        .on_click((_e, cx) => {
          cx.stop_propagation();
          openChange({ id: `${part}-${id}`, folder: at.cwd, on: at.on, compare });
          cx.notify();
        });
    const { repo, branch } = placeOf(g, tree, name);
    const place = repo || branch,
      placePx = (repo ? textPx(repo, TEXT) : 0) + (repo && branch ? FACT_GAP : 0) + (branch ? codeWordsPx(branch) : 0);
    // Under its width thresholds a mark goes; past them, ahead and behind give way and then the
    // line counts, whenever the name would get less than its floor. The badge never goes.
    // 32: the list's and the row's 8px on each side; then the name's gap, and the 5px between
    // the repo and branch and the marks, when they're there.
    const room = this.width - 32 - lead - (place ? GAP + 5 : GAP) - Math.min(NAME_FLOOR_PX, textPx(shown, TEXT));
    const parts = {
      aheadBehind: [
        g.ahead > 0 && figuresPx(`↑${thousands(g.ahead)}`, TEXT),
        g.behind > 0 && figuresPx(`↓${thousands(g.behind)}`, TEXT),
      ].filter(Boolean),
      badge: b?.pr ? [textPx(b.pr, TEXT)] : [],
      lines:
        b?.added || b?.removed
          ? [
              [b.added && figuresPx(b.added, TEXT), b.removed && figuresPx(b.removed, TEXT)]
                .filter(Boolean)
                .reduce((sum, px) => sum + px + 5, -5),
            ]
          : [],
    };
    const marksPx = (kept) => {
      const all = kept.flatMap((part) => parts[part]);
      return all.reduce((sum, px) => sum + px, 0) + 5 * Math.max(0, all.length - 1);
    };
    let aheadBehind = this.width >= AHEAD_BEHIND_MIN_PX;
    let lines = this.width >= LINES_MIN_PX && Boolean(b?.added || b?.removed);
    const kept = () => ["badge", aheadBehind && "aheadBehind", lines && "lines"].filter(Boolean);
    if (marksPx(kept()) > room) aheadBehind = false;
    if (marksPx(kept()) > room) lines = false;
    // What the whole name and the marks leave the repo and branch: under 40px
    // (or their own width) they would read as a stub like "…ma", so they drop, as a squeezed
    // folder does in the panels.
    const nameNeeds = textPx(shown, TEXT) - Math.min(NAME_FLOOR_PX, textPx(shown, TEXT));
    const placeRoom = room - nameNeeds - marksPx(kept());
    const where = place && placeRoom >= Math.min(NAME_FLOOR_PX, placePx) ? place : "";
    // A branch says more than its repo, so where both don't fit it has the room alone.
    const kin = !branch || placePx <= placeRoom ? repo : "";
    const hasMarks = (aheadBehind && (g.ahead > 0 || g.behind > 0)) || Boolean(b?.pr) || lines;
    // Cut at a slash or a dash, so what's left starts on a whole word: "…/move-saved-cards". It has a little more room than
    // the parts above were let in by: the name draws narrower than it's measured, and with no marks their 5px is free.
    const endRoom = placeRoom + (hasMarks ? 0 : 5) + Math.floor(textPx(shown, TEXT) * (1 - DRAWN));
    const ends = [branch, ...[...(branch || "").matchAll(/[/-]/g)].map(({ index }) => `…${branch.slice(index)}`)],
      end = ends.find((part) => part && codeWordsPx(part) <= endRoom) ?? branch;
    // Two parts beside the name, so the repo and branch truncate first; an empty
    // part is left out, since the row's gap would still space it. mr(-3): the row's
    // 8px gap, less 3, leaves the marks' own 5px after the branch.
    // Cut at the start: branches share a long prefix like tommyxchow/ and differ at the end.
    const cut = () => div().min_w(0).truncate().text_ellipsis_start().text_right();
    const whereText = h_flex()
      .id(`where-${id}`)
      .flex_1()
      .min_w(0)
      .justify_end()
      .items_baseline()
      .text_color(t.dim)
      // Said whole only where it's cut, or near it, since the width of its letters is an estimate.
      .map(tipOn(t, `where-${id}`, placePx > placeRoom - 8 && where && { title: repo || null, code: branch || null }))
      .when(hasMarks, (el) => el.mr(-3))
      .when(Boolean(kin), (el) =>
        el.child(
          cut()
            .when(Boolean(branch), (e) => e.flex_none().mr(FACT_GAP))
            .child(kin),
        ),
      )
      .when(Boolean(branch), (el) => el.child(cut().map(codeWords()).child(end)));
    const marks = h_flex()
      .flex_none()
      .when(!where, (el) => el.ml_auto())
      .gap(5)
      .items_center()
      .text_color(t.dim)
      .when(aheadBehind && g.ahead > 0, (el) =>
        el.child(
          div()
            .id(`ahead-${id}`)
            .flex_none()
            .map(opens("ahead", "unpushed"))
            .map(tipOn(t, `ahead-${id}`, `${count(g.ahead, "commit")} to push`))
            .child(figures(`\u2191${thousands(g.ahead)}`, TEXT)),
        ),
      )
      .when(aheadBehind && g.behind > 0, (el) =>
        el.child(
          div()
            .id(`behind-${id}`)
            .flex_none()
            .map(tipOn(t, `behind-${id}`, `${count(g.behind, "commit")} to pull`))
            .child(figures(`\u2193${thousands(g.behind)}`, TEXT)),
        ),
      )
      .when(Boolean(b?.pr), (el) =>
        el.child(
          div()
            .id(`badge-${id}`)
            .flex_none()
            .text_color(badgeColor(t, b.pr))
            .map(tipOn(t, `badge-${id}`, badgeTip(t, b.pr)))
            .child(b.pr),
        ),
      )
      .when(lines, (el) =>
        el.child(
          h_flex()
            .id(`lines-${id}`)
            .flex_none()
            .gap(5)
            .map(opens("lines", "uncommitted"))
            .map(tipOn(t, `lines-${id}`, notCommitted(t, b)))
            .when(Boolean(b.added), (el) => el.child(div().text_color(t.added_words).child(figures(b.added, TEXT))))
            .when(Boolean(b.removed), (el) => el.child(div().text_color(t.removed).child(figures(b.removed, TEXT)))),
        ),
      );
    return [where && whereText, hasMarks && marks].filter(Boolean);
  }

  row({ w, i, g, known, b, tree, cwd, on: machine }, t, fill, fromIndex, sp) {
    const on = w.active;
    const emoji = EMOJI.exec(w.name)?.[0];
    const shown = emoji && !tree ? w.name.slice(emoji.length).trimStart() : w.name;
    // The icon before the name and the row's gap after it: a worktree's indent and branch
    // glyph, or the dot or emoji in an icon's slot.
    const lead = tree ? 2 * INDENT_PX : INDENT_PX;
    const tail = g ? this.gitTail(w.id, g, tree, w.name, t, b, lead, shown, { cwd, on: machine }) : [];
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .h(ROW)
      .flex_none()
      .justify_center()
      .rounded(lookOf(t).corner)
      .when(on, (el) => el.bg(t.selected))
      .map((el) => (this.holds() ? el.cursor_grabbing() : el.cursor_pointer()))
      .map(lights(t, `space-${w.id}`, on ? picked(t) : {}))
      .when(this.pressed === w.id && this.over !== w.id, (el) => el.opacity(FADE.off))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, (el) =>
        el.child(
          div()
            .absolute()
            .left(0)
            .right(0)
            .h(2)
            .bg(t.picked)
            .when(fromIndex < i, (line) => line.bottom(0))
            .when(fromIndex > i, (line) => line.top(0)),
        ),
      )
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
        this.outside = false;
      })
      .on_mouse_move((_e, cx) => {
        if (this.pressed === null) return;
        const source = sp.find((s) => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex((s) => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", (e, cx) => {
        putOut(t, cx);
        this.menu(w, e, known ? g : undefined);
      })
      .child(
        h_flex()
          // As an agent row's: both mark columns center on the same x, so the names start on
          // the agent titles' column.
          .gap(GAP)
          .items_center()
          .when(Boolean(tree), (el) =>
            el.pl(INDENT_PX).child(iconFirst(firstIcon("mods/tc-docs/git-branch.svg").text_color(t.dim))),
          )
          .when(!tree, (el) => el.child(iconFirst(emoji ? div().child(emoji) : div().size(10).rounded(3).bg(fill))))
          // The name takes the room its letters need before the repo and branch get any. Beside marks
          // it also keeps a floor, which gitTail leaves room for by dropping them.
          .child(
            div()
              .id(`name-${w.id}`)
              .min_w(tail.length > 0 ? Math.min(NAME_FLOOR_PX, textPx(shown, TEXT)) : 0)
              .truncate()
              .map(rowWeight)
              .text_color(t.foreground)
              .child(shown),
          )
          .children(tail),
      );
  }

  // The folded sidebar's: its letter on its color, or its emoji, since the colors alone come round again after a few. How its
  // agents are is in the counts under it, and its tooltip has what its row says after the name.
  compact(space, t, fill) {
    const { w, g, known } = space;
    const emoji = EMOJI.exec(w.name)?.[0],
      nth = spaces().findIndex((one) => one.id === w.id) + 1,
      { corner } = lookOf(t);
    return railCell(
      h_flex()
        .id(`space-${w.id}`)
        .w(RAIL_W)
        .h(CELL)
        .mb(BETWEEN)
        .rounded(corner)
        .justify_center()
        .items_center()
        .cursor_pointer()
        .when(w.active, (el) => el.bg(t.selected))
        .map(lights(t, `space-${w.id}`, w.active ? picked(t) : {}))
        .on_click(() => run("space.select", { id: w.id }))
        .on_mouse_down("right", (e, cx) => {
          putOut(t, cx);
          this.menu(w, e, known ? g : undefined);
        })
        .map(tipOn(t, `space-${w.id}`, { title: w.name, keys: keysFor("space.select", nth), ...factsOf(space, t) }))
        .child(emoji ? div().text_size(typeSize.lead).child(emoji) : letterMark(w.name, fill)),
    );
  }

  rows(t, collapsed, sp) {
    const ms = machines();
    const colors = { ...(shared("space.colors") ?? {}) };
    let changed = false;
    // Absent spaces can be on a machine whose layout has not loaded yet.
    if (
      sp.length &&
      this.machinesLoaded &&
      ms.length &&
      ms.every((m) => m.layout === "ready") &&
      this.machines.every((m) => m.state === "connected" && ms.some((slot) => slot.name === m.name))
    ) {
      const ids = new Set(sp.map((p) => p.id));
      for (const id of Object.keys(colors)) {
        if (ids.has(id)) continue;
        delete colors[id];
        changed = true;
      }
    }
    const counts = new Map(PALETTE.map(([token]) => [token, 0]));
    for (const color of Object.values(colors)) if (counts.has(color)) counts.set(color, counts.get(color) + 1);
    for (const p of sp) {
      if (colors[p.id] || p.name === "~") continue;
      let color = DEFAULT_COLOR;
      for (const [token, count] of counts) if (count < counts.get(color)) color = token;
      colors[p.id] = color;
      counts.set(color, counts.get(color) + 1);
      changed = true;
    }
    if (changed) setShared("space.colors", colors);
    return this.grouped(t, collapsed, sp, ms, colors);
  }
}
