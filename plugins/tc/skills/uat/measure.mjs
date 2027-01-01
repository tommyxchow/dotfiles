#!/usr/bin/env node
// Measures a web page as it's drawn, so nobody has to see a crooked edge to find it.
//
//   node measure.mjs http://localhost:3000 [another page] [--out folder] [--widths 390,1920,3840]
//
// It opens the page in a headless Chrome of its own at phone, half and full width of a 4K screen, light and dark, and says what's off: edges and
// middles that nearly line up, uneven room, things too near each other, words cut off, a page that scrolls sideways or past its end, and what
// moves while it loads. That's "to fix", and it exits with 1. "To look at" fails nothing: room that looks like too much, distances off the
// project's steps, a part that differs from the others like it, and a control that shows nothing when it's pointed at or reached by the keyboard.
// Each has its number on a picture, but for a part that differs, which has its place. It exits with 2 when it couldn't measure. Nothing leaves this computer, except what the page loads for itself.
//
// A page that needs a sign-in or a press first: import `measure` and give it `ready`, which gets the tab and brings it there.
//
// What's meant gets a line saying why, in `measure.json` at the project's root, with its own steps if it has some:
//   { "steps": [4, 8, 12, 16, 24, 32, 48], "meant": [{ "kind": "edge", "at": "Tommy Chow", "why": "hangs out into the margin" }] }
// `kind` is the word in front of a finding, and `at` a part of its name or its place.
//
// A near miss is a fault and a clear difference is a choice, so only what's a few px off is named. That idea is from uilint, by aselhid (MIT).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, utimesSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as rest } from "node:timers/promises";
import { gather, holdStill, inkIn, looksOf, mark, scrollThrough, untilStill, watchMoves } from "./measure-page.js";
import { isMain, launchChrome } from "./walk.mjs";
import { toolPng } from "./picture.mjs";

// Tommy's 4K at a scale of 1, whole and split down its middle, and a phone, whose px are drawn finer.
const SIZES = [
  { name: "phone", width: 390, height: 844, scale: 2, phone: true },
  { name: "half", width: 1920, height: 2160, scale: 1 },
  { name: "full", width: 3840, height: 2160, scale: 1 },
];
const TALLEST = 8000; // How far down a picture goes.
const SPOTS = 16; // How many folders of pictures nobody asked to keep there are at most.

const EDGE = [1.25, 6], // Less can't be seen, or is how a letter falls on whole px. More is a step somebody chose.
  MIDDLE = [1.5, 6],
  LINE = 3, // This many on one edge make it a line.
  SAME = 0.75,
  TOUCH = 2.5,
  FLAT = 64; // A box this tall at most holds one line, like a button.

// ---------- what's off, from what's drawn. Pure, and tested in measure.test.mjs ----------

const px = (n) => `${Math.round(Math.abs(n) * 2) / 2}px`;
const within = (d, [least, most]) => d > least && d <= most;
const over = (a, b) => Math.min(a.b, b.b) - Math.max(a.t, b.t);
const across = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l);
// How far apart two places are, where each may be a stretch the eye takes as one.
const between = ([a, b], [c, d]) => Math.max(0, c - b, a - d);
const side = (values) => [Math.min(...values), Math.max(...values)];

const inkOf = (one) => one.ink ?? one.rect;
const leftOf = (one) =>
  one.kind === "text" ? side([one.rect.l, one.rect.l + one.before]) : [inkOf(one).l, inkOf(one).l];
const rightOf = (one) =>
  one.kind === "text" ? side([one.rect.r, one.rect.r - one.after]) : [inkOf(one).r, inkOf(one).r];
const topOf = (one) => (one.kind === "text" ? one.top : inkOf(one).t);
const endOf = (one) => (one.kind === "text" ? one.end : inkOf(one).b);
const middleOf = (r) => (r.t + r.b) / 2;
const midsOf = (one) => (one.kind === "text" ? side(one.mids) : side([middleOf(inkOf(one)), middleOf(inkOf(one))]));
const drawnBox = (one) => ({ l: leftOf(one)[1], r: rightOf(one)[0], t: topOf(one), b: endOf(one) });

// The value most of them share, and how many do.
function usual(values, near = SAME) {
  let best = { value: 0, count: 0 };
  for (const value of values) {
    const count = values.filter((v) => Math.abs(v - value) <= near).length;
    if (count > best.count) best = { value, count };
  }
  return best;
}

// How far apart two sides are. Words of about one size are held to where they start, and others to the letters too, since a big one starts further in.
const apart = (at, left, a, b) =>
  a.kind === "text" && b.kind === "text" && Math.max(a.size, b.size) < Math.min(a.size, b.size) * 1.25
    ? Math.abs(left ? a.rect.l - b.rect.l : a.rect.r - b.rect.r)
    : between(at(a), at(b));

