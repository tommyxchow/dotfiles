// What you settle yourself on Home or in the Inbox: a request you don't need any more, one you did yourself, or your part of one (`did`),
// which its session checks next, or one for later (`later`), which is only remembered here (request-do.js). Its row says so in its place at once,
// with an Undo, and nothing has left this PC while that's there: the press is one record in request-notes.js, which has your words too. Once its
// time is over the row folds away, and only then is it saved (`activity ask`, bin/activity.mjs), or put away. So an Undo has no save to take back,
// and never waits for one.
//
// Both places have a list of their own here, made from those records at each draw, also after a reload or a restart. Whichever comes first saves
// one that's due, and the Inbox looks every few seconds, so one that was pressed right before Herdr closed goes as it opens again. A save goes by
// the press's own id, which the log keeps: one that was cut off is simply done again, and the log takes it once.

import { exec, home, notify } from "herdr";
import { bringBack, putAway } from "./request-do.js";
import { LogReader } from "./activity-view.js";
import { asksOf, orderOf } from "./activity.js";
import { closeBoxes, nameOfRequest } from "./one-box.js";
import * as notes from "./request-notes.js";
import { wake } from "./tell.js";
import { AFTER_MS, CLOCK_MS, undoEnds } from "./undo-time.js";

const GONE_MS = 400, // Its Undo is off the screen by then, so what's pressed there still counts.
  LATE_MS = 2000,
  READ_MS = 30_000, // By then the log has been read again since something was saved, on a full PC too.
  SAVE_MS = 20_000,
  DEAD_MS = SAVE_MS + 5000, // One that began this long ago has ended, with nobody left to hear how.
  TRIES = 3, // After so many that never got an answer it's said, and tried less often.
  AGAIN_MS = 300_000,
  DAY_MS = 86400_000;
// What its row says while it can still be taken back, `words` being what you typed with it. It goes by itself, so it never sounds like something left to do. "Not now" alone goes nowhere.
const SETTLES = {
  dropped: ["Not needed", "saving in a moment"],
  done: ["Marked as done", "saving in a moment"],
  did: ["You did it", "sending in a moment"],
  later: ["Back tomorrow"],
};
// What you typed goes only with a button beside it (`goWith` in request-words.js), so where it stayed behind that's said too.
const saysOf = ({ number, as, words }) => {
  const [says, then] = SETTLES[as];
  return [says, words ? "sending your note in a moment" : notes.draftOf(number) ? "your note stays unsent" : then]
    .filter(Boolean)
    .join(", ");
};
export const SETTLED = "tc.asks.settled"; // Heard by both places, as one is pressed, taken back, or saved.

// All our panels run in one script engine, which has these two: which Undo the pointer is on or was, by its press ({ isOn, left, owner }), and what was
// saved just now, for a list that read the log before ({ press, at }).
const rests = (globalThis.tcUndoRests ??= new Map()),
  saved = (globalThis.tcPressesSaved ??= new Map());

const endsAt = (press) => undoEnds(press, rests.get(press.id));
const isWaiting = (press) => !press.saving && !press.out;
const isDue = (press) => isWaiting(press) && Date.now() >= endsAt(press) + GONE_MS;
const isCutOff = ({ saving, again }) => {
  const since = Date.now() - saving;
  return Boolean(saving) && (since < -CLOCK_MS || (again ? Date.now() >= again : since >= DEAD_MS));
};
// One that waits for its next try holds up no other.
const isGoing = (press) => Boolean(press.saving) && !press.again && !isCutOff(press);

// What the log says of a press: whether it has it, and whether its request has changed since you saw it. Null when it can't be read now.
async function inLog({ id, number, at, ask }, cx) {
  const log = new LogReader(Math.ceil(Math.max(0, Date.now() - at) / DAY_MS) + 1);
  try {
    const lines = await log.lines(cx);
    if (log.isShort) return null;
    const now = asksOf(lines, true).find((one) => one.number === number);
    return { has: lines.some((line) => line.press === id), isChanged: Boolean(now) && now.at !== ask.at };
  } catch {
    return null;
  }
}

