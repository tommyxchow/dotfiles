import * as base from "gpui-base";
import { wearing } from "./live-kit.js";
export * from "gpui-base";
export const h_flex = () => wearing(base.h_flex()),
  v_flex = () => wearing(base.v_flex());
