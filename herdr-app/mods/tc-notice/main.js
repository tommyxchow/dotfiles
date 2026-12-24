// Modified by tc from Herdr's toast (version in mod.json), under the Apache License 2.0 (herdr-app/LICENSE in the dotfiles repo).
// What becomes of a notice, Herdr's own and any mod's notify(). Herdr opens a card for each in the bottom right corner, which this one closes
// at once, since none is drawn there:
// - An agent that needs you is in the Inbox, with Herdr's sound. While another app is in front the system says so too (shared/tell-outside.js).
// - One that finished has its check in the sidebar and on its tab, and the sound.
// - The rest is said in the row of tabs (shared/notices.js, mods/tc-tabs/strip-notice.js), which opens this one again, as a card, for what it
//   has no room to say (card.js).

import { View, div } from "gpui-kit";
import { checking, closeOverlay, props, theme } from "herdr";
import { latest } from "./shared/lists.js";
import { LOOKS_MS, NoticeCard } from "./card.js";
import { dress } from "./shared/look.js";
import { Motion } from "./shared/motion.js";
import { addNotice, cardGone } from "./shared/notices.js";
import { tellOutside } from "./shared/tell-outside.js";
import { spoken } from "./shared/titles.js";
import { isLimited, waitingOn } from "./shared/waiting.js";

// What the agent said, or that it's at its usage limit.
function wordsOf(address) {
  const k = latest().find((one) => one.address === address),
    says = isLimited(k) ? waitingOn(k) : (k?.report?.msg ?? k?.report);
  return typeof says === "string" ? spoken(says) : "";
}

export default class Notice extends View {
  init(_window, cx) {
    if (checking()) return;
    const { overlay, title, body, level, icon, action, timeout, card } = props() ?? {};
    if (card) {
      this.motion = new Motion();
      this.card = new NoticeCard(this.motion, card, overlay);
      cx.timer.every(LOOKS_MS, (cx) => this.card.look(cx));
      return;
    }
    // Herdr sends an agent's question as an error and its finish as info, both with going to it as the action.
    if (action?.name !== "agent.focus")
      addNotice({ title: title ?? "", body: body ?? "", level, icon, action, timeout });
    else if (level === "error") tellOutside(title, wordsOf(action.args?.terminal));
    closeOverlay(overlay);
  }
  close() {
    cardGone(props()?.overlay);
  }
  render(cx) {
    if (!this.card) return div();
    return this.motion.drawing(cx, () => this.card.draw(dress(this.motion.on(theme(), cx))));
  }
}
