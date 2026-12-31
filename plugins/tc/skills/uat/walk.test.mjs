import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import {
  DEFAULTS,
  builtInChecks,
  classifyFrames,
  composeTimeline,
  launchChrome,
  loadPlaywright,
  parseDetect,
  pickScenes,
  planCut,
  serveOutput,
  toSrt,
} from "./walk.mjs";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { PATIENCE, patience } from "../../../../herdr-app/test/patience.mjs";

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

test("a spinner turning through a long wait counts as static and the wait is cut", () => {
  const frames = [{ t: 0, thumb: spinnerAt(0) }];
  for (let i = 1; i <= 120; i++) frames.push({ t: 1000 + i * 100, thumb: spinnerAt(i % 4) });
  frames.push({ t: 13200, thumb: reportShown });
  const steps = [{ n: 1, caption: "Load the report", start: 0, end: 14000 }];

  const classified = classifyFrames(frames, [{ t: 0, kind: "step" }], opts);
  const cut = planCut(classified, steps, 14000, opts);

  assert.equal(classified.filter((f) => f.active).length, 2, "only the first frame and the report frame are motion");
  assert.equal(cut.rawMs, 14000);
  assert.equal(cut.cutMs, 1500 + 1500, "caption hold on the first frame plus the end hold");
  assert.equal(cut.deadCutShare, 1 - 1500 / 13200, "13.2s of waiting shrinks to the 1.5s caption hold");
});

test("a small toast that shows up late in a step stays in the video", () => {
  const toast = thumb(240, [
    [30, 10, 20],
    [31, 10, 20],
  ]);
  const frames = [
    { t: 0, thumb: thumb(240) },
    { t: 3000, thumb: toast },
  ];
  const steps = [{ n: 1, caption: "Save the settings", start: 0, end: 3500 }];
  const classified = classifyFrames(frames, [{ t: 0, kind: "step" }], opts);
  const cut = planCut(classified, steps, 3600, opts);

  assert.deepEqual(
    cut.items.map((item) => item.index),
    [0, 1],
    "the toast frame is a video frame",
  );
  assert.deepEqual(pickScenes(classified, steps, opts), [0, 1], "and the contact sheet shows the same frame");
});

test("the contact sheet gets a tile for every step even when the screen barely moved", () => {
  const frames = [
    { t: 0, thumb: thumb(240) },
    { t: 1000, thumb: reportShown },
    { t: 2000, thumb: thumb(240, [...panel, [0, 0, 0]]) },
  ];
  const steps = [
    { n: 1, caption: "Open", start: 0, end: 900 },
    { n: 2, caption: "Load", start: 900, end: 1900 },
    { n: 3, caption: "Tick the box", start: 1900, end: 2500 },
  ];

  assert.deepEqual(pickScenes(frames, steps, opts), [0, 1, 2]);
});

test("a blank recording and a step where the page did nothing are both flagged", () => {
  const blank = [
    { t: 0, thumb: thumb(255) },
    { t: 500, thumb: thumb(255) },
  ];
  const steps = [{ n: 1, caption: "Open the dashboard", start: 0, end: 900, pageChanged: false }];
  const classified = classifyFrames(blank, [], opts);
  const cut = planCut(classified, steps, 1000, opts);

  assert.deepEqual(builtInChecks(classified, steps, cut, opts), [
    "blank: 100% of the video is one flat color",
    'step 1 "Open the dashboard": the page didn\'t change',
  ]);
});

test("a step where the page changed but no new frame arrived reads as a stalled recording", () => {
  const frames = [
    { t: 0, thumb: spinnerAt(0) },
    { t: 1000, thumb: reportShown },
  ];
  const steps = [
    { n: 1, caption: "Load the report", start: 500, end: 1900, pageChanged: true },
    { n: 2, caption: "Open settings", start: 1900, end: 3000, pageChanged: true },
  ];
  const classified = classifyFrames(frames, [], opts);
  const cut = planCut(classified, steps, 3000, opts);

  assert.deepEqual(builtInChecks(classified, steps, cut, opts), [
    'step 2 "Open settings": the page changed but the recording didn\'t',
  ]);
});

test("ffmpeg blackdetect and freezedetect lines are read, including a freeze that runs to the end", () => {
  const stderr = [
    "[blackdetect @ 0000020a] black_start:0 black_end:2.5 black_duration:2.5",
    "[freezedetect @ 0000020b] lavfi.freezedetect.freeze_start: 1.033",
    "[freezedetect @ 0000020b] lavfi.freezedetect.freeze_duration: 4.1",
    "[freezedetect @ 0000020b] lavfi.freezedetect.freeze_end: 5.133",
    "[freezedetect @ 0000020b] lavfi.freezedetect.freeze_start: 9",
  ].join("\n");

  assert.deepEqual(parseDetect(stderr, 12), {
    black: [{ start: 0, end: 2.5 }],
    freeze: [
      { start: 1.033, end: 5.133 },
      { start: 9, end: 12 },
    ],
  });
});

