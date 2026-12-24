// Ask HQ, the button right beside a Copy: it types the same words into HQ's box and leaves them there, unsent, with the cursor on a new
// line after them, so a question can follow or Enter alone sends them (type-into.js). What's in that box already stays, over them.
// Every Copy of words you'd talk about has it: `copyMark` (select.js) and `copyButton` (page.js) draw it by themselves, and a Copy of its
// own shape puts `askButton` beside it. The few that go without it, and why, are in ask-hq.test.mjs, which fails for a new one.
// With no HQ running it isn't there at all.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { notify, run } from "herdr";
import { isHq } from "./hq.js";
import { ICON } from "./look.js";
import { lit } from "./motion.js";
import { terminals } from "./one-read.js";
import { tell, told } from "./tell.js";
import { tipOn } from "./tip.js";
import { typeInto } from "./type-into.js";

export const ASK = "Ask HQ",
  ASK_ICON = "mods/tc-docs/hq.svg";

// The HQ on this computer, or null.
export const hqHere = () => terminals().find((k) => isHq(k) && !k.address.includes("/")) ?? null;

// What's added starts on a line of its own, and what was there already stays over it.
export const typeUnder = (to, words, cx) =>
  cx.spawn((cx) => typeInto(to, `${words.trimEnd()}\n\n`, null, cx, { under: true }));
// `words` can be a function, for ones that take work. `leaving` is done before going there, like closing the card the button is on.
export function askHq(words, cx, leaving = null) {
  const hq = hqHere();
  if (!hq) return;
  leaving?.(cx);
  typeUnder({ name: "hq", address: hq.address }, typeof words === "function" ? words() : words, cx);
}

// `box` is how wide and tall it is, and `wide` how wide where that's less. `among` is for one in a row with other buttons, which is
// as dark as they are, and `on` whether it shows, as Copy beside it.
export const askButton = (
  t,
  id,
  words,
  { on = true, icon = ICON, box, wide = box, radius, among = false, side, leaving = null, tip = true } = {},
) =>
  lit(t, id, div(), { radius })
    .w(wide)
    .h(box)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .accessibility_label(ASK)
    .opacity(on ? 1 : 0)
    .transition("opacity", 120)
    .text_color(among ? t.muted : t.dim)
    .when(tip, (el) => el.map(tipOn(t, id, ASK, side)))
    .hover((s) => s.text_color(t.foreground))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      askHq(words, cx, leaving);
      cx.notify();
    })
    .child(svg(ASK_ICON).size(icon));

// `copy` with Ask HQ right after it, or alone where there are no words for HQ, or no HQ.
export const withAsk = (t, id, copy, words, { gap = 2, ...how } = {}) =>
  words && hqHere()
    ? h_flex()
        .flex_none()
        .gap(gap)
        .items_center()
        .child(copy)
        .child(askButton(t, `to-hq-${id}`, words, how))
    : copy;

// The row under Copy in a menu a page draws itself.
export const askRow = (words, id = "row-ask") =>
  words && hqHere() ? [{ id, label: ASK, action: (cx) => askHq(words, cx) }] : [];

// A menu over the window closes as it's pressed, and what it had begun stops with it. So tc-tabs, which is always there, types.
export const ASK_COMMAND = "tc-tabs.ask-hq";
const ASKED = "tc.ask.words";
export function askLater(words, to = null) {
  tell(ASKED, { words, to });
  try {
    run(ASK_COMMAND);
  } catch {
    notify({ title: "Nothing here can type that", body: "Use Copy instead.", level: "error" }); // Another layout has no tc-tabs.
  }
}
export function askNow(cx) {
  const asked = told(ASKED);
  if (!asked) return;
  tell(ASKED, null);
  if (asked.to) typeUnder(asked.to, asked.words, cx);
  else askHq(asked.words, cx);
}

// What HQ gets about a session: which one it is. Null for HQ itself.
export function aboutSession(address) {
  const k = terminals().find((one) => one.address === address);
  return !k || isHq(k) ? null : `The session ${k.name || k.labels?.["tc.agent"] || k.title || address} (${address})`;
}
