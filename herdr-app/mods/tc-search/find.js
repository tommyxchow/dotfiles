// What a few typed letters find, best first. `fuzzy` is from Herdr's command palette, modified by tc, under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). No host calls, so Node tests it directly.
//
// Something you asked for has all you said and all that came back in its `more`, and there are hundreds. So it's looked through by itself
// (`among`), in words made ready before you type (`ready`), and like a doc it's never found by scattered letters: every few are in some of them.
//
// An item is { id, kind, title, more }, where `more` is every other word that finds it. Each typed word has to be in one
// of the two, best at the start of a word. The first letters of a name's words find it too, as "nt" does "New tab", but not
// a doc's: with two hundred titles, most letters are the first ones of dozens. Letters scattered anywhere, as Herdr's list
// has it, are tried once nothing else is found, since "docs" is scattered through "Herdr's own command list".

// How good a match is, from a word that opens the name down to the first letters of its words.
const OPENS = 12,
  STARTS = 9,
  INSIDE = 4,
  ELSEWHERE = 3,
  LOOSE = 2;
// The whole name, typed out.
const WHOLE = 6;
// Something picked here lately wins over one as good, and never over a better one.
const LATELY = 1;
// How far a doc is behind: more than the longest name costs, and less than one step above.
const BEHIND = 1;
// How much of a request's words its row says: a little before the ones that were found, and as much after as the widest row holds.
const LEADS = 16,
  SAYS = 90;
const BREAK = /[\s:.\-_/]/;

const low = new Map(),
  KEPT = 2000;
function lower(text) {
  let said = low.get(text);
  if (said === undefined) {
    if (low.size >= KEPT) low.clear();
    low.set(text, (said = text.toLowerCase()));
  }
  return said;
}

// Where `word` starts a word of `text`: 0 for its first, -1 for none.
function startsAt(text, word) {
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1))
    if (i === 0 || BREAK.test(text[i - 1])) return i;
  return -1;
}

function strict(words, item) {
  const title = lower(item.title),
    more = lower(item.more ?? "");
  let sum = 0;
  for (const word of words) {
    const at = startsAt(title, word);
    if (at >= 0) sum += at === 0 && item.kind !== "doc" ? OPENS : STARTS;
    // One letter is inside nearly everything, and two are inside most titles as long as a doc's.
    else if (word.length > (item.kind === "doc" ? 2 : 1) && title.includes(word)) sum += INSIDE;
    // Nor does one letter say anything of the rest, which nobody sees.
    else if (word.length > 1 && startsAt(more, word) >= 0) sum += ELSEWHERE;
    else return null;
  }
  // The shorter of two names is the likelier one, and one that opens with the word. Of two docs it's the newer, which
  // came first, and a doc gives way to anything else that matches as well, since there are so many of them.
  return (
    sum / words.length + (title === words.join(" ") ? WHOLE : 0) - (item.kind === "doc" ? BEHIND : title.length * 0.02)
  );
}

// What a request is found in: small letters with one space before each word, which a plain look for " word" goes through at once.
const spaced = (text) => ` ${text}`.toLowerCase().replace(/[\s:.\-_/"'(\[*`,]/g, " "),
  readied = new WeakMap();
export function ready(item) {
  let its = readied.get(item);
  if (!its) readied.set(item, (its = { title: spaced(item.title), more: spaced(item.more) }));
  return its;
}
const wordsOf = (query) => query.toLowerCase().split(/\s+/).filter(Boolean);
// Those of `items` that have every word, in the order they came, which is the newest first. One that has them all in its title is before
// those that say them further on.
export function among(items, query) {
  const words = wordsOf(query).map((word) => ({ word, starts: spaced(word) })),
    found = [];
  for (const item of items) {
    const { title, more } = ready(item);
    let least = STARTS;
    for (const { word, starts } of words) {
      if (title.includes(starts)) continue;
      if (word.length > 2 && title.includes(starts.slice(1))) least = Math.min(least, INSIDE);
      else if (word.length > 1 && more.includes(starts)) least = Math.min(least, ELSEWHERE);
      else least = 0;
      if (!least) break;
    }
    if (least) found.push({ item, score: least - BEHIND });
  }
  return found;
}
// The words around what was found in one whose title doesn't have it, or none.
export function around(item, query) {
  const { title, more } = ready(item),
    away = wordsOf(query).find((word) => !title.includes(spaced(word).slice(1))),
    at = away ? more.indexOf(spaced(away)) : -1;
  if (at < 0) return "";
  // From a word or two before it, since the row cuts what comes after.
  const from = item.more.lastIndexOf(" ", Math.max(0, at - LEADS)) + 1;
  return `${from && at > LEADS ? "…" : ""}${item.more.slice(at > LEADS ? from : 0, at + SAYS)}`;
}

// Whether `letters` are the first ones of words in `text`, in order, one or more of each: "nt" for "New tab",
// "splr" for "Split right".
function initials(letters, text) {
  const words = lower(text).split(BREAK).filter(Boolean);
  const from = (at, word) => {
    if (at === letters.length) return true;
    for (let w = word; w < words.length; w++) {
      let n = 0;
      while (at + n < letters.length && words[w][n] === letters[at + n]) n++;
      for (; n > 0; n--) if (from(at + n, w + 1)) return true;
    }
    return false;
  };
  return from(0, 0);
}

// Herdr's: your letters in order, word starts and runs rank higher.
export function fuzzy(q, text) {
  const t = lower(text);
  let score = 0,
    at = 0,
    run = 0,
    first = true;
  for (const ch of q) {
    const i = t.indexOf(ch, at);
    if (i < 0) return null;
    run = i === at && !first ? run + 1 : 0;
    score += 1 + (i === 0 || BREAK.test(t[i - 1]) ? 6 : 0) + run * 3 - Math.min(i - at, 6) * 0.3;
    at = i + 1;
    first = false;
  }
  return score - text.length * 0.02;
}

// Every item `query` finds, each { item, score }, best first, and in the order they came where they're as good.
// `asked` is what `among` found, which comes with it.
export function find(items, query, recent = [], asked = []) {
  const words = wordsOf(query),
    letters = words.join("");
  if (!letters) return [];
  const found = [...asked];
  for (const item of items) {
    let score = strict(words, item);
    if (score === null && item.kind !== "doc" && initials(letters, item.title)) score = LOOSE;
    if (score !== null) found.push({ item, score: score + (recent.includes(item.id) ? LATELY : 0) });
  }
  // In its name before in the rest of what's said of it, as in Herdr's.
  for (const said of [(item) => item.title, (item) => `${item.title} ${item.more ?? ""}`]) {
    if (found.length) break;
    for (const item of items) {
      const score = item.kind === "doc" ? null : fuzzy(letters, said(item));
      if (score !== null) found.push({ item, score });
    }
  }
  return found.sort((a, b) => b.score - a.score);
}

// Those in the groups they belong to, the one with the best match first, so Enter always has the best of all. `most`
// says how many a group shows, and `all` how many it found.
export function grouped(found, groupOf, order, most) {
  const groups = new Map();
  for (const { item, score } of found) {
    const name = groupOf(item);
    if (!groups.has(name)) groups.set(name, { name, best: score, items: [], all: 0 });
    const group = groups.get(name);
    group.all++;
    if (group.items.length < (most[name] ?? Infinity)) group.items.push(item);
  }
  return [...groups.values()].sort((a, b) => b.best - a.best || order.indexOf(a.name) - order.indexOf(b.name));
}
