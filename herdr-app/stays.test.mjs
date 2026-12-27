// What `film.mjs stays` calls a fault: something that was there and is somewhere else after a press.
import { test } from "node:test";
import assert from "node:assert/strict";
import { straySays, strays } from "./stays.mjs";

// A gray picture with a few words in it, each its own pattern: { says, x, y, wide }.
const WIDTH = 440,
  HEIGHT = 600;
function picture(words) {
  const data = Buffer.alloc(WIDTH * HEIGHT, 16);
  for (const { says, x, y, wide = 90 } of words) {
    let seed = [...says].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);
    for (let row = 0; row < 12; row++)
      for (let at = 0; at < wide; at++) {
        seed = (seed * 1103515245 + 12345) >>> 0;
        if (at % 6 < 4) data[(y + row) * WIDTH + x + at] = 60 + ((seed >> 16) % 180);
      }
  }
  return { width: WIDTH, height: HEIGHT, data };
}
const list = (more = {}) => [
  { says: "inbox", x: 40, y: 20, ...more.inbox },
  { says: "decided for you", x: 40, y: 200, ...more.line },
  { says: "you decided", x: 40, y: 230, ...more.under },
];

test("words that go sideways as a line opens are a fault, the way Decided for you once moved the Inbox's (91084ed97)", () => {
  const found = strays(picture(list()), picture(list({ inbox: { x: 49 }, line: { x: 49 }, under: { y: 330 } })), {
    spot: [60, 206],
  });
  assert.ok(found.length, "nine pixels to the right");
  assert.ok(found.every(({ dx }) => dx === 9));
  assert.match(straySays({ does: "press", ...found[0] }), /^what stays goes 9 px to the right/);
});

test("what's under a thing that opens goes down, and that's all that may", () => {
  const opened = picture(list({ under: { y: 330 } }));
  assert.deepEqual(strays(picture(list()), opened, { spot: [60, 206] }), []);
  assert.ok(strays(picture(list()), opened, { spot: [60, 206], opens: false }).length, "a pick opens nothing");
  assert.ok(strays(picture(list()), picture(list({ inbox: { y: 26 } })), { spot: [60, 206] }).length, "over it");
  assert.deepEqual(
    strays(picture(list()), picture(list({ inbox: { y: 26 } })), { spot: [60, 206], follows: true }),
    [],
    "but where the list has no room under it",
  );
});
