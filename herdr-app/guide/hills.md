# The hills at the sidebar's bottom

The Bay, its light, who stands there and what moves. A page of [Herdr's guide](../../docs/herdr-ui.md).

- **The Bay's hills** are at the sidebar's bottom (`tc-side/hills-strip.js`).
  `hills-scene.js` paints them, as shapes: no picture and no other program. What makes it the Bay is all in `hills-bay.js`: `HOURS` and
  `SEASONS` are its colors, `LAND` how the hills lie, `ROAD` the highway and `FAR_ROAD` where it's in sight again on its way to the bridge, and the fog and the first oaks. San Francisco and the Golden Gate Bridge across the water are in
  `hills-city.js`, which Home's landscape is painted from too. Another place would be two files like those. `treesFor` adds a tree for each thing that shipped, 60 at most, none with its leaves under a place where an animal rests (`fits`), and `kindOf` says which are oaks, cypresses and redwoods. From the first of December to the sixth of
  January one fir is lit. One season goes over into the next from two weeks before its month to two after, a little every other day (`turnOf` in `hills-day.js`), and in summer the fog lies higher and thicker. To take the city out, have `cityOf` give no shapes.
  The land lies further to the left in a narrow sidebar (`asideIn`), so the bridge, the pyramid, the rounded tower and the mast are in sight at any width, and the house comes in from its edge (`homeIn`).
- **It's made ahead**, in slices of about 5 ms, since Herdr stops a panel's draw after 50 ms and all of it takes longer (`scene`). With none to show until then they're slices of 25. A finished scene replaces older ones at its width. The strip holds both sides of a fade until it ends. Up to eight entries, including unfinished work, stay handy for a drag back.
  A change to what it goes by belongs in that function's key.
- **Each hour has a light of its own**, all of it in `HOURS` in `hills-bay.js`: what the sun or the moon lights and what's in the shade, which side that's on, how
  long shadows are, the thin edge along a hilltop and how much the lamps show. Morning light comes from the left, the evening's and the moon's from the
  right. At night the land has little color of its own and what's lit has it: headlights on the road, the house's window, the fir and the far city. One
  hour goes over into the next in 32 steps over 40 minutes (`lightAt` in `shared/sky.js`). At rest nothing draws the sidebar, so `lights` in `hills-strip.js` has each
  step made and then drawn once, with no fade, and not while you type or scroll. For a darker or a brighter night change `sun`, `shade`, `haze` and `fog`
  under `night`. The sky's own colors, with where the sun glows, are in `hills-sky.js`. `node herdr-app/draw-sky.mjs` draws the sidebar's pictures
  and the wider ones for Home, where the light fades behind the step and project names. A test
  holds the night dark, and whoever stands there clear of the ground's color all day.
- **Who stands there** is HQ and every other session, each the same animal as on Home, as a miniature. `shared/figure.js` alone says who one is, what it does, the
  day's hat and when it's asleep, and both take it from there, which `figure.test.mjs` holds them to for every state and
  holiday. Nobody holds a tool: the step is in words beside each. How each stands says how it is: at work it does what only its animal does, one that waits sits and looks round, and sleeps after five minutes of it,
  one that's done lies down, one asleep has its Zs, one whose work went wrong has its chin on the ground, and one that needs you looks out at you under a red dot. That's `drawnAs` in `hills-crew.js`.
  Resting on one opens a short card over it (`cardOf` in `hills-strip.js`, 1/1): the animal at Home's size, which does its own move once, its name, what it is making, its five steps as its row has them, and what it asks in the color of needing you. The full card stays on its row. A right click opens that row's menu.
- **The animals live on all of the hills, at sea and in the air**, by `tc-side/hills-roam.js`: each has its own place in the row at the front, and `SPOTS` is where else one can be: on the near hill,
  out in the bay, and past the highway on the far hill, where only the small ones go (`SMALL`), or they'd be taller than the house. Every 75 to 105 seconds one of them goes to another spot or does its trick (`OWN` in
  `hills-tricks.js`, or else its move at work). A walk goes in steps of 6px, three or four a second, between two drawings, straight there, or round behind the near hill where that would cross the highway (`wayTo`): a test has
  nobody on it in hours of walks at every width. Nobody stops on somebody else. Those of the sea go under and come up there instead of walking, and are smaller further out. One of them that needs you is in a small pond at the front (`stands` in `hills-strip.js`). One that needs you hurries back to the row.
  A step draws the view with whoever stands there and nothing else, and there's
  none in a scroll, with the processor full, while words of yours lie in a box, or out of sight. To have less of it, raise `OFTEN.walks`.
- **HQ's dragon is always in the air**, over everybody else, and flies over to whoever has just reported. The eagle is up there as long as it works, and comes down once it's done or needs you. `SKY` in
  `hills-roam.js` is where they can be, clear of the moon and the fold button. They're in a view of their own (`fliers` in `hills-strip.js`), whose wave and wings go by the fog's clock, so at rest they cost no draw of their own. They
  have no shadow: so far down it was a smudge that belonged to nobody. What HQ says up there is under it.
