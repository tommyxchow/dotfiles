// Makes a doc's video ready for Herdr, which draws only pictures: its first frame, and once it plays, many short animated ones.
//
//   node clip.mjs first <video> <folder>  puts the first frame there as `name`, and prints { name, seconds, width, height, sound }
//   node clip.mjs pieces <video> <base> [<stop> [<ms>]]
//                                         <base>.0.webp, <base>.1.webp and on, each PIECE frames and there as soon as it's whole, with
//                                         <base>.0.still.webp beside it for where that one ends, and prints { count } once all are there
//
// Either is done once for each version of a video, whose name has when it was saved in it.
//
// Short pieces, since Herdr opens every frame of an animated picture at once: ten seconds at this size would be a gigabyte.

import { execFile, spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { FPS, MOST_S, PIECE, TALL, WIDE } from "./clip-size.js";
import { idOf } from "./picture-id.mjs";

const run = promisify(execFile);
// An app opened from the Dock on a Mac doesn't look where Homebrew puts them. Its plain ffmpeg can't make a WebP, and `ffmpeg-full`, which
// can, is only in a folder of its own.
const PLACES = ["/opt/homebrew", "/usr/local"].flatMap((dir) => [`${dir}/opt/ffmpeg-full/bin`, `${dir}/bin`]);
const program = (name) => PLACES.map((dir) => `${dir}/${name}`).find((path) => existsSync(path)) ?? name;
// Only ever this file, and only as a video: ffmpeg goes by what's in it and not by its name, and a playlist called `x.mp4` would have it
// open any other file, `//host/share` too, which signs in to that host.
const ONLY_FILES = ["-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm"],
  LOOKS_MS = 8000, // For each look at a video. What it takes in all has to fit in what clip.js gives it.
  fit = `scale='min(${WIDE},iw)':'min(${TALL},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;

const read = (file) => readFile(file, "utf8").then(JSON.parse, () => null);
const save = async (file, bytes) => {
  const part = `${file}.${process.pid}.part`; // Two pages can ask for the same one at once.
  await writeFile(part, bytes);
  try {
    await rename(part, file);
  } catch (error) {
    await rm(part, { force: true });
    if (!existsSync(file)) throw error; // Else the other one that makes it was first.
  }
};
export async function first(from, folder) {
  const base = idOf(from, await stat(from)), // As a comment on it says which version it's on (close-up.mjs).
    to = join(folder, `${base}.jpg`),
    known = await read(join(folder, `${base}.json`));
  if (known && existsSync(to)) return known;
  return framed(from, folder, base, to).catch(() => plain(from, folder, base));
}
// With no ffmpeg here, or a video it can't read: a Mac's own thumbnail, or else a dark frame. It's not kept as known, so it's better once
// there is one, and with no length it opens in the computer's own player.
export async function plain(from, folder, base) {
  if (process.platform === "darwin")
    try {
      await run("/usr/bin/qlmanage", ["-t", "-s", "1920", "-o", folder, from], { timeout: LOOKS_MS });
      await rename(join(folder, `${basename(from)}.png`), join(folder, `${base}.png`));
      const head = await readFile(join(folder, `${base}.png`));
      return { name: `${base}.png`, seconds: null, width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
    } catch {
      /* The dark one, then. */
    }
  const [width, height] = [1280, 720];
  await save(
    join(folder, `${base}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#1c1b1a"/></svg>`,
  );
  return { name: `${base}.svg`, seconds: null, width, height };
}
// How large it is as it's shown, whether it has sound, and what the file says of how long it is.
export async function probed(from) {
  const { stdout } = await run(
      program("ffprobe"),
      [
        ...ONLY_FILES,
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,width,height:stream_side_data=rotation:format=duration",
        "-of",
        "json",
        "-i",
        `file:${from}`,
      ],
      { windowsHide: true, timeout: LOOKS_MS },
    ),
    { streams, format } = JSON.parse(stdout),
    video = streams.find((one) => one.codec_type === "video"),
    turned = (video.side_data_list ?? []).some(({ rotation }) => Math.abs(rotation) % 180 === 90),
    [width, height] = turned ? [video.height, video.width] : [video.width, video.height];
  return { width, height, sound: streams.some((one) => one.codec_type === "audio"), duration: Number(format.duration) };
}
async function framed(from, folder, base, to) {
  const { width, height, sound, duration } = await probed(from);
  const part = `${to}.${process.pid}.jpg`;
  await run(
    program("ffmpeg"),
    ["-v", "error", "-y", ...ONLY_FILES, "-i", `file:${from}`, "-frames:v", "1", "-q:v", "2", `file:${part}`],
    { windowsHide: true, timeout: LOOKS_MS },
  );
  await rename(part, to);
  const seconds = (await moves()) ? duration || (await counted(from)) : null,
    found = { name: `${base}.jpg`, seconds, width, height, sound };
  await save(join(folder, `${base}.json`), JSON.stringify(found));
  return found;
}

