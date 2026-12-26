// Every doc in the order the Docs page lists them, for the two arrows beside a doc's bar, which go to the one before and the one after it.
// Which doc is in which part is said here a second time, since the page draws its parts with what's still folding away. `in-order.test.mjs`
// holds the two to each other.
//
// The order is kept as it was when you opened the first doc, since reading one takes it out of Unread, and the next press would go from its new
// place. A doc you open from the list, another page or the sidebar has it made again. One you reach from a doc, by an arrow, a link, a tab or
// Back, goes on in the one there is.

import { byDay, byTask, needsYou } from "./docs.js";
import { KINDS, aboutOf } from "./about.js";
import { keyNow } from "./shared/doc-answers.js";

// The parts as [name, keys], from the top of the page to its end, each doc in the first that has it. `today` is the one doc called that while it's pinned, `needs` are the cards, `older` those that
// have waited longer, and `rest` everything the page has, which its last part lists `by` day or kind. `loose` are those no project is known for.
export function listParts({ today = [], needs, pinned, older, working, unread, rest, by, loose }, kept) {
  const had = new Set();
  const part = (name, docs) => {
    const its = docs.filter(({ key }) => !had.has(key));
    for (const { key } of its) had.add(key);
    return its.length ? [/** @type {[string, string[]]} */ ([name, its.map(({ key }) => key)])] : [];
  };
  const latest = (docs) => [...docs].sort((a, b) => b.at - a.at);
  const over = [
    ...part("Today", today),
    ...part("Needs you", needs),
    ...part("Pinned", pinned),
    ...part("Still waiting", older),
    ...part("In progress", working),
    ...part("Unread", unread),
  ];
  const left = rest.filter(({ key }) => !had.has(key));
  const last =
    by === "day"
      ? byDay(byTask(left)).flatMap(([name, rows]) =>
          part(
            name,
            rows.flatMap(({ docs }) => docs),
          ),
        )
      : KINDS.flatMap((kind) =>
          part(
            kind.many,
            latest(left).filter((doc) => aboutOf(doc).kind === kind),
          ),
        );
  return [
    ...over,
    ...last,
    ...part(
      "No project",
      latest(loose).filter((doc) => !needsYou(doc, kept)),
    ),
  ];
}

const KEPT = "docs.order"; // So an update in the middle of going through them doesn't start over.
export class InOrder {
  constructor() {
    this.parts = null;
    try {
      this.parts = JSON.parse(localStorage.getItem(KEPT));
    } catch {
      // Written by another version, so it's made again.
    }
    this.set(Array.isArray(this.parts) ? this.parts : null);
  }
  set(parts) {
    this.parts = parts;
    this.at = new Map(); // Each doc's place among all of them.
    this.all = (parts ?? []).flatMap(([name, keys]) => keys.map((key) => ({ key: keyNow(key), name })));
    this.all.forEach(({ key }, i) => this.at.set(key, i));
  }
  make(parts) {
    this.set(parts);
    localStorage.setItem(KEPT, JSON.stringify(parts));
  }
  has(key) {
    return this.at.has(key);
  }
  // The docs on both sides of one, as { back, on }, each { doc, part }, or null past the first and the last. `part` is the part it's in where
  // that's another one than this doc's. `find` gives a doc by its key, or null once it's gone.
  around(key, find) {
    const at = this.at.get(key);
    if (at === undefined) return null;
    const next = (by) => {
      for (let i = at + by; this.all[i]; i += by) {
        const doc = find(this.all[i].key);
        if (doc) return { doc, part: this.all[i].name === this.all[at].name ? null : this.all[i].name };
      }
      return null;
    };
    return { back: next(-1), on: next(1) };
  }
}
