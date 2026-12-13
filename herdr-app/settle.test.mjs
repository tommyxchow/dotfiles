import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { decodePng, changedPixels, settle } from "./settle.mjs";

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
  const head = Buffer.alloc(8), tail = Buffer.alloc(4);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "ascii");
  tail.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), body])), 0);
  return Buffer.concat([head, body, tail]);
}
function encodePng(width, height, pixel, channels = 4) {
  const stride = width * channels, raw = Buffer.alloc((stride + 1) * height);
  const at = (x, y) => (x < 0 || y < 0 ? 0 : pixel(Math.floor(x / channels), y)[x % channels]);
  for (let y = 0; y < height; y++) {
    const filter = y % 5;
    raw[y * (stride + 1)] = filter;
    for (let x = 0; x < stride; x++) {
      const value = at(x, y), left = at(x - channels, y), up = at(x, y - 1), upLeft = at(x - channels, y - 1);
      const paeth = () => {
        const p = left + up - upLeft, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft);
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
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]);
}

// A 40 by 30 dark window; `lit` pixels in its top-left corner are drawn light.
const W = 40, H = 30;
const frame = (lit = 0) => encodePng(W, H, (x, y) => (y * W + x < lit ? [230, 230, 230, 255] : [16, 16, 16, 255]));

test("reads the pixels back from rows that use every PNG filter", () => {
  const png = encodePng(7, 10, (x, y) => [x * 30, y * 20, (x * y) % 256, 200]);
  const { width, height, data } = decodePng(png);
  assert.equal(width, 7);
  assert.equal(height, 10);
  assert.deepEqual([...data.subarray((9 * 7 + 6) * 4, (9 * 7 + 7) * 4)], [180, 180, 54, 200], "the last pixel");
  assert.deepEqual([...data.subarray((4 * 7 + 3) * 4, (4 * 7 + 4) * 4)], [90, 80, 12, 200], "a Paeth row's pixel");
});

test("reads an RGB frame as opaque RGBA", () => {
  const { data } = decodePng(encodePng(2, 2, () => [1, 2, 3], 3));
  assert.deepEqual([...data.subarray(0, 4)], [1, 2, 3, 255]);
});

test("counts the pixels that differ, and a resized window as all of them", () => {
  assert.equal(changedPixels(decodePng(frame(0)), decodePng(frame(57))), 57);
  assert.equal(changedPixels(decodePng(frame(0)), decodePng(encodePng(W, H + 1, () => [16, 16, 16, 255]))), W * (H + 1));
});

// A fake window: each shot advances the clock 50ms, as `herdr-app shot` takes about that long.
function fakeWindow(frames) {
  let t = 0, i = 0;
  return {
    shoot: () => { t += 50; return frames[Math.min(i++, frames.length - 1)]; },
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

test("the allowance grows with the frame, as a 2x screen's frames do", () => {
  const ringAt2x = Array.from({ length: 30 }, (_, i) => encodePng(2 * W, 2 * H, (x, y) => (i % 2 && y * 2 * W + x < 48 ? [230, 230, 230, 255] : [16, 16, 16, 255])));
  const result = settle({ ...fakeWindow(ringAt2x), tolerance: 20 / (W * H), timeoutMs: 1000 });
  assert.equal(result.settled, true, "a ring four times the pixels is still a ring");
});

test("a frame that never stops changing is returned unsettled at the deadline", () => {
  const scrolling = Array.from({ length: 100 }, (_, i) => frame(i * 100 % (W * H)));
  const result = settle({ ...fakeWindow(scrolling), tolerance: 20 / (W * H), timeoutMs: 1000 });
  assert.equal(result.settled, false);
  assert.equal(result.waited, 1000);
});
