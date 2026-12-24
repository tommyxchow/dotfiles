// What the tab bar needs of the sidebar, at the end, and before it what the Home and Agents pages show of it, put in
// Herdr's shared state for them (shared/home-data.js) while either is on screen. Once a second, sooner as the Inbox's lamp
// turns or the rows in sight here change, and only when something in it changed or a minute has gone by, since each change there redraws every mod.

import { setShared, shared } from "herdr";
import { shownPages } from "./shared/pages.js";
import { MARKS } from "./shared/work-states.js";

const EVERY_MS = 1000;
// Often enough that Home never takes a running sidebar for one that stopped (STALE_MS there).
const AGAIN_MS = 60_000;
const homeShown = () => shownPages().some((page) => ["home", "agents"].includes(page));

export class HomeShare {
  // `read` gives what `key` holds, or null while that can't be told, which leaves the last of it there.
  constructor(key, read) {
    this.key = key;
    this.read = read;
    this.looked = 0;
    this.shared = 0;
  }
  // `soon` for what can't wait for its second.
  tick(now = Date.now(), soon = false) {
    if ((!soon && now - this.looked < EVERY_MS) || !homeShown()) return;
    this.looked = now;
    const value = this.read(),
      said = JSON.stringify(value);
    if (value === null || (said === this.said && now - this.shared < AGAIN_MS)) return;
    setShared(this.key, { at: now, ...value });
    this.said = said;
    this.shared = now;
  }
}

// What the tab bar and the Inbox can't work out on their own, like an agent's mark, shared whether or not a Home or the
// sidebar itself is on screen, and only when it changed. `wanted` is for what's read only while something asks for it, and
// says what: a new one is read at the next tick.
export class MarkShare {
  constructor(read, key = MARKS, wanted = () => key) {
    this.read = read;
    this.key = key;
    this.wanted = wanted;
    this.looked = 0;
  }
  tick(now = Date.now()) {
    const wanted = this.wanted();
    if (!wanted || (wanted === this.last && now - this.looked < EVERY_MS)) return;
    this.looked = now;
    this.last = wanted;
    const marks = this.read();
    if (marks && JSON.stringify(marks) !== JSON.stringify(shared(this.key) ?? {})) setShared(this.key, marks);
  }
}
