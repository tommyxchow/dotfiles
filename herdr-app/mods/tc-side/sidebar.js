import { layout } from "herdr";
import { setShared, shared } from "./shared/one-read.js";
import { CUSTOM } from "./shared/custom.js";
import { BETWEEN, CELL, GROUP, LETTERS_LEAST, blocksTall, panelId, stacked } from "./shared/folded.js";
import { HeldList, Resting } from "./shared/held-list.js";
import { apart } from "./shared/gaps.js";
import { NEXT, windowTall } from "./shared/motion.js";
import { SIDEBAR, SIDEBAR_ROOM, findNode, fitBlocks, foldedTall, sidebarWidth } from "./shared/sidebar.js";
import { wake } from "./shared/tell.js";

// Its width, and folding it, which the tab bar does too.
export * from "./shared/sidebar.js";

// The Inbox and the agents hold still together while the pointer is on either, since the Inbox growing pushes the agents
// down. Each says what it drew (`drew`) and draws by what's held (`of`), which is what it last drew, so a row that has left
// isn't drawn again. A press that's meant to move a row lets go first (`free`). `told` draws them all.
// A question you sent also waits for the pointer to be off them (`Resting`): `here` is the column with all the lists, or the folded
// sidebar's card.
export class Still extends Resting {
  constructor() {
    super();
    this.lists = new Map(["inbox", "agents"].map((name) => [name, new HeldList()]));
    this.drawn = new Map();
    this.over = new Set();
  }
  of(name) {
    return this.lists.get(name).asks;
  }
  get isHeld() {
    return [...this.lists.values()].some((list) => list.asks);
  }
  // Null for one with no rows in sight.
  drew(name, what) {
    this.drawn.set(name, what);
    const list = this.lists.get(name);
    if (list.asks) list.asks = what;
  }
  moves(name) {
    this.over.add(name);
    for (const [one, list] of this.lists) list.hold(list.asks ?? this.drawn.get(one) ?? null);
  }
  // On its way from one to the other it's on neither for a moment.
  leaves(name, cx) {
    this.over.delete(name);
    cx.timer.after(NEXT, (cx) => {
      if (!this.over.size && this.isHeld) this.free(cx);
    });
  }
  // What was drawn goes too, or a move before the next draw would hold it again. So does what the pointer is on, since a card
  // that closes under it never says it left.
  free(cx) {
    const { isHeld } = this;
    for (const list of this.lists.values()) list.drop();
    this.drawn.clear();
    this.over.clear();
    if (isHeld && cx) this.told(cx);
  }
  tick(cx) {
    if ([...this.lists.values()].filter((list) => list.tick()).length) {
      this.free();
      this.told(cx);
    } else this.left(cx);
  }
}

// How the sidebar's three lists share its height, in one column so that what is under a fold moves with it (main.js).
// Spaces takes the height its rows need, up to where a drag of the line under it left off; past that it scrolls. Inbox takes
// up to half of what Spaces leaves (inbox.js), and Agents the rest.
// Agents keeps room for its heading, one group's and an agent under it, however short the window is, and Spaces, open, for
// most of a row, or a drag up to its heading would look folded.
const AGENTS_ROOM = 148,
  OPEN_LEAST = 63;
