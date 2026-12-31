// Makes a doc's pictures ready for Herdr, which draws only what's in its own folder, and can neither read the start of a file nor write one
// over 8 MB. So this reads how large each picture is from its first bytes, and makes a copy of each as wide as the page draws it, which stays
// there for the next time.
//
//   node doc-pictures.mjs <ask.json>           { folder, room, pictures, within }: the pictures in the order they're needed, and how wide the
//                                              page draws one at most. With `sizes` it only says how large each is, and makes nothing
//                                              `scales` has how many pixels each of a picture's own needs, for one that's shown in part and so larger than the page
//                                              `fine` is for a test of another screen than this computer's
//   node doc-pictures.mjs copy <from> <to>     one whole file, for one that Herdr can't write itself. A * in its name becomes what's in it
//   node doc-pictures.mjs tidy <folder> <known.json>
//
// The answer is in <ask.json>.0: { seen: [{ path, id, size, … }], left, over }. It's written once the sizes are known, about a fifth of a second
// in, and again as copies are made, as .1, .2 and on, so the page needn't wait for the last one: Windows lets nobody replace a file while it's
// read. A copy's name has when its picture was saved in it.

import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, existsSync, realpathSync } from "node:fs";
import { copyFile, link, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { cpus } from "node:os";
import { basename, extname, join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { first, probed } from "./clip.mjs";
import { idOf } from "./picture-id.mjs";
import { copyWidth, doesFor, needsCopy, smallName, smallSize } from "./picture-size.js";
import { imageSize, isLightCopy, isVideo } from "./shared/markdown.js";

const run = promisify(execFile),
  HEAD = 64 << 10,
  // A JPEG can have its color profile or a small picture of itself before its size.
  MORE = 4 << 20,
  WITHIN_MS = 15_000, // Then it leaves the rest for the next ask, which can have another order by then.
  // Herdr draws these, but nothing here makes them smaller: a drawing has no pixels, and a GIF can move.
  AS_IT_IS = /\.(?:svg|gif|webp)$/i;

const saveAs = async (to, bytes) => {
  const part = `${to}.${process.pid}.part`;
  await writeFile(part, bytes);
  await rename(part, to);
};
// The same file under another name moves no bytes. On another drive it can't be.
async function linked(from, to) {
  if (existsSync(to)) return;
  const part = `${to}.${process.pid}.part`;
  try {
    await link(from, part);
  } catch {
    await copyFile(from, part);
  }
  await rename(part, to);
}
// Whether a copy loses nothing you'd see as a JPEG, which is a tenth as large and read as much faster. A PNG is one too when nothing in it can be
// seen through and it takes this many bytes for each pixel: a screenshot, whose letters have to stay sharp, takes a fraction of that.
const PHOTO = 0.8;
const isPhoto = (head, size, long) =>
  head[0] === 0xff ||
  (head[1] === 0x50 && head[25] === 2 && Boolean(size) && long / (size.width * size.height) > PHOTO);
async function startOf(path) {
  const file = await open(path, "r");
  try {
    const { mtimeMs, size: long } = await file.stat(),
      read = async (most) => {
        const { buffer, bytesRead } = await file.read(Buffer.alloc(Math.min(most, long)), 0, Math.min(most, long), 0);
        return buffer.subarray(0, bytesRead);
      };
    let head = await read(HEAD),
      size = imageSize(head);
    if (!size && long > HEAD && head[0] === 0xff) size = imageSize((head = await read(MORE)));
    return { stamp: { mtimeMs }, head, size, isPhoto: isPhoto(head, size, long) };
  } finally {
    await file.close();
  }
}
// How many pixels the screen has for each of Herdr's, which a panel can't ask. Each Mac sold in years has two.
async function fineness() {
  if (process.platform !== "win32") return process.platform === "darwin" ? 2 : 1;
  try {
    const { stdout } = await run(
      "reg.exe",
      ["query", "HKCU\\Control Panel\\Desktop\\WindowMetrics", "/v", "AppliedDPI"],
      { timeout: 2000, windowsHide: true },
    );
    return Number(/0x[0-9a-f]+/i.exec(stdout)?.[0]) / 96 || 1;
  } catch {
    return 1;
  }
}

// Its room is right from the start then. Null with nothing here to read it.
const videoSize = (path) =>
  probed(path).then(
    ({ width, height }) => ({ width, height }),
    () => null,
  );
// What there is of a picture and what's still to make: `name` is the copy that's drawn, null until it's there, and `makes` how.
async function look(path, { folder, wideFor, there }) {
  if (isVideo(path)) {
    const id = idOf(path, await stat(path)),
      known = there.includes(`${id}.json`) && (await first(path, folder)); // It's there already, so this takes no time.
    return known
      ? framed({ path, id }, known, { wideFor, there })
      : { path, id, size: await videoSize(path), name: null, makes: { video: true } };
  }
  const { stamp, size, isPhoto } = await startOf(path),
    id = idOf(path, stamp),
    ext = extname(path).toLowerCase(),
    wide = wideFor(size),
    one = { path, id, size, name: null };
  if (size && !AS_IT_IS.test(path) && needsCopy(size, wide))
    return smaller(one, isPhoto ? ".jpg" : ".png", { wide, there });
  one.name = `${id}${ext}`;
  await linked(path, join(folder, one.name));
  return size && !AS_IT_IS.test(path) ? withSmall(one, there) : one;
}
const withSmall = (one, there) => {
  const small = smallName(one.name);
  return there.includes(small) ? { ...one, small } : { ...one, makes: { small: true } };
};
function smaller(one, kind, { wide, there }) {
  const had = there.find((name) => {
    const its = name.startsWith(`${one.id}-`) && name.endsWith(kind) && name.slice(one.id.length + 1, -kind.length);
    return its && doesFor(Number(its), wide) && there.includes(smallName(name));
  });
  return had
    ? { ...one, name: had, small: smallName(had) }
    : { ...one, name: null, makes: { name: `${one.id}-${wide}${kind}`, wide } };
}
// A video is drawn as its first frame, which clip.mjs makes as large as the video.
function framed(one, { name, width, height, ...clip }, { wideFor, there }) {
  const its = { ...one, size: { width, height }, clip, name, from: name },
    wide = wideFor(its.size);
  if (name.endsWith(".svg")) return its; // The dark one, where nothing here can read a video.
  return needsCopy(its.size, wide) ? smaller(its, ".jpg", { wide, there }) : withSmall(its, there);
}
async function seen(path, where) {
  try {
    const one = await look(path, where),
      { size } = one;
    if (!/\.png$/i.test(path) || !size) return one;
    const beside = path.replace(/\.png$/i, "-light$&");
    const light = existsSync(beside) && (await startOf(beside));
    // One of another size is of an older drawing.
    if (light && isLightCopy(light.head) && light.size?.width === size.width && light.size.height === size.height)
      one.light = await look(beside, where);
    return one;
  } catch (error) {
    return { path, gone: error.code === "ENOENT", failed: String(error.message ?? error) };
  }
}

// Only how large each is.
export const sizesOf = (pictures) =>
  Promise.all(
    pictures.map(async (path) => {
      try {
        const { stamp, size } = isVideo(path)
          ? { stamp: await stat(path), size: await videoSize(path) }
          : await startOf(path);
        return { path, id: idOf(path, stamp), size, name: null };
      } catch (error) {
        return { path, gone: error.code === "ENOENT", failed: String(error.message ?? error) };
      }
    }),
  );

// ---- making them smaller

// Windows' own pictures: about 130 ms for a 4K photo, and one start for all of them, where a program for each takes two seconds on a full PC.
const WINDOWS = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore
[Console]::InputEncoding = New-Object Text.UTF8Encoding $false
function Save-Smaller($bytes, $wide, $to, $isPhoto) {
  $in = New-Object IO.MemoryStream (, $bytes)
  $from = New-Object Windows.Media.Imaging.BitmapImage
  $from.BeginInit(); $from.CacheOption = 'OnLoad'; $from.CreateOptions = 'IgnoreColorProfile'; $from.DecodePixelWidth = $wide; $from.StreamSource = $in; $from.EndInit()
  if ($isPhoto) { $as = New-Object Windows.Media.Imaging.JpegBitmapEncoder; $as.QualityLevel = 92 } else { $as = New-Object Windows.Media.Imaging.PngBitmapEncoder }
  $as.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($from))
  $out = New-Object IO.MemoryStream; $as.Save($out); $made = $out.ToArray()
  $part = $to + '.' + $PID + '.part'
  [IO.File]::WriteAllBytes($part, $made)
  if ([IO.File]::Exists($to)) { [IO.File]::Delete($part) } else { [IO.File]::Move($part, $to) }
  return , $made
}
while ($line = [Console]::In.ReadLine()) {
  $one = $line | ConvertFrom-Json
  try {
    $bytes = [IO.File]::ReadAllBytes($one.from)
    if ($one.to) { $bytes = Save-Smaller $bytes $one.wide $one.to $one.photo }
    $null = Save-Smaller $bytes $one.smallWide $one.small $false
    'done'
  } catch { 'failed ' + $_.Exception.Message.Replace([Environment]::NewLine, ' ') }
}`;
// Each of these takes jobs one after another: `make(job)`, and `end()`.
function onWindows() {
  const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(WINDOWS, "utf16le").toString("base64")],
      { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
    ),
    lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  child.on("error", () => {});
  child.stdin.on("error", () => {});
  return {
    async make(job) {
      child.stdin.write(`${JSON.stringify(job)}\n`);
      const { value = "failed: it ended" } = await lines.next();
      if (value !== "done") throw new Error(value);
    },
    end: () => child.stdin.end(),
  };
}
const byProgram = (scaled) => () => ({
  async make({ from, to, wide, small, smallWide, photo }) {
    let source = from;
    const put = async (wide, to, photo) => {
      const part = `${to}.${process.pid}${extname(to)}`;
      try {
        await scaled(source, part, wide, photo);
        await rename(part, to);
      } finally {
        await rm(part, { force: true });
      }
    };
    if (to) {
      await put(wide, to, photo);
      source = to;
    }
    await put(smallWide, small, false);
  },
  end() {},
});
const PROGRAM = { timeout: 20_000, windowsHide: true };
const onMac = byProgram((from, to, wide, photo) =>
  run(
    "/usr/bin/sips",
    [
      ...(photo ? ["-s", "format", "jpeg", "-s", "formatOptions", "92"] : ["-s", "format", "png"]),
      ...["--resampleWidth", `${wide}`, from, "--out", to],
    ],
    PROGRAM,
  ),
);
// Elsewhere there's no such program, and then each is drawn whole.
const makerHere = process.platform === "win32" ? onWindows : onMac;

// Every picture's part of the answer, then the copies, in the order they were asked for.
export async function ready(ask, tell, maker = makerHere) {
  const { folder, room, pictures, scales = {}, within = WITHIN_MS } = ask;
  const since = Date.now();
  await mkdir(folder, { recursive: true });
  const [fine, there] = await Promise.all([ask.fine ?? fineness(), readdir(folder)]),
    wideOf = (path) => (size) => copyWidth(Math.max(room, (size?.width ?? 0) * (scales[path] ?? 0)), fine),
    all = await Promise.all(pictures.map((path) => seen(path, { folder, wideFor: wideOf(path), there })));
  // One of a pair is of no use alone, so a light copy is made right after its picture.
  const jobs = all.flatMap((one) => [one, one.light].filter((it) => it?.makes));
  let telling = Promise.resolve(),
    over = false;
  const left = () => jobs.filter((one) => one.makes).length,
    say = () =>
      (telling = telling.then(() =>
        tell({
          seen: all.map((one) => ({
            ...one,
            makes: undefined,
            light: one.light && { ...one.light, makes: undefined },
          })),
          left: left(),
          over,
        }),
      ));
  await say();
  let at = 0;
  const work = async () => {
    let its = null;
    while (at < jobs.length && Date.now() - since < within) {
      const one = jobs[at++];
      try {
        if (one.makes.video) {
          delete one.makes;
          Object.assign(one, framed(one, await first(one.path, folder), { wideFor: wideOf(one.path), there }));
        }
        if (one.makes) {
          const { wide } = one.makes,
            name = one.makes.name ?? one.name,
            small = smallName(name);
          its ??= maker();
          await its.make({
            from: one.from ? join(folder, one.from) : one.path,
            ...(one.makes.name && { to: join(folder, name), wide, photo: name.endsWith(".jpg") }),
            small: join(folder, small),
            smallWide: Math.min(one.size.width, 2 * smallSize(one.size).wide),
          });
          Object.assign(one, { name, small });
        }
      } catch (error) {
        // It's there and only its smaller copy isn't, so it's drawn whole.
        if (!one.name && one.from) one.name = one.from;
        else if (!one.name && one.size)
          try {
            const whole = `${one.id}${extname(one.path).toLowerCase()}`;
            await linked(one.path, join(folder, whole));
            one.name = whole;
          } catch {
            /* It's gone since. */
          }
        one.failed = String(error.message ?? error).slice(0, 300); // Only now, or an answer that goes out meanwhile says it has nothing to draw.
      }
      one.makes = null;
      void say();
    }
    its?.end();
  };
  const many = Math.min(3, Math.max(1, cpus().length >> 2), jobs.length);
  await Promise.all(Array.from({ length: many }, work));
  over = true;
  await say();
}

// ---- what's kept

const MOST = 600 << 20; // Bytes of copies, about as many as 1,500 4K photos have. The ones nobody opened for longest go first.
// `known` is what the page remembers: { path, id, used }. A copy of a picture that's gone or was saved again since goes too, once a day has
// passed, since a page can still be drawing it.
const DAY = 86_400_000;
export async function tidy(folder, known, most = MOST, now = Date.now()) {
  const by = new Map(known.map((one) => [one.id, one])),
    files = new Map();
  for (const name of await readdir(folder)) {
    const id = /^[0-9a-f]{16}(?=[-.])/.exec(name)?.[0];
    if (!id && !/^ask-.*\.json/.test(name)) continue;
    const { size, mtimeMs, ctimeMs, nlink } = await stat(join(folder, name)).catch(() => ({
      size: 0,
      mtimeMs: now,
      ctimeMs: now,
      nlink: 1,
    }));
    const key = id ?? name;
    if (!files.has(key)) files.set(key, { key, names: [], bytes: 0, at: 0 });
    const one = files.get(key);
    one.names.push(name);
    if (nlink === 1) one.bytes += size; // Else it's the picture itself under a second name.
    one.at = Math.max(one.at, mtimeMs, ctimeMs); // A link has the time its picture was saved, and only the second says when it was made.
  }
  const usedAt = ({ key, at }) => by.get(key)?.used ?? at,
    rest = [...files.values()].sort((a, b) => usedAt(b) - usedAt(a)),
    gone = [];
  let sum = 0;
  for (const one of rest) {
    const its = by.get(one.key),
      old = now - usedAt(one) > DAY,
      isLost = !its || !existsSync(its.path);
    sum += one.bytes;
    if (!(old && isLost) && sum <= most) continue;
    if (!old && sum <= most * 2) continue; // What today's docs show stays, within reason.
    sum -= one.bytes;
    for (const name of one.names) await rm(join(folder, name), { force: true }).catch(() => {});
    gone.push(one.key);
  }
  return gone;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [what, from, to] = process.argv.slice(2);
  try {
    if (what === "copy") {
      const bytes = to.includes("*") && (await readFile(from)),
        whole = bytes ? to.replace("*", createHash("sha1").update(bytes).digest("hex").slice(0, 12)) : to,
        part = `${whole.replace("*", "")}.${process.pid}.part`;
      await copyFile(from, part, constants.COPYFILE_FICLONE);
      await rename(part, whole);
      if (bytes) console.log(JSON.stringify({ name: basename(whole), size: imageSize(bytes) }));
    } else if (what === "tidy") console.log(JSON.stringify(await tidy(from, JSON.parse(await readFile(to, "utf8")))));
    else {
      const ask = JSON.parse(await readFile(what, "utf8"));
      let n = 0;
      const tell = (answer) => saveAs(`${what}.${n++}`, JSON.stringify(answer));
      if (ask.sizes) await tell({ seen: await sizesOf(ask.pictures), left: 0, over: true });
      else await ready(ask, tell);
    }
  } catch (error) {
    console.error(`doc-pictures.mjs: ${error?.message ?? error}`);
    process.exitCode = 1;
  }
}
