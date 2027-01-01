# Directions, pictures, and designs

Read this before drawing options for me to pick from, making a mockup or a picture I'll look at, or building from a design you were given. `ui.md` has the core, with the Mobbin search that comes before any drawing.

## Directions to pick from

- **A new screen or a new look with no design to follow gets a few directions that truly differ, to pick from.** In my own repos put your pick live at once, with the others drawn beside it. I pick first in any other repo, when a redo is slow or when I lose something I use. Each uses only data and controls the app has or the task adds. They differ in something bigger than color, like layout or mood, and give one that lives on light or material a small live sample too. Keep a numbered question with the picture so I can switch, marked `(live now)` once it's live. Here, and whenever I pick between looks, at least one rethinks the part instead of rearranging it, with an idea other apps don't have, and one stays calm and plain. The bold one reads at a glance, fits its neighbors and the project's colors, is cheap to run, and is your pick when it's truly better; say so when it costs more code. Put your pick first, and label each as "The picture standard" below says. One size, one theme, no critic. Skip this when a spec, a sibling screen, or the design system settles the look.
- **Sketch an idea, then show its look live.** When what's open is an idea or a layout, put all versions side by side on one plain HTML page first, with real words and the app's own font and colors, and show a picture of it. Skip that when the choice is about color, spacing or motion, or in a web app whose own parts are as quick, and build it in the app. A sketch is called a sketch, and is never the spec.
- **A drawing settles the layout, and only the real screen settles the feel.** When options you can't rank yourself differ in how they press, move, scroll, or read, build them into the screen behind a switch, on a web page the one in `~/.claude/plugins/marketplaces/interfaces/skills/variant/picker.md`. It starts on your pick, and the others come out once I pick, or before other people get it. A new look for many screens goes on one first, then on the rest once I've used it there, or you have while I'm away.
- **When the question is how much, let me tune it by hand.** When I send back a width, shade, size, or speed without a value, add a temporary control for it, like a slider. It starts at your best guess and comes out once I stop.

## The picture standard

A picture I pick from or compare, like directions, a before and after, or a worker's report, follows one standard:

- **Draw it with `node ~/.claude/skills/uat/picture.mjs <spec> <out.png>`, never a label script or a page of your own**, a sketch aside, however small the change. Before sharing the doc, run `node ~/.claude/skills/uat/picture.mjs --check <doc.md>` and fix what it lists. The top of that file shows a spec and what to give it for each kind of picture, and the script picks the layout and sizes.
- Before and after show the same content at the same crop. Each cap is `Before` or `After` plus at most a few words, like `After, light`.
- Each thing that changed gets a mark whose box goes around the thing itself, with one short note in the legend. A picture of options needs none when their names say it. When a gap or a size is what the picture is about, and only then, `measure` draws it with its number, like 4px.
- A whole screen shows where the change is, and a close-up in the row under it shows what it is.
- **Options that are whole windows or screens are too small to judge side by side.** Under their sheet, still above the options, put each one's own full picture on a line of its own, captioned with its letter, like `![a. Floating controls](shots/a.png)`, and do the same in any doc that repeats the question. The phone page puts each under its option.
- A sheet is for comparing. What I look at for itself, like a photo or a render, stands alone in the doc, as `docs-pictures.md` says.
- **A breakdown shows how a picture was built**: one camera, one layer at a time, from gray shape to final look, each with a one-word name. Make one when I say `breakdown`, or when it clearly helps explain the work, not for every scene. It's one still with the steps side by side, zoomed in where a layer is small. A film of each layer wiping over the last is only for when I ask or a showpiece.
- Each question's options sit together in one section under its own heading, in question order, with nothing from another question inside it. Each panel carries its question's number and its letter, like `1a` and `1b`, so a reply like `31b` names question 31's panel labeled b.
- Fix what it warns about, like words too small to read. A page past two screens is split by screen.
- Check the half-size copy it writes while you work, and look at the finished picture at full size before I see it. One caption line names what wasn't tried and what looks off, like a cut edge, and whether that's the app or the picture. Redraw and look again only at a picture that changed.

## Building from a design

- A mockup or design I hand over is the spec unless I call it inspiration: match its layout, content, and look, and let the craft skills fill in what a picture can't show, like hover and press states, the motion `ui-motion.md` asks for, empty states, and other sizes. An improvement to the design itself comes to me as a pick beside it, never mixed in.
- When a prototype is the spec, an explicit line in the ticket wins, then the rendered prototype for layout, content, and control order, then the nearest existing page. Interaction patterns like popup placement follow `ui-controls.md`, not the prototype.
- A question about how a screen looked or should look starts from the before screenshot or recording when one exists, then the code.
