// The program that moves the pointer inside one private window, for win.mjs and stress.mjs: what to start and with what, or null on a Mac, which
// asks the person before a program may do that.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const pointerFor = (pid, platform = process.platform) =>
  ({
    win32: [
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "pointer.ps1"), "-ProcessId", pid],
    ],
    linux: ["bash", [join(here, "pointer.sh"), pid]],
  })[platform] ?? null;
