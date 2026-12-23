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
//     card: { img: 'after.png', light: 'after-light.png', crop: [x, y, w, h] }, // optional, your agent's picture on Home
//   };
//
// A photo's path is read from the spec's folder, its marks are in the photo's own
// pixels, and without a crop it goes in whole, like a walkthrough's contact sheet;
// zoom: 0.5 halves one. A drawing's marks are counted from its corner, and `theme`
// is a class on it. It writes the picture at twice its size, and a copy at half
// that in the temp folder for the session to check.
//
// `card` is the spot worth a glance, saved in card/ beside the picture, where Herdr's
// Home finds it when that folder is ~/docs/<your agent name>/ or your plan's in ~/docs. The
// card that opens shows the spot whole. At rest every card's picture is one size, 192 by
// 152, so it shows the spot with what's around it in the photo: give a photo of the screen
// and a crop, never one cut to the spot. A tall spot shows its top there and one past
// 800px wide its left. Pick one thing with a shape or a color to know it by, like a chart,
// a card, or a colored list, since a page of text is only gray lines at that size. Its edges go
// around whole things: Herdr shows the spot as it's saved, and a row or a word cut in two reads
// as broken. `light` is the same spot in the light theme. Without the line your card is words, which is fine.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { isMain, launchChrome } from './walk.mjs';

// Two of the 1080px tall windows ui.md names; chat shrinks anything taller.
export const TWO_SCREENS = 2160;
// A card's picture on Home at double density: the most the opened one takes, and the one size of the one at rest, which
// herdr-app/mods/tc-docs draws at half of what's saved, so no row of pixels is left out.
export const CARD = { big: [796, 600], small: [384, 304] };
// The least and the most of the photo the one at rest shows across. Under the least a small spot is blown up past telling what
// it is. Past the most its shapes are too small to, and so are the words on the card that opens.
const CARD_LEAST = 360, CARD_WIDE = 800;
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

// How big a spot is saved so it's whole in `most`, and at most doubled. Even, since it's drawn at half, and rounded
// down, since a row past the spot's end has nothing on it and shows as a line. The bit more is for 383.99999.
export function fitted([width, height], most) {
  const scale = Math.min(most[0] / width, most[1] / height, 2), even = (px) => 2 * Math.max(1, Math.floor((px * scale) / 2 + 1e-6));
  return { scale, width: even(width), height: even(height) };
}

const cardFolder = (out) => path.join(path.dirname(path.resolve(out)), 'card');
// Whether a card's picture was saved there before. Stops at a card.json this script didn't write, which a save would replace.
async function savedBefore(folder) {
  const file = path.join(folder, 'card.json');
  if (!existsSync(file)) return false; // Pictures with none are a save that stopped halfway.
  const it = await readFile(file, 'utf8').then(JSON.parse).catch(() => null);
  const size = (px) => Array.isArray(px) && px.length === 2 && px.every((n) => n > 0);
  if (typeof it?.at === 'number' && typeof it.light === 'boolean' && size(it.big) && size(it.small)) return true;
  throw new Error(`${file} isn't a card this script saved, so it's left alone. Write the picture to another folder`);
}

// The spot a card's picture is of, [x, y, width, height]. `photos` is each one's file and size. A light photo with no crop is the
// same spot as the dark one. Stops at one that runs past a photo, since what's past it would be saved as a blank band.
export function spotOf(crop, photos) {
  const spot = crop ?? [0, 0, ...photos[0].size], [x, y, width, height] = spot;
  if (!(width > 0 && height > 0)) throw new Error(`The card's crop needs a width and a height: [${spot.join(', ')}]`);
  for (const { file, size } of photos) {
    if (x < 0 || y < 0 || x + width > size[0] || y + height > size[1]) throw new Error(`The card's spot [${spot.join(', ')}] runs past ${file}, which is ${size.join('x')}`);
  }
  return spot;
}

// What the picture at rest shows: the spot, made the one shape every card's has with what's around it in the photo. The room it
// gains is mostly under it, so its own top is what's at the top. `size` is the photo's, and it never runs past that.
export function aroundOf([x, y, width, height], size) {
  const [w, h] = CARD.small, wide = Math.min(Math.max(CARD_LEAST, Math.min(CARD_WIDE, width)), size[0], (size[1] * w) / h), high = (wide * h) / w;
  const within = (at, room, most) => Math.max(0, Math.min(most - room, at));
  return [within(x - Math.max(0, wide - width) / 2, wide, size[0]), within(y - Math.min(12, Math.max(0, high - height) / 2), high, size[1]), wide, high];
}

// Saves the spot an agent's card on Home shows, in both sizes and each theme there's a photo of, with card.json saying
// when and how big, since Herdr can't ask a file either. Gives back what the one at rest shows.
async function saveCard(spot, photos, folder, shoot) {
  // The light one is the same place in its photo, so both have to have it.
  const least = [0, 1].map((i) => Math.min(...photos.map(({ size }) => size[i]))), around = aroundOf(spot, least), [width, height] = CARD.small;
  const sizes = { big: fitted(spot.slice(2), CARD.big), small: { scale: width / around[2], width, height } }, spots = { big: spot, small: around };
  // All taken before the last ones go, so Chrome failing leaves those, and there's none for a moment instead of seconds.
  const taken = [];
  for (const { theme, file } of photos) for (const [name, size] of Object.entries(sizes)) taken.push([`${theme}-${name}.png`, await shoot(file, spots[name], size)]);
  await mkdir(folder, { recursive: true });
  // Only its own files go, and card.json first, so a save that stops halfway leaves no picture rather than half of one.
  for (const name of ['card.json', 'light-big.png', 'light-small.png']) await rm(path.join(folder, name), { force: true });
  for (const [name, png] of taken) await writeFile(path.join(folder, name), png);
  const size = ({ width, height }) => [width, height];
  await writeFile(path.join(folder, 'card.json'), JSON.stringify({ at: Date.now(), light: photos.length > 1, big: size(sizes.big), small: size(sizes.small) }));
  return around;
}

