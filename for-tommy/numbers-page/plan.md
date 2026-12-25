# Analytics: one place for the numbers of our setup

Verdict: built: Analytics is a page of its own (1a). The requests board (2a) is built apart, by requests-board

**Why you have this:** On 12/25 you asked for one place for our numbers, with real charts, drawn first so you can pick. You picked 1a and 2a, and the name Analytics over Numbers. The pictures here are the drawings you picked from, so they still say Numbers, and every name and number in the pictures is made up at a real size: 612 things shipped in a week, 90 requests in a day.

**Worth knowing:** A chart earns its place by the question over it. So on every page here the heading is the question, the line under it is the answer, and the chart is the proof. If you read only the headings and the lines under them, you know how the week went.

![Every way in one picture: the three places for the numbers, then your requests as a board and as a list](all.png)

## What was built

Analytics has the five questions as drawn, for the week or the month, from what's on this computer. A small program works the numbers out and leaves a finished file, so the page opens at once from the second time on.

- **Usage has its past on day one.** It's read from Claude Code's own files, a few seconds at a time, so the first of the four notes below wasn't needed. The other three are written by programs that already ran: how full the computer was, the limits, and when sessions stood waiting.
- **Usage by project** is a switch beside Who, with what shipped in each project next to it.
- **A press on a dot, or on one of the slowest,** shows where that one's time went, from asked to live.
- **All five names give way together.** They fit from 476 pixels of sidebar on Windows and 547 beside macOS's buttons, and under that all five are icons.
- **Not built:** c's timeline as Activity's Week.

## 1. Where do the numbers go?

The charts are the same in a and b, so this is about where you go to see them. c is another idea of the page. The pictures at full width are in light, and in a the pointer is on Thursday: that day lights up in every chart, and the line under each question says its exact numbers.

![a. A page of its own, half of a 4K screen](1a-own-page-half-dark.png)

![a. A page of its own, full width, with the pointer on Thursday](1a-own-page-full-light.png)

![b. Inside Activity, half of a 4K screen](1b-in-activity-half-dark.png)

![c. Activity as one timeline, full width](1c-one-timeline-full-dark.png)

- **a. A page of its own, called Numbers.** Recommended: a page answers one kind of question best, so Activity keeps telling what happened and this one tells how things run. All five answers fit on half your screen without scrolling. It costs a fifth button at the top of the sidebar, which fits with its name at the width you use now, and it drops having four pages.
- **b. Inside Activity, behind a Stories and Numbers switch.** The sidebar stays as it is. The page keeps Activity's narrow column, so the lists go under the charts and the fifth question is off your screen. Activity then has two switches side by side, and the numbers are two presses away.
- **c. Activity becomes one timeline.** The bold one: the whole week by the hour, with a line that follows the pointer, and that hour's stories under it. It's the best at "what was going on when it got slow". It drops the answers in words, what's usual, the slowest things and which session used the most, so you'd read the week yourself.

A later step that goes with a: c's timeline as what Activity's Week shows, once the page has proved itself.

## 2. Do your requests get a board?

The list says what to do next: what needs you and what's new is open, and the rest is a name and a count. A board has a column for each state with everything in sight, so it's for looking over all you asked for, like choosing what starts next. The switch is the one Agents has, at the end of the heading, and it stays on what you picked.

The list here is today's, from after Home began to close what's neither new nor waiting for you.

![a. The board, half of a 4K screen](2a-board-half-dark.png)

![a. The board, full width](2a-board-full-light.png)

![a and b. The list, half of a 4K screen. In b it has no switch](2b-list-half-dark.png)

- **a. Add the board as a second view, and Home still opens on the list.** Recommended: the list now hides most requests on purpose, so there's no place to see them all at once. At full width the board shows 57 of 90 where the list shows 12, and on half a screen 35. It costs a second view to keep up, and with it on, Today and Docs move under the board since it needs their room. Nothing can be dragged, since agents set the states.
- **b. The list alone, as today.** Its headings already count each state, so you still see where things pile up, and one press opens a group. You drop seeing the names of several groups side by side.

## Details

### What we have

| What | Kept for | How true | Where it shows today |
| --- | --- | --- | --- |
| Usage by session, model and helper | A year, in Claude Code's own files | At API prices, not your bill. This computer's Claude Code only | Agent card, and Home's opened card |
| Limits | Only now, no history | Exact, as of a session's last answer | The ring's card |
| Shipped, decided, went wrong | 90 days | Written as it happens | Activity, Home |
| Your requests and their states | 90 days | As HQ or the session wrote them | Home |
| How long a thing took, by part | With what shipped | A time nobody knows is left out, never guessed | Shipped card, Activity |
| Slow steps | Three months | Measured, but only steps over a limit | Nowhere, HQ and the retro read it |
| How long each step takes an agent | The last 40 of each | Measured | Agent card |
| Reviews waiting for you | Only now | From GitHub every two minutes | Home, sidebar |
| CPU and memory | One minute | Measured | The rings |
| Window smoothness | Two hours, and errors for 14 days | Measured each beat | Nowhere |
| CI runs | 15 days | From GitHub | Failures only |
| Docs and commits | For good, in Git | Exact | Docs, Home |

