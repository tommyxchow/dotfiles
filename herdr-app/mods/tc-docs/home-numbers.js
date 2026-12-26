// Today, first in Home's side column and level with the headline: a heading that opens the doc called Today, and under it a few numbers of the day, each
// a line that opens the page it's from: how much you decided, how many docs came to read, and how fast things went live. Only what no other
// part of Home says: what shipped is under Finished, and what went wrong has a section. With nothing to count yet it says what's in the doc.
// With no side column beside the headline, the way to the doc ends the headline's row, while there's room, and it has no numbers then.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { home, shared } from "herdr";
import { slash } from "./shared/doc-paths.js";
import { openActivity, openDoc, openPage } from "./shared/docs-open.js";
import { DOC_LIST, TODAY } from "./shared/docs-page.js";
import { figures, figuresPx } from "./shared/figures.js";
import { duration } from "./shared/format.js";
import { drawnPx, textPx } from "./shared/lines.js";
import { TEXT } from "./shared/look.js";
import { lightsWords } from "./shared/motion.js";
import { lengthOf, middle } from "./shared/ship-times.js";
import { only } from "./shared/projects.js";
import { shippedOn } from "./shared/shipped.js";
import { tipOn } from "./shared/tip.js";
import { decidedOn, docsOn } from "./shared/today.js";
import { LINE_PAD, heading, line, rows, section } from "./home-parts.js";
import { isTodayUp } from "./tidy-tabs.js";

const MINUTE = 60_000,
  IN_IT = "What to try, what waits and what went live";
// Each counts as the page it opens does: Activity's own counts, and Analytics' time from being asked for to being live.
const NUMBERS = [
  {
    id: "decided",
    says: "You decided",
    of: ({ decisions }, now) => decidedOn(decisions ?? [], now).length,
    go: () => openActivity("decided"),
  },
  {
    id: "read",
    says: "New docs",
    of: ({ entries }, now) => docsOn(entries, now).length,
    go: () => openActivity("read"),
  },
  {
    id: "live",
    says: "Usual time to ship",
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

// The way to Today, while there is one and you haven't unpinned it.
function todayAt() {
  const path = TODAY.replace("~", slash(home()));
  return isTodayUp() && (shared(DOC_LIST) ?? []).some((doc) => doc.path === path) ? path : null;
}

export function today(view) {
  const { at, log } = view;
  if (!at.two || !log.ready) return null; // Until the log is read it has its bars (home-skeleton.js).
  const path = todayAt(),
    shown = numbersIn(log);
  if (!shown.length && (!path || at.board)) return null; // A board has the way there at the headline.
  view.lists?.("today", () =>
    shown.length
      ? shown.map(({ says, n }) => ({ lines: [drawnPx(says, TEXT)], end: figuresPx(n, TEXT), up: LINE_PAD }))
      : [{ lines: [drawnPx(IN_IT, TEXT)], up: LINE_PAD }],
  );
  const open = path && { says: "Open", go: () => openDoc(path) };
  return (t) =>
    section(
      "today",
      heading(t, "today", "Today", null, open, shown.length && path ? IN_IT : null),
      rows(
        LINE_PAD,
        ...(shown.length
          ? shown.map(({ id, says, n, tip, go }) =>
              line(t, `today-${id}`, go)
                .map(tipOn(t, `today-${id}`, tip?.(n)))
                .child(div().flex_1().text_color(t.foreground).child(says))
                .child(div().flex_none().text_color(t.foreground).child(figures(n, TEXT))),
            )
          : [line(t, "today-in-it", open.go).child(div().min_w(0).truncate().text_color(t.dim).child(IN_IT))]),
      ),
    );
}

const GLYPH = 13,
  GAP = 5,
  NAME = "Today",
  BESIDE = 24; // From the headline's words, at least.
// At the end of the headline's row, which leaves it `left`.
export function todayLink(t, left) {
  const path = left >= BESIDE + GLYPH + GAP + textPx(NAME, TEXT) ? todayAt() : null;
  return (
    path &&
    h_flex()
      .id("today-doc")
      .flex_none()
      .ml_auto()
      .gap(GAP)
      .items_baseline() // The word's, so it stands on the headline's own line.
      .text_size(TEXT)
      .text_color(t.muted)
      .map(lightsWords(t, "today-doc"))
      .map(tipOn(t, "today-doc", IN_IT))
      .on_click((_e, cx) => {
        openDoc(path);
        cx.notify();
      })
      .child(svg("mods/tc-docs/file-text.svg").size(GLYPH).flex_none().self_center())
      .child(NAME)
  );
}