// Writes the picture and its half-size copy, and returns their paths, the copy's
// size, and anything to look at. `chrome` and `fonts` are for the tests.
export async function drawPicture(specFile, out, { chrome, fonts } = {}) {
  const spec = (await import(pathToFileURL(path.resolve(specFile)).href)).default;
  const from = path.dirname(path.resolve(specFile));
  const { card } = spec;
  if (card && !card.img) throw new Error('A card needs an img, the photo its spot is in');
  const missing = [...spec.rows.flat(), ...(card ? [card, { img: card.light }] : [])].filter((p) => p.img && !existsSync(path.resolve(from, p.img)));
  const unsized = spec.rows.flat().find((p) => p.html && !(p.w && p.h));
  if (unsized) throw new Error(`An html panel needs w and h: ${unsized.cap ?? unsized.html.slice(0, 60)}`);
  if (missing.length) throw new Error(`No photo at ${missing.map((p) => path.resolve(from, p.img)).join(', ')}`);

  const folder = cardFolder(out), before = await savedBefore(folder).catch((error) => { if (card) throw error; return false; });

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
    // The card's photos are read before anything is written, so a bad one leaves the picture that was there.
    const photos = card ? Object.entries({ dark: card.img, light: card.light }).filter(([, photo]) => photo).map(([theme, photo]) => ({ theme, file: path.resolve(from, photo) })) : [];
    for (const photo of photos) {
      const { file } = photo;
      photo.size = await cdp.evaluate(`(async () => { const img = new Image(); img.src = ${JSON.stringify(pathToFileURL(file).href)}; await img.decode(); return [img.naturalWidth, img.naturalHeight]; })()`)
        .catch(() => { throw new Error(`Chrome couldn't read ${file}`); });
    }
    const spot = card && spotOf(card.crop, photos);
    const shoot = async (to, deviceScaleFactor) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, 60000);
      await writeFile(to, Buffer.from(data, 'base64'));
    };
    const check = checkCopy(out);
    await shoot(out, 2);
    await shoot(check, 1);
    if (card) {
      const show = (html) => cdp.evaluate(`document.body.innerHTML = ${JSON.stringify(html)}; document.images[0].decode().then(() => document.images[0].naturalWidth)`);
      const around = await saveCard(spot, photos, folder, async (file, [x, y], { scale, width, height }) => {
        const src = pathToFileURL(file).href, w = await show(`<img src="${src}">`);
        await show(`<div style="position:fixed;inset:0;overflow:hidden"><img src="${src}" style="position:absolute;max-width:none;width:${w * scale}px;left:${-x * scale}px;top:${-y * scale}px"></div>`);
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, 60000);
        return Buffer.from(data, 'base64');
      });
      if (spot[2] > CARD_WIDE) warnings.push(`The card's spot is ${spot[2]}px wide, so its words are too small to read there. Pick one thing, up to about ${CARD_WIDE}px.`);
      else if (around[2] < spot[2]) warnings.push(`At rest the card shows only the left ${Math.floor(around[2])}px of its ${spot[2]}px spot, since the photo is too short to show more in its shape. Use a photo of the whole screen.`);
    }
    cdp.close();
    if (height > TWO_SCREENS) warnings.push(`It is ${height}px tall, past two screens (${TWO_SCREENS}px), so split it by screen.`);
    return { out, check, width, height, card: { folder, saved: Boolean(card), before }, warnings };
  } finally {
    await browser.close();
    await rm(tmp, { recursive: true, force: true });
  }
}

// What it says about the agent's card. It can't tell whose folder this is, so it says which ones Home looks in.
export function cardSays({ folder, saved, before }) {
  if (saved) return `Card picture saved in ${folder}. Home shows it on your card when that's directly in ~/docs/<your agent name>/ or in your plan's own folder in ~/docs.`;
  return before ? `The card picture saved earlier in ${folder} is unchanged. A \`card\` line in the spec replaces it.`
    : 'No picture saved for your card on Home, since the spec has no `card` line. The top of picture.mjs says how to add one.';
}

if (isMain(import.meta.url)) {
  const [spec, out] = process.argv.slice(2);
  if (!spec || !out) {
    console.error('usage: node picture.mjs <spec.mjs> <out.png>\nThe top of picture.mjs says what a spec holds.');
    process.exit(2);
  }
  try {
    const { check, width, height, card, warnings } = await drawPicture(spec, out);
    console.log(`${out} (${width * 2}x${height * 2})\nCheck this copy: ${check} (${width}x${height})`);
    console.log(cardSays(card));
    for (const warning of warnings) console.error(`WARN ${warning}`);
  } catch (error) {
    console.error(`picture.mjs: ${error.message}`);
    process.exit(1);
  }
}
