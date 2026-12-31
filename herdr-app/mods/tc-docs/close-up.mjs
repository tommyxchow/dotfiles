// What a pin or an area on a picture says to the session that gets it: a close-up of it with an orange line around it, and the
// panel and the marks there, when picture.mjs drew the picture. The page runs it as it sends (pins.js), and the picture is only read.
//
//   node close-up.mjs '{"folder": "<where close-ups go>", "pins": [{ "id", "files": [...], "x", "y", "of": [w, h] }]}'
//
// An area has "area", [x1, y1, x2, y2], and "shape", "box" or "circle", in place of x and y. With "ink", the marker's strokes (ink.js), those
// are drawn on it in red, as they were on screen, in place of the orange line. What it's asked can also be in a file, which it deletes.
//
// One on a video has "second", when the frame it's on is, and that frame is taken out of the video itself.
//
// `files` is the picture as it was on screen when the pin was put there, then the picture's own file. The first that's
// still there is what's cut. It prints { [id]: { closeUp, panel, mark } }, and for
// an area { closeUp, crop, size, panels, marks, mark }: the part of the picture that's in the close-up, how big it came out, and
// what's marked in the area, or the nearest mark when nothing is. A pin asked with "changed", when the two files aren't the same, comes back
// with it false where they're one picture all the same. A pin whose files are both gone is
// left out, and one that couldn't be cut has no `closeUp`. When the first is the page's own copy, whose name begins with which version of the
// picture it's of, `changed` says whether that's still the one, and while it is the picture itself is cut.

import { mkdir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { framesAt } from "./clip.mjs";
import { curveOf, pointsOf } from "./ink.js";
import { idNow } from "./picture-id.mjs";
import { cutPng, isSamePicture, openPng, tooBig } from "./png.mjs";

const WAITS_MS = 14_000; // For the browser. The page waits a little longer than this for all of it (pins.js), so the names get there without the close-ups.
const KEPT_MS = 30 * 86_400_000; // A close-up is for the session that gets it, and nobody reads one again after a month.
// How much of the picture a close-up shows: about a third of it across, so what's around the spot says where it is, but
// never so little that one button fills it, or so much that its words get small.
const PART = 0.35,
  LEAST = 480,
  MOST = 900,
  SHAPE = 2 / 3;
const aroundOf = (width) => Math.round(Math.max(LEAST, Math.min(MOST, width * PART)));

// An area's shows all of it with a little room around it, and a small one has as much around it as a spot. Past MOST_SEEN a session would get it shrunk, so it's cut that small here.
const ROOM = 0.1,
  ROOM_LEAST = 24,
  MOST_SEEN = 1568;
// How much smaller, by the two limits comment-store.js goes by: the longer side, and as many tiles of 28 px.
export function scaleOf(wide, high) {
  let scale = Math.min(1, MOST_SEEN / Math.max(wide, high));
  const tiles = (long) => Math.ceil(Math.round(long * scale) / 28);
  while (tiles(wide) * tiles(high) > MOST_SEEN) scale *= 0.99;
  return scale;
}
export function cropOf([x1, y1, x2, y2], [width, height]) {
  const room = Math.max(ROOM_LEAST, Math.round(Math.max(x2 - x1, y2 - y1) * ROOM));
  const side = (from, to, least, all) => {
    const long = Math.min(all, Math.max(least, to - from + 2 * room));
    return [Math.round(Math.max(0, Math.min(all - long, (from + to - long) / 2))), long];
  };
  const least = aroundOf(width),
    [left, wide] = side(x1, x2, least, width),
    [top, high] = side(y1, y2, Math.round(least * SHAPE), height);
  return [left, top, wide, high];
}

export function cropAt({ x, y }, [width, height]) {
  const wide = Math.min(width, aroundOf(width)),
    high = Math.min(height, Math.round(wide * SHAPE));
  const from = (at, room, all) => Math.round(Math.max(0, Math.min(all - room, at - room / 2)));
  return [from(x, wide, width), from(y, high, height), wide, high];
}

// The note picture.mjs leaves in a picture it drew: { panels: [{ cap, box }], marks: [{ n, says, box }] }, each box in the
// picture's own pixels. A panel's only mark shows no number, so its `n` is empty and `says` names it. Null in any other. It's in an iTXt chunk named "herdr", ahead of the picture itself.
export function noteIn(bytes) {
  if (bytes.length < 8 || bytes.readUInt32BE(0) !== 0x89504e47) return null;
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(at),
      kind = bytes.toString("latin1", at + 4, at + 8),
      data = bytes.subarray(at + 8, at + 8 + length);
    if (kind === "IDAT") return null;
    if (kind === "iTXt" && data.toString("latin1", 0, 6) === "herdr\0")
      try {
        return JSON.parse(data.toString("utf8", 10));
      } catch {
        return null;
      }
    at += 12 + length;
  }
  return null;
}

