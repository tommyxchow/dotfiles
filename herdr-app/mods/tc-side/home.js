// What the tab bar needs of the sidebar, at the end, and before it what the Home page shows of it, put in Herdr's shared state for it (shared/home-data.js) while a Home is
// on screen. Once a second at most, and only when something in it changed or a minute has gone by, since each
// change there redraws every mod.

import { focused, panes, setShared, shared } from "herdr";
import { MARKS } from "./shared/work-states.js";

const EVERY_MS = 1000;
// Often enough that Home never takes a running sidebar for one that stopped (STALE_MS there).
const AGAIN_MS = 60_000;
const homeShown = () => { const tab = focused()?.tab; return panes().some((p) => p.mod === "tc-home" && p.tab === tab); };

export class HomeShare {
  // `read` gives what `key` holds, or null while that can't be told, which leaves the last of it there.
  constructor(key, read) { this.key = key; this.read = read; this.looked = 0; this.shared = 0; }
  tick(now = Date.now()) {
    if (now - this.looked < EVERY_MS || !homeShown()) return;
    this.looked = now;
    const value = this.read(), said = JSON.stringify(value);
    if (value === null || (said === this.said && now - this.shared < AGAIN_MS)) return;
    setShared(this.key, { at: now, ...value });
    this.said = said; this.shared = now;
  }
}

// The marks an agent's tab can't work out on its own, shared whether or not a Home or the sidebar itself is on screen,
// and only when one changed.
export class MarkShare {
  constructor(read) { this.read = read; this.looked = 0; }
  tick(now = Date.now()) {
    if (now - this.looked < EVERY_MS) return;
    this.looked = now;
    const marks = this.read();
    if (marks && JSON.stringify(marks) !== JSON.stringify(shared(MARKS) ?? {})) setShared(MARKS, marks);
  }
}
