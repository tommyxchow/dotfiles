// Your requests as cards on a board (board-view.js): the same requests as the list has, under where each stands. What a card does and all it says
// once it's open are the list's own (asked-one.js), so the two can't drift apart.
//
// To change it: GROUPS in asked-one.js is which columns there are, and AS their order here and how each is marked.

import { inOrder, unanswered, waitsFor } from "./shared/activity.js";
import { endOf } from "./shared/cloud-row.js";
import { duration } from "./shared/format.js";
import { isHq } from "./shared/hq.js";
import { EVERYDAY } from "./shared/lanes.js";
import { projectIn } from "./shared/projects.js";
import { isPutAway, isStarted, mayOpen, missedSays } from "./shared/request-do.js";
import { PICTURE, resultIn } from "./shared/request-pictures.js";
import { whereIn } from "./shared/steps-view.js";
import { plainly } from "./shared/titles.js";
import { openActivity } from "./shared/docs-open.js";
import { entryMenu } from "./shared/activity-view.js";
import { putOut } from "./shared/motion.js";
import { landedOf } from "./asked-landed.js";
import { stepMs } from "./home-table.js";
import {
  GROUPS,
  atWorkIn,
  fromDay,
  groupOf,
  hasStep,
  isWritten,
  knownIn,
  needsName,
  oneOf,
  placeIn,
  standsNow,
  waitingFor,
} from "./asked-one.js";

// A column for each place one can stand: the list's groups by the same names (GROUPS in asked-one.js), with what each is marked as (MARKS in board-view.js). They stand in
// the order work goes, from left to right, where the list has what needs you on top.
// What finished while you were away is on top of its column, with the dot of what's new.
const AS = {
  next: { mark: "next" },
  working: { mark: "working" },
  waiting: { mark: "waiting" },
  "needs-you": { mark: "needs" },
  // With what went live that nobody asked for. Forty cards tell nobody what a day came to, so the board is no taller for them than for the newest few.
  finished: { mark: "done", most: 7 },
};
const COLUMNS = Object.entries(AS).map(([id, as]) => {
  const { name, besides } = GROUPS.find((group) => group.id === id);
  return { id, name, besides, ...as };
});
// What a heading of the list says at its end.
function asideOf({ id, besides }, cards) {
  const many = cards.filter(({ state, isOver, after, waits }) => state === id && !isOver && !waits && after > 0).length;
  return besides && many ? besides(many) : null;
}
// Whether a session is on it. HQ keeps this list, so its name on a card says nothing.
const byOne = ({ by }) => Boolean(by) && by.toLowerCase() !== "hq";
export const REQUESTS = "requests";
// The part named by `activity ask --on` (shared/changed-parts.js), otherwise the project Home already found.
const LABELS = new Map([
  ["inbox", "Inbox"],
  ["spaces", "Sidebar"],
  ["agents", "Sidebar"],
  ["agents-page", "Agents"],
  ["docs", "Docs"],
  ["activity", "Activity"],
  ["home", "Home"],
]);
const projectLabel = (project) => (project?.toLowerCase() === "dotfiles" ? "Setup" : plainly(project) || EVERYDAY);
// What a card has of its request alone. Most of a few hundred are over and never change again, so each is made once and holds until the log
// has another in its place: making them all took half of what the board needs for a draw (2026-12-26).
const plain = new WeakMap();
function plainOf(ask) {
  if (!plain.has(ask))
    plain.set(ask, {
      id: String(ask.number),
      title: ask.title,
      person: null, // The open request names its session.
      number: null,
      priority: null,
      showKind: true,
      kind: ask.on?.startsWith("home-") ? "Home" : LABELS.get(ask.on),
      when: ask.at,
      // One that needs you, or did, opens only what's safe to, as in the list.
      link:
        ask.links.find((link) => !PICTURE.test(link) && (mayOpen(link) || !(ask.did || ask.stands === "needs-you"))) ??
        null,
      picture: resultIn(ask.links),
      isOver: Boolean(ask.settled),
    });
  return plain.get(ask);
}
// Only a real step has a duration, never the age of the request or turn.
function stepOf(agent, row, now) {
  const { steps, state } = row ? endOf(row) : (agent ?? {});
  if (!steps?.length) return null;
  const step = whereIn(steps, state);
  if (!step?.isOn) return step?.name ?? null;
  const since = row?.note?.since,
    spent = since ? now - since : stepMs(agent?.time);
  return spent !== null && spent >= 60_000 ? `${step.name} · ${duration(spent)}` : step.name;
}