function* edgesOff(items) {
  const scopes = Map.groupBy(
    items.filter((one) => !one.code && !one.placed && !one.cover && !one.full),
    (one) => `${one.set}:${one.up < 0 ? "page" : `${Math.round(one.around.l)},${Math.round(one.around.r)}`}`,
  );
  for (const all of scopes.values())
    for (const [where, at, word] of [
      ["left", leftOf, "starts"],
      ["right", rightOf, "ends"],
    ]) {
      const left = where === "left";
      // Only what has a clear side there stands on a line: in the middle of a row it's where the words before it end.
      const free = all.filter((one) => {
        if (one.kind === "text" && one.side === "center") return false;
        const beside = all.filter((o) => o !== one && over(o.rect, one.rect) > 2);
        const gaps = (l) =>
          beside.map((o) => (l ? one.rect.l - o.rect.r : o.rect.l - one.rect.r)).filter((g) => g > -1);
        if (gaps(left).some((g) => g < 20)) return false;
        // Words end where they end, unless something puts them against the right.
        return left
          ? one.side !== "right"
          : one.kind !== "text" || one.side === "right" || Math.min(...gaps(true)) < 1e4;
      });
      for (const one of free) {
        const near = free.filter(
          (o) => o !== one && Math.abs(o.rect.t - one.rect.t) < 600 && over(o.rect, one.rect) <= 2,
        );
        // In the middle under one another, their sides are wherever their widths put them.
        const center = (o) => (o.rect.l + o.rect.r) / 2;
        if (
          near.filter((o) => Math.abs(center(o) - center(one)) <= SAME && Math.abs(o.rect.l - one.rect.l) > SAME)
            .length > 1
        )
          continue;
        const own = near.filter((o) => apart(at, left, o, one) <= SAME).length;
        const off = near.filter((o) => within(apart(at, left, o, one), EDGE));
        const line = usual(off.map((o) => at(o)[left ? 0 : 1]));
        if (line.count < LINE || own * 3 >= line.count) continue;
        const its = off.find((o) => at(o)[left ? 0 : 1] === line.value),
          by = apart(at, left, one, its) * Math.sign(at(one)[left ? 0 : 1] - line.value);
        if (!within(Math.abs(by), EDGE)) continue;
        yield {
          kind: "edge",
          fix: true,
          one,
          by,
          says: `${word} ${px(by)} ${by > 0 ? "right" : "left"} of the line ${line.count} others are on`,
        };
      }
    }
  // A column down rows that are made alike.
  for (const alike of Map.groupBy(
    items.filter((one) => !one.code && !one.placed),
    (one) => `${one.set}:${one.like}`,
  ).values()) {
    if (alike.length < 4) continue;
    for (const [at, word] of [
      [(one) => one.rect.l, "starts"],
      [(one) => one.rect.r, "ends"],
    ]) {
      const { value, count } = usual(alike.map(at));
      if (count < alike.length * 0.6) continue;
      for (const one of alike) {
        const by = at(one) - value;
        if (within(Math.abs(by), EDGE))
          yield {
            kind: "edge",
            fix: true,
            one,
            by,
            says: `${word} ${px(by)} ${by > 0 ? "right" : "left"} of the ${count} others made like it`,
          };
      }
    }
  }
}

function* rowsOff(items) {
  for (const row of Map.groupBy(
    items.filter((one) => one.row && !one.placed && !one.cover),
    (one) => `${one.set}:${one.row}:${one.up}`,
  ).values()) {
    const line = row.toSorted((a, b) => a.rect.l - b.rect.l);
    for (const [i, a] of line.entries()) {
      const b = line[i + 1];
      if (!b) break;
      const gap = leftOf(b)[1] - rightOf(a)[0];
      if (gap > 40 || over(a.rect, b.rect) <= 0) continue;
      const words = a.kind === "text" || b.kind === "text";
      const drawing = a.kind === "media" || b.kind === "media";
      if (gap >= 0 && gap < TOUCH && words && drawing)
        yield {
          kind: "tight",
          fix: true,
          one: b,
          by: gap,
          says: `stands ${px(gap)} from ${a.name}`,
        };
      // One over another in this row is a block, which stands as a whole.
      const stacked = (one) =>
        row.some((o) => o !== one && across(o.rect, one.rect) > 1 && over(o.rect, one.rect) <= 2);
      if (
        gap < -1 ||
        stacked(a) ||
        stacked(b) ||
        [a, b].some((one) => one.kind !== "text" && one.rect.b - one.rect.t > FLAT)
      )
        continue;
      const mids = between(midsOf(a), midsOf(b));
      const ways = [
        mids,
        between(side([(topOf(a) + endOf(a)) / 2, midsOf(a)[0]]), side([(topOf(b) + endOf(b)) / 2, midsOf(b)[0]])),
      ];
      if (a.kind === "text" && b.kind === "text") ways.push(Math.abs(a.foot - b.foot));
      if (a.kind === b.kind) ways.push(Math.abs(topOf(a) - topOf(b)), Math.abs(endOf(a) - endOf(b)));
      const by = Math.min(...ways);
      if (!within(by, MIDDLE)) continue;
      const one = a.kind === "text" ? b : a,
        other = one === a ? b : a,
        low = midsOf(one)[0] > midsOf(other)[0];
      // Its square is in the middle and only its shape isn't, as with an arrow. That's for the eye.
      const square = one.kind === "media" && between([middleOf(one.rect), middleOf(one.rect)], midsOf(other)) <= 1;
      yield {
        kind: "middle",
        fix: !(square && by <= 2.5),
        one,
        by: low ? by : -by,
        says: `sits ${px(by)} ${low ? "lower" : "higher"} than ${other.name} beside it`,
      };
    }
  }
}

