// What was new in a doc each time it was saved, as rows at its top: when, then the words. They come from the doc's own versions
// (shared/doc-updates.js), which bin/docs-history.mjs keeps a list of, so a page can say only how things are now and its past is a press away.

import { home, readTextFile } from "herdr";
import { UPDATES, firstOf, isDoing, isSame, linesIn, recordIn, updatesFor } from "./shared/doc-updates.js";
import { slash } from "./shared/doc-paths.js";
import { DAYS, clock, day, daysAgo, longDay } from "./shared/format.js";

const TOP = 3, // How many the top of a doc has, with what it says is new itself.
  ROOM = 240; // Letters of what a doc says is new, about three lines. A longer one is whole once all updates are open.
export const PER = 20; // How many more a press shows, since a list is drawn whole.

const root = () => `${slash(home())}/docs/`;

// A page's own, since what the top of a file holds stays in memory through every update of Herdr's panels.
export class Updates {
  constructor() {
    this.lines = new Map();
    this.records = new Map();
    this.made = { of: "", rows: null }; // The open doc's, kept between draws: telling 200 of them apart is too long for each.
  }
  // Read before the docs are drawn, so the rows are there from the first draw. With no history the top has what the doc says itself.
  async recall() {
    const text = await readTextFile(`${slash(home())}/.local/state/docs-history/${UPDATES}`).catch(() => null);
    this.lines = whole(() => linesIn(text ?? "")) ?? new Map();
    this.records.clear();
    this.made.of = "";
  }
  recordOf({ path }) {
    const file = path.startsWith(root()) ? path.slice(root().length) : null,
      line = file && this.lines.get(file);
    if (!line) return null;
    if (!this.records.has(file))
      this.records.set(
        file,
        whole(() => recordIn(line)),
      );
    return this.records.get(file);
  }
  // The rows of a doc's top, the newest first: { rows, all }. A row is { at, words, own, isNew }, and `own` is what the doc says is new, in its own
  // Markdown, which the top always has. `all` is every one there is, for the open list. `read` is when you read it last, and `isNews`
  // whether what it says is new came since.
  of(doc, { result = "", read = 0, isNews = false } = {}) {
    const of = JSON.stringify([doc.path, doc.at, result, doc.news, read, isNews]);
    if (this.made.of !== of) this.made = { of, rows: this.make(doc, { result, read, isNews }) };
    return this.made.rows;
  }
  make(doc, { result, read, isNews }) {
    const record = this.recordOf(doc),
      said = doc.news ? firstOf(doc.news) : "",
      its = said && record?.all.findLast(({ says }) => says === said || isSame(says, said)),
      own = doc.news
        ? [
            {
              at: its?.at ?? (read && !isNews ? Math.min(doc.at, read) : doc.at),
              words: doc.news,
              own: true,
              isNew: isNews,
            },
          ]
        : [],
      past = (record ? updatesFor(record, [...sentencesIn(result), doc.news ?? ""]) : []).map(({ at, says }) => ({
        at,
        words: says,
        own: false,
        isNew: Boolean(read) && at > read,
      })),
      done = past.filter(({ words }) => !isDoing(words)),
      inOrder = (rows) => rows.sort((a, b) => b.at - a.at);
    return { rows: inOrder([...own, ...done.slice(0, TOP - own.length)]), all: inOrder([...own, ...past]) };
  }
}
// What it gives, or null for a list that was cut off or written into, which is as good as none.
function whole(read) {
  try {
    return read();
  } catch {
    return null;
  }
}
const sentencesIn = (words) => words.split(/(?<=[.!?]["”’)]?)\s+(?=["“([*]*[\p{Lu}\d])/u);
// One sentence without its full stop, as every other row has its words.
export const noStop = (words) => (sentencesIn(words).length > 1 ? words : words.replace(/(?<!\.)\.$/, ""));
// As much of a long one as the top has room for, by whole sentences.
export function shortNews(words) {
  if (words.length <= ROOM) return words;
  let said = "";
  for (const one of sentencesIn(words)) {
    if (said && said.length + one.length > ROOM) break;
    said = said ? `${said} ${one}` : one;
  }
  return said;
}

// The words of the first column: a day once for all of its rows, and today the time.
export const whenOf = (rows, i, now = Date.now()) => {
  const says = day(rows[i].at, { now });
  return i && daysAgo(rows[i].at, now) > 0 && says === day(rows[i - 1].at, { now }) ? "" : says;
};
// All of them by day, each with its name and rows, whose first column is the time.
export function updatesByDay(rows, now = Date.now()) {
  const days = Map.groupBy(rows, ({ at }) => new Date(at).setHours(0, 0, 0, 0));
  return [...days].map(([at, rows]) => {
    const ago = daysAgo(at, now);
    return {
      name: ago <= 0 ? "Today" : ago === 1 ? "Yesterday" : ago < 7 ? DAYS[new Date(at).getDay()] : longDay(at),
      rows: rows.map((row) => ({ ...row, time: clock(row.at) })),
    };
  });
}
