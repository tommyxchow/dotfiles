import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadMod } from "../test/fake-host.mjs";

const { tinted } = await loadMod("../shared/wash.js");
const channels = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), light = (c) => channels(c).reduce((a, b) => a + b);

test("a filled card is a solid step off the page in both themes, redder than it, and further off on hover and press", () => {
  for (const [name, way] of [["dark", 1], ["light", -1]]) {
    const { background, colors } = JSON.parse(readFileSync(new URL(`../themes/flexoki-${name}.json`, import.meta.url), "utf8")), t = { blocked: colors.blocked, foreground: colors.foreground, background };
    const [page, rest, hover, press] = [t.background, ...[0, 0.04, 0.08].map((step) => tinted(t, t.blocked, step))];
    assert.match(rest, /^#[0-9a-f]{6}$/, "solid, so the page's own wash doesn't show through");
    const [r, g] = channels(rest), [pageR, pageG] = channels(page);
    assert.ok(r - g > pageR - pageG, `${name}: redder than the page`);
    const steps = [page, rest, hover, press].map((c) => light(c) * way);
    assert.deepEqual(steps, [...steps].sort((a, b) => a - b), `${name}: each a step further`);
    assert.equal(new Set(steps).size, 4);
  }
});
