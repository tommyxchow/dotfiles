# How an agent is shown

Its steps, state, names, icon, animal, doc and what it used, wherever it's drawn. A page of [Herdr's guide](../../docs/herdr-ui.md).

## Its steps and state

- **A step of the work has one set of names and one drawing.** The names are in `shared/steps.js`, and `shared/steps-view.js`
  draws them wherever they show: five marks on a line that fills in up to the one the work is at. A green dot is done, and the one
  it's at has its state's own mark: a ring that turns while it works, a ring of dots while something runs in the background, a red dot while it needs you, a disc with an × where it went wrong, a small faint dot is ahead, planned or not, and a hollow one was
  passed without being done, which on the large one is a gray circle with a slash. CI is no step: work has shipped once it's live, and
  the mark on Shipped is what CI came to: a disc with a check, an × or a dash cut into it, or a dashed ring while it runs. It's `ci` on
  the last step, with the words for it, and before the work is live only a failure shows there. `stepLine` is the small one for a row and for every card on Agents, `stepColumns` and `namedSteps` the large
  one with names, for the table and the card that opens. Its ring slides only when the step changed while it was on screen (`walks` in `shared/motion.js`), so anything
  else that stands on a step moves by that too. Hand them a state from `stepState`, never a color, and never draw steps by hand.
  **One agent has one ring in any one view** (Tommy, 12/25: "I'm just seeing double spinners"), so nothing beside its steps draws its
  state's mark again, and only one with no steps has that mark beside its words. A row's right end is `rowEnd`, the five steps or, with none known, that one mark at the same edge, so steps that
  turn up move no mark and the name has the rest. It has no word and no time beside it: pointing at it says both, and so does the card (`step-times.js`).
  While an agent works that ring turns and the line stands still: it says "here, now", and never how far
  along the work is. Only `working` turns: waiting, stuck, wrong, idle and shipped hold still. A step that's done has its check first, the ring moves on after it as a plain
  one, and it turns once it's there. A list draws it over the row (`rowRing`, for a row with `ring: false`).
  A step it skipped is a hollow dot in every row, a job with no plan too, so rows compare at a glance. What waits is a ring of six separate dots
  (`circle-dots`), since dashes ran together at that size and passed for the ring that turns.
- **One that only waits has one story everywhere** (Tommy, 12/26: "why would something sleeping show up under working?"). It waits when it's out of its turn with its own tests, CI
  or a command still running, or its work waits on CI, a review, a merge or a push, or it's at its usage limit. It has the six dots from the first moment, awake, and stays where it is, under
  "Working 2", with "1 waiting" at the heading's right end. Two counts never stand side by side, or they're read as one (Tommy, 12/27), and folded only the heading's card says how many wait and who. After five minutes it falls asleep in its row, card, the hills and Home, and in the same moment moves to Waiting, a group of its own between Working and Finished.
  `tc-side/nods.js` keeps the clock and has the numbers the five minutes came from, `shownStatus` in `shared/waiting.js` says who waits, and `headed` in
  `shared/work-states.js` counts for a heading. HQ always waits on something, so it never sleeps.
- **How long an agent has been on its step is worked out in one place**, `tc-side/step-times.js`, and reaches every card as `time`.
  It keeps the last 40 lengths of a step and counts only time at work. It never says when a job will be done: past jobs were
  too uneven for that to hold.
- **How an agent stands is said one way everywhere**: its state's mark, then the step and when it began, like "Review 7:40am", or the
  state's name and since when. A step nobody saw begin has no time (`began` in `step-times.js`), since the last turn's would pass for it. The dots under it say which of the five it is. `statusWords` and `statusBlock` in `shared/steps-view.js` draw it, and the names and marks are in
  `shared/work-states.js`. A resting agent has no mark.
- **"Quiet 22m" on an agent at work** is `tc-side/progress.js`, first on the line under its name. Its message, step, turn and context count as progress, never its screen, and
  `QUIET_MS` says how it was picked. An agent that doesn't say how full its context is never gets it.
