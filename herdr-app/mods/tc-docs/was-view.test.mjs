// What stands beside a doc's changes, and what they're called.
// Run: node --test herdr-app/mods/tc-docs/was-view.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { find, findAll, host, kids, loadMod, style, text, theme } from "../../test/fake-host.mjs";

const {
    Seen,
    cameFrom,
    gistOf,
    gistOfGone,
    goneMarks,
    gonePart,
    headsIn,
    isLong,
    kindOf,
    labelOf,
    marksIn,
    noteRoom,
    notes,
    shownAs,
    wovenWords,
  } = await loadMod("tc-docs/was-view.js"),
  { whatChanged, LOST } = await loadMod("tc-docs/was.js"),
  { live, liveCode, oldsIn } = await loadMod("tc-docs/woven.js"),
  { drawPiece } = await loadMod("../shared/page.js"),
  { Motion, setStill } = await import("../../shared/motion.js"),
  { dress } = await loadMod("../shared/look.js");
// Real colors, since a mark's are mixed from them.
const real = JSON.parse(readFileSync(new URL("../../themes/tidy-dark.json", import.meta.url), "utf8")),
  colors = { background: real.background, unread_wash: undefined, ...real.colors };
const t = dress(new Proxy(theme(), { get: (its, name) => (name in colors ? colors[name] : its[name]) })),
  p = (text, kind = "text") => ({ kind, text });

test("the margin has notes only where a few words fit on a line of it", () => {
  assert.equal(noteRoom(60), 0);
  assert.ok(noteRoom(170) >= 88);
  assert.equal(noteRoom(900), noteRoom(2000), "and never a column of its own");
});

