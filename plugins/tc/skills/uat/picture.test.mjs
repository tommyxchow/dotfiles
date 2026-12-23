import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { noteIn } from '../../../../herdr-app/mods/tc-docs/close-up.mjs';
import { decodePng } from '../../../../herdr-app/settle.mjs';
import { PAGE, TWO_SCREENS, aroundOf, cardSays, drawPicture, fitRow, fitted, fontCss, pageHtml, spotOf } from './picture.mjs';

// These open a real headless Chrome, which both CI runners have.
let dir;
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'picture-test-'));
});
after(() => rm(dir, { recursive: true, force: true }));

const box = (more = {}) => ({ html: '<p>Rough idea</p>', w: 300, h: 100, cap: 'A box', ...more });
async function spec(name, value) {
  const file = path.join(dir, `${name}.mjs`);
  await writeFile(file, `export default ${JSON.stringify({ title: 'A picture', rows: [[box()]], ...value })};`);
  return file;
}
const pngSize = async (file) => {
  const png = await readFile(file);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

test('a picture is written at twice its size, with a check copy at half that', async () => {
  const out = path.join(dir, 'plain.png');
  const { check, width, height, warnings } = await drawPicture(await spec('plain'), out);
  assert.deepEqual(warnings, []);
  assert.deepEqual(await pngSize(out), [width * 2, height * 2]);
  assert.deepEqual(await pngSize(check), [width, height]);
  await rm(check);
});

test('a photo without a crop goes in whole, found from the spec’s folder', async () => {
  const photo = await drawPicture(await spec('photo'), path.join(dir, 'photo.png'));
  const { check, width, height } = await drawPicture(
    await spec('whole', { rows: [[{ img: 'photo.png', zoom: 0.5, cap: 'Contact sheet' }]] }),
    path.join(dir, 'whole.png'),
  );
  // photo.png is twice photo.width, so half of it is photo.width, drawn as wide as the page less its padding.
  assert.equal(width, PAGE);
  assert.ok(height > photo.height * (PAGE - 80) / photo.width);
  await rm(photo.check);
  await rm(check);
});

test('a card line saves its spot whole in both sizes and themes, and touches nothing else there', async () => {
  const photo = await drawPicture(await spec('shot'), path.join(dir, 'shot.png'));
  const own = path.join(dir, 'own');
  await mkdir(path.join(own, 'card'), { recursive: true });
  await writeFile(path.join(own, 'card', 'mine.txt'), 'kept');
  const card = { img: 'shot.png', light: 'shot.png', crop: [10, 10, 400, 100] };
  const { check, warnings, card: saved } = await drawPicture(await spec('card', { card }), path.join(own, 'out.png'));
  assert.deepEqual(warnings, []);
  assert.deepEqual(saved, { folder: path.join(own, 'card'), saved: true, before: false });
  const facts = JSON.parse(await readFile(path.join(own, 'card', 'card.json'), 'utf8'));
  assert.deepEqual([facts.light, facts.big, facts.small], [true, [796, 198], [384, 304]]);
  for (const theme of ['dark', 'light']) for (const size of ['big', 'small']) assert.deepEqual(await pngSize(path.join(own, 'card', `${theme}-${size}.png`)), facts[size]);
  // Saved again with no light photo: the old light one is gone.
  const again = await drawPicture(await spec('card-dark', { card: { img: 'shot.png' } }), path.join(own, 'out.png'));
  assert.equal(again.card.before, true);
  assert.deepEqual((await readdir(path.join(own, 'card'))).sort(), ['card.json', 'dark-big.png', 'dark-small.png', 'mine.txt']);
  await rm(photo.check);
  await rm(check);
});

test('a card whose photo is missing stops it before anything is written', async () => {
  const out = path.join(dir, 'nocard', 'out.png');
  await assert.rejects(drawPicture(await spec('nocard', { card: { img: 'nowhere.png' } }), out), /nowhere\.png/);
  await assert.rejects(drawPicture(await spec('noimg', { card: { crop: [0, 0, 1, 1] } }), out), /card needs an img/);
  assert.equal(existsSync(path.join(dir, 'nocard')), false);
});

// A page of one color, drawn once for the tests below, so anything else on a saved picture is a row the spot didn't fill.
let paper;
async function paperPhoto() {
  paper ??= drawPicture(await spec('paper', { rows: [[box({ html: '<div style="width:600px;height:500px;background:#fffcf0"></div>', w: 600, h: 500 })]] }), path.join(dir, 'paper.png')).then(({ check }) => rm(check));
  await paper;
  return 'paper.png';
}

test('a saved picture is the spot to its last row and column, at any shape', async () => {
  const img = await paperPhoto();
  for (const [w, h] of [[640, 481], [333, 777]]) {
    const own = path.join(dir, `edge-${w}`);
    await mkdir(own);
    // Inside the paper, which starts past the page's padding and the panel's caption.
    const { check } = await drawPicture(await spec(`edge-${w}`, { card: { img, crop: [200, 300, w, h] } }), path.join(own, 'out.png'));
    for (const size of ['big', 'small']) {
      const { width, height, data } = decodePng(await readFile(path.join(own, 'card', `dark-${size}.png`)));
      const at = (x, y) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
      const inside = at(width >> 1, height >> 1);
      assert.deepEqual(inside, [255, 252, 240], 'the test looks at the paper');
      assert.deepEqual([at(width >> 1, height - 1), at(width - 1, height >> 1)], [inside, inside], `${w}x${h} ${size}`);
    }
    await rm(check);
  }
});

test('a light photo shorter than the dark one still fills the card at rest, and one too short for the spot is said', async () => {
  const paper = async (name, h) => { const { check, height } = await drawPicture(await spec(name, { rows: [[box({ html: '<p></p>', w: 700, h })]], css: 'body{background:#fffcf0}' }), path.join(dir, `${name}.png`)); await rm(check); return 2 * height; };
  await paper('long-page', 500);
  const high = await paper('short-page', 40), own = path.join(dir, 'short');
  await mkdir(own);
  const save = async (name, crop) => { const { check, warnings } = await drawPicture(await spec(name, { card: { img: 'long-page.png', light: 'short-page.png', crop } }), path.join(own, 'out.png')); await rm(check); return warnings; };
  assert.deepEqual(await save('short-fits', [200, high - 60, 400, 50]), []);
  const { width, height, data } = decodePng(await readFile(path.join(own, 'card', 'light-small.png'))), at = ((height - 1) * width + (width >> 1)) * 4;
  assert.deepEqual([width, height, ...data.subarray(at, at + 3)], [384, 304, 255, 252, 240], 'its last row is the page, with nothing blank under it');
  assert.match((await save('short-cut', [0, 0, 790, 100])).join(), /^At rest the card shows only the left \d+px of its 790px spot/);
});

test('a card.json from something else stops it before anything is written, and only with a card line', async () => {
  const img = await paperPhoto(), own = path.join(dir, 'taken'), file = path.join(own, 'card', 'card.json');
  await mkdir(path.join(own, 'card'), { recursive: true });
  for (const words of ['{"name":"Visa","at":5}', '{"at": 50', '{"at":5,"light":false,"big":"wide","small":[1,1]}']) {
    await writeFile(file, words);
    await assert.rejects(drawPicture(await spec('taken', { card: { img } }), path.join(own, 'out.png')), /card\.json isn't a card this script saved/);
    assert.equal(await readFile(file, 'utf8'), words);
  }
  assert.deepEqual(await readdir(own), ['card']);
  const plain = await drawPicture(await spec('taken-plain'), path.join(own, 'out.png'));
  assert.deepEqual([plain.card.saved, plain.card.before], [false, false]);
  await rm(plain.check);
});

test('a card photo Chrome cannot read is named, and what was there stays, until a good one replaces it', async () => {
  const img = await paperPhoto(), own = path.join(dir, 'keeps'), out = path.join(own, 'out.png'), at = path.join(own, 'card', 'dark-big.png');
  await mkdir(path.join(own, 'card'), { recursive: true });
  await writeFile(path.join(dir, 'torn.png'), 'not a picture');
  // A save that stopped halfway leaves pictures and no card.json.
  await writeFile(at, 'half');
  for (const [name, card] of Object.entries({ dark: { img: 'torn.png' }, light: { img, light: 'torn.png' } })) {
    await assert.rejects(drawPicture(await spec(`torn-${name}`, { card }), out), (error) => error.message === `Chrome couldn't read ${path.join(dir, 'torn.png')}`);
    assert.equal(await readFile(at, 'utf8'), 'half');
    assert.equal(existsSync(out), false);
  }
  const { check } = await drawPicture(await spec('good', { card: { img } }), out);
  assert.ok((await pngSize(at))[0] > 0);
  await rm(check);
});

test('a spot that runs past either photo stops it, and names the photo and its size', () => {
  const dark = { file: 'd.png', size: [1200, 800] }, light = { file: 'l.png', size: [1200, 600] };
  assert.deepEqual(spotOf([700, 400, 500, 400], [dark]), [700, 400, 500, 400], 'up to its edges');
  assert.deepEqual(spotOf(undefined, [dark]), [0, 0, 1200, 800]);
  for (const crop of [[701, 0, 500, 400], [0, 401, 500, 400], [-1, 0, 9, 9], [0, -1, 9, 9]]) assert.throws(() => spotOf(crop, [dark]), /runs past d\.png, which is 1200x800$/);
  assert.throws(() => spotOf(undefined, [dark, light]), /runs past l\.png, which is 1200x600$/);
  assert.throws(() => spotOf([0, 0, 0, 9], [dark]), /needs a width and a height/);
});

test('what it says of the card is true with a new picture, an earlier one, and none', () => {
  const says = (saved, before) => cardSays({ folder: '/docs/x/card', saved, before });
  assert.match(says(true, true), /saved in \/docs\/x\/card.*when that's directly in ~\/docs\/<your agent name>\/ or in your plan's own folder in ~\/docs\.$/);
  assert.match(says(false, true), /earlier in \/docs\/x\/card is unchanged/);
  assert.match(says(false, false), /^No picture saved for your card/);
});

test('a spot fits whole in its frame, and a small one is at most doubled', () => {
  assert.deepEqual(fitted([800, 600], [384, 288]), { scale: 0.48, width: 384, height: 288 });
  assert.deepEqual(fitted([300, 900], [796, 600]), { scale: 2 / 3, width: 200, height: 600 });
  assert.deepEqual(fitted([360, 469], [796, 600]), { scale: 600 / 469, width: 460, height: 600 });
  assert.deepEqual(fitted([100, 50], [796, 600]), { scale: 2, width: 200, height: 100 });
});

test('at rest a card shows its spot and what is around it, in one shape, and never past the photo', () => {
  const size = [1920, 1080], shown = (spot, of = size) => aroundOf(spot, of);
  assert.deepEqual(shown([400, 300, 384, 200]), [400, 288, 384, 304], 'a wide one, with the room under it');
  assert.deepEqual(shown([800, 500, 100, 30]), [670, 488, 360, 285], 'a tiny one in the middle, not blown up');
  assert.deepEqual(shown([400, 100, 384, 900]), [400, 100, 384, 304], 'the top of a tall one');
  assert.deepEqual(shown([100, 0, 1600, 40]).slice(0, 3), [100, 0, 800], 'the left of one too wide to read');
  assert.deepEqual([shown([0, 0, 60, 60]), shown([1880, 1050, 40, 30])], [[0, 0, 360, 285], [1560, 795, 360, 285]], 'in a corner');
  assert.deepEqual([shown([0, 0, 300, 95], [300, 95]), shown([0, 0, 96, 300], [96, 300])], [[0, 0, 120, 95], [0, 0, 96, 76]], 'a photo with nothing around it');
});

test('a missing photo stops it, names the photo, and writes nothing', async () => {
  const out = path.join(dir, 'gone.png');
  const file = await spec('gone', { rows: [[{ img: 'nowhere.png', crop: [0, 0, 10, 10] }]] });
  await assert.rejects(drawPicture(file, out), (error) => error.message.includes(path.join(dir, 'nowhere.png')));
  assert.equal(existsSync(out), false);
});

test('an html panel with no size stops it, and says which', async () => {
  const file = await spec('unsized', { rows: [[{ html: '<p>Hi</p>', cap: 'The empty list' }]] });
  await assert.rejects(drawPicture(file, path.join(dir, 'x.png')), /needs w and h: The empty list$/);
});

test('a photo Chrome cannot read stops it too', async () => {
  await writeFile(path.join(dir, 'bad.png'), 'not a picture');
  const file = await spec('bad', { rows: [[{ img: 'bad.png', crop: [0, 0, 10, 10] }]] });
  await assert.rejects(drawPicture(file, path.join(dir, 'x.png')), /couldn't read .*bad\.png/);
});

test('a missing font falls back to the system one and says so', async () => {
  assert.notEqual(fontCss(), '');
  const { check, warnings } = await drawPicture(await spec('font'), path.join(dir, 'font.png'), { fonts: dir });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^Allo is missing from .*system font/);
  await rm(check);
});

test('a page past two screens is drawn, with a warning to split it', async () => {
  const file = await spec('tall', { rows: [[box({ h: TWO_SCREENS })]] });
  const { check, height, warnings } = await drawPicture(file, path.join(dir, 'tall.png'));
  assert.ok(height > TWO_SCREENS);
  assert.match(warnings[0], /split it by screen/);
  await rm(check);
});

test('no Chrome is one plain line, not a stack', async () => {
  await assert.rejects(drawPicture(await spec('none'), path.join(dir, 'none.png'), { chrome: null }), /^Error: No Chrome found\./);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('./picture.mjs', import.meta.url)), await spec('cli'), path.join(dir, 'cli.png')], {
    encoding: 'utf8',
    env: { ...process.env, CHROME_PATH: path.join(dir, 'no-chrome') },
  });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /^picture\.mjs: couldn't start .*no-chrome[^\n]*\n$/);
});