- **An agent that finishes has a moment, and only from the real event** (`finish.js`): in front of you, its ring turns into a bead that cools to green, once, and stays a moment (`LINGERS`, which has the times of every green like it). One that ended
  while Herdr wasn't in front has only its check, since Tommy found a light that stays on too much (12/23). The check stays until you've opened it. The agent you have open has neither, since you're watching it. Herdr says "done" of one with
  no tab, like what HQ runs, for as long as it rests, so there `focused().terminal` is what says you've opened it. A private window is never in front, so there none plays.

## Its name, icon and animal

- **A session's name is in plain words wherever a person reads it**, `calm-antivirus` as "Calm antivirus", through `called` in `shared/session-name.js`. The name
  itself stays in all that is sent, matched or searched, and `toldAs` is for words to an agent. `shared/who.js` puts the two names together: the task
  first with the character quiet beside it, where none of the task's words go for it. `do tc-docs.names=first` turns that round, and `names=task` puts it back.
  The agents list in the sidebar leaves the character out, since you seldom need it at a glance: its drawing is in the row, and the card has its name.
- **The line under a name in the sidebar says what the agent is doing** (Tommy, 12/27): its own latest line, else the goal it was started with (`tc.goal`),
  else where it runs. Its branch mostly said the name again, so only the card has that, and its uncommitted lines are at the line's right end, under its steps.
  Last there, small and dim, is the number of its pull request, or else of its ticket (Tommy, 12/29, 530a), and a press opens it. It's never part of
  the name, and a long goal is cut before it is. A ticket's number is read from its branch, its doc's folder or its name (`shared/tickets.js`). Its
  page is known from the board's second list ([Another list on the board](board.md)), and without that the number is only words.
- **A name in the sidebar has one brightness, and is red only while it needs you or went wrong**, and an idle one in the cloud is quieter, since that says at a glance what isn't at work: `nameWords` in `tc-side/parts.js` draws it, in the theme's stronger red for words, for
  a session, one in the cloud and a piece of work. An agent whose question is open in the Inbox counts too, while it works on. What it says beside the name still tells the two apart.
  The one that's open, a space too, has only its fill to say so. The Inbox's own rows are never red, since each of them needs you, nor are Activity's, which are over. Working, finished
  and idle had a gray each for two hours, and Tommy read it as a mistake, since nothing there said what a gray meant (12/25).
- **A session has its program's icon right before its name, everywhere it's named**, in a button, a tooltip or a sentence too.
  `named` draws a line and `namedLines` words that wrap, both in `shared/session-line.js`, from the words and `{ name, app }` of each
  session in them. One whose program isn't known has its name alone.
- **A session's name has its animal or its harness's icon before it.** `harnessIcon` in `shared/app-icon.js` draws it, faded once the
  session has closed. A running session's comes from Herdr, and a closed one's from the activity log, through `shared/harness.js`.
  Draw a program's icon only through `programMark` in `shared/program-mark.js`, or `appIcon` over it. Herdr's `image()` mixes the edges of a drawing toward black, a gray line around it, and `svg()` in one color doesn't.
  So Claude's and OpenCode's are our own drawings, one a size, with every edge on a whole pixel, and a new size needs a new one: `program-mark.test.mjs` checks them.
  An agent's picture beside its name is its animal instead, once its program has gone through `withAnimal` in `shared/who.js`, and HQ's is its dragon. Each is drawn anew at 14,
  since the big one made smaller is a smudge. Activity has the program's plain icon, since an animal has had many tasks by then,
  but for HQ, which is always the same one (`withPastAnimal`).
