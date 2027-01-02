// How our mods move: one place for what fades, rises and folds, and for how long, so every panel
// moves the same way. Herdr can animate opacity, width, height, left and top, and nothing else, so
// what fades is a layer over or behind a thing, never a color that changes.

import { div, svg } from "gpui-kit";
import { checking, exec, props, settings, window } from "herdr";
import { giveBack, justGave } from "./carry-on.js";
import { ICON, lookOf, pickedLight, raised } from "./look.js";
import { inDraw } from "./one-read.js";
import { useFonts } from "./interface-font.js";
import { drawOf, follow } from "./lists.js";
import { asksFor, draws, drew, gotTo, partsNow } from "./stalls.js";
import { followCodeFont } from "./code-font.js";
import { drawnBy } from "./counted.js";
import { CUT, failed, kindOf } from "./error-log.js";
import { onPc } from "./where.js";
import { panelIn } from "./panel-in.js";
import { ranOut } from "./engine.js"; // Every panel has this file, so each load of one is counted there.

// A light that comes and goes, like the scroll bar's. A highlight does it at once (`layer`).
/** @type {Transition} */
export const LIT = { duration: 90, easing: "ease-out" },
  /** @type {Transition} */
  UNLIT = { duration: 160, easing: "ease-out" };
// What floats: in, then out. Leaving is quicker, since the reader is done with it.
/** @type {Transition} */
const POP = { duration: 150, easing: "ease-out" };
/** @type {Transition} */
export const GONE = { duration: 100, easing: "ease-out" };
// Something that failed, a little slower and from further off than what only floats, and the light on it as it comes: long enough to look up
// from the foot of a tall window, and then it's over.
/** @type {Transition} */
export const FAILED = { duration: 260, easing: "ease-out" },
  /** @type {Transition} */
  FLARE = { duration: 1200, delay: 900, easing: "ease-out" };
// A pick filling in, quick enough to feel like the press itself.
/** @type {Transition} */
export const PICK = { duration: 120, easing: "ease-out" };
// A section that opens in place. All of its room is there before what's in it fades in, and as it shuts that has faded before
// the room closes. The two never overlap, since the room's edge would cut off what shows, and a box would lack its bottom line.
const FOLD = { duration: 160, easing: "ease-out" },
  FILL = { duration: 100, delay: FOLD.duration, easing: "ease-out" };
const EMPTY = { duration: 80, easing: "ease-out" },
  /** @type {Transition} */
  SHUT = { duration: 120, delay: EMPTY.duration, easing: "ease-out" };
const OPENS_MS = FILL.delay + FILL.duration,
  SHUTS_MS = SHUT.delay + SHUT.duration;
// One that opens as another shuts (`swap`). Both rooms move at once, or what's between them and under them would go down and back up.
const SWAP = { duration: 160, delay: EMPTY.duration, easing: "ease-out" },
  SWAP_FILL = { ...FILL, delay: SWAP.delay + SWAP.duration },
  SWAP_MS = SWAP_FILL.delay + SWAP_FILL.duration;
// A place whose contents change with a press, like the field that comes for Reply (`eases`). Its room goes once, straight from the height it had to
// the one it gets, and what comes fades in as the last of that opens. It's under 200ms, and shorter again as something goes.
/** @type {Transition} */
const EASE = { duration: 160, easing: "ease-out" };
/** @type {Transition} */
const EASE_IN = { duration: 110, delay: 60, easing: "ease-out" };
/** @type {Transition} */
const EASE_OUT = { duration: 60, easing: "ease-out" };
/** @type {Transition} */
const EASE_BACK = { duration: 120, easing: "ease-out" };
/** @type {Transition} */
const EASE_BACK_IN = { duration: 80, delay: 40, easing: "ease-out" };
// A check drawn from left to right, the small reward for something that worked. Slow enough to see.
/** @type {Transition} */
export const DRAW = { duration: 260, easing: "ease-out" };
// An answer as it goes. What wasn't picked fades, then it all closes up in one move, and Herdr plays both from one draw:
// a draw for each step is what made it stutter, since a page takes longer to draw than a step lasts.
const LET_GO = { duration: 140, easing: "ease-out" },
  COME = { duration: 160, delay: 100, easing: "ease-out" },
  CLOSE_UP = { duration: 260, delay: 80, easing: "ease-in-out" };
// Something that comes by itself, like a question or a new agent. It answers no press, so it starts slowly: a fold's own curve is fastest at its
// start, and the first picture of it, which comes late, had it nearly open already.
const OPEN_UP = { duration: 260, easing: "ease-in-out" },
  OPEN_UP_FILL = { ...FILL, delay: OPEN_UP.duration },
  OPEN_UP_MS = OPEN_UP_FILL.delay + OPEN_UP_FILL.duration;
// How long that is, with room for a draw that comes late.
export const GOES_MS = CLOSE_UP.delay + CLOSE_UP.duration + 220;
// The digits of a number that changes where it stands (rolling.js).
/** @type {Transition} */
export const ROLL = { duration: 260, easing: "ease-out" };
// What only follows along behind something else, like the bar of today's docs.
/** @type {Transition} */
export const DRIFT = { duration: 400, easing: "ease-out" };
// How long something finished shows its check before it folds away: long enough to read what was sent.
export const SEEN = 1500;
// The same in the Inbox, where several are answered in a row. It waits for the pointer to be off the list too.
export const SEEN_IN_A_ROW = 800;
export const GONE_MS = GONE.duration;
// A page someone came to by a link, a row or Back, from the side it's on (`arriving`). What moves is small, and it starts
// part way in, since a page that blinks out on every step tires.
const ENTER = { duration: 180, easing: "ease-out" },
  PART_IN = 0.4;
const STEP_IN = 8;
// How long that is with the draw before it, for what can wait until the page holds still.
export const ARRIVES = 260;
// A picture once its file is in, a little slower since it's large.
const SHOWN = { duration: 220, easing: "ease-out" };
// Something large at the side of a page, which leaves as something else needs its room.
const ASIDE = { duration: 200, easing: "ease-out" },
  AWAY = { duration: 140, easing: "ease-out" };
// What Herdr knows how to move and shouldn't now: it moves only what had a policy the draw before, so a change that isn't
// to be seen takes 1ms.
export const HELD = { duration: 1 };
// What was picked going over to the next pick, like the chip of a switch: a real spring, which keeps its speed when it's turned around
// on the way. It's there in about 200ms and goes past by a hundredth or two of the way, so a short trip only settles. Motion's own
// switch has the same one, which it calls 0.2 seconds with a bounce of 0.2.
const SLIDE = { response: 240, damping: 0.8, epsilon: 0.1 };
// The same for a whole row, which goes much further and would run into what's over it: it comes to rest without going past.
export const GLIDE = { response: 260, damping: 1, epsilon: 0.1 };
const JUMPS = { response: 1, damping: 1 };
// Until it has settled, with room for a draw that comes late.
const SETTLES_MS = 400;
// What such a chip comes to lie over goes in the time that takes.
export const COVERED = { duration: 100, delay: 90, easing: "ease-out" };
// For how long a press still moves what's drawn for it, since a busy page can draw late.
const PRESS_MS = 1000;
// How long after a view starts, or is back on screen, what it shows is still catching up: the sidebar shares within a second, and a
// session's work is found over the next one or two.
const CATCH_UP_MS = 3000;
// How long a walk's policy stays past its end, since Herdr can start one late on a busy computer.
const LATE_MS = 200;
// How far a card or a menu travels as it comes, and a card as the pointer lifts it.
const RISE = 6;
export const LIFT = 2;
// Herdr animates a change and not a start, so what arrives is drawn a step away first. Two frames.
export const NEXT = 32;
// When a regular fold has finished opening, including its first draw and time to measure.
export const FOLD_MS = OPENS_MS + 3 * NEXT;
// Looks at a list once a turn of the wheel has moved it, since the handler runs before it moves.
export const afterScroll = (cx, check) => cx.timer.after(NEXT, check);
// How long past its end a fold is before its timer counts as lost.
const LOST_MS = 1000;
// The most of a section that folds: what's past it is off the screen, where a long list would only
// make the end of its slide too fast to follow.
export const windowTall = () => (globalThis.window?.viewport_size?.().height ?? 900) / (settings()?.zoom ?? 1);
// How soon a draw that was cut off is tried again, twice as long after each miss, and at most how long.
const AGAIN = 80,
  SELDOM = 10_000;

