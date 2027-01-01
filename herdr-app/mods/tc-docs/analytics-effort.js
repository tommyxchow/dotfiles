// "Where the usage went" by lane (shared/lanes.js), on Analytics once it's in more than one: a bar for this week, last week's thin and faint under
// it on the same scale, and what each lane and each of its projects used and shipped beside them. bin/analytics.mjs has the numbers of each
// project, and what's in which lane is known here. HQ works for all of them, so its own is a part by itself.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { periodOf, usd } from "./analytics-says.js";
import { SMALL, hue } from "./shared/charts.js";
import { figures } from "./shared/figures.js";
import { thousands } from "./shared/format.js";
import { EVERYDAY } from "./shared/lanes.js";
import { textPx } from "./shared/lines.js";
import { TEXT, distance } from "./shared/look.js";
import { lanesAmong, laneOf } from "./shared/projects.js";
import { tipOn } from "./shared/tip.js";

const TALL = 36,
  THIN = 10,
  APART = 2, // Between two parts of a bar.
  NAMES = 24, // Over it, for theirs.
  ROW = 26,
  CELL = 72,
  DOT = 8,
  SAME = 0.05; // Within this much of last week's part it's as much as then.
const sum = (list) => list.reduce((all, n) => all + n, 0),
  percent = (n) => (n > 0 && n < 0.005 ? "under 1%" : `${Math.round(n * 100)}%`);

// { all, lanes, isCompared }: each lane with something this week or the last as { name, dollars, share, was, shipped, inside }, `was` its part of
// last week's, and `inside` its projects, the most used first. Null where one alone has everything, which the days say better.
export function effortIn({ effort = null }) {
  if (!effort) return null;
  const used = effort.projects.filter(({ dollars, before }) => dollars || before),
    named = used.filter(({ name }) => name).map(({ name }) => name),
    those = lanesAmong(named, used.length > named.length ? [EVERYDAY] : []);
  if (those.length < 2) return null;
  const parts = [...used, ...(effort.hq ? [effort.hq] : [])],
    all = sum(parts.map(({ dollars }) => dollars)),
    before = sum(parts.map((one) => one.before ?? 0)),
    isCompared = before > 0;
  if (!all) return null;
  const part = (name, its, inside = []) => {
    const dollars = sum(its.map((one) => one.dollars));
    return {
      name,
      dollars,
      share: dollars / all,
      was: isCompared ? sum(its.map((one) => one.before)) / before : null,
      shipped: sum(its.map(({ shipped = 0 }) => shipped)),
      inside,
    };
  };
  return {
    all,
    isCompared,
    lanes: [
      ...those.map(({ name, inside }) => {
        const its = used.filter((one) => laneOf(one.name) === name);
        return part(name, its, inside.length ? its.filter((one) => one.name && one.dollars) : []);
      }),
      ...(effort.hq ? [part("HQ", [effort.hq])] : []),
    ],
  };
}
export function effortSays({ all, lanes }, span) {
  const top = lanes.reduce((most, one) => (one.share > most.share ? one : most)),
    then = `last ${periodOf(span)}`,
    than =
      top.was === null
        ? ""
        : Math.abs(top.share - top.was) < SAME
          ? `, about as ${then}`
          : `, ${top.share > top.was ? "up" : "down"} from ${percent(top.was)} ${then}`,
    unknown = span.usage.unpriced ? " A model with no known price was used too, and isn't in here." : "";
  return `${usd(all)} at API prices, ${percent(top.share)} of it on ${top.name}${than}.${unknown}`;
}

// How wide each part is, none so thin that it's gone, and together as wide as the bar.
export function widthsOf(parts, wide) {
  const room = wide - APART * (parts.filter(Boolean).length - 1),
    out = parts.map((one) => (one ? Math.max(2, Math.round(room * one)) : 0)),
    most = out.indexOf(Math.max(...out));
  out[most] += room - sum(out);
  return out;
}
// Where each name goes, at the start of its own part, or null where that's narrower than it. The last one may start before its part, up to where the
// name before it ends. The list beside the bar has them all.
export function namesOver(widths, px, wide) {
  const last = widths.findLastIndex(Boolean);
  let x = 0,
    free = 0;
  return widths.map((width, i) => {
    if (!width) return null;
    const at = i === last ? Math.min(x, wide - px[i]) : x,
      fits = i === last ? at >= free : px[i] <= width;
    x += width + APART;
    if (fits) free = at + px[i] + distance.blocks;
    return fits ? at : null;
  });
}

