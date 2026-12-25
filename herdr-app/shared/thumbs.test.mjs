// Tests for thumbs.js, which has the picture on an entry's card as a thumbnail. Run: node --test herdr-app/shared/thumbs.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { smaller } from "../mods/tc-side/small-picture.mjs";
import { cutPng, openPng } from "../mods/tc-docs/png.mjs";
import { host, loadMod } from "../test/fake-host.mjs";
import { tempFolder } from "../test/temp-folder.mjs";

const { THUMB, Thumbs, thumbSize } = await loadMod("../shared/thumbs.js");
// One gray pixel.
const dot = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108000000003a7e9b550000000a49444154789c636800000082008177cd72b60000000049454e44ae426082",
  "hex",
);
const noBrowser = () => assert.fail("it opened a browser");

test("a picture fills its thumbnail, but one too small for that is whole and no larger than it is", () => {
  for (const [width, height] of [
    [398, 100],
    [170, 224],
  ])
    assert.deepEqual(thumbSize({ width, height }), { part: true, width: THUMB.wide - 2, height: THUMB.high - 2 });
  assert.deepEqual(thumbSize({ width: 30, height: 12 }), { part: false, width: 30, height: 12 });
  const flat = thumbSize({ width: 300, height: 30 });
  assert.ok(!flat.part && flat.width < THUMB.wide && Math.abs(flat.width / flat.height - 10) < 1);
});

test("those asked for together are cut in one go, one that's there already isn't cut again, and one that can't be is left as it was", async () => {
  const home = tempFolder("thumbs-").replace(/\\/g, "/"),
    runs = [];
  mkdirSync(join(home, "side-images"));
  const saved = (name, broken = false) => {
    const png = cutPng(openPng(dot), { crop: [0, 0, 1, 1], of: 1, size: [400, 600] });
    writeFileSync(join(home, `side-images/${name}.png`), broken ? "half" : png);
    return { dark: { big: { image: `side-images/${name}.png`, width: 200, height: 300 } }, light: null };
  };
  host.reset({
    appHome: home,
    exec: async (_node, [, jobs]) => {
      runs.push(JSON.parse(jobs).length);
      await smaller(JSON.parse(jobs), noBrowser);
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  const cx = { drawn: 0, notify: () => cx.drawn++ },
    thumbs = new Thumbs(),
    all = [saved("a"), saved("b"), saved("broken", true)];
  await thumbs.cut({ dark: all[0].dark, light: all[1].dark }, cx);
  assert.deepEqual([runs, cx.drawn], [[2], 1]);
  const { image, width, height } = all[0].dark.thumb,
    { width: across, height: down } = openPng(readFileSync(join(home, image)));
  assert.deepEqual([across, down], [2 * width, 2 * height], "for a screen with twice the pixels");
  // The same picture, found again.
  const again = { dark: { big: all[0].dark.big }, light: null };
  await new Thumbs().cut(again, cx);
  assert.deepEqual([runs.length, again.dark.thumb.image], [1, image]);
  await thumbs.cut(all[2], cx);
  assert.equal(all[2].dark.thumb, undefined);
  // And after one that failed, the next is still cut, once for all the entries that have it.
  const last = saved("last"),
    twin = { big: last.dark.big };
  await thumbs.cut({ dark: last.dark, light: twin }, cx);
  assert.ok(last.dark.thumb && twin.thumb);
  assert.equal(runs.at(-1), 1);
});