- **Who each one is** comes from `CREW` in `shared/agent-animals.js`: an animal everyone knows, which is its picture everywhere too, whatever program or model it
  runs, so the lion in the list is the lion on the hills. The program and model are words in its card. One is
  drawn by chance from the first nineteen that are free, the best known, and one new agent in eight is a rarer guest (`COMMON` and `RARELY`), as are all once
  those are taken. So no two on screen are ever the same, and the chance comes from the session itself, so every panel gets the same answer. A session
  keeps its own for as long as it exists: the sidebar shares it (`tc.side.animals`) and puts it on the session as the label `tc.character`, which is also
  how a terminal finds it, with `hc ls --label tc.character=wolf`. To change a name, change it there. HQ is HQ and is
  the dragon of the Chinese zodiac, which nobody else is (`HQ_ANIMAL`), jade and gold and never red, and one that another agent started to help it isn't one. It never sleeps. On the hills it's in the air, and flies over to whoever
  reported last (`reporterOf` in `figure.js`). On Home it looks toward them. Beside a name it's its face alone, since a long body is a line at 14.
  One in the cloud is one of them too, another system's as well, by its row's id in place of an address, and no agent here is ever the same one (`elsewhere` in `agents.js`). It has no terminal for the label, so
  `cloud.js` keeps which it is (`cloud.animals`). It doesn't walk the hills, where everyone goes by what a terminal here says.
- **A dog and a cat have a coat** (`COATS` in `shared/agent-animals.js`): a golden retriever about half the time, or an American Eskimo or a border collie, and orange
  about half the time, or black or white. It's worked out from the session's address, so it's the same for life and on every page, and nothing is written down. An agent's
  `animal` is its coat's name, `blackcat`, which is what its drawings are called, while its label and what the sidebar shares say `cat`. It's Cat in every list and
  "Black cat" on the card that opens (`breedAt`). A table by animal has a line for each coat with `inCoats`. The large drawings of all six, and of each animal drawn again since, are rows of letters in
  `herdr-app/animal-rows.mjs`, and `node herdr-app/draw-sky.mjs` makes their files.
- **How an animal is drawn** is in `shared/animals.js`, from its drawings in `tc-docs`: `animal-lion-14.svg` beside a name, and `stands`, `naps`, `ghost`
  and the frames of its move for Home. Each is told by its outline and one part drawn larger than life, like a mane or a horn, since that's
  all that's left of it at 14. Each has one move at work that no other has (`animal-moves.js`, and `hills-tricks.js` for the hills). A drawing that takes turns with another in a move is as tall, with its head in the same place, or it looks like it pulses. One that swims has its patch of water in every drawing, for a row, where there's no land. The eagle at work is in the air: no legs, wings as wide as the drawing, and a gap under it that says so at 14. It comes down on a branch for every other pose but the two that look at you. On land `waterOf` says whether it's in a pond or stands beside one, as a seal and a penguin do, and `PONDS` in `shared/sky.js` how large that is. `program-mark.test.mjs` holds them to whole pixels, an edge that shows on a dark and a light window, no two alike, and no color near a state's. `hills-day.test.mjs` holds the miniatures to standing out from the grass of every hour and season, which the thin dark edge around each is for.
- **How an animal stands says how its agent is, the same way for all of them** (1/1): it `sits` up tall with three dots while it waits, `faces` you with a paw up when it needs you, lies with its chin on the ground between its paws and looks up at you, under a red cross, when its work
  went wrong (`stuck`), lies with its head up when it's done (`rests`), and `naps` under a z with its head down, the lowest of all. Each of those has an outline of its own. Nobody is upside down or on its back, which reads as dead. Dots say it waits on something that goes on without it, also under Working. After five minutes of that (`DOZES`) it sleeps, and moves to Waiting in that same moment.
  `herdr-app/animal-states.mjs` makes most of those out of `stands`, `herdr-app/animal-resting.mjs` has those of the ones that lie or swim in a way of their own, and `herdr-app/animal-faces.mjs` has each one's face from the
  front, so a new animal needs a `stands`, a `naps` and a face. A state has to read from the pose alone, in a still picture and with less motion asked for.