// Which panel this copy is for, and which part of the sidebar it draws, for the log of what goes wrong (error-log.js).
const PANEL = panelIn(new Error().stack);
const panel = () => [PANEL, props()?.part].filter(Boolean).join(" ");

// Whether this computer asks for less motion. Fades stay, since they say what changed; nothing
// slides, lifts or folds. Asked once, since a mod is told nothing when the setting changes.
let still = false,
  asked = false;
export const isStill = () => still;
export const setStill = (on) => {
  still = on;
};
async function askOnce() {
  if (asked) return;
  asked = true;
  try {
    if (window()?.platform === "windows") {
      // "Animation effects" in Windows' settings is one bit of this mask.
      const { stdout } = await onPc("reg", ["query", "HKCU\\Control Panel\\Desktop", "/v", "UserPreferencesMask"], {
        timeout: 5000,
      });
      const mask = /REG_BINARY\s+([0-9A-F]{10,})/i.exec(stdout ?? "")?.[1];
      still = Boolean(mask) && !(parseInt(mask.slice(8, 10), 16) & 2);
    } else if (window()?.platform === "macos") {
      const { stdout } = await exec("defaults", ["read", "com.apple.universalaccess", "reduceMotion"], {
        timeout: 5000,
      });
      still = String(stdout ?? "").trim() === "1";
    }
  } catch {
    /* It moves, as it does wherever nobody said not to. */
  }
}

// Fades `el` in with a small slide, or out: `from` is where it comes from, like { top: 6 } for a card
// that rises out of the row under it.
/** @param {{ top?: number, left?: number, right?: number, bottom?: number }} from */
export function pop(el, shown, from = { top: RISE }, come = POP) {
  const policy = shown ? come : GONE;
  let moved = el
    .relative()
    .opacity(shown ? 1 : 0)
    .transition("opacity", policy);
  if (!still)
    for (const [side, px] of Object.entries(from)) moved = moved[side](shown ? 0 : px).transition(side, policy);
  return moved;
}

// Something that fades in where it stands, once it's `here`. Give each an id of its own, or it would start from where the last one was.
export const fadedIn = (el, id, here) =>
  el
    .id(id)
    .opacity(here ? 1 : 0)
    .transition("opacity", ENTER);
// What slides to where it's drawn now, on these sides, after a press, and is there at once for anything else.
export const slid = (el, slides, ...sides) => sprung(el, slides ? SLIDE : null, ...sides);
export const sprung = (el, spring, ...sides) =>
  sides.reduce((el, side) => el.spring(side, spring && !still ? spring : JUMPS), el);
// A picture that has just loaded.
export const loadedIn = (el, id, here) =>
  el
    .id(id)
    .opacity(here ? 1 : 0)
    .transition("opacity", SHOWN);

// A check that draws itself in when `on` turns true, over `under` that fades out, in the same square.
// `under` is an icon's path, anything else to draw there, or null, and it goes first. What moves needs an id of its own, or
// Herdr tells one from another by its place, and a row that goes away hands its motion to the next.
export const checkOver = (t, id, under, on, check = "mods/tc-docs/check.svg", size = ICON) =>
  div()
    .relative()
    .size(size)
    .flex_none()
    .when(Boolean(under), (e) =>
      e.child(
        div()
          .id(`${id}-under`)
          .absolute()
          .inset_0()
          .flex()
          .items_center()
          .justify_center()
          .opacity(on ? 0 : 1)
          .transition("opacity", on ? GONE : POP)
          .child(typeof under === "string" ? svg(under).size(size) : under),
      ),
    )
    .child(
      div()
        .id(`${id}-check`)
        .absolute()
        .top(0)
        .left(0)
        .h(size)
        .overflow_hidden()
        .w(on ? size : 0)
        .when(!still, (e) => e.transition("width", on ? { ...DRAW, delay: under ? GONE_MS : 0 } : { duration: 1 }))
        .when(on, (e) => e.child(svg(check).size(size).flex_none().text_color(t.finished))),
    );

// Icons that become another through drawings in between, first to last, since Herdr can fade an icon but not turn one.
// Each step moves the lines about half a pixel at the 14px we draw them, too little to see as a jump.
const DOCS = "mods/tc-docs",
  between = (name, n, mod = "tc-docs") => Array.from({ length: n }, (_, i) => `mods/${mod}/${name}-${i + 1}.svg`);
export const TURN = [`${DOCS}/chevron-right.svg`, ...between("chevron-turn", 11), `${DOCS}/chevron-down.svg`];
export const FLIP = [
  "mods/tc-changes/chevrons-up-down.svg",
  ...between("chevrons-flip", 5),
  "mods/tc-changes/chevrons-down-up.svg",
];
export const TIP = [
  "mods/tc-files/folder.svg",
  ...between("folder-tip", 4, "tc-files"),
  "mods/tc-files/folder-open.svg",
];
// How far along Herdr's "ease-out" is after a share of its time, as measured on 0.1.21, and the share it takes to get that far.
const eased = (time) => 1 - (1 - time) ** 3,
  timeTo = (way) => 1 - Math.cbrt(1 - way);

// One of those icons. While it moves, every drawing is there between two switches: one shows it as the turn gets to it,
// and one hides it as the turn goes past. So one shows at a time, and a turn back runs the same switches from where it was.
// With nothing in between, the first fades into the last instead.
function turning(t, id, on, icons, size, place) {
  const turn = t.motion instanceof Motion ? t.motion.iconTurn(id, on, place) : null,
    last = icons.length - 1;
  const draw = (icon) => (typeof icon === "string" ? svg(icon).size(size).flex_none() : icon);
  if (!turn)
    return div()
      .size(size)
      .flex_none()
      .flex()
      .items_center()
      .child(draw(icons[on ? last : 0]));
  const { from, to, ms, waits } = turn,
    at = waits === null ? to : from;
  // Whether the turn is past a point, and when it gets there. A fade of 1ms is a switch.
  const past = (point) => {
    const way = (point - from) / (to - from);
    return { is: at > point, policy: { duration: 1, delay: way > 0 && way < 1 ? Math.round(ms * timeTo(way)) : 0 } };
  };
  const layer = (name, shown, policy) =>
    div().id(name).absolute().inset_0().flex().items_center().opacity(Number(shown)).transition("opacity", policy);
  return div()
    .relative()
    .size(size)
    .flex_none()
    .children(
      icons.map((icon, i) => {
        if (last === 1) return layer(`${id}-${i}`, i ? at : 1 - at, to ? FOLD : SHUT).child(draw(icon));
        const start = past((i - 0.5) / last),
          end = past((i + 0.5) / last);
        return layer(`${id}-${i}`, i === 0 || start.is, start.policy).child(
          layer(`${id}-${i}-until`, i === last || !end.is, end.policy).child(draw(icon)),
        );
      }),
    );
}

// The arrow of anything that opens in place: right while it's closed and down while it's open, turning in step with a
// `fold` of the same press. `place` tells apart two spots that draw it one after the other, so it goes on from where it was.
export const foldArrow = (t, id, open, { size = ICON, place = null } = {}) =>
  turning(t, id, Boolean(open), TURN, size, place);
