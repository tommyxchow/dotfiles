// After an update a page can draw your box before it has the words you typed meanwhile in the box that stood in for it, and you type on in it while they come
// (`goesUnder` in own-words.js). Whenever that is and whatever was typed, your box goes on as if nothing came, and each line the other one had goes under it whole.
import assert from "node:assert/strict";
import { test } from "node:test";
import { random } from "../test/any-order.mjs";
import { loadMod } from "../test/fake-host.mjs";

const { goesUnder } = await loadMod("../shared/own-words.js"),
  FROM = Number(process.env.SEED ?? 1),
  ROUNDS = process.env.SEED ? 1 : Number(process.env.RUNS ?? 20_000),
  KEPT = ["", "Ship", "Ship tod", "Ship ", "Ship\nmenu", "Ship it\nShip", "Buy\n\nShip\n"];

function boxOf(words) {
  let at = words.length;
  return {
    value: () => words,
    set_value: (now) => {
      words = now;
      at = Math.min(at, now.length);
    },
    selected_range: () => ({ start: at, end: at }),
    set_selected_range: ({ end }) => {
      at = end;
    },
    presses(key) {
      const from = key === "back" ? Math.max(0, at - 1) : at,
        typed = key === "back" ? "" : key;
      words = words.slice(0, from) + typed + words.slice(at);
      at = from + typed.length;
    },
  };
}
const someKeys = (roll) =>
    Array.from({ length: Math.floor(roll() * 9) }, () => (roll() < 0.25 ? "back" : "it ayS\n"[Math.floor(roll() * 7)])),
  linesOf = (text) =>
    text
      .split("\n")
      .map((line) => line.trimEnd())
      .filter(Boolean),
  // The lines of one that the other hasn't, each as often as it's there more.
  without = (lines, others) => {
    const left = [...others];
    return lines.filter((line) => !left.includes(line) || !left.splice(left.indexOf(line), 1));
  };

test("your box goes on as you type, and what the stand-in had goes under it whole", () => {
  for (let seed = FROM; seed < FROM + ROUNDS; seed++) {
    const roll = random(seed),
      had = KEPT[Math.floor(roll() * KEPT.length)],
      [stand, input, alone] = [had, had, had].map(boxOf),
      caret = Math.floor(roll() * (had.length + 1)),
      stood = someKeys(roll),
      before = someKeys(roll),
      after = someKeys(roll);
    for (const key of stood) stand.presses(key);
    for (const box of [input, alone]) box.set_selected_range({ start: caret, end: caret });
    for (const key of before) for (const box of [input, alone]) box.presses(key);
    const kept = input.value(),
      waited = stand.value();
    if (kept === had) continue; // Nothing was typed in it, so it just gets the words.
    goesUnder(stand, input, [had, had]);
    input.set_value(stand.value());
    input.set_selected_range(stand.selected_range());
    for (const key of after) for (const box of [input, alone]) box.presses(key);
    const now = input.value(),
      yours = alone.value(),
      told = JSON.stringify({ seed, had, waited, kept, after, now, yours });
    assert.ok(now === yours || now.startsWith(`${yours}\n`), `Your box didn't go on as it was: ${told}`);
    assert.deepEqual(
      linesOf(now.slice(yours.length)),
      without(without(linesOf(waited), linesOf(had)), without(linesOf(kept), linesOf(had))),
      `The stand-in's lines aren't under it: ${told}`,
    );
  }
});
