# The look

Sizes, colors, corners, depth, words, icons and themes, and the shared parts that have them. A page of [Herdr's guide](../../docs/herdr-ui.md).

## One set of parts

- **A change of look starts in `shared/look.js` and `themes/`.** Leave the interface and terminal families to Settings. `UI_FONT` names the bundled fallback. `interface-font.js` measures other families in the window, and `figures.js` keeps changing digits the same width. The reading choices in Settings and Docs come from `shared/serifs.js`. In a serif a section's heading leads by its size and isn't bold, so draw one with `sectioned` and `readingSection()`, and never with `typeSize.heading` alone.
- **Pages outside Herdr use `pick-theme.mjs`.** `pageTheme` dresses the two theme files as a panel would. `fontCss` embeds the fonts and `pageCss` exposes the same colors, corners and `typeSize` names to the phone PDF, phone choices, picture captions, diagrams, mock-ups and the parts comparison. The walk's captions and contact sheet use the dark theme over footage. The PR report is a Herdr page. For a mock-up use `var(--font)`, `var(--ui)`, `var(--ink)`, `var(--card)` and `var(--box)` in the spec. A picture of a chart uses the same `seriesLayout` in `shared/chart-math.js` as Docs.
- **Our mods look like one set, and Docs is the look I like.** Take text sizes, rows,
  corners and icon size from `herdr-app/shared/look.js`, buttons from `buttons.js` beside it, the readable or
  full width switch from `width-switch.js`, a hover that
  carries more than a line from `hover-card.js`, a list's rows from `row.js`, a text box from `field.js` (one with rows calls `caretInSight` from `caret-in-sight.js` as it changes and gets the keyboard, or a long dictation leaves it at its top),
  anything that lights up, fades, rises or folds from `motion.js`, a bar that floats over a page from `float-bar.js` (its buttons in a `floatRow`, as far apart as from its edge, and what steps through a page in `floatSteps`; it's at the page's foot however short the page is, on Tommy's word, 12/25, and what's in it is there from the start and keeps its room, since Tommy took a button that came with the last lines for a glitch, 12/25), a choice's letter from `choice-letter.js`, or `shownLetter` in a sentence, so it's a capital on screen and still small in what's sent, any other letter or number in a box from `centered.js`, who a line talks about from `called` in `session-name.js`, which puts HQ in capitals, the font of code from `code-font.js`, where `codeWords` sets a branch, a commit id, a command or the path over a file's code among other words,
  a time, a date, a duration or a count from `format.js`,
  anything else from `tc-docs`, and colors from Herdr's theme unless ours would be better, so a mod follows when Herdr's own design changes. When two mods need the
  same part, move it to `shared`. For effects and mechanics, use what Herdr and its kit give. Build ours only when it's quick and cheap or fixes something in Tommy's way, and look at Herdr's open pull requests and unreleased commits first, since it may be about to do it (12/25). Looks Tommy picked stay, and are held against Herdr's own only when it ships a redesign. Websites and apps can go custom.
- **Every color and corner of the approved look is in `herdr-app/shared/look.js`.** Every panel
  takes it: it puts it on with `const t = dress(...)` in `render`, draws
  with that `t`, and types in no fill, line or corner of its own, taking what `t.hover` and
  `t.selected` don't cover from `lookOf(t)`. The shared pieces already read it, and draw a panel
  that isn't dressed as before. Changing `LOOK` there to `original` or `today` takes every dressed panel back.
- Build a mod so changing it is cheap: each panel stands alone on the shared code, and a list a person might change, like kinds, steps, sections and their order, or colors, is data in one place with its default in code, read from the machine's settings where one exists, never scattered through the drawing code. That is structure, not options: don't add a setting nobody asked for, and don't split a list into its own file until another mod needs it.

## Shapes and depth

- **A thing inside a rounded box is as far from its top and bottom as from its end, and takes its corner from
  `nested(outer, gap)` in `look.js`**: the box's corner less that gap, the box's line counted. One further
  in than the box's own corner keeps its own, and a button that's in several places looks the same in all of them.
  The Kitchen sink names one that's off by over 1.5px (`herdr-app/parts/corners.mjs`), so draw a new shape there in its box, lit.
  **Every big panel has the same corner on all four sides**, the sidebar, a page, a pane of a split, Files and Changes: `ROUND` in `folded.js`, 13px, the most Herdr rounds a pane. What's inside a
  panel gives way to that corner, never the other way round. The same check fails for two that stand beside each other and differ. Tommy, 12/28: "all borders ... ideally, probably should be consistent".
  Herdr rounds a box by at most half its shorter side, so a flat one with a large corner is made higher and cut (`groundUnder` in `hills-strip.js`).
  Then look at it at real size. What holds words says how tall a line is, or they sit up to a pixel high and the icon beside them looks low: `WORDS_TALL` from `look.js` for a bar with buttons, `LINE_TALL` at the top of a page, a card or a menu, and `LEAD_TALL` for words at 14.
- **A square thing in a round box has its corners painted over in the color of what it stands on**, since Herdr cuts only along straight lines (`cornersOver` in `shared/page.js`). So `drawPiece` is told its
  `ground` wherever that isn't the page. The Kitchen sink names a corner that's another color than the ground beside it, dark and light.
- **Only the main button has depth** (`solidButton` in `buttons.js`, drawn by `metal.js`, and Send in the Inbox): a steel rim whose face goes down when it's
  pressed, with a light where the pointer is. So depth means "this is the one to press", and every other button is flat, one that's off too. One
  group has one, and where many show at once the first has it and the rest are flat, as on Home. Its width is its words', so it's drawn from pieces that stretch (`stretched` in `shapes.js`).
- **A shadow says how high something floats, and there are three, `raised` in `look.js`**: `card` for one that lifts under the pointer, `tip` for a tooltip or
  what's being dragged, `menu` for a tab that's off its row, a menu, a hover card or a dialog. Put it on with `.map(raised.menu)`. What lies flat on the page has none, and a test
  fails on a shadow drawn by its size. All that floats is one material: `t.popover`, which is a clear step lighter than the page in a dark
  theme since a shadow hardly shows there, with the look's `rim` around it. A tooltip is a step lighter again (`tipFill`).
- **Distances are the steps in `SPACES`** (`look.js`): by 2 up to 16, then by 4 to 32, 40, 48 and 64. A test fails on a new one that isn't. Take a shared part's own first, like `CARD_SIDE`, `FLOAT_PAD` or
  `underRows`, since a step only says how far and those say what for.
- **Words that step back go down a gray, and only icons, pictures and controls fade.** A fade on a gray drops it under 4.5:1 at once. `stepsBack(t)` is the theme for a row that's quieter than its
  neighbors, like a choice you didn't take, `onSelected(t)` the one for a state's color on a picked row, and `FADE` names the fades. All three are in `look.js`, and a test fails on a fade typed by hand.
- **Each text size has one line height, in whole pixels, by name in `look.js`**: `SMALL_TALL` 16, `LINE_TALL` 20, `LEAD_TALL` 21, `SUMMARY_TALL` 23, `BODY_TALL` 24 and `INTRO_TALL` 25, or `tallAt(size)`.
  Different on purpose: `WORDS_TALL` 18 for one line in a button or a bar, a title's own ratio, and a doc's text, which goes by the reader's size.
- **A round thing with a line around it in a color far from its own is `ringed` from `shared/ringed.js`**, never one element with a fill and a border, where the fill shows as a broken fringe outside the line.
- **Herdr's border color is see-through.** A line drawn over another comes out stronger than
  a single one, so draw each edge the same number of times all the way around.

## Colors and themes

- **Ask for a color by what it's for, never by its hue**: `t.needs`, `t.added` or `t.link`, not `t.ansi1` or `t.accent`. The names are
  `ROLES` in `look.js`, each with the color it takes in a theme that doesn't set it, and our theme files set them all, which
  `check-themes.mjs` checks. A test fails on a hue in a mod. A job with no name yet gets one, there and in each theme file. Only code, spaces,
  file icons and a doc's kind keep the terminal's colors, and a theme can name its own for code (`OPTIONAL` there), which Files, Changes and docs all take from `codeColors`.
- **Only our own themes are supported: Tidy and the Bearded ones**, since Herdr's name none of the colors our panels ask for. Whatever offers a theme takes `OUR_THEMES` from `shared/bearded.js`. With one of Herdr's on, `filled` in `look.js` only keeps what's written readable and what needs you red, so don't tune how one looks.
- **The Bearded themes are made on each computer** (`herdr-app/bearded.mjs`), since their GPL-3.0 license keeps them out of this repo. `shared/bearded.js` is the
  list: swap a line there for another file of the extension, and the next install makes it and takes the old one away. A color that can't be read in our panels is moved
  lighter or darker there by its contrast, so change how they're mapped in `convert`, never a made file. Settings shows about 13 letters of a name, in the order of the
  alphabet. The one you use stays when it leaves the list, since Herdr doesn't open a layout whose theme is gone.
  In a dark one no big surface is lighter than the theme's own darkest, and what's behind words keeps only a hint of its color (`calmed` and `backdrop` there): Arc Reversed's blue made a mud of the red
  light, and Tommy picks a dark theme for its dark. What needs you is a true red in each, never the theme's orange.
- **In a dark theme a thing stands out by how much lighter it is, so that's a ratio, not an amount.** The same share of the text's color laid on pure black is a
  weaker step than on Tidy's gray, and OLED's cards nearly vanished. So `convert` picks the color the steps are made with (`STEP`), lightens a menu that's too near
  the page (`FLOATS`), and `bearded.test.mjs` holds each step to Tidy's.
- **A color beside plain words is never louder than they are** (`QUIET` and `noLouder` in `look.js`). Theirs are picked for code, where a yellow may outshine the rest,
  but on Home it outshone the red of what needs you. Code and the terminal keep them as they are.

## Words

- **Choose text by its job in `shared/look.js`.** Use `TEXT` for a row's ordinary words and `typeSize` for a different size, both to measure and to draw. Put `.map(textStyle.section)` on the words of a page or sidebar heading and `.map(textStyle.group)` on a group in a page's list. Keep sidebar counts and details regular, even beside a semibold heading. The row sets the line height. The reader shares `titleLine` and `readingLine` with its placeholders and marks. Keep the reason for a special size beside it in `look.js`. `test/text-styles.test.mjs` checks the panels and shared parts.
- **A name with a line under it is medium. A list of one-line rows is regular, in every section and page**, and so are titles that are sentences, like what happened and what Tommy asked. Weight comes from `shared/names.js`: `nameWeight` and `rowWeight`. It goes by the list and not by the row, and red, a mark or a dot says what needs him or is new. The same weight is used in light and dark: measured on screen, words in light have 11 to 26% less ink, so a lighter one there would be thin.
  In the font we have, medium shows only a little beside regular at 100%, which is meant: Tommy likes the calm look and wanted
  "more variety sometimes" (12/25). A task and the character that does it are `taskWords` and `whoWords` wherever the two stand together, or they read as one sentence.
- **Words of ours that can wrap go through `pretty` in `shared/pretty.js`**, as text on the web takes `text-wrap: pretty`: the last word never stands alone on its line, and no line is added. Markdown goes through `heldWords` in `quotes.js`, or `neat` with its quote marks curled, and what holds words that can be selected through `copiesPlainly`. `parts.test.mjs` fails for a text that skips it. Code, a table's cells, a tooltip and what's cut with "…" stay as they are.
- **An empty list says which kind of empty it is, with one way on**: `notice(words, color, button)` in `shared/notice.js`, and `failed(what, error)` for one that couldn't load. The friendly line under an all clear comes from `shared/cheer.js`, where all of them are one list, each with the fact it needs, and `shared/day-facts.js` has the facts, out of what Home has read already. A new one comes once you've been away for an hour. It says nothing while an agent's work has gone wrong.

## Icons

- **Every icon is Phosphor's, in bold, and `herdr-app/icons.mjs` is the one list of them**: our name for each beside its name there. The code
  uses only our names, so another set goes in by changing that list. For a new icon, add its line and run `node herdr-app/icons.mjs
  tc-docs/<name>.svg`, which draws it from Phosphor's own files. Never draw one of Herdr's (`mods/workspace-chrome` and the like), which are
  another set, and a test fails for it. None is filled for being where you are, since its button
  has a background for that; only a mark whose fill means something is, like a pinned pin.
- **Icons have a gutter**: a list or a card with some has them in one narrow column at the left, a heading's fold arrow too (`headArrow` in
  `tc-side/parts.js`, `COLUMN` in `shared/agent-card.js`), and all words start beside it. The gutter is inside the column: its icons start on the heading's edge, never out in the margin. A row with a mark of its own there has its arrow at its end.
  A section of the sidebar has its icon there instead (`SECTION_ICONS` in `tc-side/section-icons.js`, one per meaning), and the arrow only while it's folded or the pointer or the keyboard is on the heading (`headMark`). A heading inside a section has the arrow alone.
  A drawing that isn't in the middle of its frame stands off that column's line, which `ACROSS` in `icons.mjs` puts right.
- **A line that folds has its arrow in the left column, and how it stands at its right end**, in the Inbox, on Home and in the sidebar's groups, open and closed, so nothing but the arrow moves. It stays
  at the right only where something else you use has the left: a question's number, the circle of what you're asked to do, an agent's character, and a computer's or a menu's icon.
  A day in Activity's week has it there too, since its words share their left edge with the lines under them.
- **The mark in front of a pull request is what kind of change it is**, wherever one is listed: a star for a feature, a wrench for a fix, a flask for a
  test, a box for a build and a broom for the rest, from `CHANGES` in `shared/titles.js`, which reads it off the title's `fix(chat):`. A title with none has the
  mark of a pull request. The mark's color is still how it stands, and the words at the end are too, except on a draft, which has the part it's of there. The heading counts every row, and its tooltip says how many are drafts.
  The last updated comes first (`sidebar.md`, "To review, Your PRs and the cloud").
