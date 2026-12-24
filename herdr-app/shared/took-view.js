// How long what shipped took, as a line you can see the length of, on the sidebar's card and on the Activity page.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clock, daysAgo, duration, longDay } from "./format.js";
import { textPx } from "./lines.js";
import { TEXT, lookOf } from "./look.js";
import { lengthOf, partsOf, slowOf, tookFrom } from "./ship-times.js";
import { tipOn } from "./tip.js";

// How long it took, as the line the agent's steps are on (steps-view.js), drawn to scale: green where it was being built, gray where
// it waited, faint where nobody knows which, a dot where one turned to the other, and at the end the one that's live. Under it when that
// began, how long it was, and when it went live. Each of the times is on hover.
const HIGH = 10,
  LINE = 2,
  AT = 6,
  LIVE = 8,
  LEAST = 260;
export const TOOK_ROOM = 308; // Long enough on a page, where one across all of it would be the loudest thing there.
// The words in the middle, longest first. Whether it mostly waited is the part you'd act on, and the line shows how much.
function tookWords(took) {
  const long = duration(lengthOf(took)),
    waited = partsOf(took)
      .filter(({ wait }) => wait)
      .reduce((sum, { ms }) => sum + ms, 0),
    wait = `, ${waited * 2 > lengthOf(took) ? "mostly" : "partly"} waiting`;
  return [...(slowOf(took) ? [`Live in ${long}${wait}`, `${long}${wait}`] : []), `Live in ${long}`];
}
// As one line, or none for what the log has no times of.
export function tookLine(t, id, { took }, room = TOOK_ROOM) {
  if (!took) return [];
  const { steps, faint } = lookOf(t),
    wide = Math.max(LEAST, room),
    names = ["asked", "started", "ready", "live"].filter((name) => took[name]),
    from = took[names[0]].at,
    all = took.live.at - from;
  const x = names.map((name) => Math.round(AT / 2 + ((wide - AT / 2 - LIVE / 2) * (took[name].at - from)) / all)),
    long = (i) => x[i + 1] - x[i] >= LIVE;
  if (!long(0)) x[1] = x[0];
  // A wait too short to see goes with the building beside it, or it's a nick in the line.
  const color = names
    .slice(0, -1)
    .map((name, i) =>
      name === "started" || !long(i)
        ? steps.done
        : name === "ready" || names[i + 1] === "started"
          ? steps.next
          : steps.ahead,
    );
  const pieces = color.map((fill, i) =>
    div()
      .absolute()
      .left(x[i])
      .w(x[i + 1] - x[i])
      .top((HIGH - LINE) / 2)
      .h(LINE)
      .bg(fill),
  );
  // One that would touch the next is left to it.
  const dots = color.flatMap((fill, i) =>
    long(i)
      ? [
          div()
            .absolute()
            .left(x[i] - AT / 2)
            .top((HIGH - AT) / 2)
            .size(AT)
            .rounded_full()
            .bg(names[i] === "asked" ? steps.next : steps.done),
        ]
      : [],
  );
  const before = daysAgo(from, took.live.at),
    began = before
      ? `${
          before < 7
            ? longDay(from).slice(0, 3)
            : longDay(from)
                .split(", ")[1]
                .replace(/^(\w{3})\w*/, "$1")
        } ${clock(from)}`
      : clock(from),
    ended = clock(took.live.at);
  const left = wide - textPx(began, TEXT) - textPx(ended, TEXT) - 24,
    words = tookWords(took),
    side = () => div().flex_1();
  return [
    v_flex()
      .id(`${id}-took`)
      .w(wide)
      .mt(4)
      .gap(2)
      .map(tipOn(t, `${id}-took`, tookFrom(took)))
      .child(
        div()
          .relative()
          .w(wide)
          .h(HIGH)
          .flex_none()
          .children([...pieces, ...dots])
          .child(
            div()
              .absolute()
              .right(0)
              .top((HIGH - LIVE) / 2)
              .size(LIVE)
              .rounded_full()
              .bg(t.finished),
          ),
      )
      .child(
        h_flex()
          .w(wide)
          .gap(12)
          .whitespace_nowrap()
          .text_size(TEXT)
          .text_color(faint)
          .child(side().child(began))
          .child(
            div()
              .flex_none()
              .text_color(t.muted)
              .child(words.find((one) => textPx(one, TEXT) <= left) ?? words.at(-1)),
          )
          .child(side().text_right().child(ended)),
      ),
  ];
}
