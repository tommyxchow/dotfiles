# The hills at the sidebar's bottom

The Bay, its light, who stands there and what moves. A page of [Herdr's guide](../../docs/herdr-ui.md).

- **The Bay's hills** are at the sidebar's bottom (`tc-side/town-strip.js`).
  `town-scene.js` paints them, as shapes: no picture and no other program. What makes it the Bay is all in `town-bay.js`: `HOURS` and
  `SEASONS` are its colors, `LAND` how the hills lie, `ROAD` the highway, `CITY` the skyline beyond the water, and the fog and the first oaks. Another
  place would be a file like that one. `oaksFor` adds an oak for each thing that shipped, 60 at most. From the first of December to the sixth of
  January one fir is lit. To take the city out, empty its three lists.
- **It's made ahead**, in slices of about 5 ms, since Herdr stops a panel's draw after 50 ms and all of it takes longer (`scene`). The last eight are kept.
  A change to what it goes by belongs in that function's key.
- **Each hour has a light of its own**, all of it in `HOURS` in `town-bay.js`: what the sun or the moon lights and what's in the shade, which side that's on, how
  long shadows are, the thin edge along a hilltop and how much the lamps show. Morning light comes from the left, the evening's and the moon's from the
  right. At night the land has little color of its own and what's lit has it: headlights on the road, the house's window, the fir and the far city. One
  hour goes over into the next in 32 steps over 40 minutes (`lightAt` in `town.js`). At rest nothing draws the sidebar, so `lights` in `town-strip.js` has each
  step made and then drawn once, with no fade, and not while you type or scroll. For a darker or a brighter night change `sun`, `shade`, `haze` and `fog`
  under `night`. The sky's own colors, with where the sun glows, are in `town-sky.js`, and `node herdr-app/draw-sky.mjs` draws its pictures again. A test
  holds the night dark, and whoever stands there clear of the ground's color all day.
- **Who stands there** is HQ and every other session, each the same figure as on Home. `shared/figure.js` alone says who one is, what it wears, the
  day's hat, what it does and when it's asleep, and both take it from there, which `figure.test.mjs` holds them to for every state and
  holiday. Nobody holds a tool: the step is in words beside each. At work each does what only its animal does, as `MOVES` in
  `shared/animal-moves.js` has it: the dog digs, the wolf howls. The first drawing of a move is its still picture, so that one has to say it alone. One that waits looks round, one at
  rest lies down, and one that needs you calls. Resting on one opens the card of its row, and a right click that row's menu. What they say is the `SAYINGS` list, once a day each. To stop that, empty the list.
- **The animals live on all of the hills**, by `tc-side/town-roam.js`: each has its own place in the row at the front, and `SPOTS` is where else one can be, by the
  house, the tree and the road, up the hill or at the water. Every 75 to 105 seconds one of them walks to another spot or does its trick (`OWN` in
  `town-tricks.js`, or else its move at work), and one whose work ships does that at once. A walk is a straight line at 4 steps a second between two drawings, with no path to find, and nobody stops on
  somebody else. Those of the sea have spots of their own in the bay, and go under and come up there instead of walking. One that needs you hurries back to the row. HQ never goes. A step draws the view with whoever stands there and nothing else, and there's
  none in a scroll, with the processor full, while words of yours lie in a box, or out of sight. To have less of it, raise `OFTEN.walks`.
- **It has a place of its own under the list**, always as high. `gives()` in `sections.js` gives out the room: the lists over it have fewer rows for it, and where that
  would leave one of them fewer than its few (`MOST`), only the ground is there with whoever is on it, and nothing once the agents don't fit over that. To take it out, have
  `gives()` say `form: null`.
- **Something small always goes on in them** (`town-alive.js`): stars, the far city's windows, the lights on its mast and the light on the water at night, and by
  day thin clouds, a pair of far birds, grass and leaves in the wind and light on the water. The fog has a brighter wisp in it from a sidebar of about 360px on, and some of the fir's lights
  go on and off. Each is a slot over a wheel that `spin` turns, so Herdr moves it by itself, and none of it runs a script or draws the sidebar. It goes on when the
  processor is full too. They stand in the sidebar's own view, since a turn is cheap there alone, and Herdr paints whatever turns over all else in that
  view, so `clearOf` leaves out each that a session, its words or the fold button lies over, and fades a cloud, a bird or a wisp there. `draw-sky.mjs` draws the wheels. To have fewer, lower the numbers
  in `livesIn`, and for none at all have `lives` in `town-strip.js` say `[]`.
- **The cars, the fog's edge and some of the far windows go on by a clock**, a step every two seconds, and about every ten minutes of the night a star falls. All of that
  stops above 95% of the processor and goes on under 88%. While the window is minimized or the hills are folded away nothing in them moves, and with less motion asked for they're a still picture.
- **All of it is livelier** for as long as the pointer rests on it, and for six seconds as something ships or a session finishes, every
  two minutes at most: the fog drifts, the cars drive, more stars, light and grass join in and those at work work. It starts from where it is and slows down to that again, so
  nothing ever jumps (`town-moves.js`). That needs a clock of its own, since a mark that turns follows one of Herdr's that no panel can read or hold.
  A step draws only the views that move, seven times a second. `canMove` says when it may: not with less motion asked for or behind another window, and
  none starts during a scroll or a slide. To stop it, have `canMove` say false.
