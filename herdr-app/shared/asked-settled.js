// What you settle yourself on Home or in the Inbox: a request you don't need any more, one you did yourself, or your part of one (`did`),
// which its session checks next, or one for later (`later`), which is only remembered here (request-do.js). The rest is saved at once
// (`activity ask`, bin/activity.mjs), and its row says so in its place for a moment, with an Undo, before it folds away. Both places have a
// list of their own here, and each hears at once what was pressed in the other (`SETTLED`). What you typed along with it (request-notes.js) is
// saved in the same go, so it's a draft again when that fails or is taken back.

import { exec, home, notify } from "herdr";
import { bringBack, putAway } from "./request-do.js";
import { draftOf, keepDraft, notesOut, isSame, isSaved, post, unpost, wentOut } from "./request-notes.js";
import { tell, told, wake } from "./tell.js";
import { AFTER_MS, RESTS_MS, UNDO_MS } from "./undo-time.js";

const LATE_MS = 2000, // A page out of sight runs no timers, so one this far past its time is gone by the next draw.
  READ_MS = 30_000, // By then the log has been read again since something was saved, on a full PC too.
  SAVED_MS = 4000, // What an Undo pressed at the last moment has to be saved in.
  SAVE_MS = 20_000;
const SETTLES = { dropped: "Not needed", done: "Marked as done", did: "You did it", later: "Back tomorrow" };
// What its row says, `words` being what you typed with it.
const saysOf = ({ as, words }) => `${SETTLES[as]}${words ? ", with your note" : ""}`;
// The last presses, the oldest first: { ask, as, words, until, undoes, sent }, which every list takes as they are. `ask` is as it stood, `as` null
// for one brought back, and `sent` is filled in as it goes: { began, saved, failed }.
export const SETTLED = "tc.asks.settled";
// Those still to be saved, the oldest first, one after another whichever place each was pressed in, so an Undo never gets there before what it
// takes back. It's a list and nobody waits on another's promise, since a reload strands what a panel waits for: whoever is still here goes on.
const DEAD_MS = SAVE_MS + 5000; // One that began this long ago has ended, with nobody left to hear how.
const queue = (globalThis.tcSettling ??= []);

// What was typed with a press goes out once that's saved, and is a draft again when it's taken back. The check of one you did has it from the log.
// It's posted as `saving` before that, since a reload meanwhile leaves nobody who hears that it's saved.
const posts = ({ ask, as, words, until, pressed }, saving) =>
  as !== "did" && post(ask, as, words, pressed ?? until - UNDO_MS, saving);
function goesOut(press) {
  const { ask, words } = press,
    isHere = notesOut().some((note) => note.number === ask.number && note.words === words);
  // Still a draft and no note: it was taken for one that wasn't saved, by a log read before the PC slept.
  if (!isHere && isSame(draftOf(ask.number), words)) posts(press, false);
  wentOut(ask.number, words);
  isSaved(ask.number, words);
}
function comesBack({ ask, words }) {
  const had = draftOf(ask.number).trim();
  unpost((note) => note.number === ask.number && note.words === words);
  if (had !== words) keepDraft(ask.number, had ? `${words}\n${had}` : words);
}

export class Settled {
  constructor() {
    // By its number: { press, leaves, left, went, timed }. `went` once the log had it.
    this.it = new Map();
    // What was pressed longer ago has gone everywhere, and so has one that was taken back.
    const all = told(SETTLED) ?? [],
      undone = new Set(all.map(({ undoes }) => undoes));
    this.seen = new Set(all.filter((press) => !press.as || undone.has(press) || press.until < Date.now()));
  }

  // The second click of a double one is on a row that has gone already, and the log would refuse it. One that
  // came back since is another.
  settle(ask, as, cx, folds, words = "") {
    this.take();
    const was = this.it.get(ask.number)?.press;
    if (was?.as && was.ask.at === ask.at && was.ask.stands === ask.stands) return;
    this.press({ ask, as, words, until: Date.now() + UNDO_MS, undoes: null, sent: {} }, cx);
    this.look(cx, () => folds);
  }
  undo(ask, cx) {
    this.take();
    const undoes = this.it.get(ask.number)?.press;
    if (!undoes?.as) return;
    this.press({ ask: undoes.ask, as: null, until: undoes.until, undoes, sent: {} }, cx);
  }
  // One you put away, for good. Words that haven't gone yet are a draft again.
  bringBack(ask, cx) {
    const unsent = notesOut().find((note) => note.number === ask.number && note.as === "later" && !note.began);
    if (!unsent) return bringBack(ask);
    const undoes = { ask, as: "later", words: unsent.words, until: unsent.at + UNDO_MS, sent: {} };
    this.press({ ask, as: null, until: Date.now(), undoes, sent: {} }, cx);
  }
  press(press, cx) {
    const now = Date.now();
    tell(SETTLED, [...(told(SETTLED) ?? []).filter(({ until }) => now < until + READ_MS), press]);
    this.take();
    const { as, undoes } = press,
      isLater = (as ?? undoes.as) === "later";
    const isHere = isLater && !(press.words || undoes?.words); // Nothing to save.
    if (isLater) (as ? putAway : bringBack)(press.ask);
    if (isHere) Object.assign(press.sent, { began: now, saved: now });
    if (undoes?.words) comesBack(undoes);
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
  holds(number) {
    const press = this.it.get(number)?.press;
    return (
      Boolean(press) && (press.as === null || (press.pressed !== undefined && Date.now() < press.until + SAVED_MS))
    );
  }
  // Starts the next one, if none is on its way. The Inbox asks it every few seconds too, for what a reload left.
  save(cx) {
    const now = Date.now();
    while (queue.length) {
      const { sent, undoes } = queue[0];
      if (sent.began && !sent.saved && now - sent.began < DEAD_MS) return;
      if (!sent.began && !undoes?.sent.failed) break;
      sent.saved ??= now; // One that takes back what never went has nothing to do.
      queue.shift();
    }
    const [press] = queue;
    if (!press) return;
    const { ask, as, words, undoes, sent } = press,
      isLater = (as ?? undoes?.as) === "later",
      isLatest = () => (told(SETTLED) ?? []).findLast((one) => one.ask.number === ask.number) === press;
    sent.began = now;
    // One from before a restart was never saved, or it wouldn't be there to press again.
    if (as) unpost((note) => note.number === ask.number && note.saving && !note.began);
    if (words && isLatest()) posts(press, true);
    cx.spawn(async (cx) => {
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
      Object.assign(sent, { failed: code !== 0, saved: Date.now() });
      this.save(cx);
      const isLast = isLatest();
      if (code === 0) {
        if (words && isLast) goesOut(press);
        return;
      }
      if (undoes?.words) {
        posts(undoes, false);
        goesOut(undoes);
      } else if (words && isLast && notesOut().some((one) => one.number === ask.number && one.saving && !one.began))
        comesBack(press); // Not once they went, as after a PC slept through its save.
      if (as && isLater && isLast) bringBack(ask);
      console.log(`activity ask ${ask.number} ${args[3]}: ${stderr.trim().split("\n")[0]}`);
      wake(SETTLED);
      if (!isLast) return;
      notify({
        title: !as
          ? "Couldn't bring that back"
          : as === "did"
            ? "Couldn't save that you did it"
            : isLater
              ? "Couldn't save your note"
              : "Couldn't take that off your requests",
        body: as
          ? `${ask.title} is still there${words ? ", with your note" : ""}. Try again.`
          : `${ask.title} is off your requests.`,
        level: "warning",
      });
      cx.notify();
    });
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
