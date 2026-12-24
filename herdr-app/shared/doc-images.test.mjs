// Which of a picture's two copies a page shows. Run: node --test herdr-app/shared/doc-images.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { host, loadMod } from "../test/fake-host.mjs";
import { tempFolder } from "../test/temp-folder.mjs";

const DARK = { background: "#100f0f", foreground: "#e6e4d9" },
  LIGHT = { background: "#faf9f7", foreground: "#100f0f" };

// The start of a PNG, which is all that's read of one here, with picture.mjs's note in it.
function png(width, height, note) {
  const head = Buffer.alloc(41, 0);
  head.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  head.write("iTXt", 37, "latin1");
  return Buffer.concat([head, Buffer.from(`herdr\0\0\0\0\0${JSON.stringify(note)}`)]);
}

test("a picture shows its light copy in a light theme, and only one the script made at the same size counts", async () => {
  const root = tempFolder("doc-images-");
  mkdirSync(`${root}/docs`);
  const light = { theme: "light", panels: [] };
  for (const [name, bytes] of Object.entries({
    "both.png": png(80, 40, { panels: [] }),
    "both-light.png": png(80, 40, light),
    "alone.png": png(80, 40, { panels: [] }),
    "photo.png": png(80, 40, { panels: [] }),
    "photo-light.png": png(80, 40, { panels: [] }),
    "older.png": png(80, 40, { panels: [] }),
    "older-light.png": png(80, 60, light),
  }))
    writeFileSync(`${root}/docs/${name}`, bytes);
  host.reset({ appHome: `${root}/app` });
  const { forTheme, imageCopier } = await loadMod("../shared/doc-images.js"),
    copy = imageCopier("docs-images");
  const read = async (name) => {
    const it = await copy(`${name}.png`, `${root}/docs/plan.md`, async () => {});
    return [DARK, LIGHT].map((t) => readFileSync(`${root}/app/${forTheme(it, t).path}`));
  };
  assert.deepEqual(await read("both"), [png(80, 40, { panels: [] }), png(80, 40, light)]);
  for (const name of ["alone", "photo", "older"]) {
    const [dark, other] = await read(name);
    assert.deepEqual(other, dark, name);
  }
  assert.equal(forTheme(null, LIGHT), null);
});
