import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import {
  DEFAULTS,
  builtInChecks,
  classifyFrames,
  composeTimeline,
  loadPlaywright,
  parseDetect,
  pickScenes,
  planCut,
  toSrt,
} from './walk.mjs';

// Thumbnails are 40x20 greyscale; the bottom 4 rows are the caption band.
const opts = { ...DEFAULTS, thumbWidth: 40, thumbHeight: 20, captionBand: 0.2, maxTiles: 24 };

function thumb(fill, paint = []) {
  const px = new Uint8Array(800).fill(fill);
  for (const [x, y, value] of paint) px[y * 40 + x] = value;
  return px;
}

// A page with one 1-pixel spinner dot that moves every frame: 1 of 640 pixels.
const spinnerAt = (x) => thumb(240, [[x, 3, 20]]);
// A page whose content panel is now filled in: 80 of 640 pixels changed.
const panel = Array.from({ length: 80 }, (_, i) => [i % 40, 4 + Math.floor(i / 40), 30]);
const reportShown = thumb(240, panel);

test('a spinner turning through a long wait counts as static and the wait is cut', () => {
  const frames = [{ t: 0, thumb: spinnerAt(0) }];
  for (let i = 1; i <= 120; i++) frames.push({ t: 1000 + i * 100, thumb: spinnerAt(i % 4) });
  frames.push({ t: 13200, thumb: reportShown });
  const steps = [{ n: 1, caption: 'Load the report', start: 0, end: 14000 }];

  const classified = classifyFrames(frames, [{ t: 0, kind: 'step' }], opts);
  const cut = planCut(classified, steps, 14000, opts);

  assert.equal(classified.filter((f) => f.active).length, 2, 'only the first frame and the report frame are motion');
  assert.equal(cut.rawMs, 14000);
  assert.equal(cut.cutMs, 1500 + 1500, 'caption hold on the first frame plus the end hold');
  assert.equal(cut.deadCutShare, 1 - 1500 / 13200, '13.2s of waiting shrinks to the 1.5s caption hold');
});

test('frames right after a click play in full even when little changes', () => {
  const frames = [
    { t: 0, thumb: thumb(240) },
    { t: 2000, thumb: thumb(240, [[5, 5, 0]]) },
    { t: 2050, thumb: thumb(240, [[6, 5, 0]]) },
    { t: 2100, thumb: thumb(240, [[7, 5, 0]]) },
  ];
  const classified = classifyFrames(frames, [{ t: 1990, kind: 'click' }], opts);
  const cut = planCut(classified, [], 2200, opts);

  assert.deepEqual(
    cut.items.map((item) => item.ms),
    [400, 50, 50, 1500],
    'the 2s idle start is held 0.4s, the click frames keep their 50ms, and the end holds 1.5s',
  );
});

test('a small toast that shows up late in a step stays in the video', () => {
  const toast = thumb(240, [[30, 10, 20], [31, 10, 20]]);
  const frames = [
    { t: 0, thumb: thumb(240) },
    { t: 3000, thumb: toast },
  ];
  const steps = [{ n: 1, caption: 'Save the settings', start: 0, end: 3500 }];
  const classified = classifyFrames(frames, [{ t: 0, kind: 'step' }], opts);
  const cut = planCut(classified, steps, 3600, opts);

  assert.deepEqual(cut.items.map((item) => item.index), [0, 1], 'the toast frame is a video frame');
  assert.deepEqual(pickScenes(classified, steps, opts), [0, 1], 'and the contact sheet shows the same frame');
});

test('a step that plays faster than its caption can be read is stretched to the caption time', () => {
  const frames = [
    { t: 0, thumb: thumb(240) },
    { t: 1000, thumb: reportShown },
    { t: 1100, thumb: thumb(240, [...panel, [0, 0, 0]]) },
    { t: 2000, thumb: thumb(240) },
  ];
  const steps = [
    { n: 1, caption: 'Open', start: 0, end: 950 },
    { n: 2, caption: 'Load', start: 950, captionAt: 990, end: 1900 },
    { n: 3, caption: 'Close', start: 1950, end: 2100 },
  ];
  const classified = classifyFrames(frames, [], opts);
  const cut = planCut(classified, steps, 2100, opts);

  const step2 = cut.items.filter((item) => item.index === 1 || item.index === 2);
  assert.equal(step2.reduce((sum, item) => sum + item.ms, 0), 1500, 'step 2 plays 1.5s in all');
  assert.equal(cut.items.find((item) => item.index === 1).ms, 1100, 'its first frame takes the extra 1s');
});

