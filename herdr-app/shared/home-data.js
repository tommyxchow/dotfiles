// What the Home and Agents pages (tc-docs) read from the sidebar (tc-side) through `homeData`, so both say the
// same of an agent and one look at Git and GitHub serves both. Plain data, with no colors: a page takes those
// from the theme it draws in.

import { told } from "./tell.js";
import { shared } from "./one-read.js";

// Both have `at`, when the sidebar last said so. While a Home is on screen it says it again each minute, so one older than this is from a
// sidebar that stopped, like one hidden since Herdr started.
export { STALE_MS } from "./request-owners.js";
// The last the sidebar said under `key` below: as it told it (tell.js), or from before Herdr last started, as shared state has it.
export const homeData = (key) => told(key) ?? shared(key) ?? null;

// { at, agents, loose, reviews, listed, cloud }, worst first. `cloud` are the sessions that run in the cloud, as the sidebar lists them (cloud-row.js), each with how it `stands`. `reviews` are teammates' pull requests that wait for you, as review-card.js takes them, and
// `listed` the ids of those and of `loose` that the sidebar has in sight while it's open. Each agent is { address, name, app, state, since, says, task, steps, wrong },
// where `state` is one of those in work-states.js, "done" for a finished turn nobody has looked at, or "idle", `group` the heading it stands under in the sidebar and on the Agents page (`GROUPS` there), `app` is { icon, tint }, `since` when it came to
// that state, `task` what it's on, `said` its last words, and `steps` the five (steps.js), or null while nothing is known of its work. HQ
// isn't one of them: it has no work of its own. An agent also has what its card needs (tc-docs/home-cards.js): `folder` it runs in, `born`
// when it started, `holds` what it has in hand in a few words each, like "+20 −11 in 2 commits to push", `plan` its plan file, `doc` that as its card has it (agent-card.js), `run` the page of a CI run or pull request still going or failed (`going` while it is), and `model`,
// `context`, `work` and `did` as shared/agent-card.js's `drawn` takes them. `finished` is the last thing it finished since it started, { title, at, kind }, or null, with `kind` "shipped" or "read", a doc. `loose` is work none of these agents has, a helper's too: { id, name, number, icon, hue, state, says, counts, url, address, by }, where `counts` are the lines one not committed has and `by` names the sessions it could be from, like a helper or the agents sharing a folder (work-rows.js).
export const WORK = "tc.home.work";
// What of an agent only the card that opens on it has, and the Agents page. Nearly every other piece of news is of one of these, and each had
// all of Home draw (2026-12-25). What one that asks you says and has in hand is on its card in the Inbox's list, so only one at work leaves those
// out: Home's own cards draw what that one says by themselves (`followCard` in home-page.js).
const OPENED = new Set(["group", "context", "time", "stepBegan", "worked", "quiet", "model", "did", "said"]),
  IN_HAND = new Set(["holds", "work", "says"]);
const isAtWork = ({ state }) => state === "working";
// What the ones at work say now, as one string, and what gives an agent of an older list with that.
export const saysNow = (value) =>
  JSON.stringify(value?.agents?.filter(isAtWork).map(({ address, says }) => [address, says]) ?? []);
export function sayingNow(value) {
  const says = new Map(value?.agents?.filter(isAtWork).map((agent) => [agent.address, agent.says])),
    made = new Map(); // One copy of each, since a page takes two for two agents.
  return (agent) => {
    if (!isAtWork(agent) || !says.has(agent.address) || says.get(agent.address) === agent.says) return agent;
    if (!made.has(agent)) made.set(agent, { ...agent, says: says.get(agent.address) });
    return made.get(agent);
  };
}
export const onHome = (value) =>
  value && {
    ...value,
    // When one was last seen is only on its card, and each look at them has another.
    cloud: value.cloud?.map(({ seen: _seen, ...row }) => row),
    agents: value.agents?.map((agent) =>
      Object.fromEntries(
        Object.entries(agent).filter(([name]) => !OPENED.has(name) && !(isAtWork(agent) && IN_HAND.has(name))),
      ),
    ),
  };

// An agent that came to rest this long after what it finished last did something else since. Its CI takes less.
const LATER_MS = 20 * 60_000;
export const laterThan = ({ since }, finished) => Boolean(finished && since) && since - finished.at > LATER_MS;

// The agents of WORK that stopped on a prompt, alone and always told (tell.js), so the Inbox's card on one says as much as the agents list's.
export const STOPPED = "tc.side.stopped";