const bare = (words) => words.replace(/[\u200a\u2060]/g, "");
// How the only piece of a doc shows what it said.
const as = (was, now, isChoice = false) => shownAs(whatChanged([was], [now]), 0, now, isChoice);
test("resting on either line reads just its removal, without changing what a selection means", () => {
  const { woven } = as(
      p("Pick **three** colors for the labels and seven icons for the cards."),
      p("Pick **four** colors for the labels and six icons for the cards."),
    ),
    motion = new Motion(),
    later = [],
    cx = { notify() {}, timer: { after: (_, run) => later.push(() => run(cx)) } },
    draw = () =>
      drawPiece(
        Object.assign(Object.create(t), { motion }),
        "p",
        [woven.block],
        0,
        { column: 300 },
        {
          marks: goneMarks(woven.olds),
          onLink() {},
          onSelect: (found) => (selection = live(found, woven.text)),
        },
      );
  let selection;
  draw();
  const [[key]] = motion.marks.wants;
  motion.marks.keep(
    key,
    [0, 0, 1].map((i, n) => ({
      ref: { i },
      x: 0,
      y: n * 26,
      width: 60,
      height: 26,
      first: n !== 1,
      last: n !== 0,
    })),
  );
  const marks = () => findAll(draw(), (el) => el.handlers?.on_hover),
    on = () => marks().map((el) => style(el, "opacity") === 0),
    rest = () => {
      while (later.length) later.shift()();
    };
  assert.equal(marks().length, 3);
  marks()[0].handlers.on_hover(true, cx);
  marks()[0].handlers.on_hover(false, cx);
  rest();
  assert.deepEqual(on(), [false, false, false]);
  marks()[1].handlers.on_hover(true, cx);
  assert.deepEqual(on(), [false, false, false]);
  rest();
  assert.deepEqual(on(), [true, true, false]);
  marks()[1].handlers.on_hover(false, cx);
  marks()[0].handlers.on_hover(true, cx);
  rest();
  assert.deepEqual(on(), [true, true, false]);
  const [words] = findAll(draw(), (el) => el.kind === "text_view");
  for (const word of ["three", "four", "seven", "six"]) {
    const start = words.arg.text.indexOf(word);
    words.handlers.on_selection_change({ text: word, range: { start, end: start + word.length } }, cx);
    assert.deepEqual(selection, { text: word, isOld: ["three", "seven"].includes(word) });
  }
  setStill(true);
  try {
    marks()[0].handlers.on_hover(false, cx);
    marks()[2].handlers.on_hover(true, cx);
    rest();
    assert.deepEqual(on(), [false, false, true]);
    marks()[2].handlers.on_hover(false, cx);
    rest();
    assert.deepEqual(on(), [false, false, false]);
  } finally {
    setStill(false);
  }
});
test("the strike is measured on the same link and code as the selectable words", () => {
  const motion = new Motion(),
    own = Object.assign(Object.create(t), { motion }),
    line = "- Bring the [guide](a.md) and `paper`.",
    draw = () => gonePart(own, "gone", [p(line)], { column: 640 });
  draw();
  const [[key, ask]] = motion.marks.wants;
  motion.marks.keep(key, [{ ref: { i: 0 }, x: 22, y: 0, width: 202, height: 26, first: true, last: true }]);
  const [words] = findAll(draw(), (el) => el.kind === "text_view");
  assert.equal(ask.source, words.arg.text);
  assert.equal(ask.source.replaceAll("\u00a0", " "), line);
});
test("two removals in a quote are measured separately inside its rule", () => {
  const { woven } = as(
      p("> Pick three colors for the labels and seven icons for the cards."),
      p("> Pick four colors for the labels and six icons for the cards."),
    ),
    motion = new Motion(),
    draw = () =>
      drawPiece(
        Object.assign(Object.create(t), { motion }),
        "quote",
        [woven.block],
        0,
        { column: 640 },
        {
          marks: goneMarks(woven.olds),
          onLink() {},
        },
      );
  draw();
  const [[key, ask]] = motion.marks.wants;
  assert.match(ask.source, /^Pick /);
  motion.marks.keep(
    key,
    [0, 1].map((i) => ({ ref: { i }, x: 37 + i * 200, y: 0, width: 40, height: 26, first: true, last: true })),
  );
  const hits = findAll(draw(), (el) => el.handlers?.on_hover);
  assert.equal(hits.length, 2);
  assert.equal(style(hits[0], "left"), 37 + 640 - ask.room);
});
test("the number's strike fades with the words of the item", () => {
  const motion = new Motion(),
    own = Object.assign(Object.create(t), { motion }),
    draw = () => gonePart(own, "gone", [p("1. Pick a date.")], { column: 640 });
  draw();
  const [[key]] = motion.marks.wants;
  motion.marks.keep(key, [{ ref: { i: 0 }, x: 22, y: 0, width: 90, height: 26, first: true, last: true }]);
  const hit = () => findAll(draw(), (el) => el.handlers?.on_hover)[0];
  assert.equal(findAll(hit(), (el) => style(el, "h") === 1).length, 2);
  const cx = { notify() {}, timer: { after: (_, run) => run(cx) } };
  hit().handlers.on_hover(true, cx);
  assert.equal(style(hit(), "opacity"), 0);
});
test("old words stand crossed out right before the new ones, and a selection leaves them out again", () => {
  const now = p("The ferry **doesn't** run on Sundays."),
    { woven, isOver } = as(p("The ferry **does** run on Sundays."), now);
  assert.equal(bare(woven.block.text), "The ferry ~~**does**~~ **doesn't** run on Sundays.");
  assert.deepEqual(
    [
      woven.olds.map(([a, b]) => woven.block.text.slice(a, b)),
      woven.parts.map(({ from, to }) => woven.block.text.slice(from, to)),
    ],
    [["**does**"], ["doesn't"]],
  );
  assert.equal(isOver, false);
  assert.deepEqual(live({ text: woven.block.text }, woven.block.text), { text: now.text, isOld: false });
  const quote = as(
    p("> Water early, before the sun is on the beds.\n>\n> Never at noon."),
    p("> Water early, before the sun is on the beds.\n>\n> Only after dark."),
  ).woven.block.text;
  assert.equal(
    bare(quote),
    "> Water early, before the sun is on the beds.\n>\n> ~~Never at noon.~~\n>\n> Only after dark.",
  );
});

