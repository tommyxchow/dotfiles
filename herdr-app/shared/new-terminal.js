// Where a new terminal starts, for everything of ours that makes one: the + and its agents, New space, search, and their keys.
// Herdr takes the folder of the terminal you're in, and your home folder where there's none. An agent in your home folder can reach
// everything you have, so that one never wins while there's a folder for projects.

import { home, run, spaces } from "herdr";
import { focused } from "./one-read.js";
import { isFolder } from "./open-file.js";
import { linux } from "./where.js";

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

// Whether that folder is there takes a moment to find out, and a menu is gone by then. So it's looked up ahead, once for every panel,
// and again after each use.
const known = (globalThis.tcProjects ??= { folder: null });
export async function lookForProjects() {
  const folder = `${plain(home())}/${PROJECTS}`;
  // With the sessions in a Linux on this PC, a folder of Windows is no place for them.
  known.folder = !(linux() && /^[a-z]:/i.test(folder)) && (await isFolder(folder)) ? folder : null;
}
function inFolder(isHere, its = null) {
  lookForProjects().catch(() => {});
  if (!isHere) return {}; // Another computer has folders of its own.
  const away = spaces().find((one) => one.active)?.machine,
    folder = startsIn([away ? null : focused()?.cwd, its], home(), known.folder);
  return folder ? { folder } : {};
}
export function newTab(args = {}) {
  const to = spaces().find((one) => (args.space ? one.id === args.space : one.active));
  run("tab.new", { ...args, ...inFolder(!to?.machine, to?.folder) }); // From a page of ours, a project's space keeps to its own folder.
}
// `machine` is "" for this computer, and with none it's the one you're on.
export function newSpace(args = {}) {
  const machine = args.machine ?? spaces().find((one) => one.active)?.machine;
  run("space.new", { ...args, ...inFolder(!machine) });
}
