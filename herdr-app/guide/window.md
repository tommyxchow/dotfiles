# The window's frame and light

The light behind the window, the raised sidebar, Pane gaps, panes as cards and the edges that drag. A page of [Herdr's guide](../../docs/herdr-ui.md).

## The light

- **One light stands behind the whole window and says how things stand** (`shared/window-light.js`), from the top left: red while something needs you, green for seven seconds as you settle the
  last of it, then a faint warm white with no hue of its own, since a warm one is near the red and a cool one near the green. Only the Inbox knows, so only it says so (`lights` in `tc-side/inbox.js`,
  told as `LIGHT`), and the red dot and the count say the same without color. It changes at once and only as that changes, with nothing that moves: a wave looked like a radar, and a second of
  melting had three times as many long frames on a busy PC.
  Its colors, its shape and its strength are numbers in one place (`shared/light-colors.js`): change one there and run `node herdr-app/draw-light.mjs`, which makes the three pictures again. They're pictures
  since Herdr has no shaders, as large as they're shown and with fine noise in them: the light has fewer shades than pixels, and without it each shade is a stripe that an OLED shows.
  Nothing can lie behind all of Herdr's panels, so each block draws its own part of the light at its place in the window: the sidebar's and the row of tabs. It's never behind a page you read.
- **The light runs up to the first pane.** Herdr fills what a pane's round corner leaves with the frame's plain color, so that one corner has a piece of the light laid over it (`litCorner`), a `Popup` as a tooltip
  is. It's a view of its own (`tc-tabs/corner.js`), since a `Popup` beside the tabs' rings has each step of one lay out the whole row. It lies over a box that dims the window too, where it's a shade too bright. The gaps past the first pane are plain, so the light goes out over the panes from 480 to 900px along (`shadeOver`), and all along the row with the sidebar hidden, when the window's plain margin is beside that pane. A dark
  shade beside the pane instead was a black rim around it.
- **Nothing is drawn on an edge for the light.** A box's line is see-through and its fill ends inside it (`capsule`, and `inside` in `sidePanel`), so the line is as red as the light is right there, round the corners too, and
  goes out along with it. In light a box's line is white, since a dark one was darker than either side of it, and the panel's keeps the fill under it, since at rest a white one is lost there. A line drawn on top, worked out to stand out from what's behind it, looked fake however it was tuned (Tommy, 12/26).

## The frame

- **With Pane gaps on, the sidebar is one raised panel in the window's frame** (`shared/frame.js`). It's four blocks of two mods, so each wraps what it draws in `sidePanel`, which draws its slice of
  the light, the panel over it and the line around that. `insideOf` in `shared/sidebar.js` says how wide what's in it is: up to a whole pixel at any zoom, since a drawn picture is cut at a fraction that a filled box is rounded out over. It starts level with the panes. Over it the page buttons and the two tools float in boxes of
  their own (`floating` in `tc-side/top.js`), in one row with the tabs', and `shared/nav-button.js` has the box, how far in from it a button lies and its corner. The panel is `t.chrome` and the frame `t.canvas`; the panel lets some of the light
  through at its top and none from 330px down. Nothing in the sidebar may paint the plain background over that, or it has a dark band (Tommy, 12/24): a list says with `lit` how far down the light
  is behind it, and its end fades only past that (`shared/scroll-bar.js`). Small gray words up there take `onLight`.
- **Everything filled along the window's top is as tall and as high**: the page you're on, the open tab, Files and Changes (`buttonTall`).
- **Herdr says how tall a block is with no gaps**, whatever Pane gaps makes of it, so where something starts in the window comes from `panesAt` and
  `listsAt` in `shared/sidebar.js`, never from a block's own `size`.
- **A pane is a card with no outline**, since its shade tells it from the frame, and the ones you aren't in are a little fainter (12%, since at 25% light's second gray fell under 4.5 to 1): `VEIL` in `make-layout.mjs`, and the same number in `shared/page-bar.js` for the row
  over a page, which Herdr doesn't fade. `pane_edge` in a theme is the page's own color, but for one so black that its frame can't be darker, where it's a hairline.
- **A double click on any edge that drags puts it back** (`shared/edges.js`, 12/24): the sidebar to 480 or what a narrow window has room for (`sidebarStart`), the side panel to 368, the panes of that split to equal
  shares, and the line under Spaces to its rows' height. Herdr has no such thing and tells no mod of a press on its own edges, so the row of tabs hears presses and
  releases in the whole window, never moves, and each pane's strip says where it is. It takes the whole gap and 6px past it on both sides (`PAST`), which is what a terminal keeps free around its words, and the hand may move 6px between the presses and while it's down (`SHAKES`), so it counts the presses itself (`Presses`). Herdr drags only from 3px either side of its own line, which beside the sidebar is the gap's far side, so `shared/sidebar-grip.js` drags from the rest of that gap. `pane.resize` works from the panes as last
  drawn, so borders go one at a time. A press in Herdr's dialog reaches the edge behind it too, so `herdr-app status` is asked first, only once a double click is on an edge.
  Left as it is: a double click on a button of Herdr's that closes its dialog or menu at the first click resets an edge right behind it, and while the bar that sends typed words is up no edge resets.
  Five or more panes in lines that could be split two ways are left alone. To take it out, drop `edgePressed` and `edgeReleased` from `tc-tabs/main.js`.
- **A drag keeps its cursor with `dragCursor` from `shared/drag-cursor.js`**, over the whole window while it lasts, since Herdr goes by what's under the pointer. It takes the presses and the wheel under it, so the drag ends on `on_window_mouse_up`. `shared/drag-cursor.test.mjs` names the drags that have none, each with why, and `test/hands.mjs` fails a part that lights up and can be pressed without `cursor_pointer()`.
