// The one way our searches find things by their words: the search over the whole window (tc-search), the Docs page and Activity. Every word
// of every thing is looked up here before you type, so a letter costs a few lookups and never a walk over all the texts.
//
// `Words` holds things, each { key, title, named, heads, text, at, item }: `named` is what else it's called, like a folder, `heads` the
// headings in its text, and `item` whatever the search needs back. `look` finds in one or more of them. How good a find is goes by where all the
// typed words are (its title, its names, a heading, its text), then by whether they stand side by side there, then by their form as typed
// before another, and then by which is newer. A slip of the fingers comes after all of that.
//
// Herdr's script engine is far slower than Node: a walk over 4,000 things with an object for each takes 20 ms there and one over numbers half
// of one. So what's kept is numbers. No host calls, so Node tests it directly.

import { LITTLE, WORD, formsOf, isSlip, isSwap, rootsOf } from "./word-forms.js";

// Where a word is in a thing. More than one is their sum, and all of them fit under each word's number (`own`).
const TITLE = 8,
  NAMED = 4,
  HEADS = 2,
  TEXT = 1,
  FIELDS = 16;
// How good one word's find is, by where it is and how it's there. A slip is under all of them.
const AS_TYPED = 2,
  FORM = 1,
  STARTS = 0;
export const PLACES = { title: 8, named: 7, heading: 6, inside: 5, text: 4 }; // And less for a slip in each.
const worthOf = (place, how) => place * 3 + how;
const placeOf = (worth) => Math.floor(worth / 3);
const INSIDE = worthOf(PLACES.inside, 0);
const BITS = 4; // Of a posting that say the fields: 2 ** BITS is FIELDS.
const BEST = [...Array(FIELDS).keys()].map((fields) =>
  fields & TITLE
    ? PLACES.title
    : fields & NAMED
      ? PLACES.named
      : fields & HEADS
        ? PLACES.heading
        : fields
          ? PLACES.text
          : 0,
);
const SLIPPED = BEST.map((place) => (({ 8: 3, 7: 2, 6: 1 })[place] ?? 0) * 3 + AS_TYPED);
// What each find is worth by its fields, where only some of them count. Looked up, since there can be a hundred thousand of them for one letter.
const WORTHS = new Map();
function worthsOf(how, only) {
  const key = how * FIELDS + only;
  if (!WORTHS.has(key))
    WORTHS.set(
      key,
      BEST.map((_place, fields) => (BEST[fields & only] ? worthOf(BEST[fields & only], how) : 0)),
    );
  return WORTHS.get(key);
}
const MOST_WORTH = worthOf(PLACES.title, AS_TYPED) + 1;
const STAMP = 240_000, // How near two times count as one.
  SINCE = Date.UTC(2020, 0, 1),
  STAMPS = 2 ** 21,
  NUMBERS = 2 ** 17; // The most things there can be.
// How finds that are as good go: the newer first, then the one that came first.
const whenOf = (at, no) =>
  Math.max(0, Math.min(STAMPS - 1, Math.floor((at - SINCE) / STAMP))) * NUMBERS + (NUMBERS - 1 - no);
const RARE = 3, // A word in this many things was typed right, and one in fewer may be a slip.
  SLIPS = 5, // How long a word is that can be one,
  TWICE = 8; // and one with two of them.

