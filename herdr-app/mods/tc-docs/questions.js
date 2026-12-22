// The questions a doc asks. Agents already write one as a
// heading or a bold line, then lettered choices: "- **a. Yes.** Recommended: it's quicker." or
// "- **3a (recommended): yes.** It's quicker.", with "(recommended)" at the letter or at either side
// of the name's end, so nothing here asks for a new format. No host
// calls, so Node tests it directly.

import { hash, plain } from "./shared/markdown.js";
import { BARE_ASK, numbered } from "./docs.js";
import { isFiller } from "./shared/page.js";

export { isAnswered, answerText } from "./shared/answer-text.js";

// "a" has to be marked as a letter, with a stop after it or "(recommended)", or "a day later" would count.
const CHOICE = /^[-*+][ \t]+\*\*([A-Z]{0,2}\d+)?([a-z])(?:[.):]|(?=[ \t]*\(recommended\)))[ \t]*(\(recommended\)[.:]?)?[ \t]*([^*]*?)([ \t]*\(recommended\)[.:]?)?\*\*:?[ \t]*(\(recommended\)[.:,]?[ \t]*)?(?:[-–—][ \t]+)?/i;
// What looks like a choice to a reader, read here or not.
const LETTERED = /^[-*+][ \t]+\*\*([A-Z]{0,2}\d+)?([a-z])(?:[.):]|[ \t]*\()/i;
const PLAIN_HEADING = /^(?:the |your )?(?:options|choices|picks?|answers?)[.:]?$/i;
const NUMBER = /^([A-Z]{0,2}\d+)[.):]\s+/;
// Only to open a sentence or after a comma or dash, since "Not recommended:" says the opposite. "Recommended, as
// reworked:" is one too, where "Recommended, if it rains:" or ", as long as it's dry:" is only sometimes.
const REASON = /(^[ \t\n]*|[.!?;,)]["')*]*[ \t\n]+|[-–—][ \t]+|\n[ \t]*)(\*?)recommended(?:, (?:as|now|still|again)\b(?![^:]*\b(?:long as|soon as|if|unless|until|only|when|once|but|not)\b)[^:.;,\n]{0,30})?:[ \t]*/i;

// A list of what was already built, for a veto: its heading or a label right above says so, or most of its items have a
// sentence saying what he'd get instead. "Denser, instead of a card" only compares.
const BUILT = /\b(?:built this way|say if not)\b/i, LABEL = /^\W*(?:built this way|say if not)\b/i;
const INSTEAD = /[.;:!?]["”')*]*\s+(?:instead|otherwise)\b(?!\s+of\b)/i;

// Part of a choice's source as it's drawn, and where a range of that source lands in it: null
// for one outside. `cuts` are the stretches left out.
function part(source, from, to, cuts = []) {
  const kept = [];
  let at = from;
  for (const [a, b] of [...cuts, [to, to]]) { if (a > at) kept.push([at, a]); at = Math.max(at, b); }
  const text = kept.map(([a, b]) => source.slice(a, b)).join("");
  const place = (offset) => kept.reduce((n, [a, b]) => n + Math.max(0, Math.min(offset, b) - a), 0);
  return { text, range: (a, b) => { const drawn = [place(a), place(b)]; return drawn[1] > drawn[0] ? drawn : null; } };
}

function choice(block) {
  const m = block.kind === "text" && CHOICE.exec(block.text);
  if (!m) return null;
  const source = block.text, from = m[0].length, [, , , byLetter, label, inName = "", byName] = m, tagged = byLetter || inName || byName;
  const labelAt = source.indexOf("**", source.indexOf("**") + 2) - inName.length - label.length;
  const said = REASON.exec(source.slice(from)), cuts = [];
  // A reason set in stars keeps its word, since cutting it would leave a star alone.
  if (said && !said[2]) { const at = from + said.index + said[1].length; cuts.push([at, at + said[0].length - said[1].length]); }
  // The lines under a choice are set in as far as its bullet, which would make them code here.
  for (const line of source.matchAll(/\n( {1,3})(?=\S)/g)) if (line.index >= from) cuts.push([line.index + 1, line.index + 1 + line[1].length]);
  cuts.sort((a, b) => a[0] - b[0]);
  const body = part(source, from, source.length, cuts);
  if (said && !said[2]) {
    const at = body.range(0, cuts.find(([a]) => a >= from + said.index)[1])?.[1] ?? 0;
    if (!/[,–—-]\s*$/.test(said[1])) body.text = body.text.slice(0, at) + body.text.slice(at, at + 1).toUpperCase() + body.text.slice(at + 1);
  }
  const word = source.toLowerCase().indexOf("recommended", tagged ? 0 : said ? from + said.index : source.length);
  return { number: m[1] ?? null, letter: m[2].toLowerCase(), recommended: Boolean(tagged || said), tagAt: word < 0 ? null : [word, word + 11], label: part(source, labelAt, labelAt + label.length), body };
}

// What a block would name a question under it: a heading, or a bold line with a number.
function named(block) {
  const heading = block.kind === "h2" || block.kind === "h3", bold = block.kind === "text" && /^\*\*(.+?)\*\*/.exec(block.text)?.[1];
  const words = heading ? block.text : bold ? plain(bold) : null, number = words && NUMBER.exec(words)?.[1];
  return words && (heading || number) ? { id: number ?? null, level: heading ? Number(block.kind[1]) : 4, title: number ? words.replace(NUMBER, "") : words } : null;
}

// The choices that start at block `i`, in order from a. A picture or a block of code may sit between
// two of them, and after code so may the rest of the choice's words, up to a heading or a bullet.
function choicesAt(blocks, i) {
  const options = [];
  let coded = false;
  for (let at = i; at < blocks.length; at++) {
    const { kind, text } = blocks[at];
    if (options.length && kind === "code") { coded = true; continue; }
    if (options.length && (kind === "image" || (coded && kind === "text" && !named(blocks[at]) && !/^[-*+][ \t]/.test(text)))) continue;
    const next = choice(blocks[at]);
    if (!next || next.letter !== String.fromCharCode(97 + options.length) || (options.length && next.number !== options[0].number)) break;
    options.push({ ...next, at }); coded = false;
  }
  // Where choices are letters over their pictures, what each picture shows is all its choice says. That's only so when every
  // one with no words has a single picture right under it: one for them all, or one over each, isn't theirs. "Screenshot",
  // or the same words on two, says nothing.
  const isPicture = (at) => blocks[at]?.kind === "image", bare = options.filter((o) => !o.label.text.trim() && !o.body.text.trim()), shows = bare.map(({ at }) => plain(blocks[at + 1]?.alt ?? ""));
  if (!isPicture(i - 1) && bare.every(({ at }) => isPicture(at + 1) && !isPicture(at + 2))) bare.forEach((o, n) => { if (!isFiller(shows[n]) && shows.indexOf(shows[n]) === shows.lastIndexOf(shows[n])) o.shows = shows[n]; });
  return options;
}

// Whether lettered bullets, `items` as block indexes, tell him what was built rather than ask him to pick one. Each is
// its own item there, so drawn as choices, "no c" would have no place to go and a pick would drop the one before it.
// Anything that sounds like asking keeps it a question, since one that's hidden never gets its answer.
function builtAlready(blocks, items, title) {
  let above = items[0] - 1;
  while (blocks[above]?.kind === "image") above--;
  const { kind, text = "" } = blocks[above] ?? {}, lead = kind === "text" && !/^\s*(?:[-*+]|\d+[.)])\s/.test(text) ? text : "";
  if (`${title} ${lead}`.includes("?") || items.some((i) => choice(blocks[i])?.recommended)) return false;
  return BUILT.test(title) || LABEL.test(lead) || items.filter((i) => INSTEAD.test(blocks[i].text)).length * 2 > items.length;
}

// Each is { key, id, title, options }: `id` is its number, "20" or "R1", or null, and each option's
// `at` is its block, as the question's own is the one that names it. `key` stays the same while the
// question and what its choices say do, so a pick never moves to a choice that now says something else.
const known = new WeakMap();
function read(doc) {
  if (known.has(doc)) return known.get(doc);
  const found = [], taken = new Set(), { blocks } = doc;
  // `above` still names a second numbered set under one heading, and `section` is the numbered
  // heading a plain "### Options" under it belongs to.
  let name = null, above = null, section = null;
  for (let i = 0; i < blocks.length; i++) {
    const options = choicesAt(blocks, i), number = options[0]?.number, by = name ?? (number ? above : null);
    const id = number ?? by?.id;
    if (options.length > 1 && by && (id || !builtAlready(blocks, options.map((o) => o.at), by.title))) {
      const base = [id, by.title, ...options.map((o) => o.letter + (o.label.text || o.body.text))].join("|");
      let key = hash(base);
      for (let n = 2; taken.has(key); n++) key = hash(`${base}|${n}`);
      taken.add(key);
      found.push({ id, title: by.title, key, options, at: by.at });
      above = by; name = section = null;
      i = options.at(-1).at;
      continue;
    }
    const next = named(blocks[i]);
    if (!next) continue;
    next.at = i;
    if (next.id) section = next;
    else if (section && next.level <= section.level) section = null;
    name = PLAIN_HEADING.test(next.title) ? section ?? name ?? next : next;
  }
  // Next to another choice with its number, since a lone "**21a.** Answer from the doc" records a decision.
  const asked = new Set(found.flatMap((q) => q.options.map((o) => blocks[o.at])));
  const left = blocks.flatMap((block, i) => { const m = block.kind === "text" && LETTERED.exec(block.text); return block.kind === "image" ? [] : [m && { number: m[1], letter: m[2], at: i, asked: asked.has(block) }]; });
  // One that carries on from another list's letters, at q say, is never read above, so its whole run is judged here.
  for (let i = 0, title = ""; i < left.length; i++) {
    if (!left[i] || left[i].number || left[i].asked) continue;
    const run = [];
    for (let n = i; left[n] && !left[n].number && !left[n].asked; n++) run.push(left[n]);
    for (let n = run[0].at - 1; n >= 0; n--) if (/^h[1-6]$/.test(blocks[n].kind)) { title = blocks[n].text; break; }
    if (builtAlready(blocks, run.map((m) => m.at), title)) for (const m of run) m.asked = true;
    i += run.length - 1;
  }
  const beside = (m, other) => other && other.number === m.number && other.letter !== m.letter;
  const result = { found, missed: left.some((m, i) => m && !m.asked && (beside(m, left[i - 1]) || beside(m, left[i + 1]))) };
  known.set(doc, result);
  return result;
}
export const questionsIn = (doc) => read(doc).found;
// Where a question's own words are: at its title, or at its first choice where the title is over the
// question before it too, as one "## Picks" is over 1a, 1b, 2a and 2b.
const wordsAt = (all, q) => (q.at <= (all[all.indexOf(q) - 1]?.options.at(-1).at ?? -1) ? q.options[0].at : q.at);
// Where to start reading a question: at the pictures and tables right above it, which are what it's
// about, or above the first of a run of questions that share them. With none there, at its own words.
export function startOf(doc, question) {
  const all = questionsIn(doc), own = (q) => wordsAt(all, q), shows = (i) => ["image", "table"].includes(doc.blocks[i]?.kind);
  let first = question;
  for (let i = all.indexOf(question) - 1; i >= 0 && all[i].options.at(-1).at + 1 === own(first); i--) first = all[i];
  let at = own(first);
  while (shows(at - 1)) at--;
  return at < own(first) ? at : own(question);
}
// Where a question after the first begins, as block indexes, for the line that sets it off from the one
// before: at what it's about, or at its own words where that's shared, and above a heading right over it.
const begins = new WeakMap();
export function breaksIn(doc) {
  if (begins.has(doc)) return begins.get(doc);
  const at = questionsIn(doc).slice(1).map((question, i) => {
    const after = questionsIn(doc)[i].options.at(-1).at, start = startOf(doc, question), own = start > after ? start : wordsAt(questionsIn(doc), question);
    return own - 1 > after && /^h\d$/.test(doc.blocks[own - 1].kind) ? own - 1 : own;
  });
  begins.set(doc, new Set(at));
  return begins.get(doc);
}
// Whether the doc has choices that couldn't be read as a question, so it may still be asking.
export const missedSome = (doc) => read(doc).missed;

// What a doc asks, for a list that shows it away from the doc: its verdict's words, or where those are only numbers, as in
// "needs you: 41 and 42" or "answer question 41", the questions themselves.
export function askOf(doc) {
  const words = doc.verdict.text, said = plain(words);
  if (!BARE_ASK.test(said)) return words;
  const asked = questionsIn(doc), spelled = ({ id, title }) => `${id}. ${title}${/[.?!…:][)"”’]*$/.test(title) ? "" : "."}`;
  // One the doc doesn't have, like one only on HQ's board, keeps its number. Between a range's two ends only the doc's own count.
  const all = [...said.matchAll(/(\d+)(?:(?: to |-|–)(\d+))?/g)].map(([, from, to]) => {
    const some = asked.filter(({ id }) => (to ? Number(id) >= Number(from) && Number(id) <= Number(to) : id === from)), named = some.length > 0;
    if (to && !named) return { named, words: `Questions ${from} to ${to}.` };
    const lost = (id) => (!id || some.some((q) => q.id === id) ? [] : [`Question ${id}.`]);
    return { named, words: [...lost(from), ...some.map(spelled), ...lost(to)].join(" ") };
  });
  return all.some(({ named }) => named) ? all.map(({ words }) => words).join(" ") : numbered(said);
}

// "wait=<path> from t14k": the doc, and the terminal whose session asks.
export function splitAsk(words) {
  const m = /^(.*\.md)\s+from(?:\s+([\w./-]+))?\s*$/i.exec(words);
  return m ? { path: m[1], from: m[2] ?? null } : { path: words, from: null };
}
