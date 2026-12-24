// What each menu lists, as data. A row is { id, label, icon, go } and any of: `hint` (dim words at its end), `line` (a
// divider over it), `title` (a small heading over it), `off` (there to be read, not picked), and `digit` (the number
// key that picks it). `icon` is a workspace-chrome icon's name, an icon's path or a drawn one. `copies` are words it copies
// instead of doing anything.

import { image, svg } from "gpui-kit";
import { exec, openOverlay, panes, run, spaces, terminals } from "herdr";
import { closePane, closeSpace, closeTab, removeWorktree } from "./shared/close-tab.js";
import { openPageTab } from "./shared/docs-open.js";
import { called } from "./shared/hq.js";
import { PAGES } from "./shared/pages.js";
import { PANELS, openPanelTab } from "./shared/panel-tab.js";
import { rename } from "./shared/rename.js";
import { shortcutFor } from "./shared/shortcut.js";
import { ICON } from "./shared/look.js";

const command = (label, icon, name, args, more) => ({
  id: `${name}-${args?.direction ?? args?.to ?? ""}`,
  label,
  icon,
  hint: shortcutFor(name, args && Object.values(args)[0]),
  go: () => run(name, args),
  ...more,
});
const worktree = (label, action, props, size, more) => ({
  id: `worktree-${action}`,
  label,
  icon: "git-branch",
  go: () => openOverlay({ mod: "worktree", kind: "dialog", ...size, props: { ...props, action } }),
  ...more,
});
const OPENING = { width: 560, height: 480 };

// A terminal shown outside a tab (a layout's own block, a window) has no pane to split, zoom or close.
export function paneRows({ pane, terminal }) {
  const all = terminals(),
    term = all.find((one) => one.address === terminal),
    parent = term?.parent && all.find((one) => one.address === term.parent),
    inTab = panes().some((one) => one.pane === pane);
  // Once they go to the program, Shift+right-click still opens this menu.
  const toProgram = term?.labels?.["herdr.right-click"] === "program";
  return [
    inTab && command("Rename", "square-pen", "pane.rename", { pane }, { go: () => rename("pane", pane) }),
    inTab && command("Split right", "panel-right", "pane.split", { direction: "right", pane }),
    inTab && command("Split down", "panel-bottom", "pane.split", { direction: "down", pane }),
    inTab && command("Zoom", "square", "pane.zoom", { pane }),
    term &&
      command(
        toProgram ? "Use Herdr right-click menu" : "Send right-clicks to pane",
        "terminal",
        "terminal.right_click",
        { terminal: term.address, to: toProgram ? "menu" : "program" },
      ),
    // A helper that was kept can go back under the agent that started it, still running.
    parent &&
      command(`Send back to ${called(parent.name, parent.address) || parent.address}`, "terminal", "terminal.park", {
        terminal: term.address,
      }),
    inTab && command("Close pane", "x", "pane.close", { pane }, { line: true, go: () => closePane(pane) }),
  ].filter(Boolean);
}

export const tabRows = ({ id, space }) => [
  command("Rename", "square-pen", "tab.rename", { id }, { go: () => rename("tab", id) }),
  command("New tab", "plus", "tab.new", { space }),
  command("Close tab", "x", "tab.close", { id }, { line: true, go: () => closeTab(id) }),
];

// For something whose tooltip has words worth having, like a path cut short: a tooltip is gone before you could select them.
export const copyRows = ({ label, words }) => [copies(label, words)];
const copies = (label, words) => ({ id: "copy", label, icon: "mods/tc-docs/copy.svg", copies: words });
const branchOf = (id) => {
  const tabs = new Set((spaces().find((one) => one.id === id)?.tabs ?? []).map((tab) => tab.id));
  return panes().find((pane) => tabs.has(pane.tab) && pane.branch)?.branch;
};

