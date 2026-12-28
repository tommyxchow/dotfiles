// How an activity entry reads at a glance (gist.js), drawn the same on the sidebar's card and on the Activity page: what
// it means for you in a few short lines.
// Whatever reads the reports hands them over, so a Node test draws each without one.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { capital } from "./decision.js";
import { gistOf, glance, shippedWords, titleOf } from "./gist.js";
import { wordLines } from "./lines.js";
import { ICON, LINE_HIGH, TEXT, lookOf, textStyle } from "./look.js";
import { literal } from "./markdown.js";
import { mayCome } from "./saved-picture.js";
import { chooses, pretty } from "./pretty.js";
import { exactly, heldWords } from "./quotes.js";

const DOT = 4,
  BESIDE = 8,
  CHECK = "mods/tc-docs/check.svg",
  ALERT = "mods/tc-docs/triangle-alert.svg";
// Bold letters are wider than the ones a line is measured in.
const BOLD = 10;
// One with no place to end sooner still gets to say what it's about.
const LINES = 3;

// A point as it's drawn: its name in bold with what it says after it, or a plain sentence when that's all it is, since
// three bold sentences in a row are a block of text again.
function pointWords(t, id, { lead, words }, size, room) {
  // The sidebar card has its own bullet column and keeps every point whole.
  const fit = (line, extra = 0) => (room === null ? line : wordLines(line, size, room - extra, LINES).join(" "));
  if (!words || !lead)
    return div()
      .text_color(t.muted)
      .child(pretty(fit(lead || capital(words))));
  const apart = /^[,.;:!?)]/.test(words) ? "" : " ",
    all = fit(`${lead}${apart}${words}`, BOLD);
  if (!all.startsWith(lead + apart)) return div().map(textStyle.emphasis).text_color(t.muted).child(pretty(all));
  const said = `**${literal(lead)}**${apart}${literal(all.slice(lead.length + apart.length))}`;
  return TextView.markdown(id, heldWords(said))
    .selectable(true)
    .on_selection_change(exactly(chooses(id), said, heldWords(said)))
    .text_color(t.muted);
}

// Its lines as elements, `room` px wide. A dot or an icon before one stands in a column of its own, so all the words start on one edge:
// the card's, `column` wide and left of these, or one in here where the page has something else in its own. `past` is what already stands over them, so nothing is said twice.
export function gistLines(t, id, gist, { size = TEXT, high = LINE_HIGH, room, past = "", column = 0 }) {
  // Words with no report have nowhere else to be read, so only a line that is the title itself goes.
  const flat = (words) => words.toLowerCase().replace(/\.$/, ""),
    over = past.toLowerCase(),
    stands = (words) =>
      gist.own
        ? past.split("\n").some((one) => flat(words) === flat(one))
        : over.includes(words.toLowerCase().slice(0, 40)),
    says = gist.says.filter((words) => !stands(words));
  const wide = column > 0 || Boolean(gist.state), // An icon stands among the dots.
    inner = column || (wide ? ICON + 6 : DOT + BESIDE),
    beside = (el, words) =>
      h_flex()
        .items_start()
        .when(column > 0, (row) => row.ml(-column))
        .child(
          h_flex()
            .w(inner)
            .h(high)
            .flex_none()
            .items_center()
            .child(
              h_flex()
                .w(wide ? ICON : DOT)
                .justify_center()
                .child(el),
            ),
        )
        .child(div().flex_1().min_w(0).child(words));
  const points = gist.points.map((point, i) =>
    beside(
      div().size(DOT).rounded_full().bg(lookOf(t).faint),
      pointWords(t, `${id}-point-${i}`, point, size, column ? null : room - inner),
    ),
  );
  if (gist.state && gist.more)
    points.push(
      div()
        .pl(column ? 0 : inner)
        .text_color(lookOf(t).faint)
        .child(`and ${gist.more} more`),
    );
  return [
    // The news itself, where what stands over them says something else, like how CI went.
    ...(past && !stands(gist.title) ? [div().text_color(t.foreground).child(pretty(gist.title))] : []),
    ...says.map((words) =>
      div()
        .text_color(t.muted)
        .child(pretty(gist.own ? words : wordLines(words, size, room, LINES).join(" "))),
    ),
    ...(points.length ? [v_flex().gap(6).children(points)] : []),
    ...(gist.unproven
      ? [
          div()
            .text_color(t.muted)
            .child(pretty(wordLines(`Unverified: ${gist.unproven}`, size, room, 2).join(" "))),
        ]
      : []),
    ...(gist.state
      ? [
          beside(
            svg(gist.state.good ? CHECK : ALERT)
              .size(ICON)
              .flex_none()
              .text_color(gist.state.good ? t.finished : t.wrong),
            pretty(gist.state.words),
          ).text_color(t.muted),
        ]
      : []),
  ];
}

// ---- what the reports say