test('text is escaped, and a cap leads with its one word', () => {
  const html = pageHtml({ title: 'a < b', rows: ['250. Which one?', [box({ cap: 'Before, at 9:20pm: seven rows' }), box({ cap: 'After a send < fails' }), box({ cap: '250a. Quiet', pick: true })]] });
  assert.match(html, /<h1>a &lt; b<\/h1>/);
  assert.match(html, /<h2>250\. Which one\?<\/h2>/);
  assert.match(html, /<b class="before">Before<\/b><span>At 9:20pm: seven rows<\/span>/);
  assert.match(html, /<b>After a send &lt; fails<\/b><\/div>/);
  assert.match(html, /<b>250a\. Quiet<span class="pick">My pick<\/span><\/b>/);
});

test('a note goes under the one panel with its mark, under the row when two have it, and last when none does', () => {
  const at = [0, 0, 9, 9];
  const html = pageHtml({ title: 'Notes', rows: [[box({ marks: [[1, ...at]] }), box({ marks: [[2, ...at], [1, ...at]] })]], legend: ['Both', 'Second', 'Nobody'] });
  const [second, both, nobody] = ['Second', 'Both', 'Nobody'].map((words) => html.indexOf(words)), panel = html.lastIndexOf('class="panel"');
  assert.ok(panel < second && second < both && both < nobody);
  for (const words of ['Both', 'Second', 'Nobody']) assert.equal(html.split(words).length, 2, `${words} is said once`);
});

