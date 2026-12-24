// Modified by tc from Herdr's command palette (frame/palette, version in mod.json), under the Apache License 2.0
// (herdr-app/LICENSE in the dotfiles repo). Every command by name, as data, with its key. Changes here:
// - Each command has an icon and a plain name, and a word Herdr's own name had still finds it.
// - Fewer, larger groups, by what you're doing: what moves you around is one of them, and so is what changes the look.
// - Scrolling and selecting in a terminal say what they do, since Herdr's bare "Scroll terminal" only fails.
// - Closing or renaming a tab, a pane or a space asks in our own box (shared/close-tab.js, shared/rename.js).
// - The pages of tc-docs aren't listed as a mod's commands, since they're a group of their own (places.js).
// - Herdr's own list is in here, so nothing it has is out of reach.

import { readdir, readFile } from "fs/promises";
import { commands, layouts, run, settings, shared, themes, window as win } from "herdr";
import { closeHere } from "./shared/close-tab.js";
import { openDialog } from "./shared/dialog.js";
import { renameHere } from "./shared/rename.js";
import { formatShortcut } from "./shared/shortcut.js";
import { HERDRS } from "./shared/search.js";
import { MOD as PAGES_MOD } from "./shared/pages.js";

const CHROME = (name) => `mods/workspace-chrome/${name}.svg`,
  DOCS = (name) => `mods/tc-docs/${name}.svg`,
  OWN = (name) => `mods/tc-search/${name}.svg`;

// The order the groups stand in while nothing is typed. "More" has what a mod adds under a group of its own name.
export const GROUPS = [
  "Tab commands",
  "Pane commands",
  "Space commands",
  "Move around",
  "Terminal commands",
  "Look",
  "Herdr",
  "More",
];
// Where a command Herdr adds later goes, by its first word, until it has a line below.
const GROUP_OF = {
  tab: "Tab commands",
  pane: "Pane commands",
  space: "Space commands",
  terminal: "Terminal commands",
  agent: "Move around",
  layout: "Look",
};

