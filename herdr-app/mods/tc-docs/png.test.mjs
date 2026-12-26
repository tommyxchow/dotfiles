import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32, deflateSync } from "node:zlib";
import { decodePng } from "../../settle.mjs";
import { cutPng, isSamePicture, openPng, tooBig } from "./png.mjs";

const chunk = (kind, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length);
  out.write(kind, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
// A PNG of these lines, each [its filter, its bytes once that's undone].
function png(color, step, lines, { size = [lines[0][1].length / step, lines.length], more = [], raw } = {}) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size[0]);
  head.writeUInt32BE(size[1], 4);
  head[8] = 8;
  head[9] = color;
  const filtered = lines.flatMap(([kind, now], y) => {
    const up = lines[y - 1]?.[1] ?? now.map(() => 0);
    return [
      kind,
      ...now.map((value, i) => {
        const [a, b, c] = [now[i - step] ?? 0, up[i], up[i - step] ?? 0],
          near = [a, b, c].map((one) => Math.abs(a + b - c - one));
        const told = [0, a, b, (a + b) >> 1, near[0] <= near[1] && near[0] <= near[2] ? a : near[1] <= near[2] ? b : c];
        return (value - (told[kind] ?? 0)) & 255;
      }),
    ];
  });
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", head),
    ...more.map(([kind, data]) => chunk(kind, Buffer.from(data))),
    chunk("IDAT", deflateSync(raw ?? Buffer.from(filtered))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const whole = (bytes, size, more) => {
  const open = openPng(bytes);
  return [...decodePng(cutPng(open, { crop: [0, 0, open.width, open.height], of: open.width, size, ...more })).data];
};

test("each kind of PNG it takes is read as it looks, whatever its lines are filtered by", () => {
  const RED = [200, 10, 20],
    BLUE = [30, 40, 250];
  assert.deepEqual(whole(png(2, 3, [[0, [...RED, ...BLUE]]]), [2, 1]), [...RED, 255, ...BLUE, 255], "RGB");
  assert.deepEqual(whole(png(0, 1, [[0, [7, 90]]]), [2, 1]), [7, 7, 7, 255, 90, 90, 90, 255], "gray");
  assert.deepEqual(whole(png(4, 2, [[0, [7, 100, 90, 0]]]), [2, 1]), [7, 7, 7, 100, 0, 0, 0, 0], "gray with alpha");
  const palette = [["PLTE", [...RED, ...BLUE]]];
  assert.deepEqual(whole(png(3, 1, [[0, [1, 0]]], { more: palette }), [2, 1]), [...BLUE, 255, ...RED, 255], "palette");
  assert.deepEqual(
    whole(png(3, 1, [[0, [1, 0]]], { more: [...palette, ["tRNS", [128]]] }), [2, 1]),
    [...BLUE, 255, ...RED, 128],
    "a palette with a see-through color",
  );
  const lines = [0, 1, 2, 3, 4, 4].map((kind, y) => [
    kind,
    Array.from({ length: 12 }, (_, i) => (i * 37 + y * 91) & 255),
  ]);
  const solid = lines.map(([kind, line]) => [kind, line.map((value, i) => (i % 4 === 3 ? 255 : value))]);
  assert.deepEqual(
    whole(png(6, 4, solid), [3, 6]),
    solid.flatMap(([, line]) => line),
    "all five filters",
  );
});

test("a smaller one blends what each pixel covers, and a see-through one can go on white", () => {
  const two = png(6, 4, [[0, [200, 0, 0, 255, 100, 0, 0, 255]]]);
  assert.deepEqual(whole(two, [1, 1]), [150, 0, 0, 255]);
  const clear = png(6, 4, [[0, [0, 0, 0, 0, 0, 0, 0, 255]]]);
  assert.deepEqual(whole(clear, [2, 1], { onWhite: true }), [255, 255, 255, 255, 0, 0, 0, 255]);
  assert.deepEqual(whole(clear, [1, 1], { onWhite: true }), [128, 128, 128, 255]);
});

test("one picture is cut as often as it takes, the lower part first or last", () => {
  const lines = Array.from({ length: 4 }, (_, y) => [2, [y * 50, y * 50, y * 50]]),
    open = openPng(png(2, 3, lines)),
    line = (y) => decodePng(cutPng(open, { crop: [0, y, 1, 1], of: 1, size: [1, 1] })).data[0];
  assert.deepEqual([line(1), line(3), line(0), line(2)], [50, 150, 0, 100]);
});

test("a broken picture, or one that would fill the memory, is refused", () => {
  const lines = [
    [0, [1, 2, 3]],
    [0, [4, 5, 6]],
  ];
  for (const [bytes, why] of [
    [png(2, 3, lines, { raw: Buffer.from([0, 1, 2, 3]) }), "cut short"],
    [png(2, 3, lines, { raw: Buffer.alloc(0) }), "empty"],
    [png(2, 3, lines, { raw: Buffer.alloc(5_000_000) }), "far more than its size says"],
    [png(2, 3, lines, { size: [0, 0], raw: Buffer.alloc(0) }), "no size"],
    [png(2, 3, [[9, [1, 2, 3]]]), "a filter there isn't"],
    [Buffer.from("not a picture at all, and longer than a head"), "no PNG"],
  ])
    assert.throws(() => whole(bytes, [1, 1]), why);
  const twice = openPng(png(2, 3, [lines[0], [9, [4, 5, 6]], [0, [7, 8, 9]]]));
  for (let i = 0; i < 2; i++)
    assert.throws(() => cutPng(twice, { crop: [0, 0, 1, 3], of: 1, size: [1, 3] }), /broken/, "each time it's cut");
  const huge = png(2, 3, lines, { size: [16_000, 16_000] });
  assert.ok(tooBig(huge));
  assert.throws(() => openPng(huge), /too big/);
  assert.ok(!tooBig(png(2, 3, lines, { size: [3840 * 2, 2160 * 2] })), "a screenshot of a big screen isn't");
});

test("two files are one picture when their pixels are, and a new palette under the same numbers is another", () => {
  const lines = (kind) => [
      [0, [0, 1, 1, 0]],
      [kind, [1, 1, 0, 0]],
    ],
    palette = (...colors) => ({ more: [["PLTE", colors.flat()]] }),
    [red, blue] = [
      [255, 0, 0],
      [0, 0, 255],
    ];
  const one = png(3, 1, lines(0), palette(red, blue));
  assert.equal(isSamePicture(one, png(3, 1, lines(2), palette(red, blue))), true, "written another way");
  assert.equal(isSamePicture(one, png(3, 1, lines(2), palette(blue, red))), false);
  assert.equal(isSamePicture(one, Buffer.from("not a picture")), false);
});
