// The one way to a recap of any days (range-told.js), on Activity (activity-calendar.js) and on the page of a recap itself, where it's called by its days:
// a menu with the last 7 days, the last 30 and the week and month before them, the days Activity shows where those are others, and a small month for any two
// dates. `activity recap` makes the page, out of Herdr, since a month of the log is too much for a draw. Nothing makes one by itself.

import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { exec, home } from "herdr";
import { slash } from "./shared/doc-paths.js";
import { dayOf } from "./shared/activity.js";
import { textPx } from "./shared/lines.js";
import { LINE_HIGH, TEXT, lookOf, distance } from "./shared/look.js";
import { openDoc } from "./shared/open-page.js";
import { RANGES, rangeAsked, rangeName } from "./shared/range-days.js";
import { Dates, SMALL_TALL } from "./activity-dates.js";

const LIMIT_MS = 30_000,
  SLOW_MS = 400, // A wait shorter than this says nothing.
  WIDE = 252, // Seven days of the small month, and the longest row.
  SAYS_TALL = LINE_HIGH + 8;
const ID = "recap-dates"; // What its parts' ids begin with.

// As "Dec 22 to 28" or "Dec 22": the whole name is on its page.
export const shortName = ({ from, to }, now) =>
  rangeName(from, to, now)
    .replace(/^\w+day, |, \d{4}/g, "")
    .replace(/\b([A-Z][a-z]{2})[a-z]+(?= \d)/g, "$1");

export class RecapMenu extends Dates {
  // `days` is what the small month goes by (activity-dates.js), `shown()` the days that are on screen, as { says, from, to }, or null where they're no
  // past week, month or day, and `failed` says so where a recap couldn't be made.
  constructor({ days, shown, failed }, cx) {
    super({ id: ID, days, view: "day", isAll: false, holds: true, shownAt: () => this.first ?? Date.now() }, cx);
    this.over.pick = (at, cx) => this.take(at, cx);
    this.shown = shown;
    this.failed = failed;
    this.first = null; // Midnight of the first of two dates, once that's pressed.
    this.isPicking = false;
    this.making = null; // The one that's on its way.
    this.isSlow = false;
  }
  setOpen(open, cx) {
    this.first = null;
    this.isPicking = false;
    super.setOpen(open, cx);
  }
  // Any day up to today can be an end of it, also one with nothing in the log.
  has({ is }) {
    return is !== "ahead";
  }
  take(at, cx) {
    if (this.first === null) {
      this.first = at;
      return cx.notify();
    }
    const [from, to] = [this.first, at].sort((a, b) => a - b).map((one) => dayOf(one));
    this.setOpen(false, cx);
    this.make({ from, to }, cx);
  }
  // `name` is the days of the recap on screen, and nothing on Activity itself.
  rows(name = null) {
    const now = Date.now(),
      named = RANGES.map(({ id, says }) => ({ id, says, ...rangeAsked([id], now) })),
      shown = name ? null : this.shown(),
      isOther = shown && !named.some(({ from, to }) => from === shown.from && to === shown.to);
    return [...(isOther ? [{ id: "shown", ...shown }] : []), ...named]
      .map(({ id, says, from, to }, i, all) => ({
        id: `${ID}-${id}`,
        label: says,
        note: shortName({ from, to }, now),
        checked: name === rangeName(from, to, now),
        line: i === all.length - 1,
        stays: false,
        action: (cx) => this.make({ from, to }, cx),
      }))
      .concat({
        id: `${ID}-two`,
        label: "Pick two dates",
        note: "",
        checked: false,
        line: false,
        stays: true,
        action: (cx) => {
          this.isPicking = true;
          cx.notify();
        },
      });
  }
  make({ from, to }, cx) {
    const turn = (this.making = {});
    this.isSlow = false;
    cx.timer.after(SLOW_MS, (cx) => {
      if (this.making !== turn) return;
      this.isSlow = true;
      cx.notify();
    });
    cx.spawn(async (cx) => {
      const r = await exec("node", [`${slash(home())}/.local/bin/activity`, "recap", from, to, "--page"], {
        timeout: LIMIT_MS,
      }).catch((err) => ({ code: 1, stdout: "", stderr: String(err) }));
      if (this.making !== turn) return; // Other days were asked for since.
      this.making = null;
      if (r.code === 0) openDoc(r.stdout.trim());
      else {
        console.log(`activity recap: ${r.stderr.trim().split("\n")[0]}`);
        this.failed(cx);
      }
      cx.notify();
    });
  }

  // `name` is what it says while it waits for nothing.
  control(t, name, align, cx) {
    if (this.open && this.isPicking) this.relearn(cx);
    return this.render(
      t,
      this.making && this.isSlow ? "Making it…" : name,
      this.isPicking ? [] : this.rows(name === RECAP ? null : name),
      {
        width: WIDE,
        align,
        tip: name === RECAP ? "Some days on one page" : "Pick other days",
        ...(this.isPicking && { tall: SMALL_TALL + SAYS_TALL, draws: () => this.two(t) }),
      },
    );
  }
  two(t) {
    return v_flex()
      .child(
        div()
          .px(distance.side)
          .pt(distance.next)
          .h(SAYS_TALL)
          .text_color(lookOf(t).faint)
          .child(this.first === null ? "Press the first day" : "Press the last day"),
      )
      .child(this.small(t, WIDE, this.first));
  }
}
export const RECAP = "Recap";
// What it takes at the end of Activity's row, its arrow too.
export const recapPx = () => Math.ceil(textPx("Making it…", TEXT)) + 36;
