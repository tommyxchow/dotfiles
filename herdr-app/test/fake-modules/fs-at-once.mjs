// `fs/promises` for what Docs saves between starts, on real files but answered at once like the rest of the stand-ins: a test that
// counts the turns a load takes would otherwise wait on the disk.
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";

// A folder a mod may not read is said at once by Herdr, and not as a promise.
export const outside = { is: false };
export const readFile = (...args) => {
  if (outside.is) throw new Error("outside every granted read root");
  return new Promise((done) => done(readFileSync(...args)));
};
// A test can stand in for the disk here, to have a page close in the middle: `through(name, args, work)` gives what the call does.
export const gate = { through: async (_name, _args, work) => work() };
export const writeFile = async (...args) => writeFileSync(...args);
// Herdr's folder is only made up in most tests (herdr.mjs), and nothing is made on the disk for it.
const isMadeUp = (path) => path.startsWith("/fake/");
export const mkdir = async (...args) => gate.through("mkdir", args, () => isMadeUp(args[0]) || mkdirSync(...args));
export const readdir = async (...args) =>
  gate.through("readdir", args, () => (isMadeUp(args[0]) ? [] : readdirSync(...args)));
export const unlink = async (...args) => gate.through("unlink", args, () => unlinkSync(...args));
// Herdr's own, which Node's doesn't have.
export const exists = async (path) => gate.through("exists", [path], () => existsSync(path));
