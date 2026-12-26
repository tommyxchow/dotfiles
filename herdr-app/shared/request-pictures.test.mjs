// Tests for request-pictures.js. Run: node --test herdr-app/shared/request-pictures.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { beforeAfter, resultIn } = await loadMod("../shared/request-pictures.js");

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

test("the picture that stands for a request is its first, and never a before while its after is there", () => {
  const [before, after] = ["~/a/menu-before.png", "~/a/menu-after.png"];
  assert.equal(resultIn([before, after]), after);
  assert.equal(resultIn([after, before]), after);
  assert.equal(resultIn(["~/a/plan.md", "~/a/whole.png", before, after]), "~/a/whole.png");
  assert.equal(resultIn([before]), before, "alone it's all there is");
  assert.equal(resultIn(["~/a/plan.md"]), null);
});