function* roomOff(items, boxes, page) {
  const inside = Map.groupBy(
    items.filter((one) => one.up >= 0 && !one.placed),
    (one) => one.up,
  );
  for (const [i, box] of boxes.entries()) {
    const kids = inside.get(i)?.filter((one) => one.set === box.set);
    if (!kids?.length || box.field || box.code || box.past > 1) continue;
    const { inner } = box,
      tall = inner.b - inner.t,
      wide = inner.r - inner.l;
    // In a row where one is picked and has a box, the others have the same room around their words.
    const roomy = (kid) => kid.ghost && kids.some((k) => k.kind === "box" && k.among === kid.ghost.among);
    const drawn = kids.map((kid) => (roomy(kid) ? kid.ghost.rect : drawnBox(kid)));
    const l = Math.min(...drawn.map((d) => d.l)) - inner.l,
      r = inner.r - Math.max(...drawn.map((d) => d.r)),
      t = Math.min(...drawn.map((d) => d.t)) - inner.t,
      b = inner.b - Math.max(...drawn.map((d) => d.b));
    for (const kid of kids)
      if (kid.kind === "text" && !kid.cut.x && !kid.cut.y) {
        const by = Math.max(
          rightOf(kid)[0] - box.rect.r,
          box.rect.l - leftOf(kid)[1],
          kid.end - box.rect.b,
          box.rect.t - kid.top,
        );
        if (by > 1) yield { kind: "cut", fix: true, one: kid, by, says: `runs ${px(by)} out of its box` };
      }
    if (Math.min(l, r, t, b) < 0) continue;
    if (tall <= FLAT) {
      const words = kids.filter((k) => k.kind === "text");
      const line = kids.every((k) => over(k.rect, kids[0].rect) > 0) && words.every((k) => k.lines === 1);
      if (!line) continue;
      const mids = words.length ? midsOf(words[0]) : [inner.t + (t + tall - b) / 2, inner.t + (t + tall - b) / 2];
      const up = between(mids, [middleOf(inner), middleOf(inner)]);
      if (within(up, [1.5, 8]))
        yield {
          kind: "middle",
          fix: true,
          one: box,
          by: up,
          says: `has what's in it ${px(up)} ${mids[0] > middleOf(inner) ? "low" : "high"}`,
        };
      const ends = kids.toSorted((a, c) => a.rect.l - c.rect.l);
      // Less room on an icon's side is how a button with one is balanced.
      const balanced = (l < r ? ends[0] : ends.at(-1)).kind === "media" && ends.length > 1 && Math.abs(l - r) <= 4;
      // A lone arrow or triangle stands where it looks centered, which is for the eye.
      if (within(Math.abs(l - r), [2.5, 8]) && (box.middle || Math.max(l, r) <= 24) && !balanced)
        yield {
          kind: "room",
          fix: ends.length > 1 || ends[0].kind !== "media",
          one: box,
          by: l - r,
          says: `has ${px(l)} at its left and ${px(r)} at its right`,
        };
      const near = Math.min(
        ...words.filter((k) => !roomy(k)).flatMap((k) => [leftOf(k)[1] - inner.l, inner.r - rightOf(k)[0]]),
      );
      if (wide > 24 && near < TOUCH)
        yield { kind: "tight", fix: true, one: box, by: near, says: `has its words ${px(near)} from its side` };
      continue;
    }
    const last = kids.toSorted((a, c) => rightOf(c)[1] - rightOf(a)[1])[0],
      start = kids.toSorted((a, c) => leftOf(a)[0] - leftOf(c)[0])[0];
    if (
      last.kind !== "text" &&
      start.kind !== "media" &&
      within(Math.abs(l - r), [1.5, 8]) &&
      !kids.some((k) => k.cover)
    )
      yield {
        kind: "room",
        fix: true,
        one: box,
        by: l - r,
        says: `has ${px(l)} at its left and ${px(r)} at its right`,
      };
    // Boxes in a row are as tall as the fullest of them, so only that one says how the room is.
    const beside = boxes
      .map((o, j) => ({ o, j }))
      .filter(
        ({ o }) =>
          o !== box &&
          o.like === box.like &&
          Math.abs(o.rect.t - box.rect.t) < 2 &&
          Math.abs(o.rect.b - box.rect.b) < 2,
      );
    const under = (j) => boxes[j].inner.b - Math.max(...(inside.get(j) ?? []).map((k) => endOf(k)), 0);
    if (beside.some(({ j }) => under(j) < b - 0.5)) continue;
    const roomT = Math.min(...kids.map((k) => (k.kind === "text" ? k.room.t : k.rect.t))) - inner.t,
      roomB = inner.b - Math.max(...kids.map((k) => (k.kind === "text" ? k.room.b : k.rect.b)));
    const by = t - b;
    if (within(Math.abs(by), [Math.max(3, Math.max(t, b) * 0.12), 20]) && Math.abs(roomT - roomB) > 2)
      yield { kind: "room", fix: true, one: box, by, says: `has ${px(t)} over what's in it and ${px(b)} under it` };
    // A panel is as tall as the window, whatever is in it.
    else if (Math.max(t, b) > Math.min(t, b) * 2 + 40 && !box.full && tall < page.height * 0.35)
      yield { kind: "empty", fix: false, one: box, by, says: `has ${px(t)} over what's in it and ${px(b)} under it` };
  }
}