const SIDES = ["left", "right", "up", "down"];
// [command, arguments, group, name, words that find it too, icon]. An icon says what the command does, so the ones that do
// the same thing to a tab, a pane and a space share one, and no two that do different things do.
const NAMED = [
  ["tab.new", {}, "Tab commands", "New tab", "agent task", CHROME("plus")],
  ["tab.rename", {}, "Tab commands", "Rename tab", "", CHROME("square-pen")],
  ["tab.close", {}, "Tab commands", "Close tab", "kill", CHROME("x")],
  ["pane.split", { direction: "right" }, "Pane commands", "Split right", "pane vertical", CHROME("panel-right")],
  ["pane.split", { direction: "down" }, "Pane commands", "Split down", "pane horizontal", CHROME("panel-bottom")],
  ["pane.zoom", {}, "Pane commands", "Zoom pane", "maximize fullscreen", OWN("expand")],
  ["pane.rename", {}, "Pane commands", "Rename pane", "", CHROME("square-pen")],
  ...SIDES.map((side) => [
    "pane.swap",
    { direction: side },
    "Pane commands",
    `Swap pane ${side}`,
    "move",
    OWN(side === "left" || side === "right" ? "arrow-left-right" : "arrow-up-down"),
  ]),
  ["pane.close", {}, "Pane commands", "Close pane", "kill", CHROME("x")],
  ["space.new", {}, "Space commands", "New space", "workspace", CHROME("plus")],
  ["space.rename", {}, "Space commands", "Rename space", "workspace", CHROME("square-pen")],
  ["space.close", {}, "Space commands", "Close space", "workspace kill", CHROME("x")],
  ["mod.open", { name: "picker" }, "Move around", "Go to space or tab…", "switch jump find", CHROME("layers")],
  ["agent.next", {}, "Move around", "Next agent", "", DOCS("arrow-down")],
  ["agent.prev", {}, "Move around", "Previous agent", "", DOCS("arrow-up")],
  ["tab.next", {}, "Move around", "Next tab", "", DOCS("arrow-right")],
  ["tab.prev", {}, "Move around", "Previous tab", "", DOCS("arrow-left")],
  ["space.next", {}, "Move around", "Next space", "workspace", DOCS("arrow-down")],
  ["space.prev", {}, "Move around", "Previous space", "workspace", DOCS("arrow-up")],
  ...SIDES.map((side) => [
    "pane.go",
    { direction: side },
    "Move around",
    `Focus pane ${side}`,
    "move go",
    OWN(`square-arrow-${side}`),
  ]),
  ["terminal.open", {}, "Terminal commands", "New terminal", "shell", CHROME("terminal")],
  ["terminal.search", {}, "Terminal commands", "Find in terminal", "search", CHROME("search")],
  ["terminal.copy", {}, "Terminal commands", "Copy", "clipboard terminal", DOCS("copy")],
  ["terminal.paste", {}, "Terminal commands", "Paste", "clipboard terminal", OWN("clipboard")],
  [
    "terminal.paste_image",
    {},
    "Terminal commands",
    "Paste image",
    "clipboard terminal picture",
    "mods/tc-files/image.svg",
  ],
  ["terminal.select_all", {}, "Terminal commands", "Select all", "terminal", OWN("text-select")],
  ["terminal.select", {}, "Terminal commands", "Start selecting at the cursor", "select terminal", OWN("text-cursor")],
  ["terminal.clear_selection", {}, "Terminal commands", "Clear selection", "terminal", OWN("eraser")],
  ["terminal.scroll", { to: "top" }, "Terminal commands", "Scroll to top", "terminal history", OWN("arrow-up-to-line")],
  [
    "terminal.scroll",
    { to: "bottom" },
    "Terminal commands",
    "Scroll to bottom",
    "terminal history",
    OWN("arrow-down-to-line"),
  ],
  ["app.zoom_in", {}, "Look", "Zoom in", "bigger font size", OWN("zoom-in")],
  ["app.zoom_out", {}, "Look", "Zoom out", "smaller font size", OWN("zoom-out")],
  ["app.zoom_reset", {}, "Look", "Reset zoom", "font size", OWN("rotate-ccw")],
  ["layout.switch", {}, "Look", "Next layout", "look switch", OWN("layout-template")],
  ["layout.reset", {}, "Look", "Reset layout", "new version default restore herdr's", OWN("rotate-ccw")],
  ["layout.clone", {}, "Look", "Duplicate layout", "clone copy customize", OWN("copy-plus")],
  ["mod.clone", {}, "Look", "Duplicate mod", "clone copy customize", OWN("copy-plus")],
  ["app.settings", {}, "Herdr", "Settings", "preferences options config look font theme sound", CHROME("settings")],
  ["app.help", {}, "Herdr", "Keyboard shortcuts", "keys keybindings help", OWN("keyboard")],
  [HERDRS.name, HERDRS.args, "Herdr", "Herdr's own command list", "palette original", OWN("command")],
  ["app.whats_new", {}, "Herdr", "What's new", "release changes news update", OWN("gift")],
  ["app.welcome", {}, "Herdr", "Welcome", "intro start onboarding", OWN("info")],
  ["app.feedback", {}, "Herdr", "Send feedback to Herdr", "bug report", DOCS("message-square")],
  ["app.check_updates", {}, "Herdr", "Check for updates", "version", OWN("refresh-cw")],
  ["app.download_update", {}, "Herdr", "Download the update", "version", OWN("download")],
  ["app.update", {}, "Herdr", "Restart to update", "version app", OWN("power")],
  ["app.update_core", {}, "Herdr", "Update herdr-core", "version hc", OWN("circle-arrow-up")],
  ["app.restart", {}, "Herdr", "Restart Herdr", "app", OWN("power")],
  ["window.minimize", {}, "Herdr", "Minimize window", "", CHROME("minus")],
  ["window.maximize", {}, "Herdr", "Maximize window", "restore", CHROME("square")],
  ["app.reset", {}, "Herdr", "Reset to the default screen", "escape hatch broken restore", OWN("rotate-ccw")],
  ["window.close", {}, "Herdr", "Close window", "quit", CHROME("x")],
  ["app.quit", {}, "Herdr", "Quit Herdr", "exit", OWN("log-out")],
];