test('a row takes as few lines as can be read, evenly filled, and keeps Before beside its After', () => {
  const row = (n, width, pairs) => fitRow(Array(n).fill(width), 1040, pairs).across;
  assert.deepEqual([row(3, 392), row(5, 440), row(10, 90)], [3, 3, 5]);
  assert.deepEqual([row(4, 392), row(6, 330), row(6, 330, true)], [2, 3, 2]);
  assert.deepEqual([row(2, 1920), row(3, 1920), row(2, 800)], [2, 3, 1], 'whole screens are side by side, a wide strip is over the next');
  assert.equal(fitRow([392], 1040).scale, 1.5, 'a photo is never blown up past where it goes soft');
});

test('columns of mixed widths fit the page, and each keeps room for its label', () => {
  for (const room of [1040, 480]) for (const widths of [[400, 900, 900, 400], [300, 800, 800], [30, 800], [30, 30, 900, 30], Array(10).fill(44)]) {
    const { across, scale } = fitRow(widths, room);
    const columns = Array.from({ length: across }, (_, c) => Math.max(140, ...widths.filter((_, i) => i % across === c).map((w) => w * scale)));
    assert.ok(scale > 0 && columns.reduce((a, b) => a + b, 40 * (across - 1)) <= room + 0.01, `${widths} in ${room}`);
  }
});

