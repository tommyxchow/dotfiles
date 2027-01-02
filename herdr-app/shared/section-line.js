import { div } from "gpui-kit";
import { LINE } from "./folded.js";

// The line that parts two of the sidebar's sections. Inside one there's only space, so Finished reads as part of Agents and Cloud doesn't.
export const sectionLine = (t) => div().absolute().left(LINE).right(LINE).h(1).bg(t.border);
