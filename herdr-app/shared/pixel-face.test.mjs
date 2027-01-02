import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, host, loadMod, style, theme } from "../test/fake-host.mjs";

const { div } = await import("gpui-kit");

const { pixelType } = await loadMod("../shared/pixel-face.js"),
  { faceOf } = await loadMod("../shared/tip-face.js");

const drawn = (tip) => div().map(faceOf(theme(), tip).boxed(true)),
  said = { title: "Receipts", under: "Needs you" };

// First in the file, since a font once found isn't looked for again.
test("a window without the pixel font yet says it in the app's own, and in pixels once it's there", ({ mock }) => {
  mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const family = () => style(drawn({ ...said, pixel: true }), "font_family");
  try {
    host.reset({ fonts: ["Allo TT"] });
    assert.equal(family(), "Allo TT");
    host.reset({});
    mock.timers.tick(5000);
    assert.equal(family(), "Departure Mono");
  } finally {
    host.reset({});
  }
});

test("only what asks for pixels has them, and never in a made-up bold, which smears", () => {
  const isBold = (tip) => findAll(drawn(tip), (n) => style(n, "font_medium") !== undefined).length > 0;
  assert.equal(style(drawn(said), "font_family"), "Allo TT");
  assert.ok(isBold(said));
  assert.ok(!isBold({ ...said, pixel: true }));
});

test("pixel letters stand on whole pixels at any zoom, and are as wide as they say", () => {
  try {
    for (const zoom of [undefined, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 3]) {
      host.reset({ settings: { zoom } });
      const { family, size, px } = pixelType(),
        steps = (size * (zoom ?? 1)) / 11;
      assert.equal(family, "Departure Mono");
      assert.ok(Math.abs(steps - Math.round(steps)) < 1e-9 && steps > 0.5, `${zoom}: ${size}`);
      assert.ok(px("Push it?") >= (8 * 7 * size) / 11, "or its box cuts the last letter");
    }
  } finally {
    host.reset({});
  }
});
