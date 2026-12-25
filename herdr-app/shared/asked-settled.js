// What you settle yourself on Home or in the Inbox: a request you don't need any more, one you did yourself, or your part of one (`did`),
// which its session checks next, or one for later (`later`), which is only remembered here (request-do.js). The rest is saved at once
// (`activity ask`, bin/activity.mjs), and its row says so in its place for a moment, with an Undo, before it folds away. Both places have a
// list of their own here, and each hears at once what was pressed in the other (`SETTLED`). What you typed along with it is saved in the same go.
// request-notes.js has the words and what was pressed before any of that starts, and the log says what came of a save that failed or was cut off.

import { exec, home, notify } from "herdr";
import { bringBack, putAway } from "./request-do.js";
import { LogReader } from "./activity-view.js";
import { text } from "./activity.js";
import * as notes from "./request-notes.js";
import { tell, told, wake } from "./tell.js";
import { AFTER_MS, RESTS_MS, UNDO_MS } from "./undo-time.js";

const LATE_MS = 2000, // A page out of sight runs no timers, so one this far past its time is gone by the next draw.
  READ_MS = 30_000, // By then the log has been read again since something was saved, on a full PC too.
  SAVED_MS = 4000, // What an Undo pressed at the last moment has to be saved in.
  SAVE_MS = 20_000;
const SETTLES = { dropped: "Not needed", done: "Marked as done", did: "You did it", later: "Back tomorrow" };
// What its row says, `words` being what you typed with it.
const saysOf = ({ as, words }) => `${SETTLES[as]}${words ? ", with your note" : ""}`;
// The last presses, the oldest first: { id, ask, as, words, at, until, undoes, sent }, which every list takes as they are. `ask` is as it stood, `as` null
// for one brought back, and `sent` is filled in as it goes: { began, saved, failed }.
export const SETTLED = "tc.asks.settled";
// Those still to be saved, the oldest first, one after another whichever place each was pressed in, so an Undo never gets there before what it
// takes back. It's a list and nobody waits on another's promise, since a reload strands what a panel waits for: whoever is still here goes on.
const DEAD_MS = SAVE_MS + 5000, // One that began this long ago has ended, with nobody left to hear how. An Undo that failed is tried again then too.
  CLOCK_MS = 1000, // The clock can be set back a little between a press and its line in the log.
  DAY_MS = 86400_000;
const queue = (globalThis.tcSettling ??= []);

// Whether a press stands in the log, going by what you did to that request since: true, false, or null when the log can't be read now.
async function standsInLog({ number, as, of = as, words, at }, cx) {
  const log = new LogReader(Math.ceil(Math.max(0, Date.now() - at) / DAY_MS) + 1);
  let lines;
  try {
    lines = await log.lines(cx);
  } catch {
    return null;
  }
  if (log.isShort) return null;
  const its = lines
    .filter((line) => line.id === `ask-${number}` && line.at >= at - CLOCK_MS && (line.back || line.own))
    .at(-1);
  if (!its || its.back || (of === "did" ? !its.did : its.ask !== of)) return false;
  return as === "back" || text(its.note?.words ?? "") === text(words); // The log cleans what it reads, like a tab.
}
let lastId = 0;
const newId = () => `${Date.now()} ${(lastId += 1)} ${Math.random()}`;

export class Settled {
  constructor() {
    // By its number: { press, leaves, left, went, timed }. `went` once the log had it.
    this.it = new Map();
    // What was pressed longer ago has gone everywhere. An Undo holds its row until every list has read that it's saved.
    const now = Date.now(),
      all = told(SETTLED) ?? [],
      last = new Map(all.map((press) => [press.ask.number, press]));
    this.seen = new Set(
      all.filter(
        (press) =>
          last.get(press.ask.number) !== press || (press.as ? press.until < now : now > press.sent.saved + READ_MS),
      ),
    );
  }