- **The miniatures are drawn in the land's own cells of 2px**, in `herdr-app/pets.mjs`: rows of letters, `near` for the front, 7 to 11 cells tall, and `far` for up the hills, 4 to 8,
  so they get smaller with the land and none is taller than the house. The large drawings made smaller would be a smudge. `node herdr-app/draw-sky.mjs` makes a sheet of each,
  `tc-side/hills-<animal>.svg`, and `hills-sizes.js` with where each drawing is on it, and a test fails while they differ from the rows. A new animal needs its rows there too, and so does the hat of a new holiday (`HATS`).
  What can be pressed is never under 24px a side (`hitOf` in `hills-strip.js`), and no two of those lie over each other. To change where the smaller ones start, change `sizeAt` in `hills-pets.js`.
- **They're pets in three small ways**, and none has a clock of its own while nobody is there: one you point at looks at you and one asleep opens its eyes, a rest of a little over a
  second pats it, with a small heart, and one that slept stretches as its session starts again (`ONCE` in `hills-tricks.js`, with the moment of joy as one finishes). With less motion asked for they only look.
- **Now and then one says what it's doing**, in a small bubble in the animals' own squares, with a tail to who says it: the line its row already has, cut to its first sentence. With none it says nothing, or only that it finished or that something went wrong. One that needs you is named (`Menu needs you: 197`). There's one
  at a time, for six seconds, four minutes apart, and sooner only as one needs you, finishes or goes wrong. None comes while the pointer moves over the sidebar or you type,
  with a full-screen program in front, or with less motion asked for. All of it is the `SAYINGS` list in `hills-strip.js`, and `RESTS_MS` there is how far apart. To stop it, empty the list. The bubble and the card are one look (`shared/pixel-face.js`): a frame two pixels thick with a square out of each corner, and Departure Mono, the pixel font Tommy picked (1/1). That font is sharp only at 11 or its double on the screen, so its size goes against the app's zoom and it has no bold. The step marks, and every word outside the two, keep the app's own look. A rest on the bubble turns it into that one's card in its place, and while any card is up no bubble shows, so two never lie over each other.
- **It's always a whole painting, however long the lists are**: all of the land and water, with about as much sky over it, which has faded to nothing where the list ends. The lists give way and
  scroll over it, so nothing is ever cut across the water. `leastAir` in `hills-sky.js` is how much sky it has at the least by how high the window is: 82px in one 1080 high, and 154px
  from 2160 on. `gives()` in `sections.js` gives out the room. Where the lists would have fewer than `LEAST_ROWS` left, or up to three of those that need you wouldn't be in sight (`waitingTall` in `agents.js`), it first gives up sky: 48px of it, down to just over the trees on the far ridge (`LOW` in `hills-strip.js`). Only where that's still too much is nothing of it there. To be rid of the low one, take `"low"` out of `FORMS`, and to take all of it out, have `gives()` say `form: null`.
- **Its ground goes on to the sidebar's bottom** (`groundUnder` in `hills-strip.js`), round its corners, in the color the land ends in (`foot`), with no fade, since a fade from the grass
  to a gray went through a muddy green. Claude, the computer and Settings stand right on it, in ink
  that's picked for that color (`onGround` in `shared/look.js`), as `sidebar.md` says. Its corners are the panel's (`ROUND` in `folded.js`), and nothing is drawn over their curve, where it looks like a chip.
- **At a start the sky and a plain ground stand there from the first draw** (`plainAt` in `hills-scene.js`), since the land takes a moment to make. Whoever stands there fades in with the land, and nobody
  says anything before it. To look at one, film a start with `first cold dark open log` (`trying.md`).
- **What's painted on that ground is the near meadow, going on** (`hills-ground.js`): the same dark tufts and light strokes as over it, all the way down, and a nearer rise of grass along
  the bottom. Nothing under the row is left plain as a strip, which cut the grass off in a line (Tommy, 1/1). Round each thing that stands there the marks thin out and stop two or three pixels off its own shape,
  a ring's round and a word's low (`stands`, from `fit` in `usage-foot.js`), so none is ever behind a number, and its tests hold that at every width. Over them, clumps of grass stand on the water's near edge, which
  is level there and was a ruled line (`hills-scene.js`). Its colors all come from
  `foot`, so it goes with the season and the hour by itself. It never moves, and it's a view of its own, so a number that changes draws none of it. CPU's blue and RAM's purple
  go lighter or darker there in their own hue (`ringColor` in `look.js`), since toward black both looked the same.
