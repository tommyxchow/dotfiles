// Loaded into record.mjs by its test: ends the program right after its KILL_AFTER-th change to a file, as a cut there would. With KILL_HALF, a write is
// cut off in its middle too, as on a full disk. With KILL_SAYS, it ends as usual and writes the changes it made to that file, by their names.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const { KILL_AFTER, KILL_HALF, KILL_SAYS } = process.env,
  write = fs.writeFileSync,
  CHANGES = ["writeFileSync", "appendFileSync", "renameSync", "rmSync", "unlinkSync", "linkSync", "mkdirSync"];
const made = [];
let within = false; // One of these calls another.
for (const name of CHANGES) {
  const real = fs[name];
  fs[name] = (...args) => {
    if (within) return real(...args);
    within = true;
    try {
      const isLast = made.push(name) === Number(KILL_AFTER);
      if (isLast && KILL_HALF && /File/.test(name)) args[1] = args[1].slice(0, args[1].length / 2);
      const gave = real(...args);
      if (isLast) process.kill(process.pid, "SIGKILL");
      return gave;
    } finally {
      within = false;
    }
  };
}
syncBuiltinESMExports();
if (KILL_SAYS) process.on("exit", () => write(KILL_SAYS, made.join(" ")));
