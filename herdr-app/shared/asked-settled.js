// What you settle yourself on Home or in the Inbox: a request you don't need any more, one you did yourself, or your part of one (`did`),
// which its session checks next, or one for later (`later`), which is only remembered here (request-do.js). The rest is saved at once
// (`activity ask`, bin/activity.mjs), and its row says so in its place for a moment, with an Undo, before it folds away. Both places have a
// list of their own here, and each hears at once what was pressed in the other (`SETTLED`).

import { exec, home, notify } from "herdr";
import { bringBack, putAway } from "./request-do.js";
import { tell, told, wake } from "./tell.js";

const STAYS_MS = 8000,
  LATE_MS = 2000, // A page out of sight runs no timers, so one this far past its time is gone by the next draw.
  READ_MS = 30_000, // By then the log has been read again since something was saved, on a full PC too.
  SAVE_MS = 20_000;
export const SETTLES = { dropped: "Not needed", done: "Marked as done", did: "You did it", later: "Back tomorrow" };
// The last presses, the oldest first: { ask, as, until, undoes, sent }, which every list takes as they are. `ask` is as it stood, `as` null
// for one brought back, and `sent` is filled in as it goes: { began, saved, failed }.
export const SETTLED = "tc.asks.settled";
// Those still to be saved, the oldest first, one after another whichever place each was pressed in, so an Undo never gets there before what it
// takes back. It's a list and nobody waits on another's promise, since a reload strands what a panel waits for: whoever is still here goes on.
const DEAD_MS = SAVE_MS + 5000; // One that began this long ago has ended, with nobody left to hear how.
const queue = (globalThis.tcSettling ??= []);

export class Settled {
  constructor() {
    // By its number: { press, leaves, left, went, timed }. `went` once the log had it.
    this.it = new Map();
    // What was pressed longer ago has gone everywhere.
    this.seen = new Set((told(SETTLED) ?? []).filter(({ as, until }) => !as || until < Date.now()));
  }

  // The second click of a double one is on a row that has gone already, and the log would refuse it. One that
  // came back since is another.
  settle(ask, as, cx, folds) {
    this.take();
    const was = this.it.get(ask.number)?.press;
    if (was?.as && was.ask.at === ask.at && was.ask.stands === ask.stands) return;
    this.press({ ask, as, until: Date.now() + STAYS_MS, undoes: null, sent: {} }, cx);
    this.look(cx, () => folds);
  }
  undo(ask, cx) {
    this.take();
    const undoes = this.it.get(ask.number)?.press;
    if (!undoes?.as) return;
    this.press({ ask: undoes.ask, as: null, until: undoes.until, undoes, sent: {} }, cx);
  }
  press(press, cx) {
    const now = Date.now();
    tell(SETTLED, [...(told(SETTLED) ?? []).filter(({ until }) => now < until + READ_MS), press]);
    this.take();
    const { as, undoes } = press,
      isLater = (as ?? undoes.as) === "later";
    if (isLater) {
      (as ? putAway : bringBack)(press.ask);
      Object.assign(press.sent, { began: now, saved: now });
    }
    wake(SETTLED);
    if (isLater) return;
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
      after(Math.max(0, one.press.until - Date.now()), (cx) => {
        if (this.it.get(one.press.ask.number) !== one) return;
        one.leaves = true;
        foldsOf(one.press.ask)(cx);
        cx.notify();
      });
    }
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
    const { ask, as, sent } = press;
    sent.began = now;
    cx.spawn(async (cx) => {
      const file = `${home().replace(/\\/g, "/")}/.local/bin/activity`,
        args = [
          file,
          "ask",
          String(ask.number),
          ...(as === "did" ? ["working", "--did", "--own"] : as ? [as, "--own"] : ["back"]),
        ];
      const { code, stderr } = await exec("node", args, { timeout: SAVE_MS }).catch((err) => ({
        code: 1,
        stderr: String(err),
      }));
      Object.assign(sent, { failed: code !== 0, saved: Date.now() });
      this.save(cx);
      if (code === 0) return;
      console.log(`activity ask ${ask.number} ${args[3]}: ${stderr.trim().split("\n")[0]}`);
      wake(SETTLED);
      if ((told(SETTLED) ?? []).findLast((one) => one.ask.number === ask.number) !== press) return;
      notify({
        title: !as
          ? "Couldn't bring that back"
          : as === "did"
            ? "Couldn't save that you did it"
            : "Couldn't take that off your requests",
        body: as ? `${ask.title} is still there. Try again.` : `${ask.title} is off your requests.`,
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
        if (!one.left) all.set(number, { ...ask, settled: as, leaves: Boolean(one.leaves) });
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