const FIRST = 10;
const STEP = 8000; // Letters gone through before whoever adds a text may rest.
// The engine cuts a text without copying it, so a word that's kept would keep all it was cut from.
const copied = (piece) => piece.replace(/^./u, (c) => c);
// What two words side by side go by, in any of their forms. Only ever asked of two that are both there, so it needn't be exact.
function shapeOf(word) {
  const cut = word.length > 3 ? word.replace(/(?:ing|ed|es|s|e)$/, "") : word,
    root = cut.length < 2 ? word : cut.replace(/(.)\1$/, "$1");
  let shape = 7;
  for (let i = 0; i < root.length; i++) shape = Math.imul(shape, 31) + root.charCodeAt(i);
  return shape | 0;
}
const besides = (a, b) => (Math.imul(shapeOf(a), 33) ^ shapeOf(b)) | 0;
// Which letters a word has, as bits, so most words are told apart from a slip at once.
function lettersOf(word) {
  let bits = 0;
  for (let i = 0; i < word.length; i++) bits |= 1 << (word.charCodeAt(i) % 31);
  return bits;
}
function many(bits) {
  let n = 0;
  for (let left = bits; left; left &= left - 1) n++;
  return n;
}

// A posting is just a number. For most words a short string of 16-bit units
// holds the whole list, without a growable array per word. Read by code unit,
// never by code point (two adjacent numbers can look like a surrogate pair).
const posting = (list, i) => (typeof list === "string" ? list.charCodeAt(i) : list[i]);
const unpack = (list) =>
  typeof list === "string" ? Array.from({ length: list.length }, (_, i) => list.charCodeAt(i)) : list;

export class Words {
  // `short` has three letters find the start of a word in the text as well, for things that say only a few words.
  constructor({ short = false } = {}) {
    this.short = short;
    this.version = 0; // Goes up with each change, so nobody goes by what was found before it.
    this.things = new Map(); // By key.
    this.all = []; // By number, with null where one left.
    this.when = []; // By number too (`whenOf`).
    this.free = [];
    this.numbers = new Map(); // A word -> its number.
    this.names = []; // And back.
    this.where = []; // By a word's number: the things that have it, each as its number * FIELDS + the fields.
    this.called = new Map(); // The same, of only what's in a title or a name, by the number of each word that's in one.
    this.marks = new Uint8Array(1024);
    this.shapes = new Int32Array(this.marks.length);
    this.letters = new Int32Array(this.marks.length);
    this.begins = new Map(); // The first three letters -> the words' numbers.
    this.titled = new Set(); // The words of titles and names.
    this.finds = new Map(); // What the last words typed found, for this version.
  }
  get size() {
    return this.things.size;
  }
  // Which of some words a thing has, for who reads its text only for those. The first few are the one typed and its forms, and with one of
  // those there the longer ones that start with it don't matter.
  those({ no, own }, words) {
    const all = [...words],
      first = all.slice(0, FIRST).filter((word) => {
        const its = this.where[this.numbers.get(word)] ?? [];
        for (let i = 0; i < its.length; i++) if (posting(its, i) >> BITS === no) return true;
        return false;
      });
    if (first.length || all.length <= FIRST) return first;
    const found = [];
    for (let i = 0; i < own.length && found.length < FIRST; i++) {
      const name = this.names[own[i] >> BITS];
      if (words.has(name)) found.push(name);
    }
    return found;
  }
  has(word) {
    return this.where[this.numbers.get(word)]?.length > 0;
  }
  numberOf(word) {
    let id = this.numbers.get(word);
    if (id !== undefined) return id;
    const name = copied(word),
      start = name.slice(0, 3);
    id = this.names.push(name) - 1;
    this.numbers.set(name, id);
    this.where.push("");
    if (id >= this.marks.length) {
      const size = this.marks.length * 2;
      // Marks are scratch space used only after all words have numbers.
      this.marks = new Uint8Array(size);
      const shapes = new Int32Array(size),
        letters = new Int32Array(size);
      shapes.set(this.shapes);
      letters.set(this.letters);
      this.shapes = shapes;
      this.letters = letters;
    }
    this.shapes[id] = shapeOf(name);
    this.letters[id] = lettersOf(name);
    if (this.begins.has(start)) this.begins.get(start).push(id);
    else this.begins.set(start, [id]);
    return id;
  }

