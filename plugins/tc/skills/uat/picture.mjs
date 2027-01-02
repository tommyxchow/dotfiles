#!/usr/bin/env node
// Draws a picture of anything visual, like a before and after, options, a model, a map, charts or a diagram, in our font and colors and both
// themes. .claude/references/pictures.md says what suits what.
//
//   node picture.mjs <spec.mjs> <out.png> [phone]
//   node picture.mjs --check <doc.md>   lists missing pictures by line, and what
//                                      the doc breaks of docs.md's shape (doc-shape.mjs)
//
// `phone` draws the same spec on a narrow page, for a picture sent while I'm on my phone.
//
// It writes the picture twice: <out.png> on a dark page, and <out>-light.png beside it on a light one, with everything in the same
// place. A doc names only the first, and Docs shows the one for its theme. Photos keep their pixels. An `html` panel follows the page unless you set `theme: "dark"` or `"light"`.
//
// The spec is a module whose default export lists what goes in the picture, and this
// does the rest: one page width, how many panels share a line, how big each is drawn,
// the labels, the marks, and each mark's note under its own panel.
//
//   export default {
//     title: 'Files: the list keeps its place',   // the thing and what changed, never praise or "before and after"
//     note: 'A line under the title.',            // optional
//     rows: [
//       '250. Where does the list go?',           // a string is a section's heading
//       [                                         // a list is one row of panels
//         { img: 'before.png', crop: [x, y, w, h], cap: 'Before' },
//         { img: 'after.png', crop: [x, y, w, h], cap: 'After: it stays put', marks: [[1, 1340, 336, 90, 24]] },
//       ],
//       [{ html: '<b>Rough idea</b>', w: 400, h: 300, cap: '250a. Beside it', pick: true, theme: 'light' }],
//     ],
//     legend: ['What mark 1 shows.'],             // optional, note 1 first
//     foot: 'What looks off or was not tried.',   // optional
//     css: '.sample { padding: 12px; font-size:var(--ui); background:var(--card); border-radius:var(--box) }',      // optional, for html panels
//     card: { img: 'after.png', light: 'after-light.png', crop: [x, y, w, h] }, // optional, your agent's picture on Home
//   };
//
// A cap starts with one word, Before, After, Today, Now or New, or with an option's letter.
// What follows that word's comma or colon is set small under it, so keep it short.
//
// A mark is [number, x, y, width, height], the box around the thing itself, in the photo's own
// pixels, or counted from a drawing's corner. It gets a ring with a little air, and its number goes on
// the right of the panel, level with it. A panel's only mark has no number, since its note is right under it, and the
// numbers that show count from 1 by themselves. For something taken away, mark it in Before.
// Crop with some room around the thing, so nothing touches the frame.
//
// `measure: [['down', x, y, 5]]` on a panel draws a thin line over a gap or a size with how big it is beside it, like 5px,
// only when that size is what the picture is about. It starts at x, y, counted as a mark's are, and goes 5 of the photo's
// pixels 'down' or 'across'. For a photo taken at 2x that isn't at `zoom: 1 / 2`, add `dpr: 2`, so it says the size a user sees.
//
// `measure` takes words of its own as a fifth, for a distance the pixels don't say: `[['across', x, y, 480, '120 m']]`.
//
// `labels: [['Lantern', x, y], ['Path', x, y]]` on a photo pins words to a point in its own pixels. They stay off each other and off the points,
// and one that has to stand further away gets a thin line.
//
// A row can be `{ across: 3, panels: [...] }`, with that many on a line and the rest under them, each as large as its column. `across: 1` is one
// large picture, which a row of small ones can follow. From 4 up their words are small and the gaps narrow, for many views at once, and a
// narrow page puts fewer on a line.
//
// What to give it, by what the picture is about:
//   a small detail         a tight crop of it before and after, or `zoom: 4` for single pixels
//   a whole screen         the whole photos in one row, then a row cropped to what changed
//   options                one row, each with its letter, and `pick: true` on yours
//   light and dark         Before and After in one theme, then both again in the other
//   several sizes          one row, whole photos: they keep their sizes next to each other. One taken at
//                          2x or 3x, like a Mac's or a phone's, gets `zoom: 1 / 2` or `zoom: 1 / 3`
//   something that moves   a heading for Before and one for After, each over a row of its moments
//   a model                `across: 1` with the large render, then `across: 3` with gray, wireframe and a close-up
//   a map, a level         `labels`, `measure` with its own words, and a line chart under it for a cut
//   many views             `across: 6`
//   a website, a phone     like a whole screen, and like several sizes
//   colors                 `html` panels
//   how something works    a `draw` panel, below
//   a chart in a mock-up   { w: 480, chart: { kind: "bar", unit: "ms", names: ["Mon","Tue"],
//                            parts: [{ name: "Waiting", values: [320,1080] }] } }
// A chart takes the same data as Docs, including null for a gap. Use the live table in a doc.
// To highlight a single bar, give the chart the row name, e.g. mark: "Mon".
// Charts of one kind and unit in a picture share a scale. Two in files of their own need the same `scale: { low: 0, high: 35 }`.
// An html panel inherits --font, --ui, --body, --page, --card, --ink, --dim, --main, --edge, --corner and --box. Without `w` and `h` it's a
// free page: as wide as the picture and as tall as what's in it, and `<img src>` is read from the spec's folder.
//
// A panel with `draw` in place of a photo is a diagram. This routes its lines, places its words, and says when something doesn't
// fit, so give only what's in it. One panel fills the page. Two with caps, Before and After, show what a change adds and takes away.
//
//   { draw: {                                       // parts and how they talk, or the steps of a flow
//     boxes: {
//       inbox: { at: [0, 0], name: 'Inbox', says: 'Shows each open question', icon: 'app', in: 'Herdr window' },
//       hq: { at: [1, 0], name: 'HQ', says: 'Decides who gets it', icon: 'claude' },
//     },
//     lines: [['inbox', 'hq', 'your pick', 'main'], ['hq', 'inbox', 'next question', 'back']],
//     steps: true,                                  // numbers the lines in the order given
//   } }
//   { draw: {                                       // who says what to whom, in order
//     who: { inbox: { name: 'Inbox', icon: 'app' }, hq: { name: 'HQ', icon: 'claude' } },
//     lines: [['inbox', 'hq', 'your pick'], { over: 'hq', says: 'Checks the worker still waits' }, { gap: '20 minutes later' }],
//   } }
//   { draw: { lanes: {                              // what ran when, to scale
//     build: [['9:05pm', '9:40pm', 'writes the script', 'main'], ['9:52pm', null, 'pushed']],   // null is a moment
//   } } }                                           // in time order, or plain numbers with `unit: 'ms'`
//
// `at` is [column, row] from 0. Put what a message passes through in one row, left to right, and what hangs off it above or
// below. `in` frames the boxes that share that name. `says`, `icon`, and a line's words are optional. An icon is claude for a
// Claude session, agent for any other, or person, app, file, data, terminal, web, git, lock, or clock. The word at a line's
// end, or a box's `look`, is main for the one path or part the picture is about, back for a reply, and new or gone for what a
// change adds or takes away.
//
// A photo's path is read from the spec's folder. Without a crop it goes in whole. It writes the
// picture at twice its size, and a copy of each at half that in the temp folder for the session to check.
//
// `card` is the spot worth a glance, saved in card/ beside the picture, where Herdr's
// Home finds it when that folder is ~/docs/<your agent name>/ or your plan's in ~/docs. The
// card that opens shows the spot whole, and so does the card at rest, each in a frame that's the same on every card, 172 by 76
// at rest, so a spot about twice as wide as it's tall shows biggest. Give a photo of the screen and a crop, never one cut to the spot.
// It's always the finished work, by itself: the photo of a panel here whose cap, or the heading over a panel with none, starts with
// After, Now or New, and beside options Now is how it is today, unless a Before is in its row. One of an option or of how it was isn't saved, and neither is a strip, flat or tall, which is mostly empty in
// that frame, so take more around it. Pick one thing with a shape or a color to know it by, like a chart,
// a card, or a colored list, since a page of text is only gray lines at that size. Its edges go
// around whole things, since a row or a word cut in two reads as broken: one that's a little off is moved, and with
// nothing whole near it the spot isn't saved. This says why when it isn't. A press on
// it in Herdr opens the picture it was saved with. `light` is the same spot in the light theme. Without the line your card is words, which is fine.
//
// The picture also carries where each panel and each mark is, with their words, so when I click a spot on it in Docs
// the agent is told which of them that is.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { crc32 } from "node:zlib";

import { isMain, launchChrome } from "./walk.mjs";
import { FONTS, UI_FONT, chartSize, fontCss, hasHerdr, pageCss, pageTheme, typeSize } from "./appearance.mjs";
export { fontCss };
import { shapeOf } from "./doc-shape.mjs";
import { wholeSpot } from "./whole-spot.mjs";

const charts = hasHerdr ? await import("../../../../herdr-app/shared/chart-math.js") : null;

// Runs in the page, where it can measure words. A page opened from a file can't import one, so it goes in as a script.
const DIAGRAM = readFileSync(new URL("./diagram.js", import.meta.url), "utf8")
  .replace(/^import .*$/m, `const typeSize = ${JSON.stringify(typeSize)};`)
  .replace(/^export /gm, "");

// Two of the 1080px tall windows ui-done.md names; Docs shrinks anything taller.
export const TWO_SCREENS = 2160;
// How wide the page is. Docs draws a wide picture about 1,000 to 1,120px across beside its sidebar, on half a 4K screen and
// on a 16-inch MacBook, so at this width the words stay near their real size. A phone is about 390px across, so its
// page is narrow enough that they're still about 11px there.
export const PAGE = 1120,
  PHONE = 560;
// Under 0.7 of its size, an app's 13px words are too small to read. Half as big again is where a photo goes soft.
// More than five on a line are strips, however narrow they are.
// A column is never narrower than its label needs, and the gap has room for a mark's number with air on both sides.
const FIT = { least: 0.7, most: 1.5, across: 5, gap: 40, label: 140 };
// A diagram's smallest words are 14px, so under this they're too small, and it's never blown up past its own size.
const DRAWN = { least: 0.85, most: 1 };
// From this many on a line that the spec asked for, the panels stand closer and their names are smaller. None gets narrower than a name needs.
const DENSE = 4,
  CLOSE = { gap: 16, least: 96 };
// A mark's number, how far it is from its panel, and the page's margin, which numbers stay out of too.
const PIN = { size: 24, clear: 8, margin: 40 };
// A size's label: how tall it is, how far from its line, and the least it keeps from the frame. CAP is how wide a line's ends are.
const TAG = { tall: 20, off: 4, inset: 4, cap: 8 };
// A card's picture on Home at double density, whole in each: the most the opened one takes, and the one at rest, which
// herdr-app/mods/tc-docs draws at half of what's saved, so no row of pixels is left out.
export const CARD = { big: [796, 448], small: [344, 152] };
// The most a spot is wider than it's tall, and taller than it's wide. Past that it's a strip in a frame that's mostly empty.
const FLATTEST = 4,
  TALLEST = 4 / 3;
