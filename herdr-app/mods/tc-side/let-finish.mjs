// Runs a program and gives back what it printed, but after `ms` stops waiting and leaves it to finish by itself. For gh,
// and git that asks GitHub: any gh command can first renew your sign-in, and one killed halfway signs you out.
// ../../badge.mjs, finish.mjs and tc-docs's look.mjs use it.
//
// On Windows a program started so that it outlives this one has no console, and then each program it starts, like gh's git,
// opens a window of its own over your work. So there this file runs in between, as `node let-finish.mjs <folder>
// <program> <arguments>`: it is the one left behind, and gives the program a hidden console, which what that starts shares. It runs in
// its own folder and only the program in the one it's for, since Bun takes settings and code from the folder it's in (bin/run-js).
import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Windows looks for a program in the folder it starts in before PATH, and that can be a cloned repo with a gh.exe of its own.
process.env.NoDefaultCurrentDirectoryInExePath = "1";

const SELF = fileURLToPath(import.meta.url);

// Fails with what was printed in `out` and `stderr`.
export const letFinish = (command, args, { cwd, env, ms = 10_000 } = {}) =>
  new Promise((resolve, reject) => {
    const [program, given, folder] =
      process.platform === "win32"
        ? [process.execPath, [SELF, cwd ?? process.cwd(), command, ...args], dirname(SELF)]
        : [command, args, cwd];
    const child = spawn(program, given, {
        cwd: folder,
        env,
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
        windowsHide: true,
      }),
      said = ["", ""];
    const fail = (message) => {
      clearTimeout(late);
      reject(Object.assign(new Error(message), { out: said[0], stderr: said[1] }));
    };
    const late = setTimeout(() => {
      for (const each of [child, child.stdout, child.stderr]) each.unref();
      fail(`no answer in ${ms / 1000} seconds`);
    }, ms);
    [child.stdout, child.stderr].forEach((from, i) =>
      from.setEncoding("utf8").on("data", (text) => {
        said[i] += text;
      }),
    );
    child.on("error", (error) => fail(error.message));
    child.on("close", (code) => {
      if (code !== 0) return fail(said[1].trim() || `it ended with code ${code}`);
      clearTimeout(late);
      resolve(said[0]);
    });
  });

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(SELF)) {
  spawn(process.argv[3], process.argv.slice(4), { cwd: process.argv[2], stdio: "inherit", windowsHide: true })
    .on("error", (error) => {
      console.error(error.message);
      process.exitCode = 127;
    })
    .on("close", (code) => {
      process.exitCode = code ?? 1;
    });
}