// `asks` are those the page shows, as they were when the pointer came onto the board.
export function requestsAs(view, name, cx) {
  const { looked, list, notes, board } = view,
    asks = list.settled.ordered(
      list.settled.over(view.held.asks ?? view.requests, view.requests, () => false),
      view.requests,
      view.log.answers,
    ),
    by = new Map(asks.map((ask) => [String(ask.number), ask])),
    now = Date.now(),
    atWork = atWorkIn(view),
    news = (ask) => Number(looked.isNews(ask)),
    late = (a, b) => b.when - a.when;
  // One you settled is as it was till its card has closed up, and shut where it stands from then on. Taken back, it goes on as it was.
  for (const [id, was] of board.left) {
    const its = by.get(id);
    if (its?.settled) continue;
    if (its && its.stands === was.ask.stands && its.at === was.ask.at && !isPutAway(its)) board.left.delete(id);
    else if (!was.isShut) list.turn(was.ask.number, false);
    was.isShut = true;
  }
  for (const [id, ask] of by)
    if (ask.settled) board.left.set(id, { ask: { ...ask, leaves: true }, open: list.open.has(ask.number) });
  notes.look(
    asks.filter((ask) => isWritten(ask, list)),
    cx,
  );
  // The card itself closes up as it goes (board-view.js), so nothing has to be started.
  list.settled.look(view.cx, () => () => {});
  const { sessions } = atWork,
    states = new Map(), // By its number, as on its card.
    under = new Map(COLUMNS.map(({ id }) => [id, []]));
  for (const ask of asks) {
    const place = placeIn(ask, atWork, now),
      state = groupOf(place);
    states.set(String(ask.number), state);
    under.get(state).push({
      ...plainOf(ask),
      state,
      canMove: place === "next" && !ask.settled && !unanswered(ask, view.log.answers).length,
      mark: state === "working" ? "working" : null,
      from: place === "later" ? fromDay(ask, now) : null,
      note: missedSays(ask) || (ask.stands === "answered" ? "Answered" : null),
      isNews: news(ask),
      waits: place === "waits" || place === "pausing" || state === "waiting",
      // In a column of two kinds, those that move or can be begun are over the rest, and those with a date go by it.
      // What waits for you by itself is over what only waits because its session stopped on a question.
      after: place === "waits" || place === "blocked" ? 1 : place === "later" ? (waitsFor(ask, now) ?? 1) : 0,
      hasStep: place === "needs-you" && hasStep(ask, sessions),
    });
  }
  const landed = new Map();
  for (const { ship, id, title, at } of landedOf(view)) {
    landed.set(id, ship);
    under.get("finished").push({
      id,
      title,
      state: "finished",
      person: null,
      number: null,
      priority: null,
      showKind: true,
      kind: projectLabel(projectIn(ship)),
      when: at,
      link: null,
      picture: null,
      note: null,
    });
  }
  // What's new to you is on top, and what's over goes by when.
  const cards = [...under].flatMap(([state, all]) => {
    const [some, rest] = [all.filter((card) => card.isNews), all.filter((card) => !card.isNews)];
    if (state === "finished") return [...some.sort(late), ...rest.sort(late)];
    // The one that has stood there longest is first, as on the list, and what isn't begun stays in the order it was asked in.
    if (state !== "next") rest.sort((a, b) => a.when - b.when);
    return [...some.sort(late), ...rest].sort(
      (a, b) => a.after - b.after || (state === "next" && !a.after ? inOrder(by.get(a.id), by.get(b.id)) : 0),
    );
  });
  const known = knownIn(view.docs),
    hq = sessions.hq?.address ?? null,
    factsOf = (ask) => standsNow(ask, view, sessions, placeIn(ask, atWork, now), atWork.checks),
    // The request of a card, and whether it's open: as it was, on one that's closing up where it stood.
    itsOf = ({ id, state }) =>
      (states.get(id) === state ? null : board.left.get(id)) ?? {
        ask: by.get(id),
        open: list.open.has(by.get(id)?.number),
      };
  return {
    id: REQUESTS,
    of: `${REQUESTS} ${view.scope}`, // Another project's columns aren't this one's.
    name,
    columns: COLUMNS.map((one) => ({
      ...one,
      name: one.id === "needs-you" ? needsName(view.needs) : one.name,
      aside: asideOf(one, cards),
    })),
    cards,
    ends: view.needs?.carded?.length ? ["waiting", "needs-you"] : ["waiting"],
    isOpen: (card) => itsOf(card).open,
    opened: [...list.open].map(String),
    has: ({ id }) => by.has(id) || board.left.has(id),
    says(card) {
      if (landed.has(card.id)) return {};
      const { ask, open } = itsOf(card),
        { isNew, isAway, check, its, agent, row, has, waits, place, project } = factsOf(ask),
        address = its?.address ?? null,
        isYours = place === "needs-you",
        isOne = byOne(ask) && check?.who !== "HQ" && !isHq(its);
      return {
        open,
        toldWhen: true, // Open, the lines over its two parts say when.
        startsNext: ask.startsNext,
        isNew,
        gone: ask.settled ? ask.says : null,
        draft: notes.wordsOf(ask), // Shut, it says that there's one.
        note: isAway ? "Put away" : check || waits ? has : card.note,
        kind: card.kind ?? projectLabel(project),
        // For what its button says and where that goes, which the column is drawn again for (board-view.js, `lookIn`).
        started: isStarted(ask),
        address,
        hq: isYours && !its ? hq : null,
        opens: isYours ? ask.links.map((link) => known(link).name) : null,
        copied: isYours && list.copied?.startsWith(`${ask.number} `) ? list.copied : null,
        // Its column's name has the red dot, so a card only does while it's held in another.
        state: place === "blocked" ? (card.state === "needs-you" ? null : "blocked") : card.waits ? "waiting" : null,
        from: waitingFor(place) ?? card.from,
        step:
          isOne && (card.state === "working" || place === "blocked" || place === "waiting")
            ? stepOf(agent, row, now)
            : null,
      };
    },
    does(card, { t, words }) {
      const ship = landed.get(card.id);
      if (ship)
        return {
          id: `landed-${ship.id}`,
          press: () => openActivity(`shipped/${ship.id}`),
          wears: entryMenu(ship, (cx) => putOut(t, cx)),
        };
      const { ask, open } = itsOf(card),
        one = oneOf(ask, {
          t,
          whole: t,
          view,
          words,
          facts: { ...factsOf(ask), canMove: card.canMove },
          sessions,
          known,
          folds: () => () => {},
          paged: Boolean(view.onPage),
          card: true,
          open,
        });
      return {
        id: one.id,
        menu: one.inMenu,
        press: one.press,
        move: card.canMove ? one.next : null,
        inside: () => [...one.over(), ...one.todoLines(), ...one.inside()],
        main: () => (one.does.length ? one.main() : null),
        behind: one.behind,
        rest: ask.stands === "needs-you" && card.state === "needs-you" ? one.under : null,
      };
    },
  };
}
