// Draws nothing. The layout of a private window holds it so the swap is made as the window opens.
import { View, div } from "gpui-kit";
import { checking } from "herdr";
import { guard } from "./guard.js";

export default class TrySafe extends View {
  init() {
    if (!checking()) guard();
  }
  render() {
    return div();
  }
}
