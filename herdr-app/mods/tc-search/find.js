// What a few typed letters find, best first. `fuzzy` is from Herdr's command palette, modified by tc, under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). No host calls, so Node tests it directly.
//
// Words are found by `look` in shared/words.js, which has what counts as the same word and which find is the best. This has what else a
// name is found by, and how what's found in names, docs and requests goes in one list. The first letters of a name's words find it too, as "nt" does
// "New tab", but not a doc's: with hundreds of titles, most letters are the first ones of dozens. Letters scattered anywhere, as Herdr's
// list has it, are tried once nothing else is found, since "docs" is scattered through "Herdr's own command list".

import { PLACES, isSlipped, look } from "./shared/words.js";

// How good a match is, from a word that opens the name down to a slip of the fingers.
const OPENS = 12,
  LOOSE = 2,
  SLIPPED = 1.5;
const GOOD = {
  [PLACES.title]: 9,
  [PLACES.named]: 4.4,
  [PLACES.heading]: 4.2,
  [PLACES.inside]: 4,
  [PLACES.text]: 3,
};
// How far another form of the word is behind it as typed, and a longer one behind that.
const FORM = 0.3;
// The whole name, typed out.
const WHOLE = 6;
// Something picked here lately wins over one as good, and never over a better one.
const LATELY = 1;
// How far a doc or a request is behind, since there are so many: more than the longest name costs, and less than one step above.
const BEHIND = 1;
const BREAK = /[\s:.\-_/]/,
  PART = /[^\s:.\-_/]+/g;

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

// The words of a name, as { word, index }.
const parts = new Map();
function partsOf(text) {
  let its = parts.get(text);
  if (!its) {
    if (parts.size >= KEPT) parts.clear();
    parts.set(text, (its = [...lower(text).matchAll(PART)].map(({ 0: word, index }) => ({ word, index }))));
  }
  return its;
}

// Whether `letters` are the first ones of words in `text`, in order, one or more of each: "nt" for "New tab",
// "splr" for "Split right". Gives where they are, or null.
function initials(letters, text) {
  const words = partsOf(text);
  if (!words.some(({ word }) => word[0] === letters[0])) return null;
  const from = (at, word) => {
    if (at === letters.length) return [];
    for (let w = word; w < words.length; w++) {
      const { word: its, index } = words[w];
      let n = 0;
      while (at + n < letters.length && its[n] === letters[at + n]) n++;
      for (; n > 0; n--) {
        const rest = from(at + n, w + 1);
        if (rest) return [[index, index + n], ...rest];
      }
    }
    return null;
  };
  return from(0, 0);
}

// Herdr's: your letters in order, word starts and runs rank higher.
export function fuzzy(q, text, spots = []) {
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
    if (run) spots.at(-1)[1] = at;
    else spots.push([i, at]);
    first = false;
  }
  return score - text.length * 0.02;
}

// How good a find in a name is, or in the words that go with it. The shorter of two names is the likelier one, and one that opens with the word.
function goodName({ thing, each }, { typed, names }) {
  const title = lower(thing.title),
    opens = title.match(PART)?.[0];
  let sum = 0,
    count = 0;
  for (const [i, worth] of each.entries()) {
    if (!worth) continue;
    const place = Math.floor(worth / 3);
    count++;
    if (place < PLACES.text) sum += SLIPPED;
    else if (place === PLACES.title)
      sum += (title.startsWith(typed[i].word) || names[i].has(opens) ? OPENS : GOOD[place]) - FORM * (2 - (worth % 3));
    else sum += GOOD[place];
  }
  return sum / count + (title === typed.map(({ word }) => word).join(" ") ? WHOLE : 0) - title.length * 0.02;
}

