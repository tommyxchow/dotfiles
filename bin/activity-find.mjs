// What `activity find` goes through and how it ranks it. activity.mjs reads the log and prints; this turns the log's lines and
// the docs into things to find, each { kind, number, id, title, at, ended, by, link, near, more, opens }, and says which a few words mean.
import fs from "node:fs";
import path from "node:path";
import { KINDS, answersOf, asksOf, dayOf, entriesOf, heardIn } from "../herdr-app/shared/activity.js";
import { isHq, toldIn } from "../herdr-app/shared/decision.js";
import { DOC_FOLDERS } from "../herdr-app/shared/docs-page.js";
import { outsideCode, plain, slugsOf, splitBlocks, splitFront, withoutComments } from "../herdr-app/shared/markdown.js";
import { questionsIn } from "../herdr-app/shared/questions.js";
import { decisionsOf } from "../herdr-app/shared/stories.js";

// What --kind takes. A pick is a decision too, so `decided` has the answers as well.
export const FIND_KINDS = ["request", "answer", "doc", ...KINDS.map(({ id }) => id)];
export const isKind = (one, kind) => !kind || one.kind === kind || (kind === "decided" && one.kind === "answer");

const joined = (...words) => words.filter(Boolean).join("\n");
// What a link has that few others do: not its site, nor the folders and the ending of a doc.
const tellingIn = (link) => link.replace(/^https?:\/\/[^/]*\/?|^.*\/docs\//i, "").replace(/(?:\/plan)?\.md\b/i, "");

// `needing` is the docs that still ask something, so a request stands here where Home has it.
export function inLog(lines, needing) {
  const answers = answersOf(lines),
    asks = heardIn(asksOf(lines, true), answers, needing).map((one) => ({
      kind: "request",
      number: one.number,
      title: one.title,
      at: one.at,
      ended: [one.stands, one.more].filter(Boolean).join(": "),
      by: one.by,
      link: one.links[0] ?? "",
      links: one.links,
      near: one.said ?? "",
      more: joined(one.more, one.steps?.join("\n"), ...one.links.map(tellingIn)),
      opens: "page=home",
    }));
  // Each question once, told apart by its words as Activity does, since a doc counts its own from 1 again. One without `asked` is an
  // entry, which is found as itself.
  const all = entriesOf(lines),
    names = new Set([...all, ...asks].map(({ by }) => by).filter((by) => !isHq(by))),
    told = decisionsOf(all, names)
      .filter((one) => one.asked)
      .map((one) => {
        const its = (entry) => entry.answers?.find(({ id, key }) => (one.id ? id === one.id : key === one.key)),
          pick = one.pick || one.letter || "",
          over = one.over.map(({ letter, says }) => [letter, says].filter(Boolean).join(", ")).join("; "),
          choice = [one.says || (pick ? "" : one.note), over && `over ${over}`].filter(Boolean).join(", ");
        return {
          kind: "answer",
          number: `${one.id}${pick}`,
          title: one.title,
          at: one.at,
          ended: one.back
            ? `sent back: ${one.note}`
            : [choice, pick && one.note && `they said: ${one.note}`].filter(Boolean).join(". "),
          by: one.by,
          link: its(one.entries.findLast(its) ?? {})?.doc ?? "",
          near: joined(one.says, one.note),
          more: joined(one.why, ...one.over.map(({ says }) => says)),
          opens: `activity=${one.entries.at(-1).id}`,
        };
      });
  // An entry that only says what its answers do is found as those.
  const entries = all
    .filter((one) => !one.answers || !toldIn(one))
    .map((one) => {
      const [ended] = /^.*/.exec(one.more);
      return {
        kind: one.kind,
        id: one.id,
        title: one.title,
        at: one.at,
        ended,
        by: one.by,
        link: one.links[0] ?? "",
        links: one.links,
        near: "",
        more: joined(one.last, one.more, one.repo, ...one.links.map(tellingIn)),
        // What `ended` leaves out.
        rest: joined(one.more.slice(ended.length).trim(), one.last && `Said last: ${one.last}`),
        report: one.report,
        opens: `activity=${one.id}`,
      };
    });
  return [...asks, ...told, ...entries];
}

// ---- the docs

// Every doc the Docs page lists: those in its folders and in the folders right inside them (DOC_FOLDERS).
function docFiles(home, missed) {
  const within = (dir, isTop) => {
    try {
      return fs.readdirSync(dir, { withFileTypes: true }).filter(({ name }) => !name.startsWith("."));
    } catch (err) {
      // A link beside the tasks can go to a file.
      if (err.code !== "ENOENT" && (isTop || err.code !== "ENOTDIR")) missed(dir);
      return [];
    }
  };
  const docs = (dir, entries) =>
    entries.filter(({ name }) => /\.md$/i.test(name)).map(({ name }) => path.join(dir, name));
  return DOC_FOLDERS.flatMap((folder) => {
    const root = path.join(home, folder),
      entries = within(root, true),
      tasks = entries.filter((one) => one.isDirectory() || (one.isSymbolicLink() && !/\.md$/i.test(one.name)));
    return [
      ...docs(root, entries),
      ...tasks.flatMap(({ name }) => docs(path.join(root, name), within(path.join(root, name)))),
    ];
  });
}

const TOP = 12, // How many lines the title and the verdict are looked for in, as in Docs.
  VERDICT = /^\**verdict\**:\**\s*(.+)$/i,
  // Where a doc keeps the picks that were made, each as one line.
  MADE = /^(?:already )?(?:settled|decided|decisions?)\b/i,
  ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;
// A doc by its title and its parts, each heading with the choices of its question or the picks listed under it.
export function docIn(file, text, at) {
  const all = splitFront(text).source.split("\n"),
    lines = text.includes("<!--") ? withoutComments(all) : all;
  let title = "",
    verdict = "";
  // Both stand at the top, and neither is a part.
  for (const i of outsideCode(lines)) {
    if (i >= TOP || (title && verdict)) break;
    if (!title && /^# \S/.test(lines[i])) title = plain(lines[i].slice(2));
    else if (!verdict && VERDICT.test(lines[i])) {
      const end = lines.findIndex((line, at) => at > i && !line.trim());
      verdict = [VERDICT.exec(lines[i])[1], ...lines.slice(i + 1, end < 0 ? lines.length : end)].join(" ");
    }
  }
  const blocks = splitBlocks(lines.join("\n")),
    slugs = slugsOf(blocks),
    parts = [];
  for (const [i, { kind, text }] of blocks.entries()) {
    if (/^h\d$/.test(kind)) parts.push({ name: plain(text), more: [], to: slugs[i] });
    else if (kind === "text" && ITEM.test(text) && MADE.test(parts.at(-1)?.name ?? ""))
      parts.at(-1).more.push(plain(text));
  }
  for (const { id, title: asks, options } of questionsIn({ blocks })) {
    const name = plain(id ? `${id}. ${asks}` : asks),
      part = parts.find((one) => one.name === name) ?? { name, more: [] };
    if (!parts.includes(part)) parts.push(part);
    part.to = id ?? part.to; // As `tc-docs.read=<path>#<question or section>` takes it.
    part.more.push(...options.map((one) => plain(`${one.letter}. ${one.label.text} ${one.body.text}`)));
  }
  const link = file.replaceAll("\\", "/");
  return {
    kind: "doc",
    title: title || path.basename(file, path.extname(file)),
    at,
    ended: plain(verdict.replace(/^\*+\s*/, "")),
    by: "",
    link,
    near: parts.map(({ name }) => name).join("\n"),
    more: joined(path.basename(path.dirname(file)), ...parts.flatMap(({ more }) => more)),
    parts,
    opens: `read=${link}`,
  };
}
// `missed` is told each that's there and can't be read.
export const inDocs = (home, missed) =>
  docFiles(home, missed).flatMap((file) => {
    try {
      return [docIn(file, fs.readFileSync(file, "utf8"), fs.statSync(file).mtimeMs)];
    } catch (err) {
      // One deleted just now, or a folder with a doc's name, is no doc.
      if (err.code !== "ENOENT" && err.code !== "EISDIR") missed(file);
      return [];
    }
  });

// ---- the words

// Words of a question that say nothing of what it's about.
const SMALL = new Set(
  "a an and any are about at be been did do does for from had has have how i in is it its of on or our should that the their them there they this to was we were what when where which who why will with you your decide decided request requests".split(
    " ",
  ),
);
const SPLIT = /[^\p{L}\p{N}]+/u,
  WORD = /\d+(?:-\d+)+(?![\p{L}\p{N}])|[\p{L}\p{N}]+/gu, // A date is one word.
  // These are written with no spaces between the words.
  UNSPACED = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}ー]+$/u;
