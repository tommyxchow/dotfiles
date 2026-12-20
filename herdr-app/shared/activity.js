// The activity log: what agents shipped, what got decided, what went wrong and what is ready to
// read. bin/activity.mjs writes it and the sidebar and the Docs page read it, so this file imports
// nothing and runs in Node as well as in Herdr.
//
// To tune it, as a work fork would, change what is above the line below: the kinds, in their order,
// how long a day is kept, and the repos to leave out.

export const KINDS = [
  { id: "shipped", says: "Shipped" },
  { id: "decided", says: "Decided" },
  { id: "wrong", says: "Went wrong" },
  { id: "read", says: "To read" },
];
// A quarter, so a look back covers a whole project. 12/19's reports came to about 40 KB, so this
// is a few megabytes.
export const KEEP_DAYS = 90;
// Repos whose closing messages and pushes are never written down, by their folder's name.
export const LEAVE_OUT = [];
// A session that closes again this soon is still on the same work, so it changes its entry.
export const SAME_WORK_MS = 30 * 60_000;
// ---------------------------------------------------------------------------------------------

// Under the home folder: a file a day, "2026-12-19.jsonl", and the whole reports beside them, each
// named for its day too. A line is one JSON object:
//   { id, at, kind, title, more, by, repo, links, report }
// `at` is an ISO time, `more` a few sentences, `by` the session's name, `links` web addresses,
// docs and commits, and `report` the saved report's file name. A later line with an id already there
// changes only the fields it names, so nothing is ever rewritten and no writer can undo another.
//
// Two kinds of line have no `kind`, since only both together say what happened. A closing message
// has `closed`, the `session` it came from, the `sha` it ended on, `ahead`, how many of its commits
// weren't on the main branch yet, and `doc` when it hands over a doc. A push to a repo's main branch
// has `push` ("passed" or "failed", as CI said), its `session` and `sha`, the `branch`, and `since`,
// when its wait for CI began. Reading joins them: see `shipped`.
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
  session: oneLine,
  branch: oneLine,
  sha: oneLine,
  ahead: (v) => (Number.isInteger(v) && v > 0 ? v : 0),
  push: (v) => (["passed", "failed"].includes(v) ? v : ""),
  since: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  closed: (v) => v === true,
  doc: (v) => (typeof v === "boolean" ? { is: v } : null),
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

// Every line of some day files that can be read, in the order it was written.
export const linesIn = (files) => files.flatMap((file) => file.split("\n")).map(read).filter(Boolean);

// The entries in the text of some day files, given oldest first, as the newest first. An entry's
// time is its last change, so work that keeps growing stays near the top.
export function entriesIn(files) {
  const entries = new Map(), lines = linesIn(files);
  for (const said of lines.filter((line) => !line.push)) entries.set(said.id, { ...entries.get(said.id), ...said });
  const live = shipped(lines);
  return [...entries.values(), ...failures(lines)]
    .map((entry) => ({ ...entry, at: Math.max(entry.at, live.get(entry.id) ?? 0), kind: entry.kind ?? (live.has(entry.id) ? "shipped" : entry.doc?.is ? "read" : "") }))
    .filter((entry) => entry.kind && entry.title).sort((a, b) => b.at - a.at)
    .map(({ id, at, kind, title, more = "", by = "", repo = "", links = [], report = "" }) => ({ id, at, kind, title, more, by, repo, links, report }));
}

// The closing messages that are live, by their entry, with when that was. A push that passed speaks for
// the first message of its session after it began, when that left nothing unpushed and no later push had
// begun. With no such message, it speaks for one that ended on the very commit it pushed, like a
// session that asked whether to push. Anything else the session says is other work.
function shipped(lines) {
  const live = new Map(), closes = lines.filter((line) => line.closed), pushes = new Map();
  // Watching a commit again is still the same push, which began when it first did.
  for (const line of lines) if (line.push) pushes.set(line.id, { ...line, ...pushes.get(line.id), ...(line.push === "passed" && { push: "passed", at: pushes.get(line.id)?.push === "passed" ? pushes.get(line.id).at : line.at }) });
  const all = [...pushes.values()].map((push) => ({ ...push, since: push.since || push.at }));
  for (const push of all.filter((one) => one.push === "passed")) {
    const mine = (one) => one.session && one.session === push.session, here = closes.filter((close) => close.repo === push.repo);
    const later = Math.min(...all.filter((one) => mine(one) && one.since > push.since).map((one) => one.since));
    const first = here.find((close) => mine(close) && !close.ahead && close.at >= push.since && close.at < later);
    const waited = here.filter((close) => close.ahead && close.sha && close.sha === push.sha && !(first && mine(close)));
    for (const close of [first, ...waited].filter(Boolean)) live.set(close.id, Math.max(live.get(close.id) ?? 0, push.at));
  }
  return live;
}

// Pushes to a main branch that CI failed, one entry for each stretch until it passed again.
function failures(lines) {
  const open = new Map(), passes = new Map(), all = [];
  for (const push of lines.filter((line) => line.push)) {
    const where = `${push.repo} ${push.branch}`, run = open.get(where), since = push.since || push.at;
    if (push.push === "passed") {
      if (run) run.passed = push.at;
      open.delete(where);
      passes.set(where, Math.max(passes.get(where) ?? 0, since));
    // An older push whose CI took longer than a newer one's that passed is fixed already.
    } else if (since < passes.get(where)) continue;
    else if (run) Object.assign(run, { at: push.at, pushes: [...run.pushes, push] });
    else { const begun = { at: push.at, pushes: [push] }; open.set(where, begun); all.push(begun); }
  }
  return all.map(({ at, pushes, passed }) => {
    const [first] = pushes, names = [...new Set(pushes.map((push) => push.title).filter(Boolean))], count = new Set(pushes.map((push) => push.id)).size;
    return {
      id: `failed-${first.id}`, at, kind: "wrong", repo: first.repo, by: pushes.at(-1).by, links: [...new Set(pushes.flatMap((push) => push.links ?? []))],
      title: `CI failed on ${count === 1 ? "a push" : `${count} pushes`} to ${first.branch || "main"}${first.repo ? ` in ${first.repo}` : ""}`,
      more: [...names, passed ? `Passed again at ${clock(passed)}.` : "It hasn't passed since."].join("\n"),
    };
  });
}

// "3:40pm", the way every time a person reads is written.
export function clock(at) {
  const d = new Date(at), hour = d.getHours();
  return `${hour % 12 || 12}:${two(d.getMinutes())}${hour < 12 ? "am" : "pm"}`;
}