// `chart` and `list` are how much room the two have, one over the other when `stacked`, and `low` how tall it is at least.
export function effortDrawn(t, { lanes, isCompared }, span, { room, chart, list, apart, stacked, low }) {
  const period = periodOf(span),
    says = [`This ${period}`, `Last ${period}`],
    when = Math.max(...says.map((one) => textPx(one, TEXT))) + distance.blocks,
    wide = (stacked ? room : chart) - when,
    color = (k) => hue(t, "usage", k);
  const bar = (id, of, tall, fade) => {
    const widths = widthsOf(lanes.map(of), wide);
    return h_flex()
      .w(wide)
      .h(tall)
      .gap(APART)
      .children(
        lanes.flatMap((lane, k) =>
          widths[k]
            ? [
                div()
                  .id(`effort-${id}-${k}`)
                  .w(widths[k])
                  .flex_none()
                  .h_full()
                  .rounded(3)
                  .bg(color(k))
                  .opacity(fade)
                  .map(tipOn(t, `effort-${id}-${k}`, `${lane.name} ${percent(of(lane))}`)),
              ]
            : [],
        ),
      );
  };
  const line = (words, tall, drawn, quiet = false) =>
    h_flex()
      .h(tall)
      .items_center()
      .child(
        div()
          .w(when)
          .flex_none()
          .text_color(quiet ? t.dim : t.foreground)
          .child(words),
      )
      .child(drawn);
  const widths = widthsOf(
      lanes.map(({ share }) => share),
      wide,
    ),
    places = namesOver(
      widths,
      lanes.map(({ name, share }) => textPx(name, TEXT) + distance.near + textPx(percent(share), TEXT)),
      wide,
    );
  const names = div()
    .relative()
    .h(NAMES)
    .children(
      lanes.flatMap(({ name, share }, k) =>
        places[k] === null
          ? []
          : [
              h_flex()
                .absolute()
                .top(0)
                .left(when + places[k])
                .gap(distance.near)
                .whitespace_nowrap()
                .child(div().text_color(t.foreground).child(name))
                .child(
                  div()
                    .text_color(t.muted)
                    .child(figures(percent(share), TEXT)),
                ),
            ],
      ),
    );
  const bars = v_flex()
    .w(wide + when)
    .flex_none()
    .text_size(TEXT)
    .child(names)
    .child(
      line(
        says[0],
        TALL,
        bar("now", ({ share }) => share, TALL, 1),
      ),
    )
    .children(
      isCompared
        ? [
            line(
              says[1],
              ROW + 6,
              bar("before", ({ was }) => was, THIN, 0.45),
              true,
            ),
          ]
        : [],
    );
  const hasShipped = lanes.some(({ shipped }) => shipped),
    cell = () => h_flex().w(CELL).flex_none().justify_end();
  // Its color stands beside a lane, since a narrow part of the bar has no name over it.
  const row = ({ name, dollars, shipped }, k = null) =>
    h_flex()
      .h(ROW)
      .items_center()
      .text_color(k === null ? t.muted : t.foreground)
      .child(
        h_flex()
          .w(DOT + (k === null ? 24 : 8))
          .flex_none()
          .children(k === null ? [] : [div().size(DOT).rounded(2).bg(color(k))]),
      )
      .child(
        div()
          .id(`effort-of-${name}`)
          .flex_1()
          .min_w(0)
          .truncate()
          .text_ellipsis_middle()
          .map(tipOn(t, `effort-of-${name}`, name, { cut: TEXT }))
          .child(name),
      )
      .child(
        cell()
          .text_color(k === null ? t.dim : t.muted)
          .child(figures(usd(dollars), TEXT)),
      )
      .children(
        hasShipped
          ? [
              cell()
                .text_color(k === null ? t.dim : t.muted)
                .children(shipped ? [figures(thousands(shipped), TEXT)] : []),
            ]
          : [],
      );
  const table = v_flex()
    .w(stacked ? room : list)
    .flex_none()
    .text_size(TEXT)
    .child(
      h_flex()
        .h(22)
        .text_size(SMALL)
        .text_color(t.dim)
        .child(div().flex_1())
        .child(cell().child("Used"))
        .children(hasShipped ? [cell().child("Shipped")] : []),
    )
    .children(lanes.flatMap((lane, k) => [row(lane, k), ...lane.inside.map((one) => row(one))]));
  return (stacked ? v_flex().gap(distance.groups) : h_flex().items_start().gap(apart))
    .min_h(low)
    .child(bars)
    .child(table);
}
