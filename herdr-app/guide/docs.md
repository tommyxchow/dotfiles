# Docs

The doc reader: its list, comments, pictures, videos, marks, and the doc called Today. A page of [Herdr's guide](../../docs/herdr-ui.md).

## The reader and its list

- **Its Docs part**: `docs.js` reads a doc, and `store.js` finds the files and remembers
  what was read. What other mods use too is in `shared`: `markdown.js` splits a Markdown file
  into pieces, `page.js` draws them, and `docs-page.js` has the folders it lists, each read one folder deep, since a
  folder in `~/docs` is one task. `comments.js` draws the comments on a doc's parts, and on all of it at its end, where each is written in place but that last kind, which is written in the floating bar, and `comment-store.js` keeps them
  and finds each one's part again once the doc is saved. The strip one sits in, the box it's written in and how it reads in a
  message are in `shared/comments.js`, since Changes draws its comments the same way. Each comment is the start of a
  thread, and `shared/doc-threads.js` keeps what a session answered on it, under the comment's id. The message a comment goes in ends with the one
  command that puts an answer there (`howToReply` in `shared/doc-comments.js`), so no rule or hook tells a session to, and `addReply` is the one door
  for every kind of answer. What you write on a thread is a comment like any other, with the first one's id as `on.re`, so it waits, goes and is kept
  as they all do. `replies.js` draws an answer, signed with the name its session has in the sidebar as it answers. That is kept with it, so it holds once the session is over, and an address is never shown.
  `in-order.js` has the order the two arrows beside a doc's bar go through, which is the drawn list's as you opened a doc from it. A new part of the
  list goes in there too, and its test compares the two.
  A picture that `picture.mjs` drew has a light copy beside it, `<name>-light.png`. `shared/doc-images.js` finds it by the note in the file, so a photo
  a session saved under such a name is never taken for one, and `forTheme` picks between the two at each draw. A new place that draws a doc's picture goes through it.
  A comment on one spot of a picture is a pin, and one on a part of it an area, a box or red ink. The picture's bar has a button for each way of saying something, Comment and Draw, one press each and never a second row:
  `pins.js` has how they look, where their box goes and what's asked of `close-up.mjs`,
  which cuts the close-up in headless Chrome as it's sent and reads the panels and marks `picture.mjs` notes in a picture it draws.
  A pin you sent opens its conversation in a card beside it, on the page and on the enlarged picture (`pin-cards.js`), and the list under the picture
  has the same ones. Your comment is the card's `top`, so it stays over a long conversation. With more than one, a pin and its row carry one number (`numbers` in `comments.js`). There's one comment box per page, so Reply in
  the card moves that box there (`opens`), and the list leaves it out while `isAside` says so. Whatever takes the card down shuts the box first
  (`shuts`), which keeps its words as a draft, so a new way for a card to go calls `hide` or `leave` and never only `cards.reset`.
  With Comment, a reaction or Draw picked in the doc's bar, a press or a drag marks the picture right in the page, and its box opens in that same card.
  What a drag makes is one class for both places, `PictureHand` in `picture-hand.js`: `ImageView` has the enlarged picture's zoom and handles on top,
  and `PageHand` only where the picture is in the page. `pageTool` in `main.js` says what a drag draws now. While a tool is on, each picture that takes marks has
  a clear layer on it (`glass`) that takes the presses, so without one a picture is as it always was. A save in the middle of a drag can move the picture, so
  the mark goes through `keepsUp` first. Herdr forgets the keyboard of a box that isn't drawn yet, so a card's box asks again once it's laid out (`takesKeys`).
  `ink.js` turns a hand's moves into a line, for the page and for the close-up alike, and `pen.js` draws it. While the button is down only `Pen`
  is drawn again, a small view that holds just the ink, so keep anything that follows the pen in there and out of the page's own draw.
- **A comment in Docs is one thing wherever it's kept.** A doc that moved to another folder has its comments in both places for a while, and a page or the Inbox can still know the old one. So whether one is on its way (`isGoing`) and that it went (`commentsWent`), both in `shared/doc-comments.js`, go by its own id and never by its doc. A Send that waits behind another has an entry of its own under its own id (`next` in `shared/doc-answers.js`), which only its page keeps up. Whoever finishes it for a page that's gone takes that entry away first (`takes` in `tc-docs/answers.js`), and one whose entry is gone sends nothing, so it goes once whoever is faster. What went is its words and its drawing (`wayOf`), so either one changed since goes again.
- **What may have arrived goes again only with a press made after that was said.** `lost` in `shared/doc-answers.js` has when, for an answer and a
  comment alike, and every way of sending asks `mayHaveSince` with the time of its own press right before it goes. A Send can wait for minutes and be
  finished by another page, so what it knew at the press is never enough.
- **A doc's top is one line, then its updates, and nobody writes those** (12/31). The first sentence of the summary is drawn large (`leadEnd` in
  `tc-docs/tldr.js`), with the rest of its paragraph under it as the page's own text. Each update is what a saved version opened with: its "What changed", or else the first
  sentence under Where it stands. `shared/doc-updates.js` reads that from a version, `bin/docs-history.mjs` keeps the list as it saves one, in
  `docs-updates.jsonl` beside the history, and `tc-docs/updates.js` draws up to three with all of them a press away. A line about work under way (`isDoing`)
  is only in the whole list. `docs-history updates` works all of it out again, in about four seconds, and raising `VERSION` there has the installer do that.
