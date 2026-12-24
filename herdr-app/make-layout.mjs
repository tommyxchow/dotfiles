// Builds the `tc` layout: Herdr's own main layout with our mods in its places.
//
//   node herdr-app/make-layout.mjs <app home>/layouts/main.json <app version> [what custom.mjs wrote]
//
// Prints the layout; install.sh compares it with layouts/tc.json and writes it on a
// change. It starts from the app's main.json, so every change Herdr makes to its
// layout arrives on the next install, and swaps in tc-files and tc-changes for the
// panels, tc-tabs for the row of tabs over the sheet, tc-pane for the strip over each terminal, tc-menu for a right-click in one, tc-notice for the notices, and tc-side for the sidebar: its top, its lists, which are Inbox, spaces and agents, and its foot. tc-docs is ours alone: its
// part for the page buttons goes under the sidebar's top row, and it answers clicks on its docs in terminals.
// Node ids stay the same, and so does the one option kept, so the sizes Herdr saved for `tc` in
// layouts/.state and the choice in settings.json keep applying. This replaces
// `layout.clone`, which refuses a name that already has saved choices.
//
// The root also sets `ui_font` to Allo, whose files the installer copies into the
// home's fonts/ folder, and `theme` to our two themes, unless the theme menu picked others. A layout's own look wins over settings.json, so the mods, Settings and
// Herdr's own menus draw in Allo. `font` is Nordwand Mono, for the terminals and for the code in Files and Changes.

import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

import { CUSTOM } from "./shared/custom.js";
import { PAGES_OPEN, panelId } from "./shared/folded.js";
import { SERIFS } from "./shared/serifs.js";

// The family name of the Allo files in fonts/allo-tt.
export const UI_FONT = "Allo TT";

// The mono VS Code and Ghostty use too, from the user's fonts (install-fonts.sh). Herdr falls back to JetBrains Mono without
// it, and has no setting for a stylistic set (0.1.21), so l, m, r and f have the font's own shapes here, not ss01's.
const FONT = "Nordwand Mono";

// Our two themes, in themes/.
export const THEME = { light: "tidy-light", dark: "tidy-dark" };

// The font files the installer puts in the home's fonts/ folder. Herdr skips a key it doesn't know, but an open window
// loads new fonts only when its layout changes, so naming them here is what gets it a new one without a restart.
const FONT_FILES = ["allo-tt", ...SERIFS.map((serif) => serif.folder)].flatMap((family) =>
  readdirSync(new URL(`../fonts/${family}/`, import.meta.url))
    .filter((name) => name.endsWith(".ttf"))
    .sort(),
);

const OURS = {
  files: () => "tc-files",
  changes: () => "tc-changes",
  "sheet-tabs": () => "tc-tabs",
  "sheet-pane": () => "tc-pane",
  "sheet-side": () => "tc-side",
};

// The buttons for Home, Agents, Docs and Activity where the sidebar's top row has no room for them: a column with it folded,
// and a line in a very narrow one. tc-docs gives it the height that takes (pages-row.js); with none in it, it's as thin as
// Herdr makes a part.
const PAGES = {
  id: "pages",
  type: "block",
  size: { px: PAGES_OPEN },
  min: PAGES_OPEN,
  content: { mod: "tc-docs", props: { part: "row" } },
};

// Under it, all the sidebar's lists as one block: what waits on you, Spaces and Agents. Herdr's layout has a block for each of
// the two it has, but a block's height can't move smoothly, and each change of one draws every panel again, so folding
// one jumped what was under it a quarter second later. tc-side divides the height itself (sidebar.js).
const LISTS = "sidebar-lists";
const lists = ({ divider, children, ...node }) => ({
  ...node,
  type: "block",
  content: { mod: "tc-side", props: { part: "lists" } },
});

// A panel of a copy's own, over or under those lists (docs/mods.md, "Customizing"). The sidebar keeps it at its height (shared/folded.js).
const panelsAt = (panels, at) =>
  panels
    .filter((panel) => panel.at === at)
    .map((panel) => ({
      id: panelId(panel),
      type: "block",
      size: { px: panel.height },
      min: 0,
      content: { mod: panel.mod },
    }));

// Where macOS's own close, minimize and expand buttons sit. They're drawn 1 in from the left of this, so 15 starts them at 16,
// where every heading under them starts and as far in as the fold icon is from the other side. They're 16 tall, so 20.5 puts
// their middle on the line the page icons and the tab labels share, 28.5 down (tc-side/top.js). A layout can only name a fixed
// place, so zoomed in or out they leave that line: from about 60% down they cover what's under it.
const LIGHTS = [15, 20.5];

