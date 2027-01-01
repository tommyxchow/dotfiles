// The activity log: what agents shipped, what got decided, what went wrong and what is ready to
// read. bin/activity.mjs writes it and the sidebar and the Docs page read it, so this file calls
// nothing of Herdr's and runs in Node too.
//
// To tune it, as a work fork would, change what is above the line below: the kinds, in their order,
// with their icons and colors, how long a day is kept, and the repos to leave out.

import { createHash } from "crypto";
import { clock, daysAgo, longDay } from "./format.js";
import { tookOf } from "./ship-times.js";
import { bare, plainly } from "./titles.js";
import { byDay, same } from "./by-day.js";
import { isStatus, newsIn } from "./gist.js";

// `color` is a role in look.js. Red is only for what needs you, so what went wrong has its own.
export const KINDS = [
  { id: "shipped", says: "Shipped", icon: "mods/tc-docs/rocket.svg", color: "finished" },
  { id: "decided", says: "Decided", icon: "mods/tc-docs/user-round-check.svg", color: "decided" },
  { id: "wrong", says: "Went wrong", icon: "mods/tc-side/circle-x.svg", color: "wrong" },
  { id: "read", says: "To read", icon: "mods/tc-docs/file-text.svg", color: "unread" },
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
// changes only the fields it names, so nothing is ever rewritten and no writer can undo another. One with `over` has text
// written over a session's own, which takes its report's place. `when` is on one that was written down late, or on the wrong day, and says when
// it was. An ask's `went` does the same for where it stands.
//
// Two kinds of line have no `kind`, since only both together say what happened. A closing message
// has `closed`, the `session` it came from, the `sha` and `branch` it ended on, `ahead`, how many of
// its commits weren't on the main branch yet, and `doc` when it hands over a doc. A push to a repo's
// main branch has `push` ("passed" or "failed", as CI said), its `session`, if that is known, and
// `sha`, the `branch`, and `since`, when its wait for CI began. Reading joins them: see `shipped`.
// For how long it all took (ship-times.js), a closing message has `resumed` when the one before it had stopped with work ready and a
// person or HQ answered, `reviewed` when the first final review of its work began, and `began` too, when the first message its session was
// typed for this work was, and a push has `carries`, the commits that closing messages waited on and it took to main, as
// they were called there, since a rebase on the way gives them other names.
//
// `answers` is what the person said to a session's questions, however they said it, word for word:
//   { id, key, title, pick, rec, says, note, back, live, doc, who, asker, to, typed, typedAt, marked }
// `id` is the question's number and `key` the one the Docs page knows it by, `rec` the choice it recommended, `says` the picked choice in words, `back` marks a note with no
// pick, which asks for another round, `live` a pick of what was live already, `who` is whose question it is for one on HQ's board,
// `asker` the session id, `to` the terminal that took the answer (sometimes HQ's), and `typed` the
// terminal it was typed in, for one that was, with `typedAt` for when, in ms, since an answer can be read
// and written down a while after. `marked` is on one a session wrote down itself, so it isn't sure to be the person's. HQ's wait (hq-wait.sh) wakes on a new one for a session it
// started, and the sidebar's Inbox takes those that were typed.
//
// A merged pull request is one whole line, with its address in `merged`: its last closing message
// can be weeks older, in a day's file the sidebar doesn't read.
//
// What shipped is titled by the whole of the work, since a closing message often tells only of its last step. A merged pull
// request says it by its own title and description. A push says it by its `commits`, the newest first, each { sha, title,
// more }, with no more than the first paragraph of its message in `more`, and `session` on one that is another session's, which it or an earlier push that never passed took there. What the session said last is then in `last`.
//
// Something the person asked for is lines with an id like ask-12 and `asked`, when it was. The first says `ask`, where it
// stands (ASK_STANDS), and `title`, the ask in one line as they'd say it, and later ones only what changed: those two, `said`, their
// own words for it, `more`, what came of it, `by`, who is on it, `links`, what to open, `copy`, words to paste somewhere, `questions`, the numbers of those it waits on, `on`, the part of Herdr it changes (changed-parts.js), `project`, the repo it's for or a lane's name (lanes.js), or `again`, the number of an older one that wasn't right after all and is asked for again here. `kept`
// marks the whole of one, written again into a new day. `own` marks a change the person made on Home, like letting one go, which a line with
// `back` takes back, `note` what they typed along with it, { as, words }, where `as` is "did" or "dropped", and `press` the id Herdr gave that
// press, so one it saves again is there once. None of them is an entry of the day.
//
// A line with `summary` is the day in a few words, { now, next, you }: what's different, what's coming and what needs the person. HQ writes
// it with `activity today` or `activity summary`, `day` is the one it's about, and the last one written of a day stands (summariesOf).
// The retro adds the day's recap once it's over, { theme, happened, highlights }: a sentence for what it was about, two or three for what
// happened, and the few things worth most, each { says, link }. A link is the id of an entry or a request, a doc's path or a web address. The
// newest recap of a day stands by itself, so a line with only the few words takes nothing of it away.
export const ACTIVITY_DIR = ".local/state/activity";
export const REPORTS = "reports";

const kinds = new Map(KINDS.map((kind) => [kind.id, kind]));
export const kindOf = (id) => kinds.get(id);

const two = (n) => String(n).padStart(2, "0");
// Where an ask can stand, the open ones first and in the order they matter. One dropped is off the list.
export const ASK_OPEN = ["needs-you", "working", "next"],
  ASK_STANDS = [...ASK_OPEN, "live", "done", "answered", "not-doing", "dropped"];
const NOTED = ["did", "dropped"]; // What was pressed with the words of a `note`.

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
// Most of it has nothing to clean, and looking for that took most of the time a week of the log takes to read.
const PLAIN = /^[ -~]*$/;
export const text = (value) => {
  if (typeof value !== "string") return "";
  if (PLAIN.test(value)) return value.trim();
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[^\P{C}\n\u200d]/gu, "")
    .trim();
};
export const oneLine = (value) => {
  const said = text(value);
  return PLAIN.test(said) && !said.includes("  ") ? said : said.replace(/\s+/g, " ");
};