test("a changed line of code has the old one over it, which a selection leaves out", () => {
  const now = p("```sh\ntrip add --nights 4\ntrip share\n```", "code"),
    { woven } = as(p("```sh\ntrip add --nights 3\ntrip share\n```", "code"), now);
  assert.deepEqual(bare(woven.block.text).split("\n").slice(1, 4), [
    "trip add --nights 3",
    "trip add --nights 4",
    "trip share",
  ]);
  assert.deepEqual(
    woven.lines.map(([a, b]) => woven.block.text.slice(a, b)),
    ["trip add --nights 3"],
  );
  assert.equal(liveCode({ text: woven.block.text }, woven.block.text).text, now.text);
});
test("a changed table identifies only removed cells, even with literal tildes and an author's own strike", () => {
  const cell = (words) => p(`| Item | Cost |\n| --- | --- |\n| ~~Retired~~ | ${words} |`, "table"),
    { woven } = as(cell("**Old** `~~`"), cell("New"));
  assert.deepEqual(
    woven.olds.map(([from, to]) => bare(woven.text.slice(from, to))),
    ["**Old** `~~`"],
  );
});
test("resting on Monday in the table leaves Blue crossed out, and the other way round", () => {
  const table = (day, color) =>
      p(
        `| Section | Before | After |\n| --- | --- | --- |\n| Header | ${day} | Friday |\n| Cards | Red | ${color} |`,
        "table",
      ),
    { woven } = as(table("Monday", "Blue"), table("Tuesday", "Green")),
    motion = new Motion(),
    cx = { notify() {}, timer: { after: (_, run) => run(cx) } },
    draw = () =>
      drawPiece(
        Object.assign(Object.create(t), { motion }),
        "table",
        [woven.block],
        0,
        { column: 640 },
        {
          marks: goneMarks(woven.olds),
          onLink() {},
          onSelect() {},
        },
      ),
    hits = () => findAll(draw(), (el) => el.handlers?.on_hover),
    words = () =>
      bare(findAll(draw(), (el) => el.kind === "text_view" && el.handlers?.on_selection_change)[0].arg.text);
  assert.equal(hits().length, 2);
  hits()[0].handlers.on_hover(true, cx);
  assert.match(words(), / Monday Tuesday .*~~Blue~~ Green/s);
  hits()[1].handlers.on_hover(true, cx);
  assert.match(words(), / ~~Monday~~ Tuesday .* Blue Green/s);
});

test("what takes no other words among its own has what it said over it, whole", () => {
  for (const [was, now] of [
    [p("Costs this year", "h2"), p("Costs next year", "h2")],
    [p("![The beds in June](a.png)", "image"), p("![The beds in July](a.png)", "image")],
    [p("Nothing like it, at all."), p("Seeds are sown indoors from February on.")],
  ])
    assert.equal(as(was, now).isOver || whatChanged([was], [now]).gone.size > 0, true, now.text);
  assert.equal(as(p("Costs", "h2"), p("Costs next year", "h2")).isOver, false, "nothing went");
  assert.equal(as(p("- **a. Yes.** It's quick.\n  - And cheap"), p("- **a. Yes.** It's quick."), true).isOver, true);
});

test("a choice has its old words in each of its parts", () => {
  const says = (text, words, was) => {
    const from = text.indexOf(words);
    return bare(wovenWords(text, [[from, from + words.length, "", { was, old: null }]]).text);
  };
  assert.equal(says("It costs $340 a month.", "$340", "$300"), "It costs ~~$300~~ $340 a month.");
  assert.equal(says("It costs a month.", "", "less"), "~~less~~ It costs a month.");
  const plain = [[0, 2, "", {}]];
  assert.deepEqual(wovenWords("As it was.", plain), { text: "As it was.", marks: plain });
});

test("Taken out and Before center on the first line of the selected reading font", (ctx) => {
  ctx.after(() => host.reset({}));
  for (const label of ["Taken out", "Before"]) {
    const tops = ["allo", "roboto", "literata", "merriweather"].map((font) => {
      host.reset({ layoutOptions: { reading_font: font } });
      const part = gonePart(t, "g", [p("One earlier line.")], { column: 640 }, { margin: 130, label });
      return style(kids(part)[0], "top");
    });
    assert.deepEqual(tops, [13, 13, 14, 14], label);
  }
});

