// The keys that close, rename or make a tab, a pane or a space, while the `tc` layout is up. Each runs our name for the command,
// which tc-tabs listens for, so it's asked in our own box (close-tab.js, rename.js) or starts in the right folder (new-terminal.js). Another layout's keys keep running Herdr's own.
// No Herdr imports, so Node can read it: set-keys.mjs writes them.

export const LISTENS = "tc-tabs",
  LAYOUT_KEYS = "layout:tc";
// Herdr's command, by ours.
export const OWN_KEYS = {
  "close-tab": "tab.close",
  "close-pane": "pane.close",
  "close-space": "space.close",
  "rename-tab": "tab.rename",
  "rename-pane": "pane.rename",
  "rename-space": "space.rename",
  "new-tab": "tab.new",
  "new-space": "space.new",
};
