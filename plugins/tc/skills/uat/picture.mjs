#!/usr/bin/env node
// Draws the before and after, options, and report pictures ui.md's picture
// standard asks for, so every session's look the same and none lays out its own.
//
//   node picture.mjs <spec.mjs> <out.png>
//
// The spec is a module whose default export lists what goes in the picture, and
// this draws the dark page, the labels in Allo, the numbered marks, and the legend:
//
//   export default {
//     title: 'The file list keeps its place',
//     note: 'A line under the title.',            // optional
//     rows: [
//       '250. Where does the list go?',           // a string is a section's heading
//       [                                         // a list is one row of panels
//         { img: 'before.png', crop: [x, y, w, h], cap: 'Before, 830px, dark' },
//         { img: 'after.png', crop: [x, y, w, h], cap: 'After, 830px, dark', marks: [[1, 1340, 336]] },
//         { img: 'after.png', crop: [x, y, w, h], zoom: 4, cap: 'The corner, 4x' },
//         { html: '<b>Rough idea</b>', w: 400, h: 300, cap: '250a. Beside it', pick: true, theme: 'light' },
//       ],
//     ],
//     legend: ['What mark 1 shows.'],             // optional
//     foot: 'What looks off or was not tried.',   // optional
//     css: '.light { background: #fffcf0 }',      // optional, for html panels
//   };
//
// A photo's path is read from the spec's folder, its marks are in the photo's own
// pixels, and without a crop it goes in whole, like a walkthrough's contact sheet;
// zoom: 0.5 halves one. A drawing's marks are counted from its corner, and `theme`
// is a class on it. It writes the picture at twice its size, and a copy at half
// that in the temp folder for the session to check.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { isMain, launchChrome } from './walk.mjs';

// Two of the 1080px tall windows ui.md names; chat shrinks anything taller.
export const TWO_SCREENS = 2160;
const WEIGHTS = { Regular: 400, Medium: 500, SemiBold: 600, Bold: 700 };
// This repo's own copy, found from the real file, since sessions run it through a link.
const FONTS = path.join(path.dirname(realpathSync(fileURLToPath(import.meta.url))), '../../../../fonts/allo-tt');

// The @font-face rules with the font inside them, since Chrome won't let a page
// opened from a file read a font beside it. Empty when any weight is missing.
export function fontCss(dir = FONTS) {
  const files = Object.entries(WEIGHTS).map(([name, weight]) => [path.join(dir, `AlloTT-${name}.ttf`), weight]);
  if (files.some(([file]) => !existsSync(file))) return '';
  return files
    .map(([file, weight]) => `@font-face{font-family:Allo;font-weight:${weight};src:url(data:font/ttf;base64,${readFileSync(file).toString('base64')})}`)
    .join('\n');
}

const CSS = `
*{box-sizing:border-box;margin:0}
body{background:#100f0f;color:#e6e4d9;font:400 15px/1.45 Allo,system-ui,"Segoe UI",sans-serif}
#page{display:inline-block;padding:36px 40px 40px}
h1{font-size:26px;font-weight:600;line-height:1.25}
h2{font-size:20px;font-weight:600;line-height:1.3;margin-top:56px}
h2+.row{margin-top:16px}
.note{color:#a3a199;margin-top:4px}
h1,h2,.note,.legend{max-width:1100px}
.row{display:flex;gap:28px;align-items:flex-start;margin-top:26px}
.cap{font-weight:600;font-size:16px;margin-bottom:8px}
.pick{color:#d0a215;margin-left:10px}
.box{position:relative;outline:1px solid #343331}
.view{position:relative;overflow:hidden}
.photo{position:absolute;transform-origin:0 0}
.n{display:inline-block;width:24px;height:24px;border-radius:50%;background:#d0a215;color:#100f0f;font-weight:700;font-size:14px;line-height:24px;text-align:center;flex:none}
.pin{position:absolute;transform:translate(-50%,-50%);box-shadow:0 0 0 2px #100f0f}
.legend{display:grid;gap:8px;margin-top:26px}
.legend div{display:flex;gap:12px}`;

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const mark = (n, style = '') => `<span class="n${style && ' pin'}"${style && ` style="${style}"`}>${escape(n)}</span>`;

function panel({ img, crop, html, w, h, zoom = 1, cap = '', pick, theme = '', marks = [] }, from) {
  const [x, y, width, height] = crop ?? [0, 0, w, h];
  const pins = marks.map(([n, a, b]) => mark(n, `left:${(a - x) * zoom}px;top:${(b - y) * zoom}px`)).join('');
  // A whole photo's size isn't known until Chrome has read it, so measure() sets it.
  const size = width === undefined ? `data-zoom="${zoom}"` : `style="width:${width * zoom}px;height:${height * zoom}px"`;
  const inside = img
    ? `<img class="photo" src="${pathToFileURL(path.resolve(from, img)).href}" style="left:${-x * zoom}px;top:${-y * zoom}px;transform:scale(${zoom})${zoom >= 2 ? ';image-rendering:pixelated' : ''}">`
    : html;
  return `<div><div class="cap">${escape(cap)}${pick ? '<span class="pick">my pick</span>' : ''}</div>
<div class="box"><div class="view ${escape(theme)}" ${size}>${inside}</div>${pins}</div></div>`;
}