// How far a spot is from a box, 0 inside it.
const off = ({ x, y }, [left, top, wide, high]) =>
  Math.hypot(Math.max(left - x, 0, x - left - wide), Math.max(top - y, 0, y - top - high));
// The panel a spot is in, and that panel's nearest mark, with whether the spot is inside its ring. Of two rings around it, the smaller one.
export function nearest(note, spot) {
  const panel = note?.panels?.find(({ box }) => off(spot, box) === 0);
  if (!panel) return {};
  const inPanel = ({ box: [x, y, w, h] }) => off({ x: x + w / 2, y: y + h / 2 }, panel.box) === 0,
    size = ({ box }) => box[2] * box[3];
  const [mark] = note.marks.filter(inPanel).sort((a, b) => off(spot, a.box) - off(spot, b.box) || size(a) - size(b));
  return {
    ...(panel.cap && { panel: panel.cap }),
    ...(mark && { mark: { n: mark.n, says: mark.says, inside: off(spot, mark.box) === 0 } }),
  };
}

// The panels an area is in, and the marks in it: any it takes in half of, or that holds half of it. With none, the nearest to its middle.
export function inArea(note, [x1, y1, x2, y2]) {
  if (!note) return {};
  const shared = ([x, y, w, h]) =>
      Math.max(0, Math.min(x2, x + w) - Math.max(x1, x)) * Math.max(0, Math.min(y2, y + h) - Math.max(y1, y)),
    own = (x2 - x1) * (y2 - y1);
  const half = ({ box }) => shared(box) >= Math.min(own, box[2] * box[3]) / 2;
  const panels = (note.panels ?? []).filter((one) => one.cap && half(one)).map(({ cap }) => cap),
    marks = (note.marks ?? []).filter(half).map(({ n, says }) => ({ n, says }));
  const { mark } = marks.length ? {} : nearest(note, { x: (x1 + x2) / 2, y: (y1 + y2) / 2 });
  return { panels, marks, ...(mark && { mark: { ...mark, inside: false } }) };
}

async function clearOld(folder) {
  for (const name of await readdir(folder)) {
    if (!name.endsWith(".png")) continue;
    const file = join(folder, name),
      { mtimeMs = Date.now() } = await stat(file).catch(() => ({}));
    if (Date.now() - mtimeMs > KEPT_MS) await unlink(file).catch(() => {});
  }
}

const RING = "#ff4713"; // An orange no theme here uses, and not the violet of a mark in a mock-up. The white beside it shows on a dark picture and an orange one.
// Where the line around an area goes on its crop: around it, so nothing in it is covered, but for a side where the picture ends.
const edges = (area, [left, top, across, down], scale) =>
  area.map((at, i) => {
    const from = i % 2 ? top : left,
      out = (at - from) * scale + (i < 2 ? -6 : 6);
    return Math.max(0, Math.min((i % 2 ? down : across) * scale, out));
  });
const kindOf = (file) => file.split(".").at(-1).toLowerCase().replace("jpg", "jpeg");
// The ink on a crop, as curves of [x, y, r], never so thin that a session can't see it.
const INK = "#f0262e",
  INK_LEAST = 2;
const inkOn = (ink, [left, top], scale) =>
  ink.map((stroke) =>
    curveOf(
      pointsOf(stroke).map(([x, y, r]) => [(x - left) * scale, (y - top) * scale, Math.max(INK_LEAST, r * scale)]),
      0.1,
    ),
  );
