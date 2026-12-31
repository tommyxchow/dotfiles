// What newly waits on you rings: a question on HQ's board or in a doc comes into the Inbox with Herdr's sound for one that needs you, and
// while another app is in front the system says it too. An agent stopped on a prompt has both already, from Herdr and tc-notice.

import { playSound, settings, window } from "herdr";
import { focused } from "./shared/one-read.js";
import { called } from "./shared/session-name.js";
import { isBack, tellOutside, wasAway } from "./shared/tell-outside.js";

// The board, the docs and the answers already sent are each read a moment after Herdr starts, and nothing in them is new.
export const SETTLES_MS = 60_000;
// What had come in by the last look, by its key, and when that was. A sidebar started over within a moment of it tells by these what came
// in since, and has that ring once it has settled. Herdr opened after longer rings for none of it.
const KNOWN = "inbox.rings",
  LOOKED = "inbox.rings.at",
  MOST = 300,
  OFTEN_MS = 30_000,
  AWAY_MS = 120_000;

// Tells what's new in what waits on you. It's asked again and again, by the bell here.
export class News {
  known = new Map(); // Everything that has waited since Herdr started, by its key, so one taken back and put again is quiet.
  last = []; // What waited at the last look.
  // `items` is all that waits now, each with a key, and with a path when it's in a doc. `isSame` is whether two of them ask the same in two
  // places. A doc is listed before its question is known, so one that gave way to the other since the last look isn't new either.
  look(items, isSame) {
    const went = this.last.filter(({ key }) => !items.some((item) => item.key === key)),
      // A request had a row and still stands, and this now asks it there.
      stoodFor = this.last.filter((one) => one.request && !one.isQuiet && items.some(({ key }) => key === one.key)),
      turned = (item) => went.some((one) => one.path && one.path === item.path && !one.ask !== !item.ask);
    const fresh = items.filter(
      (item) =>
        !this.known.has(item.key) &&
        !turned(item) &&
        !stoodFor.some((one) => one.isAbout(item)) &&
        ![...this.known.values()].some((one) => isSame(one, item)),
    );
    for (const item of items) this.known.set(item.key, item);
    this.last = items;
    return fresh;
  }
}

export class Rings {
  constructor(now = Date.now()) {
    this.from = now + SETTLES_MS;
    this.news = new News();
    this.before = null; // The keys from before a reload, while this settles.
    this.late = new Set(); // The keys of what came in since then.
    this.keptAt = 0;
    if (now - (Number(localStorage.getItem(LOOKED)) || 0) >= AWAY_MS) return;
    try {
      this.before = new Set(JSON.parse(localStorage.getItem(KNOWN)));
    } catch {}
  }
  keep(isNew, now) {
    if (isNew) localStorage.setItem(KNOWN, JSON.stringify([...this.news.known.keys()].slice(-MOST)));
    if (!isNew && now - this.keptAt < OFTEN_MS) return;
    this.keptAt = now;
    localStorage.setItem(LOOKED, String(now));
  }
  // `items` is all that waits now, { key, title, who, address, ask, path }, with `request` for what you have to do and not answer, and
  // `isQuiet` for one that another here stands for.
  look(items, isSame, now = Date.now()) {
    const isNew = items.some(({ key }) => !this.news.known.has(key)), // One that didn't ring is kept too, or it would after a reload.
      fresh = this.news.look(items, isSame).filter((one) => !one.isQuiet);
    if (now < this.from) {
      if (this.before && !wasAway(now)) for (const { key } of fresh) if (!this.before.has(key)) this.late.add(key);
      return;
    }
    if (this.before) fresh.unshift(...items.filter((item) => this.late.has(item.key) && !fresh.includes(item)));
    this.before = null;
    this.keep(isNew || !this.keptAt, now);
    // What comes in while HQ is on autopilot is known from then on, so it doesn't ring once you're back either. While
    // one that came on by itself is still on, what comes in rings if you're at the computer.
    if (!fresh.length) return;
    if (wasAway(now)) isBack().then((is) => is && this.ring(fresh, true));
    else this.ring(fresh);
  }
  ring(fresh, isHere = false) {
    // You're in the chat that asks, so you see it there.
    const at = focused();
    if (window()?.active !== false && fresh.every(({ address }) => address && address === (at?.shown ?? at?.terminal)))
      return;
    if (settings()?.sounds?.enabled !== false) playSound("blocked");
    const [{ title, who, request }] = fresh;
    tellOutside(
      fresh.length > 1
        ? `${fresh.length} ${fresh.some((one) => one.request) ? "things need you" : "questions for you"}`
        : request
          ? "Something for you to do"
          : who
            ? `${called(who)} has a question`
            : "A question for you",
      fresh.length > 1 ? fresh.map((one) => one.title).join(" · ") : title,
      isHere,
    );
  }
}