test("a few pieces that went are there as they were, and more fold to a line that says how much", () => {
  const items = (n) => Array.from({ length: n }, (_, i) => p(`- **Item ${i + 1}** is here`)),
    drawn = (gone, open = false, margin = 130) =>
      gonePart(t, "g", gone, { column: 700 }, { margin, fold: { open, press() {} } });
  assert.match(text(drawn(items(2))), /^Taken out.*Item 1.*Item 2/s);
  assert.equal(find(drawn(items(2)), "g-gone-row"), null);
  assert.deepEqual(
    [isLong(items(4), 700), isLong(items(5), 700), isLong([p("Many words here. ".repeat(80))], 700)],
    [false, true, true],
  );
  assert.ok(find(drawn(items(20)), "g-gone-row"));
  assert.doesNotMatch(text(drawn(items(20))), /Item 2\b/);
  assert.match(text(drawn(items(20), true)), /Item 20/);
  assert.doesNotMatch(text(drawn(items(2), false, 0)), /Taken out/);
  assert.deepEqual(gistOfGone(items(20)), { text: "Item 1 is here", more: "and 19 more" });
  assert.equal(gistOfGone([p("Costs", "h2"), p("One."), p("Two.")]).more, "and 2 more under it");
  assert.equal(
    gistOfGone([p("Costs", "h2"), p("One."), p("Who", "h2"), p("Two.")]).more,
    "and 3 more, with 1 more heading",
  );
});

test("the margin says where a piece went, once for all that went together", () => {
  const [a, b, c, d] = ["One of them stands here.", "Another one goes on.", "The third is last.", "It ends."].map(
      (text) => p(text),
    ),
    now = [a, d, b, c],
    was = whatChanged([a, b, c, d], now),
    said = now.map((piece, i) => labelOf(was, i, piece)).filter(Boolean);
  assert.equal(said.length, 1);
  assert.match(said[0], /^Moved (up|down)$/);
});

const kind = (old, now) => {
  const was = whatChanged(old, now);
  for (const at of was.gone.keys()) was.pieces[Math.min(at, now.length - 1)] ??= LOST;
  return kindOf({ at: 0, end: now.length - 1 }, was.pieces, was);
};
test("a stop says what kind of change it is", () => {
  assert.equal(kind([p("Costs $4 now.")], [p("Costs $6 now.")]), "Reworded");
  assert.equal(kind([p("Costs more now.")], [p("Costs more, now.")]), "Small change");
  assert.equal(kind([p("Due 12/24.")], [p("Due 12/31.")]), "Date moved");
  assert.equal(kind([p("Never do it."), p("Costs more now.")], [p("Costs more, now.")]), "Taken out");
  assert.equal(kind([p("Never do it."), p("Costs $4 now.")], [p("Costs $6 now.")]), "Changed");
  assert.equal(kind([p("It goes on.")], [p("It goes on, with all of these words.")]), "Words added");
  assert.equal(kind([p("Stays."), p("Goes.")], [p("Stays.")]), "Taken out");
  assert.equal(kind([p("Stays.")], [p("Stays."), p("Comes.")]), "New");
  assert.equal(kind([p("Costs $4 now."), p("Goes.")], [p("Costs $6 now."), p("Brand new here.")]), "Changed");
  assert.equal(kind([p("- [ ] Book it")], [p("- [x] Book it")]), "Ticked");
  assert.equal(
    kind(
      [p("Here it is now."), p("There it goes."), p("Last.")],
      [p("There it goes."), p("Last."), p("Here it is now.")],
    ),
    "Moved",
  );
  assert.equal(kindOf({ at: 0, end: 0 }, [[[0, 3]]], undefined), "Changed", "with no old words to go by");
  assert.equal(kindOf({ at: 0, end: 0 }, [[]], undefined), "Changed", "nor is it known to be new then");
});

