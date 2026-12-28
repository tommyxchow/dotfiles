// What changed in a doc since it was last read, as stops to step through, and the small bar that does it. It's there
// for as long as that shows, wherever the page is scrolled. The switch for it, the blue square, is first in it and is all that's left of it while
// that's hidden. It floats over the page in one bar with your answers, and main.js keeps the page clear
// of it. What it steps with (Stepper) steps through a doc's questions too, so the two bars go the same way.

import { h_flex } from "gpui-base";
import { iconButton } from "./shared/buttons.js";
import { switchMark, switchTip } from "./shared/changed.js";
import { figures, figuresPx } from "./shared/figures.js";
import { FLOAT_WORDS, floatCorner, floatSteps, STEPS_ALONE } from "./shared/float-bar.js";
import { sectionAt } from "./shared/markdown.js";
import { ROW, TEXT, textStyle } from "./shared/look.js";
import { isStill } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { whenIn } from "./docs.js";
import { LONGEST } from "./was-view.js";
import { count, thousands } from "./shared/format.js";

const headed = (block) => block?.kind === "h2" || block?.kind === "h3";
export const headingOver = (blocks, at) => blocks.findLastIndex((block, i) => i <= at && headed(block)); // Its heading's place, or -1.

// Each run of changed pieces, as { at, end, lead, name }: its first and last block, the block to land on,
// which is the heading right above when there is one, and the section it's in. A new heading starts
// another stop, so each one is in the section it names. So does the end of the TL;DR (`tldr`, from tldr.js),
// which is in a card of its own. `pieces` is from marks() in store.js.
export function stopsIn(blocks, pieces, tldr = null) {
  const stops = [];
  let section = null,
    run = null;
  blocks.forEach((block, at) => {
    if (at === tldr?.at) [section, run] = ["TL;DR", null];
    if (at === tldr?.to) section = run = null;
    if (headed(block)) {
      section = block.text;
      if (run && !headed(blocks[at - 1])) run = null;
    }
    if (!pieces[at]) {
      run = null;
      return;
    }
    if (run) {
      run.end = at;
      run.name = section;
      return;
    }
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
  const linked = new Set(
      [...words.matchAll(/\]\((#[^)\s]+)\)/g)].map(([, link]) => sectionAt(blocks, link)).filter((at) => at >= 0),
    ),
    over = (at) => blocks.findLastIndex((block, i) => i <= at && block.kind === "h2");
  const all = [...new Set(stops.map((stop) => headingOver(blocks, stop.end)))].filter(
    (at) => at >= 0 && !linked.has(at) && !linked.has(over(at)),
  );
  left.set(stops, all);
  return all;
}

// Where each stop is on the page, given where its pieces start (`tops` has the doc's header first, so a
// block is one further on), and `card`, which says where a block of the TL;DR is, as { top, tall }. One drawn
// with no height, like a choice in a folded question, can't be gone to. A picture of a group is where that is, which `seat` says,
// and `hidden` says of a stop whether another picture shows there.
export const placed = (stops, tops, card = (_at) => null, seat = (i) => i, hidden = (_stop) => false) =>
  stops
    .map((stop) => {
      const first = card(stop.at),
        last = card(stop.end);
      return first
        ? { ...stop, top: first.top, from: first.top, bottom: last.top + last.tall }
        : {
            ...stop,
            top: tops[seat(stop.at) + 1],
            from: tops[seat(stop.lead) + 1],
            bottom: tops[seat(stop.end) + 2],
            hidden: hidden(stop),
          };
    })
    .filter((stop) => stop.bottom > stop.top);

// How much of a stop has to show for it to count as seen. A line of text is 26 tall.
const SEEN = 26;
const shows = ({ top, bottom }, y, tall) =>
  Math.min(bottom, y + tall) - Math.max(top, y) >= Math.min(SEEN, bottom - top);

// Where the arrows go with the page at `y`, as { at, next, back }. `at` is the stop it was stepped to, or -1, and
// `next` and `back` are stops too, or -1. With none stepped to, the ones on the screen have been seen, so they go to the
// first that runs on below it and the last above. A picture that isn't the one its group shows hasn't been seen. With all of them on the screen, down starts at the first.
export function barAt(stops, at, y, tall) {
  if (at >= 0) return { at, next: at + 1 < stops.length ? at + 1 : -1, back: at - 1 };
  const here = stops.map((stop) => shows(stop, y, tall)),
    away = stops.map((stop, i) => !here[i] || stop.hidden),
    under = stops.map((stop, i) => (here[i] && stop.hidden) || stop.top >= y);
  if (!away.some(Boolean)) return { at, next: 0, back: -1 };
  return {
    at,
    next: stops.findIndex((stop, i) => under[i] && (away[i] || stop.bottom > y + tall)),
    back: stops.findLastIndex((stop, i) => away[i] && !under[i]),
  };
}

// How far down the view a stop lands: a quarter of the way, so there's something above it to read it by, or
// higher for one so tall that its end would be cut off.
export const landing = ({ from, bottom }, tall) =>
  Math.round(Math.max(Math.min(24, tall / 4), Math.min(tall / 4, tall - (bottom - from) - 24)));

// "10:49pm", or "yesterday 10:49pm" in the middle of a line.
const since = (at) => (at ? whenIn(at) : "you read it");
export const counted = (n) => count(n, "change");
const MARK = ROW + 2; // The square, with the gap after it.
const keyOf = (now) => now && [now.at, now.next, now.back, now.stops.length].join("|");

// Where one bar's arrows are among its stops, `at` being the one it was stepped to, or -1. `on` is what the stops are of,
// and another one starts over.
export class Stepper {
  constructor() {
    this.at = -1;
    this.on = null;
    this.now = null;
  }

  // What it says now, or null with nothing to step through. `view` is { y, tall }, or null before the page is
  // measured, `tall` being the room above the bar, and `going` whether the page is on its way somewhere. A stop scrolled
  // away from isn't where they are any more, and one still is while the heading it landed on shows, since a short pane may
  // have room for no more.
  among(on, stops, view, going) {
    if (this.on !== on) {
      this.on = on;
      this.at = -1;
    }
    if (!stops.length) return null;
    if (!view) return { at: -1, next: -1, back: -1, stops };
    const { y, tall } = view;
    if (
      this.at >= stops.length ||
      (this.at >= 0 && !going && !shows({ ...stops[this.at], top: stops[this.at].from }, y, tall))
    )
      this.at = -1;
    return { ...barAt(stops, this.at, y, tall), stops };
  }
  // Whether it should be drawn again, since it says something else than the last draw did.
  moved(now) {
    return keyOf(now) !== keyOf(this.now);
  }
  // Goes to stop `to`, with the page's own `go(stop)`, which says so by forgetting the one before it.
  step(stops, to, go) {
    if (stops[to]) {
      go(stops[to]);
      this.at = to;
    }
  }
  // Its two arrows, for floatSteps. `what` is what one stop is called, and `go` as in step, with the click's context.
  arrows(t, id, { stops, next, back }, what, go) {
    const one = (way, icon, to, tip) =>
      iconButton(
        `${id}-${way}`,
        `mods/tc-docs/${icon}.svg`,
        to >= 0,
        t,
        (cx) => {
          this.step(stops, to, (stop) => go(stop, cx));
          cx.notify();
        },
        tip,
        floatCorner(t),
      );
    return [one("back", "chevron-up", back, `Previous ${what}`), one("next", "chevron-down", next, `Next ${what}`)];
  }
}

// One for each page. `pieces` below is what marks() in store.js says changed, the same list until the doc is
// saved or counts as read again, or an empty one with the highlights off.
export class ChangesBar extends Stepper {
  constructor() {
    super();
    this.kept = new WeakMap();
  }

  // Every stop, or once the page is measured (`tops`) the ones that can be gone to.
  stops(doc, pieces, tops = null, card = undefined, seat = undefined, hidden = undefined) {
    let stops = this.kept.get(pieces);
    if (!stops) this.kept.set(pieces, (stops = stopsIn(doc.blocks, pieces, doc.tldr)));
    return tops ? placed(stops, tops, card, seat, hidden) : stops;
  }
  // The same as among(), of what changed. `view` has the page's `tops` and `card` too.
  look(doc, pieces, view, going) {
    return this.among(pieces, this.stops(doc, pieces, view?.tops, view?.card, view?.seat, view?.hidden), view, going);
  }
  // Its row in the bar that floats over the page, as { el, wide }, the same alone and over the answers' row. `read` is when
  // the doc was read, `start` as for floatSteps, and `now` what it says, which stays as it fades out. `kind(stop)` is what kind of change one
  // is, and `seen(stop)` whether it has been on screen a moment. So it says how many changes there are, then how many are left, and that it's
  // all of them once none is, which is what someone reading on wants from it. The square is first, and `turn(on, cx)` is what it does. With what
  // changed hidden (`shows`) it's there alone, and `wide` is still what all of it takes, so the rows of the bar are the same either way.
  row(t, now, { read, room, start = false, end = false, go, kind = null, seen = null, shows = true, turn }) {
    const { stops, at } = now,
      stop = stops[at],
      n = stops.length,
      left = seen ? stops.filter((one) => !seen(one)).length : n;
    const when = ` since ${since(read)}`,
      all = n > 1 ? `All ${thousands(n)} seen` : "Seen",
      more = (i) => `${thousands(i)} not seen yet`,
      of = (i) => `${thousands(i)} of ${thousands(n)}`,
      named = (i, what) => (kind ? `${of(i)} · ${what}` : of(i) + when);
    // The longest wording decides how many rows fit. Only the current words decide how wide the bar draws.
    const ways = [
        { rest: counted(n) + when, step: named },
        { rest: counted(n), step: named },
        { rest: counted(n), step: of, some: (i) => `${thousands(i)} not seen` },
      ],
      px = ({ rest, step, some = more }) =>
        Math.max(...[rest, step(n, LONGEST), ...(seen ? [some(n), all] : [])].map((says) => figuresPx(says, TEXT))) + 2,
      way = ways.find((one) => px(one) + STEPS_ALONE + MARK <= room) ?? ways.at(-1),
      slot = px(way),
      steps = slot + STEPS_ALONE + MARK <= room, // In a sliver of a pane the arrows go first, then the words.
      counts = steps || slot + 2 * FLOAT_WORDS + MARK <= room;
    const isOver = !stop && !left && Boolean(seen),
      says = stop ? way.step(at + 1, kind?.(stop)) : isOver ? all : left < n ? (way.some ?? more)(left) : way.rest,
      // Keep just the digits of a countdown steady, even from ten to nine.
      holds = figuresPx(!stop && left && left < 10 && n >= 10 ? (way.some ?? more)(10) : says, TEXT);
    const words = h_flex()
      .id("changes-words")
      .when(end, (e) => e.flex_1().justify_end())
      .child(
        figures(says, TEXT)
          .id("changes-width")
          .w(holds)
          .overflow_hidden()
          .when(!isStill(), (e) => e.transition("width", { duration: 160, easing: "ease-out" })),
      )
      .map(tipOn(t, "changes-words", stop?.name ?? null));
    const mark = iconButton(
        "highlights",
        switchMark(t, shows),
        true,
        t,
        (cx) => turn(!shows, cx),
        switchTip(shows),
        floatCorner(t),
      ),
      row = h_flex().gap(2).items_center().flex_none().child(mark);
    if (!shows || !counts) return { wide: MARK - 2 + (counts ? slot + STEPS_ALONE + 2 : 0), el: row };
    return {
      wide: MARK + slot + (steps ? STEPS_ALONE : 2 * FLOAT_WORDS),
      el: row.child(
        (steps
          ? floatSteps(t, words, 0, ...this.arrows(t, "changes", now, "change", go), null, start || end)
          : h_flex().px(FLOAT_WORDS).map(textStyle.label).child(words)
        )
          .id("changes-bar")
          .flex_1(),
      ),
    };
  }
}