  // The second click of a double one is on a row that has gone already, and the log would refuse it. One that
  // came back since is another.
  settle(ask, as, cx, folds, words = "") {
    this.take();
    const was = this.it.get(ask.number)?.press;
    if (was?.as && was.ask.at === ask.at && was.ask.stands === ask.stands) return;
    const id = newId(),
      at = Date.now();
    this.lookUp(at, ask.number); // An Undo still to be saved goes first.
    notes.press(id, ask, as, words, at);
    this.press({ id, ask, as, words, at, until: at + UNDO_MS, undoes: null, sent: {} }, cx);
    this.look(cx, () => folds);
  }
  undo(ask, cx) {
    this.take();
    const undoes = this.it.get(ask.number)?.press;
    if (!undoes?.as) return;
    this.takeBack(undoes, undoes.until, cx);
  }
  // One you put away, for good. Words that haven't gone yet are a draft again.
  bringBack(ask, cx) {
    const unsent = notes.notesOut().find((note) => note.number === ask.number && note.as === "later" && !note.began);
    if (!unsent) return bringBack(ask);
    this.takeBack({ ...unsent, ask, sent: {} }, Date.now(), cx);
  }
  takeBack(undoes, until, cx) {
    const id = newId(),
      { ask, as, words, at } = undoes,
      { number, title, by } = ask;
    notes.takeBack(id, { id: undoes.id, number, title, by, as, words, at });
    this.press({ id, ask, as: null, until, undoes, sent: {} }, cx);
  }
  press(press, cx) {
    const now = Date.now();
    tell(SETTLED, [...(told(SETTLED) ?? []).filter(({ until, sent }) => now < until + READ_MS || !sent.saved), press]);
    this.take();
    const { as, undoes } = press,
      isLater = (as ?? undoes.as) === "later";
    const isHere = isLater && !(press.words || undoes?.words); // Nothing to save.
    if (isLater) (as ? putAway : bringBack)(press.ask);
    if (isHere) Object.assign(press.sent, { began: now, saved: now });
    wake(SETTLED);
    if (isHere) return;
    queue.push(press);
    this.save(cx);
  }
  // What was pressed since the last look, here or in the other place.
  take() {
    for (const press of told(SETTLED) ?? []) {
      if (this.seen.has(press)) continue;
      this.seen.add(press);
      this.it.set(press.ask.number, { press });
    }
    for (const [number, { press }] of this.it) if (press.sent.failed) this.it.delete(number); // Back to what's saved.
  }
  // Whether the last you pressed on it was Undo, also right before this copy started, when the log may not have it yet.
  isTakenBack(number) {
    const last = (told(SETTLED) ?? []).findLast(({ ask, sent }) => ask.number === number && !sent.failed);
    return (last ?? this.it.get(number)?.press)?.as === null;
  }
  // Each one's time to go, from a draw or a press. `foldsOf(ask)` gives what starts its row on its way out.
  look(cx, foldsOf) {
    for (const one of this.it.values()) {
      if (one.timed || !one.press.as) continue;
      one.timed = true;
      const after = (ms, go) =>
        cx.timer
          ? cx.timer.after(ms, go)
          : cx.spawn(async (cx) => {
              await cx.sleep(ms); // What draws Home's sections has only this.
              go(cx);
            });
      const goes = (cx) => {
        const { press } = one,
          left = press.until - Date.now();
        if (this.it.get(press.ask.number) !== one) return;
        if (press.pressed !== undefined && left > 0) return after(Math.min(left, AFTER_MS), goes); // The pointer can leave it any time.
        one.leaves = true;
        foldsOf(press.ask)(cx);
        cx.notify();
      };
      after(Math.max(0, one.press.until - Date.now()), goes);
    }
  }
  // Whether the pointer is on its Undo, which stays for as long and a moment after.
  rests({ number }, isOver) {
    const press = this.it.get(number)?.press;
    if (!press?.as) return;
    const now = Date.now();
    press.pressed ??= press.until - UNDO_MS;
    if (press.until > now)
      press.until = isOver ? press.pressed + RESTS_MS : Math.max(press.pressed + UNDO_MS, now + AFTER_MS);
  }
  // Whether the one with this number was taken back, or still can be, so nobody hears of it yet.
  holds(number, at) {
    const press = this.it.get(number)?.press;
    return (
      notes.isUnsure(number, at) ||
      (Boolean(press) && (press.as === null || (press.pressed !== undefined && Date.now() < press.until + SAVED_MS)))
    );
  }
  // Starts the next one, if none is on its way. The Inbox asks it every few seconds too, for what a reload or a restart left.
  save(cx) {
    const now = Date.now();
    this.lookUp(now);
    while (queue.length) {
      const { sent } = queue[0];
      if (sent.began && !sent.ended && now - sent.began < DEAD_MS) return;
      if (!sent.began) break;
      if (!notes.isOpen(queue[0].id)) sent.saved ??= now;
      queue.shift();
    }
    const [press] = queue;
    if (!press) return;
    Object.assign(press.sent, { began: now, ended: null });
    if (press.id) notes.saves(press.id, now);
    cx.spawn(async (cx) => {
      await this.run(press, cx);
      press.sent.ended = Date.now();
      this.save(cx);
      wake(SETTLED);
      cx.notify();
    });
  }
  // Puts what nobody heard the end of in line, to be looked up in the log first: a press that isn't there is a draft again, and an Undo that
  // isn't there is saved again.
  lookUp(now, first = null) {
    notes.forgetBacks(now);
    const all = notes.pressed();
    for (const [i, { id, number, title, by, as, of, words, at, saving }] of all.entries()) {
      const isDue = now - saving >= DEAD_MS || number === first;
      if (!saving || !isDue || queue.some((press) => press.id === id)) continue;
      // What you pressed after an Undo is looked up before it, or that would take back the wrong one.
      if (as === "back" && all.slice(i + 1).some((one) => one.number === number && one.saving)) continue;
      const known =
          (told(SETTLED) ?? []).find((press) => press.id === id) ??
          [...this.it.values()].find(({ press }) => press.id === id)?.press,
        press = known ?? {
          id,
          ask: { number, title, by },
          as: as === "back" ? null : as,
          words,
          at,
          undoes: as === "back" ? { as: of, at, sent: {} } : null,
          sent: {},
        };
      Object.assign(press.sent, { began: null, isAgain: true });
      queue.push(press);
    }
  }
  async run(press, cx) {
    const { id, ask, as, words, at, undoes, sent } = press,
      isLater = (as ?? undoes.as) === "later",
      stands = () =>
        standsInLog({ number: ask.number, as: as ?? "back", of: as ?? undoes.as, words, at: at ?? undoes.at }, cx),
      isIn = () => {
        sent.saved = Date.now();
        notes.isSaved(id);
      };
    // Whether the log has it, as far as anyone can say.
    const isThere = async () => {
      const its = await stands();
      return its === null ? null : as ? its : !its;
    };
    if (sent.isAgain) {
      const had = await isThere();
      if (had === null) return; // Asked again later.
      if (had) return isIn();
      if (as) return this.isLost(press, cx);
    } else if (undoes?.sent.failed) return isIn(); // What it takes back never got there.
    const file = `${home().replace(/\\/g, "/")}/.local/bin/activity`,
      args = [
        file,
        "ask",
        String(ask.number),
        ...(isLater ? ["--own"] : as === "did" ? ["working", "--did", "--own"] : as ? [as, "--own"] : ["back"]),
        ...(words || isLater ? [`--note=${words ?? ""}`] : []),
      ];
    const { code, stderr } = await exec("node", args, { timeout: SAVE_MS }).catch((err) => ({
      code: 1,
      stderr: String(err),
    }));
    if (code === 0) return isIn();
    console.log(`activity ask ${ask.number} ${args[3]}: ${stderr.trim().split("\n")[0]}`);
    if (isLater) return isIn(); // It holds, and its words go, whatever the log has.
    const has = await isThere();
    if (has) return isIn();
    if (as) return has === false && this.isLost(press, cx);
    if (!sent.isAgain)
      notify({
        title: "Your Undo isn't saved yet",
        body: `${ask.title}: nobody is told, and Herdr tries again in a moment.`,
        level: "warning",
      });
  }
  // A press the log surely doesn't have. Its words are a draft again, unless you took it back already.
  isLost({ id, ask, as, words, sent }, cx) {
    Object.assign(sent, { failed: true, saved: Date.now() });
    const isMine = notes.pressed().some((one) => one.id === id);
    notes.comesBack(id);
    if (!isMine) return;
    notify({
      title: as === "did" ? "Couldn't save that you did it" : "Couldn't take that off your requests",
      body: `${ask.title} is still there${words ? ", with your note" : ""}. Try again.`,
      level: "warning",
    });
    cx.notify();
  }
  // `asks` with each of these as it stood, { settled, leaves } on those that go. `now` is what the log has, which `asks` can be behind
  // while the list is held still under the pointer. `folding` says whether a row is still on its way out.
  over(asks, live, folding, now = Date.now()) {
    this.take();
    if (!this.it.size) return asks;
    const all = new Map(asks.map((ask) => [ask.number, ask]));
    for (const [number, one] of this.it) {
      const { ask, as, until, sent } = one.press,
        had = live.find((other) => other.number === number),
        stood = had?.at === ask.at && had.stands === ask.stands,
        isRead = sent.saved && now > sent.saved + READ_MS;
      if (as) {
        one.went ||= !stood;
        // As it stood again after that, it was brought back somewhere else.
        if (stood && as !== "later" && (one.went || isRead)) {
          this.it.delete(number);
          all.set(number, had);
          continue;
        }
        one.left ||= (one.leaves && !folding(number)) || now > until + LATE_MS;
        if (!one.left) all.set(number, { ...ask, settled: as, says: saysOf(one.press), leaves: Boolean(one.leaves) });
        else if (as === "later") this.it.delete(number); // Its row says it was put away from here on.
        else if (had && !stood) all.set(number, had); // Marked as done, it's under what finished today.
        else all.delete(number);
        // Forgotten once the list has caught up as well.
        if (one.left && one.went && asks === live) this.it.delete(number);
      } else {
        const its = isRead ? had : ask;
        if (its) all.set(number, its);
        else all.delete(number);
        if (isRead && asks === live) this.it.delete(number);
      }
    }
    return [...all.values()].sort((a, b) => a.number - b.number);
  }
}
