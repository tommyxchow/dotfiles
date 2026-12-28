// What Docs does for the one doc called Today (bin/today.mjs): it asks for it to be written again once something it's made of changed, and has the
// days before it at its foot. No clock runs for either: a page on screen looks once a second already.

import { exec, home, shared } from "herdr";
import { v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { hung, textButton } from "./shared/buttons.js";
import { openDoc } from "./shared/docs-open.js";
import { DOC_QUESTIONS, NEEDS_DOCS } from "./shared/docs-page.js";
import { slash } from "./shared/doc-paths.js";
import { dayOf } from "./shared/activity.js";
import { hash } from "./shared/markdown.js";
import { AWAY, STARTS, linesUnder } from "./shared/today-front.js";

const LIMIT_MS = 20_000,
  FIRST = 7, // A week of days, and the rest behind one more press.
  IN = 14; // How far in the days are, under the first word and not its arrow.
const DAY_STARTS = STARTS * 3_600_000;
const SEEN = "today.seen";
export const EARLIER = "today:earlier"; // What they fold under.

async function activity(...args) {
  const r = await exec("node", [`${slash(home())}/.local/bin/activity`, "today", ...args], { timeout: LIMIT_MS }).catch(
    (err) => ({ code: 1, stdout: "", stderr: String(err) }),
  );
  if (r.code === 0) return r.stdout.trim();
  console.log(`activity today: ${r.stderr.trim().split("\n")[0]}`);
  return null;
}
// What it's made of that the log says nothing of: each line of the log writes it again by itself.
const madeOf = () =>
  JSON.stringify([
    dayOf(Date.now() - DAY_STARTS),
    (shared(NEEDS_DOCS) ?? []).map(({ path }) => path),
    /** @type {any[]} */ (shared(DOC_QUESTIONS) ?? [])
      .filter(({ needs }) => needs)
      .map(({ path, questions }) => [path, questions.map(({ id }) => id)]),
  ]);

export class TodayPage {
  constructor() {
    this.made = null;
    this.busy = false;
    this.days = []; // Each earlier one, { day, title }, the newest first.
    this.all = false;
    this.opening = null; // The day that's on its way.
  }
  // The dated heading turns with the page, not the clock. Only HQ's catch-up counts as a
  // new edition that day. The log and counts change all day. Replies are tracked separately.
  edition(doc) {
    if (!this.last || this.last.hash !== doc.hash) {
      const lines = linesUnder(doc.body, AWAY);
      this.last = {
        hash: doc.hash,
        day: hash(doc.title),
        away: lines.length ? hash(JSON.stringify(lines)) : "",
        preview: lines[0]?.says,
      };
    }
    return this.last;
  }
  news(doc) {
    const { day, away, preview } = this.edition(doc),
      [read, part] = (localStorage.getItem(SEEN) ?? "").split("/"),
      news = read !== day || Boolean(away && away !== part);
    return { news, preview: news ? preview : null };
  }
  // Only what was actually drawn. The front page can be holding back newer words.
  seen(doc) {
    const { day, away } = this.edition(doc),
      now = `${day}/${away}`;
    if (localStorage.getItem(SEEN) !== now) localStorage.setItem(SEEN, now);
  }
  keep(cx) {
    const now = madeOf();
    if (this.busy || now === this.made) return;
    this.busy = true;
    this.made = now;
    cx.spawn(async (cx) => {
      await activity();
      try {
        this.days = JSON.parse((await activity("--days")) ?? "[]");
      } catch {
        // Printed by another version, so it goes without.
      }
      this.busy = false;
      cx.notify();
    });
  }
  // `isOpen` and `fold` are the page's own for what it keeps open, `arrow` draws that, and `motion` moves it.
  foot(t, { isOpen, fold, arrow, motion }) {
    if (!this.days.length) return [];
    const some = this.all || this.days.length === FIRST + 1 ? this.days : this.days.slice(0, FIRST),
      line = (id, label, press, glyph = null) =>
        hung(textButton(id, label, t, press, glyph, true))
          .self_start()
          .text_color(t.muted);
    return [
      v_flex()
        .pt(28)
        .items_start()
        .child(line("today-earlier", "Earlier days", (cx) => fold(EARLIER, cx), arrow(EARLIER, isOpen(EARLIER))))
        .children(
          motion.folded(EARLIER, isOpen(EARLIER), () =>
            [
              ...some.map(({ day, title }) => line(`today-${day}`, title, (cx) => this.open(day, cx))),
              ...(some.length < this.days.length
                ? [
                    line("today-all", "Show all", (cx) => {
                      this.all = true;
                      cx.notify();
                    }),
                  ]
                : []),
            ].map((el) => div().pl(IN).child(el)),
          ),
        ),
    ];
  }
  open(day, cx) {
    this.opening = day;
    cx.spawn(async () => {
      const path = await activity("--day", day);
      if (path && this.opening === day) openDoc(path);
    });
  }
}