function pageOf({ x, y, area, shape, ink, of: [wide] }, [left, top, across, down], bytes, kind, scale = 1) {
  const shown = `<body style="margin:0;overflow:hidden"><img src="data:image/${kind};base64,${bytes.toString("base64")}" style="position:absolute;left:${-left * scale}px;top:${-top * scale}px;width:${wide * scale}px;max-width:none;image-orientation:none">`;
  if (ink) {
    const lines = inkOn(ink, [left, top], scale);
    const drawn = (color, more) =>
      lines
        .flatMap((line) =>
          line.map(([x, y, r], i) => {
            const [toX, toY] = line[i + 1] ?? [x, y];
            return `<path d="M${x} ${y}L${toX} ${toY}" stroke="${color}" stroke-width="${2 * (r + more)}"/>`;
          }),
        )
        .join("");
    return `${shown}<svg width="${across * scale}" height="${down * scale}" style="position:absolute;left:0;top:0" stroke-linecap="round">${drawn("#fff", 2)}${drawn(INK, 0)}</svg>`;
  }
  if (area) {
    const [x1, y1, x2, y2] = edges(area, [left, top, across, down], scale);
    return `${shown}<div style="position:absolute;box-sizing:border-box;left:${x1}px;top:${y1}px;width:${x2 - x1}px;height:${y2 - y1}px;border:4px solid ${RING};border-radius:${shape === "circle" ? "50%" : "6px"};box-shadow:0 0 0 2px #fff,inset 0 0 0 2px #fff"></div>`;
  }
  const at = `position:absolute;left:${x - left}px;top:${y - top}px;transform:translate(-50%,-50%);border-radius:50%;box-sizing:border-box`;
  return `${shown}
<div style="${at};width:72px;height:72px;border:4px solid ${RING};box-shadow:0 0 0 2px #fff,inset 0 0 0 2px #fff"></div><div style="${at};width:6px;height:6px;background:${RING};box-shadow:0 0 0 1.5px #fff"></div>`;
}

// The same line drawn on a crop's own pixels: `far` is how far a pixel is outside the shape's edge, below 0 within it.
const rgb = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)),
  ORANGE = rgb(RING),
  WHITE = [255, 255, 255];
function draws(pixels, [across, down], far, layers) {
  const upTo = (d, edge) => Math.max(0, Math.min(1, edge - d + 0.5));
  for (let y = 0, at = 0; y < down; y++)
    for (let x = 0; x < across; x++, at += 4) {
      const d = far(x + 0.5, y + 0.5);
      if (d > 3) continue;
      for (const [color, from, to] of layers) {
        const much = upTo(d, to) - upTo(d, from);
        if (much <= 0) continue;
        for (let i = 0; i < 3; i++) pixels[at + i] = Math.round(pixels[at + i] * (1 - much) + color[i] * much);
        pixels[at + 3] = Math.max(pixels[at + 3], Math.round(255 * much));
      }
    }
}
const LINE = [
  [WHITE, -6, 2],
  [ORANGE, -4, 0],
];
// How far each pixel is outside the ink. Only those around each piece of it are looked at, since a crop has half a million.
function outside(lines, [across, down]) {
  const far = new Float32Array(across * down).fill(Infinity),
    FAR = 4;
  for (const line of lines)
    line.forEach(([x1, y1, r1], i) => {
      const [x2, y2, r2] = line[i + 1] ?? line[i],
        [dx, dy] = [x2 - x1, y2 - y1],
        long = dx * dx + dy * dy,
        out = Math.max(r1, r2) + FAR;
      const from = (a, b) => Math.max(0, Math.floor(Math.min(a, b) - out)),
        to = (a, b, most) => Math.min(most, Math.ceil(Math.max(a, b) + out));
      for (let y = from(y1, y2); y < to(y1, y2, down); y++)
        for (let x = from(x1, x2); x < to(x1, x2, across); x++) {
          const [px, py] = [x + 0.5 - x1, y + 0.5 - y1],
            part = long ? Math.max(0, Math.min(1, (px * dx + py * dy) / long)) : 0,
            d = Math.hypot(px - part * dx, py - part * dy) - (r1 + (r2 - r1) * part);
          if (d < far[y * across + x]) far[y * across + x] = d;
        }
    });
  return (x, y) => far[Math.floor(y) * across + Math.floor(x)];
}
const lineOn =
  ({ x, y, area, shape, ink }, [left, top, across, down], scale) =>
  (pixels, size) => {
    if (ink) {
      draws(pixels, size, outside(inkOn(ink, [left, top], scale), size), [
        [WHITE, -Infinity, 2],
        [rgb(INK), -Infinity, 0],
      ]);
      return;
    }
    if (!area) {
      const from = (px, py) => Math.hypot(px - (x - left), py - (y - top));
      draws(pixels, size, (px, py) => from(px, py) - 36, LINE);
      draws(pixels, size, (px, py) => from(px, py) - 3, [
        [WHITE, -Infinity, 1.5],
        [ORANGE, -Infinity, 0],
      ]);
      return;
    }
    const [x1, y1, x2, y2] = edges(area, [left, top, across, down], scale),
      [wide, high] = [(x2 - x1) / 2, (y2 - y1) / 2],
      [midX, midY] = [x1 + wide, y1 + high];
    draws(
      pixels,
      size,
      shape === "circle"
        ? (px, py) => {
            const [u, v] = [(px - midX) / wide, (py - midY) / high],
              k = Math.hypot(u, v);
            return k ? (k * (k - 1)) / Math.hypot(u / wide, v / high) : -Math.min(wide, high);
          }
        : (px, py) => {
            const [u, v] = [Math.abs(px - midX) - wide + 6, Math.abs(py - midY) - high + 6];
            return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - 6;
          },
      LINE,
    );
  };

