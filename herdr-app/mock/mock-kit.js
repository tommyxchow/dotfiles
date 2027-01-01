// What each panel of the made-up window gets as "gpui-kit": Herdr's own, whose views keep the copy, cut and paste keys from the real clipboard.
// In a text field and in words that can be selected those are Herdr's own and ask no panel, so nothing else can stop them. A binding of ours for
// the same place comes later and wins, and its action is taken by the panel it's in.
import * as kit from "gpui-kit";
import { seal } from "./mock-seal.js";
export * from "gpui-kit";

const mock = seal(),
  ACTION = "mock.keys",
  KEYS = ["c", "x", "v", "shift-v", "insert"]
    .flatMap((key) => [`ctrl-${key}`, `cmd-${key}`])
    .concat("shift-insert", "shift-delete"),
  PLACES = ["Input", "TextView"];
// A panel's own store outlives its reload, and on another day it would show the last one's answers first. So it starts that day with none.
const DAY = "mock.turn";
function forget() {
  const now = String(mock.turn);
  if ((localStorage.getItem(DAY) ?? "0") === now) return;
  localStorage.clear();
  localStorage.setItem(DAY, now);
}
export class View extends kit.View {
  constructor(...given) {
    super(...given);
    forget();
    const { init, render } = this;
    this.init = (props, cx) => {
      if (!mock.bound && cx?.bind_keys) {
        mock.bound = true;
        cx.bind_keys(PLACES.flatMap((context) => KEYS.map((keystroke) => ({ keystroke, action: ACTION, context }))));
      }
      return init?.call(this, props, cx);
    };
    if (render)
      this.render = (...more) => {
        const drawn = render.call(this, ...more);
        if (typeof drawn?.on_action === "function") drawn.on_action(ACTION, () => mock.flash?.("keys"));
        return drawn;
      };
  }
}
