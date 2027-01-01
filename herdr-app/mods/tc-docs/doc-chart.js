// The interactive view of a table in Docs.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { iconButton, shortButton, switcher } from "./shared/buttons.js";
import { chartNumber, seriesColor } from "./shared/chart-math.js";
import { AXIS, Pointed, seriesPlot } from "./shared/charts.js";
import { figures, figureWidth } from "./shared/figures.js";
import { textPx } from "./shared/lines.js";
import { distance, ROW, TEXT, chartSize, mix, textStyle } from "./shared/look.js";
import { panelKeys, NO_FILL } from "./shared/motion.js";
import { thousands } from "./shared/format.js";
import { tipOn } from "./shared/tip.js";
import { factsLine } from "./shared/facts-line.js";
import { spaced } from "./shared/spaced.js";

const states = new WeakMap();
function stateOf(chart) {
  if (!states.has(chart))
    states.set(chart, {
      pointed: new Pointed((cx) => cx.notify()),
      hidden: new Set(),
      page: 0,
      widths: chart.parts.map(
        ({ cells }) =>
          Math.ceil(
            cells.reduce((w, cell) => Math.max(w, chart.kind === "bar" ? chartNumber(cell).length : cell.length), 1) *
              figureWidth(TEXT),
          ) + 5,
      ),
      last: chart.names.findLastIndex((_, i) => chart.parts.some(({ values, limit }) => !limit && values[i] !== null)),
    });
  return states.get(chart);
}

const choices = [
  { id: "chart", label: "Chart" },
  { id: "table", label: "Table" },
];
const TALL = chartSize.tall,
  LEGEND = 26,
  ABOVE = 14,
  PAD = 5;
const keyPress = (press) => (e, cx) => {
  if (e.is_held || (e.key !== "enter" && e.key !== "space")) return;
  cx.stop_propagation();
  press(cx);
};
function layout(chart, room) {
  const { widths } = stateOf(chart);
  const across = Math.min(widths.length, Math.max(1, Math.floor(room / (Math.max(...widths) + 112))));
  const sizes = chart.parts.map(({ name }, k) =>
    Math.min(Math.floor(room / across), textPx(name, TEXT) + widths[k] + 42),
  );
  let rows = 1,
    used = 0;
  for (const w of sizes) {
    if (used + w > room) {
      rows++;
      used = 0;
    }
    used += w;
  }
  const above = ABOVE + (chart.event ? 20 : 0);
  return { sizes, above, tall: ROW + LEGEND * rows + above + TALL + AXIS };
}

export function docChart(t, id, chart, room, table = false, pick = (_next, _cx) => {}, pager = null) {
  const state = stateOf(chart),
    { pointed, hidden, widths, last } = state,
    { axis, unit, parts, names } = chart,
    at = pointed.at ?? last,
    colors = parts.map((_, k) => {
      const color = seriesColor(t, chart, k);
      return state.over == null || state.over === k ? color : mix(t.background, color, 0.36);
    }),
    title = [axis, table ? "" : names[at]].filter(Boolean).join(" "),
    heading = spaced(title, unit),
    change = (next, cx) => {
      if (next === table) return;
      if (next && pointed.at !== null) state.page = Math.floor(pointed.at / ROWS);
      pointed.at = null;
      state.over = null;
      pick(next, cx);
    };
  const top = h_flex()
    .w(room)
    .h(ROW)
    .flex_none()
    .items_center()
    .gap(distance.next)
    .child(
      div()
        .flex_1()
        .min_w(0)
        .text_size(TEXT)
        .child(factsLine(t, heading))
        .map(tipOn(t, `row-${id}`, heading, { cut: TEXT })),
    )
    .children(pager ? [pager] : [])
    .child(
      div()
        .id(`chart-view-${id}`)
        .tab_index(0)
        .role("button")
        .accessibility_label(table ? "Show chart" : "Show table")
        .border(2)
        .border_color(NO_FILL)
        .mr(-2) // Its own line, which shows with the keyboard on it, is outside.
        .rounded(5)
        .focus((s) => s.border_color(t.focus))
        .map(
          panelKeys(
            t,
            keyPress((cx) => change(!table, cx)),
          ),
        )
        .child(
          switcher(`chart-as-${id}`, choices, table ? "table" : "chart", t, (mode, cx) => change(mode === "table", cx)),
        ),
    );
  if (table) return top;
  const { sizes, above } = layout(chart, room);
  const legend = h_flex()
    .ml(-PAD - 1)
    .w(room)
    .flex_wrap()
    .items_center()
    .children(
      parts.map(({ name, cells }, k) => {
        const off = hidden.has(k),
          value = off ? "" : (chart.kind === "bar" ? chartNumber(cells[at]) : cells[at]) || "–",
          toggle = (cx) => {
            state.over = null;
            if (off) hidden.delete(k);
            else hidden.add(k);
            cx.notify();
          };
        return shortButton(t, `series-${id}-${k}`, LEGEND, { pad: PAD, color: off ? t.dim : t.muted })
          .w(sizes[k])
          .gap(distance.icon)
          .tab_index(0)
          .role("button")
          .accessibility_label(name)
          .border_1()
          .border_color(NO_FILL)
          .focus((s) => s.border_color(t.focus))
          .on_hover((over, cx) => {
            if (off || (!over && state.over !== k)) return;
            state.over = over ? k : null;
            cx.notify();
          })
          .on_click((_e, cx) => toggle(cx))
          .map(panelKeys(t, keyPress(toggle)))
          .child(
            div()
              .size(9)
              .flex_none()
              .rounded_full()
              .border_1()
              .border_color(off ? t.dim : colors[k])
              .when(!off, (e) => e.bg(colors[k])),
          )
          .child(
            div()
              .truncate()
              .flex_1()
              .min_w(0)
              .text_size(TEXT)
              .child(name)
              .map(tipOn(t, `series-name-${id}-${k}`, name, { cut: TEXT })),
          )
          .child(h_flex().w(widths[k]).flex_none().text_color(t.foreground).child(figures(value, TEXT)));
      }),
    );
  return v_flex()
    .id(`chart-body-${id}`)
    .on_hover((over, cx) => {
      if (!over) pointed.leave(pointed.at, cx, `plot-${id}`);
    })
    .w(room)
    .flex_none()
    .child(top)
    .child(legend)
    .child(
      div()
        .pt(above)
        .child(seriesPlot(t, `plot-${id}`, { chart, room, tall: TALL, pointed, colors, hidden, current: at })),
    );
}

