// `fs/promises` for what Docs saves between starts, on real files but answered at once like the rest of the stand-ins: a test that
// counts the turns a load takes would otherwise wait on the disk.
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";

// A folder a mod may not read is said at once by Herdr, and not as a promise. So is a file that isn't there, in the same words (tried in a real
// window on 2026-12-31), while one that can't be deleted or written is a promise that fails.
export const outside = { is: false };
// A test can answer a read itself with `slow.read`, to have one that never ends, and hold each write up with `slow.write`.
export const slow = { read: null, write: null };
export const readFile = (...args) => {
  if (outside.is) throw new Error("outside every granted read root");
  if (slow.read) return slow.read(...args);
  if (!existsSync(args[0])) throw new Error(`\`${args[0]}\` is outside every granted read root`);
  return new Promise((done) => done(readFileSync(...args)));
};
// A test can stand in for the disk here, to have a page close in the middle: `through(name, args, work)` gives what the call does.
export const gate = { through: async (_name, _args, work) => work() };
export const writeFile = async (...args) => {
  if (slow.write) await slow.write(...args); // With none it's written before this comes back, which tests count on.
  writeFileSync(...args);
};
// Herdr's folder is only made up in most tests (herdr.mjs), and nothing is made on the disk for it.
const isMadeUp = (path) => path.startsWith("/fake/");
export const mkdir = async (...args) => gate.through("mkdir", args, () => isMadeUp(args[0]) || mkdirSync(...args));
export const readdir = async (...args) =>
  gate.through("readdir", args, () => (isMadeUp(args[0]) ? [] : readdirSync(...args)));
export const unlink = async (...args) => gate.through("unlink", args, () => unlinkSync(...args));
// Herdr's own, which Node's doesn't have.
export const exists = async (path) => gate.through("exists", [path], () => existsSync(path));