// `git` is "main" for a repo's own checkout, "linked" for a worktree, null for neither.
export const spaceRows = ({ id }, git, branch = git && branchOf(id)) =>
  [
    command("Rename", "square-pen", "space.rename", { id }, { go: () => rename("space", id) }),
    branch && copies("Copy branch name", branch),
    git && worktree("New worktree", "new", { space: id }, { width: 440, height: 260 }),
    git && worktree("Open worktree", "open", { space: id }, OPENING),
    git === "linked" && worktree("Remove worktree", "remove", null, null, { go: () => removeWorktree(id) }),
    { id: "color", label: "Color", colors: true },
    command("Close space", "x", "space.close", { id }, { line: true, go: () => closeSpace(id) }),
  ].filter(Boolean);

export async function checkoutOf(id) {
  const space = spaces().find((one) => one.id === id),
    tabs = new Set((space?.tabs ?? []).map((tab) => tab.id));
  const cwd = panes().find((pane) => tabs.has(pane.tab) && pane.cwd)?.cwd || space?.folder;
  if (!cwd) return null;
  const read = (what) => exec("git", ["rev-parse", "--path-format=absolute", what], { cwd, on: space.machine });
  const [top, common] = await Promise.all([read("--show-toplevel"), read("--git-common-dir")]);
  if (top.code !== 0 || common.code !== 0) return null;
  return common.stdout.trim() === `${top.stdout.trim()}/.git` ? "main" : "linked";
}

// What else can fill a tab. One this space has a tab for already is gone to, so there's never a second.
const pages = [
  ...PAGES.map((page) => ({ ...page, go: openPageTab })),
  ...PANELS.map((panel) => ({ ...panel, go: openPanelTab })),
];

// The agents the + menu can start, by Herdr's own name for each (`key` in what knownAgents gives). Herdr knows about
// twenty and has no setting to leave one out, so this is that list: to have one back, add its name.
const STARTS = ["claude", "opencode"];

// The + button's. `known` is every agent Herdr knows, most picked first. One that isn't installed shows only when none is,
// so it's plain what's missing.
export function newRows(t, known, failed) {
  const space = spaces().find((one) => one.active)?.id,
    off = !space;
  const agents = known.filter((agent) => STARTS.includes(agent.key)),
    installed = agents.filter((agent) => agent.installed),
    offered = installed.length || failed ? installed : agents;
  const agent = (one, i) => ({
    id: `agent-${one.key}`,
    label: one.name,
    icon: one.tint ? svg(one.icon).size(ICON).text_color(t.foreground) : image(one.icon).size(ICON),
    ...(one.installed
      ? {
          hint: i < 9 ? String(i + 1) : "",
          digit: i < 9 ? String(i + 1) : null,
          go: () => run("tab.new", { space, argv: one.run }),
        }
      : { hint: "not installed", off: true }),
  });
  const list = offered.map(agent);
  if (failed) list.push({ id: "agents-failed", label: "Couldn't check which agents are installed", off: true });
  else if (!agents.length)
    list.push({ id: "agents-checking", label: "Checking which agents are installed…", off: true });
  const folder = panes().find((pane) => pane.focused)?.cwd;
  return [
    {
      id: "terminal",
      label: "Terminal",
      icon: svg("icons/shell.svg").size(ICON),
      hint: shortcutFor("tab.new"),
      go: () => run("tab.new", { space }),
    },
    ...list.map((row, i) => (i ? row : { ...row, title: "Start an agent" })),
    ...pages.map(({ id, name, icon, go }, i) => ({
      id: `page-${id}`,
      label: name,
      icon: svg(icon).size(ICON).text_color(t.muted),
      go: () => go(id),
      ...(!i && { title: "Open a page" }),
    })),
    command("New space", "plus", "space.new", undefined, { line: true }),
    worktree("New worktree", "new", { space, folder }, { width: 460, height: 280 }, { off }),
    worktree("Open worktree", "open", { space, folder }, OPENING, { off }),
  ];
}