// The most of the photo it shows across. Past that the words on the card that opens are too small to read.
const CARD_WIDE = 800;
// The mark's violet is the hue furthest from every color the app's theme uses, so a mark never reads as part of a screen.
const CSS = `
*{box-sizing:border-box;margin:0}
body{background:var(--page);color:var(--ink);font:400 var(--body)/1.5 var(--font)}
.made{background:var(--page);color:var(--ink);font-size:var(--ui)}
.free img{max-width:100%;height:auto}
#page{padding:40px}
h1{font-size:var(--title);font-weight:600;line-height:1.2;letter-spacing:-.01em;text-wrap:pretty}
h2{font-size:var(--shortTitle);font-weight:600;line-height:1.3;margin-top:64px;text-wrap:pretty}
h2+.row{margin-top:20px}
.note{color:var(--dim);margin-top:6px;max-width:760px;text-wrap:pretty}
#page>.row{display:grid;gap:0 ${FIT.gap}px;justify-content:start;margin-top:32px}
#page>h2+.row{margin-top:20px}
#page>.row>.panel{display:grid;grid-template-rows:subgrid;grid-row:span 3;min-width:0}
#page>.row>.next{margin-top:32px}
.panel>.cap{margin-bottom:10px}
.panel>.cap b{display:block;font-weight:600;font-size:var(--feature);line-height:1.3;text-wrap:pretty}
.panel>.cap .before{color:var(--dim)}
#page>.dense>.next{margin-top:20px}
.dense>.panel>.cap{margin-bottom:6px;font-size:var(--ui)}
.dense>.panel>.cap b{font-size:var(--lead)}
.panel>.cap span{display:block;color:var(--dim);text-wrap:pretty}
.panel>.cap .pick{display:inline-block;margin-left:10px;padding:0 8px;border-radius:var(--inset);background:var(--ink);color:var(--page);font-size:var(--lead);line-height:22px;vertical-align:1px}
#page>.row>.panel>.box{display:block;position:relative;align-self:start;margin:0;padding:0;border:0;border-radius:var(--inset)}
:where(.panel>.box:has(>.view>.photo)){outline:1px solid var(--edge)}
.box>.view{position:relative;overflow:hidden;border-radius:var(--inset)}
#page>.row>.panel>.sharp,.sharp>.view{border-radius:0}
.view>.photo{position:absolute;transform-origin:0 0}
.n{display:inline-block;width:24px;height:24px;border-radius:50%;background:var(--mark);color:var(--markInk);font-weight:700;font-size:var(--lead);line-height:24px;text-align:center;flex:none}
.key{flex:none;width:8px;height:8px;margin-top:8px;border-radius:50%;background:var(--mark)}
.box>.pin{position:absolute}
.box>.ring{position:absolute;border:2px solid var(--mark);border-radius:var(--inset)}
.box>.size{--v:linear-gradient(var(--mark),var(--mark));position:absolute;background:var(--v) center/2px 100%,var(--v) top/100% 2px,var(--v) bottom/100% 2px;background-repeat:no-repeat}
.box>.across{background:var(--v) center/100% 2px,var(--v) left/2px 100%,var(--v) right/2px 100%;background-repeat:no-repeat}
.box>.lead{position:absolute;background:var(--mark)}
.box>.tag{position:absolute;padding:0 6px;border-radius:var(--chip);background:var(--mark);color:var(--markInk);font-weight:700;font-size:var(--lead);line-height:${TAG.tall}px;white-space:nowrap}
.box>.word{position:absolute;left:0;top:0;width:max-content;max-width:220px;padding:2px 7px;border-radius:var(--chip);background:var(--page);color:var(--ink);box-shadow:0 0 0 1px var(--edge);font-weight:500;font-size:var(--lead);line-height:20px;text-wrap:balance}
.box>.words{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.words path{fill:none;stroke:var(--ink);stroke-width:1.5}
.words .under{stroke:var(--page);stroke-width:4;stroke-opacity:.6}
.words circle{fill:var(--ink);stroke:var(--page);stroke-width:2}
.legend{display:grid;gap:8px;align-content:start;margin-top:12px}
.legend div{display:flex;gap:10px;text-wrap:pretty}
#page>.beside>.legend{margin-top:0}
#page>.legend{margin-top:32px}
.box.drawn{border-radius:0!important}
.drawn>.view{overflow:visible}
.chart{font-size:var(--small);color:var(--ink);background:var(--page)}
.chart header{display:flex;align-items:center;flex-wrap:wrap;gap:6px 16px;font-size:var(--ui);padding-bottom:14px;overflow-wrap:anywhere}
.chart i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px}
.chart .plot{position:relative;color:var(--muted)}
.chart .plot span{position:absolute;text-align:center;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chart .plot .value{color:var(--ink)}
.chart .plot .tick{text-align:left;color:var(--soft)}
.diagram{display:block;overflow:visible}
.diagram .ink,.diagram .said{fill:var(--ink)}
.diagram .dim,.diagram .gone.ink,.diagram .gone.said{fill:var(--dim)}
.diagram .gone.ink,.diagram .gone.said{text-decoration:line-through}
.diagram .card{fill:var(--card);stroke:var(--edge)}
.diagram .card.new{fill:var(--newFill);stroke:var(--new)}
.diagram .card.gone{fill:none;stroke:var(--gone);stroke-dasharray:5 4}
.diagram .card.main{fill:var(--edge)}
.diagram .group{fill:var(--group);stroke:var(--edge)}
.diagram .icon{fill:currentColor;color:var(--dim)}
.diagram .icon.main{color:var(--main)}
.diagram .icon.new{color:var(--new)}
.diagram .line.main{stroke:var(--main)}
.diagram .line.new{stroke:var(--new)}
.diagram .line{fill:none;stroke:var(--soft);stroke-width:1.5}
.diagram .line.main{stroke-width:2}
.diagram .line.back,.diagram .line.gone{stroke-dasharray:5 4}
.diagram .line.gone{stroke:var(--gone)}
.diagram .head{fill:var(--soft)}
.diagram .pin{fill:var(--dim)}
.diagram .head.main,.diagram .pin.main,.diagram .bar.main,.diagram .dot.main{fill:var(--main)}
.diagram .head.new,.diagram .pin.new,.diagram .bar.new,.diagram .dot.new{fill:var(--new)}
.diagram .head.gone,.diagram .pin.gone,.diagram .dot.gone{fill:var(--gone)}
.diagram .count{fill:var(--page)}
.diagram .stem{stroke:var(--edge);stroke-width:1.5}
.diagram .rule{stroke:var(--edge)}
.diagram .tick{stroke:var(--edge);stroke-dasharray:2 4}
.diagram .page{fill:var(--page)}
.diagram .inside{fill:var(--group)}
.diagram .note-box{fill:var(--card);stroke:var(--edge)}
.diagram .bar{fill:var(--bar)}
.diagram .bar.gone{fill:none;stroke:var(--gone);stroke-dasharray:5 4}
.diagram .dot{fill:var(--soft);stroke:var(--page);stroke-width:2}
.diagram .on{fill:var(--ink)}
.diagram .on.main,.diagram .on.new{fill:var(--mainOn)}`;

const LABELS = readFileSync(new URL("./labels.js", import.meta.url), "utf8").replace(/^export /gm, "");
// A row is its panels, or { across, panels } where the spec says how many go on a line.
const panelsOf = (rows) => rows.flatMap((row) => (typeof row === "string" ? [row] : (row.panels ?? row)));

const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");
// Not iPhone, which has its capital already.
const upper = (text) => (/^.\p{Lu}/u.test(text) ? text : text.charAt(0).toUpperCase() + text.slice(1));
const notes = (list) =>
  list.length
    ? `<div class="legend">${list.map(([n, text]) => `<div><span class="${n === "" ? "key" : "n"}">${escape(n)}</span><span>${escape(text)}</span></div>`).join("")}</div>`
    : "";

// The word a panel is known by, and what else its cap says.
function capHtml(cap, pick) {
  const [, word, more] = /^(before|after|today|now|new)(?:[,:]\s*(.*))?$/is.exec(cap) ?? [, cap, ""];
  if (!cap && !pick) return '<div class="cap" style="margin:0"><b></b></div>';
  return `<div class="cap"><b${/^before$/i.test(word) ? ' class="before"' : ""}>${escape(word)}${pick ? '<span class="pick">My pick</span>' : ""}</b>${more ? `<span>${escape(upper(more))}</span>` : ""}</div>`;
}