// What a button with no box of its own holds, which shows once it's pointed at and beside the buttons next to it.
function* buttonsOff(items) {
  for (const one of items) {
    if (one.kind !== "media" || !one.small || !one.ghost) continue;
    const { rect } = one.ghost;
    if (
      rect.b - rect.t > FLAT ||
      items.some((o) => o !== one && o.ghost?.rect.l === rect.l && o.ghost.rect.t === rect.t)
    )
      continue;
    const by = middleOf(inkOf(one)) - middleOf(rect),
      square = middleOf(one.rect) - middleOf(rect);
    // A drawing a little off in its own square is how some arrows are balanced.
    if (within(Math.abs(by), MIDDLE) && (Math.abs(square) > 1 || Math.abs(by) > 2.5))
      yield { kind: "middle", fix: true, one, by, says: `sits ${px(by)} ${by > 0 ? "low" : "high"} in its button` };
  }
}

// What stands one after another and is made alike: the room between them, their sizes, and whether a group reads as one.
function* runsOff(runs, items) {
  for (const { sel, kids } of runs) {
    const down = kids.every((k, i) => !i || k.rect.t >= kids[i - 1].rect.b - 1),
      along = kids.every((k, i) => !i || k.rect.l >= kids[i - 1].rect.r - 1);
    // Rows that wrap have the room along each row, and none where one ends.
    const wraps = !down && !along;
    const gaps = kids.slice(1).map((k, i) => {
      if (down) return k.rect.t - kids[i].rect.b;
      return over(k.rect, kids[i].rect) > 0 && k.rect.l >= kids[i].rect.r - 1 ? k.rect.l - kids[i].rect.r : null;
    });
    const { value, count } = usual(
      gaps.filter((gap) => gap !== null),
      0.5,
    );
    const at = (kid) => ({ name: kid.name, sel, rect: kid.rect, like: sel });
    if (count >= 2 && count >= gaps.filter((gap) => gap !== null).length * 0.6)
      for (const [i, gap] of gaps.entries())
        if (gap !== null && within(Math.abs(gap - value), [SAME, Math.min(8, Math.max(4, value * 0.35))]))
          yield {
            kind: "gap",
            fix: true,
            one: at(kids[i + 1]),
            by: gap - value,
            says: `stands ${px(gap)} from the one before it, and the others are ${px(value)} apart`,
          };
    if (along && !wraps)
      for (const [word, of] of [
        ["tall", (k) => k.rect.b - k.rect.t],
        ["wide", (k) => k.rect.r - k.rect.l],
      ]) {
        const most = usual(kids.map(of), 0.5);
        // A button is as wide as its words, so only wide ones made to match are held to it.
        if (
          most.count < kids.length * 0.6 ||
          most.value < 16 ||
          (word === "wide" && (most.count < 3 || most.value < 80))
        )
          continue;
        for (const kid of kids)
          if (within(Math.abs(of(kid) - most.value), [SAME, 6]))
            yield {
              kind: "size",
              fix: true,
              one: at(kid),
              by: of(kid) - most.value,
              says: `is ${px(of(kid))} ${word}, and the ${most.count} others like it ${px(most.value)}`,
            };
      }
    if (!down || kids.some((k) => k.line)) continue;
    const rows = kids.map((kid) => {
      const mine = items.filter(
        (o) =>
          !o.placed &&
          !o.cover &&
          middleOf(o.rect) > kid.rect.t &&
          middleOf(o.rect) < kid.rect.b &&
          across(o.rect, kid.rect) > 0,
      );
      // In a box of its own it's a group whatever the room is.
      if (
        mine.some((o) => o.kind === "box" && Math.abs(o.rect.t - kid.rect.t) < 2 && Math.abs(o.rect.b - kid.rect.b) < 2)
      )
        return [];
      const lines = [];
      for (const { t, b } of mine.map(drawnBox).toSorted((a, c) => a.t - c.t)) {
        const line = lines.at(-1);
        if (line && t < line.b) line.b = Math.max(line.b, b);
        else lines.push({ t, b });
      }
      return lines;
    });
    for (const [i, a] of rows.entries()) {
      const b = rows[i + 1];
      if (!b || a.length < 2 || !b.length) continue;
      const own = Math.max(...a.slice(1).map((line, j) => line.t - a[j].b)),
        next = b[0].t - a.at(-1).b;
      if (next > own + 1) continue;
      yield {
        kind: "group",
        fix: false,
        one: at(kids[i + 1]),
        by: next,
        says: `stands ${px(next)} from the one before it, and its own parts are ${px(own)} apart, so they don't read as groups`,
      };
      break;
    }
  }
}

function* wordsOff(items, boxes) {
  const words = items.filter((one) => one.kind === "text").toSorted((a, b) => a.top - b.top);
  for (const [i, one] of words.entries()) {
    const by = Math.max(one.cut.x, one.cut.y);
    if (by > 1)
      yield {
        kind: "cut",
        fix: true,
        one,
        by,
        says: `is cut off by ${px(by)} at its ${one.cut.x >= one.cut.y ? "side" : "top or foot"}`,
      };
    for (let j = i + 1; j < words.length && words[j].top < one.end; j++) {
      const other = words[j];
      if (other.layer !== one.layer) continue;
      const [a, b] = [drawnBox(one), drawnBox(other)];
      if (across(a, b) > 4 && over(a, b) > Math.min(one.size, other.size) * 0.4)
        yield { kind: "cut", fix: true, one: other, by: across(a, b), says: `is drawn over ${one.name}` };
    }
  }
  for (const one of items)
    // What's in a button that's cut off is cut off with it.
    if (one.past > 1 && (one.small || one.control) && !one.placed && !(boxes[one.up]?.past > 1))
      yield { kind: "cut", fix: true, one, by: one.past, says: `is cut off by ${px(one.past)}` };
}