// Activity has its own mark. Only strip a leading run, including joined emoji and keycaps, never a plain # or digit, nor a sign
// that's drawn as text, like ©. One that is nothing else stays, or what it names would go unsaid.
const MARKS =
  /^(?:(?:(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}(?=\uFE0F)|[✓✔✗✘☑⚠])\uFE0F?\u200D?|[#*0-9]\uFE0F?\u20E3) *)+/u;
export const isOnlyMarks = (value) => !oneLine(value).replace(MARKS, "");
export const activityTitle = (value) => oneLine(value).replace(MARKS, "") || oneLine(value);

// A note keeps its lines, since it is read as it was written.
function answer(said) {
  if (!said || typeof said !== "object") return null;
  const [id, key, title, pick, rec, says, why, doc, who, to, typed] = [
      "id",
      "key",
      "title",
      "pick",
      "rec",
      "says",
      "why",
      "doc",
      "who",
      "to",
      "typed",
    ].map((name) => oneLine(said[name])),
    note = text(said.note);
  return (id || key) && (pick || note)
    ? {
        id,
        key,
        title,
        pick,
        ...(rec && { rec }),
        says,
        ...(why && { why }),
        note,
        back: said.back === true,
        ...(said.live === true && { live: true }),
        doc,
        ...(who && { who }),
        ...(oneLine(said.asker) && { asker: oneLine(said.asker) }),
        to,
        typed,
        ...(Number.isFinite(said.typedAt) && { typedAt: said.typedAt }),
        ...(said.marked === true && { marked: true }),
      }
    : null;
}

const SUMMARY_SAYS = ["now", "next", "you"],
  RECAP_SAYS = ["theme", "happened"];
const FIELDS = {
  kind: (v) => (kinds.has(v) ? v : ""),
  // Until 12/21 an answer whose choice had no words was titled "10a: . Menu look".
  title: (v) => activityTitle(v).replace(/^([A-Z]{0,2}\d+[a-z]): \. /, "$1: "),
  more: text,
  by: oneLine,
  repo: oneLine,
  links: (v) => (Array.isArray(v) ? v.map((one) => text(one).replace(/\n/g, " ")).filter(Boolean) : null),
  report: (v) => (typeof v === "string" && v.endsWith(".md") && dayIn(v) ? v : ""),
  session: oneLine,
  branch: oneLine,
  sha: oneLine,
  merged: oneLine,
  last: activityTitle,
  commits: (v) =>
    Array.isArray(v)
      ? v
          .map((one) => ({
            sha: oneLine(one?.sha),
            title: oneLine(one?.title),
            more: text(one?.more),
            ...(oneLine(one?.session) && { session: oneLine(one.session) }),
          }))
          .filter((one) => one.sha && one.title)
      : null,
  ahead: (v) => (Number.isInteger(v) && v > 0 ? v : 0),
  push: (v) => (["passed", "failed"].includes(v) ? v : ""),
  since: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  when: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  went: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  began: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  resumed: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  reviewed: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  carries: (v) => (Array.isArray(v) ? v.map(oneLine).filter(Boolean) : null),
  kept: (v) => v === true,
  ask: (v) => (ASK_STANDS.includes(v) ? v : ""),
  idea: (v) => (["open", "skipped"].includes(v) ? v : ""),
  changed: oneLine,
  offer: oneLine,
  reason: text,
  position: (v) => (Number.isSafeInteger(v) && v < 0 ? v : v === "reset" ? v : null),
  forAsk: (v) => Number.isSafeInteger(v) && v,
  said: text,
  on: oneLine,
  project: oneLine,
  again: (v) => (v === "none" || (Number.isInteger(v) && v > 0) ? v : 0),
  copy: text,
  steps: (v) => (Array.isArray(v) && v.length ? v.map(oneLine).filter(Boolean) : null),
  did: (v) => v === true || (typeof v === "string" && Date.parse(v)) || 0,
  missed: (v) => v === true,
  questions: (v) => (Array.isArray(v) && v.length ? v.map(oneLine).filter(Boolean) : null),
  came: (v) => (Array.isArray(v) && v.length ? v.map(oneLine).filter(Boolean) : null),
  own: (v) => v === true,
  note: (v) =>
    v && NOTED.includes(v.as)
      ? { as: v.as, words: text(v.words), ...(Date.parse(v.at) && { at: Date.parse(v.at) }) }
      : null,
  press: oneLine,
  back: (v) => v === true,
  asked: (v) => (typeof v === "string" && Date.parse(v)) || 0,
  closed: (v) => v === true,
  over: (v) => v === true,
  day: (v) => (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) ? v : ""),
  summary: (v) => {
    const said = (names) =>
        Object.fromEntries(names.map((name) => [name, oneLine(v?.[name])]).filter(([, words]) => words)),
      few = said(SUMMARY_SAYS),
      recap = said(RECAP_SAYS),
      highlights = (Array.isArray(v?.highlights) ? v.highlights : [])
        .map((one) => ({ says: oneLine(one?.says), link: oneLine(one?.link) }))
        .filter(({ says }) => says);
    // Neither says anything without its first part.
    const all = { ...(few.now && few), ...(recap.theme && { ...recap, ...(highlights.length && { highlights }) }) };
    return Object.keys(all).length ? all : null;
  },
  doc: (v) => (typeof v === "boolean" ? { is: v } : null),
  answers: (v) => (Array.isArray(v) ? v.map(answer).filter(Boolean) : null),
};

const CLEANS = new Map(Object.entries(FIELDS));
// A line as its id, its time, and the fields it names, or null for one that can't be read, like one
// a full disk cut off.
function read(words) {
  if (!words) return null; // After the last line of each piece read. Parsing that threw 1,281 times over eight days of the log.
  let said;
  try {
    said = JSON.parse(words);
  } catch {
    return null;
  }
  const at = typeof said?.at === "string" ? Date.parse(said.at) : NaN,
    id = oneLine(said?.id);
  if (!id || !Number.isFinite(at)) return null;
  const line = { id, at };
  // By what the line has, since it's a few of the many it can have, and asking for each took a sixth of reading the log.
  for (const name of Object.keys(said)) {
    const value = CLEANS.get(name)?.(said[name]);
    if (value) line[name] = value;
  }
  return line;
}

// Every line of some day files that can be read, in the order it was written.
export const linesIn = (files) =>
  files
    .flatMap((file) => file.split("\n"))
    .map(read)
    .filter(Boolean);

// Every answer in some lines, or in the text of some day files, the oldest first, each with when it was given, `by`, whose question it was,
// and `onBoard`, whether it was one on HQ's board, which only those say `who` of.
export const answersOf = (lines) =>
  lines.flatMap((line) =>
    (line.answers ?? []).map((one) => ({
      ...one,
      by: one.who || line.by || "",
      onBoard: Boolean(one.who),
      at: line.at,
    })),
  );
export const answersIn = (files) => answersOf(linesIn(files));

// The days' summaries by their day, each { now, next, you, at }, for every page that says what happened. What needs the person is
// left out once they've answered anything since, or once its day is over, since either can make it untrue. A day with a recap has it as
// `recap`, { theme, happened, highlights, at }, and one that has nothing else has no `now` and no `at`.
export function summariesOf(lines, now = Date.now()) {
  const few = new Map(),
    recaps = new Map(),
    keep = (map, day, at, said) => !(map.get(day)?.at > at) && map.set(day, { ...said, at }),
    answered = Math.max(0, ...lines.filter((line) => line.answers?.length).map(({ at }) => at));
  for (const { summary, day: its, at } of lines) {
    if (!summary) continue;
    const day = its ?? dayOf(at),
      { now: is, next, you, ...recap } = summary;
    if (is) keep(few, day, at, { now: is, next, you });
    if (recap.theme) keep(recaps, day, at, recap);
  }
  return new Map(
    [...new Set([...few.keys(), ...recaps.keys()])].map((day) => {
      const { now: is, next, you, at } = few.get(day) ?? {},
        today = day === dayOf(now),
        recap = recaps.get(day);
      return [
        day,
        {
          ...(is && { now: is, ...(today && next && { next }), ...(today && you && at > answered && { you }), at }),
          ...(recap && { recap }),
        },
      ];
    }),
  );
}

// What was asked for, in the order it was asked, from the lines in the order they were written. Each change says only what's
// new, so two made at once both count. A number belongs to the first ask that took it, told by when it was asked. What came
// of one goes when where it stands changes, since "you'll get a picture" isn't true once it's live. `went` is when it came to stand there.
// `did` is when the person said they had done their part, which its session checks next. Its words to paste and its steps stay for that, and
// `missed` says it came back from there with something still to do.
export const askNumber = (id) => Number(/^ask-(\d+)$/.exec(id)?.[1] ?? 0);
// What a line that only words an ask better, or says where it belongs, has. It isn't a change of the ask, so `at`, when it last changed, stays. Nor is a link that one
// already live or done lacked.
const WORDING = new Set(["id", "at", "asked", "title", "said", "again", "project"]),
  ENDED = new Set(["live", "done"]);
// `note` is what they typed along with a press on it, { as, words, at }, and stays with it until they press another.
// `all` keeps those that were dropped. `before` is one as it stood until the person changed it themselves.
export const asksOf = (lines, all = false) => toEnd(asksInSteps(lines, all));
// In steps, since a week of them takes 15 to 20ms.
export function* asksInSteps(lines, all = false) {
  const { now } = yield* asksByDay([yield* partsInSteps(lines)]);
  return asksNow(now, all);
}
// Each day's lines by what looks at them, since most of a day are about asks and nothing else goes by those.
// Of a day that only grew, a kind with nothing new keeps its list.
export const partsOf = (lines, was = null) => toEnd(partsInSteps(lines, was));
export function* partsInSteps(lines, was = null) {
  const parts = {
    asks: [],
    ideas: [],
    pushed: [],
    closes: [],
    merged: [],
    linked: [],
    others: [],
    answers: [],
    sessions: [],
    sums: [],
  };
  for (const [i, line] of lines.entries()) {
    if (i % LINES_A_STEP === 0) yield;
    const isAsk = askNumber(line.id) > 0;
    if (isAsk) parts.asks.push(line);
    if (line.idea || line.offer) parts.ideas.push(line);
    if (line.push) parts.pushed.push(line);
    if (line.closed) parts.closes.push(line);
    if (line.merged && line.session && line.sha) parts.merged.push(line);
    if (line.push || line.merged) parts.linked.push(line);
    if (!line.push && !line.summary && !isAsk && !line.idea) parts.others.push(line);
    if (line.answers?.length || line.kind === "decided") parts.answers.push(line);
    if (line.session) parts.sessions.push(line);
    if (line.summary || line.answers?.length) parts.sums.push(line);
  }
  for (const name of was ? Object.keys(parts) : []) if (same(parts[name], was[name])) parts[name] = was[name];
  return parts;
}
// From the parts of each day, and what this gave last time (by-day.js).
export const asksByDay = (parts, was = null) =>
  byDay(
    parts.map(({ asks }) => asks),
    was,
    { none: () => new Map(), copy: (asks) => new Map(asks), step: askSaid },
  );
export const asksNow = (asks, all = false) =>
  [...asks.values()].filter((one) => all || one.stands !== "dropped").sort((a, b) => a.number - b.number);
function askSaid(asks, line) {
  const number = askNumber(line.id),
    was = asks.get(number);
  // A move has no `asked`: old readers ignore it, and it changes neither the age nor the state of a request.
  if (line.forAsk) {
    if (was?.stands === "next" && line.forAsk === was.asked && line.position) {
      const { position: _, ...rest } = was;
      asks.set(number, { ...rest, ...(line.position !== "reset" && { position: line.position }), moved: line.press });
    }
    return;
  }
  // The whole of one, written into a new day (askLine), is for a reader that has nothing older.
  if (!line.asked || (was ? was.asked !== line.asked || line.kept : !line.ask || !line.title)) return;
  if (line.back) {
    if (was?.before) asks.set(number, was.before);
    return;
  }
  const { words, as, at: typed = line.at } = line.note ?? {},
    note = line.note ? (words ? { as, words, at: typed } : null) : was?.note;
  const stands = line.ask ?? was.stands,
    stays = stands === was?.stands,
    on = line.on ?? was?.on,
    project = line.project ?? was?.project,
    said = line.said ?? was?.said,
    // Earlier Start lines kept the reason only in the original words and note.
    reason = line.reason ?? was?.reason ?? (line.offer && line.said === `${line.title} · ${line.more}` && line.more),
    again = line.again ?? was?.again,
    at =
      was &&
      Object.keys(line).every(
        (name) =>
          WORDING.has(name) || (name === "by" && line.by === was.by) || (name === "links" && ENDED.has(was.stands)),
      )
        ? was.at
        : (line.went ?? line.at),
    did = line.did === true ? line.at : line.did || (stays && was.did),
    isBack = Boolean(was?.did) && stands === "needs-you",
    keeps = stays || line.did || isBack,
    copy = line.copy ?? (keeps ? was?.copy : ""),
    steps = line.steps ?? (keeps ? was?.steps : null),
    missed = line.missed || isBack || (stays && was.missed),
    questions = line.questions ?? (stays ? was.questions : null),
    // Those it once waited on, which its work still comes from.
    came = [...new Set([...(line.came ?? was?.came ?? []), ...(was?.questions ?? [])])].filter(
      (id) => !questions?.includes(id),
    ),
    position = stands === "next" && (line.position ?? (stays && was.position));
  let own = line.own ? was : stays && was.before;
  if (own?.position && !stays) {
    const { position: _, ...before } = own;
    own = before;
  }
  asks.set(number, {
    id: line.id,
    number,
    stands,
    title: line.title ?? was.title,
    more: line.more ?? (stays ? was.more : ""),
    by: line.by ?? was?.by ?? "",
    links: line.links ?? was?.links ?? [],
    asked: line.asked,
    at,
    went: line.went ?? (stays && line.ask !== "needs-you" ? was.went : line.at), // Put back to them, it asks anew.
    ...((line.offer || was?.offer) && { offer: line.offer || was.offer }),
    ...(reason && { reason }),
    ...(said && { said }),
    ...(on && { on }),
    ...(project && { project }),
    ...(again && again !== "none" && { again }),
    ...(copy && { copy }),
    ...(steps && { steps }),
    ...(did && { did }),
    ...(missed && { missed }),
    ...(questions && { questions }),
    ...(came.length && { came }),
    ...(note && { note }),
    ...(own && { before: own }),
    ...(position && { position }),
  });
}
// A link to a part of a doc, as its doc alone. Any other is as it was.
export const wholeDoc = (link) => link.replace(/(\.md)#.*$/i, "$1");
const slashed = (path) => path.replaceAll("\\", "/").replace(/#.*$/, ""),
  docsOf = ({ links }) => links.filter((link) => /\.md(?:#|$)/i.test(link)).map(slashed),
  NUMBER = /(?<![\w.:/$-])[a-z]{0,2}\d+(?=[a-z]?(?![\w%/]|[.:]\d))/gi,
  COUNTED_ON = 100,
  isSame = (one, other) => Boolean(one && other) && one.toLowerCase() === other.toLowerCase();
// An ask's docs and the numbers it's about. Kept, since each ask is held against every answer you gave.
const tells = new WeakMap();
const tellsOf = (ask) => {
  if (!tells.has(ask)) {
    const numbers = ask.questions ?? `${ask.title} ${ask.more}`.match(NUMBER) ?? [];
    tells.set(ask, { docs: docsOf(ask), numbers: new Set(numbers.map((one) => one.toLowerCase())) });
  }
  return tells.get(ask);
};
// Whether an ask is about a question, { id, doc, by }, or a doc's card, which has no number. Docs each count theirs from 1, so a small number is one of
// the doc the ask links to, or with none linked, of a doc whose session is on the ask. One on HQ's board has HQ's own number, whatever doc it names.
/** @param {any} ask @param {{ id?: any, doc?: any, by?: any, onBoard?: any }} item */
export function isAbout(ask, { id, doc, by, onBoard }) {
  const { docs, numbers } = tellsOf(ask),
    isIts = Boolean(doc) && (docs.length ? docs.includes(slashed(doc)) : isSame(plainly(ask.by), plainly(by))), // A card has the name as it reads.
    number = String(id ?? "").toLowerCase();
  if (!number) return docs.length > 0 && isIts;
  // Its words can only say which card it stands beside. To be answered by one takes `questions`, since a number in words can be a count.
  if (!ask.questions && docs.length && isIts) return true;
  return numbers.has(number) && (isIts || !doc || (onBoard && !docs.length) || parseInt(number, 10) >= COUNTED_ON);
}
// Whether the work an ask stands for is what came of your answer `one`, by the questions it waits on or once did. A small number with no doc
// can be anyone's, so that takes the same session, or HQ on either side.
export function isFrom(ask, { id, doc, by, key, who }) {
  const questions = [...(ask.questions ?? []), ...(ask.came ?? [])],
    isHqs = (name) => /^hq$/i.test(name || "hq");
  return (
    questions.length > 0 &&
    Boolean(id) &&
    isAbout({ ...ask, questions }, { id, doc, by, onBoard: Boolean(who) || /^board-/.test(key ?? "") }) &&
    (Boolean(doc) || parseInt(id, 10) >= COUNTED_ON || isSame(ask.by, by) || isHqs(ask.by) || isHqs(by))
  );
}
// Whether an answer can be all it needs: it has no words to paste, and says which questions it's about or links to nothing but docs.
const isAnswerable = (ask) =>
  !ask.copy && !ask.steps && Boolean(ask.questions || docsOf(ask).length === ask.links.length);
const isOn = (ask, { number, path, from, onBoard }) => isAbout(ask, { id: number, doc: path, by: from, onBoard });
// Those that need the person and that no card of `items` (NEEDS in home-data.js) already asks: the question, the doc, or the session it's about.
// One with more to it than its card shows isn't asked by that card. A session can be stopped on something else, so its card only stands for one that
// has nothing else to go by.
export const uncarded = (asks, items) =>
  asks.filter(
    (ask) =>
      ask.stands === "needs-you" &&
      !(
        isAnswerable(ask) &&
        items.some((item) =>
          item.kind === "agent"
            ? plainly(item.from) === plainly(ask.by) && !ask.questions && !ask.links.length
            : isOn(ask, item),
        )
      ),
  );
// Whether the answers on their way to these questions are all an ask still needs, so it doesn't need you again from the press on. `needing` is the
// docs that still ask something, as in `heardIn`: a doc of an ask that only links to docs still does until it's saved, unless one of these is on it.
export function isSettledBy(ask, items, { answers, needing }) {
  if (!isAnswerable(ask)) return false;
  if (!ask.questions) {
    const on = new Set(items.filter((item) => isOn(ask, item)).map(({ path }) => slashed(path ?? ""))),
      open = new Set(needing.map(({ path }) => slashed(path)));
    return on.size > 0 && docsOf(ask).length > 0 && docsOf(ask).every((doc) => on.has(doc) || !open.has(doc));
  }
  return unanswered(ask, answers).every((id) =>
    items.some((item) => isSame(String(item.number ?? ""), id) && isOn(ask, item)),
  );
}
// The same asks, with one whose questions you have all answered since being worked on, since whoever asked has it now. `needing` is the docs that
// still ask something (NEEDS_DOCS in docs-page.js), or undefined where that isn't known: one that only links to docs is answered once those ask no more.
// One with words to paste or steps to do is never answered by an answer. A question you sent back isn't answered either. With `items`, what's on your list now
// (NEEDS in home-data.js), one is with its session all the same until it's asked again.
export function heardIn(asks, answers, needing, { items = null } = {}) {
  const open = needing && new Set(needing.map(({ path }) => slashed(path))),
    isAgain = ({ id, doc }) =>
      open?.has(slashed(doc || "")) ||
      items.some(
        (item) =>
          isSame(String(item.number ?? ""), id) &&
          (item.onBoard || isSame(slashed(item.path ?? ""), slashed(doc ?? ""))),
      ),
    // One a doc asked again under another number has its answer there.
    isOver = (one, heard) => counts(one) || heard.some(({ doc, at, back }) => !back && doc === one.doc && at > one.at),
    counts = (one) => Boolean(one) && (!one.back || (Boolean(items) && !isAgain(one)));
  return asks.map((ask) => {
    if (ask.stands !== "needs-you" || ask.copy || ask.steps) return ask;
    // Since it came to need you, as its words can change after that.
    const heard = answers.filter((one) => one.at > (ask.went ?? ask.at) && isAbout(ask, one)),
      docs = docsOf(ask),
      isAll = ask.questions
        ? ask.questions.every((id) => counts(heard.findLast((one) => isSame(one.id, id))))
        : docs.length > 0 &&
          docs.length === ask.links.length &&
          Boolean(open) &&
          !docs.some((doc) => open.has(doc)) &&
          heard.some(({ doc }) => doc && docs.includes(slashed(doc))) &&
          heard.every((one) =>
            isOver(heard.findLast(({ id, doc }) => isSame(id, one.id) && doc === one.doc) ?? one, heard),
          );
    return isAll
      ? { ...ask, stands: "working", more: "You've answered it", went: Math.max(...heard.map(({ at }) => at)) }
      : ask;
  });
}
// Whether an ask can be for the session of its name that began at `since`. One is written down around when its session starts, so an older
// one was for another of that name.
const DAY_MS = 86_400_000;
export const isForRun = (ask, since) => ask.at > since - DAY_MS;
// The questions an ask comes after that have no answer yet: none since the ask was written down, or the last one only sent it back.
export const unanswered = (ask, answers) =>
  (ask.questions ?? []).filter((id) => {
    const last = answers.findLast(
      (one) => one.at > (ask.went ?? ask.at) && isSame(String(one.id ?? ""), id) && isAbout(ask, one),
    );
    return !last || last.back;
  });
// The same asks, with one nobody had marked as begun being worked on while the session it's for runs, unless it waits for a day or for an
// answer. `runs` is when each began, by request number when the project is known to the caller, else by name in lowercase.
// It's up next again if that one goes and nobody said what came of it.
export const begunIn = (asks, runs, answers = [], now = Date.now()) =>
  asks.map((ask) => {
    const since =
      ask.stands === "next" && ask.by ? (runs.get(ask.number) ?? runs.get(ask.by.toLowerCase())) : undefined;
    if (since === undefined || !isForRun(ask, since) || waitsFor(ask, now) || unanswered(ask, answers).length)
      return ask;
    return { ...ask, stands: "working", went: Math.max(ask.at, since) };
  });
// When an ask can be begun, where what's said of it has a day still to come, like "After a week of counting, on 12/31". Null for any other. A
// day that has been this year is next year's only when that's soon, or "You asked on 6/20" would wait for June. In January the same goes for
// "You saw it on 12/20", which was last year's.
const SOON_MS = 120 * DAY_MS,
  MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"],
  WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const A_DATE = [
    String.raw`(?<month>\d{1,2})\/(?<date>\d{1,2})(?:\/(?<year>\d{4}|\d{2}))?(?![\/\d]|rds?\b|\s+(?:of|times)\b)`, // Not "2/3 of the screens".
    String.raw`(?<isoYear>\d{4})-(?<isoMonth>\d{2})-(?<isoDate>\d{2})`,
    String.raw`(?<named>${MONTHS.join("|")})[a-z]*\.? (?<namedDate>\d{1,2})(?:st|nd|rd|th)?(?:,? (?<namedYear>\d{4}))?\b`,
    String.raw`(?<tomorrow>tomorrow)\b`,
  ].join("|"),
  A_WEEKDAY = String.raw`(?<weekday>${WEEKDAYS.join("|")})\b`,
  WAITS_FOR = String.raw`until|start(?:s|ing)?|begin(?:s|ning)?|wait(?:s|ing)? for|not before`;
// "The flicker I saw on Monday" is about the last one, so a weekday counts only after words that wait for it, and "tomorrow's docs" are no wait either.
const FROM_A_DAY = new RegExp(
    [
      String.raw`(?:\b(?:(?<ahead>${WAITS_FOR})\s+(?:(?:on|after|from)\s+)?|(?:on|after|from)\s+)|(?=tomorrow(?!['’]s)))(?:${A_DATE})(?!\s+to\b)`,
      String.raw`\b(?:${WAITS_FOR})\s+(?:(?:on|after|from)\s+)?${A_WEEKDAY}(?!\s+to\b)`,
    ].join("|"),
    "gi",
  ),
  // Any day at all that isn't when it has to be done by.
  NAMES_A_DAY = new RegExp(String.raw`(?<!\b(?:by|(?<!not )before|due)\s+)(?<![\w/-])(?:${A_DATE}|${A_WEEKDAY})`, "gi");
function dayFrom({ groups: said }, at, canBePast) {
  const asked = new Date(at),
    inDays = (days) => new Date(asked.getFullYear(), asked.getMonth(), asked.getDate() + days).getTime();
  if (said.tomorrow) return inDays(1);
  if (said.weekday) return inDays(((WEEKDAYS.indexOf(said.weekday.toLowerCase()) - asked.getDay() + 6) % 7) + 1);
  const month = said.named ? MONTHS.indexOf(said.named.toLowerCase()) : (said.month ?? said.isoMonth) - 1,
    date = said.date ?? said.isoDate ?? said.namedDate,
    given = said.year ?? said.isoYear ?? said.namedYear,
    day = (year) => new Date(year, month, date);
  if (day(2028).getMonth() !== month) return null; // Not a day at all, like "after 20/30 runs". 2028 has a 2/29.
  if (given) return day(given.length === 2 ? `20${given}` : given).getTime();
  const next = day(asked.getFullYear() + 1).getTime(),
    first = day(asked.getFullYear()).getTime();
  if (first < at - DAY_MS && next - at < SOON_MS) return next;
  const last = day(asked.getFullYear() - 1).getTime();
  return canBePast && !said.ahead && at - last < SOON_MS ? last : first;
}
// Every day an ask's words name, in turn, kept by its number till they change: a draw asks for them, and in Herdr's script engine running
// this pattern over each ask took a draw of Home past the 50ms it has (2026-12-24, with 45 not started). One pattern for each of `named`.
const named = new Map([FROM_A_DAY, NAMES_A_DAY].map((days) => [days, new Map()]));
// The reason to start an idea can name a deadline. A later note can still schedule the request.
const ideaReason = (ask) => ask.offer && ask.more === ask.reason;
function daysIn(ask, days) {
  const { number, title, at } = ask,
    more = ideaReason(ask) ? null : ask.more;
  const kept = named.get(days),
    had = kept.get(number);
  if (had && had.title === title && had.more === more && had.at === at) return had.found;
  const found = [];
  for (const words of [title, more]) {
    if (!words) continue;
    days.lastIndex = 0;
    for (let one; (one = days.exec(words));) found.push(dayFrom(one, at, days === FROM_A_DAY)); // The other list is the careful one.
  }
  kept.set(number, { title, more, at, found });
  return found;
}
const dayLeft = (ask, days, now) =>
  ask.stands === "next" ? (daysIn(ask, days).find((day) => day > now) ?? null) : null;
export const waitsFor = (ask, now = Date.now()) => dayLeft(ask, FROM_A_DAY, now);
export const inOrder = (a, b) => (a.position ?? 0) - (b.position ?? 0) || a.asked - b.asked || a.number - b.number;
// As the list and the board show them: one you pressed Do next on is on top, then the newest. HQ starts them by `inOrder`, so none waits forever.
export const newestOnTop = (a, b) => (a.position ?? 0) - (b.position ?? 0) || b.asked - a.asked || b.number - a.number;
export const orderOf = (asks, answers = [], now = Date.now()) =>
  asks
    .filter((one) => one.stands === "next" && !one.settled && !waitsFor(one, now) && !unanswered(one, answers).length)
    .sort(inOrder);
// Whether it names any day still to come, or one that can't be placed, for where a wrong guess would call it done.
const SOME_DAY = /\b(?:next (?:week|month|year)|(?:in|after) (?:a|an|one|two|three|\d+) (?:days?|weeks?|months?))\b/i;
export const mayWaitFor = (ask, now = Date.now()) =>
  Boolean(dayLeft(ask, NAMES_A_DAY, now)) ||
  SOME_DAY.test(ask.title) ||
  (!ideaReason(ask) && SOME_DAY.test(ask.more ?? ""));
// The last of those, kept until the log, what still asks or who runs is another, since a draw and each second ask for it.
export class Heard {
  constructor() {
    this.asks = null;
    this.answers = null;
    this.key = null;
    this.now = null;
  }
  in(asks, answers, needing, { runs = new Map(), items = [] } = {}) {
    const on = items.filter(({ number }) => number).map(({ number, path, onBoard }) => ({ number, path, onBoard })),
      key = JSON.stringify([dayOf(Date.now()), needing?.map(({ path }) => path), on, ...runs]);
    if (this.asks !== asks || this.answers !== answers || this.key !== key)
      Object.assign(this, {
        asks,
        answers,
        key,
        now: begunIn(heardIn(asks, answers, needing, { items: on }), runs, answers),
      });
    return this.now;
  }
}
export const askLine = ({
  id,
  offer,
  reason,
  position,
  stands,
  title,
  said,
  more,
  by,
  links,
  on,
  project,
  again,
  copy,
  steps,
  did,
  missed,
  questions,
  came,
  note,
  asked,
  at,
}) => ({
  id,
  kept: true,
  ...(offer && { offer }),
  ...(reason && { reason }),
  ...(position && { position }),
  ask: stands,
  asked: new Date(asked).toISOString(),
  title,
  ...(said && { said }),
  ...(more && { more }),
  ...(by && { by }),
  ...(links.length && { links }),
  ...(on && { on }),
  ...(project && { project }),
  ...(again && { again }),
  ...(copy && { copy }),
  ...(steps && { steps }),
  ...(did && { did: new Date(did).toISOString() }),
  ...(missed && { missed }),
  ...(questions && { questions }),
  ...(came && { came }),
  ...(note && { note: { ...note, at: new Date(note.at).toISOString() } }),
  at: new Date(at).toISOString(),
});
export const ASK_LINKS_MOST = 4; // A row on Home has a button for each.

// The entries in the text of some day files, given oldest first, as the newest first. An entry's
// time is its last change, so work that keeps growing stays near the top.
export const entriesIn = (files) => entriesOf(linesIn(files));
export const entriesOf = (given) => toEnd(entriesInSteps(given));
// What work in steps comes to, for whoever can wait for all of it.
export function toEnd(steps) {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}
// The same in steps, for our panels, since a few days of the log take their engine a quarter of a second and the window can't draw meanwhile.
const LINES_A_STEP = 100,
  PUSHES_A_STEP = 10;
export function* entriesInSteps(given) {
  return (yield* entriesByDay([yield* partsInSteps(given)])).entries;
}
// These keys only tell whether the list changed. Feed whole pieces to the digest so
// a comparison doesn't keep another copy of thousands of requests and pushes.
export function* arrayKey(items) {
  const hash = createHash("sha256");
  for (let i = 0; i < items.length; i += LINES_A_STEP) {
    if (i) yield;
    hash.update(JSON.stringify(items.slice(i, i + LINES_A_STEP)));
  }
  return hash.digest("hex");
}
// From the parts of each day, and what this gave last time, which `entries` and `pushes` are the very same as where nothing of theirs
// changed. How long work took and whether it's live can turn on lines days apart, a push and what its session said, so that's found for the
// whole log whenever a line of such a kind came, and a day is gone through again when it, or what a line in it came to, isn't what it was.
export function* entriesByDay(parts, was = null) {
  const all = (name) => parts.flatMap((one) => one[name]),
    pushed = all("pushed"),
    closes = all("closes"),
    merged = all("merged");
  yield;
  const isKnown = Boolean(was) && same(pushed, was.pushed),
    push = isKnown ? was.push : yield* pushesNow(pushed),
    isOut = isKnown && same(closes, was.closes),
    out = isOut ? was.out : yield* shipped(closes, push.lines);
  yield;
  // Only one that's live says anything of when something else was asked for.
  const asked = (yield* askedOf(all("asks"))).filter((ask) => ask.live),
    askedAs = yield* arrayKey(asked);
  yield;
  const isTimed = isOut && same(merged, was.merged) && askedAs === was.askedAs,
    timed = isTimed ? was.timed : yield* alikeAs(yield* times(merged, out, closes, asked), was?.timed);
  yield;
  const { live, merges } = timed;
  // A day with no new line of these is the very same list again, so it isn't compared one by one.
  const others = parts.map((one) => one.others),
    rows = others.map((lines, i) =>
      isTimed && was.others[i] === lines
        ? was.rows[i]
        : lines.map((said) => [said, live.get(said), merges.get(said), out.reports.has(said)]),
    );
  const fold = yield* byDay(rows, was?.fold, {
    none: () => ({ entries: new Map(), apart: new Map() }),
    copy: ({ entries, apart }) => ({ entries: new Map(entries), apart: new Map(apart) }),
    step: entrySaid,
    isSame: same,
  });
  const kept = { pushed, closes, merged, push, out, askedAs, timed, others, rows, fold, pushes: push.newest };
  if (was && fold.now === was.fold.now && isKnown) return { ...kept, told: was.told, entries: was.entries };
  const told = new Map(),
    before = new Map(was?.entries.map((one) => [one.id, one])),
    entries = [];
  for (const [i, entry] of [...fold.now.entries.values(), ...push.failures].entries()) {
    if (i % LINES_A_STEP === 0) yield;
    const one = was?.told.get(entry) ?? orBefore(toldOf(entry), before.get(entry.id));
    told.set(entry, one);
    if (one) entries.push(one);
  }
  yield;
  return { ...kept, told, entries: entries.sort((a, b) => b.at - a.at) };
}
// All that's known from the pushes alone.
function* pushesNow(pushed) {
  const lines = weighed(pushed),
    began = beganIn(lines);
  yield;
  return { lines, began, newest: pushesIn(lines, lines, began), failures: failures(lines, began) };
}
// What says all that it did `before` is the very same, so nothing is made of it again. Most of its parts are the very same already, and only
// the others are read.
const isAlike = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
function orBefore(now, before) {
  if (!now || !before) return now;
  const names = Object.keys(now);
  return names.length === Object.keys(before).length &&
    names.every((name) => name in before && isAlike(now[name], before[name]))
    ? before
    : now;
}
function* alikeAs({ live, merges }, before) {
  let i = 0;
  for (const [now, was] of [
    [live, before?.live],
    [merges, before?.merges],
  ])
    for (const [line, how] of now) {
      if (++i % PUSHES_A_STEP === 0) yield;
      now.set(line, orBefore(how, was?.get(line)));
    }
  return { live, merges };
}
// An entry as it's given, from how it stands in the log, or null for one with nothing to show, like a message no title was given for.
function toldOf(entry) {
  const kind = entry.kind ?? (entry.live ? "shipped" : entry.doc?.is || entry.read ? "read" : "");
  if (!kind || !entry.title) return null;
  return asEntry({ ...entry, at: entry.when ?? Math.max(entry.at, entry.live?.at ?? 0), kind });
}
// One line put into the entries so far. `went` is how it went live, and `merge` how long that took where it was merged.
function entrySaid({ entries, apart }, [said, went, merge, read]) {
  // What a session pushed after its pull request merged is work of its own, though its message went on from that one. The
  // merge itself has no commits here, since they came with a fetch.
  const one = entries.get(said.id),
    own = ({ sha }) => `${said.id}-${sha.slice(0, 12)}`;
  if (said.closed && one?.merged && went?.commits?.length && said.sha !== one.sha && !apart.has(said.id))
    apart.set(said.id, own(said));
  // The merge can be told of after that, and then it's the entry already there that moves.
  if (said.merged && one?.live?.commits?.length && said.sha !== one.sha) {
    apart.set(said.id, own(one));
    entries.set(own(one), { ...one, id: own(one) });
    entries.delete(said.id);
  }
  const id = (said.closed && !(one?.merged && said.sha === one.sha) && apart.get(said.id)) || said.id,
    was = entries.get(id);
  // A card shows the report whenever there is one, so words written over it would never be seen.
  if (!said.closed) {
    entries.set(id, {
      ...was,
      ...(said.merged && { more: "", last: "", live: { took: merge } }),
      ...said,
      when: said.when, // Said again without it, this is new now.
      ...(said.title && {
        written: { title: said.title, more: said.more ?? was?.written?.more ?? "", isPull: Boolean(said.merged) },
      }),
      ...(said.over && { report: "" }),
    });
    return;
  }
  // Once something is live, only more said of that same commit changes it, or what went live after it. Where another
  // session's push took it there and its own commits aren't known, the first message after it with nothing waiting tells of it.
  const isAfter = Boolean(
    was?.live?.landed && !was.live.commits?.length && !went && !said.ahead && !was.isAfter && was.repo === said.repo,
  );
  if (was?.live && !went && !isAfter && (was.sha !== said.sha || was.repo !== said.repo)) return;
  // A doc is still there to read after a message that neither has one nor is live.
  if (was?.doc?.is && !was.live && !went && !said.doc?.is) return;
  // A message says all of it again, so nothing of the last one is left but what was named for it. Once the work is live, it's
  // only the last step of it.
  const now = went ? { ...went, commits: together(went, was?.live) } : was?.live,
    whole = was?.merged && was.last ? was : now && sumOf(now);
  // One that only says how it went, like "CI passed, so nothing is left to do", moves when this was and leaves what it was.
  const told = was?.closed &&
    !was.merged &&
    !whole &&
    saysLess(said, was.title, now?.change) && { title: was.title, more: was.more, report: was.report };
  entries.set(id, {
    ...(was?.kind && { kind: was.kind }),
    ...(was?.merged && { merged: was.merged }),
    ...(was?.written && { written: was.written }),
    ...said,
    id,
    live: now,
    isAfter: isAfter || Boolean(!went && was?.isAfter),
    read: read || was?.read, // What it says next of other work doesn't take that away.
    ...told,
    ...(whole && { title: whole.title, more: whole.more, last: said.title }),
  });
}
// `live` is how it got there, where that's known: a push that "passed" CI, or a pull request "merged", which says nothing of CI.
// `written` is what somebody said of it on purpose, with `activity add`, as { title, more }: its title can be a closing message's or a commit's
// since. `isPull` is on a pull request's own title, which is what it's called.
// `change` is the subject of the commit its title is from, or of the one that push ended on, and `fixed` when CI passed again after one that went wrong.
const asEntry = ({
  id,
  at,
  when,
  kind,
  title,
  merged,
  more = "",
  by = "",
  repo = "",
  links,
  report = "",
  last,
  live,
  answers,
  fixed,
  branch,
  newest,
  written,
}) => ({
  id,
  at,
  kind,
  title: live ? nowLive(title) : title,
  more,
  by,
  repo,
  links: [...new Set([merged, ...(links ?? []), live?.commit].filter(Boolean))],
  report,
  ...(last && { last }),
  ...(answers?.length && { answers }),
  ...(live && { live: live.at ? "passed" : "merged" }),
  ...(live?.change && { change: mainOf(live.commits)?.title ?? live.change }),
  ...(live && { areas: areasOf(live) }),
  ...(live?.took && !when && { took: live.took }), // Its own times would say the other one.
  ...(fixed && { fixed }),
  ...(branch && { branch }),
  ...(newest && { newest }),
  ...(written && { written }),
});

// A session says its work is ready before it's pushed, and once that's live its row can't say it isn't: "built and committed, but
// not pushed" is "built", and "the fix is ready to push" is "the fix is live". Only at the title's end, since what comes after can
// be what's wrong, and only of the work itself, since a title can be about what a push does.
const PLACE = "(?: (?:locally|here|yet))?(?: (?:as|on|in|onto|at) (?:the |a |its )?[^\\s,;]+){0,3}",
  UNPUSHED = `(?:ready to push|committed|rebased|not (?:yet )?pushed|unpushed)${PLACE}`;
const TAIL = new RegExp(
    `(?:,|,? (?:and|but|though)) (?:(?:it (?:isn't|hasn't been)|nothing(?:'s| is| has been)) pushed(?: yet)?|(?:(?:\\w+ed|and),? ){0,4}${UNPUSHED})$`,
    "i",
  ),
  WAITS = new RegExp(`^((?:\\S+ ){1,6}?)(is|are) ${UNPUSHED}$`, "i"),
  HASH = "[0-9a-f]{7,40}\\b",
  // "in separate local commit a42c740b1, directly on top of 8e6295238", up to that commit's own name.
  LOCAL = new RegExp(
    `( is| are)? (?:in (?:an? )?(?:separate local commits?(?: ${HASH})?|local commits? ${HASH})|locally and committed it as ${HASH})(?=$|[,.]| and )(?:, (?:directly )?(?:on top of|preserving) [^,]*${HASH})?`,
    "i",
  ),
  TELLS = /\b(?:when|if|that|which|whether|warns?|says?|shows?)\b/i;
const TAILS_MOST = 3; // Each is a clause of its own: "built and committed, but not pushed" has two.
export function nowLive(title) {
  if (TELLS.test(title)) return title;
  let words = title.replace(LOCAL, (_, is) => (is ? `${is} live` : ""));
  for (let i = 0; i < TAILS_MOST; i++) words = words.replace(TAIL, "");
  return words.replace(WAITS, "$1$2 live");
}

// Whether `title` has less to tell than what its session said `before` it. Where a commit is known, its subject says more than that
// some work is done, so then only what changed is worth keeping.
function saysLess({ title, more }, before, change) {
  if (!isStatus(title, more)) return false;
  const news = newsIn(title);
  return change ? !news && newsIn(before) > 1 : news < 2 && newsIn(before) > news;
}

// What some pushed work was, as { title, more }: its newest feature, else its newest commit, and the rest by name. With no
// commits known, as for a push from another clone, it's the subject of the one the push ended on. A line that doesn't name
// its commits is from before they were kept, and is told by its message, as it was then.
const ALSO_MOST = 6;
const subject = (title) => activityTitle(bare(title.replace(/ \(#\d+\)$/, "")));
const mainOf = (commits) =>
  commits?.find(({ title }) => /^(?:[A-Z][A-Z0-9]*-\d+:? )?feat\b/.test(title)) ?? commits?.[0];
// The part each commit names itself, "docs" in "fix(docs): ...", once for each that does.
const areasOf = ({ commits, change }) =>
  (commits?.length ? commits.map(({ title }) => title) : [change ?? ""])
    .map((title) => /^[a-z]+\(([^)]+)\)!?: /.exec(title)?.[1])
    .filter(Boolean);
function sumOf({ commits, change }) {
  if (!commits) return null;
  if (!commits.length) return change ? { title: subject(change), more: "" } : null;
  const main = mainOf(commits),
    rest = commits.filter((one) => one !== main).map(({ title }) => subject(title)),
    left = rest.length - ALSO_MOST;
  const also = [...rest.slice(0, ALSO_MOST), ...(left > 0 ? [`${left} more`] : [])];
  return {
    title: `${subject(main.title)}${rest.length ? `, and ${rest.length} more ${rest.length === 1 ? "change" : "changes"}` : ""}`,
    more: [main.more, also.length && `Also: ${also.join("; ")}.`].filter(Boolean).join("\n"),
  };
}

// A commit's page, from the address of a run on it.
const commitAt = ({ links = [], sha }) => {
  const repo =
    sha && links.map((link) => /^(https:\/\/[^/]+\/[^/]+\/[^/]+)\/actions\/runs\//.exec(link)?.[1]).find(Boolean);
  return repo && `${repo}/commit/${sha}`;
};

// The same commit can be pushed in a repo and in its fork, and each is a push of its own. The id has only the
// commit, so lines written before this read right too.
export const pushOf = (line) => `${line.repo}\n${line.branch}\n${line.id}`;
// Two watches of one push can end together, and the later one's line be first, so a push began at the earliest of them.
export const startOf = (line) => line.since || line.at;

// The lines with "unknown" for each pass that doesn't settle a push. A failure push-watch saw outside GitHub's
// own runs, like a deploy's, stands until a later look that saw past those runs too: the sidebar's sees them alone.
const ofRuns = (link) => /\/actions\/runs\//.test(link),
  seesRunsOnly = ({ links = [] }) => links.length > 0 && links.every(ofRuns);
export function weighed(lines) {
  const last = new Map();
  lines.forEach((line, i) => {
    if (line.push === "failed" && line.links?.length && !seesRunsOnly(line)) last.set(pushOf(line), i);
  });
  return lines.map((line, i) =>
    line.push === "passed" && last.has(pushOf(line)) && (i < last.get(pushOf(line)) || seesRunsOnly(line))
      ? { ...line, push: "unknown" }
      : line,
  );
}

// The closing messages that are live, each with when that was and its commit's page. A push that
// passed speaks for the first message of its session after it began, when that left nothing unpushed
// and no later push had begun. With no such message, it speaks for one that ended on the very commit it
// pushed, like a session that asked whether to push, and so does a push no session is known for, which
// is what the sidebar writes of a plain `git push`. Work it `carries` for another session is live too, by the last
// message of that session before it. Anything else the session says is other work.
function* shipped(closes, pushed) {
  const live = new Map(),
    reports = new Set(),
    pushes = new Map();
  // Watching a commit again is still the same push, which began when it first did. A failure says more than a pass that
  // settles nothing, whichever was written first.
  for (const line of pushed) {
    const was = pushes.get(pushOf(line));
    pushes.set(pushOf(line), {
      ...line,
      ...was,
      since: Math.min(was?.since ?? Infinity, startOf(line)),
      ...(line.push === "failed" && was?.push === "unknown" && { push: "failed" }),
      ...(line.push === "passed" && { push: "passed", at: was?.push === "passed" ? was.at : line.at }),
    });
  }
  const all = [...pushes.values()];
  // Looked up rather than gone through for each push, since Herdr stops what takes it too long, and the
  // whole log is thousands of lines.
  const by = (name, list) => {
    const groups = Map.groupBy(
      list.filter((one) => one[name]),
      (one) => `${one[name]}\n${one.repo}`,
    );
    return (push) => (push[name] && groups.get(`${push[name]}\n${push.repo}`)) || [];
  };
  const said = by("session", closes),
    on = by("sha", closes),
    others = by("session", all);
  // What it carried for others: of each session the last message before it began, or the first after, with what that one
  // was still told of. What a session says later on the same commit is about something else.
  const took = (push) => {
    const theirs = [...new Set(push.carries ?? [])]
      .flatMap((sha) => on({ sha, repo: push.repo }))
      .filter((close) => close.ahead && close.session && close.session !== push.session)
      .sort((a, b) => a.at - b.at);
    return [...Map.groupBy(theirs, (close) => close.session).values()].map((some) => {
      const then = some.findLast((close) => close.at <= push.since) ?? some[0];
      return some.findLast((close) => close.id === then.id);
    });
  };
  // In the order they were made, since CI can end in another, and each looks for what the ones before it made live.
  const failed = new Map();
  for (const [i, push] of all.toSorted((a, b) => a.since - b.since).entries()) {
    if (i % PUSHES_A_STEP === 0) yield;
    const branch = `${push.repo}\n${push.branch}`;
    if (push.push === "failed") {
      if (!failed.has(branch)) failed.set(branch, []);
      failed.get(branch).push(push);
    }
    if (push.push !== "passed") continue;
    // A plain push has no session. Repeating a waiting tip ties the repair to the batch it landed.
    const attempts = (failed.get(branch) ?? []).reverse(),
      batch = attempts.filter((one) => one.carries?.some((sha) => push.carries?.includes(sha)));
    failed.delete(branch);
    const later = Math.min(
      ...others(push)
        .filter((one) => one.since > push.since)
        .map((one) => one.since),
    );
    const first = push.session
      ? said(push).find((close) => !close.ahead && close.at >= push.since && close.at < later)
      : on(push).find((close) => !close.ahead);
    // A session can push a few times before it says anything that's live, like a fix for what failed CI, and then its
    // message is about all of them.
    const spoke =
      push.session && first ? (said(push).findLast((close) => close.at < first.at && live.has(close))?.at ?? 0) : 0;
    const work =
      push.session && first
        ? [
            push,
            ...others(push)
              .filter((one) => one.since >= spoke && one.since < push.since)
              .sort((a, b) => b.since - a.since),
          ]
        : [...batch.filter((one) => !one.session), push];
    // A repair can undo another session's change. Resolve reverts across the whole batch before assigning credit.
    const undone = revertedIn([push, ...attempts.filter((one) => batch.includes(one) || work.includes(one))]);
    // Several sessions can stop on one checkout's tip. Only the one credited with a landed commit did the work, or where nobody
    // is, the one that closed there first, as commitsOf (bin/activity.mjs) has it. Keep the others' reports to read, without
    // giving them the push's time, link or rocket. One that's there alone keeps it even when every commit is someone else's: a
    // push can carry work whose commits went out in an earlier one, as nine did on 12/22.
    const wrote = (close) =>
      close.session && [push, ...batch].some((one) => ownOf(one, close, undone, one.session)?.commits?.length);
    const belongs = (close) => {
      if (wrote(close)) return true;
      const there = on(close).filter((other) => other.ahead);
      if (!there.some(wrote)) {
        const first = there.reduce((a, b) => (b.at < a.at ? b : a), close);
        if (first.session === close.session) return true;
      }
      if (close.report) reports.add(close);
      return false;
    };
    const waited = on(push).filter(
      (close) => close.ahead && !(first?.session && close.session === first.session) && belongs(close),
    );
    for (const close of [first, ...waited].filter(Boolean)) {
      const known = live.get(close);
      live.set(close, {
        at: Math.max(known?.at ?? 0, push.at),
        commit: commitAt(push),
        change: push.title,
        push,
        commits: together(
          ...(close === first ? work : [push]).map((one) => ownOf(one, close, undone, one.session ?? close.session)),
          known,
        ),
      });
    }
    // The push's own title is of its last commit, which is someone else's work.
    for (const close of took(push))
      if (!live.has(close) && belongs(close)) {
        // Only an explicit credit belongs to a worker. Untagged commits are the pusher's, even on a plain push.
        const commits = together(...[push, ...batch].map((one) => ownOf(one, close, undone)));
        if (!commits?.length && [...undone].some((one) => one.session === close.session)) continue;
        const sha = mainOf(commits)?.sha ?? push.sha;
        live.set(close, { at: push.at, commit: commitAt({ ...push, sha }), push, commits, landed: true });
      }
  }
  yield;
  return { live, reports, pushes: all };
}

// Puts the times of each closing message that went live on it, as `took` (ship-times.js), and gives those of each merged
// pull request by its line. Work went live with the first push that had it, even one CI failed, since that's when it got
// there, and it was ready once its session said so of the commit that went. So a time marked by hand, like HQ's on an
// ask, only says which work the ask was, never when it was live.
// As { live, merges }, with a new `live`, since what went live is found less often than this.
function* times(merged, { live: out, pushes: pushed }, closes, asked) {
  const live = new Map([...out].map(([close, how]) => [close, { ...how }]));
  const merges = merged
    .map((line) => ({
      line,
      close: closes.findLast(
        (one) => one.session === line.session && one.repo === line.repo && one.sha === line.sha && one.at <= line.at,
      ),
      how: { push: { ...line, since: line.at } },
    }))
    .filter(({ close }) => close);
  const carrier = new Map(),
    asks = Map.groupBy(asked, (ask) => ask.by),
    said = Map.groupBy(closes, (close) => `${close.session}\n${close.repo}`),
    pushes = [...pushed, ...merges.map(({ how }) => how.push)];
  // `over` is when the next push that passed began, whoever's it was, since it took what a failed one brought live as well.
  const passes = new Map(),
    over = new Map();
  for (const push of pushes.sort((a, b) => b.since - a.since)) {
    if (push.push === "failed") over.set(push, passes.get(push.repo) ?? Infinity);
    else if (push.push === "passed") passes.set(push.repo, push.since); // A merge says nothing of CI.
    for (const sha of [push.sha, ...(push.carries ?? [])]) carrier.set(`${push.repo}\n${sha}`, push);
  }
  const went = (close) => carrier.get(`${close.repo}\n${close.sha}`);
  yield;
  // Each session's work that went out, in order, so nothing is counted from before the one that went before it.
  const outs = Map.groupBy(
    [...[...live].filter(([close]) => close.session).map(([close, how]) => ({ close, how })), ...merges].sort(
      (a, b) => a.how.push.since - b.how.push.since,
    ),
    ({ close }) => close.session,
  );
  const tried = Map.groupBy(
    pushed.filter((push) => push.push === "failed" && push.session).sort((a, b) => a.since - b.since),
    (push) => `${push.session}\n${push.repo}`,
  );
  for (const some of outs.values()) {
    let before = 0;
    for (const [i, { close, how }] of some.entries()) {
      if (i % PUSHES_A_STEP === 0) yield;
      const { push } = how,
        end = some.slice(i + 1).find((one) => one.how.push !== push)?.how.push.since ?? Infinity;
      const its = `${close.session}\n${close.repo}`,
        tries = tried.get(its) ?? [];
      before = Math.max(before, ...tries.map((one) => over.get(one)).filter((at) => at < push.since));
      const firstTry = tries.find((one) => one.since > before && one.since < push.since)?.since ?? Infinity; // Its own first try, fixed forward since.
      const waits = said
        .get(its)
        .filter(
          (one) =>
            one.ahead &&
            one.at > before &&
            one.at < firstTry &&
            went(one)?.since > one.at &&
            went(one).since <= push.since,
        );
      const last = waits.at(-1),
        first = last && waits.find((one) => one.sha === last.sha),
        at = Math.min(firstTry, last ? went(last).since : push.since);
      const mine = (asks.get(close.by || null) ?? []).filter(
        (ask) => ask.asked > before && ask.asked < at && ask.live >= at && ask.live < end,
      );
      const typed = (last ?? close).began ?? 0,
        asked = Math.min(...mine.map((ask) => ask.asked)),
        marked = Math.min(...mine.map((ask) => ask.working).filter((one) => one >= asked));
      const started =
        typed > before && typed < at
          ? { at: typed, by: "typed" }
          : Number.isFinite(marked)
            ? { at: marked, by: "working" }
            : null;
      // The last go it stopped for. The message after a stop says when that one came, and often only once it's live.
      const go = said
        .get(its)
        .map((one) => one.resumed)
        .findLast((one) => one > first?.at && one < at);
      // Its session said nothing of it waited before that push, so an earlier one the log never heard of took it.
      const sooner = said.get(its).some((one) => !one.ahead && one.at >= (last ?? close).at && one.at < at);
      how.took = sooner
        ? null
        : tookOf({
            ...(Number.isFinite(asked) && (!started || asked <= started.at) && { asked: { at: asked, by: "ask" } }),
            ...(started && { started }),
            ...(first && { ready: { at: first.at, by: "close" } }),
            ...(first && go && { go: { at: go, by: "answer" } }),
            live: { at, by: (last ? went(last) : push).merged ? "merge" : "push" },
          });
      const reviewed = [last, close].map((one) => one?.reviewed).find((one) => one > before && one < at);
      if (how.took && reviewed) {
        const all = said.get(its),
          // Each stop from the message that said it was ready to the go the next one notes.
          held = all.reduce((sum, { resumed }, i) => {
            const stop = Math.max(all[i - 1]?.at ?? Infinity, reviewed);
            return sum + (resumed && resumed < at ? Math.max(0, resumed - stop) : 0);
          }, 0);
        Object.assign(how.took, { reviewed: { at: reviewed }, held });
      }
      if (some[i + 1]?.how.push !== push) before = push.since;
    }
  }
  return { live, merges: new Map(merges.map(({ line, how }) => [line, how.took])) };
}
// When each ask was asked, first marked as being worked on by the session that had it at the end, and marked live. Many
// written down at once had been asked before that, so when is unknown and they're left out: HQ began the list on 12/21 with
// 50 in five minutes, and the most really asked in five since is 5.
const LISTED = 8,
  LISTED_MS = 5 * 60_000;
function* askedOf(lines) {
  const asks = new Map();
  for (const [i, line] of lines.entries()) {
    if (i % LINES_A_STEP === 0) yield;
    if (!line.asked || line.kept) continue;
    const one = asks.get(line.id) ?? asks.set(line.id, { asked: line.asked, by: "", marks: [], live: 0 }).get(line.id);
    if (line.asked !== one.asked) continue;
    one.by = line.by ?? one.by;
    if (line.ask === "working") one.marks.push({ by: one.by, at: line.at });
    if (["live", "done"].includes(line.ask) && !one.live) one.live = line.went ?? line.at;
  }
  const all = [...asks.values()].sort((a, b) => a.asked - b.asked),
    listed = new Set();
  for (const [i, one] of all.entries()) {
    if (i % LINES_A_STEP === 0) yield;
    if (all[i + LISTED - 1]?.asked - one.asked <= LISTED_MS)
      for (const near of all.slice(i, i + LISTED)) listed.add(near);
  }
  return all
    .filter((one) => !listed.has(one))
    .map(({ marks, ...one }) => ({ ...one, working: marks.find((mark) => mark.by === one.by)?.at ?? 0 }));
}

// The log keeps titles, not Git's revert bodies. Walk pushes newest first so a reverted revert undoes nothing.
function revertedIn(pushes) {
  const titles = new Set(),
    undone = new Set();
  for (const { commits } of pushes) {
    if (!commits?.length) continue;
    for (const one of commits) if (titles.delete(one.title)) undone.add(one);
    for (const one of commits) {
      const match = /^Revert "(.+)"$/.exec(one.title);
      if (match && !undone.has(one)) titles.add(match[1]);
    }
  }
  return undone;
}

// The commits of a push that a closing message is about: its own session's. Undefined when they're all someone else's, since the
// message says more than they do, and empty when the push names none.
function ownOf({ commits }, close, undone, uncredited) {
  const own = commits?.filter((one) => !undone.has(one) && (one.session ?? uncredited) === close.session);
  return own?.length || !commits?.length ? { commits: own } : undefined;
}
// The commits of some pushes, given newest first, each once, or undefined when none of them names any.
const together = (...pushes) =>
  pushes.some((one) => one?.commits)
    ? [...new Map(pushes.flatMap((one) => one?.commits ?? []).map((one) => [one.sha, one])).values()]
    : undefined;

// When each push began, by the first of the watches that saw it, since two can write it down seconds apart.
export function beganIn(lines) {
  const began = new Map();
  for (const push of lines.filter((line) => line.push))
    began.set(pushOf(push), Math.min(began.get(pushOf(push)) ?? Infinity, startOf(push)));
  return began;
}
// How the newest push of each repo that ended went, as { repo, at, passed, link }, by the repo's name.
export function pushesIn(given, lines = weighed(given), began = beganIn(lines)) {
  const newest = new Map();
  for (const line of lines)
    if (["passed", "failed"].includes(line.push) && line.repo) {
      const was = newest.get(line.repo),
        since = began.get(pushOf(line));
      if (!was || since >= was.since)
        newest.set(line.repo, {
          repo: line.repo,
          since,
          at: line.at,
          passed: line.push === "passed",
          link: line.links?.[0] ?? null,
        });
    }
  return newest;
}

// Pushes to a main branch that CI failed, one entry for each stretch until it passed again. CI can end
// in another order than the pushes were made in, and only one made after the last that failed fixes it. A run no pass
// of its push had seen still counts after one, since push-watch doesn't wait for a Mac that hasn't started.
function failures(lines, began) {
  const open = new Map(),
    passes = new Map(),
    seen = new Map(),
    all = [];
  for (const push of lines.filter((line) => line.push)) {
    if (push.push === "unknown") continue;
    const where = `${push.repo} ${push.branch}`,
      run = open.get(where),
      since = began.get(pushOf(push)); // Watching it again isn't another push.
    if (push.push === "passed") {
      seen.set(pushOf(push), [...(seen.get(pushOf(push)) ?? []), ...(push.links ?? [])]);
      passes.set(where, Math.max(passes.get(where) ?? 0, since));
      if (run && since >= run.since) {
        run.passed = push.at;
        open.delete(where);
      }
    } else if (
      since <= passes.get(where) &&
      !(
        since === passes.get(where) &&
        seen.has(pushOf(push)) &&
        push.links?.some((link) => !seen.get(pushOf(push)).includes(link))
      )
    )
      continue; // Fixed already.
    else if (run) Object.assign(run, { at: push.at, since: Math.max(run.since, since), pushes: [...run.pushes, push] });
    else {
      const begun = { at: push.at, since, pushes: [push] };
      open.set(where, begun);
      all.push(begun);
    }
  }
  const ids = new Map(); // One push can start two stretches, when a run its pass hadn't seen fails after.
  return all.map(({ at, pushes, passed }) => {
    const [first] = pushes,
      own = pushOf(first),
      nth = (ids.get(own) ?? 0) + 1,
      names = [...new Set(pushes.map((push) => push.title).filter(Boolean))],
      count = new Set(pushes.map((push) => push.id)).size,
      // The one made last, whichever run ended last.
      newest = pushes.reduce((last, push) => (began.get(pushOf(push)) >= began.get(pushOf(last)) ? push : last));
    ids.set(own, nth);
    return {
      id: `failed-${[first.repo, first.branch, first.id, nth > 1 && nth].filter(Boolean).join("-")}`,
      at,
      kind: "wrong",
      repo: first.repo,
      branch: first.branch,
      by: newest.by,
      links: [...new Set(pushes.flatMap((push) => push.links ?? []))],
      newest: { title: newest.title, links: newest.links ?? [], ...(newest.session && { session: newest.session }) },
      title: `CI failed on ${count === 1 ? "a push" : `${count} pushes`} to ${first.branch || "main"}${first.repo ? ` in ${first.repo}` : ""}`,
      ...(passed && { fixed: passed }),
      more: [
        ...names,
        passed
          ? `Passed again ${daysAgo(at, passed) ? `on ${longDay(passed)} ` : ""}at ${clock(passed)}.`
          : "It hasn't passed since.",
      ].join("\n"),
    };
  });
}
