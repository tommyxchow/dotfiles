// A folder for a test or one of our tools to write in, gone once its program is over, also when it failed. A program that's killed can't
// clean up, so everything it made sits in one folder named for its process, and one that finishes an hour later or more takes that away.
// Anything of ours that needs a folder in Temp asks here, so nothing stays there for good.
import { lstatSync, mkdtempSync, readdirSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

// run-tests.sh names its own the same way, and runs this file by itself to clear old ones. Never with "dotfiles" in the name,
// since install-sweep.sh takes a link to any such path for one of ours.
const OURS = /^tc-tests-(\d+)-\w{6}$/;
// What a killed run started can go on for a while, so its folder stays until nothing has been added to it for this long.
const QUIET = 60 * 60 * 1000;
let temp, mine;
const made = [];
export function tempFolder(name) {
  temp ??= tmpdir(); // Kept from here on, since a test can point it elsewhere, before this or after.
  // Inside a run of run-tests.sh its folder covers this one too, and one more would make the path too long for Chrome on Linux.
  const covered = basename(temp) === "tmp" && OURS.test(basename(dirname(temp)));
  if (!covered) mine ??= mkdtempSync(join(temp, `tc-tests-${process.pid}-`));
  const dir = mkdtempSync(join(mine ?? temp, name));
  made.push(dir);
  return dir;
}
// The same, and what this file and the programs it starts put in Temp by themselves goes in there too, like a Chrome's profile.
export function ownTemp(name) {
  const dir = tempFolder(name);
  Object.assign(process.env, { TMPDIR: dir, TEMP: dir, TMP: dir });
  return dir;
}
// Only a process that is surely gone: one that can't be asked still runs.
export function gone(pid) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return error.code === "ESRCH";
  }
}
process.on("exit", () => {
  // One a program still holds open on Windows is left for a later run, since failing here would hide what the tests said.
  const attempt = (remove) => {
    try {
      remove();
    } catch {}
  };
  for (const dir of made) attempt(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  if (mine) attempt(() => rmdirSync(mine));
  attempt(() => {
    temp ??= tmpdir();
    for (const name of readdirSync(temp)) {
      const pid = OURS.exec(name)?.[1];
      if (!pid || !gone(Number(pid))) continue;
      attempt(() => {
        const dir = join(temp, name);
        if (Date.now() - lstatSync(dir).mtimeMs > QUIET) rmSync(dir, { recursive: true, force: true });
      });
    }
  });
});
