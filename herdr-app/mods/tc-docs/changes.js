// What changed in a doc since it was last read, as stops to step through, and the small bar that does it. It's there
// for as long as what changed is showing, wherever the page is scrolled: its x hides that, and the doc's toolbar and the
// words at its top bring it back. It floats over the page in one bar with your answers, and main.js keeps the page clear
// of it.

import { h_flex } from "gpui-base";
import { iconButton } from "./shared/buttons.js";
import { figures, figuresPx } from "./shared/figures.js";
import { floatCorner, floatRule, FLOAT_WORDS } from "./shared/float-bar.js";
import { sectionAt } from "./shared/markdown.js";
import { ROW, TEXT } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";
import { whenIn } from "./docs.js";
import { count, thousands } from "./shared/format.js";

const headed = (block) => block?.kind === "h2" || block?.kind === "h3";
export const headingOver = (blocks, at) => blocks.findLastIndex((block, i) => i <= at && headed(block)); // Its heading's place, or -1.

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

// The sections with a change that `words` have no link to, as the places of their headings. A link to a section is
// one to the smaller ones in it too. Kept for as long as the same stops are, since every draw asks.
const left = new WeakMap();
export function sectionsLeft(blocks, stops, words) {
  if (left.has(stops)) return left.get(stops);
  const linked = new Set([...words.matchAll(/\]\((#[^)\s]+)\)/g)].map(([, link]) => sectionAt(blocks, link)).filter((at) => at >= 0)), over = (at) => blocks.findLastIndex((block, i) => i <= at && block.kind === "h2");
  const all = [...new Set(stops.map((stop) => headingOver(blocks, stop.end)))].filter((at) => at >= 0 && !linked.has(at) && !linked.has(over(at)));
  left.set(stops, all);
  return all;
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

// Where the arrows go with the page at `y`, as { at, next, back }. `at` is the stop it was stepped to, or -1, and
// `next` and `back` are stops too, or -1. With none stepped to, the ones on the screen have been seen, so they go to the
// first that runs on below it and the last above. With all of them on the screen, down starts at the first.
export function barAt(stops, at, y, tall) {
  if (at >= 0) return { at, next: at + 1 < stops.length ? at + 1 : -1, back: at - 1 };
  const away = stops.map((stop) => !shows(stop, y, tall));
  if (!away.some(Boolean)) return { at, next: 0, back: -1 };
  return { at, next: stops.findIndex((stop, i) => stop.top >= y && (away[i] || stop.bottom > y + tall)), back: stops.findLastIndex((stop, i) => away[i] && stop.top < y) };
}

// How far down the view a stop lands: a quarter of the way, so there's something above it to read it by, or
// higher for one so tall that its end would be cut off.
export const landing = ({ from, bottom }, tall) => Math.round(Math.max(Math.min(24, tall / 4), Math.min(tall / 4, tall - (bottom - from) - 24)));

// "10:49pm", or "yesterday 10:49pm" in the middle of a line.
const since = (at) => (at ? whenIn(at) : "you read it");
export const counted = (n) => count(n, "change");

// Beside its words, and the line before the x with its own room.
const PAD = 6, RULE = 9;
const keyOf = (now) => now && [now.at, now.next, now.back, now.stops.length].join("|");

// One for each page. `pieces` below is what marks() in store.js says changed, the same list until the doc is
// saved or counts as read again, or an empty one with the highlights off.
export class ChangesBar {
  constructor() { this.kept = new WeakMap(); this.at = -1; this.on = null; this.now = null; }

  // Every stop, or once the page is measured (`tops`) the ones that can be gone to.
  stops(doc, pieces, tops = null, card = undefined) {
    let stops = this.kept.get(pieces);
    if (!stops) this.kept.set(pieces, stops = stopsIn(doc.blocks, pieces, doc.tldr));
    return tops ? placed(stops, tops, card) : stops;
  }

  // What it says now, or null with nothing to step through. `view` is { tops, card, y, tall }, or null before the page is
  // measured, `tall` being the room above the bar, and `going` whether the page is on its way somewhere. A stop scrolled
  // away from isn't where they are any more, and one still is while the heading it landed on shows, since a short pane may
  // have room for no more.
  look(doc, pieces, view, going) {
    if (this.on !== pieces) { this.on = pieces; this.at = -1; }
    const stops = this.stops(doc, pieces, view?.tops, view?.card);
    if (!stops.length) return null;
    if (!view) return { at: -1, next: -1, back: -1, stops };
    const { tall } = view;
    if (this.at >= stops.length || (this.at >= 0 && !going && !shows({ ...stops[this.at], top: stops[this.at].from }, view.y, tall))) this.at = -1;
    return { ...barAt(stops, this.at, view.y, tall), stops };
  }
  // Whether it should be drawn again, since `look` says something else than the last draw did.
  moved(now) { return keyOf(now) !== keyOf(this.now); }
  // Goes to stop `to`, with the page's own `go(stop)`, which says so by forgetting the one before it.
  step(stops, to, go) { if (stops[to]) { go(stops[to]); this.at = to; } }
  // Its row in the bar that floats over the page, as { el, wide }: Reader's, with the words between the arrows. They have
  // the room of the widest thing they say, so the arrows stay under a pointer that presses them over and over. `read` is
  // when the doc was read, `hide` its x, and `now` what it says, which stays as it fades out. `el(true)` is as wide as the
  // bar, for when it's over the answers' row: its words start where theirs do, and its buttons end where theirs do.
  row(t, now, { read, room, hide, go }) {
    const { stops, at, next, back } = now, stop = stops[at], n = stops.length, corner = floatCorner(t);
    const all = `${counted(n)} since ${since(read)}`, place = (i) => `${thousands(i)} of ${counted(n)}`, buttons = 3 * ROW + RULE + 4 * 2 + 2 * PAD;
    const rest = figuresPx(all, TEXT) + buttons > room ? counted(n) : all, slot = Math.ceil(Math.max(figuresPx(rest, TEXT), figuresPx(place(n), TEXT))) + 2;
    const button = (id, icon, on, tip, press) => iconButton(id, `mods/tc-docs/${icon}.svg`, on, t, (cx) => { press(cx); cx.notify(); }, tip, corner);
    const step = (to) => (cx) => this.step(stops, to, (one) => go(one, cx));
    const words = () => h_flex().id("changes-words").whitespace_nowrap().font_medium().text_color(t.foreground).child(figures(stop ? place(at + 1) : rest, TEXT)).map(tipOn(t, "changes-words", stop?.name ?? null));
    return { wide: slot + buttons, el: (over = false) => h_flex().id("changes-bar").flex_none().gap(2).items_center().when(over, (e) => e.w_full().child(words().flex_1().min_w(slot).px(FLOAT_WORDS)))
      .child(button("changes-back", "arrow-up", back >= 0, "Previous change", step(back)))
      .when(!over, (e) => e.child(words().w(slot + 2 * PAD).flex_none().justify_center()))
      .child(button("changes-next", "arrow-down", next >= 0, "Next change", step(next)))
      .child(floatRule(t))
      .child(button("changes-close", "x", true, "Hide what changed", hide)) };
  }
}
