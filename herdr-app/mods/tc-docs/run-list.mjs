// Runs the command of the board's second list (board-source.js), and prints and ends with what that did:
//
//   node run-list.mjs <ms> <program> [args...]
//
// Herdr stops only the program it started. One that hangs on a program of its own, like a script that waits for `gh`, would leave that running,
// one more every ten minutes. Here all it started ends with it, after `ms` or once it has printed far more than a board shows. It's started
// straight, with no shell.

import { spawn } from "node:child_process";

const MOST = 8 << 20; // Bytes, all that Herdr would take.

const [ms, program, ...args] = process.argv.slice(2),
  isWindows = process.platform === "win32",
  // Where it's not Windows it has a group of its own, which ends as one. Windows ends what this started as this does.
  child = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"], detached: !isWindows, windowsHide: true });
const said = { stdout: [], stderr: [] };
let room = MOST;

function end(why) {
  try {
    if (isWindows) child.kill();
    else process.kill(-child.pid, "SIGKILL");
  } catch {
    /* It's over already, or never began. */
  }
  process.stderr.write(`${why}\n`, () => process.exit(1));
}
for (const name of ["stdout", "stderr"])
  child[name].on("data", (some) => {
    room -= some.length;
    if (room < 0) end("it printed far more than a board shows");
    else said[name].push(some);
  });
child.on("error", ({ message }) => end(message));
child.on("close", (code) => {
  process.stderr.write(Buffer.concat(said.stderr));
  process.stdout.write(Buffer.concat(said.stdout), () => process.exit(code ?? 1));
});
setTimeout(() => end(`it took longer than ${Math.round(ms / 1000)} seconds`), Number(ms));
for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, () => end("it was stopped"));