test('a drawing can use the page’s own class names, and a mark can go around something big', async () => {
  const html = '<div class="row panel"><div class="box ring">One</div><div class="legend cap">Two</div></div>';
  const { check, warnings } = await drawPicture(await spec('classes', { rows: [[box({ html, w: 1000, h: 500, marks: [[1, 0, 0, 900, 450]] })]], css: '.row{display:flex}.box{padding:9px}' }), path.join(dir, 'classes.png'));
  assert.deepEqual(warnings, []);
  await rm(check);
});

test('a panel’s only mark has no number, unless it’s in another panel too, and the numbers that show start at 1', () => {
  const at = (...marks) => box({ marks: marks.map((n) => [n, 0, 0, 9, 9]) });
  const say = (rows) => [...pageHtml({ title: 'T', rows, legend: ['One', 'Two', 'Three'] }).matchAll(/<span class="(?:n|key)">(\d*)<\/span><span>(\w+)/g)].map(([, n, text]) => `${n} ${text}`);
  assert.deepEqual(say([[at(1), at(2, 3)]]), [' One', '1 Two', '2 Three']);
  assert.deepEqual(say([[at(1)], [at(1)], [at(2), at(3)]]), ['1 One', ' Two', ' Three']);
});

test('a number is clear of its panel and of the page’s own margin, at the last panel in a row too', async () => {
  const marks = [[1, 200, 4, 80, 24], [2, 4, 4, 80, 24]];
  const { check } = await drawPicture(await spec('margin', { rows: [[box({ w: 800, marks })], [box({ w: 500, marks }), box({ w: 500, marks })]] }), path.join(dir, 'margin.png'));
  const { width, height, data } = decodePng(await readFile(check)), step = data.length / (width * height);
  // Each row's violet, by column.
  const at = Array(width).fill(0);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * step; if (data[i] === 0xa2 && data[i + 1] === 0x59 && data[i + 2] === 0xff) at[x]++; }
  const sum = (from, to) => at.slice(from, to).reduce((a, b) => a + b, 0);
  assert.equal(sum(0, 36) + sum(width - 40, width), 0, 'nothing in the page’s margins but a ring just off its panel');
  // The last panel ends 32px short of the margin, and its number starts 8px after that.
  assert.ok(sum(width - 64, width - 40) > 250, 'a number beside the last panel');
  assert.equal(sum(width - 71, width - 65), 0, 'nothing between the panel and its number');
  await rm(check);
});