// A `cx` is good for one call only, so each timer goes by its own.
export const after = (cx, ms, go) =>
  cx.timer
    ? cx.timer.after(ms, go)
    : cx.spawn(async (cx) => {
        await cx.sleep(ms); // What draws Home's sections has only this.
        go(cx);
      });

function savingMove(number) {
  const press = notes.openOn(number);
  if (!press?.saving || (press.as !== "first" && press.as !== "reset")) return false;
  notify({
    title: "Still saving your last change",
    body: `${press.title}: this press didn't go through. Try again after the save.`,
    level: "warning",
  });
  return true;
}

export class Settled {
  constructor(shows = (_ask) => true) {
    this.shows = shows;
    this.it = new Map(); // By its number: { press, saved, leaves, left, went, timed }. `went` once the log had it.
    this.seen = new Set(saved.keys()); // This one reads the log after those.
  }

  // The second click of a double one is on a row that has gone already. Anything else pressed on one that can still be taken back goes in its
  // place, and on one that's being saved it does nothing. `box` is what has the note box (RequestWords), for a button that's beside it.
  settle(ask, as, cx, folds, box = null) {
    this.take();
    const was = this.it.get(ask.number),
      isSame = was?.press.ask.at === ask.at && was.press.ask.stands === ask.stands;
    if (isSame && ((!notes.isPlan(was.press) && was.saved) || (was.press.as === as && as !== "first"))) return;
    if (savingMove(ask.number)) return;
    if (!box && !ask.idea) closeBoxes([nameOfRequest(ask)]);
    if (!notes.press(ask, as, box?.goWith(ask))) return;
    this.take();
    wake(SETTLED);
    this.look(cx, () => folds);
  }
  // Gives whether it could be. The row that's still on screen can be of one that was saved, and is off the list already.
  undo(ask, cx) {
    this.take();
    const press =
      this.it.get(ask.number)?.press ?? [...saved.values()].find((one) => one.press.number === ask.number)?.press;
    if (!press || (ask.pressId && ask.pressId !== press.id)) return false;
    if (savingMove(ask.number)) return false;
    const isBack = notes.takeBack(press.id);
    if (isBack) this.take();
    else notify({ title: "Too late to undo", body: `${ask.title}: that was just saved.`, level: "warning" });
    wake(SETTLED);
    cx.notify();
    return isBack;
  }
  // One you put away, for good. Words that haven't gone yet are a draft again.
  bringBack(ask) {
    for (const note of notes.notesOut()) if (note.number === ask.number && note.as === "later") notes.takeBack(note.id);
    bringBack(ask);
  }
  // As Send for all is pressed, which sends all that waits.
  sendAll(cx, foldsOf) {
    this.take();
    for (const { press } of this.it.values()) if (!notes.isPlan(press)) rests.delete(press.id);
    notes.hurry();
    this.take();
    for (const one of this.it.values()) if (!one.leaves && !notes.isPlan(one.press)) one.timed = false;
    this.look(cx, foldsOf);
  }
  // What was pressed, taken back or saved since the last look, here or in the other place.
  take() {
    const open = new Map();
    for (const press of notes.pressed()) if (!press.out) open.set(press.number, press);
    for (const [number, press] of open) {
      const one = this.it.get(number);
      if (one?.press.id === press.id) one.press = press;
      else {
        // A fresh press on the same row belongs after every earlier move, even in the same millisecond.
        this.it.delete(number);
        this.it.set(number, { press });
      }
    }
    for (const [id, { press, at }] of saved) {
      if (this.seen.has(id)) continue;
      this.seen.add(id);
      const one = this.it.get(press.number);
      if (one?.press.id === id) one.saved = at;
      else if (!open.has(press.number)) this.it.set(press.number, { press, saved: at });
    }
    for (const [number, one] of this.it)
      if (!one.saved && open.get(number)?.id !== one.press.id) this.it.delete(number); // Taken back, or it couldn't be saved.
  }
  // Each one's time to go, from a draw or a press. `foldsOf(ask)` gives what starts its row on its way out.
  look(cx, foldsOf) {
    for (const one of this.it.values()) {
      if (one.timed) continue;
      one.timed = true;
      const goes = (cx) => {
        const { press, leaves } = one,
          left = endsAt(press) - Date.now();
        if (this.it.get(press.number) !== one || leaves) return;
        if (left > 0) return after(cx, Math.min(left, AFTER_MS), goes); // The pointer can leave it any time.
        one.leaves = true;
        if (!notes.isPlan(press)) foldsOf(press.ask)(cx);
        cx.notify();
        after(cx, GONE_MS + 20, (cx) => this.save(cx));
      };
      after(cx, Math.max(0, endsAt(one.press) - Date.now()), goes);
    }
  }
  // Whether the pointer is on its Undo, which stays for as long and a moment after.
  rests({ number, pressId }, isOver, owner = null) {
    const { press } = this.it.get(number) ?? {};
    if (!press || (pressId && pressId !== press.id) || !isWaiting(press) || isDue(press)) return;
    // The old row can hear that the pointer left after the new one heard it arrive.
    if (!isOver && (rests.get(press.id)?.owner ?? null) !== owner) return;
    rests.set(press.id, { isOn: isOver, left: Date.now(), owner });
  }
  // Saves the next one whose Undo is over, if none is on its way: one that was cut off comes after those nobody tried yet.
  save(cx) {
    const all = notes.pressed();
    if (all.some(isGoing)) return;
    const press = all.find(isDue) ?? all.find(isCutOff);
    if (!press) return;
    rests.delete(press.id);
    const its = notes.saves(press.id);
    cx.spawn(async (cx) => {
      await this.run(its, cx);
      this.save(cx);
      cx.notify();
    });
  }
  isIn(press) {
    const now = Date.now();
    for (const [id, { at }] of saved) if (now - at > READ_MS) saved.delete(id);
    saved.set(press.id, { press, at: now });
    notes.isSaved(press.id);
    wake(SETTLED);
  }
  // It's saved only over what you saw as you pressed: one that has changed since stays as it is now (`--seen`), and says so.
  async run(press, cx) {
    const { id, number, as, words, tries, ask } = press;
    if (as === "later") {
      const log = await inLog(press, cx);
      if (!log) return this.isUnsure(press);
      if (log.isChanged) return this.isLost(press, log);
      putAway(ask, press.at);
      return this.isIn(press);
    }
    const args = [
      `${home().replace(/\\/g, "/")}/.local/bin/activity`,
      ...(ask.idea
        ? ["idea", as, ask.id]
        : notes.isPlan(press)
          ? ["ask", "order", String(number), as]
          : ["ask", String(number), ...(as === "did" ? ["working", "--did"] : [as]), "--own"]),
      ...(words ? [`--note=${words}`] : []),
      `--press=${id}`,
      ...(ask.idea ? [] : [`--seen=${ask.at}`]),
    ];
    // It rejects where it never started or took too long, and then it can have been saved all the same, or be yet. So your words aren't given
    // back for that, or they'd be there to send again beside those that went. The log takes a press once, however often it's saved.
    const said = await exec("node", args, { timeout: SAVE_MS }).catch((err) => (console.log(String(err)), null));
    if (said?.code === 0) return this.isIn(press);
    if (said) console.log(`activity ask ${number} ${as}: ${said.stderr.trim().split("\n")[0]}`);
    const log = await inLog(press, cx);
    if (log?.has) return this.isIn(press);
    if (log && said) return this.isLost(press, log);
    this.isUnsure(press);
  }
  // One that nobody can tell of yet.
  isUnsure({ id, ask, as, words, tries, saving }) {
    notes.savesAgain(id, tries < TRIES ? saving + DEAD_MS : Date.now() + AGAIN_MS);
    if (tries !== TRIES) return;
    notify({
      title: as === "did" ? "Still saving that you did it" : "Still saving what you pressed",
      body: `${ask.title}${words ? ", with your note" : ""}. It's tried again by itself.`,
      level: "warning",
    });
  }
  // One the log surely doesn't have. Its words are a draft again.
  isLost({ id, ask, as, words }, { isChanged }) {
    notes.comesBack(id);
    wake(SETTLED);
    const note = words ? ", with your note" : "";
    notify({
      title: notes.isPlan({ as })
        ? "Couldn't save that change"
        : as === "did"
          ? "Couldn't save that you did it"
          : "Couldn't take that off your requests",
      body: isChanged
        ? `${ask.title} has changed since you pressed${words ? ". Your note is kept" : ""}.`
        : `${ask.title} is still there${note}. Try again.`,
      level: "warning",
    });
  }
  // Moving a request never counts as settling it, even if a question about it comes in while Undo is available.
  settling(number) {
    const one = this.it.get(number);
    return one && !notes.isPlan(one.press) ? one.press : null;
  }
  // Only the list and board show the order. Keep a move across the gap between a successful save and the log catching up.
  ordered(asks, live, answers) {
    if (!this.it.size && !live.some((one) => one.position) && (asks === live || !asks.some((one) => one.position)))
      return asks;
    const waiting = orderOf(live, answers),
      by = new Map(waiting.map((one) => [one.number, one]));
    let place = waiting[0]?.position ?? 0;
    for (const { press, saved } of this.it.values()) {
      if (press.as !== "first" && press.as !== "reset") continue;
      const one = by.get(press.number);
      if (!one || one.at !== press.ask.at) continue;
      if (saved && one.moved === press.id) {
        this.it.delete(one.number);
        continue;
      }
      by.set(one.number, { ...one, position: press.as === "first" ? --place : null });
    }
    const first = [...by.values()].reduce(
      (best, one) => (one.position && (!best || one.position < best.position) ? one : best),
      null,
    );
    return asks.map((ask) => {
      if (ask.settled || ask.stands !== "next") return ask;
      const one = by.get(ask.number);
      const position = one?.at === ask.at ? one?.position : null;
      if (!position && !ask.position) return ask;
      return { ...ask, position, startsNext: Boolean(one === first && position) };
    });
  }
  // `asks` with each of these as it stood, { settled, says, typed, leaves } on those that go, `typed` being your words with it. `now` is what the log has, which `asks` can be behind
  // while the list is held still under the pointer. `folding` says whether a row is still on its way out.
  over(asks, live, folding, now = Date.now()) {
    this.take();
    if (!this.it.size) return asks;
    const all = new Map(asks.map((ask) => [ask.number, ask]));
    for (const [number, one] of this.it) {
      if (notes.isPlan(one.press)) {
        if (one.saved && now > one.saved + READ_MS) this.it.delete(number);
        continue;
      }
      // A different project's log says nothing about this press. Its timer still runs in look().
      if (!this.shows(one.press.ask)) continue;
      const { ask, as } = one.press,
        had = live.find((other) => other.number === number),
        stood = had?.at === ask.at && had.stands === ask.stands,
        isPast = (ms) => now > endsAt(one.press) + ms;
      one.went ||= Boolean(one.saved) && !stood;
      // As it stood again after that, it was brought back somewhere else.
      if (stood && as !== "later" && (one.went || now > one.saved + READ_MS)) {
        this.it.delete(number);
        all.set(number, had);
        continue;
      }
      // A page out of sight runs no timers, so one past its time is gone by the next draw.
      one.left ||= one.leaves ? !folding(number) || isPast(LATE_MS) : isPast(GONE_MS);
      if (!one.left)
        all.set(number, {
          ...ask,
          pressId: one.press.id,
          settled: as,
          says: saysOf(one.press),
          typed: one.press.words,
          leaves: Boolean(one.leaves),
        });
      else if (!one.saved) all.delete(number); // On its way to the log.
      else if (as === "later") this.it.delete(number); // Its row says it was put away from here on.
      else if (had && !stood) all.set(number, had); // Marked as done, it's under what finished today.
      else all.delete(number);
      // Forgotten once the list has caught up as well.
      if (one.left && one.went && asks === live) this.it.delete(number);
    }
    return [...all.values()].sort((a, b) => a.number - b.number);
  }
}