  // Puts a thing in, or what changed of it, a step at a time. What it was is found until the last one.
  *adding({ key, title, named = "", heads = "", text = "", at = 0, item = null }) {
    const was = this.things.get(key);
    if (was && was.title === title && was.named === named && was.text === text) {
      if (was.at !== at) this.changed();
      Object.assign(was, { at, item });
      this.when[was.no] = whenOf(at, was.no);
      return;
    }
    const ids = [],
      fields = [];
    for (const [field, words] of [
      [TITLE, title],
      [NAMED, named],
      [TEXT, text],
      [HEADS, heads],
    ])
      for (let from = 0; from < words.length;) {
        let to = Math.min(words.length, from + STEP);
        // Never in the middle of a word, unless it has no end.
        while (to < words.length && to > from + STEP / 2 && !/\s/.test(words[to])) to--;
        for (const word of words.slice(from, to).toLowerCase().match(WORD) ?? []) {
          ids.push(this.numberOf(word));
          fields.push(field);
        }
        from = to;
        if (from < words.length) yield;
      }
    yield;
    this.put({ key, title, named, text, at, item }, ids, fields);
  }
  put(thing, ids, fields) {
    const was = this.things.get(thing.key),
      no = was?.no ?? this.free.pop() ?? this.all.length,
      { marks, where } = this,
      sides = new Int32Array(ids.length),
      own = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (!marks[id]) own.push(id);
      marks[id] |= fields[i];
      if (i && fields[i] === fields[i - 1]) sides[i] = (Math.imul(this.shapes[ids[i - 1]], 33) ^ this.shapes[id]) | 0;
    }
    // Only the words that came, went or moved are touched, since a save changes a few of a thousand.
    for (const one of was?.own ?? []) {
      const id = one >> BITS,
        now = marks[id];
      if (now === one % FIELDS) {
        marks[id] = 0;
        continue;
      }
      this.lose(id, no * FIELDS + (one % FIELDS));
    }
    const its = new Uint32Array(own.length);
    for (let i = 0; i < own.length; i++) {
      const id = own[i],
        now = marks[id];
      if (now) {
        const one = no * FIELDS + now,
          list = where[id];
        // Common words mustn't copy a long list on every addition.
        if (typeof list === "string" && list.length < 256 && one <= 0xffff) where[id] = list + String.fromCharCode(one);
        else (where[id] = unpack(list)).push(one);
        if (now & (TITLE | NAMED)) {
          if (this.called.has(id)) this.called.get(id).push(no * FIELDS + now);
          else this.called.set(id, [no * FIELDS + now]);
        }
      }
      its[i] = id * FIELDS; // Its fields come below, since one that stayed was cleared.
      marks[id] = 0;
    }
    for (let i = 0; i < ids.length; i++) marks[ids[i]] |= fields[i];
    for (let i = 0; i < own.length; i++) {
      its[i] += marks[own[i]];
      if (marks[own[i]] & (TITLE | NAMED)) this.titled.add(own[i]);
      marks[own[i]] = 0;
    }
    // Search asks only whether a pair occurred. Long pages often repeat a phrase many times.
    const pairs = sides.length > own.length ? new Int32Array(new Set(sides)) : sides;
    const now = { ...thing, no, own: its, sides: pairs, from: this };
    this.things.set(thing.key, now);
    this.all[no] = now;
    this.when[no] = whenOf(now.at, no);
    this.changed();
  }
  // A thing no longer has a word there.
  lose(id, one) {
    const its = this.where[id];
    if (typeof its === "string") {
      const at = its.indexOf(String.fromCharCode(one));
      this.where[id] = its.slice(0, at) + its.slice(at + 1);
    }
    for (const list of [typeof its === "string" ? null : its, one & (TITLE | NAMED) ? this.called.get(id) : null]) {
      if (!list) continue;
      list[list.indexOf(one)] = list.at(-1);
      list.pop();
    }
  }
  add(thing) {
    for (const _step of this.adding(thing));
  }
  drop(key) {
    const was = this.things.get(key);
    if (!was) return;
    for (const one of was.own) this.lose(one >> BITS, was.no * FIELDS + (one % FIELDS));
    this.things.delete(key);
    this.all[was.no] = null;
    this.free.push(was.no);
    this.changed();
  }
  // Lets go of all but these.
  keepOnly(keys) {
    for (const key of [...this.things.keys()]) if (!keys.has(key)) this.drop(key);
  }
  // Puts in what's new or changed of `things` and lets go of the rest, a step at a time.
  *follow(things) {
    this.keepOnly(new Set(things.map(({ key }) => key)));
    for (const thing of things) yield* this.adding(thing);
  }
  changed() {
    this.version++;
    this.finds.clear();
  }

  // The words that begin with `start`, three letters or more.
  startingWith(start) {
    return (this.begins.get(start.slice(0, 3)) ?? []).filter((id) => this.names[id].startsWith(start));
  }
  // Every find of some words, each with how it's there, in `into`: by a thing's number, the best one. `only` is the fields that count.
  mark(into, ids, how, only = FIELDS - 1) {
    const worths = worthsOf(how, only);
    for (const id of ids) {
      const its = only & (HEADS | TEXT) ? this.where[id] : (this.called.get(id) ?? []);
      for (let i = 0; i < its.length; i++) {
        const one = posting(its, i),
          worth = worths[one & (FIELDS - 1)];
        if (into[one >> BITS] < worth) into[one >> BITS] = worth;
      }
    }
  }
  // The words of titles that have `part` in them. They're one text, since Herdr's engine looks through that a hundred times as fast as it goes through
  // a list. With a "\n" before it, those that begin with it.
  inTitles(part) {
    if (this.titles?.version !== this.version)
      this.titles = { version: this.version, text: `\n${[...this.titled].map((id) => this.names[id]).join("\n")}\n` };
    const { text } = this.titles,
      ids = [];
    for (let at = text.indexOf(part); at >= 0;) {
      const end = text.indexOf("\n", at + 1);
      ids.push(this.numbers.get(text.slice(text[at] === "\n" ? at + 1 : text.lastIndexOf("\n", at) + 1, end)));
      at = text.indexOf(part, end);
    }
    return ids;
  }
  numbersOf(words) {
    return words.map((word) => this.numbers.get(word)).filter((id) => id !== undefined && this.where[id].length);
  }
  // The things with two words side by side, `b` in any form.
  sideBySide(into, a, b) {
    const [first, second] = [[a], formsOf(b)].map((words) => {
      const has = new Uint8Array(this.all.length);
      this.mark(has, this.numbersOf(words), FORM);
      return has;
    });
    const shape = besides(a, b);
    for (let no = 0; no < first.length; no++)
      if (first[no] && second[no] && this.all[no].sides.includes(shape))
        into[no] = Math.max(into[no], Math.min(first[no], second[no]));
  }
}