// Only the painting differs: Herdr uses GPUI paths, Chrome uses SVG. Text stays in the page font.
function chartHtml(chart, room) {
  if (!charts) throw new Error("Numeric charts need the shared chart renderer in the dotfiles checkout.");
  const { markedBar, seriesColor, seriesLayout } = charts;
  const { names, parts, kind, unit, event } = chart;
  if (
    !["bar", "line", "stacked"].includes(kind) ||
    !(names?.length >= 2) ||
    !parts?.length ||
    parts.some((p) => p.values?.length !== names.length || p.values.some((n) => n !== null && !Number.isFinite(n)))
  )
    throw new Error("A chart needs a kind, at least two names and one value or null per name in each part.");
  if (chart.mark !== undefined && markedBar(chart) < 0)
    throw new Error("A bar chart mark needs one series and a unique row name with a value.");
  if (event && (kind !== "line" || !Number.isInteger(event.at) || !names[event.at] || !event.words))
    throw new Error("A line chart event needs a row index and words.");
  if (
    parts.some(({ limit, values }) => limit && (kind !== "line" || values.some((v) => v === null || v !== values[0])))
  )
    throw new Error("A line chart limit needs the same number in every row.");
  const { tall, axis } = chartSize,
    { width, ticks, bars, labels, values, slots, y } = seriesLayout(chart, room, tall),
    day = pageTheme("light"),
    night = pageTheme("dark"),
    pair = (get) => `light-dark(${get(day)},${get(night)})`,
    color = (k) => pair((t) => seriesColor(t, chart, k)),
    header = parts
      .map(
        ({ name }, k) =>
          `<span>${parts.length > 1 ? `<i style="background:${color(k)}"></i>` : ""}${escape([name, unit].filter(Boolean).join(", "))}</span>`,
      )
      .join(""),
    grid = ticks
      .map(
        ({ value }) =>
          `<rect y="${Math.round(y(value))}" width="${width}" height="1" style="fill:${value ? "var(--grid)" : "var(--edge)"}"/>`,
      )
      .join(""),
    marks =
      kind === "line"
        ? parts
            .map(({ values, limit }, k) => {
              if (limit)
                return `<path d="M0 ${y(values[0])}h${width}" stroke-width="1.5" stroke-dasharray="6 4" style="stroke:${color(k)}"/>`;
              let d = "",
                dots = "";
              values.forEach((n, i) => {
                if (n === null) return;
                const x = slots[i].x;
                if (values[i - 1] == null && values[i + 1] == null)
                  dots += `<circle cx="${x}" cy="${y(n)}" r="2" style="fill:${color(k)}"/>`;
                else d += `${values[i - 1] == null ? "M" : "L"}${x} ${y(n)}`;
              });
              return `<path d="${d}" stroke-width="2" fill="none" style="stroke:${color(k)}"/>${dots}`;
            })
            .join("")
        : bars
            .map(
              (all, k) =>
                `<g style="fill:${color(k)}">${all.map(({ x, y, w, h, r }) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w / 2, h / 2, r)}"/>`).join("")}</g>`,
            )
            .join(""),
    label = (x, w, top, text, role) =>
      `<span class="${role}" style="left:${x}px;top:${top}px;width:${w}px">${escape(text)}</span>`;
  let marker = "";
  if (event) {
    const x = slots[event.at].x,
      left = x > width / 2;
    marker = `<div class="plot" style="height:20px"><span style="left:${x - 4}px;width:8px;height:8px;top:4px;border-radius:50%;background:${pair((t) => t.error)}"></span>
      <span style="${left ? "right" : "left"}:${left ? room - x + 10 : x + 10}px;max-width:${(left ? x : width - x) - 10}px;color:var(--ink)">${escape(event.words)}</span></div>`;
  }
  return `<div class="chart"><header>${header}</header>${marker}
    <div class="plot" style="height:${tall + axis}px">
    <svg width="${width}" height="${tall}" style="overflow:visible">${grid}${marks}</svg>
    ${ticks.map(({ value, says }) => label(width + 10, room - width - 10, Math.round(y(value)) - 8, says, "tick")).join("")}
    ${labels.map(({ x, w, i }) => label(x, w, tall + 6, names[i], "name")).join("")}
    ${values.map(({ x, w, top, says }) => label(x, w, top, says, "value")).join("")}</div></div>`;
}

function panel(
  {
    img,
    crop,
    html,
    draw,
    chart,
    w = chart ? 480 : undefined,
    h,
    zoom = 1,
    cap = "",
    pick,
    theme = "",
    marks = [],
    measure = [],
    labels = [],
    dpr = zoom < 1 ? 1 / zoom : 1,
  },
  from,
  under,
  shown,
) {
  const [x, y, width, height] = crop ?? [0, 0, w, h];
  // Counted from the panel's own corner, before arrange() sizes it.
  const at = marks.map(([n, a, b, wide, high]) =>
    [n, (a - x) * zoom, (b - y) * zoom, wide * zoom, high * zoom].slice(0, wide && high ? 5 : 3),
  );
  const pinned = labels.map(([words, a, b]) => [words, (a - x) * zoom, (b - y) * zoom]);
  const sizes = measure.map(([way, a, b, long, says]) => [
    way,
    (a - x) * zoom,
    (b - y) * zoom,
    long * zoom,
    says ?? `${Math.round((long / dpr) * 10) / 10}px`,
    says === undefined,
  ]);
  const data = (value) => escape(JSON.stringify(value)).replace(/"/g, "&quot;");
  // A whole photo's size isn't known until Chrome has read it, so arrange() sets it.
  const size =
    chart || (html && width && !height)
      ? `style="width:${width}px"`
      : width === undefined
        ? ""
        : `style="width:${width * zoom}px;height:${height * zoom}px"`;
  const inside = img
    ? `<img class="photo" src="${pathToFileURL(path.resolve(from, img)).href}" style="left:${-x * zoom}px;top:${-y * zoom}px;transform:scale(${zoom})${zoom >= 2 ? ";image-rendering:pixelated" : ""}">`
    : draw
      ? `<script type="application/json">${JSON.stringify(draw).replace(/</g, "\\u003c")}</script>`
      : chart
        ? chartHtml(chart, width)
        : html;
  return `<div class="panel">${capHtml(cap, pick)}
<div class="box${zoom >= 2 ? " sharp" : ""}${draw || chart ? " drawn" : ""}" data-zoom="${zoom}" data-marks="${data(at)}" data-shown="${data(marks.map(([n]) => shown(n)))}" data-measure="${data(sizes)}" data-labels="${data(pinned)}"><div class="view ${html ? "made " : ""}${html && !width ? "free " : ""}${escape(theme)}" ${size}>${inside}</div></div>${notes(under)}</div>`;
}

export function pageHtml(
  { title, note, rows, legend = [], foot, css = "" },
  { from = ".", fonts = "", page = PAGE } = {},
) {
  const said = new Set(),
    panels = panelsOf(rows).filter((p) => p.marks);
  // Charts of one kind and unit are there to be compared, so they share a scale, as tables in a row do in Docs. One's own `scale` wins.
  const scales = new Map(),
    scaled = (chartPanel) => {
      if (!chartPanel.chart) return chartPanel;
      // Laid out for a phone's narrow page, not drawn wide and shrunk until its words are 5px.
      const p = { ...chartPanel, w: Math.min(chartPanel.w ?? 480, page - 80) };
      if (p.chart.scale || !charts) return p;
      const like = `${p.chart.kind}|${p.chart.unit}`;
      return scales.has(like) ? { ...p, chart: { ...p.chart, scale: scales.get(like) } } : p;
    };
  for (const { chart } of panelsOf(rows))
    if (charts && chart?.unit && chart.parts?.length && chart.parts.every(({ values }) => values) && !chart.scale) {
      const like = `${chart.kind}|${chart.unit}`;
      scales.set(like, charts.scaleFor(chart, scales.get(like)));
    }
  // A panel's only ring and the note under it need no number to match them. One that's in another panel too does.
  const alone = new Set(
    panels
      .filter((p) => p.marks.length === 1 && p.marks[0].length > 3)
      .map((p) => p.marks[0][0])
      .filter((n) => panels.filter((p) => p.marks.some(([m]) => m === n)).length === 1),
  );
  const counted = [...new Set([...panels.flatMap((p) => p.marks.map(([n]) => n)), ...legend.map((_, i) => i + 1)])]
    .filter((n) => !alone.has(n))
    .sort((a, b) => a - b);
  const shown = (n) => (alone.has(n) ? "" : alone.size ? counted.indexOf(n) + 1 : n);
  const row = (whole) => {
    if (typeof whole === "string") return `<h2>${escape(whole)}</h2>`;
    const item = whole.panels ?? whole,
      { across } = whole;
    // A note goes under the panel with its mark, or under the row when several panels there have it.
    const holders = (n) => item.filter((p) => p.marks?.some(([m]) => m === n)).length;
    const mine = [...new Set(item.flatMap((p) => (p.marks ?? []).map(([n]) => n)))]
      .filter((n) => legend[n - 1] && !said.has(n))
      .sort((a, b) => a - b);
    for (const n of mine) said.add(n);
    const say = (keep) => mine.filter(keep).map((n) => [shown(n), legend[n - 1]]);
    return `<div class="row${across >= DENSE ? " dense" : ""}"${across ? ` data-across="${across}"` : ""}>${item
      .map((p) =>
        panel(
          scaled(p),
          from,
          say((n) => holders(n) === 1 && p.marks?.some(([m]) => m === n)),
          shown,
        ),
      )
      .join("\n")}</div>${notes(say((n) => holders(n) > 1))}`;
  };
  const drawn = rows.map(row).join("\n");
  return `<!doctype html><meta charset="utf-8"><base href="${escape(pathToFileURL(path.resolve(from, "x")).href.slice(0, -1)).replace(/"/g, "&quot;")}"><style>${fonts}${pageCss()}${CSS}\n${css}</style><body><script>${DIAGRAM}