// A saved ceiling of 90 isn't a drag: the part couldn't go under 90px before 2026-12-19, and stopping there was read as
// one. It counts as no ceiling, so more spaces grow the part again.
const OLD_LEAST = 90;
/** @returns {`["spaces.fit",${string}`} */
const spacesFitKey = (name = shared("layout")) => `["spaces.fit",${JSON.stringify(name ?? null)}]`;
// `alone` is for a list in a block of its own, as an older layout has them: that block says how tall it is, and this only
// that it's no taller than the window.
export class Split {
  constructor(alone = false) {
    this.alone = alone;
    this.asks = (_agent) => undefined; // What a session's last words ask you (work.js), for the Inbox, set by the part that reads them.
    this.cloud = () => []; // Sessions waiting on you, even when their section is folded.
    this.total = 0;
    this.spaces = 0;
    this.inbox = 0;
    this.counts = stacked(5) + BETWEEN; // How tall the folded counts are, until they've been drawn.
    this.countsWant = this.counts; // And how tall they'd be with room for all of it.
    this.dragged = null;
    this.other = null;
    this.narrow = false;
    this.shut = false; // Whether Spaces is folded to its heading.
    this.light = 0; // How far down from the Inbox's top its light reaches, 0 while it's out.
    this.still = new Still();
    this.strip = new Set(); // The lists that open beside the folded sidebar, whichever view each is in (`nextTo` in hover-card.js).
  }
  get own() {
    return this.alone && !this.total;
  }
  cap() {
    if (this.dragged !== null) return this.dragged;
    const cap = shared(spacesFitKey())?.cap;
    return typeof cap !== "number" || cap === OLD_LEAST ? Infinity : cap;
  }
  drag(px) {
    this.dragged = Math.round(Math.max(px, OPEN_LEAST));
  }
  // Saved once it's let go, since saving draws every panel again.
  drop() {
    if (this.dragged !== null) setShared(spacesFitKey(), { cap: this.dragged });
    this.dragged = null;
  }
  // As tall as its rows again, up to its room, as before any drag.
  reset() {
    this.dragged = null;
    if (Number.isFinite(this.cap())) setShared(spacesFitKey(), { cap: null });
  }
  // Folded or open again, the blocks around the column are another height from that very draw on, and it says so only after.
  // The two lists are as tall as they last were that way.
  folds(narrow) {
    const now = blocksTall(narrow, foldedTall(), apart());
    if (this.total)
      for (const [id, px] of Object.entries(blocksTall(!narrow, foldedTall(), apart()))) this.total += px - now[id];
    const { spaces, inbox } = this,
      then = this.other;
    this.other = { spaces, inbox };
    if (then) Object.assign(this, then);
  }
  // Until the column has a size, only what it takes for sure.
  // Inbox counts as tall as it ends up, up to what Agents keeps: once Spaces is held here, half of what's left for the two is no more than that.
  // Folded, the letters scroll and what's under them can't, so that has all its room, and they the rest, with one in sight at
  // least. A drag is of the open list, and nothing folded could take it back.
  spacesMost() {
    if (!this.own && this.narrow) return Math.max(LETTERS_LEAST, this.total - this.inbox - this.counts);
    return this.own
      ? windowTall()
      : Math.max(OPEN_LEAST, Math.min(this.cap(), this.total - Math.min(this.inbox, AGENTS_ROOM) - AGENTS_ROOM));
  }
  // What's left for the folded counts, given how tall they'd be, what's under them and how tall they are standing closer, which they
  // do where it keeps every space's letter in sight. Null until it's known.
  countsRoom(tall, under, close = tall) {
    const free = this.total - this.inbox - under - this.spaces;
    this.countsWant = tall + under;
    this.counts = (free >= close ? Math.min(tall, free) : tall) + under;
    return this.own || !this.total ? null : this.total - this.inbox - Math.min(this.spaces, this.spacesMost()) - under;
  }
  // What's left under the folded Inbox's number for who waits on you. The counts have theirs first, and a group's gap stays between the two.
  facesRoom() {
    const total = this.total || grownRoom() - blocksTall(true, foldedTall())["sidebar-footer"];
    return total - CELL - GROUP - this.countsWant - Math.min(this.spaces, LETTERS_LEAST);
  }
  // How far down a list's own top the Inbox's light is behind it (scroll-bar.js), for one `under` px below the Inbox's end, or below
  // its top with `from` 0.
  lit(under, from = this.inbox) {
    return this.light - from - under;
  }
  // What Inbox and Agents have between them. Spaces counts as tall as it is open, folded or not, so folding it gives
  // its room to Agents, and never moves its own heading from under the pointer.
  below() {
    return this.own
      ? windowTall()
      : this.total
        ? Math.max(0, this.total - Math.min(this.spaces, this.spacesMost()))
        : 0;
  }
}

// How tall a card beside the folded sidebar can be: from the Inbox's cell down to the window's end, less a margin. A taller one
// would be moved up, and the Inbox's would come away from its cell.
const ROW_TOP = 45,
  CLEAR = 16;
// `over` is what stands between the pages and that cell, the spaces' letters.
export const grownRoom = (over = 0) =>
  windowTall() -
  over -
  (findNode(layout(), "sidebar-top")?.size?.px ?? ROW_TOP) -
  blocksTall(true, foldedTall()).pages -
  CLEAR;

// Any other list there isn't joined to its cell, so it moves up as far as the tabs where it needs the room.
export const listRoom = () => windowTall() - ROW_TOP - CLEAR;

// Keep the foot and a copy's own panels at the right height as the window changes.
const FITTED = ["sidebar-footer", ...CUSTOM.panels.map(panelId)];
let clipped = null;
export function fitRail() {
  const sidebar = findNode(layout(), SIDEBAR.id);
  const width = sidebarWidth(sidebar);
  fitBlocks(width, FITTED);
  // Herdr keeps the column at its chosen width, so its blocks get no size event as the window crosses it.
  const room = width < sidebar?.size?.px ? width : null;
  if (room !== clipped) {
    clipped = room;
    wake(SIDEBAR_ROOM);
  }
}
