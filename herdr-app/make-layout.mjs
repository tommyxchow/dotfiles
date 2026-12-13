// Builds the `tc` layout: Herdr's own main layout with our mods in its places.
//
//   node herdr-app/make-layout.mjs <app home>/layouts/main.json <app version>
//
// Prints the layout; install.sh compares it with layouts/tc.json and writes it on a
// change. It starts from the app's main.json, so every change Herdr makes to its
// layout arrives on the next install, and swaps in tc-files and tc-changes for the
// panels and tc-side for the sidebar's spaces and agents. The top and foot of the
// sidebar stay on Herdr's sheet-side, so they keep following Herdr's updates. Node
// ids and the layout's options stay the same, so the sizes Herdr saved for `tc` in
// layouts/.state and the Look choices in settings.json keep applying. This replaces
// `layout.clone`, which refuses a name that already has saved choices.
//
// The root also sets `ui_font` to Allo, whose files the installer copies into the
// home's fonts/ folder. A layout's own look wins over settings.json, so the mods
// draw in Allo; the terminals keep settings.json's font.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// The family name of the Allo files in herdr-app/fonts.
export const UI_FONT = "Allo";

const OURS = {
  files: () => "tc-files",
  changes: () => "tc-changes",
  "sheet-side": (props) => (props?.part === "spaces" || props?.part === "agents" ? "tc-side" : "sheet-side"),
};

export function tcLayout(main, version) {
  const swap = (node) => {
    const content = node.content && OURS[node.content.mod]
      ? { ...node.content, mod: OURS[node.content.mod](node.content.props) }
      : node.content;
    return {
      ...node,
      ...(content ? { content } : {}),
      ...(node.children ? { children: node.children.map(swap) } : {}),
    };
  };
  return { ...swap(main), ui_font: UI_FONT, cloned_from: { name: "main", version } };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [mainPath, version] = process.argv.slice(2);
  if (!mainPath || !version) {
    console.error("usage: node make-layout.mjs <path to main.json> <app version>");
    process.exit(2);
  }
  const main = JSON.parse(readFileSync(mainPath, "utf8"));
  process.stdout.write(JSON.stringify(tcLayout(main, version), null, 2) + "\n");
}
