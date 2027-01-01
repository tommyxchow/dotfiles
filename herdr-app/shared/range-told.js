// Any days as one recap, from what each of them was told as: its lines (day-told.js), its recap (activity.js) and what its own page kept, so no day is
// told in two ways. What changed most comes first, and then what was decided and what's still open, by project. It reads nothing and calls
// nothing of Herdr's. `activity recap` prints it and writes the page Docs draws (bin/range.mjs, tc-docs/range-front.js).

import { ASK_OPEN, dayOf, wholeDoc } from "./activity.js";
import { dayTold, shipSays } from "./day-told.js";
import { capital, isHq } from "./decision.js";
import { count } from "./format.js";
import { plain } from "./markdown.js";
import { daysIn, later, midnight, rangeName } from "./range-days.js";
import { MOST, biggestOf, clearOf, worth } from "./recap.js";
import { readsLater, standsAlone } from "./stands-alone.js";
import { ASKED, ELSE, headlineOf, stillStands, storiesWith, wordsOn } from "./stories.js";
import { headlineIn } from "./today-front.js";

// ---- what they came to

// Where an open request stands, in the words its row on Home has (asked-now.js).
const STANDS = { "needs-you": "Needs you", working: "Being worked on", next: "Not started" };
// The log as it stood when `day` was over: a request can have been finished since.
const asOf = (stories, day, next) =>
  stories
    .filter((story) => story.day <= day)
    .map((story) =>
      story.asks.some(({ went }) => went >= next)
        ? { ...story, asks: story.asks.filter(({ went }) => went < next) }
        : story,
    );
const named = (repo) => (repo ? repo[0].toUpperCase() + repo.slice(1) : ELSE),
  repoIn = (web) => /^https?:\/\/[^/]+\/[^/]+\/([^/]+)\/pull\//.exec(web ?? "")?.[1];

// Which project each thing in the log is of, by its id, and which one each session last worked in.
function projectsIn(stories, asks, closes) {
  const known = new Map(closes.map(({ id, repo }) => [id, repo])),
    by = new Map(closes.map((one) => [one.by, one.repo]));
  for (const { id, repo, by: who, entries, asks, decisions } of stories) {
    for (const entry of entries) known.set(entry.id, entry.repo || repo);
    for (const ask of asks) known.set(ask.id, ask.project || repo);
    if (who && repo) by.set(who, repo);
  }
  // Nearly every question has no repo of its own: that's where the session that asked it worked, or what the requests about its doc are for. HQ works in
  // all of them.
  const docs = new Map(
      asks.flatMap(({ links = [], project }) => (project ? links.map((link) => [wholeDoc(link), project]) : [])),
    ),
    ofDoc = ({ entries }) =>
      entries
        .flatMap(({ answers = [], links = [] }) => [...answers.map(({ doc }) => doc), ...links])
        .map((doc) => doc && docs.get(wholeDoc(doc)))
        .find(Boolean);
  for (const { id, repo, decisions } of stories)
    for (const one of decisions)
      known.set(one.entries[0]?.id ?? `${id}-${one.id}`, repo || (!isHq(one.by) && by.get(one.by)) || ofDoc(one));
  return { known, by };
}

// ---- what of it stands

// One thing told on several days is one line, as it was told last. A request and an entry go by their id and a pull request by its address, and two
// that say the same of one project are one.
function once(lines) {
  const seen = new Set();
  return lines
    .toSorted((a, b) => b.at - a.at)
    .filter(({ id, web, kind, title, asked, project }) => {
      const keys = web
          ? [`${kind === "reviewed" ? kind : ""}|${web}`]
          : [`|${id}`, `${kind}|${project}|${(asked ?? title).toLowerCase()}`], // The same bump in three repos is three pull requests.
        isNew = keys.every((key) => !seen.has(key));
      for (const key of keys) seen.add(key);
      return isNew;
    });
}
// Which of what went wrong still is so now, by its id. A usage limit is over by itself.
const wrongStill = (stories) =>
  new Set(
    stories
      .flatMap(({ entries }) => entries.filter((entry) => stillStands(entry, entries)))
      .map(({ id }) => id)
      .filter((id) => !id.startsWith("limit-")),
  );