${LABELS}</script><div id="page" style="width:${page}px">
<h1>${escape(title)}</h1>${note ? `<div class="note">${escape(note)}</div>` : ""}
${drawn}
${notes(
  legend
    .map((text, i) => [i + 1, text])
    .filter(([n]) => !said.has(n))
    .map(([n, text]) => [shown(n), text]),
)}
${foot ? `<div class="note" style="margin-top:32px">${escape(foot)}</div>` : ""}</div>`;
}

// How many panels share a line, and how big they're drawn. All of a row is drawn at one size, so they compare: as few lines
// as can be read, filled evenly, so five are three and two. A row of Before and After pairs keeps each pair on one line.
export function fitRow(widths, room, pairs = false, { least, most } = FIT) {
  const n = widths.length,
    lines = (across) => Math.ceil(n / across);
  // Each column is as wide as the widest panel in it, so that's what has to fit. A narrow one keeps room for its label, and
  // the others share what's left.
  const fit = (across) => {
    const wide = Array.from({ length: across }, (_, c) => Math.max(...widths.filter((_, i) => i % across === c)));
    let scale = most,
      held = 0;
    for (let pass = 0; pass <= across; pass++) {
      const free = wide.filter((w) => w * scale >= FIT.label);
      held = across - free.length;
      if (!free.length) break;
      scale = Math.min(scale, (room - FIT.gap * (across - 1) - FIT.label * held) / free.reduce((a, b) => a + b, 0));
    }
    return { across, scale: held * FIT.label + FIT.gap * (across - 1) > room ? 0 : scale };
  };
  const reads = Array.from({ length: Math.min(n, FIT.across) }, (_, i) => fit(i + 1)).filter(
    ({ across, scale }) => (across === 1 || !pairs || across % 2 === 0) && scale >= least,
  );
  // When even one to a line is too small to read, they at least compare side by side, or on a phone's page go one to a line.
  return (
    reads.find(({ across }) => lines(across) === lines(reads.at(-1).across)) ??
    fit(room < 600 || most === DRAWN.most ? 1 : n === 3 ? 3 : Math.min(n, 2))
  );
}

// Runs in the page: waits for every photo and the font, sizes each row to the page, and says how big it came out.
// `lane` is the room a size's label needs beside its panel, or 0.
const arrange = (lane) => `(async () => {
  const FIT = ${JSON.stringify({ ...FIT, gap: Math.max(FIT.gap, lane) })}, DRAWN = ${JSON.stringify(DRAWN)}, TAG_LANE = ${lane}, DENSE = ${DENSE}, CLOSE = ${JSON.stringify(CLOSE)}, PIN = ${JSON.stringify(PIN)}, fitRow = ${fitRow}, broken = [], small = [];
  for (const img of document.images) await img.decode().catch(() => broken.push(decodeURI(img.src)));
  await document.fonts.ready;
  if (broken.length) return { broken };
  let room = document.getElementById('page').clientWidth - 2 * PIN.margin;
  // Each diagram is laid out first, so its panel has a size like any other. One whose spec is wrong says so.
  const says = [], pen = document.createElement('canvas').getContext('2d'), face = getComputedStyle(document.body).fontFamily;
  if (document.querySelector('.drawn')) await Promise.all([400, 500, 600].map((weight) => document.fonts.load(weight + ' ${typeSize.body}px ' + face)));
  const measure = (words, size, weight) => { pen.font = weight + ' ' + size + 'px ' + face; return pen.measureText(words).width; };
  try {
    for (const row of document.querySelectorAll('#page>.row')) {
      const views = [...row.querySelectorAll(':scope>.panel>.drawn>.view')].filter((view) => view.querySelector('script')), specs = views.map((view) => JSON.parse(view.firstChild.textContent));
      const lay = (fill) => specs.map((spec) => drawDiagram(spec, measure, { room, down: room < 600, fill }));
      let laid = lay(0);
      // One that has its line to itself, with no photo in its row, spreads out to the page's width.
      if (views.length === row.children.length && fitRow(laid.map(({ w }) => w), room, false, DRAWN).across === 1) laid = lay(room);
      laid.forEach(({ svg, w, h, warnings }, i) => { views[i].innerHTML = svg; views[i].style.width = w + 'px'; views[i].style.height = h + 'px'; says.push(...warnings); });
    }
  } catch (error) { return { broken, wrong: error.message }; }
  const rows = [...document.querySelectorAll('#page>.row')].map((row) => {
    const panels = [...row.children], views = panels.map((p) => p.querySelector(':scope>.box>.view')), caps = panels.map((p) => p.querySelector(':scope>.cap>b').firstChild?.data ?? ''), drawn = Boolean(row.querySelector('.drawn'));
    for (const view of views) if (view.classList.contains('made') && !view.style.height) {
      view.style.width ||= room + 'px';
      view.style.height = Math.ceil(view.getBoundingClientRect().height) + 'px';
    } else if (!view.style.width) {
      const img = view.querySelector('img'), { zoom } = view.parentElement.dataset;
      view.style.width = img.naturalWidth * zoom + 'px';
      view.style.height = img.naturalHeight * zoom + 'px';
    }
    const widths = views.map((v) => parseFloat(v.style.width)), pairs = !drawn && panels.length % 2 === 0 && caps.every((s, i) => /^before$/i.test(s) === (i % 2 === 0));
    return { row, panels, views, widths, sizes: views.map((v) => v.style.width + v.style.height), pairs, drawn, asked: Number(row.dataset.across) };
  });
  // Panels of one size are drawn at one size all through the picture, so a row over another compares too.
  const fit = () => {
    const fits = rows.map((row) => {
      if (!row.asked) return { ...row, gap: FIT.gap, ...fitRow(row.widths, room, row.pairs, row.drawn ? DRAWN : FIT) };
      // As many on a line as the spec says, each filling its column whatever size it is elsewhere.
      const gap = row.asked >= DENSE && !row.views.some((v) => needs(v.parentElement.dataset)) ? CLOSE.gap : FIT.gap, { most } = row.drawn ? DRAWN : FIT;
      let across = Math.min(row.asked, row.widths.length), wide;
      while ((wide = (room - gap * (across - 1)) / across) < CLOSE.least && across > 1) across--;
      return { ...row, gap, across, scales: row.widths.map((w) => Math.min(most, wide / w)), columns: Array(across).fill(wide) };
    }), free = fits.filter((f) => !f.scales);
    for (const _ of free) for (const f of free) f.scale = Math.min(...free.filter((g) => g.sizes.some((s) => f.sizes.includes(s))).map((g) => g.scale));
    for (const f of free) { f.columns = Array.from({ length: f.across }, (_, c) => Math.max(FIT.label, ...f.widths.filter((_, i) => i % f.across === c).map((w) => w * f.scale))); f.scales = f.widths.map(() => f.scale); }
    return fits;
  };
  const lane = PIN.clear + PIN.size, needs = ({ marks, shown, measure }) => Math.max(JSON.parse(marks).some((m, k) => m.length > 3 && JSON.parse(shown)[k] !== '') ? lane : 0, JSON.parse(measure).length ? TAG_LANE : 0);
  let fits = fit();
  // When a marked panel ends at the page's margin, everything is drawn a bit smaller, so its number or its size's has room beside it.
  const ends = ({ columns, widths, scales, across, gap }, i) => columns.slice(0, i % across).reduce((a, b) => a + b + gap, 0) + widths[i] * scales[i];
  const short = Math.max(0, ...fits.flatMap((f) => f.views.map((v, i) => { const need = needs(v.parentElement.dataset); return need && ends(f, i) + need > room ? need : 0; })));
  if (short) { room -= short; fits = fit(); }
  for (const { row, panels, views, widths, across, scales, columns, gap, asked } of fits) {
    const left = room - columns[0] - FIT.gap - PIN.size;
    // One narrow panel leaves room beside it, so its notes go there, past its numbers.
    const beside = panels.length === 1 && left >= 260 && panels[0].querySelector(':scope>.legend');
    row.style.gridTemplateColumns = columns.concat(beside ? [left + PIN.size] : []).map((c) => c + 'px').join(' ');
    row.style.columnGap = gap + 'px';
    if (beside) { row.classList.add('beside'); beside.style.cssText = 'grid-column:2;grid-row:2;padding-left:' + PIN.size + 'px'; row.append(beside); panels[0].style.gridColumn = 1; }
    panels.forEach((p, i) => { if (i >= across) p.classList.add('next'); views[i].style.zoom = scales[i]; views[i].parentElement.dataset.scale = scales[i]; views[i].parentElement.style.width = widths[i] * scales[i] + 'px'; });
    panels.forEach((p, i) => { const img = views[i].querySelector(':scope>.photo'), real = scales[i] * Math.max(1, views[i].parentElement.dataset.zoom); if (img && real < FIT.least && !asked && views[i].parentElement.dataset.labels === '[]') small.push({ src: img.src, say: p.querySelector(':scope>.cap').innerText.replace(/\\s+/g, ' ').trim(), real }); else if (img) small.push({ src: img.src, real }); });
  }
  const box = document.getElementById('page').getBoundingClientRect();
  for (const f of fits) if (f.drawn && Math.min(...f.scales) < DRAWN.least) says.push('A diagram is drawn at ' + Math.round(Math.min(...f.scales) * 100) + '% of its size, so its words are small. Use fewer columns, or shorter words on the lines.');
  return { broken, small, says, width: Math.ceil(box.width), height: Math.ceil(box.height) };
})()`;

// Runs in the page, with a photo of it before any mark is on it: rings each marked thing and puts its number in
// the margin beside it. Gives back the marks with nothing in them, those with no box, those
// off their panel, and those with no room beside it. It draws the sizes too, and gives back the same of those: `cut`, `loose` for
// one that doesn't end at an edge, `crossed` for one a ring runs through, `tight`, and the `lane` their labels need.
const MARK = async (shot, { size: SIZE, clear: CLEAR, margin }, TAG) => {
  const img = new Image();
  img.src = shot;
  await img.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }),
    pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.drawImage(img, 0, 0);
  // How much goes on in a spot: the furthest any pixel's color is from the average.
  const busy = (x, y, w, h) => {
    [x, y, w, h] = [x, y, w, h].map(Math.round);
    if (x < 0 || y < 0 || x + w > img.width || y + h > img.height) return Infinity;
    const { data } = pen.getImageData(x, y, Math.max(1, w), Math.max(1, h)),
      mean = [0, 0, 0];
    for (let i = 0; i < data.length; i += 1) if (i % 4 < 3) mean[i % 4] += data[i] / (data.length / 4);
    let most = 0;
    for (let i = 0; i < data.length; i += 4) most = Math.max(most, ...mean.map((m, c) => Math.abs(data[i + c] - m)));
    return most;
  };
  // Whether a spot is one color, so even a faint edge in it counts.
  const flat = (x, y, w, h) => {
    [x, y, w, h] = [x, y, w, h].map(Math.round);
    const { data } = pen.getImageData(x, y, Math.max(1, w), Math.max(1, h));
    for (let i = 0; i < data.length; i += 1) if (i % 4 < 3 && Math.abs(data[i] - data[i % 4]) > 4) return false;
    return true;
  };
  // AIR is from the thing to the ring's outside, HUG the least of it, and PAST how far a ring may be off its panel.
  const empty = [],
    points = [],
    outside = [],
    crowded = [],
    taken = [],
    AIR = 6,
    HUG = 2,
    PAST = 3,
    NEAR = 3;
  const cut = [],
    loose = [],
    crossed = [],
    tight = [],
    under = new Map();
  let lane = 0,
    again = false;
  const pin = (box, n, l, t) => {
    const it = Object.assign(document.createElement("span"), { className: "n pin", textContent: n });
    it.style.cssText = `left:${l}px;top:${t}px`;
    box.append(it);
  };
  for (const box of document.querySelectorAll("#page>.row>.panel>.box")) {
    const scale = Number(box.dataset.scale),
      edge = box.getBoundingClientRect();
    const rings = [],
      around = [];
    const shown = JSON.parse(box.dataset.shown);
    for (const [i, [n, a, b, wide, high]] of JSON.parse(box.dataset.marks).entries()) {
      if (!wide) {
        points.push(n);
        pin(box, shown[i], a * scale - SIZE / 2, b * scale - SIZE / 2);
        continue;
      }
      const ix = Math.max(0, a * scale),
        iy = Math.max(0, b * scale),
        iw = Math.min(edge.width, (a + wide) * scale) - ix,
        ih = Math.min(edge.height, (b + high) * scale) - iy;
      if (iw < 1 || ih < 1) {
        outside.push(n);
        continue;
      }
      // With a little around it, so a block of one color counts as something.
      const ox = Math.max(0, ix - NEAR),
        oy = Math.max(0, iy - NEAR);
      if (
        busy(
          edge.x + ox,
          edge.y + oy,
          Math.min(edge.width, ix + iw + NEAR) - ox,
          Math.min(edge.height, iy + ih + NEAR) - oy,
        ) < 6
      )
        empty.push(n);
      // A side that cuts through a letter moves up to 4px, out or in, to a clear line. With none it hugs the thing, so it takes
      // in no word beside it. At the panel's edge it sits just past it, so it never covers the thing either way.
      const clear = (thing, out, end, line) => {
        const to = (away) => (out > 0 ? Math.min(end + PAST, thing + away) : Math.max(-PAST, thing - away));
        for (let d = 0; d <= AIR - HUG; d += 1)
          for (const at of [to(AIR + d), to(AIR - d)]) if (line(at, out)) return at;
        return to(HUG);
      };
      // Short of the box's ends, since a button's own top and bottom lines aren't letters.
      const dx = Math.min(NEAR, iw / 4),
        dy = Math.min(NEAR, ih / 4);
      // The two pixels the ring's own line would cover.
      const upright = (at, out) => busy(edge.x + at - (out > 0 ? 2 : 0), edge.y + iy + dy, 2, ih - 2 * dy) < 12;
      const level = (at, out) => busy(edge.x + ix + dx, edge.y + at - (out > 0 ? 2 : 0), iw - 2 * dx, 2) < 12;
      const x = clear(ix, -1, 0, upright),
        x2 = clear(ix + iw, 1, edge.width, upright),
        y = clear(iy, -1, 0, level),
        y2 = clear(iy + ih, 1, edge.height, level);
      const ring = Object.assign(document.createElement("div"), { className: "ring" });
      Object.assign(ring.dataset, { n, shown: shown[i] });
      ring.style.cssText = `left:${x}px;top:${y}px;width:${x2 - x}px;height:${y2 - y}px`;
      box.append(ring);
      around.push([x, y, x2 - x, 2], [x, y2 - 2, x2 - x, 2], [x, y, 2, y2 - y], [x2 - 2, y, 2, y2 - y]);
      if (shown[i] !== "") rings.push({ n, say: shown[i], x, mid: (y + y2) / 2 });
    }
    // Each size's line goes in first, so no label covers one. It starts and ends on a whole pixel of the picture inside
    // what it measures, so it never covers either edge. `c` is where it is across its own way, and `from` and `to` along it.
    const hits = ([l, t, w, h], [l2, t2, w2, h2], air = 0) =>
      l < l2 + w2 + air && l2 < l + w + air && t < t2 + h2 + air && t2 < t + h + air;
    const add = (kind, [l, t, w, h], text = "") => {
      const it = Object.assign(document.createElement("span"), { className: kind, textContent: text });
      it.style.cssText = `left:${l}px;top:${t}px;${text ? "" : `width:${w}px;height:${h}px`}`;
      box.append(it);
      return it;
    };
    const lines = [],
      tags = taken.map(([l, t, w, h]) => [l - edge.x, t - edge.y, w, h]);
    for (const [way, a, b, long, say, isCounted] of JSON.parse(box.dataset.measure)) {
      const down = way === "down",
        turn = (c, at, wide, tall) => (down ? [c, at, wide, tall] : [at, c, tall, wide]),
        [W, L, ox, oy] = down ? [edge.width, edge.height, edge.x, edge.y] : [edge.height, edge.width, edge.y, edge.x];
      const [cross, start, end] = [(down ? a : b) * scale, (down ? b : a) * scale, ((down ? b : a) + long) * scale];
      if (cross < -0.5 || cross > W + 0.5 || start < -0.5 || end > L + 0.5) {
        cut.push(say);
        continue;
      }
      const from = Math.ceil((start + oy) * 2 - 0.01) / 2 - oy,
        to = Math.max(from + 0.5, Math.floor((end + oy) * 2 + 0.01) / 2 - oy),
        c = Math.round(Math.min(W - TAG.cap, Math.max(0, cross - TAG.cap / 2)) + ox) - ox;
      // In a close-up, the photo's pixels on both sides of each end: the same color means there's no edge there. A pixel drawn under 3px is too small to tell.
      const dot = scale * box.dataset.zoom,
        color = (at) => {
          const [x, y] = turn(Math.min(W - 1, cross + dot / 2), at, 0, 0);
          return pen.getImageData(Math.floor(edge.x + x), Math.floor(edge.y + y), 1, 1).data;
        };
      const ends = (at) =>
        at - dot < 0 || at + dot > L || color(at - dot / 2).some((v, i) => Math.abs(v - color(at + dot / 2)[i]) > 2);
      if (isCounted && dot >= 3 && !(ends(start) && ends(end))) loose.push(say);
      const line = { say, down, turn, W, L, c, from, to, box: turn(c, from, TAG.cap, to - from) };
      if (around.some((it) => hits(it, line.box))) crossed.push(say);
      line.el = add(`size ${way}`, line.box);
      line.tag = add("tag", [0, 0], say);
      lines.push(line);
    }
    // Then each label. It goes beside its line when that spot is blank, else straight out to the nearest one that is, in the panel or
    // off it, with a hairline back to its line. Off the panel is beside it for a line that goes down, and under it for one across.
    // One that another line is in the way of goes out by the other side of the panel, on a bent hairline.
    const near = [...document.querySelectorAll("#page>.row>.panel>.box")]
        .filter((other) => other !== box)
        .map((other) => other.getBoundingClientRect())
        .filter((r) => r.y < edge.bottom && edge.y < r.bottom),
      notes = box.closest(".row").querySelector(":scope>.legend");
    const last = Math.min(
        document.getElementById("page").getBoundingClientRect().right - margin,
        ...near.filter((r) => r.x > edge.x).map((r) => r.x - 4),
        ...(notes ? [notes.getBoundingClientRect().x + SIZE - 4] : []),
      ),
      first = Math.max(margin, ...near.filter((r) => r.x < edge.x).map((r) => r.right + 4));
    const leads = [],
      ROW = TAG.tall + 4,
      FAR = 40;
    const place = (line, bent) => {
      const { down, turn, W, L, c, from, to, tag } = line,
        wide = down ? tag.offsetWidth : TAG.tall,
        tall = down ? TAG.tall : tag.offsetWidth,
        mid = (from + to) / 2,
        others = lines.filter((it) => it !== line).map((it) => it.box);
      const leadAt = Math.round((mid - 0.5) * 2) / 2,
        clamp = (at, most) => Math.max(0, Math.min(most, at));
      let best = null,
        blocked = Infinity;
      // Takes a spot if nothing is there and it's nearer than the best so far. One whose hairline runs over something, a ring or another counts as further off.
      const take = (spot, lead, far, out) => {
        const [l, t, w, h] = spot,
          any = (list, it, air) => list.some((one) => hits(one, it, air));
        if (
          any(tags, spot, 3) ||
          any(others, spot, 3) ||
          any(leads, spot, 3) ||
          lead.some((it) => any(tags, it, 1) || any(others, it, 1))
        )
          return false;
        if (!out && (any(around, spot, 2) || !flat(edge.x + l - 3, edge.y + t - 3, w + 6, h + 6))) return false;
        const ringed = lead.some((it) => any(around, it, 0)),
          over = lead.some(([x, y, w, h]) => {
            const x1 = clamp(x, edge.width - 1),
              y1 = clamp(y, edge.height - 1);
            return !flat(edge.x + x1, edge.y + y1, Math.min(edge.width, x + w) - x1, Math.min(edge.height, y + h) - y1);
          });
        far += FAR * (ringed + over + lead.some((it) => any(leads, it, 0)));
        if (out === "beside" && (edge.x + l < first || edge.x + l + w > last)) {
          blocked = Math.min(blocked, far);
          return true;
        }
        if (!best || far < best.far) best = { far, spot, lead, out, ringed };
        return true;
      };
      // Up to where the hairline would still meet the label's side, short of its corner.
      const shifts = (size) =>
        Array.from({ length: Math.max(1, Math.floor(size) - 9) }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2));
      const straight = (side, d, out) => {
        const at = side > 0 ? c + TAG.cap + d : c - d - wide,
          lead = d > TAG.off ? [turn(side > 0 ? c + TAG.cap : at + wide - 3, leadAt, d + 3, 1)] : [];
        for (const by of shifts(tall)) {
          const along = mid - tall / 2 + by;
          if (!out && (along < TAG.inset || along + tall > L - TAG.inset)) continue;
          // Under a panel it never hangs past it.
          if (take(turn(at, out === "under" ? clamp(along, L - tall) : along, wide, tall), lead, d + Math.abs(by), out))
            return;
        }
      };
      const corner = (side, end, row) => {
        const p = side > 0 ? c + TAG.cap + 4 : c - 5,
          stop = end > 0 ? L + CLEAR + row * ROW : -CLEAR;
        if (p < 0 || p > W - 1) return;
        const lead = [
          turn(side > 0 ? c + TAG.cap : p, leadAt, 5, 1),
          end > 0 ? turn(p, leadAt, 1, stop + 3 - leadAt) : turn(p, stop - 3, 1, leadAt + 4 - stop),
        ];
        for (const by of shifts(wide))
          if (
            take(
              turn(
                down ? clamp(p - wide / 2 + by, W - wide) : p - wide / 2 + by,
                end > 0 ? stop : stop - tall,
                wide,
                tall,
              ),
              lead,
              Math.abs(stop - leadAt) + Math.abs(by),
              down ? "under" : "beside",
            )
          )
            return;
      };
      if (bent)
        for (const side of [1, -1]) {
          for (const row of down ? [0, 1, 2] : [0]) corner(side, 1, row);
          if (!down) corner(side, -1, 0);
        }
      else {
        for (let d = TAG.off; d <= W && (!best || d < best.far); d += 1)
          for (const side of [1, -1])
            if (side > 0 ? c + TAG.cap + d + wide <= W - TAG.inset : c - d - wide >= TAG.inset) straight(side, d);
        if (down) {
          straight(1, W + CLEAR - c - TAG.cap, "beside");
          straight(-1, c + CLEAR, "beside");
        } else for (const row of [0, 1, 2]) straight(1, W + CLEAR + row * ROW - c - TAG.cap, "under");
      }
      if (blocked < (best?.far ?? Infinity)) {
        again = true;
        lane = Math.max(lane, Math.ceil(tag.offsetWidth) + 2 * CLEAR);
      }
      if (!best) return false;
      const [l, t, w, h] = best.spot;
      for (const it of best.lead) {
        leads.push(it);
        tag.before(add("lead", it));
      }
      if (best.ringed) crossed.push(line.say);
      tag.style.cssText = `left:${l}px;top:${t}px`;
      tags.push(best.spot);
      if (best.out === "under") under.set(box, Math.max(under.get(box) ?? 0, t + h - edge.height));
      else taken.push([edge.x + l, edge.y + t, w, h]);
      // What a pin on it is near: the line, and its label where that's in the panel too.
      const [x, y, x2, y2] = best.out
          ? [line.box[0], line.box[1], line.box[0] + line.box[2], line.box[1] + line.box[3]]
          : [
              Math.min(l, line.box[0]),
              Math.min(t, line.box[1]),
              Math.max(l + w, line.box[0] + line.box[2]),
              Math.max(t + h, line.box[1] + line.box[3]),
            ],
        own = line.el.getBoundingClientRect();
      line.el.dataset.size = JSON.stringify([line.say, edge.x + x - own.x, edge.y + y - own.y, x2 - x, y2 - y]);
      return true;
    };
    // A size with no free spot isn't drawn, since a line with no number, or a number on another's, tells the wrong thing.
    for (const line of lines.filter((line) => !place(line, false)))
      if (!place(line, true)) {
        tight.push(line.say);
        line.el.remove();
        line.tag.remove();
      }
    // Every number is on the right of its panel, clear of it and level with its ring, so it covers nothing. When one is there
    // already it goes on the left if a panel is before this one, or a little up or down, beside the cap and
    // the blank over it too when the cap is no wider than the panel. With no room left it goes under the panel's end, and that's said. Level ones start
    // from the last, so they read in order.
    const cap = box.previousElementSibling.getBoundingClientRect(),
      low = Math.max(0, edge.height - SIZE);
    for (const { n, say, mid } of rings.sort((a, b) => Math.round(a.mid / 8) - Math.round(b.mid / 8) || b.x - a.x)) {
      const level = mid - SIZE / 2,
        right = edge.width + CLEAR,
        left = -CLEAR - SIZE,
        high = cap.right <= edge.right + CLEAR ? cap.y - edge.y - 12 : Math.min(0, level);
      const free = (l, t) =>
        taken.every((it) => !hits([it[0] - edge.x, it[1] - edge.y, it[2], it[3]], [l, t, SIZE, SIZE], 2));
      const fits = (l, t) => edge.x + l >= margin && (t === level || (t >= high && t <= low)) && free(l, t);
      let spot;
      // The left counts as 8px further, so a small step down on the right wins.
      for (let d = 0; !spot && d <= edge.height + cap.height + SIZE; d += 1)
        spot = [
          [right, level - d],
          [right, level + d],
          [left, level - d + 8],
          [left, level + d - 8],
        ].find(([l, t], i) => (i < 2 || d >= 8) && fits(l, t));
      if (!spot) {
        crowded.push(n);
        let t = level;
        while (!free(right, t)) t += 1;
        spot = [right, t];
      }
      const [l, t] = spot;
      taken.push([edge.x + l, edge.y + t, SIZE, SIZE]);
      pin(box, say, l, t);
    }
  }
  // Room for the labels under a panel, once nothing is left to place.
  for (const [box, room] of under) box.style.marginBottom = `${room}px`;
  return {
    empty,
    points,
    outside,
    crowded,
    cut,
    loose,
    crossed,
    tight,
    lane: again ? lane : 0,
    height: Math.ceil(document.getElementById("page").getBoundingClientRect().height),
  };
};

// Runs in the page after the marks, with a photo of it: puts each pinned label beside its point. Gives back those outside the crop and those with no room.
const PIN_WORDS = async (shot) => {
  const img = new Image();
  img.src = shot;
  await img.decode();
  const pen = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext(
    "2d",
    { willReadFrequently: true },
  );
  pen.drawImage(img, 0, 0);
  const outside = [],
    tight = [];
  for (const box of document.querySelectorAll("#page>.row>.panel>.box")) {
    const scale = Number(box.dataset.scale),
      edge = box.getBoundingClientRect(),
      labels = JSON.parse(box.dataset.labels).flatMap(([words, a, b]) => {
        const [x, y] = [a * scale, b * scale];
        if (x < 0 || y < 0 || x > edge.width || y > edge.height) return (outside.push(words), []);
        const el = Object.assign(document.createElement("span"), { className: "word", textContent: words });
        box.append(el);
        const high = el.offsetHeight;
        // At the photo's double scale some fonts are a hair wider, and a last word went under the rest (GitHub's Windows, 2027-01-02).
        if (high < 2 * parseFloat(getComputedStyle(el).lineHeight)) el.style.whiteSpace = "nowrap";
        return [{ el, x, y, wide: Math.ceil(el.getBoundingClientRect().width) + 1, high }];
      });
    if (!labels.length) continue;
    const blocks = [...box.querySelectorAll(":scope>.ring,:scope>.pin,:scope>.size,:scope>.tag,:scope>.lead")].map(
      (el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x - edge.x, y - edge.y, width, height];
      },
    );
    // How much the picture varies under a label, so it stands on sky before it stands on the thing.
    const busy = ([l, t, w, h]) => {
      const { data } = pen.getImageData(edge.x + l, edge.y + t, w, h);
      let low = 255,
        most = 0;
      for (let i = 0; i < data.length; i += 16) {
        const light = (data[i] + 2 * data[i + 1] + data[i + 2]) / 4;
        low = Math.min(low, light);
        most = Math.max(most, light);
      }
      return most - low;
    };
    const placed = globalThis.placeLabels(labels, { wide: edge.width, high: edge.height }, { blocks, busy });
    const lines = placed
      .flatMap((one) => (one?.line ? [`M${one.line.slice(0, 2)}L${one.line.slice(2)}`] : []))
      .join("");
    const dots = labels.map(({ x, y }, i) => (placed[i] ? `<circle cx="${x}" cy="${y}" r="4"/>` : "")).join("");
    labels[0].el.insertAdjacentHTML(
      "beforebegin",
      `<svg class="words"><path class="under" d="${lines}"/><path d="${lines}"/>${dots}</svg>`,
    );
    labels.forEach(({ el, wide }, i) => {
      if (placed[i]) el.style.cssText += `;left:${placed[i].box[0]}px;top:${placed[i].box[1]}px;width:${wide}px`;
      else (tight.push(el.textContent), el.remove());
    });
  }
  return { outside, tight };
};

// Runs in the page once the marks are on it: each panel's words and box, and each ring's number, the one it shows and its box, and each size's words and box.
const PLACES = `(() => {
  const at = (el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height]; };
  const boxes = [...document.querySelectorAll('#page>.row>.panel>.box')];
  // A part with a ring round it goes by the ring's words, since a click takes the smallest thing under it.
  const rings = [...document.querySelectorAll('.box>.ring[data-n]')], ringed = ([x, y, w, h]) => rings.some((ring) => { const [l, t, wide, high] = at(ring); return l <= x + w / 2 && t <= y + h / 2 && l + wide >= x + w / 2 && t + high >= y + h / 2; });
  return {
    panels: boxes.map((box) => { const [name, more] = box.parentElement.querySelector(':scope>.cap').children; return { cap: [name.firstChild?.data, more?.textContent].filter(Boolean).join(': '), box: at(box) }; }),
    marks: rings.map((ring) => ({ ...ring.dataset, box: at(ring) })),
    parts: [...document.querySelectorAll('.diagram [data-part]')].map((part) => ({ n: '', says: part.dataset.part, box: at(part) })).filter(({ box }) => !ringed(box)),
    words: [...document.querySelectorAll('.box>.word')].map((el) => ({ n: '', says: el.textContent, box: at(el) })),
    sizes: [...document.querySelectorAll('.box>.size')].map((line) => { const [says, l, t, w, h] = JSON.parse(line.dataset.size), { x, y } = line.getBoundingClientRect(); return { n: '', says, box: [x + l, y + t, w, h] }; }),
  };
})()`;

function chunk(body) {
  const length = Buffer.alloc(4),
    sum = Buffer.alloc(4);
  length.writeUInt32BE(body.length - 4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}

// Keep the note first: Docs recognizes light copies by its position. Other callers add notes to raw photos.
export function withNote(png, note) {
  const body = Buffer.concat([Buffer.from("iTXtherdr\0\0\0\0\0"), Buffer.from(JSON.stringify(note))]);
  const first = 33; // After the header every PNG starts with.
  return Buffer.concat([png.subarray(0, first), chunk(body), png.subarray(first)]);
}

// Without the Docs reader, check local Markdown images outside fenced and inline code.
const plainMarkdown = {
  *outsideCode(lines) {
    let fence;
    for (const [i, line] of lines.entries()) {
      const token = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (fence) {
        if (token?.startsWith(fence) && line.trim() === token) fence = null;
      } else if (token) fence = token;
      else yield i;
    }
  },
  imagesIn: (line) =>
    line.replace(/(`+).*?\1/g, "").matchAll(/!\[([^\]]*)\]\((?:<([^>]*)>|([^)]+?))(?:\s+"[^"]*")?\)/g),
  resolvePath: (name, from) =>
    /^[a-z][\w+.-]*:|^[/\\]{2}/i.test(name) ? null : path.resolve(path.dirname(from), name),
};

