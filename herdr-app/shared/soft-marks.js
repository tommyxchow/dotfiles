// The soft marks behind words: what's new in a doc, and what a search found. Herdr's own highlight is a square block as tall as the line, and
// takes no corner. These are ours, laid behind the text, so they hug the words with round corners and leave the page between two lines.
// Where the words are comes from Herdr's own layout (word-boxes.js), so nothing here is off when the pane, the zoom or the font changes: what
// was found is kept by the words and how they were laid out, and until it's known, or where it can't be, like in a table's cells, the
// square one stands there in the same quiet tint. The text itself stays one text, so it's selected and copied as ever.

import { div } from "gpui-kit";
import { TextView } from "gpui-base";
import { settings } from "herdr";
import { dollars } from "./dollars.js";
import { lookOf, typeSize, textStyle, readingLine } from "./look.js";
import { LIT, Motion, NEXT, UNLIT, drawRow } from "./motion.js";
import { Row } from "./row-views.js";
import { boxesOf, placeIn } from "./word-boxes.js";
import { shared } from "./one-read.js";

const FAR = 10_000, // Where they're laid out unseen, out of the pointer's way: a press on these words would hand their link to the system.
  PASS = 40, // How many are laid out in one draw, and how many letters.
  LETTERS = 6000,
  LOOK = 8, // How often the sizes are looked for, in ms, and how long before they won't come.
  LATE = 1500,
  RESTS = 60, // How soon it looks again while the page scrolls.
  TOGETHER = 12, // How many paragraphs' marks come at once.
  KEPT = 600;
// A line whose size says that the font came in, or is another one now.
const SAMPLE = "Every quick mark finds its words again. 0123456789";

