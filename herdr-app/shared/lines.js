// Breaks a sentence into the two lines a row has room for. Herdr cuts text with "…" on one
// line only (its kit has no line clamp), so the break is made here and the second line is
// drawn as a one-line text that Herdr cuts.

// Figtree's letter widths in em, rounded up, as [width, the letters that wide].
const WIDTHS = [[0.25, " ,.`il'"], [0.3, "!:;Ij|"], [0.35, "\"[]r"], [0.4, "()/\\ft{}"], [0.45, "-1_"], [0.5, "*ksxz"],
  [0.55, "37?FJLacevy"], [0.6, "$2569EPT^bdghnopqu~"], [0.65, "#&+048<=>BKRSXYZ"], [0.7, "ADV"], [0.75, "CU"], [0.8, "%GHNOQw"], [0.9, "Mm"], [1, "@W"]];
const EM = new Map(WIDTHS.flatMap(([em, letters]) => [...letters].map((c) => [c, em])));
// Latin letters with accents and dashes run like the rest; anything past them is drawn wide.
const letter = (c) => EM.get(c) ?? (c < "\u2e80" ? 0.65 : 1.1);
// The rounding up makes a sentence measure about 5% long; taking 3% back leaves a little slack.
const SLACK = 0.97;
const px = (c, size) => letter(c) * size * SLACK;
const wide = (text, size) => [...text].reduce((sum, c) => sum + px(c, size), 0);

// A list draws the same words many times over and measuring them is most of a row's cost, so
// each answer is kept. A few hundred covers every row of a long list at a couple of widths.
const KEPT = 500;
const known = new Map();

// `lead` is how much of the first line something before the text takes.
export function twoLines(text, size, room, lead = 0) {
  const key = `${size}|${room}|${lead}|${text}`;
  if (!known.has(key)) {
    if (known.size >= KEPT) known.clear();
    known.set(key, split(text, size, room, lead));
  }
  return known.get(key);
}

function split(text, size, room, lead) {
  const all = text.replace(/\s+/g, " ").trim();
  if (!all || wide(all, size) <= room - lead) return { first: all, rest: "", cut: false };
  let used = 0, end = 0, space = -1;
  for (const c of all) {
    used += px(c, size);
    if (used > room - lead && c !== " ") break;
    if (c === " ") space = end;
    end += c.length;
  }
  // A first word that only fits without what leads the line goes under it, whole.
  if (space < 0 && lead) return { first: "", rest: all, cut: wide(all, size) > room };
  // One too long for any line breaks where the line ends, after a whole letter or emoji.
  const at = space > 0 ? space : end || [...all][0].length, rest = all.slice(at).trimStart();
  return { first: all.slice(0, at), rest, cut: wide(rest, size) > room };
}
