// What the tab bar needs of the sidebar, at the end, and before it what the Home and Agents pages show of it
// (shared/home-data.js), told to them also while neither is on screen, so the first look at one never has a question that's settled. Once a second, sooner as the last thing in the Inbox is dealt with or the rows in
// sight here change, and only when something in it changed or a minute has gone by. An agent at work changes something every
// second or two, and a write to Herdr's shared state draws every panel, so that gets it once a minute, for a Home that opens
// with Herdr, before the sidebar has said anything.

import { shared, window } from "herdr";
import { ASKING, NEEDS, STALE_MS } from "./shared/home-data.js";
import { same } from "./shared/lists.js";
import { counts } from "./shared/stalls.js";
import { inDraw, setShared } from "./shared/one-read.js";
import { shownPages } from "./shared/pages.js";
import { keepLater, tell, tellReaders, told, toldKept, wake } from "./shared/tell.js";
import { MARKS } from "./shared/work-states.js";

// What's read is held for that one look (one-read.js), as in a draw: the Inbox asks for every saved answer again for each question.
const EVERY_MS = 1000;
// Often enough that Home never takes a running sidebar for one that stopped (STALE_MS there).
const AGAIN_MS = 60_000;
export const docsShown = () => shownPages().includes("docs");
const homeShown = () =>
  shownPages().some((page) => ["home", "agents"].includes(page)) ||
  (docsShown() && Object.values(told(ASKING) ?? {}).some((at) => Date.now() - at < STALE_MS));

// Which facts of what's told those are, by name, for the minute's line (stalls.js): each has the page draw whole. Of a list it's what's new
// on the ones in it, like `agents.says`.
export function namesOfNews(was, is) {
  const names = new Set(),
    differ = (a, b, tell) => {
      for (const key of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]))
        if (!same(a?.[key], b?.[key])) tell(key);
    },
    named = (list) => Array.isArray(list) && list.every((one) => one?.id ?? one?.address);
  differ(was, is, (key) => {
    if (key === "at") return;
    const [a, b] = [was?.[key], is[key]];
    if (!named(a) || !named(b)) return names.add(key);
    const before = new Map(a.map((one) => [one.id ?? one.address, one]));
    if (a.length !== b.length || b.some((one, i) => (one.id ?? one.address) !== (a[i].id ?? a[i].address)))
      names.add(`${key}, which and in what order`);
    for (const one of b) {
      const old = before.get(one.id ?? one.address);
      if (old) differ(old, one, (field) => names.add(`${key}.${field}`));
    }
  });
  return [...names].sort();
}

export class HomeShare {
  // `read` gives what `key` holds, or null while that can't be told, which leaves the last of it there. `shown` says whether a page that
  // wants it is up, which none is behind another app. With none up it's told as well: `away` gives what of it can't be old when one comes up, and it's read only once that's
  // another, or with `true` each time, for what's quick to read. `shows` gives what of it is on a page, and with that as it was the page
  // isn't drawn for it. Without `keeps` it's never in Herdr's shared state, for what no page needs
  // before the sidebar has said it.
  constructor(key, read, { shown = homeShown, keeps = true, away = null, shows = (_value, said) => said } = {}) {
    this.key = key;
    this.read = read;
    this.shown = shown;
    this.keeps = keeps;
    this.away = away;
    this.shows = shows;
    this.looked = 0;
    this.told = 0;
    this.kept = 0; // When it last went in Herdr's shared state.
  }
  // `soon` for what can't wait for its second, and `ahead` for a page that's about to open.
  tick(now = Date.now(), soon = false, ahead = false) {
    if (!soon && now - this.looked < EVERY_MS) return;
    const shown = ahead || (window()?.visible !== false && this.shown());
    if (!shown && !this.away) return;
    this.looked = now;
    if (shown) this.stands = null; // It's told more then than this has heard of.
    else if (this.away !== true) {
      const stands = inDraw(this.away);
      if (stands === null || stands === this.stands) return;
      this.stands = stands;
    }
    const value = inDraw(this.read),
      said = JSON.stringify(value);
    if (value === null || (said === this.said && now - this.told < AGAIN_MS)) return;
    const all = { at: now, ...JSON.parse(said) };
    const shows = this.shows(value, said),
      quiet = shows === this.drawn;
    if (!quiet && shown) counts(`Home's news: ${namesOfNews(told(this.key), all).join(", ") || "nothing"}`);
    tell(this.key, all, { quiet });
    this.drawn = shows;
    // Also for one that comes back to a page that took the last for too old to go by.
    if (said !== this.said || now - this.told >= STALE_MS) wake(this.key);
    this.said = said;
    this.told = now;
    if (!shown || !this.keeps || now - this.kept < AGAIN_MS) return;
    // The Inbox is often unchanged for hours. Its new timestamp can go with another save or as the page closes.
    const refresh = this.key === NEEDS && this.keptSaid === said;
    keepLater(this.key, all, true, refresh);
    if (this.key === NEEDS) this.keptSaid = said;
    this.kept = now;
  }
}

// What the tab bar and the Inbox can't work out on their own, like an agent's mark, shared whether or not a Home or the
// sidebar itself is on screen, and only when it changed. `wanted` is for what's read only while something asks for it, and
// says what: a new one is read at the next tick. With `tells` only the panel that hears it is drawn, for what changes as often as an agent
// says something: a write to Herdr's shared state draws them all. With `readers` whoever reads it as it draws is
// drawn, with nothing to set up, and the next start finds it (`tellReaders`).
export class MarkShare {
  constructor(read, key = MARKS, wanted = () => key, { tells = false, readers = false } = {}) {
    this.read = read;
    this.readers = readers;
    this.key = key;
    this.wanted = wanted;
    this.tells = tells;
    this.looked = 0;
  }
  // `soon` for what can't wait for its second. Gives whether its readers were told something new.
  tick(now = Date.now(), soon = false) {
    const wanted = this.wanted();
    if (!wanted || (!soon && wanted === this.last && now - this.looked < EVERY_MS)) return;
    this.looked = now;
    this.last = wanted;
    const marks = inDraw(this.read);
    if (this.tells) {
      const said = JSON.stringify(marks);
      if (!marks || said === JSON.stringify(told(this.key))) return;
      tell(this.key, JSON.parse(said), { quiet: true });
      wake(this.key);
      return;
    }
    // Whatever order they come in, since a write draws every panel. As it's kept, which leaves out what has no value.
    if (!marks) return;
    const fresh = JSON.parse(JSON.stringify(marks));
    if (same(fresh, (this.readers ? toldKept(this.key) : shared(this.key)) ?? {})) return;
    if (!this.readers) return void setShared(this.key, marks);
    tellReaders(this.key, fresh);
    return true;
  }
}
