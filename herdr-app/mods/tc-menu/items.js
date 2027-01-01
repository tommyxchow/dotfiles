// What each menu lists, as data. A row is { id, label, icon, go } and any of: `hint` (dim words at its end), `line` (a
// divider over it), `title` (a small heading over it), `picked` (the one in use, with a check), `off` (there to be read, not picked), and `digit` (the number
// key that picks it). `icon` is the name of one in tc-docs, an icon's path or a drawn one. `copies` are words it copies
// instead of doing anything.

import { svg } from "gpui-kit";
import { exec, openOverlay, panes, readTextFile, run, spaces } from "herdr";
import { focused, setShared, shared, terminals } from "./shared/one-read.js";
import { apartRow, besideRows, tabSides } from "./shared/beside.js";
import { closePane, closeSpace, closeTab, holdsHq, removeWorktree } from "./shared/close-tab.js";
import { PLACES, besideWhat, isThere, openAt, openDoc, openPageTab, whyNot } from "./shared/open-page.js";
import { goToSession } from "./shared/doc-session.js";
import { dismiss } from "./shared/failures.js";
import { hiddenRepos, hideRepo, showRepo } from "./shared/hidden-repos.js";
import { DOC_LIST } from "./shared/docs-page.js";
import { called, isHq } from "./shared/session-name.js";
import { agentsHere, sendStillsTo, stillsGoTo, stillsPath, unsentStills } from "./shared/stills.js";
import { PAGES, pageAt, pageOf } from "./shared/pages.js";
import { openPage, outArrow } from "./shared/outward.js";
import { PANELS, openPanelTab } from "./shared/panel-tab.js";
import { pullOf } from "./shared/pull-address.js";
import { TO_SESSION, menuSays, showSays } from "./shared/work-rows.js";
import { programMark } from "./shared/program-mark.js";
import { rename } from "./shared/rename.js";
import { PIN, REVISIT, UNPIN, WAVED, WAVE_OFF } from "./shared/row-end.js";
import { STARTS, agentCommand } from "./shared/start-agent.js";
import { shortcutFor } from "./shared/shortcut.js";
import { ICON } from "./shared/look.js";
import { paneName } from "./shared/tab.js";
import { nameOf } from "./shared/titles.js";

