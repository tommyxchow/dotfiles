import { test } from "node:test";
import assert from "node:assert/strict";
import { find, loadMod, text, theme } from "../../test/fake-host.mjs";

const { parseDoc } = await loadMod("tc-docs/docs.js");
const read = (text) => parseDoc("chart.md", text).blocks;
const table = "| Run | Before | After |\n|---|---:|---:|\n| A | 1,234.50 | 0 |\n| B | | −4 |\n| C | 7 | 2 |";
const line = "<!-- chart: line, unit: MB -->";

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
