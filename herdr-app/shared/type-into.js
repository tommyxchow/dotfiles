// Types words into a session and leaves them there, unsent, so more can be added first. For a doc's next step a small bar comes up
// over them, drawn by tc-docs (typing.js), whose Send also marks the step done. Without a doc it would only be a second Enter. `hc send` always sends, and `hc keys` has no capitals or slashes, so the words are
// pasted: they go on the clipboard for a moment, and what was there comes back.

import { closeOverlay, layout, notify, openOverlay, run, settings } from "herdr";
import { focused, terminals } from "./one-read.js";
import { heldPicture } from "./clip-image.js";
import { goToSession } from "./doc-session.js";
import { called } from "./session-name.js";
import { textPx } from "./lines.js";
import { TEXT } from "./look.js";
import { keyless } from "./send.js";
import { iconPx, programAt } from "./session-line.js";
import { isAgent } from "./sessions.js";
import { findNode } from "./sidebar.js";

// A session in another tab or space is on screen within a few frames; past two seconds it isn't coming.
const LOOK_MS = 50,
  SHOWN_MS = 2000;
// Herdr reads the clipboard as it pastes, a moment after it's asked.
const PASTED_MS = 400;
// The agent there, or null once it has closed or left a plain shell behind.
export const find = (address) => terminals().find((k) => k.address === address && isAgent(k)) ?? null;
// Whether what's typed goes to it: a pane can show another terminal in place of its own for a while.
const there = (address) => {
  const at = focused();
  return (at?.shown ?? at?.terminal) === address;
};
// Whether the session was left since: another tab, or another terminal in its pane. A press on something of ours, like the bar
// or a panel, can leave no terminal with the keyboard, and that's still here.
export const left = (address, tab) => {
  const at = focused();
  return at?.tab !== tab || (Boolean(at.shown ?? at.terminal) && !there(address));
};

// Room for a word or two, or a short command, in the bar. It leaves out anything longer.
const SHORT = 24;
const quoted = (words) => (words.length <= SHORT && !words.includes("\n") ? `“${words}”` : null);

let up = null; // The bar, of which there is one at a time.
let typing = false; // One at a time, or a second click would type the words again.
export async function typeInto(to, words, doc, cx) {
  if (typing) return false;
  typing = true;
  try {
    return await type(to, keyless(words), doc, cx);
  } finally {
    typing = false;
  }
}
async function type(to, words, doc, cx) {
  // Keys pressed at a permission prompt would answer it, and one can come up during the wait.
  const prompted = () => find(to.address)?.status === "blocked";
  goToSession(to.address);
  // A picture that's copied is no text to put back, so it's kept in a file meanwhile.
  const picture = cx.read_from_clipboard() === undefined ? await heldPicture() : null;
  for (let waited = 0; !prompted() && !there(to.address) && waited < SHOWN_MS; waited += LOOK_MS)
    await cx.sleep(LOOK_MS);
  const blocked = prompted();
  if (blocked || !find(to.address) || !there(to.address)) {
    picture?.drop();
    cx.write_to_clipboard(words);
    notify({
      title: blocked
        ? `${called(to.name, to.address)} is waiting on a prompt`
        : `Couldn't type into ${called(to.name, to.address)}`,
      body: blocked
        ? "Answer it first. The words are copied, so you can paste them after."
        : "The words are copied, so you can paste them there.",
      level: "error", // It stays until it's closed, since the words are only in the clipboard.
    });
    return false;
  }
  const kept = cx.read_from_clipboard(),
    copied = kept === undefined && !picture;
  cx.write_to_clipboard(words);
  run("terminal.paste");
  if (doc) {
    const bar = { part: "send", to, doc, said: quoted(words), copied };
    try {
      if (up) closeOverlay(up);
    } catch {} // It had gone by itself.
    up = openOverlay({ kind: "window", frame: "none", at: overBox(bar), mod: "tc-docs", props: bar });
  }
  await cx.sleep(PASTED_MS);
  // Files that were copied can't be put back, so the bar, or a note without one, says the words are what's copied now.
  if (copied && !doc)
    notify({
      title: `Typed into ${called(to.name, to.address)}`,
      body: "The words are still copied too.",
      level: "info",
    });
  if (copied || cx.read_from_clipboard() !== words) picture?.drop();
  else if (kept !== undefined) {
    cx.write_to_clipboard(kept);
    picture?.drop();
  } else
    await picture.back(words).catch((e) => {
      console.log(`Couldn't put the picture back: ${e?.message ?? e}`);
      notify({
        title: "Couldn't put the picture you copied back",
        body: `It's in ${picture.path}`,
        level: "error",
      });
    });
  return true;
}

export const typed = (said) => `Typed ${said ? `${said} ` : ""}into`,
  COPIED = "and still copied",
  NAME_MAX = 240;
// In the middle of what's between the sidebar and the side panel, over the box at the end of the session. Herdr tells a mod no pane's
// place, so its height is a usual box's, and beside a split it's in the middle of both.
const BUTTONS = 190, // All of the bar but its words.
  UP = 190;
function overBox({ to, said, copied }) {
  const { width = 1440, height = 900 } = globalThis.window?.viewport_size?.() ?? {},
    zoom = settings().zoom ?? 1,
    taken = (id) => {
      const node = findNode(layout(), id);
      return node && !node.hidden ? (node.size?.px ?? 0) * zoom : 0;
    },
    left = taken("sidebar"),
    right = width - taken("panel");
  const wide =
    textPx(typed(said), TEXT) +
    Math.min(NAME_MAX, textPx(called(to.name, to.address), TEXT)) +
    iconPx(programAt(to.address)) +
    (copied ? textPx(COPIED, TEXT) : 0) +
    BUTTONS;
  return {
    x: Math.max(8, Math.min((left + right - wide * zoom) / 2, width - 8 - wide * zoom)),
    y: Math.max(8, height - UP * zoom),
  };
}
