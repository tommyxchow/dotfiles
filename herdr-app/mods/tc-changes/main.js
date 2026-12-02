// A repo's changes beside the terminals, per session, with line comments sent to that session.
//
// Modified by tc from Herdr's shipped `changes` mod (version in mod.json), under
// the Apache License 2.0 (herdr-app/LICENSE in the dotfiles repo). Changes:
// - Sessions: a strip under the header, "Follow focus" first and then every live
//   agent whose folder is a git checkout, labelled by its name or else its folder,
//   with Herdr's agent status mark, so an hq worker's worktree is one click away.
// - Diff base: from where the branch left the default branch (origin/HEAD when its
//   target exists, else origin/main, origin/master, main, master) to the working
//   tree, plus untracked files, so a worker's committed slices show too; the header
//   names that base and the commit count when it isn't HEAD.
// - Big changes: the file list is a virtual list of up to 5,000 files with a
//   "Filter files" box past 8; lockfiles, minified, map and snapshot files, and
//   diffs over 4,000 changed lines start hidden behind "Show diff"; a shown diff
//   draws up to 20,000 lines and says when it stops.
// - Reading: a file header with previous/next buttons and "n of N"; syntax colors
//   in Files' palette; changed words marked in paired removed/added lines. The
//   diff rows, tokenizer and the other pure helpers moved to diff.js (tested in
//   diff.test.mjs), the wide-glyph regex and untab among them.
// - Comments: press and drag across diff lines to select them, Shift-click to
//   extend; Copy puts the selected lines on the clipboard, as does Ctrl/Cmd+C
//   while the panel has the keyboard; a comment box adds a note on those lines,
//   and Escape clears the selection; commented lines get an accent bar; pending
//   comments are listed per repo folder, kept in localStorage, open their line
//   when clicked, and go as one `hc send` message to the shown session's agent
//   (the pinned one, or the focused pane's agent when following focus).
// - View options, kept in localStorage: compare against the branch base (the
//   default), uncommitted changes (HEAD) or the last commit (HEAD~1); hide
//   whitespace changes (`git diff -w`); show the whole file around the changes.
//   The whitespace and whole-file icons are Lucide's (ISC), like Herdr's own.
// - Review: previous/next change buttons in the file header, wrapping within
//   the file; a Viewed checkbox per file, remembered per repo and compare option
//   until the file's diff changes (its counts, or an untracked file's blob hash),
//   with viewed files dimmed and "n of N viewed" in the header.
// - Find in the open diff: Ctrl/Cmd+F, the file header's search button or the
//   find command opens a find box with a match count and previous/next (Enter,
//   Shift+Enter); matches are tinted, the current one stronger; Escape closes it.
// - Renames: the file list and the diffs keep git's rename detection (no
//   --no-renames), so a moved file shows as "old → new" with its real changes.
// - Commands for keys.json or `herdr-app do tc-changes.<command>`: next-session,
//   prev-session, next-file, prev-file, next-change, prev-change, toggle-viewed,
//   find, find=<text>, send, compare-branch, compare-uncommitted, compare-last,
//   toggle-whitespace, toggle-whole-file.
// - The commit box is hidden while a session is pinned and in Herdr worktrees,
//   so the panel never commits into a worker's checkout behind its back.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { spaces, panes, focused, terminals, exec, hc, readTextFile, watchFolder, theme, settings, window, nextCommand } from "herdr";
import { LIMITS, COMPARE, displayColumns, diffRows, mark, tokenize, segments, syntaxFor, hiddenReason, filterFiles, rowAt, lineLabel, quoteRows, reviewMessage, sendFailure, readOptions, diffFlags, changeStarts, stepChange, applyViewed, parseNameStatus, parseNumstat, findMatches } from "./diff.js";

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map();

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]), now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable = scan?.status?.code === 0 && Date.now() < scan.pollAt
      && (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async cx => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd: root, on });
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(), duration = finished - next.started;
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

const machineOf = (address) => address?.includes("/") ? address.split("/")[0] : null;
const basename = (path) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
const isAgent = (t) => t && t.state === "live" && Boolean(t.report || t.agent);
const rootKey = (on, cwd) => JSON.stringify([on, cwd]);
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const plural = (n, one, many) => n === 1 ? `1 ${one}` : `${thousands(n)} ${many}`;
// A folder's root is looked up again after this long, in case the checkout moved.
const ROOT_TTL = 60000;
// Syntax coloring needs every row before it (block comments), so very long diffs stay plain.
const TOKEN_ROWS = 3000;
const FILE_ROW = 28, FILE_LIST_MAX = 280, FILTER_AFTER = 8;
const WORKTREE = /[\\/]\.herdr[\\/]worktrees[\\/]/;

// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie):
// the folder watch would see it, and every refresh would start the next one.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const countLines = (text) => text ? text.split("\n").length - Number(text.endsWith("\n")) : 0;

// The diff was laid out for 11px text: 20px rows, 7px characters.
const rowHeight = size => Math.ceil(size * 1.8), charWidth = size => size * 0.64;

// Where the diff starts: where HEAD left the default branch, or HEAD itself.
async function branchBase(git) {
  const head = (await git(["rev-parse", "HEAD"])).stdout.trim();
  const exists = async (ref) => (await git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])).code === 0;
  let ref = null;
  // origin/HEAD can name a branch that a rename and a prune since removed.
  const origin = await git(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  if (origin.code === 0 && origin.stdout.trim() && await exists(origin.stdout.trim())) ref = origin.stdout.trim();
  for (const name of ref ? [] : ["origin/main", "origin/master", "main", "master"]) {
    if (await exists(name)) { ref = name; break; }
  }
  if (!ref) return { sha: head, ahead: 0 };
  const merged = await git(["merge-base", "HEAD", ref]);
  const sha = merged.code === 0 ? merged.stdout.trim() : head;
  if (sha === head) return { sha, ahead: 0 };
  const count = await git(["rev-list", "--count", `${sha}..HEAD`]);
  return { sha, ref, ahead: Number(count.stdout.trim()) || 0 };
}

// Git's empty tree, for the last-commit view of a repo's first commit (SHA-1 repos).
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

// What the diff runs against, by the Compare option.
async function compareBase(git, compare) {
  if (compare === "branch") return branchBase(git);
  if (compare === "uncommitted") return { sha: "HEAD" };
  const parent = await git(["rev-parse", "--verify", "--quiet", "HEAD~1^{commit}"]);
  return { sha: parent.code === 0 ? "HEAD~1" : EMPTY_TREE };
}

const COMPARE_LABELS = { branch: "Branch", uncommitted: "Uncommitted", last: "Last commit" };
const EMPTY_TEXT = { branch: "No changes on this branch", uncommitted: "No uncommitted changes", last: "No changes since the commit before HEAD" };