test('a ring at the panel’s edge stays off the thing, even with a line running into it', async () => {
  const html = '<div style="height:100%;background:repeating-linear-gradient(#222 0 9px,#999 9px 10px)"></div>';
  const { check } = await drawPicture(await spec('edge', { rows: [[box({ html, w: 800, marks: [[1, 0, 20, 200, 60]] })]] }), path.join(dir, 'edge.png'));
  const { width, height, data } = decodePng(await readFile(check)), step = data.length / (width * height);
  const violet = (x) => { let n = 0; for (let y = 0; y < height; y++) if (data[(y * width + x) * step] === 0xa2 && data[(y * width + x) * step + 2] === 0xff) n++; return n; };
  assert.ok(violet(37) > 50, 'its left side is just off the panel, which starts at 40');
  assert.ok(violet(41) < 8 && violet(46) < 8, 'and only its top and bottom are over it');
  await rm(check);
});

test('three marks that are level fit beside a short Before and After, and too many is said', async () => {
  const bar = (n) => box({ html: '<p style="margin:10px">Home Agents Docs Activity Search</p>', w: 480, h: 40, marks: Array.from({ length: n }, (_, i) => [i + 1, 10 + i * 50, 10, 40, 20]) });
  const say = async (n) => { const { check, warnings } = await drawPicture(await spec(`level${n}`, { rows: [[{ ...bar(n), cap: 'Before' }, { ...bar(n), cap: 'After' }]] }), path.join(dir, `level${n}.png`)); await rm(check); return warnings; };
  assert.deepEqual(await say(3), []);
  assert.match((await say(8)).join(), /no room beside the panel/);
});