const SAYS = 4; // Words a side of a before and after has at least. "It stays" leaves you to find what did.
async function checkDoc(doc) {
  const { imagesIn, outsideCode, resolvePath } = hasHerdr
    ? await import("../../../../herdr-app/shared/markdown.js")
    : plainMarkdown;
  const source = await readFile(doc, "utf8"),
    lines = source.split(/\r?\n/);
  const from = path.resolve(doc).replaceAll("\\", "/");
  for (const { line, says } of shapeOf(source, from)) {
    console.log(`${line}: ${says}`);
    process.exitCode = 1;
  }
  for (const i of outsideCode(lines, null, true)) {
    const images = Array.from(imagesIn(lines[i]), ([, alt, angle, src]) => {
      const name = (angle ?? src).trim();
      return { name, caption: alt.trim(), file: resolvePath(name, from) };
    });
    // Docs overlays the two originals itself. Neither is a composed sheet.
    const paired =
      images.length === 2 &&
      images.every(({ file }) => file && !file.startsWith("//") && /\.(png|jpe?g|mp4|m4v|mov|webm|mkv)$/i.test(file)) &&
      path.relative(images[0].file, images[1].file) !== "" &&
      images.some(({ caption }) => /^before(?::|$)/i.test(caption)) &&
      images.some(({ caption }) => /^after(?::|$)/i.test(caption));
    for (const { caption } of paired ? images : []) {
      const [, side, words = ""] = /^([^:]+)(?::\s*(.*))?$/s.exec(caption);
      if (words.split(/\s+/).filter(Boolean).length >= SAYS) continue;
      console.log(
        `${i + 1}: "${side}" says too little. Say what it shows and the one thing to notice, in a whole sentence.`,
      );
      process.exitCode = 1;
    }
    for (const { name, file } of images) {
      if (!file || file.startsWith("//") || !/\.(png|jpe?g)$/i.test(file) || existsSync(file)) continue;
      console.log(`${i + 1}: ${name} (missing)`);
      process.exitCode = 1;
    }
  }
}

