import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style, text, theme } from "../../test/fake-host.mjs";
import { pageTheme } from "../../pick-theme.mjs";

const { parseDoc } = await loadMod("tc-docs/docs.js");
const read = (text) => parseDoc("chart.md", text).blocks;
const table = "| Run | Before | After |\n|---|---:|---:|\n| A | 1,234.50 | 0 |\n| B | | −4 |\n| C | 7 | 2 |";
const line = "<!-- chart: line, unit: MB -->";

test("lines and their keys use all six series colors in both themes", async () => {
  const { docChart } = await loadMod("tc-docs/doc-chart.js");
  const [{ chart }] = read(`${line}
| Day | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Mon | 1 | 2 | 3 | 4 | 5 | 6 |
| Tue | 2 | 3 | 4 | 5 | 6 | 7 |`);
  for (const t of [pageTheme("dark"), pageTheme("light")]) {
    const view = docChart(t, "six", chart, 640);
    const colors = [t.decided, t.changed, t.waiting, t.finished, t.link, t.foreground];
    assert.deepEqual(
      findAll(view, (n) => n.kind === "paint_path").map((n) => n.arg),
      colors,
    );
    for (const [i, color] of colors.entries()) {
      const [dot] = findAll(find(view, `series-six-${i}`), (n) => style(n, "rounded_full"));
      assert.equal(style(dot, "bg"), color);
    }
  }
});

test("a single series stays one color unless the author marks a row, even when another bar is taller", async () => {
  const { docChart } = await loadMod("tc-docs/doc-chart.js");
  const rows =
    "| Day | Waiting |\n|---|---:|\n| Mon | 320 |\n| Tue | 1080 |\n| Wed | 540 |\n| Thu | 720 |\n| Fri | 420 |";
  const chart = (option = "", data = rows) => read(`<!-- chart: bar, unit: ms${option} -->\n${data}`)[0].chart;
  const t = pageTheme("light");
  const colors = (data) => findAll(docChart(t, "days", data, 640), (n) => n.kind === "paint_path").map((n) => n.arg);
  assert.deepEqual(colors(chart()), [t.decided]);
  const marked = chart(", mark: Mon");
  assert.equal(new Set(colors(marked)).size, 2);
  assert.equal(colors(marked)[0], t.decided);
  const { seriesLayout } = await import("../../shared/chart-math.js");
  assert.deepEqual(
    seriesLayout(marked, 640, 160).bars[0].map(({ i }) => i),
    [0],
  );
  assert.equal(chart(", mark: Missing"), undefined);
  assert.equal(chart(", mark: Mon", rows.replace("Tue", "Mon")), undefined);
  assert.equal(chart(", mark: Mon", rows.replace("320", "")), undefined);
});

test("each bar carries its value instead of a second scale when there is room", async () => {
  const { docChart } = await loadMod("tc-docs/doc-chart.js");
  const [{ chart }] = read(`<!-- chart: bar -->\n${table.replace("1,234.50", "1234.50")}`);
  const draw = (room) => docChart(theme(), "bars", chart, room);
  const bars = text(find(draw(640), "plot-bars"));
  assert.match(bars, /1,234\.50/);
  assert.match(bars, /−4/);
  assert.match(bars, /0/);
  assert.doesNotMatch(text(draw(640)), /1,500/);
  assert.match(text(draw(180)), /1,500/, "a narrow view keeps the scale instead of overlapping numbers");
  find(draw(640), "series-bars-0").handlers.on_click({}, { notify() {} });
  assert.doesNotMatch(text(find(draw(640), "plot-bars")), /1,234\.50/);
});

test("the window ending is marked at the empty fifth install without adding a measurement", async () => {
  const { docChart } = await loadMod("tc-docs/doc-chart.js");
  const rows = Array.from({ length: 50 }, (_, i) => `| ${i + 1} | ${[306, 333, 368, 402][i] ?? ""} |`).join("\n");
  const [{ chart }] = read(`<!-- chart: line, unit: MB, event: 5 = The window ended at install 5 -->
| Install | Before |
|---:|---:|
${rows}`);
  assert.ok(chart);
  assert.equal(chart.parts[0].values[4], null);
  const draw = () => docChart(theme(), "end", chart, 640);
  assert.match(text(draw()), /Install 4 · MB.*Before402.*The window ended at install 5/);
  const plot = find(draw(), "plot-end");
  const x = 4 + (4 * (style(plot, "w") - 8)) / 49;
  assert.ok(Math.abs(style(find(plot, "plot-end-event"), "left") + 4 - x) < 1);
  plot.handlers.on_key_down({ key: "right" }, { notify() {}, stop_propagation() {} });
  assert.match(text(draw()), /Install 5 · MB.*Before–/);
});