test('it says when a mark has nothing in it or no box, and when a photo is too small to read with no close-up', async () => {
  const words = '<p style="position:absolute;left:20px;top:20px">Send</p>';
  const photo = await drawPicture(await spec('far', { rows: [[box({ html: words, w: 700, h: 300 })]] }), path.join(dir, 'far.png'));
  const say = async (name, value) => { const { check, warnings } = await drawPicture(await spec(name, value), path.join(dir, `${name}.png`)); await rm(check); return warnings; };
  const drawing = (marks) => ({ rows: [[box({ html: words, marks })]] });
  assert.deepEqual(await say('on', drawing([[1, 20, 20, 40, 24]])), []);
  assert.match((await say('blank', drawing([[1, 20, 20, 40, 24], [2, 200, 60, 40, 24]]))).join(), /^Mark 2 is around blank space/);
  assert.match((await say('point', drawing([[1, 40, 30]]))).join(), /^Mark 1 has no box/);
  assert.match((await say('off', drawing([[1, 20, 20, 40, 24], [2, 900, 20, 40, 24]]))).join(), /^Mark 2 is outside the crop/);
  assert.deepEqual(await say('swatch', { rows: [[box({ html: '<div style="position:absolute;left:20px;top:20px;width:60px;height:40px;background:#d0a215"></div>', marks: [[1, 20, 20, 60, 40]] })]] }), []);
  const pair = [{ img: 'far.png', cap: 'Before' }, { img: 'far.png', cap: 'After: whole' }];
  assert.match((await say('small', { rows: [pair] })).join(), /^"Before", "After Whole" are drawn at \d+% of real size/);
  assert.deepEqual(await say('close', { rows: [pair, [{ img: 'far.png', crop: [80, 200, 400, 100] }]] }), []);
  await rm(photo.check);
});

// How many pixels of the marks' violet are in a box of a saved picture, [x, y, width, height].
const violetIn = ({ width, height, data }, [left, top, wide, high]) => {
  let n = 0;
  for (let y = Math.max(0, top); y < Math.min(height, top + high); y++) for (let x = Math.max(0, left); x < Math.min(width, left + wide); x++) { const i = (y * width + x) * 4; if (data[i] === 0xa2 && data[i + 1] === 0x59 && data[i + 2] === 0xff) n++; }
  return n;
};
// Two blocks with 8px between them, full of stripes so no spot in the panel is blank.
const striped = '<div style="height:100%;background:linear-gradient(#111,#111) 0 20px/100% 8px no-repeat,repeating-linear-gradient(90deg,#999 0 3px,#333 3px 6px)"></div>';
const measured = async (name, rows, more = {}) => {
  const out = path.join(dir, `${name}.png`), { check, warnings } = await drawPicture(await spec(name, { rows, ...more }), out);
  await rm(check);
  const png = await readFile(out);
  return { warnings, note: noteIn(png), picture: decodePng(png) };
};

test('a size runs from edge to edge, is said in the screen’s own pixels, and is off a panel with no blank spot', async () => {
  const { warnings, note, picture } = await measured('size', [[box({ html: striped, w: 100, h: 60, dpr: 2, measure: [['down', 50, 20, 8]] })]]);
  assert.deepEqual(warnings, []);
  const [{ box: [px, py, pw, ph] }] = note.panels, [{ box: [x, y, w, h], ...said }] = note.marks, scale = ph / 60;
  assert.deepEqual(said, { n: '', says: '4px' }, 'a photo taken at 2x has two pixels for each of the screen’s');
  assert.deepEqual([(y - py) / scale, h / scale], [20, 8]);
  assert.equal(violetIn(picture, [px, py, pw, y - py]) + violetIn(picture, [px, y + h, pw, py + ph - y - h]), 0, 'neither edge is covered, and nor is anything else');
  assert.ok(violetIn(picture, [px + pw + 2, py, 200, ph]) > 500, 'its number is beside the panel');
});

test('a number sits beside its line where that is blank, and a pin on either finds it', async () => {
  const { note: { panels: [{ box: [px, , pw] }], marks: [{ box: [x, , w, h] }] }, picture } = await measured('blank-spot', [[box({ html: '<div style="height:20px;background:#ccc"></div>', w: 200, measure: [['down', 50, 20, 80]] })]]);
  assert.ok(w > 60 && x + w < px + pw, 'its box holds the number too');
  assert.equal(violetIn(picture, [px + pw, 0, 400, picture.height]), 0);
  assert.ok(h >= 160);
});

