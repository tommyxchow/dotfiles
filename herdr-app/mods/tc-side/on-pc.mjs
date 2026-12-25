// Runs one program in Windows for a panel whose "This computer" is a Linux (shared/where.js), as `node on-pc.mjs <request>`. The request
// is a file, { command, args, cwd, timeout, env }, and the answer goes beside it as <request>.out: { code, stdout, stderr }, as
// Herdr's own `exec` gives, or { error } when the program couldn't start.

import { spawn } from "node:child_process";
import { readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// How to start it. Explorer takes a comma for the end of a name that has no quotes, and Node puts them only around one with a space.
export function startOf(command, args) {
  const isExplorer = command === "explorer.exe";
  if (isExplorer && args.some((arg) => arg.includes('"')))
    throw new Error("Windows has no file with a quote in its name");
  return [
    command === "node" ? process.execPath : command, // Node itself is this one, whichever is first on PATH.
    isExplorer ? args.map((arg) => `"${arg}"`) : args,
    { windowsVerbatimArguments: isExplorer },
  ];
}

export function runIt({ command, args, cwd = homedir(), timeout = 25_000, env = {} }) {
  return new Promise((resolve) => {
    const [program, all, how] = startOf(command, args);
    const said = { stdout: [], stderr: [] },
      child = spawn(program, all, {
        ...how,
        cwd,
        env: { ...process.env, ...env },
        stdio: ["ignore", "pipe", "pipe"],
        timeout,
        windowsHide: true,
      });
    for (const from of ["stdout", "stderr"]) child[from].on("data", (bytes) => said[from].push(bytes));
    child.on("error", (error) => resolve({ error: error.message }));
    child.on("close", (code) =>
      resolve(
        code === null
          ? { error: `${command} took longer than ${timeout / 1000} s and was stopped` }
          : { code, stdout: `${Buffer.concat(said.stdout)}`, stderr: `${Buffer.concat(said.stderr)}` },
      ),
    );
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const file = process.argv[2];
  const answer = await runIt(JSON.parse(readFileSync(file, "utf8"))).catch((error) => ({ error: error.message }));
  writeFileSync(`${file}.next`, JSON.stringify(answer));
  renameSync(`${file}.next`, `${file}.out`);
  // A panel that's reloaded while it waits never reads its answer, so those go here.
  for (const name of readdirSync(dirname(file)).filter((one) => /^\d{13}-/.test(one))) {
    const old = join(dirname(file), name);
    if (Date.now() - (statSync(old, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) > 3600_000)
      rmSync(old, { force: true });
  }
}
