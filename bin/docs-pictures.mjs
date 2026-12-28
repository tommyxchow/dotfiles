// docs-pictures: packs the PNGs in ~/docs and published Herdr screenshots tighter, in place. A screenshot is saved in a
// hurry, at up to five times the size it needs.
//
// It's once a day, while nobody is at the computer (when-away.mjs), and stops between two pictures when they're back, since it and the
// antivirus after it took a third of the processor. docs-backup never waits for it: `notPacked` has it leave out a new picture for now.
//
// A PNG, since lossless WebP takes a third less still but needs another name, and the Activity log, reports and specs all name
// the picture they had (2026-12-25).
//
// ~/.local/state/docs-pictures holds `seen.json`, the pictures it has been through, and `was.json`, by the id git has for each packed picture, the ids
// of what it was. docs-backup needs that one: a picture that must stay on this computer is known by its id. Two files with the same pixels can
// end up the same, so there can be several. `failed.json` says why the last run stopped, for `docs-backup status`.
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { crc32, deflate } from "node:zlib";
import { chunksOf, isSolid, opened, pixelsOf, withoutAlpha } from "../herdr-app/mods/tc-docs/png.mjs";
import { replaceFile } from "./replace-file.mjs";
import { DAY_MS } from "./when-away.mjs";

const squeeze = promisify(deflate);
const STATE = path.join(os.homedir(), ".local", "state", "docs-pictures");
export const WAS = path.join(STATE, "was.json"),
  FAILED = path.join(STATE, "failed.json");

const SETTLED_MS = 10 * 60_000; // A session may still be drawing one that's newer.
const LEAST = 20 * 1024; // Under this there's nothing to win.
const WORTH = 0.95;
const AS_IT_IS_MS = 3 * DAY_MS;
const TOGETHER = 100; // Docs reads the folder again when a file in it changes, so they're put in place in bursts.
const MOST_MS = 20 * 60_000; // Then the other daily jobs have their turn.
const AGAIN_MS = 2 * 60 * 60_000; // After one that failed.
const STALE_MS = MOST_MS + 10 * 60_000; // No run takes as long, so its lock is a killed one's, whoever has its number now.

// The id git gives these bytes.
export const blobId = (bytes) => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");

// ---- one picture

function chunk(kind, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length);
  out.write(kind, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

// The lines with no filter, which is best for flat screens, and each with the one that leaves the smallest numbers, best for photos.
function lines({ width, height, step, pixels }) {
  const stride = width * step,
    plain = Buffer.alloc((stride + 1) * height),
    least = Buffer.allocUnsafe((stride + 1) * height),
    tries = Array.from({ length: 5 }, () => Buffer.allocUnsafe(stride));
  for (let y = 0; y < height; y++) {
    const from = y * stride,
      to = y * (stride + 1);
    pixels.copy(plain, to + 1, from, from + stride);
    const sums = [0, 0, 0, 0, 0];
    for (let i = 0; i < stride; i++) {
      const it = pixels[from + i],
        a = i >= step ? pixels[from + i - step] : 0,
        b = y ? pixels[from + i - stride] : 0,
        c = y && i >= step ? pixels[from + i - stride - step] : 0,
        p = b - c,
        q = a - c,
        pa = p < 0 ? -p : p,
        pb = q < 0 ? -q : q,
        pc = p + q < 0 ? -p - q : p + q;
      const put = (kind, value) => {
        const byte = value & 255;
        tries[kind][i] = byte;
        sums[kind] += byte < 128 ? byte : 256 - byte;
      };
      put(0, it);
      put(1, it - a);
      put(2, it - b);
      put(3, it - ((a + b) >> 1));
      put(4, it - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c));
    }
    const kind = sums.indexOf(Math.min(...sums));
    least[to] = kind;
    tries[kind].copy(least, to + 1);
  }
  return [plain, least];
}

// What else a PNG can have that's still right once its pixels are packed anew.
const KEPT = new Set(
  "IHDR PLTE IDAT IEND tRNS cHRM gAMA iCCP sBIT sRGB cICP mDCV cLLI bKGD hIST pHYs sPLT eXIf tIME tEXt zTXt iTXt".split(
    " ",
  ),
);
// A capital at the end says that a program which doesn't know the chunk can't keep it in a changed file.
const isUnsafe = (kind) => !KEPT.has(kind) && /[A-Z]$/.test(kind);