// The frames that show at some seconds of a video, as PNGs as large as it is: what comments on it are about (close-up.mjs). They're counted as
// the pieces count them, since a recording can have frames only where something moves, and taken in one go, since each go reads it from its
// start. Its last one is repeated for as long as it's asked for: sound can go on after the picture, and an unclosed file doesn't say how long it is.
const PNG = Buffer.from("\x89PNG\r\n\x1a\n", "latin1");
export async function framesAt(from, seconds) {
  const nth = (second) => Math.floor(second * FPS),
    asked = [...new Set(seconds.map(nth))].sort((a, b) => a - b),
    { stdout } = await run(
      program("ffmpeg"),
      [
        ...["-v", "error", ...ONLY_FILES, "-i", `file:${from}`],
        ...[
          "-vf",
          `fps=${FPS},tpad=stop=-1:stop_mode=clone,trim=end_frame=${asked.at(-1) + 1},select=${asked.map((n) => `eq(n\\,${n})`).join("+")}`,
        ],
        ...["-fps_mode", "passthrough", "-frames:v", `${asked.length}`],
        ...["-pix_fmt", "rgb24", "-c:v", "png", "-f", "image2pipe", "pipe:1"],
      ],
      { windowsHide: true, timeout: LOOKS_MS, encoding: "buffer", maxBuffer: 600 * 1024 * 1024 },
    ),
    all = [];
  for (let at = stdout.indexOf(PNG); at >= 0;) {
    const next = stdout.indexOf(PNG, at + 1);
    all.push(stdout.subarray(at, next < 0 ? undefined : next));
    at = next;
  }
  if (all.length < asked.length) throw new Error(`${all.length} frames of ${asked.length}`);
  return seconds.map((second) => all[asked.indexOf(nth(second))]);
}

// Whether the ffmpeg here can make what Herdr plays.
const moves = async () =>
  (await run(program("ffmpeg"), ["-hide_banner", "-h", "encoder=libwebp"], { windowsHide: true })).stdout.includes(
    "Encoder libwebp",
  );
// A recording that was never closed doesn't say how long it is, so that's when its last frame is. Null when it's too long to play here.
async function counted(from) {
  const what = [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-read_intervals",
      `%+${MOST_S + 1}`,
      "-show_entries",
      "packet=pts_time",
    ],
    { stdout } = await run(program("ffprobe"), [...ONLY_FILES, ...what, "-of", "csv=p=0", "-i", `file:${from}`], {
      windowsHide: true,
      timeout: LOOKS_MS,
    }),
    last = Math.max(
      0,
      ...stdout
        .split(/[\s,]+/)
        .map(Number)
        .filter(Boolean),
    );
  return last && last <= MOST_S ? last : null;
}

// ---- one animated picture out of many still ones