- **Over a title goes the doc's first photo**, or the picture its `<!-- cover: … -->` names (`coverOf` in `tc-docs/main.js`). A low strip of a screenshot is
  cut words, so one never goes there by itself: of 510 docs on 12/31, 12 had a photo. Any other doc has its session's animal beside its title while that runs. A
  band of the hills lost: it was the same on every doc, and it pushed the result down by 110px.
- **The row of open docs looks after itself** (12/24): it holds the doc you're reading, the one before it, and any that still needs you, has something you haven't sent, or that you've pinned. `tc-docs/tidy-tabs.js` has the rule and why, and `tidy` in `tc-docs/main.js` runs it only as a doc with no tab opens, never on a timer or between tabs. No press closes a pinned doc until it's unpinned (`closeByHand`), and one on its tab nudges its pin or its tile instead. What closed is in the menu of pages on Docs and over a doc (`closed` in what `shared/page-bar.js` is told). To take the rule out, have `spentTabs` return none.
- **"Reads"**, the Inbox's last row, is one rule, `tc-docs/reads.js`, which picks from what each doc already has.
  `tc-side/reads-row.js` draws the row. It never counts as something that needs you, so keep it out of `answers()` and the folded sidebar's strip. It's in the card its Inbox opens.

## The doc called Today

- **A full blue dot is a doc that Unread counts, and a hollow one is a doc nobody has opened that needs nothing** (1/1): `looksOf` in `docs.js`. So the number is always how many full dots there are.
- **Today stays before pinned tabs** (12/28, 1068). Home links to `~/docs/today/plan.md` too. Its icon follows `partOfDay` and waits for the pointer to leave. Press it to resume reading. A new day, “While you were away” or an unseen reply lights the blue dot without adding to Unread. Only that section or a question gets a card. `tc-docs/today-page.js` remembers what you saw and asks `bin/today.mjs` for updates. The date on top is Activity's own control and steps through the days (`today-dates.js`).
- **Today says what was decided** (12/26, 943), as question and answer. One made for you comes first, says so, and has Change, which opens it in the Inbox. When a question went live is written nowhere, so the sidebar notes when it first saw each (`shared/made-for-you.js`), and Activity's week and its list of what was decided count by the same.
  - **One press opens where it's told whole** (12/31, Tommy: "shouldn't we link it to our doc with that relevant decision"), here, in Activity and in the Inbox: its doc at that question. A doc is rewritten after an answer, so `shared/decided-place.js` also finds the line that only says what was picked, like "45a". With neither it's the entry in Activity, and with nothing to open the row takes no press.
