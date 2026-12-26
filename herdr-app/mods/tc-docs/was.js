// What a doc said before, set against what it says now, piece by piece: which words are new, what stood there instead, and what was taken
// out. docs.js knows what changed from the short keys of each line, which can't say what a line was, so this one needs the old text
// (old-texts.js). It only compares: how long a change counts as new isn't decided here.

import { adviceIn } from "./shared/questions.js";

const LETTERS = /[\p{L}\p{N}]/u,
  // What's crossed out as one, then a word with what holds it together, like "don't", "1,200", "12/24", "$65" or "-5%", any space, and any other
  // sign. In code a sign is as long as it goes, like "!==".
  WORD = "(?:(?<![\\p{L}\\p{N}])[-−+](?=[$€£]?\\p{N}))?[$€£]?[\\p{L}\\p{N}]+(?:['’.,:/_-][\\p{L}\\p{N}]+)*%?",
  TOKENS = new RegExp(`~~[^~\\n]+~~|${WORD}|\\s+|[^\\s]`, "gu"),
  IN_CODE = new RegExp(`${WORD}|\\s+|[=!<>&|+*/%^~-]+|[^\\s]`, "gu"),
  MARKUP = /^[*_`\s]+$/;
const tokensOf = (text, isCode) => text.match(isCode ? IN_CODE : TOKENS) ?? [];
// The words without what makes them bold or code. A sign that's theirs stays, as in "user_id" or "*.js".
const unmarked = (text) =>
  text
    .replace(/`/g, "")
    .replace(/\*\*/g, "")
    .replace(/(?<![\p{L}\p{N}])[*_]+(?=[\p{L}\p{N}“"'(\[$€£])/gu, "")
    .replace(/(?<=[\p{L}\p{N}.,:;!?…)”"'\]%])[*_]+(?![\p{L}\p{N}])/gu, "");
const bare = (text) =>
  text
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 ? part.slice(1, -1) : unmarked(part)))
    .join("")
    .replace(/~~([^~]*)~~/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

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

// What changed in one run of words, as { from, to, was, small } in `now`, in order. One with nothing between `from` and `to` only lost words,
// there. A word or two that stayed between two changes goes with them, since "was X, now Y" has to be read, and crumbs can't. Null where
// hardly anything stayed, so it's best read as new.
const ANEW = 0.72;
export function changedWords(was, now, isCode = false) {
  const a = tokensOf(was, isCode),
    b = tokensOf(now, isCode),
    pairs = inBoth(a, b),
    clean = isCode ? (text) => text.trim() : bare,
    [MARKED, LEAD, TAIL] = isCode ? [/^\s+$/, /^\s*/, /\s*$/] : [MARKUP, /^[\s*_`]*/, /[\s*_`]*$/];
  const parts = [];
  let i = 0,
    j = 0;
  for (const [x, y] of [...pairs, [a.length, b.length]]) {
    if (x > i || y > j) parts.push({ i, x, j, y });
    i = x + 1;
    j = y + 1;
  }
  const said = (list, from, to) => list.slice(from, to).join(""),
    weight = ({ i, x, j, y }) => Math.max(clean(said(a, i, x)).length, clean(said(b, j, y)).length);
  const joined = [];
  for (const part of parts) {
    const last = joined.at(-1);
    if (last) {
      const stayed = b.slice(last.y, part.j),
        words = stayed.filter((token) => LETTERS.test(token)),
        long = clean(stayed.join("")).length;
      const dates = !isCode && isMoved(said(a, last.i, part.x), said(b, last.j, part.y));
      if (!words.length || dates || (words.length <= 2 && long <= Math.min(weight(last), weight(part)))) {
        Object.assign(last, { x: part.x, y: part.y });
        continue;
      }
    }
    joined.push({ ...part });
  }
  const starts = [0];
  for (const token of b) starts.push(starts.at(-1) + token.length);
  const out = [];
  for (let { i, x, j, y } of joined) {
    let old = said(a, i, x),
      text = said(b, j, y);
    // Only bold or a space came or went. A star with space on both sides makes nothing bold.
    const alone = (list, from, to) => /[^\S\n][*_]+\s/.test(list.slice(Math.max(0, from - 1), to + 1).join(""));
    if ((!old || MARKED.test(old)) && (!text || MARKED.test(text)) && !alone(a, i, x) && !alone(b, j, y)) continue;
    // A comma alone is hardly seen, so it's marked with its word.
    if (!isCode && i && j && COMMA.test(old.trim()) && COMMA.test(text.trim()) && LETTERS.test(b[j - 1])) {
      i--;
      j--;
      [old, text] = [said(a, i, x), said(b, j, y)];
    }
    // Nor would "~" or "#" right before a word be, by itself.
    else if (!isCode && !LETTERS.test(old + text) && !/\s/.test(old + text) && LETTERS.test(b[y] ?? "")) {
      x++;
      y++;
      [old, text] = [said(a, i, x), said(b, j, y)];
    }
    const lead = LEAD.exec(text)[0].length,
      tail = text.length > lead ? TAIL.exec(text)[0].length : 0,
      from = starts[j] + (text.length > lead ? lead : 0),
      end = text.length > lead ? starts[y] - tail : from,
      opened = (words, next) => (/“[^”]*$/.test(words) && next === "”" ? 1 : 0), // Never one quote mark of two.
      to = end + opened(now.slice(from, end), now[end]);
    // "2/3 of it" is no date.
    const small = !isCode && isSmall(old, text) && !(old.includes("/") && /^\s+of\b/.test(now.slice(to)));
    out.push({
      from,
      to,
      was: clean(old + "”".repeat(opened(old, a[x]))),
      small,
      ...(small && isMoved(old, text) ? { moved: true } : {}),
    });
  }
  const news = out.reduce((sum, { from, to }) => sum + to - from, 0),
    olds = out.reduce((sum, { was }) => sum + was.length, 0);
  if (news > now.length * ANEW && olds > clean(was).length * ANEW && clean(was) !== clean(now)) return null;
  return out;
}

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
const keyOf = (piece) => `${familyOf(piece)}|${piece.text.replace(/\s+/g, " ").trim()}`;
const wordsIn = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
// How much two pieces share, from 0 to 1, by their words in any order.
export function alike(one, other) {
  const left = new Map();
  const [a, b] = [wordsIn(one), wordsIn(other)];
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

// Of the pieces between two that stayed, which became which, as [old, new]. A heading or a picture alone on both sides was renamed.
function* pairedIn(old, now, olds, news) {
  if (olds.length * news.length > 900) return []; // A doc written anew, where a pair would be chance.
  const only = (list, all, family) => list.filter((i) => familyOf(all[i]) === family).length === 1;
  const score = (i, j) => {
    const family = familyOf(now[j]);
    if (familyOf(old[i]) !== family) return 0;
    const same = alike(old[i].text, now[j].text),
      alone = (family === "h2" || family === "image") && only(olds, old, family) && only(news, now, family);
    return same >= ENOUGH[family] ? same + 0.01 : alone ? 0.1 : 0;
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

// Lines of code: a line that became another has its own words marked, a new one all of it, and `was` on a line that stayed is what was
// taken out right over it.
function changedCode(was, now) {
  const a = was.split("\n"),
    b = now.split("\n"),
    pairs = inBoth(a, b),
    out = [];
  let i = 0,
    j = 0,
    start = 0;
  const step = () => (start += b[j++].length + 1);
  for (const [x, y] of [...pairs, [a.length, b.length]]) {
    const olds = a.slice(i, x).filter((line) => line.trim());
    while (j < y) {
      const line = b[j],
        lead = /^\s*/.exec(line)[0].length;
      if (line.trim()) {
        const near = olds.findIndex((old) => alike(old, line) >= 0.5),
          parts = near >= 0 ? changedWords(olds[near], line, true) : null,
          over = parts && olds.slice(0, near).join("\n");
        if (near >= 0) olds.splice(0, near + 1);
        if (over) out.push({ from: start + lead, to: start + lead, was: over, small: false });
        if (parts) out.push(...parts.map((part) => ({ ...part, from: part.from + start, to: part.to + start })));
        else out.push({ from: start + lead, to: start + line.length, was: "", small: false });
      }
      step();
    }
    if (olds.length) {
      const last = out.at(-1),
        at = Math.min(start, now.length);
      if (last && last.to >= start - 1 && y > 0 && last.from !== last.to)
        last.was = [last.was, ...olds].filter(Boolean).join("\n");
      else out.push({ from: at, to: at, was: olds.join("\n"), small: false });
    }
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
// A table by its cells, going by the names over its columns and the first cell of each row. A new row is marked whole, as `row`.
function changedTable(was, now) {
  const rowsOf = (text) => {
    let at = 0;
    return text.split("\n").map((row) => {
      const cells = cellsOf(row),
        its = { row, at, cells, first: bare(cells[0]?.text ?? "") };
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
    return cells.map(({ text }) => {
      const name = bare(text),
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
    pair = (which) => {
      for (const one of b)
        if (!became.has(one) && left.length) {
          const at = which(one);
          if (at >= 0) became.set(one, left.splice(at, 1)[0]);
        }
    },
    most = (one, fits) => {
      let best = -1,
        top = 0;
      for (const [at, other] of left.entries()) {
        const same = fits(other) ? 0.01 + alike(other.row, one.row) : 0;
        if (same > top) [best, top] = [at, same];
      }
      return [best, top];
    };
  pair((one) => left.findIndex(({ row }) => row === one.row));
  pair((one) => (one.first ? most(one, (other) => other.first === one.first)[0] : -1));
  pair((one) => {
    const [at, same] = most(one, () => true);
    return same > 0.6 ? at : -1;
  });
  const out = [];
  for (const one of b) {
    const { at, cells } = one,
      its = became.get(one);
    if (!its) {
      if (cells.length)
        out.push({ from: at + cells[0].from, to: at + cells.at(-1).to, was: "", small: false, row: true });
      continue;
    }
    for (const [i, cell] of cells.entries()) {
      const old = from[i] >= 0 ? its.cells[from[i]] : null,
        was = bare(old?.text ?? "");
      if (was === bare(cell.text) && !((old?.text.includes("~~") ?? false) !== cell.text.includes("~~"))) continue;
      const small = Boolean(was) && isSmall(old.text, cell.text);
      out.push({
        from: at + cell.from,
        to: at + cell.to,
        was,
        small,
        ...(small && isMoved(old.text, cell.text) ? { moved: true } : {}),
        of: [i ? cells[0].text : "", one === b[0] ? "" : (b[0].cells[i]?.text ?? "")]
          .map(bare)
          .filter(Boolean)
          .join(", "),
      });
    }
  }
  const said = (cells) =>
      cells
        .map((cell) => bare(cell?.text ?? ""))
        .filter(Boolean)
        .join(" · "),
    columns = heads.flatMap((_, i) => (from.includes(i) ? [] : [said(a.map(({ cells }) => cells[i]))]));
  return { out, rows: [...columns, ...left.map(({ cells }) => said(cells))].filter(Boolean) };
}

// All of it. `old` and `now` are a doc's pieces, each { kind, text }. Gives `pieces`, one for each of `now`: null for one that's as it was, an
// empty list for one that's all new, and else [from, to] for each change in it. `marks` has the same with what stood there, `whole[i]` what
// all of a piece was before, and `gone` is what was taken out, by the place of the piece it stood over. `share` is how much of the doc is new.
export const LOST = [[0, 0]]; // A piece that's as it was, with something taken out of it or over it.
export function whatChanged(old, now) {
  const work = changeSteps(old, now);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}
// The same in small steps, since a long doc that was much edited takes longer than one draw has.
export function* changeSteps(old, now) {
  const oldKeys = old.map(keyOf),
    keys = now.map(keyOf),
    olds = new Set(oldKeys),
    news = new Set(keys);
  // One that only moved is no news, so it counts as there on both sides, and what's paired is what neither side has whole.
  const stayed = inBoth(oldKeys, keys),
    became = new Map(stayed.map(([i, j]) => [j, i]));
  const spots = [...stayed, [old.length, now.length]];
  let i = 0,
    j = 0;
  for (const [x, y] of spots) {
    const between = (from, to, all, known) =>
      Array.from({ length: Math.max(0, to - from) }, (_, n) => from + n).filter((n) => !known.has(all[n]));
    for (const [from, to] of yield* pairedIn(old, now, between(i, x, oldKeys, news), between(j, y, keys, olds)))
      became.set(to, from);
    i = x + 1;
    j = y + 1;
  }
  const pieces = [],
    marks = [],
    whole = [],
    gone = new Map();
  let changed = 0,
    all = 0;
  const lost = (at, what) => gone.set(at, [...(gone.get(at) ?? []), ...what]);
  for (const [n, piece] of now.entries()) {
    all += piece.text.length;
    pieces[n] = marks[n] = whole[n] = null;
    if (olds.has(keys[n])) continue;
    yield;
    const its = old[became.get(n)];
    let parts = null;
    if (its && piece.kind === "table") {
      const found = changedTable(its.text, piece.text);
      parts = found?.out ?? null;
      if (found?.rows.length)
        lost(
          n + 1,
          found.rows.map((text) => ({ kind: "row", text })),
        );
    } else if (its && piece.kind === "code") parts = changedCode(its.text, piece.text);
    else if (its && piece.kind !== "image" && piece.kind !== "front") parts = changedChoice(its.text, piece.text);
    if (parts) {
      changed += parts.reduce((sum, { from, to }) => sum + to - from, 0);
      if (!parts.length) continue;
      marks[n] = parts;
      pieces[n] = parts.map(({ from, to }) => [from, to]);
      continue;
    }
    changed += piece.text.length;
    pieces[n] = marks[n] = [];
    whole[n] = its ? its.text : null;
  }
  const used = new Set(became.values()),
    to = new Map([...became].map(([n, was]) => [was, n]));
  let over = 0;
  for (const [n, piece] of old.entries()) {
    if (to.has(n)) over = to.get(n) + 1;
    else if (!used.has(n) && !news.has(oldKeys[n]) && piece.text.trim())
      lost(over, [{ kind: piece.kind, text: piece.text }]);
  }
  return { pieces, marks, whole, gone, share: all ? changed / all : 0 };
}
