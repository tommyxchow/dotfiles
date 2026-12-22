// The docs that need you, as one pile you go through with Next. Only those that asked today or yesterday are in it, as in
// the sidebar's Inbox. An agent that stopped to wait for you comes first, then one that still works, and last a doc no
// agent waits on any more, each with the one that has waited longest first.

import { machines, terminals } from "herdr";
import { asker } from "./answers.js";
import { needsYou } from "./docs.js";
import { askedAt } from "./shared/doc-answers.js";
import { sessionFinder } from "./shared/doc-session.js";
import { asksNow } from "./shared/docs-page.js";
import { daysAgo, clock } from "./shared/format.js";
import { shownStatus } from "./shared/waiting.js";
import { state } from "./store.js";

const RANK = { stopped: 0, working: 1, closed: 2 };
const SAYS = { stopped: "is stopped", working: "is still working", closed: "has closed" };

const isStarting = () => machines().some((m) => m.name === null && m.layout !== "ready");

// How the agent a doc waits for is doing, as { name, is }: "stopped", "working" or "closed", and null where nobody knows
// whose doc it is. While Herdr is starting it has no sessions yet, and none has closed for that, so then `is` is undefined.
export function agentOf(doc, sessions, all = terminals(), starting = isStarting()) {
  const { address, name } = asker(doc, sessions, all), at = address && all.find((one) => one.address === address);
  if (at) return { name, is: ["working", "waiting"].includes(shownStatus(at)) ? "working" : "stopped" };
  if (starting) return { name: null, is: undefined };
  return { name, is: name ? "closed" : null };
}

export const inPile = (doc, kept = state()) => needsYou(doc, kept) && asksNow(askedAt(doc));

// Each is { doc, name, is, asked }. Herdr copies its lists each time they're asked for, so all the docs share one.
export function pileOf(docs, sessions) {
  const kept = state(), all = terminals(), starting = isStarting(), found = sessions ?? sessionFinder();
  return docs.filter((doc) => inPile(doc, kept)).map((doc) => ({ doc, asked: askedAt(doc), ...agentOf(doc, found, all, starting) })).sort((a, b) => (RANK[a.is] ?? 2) - (RANK[b.is] ?? 2) || a.asked - b.asked || (a.doc.key < b.doc.key ? -1 : 1));
}

// The rest of a row's line after the session's name, or all of it for one with none.
export function whyOf({ name, is, asked }) {
  const when = `asked ${daysAgo(asked, Date.now()) > 0 ? "yesterday" : `at ${clock(asked)}`}`;
  return name ? `${SAYS[is]}, ${when}` : `A${when.slice(1)}`;
}

// The one to go to from the doc with this key: the first after it that you haven't passed, and once you've passed them
// all, simply the one after it. A doc that isn't in the pile starts at the top. `passed` has when each one you passed had
// asked, so one that asks something new since counts again. `back` is a skipped one from before this doc in the pile. Null with nowhere to go.
export function nextIn(pile, key, passed) {
  const at = pile.findIndex(({ doc }) => doc.key === key), others = [...pile.slice(at + 1), ...pile.slice(0, Math.max(at, 0))];
  const skipped = (one) => passed.get(one.doc.key) === one.asked, next = others.find((one) => !skipped(one)) ?? others[0];
  return next ? { doc: next.doc, back: skipped(next) && pile.indexOf(next) < at } : null;
}