test('gaps at every edge of a panel, and a 1px one, stay off the next panel and the page’s margins', async () => {
  const html = '<div style="position:absolute;inset:4px;background:repeating-linear-gradient(90deg,#999 0 3px,#333 3px 6px)"></div>';
  const measure = [['down', 150, 0, 4], ['down', 150, 96, 4], ['across', 0, 50, 4], ['across', 296, 50, 4], ['down', 90, 0, 1]];
  const { warnings, note: { panels, marks }, picture } = await measured('edges', [[box({ html, measure: measure.slice(0, 4) }), box({ html })], [box({ html }), box({ html, measure: measure.slice(1) })]]);
  assert.deepEqual([warnings, marks.map(({ says }) => says)], [[], ['4px', '4px', '4px', '4px', '4px', '4px', '4px', '1px']]);
  for (const i of [1, 2]) assert.equal(violetIn(picture, panels[i].box), 0, 'nothing on a panel with no sizes');
  assert.equal(violetIn(picture, [0, 0, 78, picture.height]) + violetIn(picture, [picture.width - 80, 0, 80, picture.height]), 0);
  for (const { box: [x, y, w, h] } of marks) assert.ok(panels.some(({ box: [px, py, pw, ph] }) => x >= px && y >= py && x + w <= px + pw && y + h <= py + ph), 'every line is inside its panel');
});

test('two gaps in line with each other both keep their numbers, across and down', async () => {
  const busy = '<div style="height:100%;background:repeating-linear-gradient(90deg,#999 0 3px,#333 3px 6px)"></div>';
  for (const [name, measure] of Object.entries({ down: [['down', 70, 40, 5], ['down', 220, 40, 7]], across: [['across', 60, 28, 5], ['across', 60, 90, 7]] })) {
    const { warnings, note, picture } = await measured(`line-${name}`, [[box({ html: busy, h: 120, measure })]]), [px, py, pw, ph] = note.panels[0].box;
    assert.deepEqual([warnings, note.marks.map(({ says }) => says)], [[], ['5px', '7px']]);
    // One number is beside the panel and the other under it, so neither is on the other.
    for (const spot of [[px + pw + 4, py - 40, 200, ph + 44], [px, py + ph + 4, pw, 60]]) assert.ok(violetIn(picture, spot) > 1500, name);
  }
});

test('a faint edge counts as one, so a number doesn’t cover it', async () => {
  for (const [name, page, card] of [['dark', '#100f0f', '#1c1b1a'], ['light', '#f2f0e5', '#fffcf0']]) {
    const html = `<div style="height:100%;background:linear-gradient(${page},${page}) 0 40px/100% 8px no-repeat,${card}"></div>`;
    const { warnings, note: { panels: [{ box: [px, py, pw, ph] }], marks: [{ box: [, y, , h] }] }, picture } = await measured(`faint-${name}`, [[box({ html, measure: [['down', 150, 40, 8]] })]]);
    assert.deepEqual(warnings, []);
    assert.equal(violetIn(picture, [px, py, pw, y - py]) + violetIn(picture, [px, y + h, pw, py + ph - y - h]), 0, name);
  }
});

test('a size with nowhere to put its number is left out, and that’s said', async () => {
  const { warnings, note } = await measured('crossing', [[box({ w: 320, h: 120, html: '<div style="height:100%;background:#222"></div>', measure: [['down', 250, 0, 120], ['across', 148, 60, 172]] })]]);
  assert.deepEqual([warnings.length, note.marks.map(({ says }) => says)], [1, ['172px']]);
  assert.match(warnings[0], /^The 120px line has no room for a number, so it isn't drawn/);
});

test('it says when a size is outside the crop, ends at no edge, or meets a ring, and stops at one it can’t read', async () => {
  const photo = await measured('block', [[box({ html: '<div style="height:100%;background:#ccc"></div>', w: 40, h: 20 })]]), [x, y, w, h] = photo.note.panels[0].box;
  const close = async (name, measure, more) => (await measured(name, [[{ img: 'block.png', crop: [x - 20, y - 20, w + 40, h + 40], zoom: 4, measure, ...more }]])).warnings.join();
  assert.equal(await close('exact', [['down', x + w / 2, y, h]]), '');
  assert.match(await close('short', [['down', x + w / 2, y, h - 5]]), /^The \d+px line doesn't start and end at an edge/);
  assert.match(await close('outside', [['down', x + w / 2, 0, 9]]), /^The 9px line runs past the crop/);
  assert.match(await close('ringed', [['across', x - 10, y + h / 2, 10]], { marks: [[1, x, y, w, h]] }), /runs into a ring/);
  await assert.rejects(measured('wrong', [[box({ measure: [['left', 0, 0, 4]] })]]), /A size is \['down' or 'across', x, y, how long\]: \["left",0,0,4\]/);
});