// One page's, kept on its Motion.
class Marks {
  constructor() {
    this.known = new Map(); // The boxes, or null where there can't be any, by the words, the marks and how they're laid out.
    this.used = new Map(); // In which draw each was last asked for.
    this.draws = 0;
    this.wants = new Map(); // What to find, by the same.
    this.doing = new Set(); // And which of them it's on, so a draw meanwhile doesn't ask for them over again.
    this.queue = [];
    this.own = null;
    this.busy = false;
    this.sample = null;
    this.rooms = new Map(); // How wide a paragraph came out, for one whose place says it and nobody else, by its id.
    this.turn = 0;
    this.nth = 0;
  }
  // The boxes of what's asked for, or undefined until they're known.
  of(key, ask) {
    this.used.set(key, this.draws);
    if (this.known.has(key)) return this.known.get(key);
    if (!this.doing.has(key)) this.wants.set(key, ask);
    return undefined;
  }
  // What the page draws once, wherever, for the words to be laid out in. It starts on what the draw asked for.
  layer(t, cx) {
    this.draws++;
    if (this.used.size > 4 * KEPT) for (const key of this.used.keys()) if (!this.known.has(key)) this.used.delete(key);
    if (this.wants.size && !this.busy && cx?.spawn) {
      this.busy = true;
      cx.spawn((cx) =>
        this.work(cx)
          .catch((e) => console.log(`where some words are couldn't be found: ${e?.message ?? e}`))
          .then(() => {
            this.busy = false;
            this.doing.clear();
          }),
      );
    }
    if (this.own) this.own.list = t;
    return [this.listens(), ...(this.own ? [this.own.entity] : [])];
  }
  async work(cx) {
    await cx.sleep(1); // Out of the draw, where Herdr makes no view.
    if (!this.own) {
      const own = { id: "soft-marks", asks: [], list: null };
      own.draw = (t) => this.laid(t, own);
      own.entity = cx.new(Row, { own });
      this.own = own;
      cx.notify();
      await cx.sleep(NEXT);
    }
    while (this.wants.size) {
      while (this.own.list?.motion?.scrolling?.()) await cx.sleep(RESTS);
      // A few paragraphs at a time, since they show together once all of them are found.
      const all = [...this.wants].slice(0, TOGETHER),
        { turn } = this;
      for (const [key] of all) {
        this.wants.delete(key);
        this.doing.add(key);
      }
      let left = all.length;
      for (const [key, ask] of all)
        boxesOf(ask.source, ask.pick, (list) => this.lay(ask, list), ask.room)
          .then(
            (found) => turn === this.turn && this.keep(key, found),
            () => {}, // It's asked for again by the next draw.
          )
          .then(() => left--);
      for (let waits = 0; left > 0;) {
        if (await this.pass(cx)) waits = 0;
        else if ((waits += LOOK) > LATE) {
          this.queue = [];
          throw new Error("no sizes came");
        } else await cx.sleep(LOOK);
      }
      this.doing.clear();
      cx.notify(); // Once for all of them, so the page is drawn again once.
      await cx.sleep(NEXT);
    }
  }
  keep(key, found) {
    this.known.set(key, found);
    // One that a page is drawn with stays, or it would be looked for again at each draw.
    for (const old of this.known.size > KEPT ? this.known.keys() : [])
      if ((this.used.get(old) ?? 0) < this.draws - 1) {
        this.known.delete(old);
        this.used.delete(old);
        break;
      }
  }
  lay(ask, list) {
    return new Promise((done, fail) => this.queue.push({ ask, list, done, fail }));
  }
  // Lays out some of what's waited for, and says whether there was any.
  async pass(cx) {
    const { own } = this,
      asks = [],
      jobs = [];
    for (let letters = 0; this.queue.length && asks.length < PASS && letters < LETTERS;) {
      const job = this.queue.shift();
      jobs.push(job);
      job.asks = job.list.map((one) => ({ ...one, style: job.ask, size: null }));
      for (const one of job.asks) {
        letters += one.words.length;
        one.id = `soft-${this.nth}-${asks.length}`;
        asks.push(one);
      }
    }
    if (!asks.length) return false;
    this.nth++;
    own.asks = asks;
    if (!drawRow(cx, own)) throw new Error("the page is gone");
    for (let waits = 0; asks.some(({ size }) => !size); waits += LOOK) {
      if (waits > LATE) {
        for (const { fail } of jobs) fail(new Error("no sizes came"));
        own.asks = [];
        return true;
      }
      await cx.sleep(LOOK);
    }
    own.asks = [];
    for (const { done, asks } of jobs) done(asks.map(({ size }) => size));
    await cx.sleep(0); // What waited for them asks for its next ones first.
    return true;
  }
  laid(_t, own) {
    return div()
      .absolute()
      .top(0)
      .left(0)
      .size(0)
      .children(
        own.asks.map((ask) =>
          unseen()
            .map((el) => (ask.wide ? el.w(FAR).flex() : el.w(ask.style.room)))
            .map(styled(ask.style))
            .child(
              div()
                .id(ask.id)
                .map((el) => (ask.wide ? el.flex_none() : el.w_full()))
                .on_size_change(({ width, height }) => {
                  ask.size = { width: width / zoom(), height: height / zoom() };
                })
                .child(TextView.markdown(`${ask.id}-words`, dollars(ask.words).text)),
            ),
        ),
      );
  }
  // Stands on the page itself, so the page is drawn again when the font comes in or is another one: what's known was laid out in the one before.
  listens() {
    return unseen()
      .w(FAR)
      .flex()
      .map(styled({ size: typeSize.body, line: readingLine, font: pageStyle }))
      .child(
        div()
          .id("soft-sample")
          .flex_none()
          .on_size_change(({ width }, cx) => {
            const was = this.sample;
            this.sample = width / zoom();
            if (was === null || Math.abs(was - this.sample) < 0.5) return;
            this.turn++;
            this.known.clear();
            cx.notify();
          })
          .child(SAMPLE),
      );
  }
}
const zoom = () => settings().zoom ?? 1,
  unseen = () =>
    div()
      .absolute()
      .top(0)
      .left(-2 * FAR)
      .opacity(0);
let pageStyle = (el) => el;
// The font a page is read in (page.js says it, since this one can't ask for it back).
export const readIn = (font) => (pageStyle = font);
const styled =
  ({ size, line, font, weight = null }) =>
  (el) => {
    const words = el.text_size(size).line_height(line).map(font);
    return weight ? words.map(textStyle[weight]) : words;
  };

// How far a mark goes past its words, and how tall it is for letters of a size: under the line's height, so the page shows between two lines.
export const MARK = { side: 2, round: 5 };
export const markTall = (size) => Math.round(size * 1.38);

