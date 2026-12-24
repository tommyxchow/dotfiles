// The main button on something that needs you: what it says, and how wide it is, on every page that has one.

import { h_flex } from "gpui-base";
import { solidButton, textButton } from "./buttons.js";
import { textPx } from "./lines.js";
import { TEXT } from "./look.js";
import { hqProgram, named, tipNaming } from "./session-line.js";
import { tipOn } from "./tip.js";

// One label for each kind of action. For a new kind, add a line: two or three words, and never what it acts on, like a
// command or a session's name, since those can be any length. The card and the button's tooltip say that.
export const ACTIONS = {
  answer: "Answer", // Opens the doc at its question.
  open: "Open", // Opens a doc that asks for something with no choices to pick from.
  send: "Send answer", // Sends the recommended answer to a doc's only question.
  fill: "Use recommended", // Picks the recommended answers, and leaves sending them to you.
  type: "Go to session", // Types the words there, and leaves sending them to you.
  session: "Go to session",
  hq: "Go to HQ",
  copy: "Copy", // Copies a command, or words for a session that has closed.
};

// As wide as the longest label, so the buttons down a list line up and none is ever cut.
export const ACTION_WIDTH = Math.max(...Object.values(ACTIONS).map((label) => textPx(label, TEXT))) + 26;

// `kind` is one of ACTIONS. `does` is its tooltip, what a press does: "Sends nav “a. The list”". `now` stands in
// for the label for a moment, like "Copied". `who` is the session `does` names (session-line.js). `quiet` is one under a card that has the solid one already.
export function actionButton(t, id, kind, onClick, { does = null, now = null, quiet = false, who = [] } = {}) {
  const color = quiet ? t : { ...t, foreground: t.solid_foreground },
    says = now ?? ACTIONS[kind],
    label =
      kind === "hq" && !now
        ? h_flex()
            .items_center()
            .children(named(color, says, [{ name: "HQ", app: hqProgram() }]))
        : says;
  return (quiet ? textButton : solidButton)(id, label, t, onClick)
    .w(ACTION_WIDTH)
    .justify_center()
    .map(tipOn(t, id, does, tipNaming(t, who)));
}
