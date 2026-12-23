// The tooltip every mod draws: a few words that name an icon, say what a click does, or give a cut name in full, in
// our look. `.map(tipOn(t, id, words))` puts one on anything drawn with its id, where Herdr's `.tooltip(words)` would
// go. Herdr's own can't be given our look, so it's left for the rows of a virtual list, which take no handlers.

import { div } from "gpui-kit";
import { Popup } from "gpui-base";
import { settings } from "herdr";
import { textPx, wordLines } from "./lines.js";
import { TEXT, ROW, UI_FONT, lookOf } from "./look.js";
import { GONE_MS, Motion, NEXT, pop } from "./motion.js";

// How long the pointer rests before the first one, and how long the last one outlasts it: past the time a pointer
// takes over the gap between two buttons, so a row of them reads as one.
const OPEN = 600, CLOSE = 160;
// About 55 letters a line, the room each side of the words, and the gap to what they name.
const WIDTH = 360, PAD = 9, GAP = 6;
// What a line has of that, less a little for a letter that draws wider than it's counted.
const LINE = WIDTH - 2 * PAD - 2 - 4;
// About seven lines, past which it would cover what it's about.
const MOST = 360;
const short = (words) => { const letters = typeof words === "string" ? [...words] : []; return letters.length > MOST ? `${letters.slice(0, MOST).join("").trimEnd()}…` : words; };
// It's drawn inside what it names, and Herdr hands that one's text styles down: a name that doesn't wrap, or is cut with
// "…", would do the same to its tooltip, and nothing takes a "…" off again. So the lines are broken here, each short enough
// that neither shows.
const linesOf = (words) => String(short(words)).split("\n").flatMap((line) => wordLines(line, TEXT, LINE, Infinity));
// It opens above, except this close to the window's top, where it would cover the tabs or the bar over a panel.
const HEAD = 100;
// How near the far side it comes: the window's, or that of a part of it whose view says how wide it is, in
// `motion.tipsWithin`. A part this narrow, like the folded sidebar, has its tooltips beside it.
const EDGE = 8, NARROW = 100;

// The tooltips of one view, kept on its Motion. The first waits for the pointer to rest and fades in; along a row of
// buttons the next ones are simply there. A press or a scroll takes it away until the pointer has left and come back,
// since what it names has just been used.
export class Tips {
  // `over` has the box of each control under the pointer, in window px, `want` the one it's resting on, and `on` the one that shows.
  // `cards` are the view's hover cards (hover-card.js), which give way to the words of a control in their row.
  constructor() { this.cards = new Set(); this.told = false; this.over = new Map(); this.quiet = new Set(); this.drawn = new Set(); this.want = null; this.on = null; this.warm = false; this.up = false; this.turn = 0; }

  // Before each draw. Herdr never says the pointer left something that went away under it, so what the last draw left out goes,
  // and with the pointer on anything, what this one leaves out goes right after it, since there may be no other. A draw that was
  // cut off drew only some of it, so that says nothing.
  next(cx, motion) {
    if (motion.finished) this.sweep();
    this.drawn.clear();
    if (this.told || this.over.size) cx?.timer?.after(0, (cx) => { if (motion.whole) { this.sweep(); this.tell(cx); } });
  }
  sweep() {
    for (const id of this.over.keys()) if (!this.drawn.has(id)) this.gone(id);
    if ([this.on, this.want].some((id) => id !== null && !this.drawn.has(id))) this.reset();
  }
  // Whether a hover card is up whose row has the highlight with this name.
  shows(id) { return [...this.cards].some((cards) => cards.up && cards.rows.get(cards.on)?.lights === id); }
  reset() { this.want = this.on = null; this.warm = this.up = false; this.turn++; }

  // For controls that moved under the pointer and are still drawn, named by how their ids start.
  forget(start) {
    for (const id of [...this.over.keys()]) if (id.startsWith(start)) this.gone(id);
    if (this.on?.startsWith(start) || this.want?.startsWith(start)) this.reset();
  }

  hide(cx) {
    for (const id of this.over.keys()) this.quiet.add(id);
    const shown = this.on !== null;
    this.reset();
    if (shown) cx.notify();
  }

  // Every move says where the control is, so one that moved or scrolled away is noticed too.
  move(id, { position, bounds }, cx) {
    const known = this.over.get(id);
    if (known && bounds && known.x === bounds.x && known.y === bounds.y && known.width === bounds.width) return;
    for (const [other, box] of this.over) if (other !== id && box && position && !holds(box, position)) this.gone(other);
    this.over.set(id, bounds ?? { x: 0, y: 0, width: 0, height: 0 });
    this.tell(cx);
    this.settle(cx);
  }
  gone(id) { this.over.delete(id); this.quiet.delete(id); }
  leave(id, cx) { this.gone(id); this.tell(cx); this.settle(cx); }
  tell(cx) {
    const on = this.over.size > 0;
    if (on === this.told) return;
    this.told = on;
    for (const cards of this.cards) cards.turned(cx);
  }