const u24 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
function chunk(name, ...parts) {
  const body = Buffer.concat(parts.map((part) => Buffer.from(part))),
    head = Buffer.alloc(8);
  head.write(name, "latin1");
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body, Buffer.alloc(body.length & 1)]);
}
const riff = (...chunks) => chunk("RIFF", "WEBP", ...chunks);
// The picture itself out of a WebP of one frame.
function drawn(still) {
  for (let at = 12; at < still.length;) {
    const name = still.toString("latin1", at, at + 4),
      end = at + 8 + still.readUInt32LE(at + 4);
    if (name === "VP8 " || name === "VP8L") return still.subarray(at, end + (end & 1));
    at = end + (end & 1);
  }
  throw new Error("a frame with no picture in it");
}
const HOLDS = 3_600_000; // The last frame stays until the next piece is there, or it'd start over whenever that's late.
export function animated(stills, width, height, ms) {
  const size = [...u24(width - 1), ...u24(height - 1)];
  return riff(
    chunk("VP8X", [2, 0, 0, 0], size),
    chunk("ANIM", [0, 0, 0, 0, 1, 0]),
    ...stills.map((still, i) =>
      chunk("ANMF", [0, 0, 0, 0, 0, 0], size, u24(i === stills.length - 1 ? HOLDS : ms), [2], drawn(still)),
    ),
  );
}
const sizeOf = (still) => {
  const picture = drawn(still);
  if (picture.toString("latin1", 0, 4) === "VP8 ")
    return [picture.readUInt16LE(14) & 0x3fff, picture.readUInt16LE(16) & 0x3fff];
  const bits = picture.readUInt32LE(9);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
};

// `stop` is a file the page puts there once nobody watches (clip.js). With `within` it ends after about that many milliseconds, with
// { count: null } while there's more to make, and the next run goes on from there.
export async function pieces(from, base, stop = "", within = Infinity) {
  const known = await read(`${base}.count.json`);
  if (known) return known;
  let count = 0;
  if (within < Infinity) while (existsSync(`${base}.${count}.webp`)) count++;
  const since = Date.now(),
    skips = (count * PIECE) / FPS;
  let isCut = false;
  const child = spawn(
    program("ffmpeg"),
    [
      ...[
        "-v",
        "error",
        ...ONLY_FILES,
        "-ss",
        `${skips}`,
        "-t",
        `${MOST_S - skips}`,
        "-i",
        `file:${from}`,
        "-an",
        "-vf",
        `fps=${FPS},${fit}`,
      ],
      ...["-c:v", "libwebp", "-quality", "80", "-compression_level", "1", "-f", "image2pipe", "pipe:1"],
    ],
    { windowsHide: true, stdio: ["ignore", "pipe", "inherit"] },
  );
  const over = new Promise((done, fail) => child.on("error", fail).on("close", done));
  over.catch(() => {}); // It's waited for once there's nothing more to read.
  let had = Buffer.alloc(0),
    stills = [];
  const put = async () => {
    const [width, height] = sizeOf(stills[0]);
    // One that's there already is the same, and Herdr may have it open, which on Windows it couldn't be replaced under.
    if (!existsSync(`${base}.${count}.webp`)) {
      await save(`${base}.${count}.still.webp`, stills.at(-1));
      await save(`${base}.${count}.webp`, animated(stills, width, height, Math.round(1000 / FPS)));
    }
    count++;
    stills = [];
    if (!existsSync(stop)) {
      if (Date.now() - since < within) return;
      isCut = true;
      child.kill();
      return;
    }
    child.kill();
    throw new Error("nobody watches it any more");
  };
  for await (const more of child.stdout) {
    had = Buffer.concat([had, more]);
    while (had.length >= 8) {
      const size = 8 + had.readUInt32LE(4);
      if (had.length < size) break;
      stills.push(Buffer.from(had.subarray(0, size)));
      had = had.subarray(size);
      if (stills.length === PIECE) await put();
      if (isCut) return { count: null };
    }
  }
  if (stills.length) await put();
  const code = await over;
  if (code || !count) throw new Error(`ffmpeg ended with ${code} after ${count} pieces`);
  await save(`${base}.count.json`, JSON.stringify({ count }));
  return { count };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [what, from, to, stop, within] = process.argv.slice(2);
  try {
    console.log(JSON.stringify(await { first, pieces }[what](from, to, stop, within ? Number(within) : undefined)));
  } catch (e) {
    console.error(`clip.mjs: ${e?.message ?? e}`);
    process.exitCode = 1;
  }
}
