// Cuts a part out of a PNG, at the size it's asked for, with no browser: for a comment on a picture (tc-docs/close-up.mjs) and the
// Inbox's small copies (tc-side/small-picture.mjs). Those opened Chrome for it, which on a full computer can take longer than a
// message waits. It reads what a screenshot is saved as, 8 bits a color in one pass, and throws at
// any other or a broken one, which is still left to the browser. The file can come from anywhere, so nothing in it is believed
// before it's checked.

import { crc32, deflateSync, inflateSync } from "node:zlib";

export const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }; // By the PNG's color type: gray, RGB, palette, gray and RGBA with alpha.

// Six 4K screens. Past that it takes gigabytes and longer than a message waits, in a browser too.
const MOST_PIXELS = 50e6;
const sizeOf = (bytes) =>
  bytes.length < 33 || bytes.readUInt32BE(0) !== 0x89504e47 ? null : [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
export const tooBig = (bytes) => {
  const [width, height] = sizeOf(bytes) ?? [0, 0];
  return width * height > MOST_PIXELS;
};

// A picture to cut from, as often as it takes: `lines` is how many of them have their filter undone.
export function openPng(bytes) {
  const [width, height] = sizeOf(bytes) ?? [];
  if (!width || !height) throw new Error("not a PNG");
  if (tooBig(bytes)) throw new Error("too big a PNG");
  const [depth, color, , , interlace] = bytes.subarray(24, 29);
  if (depth !== 8 || interlace || !CHANNELS[color]) throw new Error("a PNG of another kind");
  const parts = [];
  let palette = null,
    clear = null;
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(at),
      kind = bytes.toString("latin1", at + 4, at + 8),
      data = bytes.subarray(at + 8, at + 8 + length);
    if (kind === "IDAT") parts.push(data);
    else if (kind === "PLTE") palette = data;
    else if (kind === "tRNS") clear = data;
    else if (kind === "IEND") break;
    at += 12 + length;
  }
  if (clear && color !== 3) throw new Error("a PNG of another kind");
  // As long as its size says, or it's cut short, or made to fill the memory.
  const long = height * (width * CHANNELS[color] + 1),
    raw = inflateSync(Buffer.concat(parts), { maxOutputLength: long });
  if (raw.length !== long) throw new Error("a broken PNG");
  return { width, height, color, palette, clear, raw, lines: 0 };
}

// Undoes each line's filter in place, down to the last one that's needed, since a line is told by the one above it.
export function unfilter(png, stride, step, lines) {
  const { raw } = png;
  for (let y = png.lines; y < lines; png.lines = ++y) {
    const from = y * (stride + 1) + 1,
      kind = raw[from - 1],
      above = from - stride - 1;
    if (!kind) continue;
    if (kind > 4) throw new Error("a broken PNG");
    for (let i = 0; i < stride; i++) {
      const a = i >= step ? raw[from + i - step] : 0,
        b = y ? raw[above + i] : 0;
      let add = 0;
      if (kind === 1) add = a;
      else if (kind === 2) add = b;
      else if (kind === 3) add = (a + b) >> 1;
      else {
        const c = y && i >= step ? raw[above + i - step] : 0,
          p = b - c,
          q = a - c,
          pa = p < 0 ? -p : p,
          pb = q < 0 ? -q : q,
          pc = p + q < 0 ? -p - q : p + q;
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      raw[from + i] += add;
    }
  }
}

function written(width, height, pixels) {
  const lines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) pixels.copy(lines, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  const chunk = (kind, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length);
    out.write(kind, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = 6;
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(lines, { level: 3 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// `crop` is [left, top, wide, high] in a picture `of` pixels across, which the file can have another number of since, and `size`
// what comes out, each pixel blended from all it covers. `onWhite` puts it on a white page, as a browser shows a see-through
// one, and `paint(pixels, size)` can draw on it before it's saved.
export function cutPng(png, { crop: [left, top, wide, high], of, size: [across, down], onWhite = false, paint }) {
  const { width, height, color, palette, clear, raw } = png,
    step = CHANNELS[color],
    stride = width * step,
    ratio = width / of;
  // Where each pixel that comes out starts and ends in the file, at least one wide.
  const spans = (from, long, count, most) =>
    Array.from({ length: count }, (_, i) => {
      const start = Math.min(most - 1, Math.floor((from + (i * long) / count) * ratio)),
        end = Math.min(most, Math.round((from + ((i + 1) * long) / count) * ratio));
      return [start, Math.max(start + 1, end)];
    });
  const xs = spans(left, wide, across, width),
    ys = spans(top, high, down, height);
  unfilter(png, stride, step, ys.at(-1)[1]);
  const pixels = Buffer.alloc(across * down * 4);
  for (let y = 0, out = 0; y < down; y++)
    for (let x = 0; x < across; x++, out += 4) {
      let red = 0,
        green = 0,
        blue = 0,
        solid = 0;
      const [x1, x2] = xs[x],
        [y1, y2] = ys[y];
      for (let row = y1; row < y2; row++)
        for (let col = x1; col < x2; col++) {
          const at = row * (stride + 1) + 1 + col * step;
          let r = raw[at],
            g = r,
            b = r,
            a = 255;
          if (color === 3) {
            a = clear?.[r] ?? 255;
            b = palette[r * 3 + 2];
            g = palette[r * 3 + 1];
            r = palette[r * 3];
          } else if (step > 2) {
            g = raw[at + 1];
            b = raw[at + 2];
            if (step === 4) a = raw[at + 3];
          } else if (step === 2) a = raw[at + 1];
          red += r * a;
          green += g * a;
          blue += b * a;
          solid += a;
        }
      if (onWhite) {
        const all = (x2 - x1) * (y2 - y1),
          rest = 255 * all - solid;
        pixels[out] = Math.round((red / 255 + rest) / all);
        pixels[out + 1] = Math.round((green / 255 + rest) / all);
        pixels[out + 2] = Math.round((blue / 255 + rest) / all);
        pixels[out + 3] = 255;
        continue;
      }
      if (!solid) continue;
      pixels[out] = Math.round(red / solid);
      pixels[out + 1] = Math.round(green / solid);
      pixels[out + 2] = Math.round(blue / solid);
      pixels[out + 3] = Math.round(solid / ((x2 - x1) * (y2 - y1)));
    }
  paint?.(pixels, [across, down]);
  return written(across, down, pixels);
}
