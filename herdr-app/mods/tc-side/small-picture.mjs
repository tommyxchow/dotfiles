// Smaller copies of big pictures, for the ones the Inbox shows under a question (ask-picture.js). Herdr shrinks a picture by
// skipping lines of it, so thin lines and words break up; a browser blends them.
//
//   node small-picture.mjs '[{ "from": "<picture>", "to": "<where the copy goes, .png>", "width", "height" }]'
//
// One that can't be made is left out, and the Inbox then draws the picture itself.

import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { cutPng, openPng, tooBig } from "../tc-docs/png.mjs";

// Whole from the start, since another page can be drawing it by then.
const put = async (to, bytes) => {
  const part = `${to}.${process.pid}.part`;
  await writeFile(part, bytes);
  await rename(part, to);
};

// What the system itself can shrink, in well under a second: a browser takes 3 to 7 to start on a busy PC. Each gives those it made, and the
// rest go to the browser.
const PHOTO = /\.(?:jpe?g|bmp|tiff?)$/i,
  run = promisify(execFile),
  SYSTEM_MS = 6000;
const DRAW = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$at = 0
foreach ($one in ($env:SMALL_PICTURES | ConvertFrom-Json)) {
  try {
    $from = [Drawing.Image]::FromFile($one.from)
    $to = New-Object Drawing.Bitmap $one.width, $one.height
    $pen = [Drawing.Graphics]::FromImage($to)
    $pen.InterpolationMode = 'HighQualityBicubic'
    $pen.PixelOffsetMode = 'HighQuality'
    $edge = New-Object Drawing.Imaging.ImageAttributes
    $edge.SetWrapMode('TileFlipXY')
    $pen.DrawImage($from, (New-Object Drawing.Rectangle 0, 0, $one.width, $one.height), 0, 0, $from.Width, $from.Height, 'Pixel', $edge)
    $to.Save($one.part, [Drawing.Imaging.ImageFormat]::Png)
    $pen.Dispose(); $to.Dispose(); $from.Dispose()
    "done $at"
  } catch { }
  $at++
}`;
async function bySystem(pictures, platform = process.platform) {
  const jobs = pictures
    .filter(({ from }) => PHOTO.test(from))
    .map((one) => ({ ...one, part: `${one.to}.${process.pid}.png` }));
  if (!jobs.length) return [];
  // Only what was said to be done, since one it was stopped in the middle of is a file too.
  const done = new Set();
  if (platform === "win32") {
    const { stdout } = await run(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(DRAW, "utf16le").toString("base64")],
      { timeout: SYSTEM_MS, windowsHide: true, env: { ...process.env, SMALL_PICTURES: JSON.stringify(jobs) } },
    ).catch((e) => e);
    for (const [, at] of (stdout ?? "").matchAll(/done (\d+)/g)) done.add(jobs[at]);
  } else if (platform === "darwin")
    await Promise.all(
      jobs.map((job) =>
        run(
          "/usr/bin/sips",
          ["-s", "format", "png", "-z", `${job.height}`, `${job.width}`, job.from, "--out", job.part],
          {
            timeout: SYSTEM_MS,
          },
        ).then(
          () => done.add(job),
          () => {},
        ),
      ),
    );
  const made = [];
  for (const job of jobs)
    try {
      if (done.has(job)) {
        await rename(job.part, job.to);
        made.push(job.from);
      }
    } catch {
      /* Something else has it open. The others still go on. */
    } finally {
      await rm(job.part, { force: true }).catch(() => {});
    }
  return made;
}

const WAITS_MS = 14_000; // For the browser. The Inbox waits a little longer than this for all of it.

export async function smaller(pictures, launch, waits = WAITS_MS, system = bySystem) {
  let browser = null,
    late = null;
  const make = async () => {
    // A PNG needs no browser, which on a full computer can take longer than the Inbox waits.
    const left = [],
      done = new Set(await system(pictures));
    for (const one of pictures.filter(({ from }) => !done.has(from)))
      try {
        const bytes = await readFile(one.from);
        if (tooBig(bytes)) continue;
        const png = openPng(bytes),
          { width, height } = png;
        await put(one.to, cutPng(png, { crop: [0, 0, width, height], of: width, size: [one.width, one.height] }));
      } catch {
        left.push(one);
      }
    if (!left.length) return;
    browser = await launch({ width: 800, height: 800, waits: waits - 2000 });
    const { cdp } = await browser.newPage();
    for (const { from, to, width, height } of left)
      try {
        const kind = from.split(".").at(-1).toLowerCase().replace("jpg", "jpeg").replace("svg", "svg+xml"),
          src = `data:image/${kind};base64,${(await readFile(from)).toString("base64")}`;
        await cdp.evaluate(
          `document.documentElement.innerHTML = ${JSON.stringify(`<body style="margin:0;overflow:hidden;background:transparent"><img src="${src}" style="display:block;width:${width}px;height:${height}px;image-orientation:none">`)}; document.images[0].decode()`,
          30000,
        );
        await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
        await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
        const { data } = await cdp.send("Page.captureScreenshot", { format: "png" }, 30000);
        await put(to, Buffer.from(data, "base64"));
      } catch (e) {
        console.error(`small-picture.mjs: ${from}: ${e?.message ?? e}`);
      }
    cdp.close();
  };
  try {
    await Promise.race([
      make(),
      new Promise((_, fail) => {
        late = setTimeout(() => fail(new Error("the browser took too long")), waits);
      }),
    ]);
  } catch (e) {
    console.error(`small-picture.mjs: ${e?.message ?? e}`);
  } finally {
    clearTimeout(late);
    await browser?.close?.();
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url))) {
  const launch = async (size) =>
    (await import(pathToFileURL(join(homedir(), ".claude/skills/uat/walk.mjs")).href)).launchChrome(size);
  await smaller(JSON.parse(process.argv[2]), launch);
  process.exit();
}
