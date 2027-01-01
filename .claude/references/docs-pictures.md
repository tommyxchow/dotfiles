# Pictures, charts and videos in a doc

Look here when you add one. Numbers are a live chart. Screens and diagrams are pictures, embedded as `![what it shows](relative/path.png)`. A path alone, or `![[name.png]]`, shows as raw text.

## Pictures

- **One photo or render I look at for itself** stands alone at the column's full width, with its caption as text under it. For an original PNG, start the alt text with `Photo:` or `Render:` so the check can tell it from a sheet. The check takes a JPEG on trust unless its caption describes a comparison. It can't tell what the pixels show. Save a photo at least 1,900 pixels wide, and a render 2,560. Show Blender renders at native 4K (3,840 pixels wide). Keep smaller tests private. One sheet of several is only for options compared at a glance, and `picture.mjs` makes it, never a layout you make up.
- **Show the latest version of each view first.** Link to earlier comparisons. Keep pinned originals together at the end and check that each comment still opens on the right picture.
- **Before adding a batch of pictures or videos**, check how much space `~/docs` will use. At 3 GiB or more, flag the size and look for duplicates. Keep originals and ask before deleting anything.
- **A before and after are a pair**, two files on one line, both the same size: `![Before: …](a.png) ![After: …](b.png)`. Docs lays them over each other with a line I drag, and puts each side's words in a row under them.
- **Each side of a pair says, in one or two whole sentences, what I'm looking at and the one thing to notice**, and for a photo where and when it was taken, as far as its source says. Like `Before: The village of Passchendaele from the air, before the Allied offensive of 1917. Its streets meet in a star at the center.` and `After: The same ground after the offensive. The star of streets is gone under shell holes.`, never `After: nothing but shell holes`. A screen gets the same: `Before: Home with twelve agents. The gap under each card jumps as a card opens.`
- **Where a photo is from** is a link by itself, right under it with an empty line between. Docs sets it small, as the last line of the picture's words.
- **A result with several views is a group, each view its own file**, under the words it belongs to, so seven topics are seven places and never one tall sheet. Put a group's lines right under each other, each with a caption, and Docs shows them in the room of one. It hides all but one, so a question's options keep an empty line between or go on one sheet.
- **A video** is written as a picture is, `![what it shows](clip.mp4)`. It works wherever a picture does: in a group, as one side or both of a before and after, on a question, on Today, and with my comments on one moment of it. It plays for up to 60 seconds without its sound, so keep it to about ten. Its first frame stands for it until I press play, and in the phone PDF, so start on one that shows what it's about.

## Diagrams

**Draw one when I'd otherwise hold three or more parts in my head**, like what talks to what, an order with a wait or a way back, or what a change adds and takes away. Two parts, a plain order of steps, or a list stays in words.

- Make it with `node ~/.claude/skills/uat/picture.mjs <spec> <out.png>` and a `draw` panel, whose kinds are at the top of that file. On GitHub, use Mermaid.
- It makes one point, which its title says, with about seven boxes, a few words on each line, and the path it's about marked `main`. The sentence above it says what to see.
- Name only the dark file in the doc, since Docs finds the `-light.png` copy beside it. Fix what the script warns about, look at both, and keep the spec in the doc's folder. To redraw one with the current look, run its spec again with a fresh output name.

## Charts

Put `<!-- chart: line, unit: MB -->` directly above a pipe table, with labels in the first column, bare numbers in the rest, and an empty cell for a gap. The kinds are `line`, `bar` and `stacked`, and the unit is optional. The same kind and unit on tables in a row gives them one scale.

- `, mark: Tue` highlights the row labeled `Tue` on a bar chart with one series.
- `, event: 5 = The window ended at install 5` marks the row labeled `5` on a line chart, even when it has no number.
- `, limit: Swap threshold` draws the column of that name as a dashed line. Repeat the limit in every row.
