# Building a real-feel piece

Read this once I've asked for or picked a real-feel (skeuomorphic) piece, or before drawing one as a direction. `ui.md` says when to offer one. This comes from two batches built in December 2026, and one metal piece built from these notes as a test. The second batch was only seen in test renders, so treat it as a strong starting point and trust what you see over what it says.

## What makes it look real

- **Give glass and metal something to reflect**: one small room, shared by every piece, plus the color each piece sits on. This helped most, and a plain gradient in its place reads as plastic.
- One light covers the whole screen, and each piece casts two shadows: a tight one where it touches the page, and a soft one that falls only away from the light. Any on the lit side reads as a glow. A soft shadow from a thin edge never gets fully dark, so ease it in from its darkest level, or a faint line shows where it ends.
- **Light metal with one broad, soft sheet** over about half its face, brightest in one spot and fading both along the grain and across it. Narrow bands look darker, and like a curtain.
- Letters etched in metal are bare metal: pale, with the piece's own scratches running through them and a thin shadow on the side toward the light. Flat near-white reads as paint, and a pale lip under them reads as raised.
- Metal has a thin cut edge, about 1.5px, bright toward the light and nearly dark on the far side.
- Light goes through glass: its color is deeper where it's thicker, and it tints the page behind it.
- Thin smoke is a sheet, not a cloud of dots: join the points that leave the source into a tube, make it fainter as it spreads, and give it uneven strands, or it looks like plastic film.
- Mirror a repeated corner pattern, never turn it by 90 degrees, and look at the gaps as well as the lines.
- Each material has its own weight. A press goes down fast and comes back slower.
- These looked fake and were cut: chrome lettering, strong fingerprints, a glow on all four sides of a field (light only the lower lip), full rainbow foil, busy swirls, and raised text on metal.

## Two pieces to start from

- **A card with a profile or a few facts**, the one I said I'd use: brushed blue metal with a foil seal. Which sample I meant is a session's reading. One rounded-rectangle shader draws it, with a highlight stretched across the grain, etched text drawn from the real HTML text, a mostly silver seal of pleated foil with two thin wedges of color, and a spring tilt toward the pointer. The blue is vivid, about `#2456c9`, and goes to sky blue where the light is strongest. Its light comes from the same side as the page's.
- **A headline of a few large words**, as a one-off. The real text sits under it for screen readers and copying, and chrome is still out.

**For a fun, creative piece, look through all of history first**: an old instrument, a craft, a map, a way of sending signals. Take how it worked as well as how it looked, since a real mechanism gives the piece something to do. This isn't for work screens.

## How much of it

- One or two pieces a screen, as `ui.md` says. Up to three, with one as the hero, was suggested but never tried.
- Text I read, numbers, and layout stay plain, apart from the headline and the card above. The material goes on what I touch, or on one key figure, with one accent color.
- Tabs, a field, a checkbox, a slider, progress, a menu, and a toast can take it and still be used every day. A showier one, like cloth or a bubble loader, appears once in an app.
- **Frosted glass** is for something that floats with content behind it. CSS does the blur, and the shader adds only the edge, haze, and shadow. It turns into a solid color under `prefers-reduced-transparency`. Blur over content that moves is untested, so try it in a real browser first.

## Building it

- One hidden WebGL canvas draws every piece and copies each to its own small 2D canvas. The loop stops when nothing moves, and pieces off screen are skipped.
- A real button or input sits under each piece for the keyboard and screen readers. Without WebGL, a plain CSS version takes its place, and reduced motion jumps to the end state.
- Use premultiplied color, or glows differ between browsers. Keep the brightest light clear of small text at rest, and measure 4.5:1 there from the drawn pixels, since the tokens don't know what's behind it.
- Keep the numbers for feel, like press depth and speed, in one table, so they can be tuned together. For something that leans toward the pointer or a finger, start from 8 degrees up and down and 10 sideways, on a spring of stiffness 130 and damping 13: it swings about a degree past flat and rests in about a second.
- The graphics code is compiled on a first visit and kept after that, so try a piece once in a clean browser profile. Call each heavy function from one place, keep loops from being unrolled, and compile in the background with the text already showing.
- Keep every shading value from going below zero, and check a 3x picture for the pure black specks one leaves, often only at phone size.

## Checking it

- Render every piece and look at it, since most faults didn't show in the code. A strip of frames from a press or a drag shows faults a still hides.
- A fresh reviewer who saw only the pictures helped most, so here the critic can look twice instead of once. Fix the worst three findings first, keep a copy of each round, and stop after two or when the notes conflict.
- In headless Chrome on my PC, the metal test piece draws nothing at rest and misses no frames while it tilts. A real phone is still unmeasured.
- Motion, sound, and real speed still need my eye, so the close names them as not tried by hand.
- **After a rich piece ships, add its general lesson here**, worded for any piece, and leave what fits only that piece in its own doc.
