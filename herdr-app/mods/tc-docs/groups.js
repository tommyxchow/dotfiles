// Pictures of one thing in the room of one, with nothing over it: under it, on one line, are its words, the arrows with which one it is, and
// a small picture of each.
// A doc says it with the pictures on touching lines (`nth` in shared/markdown.js). All of a group is drawn where its first picture is, and
// the others take no room of their own, so everything that goes to a picture first asks `groupAt` where that is.
//
// Herdr moves the slide by itself: every picture has a place on one long track, and only the track's `left` changes. The one before
// and the one after are drawn too while the pointer is on the group, outside what shows, so a press never waits for a file.

import { appHome } from "herdr";
import * as fs from "fs/promises";
import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { iconButton } from "./shared/buttons.js";
import { unreadDot } from "./shared/news-dot.js";
import { clipLength } from "./shared/clip-mark.js";
import { figures, figuresPx } from "./shared/figures.js";
import { textPx } from "./shared/lines.js";
import { TEXT, lookOf, seenOver, textStyle } from "./shared/look.js";
import { HELD, isStill, lightsWords } from "./shared/motion.js";
import { AROUND_IMAGE, captionOf, imageBox, within } from "./shared/page.js";
import { ringedDot } from "./shared/ringed.js";
import { unlessCut } from "./shared/unless-cut.js";
import { helperOnPc } from "./shared/where.js";
import { smallReady } from "./doc-pictures.js";
import { MOST, SMALL, smallSize, widthOf } from "./picture-size.js";
import { questionsIn, startOf } from "./questions.js";
import { isVideo } from "./shared/markdown.js";
import { pretty } from "./shared/pretty.js";

const GOES = { duration: 240, easing: "ease-out" },
  GONE_MS = GOES.duration + 80; // When the one that left isn't drawn any more, with room for a late frame.
const APART = 12, // Between two pictures on the track.
  RIM = 4, // Enough to reach the tip of such a corner.
  INSET = 12;
const RING = 3, // What the ring of the one you're on takes on each side.
  TIGHT = 2,
  UNDER = 8;
const BESIDE_LEAST = 150; // Of words beside the arrows, about 20 letters in a line.
const ARROW = 32,
  MARK = 20, // A mark beside the arrows, with its gap.
  WORDS = 220, // What a picture's words keep at most beside the small ones.
  LINE = 19;
const LEAST_HIGH = 240,
  OVER = 1.25,
  WINDOW = 9 / 16;
const LIMIT_MS = 20_000,
  CUT_MS = LIMIT_MS + 5000, // What a batch takes at most when nothing ended it.
  FEW = 12; // How many small copies are made in one go.

const known = new WeakMap(); // Every draw asks, for every piece.
// The group a doc's piece is in, as { first, all, names }, or null. A pair (pairs.js) has the names of its two as `sides`. The pictures of a question never are, from the ones right above it to
// the next heading, since you choose by seeing them all at once.
export function groupAt(doc, index) {
  if (!known.has(doc)) {
    const { blocks } = doc,
      groups = new Map(),
      times = new Map(),
      asked = new Set();
    for (const q of questionsIn(doc))
      for (let i = startOf(doc, q); i < blocks.length && (i <= q.at || !/^h\d$/.test(blocks[i].kind)); i++)
        asked.add(i);
    blocks.forEach(({ nth, src, side }, i) => {
      if (nth === undefined) return;
      const first = i - nth;
      if (asked.has(first)) return;
      groups.set(i, nth ? groups.get(first) : { first, all: [], names: new Map(), sides: side ? [] : null });
      const { all, names } = groups.get(i),
        time = times.get(src) ?? 0;
      all.push(i);
      if (side) groups.get(i).sides.push(side);
      names.set(i, `${doc.key}|${src}|${time}`); // A file can be in several groups, and each remembers its own.
      times.set(src, time + 1);
    });
    known.set(doc, groups);
  }
  return known.get(doc).get(index) ?? null;
}
// Where a piece is in the page: its own place, or its group's.
export const seatOf = (doc, index) => groupAt(doc, index)?.first ?? index;