test("a named constant limit draws separate dashes at its value and hides with its legend entry", async (t) => {
  const { docChart } = await loadMod("tc-docs/doc-chart.js");
  const marked = `<!-- chart: line, unit: MB, limit: Swap threshold -->
| Install | Script engine | Swap threshold |
|---:|---:|---:|
| 0 | 91 | 192 |
| 1 | 121 | 192 |`;
  const [{ chart }] = read(marked);
  assert.ok(chart);
  assert.equal(chart.scale.high, 192);
  const paint = t.mock.method(globalThis.window, "paint_path");
  const draw = () => docChart(theme(), "engine", chart, 640);
  const view = draw();
  const calls = paint.mock.calls.at(-1).arguments[0].calls;
  const dashes = calls.filter(([op]) => op === "move_to");
  assert.ok(dashes.length > 10);
  assert.ok(dashes.every(([, [, y]]) => Math.abs(y - 6.4) < 0.6));
  assert.match(text(view), /Swap threshold192/);
  find(view, "series-engine-1").handlers.on_click({}, { notify() {} });
  assert.equal(findAll(draw(), (n) => n.kind === "paint_path").length, 1);
  for (const bad of [
    marked.replace("121 | 192", "121 | 193"),
    marked.replace("limit: Swap threshold", "limit: Missing"),
  ])
    assert.equal(read(bad)[0].chart, undefined);
});

test("bars and their legend share Analytics shades and the standard switch chip", async () => {
  const { docChart } = await loadMod("tc-docs/doc-chart.js");
  const { hue } = await import("../../shared/charts.js");
  for (const kind of ["bar", "stacked"]) {
    const [{ chart }] = read(`<!-- chart: ${kind} -->\n${table}`);
    const t = theme(),
      view = docChart(t, "days", chart, 640);
    assert.equal(style(find(view, "chart-as-days-chip"), "border_1"), undefined);
    const colors = findAll(view, (n) => n.kind === "paint_path").map((n) => n.arg);
    for (const i of [0, 1]) {
      assert.ok(colors.includes(hue(t, "usage", i)));
      const [dot] = findAll(find(view, `series-days-${i}`), (n) => style(n, "rounded_full"));
      assert.equal(style(dot, "bg"), hue(t, "usage", i));
    }
  }
});

test("ambiguous events and limits without two measurements leave the table intact", () => {
  for (const [option, rows] of [
    ["event: A = Closed", table.replace("| B |", "| A |")],
    ["event: D = Closed", table],
    ["event: A", table],
    ["limit: After", table.replace("−4", "0").replace("| 7 | 2 |", "| | 0 |")],
    ["limit: After", table.replace("−4", "").replace("| 7 | 2 |", "| 7 | 0 |")],
  ]) {
    const [block] = read(`<!-- chart: line, ${option} -->\n${rows}`);
    assert.equal(block.text, rows);
    assert.equal(block.chart, undefined);
  }
});

test("a marked table keeps its Markdown and the exact cells, including a gap and zero", () => {
  const [first, second] = read(`${table}\n\n${line}\n${table}`);
  assert.equal(first.chart, undefined);
  assert.equal(second.kind, "table");
  assert.equal(second.text, table);
  assert.equal(second.chart?.kind, "line");
  assert.equal(second.chart.unit, "MB");
  assert.deepEqual(second.chart.names, ["A", "B", "C"]);
  assert.deepEqual(second.chart.parts[0].values, [1234.5, null, 7]);
  assert.deepEqual(second.chart.parts[0].cells, ["1,234.50", "", "7"]);
  assert.deepEqual(second.chart.parts[1].values, [0, -4, 2]);
});

test("the value under the pointer comes from that row, even across gaps and after hiding a series", async () => {
  const { docChart } = await loadMod("tc-docs/doc-chart.js");
  const [block] = read(`${line}\n${table}`);
  const cx = { notify() {} };
  const draw = () => docChart(theme(), "r", block.chart, 640);
  const point = (x) => {
    find(draw(), "plot-r").handlers.on_mouse_move({ bounds: { width: 800 }, local_position: { x } }, cx);
    return text(draw());
  };
  assert.match(point(0), /1,234\.50/);
  assert.match(point(400), /−4/);
  assert.doesNotMatch(point(400), /1,234\.50/);
  find(draw(), "series-r-1").handlers.on_click({}, cx);
  assert.doesNotMatch(point(400), /−4/);
  find(draw(), "series-r-1").handlers.on_click({}, cx);
  assert.match(point(799), /After.*2/);
});