// The same marks as Herdr can paint them, square and in one color: the bright one while they're to be read.
export const asSquares = (marks) =>
  marks
    .filter(([from, to]) => from < to)
    .map(([from, to, color, look]) => [from, to, look?.wet && look.strong ? look.strong : color, look]);

export const marksFor = (t) => (t.motion instanceof Motion ? (t.motion.marks ??= new Marks()) : null);
// One hit box per line, one light for the passage. Wait as long as a link does before a draw, and
// give the next line a frame to take over. Motion forgets a passage that scrolls out of the draw.
const resting = (motion, id, line = 0, quoted = false) => {
  motion.drawn.add(id);
  const hover = (over, cx) => {
    const was = motion.readingOld;
    if (over) {
      if (was?.id === id && motion.over.has(id)) {
        was.line = line;
        return;
      }
      if (was && motion.over.delete(was.id)) motion.lights(cx);
      const next = { id, line };
      motion.readingOld = next;
      cx.timer.after(LIT.duration, (cx) => {
        if (motion.readingOld !== next || !motion.drawn.has(id)) return;
        motion.over.add(id);
        motion.lights(cx);
      });
    } else if (was?.id === id && was.line === line) {
      if (!motion.over.has(id)) motion.readingOld = null;
      else {
        was.line = null;
        cx.timer.after(NEXT, (cx) => {
          if (motion.readingOld === was && was.line === null && motion.over.delete(id)) motion.lights(cx);
        });
      }
    }
  };
  return { on: quoted || motion.over.has(id), hover };
};
const fade = (el, on, strength = 1) => el.opacity(on ? strength : 0).transition("opacity", on ? LIT : UNLIT);
// Native tables and plain text give us no letter positions. Fade between the two drawings in the same
// place, each as wide as the other. Only the upper one owns selection, links and the height.
export function readThrough(t, id, crossed, clear, strength = 1, zones = null, quoted = -1) {
  if (!t.motion?.drawn) return crossed;
  const hits = (zones ?? [null]).map((_, i) => resting(t.motion, `${id}-read-${i}`)),
    at = quoted >= 0 ? quoted : hits.findIndex((hit) => hit.on),
    on = at >= 0;
  return div()
    .id(`${id}-passage`)
    .relative()
    .when(!zones, (e) => e.on_hover(hits[0].hover))
    .child(fade(div().id(`${id}-lined`).absolute().inset_0(), !on, strength).child(crossed))
    .child(fade(div().id(`${id}-clear`), on).child(zones ? clear(at) : clear))
    .children(zones?.map((el, i) => el.id(`${id}-cell-${i}`).on_hover(hits[i].hover)) ?? []);
}
// A label in a row that already takes a click, such as a folded passage or a choice.
export function oldLabel(t, id, words, strength = 1) {
  return readThrough(
    t,
    id,
    div().truncate().line_through().child(words),
    div().truncate().rounded(MARK.round).bg(looks(t).lines["-"].over).text_color(t.foreground).child(words),
    strength,
  );
}
// Leave the author's own strikes alone. Measurements and the selectable text must see the same
// Markdown: breaking a strike at a link or a code span can make Herdr count its tildes as letters.
export function withoutStrikes(words, old) {
  const cuts = old.flatMap(([from, to]) =>
    from >= 2 && from < to && words.startsWith("~~", from - 2) && words.startsWith("~~", to) ? [from - 2, to] : [],
  );
  if (!cuts.length) return null;
  let text = "",
    last = 0;
  for (const at of cuts) {
    text += words.slice(last, at);
    last = at + 2;
  }
  return {
    text: text + words.slice(last),
    to: (at) => at - 2 * cuts.filter((cut) => cut < at).length,
    from: (at) => cuts.reduce((place, cut) => (place >= cut ? place + 2 : place), at),
  };
}
// What goes behind and over the text in a `relative` box, the square marks left for Herdr and the
// boxes of each mark. `clear` maps the original Markdown to the words without our strikes and back.
// `marks` are [from, to, color, look] and `style` is { room, size, line, font, weight }.
export function softMarks(t, id, source, marks, style, over = (_look, _i) => null) {
  const soft = marks.filter(([, , , look]) => look),
    plain = marks.filter(([, , , look]) => !look);
  if (!soft.length) return { behind: [], over: [], square: marks, boxes: null, beside: null };
  const old = soft.filter(([, , , look]) => look.isGone),
    clear = old.length ? withoutStrikes(source, old) : null,
    // Herdr sets a paragraph of a quote one em in from its rule. The rule itself isn't text.
    lead = clear ? (/^ {0,3}>[ \t]?(?=[^\n]*$)/.exec(clear.text)?.[0].length ?? 0) : 0,
    inset = lead ? style.size : 0,
    room = style.room - inset,
    words = clear ? clear.text.slice(lead) : source,
    measured = clear ? soft.map(([a, b]) => [clear.to(a) - lead, clear.to(b) - lead]) : soft,
    asks = marksFor(t),
    key = [
      Math.round(room * 10),
      style.size,
      style.weight ?? "",
      settings().zoom ?? 1,
      JSON.stringify(shared("tc.docs.font") ?? null),
      measured.map(([from, to]) => `${from}-${to}`).join(),
      words,
    ].join("|");
  const pick = (said, before, words) => {
    // Each paragraph hears the marks that reach into it, in its own places.
    const from = before.length,
      to = from + words.length;
    return measured.flatMap(([start, end], i) =>
      end < from || start > to ? [] : [{ i, from: placeIn(said, start - from), to: placeIn(said, end - from) }],
    );
  };
  const boxes = room > 0 ? asks?.of(key, { ...style, room, source: words, pick }) : undefined;
  // One with no place, as in a quote, keeps Herdr's mark, and what stands beside it is at the top.
  const lost = soft.filter((_, i) => !boxes?.some(({ ref }) => ref.i === i)),
    square = [...plain, ...asSquares(lost)],
    atTop = lost.map(([, , , look]) => ({ y: 0, height: style.size * style.line, first: true, look }));
  if (!boxes) return { behind: [], over: [], square, boxes: null, beside: boxes === null ? atTop : null };
  if (lost.some(([, , , look]) => look.isGone))
    return { behind: [], over: [], square: asSquares(marks), boxes: null, beside: atTop };
  // One goes past its words only into a space, or it would cover the comma after them, or the rest of the word a search found a part of.
  const open = (at) => (/\S/.test(source[at] ?? " ") ? 0 : MARK.side);
  const all = boxes.map(({ ref, ...box }) => ({
    ...box,
    x: box.x + inset,
    i: ref.i,
    look: soft[ref.i][3],
    before: box.first && !soft[ref.i][3].isGone ? open(soft[ref.i][0] - 1) : MARK.side,
    after: box.last && !soft[ref.i][3].isGone ? open(soft[ref.i][1]) : MARK.side,
  }));
  // Draw the line ourselves, leaving one selectable text underneath, unchanged as the pointer moves.
  const reads = all.map((box, n) =>
    box.look.isGone ? resting(t.motion, `${id}-read-${box.i}`, n, box.look.quoted) : null,
  );
  return {
    clear,
    behind: all.map((box, n) =>
      reads[n]
        ? fade(
            spotOf(box, style.size).id(`${id}-read-fill-${n}`).rounded(MARK.round).bg(looks(t).lines["-"].over),
            reads[n].on,
          )
        : softMark(t, `${id}-mark`, box, style.size),
    ),
    over: all.flatMap((box, n) => {
      const el = over(box.look, n); // Each line of a mark by itself, or both would show a tooltip.
      if (reads[n]) {
        const { on, hover } = reads[n],
          number = box.first && box.look.numberWidth,
          before = number ? number + 8 : 0,
          strike = () =>
            div()
              .absolute()
              .top(Math.round(box.height / 2))
              .h(1)
              .bg(t.foreground);
        const hit = div()
          .absolute()
          .id(`${id}-over-${n}`)
          .left(box.x - before)
          .top(box.y)
          .w(box.width + before)
          .h(box.height)
          .on_hover(hover)
          .when(Boolean(number), (e) => e.child(strike().left(0).w(number)))
          .child(strike().left(before).w(box.width))
          .child(el ? el(div().absolute().inset_0()) : div().absolute().inset_0().bg(t.background).opacity(VEIL));
        return [fade(hit, !on)];
      }
      return el ? [el(spotOf(box, style.size).id(`${id}-over-${n}`))] : [];
    }),
    square,
    boxes: all,
    beside: [...atTop, ...all],
  };
}
// A paragraph whose width only its place says, like one in a card: `make(square, clear)` draws it with the marks left for Herdr.
// `was(boxes, tall)` adds what stands beside them, for lines so tall, and its `over` is as for softMarks.
export function softly(t, id, source, marks, style, make, was = null) {
  if (!marks.some(([, , , look]) => look))
    return div()
      .relative()
      .child(make(marks))
      .children(was?.(null, style.size * style.line) ?? []);
  const { rooms } = marksFor(t) ?? {},
    { behind, over, square, beside, clear } = softMarks(
      t,
      id,
      source,
      marks,
      { ...style, room: rooms?.get(id) ?? 0 },
      was?.over,
    );
  return div()
    .id(`${id}-soft`)
    .relative()
    .w_full()
    .on_size_change(({ width }, cx) => {
      const room = width / zoom();
      if (!rooms || Math.abs((rooms.get(id) ?? 0) - room) < 0.1) return;
      if (rooms.size > KEPT) rooms.clear();
      rooms.set(id, room);
      cx.notify();
    })
    .children(behind)
    .child(make(square, clear))
    .children(over)
    .children(was?.(beside, style.size * style.line) ?? []);
}
const spotOf = ({ x, y, width, height, before = MARK.side, after = MARK.side }, size) => {
  const tall = Math.min(markTall(size), Math.floor(height) - 2);
  return div()
    .absolute()
    .left(x - before)
    .top(y + Math.round((height - tall) / 2))
    .w(width + before + after)
    .h(tall);
};
// One mark behind words. `wet` lies over the quiet one until its words have been read, and goes by Herdr's own fade.
export function softMark(t, id, box, size) {
  const { look, x, y, width, height } = box;
  if (look.at) return look.at(box, size); // One that says itself what goes there, like a tint behind a box to tick.
  if (!width) {
    // Words were taken out here, which leaves nothing to tint.
    const tall = Math.round(size * 1.1);
    return div()
      .absolute()
      .left(x + 1)
      .top(y + Math.round((height - tall) / 2))
      .w(2)
      .h(tall)
      .rounded(1)
      .bg(look.line ?? look.fill);
  }
  return spotOf(box, size)
    .rounded(MARK.round)
    .bg(look.fill)
    .when(Boolean(look.edge), (e) => e.border_1().border_color(look.edge))
    .children(wetOver(`${id}-${Math.round(x)}-${Math.round(y)}`, look));
}
const DRIES = 700,
  DRY = 0.55; // What's left of a mark in code, which has no quiet one under it.