// The double arrow of lines hidden in the middle of something: apart while they're hidden, together while they show.
export const gapArrow = (t, id, open, size = ICON) => turning(t, id, Boolean(open), FLIP, size, null);
// A folder, its flap tipping open.
export const folderIcon = (t, id, open, { size = ICON, place = null } = {}) =>
  turning(t, id, Boolean(open), TIP, size, place);
// Any other icon that a press changes, fading into the one it becomes over the same time. Each is a path, or anything else to draw.
export const swap = (t, id, on, first, second, size = ICON) => turning(t, id, Boolean(on), [first, second], size, null);

// A main button that went can still hear the pointer once more, so it's told.
const letGo = (key) => {
  key.gone = true;
  key.view?.release();
  key.view = null;
};

// Draws a row that's a view of its own (row-views.js) again, and says whether it could. A page that closes takes its rows with it, and Herdr
// tells nobody: it only refuses the next one that's asked for, and thrown on, that ends the timer that asked.
export function drawRow(cx, own) {
  if (own.gone) return false;
  try {
    cx.notify(own.entity);
    return true;
  } catch {
    return false;
  }
}

// Keys travel up from the focused control, even when a preview opened elsewhere
// on the page. Look it up at key time: the control may predate that preview.
export const panelKeys = (t, handle) => (el) =>
  el.on_key_down((e, cx) => {
    if (!t.motion?.tips?.escape(e, cx)) return handle(e, cx);
  });

// What one view has moving: what the pointer is on, what is folding, what just arrived. A view makes
// one in init() and draws with `const t = this.motion.on(theme(), cx)`, which carries it to every
// shared piece, so a button needs no state of its own.
export class Motion {
  constructor() {
    this.coveredByPicture = null;
    this.over = new Set();
    this.asked = new Set(); // What a draw asked `has` about, which is drawn again for the pointer.
    this.moved = new Set(); // What the pointer has moved on since it came there.
    this.carded = new Map(); // By a row's highlight: whether its last draw had it lit for its card.
    this.drawn = new Set();
    this.scrolls = null; // Only a view with wide blocks needs handles of its own.
    this.folds = new Map();
    this.shows = null; // Says what the view has open, for the record of a draw that was cut off (error-log.js).
    this.sizes = new Map();
    this.rooms = new Map(); // How much of a fold can be in sight, where that's less than the window.
    this.coming = new Set();
    this.together = undefined; // Those of them that come in with one draw (`came`), from the first on.
    this.lightsSoon = false; // Whether a light waits for the page to stop.
    this.shown = new Set();
    this.settled = new Set();
    this.cx = null;
    this.lists = new Map();
    this.asides = new Map();
    this.shapes = new Map(); // By what moves as a page takes another shape (`reshaped`).
    this.icons = new Map();
    this.iconsDrawn = new Set();
    this.draws = 0;
    this.redraws = 0;
    this.turns = false;
    this.turn = 0;
    this.began = 0;
    this.whole = true;
    this.told = true; // Whether the log has the last draw that failed.
    this.last = null; // What the draw under way got to.
    this.parts = null; // The same by its named parts, for the log (stalls.js).
    this.finished = true;
    this.looking = false;
    this.missed = 0;
    this.places = new Map();
    this.placed = new Set();
    this.back = this.seenAt = Date.now();
    this.keys = new Map();
    this.keysDrawn = new Set();
    this.box = { way: 0, nth: 0 };
    this.pressedAt = new Map();
    this.used = new Set(); // What the last draw used of Herdr's lists, and whether only news of those asked for the next (lists.js).
    this.byLists = false;
    this.panel = null; // Whose it is, for the log.
    this.took = undefined; // How long the last draw took, when news of a session last had it draw, and whether the last draw was for that (lists.js).
    this.newsAt = null;
    this.forNews = false;
    this.own = undefined; // What the list keeps of the row this is of (row-views.js). A whole view has none.
    /** @type {import("./tip.js").Tips | null} */
    this.tips = null; // Made by the first tooltip (tip.js), which keeps inside `tipsWithin`, a width a view can set.
    this.tipsWithin = undefined;
    /** @type {number | undefined} */
    this.tipsAfter = undefined; // How long one waits first, where a view wants another wait than everyone's.
    this.scrolling = null; // Says whether a long page moves, from the view that has one.
    this.copied = null; // What Copy was pressed on last, while it says so, and that press (select.js).
    this.copying = null;
  }
  // A press on a control by its name, which is what lets it move: a key or a command changes it at once.
  presses(name) {
    this.pressedAt.set(name, Date.now());
  }
  isPressed(name) {
    const since = Date.now() - (this.pressedAt.get(name) ?? 0);
    return since >= 0 && since < PRESS_MS;
  }

  // Every view draws inside this. Herdr stops a draw at about 50ms and shows "This view could not be
  // re-rendered" until one makes it, and a busy computer can do that to any of them. Nothing in the draw
  // can catch it, so a look a moment later sees whether it finished and draws again. One that keeps
  // missing is tried less and less often, since its bar would stay otherwise.
  drawing(cx, draw) {
    this.wasCut();
    this.began = Date.now();
    this.finished = this.whole;
    this.whole = this.told = false;
    this.last = null;
    if (cx?.theme) followCodeFont(cx); // Some tests draw with none.
    // A check tears the view down after one draw, and reports a timer still waiting.
    if (!this.looking && cx?.timer?.after && !checking()) {
      this.looking = true;
      cx.timer.after(Math.min(AGAIN * 2 ** this.missed, SELDOM), (cx) => {
        this.looking = false;
        this.wasCut();
        this.missed = this.whole ? 0 : this.missed + 1;
        if (this.missed) this.asks("a draw that was cut off", cx);
      });
    }
    this.used = drawOf(this);
    draws((this.panel ??= this.own?.list?.motion?.panel ?? panel()), this.own?.id);
    this.parts = partsNow();
    let el;
    try {
      const drawn = () =>
        drawnBy(
          () =>
            inDraw(() => {
              useFonts();
              return draw();
            }, this.used),
          this.coveredByPicture,
        );
      try {
        el = drawn();
      } catch (e) {
        // A row still holds what was given back, so it shows nothing until its list has drawn again (row-views.js).
        if (!giveBack() && !(this.own && justGave())) throw e;
        console.log(`${panel()} starts afresh, since what the last copy knew didn't fit: ${e?.message ?? e}`);
        if (this.own) this.own.broke = true;
        el = this.own ? div() : drawn();
      }
    } catch (e) {
      if (e == null || /out of memory/i.test(e?.message ?? e)) ranOut();
      this.told = true;
      if (!checking()) failed({ panel: panel(), drawing: this.last, says: e?.message ?? e, stack: e?.stack });
      throw e;
    }
    this.whole = true;
    drew(this.panel, this.spent, this.own?.id);
    follow(this, cx);
    if (this.turns) this.turnSoon();
    return el;
  }
  // Nothing runs in a draw Herdr cuts off, so what comes next says it, by the last thing in it that has a name. A part with a view of its own
  // has its own line, since HQ is told of each line once a day: Home's requests were cut off all evening behind another part's (2026-12-24).
  wasCut() {
    if (this.whole || this.told || checking()) return;
    this.told = true;
    let shows = null;
    try {
      shows = this.shows?.() ?? null;
    } catch {} // The draw stopped anywhere, so what it says of itself can be half there.
    const layer = /^hills-[a-z]+$/.exec(this.own?.id)?.[0]; // One of ours, where another id can have a file's name in it.
    shows = [layer, shows, gotTo(this.parts)].filter(Boolean).join("; ") || null;
    failed({ panel: [panel(), kindOf(this.own?.id)].filter(Boolean).join(" "), drawing: this.last, says: CUT, shows });
  }
  // How long this draw has taken so far.
  get spent() {
    return Date.now() - this.began;
  }

