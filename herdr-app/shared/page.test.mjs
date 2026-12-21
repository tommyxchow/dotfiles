import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { captionOf } = await loadMod("../shared/page.js");

test("a picture's caption is its alt text, unless that says nothing new", () => {
  const caption = (alt, { heading = "The menu", src = "docs/shot.png", width = 1600 } = {}) => captionOf([{ kind: "h2", text: heading }, { kind: "text", text: "Text." }, { kind: "image", alt, src }], 2, { width, height: 900 });
  assert.equal(caption("The menu, **before** and after"), "The menu, before and after");
  assert.deepEqual([caption("The menu"), caption("A screenshot of the menu."), caption("shot"), caption("docs-home", { src: "a\\docs-home.png" }), caption("")], [null, null, null, null, null]);
  assert.equal(caption("Build passing", { width: 90 }), null, "a badge");
  assert.equal(captionOf([{ kind: "image", alt: "The menu", src: "a.png" }], 0, { width: 800, height: 400 }), "The menu", "with no heading over it");
  assert.equal(captionOf([{ kind: "image", alt: "The menu", src: "a.svg" }], 0, null), "The menu", "an SVG, whose size isn't read");
});
