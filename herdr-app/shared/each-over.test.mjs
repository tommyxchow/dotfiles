// What you type goes over what's kept already, where Herdr can stop a save right before it or right after, and other places add lines of their own
// meanwhile (`eachOver` in doc-answers.js). Whatever comes when, your words are kept as you left them, and the others' lines once.
import assert from "node:assert/strict";
import { test } from "node:test";
import { random } from "../test/any-order.mjs";
import { loadMod } from "../test/fake-host.mjs";

const { eachOver } = await loadMod("../shared/doc-answers.js"),
  LINES = ["Buy", "Ship", "Sell now", "Call them", "Ship it", "Ask"];

// Whole lines come and go, and the last one grows or shrinks by a letter.
const edited = (roll, words) => {
  const lines = words.split("\n"),
    what = roll();
  if (what < 0.1) return `${words}${roll() < 0.5 ? "  " : "\n\n"}`;
  if (what < 0.35) return `${words}${"abcdef"[Math.floor(roll() * 6)]}`;
  if (what < 0.5) return words.slice(0, -1);
  if (what < 0.75) {
    const others = LINES.filter((line) => !lines.includes(line));
    lines.splice(Math.floor(roll() * (lines.length + 1)), 0, others[Math.floor(roll() * others.length)] ?? "More");
  } else if (lines.length > 1) lines.splice(Math.floor(roll() * lines.length), 1);
  return lines.filter(Boolean).join("\n") || "Ship";
};
const told = (steps) => `\n  ${steps.join("\n  ")}\n`;
// Your lines in your order with each of the others' once, in any place. Spaces at an end and empty lines are nobody's.
const isRight = (kept, words, theirs) => {
  const linesOf = (text) =>
      text
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    lines = linesOf(kept),
    yours = lines.filter((line) => !theirs.includes(line));
  return (
    theirs.every((line) => lines.filter((one) => one === line).length === 1) &&
    yours.join("\n") === linesOf(words).join("\n")
  );
};
const FROM = Number(process.env.SEED ?? 1),
  ROUNDS = process.env.SEED ? 1 : Number(process.env.RUNS ?? 4000);

// Each letter is saved by whoever has the box, as `Leftover` in own-words.js does.
test("words are kept once and whole over a save that was stopped and lines from elsewhere", () => {
  for (let seed = FROM; seed < FROM + ROUNDS; seed++) {
    const roll = random(seed),
      steps = [];
    let kept = roll() < 0.5 ? "Ship" : "Buy\nShip",
      words = kept,
      had = kept,
      theirs = [];
    let isSure = true; // Whether what the box had last is known to be kept. Then the same words aren't saved again.
    // One from the box before a start, which got through or not, and has only this of it.
    const tries = [];
    if (roll() < 0.3) {
      words = `${words}x`;
      tries.push({ as: words, words });
      if (roll() < 0.5) kept = words;
      isSure = false;
      steps.push(`${JSON.stringify(words)} tried before the start: ${JSON.stringify(kept)}`);
    }
    const over = eachOver(tries);
    const saves = (stops) => {
      if (isSure && words === had) return;
      isSure = !stops;
      const as = over(kept, had, words);
      if (stops !== "before") kept = as;
      if (!stops) had = words;
      steps.push(`${JSON.stringify(words)} saved${stops ? `, stopped ${stops}` : ""}: ${JSON.stringify(kept)}`);
    };
    for (let i = 0; i < 5; i++) {
      words = edited(roll, words);
      // A busy computer can stop many in a row.
      const times = roll() < 0.5 ? 0 : roll() < 0.8 ? 1 : 12;
      for (let n = 0; n < times; n++) saves(roll() < 0.5 ? "before" : "after");
      if (!times) saves(null);
      const what = roll(),
        [line] = theirs;
      if (theirs.length < 2 && what < 0.3) {
        const added = `Theirs ${i}`;
        theirs = [...theirs, added];
        kept = roll() < 0.5 ? `${added}\n${kept}` : `${kept}\n${added}`;
      } else if (line && what < 0.45) {
        const now = what < 0.38 ? `${line}y` : null; // Changed there, or gone.
        kept = kept
          .split("\n")
          .flatMap((one) => (one === line ? (now ? [now] : []) : [one]))
          .join("\n");
        theirs = [...(now ? [now] : []), ...theirs.slice(1)];
      } else continue;
      steps.push(`changed elsewhere: ${JSON.stringify(kept)}`);
    }
    saves(null);
    assert.ok(isRight(kept, words, theirs), `seed ${seed}${told(steps)}`);
  }
});

test("lines are kept once though another place changes one of yours between two letters", () => {
  const over = eachOver(),
    one = "Call them\nBuy\nShip",
    two = `${one}\nAsk`,
    three = two.replace("Buy", "Sell");
  const kept = over(over(one, one, two), two, three).replace("Sell", "Sell now");
  assert.equal(over(kept, three, `${three}s`), "Call them\nSell now\nShip\nAsks");
});

test("lines are kept once though the save after a line from elsewhere was stopped", () => {
  const over = eachOver(),
    one = "Buy\nShip",
    kept = over(over(one, one, `${one}\nAsk`), `${one}\nAsk`, `${one}\nAsks`).replace("Ship", "Ship\nTheirs"),
    last = `${one}\nAsks!`;
  over(kept, `${one}\nAsks`, last); // Stopped before it was written.
  assert.equal(over(kept, `${one}\nAsks`, last), `Theirs\n${last}`);
});
