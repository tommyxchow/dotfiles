// Readable or full width, the one switch for every page that can take a reading width or the whole
// panel. Each view keeps its own choice, for every copy of its panel: two readers of different things
// want different widths, and the same one shouldn't change between the side panel and a tab.

import { shared } from "herdr";
import { setShared } from "./one-read.js";
import { toggleButton } from "./buttons.js";
import { TEXT_WIDTH } from "./page.js";

const KEY = "tc.wide";

// `view` names what the choice is for, like "changes.reader", and `usual` is what it is until one is made.
export const isWide = (view, usual = false) => shared(KEY)?.[view] ?? usual;
export const setWide = (view, wide) => setShared(KEY, { ...shared(KEY), [view]: wide });

// Whether `room` leaves the switch anything to do. Without it the switch isn't drawn, since both ways look the same.
export const widens = (room, readable = TEXT_WIDTH) => room > readable;
export const columnOf = (room, wide, readable = TEXT_WIDTH) => (wide ? room : Math.min(readable, room));

// The button, lit while the page is wide. Its tooltip names what a click gives.
export const widthButton = (t, wide, onPick, id = "width") =>
  toggleButton(id, "mods/tc-docs/move-horizontal.svg", wide, wide ? "Readable width" : "Full width", t, (cx) =>
    onPick(!wide, cx),
  );
// The same switch as a row of a menu, for a bar with no room for the button.
export const widthRow = (wide, onPick) => ({
  id: "full-width",
  label: "Full width",
  on: wide,
  action: () => onPick(!wide),
});
