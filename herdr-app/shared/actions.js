// The main button on something that needs you: what it says, and how wide it is, on every page that has one.

import { h_flex } from "gpui-base";
import { solidButton, textButton } from "./buttons.js";
import { forFont, textPx } from "./lines.js";
import { TEXT } from "./look.js";
import { iconPx, named, tipNaming } from "./session-line.js";
import { tipOn } from "./tip.js";

// One label for each kind of action. For a new kind, add a line: two or three words, and never what it acts on, like a
// command, since that can be any length. The card and the button's tooltip say that. Only Home has room to name a session (`to`).
export const ACTIONS = {
  answer: "Answer", // Opens the doc at its question, or the Inbox at one that's in no doc.
  open: "Open", // Opens a doc that asks for something with no choices to pick from.
  send: "Send answer", // Sends the recommended answer to a doc's only question.
  fill: "Use recommended", // Picks the recommended answers, and leaves sending them to you.
  type: "Go to session", // Types the words there, and leaves sending them to you.
  session: "Go to session",
  copy: "Copy", // Copies a command, or words for a session that has closed.
};

// As wide as the longest label, so the buttons down a list line up and none is ever cut.
const labelRoom = forFont(() => Math.max(...Object.values(ACTIONS).map((label) => textPx(label, TEXT))) + 26);
// One that says which session it goes to is as wide as that takes, up to the `room` there is.
const goes = (to) => `Go to ${to.name}`,
  goesPx = (to) => textPx(goes(to), TEXT) + iconPx(to.app) + 26;
export const actionWidth = (to, room = Infinity) =>
  to ? Math.min(room, Math.max(labelRoom(), goesPx(to))) : labelRoom();
// `label` is one that says more than its kind, like how many answers it takes. It gives up some of its padding before it's wider than the
// buttons over and under it.
const LABEL_PAD = 8;
export const labelWidth = ({ to = null, label = null }, room = Infinity) =>
  Math.max(actionWidth(to, room), label ? textPx(label, TEXT) + 2 * LABEL_PAD : 0);

// `kind` is one of ACTIONS. `does` is its tooltip, what a press does: "Sends nav “a. The list”". `now` stands in
// for the label for a moment, like "Copied". `to` is the session a press goes to, { name, app }, where that's said, and `room` the most it can take. `who` is the session `does` names (session-line.js). `quiet` is one under a card that has the solid one already.
export function actionButton(
  t,
  id,
  kind,
  onClick,
  { does = null, now = null, label: own = null, quiet = false, who = [], to = null, room = Infinity } = {},
) {
  const color = quiet ? t : { ...t, foreground: t.solid_foreground },
    says = now ?? own ?? ACTIONS[kind],
    label =
      to && !now
        ? h_flex()
            .min_w(0)
            .items_center()
            .children(named(color, goes(to), [to]))
        : says;
  return (quiet ? textButton : solidButton)(id, label, t, onClick)
    .w(labelWidth({ to, label: own }, room))
    .when(Boolean(own), (b) => b.px(LABEL_PAD))
    .justify_center()
    .map(
      to && !does && goesPx(to) > room
        ? tipOn(t, id, goes(to), { ...tipNaming(t, [to]), cut: TEXT, px: goesPx(to) })
        : tipOn(t, id, does, tipNaming(t, who)),
    );
}
