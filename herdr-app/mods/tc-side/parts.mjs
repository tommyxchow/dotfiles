// Which parts this computer is made of, for the card at the sidebar's foot (usage-foot.js), which runs it with Node about once a
// day, as the card opens, and keeps what it says:
//
//   node parts.mjs   { cpu: "Ryzen 7 7800X3D", gpu: "RTX 5090", ram: "32 GB", disk: "990 PRO 2TB" }
//
// Each is as short as people say it. One it can't find isn't in there. The graphics card is the one vitals.mjs reads, never the small
// one inside the processor, and the disk is the one with your home folder.

import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { cpus, homedir, totalmem } from "node:os";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = async (command, args) =>
  (await promisify(execFile)(command, args, { windowsHide: true, timeout: 15_000, maxBuffer: 1 << 25 })).stdout;

const GB = 2 ** 30;
const MARKS = /\((?:R|TM|C)\)|[®™©]/gi;
const tidy = (name) => name.replace(/\s+/g, " ").trim() || null;

// "13th Gen Intel(R) Core(TM) i7-13700K CPU @ 3.40GHz" and "AMD Ryzen 7 7840HS w/ Radeon 780M Graphics".
export const shortCpu = (name = "") =>
  tidy(
    name
      .replace(MARKS, " ")
      .replace(/^\s*\d+th Gen\b/i, "")
      .replace(/\s(?:@|w\/|with|- ).*$/i, "")
      .replace(/\b(?:AMD|Intel|Apple|Qualcomm|Processor|CPU|(?:\d+|\w+)-Cores?)\b/gi, " "),
  );
// "NVIDIA GeForce RTX 4070 Laptop GPU".
export const shortGpu = (name = "") =>
  tidy(
    name
      .replace(MARKS, " ")
      .replace(/\b(?:NVIDIA|GeForce|AMD|Intel|Graphics|GPU|Workstation Edition|Generation)\b/gi, " "),
  );
// "Samsung SSD 990 PRO 2TB". What only says it's a disk is no name.
export const shortDisk = (name = "") => {
  const its = tidy(
    name
      .replace(MARKS, " ")
      .replace(/\b(?:Samsung|Western Digital|WDC|Seagate|Crucial|Kingston|SK hynix|NVMe|SSD|HDD|Disk|Drive)\b/gi, " "),
  );
  return /\d/.test(its ?? "") ? its : null;
};

export function readWindowsParts(text) {
  const sticks = [...text.matchAll(/^ram (\d+)/gm)],
    bytes = sticks.reduce((sum, [, size]) => sum + Number(size), 0),
    [, disk] = /^disk (.+)$/m.exec(text) ?? [];
  return {
    ram: bytes ? `${Math.round(bytes / GB)} GB` : null,
    disk: disk ? shortDisk(disk) : null,
  };
}
// A Mac's graphics are a part of its chip, so what tells them apart is how many cores they have.
export const readMacCores = (text) => {
  const [, n] = /"gpu-core-count"\s*=\s*(\d+)/.exec(text) ?? [];
  return n ? `${n} cores` : null;
};

const ASKS = `
Get-CimInstance Win32_PhysicalMemory -Property Capacity | ForEach-Object { "ram $($_.Capacity)" }
$s = 'root/Microsoft/Windows/Storage'
$p = Get-CimInstance -Namespace $s MSFT_Partition -Filter "DriveLetter = '$env:HERDR_DISK'" -Property DiskNumber,DriveLetter
if ($p) { Get-CimInstance -Namespace $s MSFT_Disk -Filter "Number = $($p.DiskNumber)" -Property FriendlyName,Number | ForEach-Object { "disk $($_.FriendlyName)" } }`;
async function parts() {
  const mac = process.platform === "darwin",
    windows = process.platform === "win32";
  const [gpu, more] = await Promise.all([
    mac
      ? run("ioreg", ["-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"]).then(readMacCores, () => null)
      : run("nvidia-smi", ["--query-gpu=name", "--format=csv,noheader"]).then(
          (text) => shortGpu(text.split("\n")[0]),
          () => null,
        ),
    windows
      ? promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ASKS], {
          windowsHide: true,
          timeout: 15_000,
          env: { ...process.env, HERDR_DISK: /^[a-z]:/i.test(homedir()) ? homedir()[0] : "C" },
        }).then(
          ({ stdout }) => readWindowsParts(stdout),
          () => ({}),
        )
      : { ram: mac ? `${Math.round(totalmem() / GB)} GB` : null },
  ]);
  return Object.fromEntries(
    Object.entries({ cpu: shortCpu(cpus()[0]?.model), gpu, ...more }).filter(([, name]) => name),
  );
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  process.stdout.write(JSON.stringify(await parts()));
