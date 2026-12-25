// The last things you decided, each with what was asked. Activity has all of them.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { entryMenu } from "./shared/activity-view.js";
import { idPx } from "./shared/decided-view.js";
import { answered, capital, flat, shownLetter } from "./shared/decision.js";
import { openActivity } from "./shared/docs-open.js";
import { drawnPx } from "./shared/lines.js";
import { leftOut, projectIn, usualIn } from "./shared/projects.js";
import { TEXT, lookOf } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";
import { decidedOn } from "./shared/today.js";
import { putOut } from "./shared/motion.js";
import { WORDS, heading, line, placeIn, placePx, pressable, rows, section, spread, spreadOut } from "./home-parts.js";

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
      its = placePx(entry, usual),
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
                    .children(placeIn(t, entry, usual).map((el) => el.h(WORDS).line_height(`${WORDS}px`))),
                )
                .when(Boolean(pick), (e) => e.child(spreadOut(pick.lines).text_color(t.foreground))),
            );
        }),
      ),
    );
}