  /**
   * @param {Theme} t
   * @returns {Theme & { motion: Motion }}
   */
  on(t, cx) {
    // Herdr never says the pointer left something that went away under it, so what the last draw
    // left out isn't pointed at any more.
    // One that was cut off drew only some of it, so that says nothing.
    if (this.finished) {
      for (const id of this.over) if (!this.drawn.has(id)) this.over.delete(id);
      if (this.scrolls?.size)
        for (const [id, scroll] of this.scrolls)
          if (!this.drawn.has(id)) {
            this.scrolls.delete(id);
            if (scroll) cx?.timer.after(0, () => scroll.release());
          }
      for (const id of this.carded.keys()) if (!this.drawn.has(id)) this.carded.delete(id);
      for (const id of this.settled) if (!this.shown.has(id)) this.settled.delete(id);
      for (const id of this.icons.keys()) if (!this.iconsDrawn.has(id)) this.icons.delete(id);
      for (const id of this.places.keys()) if (!this.placed.has(id)) this.places.delete(id);
      for (const [id, key] of this.keys)
        if (!this.keysDrawn.has(id)) {
          this.keys.delete(id);
          if (cx) cx.timer.after(0, () => letGo(key));
        }
      this.draws++;
    }
    this.drawn.clear();
    this.iconsDrawn.clear();
    this.placed.clear();
    this.keysDrawn.clear();
    this.shown.clear();
    this.tips?.next(cx, this); // Made by the first tooltip (tip.js).
    this.cx = cx; // For this draw only.
    if (!asked && cx) cx.spawn(askOnce);
    return Object.assign(Object.create(t), { motion: this });
  }

  // Back on screen only just now, or not known to be yet: what changed while it was away didn't happen in front of you.
  catchingUp(now = Date.now()) {
    return now - this.seenAt > CATCH_UP_MS || now - this.back < CATCH_UP_MS;
  }
  // Called over and over while the view is on screen, so a gap says it was away.
  seen(now = Date.now()) {
    if (now - this.seenAt > CATCH_UP_MS) this.back = now;
    this.seenAt = now;
  }
  // How something that stands at `place`, like the step work is at, gets there: by `policy` when it was just seen somewhere else, and at
  // once otherwise. So nothing walks as it's first drawn, drawn again or reordered, nor to a place it got to while nobody could see it.
  walks(id, place, policy) {
    const was = this.places.get(id),
      now = Date.now();
    this.placed.add(id);
    if (was?.place !== place) this.places.set(id, { place, since: was && now - this.back >= CATCH_UP_MS ? now : 0 });
    return now - this.places.get(id).since < (policy.delay ?? 0) + policy.duration + LATE_MS ? policy : HELD;
  }
  // One more draw once a walk of `ms` is over, for what waits for its end.
  drawAfter(ms) {
    if (this.drawsAgain || !this.cx) return;
    this.drawsAgain = true;
    this.cx.timer.after(ms + LATE_MS + NEXT, (cx) => {
      this.drawsAgain = false;
      this.asks("what goes on moving", cx);
    });
  }

  // What a main button keeps between draws (metal.js): where the pointer is on it, whether it's down, and its view. An id is
  // one button's in its view: Herdr refuses a draw that has one view in two places.
  key(id) {
    this.keysDrawn.add(id);
    if (!this.keys.has(id)) this.keys.set(id, { x: 0, w: 0, lit: false, down: false, view: null });
    return this.keys.get(id);
  }
  letGo() {
    if (this.scrolls) {
      for (const scroll of this.scrolls.values()) scroll?.release();
      this.scrolls.clear();
    }
    for (const key of this.keys.values()) letGo(key);
    this.keys.clear();
  }

  // Whether the pointer is on something, for what comes or changes with it. Asking has the view drawn again as the pointer comes and goes.
  has(id) {
    this.asked.add(id);
    return this.over.has(id);
  }
  // For a click that opens a menu, which takes the pointer without Herdr saying it left what's under it.
  away() {
    this.over.clear();
  }
  hovering(id) {
    this.drawn.add(id);
    this.last = id;
    return (over, cx) => {
      if (over) this.over.add(id);
      else this.over.delete(id);
      const stays = !over && !this.moved.has(id); // The pointer never moved on it.
      this.moved.delete(id);
      if (stays || this.asked.has(id) || this.isStale(id)) this.lights(cx);
    };
  }
  // Whether a row's light is drawn for a card that has gone since, or without one that has come. A card draws its row as it comes and goes, so
  // mostly it isn't, and each row of Home's agents that the pointer only crossed was drawn twice (2026-12-25).
  isStale(id) {
    if (!this.tips?.lights(id)) return false;
    return this.carded.get(id) !== this.tips.shows(id);
  }
  // What slides under a pointer that holds still lights up once the page has stopped, since a draw for each row passing
  // there is what makes a long page drag. A view with a long page says when that is in `scrolling`.
  lights(cx) {
    if (!this.scrolling?.()) {
      this.asks(this.own ? "what the pointer is on in a row" : "what the pointer is on", cx);
      return;
    }
    if (this.lightsSoon) return;
    this.lightsSoon = true;
    cx.timer.after(NEXT, (cx) => {
      this.lightsSoon = false;
      this.lights(cx);
    });
  }

  // The layer behind a row. Its own hitbox follows the pointer, so the row keeps its handlers.
  // `on` is whether the pointer is on it, from what knows better than Herdr says. Without it Herdr lights the layer by itself, which runs none
  // of the view's own drawing: a pointer over Changes had the whole of it drawn 14 times a second for this alone (2026-12-25). What came to
  // be under a still pointer it lights too, but it puts out only what the pointer has moved on, so any other is drawn again as it's left.
  layer(id, { radius, color, press, on = null }) {
    // A row stays lit while its card is up, or a pointer on its way there leaves no sign of whose card it is.
    // So does one with something else that's there for the pointer, since Herdr's own light goes out at any key.
    const shows = Boolean(this.tips?.shows(id)),
      held = on ?? ((this.asked.has(id) && this.over.has(id)) || this.over.has(`${id}-lift`) || shows);
    if (on === null) this.carded.set(id, shows);
    else this.carded.delete(id); // Its view lights it, and only a draw does that.
    return div()
      .id(`${id}-lit`)
      .absolute()
      .inset_0()
      .map((el) => (typeof radius === "function" ? radius(el) : el.rounded(radius)))
      .bg(held ? color : NO_FILL) // At once: Herdr lays out the whole panel at every step of a fade, so a pointer moving down a list kept it busy.
      .when(on === null, (e) => e.hover((s) => s.bg(color)))
      .on_hover(this.hovering(id))
      .on_mouse_move(() => this.moved.add(id))
      .when(Boolean(press), (e) => e.active((s) => s.bg(press)));
  }

  // Whether something drawn for the first time has been there for a moment, so it can come in from
  // a step away. For a part that appears on a page already up, since everything on a new one is new.
  here(id) {
    this.shown.add(id);
    if (this.settled.has(id) || !this.cx) return true;
    if (!this.coming.has(id)) {
      this.coming.add(id);
      this.cx.timer.after(NEXT, (cx) => {
        this.coming.delete(id);
        this.settled.add(id);
        this.asks("something new coming in", cx);
      });
    }
    return false;
  }

  // Something that comes and goes by fading, like a list that makes room for a wide table: null once it's
  // gone, or what to put on it. `at` is the page it's on, since on a new page it's there or not from the start.
  // `how(el, up)` moves it some other way than a fade, like a menu's.
  aside(id, on, at, how = (el, up) => el.opacity(up ? 1 : 0).transition("opacity", on ? ASIDE : AWAY)) {
    const was = this.asides.get(id),
      now = Date.now();
    if (!was || was.at !== at) {
      this.asides.set(id, { at, on, up: on, until: 0 });
      return on ? (el) => how(el, true) : null;
    }
    if (was.on !== on) {
      was.on = on;
      was.since = now;
      was.until = on ? 0 : now + AWAY.duration + NEXT;
      this.cx?.timer.after(on ? (was.up ? 0 : NEXT) : AWAY.duration + NEXT, (cx) => {
        if (was.on === on) {
          was.up = on;
          this.asks("what comes with the pointer", cx);
        }
      });
    }
    if (!on && now >= was.until) {
      was.up = false;
      return null;
    }
    return (el) => how(el, on && was.up);
  }

