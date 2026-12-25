// `fs/promises` for what Docs saves between starts, on real files but answered at once like the rest of the stand-ins: a test that
// counts the turns a load takes would otherwise wait on the disk.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// A folder a mod may not read is said at once by Herdr, and not as a promise.
export const outside = { is: false };
export const readFile = (...args) => {
  if (outside.is) throw new Error("outside every granted read root");
  return new Promise((done) => done(readFileSync(...args)));
};
export const writeFile = async (...args) => writeFileSync(...args);
export const mkdir = async (...args) => mkdirSync(...args);
// Herdr's own, which Node's doesn't have.
export const exists = async (path) => existsSync(path);
