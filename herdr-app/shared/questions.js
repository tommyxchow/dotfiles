// The questions a doc asks. Agents already write one as a
// heading or a bold line, then lettered choices: "- **a. Yes.** Recommended: it's quicker." or
// "- **3a (recommended): yes.** It's quicker.", with "(recommended)" at the letter or at either side
// of the name's end, so nothing here asks for a new format. No host
// calls, so Node tests it directly.
// Docs draws them (tc-docs/questions.js), and bin/phone-doc.mjs puts them in a phone's PDF.

import { together } from "./carry-on.js";
import { capital } from "./decision.js";
import { hash, isFiller, joining, plain } from "./markdown.js";

// "a" has to be marked as a letter, with a stop after it or "(recommended)", or "a day later" would count.
const CHOICE =
  /^[-*+][ \t]+\*\*([A-Z]{0,2}\d+)?([a-z])(?:[.):]|(?=[ \t]*\(recommended\)))[ \t]*(\(recommended\)[.:]?)?[ \t]*([^*]*?)([ \t]*\(recommended\)[.:]?)?\*\*:?[ \t]*(\(recommended\)[.:,]?[ \t]*)?(?:[-–—][ \t]+)?/i;
// What looks like a choice to a reader, read here or not.
const LETTERED = /^[-*+][ \t]+\*\*([A-Z]{0,2}\d+)?([a-z])(?:[.):]|[ \t]*\()/i;
export const PLAIN_HEADING = /^(?:the |your )?(?:options|choices|picks?|answers?)[.:]?$/i;
const NUMBER = /^([A-Z]{0,2}\d+)[.):]\s+/;
// Only to open a sentence or after a comma or dash, since "Not recommended:" says the opposite. "Recommended, as
// reworked:" and "Recommended, and live:" are too, where "Recommended, if it rains:" or ", as long as it's dry:" is only sometimes.
const REASON =
  /(^[ \t\n]*|[.!?;,)]["')*]*[ \t\n]+|[-–—][ \t]+|\n[ \t]*)(\*?)recommended(?:(?:, (?:as|now|still|again)|(,? and))\b(?![^:]*\b(?:long as|soon as|if|unless|until|only|when|once|but|not)\b)[^:.;,\n]{0,30})?:[ \t]*/i;

// A list of what was already built, for a veto: its heading or a label right above says so, or most of its items have a
// sentence saying what he'd get instead. "Denser, instead of a card" only compares.
const BUILT = /\b(?:built this way|say if not)\b/i,
  LABEL = /^\W*(?:built this way|say if not)\b/i;
const INSTEAD = /[.;:!?]["”')*]*\s+(?:instead|otherwise)\b(?!\s+of\b)/i;

// The end of a question's heading, "## 231. What stands beside it? (live now)", for a look that's already live with the pick, so nothing waits
// on the answer. That exact mark is all that says so. HQ's board has it too (tc-side/asks.js).
const LIVE = /\s*\(live now\)$/;
// The choice that's live already, as "All three show where the tab would land, and a is live now." says over them. Keeping it takes no work.
const IS_LIVE = /(?:^|[\s(])([a-z]) is (?:already live|live (?:now|already))\b/;

// Part of a choice's source as it's drawn, and where a range of that source lands in it: null
// for one outside. `cuts` are the stretches left out.
function part(source, from, to, cuts = []) {
  const kept = [];
  let at = from;
  for (const [a, b] of [...cuts, [to, to]]) {
    if (a > at) kept.push([at, a]);
    at = Math.max(at, b);
  }
  return placed(kept.map(([a, b]) => source.slice(a, b)).join(""), kept);
}
function placed(text, kept) {
  const place = (offset) => kept.reduce((n, [a, b]) => n + Math.max(0, Math.min(offset, b) - a), 0);
  return {
    text,
    kept,
    range: (a, b) => {
      const drawn = [place(a), place(b)];
      return drawn[1] > drawn[0] ? drawn : null;
    },
  };
}

function choice(block) {
  const m = block.kind === "text" && CHOICE.exec(block.text);
  if (!m) return null;
  const source = block.text,
    from = m[0].length,
    [, , , byLetter, label, inName = "", byName] = m,
    tagged = byLetter || inName || byName;
  const labelAt = source.indexOf("**", source.indexOf("**") + 2) - inName.length - label.length;
  const said = REASON.exec(source.slice(from)),
    cuts = [];
  // A reason set in stars keeps its word, since cutting it would leave a star alone.
  if (said && !said[2]) {
    const at = from + said.index + said[1].length,
      // What comes after "and" is a fact of its own, so "Live:" stays.
      and = said[3] && "recommended".length + said[3].length + 1;
    cuts.push([at, at + (and || said[0].length - said[1].length)]);
  }
  // The lines under a choice are set in as far as its bullet, which would make them code here.
  for (const line of source.matchAll(/\n( {1,3})(?=\S)/g))
    if (line.index >= from) cuts.push([line.index + 1, line.index + 1 + line[1].length]);
  // The words after a name go on a line of their own, so the mark that joined them goes: "**b. A review first**, then live".
  // CHOICE has taken a colon or a dash there already.
  const joins = label.trim() ? joining(source.slice(from)) : 0,
    joined = joins || (label.trim() && /[,;:–—-][ \t]*(?:\*\*)?[ \t]*$/.test(m[0]));
  if (joins) cuts.push([from, from + joins]);
  cuts.sort((a, b) => a[0] - b[0]);
  const body = part(source, from, source.length, cuts);
  if (joined) body.text = capital(body.text);
  if (said && !said[2]) {
    const at = body.range(0, cuts.find(([a]) => a >= from + said.index)[1])?.[1] ?? 0;
    if (!/[,–—-]\s*$/.test(said[1]))
      body.text = body.text.slice(0, at) + body.text.slice(at, at + 1).toUpperCase() + body.text.slice(at + 1);
  }
  const word = source.toLowerCase().indexOf("recommended", tagged ? 0 : said ? from + said.index : source.length);
  return {
    number: m[1] ?? null,
    letter: m[2].toLowerCase(),
    recommended: Boolean(tagged || said),
    tagAt: word < 0 ? null : [word, word + 11],
    label: part(source, labelAt, labelAt + label.length),
    body,
  };
}

// Where a choice says it's the one advised, as { letter, from, to } with what comes before the reason, or null.
export function adviceIn(text) {
  const its = choice({ kind: "text", text });
  if (!its?.tagAt) return null;
  const [word, end] = its.tagAt,
    from = word - (text[word - 1] === "(" ? 1 : 0),
    // "Recommended, as before:" goes to its colon.
    more = /^(?:, (?:as|now|still|again)\b[^:.;,\n]{0,30}:|\)?[.:,]?)[ \t]*/.exec(text.slice(end))[0];
  return { letter: its.letter, from, to: end + more.length };
}

// What a block would name a question under it: a heading, or a bold line with a number.
function named(block, at) {
  const heading = block.kind === "h2" || block.kind === "h3",
    bold = block.kind === "text" && /^\*\*(.+?)\*\*/.exec(block.text)?.[1];
  const whole = heading ? block.text.trim() : bold ? plain(bold) : null,
    words = whole?.replace(LIVE, ""),
    number = words && NUMBER.exec(words)?.[1];
  return words && (heading || number)
    ? {
        id: number ?? null,
        level: heading ? Number(block.kind[1]) : 4,
        title: number ? words.replace(NUMBER, "") : words,
        at,
        ...(LIVE.test(whole) && { live: true }),
      }
    : null;
}

// The choices that start at block `i`, in order from a. A picture or a block of code may sit between
// two of them, and after code so may the rest of the choice's words, up to a heading or a bullet.
function choicesAt(blocks, i) {
  const options = [];
  let coded = false;
  for (let at = i; at < blocks.length; at++) {
    const { kind, text } = blocks[at];
    if (options.length && kind === "code") {
      coded = true;
      continue;
    }
    if (
      options.length &&
      (kind === "image" || (coded && kind === "text" && !named(blocks[at]) && !/^[-*+][ \t]/.test(text)))
    )
      continue;
    const next = choice(blocks[at]);
    if (
      !next ||
      next.letter !== String.fromCharCode(97 + options.length) ||
      (options.length && next.number !== options[0].number)
    )
      break;
    options.push({ ...next, at });
    coded = false;
  }
  // Where choices are letters over their pictures, what each picture shows is all its choice says. That's only so when every
  // one with no words has a single picture right under it: one for them all, or one over each, isn't theirs. "Screenshot",
  // or the same words on two, says nothing.
  const isPicture = (at) => blocks[at]?.kind === "image",
    bare = options.filter((o) => !o.label.text.trim() && !o.body.text.trim()),
    shows = bare.map(({ at }) => plain(blocks[at + 1]?.alt ?? ""));
  if (!isPicture(i - 1) && bare.every(({ at }) => isPicture(at + 1) && !isPicture(at + 2)))
    bare.forEach((o, n) => {
      if (!isFiller(shows[n]) && shows.indexOf(shows[n]) === shows.lastIndexOf(shows[n])) o.shows = shows[n];
    });
  return options;
}

// One of them that says it's the one that came of it, as "**b. By the time.** Built: the left says…".
const CAME_OF_IT = /\*\*\s*(?:built|picked|chosen):/i;
// What's live can still be asked about, as "Built: it's live now" beside two others is, so it's only settled where nothing in its section asks.
const ASKS = /\?|\b(?:pick|choose|which|tell me|say|your call|do you|you want)\b/i;
function asksNothing(blocks, items) {
  const isHeading = (block) => /^h[1-6]$/.test(block?.kind ?? "");
  let from = items[0],
    to = items.at(-1) + 1;
  while (from > 0 && !isHeading(blocks[from])) from--;
  while (to < blocks.length && !isHeading(blocks[to])) to++;
  return !blocks.slice(from, to).some((block) => ASKS.test(block.text ?? ""));
}
// Whether lettered bullets, `items` as block indexes, tell him what was built rather than ask him to pick one. Each is
// its own item there, so drawn as choices, "no c" would have no place to go and a pick would drop the one before it.
// Anything that sounds like asking keeps it a question, since one that's hidden never gets its answer.
function builtAlready(blocks, items, title) {
  let above = items[0] - 1;
  while (blocks[above]?.kind === "image") above--;
  const { kind, text = "" } = blocks[above] ?? {},
    lead = kind === "text" && !/^\s*(?:[-*+]|\d+[.)])\s/.test(text) ? text : "";
  if (`${title} ${lead}`.includes("?") || items.some((i) => choice(blocks[i])?.recommended)) return false;
  return (
    BUILT.test(title) ||
    LABEL.test(lead) ||
    (items.some((i) => CAME_OF_IT.test(blocks[i].text)) && asksNothing(blocks, items)) ||
    items.filter((i) => INSTEAD.test(blocks[i].text)).length * 2 > items.length
  );
}

// A question that says "can't be undone" needs an answer of its own, so nothing that takes every recommended choice at once takes its.
const ALONE = /\b(?:can['’]t|cannot) be undone\b/i;
export const needsOwnAnswer = (words) => ALONE.test(words.replace(/[*_`]/g, "").replace(/\s+/g, " "));

// Where what's said about a question ends: at the next one, or a heading as big as its own.
function endOf(blocks, at, level) {
  while (
    at < blocks.length &&
    !(
      LETTERED.test(blocks[at].text ?? "") ||
      named(blocks[at])?.id ||
      (/^h[1-6]$/.test(blocks[at].kind) &&
        (Number(blocks[at].kind[1]) <= level || /^(?:already )?settled$/i.test(blocks[at].text.trim())))
    )
  )
    at++;
  return at;
}

// Each is { key, id, title, options }, with `alone` on one that needs its own answer and `live` on one about what's live already, `kept` the choice that's live now: `id` is its number, "20" or "R1", or null, and each option's
// `at` is its block, as the question's own is the one that names it. `key` stays the same while the
// question and what its choices say do, so a pick never moves to a choice that now says something else. For one with no words
// that's what its picture shows and which file it is, since "Option A" stays when the files are swapped.
const known = together("docs.questions", globalThis.TC_DOCS_CODE, () => new WeakMap());
function read(doc) {
  if (known.has(doc)) return known.get(doc);
  const found = [],
    taken = new Set(),
    { blocks } = doc;
  // `above` still names a second numbered set under one heading, and `section` is the numbered
  // heading a plain "### Options" under it belongs to.
  let name = null,
    above = null,
    section = null;
  for (let i = 0; i < blocks.length; i++) {
    const options = choicesAt(blocks, i),
      number = options[0]?.number,
      by = name ?? (number ? above : null);
    const id = number ?? by?.id;
    if (
      options.length > 1 &&
      by &&
      (id ||
        !builtAlready(
          blocks,
          options.map((o) => o.at),
          by.title,
        ))
    ) {
      const base = [
        id,
        by.title,
        ...options.map(
          (o) => o.letter + (o.label.text || o.body.text || `${o.shows ?? ""}${blocks[o.at + 1]?.src ?? ""}`),
        ),
      ].join("|");
      let key = hash(base);
      for (let n = 2; taken.has(key); n++) key = hash(`${base}|${n}`);
      taken.add(key);
      const from = Math.max(by.at, (found.at(-1)?.options.at(-1).at ?? -1) + 1),
        over = blocks.slice(from, options[0].at).map((block) => plain(block.text ?? "")),
        kept = by.live
          ? options.find((o) => o.recommended)?.letter
          : over.map((text) => IS_LIVE.exec(text)?.[1]).find((letter) => options.some((o) => o.letter === letter)),
        alone = needsOwnAnswer(
          [
            by.title,
            ...blocks.slice(from, endOf(blocks, options.at(-1).at + 1, by.level)).map((block) => block.text ?? ""),
          ].join("\n"),
        );
      found.push({
        id,
        title: by.title,
        key,
        options,
        at: by.at,
        ...(alone && { alone }),
        ...(by.live && { live: true }),
        ...(kept && { kept }),
      });
      above = by;
      name = section = null;
      i = options.at(-1).at;
      continue;
    }
    const next = named(blocks[i], i);
    if (!next) continue;
    if (next.id) section = next;
    else if (section && next.level <= section.level) section = null;
    name = PLAIN_HEADING.test(next.title) ? (section ?? name ?? next) : next;
  }
  // Next to another choice with its number, since a lone "**21a.** Answer from the doc" records a decision.
  const asked = new Set(found.flatMap((q) => q.options.map((o) => blocks[o.at])));
  const left = blocks.flatMap((block, i) => {
    const m = block.kind === "text" && LETTERED.exec(block.text);
    return block.kind === "image" ? [] : [m && { number: m[1], letter: m[2], at: i, asked: asked.has(block) }];
  });
  // One that carries on from another list's letters, at q say, is never read above, so its whole run is judged here.
  for (let i = 0, title = ""; i < left.length; i++) {
    if (!left[i] || left[i].number || left[i].asked) continue;
    const run = [];
    for (let n = i; left[n] && !left[n].number && !left[n].asked; n++) run.push(left[n]);
    for (let n = run[0].at - 1; n >= 0; n--)
      if (/^h[1-6]$/.test(blocks[n].kind)) {
        title = blocks[n].text;
        break;
      }
    if (
      builtAlready(
        blocks,
        run.map((m) => m.at),
        title,
      )
    )
      for (const m of run) m.asked = true;
    i += run.length - 1;
  }
  const beside = (m, other) => other && other.number === m.number && other.letter !== m.letter;
  const result = {
    found,
    missed: left.some((m, i) => m && !m.asked && (beside(m, left[i - 1]) || beside(m, left[i + 1]))),
  };
  known.set(doc, result);
  return result;
}
export const questionsIn = (doc) => read(doc).found;
// Whether the doc has choices that couldn't be read as a question, so it may still be asking.
export const missedSome = (doc) => read(doc).missed;
// What's read of a doc's questions, to save as JSON and to take back later (tc-docs/saved-docs.js).
export const questionsToSave = (doc) => read(doc);
export function recallQuestions(doc, { found, missed }) {
  const again = ({ text, kept }) => placed(text, kept),
    option = (o) => ({ ...o, label: again(o.label), body: again(o.body) });
  known.set(doc, { found: found.map((q) => ({ ...q, options: q.options.map(option) })), missed });
}
