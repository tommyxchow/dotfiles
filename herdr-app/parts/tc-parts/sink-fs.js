// What the kitchen sink's copy of our code gets as "fs/promises": the files of the made-up world that asks (sink-world.js).
import { world } from "./sink-world.js";

const never = () => new Promise(() => {}),
  gone = () => Object.assign(new Error("ENOENT: no such file or directory"), { code: "ENOENT" }),
  slash = (path) => String(path).replaceAll("\\", "/").replace(/\/$/, "");
export async function readFile(path) {
  const { files } = world.now;
  world.now.work++;
  if (!files) return never();
  if (!(slash(path) in files)) throw gone();
  return files[slash(path)];
}
export async function readdir(path, { withFileTypes } = {}) {
  const { files } = world.now,
    at = `${slash(path)}/`,
    found = new Map();
  world.now.work++;
  if (!files) return never();
  if (slash(path) in files) throw Object.assign(new Error("ENOTDIR: not a directory"), { code: "ENOTDIR" });
  for (const file of Object.keys(files))
    if (file.startsWith(at)) {
      const [name, ...under] = file.slice(at.length).split("/");
      if (!name) continue;
      found.set(name, found.get(name) || under.length > 0);
    }
  if (!found.size && !(at in files)) throw gone(); // An empty folder is a file named with a slash at its end.
  return [...found].map(([name, folder]) =>
    withFileTypes ? { name, isDirectory: () => folder, isFile: () => !folder } : name,
  );
}
export async function exists(path) {
  const { files } = world.now;
  return files ? slash(path) in files : never();
}
// Files makes its folder of unsaved edits before it takes that for empty.
export async function mkdir(path) {
  const { files } = world.now;
  if (!files) return never();
  world.now.files = { ...files, [`${slash(path)}/`]: "" };
}
export const stat = never,
  lstat = never,
  realpath = never,
  access = never,
  open = never,
  writeFile = never,
  appendFile = never,
  rename = never,
  unlink = never,
  rm = never,
  copyFile = never,
  utimes = never;