// A PNG is cut here, which takes well under a second. `launch` opens the browser that cuts any other. Without one the spots still go, in words alone.
export async function closeUps({ folder, pins }, launch, waits = WAITS_MS) {
  const end = Date.now() + waits,
    found = {},
    cuts = [],
    say = (what, e) => console.error(`close-up.mjs: ${what}: ${e?.message ?? e}`);
  const files = new Map(), // A picture with ten pins is read once.
    read = (file) =>
      files.get(file) ??
      files
        .set(
          file,
          readFile(file).catch(() => null),
        )
        .get(file);
  // The picture's light copy is it too, where the page says it has one (`light`), since that's what was on screen in a light theme.
  const same = new Map(),
    isSame = ({ files: [seen, file], light }) => {
      const both = `${seen}|${file}`;
      if (!same.has(both)) same.set(both, compare(seen, light ? [file, file.replace(/\.png$/i, "-light$&")] : [file]));
      return same.get(both);
    },
    compare = async (seen, may) => {
      const [was, ...now] = await Promise.all([seen, ...may].map(read));
      return Boolean(was) && now.some((bytes) => bytes && isSamePicture(was, bytes));
    };
  const versions = new Map(),
    versionOf = (file) => versions.get(file) ?? versions.set(file, idNow(file)).get(file);
  // Each video's frames are taken in one go, and all videos at once, so a slow one costs the other pins nothing.
  const frames = new Map();
  for (const { second, files } of pins)
    if (second !== undefined) frames.set(files[1], [...(frames.get(files[1]) ?? []), second]);
  for (const [file, seconds] of frames) {
    const taken = framesAt(file, seconds).catch((e) => void say(file, e));
    frames.set(file, async (second) => (await taken)?.[seconds.indexOf(second)] ?? null);
  }
  for (const asked of pins) {
    const pin = { ...asked },
      [seen, file] = pin.files,
      version = /^([0-9a-f]{16})[-.]/.exec(basename(seen))?.[1];
    let changed;
    if (version && file) {
      // It has a light copy too, which is what was on screen in a light theme.
      const both = [file, file.replace(/\.png$/i, "-light$&")],
        now = both[(await Promise.all(both.map(versionOf))).indexOf(version)];
      changed = !now;
      if (now) pin.files = [now];
    }
    const isFrame = pin.second !== undefined;
    if (isFrame) pin.files = changed ? [] : [file]; // The page's own copy is only of the first one.
    const all = await Promise.all(pin.files.map((one) => (isFrame ? frames.get(one)(pin.second) : read(one)))),
      at = all.findIndex(Boolean),
      bytes = all[at];
    if (!bytes) {
      if (changed) found[pin.id] = { changed };
      continue;
    }
    // One drawn again at another size since has its boxes in that size. Only a PNG has a note, and its width comes first in it.
    const note = noteIn(bytes),
      scale = note ? bytes.readUInt32BE(16) / pin.of[0] : 1;
    found[pin.id] = pin.area
      ? inArea(
          note,
          pin.area.map((at) => at * scale),
        )
      : nearest(note, { x: pin.x * scale, y: pin.y * scale });
    if (changed !== undefined) found[pin.id].changed = changed;
    else if (pin.changed && (await isSame(pin))) found[pin.id].changed = false;
    cuts.push({ pin, bytes, kind: isFrame ? "png" : kindOf(pin.files[at]) });
  }
  if (!cuts.length) return found;
  let browser = null,
    late = null;
  for (const one of cuts) {
    one.crop = one.pin.area ? cropOf(one.pin.area, one.pin.of) : cropAt(one.pin, one.pin.of);
    one.scale = scaleOf(one.crop[2], one.crop[3]);
    one.size = one.crop.slice(2).map((long) => Math.round(long * one.scale));
  }
  const save = async ({ pin, crop, size }, bytes) => {
    const file = join(folder, `${pin.id}.png`);
    await writeFile(file, bytes);
    Object.assign(
      found[pin.id],
      { closeUp: file.replaceAll("\\", "/") },
      pin.area && { crop: [crop[0], crop[1], crop[0] + crop[2], crop[1] + crop[3]], size },
    );
  };
  const cut = async () => {
    await mkdir(folder, { recursive: true });
    await clearOld(folder);
    const left = [];
    let png = null, // Only the last one is kept open, since a big one takes 200 MB.
      from = null;
    for (const one of cuts) {
      const { pin, bytes, crop, size, scale } = one;
      if (tooBig(bytes)) {
        say(pin.files[0], "too big to cut");
        continue;
      }
      try {
        if (from !== bytes) [png, from] = [null, bytes];
        png ??= openPng(bytes);
        await save(one, cutPng(png, { crop, of: pin.of[0], size, onWhite: true, paint: lineOn(pin, crop, scale) }));
      } catch {
        left.push(one); // A JPEG, or a kind of PNG it doesn't read.
      }
    }
    png = null;
    if (!left.length) return;
    browser = await launch({ width: MOST, height: MOST, waits: Math.max(0, end - Date.now() - 2000) });
    const { cdp } = await browser.newPage();
    for (const one of left) {
      const { pin, bytes, kind, crop, scale, size } = one,
        [width, height] = size;
      try {
        await cdp.evaluate(
          `document.documentElement.innerHTML = ${JSON.stringify(pageOf(pin, crop, bytes, kind, scale))}; document.images[0].decode()`,
          30000,
        );
        await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
        const { data } = await cdp.send("Page.captureScreenshot", { format: "png" }, 30000);
        await save(one, Buffer.from(data, "base64"));
      } catch (e) {
        say(pin.files[0], e);
      }
    }
    cdp.close();
  };
  try {
    await Promise.race([
      cut(),
      new Promise((_, fail) => {
        late = setTimeout(() => fail(new Error("the browser took too long")), end - Date.now());
      }),
    ]);
  } catch (e) {
    say("no close-ups", e);
  } finally {
    clearTimeout(late);
    await browser?.close();
  }
  return found;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url))) {
  const launch = async (size) =>
    (await import(pathToFileURL(join(homedir(), ".claude/skills/uat/walk.mjs")).href)).launchChrome(size);
  const asked = process.argv[2],
    inFile = !asked.startsWith("{"),
    asks = inFile ? await readFile(asked, "utf8") : asked;
  if (inFile) await unlink(asked).catch(() => {});
  // It ends here even while a browser that never came up is still being waited for.
  process.stdout.write(`${JSON.stringify(await closeUps(JSON.parse(asks), launch))}\n`, () => process.exit());
}
