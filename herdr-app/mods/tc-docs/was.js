// What a doc said before, set against what it says now, piece by piece: which words are new, what stood there instead, and what was taken
// out. docs.js knows what changed from the short keys of each line, which can't say what a line was, so this one needs the old text
// (old-texts.js). It only compares: how long a change counts as new isn't decided here.

import { codeOf } from "./shared/markdown.js";
import { adviceIn } from "./shared/questions.js";
import { cellWords, codeWords, saidBy, shown } from "./shown.js";
import { setIn, wovenTable } from "./woven.js";
import { spaced } from "./shared/spaced.js";

const LETTERS = /[\p{L}\p{N}]/u;
const bare = (text) => text.replace(/\s+/g, " ").trim();

// The longest list both have in the same order, as [place in one, place in the other]. What both start and end with is taken first, since
// a save changes a few words. Past MOST pairs to look at, what's in each of them only once holds the rest in place, and it's looked at
// stretch by stretch.
const MOST = 40_000;
export function inBoth(one, other) {
  let start = 0,
    end = 0;
  const least = Math.min(one.length, other.length);
  while (start < least && one[start] === other[start]) start++;
  while (end < least - start && one[one.length - 1 - end] === other[other.length - 1 - end]) end++;
  const a = one.slice(start, one.length - end),
    b = other.slice(start, other.length - end);
  return [
    ...Array.from({ length: start }, (_, i) => [i, i]),
    ...(a.length * b.length > MOST ? byHolds(a, b) : byAll(a, b)).map(([i, j]) => [start + i, start + j]),
    ...Array.from({ length: end }, (_, i) => [one.length - end + i, other.length - end + i]),
  ];
}
function byAll(a, b) {
  const pairs = [],
    wide = b.length + 1,
    long = new Uint16Array((a.length + 1) * wide);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      long[i * wide + j] =
        a[i] === b[j] ? long[(i + 1) * wide + j + 1] + 1 : Math.max(long[(i + 1) * wide + j], long[i * wide + j + 1]);
  for (let i = 0, j = 0; i < a.length && j < b.length;)
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (long[(i + 1) * wide + j] >= long[i * wide + j + 1]) i++;
    else j++;
  return pairs;
}
function byHolds(a, b) {
  const placesOf = (list) => {
    const at = new Map();
    for (const [i, it] of list.entries()) at.set(it, at.has(it) ? -1 : i);
    return at;
  };
  const [ours, theirs] = [placesOf(a), placesOf(b)],
    holds = [...ours].flatMap(([it, i]) => (i >= 0 && (theirs.get(it) ?? -1) >= 0 ? [[i, theirs.get(it)]] : []));
  // The most of them that stand in the same order: `ends[n]` is the one that a row of n + 1 ends with at the earliest place.
  const ends = [],
    before = [];
  for (const [n, [, j]] of holds.entries()) {
    let from = 0,
      to = ends.length;
    while (from < to) {
      const mid = (from + to) >> 1;
      if (holds[ends[mid]][1] < j) from = mid + 1;
      else to = mid;
    }
    before[n] = ends[from - 1];
    ends[from] = n;
  }
  const held = [];
  for (let n = ends.at(-1); n !== undefined; n = before[n]) held.unshift(holds[n]);
  if (!held.length) return [];
  const pairs = [];
  let i = 0,
    j = 0;
  for (const [x, y] of [...held, [a.length, b.length]]) {
    for (const [p, q] of inBoth(a.slice(i, x), b.slice(j, y))) pairs.push([i + p, j + q]);
    if (x < a.length) pairs.push([x, y]);
    i = x + 1;
    j = y + 1;
  }
  return pairs;
}

