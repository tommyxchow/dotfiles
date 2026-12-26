// What a day in the activity log comes to: rows about the same work as one story, each story under the part of the app or the repo
// it's about, and the few words HQ wrote for the day. For Activity, and for anything else that says what happened while you were
// away. activity.js holds what the log says. Like it, this calls nothing of Herdr's.

import { dayOf } from "./activity.js";
import { same } from "./by-day.js";
import { sameQuestion } from "./answer-text.js";
import { askersOf, capital, flat, isHq, isShared, isTheirs, pickedByTitle, toldIn } from "./decision.js";
import { count } from "./format.js";
import { isStatus } from "./gist.js";
import { areaName } from "./shipped.js";
import { shippedAs } from "./short-title.js";

// Where a change belongs, in the order they show: by the scopes its commits have, "fix(inbox): ...", and for one with no commit by
// the words in what was asked. A scope that isn't here is a place of its own, so another repo's work sorts itself.
export const PLACES = [
  { name: "Home", scopes: ["home"], words: /\bhome\b|\byour requests\b/i },
  { name: "Inbox", scopes: ["inbox", "answers"], words: /\binbox\b|\banswers?\b|\bquestions?\b/i },
  { name: "Sidebar", scopes: ["sidebar", "side", "usage"], words: /\bsidebar\b|\busage\b/i },
  { name: "Agents", scopes: ["agents", "steps"], words: /\bagents?\b|\bsteps?\b/i },
  { name: "Docs", scopes: ["docs", "comments", "pictures", "reads"], words: /\bdocs?\b|\bdiagrams?\b/i },
  { name: "Files and Changes", scopes: ["changes", "files", "search"], words: /\b[Dd]iffs?\b|\bChanges\b|\bFiles\b/ },
  { name: "Activity", scopes: ["activity"], words: /\bactivity\b/i },
  {
    name: "Look and feel",
    scopes: ["ui", "look", "tips", "tabs", "motion", "menu", "menus", "panels", "app", "herdr", "notices", "cards"],
    words: /\btooltips?\b|\bbuttons?\b|\bicons?\b|\bfonts?\b|\btabs?\b|\bherdr\b/i,
  },
  {
    name: "HQ and rules",
    scopes: [
      "hq",
      "global",
      "rules",
      "retro",
      "claude",
      "decisions",
      "picks",
      "next",
      "phone",
      "uat",
      "skills",
      "learn",
    ],
    words: /\bhq\b|\brules?\b|\bretro\b|\binstructions?\b|\bglobal\b|\bdesign (?:docs|skills)\b/i,
  },
  {
    name: "Tools and tests",
    scopes: [
      "ci",
      "install",
      "test",
      "tests",
      "stress",
      "push-watch",
      "hooks",
      "vscode",
      "bun",
      "git",
      "mcp",
      "opencode",
    ],
    words: /\btests?\b|\bCI\b|\bVS Code\b|\bpackages?\b|\bchrome\b|\bPC\b/i,
  },
];
export const ELSE = "Everything else";
// What was only answered, after all that changed: a question about the Inbox changed nothing there.
export const ASKED = "You asked";
// Scopes that only say it's the app, so what was asked says more of where than one of these does.
const VAGUE = new Set(["herdr", "app", "panels", "ui"]);

