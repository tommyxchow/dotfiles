// Tests for request-links.js, which says what a request's links are. Run: node --test herdr-app/shared/request-links.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { beforeAfter } = await loadMod("../shared/request-links.js");

test("a before and an after are two pictures whose names are the same but for that", () => {
  const both = ["~/docs/nav/menu-before.png", "~/docs/nav/menu-after.png"];
  assert.deepEqual(beforeAfter(both), both);
  assert.deepEqual(beforeAfter(["~/docs/nav/plan.md", ...both.toReversed()]), both, "in whichever order they came");
  assert.deepEqual(beforeAfter(["~/a/Before.png", "~/b/after.png"]), ["~/a/Before.png", "~/b/after.png"]);
  assert.deepEqual(beforeAfter(["C:\\a\\before-1.webp", "C:\\a\\after-1.webp"]), [
    "C:\\a\\before-1.webp",
    "C:\\a\\after-1.webp",
  ]);
  for (const links of [
    ["~/docs/nav/before-after.png"],
    ["~/docs/nav/before-after.png", "~/docs/nav/after.png"],
    ["~/docs/nav/menu-before.png", "~/docs/nav/cart-after.png"],
    ["~/docs/nav/before.png", "~/docs/nav/after.md"],
    ["~/docs/nav/beforehand.png", "~/docs/nav/afterhand.png"],
    [],
  ])
    assert.equal(beforeAfter(links), null, links.join(" "));
});
