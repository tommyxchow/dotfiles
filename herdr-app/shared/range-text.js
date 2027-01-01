// A recap of any days (range-told.js) as words: `rangeText` has no marks and no links, so it can go into a report or a chat as it is, and `rangeDoc`
// is the same as Markdown, with all there is and where each thing is told. It calls nothing of Herdr's.

import { ended } from "./today-front.js";
import { thousands } from "./format.js";
import { literalHeading } from "./markdown.js";
import { MOST } from "./recap.js";
import { FACT_SPACE } from "./spaced.js";

// What a line adds in brackets: where it stands, and its ticket. Under "Went live" nobody has to hear it was merged.
const noteOf = ({ kind, note = "" }) =>
  note
    .split(FACT_SPACE)
    .filter((one) => one && !(kind === "live" && one === "Merged"))
    .join(", ");
const wordsOf = (line) =>
  line.asked ? `${/[.!?]$/.test(line.asked) ? line.asked : `${line.asked}:`} ${line.title}` : line.title;
const noted = (words, line) => (noteOf(line) ? `${words} (${noteOf(line)})` : words);

export const LIVE = "Went live",
  DECIDED = "Decided",
  OPEN = "Still open",
  REVIEWED = "Reviewed";
const partsOf = ({ changed, decided, open, reviewed }) =>
  [
    { name: LIVE, lines: changed },
    { name: DECIDED, lines: decided },
    { name: OPEN, lines: open },
    { name: REVIEWED, lines: reviewed },
  ].filter(({ lines }) => lines.length);

// What the lists leave out, so they add up to the number at the top.
const wordless = (many) => `${thousands(many)} more went live, with no words that make sense alone.`;

// `most` is how many lines each list has before the rest of it is only counted.
export function rangeText({ name, says, projects, unsaid = 0 }, { most = MOST } = {}) {
  const list = ({ name: part, lines }) =>
    [
      part,
      ...lines.slice(0, most).map((line) => `- ${noted(wordsOf(line), line)}`),
      ...(lines.length > most ? [`- And ${thousands(lines.length - most)} more`] : []),
    ].join("\n");
  return `${[
    name,
    [ended(says.title), says.rest].filter(Boolean).join("\n"),
    ...projects.flatMap((one) => [...(projects.length > 1 ? [one.name.toUpperCase()] : []), ...partsOf(one).map(list)]),
    ...(unsaid ? [wordless(unsaid)] : []),
  ].join("\n\n")}\n`;
}

// Where a heading of the page is, for a link to it (slugsOf in markdown.js). `firstIn` is the first with anything that went live.
export const slugOf = (words) =>
  words
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
export const firstIn = ({ projects }) => {
  const one = projects.find(({ changed }) => changed.length);
  return one ? slugOf(projects.length > 1 ? one.name : LIVE) : "";
};

// Where each list of each project is on the page, by its name: `{ Decided: "decided-1" }` is in the second project that has one. A second heading of the
// same name is numbered, as slugsOf has it.
export function placesIn({ projects }) {
  const times = new Map(),
    at = (words) => {
      const slug = slugOf(words),
        n = times.get(slug) ?? 0;
      times.set(slug, n + 1);
      return n ? `${slug}-${n}` : slug;
    };
  return projects.map((one) => {
    if (projects.length > 1) at(one.name);
    return Object.fromEntries(partsOf(one).map(({ name }) => [name, at(name)]));
  });
}

// `literal` and `address` are as dayText has them (day-told.js).
export function rangeDoc({ name, says, projects, unsaid = 0 }, { literal, address }) {
  const isMany = projects.length > 1;
  const item = (line) => {
    const to = line.web ? address(line.web) : line.link,
      words = literal(line.title),
      shown = to ? `[${words}](${to})` : words,
      note = noteOf(line);
    return `- ${line.asked ? `${literal(line.asked)} ` : ""}${shown}${note ? ` (${literal(note)})` : ""}${line.says ? `${/[.!?]$/.test(line.title) && !note ? "" : "."} ${literal(line.says)}` : ""}`;
  };
  return `${[
    `# ${name}`,
    `**${literal(ended(says.title))}** ${literal(says.rest)}`.trim(),
    ...projects.flatMap((one) => [
      ...(isMany ? [`## ${literalHeading(one.name)}`] : []),
      ...partsOf(one).map(
        ({ name: part, lines }) => `${isMany ? "###" : "##"} ${part}\n\n${lines.map(item).join("\n")}`,
      ),
    ]),
    ...(unsaid ? [`${wordless(unsaid)} Activity has ${unsaid === 1 ? "it" : "them"}.`] : []),
  ].join("\n\n")}\n`;
}