function* pageOff({ page, moved, empty, items }) {
  const whole = {
    name: "the page",
    sel: "page",
    rect: { l: 0, t: 0, r: page.width, b: Math.min(page.height, page.long) },
  };
  if (page.wide > page.width + 1) {
    const out = items.filter((one) => one.rect.r > page.width + 1).toSorted((a, b) => b.rect.r - a.rect.r)[0];
    yield {
      kind: "scroll",
      fix: true,
      one: out ? { ...out, like: "page" } : whole,
      by: page.wide - page.width,
      says: `${out ? "makes the page scroll" : "scrolls"} ${px(page.wide - page.width)} sideways`,
    };
  }
  const spare = page.long - page.height,
    last = Math.max(0, ...items.filter((one) => !(one.cover && one.placed)).map((one) => one.rect.b));
  if (spare > 1 && last > 0 && last + page.foot <= page.height)
    yield { kind: "scroll", fix: true, one: whole, by: spare, says: `scrolls ${px(spare)} with nothing more to see` };
  else if (page.long - last - page.foot > Math.max(160, page.height * 0.2) && spare > 1)
    yield {
      kind: "empty",
      fix: false,
      one: whole,
      by: page.long - last,
      says: `goes on for ${px(page.long - last)} under the last thing on it`,
    };
  // What moves pushes the rest along, so the farthest one stands for them all.
  for (const { name, by, rect } of moved.toSorted((a, b) => b.by - a.by))
    yield {
      kind: "moves",
      fix: true,
      one: { name, sel: name, like: "page", rect },
      by,
      says: `moves ${px(by)} while the page loads`,
    };
  // One with a drawing behind it, like a view into a 3D scene, isn't empty.
  const behind = ({ rect }) =>
    items.some((o) => o.kind === "media" && across(o.rect, rect) > 24 && over(o.rect, rect) > (rect.b - rect.t) / 2);
  for (const one of empty.filter((one) => !behind(one)))
    yield {
      kind: "empty",
      fix: false,
      one,
      by: one.rect.b - one.rect.t,
      says: `keeps ${px(one.rect.b - one.rect.t)} of room with nothing in it`,
    };
  // Room between two things that's far more than any other on the page.
  const lines = [];
  for (const { rect } of items.filter((one) => !one.cover && !one.full).toSorted((a, b) => a.rect.t - b.rect.t)) {
    const line = lines.at(-1);
    if (line && rect.t <= line.b) line.b = Math.max(line.b, rect.b);
    else lines.push({ ...rect });
  }
  const gaps = lines.slice(1).map((line, i) => ({ by: line.t - lines[i].b, t: lines[i].b, b: line.t }));
  const [most, second] = gaps.toSorted((a, b) => b.by - a.by);
  if (most && most.by > 200 && most.by > (second?.by ?? 0) * 2)
    yield {
      kind: "empty",
      fix: false,
      one: {
        ...whole,
        name: "a stretch of the page",
        sel: `page at ${Math.round(most.t)}`,
        rect: { l: 0, r: page.width, t: most.t, b: most.b },
      },
      by: most.by,
      says: `has nothing in it for ${px(most.by)}, and the next widest is ${px(second?.by ?? 0)}`,
    };
}

function* stepsOff({ spaces, page }, steps) {
  const uses = Map.groupBy(spaces, ([, value]) => value);
  const often = [...uses].filter(([, all]) => all.length >= 8).map(([value]) => value);
  const isOn = steps
    ? (v) => steps.some((step) => Math.abs(step - v) < 0.5)
    : page.unit
      ? (v) => Math.abs(v / (page.unit / 2) - Math.round(v / (page.unit / 2))) < 0.05
      : // With no steps named, what's used all over the page is its steps, and one a little off those is odd.
        (v) => !often.some((step) => within(Math.abs(step - v), [0, 3]));
  const near = (v) =>
    (steps ?? (page.unit ? [Math.round(v / page.unit) * page.unit] : often)).toSorted(
      (a, b) => Math.abs(a - v) - Math.abs(b - v),
    )[0];
  for (const [value, all] of uses) {
    // A value that isn't a round number is worked out from the page's width, and isn't a step.
    if (!Number.isInteger(value * 2) || isOn(value) || (!steps && all.length > 7)) continue;
    const [side, , sel] = all[0];
    yield {
      kind: "step",
      fix: false,
      one: { name: `${side} ${px(value)}`, sel, like: `${value}` },
      by: value,
      says: `is off the steps, the nearest is ${px(near(value))}, used ${all.length === 1 ? "once" : `${all.length} times`}`,
    };
  }
}

// What's off on one page, once for each thing made alike.
export function findOff(seen, { steps } = {}) {
  const boxes = seen.items.filter((one) => one.kind === "box");
  const items = seen.items.map((one) => ({ ...one, around: boxes[one.up]?.inner }));
  const found = new Map();
  for (const each of [
    ...edgesOff(items),
    ...rowsOff(items),
    ...buttonsOff(items),
    ...roomOff(items, boxes, seen.page),
    ...runsOff(seen.runs, items),
    ...wordsOff(items, boxes),
    ...pageOff({ ...seen, items }),
    ...stepsOff(seen, steps),
  ]) {
    const { one, ...rest } = each;
    const by = ["cut", "moves"].includes(each.kind) ? "" : Math.sign(each.by) * Math.round(Math.abs(each.by));
    const key = [each.kind, one.like ?? one.sel, by, each.fix].join("|");
    const had = found.get(key);
    if (!had)
      found.set(key, {
        ...rest,
        name: one.name,
        near: one.near,
        sel: one.sel,
        rects: one.rect ? [one.rect] : [],
        alike: new Set([one.sel]),
      });
    else if (!had.alike.has(one.sel)) {
      had.alike.add(one.sel);
      if (one.rect && had.rects.length < 8) had.rects.push(one.rect);
    }
  }
  return [...found.values()].map(({ alike, ...one }) => ({ ...one, count: alike.size }));
}