// How long after one whose report couldn't be read, or that may still get its picture, is looked at again, and how often at most for a report.
const AGAIN = 30_000,
  TRIES = 3,
  LATE = 1000;
// A session that closes again keeps its entry, and its report's name when the commit is the same, with other words in it.
const keyOf = ({ id, report, at, change }) => [id, report, at, change].join("\n"),
  whole = ({ kind }) => kind === "decided" || kind === "wrong"; // Which have no report to read.

// The entries a view draws, each read once, ahead of its card: one that grew under the pointer would move what's being read.
// `find` looks for an entry's picture (saved-picture.js), and `found(picture, cx)` hears of each, once the entry can be drawn.
export class Gists {
  constructor({ read, find, found = null, parse = null, visible = (_entry) => true }) {
    this.read = read;
    this.parse = parse;
    this.find = find;
    this.found = found;
    this.visible = visible;
    this.known = new Map();
    this.asked = new Map();
    this.landed = 0;
    /** @type {((value?: unknown) => void) | null} */
    this.wake = null;
  }

  // Asked for in a draw, where nothing can be read, and read by `watch`.
  want(entries) {
    const now = Date.now();
    for (const entry of entries) {
      if (whole(entry) && !(entry.report && this.parse)) continue;
      const key = keyOf(entry),
        was = this.known.get(entry.id),
        job = this.asked.get(entry.id),
        again = job?.key === key;
      // One still asked for this much later was cut off by Herdr on the way, which nothing here is told of.
      if (again ? now < job.at + AGAIN || job.tries >= TRIES : was?.key === key && now < was.again) continue;
      this.asked.set(entry.id, { entry, key, at: now, tries: again ? job.tries + 1 : 1, begun: false });
      this.wake?.();
    }
  }
  // Each in a task of its own and a little apart. Herdr ends one that takes too long, and all of a morning's reports at once can on a
  // busy computer, which would end this loop with it and leave every later card without its words.
  async watch(cx) {
    for (;;) {
      const job = [...this.asked.values()].find(({ begun }) => !begun);
      if (!job) {
        await new Promise((resolve) => {
          this.wake = resolve;
        });
        continue;
      }
      job.begun = true;
      cx.spawn((cx) => this.look(job, cx));
      cx.timer.after(LATE, (cx) => {
        if (this.asked.get(job.entry.id) === job && this.visible(job.entry)) cx.notify();
      });
      await cx.sleep(1);
    }
  }
  async look(job, cx) {
    const { entry, key } = job,
      was = this.known.get(entry.id),
      tries = was?.key === key ? was.tries + 1 : 1;
    const report = entry.report ? await this.read(entry).catch(() => null) : null;
    const gist = gistOf(entry, report); // Here and not in a draw, which has even less time.
    await cx.sleep(1);
    const picture = await this.find(entry, report, (ms) => cx.sleep(ms)).catch(() => null);
    if (this.asked.get(entry.id) !== job) return; // A later close or retry owns that entry now.
    const unread = entry.report && report === null && tries < TRIES;
    const again = unread || (!picture && mayCome(entry)) ? Date.now() + AGAIN : Infinity;
    const news = entry.kind === "shipped" && report ? shippedWords(report) : "";
    const blocks = report !== null && this.parse ? this.parse(report) : null;
    this.known.set(entry.id, { key, tries, again, gist, picture, news, blocks });
    this.asked.delete(entry.id);
    // Those that land together are one draw.
    if (this.visible(entry)) {
      const turn = ++this.landed;
      if (this.asked.size) await cx.sleep(50);
      if (turn === this.landed && this.visible(entry)) cx.notify();
    }
    if (picture) await this.found?.(picture, cx);
  }

  // False until its first report is read, for a view that would rather wait a frame than change its words. One that takes longer isn't worth waiting for.
  ready(entry) {
    if (this.parse && entry.report)
      return Boolean(this.forShipped(entry)) || Date.now() - this.asked.get(entry.id)?.at >= LATE;
    return whole(entry) || this.known.has(entry.id) || Date.now() - this.asked.get(entry.id)?.at >= LATE;
  }
  retry(entry) {
    this.known.delete(entry.id);
    this.asked.delete(entry.id);
    this.want([entry]);
  }
  // What to draw of one: its own few words until its report is read, and those of its last report until a newer one is.
  of(entry) {
    return this.known.get(entry.id)?.gist ?? glance(entry);
  }
  // A previous close can be about different work. Only use the current one on the shipped card.
  forShipped(entry) {
    const was = this.known.get(entry.id);
    return was?.key === keyOf(entry) ? was : null;
  }
  // Its headline, the same on its row and its card: the log's, which is there at once, or the report's where the log cut that short.
  title(entry) {
    const title = titleOf(entry),
      read = this.known.get(entry.id)?.gist.title ?? "";
    return title.endsWith("…") && read.startsWith(title.slice(0, -1)) ? read : title;
  }
  picture(entry) {
    return this.known.get(entry.id)?.picture ?? null;
  }
}