export function wordsOf(query) {
  const all = [...new Set(query.toLowerCase().match(WORD) ?? [])],
    telling = all.filter((word) => !SMALL.has(word));
  return telling.length ? telling : all;
}

// How well a word fits where it's found, and what a find in each field counts.
const WHOLE = 1,
  STARTS = 0.8,
  SLIP = 0.6,
  INSIDE = 0.4;
const IN_TITLE = 3,
  IN_NEAR = 2,
  IN_MORE = 1;
const isLetter = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
// "parcels" and "sorting" find "parcel" and "sorted".
const stemOf = (word) => word.replace(/(?<=\p{L}{3})(?:ing|ed|es|s|e)$/u, "");

// How well one word fits a text, from 0 to 1.
function fitOf(word) {
  // "7" isn't in "17" or "2026-11-07", and finds the answer "7b".
  if (/^\p{L}{0,2}\d/u.test(word)) {
    const whole = new RegExp(
      `(?<![\\p{L}\\p{N}]|\\d-)${word}${/\d$/.test(word) ? "[a-z]?" : ""}(?![\\p{L}\\p{N}]|-\\d)`,
      "iu",
    );
    return (text) => (whole.test(text) ? WHOLE : 0);
  }
  if (UNSPACED.test(word)) return (text) => (text.toLowerCase().includes(word) ? STARTS : 0);
  const stem = stemOf(word),
    at = new RegExp(stem, "gi");
  return (text) => {
    let best = 0;
    at.lastIndex = 0;
    for (let one; best < WHOLE && (one = at.exec(text));) {
      const starts = !isLetter(text[one.index - 1]);
      if (!starts)
        best =
          word.length > 3 && text.slice(one.index, one.index + word.length).toLowerCase() === word
            ? Math.max(best, INSIDE)
            : best;
      else {
        let end = at.lastIndex;
        while (isLetter(text[end])) end++;
        const its = text.slice(one.index, end).toLowerCase();
        if (its === word || stemOf(its) === stem) best = WHOLE;
        else if (its.startsWith(word) || stem.length > 3) best = Math.max(best, STARTS);
      }
    }
    return best;
  };
}

