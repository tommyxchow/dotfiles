// The Inbox's red light comes up once as something new starts to need you, and settles back in under two seconds. Once for each thing and
// never over and over: what always moves is soon ignored, and a light that only sits there is too.
//
// It's drawn in steps of the light's own small view, about 35 of them, and nothing at rest. Herdr would lay out the whole sidebar for each frame of a fade.

import { window } from "herdr";
import { News, SETTLES_MS } from "./rings.js";
import { isStill } from "./shared/motion.js";

const RISES = 450,
  SETTLES = 1350, // In ms.
  STEP = 50,
  AGAIN = 60_000; // A session that stops a second time is new when it has gone on for this long. Sooner, it only flickered.
const eased = (share) => share * share * (3 - 2 * share);
// How far up it is so long after it began, from 0 to 1.
export const levelAt = (ms) =>
  ms <= 0 || ms >= RISES + SETTLES ? 0 : eased(ms < RISES ? ms / RISES : 1 - (ms - RISES) / SETTLES);

export class Swell {
  // `paint(cx)` draws the view the light is in, and `told()` says that it began or ended.
  constructor(paint, told) {
    this.paint = paint;
    this.told = told;
    this.from = Date.now() + SETTLES_MS; // What's read before then was there already, as for the bell.
    this.news = new News();
    this.gone = new Map(); // When each that can come back was last there, by its key.
    this.began = null;
  }
  get on() {
    return this.began !== null;
  }
  level(now = Date.now()) {
    return this.on ? levelAt(now - this.began) : 0;
  }
  // As the Inbox is drawn. `items` is all that needs you, as the bell has it: `isQuiet` for one something else here stands for, and `returns`
  // for one that can need you a second time.
  look(items, isSame, shows, cx) {
    const now = Date.now(),
      left = this.news.last.filter((one) => one.returns && !items.some(({ key }) => key === one.key));
    for (const { key } of left) this.gone.set(key, now);
    for (const { key } of items) {
      if (now - (this.gone.get(key) ?? now) >= AGAIN) this.news.known.delete(key);
      this.gone.delete(key);
    }
    const fresh = this.news.look(items, isSame).filter((one) => !one.isQuiet);
    if (!shows) this.began = null; // Folded, the light's own view is gone, and a step would draw the whole sidebar.
    // Ones that come together, or while it's up, are one swell.
    if (now < this.from || !fresh.length || this.on || !shows || isStill() || window()?.visible === false) return;
    this.began = now;
    this.step(cx, now);
  }
  step(cx, began) {
    cx.timer.after(STEP, (cx) => {
      if (this.began !== began) return;
      if (Date.now() - began >= RISES + SETTLES) this.began = null;
      this.paint(cx);
      if (this.on) this.step(cx, began);
      else this.told();
    });
  }
}
