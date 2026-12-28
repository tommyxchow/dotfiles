# Measuring UI checks

Read this when running the checks under "Before a screen is done" in `ui.md`, or when reproducing a reported UI bug. `ui.md` says what has to hold; this file says how to see whether it does.

## Measuring

- **Timing.** Anything about timing, like a flash, a pending delay, or a toggle's answer, runs with the CPU throttled 4x and a slow network, since a fast machine hides it.
- **Frames, not stills.** Record hover, focus, and timing frame by frame, with a `requestAnimationFrame` loop logging the rects that matter or a screencast. A single screenshot misses every flash and jump. Under a see-through bar, scroll a bright row slowly across the edge, where a still misses a reflected copy or a jump in the blur.
- **Hover and focus overlays.** For each control the change touches, hover it and Tab to it, then move quickly across its neighbors the same way. Read the rects of what each draws on top, an outline or ring grown by its offset and shadow, a badge, or a tab, and compare them with the neighbors' rects and text boxes. Any overlap or covered text is a finding; at rest the overlay isn't drawn at all.
- **Scroll jumps.** Pick an anchor element and log its top across the scroll: it jumped when it moved more than the scroll delta.
- **View switches.** Log the controls' rects before and after the switch and diff them; anything that moved without being asked to is a finding.
- **Rollback.** Fail the save with a routed 500 (Playwright's `page.route`) and check the control flips back and says why in text.
- **Truncation.** Decide whether text is cut by comparing a `Range`'s text width with the element's rect, since `scrollWidth > clientWidth` misses sub-pixel cuts. Show a full-text tooltip only where this says it's cut.
- **Popups under sticky bars.** Open each popup with hover and with keyboard focus, at rest and with the page scrolled so its sticky bar is stuck. A sticky bar sits inside the `collisionBoundary`, so a popup tucked under it passes every other check.
- **WebKit.** Run the scroll, sticky, and collapse checks in Playwright's `webkit` browser. It is built from WebKit's main branch with Playwright's patches, not Safari itself ([Playwright browsers](https://playwright.dev/docs/browsers)), so the close names what only it saw. When a WebKit bug shows on the deployed site but not on localhost, serve the dev build over HTTPS, with a local certificate or a tunnel, and look again; that difference is something seen in practice, not documented.

## Reproducing a reported bug

Reproduce what the reporter saw before fixing it: the same host, build, and data, from a recording or trace rather than a still. For a flash, pull every frame of the second around it with ffmpeg. For a long recording, pull the scene-change frames with their timestamps (`-vf "select='gt(scene,0.3)',showinfo"`) and tile them into one contact sheet (`tile`). When it won't reproduce, ask for a recording instead of shipping a likely cause, since a fix for a guessed cause ships and the bug stays.

## Scripting a page you didn't build

Before writing a browser script against it, read its accessibility snapshot in one headless browser kept open, to get each element's role and name, then write the script and run it once. Each guessed selector otherwise costs a full run.
