// `fs/promises` for what Docs saves between starts, on real files but answered at once like the rest of the stand-ins: a test that
// counts the turns a load takes would otherwise wait on the disk.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

export const readFile = async (...args) => readFileSync(...args);
export const writeFile = async (...args) => writeFileSync(...args);
export const mkdir = async (...args) => mkdirSync(...args);
