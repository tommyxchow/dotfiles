// Run: node --test herdr-app/shared/at-most.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { atMost } from "./at-most.js";

test("a long list is asked for in order, so many at a time, and one that fails lets the next go", async () => {
  const each = atMost(3),
    asked = [];
  let under = 0,
    most = 0;
  const got = await Promise.allSettled(
    Array.from({ length: 20 }, (_, i) =>
      each(async () => {
        asked.push(i);
        most = Math.max(most, ++under);
        await new Promise(setImmediate);
        under--;
        if (i % 4 === 0) throw new Error(`${i}`);
        return i;
      }),
    ),
  );
  assert.equal(most, 3);
  assert.deepEqual(asked, [...Array(20).keys()]);
  assert.deepEqual(
    got.map((one) => one.value ?? Number(one.reason.message)),
    [...Array(20).keys()],
  );
});

test("each of a very long list that Herdr refuses at once is told so", async () => {
  const each = atMost(1);
  let go;
  const first = each(() => new Promise((is) => (go = is)));
  const rest = Array.from({ length: 20_000 }, () =>
    each(() => {
      throw new Error("refused");
    }),
  );
  go("read");
  assert.equal(await first, "read");
  assert.ok((await Promise.allSettled(rest)).every((one) => one.reason?.message === "refused"));
});