// The same kind of part on all the pages, at one size: one that's nearly like the rest is named beside them.
export function partsOff(pages) {
  const found = [];
  const all = pages.flatMap(({ url, controls }) =>
    controls.filter((c) => (c.boxed || c.kind === "field") && !c.inline).map((c) => ({ ...c, url })),
  );
  for (const [kind, parts] of Map.groupBy(all, (c) => c.kind))
    for (const [word, of] of [
      ["tall", (c) => c.rect.b - c.rect.t],
      ["at its corner", (c) => c.round],
      ["in its letters", (c) => (c.kind === "icon button" ? 0 : c.size)],
    ]) {
      const { value, count } = usual(parts.map(of), 0.5);
      if (parts.length < 4 || count < parts.length * 0.6 || !value) continue;
      for (const [by, odd] of Map.groupBy(parts, (c) => Math.round((of(c) - value) * 2) / 2))
        if (within(Math.abs(by), [SAME, Math.max(3, value * 0.2)]))
          found.push({
            kind: "part",
            fix: false,
            name: odd[0].name,
            sel: odd[0].sel,
            url: odd[0].url,
            by,
            rects: odd
              .filter((c) => c.url === odd[0].url)
              .slice(0, 8)
              .map((c) => c.rect),
            count: odd.length,
            says: `is ${px(of(odd[0]))} ${word}, and ${count} of ${parts.length} ${kind}s are ${px(value)}`,
          });
    }
  return found;
}

const isMeant = (one, { kind, at }) => kind === one.kind && (one.name.includes(at) || one.sel.includes(at));

// The project's own steps and what it means, from the folder this runs in or one over it, up to the project's root.
export function projectSays(from = process.cwd()) {
  for (let dir = path.resolve(from); ; dir = path.dirname(dir)) {
    const file = path.join(dir, "measure.json");
    if (existsSync(file)) {
      const { steps, meant = [] } = JSON.parse(readFileSync(file, "utf8"));
      const bare = meant.find((one) => !one.why?.trim() || !one.kind || !one.at?.trim());
      if (bare)
        throw new Error(
          `${file}: each line of "meant" needs a kind, an at and a why, and ${JSON.stringify(bare)} doesn't have them`,
        );
      return { file, steps, meant };
    }
    if (existsSync(path.join(dir, ".git")) || dir === path.dirname(dir)) return { meant: [] };
  }
}

// ---------- the browser ----------

const run = (cdp, fn, ...args) => cdp.evaluate(`(${fn})(${args.map((a) => JSON.stringify(a)).join(",")})`, 60_000);

async function open(cdp, url, size) {
  const { width, height, scale, phone } = size;
  let status = 0,
    busy = 0,
    quiet = Date.now();
  const document = new Set();
  cdp.on("Network.requestWillBeSent", ({ requestId, type }) => {
    if (type === "Document") document.add(requestId);
    busy++;
    quiet = Date.now();
  });
  cdp.on("Network.responseReceived", ({ requestId, response, type }) => {
    if (type === "Document" && document.has(requestId) && !status) status = response.status;
  });
  for (const done of ["Network.loadingFinished", "Network.loadingFailed"])
    cdp.on(done, () => {
      busy = Math.max(0, busy - 1);
      quiet = Date.now();
    });
  for (const domain of ["Page", "Network", "Runtime", "DOM", "CSS"]) await cdp.send(`${domain}.enable`);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: Boolean(phone),
  });
  // Or a tab behind the others draws no frames, and what a page puts in with one never comes.
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  if (phone) await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  // A first visit on an ordinary connection, or fonts and pictures are there at once and nothing is seen to move.
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 60,
    downloadThroughput: 4e6,
    uploadThroughput: 4e6,
  });
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${watchMoves})()` });
  const loaded = cdp.once("Page.loadEventFired");
  const { errorText } = await cdp.send("Page.navigate", { url }, 60_000);
  if (errorText) throw new Error(`couldn't open ${url}: ${errorText}`);
  // Ended with the wait, or the command would stay open for all of it.
  const late = new AbortController();
  await Promise.race([loaded, rest(30_000, null, { signal: late.signal }).catch(() => {})]);
  late.abort();
  const until = Date.now() + 10_000;
  while (Date.now() < until && (busy > 0 || Date.now() - quiet < 500)) await rest(100);
  if (status >= 400) throw new Error(`${url} answered ${status}`);
  await cdp.evaluate("document.fonts.ready.then(() => true)");
  await run(cdp, untilStill);
  await cdp.evaluate("globalThis.__measureLoaded?.()");
}

// One picture at a time, with its tab in front: one behind the others can wait for a frame that never comes.
let front = Promise.resolve();
function shoot(cdp, { width }, long) {
  const clip = { x: 0, y: 0, width, height: Math.min(long, TALLEST), scale: 1 };
  const taken = front.then(async () => {
    await cdp.send("Page.bringToFront");
    const { data } = await cdp.send(
      "Page.captureScreenshot",
      { format: "png", captureBeyondViewport: true, clip },
      20_000,
    );
    return data;
  });
  front = taken.catch(() => {});
  return taken;
}

