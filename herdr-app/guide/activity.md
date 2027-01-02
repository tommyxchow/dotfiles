# Activity and Analytics

The day, the week and the month, what an entry says, and the charts. A page of [Herdr's guide](../../docs/herdr-ui.md).

## The day, the week and the month

- **A day in Activity is its stories**, and `shared/stories.js` alone says what one is: a session's work in a day with what I asked of it and what
  I picked, titled with what came of the first thing I asked, or my own words where nothing says. The sidebar's rows are the same stories (`day-rows.js`). `PLACES` there lists the parts of the app a busy day is sorted by, by commit scope and then by word, so a
  new part gets a line there. A part opens with its biggest story, by how much I asked for in it, and only that one says more than a line. Every count
  over a day comes from `shared/today.js`, so Activity, Home, the sidebar and HQ's row can't disagree. What went wrong is the exception: Activity counts all of it, and Home what still is. It's worked out as the log is read and in slices (`storiesSoon`), since all of it at once is over Herdr's limit and the
  page would stay empty. One kind, or a search, is a plain list, with each question in it once. The retro's `day.mjs` reads the same stories.
- **Activity's Day is one whole day**, today until I go to another: `dayAt` in `activity-page.js`, where null is today, so it's right past midnight too.
  `activity-dates.js` draws the one control for it, the week and the month, with the small month under its date. A search is the one list over several
  days. A day the log hasn't read shows the page's skeleton (`bring`), and the week before the oldest one read comes in ahead of you. A list of every
  day had yesterday at the end of today's 111 rows, and its counts were only the newest day's. What one day costs is one kind over a whole week, so
  the line at a day's end goes to the last day that has any of the kind that's picked. The number on a chip over the list is how many rows its press shows:
  All counts the day's stories, and a kind its single entries, so one session's three changes are 1 in All and 3 in Shipped.
- **Activity's week and month**: `activity-calendar.js` draws the switch and the week, and `activity-month.js` the month. What they say is worked
  out in `activity-week.js`, `month-days.js` and `shared/spans.js`, which Node tests. That happens at a press or in a timer and never in a draw,
  since a day can have sixty sessions. A day says the same in both: `digestOf` in `month-days.js` picks its biggest stories. In the week a press on a day's
  name goes to it, and one on its words, its arrow or its hours unfolds its sessions. A month that isn't in its fourth week yet shows the last four weeks (`weeksNow`), or the first would have one day. The month keeps its older days in local storage, so raise `KEPT_AS` when a day's words are picked another way. To take a view
  out, drop its line in `VIEWS`.
- **The day in a few words** on top is the first line HQ wrote in Today (`activity today -`), or a line from `activity summary`, and `summariesOf` in `shared/activity.js` reads it for any page
  that says what happened while I was away. Its first sentence is the day's headline. With none written, on a day with under five stories, or once two
  big ones went live after it (`stillSays` in `shared/stories.js`), nothing stands there, and `activity ended` tells HQ. No page writes one itself.
- **A day's recap** takes their place once the retro has written it: a theme, what happened and up to five highlights, in the same `summary` lines of the log. `day-recap.js` draws
  it over the list, `digestOf` has the week and the month say it, and `bin/today.mjs` puts it in Today and its earlier days. `wordsOn` in `shared/stories.js` picks between the two for
  every page. It's of all of them, so with a lane or project picked a day has its old line. A day without one looks as it always did, with nothing in its place.
- **A recap of any days** (12/28, on request and never by itself) is `activity recap` in a terminal, or Recap in Activity: this week, last week, the last 30 days, last month, the days on screen, or
  two dates. Each day is told by `dayTold`, as its own page is, and `shared/range-told.js` only puts them together: something told on two days once, a project by how much went live in it, and
  what's open by where it stands now. "This week" is the last seven days, as Activity's week is, and `activity recap month` the last 30.
  - **The page is a doc beside the earlier days**, `<from>--<to>.md` in `~/.local/state/today`, drawn by `today-front.js` with `range-front.js` for the part by project. Its lists are short, and
    the number beside one leads to all of it in the page's text. One is made anew at each press, and a file goes a week after it was made.
  - **What's open is said at the top**: how many requests are ends the line under the headline, as a link to the first list of them. Pull requests in review aren't in that number. What's still
    wrong comes right after the cards, over all projects, and only in the page's text is it first under "Still open" of its own.
  - **The way back to the top has a margin of its own** at the right of a recap (`TO_TOP` in `shared/float-bar.js`), on its page and in its text, so it's never over a word. A pane under 280
    wide has none to give, and there only the keys go back.
  - **Tab stops at all you can press on a recap**, with the app's line around it (`stopAround` in `shared/row-end.js`), Enter opens it, and the page comes along (`bring` in `today-front.js`).
    What's new to press there gets one from `page.stop`, and a test fails for one without. No other page with rows has that yet: in Activity only the arrows move a light from day to day in its week.
  - **Its edges are one line**: the headline, the cards, the lists, the lines between rows and the arrows at their ends start and end on the same pixel. A day keeps the few it's off by.
  - **What has no words that make sense alone is only counted**, as on Today, and the text says how many there were. `readsLater` in `shared/stands-alone.js` asks more of them than a day does, since
    nobody has the day in mind any more: "It opens at once", "The fix for the footer" or a hash is no line here, whoever wrote it, and the next biggest thing has its card. Requests and pull requests are as the log and the kept pages have them, so a
    pull request that merged on a day with no page kept can still say "In review".
  - **To see one on a made-up month**: open a window with `win.mjs --demo`, then `node herdr-app/photos-demo.mjs range <its demo folder>`.

## An entry

- **What an Activity entry says at a glance is picked by `shared/gist.js` and drawn by `shared/gist-view.js`**, for the sidebar's card and
  the Activity page alike: a short headline, then one sentence or up to three points.
  Under them `shared/took-view.js` draws how long it took, to scale.
  The words are out of the whole report, without how the work got there (`HOW`), what was checked (`CHECKED`) and lists meant for the next
  builder (`ASIDE`). When a card says something odd, print what it picks for every report on this machine before changing one of those
  lists, since a word that fixes one hides another.
  The card's title comes first, and the picture its agent saved for its card on the Agents page (`shared/saved-picture.js` finds it) is a thumbnail beside it, in one size
  on every card (`shared/thumbs.js`). `small-picture.mjs` cuts it once, outside a draw: the busiest part of a tall or a wide one, and a tiny one whole.
- **A row in Activity has its card's headline**, out of the log alone (`atFirst` in `shared/gist.js`), so it's there at once.
  In the sidebar it's the longest short form of it that fits the row (`shared/short-title.js`): the first clause, a decision's answer before what was
  asked, or else a cut at a word with its dots. A clause goes without dots only when it just adds something, so a short title never claims more
  than the whole one. It's worked out from the entry, so nothing has to log a second title.
- **Every row of Activity has its kind's icon**, in the sidebar too. An ordinary shipped row had a quiet dot there for an evening
  (259a), and I took it back on 12/24: it looked left out for no reason.
- **"New since 10:02am"** in Activity and the sidebar's list is one rule, `shared/new-since.js`: when I last had either in view, and how long I have to be
  away for the line to come. It then stands for as long as I'm there, with what comes meanwhile over it, and never moves a row under the pointer. It went by
  itself 10 minutes into a visit until 12/26, which I took for a bug. What I decided myself is never news.

## Analytics

- **Analytics is six questions about the last 7 days or the last 30** (both lengths are in `shared/periods.js`), each with its answer in a line and its chart under it. `token-spend analytics` (`bin/analytics.mjs`) works all of it out
  in a program of its own, below normal priority, and leaves `week.json` and `month.json` in `~/.local/state/analytics`, so `analytics-page.js` only reads those two and opens at once. It runs again once a minute while the
  page is in sight. A press on a dot or on one of the slowest reads `week-things.json` or `month-things.json` beside them, with each thing's times, and draws that one from asked to live in place of the list of the slowest. Claude Code's files are read the newest first in pieces of four seconds (`bin/usage-days.mjs`), each piece kept, also behind another page while there's more to read.
  `analytics-says.js` has every word, worked out from the numbers, and `shared/charts.js` the charts. A source this computer doesn't have leaves its question out, and one with too little to go by yet says from which day it will.
  The first is which kind of work used the most: how much of the plan, with the same number as the ring at the sidebar's foot and the day its week began, up to five kinds
  with what each was the week before, and a line with what to change next only where the numbers ask for one (`workNext`: under it are at least three days, and reviews, other
  helpers or HQ used more than workers and your chats together, or went up by 7 points). `bin/agent-work.mjs` counts it, and reads only the reviewers' files for it, since the saved count
  has the rest. A worker is known by how its first message ends (`isWorker` in `bin/usage-days.mjs`), and a chat renamed `ended-` counts as what it was. A count over 10 minutes old says when it's from.
  The third is when: which days used the most, or by project which of those did, so neither says what the other has.
  What used the most is listed by who did it (`whoIs`): all of HQ's chats are one row, and so are a worker's of one name in one project, with a card that lists them. One with no name never joins another.
  What's usual is the middle half of the up to eight weeks before, each cut off at the same time of its last day, and the 30 days' numbers are held against it as a week on average: all of it by 7 / 30. Those go back from this time of day, and so do the weeks before them, so a morning doesn't make a week look like less.
  Hours from 2am to 8am aren't in the chart of when agents wait.
- **Three notes nothing else keeps are written for it** as the day goes, one file a day in `~/.local/state/analytics/<kind>/`, by programs that run anyway (`shared/add-note.js`): how full the computer was, once a minute, by `machine.mjs`,
  each change of the plan's limits by `usage-foot.js`, and how long a session stood waiting by `agents.js`. They're kept for 90 days. A new page or chart that needs a number nobody keeps adds a kind to `shared/day-notes.js`.