// Commands that act on something you point at (ids, terminals): not for a list.
const HIDDEN = new Set([
  "space.move",
  "tab.move",
  "space.select",
  "tab.select",
  "pane.focus",
  "terminal.keep",
  "terminal.park",
  "terminal.kill",
  "terminal.show",
  "agent.focus",
  "layout.set",
  "layout.toggle",
  "layout.show",
  "layout.hide",
  "layout.resize",
  "layout.select",
  "mod.open",
  "overlay.close",
  "tab.settle",
  "tab.unsettle",
  "app.hide",
  "app.hide_others",
  "app.show_all",
  "app.theme",
]);

// Commands that end or undo something: never first in the list next time, where one Enter would run them again.
const CLOSES = new Set(["tab.close", "pane.close", "space.close"]);
export const ONCE = new Set([
  "tab.close",
  "pane.close",
  "space.close",
  "window.close",
  "layout.reset",
  "app.reset",
  "app.restart",
  "app.update",
  "app.quit",
]);

const capital = (words) => words.charAt(0).toUpperCase() + words.slice(1);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const TARGET_ARGS = new Set(["id", "pane", "space", "terminal", "target"]);

// The `palette` list of each mods/<name>/mod.json. Ones that can't be read are skipped.
export async function modPalettes(root) {
  const dir = `${root}/mods`,
    found = [];
  let names;
  try {
    names = new Set((await readdir(dir)).filter((n) => !n.startsWith(".")).sort());
  } catch {
    return found;
  }
  for (const mod of names) {
    try {
      const list = JSON.parse(await readFile(`${dir}/${mod}/mod.json`, "utf8")).palette;
      if (!Array.isArray(list)) continue;
      for (const p of list) {
        if (!isObject(p)) continue;
        if (p.command === "mod.open") {
          try {
            if (!names.has(p.args?.name) || !(await readdir(`${dir}/${p.args.name}`)).includes("main.js")) continue;
          } catch {
            continue;
          }
        }
        found.push({ ...p, mod });
      }
    } catch {
      /* No mod.json, or one that isn't JSON. */
    }
  }
  return found;
}

// Checks only the shape here. The command still checks its arguments and what they point at.
function modEntry(p, known) {
  if (typeof p.title !== "string" || !p.title.trim() || typeof p.command !== "string") return null;
  const args = p.args ?? {};
  if (!isObject(args)) return null;
  const c = known.get(p.command);
  if (c) {
    const names = c.args.map((a) => a.name);
    for (const [k, v] of Object.entries(args))
      if (!names.includes(k) || (TARGET_ARGS.has(k) && v != null && typeof v !== "string")) return null;
    for (const { name, required } of c.args) {
      if (!required || (name === "name" && p.command.endsWith(".rename") && args.name == null)) continue;
      if (args[name] == null || (typeof args[name] === "string" && !args[name].trim())) return null;
    }
  } else {
    const at = p.command.indexOf(".");
    if (at < 1 || p.command.slice(0, at) !== p.mod || !p.command.slice(at + 1).trim() || Object.keys(args).length)
      return null;
  }
  const own = typeof p.group === "string" ? p.group.trim() : "";
  return {
    name: p.command,
    args,
    group: "More",
    title: p.title,
    words: `${typeof p.words === "string" ? p.words : ""} ${p.mod} ${own}`,
    icon: CHROME("layers"),
    given: c?.args,
  };
}

// A command with its arguments as one string, whatever order they came in.
const idOf = (name, args) =>
  `${name}:${JSON.stringify(args, (_k, value) =>
    isObject(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, value[k]]),
        )
      : value,
  )}`;

const LAYOUTS = { main: "Herdr", terminals: "Terminals", win98: "Herdr 98" };

