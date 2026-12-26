// Made-up PNGs, for the tests of docs-pictures and docs-backup.
import { crc32, deflateSync } from "node:zlib";

export const chunk = (kind, data) => {
  const body = Buffer.concat([Buffer.from(kind, "latin1"), data]),
    out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
// A picture as a screenshot tool saves one in a hurry: hardly packed. `at(x, y)` gives a pixel.
export function photo(width, height, at, { color = 6, extra = [] } = {}) {
  const step = color === 6 ? 4 : 3,
    lines = Buffer.alloc((width * step + 1) * height),
    head = Buffer.alloc(13);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      Buffer.from(at(x, y).slice(0, step)).copy(lines, y * (width * step + 1) + 1 + x * step);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head.set([8, color], 8);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", head),
    ...extra,
    chunk("IDAT", deflateSync(lines, { level: 0 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
export const shades = (x, y) => [(x * 7 + y) & 255, (x ^ y) & 255, (y * 3) & 255, 255],
  clear = (x, y) => [x & 255, y & 255, 9, (x * y) & 255];