const HIDDEN_TEXT = { lockfile: "Lockfile changes are hidden", generated: "Generated file changes are hidden" };

export default class Changes extends View {
  init(_props, cx) {
    this.files = []; this.rows = []; this.longest = 0; this.gutterChars = 4; this.message = ""; this.handle = cx.focus_handle();
    this.roots = new Map(); this.pinned = null; this.sel = null; this.draft = ""; this.base = null;
    this.filter = ""; this.revealed = new Set(); this.diffScroll = VirtualListScrollHandle.new(); this.fileScroll = VirtualListScrollHandle.new();
    this.options = readOptions(localStorage.getItem("options"));
    this.input = InputState.new({ placeholder: "Commit message" });
    this.input.on("change", (_e, cx) => {
      const hadMessage = Boolean(this.message.trim());
      this.message = this.input.value();
      if (hadMessage !== Boolean(this.message.trim())) cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.commit(cx));
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.comment = InputState.new({ placeholder: "Comment on these lines, Enter to add" });
    this.comment.on("change", (_e, cx) => {
      const hadDraft = Boolean(this.draft.trim());
      this.draft = this.comment.value();
      if (hadDraft !== Boolean(this.draft.trim())) cx.notify();
    });
    this.comment.on("submit", (_e, cx) => this.addComment(cx));
    this.comment.on("focus", (_e, cx) => { this.commenting = true; cx.notify(); });
    this.comment.on("blur", (_e, cx) => { this.commenting = false; cx.notify(); });
    this.query = ""; this.matches = []; this.matchesByRow = new Map(); this.findAt = -1;
    this.findInput = InputState.new({ placeholder: "Find in this diff" });
    this.findInput.on("change", (_e, cx) => { this.setQuery(this.findInput.value()); cx.notify(); });
    this.findInput.on("submit", (e, cx) => { this.stepFind(e?.shift ? -1 : 1); cx.notify(); });
    this.findInput.on("focus", (_e, cx) => { this.finding = true; cx.notify(); });
    this.findInput.on("blur", (_e, cx) => { this.finding = false; cx.notify(); });
    this.filterInput = InputState.new({ placeholder: "Filter files" });
    this.filterInput.on("change", (_e, cx) => { this.filter = this.filterInput.value(); cx.notify(); });
    this.filterInput.on("focus", (_e, cx) => { this.filtering = true; cx.notify(); });
    this.filterInput.on("blur", (_e, cx) => { this.filtering = false; cx.notify(); });
    this.refresh(cx);
    cx.timer.every(500, cx => { this.resolveRoots(cx); this.refreshIfDue(cx); });
    cx.spawn(async cx => {
      for (;;) {
        const command = String(await nextCommand()).replace(/^tc-changes\./, "");
        if (command === "next-session") this.step(1, cx);
        else if (command === "prev-session") this.step(-1, cx);
        else if (command === "next-file") this.stepFile(1, cx);
        else if (command === "prev-file") this.stepFile(-1, cx);
        else if (command === "next-change") this.stepChange(1);
        else if (command === "prev-change") this.stepChange(-1);
        else if (command === "toggle-viewed") this.toggleViewed(cx);
        else if (command === "find") this.openFind();
        else if (command.startsWith("find=")) this.openFind(command.slice(5));
        else if (command === "send") this.send(cx);
        else if (command.startsWith("compare-") && COMPARE.includes(command.slice(8))) this.setOption("compare", command.slice(8), cx);
        else if (command === "toggle-whitespace") this.setOption("hideWhitespace", !this.options.hideWhitespace, cx);
        else if (command === "toggle-whole-file") this.setOption("wholeFile", !this.options.wholeFile, cx);
        cx.notify();
      }
    });
  }

  // The folder shown: the pinned session's, else the focused pane's.
  location() {
    if (this.pinned) {
      const t = terminals().find(t => t.address === this.pinned);
      if (isAgent(t) && t.cwd) return { cwd: t.cwd, on: machineOf(t.address), target: t.address };
      this.pinned = null; // It ended: fall back to following focus.
    }
    const space = spaces().find((s) => s.active), f = focused();
    const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
    const on = f?.pane === null ? machineOf(f.terminal) : space?.machine ?? null;
    const target = isAgent(terminals().find(t => t.address === f?.terminal)) ? f.terminal : null;
    return { cwd: pane?.cwd || f?.cwd || space?.folder, on, target };
  }

  key() {
    const { cwd, on } = this.location();
    return JSON.stringify({ cwd, on });
  }

  // Finds each live agent's checkout in the background; render reads the cache.
  resolveRoots(cx) {
    if (this.resolving) return;
    const now = Date.now();
    const stale = terminals().filter(t => isAgent(t) && t.cwd).filter(t => {
      const cached = this.roots.get(rootKey(machineOf(t.address), t.cwd));
      return !cached || now - cached.at > ROOT_TTL;
    });
    if (!stale.length) return;
    this.resolving = true;
    cx.spawn(async cx => {
      let changed = false;
      try {
        for (const t of stale) {
          const on = machineOf(t.address), id = rootKey(on, t.cwd);
          const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: t.cwd, on }).catch(() => null);
          const root = top?.code === 0 ? top.stdout.trim() : null;
          if (this.roots.get(id)?.root !== root) changed = true;
          this.roots.set(id, { root, at: Date.now() });
        }
      } finally {
        this.resolving = false;
        if (changed) cx.notify();
      }
    });
  }

  sessions() {
    const list = [];
    for (const t of terminals()) {
      if (!isAgent(t) || !t.cwd) continue;
      const on = machineOf(t.address), root = this.roots.get(rootKey(on, t.cwd))?.root;
      if (!root) continue;
      list.push({ address: t.address, on, root, name: t.name || basename(root), status: t.status || "idle" });
    }
    const uses = {};
    for (const s of list) uses[s.name] = (uses[s.name] ?? 0) + 1;
    for (const s of list) s.label = uses[s.name] > 1 ? `${s.name} · ${s.address}` : s.name;
    return list;
  }

  // Who a send goes to: the agent in the folder the panel shows.
  target() {
    const { target } = this.location();
    if (!target || !this.root) return null;
    const t = terminals().find(t => t.address === target);
    const label = t?.name || this.sessions().find(s => s.address === target)?.label || target;
    return { address: target, label };
  }

  commentsKey(root = this.root, on = this.on) { return `comments:${on ?? ""}:${root}`; }

  pending(root = this.root, on = this.on) {
    if (!root) return [];
    try { return JSON.parse(localStorage.getItem(this.commentsKey(root, on)) ?? "[]"); }
    catch { return []; }
  }

  setPending(list, root = this.root, on = this.on) {
    if (list.length) localStorage.setItem(this.commentsKey(root, on), JSON.stringify(list));
    else localStorage.removeItem(this.commentsKey(root, on));
  }

  shownFiles() { return filterFiles(this.files, this.filter); }

  selectedRows() {
    if (!this.sel || this.sel.path !== this.open) return [];
    const lo = Math.min(this.sel.a, this.sel.b), hi = Math.max(this.sel.a, this.sel.b);
    return this.rows.slice(lo, hi + 1).filter(r => r.number !== undefined);
  }

  // Diff rows can't hold their own handlers, so the list's frame turns pointer positions into rows.
  rowUnder(event) {
    if (!event.local_position) return -1;
    return rowAt(event.local_position.y, settings().zoom ?? 1, this.diffScroll.offset().y, rowHeight(settings().font_size), this.rows.length);
  }

  pressRow(event, cx) {
    const index = this.rowUnder(event);
    if (index < 0 || this.rows[index].number === undefined || !this.open) return;
    if (event.modifiers.shift && this.sel?.path === this.open) this.sel.b = index;
    else this.sel = { path: this.open, a: index, b: index };
    this.dragging = true; this.sent = null; this.sendError = null; this.copied = null;
    cx.notify();
  }

  dragRow(event, cx) {
    if (!this.dragging) return;
    // A release outside the window sends no mouse-up: the next move without the button ends the drag.
    if (event.pressed_button !== "left") { this.releaseRow(cx); return; }
    const index = this.rowUnder(event);
    if (index < 0 || index === this.sel?.b) return;
    this.sel.b = index;
    // Keep the moving end on screen while dragging past the edge.
    const top = this.diffScroll.offset().y, height = this.diffScroll.viewport_size().height, row = rowHeight(settings().font_size);
    if (index * row < top || (index + 1) * row > top + height) this.diffScroll.scroll_to_item(index);
    cx.notify();
  }

  releaseRow(cx) {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.selectedRows().length) this.comment.focus();
    else this.sel = null;
    cx.notify();
  }

  copySelection(cx) {
    const rows = this.selectedRows();
    if (!rows.length) return;
    cx.write_to_clipboard(quoteRows(rows).join("\n"));
    this.copied = `Copied ${plural(rows.length, "line", "lines")}`;
    cx.notify();
  }

  clearSelection(cx) {
    this.sel = null; this.copied = null; this.draft = ""; this.comment.set_value(""); this.comment.blur();
    cx.notify();
  }

  addComment(cx) {
    const rows = this.selectedRows(), text = this.draft.trim();
    if (!rows.length || !text || !this.root) return;
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.setPending([...this.pending(), { id, path: this.sel.path, lines: lineLabel(rows), quote: quoteRows(rows), marks: rows.map(mark), text }]);
    this.clearSelection(cx);
  }

  removeComment(id, cx) {
    this.setPending(this.pending().filter(c => c.id !== id));
    cx.notify();
  }

  openComment(c, cx) {
    this.revealed.add(c.path);
    this.jump = c.marks[0];
    if (this.open === c.path) this.jumpToMark();
    else this.pick(c.path, cx, true);
    cx.notify();
  }

  jumpToMark() {
    if (!this.jump) return;
    const index = this.rows.findIndex(row => row.number !== undefined && mark(row) === this.jump);
    if (index >= 0) this.diffScroll.scroll_to_item(index, "center");
    this.jump = null;
  }

  send(cx) {
    // The comments belong to the folder on screen; a send before a refresh caught up would reach another repo's agent.
    if (this.context?.key !== this.key()) return;
    const list = this.pending(), target = this.target(), root = this.root, on = this.on;
    if (!list.length || !target || this.sending) return;
    this.sending = true; this.sent = null; this.sendError = null;
    cx.spawn(async cx => {
      try {
        const r = await hc(["send", target.address, reviewMessage(list, root)]);
        if (r.code !== 0) throw new Error(sendFailure(r));
        // Comments added or removed while the send was out are left as they are.
        const sent = new Set(list.map(c => c.id));
        this.setPending(this.pending(root, on).filter(c => !sent.has(c.id)), root, on);
        this.sent = `Sent ${plural(list.length, "comment", "comments")} to ${target.label}`;
      } catch (e) {
        this.sendError = `Couldn't send to ${target.label}: ${e?.message ?? e}. Your comments are still here.`;
      } finally {
        this.sending = false;
        cx.notify();
      }
    });
    cx.notify();
  }

  pin(address, cx) {
    this.pinned = address; this.sent = null; this.sendError = null;
    this.clearSelection(cx);
    this.refresh(cx);
  }

  // Moves through "Follow focus" and then each session, wrapping.
  step(by, cx) {
    const order = [null, ...this.sessions().map(s => s.address)];
    const at = Math.max(0, order.indexOf(this.pinned));
    this.pin(order[(at + by + order.length) % order.length], cx);
  }

  stepFile(by, cx) {
    const shown = this.shownFiles();
    if (!shown.length) return;
    const at = shown.findIndex(f => f.path === this.open);
    const next = at < 0 ? (by > 0 ? 0 : shown.length - 1) : Math.max(0, Math.min(shown.length - 1, at + by));
    if (shown[next].path !== this.open) this.pick(shown[next].path, cx, true);
    this.fileScroll.scroll_to_item(next);
  }

  // The first and last diff rows on screen, from a scroll offset (the current one by default).
  visibleRows(top = this.diffScroll.offset().y) {
    const row = rowHeight(settings().font_size), height = this.diffScroll.viewport_size().height;
    return [Math.floor(top / row), Math.floor((top + height - 1) / row)];
  }

  // From the change last jumped to while it's on screen, else from the top row shown.
  stepChange(by) {
    if (!this.changes?.length) return;
    const [first, last] = this.visibleRows();
    const anchor = this.changeAt >= first && this.changeAt <= last ? this.changeAt : first;
    this.changeAt = stepChange(this.changes, anchor, by);
    this.diffScroll.scroll_to_item(this.changeAt, "center");
  }

  openFind(text) {
    this.findOpen = true;
    if (text !== undefined) { this.findInput.set_value(text); this.setQuery(text); }
    this.findInput.focus();
  }

  closeFind(cx) {
    this.findOpen = false; this.findInput.set_value(""); this.setQuery(""); this.findInput.blur(); this.handle.focus();
    cx.notify();
  }

  setQuery(text) {
    this.query = text;
    this.findMatchesNow();
    this.findFrom(this.visibleRows());
  }

  // Starts at the first match from the top row shown, like an editor's find, and
  // scrolls to it only when it's off screen, so a reload doesn't jump the view.
  findFrom([top, bottom]) {
    if (!this.matches.length) return;
    this.findAt = Math.max(0, this.matches.findIndex(m => m.row >= top));
    const row = this.matches[this.findAt].row;
    if (row < top || row > bottom) this.diffScroll.scroll_to_item(row, "center");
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
    this.diffScroll.scroll_to_item(this.matches[this.findAt].row, "center");
  }

  viewedKey(root = this.root, on = this.on) { return `viewed:${on ?? ""}:${root}:${this.options.compare}`; }

  viewedStore(root = this.root, on = this.on) {
    try { return JSON.parse(localStorage.getItem(this.viewedKey(root, on)) ?? "{}") ?? {}; }
    catch { return {}; }
  }

  setViewedStore(store, root = this.root, on = this.on) {
    if (Object.keys(store).length) localStorage.setItem(this.viewedKey(root, on), JSON.stringify(store));
    else localStorage.removeItem(this.viewedKey(root, on));
  }

  toggleViewed(cx) {
    const file = this.files.find(f => f.path === this.open), root = this.root, on = this.on, context = this.context;
    if (!file || !root) return;
    if (file.viewed) {
      const store = this.viewedStore(root, on);
      delete store[file.path];
      this.setViewedStore(store, root, on);
      file.viewed = false;
      cx.notify();
      return;
    }
    cx.spawn(async cx => {
      let sig = file.sig;
      if (file.fresh) {
        const r = await exec("git", [...READ, "hash-object", "--", file.path], { cwd: root, on });
        if (r.code !== 0 || !this.current(context)) return;
        sig = `blob:${r.stdout.trim()}`;
      }
      const store = this.viewedStore(root, on);
      store[file.path] = sig;
      this.setViewedStore(store, root, on);
      file.sig = sig; file.viewed = true;
      cx.notify();
    });
  }

  reveal(cx) {
    if (!this.open) return;
    this.revealed.add(this.open);
    this.pick(this.open, cx, true);
  }

  // Forced, so it runs while the window is in the background too. A load already
  // out under the old options throws its result away and starts this one when it ends.
  setOption(name, value, cx) {
    if (this.options[name] === value) return;
    this.options = { ...this.options, [name]: value };
    localStorage.setItem("options", JSON.stringify(this.options));
    this.refresh(cx, true);
    cx.notify();
  }

  refreshIfDue(cx) {
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading || this.busy) return;
    const now = Date.now();
    if (context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async cx => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root);
          const paths = await watch.pending;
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

  // One visit to a folder: results from an earlier visit to the same folder are stale too.
  current(context) {
    return this.context === context && this.key() === context.key;
  }

  refresh(cx, force = false) {
    const { cwd, on } = this.location(), next = this.key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      this.context?.watch?.pending?.cancel();
      this.context = { key: next, on, dirtyAt: 0 }; this.root = null; this.files = []; this.open = null; this.base = null; this.hidden = null; this.truncated = false;
      this.setLines([]); this.message = ""; this.input.set_value(""); this.error = null; this.note = null; this.closed = false; this.limited = false;
      this.sel = null; this.draft = ""; this.comment.set_value(""); this.filter = ""; this.filterInput.set_value(""); this.revealed = new Set(); this.jump = null;
      this.loading = false;
    }
    // A load left behind in another folder (a slow git, a read that never ends) must not hold this one.
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading || this.busy) return;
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
    const options = this.options;
    cx.spawn(async (cx) => {
      try {
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
        if (!this.current(context)) return;
        if (top.code !== 0) { this.root = null; this.files = []; this.setLines([]); this.open = null; this.error = "Not a git repository"; return; }
        const root = top.stdout.trim(), git = (args) => exec("git", [...READ, ...args], { cwd: root, on });
        this.watch(root, context, cx);
        const scan = await repoStatus(root, on, request, cx, () => this.context === context);
        if (!scan || !this.current(context)) return;
        const { status, started, pollAt, watchAt } = scan;
        context.lastStatus = started;
        context.pollAt = pollAt;
        context.watchAt = watchAt;
        // A failed scan still answers the edit that asked for it: retrying at once would spin.
        if (context.dirtyAt <= started) context.dirtyAt = 0;
        if (scan.error) throw scan.error;
        if (status.code !== 0) throw new Error(status.stderr);
        if (request.urgent && request.after > started) context.catchUp = true;
        const entries = status.stdout.split("\0").filter(Boolean);
        const conflicts = new Set(entries.filter(entry => {
          const xy = entry.slice(0, 2);
          return xy.includes("U") || xy === "AA" || xy === "DD";
        }).map(entry => entry.slice(3)));
        const hasHead = (await git(["rev-parse", "--verify", "HEAD"])).code === 0;
        const base = hasHead ? await compareBase(git, options.compare) : null;
        const flags = diffFlags(options);
        // Tracked changes: from the base to the working tree, or with no commit yet, what's staged and not.
        const tracked = [];
        if (base) {
          const names = await git(["diff", base.sha, "--name-status", "-z", ...flags]);
          if (names.code !== 0) throw new Error(names.stderr);
          tracked.push(...parseNameStatus(names.stdout));
        } else {
          for (const entry of entries) if (!entry.startsWith("??")) tracked.push({ letter: entry.slice(0, 2).includes("D") ? "D" : "A", path: entry.slice(3) });
        }
        const stats = {};
        const results = !tracked.length ? [] : base ? [await git(["diff", base.sha, "--numstat", "-z", ...flags])] : [await git(["diff", "--cached", "--numstat", "-z", "--no-renames", ...flags]), await git(["diff", "--numstat", "-z", "--no-renames", ...flags])];
        for (const result of results) {
          if (result.code !== 0) throw new Error(result.stderr);
          parseNumstat(result.stdout, stats);
        }
        const all = [
          ...tracked.map(({ letter, path, oldPath }) => ({ path, oldPath, status: conflicts.has(path) ? "U" : "DARC".includes(letter) ? letter : "M", fresh: false })),
          ...entries.filter(entry => entry.startsWith("??")).map(entry => ({ path: entry.slice(3), status: "A", fresh: true })),
        ].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
        const files = all.slice(0, LIMITS.maxFiles).map(f => ({ ...f, ...(stats[f.path] ?? { add: 0, del: 0 }) }));
        // Untracked files are hashed only when they carry a viewed mark to check.
        const stored = this.viewedStore(root, on), hashes = {};
        const marked = files.filter(f => f.fresh && stored[f.path] !== undefined).map(f => f.path);
        for (let i = 0; i < marked.length; i += 100) {
          const chunk = marked.slice(i, i + 100), r = await git(["hash-object", "--", ...chunk]);
          if (r.code === 0) r.stdout.trim().split("\n").forEach((sha, k) => { hashes[chunk[k]] = sha; });
        }
        if (!this.current(context)) return;
        if (this.options !== options) return;
        // Read again: a Viewed click during the hashing above wrote a newer copy.
        const kept = applyViewed(files, this.viewedStore(root, on), hashes);
        // Marks for unlisted files are dropped only from a full list: one past the
        // cap, or one that -w left out for having only whitespace changes, isn't gone.
        if (all.length <= LIMITS.maxFiles && !options.hideWhitespace) this.setViewedStore(kept, root, on);
        this.root = root; this.on = on; this.hasHead = hasHead; this.base = base; this.files = files; this.limited = all.length > LIMITS.maxFiles; this.error = null;
        if (this.open && !files.some((f) => f.path === this.open)) { this.open = null; this.hidden = null; this.setLines([]); }
        // The first file's diff shows until you pick another.
        if (!this.open && !this.closed && files.length) this.open = files[0].path;
        if (this.open) {
          try { await this.load(this.open, context); }
          catch { if (this.current(context)) this.setLines(["Cannot preview this diff (too large or unreadable)"]); }
        }
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) this.loading = false;
        // An option changed at any point in this load (setOption's own refresh found it busy): run again under the new one.
        if (this.options !== options && this.current(context)) this.refresh(cx, true);
        cx.notify();
      }
    });
  }

  async load(path, context) {
    const file = this.files.find((f) => f.path === path), root = this.root, on = this.on, options = this.options;
    if (!file) return;
    const shown = this.revealed.has(path);
    // Known-heavy diffs wait for "Show diff" before any git work.
    const reason = shown ? null : hiddenReason(file);
    if (reason) {
      if (this.current(context) && this.open === path) { this.hidden = reason; this.truncated = false; this.setLines([]); }
      return;
    }
    let lines;
    if (file.fresh || (!this.hasHead && file.status === "A")) {
      const text = await readTextFile(`${root}/${path}`, { on }).catch(() => null);
      if (text === null) lines = ["Cannot preview this file (binary, too large, or unreadable)"];
      else if (text.includes("\0")) lines = ["Binary file · no text diff"];
      else {
        file.add = countLines(text);
        // An untracked file's size is only known once read.
        if (!shown && hiddenReason(file)) {
          if (this.current(context) && this.open === path) { this.hidden = hiddenReason(file); this.setLines([]); }
          return;
        }
        lines = [`@@ -0,0 +1,${file.add} @@`, ...text.replace(/\n$/, "").split("\n").slice(0, LIMITS.maxRows).map(l => `+${l}`)];
      }
    } else {
      const r = await exec("git", [...READ, "diff", ...(this.base ? [this.base.sha] : []), ...diffFlags(options, { file: true }), "--no-ext-diff", "--no-textconv", "--no-color", "--", ...(file.oldPath ? [file.oldPath, path] : [path])], { cwd: root, on, timeout: 120000 });
      if (r.code !== 0) throw new Error(r.stderr);
      const all = r.stdout.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
      lines = first < 0 ? [file.binary ? "Binary file changed" : file.oldPath ? `Moved from ${file.oldPath} with no changes` : "No text diff available"] : all.slice(first);
    }
    if (this.current(context) && this.open === path && this.options === options) {
      this.hidden = null;
      this.truncated = lines.length > LIMITS.maxRows;
      this.setLines(lines.slice(0, LIMITS.maxRows).map(line => line.length > 4000 ? line.slice(0, 4000) + "… (line truncated)" : line), syntaxFor(path));
      this.jumpToMark();
    }
  }

  setLines(lines, family = null) {
    // A selection points at row numbers, so it only survives a reload that changed nothing.
    const text = lines.join("\n");
    const changed = text !== this.linesText;
    if (changed) { this.sel = null; this.changeAt = undefined; }
    this.rows = diffRows(lines);
    this.changes = changeStarts(this.rows);
    if (this.query) {
      this.findMatchesNow();
      // A newly opened file starts at its top; scroll_to_item(0) from pick() hasn't run yet.
      if (changed) this.findFrom(this.visibleRows(this.newFile ? 0 : undefined));
    }
    if (lines.length) this.newFile = false;
    this.linesText = text;
    // Tokens once per load; the frame only draws the visible rows' pieces.
    if (family && this.rows.length <= TOKEN_ROWS) {
      let inBlock = false;
      for (const row of this.rows) {
        if (row.number === undefined) { inBlock = false; continue; }
        const result = tokenize(row.text, family, inBlock);
        row.tokens = result.tokens; inBlock = result.inBlock;
      }
    }
    this.longest = Math.max(0, ...this.rows.map(row => displayColumns(row.text)));
    this.gutterChars = Math.max(4, String(Math.max(0, ...this.rows.map(row => row.number ?? 0))).length);
  }

  pick(path, cx, keepOpen = false) {
    this.open = this.open === path && !keepOpen ? null : path; this.hidden = null; this.truncated = false; this.setLines([]); this.note = null;
    this.closed = !this.open; this.newFile = true;
    this.diffScroll.scroll_to_item(0);
    const context = this.context;
    if (this.open) cx.spawn(async (cx) => {
      try { await this.load(path, context); }
      catch (e) { if (this.current(context) && this.open === path) this.note = `Cannot preview this diff (too large or unreadable): ${e}`; }
      cx.notify();
    });
    cx.notify();
  }

  commit(cx) {
    if (!this.message.trim() || !this.root || this.busy || this.loading || this.context?.key !== this.key()) return;
    const root = this.root, on = this.on, context = this.context, message = this.message.trim();
    this.busy = true; this.note = null;
    cx.spawn(async (cx) => {
      try {
        for (const args of [["add", "-A"], ["commit", "-m", message]]) {
          const r = await exec("git", args, { cwd: root, on });
          if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        }
        if (this.current(context)) { this.message = ""; this.input.set_value(""); }
      } catch (e) { if (this.current(context)) this.note = `Commit failed: ${e}`; }
      finally { this.busy = false; this.refresh(cx, true); cx.notify(); }
    });
    cx.notify();
  }

  // On a branch with nothing ahead, the branch view is the uncommitted view, so it says that.
  emptyText(branchDiff) {
    const compare = this.options.compare;
    const text = !this.hasHead ? "No changes yet" : compare === "branch" && !branchDiff ? EMPTY_TEXT.uncommitted : EMPTY_TEXT[compare];
    return this.options.hideWhitespace ? `${text} (whitespace hidden)` : text;
  }

  gutter(size) { return Math.ceil(this.gutterChars * charWidth(size)) + 2; }

  // Files' syntax palette, so a diff reads like the file preview beside it.
  tokenColor(kind, t) {
    return { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 }[kind] ?? t.foreground;
  }

  rowText(row, index, t) {
    const tokens = row.tokens ?? [{ text: row.text, kind: "plain" }];
    const marks = this.matchesByRow.get(index)?.map(m => ({ ...m, current: m.index === this.findAt })) ?? [];
    if (tokens.length === 1 && tokens[0].kind === "plain" && !row.change && !marks.length) return div().flex_1().min_w(0).truncate().child(row.text);
    const strong = row.kind === "+" ? t.ansi2 + "40" : t.ansi1 + "40";
    // Find matches in the editor's yellow, over any word mark; the current one stronger.
    const found = { match: t.ansi3 + "55", current: t.ansi3 + "b0" };
    return h_flex().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().children(segments(tokens, row.change, marks).map(piece =>
      div().flex_none().text_color(piece.match === "current" ? t.background : this.tokenColor(piece.kind, t))
        .when(piece.changed, (e) => e.bg(strong).rounded(2)).when(Boolean(piece.match), (e) => e.bg(found[piece.match]).rounded(2)).child(piece.text)));
  }

  diffRow(row, index, t, size, marked) {
    const { kind, number, text } = row, height = rowHeight(size);
    if (kind === "@") return div().w_full().px(12).h(height).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    const sel = this.sel?.path === this.open && index >= Math.min(this.sel.a, this.sel.b) && index <= Math.max(this.sel.a, this.sel.b);
    const commented = number !== undefined && marked.has(`${kind}${number}`);
    return h_flex().w_full().h(height).flex_none().gap(7).when(kind === "+", (e) => e.bg(t.ansi2 + "18")).when(kind === "-", (e) => e.bg(t.ansi1 + "18"))
      .when(sel, (e) => e.bg(t.selected))
      .when(number !== undefined, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)))
      .child(div().w(3).h_full().flex_none().when(commented, (e) => e.bg(t.accent)))
      .child(div().w(this.gutter(size)).flex_none().text_right().text_color(commented ? t.accent : t.dim).child(number === undefined ? "" : String(number)))
      .child(this.rowText(row, index, t));
  }

  // What sits before a file's name: its folder, after "old path → " for a rename.
  // A rename's prefix is cut from the start, so the arrow and the new folder stay in view.
  pathPrefix(f) {
    const parts = f.path.split("/");
    parts.pop();
    return (f.oldPath ? `${f.oldPath} → ` : "") + (parts.length ? parts.join("/") + "/" : "");
  }

  fileRow(f, t) {
    const name = f.path.split("/").pop();
    return h_flex().h(FILE_ROW).flex_none().px(8).gap(8).items_center().rounded(7).cursor_pointer().when(this.open === f.path, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).when(Boolean(f.viewed), (e) => e.opacity(0.45))
      .child(div().w(14).flex_none().text_size(11).text_color(f.status === "A" ? t.ansi2 : f.status === "D" || f.status === "U" ? t.ansi1 : f.status === "R" || f.status === "C" ? t.ansi4 : t.blocked).child(f.status))
      .child(h_flex().flex_1().min_w(0).child(div().text_color(t.dim).truncate().when(Boolean(f.oldPath), (e) => e.text_ellipsis_start()).child(this.pathPrefix(f))).child(div().max_w(260).min_w(0).flex_none().truncate().child(name)))
      .when(f.add > 0, (e) => e.child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${thousands(f.add)}`))).when(f.del > 0, (e) => e.child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${thousands(f.del)}`)));
  }

  // Herdr's agents list draws status the same way, in compact form.
  statusMark(status, t) {
    if (status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
    if (status === "blocked") return div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
    if (status === "idle") return div().size(7).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
    return div().size(7).flex_none().rounded(4).bg(status === "done" ? t.done ?? t.dim : t.dim + "00");
  }

  // Styled like the tab bar's Files and Changes toggles.
  sessionChip(id, label, selected, status, count, t, onClick) {
    return h_flex().id(id).h(24).px(8).gap(6).items_center().rounded(6).max_w(200).flex_none()
      .bg(selected ? t.selected : t.background).hover((s) => s.bg(t.hover))
      .text_size(12).text_color(selected ? t.foreground : t.muted).on_click((_e, cx) => onClick(cx))
      .when(Boolean(status), (e) => e.child(this.statusMark(status, t)))
      .child(div().min_w(0).truncate().child(label))
      .when(count > 0, (e) => e.child(div().flex_none().text_size(11).text_color(t.accent).child(String(count))));
  }

  // An icon that stays highlighted while its option is on.
  toggleButton(id, icon, on, tip, t, onClick) {
    return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
      .bg(on ? t.selected : t.background).hover((s) => s.bg(t.hover)).tooltip(tip).on_click((_e, cx) => onClick(cx))
      .child(svg(icon).size(14).text_color(on ? t.foreground : t.muted));
  }

  optionsRow(t) {
    const o = this.options;
    return h_flex().flex_none().flex_wrap().gap(3).px(6).py(5).items_center().border_b(1).border_color(t.border)
      .children(Object.entries(COMPARE_LABELS).map(([value, label]) => this.sessionChip(`compare-${value}`, label, o.compare === value, null, 0, t, (cx) => this.setOption("compare", value, cx))))
      .child(div().flex_1())
      .child(this.toggleButton("hide-whitespace", "mods/tc-changes/space.svg", o.hideWhitespace, o.hideWhitespace ? "Whitespace changes hidden" : "Hide whitespace changes", t, (cx) => this.setOption("hideWhitespace", !o.hideWhitespace, cx)))
      .child(this.toggleButton("whole-file", "mods/tc-changes/unfold-vertical.svg", o.wholeFile, o.wholeFile ? "Showing the whole file" : "Show the whole file", t, (cx) => this.setOption("wholeFile", !o.wholeFile, cx)));
  }

  // A small square button, like the panel header's controls; the label is text or an svg.
  iconButton(id, label, enabled, t, onClick, tip) {
    return div().id(id).size(22).flex_none().flex().items_center().justify_center().rounded(5).text_size(13)
      .text_color(enabled ? t.muted : t.dim + "80").when(enabled, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .when(Boolean(tip), (e) => e.tooltip(tip))
      .on_click((_e, cx) => { if (enabled) onClick(cx); }).child(label);
  }

  // GitHub's per-file Viewed checkbox.
  viewedToggle(file, t) {
    return h_flex().id("file-viewed").h(22).px(6).gap(5).flex_none().items_center().rounded(5).cursor_pointer().hover((s) => s.bg(t.hover))
      .text_size(11).text_color(file.viewed ? t.foreground : t.muted).on_click((_e, cx) => this.toggleViewed(cx))
      .child(div().size(13).flex_none().rounded(3).border_1().border_color(file.viewed ? t.solid : t.dim).bg(file.viewed ? t.solid : t.background).flex().items_center().justify_center()
        .when(Boolean(file.viewed), (e) => e.child(svg("mods/workspace-chrome/check.svg").size(10).text_color(t.solid_foreground))))
      .child("Viewed");
  }

  fileHeader(shown, t) {
    const at = shown.findIndex(f => f.path === this.open), file = this.files.find(f => f.path === this.open);
    if (!file) return null;
    const name = file.path.split("/").pop(), hasChanges = !this.hidden && this.changes?.length > 0;
    return h_flex().h(34).flex_none().px(8).gap(6).items_center().border_b(1).border_color(t.border).text_size(12)
      .child(this.iconButton("file-prev", "‹", at > 0, t, (cx) => this.stepFile(-1, cx), "Previous file"))
      .child(this.iconButton("file-next", "›", at >= 0 && at < shown.length - 1, t, (cx) => this.stepFile(1, cx), "Next file"))
      .child(h_flex().id("file-path").flex_1().min_w(0).tooltip(file.oldPath ? `${file.oldPath} → ${file.path}` : file.path).child(div().text_color(t.dim).truncate().when(Boolean(file.oldPath), (e) => e.text_ellipsis_start()).child(this.pathPrefix(file))).child(div().flex_none().max_w(220).truncate().font_semibold().child(name)))
      .when(at >= 0 && shown.length > 1, (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child(`${thousands(at + 1)} of ${thousands(shown.length)}`)))
      .child(this.iconButton("find-open", svg("mods/workspace-chrome/search.svg").size(13), true, t, () => this.openFind(), "Find in this diff (Ctrl+F)"))
      .child(this.iconButton("change-prev", svg("mods/tc-changes/chevron-up.svg").size(14), hasChanges, t, () => this.stepChange(-1), "Previous change"))
      .child(this.iconButton("change-next", svg("mods/workspace-chrome/chevron-down.svg").size(14), hasChanges, t, () => this.stepChange(1), "Next change"))
      .child(this.viewedToggle(file, t));
  }

  findBar(t) {
    const count = this.matches.length, limited = count >= 10000;
    return h_flex().h(36).flex_none().px(8).gap(6).items_center().border_b(1).border_color(t.border)
      .child(div().id("find-text").flex_1().min_w(0).h(26).px(8).flex().items_center().rounded(6).border_1().border_color(this.finding ? t.accent : t.border).cursor_text()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.findInput).h_full().w_full().text_size(12).text_color(t.foreground)))
      .child(div().flex_none().text_size(11).text_color(this.query && !count ? t.ansi1 : t.dim)
        .child(!this.query ? "" : count ? `${thousands(this.findAt + 1)} of ${thousands(count)}${limited ? "+" : ""}` : "No results"))
      .child(this.iconButton("find-prev", svg("mods/tc-changes/chevron-up.svg").size(14), count > 0, t, (cx) => { this.stepFind(-1); cx.notify(); }, "Previous match (Shift+Enter)"))
      .child(this.iconButton("find-next", svg("mods/workspace-chrome/chevron-down.svg").size(14), count > 0, t, (cx) => { this.stepFind(1); cx.notify(); }, "Next match (Enter)"))
      .child(this.iconButton("find-close", svg("mods/workspace-chrome/x.svg").size(13), true, t, (cx) => this.closeFind(cx), "Close (Escape)"));
  }

  hiddenNotice(t) {
    const file = this.files.find(f => f.path === this.open);
    const text = HIDDEN_TEXT[this.hidden] ?? `Large diff hidden: +${thousands(file?.add ?? 0)} −${thousands(file?.del ?? 0)}`;
    return v_flex().flex_1().min_h(0).px(14).py(16).gap(10).items_start().text_size(12)
      .child(div().text_color(t.muted).child(text))
      .child(div().id("show-diff").h(28).px(12).flex().items_center().rounded(8).border_1().border_color(t.border).cursor_pointer().hover((s) => s.bg(t.hover)).text_color(t.foreground).on_click((_e, cx) => this.reveal(cx)).child("Show diff"));
  }

  render(cx) {
    if (this.key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    const t = theme(), size = settings().font_size, add = this.files.reduce((n, f) => n + f.add, 0), del = this.files.reduce((n, f) => n + f.del, 0);
    const enabled = Boolean(this.message.trim() && this.root && !this.busy && !this.loading);
    const sessions = this.sessions(), comments = this.pending(), target = this.target(), shown = this.shownFiles();
    const marked = new Set(comments.filter(c => c.path === this.open).flatMap(c => c.marks));
    const selRows = this.selectedRows(), viewedCount = this.files.filter(f => f.viewed).length;
    const canAdd = Boolean(selRows.length && this.draft.trim());
    const canSend = Boolean(comments.length && target && !this.sending);
    const branchDiff = this.options.compare === "branch" && this.base?.ahead > 0;
    const canCommit = !this.pinned && !WORKTREE.test(this.root ?? "");
    const listHeight = Math.min(Math.max(shown.length, 1) * FILE_ROW + 12, FILE_LIST_MAX);
    return v_flex().id("changes").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if ((e.keystroke === "ctrl-c" || e.keystroke === "cmd-c") && !this.typing && !this.commenting && !this.filtering && !this.finding && selRows.length) { this.copySelection(cx); cx.stop_propagation(); return; }
        if ((e.keystroke === "ctrl-f" || e.keystroke === "cmd-f") && this.open) { this.openFind(); cx.stop_propagation(); cx.notify(); return; }
        if (e.key !== "escape") return;
        if (this.finding) { this.closeFind(cx); cx.stop_propagation(); return; }
        if (this.commenting || this.sel) { this.clearSelection(cx); this.handle.focus(); cx.stop_propagation(); }
        else if (this.filtering) { this.filter = ""; this.filterInput.set_value(""); this.filterInput.blur(); this.handle.focus(); cx.stop_propagation(); cx.notify(); }
        else if (this.typing) { this.typing = false; this.handle.focus(); cx.stop_propagation(); cx.notify(); }
      })
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Changes"))
        .child(div().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child(viewedCount ? `${thousands(viewedCount)} of ${thousands(this.files.length)} viewed` : plural(this.files.length, "file", "files")))
        .when(branchDiff, (e) => e.child(div().min_w(0).truncate().text_size(10).text_color(t.dim)
          .child(`vs ${this.base.ref} · ${plural(this.base.ahead, "commit", "commits")}`)))
        .child(div().flex_1()).child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${thousands(add)}`)).child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${thousands(del)}`)))
      .child(h_flex().flex_none().flex_wrap().gap(3).p(6).border_b(1).border_color(t.border)
        .child(this.sessionChip("session-follow", "Follow focus", !this.pinned, null, 0, t, (cx) => this.pin(null, cx)))
        .children(sessions.map(s => this.sessionChip(`session-${s.address}`, s.label, this.pinned === s.address, s.status, this.pending(s.root, s.on).length, t, (cx) => this.pin(s.address, cx)))))
      .when(Boolean(this.root && this.hasHead), (e) => e.child(this.optionsRow(t)))
      .when(this.files.length > FILTER_AFTER, (e) => e.child(div().flex_none().px(6).pt(6)
        .child(div().id("file-filter").h(28).px(10).flex().items_center().rounded(7).border_1().border_color(this.filtering ? t.accent : t.border).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(Input.new(this.filterInput).h_full().w_full().text_size(12).text_color(t.foreground)))))
      .child(div().h(listHeight).flex_none().relative().border_b(1).border_color(t.border)
        .when(shown.length > 0, (e) => e
          // The padding sits on the list, inside its scroll, so rows run to the border at both ends.
          .child(div().absolute().inset_0().child(v_virtual_list("changes-list", shown.length, FILE_ROW, (i) => shown[i].path, (range) => shown.slice(range.start, range.end).map(f => this.fileRow(f, t))).size_full().p(6).track_scroll(this.fileScroll)
            .on_item_click((path, cx) => this.pick(path, cx))))
          .child(Scrollbar.vertical("changes-list").absolute().inset_0()))
        .when(!shown.length, (e) => e.child(div().p(14).text_color(t.dim).child(this.error || (this.loading ? "Loading changes…" : this.filter ? "No files match" : this.root ? this.emptyText(branchDiff) : "No folder")))))
      .when(this.limited, el => el.child(div().px(12).py(4).text_size(11).text_color(t.dim).child(`Showing the first ${thousands(LIMITS.maxFiles)} changed files`)))
      .when(Boolean(this.open), (e) => e.child(this.fileHeader(shown, t)))
      .when(Boolean(this.open) && Boolean(this.findOpen), (e) => e.child(this.findBar(t)))
      .when(Boolean(this.hidden) && Boolean(this.open), (e) => e.child(this.hiddenNotice(t)))
      .when(!(this.hidden && this.open), (e) => e.child(div().flex_1().min_h(0).relative().font_family(settings().font_family ?? "JetBrains Mono").text_size(size)
        .child(div().id("changes-diff-x").size_full().overflow_x_scrollbar()
          .child(div().id("changes-diff-frame").w_full().min_w(Math.max(300, this.longest * charWidth(size) + this.gutter(size) + 30)).h_full()
            .on_mouse_down("left", (e, cx) => this.pressRow(e, cx))
            .on_window_mouse_move((e, cx) => this.dragRow(e, cx))
            .on_window_mouse_up("left", (_e, cx) => this.releaseRow(cx))
            .child(v_virtual_list("changes-diff", this.rows.length, rowHeight(size), (i) => String(i),
              (range) => this.rows.slice(range.start, range.end).map((row, k) => this.diffRow(row, range.start + k, t, size, marked))).size_full().track_scroll(this.diffScroll))))
        .child(Scrollbar.vertical("changes-diff").viewport_from_layout().absolute().inset_0())
        .when(!this.open && this.files.length > 0, (e) => e.child(div().absolute().top(6).px(12).text_size(11).text_color(t.dim).child("Select a file to view its changes")))))
      .when(this.truncated, (e) => e.child(div().px(12).py(4).text_size(11).text_color(t.dim).border_t(1).border_color(t.border).child(`Showing the first ${thousands(LIMITS.maxRows)} lines of this diff`)))
      .when(Boolean(this.note), (e) => e.child(div().px(10).pb(8).text_size(11).text_color(t.ansi1).child(this.note)))
      .when(selRows.length > 0 && !this.dragging, (e) => e.child(v_flex().flex_none().p(10).gap(6).border_t(1).border_color(t.border)
        .child(h_flex().gap(6).items_center().text_size(11)
          .child(div().flex_1().min_w(0).truncate().text_color(this.copied ? t.ansi2 : t.muted).child(this.copied ?? `${basename(this.sel.path)}:${lineLabel(selRows)}`))
          .child(div().id("selection-copy").px(6).h(20).flex().items_center().rounded(4).cursor_pointer().text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.copySelection(cx)).child("Copy"))
          .child(div().id("comment-cancel").px(6).h(20).flex().items_center().rounded(4).cursor_pointer().text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.clearSelection(cx)).child("Cancel")))
        .child(h_flex().gap(8)
          .child(div().id("comment-text").flex_1().min_w(0).h(32).px(10).flex().items_center().rounded(8).border_1().border_color(this.commenting ? t.accent : t.border).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.comment).h_full().text_size(12).text_color(t.foreground)))
          .child(div().id("comment-add").h(32).px(14).flex().items_center().rounded(8).bg(canAdd ? t.solid : t.raised).text_color(canAdd ? t.solid_foreground : t.dim).text_size(12).when(canAdd, (e) => e.cursor_pointer()).on_click((_e, cx) => this.addComment(cx)).child("Add")))))
      .when(comments.length > 0 || Boolean(this.sent || this.sendError), (e) => e.child(v_flex().flex_none().px(6).pt(6).gap(2).border_t(1).border_color(t.border)
        .when(comments.length > 0, (e) => e
          .child(h_flex().h(32).px(8).gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold().child(plural(comments.length, "comment", "comments")))
            .child(div().id("comments-send").h(28).px(12).flex().items_center().rounded(8).max_w(200).bg(canSend ? t.solid : t.raised).text_color(canSend ? t.solid_foreground : t.dim).text_size(12).when(canSend, (e) => e.cursor_pointer()).on_click((_e, cx) => this.send(cx))
              .child(div().min_w(0).truncate().child(this.sending ? "Sending…" : target ? `Send to ${target.label}` : "Send"))))
          // Bottom padding inside the scroll, so the last comment meets the border when scrolled.
          .child(v_flex().id("comments-list").max_h(140).overflow_y_scroll().pb(6).gap(2).children(comments.map(c => h_flex().id(`comment-${c.id}`).h(28).flex_none().px(8).gap(8).items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).text_size(11)
            .on_click((_e, cx) => this.openComment(c, cx))
            .child(div().flex_none().max_w(140).truncate().text_color(t.muted).child(`${basename(c.path)}:${c.lines}`))
            .child(div().flex_1().min_w(0).truncate().child(c.text))
            .child(div().id(`comment-remove-${c.id}`).flex_none().px(4).rounded(4).text_color(t.dim).hover((s) => s.bg(t.raised).text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); this.removeComment(c.id, cx); }).child("×")))))
          .when(!target, (e) => e.child(div().px(8).pb(6).text_size(11).text_color(t.dim).child("No agent runs in this folder, so there's nowhere to send these. Pick a session above."))))
        .when(Boolean(this.sent), (e) => e.child(div().px(8).pb(6).text_size(11).text_color(t.ansi2).child(this.sent)))
        .when(Boolean(this.sendError), (e) => e.child(div().px(8).pb(6).text_size(11).text_color(t.ansi1).child(this.sendError)))))
      .when(canCommit, (e) => e.child(h_flex().flex_none().p(10).gap(8).border_t(1).border_color(t.border)
        .child(div().id("commit-message").flex_1().min_w(0).h(32).px(10).flex().items_center().rounded(8).border_1().border_color(this.typing ? t.accent : t.border).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
        .child(div().id("commit").h(32).px(14).flex().items_center().rounded(8).bg(enabled ? t.solid : t.raised).text_color(enabled ? t.solid_foreground : t.dim).text_size(12).when(enabled, (e) => e.cursor_pointer()).on_click((_e, cx) => this.commit(cx)).child(this.busy ? "Committing…" : "Commit"))));
  }
}