  // How what makes room for it moves, while one of those comes or goes, and null once it's still. Herdr moves only what had
  // a policy before, so give it one of 1ms the rest of the time. It moves so too when `now`, whatever else moves with them, changes.
  asideMoves(id, now) {
    const was = this.asides.get(id);
    if (was && was.now !== now) {
      if (was.now !== undefined) was.since = Date.now();
      was.now = now;
    }
    return was?.since !== undefined && Date.now() - was.since < SETTLES_MS ? ASIDE : null;
  }

  // What gets another place as the page takes another `shape`: how many px it still is from there, and how that goes, or null at rest.
  // It's drawn once where it was, since Herdr moves only what had a policy the draw before, and then goes over. `at` is as for
  // `aside`, and back after a draw without it, it's in its place too. `wait` ms are for what has to fade from there first.
  // A shape that turns back while it still goes takes it from where it had got to: that draw has no `moves`, so it's there at once.
  reshaped(id, place, shape, at, wait = 0) {
    const was = this.shapes.get(id),
      now = Date.now(),
      goesOn = was?.at === at && was.drawn >= this.draws - 1;
    if (goesOn && was.shape === shape) {
      Object.assign(was, { place, drawn: this.draws });
      if (!was.by) was.went ||= now; // Herdr starts it with this draw, which can be a while after it was asked for.
      return now < was.until ? { by: was.by, moves: was.moves } : null;
    }
    const mid = goesOn && now < was.until,
      along = mid && was.went ? Math.min(1, Math.max(0, now - was.went - was.wait) / ASIDE.duration) : mid ? 0 : 1,
      by = goesOn && !still ? Math.round(was.place + was.from * (1 - eased(along)) - place) : 0,
      its = { at, shape, place, drawn: this.draws, from: by, by, moves: null, wait, went: 0, until: 0 };
    this.shapes.set(id, its);
    if (!by) return null;
    const moves = { ...ASIDE, delay: wait },
      // Out of a draw only the timer's own `cx` works.
      next = (then, cx = this.cx) =>
        cx?.timer.after(NEXT, (cx) => {
          if (this.shapes.get(id) !== its) return;
          then(cx);
          this.asks("a page in another shape", cx);
        }),
      go = () => (its.by = 0);
    its.until = now + (mid ? NEXT : 0) + wait + SETTLES_MS;
    if (mid)
      next((cx) => {
        its.moves = moves;
        next(go, cx);
      });
    else {
      its.moves = moves;
      next(go);
    }
    return { by, moves: its.moves };
  }

  // Another draw for icons that are ready to turn, asked for once this one is finished: one that's cut off has its own
  // next try, less and less often. The rows of a virtual list are drawn after that, so theirs ask by themselves.
  turnSoon() {
    this.turns = !this.whole;
    if (this.whole) this.cx?.timer.after(NEXT, (cx) => this.asks("icons ready to turn", cx));
  }
  // For the minute's line in the log, with whose view it is.
  asks(why, cx) {
    asksFor(`${why}: ${this.panel}`, cx);
  }

  // Where an icon that turns is, or null while it holds still, which is one drawing and not all of them. It takes as long
  // as a fold does: from its first move, and turned around halfway only the share of it that's left to go back.
  iconTurn(id, on, place) {
    const to = on ? 1 : 0,
      now = Date.now(),
      was = this.icons.get(id),
      rest = { on, place, from: to, to, at: 0, ms: 0, waits: null };
    this.iconsDrawn.add(id);
    const keep = (turn) => {
      this.icons.set(id, turn);
      return turn === rest ? null : turn;
    };
    if (!was || still) return keep(rest);
    if (was.on !== on || was.place !== place) {
      const along = was.ms ? Math.min(1, (now - was.at) / was.ms) : 1,
        from = was.waits === null ? was.from + (was.to - was.from) * eased(along) : was.from;
      if (from === to) return keep(rest);
      // Its drawings have to be there a draw before they can change. A section that began with this press draws again by itself.
      const there = was.ms > 0 && was.waits === null && was.place === place;
      if (!there && !(this.redraws > now)) this.turnSoon();
      return keep({
        on,
        place,
        from,
        to,
        at: now,
        ms: (on ? FOLD : SHUT).duration * Math.abs(to - from),
        waits: there ? null : this.draws,
      });
    }
    if (was.waits !== null && was.waits !== this.draws) Object.assign(was, { waits: null, at: now });
    // Still waiting, so the draw that got them ready was cut off, and this one does it again.
    else if (was.waits !== null) this.turnSoon();
    return keep(was.waits === null && now >= was.at + was.ms + NEXT ? rest : was);
  }

  // Something that arrives: `arrive` as it opens, then `arrived` is false for its first frames.
  arrive(id, cx) {
    this.coming.add(id);
    this.asks("something that arrives", cx);
    cx.timer.after(NEXT, (cx) => {
      this.coming.delete(id);
      this.asks("something that arrives", cx);
    });
  }
  arrived(id) {
    return !this.coming.has(id);
  }
  // The same for several that arrive one by one and are to share their draws: `comes` for each, and `came` once for all of them so far. One
  // that's drawn between the two is as it's drawn on its way in.
  comes(id) {
    this.coming.add(id);
    (this.together ??= new Set()).add(id);
  }
  // It holds on to them until they're there, so whoever calls it can see that a timer was lost (`waits`) and call it again.
  came(cx) {
    const all = [...(this.together ?? [])];
    this.asks("some that arrive together", cx);
    if (!all.length) return;
    cx.timer.after(NEXT, (cx) => {
      for (const id of all) {
        this.together.delete(id);
        this.coming.delete(id);
      }
      this.asks("some that arrive together", cx);
    });
  }
  get waits() {
    return Boolean(this.together?.size);
  }

  // The next draw's page comes in: from the right with `way` 1, for one further on, from the left with -1, for one gone back to, and
  // with 0 it only fades.
  arrives(way) {
    this.box = { way, nth: this.box.way === way ? 1 - this.box.nth : 0 };
  }
  // The boxes a page is drawn in. Herdr moves only what was drawn before, so a page drawn a step away first took two whole draws
  // before anything moved, and a press felt slow. Here empty boxes stand a step away on each side, and the one that gets the page
  // brings it in with the draw the press makes. There are two for each way, since the page that leaves was in one of them.
  arriving(page) {
    return [-1, 0, 1].flatMap((way) =>
      [0, 1].map((nth) => {
        const here = this.box.way === way && this.box.nth === nth,
          policy = here ? ENTER : HELD;
        return div()
          .id(`arrives-${way}-${nth}`)
          .map((el) => (here ? el.relative().flex().flex_col().flex_1().min_h(0).w_full() : el.absolute().size(0)))
          .opacity(here ? 1 : way ? PART_IN : 0)
          .transition("opacity", policy)
          .when(!still, (el) => el.left(here ? 0 : way * STEP_IN).transition("left", policy))
          .when(here, (el) => el.child(page));
      }),
    );
  }

  // Gets what `part` draws ready to go, since Herdr moves only what had its size and its motion a draw before. The next
  // `fold` of it plays, and `stays` puts it back.
  ready(id) {
    if (!this.folds.has(id))
      this.folds.set(id, {
        turn: ++this.turn,
        open: false,
        ready: true,
        up: true,
        gone: false,
        moves: CLOSE_UP,
        fades: LET_GO,
        until: 0,
      });
  }
  stays(id) {
    if (this.folds.get(id)?.ready) this.folds.delete(id);
  }