export const wetOver = (id, { strong = null, wet = false }, round = MARK.round) =>
  strong
    ? [
        div()
          .id(`${id}-wet`)
          .absolute()
          .inset_0()
          .rounded(round)
          .bg(strong)
          .opacity(wet ? 1 : 0)
          .transition("opacity", DRIES),
      ]
    : [];

// The wavy line under what's wrong. Herdr draws one only under text, so it's under spaces, `long` of them.
export const wavy = (el, color, long) =>
  el.whitespace_nowrap().text_color(color).underline().text_decoration_wavy().child("\u00a0".repeat(long));

// What a page draws once for all of them.
export const marksLayer = (t, cx) => (t.motion instanceof Motion ? (t.motion.marks?.layer(t, cx) ?? []) : []);
// Put the hit box on the line itself, leaving the empty lines that position it out of the way.
const VEIL = 0.42;
export const codeStrikes = (t, id, spots, char, fill) =>
  spots
    .filter(({ from, to }) => to > from)
    .map(({ row, from, to, look }, i) => {
      const { on, hover } = t.motion?.drawn
        ? resting(t.motion, `${id}-code-read-${look.line}`, i, look.quoted)
        : { on: false };
      return div()
        .id(`${id}-code-gone-${i}`)
        .absolute()
        .top(0)
        .left(from * char - 1)
        .w((to - from) * char + 2)
        .children(row ? [div().opacity(0).child(Array(row).fill("0").join("\n"))] : [])
        .child(
          div()
            .id(`${id}-hit-${i}`)
            .relative()
            .when(Boolean(hover), (e) => e.on_hover(hover))
            .child(div().opacity(0).child("0"))
            .child(
              fade(
                div().id(`${id}-red-${i}`).absolute().inset_0().rounded(MARK.round).bg(looks(t).lines["-"].fill),
                on,
              ),
            )
            .child(
              fade(div().id(`${id}-strike-${i}`).absolute().inset_0().flex().items_center(), !on)
                .child(div().absolute().inset_0().bg(fill).opacity(VEIL))
                .child(div().w_full().h(1).bg(t.muted)),
            ),
        );
    });
