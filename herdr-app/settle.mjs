// Saves a Herdr window frame once it has stopped changing. try.sh's `shot` runs it.
//
//   node herdr-app/settle.mjs <out.png> [seconds]
//
// HERDR_APP_HOME picks the window. Herdr has no "frame drawn" signal, so this
// shoots back to back and keeps the frame once nothing bigger than a working
// agent's ring has changed for QUIET_MS. The rings in the sidebar never stop
// while an agent works, and the session taking the shot is one, so a frame
// that must repeat exactly would never come.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

export const QUIET_MS = 300;
// The share of the frame that may change and still count as quiet, so a 2x
// screen's frames get four times the pixels: 1500 of a 1920 by 1080 frame. A
// working agent's ring changes about 150 to 250 pixels there, and a hovered
// line or an opened panel changes thousands.
export const TOLERANCE = 1500 / (1920 * 1080);

// The 8-bit RGB and RGBA PNGs `herdr-app shot` writes, as RGBA pixels.
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let pos = 8,
    width = 0,
    height = 0,
    channels = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos),
      type = buf.toString("ascii", pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const depth = body[8],
        color = body[9],
        interlace = body[12];
      if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6)) {
        throw new Error(`unsupported PNG: depth ${depth}, color type ${color}, interlace ${interlace}`);
      }
      channels = color === 6 ? 4 : 3;
    } else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  // Unfiltered in place, a loop for each filter, since a 4K frame has 33 million bytes.
  const stride = width * channels,
    out = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++) {
    const at = y * (stride + 1) + 1,
      end = at + stride,
      over = at - stride - 1,
      filter = raw[at - 1];
    if (filter === 1) for (let i = at + channels; i < end; i++) raw[i] += raw[i - channels];
    else if (filter === 2 && y) for (let i = at, up = over; i < end; i++, up++) raw[i] += raw[up];
    else if (filter === 3)
      for (let i = at, up = over; i < end; i++, up++)
        raw[i] += ((i < at + channels ? 0 : raw[i - channels]) + (y ? raw[up] : 0)) >> 1;
    else if (filter === 4)
      for (let i = at, up = over; i < end; i++, up++) {
        const a = i < at + channels ? 0 : raw[i - channels],
          b = y ? raw[up] : 0,
          c = i < at + channels || !y ? 0 : raw[up - channels],
          pa = Math.abs(b - c),
          pb = Math.abs(a - c),
          pc = Math.abs(a + b - 2 * c);
        raw[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
    let to = y * width * 4;
    if (channels === 4) raw.copy(out, to, at, end);
    else
      for (let i = at; i < end; i += 3, to += 4) {
        out[to] = raw[i];
        out[to + 1] = raw[i + 1];
        out[to + 2] = raw[i + 2];
      }
  }
  return { width, height, data: out };
}
// RGBA pixels as a PNG without the see-through part.
export function encodePng({ width, height, data }) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0, to = 0; y < height; y++) {
    raw[to++] = 2; // Each line as what differs from the one above, which on a screen is mostly nothing.
    for (let x = 0, at = y * width * 4; x < width; x++, at += 4)
      for (let c = 0; c < 3; c++) raw[to++] = data[at + c] - (y ? data[at + c - width * 4] : 0);
  }
  const chunk = (type, body) => {
    const named = Buffer.concat([Buffer.from(type, "ascii"), body]),
      out = Buffer.alloc(named.length + 8);
    out.writeUInt32BE(body.length, 0);
    named.copy(out, 4);
    out.writeUInt32BE(crc32(named), named.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw, { level: 3 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// How many pixels differ between two frames; a resized window counts as all of them.
export function changedPixels(a, b) {
  if (a.width !== b.width || a.height !== b.height) return Math.max(a.width * a.height, b.width * b.height);
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) changed++;
  }
  return changed;
}

// Shoots until the frame has been quiet for quietMs, or timeoutMs runs out.
// shoot() returns a PNG buffer and now() milliseconds, so a test can fake both.
export function settle({ shoot, now, quietMs = QUIET_MS, timeoutMs = 10000, tolerance = TOLERANCE }) {
  const start = now();
  let png = shoot(),
    frame = decodePng(png),
    quietSince = start;
  for (;;) {
    const nextPng = shoot(),
      next = decodePng(nextPng),
      t = now();
    if (changedPixels(frame, next) > tolerance * next.width * next.height) quietSince = t;
    png = nextPng;
    frame = next;
    if (t - quietSince >= quietMs) return { png, settled: true, waited: t - start };
    if (t - start >= timeoutMs) return { png, settled: false, waited: t - start };
  }
}

function main([out, seconds = "10"]) {
  if (!out) {
    console.error("usage: node settle.mjs <out.png> [seconds]");
    process.exit(2);
  }
  const app = process.env.HERDR_APP || "herdr-app";
  const dir = mkdtempSync(join(tmpdir(), "herdr-settle-")),
    file = join(dir, "frame.png");
  try {
    const shoot = () => {
      execFileSync(app, ["shot", file], { stdio: ["ignore", "ignore", "inherit"] });
      return readFileSync(file);
    };
    const { png, settled, waited } = settle({ shoot, now: () => Date.now(), timeoutMs: Number(seconds) * 1000 });
    writeFileSync(out, png);
    if (!settled) {
      console.error(`settle.mjs: the frame kept changing for ${seconds}s; saved the last one to ${out}`);
      process.exitCode = 1;
    } else console.log(`${out} (settled after ${waited}ms)`);
  } catch (error) {
    console.error(`settle.mjs: no frame from the window (${error.message.split("\n")[0]}); run try.sh wait first`);
    process.exitCode = 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  main(process.argv.slice(2));
