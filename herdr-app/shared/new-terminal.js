// Where a new terminal starts, for everything of ours that makes one: the + and its agents, New space, search, and their keys.
// Herdr takes the folder of the terminal you're in, and your home folder where there's none. An agent in your home folder can reach
// everything you have, so that one never wins while there's a folder for projects.

import { home, run, spaces } from "herdr";
import { focused } from "./one-read.js";
import { isFolder } from "./open-file.js";
import { linux, linuxHome } from "./where.js";

// In your home folder. Change it here for another one.
export const PROJECTS = "Developer";

const plain = (path) => path.replace(/\\/g, "/").replace(/(?<=[^/:])\/+$/, ""),
  same = (path) => (/^[a-z]:/i.test(path) ? path.toLowerCase() : path);
// The first of `folders` that isn't your home folder or one it's in, else `projects`, and null to leave it to Herdr.
export function startsIn(folders, homeAt, projects) {
  const top = same(plain(homeAt));
  const isProject = (folder) => {
    const at = folder && same(plain(folder));
    return at && at !== top && !top.startsWith(at.endsWith("/") ? at : `${at}/`);
  };
  return folders.find(isProject) ?? projects;
}

// A menu can be gone by the time the answer comes back. The tab row looks ahead, then each press refreshes the answer.
const known = (globalThis.tcProjects ??= { folder: null }),
  pending = (known.pending ??= new Map()),
  LOOK_MS = 1000; // A first press waits at most a second before leaving the folder to Herdr.
export async function lookForProjects() {
  const distro = linux();
  if (distro) {
    const found = await linuxHome(PROJECTS, LOOK_MS);
    if (found && distro === linux()) known.linux = { ...found, distro };
    return;
  }
  const folder = `${plain(home())}/${PROJECTS}`;
  known.folder = (await isFolder(folder)) ? folder : null;
}
function start(command, args, machine, its = null) {
  if (machine) return run(command, args); // Another computer has folders of its own.
  const active = spaces().find((one) => one.active),
    folders = [active?.machine ? null : focused()?.cwd, its],
    distro = linux(),
    open = (folder) => run(command, folder ? { ...args, folder } : args);
  function inLinux() {
    const there = known.linux;
    if (there?.distro !== distro) return open(null);
    const here = folders.filter((path) => /^\/(?!\/)/.test(path)),
      projects = there.hasFolder ? `${plain(there.home)}/${PROJECTS}` : null;
    return open(startsIn(here, there.home, projects));
  }
  // The tab row may have found the folder while this press still waits for its own answer.
  const key = distro && JSON.stringify([distro, active?.id, command, args]),
    now = Date.now();
  for (const [id, until] of pending) if (until <= now) pending.delete(id);
  if (pending.has(key)) return;
  const checking = lookForProjects().catch(() => {});
  if (!distro) return open(startsIn(folders, home(), known.folder));
  if (known.linux?.distro === distro) return inLinux();
  // A reload can drop the answer, so a repeated press must be able to take over after the timeout.
  const until = now + LOOK_MS;
  pending.set(key, until);
  return checking.then(() => {
    if (pending.get(key) !== until) return;
    pending.delete(key);
    if (linux() === distro && spaces().find((one) => one.active)?.id === active?.id) inLinux();
  });
}
export function newTab(args = {}) {
  const to = spaces().find((one) => (args.space ? one.id === args.space : one.active));
  return start("tab.new", args, to?.machine, to?.folder);
}
// `machine` is "" for this computer, and with none it's the one you're on.
export function newSpace(args = {}) {
  const machine = args.machine ?? spaces().find((one) => one.active)?.machine;
  return start("space.new", args, machine);
}