// The same picture in fewer bytes, or null for one that's fine as it is or isn't read here. Whatever else is in the file stays in its place.
export async function packPng(bytes) {
  try {
    if (!bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return null;
    const all = chunksOf(bytes);
    if (!all || all.some(([, whole]) => crc32(whole.subarray(4, -4)) !== whole.readUInt32BE(whole.length - 4)))
      return null;
    // Where the second half of the pixels starts, in a Mac's screenshots. It wouldn't be there any more, and Apple's own apps believe it.
    const chunks = all.filter(([kind]) => kind !== "iDOT"),
      kinds = new Set(chunks.map(([kind]) => kind));
    if ([...kinds].some(isUnsafe)) return null; // One that moves has such chunks too.
    let picture = opened(bytes);
    // These say something for each channel there is.
    if (picture.color === 6 && !["sBIT", "bKGD"].some((kind) => kinds.has(kind)) && isSolid(picture))
      picture = withoutAlpha(picture);
    const packed = await Promise.all(lines(picture).map((raw) => squeeze(raw, { level: 9, memLevel: 9 }))),
      best = packed.sort((a, b) => a.length - b.length)[0],
      head = Buffer.from(bytes.subarray(16, 29)),
      first = chunks.findIndex(([kind]) => kind === "IDAT");
    head[9] = picture.color;
    const out = Buffer.concat([
      bytes.subarray(0, 8),
      ...chunks.flatMap(([kind, whole], i) =>
        kind === "IHDR" ? [chunk("IHDR", head)] : kind !== "IDAT" ? [whole] : i === first ? [chunk("IDAT", best)] : [],
      ),
    ]);
    if (out.length > bytes.length * WORTH) return null;
    const [had, has] = [bytes, out].map(pixelsOf);
    return Object.keys(had).every((key) => had[key] === has[key]) ? out : null;
  } catch {
    return null; // A broken one, or a kind that openPng leaves to a browser.
  }
}

// ---- all of them

const read = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw err;
  }
};
// Without it, or with one that's broken, every picture is only looked at again.
const seenIn = (state) => {
  try {
    return read(path.join(state, "seen.json"));
  } catch {
    return {};
  }
};
// On the disk itself before it takes another's place, or a power cut could leave an empty file where that was.
function putWhole(file, bytes) {
  const to = fs.openSync(file, "w");
  try {
    fs.writeFileSync(to, bytes);
    fs.fsyncSync(to);
  } finally {
    fs.closeSync(to);
  }
}
const save = (file, value) => {
  putWhole(`${file}.new`, JSON.stringify(value));
  replaceFile(`${file}.new`, file);
};
// photos.sh and kitchen-sink.mjs publish whole sets beside their staging folders.
const published = /^(before|after|parts|few|heavy|mac|kitchen-sink(-[a-z0-9-]+)?)$/;
function pngsIn(docs, photos) {
  const found = [];
  const walk = (folder, depth = 0) => {
    let inside;
    try {
      const dir = path.join(docs, folder);
      if (photos && !fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return;
      inside = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      if (!folder) throw err;
      return; // It went meanwhile, or can't be read.
    }
    for (const one of inside) {
      const file = folder ? `${folder}/${one.name}` : one.name;
      if (photos && depth < 2) {
        if (one.isDirectory() && (!depth || published.test(one.name))) walk(file, depth + 1);
        continue;
      }
      if (!photos && one.isDirectory() && one.name !== "node_modules" && one.name !== ".git") walk(file);
      else if (one.isFile() && /\.png$/i.test(one.name)) found.push(file);
    }
  };
  walk("");
  return found;
}
const isRunning = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const holderOf = (lock) => {
  try {
    return { by: fs.readFileSync(lock, "utf8"), age: Date.now() - fs.statSync(lock).mtimeMs };
  } catch {
    return null;
  }
};
// Waits for the other one, so a send doesn't go ahead of the packing.
async function alone(lock, work) {
  const me = `${process.pid} ${randomUUID()}`;
  for (const end = Date.now() + STALE_MS; ; await sleep(200)) {
    try {
      fs.writeFileSync(lock, me, { flag: "wx" });
      break;
    } catch (err) {
      if (err.code !== "EEXIST" && err.code !== "EPERM") throw err;
      const it = holderOf(lock),
        pid = Number.parseInt(it?.by, 10);
      if (it && (it.age > STALE_MS || (pid && !isRunning(pid)))) fs.rmSync(lock, { force: true });
      else if (Date.now() > end) throw new Error("another one is still packing");
    }
  }
  try {
    return await work(() => holderOf(lock)?.by === me);
  } finally {
    if (holderOf(lock)?.by === me) fs.rmSync(lock, { force: true });
  }
}

// Packs what's new in the docs, and gives back how many it looked at, how many got smaller, and by how many bytes. `before` and `put` are for the tests.
export async function shrinkPictures({
  docs = path.join(os.homedir(), "docs"),
  state = STATE,
  photos = false,
  before = () => {},
  put = putWhole,
  atOnce = 2, // Each can take 100 MB.
  stop = () => false,
} = {}) {
  fs.mkdirSync(state, { recursive: true });
  const failed = path.join(state, path.basename(FAILED));
  try {
    const done = await alone(path.join(state, "lock"), async (isMine) => {
      // From ones that were killed.
      for (const name of fs.readdirSync(state).filter((name) => name.startsWith("run-")))
        fs.rmSync(path.join(state, name), { recursive: true, force: true });
      const parts = fs.mkdtempSync(path.join(state, "run-")); // Its own, so no other run's pictures can be taken for its.
      try {
        return await packAll({ docs, state, photos, parts, before, put, isMine, atOnce, stop });
      } finally {
        fs.rmSync(parts, { recursive: true, force: true });
      }
    });
    fs.rmSync(failed, { force: true });
    return done;
  } catch (err) {
    save(failed, { at: new Date().toISOString(), why: err.message.split("\n")[0] });
    throw err;
  }
}
const marked = (docs, photos) =>
  pngsIn(docs, photos).flatMap((file) => {
    try {
      const stat = fs.lstatSync(path.join(docs, file));
      if (!stat.isFile() || (photos && stat.nlink !== 1)) return [];
      return [{ file, stat, mark: `${stat.size} ${stat.mtimeMs}` }];
    } catch {
      return [];
    }
  });
const isReady = ({ stat }) => stat.size >= LEAST && Date.now() - stat.mtimeMs > SETTLED_MS;
// A set may have been replaced since the walk. Recheck its parents too, so a junction can't redirect the swap.
function sameShot(full, stat) {
  let dir = full;
  for (let i = 0; i < 3; i++) {
    dir = path.dirname(dir);
    if (!fs.lstatSync(dir).isDirectory()) return false;
  }
  const now = fs.lstatSync(full);
  return (
    now.isFile() &&
    now.nlink === 1 &&
    now.dev === stat.dev &&
    now.ino === stat.ino &&
    now.ctimeMs === stat.ctimeMs &&
    now.size === stat.size &&
    now.mtimeMs === stat.mtimeMs
  );
}
async function packAll({ docs, state, photos, parts, before, put, isMine, atOnce, stop }) {
  const seenAt = path.join(state, "seen.json"),
    wasAt = path.join(state, "was.json"),
    had = seenIn(state),
    was = photos ? null : read(wasAt),
    seen = {},
    fresh = [],
    end = Date.now() + MOST_MS,
    done = { looked: 0, count: 0, saved: 0, left: 0 };
  for (const one of marked(docs, photos)) {
    if (had[one.file] === one.mark) seen[one.file] = one.mark;
    else if (isReady(one)) fresh.push(one);
  }
  while (fresh.length && Date.now() < end && !(await stop())) {
    const some = fresh.splice(0, photos ? atOnce : TOGETHER),
      ready = [];
    // One that can't be read or written now is left for the next run, and none of this ends before the others are through.
    const pack = async ({ file, stat, mark }) => {
      const full = path.join(docs, file);
      if (photos && !sameShot(full, stat)) return;
      const part = path.join(parts, `${done.looked++}.part`),
        bytes = fs.readFileSync(full),
        packed = await packPng(bytes);
      if (!packed) {
        seen[file] = mark;
        return;
      }
      put(part, packed);
      fs.utimesSync(part, stat.atimeMs / 1000, stat.mtimeMs / 1000);
      const id = blobId(packed);
      if (was) was[id] = [...new Set([...(was[id] ?? []), blobId(bytes)])];
      ready.push({ file, full, part, stat, id, original: photos ? bytes : null, saved: bytes.length - packed.length });
    };
    await Promise.all(
      Array.from({ length: atOnce }, async () => {
        while (some.length && (photos || !stop())) await pack(some.shift()).catch(() => {});
      }),
    );
    // After the PC slept through a run, another can have taken over, and has written more in there since.
    if (!isMine()) throw new Error("another run took over");
    if (was && ready.length) save(wasAt, was);
    before();
    for (const { file, full, part, stat, id, original, saved } of ready)
      try {
        if (blobId(fs.readFileSync(part)) !== id) continue;
        if (photos) {
          if (!sameShot(full, stat) || !fs.readFileSync(full).equals(original) || !sameShot(full, stat)) continue;
        } else {
          const now = fs.statSync(full); // Last, so nothing saved meanwhile is written over.
          if (now.size !== stat.size || now.mtimeMs !== stat.mtimeMs) continue;
        }
        fs.renameSync(part, full);
        const { size, mtimeMs } = fs.statSync(full);
        seen[file] = `${size} ${mtimeMs}`;
        done.count++;
        done.saved += saved;
      } catch {} // Another program has it open. The next run finds it again.
    if (!photos || done.looked % TOGETHER === 0) save(seenAt, { ...had, ...seen });
    done.left = some.length;
  }
  done.left += fresh.length;
  save(seenAt, seen);
  return done;
}

// The daily job, for when-away.mjs. `around` runs each packing. The first comes a day after a history began.
export function packJob({
  docs = path.join(os.homedir(), "docs"),
  state = STATE,
  photos = false,
  around = (work) => work(),
} = {}) {
  const file = path.join(state, "due"),
    failed = path.join(state, path.basename(FAILED)),
    again = (after = DAY_MS) => fs.writeFileSync(file, String(Date.now() + after));
  return {
    stops: !photos,
    idleOnly: photos,
    due() {
      if (photos) {
        const dir = fs.lstatSync(state, { throwIfNoEntry: false });
        if (dir && !dir.isDirectory()) return Infinity;
        if (!fs.lstatSync(docs, { throwIfNoEntry: false })?.isDirectory()) return Infinity;
      }
      if (fs.existsSync(file)) return Number(fs.readFileSync(file, "utf8")) || 0;
      fs.mkdirSync(state, { recursive: true });
      again();
      return Infinity;
    },
    skip() {
      if (photos) return false; // Even the walk waits for idle time.
      const had = seenIn(state),
        isDone = !marked(docs).some((one) => isReady(one) && had[one.file] !== one.mark);
      if (isDone) {
        again();
        fs.rmSync(failed, { force: true });
      }
      return isDone;
    },
    async run({ isLate, stop }) {
      const due = this.due();
      if (photos && due === Infinity) return; // Either folder could have changed during the idle check.
      again(AGAIN_MS); // First, or one that fails would be tried at every turn's end.
      try {
        const { left } = await around(() => shrinkPictures({ docs, state, photos, atOnce: isLate ? 1 : 2, stop }));
        if (isLate || !left) again();
        else fs.writeFileSync(file, String(due));
      } catch (err) {
        save(failed, { at: new Date().toISOString(), why: err.message.split("\n")[0] });
        throw err;
      }
    },
  };
}

// Whether a picture hasn't been through this yet. One that has waited for three days no longer counts, so it can't wait forever, nor
// does one whose bytes are in `sent` or came out of a packing, as after its folder got a new name.
export function notPacked({ docs = path.join(os.homedir(), "docs"), state = STATE, sent = new Set() } = {}) {
  const seen = seenIn(state),
    was = read(path.join(state, "was.json"));
  return (file) => {
    if (!/\.png$/i.test(file)) return false;
    try {
      const { size, mtimeMs } = fs.statSync(path.join(docs, file));
      if (size < LEAST || Date.now() - mtimeMs >= AS_IT_IS_MS || seen[file] === `${size} ${mtimeMs}`) return false;
      const id = blobId(fs.readFileSync(path.join(docs, file)));
      return !sent.has(id) && !Object.hasOwn(was, id);
    } catch {
      return false;
    }
  };
}

// ---- which ones a text names

const NAME = /[^\s"'`()<>[\]{}|*?:,;=\\/]+\.png\b/gi;
const decoded = (name) => {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};
// Whether any of these texts names a picture: after a slash, in a link, or on its own. In any folder, since a text can mean one from where it is.
export function namer(texts) {
  const names = new Set(texts.flatMap((text) => (text.match(NAME) ?? []).map((name) => decoded(name).toLowerCase())));
  return (file) => {
    const name = path.posix.basename(file).toLowerCase();
    // One with a space or a bracket in it isn't found as one word.
    return (
      names.has(name) ||
      (name.match(NAME)?.[0] !== name &&
        texts.some((text) => [name, encodeURI(name)].some((as) => text.toLowerCase().includes(as.toLowerCase()))))
    );
  };
}
