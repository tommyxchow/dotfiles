import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import { launchChrome } from "../../plugins/tc/skills/uat/walk.mjs";
import { SERIFS } from "./serifs.js";

// Load each file on its own. Its weight label can be right while its letters look almost regular.
// Halfway up a capital I there's only the stem. At 1000px the ink across that row is in thousandths of an em.
async function stem(data) {
  const face = await new globalThis.FontFace("sample", `url(data:font/ttf;base64,${data})`).load();
  document.fonts.add(face);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1000;
  const ctx = canvas.getContext("2d");
  ctx.font = "1000px sample";
  ctx.fillText("I", 0, 900);
  document.fonts.delete(face);
  const { data: row } = ctx.getImageData(0, 550, 1000, 1);
  let ink = 0;
  for (let i = 3; i < row.length; i += 4) ink += row[i];
  return Math.round(ink / 255);
}

test("each serif has lighter titles, heavier emphasis and heavier headings again", async (t) => {
  const browser = await launchChrome({ width: 400, height: 400 });
  t.after(() => browser.close());
  const { cdp } = await browser.newPage();
  for (const { folder, label, title } of SERIFS) {
    await t.test(label, async () => {
      const dir = new URL(`../../fonts/${folder}/`, import.meta.url);
      const files = await readdir(dir);
      const widths = [];
      const styles = ["Regular", "SemiBold", "Bold", "Italic", "SemiBoldItalic", "Light"];
      assert.ok(title, `${label} needs a separate Light family`);
      for (const style of styles) {
        const file = files.find((name) => name.endsWith(`-${style}.ttf`));
        assert.ok(file, `missing ${style}`);
        const data = await readFile(new URL(file, dir), "base64");
        widths.push(await cdp.evaluate(`(${stem})("${data}")`, 30000));
      }
      const [regular, emphasis, heading, italic, italicEmphasis, light] = widths;
      assert.ok(light > 0 && light < regular, `Light title to Regular text: ${light} to ${regular}`);
      assert.ok(regular > 0 && emphasis >= regular * 1.25, `Regular to SemiBold: ${regular} to ${emphasis}`);
      assert.ok(heading >= emphasis * 1.1, `SemiBold to Bold: ${emphasis} to ${heading}`);
      assert.ok(
        italic > 0 && italicEmphasis >= italic * 1.25,
        `Italic to SemiBold Italic: ${italic} to ${italicEmphasis}`,
      );
    });
  }
});
