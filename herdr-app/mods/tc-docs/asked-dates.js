// What Activity's date control (activity-dates.js) goes by over your requests as a timeline: the day the list starts at, and which days have any.
// An arrow goes one day, also to one with nothing in it, and stops at the first day you asked anything.

import { dayOf } from "./shared/activity.js";
import { longDay } from "./shared/format.js";
import { daysWithFile } from "./activity-dates.js";
import { daysFrom, midnight, timelineOf } from "./asked-timeline.js";

export class AskedDays {
  // `page` is the HomePage they're on, and `asks` what you asked, of the project it shows.
  constructor(page, asks) {
    this.id = "asked";
    this.view = "day";
    this.isAll = false;
    this.page = page;
    this.asks = asks;
    this.wants = null; // The day you went on to while those before it are read, as { at }.
    this.counted = { of: null, all: 0, from: 0, many: new Map() };
    this.days = {
      from: () => [asks(), page.canReach, page.knownFrom, asks().length],
      known: () => ({ days: new Set(this.many().keys()), since: page.log.ready ? page.knownFrom : Infinity }),
      // One that isn't read yet has a file or none, whatever is in it, so the rest is read while the month is open.
      files: (cx) => {
        if (page.canReach) page.readsTo(-Infinity, cx).catch(() => {});
        return daysWithFile();
      },
      has: () => true,
      shades: () => () => 0,
      says: (day) => {
        const many = this.many().get(day) ?? 0;
        return many ? `${many} request${many === 1 ? "" : "s"}` : null;
      },
    };
  }
  // How many you asked on each day that's read.
  many() {
    const { knownFrom } = this.page,
      { counted } = this,
      asks = this.asks();
    if (counted.of !== asks || counted.all !== asks.length || counted.from !== knownFrom) {
      const many = new Map();
      for (const { asked } of asks) if (asked >= knownFrom) many.set(dayOf(asked), (many.get(dayOf(asked)) ?? 0) + 1);
      Object.assign(counted, { of: asks, all: asks.length, from: knownFrom, many });
    }
    return counted.many;
  }
  get look() {
    return this.page.looked.it?.since;
  }
  line() {
    const { page } = this;
    return timelineOf(this.asks(), page.list.way, this.look, Date.now(), page.knownFrom);
  }
  shownAt() {
    return this.page.list.way.start(Date.now(), this.look);
  }
  steps() {
    const { first } = this.line(),
      at = this.shownAt(),
      before = (first !== null && first < at) || this.page.canReach;
    return {
      before,
      after: at < midnight(Date.now()),
      none: first === null ? "You haven't asked anything yet" : `You asked nothing before ${longDay(first)}`,
    };
  }
  turn(by, cx) {
    this.pick(daysFrom(this.wants?.at ?? this.shownAt(), by), cx);
  }
  home() {
    this.goes(null);
  }
  pick(at, cx) {
    const { page } = this;
    if (at >= midnight(Date.now())) return this.goes(null);
    if (at >= page.knownFrom) return this.goes(at);
    // The days before that are read first, and with none that far back it stops at the first day there is. Where you've gone on since, that counts.
    const wants = (this.wants = { at });
    cx.spawn(async (cx) => {
      try {
        await page.readsTo(at, cx);
      } catch {
        if (this.wants === wants) this.wants = null;
        return;
      }
      if (this.wants !== wants) return;
      const { first } = this.line();
      this.goes(first === null ? null : Math.max(at, first));
    });
  }
  goes(day) {
    this.wants = null;
    this.page.list.way.go(day, this.look);
    this.page.onPage((cx) => cx.notify());
  }
}
