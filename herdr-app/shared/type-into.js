// Types words into a session and leaves them there, unsent, so more can be added first. A small bar over it, whose Send presses
// Enter, is drawn by tc-docs (typing.js). `hc send` always sends, and `hc keys` has no capitals or slashes, so the words are
// pasted: they go on the clipboard for a moment, and what was there comes back.

import { focused, notify, openOverlay, run, terminals } from "herdr";
import { goToSession } from "./doc-session.js";
import { called } from "./hq.js";
import { textPx } from "./lines.js";
import { TEXT } from "./look.js";
import { iconPx, programAt } from "./session-line.js";
import { isAgent } from "./sessions.js";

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

// Room for a word or two, or a short command, in the bar. It leaves out anything longer.
const SHORT = 24;
const quoted = (words) => (words.length <= SHORT && !words.includes("\n") ? `“${words}”` : null);

let typing = false; // One at a time, or a second click would type the words again.
export async function typeInto(to, words, doc, cx, press = null) {
  if (typing) return false;
  typing = true;
  try {
    return await type(to, words, doc, cx, press);
  } finally {
    typing = false;
  }
}
async function type(to, words, doc, cx, press) {
  // Keys pressed at a permission prompt would answer it, and one can come up during the wait.
  const prompted = () => find(to.address)?.status === "blocked";
  goToSession(to.address);
  for (let waited = 0; !prompted() && !there(to.address) && waited < SHOWN_MS; waited += LOOK_MS)
    await cx.sleep(LOOK_MS);
  const blocked = prompted();
  if (blocked || !find(to.address) || !there(to.address)) {
    cx.write_to_clipboard(words);
    notify({
      title: blocked
        ? `${called(to.name, to.address)} is waiting on a prompt`
        : `Couldn't type into ${called(to.name, to.address)}`,
      body: blocked
        ? "Answer it first. The words are copied, so you can paste them after."
        : "The words are copied, so you can paste them there.",
      level: "warning",
    });
    return false;
  }
  const kept = cx.read_from_clipboard();
  cx.write_to_clipboard(words);
  run("terminal.paste");
  const bar = { part: "send", to, doc, said: quoted(words), copied: kept === undefined };
  // One bar at a time. With no press it's in the middle, and once dragged it stays put.
  openOverlay({
    kind: "window",
    key: "tc-docs-send",
    frame: "none",
    ...(press && { at: under(press, bar) }),
    mod: "tc-docs",
    props: bar,
  });
  await cx.sleep(PASTED_MS);
  // An image can't be put back, so the bar says the words are what's copied now.
  if (kept !== undefined && cx.read_from_clipboard() === words) cx.write_to_clipboard(kept);
  return true;
}

export const typed = (said) => `Typed ${said ? `${said} ` : ""}into`,
  COPIED = "and still copied",
  NAME_MAX = 240;
// Just under the press that asked for it, with Send a step to its left: Herdr's own "pointer" is gone by
// now. Herdr keeps a window in at the bottom but not at the right, so it ends by the page's right edge.
const BUTTONS = 190; // All of the bar but its words.
function under(press, { to, said, copied }) {
  const width =
    textPx(typed(said), TEXT) +
    Math.min(NAME_MAX, textPx(called(to.name, to.address), TEXT)) +
    iconPx(programAt(to.address)) +
    (copied ? textPx(COPIED, TEXT) : 0) +
    BUTTONS;
  return { x: Math.max(8, Math.min(press.x - 260, press.right - 8 - width)), y: press.y + 12 };
}
