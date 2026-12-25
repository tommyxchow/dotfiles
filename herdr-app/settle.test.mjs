import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { decodePng, encodePng as asPng, settle, stillEmpty } from "./settle.mjs";

// A small PNG encoder for fixtures. Row y uses filter y % 5, so every filter
// type a real encoder picks gets decoded at least once.
function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
function chunk(type, body) {
  const head = Buffer.alloc(8),
    tail = Buffer.alloc(4);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "ascii");
  tail.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), body])), 0);
  return Buffer.concat([head, body, tail]);
}
function encodePng(width, height, pixel, channels = 4) {
  const stride = width * channels,
    raw = Buffer.alloc((stride + 1) * height);
  const at = (x, y) => (x < 0 || y < 0 ? 0 : pixel(Math.floor(x / channels), y)[x % channels]);
  for (let y = 0; y < height; y++) {
    const filter = y % 5;
    raw[y * (stride + 1)] = filter;
    for (let x = 0; x < stride; x++) {
      const value = at(x, y),
        left = at(x - channels, y),
        up = at(x, y - 1),
        upLeft = at(x - channels, y - 1);
      const paeth = () => {
        const p = left + up - upLeft,
          pa = Math.abs(p - left),
          pb = Math.abs(p - up),
          pc = Math.abs(p - upLeft);
        return pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      };
      const predictor = [0, left, up, (left + up) >> 1, paeth()][filter];
      raw[y * (stride + 1) + 1 + x] = (value - predictor) & 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 4 ? 6 : 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// A 40 by 30 dark window; `lit` pixels in its top-left corner are drawn light.
const W = 40,
  H = 30;
const frame = (lit = 0) => encodePng(W, H, (x, y) => (y * W + x < lit ? [230, 230, 230, 255] : [16, 16, 16, 255]));

test("reads the pixels back from rows that use every PNG filter", () => {
  const png = encodePng(7, 10, (x, y) => [x * 30, y * 20, (x * y) % 256, 200]);
  const { width, height, data } = decodePng(png);
  assert.equal(width, 7);
  assert.equal(height, 10);
  assert.deepEqual([...data.subarray((9 * 7 + 6) * 4, (9 * 7 + 7) * 4)], [180, 180, 54, 200], "the last pixel");
  assert.deepEqual([...data.subarray((4 * 7 + 3) * 4, (4 * 7 + 4) * 4)], [90, 80, 12, 200], "a Paeth row's pixel");
});

// A fake window: each shot advances the clock 50ms, as `herdr-app shot` takes about that long.
function fakeWindow(frames) {
  let t = 0,
    i = 0;
  return {
    shoot: () => {
      t += 50;
      return frames[Math.min(i++, frames.length - 1)];
    },
    now: () => t,
    shots: () => i,
  };
}

test("keeps the frame once it has been quiet for 300ms after the last real change", () => {
  const panelOpening = [frame(0), frame(0), frame(400), frame(900), frame(1200)];
  const window = fakeWindow(panelOpening);
  const result = settle({ ...window, tolerance: 20 / (W * H) });
  assert.equal(result.settled, true);
  assert.deepEqual(result.png, frame(1200), "the open panel, not a frame from before it drew");
  assert.equal(window.shots(), 11, "the last change at shot 5, then 300ms of quiet");
});

test("a working agent's ring that keeps turning doesn't stop the frame settling", () => {
  const ring = Array.from({ length: 30 }, (_, i) => frame(i % 2 ? 12 : 0));
  const result = settle({ ...fakeWindow(ring), tolerance: 20 / (W * H) });
  assert.equal(result.settled, true);
  assert.equal(result.waited, 300);
});

test("a frame that never stops changing is returned unsettled at the deadline", () => {
  const scrolling = Array.from({ length: 100 }, (_, i) => frame((i * 100) % (W * H)));
  const result = settle({ ...fakeWindow(scrolling), tolerance: 20 / (W * H), timeoutMs: 1000 });
  assert.equal(result.settled, false);
  assert.equal(result.waited, 1000);
});

test("after a press it waits for the page to change, and says when nothing did", () => {
  const slow = [...Array(12).fill(frame(0)), frame(700)],
    after = (frames) => settle({ ...fakeWindow(frames), tolerance: 20 / (W * H), before: frame(0) });
  const drawn = after(slow);
  assert.deepEqual([drawn.png, drawn.changed], [frame(700), true], "not the frame from before the press");
  assert.equal(after([frame(700)]).waited, 300, "one that drew before the first look needs no change after it");
  const nothing = after([frame(0)]);
  assert.deepEqual([nothing.settled, nothing.changed, nothing.waited], [true, false, 1500]);
});

test("a page that opened with only its border and title isn't drawn yet, and one that stays so is said to be empty", () => {
  const W = 1000,
    H = 600,
    look = (lit) => {
      const data = Buffer.alloc(W * H * 4, 16);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) if (lit(x, y)) data.fill(230, (y * W + x) * 4, (y * W + x) * 4 + 3);
      return { width: W, height: H, data };
    },
    clock = (x, y) => x < 100 && y > 550,
    old = look((x, y) => y === 590 && x > 490),
    border = (x, y) => (y === 590 || y === 250) && x > 490,
    title = (x, y) => y > 262 && y < 275 && x > 520 && x < 580,
    words = (x, y) => y > 320 && y < 335 && x > 520 && x < 700,
    opened = look((x, y) => border(x, y) || title(x, y) || clock(x, y)),
    whole = look((x, y) => border(x, y) || title(x, y) || words(x, y));
  assert.equal(stillEmpty(old, opened), true);
  assert.equal(stillEmpty(old, whole), false);
  assert.equal(
    stillEmpty(
      old,
      look((x, y) => old.data[(y * W + x) * 4] > 99 || (x > 490 && y > 100 && y < 130)),
    ),
    false,
    "a hovered line",
  );
  assert.equal(
    stillEmpty(
      old,
      look((x, y) => (y === 590 && x > 490) || (x > 500 && x < 900 && x % 3 && y > 100 && y < 112)),
    ),
    false,
    "typing",
  );
  const after = (frames) => settle({ ...fakeWindow(frames.map(asPng)), before: asPng(old), timeoutMs: 3000 }),
    late = after([...Array(9).fill(opened), whole]);
  assert.deepEqual([late.empty, late.png], [false, asPng(whole)]);
  assert.equal(after([opened]).empty, true);
});
