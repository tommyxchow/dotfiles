// What the day came to, in words: what shipped, what you decided, and what went wrong and still is. Today's counts are
// beside them (home-side.js), and Activity has all of it with each one's story.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { dayOf } from "./shared/activity.js";
import { entryMenu, kindIcon } from "./shared/activity-view.js";
import { idPx } from "./shared/decided-view.js";
import { answered, capital, flat, shownLetter } from "./shared/decision.js";
import { openActivity } from "./shared/docs-open.js";
import { clock, day, daysAgo, longDay } from "./shared/format.js";
import { drawnPx, textPx, wide } from "./shared/lines.js";
import { inRepo, leftOut, projectIn, usualIn } from "./shared/projects.js";
import { TEXT, lookOf } from "./shared/look.js";
import { failureIn, isDismissed, whoHas } from "./shared/failures.js";
import { FIX_PX, FIX_TALL, failureLine, failureMenu, rowButton } from "./shared/failure-view.js";
import { shippedIn, shippedOn } from "./shared/shipped.js";
import { tipOn } from "./shared/tip.js";
import { decidedOn } from "./shared/today.js";
import { putOut } from "./shared/motion.js";
import { tookSays } from "./shared/ship-times.js";
import { LINE_PAD, WORDS, heading, line, pressable, rows, section, spread, spreadOut } from "./home-parts.js";

// The newest that shipped, by day, as [{ at, rows }] with no more than `most` rows in all.
const byDay = (entries, most) =>
  [...Map.groupBy(shippedIn(entries, most), ({ entry }) => dayOf(entry.at)).values()].map((rows) => ({
    at: rows[0].entry.at,
    rows,
  }));
// "Yesterday", or a day by its name and date.
const dayName = (at, now) => (daysAgo(at, now) === 1 ? "Yesterday" : longDay(at));

// The project a row is from, before its time, but for the `usual` one of its list.
const from = (t, entry, usual) => {
    const place = inRepo(entry, false, usual);
    return place ? [div().flex_none().text_color(t.dim).child(place)] : [];
  },
  fromPx = (entry, usual) => {
    const place = inRepo(entry, false, usual);
    return place ? textPx(place, TEXT) + 10 : 0;
  };

const AREA_MOST = 92;
export function shipped(view) {
  const told = ({ repo }, area) => repo?.toLowerCase() === area.toLowerCase(); // Its first column can be the project already.
  const now = Date.now(),
    days = byDay(view.log.entries, view.at.rows.shipped),
    room = view.at.main;
  if (!days.length) return null;
  const today = daysAgo(days[0].at, now) <= 0,
    says = today ? `${shippedOn(view.log.entries, now).length} today` : dayName(days[0].at, now),
    usual = usualIn(
      view.rest,
      "shipped",
      days.flatMap(({ rows: some }) => some.map((row) => projectIn(row.entry))),
    );
  const area = Math.min(
      AREA_MOST,
      Math.max(...days.flatMap(({ rows: some }) => some.map((row) => textPx(row.area, TEXT) + 2))),
    ),
    left = room - area - 10;
  const row = (t, { entry, area: about, words }) => {
    const id = `shipped-${entry.id}`,
      at = clock(entry.at);
    // With the project where the row leaves it out.
    const under = [entry.took && tookSays(entry.took), leftOut(projectIn(entry), false, usual)]
      .filter(Boolean)
      .join(", ");
    return line(t, id, () => openActivity(`shipped/${entry.id}`))
      .map(entryMenu(entry, (cx) => putOut(t, cx)))
      .map(
        tipOn(
          t,
          id,
          wide(words, TEXT) > left - wide(at, TEXT) - 10 - (told(entry, about) ? 0 : fromPx(entry, usual))
            ? { title: words, under }
            : under,
        ),
      )
      .child(div().w(area).flex_none().truncate().text_color(t.dim).child(about))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(words))
      .children(told(entry, about) ? [] : from(t, entry, usual))
      .child(div().flex_none().text_color(t.dim).child(at));
  };
  view.lists?.("shipped", () =>
    days.flatMap(({ at, rows: some }, i) => [
      ...(i ? [{ lines: [drawnPx(dayName(at, now), TEXT)], up: 10, low: 4 }] : []),
      ...some.map(({ entry, area: about, words }) => ({
        tag: area,
        lines: [drawnPx(words, TEXT)],
        end: drawnPx(clock(entry.at), TEXT) + (told(entry, about) ? 0 : fromPx(entry, usual)),
        up: LINE_PAD,
      })),
    ]),
  );
  // The same number as Today beside it, HQ's row and Activity's filter. On a day with nothing yet, that of the last one that had something.
  return (t) =>
    section(
      "shipped",
      heading(t, "shipped", "Shipped", says, {
        says: "See all",
        go: () => openActivity("shipped"),
      }),
      rows(
        LINE_PAD,
        ...days.flatMap(({ at, rows: some }, i) => [
          ...(i
            ? [
                div()
                  .id(`shipped-day-${dayOf(at)}`)
                  .pt(10)
                  .pb(4)
                  .text_color(t.dim)
                  .child(dayName(at, now)),
              ]
            : []),
          ...some.map((one) => row(t, one)),
        ]),
      ),
    );
}

