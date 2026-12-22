// The work no one agent has, like a pull request whose session has closed, as rows in the sidebar (tc-side) and on Home
// (tc-docs). What they're headed, whose they are and what a click on one does is here, so both say and do the same.

import { focused } from "herdr";

// In order. `tip` says what the heading has no room for. They never go by "agent", since under that they read as
// sessions that had closed.
const GROUPS = [
  { id: "prs", name: "Your pull requests", tip: "Open ones in the repos your agents are in. Each opens on GitHub.", has: ({ url, number }) => url && number },
  { id: "pushes", name: "Failed pushes", tip: "CI failed or was cancelled, in the repos your agents are in. Each opens its run on GitHub.", has: ({ url, number }) => url && !number },
  { id: "folder", name: "Not pushed yet", tip: "Commits and edits still on this computer. Each opens the session that was there last.", has: ({ url }) => !url },
];
// The groups that have any of `rows`, each { id, name, tip, rows }.
export const grouped = (rows) => GROUPS.map(({ has, ...group }) => ({ ...group, rows: rows.filter(has) })).filter((group) => group.rows.length);

// "shared by nav and menu": the sessions in one folder it could be from, since Git can't say which did it, or "by nav".
// Null for one that's no session's here.
const NAMED = 3;
export function byline(by = []) {
  if (by.length < 2) return by.length ? `by ${by[0]}` : null;
  const more = by.length - NAMED, names = more > 0 ? [...by.slice(0, NAMED - 1), `${more + 1} more`] : by;
  return `shared by ${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

// Long enough to read two words, and gone before the next click.
const SAID_MS = 2500;

// The last click on a row, and what the row says of it for a moment. A page opens in the browser, which can be behind
// this window or on another screen, and a session can be in front already, so without a word either looks like a click
// that did nothing. `goTo(address)` shows a session.
export class Clicks {
  constructor() { this.last = null; }
  says(id) { return this.last?.id === id ? this.last.words : null; }

  press({ id, url, address }, cx, goTo) {
    // `shown` is one with no pane of its own, like a helper, over whatever has the focus.
    const at = focused(), words = url ? this.open(url, cx) : (at?.shown ?? at?.terminal) === address ? "Already open" : null;
    if (!url && !words) goTo(address);
    const last = this.last = words && { id, words };
    if (last) cx.timer.after(SAID_MS, (cx) => { if (this.last !== last) return; this.last = null; cx.notify(); });
    cx.notify();
  }

  // Herdr turns down an address that isn't a web page's.
  open(url, cx) { try { cx.open_url(url); return "Opening…"; } catch { return "Couldn't open it"; } }
}