test("the card says a changed number before any other word", () => {
  const now = [p("The slowest one, for $65 a month."), p("As it was.")],
    was = whatChanged([p("The fastest one, for $40 a month."), p("As it was.")], now),
    { was: before, now: after } = gistOf({ at: 0, end: 0 }, now, was);
  assert.deepEqual([before, after], ["$40", "$65"]);
  assert.equal(gistOf({ at: 1, end: 1 }, now, was), null);
});

test("the card says a date that moved, after any number", () => {
  const says = (was, now) => {
    const { was: before, now: after } = gistOf({ at: 0, end: 0 }, [p(now)], whatChanged([p(was)], [p(now)]));
    return [before, after];
  };
  assert.deepEqual(says("Due Friday at the desk.", "Due Monday at the desk."), ["Friday", "Monday"]);
  assert.deepEqual(says("Due Friday, and it costs $40.", "Due Monday, and it costs $65."), ["$40", "$65"]);
});

test("the card and the bar say it first when the advice moved to another choice", () => {
  const old = [p("- **1a. Nothing.** Recommended: it's quiet for 5 days."), p("- **1b. Mail them.** One more mail.")],
    now = [p("- **1a. Nothing.** It's quiet for 7 days."), p("- **1b. Mail them.** Recommended: one more mail.")],
    was = whatChanged(old, now),
    all = { at: 0, end: 1 };
  assert.deepEqual(gistOf(all, now, was), { of: "Recommended", was: "A", now: "B" });
  assert.deepEqual(gistOf({ at: 0, end: 0 }, now, was), { of: "Recommended", was: "A", now: "" });
  assert.equal(kindOf(all, was.pieces, was), "New advice");
});

test("a doc that's mostly new names its sections: new, gone and the same", () => {
  const now = [p("Kinds", "h2"), p("All of it."), p("Who", "h2"), p("The desk.")],
    was = whatChanged(
      [p("Today", "h2"), p("Other words entirely."), p("Hours", "h2"), p("Nine to five."), ...now.slice(2)],
      now,
    );
  assert.equal(
    headsIn(now, was, (i) => `[${now[i].text}]`),
    "New: [Kinds]. Taken out: ~~Today~~, ~~Hours~~. Not changed: [Who].",
  );
});

test("a mark in a table is strong by itself while it's to be read, since only one color goes there", () => {
  const parts = [{ from: 0, to: 3, was: "$4", small: false }],
    color = (wet) => marksIn(t, parts, [[0, 3]], wet, true)[0][2];
  assert.notEqual(color(true), color(false));
});

// A clock for `seen.watch`, whose turns come when it's told to.
function clock() {
  const cx = { drawn: 0, next: null, notify: () => cx.drawn++ };
  cx.timer = { after: (_ms, turn) => (cx.next = turn) };
  cx.pass = (times) => {
    for (let i = 0; i < times && cx.next; i++) {
      const turn = cx.next;
      cx.next = null;
      turn(cx);
    }
  };
  return cx;
}
test("a change counts as seen after a moment on screen, and the page is drawn again just for that", () => {
  const seen = new Seen(),
    pieces = [[[0, 1]], null, []],
    cx = clock();
  let view = [0];
  seen.watch(pieces, () => view, cx);
  cx.pass(4);
  assert.deepEqual([seen.has(pieces, 0), cx.drawn], [false, 0]);
  cx.pass(1);
  assert.deepEqual([seen.has(pieces, 0), seen.has(pieces, 2), cx.drawn], [true, false, 1]);
  assert.equal(seen.all(pieces, { at: 0, end: 1 }), true);
  view = null; // Nobody's at it.
  seen.watch(pieces, () => view, cx);
  cx.pass(20);
  assert.equal(seen.has(pieces, 2), false);
  view = [2];
  cx.pass(5);
  assert.equal(seen.has(pieces, 2), true);
  seen.watch(pieces, () => view, cx);
  assert.equal(cx.next, null, "nothing left to look for");
  assert.equal(seen.has([...pieces], 0), false, "another version starts over");
});

