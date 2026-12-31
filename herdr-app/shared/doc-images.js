// Copies a page's pictures to where Herdr can draw them: it draws images only from its own folder. One that picture.mjs drew has a
// light copy beside it, `<name>-light.png`, which goes with it, and `forTheme` says which of the two to show.

import { appHome } from "herdr";
import * as fs from "fs/promises";
import { isDark } from "./look.js";
import { hash, resolvePath, imageSize, isLightCopy, isVideo } from "./markdown.js";
import { SLOW } from "./skeleton.js";
import { unlessCut } from "./unless-cut.js";
import { helperOnPc, readFile, seenOnPc } from "./where.js";

// Herdr writes no file that's larger, so a program copies those. They showed as missing before (2026-12-30).
const MOST = 8 << 20;
async function copied(from, to) {
  const { code, stdout, stderr } = await helperOnPc("tc-docs/doc-pictures.mjs", ["copy", seenOnPc(from), to]);
  if (code !== 0) throw new Error(stderr.trim() || `Couldn't copy ${from}`);
  return stdout;
}

// Pages share each job. One that closes stops its script midway and the job never ends, so another
// page waits for it only this long and then does it itself.
export const STRANDED = 3000;
export async function once(jobs, name, work, sleep) {
  const under = jobs.get(name);
  if (under && (await Promise.race([under.then(() => true), sleep(STRANDED)]))) return;
  if (under && jobs.get(name) !== under) return once(jobs, name, work, sleep);
  const job = work();
  jobs.set(name, job);
  try {
    await job;
  } catch (e) {
    if (jobs.get(name) === job) jobs.delete(name);
    throw e;
  }
}

// A kind of picture Herdr can draw, as its file's ending, or null.
export const pictureKind = (path) => /\.(?:png|jpe?g|gif|webp|svg|bmp)$/i.exec(path ?? "")?.[0].toLowerCase() ?? null;

// The same picture, with the light copy's `path` in a light theme. They're one size, so nothing moves when the theme changes.
export const forTheme = (picture, t) => (picture?.light && !isDark(t) ? { ...picture, path: picture.light } : picture);

// How big each picture was when a panel last read it, by its file, so its place is right the next time from the first draw.
const sizes = (globalThis.tcPictureSizes ??= new Map());
export const sizeOf = (path) => sizes.get(path) ?? null;
// A video's first frame as a picture, in a folder of Herdr's, and `clip`, what's known of the video: { file, seconds, sound }.
async function firstFrame(path, folder) {
  const to = `${appHome().replace(/\\/g, "/")}/${folder}`,
    { code, stdout } = await helperOnPc("tc-docs/clip.mjs", ["first", seenOnPc(path), to], { timeout: 40_000 });
  if (code !== 0) return null;
  const { name, width, height, ...clip } = JSON.parse(stdout);
  return { path: `${folder}/${name}`, size: { width, height }, clip: { ...clip, file: path } };
}
export const sameSize = (a, b) => a?.width === b?.width && a?.height === b?.height;

// A picture for a page that's up already. What it is meanwhile, `waits` from the start, goes to `tell` as more of it is known: its `size`, as
// soon as its file is read and before its copy is made, and `slow` once it takes long enough to show. Comes back as the copy does, or null.
export const waits = (src, from) => ({ loading: true, size: sizeOf(resolvePath(src, from)), slow: false });
export async function pictureIn(copy, src, from, cx, tell) {
  let now = waits(src, from);
  const sleep = (ms) => cx.sleep(ms),
    learn = (more) => tell((now = { ...now, ...more }));
  // As for gallery copies, allow five seconds beyond the helper's limit. A video's first frame gets 40s.
  const limit = isVideo(src) ? 45_000 : 25_000;
  const read = async () => {
    for (let turn = 0; turn < 2; turn++) {
      let active = true;
      try {
        const job = copy(src, from, sleep, (size) => {
          if (active && !sameSize(size, now.size)) learn({ size });
        });
        return await unlessCut(cx, job, limit);
      } catch (e) {
        if (!e?.isCut) return null;
      } finally {
        active = false;
      }
    }
    return null;
  };
  const job = read();
  if (!(await Promise.race([job.then(() => true), sleep(SLOW)]))) learn({ slow: true });
  const found = await job;
  return found && { ...found, slow: now.slow };
}

// Copies go to `name` in Herdr's folder, which each mod has one of, since it starts empty each
// time Herdr does. Copies made since stay, because another open page may still be drawing one, and so do those `keeps` names,
// for a page that draws what it had before a reload.
export function imageCopier(name, keeps = () => []) {
  const dir = () => `${appHome().replace(/\\/g, "/")}/${name}`,
    jobs = new Map();
  const empty = async () => {
    await fs.mkdir(dir(), { recursive: true });
    const kept = new Set(keeps().map((path) => path.split("/").at(-1)));
    // A private window may write here and not list it, which Herdr throws at once. Old copies left lying are no reason to show no picture.
    try {
      for (const old of await fs.readdir(dir()))
        if (!jobs.has(old) && !kept.has(old)) await fs.unlink(`${dir()}/${old}`).catch(() => {});
    } catch {}
  };
  // The name carries a sample of the file, so a redrawn picture gets a new name.
  const put = async (path, bytes, ext, sleep) => {
    const step = Math.max(1, Math.floor(bytes.length / 4096));
    let sample = `${bytes.length}`;
    for (let i = 0; i < bytes.length; i += step) sample += String.fromCharCode(bytes[i]);
    const file = `${hash(path)}-${hash(sample)}${ext}`;
    await once(jobs, "", empty, sleep);
    await once(
      jobs,
      file,
      () => (bytes.length > MOST ? copied(path, `${dir()}/${file}`) : fs.writeFile(`${dir()}/${file}`, bytes)),
      sleep,
    );
    return `${name}/${file}`;
  };
  // Null with none. One of another size is of an older drawing.
  const lightOf = async (path, size, sleep) => {
    const light = path.replace(/\.png$/i, "-light$&");
    if (light === path || !size) return null;
    try {
      const bytes = await readFile(light),
        its = isLightCopy(bytes) && imageSize(bytes);
      return its?.width === size.width && its.height === size.height ? await put(light, bytes, ".png", sleep) : null;
    } catch {
      return null;
    }
  };
  return async (src, from, sleep, sized = (_size) => {}) => {
    const path = resolvePath(src, from),
      ext = pictureKind(path);
    // Reading `//host/share` would sign in to that host, just from opening the page.
    if (path?.startsWith("//")) return null;
    if (isVideo(path)) {
      await once(jobs, "", empty, sleep);
      const found = await firstFrame(path, name);
      if (found) sizes.set(path, found.size);
      return found;
    }
    if (!ext) return null;
    let bytes;
    try {
      bytes = await readFile(path);
    } catch (e) {
      if (seenOnPc(path) === path) throw e;
      // One in a Linux behind Windows comes through what a program prints, which takes 6 MB at most.
      await once(jobs, "", empty, sleep);
      const its = JSON.parse(await copied(path, `${dir()}/${hash(path)}-*${ext}`)),
        light = await lightOf(path, its.size, sleep);
      if (its.size) sizes.set(path, its.size);
      return { path: `${name}/${its.name}`, size: its.size, ...(light && { light }) };
    }
    const size = imageSize(bytes);
    if (size) sizes.set(path, size);
    sized(size);
    const light = await lightOf(path, size, sleep);
    return { path: await put(path, bytes, ext, sleep), size, ...(light && { light }) };
  };
}