  // How tall a fold gets on its way. Past what's in sight there's nothing to see, and what's under it would be gone in the first picture or two.
  tallest(id) {
    return Math.min(this.rooms.get(id) ?? Infinity, windowTall());
  }
  // Call it as a section opens or closes, then draw its rows with `folded`. `known` is how tall they are, for rows that
  // `spread` draws, which nothing has measured.
  fold(id, open, cx, known = null, swaps = false, itself = false) {
    const turn = ++this.turn,
      held = this.folds.get(id),
      tall = Math.min(known ?? this.sizes.get(id) ?? 0, this.tallest(id));
    const later = (ms, then) =>
      cx.timer.after(ms, (cx) => {
        if (this.folds.get(id)?.turn === turn) {
          then();
          this.asks("a fold", cx);
        }
      });
    if (held?.ready && !open && cx) {
      const ms = still ? LET_GO.duration + 2 * NEXT : GOES_MS;
      this.folds.set(id, { ...held, turn, ready: false, up: still, gone: true, until: Date.now() + ms });
      later(ms, () => this.folds.delete(id));
      return;
    }
    if (still || !cx) {
      this.folds.delete(id);
      return;
    }
    if (!held) this.redraws = Date.now() + NEXT;
    if (open) {
      const ms = itself ? OPEN_UP_MS + 3 * NEXT : swaps ? SWAP_MS + 3 * NEXT : FOLD_MS;
      // Turned around on its way shut, it's drawn already, so nothing measures it again.
      this.folds.set(id, {
        turn,
        open,
        tall: held ? tall : 0,
        up: Boolean(held),
        swaps,
        itself,
        until: Date.now() + ms,
      });
      if (!held)
        later(NEXT, () => {
          const now = this.folds.get(id);
          this.folds.set(id, {
            ...now,
            up: true,
            tall: swaps ? Math.min(this.sizes.get(id) ?? 0, this.tallest(id)) : now.tall,
          });
        });
      later(ms, () => this.folds.delete(id));
      return;
    }
    // A second press while the slow opening is still making room has nothing to fade out.
    // Waiting for SHUT's delay would let the list keep growing after that press.
    if (itself && held?.itself && this.lasts(id) > OPEN_UP_FILL.duration + 3 * NEXT) {
      const ms = OPEN_UP.duration + 2 * NEXT;
      this.folds.set(id, { turn, open, tall: 0, up: false, gone: true, moves: OPEN_UP, until: Date.now() + ms });
      later(ms, () => this.folds.delete(id));
      return;
    }
    // From its own height, which it has to be given before it can change.
    const ms = (swaps ? SWAP_MS : SHUTS_MS) + 2 * NEXT,
      until = Date.now() + ms;
    this.folds.set(id, { turn, open, tall, up: true, swaps, until });
    later(held ? 0 : NEXT, () => this.folds.set(id, { turn, open, tall: 0, up: false, swaps, until }));
    later(ms, () => this.folds.delete(id));
  }
  // One that comes by itself, which nobody pressed.
  opensItself(id, cx) {
    this.fold(id, true, cx, null, false, true);
  }
  // `shut` folds away as `open` comes in, for several of which one is open. Draw both with `folded`.
  swap(shut, open, cx) {
    this.fold(shut, false, cx, null, true);
    this.fold(open, true, cx, null, true);
  }

  // A list whose items fold away as they leave it, like a card marked done: what to draw, each as { item, going, open, done },
  // in the order `items` come in. Draw each with `folded` under `${name}-${key}` while it's `open`. `items` have a `key`. Call
  // `forget` where the list isn't drawn, or it would fold what left meanwhile.
  // One that `done` says was dealt with is kept for a moment to show its check. Any other goes at once, so it never looks
  // answered when it wasn't. `held` is how many ms longer nothing may move, like while a pointer is on its way to a row,
  // or Infinity for until a later draw asks again; it's given the item. With `comes` one that's new opens up, or only those it says yes to. `all` holds one that wasn't dealt with too, as it was. One that
  // has been held past its moment is `waited`. A list that draws only what's near says which are still in it, out of sight (`stays`).
  leaving(
    name,
    items,
    cx,
    {
      done = /** @returns {boolean} */ (_item) => true,
      held = /** @returns {number} */ (_item) => 0,
      seen = SEEN,
      all = false,
      comes = /** @type {boolean | ((item: any) => boolean)} */ (false),
      goesOn = /** @returns {boolean} */ (_was, _item) => false,
      stays = /** @returns {boolean} */ (_item) => false,
    } = {},
  ) {
    const had = this.lists.get(name),
      { going } = had ?? { going: new Map() },
      here = new Set(items.map((item) => item.key)),
      now = Date.now();
    let was = (had?.was ?? []).filter((item) => here.has(item.key) || !stays(item));
    const known = new Set(was.map((item) => item.key)),
      news = had ? items.filter(({ key }) => !known.has(key)) : [];
    // One that `goesOn` as another, under a new key, takes its place at once.
    const wentOn = new Map();
    for (const old of news.length ? was : [])
      if (!here.has(old.key) && !going.has(old.key) && !done(old)) {
        const now = news.find((item) => goesOn(old, item));
        if (now) wentOn.set(old, now);
      }
    was = was.filter((item) => !wentOn.has(item));
    // One that's new opens up, so what's under it makes room. What came while nobody saw the list is just there.
    if (comes && cx && !this.catchingUp(now))
      for (const item of news)
        if (![...wentOn.values()].includes(item) && (comes === true || comes(item)))
          this.opensItself(`${name}-${item.key}`, cx);
    const look = (one, ms) => {
      one.until = now + ms;
      cx?.timer.after(ms, (cx) => this.asks("rows that go", cx));
    };
    for (const item of was)
      if (!here.has(item.key) && !going.has(item.key)) {
        const one = { item, done: Boolean(done(item)), open: true, until: now };
        if (one.done) look(one, seen);
        going.set(item.key, one);
      }
    for (const [key, one] of going) {
      const id = `${name}-${key}`;
      if (here.has(key)) {
        if (!one.open) this.fold(id, true, cx);
        going.delete(key);
      } // Back before it had gone.
      else if (!one.open) {
        if (!this.folds.has(id)) going.delete(key);
      } else if (now >= one.until) {
        const more = one.done || all ? held(one.item) : 0;
        if (more === Infinity) {
          one.waited = true;
          continue;
        }
        if (more > 0) look(one, more);
        else {
          one.open = false;
          this.fold(id, false, cx);
        }
      }
    }
    // With motion off nothing folds, and nothing would draw again to let it go, or to fill its place (`leavers`).
    for (const [key, one] of going)
      if (!one.open && !this.folds.has(`${name}-${key}`)) {
        going.delete(key);
        cx?.timer.after(0, (cx) => this.asks("rows that went", cx));
      }
    const drawn = items.map((item) => ({ item, going: false, open: true, done: false }));
    // Each after what was drawn right above it, so one that finishes leaving never moves another that hasn't.
    was.forEach((item, i) => {
      const one = going.get(item.key);
      if (!one) return;
      const above =
        was
          .slice(0, i)
          .reverse()
          .map((w) => drawn.findIndex((d) => d.item.key === w.key))
          .find((at) => at >= 0) ?? -1;
      drawn.splice(above + 1, 0, { item, going: true, open: one.open, done: one.done, waited: Boolean(one.waited) });
    });
    this.lists.set(name, { was: drawn.map((d) => d.item), going });
    return drawn;
  }
  // How many of what such a list drew last aren't among `items` any more and still have their room, for one that shows only so many.
  leavers(name, items) {
    const { was, going } = this.lists.get(name) ?? { was: [], going: new Map() },
      here = new Set(items.map((item) => item.key));
    return was.filter(
      ({ key }) => !here.has(key) && (going.get(key)?.open !== false || this.folds.has(`${name}-${key}`)),
    ).length;
  }
  // The room above such a list, which closes as the last of it does.
  room(name, px) {
    const { was, going } = this.lists.get(name) ?? { was: [], going: new Map() },
      open = was.some(({ key }) => going.get(key)?.open !== false);
    return (
      div()
        .id(`${name}-room`)
        .flex_none()
        .h(open ? px : 0)
        // A policy while it's open too: Herdr moves only what had one before it changed.
        .when(!still, (e) => e.transition("height", open ? { duration: 1 } : SHUT))
    );
  }
  forget(name) {
    for (const key of this.lists.get(name)?.going.keys() ?? []) this.folds.delete(`${name}-${key}`);
    this.lists.delete(name);
  }

