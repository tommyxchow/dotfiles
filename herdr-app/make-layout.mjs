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
// layouts/.state and the choice in settings.json keep applying, as long as the same size in here stays the same. This replaces
// `layout.clone`, which refuses a name that already has saved choices.
//
// A layout's own look wins over Settings > Look. Keep the themes here, but leave
// both fonts to Settings, including when main has its own.

import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { CUSTOM } from "./shared/custom.js";
import { DEFAULT_SIDEBAR_WIDTH, LINE, PAGES_OPEN, PANE_STRIP, ROUND, panelId, railFor } from "./shared/folded.js";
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
      background: "chrome", // As the sidebar around it, whose own color with gaps is the frame's.
      content: { mod: panel.mod },
    }));

// Where macOS's own close, minimize and expand buttons sit. They're drawn 1 in from the left of this, so 15 starts them at 16,
// where every heading under them starts and as far in as the fold icon is from the other side. They're 16 tall, so 19 puts
// their middle on the line the page buttons and the tabs share in their boxes, 27 down (tc-side/top.js). A layout can only name a fixed
// place, so zoomed in or out they leave that line: from about 60% down they cover what's under it.
const LIGHTS = [15, 19];

// Which of Herdr's choices for its layout ours offers, under Settings > Look. Our sidebar does only what its other ones
// start at, so they'd change nothing here (Tommy, 12/23: "Keep only Pane gaps").
const OPTIONS = ["pane_gaps"];

// The pane you're in is the one at full strength, with the others faded a little: a line around it would lie right beside the lines that are
// there. With gaps a pane is a card and has no line at all, since its shade tells it from the frame. The fade is small enough to read
// through: at a quarter, light's second gray fell under 4.5 to 1.
const VEIL = 0.12;
const NO_FOCUS = { width: 1, color: "background" },
  // Each theme says what color that edge is: the page's own, or a hairline in a theme so black that its frame can't be darker (bearded.mjs).
  EDGE = { width: 1, color: "pane_edge" },
  CARD = { border: EDGE, focus: EDGE };

// With Pane gaps off everything is joined, which Herdr's own look is half of: a sheet with round corners and a margin beside lines that
// run into it. Ours is square and fills the window, with a line between it and the sidebar, and one under the whole top row. tc-tabs
// draws that one in the last pixel of its row, from the sidebar to the window's edge, so the Inbox starts a pixel higher then too.
// `joined` is what the layout has, and `apart` what gaps put back (shared/gaps.js has the rest).
const joined = (root, tall) => ({
    [root]: { divider: { width: 1, color: "border" } },
    sheet: { corners: null },
    "sheet-right-margin": { hidden: true },
    "work-bottom": { hidden: true },
    ...(tall && { "sidebar-top": { size: { px: tall - PAGES_OPEN - 1 } } }),
  }),
  // The frame's color, which the panes and the sidebar's panel stand in, is the theme's `canvas`: what's behind cards.
  apart = (root, tall) => ({
    [root]: { divider: null, background: "canvas" },
    "sheet-right-margin": { hidden: false },
    "work-bottom": { hidden: false },
    ...(tall && { "sidebar-top": { size: { px: tall - PAGES_OPEN } } }),
  });
// Pane gaps as a switch, where Herdr offers off, 4, 8 and 12 (Tommy, 12/24: "It could just be like gap or no gap"): on is its 8. An install
// makes what was picked before a yes or no (install-mods.sh). Herdr refuses a layout with a choice that changes a part it doesn't have, so
// one another version has renamed is left as it is.
const ON = "8";
// Herdr's gaps have the sidebar's color. Ours have the frame's, and its corners are as round as the sidebar's panel beside them. The row of tabs is the top
// of the page's own sheet and has that sheet's round corners (tc-tabs), so a pane is square where it hangs from it. Herdr has one setting for all panes, so
// one under another gets its round top from its strip (tc-pane).
const inFrame = (set) =>
  JSON.parse(JSON.stringify(set).replaceAll('"chrome"', '"canvas"'), (key, it) =>
    key === "radii" ? it.map((_, i) => (i < 2 ? 0 : ROUND)) : it,
  );
const gapsSwitch = ({ label, set }, main, tall) => {
  const { main: panes, ...nodes } = inFrame(set[ON]),
    on = {
      ...nodes,
      main: {
        ...panes,
        content: { ...panes?.content, pane: { ...panes?.content?.pane, ...CARD, header: { height: PANE_STRIP } } },
      },
      ...apart(main.id, tall),
    };
  return {
    kind: "switch",
    label,
    description: "Panes stand apart as cards, with space between them.",
    default: false,
    set: { on: Object.fromEntries(Object.entries(on).filter(([id]) => nodeIn(main, id))) },
  };
};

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
  const looks = joined(main.id, tall);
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
            focus: NO_FOCUS,
            veil: VEIL,
            lone: LONE,
            header: { ...node.content.pane.header, content: ours(strip) },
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
      ...Object.fromEntries(
        Object.entries(main.options ?? {})
          // With no gap of that size there's nothing to pick, and all is joined.
          .filter(([name, { set }]) => OPTIONS.includes(name) && set?.[ON])
          .map(([name, option]) => [name, gapsSwitch(option, main, tall)]),
      ),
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