// The light copy's place, and whether what's there is one: its note opens with these words, which Docs looks for too
// (herdr-app/shared/doc-images.js), since a doc can have a photo of the light theme under that name.
export const lightOf = (out) => out.replace(/(\.png)?$/i, "-light$1");
const isLightCopy = (png) => png.toString("latin1", 37, 200).startsWith('iTXtherdr\0\0\0\0\0{"theme":"light"');

// Named for the whole path, so two sessions' report.png don't overwrite each other's.
const checkCopy = (out) =>
  path.join(
    os.tmpdir(),
    `check-${createHash("sha1").update(path.resolve(out)).digest("hex").slice(0, 8)}-${path.basename(out)}`,
  );

// How big a spot is saved so it's whole in `most`, and at most doubled. Even, since it's drawn at half, and rounded
// down, since a row past the spot's end has nothing on it and shows as a line. The bit more is for 383.99999.
export function fitted([width, height], most) {
  const scale = Math.min(most[0] / width, most[1] / height, 2),
    even = (px) => 2 * Math.max(1, Math.floor((px * scale) / 2 + 1e-6));
  return { scale, width: even(width), height: even(height) };
}

const cardFolder = (out) => path.join(path.dirname(path.resolve(out)), "card");
// Whether a card's picture that Home shows was saved there before. Stops at a card.json this script didn't write, which a save would replace.
async function savedBefore(folder) {
  const file = path.join(folder, "card.json");
  if (!existsSync(file)) return false; // Pictures with none are a save that stopped halfway.
  const it = await readFile(file, "utf8")
    .then(JSON.parse)
    .catch(() => null);
  const size = (px) => Array.isArray(px) && px.length === 2 && px.every((n) => n > 0);
  if (typeof it?.at === "number" && typeof it.light === "boolean" && size(it.big) && size(it.small))
    return it.after === true; // Home shows no other.
  throw new Error(`${file} isn't a card this script saved, so it's left alone. Write the picture to another folder`);
}

