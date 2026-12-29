// The whole of a day, as facts: everything that went live, was built, decided, answered, reviewed, looked into or went wrong, under what it was
// about, the biggest first and each once. bin/today-front.mjs keeps it in the doc called Today and tc-docs/today-day.js draws it. It
// reads nothing and calls nothing of Herdr's, so a test, a command and any page can use it.
//
// A line's words come from the log in this order, and no model is asked:
//   - what came of the request, as whoever finished it said it
//   - the request itself, where that only says how it got there, like "Committed as 1a2b3c4 on main"
//   - what its session said last, where nobody had asked for it
//   - the commit's own words. Those lines are `rough`, and a session can say them better: `activity add shipped "<words>" --id <id> --at same`

import { capital } from "./decision.js";
import { isHow, isStatus, newsIn, sentences, shippedWords, subject } from "./gist.js";
import { plain } from "./markdown.js";
import { ASKED, ELSE, PLACES, pickedOf, resultOf, shipFor, shippedAs, under } from "./stories.js";
import { areaName } from "./shipped.js";
import { bare, changeIn } from "./titles.js";
import { sentencesIn } from "./today-front.js";

// Every kind a line can be, in the order the day counts them: what one and several are called in the day's count, and in a fold.
export const DAY_KINDS = [
  { id: "live", one: "change live", many: "changes live", folds: ["change", "changes"] },
  { id: "built", one: "waiting to merge", many: "waiting to merge" },
  { id: "wrong", one: "still wrong", many: "still wrong" },
  { id: "decided", one: "decision", many: "decisions" },
  { id: "reviewed", one: "review", many: "reviews" },
  { id: "answered", one: "answer", many: "answers" },
  { id: "read", one: "thing looked into", many: "things looked into" },
  { id: "fixed", one: "problem fixed", many: "problems fixed" },
];
export const REVIEWS = "Reviews",
  MAIN = 2, // From this score on a line is one of the day's own, and under it a small one.
  FULL = 30, // A day with more lines than this folds, which is about what a screen half as wide as a 4K one has.
  MANY = 7; // And then a group shows this many of its bigger ones.
const SAYS = 150, // As long as the line under a title gets.
  TITLE = 160,
  SEEN = 9, // What a picture counts for beside the 2 or 3 of a big line.
  FEW = 3; // Fewer small ones than this stay in sight, since a fold would take as much room.

const isName = (words) => /^\S+[./]\S/.test(words); // "tommychow.com" and "docs/plan.md" keep their first letter.
const clean = (words) => {
  const said = plain(words ?? "").trim();
  return isName(said) ? said : capital(said);
};
const cutTo = (words) => (words.length <= TITLE ? words : `${words.slice(0, TITLE).replace(/\s+\S*$/, "")}…`);
const line = (title, rest = "") => ({
  title: cutTo(clean(title).replace(/\.$/, "")),
  says: rest ? sentencesIn(clean(rest), SAYS) : "",
});
// "The coupon test is fixed on main" is news without where it went.
const WENT_WHERE = /(?:,? and)?(?: (?:is|are) (?:now )?live)?,? (?:on|to|in) `?(?:main|master)`?(?: (?:as|at) .*)?$/i,
  BATCH =
    /^(?:all|both|two|three|four|five|six|seven|the|\d+)(?: \w+){0,2} (?:is|are|were)\b|^(?:watch|see|look|open|read|ready|hold)\b/i;
const isPlain = (words) => words.split(" ").length > 3 && !isHow(words) && !BATCH.test(words);
const tellsNews = (words) => Boolean(words) && !isHow(words) && !isStatus(words) && newsIn(words) === 2;