// ---- what was typed

// Each word of it as { word, tied, chunk }: `tied` is one that hangs on the word before, as in "12/17" or "fonts.md", and is found only next to it, and
// `chunk` is all that hangs together.
export function typedIn(query) {
  const words = [];
  for (const chunk of query
    .toLowerCase()
    .replace(/['’](?:s|t|re|ve|ll|d|m)(?![\p{L}\p{N}])/gu, "")
    .split(/\s+/))
    for (const [i, word] of (chunk.match(WORD) ?? []).entries())
      words.push({ word, tied: i > 0, chunk: chunk.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "") });
  return words;
}

// What one typed word finds in one `Words`: { worth, names }, by a thing's number, and which words of the things those were.
function findsOf(words, { word, alone, isOver, nears }) {
  const key = `${word}|${alone}|${isOver}|${nears}`;
  if (words.finds.has(key)) return words.finds.get(key);
  const worth = new Uint8Array(words.all.length),
    names = new Set(),
    marks = (ids, how, only) => {
      words.mark(worth, ids, how, only);
      for (const id of ids) names.add(words.names[id]);
    };
  const found = { worth, names, splits: [] };
  if (words.finds.size > 60) words.finds.clear();
  words.finds.set(key, found);
  // One letter by itself says something only of a name, and two are the start of most words.
  marks(words.numbersOf([word]), AS_TYPED, alone && word.length === 1 ? TITLE : undefined);
  if (/^\p{N}{1,2}$/u.test(word)) return found; // "2" isn't in "12" or "2026".
  marks(words.numbersOf(formsOf(word).slice(1)), FORM);
  if (isOver && LITTLE.has(word)) return found; // "the " isn't the start of "theme".
  if (word.length < 3) marks(words.inTitles(`\n${word}`), STARTS, TITLE | NAMED);
  if (word.length < 2) return found;
  for (const root of nears)
    if (root.length > 2)
      marks(
        words.startingWith(root),
        STARTS,
        (root.length < 4 && !words.short && !/\d/.test(root)) || LITTLE.has(word) ? TITLE | NAMED : undefined,
      ); // Every text has a "the", and something that starts with "rev".
  // Inside a name: "bar" in "sidebar". What it's a form of only where it's long or its plural, or "using" would be in "mouse".
  const within = nears.filter((root) => root.length > 2 && (root === word || root.length > 3 || `${root}s` === word));
  for (const root of within)
    for (const id of words.inTitles(root)) {
      const name = words.names[id];
      if (names.has(name)) continue;
      names.add(name);
      for (const one of words.called.get(id) ?? [])
        if (one & TITLE && worth[one >> BITS] < INSIDE) worth[one >> BITS] = INSIDE;
    }
  // "sidebar" where it says "side bar".
  if (word.length > 4)
    for (let i = 2; i <= word.length - 2; i++) {
      const a = word.slice(0, i),
        b = word.slice(i);
      if (!words.has(a) || !formsOf(b).some((form) => words.has(form))) continue;
      words.sideBySide(worth, a, b);
      found.splits.push([a, b]);
    }
  return found;
}

// The words nearly like `word` in any of `sources`, each with its forms. `swaps` is for one that's somewhere as typed: then only what's hardly
// ever another word.
function nearly(word, sources, swaps) {
  const letters = lettersOf(word),
    near = (most, start = false) => {
      const all = new Set();
      for (const words of sources) {
        // With the same first letter, or the first two swapped.
        for (const [begin, ids] of words.begins) {
          if (
            start
              ? !begin.startsWith(word.slice(0, 2))
              : begin[0] !== word[0] && begin.slice(0, 2) !== word[1] + word[0]
          )
            continue;
          for (const id of ids) {
            const name = words.names[id];
            if (name === word || name.length < 4 || LITTLE.has(name) || !words.where[id].length) continue;
            if (start) {
              if (name.length > word.length && [-1, 0, 1].some((n) => isSlip(word, name.slice(0, word.length + n), 1)))
                all.add(name);
            } else if (
              Math.abs(name.length - word.length) <= most &&
              many(words.letters[id] ^ letters) <= 2 * most &&
              (swaps ? isSwap(word, name) : isSlip(word, name, most))
            )
              all.add(name);
          }
        }
      }
      return all;
    };
  let all = near(1);
  if (!all.size && !swaps && word.length >= TWICE) all = near(2);
  if (!all.size && !swaps) all = near(1, true); // It's still being typed.
  return new Set([...all].flatMap(formsOf));
}

// ---- the search

// Search, Docs and Activity can all draw in turn. Keep a place for each and one for a new query.
// Only the caller holds the result and its indexes alive.
const RECENT = 4,
  recent = [];

// Finds `query` in all of `sources`, each a `Words`: { typed, isWhole, by, names }. `by` has for each source its finds (`Finds`), the best first, each
// { thing, place, each }, where `each` is how good every typed word is there. `isWhole` is off when nothing
// anywhere has every word, and then they're those with the most of them. Null with no word typed.
// `facts` is what's true of the things of the first source and changes without them, like the day one was saved: `might` says whether a chunk could
// be any of that, and `has` whether it's true of a thing. `among` has the keys of those that count, where not all do.
export function look(query, sources, facts = null) {
  if (facts && (facts.among || typedIn(query).some(({ chunk }) => facts.might(chunk))))
    return lookNow(query, sources, facts);
  for (const [i, entry] of recent.entries()) {
    if (entry.query !== query) continue;
    const found = entry.result.deref();
    if (found?.by.length !== sources.length || !sources.every((words, n) => words === found.by[n].words)) continue;
    recent.splice(i, 1);
    if (!sources.every((words, n) => words.version === entry.versions[n])) break;
    recent.unshift(entry);
    return found;
  }
  const found = lookNow(query, sources);
  if (found) {
    recent.unshift({ query, versions: sources.map(({ version }) => version), result: new WeakRef(found) });
    if (recent.length > RECENT) recent.pop();
  }
  return found;
}
function lookNow(query, sources, facts = null) {
  const typed = typedIn(query);
  if (!typed.length) return null;
  const alone = typed.length === 1,
    each = typed.map(({ word, tied }, i) => {
      const part = tied || typed[i + 1]?.tied,
        nears = rootsOf(word).filter((root) => root === word || sources.some((words) => words.has(root)));
      return sources.map((words) =>
        findsOf(words, { word, alone: alone && !part, isOver: i < typed.length - 1, nears }),
      );
    });
  const told = facts
    ? typed.map(({ chunk }) => {
        const worth = new Uint8Array(sources[0].all.length);
        if (facts.might(chunk))
          for (const thing of sources[0].things.values())
            if (facts.has(thing, chunk)) worth[thing.no] = worthOf(PLACES.named, AS_TYPED);
        return worth;
      })
    : null;
  // Two typed words that are one: "side bar" where it says "sidebar".
  const joins = sources.map((words) =>
    typed.map(({ word }, i) => {
      const both = i ? typed[i - 1].word + word : "";
      if (both.length < 5 || /\d/.test(both)) return null;
      const forms = words.numbersOf(formsOf(both)),
        starts = words.startingWith(both);
      if (!forms.length && !starts.length) return null;
      const worth = new Uint8Array(words.all.length);
      words.mark(worth, forms, FORM);
      words.mark(worth, starts, STARTS);
      return { worth, names: [...forms, ...starts].map((id) => words.names[id]) };
    }),
  );
  const slips = typed.map(({ word }, i) => {
    if (word.length < SLIPS || !/^\p{L}+$/u.test(word)) return null;
    let has = 0;
    for (const [s, { worth }] of each[i].entries()) {
      for (const one of [worth, s ? null : told?.[i], joins[s][i]?.worth, joins[s][i + 1]?.worth])
        if (one && has < RARE) for (let no = 0; no < one.length && has < RARE; no++) if (one[no]) has++;
    }
    return has < RARE ? nearly(word, sources, has > 0) : null;
  });
  const names = typed.map((_one, i) => new Set(each[i].flatMap(({ names }) => [...names])));
  for (const [i, near] of slips.entries()) for (const name of near ?? []) names[i].add(name);
  for (const its of joins)
    for (const [i, join] of its.entries())
      for (const name of join?.names ?? []) names[i].add(name) && names[i - 1].add(name);

  const tells = typed.map(({ word }) => word.length > 1 && !LITTLE.has(word));
  if (!tells.includes(true)) tells.fill(true);
  const better = (into, worth) => {
    for (let no = 0; no < worth.length; no++) if (into[no] < worth[no]) into[no] = worth[no];
  };
  const scored = sources.map((words, s) => {
    const joined = joins[s];
    const values = typed.map((_one, i) => {
      const { worth } = each[i][s],
        more = [s ? null : told?.[i], joined[i]?.worth, joined[i + 1]?.worth].filter(Boolean);
      if (!slips[i] && !more.length) return worth;
      const all = worth.slice();
      if (slips[i]) {
        const near = new Uint8Array(all.length);
        for (const id of words.numbersOf([...slips[i]]))
          for (const one of unpack(words.where[id]))
            if (near[one >> BITS] < SLIPPED[one & (FIELDS - 1)]) near[one >> BITS] = SLIPPED[one & (FIELDS - 1)];
        for (let no = 0; no < near.length; no++) if (!all[no]) all[no] = near[no];
      }
      for (const one of more) better(all, one);
      return all;
    });
    return { words, values, joined, told: s ? null : told };
  });
  const pairs = typed.map(({ word }, i) => (i ? besides(typed[i - 1].word, word) : 0));
  // Whether the word before stands right before it there.
  const isBeside = ({ words, joined, told }, i, no) =>
    joined[i]?.worth[no] > 0 || (typed[i].tied && told?.[i][no] > 0) || words.all[no].sides.includes(pairs[i]);

  const among = (s) => (s ? null : facts?.among),
    ties = typed.some(({ tied }) => tied),
    many = typed.length;
  let most = 0; // The most of the words that say something any one has, for when none has all.
  const wholes = scored.map((one, s) => {
    const { words, values } = one,
      only = among(s),
      whole = [];
    for (let no = 0; no < words.all.length; no++) {
      let has = 0,
        count = 0;
      for (let i = 0; i < many; i++)
        if (values[i][no]) {
          count++;
          if (tells[i]) has++;
        }
      if (!count || (count < many && has <= most && !ties)) continue;
      if (only && !only.has(words.all[no].key)) continue;
      if (ties)
        for (let i = 1; i < many; i++)
          if (
            typed[i].tied &&
            values[i][no] &&
            values[i - 1][no] &&
            !(i === many - 1 && values[i][no] % 3 === STARTS) &&
            !isBeside(one, i, no)
          ) {
            count--;
            if (tells[i]) has--;
          }
      if (count === many) whole.push(no);
      if (has > most) most = has;
    }
    return whole;
  });
  const isWhole = wholes.some((whole) => whole.length > 0);
  const by = scored.map((one, s) => {
    const { words, values } = one,
      { when } = words,
      only = among(s);
    let its = wholes[s];
    if (!isWhole) {
      its = [];
      if (most && many > 1)
        for (let no = 0; no < words.all.length; no++) {
          let has = 0;
          for (let i = 0; i < many; i++) if (tells[i] && values[i][no]) has++;
          if (has >= most && (!only || only.has(words.all[no].key))) its.push(no);
        }
    }
    // One number for each, that sorts by itself: its place, how many words are side by side, the weakest find, all of them, when, and which.
    const keys = new Float64Array(its.length);
    if (many === 1) for (let n = 0; n < its.length; n++) keys[n] = ALONE[values[0][its[n]]] + when[its[n]];
    else
      for (let n = 0; n < its.length; n++) {
        const no = its[n];
        let least = 255,
          sum = 0,
          count = 0,
          beside = 0;
        for (let i = 0; i < many; i++) {
          const worth = values[i][no];
          if (!worth) continue;
          if (tells[i]) {
            if (worth < least) least = worth;
            sum += worth;
            count++;
          }
          if (i && beside < 3 && values[i - 1][no] && isBeside(one, i, no)) beside++;
        }
        keys[n] = keyOf(least, beside, sum / count) + when[no];
      }
    return new Finds(words, keys.sort(), values);
  });
  return { typed, tells, isWhole, by, names, splits: typed.map((_one, i) => each[i].flatMap(({ splits }) => splits)) };
}
const keyOf = (least, beside, usual) =>
  (((placeOf(least) * 4 + beside) * MOST_WORTH + least) * (MOST_WORTH + 1) + Math.floor(usual / 2)) * STAMPS * NUMBERS;
const ALONE = Array.from({ length: MOST_WORTH + 1 }, (_, worth) => keyOf(worth, 0, worth)); // With one word typed.
// What was found, the best first, each made only once it's asked for, since a letter can find thousands and a list shows eight.
class Finds {
  constructor(words, keys, values) {
    this.words = words;
    this.keys = keys;
    this.values = values;
    this.made = new Map();
  }
  get length() {
    return this.keys.length;
  }
  at(n) {
    if (!this.made.has(n)) {
      const key = this.keys[this.keys.length - 1 - n],
        no = NUMBERS - 1 - (key % NUMBERS),
        worth = Math.floor(key / NUMBERS / STAMPS);
      this.made.set(n, {
        thing: this.words.all[no],
        place: Math.floor(worth / ((MOST_WORTH + 1) * MOST_WORTH * 4)),
        each: this.values.map((one) => one[no]),
      });
    }
    return this.made.get(n);
  }
  // Where a thing is among them, by its key, or -1.
  indexOf(key) {
    const no = this.words.things.get(key)?.no;
    if (no === undefined) return -1;
    const rest = this.words.when[no];
    for (let n = 0; n < this.keys.length; n++)
      if (this.keys[n] % (STAMPS * NUMBERS) === rest) return this.keys.length - 1 - n;
    return -1;
  }
  map(make) {
    return [...this].map(make);
  }
  filter(fits) {
    return [...this].filter(fits);
  }
  *[Symbol.iterator]() {
    for (let n = 0; n < this.length; n++) yield this.at(n);
  }
}
// What stands over the finds with `isWhole` off.
export const MOST_OF_THEM = "Nothing has all of these words. These have the most of them.";
// Whether a find is only a slip away from what was typed.
export const isSlipped = ({ place }) => place < PLACES.text;
// Whether it's in what a thing says, a heading included, and not in what it's called.
export const isInText = ({ place }) => place === PLACES.heading || place === PLACES.text || place < 2;
// Whether `text` has every typed word itself.
export function hasAll(text, { typed, tells, names }) {
  const its = new Set(text.toLowerCase().match(WORD));
  return typed.every((_one, i) => !tells[i] || [...its].some((word) => names[i].has(word)));
}

// ---- where it is

// The parts of `text` that were found, as [from, to] in order: each a whole word, whatever its form, and only the part of one that has the
// typed letters in its middle. `found` is what `look` gave.
export function spotsIn(text, found) {
  if (!found) return [];
  const { typed, tells, names, splits } = found,
    words = [...text.matchAll(WORD)].map((m) => ({
      low: m[0].toLowerCase(),
      from: m.index,
      to: m.index + m[0].length,
    })),
    spots = [];
  const add = (from, to) => {
    const last = spots.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else spots.push([from, to]);
  };
  for (const [n, { low, from, to }] of words.entries()) {
    for (const [i, { word }] of typed.entries()) {
      if (!tells[i]) continue;
      const next = words[n + 1];
      if (word.length === 1 ? low.startsWith(word) && typed.length === 1 : names[i].has(low)) {
        const inside = low.indexOf(word);
        if (inside > 0) add(from + inside, from + inside + word.length);
        else add(from, to);
      } else if (next && splits[i].some(([a, b]) => low === a && formsOf(b).includes(next.low))) add(from, next.to);
      else continue;
      break;
    }
  }
  return spots;
}
// The same of what stands beside `shown`, without the words that are marked in that already.
export function newSpots(text, shown, found) {
  const had = new Set(spotsIn(shown, found).flatMap(([from, to]) => formsOf(shown.slice(from, to).toLowerCase())));
  return spotsIn(text, found).filter(([from, to]) => !had.has(text.slice(from, to).toLowerCase()));
}
