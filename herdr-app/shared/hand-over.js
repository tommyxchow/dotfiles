// How one card or tooltip takes another's place with nothing blank in between. Herdr draws a popup a frame after it's asked
// for, or later, since it first measures what the popup hangs on. So the last one stays just as it was until the next is laid
// out, out of sight, and then the two change places in one draw.

import { div } from "gpui-kit";

// Herdr takes two or three frames. This is for a size that never comes, and well under what a card outlasts the pointer.
export const LATE = 120;

export class HandOver {
  // `last` is the one that still shows, with what it's drawn by, or null while nothing changes hands.
  constructor() {
    this.last = null;
    this.nth = 0;
  }
  // `last` gives way to one that's drawn from now on with `laid`. While it waits, a third one takes the place of that one, and
  // what shows is still the first. `done(last, cx)` draws both again.
  begin(last, cx, done) {
    if (!this.last) {
      this.last = last;
      this.done = done;
    }
    const nth = ++this.nth;
    cx.timer.after(LATE, (cx) => this.ready(nth, cx));
  }
  ready(nth, cx) {
    if (nth !== this.nth || !this.last) return;
    const { last } = this;
    this.last = null;
    this.done(last, cx);
  }
  // For what can't wait, like one that's done with.
  now(cx) {
    this.ready(this.nth, cx);
  }
  // For one that's gone, or that the pointer came back to, which is there already.
  clear() {
    this.last = null;
    this.nth++;
  }
  // Goes on the next one, inside its popup. The id is new each time, since Herdr says a size only when it changes.
  laid(id) {
    const { nth } = this;
    return (el) =>
      this.last
        ? el.opacity(0).child(
            div()
              .id(`laid-${nth}-${id}`)
              .absolute()
              .inset_0()
              .on_size_change((_size, cx) => this.ready(nth, cx)),
          )
        : el;
  }
}

// Nothing opens under a tab that's dragged over the panes (beside.js), which hear the pointer pass as ever.
export const dragsTab = () => Boolean(globalThis.tcBeside?.up);
