// What a pin on a picture says to the session that gets it: a close-up of the spot with a ring around it, and the panel
// and the mark it's by, when picture.mjs drew the picture. The page runs it as it sends (pins.js), and the picture is only read.
//
//   node close-up.mjs '{"folder": "<where close-ups go>", "pins": [{ "id", "files": [...], "x", "y", "of": [w, h] }]}'
//
// `files` is the picture as it was on screen when the pin was put there, then the picture's own file. The first that's
// still there is what's cut. It prints { [id]: { closeUp, panel, mark } }. A pin whose files are both gone is
// left out, and one that couldn't be cut has no `closeUp`.

import { mkdir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const WAITS_MS = 14_000; // For the browser. The page waits a little longer than this for all of it (pins.js), so the names get there without the close-ups.
const KEPT_MS = 30 * 86_400_000; // A close-up is for the session that gets it, and nobody reads one again after a month.
// How much of the picture a close-up shows: about a third of it across, so what's around the spot says where it is, but
// never so little that one button fills it, or so much that its words get small.
const PART = 0.35,
  LEAST = 480,
  MOST = 900,
  SHAPE = 2 / 3;

export function cropAt({ x, y }, [width, height]) {
  const wide = Math.round(Math.min(width, Math.max(LEAST, Math.min(MOST, width * PART)))),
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

async function clearOld(folder) {
  for (const name of await readdir(folder)) {
    if (!name.endsWith(".png")) continue;
    const file = join(folder, name),
      { mtimeMs = Date.now() } = await stat(file).catch(() => ({}));
    if (Date.now() - mtimeMs > KEPT_MS) await unlink(file).catch(() => {});
  }
}

const RING = "#ff4713"; // An orange no theme here uses, and not the violet of a mark in a mock-up. The white beside it shows on a dark picture and an orange one.
const kindOf = (file) => file.split(".").at(-1).toLowerCase().replace("jpg", "jpeg");
function pageOf({ x, y, of: [wide] }, [left, top], bytes, kind) {
  const at = `position:absolute;left:${x - left}px;top:${y - top}px;transform:translate(-50%,-50%);border-radius:50%;box-sizing:border-box`;
  return `<body style="margin:0;overflow:hidden"><img src="data:image/${kind};base64,${bytes.toString("base64")}" style="position:absolute;left:${-left}px;top:${-top}px;width:${wide}px;max-width:none;image-orientation:none">
<div style="${at};width:72px;height:72px;border:4px solid ${RING};box-shadow:0 0 0 2px #fff,inset 0 0 0 2px #fff"></div><div style="${at};width:6px;height:6px;background:${RING};box-shadow:0 0 0 1.5px #fff"></div>`;
}

// `launch` opens the browser that cuts them. Without one the spots still go, in words alone.
export async function closeUps({ folder, pins }, launch, waits = WAITS_MS) {
  const found = {},
    cuts = [],
    say = (what, e) => console.error(`close-up.mjs: ${what}: ${e?.message ?? e}`);
  for (const pin of pins) {
    const all = await Promise.all(pin.files.map((file) => readFile(file).catch(() => null))),
      at = all.findIndex(Boolean),
      bytes = all[at];
    if (!bytes) continue;
    // One drawn again at another size since has its boxes in that size. Only a PNG has a note, and its width comes first in it.
    const note = noteIn(bytes),
      scale = note ? bytes.readUInt32BE(16) / pin.of[0] : 1;
    found[pin.id] = nearest(note, { x: pin.x * scale, y: pin.y * scale });
    cuts.push({ pin, bytes, kind: kindOf(pin.files[at]) });
  }
  if (!cuts.length) return found;
  let browser = null,
    late = null;
  const cut = async () => {
    await mkdir(folder, { recursive: true });
    await clearOld(folder);
    browser = await launch({ width: MOST, height: MOST, waits: waits - 2000 });
    const { cdp } = await browser.newPage();
    for (const { pin, bytes, kind } of cuts) {
      const crop = cropAt(pin, pin.of),
        [, , width, height] = crop,
        file = join(folder, `${pin.id}.png`);
      try {
        await cdp.evaluate(
          `document.documentElement.innerHTML = ${JSON.stringify(pageOf(pin, crop, bytes, kind))}; document.images[0].decode()`,
          30000,
        );
        await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
        const { data } = await cdp.send("Page.captureScreenshot", { format: "png" }, 30000);
        await writeFile(file, Buffer.from(data, "base64"));
        found[pin.id].closeUp = file.replaceAll("\\", "/");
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
        late = setTimeout(() => fail(new Error("the browser took too long")), waits);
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
  // It ends here even while a browser that never came up is still being waited for.
  process.stdout.write(`${JSON.stringify(await closeUps(JSON.parse(process.argv[2]), launch))}\n`, () =>
    process.exit(),
  );
}
