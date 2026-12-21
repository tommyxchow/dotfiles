import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { TWO_SCREENS, drawPicture, fontCss, pageHtml } from './picture.mjs';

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
