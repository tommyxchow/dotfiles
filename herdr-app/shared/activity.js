// The activity log: what agents shipped, what got decided, what went wrong and what is ready to
// read. bin/activity.mjs writes it and the sidebar and the Docs page read it, so this file imports
// nothing and runs in Node as well as in Herdr.
//
// To tune it, as a work fork would, change what is above the line below: the kinds, in their order,
// and how long a day is kept.

export const KINDS = [
  { id: "shipped", says: "Shipped" },
  { id: "decided", says: "Decided" },
  { id: "wrong", says: "Went wrong" },
  { id: "read", says: "To read" },
];
// A quarter, so a look back covers a whole project. 12/19's reports came to about 40 KB, so this
// is a few megabytes.
export const KEEP_DAYS = 90;
// ---------------------------------------------------------------------------------------------

// Under the home folder: a file a day, "2026-12-19.jsonl", and the whole reports beside them, each
// named for its day too. A line is one JSON object:
//   { id, at, kind, title, more, by, repo, links, report }
// `at` is an ISO time, `more` a few sentences, `by` the session's name, `links` web addresses,
// docs and commits, and `report` the saved report's file name. A later line with an id already there
// changes only the fields it names, so nothing is ever rewritten and no writer can undo another.
export const ACTIVITY_DIR = ".local/state/activity";
export const REPORTS = "reports";

const kinds = new Map(KINDS.map((kind) => [kind.id, kind]));
export const kindOf = (id) => kinds.get(id);

const two = (n) => String(n).padStart(2, "0");
// The local day a time falls on, as its file is named.
export function dayOf(at) {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
export const dayFile = (day) => `${day}.jsonl`;
// The day a file or a report belongs to, and null for a name that isn't one of the log's.
export const dayIn = (name) => /^(\d{4}-\d\d-\d\d)(?:\.jsonl$|-[\w-]+\.md$)/.exec(name)?.[1] ?? null;
// The oldest day still kept.
export function firstDay(now) {
  const d = new Date(now);
  d.setDate(d.getDate() - KEEP_DAYS + 1);
  return dayOf(d);
}

// Any program can add a line, so what it says is only ever text: one that isn't is left out, and so
// are control characters, which could move a terminal's cursor or hide part of a title.
const text = (value) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(/[^\P{C}\n\u200d]/gu, "").trim() : "");
export const oneLine = (value) => text(value).replace(/\s+/g, " ");

const FIELDS = {
  kind: (v) => (kinds.has(v) ? v : ""),
  title: oneLine,
  more: text,
  by: oneLine,
  repo: oneLine,
  links: (v) => (Array.isArray(v) ? v.map(oneLine).filter(Boolean) : null),
  report: (v) => (typeof v === "string" && v.endsWith(".md") && dayIn(v) ? v : ""),
};

// A line as its id, its time, and the fields it names, or null for one that can't be read, like one
// a full disk cut off.
function read(line) {
  let said;
  try { said = JSON.parse(line); } catch { return null; }
  const at = typeof said?.at === "string" ? Date.parse(said.at) : NaN, id = oneLine(said?.id);
  if (!id || !Number.isFinite(at)) return null;
  const fields = Object.entries(FIELDS).filter(([name]) => name in said).map(([name, clean]) => [name, clean(said[name])]);
  return { id, at, ...Object.fromEntries(fields.filter(([, value]) => value)) };
}

// The entries in the text of some day files, given oldest first, as the newest first. An entry's
// time is its last change, so work that keeps growing stays near the top.
export function entriesIn(files) {
  const entries = new Map();
  for (const line of files.flatMap((file) => file.split("\n"))) {
    const said = read(line);
    if (said) entries.set(said.id, { more: "", by: "", repo: "", links: [], report: "", ...entries.get(said.id), ...said });
  }
  return [...entries.values()].filter((entry) => entry.kind && entry.title).sort((a, b) => b.at - a.at);
}
