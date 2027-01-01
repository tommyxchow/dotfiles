// What the project's own checks say about the open file, each under its line, in plain words, with a wavy line under the letters it's about.
//
// check-file.mjs runs them, once a file has stood still for a moment while you read it: as it opens, and after each change to it. While you
// type nothing runs and nothing stands between the lines, and a save checks it again. One runs at a time, however many panels are open.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, window } from "herdr";
import { hung, textButton } from "./shared/buttons.js";
import { clock } from "./shared/format.js";
import { textPx, wordLines } from "./shared/lines.js";
import { TEXT, typeSize, distance } from "./shared/look.js";
import { uiFont } from "./shared/interface-font.js";
import { selectable } from "./shared/select.js";
import { helper } from "./shared/where.js";
import { terminals } from "./shared/one-read.js";
import { accountOf } from "./shared/account.js";
import { CodeCard } from "./code-card.js";
import { codePitch } from "./code-view.js";

const REST = 700, // How long a file stands still first.
  SETTLED = 20_000, // The longest it waits after a change, however long the last check took.
  AGAIN = 15_000, // What's wrong can be put right in another file, so while something is, it's looked at again, at the soonest this often,
  SHARE = 10, // and never for more than one part in this many of the time.
  LIMIT = 200_000,
  KEPT = 40; // Files whose problems are remembered, so they're there at once when you come back.
// Each line of a note takes one row of the code's own, so the code after it stays on its grid, with as much free over it as under it.
// Tommy picked where it stands (350a) and asked for even room. Half a row more on both sides, or only under it, read as a gap in the code.
const SIZE = typeSize.small,
  LONG = 90, // Letters in a line of one, at the most.
  LINES = 3, // The rest is in its card.
  EACH = 3, // Notes under one line.
  LEAST = 180; // Room for one that starts far in.

let busy = false;
const NONE = [];
const sameSaid = (a, b) => a.count === b.count && JSON.stringify(a.found) === JSON.stringify(b.found);

export class Problems {
  constructor(panel) {
    this.panel = panel;
    this.card = new CodeCard();
    this.known = new Map(); // What was found in each file, by its path.
    this.now = { file: null, text: null, due: 0 };
    this.took = 0;
    this.nth = -1;
  }

  // The file as you read it, or null while you type or it isn't on this computer.
  get view() {
    const { file, code, place, edit } = this.panel;
    return file && code && !place && !edit.now && !this.panel.onOf(file) ? code : null;
  }
  get said() {
    return (this.view && this.known.get(this.panel.file.abs)) || null;
  }

  // Twice a second. Whether a check is due is worked out only here, so nothing you press or type can start one.
  tick(cx) {
    const { view, now } = this;
    if (checking() || !view || window()?.active === false) return;
    const { file } = this.panel,
      { target } = this.panel.location(),
      account = accountOf(
        terminals().find((k) => k.address === target && k.state === "live" && k.program?.key === "claude"),
      ),
      at = Date.now();
    if (now.file !== file || now.text !== view.text || now.account !== account)
      this.now = {
        file,
        account,
        text: view.text,
        due: at + Math.max(REST, now.file === file ? Math.min(SETTLED, this.took) : 0),
      };
    else if (at >= now.due && !busy) this.check(file, view.text, cx);
  }
  check(file, text, cx) {
    busy = true;
    const mine = this.now,
      began = Date.now();
    mine.due = Infinity;
    cx.spawn(async (cx) => {
      let said;
      try {
        const { code, stdout } = await helper("tc-files/check-file.mjs", [file.abs, mine.account], {
          timeout: LIMIT,
        });
        said = code === 0 ? JSON.parse(stdout) : null;
      } catch {
        said = null;
      } finally {
        busy = false;
      }
      this.took = Date.now() - began;
      said ??= { found: [], ran: [], failed: [], why: "The check couldn't be started" };
      mine.due = said.found.length ? Date.now() + Math.max(AGAIN, SHARE * this.took) : Infinity;
      const before = this.known.get(file.abs),
        next = { ...said, count: text.split("\n").length };
      this.known.delete(file.abs);
      // The same again keeps what's drawn.
      if (before && sameSaid(before, next)) next.found = before.found;
      this.known.set(file.abs, { ...next, at: Date.now() });
      if (this.known.size > KEPT) this.known.delete(this.known.keys().next().value);
      while (this.panel.code?.drags) await cx.sleep(100); // Not under your hand.
      cx.notify();
    });
  }
  again(cx) {
    this.now.due = 0;
    this.tick(cx);
  }

  // Where each problem is now: at its line, or as far on as the file has grown over it. One whose line has other words is out of date.
  found(view = this.view) {
    const { said } = this;
    if (!view || !said) return NONE;
    if (this.placed?.from === said.found && this.placed.count === said.count && this.placed.view === view)
      return this.placed.found;
    const { code } = view,
      by = code.count - said.count,
      found = said.found.flatMap((one) => {
        const line = [one.line, one.line + by].find((i) => i >= 0 && i < code.count && code.raw(i) === one.words);
        return line === undefined ? [] : [{ ...one, line }];
      });
    this.placed = { from: said.found, count: said.count, view, found };
    return found;
  }

