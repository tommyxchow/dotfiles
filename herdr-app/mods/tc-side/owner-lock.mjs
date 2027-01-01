// HQ, the sidebar and the two close writers share these locks. Never steal one by age.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const format = /^([1-9]\d*)-(\d+)-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
// A busy Windows machine can take over five seconds to start PowerShell.
// Give a timed-out read one longer try. The Stop hook has only ten seconds
// for both owners and the reply, which it already saved under a pending name.
let lookupMs = 5000,
  retryMs = 10000;
// null means gone. An unreadable start is an error, never evidence of an exit.
function started(pid, expected) {
  if (!Number.isSafeInteger(pid) || pid < 1 || pid > 2147483647) throw Error("invalid lock owner");
  try {
    return readStart(pid, lookupMs, expected);
  } catch (error) {
    if (!retryMs || error.code !== "ETIMEDOUT") throw error;
    return readStart(pid, retryMs, expected);
  }
}

function readStart(pid, timeout, expected) {
  const windows = process.platform === "win32";
  let useCim = false;
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error.code === "ESRCH") return null;
    if (error.code !== "EPERM" || !expected) throw error;
    // Windows can report a service's creation date even when StartTime is private.
    useCim = windows;
  }
  const text = execFileSync(
    windows ? "powershell.exe" : "/bin/ps",
    windows
      ? [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          useCim
            ? `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" -Property CreationDate).CreationDate.ToUniversalTime().Ticks`
            : `[Diagnostics.Process]::GetProcessById(${pid}).StartTime.ToUniversalTime().Ticks`,
        ]
      : ["-p", String(pid), "-o", "lstart="],
    {
      encoding: "utf8",
      windowsHide: true,
      timeout,
      stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, LC_ALL: "C" },
    },
  ).trim();
  const time = windows ? text : String(Date.parse(text));
  if (!/^[1-9]\d+$/.test(time)) throw Error("unknown process start");
  // CIM has lower precision and can round across a second boundary.
  if (useCim) {
    const ticks = BigInt(time) - BigInt(expected);
    if (ticks > -10_000_000n && ticks < 10_000_000n) return expected;
  }
  return time;
}

let ownStart;
function owner(pid) {
  const start = pid === process.pid ? (ownStart ??= started(pid)) : started(pid);
  if (!start) throw Error("owner exited");
  return `${pid}-${start}-${randomUUID()}`;
}

// Remove only the exact marker we saw. A competing takeover gets a different name.
export function releaseLock(lock, token) {
  if (!format.test(token)) throw Error("invalid lock marker");
  try {
    unlinkSync(join(lock, token));
    rmdirSync(lock);
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY"].includes(error.code)) throw error;
  }
}

export function locked(lock) {
  try {
    const stat = lstatSync(lock, { throwIfNoEntry: false });
    if (!stat) return false;
    if (!stat.isDirectory()) return true;
    const names = readdirSync(lock),
      match = names.length === 1 && format.exec(names[0]);
    if (!names.length) {
      rmdirSync(lock);
      return false;
    }
    if (!match) return true;
    const marker = lstatSync(join(lock, names[0]));
    if (!marker.isFile() || marker.nlink !== 1 || marker.size !== 0) return true;
    if (Number(match[1]) === process.pid && ownStart === match[2]) return true;
    const start = started(Number(match[1]), match[2]);
    if (start === match[2]) return true;
    releaseLock(lock, names[0]);
    return false;
  } catch {
    return true;
  }
}

export function takeLock(lock, token = owner(process.pid)) {
  if (!format.test(token) || locked(lock)) return null;
  // Publish the marker and directory together. A live directory is never empty.
  const next = `${lock}.${token}`;
  mkdirSync(next);
  try {
    writeFileSync(join(next, token), "", { flag: "wx" });
    renameSync(next, lock);
    return token;
  } catch (error) {
    releaseLock(next, token);
    if (lstatSync(lock, { throwIfNoEntry: false })) return null;
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , action, lock, who, wait, mode] = process.argv;
  if (action === "check") process.exitCode = locked(lock) ? 1 : 0;
  else if (action === "take") {
    if (mode === "--stop-hook") {
      lookupMs = 2000;
      retryMs = 0;
    }
    let token, until;
    try {
      token = format.test(who) ? who : owner(Number(who));
    } catch (error) {
      console.error(
        error.code === "ETIMEDOUT"
          ? `Couldn't read the lock owner's start time in ${(lookupMs + retryMs) / 1000} seconds.`
          : "Couldn't identify the lock owner.",
      );
      process.exit(1);
    }
    while (!takeLock(lock, token)) {
      // A writer can finish during the first lookup. Allow a retry after it.
      until ??= performance.now() + Number(wait || 0);
      if (performance.now() >= until) process.exit(1);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
    process.stdout.write(token);
  }
}
