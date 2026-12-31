// A × that acts on a second press in the same spot, so a slip is harmless: the usage card's leftover programs (tc-side/leftover-rows.js). One
// that ends a session asks under itself instead (close-check.js).

const ARMED_MS = 4000, // How long it waits for the second press,
  TWICE_MS = 300; // and how soon that can come: the second half of a double click is one slip, not two.

// Which × had its first press, for all of one view.
export class Twice {
  constructor() {
    this.armed = null;
  }
  on(id) {
    return this.armed?.id === id;
  }
  // What this press on `id` is: "first", "second", or a "slip".
  press(id, cx, now = Date.now()) {
    if (this.on(id)) {
      if (now - this.armed.at < TWICE_MS) return "slip";
      this.armed = null;
      return "second";
    }
    const mine = (this.armed = { id, at: now });
    cx.timer.after(ARMED_MS, (cx) => {
      if (this.armed !== mine) return;
      this.armed = null;
      cx.notify();
    });
    return "first";
  }
}