// The looks of a mark, from the shared look.
export const looks = (t) => lookOf(t).marks;

// The marks in a block of code, over its fill and under its letters. All its letters are as wide, so where they are is known without laying
// anything out. Herdr gives each line a whole number of the screen's pixels, so a mark stands under as many empty lines as are over it.
// `spots` are { row, from, to, look } in letters, `to` null for a mark as wide as the block.
export const codeMarks = (t, id, spots, char) =>
  spots.map(({ row, from, to, look }, i) => {
    const line = () => div().opacity(0).child("0");
    return div()
      .id(`${id}-code-mark-${i}`)
      .absolute()
      .top(0)
      .left(from * char - MARK.side)
      .map((el) => (to === null ? el.right(-MARK.side) : el.w(Math.max(2, (to - from) * char + 2 * MARK.side))))
      .children(row ? [div().opacity(0).child(Array(row).fill("0").join("\n"))] : [])
      .child(
        div()
          .relative()
          .child(line())
          .child(
            from === to
              ? div()
                  .absolute()
                  .top(3)
                  .bottom(3)
                  .left(MARK.side - 1)
                  .w(2)
                  .rounded(1)
                  .bg(look.line ?? look.glass)
              : div()
                  .id(`${id}-code-glass-${i}`)
                  .absolute()
                  .top(1)
                  .bottom(1)
                  .left(0)
                  .right(0)
                  .rounded(MARK.round - 1)
                  .bg(look.glass)
                  .when(Boolean(look.strong), (e) => e.opacity(look.wet ? 1 : DRY).transition("opacity", DRIES))
                  .when(Boolean(look.edge), (e) => e.border_1().border_color(look.edge)),
          ),
      );
  });

