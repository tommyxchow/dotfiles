// What you settle yourself on Home: a request you don't need any more, or one you did yourself. It's saved at once (`activity ask`,
// bin/activity.mjs), and its row says so in its place for a moment, with an Undo, before it folds away.

import { exec, home, notify } from "herdr";

const STAYS_MS = 8000,
  LATE_MS = 2000, // A page out of sight runs no timers, so one this far past its time is gone by the next draw.
  SAVE_MS = 20_000;
export const SETTLES = { dropped: "Not needed", done: "Marked as done" };

export class Settled {
  constructor() {
    this.it = new Map(); // By its number: { ask, as, until, leaves, left }, `ask` as it stood, and `as` null for one brought back.
    this.last = Promise.resolve();
  }

  // `folds` starts its row on its way out.
  settle(ask, as, cx, folds) {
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
    const { ask: was } = this.it.get(ask.number),
      one = { ask: was, as: null, until: Date.now() + STAYS_MS };
    this.it.set(ask.number, one);
    this.save(one, ["back"], cx);
  }
  // One after another, so an Undo never gets there before what it takes back.
  save(one, args, cx) {
    const { number, title } = one.ask,
      file = `${home().replace(/\\/g, "/")}/.local/bin/activity`;
    const saved = (this.last = this.last.then(() =>
      exec("node", [file, "ask", String(number), ...args], { timeout: SAVE_MS }).catch((err) => ({
        code: 1,
        stderr: String(err),
      })),
    ));
    cx.spawn(async (cx) => {
      const { code, stderr } = await saved;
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

  // `asks` with each of these as it stood, { settled, leaves } on those that go. `folding` says whether a row is still on its way out.
  // The log hears of a change a moment later, and a list held still under the pointer later than that, so one that left stays out until then.
  over(asks, folding, now = Date.now()) {
    if (!this.it.size) return asks;
    const all = new Map(asks.map((ask) => [ask.number, ask]));
    for (const [number, one] of this.it) {
      const listed = all.get(number),
        isOld = listed?.at === one.ask.at && listed.stands === one.ask.stands;
      if ((one.leaves && !folding(number)) || (one.as && now > one.until + LATE_MS)) one.left = true;
      if (one.left ? !isOld : !one.as && now > one.until) this.it.delete(number);
      else if (one.left) all.delete(number);
      else all.set(number, one.as ? { ...one.ask, settled: one.as, leaves: Boolean(one.leaves) } : one.ask);
    }
    return [...all.values()].sort((a, b) => a.number - b.number);
  }
}