- **Something small always goes on in them** (`hills-alive.js`): stars, the far city's windows, the lights on its mast and the light on the water at night, and by
  day thin clouds, a pair of far birds, grass and leaves in the wind and light on the water. The fog has a brighter wisp in it from a sidebar of about 360px on, and some of the fir's lights
  go on and off. Each is a slot over a wheel that `spin` turns, so Herdr moves it by itself, and none of it runs a script or draws the sidebar. It goes on when no
  agent works and when the processor is full too. They stand in the sidebar's own view, since a turn is cheap there alone, and Herdr paints whatever turns over all else in that
  view, so `clearOf` leaves out each that a session, its words or the fold button lies over, and fades a cloud, a bird or a wisp there. `draw-sky.mjs` draws the wheels. To have fewer, lower the numbers
  in `livesIn`, and for none at all have `lives` in `hills-strip.js` say `[]`.
- **The cars, the boats and the lights on the bridge** (`hills-road.js`) are on the rims of wheels far larger than the road is long, and only what's under
  the road's own cells shows of one. So they glide at rest at 12px a second, with their lights on the road and the grass by it, and no draw of ours. One lane is at the top of
  its wheel and the other at the foot, so they go opposite ways. `TRAFFIC` is how many there are by the hour, `PACES` how fast, `BODIES` what each vehicle looks like by day, `PAINTS` the colors, others each day, `PARTS` its lights
  at night, and `BOATS` what sails by. Run `draw-sky.mjs` after a change to one of those. A wheel is one color, so a fainter stretch is how one has glass or a second color. Nearly half of downtown's windows go on and off too (`isLive`), one about every other second.
- **A holiday has something small of its own in the land**: lit pumpkins and bats on Halloween, lanterns over the bay for the Lantern Festival, a duck on April 1, a menorah with one more candle
  each night. `land` in `shared/holidays.js` is which day has what, with where each date comes from, and two on one day have both. `THINGS` in `hills-feasts.js` is what each looks like, as rows of letters. A day can also have
  another moon (`moon`, `isYoungMoon`), the city lit in its colors (`lights`), a sleigh at night (`hasSleigh`), more falling stars (`hasShower`) or a new moon (`isMoonless`). All of it is in the picture and holds still, but for flames, which are
  slots like the fir's lights. Home's land has only the fireworks. To add a day, give it a line in `LAND_DAYS`.
- **The weather is made up from the season and the day** (`shared/weather.js`), never from a place, and is the same on Home: clear, cloudy or a light rain, which only the wet months have. A day with something of its own in the land is clear.
  Clouds are in the picture and take the sun's edge off it (`under` in `hills-scene.js`). The rain is five slots over a wheel, in place of the birds, the thin clouds and the stars, so no day costs more than a dry one and nothing asks for a draw. For less of it lower `DAYS`, and for none make them zero.
- **Some nights have fireworks over the bay** (`shared/fireworks.js`): New Year's, Lunar New Year and the Fourth of July, from dark to dawn, two small shows and a big one in every
  five minutes, and the sky is dark in between. `land` in `shared/holidays.js` says which day has them and in which colors. Each block is a slot over a wheel like the stars, lit in
  the moment its wheel has its bright piece there, so nothing draws them. All wheels go by a clock that began with Herdr's first spinner, which no panel can read, so none can say when the next show is or have them there only then (tried 2027-01-01). Each of the 300 to 360 blocks costs every draw of the sidebar a little, and all of them took 6 of the 21 ms of each step as the window was dragged with Home open (2027-01-02), so a test holds how many there are. One animated picture a night would be one box, but Herdr has to be given its file, and nobody tried it: `allTurning` in `shared/turning.js` draws them in as few calls as it can. They're on Home too, over the bay at the land's right end
  (`tc-docs/home-fires.js`), where the page's own view draws them. The moon stays away, they go off in front of the dragon, and with less motion asked for there are none. After a change to
  `SHOWS` or `GLOWS` run `node herdr-app/draw-sky.mjs`. To look at a show, give a copy of the repo a shorter `TURN` and a made-up clock, and film it. To be rid of them, take `fireworks` out of `holidays.js`.
- **The fog's edge and the dragon's wave go on by a clock**, a step every two seconds, since each step has Herdr lay the window out again. That goes on with the processor full too.
  About every ten minutes of the night a star falls, but for a full processor, on which nobody walks either. While the window is minimized or the hills are folded away nothing in them moves, and with less motion asked for they're a still picture.
- **All of it is livelier** for as long as the pointer rests on it, and for six seconds as something ships or a session finishes, every
  two minutes at most: the fog drifts faster, more stars, light and grass join in and those at work work. It starts from where it is and slows down to that again, so
  nothing ever jumps (`hills-moves.js`). That needs a clock of its own, since a mark that turns follows one of Herdr's that no panel can read or hold.
  A step draws only the views that move, seven times a second. `canMove` says when it may: not with less motion asked for or behind another window, and
  none starts during a scroll or a slide. To stop it, have `canMove` say false.
