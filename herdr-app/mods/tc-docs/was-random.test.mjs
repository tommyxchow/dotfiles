// A doc changed in random ways: what's shown of it has to give the old words back whole, and say nothing that isn't so.
// Run: node --test herdr-app/mods/tc-docs/was-random.test.mjs
// `SEED=123 TIMES=5000 node --test …` runs others, and a failure names its seed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { whatChanged } = await loadMod("tc-docs/was.js"),
  { shown, says, cellWords } = await loadMod("tc-docs/shown.js"),
  { crossedText, liveCode, wovenCode, wovenText } = await loadMod("tc-docs/woven.js"),
  { splitBlocks, splitFront } = await loadMod("../shared/markdown.js");

// ---- a doc

const randomly = (seed) => {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const upTo = (n) => Math.floor(next() * n);
  return { next, upTo, one: (list) => list[upTo(list.length)], odds: (p) => next() < p };
};
const WORDS =
  "ferry cabin lake seven early Mara the a of not and to for tomatoes $40 6:30am 12/24 1,200 don't well-known 5% garden path quiet Friday user_id shed lamp blue over under water map notes keep river stone bread open closed paper 三つのランタン 👩‍🌾".split(
    " ",
  );
const wordIn = (r) => {
  const word = r.one(WORDS),
    how = r.next();
  if (how < 0.06) return `**${word}**`;
  if (how < 0.09) return `\`${word}\``;
  if (how < 0.12) return `[${word}](https://example.com/${r.upTo(40)})`;
  if (how < 0.14) return `_${word === "user_id" ? "map" : word}_`;
  if (how < 0.15) return `~~${word}~~`;
  if (how < 0.17) return `“${word}”`;
  if (how < 0.18) return `(${word})`;
  if (how < 0.2) return `**${word}.**`;
  if (how < 0.21) return `*${word === "user_id" ? "map" : word}!*`;
  return word;
};
const sentence = (r, n = 3 + r.upTo(12)) => {
  const words = Array.from({ length: n }, () => wordIn(r));
  if (r.odds(0.15)) words.splice(1, 2, `**${r.one(WORDS)} ${r.one(WORDS)}**`);
  return words.map((word, i) => word + (i < n - 1 && r.odds(0.08) ? r.one([",", ";", ":"]) : "")).join(" ") + ".";
};
const piece = (r) =>
  r.one([
    () => ({ is: "words", text: Array.from({ length: 1 + r.upTo(3) }, () => sentence(r)).join(" ") }),
    () => ({
      is: "list",
      mark: r.one(["-", "1", "[]"]),
      items: Array.from({ length: 2 + r.upTo(5) }, () => ({
        text: sentence(r),
        done: r.odds(0.4),
        under: r.odds(0.3) ? Array.from({ length: 1 + r.upTo(3) }, () => sentence(r, 3)) : [],
      })),
    }),
    () => ({ is: "head", text: `${r.one(WORDS)} ${r.one(WORDS)} ${r.upTo(99)}`.replace(/_/g, "") }),
    () => ({ is: "quote", text: sentence(r) }),
    () => ({
      is: "code",
      lines: Array.from({ length: 1 + r.upTo(5) }, () => `${r.one(WORDS)}(${r.upTo(50)}, ${r.one(WORDS)});`),
    }),
    () => ({
      is: "table",
      rows: Array.from({ length: 2 + r.upTo(4) }, (_, n) =>
        Array.from({ length: 3 }, (_, k) => (n ? `${wordIn(r)} ${r.upTo(99)}` : `Name ${k}`)),
      ),
    }),
  ])();
const write = (doc) =>
  doc
    .map((it) => {
      if (it.is === "head") return `## ${it.text}`;
      if (it.is === "quote") return `> ${it.text}`;
      if (it.is === "code") return `\`\`\`js\n${it.lines.join("\n")}\n\`\`\``;
      if (it.is === "table")
        return it.rows
          .flatMap((row, n) => [`| ${row.join(" | ")} |`, ...(n ? [] : [`|${row.map(() => " --- |").join("")}`])])
          .join("\n");
      if (it.is !== "list") return it.text;
      return it.items
        .map(({ text, done, under }, n) => {
          const lead = it.mark === "1" ? `${n + 1}. ` : it.mark === "-" ? "- " : `- [${done ? "x" : " "}] `;
          return [lead + text, ...under.map((words) => `${it.mark === "1" ? "   " : "  "}- ${words}`)].join("\n");
        })
        .join("\n");
    })
    .join("\n\n");
