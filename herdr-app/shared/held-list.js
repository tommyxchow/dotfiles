// A list that holds still under the pointer, on Home and in the sidebar.

import { window } from "herdr";

// The list as it was when the pointer came onto it, so no row moves as you go to press it. A pointer left lying there lets
// go of it soon, and so does a window you aren't in.
const HOLD_MS = 5000;
export class HeldList {
  asks = null; at = 0;
  hold(asks, now = Date.now()) { this.asks = asks; this.at = now; }
  drop() { this.asks = null; }
  // Once a second. True when it just let go.
  tick(now = Date.now()) { if (!this.asks || (window()?.active && now - this.at < HOLD_MS)) return false; this.drop(); return true; }
}