// The spot a card's picture is of, [x, y, width, height]. `photos` is each one's file and size. A light photo with no crop is the
// same spot as the dark one. Stops at one that runs past a photo, since what's past it would be saved as a blank band.
export function spotOf(crop, photos) {
  const spot = crop ?? [0, 0, ...photos[0].size],
    [x, y, width, height] = spot;
  if (!(width > 0 && height > 0)) throw new Error(`The card's crop needs a width and a height: [${spot.join(", ")}]`);
  for (const { file, size } of photos) {
    if (x < 0 || y < 0 || x + width > size[0] || y + height > size[1])
      throw new Error(`The card's spot [${spot.join(", ")}] runs past ${file}, which is ${size.join("x")}`);
  }
  return spot;
}

// Whether what a panel says makes it one of how it was, or one of the options.
const isWasOf = (says) => /^(before|today)\b/i.test(says),
  isOptionOf = (says) => /^(\d*[a-z]([.:,)]|$)|\d+[a-z]\s)/i.test(says);

// Why a photo or a spot isn't one for a card, or null when it is.
export function cardRefused({ rows }, { img, light }, spot) {
  const same = (one, other) => Boolean(one && other) && path.normalize(one) === path.normalize(other),
    starts = (panel, words) => words.test(panel.says),
    isWas = (panel) => isWasOf(panel.says),
    isOption = (panel) => isOptionOf(panel.says),
    panels = [];
  let heading = "";
  for (const row of rows) {
    if (typeof row === "string") heading = row;
    else {
      const all = (row.panels ?? row).map((panel) => ({ ...panel, says: panel.cap || heading }));
      panels.push(...all.map((panel) => ({ ...panel, paired: all.some(isWas) })));
    }
  }
  // Beside options Now is how it is today, unless it's in one row with a Before.
  const options = panels.some(isOption),
    isDone = (panel) => starts(panel, /^(after|new)\b/i) || (starts(panel, /^now\b/i) && (!options || panel.paired)),
    isOther = (panel) => isWas(panel) || isOption(panel) || (starts(panel, /^now\b/i) && !isDone(panel)),
    of = (photo, which) => panels.filter((panel) => same(panel.img, photo) && which(panel));
  const done = of(img, isDone);
  if (!done.length) return "its photo isn't the one of a panel here that's captioned After, Now or New";
  // One photo can hold how it was and how it is now, so what counts is how much of the spot only the first of them shows.
  const only = of(img, isOther).map(({ crop }) => {
    const seen = within(spot, crop);
    return area(seen) - Math.max(...done.map((panel) => area(within(seen, panel.crop))));
  });
  if (Math.max(0, ...only) > area(spot) / 10)
    return "part of its spot is an option or how it was, so crop to the finished one";
  if (of(light, isOther).length && !of(light, isDone).length) return "its light photo is of an option or of how it was";
  const [, , width, height] = spot;
  if (width > height * FLATTEST) return `its spot is a strip, ${width}x${height}, so take more above and below it`;
  if (height > width * TALLEST) return `its spot is a strip, ${width}x${height}, so take more on both sides of it`;
  return null;
}
const area = ([, , wide, high]) => wide * high;
// The part of a box that's in a crop, which with none is the whole photo.
function within([x, y, wide, high], crop) {
  if (!crop) return [x, y, wide, high];
  const [left, top] = [Math.max(x, crop[0]), Math.max(y, crop[1])];
  return [
    left,
    top,
    Math.max(0, Math.min(x + wide, crop[0] + crop[2]) - left),
    Math.max(0, Math.min(y + high, crop[1] + crop[3]) - top),
  ];
}