  // For a place whose contents change with a press, drawn by `eased`: call it in the draw that has what's new in it. `comes` names what fades in
  // there and `goes` what fades out, for `trades`. With `opens` false it closes, a little quicker. Called again on its way it turns around from where it is.
  // As one closes for another that opens both go at the pace of that (`along`), or what's under them would go up and down.
  // With `folds` it goes at the pace of a fold of the same press, for words over one that take fewer lines once it's open.
  eases(id, cx, { opens = true, comes = null, goes = null, along = false, folds = false } = {}) {
    const turn = ++this.turn,
      held = this.folds.get(id);
    if (still || !cx) {
      this.folds.delete(id);
      return;
    }
    const then = (ms, change) =>
        cx.timer.after(ms, (cx) => {
          const now = this.folds.get(id);
          if (now?.turn !== turn) return;
          change(now);
          this.asks("a place that changes", cx);
        }),
      lasts = folds
        ? opens
          ? FOLD.duration
          : SHUTS_MS
        : opens
          ? EASE_IN.delay + EASE_IN.duration
          : EASE_BACK.duration,
      ms = lasts + 3 * NEXT,
      from = held?.from ?? this.sizes.get(id) ?? 0;
    this.folds.set(id, {
      turn,
      eases: true,
      open: opens,
      from,
      comes,
      goes,
      policy: folds ? (opens ? FOLD : SHUT) : opens || along ? EASE : EASE_BACK,
      up: Boolean(held),
      until: Date.now() + ms,
    });
    // Drawn once as tall as it was, since Herdr moves only what had its size a draw before.
    if (!held) then(NEXT, (now) => (now.up = true));
    then(ms, () => this.folds.delete(id));
  }
  // That place, `el` with all that's in it. What's there only until it has faded is no part of its height, so it's laid over. `hang` is as for `folded`.
  eased(id, el, hang = null) {
    const fold = this.folds.get(id);
    return div()
      .id(`${id}-eases`)
      .w_full()
      .flex_none()
      .when(Boolean(hang), (e) => hangs(e, hang))
      .when(Boolean(fold), (e) =>
        e
          .overflow_hidden()
          .h(fold.up ? (this.sizes.get(id) ?? fold.from) : fold.from)
          .transition("height", fold.policy),
      )
      .child(div().id(`${id}-eased`).relative().w_full().flex_none().map(this.measures(id, true)).child(el));
  }
  // What to put on something in that place, by its `name`, or null when it isn't drawn: it's there now (`isHere`), or on its way out.
  trades(id, name, isHere) {
    const fold = this.folds.get(id),
      comes = isHere && fold?.comes === name;
    if (!comes && !(fold && !isHere && fold.goes === name)) return isHere ? (el) => el : null;
    return (el) =>
      el
        .id(`${id}-${name}`)
        .opacity(comes === fold.up ? 1 : 0)
        .transition("opacity", !comes ? EASE_OUT : fold.open ? EASE_IN : EASE_BACK_IN)
        .when(!comes, (e) =>
          e
            .absolute()
            .top(0)
            .left(0)
            .right(0)
            // It's on its way out, so a press there does nothing.
            .child(
              div()
                .absolute()
                .inset_0()
                .on_mouse_down("left", (_e, cx) => cx.stop_propagation()),
            ),
        );
  }

  // Whether anything in it folds. Each fold is ended by a timer, which Herdr drops when it cuts off what runs, as a busy computer has it do to any of
  // them. One that should have ended a while ago is over all the same, or the rings on Home stood still until the page was loaded again (12/27).
  get isFolding() {
    const now = Date.now();
    for (const [id, { ready, until }] of this.folds) if (!ready && now > until + LOST_MS) this.folds.delete(id);
    return [...this.folds.values()].some((fold) => !fold.ready);
  }
  // How long until a fold of `id` is over, or 0.
  lasts(id) {
    return Math.max(0, (this.folds.get(id)?.until ?? 0) - Date.now());
  }
  // Keeps how tall `el` is under `id`. With `alone` only its own fold asks for a draw as that changes, for what stands around another that folds.
  measures(id, alone = false) {
    return (el) =>
      el.on_size_change((size, cx) => {
        const tall = size.height / (settings()?.zoom ?? 1),
          was = this.sizes.get(id);
        this.sizes.set(id, tall);
        // One that's closing up has nowhere else to go, and a draw in the middle of it would cost it frames.
        const folds = alone ? [this.folds.get(id)].filter(Boolean) : [...this.folds.values()];
        if (was !== tall && folds.some((fold) => !fold.gone)) this.asks("a height that changed as something folds", cx);
      });
  }
  // One of several that open and shut as one, like the cards of a question: `fold(name)` moves them all, on one clock, so
  // nothing is squeezed on the way. Null once it's shut, or what to put on each: `box` on one that keeps a whole edge as
  // it grows, `inside` on all that's in it, padding too, `fades` on what isn't there
  // when shut, `comes` on what is only then, and a `gap` that grows along. `low` is how tall it is when shut, for the
  // one that stays in view, and `opens` is for something that's only there when shut, that tall.
  part(name, id, open, low = 0) {
    const fold = this.folds.get(name);
    if (!open && !fold) return null;
    const policy = fold?.moves ?? (fold?.open ? (fold.itself ? OPEN_UP : FOLD) : SHUT),
      fading = fold?.fades ?? (fold?.open ? (fold.itself ? OPEN_UP_FILL : FILL) : EMPTY),
      up = fold?.up ?? true,
      gone = fold?.gone ?? !up;
    return {
      box: (el) =>
        fold
          ? el
              .overflow_hidden()
              .h(up ? (this.sizes.get(id) ?? low) : low)
              .transition("height", policy)
          : el,
      inside: this.measures(id),
      fades: (el) => (fold ? el.opacity(gone ? 0 : 1).transition("opacity", fading) : el),
      comes: (el) => (fold ? el.opacity(gone ? 1 : 0).transition("opacity", COME) : el),
      opens: (el, tall) =>
        fold
          ? el
              .overflow_hidden()
              .h(up ? 0 : tall)
              .transition("height", policy)
          : el,
      gap: (px, nth = 0) =>
        div()
          .id(`${id}-gap-${nth}`)
          .flex_none()
          .h(up ? px : 0)
          .when(Boolean(fold), (e) => e.transition("height", policy)),
    };
  }

  // What a heading says only while its rows are folded away (folded-says.js): null once they're out, or what to put on it. It fades as they
  // come and is back once they've gone, in the draws the fold asks for anyway.
  closing(id, open) {
    const fold = this.folds.get(id);
    if (open && !fold) return null;
    return (el) => (fold ? el.opacity(fold.up ? 0 : 1).transition("opacity", fold.open ? EMPTY : FILL) : el);
  }

  // The same for the rows of a list that scrolls to one of them. Herdr scrolls only to a list's own children, so they're in
  // it by themselves, and in a box that folds only while they move.
  spread(id, open, rows) {
    return this.folds.has(id) ? this.folded(id, open, rows) : open ? rows() : [];
  }

