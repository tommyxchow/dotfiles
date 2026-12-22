import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { decodePng } from '../../../../herdr-app/settle.mjs';
import { TWO_SCREENS, aroundOf, cardSays, drawPicture, fitted, fontCss, pageHtml, spotOf } from './picture.mjs';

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
  // photo.png is twice photo.width, so half of it is photo.width, plus the page's padding.
  assert.equal(width, photo.width + 80);
  assert.ok(height > photo.height);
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

test('marks sit on the photo’s own pixels at any crop and zoom, and text is escaped', () => {
  const html = pageHtml({
    title: 'a < b',
    rows: ['250. Which one?', [{ img: 'p.png', crop: [100, 50, 80, 40], zoom: 4, cap: '4x', marks: [[1, 110, 60]] }]],
    legend: ['One'],
  });
  assert.match(html, /<h1>a &lt; b<\/h1>/);
  assert.match(html, /<h2>250\. Which one\?<\/h2>/);
  assert.match(html, /width:320px;height:160px/);
  assert.match(html, /class="n pin" style="left:40px;top:40px">1</);
});