### The questions

- **Is this week normal?** Usage, shipped, asked to live, how fast you answer and what went wrong, each against most weeks before it. It decides whether to look any further.
- **Where did the usage go?** By day and by who, with the sessions that used the most. It's what you'd act on to spend less.
- **Is it getting faster to ship?** A dot for each thing and a line at the middle one, so one slow thing can't hide in an average.
- **What takes the longest?** The parts from asked to live, each against its usual. It says which part to fix.
- **When do agents wait for you?** By hour and day, with the longest waits. It says when a look at the Inbox frees the most.

Dropped, since none would change what you do: usage by model as a pie, counts of docs and decisions, tokens, commits by day (Home has it), CI times on their own, and window smoothness, which is for whoever fixes Herdr.

### What isn't kept, and would be worth it

These are small notes a program that already runs would write. None calls a model or reads anything new. The sizes are estimates.

- **Each day's usage by session**, one line a session a day. Without it the page would read a few GB of Claude Code's files for one month. It starts empty, so "most weeks" shows for usage after four weeks.
- **How long CPU and memory were full**, one line a minute at most, about 100 KB a day. Then the page could answer "is the computer what's slow", which nothing can today.
- **The limits as they change**, a few bytes each time. Then it could say how often you got close.
- **Waits that never became a request.** The log has questions HQ or a session wrote down and work that stopped for a go. A session that only stood at a permission prompt isn't in it, so the waits chart starts out a little low.

### The chart parts

The kit has boxes, text and one path for many shapes, and none of the chart libraries runs in it. Six small parts are enough, all in `herdr-app/shared/charts.js`: columns in parts, a dot for each thing, hours as cells, a value against its usual, bars in a list, and what stands in for a chart that's still read or empty. The arithmetic is in `chart-math.js`, apart, so tests can run it. The agent card's columns, the rings' graphs and Activity's month can move to them later. They aren't moved now.

- **One color for one subject.** Usage is gray, shipped is green and you are teal, the same as everywhere else. Red stays for what needs you now. Parts of one chart are steps of one color, so nobody has to tell red from green.
- **Names on the marks, no legend.** Your eye doesn't have to go back and forth.
- **Every line in "Is this week normal?" has the same middle.** Dollars and minutes can stand under each other, and a dot that's off is off by as much in each.
- **Bars start at zero, and time to ship doubles with each step up.** On an even scale ten minutes and ten hours can't share a chart.
- **Only what's off is bright.** A dot inside its usual range steps back.

### What I took from others

- **Linear:** a chart beside the list it's about, a log scale for times, and one press between list and board over the same order. [Insights](https://linear.app/docs/insights)
- **Datadog and Grafana:** the same moment lit in every chart. It is in their docs as Correlations.
- **Apple's Screen Time:** the week's chart, then what was used the most. [Screen Time](https://support.apple.com/guide/iphone/iphbfa595995/ios)
- **Vercel:** from a chart to what happened in that stretch, which is way c. [Observability](https://vercel.com/docs/observability/insights)
- **Raycast:** a part shows only once there's data for it. It is in their manual as Wrapped.
- **visx:** stacked bars and heat cells as shapes to copy, since the library itself can't run here. They are in its gallery.
- **Notion and GitHub Projects:** a view is a tab on the same data, never a copy. Things has no board at all, which is why the list stays first.

Mobbin isn't connected in the cloud, so I didn't look there.

### Which pages have a switch today

| Page | Its switch |
| --- | --- |
| Agents | Cards, Steps, Table |
| Docs | By day, By kind |
| Activity | Day, Week, Month |
| Changes | Reader, List, and what to compare with |
| Files | Files, Search, and Page or Code for a file that has both |
| Home and your requests | None |

Your requests is the only one I'd add. Activity's week already is its timeline, Docs has both of its questions, and the sidebar, Files and Changes stay as they are.

### Done when

1. You picked a way for 1 and for 2.
2. The page answers the five questions from what's on the PC, with no model and no slow read.
3. Pointing at a day lights it in every chart that has days, and nothing covers a chart.
4. A week with nothing in it, and one still being read, keep every chart's place.
5. Scrolling, typing and the pointer cost no more than on `main`, measured on your PC.
