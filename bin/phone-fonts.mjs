// The picked fonts inside a page, since a phone has none of the ones installed here. A font goes only into the page made on
// this computer. Each file says its own family and weight in its `name` and `OS/2` tables, which is what Windows and macOS
// go by, so no file name or install path is guessed.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { FONTS } from "../herdr-app/pick-theme.mjs";
import { UI_FONT } from "../herdr-app/shared/look.js";

// Where each system keeps them, yours first, which wins over the system's.
export function fontDirs(platform = process.platform, env = process.env, home = os.homedir()) {
  if (platform === "win32")
    return [
      path.join(env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "Microsoft", "Windows", "Fonts"),
      path.join(env.WINDIR ?? "C:\\Windows", "Fonts"),
    ];
  if (platform === "darwin") return [path.join(home, "Library", "Fonts"), "/Library/Fonts", "/System/Library/Fonts"];
  return [path.join(home, ".local", "share", "fonts"), "/usr/share/fonts"];
}

const read = (fd, at, size) => {
  const out = Buffer.alloc(size);
  return out.subarray(0, fs.readSync(fd, out, 0, size, at));
};
const WEIGHTS =
  /thin|hairline|(?:extra|ultra|semi|demi)[ -]?(?:light|bold)|light|regular|normal|book|roman|medium|bold|black|heavy/gi;

