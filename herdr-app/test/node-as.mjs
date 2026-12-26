// Other programs for a test: one that stands in for a real one, like `gh`, and code that runs ahead of a script it starts.
import { execFileSync } from "node:child_process";
import { copyFileSync, linkSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempFolder } from "./temp-folder.mjs";

// A second name for the same file, since a copy is around 100 MB each time and a virus scanner reads it all. Windows refuses one to another
// drive, or to a program an admin installed, and only then is it copied.
function named(program, path) {
  try {
    linkSync(program, path);
  } catch {
    copyFileSync(program, path);
  }
}

// What runs this test under another program's name, for one that's asked for something by a word: it runs the file of that name in the
// folder it's started in.
export const nodeAs = (path) =>
  process.platform === "win32" ? named(process.execPath, `${path}.exe`) : symlinkSync(process.execPath, path);

// A program at `path` that runs `code` with what it's given, in `process.argv.slice(2)`. On Windows, where only a real program will do, Bun
// makes one that runs the file beside it, once for each test file. `ending` is for a program that isn't an .exe there.
let runsBeside;
export function standIn(path, code, ending = ".exe") {
  if (process.platform !== "win32") return writeFileSync(path, `#!${process.execPath}\n${code}`, { mode: 0o755 });
  if (!runsBeside) {
    const dir = tempFolder("stand-in-");
    runsBeside = join(dir, "beside.exe");
    writeFileSync(join(dir, "beside.cjs"), `require(process.execPath.replace(/\\.\\w+$/, ".cjs"));`);
    execFileSync("bun", ["build", "--compile", `--outfile=${runsBeside}`, join(dir, "beside.cjs")], { stdio: "pipe" });
  }
  writeFileSync(`${path}.cjs`, code);
  named(runsBeside, `${path}${ending}`);
}

// What to add to the environment `env` for a script that first runs the module at this address, in Node and in Bun. Bun takes a
// file's address for its path, so a ~ or a space written as %7E or %20 isn't found, but it does import one.
export const runsFirst = (url, env = process.env) => ({
  NODE_OPTIONS: `${env.NODE_OPTIONS ?? ""} --import=${url}`,
  BUN_OPTIONS: `${env.BUN_OPTIONS ?? ""} --preload=${url.startsWith("file:") ? `data:text/javascript,import%22${encodeURIComponent(url)}%22` : url}`,
});