// Whether the pointer rests on an agent's tab, and every agent as WORK has it, shared only while such a card is wanted, so
// a tab's card says as much as the row's. All of them, since from one tab to the next the card is up at once.
export const TAB_ASKS = "tc.tabs.asks";
export const TAB_AGENTS = "tc.side.tab-agents";

// { at, open, requests, older, went, quiet, items }: what waits on the person, as the Inbox lists it. `requests` has a
// { project } for each of Your requests that needs them and that none of `items` is about, and `older` is how many docs have
// waited since before yesterday, and `quiet` is { kind, says } when nothing does (Inbox's own words). `went` has the
// ids of the questions and agents that were dealt with, since one that only left `items` may have been taken back. Each item is
// { id, kind, title, from, doc, at, path, question, pick, why, address }, with `kind` one of agent, question and doc, `pick`
// the choice a question recommends and `why` its reason. One with choices has `answer` too, which its card on Home is answered with:
// { options, picked, note, draft, ask, read, busy, to, at, app, failed }, where `options` are { letter, name, why, gives, recommended }, and none for one that
// only your own words answer, `to`, `at` and `app` who gets the answer, by name, address and program, `busy` while another one is on its way there, and `failed` why this one didn't go.
// `comments` is how many on its doc go along, and `ways` which, each as it says it now (`wayOf` in doc-comments.js), which a Send hands back.
// `draft` is the note as it was typed, and `ask` and `read` the question and its words as the sidebar knows them, which go back with what's typed.
// `heard` beside `items` is the `at` of the last such words it has kept, and `held` has the questions with some that still wait, each with the
// last moment before those (`heardOf`).
// One that's about a picture in its doc has `picture`, { file, index, at }, and in `pictures` one like it for each `letter` where every choice has its own.
export const NEEDS = "tc.home.needs";
// Up to when words typed for the question `id` are in the draft it's told with.
export const heardOf = (needs, id) => needs?.held?.[id] ?? needs?.heard;
// What was pressed on those cards, for the sidebar to take, which keeps and sends every answer: [{ id, name, letter, note, send, at, chat, ways }], or { id, show, at } to open
// that one in the Inbox. `letter` is the pick from now on, or null for none, `name` that choice's words, `note` your words as the card has them, and `chat` a promise of who a Send is
// for (`chatAt` in deliver.js).
export const HOME_ANSWERS = "tc.home.answers";
// tell.js hands the very same object to whichever sidebar takes it. Keep the card it came from only as
// long as that press: a doc can keep its key while its recipient, question or choices change.
export const homeCards = (globalThis[Symbol.for("tc.home.cards")] ??= new WeakMap());
// What an answer is to, and who gets it. That session's name isn't in it, nor the comments: either can be another with the answer untouched.
export const cardOf = ({ at, ask, read, options }) => JSON.stringify([at, ask?.path, ask?.title, read, options]);
// The sidebar's last known choice and the last pick on each version of the card.
// Another window may still be showing an older version under the same id.
export const homePicks = (globalThis[Symbol.for("tc.home.picks")] ??= new Map());
export function homePick(id) {
  if (!homePicks.has(id)) homePicks.set(id, { picked: undefined, last: new Map() });
  return homePicks.get(id);
}
// What's typed in a box there isn't one of these but written down (written-down.js), and both are taken in the order of their `at`. A page from before
// that, on 12/26, has them here, as { id, words, had, ask, read, at }.
// Or { id, aside, at } to set that question aside, or with `aside` false to take it back (at-rest.js).
// One with `late` was on a page that has gone on since, so it's taken however late, where a card has said by then that it didn't go.
// How long a card shows what was pressed before it goes back to what the sidebar says. The sidebar takes none that's nearly as old, so nothing
// goes once its card has said it didn't.
// A Send that a busy computer is slow to look at still goes, and its card says so meanwhile.
export const PRESS_SHOWS = 1500,
  PRESS_LASTS = 1200,
  SEND_SHOWS = 7000,
  SEND_LASTS = 6000;

// { at, asks }: every question the Inbox has, told while Docs is on screen, so Next goes past the docs with an answer
// and on to a question that's in none (tc-docs/onward.js). Each is { id, doc, key, path, number, title, to, pick, note, answered, sent, busy }, where `doc` and
// `key` find its answer in what's kept for that doc, and are null for one asked in no doc, whose answer is `pick` and `note`. `to` is who gets it, { name, address, app }.
export const TO_SEND = "tc.side.to-send";
// The panes with a question up on a page of its own (tc-docs/ask-page.js), as { [pane]: when it last said so }, which it does again each
// minute, so one that closed is soon forgotten (STALE_MS). The sidebar goes on sharing NEEDS for them.
export const ASKING = "tc.docs.asking";