// The color there's most of along a picture's four edges, as #rrggbb. It runs in the page, so it uses nothing from outside itself.
async function edgeColor(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const { width, height } = img,
    canvas = Object.assign(document.createElement("canvas"), { width, height }),
    page = canvas.getContext("2d", { willReadFrequently: true }),
    many = new Map();
  page.drawImage(img, 0, 0);
  for (const edge of [
    [0, 0, width, 1],
    [0, height - 1, width, 1],
    [0, 0, 1, height],
    [width - 1, 0, 1, height],
  ]) {
    const { data } = page.getImageData(...edge);
    for (let i = 0; i < data.length; i += 4) {
      const color = `#${[data[i], data[i + 1], data[i + 2]].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
      many.set(color, (many.get(color) ?? 0) + 1);
    }
  }
  return [...many].sort(([, a], [, b]) => b - a)[0][0];
}

// Saves the spot an agent's card on Home shows, in both sizes and each theme there's a photo of, with card.json saying
// when and how big, since Herdr can't ask a file either, `of` as the name of the picture it goes with, `after` that it's of finished work,
// `by` as the terminal of the session that saved it, inside Herdr, and `ground` as the color around each photo's edge, which fills the rest
// of the frame it stands in.
async function saveCard(spot, photos, folder, of, shoot, groundOf) {
  const sizes = { big: fitted(spot.slice(2), CARD.big), small: fitted(spot.slice(2), CARD.small) };
  // All taken before the last ones go, so Chrome failing leaves those, and there's none for a moment instead of seconds.
  const taken = [],
    ground = {};
  for (const { theme, file } of photos)
    for (const [name, size] of Object.entries(sizes)) {
      const png = await shoot(file, spot, size);
      taken.push([`${theme}-${name}.png`, png]);
      if (name === "big") ground[theme] = await groundOf(png);
    }
  await mkdir(folder, { recursive: true });
  // Only its own files go, and card.json first, so a save that stops halfway leaves no picture rather than half of one.
  for (const name of ["card.json", "light-big.png", "light-small.png"])
    await rm(path.join(folder, name), { force: true });
  for (const [name, png] of taken) await writeFile(path.join(folder, name), png);
  const size = ({ width, height }) => [width, height];
  await writeFile(
    path.join(folder, "card.json"),
    JSON.stringify({
      at: Date.now(),
      of,
      after: true,
      by: process.env.HC_TERMINAL_ID,
      light: photos.length > 1,
      ground,
      big: size(sizes.big),
      small: size(sizes.small),
    }),
  );
}

// Writes the picture and its half-size copy, and returns their paths, the copy's
// size, and anything to look at. `chrome`, `fonts`, and `opened`, a Chrome that's already open, are for the tests.
export async function drawPicture(specFile, out, { chrome, fonts, opened, page = PAGE } = {}) {
  const spec = (await import(pathToFileURL(path.resolve(specFile)).href)).default;
  const from = path.dirname(path.resolve(specFile));
  const { card } = spec;
  if (card && !card.img) throw new Error("A card needs an img, the photo its spot is in");
  const missing = [...panelsOf(spec.rows), ...(card ? [card, { img: card.light }] : [])].filter(
    (p) => p.img && !existsSync(path.resolve(from, p.img)),
  );
  const wrong = panelsOf(spec.rows)
    .flatMap((p) => p.measure ?? [])
    .find(([way, a, b, long]) => !/^(down|across)$/.test(way) || ![a, b].every(Number.isFinite) || !(long > 0));
  if (wrong) throw new Error(`A size is ['down' or 'across', x, y, how long]: ${JSON.stringify(wrong)}`);
  if (missing.length) throw new Error(`No photo at ${missing.map((p) => path.resolve(from, p.img)).join(", ")}`);

  const folder = cardFolder(out),
    before = await savedBefore(folder).catch((error) => {
      if (card) throw error;
      return false;
    });

  const warnings = [];
  const face = fontCss(fonts);
  if (!hasHerdr) warnings.push("Herdr is unavailable, so pictures use plain colors and the system font.");
  else if (!face)
    warnings.push(`${UI_FONT} is missing from ${path.resolve(fonts ?? FONTS)}, so the labels are in the system font.`);

  const browser = opened ?? (await launchChrome({ width: page, height: 2000 }, chrome));
  let id;
  // Named so that herdr-app/test/temp-folder.mjs, which this can't count on having, takes it away after a killed run.
  const tmp = await mkdtemp(path.join(os.tmpdir(), `tc-tests-${process.pid}-`));
  try {
    const file = path.join(tmp, "page.html");
    await writeFile(file, pageHtml(spec, { from, fonts: face, page }));
    const tab = await browser.newPage(),
      { cdp } = tab;
    id = tab.id;
    await cdp.send("Page.enable");
    let small, width, height, says;
    const lay = async (lane = 0) => {
      const loaded = cdp.once("Page.loadEventFired");
      await cdp.send("Page.navigate", { url: pathToFileURL(file).href });
      await loaded;
      const laid = await cdp.evaluate(arrange(lane));
      ({ small, says, width, height } = laid);
      return laid;
    };
    const { broken, wrong: misdrawn } = await lay();
    if (misdrawn) throw new Error(misdrawn);
    if (broken.length) throw new Error(`Chrome couldn't read ${broken.join(", ")}`);
    // The card's photos are read before anything is written, so a bad one leaves the picture that was there.
    const photos = card
      ? Object.entries({ dark: card.img, light: card.light })
          .filter(([, photo]) => photo)
          .map(([theme, photo]) => ({ theme, file: path.resolve(from, photo) }))
      : [];
    for (const photo of photos) {
      const { file } = photo;
      photo.size = await cdp
        .evaluate(
          `(async () => { const img = new Image(); img.src = ${JSON.stringify(pathToFileURL(file).href)}; await img.decode(); return [img.naturalWidth, img.naturalHeight]; })()`,
        )
        .catch(() => {
          throw new Error(`Chrome couldn't read ${file}`);
        });
    }
    const asked = card && spotOf(card.crop, photos);
    // A page that is a file can't read another one's pixels, so the photo goes in with its bytes.
    const whole =
      card &&
      (await cdp.evaluate(
        `(async () => {
          const img = new Image();
          img.src = ${JSON.stringify(`data:image/png;base64,${(await readFile(photos[0].file)).toString("base64")}`)};
          await img.decode();
          const [width, height] = ${JSON.stringify([0, 1].map((i) => Math.min(...photos.map(({ size }) => size[i]))))}; // Both themes have to have it.
          const page = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
          page.drawImage(img, 0, 0);
          return (${wholeSpot})(page.getImageData(0, 0, width, height), ${JSON.stringify(asked)});
        })()`,
        60000,
      ));
    const { spot } = whole ?? {},
      why = !card
        ? null
        : whole.cut.length
          ? `its spot runs through words at its ${whole.cut.join(" and ")}, so crop around whole things, with a little room beside them`
          : cardRefused(spec, card, spot),
      saves = card && !why;
    const shoot = async (to, deviceScaleFactor) => {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile: false });
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" }, 60000);
      if (to) await writeFile(to, Buffer.from(data, "base64"));
      return data;
    };
    if (panelsOf(spec.rows).some((p) => p.marks?.length || p.measure?.length)) {
      const mark = async () =>
        cdp.evaluate(
          `(${MARK})(${JSON.stringify(`data:image/png;base64,${await shoot(null, 1)}`)}, ${JSON.stringify(PIN)}, ${JSON.stringify(TAG)})`,
          60000,
        );
      let marked = await mark();
      // A size's label that belongs beside its panel didn't fit there, so it's all laid out again with that room.
      if (marked.lane) {
        await lay(marked.lane);
        marked = await mark();
      }
      const { empty, points, outside, crowded, cut, loose, crossed, tight } = marked;
      height = marked.height;
      // "The 4px line runs", or "The 4px, 6px lines run".
      const sizes = (list, one, many) => {
        const all = [...new Set(list)];
        return `The ${all.join(", ")} line${all.length > 1 ? `s ${many}` : ` ${one}`}`;
      };
      if (cut.length)
        warnings.push(
          `${sizes(cut, "runs", "run")} past the crop, so there's nothing drawn for it. Count from the photo's own corner, and crop wider than the gap.`,
        );
      if (loose.length)
        warnings.push(
          `${sizes(loose, "doesn't", "don't")} start and end at an edge, so the number may be wrong. Zoom in and count the photo's pixels again.`,
        );
      if (crossed.length)
        warnings.push(
          `${sizes(crossed, "runs", "run")} into a ring. Take the ring off, since the line already shows where to look.`,
        );
      if (tight.length)
        warnings.push(
          `${sizes(tight, "has", "have")} no room for a number, so ${tight.length > 1 ? "they aren't" : "it isn't"} drawn. Measure fewer things in that panel, or split it into two.`,
        );
      const name = (list) => `Mark${list.length > 1 ? "s" : ""} ${[...new Set(list)].join(", ")}`;
      if (empty.length)
        warnings.push(
          `${name(empty)} ${empty.length > 1 ? "are" : "is"} around blank space. Put the box on the thing the note is about, and mark something taken away in Before.`,
        );
      if (outside.length)
        warnings.push(
          `${name(outside)} ${outside.length > 1 ? "are" : "is"} outside the crop, so there's no ring. Count from the photo's own corner, not the crop's.`,
        );
      if (crowded.length)
        warnings.push(
          `${name(crowded)} ${crowded.length > 1 ? "have" : "has"} no room beside the panel. Mark fewer things in it, or split it into two.`,
        );
      if (points.length)
        warnings.push(
          `${name(points)} ${points.length > 1 ? "have" : "has"} no box, so it isn't clear what ${points.length > 1 ? "they point" : "it points"} at. Give [number, x, y, width, height].`,
        );
    }
    if (panelsOf(spec.rows).some((p) => p.labels?.length)) {
      const { outside, tight } = await cdp.evaluate(
        `(${PIN_WORDS})(${JSON.stringify(`data:image/png;base64,${await shoot(null, 1)}`)})`,
        60000,
      );
      const named = (list) => list.map((words) => `"${words}"`).join(", ");
      if (outside.length)
        warnings.push(
          `${named(outside)} points outside the crop, so it isn't drawn. Count from the photo's own corner.`,
        );
      if (tight.length)
        warnings.push(
          `${named(tight)} has no room, so it isn't drawn. Use fewer or shorter labels there, or a larger picture.`,
        );
    }
    const light = lightOf(out),
      mine = !existsSync(light) || isLightCopy(await readFile(light));
    if (!mine)
      warnings.push(
        `${light} isn't a copy this script made, so it's left alone and this picture has none in light. Move it, or give this one another name.`,
      );
    const { panels, marks, parts, sizes, words } = await cdp.evaluate(PLACES),
      sized = ({ box, ...rest }) => ({ ...rest, box: box.map((px) => Math.round(px * 2)) });
    const note = {
      panels: panels.map(sized),
      marks: marks
        .map(({ n, shown, box }) => ({ ...sized({ n: shown, box }), says: spec.legend?.[n - 1] ?? "" }))
        .concat([...sizes, ...parts, ...words].map(sized)),
    };
    // Only the colors change between the two, so they're one size and a comment pinned on one is on the same spot of the other.
    // Dark is last, since the card's pictures are taken on the same page.
    const taken = [];
    for (const [theme, to] of Object.entries({ ...(mine && { light }), dark: out })) {
      await cdp.evaluate(`document.documentElement.dataset.theme = "${theme}"`);
      const png = Buffer.from(await shoot(null, 2), "base64");
      taken.unshift([to, withNote(png, theme === "light" ? { theme, ...note } : note)]);
      await shoot(checkCopy(to), 1);
    }
    // The light one is there first, since Docs looks for it as soon as it finds the other.
    for (const [to, png] of taken.toReversed()) await writeFile(to, png);
    const checks = taken.map(([to]) => checkCopy(to));
    if (saves) {
      const show = (html) =>
        cdp.evaluate(
          `document.body.innerHTML = ${JSON.stringify(html)}; document.images[0].decode().then(() => document.images[0].naturalWidth)`,
        );
      const photograph = async (file, [x, y], { scale, width, height }) => {
        const src = pathToFileURL(file).href,
          w = await show(`<img src="${src}">`);
        await show(
          `<div style="position:fixed;inset:0;overflow:hidden"><img src="${src}" style="position:absolute;max-width:none;width:${w * scale}px;left:${-x * scale}px;top:${-y * scale}px"></div>`,
        );
        await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
        const { data } = await cdp.send("Page.captureScreenshot", { format: "png" }, 60000);
        return Buffer.from(data, "base64");
      };
      const groundOf = (png) =>
        cdp.evaluate(`(${edgeColor})(${JSON.stringify(`data:image/png;base64,${png.toString("base64")}`)})`, 60000);
      await saveCard(spot, photos, folder, path.basename(out), photograph, groundOf);
      if (spot[2] > CARD_WIDE)
        warnings.push(
          `The card's spot is ${spot[2]}px wide, so its words are too small to read there. Pick one thing, up to about ${CARD_WIDE}px.`,
        );
    }
    cdp.close();
    warnings.push(...says);
    // A small photo is fine for the whole screen once its own close-up is in the picture too.
    const close = new Set(small.filter((p) => p.real >= FIT.least).map((p) => p.src)),
      far = small.filter((p) => p.say !== undefined && !close.has(p.src));
    // Two sides of one thing are for comparing, and so are options. Photos of twelve rooms aren't, and are too small to look at.
    const compares = panelsOf(spec.rows)
        .map((part) => part.cap ?? String(part))
        .some((says) => isWasOf(says) || isOptionOf(says) || /^(after|new|now)\b/i.test(says)),
      alone =
        !compares && far.some((p) => p.real < 0.5)
          ? " To look at each for itself, put it in the doc on its own, at full width."
          : "";
    if (far.length)
      warnings.push(
        `${far.map((p) => `"${p.say}"`).join(", ")} ${far.length > 1 ? "are" : "is"} drawn at ${Math.round(Math.min(...far.map((p) => p.real)) * 100)}% of real size, so the words can't be read. Crop to what matters, or add a row with a close-up of it.${alone}`,
      );
    const compared = panelsOf(spec.rows).filter((p) => /^(before|after)\b/i.test(p.cap));
    if (
      compared.some((p) => /^before\b/i.test(p.cap)) &&
      compared.some((p) => /^after\b/i.test(p.cap)) &&
      !compared.some((p) => p.marks?.length || p.measure?.length || p.labels?.length) &&
      compared.some((p) => !p.chart)
    )
      warnings.push("Before and After have no marks. Mark what changed.");
    if (height > TWO_SCREENS)
      warnings.push(`It is ${height}px tall, past two screens (${TWO_SCREENS}px), so split it by screen.`);
    return {
      out,
      light: mine ? light : null,
      checks,
      width,
      height,
      card: { folder, saved: Boolean(saves), before, why },
      warnings,
    };
  } finally {
    await (opened ? opened.closePage(id) : browser.close());
    await rm(tmp, { recursive: true, force: true });
  }
}

// What it says about the agent's card. It can't tell whose folder this is, so it says which ones Home looks in.
export function cardSays({ folder, saved, before, why = null }) {
  if (saved)
    return `Card picture saved in ${folder}. Home shows it on your card when that's directly in ~/docs/<your agent name>/ or in your plan's own folder in ~/docs.`;
  if (why)
    return before
      ? `WARN No new picture saved for your card: ${why}. Home still shows the one saved earlier in ${folder}.`
      : `WARN No picture saved for your card on Home: ${why}.`;
  return before
    ? `The card picture saved earlier in ${folder} is unchanged. A \`card\` line in the spec replaces it.`
    : "No picture saved for your card on Home, since the spec has no `card` line. The top of picture.mjs says how to add one.";
}

async function main() {
  const [spec, out, ...how] = process.argv.slice(2);
  if (spec === "--check" && out && !how.length) return checkDoc(out);
  if (!spec || !out || spec === "--check" || how.some((word) => word !== "phone")) {
    console.error(
      "usage: node picture.mjs <spec.mjs> <out.png> [phone]\n       node picture.mjs --check <doc.md>\nIt writes the light copy too. The top of picture.mjs says what a spec holds.",
    );
    process.exit(2);
  }
  const { light, checks, width, height, card, warnings } = await drawPicture(spec, out, {
    page: how.includes("phone") ? PHONE : PAGE,
  });
  console.log(
    `${[out, light].filter(Boolean).join("\n")}\n(${width * 2}x${height * 2})\nCheck these copies (${width}x${height}): ${checks.join(" ")}`,
  );
  console.log(cardSays(card));
  for (const warning of warnings) console.error(`WARN ${warning}`);
}

if (isMain(import.meta.url))
  await main().catch((error) => {
    console.error(`picture.mjs: ${error.message}`);
    process.exit(1);
  });