// What's different now that a request is finished, as { title, says }.
export function askSays({ title, more = "" }) {
  const result = resultOf(more);
  if (result && !isHow(result.title) && !isStatus(more))
    return line(result.title, isHow(result.rest) ? "" : result.rest);
  // One that starts with "All 27 animals" can't be a headline of its own in Activity, and reads well enough here.
  const whole = shippedWords(more);
  return whole && more.startsWith(whole.slice(0, 40)) ? line(whole) : line(title);
}
// What an answer said, with the question over it, as a decision has its own.
const answerSays = ({ title, more = "" }) => {
  const [first = "", ...rest] = sentences(more);
  return first ? { ...line(first, rest.join(" ")), asked: clean(title) } : line(title);
};
// The same of work nobody had asked for by itself. `report` is the whole of what its session said, or "".
export function entrySays(entry, report = "") {
  const { last = "", more = "" } = entry,
    title = shippedAs(entry).replace(WENT_WHERE, ""),
    change = entry.change || (changeIn(entry.title) ? entry.title : ""), // A title can be the commit's own.
    [first = "", next = ""] = sentences(last);
  if (tellsNews(first)) return line(first, tellsNews(next) ? next : "");
  if (!change && tellsNews(title)) return line(title, tellsNews(more) ? more : "");
  if (!change) {
    const // What stands further down in a report is as often about its checks as about the work.
      found = shippedWords(
        sentences(`${more} ${report.split(/\n\s*\n/)[0]}`)
          .slice(0, 3)
          .join(" "),
      );
    if (isPlain(title)) return line(title);
    if (isPlain(found)) return line(found);
  }
  return { ...line(change ? subject(change) : title), rough: true };
}

// ---- what a line is

// The part of the project most of some commits named themselves, or "".
const mostOf = (names) => {
  const many = Map.groupBy(names, (name) => name);
  return [...many].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? "";
};
const areaOf = (entries) => mostOf(entries.flatMap(({ areas = [] }) => areas));

const isFix = (change = "") => /^(?:fix|chore|test|docs|ci|style|refactor)\b/.test(change);
const pushesIn = (title) => Number(/\b(\d+) pushes\b/.exec(title)?.[1] ?? 1),
  isCi = ({ title }) => /^CI failed on\b/.test(title);
// What the docs backup says names the files that stay on this computer, and it sends the day itself.
export const staysHere = ({ by, kind, report }) => by === "docs-backup" && kind === "wrong" && !report;

// A usage limit is over once something went live after it.
const isLimit = ({ id }) => id.startsWith("limit-");
function linesOf(story, { began, reportOf, lastLive }) {
  const { entries, asks, decisions } = story,
    base = { of: [story.id], place: story.place, by: story.by, repo: story.repo, area: areaOf(entries) },
    lines = [];
  const finished = asks.filter(({ went, stands }) => went >= began && ["live", "done", "answered"].includes(stands));
  for (const ask of finished)
    lines.push({
      ...base,
      ...(ask.stands === "answered" ? answerSays(ask) : askSays(ask)),
      id: ask.id,
      at: ask.went,
      kind: ask.stands === "answered" ? "answered" : ask.stands === "done" && !entries.length ? "read" : "live",
      score: ask.stands === "answered" ? 1 : 3,
      from: { entries: [], asks: [ask], by: ask.by },
      ...(finished.length === 1 && { whole: story }),
    });
  // What a request came out as is told by the request, and the rest of what its session shipped by itself.
  const ships = entries.filter(({ kind }) => kind === "shipped"),
    asked = new Set(finished.filter(({ stands }) => stands !== "answered").map((ask) => shipFor(ask, ships)));
  for (const entry of entries.filter(({ at }) => at >= began)) {
    if (entry.kind === "wrong") {
      if (!isCi(entry) && !staysHere(entry))
        lines.push({
          ...base,
          ...line(entry.title, entry.more),
          id: entry.id,
          at: entry.at,
          ...(entry.fixed || (isLimit(entry) && entry.at < lastLive)
            ? { kind: "fixed", score: 0 }
            : { kind: "wrong", score: 3 }),
        });
    } else if (!asked.has(entry))
      lines.push({
        ...base,
        ...entrySays(entry, reportOf(entry)),
        id: entry.id,
        at: entry.at,
        kind: entry.kind === "read" ? "read" : "live",
        score: entry.kind === "read" ? 1 : isFix(entry.change) ? 1 : 2,
        from: { entries: [entry], asks: [], by: entry.by },
        whole: { entries: [entry] },
      });
  }
  for (const one of decisions.filter(({ at }) => at >= began)) {
    const { won } = pickedOf(one);
    lines.push({
      ...base,
      ...line(won || one.title),
      id: one.entries[0]?.id ?? `${story.id}-${one.id}`,
      at: one.at,
      kind: "decided",
      score: 1,
      ...(won && { asked: clean(under(story.place, one.title)) }),
    });
  }
  return lines;
}
// The day's failed checks as one line for each repo, since each by itself says only that a push failed.
function failedIn(stories, began) {
  const all = Map.groupBy(
    stories.flatMap((story) => story.entries.filter((one) => one.kind === "wrong" && isCi(one) && one.at >= began)),
    ({ repo }) => repo,
  );
  return [...all].map(([repo, some]) => {
    const many = some.reduce((sum, { title }) => sum + pushesIn(title), 0),
      open = some.filter(({ fixed }) => !fixed),
      pushes = many === 1 ? "one push" : `${many} pushes`;
    return {
      id: some[0].id,
      at: Math.max(...some.map(({ at }) => at)),
      repo,
      place: "",
      kind: open.length ? "wrong" : "fixed",
      score: open.length ? 3 : 0,
      title: `Checks failed on ${pushes}${repo ? ` in ${repo}` : ""}`,
      says: open.length ? (open.length === some.length ? "" : "Some have passed since.") : "All have passed since.",
    };
  });
}

