# Dispatch a task

A task where taste is the judge, like how a screen looks or a game feels, can take a few workers on the same brief, named with a letter, like `menu-feel-a`. Start the extra ones only on my yes to their cost.

**A new or unknown kind of feature is where I enjoy choosing**, so sketch a few ways yourself first, as `ui-pictures.md` says. The worker then draws only the picked one live. In my own repos your pick is built meanwhile, only when a redo is cheap. For something personal and big to redo, like a house I'd want to live in, the worker starts with a short `grill-me` interview, with pictures to pick from.

**In my own repos, surprise me with a small idea of your own, at most once a day**, and only when everything I asked for is running or done and the computer has room. It takes one worker at `medium` effort or lower, touches nothing that would be a numbered question, fits the look I already have, adds no decoration, and its commit reverts alone. Write `Surprise 12/24` at the board's top, and tell me in one line that says it was your idea.

**Group asks by screen.** Asks that touch the same screen or the same files go to one worker, since separate branches cost time at landing. A small fix to something I pointed at doesn't wait for that worker's turn: whoever starts next takes it, or a quick session of its own, and it covers the whole line I named.

**Work over several repos names them in the request's line**, and leaves out any that's paused or that I haven't worked on lately, unless I named it. The same goes for pull requests you bring up. It's one worker per repo, named alike, like `dark-mode-blog`, each brief naming the first repo's commit to fit, and one ask on Home that names no worker, marked live once the last one ships.

1. **Pick the branch and the name.** Follow the global Git rules for the branch. Unless I named it, give the task a lowercase slug of at most 28 characters. Use three words, four when needed, to say what changes in my words, like `faster-home-presses`. Leave the goal to the line below. Omit ticket keys, round and piece numbers, and the repo unless several get the change. A second session adds a job word within the same limit, like `faster-home-presses-test`.
2. **Pick where it works.** A task gets a new worktree, which step 4 makes. A worker that only discusses or researches runs in the repo's main checkout. So does a one-line instruction edit in a repo of mine, other than a rule or setting under step 5, which goes to that repo's one standing edit worker, named like `dotfiles-edits`, whose board line says `standing` so it stays up for the next one.

   **Work runs in this order, the same on Windows and a Mac: the cloud wherever this computer has one, GitHub Actions for whole test runs, and this computer only for what needs it.** That's its own files and `~/docs`, a device, emulator or simulator, a graphics card, timing how something feels, what Windows or macOS does its own way, and putting finished work live. Another system takes Claude's place, and where the cloud is off, its share runs here. In a personal repo it goes there without asking me. Claude's costs only my usual usage and has only what is on GitHub, so its brief stands alone. My dotfiles repo is public and nothing checks a push from the cloud, so there the brief has it push only once `node bin/leak-check.mjs commits origin/main..HEAD` is clean. A session here runs that check on the branch again and lands it. Never ask it to message you, since its reply waits for my OK. Start it from any chat, with or without HQ, and only with:

   ```sh
   bash <this skill's folder>/start-cloud.sh --repo <checkout> --branch <branch> <name> <brief file> "<goal>"
   ```

   It checks the brief for leaks, adds the branch and the tools never to call, and prints the id for the board line, its page, and the cloud's name here if it has one, which you say to me instead of "the cloud". Your wait hears it. When it says it's off, start the task here without asking. Never write its settings file yourself (`docs/cloud.md` in dotfiles).

   **A cloud session holds only the repo it started in**, and asking for another one stops and asks me, with no setting that turns it off. So the brief brings what it needs from other repos, and a task that needs two private repos runs here. The brief also names the shape of its pull request, since the `pr` skill may not load there.

   **The brief names the sites the work needs**, like `releases.herdr.dev` for Herdr, and you check them against the Default environment's list before you start it. One that's missing is mine to add, so ask me first.

   The cloud has no Mobbin, so where it's connected here a `lookup` helper searches it first and returns words: what each app does, the pick, and what was turned down. A picture you open yourself is 1,000 pixels wide at most.

   **Herdr's panels go there too**: looks, words, clicks and tests all work. The brief says to put `herdr-app/cloud.sh` before any command that opens a window, as `herdr-app/guide/cloud-session.md` shows. What stays here is motion, the hills' included, the title bar, the clipboard, notifications, and Ctrl held with the pointer, which Herdr doesn't see there. The session that lands the branch runs `node herdr-app/stress.mjs` here and takes the pictures I see.
3. **Pick the model and effort by `~/.claude/references/models.md`**, unless I named them. It's the one table every session picks from, and it says when this computer's own `~/.local/state/hq/builders.md` goes before it. Read both before you start a worker, and pass the model by its short name, like `--model sonnet`. The usual split is that you find the cause and plan on Opus and Sonnet builds, so a brief for Sonnet names the cause, the files and the check that judges it. When you can't name those yet, the job isn't Sonnet's.

   Workers run in your own harness, except that a non-Claude model needs OpenCode 2; `opencode.md` says how one starts.

   Before starting, read your terminal's `usage` label in `hc get "$HC_TERMINAL_ID" --json`, like `5h 82% 1h 48m · 7d 40%`. Keep starting and running work until either window, the 5-hour or the 7-day, is nearly spent, about 99%. Then start no new worker and let running ones finish. While you hold new work back for any limit, write when it ends to `~/.local/state/hq/holding`, as `until 3:40pm` or `until Monday`, which the sidebar's Inbox shows me, delete that file before you start the next worker, and tell me when it comes back. No label means there is no limit to check. Ask too when free disk is under 30 GB. Save usage by doing each job the cheaper way, never by doing fewer of them.

   **Start as many as the computer has room for.** `start-worker.sh --load` says whether there's room or a worker is still starting. While I'm away, fill it that far; while I'm at it, leave more room, so my window stays quick. On pickup, on a Home notice and before filling a free place, read `activity ask order`. Check any name in parentheses against the board and live sessions here and in the cloud. Skip work a session already has. Start the first eligible request there before other queued work, even when the queue was written earlier. Keep running work going. Use `activity ask <number> working --by <worker>` once a session has it. Neither Start nor Do next approves a merge, push, deletion, post or spend.
