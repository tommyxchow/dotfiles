// The activity log: what agents shipped, what got decided, what went wrong and what is ready to
// read. bin/activity.mjs writes it and the sidebar and the Docs page read it, so this file calls
// nothing of Herdr's and runs in Node too.
//
// To tune it, as a work fork would, change what is above the line below: the kinds, in their order,
// with their icons and colors, how long a day is kept, and the repos to leave out.

import { clock } from "./format.js";

// `color` is a theme color's name, or two to mix half and half: the themes have no orange, and red
// means something needs the person now, which a thing that went wrong earlier doesn't.
export const KINDS = [
  { id: "shipped", says: "Shipped", icon: "mods/tc-docs/check.svg", color: "ansi2" },
  { id: "decided", says: "Decided", icon: "mods/tc-docs/split.svg", color: "ansi6" },
  { id: "wrong", says: "Went wrong", icon: "mods/tc-docs/triangle-alert.svg", color: ["ansi1", "ansi3"] },
  { id: "read", says: "To read", icon: "mods/tc-docs/file-text.svg", color: "accent" },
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
// has `closed`, the `session` it came from, the `sha` and `branch` it ended on, `ahead`, how many of
// its commits weren't on the main branch yet, and `doc` when it hands over a doc. A push to a repo's
// main branch has `push` ("passed" or "failed", as CI said), its `session`, if that is known, and
// `sha`, the `branch`, and `since`, when its wait for CI began. Reading joins them: see `shipped`.
//
// `answers` is what the person said to a session's questions, however they said it, word for word:
//   { id, key, title, pick, says, note, back, doc, who, to, typed, typedAt }
// `id` is the question's number and `key` the one the Docs page knows it by, `says` the picked choice in words, `back` marks a note with no
// pick, which asks for another round, `who` is whose question it is for one on HQ's board, `to` is the terminal of the session that asked, and `typed` the
// terminal it was typed in, for one that was, with `typedAt` for when, in ms, since an answer can be read
// and written down a while after. HQ's wait (hq-wait.sh) wakes on a new one for a session it
// started, and the sidebar's Inbox takes those that were typed.
//
// A merged pull request is one whole line, with its address in `merged`: its last closing message
// can be weeks older, in a day's file the sidebar doesn't read.
//
// Something the person asked for is lines with an id like ask-12 and `asked`, when it was. The first says `ask`, where it
// stands (ASK_STANDS), and `title`, the ask in plain words, and later ones only what changed: those two, `more`, what came
// of it, `by`, who is on it, or `links`, what to open. `kept` marks the whole of one, written again into a new day. None of
// them is an entry of the day.
export const ACTIVITY_DIR = ".local/state/activity";
export const REPORTS = "reports";

const kinds = new Map(KINDS.map((kind) => [kind.id, kind]));
export const kindOf = (id) => kinds.get(id);

const two = (n) => String(n).padStart(2, "0");
// Where an ask can stand, the open ones first and in the order they matter. One dropped is off the list.
export const ASK_OPEN = ["needs-you", "working", "next"], ASK_STANDS = [...ASK_OPEN, "live", "done", "answered", "not-doing", "dropped"];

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

// A note keeps its lines, since it is read as it was written.
function answer(said) {
  if (!said || typeof said !== "object") return null;
  const [id, key, title, pick, says, doc, who, to, typed] = ["id", "key", "title", "pick", "says", "doc", "who", "to", "typed"].map((name) => oneLine(said[name])), note = text(said.note);
  return (id || key) && (pick || note) ? { id, key, title, pick, says, note, back: said.back === true, doc, ...(who && { who }), to, typed, ...(Number.isFinite(said.typedAt) && { typedAt: said.typedAt }) } : null;
}

const FIELDS = {
  kind: (v) => (kinds.has(v) ? v : ""),
  // Until 12/21 an answer whose choice had no words was titled "10a: . Menu look".
  title: (v) => oneLine(v).replace(/^([A-Z]{0,2}\d+[a-z]): \. /, "$1: "),
  more: text,
  by: oneLine,
  repo: oneLine,
  links: (v) => (Array.isArray(v) ? v.map((one) => text(one).replace(/\n/g, " ")).filter(Boolean) : null),
  report: (v) => (typeof v === "string" && v.endsWith(".md") && dayIn(v) ? v : ""),
  session: oneLine,
  branch: oneLine,
  sha: oneLine,
  merged: oneLine,
  ahead: (v) => (Number.isInteger(v) && v > 0 ? v : 0),
  push: (v) => (["passed", "failed"].includes(v) ? v : ""),
  since: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  kept: (v) => v === true,
  ask: (v) => (ASK_STANDS.includes(v) ? v : ""),
  asked: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  closed: (v) => v === true,
  doc: (v) => (typeof v === "boolean" ? { is: v } : null),
  answers: (v) => (Array.isArray(v) ? v.map(answer).filter(Boolean) : null),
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

// Every answer in some lines, or in the text of some day files, the oldest first, each with when it was given.
export const answersOf = (lines) => lines.flatMap((line) => (line.answers ?? []).map((one) => ({ ...one, at: line.at })));
export const answersIn = (files) => answersOf(linesIn(files));

// What was asked for, in the order it was asked, from the lines in the order they were written. Each change says only what's
// new, so two made at once both count. A number belongs to the first ask that took it, told by when it was asked. What came
// of one goes when where it stands changes, since "you'll get a picture" isn't true once it's live.
export const askNumber = (id) => Number(/^ask-(\d+)$/.exec(id)?.[1] ?? 0);
export function asksOf(lines) {
  const asks = new Map();
  for (const line of lines) {
    const number = askNumber(line.id), was = asks.get(number);
    // The whole of one, written into a new day (askLine), is for a reader that has nothing older.
    if (!number || !line.asked || (was ? was.asked !== line.asked || line.kept : !line.ask || !line.title)) continue;
    const stands = line.ask ?? was.stands;
    asks.set(number, { id: line.id, number, stands, title: line.title ?? was.title, more: line.more ?? (stands === was?.stands ? was.more : ""), by: line.by ?? was?.by ?? "", links: line.links ?? was?.links ?? [], asked: line.asked, at: line.at });
  }
  return [...asks.values()].filter((one) => one.stands !== "dropped").sort((a, b) => a.number - b.number);
}
export const askLine = ({ id, stands, title, more, by, links, asked, at }) => ({ id, kept: true, ask: stands, asked: new Date(asked).toISOString(), title, ...(more && { more }), ...(by && { by }), ...(links.length && { links }), at: new Date(at).toISOString() });
export const ASK_LINKS_MOST = 4; // A row on Home has an icon for each.

// The entries in the text of some day files, given oldest first, as the newest first. An entry's
// time is its last change, so work that keeps growing stays near the top.
export const entriesIn = (files) => entriesOf(linesIn(files));
export function entriesOf(given) {
  const lines = weighed(given), entries = new Map(), live = shipped(lines);
  for (const said of lines) {
    if (said.push || askNumber(said.id)) continue;
    const was = entries.get(said.id), went = live.get(said);
    if (!said.closed) { entries.set(said.id, { ...was, ...said, ...(said.merged && { live: {} }) }); continue; }
    // Once something is live, only more said of that same commit changes it, or what went live after it.
    if (was?.live && !went && (was.sha !== said.sha || was.repo !== said.repo)) continue;
    // A doc is still there to read after a message that neither has one nor is live.
    if (was?.doc?.is && !was.live && !went && !said.doc?.is) continue;
    // A message says all of it again, so nothing of the last one is left but what was named for it.
    entries.set(said.id, { ...(was?.kind && { kind: was.kind }), ...(was?.merged && { merged: was.merged }), ...said, live: went ?? was?.live });
  }
  return [...entries.values(), ...failures(lines)]
    .map((entry) => ({ ...entry, at: Math.max(entry.at, entry.live?.at ?? 0), links: [...new Set([entry.merged, ...entry.links ?? [], entry.live?.commit].filter(Boolean))], kind: entry.kind ?? (entry.live ? "shipped" : entry.doc?.is ? "read" : "") }))
    .filter((entry) => entry.kind && entry.title).sort((a, b) => b.at - a.at)
    // `live` is how it got there, where that's known: a push that "passed" CI, or a pull request "merged", which says nothing of CI.
    // `change` is the subject of the commit that push ended on, and `fixed` when CI passed again after one that went wrong.
    .map(({ id, at, kind, title, more = "", by = "", repo = "", links, report = "", live, answers, fixed }) => ({ id, at, kind, title, more, by, repo, links, report, ...(answers?.length && { answers }), ...(live && { live: live.at ? "passed" : "merged" }), ...(live?.change && { change: live.change }), ...(fixed && { fixed }) }));
}

// A commit's page, from the address of a run on it.
const commitAt = ({ links = [], sha }) => { const repo = sha && links.map((link) => /^(https:\/\/[^/]+\/[^/]+\/[^/]+)\/actions\/runs\//.exec(link)?.[1]).find(Boolean); return repo && `${repo}/commit/${sha}`; };

// The same commit can be pushed in a repo and in its fork, and each is a push of its own. The id has only the
// commit, so lines written before this read right too.
const pushOf = (line) => `${line.repo}\n${line.branch}\n${line.id}`;
// Two watches of one push can end together, and the later one's line be first, so a push began at the earliest of them.
const startOf = (line) => line.since || line.at;

// The lines with "unknown" for each pass that doesn't settle a push. A failure push-watch saw outside GitHub's
// own runs, like a deploy's, stands until a later look that saw past those runs too: the sidebar's sees them alone.
const ofRuns = (link) => /\/actions\/runs\//.test(link), seesRunsOnly = ({ links = [] }) => links.length > 0 && links.every(ofRuns);
function weighed(lines) {
  const last = new Map();
  lines.forEach((line, i) => { if (line.push === "failed" && line.links?.length && !seesRunsOnly(line)) last.set(pushOf(line), i); });
  return lines.map((line, i) => (line.push === "passed" && last.has(pushOf(line)) && (i < last.get(pushOf(line)) || seesRunsOnly(line)) ? { ...line, push: "unknown" } : line));
}

// The closing messages that are live, each with when that was and its commit's page. A push that
// passed speaks for the first message of its session after it began, when that left nothing unpushed
// and no later push had begun. With no such message, it speaks for one that ended on the very commit it
// pushed, like a session that asked whether to push, and so does a push no session is known for, which
// is what the sidebar writes of a plain `git push`. Anything else the session says is other work.
function shipped(lines) {
  const live = new Map(), closes = lines.filter((line) => line.closed), pushes = new Map();
  // Watching a commit again is still the same push, which began when it first did.
  for (const line of lines.filter((one) => one.push)) {
    const was = pushes.get(pushOf(line));
    pushes.set(pushOf(line), { ...line, ...was, since: Math.min(was?.since ?? Infinity, startOf(line)), ...(line.push === "passed" && { push: "passed", at: was?.push === "passed" ? was.at : line.at }) });
  }
  const all = [...pushes.values()];
  // Looked up rather than gone through for each push, since Herdr stops what takes it too long, and the
  // whole log is thousands of lines.
  const by = (name, list) => { const groups = Map.groupBy(list.filter((one) => one[name]), (one) => `${one[name]}\n${one.repo}`); return (push) => (push[name] && groups.get(`${push[name]}\n${push.repo}`)) || []; };
  const said = by("session", closes), on = by("sha", closes), others = by("session", all);
  for (const push of all.filter((one) => one.push === "passed")) {
    const later = Math.min(...others(push).filter((one) => one.since > push.since).map((one) => one.since));
    const first = push.session ? said(push).find((close) => !close.ahead && close.at >= push.since && close.at < later) : on(push).find((close) => !close.ahead);
    const waited = on(push).filter((close) => close.ahead && !(first?.session && close.session === first.session));
    for (const close of [first, ...waited].filter(Boolean)) live.set(close, { at: Math.max(live.get(close)?.at ?? 0, push.at), commit: commitAt(push), change: push.title });
  }
  return live;
}

// When each push began, by the first of the watches that saw it, since two can write it down seconds apart.
function beganIn(lines) {
  const began = new Map();
  for (const push of lines.filter((line) => line.push)) began.set(pushOf(push), Math.min(began.get(pushOf(push)) ?? Infinity, startOf(push)));
  return began;
}
// How the newest push of each repo that ended went, as { repo, at, passed, link }, by the repo's name.
export function pushesIn(given) {
  const newest = new Map(), lines = weighed(given), began = beganIn(lines);
  for (const line of lines) if (["passed", "failed"].includes(line.push) && line.repo) {
    const was = newest.get(line.repo), since = began.get(pushOf(line));
    if (!was || since >= was.since) newest.set(line.repo, { repo: line.repo, since, at: line.at, passed: line.push === "passed", link: line.links?.[0] ?? null });
  }
  return newest;
}

// Pushes to a main branch that CI failed, one entry for each stretch until it passed again. CI can end
// in another order than the pushes were made in, and only one made after the last that failed fixes it.
function failures(lines) {
  const open = new Map(), passes = new Map(), began = beganIn(lines), all = [];
  for (const push of lines.filter((line) => line.push)) {
    if (push.push === "unknown") continue;
    const where = `${push.repo} ${push.branch}`, run = open.get(where), since = began.get(pushOf(push)); // Watching it again isn't another push.
    if (push.push === "passed") {
      passes.set(where, Math.max(passes.get(where) ?? 0, since));
      if (run && since >= run.since) { run.passed = push.at; open.delete(where); }
    } else if (since <= passes.get(where)) continue; // Fixed already.
    else if (run) Object.assign(run, { at: push.at, since: Math.max(run.since, since), pushes: [...run.pushes, push] });
    else { const begun = { at: push.at, since, pushes: [push] }; open.set(where, begun); all.push(begun); }
  }
  return all.map(({ at, pushes, passed }) => {
    const [first] = pushes, names = [...new Set(pushes.map((push) => push.title).filter(Boolean))], count = new Set(pushes.map((push) => push.id)).size;
    return {
      id: `failed-${[first.repo, first.branch, first.id].filter(Boolean).join("-")}`, at, kind: "wrong", repo: first.repo, by: pushes.at(-1).by, links: [...new Set(pushes.flatMap((push) => push.links ?? []))],
      title: `CI failed on ${count === 1 ? "a push" : `${count} pushes`} to ${first.branch || "main"}${first.repo ? ` in ${first.repo}` : ""}`,
      ...(passed && { fixed: passed }),
      more: [...names, passed ? `Passed again at ${clock(passed)}.` : "It hasn't passed since."].join("\n"),
    };
  });
}