// ---- what you decided

// Reading every answer back out of the log takes a few milliseconds, so it's done once for each reading of the log. The
// last answer to a question counts, so they're read oldest first.
const known = new WeakMap();
// "Push it" over "Hold it" is a yes to the one thing asked and says nothing on its own, so Activity has those. It's the
// first of two choices, in no words but the yes and a verb, and the other is a no. A no is told, also when it was the first
// choice, like "Keep them" over "Delete them", and so is a yes with more to it.
const YES = /^(?:yes\b[,:]? ?)?(?:\S+ (?:it|them|this|that))?$/i,
  NO = /^(?:no|not|don['’]t|hold|keep|leave|skip|wait)\b/i;
const isApproval = ({ pick, says, over }) =>
  pick === "a" && over.length === 1 && Boolean(says) && YES.test(flat(says)) && NO.test(flat(over[0].says));
const tagOf = ({ id, pick }) => (id ? `${id}${shownLetter(pick)}` : "");
function answersIn(entries) {
  if (!known.has(entries))
    known.set(
      entries,
      answered(entries.filter((entry) => entry.kind === "decided").reverse()).filter((one) => !isApproval(one)),
    );
  return known.get(entries);
}
// What was asked, quiet, then what was picked, which is the bright one the eye lands on. The pick takes a
// second line first where there's room for one.
export function decided(view) {
  const shown = answersIn(view.log.entries).slice(0, view.at.rows.decided),
    entryOf = (one) => view.log.entries.find(({ id }) => id === one.entry) ?? {};
  if (!shown.length) return null;
  const many = decidedOn(view.log.decisions).length; // More than the list can hold, which has no yes to a single thing.
  const usual = usualIn(
    view.rest,
    "decided",
    shown.map((one) => projectIn(entryOf(one))),
  );
  const wideId = Math.max(...shown.map((one) => idPx(tagOf(one)))),
    room = view.at.side - wideId - 10,
    sizes = [];
  const words = shown.map((one) => {
    const entry = entryOf(one),
      says = capital(flat(one.says || one.note)),
      its = fromPx(entry, usual),
      pick = says && spread(view.spare, says, TEXT, room),
      ask = spread(view.spare, capital(one.title), TEXT, room - its);
    sizes.push({
      tag: wideId,
      lines: [ask, pick].flatMap((some) => some?.lines ?? []).map((words) => drawnPx(words, TEXT)),
      up: 6,
    });
    return {
      one,
      entry,
      ask,
      pick,
      cut: ask.cut || pick?.cut,
      says,
      hidden: leftOut(projectIn(entry), false, usual),
    };
  });
  view.lists?.("decided", () => sizes);
  return (t) =>
    section(
      "decided",
      heading(t, "decided", "You decided", many ? `${many} today` : null, {
        says: "See all",
        go: () => openActivity("decided"),
      }),
      rows(
        6,
        ...words.map(({ one, entry, says, ask, pick, cut, hidden }) => {
          const id = `decided-${one.row}`;
          return pressable(t, id, h_flex().py(6).gap(10).items_start(), () => openActivity(`decided/${one.entry}`))
            .map(entry.id ? entryMenu(entry, (cx) => putOut(t, cx)) : (el) => el)
            .map(tipOn(t, id, (cut || hidden) && { title: one.title, under: [says, hidden].filter(Boolean) }))
            .child(div().w(wideId).flex_none().whitespace_nowrap().text_color(t.dim).child(tagOf(one)))
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .child(
                  h_flex()
                    .gap(10)
                    .items_start()
                    .text_color(says ? lookOf(t).faint : t.foreground)
                    .child(spreadOut(ask.lines).flex_1())
                    .children(from(t, entry, usual).map((el) => el.h(WORDS).line_height(`${WORDS}px`))),
                )
                .when(Boolean(pick), (e) => e.child(spreadOut(pick.lines).text_color(t.foreground))),
            );
        }),
      ),
    );
}

// ---- what went wrong and still is

const isPush = ({ id }) => id.startsWith("failed-");

// One that passed again is over, and Today's count says so, so this is only there when something is left to look at: a push CI
// failed until one passes, and anything else, which nothing says the end of, for its day.
// One the page lists as a failed push already isn't said twice.
export function wrong(view) {
  const now = Date.now(),
    listed = new Set(view.loose.flatMap(({ failure }) => failure?.runs ?? [])),
    open = view.rest.keepAll(
      `wrong ${view.scope}`,
      view.log.entries.filter(
        (entry) =>
          entry.kind === "wrong" &&
          !entry.fixed &&
          (isPush(entry)
            ? !entry.links?.some((link) => listed.has(link)) &&
              !failureIn(entry)?.runs.some((run) => isDismissed(run, now))
            : daysAgo(entry.at, now) <= 0),
      ),
      (entry) => entry.id,
    ); // One that's over waits for the pointer to go.
  if (!open.length) return null;
  const shown = open.slice(0, 3),
    room = view.at.side - 14 - 10,
    sizes = [];
  const words = shown.map((entry) => {
    const at = day(entry.at),
      failure = failureIn(entry, view.crew.all.find(({ name }) => name === entry.by)?.address),
      has = failure && whoHas(failure),
      said = spread(view.spare, entry.title, TEXT, room - wide(at, TEXT) - 10 - fromPx(entry));
    sizes.push({
      mark: true,
      lines: said.lines.map((words) => drawnPx(words, TEXT)),
      end: drawnPx(at, TEXT) + fromPx(entry),
      up: LINE_PAD,
      under: has && {
        wide: drawnPx(`${has.says} · ${failure.title}`, TEXT),
        button: has.can ? [FIX_PX, FIX_TALL] : null,
      },
    });
    return { entry, at, failure, ...said };
  });
  view.lists?.("wrong", () => sizes);
  return (t) =>
    section(
      "wrong",
      heading(t, "wrong", "Went wrong", open.length, { says: "See all", go: () => openActivity("wrong") }),
      rows(
        LINE_PAD,
        ...words.map(({ entry, at, failure, lines, cut }) => {
          const id = `wrong-${entry.id}`;
          const row = pressable(t, id, h_flex().py(LINE_PAD).gap(10).items_start(), () =>
            openActivity(`wrong/${entry.id}`),
          )
            .map(tipOn(t, id, cut ? entry.title : null))
            .child(h_flex().h(WORDS).flex_none().items_center().child(kindIcon(t, "wrong")))
            .child(spreadOut(lines).flex_1().text_color(t.foreground))
            .children(from(t, entry).map((el) => el.line_height(`${WORDS}px`)))
            .child(div().flex_none().line_height(`${WORDS}px`).text_color(t.dim).child(at));
          return failure ? withFix(t, id, row, failure) : row;
        }),
      ),
    );
}
// Under it who has it and what was pushed, in line with its words, and Fix it.
const withFix = (t, id, row, failure) =>
  v_flex()
    .map(failureMenu(t, failure))
    .child(row)
    .child(
      h_flex()
        .pl(14 + 10)
        .gap(8)
        .items_center()
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .text_color(t.muted)
            .children(failureLine(t, failure, undefined, failure.title)),
        )
        .children([rowButton(t, id, failure)].filter(Boolean)),
    );
