// What you settle yourself on Home: a request you don't need any more, or one you did yourself. It's saved at once (`activity ask`,
// bin/activity.mjs), and its row says so in its place for a moment, with an Undo, before it folds away.

import { exec, home, notify } from "herdr";

const STAYS_MS = 8000,
  LATE_MS = 2000, // A page out of sight runs no timers, so one this far past its time is gone by the next draw.
  READ_MS = 30_000, // By then the log has been read again since something was saved, on a full PC too.
  SAVE_MS = 20_000;
export const SETTLES = { dropped: "Not needed", done: "Marked as done" };

export class Settled {
  constructor() {
    // By its number: { ask, as, until, leaves, left, went, saved }. `ask` is as it stood, `as` null for one brought back, `went` once the log had it, and `saved` when it was.
    this.it = new Map();
    this.last = Promise.resolve();
  }

  // `folds` starts its row on its way out. The second click of a double one is on a row that has gone already, and the log would refuse it. One that
  // came back since is another.
  settle(ask, as, cx, folds) {
    const was = this.it.get(ask.number);
    if (was?.as && was.ask.at === ask.at && was.ask.stands === ask.stands) return;
    const one = { ask, as, until: Date.now() + STAYS_MS };
    this.it.set(ask.number, one);
    this.save(one, [as, "--own"], cx);
    cx.timer.after(STAYS_MS, (cx) => {
      if (this.it.get(ask.number) !== one) return;
      one.leaves = true;
      folds(cx);
      cx.notify();
    });
  }
  undo(ask, cx) {
    const undoes = this.it.get(ask.number);
    if (!undoes?.as) return;
    const one = { ask: undoes.ask, as: null, undoes };
    this.it.set(ask.number, one);
    this.save(one, ["back"], cx);
  }
  // One after another, so an Undo never gets there before what it takes back.
  save(one, args, cx) {
    const { number, title } = one.ask,
      file = `${home().replace(/\\/g, "/")}/.local/bin/activity`;
    const saved = (this.last = this.last.then(async () => {
      if (one.undoes?.failed) return { code: 0 }; // It never went, so there's nothing to take back.
      const r = await exec("node", [file, "ask", String(number), ...args], { timeout: SAVE_MS }).catch((err) => ({
        code: 1,
        stderr: String(err),
      }));
      one.failed = r.code !== 0;
      return r;
    }));
    cx.spawn(async (cx) => {
      const { code, stderr } = await saved;
      one.saved = Date.now();
      if (code === 0) return;
      console.log(`activity ask ${number} ${args[0]}: ${stderr.trim().split("\n")[0]}`);
      if (this.it.get(number) !== one) return;
      this.it.delete(number); // Back to what's saved.
      notify({
        title: one.as ? "Couldn't take that off your requests" : "Couldn't bring that back",
        body: one.as ? `${title} is still there. Try again.` : `${title} is off your requests.`,
        level: "warning",
      });
      cx.notify();
    });
  }

  // `asks` with each of these as it stood, { settled, leaves } on those that go. `now` is what the log has, which `asks` can be behind
  // while the list is held still under the pointer. `folding` says whether a row is still on its way out.
  over(asks, live, folding, now = Date.now()) {
    if (!this.it.size) return asks;
    const all = new Map(asks.map((ask) => [ask.number, ask]));
    for (const [number, one] of this.it) {
      const { ask } = one,
        had = live.find((other) => other.number === number),
        stood = had?.at === ask.at && had.stands === ask.stands,
        isRead = one.saved && now > one.saved + READ_MS;
      if (one.as) {
        one.went ||= !stood;
        // As it stood again after that, it was brought back somewhere else.
        if (stood && (one.went || isRead)) {
          this.it.delete(number);
          all.set(number, had);
          continue;
        }
        one.left ||= (one.leaves && !folding(number)) || now > one.until + LATE_MS;
        if (!one.left) all.set(number, { ...ask, settled: one.as, leaves: Boolean(one.leaves) });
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