- **In the agents list and on Home an animal goes on with its work for as long as its agent does**, and everywhere else, like in a card, it holds the same pose still: the dog digs, the horse gallops, the octopus juggles. One that needs you waves twice and then holds its paw up for five seconds,
  or it would nag, and one asleep breathes. Each loop is a few pictures in `herdr-app/animal-loops.mjs`, which `draw-sky.mjs` turns into a still drawing and up to 30 bits over it, each a slot over a wheel (`motion.md`).
  So none of it draws the sidebar again and there's no timer. The rows lay the bits over themselves with `workOver`, in the list's own view. A loop has two quick beats and a rest: an even tick reads as a clock.
- **Resting on an agent has its animal do its move once**, on the row and in the card that opens (`shared/plays.js`), where it is the same small one on the name's line, so every line of a card starts at one edge. The row's `HoverCards` starts it as the card
  comes up, and with one up already only where the pointer rests as long as for a first card. There's a timer only while it plays, one draw of that row for each drawing that
  differs. A new kind of row says which move it has with `agentIcon` and `cards.moving(id)`, and so does its card. One asleep only opens an eye, and with less motion asked for none moves.

## What it's for, its doc and its session

- **What an agent is for comes from its `tc.goal` label**, one plain line HQ sets when it starts a worker, then its plan's title, then
  its pull request's. With none of them a card leads with the session's name, and nothing is guessed.
- **An animal's name is only on a card.** A row in the table on Agents, on Home or in the sidebar has the animal itself. One in the cloud or without a terminal has the same row, and names its project as any does (`placeOf`).
- **A card about an agent has the same parts in the same order, whatever program it runs**: who it is and what it's for, its doc, what it's doing now, its steps,
  its branch and changes, its last words, what it used and how full it is, and last what runs it, like "GPT-6.3 Astra · high · OpenCode" (`shared/model-name.js`). What a program
  can't say is left out. Between two parts is 8, and 4 or less inside one. The Kitchen sink has one of each kind side by side, under "The card of each kind".
- **An agent has one doc, everywhere** (12/24): `publishPlans` in `tc-docs/answers.js` picks it, the one its session named with `tc.plan` or else its newest plan, and says where the work stands there (`stands` in `about.js`: the first sentence under "Where it stands"). The card about an agent has it on top (`docPart` in `shared/agent-card.js`), a right click on an agent opens it (`agentRows` in `tc-menu`, `menuOf` in `home-opened.js`), and the Docs list has those of running agents first, under In progress (`inProgress` in `tc-docs/main.js`). A doc nobody has opened never looks read (`isUnopened`), whatever its verdict.
- **A session with no tab opens in `openSession` of `shared/session-window.js`**, never `terminal.peek`: the same window of Herdr's, with `tc-session` as its row, a copy of `peek`. While it's open the sidebar works out that one agent's facts for it (`SESSION_FACTS`), as it does for a tab's card. A terminal's address pressed in a session still opens Herdr's own.
- **What an agent used, and when, is at the foot of its card**, `shared/spent.js`, the same on every card about one: a column for each stretch of the session's own life, from its first
  answer to its last, then from when to when and what it came to, and then its share of all this computer used today with where that ranks. Resting on a column says when it was and what was used in it, on the
  share who used the most, and on the dollars what's in them. The columns are dim so the agent's question stays the loudest thing there, and the one its tooltip is about lights up. The share is never one of the plan's limit, since claude.ai and other computers count there too.
  `tc-side/spent.js` has it counted once a minute by `token-spend live` (`bin/live-spend.mjs`), a program of its own that reads only what was added to each session file and keeps how far it got in
  `~/.local/state/live-spend.json`, so nothing is read as a card opens. It keeps what was used by ten seconds, and `chartOf` there picks how long a column is, the shortest of `STEPS` that needs no more than 48,
  so ten minutes and several days both fill the card. Deleting that file only makes the next count a full one, and so does a changed price. A model used today with no price in `bin/token-spend.mjs` takes
  all of it off every card, with the model's name in Herdr's log. The columns' own parts are drawn only with the pointer on the chart, since at rest they were most of what the card cost.
