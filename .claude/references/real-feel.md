# Building a real-feel piece

Read this once I've asked for or picked a real-feel piece, or before drawing one as a direction. `ui.md` says when to offer one. This comes from two batches built in December 2026. The second was only seen in test renders, not a real browser, so treat it as a strong starting point and trust what you see over what it says.

## What makes it look real

- **Give glass and metal something to reflect**: one small room, shared by every piece, plus the color each piece sits on. This helped most, and a plain gradient in its place reads as plastic.
- One light covers the whole screen, and each piece casts two shadows: a tight one where it touches the page, and a soft one away from the light.
- Light goes through glass: its color is deeper where it's thicker, and it tints the page behind it.
- Each material has its own weight. A press goes down fast and comes back slower.
- These looked fake and were cut: chrome lettering, strong fingerprints, a glow on all four sides of a field (light only the lower lip), full rainbow foil, busy swirls, and raised text on metal.

## Two pieces to start from

- **A card with a profile or a few facts**, the one I said I'd use: brushed blue metal with a foil seal. Which sample I meant is a session's reading. One rounded-rectangle shader draws it, with a highlight stretched across the grain, etched text drawn from the real HTML text, a mostly silver seal with two thin wedges of color, and a spring tilt toward the pointer. Its light comes from the same side as the page's. It drew nothing while idle in test renders, and its speed on a phone was never measured.
- **A headline of a few large words**, as a one-off. The real text sits under it for screen readers and copying, and chrome is still out.

## How much of it

- One or two pieces a screen, as `ui.md` says. Up to three, with one as the hero, was suggested but never tried.
- Text I read, numbers, and layout stay plain, apart from the headline and the card above. The material goes on what I touch, or on one key figure, with one accent color.
- Tabs, a field, a checkbox, a slider, progress, a menu, and a toast can take it and still be used every day. A showier one, like cloth or a bubble loader, appears once in an app.
- **Frosted glass** is for something that floats with content behind it. CSS does the blur, and the shader adds only the edge, haze, and shadow. It turns into a solid color under `prefers-reduced-transparency`. Blur over content that moves is untested, so try it in a real browser first.

## Building it

- One hidden WebGL canvas draws every piece and copies each to its own small 2D canvas. The loop stops when nothing moves, and pieces off screen are skipped.
- A real button or input sits under each piece for the keyboard and screen readers. Without WebGL, a plain CSS version takes its place, and reduced motion jumps to the end state.
- Use premultiplied color, or glows differ between browsers. Measure a label's contrast from the drawn pixels, since the tokens don't know what's behind it.
- Keep the numbers for feel, like press depth and speed, in one table, so they can be tuned together.

## Checking it

- Render every piece and look at it, since most faults didn't show in the code. A strip of frames from a press or a drag shows faults a still hides.
- A fresh reviewer who saw only the pictures helped most, so here the critic can look twice instead of once. Fix the worst three findings first, keep a copy of each round, and stop after two or when the notes conflict.
- Motion, sound, and real speed still need my eye, so the close names them as not tried by hand.
