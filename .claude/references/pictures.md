# Pictures

Read this before you show me anything visual: a screen, a 3D scene, a level, a game, a chart, a diagram, a photo or a film. `ui-directions.md` says when to draw options for me and how to build from a design.

**An easy picture that's good enough wins. Use the tool when it's the quickest way, or when the picture is for a choice or to keep, and never redraw one only for its looks.**

**Lay it out however shows the thing best**: dense or roomy, one large with small ones around it, a grid, a map with its cut, a strip of moments, or a layout you make up. Only this is fixed:

- It has our font and colors, and works in both themes.
- Words stay readable and never overlap.
- No picture is stretched.
- Every picture says what to notice, on it or in its caption.

The tool is `node ~/.claude/skills/uat/picture.mjs <spec> <out.png>`. It keeps the first three for you, and warns where it can't. Rows with `across` are as small as you ask for, so check their words yourself. The top of its file shows a spec, and `html` in one is a free page. Look at the finished picture before I do, and say what wasn't tried or looks off.

## What suits what

- **A screen**: the whole one shows where the change is, and a close-up under it shows what it is. A box goes around each thing that changed. `measure` draws a gap or a size when that's what the picture is about.
- **A 3D model reads like an ArtStation portfolio**: a large render, then gray, wireframe and a close-up, all from one camera (`across: 1`, then `across: 3`). Show it on a Docs page, never as loose files. Render at 2,560 pixels wide or more, and Blender at 3,840. Keep smaller tests private.
- **How a picture was built**: one camera, one layer at a time, each with a one-word name, when I say `breakdown` or it clearly helps. It's one still with the steps side by side, zoomed in where a layer is small. A film of each layer wiping over the last is only for when I ask or a showpiece.
- **A map, a level or a render with parts to point at**: `labels` pins words to a point, and they move apart by themselves. `measure` takes its own words, like `120 m`. A cut through a map is a line chart under it.
- **Many views**, like a turntable, a game's moments or every state of a button: a row with `across: 6`, each with a word or two.
- **Two of anything to compare** are a pair with a line I drag (below): a render and a photo, gray and finished, two films, two diagrams. Use a sheet side by side for three or more, or when I need to see both whole at once.
- **Options** go on one sheet per question, in its order, each named with its number and letter, like `31b`. Whole screens are too small to judge there, so each also gets its full picture on a line of its own under the sheet, above the options.
- **What moves** is a film of about ten seconds, or a strip of its moments.

## In a doc

Embed one as `![what it shows](relative/path.png)`. A bare path or `![[name.png]]` shows as raw text. Name only the dark file, since Docs finds the `-light.png` beside it. Keep the spec in the doc's folder, and redraw to a new name.

- **A photo or render I look at for itself** stands alone at full width, 1,900 pixels or more. Where it's from is a link by itself under it, with an empty line between.
- **A pair** is two files on one line: `![Before: …](a.png) ![After: …](b.png)`, or any two names, like `Render:` and `Photo:`. They can differ in size and shape. Show the same content at the same crop where you can. Each side says in a whole sentence what I'm looking at and the one thing to notice, and for a photo where and when it was taken if its source says, like `After: The same ground after the offensive. The star of streets is gone under shell holes.`, never `After: nothing but shell holes`.
- **Several views of one result are a group**: their lines right under each other, each with a caption. Docs shows one at a time in the room of one.
- **A video** is written as a picture is and works wherever one does. It plays without sound for up to 60 seconds. Start on a frame that shows what it's about, since that one stands for it.
- **A model I can turn** is 36 pictures from one circle round it, ten degrees apart with the camera going to its right each time, in a folder whose name ends in `.turn`, as `01.jpg` to `36.jpg`. One line shows it: `![The tank from all sides. What to notice.](tank.turn/01.jpg)`, and dragging turns it. Keep the camera, its height, the light and the size the same in all of them, and start on the best side, since everywhere else only `01.jpg` shows. 1,440 pixels wide is enough, and JPEG keeps the lot under about 10 MB. It doesn't zoom or tilt, so add a close-up where that matters.
- **The latest version comes first.** Link to earlier comparisons. Keep pinned originals at the end, and check that each comment still opens on the right picture.
- **Before adding a batch**, check how much space `~/docs` uses. At 3 GiB or more, tell me and look for duplicates. Keep originals and ask before deleting anything.

## Diagrams

**Draw one when I'd otherwise hold three or more parts in my head**, like what talks to what, an order with a wait or a way back, or what a change adds and takes away. Two parts, a plain order of steps, or a list stays in words. Use a `draw` panel, or Mermaid on GitHub. It makes one point, which its title says, with about seven boxes, a few words on each line, and the path it's about marked `main`.

## Charts

**Numbers become a chart when their shape is the point**: a trend, a spike, a gap that grows, or one bar that stands out. Two numbers never do, and neither does a table I look things up in. Ask it of every table you write.

Put `<!-- chart: line, unit: MB -->` directly above a pipe table, with labels in the first column, bare numbers in the rest, and an empty cell for a gap. The kinds are `line`, `bar` and `stacked`, and the unit is optional.

- **To compare two sets, put both in one chart** as two columns, so each gap shows at once. A dragged line hides half of it. Where they must be two, they share one scale: tables in a row and charts in one picture do by themselves, and two picture files need the same `scale: { low, high }`.
- `, mark: Tue` highlights the row labeled `Tue` on a bar chart with one series.
- `, event: 5 = The window ended at install 5` marks the row labeled `5` on a line chart, even when it has no number.
- `, limit: Swap threshold` draws the column of that name as a dashed line. Repeat the limit in every row.
