// The whole of a day, as facts: everything that went live, was built, decided, answered, reviewed, looked into or went wrong, under what it was
// about, the biggest first and each once. bin/today-front.mjs keeps it in the doc called Today and tc-docs/today-front.js draws it. It
// reads nothing and calls nothing of Herdr's, so a test, a command and any page can use it.
//
// Only words somebody wrote for the reader are told, and only those that make sense by themselves (stands-alone.js):
//   - what came of a request, as whoever finished it said it (`activity ask <number> live "<words>"`)
//   - what was added to the log on purpose (`activity add shipped "<words>" --id <id> --at same`)
//   - a pull request by its own title, which is what it's called
//   - a question with its answer, and what's still wrong
// The first line of a closing message and a commit's words are never a line, since both are cut loose from what they were about. What has no
// words of its own is `unsaid`: Activity has it, and HQ is asked for them (`behindSays`).

import { askNumber } from "./activity.js";
import { capital } from "./decision.js";
import { isHow, isStatus, newsIn, sentences, shippedWords, subject } from "./gist.js";
import { isByNumber, standsAlone } from "./stands-alone.js";
import { plain } from "./markdown.js";
import { ASKED, ELSE, PLACES, pickedOf, resultOf, shipFor, shippedAs, under } from "./stories.js";
import { areaName } from "./shipped.js";
import { bare, changeIn } from "./titles.js";
import { sentencesIn } from "./today-front.js";
import { spaced } from "./spaced.js";
import { wordsOf } from "./recap.js";

// Every kind a line can be, in the order the day counts them: what several of the day's are called.
export const DAY_KINDS = [
  { id: "live", many: "live" },
  { id: "built", many: "waiting to merge" },
  { id: "wrong", many: "still wrong" },
  { id: "decided", many: "decisions" },
  { id: "reviewed", many: "reviews" },
  { id: "answered", many: "answers" },
  { id: "read", many: "looked into" },
  { id: "fixed", many: "problems fixed" },
];
export const REVIEWS = "Reviews",
  MAIN = 2; // From this score on a line is one of the day's own, and under it a small one.
const SAYS = 150, // As long as the line under a title gets.
  TITLE = 160,
  SEEN = 9, // What a picture counts for beside the 2 or 3 of a big line.
  FEW = 3; // As many as this make a part of the project nobody named one of its own.

const isName = (words) => /^\S+[./]\S/.test(words); // "tommychow.com" and "docs/plan.md" keep their first letter.
const clean = (words) => {
  const said = plain(words ?? "").trim();
  return isName(said) ? said : capital(said);
};
const cutTo = (words) => (words.length <= TITLE ? words : `${words.slice(0, TITLE).replace(/\s+\S*$/, "")}…`);
// A list written on one line is told by its first.
const line = (title, rest = "") => ({
  title: cutTo(
    clean(title)
      .replace(/[.:;]? - (?=[A-Z]).*$/, "")
      .replace(/\.$/, ""),
  ),
  says: rest ? sentencesIn(clean(rest), SAYS) : "",
});
// "The coupon test is fixed on main" is news without where it went.
const WENT_WHERE = /(?:,? and)?(?: (?:is|are) (?:now )?live)?,? (?:on|to|in) `?(?:main|master)`?(?: (?:as|at) .*)?$/i,
  BATCH =
    /^(?:all|both|two|three|four|five|six|seven|the|\d+)(?: \w+){0,2} (?:is|are|were)\b|^(?:watch|see|look|open|read|ready|hold)\b/i;
const isPlain = (words) => words.split(" ").length > 3 && !isHow(words) && !BATCH.test(words);
const tellsNews = (words) => Boolean(words) && !isHow(words) && !isStatus(words) && newsIn(words) === 2;

