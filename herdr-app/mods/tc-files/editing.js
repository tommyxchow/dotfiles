// A small edit to the file open in Files, for one copy of the panel: what's typed, how it's saved, and the strip under the code that
// says where it stands. The words are kept as they're typed (drafts.js), and nothing is saved until you press Save.
//
// The code box is there only while you type, and else the file is drawn as code to read (code-view.js). Your place is kept from one to the other
// (code-place.js).

import { div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { scrollBar } from "./shared/scroll-bar.js";
import { exec, props, readTextFile, settings, window, writeTextFile } from "herdr";
import { solidButton, textButton } from "./shared/buttons.js";
import { colorOf } from "./shared/code-colors.js";
import { codeFont } from "./shared/code-font.js";
import { agoShort, byPath, count } from "./shared/format.js";
import { BAR, TEXT, WORDS_TALL, lookOf, textStyle, buttonSide, distance, EDGE } from "./shared/look.js";
import { failed } from "./shared/notice.js";
import { sessionList } from "./shared/sessions.js";
import { TOKEN_CHARS, syntaxFor, tokenize } from "./shared/syntax.js";
import { tipOn } from "./shared/tip.js";
import { isSwapping } from "./shared/handoff.js";
import { keysWith } from "./code-place.js";
import { asSaved, bothIn, byWord, differs, indentOf, stretch, versus } from "./edit.js";
import {
  BUILD,
  beat,
  draftOf,
  drafts,
  dropDraft,
  flush,
  holds,
  isDue,
  isElsewhere,
  isOwnSave,
  isUnsaved,
  keepDraft,
  leftOpen,
  letGo,
  news,
  noteSave,
  samePath,
  take,
  areWritten,
  asides,
  takesIn,
  writeDrafts,
} from "./drafts.js";
import { joinBoxes } from "./shared/one-box.js";
import { offeredUndo } from "./shared/undo-time.js";
import { called } from "./shared/session-name.js";

// Up to this many letters each key's words are kept at once. Reading more takes longer than a key may, so those wait for a pause.
const AT_ONCE = 200_000,
  PAUSE_MS = 250;
// Another session's change is worth saying for this long: a turn's edits to one file are seldom further apart.
const RECENT_MS = 5 * 60_000;
// A place that differs shows this many lines of each side, about half a panel, and says how many more there are.
const SHOWN = 24;
// Lines of both versions on one page of them, since Herdr drops a draw that takes too long, and the choices with it.
const PAGE = 60;
const GONE = "Deleted while you typed";
// A second press of "See both" lands where the choices come up, so they don't take one this soon.
const READ_MS = 500;
// The two versions stand side by side from this much code on, so each keeps about 40 letters a line.
const SIDES = 700;

const copyOf = () => JSON.stringify(props() ?? null);
const write = (cx) => writeDrafts((ms) => cx.sleep(ms));
// The file a reload left open to type in, for the copy that starts in its place.
export const wasOpen = () => leftOpen(copyOf());

const key = () => (window()?.platform === "macos" ? "⌘S" : "Ctrl S");
export const unsavedDot = (t, color = t.foreground) => div().size(7).flex_none().rounded_full().bg(color);

export class Editing {
  constructor(panel, keeps) {
    this.panel = panel;
    this.bothScroll = ScrollHandle.new();
    this.keeps = keeps;
    this.now = null; // The edit under way: { file, code, base, theirs, lost, dirty, both, saving, thrown, wroteAt }.
    this.held = null; // The keys typed while a page is read again as code, as { file, keys }. They go into its box once.
    this.drew = news(); // What came from the folder by the last look.
    this.writes = 0; // Goes up as a save starts and ends, so words read meanwhile aren't taken for someone else's.
    this.me = {
      build: BUILD,
      copy: copyOf(),
      at: 0,
      file: null,
      key: null,
      flush: () => (this.takeKeys() || this.late) && this.keep(),
    };
    joinBoxes(this);
  }

  // ---- beginning and ending

  // From the pencil or a double click. A page goes to its code first, at the same place.
  // `picked` is the word a double click selected. A line a search selected is let go, or the first key would take it.
  start(cx, picked = false) {
    const { panel } = this,
      { file, code, page } = panel;
    if (!file || panel.onOf(file) || panel.fileError || (!code && !page)) return;
    if (this.now) {
      code.focus();
      return;
    }
    file.byItself = false;
    this.held = null;
    flush(file.abs);
    const found = !picked && panel.find.open ? panel.find.caret() : null;
    // Words typed in another tab come here too, and that one goes back to reading.
    if (page || draftOf(file.abs)) panel.showToEdit(cx, found && code.code.placeIn(found.start).line + 1);
    else {
      file.grab = true;
      const at = picked ? code.selected_range() : found;
      if (panel.find.open) panel.find.close(cx, { isElse: picked, toType: true });
      this.begin({ disk: panel.codeText, at }, cx);
      cx.spawn((cx) => panel.checkCode(cx)); // It may have changed since it was read.
    }
    cx.notify();
  }

  // The kept words of a file about to open, unless they're being typed in another tab. `takes` brings them here from there.
  draftFor(file) {
    if (this.panel.onOf(file) || this.isTaken(file)) return null;
    flush(file.abs);
    return draftOf(file.abs);
  }
  // Another tab has it to type in, so here it opens to read.
  isTaken(file) {
    return !file.takes && isElsewhere(file.abs, this.me);
  }
  // What a reload cut off, as a draft: the words with what's typed since, over the file as it was then. So a file that changed
  // meanwhile is told apart from what you typed.
  cutOff(typed) {
    const { base } = typed.was.editing;
    return { base, text: asSaved(typed.input.value(), base) };
  }
  // The same when its file never came, or another was opened first.
  keepCut(typed, cx) {
    const { base, text } = this.cutOff(typed);
    if (text === base) return;
    keepDraft(typed.was.editing.abs, base, text);
    cx.spawn((cx) => write(cx));
  }

  // `disk` is what the file says now, or null with `lost` for why it can't be read, and `draft` the words that were kept. `at` is where the
  // caret goes, and `typed` what a reload cut off, which has its own.
  begin({ disk, draft: had = null, lost = null, at = null, typed = null }, cx) {
    const { file, context } = this.panel,
      draft = typed ? had : this.newest(had, disk),
      { grab } = file,
      code = this.panel.typeIn(at, typed, cx, () => {
        if (grab && this.now?.file === file) this.handOver(this.now.code);
      }),
      same = draft && disk !== null && draft.text === disk; // Somebody saved the very same words.
    const base = draft && !same ? draft.base : disk;
    file.editing = true;
    this.now = {
      file,
      code,
      base,
      theirs: base === disk ? undefined : disk, // What the file says now, when that isn't what this began from.
      lost,
      dirty: Boolean(draft) && !same && draft.text !== base,
      both: null,
      saving: false,
      thrown: this.withAsides(file.abs, file.thrown ?? []), // What Discard and Use disk took away, the latest last, as { text, base, code }: `code` is the editor whose undo has it too.
      back: null, // The words Put back brought last.
      wroteAt: null,
    };
    this.panel.codeText = base;
    const { size, hard } = indentOf(base);
    code.set_tab_size(size, hard);
    const words = draft ? draft.text : disk;
    if (draft !== had && code.value() === (had ? had.text : disk)) code.set_value(words);
    Object.assign(this.me, { file: { abs: file.abs, path: file.path, here: file.here }, key: context.key });
    take(file.abs, this.me);
    if (same) dropDraft(file.abs);
    else if (draft) {
      this.keep(cx); // A reload's last letters were nowhere else yet.
      this.soon(cx);
    }
    const { place } = this.panel,
      { held } = this;
    this.held = null;
    if (place) place.grabs = grab;
    if (place?.arriving && held?.file === file) {
      place.keys = held.keys;
      this.keepEarly();
    }
    file.grab = file.takes = false;
    if (typed) this.keeps.give(typed, code, () => this.typed(code, cx)); // Its caret is where it was.
    this.lookWho(cx);
    cx.notify();
  }

  // The code took a moment to lay out, and the other tab can have been typed in, saved or undone since its words were read for that.
  newest(draft, disk) {
    const { abs } = this.panel.file;
    flush(abs);
    const now = draftOf(abs);
    if (now) return draft && now.text === draft.text && now.base === draft.base ? draft : now;
    return disk === null ? draft : null; // With the file gone, these are all there is.
  }

  // What another engine had typed in the same file comes back with Put back as well. That's on disk until it's back (`isAside`).
  withAsides(abs, thrown) {
    const apart = asides(abs).filter(({ base, text }) => !thrown.some((one) => one.base === base && one.text === text));
    return apart.length
      ? [...apart.map(({ base, text }) => ({ text, base, code: null, isAside: true })), ...thrown]
      : thrown;
  }
  // Words for the file that's open came from there. Typed on since, yours stay in the box.
  takesIn(cx) {
    const { now } = this;
    if (now.saving || this.panel.place?.arriving) return;
    if (this.late) this.keep(cx);
    const next = takesIn(now.file.abs);
    if (next) this.renew(next.base, next.text, cx);
    now.thrown = this.withAsides(now.file.abs, now.thrown);
  }

  handOver(code) {
    this.hears(code);
    code.focus();
  }

  // Back to reading, once there's nothing to save.
  stop(cx) {
    const { now, panel } = this;
    if (this.takeKeys(true)) this.typed(now.code, cx);
    if (!now || now.dirty) return;
    const { theirs } = now;
    this.leave(cx);
    now.file.editing = false;
    now.file.thrown = now.thrown; // The pencil has them again.
    if (theirs === null) panel.show({ ...now.file }, cx); // It says why there's nothing to read.
    else {
      panel.readAgain();
      if (theirs !== undefined) cx.spawn((cx) => panel.checkCode(cx));
    }
    panel.handle.focus();
    cx.notify();
  }

  // A key before the box has the keyboard, which only the pencil and a double click give it: else it's for whatever has that now. The words are kept with it at once, since a reload would take what the place has.
  early(e) {
    const { place, file, code, page, fileError } = this.panel;
    if (place) {
      if (!place.grabs || !place.key(e)) return false;
      this.keepEarly();
      return true;
    }
    // A page has to be read again as code first.
    if (!file?.grab || !file.editing || code || page || fileError) return false;
    const keys = keysWith(this.held?.file === file ? this.held.keys : "", e);
    if (keys !== null) this.held = { file, keys };
    return keys !== null;
  }
  keepEarly() {
    const { now } = this,
      { at, keys } = this.panel.place;
    if (!now || !at || !holds(now.file.abs, this.me)) return;
    const words = now.code.value(),
      text = asSaved(keys ? words.slice(0, at.start) + keys + words.slice(at.end) : words, now.base);
    if (text === now.base) dropDraft(now.file.abs);
    else keepDraft(now.file.abs, now.base, text);
  }
  // What you typed before the box was there goes into it. Says whether there was any.
  takeKeys(goes = false) {
    const { place, code } = this.panel;
    if (!this.now || this.now.code !== code || !place?.arriving || !place.keys) return false;
    place.hand(code, goes);
    return true;
  }
  // The file closes, or another opens. What's typed stays kept.
  leave(cx) {
    const { now } = this;
    if (!now) return;
    this.takeKeys();
    this.keep();
    this.keeps.off(now.code);
    letGo(now.file.abs, this.me);
    this.me.file = null;
    this.now = null;
    cx?.spawn((cx) => write(cx));
  }

  // As Herdr closes (`keepBoxes` in one-box.js).
  get input() {
    return this.now?.code;
  }
  keepsNow() {
    if (this.now) this.keep();
    return areWritten();
  }

  // Told by the panel's timer. An edit that another tab took over is left as that one has it.
  tick(cx) {
    const { now, me } = this;
    if (now && !holds(now.file.abs, me)) {
      this.now = null;
      me.file = null;
      this.keeps.off(now.code);
      this.panel.show({ ...now.file, line: this.panel.selectedLine(), editing: false }, cx);
    } else if (now) {
      beat(me);
      this.takesIn(cx);
    }
    if (isDue()) cx.spawn((cx) => write(cx));
    if (this.drew !== news()) cx.notify();
    this.drew = news();
  }

  // ---- typing

  // The keyboard comes back to the code after a reload (keep-typing.js).
  hears(code) {
    this.keeps.on(code, () => ({
      view: this.panel.view,
      pinned: this.panel.pinned,
      lastFocus: this.panel.lastFocus,
      editing: this.now && { ...this.me.file, base: this.now.base },
    }));
  }
  // An editor made anew takes the old one's place, as after a switch between light and dark.
  swap(old, code) {
    const { now } = this,
      had = this.focused === old;
    if (now?.code === old) {
      now.code = code;
      const { size, hard } = indentOf(now.base);
      code.set_tab_size(size, hard);
    }
    this.keeps.off(old);
    if (!had) return;
    if (now) this.hears(code);
    code.focus();
    this.focused = code;
  }
  focus(code) {
    this.focused = code;
    if (this.now?.code === code) this.hears(code);
  }
  blur(code) {
    if (this.focused === code) this.focused = null;
    this.keeps.off(code);
  }

  typed(code, cx) {
    const { now, panel } = this;
    if (panel.code !== code || !now) return;
    if (!holds(now.file.abs, this.me)) return; // Another tab has just taken it over (tick).
    if (code.value().length <= AT_ONCE) this.keep(cx);
    else {
      this.mark(true, cx);
      this.late = true;
    }
    this.soon(cx);
  }

  mark(dirty, cx) {
    const { now } = this;
    // Undo has what Discard took away, but only in the editor it was typed in.
    if (dirty) now.thrown = now.thrown.filter((one) => one.code !== now.code);
    if (now.dirty === dirty) return;
    now.dirty = dirty;
    cx?.notify();
  }
  mine() {
    return asSaved(this.now.code.value(), this.now.base);
  }
  // Keeps the words as they are now, or lets the kept ones go where they're the file's own.
  keep(cx) {
    const { now } = this;
    if (!holds(now.file.abs, this.me)) return;
    const text = this.mine(),
      dirty = text !== now.base;
    this.late = false;
    // Back at what it was, while a save of other words is still on its way: those will be in the file, and these would be nowhere.
    if (dirty || (now.saving && text !== now.goes)) keepDraft(now.file.abs, now.base, text);
    else dropDraft(now.file.abs);
    this.mark(dirty, cx);
    if (cx && text === now.theirs) cx.timer.after(0, (cx) => this.agree(cx)); // Not in the middle of what the editor says.
  }
  // You typed the very words that somebody else saved.
  agree(cx) {
    this.panel.letOldGo(cx);
    const { now } = this;
    if (typeof now?.theirs === "string" && !now.saving && this.mine() === now.theirs)
      this.renew(now.theirs, now.code.value(), cx);
  }
  // Your edit goes on from other words of the file, `base`, with `text` in the code. That takes an editor of its own: in the old one Ctrl+Z
  // would go back past somebody else's change, and the next save would take it out unseen.
  renew(base, text, cx) {
    const { now, panel } = this,
      { code: old } = now,
      disk = now.theirs === undefined ? now.base : now.theirs;
    Object.assign(now, { base, theirs: disk === base ? undefined : disk, both: null });
    panel.codeText = base;
    panel.putEditor(old, text, cx);
    this.keep(cx);
    this.soon(cx);
    cx.notify();
  }
  // On disk a moment after the last of a run of keys.
  soon(cx) {
    if (isSwapping()) {
      // This engine can be gone before that.
      if (this.late) this.keep(cx);
      cx.spawn((cx) => write(cx));
      return;
    }
    if (this.due) return;
    this.due = true;
    cx.timer.after(PAUSE_MS, (cx) => {
      this.due = false;
      if (this.late && this.now) this.keep(cx);
      cx.spawn((cx) => write(cx));
    });
  }

  // Changes the code to `text` in one step that Ctrl+Z takes back.
  put(text, cx) {
    const { code } = this.now,
      { start, end, words } = stretch(code.value(), text);
    code.set_selected_range({ start, end });
    code.replace(words);
    this.keep(cx);
    this.soon(cx);
    cx.notify();
  }

  // ---- saving

  async save(cx) {
    const { now } = this;
    if (!now || now.saving) return;
    this.panel.letOldGo(cx);
    if (this.late) this.keep(cx);
    if (!now.dirty) return;
    // Never over words you haven't seen.
    if (typeof now.theirs === "string") this.showBoth(cx);
    else await this.write(this.mine(), now.theirs === null ? null : now.base, cx);
  }

  // Herdr writes only where the file still says `expected`, so what someone wrote a moment ago stays.
  async write(text, expected, cx) {
    const { now, panel } = this,
      { abs } = now.file;
    now.saving = true;
    now.goes = text;
    this.writes++;
    panel.launchError = null;
    cx.notify();
    try {
      let error = null;
      try {
        await writeTextFile(abs, text, expected);
      } catch (e) {
        error = e;
      }
      if (error) {
        const found = await readTextFile(abs).catch(() => undefined);
        if (found !== text) {
          if (this.now !== now) {
            const draft = draftOf(abs);
            if (draft && draft.text === draft.base) dropDraft(abs);
            return; // The words are kept, and opening it again says so.
          }
          if (found === undefined || found === expected) panel.launchError = failed("Couldn't save it", error);
          else {
            now.theirs = found;
            now.lost = found === null ? GONE : null;
            now.both = null;
            this.showBoth(cx);
          }
          return;
        }
      }
      noteSave(abs);
      if (this.now === now) {
        Object.assign(now, { base: text, theirs: undefined, both: null, wroteAt: null });
        panel.codeText = text;
        this.keep(cx); // What was typed since is still to save.
      } else {
        const draft = draftOf(abs);
        if (draft?.text === text) dropDraft(abs);
        else if (draft) keepDraft(abs, text, draft.text);
      }
      cx.spawn((cx) => write(cx));
    } finally {
      now.saving = false;
      this.writes++;
      cx.notify();
    }
  }

  discard(cx) {
    const { now } = this;
    this.panel.letOldGo(cx);
    if (now.saving) return; // What was typed since the save began would be left out of the list once it's done.
    const thrown = { text: now.code.value(), base: now.base, code: now.code };
    offeredUndo();
    this.put(now.base, cx);
    // Thrown away again after it came back, it goes behind the others, so Put back goes round all of them.
    now.thrown = thrown.text === now.back ? [thrown, ...now.thrown] : [...now.thrown, thrown];
    now.back = null;
  }
  putBackThrown(cx) {
    this.panel.letOldGo(cx);
    const { now } = this,
      thrown = now.thrown.at(-1);
    // A save under way would have its own words down as what these began from.
    if (!thrown || now.saving) return;
    now.thrown = now.thrown.slice(0, -1);
    now.back = thrown.text;
    if (thrown.base === this.now.base) this.put(thrown.text, cx);
    else this.renew(thrown.base, thrown.text, cx);
  }

  // ---- when it changed underneath

  // The panel read the file again. `text` is null when it's gone.
  seen(text, cx) {
    if (this.late) this.keep();
    const { now } = this,
      had = now.theirs;
    if (text === now.base) {
      now.theirs = undefined;
      now.both = null;
      return;
    }
    now.theirs = text;
    if (text === this.mine()) {
      this.agree(cx);
      return;
    }
    now.lost = text === null ? GONE : null;
    if (text !== had) now.wroteAt = Date.now();
    if (now.both && text !== had) now.both = text === null ? null : this.differ();
  }

  differ() {
    const { base, theirs } = this.now,
      mine = this.mine();
    const pages = [[]];
    let tall = 0;
    for (const place of versus(theirs, mine)) {
      const lines = Math.min(SHOWN, place.disk.lines.length) + Math.min(SHOWN, place.yours.lines.length);
      if (tall && tall + lines > PAGE) {
        pages.push([]);
        tall = 0;
      }
      pages.at(-1).push(place);
      tall += lines;
    }
    return { pages, page: 0, text: bothIn(base, mine, theirs), at: Date.now() };
  }
  showBoth(cx) {
    if (this.now && this.late) this.keep(cx);
    if (typeof this.now?.theirs !== "string") return;
    this.now.both = this.differ();
    cx.notify();
  }
  // One of the two, or both together where they're in different lines.
  settle(which, cx) {
    this.panel.letOldGo(cx); // Its last letters first, since the words are read here.
    if (this.late) this.keep(cx);
    const { now } = this,
      { theirs } = now;
    if (typeof theirs !== "string" || now.saving) return;
    if (which === "mine") {
      cx.spawn((cx) => this.write(this.mine(), theirs, cx));
      return;
    }
    // Worked out again, for a letter typed as the two versions came up.
    const text = which === "both" ? bothIn(now.base, this.mine(), theirs) : theirs;
    if (typeof text !== "string") {
      this.showBoth(cx);
      return;
    }
    // A plain Reload takes nothing of yours.
    if (now.dirty && which === "disk") {
      offeredUndo();
      now.thrown = [...now.thrown, { text: now.code.value(), base: now.base, code: now.code }];
    }
    this.renew(theirs, text, cx);
    now.code.focus();
  }
  // Esc: out of the two versions, out of the box, and out of the edit once nothing's unsaved.
  escape(cx) {
    const { now, panel } = this;
    if (now.both) {
      now.both = null;
      now.code.focus();
    } else if (now.dirty) panel.handle.focus();
    else this.stop(cx);
    cx.notify();
  }

  // ---- who else is in it

  // When the file last changed, for what an agent did before you came to it.
  async lookWho(cx) {
    const { now } = this;
    cx.spawn(async (cx) => {
      const { code, stdout } = await exec(
        "node",
        ["-p", "require('fs').statSync(process.argv[1]).mtimeMs", now.file.abs],
        { timeout: 5000 },
      ).catch(() => ({ code: 1, stdout: "" }));
      const at = Number(stdout);
      if (code !== 0 || !at || this.now !== now || isOwnSave(now.file.abs, at)) return;
      now.wroteAt = Math.max(now.wroteAt ?? 0, at);
      cx.notify();
    });
  }
  // The session at work in this checkout, while the file has just changed. Which of several did it nobody here can tell.
  writer() {
    const { now, panel } = this;
    if (!now?.wroteAt || Date.now() - now.wroteAt > RECENT_MS) return null;
    const under = now.file.abs.toLowerCase(),
      busy = sessionList(panel.roots).filter(
        (one) =>
          !one.on && one.status === "working" && under.startsWith(`${one.root.replace(/\\/g, "/").toLowerCase()}/`),
      );
    if (!busy.length) return null;
    return `${busy.length === 1 ? `${called(busy[0].name, busy[0].address)} is` : `${busy.length} sessions are`} at work here`;
  }

  // ---- how it looks

  // The strip under the code for as long as you can type in it, so nothing moves with your first letter or your last.
  strip(t) {
    const { now } = this,
      { file } = this.panel;
    const row = (words, ...buttons) =>
      h_flex()
        .id("edit-strip")
        .h(BAR)
        .flex_none()
        .pl(distance.box)
        .pr(EDGE)
        .gap(distance.icon)
        .items_center()
        .border_t(1)
        .border_color(t.border)
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()) // The code keeps the keyboard.
        .child(h_flex().flex_1().min_w(0).gap(distance.icon).items_center().overflow_hidden().children(words))
        .children(buttons);
    const says = (words, color = t.muted) => div().min_w(0).truncate().text_color(color).child(words),
      quiet = (id, label, act, tip = null) => textButton(id, label, t, act, null, true).map(tipOn(t, id, tip)),
      solid = (id, label, act, tip = null) =>
        solidButton(id, label, t, act, false, false, lookOf(t).corner, true).map(tipOn(t, id, tip));
    if (!now)
      return file && !this.panel.onOf(file) && isUnsaved(file.abs)
        ? row(
            [
              unsavedDot(t),
              says(
                isElsewhere(file.abs, this.me) ? "You're editing this in another tab" : "You have unsaved edits here",
              ),
            ],
            quiet("edit-here", "Edit here", (cx) => this.start(cx)),
          )
        : null;
    const discard = quiet("edit-discard", "Discard", (cx) => this.discard(cx)),
      save = solid("edit-save", "Save", (cx) => cx.spawn((cx) => this.save(cx)), key());
    if (now.theirs === null && now.dirty)
      return row([unsavedDot(t, t.changed_words), says(now.lost, t.changed_words)], discard, save);
    if (typeof now.theirs === "string") {
      if (!now.dirty)
        return row(
          [says("Changed on disk", t.changed_words)],
          quiet("edit-reload", "Reload", (cx) => this.settle("disk", cx)),
        );
      if (!now.both)
        return row(
          [unsavedDot(t, t.changed_words), says("Changed on disk while you typed", t.changed_words)],
          solid("edit-both", "See both", (cx) => this.showBoth(cx)),
        );
      const pick = (which) => (cx) => Date.now() - now.both.at > READ_MS && this.settle(which, cx),
        fits = now.both.text !== null;
      return row(
        [
          div()
            .ml(-buttonSide.words) // Its words start where the strip's do.
            .child(
              quiet("edit-back", "Back", (cx) => {
                this.escape(cx);
              }),
            ),
        ],
        quiet("edit-disk", "Use disk", pick("disk"), {
          title: "Takes the file as it is on disk",
          lesson: { name: "edit-disk", under: "Put back brings yours back" },
        }),
        quiet("edit-mine", "Save yours", pick("mine"), "Writes yours over what's on disk"),
        ...(fits
          ? [
              solid("edit-keep-both", "Keep both", pick("both"), {
                title: "Puts both changes in the file",
                lesson: { name: "edit-both", under: "Nothing is saved until you press Save" },
              }),
            ]
          : []),
      );
    }
    const who = this.writer(),
      note = who
        ? [
            div()
              .id("edit-writer")
              .min_w(0)
              .truncate()
              .text_color(t.changed_words)
              .map(
                tipOn(t, "edit-writer", {
                  title: who,
                  under: `This file changed ${Date.now() - now.wroteAt < 60_000 ? "just now" : `${agoShort(now.wroteAt)} ago`}`,
                }),
              )
              .child(who),
          ]
        : [];
    if (now.dirty) return row([unsavedDot(t), div().flex_none().child("Unsaved"), ...note], discard, save);
    const thrown = now.thrown.at(-1),
      done = quiet("edit-done", "Stop editing", (cx) => this.stop(cx));
    if (thrown)
      return row(
        [says(thrown.code === now.code ? "Discarded" : "Yours was set aside", t.dim)],
        quiet("edit-put-back", "Put back", (cx) => this.putBackThrown(cx)),
        done,
      );
    return row(note.length ? note : [says("Editing", t.dim)], done);
  }

  // Both versions of each place they differ, in place of the code.
  bothView(t, width) {
    const { both } = this.now,
      { pages, page } = both,
      wide = width >= SIDES,
      size = settings().font_size;
    // How many letters fit in a line there, by Changes' letter width, less what's around and between the two.
    const room = ((wide ? (width - 40) / 2 : width - 28) - 22) / (size * 0.64),
      family = syntaxFor(this.now.file.path),
      piece = ({ text, kind, marked }) =>
        div()
          .max_w_full()
          .text_color(colorOf(t, kind))
          .when(marked, (e) => e.bg(t.border))
          .child(text);
    // One line in the code's colors, with the words marked that the other version has otherwise.
    const drawn = (line, other) => {
      const [from, to] = differs(line, other) ?? [0, 0],
        row = (parts) => h_flex().flex_wrap().min_w(0).children(parts);
      if (!line) return row([div().child(" ")]);
      let at = 0;
      const pieces = tokenize(line, family).tokens.flatMap(({ text, kind }) => {
        const start = at,
          cuts = [0, from - at, to - at, text.length].map((n) => Math.max(0, Math.min(text.length, n)));
        at += text.length;
        return [0, 1, 2]
          .filter((i) => cuts[i + 1] > cuts[i])
          .map((i) => ({
            text: text.slice(cuts[i], cuts[i + 1]).replaceAll("\t", "  "),
            kind,
            marked: i === 1 && start < to,
          }));
      });
      // Only a line that breaks is cut up by word, since each piece takes time to draw.
      return line.length < room || line.length > TOKEN_CHARS
        ? row(pieces.map(piece))
        : row(byWord(pieces).map((word) => (word.length > 1 ? row(word.map(piece)).max_w_full() : piece(word[0]))));
    };
    const side = (label, { line, lines }, others, color) =>
      v_flex()
        .min_w(0)
        .when(wide, (e) => e.flex_1())
        .gap(distance.near)
        .child(
          h_flex()
            .gap(distance.icon)
            .child(div().text_color(color).map(textStyle.label).child(label))
            .children(lines.length ? [div().text_color(t.dim).child(`Line ${line}`)] : []),
        )
        .child(
          lines.length
            ? v_flex()
                .px(buttonSide.words)
                .py(distance.ends)
                .rounded(lookOf(t).box)
                .border(1)
                .border_color(t.border)
                .map(codeFont())
                .text_size(size)
                .children(
                  lines
                    .slice(0, SHOWN)
                    .map((line, i) => drawn(line, lines.length === others.length ? others[i] : undefined)),
                )
                .when(lines.length > SHOWN, (e) =>
                  e.child(
                    div()
                      .text_color(t.dim)
                      .child(`and ${count(lines.length - SHOWN, "more line")}`),
                  ),
                )
            : div().text_color(t.muted).child("Nothing here"),
        );
    const id = page ? `edit-both-list-${page}` : "edit-both-list";
    return v_flex()
      .id(id)
      .track_scroll(this.bothScroll)
      .flex_1()
      .min_h(0)
      .overflow_y_scroll()
      .px(distance.box)
      .py(distance.blocks)
      .gap(distance.groups)
      .text_size(TEXT)
      .children(
        pages[page].map(({ disk, yours }) =>
          (wide ? h_flex().items_start() : v_flex())
            .flex_none()
            .gap(distance.blocks)
            .child(side("On disk", disk, yours.lines, t.muted))
            .child(side("Yours", yours, disk.lines, t.foreground)),
        ),
      )
      .when(pages.length > 1, (e) => {
        const turn = (id, label, to) =>
          textButton(
            id,
            label,
            t,
            (cx) => {
              both.page = to;
              this.bothScroll.scroll_to_item(0);
              cx.notify();
            },
            null,
            true,
          );
        return e.child(
          h_flex()
            .flex_none()
            .gap(distance.icon)
            .items_center()
            .child(
              div()
                .text_color(t.muted)
                .child(`Page ${page + 1} of ${pages.length}`),
            )
            .children([
              ...(page ? [turn("edit-page-back", "Previous", page - 1)] : []),
              ...(page + 1 < pages.length ? [turn("edit-page-on", "Next", page + 1)] : []),
            ]),
        );
      })
      .map((el) =>
        v_flex()
          .relative()
          .flex_1()
          .min_h(0)
          .child(el)
          .children(scrollBar(t, id, this.bothScroll)),
      );
  }

  // Files with words that aren't saved, at the tree's foot, since one you closed would be out of mind there. Not the one that's open.
  // This folder's come first, and one from elsewhere says its folder.
  others(root, open) {
    const under = `${root.replace(/\\/g, "/").replace(/\/$/, "")}/`,
      isIn = (path) => !this.panel.on && path.toLowerCase().startsWith(under.toLowerCase());
    return drafts()
      .filter(({ path }) => !(open && samePath(open, path)))
      .map(({ path }) => ({ abs: path, inside: isIn(path), path: isIn(path) ? path.slice(under.length) : path }))
      .sort((a, b) => Number(b.inside) - Number(a.inside) || byPath(a.path, b.path));
  }
}