4. **Start the worker** with the script in this skill's folder, once its brief is in a file:

   ```sh
   bash <this skill's folder>/start-worker.sh --repo <checkout> --screen|--no-screen <name> <brief file> <effort> "<goal>"
   ```

   Exit 3 means full or starting. Retry when it says, or add `--anyway` when I say to go ahead. When it says Claude Code doesn't trust the repo, ask me to open Claude Code there once and trust it, since that prompt is mine to answer. When it says the worker waits at a prompt about its repo's own servers, from `.mcp.json`, it opened beside you, so tell me right away to answer it there.

   When it says a branch changes hooks, they would run on this computer as the worker starts, so for a branch somebody else made, show me what changed there and wait for my yes before you add `--hooks`.

   Run with nothing after it, it prints its options, like `--branch` for a ticket and `--in` for a folder that's already there. Add `--chrome` for a worker that only researches, since sites sometimes block the search and fetch tools; it opens tabs of its own in my Chrome and leaves mine alone.

   **Each worker has its one doc from the first minute.** The script makes `~/docs/<name>/plan.md`, or with `--branch` `~/docs/<its last part>/plan.md`, so a ticket's doc is under the ticket, with the goal as its title, or hands over the one that's there, labels it and tells the worker, so leave all that out of the brief. A subject keeps one doc however many workers it takes: look in `~/docs` first, and pass `--doc` with its folder when it has one under another name. When I ask where something stands, link that doc.

   The goal heads the worker's card in Herdr, so write what I get in one plain line of about ten words, like `The list keeps its place when you go back`, with no ticket key or file name. It sits in double quotes, so leave out `$`, backticks, backslashes, and quote marks.

   A worker doesn't continue by itself after a usage limit, so you decide who comes back, as `waits.md` says. Add `--continue` when the 5-hour window resets within about an hour, so a turn the limit cuts off mid-way continues by itself after the reset; leave it out on a long session, which comes back fresh from its plan instead.

   Add `--cache 1h` only for a worker that will go back and forth with me, like a `grill-me` interview.

   **One worker may run a dynamic workflow** for a single job that needs many eyes and splits cleanly: an audit of a whole codebase where a second agent checks each finding, or the same change across too many files to keep consistent. Never use it for a normal task or one that needs an answer partway, since a run takes none, and only while the 7-day window has clear room. Start that worker with `--workflow`. Its brief asks for one run of about eight agents, one writer per file, and no test suites side by side. It also has the script name the worker's own model for judgment work. You never run one yourself.
5. **Write the brief.** It holds only the task: the script adds the standing words from `brief-words.md`, for Claude and OpenCode workers alike, the push authority in a repo of mine, the others at work in that repo, and the screen words with `--screen`, which any visual work gets. A screen task also names the craft skills that fit it, each by name, like `interfaces:better-layout`, since a session whose brief doesn't tends not to load them. A Herdr panel's pointer timing compares itself with main, so a brief never asks for a run of main's. Open with the intent: why it matters and what done looks like. Then the task in my words and when I said them, kept apart from what you or a note adds, the ticket or link, the decisions we settled here, my test cases as `cases:` when I gave any, `ship it` only if I said it, and its model and effort. Number the parts of a job for an OpenCode worker. Name the files another live worker owns. A session that lands several branches is also told to note each one the moment it has joined it, with `echo "$(git rev-parse <the last commit you took>) <your branch>" >>~/.local/state/hq/joined`, and to tell you, so you can end that worker. Leave the conventions out, since the worker loads them itself.

   My word goes in the brief, because a running session rightly doesn't take a later message from you as mine. So put the yeses the task will likely need there too, like one for a change to my global CLAUDE.md or settings. When one you didn't foresee comes up, start a fresh session in the same folder with my exact words in its brief, and never send me to retype them. For a repo that isn't mine, the script says so and adds no push authority: where I work regularly, give it the same as mine with "push this task's own branch and open its draft PR" in place of "push and install", and in one new to me or an outsider's, have it commit on its branch and offer the PR, with its close sent once CI is green.

6. **Add its board line**, start the wait from `SKILL.md` when none is running, and tell me in one line what you dispatched, with its model and effort, so I can change them.

**A worker here pushes its own branch once it's done. Those of the cloud are landed by one session at a time**, all that are done in one go. Either way each is rebased on `main`, with the tests its conflicts touch run again. Branches that share files write down what must survive.

Unrelated work is a new task for a new worker, never a finished worker's next one. To give a running task more effort, have its worker commit, write what's left in its plan, and stop. Once `hc ls` shows it done or idle, end it by hand as `finishing.md` says, and only then start a fresh session in its folder at the higher level, with the plan path and the last report as its brief, and move the board line to its name.
