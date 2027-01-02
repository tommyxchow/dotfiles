// Builds the `tc` layout: Herdr's own main layout with our mods in its places.
//
//   node herdr-app/make-layout.mjs <app home>/layouts/main.json <app version> [what custom.mjs wrote]
//
// Prints the layout; install.sh compares it with layouts/tc.json and writes it on a
// change. It starts from the app's main.json, so every change Herdr makes to its
// layout arrives on the next install, and swaps in tc-files and tc-changes for the
// panels, tc-tabs for the row of tabs over the sheet, tc-pane for the strip over each terminal, tc-menu for a right-click in one, tc-notice for the notices, and tc-side for the sidebar: its top, its lists, which are Inbox, spaces and agents, and its foot. tc-docs is ours alone: its
// part for the page buttons goes under the sidebar's top row, and it answers clicks on its docs in terminals.
// Stable node ids keep saved sizes in layouts/.state. This replaces
// `layout.clone`, which refuses a name that already has saved choices.
//
// A layout's own look wins over Settings > Look. Keep the themes here, but leave
// both fonts to Settings, including when main has its own.

import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { CUSTOM } from "./shared/custom.js";
import {
  DEFAULT_SIDEBAR_WIDTH,
  FRAME,
  LINE,
  PAGES_OPEN,
  PANE_STRIP,
  ROUND,
  panelId,
  railFor,
} from "./shared/folded.js";
import { PIXEL_FOLDER, THEME, UI_FOLDER, UI_FONT } from "./shared/look.js";
import { SERIFS } from "./shared/serifs.js";

export { THEME, UI_FONT };

// Herdr ignores tc_fonts itself. A change to this list of our fonts changes the layout file,
// which reloads fonts. install-mods.sh also refreshes the old layout before new panels can ask for those fonts.
const fontFiles = () =>
  [UI_FOLDER, PIXEL_FOLDER, ...SERIFS.map((serif) => serif.folder)].flatMap((family) =>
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

// The buttons for our five pages where the sidebar's top row has no room for them: a column with it folded,
// and a line in a very narrow one. tc-docs gives it the height that takes (sidebar-pages.js); with none in it, it's as thin as
// Herdr makes a part.
const PAGES = {
  id: "pages",
  type: "block",
  size: { px: PAGES_OPEN },
  min: PAGES_OPEN,
  content: { mod: "tc-docs", props: { part: "sidebar" } },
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
      background: "chrome", // The sidebar panel's color.
      content: { mod: panel.mod },
    }));

// Where macOS's own close, minimize and expand buttons sit. They're drawn 1 in from the left of this, so 15 starts them at 16,
// where every heading under them starts and as far in as the fold icon is from the other side. They're 16 tall, so 19 puts
// their middle on the line the page buttons and the tabs share in their boxes, 27 down (tc-side/top.js). A layout can only name a fixed
// place, so zoomed in or out they leave that line: from about 60% down they cover what's under it.
const LIGHTS = [15, 19];

// The top of the sheet belongs to the tabs. A pane under another gets its own round top from tc-pane.
const corners = { radii: [0, 0, ROUND, ROUND], outside: "canvas" };
const edge = { width: 1, color: "pane_edge" };
// A quarter made the second gray in light fall below 4.5 to 1.
const VEIL = 0.12;

// The strip is only over the panes of a split. Herdr's is over a tab's one pane too, right under a tab that says the same.
// What that costs: with no strip, Herdr doesn't carry a program's own background on to the sheet's edges and its tab.
const LONE = false;

const nodeIn = (node, id) =>
  node.id === id ? node : (node.children ?? []).map((child) => nodeIn(child, id)).find(Boolean);

// `before` is the layout this computer already has. The sidebar's width stays as it is in there, since Herdr takes a changed one in the
// file over the one you dragged it to.
export function tcLayout(main, version, { panels } = CUSTOM, before = null) {
  const sidebar = (before && nodeIn(before, "sidebar")?.size) ?? { px: DEFAULT_SIDEBAR_WIDTH };
  // The row over the sidebar and the pages' part under it are together as tall as the row of tabs, by that one's own number, so the
  // sidebar's lists and the top edge of the pane beside it always start on one line.
  const tall = nodeIn(main, "tabs")?.size?.px;
  const looks = {
    [main.id]: { divider: null, background: "canvas" },
    sheet: { background: "canvas", corners: null, gap: FRAME, divider: null },
    main: { background: "canvas" },
    panel: { background: "background", corners, padding: 0 },
    "sheet-right-margin": { hidden: false },
    "work-bottom": { hidden: false },
    ...(tall && { "sidebar-top": { size: { px: tall - PAGES_OPEN } } }),
  };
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
            gap: FRAME,
            corners,
            border: edge,
            focus: edge,
            veil: VEIL,
            lone: LONE,
            header: { ...node.content.pane.header, height: PANE_STRIP, content: ours(strip) },
          },
        }
      : ours(node.content);
    return {
      ...node,
      ...looks[node.id],
      ...(node.id === "sidebar" && { size: sidebar, min: railFor(process.platform === "darwin") }),
      ...(content ? { content } : {}),
      ...(node.children
        ? {
            children: node.children.flatMap((child) =>
              child.id === "sidebar-top"
                ? [swap(child), PAGES]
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
    theme: THEME,
    // A terminal's words stand under its tab's icon, where Herdr's own 6 has them left of it. In a split they're a px further in, by the line
    // around each pane there. It costs two columns.
    ...(main.terminal_padding ? { terminal_padding: [LINE, main.terminal_padding[1]] } : {}),
    terminal_menu: "tc-menu",
    toast: "tc-notice",
    tc_fonts: fontFiles(),
    options: {
      ...(SERIFS.length
        ? {
            reading_font: {
              kind: "choice",
              label: "Reading default",
              description: "Sets the font for all documents. A pick in Docs lasts until you change this default.",
              default: SERIFS[0].value,
              choices: [{ value: "allo", label: "Sans" }, ...SERIFS.map(({ value, label }) => ({ value, label }))],
            },
          }
        : {}),
    },
    link_handlers: ["tc-docs", ...(main.link_handlers ?? [])],
    cloned_from: { name: "main", version },
  };
  delete tc.ui_font;
  delete tc.font;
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
  ["pages", "tc-docs", "sidebar"],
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
  const ours = join(dirname(mainPath), "tc.json");
  let before = null;
  try {
    if (existsSync(ours)) before = JSON.parse(readFileSync(ours, "utf8"));
  } catch {
    before = main; // One that can't be read is made again, with Herdr's own width, as ours had until 12/24.
  }
  const { CUSTOM: custom } = customPath ? await import(pathToFileURL(customPath)) : {};
  try {
    process.stdout.write(JSON.stringify(tcLayout(main, version, custom, before), null, 2) + "\n");
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