// Words for the page as a line, `isSaid` where they make sense by themselves.
const asSaid = (its) => ({
  ...its,
  says: isByNumber(its.says) ? "" : its.says,
  isSaid: standsAlone(its.title),
});
// What's different now that a request is finished, as { title, says, isSaid }. The request itself says only what was wanted, so it's never news.
export function askSays({ title, more = "" }) {
  const result = resultOf(more);
  if (result && !isHow(result.title) && !isStatus(more))
    return asSaid(line(result.title, isHow(result.rest) ? "" : result.rest));
  // One that starts with "All 27 animals" can't be a headline of its own in Activity, and reads well enough here.
  const whole = shippedWords(more);
  return whole && more.startsWith(whole.slice(0, 40)) ? asSaid(line(whole)) : line(title);
}
// What an answer said, with the question over it, as a decision has its own.
const answerSays = ({ title, more = "" }) => {
  const [first = "", ...rest] = sentences(more);
  return first ? { ...line(first, rest.join(" ")), asked: clean(title) } : line(title);
};
// The same of work nobody had asked for by itself. Without words `written` for it, it's what HQ is shown to write some from: `report` is the
// whole of what its session said, or "".
export function entrySays(entry, report = "") {
  const { written } = entry;
  if (written?.isPull) return { ...titled(written.title), isSaid: true };
  const isCommit =
    written && (changeIn(written.title) || (entry.change && subject(entry.change) === capital(written.title)));
  if (written && !isCommit) return asSaid(line(written.title, sentences(written.more)[0]));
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
  return line(change ? subject(change) : title);
}
// A choice as it's read beside its question: without the reasons a doc gives for it, and of what you typed only the choice itself.
const chosen = (won) =>
  won
    .replace(/\s*\((?:recommended\b.*|\d*[a-h])$/is, "")
    .replace(/\s*\((?:recommended\b[^)]*|\d*[a-h])\)/gi, "")
    .replace(/^“([^:.,;”]{1,30})[:.,;] .*$/su, "“$1”");

// What a whole story says in words that make sense alone, as { title, says }, or null: what came of the newest request it finished, or what was
// written of its work. For the front page's stories, which can be from before the day began.
export function storySays({ asks, entries }) {
  const said = [
    ...asks.filter(({ stands }) => stands === "live").map((ask) => ({ at: ask.went, ...askSays(ask) })),
    ...entries
      .filter(({ kind, written }) => kind === "shipped" && written)
      .map((entry) => ({ at: entry.at, ...entrySays(entry) })),
  ].filter(({ isSaid }) => isSaid);
  const [best] = said.toSorted((a, b) => b.at - a.at);
  return best ? { title: best.title, says: best.says } : null;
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
    });
  // What a request came out as is told by the request, and the rest of what its session shipped by itself.
  const ships = entries.filter(({ kind }) => kind === "shipped"),
    asked = new Set(finished.filter(({ stands }) => stands !== "answered").map((ask) => shipFor(ask, ships)));
  for (const entry of entries.filter(({ at }) => at >= began)) {
    if (entry.kind === "wrong") {
      if (!isCi(entry) && !staysHere(entry))
        lines.push({
          ...base,
          ...asSaid(line(entry.title, isLimit(entry) ? "" : entry.more)), // Claude's own words on it are a code and a time zone.
          id: entry.id,
          at: entry.at,
          ...(entry.fixed || (isLimit(entry) && entry.at < lastLive)
            ? { kind: "fixed", score: 0 }
            : { kind: "wrong", score: 3, isSaid: true }),
        });
    } else if (!asked.has(entry))
      lines.push({
        ...base,
        ...entrySays(entry, reportOf(entry)),
        id: entry.id,
        at: entry.at,
        kind: entry.kind === "read" ? "read" : "live",
        score: entry.kind === "read" || (isFix(entry.change) && !entry.written) ? 1 : 2,
        from: { entries: [entry], asks: [], by: entry.by },
      });
  }
  for (const one of decisions.filter(({ at }) => at >= began)) {
    const won = chosen(pickedOf(one).won),
      its = asSaid(line(won || chosen(one.title)));
    lines.push({
      ...base,
      ...its,
      // One sent back isn't decided, and the choice alone says nothing where the log never got the question.
      isSaid: !one.back && !isByNumber(one.title) && (won ? /\?$/.test(one.title.trim()) : its.isSaid),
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
      isSaid: open.length > 0, // One that passed since is no news.
      title: `Checks failed on ${pushes}${repo ? ` in ${repo}` : ""}`,
      says: open.length ? (open.length === some.length ? "" : "Some have passed since.") : "All have passed since.",
    };
  });
}

// ---- for the chart of its hours (day-hours.js)