test("one point, bad cells, missing columns and non-chart comments leave ordinary tables", () => {
  for (const text of [
    table,
    `\`\`\`\n${line}\n\`\`\`\n${table}`,
    `<!--\n${line}\n${table}`,
    `${line}\n\n${table}`,
    `<!-- chart: pie -->\n${table}`,
    ...[
      table.split("\n").slice(0, 3).join("\n"),
      table.replace("−4", "none"),
      table.replace("−4", "0x12"),
      table.replace("−4", "1,2"),
      table.replace("---:", "---x"),
      table.replace("| B | |", "| B |"),
      table.replace("| C |", "| C | 3 |"),
      "| x | y |\n|---|---|\n| a | |\n| b | |",
      "| x | y |\n|---|---|\n| a | 0 |\n| b | |",
    ].map((data) => `${line}\n${data}`),
  ]) {
    const last = read(text).at(-1);
    assert.equal(last.kind, "table");
    assert.equal(last.chart, undefined, text);
  }
});

test("before and after share a scale across adjacent charts, with either sign stacked separately", () => {
  const stack = "<!-- chart: stacked, unit: MB -->\n";
  const [a, b, c] = read(
    `${stack}${table}\n\n${stack}${table.replace("1,234.50", "0").replace(" 7 | 2", " −8 | −6")}\n\n${line}\n${table}`,
  );
  assert.equal(a.chart.scale, b.chart.scale);
  assert.ok(a.chart.scale.low <= -14 && a.chart.scale.high >= 1234.5);
  assert.notEqual(c.chart.scale, a.chart.scale);
});

test("Docs history sees cell edits and ignores a change of presentation", async () => {
  const { whatChanged } = await loadMod("tc-docs/was.js");
  const old = read(table),
    now = read(`${line}\n${table.replace("−4", "−9")}`);
  assert.deepEqual(whatChanged(old, read(`${line}\n${table}`)).pieces, [null]);
  const [edit] = whatChanged(old, now).marks[0];
  assert.equal(edit.was, "−4");
  assert.equal(now[0].text.slice(edit.from, edit.to), "−9");
});

test("a quoted summary before the chart keeps its marker on the right table", () => {
  const doc = parseDoc("test.md", `# A test\n\n> TL;DR: The result.\n\n${line}\n${table}\n\n${table}`);
  assert.ok(doc.tldr);
  assert.deepEqual(doc.chartIndices, [1]);
  assert.equal(doc.blocks[1].chart.kind, "line");
  assert.equal(doc.blocks[2].chart, undefined);
});

test("a short run can leave gaps at the end without losing its last measurement", async () => {
  const { docChart } = await loadMod("tc-docs/doc-chart.js");
  const [block] = read(`${line}\n${table}\n| D | | |`);
  const draw = () => docChart(theme(), "short", block.chart, 640);
  assert.match(text(draw()), /Run C · MB.*Before7After2/);
  find(draw(), "plot-short").handlers.on_key_down({ key: "left" }, { notify() {}, stop_propagation() {} });
  assert.match(text(draw()), /Run B · MB/);
  find(draw(), "plot-short").handlers.on_mouse_move(
    { bounds: { width: 600 }, local_position: { x: 600 } },
    { notify() {} },
  );
  assert.match(text(draw()), /Run D · MB.*Before–After–/);
});

test("the heading retains a long row name until leaving the whole chart", async () => {
  const { docChart } = await loadMod("tc-docs/doc-chart.js");
  const [block] = read(`${line}\n${table.replace("| A |", "| A very long row name |")}`);
  const draw = () => docChart(theme(), "long", block.chart, 640),
    cx = { notify() {} };
  const plot = find(draw(), "plot-long");
  plot.handlers.on_mouse_move({ bounds: { width: 600 }, local_position: { x: 0 } }, cx);
  plot.handlers.on_hover?.(false, cx);
  assert.match(text(draw()), /very long row name/);
  find(draw(), "chart-body-long").handlers.on_hover(false, cx);
  assert.match(text(draw()), /Run C/);
});

test("the table switch works in both directions and leaves hidden names alone", async () => {
  const { chartPiece, asTable } = await loadMod("tc-docs/doc-chart.js");
  const [{ chart }] = read(`${line}\n${table}`);
  const page = { views: { part: (t, id, draw) => draw(t) }, onPage: (press) => press() };
  const cx = { notify() {}, stop_propagation() {} };
  let changes = 0;
  const draw = () =>
    chartPiece(
      theme(),
      "test",
      chart,
      640,
      page,
      "hash",
      asTable(chart, false),
      () => table,
      () => changes++,
    );
  assert.ok(asTable(chart, true));
  find(draw(), "series-test-1").handlers.on_key_down({ key: "enter" }, cx);
  find(draw(), "chart-view-test").handlers.on_key_down({ key: "space" }, cx);
  assert.ok(text(draw()).includes(table));
  find(draw(), "chart-view-test").handlers.on_key_down({ key: "enter" }, cx);
  assert.ok(find(draw(), "plot-test"));
  assert.doesNotMatch(text(draw()), /After2/);
  assert.equal(changes, 2);
});

