// What the front page of Today (herdr-app/shared/today-front.js) is told: the day's stories with the biggest first, a picture for each, what
// went live when, and the day before. All of it comes from the activity log and the files it links to, and no model is asked.
//
// Which picture a story has goes by a rule, and one with none is told in words alone. In this order:
//   - one that it, or what was asked for, links to
//   - the one its agent saved for its card on Home, from the same work (herdr-app/shared/saved-picture.js has how long that is)
//   - in a doc it links to, the one in the part the link goes to, or else the one that fits its words (`fittingIn`)

import fs from "node:fs";
import path from "node:path";
import {
  imageSize,
  imagesIn,
  isVideo,
  outsideCode,
  plain,
  resolvePath,
  withoutComments,
} from "../herdr-app/shared/markdown.js";
import { aboutOf, viewIn, wordsOf } from "../herdr-app/shared/recap.js";
import { headlineOf } from "../herdr-app/shared/stories.js";
import { storySays } from "../herdr-app/shared/day-told.js";
import { standsAlone } from "../herdr-app/shared/stands-alone.js";
import { ASK_OPEN } from "../herdr-app/shared/activity.js";
import { slugOf } from "../herdr-app/shared/range-text.js";
import { daysAgo } from "../herdr-app/shared/format.js";
import { address } from "./today.mjs";
import {
  AWAY,
  BETTER,
  TOLD,
  linesUnder,
  minutesIn,
  planStep,
  seenOf,
  sentencesIn,
  tomorrowIn,
} from "../herdr-app/shared/today-front.js";

const DRAWS = /\.(?:png|jpe?g|gif|webp)$/i,
  CARD_BEFORE = 24 * 3_600_000,
  CARD_AFTER = 10 * 60_000,
  MOST_DOC = 1_000_000, // Bytes of a doc that are looked through.
  SAYS = 150, // As long as the line under a story gets.
  LOOKED = 12, // How many of the biggest are looked at for a picture, since this runs with each line of the log.
  WORKS = 24, // Of what's being worked on: far more than there ever is, so none is left out.
  WENT = 160,
  TITLE = 90;

const cutTo = (words, most) => (words.length <= most ? words : `${words.slice(0, most).replace(/\s+\S*$/, "")}…`);
// A path in ~/docs as an address in the page has it, from its own folder, or null for one that isn't there: a page read on a phone has no other folder.
const onPage = (docs, file) => {
  const its = path.relative(docs, file).replaceAll("\\", "/");
  return its && !its.startsWith("..") && !path.isAbsolute(its) ? address(`../${its}`) : null;
};
function bytesOf(file, most) {
  try {
    const open = fs.openSync(file, "r");
    try {
      const bytes = Buffer.alloc(most);
      return bytes.subarray(0, fs.readSync(open, bytes, 0, most, 0));
    } finally {
      fs.closeSync(open);
    }
  } catch {
    return null; // It's gone, or was never there.
  }
}
// What picture.mjs says of a sheet it drew, which is the first thing in the file after its header, or null for any other picture.
const NOTE = "iTXtherdr\0\0\0\0\0",
  NOTE_AT = 37;
