// What an answer changes in the text of a doc, of the list of settled answers and of the board. Text in, text out, so record.mjs can do it again
// after a cut. Docs' and the Inbox's own readers say what's a question, a verdict or a line of the board. Every other line stays as it is, byte for
// byte.

import { sameQuestion } from "../../../../herdr-app/shared/answer-text.js";
import { outsideCode, pageOf, pieceLines, plain, withoutComments } from "../../../../herdr-app/shared/markdown.js";
import { missedSome, questionsIn } from "../../../../herdr-app/shared/questions.js";
import { BARE_ASK, verdictAt } from "../../../../herdr-app/shared/verdict.js";
import { linesAsking, workersOn } from "../../../../herdr-app/mods/tc-side/asks.js";

// The line after the last one that has anything on it.
const wordsEnd = (raw) => raw.findLastIndex((line) => line.trim()) + 1;
const bare = (line) => line.replace(/\r/g, "");
// The lines `raw` with `more` put in at `at`, with an empty line on each side that isn't `tight`, and the file's own line ends.
function putIn(raw, at, more, { tight = false } = {}) {
  const cr = raw.some((line) => line.endsWith("\r")) ? "\r" : "",
    before = raw.slice(0, at),
    after = raw.slice(at);
  if (!after.length) {
    after.push(""); // Its last line had no line end.
    if (before.length) before[before.length - 1] = `${bare(before.at(-1))}${cr}`;
  }
  const isOpen = (line) => Boolean(line?.trim());
  return [
    ...before,
    ...(!tight && isOpen(before.at(-1)) ? [cr] : []),
    ...more.map((line) => line + cr),
    ...(!tight && isOpen(after[0]) ? [cr] : []),
    ...after,
  ].join("\n");
}

// ---- one line of the board

// Where the line `wanted` of the section `name` is in the file, and where the lines set in under it end.
function placeOf(lines, name, wanted) {
  const top = lines.findIndex((line) => bare(line).trimEnd() === `## ${name}`),
    from = lines.findIndex((line, i) => i > top && bare(line) === wanted);
  let to = from + 1;
  while (/^[ \t]+\S/.test(lines[to] ?? "")) to++;
  return { from, to };
}
// The lines set in under one, which belong to it.
export function under(board, name, line) {
  const lines = board.split("\n"),
    { from, to } = placeOf(lines, name, line);
  return lines.slice(from + 1, to).map(bare);
}

// The board without the line of this question, as { text, went }: the very line, or one HQ has reworded since that still asks the same. The lines set
// in under it go too, and `went` is those. Null where no line asks it.
export function offBoard(board, { number, line, title }) {
  const listed = linesAsking(board),
    found =
      listed.find((one) => one.line === line) ??
      listed.find((one) => one.number === number && sameQuestion(one.ask?.text ?? "", title));
  if (!found) return null;
  const lines = board.split("\n"),
    { from, to } = placeOf(lines, "Needs you", found.line);
  return { text: lines.toSpliced(from, to - from).join("\n"), went: lines.slice(from + 1, to).map(bare) };
}