test("5,000 rows use one pointer target, with the keyboard reaching rows a pixel apart or closer", async () => {
  const { docChart, chartPiece, asTable, tablePage } = await loadMod("tc-docs/doc-chart.js");
  const [block] = read(
    `${line}\n| Frame | Used |\n|---|---|\n` +
      Array.from({ length: 5000 }, (_, i) => `| ${i} | ${i % 13} |`).join("\n"),
  );
  const draw = () => docChart(theme(), "dense", block.chart, 640);
  const cx = { notify() {}, stop_propagation() {} };
  const graph = find(draw(), "plot-dense");
  graph.handlers.on_mouse_move({ bounds: { width: 600 }, local_position: { x: 0 } }, cx);
  assert.match(text(draw()), /Frame 0 · MB.*Used0/);
  graph.handlers.on_key_down({ key: "right" }, cx);
  assert.match(text(draw()), /Frame 1 · MB.*Used1/);
  graph.handlers.on_mouse_move({ bounds: { width: 600 }, local_position: { x: 600 } }, cx);
  assert.match(text(draw()), /Frame 4999 · MB.*Used7/);
  const first = tablePage(block, block.chart);
  assert.ok(first.block.text.includes("| 0 | 0 |") && !first.block.text.includes("| 4999 | 7 |"));
  const from = block.text.indexOf("4999");
  const last = tablePage(block, block.chart, from);
  assert.match(last.block.text, /^\| Frame \| Used \|[\s\S]*\| 4999 \| 7 \|$/);
  assert.equal(last.source(last.block.text.indexOf("4999")), from);
  assert.equal(last.source(2), 2, "a repeated header still points at the original header");
  const [[start, end]] = last.marks([
    [from, from + 4],
    [block.text.indexOf("| 1 |"), block.text.indexOf("| 1 |") + 1],
  ]);
  assert.equal(last.block.text.slice(start, end), "4999");
  const view = chartPiece(
    theme(),
    "dense",
    block.chart,
    640,
    null,
    "hash",
    true,
    () => last.block.text,
    () => {},
    last,
  );
  find(view, "chart-rows-left-dense").handlers.on_click({}, cx);
  assert.ok(asTable(block.chart, false), "paging out of Find keeps the table open");
  assert.equal(tablePage(block, block.chart).last, last.first);
});

test("Find starts on the visible page and only highlights its matches, including when old rows are shown", async () => {
  const { default: Docs } = await loadMod("tc-docs/main.js");
  const doc = parseDoc(
    "chart.md",
    `${line}\n| Frame | Used |\n|---|---|\n` + Array.from({ length: 5000 }, (_, i) => `| row ${i} | ${i} |`).join("\n"),
  );
  const docs = Object.assign(Object.create(Docs.prototype), {
    search: { open: true, words: "row", at: 0, hits: [] },
    tinted: [],
    saysOf: () => null,
    tops: () => [0, 0],
    heights: new Map([[`${doc.key}|1`, 600]]),
    scrolls: new Map([[doc.key, { offset: () => ({ y: 300 }) }]]),
  });
  const hits = docs.hits(doc);
  assert.equal(hits.length, 5000);
  assert.equal(docs.search.at, 7);
  const [block] = doc.blocks,
    insert = block.text.indexOf("| row 1 "),
    extra = "| old | 0 |\n".repeat(12);
  let calls = 0;
  const to = (at) => {
    calls++;
    return at < insert ? at : at + extra.length;
  };
  const woven = {
    block: { ...block, text: block.text.slice(0, insert) + extra + block.text.slice(insert) },
    to,
    toEnd: to,
  };
  docs.tinted = [[[0, 1]]];
  docs.shownAs = () => ({ woven });
  docs.search.at = 3;
  const { range } = docs.chartAt(doc, 0);
  assert.ok(docs.place(doc, hits[3]) > 550, "the fourth live row is at the bottom after twelve removed ones");
  const marks = docs.found(theme(), doc, 1, "block", range, woven);
  assert.equal(marks.length, 4);
  assert.ok(calls < 100, "finding the visible cells takes only a few offset lookups");
  docs.search.at = 4999;
  const end = docs.chartAt(doc, 0).range;
  const last = docs.found(theme(), doc, 1, "block", end, woven);
  assert.equal(last.length, 4);
  assert.equal(last.at(-1)[0], hits.at(-1).from);
});
