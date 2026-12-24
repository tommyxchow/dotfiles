// Tests for caret-in-sight.js. Run: node --test herdr-app/shared/caret-in-sight.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod } from "../test/fake-host.mjs";

const { caretInSight, setWords } = await loadMod("../shared/caret-in-sight.js");
const ROWS = 8,
  WIDE = 40;

// A box as Herdr scrolls it: to the caret as soon as it's set, but no further than what was in it as it was last drawn.
function box() {
  const rows = () => Math.ceil(value.length / WIDE) || 1,
    waits = [];
  let value = "",
    caret = { start: 0, end: 0 },
    top = 0,
    drawn = 1;
  const it = {
    value: () => value,
    selected_range: () => caret,
    set_selected_range: (range) => {
      caret = range;
      it.sets += 1;
      const row = Math.ceil(range.end / WIDE) || 1;
      if (row > top + ROWS) top = row - ROWS;
      if (row <= top) top = row - 1;
      top = Math.min(top, Math.max(0, drawn - ROWS));
    },
    sets: 0,
    cx: { timer: { after: (_ms, fn) => waits.push(fn) } },
    paste(words) {
      value = value.slice(0, caret.start) + words + value.slice(caret.end);
      const at = caret.start + words.length;
      it.set_selected_range({ start: at, end: at });
      caretInSight(it, it.cx);
      it.draws();
    },
    draws() {
      drawn = rows();
      it.sets = 0;
      for (const fn of waits.splice(0)) fn(it.cx);
    },
    put: (words) => (value = words),
    // From code, which no event tells of.
    set_value(words) {
      value = words;
      caret = { start: words.length, end: words.length };
      top = 0;
      drawn = rows();
    },
    wheel: (to) => (top = to),
    top: () => top,
    last: () => rows() - ROWS,
  };
  return it;
}

test("a long paste ends with its last words in sight, in an empty box and in a full one", () => {
  const it = box();
  it.paste("a".repeat(3500));
  assert.equal(it.top(), it.last());
  it.paste("b".repeat(2000));
  assert.equal(it.top(), it.last());
});

test("a paste in the middle shows where it ended, not the end of the box", () => {
  const it = box();
  it.paste("a".repeat(3500));
  it.set_selected_range({ start: 0, end: 0 });
  it.paste("b".repeat(800));
  assert.equal(it.top(), 800 / WIDE - ROWS);
});

test("a box that opens again with a long draft goes on at its end", () => {
  const it = box();
  caretInSight(it, it.cx);
  it.draws();
  it.put("a".repeat(3500));
  it.set_selected_range({ start: 3500, end: 3500 });
  assert.equal(it.top(), 0, "as Herdr leaves it");
  caretInSight(it, it.cx);
  it.draws();
  assert.equal(it.top(), it.last());
});

test("a key, the window coming back and words that are selected leave it where it is", () => {
  const it = box();
  it.paste("a".repeat(3500));
  it.wheel(3);
  caretInSight(it, it.cx);
  it.draws();
  assert.deepEqual([it.top(), it.sets], [3, 0], "scrolled up by hand, and the window came back");
  it.paste("b");
  assert.equal(it.sets, 0, "Herdr follows a key by itself, and an extra step would split its undo");
  it.put("c".repeat(9000));
  it.set_selected_range({ start: 10, end: 90 });
  caretInSight(it, it.cx);
  it.draws();
  assert.deepEqual(it.selected_range(), { start: 10, end: 90 });
  assert.equal(it.sets, 0);
});

test("a dictation after the last one was sent and its box emptied ends in sight too", () => {
  const it = box();
  it.paste("a".repeat(3500));
  setWords(it, "");
  it.paste("b".repeat(3000));
  assert.equal(it.top(), it.last());
});

test("a dictation over words that were selected ends in sight", () => {
  const it = box();
  it.paste("ok");
  it.set_selected_range({ start: 0, end: 2 });
  it.paste("b".repeat(3000));
  assert.equal(it.top(), it.last());
});

test("one a little longer than the words it takes the place of does too", () => {
  const it = box();
  it.paste("a".repeat(500));
  it.set_selected_range({ start: 0, end: 500 });
  it.wheel(0);
  it.paste("b".repeat(570));
  assert.equal(it.top(), it.last());
});

test("a sentence over a short word whose letters it has ends in sight", () => {
  const it = box();
  it.paste(`${"note ".repeat(63)}a the`);
  const end = it.value().length;
  it.set_selected_range({ start: end - 3, end });
  it.paste("that is where the other half of these words has to go, I would say");
  assert.equal(it.top(), it.last());
});

test("a new line at two carets on blank lines beside each other keeps both", () => {
  const it = box();
  it.paste("a\n\n\nb");
  it.put("a\n\n\n\n\nb");
  it.set_selected_range({ start: 5, end: 5 });
  it.sets = 0;
  caretInSight(it, it.cx);
  it.draws();
  assert.equal(it.sets, 0);
});

test("a letter typed at several carets keeps them all", () => {
  const it = box();
  it.paste("one\ntwo\nsix");
  it.put("onex\ntwox\nsixx");
  it.set_selected_range({ start: 14, end: 14 }); // Herdr tells of one caret only, and setting it drops the others.
  it.sets = 0;
  caretInSight(it, it.cx);
  it.draws();
  assert.equal(it.sets, 0);
});

test("a box that's gone by then is left alone", () => {
  const it = box();
  it.put("a".repeat(900));
  caretInSight(it, it.cx);
  it.selected_range = () => {
    throw new Error("released");
  };
  it.draws();
});
