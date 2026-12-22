import { layout, setShared, shared } from "herdr";
import { HeldList } from "./shared/held-list.js";
import { NEXT, windowTall } from "./shared/motion.js";
import { SIDEBAR, findNode, railWidth, resizeSidebar } from "./shared/sidebar.js";

// Its width, and folding or hiding it, which the tab bar does too.
export * from "./shared/sidebar.js";

// The Inbox and the agents hold still together while the pointer is on either, since the Inbox growing pushes the agents
// down. Each says what it drew (`drew`) and draws by what's held (`of`), which is what it last drew, so a row that has left
// isn't drawn again. A press that's meant to move a row lets go first (`free`). `told` draws them all.
export class Still {
  constructor() { this.lists = new Map(["inbox", "agents"].map((name) => [name, new HeldList()])); this.drawn = new Map(); this.over = new Set(); this.told = (cx) => cx.notify(); }
  of(name) { return this.lists.get(name).asks; }
  get held() { return [...this.lists.values()].some((list) => list.asks); }
  // Null for one with no rows in sight.
  drew(name, what) { this.drawn.set(name, what); const list = this.lists.get(name); if (list.asks) list.asks = what; }
  moves(name) { this.over.add(name); for (const [one, list] of this.lists) list.hold(list.asks ?? this.drawn.get(one) ?? null); }
  // On its way from one to the other it's on neither for a moment.
  leaves(name, cx) { this.over.delete(name); cx.timer.after(NEXT, (cx) => { if (!this.over.size && this.held) this.free(cx); }); }
  // What was drawn goes too, or a move before the next draw would hold it again. So does what the pointer is on, since a card
  // that closes under it never says it left.
  free(cx) {
    const { held } = this;
    for (const list of this.lists.values()) list.drop();
    this.drawn.clear(); this.over.clear();
    if (held && cx) this.told(cx);
  }
  tick(cx) { if ([...this.lists.values()].filter((list) => list.tick()).length) { this.free(); this.told(cx); } }
}

// How the sidebar's three lists share its height, in one column so that what is under a fold moves with it (main.js).
// Spaces takes the height its rows need, up to where a drag of the line under it left off; past that it scrolls. Inbox takes
// up to half of what Spaces leaves (inbox.js), and Agents the rest.
// Agents keeps room for its heading, one group's and an agent under it, however short the window is, and Spaces, open, for
// most of a row, or a drag up to its heading would look folded.
const AGENTS_ROOM = 148, OPEN_LEAST = 63;
// A saved ceiling of 90 isn't a drag: the part couldn't go under 90px before 2026-12-19, and stopping there was read as
// one. It counts as no ceiling, so more spaces grow the part again.
const OLD_LEAST = 90;
const spacesFitKey = (name = shared("layout")) => JSON.stringify(["spaces.fit", name]);
// `alone` is for a list in a block of its own, as an older layout has them: that block says how tall it is, and this only
// that it's no taller than the window.
export class Split {
  constructor(alone = false) { this.alone = alone; this.total = 0; this.spaces = 0; this.inbox = 0; this.dragged = null; this.still = new Still(); }
  get own() { return this.alone && !this.total; }
  cap() { if (this.dragged !== null) return this.dragged; const cap = shared(spacesFitKey())?.cap; return typeof cap !== "number" || cap === OLD_LEAST ? Infinity : cap; }
  drag(px) { this.dragged = Math.round(Math.max(px, OPEN_LEAST)); }
  // Saved once it's let go, since saving draws every panel again.
  drop() { if (this.dragged !== null) setShared(spacesFitKey(), { cap: this.dragged }); this.dragged = null; }
  // Until the column has a size, only what it takes for sure.
  // Inbox counts as tall as it ends up, up to what Agents keeps: once Spaces is held here, half of what's left for the two is no more than that.
  spacesMost() { return this.own ? windowTall() : Math.max(OPEN_LEAST, Math.min(this.cap(), this.total - Math.min(this.inbox, AGENTS_ROOM) - AGENTS_ROOM)); }
  // What Inbox and Agents have between them. Spaces counts as tall as it is open, folded or not, so folding it gives
  // its room to Agents, and never moves its own heading from under the pointer.
  below() { return this.own ? windowTall() : this.total ? Math.max(0, this.total - Math.min(this.spaces, this.spacesMost())) : 0; }
}

// One folded at an older, narrower width, or dragged under it, gets the width what's in it is drawn for.
export function fitRail() {
  const { hidden, size } = findNode(layout(), SIDEBAR.id) ?? {};
  if (!hidden && size?.px < railWidth()) resizeSidebar(railWidth());
}
