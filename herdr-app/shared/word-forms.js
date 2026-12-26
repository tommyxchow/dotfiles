// What counts as the same word: its forms ("theme", "themes"), and a slip of the fingers ("pictrue"). For every search of ours, in the
// window (words.js) and in `activity find` (bin/activity-find.mjs). No host calls.

export const WORD = /[\p{L}\p{N}]+/gu;
// Words that say nothing of what's looked for.
export const LITTLE = new Set(
  "a an and any are as at be been but by can did do does for from had has have he her his how i if in is it its me my no not of on or our she so than that the their them then there these they this those to too us was we were what when where which who why will with would you your".split(
    " ",
  ),
);
// They look like a form of another word and aren't one: "news" isn't "new", nor "evening" "even".
const ALONE = new Set(
  "news lens evening morning nothing something anything everything during wedding ceiling".split(" "),
);

// "drag" doubles its last letter in "dragging", and "open" doesn't.
const DOUBLES = /(?:^|[^aeiou]|qu)[aeiouy][^aeiouwxy]$/,
  SYLLABLES = /[aeiouy]+/g;
// A word with each ending English gives it. Of two letters only a plain s, or "us" would be in "using".
function withEndings(root) {
  if (root.length < 3) return /[sxz]$/.test(root) ? [root] : [root, `${root}s`];
  const short = root.slice(0, -1),
    all = [root];
  if (/(?:[sxz]|ch|sh)$/.test(root)) all.push(`${root}es`);
  else if (/[^aeiou]y$/.test(root)) all.push(`${short}ies`);
  else all.push(`${root}s`, ...(root.endsWith("o") ? [`${root}es`] : []));
  if (!/[aeiouy]/.test(root.endsWith("e") ? short : root)) return all; // "the" isn't in "thing", nor "str" in "string".
  if (root.endsWith("e")) {
    if (!root.endsWith("ee") || /(?:fr|gr|t)ee$/.test(root)) all.push(`${root}d`); // Nor "see" in "seed".
    all.push(root.endsWith("ie") ? `${root.slice(0, -2)}ying` : /[eoy]e$/.test(root) ? `${root}ing` : `${short}ing`);
    return all;
  }
  const isShort = root.match(SYLLABLES)?.length === 1,
    doubles = DOUBLES.test(root),
    bases = [...(doubles ? [root + root.at(-1)] : []), ...(doubles && isShort ? [] : [root])];
  for (const base of bases) all.push(/[^aeiou]y$/.test(base) ? `${short}ied` : `${base}ed`, `${base}ing`);
  return all;
}
const endingsOf = (root) => withEndings(root).filter((one) => one === root || !ALONE.has(one));

// What `word` can be a form of, itself first. Some of those are no words at all, like "sav" for "saves", and nobody ever wrote them.
export function rootsOf(word) {
  if (!/^[a-z]{3,}$/.test(word)) return [word];
  const cut = (n, more = "") => word.slice(0, -n) + more,
    ends = [];
  if (word.endsWith("s")) ends.push(cut(1), cut(2), cut(3, "y"));
  if (word.endsWith("ed")) ends.push(cut(1), cut(2), cut(3), cut(3, "y"));
  if (word.endsWith("ing")) ends.push(cut(3), cut(3, "e"), cut(4), cut(4, "ie"));
  return [word, ...new Set(ends.filter((root) => root.length > 1 && endingsOf(root).includes(word)))];
}
const known = new Map(),
  KEPT = 500;
// Every form of a word there is, itself first.
export function formsOf(word) {
  let forms = known.get(word);
  if (!forms) {
    if (known.size >= KEPT) known.clear();
    forms = /^[a-z]{2,}$/.test(word) ? [...new Set([word, ...rootsOf(word).flatMap(endingsOf)])] : [word];
    known.set(word, forms);
  }
  return forms;
}

// Whether `b` is `a` with at most `most` letters more, less, other or swapped with the next.
export function isSlip(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return false;
  let two = [],
    one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let k = 1; k <= b.length; k++) {
      row[k] = Math.min(one[k] + 1, row[k - 1] + 1, one[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
      if (i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) row[k] = Math.min(row[k], two[k - 2] + 1);
      if (row[k] < least) least = row[k];
    }
    if (least > most) return false;
    [two, one] = [one, row];
  }
  return one[b.length] <= most;
}
// Whether they differ only in two letters that changed places, or in one typed twice or once: hardly ever another word.
export function isSwap(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length)
    return i < a.length - 1 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.length === short.length + 1 && i > 0 && long[i] === long[i - 1] && long.slice(i + 1) === short.slice(i);
}
