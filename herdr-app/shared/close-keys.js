// The keys that close a tab, a pane or a space, while the `tc` layout is up. Each runs our name for the command, which
// tc-tabs listens for, so it can ask first (close-tab.js). Another layout's keys keep running Herdr's own.
// No Herdr imports, so Node can read it: set-keys.mjs writes them.

export const LISTENS = "tc-tabs", LAYOUT_KEYS = "layout:tc";
// Herdr's command, by ours.
export const CLOSE_KEYS = { "close-tab": "tab.close", "close-pane": "pane.close", "close-space": "space.close" };