// Every command there is now, each { id, name, args, group, title, words, icon }.
export function commandList(mods = []) {
  const known = new Map(commands().map((c) => [c.name, c])),
    mac = win()?.platform === "macos";
  const list = NAMED.filter(([name]) => known.has(name) && !(mac && name.startsWith("window."))).map(
    ([name, args, group, title, words, icon]) => ({ name, args, group, title, words, icon }),
  );
  const shown = layouts();
  for (const l of shown)
    list.push({
      name: "layout.switch",
      args: { name: l },
      group: "Look",
      title: `Layout: ${LAYOUTS[l] ?? capital(l)}`,
      words: `look ${l}`,
      icon: OWN("layout-template"),
    });
  // `app.theme` sets the half of its theme's lightness, so only the themes that can show now are offered: dark ones in a
  // dark window, light ones in a light one. A theme named like a layout is that layout's own (as in Settings).
  const dark = Boolean(settings().dark);
  for (const { name, light } of themes()) {
    if (Boolean(light) === dark || (name !== shared("layout") && shown.includes(name))) continue;
    list.push({
      name: "app.theme",
      args: { name },
      group: "Look",
      title: `Theme: ${name.replace(/-/g, " ")}`,
      words: "colors look",
      icon: OWN("palette"),
    });
  }
  // Anything new in Herdr shows up too, until it gets a better name here.
  const named = new Set(NAMED.map(([name]) => name));
  for (const c of known.values()) {
    if (named.has(c.name) || HIDDEN.has(c.name) || c.args.some((a) => a.required && a.name !== "name")) continue;
    const [noun, verb] = c.name.split(".");
    list.push({
      name: c.name,
      args: {},
      group: GROUP_OF[noun] ?? "Herdr",
      title: capital(`${verb.replace(/_/g, " ")} ${noun}`),
      words: c.about,
      icon: CHROME("terminal"),
    });
  }
  const all = list.map((e) => ({ ...e, id: idOf(e.name, e.args) })),
    have = new Set(all.map((e) => e.id));
  for (const p of mods) {
    if (p.mod === PAGES_MOD) continue;
    const e = modEntry(p, known),
      id = e && idOf(e.name, e.args);
    if (!e || have.has(id)) continue;
    have.add(id);
    all.push({ ...e, id });
  }
  return all;
}

// The keys that run a command, written out, or "" with none. Only a global key is one you can press from anywhere.
export function keysOf(e, bound) {
  const [first, ...other] = Object.keys(e.args),
    value = e.args[first];
  let want = first === undefined ? e.name : null;
  if (typeof value === "string" || typeof value === "number") {
    const index = e.given?.some((a) => a.name === "index") && /^\+?\d+$/.test(String(value));
    const short = index
      ? first === "index" && Number.isSafeInteger(value) && value >= 0
      : first === e.given?.[0]?.name && typeof value === "string";
    if (!e.given || (!other.length && short)) want = `${e.name}:${value}`;
  }
  for (const { section, keys, action } of bound) {
    if (section !== "global") continue;
    if (action === want) return formatShortcut(keys, win()?.platform === "macos");
    if (e.given && action.startsWith("{")) {
      try {
        const { command, args = {} } = JSON.parse(action);
        if (command === e.name && idOf(command, args) === e.id)
          return formatShortcut(keys, win()?.platform === "macos");
      } catch {
        /* Not one of ours to read. */
      }
    }
  }
  return "";
}

export function runCommand({ name, args }) {
  if (name === "mod.clone" && !args.name) {
    openDialog({
      title: "Duplicate mod",
      placeholder: "Name of the mod to copy",
      needed: true,
      action: "Duplicate",
      command: { name: "mod.clone", args: {} },
    });
  } else if (CLOSES.has(name)) closeHere(name);
  else if (name.endsWith(".rename") && !Object.keys(args).length) renameHere(name);
  else run(name, name === "layout.clone" && !args.name ? { name: shared("layout") ?? "main" } : args);
}
