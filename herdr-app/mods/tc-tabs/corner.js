// The light in the first pane's round corner (`litCorner`), which hangs from the row of tabs. It's a view of its own since it's a `Popup`: with one
// in the row's own view, each step of a ring on a tab lays out the whole row (docs/mods.md, "What a drawing costs").

import { View, div } from "gpui-kit";
import { layout, theme } from "herdr";
import { ASKING, isAsking } from "./shared/close-check.js";
import { ROUND } from "./shared/folded.js";
import { FULL_PICTURE, fullPicture } from "./shared/ask-picture.js";
import { SIDEBAR, findNode, panesAt } from "./shared/sidebar.js";
import { hear } from "./shared/tell.js";
import { LIGHT, litCorner } from "./shared/window-light.js";

export class Corner extends View {
  init(_props, cx) {
    hear(this, cx, [LIGHT, FULL_PICTURE, ASKING], (cx) => cx.notify());
  }
  render() {
    if (fullPicture() || isAsking()) return div();
    const x = findNode(layout(), SIDEBAR.id)?.size?.px ?? 0;
    return div()
      .absolute()
      .left(0)
      .bottom(0)
      .w(ROUND)
      .h(0)
      .child(litCorner(theme(), { x, y: panesAt() }));
  }
}
