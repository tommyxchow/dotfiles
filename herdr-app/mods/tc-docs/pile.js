// The docs that need you, as one pile you go through with Next. Only those that asked today or yesterday are in it, as in
// the sidebar's Inbox. An agent that stopped to wait for you comes first, then one that still works, and last a doc no
// agent waits on any more, each with the one that has waited longest first.

import { machines } from "herdr";
import { terminals } from "./shared/one-read.js";
import { asker } from "./answers.js";
import { needsYou } from "./docs.js";
import { askedAt } from "./shared/doc-answers.js";
import { sessionFinder } from "./shared/doc-session.js";
import { asksNow } from "./shared/docs-page.js";
import { daysAgo, clock } from "./shared/format.js";
import { isLimited, shownStatus } from "./shared/waiting.js";
import { called } from "./shared/session-name.js";
import { state } from "./store.js";

const RANK = { stopped: 0, working: 1, closed: 2 };
const SAYS = { stopped: "is stopped", working: "is still working", closed: "has closed" };

const isStarting = () => machines().some((m) => m.name === null && m.layout !== "ready");

// How the agent a doc waits for is doing, as { name, is }: "stopped", "working" or "closed", and null where nobody knows
// whose doc it is. While Herdr is starting it has no sessions yet, and none has closed for that, so then `is` is undefined.
export function agentOf(doc, sessions, all = terminals(), starting = isStarting()) {
  const { address, name: own } = asker(doc, sessions, all),
    name = called(own, address),
    at = address && all.find((one) => one.address === address);
  if (at)
    return { name, is: ["working", "waiting"].includes(shownStatus(at)) && !isLimited(at) ? "working" : "stopped" };
  if (starting) return { name: null, is: undefined };
  return { name, is: name ? "closed" : null };
}

export const inPile = (doc, kept = state()) => needsYou(doc, kept) && asksNow(askedAt(doc));

// Each is { doc, name, is, asked }. Herdr copies its lists each time they're asked for, so all the docs share one.
export function pileOf(docs, sessions, kept = state()) {
  const all = terminals(),
    starting = isStarting(),
    found = sessions ?? sessionFinder();
  return docs
    .filter((doc) => inPile(doc, kept))
    .map((doc) => ({ doc, asked: askedAt(doc), ...agentOf(doc, found, all, starting) }))
    .sort((a, b) => (RANK[a.is] ?? 2) - (RANK[b.is] ?? 2) || a.asked - b.asked || (a.doc.key < b.doc.key ? -1 : 1));
}

// The rest of a row's line after the session's name, or all of it for one with none.
export function whyOf({ name, is, asked }) {
  const when = `asked ${daysAgo(asked, Date.now()) > 0 ? "yesterday" : `at ${clock(asked)}`}`;
  return name ? `${SAYS[is]}, ${when}` : `A${when.slice(1)}`;
}

// The one to go to from the doc with this key: first through the open docs that are in the pile, `tabs`, left to right and
// round, since you see where that lands, and then the rest, from this doc on in the pile. The first you haven't passed, and once
// you've passed them all, simply the first. `passed` has when each one you passed had asked, so one that asks something new since
// counts again. `back` is a skipped one from before this doc in the row it's in. One that's `answered`, and only has to be sent, comes after
// all the others. `fresh` says whether it's neither. Null with nowhere to go.
export function nextIn(pile, key, passed, tabs = [], answered = (_doc) => false) {
  const from = (list, here) => {
    const at = list.indexOf(here);
    return [...list.slice(at + 1), ...list.slice(0, Math.max(at, 0))];
  };
  const keys = pile.map(({ doc }) => doc.key),
    row = from(tabs, key).filter((one) => keys.includes(one)),
    order = [...row, ...from(keys, key).filter((one) => !tabs.includes(one))].map((one) => pile[keys.indexOf(one)]);
  const skipped = (one) => passed.get(one.doc.key) === one.asked,
    open = order.filter((one) => !answered(one.doc)),
    fresh = open.find((one) => !skipped(one)),
    next = fresh ?? open[0] ?? order[0];
  if (!next) return null;
  const within = row.includes(next.doc.key) ? tabs : keys;
  return {
    doc: next.doc,
    fresh: Boolean(fresh),
    answered: !open.length,
    back: skipped(next) && within.indexOf(next.doc.key) < within.indexOf(key),
  };
}
