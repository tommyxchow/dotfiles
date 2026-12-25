// The work no one agent has, like a pull request whose session has closed, as rows in the sidebar (tc-side) and on Home
// (tc-docs). What they're headed, whose they are and what a click on one does is here, so both say and do the same.

import { focused } from "herdr";
import { whoHas } from "./failures.js";
import { called } from "./hq.js";
import { computer } from "./leave.js";
import { openOut } from "./outward.js";

// In order. They never go by "agent", since under that they read as sessions that had closed. Each name is as short as it can be, and `says` is
// what the word leaves out, for its tooltip.
const GROUPS = [
  {
    id: "prs",
    name: "PRs",
    says: "Your open pull requests that aren't on an agent's row",
    has: ({ url, number }) => url && number,
  },
  { id: "pushes", name: "Failed", says: "Pushes that failed CI", has: ({ url, number }) => url && !number },
  // The one name of several words: "Unpushed" had to be asked about twice.
  { id: "folder", name: () => `Only on ${computer()}`, says: "Work that isn't on GitHub yet", has: ({ url }) => !url },
];
// The groups that have any of `rows`, each { id, name, rows }.
export const grouped = (rows) =>
  GROUPS.map(({ has, name, ...group }) => ({
    ...group,
    name: typeof name === "function" ? name() : name,
    rows: rows.filter(has),
  })).filter((group) => group.rows.length);

// "shared by nav and menu": the sessions in one folder it could be from, since Git can't say which did it, or "by nav".
// Null for one that's no session's here.
const NAMED = 3;
const known = (names = []) => names.filter(Boolean).map((name) => called(name)); // One that has just started has no name yet.
export function byline(names, most = NAMED) {
  const by = known(names);
  if (by.length < 2) return by.length ? `by ${by[0]}` : null;
  const more = by.length - most,
    shown = more > 0 ? [...by.slice(0, most - 1), `${more + 1} more`] : by;
  return `shared by ${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

// The same where the names don't fit, "3 agents share it", since half of each says nothing. Null for fewer than two.
export function shareline(names) {
  const { length } = known(names);
  return length > 1 ? `${length} agents share it` : null;
}

// Long enough to read two words, and gone before the next click.
const SAID_MS = 2500;

// The last click on a row, and what the row says of it for a moment. A page opens in the browser, which can be behind
// this window or on another screen, and a session can be in front already, so without a word either looks like a click
// that did nothing. `goTo(address)` shows a session.
export class Clicks {
  constructor() {
    this.last = null;
  }
  says(id) {
    return this.last?.id === id ? this.last.words : null;
  }

  // One that CI failed goes to whoever has it by now.
  press({ id, url: page, address: at0, failure }, cx, goTo) {
    const has = failure && whoHas(failure),
      url = has?.on && has.to?.address ? null : page,
      address = url || !has ? at0 : has.to.address;
    // `shown` is one with no pane of its own, like a helper, over whatever has the focus.
    const at = focused(),
      words = url ? this.open(url, cx) : (at?.shown ?? at?.terminal) === address ? "Already open" : null;
    if (!url && !words) goTo(address);
    const last = (this.last = words && { id, words });
    if (last)
      cx.timer.after(SAID_MS, (cx) => {
        if (this.last !== last) return;
        this.last = null;
        cx.notify();
      });
    cx.notify();
  }

  // Herdr turns down an address that isn't a web page's.
  open(url, cx) {
    try {
      openOut(url, cx);
      return "Opening…";
    } catch {
      return "Couldn't open it";
    }
  }
}
