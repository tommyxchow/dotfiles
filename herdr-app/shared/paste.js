// The paste key, pressed while a page has the keyboard: it goes to the chat last used in the tab, and the keyboard with it, so
// what's typed next lands there too. Herdr pastes only into a terminal, so a page swallowed it, and a dictation, which is that key
// pressed for you, was lost. Each page passes on the one it hears, which is never one a text field took. Don't bind it in
// keys.json instead: a line outside "terminal" takes the key from the field in our search too.

import { notify, panes, run, window } from "herdr";
import { focused } from "./one-read.js";

export const PASTE = "tc-tabs.paste"; // tc-tabs does it, since it's always there to see which chat was last.
const mac = () => window().platform === "macos";

// For a page's on_key_down: whether it was that key, and so is dealt with.
export function pastes(e, cx) {
  if (e.keystroke !== (mac() ? "cmd-v" : "ctrl-v")) return false;
  try {
    run(PASTE);
  } catch {
    pasteHere(); // Another layout has no tc-tabs to hear it.
  }
  cx.stop_propagation();
  return true;
}

// The terminal pane last used in each tab, by tab. A page is a pane too, so once it's clicked Herdr no longer says.
// Kept through a reload, or the next paste could go to another chat.
const used = (globalThis[Symbol.for("tc.paste.used")] ??= new Map());
export function rememberChat() {
  const at = focused();
  if (at?.pane && at.terminal) used.set(at.tab, at.pane);
}

export function pasteHere() {
  // What the key runs in a terminal: on Windows it pastes an image too.
  const command = mac() ? "terminal.paste" : "terminal.paste_image";
  const at = focused(),
    chats = panes().filter((p) => p.terminal && p.tab === at?.tab);
  // A terminal in a window over the page, or one a layout shows by itself, is no pane and holds the keyboard already. Which one it is can
  // come a frame later, and until then a paste into a pane would go to the wrong chat.
  if (at && !at.pane) {
    run(command);
    return;
  }
  const chat = chats.find((p) => p.pane === at?.pane) ?? chats.find((p) => p.pane === used.get(at?.tab)) ?? chats[0];
  if (!chat) {
    notify({
      title: "No chat in this tab to paste into",
      body: "It's still copied. Click a chat and paste again.",
      level: "error",
    });
    return;
  }
  run("pane.focus", { pane: chat.pane });
  run(command);
}
