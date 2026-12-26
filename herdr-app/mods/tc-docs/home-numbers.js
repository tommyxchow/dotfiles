// A few quiet numbers of today at the right end of the headline's row, each a word that opens the page it's from: how much you decided, how many
// docs came to read, and how fast things went live. Only what no other part of Home says: what shipped is under Finished today, and what went wrong
// has a section. With a side column they stand over that, at the row's end. Without one they're beside the headline, as many as its own words leave
// room for, the first ones first, so none of those is ever cut for them.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { openActivity, openPage } from "./shared/docs-open.js";
import { figures, figuresPx } from "./shared/figures.js";
import { count, duration } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import { TEXT } from "./shared/look.js";
import { lightsWords } from "./shared/motion.js";
import { lengthOf, middle } from "./shared/ship-times.js";
import { only } from "./shared/projects.js";
import { shippedOn } from "./shared/shipped.js";
import { tipOn } from "./shared/tip.js";
import { decidedOn, docsOn } from "./shared/today.js";

const MINUTE = 60_000,
  APART = 18, // Between two of them.
  BESIDE = 24, // From the headline's words, at least.
  WORD = 5; // From a word to its number.
// Each counts as the page it opens does: Activity's own counts, and Analytics' time from being asked for to being live.
const NUMBERS = [
  {
    id: "decided",
    says: "Decided",
    of: ({ decisions }, now) => decidedOn(decisions ?? [], now).length,
    tip: (n) => `You decided ${count(n, "thing")} today`,
    go: () => openActivity("decided"),
    told: /\bdeci/i, // How the line under an all clear says the same, now and then.
  },
  {
    id: "read",
    says: "Docs",
    of: ({ entries }, now) => docsOn(entries, now).length,
    tip: (n) => `${count(n, "doc")} came to read today`,
    go: () => openActivity("read"),
    told: /\bdocs?\b/i,
  },
  {
    id: "live",
    says: "Live in",
    of({ entries }, now) {
      const took = shippedOn(entries, now)
        .filter(({ entry }) => entry.took)
        .map(({ entry }) => Math.max(1, Math.round(lengthOf(entry.took) / MINUTE)))
        .sort((a, b) => a - b);
      return took.length ? duration(Math.round(middle(took)) * MINUTE) : 0;
    },
    tip: (n) => `Half of what shipped today was live within ${n} of being asked for`,
    go: () => openPage("analytics"),
  },
];

// The log can have thousands of entries and the page is drawn often, so they're counted once for each reading of it and day.
let last = null;
export function numbersIn(log, now = Date.now()) {
  const { entries, decisions } = log,
    day = new Date(now).setHours(0, 0, 0, 0);
  if (last?.entries !== entries || last.decisions !== decisions || last.day !== day)
    last = {
      entries,
      decisions,
      day,
      all: NUMBERS.map((one) => ({ ...one, n: one.of(log, now) })).filter(({ n }) => n),
    };
  // Analytics has all your projects, so its number would be another one than the page it opens shows.
  return only() ? last.all.filter(({ id }) => id !== "live") : last.all;
}
const pxOf = ({ says, n }) => textPx(says, TEXT) + WORD + figuresPx(n, TEXT);
// Those with room in `left`, by how wide each is with what's before it.
export function fitting(numbers, left) {
  let px = BESIDE - APART;
  return numbers.filter((one) => {
    const wide = px + APART + pxOf(one);
    if (wide > left) return false;
    px = wide;
    return true;
  });
}

// `left` is the room for them, and what's under an all clear can say one too.
export function numbers(t, { log, needs, cheer }, left) {
  const under = needs?.quiet?.kind === "clear" && !needs.stale ? cheer() : "",
    shown = log.ready ? fitting(numbersIn(log), left).filter(({ told }) => !told?.test(under ?? "")) : [];
  if (!shown.length) return null;
  return h_flex()
    .id("today-numbers")
    .flex_none()
    .ml_auto()
    .gap(APART)
    .items_baseline()
    .text_size(TEXT)
    .text_color(t.dim)
    .children(
      shown.map(({ id, says, n, tip, go }) =>
        h_flex()
          .id(`today-${id}`)
          .flex_none()
          .gap(WORD)
          .items_baseline()
          .map(lightsWords(t, `today-${id}`))
          .map(tipOn(t, `today-${id}`, tip(n)))
          .on_click((_e, cx) => {
            go();
            cx.notify();
          })
          .child(says)
          .child(div().text_color(t.muted).child(figures(n, TEXT))),
      ),
    );
}

// Over the side column, on the baseline of a headline `size` large. `numbers` can have nothing to say, and then the line only holds its place.
export const numbersOver = (t, view) =>
  h_flex()
    .w_full()
    .h(Math.round(view.at.headline * 1.2))
    .items_baseline()
    .child(div().w(0).overflow_hidden().text_size(view.at.headline).line_height(1.2).child("\u200b"))
    .children([numbers(t, view, view.at.side + BESIDE)].filter(Boolean));