// ---- what matters most

const CARD = "card-"; // What the id of one that somebody wrote of nothing in the log begins with.
export const TOP = 9; // The cards of a page and the small things beside them.
const partsOf = (lines) =>
  [...Map.groupBy(lines, ({ project, place }) => `${project}/${place}`).values()]
    .sort((a, b) => b.length - a.length)
    .map((lines) => ({ lines }));
// What a recap's highlights are of first, then the biggest of each part, and then the newest.
const inOrder = (lines, most = MOST) => [
  ...new Set([
    ...biggestOf(partsOf(lines.filter(({ isPicked }) => isPicked)), most),
    ...biggestOf(partsOf(lines), most),
    ...lines.toSorted((a, b) => Number(Boolean(b.main)) - Number(Boolean(a.main)) || b.at - a.at),
  ]),
];
// How much work each doc's subject was in these days, by the doc's folder: on how many of them, and how many requests it came from.
const SHARED = /\/(?:picks|today)\/$/; // Docs about many things at once.
const folderOf = (link) => {
  const folder = /^(.*\/)[^/]+\.md(?:#.*)?$/i.exec(link ?? "")?.[1];
  return folder && !SHARED.test(folder) ? folder : null;
};
function workOn(stories, isIn, linkOf) {
  const work = new Map();
  for (const story of stories.filter(({ at }) => isIn(at))) {
    const folder = folderOf(linkOf(story));
    if (!folder) continue;
    const its = work.get(folder) ?? work.set(folder, { days: new Set(), asks: 0 }).get(folder);
    its.days.add(story.day);
    its.asks += story.asks.length;
  }
  return work;
}
// What changed most, for the top of the page: by how good a card it makes and how much work it was, where each card takes from the next ones of its
// day, its part and its doc. So a month is told from across it, and not by its last days.
// A line that only says something is right again is a repair, and "Each has a name now" doesn't say what has. What's new goes before both.
const REPAIR =
  /\b(?:no longer|again|still|stays?|lines? up|instead|gone|let it through)\b|^each (?:has|is)\b|^you (?:kept|picked|chose)\b/i;
const AGAIN = { day: 2, place: 1, folder: 6 };
function acrossOf(lines, work) {
  const taken = new Map(),
    left = lines
      .filter(({ main }) => main)
      .map((line) => {
        const folder = folderOf(line.link),
          { days, asks } = work.get(folder) ?? { days: new Set(), asks: 0 },
          size =
            worth(line) +
            4 * Number(Boolean(line.isPicked)) -
            3 * Number(REPAIR.test(line.title)) +
            Math.min(days.size, 4) +
            Math.min(asks, 6) / 2;
        return { line, size, of: { day: dayOf(line.at), place: `${line.project}/${line.place}`, folder } };
      })
      .sort((a, b) => b.line.at - a.line.at),
    worthNow = ({ size, of }) =>
      Object.entries(AGAIN).reduce((sum, [what, less]) => sum - less * (taken.get(`${what} ${of[what]}`) ?? 0), size);
  // The next of those that fit, after the ones it gave before, or null.
  return (fits) => {
    const [first, ...rest] = left.filter(({ line }) => fits(line));
    if (!first) return null;
    const best = rest.reduce((a, b) => (worthNow(b) > worthNow(a) ? b : a), first);
    left.splice(left.indexOf(best), 1);
    for (const [what, its] of Object.entries(best.of))
      if (its) taken.set(`${what} ${its}`, (taken.get(`${what} ${its}`) ?? 0) + 1);
    return best.line;
  };
}
// Those with a picture to show come first, each picture once, and of two with the same words the page draws one. The other is only counted.
function topOf(lines, work) {
  const next = acrossOf(lines, work),
    pictures = new Set(),
    titles = new Set(),
    isNew = ({ title }) => !titles.has(title.toLowerCase()),
    out = [];
  const add = (fits, most, shows) => {
    while (out.length < most) {
      const line = next((one) => isNew(one) && fits(one));
      if (!line) break;
      titles.add(line.title.toLowerCase());
      if (shows) pictures.add(line.picture.src);
      out.push({
        ...line,
        ...(!shows && { picture: undefined }),
        ...(line.id.startsWith(CARD) && { id: undefined }), // Nothing in the log to open.
      });
    }
  };
  add(({ picture }) => clearOf(picture) && !pictures.has(picture.src), MOST, true);
  // What a day's recap picked and has no picture for is still told, before the rest.
  add(({ isPicked }) => isPicked, TOP, false);
  add(() => true, TOP, false);
  return out;
}

// Where the most of some lines are, the first or the first two, where that's clear: by their project, or by the part of the one there is.
const CLEAR = 1.5; // Times as many as the next.
function mostIn(lines) {
  const isMany = new Set(lines.map(({ project }) => project)).size > 1,
    places = Map.groupBy(lines, ({ project, place }) => (isMany ? project : place));
  for (const name of [ELSE, ASKED, ""]) places.delete(name);
  const sized = [...places].map(([name, some]) => ({ name, many: some.length })).sort((a, b) => b.many - a.many),
    [first, second, third] = sized,
    leads = (one, next) => one.many >= CLEAR * next.many;
  if (!second) return [];
  if (leads(first, second)) return [first];
  return third && leads(second, third) ? [first, second] : [];
}
const listed = (some) => some.map(({ name }) => name).join(" and ");
// The days in numbers, as one sentence, with where most of it was unless that's said over it.
function counted({ shipped, decided }, most, all) {
  const isMost = 2 * most.reduce((sum, { many }) => sum + many, 0) > all;
  return `${[
    `${shipped ? went(shipped) : "Nothing went live"}${shipped && isMost ? `, most of them in ${listed(most)}` : ""}`,
    ...(decided ? [chose(decided)] : []),
  ].join(", and ")}.`;
}
const chose = (many) => `${many === 1 ? "one decision was" : `${count(many, "decision")} were`} made`; // Nobody's, so it can go into a report as it is.
const went = (many) => `${many === 1 ? "One thing" : count(many, "thing")} went live`;

// The words of one thing as they still read after its day: its title, or else what it says you can do, if that names all it's about. Null for none.
const POINTS = /\b(?:it|they|them|this|that|these|those)\b/i;
function wordsLater({ title, says }) {
  const its = readsLater(title);
  if (its) return { title: its };
  const does = says && !POINTS.test(says) && standsAlone(says) && readsLater(says);
  return does ? { title: does.replace(/\.$/, ""), says: undefined } : null;
}
// The lines of what went live in the words somebody wrote for a page or a recap, where there are any, also of one that had none that make sense alone.
// It's { told, mute }, and those in `mute` have no words that do, so they're only counted.
function withWords(lines, { stories, cards, highlights, isIn, project }) {
  const byId = new Map(lines.map((line) => [line.id, { ...line }])),
    by = shipSays(stories), // An entry is told by the request it was for.
    live = new Map(
      stories.flatMap(({ entries, asks }) => [
        ...entries.filter(({ kind }) => kind === "shipped").map(({ id, at }) => [id, at]),
        ...asks.filter(({ stands }) => stands === "live").map(({ id, went }) => [id, went]),
      ]),
    );
  const add = (id, words) => {
    const was = byId.get(id);
    if (was) {
      // Words that lean on their day never take the place of better ones.
      const keeps = readsLater(was.title) && !readsLater(words.title);
      Object.assign(was, words, { project: was.project, ...(keeps && { title: was.title, says: was.says }) });
    } else byId.set(id, { id, kind: "live", place: "", ...words });
  };
  for (const { says, link } of highlights) {
    const id = by.get(link)?.id ?? link,
      at = live.get(id);
    if (byId.has(id)) add(id, { isPicked: true, main: true });
    else if (isIn(at)) add(id, { title: says, at, project: project(id), isPicked: true, main: true });
  }
  for (const { number: _number, id, at, ...card } of cards) {
    if (id && !byId.has(id) && !isIn(live.get(id) ?? at)) continue;
    add(id ?? `${CARD}${card.title}`, {
      at: live.get(id) ?? at,
      project: project(id),
      ...card,
      isPicked: true,
      main: true,
    });
  }
  const told = [],
    mute = [];
  for (const line of byId.values()) {
    const words = wordsLater(line);
    if (words) told.push({ ...line, ...words });
    else mute.push(line);
  }
  return { told, mute };
}

// What stands over all of it: of one day its own words, of more of them those of the biggest day that has any, and else where most changed.
function headline({ days, live, counts, isQuiet }) {
  const isOne = days.length === 1;
  if (isQuiet) return { title: isOne ? "A quiet day" : "Nothing was logged on these days", rest: "" };
  const most = mostIn(live),
    size = ({ lines }) => lines.filter(({ kind, main }) => kind === "live" && main).length,
    [big] = days
      .filter(({ own }) => own && headlineIn(own.title) && readsLater(own.title))
      .sort((a, b) => size(b) - size(a));
  if (big) return { title: big.own.title, rest: (isOne && big.own.rest) || counted(counts, most, live.length) };
  if (most.length) return { title: `${listed(most)} changed most`, rest: counted(counts, [], live.length) };
  const { shipped, decided } = counts;
  return {
    title: shipped ? went(shipped) : "Nothing went live",
    rest: decided ? `${capital(chose(decided))}.` : "",
  };
}

// `entries`, `asks`, `closes` and `summaries` are the log's (activity.js), `pages` what each day's own page kept, by its day, also of days since, and
// `finds` what dayTold looks things up with. It's { from, to, name, says, projects, top, unsaid }: `says` the headline and the line under it, `top` the
// biggest things of all, each project { name, changed, decided, open, reviewed }, every list with what matters most first, and `unsaid` how many more went
// live with no words that make sense alone, which only Activity has.
export function rangeTold({
  from,
  to,
  entries,
  asks,
  closes = [],
  summaries = new Map(),
  pages = new Map(),
  now = Date.now(),
  ...finds
}) {
  const { stories, main } = storiesWith({ entries, asks }),
    { known, by } = projectsIn(stories, asks, closes),
    began = midnight(from),
    over = midnight(later(to, 1)),
    isIn = (at) => at >= began && at < over,
    open = asks.filter(({ stands }) => ASK_OPEN.includes(stands));
  // What somebody wrote of a day as a whole, as a headline and the rest of it.
  const ownWords = (day) => {
    const words = wordsOn(
      summaries.get(day),
      stories.filter((story) => story.day === day),
      day === dayOf(now),
    );
    if (words?.recap) return { title: words.recap.theme, rest: words.recap.happened ?? "" };
    return words ? headlineOf(words.now) : null;
  };
  const highlights = daysIn(from, to).flatMap((day) => summaries.get(day)?.recap?.highlights ?? []);
  const days = daysIn(from, to).map((day) => {
    const start = midnight(day),
      next = midnight(later(day, 1));
    const { groups, unsaid } = dayTold({
      ...finds,
      stories: asOf(stories, day, next),
      main,
      began: start,
      working: open.map((ask) => ask.by),
    });
    const lines = groups.flatMap(({ name, lines }) => lines.map((line) => ({ ...line, place: line.where ?? name })));
    return { day, lines, unsaid, own: ownWords(day) };
  });
  const waiting = open
    .filter(({ asked, went }) => asked < over && (isIn(asked) || isIn(went)))
    .toSorted((a, b) => ASK_OPEN.indexOf(a.stands) - ASK_OPEN.indexOf(b.stands) || b.asked - a.asked)
    .map((ask) => ({
      id: ask.id,
      at: ask.went,
      kind: "asked",
      title: plain(ask.title),
      note: STANDS[ask.stands],
      ...(ask.stands === "needs-you" && ask.more && { says: plain(ask.more) }),
      project: named(ask.project || (!isHq(ask.by) && by.get(ask.by))),
    }));
  // What only a day's page knows: how its pull requests stood, and the cards somebody wrote for it.
  const told = new Set(
      [...entries.filter(({ kind }) => kind === "shipped"), ...asks.filter(({ stands }) => stands !== "done")].flatMap(
        ({ links = [] }) => links,
      ),
    ),
    pulls = [...pages.values()]
      .flatMap(({ day }) => day?.groups ?? [])
      .flatMap(({ lines }) => lines)
      .filter(({ web }) => web && !told.has(web))
      .map((line) => ({ ...line, place: "" })),
    cards = [...pages]
      .filter(([day]) => day >= from && day <= to)
      .flatMap(([day, { better = [] }]) => better.map((card) => ({ ...card, at: midnight(day) })));
  const wrong = wrongStill(stories),
    projectOf = (id, web = id) => named(known.get(id) || repoIn(web)),
    // One that was merged after these days is no more theirs than what went live then.
    all = [...days.flatMap(({ lines }) => lines), ...pulls].map((line) => ({
      ...line,
      project: projectOf(line.id, line.web),
    })),
    // One that was open in these days and still is was touched since, and is theirs all the same.
    openThen = new Set(all.filter(({ kind, at }) => kind === "built" && isIn(at)).map(({ web }) => web)),
    lines = once(all).filter(
      ({ id, kind, at, web }) =>
        (isIn(at) || (kind === "built" && web && openThen.has(web))) && (kind !== "wrong" || wrong.has(id)),
    );
  const of = (kind) => lines.filter((line) => line.kind === kind),
    { told: changed, mute } = withWords(of("live"), {
      stories,
      cards,
      highlights,
      isIn,
      project: (id) => projectOf(id),
    }),
    picked = of("decided"),
    reviewed = of("reviewed"),
    unfinished = [
      ...of("wrong").map((line) => ({ ...line, note: "Still wrong" })),
      ...waiting,
      ...of("built").map(({ note = "In review", ...line }) => ({ ...line, note })),
    ],
    names = new Set([...changed, ...picked, ...unfinished, ...reviewed].map(({ project }) => project)),
    its = (some, name) => some.filter(({ project }) => project === name);
  const projects = [...names]
    .map((name) => ({
      name,
      changed: inOrder(its(changed, name)),
      decided: its(picked, name),
      open: its(unfinished, name),
      reviewed: its(reviewed, name),
    }))
    .sort((a, b) => Number(a.name === ELSE) - Number(b.name === ELSE) || b.changed.length - a.changed.length);
  const untold = new Map(mute.map(({ id, project, place }) => [id, { project, place }])),
    unsaid = [
      ...new Set([...days.flatMap(({ unsaid }) => unsaid.map(({ id }) => id)), ...untold.keys()]).difference(
        new Set(changed.map(({ id }) => id)),
      ),
    ].map((id) => untold.get(id) ?? { project: projectOf(id), place: "" }),
    // As many as the lists have with those, so it adds up. Activity counts pushes, and a request that was finished without one is a thing here too.
    counts = { shipped: changed.length + unsaid.length, decided: picked.length },
    says = headline({ days, live: [...changed, ...unsaid], counts, isQuiet: !projects.length && !unsaid.length });
  return {
    from,
    to,
    name: rangeName(from, to, now),
    says,
    projects,
    top: topOf(changed, workOn(stories, isIn, finds.linkOf ?? (() => null))),
    unsaid: unsaid.length,
  };
}
