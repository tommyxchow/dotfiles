# Your requests as a board

The board on Home, and a second list of work beside it. A page of [Herdr's guide](../../docs/herdr-ui.md).

## The board on Home

The switch goes List, Board, the second list if there is one, then Timeline. `herdr-app do tc-docs.requests=board` (or `list`, `timeline` or `other`) picks one from outside, and `tc-docs.request=7` opens number 7 in whichever view of your requests is up. A column cut by either edge fades there. Drag the bar below the board, scroll sideways, drag between cards or use the left and right arrows on the board or keyboard to see the rest.

A request's label comes from its part of Herdr (`activity ask --on`, named in `LABELS` in `asked-board.js`), then its project, with Everyday for one in none. Working shows the step in words when a session here or in the cloud reports one. The time beside it is how long the sidebar says it worked on that step, or in the cloud how long since the step began. Open the card for who has it.

The timeline (`asked-timeline.js`) has everything you asked by the hour you asked it, drawn with the list's own rows (`isTimed` in `home-asked.js`). The date in its heading is Activity's own control (`Dates` in `activity-dates.js`), and `asked-dates.js` has what that goes by here. An opened request is two parts, what you said and what came back, each under a line that names who speaks and when. The list, the board and the picks take those from `shared/two-parts.js`, and the Kitchen sink's `rows` sheet shows them.

The files are in `mods/tc-docs`:

- `board-view.js` draws any board from a source: its columns, and cards in one plain shape, `id`, `title`, `state`, `number`, `person`, `priority`, `kind`, `when`, `link`, `picture` and `note`. It knows nothing of what the work is.
- `board-wheel.js` says whose a turn of the wheel is. A column with more than fits scrolls by itself, and a turn stays with what it began on until the wheel rests: a column at its last card keeps it, and a page that's moving isn't stopped by a column under the pointer. The page's columns let go of the wheel while it moves, since nothing else can take one from a list in Herdr.
- `board-strip.js` has how wide a column is, the room it keeps around its cards, and how the board goes sideways.
- `lane` in `shared/look.js` has the colors of a column and of the cards on it, each a step lighter than what it lies on. All columns are as tall as the tallest, so an empty one keeps its place.
- `asked-board.js` puts your requests under Not started, Needs you, Working and Finished. Waiting appears after Working when a session is waiting. All are the same width, one with nothing in it too, so a card that lands there moves none of them. Waiting comes or goes only once the card that did it has finished opening in its new place, and at once with reduced motion. The newest is on top in each, as in the list, under what you pressed Do next on. HQ still starts the oldest first (`inOrder` in `shared/activity.js`). A second list keeps the order its command prints, including empty columns. Home scrolls just far enough to show what needs you. When a column fills while you have a card open, the card keeps its place and width. A card at work says the step its session is at. A column's mark stands `EDGE` inside the cards' edge by what's drawn of it (`flushMark` in `shared/work-states.js`).
- `asked-landed.js` says what went live today that nobody asked for, which Finished has too, in the list and on the board. One that came from a request is only there as that request.
- `ticket-marks.js` draws what only a ticket has: its number, and how much it matters.
- `board-source.js` makes one out of what a command prints.
- `home-board.js` puts the board on Home, with the switch.

For a board with about 90 requests and a second list, run `node herdr-app/photos-demo.mjs board <folder>` on the folder of an open demo window.

### Another list on the board

A computer can have a second list of work there, like the tickets of a tracker. Name a command in `~/.config/tc/board.json`, which is outside the repo:

```json
{ "name": "Tickets", "command": ["node", "/home/you/bin/tickets.mjs"] }
```

The switch then has Tickets too. The command prints JSON, with its columns in their order and its cards:

```json
{
  "columns": [
    { "id": "todo", "name": "To do", "mark": "next" },
    { "id": "doing", "name": "In progress", "mark": "working" },
    { "id": "done", "name": "Done", "mark": "done" }
  ],
  "cards": [
    {
      "id": "41",
      "title": "Search finds nothing after a space at the end",
      "state": "todo",
      "number": "ABC-41",
      "person": "Sam",
      "priority": "Urgent",
      "kind": "Bug",
      "when": "2026-12-25T14:00:00Z",
      "link": "https://tickets.example.com/41",
      "note": "Two customers wrote about it this week."
    }
  ]
}
```

- A card needs `title` and `state`, a column's `id`. The rest is left out when it isn't known. `when` is when it last changed, and `picture` a picture in your home folder.
- `number` is what people call it by. It's at the top of its card, and with a `link` a press on it opens that.
- `priority` is one small mark at the card's foot, with its word on hover: a block for the likes of Urgent, Critical and P0, three bars for High, two for Medium, one for Low, and
  a flag for a word it doesn't know. The first two are bright. `LEVELS` in `ticket-marks.js` has the words.
- `mark` is `needs`, `working`, `waiting`, `next` or `done`, and goes without saying for a column that's none of them. Cards under `needs` are the brightest, and those under `done` the quietest and not counted.
- At login Herdr can get `PATH` without the rest of your shell profile. Have the command load the settings it needs itself. Keep secrets out of its arguments and error messages.
- It runs as Home comes up and every 10 minutes while you're there. `run-list.mjs` stops it and everything it started after 28 seconds. On failure Home tries again in a minute. If there's a previous answer its cards stay up with their age. Otherwise the board shows the first line of the error and a Try again button. The error stays in the window that ran the command.
- What it prints is data. It's only shown, a link opens only when it's `http` or `https`, and none of it goes to an agent or through a shell. Resting on a link asks for its title (`link-title.mjs`), with the address as one argument. The command runs as it's written, with no shell, so put a token where that program looks for one and never in this file.
- A board has room for 500 cards in 12 columns. Past 500 the line beside the name says how many of them it shows. An answer of over 2 million letters counts as a failed read.
- With no file nothing runs, and the switch is List, Board, Timeline.

No tracker is named in this repo, and no adapter for one belongs in it.