// What broke, and not a push that failed its checks, a limit that ran out or the backup's own note.
export const isBroken = (entry) =>
  entry.kind === "wrong" && !isCi(entry) && !isLimit(entry) && !staysHere(entry) && standsAlone(entry.title);
// The part of your work each entry was in, by its id, under the same names the day's lines stand under.
export function placesOf(stories, main) {
  const isOurs = hasPlaces(stories);
  return new Map(
    stories.flatMap(({ entries, place, repo }) =>
      entries.map((entry) => [
        entry.id,
        placeFor({ place, repo: entry.repo ?? repo, area: areaOf([entry]) || areaOf(entries) }, { isOurs, main }),
      ]),
    ),
  );
}
// What each entry that shipped came to, by its id, as { title, id }: the words of the request it was for, whose line it is then, or its own. One with
// no words that make sense alone isn't there.
export function shipSays(stories) {
  const says = new Map();
  for (const { entries, asks } of stories) {
    const ships = entries.filter(({ kind }) => kind === "shipped");
    for (const entry of ships) {
      const own = entrySays(entry);
      if (own.isSaid) says.set(entry.id, { title: own.title, id: entry.id });
    }
    for (const ask of asks.filter(({ stands }) => stands === "live")) {
      const entry = shipFor(ask, ships),
        its = askSays(ask);
      if (entry && its.isSaid) says.set(entry.id, { title: its.title, id: ask.id });
    }
  }
  return says;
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
const noted = (one, ...parts) => spaced(...parts, ticketOf(one));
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
        isSaid: true,
        note: noted(one, [DID[one.reviewed.state] ?? "Reviewed", one.by && `for ${one.by}`].filter(Boolean).join(" ")),
      });
    if (!one.mine || linked.has(one.url)) continue;
    const works = built
        .filter(({ branch, repo }) => branch && branch === one.branch && (!repo || repo === one.repo))
        .toSorted((a, b) => b.at - a.at),
      [work] = works,
      words = { ...titled(one.title), isSaid: true }; // What it's called on GitHub, also where its session said more of it.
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

// What two lines on one thing share, though each says it its own way: "Emil's skills are on version 2.0, in Claude" and "Emil's skills are on version
// 2.0, and our rules name them right".
const SHARED = 4,
  MOST_OF = 0.6; // Of the shorter one.
const isSame = (a, b) => {
  const [its, others] = [wordsOf(a.title), wordsOf(b.title)],
    many = [...its].filter((word) => others.has(word)).length;
  return many >= SHARED && many >= MOST_OF * Math.min(its.size, others.size);
};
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
// (bin/pulls-today.mjs), and `working` who has a request that's still open. `pictureOf` looks for what a line can show and is asked only for
// the bigger ones. It's { groups, counts, more, unsaid }: each group { name, lines }, a line { id, at, kind, title, says, note, asked, main, picture,
// link, web }, `counts` how many there are of each kind and `more` how many of those have no line here, since they're answers, things to read or
// have no words that make sense alone. `unsaid` are those of them that went live, as { id, title }, the biggest first.
export function dayTold({
  stories,
  main = null,
  built = [],
  pulls = [],
  working = [],
  began,
  reportOf = (_one) => "",
  pictureOf = (_story) => null,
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
      from: { entries: [one], asks: [], by: one.by },
    }));
  // What a session decided is about what it worked on.
  const areaBy = new Map(logged.filter(({ by, area }) => by && area).map(({ by, area }) => [by, area]));
  const seen = new Set(),
    unseen = (its) => its && !seen.has(its.src) && seen.add(its.src) && its; // A session's picture is of its biggest line, not of all it did.
  const found = once([...logged, ...failedIn(its, began), ...waiting, ...fromPulls]),
    isTold = ({ isSaid, kind }) => isSaid && !ELSEWHERE.has(kind);
  const whole = found.filter(isTold),
    isNews = ({ kind, web }) => kind === "live" && !web,
    first = whole.filter(
      (one, i) => !isNews(one) || !whole.slice(0, i).some((other) => isNews(other) && isSame(one, other)),
    );
  const lines = first.map((one) => {
    const { from, score, place, by, isSaid: _isSaid, area = areaBy.get(by), ...rest } = one,
      isMain = score >= MAIN,
      picture = isMain && from ? unseen(pictureOf(from)) : null,
      link = from ? linkOf(from) : null;
    return {
      ...rest,
      score,
      place: placeFor({ ...one, area: area || areaBy.get(by) }, { isOurs, main }),
      ...(isMain && { main: true }),
      ...(picture && { picture }),
      ...(link && { link }),
    };
  });
  return {
    groups: groupsOf(lines, isOurs ? main : null),
    counts: countsOf(found),
    more: found.length - whole.length,
    unsaid: found.filter((one) => one.kind === "live" && !one.isSaid).map(({ id, title }) => ({ id, title })),
  };
}
// What Activity tells and Today doesn't: neither changed anything.
const ELSEWHERE = new Set(["answered", "read"]);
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
      (isLoose ? some.length < FEW : some.length === 1 && !(main ? some[0].main : some[0].picture))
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