// A group's room, the same for each of its pictures: as wide as the widest has alone, and as tall as the tallest, but only a little over
// what the wide ones need, so one upright picture fits in and doesn't put a gap around all of those. `sizes` has the ones known so far.
export function roomOf(sizes, across) {
  const boxes = sizes.map((size) => imageBox(size, across)),
    box = boxes.reduce((most, one) => (one.wide > most.wide ? one : most), boxes[0] ?? { wide: across.column, out: 0 });
  const tall = Math.max(LEAST_HIGH, across.height - AROUND_IMAGE, Math.round((across.least ?? 0) * WINDOW)),
    highs = sizes.map((size) => within(size, box.wide - 2, Infinity).high + 2),
    flat = sizes.flatMap(({ width, height }, i) => (width >= height ? [highs[i]] : [])),
    most = flat.length ? Math.round(OVER * Math.max(box.wide * WINDOW, ...flat)) : Infinity;
  return { ...box, high: highs.length ? Math.min(tall, most, Math.max(...highs)) : Math.round(box.wide * WINDOW) };
}
// Herdr cuts what slides out of the room off along straight lines, so a picture's corners were sharp for as long as a slide took. So the edge
// it's cut at has round ones of its own meanwhile, as pieces of a ring in the color that's around it: just the corners, since the pictures
// can be of different heights and the rest of a ring would cross the other one.
const corner = (round, color, right, bottom) => {
  const whole = 2 * (round + RIM),
    from = (far) => (far ? round + RIM - whole : -RIM);
  return div()
    .absolute()
    .map((e) => (right ? e.right(0) : e.left(0)))
    .map((e) => (bottom ? e.bottom(0) : e.top(0)))
    .size(round)
    .overflow_hidden()
    .child(
      div()
        .absolute()
        .left(from(right))
        .top(from(bottom))
        .size(whole)
        .rounded(round + RIM)
        .border(RIM)
        .border_color(color),
    );
};
// Those of what's `high` in the middle of the room, at its one side or at both.
const corners = (id, room, high, round, color, sides) =>
  h_flex()
    .id(id)
    .absolute()
    .top(0)
    .left(0)
    .w(room.wide)
    .h(room.high)
    .items_center()
    .child(
      div()
        .relative()
        .w(room.wide)
        .h(high)
        .children(sides.flatMap((right) => [corner(round, color, right, false), corner(round, color, right, true)])),
    );
export class Groups {
  constructor() {
    this.seen = new Map(); // Each picture someone went to, by its doc, file and which one of them it is in the doc's groups -> when, as a count.
    this.count = 0;
    this.slides = new Map(); // Each group's track, by its place in its doc.
    this.starts = new Map(); // The first small picture that shows, where they don't all fit.
    this.near = null; // The group under the pointer.
    this.measures = false; // While a part is drawn out of sight, only for how tall it is.
    this.small = new Map(); // A picture's copy -> its small one, or null while that's made.
    this.waiting = [];
    this.pairs = null; // What draws a before over an after, and hears which of them is gone to.
  }
  // The one that shows: the last you went to that's still there, also once the doc was saved.
  shown(doc, group) {
    let at = group.sides ? group.all[1] : group.first, // Of a pair, the after.
      last = 0;
    for (const i of group.all) {
      const when = this.seen.get(group.names.get(i)) ?? 0;
      if (when > last) [at, last] = [i, when];
    }
    return at;
  }
  // The one that's drawn while you went to none counts for less than any you go to, and stays too when one is put before it.
  drawn(doc, group, index) {
    if (!group.all.some((i) => this.seen.has(group.names.get(i)))) this.seen.set(group.names.get(index), 0.5);
  }
  // Without a slide, for whatever goes to that picture from elsewhere.
  show(doc, index) {
    const group = groupAt(doc, index);
    if (!group) return;
    this.saw(doc, index);
    if (group.sides) this.pairs?.reveal(group, index);
  }
  // The one looked at last, where the page shows it already.
  saw(doc, index) {
    this.seen.set(groupAt(doc, index).names.get(index), ++this.count);
  }
  slide(key, index) {
    const now = this.slides.get(key);
    if (now?.at === index) return now;
    const fresh = { id: ++this.count, at: index, pos: 0, left: [], by: 0, run: null };
    this.slides.set(key, fresh);
    return fresh;
  }
  // The way it goes is the way of the press, also from the first small picture to the last. A press halfway goes on from there.
  go(doc, group, to, cx) {
    const from = this.shown(doc, group),
      key = `${doc.key}|${group.first}`;
    if (to === from || !group.all.includes(to)) return;
    const slide = this.slide(key, from);
    this.show(doc, to);
    if (!isStill()) {
      const by = Math.sign(to - from),
        pos = slide.pos + by,
        run = {};
      Object.assign(slide, {
        by,
        left: [...slide.left, { pos: slide.pos, index: from, came: slide.left.length ? slide.by : 0 }]
          .filter((one) => one.pos !== pos)
          .slice(-2),
        pos,
        at: to,
        run,
      });
      cx.timer.after(GONE_MS, (cx) => {
        if (slide.run !== run) return;
        slide.left = [];
        cx.notify();
      });
    }
    cx.notify();
  }
  // Where another picture of the group is in the pane, for one that flies back there: `from` is where the one that was pressed is.
  placeIn({ from, room }, size) {
    if (!room) return null;
    const { wide, high } = within(size, room.wide - 2, room.high - 2);
    return {
      x: from.x + (from.width - wide) / 2,
      y: from.y + (from.height - high) / 2,
      width: wide,
      height: high,
    };
  }
  step(doc, index, by, cx) {
    const group = groupAt(doc, index);
    if (group) this.go(doc, group, this.shown(doc, group) + by, cx);
  }

