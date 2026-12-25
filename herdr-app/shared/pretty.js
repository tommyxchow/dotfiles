// The last line of a text that wraps never holds one short word alone, as `text-wrap: pretty` has it on the web, which Herdr doesn't know:
// the word before it comes down too. The space between them is drawn as a no-break space, which is as wide, and Herdr breaks no line there.
// So nothing is measured, and it never takes another line: the last two words go where the last one alone would have gone.
//
// Only what's drawn goes through here, never what's kept, searched or sent. What's copied has its plain spaces back: `plainly`, and
// `copiesPlainly` for what holds words that can be selected. Docs has its own (quotes.js). No host calls.

import { textEm } from "./lines.js";

export const HOLD = "\u00a0";
// The widest end that's held together, in em, about 24 letters: 170px in small text and 290 in a title, less than the narrowest place either
// wraps in. Held in less room than it takes, it would be broken inside a word.
export const END_MOST = 12;
// An end of fewer letters looks like one word, as "4 MB" or "to it" does, so it takes a third.
const END_LEAST = 6;
const GAP = /[ \u00a0]/;
// Stands for a letter of Markdown that isn't drawn (quotes.js).
export const UNSEEN = "\u0001";

// Where the spaces are that hold the end of a line together, the last one first. `words` are what it's measured by, and `from` is where they start.
export function holdsIn(words, most = END_MOST, from = 0) {
  let end = words.length;
  while (end > from && /\s/.test(words[end - 1])) end--;
  const out = [];
  for (let at = end - 1; at > from && out.length < 2; at--) {
    if (!GAP.test(words[at])) continue;
    // Two spaces in a row, or nothing before this one that could stay on the line over it.
    if (/\s/.test(words[at - 1]) || /\s/.test(words[at + 1])) break;
    let start = at;
    while (start > from && !/\s/.test(words[start - 1])) start--;
    const drawn = words.slice(start, end).replaceAll(UNSEEN, "");
    if (start <= from || textEm(drawn) > most) break;
    out.push(at);
    if (drawn.length - out.length >= END_LEAST) break;
  }
  return out;
}
const held = (line, most) => holdsIn(line, most).reduce((all, at) => all.slice(0, at) + HOLD + all.slice(at + 1), line);

// A few hundred is every text on screen, and each draw asks for the same ones again.
const KEPT = 500,
  kept = new Map();
// Plain words as they're drawn, each line of them by itself. `most` is for a place narrower than END_MOST, in em.
export function pretty(words, most = END_MOST) {
  if (typeof words !== "string" || !words.includes(" ")) return words;
  const key = most === END_MOST ? words : `${most}|${words}`;
  let known = kept.get(key);
  if (known === undefined) {
    known = words.includes("\n")
      ? words
          .split("\n")
          .map((line) => held(line, most))
          .join("\n")
      : held(words, most);
    if (kept.size >= KEPT) kept.clear();
    kept.set(key, known);
  }
  return known;
}

export const plainly = (words) => words.replaceAll(HOLD, " ");
// `onSelect` told of what's selected in words drawn as `pretty(words)`, with the spaces they have themselves. Each no-break space is found by
// how many were drawn before it, since the place Herdr gives counts the backslashes of the Markdown it's drawn as.
export const hearsPlainly = (onSelect, words, drawn = pretty(words), written = drawn) =>
  !onSelect || drawn === words
    ? onSelect
    : (found, cx) => {
        if (!found?.text.includes(HOLD)) return onSelect(found, cx);
        const holds = [...drawn.matchAll(/\u00a0/g)].map(({ index }) => words[index]),
          from = found.range?.start ?? Math.max(0, written.indexOf(found.text));
        let nth = written.slice(0, from).split(HOLD).length - 1;
        onSelect({ ...found, drawn: found.text, text: found.text.replace(/\u00a0/g, () => holds[nth++] ?? " ") }, cx);
      };

// What's selected in the cards and pages of this panel, by the id of its text: as it's drawn, its own words, and how far down it stands.
const chosen = new Map();
let nth = 0;
// Hears what's selected in the text `id`. `stays` is for one on a page, which a card that opens doesn't end.
export const chooses = (id, stays = false) => {
  const at = ++nth;
  if (chosen.has(id)) chosen.get(id).at = at;
  return (found) =>
    found ? chosen.set(id, { drawn: found.drawn ?? found.text, words: found.text, at, stays }) : chosen.delete(id);
};
// Another card is up, and Herdr may never say that what was selected in the last one went with it.
export const forgetCards = () => {
  for (const [id, { stays }] of chosen) if (!stays) chosen.delete(id);
};
// A press ends every selection.
export const forgetChosen = () => chosen.clear();
export const chosenWords = () =>
  chosen.size
    ? [...chosen.values()]
        .sort((a, b) => a.at - b.at)
        .map(({ words }) => words.trim())
        .join("\n")
    : null;
// Puts the words' own spaces in what Herdr copied, and leaves a clipboard alone that holds nothing selected here.
function cleans(cx) {
  if (!chosen.size) return;
  const copied = cx.read_from_clipboard();
  if (!copied?.includes(HOLD)) return;
  const now = [...chosen.values()]
    .filter(({ drawn, words }) => drawn !== words)
    .sort((a, b) => b.drawn.length - a.drawn.length) // One can be a part of another.
    .reduce((all, { drawn, words }) => all.replace(drawn.trim(), () => words.trim()), copied);
  if (now !== copied) cx.write_to_clipboard(now);
}
export const COPY = "tc-copy-exact";
// What holds words that can be selected, like a card: Herdr copies them as they're drawn, and as the keys come up the clipboard gets their
// own spaces. A Mac says nothing of a letter let go while ⌘ is down, so ⌘ coming up counts too. Docs has a Ctrl+C of its own
// (quotes.js), and Herdr doesn't go on to its copy after that, so a card over it does it here.
export const copiesPlainly = (el) =>
  el
    .on_mouse_down("left", forgetChosen)
    .on_action(COPY, (_e, cx) => {
      const words = chosenWords();
      if (words !== null) cx.write_to_clipboard(words);
    })
    .on_key_up((e, cx) => {
      if (e.key === "c") cleans(cx);
    })
    .on_modifiers_changed((_e, cx) => cleans(cx));