- **Today is drawn as a front page** (12/26, "today is just a boring doc like that"): since how large a thing is says how much it matters. It's still the same doc: `bin/today-front.mjs` keeps the facts in a hidden comment at the end of the file, `shared/today-front.js` reads them, and `tc-docs/today-front.js` draws them.
  - **It's the day as a picture** (12/31, Tommy picked 45a): the headline, what needs you, the day by the hour, a card for each thing worth trying, then what you decided. Each kind of thing has one shape on every day, so you learn once where to look. A part with nothing in it isn't there.
  - **A number on a card is the same number over the chart** (`placed` in `shared/day-hours.js`). Marks for what went live are over the hours. What broke is under them, so the two are never on one line. The chart begins at midnight, also for the night's work, though the page itself turns at five. Shaded means you were there.
  - **The cards are HQ's lines under "Better now"**, or else the day's biggest (`cardsOf`). A press anywhere on one opens it, so there's no button. One that names no picture takes the one of its doc whose words fit it, by two words or more, or none (`fittingIn`), since a wrong picture is worse than none. All of them have a picture or none has, and small things stand only where a row would have an empty place.
  - **What needs you and who's at work are live**, from what the sidebar tells (`liveOn`), never from the file.
  - **Who's at work has one list, the first rows under the chart's hours** (12/31), also without HQ or a schedule, and then with no times. Each has its five steps at the end of its words, and with room the one it's at by name. Point at a row and the line over the chart says what comes next for that work. The steps are live, while the rows hold still as you read.
  - **Only whole sentences written for it are on it** (12/31, "random sentences", "a dump of mess"). `shared/day-told.js` works the day out from the log with no Herdr in it, so a test, `activity` or another card can use the same facts. A line's words are what came of a request, what `activity add` was given, or a pull request's title, and `shared/stands-alone.js` says whether they make sense with nothing around them. A closing message's first line and a commit's subject never are one. The chart counts all of it, and Activity tells it. What's still wrong is right under the headline.
  - **A picture there is one clean view, never a sheet of small ones.** `picture.mjs` keeps in each sheet where its photos are, so `viewIn` finds the After, or the photo for this theme. A picture saved with `-light` at the end of its name is used in light themes. A photo with a mark drawn on it is never that one, since cut out of its sheet the mark looks like a fault, and the doc's next picture is taken. A wide photo is cut to the top left that can be read on a card (`readable` in `today-front.js`). A sheet with nothing good to show alone is told in words, and so is a wall of small ones or a picture of Today itself, which reads as a second page in the page (`isClear`). One about as wide as a card fills it, and any other stands whole on a quiet ground.
  - It brings itself up to date with every line of the log, and with the day's pull requests every five minutes while it's on screen (`bin/pulls-today.mjs`). It says so only when that didn't work. While you read, "Show 3 new" holds what came in. HQ's wait returns once its own words on top are behind (`behindSays`).
  - **What's next is the list under the chart, in order and with no hours** (1/1, "just like a general estimate and just to know whats like happening next"): what waits on you, now, next, then, tonight, later. It's HQ's own schedule
    (`shared/schedule.js`), which HQ works from as well, so nobody writes it for the page. `hq/schedule.mjs` changes it. The page's text has the same lines in their order. Only something with a set time names one, and it stands under the hours with a sharp mark.
  - **A size is said only where it holds for 8 jobs in 10**, like "usually under 3 hours" (`sizesIn` in `shared/plan-order.js`, from HQ's last 20 jobs of that kind in `model-jobs.jsonl`). The page tries each size on its own past jobs and leaves out one that was wrong more often. Where all have the same it's said once, under them. "An hour or two" was right for 6 in 10, and the hours it guessed before 1/1 for 34 of 95. Don't bring either back.
  - What waits on you comes first and says what for, in the color of what needs you. Past eight that run, the last row says how many more there are and opens Home. Past seven to come, "Show 18 more and 5 for later" has the rest. The order is worked out again each half hour and when something starts or ends, but not while you read.
  - **The chart's queue is the one `schedule.mjs run` goes through**, by the same rules (`firstOf` in `shared/schedule.js`): HQ's places aren't taken by sessions you started, a job waits for a session that's still up, and one that runs `--alone` has its repo's screens to itself. One that HQ starts by hand comes once a worker has ended. After five in the morning, until the day has a page of its own, nothing of yesterday's is ahead.
  - **What's later ends that list** (1/1, "It feels like possibly could be merged"), so there's no Roadmap page beside Today: first what waits on you, then what has a date, with it at the end of its row, then the rest in HQ's order. Three show and a press adds the others, since the page is about today. It leaves out only the last rows, so what you've read stays where it is. In the page's text the ones left out are one line, "And 7 more: …", which a search still finds.
  - Without a schedule, what's next is what nobody has begun of the day's plan, under "Up next", and "Tomorrow" at night once it's written. Its goal and the day's tip ("For you") are in the text.
  - A story's picture is one its entry links, then the one its agent saved for its card, then one in a doc it links (`pictureOf`): in the part the link goes to, or else the nearest that shares words with the story, and with several that don't, none. The cards written for Today go by the same rule (`fittingIn`). A strip counts as none (`seenOf`).
  - The headline is HQ's first line, or the biggest story that can be one: a statement that fits, never a question or a request in my words (`headlineIn`), and else the day's count. In the morning it's what the night brought (`headOf`). A story that has a card isn't the headline too.
  - "While you were away" is the headline until I've read it, and then a short list near the end (`away` in `today-page.js`). It and "For you" are kept past five in the morning when they're written at night (`keepNight` in `bin/today.mjs`).
  - While I read, it stays as it is. News and another part of the day wait until the page is out of sight or nobody pressed or scrolled for three minutes, and only another day's page comes at once (`keepFront` in `tc-docs/main.js`). `do tc-docs.today=morning`, `day` or `night` shows one for a photo.
  - Finding in it, a comment on a part that hasn't gone yet, and "Read as plain text" in the page's menu bring the doc's own parts (`frontOn` in `tc-docs/main.js`), and a day with nothing kept, from before this, is a plain doc.

## Pictures and videos

- **A doc draws a copy of each picture as wide as it shows**, which `doc-pictures.mjs` makes with the system's own program, all of a doc's in one run
  and the nearest to what you read first. It says every size within about 0.2 seconds, from the first bytes of each file, so each picture has its room before
  it's there. The copies stay in `docs-ready` between starts (`doc-pictures.js`), up to 600 MB, and are made ahead for docs saved in the last day, pinned or open. Only the
  size of every other doc's pictures is learned ahead, so a doc you open for the first time doesn't move as they come in.
  Before 12/30 the page read each file whole: 275 MB for a doc of 72 4K pictures, only to learn how tall each was.
  - Herdr writes no file over 8 MB for a mod, and says so only in an error, which showed as a missing picture. `imageCopier` in `shared/doc-images.js`, for every other place,
    has a program copy those.
  - Herdr takes 50 to 70 ms to show a 4K picture for the first time, in which the window stands still, so only an enlarged one is the whole file (`wholeOf`
    in `tc-docs/main.js`), over the page's copy until it's opened. Copying one to the clipboard takes the picture itself (`sourceOf`).
  - `node herdr-app/stress-pictures.mjs` opens and scrolls a made-up doc of 72 pictures, twice, and says how long the window stood still, how far the words moved by themselves and
    which pictures never came. `--doc <folder>` takes a copy of a real one, and `--busy` fills every processor. Compare two runs only when
    `the Inbox's tick` in their tallies costs about the same, since other work on the PC can double every number.
  To see what a panel shows while it loads, `hold 3` in `win.mjs` makes every `exec`, `hc` and `readTextFile` take 3 seconds longer, right after a start too. What a mod reads
  through `fs/promises` can't be held, so read it in the code: the list of docs, the activity log, the pictures.
- **Pictures on touching lines of a doc are a group, in the room of one** (`tc-docs/groups.js`). `splitBlocks` in `shared/markdown.js` gives each its place in it as
  `nth`, and only Docs draws them so: Files and the phone PDF show one after the other. All of it is drawn where its first picture is, so what goes to a
  piece asks `seatOf` first. A question's pictures are never one.
- **A before and an after on one line of a doc lie over each other, with a line you drag** (`shared/pairs.js`): `![Before: …](a.png) ![After: …](b.png)`, or any two
  names. To the page they're a group of two whose names are `sides`, so what finds, comments on or steps through a picture needs nothing new. Two of
  other shapes lie over each other too, each whole and never stretched, and `layOver` says where each is. With one gone they're a plain group (`fitsOver`). It's a view of its own, so a drag draws that and not the doc:
  what a press in it changes on the page goes through `onPage`. `PlainPairs` is the same with nothing but a press that enlarges it: Files and Changes have it for such a line
  (`inPage`), and a request on Home and the card on what shipped for two pictures a request came with (`one`), whose names are the same but for "before" and "after"
  (`beforeAfter` in `shared/request-pictures.js`).
  - Its words are one block on the picture's left edge, here and enlarged: a row for each side, its name and then what it says (`pairWords`, `rowsOf`). What's selected in a row is counted from the start of
    the doc's own words, name included, or a comment on it would be on other letters.
  - A paragraph right under any picture that's only a link to the web is where it's from (`isSource` in `shared/markdown.js`): small, and the last line of that block. It stays a part of its own, so
    Find and comments reach it as any other.
  - Enlarged, it grows out of the spot it was pressed in and flies back there (`takePressed` in `shared/pairs.js` hands the spot over, `trip` in `image-view.js` moves it), and fades where there's no spot or with reduced motion.
- **A model in a doc that a drag turns is 36 pictures** (`tc-docs/turn.js`), `![…](tank.turn/01.jpg)`, and a drag across its width is once around. Nothing is 3D: Herdr draws a mod's pictures and flat shapes of one color, with no depth, texture or shader. It's a view of its own,
  so a drag draws that and not the page, and at most six of the 36 are open at once. The others are made ready as the pointer first comes over it, and one that isn't there yet is passed over.
- **A video in a doc plays as short animated pictures, one after the other** (`tc-docs/clip.js`), since Herdr draws no video. `clip.mjs` makes them with ffmpeg, as a
  WebP for each 8 frames, and only the one that shows and the next are up. One picture with every frame in it is out: Herdr opens all of its
  frames at once, about a gigabyte for ten seconds. The player is a view of its own, or the whole page would be drawn again for each frame.
  It stops where nobody sees it: a piece that ends without its view having been drawn again holds there. On a Mac it takes `ffmpeg-full`, since
  Homebrew's plain `ffmpeg` can't make a WebP; without it a press opens the clip in the computer's own player.
  - One `Clips` per page has the only one that's up, so playing another stops it. A pair is one player with a side for each, on one clock. It's named by
    both of its sides, or the same video by itself would be taken for it. A pair's enlarged view is another copy of Docs, so `openPair` hands it the second.
  - A comment on a video is on one frame of one version of it: `spot.second`, half a frame past it, and the name in `spot.file`. Only the player knows which shows
    (`Clips.frameOf`), since the page can have read a newer video by then. A still picture beside one has no second, which `secondOf` in `tc-docs/main.js` says.
    After a change to the player, turn up the seeds of "at random" in `clip.test.mjs`: it presses at random and checks that what a comment is on never moves.
  - `framesAt` in `clip.mjs` takes a send's frames in one go and counts them as the pieces do, since a screen recording can have them only where something moved.
  - How long one is can be known before its first frame is on disk (`doc-pictures.js`), so the player waits for its `path`.
  - Anywhere smaller, like the Inbox, Home, Activity, Files and Changes, it's its first frame with its length on it (`shared/clip-mark.js`), and a press opens it
    large and playing (`playsBig` in `shared/saved-picture.js`). An agent card's own pictures are PNGs `picture.mjs` made, so none is ever a video.

## Marks and older words

- **A mark behind words is ours, with round corners** (`shared/soft-marks.js`), since `highlight_range` paints a square as tall as the line. It uses the same places as the links (`word-boxes.js`), kept by the words and how they were laid out, so a resize, a zoom or another font asks again, and Herdr's square one stands there until they're known. The text stays one `TextView`, so selecting and copying are Herdr's. A mark is `[from, to, color, look]`, with `look` from `lookOf(t).marks`, and a page draws `marksLayer(t, cx)` once for all of its marks. Only a table's cells stay square: nothing says where they are. A line of code is laid out by us, so its marks need no measuring: `codeMark` goes behind the letters inside their own element, `lineShape` rounds a run of filled lines only at its ends, and `freeCorners` does it for picked letters. A row of code in Files is as tall as Herdr was seen to draw it (`codePitch`, from the view's ruler), since it draws each on whole pixels of the screen, and the fills would slip away from the words further down.
- **A doc's kind is what it is, and its stage is where its work stands.** `tc-docs/about.js` works the kind out of the file's name and title, where a `plan.md` is a Plan unless its
  title opens with another, like "Review of the menu", or asks something and it has none of a plan's sections. The stage is Building with work and no
  pull request yet, In testing for a draft, In review, then Merged. The sidebar ties a doc to the pull request of the session that's on it (`shared/stages.js`,
  `tellStages` in `tc-side/work.js`) and keeps that once the session has closed. One no longer among your open ones is asked about at GitHub, a few at a time.
- **The list reads straight down** (12/31). Titles and second lines start at one edge and the times end at another. Right before the time stands one gray word at most (`tagOf`), with no box and no color: the stage while the work is under way, else the kind, and nothing for a plan, since most docs are one. By kind, the headings say the kind. Each word stands by its own time, 14px before it, so none is left with a hole after it. In a tight pane the word goes under the title.
- **A doc that changed since you read it says what's new as its second line** (`newFirst`), when that update makes sense alone (`shared/stands-alone.js`). Its card then has the summary, the other updates, and the top 150 pixels of the doc's first picture, as wide as the card.
- **What a doc said before is kept in `docs-were`** in Herdr's home, a file for each version you read, two per doc at most (`tc-docs/old-texts.js`). A file is written once and never changed, renamed or merged: a doc's record in `docs-read.json` names its two, so a doc that moves takes them along. Herdr replaces a file in one step but writes a new one in place, so a new one is made empty first, which counts as none. A page can close at any moment and strand what it asked for, so nothing waits for another page's read or write, and `saveNext` does again what wasn't done. A file goes once no record names it, or once its doc has been deleted for a minute and its folder says so. `was.js` compares them with what it says now and only compares: how long a change counts as new is `store.js`'s. `shown.js` reads what a piece says from its Markdown, so nothing is compared by its signs. `woven.js` puts the old words in the text, crossed out right before the new ones, between signs too thin to see (`EDGE` and `JOIN`), which is how a copy leaves them out again. `was-view.js` draws those and what was taken out, names it in the margin, and says what kind of change a stop is. After a change to any of them run `TIMES=5000 node --test herdr-app/mods/tc-docs/was-random.test.mjs`, which changes made-up docs at random and puts the old words back together.
