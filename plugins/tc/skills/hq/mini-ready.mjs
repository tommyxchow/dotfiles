import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

const [address, name, session, bash, hc] = process.argv.slice(2);
// A shell stand-in on Windows needs the same Bash the caller used.
const script = process.platform === "win32" && !/\.exe$/i.test(hc) && !existsSync(`${hc}.exe`);
const until = performance.now() + 20_000;
// Mini can report live during startup and exit a second later.
await wait(2000);
for (let attempt = 0; ; attempt++) {
  const left = Math.ceil(until - performance.now());
  if (left <= 0) process.exit(1);
  try {
    const args = ["get", address, "--json"];
    const info = JSON.parse(
      execFileSync(script ? bash : hc, script ? [hc, ...args] : args, {
        windowsHide: true,
        timeout: Math.min(left, 4000),
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
    if (info.state === "finished") process.exit(1);
    if (info.state === "live") {
      const argv = info.argv?.slice(-3);
      process.exit(
        info.address === address &&
          info.name === name &&
          argv?.[0] === "mini" &&
          argv[1] === "-s" &&
          argv[2] === session
          ? 0
          : 1,
      );
    }
  } catch {} // An unreadable answer can settle, and this read starts nothing.
  if (attempt === 3) process.exit(1);
  await wait(Math.min(500 * 2 ** attempt, Math.max(0, until - performance.now())));
}
