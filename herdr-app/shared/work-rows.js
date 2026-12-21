// The work no one agent has, like a pull request whose session has closed, as rows in the sidebar (tc-side) and on Home
// (tc-docs). What a click on one does is here, so both do the same.

import { focused } from "herdr";

// Long enough to read two words, and gone before the next click.
const SAID_MS = 2500;

// The last click on a row, and what the row says of it for a moment. A page opens in the browser, which can be behind
// this window or on another screen, and a session can be in front already, so without a word either looks like a click
// that did nothing. `goTo(address)` shows a session.
export class Clicks {
  constructor() { this.last = null; }
  says(id) { return this.last?.id === id ? this.last.words : null; }

  press({ id, url, address }, cx, goTo) {
    // `shown` is one with no pane of its own, like a helper, over whatever has the focus.
    const at = focused(), words = url ? this.open(url, cx) : (at?.shown ?? at?.terminal) === address ? "Already open" : null;
    if (!url && !words) goTo(address);
    const last = this.last = words && { id, words };
    if (last) cx.timer.after(SAID_MS, (cx) => { if (this.last !== last) return; this.last = null; cx.notify(); });
    cx.notify();
  }

  // Herdr turns down an address that isn't a web page's.
  open(url, cx) { try { cx.open_url(url); return "Opening…"; } catch { return "Couldn't open it"; } }
}