// Which of Herdr's choices for its layout ours offers, under Settings > Look. Our sidebar does only what its other ones
// start at, so they'd change nothing here (Tommy, 12/23: "Keep only Pane gaps").
const OPTIONS = ["pane_gaps"];

// The line around the pane you're in. Herdr's is a full blue frame, which ran along a page's light and cut it. Gray says it too, with the others dimmed.
const FOCUS = { width: 1, color: "input" };

// The strip is only over the panes of a split. Herdr's is over a tab's one pane too, right under a tab that says the same.
// What that costs: with no strip, Herdr doesn't carry a program's own background on to the sheet's edges and its tab.
const LONE = false;

const nodeIn = (node, id) =>
  node.id === id ? node : (node.children ?? []).map((child) => nodeIn(child, id)).find(Boolean);

export function tcLayout(main, version, { panels } = CUSTOM) {
  // The row over the sidebar and the pages' part under it are together as tall as the row of tabs, by that one's own number, so the
  // sidebar's first line and the top edge of the pane beside it are always one line.
  const tall = nodeIn(main, "tabs")?.size?.px;
  const swap = (node) => {
    const ours = (content) =>
      content && OURS[content.mod] ? { ...content, mod: OURS[content.mod](content.props) } : content;
    // The block that shows the open tab names what draws the strip over each of its panes.
    const strip = node.content?.pane?.header?.content;
    const content = strip
      ? {
          ...node.content,
          pane: {
            ...node.content.pane,
            focus: FOCUS,
            lone: LONE,
            header: { ...node.content.pane.header, content: ours(strip) },
          },
        }
      : ours(node.content);
    return {
      ...node,
      ...(content ? { content } : {}),
      ...(node.children
        ? {
            children: node.children.flatMap((child) =>
              child.id === "sidebar-top"
                ? [{ ...swap(child), ...(tall && { size: { px: tall - PAGES_OPEN } }) }, PAGES]
                : child.id === LISTS
                  ? [...panelsAt(panels, "top"), lists(child), ...panelsAt(panels, "bottom")]
                  : [swap(child)],
            ),
          }
        : {}),
    };
  };
  const tc = {
    ...swap(main),
    ...(main.traffic_lights ? { traffic_lights: LIGHTS } : {}),
    font: FONT,
    ui_font: UI_FONT,
    theme: THEME,
    terminal_menu: "tc-menu",
    toast: "tc-notice",
    tc_fonts: FONT_FILES,
    options: Object.fromEntries(Object.entries(main.options ?? {}).filter(([name]) => OPTIONS.includes(name))),
    link_handlers: ["tc-docs", ...(main.link_handlers ?? [])],
    cloned_from: { name: "main", version },
  };
  const missing = missingFrom(tc);
  if (missing.length)
    throw new Error(
      `Herdr ${version} has moved or renamed what these replace: ${missing.join(", ")}. The layout from before stays until make-layout.mjs knows the new names.`,
    );
  return tc;
}

// Our panels a layout has no place for. A part Herdr renamed would otherwise be left as Herdr's own, or as nothing, with
// no word of it. Each has to be there by its mod, and one of the sidebar's by its part.
const SIDEBAR = [
  ["sidebar-top", "tc-side", "top"],
  ["pages", "tc-docs", "row"],
  [LISTS, "tc-side", "lists"],
  ["sidebar-footer", "tc-side", "foot"],
];
function missingFrom(layout) {
  const found = [],
    look = (node, id) => {
      if (!node || typeof node !== "object") return;
      if (node.mod) found.push([id, node.mod, node.props?.part]);
      for (const part of Object.values(node)) look(part, node.id ?? id);
    };
  look(layout);
  const mods = Object.values(OURS)
    .map((ours) => ours())
    .filter((mod) => mod !== "tc-side");
  return [
    ...SIDEBAR.filter((want) => !found.some((has) => want.every((part, i) => part === has[i]))).map(
      ([id, mod]) => `${mod} (${id})`,
    ),
    ...mods.filter((mod) => !found.some((has) => has[1] === mod)),
  ];
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [mainPath, version, customPath] = process.argv.slice(2);
  if (!mainPath || !version) {
    console.error("usage: node make-layout.mjs <path to main.json> <app version> [what custom.mjs wrote]");
    process.exit(2);
  }
  const main = JSON.parse(readFileSync(mainPath, "utf8"));
  const { CUSTOM: custom } = customPath ? await import(pathToFileURL(customPath)) : {};
  try {
    process.stdout.write(JSON.stringify(tcLayout(main, version, custom), null, 2) + "\n");
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
