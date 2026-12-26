// Your requests as cards on a board (board-view.js): the same requests as the list has, under where each stands. What a card does and all it says
// once it's open are the list's own (asked-one.js), so the two can't drift apart.
//
// To change it: COLUMNS is which columns there are, in their order.

import { running } from "./shared/activity-view.js";
import { SETTLES } from "./shared/asked-settled.js";
import { isHq } from "./shared/hq.js";
import { mayOpen, missedSays } from "./shared/request-do.js";
import { PICTURE } from "./shared/request-links.js";
import { dressedAs, namesOf, wornIn } from "./shared/who.js";
import { openActivity } from "./shared/docs-open.js";
import { entryMenu } from "./shared/activity-view.js";
import { putOut } from "./shared/motion.js";
import { landedOf } from "./asked-landed.js";
import { atWorkIn, hasStep, knownIn, needsName, oneOf, placeIn, standsNow } from "./asked-one.js";

// What's still to do first, then what today came to, and at the far end the two you seldom need. What finished while you were away has no column
// of its own as it has in the list: it's on top of the one it's in, with the dot of what's new.
const COLUMNS = [
  { id: "needs-you", name: "Needs you", mark: "needs" }, // By `needsName`.
  { id: "working", name: "Being worked on", mark: "working" },
  { id: "waits", name: "Waiting their turn", mark: null },
  { id: "next", name: "Not started", mark: null },
  // With what went live that nobody asked for. Only the newest few: forty cards tell nobody what a day came to, and Activity has them all.
  {
    id: "today",
    name: "Finished today",
    mark: "done",
    most: 7,
    all: { says: "See all in Activity", go: () => openActivity() },
  },
  { id: "later", name: "Waits for a date", mark: null },
  { id: "earlier", name: "Finished earlier", mark: "done" },
];
// How the session on one stands when it isn't at work: it can wait for you with its request still being worked on.
function stuckOf(view, name) {
  const { state } = view.crew?.all.find((agent) => agent.name === name) ?? {};
  return state === "blocked" || state === "waiting" ? state : null;
}
// Whether a session is on it. HQ keeps this list, so its name on a card says nothing.
const byOne = ({ by }) => Boolean(by) && by.toLowerCase() !== "hq";
const ENDED = new Set(["today", "earlier"]);
export const REQUESTS = "requests";

// `asks` are those the page shows, as they were when the pointer came onto the board.
export function requestsAs(view, name) {
  const { looked, list } = view,
    asks = list.settled.over(view.held.asks ?? view.requests, view.requests, () => false),
    by = new Map(asks.map((ask) => [String(ask.number), ask])),
    now = Date.now(),
    atWork = atWorkIn(view),
    news = (ask) => Number(looked.isNews(ask)),
    late = (a, b) => b.when - a.when;
  // The card itself closes up as it goes (board-view.js), so nothing has to be started.
  list.settled.look(view.cx, () => () => {});
  const sessions = running(),
    under = new Map(COLUMNS.map(({ id }) => [id, []]));
  for (const ask of asks) {
    const state = placeIn(ask, atWork, now);
    under.get(state).push({
      id: String(ask.number),
      title: ask.title,
      state,
      person: byOne(ask) ? ask.by : null,
      priority: null,
      kind: null,
      when: ask.at,
      // One that needs you, or did, opens only what's safe to, as in the list.
      link:
        ask.links.find((link) => !PICTURE.test(link) && (mayOpen(link) || !(ask.did || ask.stands === "needs-you"))) ??
        null,
      picture: ask.links.find((link) => PICTURE.test(link)) ?? null,
      note: missedSays(ask) || (state === "today" && ask.stands === "answered" ? "Answered" : null),
      isNews: news(ask),
      isOver: Boolean(ask.settled),
      hasStep: state === "needs-you" && !ask.settled && hasStep(ask, sessions),
    });
  }
  const landed = new Map();
  for (const { ship, id, title, at } of asks.length ? landedOf(view) : []) {
    landed.set(id, ship);
    under.get("today").push({
      id,
      title,
      state: "today",
      person: null, // Quieter than what you asked for: only what it is, and when.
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
    return [...some.sort(late), ...(ENDED.has(state) ? rest.sort(late) : rest)];
  });
  const known = knownIn(view.docs),
    factsOf = (ask) => standsNow(ask, view, sessions);
  return {
    id: REQUESTS,
    of: `${REQUESTS} ${view.scope}`, // Another project's columns aren't this one's.
    name,
    columns: COLUMNS.map((one) => (one.id === "needs-you" ? { ...one, name: needsName(view.needs) } : one)),
    cards,
    // A card at the top of Home says those that need you, and what's long over isn't missed, nor one that waits for a session.
    ends: ["earlier", "waits", ...(view.needs?.carded?.length ? ["needs-you"] : [])],
    says(card) {
      if (landed.has(card.id)) return {};
      const ask = by.get(card.id),
        { isNew, isAway, check, its, has, waits } = factsOf(ask),
        address = its?.address ?? null,
        isOne = byOne(ask) && !isHq(its),
        { lead, quiet } = isOne ? namesOf(ask.by, address) : { lead: null, quiet: null };
      return {
        open: !ask.settled && list.open.has(ask.number),
        isNew,
        gone: ask.settled ? SETTLES[ask.settled] : null,
        note: isAway ? "Put away" : check || waits ? has : card.note,
        person: lead,
        app: isOne
          ? (dressedAs(its?.program, address) ?? wornIn(view.log.apps?.names.get(ask.by.toLowerCase()), ask.by) ?? null)
          : null,
        state: isOne && ask.stands === "working" ? stuckOf(view, ask.by) : null,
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
      const ask = by.get(card.id),
        one = oneOf(ask, {
          t,
          whole: t,
          view,
          words,
          facts: { ...factsOf(ask), isWhole: false }, // Who has it and in which project is said whole once it's open.
          sessions,
          known,
          folds: () => () => {},
          paged: Boolean(view.onPage),
          card: true,
        });
      return {
        id: one.id,
        menu: one.settles,
        press: one.press,
        undo: (cx) => (view.onPage ? view.onPage((cx) => list.settled.undo(ask, cx)) : list.settled.undo(ask, cx)),
        inside: () => [...one.todoLines(), ...one.inside()],
        main: () => (one.does.length ? one.main() : null),
        rest: card.state === "needs-you" ? one.under : null,
      };
    },
  };
}