export function pageHtml({ title, note, rows, legend = [], foot, css = '' }, { from = '.', fonts = '' } = {}) {
  const row = (item) => typeof item === 'string'
    ? `<h2>${escape(item)}</h2>`
    : `<div class="row">${item.map((p) => panel(p, from)).join('\n')}</div>`;
  return `<!doctype html><meta charset="utf-8"><style>${fonts}${CSS}\n${css}</style><body><div id="page">
<h1>${escape(title)}</h1>${note ? `<div class="note">${escape(note)}</div>` : ''}
${rows.map(row).join('\n')}
${legend.length ? `<div class="legend">${legend.map((text, i) => `<div>${mark(i + 1)}<span>${escape(text)}</span></div>`).join('')}</div>` : ''}
${foot ? `<div class="note" style="margin-top:18px">${escape(foot)}</div>` : ''}</div>`;
}

// Runs in the page: waits for every photo and the font, gives the whole photos
// their size, and says how big the page came out.
const MEASURE = `(async () => {
  const broken = [];
  for (const img of document.images) await img.decode().catch(() => broken.push(decodeURI(img.src)));
  for (const view of document.querySelectorAll('[data-zoom]')) {
    const img = view.querySelector('img');
    view.style.width = img.naturalWidth * view.dataset.zoom + 'px';
    view.style.height = img.naturalHeight * view.dataset.zoom + 'px';
  }
  await document.fonts.ready;
  const box = document.getElementById('page').getBoundingClientRect();
  return { broken, width: Math.ceil(box.width), height: Math.ceil(box.height) };
})()`;

// Named for the whole path, so two sessions' report.png don't overwrite each other's.
const checkCopy = (out) =>
  path.join(os.tmpdir(), `check-${createHash('sha1').update(path.resolve(out)).digest('hex').slice(0, 8)}-${path.basename(out)}`);

// Writes the picture and its half-size copy, and returns their paths, the copy's
// size, and anything to look at. `chrome` and `fonts` are for the tests.
export async function drawPicture(specFile, out, { chrome, fonts } = {}) {
  const spec = (await import(pathToFileURL(path.resolve(specFile)).href)).default;
  const from = path.dirname(path.resolve(specFile));
  const missing = spec.rows.flat().filter((p) => p.img && !existsSync(path.resolve(from, p.img)));
  const unsized = spec.rows.flat().find((p) => p.html && !(p.w && p.h));
  if (unsized) throw new Error(`An html panel needs w and h: ${unsized.cap ?? unsized.html.slice(0, 60)}`);
  if (missing.length) throw new Error(`No photo at ${missing.map((p) => path.resolve(from, p.img)).join(', ')}`);

  const warnings = [];
  const face = fontCss(fonts);
  if (!face) warnings.push(`Allo is missing from ${path.resolve(fonts ?? FONTS)}, so the labels are in the system font.`);

  // Wide enough that no row of panels wraps or shrinks before it is measured.
  const browser = await launchChrome({ width: 8000, height: 2000 }, chrome);
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'picture-'));
  try {
    const file = path.join(tmp, 'page.html');
    await writeFile(file, pageHtml(spec, { from, fonts: face }));
    const { cdp } = await browser.newPage();
    await cdp.send('Page.enable');
    const loaded = cdp.once('Page.loadEventFired');
    await cdp.send('Page.navigate', { url: pathToFileURL(file).href });
    await loaded;
    const { broken, width, height } = await cdp.evaluate(MEASURE);
    if (broken.length) throw new Error(`Chrome couldn't read ${broken.join(', ')}`);
    const shoot = async (to, deviceScaleFactor) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, 60000);
      await writeFile(to, Buffer.from(data, 'base64'));
    };
    const check = checkCopy(out);
    await shoot(out, 2);
    await shoot(check, 1);
    cdp.close();
    if (height > TWO_SCREENS) warnings.push(`It is ${height}px tall, past two screens (${TWO_SCREENS}px), so split it by screen.`);
    return { out, check, width, height, warnings };
  } finally {
    await browser.close();
    await rm(tmp, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) {
  const [spec, out] = process.argv.slice(2);
  if (!spec || !out) {
    console.error('usage: node picture.mjs <spec.mjs> <out.png>\nThe top of picture.mjs says what a spec holds.');
    process.exit(2);
  }
  try {
    const { check, width, height, warnings } = await drawPicture(spec, out);
    console.log(`${out} (${width * 2}x${height * 2})\nCheck this copy: ${check} (${width}x${height})`);
    for (const warning of warnings) console.error(`WARN ${warning}`);
  } catch (error) {
    console.error(`picture.mjs: ${error.message}`);
    process.exit(1);
  }
}
