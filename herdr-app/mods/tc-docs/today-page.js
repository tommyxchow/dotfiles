// What Docs does for the one doc called Today (bin/today.mjs): it asks for it to be written again once something it's made of changed, knows
// what of it you've seen, and opens the days before it. No clock runs for any: a page on screen looks once a second already.

import { exec, home } from "herdr";
import { setShared, shared } from "./shared/one-read.js";
import { openDoc } from "./shared/open-page.js";
import { DOC_QUESTIONS, NEEDS_DOCS } from "./shared/docs-page.js";
import { slash } from "./shared/doc-paths.js";
import { dayOf } from "./shared/activity.js";
import { hash } from "./shared/markdown.js";
import { AWAY, OPENED_AWAY, awayEdition, isToldSince, linesUnder, stillAway } from "./shared/today-front.js";
import { dayFrom } from "./shared/format.js";

const LIMIT_MS = 20_000,
  EVERY_MS = 5 * 60_000, // How often it's brought up to date while it's on screen,
  AGAIN_MS = 60_000, // and how soon after a try that failed.
  // Longer than gh is ever left alone for (ASK_MS in bin/pulls-today.mjs), since one that's killed can sign you out.
  PULLS_MS = 5 * 60_000;
const SEEN = "today.seen";
const OPENED = "today.away", // The away part you opened, and when.
  LEADS_MS = 30 * 60_000; // It leads for this long from then, so a look at something it links to doesn't lose it.

async function activity(...args) {
  const timeout = args[0] === "--pulls" ? PULLS_MS : LIMIT_MS;
  const r = await exec("node", [`${slash(home())}/.local/bin/activity`, "today", ...args], { timeout }).catch(
    (err) => ({ code: 1, stdout: "", stderr: String(err) }),
  );
  if (r.code === 0) return r.stdout.trim();
  console.log(`activity today: ${r.stderr.trim().split("\n")[0]}`);
  return null;
}
// What it's made of that the log says nothing of: each line of the log writes it again by itself.
const madeOf = () =>
  JSON.stringify([
    dayOf(dayFrom(Date.now())),
    (shared(NEEDS_DOCS) ?? []).map(({ path }) => path),
    /** @type {any[]} */ (shared(DOC_QUESTIONS) ?? [])
      .filter(({ needs }) => needs)
      .map(({ path, questions }) => [path, questions.map(({ id }) => id)]),
  ]);

export class TodayPage {
  constructor() {
    this.made = null;
    this.busy = false;
    this.checked = { at: 0, failed: false }; // When it was last brought up to date, and whether the last try failed.
    this.asked = 0; // When that was last begun with GitHub's part.
    this.reading = false;
    this.days = []; // Each earlier one, { day, title }, the newest first.
    this.opening = null; // The day that's on its way.
    this.moved = 0; // When someone last moved the pointer, scrolled or pressed a key over a page of Docs.
    this.drawn = null; // The edition that's on screen, { is, at }, and since when.
  }
  // Whether someone was at the page since it's been there. A window left open in front of an empty chair is no reader, also when you left it a minute before.
  isHere({ at }) {
    return this.moved > at;
  }
  someone() {
    this.moved = Date.now();
  }
  // The dated heading turns with the page, not the clock. Only HQ's catch-up counts as a
  // new edition that day. The log and counts change all day. Replies are tracked separately.
  edition(doc) {
    if (!this.last || this.last.hash !== doc.hash) {
      const lines = linesUnder(doc.body, AWAY);
      this.last = {
        hash: doc.hash,
        day: hash(doc.title),
        away: awayEdition(lines),
        wrote: doc.front?.wrote?.[AWAY] ?? 0,
        first: stillAway(lines, doc.front)[0], // Of what still holds, or nothing once all of it is over.
        isOver: isToldSince(doc.front ?? {}),
      };
    }
    return this.last;
  }
  news(doc) {
    const { day, away, first } = this.edition(doc),
      [read, part] = (localStorage.getItem(SEEN) ?? "").split("/"),
      news = read !== day || Boolean(away && away !== part);
    return { news, preview: news ? first?.says : null };
  }
  // Only what was actually drawn, with someone there. The front page can be holding back newer words. Says whether that's news.
  seen(doc) {
    const { day, away, wrote } = this.edition(doc),
      now = `${day}/${away}`;
    if (this.drawn?.is !== now) this.drawn = { is: now, at: Date.now() };
    if (!this.isHere(this.drawn)) return false;
    if (away) {
      const last = shared(OPENED_AWAY);
      if (last?.is !== away || last.at < wrote)
        setShared(OPENED_AWAY, { is: away, at: this.openedAt(away, wrote) ?? Date.now() });
    }
    if (localStorage.getItem(SEEN) === now) return false;
    localStorage.setItem(SEEN, now);
    return true;
  }
  openedAt(away, wrote) {
    const last = shared(OPENED_AWAY);
    if (last) return last.is === away && last.at >= wrote ? last.at : null;
    // Older pages kept the time only here, where the writer can't read it.
    const [of, at] = (localStorage.getItem(OPENED) ?? "").split("/");
    return of === away && Number(at) >= wrote ? Number(at) : null;
  }
  // Where "While you were away" goes: it "leads" until you've read it or HQ has newer words on the day, then it's a "part" lower down, and "gone" once
  // that day is over too, or nothing in it holds any more.
  away(doc) {
    const { away, wrote, first, isOver } = this.edition(doc),
      opened = away ? this.openedAt(away, wrote) : null;
    if (!first) return "gone";
    if (opened === null || Date.now() - opened < LEADS_MS) return isOver ? "part" : "leads";
    return opened >= dayFrom(Date.now()) ? "part" : "gone";
  }
  // `isUp` is whether it's on screen, and then GitHub is asked now and then too, which no line of the log says anything of.
  // One that couldn't be read, `isLate`, is asked again sooner.
  keep(cx, isUp = false, isLate = false) {
    if (isUp && !this.reading && Date.now() - this.asked >= (this.checked.failed || isLate ? AGAIN_MS : EVERY_MS))
      this.again(cx);
    const now = madeOf();
    if (this.busy || now === this.made) return;
    this.busy = true;
    this.made = now;
    cx.spawn(async (cx) => {
      this.told(await activity());
      try {
        this.days = JSON.parse((await activity("--days")) ?? "[]");
      } catch {
        // Printed by another version, so it goes without.
      }
      this.busy = false;
      cx.notify();
    });
  }
  told(path) {
    this.checked = path === null ? { ...this.checked, failed: true } : { at: Date.now(), failed: false };
  }
  again(cx) {
    if (this.reading) return;
    this.reading = true;
    this.asked = Date.now();
    cx.spawn(async (cx) => {
      this.told(await activity("--pulls"));
      this.reading = false;
      cx.notify();
    });
  }
  open(day, cx) {
    this.opening = day;
    cx.spawn(async () => {
      const path = await activity("--day", day);
      if (this.opening !== day) return;
      this.opening = null;
      if (path) openDoc(path);
    });
  }
}
