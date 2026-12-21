// What changed in a doc since it was last read, as stops to step through, and the small bar that does
// it. The bar only says where the changes are, so it shows while one is off the screen, and floats over
// the page, where it moves nothing in it.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { iconButton } from "./shared/buttons.js";
import { figuresPx } from "./shared/figures.js";
import { textPx } from "./shared/lines.js";
import { FLOAT_PAD, ROW, TEXT, dress, lookOf } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";
import { whenIn } from "./docs.js";
import { count, thousands } from "./shared/format.js";

const headed = (block) => block?.kind === "h2" || block?.kind === "h3";

// Each run of changed pieces, as { at, end, lead, name }: its first and last block, the block to land on,
// which is the heading right above when there is one, and the section it's in. A new heading starts
// another stop, so each one is in the section it names. So does the end of the TL;DR (`tldr`, from tldr.js),
// which is in a card of its own. `pieces` is from marks() in store.js.
export function stopsIn(blocks, pieces, tldr = null) {
  const stops = [];
  let section = null, run = null;
  blocks.forEach((block, at) => {
    if (at === tldr?.at) [section, run] = ["TL;DR", null];
    if (at === tldr?.to) section = run = null;
    if (headed(block)) { section = block.text; if (run && !headed(blocks[at - 1])) run = null; }
    if (!pieces[at]) { run = null; return; }
    if (run) { run.end = at; run.name = section; return; }
    run = { at, end: at, lead: headed(blocks[at - 1]) && !headed(block) ? at - 1 : at, name: section };
    stops.push(run);
  });
  return stops;
}

// Where each stop is on the page, given where its pieces start (`tops` has the doc's header first, so a
// block is one further on), and `card`, which says where a block of the TL;DR is, as { top, tall }. One drawn
// with no height, like a choice in a folded question, can't be gone to.
export const placed = (stops, tops, card = () => null) => stops.map((stop) => {
  const first = card(stop.at), last = card(stop.end);
  return first ? { ...stop, top: first.top, from: first.top, bottom: last.top + last.tall } : { ...stop, top: tops[stop.at + 1], from: tops[stop.lead + 1], bottom: tops[stop.end + 2] };
}).filter((stop) => stop.bottom > stop.top);

// How much of a stop has to show for it to count as seen. A line of text is 26 tall.
const SEEN = 26;
const shows = ({ top, bottom }, y, tall) => Math.min(bottom, y + tall) - Math.max(top, y) >= Math.min(SEEN, bottom - top);

// What the bar has to say with the page at `y`: null while every change is on the screen. `at` is the stop
// it was stepped to, or -1. Then `next` and `back` are the stops the arrows go to, or -1. With none stepped
// to, the ones on the screen have been seen, so they go to the first that runs on below it and the last above.
export function barAt(stops, at, y, tall) {
  if (at >= 0) return { at, next: at + 1 < stops.length ? at + 1 : -1, back: at - 1 };
  const away = stops.map((stop) => !shows(stop, y, tall));
  return away.some(Boolean) ? { at, next: stops.findIndex((stop, i) => stop.top >= y && (away[i] || stop.bottom > y + tall)), back: stops.findLastIndex((stop, i) => away[i] && stop.top < y) } : null;
}

// How far down the view a stop lands: a quarter of the way, so there's something above it to read it by, or
// higher for one so tall that its end would be under the bar.
export const landing = ({ from, bottom }, tall) => Math.round(Math.max(Math.min(24, tall / 4), Math.min(tall / 4, tall - (bottom - from) - COVERED - 24)));

// "10:49pm", or "yesterday 10:49pm" in the middle of a line.
const since = (at) => (at ? whenIn(at) : "you read it");
export const counted = (n) => count(n, "change");

// The longest a section's name gets, the least of one worth showing, and all of the bar but its words.
const NAME = 220, LEAST_NAME = 60, GAP = 8, PAD = 10, AROUND = 3 * ROW + 2 * 2 + 2 * PAD + 2 * FLOAT_PAD + 2;
const UP = 12;
export const COVERED = UP + ROW + 2 * FLOAT_PAD + 2; // How far it's off the page's bottom, and what of the page is under it.
const keyOf = (now) => now && [now.at, now.next, now.back, now.stops.length].join("|");

// One for each page. `pieces` below is what marks() in store.js says changed, the same list until the doc is
// saved or counts as read again, or an empty one with the highlights off.
export class ChangesBar {
  constructor() { this.kept = new WeakMap(); this.shut = new WeakSet(); this.at = -1; this.on = null; this.now = null; }

