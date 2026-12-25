// Puts the panels' helpers on the side that sessions run on, since a program there can't start a script by its path in Windows:
//
//   node carry.mjs <machine>        one of Herdr's machines, as `hc machine ls` names it
//   node carry.mjs --wsl <distro>   the Linux that is "This computer" (shared/where.js)
//
// It sends the scripts beside this one, so both sides always run the same ones, and prints the folder they are in there. That's named
// for what's in it, so a panel still running an older version keeps its own. One nobody has asked for in a week goes.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// `mods` is the folder of all panels. A panel's own code runs in the window only, so it stays here.
export function helpers(mods) {
  const files = {};
  for (const mod of readdirSync(mods).filter((name) => name.startsWith("tc-")))
    for (const folder of [mod, `${mod}/shared`]) {
      let names = [];
      try {
        names = readdirSync(join(mods, folder));
      } catch {} // Not every panel has shared code.
      for (const name of names.sort())
        if (/\.m?js$/.test(name) && !/\.test\.|^(?:main|link)\.js$/.test(name))
          files[`${folder}/${name}`] = readFileSync(join(mods, folder, name), "utf8");
    }
  return files;
}

// What runs there, as `node -e`, with the folder's name after it. It's put in place whole, so nobody starts half of it.
export const UNPACK = `
const fs = require("fs"), path = require("path"), all = path.join(require("os").homedir(), ".local/share/herdr-panels"), to = path.join(all, process.argv[1]);
const files = JSON.parse(fs.readFileSync(0, "utf8"));
if (!fs.existsSync(to)) {
  fs.mkdirSync(all, { recursive: true });
  const next = fs.mkdtempSync(path.join(all, "."));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(next, name)), { recursive: true });
    fs.writeFileSync(path.join(next, name), text);
  }
  try { fs.renameSync(next, to); } catch (error) { fs.rmSync(next, { recursive: true }); if (!fs.existsSync(to)) throw error; }
}
fs.utimesSync(to, new Date(), new Date());
for (const name of fs.readdirSync(all)) {
  const old = path.join(all, name);
  try { if (Date.now() - fs.statSync(old).mtimeMs > 7 * 864e5) fs.rmSync(old, { recursive: true }); } catch {}
}
console.log(to);`;

// The program that runs another one there and feeds it what this one is given.
export const there = (where) =>
  where[0] === "--wsl"
    ? ["wsl.exe", ["-d", where[1], "--cd", "~", "-e"]]
    : ["hc", ["exec", "-i", "--on", where[0], "--"]];

export function carry(where, files, run = there(where)) {
  const text = JSON.stringify(files),
    name = createHash("sha256").update(text).digest("hex").slice(0, 16),
    [program, before] = run;
  return new Promise((resolve, reject) => {
    const child = execFile(
      program,
      [...before, "node", "-e", UNPACK, name],
      { encoding: "utf8", windowsHide: true, timeout: 25_000 },
      (error, stdout, stderr) =>
        error ? reject(new Error(stderr.trim().split("\n")[0] || error.message)) : resolve(stdout.trim()),
    );
    child.stdin.on("error", () => {}); // It ended before it read them all, and says why itself.
    child.stdin.end(text);
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const mods = join(dirname(realpathSync(process.argv[1])), "..");
  carry(process.argv.slice(2), helpers(mods)).then(console.log, (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