test("captions come out as SRT cues", () => {
  assert.equal(
    toSrt([
      { startMs: 0, endMs: 1500, text: "1. Open the page" },
      { startMs: 1500, endMs: 63250, text: "2. Load the report" },
    ]),
    "1\n00:00:00,000 --> 00:00:01,500\n1. Open the page\n\n2\n00:00:01,500 --> 00:01:03,250\n2. Load the report\n",
  );
});

test("side-by-side panes start once both have painted and keep each pane at its latest frame", () => {
  const sam = [
    { t: 100, name: "a.jpg" },
    { t: 300, name: "b.jpg" },
  ];
  const alex = [{ t: 200, name: "a.jpg" }];
  const steps = [
    { n: 1, caption: "Open the chat", start: 0, captionAt: 10, end: 250 },
    { n: 2, caption: "Sam writes", start: 250, captionAt: 260, end: 400 },
  ];

  assert.deepEqual(composeTimeline([sam, alex], steps), [
    { name: "000000.jpg", t: 200, srcs: ["pane-1/frames/a.jpg", "pane-2/frames/a.jpg"], caption: "1. Open the chat" },
    { name: "000001.jpg", t: 260, srcs: ["pane-1/frames/a.jpg", "pane-2/frames/a.jpg"], caption: "2. Sam writes" },
    { name: "000002.jpg", t: 300, srcs: ["pane-1/frames/b.jpg", "pane-2/frames/a.jpg"], caption: "2. Sam writes" },
  ]);
});

test("loadPlaywright uses the project's own Playwright", async (t) => {
  const project = tempFolder("walk-pw-");
  t.after(() => rm(project, { recursive: true, force: true }));
  const pkg = path.join(project, "node_modules", "playwright");
  await mkdir(pkg, { recursive: true });
  await writeFile(path.join(pkg, "package.json"), '{"name":"playwright","main":"index.js"}');
  await writeFile(path.join(pkg, "index.js"), "module.exports = { chromium: 'the project copy' };");

  assert.equal(loadPlaywright(path.join(project, "src")).chromium, "the project copy");
});

test("only the recorder's own page can read a frame or send it one", async () => {
  const dir = tempFolder("walk-serve-");
  await mkdir(path.join(dir, "raw"), { recursive: true });
  await writeFile(path.join(dir, "raw", "1.jpg"), "a frame");
  const { url, close } = await serveOutput(dir),
    { port } = new URL(url);
  const ask = (method, at, headers) =>
    new Promise((done, failed) => {
      const req = http.request({ host: "127.0.0.1", port, method, path: at, headers }, (res) => {
        res.resume();
        res.on("end", () => done(res.statusCode));
      });
      req.on("error", failed);
      req.end();
    });
  const own = `127.0.0.1:${port}`;
  try {
    assert.equal(await ask("GET", "/files/raw/1.jpg", { host: own }), 200);
    assert.equal(await ask("POST", "/upload/contact-sheet.png", { host: own, origin: `http://${own}` }), 204);
    assert.equal(await ask("POST", "/upload/contact-sheet.png", { host: own, origin: "https://evil.example" }), 403);
    assert.equal(await ask("GET", "/files/raw/1.jpg", { host: `evil.example:${port}` }), 403);
  } finally {
    close();
  }
});

test("a browser that exits before opening its port reports the exit", async () => {
  // Node rejects Chrome's switches right away.
  await assert.rejects(launchChrome({ width: 400, height: 300, waits: 5000 }, process.execPath), /Chrome exited/);
});

test("a command that's killed takes its Chrome with it", async () => {
  const temp = tempFolder("killed-"), // Its Chrome's folder stays when it's killed, so it goes with this one.
    walk = JSON.stringify(new URL("./walk.mjs", import.meta.url).href),
    command = spawn(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const { port } = await (await import(${walk})).launchChrome({ width: 400, height: 300 }); console.log(port); setInterval(() => {}, 1000);`,
      ],
      { stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp } },
    );
  const port = Number(await new Promise((done) => command.stdout.once("data", done))),
    isOpen = () =>
      fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(PATIENCE) }).then(
        () => true,
        (error) => error.name === "TimeoutError",
      );
  assert.ok(await isOpen());
  command.kill("SIGKILL"); // So nothing of its own can run any more.
  for (const waits = patience(); (await isOpen()) && waits();) await sleep(100);
  const stays = await isOpen();
  if (stays) {
    // It would hold the test run open too.
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(),
      ws = new WebSocket(webSocketDebuggerUrl);
    ws.onopen = () => ws.send('{"id":1,"method":"Browser.close"}');
    await new Promise((done) => (ws.onclose = done));
  }
  assert.equal(stays, false);
});