// The board with the line of one worker replaced, added or dropped, as { text, line }, and `with`, the lines set in under a dropped one. Throws with
// what's wrong for anything unsure.
export function onBoard(board, how, name, words = "") {
  const all = workersOn(board),
    its = all.filter((one) => one.name === name);
  if (!/^[^:\s]+$/.test(name)) throw new Error(`"${name}" isn't a worker's name`);
  if (its.length > 1) throw new Error(`${its.length} lines under Workers are for ${name}, so nothing changed`);
  if (how === "add" ? its.length : !its.length)
    throw new Error(
      how === "add" ? `${name} has a line already, so use replace` : `no line under Workers is for ${name}`,
    );
  if (how === "drop") {
    const lines = board.split("\n"),
      { from, to } = placeOf(lines, "Workers", its[0].line);
    return { text: lines.toSpliced(from, to - from).join("\n"), line: null, with: lines.slice(from + 1, to).map(bare) };
  }
  const said = words.trim().replace(/^- /, "");
  if (!said || /[\r\n]/.test(said)) throw new Error("a worker's line is one line of words");
  const lead = its[0] ? its[0].line.slice(0, -its[0].says.length) : `- ${name}: `,
    whole = workersOn(`## Workers\n- ${said}`)[0],
    // Words that start with a name are the whole line, which can be the name that took over.
    line = whole && (whole.name === name || words.trim().startsWith("- ")) ? whole.line : lead + said,
    named = workersOn(`## Workers\n${line}`)[0].name;
  if (named !== name && (how === "add" || all.some((one) => one.name === named)))
    throw new Error(how === "add" ? `that line is for ${named}, not ${name}` : `${named} has a line already`);
  if (its[0]) {
    const lines = board.split("\n"),
      { from } = placeOf(lines, "Workers", its[0].line);
    return { text: lines.with(from, line + (lines[from].endsWith("\r") ? "\r" : "")).join("\n"), line };
  }
  // One repo's stand together: a line starts with its worker's.
  const repo = (one) => one.says.split(",")[0].trim().toLowerCase(),
    beside = all.findLast((one) => repo(one) === repo(workersOn(`## Workers\n${line}`)[0])) ?? all.at(-1),
    lines = board.split("\n"),
    top = lines.findIndex((one) => bare(one).trimEnd() === "## Workers");
  if (beside) return { text: putIn(lines, placeOf(lines, "Workers", beside.line).to, [line], { tight: true }), line };
  if (top >= 0) return { text: putIn(lines, top + 1, [line]), line };
  return { text: putIn(lines, wordsEnd(lines), ["## Workers", "", line]), line };
}

// ---- the line of a settled answer

// `line` in place of the first of `was` that's there, the lines of the answers it takes the place of. Words somebody has added to a line since stay.
// The same text where the line is there already, and null where neither is.
function inPlace(text, { line, was }) {
  const raw = text.split("\n");
  if (raw.some((one) => one.startsWith(line))) return text;
  for (const old of was) {
    const at = raw.findIndex((one) => one.startsWith(old));
    if (at >= 0) return raw.with(at, line + raw[at].slice(old.length)).join("\n");
  }
  return null;
}
export const onList = (list, settled) =>
  list?.trim()
    ? (inPlace(list, settled) ?? putIn(list.split("\n"), wordsEnd(list.split("\n")), [settled.line], { tight: true }))
    : `# Settled answers\n\n${settled.line}\n`;

// ---- a doc: a line put in and a verdict, and never a word of anyone's taken out or moved

// The doc as its page, its questions, and its lines as they're written and as they're read, with the comments out. `open` is those outside code.
function readDoc(text) {
  const page = pageOf(text),
    raw = text.split("\n"),
    gone = new Set(),
    lines = [
      ...raw.slice(0, page.above).map(() => ""),
      ...withoutComments(raw.slice(page.above).map(bare), gone).map((line, i) => (gone.has(i) ? "" : line)),
    ];
  return { page, raw, lines, open: [...outsideCode(lines)], asks: questionsIn(page) };
}
const allIn = (text, number) => questionsIn(pageOf(text)).filter(({ id }) => id === number);
export const askedIn = (text, number) => allIn(text, number)[0] ?? null;
// Whether it asks another question than `title` under that number.
export const asksOther = (text, number, title) =>
  allIn(text, number).some((one) => !sameQuestion(plain(one.title), title));
// Whether it has choices Docs can't read.
export const isUnclear = (text) => missedSome(pageOf(text));

// A doc's verdict, from line `at` to before `to`.
function verdictIn({ page, lines }) {
  const own = lines.slice(page.above),
    from = [...outsideCode(own)].find((i) => verdictAt(own, i));
  if (from === undefined) return null;
  const { verdict, end } = verdictAt(own, from);
  return { verdict, at: from + page.above, to: end + page.above };
}
export const needsHim = (text) => verdictIn(readDoc(text))?.verdict.kind === "needs";

