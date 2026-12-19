// Copies a page's pictures to where Herdr can draw them: it draws images only from its own folder.

import { appHome } from "herdr";
import * as fs from "fs/promises";
import { hash, resolvePath, imageSize } from "./markdown.js";

// Copies go to `name` in Herdr's folder, which each mod has one of, since it starts empty each
// time Herdr does. Copies made since stay, because another open page may still be drawing one.
export function imageCopier(name) {
  const dir = () => `${appHome().replace(/\\/g, "/")}/${name}`, written = new Map();
  let emptied = null;
  const empty = async () => {
    await fs.mkdir(dir(), { recursive: true });
    for (const old of await fs.readdir(dir())) await fs.unlink(`${dir()}/${old}`).catch(() => {});
  };
  // The name carries a sample of the file, so a redrawn picture gets a new name.
  return async (src, from) => {
    const path = resolvePath(src, from), ext = /\.(png|jpe?g|gif|webp|svg|bmp)$/i.exec(path ?? "")?.[0].toLowerCase();
    // Reading `//host/share` would sign in to that host, just from opening the page.
    if (!ext || path.startsWith("//")) return null;
    const bytes = await fs.readFile(path), step = Math.max(1, Math.floor(bytes.length / 4096));
    let sample = `${bytes.length}`;
    for (let i = 0; i < bytes.length; i += step) sample += String.fromCharCode(bytes[i]);
    const file = `${hash(path)}-${hash(sample)}${ext}`;
    await (emptied ??= empty());
    if (!written.has(file)) written.set(file, fs.writeFile(`${dir()}/${file}`, bytes));
    try { await written.get(file); } catch (e) { written.delete(file); throw e; }
    return { path: `${name}/${file}`, size: imageSize(bytes) };
  };
}
