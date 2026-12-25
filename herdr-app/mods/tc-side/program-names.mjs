// What the programs that show up as the busiest are, in plain words, for the card at the sidebar's foot. vitals.mjs asks `plainName`.
// What isn't here is called what it calls itself (a Windows program's own description, a Mac app's name), or else by its file.
// Files are in lower case and without .exe. To add one, look at the card for a name that says nothing.

/** @type {[string, string[]][]} */
const NAMES = [
  // Windows
  ["Windows antivirus", ["msmpeng", "mpdefendercoreservice", "nissrv", "mpcmdrun", "defendersessionhelper"]],
  ["Windows services", ["svchost", "services"]],
  ["Windows and its drivers", ["system", "registry", "csrss"]],
  ["Memory compression", ["memory compression"]],
  ["Drawing windows", ["dwm"]],
  ["Taskbar and File Explorer", ["explorer"]],
  ["Windows search", ["searchindexer", "searchprotocolhost", "searchfilterhost", "searchhost"]],
  ["Windows system reports", ["wmiprvse"]],
  ["Windows updates", ["tiworker", "trustedinstaller", "mousocoreworker", "usoclient"]],
  ["Windows sign-in", ["lsass", "winlogon", "logonui"]],
  ["Windows tasks", ["taskhostw", "backgroundtaskhost"]],
  ["Windows sound", ["audiodg"]],
  ["Crash reports", ["werfault", "reportcrash"]],
  ["Compiling .NET", ["ngen", "ngentask", "mscorsvw"]],
  ["Linux (WSL)", ["vmmemwsl", "vmmem"]],
  ["NVIDIA driver", ["nvcontainer", "nvdisplay.container"]],
  ["MSI Afterburner", ["msiafterburner"]],
  // macOS
  ["Drawing windows", ["windowserver"]],
  ["Spotlight search", ["mds", "mds_stores", "mdworker", "mdworker_shared", "spotlight", "corespotlightd"]],
  ["Mac antivirus", ["xprotect", "xprotectservice", "xprotectremediator", "xprotectbehaviorservice", "syspolicyd"]],
  ["macOS and its drivers", ["launchd"]],
  ["Photos library", ["photoanalysisd", "photolibraryd", "mediaanalysisd"]],
  ["Time Machine backup", ["backupd"]],
  ["iCloud", ["bird", "cloudd", "fileproviderd"]],
  ["Mac sound", ["coreaudiod"]],
  // Ours, on both
  ["Herdr", ["herdr-app"]],
  ["Herdr's sessions", ["herdr-core", "hc"]],
  ["Claude Code", ["claude"]],
  ["OpenCode", ["opencode"]],
  ["Codex", ["codex"]],
];
// What a session runs its commands with. One of these whose starter is gone still counts as a session's (`ofSessions` in vitals.mjs).
/** @type {[string, string[]][]} */
const TOOLS = [
  ["Node scripts", ["node", "bun", "deno"]],
  ["Python scripts", ["python", "python3", "pythonw"]],
  ["Shell scripts", ["bash", "sh", "zsh", "dash", "timeout"]],
  ["PowerShell", ["powershell", "pwsh"]],
  ["Command windows", ["cmd", "conhost", "openconsole"]],
  ["Git", ["git", "git-remote-https"]],
  ["Searching files", ["rg", "grep", "find", "fd"]],
  ["Video tools", ["ffmpeg", "ffprobe"]],
];
const byFile = (all) => new Map(all.flatMap(([name, files]) => files.map((file) => [file, name])));
const KNOWN = byFile([...NAMES, ...TOOLS]),
  RUN_BY_SESSIONS = byFile(TOOLS);

export const isTool = (file) => RUN_BY_SESSIONS.has(file.toLowerCase());
export const isKnown = (file) => KNOWN.has(file.toLowerCase());
// `own` is what the program says of itself. What's in brackets at its end, or a trademark, says nothing here.
export const plainName = (file, own = "") =>
  KNOWN.get(file.toLowerCase()) ||
  own
    .replace(/\((?:R|TM|C)\)|[®™©]/gi, "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/\.exe$/i, "")
    .replace(/\s+/g, " ")
    .trim() ||
  file;
