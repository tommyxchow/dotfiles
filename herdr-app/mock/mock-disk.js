// What each panel of the made-up window gets as "fs/promises": Herdr's own, which reads only inside its home folders, and here that's the
// made-up one. It goes by the seal too, so a page that reads its files itself can be seen loading and broken.
import * as real from "fs/promises";
import { isInside, seal } from "./mock-seal.js";
export * from "fs/promises";

const mock = seal();
const through =
  (name, reads = false) =>
  async (path, ...rest) => {
    if (!isInside(path, mock.rules.made))
      throw new Error(mock.refuse(`${name} ${path}`, "it isn't in the made-up home"));
    if (reads && (await mock.held(name, [path]))) throw new Error("Made up: this one is set to fail");
    return real[name](path, ...rest);
  };
export const readFile = through("readFile", true),
  readdir = through("readdir", true),
  writeFile = through("writeFile"),
  unlink = through("unlink"),
  mkdir = through("mkdir"),
  rmdir = through("rmdir");
export default { ...real.default, readFile, readdir, writeFile, unlink, mkdir, rmdir };
