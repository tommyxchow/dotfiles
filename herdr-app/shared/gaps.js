// What Pane gaps, under Settings > Look, makes of the window: with gaps the panes are cards that stand apart, and with none everything is
// joined. The heights and corners that go with it are in make-layout.mjs.

import { div } from "gpui-kit";
import { layoutOptions } from "herdr";

// Above 0 and not only `true`: until an install has written the layout with the switch, a size picked before is still there.
export const apart = () => Number(layoutOptions().pane_gaps) > 0;
// How far apart they are then.
export const GAP_PX = 8;

// How far in from the sidebar's sides its lines start and end: where its words do beside a card, and from side to side with no gaps.
const WORDS = 16;
export const lineInset = () => (apart() ? WORDS : 0);
// The line that parts two of the sidebar's sections. Inside one there's only space, so Finished reads as part of Agents and Cloud doesn't.
export const sectionLine = (t) => div().absolute().left(lineInset()).right(lineInset()).h(1).bg(t.border);