  // Puts the notes under their lines, before `view` is drawn.
  lay(view, t) {
    const found = this.found(view),
      { letter, width, codeLeft } = view,
      pitch = codePitch(),
      key = [letter, width, pitch, view.wraps].join();
    if (this.laid?.found === found && this.laid.key === key && this.laid.view === view) return;
    this.laid = { found, key, view };
    if (!found.length && !view.under.length) return;
    const lines = new Map();
    for (const one of found) lines.set(one.line, [...(lines.get(one.line) ?? []), one]);
    view.waves = found.map((one) => ({ ...one, to: one.to ?? view.code.wordAt(one)?.to ?? one.at + 1 }));
    view.setUnder(
      [...lines].map(([line, all]) => {
        const deep = view.code.deepIn(line),
          more = all.length - EACH,
          room = Math.max(LEAST, width - codeLeft - deep * letter - 10),
          left = Math.min(deep * letter, Math.max(0, width - codeLeft - room - 10)),
          notes = all.slice(0, EACH).map(({ says, isWarning }) => ({
            isQuiet: isWarning,
            says: wordLines(says, SIZE, Math.min(room, LONG * SIZE * 0.55), LINES),
          }));
        if (more > 0) notes.push({ isQuiet: true, says: [`${more} more`] });
        const rows = notes.reduce((sum, { says }) => sum + says.length, 0);
        return { line, height: rows * pitch, all, draw: (look, view) => drawNotes(look, view, notes, left) };
      }),
    );
  }

  // A note can be pressed, and the pointer says so.
  moved(e, cx) {
    const { view } = this,
      points = Boolean(view?.under.length && view.spot(e)?.under);
    if (!view || view.points === points) return;
    view.points = points;
    cx.notify();
  }
  // The card with a problem in the check's own words. Whether the press was for one.
  press(e, cx) {
    const { view } = this,
      spot = view?.spot(e),
      all = spot?.under?.all;
    if (!all) return false;
    const was = this.card.isUp && this.card.now.line === spot.under.line;
    this.close(cx);
    if (was) return true;
    this.panel.who.close(cx);
    this.panel.names.close(cx);
    this.card.open({ line: spot.under.line, draw: (t) => this.draw(t, all) }, cx);
    return true;
  }
  close(cx) {
    if (this.card.isUp) this.card.close(cx);
  }
  gone() {
    this.card.now = null;
    this.nth = -1;
  }
  draw(t, all) {
    const words = all.map(({ own }) => own).join("\n\n");
    return v_flex()
      .gap(distance.next)
      .children(
        all.map(({ own, rule, by }, i) =>
          v_flex()
            .child(selectable(`problem-${i}`, own))
            .child(
              v_flex()
                .text_color(t.muted)
                .child(rule ? `${by}, ${rule}` : by),
            ),
        ),
      )
      .child(
        h_flex()
          .mb(-distance.near)
          .child(hung(textButton("problem-copy", "Copy", t, (cx) => cx.write_to_clipboard(words), null, true))),
      );
  }

  // To the next one, round again after the last.
  next(cx) {
    const found = this.found();
    if (!found.length) return;
    this.nth = (this.nth + 1) % found.length;
    const { line, at, to } = found[this.nth],
      { code } = this.view;
    this.view.set_selected_range({
      start: code.offsetOf({ line, at }),
      end: code.offsetOf({ line, at: to ?? code.wordAt({ line, at })?.to ?? at }),
    });
    cx.notify();
  }

  // How many there are, for the file's header.
  count() {
    const found = this.found(),
      label = `${found.length} ${found.length === 1 ? "problem" : "problems"}`;
    if (!found.length) return null;
    return { label, wide: textPx(label, TEXT) + 32, isWarning: found.every((one) => one.isWarning) }; // A quiet button's edges, dot and gap.
  }
  // What the last check came to, in a line.
  get verdict() {
    const { said } = this;
    if (!said) return "Not checked yet";
    if (said.why) return said.why;
    const found = this.found().length,
      time = `${found ? `${found} ${found === 1 ? "problem" : "problems"}` : "No problems"} at ${clock(said.at)}`;
    const [bad] = said.failed;
    if (!bad) return time;
    return said.ran.length ? `${time}, but one check didn't run. ${bad.by}: ${bad.why}` : `${bad.by}: ${bad.why}`;
  }
}

const drawNotes = ({ t, pitch }, view, notes, left) =>
  div()
    .absolute()
    .top(0)
    .bottom(0)
    .left(view.codeLeft)
    .right(0)
    .overflow_hidden()
    .font_family(uiFont())
    .text_size(SIZE)
    .child(
      v_flex()
        .absolute()
        .top(1) // The wavy line over it takes some of its room.
        .left(left - view.left)
        .children(
          notes.flatMap(({ isQuiet, says }) =>
            says.map((words) =>
              div()
                .h(pitch)
                .whitespace_nowrap()
                .text_color(isQuiet ? t.muted : t.error_words)
                .child(words),
            ),
          ),
        ),
    );