// The docs or requests of `hits` (`Finds` in words.js), which come the best first. There can be thousands and the list shows eight, so `take` makes
// only the first few, each { item, hit, score }. One picked lately goes before those that are as good.
const goodText = ({ place }) => (GOOD[place] ?? SLIPPED) - BEHIND;
const alike = new WeakMap(); // By the items.
// Whether each thing is in the list. One that isn't, like a doc that's gone since, isn't shown and doesn't count.
function areSame(words, items) {
  const had = alike.get(items);
  if (had?.version === words.version) return had.are;
  const are = words.size === items.size && [...words.things.keys()].every((key) => items.has(key));
  alike.set(items, { version: words.version, are });
  return are;
}
class Texts {
  constructor(hits, items, recent) {
    const isAll = areSame(hits.words, items);
    this.hits = isAll ? hits : hits.filter(({ thing }) => items.has(thing.key));
    this.items = items;
    this.lately = recent.flatMap((id) => {
      const key = [id, id.replace(/^doc:/, "")].find((one) => items.get(one)?.kind === "doc"),
        at = key === undefined ? -1 : isAll ? hits.indexOf(key) : this.hits.findIndex(({ thing }) => thing.key === key);
      return at >= 0 && !isSlipped(this.hits.at(at)) ? [at] : [];
    });
  }
  get length() {
    return this.hits.length;
  }
  take(most) {
    const first = Array.from({ length: Math.min(most, this.length) }, (_, n) => n);
    return [...new Set([...first, ...this.lately])]
      .map((n) => {
        const hit = this.hits.at(n);
        return {
          n,
          hit,
          item: this.items.get(hit.thing.key),
          score: goodText(hit) + (this.lately.includes(n) ? LATELY : 0),
        };
      })
      .sort((a, b) => b.score - a.score || a.n - b.n)
      .slice(0, most);
  }
}
const kept = new WeakMap(); // By the hits, since the list draws at each move of the pointer.
function textsOf(hits, items, recent) {
  const had = kept.get(hits);
  if (had?.items === items) return had;
  const its = new Texts(hits, items, recent);
  kept.set(hits, its);
  return its;
}

// Every item `query` finds, as { lists, isWhole, said }: `lists` has those with a name, the best first, as
// { item, score } with `spots` where the letters of its name say it, then for each of `texts` its `Texts`. `isWhole` is off when nothing has all the words, and `said` is what `look` gave, to mark the words by.
// `names` is the `Words` of the `items` by name, and `texts` those of the docs and the requests, each { words, items } with its items by their key there.
export function find(query, { items, names, texts = [], recent = [] }) {
  const letters = query.toLowerCase().split(/\s+/).filter(Boolean).join("");
  if (!letters) return { lists: [], isWhole: true, said: null };
  const said = look(query, [names, ...texts.map(({ words }) => words)]),
    byId = new Map(items.map((item) => [item.id, item])),
    lately = (item, score) => score + (recent.includes(item.id) ? LATELY : 0),
    [its, ...rest] = said?.by ?? [[]],
    found = [],
    has = new Set();
  for (const hit of its) {
    const item = byId.get(hit.thing.key);
    if (!item) continue;
    has.add(item);
    const score = goodName(hit, said);
    found.push({ item, score: isSlipped(hit) ? score : lately(item, score) });
  }
  const lists = rest.map((hits, n) => textsOf(hits, texts[n].items, recent)),
    isEmpty = () => !found.length && !lists.some((its) => its.length);
  let isWhole = !said || said.isWhole;
  const loose = items.flatMap((item) => {
    const spots = has.has(item) && isWhole ? null : initials(letters, item.title);
    return spots ? [{ item, score: lately(item, LOOSE), spots }] : [];
  });
  // Letters that open every word of a name are more than some of the words.
  if (loose.length && !isWhole) {
    found.length = lists.length = 0;
    isWhole = true;
  }
  found.push(...loose);
  if (isEmpty()) isWhole = true;
  // In its name before in the rest of what's said of it, as in Herdr's.
  for (const inName of [true, false]) {
    if (!isEmpty()) break;
    for (const item of items) {
      const spots = [],
        score = fuzzy(letters, inName ? item.title : `${item.title} ${item.more ?? ""}`, spots);
      if (score !== null) found.push({ item, score, spots: spots.filter(([, to]) => to <= item.title.length) });
    }
  }
  return { lists: [found.sort((a, b) => b.score - a.score), ...lists], isWhole, said };
}

// Those of `lists` in the groups they belong to, the one with the best match first, so Enter always has the best of all. `most`
// says how many a group shows, and `all` how many it found. Each item goes with its `hit` and `spots`.
export function grouped([named = [], ...texts], groupOf, order, most) {
  const groups = new Map();
  const add = (name, shown, all) => {
    groups.set(name, {
      name,
      best: shown[0].score,
      all,
      items: shown.map(({ item, hit, spots }) => (hit || spots ? { ...item, hit, spots } : item)),
    });
  };
  for (const [name, its] of Map.groupBy(named, ({ item }) => groupOf(item)))
    add(name, its.slice(0, most[name] ?? Infinity), its.length);
  // Each is of one kind.
  for (const its of texts)
    if (its.length) {
      const name = groupOf(its.take(1)[0].item);
      add(name, its.take(most[name] ?? Infinity), its.length);
    }
  return [...groups.values()].sort((a, b) => b.best - a.best || order.indexOf(a.name) - order.indexOf(b.name));
}