test('with cut off, every frame keeps its real length', () => {
  const frames = classifyFrames(
    [
      { t: 0, thumb: thumb(240) },
      { t: 10000, thumb: reportShown },
    ],
    [],
    opts,
  );
  const cut = planCut(frames, [], 11000, { ...opts, cut: false });

  assert.equal(cut.cutMs, 11000);
});

test('the contact sheet gets a tile for every step even when the screen barely moved', () => {
  const frames = [
    { t: 0, thumb: thumb(240) },
    { t: 1000, thumb: reportShown },
    { t: 2000, thumb: thumb(240, [...panel, [0, 0, 0]]) },
  ];
  const steps = [
    { n: 1, caption: 'Open', start: 0, end: 900 },
    { n: 2, caption: 'Load', start: 900, end: 1900 },
    { n: 3, caption: 'Tick the box', start: 1900, end: 2500 },
  ];

  assert.deepEqual(pickScenes(frames, steps, opts), [0, 1, 2]);
});

test('a blank recording and a step where the page did nothing are both flagged', () => {
  const blank = [
    { t: 0, thumb: thumb(255) },
    { t: 500, thumb: thumb(255) },
  ];
  const steps = [{ n: 1, caption: 'Open the dashboard', start: 0, end: 900, pageChanged: false }];
  const classified = classifyFrames(blank, [], opts);
  const cut = planCut(classified, steps, 1000, opts);

  assert.deepEqual(builtInChecks(classified, steps, cut, opts), [
    'blank: 100% of the video is one flat color',
    'step 1 "Open the dashboard": the page didn\'t change',
  ]);
});

test('a step where the page changed but no new frame arrived reads as a stalled recording', () => {
  const frames = [
    { t: 0, thumb: spinnerAt(0) },
    { t: 1000, thumb: reportShown },
  ];
  const steps = [
    { n: 1, caption: 'Load the report', start: 500, end: 1900, pageChanged: true },
    { n: 2, caption: 'Open settings', start: 1900, end: 3000, pageChanged: true },
  ];
  const classified = classifyFrames(frames, [], opts);
  const cut = planCut(classified, steps, 3000, opts);

  assert.deepEqual(builtInChecks(classified, steps, cut, opts), [
    'step 2 "Open settings": the page changed but the recording didn\'t',
  ]);
});

test('a small change like a typed word or a moved cursor passes the step checks', () => {
  const frames = [
    { t: 0, thumb: thumb(240) },
    { t: 1000, thumb: thumb(240, Array.from({ length: 8 }, (_, i) => [10 + i, 5, 20])) },
  ];
  const steps = [{ n: 1, caption: 'Type the team name', start: 500, end: 1500, pageChanged: true }];
  const classified = classifyFrames(frames, [], opts);
  const cut = planCut(classified, steps, 1500, opts);

  assert.deepEqual(builtInChecks(classified, steps, cut, opts), []);
});

test('ffmpeg blackdetect and freezedetect lines are read, including a freeze that runs to the end', () => {
  const stderr = [
    '[blackdetect @ 0000020a] black_start:0 black_end:2.5 black_duration:2.5',
    '[freezedetect @ 0000020b] lavfi.freezedetect.freeze_start: 1.033',
    '[freezedetect @ 0000020b] lavfi.freezedetect.freeze_duration: 4.1',
    '[freezedetect @ 0000020b] lavfi.freezedetect.freeze_end: 5.133',
    '[freezedetect @ 0000020b] lavfi.freezedetect.freeze_start: 9',
  ].join('\n');

  assert.deepEqual(parseDetect(stderr, 12), {
    black: [{ start: 0, end: 2.5 }],
    freeze: [
      { start: 1.033, end: 5.133 },
      { start: 9, end: 12 },
    ],
  });
});

test('captions come out as SRT cues', () => {
  assert.equal(
    toSrt([
      { startMs: 0, endMs: 1500, text: '1. Open the page' },
      { startMs: 1500, endMs: 63250, text: '2. Load the report' },
    ]),
    '1\n00:00:00,000 --> 00:00:01,500\n1. Open the page\n\n2\n00:00:01,500 --> 00:01:03,250\n2. Load the report\n',
  );
});

