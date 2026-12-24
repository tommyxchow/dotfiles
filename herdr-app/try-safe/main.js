// Draws nothing. The layout of a private window holds it so the swap is made as the window opens, and the window closes by itself
// once nobody has used it for a while (idle.mjs).
import { View, div } from "gpui-kit";
import { appHome, checking, exec, window } from "herdr";
import { guard } from "./guard.js";

const LOOK_MS = 5 * 60_000,
  SEE_MS = 15_000;

export default class TrySafe extends View {
  init(_props, cx) {
    if (checking()) return;
    guard();
    let seen = 0; // When somebody last had it in front, which nothing else says of one who only reads.
    cx.timer.every(SEE_MS, () => {
      if (window()?.active) seen = Date.now();
    });
    cx.timer.every(LOOK_MS, () => {
      exec("node", [`${appHome()}/mods/try-safe/idle.mjs`, String(seen)], { timeout: 60_000 }).then(
        ({ code, stderr }) => code === 0 || console.log(`try-safe: idle.mjs: ${stderr}`),
        (error) => console.log(`try-safe: idle.mjs: ${error?.message ?? error}`),
      );
    });
  }
  render() {
    return div();
  }
}