const copy = (doc) => JSON.parse(JSON.stringify(doc));

const reworded = (r, text) => {
  const words = text.split(" "),
    at = r.upTo(words.length),
    whole = !/[*_`~[\]()“”]/.test(words[at]);
  if (!whole) return text;
  const how = r.upTo(4);
  if (how === 0) words.splice(at, 1);
  else if (how === 1) words.splice(at, 0, r.one(WORDS), r.one(WORDS));
  else words[at] = wordIn(r);
  return words.join(" ") || "One.";
};
const CHANGES = [
  (r, doc) => doc.splice(r.upTo(doc.length + 1), 0, piece(r)),
  (r, doc) => doc.length > 1 && doc.splice(r.upTo(doc.length), 1),
  (r, doc) => doc.splice(r.upTo(doc.length), 0, ...doc.splice(r.upTo(doc.length), 1)),
  (r, doc) => {
    const it = r.one(doc);
    if (it.text) it.text = reworded(r, it.text).replace(it.is === "head" ? /[*_`~[\]]|\(http[^)]*\)/g : /$^/, "");
  },
  (r, doc) => {
    const lists = doc.filter(({ is }) => is === "list");
    if (!lists.length) return;
    const { items } = r.one(lists),
      it = r.one(items);
    if (!it) return;
    const how = r.upTo(7);
    if (how === 0) it.text = reworded(r, it.text);
    else if (how === 1) items.splice(items.indexOf(it), 1);
    else if (how === 2) items.splice(r.upTo(items.length), 0, { text: sentence(r), done: false, under: [] });
    else if (how === 3) items.splice(r.upTo(items.length), 0, ...items.splice(items.indexOf(it), 1));
    else if (how === 4) it.done = !it.done;
    else if (how === 5)
      it.under.splice(r.upTo(it.under.length + 1), it.under.length && r.odds(0.5) ? 1 : 0, sentence(r, 3));
    else if (it.under.length) it.under[0] = reworded(r, it.under[0]);
  },
  // A paragraph or an item split in two, or joined with the next.
  (r, doc) => {
    const at = doc.findIndex(({ is, text }) => is === "words" && /\. /.test(text));
    if (at < 0) return;
    const cut = doc[at].text.indexOf(". ") + 1;
    doc.splice(
      at,
      1,
      { is: "words", text: doc[at].text.slice(0, cut) },
      { is: "words", text: doc[at].text.slice(cut + 1) },
    );
  },
  (r, doc) => {
    const at = doc.findIndex(({ is }, i) => is === "words" && doc[i + 1]?.is === "words");
    if (at >= 0) doc.splice(at, 2, { is: "words", text: `${doc[at].text} ${doc[at + 1].text}` });
  },
  // An item set in under the one over it, one that comes out again, and one joined with the next.
  (r, doc) => {
    const lists = doc.filter(({ is, items }) => is === "list" && items.length > 1);
    if (!lists.length) return;
    const { items } = r.one(lists),
      at = 1 + r.upTo(items.length - 1),
      from = items.findIndex(({ under }) => under.length),
      how = r.upTo(3);
    if (how === 0) items[at - 1].under.push(...items.splice(at, 1).flatMap(({ text, under }) => [text, ...under]));
    else if (how === 1 && from >= 0) {
      const { text = "", under } = items[from];
      items.splice(
        from,
        1,
        { ...items[from], text, under: under.slice(1) },
        { text: under[0], done: false, under: [] },
      );
    } else if (!items[at].under.length && !items[at - 1].under.length)
      items[at - 1].text += ` ${items.splice(at, 1)[0].text}`;
  },
  (r, doc) => {
    const it = doc.find(({ is }) => is === "code");
    if (!it) return;
    const at = r.upTo(it.lines.length);
    if (r.odds(0.4)) it.lines[at] = it.lines[at].replace(/\d+/, String(r.upTo(99)));
    else it.lines.splice(at, r.upTo(2), `${r.one(WORDS)}();`);
  },
  (r, doc) => {
    const it = doc.find(({ is }) => is === "table");
    if (!it) return;
    const how = r.upTo(4),
      at = 1 + r.upTo(it.rows.length - 1);
    if (how === 0) it.rows[at][r.upTo(3)] = r.odds(0.5) ? wordIn(r) : `${r.one(WORDS)} ${r.upTo(99)}`;
    else if (how === 1 && it.rows.length > 2) it.rows.splice(at, 1);
    else if (how === 2)
      it.rows.splice(
        at,
        0,
        Array.from(it.rows[0], () => `${r.one(WORDS)} ${r.upTo(99)}`),
      );
    else if (it.rows[0].length > 1) for (const row of it.rows) row.splice(at % row.length, 1);
  },
];

