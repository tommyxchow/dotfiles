// Smaller copies of big pictures, for the ones the Inbox shows under a question (ask-picture.js). Herdr shrinks a picture by
// skipping lines of it, so thin lines and words break up; a browser blends them.
//
//   node small-picture.mjs '[{ "from": "<picture>", "to": "<where the copy goes, .png>", "width", "height" }]'
//
// One that can't be made is left out, and the Inbox then draws the picture itself.

import { realpathSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { cutPng, openPng, tooBig } from "../tc-docs/png.mjs";

// Whole from the start, since another page can be drawing it by then.
const put = async (to, bytes) => {
  const part = `${to}.${process.pid}.part`;
  await writeFile(part, bytes);
  await rename(part, to);
};

const WAITS_MS = 14_000; // For the browser. The Inbox waits a little longer than this for all of it.

export async function smaller(pictures, launch, waits = WAITS_MS) {
  let browser = null,
    late = null;
  const make = async () => {
    // A PNG needs no browser, which on a full computer can take longer than the Inbox waits.
    const left = [];
    for (const one of pictures)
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