// Whether a verdict asks for question `number` and nothing else: "needs you: 446", or "needs you: pick a font (question 446)" with one thing before it.
function isOnly(says, number) {
  const [, asked] = /^needs you: (.+?)\.?$/i.exec(says) ?? [],
    [, one] = /^(.+) \((?:question )?(\d+)\)$/i.exec(asked ?? "") ?? [];
  if (!asked) return false;
  if (one)
    return (
      asked.match(/\((?:question )?(\d+)\)$/i)[1] === number &&
      !/[,;:.&+()?!]|\s[-–—]\s|\b(?:and|or|then|also|plus)\b/i.test(one)
    );
  return BARE_ASK.test(asked) && asked.match(/\d+/g).join() === number;
}
// The doc with a verdict that asked only for `ask` turned to good. A doc that wrongly says so is never seen again, so with anything else in it that
// may be a question the verdict stays, and HQ is told what it says.
function withVerdict(text, ask) {
  const doc = readDoc(text),
    its = verdictIn(doc);
  if (its?.verdict.kind !== "needs") return { text };
  const { page, raw, lines, open, asks } = doc,
    { at, to } = its,
    written = raw.slice(at, to),
    whole = written.map(bare).join(" ").trim(),
    [, lead] = /^(\**verdict:?\**:?\s*)/i.exec(whole),
    says = plain(whole.slice(lead.length).replaceAll("**", "")),
    end = open.find((i) => /^#{1,6}\s+details\W*$/i.test(lines[i])) ?? lines.length,
    own = pieceLines(page)[ask.at] - 1,
    isMore =
      asks.some((one) => one.key !== ask.key && !one.live) ||
      missedSome(page) ||
      open.some(
        (i) =>
          i < end &&
          i !== own &&
          (i < at || i >= to) &&
          (/\?\W*$/.test(lines[i]) || /^\s*(?:#{1,6}\s|(?:[-*+]\s+)?\*\*)\W*(?:question\s+)?\d+\b/i.test(lines[i])),
      );
  if (whole.includes("<!--") || isMore || !isOnly(says, ask.id))
    return { text, left: `its verdict still says "${says}"` };
  const isBold = (lead.match(/\*\*/g)?.length ?? 0) % 2 === 1;
  raw.splice(
    at,
    to - at,
    `${lead}good, nothing for you: ${ask.id} is answered${isBold ? "**" : ""}${written.at(-1).endsWith("\r") ? "\r" : ""}`,
  );
  return { text: raw.join("\n") };
}

// A doc with the answer to question `number` in it, as { text } and `left`, what HQ still has to do there. `text` is null where the line isn't in it.
// It goes right under the question's own heading, or where the line of the answer before it is. `asked` is the question as the doc had it when it
// was answered, since another may have the number by now.
export function settle(text, { number, pick, asked, ...settled }) {
  const doc = readDoc(text),
    all = doc.asks.filter(({ id }) => id === number),
    its = all.filter((one) => !asked || sameQuestion(plain(one.title), asked)),
    [ask] = its,
    no = (why) => ({ text: null, left: `${why}, so settle ${number} there by hand` });
  if (its.length > 1) return no(`it asks ${number} twice`);
  if (ask && pick && !ask.options.some(({ letter }) => letter === pick))
    return no(`its ${number} has no choice ${pick}`);
  let now = inPlace(text, settled);
  if (now === null) {
    if (!ask)
      return no(all.length ? `it asks another question numbered ${number} now` : `it doesn't ask ${number} any more`);
    const from = pieceLines(doc.page)[ask.at] - 1,
      isOwn = new RegExp(`^(?:#{1,6}\\s+|\\*\\*)\\W*${number}[.):]\\s`).test(doc.lines[from]);
    now = isOwn ? putIn(doc.raw, from + 1, [settled.line]) : text;
    // Read again by the same readers: the line is one of its own, and everything else is as it was.
    const after = readDoc(now),
      shape = ({ page, asks }) =>
        JSON.stringify([
          page.blocks
            .filter(({ text: words }) => !words?.startsWith(settled.line))
            .map(({ kind, text: words, src }) => [kind, words, src]),
          asks.map(({ key }) => key),
          missedSome(page),
        ]);
    if (
      !after.page.blocks.some((one) => one.kind === "text" && one.text === settled.line) ||
      shape(after) !== shape(doc)
    )
      return no(`where the line of question ${number} goes isn't clear`);
  }
  if (!ask) return { text: now };
  const { text: whole, left } = withVerdict(now, ask);
  return { text: whole, left: [`trim ${number}'s section`, left].filter(Boolean).join("; ") };
}