// Finished work that waits on a branch, from the closing messages of the day that came to no entry: one for each session and branch, in
// the words of the last that says what changed. Where work goes through pull requests, that's most of a day.
export function builtIn(closes, entries, began) {
  const known = new Set(entries.map(({ id }) => id)),
    works = Map.groupBy(
      closes.filter((one) => one.at >= began && one.title && !known.has(one.id)),
      ({ session, by, branch }) => `${session || by} ${branch ?? ""}`,
    );
  return [...works.values()].map((some) => {
    const all = some.toSorted((a, b) => b.at - a.at),
      told = all.find(({ title }) => tellsNews(title)) ?? all[0];
    return { ...told, at: all[0].at, ahead: all[0].ahead ?? 0 };
  });
}

// ---- pull requests

const DID = {
    APPROVED: "Approved",
    CHANGES_REQUESTED: "Asked for changes",
    COMMENTED: "Commented",
    DISMISSED: "Reviewed",
  },
  STANDS = { approved: "Approved", changes: "Changes requested", draft: "Draft", open: "In review" };
// "feat(cart): ..." is about the cart.
const partIn = (title) => changeIn(title)?.part.split(",")[0].toLowerCase() ?? "";
const titled = (title) => line(capital(bare(title) || title));
const TICKET = /\b[A-Z][A-Z\d]{1,9}-\d+\b/;
const ticketOf = ({ title, branch = "" }) =>
  (TICKET.exec(title) ?? TICKET.exec(branch.toUpperCase().replace(/^.*\//, "")))?.[0];
const noted = (one, ...parts) => [...parts, ticketOf(one)].filter(Boolean).join(" · ");
function pullLines(pulls, built, linked, began) {
  const lines = [],
    taken = new Set();
  for (const one of pulls) {
    const base = { id: one.url, web: one.url, repo: one.repo, number: one.number, area: partIn(one.title) };
    if (one.reviewed?.at >= began)
      lines.push({
        ...base,
        ...titled(one.title),
        at: one.reviewed.at,
        place: REVIEWS,
        kind: "reviewed",
        score: 1,
        note: noted(one, [DID[one.reviewed.state] ?? "Reviewed", one.by && `for ${one.by}`].filter(Boolean).join(" ")),
      });
    if (!one.mine || linked.has(one.url)) continue;
    const works = built
        .filter(({ branch, repo }) => branch && branch === one.branch && (!repo || repo === one.repo))
        .toSorted((a, b) => b.at - a.at),
      work = works.find(({ title }) => tellsNews(title)) ?? works[0],
      words =
        work && tellsNews(work.title)
          ? line(work.title, tellsNews(work.more ?? "") ? work.more : "")
          : titled(one.title);
    for (const its of works) taken.add(its);
    if (one.merged >= began)
      lines.push({
        ...base,
        ...words,
        at: one.merged,
        kind: "live",
        score: 3,
        note: noted(one, "Merged"),
        by: work?.by,
      });
    else if (one.state === "open" && (one.opened >= began || one.at >= began || work))
      lines.push({
        ...base,
        ...words,
        at: Math.max(one.at, work?.at ?? 0),
        kind: "built",
        score: 2,
        note: noted(one, STANDS[one.stands] ?? STANDS.open),
        by: work?.by,
      });
  }
  return { lines, taken };
}

// ---- under what

// Whether the repo most of the work was in is the one Activity's places are named after. Anywhere else a coupon's "rules" aren't HQ's, so
// its lines go by the scopes of its commits, or by the repo.
const OWN = new Set(["hq", "inbox", "sidebar", "herdr", "home", "retro"]),
  OWN_LEAST = 2;
const hasPlaces = (stories) =>
  new Set(stories.flatMap(({ entries }) => entries.flatMap(({ areas = [] }) => areas)).filter((area) => OWN.has(area)))
    .size >= OWN_LEAST;
const placeNames = new Set(PLACES.map(({ name }) => name));

// ---- the day

// Two that say the same are one: three requests can have come out as one thing.
function once(lines) {
  const kept = new Map();
  for (const one of lines.toSorted((a, b) => b.score - a.score || b.at - a.at)) {
    // The same bump in three repos is three pull requests.
    const key = `${one.kind === "decided" ? one.asked : (one.web ?? "")}|${one.title.toLowerCase()}`,
      was = kept.get(key);
    if (!was) {
      kept.set(key, { ...one });
      continue;
    }
    if (one.of) was.of = [...(was.of ?? []), ...one.of];
    if (one.from && was.from) was.from = { ...was.from, asks: [...was.from.asks, ...one.from.asks] };
  }
  return [...kept.values()];
}
const waits = ({ kind }) => Number(kind === "built");
const inOrder = (a, b) =>
  b.score - a.score || waits(a) - waits(b) || Number(Boolean(b.picture)) - Number(Boolean(a.picture)) || b.at - a.at;

// `stories` are the log's (stories.js) and `main` the repo most were in, `built` what `builtIn` found, `pulls` the day's pull requests
// (bin/pulls-today.mjs), and `working` who has a request that's still open. `pictureOf` and `proofOf` look for what a line can show and are asked only for
// the bigger ones. Each group is { name, lines }, and a line { id, at, kind, title, says, note, asked, main, rough, picture, proof, link, web }.
export function dayTold({
  stories,
  main = null,
  built = [],
  pulls = [],
  working = [],
  began,
  reportOf = (_one) => "",
  pictureOf = (_story) => null,
  proofOf = (_story) => null,
  linkOf = (_story) => null,
}) {
  // A story is as old as what it shipped, and a request of it can have been finished since.
  const isToday = ({ at, entries, asks, decisions }) =>
    at >= began || [...entries, ...decisions].some((one) => one.at >= began) || asks.some(({ went }) => went >= began);
  const its = stories.filter(isToday),
    isOurs = hasPlaces(stories),
    linked = new Set(its.flatMap(({ entries, asks }) => [...entries, ...asks].flatMap(({ links }) => links ?? []))),
    open = new Set(working.filter(Boolean)),
    { lines: fromPulls, taken } = pullLines(pulls, built, linked, began);
  const lastLive = Math.max(
      0,
      ...its.flatMap(({ entries }) => entries.filter(({ kind }) => kind === "shipped").map(({ at }) => at)),
    ),
    logged = its.flatMap((story) => linesOf(story, { began, reportOf, lastLive })),
    // When each session last had something to show, which what it said before then led to.
    told = new Map();
  for (const { kind, by, at } of logged)
    if (by && (kind === "live" || kind === "read")) told.set(by, Math.max(told.get(by) ?? 0, at));
  const waiting = built
    .filter(
      (one) =>
        !taken.has(one) &&
        !(one.by && (open.has(one.by) || (told.has(one.by) && (!one.ahead || told.get(one.by) >= one.at)))),
    )
    .filter((one) => one.ahead || tellsNews(one.title))
    .map((one) => ({
      id: one.id,
      at: one.at,
      by: one.by,
      repo: one.repo,
      kind: one.ahead ? "built" : "read",
      score: one.ahead ? 2 : 1,
      ...entrySays({ ...one, change: "" }, reportOf(one)),
      ...(one.ahead && { note: "On its branch" }),
      whole: { entries: [one] },
      from: { entries: [one], asks: [], by: one.by },
    }));
  // What a session decided is about what it worked on.
  const areaBy = new Map(logged.filter(({ by, area }) => by && area).map(({ by, area }) => [by, area]));
  const seen = new Set(),
    unseen = (its) => its && !seen.has(its.src) && seen.add(its.src) && its; // A session's picture is of its biggest line, not of all it did.
  const lines = once([...logged, ...failedIn(its, began), ...waiting, ...fromPulls]).map((one) => {
    const { from, whole, score, place, by, area = areaBy.get(by), ...rest } = one,
      isMain = score >= MAIN,
      picture = isMain && from ? unseen(pictureOf(from)) : null,
      proof = isMain && !picture && whole ? proofOf(whole) : null,
      link = from ? linkOf(from) : null;
    return {
      ...rest,
      score,
      place: placeFor({ ...one, area: area || areaBy.get(by) }, { isOurs, main }),
      ...(isMain && { main: true }),
      ...(picture && { picture }),
      ...(proof && { proof }),
      ...(link && { link }),
    };
  });
  return { groups: groupsOf(lines, isOurs ? main : null), counts: countsOf(lines) };
}
function placeFor({ place, repo, area }, { isOurs, main }) {
  if (place === REVIEWS) return place;
  const its = repo ? repo[0].toUpperCase() + repo.slice(1) : ELSE;
  if (repo && repo !== main) return its;
  if (isOurs) return place || "Tools and tests";
  return area ? areaName(area) : place === ASKED ? place : its;
}
// The groups with the biggest first, and what fits none at the end. A lone small line goes there too, and says where it was.
// `main` is the repo whose places have names, if any.
function groupsOf(lines, main) {
  const groups = Map.groupBy(lines, ({ place }) => place),
    rest = groups.get(ELSE) ?? [];
  groups.delete(ELSE);
  for (const [name, some] of [...groups]) {
    // A part of the main repo that nobody named is only a commit's word for it, so it takes a few to be a heading.
    const isLoose =
      main && !placeNames.has(name) && name !== REVIEWS && some.every(({ repo }) => !repo || repo === main);
    if (
      groups.size > 1 &&
      (isLoose ? some.length < FEW : some.length === 1 && !(main ? some[0].main : some[0].picture || some[0].proof))
    ) {
      groups.delete(name);
      rest.push(
        ...some.map((one) => (name === ASKED || isLoose || !placeNames.has(name) ? one : { ...one, where: name })),
      );
    }
  }
  const tidy = ({ score: _score, place: _place, repo: _repo, ...one }) =>
    Object.fromEntries(
      Object.entries(one).filter(([, value]) => value !== "" && value !== undefined && value !== null),
    );
  // What's still wrong comes first, and what can be seen before a long list of what can't.
  const weigh = ({ lines: some }) =>
    some.reduce(
      (sum, { score }) => sum + (score >= MAIN ? score : 0.1),
      (some.some(({ picture }) => picture) ? SEEN : 0) + (some.some(({ kind }) => kind === "wrong") ? 2 * SEEN : 0),
    );
  return [
    ...[...groups].map(([name, some]) => ({ name, lines: some })).sort((a, b) => weigh(b) - weigh(a)),
    ...(rest.length ? [{ name: groups.size ? ELSE : "", lines: rest }] : []),
  ].map(({ name, lines: some }) => ({ name, lines: some.toSorted(inOrder).map(tidy) }));
}
const countsOf = (lines) => {
  const counts = {};
  for (const { kind } of lines) counts[kind] = (counts[kind] ?? 0) + 1;
  return counts;
};

// ---- how it's said

const saysOf = ({ id, one, many }, n) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
// The day in numbers, each { id, says }, only those there are.
export const countsSay = (counts) =>
  DAY_KINDS.filter(({ id }) => counts[id]).map((kind) => ({ id: kind.id, says: saysOf(kind, counts[kind.id]) }));
export const linesIn = (day) => day.groups.reduce((sum, { lines }) => sum + lines.length, 0);

// What a group shows and what it folds, as { shown, folded, says }: nothing on a day that fits. On a full one its small lines go, and the
// bigger ones after the first few, and `says` how many and of what kinds.
export function foldOf({ lines }, isFull) {
  if (!isFull) return { shown: lines, folded: [], says: "" };
  const mains = lines.filter(({ main }) => main),
    small = lines.filter(({ main }) => !main),
    most = mains.length > MANY + 1 ? MANY : mains.length,
    folded = [...mains.slice(most), ...(small.length >= FEW || most < mains.length ? small : [])],
    shown = lines.filter((one) => !folded.includes(one));
  // A heading never stands over nothing, and a fold never hides a lone line, which would take the room its button does.
  if (!shown.length) {
    const most = lines.length > FEW + 1 ? FEW : lines.length;
    return { shown: lines.slice(0, most), folded: lines.slice(most), says: foldSays(lines.slice(most)) };
  }
  return { shown, folded, says: foldSays(folded) };
}
function foldSays(folded) {
  if (!folded.length) return "";
  const parts = DAY_KINDS.flatMap(({ id, one, many, folds = [one, many] }) => {
    const n = folded.filter(({ kind }) => kind === id).length;
    return n ? [`${n} ${folds[n === 1 ? 0 : 1]}`] : [];
  });
  return `${folded.length} more: ${parts.join(", ")}`;
}

// The same in Markdown, for a phone, a session and whoever reads the doc as text. `address` makes a link of a path.
const PICTURED = 3; // Of one group's, in a row under its list.
const imageOf = ({ title, picture: { src, was } }) =>
  was ? `![Before](${was}) ![After](${src})` : `![${title.replace(/[[\]\\]/g, "")}](${src})`; // It's drawn as it stands, so nothing in it is marked as meant.
export function dayText({ groups }, { literal, address }) {
  return groups
    .map(({ name, lines }) =>
      [
        name && `### ${literal(name)}`,
        lines
          .map(({ title, says, note, asked, link, web }) => {
            const to = web ?? link,
              words = literal(title),
              shown = to ? `[${words}](${web ? address(web) : link})` : words,
              rest = [says && literal(says), note && `${literal(note)}.`].filter(Boolean).join(" ");
            return `- ${asked ? `${literal(asked)} ` : ""}${shown}${rest ? `${/[.!?]$/.test(title) ? "" : "."} ${rest}` : ""}`;
          })
          .join("\n"),
        lines
          .filter(({ picture }) => picture)
          .slice(0, PICTURED)
          .map(imageOf)
          .join("\n\n"),
      ]
        .filter(Boolean)
        .join("\n\n"),
    )
    .join("\n\n");
}

// ---- what can stand for a picture

const ROWS = 7,
  COLUMNS = 4,
  CELL = 48;
const cells = (row) =>
  row
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => plain(cell.replaceAll("\\|", "|")).trim());
// The first small table of numbers in a report, as { rows } with its headings first, or null. One of commits, branches or checks says how the work went and not
// what it came to.
export function tableIn(markdown) {
  const lines = markdown.split(/\r?\n/);
  for (let i = 0; i + 2 < lines.length; i++) {
    if (!/^\s*\|/.test(lines[i]) || !/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-*:?\s*$/.test(lines[i + 1])) continue;
    const from = i;
    while (/^\s*\|/.test(lines[i] ?? "")) i++;
    const rows = [lines[from], ...lines.slice(from + 2, i)].map(cells),
      [head, ...body] = rows,
      fits =
        body.length > 0 &&
        rows.length <= ROWS &&
        head.length > 1 &&
        head.length <= COLUMNS &&
        rows.every((row) => row.length === head.length && row.every((cell) => cell.length <= CELL)),
      isNumbers = body.filter((row) => row.slice(1).some((cell) => /\d/.test(cell))).length * 2 > body.length;
    if (
      fits &&
      isNumbers &&
      !rows.flat().some((cell) => /\b(?=[a-f]*\d)[0-9a-f]{7,40}\b/.test(cell)) &&
      !head.some((cell) => isHow(cell))
    )
      return { rows };
  }
  return null;
}

// ---- when its words are behind

const NEW_MAIN = 5, // As many big things as this since HQ last wrote the day's own words, or as many of any size,
  NEW_ALL = 8; // and they no longer sum it up. By what happened, so a quiet afternoon asks for nothing.
// What HQ is told once its words are behind the day, as lines, or none while they still hold. `told` is what was there as it wrote them,
// { at, known: [id] }, or null for a day with none yet.
export function behindSays(day, told, clock) {
  const known = new Set(told?.known ?? []),
    lines = day.groups.flatMap(({ lines }) => lines),
    fresh = lines.filter(({ id }) => !known.has(id)),
    big = fresh.filter(({ main }) => main),
    rough = lines.filter(({ rough, kind }) => rough && kind === "live"); // The rest have no entry of their own to reword.
  if (big.length < NEW_MAIN && fresh.length < NEW_ALL) return [];
  return [
    told
      ? `${fresh.length} new on Today since your words of ${clock(told.at)}`
      : `Today has ${lines.length} things and no words of yours yet`,
    ...big.slice(0, NEW_MAIN).map(({ title }) => `- ${title}`),
    ...(rough.length ? [`Say these as the change someone would notice, each with the command after it:`] : []),
    ...rough
      .slice(0, NEW_MAIN)
      .map(({ id, title }) => `- ${title}: activity add shipped "<words>" --id ${id} --at same`),
  ];
}

// ---- how it's laid out

// Which column each of some blocks goes in, the first in the first and each other where there's the most room left, so a page reads from its top left and its
// columns end at about one height. `tallOf` says how tall one is in a column. A fold that's opened later moves none to another column, since that's not in it.
export function inColumns(blocks, many, tallOf) {
  const columns = Array.from({ length: Math.min(many, blocks.length) }, () => ({ tall: 0, blocks: [] }));
  for (const block of blocks) {
    const i = columns.reduce((least, one, at) => (one.tall < columns[least].tall ? at : least), 0);
    columns[i].blocks.push(block);
    columns[i].tall += tallOf(block, i);
  }
  return columns.map(({ blocks }) => blocks);
}
// The lines of a day that aren't in another telling of it.
export function newIn(day, was) {
  const known = new Set((was?.groups ?? []).flatMap(({ lines }) => lines.map(({ id, title }) => `${id}|${title}`)));
  return (day?.groups ?? []).flatMap(({ lines }) => lines.filter(({ id, title }) => !known.has(`${id}|${title}`)))
    .length;
}