// ---- lines of code

export const CODE_LINE = { side: 4, round: 6 };
export const CODE_ROUND = 4;
// A line's fill, which stands in from the sides. A run of filled lines is one shape: `above` and `below` say whether the next one there is
// filled too, and only its ends are round.
export const lineShape = (el, { above, below }) =>
  el.when(!above, (e) => e.rounded_t(CODE_LINE.round)).when(!below, (e) => e.rounded_b(CODE_LINE.round));
// The mark behind some letters of a line of code, whose element holds it before its words, so they stay where the line has them. It's a little
// lower than the line, so two under each other stay apart. One over several colors is several pieces, and only its own two ends are round.
export const codeMark = ({ fill, edge = null }, { first = true, last = true } = {}) =>
  div()
    .absolute()
    .top(2)
    .bottom(2)
    .left(0)
    .right(0)
    .bg(fill)
    .when(first, (e) => e.rounded_l(CODE_ROUND))
    .when(last, (e) => e.rounded_r(CODE_ROUND))
    .when(Boolean(edge), (e) =>
      e
        .border_color(edge)
        .border_t(1)
        .border_b(1)
        .when(first, (e) => e.border_l(1))
        .when(last, (e) => e.border_r(1)),
    );
// The four corners of a row of picked letters, from `left` to `right`, among those of the rows `over` and `under` it: a corner is round where
// it stands free.
export function freeCorners(el, { left, right }, over, under, round = CODE_ROUND) {
  const free = (row, at, isLeft) =>
    !row || row.right <= left || row.left >= right || (isLeft ? row.left > at : row.right < at);
  return el
    .when(free(over, left, true), (e) => e.rounded_tl(round))
    .when(free(over, right, false), (e) => e.rounded_tr(round))
    .when(free(under, left, true), (e) => e.rounded_bl(round))
    .when(free(under, right, false), (e) => e.rounded_br(round));
}