// ---- what's shown of it

// Whether each star and tilde of some Markdown opens or closes something, by the rules of CommonMark, which look at the letters on both sides.
// The page's own reader is easier on them, and would take for bold what Herdr shows with its stars.
function allPair(text) {
  const kindOf = (c) => (!c || /\s/.test(c) ? 1 : /[\p{P}\p{S}]/u.test(c) ? 2 : 0);
  for (const line of text.split(/\n|(?<!\\)\|/)) {
    const said = line.replace(/^\s*[*+-] /, "").replace(/(`+)[^`]*\1/g, (code) => "x".repeat(code.length)),
      open = [];
    for (const { 0: run, index } of said.matchAll(/(?<!\\)(\*+|~~)/g)) {
      const [before, after] = [
          kindOf([...said.slice(0, index)].at(-1)),
          kindOf([...said.slice(index + run.length)][0]),
        ],
        opens = after !== 1 && (after !== 2 || before > 0),
        closes = before !== 1 && (before !== 2 || after > 0);
      if (closes && open.at(-1) === run) open.pop();
      else if (opens) open.push(run);
      else return false;
    }
    if (open.length) return false;
  }
  return true;
}

const flat = (text) =>
  text
    .replace(/\s+/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"');
const wordsOf = (block) => {
  if (block.kind === "text") return shown(block.text).flatMap(({ words }) => words.map(({ word }) => word));
  if (block.kind === "table")
    return block.text
      .split("\n")
      .filter((_, n) => n !== 1)
      .flatMap((row) => row.split("|").flatMap((cell) => cellWords(cell.trim()).map(({ word }) => word)));
  return [block.text];
};
const lettersOf = (list) => [...flat(list.join(""))].sort().join("");
// The letters that one has and the other doesn't.
const apart = (one, other) => {
  const left = [...lettersOf(other)],
    more = [...lettersOf(one)].filter((letter) => {
      const at = left.indexOf(letter);
      if (at >= 0) left.splice(at, 1);
      return at < 0;
    });
  return { more: more.join(""), missing: left.join("") };
};
// A woven piece without what was put in.
const without = (woven) =>
  woven.replace(/\u200a[^\u200a]*\u200a/g, "").replace(/^.*?~~[^\u2060\n]*\u2060[^\u2060]*\u2060[^\n]*(?:\n|$)/gm, "");
// The old words of a piece, from its new ones and what stood there.
function putBack(block, parts) {
  if (block.kind === "table") {
    // By its cells, since a row that's new was nothing.
    const isNew = (from, to) => parts.some((part) => part.from <= from && part.to >= to && part.from < part.to);
    let at = 0;
    const stayed = block.text.split("\n").flatMap((row, n) => {
      const start = at;
      at += row.length + 1;
      return n === 1
        ? []
        : [...row.matchAll(/[^|]+/g)].flatMap(({ 0: cell, index }) => {
            const from = start + index + /^\s*/.exec(cell)[0].length,
              text = cell.trim();
            return !text || isNew(from, from + text.length) ? [] : cellWords(text).map(({ word }) => word);
          });
    });
    return [...stayed, ...parts.map(({ was }) => was.replace(/\u2003|\n/g, ""))];
  }
  const its =
    block.kind === "text"
      ? shown(block.text).flatMap(({ words }) => words)
      : block.text.split("").map((word, from) => ({ word, from, to: from + 1 }));
  return [
    ...its
      .filter(
        ({ from, to }) =>
          !parts.some(
            (part) =>
              part.from < part.to &&
              !part.link &&
              from >= part.from &&
              to <= part.to &&
              (part.was || !part.old?.length),
          ),
      )
      .map(({ word }) => word),
    ...parts.filter(({ link }) => !link).map(({ was }) => was),
  ];
}
const NOTHING = [];
function check(was, now) {
  const old = splitBlocks(was).map(({ kind, text }) => ({ kind, text })),
    blocks = splitBlocks(now),
    { pieces, marks, whole, gone, moved, tables } = whatChanged(old, blocks);
  // All that was there: what stayed, what stood where something's new, and what went.
  const all = [...[...gone.values()].flat(), ...whole.flatMap((its) => its ?? [])].flatMap(wordsOf);
  for (const [n, block] of blocks.entries())
    if (!pieces[n] || pieces[n].length) all.push(...putBack(block, marks[n] ?? NOTHING));
  assert.deepEqual(apart(all, old.flatMap(wordsOf)), { more: "", missing: "" }, "the old words, put back");

  const isSetElsewhere = // A line that stands under another item now, which the one it was under doesn't say.
    [...moved.values()].some(({ way }) => way === "place") || marks.some((its) => its?.some(({ shifted }) => shifted));
  const before = new Set(old.map((it) => flat(wordsOf(it).join("")))),
    keys = old.map((it) => it.text);
  for (const [n, block] of blocks.entries()) {
    const text = block.text;
    if (moved.get(n)?.way !== "order" && marks[n] === null && !isSetElsewhere)
      assert.ok(before.has(flat(wordsOf(block).join(""))) || !pieces[n], "one that only moved is as it was");
    if (keys.filter((key) => key === text).length >= blocks.filter((it) => it.text === text).length)
      assert.notEqual(pieces[n]?.length, 0, `it was there already: ${text}`);
    if (!marks[n]?.length) continue;
    for (const { was, from, to, link } of marks[n]) {
      if (from < to && was && !link && block.kind !== "code")
        assert.notEqual(
          flat(was),
          flat(block.kind === "text" ? says(text.slice(from, to)) : text.slice(from, to)),
          "it changed",
        );
      assert.ok(from <= to && from >= 0 && to <= text.length, "it's in the piece");
      assert.ok(
        block.kind === "code" || !/\*\*|~~|\]\(|^\s*(?:[-*+]|\d+\.) /m.test(was),
        `no sign of Markdown shows: ${was}`,
      );
    }
    if (block.kind === "text") {
      const woven = wovenText(text, marks[n]);
      if (!woven) continue;
      const said = says(woven.text);
      assert.ok(!/\*\*|~~|\]\(/.test(said), `the woven one is still Markdown: ${woven.text}`);
      assert.ok(!allPair(text) || allPair(woven.text), `every star is part of a mark: ${JSON.stringify(woven.text)}`);
      assert.equal(flat(says(without(woven.text))), flat(says(text)), "a copy of it is what's there now");
      for (const [i, held] of woven.text.split("\u200a").entries())
        if (i % 2) assert.match(held, /^\s*~~[\s\S]*~~\s*$/, "all that was put in is crossed out");
      // And reads as crossed out, by what a page makes of it.
      const struck = shown(woven.text).flatMap(({ words }) =>
          words.filter(({ struck }) => struck).map(({ word }) => word),
        ),
        own = shown(text).flatMap(({ words }) => words.filter(({ struck }) => struck).map(({ word }) => word)),
        put = marks[n].filter(({ was, link, rows }) => was && !link && !rows).map(({ was }) => was);
      if (marks[n].every(({ link, rows }) => !link && !rows))
        assert.equal(lettersOf(struck), lettersOf([...own, ...put]), woven.text);
      for (const [k, { from, to }] of marks[n].entries())
        if (from < to)
          assert.equal(
            flat(without(woven.text.slice(woven.to(from), woven.toEnd(to)))),
            flat(text.slice(from, to)),
            `mark ${k} is on its words`,
          );
    }
    if (block.kind === "table" && tables[n]) {
      assert.ok(allPair(tables[n].text), `every star is part of a mark: ${JSON.stringify(tables[n].text)}`);
      assert.ok(!/\*\*|~~/.test(wordsOf({ kind: "table", text: tables[n].text }).join(" ")), tables[n].text);
    }
    if (block.kind === "code") {
      const woven = wovenCode(text, marks[n]);
      if (woven) assert.equal(liveCode({ text: woven.text }, woven.text).text, text);
    }
  }
  for (const { kind, text } of [...gone.values()].flat())
    if (kind === "text") {
      const drawn = shown(crossedText(text));
      assert.equal(flat(drawn.map(({ said }) => said).join("")), flat(says(text)), "one that's gone says what it did");
      assert.deepEqual(
        drawn.map(({ mark, box, depth }) => [mark, box, depth]),
        shown(text).map(({ mark, box, depth }) => [mark, box, depth]),
      );
      for (const { words } of drawn)
        assert.ok(
          words.every(({ word, struck }) => struck || !/[\p{L}\p{N}]/u.test(word)),
          crossedText(text),
        );
    }
}

const SEED = Number(process.env.SEED ?? 1),
  TIMES = Number(process.env.TIMES ?? 400);
test("the old words can be put back whole from what's shown, and nothing is said that isn't so", () => {
  for (let seed = SEED; seed < SEED + TIMES; seed++) {
    const r = randomly(seed),
      doc = Array.from({ length: 2 + r.upTo(9) }, () => piece(r)),
      now = copy(doc);
    for (let n = 1 + r.upTo(5); n > 0; n--) r.one(CHANGES)(r, now);
    if (!now.length) continue;
    const fails = (one, other) => {
      if (!one.length || !other.length) return null;
      try {
        check(write(one), write(other));
        return null;
      } catch (e) {
        return e;
      }
    };
    let e = fails(doc, now);
    if (!e) continue;
    // With all the pieces left out that it fails without, it can be read.
    for (const list of [doc, now])
      for (let i = list.length - 1; i >= 0; i--) {
        const [it] = list.splice(i, 1),
          its = fails(doc, now);
        if (its) e = its;
        else list.splice(i, 0, it);
      }
    e.message = `seed ${seed}: ${e.message}\n--- was\n${write(doc)}\n--- now\n${write(now)}`;
    throw e;
  }
});

test("one that was split or joined says nothing, and one word that changed is all that's marked", () => {
  const [split, join] = CHANGES.slice(5, 7);
  let split_ = 0,
    joined = 0,
    words = 0;
  for (let seed = SEED; seed < SEED + TIMES; seed++) {
    const r = randomly(seed),
      doc = Array.from({ length: 3 + r.upTo(6) }, () => piece(r)),
      blocks = (it) => splitBlocks(write(it));
    for (const change of [split, join]) {
      const now = copy(doc);
      change(r, now);
      if (now.length === doc.length) continue;
      const { pieces, gone } = whatChanged(blocks(doc), blocks(now)),
        parts = pieces.filter(Boolean).length + gone.size;
      if (change === split) split_ += parts > 0;
      else joined += parts > 0;
    }
    const now = copy(doc),
      it = now.find(({ is }) => is === "words");
    if (!it) continue;
    it.text = it.text.replace(/ (?:the|a|and|to) /, " zebra ");
    const { pieces, gone } = whatChanged(blocks(doc), blocks(now));
    words += pieces.filter(Boolean).length > 1 || gone.size > 0;
  }
  // One that's split in the middle of others like it can be taken for one of them.
  assert.ok(
    split_ <= TIMES * 0.02 && joined <= TIMES * 0.02,
    `${split_} split and ${joined} joined of ${TIMES} said more`,
  );
  assert.equal(words, 0);
});

test("another bullet, number, space, line ending or bold is no change", () => {
  for (let seed = SEED; seed < SEED + TIMES; seed++) {
    const r = randomly(seed),
      doc = Array.from({ length: 2 + r.upTo(9) }, () => piece(r)),
      was = write(doc),
      now = was
        .replace(/^( *)- /gm, r.one(["$1* ", "$1- ", "$1+ "]))
        .replace(/^(\d+)\. /gm, (_, n) => `${Number(n) + 0}) `)
        .replace(/\*\*([^*\n]+)\*\*/g, r.odds(0.5) ? "$1" : "__$1__")
        .replace(/([a-z]) (?=[a-z]+ )/, "$1  ")
        .replace(/\n/g, r.odds(0.5) ? "\r\n" : "\n"),
      { pieces, gone, moved } = whatChanged(...[was, now].map((text) => splitBlocks(splitFront(text).source)));
    const said = pieces.flatMap((parts, n) => (parts ? [`${n}: ${JSON.stringify(parts)}`] : []));
    assert.deepEqual(
      [said, [...gone.values()], [...moved]],
      [[], [], []],
      `seed ${seed}: ${JSON.stringify([said, [...gone.values()], [...moved]])}\n--- was\n${was}\n--- now\n${now}`,
    );
  }
});