  // The rows of a list of `leaving` with lines in it that open and close those under them: `rows` in order, each { under, open, draw } with the
  // fold it's in, or null for one that's there either way. Those under one line go as one, as a section's do. Until they've closed the list
  // still has to have them (`folds.has`), and then they're gone at once, which `stays` says to `leaving`.
  underLines(rows) {
    const had = new Set(),
      out = [];
    for (let from = 0, to = 0; from < rows.length; from = to) {
      const { under, open } = rows[from];
      while (to < rows.length && rows[to].under === under) to++;
      const all = rows.slice(from, to),
        draws = () => all.flatMap(({ draw }) => draw());
      // One that's apart from the rest of them, by a row that has to stay, has no fold of its own.
      out.push(...(!under || had.has(under) ? (!under || open ? draws() : []) : this.spread(under, open, draws)));
      had.add(under);
    }
    return out;
  }

  // The rows of a section, in a list to spread among its siblings: none while it's closed. `rows` is
  // called only when they show. The space above the first one folds with them, so draw this in a parent
  // with no gap of its own, or the last of a close would jump by it. `hang` is { left, right, width } for rows with
  // something past their edges, which the fold would cut: how far on each side, and how wide they are without it.
  folded(id, open, rows, gap = 0, hang = null) {
    const fold = this.folds.get(id);
    if (!open && !fold) return [];
    // One that goes with an answer moves as its `part`s do.
    const zoom = settings()?.zoom ?? 1,
      goes = Boolean(fold?.moves),
      policy = fold?.moves ?? (fold?.swaps ? SWAP : fold?.itself ? OPEN_UP : fold?.open ? FOLD : SHUT),
      tall = goes ? (fold.up ? (this.sizes.get(id) ?? windowTall()) : 0) : fold?.tall,
      seen = goes ? !fold.gone : tall > 0;
    return [
      div()
        .id(`${id}-fold`)
        .w_full()
        .flex_none()
        .when(Boolean(hang), (e) => hangs(e, hang))
        .when(Boolean(fold), (e) => e.overflow_hidden().h(tall).transition("height", policy))
        .child(
          div()
            .id(`${id}-folded`)
            .w_full()
            .flex()
            .flex_col()
            .flex_none()
            .pt(gap)
            .gap(gap)
            .when(Boolean(fold), (e) =>
              e
                .opacity(seen ? 1 : 0)
                .transition(
                  "opacity",
                  fold.fades ?? (!fold.open ? EMPTY : fold.swaps ? SWAP_FILL : fold.itself ? OPEN_UP_FILL : FILL),
                ),
            )
            .on_size_change((size, cx) => {
              const whole = size.height / zoom,
                tall = Math.min(whole, this.tallest(id)),
                now = this.folds.get(id);
              this.sizes.set(id, whole);
              // One that swaps starts with the other one, from the same draw.
              if (now?.open && now.tall !== tall && (now.up || !now.swaps)) {
                this.folds.set(id, { ...now, tall });
                this.asks("how tall a fold gets", cx);
              }
            })
            .children(rows()),
        ),
    ];
  }
}

const hangs = (el, { left, right, width }) =>
  el
    .ml(-left)
    .pl(left)
    .pr(right)
    .w(left + width + right);

// The highlight of something picked, which has its own fill already. Our themes' fills are see-through,
// so a highlight over one adds to it: without this a picked row would darken under the pointer.
export const NO_FILL = "#00000000";
// The highlight of something that rests on the hover color, up to the selected one.
export const more = (t) => ({ color: `${t.foreground}08`, press: `${t.foreground}0d` });
// The highlight of a row that's selected, over the fill it has: `onOver` and `press` of the look, as a row of a list has them (row.js).
export const picked = (t) => ({ color: pickedLight(t), press: `${t.foreground}1c` });

// Something to press that lights up under the pointer: `el` with its id, its highlight and its pressed
// look. Call it first, since the highlight has to sit behind what comes after. `layer` names the highlight where two things with
// one id take turns on a page, so the second doesn't come up already lit.
// `radius` can be what gives the light its corners, for a thing that's round at only some of them.
/** @typedef {{ radius?: number | ((el: any) => any), color?: string, press?: string, on?: boolean | null }} Highlight */
export const lit = (
  t,
  id,
  el,
  /** @type {Highlight & { layer?: string }} */ { radius = lookOf(t).corner, layer = id, ...rest } = {},
) =>
  el
    .id(id)
    .rounded(radius)
    .map(lights(t, layer, { radius, ...rest }));
// The same highlight for something already drawn with its id and corners: `.map(lights(t, id))` before
// its children, where a hover style would go. Not on a row of a virtual list, which takes no handlers
// and keeps its hover style.
// Every view makes a Motion; only a test's bare theme has none.
export const lights =
  (
    t,
    id,
    {
      radius = lookOf(t).corner,
      color = t.hover,
      press = color === NO_FILL ? NO_FILL : (t.pressed ?? t.selected),
      on = null,
    } = {},
  ) =>
  (el) =>
    t.motion instanceof Motion ? el.relative().child(t.motion.layer(id, { radius, color, press, on })) : el;

// Words pressed by themselves, like the lines a change has: `lights`, reaching `x` and `y` past them on every side, so they stand where they
// did and nothing around them moves. `inside` is for one in a row with a press of its own: its light adds to the row's, so it's plain which
// of the two a press is for. A link in a sentence is underlined instead (session-line.js), and outward.test.mjs fails for any other.
export const lightsWords =
  (t, id, { x = 6, y = 1, inside = false } = {}) =>
  (el) =>
    el
      .mx(-x)
      .px(x)
      .my(-y)
      .py(y)
      .rounded(cornerOf(t, x))
      .cursor_pointer()
      .map(lights(t, id, { radius: cornerOf(t, x), ...(inside ? more(t) : {}) }));
// A whole line reaches as far as a row does, so it has a row's corners.
const cornerOf = (t, x) => (x < 8 ? 6 : lookOf(t).corner);

// For a right click that opens a menu, which takes the pointer without Herdr saying it left: puts out the row, or it stays lit
// with its buttons there until the pointer is back on it.
export const putOut = (t, cx) => {
  if (!(t.motion instanceof Motion)) return;
  t.motion.away();
  cx.notify();
};
// A quiet link that only goes to a page, unseen until the pointer is on `by`, the name of the highlight or the part around it
// (`hovering`). It keeps its room, so nothing moves as it comes. One that does something with its row is `trade` (row-end.js), or stays in sight.
// With `gives`, what goes as the link comes, where the two have only one spot.
export const shy = (t, by, el, { gives = false } = {}) => {
  if (!(t.motion instanceof Motion)) return el;
  return el.opacity(t.motion.has(by) !== gives ? 1 : 0); // At once, as its row's highlight is.
};

// A card that rises a little toward the pointer. The part that follows the pointer stays put, or the
// card would leave a pointer at its bottom edge and shake there. Its shadow fades in as it rises, so it reads as nearer. The strip the card rises off takes the
// card's click too, and its highlight stays lit there when `lit` drew it under the same name.
export function lifted(t, id, card, onClick) {
  if (!(t.motion instanceof Motion)) return card;
  const over = t.motion.has(`${id}-lift`);
  return div()
    .id(`${id}-lift`)
    .relative()
    .on_hover(t.motion.hovering(`${id}-lift`))
    .child(
      div()
        .id(`${id}-edge`)
        .absolute()
        .left(0)
        .right(0)
        .bottom(0)
        .h(LIFT)
        .cursor_pointer()
        .on_click((_e, cx) => onClick(cx)),
    )
    .child(
      (still
        ? div()
        : div()
            .top(over ? -LIFT : 0)
            .transition("top", over ? POP : UNLIT)
      )
        .id(`${id}-rise`)
        .relative()
        .child(
          div()
            .id(`${id}-shadow`)
            .absolute()
            .inset_0()
            .rounded(lookOf(t).box)
            .map(raised.card)
            .opacity(over ? 1 : 0)
            .transition("opacity", over ? POP : UNLIT),
        )
        .child(card),
    );
}