// ---- how much a change of words matters

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?",
  DAY = "(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?",
  DATE = new RegExp(
    `^(?:${DAY},? )?(?:\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|\\d{4}-\\d\\d-\\d\\d|${MONTH} \\d{1,2}(?:,? \\d{4})?|\\d{1,2} ${MONTH}(?: \\d{4})?)$|^${DAY}$`,
    "i",
  ),
  ARTICLE = /^(?:a|an|the)?$/,
  HARMLESS = /[\s.,;:'"“”‘’…()–—-]/g, // What can come or go and leave the meaning.
  EDGES = /^[\s.,;:'"“”‘’…()]+|[\s.,;:'"“”‘’…()]+$/g,
  COMMA = /^[.,;:…]*$/;
const isDate = (words) => {
  const said = bare(words).replace(EDGES, "");
  if (!DATE.test(said)) return false;
  const [month, day] = (/^(\d+)\/(\d+)/.exec(said) ?? []).slice(1).map(Number);
  return month === undefined || (month >= 1 && month <= 12 && day >= 1 && day <= 31);
};
// One date for another. "3/4" for "1/4" is a share, or how many of them are done.
export function isMoved(was, now) {
  if (!isDate(was) || !isDate(now)) return false;
  const [a, b] = [was, now].map((words) => /^\D*\d+\/(\d+)\D*$/.exec(words)?.[1]);
  return !a || a !== b;
}
// Whether the words mean the same: another comma, a capital, "a" for "the", or one date for another, which is marked quietly and still said.
// A number that isn't a date never is, and neither is a word that lost its "not", or any other sign.
export function isSmall(was, now) {
  if (was.includes("~~") !== now.includes("~~")) return false; // Called off, or on again.
  if (isMoved(was, now)) return true;
  const [a, b] = [was, now].map(bare);
  if (/\d/.test(a + b)) {
    const [x, y] = [a, b].map((words) => words.replace(EDGES, ""));
    return x === y || (!/\d\p{L}/u.test(x + y) && x.toLowerCase() === y.toLowerCase());
  }
  const [x, y] = [a, b].map((words) => words.toLowerCase());
  return x.replace(HARMLESS, "") === y.replace(HARMLESS, "") || (ARTICLE.test(x) && ARTICLE.test(y));
}

// ---- words

// What changed in one run of words, as { from, to, was, small, old } in what `b` stands in, in order. One with nothing between `from` and `to`
// only lost words, there. `old` is `was` word by word. A word or two that stayed between two changes goes with them, since "was X, now Y" has
// to be read, and crumbs can't. `news` and `olds` are how many letters each side has of its own.
function changedRun(a, b, isCode) {
  const parts = [];
  let i = 0,
    j = 0;
  const keysOf = (list) => list.map(({ key }) => key),
    kept = inBoth(keysOf(a), keysOf(b));
  for (const [x, y] of [...kept, [a.length, b.length]]) {
    if (x > i || y > j) parts.push({ i, x, j, y });
    i = x + 1;
    j = y + 1;
  }
  const said = (list, from, to) =>
      list
        .slice(from, to)
        .map(({ word }) => word)
        .join(""),
    weight = ({ i, x, j, y }) => Math.max(said(a, i, x).trim().length, said(b, j, y).trim().length);
  const joined = [];
  for (const part of parts) {
    const last = joined.at(-1);
    if (last) {
      const words = b.slice(last.y, part.j).filter(({ word }) => LETTERS.test(word)),
        long = said(b, last.y, part.j).trim().length;
      const dates = !isCode && isMoved(said(a, last.i, part.x), said(b, last.j, part.y));
      if (!words.length || dates || (words.length <= 2 && long <= Math.min(weight(last), weight(part)))) {
        Object.assign(last, { x: part.x, y: part.y });
        continue;
      }
    }
    joined.push({ ...part });
  }
  const out = [];
  let news = 0,
    olds = 0;
  for (let { i, x, j, y } of joined) {
    if (!said(a, i, x).trim() && !said(b, j, y).trim()) continue; // Only a space came or went.
    // A comma alone is hardly seen, so it's marked with its word.
    if (
      !isCode &&
      i &&
      j &&
      [said(a, i, x), said(b, j, y)].every((it) => COMMA.test(it.trim())) &&
      LETTERS.test(b[j - 1].word)
    ) {
      i--;
      j--;
    }
    // Nor would "~" or "#" right before a word be, by itself.
    else if (
      !isCode &&
      !LETTERS.test(said(a, i, x) + said(b, j, y)) &&
      !/\s/.test(said(a, i, x) + said(b, j, y)) &&
      LETTERS.test(b[y]?.word ?? "")
    ) {
      x++;
      y++;
    }
    // Never one quote mark of two.
    const opened = (list, from, to) => (/“[^”]*$/.test(said(list, from, to)) && list[to]?.word === "”" ? 1 : 0);
    x += opened(a, i, x);
    y += opened(b, j, y);
    // Nor a bracket without the one that closes it.
    const closer = a[x]?.word;
    if (closer === b[y]?.word && isOpenFor(closer, said(a, i, x)) && isOpenFor(closer, said(b, j, y))) {
      x++;
      y++;
    }
    const old = a.slice(i, x),
      its = b.slice(j, y);
    for (const list of [old, its]) {
      while (list.length && !list[0].word.trim()) list.shift();
      while (list.length && !list.at(-1).word.trim()) list.pop();
    }
    const was = isCode ? said(old, 0) : saidBy(old),
      text = isCode ? said(its, 0) : saidBy(its),
      from = its[0]?.from ?? b[j]?.from ?? b[j - 1]?.to ?? 0;
    // "2/3 of it" is no date.
    const of = b[y]?.word.trim() ? b[y] : b[y + 1],
      isPart = was.includes("/") && of?.word === "of",
      turned =
        old.some(({ struck }) => struck) !== its.some(({ struck }) => struck) && old.length > 0 && its.length > 0,
      isSame = turned && was === text, // It's called off, or on again, and says the same.
      small = !isCode && !turned && !isPart && isSmall(was, text);
    news += isSame ? 0 : text.length;
    olds += isSame ? 0 : was.length;
    out.push({
      from,
      // One that only lost words is right after the word before them.
      to: its.at(-1)?.to ?? from,
      ...(its.length ? {} : lostAt(b, j)),
      was: isSame ? "" : was,
      small,
      ...(small && isMoved(was, text) ? { moved: true } : {}),
      old,
    });
  }
  // The same words that go somewhere else now.
  if (!isCode)
    for (const [x, y] of kept) {
      const [old, its] = [a[x], b[y]];
      if (!old.url || !its.url || old.url === its.url || out.some(({ from, to }) => its.from >= from && its.to <= to))
        continue;
      const last = out.at(-1);
      if (last?.link === old.url && last.of === its.url) last.to = its.to;
      else
        out.push({
          from: its.from,
          to: its.to,
          was: shortOf(old.url),
          small: false,
          link: old.url,
          of: its.url,
          old: null,
        });
    }
  return { out: out.sort((a, b) => a.from - b.from), news, olds };
}
const OPENS = { ")": "(", "]": "[", "}": "{" };
const isOpenFor = (closer, words) => closer in OPENS && words.lastIndexOf(OPENS[closer]) > words.lastIndexOf(closer);
const lostAt = (b, j) => {
  const before = b[j - 1]?.word.trim() ? b[j - 1] : b[j - 2],
    at = before?.to ?? b[j]?.from ?? 0;
  return { from: at, to: at };
};
const shortOf = (url) => url.replace(/^https?:\/\/(?:www\.)?/, "").replace(/\/$/, "");

// What changed in a piece, or null where hardly anything stayed, so it's best read as new. An item with others under it goes line by line:
// `rows` are the lines that were taken out at one place, as they were, and `line` a new one.
const ANEW = 0.72;
export function changedWords(was, now, isCode = false) {
  if (isCode) {
    const [a, b] = [codeWords(was), codeWords(now)],
      { out, news, olds } = changedRun(a, b, true);
    return isAnew(news, olds, now.trim().length, was.trim().length) && was !== now ? null : out;
  }
  const [a, b] = [shown(was), shown(now)],
    parts = [];
  let news = 0,
    olds = 0;
  const count = (its) => {
    news += its.news;
    olds += its.olds;
    parts.push(...its.out);
  };
  const both = (x, y) => {
    if (a[x].box !== null || b[y].box)
      if (Boolean(a[x].box) !== Boolean(b[y].box) && b[y].box !== null)
        parts.push({ from: b[y].from, to: b[y].from, was: "", small: false, ticked: b[y].box });
    count(changedRun(a[x].words, b[y].words, false));
  };
  if (a.length === 1 && b.length === 1) both(0, 0);
  else {
    const kept = inBoth(
        a.map(({ key }) => key),
        b.map(({ key }) => key),
      ),
      stays = new Set(kept.map(([x]) => x));
    // A line that only stands elsewhere among the others now.
    const left = new Map();
    for (const [x, row] of a.entries()) if (!stays.has(x) && row.said) left.set(row.key, x);
    const shifted = new Set();
    let i = 0,
      j = 0;
    const lost = (from, to, at) => {
      const rows = a.slice(from, to).filter((row, n) => row.said && !shifted.has(from + n));
      if (!rows.length) return;
      olds += rows.reduce((sum, { said }) => sum + said.length, 0);
      parts.push({ from: at, to: at, was: rows.map(({ said }) => said).join("\n"), small: false, rows, old: null });
    };
    for (const [, y] of kept) left.delete(b[y].key);
    for (const [y, row] of b.entries())
      if (left.has(row.key) && !kept.some(([, k]) => k === y)) shifted.add(left.get(row.key)).add(`now ${y}`);
    for (const [x, y] of [...kept, [a.length, b.length]]) {
      // Which old line each of the new ones here was, before any is said, so what went for good stands over the new line that took its place.
      const pairs = new Map();
      for (let k = j, from = i; k < y; k++) {
        if (shifted.has(`now ${k}`)) continue;
        // What an item says itself is its first line, however much of it changed.
        const isOwn = !k && !from && x > 0 && !shifted.has(0),
          near = isOwn
            ? 0
            : a.findIndex((row, n) => n >= from && n < x && !shifted.has(n) && alike(row.said, b[k].said) >= 0.5);
        if (near >= 0) {
          pairs.set(k, near);
          from = near + 1;
        }
      }
      const next = (k) => [...pairs].find(([at]) => at >= k)?.[1] ?? x;
      for (; j < y; j++) {
        if (shifted.has(`now ${j}`)) {
          parts.push({ from: b[j].from, to: b[j].from, was: "", small: true, shifted: true, old: null });
          continue;
        }
        const near = pairs.get(j) ?? -1;
        if (near >= 0) {
          lost(i, near, b[j].at);
          both(near, j);
          i = near + 1;
        } else if (b[j].said) {
          lost(i, next(j), b[j].at);
          i = next(j);
          news += b[j].said.length;
          parts.push({ from: b[j].from, to: b[j].to, was: "", small: false, line: true, old: null });
        }
      }
      lost(i, x, y < b.length ? b[y].at : now.length);
      if (x < a.length) both(x, y);
      i = x + 1;
      j = y + 1;
    }
  }
  const long = (rows) => rows.reduce((sum, { said }) => sum + said.length, 0);
  return isAnew(news, olds, long(b), long(a)) ? null : parts;
}
const isAnew = (news, olds, now, was) => news > now * ANEW && olds > was * ANEW;

// The same for a choice, whose "Recommended:" is no word of its reason. Where it went or came is a part of its own, with `advice`, since
// that's another decision and not other words.
function changedChoice(was, now) {
  const old = adviceIn(was),
    its = adviceIn(now);
  if (Boolean(old) === Boolean(its)) return changedWords(was, now);
  const { letter, from, to } = old ?? its,
    whole = old ? was : now,
    rest = whole[to] ?? "",
    // The reason opens the sentence without it, with a capital.
    without = whole.slice(0, from) + (old ? rest.toUpperCase() : rest) + whole.slice(to + 1);
  if (old) {
    const parts = changedWords(without, now),
      at = Math.min(from, now.length);
    return (
      parts && [{ from: at, to: at, was: "Recommended", small: false, advice: { what: "gone", letter } }, ...parts]
    );
  }
  const cased = was.slice(0, from) + (was[from]?.toLowerCase() === rest.toLowerCase() ? rest : (was[from] ?? "")),
    parts = changedWords(cased + was.slice(from + 1), without),
    by = to - from;
  return (
    parts &&
    [
      ...parts.map((part) => ({
        ...part,
        from: part.from >= from ? part.from + by : part.from,
        to: part.from >= from || part.to > from ? part.to + by : part.to,
      })),
      { from, to, was: "", small: false, advice: { what: "given", letter } },
    ].sort((a, b) => a.from - b.from)
  );
}

// ---- pieces

const familyOf = ({ kind }) => (kind === "h3" ? "h2" : kind);
// The number an item has goes by those over it, and another bullet is the same item.
const MARK = /^([ \t]*)(?:[-*+]|\d{1,9}[.)])[ \t]+/gm;
const keyOf = (piece) =>
  piece.kind === "text" && RULER.test(piece.text)
    ? "ruler"
    : `${familyOf(piece)}|${(piece.kind === "text" ? piece.text.replace(MARK, "$1- ") : piece.text).replace(/\s+/g, " ").trim()}`;
// One sign is a word of its own in Japanese and Chinese, which have no spaces.
const WIDE = /[\u2e80-\u9fff]/,
  EACH = /[\p{scx=Hani}\p{scx=Hira}\p{scx=Kana}]|[\p{L}\p{N}]+/gu;
const wordsIn = (text) => text.toLowerCase().match(WIDE.test(text) ? EACH : /[\p{L}\p{N}]+/gu) ?? [];
// How much two pieces share, from 0 to 1, by their words in any order.
export const alike = (one, other) => alikeWords(wordsIn(one), wordsIn(other));
function alikeWords(a, b) {
  const left = new Map();
  for (const word of a) left.set(word, (left.get(word) ?? 0) + 1);
  let both = 0;
  for (const word of b)
    if (left.get(word) > 0) {
      left.set(word, left.get(word) - 1);
      both++;
    }
  return a.length + b.length ? (2 * both) / (a.length + b.length) : 1;
}
const ENOUGH = { text: 0.45, code: 0.3, table: 0.25, image: 0.5, h2: 0.4, front: 0 };

// Of the pieces between two that stayed, which became which, as [old, new]. A heading or a picture alone on both sides was renamed, and so was
// a heading whose first words under it stayed, as `follows` says.
function* pairedIn(old, now, olds, news, follows) {
  if (!olds.length || !news.length || olds.length * news.length > 900) return []; // A doc written anew, where a pair would be chance.
  const only = (list, all, family) => list.filter((i) => familyOf(all[i]) === family).length === 1;
  // What an item says itself. One that says the same is that item, whatever is under it now.
  const ownOf = ({ kind, text }) =>
      kind === "text" && text.includes("\n") ? keyOf({ kind, text: text.split("\n", 1)[0] }) : null,
    owns = new Map([...olds.map((i) => [old[i], ownOf(old[i])]), ...news.map((j) => [now[j], ownOf(now[j])])]);
  const isOwn = (one, other) => {
    const [a, b] = [owns.get(one), owns.get(other)];
    return Boolean(a ?? b) && (a ?? keyOf(one)) === (b ?? keyOf(other));
  };
  const score = (i, j) => {
    const family = familyOf(now[j]);
    if (familyOf(old[i]) !== family) return 0;
    if (isOwn(old[i], now[j])) return 1.5;
    const same = alike(old[i].text, now[j].text),
      alone = (family === "h2" || family === "image") && only(olds, old, family) && only(news, now, family);
    return same >= ENOUGH[family]
      ? same + 0.01
      : family === "h2" && follows(i, j)
        ? 0.8
        : alone && same + Number(family === "image") > 0
          ? 0.1
          : 0;
  };
  const wide = news.length + 1,
    best = new Float64Array((olds.length + 1) * wide),
    scores = [];
  for (const i of olds) {
    scores.push(news.map((j) => score(i, j)));
    yield;
  }
  for (let i = olds.length - 1; i >= 0; i--)
    for (let j = news.length - 1; j >= 0; j--)
      best[i * wide + j] = Math.max(
        best[(i + 1) * wide + j],
        best[i * wide + j + 1],
        scores[i][j] && scores[i][j] + best[(i + 1) * wide + j + 1],
      );
  const out = [];
  for (let i = 0, j = 0; i < olds.length && j < news.length;)
    if (scores[i][j] && best[i * wide + j] === scores[i][j] + best[(i + 1) * wide + j + 1])
      out.push([olds[i++], news[j++]]);
    else if (best[(i + 1) * wide + j] >= best[i * wide + j + 1]) i++;
    else j++;
  return out;
}

// Lines of code: a line that became another has its own words marked and says which it was (`over`), a new one is marked whole, and `rows` are
// lines that were taken out right over the one at `at`.
const FENCE = /^\s*(?:`{3,}|~{3,})/;
function changedCode(was, now) {
  const [a, b] = [was, now].map((text) => text.split("\n")),
    out = [];
  let i = 0,
    j = 0,
    start = 0;
  // The lines around the code are none of it, and what it's written in only colors it.
  if (FENCE.test(a[0]) && FENCE.test(b[0])) {
    const [had, has] = [was, now].map((text) => codeOf({ text }).file);
    if (had !== has) out.push({ from: 0, to: 0, was: "", small: false, renamed: had, old: null });
    a.shift();
    start = b.shift().length + 1;
    for (const lines of [a, b]) if (FENCE.test(lines.at(-1) ?? "")) lines.pop();
  }
  const step = () => (start += b[j++].length + 1);
  const lost = (rows) => {
    if (!rows.some((row) => row.trim())) return;
    const at = Math.min(start, now.length);
    out.push({ from: at, to: at, was: rows.filter((row) => row.trim()).join("\n"), small: false, rows, at: start });
  };
  for (const [x, y] of [...inBoth(a, b), [a.length, b.length]]) {
    let olds = a.slice(i, x);
    while (j < y) {
      const line = b[j],
        lead = /^\s*/.exec(line)[0].length;
      if (line.trim()) {
        const near = olds.findIndex((old) => alike(old, line) >= 0.5),
          parts = near >= 0 ? changedWords(olds[near], line, true) : null;
        if (near >= 0) {
          // One that kept nothing but its place is another line.
          lost(olds.slice(0, near + (parts ? 0 : 1)));
          const over = olds[near];
          olds = olds.slice(near + 1);
          // Where a line is set in further it says the same.
          if (parts)
            out.push(
              ...parts.map((part) => ({ ...part, from: part.from + start, to: part.to + start, over, at: start })),
            );
        }
        if (!parts)
          out.push({ from: start + lead, to: start + line.length, was: "", small: false, line: true, old: null });
      }
      step();
    }
    lost(olds);
    i = x + 1;
    if (j < b.length) step();
  }
  return out;
}

const RULE = /^[\s|:-]+$/;
// A row's cells, each { text, from, to } in the row.
export function cellsOf(row) {
  const cells = [];
  let from = row.startsWith("|") ? 1 : 0;
  for (let at = from; at <= row.length; at++) {
    if (at < row.length && (row[at] !== "|" || row[at - 1] === "\\")) continue;
    if (at === row.length && !row.slice(from).trim()) break;
    const cell = row.slice(from, at),
      lead = /^\s*/.exec(cell)[0].length,
      text = cell.trim();
    cells.push({ text, from: from + lead, to: from + lead + text.length });
    from = at + 1;
  }
  return cells;
}
const inCell = (cell) => saidBy(cellWords(cell?.text ?? "")),
  keyIn = (cell) =>
    cellWords(cell?.text ?? "")
      .map(({ key, url }) => (url ? `${key}<${url}>` : key))
      .join("");
// A table by its cells, going by the names over its columns and the first cell of each row. A new row is marked whole, as `row`. `rows` are the
// rows and columns that went, in words, `order` says that what stayed stands in another order, and `woven` is the table with all of that in it.
function* changedTable(was, now) {
  const rowsOf = (text) => {
    let at = 0;
    return text.split("\n").map((row) => {
      const cells = cellsOf(row),
        its = { row, at, cells };
      at += row.length + 1;
      return its;
    });
  };
  const a = rowsOf(was).filter(({ row }) => !RULE.test(row)),
    b = rowsOf(now).filter(({ row }) => !RULE.test(row));
  if (!a.length || !b.length) return null;
  // Each column by its name, and where two have the same one, by which of them it is.
  const namesOf = ({ cells }) => {
    const seen = new Map();
    return cells.map((cell) => {
      const name = inCell(cell),
        nth = seen.get(name) ?? 0;
      seen.set(name, nth + 1);
      return `${name}|${nth}`;
    });
  };
  const heads = namesOf(a[0]),
    names = namesOf(b[0]),
    from = names.map((name, i) => {
      const at = heads.indexOf(name);
      // A column that was only given another name keeps its place.
      return at >= 0 ? at : heads.length === names.length && !names.includes(heads[i]) ? i : -1;
    });
  // Which row was which: the same ones first, then those that start alike, and then any that are nearly the same, each with the most alike.
  const left = a.slice(1),
    became = new Map([[b[0], a[0]]]),
    pair = function* (which) {
      let looked = 0;
      for (const one of b)
        if (!became.has(one) && left.length) {
          if (++looked % 8 === 0) yield;
          const at = which(one);
          if (at >= 0) became.set(one, left.splice(at, 1)[0]);
        }
    },
    most = (one, fits) => {
      let best = -1,
        top = 0;
      for (const [at, other] of left.entries()) {
        const same = fits(other) ? 0.01 + alikeWords(wordsOf(other), wordsOf(one)) : 0;
        if (same > top) [best, top] = [at, same];
      }
      return [best, top];
    };
  // The very same ones first, by a look at each once.
  const same = new Map();
  for (const one of a.slice(1)) same.set(one.row, [...(same.get(one.row) ?? []), one]);
  for (const one of b) if (!became.has(one) && same.get(one.row)?.length) became.set(one, same.get(one.row).shift());
  const taken = new Set(became.values());
  left.splice(0, left.length, ...left.filter((one) => !taken.has(one)));
  yield;
  const firstOf = (one) => (one.first ??= inCell(one.cells[0])),
    wordsOf = (one) => (one.words ??= wordsIn(one.row));
  yield* pair((one) => (firstOf(one) ? most(one, (other) => firstOf(other) === firstOf(one))[0] : -1));
  yield* pair((one) => {
    const [at, same] = most(one, () => true);
    return same > 0.6 ? at : -1;
  });
  const out = [];
  let looked = 0;
  for (const one of b) {
    const { at, cells } = one,
      its = became.get(one);
    if (++looked % 8 === 0) yield;
    if (!its) {
      if (cells.length)
        out.push({ from: at + cells[0].from, to: at + cells.at(-1).to, was: "", small: false, row: true });
      continue;
    }
    for (const [i, cell] of cells.entries()) {
      const old = from[i] >= 0 ? its.cells[from[i]] : null;
      if (old?.text === cell.text) continue;
      const [was, text] = [old, cell].map(inCell);
      if (keyIn(old) === keyIn(cell)) continue;
      const same = was === text, // Called off, or a link that goes elsewhere.
        small = !same && Boolean(was) && isSmall(was, text);
      out.push({
        from: at + cell.from,
        to: at + cell.to,
        was: same ? "" : was,
        small,
        ...(small && isMoved(was, text) ? { moved: true } : {}),
        of: [i ? inCell(cells[0]) : "", one === b[0] ? "" : inCell(b[0].cells[i])].filter(Boolean).join(", "),
      });
    }
  }
  const said = (cells) => spaced(...cells.map(inCell)),
    columns = heads.flatMap((_, i) => (from.includes(i) ? [] : [i])),
    rows = [
      ...columns.map((i) => said(a.filter((row) => !left.includes(row)).map(({ cells }) => cells[i]))),
      ...left.map(({ cells }) => said(cells)),
    ].filter(Boolean),
    inOrder = (places) => places.filter((at) => at >= 0).every((at, i, all) => !i || at > all[i - 1]),
    order = !inOrder(b.map((one) => (became.has(one) ? a.indexOf(became.get(one)) : -1))) || !inOrder(from);
  if (rows.length)
    out.push({ from: now.length, to: now.length, was: rows.join("\n"), small: false, rows, order, of: "" });
  return {
    out,
    rows,
    order,
    woven: out.length ? yield* wovenTable(now, { a, b, from, columns, became, left, parts: out }) : null,
  };
}

// All of it. `old` and `now` are a doc's pieces, each { kind, text }. Gives `pieces`, one for each of `now`: null for one that's as it was, an
// empty list for one that's all new, and else [from, to] for each change in it. `marks` has the same with what stood there, `whole[i]` the
// pieces that all of one was before, `moved[i]` where one came from, and `gone` is what was taken out, by the place of the piece it stood over.
// `before[i]` is what a changed one was, and `tables[i]` a changed table with its old cells in it. `share` is how much of the doc is new.
export const LOST = [[0, 0]]; // A piece that's as it was, with something taken out of it or over it, or that stands elsewhere now.
export function whatChanged(old, now) {
  const work = changeSteps(old, now);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}
const REUSED = 0.7, // How alike two pieces far apart are to be one that moved, and how many words that takes.
  WORDS = 5,
  FEW = 3,
  JOINED = 0.8, // The same for one that was split in two or joined with the next, by all of their words,
  TURNED = 0.5, // and for a list that's a table now.
  MOST_PARTS = 5,
  REORDERED = 4; // From how many that moved in a list it's the list that has a new order.
const isWords = ({ kind }) => kind === "text";
// One after the other, as numbers that count up by one.
const runsIn = (list) => {
  const runs = [];
  for (const n of list)
    if (runs.at(-1)?.at(-1) === n - 1) runs.at(-1).push(n);
    else runs.push([n]);
  return runs;
};
// The same in small steps, since a long doc that was much edited takes longer than one draw has.
export function* changeSteps(old, now) {
  const oldKeys = old.map(keyOf),
    keys = now.map(keyOf),
    stayed = inBoth(oldKeys, keys),
    became = new Map(stayed.map(([i, j]) => [j, i])), // Which each of `now` was,
    used = new Set(stayed.map(([i]) => i)), // and which of `old` are still there.
    movedFrom = new Map();
  yield;
  const pair = (i, j) => {
      became.set(j, i);
      used.add(i);
    },
    free = (all, known) => all.flatMap((_, n) => (known.has(n) ? [] : [n]));
  // The very same ones that stand elsewhere. A word or two far away is as likely another one that says the same.
  const waiting = new Map();
  for (const i of free(old, used))
    if (old[i].text.trim()) waiting.set(oldKeys[i], [...(waiting.get(oldKeys[i]) ?? []), i]);
  const near = (i, j) => {
    const [x, y] = stayed.findLast(([, y]) => y < j) ?? [-1, -1];
    return Math.abs(i - x) + Math.abs(j - y) < 20;
  };
  for (const j of free(now, became)) {
    const i = waiting.get(keys[j])?.[0];
    if (i === undefined || (wordsIn(now[j].text).length < FEW && !near(i, j))) continue;
    waiting.get(keys[j]).shift();
    pair(i, j);
    movedFrom.set(j, i);
  }
  // Then between each two that stayed.
  let i = 0,
    j = 0;
  const gaps = [];
  for (const [x, y] of [...stayed, [old.length, now.length]]) {
    const between = (from, to, known) =>
        Array.from({ length: Math.max(0, to - from) }, (_, n) => from + n).filter((n) => !known.has(n)),
      olds = between(i, x, used),
      news = between(j, y, became);
    if (olds.length && news.length) {
      for (const [from, to] of yield* pairedIn(old, now, olds, news, (i, j) => became.get(j + 1) === i + 1))
        pair(from, to);
      gaps.push([olds, news]);
    }
    i = x + 1;
    j = y + 1;
  }
  const joinedWith = new Map(), // More of `old` that one of `now` was,
    splitFrom = new Map(), // the ones after one that was split, by the one that's first,
    turned = new Map(); // and what one was that's another kind of piece now.
  // The words of several, without the bullet each had.
  const both = (list, all) =>
    list.map((n, k) => (k ? shown(all[n].text).map(({ body }) => body.trim()) : [all[n].text]).join(" ")).join(" ");
  const isAlone = ({ text }) => !text.includes("\n") || shown(text).length === 1;
  for (const [olds, news] of gaps) {
    // Two that were one, or one that was two: the pair says all the other has too.
    for (const j of news) {
      const i = became.get(j);
      if (i === undefined || !olds.includes(i) || !isWords(now[j]) || !isAlone(old[i]) || !isAlone(now[j])) continue;
      const grown = (n, all, known, alone, whole) => {
        let run = [n],
          best = alone;
        for (const by of [1, -1])
          for (
            let k = n + by;
            run.length < MOST_PARTS && all[k] && isWords(all[k]) && isAlone(all[k]) && !known.has(k);
            k += by
          ) {
            const more = by > 0 ? [...run, k] : [k, ...run],
              same = alike(both(more, all), whole);
            if (same < best + 0.03) break;
            [run, best] = [more, same];
          }
        return best >= JOINED ? run : [n];
      };
      const alone = alike(old[i].text, now[j].text),
        split = grown(j, now, became, alone, old[i].text);
      if (split.length > 1) {
        for (const k of split) became.set(k, i);
        splitFrom.set(split[0], split);
        continue;
      }
      const joined = grown(i, old, used, alone, now[j].text);
      if (joined.length > 1) {
        for (const k of joined) used.add(k);
        joinedWith.set(j, joined);
      }
    }
    yield;
    // A list that's a table or a paragraph now, and the other way around.
    const [olds2, news2] = [olds.filter((n) => !used.has(n)), news.filter((n) => !became.has(n))];
    if (olds2.length > 30 || news2.length > 30) continue;
    for (const [one, many, all, every, isNow] of [
      [news2, olds2, now, old, true],
      [olds2, news2, old, now, false],
    ]) {
      const runs = runsIn(many)
        .filter((run) => run.length > 1 && run.every((k) => every[k].kind === "text"))
        .map((run) => ({ run, words: wordsIn(both(run, every)) }));
      yield;
      for (const n of runs.length ? one : []) {
        if (all[n].kind !== "table" && all[n].kind !== "text") continue;
        const words = wordsIn(all[n].text),
          { run } =
            runs.find(
              ({ run, words: theirs }) =>
                alikeWords(theirs, words) >= TURNED && !run.some((k) => (isNow ? used : became).has(k)),
            ) ?? {};
        if (!run) continue;
        if (isNow) {
          turned.set(n, run);
          for (const k of run) used.add(k);
          became.set(n, run[0]);
        } else {
          turned.set(run[0], [n]);
          used.add(n);
          became.set(run[0], n);
        }
      }
    }
  }
  // One that moved and was reworded too, by the words that hardly any other has.
  const byWord = new Map(),
    rare = (text) => [...new Set(wordsIn(text).filter((word) => word.length > 4))];
  for (const i of free(old, used))
    if (old[i].kind !== "front")
      for (const word of rare(old[i].text)) byWord.set(word, [...(byWord.get(word) ?? []), i]);
  for (const j of byWord.size ? free(now, became) : []) {
    const shares = new Map();
    for (const word of rare(now[j].text)) {
      const has = byWord.get(word) ?? [];
      if (has.length < 8) for (const i of has) shares.set(i, (shares.get(i) ?? 0) + 1);
    }
    const [i] =
      [...shares]
        .filter(([i]) => !used.has(i) && familyOf(old[i]) === familyOf(now[j]))
        .sort((a, b) => b[1] - a[1])[0] ?? [];
    if (i === undefined || wordsIn(now[j].text).length < WORDS || alike(old[i].text, now[j].text) < REUSED) continue;
    pair(i, j);
    movedFrom.set(j, i);
    yield;
  }

  const pieces = now.map(() => null),
    marks = now.map(() => null),
    whole = now.map(() => null),
    tables = now.map(() => null),
    before = now.map(() => null),
    gone = new Map();
  let changed = 0,
    all = 0;
  const kept = ({ kind, text }) => ({ kind, text });
  const said = (n, parts) => {
    changed += parts.reduce((sum, { from, to }) => sum + to - from, 0);
    if (!parts.length) return;
    marks[n] = parts;
    pieces[n] = parts.map(({ from, to }) => [from, to]);
  };
  const inSplit = new Set([...splitFrom.values()].flat());
  for (const [n, piece] of now.entries()) {
    all += piece.text.length;
    const i = became.get(n);
    if (i !== undefined && oldKeys[i] === keys[n] && !joinedWith.has(n) && !inSplit.has(n)) continue;
    yield;
    if (inSplit.has(n)) {
      const run = splitFrom.get(n);
      if (run)
        for (const [k, parts] of splitWords(
          old[i].text,
          run.map((k) => now[k].text),
        ).entries())
          said(run[k], parts);
      continue;
    }
    const its =
      i === undefined ? null : joinedWith.has(n) ? { kind: "text", text: both(joinedWith.get(n), old) } : old[i];
    let parts = null;
    if (its && !turned.has(n) && its.kind === piece.kind) {
      if (piece.kind === "table") {
        const found = yield* changedTable(its.text, piece.text);
        parts = found?.out ?? null;
        tables[n] = found?.woven ?? null;
        if (found?.order && !movedFrom.has(n)) {
          movedFrom.set(n, null);
          if (!parts.length) parts = null;
        }
        if (found && !parts) {
          pieces[n] = LOST;
          continue;
        }
      } else if (piece.kind === "image") parts = changedImage(its.text, piece.text);
      else if (piece.kind === "code") parts = changedCode(its.text, piece.text);
      else if (piece.kind === "text" || piece.kind === "h2" || piece.kind === "h3")
        parts = changedChoice(its.text, piece.text);
    } else if (its && familyOf(its) === "h2" && familyOf(piece) === "h2") parts = changedWords(its.text, piece.text);
    if (parts) {
      if (its) before[n] = [kept(its)];
      said(n, parts);
      continue;
    }
    changed += piece.text.length;
    pieces[n] = marks[n] = [];
    if (its) whole[n] = (turned.get(n) ?? [i]).map((k) => kept(old[k]));
  }
  const news = marks.flatMap((parts, n) => (parts && now[n].kind === "text" ? [n] : [])),
    olds = free(old, used).filter((n) => old[n].kind === "text" && !RULER.test(old[n].text)),
    left = new Map(), // The lines of what went.
    // Only where one of them has others under it.
    isSet =
      news.some((n) => UNDER.test(now[n].text) || marks[n].some(({ rows }) => rows)) ||
      olds.some((n) => UNDER.test(old[n].text));
  if (isSet && news.length)
    for (const n of olds) {
      left.set(n, shown(old[n].text));
      yield;
    }
  const set = isSet && news.length ? yield* setElsewhere(now, marks, whole, left) : new Map();
  for (const [n, { parts, saved }] of set) {
    changed -= saved;
    marks[n] = parts;
    pieces[n] = parts?.map(({ from, to }) => [from, to]) ?? null;
  }
  const isStill = new Map(stayed.map(([i, j]) => [i, j]));
  for (const [olds] of gaps)
    for (const i of olds) for (const [j, was] of became) if (was === i && !movedFrom.has(j)) isStill.set(i, j);
  let over = 0;
  for (const [n, piece] of old.entries()) {
    if (isStill.has(n)) over = isStill.get(n) + 1;
    else if (!used.has(n) && piece.text.trim() && !RULER.test(piece.text)) {
      const rows = left.get(n),
        its =
          rows && rows.length < shown(piece.text).length ? { kind: "text", text: linesOf(piece.text, rows) } : piece;
      if (!rows || rows.length) gone.set(over, [...(gone.get(over) ?? []), kept(its)]);
    }
  }
  const moved = movesOf(old, now, stayed, movedFrom);
  for (const [n, { isWhole }] of set)
    if (isWhole) moved.set(n, { way: "place", from: null, quiet: Boolean(set.get(n - 1)?.isWhole) });
  for (const n of moved.keys()) pieces[n] ??= LOST;
  return { pieces, marks, whole, before, tables, moved, gone, share: all ? changed / all : 0 };
}
const UNDER = /\n[ \t]+(?:[-*+]|\d{1,9}[.)])[ \t]/;
const RULER = /^\s*([-*_])(?:[ \t]*\1){2,}\s*$/; // A line across the page, which says nothing.
// Some lines of a piece, by themselves.
const linesOf = (text, rows) => {
  const all = shown(text),
    leads = setIn(rows);
  return rows
    .map((row, i) => {
      const end = (all.find(({ at }) => at > row.at)?.at ?? text.length + 1) - 1;
      return leads[i] + text.slice(row.at + row.lead.length, end);
    })
    .join("\n");
};
// An item set in under another one, or one that came out from under it, is neither new nor gone. `left` has the lines of each item that went, and
// loses those that are somewhere. Gives what's left to say of each piece that has one: its `parts`, how many letters aren't new after all, and
// whether all of it was somewhere else.
function* setElsewhere(now, marks, whole, left) {
  const out = new Map(),
    went = new Map(),
    keep = (row, lost) => {
      if (wordsIn(row.said).length > 1) went.set(row.key, [...(went.get(row.key) ?? []), { row, lost }]);
    };
  for (const [n, rows] of left)
    for (const row of rows)
      keep(row, () =>
        left.set(
          n,
          left.get(n).filter((it) => it !== row),
        ),
      );
  for (const [n, parts] of marks.entries())
    for (const part of (now[n].kind === "text" && parts) || [])
      for (const row of part.rows ?? [])
        keep(row, () => {
          const its = out.get(n) ?? { parts: marks[n], saved: 0, isWhole: false },
            rows = its.parts.find(({ from, rows }) => from === part.from && rows?.includes(row)).rows,
            rest = rows.filter((it) => it !== row);
          out.set(n, {
            ...its,
            parts: its.parts.flatMap((it) =>
              it.rows !== rows
                ? [it]
                : rest.length
                  ? [{ ...it, rows: rest, was: rest.map(({ said }) => said).join("\n") }]
                  : [],
            ),
          });
        });
  if (!went.size) return out;
  for (const [n, parts] of marks.entries()) {
    if (!parts || now[n].kind !== "text" || whole[n]) continue;
    const isNew = !parts.length;
    if (!isNew && !parts.some(({ line }) => line)) continue;
    yield;
    const rows = shown(now[n].text),
      found = new Set();
    for (const row of rows) {
      const its =
        isNew || parts.some(({ line, from }) => line && from === row.from) ? went.get(row.key)?.shift() : null;
      if (!its) continue;
      its.lost();
      found.add(row);
    }
    if (!found.size) continue;
    const has = out.get(n) ?? { parts, saved: 0, isWhole: false },
      shifts = (row) => ({ from: row.from, to: row.from, was: "", small: true, shifted: true, old: null }),
      saved = has.saved + [...found].reduce((sum, { said }) => sum + said.length, 0),
      isWhole = isNew && found.size === rows.filter(({ said }) => said).length;
    out.set(n, {
      saved,
      isWhole,
      parts: isWhole
        ? null
        : isNew
          ? rows.flatMap((row) =>
              found.has(row)
                ? [shifts(row)]
                : row.said
                  ? [{ from: row.from, to: row.to, was: "", small: false, line: true, old: null }]
                  : [],
            )
          : has.parts.map((part) => {
              const row = part.line && rows.find(({ from }) => from === part.from);
              return row && found.has(row) ? shifts(row) : part;
            }),
    });
  }
  for (const its of out.values()) if (its.parts && !its.parts.length) its.parts = null;
  return out;
}
// The same picture with other words under it. Another one is all new.
function changedImage(was, now) {
  const [old, its] = [was, now].map((text) => /^\s*!\[([^\]]*)\]\(([^)]*)\)/.exec(text));
  return old && its && old[2] === its[2]
    ? [{ from: 0, to: 0, was: old[1], small: false, caption: true, old: null }]
    : null;
}
// One piece that is several now: its words against all of theirs, each change in the one that has it.
function splitWords(was, nows) {
  const words = nows.flatMap((text, k) => [
      ...(k ? [{ word: " ", key: " ", from: 0, to: 0, k }] : []),
      ...shown(text)[0].words.map((token) => ({ ...token, k })),
    ]),
    at = [0];
  for (const text of nows) at.push(at.at(-1) + text.length + 1);
  const { out } = changedRun(
    shown(was)[0].words,
    words.map((token) => ({ ...token, from: token.from + at[token.k], to: token.to + at[token.k] })),
    false,
  );
  return nows.map((_, k) =>
    out.flatMap((part) => {
      const from = Math.max(part.from, at[k]),
        to = Math.min(part.to, at[k + 1] - 1),
        isFirst = part.from >= at[k] && part.from < at[k + 1];
      if (from > to || (from === to && !isFirst)) return [];
      return [{ ...part, from: from - at[k], to: to - at[k], ...(isFirst ? {} : { was: "", old: null }) }];
    }),
  );
}
// Where each piece that moved came from, as { way, from }: "up", "down" or "order", for a table or list that only stands in another order, and
// the heading it stood under where that's another one now. All that moved together say it once, so the others are `quiet`.
function movesOf(old, now, stayed, movedFrom) {
  const out = new Map(),
    under = (list, n) => list.slice(0, n).findLast(({ kind }) => kind === "h2")?.text ?? "";
  for (const [j, i] of [...movedFrom].sort(([a], [b]) => a - b)) {
    if (i === null) {
      out.set(j, { way: "order", from: null, quiet: false });
      continue;
    }
    const next = stayed.find(([, y]) => y > j),
      last = stayed.findLast(([, y]) => y < j),
      way = next ? (i > next[0] ? "up" : "down") : last && i < last[0] ? "down" : "up",
      was = now[j].kind === "h2" ? "" : under(old, i),
      before = out.get(j - 1);
    out.set(j, {
      way,
      from: was && was !== under(now, j) ? was : null,
      quiet: Boolean(before) && movedFrom.get(j - 1) === i - 1,
      i,
    });
  }
  // A list most of which moved has a new order, which says more than where each of them went.
  let run = [];
  const close = () => {
    const its = run.filter((n) => out.has(n) && out.get(n).way !== "order" && !out.get(n).from);
    if (its.length >= REORDERED)
      for (const [k, n] of its.entries()) out.set(n, { way: "order", from: null, quiet: k > 0 });
    run = [];
  };
  for (const [n, piece] of now.entries()) {
    const is = piece.kind === "text" && ITEM.test(piece.text);
    if (!is) close();
    else run.push(n);
  }
  close();
  return out;
}
const ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]/;
