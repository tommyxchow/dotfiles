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
import { inflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

export const QUIET_MS = 300;
// The share of the frame that may change and still count as quiet, so a 2x
// screen's frames get four times the pixels: 1500 of a 1920 by 1080 frame. A
// working agent's spinner changes about 70 pixels at a step there, and a
// hovered line or an opened panel changes thousands.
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
  const stride = width * channels,
    out = Buffer.alloc(width * height * 4, 255);
  let prev = Buffer.alloc(stride),
    row = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)],
      line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? row[x - channels] : 0,
        up = prev[x],
        upLeft = x >= channels ? prev[x - channels] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft,
          pa = Math.abs(p - left),
          pb = Math.abs(p - up),
          pc = Math.abs(p - upLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      row[x] = (line[x] + predictor) & 255;
    }
    for (let x = 0; x < width; x++) row.copy(out, (y * width + x) * 4, x * channels, x * channels + channels);
    [prev, row] = [row, prev];
  }
  return { width, height, data: out };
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