  // A control inside another is the smaller one, and its words are the ones wanted.
  settle(cx) {
    let next = null, least = Infinity;
    for (const [id, box] of this.over) if (!this.quiet.has(id) && box.width * box.height < least) { next = id; least = box.width * box.height; }
    if (next === this.want) return;
    this.want = next;
    const turn = ++this.turn, later = (ms, then) => cx.timer.after(ms, (cx) => { if (turn === this.turn) { then(cx); cx.notify(); } });
    if (next !== null && this.warm) { this.on = next; this.up = true; cx.notify(); }
    else if (next !== null) {
      const show = (cx) => {
        if ([...this.cards].some((cards) => cards.going())) { later(CLOSE, show); return; } // The pointer only crosses it, on its way to a card.
        this.on = next; this.warm = true;
        cx.timer.after(NEXT, (cx) => { if (this.on !== null && this.want !== null) { this.up = true; cx.notify(); } });
      };
      later([...this.cards].map((cards) => cards.clears()).find((ms) => ms !== null) ?? OPEN, show);
    }
    else if (this.warm) { later(CLOSE - GONE_MS, () => { this.up = false; }); later(CLOSE, () => { this.warm = false; this.on = null; }); }
  }

  // The part that follows the pointer, laid over what the control draws, taking no room and none of its clicks.
  layer(t, id, words, below) {
    this.drawn.add(id);
    const on = this.on === id, hide = (_e, cx) => this.hide(cx);
    // A page left by a key and come back to says nothing of a pointer that left it meanwhile, nor does a row that moved away.
    const follows = ({ position }, cx) => { const box = this.over.get(id); if (box && !holds(box, position)) this.leave(id, cx); };
    return div().id(`${id}-tip`).absolute().inset_0().role("tooltip").accessibility_label(words)
      .on_hover((over, cx) => { if (!over) this.leave(id, cx); }).on_mouse_move((e, cx) => this.move(id, e, cx)).on_mouse_down("left", hide).on_mouse_down("right", hide).on_scroll_wheel(hide)
      .when(this.over.has(id), (el) => el.on_window_mouse_move(follows)).when(on, (el) => el.child(this.shown(t, id, linesOf(words), below)));
  }

  shown(t, id, lines, below) {
    const { corner, line } = lookOf(t), zoom = settings()?.zoom ?? 1, box = this.over.get(id), room = t.motion.tipsWithin || edgeOf(zoom);
    const { x = 0, y = Infinity, width = 0 } = box ? { x: box.x / zoom, y: box.y / zoom, width: box.width / zoom } : {};
    const wide = Math.min(WIDTH, Math.max(0, ...lines.map((line) => textPx(line, TEXT))) + 2 * PAD + 2), beside = room < NARROW, under = below ?? y < HEAD;
    // From the control's left edge, or up to its right one where that would leave the part it's in.
    const end = !beside && x + wide > room - EDGE && x + width - wide >= EDGE;
    const anchor = beside ? "left_center" : `${under ? "top" : "bottom"}_${end ? "right" : "left"}`;
    const from = beside ? { left: -4 } : { top: under ? -4 : 4 };
    return Popup.new(`${id}-tip-at`, div().size_full()).absolute().inset_0().anchor(anchor)
      // The gap is padding, since a margin isn't counted in where it opens.
      // It takes the clicks of what it covers, so it goes as soon as the pointer leaves for it.
      .content(div().id(`${id}-tip-over`).on_mouse_move(({ position }, cx) => { if (!box || !position || !holds(box, position)) this.hide(cx); }).when(beside, (e) => e.pl(GAP)).when(!beside && under, (e) => e.pt(GAP)).when(!beside && !under, (e) => e.pb(GAP))
        .child(pop(div(), this.up, from).id(`${id}-tip-words`).min_h(ROW).max_w(WIDTH).px(PAD).py(4).rounded(corner).border_1().border_color(line).bg(t.popover).shadow_md()
          .font_family(UI_FONT).text_size(TEXT).line_height("18px").text_color(t.foreground).font_normal().whitespace_normal().text_decoration_0().children(lines.map((line) => div().child(line)))));
  }
}
// Where the window ends. A test has none.
const edgeOf = (zoom) => { const width = globalThis.window?.viewport_size?.().width; return width ? width / zoom : Infinity; };
const holds = (box, { x, y }) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

// With no `words` the control is drawn the same and nothing opens, so one that comes and goes never moves anything.
// `below` says which side it opens on where the usual one would cover something. `within` is the id of the row it's in, one
// drawn with `lit`: the part that follows the pointer is there only while the pointer is on that row. Herdr lays every one out
// on each frame, and three or four to a row were most of what a long list cost it. Every view makes a Motion; only a
// test's bare theme has none.
export const tipOn = (t, id, words, { below, within } = {}) => (el) => (!words || (within && t.motion instanceof Motion && !t.motion.has(within)) ? el : t.motion instanceof Motion ? el.child((t.motion.tips ??= new Tips()).layer(t, id, words, below)) : el.tooltip(words));