  // Every stop, or once the page is measured (`tops`) the ones that can be gone to.
  stops(doc, pieces, tops = null, card = undefined) {
    let stops = this.kept.get(pieces);
    if (!stops) this.kept.set(pieces, stops = stopsIn(doc.blocks, pieces, doc.tldr));
    return tops ? placed(stops, tops, card) : stops;
  }

  // What it says now, or null for no bar. `view` is { tops, card, y, tall }, or null before the page is measured, and
  // `going` whether the page is on its way somewhere. A stop scrolled away from isn't where they are
  // any more, and one still is while the heading it landed on shows, since a short pane may have room for no more.
  look(doc, pieces, view, going) {
    if (this.on !== pieces) { this.on = pieces; this.at = -1; }
    if (!view || !pieces.length || this.shut.has(pieces)) return null;
    const stops = this.stops(doc, pieces, view.tops, view.card), tall = view.tall - COVERED;
    if (this.at >= stops.length || (this.at >= 0 && !going && !shows({ ...stops[this.at], top: stops[this.at].from }, view.y, tall))) this.at = -1;
    const now = barAt(stops, this.at, view.y, tall);
    return now && { ...now, stops };
  }
  // Whether it should be drawn again, since `look` says something else than the last draw did.
  moved(now) { return keyOf(now) !== keyOf(this.now); }
  // Goes to stop `to`, with the page's own `go(stop)`, which says so by forgetting the one before it.
  step(stops, to, go) { if (stops[to]) { go(stops[to]); this.at = to; } }
  // Whether it comes up once some of what changed is out of sight.
  waits(pieces) { return pieces.length > 0 && !this.shut.has(pieces); }
  // Back after its x.
  open(pieces) { this.shut.delete(pieces); }

  // `left` and `column` are the text it's centered under, `read` when the doc was read, `put` how it comes and
  // goes, and `now` what it says, which stays as it fades out.
  render(theme, now, { left, column, read, put, go }) {
    const t = dress(theme), { box, line } = lookOf(t), { stops, at, next, back } = now, stop = stops[at], n = stops.length;
    // As wide as the widest thing it can say, so the arrows hold still under the pointer.
    const all = `${counted(n)} since ${since(read)}`, place = figuresPx(`${thousands(n)} of ${thousands(n)}`, TEXT), most = Math.max(...stops.map((one) => (one.name ? GAP + Math.min(NAME, textPx(one.name, TEXT)) : 0)));
    const wide = Math.min(column - AROUND, Math.max(textPx(all, TEXT), place + most)), room = wide - place - GAP;
    const button = (id, icon, on, tip, press) => iconButton(id, `mods/tc-docs/${icon}.svg`, on, t, (cx) => { press(cx); cx.notify(); }, tip, box - FLOAT_PAD - 1);
    const step = (to) => (cx) => this.step(stops, to, (one) => go(one, cx));
    const words = stop ? h_flex().gap(GAP).child(div().w(place).flex_none().child(`${thousands(at + 1)} of ${thousands(n)}`))
      .when(Boolean(stop.name) && room >= LEAST_NAME, (e) => e.child(div().id("changes-name").max_w(room).truncate().text_color(t.muted).child(stop.name).map(tipOn(t, "changes-name", textPx(stop.name, TEXT) > room ? stop.name : null))))
      : div().child(textPx(all, TEXT) > wide ? counted(n) : all);
    return div().id("changes-at").absolute().bottom(UP).left(left).w(column).flex().justify_center()
      // A press on it isn't one on the page under it, and a dimmed arrow takes its click all the same.
      .child(put(h_flex().id("changes-bar")).p(FLOAT_PAD).pl(FLOAT_PAD + PAD).gap(PAD).items_center().rounded(box).border_1().border_color(line).bg(t.popover).shadow_lg()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => cx.stop_propagation())
        .child(div().id("changes-words").w(wide).text_size(TEXT).font_medium().whitespace_nowrap().text_color(t.foreground).child(words))
        .child(h_flex().gap(2).flex_none()
          .child(button("changes-back", "arrow-up", back >= 0, "Previous change", step(back)))
          .child(button("changes-next", "arrow-down", next >= 0, "Next change", step(next)))
          .child(button("changes-close", "x", true, "Hide this bar", () => { this.shut.add(this.on); }))));
  }
}
