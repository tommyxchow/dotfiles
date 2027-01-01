// Draws nothing. The layout of a private window holds it so the swap is made as the window opens, and the window closes by itself
// once nobody has used it for a while (idle.mjs).
import { View, div } from "gpui-kit";
import { appHome, checking, props, window } from "herdr";
import { writeFile } from "fs/promises";
import { core } from "./core.js";
import { guard, hold } from "./guard.js";
import { helperOnPc, linux } from "./shared/where.js";

const LOOK_MS = 30_000,
  SEE_MS = 15_000;

export default class TrySafe extends View {
  init(_props, cx) {
    if (checking()) return;
    const kept = guard();
    if (core) kept.env = { HC_SESSION: core };
    const wait = (ms) => new Promise((done) => cx.timer.after(ms, done));
    kept.holds(wait);
    if (globalThis.__mock) globalThis.__mock.wait = wait; // The made-up window's seal (../mock/mock-seal.js), which makes one page wait or fail.
    const delay = props()?.hold;
    if (delay) hold(delay);
    // Takes both the recorder's wake-ups and win.mjs's `try-safe.hold=3`.
    cx.spawn(kept.listen);
    let seen = 0; // When somebody last had it in front, which nothing else says of one who only reads.
    cx.timer.every(SEE_MS, () => {
      if (window()?.active) seen = Date.now();
    });
    cx.timer.every(LOOK_MS, () => {
      // What closes the window has to outlast it, and with a Linux behind it nothing a panel starts does, so try.sh looks then.
      if (linux()) return writeFile(`${appHome()}/try-safe/seen`, String(seen)).catch(() => {});
      helperOnPc("try-safe/idle.mjs", [String(seen)], { timeout: 60_000 }).then(
        ({ code, stderr }) => code === 0 || console.log(`try-safe: idle.mjs: ${stderr}`),
        (error) => console.log(`try-safe: idle.mjs: ${error?.message ?? error}`),
      );
    });
  }
  render() {
    return div();
  }
}