  // The small copy of a picture, or null until there is one. Drawn from the whole file, eleven 4K pictures would hold 360 MB.
  // `as` is another size to have one at, as { wide, high, name }, and its file has that name.
  smallOf(path, size, cx, as = undefined) {
    if (!path) return null;
    const made = !as && smallReady(path); // With the copy itself (doc-pictures.mjs).
    if (made) return made;
    const name = as?.name ?? "small",
      key = as ? `${path}|${name}` : path;
    if (!this.small.has(key)) {
      const { wide, high } = as ?? smallSize(size),
        make = size && widthOf(path, size) > 3 * wide;
      this.small.set(key, make ? null : path);
      if (make) {
        this.waiting.push({ path, key, name, width: 2 * wide, height: 2 * high });
        this.make(cx);
      }
    }
    return this.small.get(key);
  }
  make(cx) {
    if (this.making) return;
    this.making = true;
    cx.spawn(async (cx) => {
      while (this.waiting.length) {
        let some = [];
        const batch = async () => {
          await cx.sleep(0); // The rest of the group is asked for in the same draw.
          some = this.waiting.splice(0, FEW);
          await this.makeSome(some);
        };
        // Herdr can end a step of this on a busy computer without a word. Every strip then stayed empty until its page was closed (2026-12-29).
        await unlessCut(cx, batch(), CUT_MS).catch((e) => {
          console.log(`tc-docs: small pictures: ${e?.message ?? e}`);
          const late = some.length ? some : this.waiting.splice(0, FEW);
          for (const one of late) if (one.again) this.small.set(one.key, one.path);
          // Before the rest of a long doc, since they were asked for first.
          this.waiting.unshift(...late.filter((one) => !one.again).map((one) => ({ ...one, again: true })));
        });
        cx.notify();
      }
      this.making = false;
    });
  }
  async makeSome(some) {
    const home = appHome().replace(/\\/g, "/"),
      folder = some[0].path.split("/")[0],
      // Herdr throws at once where it may not list the folder, as in a private window, and then each is drawn as it is.
      there = async () => {
        try {
          return new Set(await fs.readdir(`${home}/${folder}`));
        } catch {
          return new Set();
        }
      },
      nameOf = ({ path, name }) => path.replace(/\.\w+$/, `-${name}.png`),
      before = await there(),
      jobs = some.filter((one) => !before.has(nameOf(one).split("/").at(-1)));
    if (jobs.length)
      await helperOnPc(
        "tc-side/small-picture.mjs",
        [
          JSON.stringify(
            jobs.map((one) => ({
              from: `${home}/${one.path}`,
              to: `${home}/${nameOf(one)}`,
              width: one.width,
              height: one.height,
            })),
          ),
        ],
        { timeout: LIMIT_MS },
      ).catch((e) => console.log(`tc-docs: no small pictures: ${e?.message ?? e}`));
    const now = await there();
    // One that couldn't be made is drawn as it is.
    for (const one of some) this.small.set(one.key, now.has(nameOf(one).split("/").at(-1)) ? nameOf(one) : one.path);
  }