// What one file says it is, or nothing for what isn't a single TrueType or OpenType face. A collection (.ttc) is left out,
// since the whole of it is far too big for a page.
function describe(file) {
  let fd;
  try {
    fd = fs.openSync(file, "r");
    const head = read(fd, 0, 12),
      magic = head.toString("latin1", 0, 4);
    if (magic !== "OTTO" && head.readUInt32BE(0) !== 0x00010000) return null;
    const records = read(fd, 12, head.readUInt16BE(4) * 16),
      tables = {};
    for (let at = 0; at < records.length; at += 16)
      tables[records.toString("latin1", at, at + 4)] = [records.readUInt32BE(at + 8), records.readUInt32BE(at + 12)];
    const table = (tag) => tables[tag] && read(fd, ...tables[tag]);
    const names = table("name"),
      said = {};
    for (let i = 0, from = names.readUInt16BE(4); i < names.readUInt16BE(2); i++) {
      const [platform, , , id, size, at] = [0, 2, 4, 6, 8, 10].map((n) => names.readUInt16BE(6 + i * 12 + n));
      if (![1, 2, 16, 17].includes(id)) continue;
      const bytes = names.subarray(from + at, from + at + size);
      // Windows writes UTF-16 big-endian, and the older Mac names are a byte a letter.
      const words = platform === 1 ? bytes.toString("latin1") : Buffer.from(bytes).swap16().toString("utf16le");
      if (platform === 3 || !said[id]) said[id] = words;
    }
    const os2 = table("OS/2");
    let weight = os2?.readUInt16BE(4) ?? 400;
    weight = [weight, weight];
    const vary = table("fvar");
    if (vary)
      for (let i = 0; i < vary.readUInt16BE(8); i++) {
        const at = vary.readUInt16BE(4) + i * vary.readUInt16BE(10);
        if (vary.toString("latin1", at, at + 4) === "wght")
          weight = [vary.readInt32BE(at + 4) / 65536, vary.readInt32BE(at + 12) / 65536];
      }
    return {
      file,
      family: (said[16] ?? said[1] ?? "").toLowerCase(),
      weight,
      italic: Boolean((os2?.readUInt16BE(62) ?? 0) & 1),
      // A style that says more than a weight is another cut of the family, like a headline or a narrow one.
      other: Boolean((said[17] ?? said[2] ?? "").replace(WEIGHTS, "").trim()),
      changed: fs.fstatSync(fd).mtimeMs,
    };
  } catch {
    return null; // Gone, locked, or not what its name says.
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

const described = new Map();
function facesIn(dir) {
  if (!described.has(dir)) {
    let files = [];
    try {
      files = fs.readdirSync(dir, { recursive: true });
    } catch {}
    described.set(
      dir,
      files
        .filter((name) => /\.(?:ttf|otf)$/i.test(name))
        .map((name) => describe(path.join(dir, name)))
        .filter(Boolean),
    );
  }
  return described.get(dir);
}

// The upright face of a family nearest a weight, from the first folder that has the family. Of two copies of one, the
// newer, since an install leaves the old one behind until the next sign-in.
export function faceFor(family, weight, dirs) {
  const off = ({ weight: [low, high] }) => Math.max(low - weight, weight - high, 0);
  for (const dir of dirs) {
    const all = facesIn(dir).filter((face) => face.family === family.toLowerCase() && !face.italic);
    if (all.length) return all.sort((a, b) => a.other - b.other || off(a) - off(b) || b.changed - a.changed)[0];
  }
}

// Pages made in one run often hold the same characters, and each cut starts Python.
const cuts = new Map();
const cut = (file, unicodes) => {
  const key = `${file} ${unicodes}`;
  if (!cuts.has(key)) cuts.set(key, cutNow(file, unicodes));
  return cuts.get(key);
};
// The file with only these characters, as WOFF, which needs nothing past fontTools itself. Where `pyftsubset` isn't
// there or fails, the whole file.
function cutNow(file, unicodes) {
  const folder = tempFolder("phone-fonts-");
  try {
    const out = path.join(folder, "cut.woff"),
      args = [file, `--unicodes=${unicodes}`, "--flavor=woff", "--layout-features+=tnum", `--output-file=${out}`];
    // A minute is far past the second it takes, so only a hung one is given up on.
    const ran = spawnSync("pyftsubset", args, { timeout: 60_000, windowsHide: true, stdio: "ignore" });
    if (ran.status === 0) return { data: fs.readFileSync(out), type: "woff" };
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  return { data: fs.readFileSync(file), type: /\.otf$/i.test(file) ? "otf" : "ttf" };
}

// Every character of `text`, and what's likely to be typed into a note: Latin with its accents, and the usual punctuation.
export function unicodesOf(text) {
  const codes = new Set([...text].map((c) => c.codePointAt(0)).filter((n) => n > 31));
  for (const [from, to] of [
    [0x20, 0x7e],
    [0xa0, 0xff],
    [0x2010, 0x2027],
    [0x20ac, 0x20ac],
    [0x2122, 0x2122],
  ])
    for (let n = from; n <= to; n++) codes.add(n);
  return [...codes]
    .sort((a, b) => a - b)
    .map((n) => `U+${n.toString(16)}`)
    .join(",");
}

// The `@font-face` rules for one family, named as `pageCss` asks for it: `picked`, or when that isn't installed,
// `instead`. `text` is what the page says.
export function facesCss(picked, instead, weights, { text, dirs = fontDirs(), warn = () => {} }) {
  const own = [FONTS, ...dirs];
  const family = [picked, instead].find((name) => name && faceFor(name, 400, name === UI_FONT ? own : dirs));
  if (picked && family !== picked)
    warn(`${picked} isn't installed here, so the page is in ${family ?? "the phone's own"}`);
  if (!family) return "";
  const faces = new Map();
  for (const weight of weights) {
    const face = faceFor(family, weight, family === UI_FONT ? own : dirs);
    if (!faces.has(face.file)) faces.set(face.file, [face, weight]);
  }
  const unicodes = unicodesOf(text);
  return [...faces.values()]
    .map(
      ([
        {
          file,
          weight: [low, high],
        },
        asked,
      ]) => {
        const { data, type } = cut(file, unicodes);
        const weight = low === high ? asked : `${low} ${high}`;
        return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/${type};base64,${data.toString("base64")})}`;
      },
    )
    .join("\n");
}