test('the contact sheet shows the moment of each click, where the box is on its target', () => {
  const frames = [
    { t: 0, thumb: thumb(240) },
    { t: 500, thumb: thumb(240, [[5, 5, 0]]) },
    { t: 900, thumb: thumb(240, [[6, 5, 0]]) },
  ];
  const steps = [{ n: 1, caption: 'Save', start: 0, end: 1000 }];

  assert.deepEqual(pickScenes(frames, steps, opts, [{ t: 600, kind: 'click' }]), [0, 1, 2]);
});

test('side-by-side panes start once both have painted and keep each pane at its latest frame', () => {
  const sam = [{ t: 100, name: 'a.jpg' }, { t: 300, name: 'b.jpg' }];
  const alex = [{ t: 200, name: 'a.jpg' }];
  const steps = [
    { n: 1, caption: 'Open the chat', start: 0, captionAt: 10, end: 250 },
    { n: 2, caption: 'Sam writes', start: 250, captionAt: 260, end: 400 },
  ];

  assert.deepEqual(composeTimeline([sam, alex], steps), [
    { name: '000000.jpg', t: 200, srcs: ['pane-1/frames/a.jpg', 'pane-2/frames/a.jpg'], caption: '1. Open the chat' },
    { name: '000001.jpg', t: 260, srcs: ['pane-1/frames/a.jpg', 'pane-2/frames/a.jpg'], caption: '2. Sam writes' },
    { name: '000002.jpg', t: 300, srcs: ['pane-1/frames/b.jpg', 'pane-2/frames/a.jpg'], caption: '2. Sam writes' },
  ]);
});

test("loadPlaywright uses the project's own Playwright", async (t) => {
  const project = await mkdtemp(path.join(os.tmpdir(), 'walk-pw-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const pkg = path.join(project, 'node_modules', 'playwright');
  await mkdir(pkg, { recursive: true });
  await writeFile(path.join(pkg, 'package.json'), '{"name":"playwright","main":"index.js"}');
  await writeFile(path.join(pkg, 'index.js'), "module.exports = { chromium: 'the project copy' };");

  assert.equal(loadPlaywright(path.join(project, 'src')).chromium, 'the project copy');
});

test('loadPlaywright says plainly when the project has no Playwright', async (t) => {
  const project = await mkdtemp(path.join(os.tmpdir(), 'walk-nopw-'));
  t.after(() => rm(project, { recursive: true, force: true }));

  assert.throws(() => loadPlaywright(project), {
    message: `No Playwright in ${project} or the folders above it. Run the walk from the project that has Playwright installed, or record with recordWalk, which needs no package.`,
  });
});

test('a step that only points at something on a still screen passes the checks', () => {
  const frames = [
    { t: 0, thumb: thumb(240) },
    { t: 1000, thumb: reportShown },
  ];
  const steps = [
    { n: 1, caption: 'Save', start: 0, end: 1500, pageChanged: true },
    { n: 2, caption: 'Point at the saved state', start: 1500, end: 3000, pageChanged: null, onlyPointed: true },
  ];
  const classified = classifyFrames(frames, [], opts);
  const cut = planCut(classified, steps, 3000, opts);

  assert.deepEqual(builtInChecks(classified, steps, cut, opts), []);
});

test('click tiles give way when they would push the contact sheet past its tile cap', () => {
  const frames = Array.from({ length: 10 }, (_, i) => ({ t: i * 100, thumb: thumb(240, [[i, 5, 0]]) }));
  const steps = [{ n: 1, caption: 'Fill the form', start: 0, end: 950 }];
  const clicks = [150, 350, 550, 750].map((t) => ({ t, kind: 'click' }));

  assert.deepEqual(pickScenes(frames, steps, { ...opts, maxTiles: 3 }, clicks), [0, 3, 9]);
});

test("side-by-side panes skip each pane's empty start page from before its first page load", () => {
  const sam = [{ t: 50, name: 'blank.jpg' }, { t: 150, name: 'chat.jpg' }];
  const alex = [{ t: 60, name: 'blank.jpg' }, { t: 170, name: 'chat.jpg' }];
  const steps = [{ n: 1, caption: 'Open the chat', start: 0, captionAt: 10, end: 300 }];

  assert.deepEqual(
    composeTimeline([sam, alex], steps, [100, 120]).map((f) => [f.t, f.srcs]),
    [[170, ['pane-1/frames/chat.jpg', 'pane-2/frames/chat.jpg']]],
  );
});