function noteOf(head) {
  if (head.toString("latin1", NOTE_AT, NOTE_AT + NOTE.length) !== NOTE) return null;
  try {
    return JSON.parse(head.toString("utf8", NOTE_AT + NOTE.length, NOTE_AT + 4 + head.readUInt32BE(NOTE_AT - 4)));
  } catch {
    return null; // Longer than what was read of it.
  }
}
// A picture that's there, as { src, size }, and `size` null for a video or where the file doesn't say. A sheet of several photos has the `view` that's
// shown by itself (recap.js).
function shown(docs, named) {
  const dark = named.replace(/-light(?=\.png$)/i, "-dark"),
    file = dark !== named && onPage(docs, dark) && fs.existsSync(dark) ? dark : named,
    src = (DRAWS.test(file) || isVideo(file)) && onPage(docs, file),
    head = src && bytesOf(file, 65_536);
  if (!head?.length) return null;
  const size = isVideo(file) ? null : imageSize(head),
    view = size && viewIn(noteOf(head));
  return { src, ...(size && { size: [size.width, size.height], ...view, ...lightOf(docs, file, view) }) };
}
// Its light copy, `<name>-light.png` beside it or beside `<name>-dark.png`, with the part of that to show. A sheet with a photo of each theme has its own.
function lightOf(docs, file, view) {
  const light = file.replace(/(?:-dark)?(\.png)$/i, "-light$1"),
    head = light !== file && !view.viewLight && bytesOf(light, 65_536),
    size = head?.length && imageSize(head);
  if (!size) return null;
  const { view: part = [0, 0, size.width, size.height] } = viewIn(noteOf(head));
  return { light: onPage(docs, light), viewLight: part };
}
// What a doc has of pictures, in its order: what each says, the heading it's under, which for one at the top is the doc's own title, its line, where its
// file is on the page, and `see()` for the picture itself. `parts` is where each heading's part is, as { from, to } in lines by what a link calls it.
function picturesOf(docs, doc) {
  const text = bytesOf(doc, MOST_DOC)?.toString("utf8") ?? "",
    from = doc.replaceAll("\\", "/"),
    lines = withoutComments(text.split(/\r?\n/)),
    all = [],
    parts = new Map(),
    times = new Map(),
    open = []; // The parts a line is in, which a heading as large as theirs ends.
  let under = /^# +(.+)/m.exec(text)?.[1] ?? "";
  for (const i of outsideCode(lines)) {
    const [, { length: size } = "", words] = /^(#{2,}) +(.+)/.exec(lines[i]) ?? [];
    if (words) {
      under = words;
      while (open.at(-1)?.size >= size) open.pop().to = i;
      const slug = slugOf(plain(words)),
        n = times.get(slug) ?? 0,
        part = { from: i, to: lines.length, size };
      if (size <= 3) {
        times.set(slug, n + 1); // As slugsOf in markdown.js counts them.
        parts.set(n ? `${slug}-${n}` : slug, part);
      }
      open.push(part);
    }
    for (const [, alt, wrapped, bare] of imagesIn(lines[i])) {
      const file = resolvePath(wrapped ?? bare, from),
        isHere = Boolean(file) && !file.startsWith("//");
      all.push({
        alt: alt ?? "",
        under,
        line: i,
        on: isHere ? onPage(docs, file) : null,
        see: () => (isHere ? shown(docs, file) : null),
      });
    }
  }
  return { all, parts };
}
const sideOf = (one) => /^(before|after)\b/i.exec(one?.alt ?? "")?.[1].toLowerCase();
// Each of them that's there, where a Before and the After behind it are one: the After, with what it was, on the lines from the one to the other.
function seenIn(all) {
  const out = [];
  for (let i = 0; i < all.length; i++) {
    const one = all[i],
      its = one.see(),
      next = its && sideOf(one) === "before" && sideOf(all[i + 1]) === "after" ? all[i + 1] : null,
      after = next?.see();
    if (!its) continue;
    out.push({
      ...one,
      alt: next ? `${one.alt} ${next.alt}` : one.alt,
      end: after ? next.line : one.line,
      picture: after ? { ...after, was: its.src } : its,
    });
    if (after) i++;
  }
  return out;
}
// The one of a doc that's about what `words` say. `part` is what of the doc they're a link to: then it's one from there, or the nearest that fits them.
// A picture fits by what it says and the heading it's under, and the only one of a doc fits all that's about the doc. Null where none does, since a
// picture of something else says less than none. Of two that fit as well, one with a photo to show by itself goes before a sheet, and then the first.
const FITS = 2; // Words they share. One alone is "week" or "docs", which fits anything.
function fittingIn(docs, doc, words, part = "") {
  const { all, parts } = picturesOf(docs, doc),
    its = wordsOf(words),
    seen = seenIn(all).map((one) => ({
      ...one,
      many: [...wordsOf(`${one.alt} ${one.under}`)].filter((word) => its.has(word)).length,
    })),
    best = (some, sizeOf) => some.reduce((a, b) => (a && sizeOf(a) >= sizeOf(b) ? a : b), null)?.picture ?? null,
    rank = ({ many, picture }) => many + (picture.isSheet ? 0 : 0.5),
    fit = seen.filter(({ many }) => many >= FITS),
    at = parts.get(part);
  if (!at) return best(fit.length || seen.length > 1 ? fit : seen, rank);
  const isIn = ({ line, end }) => end >= at.from && line < at.to, // One can be in the heading itself.
    away = ({ line, end }) => (end < at.from ? at.from - end : line - at.to);
  return best(seen.filter(isIn), rank) ?? best(fit, (one) => -away(one));
}
// The one an agent saved for its card, whose folder has its name. `small` is that spot alone, for a story that's drawn small.
function cardOf(docs, story) {
  const by = story.by || story.asks.find((ask) => ask.by)?.by;
  if (!/^[\w.-]+$/.test(by ?? "") || /^\.+$/.test(by)) return null;
  const folder = path.join(docs, by);
  let card;
  try {
    card = JSON.parse(bytesOf(path.join(folder, "card/card.json"), 65_536)?.toString("utf8") ?? "");
  } catch {
    return null; // It has none, or it's being written.
  }
  const near = [...story.entries.map(({ at }) => at), ...story.asks.map(({ went }) => went)].some(
      (at) => card.at >= at - CARD_BEFORE && card.at <= at + CARD_AFTER,
    ),
    dark = near && shown(docs, path.join(folder, "card/dark-big.png"));
  if (!dark) return null;
  const light = card.light && shown(docs, path.join(folder, "card/light-big.png")),
    ground = Object.values(card.ground ?? {}).every((color) => /^#[0-9a-f]{6}$/.test(color)) ? card.ground : null,
    whole = typeof card.of === "string" && !/[\\/]/.test(card.of) && shown(docs, path.join(folder, card.of));
  const small = { ...dark, ...(light && { light: light.src }), ...(ground && { ground }) };
  return whole ? { ...whole, small } : { ...small, small };
}
// The part of a doc a link goes to, as its heading is called there, or "".
function partOf(link) {
  const part = /#(.+)$/.exec(link ?? "")?.[1] ?? "";
  try {
    return decodeURIComponent(part).toLowerCase();
  } catch {
    return part.toLowerCase(); // A literal %.
  }
}
const fileOf = (link) => (/^[a-z][a-z+.-]+:/i.test(link) || /^[\\/]{2}/.test(link) ? null : link.replace(/#.*$/, ""));
const wordsIn = ({ entries, asks }) =>
  [...asks.map(({ title, more }) => more || title), ...entries.map(({ title }) => title)].join(" ");
export function pictureOf(story, docs) {
  const links = new Set([...story.entries, ...story.asks].flatMap(({ links = [] }) => links).filter(fileOf)),
    files = new Set([...links].map(fileOf));
  for (const file of files) {
    const its = shown(docs, file);
    if (its) return its;
  }
  const card = cardOf(docs, story);
  if (card) return card;
  for (const link of links)
    if (/\.md$/i.test(fileOf(link)) && onPage(docs, fileOf(link))) {
      const its = fittingIn(docs, fileOf(link), wordsIn(story), partOf(link));
      if (its) return its;
    }
  return null;
}

// The biggest first: what you asked the most of, then what has a picture to show, then the newest.
const asked = ({ asks }) => asks.length;
function bySize(stories, docs) {
  const first = stories.toSorted((a, b) => asked(b) - asked(a) || b.at - a.at),
    seen = new Map(first.slice(0, LOOKED).map((story) => [story, pictureOf(story, docs)]));
  return first
    .toSorted((a, b) => asked(b) - asked(a) || Boolean(seen.get(b)) - Boolean(seen.get(a)) || b.at - a.at)
    .map((story) => ({ story, picture: seen.get(story) ?? null }));
}
// Where a story leads: the doc it links to, or null, and then its press opens it in Activity.
export const linkOf = (story, docs) =>
  [...story.asks, ...story.entries]
    .flatMap(({ links = [] }) => links)
    .map((link) => fileOf(link) && /\.md$/i.test(fileOf(link)) && onPage(docs, fileOf(link)))
    .find(Boolean) || null;
const asTold = ({ story, picture, title, says: more }, docs) => {
  const says = sentencesIn(headlineOf(more).title, SAYS),
    link = linkOf(story, docs);
  return {
    id: story.id,
    at: story.at,
    title,
    ...(says && { says }),
    ...(link && { link }),
    ...(picture && { picture }),
  };
};

// A story in the words of its first line in the day, so the page never tells one thing in two ways, and in its own where the day has none of it, as
// for the night before. One with no words that make sense alone is none. `line` is which that is.
function lineOf(story, day) {
  const its = day?.groups
    .flatMap(({ lines }) => lines)
    .filter(({ of }) => of?.includes(story.id))
    .filter(({ kind }) => kind === "live")
    .toSorted((a, b) => Number(b.main ?? 0) - Number(a.main ?? 0))[0];
  return its ? { title: its.title, says: its.says ?? "", line: its.id } : storySays(story);
}
// `stories` are the log's (stories.js), `shipped` all that shipped as { at, title }, which is what's counted (shipped.js), `working` the asks under way as { title, by, link }, `waits` how many wait, and `slept` from when to when
// (sleptIn). `before` is what `beforeFrom` kept of the last page.
export function frontOf({
  stories,
  day,
  hours,
  planned,
  shipped,
  working,
  waits,
  slept,
  began,
  before,
  docs,
  asks = [],
  here,
  older,
}) {
  const inNight = ({ at }) => at > slept.from && at <= (slept.to ?? Infinity),
    told = (isIn) =>
      bySize(
        stories.filter((one) => one.kind === "shipped" && isIn(one) && lineOf(one, day)),
        docs,
      )
        .slice(0, TOLD)
        .map(({ story, picture }) => {
          const { line, ...words } = lineOf(story, day);
          return { ...asTold({ story, picture, ...words }, docs), ...(line && { line }) };
        }),
    isToday = ({ at }) => at >= began,
    old = before && daysAgo(new Date(`${before.day}T12:00`), began) >= 14,
    plan = planFor(before, asks, docs, old, older);
  return {
    stories: told(isToday),
    ...(day && { day }),
    ...(hours && { hours }),
    ...(planned && { planned }),
    went: shipped
      .filter(isToday)
      .toSorted((a, b) => a.at - b.at)
      .slice(-WENT)
      .map(({ at, title }) => [minutesIn(at, began), cutTo(title, TITLE)]),
    ...(slept && { night: { ...slept, shipped: shipped.filter(inNight).length, stories: told(inNight) } }),
    working: working.slice(0, WORKS).map(({ title, by, link, number }) => ({
      title,
      number,
      ...(by && { by }),
      ...(link && { link: address(link) }),
    })),
    under_way: working.length,
    waits,
    here,
    ...(plan && { plan }),
    ...(before && {
      before: old ? { day: before.day, steps: before.steps ?? (before.next ? [before.next] : []) } : before,
    }),
  };
}

// The picture a line of the page shows: its own, or the one that fits it in what it links to.
function pictureIn({ says, link, picture }, docs) {
  const on = path.join(docs, "today/plan.md").replaceAll("\\", "/"),
    fileAt = (link) => (link && fileOf(link) ? resolvePath(fileOf(link), on) : null),
    file = fileAt(link),
    own = fileAt(picture);
  return (
    (own && shown(docs, own)) ||
    (file &&
      (/\.md$/i.test(file) ? onPage(docs, file) && fittingIn(docs, file, says, partOf(link)) : shown(docs, file))) ||
    null
  );
}
// The picture of the day's line a card is about, unless it's one of the doc's, where none fit the card.
function ofLine(line, link, docs) {
  const file =
      link && fileOf(link) && resolvePath(fileOf(link), path.join(docs, "today/plan.md").replaceAll("\\", "/")),
    isDocs = /\.md$/i.test(file ?? "") && picturesOf(docs, file).all.some(({ on }) => on && on === line?.picture?.src);
  return isDocs ? null : (line?.picture ?? null);
}
// The cards somebody wrote for the page, under "Better now", or null for none, and then the page takes the day's own biggest. A line's first sentence is its
// title and the rest is what you can do. `id` is the line of the day it's about, by its request's number or by its words, which gives it its hour on the chart.
export function betterOf(text, { day, asks, docs }) {
  const lines = day.groups.flatMap(({ lines }) => lines).filter(({ kind }) => kind === "live"),
    cards = linesUnder(text, BETTER).map((line) => {
      const { says: words, number, link, picture } = planStep(line),
        { title, rest } = headlineOf(words),
        its =
          (number && asks.find((ask) => ask.number === number)) ||
          lines.find((one) => link && one.link === link) ||
          aboutOf(words, lines),
        shows = pictureIn({ says: words, link, picture }, docs) ?? (picture ? null : ofLine(its, link, docs));
      return {
        title: title.replace(/\.$/, ""),
        ...(rest && { says: rest }),
        ...(link && { link }),
        ...(its && { id: its.id }),
        ...(shows && { picture: shows }),
      };
    });
  return cards.length ? cards : null;
}

// Says that it's your turn, as "wait for your pick" does.
const ASKS =
  /\bwait(?:s|ing)?\b|\bneeds? (?:you|your)\b|\byour (?:pick|answer|yes|say|call|turn|choice|look)\b|\b(?:to|you) (?:pick|choose|decide|answer)\b/i;
// Of "While you were away" in the page: when that was, and which of its lines are `over`. Its words are read from the page itself. `isSettled(file)` is
// whether all a doc asked has been answered since the part was written.
export function awayOf(text, away, docs, isSettled = (_file) => false) {
  const lines = linesUnder(text, AWAY),
    on = path.join(docs, "today/plan.md").replaceAll("\\", "/"),
    over = lines.flatMap(({ says, link }, i) => {
      const file = link && ASKS.test(says) && fileOf(link) && resolvePath(fileOf(link), on);
      return file && isSettled(file) ? [i] : [];
    });
  return lines.length ? { ...away, ...(over.length && { over }) } : null;
}

// A request number is the only safe match. Two steps can be for the same doc, agent or change.
function planFor(before, asks, docs, weeksAgo, older) {
  const written = (before?.steps ?? (before?.next ? [before.next] : [])).map(planStep),
    byNumber = new Map(asks.map((ask) => [ask.number, ask]));
  if (written.some(({ number }) => number && !byNumber.has(number))) {
    for (const ask of older()) if (!byNumber.has(ask.number)) byNumber.set(ask.number, ask);
  }
  const items = written.flatMap(({ says, link, number }) => {
    const ask = byNumber.get(number);
    if (weeksAgo && !ASK_OPEN.includes(ask?.stands)) return [];
    if (["dropped", "not-doing"].includes(ask?.stands)) return [];
    if (!ask) return [{ says, link, number, stands: number ? "unknown" : "planned" }];
    const done = !ASK_OPEN.includes(ask.stands),
      story = { asks: [ask], entries: [], by: ask.by },
      picture = done && pictureOf(story, docs);
    return [
      {
        number,
        says: done && standsAlone(headlineOf(ask.more).title) ? ask.more : says,
        stands: ask.stands,
        by: !done ? ask.by : undefined,
        ...(ask.stands === "needs-you" && {
          questions: ask.questions,
          links: ask.links.filter((link) => /\.md(?:#|$)/i.test(link)),
        }),
        link: link || linkOf(story, docs),
        ...(picture && { picture }),
      },
    ];
  });
  if (items.length) return { goal: weeksAgo ? undefined : before.goal, items };
  // A question already has a place in the Inbox. Don't put it in the next steps too.
  const open = asks
    .filter(({ stands }) => stands === "working" || stands === "next")
    .sort((a, b) => ASK_OPEN.indexOf(a.stands) - ASK_OPEN.indexOf(b.stands) || b.went - a.went);
  if (!open.length) return null;
  return {
    goal: "Open requests",
    items: open.slice(0, 3).map((ask) => ({
      number: ask.number,
      says: ask.title,
      by: ask.by,
      stands: ask.stands,
      link: linkOf({ asks: [ask], entries: [] }, docs),
    })),
  };
}

// What a page that's over leaves for the next day's: which day it was, its headline, its first picture, and what HQ would do the day after.
export function beforeFrom(text, front, day, headline) {
  // Opening the app and an agent working through a weekend both write pages. Neither means you were there.
  const { goal, steps } = tomorrowIn(text),
    [next] = steps,
    lead = front?.stories.find(({ picture }) => seenOf(picture, true)),
    title = headline ?? front?.stories[0]?.title ?? front?.working?.[0]?.title;
  if (!next && front?.here === false && front.before) return front.before;
  if (!title && !next) return front?.before ?? null;
  return {
    day,
    ...(title && { title }),
    ...(lead && { picture: seenOf(lead.picture, true) }),
    ...(next && { next }),
    ...(goal && { goal }),
    ...(steps.length > 1 && { steps }),
  };
}
