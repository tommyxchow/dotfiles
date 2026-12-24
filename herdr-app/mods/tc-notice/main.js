// Modified by tc from Herdr's toast (version in mod.json), under the Apache License 2.0 (herdr-app/LICENSE in the dotfiles repo).
// What becomes of a notice, Herdr's own and any mod's notify(). Herdr opens a card for each in the bottom right corner, which this one closes
// at once, since none is drawn there:
// - An agent that needs you is in the Inbox, with Herdr's sound. While another app is in front the system says so too (shared/tell-outside.js).
// - One that finished has its check in the sidebar and on its tab, and the sound.
// - The rest is said in the row of tabs (shared/notices.js, mods/tc-tabs/strip-notice.js).

import { View, div } from "gpui-kit";
import { checking, closeOverlay, props, terminals } from "herdr";
import { addNotice } from "./shared/notices.js";
import { tellOutside } from "./shared/tell-outside.js";
import { spoken } from "./shared/titles.js";
import { isLimited, waitingOn } from "./shared/waiting.js";

// What the agent said, or that it's at its usage limit.
function wordsOf(address) {
  const k = terminals().find((one) => one.address === address),
    says = isLimited(k) ? waitingOn(k) : (k?.report?.msg ?? k?.report);
  return typeof says === "string" ? spoken(says) : "";
}

export default class Notice extends View {
  init() {
    if (checking()) return;
    const { overlay, title, body, level, icon, action, timeout } = props() ?? {};
    // Herdr sends an agent's question as an error and its finish as info, both with going to it as the action.
    if (action?.name !== "agent.focus")
      addNotice({ title: title ?? "", body: body ?? "", level, icon, action, timeout });
    else if (level === "error") tellOutside(title, wordsOf(action.args?.terminal));
    closeOverlay(overlay);
  }
  render() {
    return div();
  }
}
