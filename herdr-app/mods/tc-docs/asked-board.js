// Your requests as cards on a board (board-view.js): the same requests as the list has, under where each stands. What a card does and all it says
// once it's open are the list's own (asked-one.js), so the two can't drift apart.
//
// To change it: GROUPS in asked-one.js is which columns there are, and AS their order here and how each is marked.

import { waitsFor } from "./shared/activity.js";
import { running } from "./shared/asked-now.js";
import { isHq } from "./shared/hq.js";
import { isPutAway, isStarted, mayOpen, missedSays } from "./shared/request-do.js";
import { PICTURE, resultIn } from "./shared/request-pictures.js";
import { whereIn } from "./shared/steps-view.js";
import { dressedAs, namesOf, wornIn } from "./shared/who.js";
import { openActivity } from "./shared/docs-open.js";
import { entryMenu } from "./shared/activity-view.js";
import { putOut } from "./shared/motion.js";
import { landedOf } from "./asked-landed.js";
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
  stuckOf,
} from "./asked-one.js";

// A column for each place one can stand: the list's groups by the same names (GROUPS in asked-one.js), with what each is marked as (MARKS in board-view.js). They stand in
// the order work goes, from left to right, where the list has what needs you on top.
// What finished while you were away is on top of its column, with the dot of what's new.
const AS = {
  next: { mark: "next" },
  working: { mark: "working" },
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
  const many = cards.filter(({ state, isOver, after }) => state === id && !isOver && after > 0).length;
  return besides && many ? besides(many) : null;
}
// Whether a session is on it. HQ keeps this list, so its name on a card says nothing.
const byOne = ({ by }) => Boolean(by) && by.toLowerCase() !== "hq";
export const REQUESTS = "requests";
// What a card has of its request alone. Most of a few hundred are over and never change again, so each is made once and holds until the log
// has another in its place: making them all took half of what the board needs for a draw (2026-12-26).
const plain = new WeakMap();
function plainOf(ask) {
  if (!plain.has(ask))
    plain.set(ask, {
      id: String(ask.number),
      title: ask.title,
      person: byOne(ask) ? ask.by : null,
      number: null,
      priority: null,
      kind: null,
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
// The step its session is at, as the steps themselves say it (shared/steps.js), or null with no session or no step known.
function stepOf(view, name) {
  const { steps, state } = view.crew?.all.find((agent) => agent.name === name) ?? {};
  return steps?.some(({ at }) => at === "now") ? (whereIn(steps, state)?.name ?? null) : null;
}

// `asks` are those the page shows, as they were when the pointer came onto the board.
export function requestsAs(view, name, cx) {
  const { looked, list, notes, board } = view,
    asks = list.settled.over(view.held.asks ?? view.requests, view.requests, () => false),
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
  const sessions = running(),
    states = new Map(), // By its number, as on its card.
    under = new Map(COLUMNS.map(({ id }) => [id, []]));
  for (const ask of asks) {
    const place = placeIn(ask, atWork, now),
      state = groupOf(place);
    states.set(String(ask.number), state);
    under.get(state).push({
      ...plainOf(ask),
      state,
      from: place === "later" ? fromDay(ask, now) : null,
      note: missedSays(ask) || (place === "waits" ? "Waiting its turn" : ask.stands === "answered" ? "Answered" : null),
      isNews: news(ask),
      waits: place === "waits",
      // In a column of two kinds, those that move or can be begun are over the rest, and those with a date go by it.
      after: place === "waits" ? 1 : place === "later" ? (waitsFor(ask, now) ?? 1) : 0,
      hasStep: state === "needs-you" && hasStep(ask, sessions),
    });
  }
  const landed = new Map();
  for (const { ship, id, title, at } of landedOf(view)) {
    landed.set(id, ship);
    under.get("finished").push({
      id,
      title,
      state: "finished",
      person: null, // Quieter than what you asked for: only what it is, and when.
      number: null,
      priority: null,
      kind: null,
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
    return [...some.sort(late), ...rest].sort((a, b) => a.after - b.after);
  });
  const known = knownIn(view.docs),
    hq = [...sessions.values()].find((one) => isHq(one))?.address ?? null,
    factsOf = (ask) => standsNow(ask, view, sessions),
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
    ends: view.needs?.carded?.length ? ["needs-you"] : [], // A card at the top of Home says those.
    isOpen: (card) => itsOf(card).open,
    opened: [...list.open].map(String),
    has: ({ id }) => by.has(id) || board.left.has(id),
    says(card) {
      if (landed.has(card.id)) return {};
      const { ask, open } = itsOf(card),
        { isNew, isAway, check, its, has, waits } = factsOf(ask),
        address = its?.address ?? null,
        isYours = card.state === "needs-you",
        isOne = byOne(ask) && !isHq(its),
        { lead, quiet } = isOne ? namesOf(ask.by, address) : { lead: null, quiet: null };
      return {
        open,
        toldWhen: true, // Open, the lines over its two parts say when.
        isNew,
        gone: ask.settled ? ask.says : null,
        draft: notes.wordsOf(ask), // Shut, it says that there's one.
        note: isAway ? "Put away" : check || waits ? has : card.note,
        person: lead,
        app: isOne
          ? (dressedAs(its?.program, address) ?? wornIn(view.log.apps?.names.get(ask.by.toLowerCase()), ask.by) ?? null)
          : null,
        // For what its button says and where that goes, which the column is drawn again for (board-view.js, `lookIn`).
        started: isStarted(ask),
        address,
        hq: isYours && !its ? hq : null,
        opens: isYours ? ask.links.map((link) => known(link).name) : null,
        copied: isYours && list.copied?.startsWith(`${ask.number} `) ? list.copied : null,
        // One that waits its turn has its mark here, as its row in the list has.
        state: (isOne && ask.stands === "working" ? stuckOf(view, ask.by) : null) ?? (card.waits ? "waiting" : null),
        // One that waits its turn isn't what its session is at, unless that waits for you.
        step: isOne && card.state === "working" && (!card.waits || stuckOf(view, ask.by)) ? stepOf(view, ask.by) : null,
        quiet,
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
          facts: { ...factsOf(ask), isTurn: card.waits },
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
        inside: () => [...one.over(), ...one.todoLines(), ...one.inside()],
        main: () => (one.does.length ? one.main() : null),
        behind: one.behind,
        rest: card.state === "needs-you" ? one.under : null,
      };
    },
  };
}