// Whether `b` is `a` with at most `most` letters more, less, other or swapped with the next.
export function isSlip(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return false;
  let two = [],
    one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let k = 1; k <= b.length; k++) {
      row[k] = Math.min(one[k] + 1, row[k - 1] + 1, one[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
      if (i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) row[k] = Math.min(row[k], two[k - 2] + 1);
    }
    if (Math.min(...row) > most) return false;
    [two, one] = [one, row];
  }
  return one[b.length] <= most;
}
// A word that's nowhere is taken for those a slip away from it, or that begin the same, as "animation" and "animate" do.
function nearly(word, known) {
  if (word.length < 4 || /\d/.test(word)) return null;
  const most = word.length > 7 ? 2 : 1,
    begins = word.slice(0, Math.max(5, Math.ceil(word.length * 0.6)));
  const near = [...known].filter(
    (one) => (word.length > 5 && one.startsWith(begins)) || (one.length > 3 && isSlip(word, one, most)),
  );
  if (!near.length) return null;
  const any = new RegExp(`(?<![\\p{L}\\p{N}])(?:${near.join("|")})(?![\\p{L}\\p{N}])`, "iu");
  return (text) => (any.test(text) ? SLIP : 0);
}

// The things a few words find, the best first, each { one, whole, fits }: `whole` says it has every word, and `fits` is how each word was looked for. With three words or more,
// two in three are enough. A word few things have says the most, and of two as good the newer is first.
export function find(things, said) {
  const query = said.replace(/\basks? (?=#?\d)/gi, "request "); // A session calls request 41 "ask 41".
  // What a line of this starts with, "request 41", "answer 20c" or an id, is that one.
  const id = query.trim().replace(/^\w+ (?=[\w-]+-)/, ""),
    named = query.trim().toLowerCase(),
    exact = things.filter(
      (one) =>
        one.id === id ||
        one.link === query.trim() ||
        one.links?.includes(query.trim()) ||
        (one.number !== undefined &&
          [`${one.kind} ${one.number}`, `${one.kind} ${parseInt(one.number, 10)}`].includes(named)),
    );
  if (exact.length) return exact.map((one) => ({ one, whole: true, fits: [] }));
  const words = wordsOf(query);
  if (!words.length) return [];
  const measure = (fit) =>
    things.map((one) => {
      const top = IN_TITLE * Math.max(fit(one.title), one.number === undefined ? 0 : fit(`${one.kind} ${one.number}`));
      // The long words are read only where they can add something.
      if (top >= IN_NEAR) return top;
      const near = Math.max(top, one.near && IN_NEAR * fit(one.near));
      return near >= IN_MORE ? near : Math.max(near, IN_MORE * fit(one.more), one.by && IN_MORE * fit(one.by));
    });
  // Every word of some texts. The stories are gone through only for one that isn't in a title either.
  const saidIn = (textOf) => {
      const all = new Set();
      for (const one of things) for (const word of textOf(one).toLowerCase().split(SPLIT)) all.add(word);
      return all;
    },
    texts = [(one) => `${one.title} ${one.near}`, (one) => one.more],
    known = [];
  const looks = words.map((word) => {
    const fit = fitOf(word),
      found = measure(fit);
    if (found.some(Boolean)) return { fit, found };
    for (const [i, textOf] of texts.entries()) {
      const near = nearly(word, (known[i] ??= saidIn(textOf)));
      if (near) return { fit: near, found: measure(near) };
    }
    return { fit, found };
  });
  const scores = looks.map(({ found }) => found),
    fits = looks.map(({ fit }) => fit);
  const tells = scores.map((found) => Math.log(1 + things.length / (1 + found.filter(Boolean).length))),
    most = IN_TITLE * tells.reduce((sum, one) => sum + one, 0),
    enough = words.length < 3 ? words.length : Math.ceil((words.length * 2) / 3);
  return things
    .map((one, i) => {
      const has = scores.filter((found) => found[i]).length,
        score = (scores.reduce((sum, found, w) => sum + tells[w] * found[i], 0) / most) * (has / words.length);
      return { one, whole: has === words.length, fits, has, score };
    })
    .filter(({ has }) => has >= enough)
    .sort((a, b) => b.score - a.score || b.one.at - a.one.at);
}

// A thing found, as `activity find` says it. A doc is named and opened at the part that has the words, unless its title says as
// much, and ends in the pick they're in, where one is settled there.
export function asFound({ one, fits }) {
  if (!one.parts) return one;
  const sum = (...texts) => fits.reduce((all, fit) => all + Math.max(0, ...texts.map(fit)), 0),
    best = (list, score) => list.map((it) => ({ it, is: score(it) })).sort((a, b) => b.is - a.is)[0],
    found = best(one.parts, ({ name, more }) => sum(one.title, name, ...more) + sum(name) / 100);
  if (!(found?.is > sum(one.title) + fits.length / 100)) return one;
  const { name, more, to } = found.it,
    at = to ? `#${to}` : "",
    pick = MADE.test(name) ? best(more, (line) => sum(line)) : null;
  return {
    ...one,
    title: `${one.title}: ${name}`,
    ended: pick?.is ? pick.it.replace(ITEM, "") : one.ended,
    link: one.link + at,
    opens: one.opens + at,
  };
}

const CUT = 140,
  short = (words) => {
    const line = words.replace(/\s+/g, " ").trim();
    return line.length > CUT ? `${line.slice(0, CUT - 1).trimEnd()}…` : line;
  };
export const lineOf = (one) =>
  [
    `${one.kind} ${one.number ?? one.id ?? ""}`.trim(),
    dayOf(one.at),
    short(one.title),
    short(one.ended),
    ...(one.link ? [one.link] : []),
  ].join(" | ");
