// What Activity's date control (activity-dates.js) goes by on Today and the days before it: an arrow goes to the nearest day that has a page, the date
// opens the small month with those days in it, and "Today" brings you back. The date is always there in full, since it's the page's own.

import { dayOf } from "./shared/activity.js";
import { longDay } from "./shared/format.js";
import { STARTS } from "./shared/today-front.js";

const HOURS = STARTS * 3_600_000; // A day goes on past midnight until it's five.
const midnightOf = (day) => new Date(`${day}T00:00:00`).getTime();
export const theDay = () => dayOf(Date.now() - HOURS);

export class TodayDays {
  // `page` is the TodayPage, which has the earlier days and opens one, and `home` opens Today.
  constructor(page, home) {
    this.id = "today";
    this.view = "day";
    this.isAll = false;
    this.page = page;
    // Today is where you want to be, also with an earlier day still on its way.
    this.home = (cx) => {
      page.opening = null;
      home(cx);
    };
    this.shown = null; // The day of the page it's on, or null on Today,
    this.title = ""; // which has its date in its title. Just after five that's still the day before, until it's written again.
    this.days = {
      from: () => [page.days],
      known: () => ({ days: new Set([theDay(), ...this.kept()]), since: -Infinity }),
      files: async () => new Set(this.kept()),
      has: () => true,
      shades: () => () => 0,
    };
  }
  kept() {
    return this.page.days.map(({ day }) => day);
  }
  now() {
    return Date.now() - HOURS;
  }
  words(at, isShort) {
    const says = (!this.shown && /^Today, (\w+, \w+ \d+)$/.exec(this.title)?.[1]) || longDay(at);
    return isShort ? says.replace(/(\w{3})\w*, (\w{3})\w*/, "$1, $2") : says;
  }
  shownAt() {
    return midnightOf(this.shown ?? theDay());
  }
  // Where an arrow goes from the day that's shown, or from the one that's on its way, so pressed again and again it goes on. Null where there's none.
  next(by) {
    const from = this.page.opening ?? this.shown ?? theDay(),
      days = this.kept(); // The newest first.
    if (by < 0) return days.find((day) => day < from) ?? null;
    return days.findLast((day) => day > from) ?? (from < theDay() ? theDay() : null);
  }
  steps() {
    return {
      before: this.next(-1) !== null,
      after: (this.shown ?? theDay()) < theDay(),
      none: "The first day there is",
    };
  }
  turn(by, cx) {
    const day = this.next(by);
    if (day) this.goes(day, cx);
  }
  pick(at, cx) {
    this.goes(dayOf(at), cx);
  }
  goes(day, cx) {
    if (day !== theDay()) return this.page.open(day, cx);
    this.home(cx);
  }
}