const command = (label, icon, name, args, more) => ({
  id: `${name}-${args?.direction ?? args?.to ?? ""}`,
  label,
  icon,
  hint: shortcutFor(name, args && Object.values(args)[0]),
  go: () => run(name, args),
  ...more,
});
// HQ stays open whatever its × or a key would do, so this is the way to end it, and it asks first. No key is beside it, since none does.
const closes = (what, label, name, args, go) =>
  command(label, "x", name, args, {
    line: true,
    go,
    ...(holdsHq(what, Object.values(args)[0]) && { label: "Close HQ…", hint: "" }),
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
    here = panes().find((one) => one.pane === pane),
    inTab = Boolean(here),
    split = inTab && panes().some((one) => one.tab === here.tab && one.pane !== pane); // One alone fills the tab already.
  // Once they go to the program, Shift+right-click still opens this menu.
  const toProgram = term?.labels?.["herdr.right-click"] === "program";
  return [
    inTab && command("Rename", "square-pen", "pane.rename", { pane }, { go: () => rename("pane", pane) }),
    inTab && command("Split right", "panel-right", "pane.split", { direction: "right", pane }),
    inTab && command("Split down", "panel-bottom", "pane.split", { direction: "down", pane }),
    split &&
      command(here.zoomed ? "Show all panes" : "Zoom", here.zoomed ? "minimize-2" : "maximize-2", "pane.zoom", {
        pane,
      }),
    split && apartRow(pane),
    // Only to turn it off, once it's on. With no other row it's here too, since the menu would open empty.
    term &&
      (toProgram || (!inTab && !parent)) &&
      command(
        toProgram ? "Show this menu on right-click" : "Send right-clicks to the terminal",
        "terminal",
        "terminal.right_click",
        { terminal: term.address, to: toProgram ? "menu" : "program" },
      ),
    // A helper that was kept can go back under the agent that started it, still running.
    parent &&
      command(`Send back to ${called(nameOf(parent) || parent.address, parent.address)}`, "terminal", "terminal.park", {
        terminal: term.address,
      }),
    inTab && closes("pane", "Close pane", "pane.close", { pane }, () => closePane(pane, false, true)),
  ].filter(Boolean);
}

// The button beside where a session alone in its tab works (tc-tabs): what the strip over it has in a split.
export function strapRows({ pane }) {
  const { cwd, branch } = panes().find((one) => one.pane === pane) ?? {};
  return [
    command("Split right", "panel-right", "pane.split", { direction: "right", pane }),
    command("Split down", "panel-bottom", "pane.split", { direction: "down", pane }),
    cwd && { ...copies("Copy folder path", cwd), line: true },
    branch && { ...copies("Copy branch name", branch), id: "copy-branch", line: !cwd },
  ].filter(Boolean);
}

// The button that takes a still of the window: the doc they're all in, and who gets what you say on them.
export function stillRows(t) {
  const now = stillsGoTo(),
    // The list of docs can be a moment behind the first one.
    some = unsentStills() > 0 || (shared(DOC_LIST) ?? []).some(({ path }) => path === stillsPath()),
    agents = agentsHere().sort((a, b) => Number(isHq(b)) - Number(isHq(a)));
  return [
    {
      id: "stills-open",
      label: "Open Comments on Herdr",
      icon: "mods/tc-docs/file-text.svg",
      go: () => openDoc(stillsPath()),
      ...(!some && { off: true, hint: "none yet" }),
    },
    ...agents.map((k, i) => ({
      id: `stills-to-${k.address}`,
      label: called(isHq(k) ? "HQ" : nameOf(k) || k.address, k.address),
      icon: programMark(k.program ?? {}, ICON, t.foreground),
      go: () => sendStillsTo(k),
      ...(!i && { line: true, title: "Comments go to" }),
      ...(k === now && { picked: true }),
    })),
  ];
}

// An agent's row in the sidebar.
export const agentRows = ({ address, doc, pinned = null }) => [
  { id: "agent-session", label: "Go to session", icon: "terminal", go: () => goToSession(address) },
  {
    id: "agent-doc",
    label: "Open its doc",
    icon: "mods/tc-docs/file-text.svg",
    go: () => openDoc(doc),
    ...(!doc && { off: true, hint: "none yet" }),
  },
  ...(pinned === null
    ? []
    : [
        {
          id: "agent-pin",
          label: pinned ? UNPIN : PIN,
          icon: pinned ? "pin-off" : "pin",
          go: () => run("terminal.pin", { terminal: address, pinned: !pinned }),
        },
      ]),
];

// Work that's only on this computer, whose press shows its code (shared/work-rows.js).
export const changeRows = ({ address, folder }) => [
  {
    id: "change-session",
    label: TO_SESSION.label,
    icon: "terminal",
    go: () => goToSession(address),
    ...(!address && { off: true, hint: "none open" }),
  },
  copies("Copy folder path", folder),
];

// A push that CI failed, in the sidebar and on Home, and `stays` once it's dismissed, when its row has Undo. `go` is given the menu's own `cx`.
export const failureRows = (t, { failure, stays = false, repo = null }) => [
  {
    id: "failure-open",
    label: /\/\/github\.com\//.test(failure.url) ? "Open on GitHub" : "Open its page",
    icon: outArrow(t, t.muted).size(ICON),
    go: (cx) => openPage(failure.url, cx),
  },
  ...(stays ? [] : [{ id: "failure-dismiss", label: "Dismiss", icon: "x", go: (cx) => dismiss(failure, cx) }]),
  ...(repo ? [hides(repo), ...hiddenRows()] : []),
];

// A pull request in the sidebar and on Home, and the repos whose own are put away (shared/hidden-repos.js).
const hides = (repo) => ({ id: "pull-hide", label: menuSays(repo), icon: "eye-off", go: () => hideRepo(repo) });
export const pullRows = (t, { url, repo }) => [
  { id: "pull-open", label: "Open on GitHub", icon: outArrow(t, t.muted).size(ICON), go: (cx) => openPage(url, cx) },
  hides(repo),
  ...hiddenRows(),
];
// A link to one in a text (shared/open-pull.js, pressPull). The other panels can't hear this one, so it's told to open as a command,
// by the address without what a stranger can write after it.
export const pullLinkRows = (t, { url }) => [
  { id: "pull-open", label: "Open on GitHub", icon: outArrow(t, t.muted).size(ICON), go: (cx) => openPage(url, cx) },
  {
    id: "pull-changes",
    label: "Open in Changes",
    icon: "git-branch",
    go: () => run(`tc-docs.pull=${pullOf(url).url}`),
  },
];
export const hiddenRows = () =>
  hiddenRepos().map((name) => ({
    id: `pull-show-${name}`,
    label: showSays(name),
    icon: "eye",
    go: () => showRepo(name),
  }));

// A question you answered, in the sidebar: its doc, there, or its entry in Activity when the doc has gone since, as a press on its row does.
export const decidedRows = ({ path, id, entry }) => [
  {
    id: "decided-doc",
    label: REVISIT,
    icon: "mods/tc-docs/file-text.svg",
    // It has no owner, since the menu closes first.
    go: (cx) =>
      cx.spawn(
        async () => {
          const there = (await readTextFile(path).catch(() => null)) != null;
          run(there ? `tc-docs.read=${path}#${id}` : `tc-docs.activity=decided/${entry}`);
        },
        { owner: null },
      ),
  },
];

// A doc under Reads.
export const readRows = ({ path }) => [
  {
    id: "read-open",
    label: "Open it",
    icon: "mods/tc-docs/file-text.svg",
    go: () => run(`tc-docs.read-worth=${path}`),
  },
  {
    id: "read-off",
    label: WAVE_OFF,
    icon: "x",
    go: () => {
      setShared(WAVED, { path, at: Date.now() });
      run(`tc-docs.wave-off=${path}`);
    },
  },
];

// The way to put a thing elsewhere among its like without dragging it: a row for each side it can still go to.
const moveRows = (what, back, on, names = SIDEWAYS) =>
  [back, on].flatMap((go, i) =>
    go ? [{ id: `${what}-${i ? "on" : "back"}`, label: names[i], icon: ARROWS[names[i]], go }] : [],
  );
const ARROWS = {
  "Move left": "mods/tc-docs/arrow-left.svg",
  "Move right": "mods/tc-docs/arrow-right.svg",
  "Move up": "mods/tc-docs/arrow-up.svg",
  "Move down": "mods/tc-docs/arrow-down.svg",
};
const SIDEWAYS = ["Move left", "Move right"],
  UPRIGHT = ["Move up", "Move down"];

export const tabRows = ({ id }) => {
  const [back, on] = tabSides(id).map((there, i) => there && (() => run("tab.move", { id, by: i ? 1 : -1 })));
  return [
    command("Rename", "square-pen", "tab.rename", { id }, { go: () => rename("tab", id) }),
    ...moveRows("tab", back, on),
    ...besideRows(id),
    closes("tab", "Close tab", "tab.close", { id }, () => closeTab(id, false, true)),
  ];
};

// An open doc's tab, in the row over the page in `pane`.
// `back` and `on` are the docs it would stand before, one place earlier and one later: "" is the row's end, and null no place.
export const docTabRows = ({ key, pinned, pane, back = null, on = null }) => {
  const press = (command) => () => run(`tc-docs.to=${pane} press=${command}=${key}`),
    before = (next) => next !== null && (() => run(`tc-docs.to=${pane} press=place=${key}//${next}`));
  return [
    { id: "doc-pin", label: pinned ? UNPIN : "Pin", icon: pinned ? "pin-off" : "pin", go: press("pin") },
    ...moveRows("doc", before(back), before(on)),
    // A pinned one stays until it's unpinned.
    {
      id: "doc-close",
      label: "Close tab",
      icon: "x",
      line: true,
      go: press("close"),
      ...(pinned && { off: true, hint: "pinned" }),
    },
  ];
};

// Where one of our pages can go. One that's up in the shown tab moves there, and any other opens there. The four sides are of
// one pane, which the heading over them names.
export function placeRows(id) {
  const up = pageAt(id, focused()?.tab),
    { name } = pageOf(id),
    by = besideWhat(id),
    next =
      by &&
      paneName(
        by,
        terminals().find((one) => one.address === by.terminal),
      );
  return Object.entries(PLACES).map(([place, [icon, label]], i) => ({
    id: `place-${place}`,
    label,
    icon: `mods/tc-docs/${icon}.svg`,
    go: () => openAt(id, place),
    ...(!i && { title: up ? `Move ${name}` : `Open ${name}` }),
    ...(i === 1 && next && { title: `Next to ${next}` }),
    ...(up && isThere(up, place, by) && { hint: "now" }),
    ...(up && whyNot(up, place) && { off: true, hint: "nothing beside it" }),
  }));
}

// For something whose tooltip has words worth having, like a path cut short: a tooltip is gone before you could select them.
export const copyRows = ({ label, words }) => [copies(label, words)];
const copies = (label, words) => ({ id: "copy", label, icon: "mods/tc-docs/copy.svg", copies: words });
const branchOf = (id) => {
  const tabs = new Set((spaces().find((one) => one.id === id)?.tabs ?? []).map((tab) => tab.id));
  return panes().find((pane) => tabs.has(pane.tab) && pane.branch)?.branch;
};

// `git` is "main" for a repo's own checkout, "linked" for a worktree, null for neither.
// `back` and `on` are the spaces next to it that it can trade places with.
export const spaceRows = ({ id, back = null, on = null }, git, branch = git && branchOf(id)) => {
  const over = (other) =>
    other && (() => run("space.move", { id, index: spaces().findIndex((one) => one.id === other) + 1 }));
  return [
    command("Rename", "square-pen", "space.rename", { id }, { go: () => rename("space", id) }),
    ...moveRows("space", over(back), over(on), UPRIGHT),
    branch && copies("Copy branch name", branch),
    git && worktree("New worktree", "new", { space: id }, { width: 440, height: 260 }),
    git && worktree("Open worktree", "open", { space: id }, OPENING),
    git === "linked" && worktree("Remove worktree", "remove", null, null, { go: () => removeWorktree(id) }),
    { id: "color", label: "Color", colors: true },
    command("Close space", "x", "space.close", { id }, { line: true, go: () => closeSpace(id, true) }),
  ].filter(Boolean);
};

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

// The + button's: only what fills a tab, since the sidebar makes a space or a worktree. `known` is every agent Herdr knows, most picked first. One that isn't installed shows only when none is,
// so it's plain what's missing.
export function newRows(t, known, failed) {
  const space = spaces().find((one) => one.active)?.id;
  const agents = known.filter((agent) => STARTS.includes(agent.key)),
    installed = agents.filter((agent) => agent.installed),
    offered = installed.length || failed ? installed : agents;
  const agent = (one, i) => ({
    id: `agent-${one.key}`,
    label: one.name,
    icon: programMark(one, ICON, t.foreground),
    ...(one.installed
      ? {
          hint: i < 9 ? String(i + 1) : "",
          digit: i < 9 ? String(i + 1) : null,
          go: () => run("tab.new", { space, argv: agentCommand(one, space) }),
        }
      : { hint: "not installed", off: true }),
  });
  const list = offered.map(agent);
  if (failed) list.push({ id: "agents-failed", label: "Couldn't check for agents", off: true });
  else if (!agents.length) list.push({ id: "agents-checking", label: "Checking for agents…", off: true });
  return [
    {
      id: "terminal",
      label: "Terminal",
      icon: svg("mods/tc-docs/terminal.svg").size(ICON),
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
  ];
}