test("the change you step to is bright again for a moment, and still counts as seen", () => {
  const seen = new Seen(),
    pieces = [[[0, 1]], null, []],
    cx = clock();
  let view = [0, 2];
  seen.watch(pieces, () => view, cx);
  cx.pass(5);
  assert.deepEqual([seen.wet(pieces, 0), cx.next], [false, null], "all seen, and nothing left to look for");
  seen.light(pieces, { at: 0, end: 1 });
  assert.deepEqual([seen.wet(pieces, 0), seen.wet(pieces, 2), seen.has(pieces, 0)], [true, false, true]);
  view = null; // On the way there.
  seen.watch(pieces, () => view, cx);
  cx.pass(8);
  assert.equal(seen.wet(pieces, 0), true);
  view = [0];
  cx.pass(5);
  assert.equal(seen.wet(pieces, 0), false);
  seen.light(pieces, { at: 0, end: 1 });
  view = [2]; // Scrolled away from.
  seen.watch(pieces, () => view, cx);
  cx.pass(1);
  assert.deepEqual([seen.wet(pieces, 0), cx.next], [false, null]);
});

// Every selection there is in a drawn piece, as Herdr says it: the letters that show, trimmed, and where the first of them is.
function* selections(source, marks = /~~|\*\*|^ *(?:- |> ?)|\|/gm) {
  const hidden = new Set([...source.matchAll(marks)].flatMap(({ 0: it, index }) => [...it].map((_, i) => index + i))),
    letters = [...source].flatMap((c, at) => (hidden.has(at) ? [] : [{ c, at }]));
  for (let from = 0; from < letters.length; from++)
    for (let to = from + 1; to <= letters.length; to++) {
      const its = letters.slice(from, to);
      while (its.length && !its[0].c.trim()) its.shift();
      while (its.length && !its.at(-1).c.trim()) its.pop();
      if (its.length)
        yield { text: its.map(({ c }) => c).join(""), range: { start: its[0].at, end: its.at(-1).at + 1 }, its };
    }
}
test("a copy never has a word that isn't there any more, wherever it starts and ends", () => {
  for (const [was, now] of [
    [p("Five beds need water today."), p("Seven beds need water today.")],
    [p("Pay $40 now and $50 later, please."), p("Pay $45 now and $55 later, please.")],
    [
      p("- Call Mara\n  - Never at noon\n  - Bring **three** cans"),
      p("- Call Mara\n  - After dark\n  - Bring **four** cans"),
    ],
    [p("> Quiet at **10pm.** Not by the lake."), p("> Quiet at **9pm.** Not by the lake.")],
    [
      p("| Bed | Cost |\n| --- | --- |\n| North | $40 |\n| South | $50 |", "table"),
      p("| Bed | Cost |\n| --- | --- |\n| North | $45 |", "table"),
    ],
  ]) {
    const { text: source } = as(was, now).woven.block,
      olds = oldsIn(source);
    assert.ok(olds.length, source);
    for (const { its, ...found } of selections(source)) {
      const { text, isOld } = live(found, source),
        there = its.filter(
          ({ c, at }) => !/[\s\u200a\u2060]/.test(c) && !olds.some(([from, to]) => at > from && at < to),
        );
      const meant = there.length ? there : its.filter(({ c }) => !/[\s\u200a\u2060]/.test(c));
      assert.equal(text.replace(/\s/g, ""), meant.map(({ c }) => c).join(""), `${JSON.stringify(found)} in ${source}`);
      assert.equal(isOld, !there.length, `${JSON.stringify(found)} in ${source}`);
      assert.doesNotMatch(text, /[\u200a\u2060]/);
    }
  }
});
test("nor does a copy of code", () => {
  const source = as(p("```js\na(1)\n  b(2)\nc(3)\n```", "code"), p("```js\na(1)\n  b(4)\nc(3)\n```", "code")).woven
    .block.text;
  for (const { its, ...found } of selections(source.slice(0, -4), /^```js\n/g)) {
    const { text, isOld } = liveCode(found, source),
      lineAt = (at) => source.slice(0, at).split("\n").length - 1,
      there = its.filter(({ c, at }) => /\S/.test(c) && !source.split("\n")[lineAt(at)].endsWith("\u200a"));
    assert.equal(isOld, !there.length, JSON.stringify(found));
    assert.equal(
      text.replace(/\s/g, ""),
      (there.length ? there : its)
        .map(({ c }) => c)
        .join("")
        .replace(/\s/g, ""),
      JSON.stringify(found),
    );
  }
});

test("the sign that says where old words start and end never stands between a mark and its words", () => {
  const cell = (words) => p(`| It | Says |\n| --- | --- |\n| One | ${words} |`, "table");
  for (const [was, now, drawn] of [
    [cell("**Yes.**"), cell("**No.**"), "~~**¦Yes.¦**~~ **No.**"],
    [cell("**$5**"), cell("**$7**"), "~~**¦$5¦**~~ **$7**"],
    [p("- One\n  - **Do it now.**\n  - Two"), p("- One\n  - Two"), "  - ~~**¦Do it now.¦**~~"],
    [p("- One\n  - Do it *so.*\n  - Two"), p("- One\n  - Two"), "  - ~~¦Do it *so.¦*~~"],
    [
      p("See <https://a.example/x> now."),
      p("See <https://a.example/y> now."),
      "See ~~https://a.example/x~~ <https://a.example/y> now.",
    ],
    [p("- One\n  - **[Plan](a.md)**\n  - Two"), p("- One\n  - Two"), "  - ~~**[¦Plan¦](a.md)**~~"],
  ])
    assert.ok(
      as(was, now).woven.block.text.replaceAll("\u2060", "¦").replaceAll("\u200a", "").includes(drawn),
      as(was, now).woven.block.text,
    );
});

test("a changed fence is no line of code", () => {
  for (const [was, now] of [
    ["```\na(1)\n```", "```js\na(1)\n```"],
    ["```js\na(1)\n```", "```ts\na(1)\n```"],
    ["```js\na(1)\n```", "```\na(1)\n```"],
    ["```js\na(1)\n```", "````js\na(1)\n````"],
  ]) {
    const { woven, isOver } = as(p(was, "code"), p(now, "code"));
    assert.equal(woven, null, now);
    assert.equal(isOver, false, now);
  }
});
test("a block of code whose file has another name says so", () => {
  const now = p("```js b.js\na(1)\n```", "code"),
    was = whatChanged([p("```js a.js\na(1)\n```", "code")], [now]);
  assert.deepEqual([labelOf(was, 0, now), cameFrom(was, 0)], ["Renamed", "It was “a.js”"]);
  assert.equal(shownAs(was, 0, now).woven, null);
  assert.equal(kindOf({ at: 0, end: 0 }, was.pieces, was), "Renamed");
});
test("old words with such a sign of their own never break a copy", () => {
  const cell = (words) => p(`| It | Says |\n| --- | --- |\n| One | ${words} |`, "table");
  for (const [was, now] of [
    [p("Take the up\u2060date to the shed now."), p("Take the note to the shed now.")],
    [p("- Trip\n  - Pack bread\n  - North\u200a—\u200aSouth\n  - Go"), p("- Trip\n  - Pack bread\n  - Go")],
    [cell("10\u200akg"), cell("12 kg")],
  ]) {
    const { text } = as(was, now).woven.block,
      drawn = text.replace(/~~|^ *- |\||---/gm, "");
    assert.equal([...text.matchAll(/[\u200a\u2060]/g)].length % 2, 0, text);
    assert.equal(
      live({ text: drawn, range: { start: 0, end: text.length } }, text)
        .text.replace(/\s+/g, " ")
        .trim(),
      now.text
        .replace(/^ *- |\||---/gm, "")
        .replace(/\s+/g, " ")
        .trim(),
      text,
    );
  }
});
test("without a place, a copy goes by what the old words were", () => {
  const five = "\u200a~~Five~~ \u200aSeven beds need water today.",
    pay = "Pay \u200a~~\\$40~~ \u200a$45 now and \u200a~~\\$50~~ \u200a$55 later.";
  assert.equal(live({ text: "Five \u200aSeven beds need water today." }, five).text, "Seven beds need water today.");
  assert.equal(live({ text: "40 \u200a$45 now and \u200a$50 \u200a$55 later." }, pay).text, "$45 now and $55 later.");
  assert.equal(live({ text: "Pay \u200a$40 \u200a$45 now" }, pay).text, "Pay $45 now");
});

test("a name in the margin points to where a piece went, and an open fold says how to close it", () => {
  const arrow = (label) =>
    findAll(notes(t, "n", [{ y: 0, tall: 20, label, tip: null }], 200)[0], (n) => n.kind === "svg")[0]?.arg;
  assert.match(arrow("Moved up"), /arrow-up\.svg/);
  assert.match(arrow("Moved down"), /arrow-down\.svg/);
  assert.equal(arrow("Moved"), undefined);
  const gone = Array.from({ length: 20 }, (_, i) => p(`- Seed packet ${i}`)),
    said = (open) => text(gonePart(t, "f", gone, { column: 700 }, { margin: 200, fold: { open, press() {} } }));
  assert.ok(said(true).includes("Hide"));
  assert.ok(!said(false).includes("Hide"));
});

test("a line taken out of a nested list stands where it was, however the list is set in", () => {
  const depths = [0, 1, 2, 2, 1, 2, 3, 1],
    styles = [
      (d) => `${"  ".repeat(d)}- `,
      (d) => `${"    ".repeat(d)}- `,
      (d) => `${"\t".repeat(d)}- `,
      (d) => `${"\t".repeat(d)}1. `,
      (d) => `${"  ".repeat(d)}- [x] `,
      (d) => `${"  ".repeat(d)}- [ ] `,
    ];
  for (const lead of styles) {
    const lines = depths.map((d, i) => `${lead(d)}Item ${"abcdefgh"[i]} is ${["here", "there"][i % 2]}`);
    for (const [i, d] of depths.entries()) {
      if (!d || depths[i + 1] > d) continue;
      const { woven } = as(p(lines.join("\n")), p(lines.toSpliced(i, 1).join("\n")));
      assert.equal(woven?.block.text.replace(/~~|\u2060/g, ""), lines.join("\n"));
    }
  }
});
test("without a place, words that are part of the old ones, or a link's, are still told apart", () => {
  const beds = "We have \u200a~~30~~ \u200a3 tables.",
    plan = "- Trip\n  - ~~\u2060See [the plan](a.md) first\u2060~~\n  - Pack bags now";
  assert.equal(live({ text: "30 \u200a3" }, beds).text, "3");
  assert.equal(live({ text: "have \u200a30 \u200a3" }, beds).text, "have 3");
  assert.equal(live({ text: "See the plan first\u2060\nPack bags" }, plan).text, "Pack bags");
});
test("old words with only the sign after them are copied as old words", () => {
  const { text } = as(p("We go by car or by ferry."), p("We go by car.")).woven.block,
    said = text.slice(text.indexOf("or by")).replace(/~~/g, "");
  assert.deepEqual(live({ text: said, range: { start: text.indexOf("or by"), end: text.length } }, text), {
    text: "or by ferry.",
    isOld: true,
  });
});

// The bar says "3 of 4", so the page has to show which that is.
test("the change you stepped to stays bright once it's been seen, and only that one", () => {
  const pieces = [[], undefined, []],
    seen = new Seen();
  seen.of = pieces;
  seen.dry = new Set([0, 2]);
  assert.deepEqual([seen.wet(pieces, 0), seen.wet(pieces, 2)], [false, false]);
  seen.here = { at: 2, end: 2 };
  assert.deepEqual([seen.wet(pieces, 0), seen.wet(pieces, 2)], [false, true]);
  assert.equal(seen.all(pieces, seen.here), true, "it still counts as seen");
  seen.here = null;
  assert.equal(seen.wet(pieces, 2), false);
});