export const linesIn = (day) => day.groups.reduce((sum, { lines }) => sum + lines.length, 0);
// How many it doesn't tell, in words, or "" for none and for a page from before it left any out.
export const moreIn = ({ more = 0 }) =>
  more ? `${more.toLocaleString("en-US")} more ${more === 1 ? "is" : "are"} in Activity` : "";

// The same in Markdown, for a phone, a session and whoever reads the doc as text. `address` makes a link of a path.
const PICTURED = 3; // Of one group's, in a row under its list.
const imageOf = ({ title, picture: { src, was } }) =>
  was ? `![Before](${was}) ![After](${src})` : `![${title.replace(/[[\]\\]/g, "")}](${src})`; // It's drawn as it stands, so nothing in it is marked as meant.
export function dayText({ groups, more }, { literal, address }) {
  const rest = moreIn({ more });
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
    .concat(rest ? `${groups.length ? "### And the rest\n\n" : ""}${rest}.` : [])
    .join("\n\n");
}

// ---- when its words are behind

const NEW_MAIN = 5, // As many big things as this since HQ last wrote the day's own words, or as many of any size,
  NEW_ALL = 8; // and they no longer sum it up. By what happened, so a quiet afternoon asks for nothing.
// What HQ is told once its words are behind the day, or null while they still hold. `told` is what was there as it wrote them,
// { at, known: [id] }, or null for a day with none yet.
export function behindSays(day, told, clock) {
  const known = new Set(told?.known ?? []),
    isNew = ({ id }) => !known.has(id),
    lines = day.groups.flatMap(({ lines }) => lines),
    unsaid = day.unsaid.filter(isNew), // Shown to HQ once, since what it left alone the last time isn't worth a line.
    fresh = [...lines.filter(isNew), ...unsaid],
    big = fresh.filter(({ main }) => main);
  if (big.length < NEW_MAIN && fresh.length < NEW_ALL) return null;
  const says = [
    told
      ? `${fresh.length} new on Today since your words of ${clock(told.at)}`
      : `Today has ${lines.length + unsaid.length} things and no words of yours yet`,
    ...big.slice(0, NEW_MAIN).map(({ title }) => `- ${title}`),
    ...(unsaid.length
      ? [
          `Today leaves these out, with no words that make sense alone. Say the ones worth it in one whole sentence on what's different now, each with its command:`,
        ]
      : []),
    ...unsaid.map(({ id, title }) => `- ${title}: ${rewordWith(id)}`),
  ];
  return { says, offered: unsaid.map(({ id }) => id) };
}
export const rewordWith = (id) =>
  askNumber(id)
    ? `activity ask ${askNumber(id)} live "<words>"`
    : `activity add shipped "<words>" --id ${id} --at same`;
// Every id HQ was shown, for `known`.
export const knownIn = ({ groups, unsaid }, offered) =>
  [...groups.flatMap(({ lines }) => lines), ...unsaid.filter(({ id }) => offered.has(id))].map(({ id }) => id);

// The lines of a day that aren't in another telling of it.
export function newIn(day, was) {
  const known = new Set((was?.groups ?? []).flatMap(({ lines }) => lines.map(({ id, title }) => `${id}|${title}`)));
  return (day?.groups ?? []).flatMap(({ lines }) => lines.filter(({ id, title }) => !known.has(`${id}|${title}`)))
    .length;
}