const byScope = new Map(PLACES.flatMap(({ name, scopes }) => scopes.map((scope) => [scope, name])));
function placeByScopes(areas) {
  const votes = new Map();
  for (const area of areas) {
    const name = byScope.get(area) ?? areaName(area);
    votes.set(name, (votes.get(name) ?? 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
// The one named first in some words, since "Send in the Inbox feels instant" is about the Inbox whatever comes after.
const placeByWords = (words) =>
  PLACES.map(({ name, words: named }) => ({ name, at: words.search(named) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)[0]?.name ?? null;
const named = (areas) => areas.filter((area) => !VAGUE.has(area));

// ---- decisions

// An answer typed in chat can be logged as a note with the letter in it, "186a", "Picked a" or "179a, yeah, let's remove it".
function typedPick({ id, note }) {
  const [, number, letter, rest] = /^(?:picked\s+)?(\d*)\s*([a-h])(?![\p{L}'’])[\s,.:;!-]*(.*)$/isu.exec(note) ?? [];
  const isOne = letter && (number ? number === id : /^picked\s/i.test(note));
  return isOne ? { pick: letter.toLowerCase(), note: rest } : null;
}
// Whose question it was: the session it names, or the one its doc is kept for, where the log knows either.
function askedBy(one, by, names) {
  return askersOf(one).find((name) => name && names.has(name)) ?? by;
}
// HQ numbers its questions on from each other, and a doc counts its own from 1, so a number alone doesn't say it's the same
// question: a small one is only within one session, and any other has the same words too. HQ can write down another session's in its
// own words, within a few hours.
const RELAYED = 6 * 3_600_000,
  asksSame = (one, title, { by, at }) =>
    !one.asked ||
    !title ||
    sameQuestion(one.asked, title) ||
    (at - one.last < RELAYED && one.entries.some((entry) => isHq(entry.by) || isHq(by)));

// One known only by its entry's title, "186a: One ring", has no pick to show, and its letter only tells it from another answer.
const letterOf = ({ pick, letter }) => pick || letter;

// What was decided in some entries, given the newest first: each question once, however often its answer was written down, as
// { id, title, pick, says, over, why, note, at, by, entries }. One answered in your own words has no pick, and one sent back is
// `back` until it's answered. A question answered again is as it stands now, from when it came to.
export const decisionsOf = (entries, names) => done(decisionsBy(entries, names));
// The whole log's, a step at a time, with the names of its sessions.
export const decisionsIn = (entries, asks = []) => decisionsBy(entries, namesIn(entries, asks));
const namesIn = (entries, asks) => new Set([...entries, ...asks].map(({ by }) => by).filter((by) => !isHq(by)));
const answersIn = (entry) => toldIn(entry) ?? entry.answers ?? [];
// The same with what this gave last time: they're the same as long as what was decided is, and which of the names an answer has are sessions'.
export function* decisionsAgain(entries, asks, was = null) {
  const told = new Map();
  for (const entry of entries.filter(({ kind }) => kind === "decided")) {
    told.set(entry, was?.told.get(entry) ?? answersIn(entry));
    yield;
  }
  const decided = [...told.keys()],
    all = namesIn(entries, asks),
    names = [...told.values()].flatMap((answers) => answers.flatMap(askersOf)).filter((name) => all.has(name));
  if (was && same(decided, was.decided) && same(names, was.names)) return was;
  return {
    told,
    decided,
    names,
    decisions: yield* decisionsBy(decided, new Set(names), (entry) => told.get(entry)),
  };
}
function* decisionsBy(entries, names = new Set(), answersOf = answersIn) {
  const found = new Map(); // By its number, or its key where it has none: the questions that had it.
  const all = (id) => found.get(id) ?? found.set(id, []).get(id);
  for (const entry of entries.filter(({ kind }) => kind === "decided").toReversed()) {
    yield;
    const told = answersOf(entry);
    if (!told.length) {
      const why = flat(entry.more),
        titled = pickedByTitle(entry).map((one) => ({
          ...one,
          was: all(one.id).findLast(({ by, last, at }) => isTheirs(one.id, entry, [by], last ?? at)),
        }));
      // Several at once are only what they change, since what one of them says alone can't be told from the rest.
      if (!titled.length || titled.some(({ was }) => !was)) {
        const [{ id, pick, says }] = titled.length === 1 ? titled : [{ id: "", pick: "", says: entry.title }];
        all(id || entry.id).push({
          ...{ id, key: entry.id, title: says, letter: pick, pick: "", says: "", over: [], note: "", at: entry.at },
          ...{ by: entry.by, why, entries: [entry] },
        });
      } else
        for (const { was, pick, says } of titled) {
          // Another letter, or one for what you had sent back, is a new answer. One for what you said in your own words goes with those.
          const anew = was.back || (letterOf(was) && letterOf(was) !== pick);
          if (anew) Object.assign(was, { why, note: "", at: entry.at, back: false });
          // With the question known the words are the choice, and else they're all there is to call it by.
          if (anew || !letterOf(was))
            Object.assign(was, was.asked ? { pick, says, over: [] } : { title: says, letter: pick });
          Object.assign(was, { why: was.why || why, last: entry.at, entries: [...was.entries, entry] });
        }
      continue;
    }
    for (const one of told) {
      const by = askedBy(one, entry.by, names),
        typed = !one.pick && typedPick(one),
        known = all(one.id || one.key),
        may = known.filter((other) => (isShared(one.id) || other.by === by) && asksSame(other, one.title, entry)),
        was = may.findLast((other) => sameQuestion(other.asked, one.title)) ?? may.at(-1),
        now = { ...one, ...typed, back: one.back && !typed },
        words = flat(now.note);
      // Another pick or other words are a new answer. The same one written down again can leave out either.
      const anew =
          was &&
          (Boolean(was.back) !== Boolean(now.back) ||
            (now.pick ? letterOf(was) && letterOf(was) !== now.pick : words && words !== was.note)),
        // The one with the choice in words says more than its letter.
        best = was && !anew && (was.pick || !now.pick) && (was.says || !now.says) ? was : now,
        kept = anew ? null : was;
      const next = {
        id: one.id,
        key: one.key,
        asked: was?.asked || one.title,
        last: entry.at,
        title: best.title || was?.title || one.title,
        pick: best.pick || "",
        says: best.says || "",
        over: best.over ?? [],
        why: best.why || kept?.why || "",
        // What HQ adds as it writes a pick down never stands in for the words that came with it.
        note: (typed && isHq(entry.by) && kept?.note) || words || kept?.note || "",
        at: kept?.at ?? entry.at,
        by: isHq(was?.by) ? by : was.by,
        entries: [...(was?.entries ?? []), entry],
        ...(now.back && { back: true }),
      };
      if (was) known[known.indexOf(was)] = next;
      else known.push(next);
    }
  }
  return [...found.values()].flat().sort((a, b) => b.at - a.at);
}

// ---- stories

const DAY = 86_400_000;
const FINISHED = ["live", "done", "answered"];
export const liveAt = (entry) => entry.took?.live?.at ?? entry.at;
// Which of its session's `ships` a finished ask came out as, or null. It's marked live a while after its work was, now and then past midnight, so
// that's the one nearest to then.
export function shipFor(ask, ships) {
  if (isHq(ask.by)) return null;
  const [near] = ships
    .map((entry) => ({ entry, away: Math.abs(liveAt(entry) - ask.went) }))
    .filter(({ away }) => away < DAY)
    .sort((a, b) => a.away - b.away);
  return near?.entry ?? null;
}
// Words that say only that something is live tell nothing of what changed.
const ONLY_LIVE = /^(?:it's )?(?:on your screen|live|in place|done|takes effect)\b[^,;:]{0,30}$/i;
const said = new Map(), // What was asked for changes little, and the log is read again at each line, so each is worked out once.
  SAID_MOST = 2000;
function outcome(words) {
  if (!said.has(words)) {
    if (said.size >= SAID_MOST) said.clear();
    said.set(words, words && !isStatus(words) && !ONLY_LIVE.test(words.replace(/\.$/, "")) ? words : "");
  }
  return said.get(words);
}
export { shippedAs };
// The first of some sentences, and what's left. A sentence ends at a mark before a capital or a digit, so "e.g. this" and "v2.1" don't end one, and neither does "40 ms vs. 120 ms".
const SENTENCE_END = /(?<!\b(?:vs|approx|ca|e\.g|i\.e)\.)(?<=[.!?]["”’')\]]*)\s+(?=["“'(]?[\p{Lu}\d])/u,
  bare = (words) => words.replace(/\s*https?:\/\/\S+/g, "").trim(); // Its links have a row of their own.
const parted = (words) => {
  const [first = "", ...rest] = bare(words).split(SENTENCE_END);
  return [first, rest.join(" ")];
};
// An answer as far as it takes to say it: "Yes." and "No." go on to why.
const SAYS_LITTLE = 24;
function answerOf(words) {
  const [first, rest] = parted(words);
  return first.length < SAYS_LITTLE && rest ? `${first} ${parted(rest)[0]}` : first;
}
// What came of an ask as a title and what's left for the line under it, or null where it can't stand without the request over it, like
// "It wasn't: ...", "Yes, ..." or "Plug it in".
const LEANS =
    /^(?:it|its|it['’]s|they|them|these|those|this|that|both|neither|all|yes|no|not|none|nothing|already|done|live|read|fixed|tried|any of|the fix)\b|^\w+ (?:it|them)\b/i,
  TITLE_MOST = 100,
  TITLE_LEAST = 18;
export function resultOf(words) {
  if (!words || LEANS.test(words)) return null;
  const [first, rest] = parted(words),
    stop = first.length > TITLE_MOST ? first.search(/[;:]\s/) : -1;
  if (!first) return null;
  return stop >= TITLE_LEAST
    ? { title: first.slice(0, stop), rest: [capital(first.slice(stop + 2)), rest].filter(Boolean).join(" ") }
    : { title: first.replace(/\.$/, ""), rest };
}

// The day's stories, the newest first, from its log: `entries` the newest first, and `asks`, what you asked for (activity.js). `decisions` are
// the log's where that has worked them out. Each is
// { id, day, at, place, title, says, came, by, repo, entries, asks, decisions }, `came` the whole of what came of what you asked. A session's work on one day is one story, with what you asked of it and
// what you decided on the way. What HQ did itself is a story for each thing, since it has a hand in all of them, and a session that worked in two
// repos has one in each, so a page with one project shows what it did there. `since` leaves out days older than the entries go, which would be half told.
export const storiesOf = (given) => done(storiesBy(given)).stories;
// The same a few milliseconds at a time, with each decision by itself too, as { stories, decided }: Herdr stops what takes its engine long.
// Each pause is 50ms and more on a busy PC, so with `first`, for a page with nothing on it yet, there are fewer of them.
export const storiesSoon = (given, cx, first = false) => inSlices(storiesBy(given), cx, first);
export async function inSlices(steps, cx, first = false) {
  for (let since = Date.now(), step = steps.next(); ; step = steps.next()) {
    if (step.done) return step.value;
    if (Date.now() - since < (first ? FIRST_SLICE : SLICE)) continue;
    await cx.sleep(1);
    since = Date.now();
  }
}
const SLICE = 8,
  FIRST_SLICE = 40;
function done(steps) {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
// The one of `stories` it goes in: of its project where that's known, else the one its session was in nearest to then, and where that has none
// `guess`'s. Made anew in there each time, it would hold itself, and with it every story, until the engine clears (guide/installs.md).
function storyOf(stories, key, at, by, project = null, guess = null) {
  const day = dayOf(at),
    id = `${day}/${key}`,
    all = stories.get(id) ?? stories.set(id, []).get(id);
  let story = project
    ? (all.find((one) => one.project === project) ?? all.find((one) => !one.project))
    : all.toSorted((a, b) => awayFrom(a, at) - awayFrom(b, at))[0];
  if (!project && guess && !story?.project) return storyOf(stories, key, at, by, guess);
  if (!story) {
    story = { id, day, by, project, entries: [], asks: [], decisions: [] };
    all.push(story);
  }
  story.project ??= project;
  return story;
}
export function* storiesBy({
  entries,
  asks = [],
  decisions: known = null,
  since = null,
  projectOf = ({ repo }) => repo,
  askIn = ({ project }) => project,
}) {
  const stories = new Map();
  const storyIn = new Map(); // An entry's story.
  for (const entry of entries.toReversed()) {
    if (entry.kind === "decided") continue;
    const own = isHq(entry.by),
      story = storyOf(stories, own ? entry.id : entry.by, entry.at, own ? "" : entry.by, projectOf(entry) || null);
    story.entries.unshift(entry);
    storyIn.set(entry, story);
    yield;
  }
  const decisions = known ?? (yield* decisionsIn(entries, asks));
  for (const one of decisions) {
    const own = isHq(one.by) ? `question-${one.id || one.key}` : one.by;
    storyOf(stories, own, one.at, isHq(one.by) ? "" : one.by).decisions.push(one);
  }
  const shipped = Map.groupBy(
    entries.filter(({ kind }) => kind === "shipped"),
    ({ by }) => by,
  );
  for (const ask of asks.filter(({ stands }) => FINISHED.includes(stands))) {
    outcome(ask.more);
    yield;
    // One that says no project goes by its session's work first, and only then by its links, as the pages have it (projects.js).
    const guess = askIn(ask) || null,
      place = ask.project ? guess || ask.project : null,
      its = shipped.get(ask.by) ?? [],
      near = shipFor(ask, place ? its.filter((one) => (projectOf(one) || place) === place) : its);
    const story = near
      ? storyIn.get(near)
      : storyOf(stories, isHq(ask.by) ? ask.id : ask.by, ask.went, isHq(ask.by) ? "" : ask.by, place, guess);
    story.asks.push(ask);
  }
  const all = [],
    first = since && dayOf(since);
  for (const some of stories.values()) {
    const began = some.find(({ decisions, asks }) => decisions.length || asks.length) ?? some[0];
    for (const story of some) {
      if (first && story.day < first) continue;
      // By its project too, so the two of a session in two repos keep theirs, whichever was first. One that had no project yet
      // may stand open by the id from then.
      const id = story.project ? `${story.id}@${story.project}` : story.id;
      all.push(told({ ...story, id, ...(story === began && { began: story.id }) }));
      yield;
    }
  }
  const main = mostOf(all.map(projectOf)),
    placed = [];
  // Work with no commit, like a setting, can still name the project it was for.
  const others = [...new Set(all.map(projectOf))].filter((name) => name && name !== main),
    projectNamed = (words) =>
      others.find((name) => new RegExp(`(?<![\\w.-])${escaped(name)}(?![\\w-])`, "i").test(words));
  // What a session worked on another day says where a day with none of its commits belongs.
  const before = new Map(
    all.filter(({ by, areas }) => by && named(areas).length).map((story) => [story.by, story.areas]),
  );
  for (const { areas, about, ...story } of all) {
    yield;
    const words = [about || story.title, story.title, story.says].join("\n"),
      project = projectOf(story) || projectNamed(words);
    const place = isAnswer(story)
      ? ASKED
      : project && project !== main
        ? project
        : (placeByScopes(named(areas)) ??
          placeByScopes(named(before.get(story.by) ?? [])) ??
          placeByWords(words) ??
          placeByScopes(areas) ??
          ELSE);
    placed.push({ ...story, place });
  }
  return { stories: placed.reverse().sort((a, b) => b.at - a.at), decided: decisions.map(byItself) };
}
// Asked, and only looked into: nothing went live, and nothing was decided on the way.
export const isAnswer = ({ kind, entries, decisions }) => kind === "done" && !entries.length && !decisions.length;
const escaped = (words) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const awayFrom = ({ entries }, at) => Math.min(Infinity, ...entries.map((entry) => Math.abs(entry.at - at)));
const mostOf = (all) => {
  const many = new Map();
  for (const one of all) if (one) many.set(one, (many.get(one) ?? 0) + 1);
  return [...many].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};
// What went wrong in a story and still stands: nothing of it shipped after, or for a push CI failed (`newest`), which knows what fixes it, no newer
// one has passed. What shipped after that can be an older push whose CI took longer.
export function troubleIn({ entries }) {
  const ship = Math.max(0, ...entries.filter(({ kind }) => kind === "shipped").map(({ at }) => at));
  return entries.find(({ kind, fixed, newest, at }) => kind === "wrong" && !fixed && (newest || at > ship)) ?? null;
}
// Its title says what's true now: what came of what you asked, or what shipped. Your own words for it are in the opened story, and are the title
// only of a question that was answered, and where the result says nothing without them.
function told(story) {
  const { entries, asks, decisions, day } = story,
    // When it went live is when it happened, as its own story says, unless its session wrote it down on another day.
    when = (entry) => (entry.kind === "shipped" && dayOf(liveAt(entry)) === day ? liveAt(entry) : entry.at),
    trouble = troubleIn(story),
    ship = entries.find(({ kind }) => kind === "shipped") ?? entries.find(({ kind }) => kind === "read"),
    // What went live tells it before what was only answered.
    went = asks.sort((a, b) => a.number - b.number).filter(({ stands }) => stands === "live"),
    ask = [...went, ...asks].find(({ more }) => outcome(more)) ?? asks[0],
    [first] = decisions,
    isLive = Boolean(ship) || asks.some(({ stands }) => stands === "live"),
    came = ask ? outcome(ask.more) : "",
    result = isLive ? resultOf(came) : null;
  const { title, says } = result
    ? { title: result.title, says: result.rest }
    : came || (ask && !ship)
      ? { title: ask.title, says: isLive ? bare(came) : answerOf(came) }
      : { title: ship ? shippedAs(ship) : (first?.title ?? entries[0].title), says: "" };
  return {
    ...story,
    about: ask?.title ?? "",
    came,
    at: Math.max(
      ...entries.map(when),
      ...decisions.map(({ at }) => at),
      ...(entries.length ? [] : asks.map(({ went }) => went)),
    ),
    title: /^\S+[./]\S/.test(title) ? title : capital(title), // "tommychow.com runs on Bun" and "testflight/ branches".
    says: says === title ? "" : says,
    asIs: title === ask?.title, // Which says nothing of what came of it.
    kind: trouble
      ? "wrong"
      : (ship?.kind ?? (asks.length ? (went.length ? "shipped" : "done") : first ? "decided" : entries[0].kind)),
    repo:
      [...entries, ...decisions.flatMap((one) => one.entries)].find(({ repo }) => repo)?.repo ??
      asks.find(({ project }) => project)?.project ??
      (asks.length && story.project ? story.project : ""),
    areas: entries.flatMap(({ areas = [] }) => areas),
  };
}

// Whether HQ's few words on a day still say what it was about: one more big thing leaves them true, and with a second the day has moved on.
// `stories` are all of that day's, and a big one put this many of the things you asked for live since: an answer or a small fix after them changes nothing.
const BIG = 3,
  MOVED_ON = 2;
export const SUMS_UP = 5; // How many stories make a day that a few words help with.
export const stillSays = ({ at }, stories) =>
  stories.filter(({ asks, entries }) => {
    // HQ marks a request minutes after its work went live, so that has to be later too, where there is any.
    const ships = entries.filter(({ kind }) => kind === "shipped"),
      isLater = !ships.length || ships.some((entry) => liveAt(entry) > at);
    return isLater && asks.filter((ask) => ask.stands === "live" && ask.went > at).length >= BIG;
  }).length < MOVED_ON;
// Which words of a day's `summary` (summariesOf) stand on it, as { recap } or { now, next, you, at }, or null. Its recap comes before the few
// words, and a day that's over keeps it: it was written of all of that day.
export function wordsOn(summary, stories, isToday) {
  const { recap, ...few } = summary ?? {};
  if (recap && (!isToday || stillSays(recap, stories))) return { recap };
  return few.now && stillSays(few, stories) ? few : null;
}
// What HQ hears as a session closes, or "" while the day's words are there and still say it. `stories` are all of the log's.
export function headlineDue(summary, stories, day) {
  const its = stories.filter((one) => one.day === day);
  if (its.length < SUMS_UP || wordsOn(summary, its, true)) return "";
  return summary
    ? "Today's headline in Activity is hidden, since bigger things went live after it. Write Today again with activity today -."
    : "Today has no headline in Activity yet. Write Today with activity today -, which gives it one.";
}
// Those words as a headline and the rest of them.
export function headlineOf(words) {
  const [first, rest] = parted(words);
  return { title: first.replace(/\.$/, ""), rest };
}

// Some stories under their places, in the places' own order and then by how many, as [{ name, stories }], each place's in the order they're read.
const FEW = 2,
  LAST = [ELSE, ASKED];
export function placesOf(stories) {
  const groups = Map.groupBy(stories, ({ place }) => place),
    order = new Map(PLACES.map(({ name }, i) => [name, i]));
  // A place nobody named that has only one story is a heading over a single row.
  for (const [name, some] of groups)
    if (!LAST.includes(name) && !order.has(name) && some.length < FEW) {
      groups.delete(name);
      groups.set(ELSE, [...(groups.get(ELSE) ?? []), ...some]);
    }
  const rank = (name) => order.get(name) ?? order.size + 1 + LAST.indexOf(name);
  return [...groups]
    .map(([name, some]) => ({ name, stories: ranked(some) }))
    .sort((a, b) => rank(a.name) - rank(b.name) || b.stories.length - a.stories.length);
}

// Some words under a place's heading, without its name in front of them: "Home: which card?" is only "Which card?" there.
export const under = (place, words) =>
  place && words.toLowerCase().startsWith(`${place.toLowerCase()}: `) ? capital(words.slice(place.length + 2)) : words;

// What a place opens with: what went wrong and still stands, then the one that did the most of what you asked for, then the others you asked
// for, then the rest, the newest first among equals. So a place's first few are its first few with the others shown too, and none moves. Those
// few go by their time after the big one, as do the ones a press adds, or the times beside them would read as badly sorted.
export const FIRST = 3;
const askedFor = ({ kind, asks }) => (kind !== "done" && asks.length ? 1 : 0),
  isWrong = ({ kind }) => (kind === "wrong" ? 1 : 0);
function ranked(stories) {
  const all = [...stories].sort((a, b) => isWrong(b) - isWrong(a) || askedFor(b) - askedFor(a) || b.at - a.at),
    from = all.findIndex((one) => !isWrong(one)),
    most = Math.max(0, ...all.slice(from).map((one) => (askedFor(one) ? one.asks.length : 0))),
    big = most > 1 ? all.findIndex((one, i) => i >= from && one.asks.length === most) : -1;
  if (from >= 0 && big > from) all.splice(from, 0, ...all.splice(big, 1));
  const head = from < 0 ? all.length : from + (big >= 0 ? 1 : 0),
    few = all.length <= FIRST + 1 ? all.length : Math.max(head, FIRST),
    timed = (some) => some.sort((a, b) => b.at - a.at);
  return [...all.slice(0, head), ...timed(all.slice(head, few)), ...timed(all.slice(few))];
}
// How many more a place has, and of what where they're all of a kind or nearly: "6 more", "4 more fixes", "9 more, mostly small fixes".
const isFix = ({ asks, decisions, entries }) =>
  !asks.length && !decisions.length && entries.length > 0 && entries.every(({ change }) => /^fix\b/.test(change ?? ""));
export function restSays(stories) {
  const many = stories.length,
    fixes = stories.filter(isFix).length;
  if (fixes === many) return count(many, "more fix", "more fixes");
  if (stories.every(({ kind }) => kind === "decided")) return count(many, "more pick");
  if (stories.every((one) => isAnswer(one) && one.asks.every(({ stands }) => stands === "answered")))
    return count(many, "more answer");
  return fixes > many / 2 ? `${many} more, mostly small fixes` : `${many} more`;
}

// Whether an id is of a story: its own, or one of an entry, a request or a decision in it.
export const holds = (story, id) =>
  story.id === id ||
  story.began === id ||
  story.entries.some((entry) => entry.id === id) ||
  story.asks.some((ask) => ask.id === id) ||
  story.decisions.some(({ entries }) => entries.some((entry) => entry.id === id));

// A decision as a story of only that, for a list of what was decided.
const byItself = (one) => ({
  id: `decided/${one.entries[0].id}/${one.id || one.key}`,
  day: dayOf(one.at),
  at: one.at,
  by: isHq(one.by) ? "" : one.by,
  title: capital(one.title),
  says: "",
  kind: "decided",
  repo: one.entries.find(({ repo }) => repo)?.repo ?? "",
  entries: [],
  asks: [],
  decisions: [one],
  ...(one.back && { back: true }),
});

// What won and what it beat, as { won, over, why }, in words. One answered in your own words is those, in quotes, and one whose choices the log
// never got has only its letter.
export function pickedOf({ pick, says, over, note, why, back }) {
  if (back) return { won: `Sent back${note ? `: \u201c${note}\u201d` : ""}`, over: "", why: "" };
  const lost = over
    .map((one) => (one.says ?? "").replace(/[,;]$/, ""))
    .filter((words) => words && !(/^yes\b/i.test(says) && /^no$/i.test(words))); // "Yes, over no" says nothing.
  return {
    won: says ? capital(says) : pick ? `Picked ${pick.toUpperCase()}` : note ? `\u201c${note}\u201d` : "",
    over: lost.length
      ? `over ${lost.map((words) => words.replace(/^\p{Lu}(?=\p{Ll}|\s)/u, (first) => (/^I\b/.test(words) ? first : first.toLowerCase()))).join(" or ")}`
      : "",
    why,
  };
}
function leftOf(title, { more }) {
  const came = resultOf(more);
  return came && capital(came.title) === capital(title) ? came.rest : more;
}
// What happened in a story, in order, as { at, what, words, ask | decision | entry }, and for an ask what came of it that's `left` to say,
// since the story's title can be the start of that. What went live says it once, however often its session closed.
export const eventsOf = ({ title, entries, asks, decisions }) =>
  [
    ...asks.map((ask) => ({ at: ask.asked, what: "You asked", words: ask.title, left: leftOf(title, ask), ask })),
    ...decisions.map((decision) => ({
      at: decision.at,
      what: decision.back ? "You sent back" : "You decided",
      words: capital(decision.title),
      decision,
    })),
    ...entries.map((entry) => ({
      at: entry.kind === "shipped" ? liveAt(entry) : entry.at,
      what: { shipped: "Went live", wrong: "Went wrong", read: "To read" }[entry.kind],
      words: shippedAs(entry),
      entry,
    })),
  ].sort((a, b) => a.at - b.at);