// Each kind of control pointed at and reached by the keyboard. One that looks the same is named, and one that changes size.
async function pressesOff(cdp, controls) {
  const found = [];
  const kinds = [
    ...Map.groupBy(
      controls.filter((c) => !c.off),
      (c) => c.like,
    ).values(),
  ].slice(0, 12);
  await cdp.send("DOM.getDocument", { depth: 0 });
  for (const alike of kinds) {
    const [one] = alike;
    const { result } = await cdp.send("Runtime.evaluate", {
      expression: `document.querySelector(${JSON.stringify(one.sel)})`,
    });
    if (!result.objectId) continue;
    const { nodeId } = await cdp.send("DOM.requestNode", { objectId: result.objectId });
    const look = async (...forcedPseudoClasses) => {
      await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses });
      const { result: got } = await cdp.send("Runtime.callFunctionOn", {
        objectId: result.objectId,
        functionDeclaration: looksOf.toString(),
        returnByValue: true,
      });
      return got.value;
    };
    const still = await look(),
      hover = await look("hover"),
      focus = await look("focus", "focus-visible");
    await look();
    const say = (says) => {
      const had = found.find((each) => each.says === says);
      if (had) had.count += alike.length;
      else
        found.push({
          kind: "press",
          fix: false,
          name: one.name,
          sel: one.sel,
          by: 0,
          rects: [one.rect],
          count: alike.length,
          says,
        });
    };
    if (hover.look === still.look && one.kind !== "field") say("looks the same when it's pointed at");
    if (focus.look === still.look) say("shows nothing when the keyboard reaches it");
    if (Math.abs(hover.width - still.width) > SAME || Math.abs(hover.height - still.height) > SAME)
      say("changes size when it's pointed at");
  }
  return found;
}

const inTheme = (cdp, value) =>
  cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }] });

// One page at one size, light and then dark. It leaves its tab open, since the marks are drawn on it later.
async function lookAt(browser, url, size, { ready, last }) {
  const { id, cdp } = await browser.newPage();
  const looks = [];
  try {
    await open(cdp, url, size);
    await ready?.(cdp, size);
    await run(cdp, scrollThrough);
    let before;
    for (const theme of ["light", "dark"]) {
      await inTheme(cdp, theme);
      await rest(150);
      await run(cdp, holdStill);
      const seen = await run(cdp, gather);
      if (!seen.items.length) throw new Error(`${url} has nothing on it at ${size.width}px`);
      const data = await shoot(cdp, size, seen.page.long);
      if (data === before) continue;
      before = data;
      const small = seen.items.filter((one) => one.kind === "media" && one.small);
      const helper = await browser.newPage();
      const inks = await run(helper.cdp, inkIn, { data, spots: small.map((one) => one.rect), scale: size.scale });
      helper.cdp.close();
      await browser.closePage(helper.id);
      for (const [i, ink] of inks.entries()) if (ink) small[i].ink = ink;
      looks.push({ theme, seen, presses: last && theme === "light" ? await pressesOff(cdp, seen.controls) : [] });
    }
    return { id, cdp, size, looks };
  } catch (error) {
    return { id, cdp, size, looks, error };
  }
}

