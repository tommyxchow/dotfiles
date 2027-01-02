// The row goes first. A press on a tab lights it and opens its name at once, and what's under the row, which can hold the whole window for a
// few hundred ms as it's drawn, is drawn once the row's move is over. Before, the press looked stuck until that draw was done (1/1). Whoever draws
// it hears of the press right away all the same and does the waiting, or a key pressed meanwhile would be for the doc before.

import { NEXT, isStill } from "./motion.js";

// How long a move of the names takes until a stop in it can't be seen: the spring of a pinned tab (OPENS) has 1% of its way left by then.
export const LEAD = 240;
// How long the draw waits, where `moves` says that names open or close with the press. Else the row is lit by then.
export const leadOf = (moves) => (moves && !isStill() ? LEAD : NEXT);
// A page that hasn't come by now won't, so the row says again what's really open.
const MOST = 2000;
// How late a press may be sent before its timer counts as lost.
const LOST = 200;

export class TabAhead {
  constructor() {
    this.goes = null; // The tab pressed, until it's the open one, as { key, past, send, due, at, sent }.
    this.real = null; // The one that's open.
  }
  // Sends the press after `wait` ms, and of several within that only the last.
  go(key, send, wait, cx) {
    const now = Date.now(),
      goes = {
        key,
        // What may still come up on the way there, like the page of the press before.
        past: new Set([this.real, this.goes?.key, ...(this.goes?.past ?? [])]),
        send,
        due: now + wait,
        at: now,
        sent: false,
      };
    this.goes = goes;
    cx.notify();
    if (wait) cx.timer.after(wait, () => this.sends(goes));
    else this.sends(goes);
    cx.timer.after(MOST, (cx) => this.goes === goes && cx.notify());
  }
  sends(goes) {
    if (this.goes !== goes || goes.sent) return;
    goes.sent = true;
    goes.send();
  }
  // Said now and then by a timer of the row's own.
  look() {
    if (this.goes && Date.now() > this.goes.due + LOST) this.sends(this.goes);
  }
  // Which of `keys` the row shows as open, where `real` is. Another one that opened meanwhile, by a key or a link, wins.
  on(keys, real) {
    this.real = real;
    const { goes } = this;
    if (!goes) return real;
    const isThere = goes.sent && real === goes.key;
    if (
      isThere ||
      !keys.includes(goes.key) ||
      (real !== goes.key && !goes.past.has(real)) ||
      Date.now() - goes.at >= MOST
    )
      this.goes = null;
    return this.goes ? goes.key : real;
  }
  // The same for tabs that say it themselves, by the name of what each has for it.
  over(tabs, id, is) {
    const key = this.on(
      tabs.map((tab) => tab[id]),
      tabs.find((tab) => tab[is])?.[id] ?? null,
    );
    return tabs.map((tab) => (Boolean(tab[is]) === (tab[id] === key) ? tab : { ...tab, [is]: tab[id] === key }));
  }
}