  // What drawPiece takes as `group`, for the picture that shows. `picture(i)` is what's known of one, and `marks(i)` says whether a comment is
  // on it and whether it's new.
  parts(t, { doc, group, index, room, column, picture, marks, covered = false }, cx) {
    const key = `${doc.key}|${group.first}`,
      { all } = group,
      nth = all.indexOf(index),
      slide = this.slide(key, index),
      far = room.wide + APART;
    this.drawn(doc, group, index);
    // Keep its size and caption behind an enlarged picture, without reading the
    // adjacent files or asking for a draw when the pointer passes over them. The same is all it takes to learn how tall it is.
    if (covered || this.measures)
      return {
        id: key,
        ...room,
        stage: (el) => h_flex().w(room.wide).h(room.high).items_center().justify_center().child(el),
        foot: (words) =>
          this.foot(t, key, words, { doc, group, index, nth, room, column, picture, marks, covered: true }, cx),
      };
    const uneven = all.some((i) => {
      const { size } = picture(i),
        fits = size && within(size, room.wide - 2, room.high - 2);
      return fits && (fits.wide < room.wide - 4 || fits.high < room.high - 4);
    });
    const plainly = (i, path) => {
      const { size } = picture(i),
        { wide, high } = size
          ? within(size, room.wide - 2, room.high - 2)
          : { wide: room.wide - 2, high: room.high - 2 };
      return div()
        .flex_none()
        .rounded(lookOf(t).corner)
        .border_1()
        .border_color(t.border)
        .child(
          image(path)
            .w(wide)
            .h(high)
            .rounded(lookOf(t).corner - 1),
        );
    };
    const cell = (pos, name) =>
      h_flex()
        .id(`cell-${name}`)
        .absolute()
        .top(0)
        .left(pos * far)
        .w(room.wide)
        .h(room.high)
        .items_center()
        .justify_center();
    const stage = (el, ground = t.background) => {
      const beside = this.near === key || slide.left.length ? [-1, 1] : [],
        leaving = slide.left.filter((one) => all.includes(one.index)), // A save can have taken it out.
        others = [
          ...leaving,
          ...beside
            .map((by) => ({ pos: slide.pos + by, index: all[nth + by] }))
            .filter((one) => one.index !== undefined && !slide.left.some(({ pos }) => pos === one.pos)),
        ];
      const { path, size, loading } = picture(index),
        gone = !path && !loading, // Its words say so in the middle of the room.
        soft = slide.left.length && size ? this.smallOf(path, size, cx) : null; // Under one that Herdr is still opening.
      const tinted = uneven || gone,
        around = tinted ? seenOver(ground, lookOf(t).over) : ground;
      const cut = (i, ...ways) => {
        const { size } = picture(i),
          high = size ? within(size, room.wide - 2, room.high - 2).high + 2 : room.high;
        return corners(
          `cut-${key}-${i}-${ways.map((by) => (by > 0 ? "right" : "left")).join("-")}`,
          room,
          high,
          lookOf(t).corner,
          around,
          ways.map((by) => by > 0),
        );
      };
      const track = (which) =>
        div()
          .id(`track-${key}-${slide.id}-${which}`)
          .absolute()
          .top(0)
          .left(-slide.pos * far)
          .transition("left", slide.left.length ? GOES : HELD);
      return (
        div()
          .id(`stage-${key}`)
          .relative()
          .flex_none()
          .w(room.wide)
          .h(room.high)
          .rounded(lookOf(t).corner)
          .overflow_hidden()
          .when(tinted, (e) => e.bg(lookOf(t).over))
          // Herdr opens a picture that's out of sight, and hands it to the graphics card only as it comes in, which stops the window for 50 to 70ms
          // with a 4K one (2026-12-25). A dot of each nobody can see has that over with before the press.
          .children(
            others.flatMap(({ index }) => {
              const { path } = picture(index);
              return path ? [image(path).absolute().top(1).left(1).w(1).h(1).opacity(0)] : [];
            }),
          )
          .child(
            track("under").children(
              others.flatMap(({ pos, index }) => {
                const { path, still } = picture(index); // A video that stopped is as it was left.
                return path ? [cell(pos, pos).child(plainly(index, still ?? path))] : [];
              }),
            ),
          )
          // They go out at one side as the other comes in at the other. One that was still coming in is cut there too.
          .children(leaving.map(({ index, came }) => cut(index, -slide.by, ...(came === slide.by ? [came] : []))))
          .child(
            track("over")
              .children(soft ? [cell(slide.pos, "soft").child(plainly(index, soft))] : [])
              .child(cell(slide.pos, slide.pos).child(el)),
          )
          .children(slide.left.length ? [cut(index, slide.by)] : [])
          .children(
            slide.left.length && tinted
              ? [corners(`round-${key}`, room, room.high, lookOf(t).corner, ground, [false, true])]
              : [],
          )
      );
    };
    return {
      id: key,
      ...room,
      stage,
      // On its words and arrows too, since a press there moves the picture.
      over: (on, cx) => {
        if (on) {
          this.near = key;
          this.nearNth = nth;
        } else if (this.near === key) this.near = null;
        cx.notify();
      },
      foot: (words) => this.foot(t, key, words, { doc, group, index, nth, room, column, picture, marks }, cx),
    };
  }
  // The words of the one that shows, the arrows with which one it is, and the small ones, from one edge of the picture to the other. It's as
  // tall as the longest words need, and the room over it as the tallest picture, so an arrow stays under the pointer from press to press.
  foot(t, key, words, { doc, group, index, nth, room, column, picture, marks, covered = false }, cx) {
    const { all } = group,
      said = all.map((i) => captionOf(doc.blocks, i, picture(i).size)),
      count = `${nth + 1} of ${all.length}`,
      turns = (n) => figuresPx(`${n} of ${all.length}`, TEXT) + 2 * (ARROW + TIGHT),
      most = turns(all.length);
    const sizes = all.map((i) => smallSize(picture(i).size)),
      starts = [0];
    for (const { wide } of sizes) starts.push(starts.at(-1) + wide + 2 * RING + TIGHT);
    const whole = starts.at(-1) - TIGHT,
      space =
        room.wide -
        most -
        3 * INSET - // As `wide` takes off beside the small ones.
        Math.min(WORDS, Math.ceil(Math.max(...said.map((one) => (one ? textPx(one, TEXT) * 1.05 : 0))))),
      strip = whole <= space ? whole : space >= 3 * (MOST / 1.5) ? space : 0;
    // It moves only as far as brings the one after or before in, so the small ones stay under the pointer as long as they can.
    const from = starts[Math.max(0, nth - 1)],
      to = starts[Math.min(all.length, nth + 2)] - TIGHT,
      start = Math.min(Math.max(0, whole - strip), Math.max(Math.min(this.starts.get(key) ?? 0, from), to - strip));
    if (strip) this.starts.set(key, start);
    // With no small ones to be on, what's marked on another picture shows beside the arrows, which always have the room for it.
    const others = strip ? [] : all.filter((_i, k) => k !== nth).map(marks),
      counted = turns((this.near === key ? this.nearNth : nth) + 1),
      mark = others.some(({ comment }) => comment)
        ? svg("mods/tc-docs/message-square-fill.svg").size(12).text_color(t.foreground)
        : others.some(({ fresh }) => fresh)
          ? unreadDot(t)
          : null;
    // In a narrow page the words would stand in a column of a word or two, with a long word under the arrows. So they go below those, as wide as the picture.
    const beside = room.wide - most - (strip ? strip + INSET : MARK) - 2 * INSET,
      isBelow = beside < BESIDE_LEAST && said.some(Boolean),
      wide = Math.min(column, isBelow ? room.wide : beside),
      lines = Math.max(1, ...said.map((one) => (one ? Math.ceil((textPx(one, TEXT) * 1.05) / wide) : 1))),
      row = strip ? SMALL + 2 * RING : ARROW;
    const named = (i) => (isVideo(doc.blocks[i]?.src) ? "video" : "image");
    const arrow = (by, id, tip) =>
      iconButton(
        `${id}-${key}`,
        `mods/tc-docs/arrow-${by < 0 ? "left" : "right"}.svg`,
        nth + by in all,
        t,
        (cx) => this.step(doc, index, by, cx),
        tip,
      ).size(ARROW);
    const small = (i, k) => {
      const { path, size, clip } = picture(i),
        { wide, high } = sizes[k],
        copy = this.smallOf(path, size, cx),
        on = k === nth,
        { comment, fresh } = marks(i);
      const id = `group-to-${key}-${k}`,
        says = said[k] ?? `${clip ? "Video" : "Image"} ${k + 1}`;
      return h_flex()
        .id(id)
        .absolute()
        .top(0)
        .left(starts[k])
        .w(wide + 2 * RING)
        .h(SMALL + 2 * RING)
        .items_center()
        .justify_center()
        .cursor_pointer()
        .accessibility_label(says)
        .on_click((_e, cx) => this.go(doc, group, i, cx))
        .child(
          div()
            .relative()
            .flex_none()
            .p(1)
            .rounded(lookOf(t).corner)
            .border(2)
            .border_color(on ? t.foreground : "#00000000")
            .hover((s) => (on ? s : s.border_color(t.dim)))
            .child(
              // At its full colors, since the light is often what they differ in, with an edge so a dark one doesn't run into the page.
              div()
                .rounded(lookOf(t).corner - 3)
                .border_1()
                .border_color(t.border)
                .bg(t.selected)
                .child((copy ? image(copy).rounded(lookOf(t).corner - 4) : div()).w(wide - 2).h(high - 2)),
            )
            .children(clip ? [clipLength(clip, wide, lookOf(t).corner - 3, -1)] : [])
            .children(
              comment ? [badge(t, svg("mods/tc-docs/message-square-fill.svg").size(10).text_color(t.foreground))] : [],
            )
            .children(
              fresh
                ? [
                    ringedDot(div().absolute().top(-1).right(-1), 8, {
                      width: 1,
                      line: t.background,
                      fill: t.unread,
                    }),
                  ]
                : [],
            ),
        );
    };
    // The row is as tall without them, and they were most of what a group took: on a busy computer each draw that measured one of 18 was cut off,
    // and the next tried it again (2026-12-27). Their copies are asked for here all the same, to be there by the time they show.
    if (this.measures && strip) for (const i of all) this.smallOf(picture(i).path, picture(i).size, cx);
    const foot = h_flex()
      .id(`foot-${key}`)
      .w(room.wide)
      .h(isBelow ? row + lines * LINE : Math.max(row, lines * LINE))
      .mt(UNDER)
      .items_start()
      .justify_end()
      .relative()
      .cursor_default()
      .child(
        div()
          .when(isBelow, (el) => el.absolute().left(0).top(row))
          .when(
            !isBelow,
            (el) =>
              el
                .flex_1()
                .min_w(0)
                .pt(Math.max(0, Math.floor((row - lines * LINE) / 2))), // One line is level with the count.
          )
          .text_size(TEXT)
          .line_height(`${LINE}px`)
          .children(words ? [div().w(wide).child(pretty(words))] : []),
      );
    if (covered) return foot;
    return foot.child(
      h_flex()
        .h(row)
        .flex_none()
        .gap(INSET)
        .items_center()
        .text_size(TEXT)
        .text_color(t.dim)
        .child(
          h_flex()
            .w(counted + (mark ? MARK : 0))
            .h(row)
            .flex_none()
            .items_center()
            .justify_end()
            .gap(TIGHT)
            .children(mark ? [div().mr(4).child(mark)] : [])
            .child(arrow(-1, "group-prev", `Previous ${named(all[nth - 1])}`))
            .child(div().flex_1().flex().justify_center().child(figures(count, TEXT)))
            .child(arrow(1, "group-next", `Next ${named(all[nth + 1])}`)),
        )
        .children(
          strip
            ? [
                div()
                  .id(`strip-${key}`)
                  .relative()
                  .w(strip)
                  .h(SMALL + 2 * RING)
                  .overflow_hidden()
                  .child(
                    div()
                      .id(`strip-track-${key}`)
                      .absolute()
                      .top(0)
                      .left(-start)
                      .transition("left", isStill() ? HELD : GOES)
                      .children(all.map(small)),
                  ),
              ]
            : [],
        ),
    );
  }
  // Over a comment on one of them, which says whose it is and goes there. It's as tall either way, so nothing moves.
  label(t, doc, group, { of, c, box }) {
    const nth = group.all.indexOf(of),
      words = group.sides
        ? `On “${group.sides[nth]}”`
        : `On ${isVideo(doc.blocks[of].src) ? "video" : "image"} ${nth + 1} of ${group.all.length}`;
    return h_flex()
      .h(20)
      .items_center()
      .child(
        this.shown(doc, group) === of
          ? div().text_size(TEXT).text_color(t.dim).child(words)
          : div()
              .id(`group-comment-${box ? "box" : c.id}`)
              .map(lightsWords(t, `group-comment-${box ? "box" : c.id}`))
              .text_size(TEXT)
              .map(textStyle.label)
              .text_color(t.muted)
              .hover((s) => s.text_color(t.foreground))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.go(doc, group, of, cx);
              })
              .child(words),
      );
  }
}
const badge = (t, icon) =>
  h_flex()
    .absolute()
    .bottom(-1)
    .right(-1)
    .size(16)
    .items_center()
    .justify_center()
    .rounded(5)
    .bg(t.background)
    .child(icon);