export const asTable = (chart, changed) => stateOf(chart).table ?? changed;

// Thousands of Markdown rows in one TextView take longer than Herdr lets a draw run.
// Keep the real header, and translate change and Find marks into the page of rows on screen.
const pages = new WeakMap(),
  ROWS = 16;
export function tablePage(block, chart, hit = null) {
  if (chart.names.length <= 100) return null;
  if (!pages.has(block)) {
    const starts = [];
    for (let at = 0; at < block.text.length;) {
      starts.push(at);
      const end = block.text.indexOf("\n", at);
      if (end < 0) break;
      at = end + 1;
    }
    pages.set(block, { starts });
  }
  const cache = pages.get(block),
    { starts } = cache,
    count = starts.length - 2;
  let index = stateOf(chart).page;
  if (hit !== null) {
    let low = 0,
      high = count - 1;
    while (low < high) {
      const row = Math.ceil((low + high) / 2);
      if (starts[row + 2] <= hit) low = row;
      else high = row - 1;
    }
    index = Math.floor(low / ROWS);
  }
  const first = Math.min(index, Math.floor((count - 1) / ROWS)) * ROWS;
  if (cache.current?.first === first) return cache.current;
  const last = Math.min(first + ROWS, count),
    head = starts[2],
    from = starts[first + 2],
    end = starts[last + 2] ?? block.text.length,
    shift = from - head;
  return (cache.current = {
    first,
    last,
    count,
    offset: (at) => (at < head ? at : at < from ? -1 : at - shift),
    source: (at) => (at < head ? at : at + shift),
    // Matches arrive in source order. Only translate those on this page and the repeated header.
    matches: (hits, woven) => {
      const before = (edge) => {
        let low = 0,
          high = hits.length;
        while (low < high) {
          const i = (low + high) >> 1,
            at = hits[i].from;
          if ((woven ? woven.to(at) : at) < edge) low = i + 1;
          else high = i;
        }
        return low;
      };
      return first
        ? hits.slice(0, before(head)).concat(hits.slice(before(from), before(end)))
        : hits.slice(0, before(end));
    },
    block: { kind: "table", text: block.text.slice(0, head) + block.text.slice(from, end).trimEnd() },
    marks: (all) =>
      all.flatMap(([a, b, ...rest]) => [
        ...(a < head ? [[a, Math.min(head, b), ...rest]] : []),
        ...(b > from && a < end ? [[Math.max(from, a) - shift, Math.min(b, end) - shift, ...rest]] : []),
      ]),
  });
}

function pageButtons(t, id, chart, range, resize) {
  const { first, last, count } = range;
  const button = (by, enabled) => {
    const side = by < 0 ? "left" : "right",
      label = by < 0 ? "Previous rows" : "Next rows";
    const turn = (cx) => {
      stateOf(chart).table = true;
      stateOf(chart).page = first / ROWS + by;
      resize();
      cx.notify();
    };
    return iconButton(`chart-rows-${side}-${id}`, `mods/tc-docs/arrow-${side}.svg`, enabled, t, turn, label).when(
      enabled,
      (e) =>
        e
          .tab_index(0)
          .border_1()
          .border_color(NO_FILL)
          .focus((s) => s.border_color(t.focus))
          .map(panelKeys(t, keyPress(turn))),
    );
  };
  return h_flex()
    .items_center()
    .flex_none()
    .gap(distance.near)
    .child(button(-1, first > 0))
    .child(figures(`${thousands(first + 1)}–${thousands(last)} / ${thousands(count)}`, TEXT).text_color(t.muted))
    .child(button(1, last < count));
}

// The page already gives things that follow the hand their own views. Keep the switch in the same place in either view.
export function chartPiece(t, id, chart, room, page, hash, table, draw, resize, range = null) {
  const choose = (next) => {
    stateOf(chart).table = next;
    resize();
  };
  const body = v_flex().w(room).flex_none().pt(distance.blocks);
  if (table)
    return body
      .child(
        docChart(
          t,
          id,
          chart,
          room,
          true,
          (next, cx) => {
            choose(next);
            cx.notify();
          },
          range && pageButtons(t, id, chart, range, resize),
        ),
      )
      .child(draw());
  const row = (t) => docChart(t, id, chart, room, false, (next) => page.onPage(() => choose(next)));
  const look = `${room}:${hash}`;
  return body
    .pb(distance.blocks)
    .child(page.views.part(t, `chart-${id}`, row, div().w(room).h(layout(chart, room).tall), { alone: true, look }));
}
