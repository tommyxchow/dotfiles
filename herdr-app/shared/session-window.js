// The window a session with no tab opens in, over what you're in: its own terminal under our row (tc-session). Herdr's `terminal.peek` is the
// same window with a row of Herdr's own, which a mod can't change, so ours is opened here in its place. One at a time, as there.

import { closeOverlay, openOverlay } from "herdr";

// Which session the open window is of, told each second it's there, so the sidebar works out what its row says only then (tc-side/main.js).
export const SESSION_SHOWN = "tc.session.shown",
  SESSION_FACTS = "tc.side.session";
export const SHOWN_LASTS = 3000;
export const HEAD_PX = 42;

export function openSession(terminal) {
  const last = (globalThis.tcSessionWindow ??= { id: null });
  if (last.id) closeOverlay(last.id);
  last.id = openOverlay({
    kind: "dialog",
    width: 0.8,
    height: 0.8,
    layout: {
      type: "column",
      children: [
        { type: "block", size: { px: HEAD_PX }, content: { mod: "tc-session", props: { terminal } } },
        { type: "block", content: { terminal } },
      ],
    },
  });
}