const slug = (url) =>
  url
    .replace(/^\w+:\/\//, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

// Measures each page and returns what's off on it. `ready(cdp, size)` runs once a page has loaded, to sign in, open a menu or scroll a list.
export async function measure(
  urls,
  { out, named = true, sizes = SIZES, ready, project = projectSays(), chrome, say = () => {} } = {},
) {
  const browser = chrome ?? (await launchChrome({ width: 1920, height: 1080 }));
  const pages = urls.map((url, i) => ({
    url,
    // With a code of the whole address, since two long ones can shorten to the same words.
    file: named ? `${slug(url)}-${createHash("sha256").update(url).digest("hex").slice(0, 6)}` : `${i + 1}`,
    found: [],
    meant: [],
    looks: 0,
    same: true,
  }));
  const used = new Set(),
    controls = new Map(sizes.map((size) => [size, []]));
  try {
    for (const page of pages) {
      // All sizes at once, each in a tab of its own, and then what they saw one after another, so the numbers come out the same each time.
      const tabs = await Promise.all(
        sizes.map((size) => lookAt(browser, page.url, size, { ready, last: size === sizes.at(-1) })),
      );
      // On a busy computer a heavy page can miss its time, so that size goes once more by itself.
      for (const [i, { id, cdp, size, error }] of tabs.entries())
        if (error && /no answer|closed/.test(error.message)) {
          cdp.close();
          await browser.closePage(id);
          tabs[i] = await lookAt(browser, page.url, size, { ready, last: size === sizes.at(-1) });
        }
      const broken = tabs.find((tab) => tab.error);
      try {
        if (broken) throw broken.error;
        for (const { size, cdp, looks } of tabs)
          for (const { theme, seen, presses } of looks) {
            page.looks++;
            if (theme === "dark") page.same = false;
            else controls.get(size).push({ page, url: page.url, controls: seen.controls });
            const off = findOff({ ...seen, moved: theme === "light" ? seen.moved : [] }, project);
            const where = `${size.name}${theme === "dark" ? " dark" : ""}`;
            const fresh = keep(page, [...off, ...presses], where, project, used);
            if (out && fresh.length) await picture(cdp, page, fresh, where, { out, size, theme, long: seen.page.long });
          }
      } finally {
        for (const { id, cdp } of tabs) {
          cdp.close();
          await browser.closePage(id);
        }
      }
      say(page.url);
    }
    for (const [size, drawn] of controls)
      for (const { page, url } of drawn)
        keep(
          page,
          partsOff(drawn).filter((one) => one.url === url),
          size.name,
          project,
          used,
        );
  } finally {
    if (!chrome) await browser.close();
  }
  return { pages, unused: project.meant.filter((one) => !used.has(one)) };
}

// Adds what one look found to the page's list, and returns what no look before it had.
function keep(page, off, where, project, used) {
  const fresh = [];
  for (const one of off) {
    const its = project.meant.find((each) => isMeant(one, each));
    if (its) used.add(its);
    const list = its ? page.meant : page.found;
    const had =
      list.find((o) => o.kind === one.kind && o.sel === one.sel && o.says === one.says) ??
      list.find((o) => o.kind === one.kind && o.sel === one.sel);
    if (had) {
      if (!had.where.includes(where)) had.where.push(where);
      continue;
    }
    const added = { ...one, where: [where], n: list.length + 1 };
    list.push(added);
    if (!its) fresh.push(added);
  }
  return fresh;
}

async function picture(cdp, page, fresh, where, { out, size, theme, long }) {
  const marks = fresh.flatMap(({ n, rects, fix }) => rects.map((rect) => ({ n, rect, fix })));
  if (!marks.length) return;
  await mkdir(out, { recursive: true });
  const file = path.join(out, `${page.file}-${where.replace(" ", "-")}.png`);
  await inTheme(cdp, theme);
  await run(cdp, mark, marks);
  await writeFile(file, toolPng(Buffer.from(await shoot(cdp, size, long), "base64"), "measure.mjs"));
  await run(cdp, () => document.getElementById("measure-marks")?.remove());
  for (const one of fresh) one.file = file;
}

// ---------- the command ----------

const MOST = 25; // Longer than this and nobody reads it.

export function tell({ pages, unused }) {
  const lines = [];
  for (const page of pages) {
    lines.push(page.url);
    for (const [title, all] of [
      ["to fix", page.found.filter((one) => one.fix)],
      ["to look at", page.found.filter((one) => !one.fix)],
    ]) {
      if (!all.length) continue;
      lines.push(`  ${all.length} ${title}`);
      for (const one of all.slice(0, MOST))
        lines.push(
          `  ${String(one.n).padStart(3)}. ${one.kind}: ${one.name}${one.near && !one.name.includes('"') ? ` by "${one.near}"` : ""} ${one.says}${one.count > 1 ? `, and ${one.count - 1} more like it` : ""} (${one.where.join(", ")}; ${one.sel})`,
        );
      if (all.length > MOST) lines.push(`       and ${all.length - MOST} more`);
    }
    if (!page.found.length) lines.push("  nothing off");
    if (page.meant.length) lines.push(`  ${page.meant.length} meant, as measure.json says`);
    if (page.same) lines.push("  it looks the same in light and dark");
    const files = [...new Set(page.found.map((one) => one.file).filter(Boolean))];
    if (files.length) lines.push(...files.map((file) => `  ${file}`));
  }
  for (const one of unused) lines.push(`nothing here matched measure.json's ${one.kind} at "${one.at}"`);
  return lines.join("\n");
}

// It deletes nothing, ever. What nobody asked to keep goes in one of a few folders, over what an older run left there, so it never piles up.
// One of those used longest ago, and by chance which, so two runs that start together seldom share one.
function spareSpot() {
  const spots = Array.from({ length: SPOTS }, (_, i) => path.join(os.tmpdir(), "measure-page", String(i)));
  const used = (spot) => statSync(spot, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  const spot = spots.toSorted((a, b) => used(a) - used(b))[Math.floor((Math.random() * SPOTS) / 2)];
  mkdirSync(spot, { recursive: true });
  utimesSync(spot, new Date(), new Date()); // Writing over a picture doesn't count as using its folder.
  return spot;
}

async function main(args) {
  const take = (name) => {
    const at = args.indexOf(name);
    return at < 0 ? undefined : args.splice(at, 2)[1];
  };
  const given = take("--out"),
    widths = take("--widths");
  if (!args.length || args.some((arg) => arg.startsWith("-"))) {
    console.error("usage: node measure.mjs <address> [another] [--out folder] [--widths 390,1920,3840]");
    return 2;
  }
  const urls = args.map((arg) => (/^\w+:\/\//.test(arg) ? arg : `http://${arg}`));
  const sizes = widths
    ?.split(",")
    .map(Number)
    .map(
      (width) =>
        SIZES.find((size) => size.width === width) ?? {
          name: `${width}px`,
          width,
          height: 1080,
          scale: 1,
          phone: width < 600,
        },
    );
  const out = path.resolve(given ?? spareSpot());
  const start = Date.now();
  const told = await measure(urls, { out, named: Boolean(given), ...(sizes && { sizes }) });
  console.log(tell(told));
  console.log(`measured in ${Math.round((Date.now() - start) / 1000)}s`);
  return told.pages.some((page) => page.found.some((one) => one.fix)) ? 1 : 0;
}

if (isMain(import.meta.url))
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (error) => {
      console.error(`measure.mjs: ${error.message}`);
      process.exitCode = 2;
    },
  );
